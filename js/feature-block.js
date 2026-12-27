/* Replace a rectangle of whole cells by one linked design. Scale a copy of
 * the finished geometry uniformly, leaving seam allowances to the cutter. */

import { blockConstruction } from './block-construction.js';
import { blockMath } from './block-math.js';
import { cutPlan } from './cut-plan.js';
import { editCore } from './edit-core.js';
import { geo } from './geometry.js';
import { cellOf } from './grid-cells.js';
import { gridEdits } from './grid-edits.js';
import { laying } from './laying.js';
import { layout } from './layout.js';
import { quiltChecks } from './quilt-checks.js';

const refused = (message) => ({ ok: false, message });
const { changeWith, gridOrderAfter, freshRecordId, shapeMaker, withoutEmptyNodes } = editCore;
const { LIMITS } = blockMath;

// A frame is real patchwork. Its sides go on first, then the two ends.
// Role references belong to this layer. A saved design can use any of
// the preferred names already, even for a patch that isn't a strip.
function addFrame(parts, order, size, frame, fabricId, maker, uid) {
  const layer = { endsFirst: false };
  for (const { side, x, y, w, h } of blockMath.frameStrips(size, frame)) {
    const params = { w: Math.max(w, h), h: Math.min(w, h) };
    const shape = maker.shapeFor('rectangle', params, () =>
      'Frame ' + cutPlan.formatTarget(params.w) + ' × ' + cutPlan.formatTarget(params.h));
    const name = 'frame_' + side;
    const id = order.includes(name) ? freshRecordId('part', parts, uid) : name;
    layer[side] = id;
    parts.push({ id, shapeId: shape.id, x, y, rotation: h > w ? 90 : 0,
      flipX: 1, flipY: 1, scale: 1, fabricId, exactCut: true });
    order.push(id);
  }
  return layer;
}

function fitted(state, library, size, inset, frameFabricId, uid) {
  const { width, height } = size, [design] = library.designs;
  const block = structuredClone(design.block);
  const scale = Math.min((width - 2 * inset) / block.width, (height - 2 * inset) / block.height);
  if (!Number.isFinite(scale) || scale <= 0) return refused('Choose a smaller frame so the block fits inside it.');
  // Keep the local coordinates exact. Scaling a rounded third of a block
  // can move a patch far enough to lose the draft on the next resize.
  const insetOf = (span, side) => geo.round((span - side * scale) / 2) ? (span - side * scale) / 2 : 0;
  const x = insetOf(width, block.width), y = insetOf(height, block.height);
  const frame = x || y ? { x, y } : null;
  const shapes = layout.libraryOf(state.shapes).concat(library.shapes);
  const maker = shapeMaker(shapes, uid);
  const upright = { rotation: 0, flipX: 1, flipY: 1 };
  // A saved square design may already have a quarter turn. A rectangular
  // frame cannot turn with it, so put that pose on the core alone.
  const bake = blockMath.coveringTurn('straight', size, design.copy.rotation) === null;
  const pose = bake ? { ...design.copy, rotation: blockMath.coveringTurn('straight', block, design.copy.rotation) } : upright;
  const copy = bake ? upright : { ...design.copy };
  const [core] = blockMath.scaledDefinitions([block], scale);
  const order = design.order?.slice() ?? editCore.copyPartOrder(state, state.layout.centre.grids[0], block);
  const parts = core.parts.map(p => bake
    ? { ...p, ...blockMath.placedPart(core, p, { ...pose, x: width / 2, y: height / 2 }) }
    : { ...p, x: p.x + x, y: p.y + y });
  const feature = { ...block, ...size, parts, id: freshRecordId('blk', state.blocks, uid) };
  if (frame) {
    const outer = addFrame(parts, order, size, frame, editCore.knownFabric(state, frameFabricId), maker, uid);
    feature.construction = blockMath.framedConstruction(block, pose, outer);
  }
  if (parts.length > LIMITS.parts || parts.some((p) => p.scale > geo.MAX_PIECE_SCALE))
    return refused('This design needs too many patches or too large a scale. Choose a simpler or larger block.');
  const allShapes = shapes.concat(maker.made);
  if (feature.construction && !blockConstruction.valid(feature, new Map(allShapes.map(s => [s.id, s]))))
    return refused('The block’s sewing plan does not fit this frame. Choose a different size or design.');
  const coverage = quiltChecks.blockCoverage(feature, allShapes);
  if (coverage.minimumGap > cutPlan.tolerance || coverage.outside || coverage.hasOverlap || coverage.uncertain)
    return refused('Choose a complete block without gaps or overlapping patches.');
  return { ok: true, feature, copy, order, frame, shapes: library.shapes.concat(maker.made) };
}

// Keep all surviving ids. Where a full-width band must break around the
// feature, give the new strips and intersections that band's own fabric.
function sashFor(grid, base, fresh) {
  const old = grid.sashing;
  if (!old) return null;
  const sashing = old.cornerstones ? old : { ...old, cornerstones: true, cornerFabric: old.fabric };
  const slots = laying.sashing({ ...grid, sashing }, base.width, base.height);
  const own = {};
  for (const { key } of slots) {
    if (old.own[key]) own[key] = old.own[key];
    else {
      const row = key.split(':')[1];
      own[key] = { ...old.own['a:' + row], id: fresh() };
    }
  }
  return { ...sashing, own };
}

// A feature occupies existing spaces and never resizes a surrounding border.
function source(state) {
  const current = gridEdits.completeGrid(state);
  return current && current.grid.cells.length > 1 ? current : null;
}

function change(original, { index, across, down, entry, frameFabricId, inset = 0 }, uid) {
  const current = source(original);
  if (!current) return refused('Choose a complete linked grid with at least two cells and no other feature block.');
  const { state, grid, block: base } = current;
  const span = { index, across, down };
  if (!laying.spanFits({ ...grid, span })) return refused('Choose two or more spaces that fit inside the grid.');
  if (!Number.isFinite(inset) || inset < 0) return refused('Enter a frame width of zero or more.');
  const expanded = { ...grid, span, arrangement: grid.arrangement === 'alternate' ? 'straight' : grid.arrangement };
  const { w: width, h: height } = laying.spanSize(expanded, base.width, base.height);
  const library = gridEdits.resolve(state, [entry], uid);
  if (!library.ok) return library;
  const fit = fitted(state, library, { width, height }, inset, frameFabricId, uid);
  if (!fit.ok) return fit;

  const added = [], gone = [], displaced = [], names = blockMath.blockNames(state.blocks);
  const fresh = () => {
    const id = layout.freshId(state, uid);
    added.push(id);
    return id;
  };
  const ids = Object.fromEntries(fit.order.map((part) => [part, fresh()]));
  const cells = grid.cells.map((raw, i) => {
    if (i !== index && !laying.coveredBySpan(expanded, i)) return raw;
    const cell = cellOf(raw);
    displaced.push(cell.kind === 'plain' ? 'Plain block' : names.get(cell.block));
    if (cell.kind === 'plain') gone.push(cell.plain.id);
    else gone.push(...Object.values(cell.ids));
    return i === index ? { kind: 'linked', block: fit.feature.id, copy: fit.copy, ids } : { kind: 'empty' };
  });
  const sashing = sashFor(expanded, base, fresh);
  if (sashing) for (const [key, slot] of Object.entries(grid.sashing.own)) {
    if (!sashing.own[key]) gone.push(slot.id);
  }
  const next = { ...expanded, cells, sashing };
  const tidy = withoutEmptyNodes(state.blocks.concat(fit.feature), [next]);
  if (tidy.grids.length > layout.MAX_GRIDS || tidy.blocks.length > LIMITS.definitions)
    return refused('There is no room for another linked block. Remove a grid or unlink some blocks first.');
  const tooMany = editCore.newPiecesRefusal(added.length);
  if (tooMany) return tooMany;
  const over = editCore.pieceCountRefusal(state.pieces.length - gone.length + added.length, state);
  if (over) return refused(over);
  const centre = { ...state.layout.centre, grids: tidy.grids };
  const order = gridOrderAfter(state.order, grid, { added, gone });
  const tree = { blocks: tidy.blocks, layout: { ...state.layout, centre }, order };
  const line = grid.sashing && !grid.sashing.cornerstones ? 'Continuous sashing becomes short strips and matching cornerstones.' : '';
  return changeWith(original, {
    tree, added, shapes: fit.shapes, fabrics: library.fabrics, blockId: fit.feature.id,
    width, height, displaced, frame: fit.frame, line,
  });
}

export const featureBlock = { grid: (state) => source(state)?.grid || null, change };
