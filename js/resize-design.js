/* Resize design: works out the change that scales the whole quilt to a new width, and the preview of the sizes it makes.
 * Pure functions of the quilt state; no DOM, no store. All lengths are in inches. */

import { blockMath } from './block-math.js';
import { cutPlan } from './cut-plan.js';
import { editCore } from './edit-core.js';
import { geo } from './geometry.js';
import { layout as layoutApi } from './layout.js';
import { measurements } from './measurements.js';
import { mixedGrids } from './mixed-grids.js';
import { productionCuts } from './production-cuts.js';

// A typed width that matches the current one to this ratio is no resize at all.
const SAME_WIDTH = 1e-9;

function sideRange() {
  const { min, max } = editCore.CANVAS_SIDE;
  return min + '″ to ' + max + '″';
}
const refusal = (message) => ({ ok: false, message });

// Position and size scale together; rotation, flips, fabric, shape and print placement stay as they are.
function resizedPiece(piece, scale) {
  return { ...piece, x: scale.apply(piece.x), y: scale.apply(piece.y), scale: geo.pieceScale(piece) * scale.factor };
}

const sizeText = (width, height) => cutPlan.formatInches(width) + ' × ' + cutPlan.formatInches(height);

function resizedGrid(grid, scale) {
  const cells = grid.cells.map((cell) => cell.pieces
    ? { ...cell, pieces: cell.pieces.map((piece) => resizedPiece(piece, scale)) } : cell);
  const resized = { ...grid, left: scale.apply(grid.left), top: scale.apply(grid.top), cells };
  if (grid.cellWidth !== undefined) {
    resized.cellWidth = scale.apply(grid.cellWidth);
    resized.cellHeight = scale.apply(grid.cellHeight);
  }
  if (grid.sashing) resized.sashing = { ...grid.sashing, width: scale.apply(grid.sashing.width) };
  return resized;
}

// The outside dimensions shown in the editor are rounded. Scale from the
// actual lengths so that returning to a previous width recovers the design.
function targetSize({ layout: { centre, borders } }, newWidth) {
  const measured = (side, axis) => centre[side] + 2 * layoutApi.bordersWidth(borders, axis);
  const factor = newWidth / measured('width', 'x');
  return { factor, width: newWidth, height: geo.round(measured('height', 'y') * factor) };
}

function resizedLayout({ centre, borders }, { factor, width: requestedWidth }) {
  const scale = new measurements.DesignScale(factor);
  const resizedBorders = borders.map(({ width: side, endWidth: end = side, ...other }) => {
    const width = scale.apply(side), endWidth = scale.apply(end);
    return { width, ...(endWidth !== width ? { endWidth } : {}), ...other };
  });
  return {
    centre: {
      ...centre,
      // A supplied width is already authoritative. Scaling it back from a
      // ratio can change which way the drawing rounds a half-step.
      width: borders.length ? scale.apply(centre.width) : requestedWidth,
      height: scale.apply(centre.height),
      pieces: centre.pieces.map(piece => resizedPiece(piece, scale)),
      grids: centre.grids.map(grid => resizedGrid(grid, scale)),
    },
    borders: resizedBorders,
  };
}

// The refusal of a resize that leaves the centre a side under editCore.MIN_CENTRE_SIDE inside the borders, as a
// typed size is refused (§9.2), or null. The borders scale with the centre, so it names what they would take and the
// width, rounded up to the ⅛″, at which the centre's shorter side scales to the minimum.
function centreRefusal(state, layout) {
  const min = editCore.MIN_CENTRE_SIDE, { centre } = layout;
  if (Math.min(centre.width, centre.height) >= min) return null;
  const was = state.layout.centre, side = state.quilt.width * min / Math.min(was.width, was.height);
  const f = cutPlan.formatInches, eighths = Math.ceil(geo.round(side * 8));
  const axis = centre.height < centre.width ? 'y' : 'x';
  return refusal(editCore.bordersTakeText(f(2 * layoutApi.bordersWidth(layout.borders, axis)), f(eighths / 8), 'wide', 'would take'));
}

// The quilt scaled so it comes out the width typed, in one pass (design §9.2): the definitions, the borders, the
// centre, its loose pieces and its grids, these from the centre's corner. A centre scaled under its minimum side is
// refused, and so are a definition past the side the open keeps a linked block to and a resize that would put a piece
// out of reach, in Apply's words (editCore.applyChange), so the dialog's line never promises any of them.
function propose(state, newWidth) {
  if (!editCore.isCanvasSide(newWidth)) return refusal('New width: ' + sideRange());
  const target = targetSize(state, newWidth), { factor, height } = target;
  if (Math.abs(factor - 1) <= SAME_WIDTH) return refusal('The quilt is already that wide');
  if (!editCore.isCanvasSide(height)) return refusal('That would make the quilt ' + sizeText(newWidth, height) + ': each side must be ' + sideRange());
  const layout = { ...state.layout, ...resizedLayout(state.layout, target) };
  const tooSmall = centreRefusal(state, layout);
  if (tooSmall) return tooSmall;
  const blocks = state.blocks.length ? blockMath.scaledDefinitions(state.blocks, factor) : state.blocks;
  if (!mixedGrids.validTurns(layout.centre.grids, blocks)) {
    return refusal('Turned and on-point blocks must stay square. Choose a smaller width or unlink the grid first.');
  }
  return editCore.changeWith(state, { preserveConstruction: true, tree: { blocks, layout, order: state.order } });
}

function resize(state, newWidth) {
  const change = propose(state, newWidth);
  const result = editCore.prepare(state, change);
  return result.ok ? change : result;
}

const isOnRuler = (x) => cutPlan.isMultiple(x, cutPlan.eighthInch);

// One cut counts once, however many fabrics it comes in.
function distinctCuts(rows) {
  const byKey = new Map();
  for (const row of rows) if (!row.flags.template) byKey.set(row.recipe.key, row.recipe);
  return [...byKey.values()];
}

function preview(state, newWidth) {
  const result = editCore.prepare(state, propose(state, newWidth));
  if (!result.ok) return result;
  const resized = result.project;
  const { cut: plan, checks } = productionCuts.analyze(resized);
  const rows = plan.rows, cuts = distinctCuts(rows);
  const edgeFit = checks.map((check) => check.text).join(' ');
  const { width, height } = resized.quilt;
  return {
    ok: true,
    width,
    height,
    factor: targetSize(state, newWidth).factor,
    sizes: cuts.length,
    offRuler: cuts.filter((recipe) => !recipe.finished.every(isOnRuler)).length,
    templates: rows.some((row) => row.flags.template),
    ...(edgeFit ? { edgeFit } : {}),
  };
}

export const resizeDesign = { resize, preview };
