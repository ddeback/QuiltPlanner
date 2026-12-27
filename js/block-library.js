/* A library block is one complete placement and its own shapes and fabrics.
 * The editor's paste handles matching those records to the destination. These
 * readers never open a project in the editor or write to the current quilt. */

import { blockMath } from './block-math.js';
import { blocks } from './blocks.js';
import { geo } from './geometry.js';
import { layout } from './layout.js';
import { patchLibrary } from './patch-library.js';
import { projectFiles } from './project-files.js';
import { quiltChecks } from './quilt-checks.js';
import { recordChecks } from './record-checks.js';

const { LIMITS, ON_POINT, CELL_KIND, isLoose } = blockMath;
const invalidSelection = 'Select one whole linked block or the loose pieces of one block.';

function blockName(value) {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!blockMath.isBlockName(name)) throw new Error('Use a block name of 1 to ' + LIMITS.nameLength + ' characters.');
  return name;
}

// A standalone one-cell project also serves as the view for a thumbnail
// and cutting plan. Keep the cell's pose, the part ids and the drawing order.
function stateOf(entry) {
  const { width, height, clipboard, copy } = entry;
  const name = blockName(entry.name), block = { ...clipboard.blocks[0], name };
  const tree = layout.emptyTree(width, height);
  // A definition without any linked copies starts with the parts themselves.
  const ids = Object.fromEntries(clipboard.pieces.map((p) => [p.block?.part ?? p.id, p.id]));
  tree.blocks = [block];
  tree.order = clipboard.pieces.map((p) => p.id);
  tree.layout.centre.grids = [{
    id: 'grd_library', block: block.id, left: 0, top: 0, across: 1, down: 1,
    arrangement: blockMath.coveringGrid(block, copy.rotation).arrangement,
    cells: [{ kind: 'linked', block: block.id, copy, ids }], plainFabric: null, triangles: null, sashing: null,
  }];
  const view = layout.view(tree, clipboard.shapes);
  return {
    name, locked: false, quilt: { ...recordChecks.defaultQuilt(), width, height },
    ...tree, pieces: view.pieces, shapes: view.shapes, fabrics: clipboard.fabrics,
  };
}

function entryOf(state, definition, pieces, pose, value) {
  const name = blockName(value), copy = { ...pose };
  // A newly grouped selection has not been installed in the source quilt.
  // Capture its finished definition, including the order of the new units.
  const library = { blocks: [definition], shapes: state.shapes, fabrics: state.fabrics };
  const clipboard = patchLibrary.capture(library, pieces, [{ definition, pieces }]);
  const missing = patchLibrary.missing(clipboard);
  if (missing) throw new Error('Cannot use ' + name + '. The block is missing a ' + missing + '.');
  clipboard.blocks[0] = { ...clipboard.blocks[0], name };
  const { arrangement } = blockMath.coveringGrid(definition, copy.rotation);
  const side = arrangement === ON_POINT ? geo.round(definition.width * Math.SQRT2) : null;
  const entry = { name, width: side ?? definition.width, height: side ?? definition.height, clipboard, copy };
  // The source block can be anywhere in a bordered or sashed quilt.
  clipboard.pieces = stateOf(entry).pieces;
  return entry;
}

// An unplaced definition already has local coordinates and a known extent.
// Use those directly, without making a bounding box from a rounded view.
function fromDefinition({ definition, shapes, fabrics }) {
  return entryOf({ shapes, fabrics }, definition, definition.parts,
    { rotation: 0, flipX: 1, flipY: 1 }, definition.name);
}

function linked(state, pieces, name) {
  const first = pieces[0], link = first.block;
  const definition = blockMath.definitionById(state.blocks, link.id);
  if (!definition || !pieces.every((p) => p.block?.placed === link.placed) || !blockMath.isIntact(definition, pieces))
    throw new Error(invalidSelection);
  const grid = state.layout.centre.grids.find((g) => g.id === first.origin.node);
  return entryOf(state, definition, pieces, grid.cells[first.origin.cell].copy, name ?? definition.name);
}

// Repeat the selected patches in centre coordinates on a blank canvas.
// A freed cell can travel with its neighbours without carrying its grid.
function loose(state, pieces, name, key = 'library') {
  if (!pieces.length || !pieces.every((p) => isLoose(p) || p.origin.kind === CELL_KIND)) throw new Error(invalidSelection);
  const ids = pieces.map((p) => p.id);
  const tree = layout.emptyTree(state.quilt.width, state.quilt.height);
  tree.layout.centre.pieces = pieces.map(recordChecks.pieceAsStored);
  tree.order = ids;
  const scratch = { ...state, ...tree, pieces: layout.view(tree, state.shapes).pieces };
  const change = blocks.repeat(scratch, ids, { name, across: 1, down: 1 }, (prefix) => prefix + '_' + key);
  if (!change.ok) throw new Error(change.message);
  const [definition] = change.tree.blocks;
  if (definition.parts.length !== pieces.length) throw new Error('Every selected piece needs a readable shape.');
  const view = layout.view(change.tree, state.shapes);
  return entryOf(state, definition, view.pieces, change.tree.layout.centre.grids[0].cells[0].copy, definition.name);
}

function fromSelection(state, ids, name) {
  const wanted = new Set(ids);
  const selected = state.pieces.filter((p) => wanted.has(p.id));
  if (selected.length !== wanted.size || !selected.length) throw new Error(invalidSelection);
  if (selected[0].block) return linked(state, selected, name);
  return loose(state, layout.piecesInCentre(state, selected), name);
}

function read(data, { opened, repairs } = projectFiles.readProjectFile(data)) {
  // Normal Open may repair a quilt. A library import must not silently drop
  // a definition, a patch or an image and offer the result as a whole block.
  if (recordChecks.wasRepaired(repairs) || (data.blocks?.length ?? 0) !== opened.tree.blocks.length)
    throw new Error('This quilt needs repairs. Open it separately and check its blocks before importing.');
  if (opened.unavailable?.length)
    throw new Error('A fabric photo is unavailable. Open the quilt separately and retry the photo before importing.');
  const { pieces, shapes, width, height } = layout.view(opened.tree, opened.shapes);
  return { ...opened.tree, name: opened.name, quilt: { ...opened.quilt, width, height }, pieces, shapes, fabrics: opened.fabrics };
}

const fromFile = (text) => entries(read(JSON.parse(text)));

async function fromBrowserFile(text, readBrowserFile) {
  const data = JSON.parse(text);
  return entries(read(data, await readBrowserFile(data)));
}

function entries(state) {
  if (!state.blocks.length) {
    if (!state.pieces.length) throw new Error('This quilt has no pieces.');
    return [{ ...fromSelection(state, state.order, state.name), fromLoose: true }];
  }
  // One entry per definition, preserving the first placement of each in
  // drawing order, including the orientation of a saved one-block file.
  const first = new Map();
  for (const piece of state.pieces) {
    if (!piece.block) continue;
    const { id, placed } = piece.block;
    if (!first.has(id)) first.set(id, []);
    const group = first.get(id);
    if (!group.length || group[0].block.placed === placed) group.push(piece);
  }
  return state.blocks.map((definition) => {
    const pieces = first.get(definition.id);
    if (pieces) return linked(state, pieces);
    // Unlink can free every cell while the grid still names its original
    // definition. Use that definition, not the independently edited cells.
    return fromDefinition({ definition, shapes: state.shapes, fabrics: state.fabrics });
  });
}

// Only the on-point sample needs this transform. Turn the first Irish Chain
// diamond upright and undo file rounding on its 2-inch patch grid here,
// keeping imported blocks and ordinary placements at their stored precision.
function upright(piece, side) {
  const half = side / Math.SQRT2;
  const [x, y] = geo.rotateAround([piece.x, piece.y], [half, half], -45);
  const position = (n) => Math.round((n - half + side / 2) * 1000) / 1000;
  return { ...piece, x: position(x), y: position(y), rotation: geo.normAngle(piece.rotation - 45) };
}

function samples(data) {
  return Object.entries(data.blocks).map(([slug, { side, name, onPoint, featureDefault }]) => {
    const state = read(data.files[slug]);
    if (onPoint) state.pieces = state.pieces.map((p) => upright(p, side));
    const inside = quiltChecks.readable(state).filter(({ box }) =>
      box.minX >= -0.001 && box.minY >= -0.001 && box.maxX <= side + 0.001 && box.maxY <= side + 0.001);
    const entry = loose(state, inside.map(({ piece }) => piece), name || state.name, slug);
    return { ...entry, slug, featureDefault };
  });
}

// A repeated example uses one editable grid. Its layout and sewing settings
// come from the sample, independent of the currently open quilt.
function repeatExample(entry) {
  const state = stateOf(entry), { grid, sewing } = entry.example;
  let serial = 0;
  const change = blocks.changeBlocks(state, state.layout.centre.grids[0].id,
    grid, (prefix) => prefix + '_demo_' + (++serial));
  if (!change.ok) throw new Error(change.message);
  const { width, height, pieces, shapes } = layout.view(change.tree, state.shapes);
  const quilt = { ...state.quilt, width, height, sewing: { ...sewing } };
  return { ...state, ...change.tree, quilt, pieces, shapes };
}

const toFile = (entry) => projectFiles.exportProjectFile(stateOf(entry));
export const blockLibrary = { samples, fromFile, fromBrowserFile, fromDefinition, fromSelection, stateOf, toFile, repeatExample };
