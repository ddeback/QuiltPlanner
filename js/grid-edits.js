/* Cell edits prepare one change for quiltEdits.applyChange. A placement takes
 * a block id from this quilt or a detached entry from the block library. */

import { blockMath } from './block-math.js';
import { cutPlan } from './cut-plan.js';
import { editCore } from './edit-core.js';
import { geo } from './geometry.js';
import { layout } from './layout.js';
import { mixedGrids } from './mixed-grids.js';
import { patchLibrary } from './patch-library.js';
import { sameValue } from './record-values.js';

const { changeWith, withCentre, gridOrderAfter, withoutEmptyNodes } = editCore;
const refused = (message) => ({ ok: false, message });
const unchanged = (state, blockId) => changeWith(state, { unchanged: true, count: 0, blockId });
const editable = (grid) => Boolean(grid?.block && !grid.span && blockMath.LAYOUTS.includes(grid.arrangement));
const gridOf = (state, id) => state.layout.centre.grids.find((g) => g.id === id && editable(g));
const definitionOf = (state, id) => state.blocks.find((d) => d.id === id);
const validIndex = (grid, i) => grid && Number.isInteger(i) && i >= 0 && i < grid.cells.length;
const empty = (cell) => !cell.copy && !cell.plain && !cell.pieces;
const linkedTo = (grid, cell, id) => cell.copy && (cell.block || grid.block) === id;
const chooseCell = 'Choose a cell in a straight or turned block grid.';
const unlinked = 'This cell has unlinked pieces. Move or remove those pieces first.';

const span = (n, size, gap) => geo.round(n * size + (n - 1) * gap);

// The same complete centre can be offered by tools with different framing
// rules. Joining detached grids here only constructs a candidate.
function completeGrid(original) {
  const state = mixedGrids.combine(original) || original;
  const { centre } = state.layout, [grid] = centre.grids;
  if (centre.pieces.length || centre.grids.length !== 1 || !editable(grid) ||
      grid.cells.length !== grid.across * grid.down || grid.cells.some((cell) => !cell.copy && !cell.plain)) return null;
  const block = definitionOf(state, grid.block), gap = grid.sashing?.width || 0;
  if (!block || !editCore.fillsCentre(centre, grid, {
    w: span(grid.across, block.width, gap), h: span(grid.down, block.height, gap),
  })) return null;
  return { state, grid, block, gap };
}

// An empty destination moves the entire copy into the hole. The ids and
// drawing order travel with the block, including any hand turns or mirrors.
function swap(state, gridId, from, to) {
  const grid = gridOf(state, gridId);
  if (!validIndex(grid, from) || !validIndex(grid, to)) return refused(chooseCell);
  const a = grid.cells[from], b = grid.cells[to];
  if (a.pieces || b.pieces) return refused(unlinked);
  if (from === to || (empty(a) && empty(b))) return unchanged(state);
  const cells = grid.cells.slice();
  cells[from] = b;
  cells[to] = a;
  const { centre } = state.layout;
  const grids = centre.grids.map((g) => g === grid ? { ...g, cells } : g);
  return changeWith(state, { tree: withCentre(state, { ...centre, grids }), count: empty(a) || empty(b) ? 1 : 2 });
}

// Resolve the second checkerboard design against the records the first
// brought with it. The two files can share swatches or reuse unrelated ids.
function resolve(state, entries, uid) {
  const shapes = [], fabrics = [], designs = [];
  let blocks = state.blocks;
  for (const entry of entries) {
    if (typeof entry === 'string') {
      const block = definitionOf(state, entry);
      if (!block) return refused('Choose a block that is still in this quilt.');
      designs.push({ block, order: block.parts.map((part) => part.id), copy: { rotation: 0, flipX: 1, flipY: 1 } });
      continue;
    }
    const source = entry?.clipboard, block = source?.blocks?.[0], copy = entry?.copy;
    if (!copy || source?.blocks?.length !== 1 || !block?.parts?.length ||
        ![source.pieces, source.fabrics, source.shapes].every(Array.isArray) ||
        ![copy.flipX, copy.flipY].every((flip) => flip === 1 || flip === -1) ||
        block.parts.length > blockMath.LIMITS.parts || !blockMath.isBlockName(block.name) ||
        !blockMath.isIntact(block, source.pieces)) return refused('Choose one complete linked block.');
    if (blockMath.coveringTurn('straight', block, copy.rotation) === null)
      return refused('Choose a block that fits a straight grid.');
    const library = { shapes: layout.libraryOf(state.shapes).concat(shapes), fabrics: state.fabrics.concat(fabrics), blocks };
    const incoming = patchLibrary.resolve(library, source, uid);
    if (!incoming.ok) return incoming;
    shapes.push(...incoming.shapes);
    fabrics.push(...incoming.fabrics);
    if (incoming.blocks.length) blocks = blocks.concat(incoming.blocks);
    const id = incoming.pieces[0].block.id;
    designs.push({ block: blocks.find((d) => d.id === id), order: incoming.pieces.map((p) => p.block.part), copy });
  }
  if (designs.length === 2 && designs[0].block === designs[1].block)
    return refused('Choose two different designs for a checkerboard.');
  return { ok: true, shapes, fabrics, blocks, designs };
}

// Check the full batch before making any piece ids. A large fill or a draft
// rebuild could otherwise expand thousands of copies of a many-part block.
function replacementRefusal(state, adding, removing) {
  const tooMany = editCore.newPiecesRefusal(adding);
  if (tooMany) return tooMany;
  const message = editCore.pieceCountRefusal(state.pieces.length + adding - removing, state);
  return message ? refused(message) : null;
}

// One placement per occupied cell, keyed by all of its former drawing slots.
function assignLayers(layers, previous, ids, counted = true) {
  const placement = { ids, last: previous.length - 1, next: 0, counted };
  for (const id of previous) layers.set(id, placement);
}

// A saved copy can change the drawing order of an existing design even
// when the pose stays the same. A local id supplies no order or pose.
function planLinkedCopy(cell, design, keepPose, layers) {
  const { order, copy } = design;
  const poseChanged = !keepPose && !sameValue(copy, cell.copy);
  if (order.length > 1) {
    const ids = order.map((part) => cell.ids[part]);
    assignLayers(layers, ids, ids, poseChanged);
  }
  return poseChanged;
}

// Only a checkerboard has two designs, and it uses both in the same grid.
// Replacing linked copies can span several grids with different defaults.
function placementPlan(state, targets, entries, designs, keepPoses) {
  const defaults = new Set(targets.map(({ grid }) => grid.block));
  for (const id of defaults) {
    const size = definitionOf(state, id);
    if (designs.every(({ block }) => mixedGrids.sameSize(size, block))) continue;
    const f = cutPlan.formatInches;
    return refused('Choose a block that finishes at ' + f(size.width) + ' × ' + f(size.height) + ' to fit this grid.');
  }

  const edits = new Map(), layers = new Map();
  let count = 0, adding = 0, removing = 0;
  for (const { grid, index, pick = 0 } of targets) {
    const { block, order, copy } = designs[pick], cell = grid.cells[index];
    let edit;
    if (linkedTo(grid, cell, block.id)) {
      if (typeof entries[pick] === 'string') continue;
      if (!planLinkedCopy(cell, designs[pick], keepPoses || entries.length === 2, layers)) continue;
      edit = { index, copy };
    } else {
      const gone = cell.plain ? [cell.plain.id] : Object.values(cell.ids || {});
      adding += order.length;
      removing += gone.length;
      edit = { index, block, order, gone, copy: keepPoses ? cell.copy : copy };
    }
    if (!edits.has(grid)) edits.set(grid, []);
    edits.get(grid).push(edit);
    count++;
  }
  return replacementRefusal(state, adding, removing) || { ok: true, edits, layers, count };
}

// Fill each copy's slots back to front, preserving interleaved pieces. Drop
// unused slots and place surplus patches in that copy's final slot.
function restoreLayers(order, layers, count) {
  if (layers.size) order = order.flatMap((id) => {
    const placement = layers.get(id);
    if (!placement) return id;
    const i = placement.next++;
    if (!placement.counted && placement.ids[i] !== id) {
      placement.counted = true;
      count++;
    }
    return i === placement.last ? placement.ids.slice(i) : placement.ids.slice(i, i + 1);
  });
  return { order, count };
}

function replace(state, targets, entries, uid, keepPoses = false) {
  if (targets.some(({ grid, index }) => grid.cells[index].pieces)) return refused(unlinked);
  const library = resolve(state, entries, uid);
  if (!library.ok) return library;
  const { shapes, fabrics, blocks, designs } = library, blockId = designs[0].block.id;
  const plan = placementPlan(state, targets, entries, designs, keepPoses);
  if (!plan.ok) return plan;
  const { edits, layers } = plan;
  const { centre } = state.layout, added = [];
  let baseOrder = state.order;
  const grids = centre.grids.map((grid) => {
    if (!edits.has(grid)) return grid;
    const cells = grid.cells.slice(), filling = [];
    for (const edit of edits.get(grid)) {
      const { index, block, copy } = edit;
      if (!block) {
        cells[index] = { ...cells[index], copy: { ...copy } };
        continue;
      }
      const fresh = edit.order.map(() => layout.freshId(state, uid));
      added.push(...fresh);
      if (edit.gone.length) assignLayers(layers, edit.gone, fresh);
      else filling.push(...fresh);
      const parts = Object.fromEntries(edit.order.map((part, i) => [part, fresh[i]]));
      cells[index] = { copy: { ...copy }, ids: parts };
      if (block.id !== grid.block) cells[index].block = block.id;
    }
    if (filling.length) baseOrder = gridOrderAfter(baseOrder, grid, { added: filling });
    return mixedGrids.withCells(grid, cells);
  });
  const { order, count } = restoreLayers(baseOrder, layers, plan.count);
  if (!count) return unchanged(state, blockId);
  if (!edits.size) return changeWith(state, { tree: { ...editCore.treeOf(state), order }, count, blockId });
  if (mixedGrids.storedCount(grids) > layout.MAX_GRIDS)
    return refused('Too many linked blocks to save. Remove a grid or unlink some blocks first.');
  const tidy = withoutEmptyNodes(blocks, grids);
  const tree = withCentre({ ...state, blocks: tidy.blocks }, { ...centre, grids: tidy.grids }, order);
  return changeWith(state, { tree, added, shapes, fabrics, count, blockId });
}

function place(state, gridId, index, entry, uid) {
  const grid = gridOf(state, gridId);
  if (!validIndex(grid, index)) return refused(chooseCell);
  return replace(state, [{ grid, index }], [entry], uid);
}

function fillEmpty(state, gridId, entry, uid) {
  const grid = gridOf(state, gridId);
  if (!grid) return refused(chooseCell);
  const targets = grid.cells.flatMap((cell, index) => empty(cell) ? [{ grid, index }] : []);
  if (!targets.length) return refused('There are no empty cells in this grid.');
  return replace(state, targets, [entry], uid);
}

function checkerboard(state, gridId, a, b, uid) {
  const grid = gridOf(state, gridId);
  if (!grid) return refused(chooseCell);
  if (grid.cells.length < 2) return refused('A checkerboard needs at least two cells.');
  const targets = grid.cells.map((_, index) => ({
    grid, index, pick: (Math.floor(index / grid.across) + index % grid.across) % 2,
  }));
  return replace(state, targets, [a, b], uid);
}

// The studio and the edit must agree about which copies can change.
// Unlinked cells are independent. Section layouts can only be saved as variations.
function linkedCopies(state, blockId) {
  const targets = [];
  for (const grid of state.layout.centre.grids) {
    grid.cells.forEach((cell, index) => {
      if (linkedTo(grid, cell, blockId)) targets.push({ grid, index });
    });
  }
  if (targets.some(({ grid }) => grid.span)) return refused('A feature block fixes the sections of this grid. Save a variation instead.');
  if (!targets.length) return refused('This design has no linked copies in the quilt.');
  return { ok: true, targets };
}

// Replace the linked copies with a design from the library.
function replaceLinked(state, blockId, entry, uid) {
  const copies = linkedCopies(state, blockId);
  return copies.ok ? replace(state, copies.targets, [entry], uid, true) : copies;
}

// A local draft uses this quilt's fabrics and edits the original definition,
// even when another design has identical parts. Only shapes need matching.
function rebuildLinked(state, source, targets, draft, uid) {
  const [design] = draft.blocks, count = targets.length;
  const adding = count * design.parts.length, removing = count * source.parts.length;
  const tooMany = replacementRefusal(state, adding, removing);
  if (tooMany) return tooMany;

  const shapes = patchLibrary.resolveShapes(state, draft, uid);
  const parts = design.parts.map((part) => ({ ...part, shapeId: shapes.ids.get(part.shapeId) }));
  const revised = { ...source, name: design.name, parts };
  const blocks = state.blocks.map((block) => block === source ? revised : block);
  const cellsByGrid = new Map(), layers = new Map(), added = [];
  for (const { grid, index } of targets) {
    if (!cellsByGrid.has(grid)) cellsByGrid.set(grid, grid.cells.slice());
    const cell = grid.cells[index], fresh = parts.map(() => layout.freshId(state, uid));
    added.push(...fresh);
    const ids = Object.fromEntries(parts.map((part, i) => [part.id, fresh[i]]));
    cellsByGrid.get(grid)[index] = { ...cell, ids };
    assignLayers(layers, Object.values(cell.ids), fresh);
  }
  const { centre } = state.layout;
  const grids = centre.grids.map((grid) => cellsByGrid.has(grid) ? { ...grid, cells: cellsByGrid.get(grid) } : grid);
  const { order } = restoreLayers(state.order, layers, count);
  const tree = withCentre({ ...state, blocks }, { ...centre, grids }, order);
  return changeWith(state, { tree, added, shapes: shapes.made, count, blockId: source.id });
}

export const gridEdits = { completeGrid, span, editable, resolve, swap, place, fillEmpty, checkerboard, linkedCopies, replaceLinked, rebuildLinked };
