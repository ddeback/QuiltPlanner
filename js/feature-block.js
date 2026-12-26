/* Replace a rectangle of whole cells by one linked design. Scale a copy of
 * the finished geometry uniformly, leaving seam allowances to the cutter. */

import { blockMath } from './block-math.js';
import { cutPlan } from './cut-plan.js';
import { editCore } from './edit-core.js';
import { geo } from './geometry.js';
import { gridEdits } from './grid-edits.js';
import { laying } from './laying.js';
import { layout } from './layout.js';
import { mixedGrids } from './mixed-grids.js';
import { quiltChecks } from './quilt-checks.js';
import { targetSize } from './target-size.js';

const refused = (message) => ({ ok: false, message });
const { changeWith, gridOrderAfter, freshRecordId, shapeMaker, withoutEmptyNodes } = editCore;
const { LIMITS } = blockMath;

// A frame is real patchwork. Its sides go on first, then the two ends.
// The four ids let the sewing plan identify the strips inside the block.
function addFrame(parts, order, { width, height }, { x, y }, fabricId, maker) {
  function strip(side, cx, cy, w, h) {
    const params = { w: Math.max(w, h), h: Math.min(w, h) };
    const shape = maker.shapeFor('rectangle', params, () =>
      'Frame ' + cutPlan.formatTarget(params.w) + ' × ' + cutPlan.formatTarget(params.h));
    const id = 'frame_' + side;
    parts.push({ id, shapeId: shape.id, x: geo.round(cx), y: geo.round(cy), rotation: h > w ? 90 : 0,
      flipX: 1, flipY: 1, scale: 1, fabricId });
    order.push(id);
  }
  if (x) {
    strip('left', x / 2, height / 2, x, height - 2 * y);
    strip('right', width - x / 2, height / 2, x, height - 2 * y);
  }
  if (y) {
    strip('top', width / 2, y / 2, width, y);
    strip('bottom', width / 2, height - y / 2, width, y);
  }
}

function fitted(state, library, size, inset, frameFabricId, uid) {
  const { width, height } = size, [design] = library.designs;
  const { block } = design;
  const scale = Math.min((width - 2 * inset) / block.width, (height - 2 * inset) / block.height);
  if (!Number.isFinite(scale) || scale <= 0) return refused('Choose a smaller frame so the block fits inside it.');
  const x = geo.round((width - block.width * scale) / 2);
  const y = geo.round((height - block.height * scale) / 2);
  const frame = x || y ? { x, y } : null;
  const shapes = layout.libraryOf(state.shapes).concat(library.shapes);
  const maker = shapeMaker(shapes, uid);
  let copy = { ...design.copy };
  // A saved square design may already have a quarter turn. A rectangular
  // frame cannot turn with it, so put that pose on the core alone.
  const bake = blockMath.coveringTurn('straight', size, copy.rotation) === null;
  const [core] = blockMath.scaledDefinitions([block], scale);
  const order = design.order.slice();
  const parts = core.parts.map((p) => {
    const pose = bake ? blockMath.lay(core, p, { ...copy, x: width / 2, y: height / 2 }) :
      { x: geo.round(p.x + x), y: geo.round(p.y + y) };
    return { ...p, ...pose };
  });
  if (bake) copy = { rotation: 0, flipX: 1, flipY: 1 };
  if (frame) {
    // A previously framed block may itself have been saved to My blocks.
    for (const part of parts) {
      if (!part.id.startsWith('frame_')) continue;
      const id = freshRecordId('p', parts, uid);
      order[order.indexOf(part.id)] = id;
      part.id = id;
    }
    addFrame(parts, order, size, frame, editCore.knownFabric(state, frameFabricId), maker);
  }
  if (parts.length > LIMITS.parts || parts.some((p) => p.scale > geo.MAX_PIECE_SCALE))
    return refused('This design needs too many patches or too large a scale. Choose a simpler or larger block.');
  const feature = { ...block, ...size, parts, id: freshRecordId('blk', state.blocks, uid) };
  const coverage = quiltChecks.blockCoverage(feature, shapes.concat(maker.made));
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

function change(original, { index, across, down, entry, frameFabricId, inset = 0 }, uid) {
  const state = mixedGrids.combine(original) || original;
  const grid = targetSize.grid(state);
  if (!grid) return refused('Choose a complete linked grid without another feature block.');
  const span = { index, across, down };
  if (!laying.spanFits({ ...grid, span })) return refused('Choose two or more spaces that fit inside the grid.');
  if (!Number.isFinite(inset) || inset < 0) return refused('Enter a frame width of zero or more.');
  const base = state.blocks.find((b) => b.id === grid.block);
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
  const cells = grid.cells.map((cell, i) => {
    if (i !== index && !laying.coveredBySpan(expanded, i)) return cell;
    displaced.push(cell.plain ? 'Plain block' : names.get(cell.block || grid.block));
    if (cell.plain) gone.push(cell.plain.id);
    else gone.push(...Object.values(cell.ids));
    return i === index ? { block: fit.feature.id, copy: fit.copy, ids } : {};
  });
  const sashing = sashFor(expanded, base, fresh);
  if (sashing) for (const [key, slot] of Object.entries(grid.sashing.own)) {
    if (!sashing.own[key]) gone.push(slot.id);
  }
  const next = { ...expanded, cells, sashing };
  const tidy = withoutEmptyNodes(state.blocks.concat(fit.feature), [next]);
  if (mixedGrids.storedCount(tidy.grids) > layout.MAX_GRIDS || tidy.blocks.length > LIMITS.definitions)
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

export const featureBlock = { change };
