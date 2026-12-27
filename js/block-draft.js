/* Author unit membership with the parts. A draft already knows its exact
 * size and sewing order, even when the canvas rounds a triangle centre. */

import { blockLibrary } from './block-library.js';
import { blockMath } from './block-math.js';
import { cutPlan } from './cut-plan.js';
import { draftUnits } from './draft-units.js';
import { editCore } from './edit-core.js';
import { geo } from './geometry.js';
import { gridEdits } from './grid-edits.js';
import { measurements } from './measurements.js';
import { recordChecks } from './record-checks.js';
import { sameValue } from './record-values.js';

const { MAX_ACROSS, turns, types, divisions, patches, flipTurn, matchesPosition, decode, read } = draftUnits;
const { min, max } = measurements.CANVAS_SIDE;

// A half-square triangle's right angle starts at the upper left. An
// hourglass's first triangle has its long edge at the top. Reflect that
// reference corner or edge, then reverse the sense of the original turn.
function paint(cells, across, index, unit, symmetry = 'none') {
  if (!Number.isInteger(across) || across < 1 || across > MAX_ACROSS || cells.length !== across * across ||
      !Number.isInteger(index) || index < 0 || index >= cells.length) throw new Error('Choose a cell in the draft.');
  const result = cells.slice(), row = Math.floor(index / across), col = index % across;
  const otherRow = across - 1 - row, otherCol = across - 1 - col;
  const horizontal = col !== otherCol && (symmetry === 'horizontal' || symmetry === 'four');
  const vertical = row !== otherRow && (symmetry === 'vertical' || symmetry === 'four');
  const corner = unit?.type === 'hst' ? 90 : 0, rotation = unit?.rotation ?? 0;
  function place(r, c, turn) {
    result[r * across + c] = unit ? { ...unit, rotation: geo.normAngle(turn) } : null;
  }
  place(row, col, rotation);
  if (horizontal) place(row, otherCol, corner - rotation);
  if (vertical) place(otherRow, col, corner + 180 - rotation);
  if (horizontal && vertical) place(otherRow, otherCol, rotation + 180);
  return result;
}

function build({ name, size, across, cells, fabrics }, existing) {
  if (typeof name !== 'string' || !blockMath.isBlockName(name.trim()))
    throw new Error('Give the block a name of 1 to ' + blockMath.LIMITS.nameLength + ' characters.');
  if (!Number.isFinite(size) || size < min || size > max)
    throw new Error('Choose a finished size from ' + min + '″ to ' + max + '″.');
  if (!divisions(size, existing).includes(across))
    throw new Error('Choose a grid with units that fall on ⅛″ ruler marks.');
  if (!Array.isArray(cells) || cells.length !== across * across) throw new Error('Fill the whole grid before saving.');
  const palette = new Set(Array.isArray(fabrics) ? fabrics.map((f) => f.id).filter(recordChecks.isOwnId) : []);
  const parts = [], units = [], shapes = new Map(), side = size / across;
  // Shape vertices are rounded to drawing precision. If that moves a
  // triangle's midpoint, scale a 1″ template so later enlargements keep
  // the four hourglass tips together.
  const shapeSide = geo.round(side / 2) === side / 2 ? side : 1;
  for (const [index, unit] of cells.entries()) {
    if (!unit || !types.includes(unit.type)) throw new Error('Fill every cell with a square, HST or hourglass.');
    const { type, primary, secondary, rotation } = unit;
    if (!turns.includes(rotation)) throw new Error('Turn each unit in 90° steps.');
    if (!palette.has(primary)) throw new Error('Choose a fabric for every unit.');
    if (type !== 'square' && (!palette.has(secondary) || primary === secondary))
      throw new Error('Choose two different fabrics for an HST or hourglass.');
    if (!shapes.has(type)) {
      const params = { size: shapeSide }, label = geo.SHAPE_TYPES[type].label;
      shapes.set(type, { id: 'draft_' + type, type, params, points: geo.buildShape(type, params),
        name: label + ' ' + cutPlan.formatTarget(shapeSide) });
    }
    const row = Math.floor(index / across), col = index % across, partIds = [];
    // Repainting replaces the brush colours and turn, but each surviving
    // part keeps its own cut. A new unit in an exact cell must still span
    // that cell. A fresh grid starts with ordinary ruler cuts.
    const original = existing?.across === across ? existing.cells?.[index] : null;
    const source = original || unit;
    for (const [i, patch] of patches(unit).entries()) {
      const id = 'p' + (parts.length + 1);
      const exactCut = source.type === type ? source.exactCuts?.[i] : source.exactCuts?.some(Boolean);
      const { flipX = 1, flipY = 1, fill = {} } = unit.placements?.[i] || {};
      partIds.push(id);
      parts.push({
        id, shapeId: shapes.get(type).id, x: (col + patch.x) * side, y: (row + patch.y) * side,
        rotation: geo.normAngle(patch.rotation - flipTurn(type, { flipX, flipY })), flipX, flipY,
        scale: side / shapeSide, fabricId: patch.fabricId, fill, ...(exactCut ? { exactCut: true } : {}),
      });
    }
    units.push({ type, partIds });
  }
  const definition = { id: 'blk_library', name: name.trim(), width: size, height: size, parts, construction: { across, units } };
  return { definition, shapes: [...shapes.values()], fabrics };
}

const entry = (input, existing) => blockLibrary.fromDefinition(build(input, existing));

// A local draft has the same fabrics and known source parts. When the unit
// types still match, edit those parts in place in the definition's original
// drawing order. The order in a file can differ from the row order in build.
function updateLinked(state, blockId, input, uid) {
  const copies = gridEdits.linkedCopies(state, blockId);
  if (!copies.ok) return copies;
  const source = blockMath.definitionById(state.blocks, blockId);
  const decoded = decode(source, state.shapes);
  if (!decoded) return { ok: false, message: 'Choose an editable linked block.' };
  const { draft: before, ordered, construction } = decoded;
  if (input.size !== before.size) return { ok: false, message: 'Keep the original size to update linked copies, or save a variation.' };
  const draft = build({ ...input, fabrics: state.fabrics }, before);
  if (input.across !== before.across || input.cells.some((unit, i) => unit.type !== before.cells[i].type))
    return gridEdits.rebuildLinked(state, source, copies.targets, blockLibrary.fromDefinition(draft).clipboard, uid);

  const edits = new Map();
  draft.definition.parts.forEach(({ x, y, rotation, flipX, flipY, fabricId, fill }, i) => {
    const old = ordered[i];
    const next = { ...old, rotation, flipX, flipY, fabricId };
    if (old.fill || Object.keys(fill).length) next.fill = fill;
    // Only turning an hourglass can move a patch within its unit. Keep
    // stored coordinates when they just differ by file rounding.
    if (!matchesPosition(old.x, x, old.scale) || !matchesPosition(old.y, y, old.scale)) {
      next.x = x;
      next.y = y;
    }
    if (!sameValue(old, next)) edits.set(old, next);
  });
  const { name } = draft.definition;
  if (!edits.size && source.name === name)
    return editCore.changeWith(state, { unchanged: true, count: 0, blockId });
  const revised = { ...source, name, construction, parts: source.parts.map((p) => edits.get(p) || p) };
  const blocks = state.blocks.map((b) => b === source ? revised : b);
  return editCore.changeWith(state, { tree: { ...editCore.treeOf(state), blocks }, blockId, count: copies.targets.length });
}

export const blockDraft = { divisions, paint, patches, entry, read, updateLinked };
