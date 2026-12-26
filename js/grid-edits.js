/* Cell edits prepare one change for quiltEdits.applyChange. A placement takes
 * a block id from this quilt or a detached entry from the block library. */

import { blockMath } from './block-math.js';
import { cutPlan } from './cut-plan.js';
import { editCore } from './edit-core.js';
import { layout } from './layout.js';
import { mixedGrids } from './mixed-grids.js';
import { patchLibrary } from './patch-library.js';
import { store } from './store.js';

const { changeWith, withCentre, gridOrderAfter, withoutEmptyNodes } = editCore;
const refused = (message) => ({ ok: false, message });
const unchanged = (state, blockId) => changeWith(state, { unchanged: true, count: 0, blockId });
const editable = (grid) => Boolean(grid?.block && !grid.span && blockMath.LAYOUTS.includes(grid.arrangement));
const gridOf = (state, id) => state.layout.centre.grids.find((g) => g.id === id && editable(g));
const definitionOf = (state, id) => state.blocks.find((d) => d.id === id);
const validIndex = (grid, i) => grid && Number.isInteger(i) && i >= 0 && i < grid.cells.length;
const empty = (cell) => !cell.copy && !cell.plain && !cell.pieces;
const designOf = (grid, cell) => cell.copy && (cell.block || grid.block);
const chooseCell = 'Choose a cell in a straight or turned block grid.';
const unlinked = 'This cell has unlinked pieces. Move or remove those pieces first.';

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

// Check the complete request before making any piece ids. A large fill
// could otherwise expand thousands of copies of a many-part definition.
function replace(state, targets, entries, uid, keepPoses = false) {
  if (targets.some(({ grid, index }) => grid.cells[index].pieces)) return refused(unlinked);
  const library = resolve(state, entries, uid);
  if (!library.ok) return library;
  const { shapes, fabrics, blocks, designs } = library, blockId = designs[0].block.id;
  const edits = new Map();
  let count = 0, adding = 0, removing = 0;
  for (const { grid, index, pick = 0 } of targets) {
    const { block, order, copy } = designs[pick], size = definitionOf(state, grid.block);
    if (!mixedGrids.sameSize(size, block)) {
      const f = cutPlan.formatInches;
      return refused('Choose a block that finishes at ' + f(size.width) + ' × ' + f(size.height) + ' to fit this grid.');
    }
    const cell = grid.cells[index], same = designOf(grid, cell) === block.id;
    // A local design id carries no explicit turn. Choosing it again should
    // leave a hand-turned or mirrored copy exactly as it was.
    if (same && (keepPoses || entries.length === 2 || typeof entries[pick] === 'string' || store.sameValue(copy, cell.copy))) continue;
    const gone = same ? [] : cell.plain ? [cell.plain.id] : Object.values(cell.ids || {});
    if (!same) adding += order.length;
    removing += gone.length;
    if (!edits.has(grid)) edits.set(grid, []);
    edits.get(grid).push({ index, block, order, same, gone, copy: keepPoses ? cell.copy : copy });
    count++;
  }
  if (!count) return unchanged(state, blockId);
  const tooMany = editCore.newPiecesRefusal(adding);
  if (tooMany) return tooMany;
  const message = editCore.pieceCountRefusal(state.pieces.length + adding - removing, state);
  if (message) return refused(message);

  const { centre } = state.layout, added = [];
  let order = state.order;
  const grids = centre.grids.map((grid) => {
    if (!edits.has(grid)) return grid;
    const cells = grid.cells.slice(), ids = { added: [], gone: [] };
    for (const edit of edits.get(grid)) {
      const { index, block, copy } = edit;
      if (edit.same) {
        cells[index] = { ...cells[index], copy: { ...copy } };
        continue;
      }
      ids.gone.push(...edit.gone);
      const parts = Object.fromEntries(edit.order.map((part) => {
        const id = layout.freshId(state, uid);
        ids.added.push(id);
        return [part, id];
      }));
      cells[index] = { copy: { ...copy }, ids: parts };
      if (block.id !== grid.block) cells[index].block = block.id;
    }
    order = gridOrderAfter(order, grid, ids);
    added.push(...ids.added);
    return mixedGrids.withCells(grid, cells);
  });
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
      if (cell.copy && designOf(grid, cell) === blockId) targets.push({ grid, index });
    });
  }
  if (targets.some(({ grid }) => grid.span)) return refused('A feature block fixes the sections of this grid. Save a variation instead.');
  if (!targets.length) return refused('This design has no linked copies in the quilt.');
  return { ok: true, targets };
}

// A different patch structure needs new placements at the old poses.
function replaceLinked(state, blockId, entry, uid) {
  const copies = linkedCopies(state, blockId);
  return copies.ok ? replace(state, copies.targets, [entry], uid, true) : copies;
}

export const gridEdits = { editable, resolve, swap, place, fillEmpty, checkerboard, linkedCopies, replaceLinked };
