/* Quilt edits: works out a change to the quilt and applies it to the store.
 * Working out a change leaves the quilt it is given alone: the change carries the stored tree the edit makes (blocks,
 * layout and order). Applying one checks the layout lock, refuses a change that would put a piece or a shape out of
 * reach, give a shape too many corners or make more pieces than a quilt can hold (with a message), writes the tree,
 * works out the view every reader draws from, makes one undo step and sends the redraw notice. Nothing here toasts or
 * touches the selection. */

import { blocks as blocksApi } from './blocks.js';
import { borders as bordersApi } from './borders.js';
import { cutPlan } from './cut-plan.js';
import { editCore } from './edit-core.js';
import { geo } from './geometry.js';
import { laying } from './laying.js';
import { layout as layoutApi } from './layout.js';
import { measurements } from './measurements.js';
import { mixedGrids } from './mixed-grids.js';
import { patchLibrary } from './patch-library.js';
import { sameValue } from './record-values.js';
import { store } from './store.js';

const {
  MIN_CENTRE_SIDE, isCanvasSide, isLaidId, ownSlotIds, figureText, bordersTakeText, treeOf, changeWith, withCentre,
  pieceRefusal, pieceCountRefusal, countRefusal, shapeMaker, libraryShapes, withoutEmptyNodes,
} = editCore;

// The store enforces revision and lock rules before publishing a validated proposal.
const applyChange = (change) => store.applyDesign(change, editCore.prepare);

// A side that is not given stays as it is, so it is not checked: an old file's 500″ height still lets the width change.
function sideRefusal(label, side) {
  if (side === undefined || isCanvasSide(side)) return null;
  return { ok: false, message: `${label}: ${editCore.CANVAS_SIDE.min}″ to ${editCore.CANVAS_SIDE.max}″` };
}

// The centre's side for a typed whole-quilt side: the side less both sides' borders (design §9.2). Refused when that
// leaves the centre under MIN_CENTRE_SIDE, saying how much the borders take.
function centreSide(layout, side, axis) {
  const borders = 2 * layoutApi.bordersWidth(layout.borders, axis);
  // The centre feeds border repeats and panel purchases. Only discard subtraction noise.
  const centre = measurements.calculated(side - borders, side);
  if (centre >= MIN_CENTRE_SIDE) return { centre };
  const f = cutPlan.formatInches;
  return { refusal: { ok: false, message: bordersTakeText(f(borders), f(borders + MIN_CENTRE_SIDE), axis === 'y' ? 'tall' : 'wide') } };
}

// Pure: the canvas alone changes size; pieces stay where they are. A size is the whole quilt's, borders and all, and
// the centre takes it less the borders. A side it is given outside CANVAS_SIDE is refused, the width checked first, as
// { ok: false, message }, and so is a side the borders leave no centre in.
function canvasSize(state, { width, height }) {
  const refusal = sideRefusal('Width', width) || sideRefusal('Height', height);
  if (refusal) return refusal;
  const { centre } = state.layout;
  const across = width === undefined ? { centre: centre.width } : centreSide(state.layout, width, 'x');
  const down = height === undefined ? { centre: centre.height } : centreSide(state.layout, height, 'y');
  if (across.refusal || down.refusal) return across.refusal || down.refusal;
  return changeWith(state, { tree: withCentre(state, { ...centre, width: across.centre, height: down.centre }) });
}

// Pure: a new library shape. Not a layout edit, so New shape works while the layout is locked.
const addShape = (state, data, uid) => changeWith(state, { shapes: [{ id: uid('shp'), ...data }], layout: false });

// Pure: the library shape with this id becomes `data`, keeping its id and its place; pieces cut from it take the new outline.
// The id goes first, as in the library, so saving a shape unchanged makes no undo step.
const replaceShape = (state, shapeId, data) => changeWith(state, { replacedShapes: [{ id: shapeId, ...data }] });

// Pure: takes the shape out of the library, every loose piece and cell's piece cut from it off the quilt, and every
// part cut from it out of its definition, so out of every copy. Other
// occupants keep their ids and drawing order when a definition disappears.
function removeShape(state, shapeId, uid = store.uid) {
  const isCut = (piece) => piece.shapeId === shapeId, gone = new Set();
  const partsCut = new Map(state.blocks.map((d) => [d.id, new Set(d.parts.filter(isCut).map((part) => part.id))]));
  const withoutCut = (pieces) => {
    for (const piece of pieces) if (isCut(piece)) gone.add(piece.id);
    return pieces.filter((piece) => !isCut(piece));
  };
  const cellWithout = (cell, cut) => {
    if (cell.pieces) {
      const pieces = withoutCut(cell.pieces);
      return pieces.length === cell.pieces.length ? cell : pieces.length ? { kind: 'independent', pieces } : { kind: 'empty' };
    }
    if (!cell.copy || !cut || !cut.size) return cell;
    const ids = { ...cell.ids };
    for (const partId of cut) {
      if (Object.hasOwn(ids, partId)) gone.add(ids[partId]);
      delete ids[partId];
    }
    return { ...cell, ids };
  };
  const { centre } = state.layout, isSameList = (list, was) => list.every((item, i) => item === was[i]);
  const cutGrids = centre.grids.map((grid) => {
    const cells = grid.cells.map((cell) => cellWithout(cell, partsCut.get(cell.block)));
    return isSameList(cells, grid.cells) ? grid : { ...grid, cells };
  });
  const blocks = blocksApi.withoutShapeParts(state.blocks, shapeId);
  const surviving = new Set(blocks.map(block => block.id));
  const detached = new Set(cutGrids.filter(grid => grid.arrangement === ON_POINT &&
    !mixedGrids.survivingBase(grid, id => surviving.has(id))).map(grid => grid.id));
  let grids = isSameList(cutGrids, centre.grids) ? centre.grids : cutGrids;
  const pieces = withoutCut(centre.pieces);
  let shapes = [];
  // A pieced grid has no diagonal lattice. Preserve its former setting
  // triangles and independent patches as loose pieces at their actual positions.
  if (detached.size) {
    const laid = state.pieces.filter((p) => detached.has(p.origin.node) && !isCut(p));
    const remaining = { ...state, shapes: state.shapes.filter((shape) => shape.id !== shapeId) };
    const freed = blocksApi.detachedPieces(remaining, laid, uid);
    shapes = freed.shapes;
    pieces.push(...freed.pieces);
    grids = grids.filter((grid) => !detached.has(grid.id));
  }
  const tidy = withoutEmptyNodes(blocks, grids, state.blocks);
  for (const id of tidy.gone) gone.add(id);
  if (!gone.size && tidy.blocks === state.blocks && tidy.grids === centre.grids) return changeWith(state, { removedShapeIds: [shapeId], removedCount: 0 });
  const order = state.order.filter((id) => !gone.has(id));
  const tree = { blocks: tidy.blocks, layout: { ...state.layout, centre: { ...centre, pieces, grids: tidy.grids } }, order };
  const removedCount = state.pieces.filter((piece) => gone.has(piece.id)).length;
  return changeWith(state, { tree, shapes, removedShapeIds: [shapeId], removedCount });
}

// Read membership from the supplied Set or index an array once. The
// order of a selection never determines the drawing order of its pieces.
function isOneOf(ids) {
  const wanted = ids instanceof Set ? ids : new Set(ids);
  return (piece) => wanted.has(piece.id);
}

// Both the general edit route and plain loose pieces keep drawing order.
// A single id and Ctrl+A in drawing order need no lookup table.
function selectionTest(pieces, ids) {
  if (Array.isArray(ids)) {
    if (ids.length === 1) return (piece) => piece.id === ids[0];
    if (ids.length === pieces.length && pieces.every((piece, i) => piece.id === ids[i])) return null;
  }
  return isOneOf(ids);
}

function selectPieces(pieces, ids) {
  if (Array.isArray(ids) && !ids.length) return [];
  const selected = selectionTest(pieces, ids);
  return selected ? pieces.filter(selected) : pieces.slice();
}

// For placement, measure each whole linked copy by its finished frame. A
// partial selection and loose pieces still use their own patch outlines.
function boxOf(shapes, pieces, frames) {
  return pieceBounds(new Map(shapes.map(s => [s.id, s])), pieces, frames);
}

function pieceBounds(shapeById, pieces, frames = []) {
  const points = [], framed = frames.length ? new Set() : null;
  for (const { box, pieces: block } of frames) {
    points.push([box.minX, box.minY], [box.maxX, box.maxY]);
    for (const p of block) framed.add(p);
  }
  for (const p of pieces) {
    if (framed?.has(p)) continue;
    const shape = shapeById.get(p.shapeId);
    if (shape) geo.includePieceBounds(points, p, shape);
  }
  return points.length ? geo.bounds(points) : null;
}

// Round canvas previews. Group edits keep each patch's precise displacement.
const movePieces = (pieces, dx, dy, mark = geo.round) => pieces.map((p) => ({ ...p, x: mark(p.x + dx), y: mark(p.y + dy) }));

// The pieces turned deg degrees about centre, as new objects with their positions rounded and their angles brought
// into 0 up to 360. A piece from an old file with no rotation turns from 0.
const rotatePieces = (pieces, centre, deg, mark = geo.round) =>
  pieces.map((p) => {
    const [x, y] = geo.rotateAround([p.x, p.y], centre, deg);
    return { ...p, x: mark(x), y: mark(y), rotation: geo.normAngle((p.rotation || 0) + deg) };
  });

const snapTo = (v, step) => Math.round(v / step) * step;

// A group passing the quilt's right edge by no more than this still fits there: its box carries float noise.
const RIGHT_EDGE_NOISE = 1e-6;

// Where a new group's box starts (Q13), measured in the centre: the places it is given and finds are the quilt's, which
// the centre's frame (layout.toCentre) stores in the centre. Centred on `at`, its corner on the snap step; else after
// the pieces in `afterIds`, top aligned, or under them from the centre's left edge when that passes its right edge;
// else the top left corner of an empty quilt; else centred on `centre`, its corner on the grid.
function groupCorner(state, box, { corner, at, afterIds = [], centre }) {
  // The transfer dialog already measures the upper-left corner inside the borders.
  if (corner) return corner;
  const q = state.quilt, { borders } = state.layout, inCentre = (length, axis) => length - layoutApi.bordersWidth(borders, axis);
  if (at) {
    const step = q.snapStep || 0.25;
    return [inCentre(snapTo(at[0] - box.w / 2, step)), inCentre(snapTo(at[1] - box.h / 2, step), 'y')];
  }
  const selected = layoutApi.piecesInCentre(state, state.pieces.filter(isOneOf(afterIds)));
  const after = boxOf(state.shapes, selected, blockFrames(state, selected));
  const rightEdge = state.layout.centre.width;
  if (after) return after.maxX + box.w > rightEdge + RIGHT_EDGE_NOISE ? [0, after.maxY] : [after.maxX, after.minY];
  if (state.pieces.every((piece) => piece.origin.kind === BORDER)) return [0, 0];
  const grid = q.gridSize || 1;
  return [inCentre(snapTo(centre[0] - box.w / 2, grid)), inCentre(snapTo(centre[1] - box.h / 2, grid), 'y')];
}

// The new pieces added where `place` says, drawn on top, their ids the change's `added` (design §9.1). `pieces` are
// view or clipboard pieces, each copied deep with a new id. A piece on a layout shape goes on a library shape
// (libraryShapes); the pieces of a whole linked block, intact by the quilt's definition as it is now, become a 1 × 1
// grid of it, still linked (singleGrid); every other piece is loose, in the cell of loose pieces its box lies inside,
// else in the centre. Duplicate can leave blocks loose at the grid limit with a notice.
// Paste must keep every complete link or refuse the entire edit.
function addGroup(state, pieces, place, uid, keepLinks = false) {
  const { shapeIdOf, made } = libraryShapes(state, pieces, uid);
  const shapes = state.shapes.concat(made);
  const copies = pieces.map((piece) => ({ ...JSON.parse(JSON.stringify(piece)), shapeId: shapeIdOf(piece) }));
  const frames = blockFrames(state, copies), box = boxOf(shapes, copies, frames);
  if (!box) return changeWith(state, {});
  const [left, top] = groupCorner(state, box, place);
  const dx = left - box.minX, dy = top - box.minY;
  const tree = treeOf(state), idOf = new Map(copies.map((piece) => [piece, layoutApi.freshId(tree, uid)]));
  const { centre } = state.layout, grids = [], linked = new Set(), room = layoutApi.MAX_GRIDS - centre.grids.length;
  let pastLimit = 0;
  for (const frame of frames) {
    if (grids.length >= room) {
      pastLimit++;
      continue;
    }
    const taken = { layout: { centre: { grids: centre.grids.concat(grids) } } };
    grids.push(singleGrid(frame, dx, dy, idOf, blocksApi.freshGridId(taken, uid)));
    for (const piece of frame.pieces) linked.add(piece);
  }
  if (keepLinks && copies.some((piece) => piece.block && !linked.has(piece))) {
    return { ok: false, message: pastLimit ? 'This quilt has no room for all the copied grids. Unlink or remove a grid first.' :
      'The whole block cannot be placed at this angle. Check the copied selection.' };
  }
  const loose = copies.filter((piece) => !linked.has(piece)).map((piece) => {
    const { origin, block, outline, ...stored } = piece;
    return { ...stored, id: idOf.get(piece), x: measurements.calculated(piece.x + dx), y: measurements.calculated(piece.y + dy) };
  });
  const roomForGroup = place.corner ? {
    width: Math.max(centre.width, measurements.calculated(left + box.w)),
    height: Math.max(centre.height, measurements.calculated(top + box.h)),
  } : {};
  const placed = withLoosePlaced({ ...centre, ...roomForGroup, grids: centre.grids.concat(grids) }, loose, shapes, state.blocks);
  const grown = grownCentre(placed, grids, state.blocks);
  if (grown.width !== centre.width || grown.height !== centre.height) {
    const tooBig = editCore.quiltTooBig({ ...state.layout, centre: grown });
    if (tooBig) return tooBig;
  }
  const added = copies.map((piece) => idOf.get(piece)), notice = pastLimit ? { notice: gridLimitNotice(pastLimit) } : {};
  return changeWith(state, { shapes: made, tree: withCentre(state, grown, state.order.concat(added)), added, ...notice });
}

// What a change says of the whole blocks it added loose because the quilt holds the most grids it can.
const gridLimitNotice = (count) =>
  `${figureText(count)} ${count === 1 ? 'block was' : 'blocks were'} left unlinked: the most a quilt can hold is ${figureText(layoutApi.MAX_GRIDS)} grids`;

// The pieces that make whole linked blocks, intact by the quilt's definitions as they are now, each block's in part
// order: [{ definition, pieces }]. A copy taken before its definition changed or went is not intact.
function wholeBlocks(state, pieces) {
  const definitions = new Map(state.blocks.map((definition) => [definition.id, definition])), groups = new Map();
  for (const piece of pieces) {
    const link = piece.block, definition = link && definitions.get(link.id);
    if (!definition) continue;
    const key = link.id + '|' + link.placed;
    if (!groups.has(key)) groups.set(key, { definition, pieces: [] });
    groups.get(key).pieces.push(piece);
  }
  return [...groups.values()].filter(({ definition, pieces: block }) => blocksApi.isIntact(definition, block));
}

const ON_POINT = 'onPoint';

// Recover each frame before translating the group. A deleted edge patch
// leaves the definition's size and centre intact. On point, use the square
// touched by the four corners, as for a one-cell grid.
function blockFrames(state, pieces = state.pieces) {
  const frames = [];
  for (const { definition, pieces: block } of wholeBlocks(state, pieces)) {
    const [first] = definition.parts;
    const placement = blocksApi.placementOf(definition, first, block.find((piece) => piece.block.part === first.id));
    const covering = blocksApi.coveringGrid(definition, placement.rotation);
    if (!covering) continue;
    const { arrangement, rotation } = covering;
    const side = arrangement === ON_POINT ? definition.width * Math.SQRT2 : null;
    const w = side ?? definition.width, h = side ?? definition.height;
    const minX = placement.x - w / 2, minY = placement.y - h / 2;
    const box = { minX, minY, maxX: minX + w, maxY: minY + h };
    const copy = { rotation, flipX: placement.flipX, flipY: placement.flipY };
    frames.push({ block: definition.id, pieces: block, box, arrangement, copy });
  }
  return frames;
}

// Translate the frame once and keep its pose, with new ids for every part.
function singleGrid({ block, pieces, box, arrangement, copy }, dx, dy, idOf, id) {
  return {
    id, left: measurements.calculated(box.minX + dx), top: measurements.calculated(box.minY + dy), block, arrangement,
    across: 1, down: 1, cells: [{ kind: 'linked', block, copy, ids: Object.fromEntries(pieces.map((piece) => [piece.block.part, idOf.get(piece)])) }],
    plainFabric: null, triangles: null, sashing: null,
  };
}

// The centre with each loose piece in the cell of loose pieces its box lies inside, in the cell's frame, else among the
// centre's own pieces (design §9.1, by Add sashing's rule, laying.cellOfBox). Cells of loose pieces are a pieced
// grid's and an unlinked block's; an on-point grid's cells are turned, so none lies in one.
function withLoosePlaced(centre, pieces, shapes, blocks) {
  if (!pieces.length) return centre;
  const definitions = new Map(blocks.map((definition) => [definition.id, definition]));
  const takers = centre.grids.map((grid) => ({ grid, places: layoutApi.placesOf(grid, definitions.get(grid.block)) }))
    .filter(({ grid }) => grid.arrangement !== ON_POINT && grid.cells.some((cell, i) => takesPieces(grid, i)));
  const joining = new Map(), own = [];
  for (const piece of pieces) {
    const box = takers.length ? boxOf(shapes, [piece]) : null;
    const found = box && cellHolding(takers, box);
    if (!found) {
      own.push(piece);
      continue;
    }
    const { grid, place } = found;
    if (!joining.has(grid)) joining.set(grid, new Map());
    const cellPieces = joining.get(grid);
    if (!cellPieces.has(place.index)) cellPieces.set(place.index, []);
    cellPieces.get(place.index).push({ ...piece, x: piece.x - place.left, y: piece.y - place.top });
  }
  const grids = joining.size
    ? centre.grids.map((grid) => (joining.has(grid) ? { ...grid, cells: grid.cells.map((cell, i) => cellJoined(cell, joining.get(grid).get(i))) } : grid))
    : centre.grids;
  return { ...centre, pieces: own.length ? centre.pieces.concat(own) : centre.pieces, grids };
}

// True when the grid's cell holds loose pieces, or is an empty cell of a pieced grid.
function takesPieces(grid, index) {
  const kind = mixedGrids.cellOf(grid.cells[index])?.kind;
  return kind === 'independent' || (kind === 'empty' && grid.arrangement === PIECED);
}

// The first grid's cell of loose pieces the box lies inside, to within laying.EDGE_SLACK, as { grid, place }; or null.
function cellHolding(takers, box) {
  const slack = laying.EDGE_SLACK;
  for (const { grid, places } of takers) {
    const index = laying.cellOfBox(grid, places, box), place = index === null ? null : places[index];
    if (place && takesPieces(grid, index) && box.minX >= place.left - slack && box.minY >= place.top - slack) return { grid, place };
  }
  return null;
}

const cellJoined = (cell, pieces) => (pieces ? { kind: 'independent', pieces: (cell.pieces || []).concat(pieces) } : cell);

// The right and bottom edges of all a grid lays: its cells and the sashing between them, or the square an on-point
// grid's setting triangles close. Null for a grid that lays nothing.
function gridEdges(grid, definition) {
  const places = layoutApi.placesOf(grid, definition);
  if (!places.length) return null;
  if (grid.arrangement === ON_POINT) {
    const d = places[0].w * Math.SQRT2;
    return { right: grid.left + grid.across * d, bottom: grid.top + grid.down * d };
  }
  let right = -Infinity, bottom = -Infinity;
  for (const place of places) {
    right = Math.max(right, place.left + place.w);
    bottom = Math.max(bottom, place.top + place.h);
  }
  return { right, bottom };
}

// The centre grown right and down to take in these grids, as Repeat grows it; the same centre when they lie inside.
function grownCentre(centre, grids, blocks) {
  const definitions = new Map(blocks.map((definition) => [definition.id, definition]));
  let { width, height } = centre;
  for (const grid of grids) {
    const edges = gridEdges(grid, definitions.get(grid.block));
    if (!edges) continue;
    width = Math.max(width, measurements.calculated(edges.right));
    height = Math.max(height, measurements.calculated(edges.bottom));
  }
  return width === centre.width && height === centre.height ? centre : { ...centre, width, height };
}

// Pure: a new piece of the shape, placed by `place`. A shape the library does not hold adds nothing.
function addPiece(state, shapeId, place, uid) {
  if (!state.shapes.some((s) => s.id === shapeId)) return changeWith(state, {});
  const piece = { id: null, shapeId, x: 0, y: 0, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: null, fill: {} };
  return addGroup(state, [piece], place, uid);
}

// Pure: a copy of each given piece, as addGroup copies them, the copies placed after the originals.
// place needs no centre: copies that have a box are of originals that have one, so afterIds always places them.
const duplicate = (state, ids, uid) => addGroup(state, layoutApi.piecesInCentre(state, state.pieces.filter(isOneOf(ids))), { afterIds: ids }, uid);

// Save the source records now. Loading another project replaces the entire library.
function clipboardOf(state, ids) {
  const pieces = layoutApi.piecesInCentre(state, state.pieces.filter(isOneOf(ids)));
  return patchLibrary.capture(state, pieces, wholeBlocks(state, pieces));
}

// An array of local view pieces is also accepted for in-project callers. All
// clipboard pastes, including previews, go through the same placement path.
function paste(state, clipboard, place, uid) {
  if (!clipboard) return changeWith(state, {});
  const source = Array.isArray(clipboard)
    ? patchLibrary.capture(state, clipboard, wholeBlocks(state, clipboard)) : clipboard;
  if (!source.pieces.length) return changeWith(state, {});
  const message = pieceCountRefusal(state.pieces.length + source.pieces.length, state);
  if (message) return { ok: false, message };
  const incoming = patchLibrary.resolve(state, source, uid);
  if (!incoming.ok) return incoming;
  const staged = {
    ...state,
    shapes: state.shapes.concat(incoming.shapes),
    blocks: state.blocks.concat(incoming.blocks),
  };
  const change = addGroup(staged, incoming.pieces, place, uid, true);
  if (!change.ok) return change;
  if (change.added.length !== source.pieces.length)
    return { ok: false, message: 'The copied selection could not be placed in full.' };
  return changeWith(state, { ...change, shapes: incoming.shapes.concat(change.shapes), fabrics: incoming.fabrics });
}

// The ids of the grids whose every laid piece is among `ids` (design §9.1): a selection holding all of a grid stands for
// the grid. Read from the view, so a grid that lays nothing is never whole.
function wholeGridIds(state, ids) {
  const whole = new Set(), { grids } = state.layout.centre;
  if (!grids.length) return whole;
  const isGiven = isOneOf(ids), laid = new Map(), held = new Map(), gridIds = new Set(grids.map((grid) => grid.id));
  for (const piece of state.pieces) {
    const { node } = piece.origin;
    if (!gridIds.has(node)) continue;
    laid.set(node, (laid.get(node) || 0) + 1);
    if (isGiven(piece)) held.set(node, (held.get(node) || 0) + 1);
  }
  for (const [node, count] of held) if (count === laid.get(node)) whole.add(node);
  return whole;
}

// The given ids less the pieces of these grids.
const idsOutside = (state, ids, gridIds) => {
  const isGiven = isOneOf(ids);
  return state.pieces.filter((piece) => isGiven(piece) && !gridIds.has(piece.origin.node)).map((piece) => piece.id);
};

// Pure: the quilt without the given pieces; the others keep their order. A grid whose every piece is given goes whole,
// with everything it lays, so Ctrl+A then Delete empties the quilt (design §9.1). A refusal's words read every id given.
function removePieces(state, ids) {
  const whole = wholeGridIds(state, ids);
  if (!whole.size) return piecesChange(state, [], ids);
  const change = piecesChange(state, [], idsOutside(state, ids, whole), ids);
  return change.ok ? { ...change, tree: withoutGrids(change.tree, whole) } : change;
}

// The tree without these grids and what they lay, and without a definition no grid names any more.
function withoutGrids(tree, gridIds) {
  const { centre } = tree.layout, gone = new Set();
  for (const grid of centre.grids) if (gridIds.has(grid.id)) for (const id of layoutApi.gridIds(grid)) gone.add(id);
  const tidy = withoutEmptyNodes(tree.blocks, centre.grids.filter((grid) => !gridIds.has(grid.id)));
  for (const id of tidy.gone) gone.add(id);
  return { blocks: tidy.blocks, layout: { ...tree.layout, centre: { ...centre, grids: tidy.grids } }, order: tree.order.filter((id) => !gone.has(id)) };
}

// The tree with these grids moved by (dx, dy), its centre grown to take them in.
function withGridsMoved(tree, gridIds, dx, dy) {
  const { centre } = tree.layout, moved = [];
  const grids = centre.grids.map((grid) => {
    if (!gridIds.has(grid.id)) return grid;
    const next = { ...grid, left: shifted(grid.left, dx), top: shifted(grid.top, dy) };
    moved.push(next);
    return next;
  });
  return { ...tree, layout: { ...tree.layout, centre: grownCentre({ ...centre, grids }, moved, tree.blocks) } };
}

// The refusal a press-and-drag on these pieces meets, decided once at the press from their origins alone, with no
// trial edit (design §9.1); null when any of them moves. A grid whose every piece is given moves, and so do a loose
// piece, a cell's own piece and some pieces of one block (their parts). When none moves, the laid slots are named
// first, as piecesChange names them on release, then whole blocks staying in their grid.
function moveRefusal(state, ids) {
  const given = state.pieces.filter(isOneOf(ids));
  if (!given.length || given.some((piece) => piece.origin.kind === LOOSE || piece.origin.kind === CELL)) return null;
  if (wholeGridIds(state, ids).size) return null;
  const copyOfPiece = (piece) => piece.origin.node + ':' + piece.origin.cell, held = new Map();
  for (const piece of given) if (piece.origin.kind === PART) held.set(copyOfPiece(piece), (held.get(copyOfPiece(piece)) || 0) + 1);
  if (held.size) {
    const laid = new Map();
    for (const piece of state.pieces) {
      if (piece.origin.kind === PART && held.has(copyOfPiece(piece))) laid.set(copyOfPiece(piece), (laid.get(copyOfPiece(piece)) || 0) + 1);
    }
    if ([...held].some(([copy, count]) => count < laid.get(copy))) return null;
  }
  const slot = given.find(isSlot);
  return slot ? laidRefusalText(slot, given) : blocksApi.BLOCKS_STAY;
}

// Pure: Unlink as the side panel's button makes it. A grid whose every piece is given is unlinked whole
// (blocks.unlinkGrids: all it lays becomes loose, its sashing strips, plain blocks and setting triangles too); then
// each other whole block among the ids is freed into its cell (blocks.unlink).
function unlinkPieces(state, ids, uid) {
  const whole = wholeGridIds(state, ids);
  if (!whole.size) return blocksApi.unlink(state, ids);
  const change = blocksApi.unlinkGrids(state, whole, uid);
  const prepared = editCore.prepare(state, change);
  if (!prepared.ok) return prepared;
  return changeWith(state, { shapes: change.shapes, tree: blocksApi.unlink(prepared.project, ids).tree });
}

// §9.4's words for a piece a layout lays, by its kind: what stays, then the Change that changes it. The side panel shows
// that Change only for pieces of one node (changeableNode), so given more, the words point to the Quilt panel, which
// lists every node's Change (§9.3).
const SASHING_STAYS = {
  shown: 'Sashing strips stay where the sashing lays them: to change them, click Change sashing',
  reached: 'Sashing strips stay where the sashing lays them: to change them, click Change sashing in the Quilt panel',
};
const BLOCKS_LAY = {
  shown: 'Plain blocks and setting triangles stay where the blocks lay them: to change them, click Change blocks',
  reached: 'Plain blocks and setting triangles stay where the blocks lay them: to change them, click Change blocks in the Quilt panel',
};
const BORDER_STAYS = {
  shown: 'Border strips stay where the border lays them: to change them, click Change border',
  reached: 'Border strips stay where the border lays them: to change them, click Change border in the Quilt panel',
  // The side panel's Border section says this of a selection no one Change changes, in words of its own.
  panel: 'These strips stay where their borders lay them: to change a border, click Change border in the Quilt panel.',
};
const LOOSE = 'loose', CELL = 'cell', PART = 'part', PLAIN = 'plain', TRIANGLE = 'triangle', CORNERSTONE = 'cornerstone';
const STRIP = 'strip', BORDER = 'border';
const LAID_REFUSALS = new Map([[STRIP, SASHING_STAYS], [CORNERSTONE, SASHING_STAYS], [PLAIN, BLOCKS_LAY], [TRIANGLE, BLOCKS_LAY], [BORDER, BORDER_STAYS]]);
const PIECED = 'pieced';

// Keep every stored field, including extensions and optional print placement.
function withoutOrigin({ origin, ...stored }) {
  return stored;
}
const isSlot = (piece) => LAID_REFUSALS.has(piece.origin.kind);

// The words refusing this laid piece, when the edit was given these view pieces.
const laidRefusalText = (piece, given) => LAID_REFUSALS.get(piece.origin.kind)[nodeOfPieces(given) ? 'shown' : 'reached'];

// The node that a piece's Change changes (design §9.3), by the piece's kind: its grid's sashing for a strip or
// cornerstone, its grid's blocks for a part, plain block or setting triangle, and its border for a border strip. A
// loose piece and a cell's own piece are drawn pieces, which no Change lays.
const CHANGEABLE_NODES = new Map([[STRIP, 'sashing'], [CORNERSTONE, 'sashing'], [PART, 'blocks'], [PLAIN, 'blocks'], [TRIANGLE, 'blocks'], [BORDER, BORDER]]);

// The one node every one of these view pieces is changed with, { kind: 'border' | 'sashing' | 'blocks', node }, node
// being the pieces' origin.node: the border's ('border:<i>') or the grid's id. Null when one is a drawn piece or two
// differ, as a selection spanning several nodes is offered no Change.
function nodeOfPieces(pieces) {
  let found = null;
  for (const { origin } of pieces) {
    const kind = CHANGEABLE_NODES.get(origin.kind);
    if (!kind || (found && (found.kind !== kind || found.node !== origin.node))) return null;
    found = found || { kind, node: origin.node };
  }
  return found;
}

// Pure: the node the pieces of `ids` are changed with, for the side panel's Change (nodeOfPieces).
const changeableNode = (state, ids) => nodeOfPieces(state.pieces.filter(isOneOf(ids)));

// The pieces grouped by the node that lays them, in the order first met.
function byNode(pieces) {
  const groups = new Map();
  for (const piece of pieces) {
    if (!groups.has(piece.origin.node)) groups.set(piece.origin.node, []);
    groups.get(piece.origin.node).push(piece);
  }
  return groups;
}

// Cornerstones and strips are owned by a single sashing. Plain cells and
// setting triangles can be removed independently on the same grid.
const removalGroup = piece => piece.origin.kind === CORNERSTONE ? STRIP : piece.origin.kind;

// The refusal of the laid slots among the touched pieces that an edit may not change: a new place, turn, mirror or
// size for any, and taking away some but not all of a grid's plain blocks, of its setting triangles, of its sashing
// strips and cornerstones, or of a border's four strips (all four are that border's Remove). In the first one's
// words, with every refused piece's id for Show; null when none is refused.
// givenIds are every id the edit was given, which decide how the words reach the Change they name.
function slotRefusal(state, { edited, removed, beforeOf, givenIds }) {
  const refused = edited.filter((piece) => blocksApi.hasNewPose(piece, beforeOf.get(piece.id)));
  if (removed.length) {
    const grids = new Map(state.layout.centre.grids.map(grid => [grid.id, grid]));
    for (const [node, pieces] of byNode(removed)) {
      const taken = new Set(pieces.map(piece => piece.id));
      const complete = new Map();
      for (const piece of pieces) {
        const group = removalGroup(piece);
        if (!complete.has(group)) {
          const all = slotGroupIds(state.layout, grids.get(node), node, group);
          complete.set(group, all?.every(id => taken.has(id)) ?? false);
        }
        if (!complete.get(group)) refused.push(piece);
      }
    }
  }
  if (!refused.length) return null;
  const message = laidRefusalText(refused[0], state.pieces.filter(isOneOf(givenIds)));
  return { ok: false, message, pieceIds: refused.map((piece) => piece.id) };
}

const plainIds = (grid) => grid.cells.filter((cell) => cell.plain).map((cell) => cell.plain.id).filter(isLaidId);

// The ids of the slots that go together with one of this kind laid by `node` (a grid id, or a border's node), or none
// of them go: a border's strips, the grid's plain blocks, its setting triangles, or its sashing strips and
// cornerstones. Null for a node the tree does not hold.
function slotGroupIds(layout, grid, node, kind) {
  if (kind === BORDER) {
    const border = layout.borders[layoutApi.borderIndexOf(node)];
    return border ? ownSlotIds(border) : null;
  }
  if (!grid) return null;
  if (kind === PLAIN) return plainIds(grid);
  const slots = kind === TRIANGLE ? grid.triangles : grid.sashing;
  return slots ? ownSlotIds(slots) : null;
}

// The slot's own entry with the fabric and print placement its piece was given, each written only when it changed.
function restyledEntry(entry, piece, before) {
  const fabric = piece.fabricId === before.fabricId ? {} : { fabricId: piece.fabricId };
  const fill = piece.fill === before.fill ? {} : { fill: piece.fill };
  return { ...entry, ...fabric, ...fill };
}

// The node with each restyled slot's entry rewritten, then its field promoted (layout.promoted).
function restyledNode(node, pieces, beforeOf, field) {
  const own = { ...node.own };
  for (const piece of pieces) own[piece.origin.slot] = restyledEntry(own[piece.origin.slot], piece, beforeOf.get(piece.id));
  return layoutApi.promoted({ ...node, own }, field);
}

// The grid as the edit leaves its slots: each restyled plain block, setting triangle, strip or cornerstone takes its
// fabric and print placement in its own entry, and all of its plain blocks, setting triangles, or sashing strips and
// cornerstones taken away go together, the plain blocks' cells left empty.
function writtenSlots(grid, restyled, removed, beforeOf) {
  const ofKind = kind => restyled.filter(piece => piece.origin.kind === kind);
  const gone = new Set(removed.map(removalGroup));
  let written = grid;
  const plains = ofKind(PLAIN);
  if (plains.length) {
    const pieceOf = new Map(plains.map((piece) => [piece.origin.slot, piece]));
    const cells = grid.cells.map((cell, i) =>
      (pieceOf.has(i) ? { ...cell, plain: restyledEntry(cell.plain, pieceOf.get(i), beforeOf.get(pieceOf.get(i).id)) } : cell));
    written = layoutApi.promoted({ ...written, cells }, 'plainFabric');
  }
  if (gone.has(PLAIN)) written = { ...written, cells: written.cells.map((cell) => (cell.plain ? { kind: 'empty' } : cell)) };
  const triangles = ofKind(TRIANGLE);
  if (triangles.length) written = { ...written, triangles: restyledNode(written.triangles, triangles, beforeOf, 'fabric') };
  if (gone.has(TRIANGLE)) written = { ...written, triangles: null };
  const strips = ofKind(STRIP), cornerstones = ofKind(CORNERSTONE);
  if (strips.length) written = { ...written, sashing: restyledNode(written.sashing, strips, beforeOf, 'fabric') };
  if (cornerstones.length) written = { ...written, sashing: restyledNode(written.sashing, cornerstones, beforeOf, 'cornerFabric') };
  if (gone.has(STRIP)) written = { ...written, sashing: null };
  return written;
}

// The grid as the edit leaves its cells' own pieces: an edited one written back in its cell's frame (its place where
// the view lays it), a removed one taken out, and a cell left with none emptied.
function writtenCells(layout, grid, definition, edited, removed) {
  const places = layoutApi.placesInQuilt(layout, grid, definition), gone = new Set(removed.map((piece) => piece.id));
  const edits = new Map(edited.map(piece => [piece.id, piece]));
  const touchedCells = new Set(edited.concat(removed).map((piece) => piece.origin.cell));
  const cells = grid.cells.map((cell, i) => {
    if (!touchedCells.has(i)) return cell;
    const { left, top } = places[i];
    const pieces = cell.pieces.filter(piece => !gone.has(piece.id)).map(piece => {
      const next = edits.get(piece.id);
      return next ? writtenPosition(piece, next, left, top) : piece;
    });
    return pieces.length ? { kind: 'independent', pieces } : { kind: 'empty' };
  });
  return { ...grid, cells };
}

// Replaces each loose piece in `kept` whose id appears in `looseEdited` via writtenLoose. When every kept piece is
// edited in the same order (e.g. Ctrl+A on an un-reordered 57,600-piece quilt), writes directly without a Map.
function replaceLoosePieces(layout, kept, looseEdited) {
  const n = kept.length;
  if (looseEdited.length === n) {
    let aligned = true;
    for (let i = 0; i < n; i++) {
      if (kept[i].id !== looseEdited[i].id) { aligned = false; break; }
    }
    if (aligned) {
      const out = new Array(n);
      for (let i = 0; i < n; i++) out[i] = writtenLoose(layout, kept[i], looseEdited[i]);
      return out;
    }
  }
  const replacement = new Map();
  for (let i = 0; i < looseEdited.length; i++) replacement.set(looseEdited[i].id, looseEdited[i]);
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const p = kept[i], next = replacement.get(p.id);
    out[i] = next ? writtenLoose(layout, p, next) : p;
  }
  return out;
}

// Route edits and removals by the same origin rules. Cell pieces are
// stored individually. Linked parts and generated slots need their old
// placements so their owners can validate the whole change.
function classifyPieces(pieces) {
  const loose = [], grid = [], slots = [], parts = [], borders = [];
  for (const piece of pieces) {
    const kind = piece.origin.kind;
    if (kind === LOOSE) loose.push(piece);
    else if (kind === CELL) grid.push(piece);
    else if (kind === PART) parts.push(piece);
    else if (isSlot(piece)) {
      slots.push(piece);
      (kind === BORDER ? borders : grid).push(piece);
    }
  }
  return { loose, grid, slots, parts, borders };
}

// Validate complete slots before changing linked blocks. A copy given
// whole is edited whole even if only some of its pieces changed.
function writeLinkedPieces(state, edited, removed, beforeOf, givenIds) {
  if (edited.slots.length || removed.slots.length) {
    const refusal = slotRefusal(state, { edited: edited.slots, removed: removed.slots, beforeOf, givenIds });
    if (refusal) return refusal;
  }
  const grids = edited.grid.length || removed.grid.length
    ? writtenGrids(state, edited.grid, removed.grid, beforeOf)
    : state.layout.centre.grids;
  if (!edited.parts.length && !removed.parts.length) return { ok: true, blocks: state.blocks, grids };
  return blocksApi.editedCopies(state, {
    grids, edited: edited.parts, removed: removed.parts, beforeOf, isGiven: id => givenIds.has(id),
  });
}

// Parts removed from a copy can affect other copies. Only the block
// editor knows which of their ids disappear. Empty grids take their
// remaining generated pieces out of the drawing order as well.
function removedPieceIds(removed, copiesGone, gridsGone) {
  const gone = new Set();
  for (const piece of removed) if (piece.origin.kind !== PART) gone.add(piece.id);
  for (const id of copiesGone || []) gone.add(id);
  for (const id of gridsGone || []) gone.add(id);
  return gone;
}

function piecesChange(state, edited, removedIds, selectedIds) {
  const removed = selectPieces(state.pieces, removedIds);
  if (!edited.length && !removed.length) return changeWith(state, {});
  const changes = classifyPieces(edited), deletions = classifyPieces(removed);
  const linked = changes.parts.concat(changes.slots);
  const beforeOf = new Map(selectPieces(state.pieces, linked.map(p => p.id)).map(p => [p.id, p]));
  // Classification needs the full selection, including unchanged parts
  // and whole grids. Merge removals without modifying the caller's Set.
  let givenIds;
  if (linked.length || deletions.parts.length || deletions.slots.length) {
    givenIds = new Set(selectedIds ?? edited.map(p => p.id));
    for (const piece of removed) givenIds.add(piece.id);
  }
  const copies = writeLinkedPieces(state, changes, deletions, beforeOf, givenIds);
  if (!copies.ok) return copies;
  const tidy = withoutEmptyNodes(copies.blocks, copies.grids);
  const gone = removedPieceIds(removed, copies.gone, tidy.gone);
  const { centre } = state.layout;
  const kept = gone.size ? centre.pieces.filter(p => !gone.has(p.id)) : centre.pieces;
  const pieces = changes.loose.length ? replaceLoosePieces(state.layout, kept, changes.loose) : kept;
  const order = gone.size ? state.order.filter(id => !gone.has(id)) : state.order;
  const written = pieces === centre.pieces && tidy.grids === centre.grids ? centre : { ...centre, pieces, grids: tidy.grids };
  const borders = writtenBorders(state.layout.borders, changes.borders, deletions.borders, beforeOf);
  const closedCentre = written.grids === centre.grids ? written : bordersApi.gapsClosed(state, written);
  const layout = { ...state.layout, centre: closedCentre, borders };
  return changeWith(state, { tree: { blocks: tidy.blocks, layout, order } });
}

// A loose view piece written over the piece the centre stores: the view lays the centre inside the borders, so a place
// the edit changed is measured in the centre again, and one it left keeps its stored value, unrounded (layout.toCentre).
function writtenLoose(layout, stored, edited) {
  const { borders } = layout;
  return writtenPosition(stored, edited, layoutApi.bordersWidth(borders), layoutApi.bordersWidth(borders, 'y'));
}

// The block editor measures displacement from the displayed part. Loose
// pieces and independent cells share the centre's axes, so pass the same
// motion to their local writer on the transient origin.
function displaced(view, dx, dy, pose = view) {
  const { origin } = view;
  const local = origin.kind === LOOSE || origin.kind === CELL;
  return { ...pose, x: view.x + dx, y: view.y + dy,
    origin: local && (dx || dy) ? { ...origin, motion: { dx, dy } } : origin };
}

const shifted = (value, delta) => delta === 0 ? value :
  measurements.calculated(value + delta, Math.abs(value) + Math.abs(delta));

// Apply exact motion even when its destination is the old canvas mark.
// For ordinary view edits keep the stored position on each untouched axis.
function writtenPosition(stored, edited, left, top) {
  const motion = edited.origin?.motion;
  if (motion) return { ...withoutOrigin(edited),
    x: shifted(stored.x, motion.dx), y: shifted(stored.y, motion.dy) };
  return { ...withoutOrigin(edited),
    x: laying.localPosition(edited.x, left, stored.x), y: laying.localPosition(edited.y, top, stored.y) };
}

// The borders as the edit leaves their strips: each restyled strip takes its fabric and print placement in its slot's
// own entry, then the border's fabric is promoted (layout.promoted), and a border whose strips are taken away goes
// (slotRefusal has let only all four go). The same array when no strip is touched.
function writtenBorders(borders, edited, removed, beforeOf) {
  if (!edited.length && !removed.length) return borders;
  const restyled = byNode(edited), taken = new Set(removed.map((piece) => piece.origin.node));
  return borders.flatMap((border, i) => {
    const node = layoutApi.BORDER_NODE + i, strips = restyled.get(node);
    if (taken.has(node)) return [];
    return [strips ? restyledNode(border, strips, beforeOf, 'fabric') : border];
  });
}

// The centre's grids as the edit leaves their slots and cells' own pieces: the same array when it touches neither.
function writtenGrids(state, edited, removed, beforeOf) {
  const { grids } = state.layout.centre, definitions = new Map(state.blocks.map((d) => [d.id, d]));
  const editedOf = byNode(edited), removedOf = byNode(removed);
  return grids.map((grid) => {
    const changed = editedOf.get(grid.id) || [], taken = removedOf.get(grid.id) || [];
    if (!changed.length && !taken.length) return grid;
    const cellsOf = (pieces) => pieces.filter((p) => p.origin.kind === CELL);
    const slotted = writtenSlots(grid, changed.filter(isSlot), taken.filter(isSlot), beforeOf);
    const cellEdited = cellsOf(changed), cellRemoved = cellsOf(taken);
    return cellEdited.length || cellRemoved.length ? writtenCells(state.layout, slotted, definitions.get(grid.block), cellEdited, cellRemoved) : slotted;
  });
}

// True when `edited` holds the same fields as `given`, each with the same value; an object such as `fill` counts as
// the same only when it is the same object. Checks mutable piece fields first to avoid Object.keys allocations when
// an edit changed a piece.
function isUnchanged(edited, given) {
  if (
    edited.fabricId !== given.fabricId ||
    edited.x !== given.x ||
    edited.y !== given.y ||
    edited.rotation !== given.rotation ||
    edited.scale !== given.scale ||
    edited.flipX !== given.flipX ||
    edited.flipY !== given.flipY ||
    edited.fill !== given.fill
  ) {
    return false;
  }
  const keys = Object.keys(edited);
  return (
    keys.every((k) => Object.hasOwn(given, k) && edited[k] === given[k]) &&
    keys.length === Object.keys(given).length
  );
}

// A change writing edit(given) through piecesChange: `given` is the view pieces among `ids`, in drawing order, and
// edit gives them back changed, in that order, or null for no change. None given changes nothing. A change that
// alters nothing sends no store notice, so nothing holding pieces can be told of new ones: an edited piece equal to
// the one given is not written, so it stays the same object, and when none changes the tree stays. piecesChange is
// told every piece given, changed or not: a linked block given whole is edited whole. A caller editing only part of
// the selection passes the whole of it as selectedIds, which a refusal's words read.
function editPieces(state, ids, edit, selectedIds) {
  const given = selectPieces(state.pieces, ids);
  const edited = given.length ? edit(given) : null;
  if (!edited) return changeWith(state, {});
  const changed = [];
  for (let i = 0; i < edited.length; i++) {
    const p = edited[i];
    if (p !== given[i] && !isUnchanged(p, given[i])) changed.push(p);
  }
  if (!changed.length) return changeWith(state, {});
  return piecesChange(state, changed, [], selectedIds ?? ids);
}

// Turning a sewing unit around the bounds of its rounded canvas marks
// moves each triangle by a different rounding error. Measure the group
// and the motion in the centre, regardless of who owns each patch.
const editGroup = (state, ids, edit) =>
  editPieces(state, ids, (given) => {
    // A generated slot cannot be transformed. Let the normal selection
    // check report its owner before looking for editable source positions.
    const fixed = given.some(isSlot);
    const source = fixed ? given : layoutApi.piecesInCentre(state, given);
    const shapes = geo.designShapesById(state.shapes);
    const box = pieceBounds(shapes, source);
    if (!box) return null;
    const transformed = edit(source, box, fixed ? geo.round : n => n, shapes);
    if (fixed) return transformed;
    return transformed.map((p, i) => {
      const dx = measurements.calculated(p.x - source[i].x, Math.abs(p.x) + Math.abs(source[i].x));
      const dy = measurements.calculated(p.y - source[i].y, Math.abs(p.y) + Math.abs(source[i].y));
      return displaced(given[i], dx, dy, p);
    });
  });

const middleOf = (box) => [box.minX + box.w / 2, box.minY + box.h / 2];

// Each piece mirrored across the box's upright middle line ('h') or its level one ('v'): its place mirrored, its
// hand turned over and its angle reversed. A piece from an old file with no flips or rotation counts them as 1 and 0.
function mirrored(pieces, box, axis, mark) {
  const [mx, my] = middleOf(box);
  const placeOf =
    axis === 'h'
      ? (p) => ({ x: mark(2 * mx - p.x), flipX: -(p.flipX || 1) })
      : (p) => ({ y: mark(2 * my - p.y), flipY: -(p.flipY || 1) });
  return pieces.map((p) => ({ ...p, ...placeOf(p), rotation: geo.normAngle(-(p.rotation || 0)) }));
}

// True when every piece in `state` is a loose piece stored in centre.pieces in the exact same order, with no blocks,
// grids or borders. Lets bulk edits write centre.pieces in one pass without allocating intermediate view copies.
function isPlainLooseCentre(state) {
  const { centre, borders } = state.layout;
  if (state.blocks.length || centre.grids.length || borders.length) return false;
  const view = state.pieces, stored = centre.pieces;
  if (view.length !== stored.length) return false;
  for (let i = 0; i < view.length; i++) {
    if (view[i].origin.kind !== LOOSE || view[i].id !== stored[i].id) return false;
  }
  return true;
}

// Single-pass edit for a plain loose centre. editOne returns a changed
// piece or null. Other layouts fall back to editPieces.
function editPlainLooseCentre(state, ids, editOne, extra) {
  if (!isPlainLooseCentre(state)) return null;
  const view = state.pieces, stored = state.layout.centre.pieces, n = view.length;
  if (!n || (Array.isArray(ids) && !ids.length)) return changeWith(state, extra || {});
  const selected = selectionTest(view, ids);
  let out;
  for (let i = 0; i < n; i++) {
    if (selected && !selected(view[i])) continue;
    const next = editOne(view[i]);
    if (next === null) continue;
    // A no-op never needs a copy of the centre.
    out ??= stored.slice();
    out[i] = writtenPosition(stored[i], next, 0, 0);
  }
  if (!out) return changeWith(state, extra || {});
  const { centre } = state.layout;
  const layout = { ...state.layout, centre: { ...centre, pieces: out }, borders: state.layout.borders };
  return changeWith(state, { tree: { blocks: state.blocks, layout, order: state.order }, ...(extra || {}) });
}

function moveSelection(state, ids) {
  const whole = wholeGridIds(state, ids);
  return { whole, other: whole.size ? idsOutside(state, ids, whole) : ids };
}

// A snap is a physical displacement. Clean only arithmetic noise from
// subtracting quilt coordinates. Free pointer moves still use drawing precision.
function snapMove(quilt, { targets, movingPts, bounds }, dx, dy, reach) {
  const hit = quilt.snapPieces && targets && geo.nearestSnap(targets, movingPts, dx, dy, reach);
  if (hit) {
    dx += hit.ex;
    dy += hit.ey;
  } else if (quilt.snapGrid && quilt.snapStep > 0) {
    dx = snapTo(bounds.minX + dx, quilt.snapStep) - bounds.minX;
    dy = snapTo(bounds.minY + dy, quilt.snapStep) - bounds.minY;
  } else return { dx, dy };
  return {
    dx: measurements.calculated(dx, Math.abs(dx) + quilt.width),
    dy: measurements.calculated(dy, Math.abs(dy) + quilt.height),
    exact: true, snapPoint: hit?.point,
  };
}

// Whole grids move by their origin. Grow the centre to fit, up to the size limit.
function moveBy(state, ids, dx, dy, { exact = false } = {}) {
  // One gesture moves every selected patch by the same distance.
  // Round the pointer displacement once, never the resulting centres.
  if (!exact) {
    dx = geo.roundWithoutMinusZero(dx);
    dy = geo.roundWithoutMinusZero(dy);
  }
  if (!dx && !dy) return changeWith(state, {});
  const move = p => displaced(p, dx, dy);
  const direct = editPlainLooseCentre(state, ids, move);
  if (direct) return direct;
  const { whole, other } = moveSelection(state, ids);
  const change = editPieces(state, other, given => given.map(move), ids);
  if (!whole.size || !change.ok) return change;
  const tree = withGridsMoved(change.tree, whole, dx, dy), { centre } = tree.layout, was = state.layout.centre;
  const tooBig = (centre.width !== was.width || centre.height !== was.height) && editCore.quiltTooBig(tree.layout);
  return tooBig || { ...change, tree };
}

// Pure: the given pieces moved so their box's top left corner is at (left, top); a side given as null stays.
function moveTo(state, ids, left, top) {
  const box = boxOf(state.shapes, state.pieces.filter(isOneOf(ids)));
  return box ? moveBy(state, ids, (left ?? box.minX) - box.minX, (top ?? box.minY) - box.minY) : changeWith(state, {});
}

// Pure: the given pieces turned deg degrees about the middle of their box, the centre the rotate handle turns about.
const rotate = (state, ids, deg) => editGroup(state, ids, (given, box, mark) => rotatePieces(given, middleOf(box), deg, mark));

// Pure: each given piece turned to deg, brought into 0 up to 360, about its own middle.
function setRotation(state, ids, deg) {
  const rotation = geo.normAngle(deg);
  return editPieces(state, ids, (given) => given.map((p) => ({ ...p, rotation })));
}

// Pure: the given pieces mirrored across the middle of their box, left to right ('h') or top to bottom ('v'). The
// group then goes back to its box's top left corner: rounding a turned piece's mirrored place can shift the box.
const flip = (state, ids, axis) =>
  editGroup(state, ids, (given, box, mark, shapes) => {
    const flipped = mirrored(given, box, axis, mark);
    const after = pieceBounds(shapes, flipped);
    return movePieces(flipped, box.minX - after.minX, box.minY - after.minY, mark);
  });

// A piece's scale runs from 5% to 100,000%, the range of the Size box.
const PIECE_SCALE = { min: 0.05, max: geo.MAX_PIECE_SCALE };

// Pure: each given piece at this scale; a scale not above 0 changes nothing, and one outside PIECE_SCALE is refused
// as { ok: false, message }.
function setScale(state, ids, scale) {
  if (!(scale > 0)) return changeWith(state, {});
  if (scale < PIECE_SCALE.min || scale > PIECE_SCALE.max) return { ok: false, message: 'Size: 5% to 100,000%' };
  return editPieces(state, ids, (given) => given.map((p) => ({ ...p, scale })));
}

// Pure: the given pieces brought to the front ('front', drawn last) or sent to the back (drawn first), keeping their
// order in the quilt. Only the drawing order changes, whatever laid the pieces; pieces already there keep it.
function reorder(state, ids, where) {
  const wanted = new Set(ids);
  const given = state.order.filter((id) => wanted.has(id));
  if (!given.length) return changeWith(state, {});
  const rest = state.order.filter((id) => !wanted.has(id));
  const order = where === 'front' ? rest.concat(given) : given.concat(rest);
  if (order.every((id, i) => id === state.order[i])) return changeWith(state, {});
  return changeWith(state, { tree: { ...treeOf(state), order } });
}

// As editPieces, each piece through `edit`. A piece of a linked block writes its part, so the same part of every copy
// takes it, and one a layout lays writes its slot (piecesChange). Not a layout edit: fabric and print placement still
// change while the layout is locked.
const editFabricOf = (state, ids, edit) => ({ ...editPieces(state, ids, (given) => given.map(edit)), layout: false });

// A whole grid translates by its origin. A turn goes through its copies.
// Either gesture can edit shared parts and affect unselected copies.
function sharedDragTargets(state, ids, mode) {
  const targets = mode === 'move' ? moveSelection(state, ids).other : ids;
  const { pieces, hasLinks } = linkedTargets(state, targets);
  if (!hasLinks) return null;
  const selected = new Set(ids);
  return state.pieces.filter(p => selected.has(p.id) || pieces.has(p.id));
}

function linkedTargets(state, ids) {
  const pieces = new Map(), parts = new Map();
  for (const piece of selectPieces(state.pieces, ids)) {
    pieces.set(piece.id, piece);
    if (!piece.block) continue;
    const { id, part } = piece.block;
    if (!parts.has(id)) parts.set(id, new Set());
    parts.get(id).add(part);
  }
  const linked = p => p.block && parts.get(p.block.id)?.has(p.block.part);
  if (parts.size) for (const p of state.pieces) if (linked(p)) pieces.set(p.id, p);
  return { pieces, linked, hasLinks: parts.size > 0 };
}

// A delayed assignment must still affect exactly these physical patches. A
// linked part paints every copy, including copies outside the selection.
// View records include the placement, origin, link, fabric and print settings.
function fabricTargets(state, ids) {
  const { pieces, linked } = linkedTargets(state, ids);
  // Editing a shape can replace the outline without changing any piece field.
  const shapeIds = new Set(Array.from(pieces.values(), p => p.shapeId));
  const outlinesOf = project => Object.fromEntries(project.shapes
    .filter(s => shapeIds.has(s.id)).map(s => [s.id, patchLibrary.shapeGeometry(s)]));
  const outlines = outlinesOf(state);
  function current(project) {
    let found = 0;
    for (const p of project.pieces) {
      if (!pieces.has(p.id) && !linked(p)) continue;
      if (!sameValue(pieces.get(p.id), p)) return false;
      found++;
    }
    return found === pieces.size && sameValue(outlines, outlinesOf(project));
  }
  return { current, includes: id => pieces.has(id) };
}

// Pure: each given piece, and the same part of every copy of a linked block it is a part of, in this fabric; null
// takes the fabric off. A fabric the library does not hold changes nothing: a drop from another page can carry any id,
// and a stored one the open check refuses stops the quilt opening.
function assignFabric(state, ids, fabricId) {
  const held = fabricId === null || state.fabrics.some((f) => f.id === fabricId);
  if (!held) return { ...changeWith(state, {}), layout: false };
  const direct = editPlainLooseCentre(state, ids, (v) => {
    if (v.fabricId === fabricId) return null;
    return { ...withoutOrigin(v), fabricId };
  }, { layout: false });
  if (direct) return direct;
  return editFabricOf(state, ids, (p) => (p.fabricId === fabricId ? p : { ...p, fabricId }));
}

// Pure: the print placement of each given piece, and of the same part of every copy of a linked block it is a part of,
// with `changes` laid over it: a key not in `changes` stays as each piece has it. A piece from an old file with none
// starts empty.
function setFill(state, ids, changes) {
  const keys = Object.keys(changes);
  const holdsChanges = (p) => p.fill && keys.every((k) => p.fill[k] === changes[k]);
  return editFabricOf(state, ids, (p) => (holdsChanges(p) ? p : { ...p, fill: { ...(p.fill || {}), ...changes } }));
}

// The list with fn applied to each item; the same list when fn gives every item back as it was.
function mappedList(list, fn) {
  const mapped = list.map(fn);
  return mapped.every((item, i) => item === list[i]) ? list : mapped;
}

// Pure: Remove fabric (design §9.2). The fabric leaves the library (applyChange removes it, removedFabricIds), and every
// place the tree names it holds null instead: loose pieces, cells' pieces, definitions' parts, the slots' own entries
// (the key kept, so the slot does not take its node's fabric) and the nodes' fabrics. Not a layout edit, so it applies
// while the layout is locked. Each node and piece that does not name the fabric stays the same object.
function removeFabric(state, fabricId) {
  const cleared = (item) => (item.fabricId === fabricId ? { ...item, fabricId: null } : item);
  const clearedAll = (items) => (items.some((item) => item.fabricId === fabricId) ? items.map(cleared) : items);
  const clearedOwn = (own) => (Object.values(own).some((entry) => entry.fabricId === fabricId)
    ? Object.fromEntries(Object.entries(own).map(([key, entry]) => [key, cleared(entry)])) : own);
  // A node with each of its fabric fields and its slots' own entries cleared.
  function clearedNode(node, fields) {
    if (!node) return node;
    const named = fields.filter((field) => node[field] === fabricId), own = node.own ? clearedOwn(node.own) : node.own;
    if (!named.length && own === node.own) return node;
    return { ...node, ...Object.fromEntries(named.map((field) => [field, null])), own };
  }
  function clearedCell(cell) {
    if (cell.pieces) {
      const pieces = clearedAll(cell.pieces);
      return pieces === cell.pieces ? cell : { ...cell, pieces };
    }
    return cell.plain && cell.plain.fabricId === fabricId ? { ...cell, plain: cleared(cell.plain) } : cell;
  }
  function clearedGrid(grid) {
    const cells = mappedList(grid.cells, clearedCell);
    const triangles = clearedNode(grid.triangles, ['fabric']), sashing = clearedNode(grid.sashing, ['fabric', 'cornerFabric']);
    const plainFabric = grid.plainFabric === fabricId ? null : grid.plainFabric;
    const isKept = cells === grid.cells && triangles === grid.triangles && sashing === grid.sashing && plainFabric === grid.plainFabric;
    return isKept ? grid : { ...grid, cells, triangles, sashing, plainFabric };
  }
  const blocks = mappedList(state.blocks, (definition) => {
    const parts = clearedAll(definition.parts);
    return parts === definition.parts ? definition : { ...definition, parts };
  });
  const { centre, borders } = state.layout;
  const pieces = clearedAll(centre.pieces), grids = mappedList(centre.grids, clearedGrid);
  const keptBorders = mappedList(borders, (border) => clearedNode(border, ['fabric']));
  const keptCentre = pieces === centre.pieces && grids === centre.grids ? centre : { ...centre, pieces, grids };
  const layout = keptCentre === centre && keptBorders === borders ? state.layout : { ...state.layout, centre: keptCentre, borders: keptBorders };
  const tree = blocks === state.blocks && layout === state.layout ? treeOf(state) : { blocks, layout, order: state.order };
  return changeWith(state, { tree, removedFabricIds: [fabricId], layout: false });
}

export const quiltEdits = {
  // Working out and applying a change, and the canvas
  changeWith,
  piecesChange,
  applyChange,
  // Apply's refusal of a view's pieces out of reach, so a dialog's line can refuse what Apply would (Resize).
  pieceRefusal,
  // Apply's refusal of a view holding more pieces than a quilt can, for the same reason (Repeat, Add sashing).
  countRefusal,
  pieceCountRefusal,
  // How every refusal writes a count, so borders' refusal of the pieces one change adds writes its count alike.
  figureText,
  canvasSize,
  get canvasSide() { return editCore.CANVAS_SIDE; },
  set canvasSide(v) { editCore.CANVAS_SIDE = v; },
  // Resize keeps the centre to the side a typed size keeps it to, and words its refusal alike.
  MIN_CENTRE_SIDE,
  bordersTakeText,
  // Shapes
  shapeMaker,
  libraryShapes,
  addShape,
  replaceShape,
  removeShape,
  // Pieces in and out
  addPiece,
  duplicate,
  clipboardOf,
  blockFrames,
  paste,
  removePieces,
  // Whole grids and Unlink (design §9.1)
  wholeGridIds,
  sharedDragTargets,
  // A grid that lays nothing goes with its definition (§7.4), whether a Delete, Change blocks or Remove sashing empties it.
  withoutEmptyNodes,
  moveRefusal,
  unlinkPieces,
  // Where Change is found (design §9.3), and the side panel's words for border strips it finds none for.
  changeableNode,
  BORDERS_REACHED: BORDER_STAYS.panel,
  // Moving and turning
  movePieces,
  rotatePieces,
  snapMove,
  moveBy,
  moveTo,
  rotate,
  setRotation,
  flip,
  setScale,
  reorder,
  // Fabric and print placement
  assignFabric,
  fabricTargets,
  setFill,
  removeFabric,
  isUnchanged,
};
