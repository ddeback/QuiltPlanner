/* Cell edits prepare one change for quiltEdits.applyChange. A placement takes
 * a block id from this quilt or a detached entry from the block library. */

import { blockMath } from './block-math.js';
import { cutPlan } from './cut-plan.js';
import { editCore } from './edit-core.js';
import { cellOf, placementIntent } from './grid-cells.js';
import { laying } from './laying.js';
import { layout } from './layout.js';
import { mixedGrids } from './mixed-grids.js';
import { patchLibrary } from './patch-library.js';
import { sameValue } from './record-values.js';

const { changeWith, withCentre, gridOrderAfter, withoutEmptyNodes } = editCore;
const refused = (message) => ({ ok: false, message });
const unchanged = (state, blockId) => changeWith(state, { unchanged: true, count: 0, blockId });
const editable = (grid) => Boolean(grid?.block && !grid.span && blockMath.LAYOUTS.includes(grid.arrangement));
const gridOf = (state, id) => state.layout.centre.grids.find((g) => g.id === id && editable(g));
const validIndex = (grid, i) => grid && Number.isInteger(i) && i >= 0 && i < grid.cells.length;
const chooseCell = 'Choose a cell in a straight or turned block grid.';
const unlinked = 'This cell has unlinked pieces. Move or remove those pieces first.';
const badTurn = 'That turn does not fit the cell. Use a square block for quarter turns and on-point settings.';

// The same complete centre can be offered by tools with different framing
// rules. Joining detached grids here only constructs a candidate.
function completeGrid(original) {
  const state = mixedGrids.combine(original) || original;
  const { centre } = state.layout, [grid] = centre.grids;
  if (centre.pieces.length || centre.grids.length !== 1 || !editable(grid) ||
      grid.cells.length !== grid.across * grid.down ||
      grid.cells.some((cell) => !['linked', 'plain'].includes(cellOf(cell)?.kind))) return null;
  const block = blockMath.definitionById(state.blocks, grid.block), gap = grid.sashing?.width || 0;
  if (!block || !editCore.fillsCentre(centre, grid, laying.gridSize(grid, block))) return null;
  return { state, grid, block, gap };
}

// An empty destination moves the entire copy into the hole. The ids and
// drawing order travel with the block, including any hand turns or mirrors.
function swap(state, gridId, from, to) {
  const grid = gridOf(state, gridId);
  if (!validIndex(grid, from) || !validIndex(grid, to)) return refused(chooseCell);
  const a = cellOf(grid.cells[from]), b = cellOf(grid.cells[to]);
  if (!a || !b) return refused(chooseCell);
  if (a.kind === 'independent' || b.kind === 'independent') return refused(unlinked);
  const count = Number(a.kind !== 'empty') + Number(b.kind !== 'empty');
  if (from === to || !count) return unchanged(state);
  const cells = grid.cells.slice();
  cells[from] = grid.cells[to];
  cells[to] = grid.cells[from];
  const { centre } = state.layout;
  const grids = centre.grids.map((g) => g === grid ? { ...g, cells } : g);
  return changeWith(state, { tree: withCentre(state, { ...centre, grids }), count });
}

// Resolve the second checkerboard design against the records the first
// brought with it. The two files can share swatches or reuse unrelated ids.
function resolve(state, entries, uid) {
  const shapes = [], fabrics = [], designs = [];
  let blocks = state.blocks;
  for (const intent of entries.map(placementIntent)) {
    const { kind } = intent;
    if (kind === 'local') {
      const block = blockMath.definitionById(state.blocks, intent.block);
      if (!block) return refused('Choose a block that is still in this quilt.');
      designs.push({ kind, block, copy: { rotation: 0, flipX: 1, flipY: 1 } });
      continue;
    }
    const { entry } = intent;
    const source = entry?.clipboard, block = source?.blocks?.[0], copy = entry?.copy;
    if (!copy || source?.blocks?.length !== 1 || !block?.parts?.length ||
        ![source.pieces, source.fabrics, source.shapes].every(Array.isArray) ||
        block.parts.length > blockMath.LIMITS.parts || !blockMath.isBlockName(block.name) ||
        !blockMath.isIntact(block, source.pieces)) return refused('Choose one complete linked block.');
    if (!mixedGrids.validPose('straight', block, copy))
      return refused('Choose a block that fits a straight grid.');
    const library = { shapes: layout.libraryOf(state.shapes).concat(shapes), fabrics: state.fabrics.concat(fabrics), blocks };
    const incoming = patchLibrary.resolve(library, source, uid);
    if (!incoming.ok) return incoming;
    shapes.push(...incoming.shapes);
    fabrics.push(...incoming.fabrics);
    if (incoming.blocks.length) blocks = blocks.concat(incoming.blocks);
    const id = incoming.pieces[0].block.id;
    designs.push({ kind, block: blockMath.definitionById(blocks, id), order: incoming.pieces.map((p) => p.block.part), copy });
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
function placementPlan(state, targets, designs, keepPoses) {
  const defaults = new Set(targets.map(({ grid }) => grid.block));
  for (const id of defaults) {
    const size = blockMath.definitionById(state.blocks, id);
    if (designs.every(({ block }) => mixedGrids.sameSize(size, block))) continue;
    const f = cutPlan.formatInches;
    return refused('Choose a block that finishes at ' + f(size.width) + ' × ' + f(size.height) + ' to fit this grid.');
  }

  const edits = new Map(), layers = new Map();
  let count = 0, adding = 0, removing = 0;
  for (const { grid, index, pick = 0 } of targets) {
    const { kind, block, order, copy } = designs[pick], cell = cellOf(grid.cells[index]);
    if (!cell) return refused(chooseCell);
    if (cell.kind === 'independent') return refused(unlinked);
    let edit;
    if (cell.kind === 'linked' && cell.block === block.id) {
      if (kind === 'local') continue;
      if (!planLinkedCopy(cell, designs[pick], keepPoses || designs.length === 2, layers)) continue;
      edit = { index, copy };
    } else {
      const gone = cell.kind === 'linked' ? Object.values(cell.ids) : cell.kind === 'plain' ? [cell.plain.id] : [];
      adding += block.parts.length;
      removing += gone.length;
      edit = { index, block, order, gone, copy: keepPoses && cell.kind === 'linked' ? cell.copy : copy };
    }
    if (!mixedGrids.validPose(grid.arrangement, block, edit.copy)) return refused(badTurn);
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
  const plan = placementPlan(state, targets, designs, keepPoses);
  if (!plan.ok) return plan;
  const { edits, layers } = plan;
  const { centre } = state.layout, added = [];
  let baseOrder = state.order;
  const grids = centre.grids.map((grid) => {
    if (!edits.has(grid)) return grid;
    const cells = grid.cells.slice(), filling = [], orders = new Map();
    for (const edit of edits.get(grid)) {
      const { index, block, copy } = edit;
      if (!block) {
        cells[index] = { ...cells[index], copy: { ...copy } };
        continue;
      }
      // A library snapshot supplies its own layers. Local designs take
      // their layers once per destination grid, even in a batch edit.
      if (!orders.has(block)) orders.set(block, edit.order ?? editCore.copyPartOrder(state, grid, block));
      const { ids, added: fresh } = editCore.freshCopyIds(state, orders.get(block), uid);
      added.push(...fresh);
      if (edit.gone.length) assignLayers(layers, edit.gone, fresh);
      else filling.push(...fresh);
      cells[index] = { kind: 'linked', block: block.id, copy: { ...copy }, ids };
    }
    if (filling.length) baseOrder = gridOrderAfter(baseOrder, grid, { added: filling });
    return mixedGrids.withCells(grid, cells);
  });
  const { order, count } = restoreLayers(baseOrder, layers, plan.count);
  if (!count) return unchanged(state, blockId);
  if (!edits.size) return changeWith(state, { tree: { ...editCore.treeOf(state), order }, count, blockId });
  if (!mixedGrids.validTurns(grids, blocks)) return refused(badTurn);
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
  const targets = grid.cells.flatMap((cell, index) => cellOf(cell)?.kind === 'empty' ? [{ grid, index }] : []);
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
      const instance = cellOf(cell);
      if (instance?.kind === 'linked' && instance.block === blockId) targets.push({ grid, index });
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

// Reuse the definition's own drawing slots. Only new parts reference
// draft shapes. A surviving part can already use the same id in the quilt.
function revisedDefinition(source, { definition: design, replacements }, shapeIds) {
  const byId = new Map(design.parts.map((p) => [p.id, p])), slots = new Map();
  for (const { before, after } of replacements) {
    assignLayers(slots, before, after);
    for (const id of after) {
      const part = byId.get(id);
      byId.set(id, { ...part, shapeId: shapeIds.get(part.shapeId) });
    }
  }
  const drawing = restoreLayers(source.parts.map((p) => p.id), slots, 0);
  const parts = drawing.order.map((id) => byId.get(id));
  const construction = replacements.length ? design.construction : source.construction;
  return { ...source, name: design.name, parts, construction };
}

// A local draft edits the original design, even if another definition
// looks identical. Each copy has its own slots for each changed unit.
function rebuildLinked(state, source, targets, draft, uid) {
  const { replacements } = draft, count = targets.length, blockId = source.id;
  const addedParts = replacements.flatMap(({ after }) => after);
  const removedParts = replacements.flatMap(({ before }) => before);
  const tooMany = replacementRefusal(state, count * addedParts.length, count * removedParts.length);
  if (tooMany) return tooMany;

  const shapes = patchLibrary.resolveShapes(state, draft, uid);
  const revised = revisedDefinition(source, draft, shapes.ids);
  if (sameValue(revised, source)) return unchanged(state, blockId);
  const blocks = state.blocks.map((block) => block === source ? revised : block);
  if (!replacements.length)
    return changeWith(state, { tree: { ...editCore.treeOf(state), blocks }, count, blockId });

  const cellsByGrid = new Map(), layers = new Map(), added = [];
  for (const { grid, index } of targets) {
    if (!cellsByGrid.has(grid)) cellsByGrid.set(grid, grid.cells.slice());
    const cell = grid.cells[index], fresh = editCore.freshCopyIds(state, addedParts, uid);
    const ids = { ...cell.ids, ...fresh.ids };
    for (const id of removedParts) delete ids[id];
    for (const { before, after } of replacements)
      assignLayers(layers, before.map((id) => cell.ids[id]), after.map((id) => ids[id]));
    added.push(...fresh.added);
    cellsByGrid.get(grid)[index] = { ...cell, ids };
  }
  const { centre } = state.layout;
  const grids = centre.grids.map((grid) => cellsByGrid.has(grid) ? { ...grid, cells: cellsByGrid.get(grid) } : grid);
  const { order } = restoreLayers(state.order, layers, count);
  const tree = withCentre({ ...state, blocks }, { ...centre, grids }, order);
  return changeWith(state, { tree, added, shapes: shapes.made, count, blockId });
}

export const gridEdits = { completeGrid, editable, resolve, swap, place, fillEmpty, checkerboard, linkedCopies, replaceLinked, rebuildLinked };
