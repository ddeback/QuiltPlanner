/* Pure shared domain helpers for layout, block, border, resize, and piece edits.
 * Breaks mutual dependencies between blocks, borders, resizeDesign, and quiltEdits. */

import { blockMath } from './block-math.js';
import { cutPlan } from './cut-plan.js';
import { blockConstruction } from './block-construction.js';
import { geo } from './geometry.js';
import { layout as layoutApi } from './layout.js';
import { measurements } from './measurements.js';
import { mixedGrids } from './mixed-grids.js';
import { quiltChecks } from './quilt-checks.js';
import { recordChecks } from './record-checks.js';
import { revisionOf, sameValue } from './record-values.js';

const { CANVAS_SIDE } = measurements;
function isCanvasSide(n) {
  const { min, max } = editCore.CANVAS_SIDE;
  return Number.isFinite(n) && n >= min && n <= max;
}

const isLaidId = (id) => typeof id === 'string';
const ownSlotIds = (node) => Object.values(node.own).map((entry) => entry.id).filter(isLaidId);

const MIN_CENTRE_SIDE = 1;
const MAX_NEW_PIECES = 5000;
const NO_CHANGE = 'No change yet';
const { FILL_SLACK } = layoutApi;

const figureText = (count) => count.toLocaleString('en-GB');
const plural = (n, one, many) => (n === 1 ? one : many.replace('N', n));
const countText = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`;
const takesText = (fabricId) => (fabricId === null ? 'will lose it' : 'will take this one too');
const sentences = (notes) => notes.map((note) => `${note}.`).join(' ');

const bordersTakeText = (bordersTake, side, word, verb = 'take') =>
  `The borders ${verb} ${bordersTake}: the quilt must be at least ${side} ${word}`;

const treeOf = (state) => ({ blocks: state.blocks, layout: state.layout, order: state.order });
const changeWith = (state, fields) => ({ ok: true, quilt: {}, shapes: [], tree: treeOf(state), added: [], ...fields, baseRevision: revisionOf(state) });
const unchangedChange = (state) => changeWith(state, { layout: false, unchanged: true, line: NO_CHANGE, pieceIds: [] });
const withCentre = (state, centre, order = state.order) => ({ blocks: state.blocks, layout: { ...state.layout, centre }, order });

// ---- piece & size refusals
const isPieceFar = (p) => !(geo.isCoordinate(p.x) && geo.isCoordinate(p.y));
const isPieceBig = (p) => p.scale > geo.MAX_PIECE_SCALE;

function pieceRefusal(pieces, stored = false) {
  let big = false;
  for (const piece of pieces) {
    if (isPieceFar(piece)) return 'That would put a piece too far from the canvas.';
    if (!recordChecks.hasStoredFill(piece.fill)) return 'That print has an invalid scale or placement.';
    if (stored && (!recordChecks.isReadablePiece(piece) || !recordChecks.hasStoredTransform(piece)))
      return 'That piece has an invalid identifier, scale or placement.';
    big = big || isPieceBig(piece);
  }
  return big ? 'That would make a piece too big.' : null;
}

function pieceCountRefusal(count, state) {
  const max = layoutApi.MAX_LAID_PIECES;
  if (count <= max || count <= state.pieces.length) return null;
  return `That would make ${figureText(count)} pieces: the most a quilt can hold is ${figureText(max)}`;
}

const countRefusal = (seen, state) => pieceCountRefusal(seen.pieces.length, state);

const newPiecesRefusal = (count) =>
  count > MAX_NEW_PIECES
    ? { ok: false, message: `That would add ${figureText(count)} pieces: use fewer blocks` }
    : null;

function tooBig(width, height) {
  const max = editCore.CANVAS_SIDE.max;
  if (width <= max && height <= max) return null;
  const f = cutPlan.formatInches;
  return { ok: false, message: `That would make the quilt ${f(width)} × ${f(height)}: the limit is ${max}″ each way` };
}

function quiltTooBig(layout) {
  const { width, height } = layoutApi.quiltSize(layout);
  return tooBig(width, height);
}

// ---- library shape promotion & empty node pruning
// A loaded file can contain an identifier the local generator would issue.
function freshRecordId(prefix, known, uid) {
  let id;
  do id = uid(prefix);
  while (known.some((record) => record.id === id));
  return id;
}

function shapeMaker(shapes, uid) {
  const known = layoutApi.libraryOf(shapes).slice();
  const made = [];
  function findOrMake(matches, makeShape) {
    let shape = known.find(matches);
    if (!shape) {
      shape = { id: freshRecordId('shp', known, uid), ...makeShape() };
      known.push(shape);
      made.push(shape);
    }
    return shape;
  }
  // A typed shape carries a cutting method and unrounded dimensions. Its
  // stored outline must also agree with the generated one used for layout.
  function shapeFor(type, params, nameOf) {
    const points = geo.buildShape(type, params);
    return findOrMake((s) => s.type === type && sameValue(params, s.params) && sameValue(points, s.points),
      () => ({ name: nameOf(points), type, params, points }));
  }
  // Drawn shapes have only an outline to match.
  function outlineFor(points, name) {
    const normalized = geo.normalize(points);
    return findOrMake((s) => Array.isArray(s.points) && geo.sameOutline(s.points, normalized),
      () => ({ name, type: 'custom', params: null, points: normalized }));
  }
  return { shapeFor, outlineFor, made };
}

function layoutOutline(state, shapeId) {
  if (typeof shapeId !== 'string' || !shapeId.startsWith(layoutApi.LAYOUT_PREFIX)) return null;
  const shape = state.shapes.find((s) => s.id === shapeId);
  return shape ? { name: shape.name, type: shape.type, params: shape.params } : null;
}

function libraryShapes(state, pieces, uid) {
  const { shapeFor, made } = shapeMaker(state.shapes, uid), ids = new Map();
  for (const piece of pieces) {
    const outline = piece.outline || layoutOutline(state, piece.shapeId);
    if (outline) ids.set(piece, shapeFor(outline.type, { ...outline.params }, () => outline.name).id);
  }
  return { shapeIdOf: (piece) => (ids.has(piece) ? ids.get(piece) : piece.shapeId), made };
}

const laysNothing = (grid) =>
  !grid.triangles && !grid.sashing && grid.cells.every((cell) => !cell.copy && !cell.plain && !cell.pieces);

function withoutEmptyNodes(blocks, grids, before = blocks) {
  const definitions = new Map(blocks.map((definition) => [definition.id, definition]));
  const survives = (id) => definitions.get(id)?.parts.length;
  // A span cannot become the default because it has a different size.
  // With no regular copies left, retain the old spacing for independent
  // pieces, plain cells and sashing in a grid with its own dimensions.
  function survivingGrid(grid) {
    if (!grid.block || (survives(grid.block) && grid.cells.every((c) => !c.block || survives(c.block)))) return grid;
    const block = mixedGrids.survivingBase(grid, survives);
    const cells = grid.cells.map((cell) => {
      if (!cell.copy) return cell;
      const id = cell.block;
      return survives(id) ? cell : { kind: 'empty' };
    });
    if (block) return { ...grid, block, cells };
    const { block: removed, ...rest } = grid;
    const size = blockMath.definitionById(before, removed);
    if (!size || grid.span || grid.arrangement === blockMath.ON_POINT) return { ...grid, cells };
    return { ...rest, arrangement: 'pieced', cellWidth: size.width, cellHeight: size.height, cells };
  }
  const kept = grids.map(survivingGrid).filter((grid) => !laysNothing(grid));
  const keptIds = new Set(kept.map((grid) => grid.id));
  const gone = grids.filter((grid) => !keptIds.has(grid.id)).flatMap(layoutApi.gridIds);
  return {
    blocks: mixedGrids.definitionsInUse(blocks, kept),
    grids: kept.length === grids.length && kept.every((g, i) => g === grids[i]) ? grids : kept,
    gone,
  };
}

// ---- grid & centre helpers shared between blocks and borders
const knownFabric = (state, fabricId) => (state.fabrics.some((f) => f.id === fabricId) ? fabricId : null);

function piecesBox(state) {
  const items = quiltChecks.readable(state);
  if (!items.length) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const { box } of items) {
    if (box.minX < minX) minX = box.minX;
    if (box.minY < minY) minY = box.minY;
    if (box.maxX > maxX) maxX = box.maxX;
    if (box.maxY > maxY) maxY = box.maxY;
  }
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

const looseOn = (items, { left, top, w, h }) =>
  items.filter(({ piece, box }) =>
    blockMath.isLoose(piece) &&
    box.maxX > left + FILL_SLACK &&
    box.minX < left + w - FILL_SLACK &&
    box.maxY > top + FILL_SLACK &&
    box.minY < top + h - FILL_SLACK
  );

const { fillsCentre } = layoutApi;

const centreGrownTo = (centre, grid, size) => ({
  width: Math.max(centre.width, measurements.calculated(grid.left + size.w)),
  height: Math.max(centre.height, measurements.calculated(grid.top + size.h)),
});

function hasLoosePiecePast(state, keptIds, w, h) {
  const kept = layoutApi.looseInCentre(state).filter(({ piece }) => keptIds.has(piece.id));
  return kept.some(({ box }) => box.maxX > w + FILL_SLACK || box.maxY > h + FILL_SLACK);
}

function centreSizeAfter(state, grid, was, size) {
  const { centre } = state.layout;
  if (!fillsCentre(centre, grid, was)) return centreGrownTo(centre, grid, size);
  const looseIds = new Set(centre.pieces.map((piece) => piece.id));
  if (hasLoosePiecePast(state, looseIds, size.w, size.h)) return centreGrownTo(centre, grid, size);
  return { width: size.w, height: size.h };
}

function freshGridId(state, uid) {
  const held = new Set(state.layout.centre.grids.map((grid) => grid.id));
  let id;
  do id = uid('grd');
  while (id === layoutApi.CENTRE || held.has(id));
  return id;
}

// Each copy can have its own layers. Prefer the first matching cell in
// the destination grid, then the first matching copy elsewhere in the
// quilt. An unplaced definition only has its part order.
function copyPartOrder(state, grid, definition) {
  const matches = cell => cell.block === definition.id;
  let source = grid.cells.find(matches);
  if (!source) {
    for (const other of state.layout.centre.grids) {
      if (other === grid) continue;
      source = other.cells.find(matches);
      if (source) break;
    }
  }
  if (!source) return definition.parts.map(part => part.id);
  const partById = new Map(definition.parts.map(({ id }) => [source.ids[id], id]));
  return state.order.filter(id => partById.has(id)).map(id => partById.get(id));
}

// Allocate physical ids back to front. Keep that sequence explicitly,
// since numeric part keys can enumerate in a different order.
function freshCopyIds(state, order, uid) {
  const added = order.map(() => layoutApi.freshId(state, uid));
  const ids = Object.fromEntries(order.map((part, i) => [part, added[i]]));
  return { ids, added };
}

function gridOrderAfter(order, grid, { added, gone }) {
  const goneIds = gone instanceof Set ? gone : new Set(gone);
  if (!added.length && !goneIds.size) return order;
  const own = new Set(layoutApi.gridIds(grid));
  let top = -1;
  for (let i = 0; i < order.length; i++) if (own.has(order[i])) top = i;
  const at = top < 0 ? order.length : top + 1;
  const kept = (ids) => (goneIds.size ? ids.filter((id) => !goneIds.has(id)) : ids);
  return [...kept(order.slice(0, at)), ...added, ...kept(order.slice(at))];
}

const hasOwnFabric = (entry) => Object.hasOwn(entry, 'fabricId') || Object.hasOwn(entry, 'fill');
const isOverridden = (entry, fabricId) =>
  Boolean(entry) && ((Object.hasOwn(entry, 'fabricId') && entry.fabricId !== fabricId) || Boolean(entry.fill && Object.keys(entry.fill).length));

function shapeChangeRefusal(library, { shapes = [], replacedShapes = [], removedShapeIds = [] }) {
  if (!shapes.length && !replacedShapes.length) return null;
  const held = new Set(library.map((shape) => shape.id)), touched = new Set(removedShapeIds);
  for (const [changes, replacing] of [[shapes, false], [replacedShapes, true]]) {
    for (const shape of changes) {
      if (!recordChecks.isOwnId(shape?.id) || shape.id.startsWith(layoutApi.LAYOUT_PREFIX) || touched.has(shape.id) || held.has(shape.id) !== replacing)
        return 'Each new shape needs a unique identifier.';
      if (shape.type !== 'custom' && (!geo.isBuiltInType(shape.type) || !geo.isPlainObject(shape.params)))
        return 'That shape has an unknown type or missing sizes.';
      if (!Array.isArray(shape.points) || shape.points.length < 3 || !shape.points.every((p) => Array.isArray(p) && p.length === 2))
        return 'A shape has an unreadable outline.';
      touched.add(shape.id);
    }
  }
  return null;
}

// The file reader repairs damaged input. Edits must already match the
// geometry it would rebuild, including the sizes omitted from the outline.
function typedShapeRefusal({ shapes = [], replacedShapes = [] }) {
  for (const changes of [shapes, replacedShapes]) {
    for (const shape of changes) {
      if (shape.type === 'custom') continue;
      const typed = geo.typedShape(shape.type, shape.params);
      if (!sameValue(typed.params, shape.params)) return 'That shape has unsupported sizes or angles.';
      if (!sameValue(typed.points, shape.points)) return 'That outline does not match the shape’s sizes.';
    }
  }
  return null;
}

// Damaged files can already contain missing references. Keep those pieces
// editable, but never introduce a new missing reference in a library edit.
function libraryRefusal(state, seen, fabrics) {
  const hasMissing = (list, oldList, field) => {
    const ids = new Set(list.map((record) => record.id));
    const missing = seen.pieces.filter((p) => p[field] != null && !ids.has(p[field]));
    if (!missing.length) return false;
    const held = new Set(oldList.map((record) => record.id));
    const before = new Map(state.pieces.map((p) => [p.id, p[field]]));
    return missing.some((p) => held.has(p[field]) || before.get(p.id) !== p[field]);
  };
  if (hasMissing(seen.shapes, state.shapes, 'shapeId')) return 'A piece needs a shape missing from the library.';
  if (hasMissing(fabrics, state.fabrics, 'fabricId')) return 'A piece needs a fabric missing from the library.';
  return null;
}

const isStateTree = (tree, state) => tree.blocks === state.blocks && tree.layout === state.layout && tree.order === state.order;

// Out of reach, so the quilter cannot reach it: a shape's point past geo.MAX_COORDINATE.
const isShapeInReach = (s) => !Array.isArray(s.points) || s.points.every((pt) => geo.isCoordinate(pt[0]) && geo.isCoordinate(pt[1]));
// More corners than an outline may hold: the next open would remove the shape.
const hasTooManyCorners = (s) => Array.isArray(s.points) && s.points.length > geo.MAX_OUTLINE_POINTS;

// The message for a change that puts a piece or an outline out of reach, or gives a shape too many corners, or null,
// checked in that order: pieces, then a shape's points, then its corners. The pieces are those of `seen`, the view of
// the change's tree, walked only when the tree is a new one: a change that leaves the tree alone (a shape) does not
// walk them, and a drag makes a new tree, so every piece is checked.
function reachRefusal(change, tree, seen, state) {
  const { shapes = [], replacedShapes = [] } = change;
  const piecesMessage = isStateTree(tree, state) ? null : pieceRefusal(seen.pieces);
  if (piecesMessage) return piecesMessage;
  // A valid canvas position can still have an unrepresentable local
  // coordinate when the origin of a cell or a bordered centre is offset.
  if (tree.layout.centre !== state.layout.centre) {
    const local = pieceRefusal(tree.layout.centre.pieces, true);
    if (local) return local;
    for (const grid of tree.layout.centre.grids) for (const cell of grid.cells) {
      if (cell.kind !== 'independent') continue;
      const message = pieceRefusal(cell.pieces, true);
      if (message) return message;
    }
  }
  // A grid can keep its default definition even after the last copy is
  // removed. The file reader still checks each part in its local frame.
  if (tree.blocks !== state.blocks) {
    for (const { parts } of tree.blocks) {
      const message = pieceRefusal(parts, true);
      if (message) return message;
    }
  }
  if (!shapes.every(isShapeInReach) || !replacedShapes.every(isShapeInReach)) return 'That shape is too big.';
  const tooManyCorners = shapes.some(hasTooManyCorners) || replacedShapes.some(hasTooManyCorners);
  return tooManyCorners ? 'That shape has too many corners.' : null;
}

// The change's quilt fields laid over the quilt; a field given as undefined is taken off.
function setQuiltFields(quilt, fields = {}) {
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) delete quilt[key];
    else quilt[key] = value;
  }
}

// True when the change names the quilt, in its optional `name`, something other than what it is called now.
const renames = (change, state) => typeof change.name === 'string' && change.name !== state.name;

// True when applying the change would leave the quilt as it is: no fabrics added or removed, no name or quilt fields,
// the library as it is (keepsLibrary), and the tree the quilt already holds.
function changesNothing(change, tree, keepsLibrary, state) {
  const { fabrics = [], removedFabricIds = [] } = change;
  return (
    fabrics.length === 0 &&
    removedFabricIds.length === 0 &&
    !renames(change, state) &&
    Object.keys(change.quilt || {}).length === 0 &&
    keepsLibrary &&
    isStateTree(tree, state)
  );
}

// The library with the removed shapes taken out, each replaced shape in its old place, and the added ones at the end;
// the same array when the change names no shape, so the view keeps its answer.
function libraryAfter(shapes, { shapes: added = [], removedShapeIds = [], replacedShapes = [] }) {
  if (!added.length && !removedShapeIds.length && !replacedShapes.length) return shapes;
  const removed = new Set(removedShapeIds);
  const replacement = new Map(replacedShapes.map((s) => [s.id, s]));
  return shapes.filter((s) => !removed.has(s.id)).map((s) => replacement.get(s.id) || s).concat(added);
}

const refused = (message) => ({ ok: false, message });

// A grid can extend past the canvas. Check its dimensions for every proposed change
// before the reader can drop a grid or remove its sashing on the next open.
function gridSizeRefusal(blocks, grids) {
  const { isStoredCellSide, isStoredSashingWidth } = recordChecks;
  for (const { width, height } of blocks) {
    if (isStoredCellSide(width) && isStoredCellSide(height)) continue;
    if (Math.max(width, height) > blockMath.LIMITS.side)
      return refused('That would make a linked block ' + cutPlan.formatInches(width) + ' × ' + cutPlan.formatInches(height) + ': the limit is ' +
        blockMath.LIMITS.side + '″ each way');
    return refused('That would make a linked block too small to save. Choose a larger width.');
  }
  for (const { block, cellWidth, cellHeight, sashing } of grids) {
    if (!block && (!isStoredCellSide(cellWidth) || !isStoredCellSide(cellHeight)))
      return refused(Math.max(cellWidth, cellHeight) > blockMath.LIMITS.side
        ? `That would make a grid cell larger than ${blockMath.LIMITS.side}″. Choose a smaller width.`
        : 'That would make a grid cell too small to save. Choose a larger width.');
    if (sashing && !isStoredSashingWidth(sashing.width))
      return refused(sashing.width > recordChecks.MAX_STORED_SIDE
        ? `That would make the sashing wider than ${recordChecks.MAX_STORED_SIDE}″. Choose a smaller width.`
        : 'That would make the sashing too narrow to save. Choose a larger width.');
  }
  return null;
}

// Run before laying any pieces. The outer plain-border preview also
// uses this check, since it can count its strips without drawing a view.
function treeRefusal(tree) {
  const dimensions = gridSizeRefusal(tree.blocks, tree.layout.centre.grids);
  if (dimensions) return dimensions;
  const { borders, centre } = tree.layout;
  if (borders.length > layoutApi.MAX_BORDERS)
    return refused(`A quilt can hold at most ${layoutApi.MAX_BORDERS} borders.`);
  for (const border of borders) {
    const message = recordChecks.borderSizeRefusal(border);
    if (message) return refused(message);
  }
  // Opening can repair a centre. An edit must reopen at exactly the size it saved.
  const room = layoutApi.centreLimits(borders);
  if (!recordChecks.isCuttable(centre.width) || !recordChecks.isCuttable(centre.height))
    return refused('The quilt centre is too small to save.');
  if (centre.width > room.width || centre.height > room.height)
    return refused(`The quilt including borders must fit within ${recordChecks.MAX_STORED_SIDE}″ each way.`);
  if (!layoutApi.validBorders(tree.layout))
    return refused('The plain or pieced border would no longer fit. Remove or replace it before changing the inside measurements.');
  if (tree.layout.centre.grids.some((g) => !mixedGrids.validSpan(g, tree.blocks)))
    return refused('That change would break a feature block. Unlink the grid first.');
  if (tree.layout.centre.grids.some(grid => !geo.isCoordinate(grid.left) || !geo.isCoordinate(grid.top)))
    return refused('That would put a piece too far from the canvas.');
  if (!mixedGrids.validMembers(tree.layout.centre.grids, tree.blocks))
    return refused('That change would separate blocks in a mixed grid. Keep the blocks the same finished size.');
  if (!layoutApi.validSlots(tree))
    return refused('This edit would lose a sashing or setting triangle slot. Check the grid and drawing order.');
  if (tree.layout.centre.grids.length > layoutApi.MAX_GRIDS)
    return refused('Too many linked blocks to save. Remove a grid or unlink some blocks first.');
  return null;
}

// Changes to a part or its library shape can invalidate a previously authored
// unit. Preserve identities on unrelated edits and drop stale relationships.
function checkedConstruction(blocks, library, previous, oldLibrary, preserve) {
  if (blocks === previous && library === oldLibrary) return blocks;
  const kept = new Set(library === oldLibrary ? previous : []);
  let result = blocks, byId;
  for (const [i, block] of blocks.entries()) {
    if (kept.has(block) || !Object.hasOwn(block, 'construction')) continue;
    byId ??= new Map(library.map((s) => [s.id, s]));
    const checked = blockConstruction.checked(block, byId);
    if (checked === block) continue;
    // Only an edit to existing parts or shapes can invalidate a plan.
    // An invalid new plan, or any loss on resize, fails the whole edit.
    const prior = previous.find(p => p.id === block.id && p.construction === block.construction);
    if (preserve || !prior) return null;
    if (result === blocks) result = blocks.slice();
    result[i] = blockConstruction.afterReflection(block, prior, byId) || checked;
  }
  return result;
}

// Prepare a complete candidate from the supplied project. Lock checks,
// history, fabric URL lifetimes and notifications belong to the writer.
function prepare(state, change) {
  if (!change.ok) return refused(change.message);
  const tree = change.tree || treeOf(state);
  // The state's shapes are the view's: its library, then the layout shapes its pieces are cut from.
  const stateLibrary = layoutApi.libraryOf(state.shapes);
  const shapeError = shapeChangeRefusal(stateLibrary, change);
  if (shapeError) return refused(shapeError);
  const library = libraryAfter(stateLibrary, change);
  if (tree.blocks !== state.blocks || library !== stateLibrary) {
    const error = recordChecks.definitionRefusal(tree.blocks, new Set(library.map(shape => shape.id)));
    if (error) return refused(error);
  }
  const invalid = treeRefusal(tree);
  if (invalid) return invalid;
  if (change.tree && !layoutApi.validOrder(tree))
    return refused('This edit would lose a patch or duplicate its place in the drawing order.');
  const seen = layoutApi.view(tree, library);
  if (seen.pieces.length !== tree.order.length || seen.pieces.some((piece, i) => piece.id !== tree.order[i]))
    return refused('The visible patches must match the drawing order.');
  const message = reachRefusal(change, tree, seen, state) || typedShapeRefusal(change) || countRefusal(seen, state);
  if (message) return refused(message);

  let fabrics;
  try {
    fabrics = recordChecks.fabricsAfter(change, state.fabrics);
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    return refused(error.message);
  }
  const changesLibrary = library !== stateLibrary;
  if (changesLibrary || fabrics !== state.fabrics || change.added?.length) {
    const missing = libraryRefusal(state, seen, fabrics);
    if (missing) return refused(missing);
  }
  const quilt = { ...state.quilt };
  setQuiltFields(quilt, change.quilt);
  quilt.width = seen.width;
  quilt.height = seen.height;
  const blocks = checkedConstruction(tree.blocks, library, state.blocks, stateLibrary, change.preserveConstruction);
  if (!blocks) return refused('That change would break a recorded sewing unit. Check the block and its size.');
  const project = { ...state, ...tree, blocks, name: renames(change, state) ? change.name : state.name,
    pieces: seen.pieces, shapes: seen.shapes, fabrics, quilt };
  return { ok: true, project, changesLibrary, unchanged: changesNothing(change, tree, !changesLibrary, state) };
}

// For constructing examples and tests that require a valid intermediate
// project. Interactive callers use prepare to display a refusal instead.
function preview(state, change) {
  const result = prepare(state, change);
  if (!result.ok) throw new Error(result.message);
  return result.project;
}

export const editCore = {
  treeRefusal,
  prepare,
  preview,
  CANVAS_SIDE,
  isCanvasSide,
  isLaidId,
  ownSlotIds,
  MIN_CENTRE_SIDE,
  MAX_NEW_PIECES,
  NO_CHANGE,
  FILL_SLACK,
  figureText,
  plural,
  countText,
  takesText,
  sentences,
  bordersTakeText,
  treeOf,
  changeWith,
  unchangedChange,
  withCentre,
  isPieceFar,
  isPieceBig,
  pieceRefusal,
  pieceCountRefusal,
  countRefusal,
  newPiecesRefusal,
  tooBig,
  quiltTooBig,
  freshRecordId,
  shapeMaker,
  layoutOutline,
  libraryShapes,
  laysNothing,
  withoutEmptyNodes,
  knownFabric,
  piecesBox,
  looseOn,
  fillsCentre,
  centreGrownTo,
  hasLoosePiecePast,
  centreSizeAfter,
  freshGridId,
  copyPartOrder,
  freshCopyIds,
  gridOrderAfter,
  hasOwnFabric,
  isOverridden,
};
