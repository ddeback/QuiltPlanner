/* The layout: the quilt stored as a tree (block definitions, the layout's centre and borders, the drawing order), and
 * the view of it every reader draws from: the pieces in drawing order, the shapes, and the quilt's width and height.
 * Pure functions of the tree; no DOM, no store. All lengths are in inches. */

import { blockMath } from './block-math.js';
import { borderPattern } from './border-pattern.js';
import { geo } from './geometry.js';
import { laying as layingApi } from './laying.js';
import { measurements } from './measurements.js';
import { quiltChecks } from './quilt-checks.js';
import { recordChecks } from './record-checks.js';

// Layout shapes' ids start with this, so a library shape may not (design §7.6).
const { LAYOUT_PREFIX } = blockMath;
// The most pieces an edit may bring a quilt to. A quilt already past it still opens: only edits that add pieces refuse.
// Measured (plan task 1.5): a loose-piece move, applied and redrawn, takes 8.1 ms at 10,000 pieces, within the 10.5 ms a
// part move of a 3,600-piece linked quilt took in v0.7.1, and 15.7 ms at 20,000.
const MAX_LAID_PIECES = 10000;
const MAX_GRIDS = 500;
const MAX_BORDERS = 20;

const CENTRE = 'centre';
const PIECE_ID_PREFIX = 'pc';

const emptyTree = (width, height) => ({
  blocks: [],
  layout: { centre: { width, height, pieces: [], grids: [] }, borders: [] },
  order: [],
});

// Each border wraps the centre and the borders inside it. Only the view
// rounds the result. Standalone cuts may have no layout tree.
const quiltExtent = (layout) => layingApi.borderSizes(layout).at(-1);
const productionSize = state => state.layout?.centre && state.layout.borders ? quiltExtent(state.layout) : state.quilt;
function quiltSize(layout) {
  const { width, height } = quiltExtent(layout);
  return { width: geo.round(width), height: geo.round(height) };
}

// ---------------------------------------------------------------- the centre's frame
// The tree keeps the centre's loose pieces and grids measured from the centre's own corner; the view lays them inside
// the borders. toQuilt and toCentre are the one conversion between the two: nothing else adds or takes away the
// borders' widths from a place. bordersWidth is what the borders take on one side, of a layout's or of the ones a
// resize would give it. Pass 'y' for the top and bottom strips, which may
// have a different finished width from the sides of a butted border.
const bordersWidth = layingApi.bordersWidth;

function centreFrame(state) {
  const borders = state.layout?.borders || [];
  const left = toQuilt(borders, 0), top = toQuilt(borders, 0, 'y');
  const { width, height } = state.layout?.centre || state.quilt;
  return { left, top, width, height };
}

// Both edits and the file reader measure the space left for the centre
// after all borders, rounding once per axis at the stored canvas limit.
function centreLimits(borders) {
  const room = axis => geo.round(recordChecks.MAX_STORED_SIDE - 2 * bordersWidth(borders, axis));
  return { width: room('x'), height: room('y') };
}

// Map a precise centre coordinate to its displayed position.
const toQuilt = layingApi.inBorders;

// Where a quilt length is stored in the centre. A place the edit left (`was` shows at `length`) keeps its stored value,
// unrounded, so an unmoved piece never drifts by the rounding.
function toCentre(borders, length, was, axis) {
  return layingApi.localPosition(length, bordersWidth(borders, axis), was);
}

// Move the measured boxes by the exact difference between each stored
// centre coordinate and the displayed coordinate used by the checks.
function looseItemsInCentre(layout, items) {
  const loose = items.filter(({ piece }) => blockMath.isLoose(piece));
  const stored = new Map(layout.centre.pieces.map(p => [p.id, p]));
  return loose.map(({ piece, box }) => {
    const source = stored.get(piece.id);
    const dx = source.x - piece.x, dy = source.y - piece.y;
    return { piece, box: { ...box, minX: box.minX + dx, maxX: box.maxX + dx, minY: box.minY + dy, maxY: box.maxY + dy } };
  });
}

// The same for a state that has not measured its pieces: only the loose pieces are measured.
const looseInCentre = (state) =>
  looseItemsInCentre(state.layout, quiltChecks.readable({ ...state, pieces: state.pieces.filter(blockMath.isLoose) }));

// The grid at the place the view lays it: inside the borders. The grid itself with none.
const gridInQuilt = (borders, grid) => (borders.length
  ? { ...grid, left: grid.left + bordersWidth(borders), top: grid.top + bordersWidth(borders, 'y') }
  : grid);

// The places of a grid's cells where the view lays them (placesOf, inside the borders), for edits that read its view
// pieces against them.
const placesInQuilt = (layout, grid, definition) => placesOf(gridInQuilt(layout.borders, grid), definition);

// ---------------------------------------------------------------- the view
// A view piece is kept by the stored object it is worked out from and by where its node lays it, so a tree that still
// holds most of its objects keeps most of its view pieces: the editor redraws only the pieces that moved (movedOnly)
// and the cut plan keeps its Sew-first answer.
const centrePieceViews = new WeakMap();

// Every loose piece of the centre has this origin, so they share it: a quilt of 57,600 pieces opens without making
// 57,600 copies of it. Frozen, as nothing may write one view piece's origin for all.
const LOOSE_ORIGIN = Object.freeze({ node: CENTRE, kind: 'loose', slot: null });

function centrePieceView(piece) {
  let shown = centrePieceViews.get(piece);
  if (!shown) {
    // The origin goes first. A copy that gained a key after the stored piece's own would give the stored pieces' hidden
    // class a transition, after which Chrome writes them as JSON a third slower: every snapshot of the tree.
    shown = { origin: LOOSE_ORIGIN, ...piece, x: geo.round(measurements.calculated(piece.x)), y: geo.round(measurements.calculated(piece.y)) };
    centrePieceViews.set(piece, shown);
  }
  return shown;
}

// A loose piece laid inside the borders, kept while the borders' widths (`frame`) stay.
const framedPieceViews = new WeakMap();

function framedPieceView(piece, borders, frame) {
  const kept = framedPieceViews.get(piece);
  if (kept && kept.frame === frame) return kept.shown;
  const shown = { origin: LOOSE_ORIGIN, ...piece, x: toQuilt(borders, piece.x), y: toQuilt(borders, piece.y, 'y') };
  framedPieceViews.set(piece, { frame, shown });
  return shown;
}

// The borders' widths as one key: the view's place for everything inside them follows from it alone.
const frameOf = (borders) => borders.map((border) =>
  border.width + '/' + layingApi.borderWidth(border, 'y') + (border.mitred ? 'm' : '') + (border.diagonalJoin ? 'd' : '')).join(' ');

// ---- what a grid lays
const PIECED = 'pieced';
const PART = 'part', CELL = 'cell', PLAIN = 'plain', TRIANGLE = 'triangle', CORNERSTONE = 'cornerstone';

// Each definition by its id, kept per blocks array.
const definitionMaps = new WeakMap();
function definitionMap(blocks) {
  let byId = definitionMaps.get(blocks);
  if (!byId) {
    byId = new Map(blocks.map((definition) => [definition.id, definition]));
    definitionMaps.set(blocks, byId);
  }
  return byId;
}

// The size of a grid's cells: its definition's for a block grid, its own for a pieced one. Null for a block grid
// whose definition the tree does not hold: it lays nothing.
function cellSizeOf(grid, definition) {
  if (grid.arrangement === PIECED) return { w: grid.cellWidth, h: grid.cellHeight };
  return definition ? { w: definition.width, h: definition.height } : null;
}

// The places of a grid's cells (laying.cellPlaces), its definition given for a block grid; none when it lays
// nothing.
function placesOf(grid, definition) {
  const size = cellSizeOf(grid, definition);
  return size ? layingApi.cellPlaces(grid, size.w, size.h) : [];
}

// Border and resize previews can try many dimensions on one library. Keep
// common outlines and a few recent combinations. Active and undo layouts
// keep their own answers independently of these limits.
const RECENT_OUTLINES = 64, RECENT_COMBINATIONS = 4;
function keepRecent(cache, key, value, limit) {
  cache.delete(key);
  cache.set(key, value);
  if (cache.size > limit) cache.delete(cache.keys().next().value);
  return value;
}

// Match both the exact dimensions and the word that names the outline.
const layoutShapes = new Map(), exactIds = new WeakMap();
function layoutShapeOf(spec) {
  const exactId = layingApi.exactShapeId(spec), key = exactId + '|' + spec.word;
  let shape = layoutShapes.get(key);
  if (!shape) {
    shape = layingApi.layoutShape(spec.type, spec.params, spec.word, spec);
    exactIds.set(shape, exactId);
  }
  return keepRecent(layoutShapes, key, shape, RECENT_OUTLINES);
}

const isSamePose = (a, b) => a.x === b.x && a.y === b.y && a.rotation === b.rotation &&
  a.flipX === b.flipX && a.flipY === b.flipY && a.scale === b.scale;

// A part of a copy as its piece: the origin and the link first, as for a loose piece, then the part laid at the
// copy's placement, in the part's fabric and print placement.
function partView(node, index, definition, part, id, placement) {
  return {
    origin: { node, kind: PART, slot: part.id, cell: index },
    block: { id: definition.id, placed: node + ':' + index, part: part.id },
    id,
    ...blockMath.lay(definition, part, placement),
    fabricId: part.fabricId ?? null,
    ...(part.fill ? { fill: part.fill } : {}),
  };
}

// A copy's view pieces, kept by its cell and renewed part by part: moving one part of the definition renews that
// part's piece in each copy and keeps the rest.
const copyViews = new WeakMap();

function copyPieces(node, place, cell, definition) {
  const placement = layingApi.copyPose(place, cell);
  let kept = copyViews.get(cell);
  if (!kept || kept.node !== node || kept.index !== place.index || kept.definitionId !== definition.id || !isSamePose(kept.placement, placement)) {
    kept = { node, index: place.index, definitionId: definition.id, placement, byPart: new WeakMap() };
    copyViews.set(cell, kept);
  }
  const pieces = [];
  for (const part of definition.parts) {
    const id = cell.ids?.[part.id];
    if (typeof id !== 'string') continue;
    let shown = kept.byPart.get(part);
    if (!shown || shown.id !== id) {
      shown = partView(node, place.index, definition, part, id, placement);
      kept.byPart.set(part, shown);
    }
    pieces.push(shown);
  }
  return pieces;
}

// A cell's own piece, measured from the cell's corner, as a piece of the centre.
const cellPieceViews = new WeakMap();

function cellPieceView(node, place, piece) {
  const x = geo.round(measurements.calculated(place.left + piece.x)), y = geo.round(measurements.calculated(place.top + piece.y));
  let shown = cellPieceViews.get(piece);
  if (!shown || shown.origin.node !== node || shown.origin.cell !== place.index || shown.x !== x || shown.y !== y) {
    shown = { origin: { node, kind: CELL, slot: place.index, cell: place.index }, ...piece, x, y };
    cellPieceViews.set(piece, shown);
  }
  return shown;
}

// A plain block's, setting triangle's or sashing strip's piece: its slot's id, laid on its layout shape, in its fabric.
// Kept by the slot's own entry while what laid it, where, on which shape and in which fabric stay.
const slotViews = new WeakMap();

function slotView({ entry, shape, pose, fabricId }, origin, exactCut = false) {
  const kept = slotViews.get(entry);
  if (kept && kept.node === origin.node && kept.slot === origin.slot && kept.shape === shape && kept.fabricId === fabricId &&
    kept.exactCut === exactCut && kept.fill === entry.fill && isSamePose(kept.pose, pose)) {
    return kept;
  }
  const x = geo.round(measurements.calculated(pose.x)), y = geo.round(measurements.calculated(pose.y));
  const shown = { origin, id: entry.id, shapeId: shape.id, ...pose, x, y, fabricId, fill: entry.fill || {} };
  // Unlink and copy carry the repeat's precision with the patch, even when
  // an ordinary patch shares its shape and scale.
  if (exactCut) shown.exactCut = true;
  const made = { node: origin.node, slot: origin.slot, shape, pose, fabricId, fill: entry.fill, exactCut, shown };
  slotViews.set(entry, made);
  return made;
}

// A finished box follows the actual turned outline, including slanted
// setting triangles, mitred strips and the scaled centre of a diamond.
function patchBox(shape, pose) {
  const { minX, minY, w, h } = geo.bounds(geo.pieceWorldPoints(pose, shape));
  return { left: geo.roundWithoutMinusZero(minX), top: geo.roundWithoutMinusZero(minY), w: geo.round(w), h: geo.round(h) };
}

// The entry also carries the print placement. A missing id leaves a
// measurable space that cannot be counted as a patch or drawn.
function patchSlot(laid, entry, fabricId, box = laid.box) {
  const shape = layoutShapeOf(laid.shape), { key, pose } = laid, id = entry?.id;
  return { key, entry, shape, pose, id, ids: typeof id === 'string' ? [id] : [], fabricId, box: box || patchBox(shape, pose) };
}

function cellSlot(grid, place) {
  const { index, left, top, w, h } = place, cell = grid.cells?.[index];
  const common = { gridId: grid.id, index, key: index }, box = { left, top, w, h };
  // Retain the unturned place for positioning the block's individual parts.
  if (grid.arrangement === ON_POINT) {
    const d = w * Math.SQRT2;
    box.left += (w - d) / 2;
    box.top += (h - d) / 2;
    box.w = box.h = d;
  }
  if (cell?.copy) {
    return { ...common, kind: 'block', blockId: cell.block, ids: Object.values(cell.ids || {}), place, box };
  }
  if (cell?.pieces) return { ...common, kind: CELL, ids: cell.pieces.map((p) => p.id), place, box };
  if (cell?.plain) {
    const fabricId = Object.hasOwn(cell.plain, 'fabricId') ? cell.plain.fabricId : grid.plainFabric;
    return { ...common, kind: PLAIN, ...patchSlot(layingApi.plainBlock(place), cell.plain, fabricId, box) };
  }
  return { ...common, kind: 'empty', ids: [], box };
}

// Physical order in the supplied grid frame, independent of stacking
// order. A feature occupies one slot, including any absorbed sashing.
function gridSlots(grid, definition) {
  const size = cellSizeOf(grid, definition);
  if (!size) return [];
  const { w, h } = size, gridId = grid.id, slots = [];
  for (const place of layingApi.cellPlaces(grid, w, h)) {
    if (!layingApi.coveredBySpan(grid, place.index)) slots.push(cellSlot(grid, place));
  }
  for (const laid of layingApi.triangles(grid, w * Math.SQRT2)) {
    const fabricId = slotFabric(grid.triangles, 'fabric', laid.key);
    const role = laid.shape.type === 'hst' ? 'corner' : 'side';
    slots.push({ gridId, kind: TRIANGLE, role, ...patchSlot(laid, grid.triangles.own?.[laid.key], fabricId) });
  }
  for (const laid of layingApi.sashingPlaces(grid, w, h)) {
    const field = laid.kind === CORNERSTONE ? CORNER_FABRIC : 'fabric';
    const fabricId = slotFabric(grid.sashing, field, laid.key);
    slots.push({ gridId, kind: laid.kind, role: laid.role, ...patchSlot(laid, grid.sashing.own?.[laid.key], fabricId) });
  }
  return slots.sort((a, b) => a.box.top - b.box.top || a.box.left - b.box.left);
}

// A copy becoming independent pieces. Pass a place starting at (0,0) to
// keep them in their own cell, or its grid position to free them entirely.
function independentPieces(definition, place, cell) {
  const placement = layingApi.copyPose(place, cell);
  return definition.parts.map(part => ({
    id: cell.ids[part.id],
    ...blockMath.placedPart(definition, part, placement),
    fabricId: part.fabricId ?? null,
    fill: part.fill || {},
  }));
}

// Regroup and Unlink change ownership. Take coordinates directly from the
// tree, in drawing order, without reversing border offsets or view rounding.
function piecesInCentre(state, pieces) {
  return positionedPieces(state, pieces, false);
}

function positionedPieces({ layout, blocks = [] }, pieces, inQuilt) {
  const { centre, borders = [] } = layout;
  const dx = bordersWidth(borders), dy = bordersWidth(borders, 'y');
  const nodes = new Set(pieces.map(p => p.origin?.node));
  const positions = new Map(pieces.map(p => [p.id, null]));
  if (nodes.has(CENTRE)) for (const p of centre.pieces) {
    if (positions.has(p.id)) positions.set(p.id, inQuilt ? { x: p.x + dx, y: p.y + dy } : p);
  }
  if (pieces.some(p => p.origin?.kind === BORDER_KIND)) {
    for (const { id, pose } of borderSlots(layout)) positions.set(id, inQuilt ? pose : { x: pose.x - dx, y: pose.y - dy });
  }
  const definitions = definitionMap(blocks), frame = frameOf(borders);
  for (const grid of centre.grids) {
    if (!nodes.has(grid.id)) continue;
    const slots = inQuilt ? gridPlan(grid, definitions, borders, frame).physical : gridSlots(grid, definitions.get(grid.block));
    for (const slot of slots) {
      if (!slot.ids.some(id => positions.has(id))) continue;
      const { kind, place, index } = slot, cell = grid.cells[index];
      if (kind === 'block') {
        for (const p of independentPieces(definitions.get(slot.blockId), place, cell)) positions.set(p.id, p);
      } else if (kind === CELL) {
        for (const p of cell.pieces) positions.set(p.id, {
          x: measurements.calculated(place.left + p.x), y: measurements.calculated(place.top + p.y),
        });
      } else if (slot.id) positions.set(slot.id, slot.pose);
    }
  }
  // Measuring an edited view must retain an explicitly proposed coordinate.
  // Only recover the stored value for an axis still showing its canvas mark.
  const source = (value, shown) => inQuilt && geo.round(measurements.calculated(value)) !== shown ? shown : value;
  return pieces.map(piece => {
    const position = positions.get(piece.id);
    if (!position || !piece.origin) return piece;
    const x = source(position.x, piece.x), y = source(position.y, piece.y);
    return inQuilt && x === piece.x && y === piece.y ? piece : { ...piece, x, y };
  });
}

// A view's displayed centres and vertices can both be rounded. Recover the
// physical placements and typed dimensions together, before any transform.
// Clipboard groups without a tree already carry their own source positions.
function placedGeometry(state, selection = state.pieces ?? []) {
  const pieces = state.layout?.centre && selection.some(p => p.origin) ? positionedPieces(state, selection, true) : selection;
  const shapes = geo.designShapesById(state.shapes ?? []);
  // For placement, complete linked copies occupy their finished frames,
  // even when a patch is missing at the edge. Other pieces use their outlines.
  function bounds(group = pieces, frames = []) {
    const points = [], framed = frames.length ? new Set() : null;
    for (const { box, pieces: block } of frames) {
      points.push([box.minX, box.minY], [box.maxX, box.maxY]);
      for (const p of block) framed.add(p);
    }
    for (const piece of group) {
      if (framed?.has(piece)) continue;
      const shape = shapes.get(piece.shapeId);
      if (shape) geo.includePieceBounds(points, piece, shape);
    }
    return points.length ? geo.bounds(points) : null;
  }
  // Readers that check a whole design need the actual quilt extent and
  // the resolved coordinates together. Never mutate the live canvas view.
  function view() {
    const { width, height } = productionSize(state);
    return { ...state, pieces, quilt: { ...state.quilt, width, height } };
  }
  // A scaled-down patch can lose its entire cutting outline even when
  // larger copies of the same shape are usable. Measure retained copies only.
  function readable() {
    const items = quiltChecks.readable({ shapes: state.shapes, pieces });
    const corners = items.flatMap(({ box }) => [[box.minX, box.minY], [box.maxX, box.maxY]]);
    return { items, box: corners.length ? geo.bounds(corners) : null };
  }
  return { pieces, shapes, bounds, view, readable };
}

// The view and the guide consume the same positions. Drawing order is
// applied to their ids below.
function layGrid(grid, physical, definitions) {
  const node = grid.id, pieces = [], slots = [];
  for (const slot of physical) {
    const { kind, index, key } = slot;
    if (kind === 'block') {
      const block = definitions.get(slot.blockId);
      if (block) pieces.push(...copyPieces(node, slot.place, grid.cells[index], block));
    } else if (kind === CELL) {
      for (const piece of grid.cells[index].pieces) pieces.push(cellPieceView(node, slot.place, piece));
    } else if (slot.ids.length) {
      const origin = { node, kind, slot: key };
      if (kind === PLAIN) origin.cell = index;
      const { shown, shape } = slotView(slot, origin, kind === TRIANGLE);
      pieces.push(shown);
      slots.push({ piece: shown, shape });
    }
  }
  return { pieces, slots };
}

// A grid's laying inside the borders, kept while the grid and its definition are the same objects and the borders'
// widths (`frame`) stay.
const gridLayings = new WeakMap();

function gridPlan(grid, definitions, borders, frame) {
  const definition = definitions.get(grid.block), kept = gridLayings.get(grid);
  // Recolouring a secondary design must also invalidate the whole mixed grid.
  const mixed = kept ? kept.mixed : grid.cells?.some((cell) => cell?.block && cell.block !== grid.block);
  const source = mixed ? definitions : definition;
  if (kept && kept.frame === frame && kept.source === source) return kept;
  const physical = gridSlots(gridInQuilt(borders, grid), definition);
  const plan = { source, frame, physical, mixed };
  gridLayings.set(grid, plan);
  return plan;
}

function gridLaying(grid, definitions, borders, frame) {
  const plan = gridPlan(grid, definitions, borders, frame);
  if (!plan.laying) plan.laying = layGrid(grid, plan.physical, definitions);
  return plan.laying;
}

// ---- what the borders lay
const BORDER_NODE = 'border:';
// A border strip's kind: its own, as a sashing strip's is 'strip'.
const BORDER_KIND = 'border';
const BORDER_NODE_NAME = new RegExp(`^${BORDER_NODE}(0|[1-9][0-9]*)$`);

// The index of the border a view piece's node names, else -1. Only BORDER_NODE and a whole number name one: a grid id
// is an identifier (§11 row 7), so it never holds the colon, and a damaged id is never read as a border.
function borderIndexOf(node) {
  const named = typeof node === 'string' && node.startsWith(BORDER_NODE) ? BORDER_NODE_NAME.exec(node) : null;
  return named ? Number(named[1]) : -1;
}

// Inside to outside, in the order of the strips or the units along
// each edge. Boxes are measured from the outer quilt corner.
const borderLayings = new WeakMap();

function borderSlots({ centre, borders }) {
  if (!borders?.length || !centre) return [];
  const kept = borderLayings.get(borders);
  if (kept && kept.width === centre.width && kept.height === centre.height) return kept.physical;
  const physical = layingApi.borderPlaces({ centre, borders }).map((laid) => {
    const { border, role, side, key } = laid, layer = borders[border];
    return { kind: BORDER_KIND, border, role, side, ...patchSlot(laid, layer.own?.[key], slotFabric(layer, 'fabric', key)) };
  });
  borderLayings.set(borders, { width: centre.width, height: centre.height, physical });
  return physical;
}

function borderLaying(layout) {
  const physical = borderSlots(layout), kept = borderLayings.get(layout.borders);
  if (kept.laying) return kept.laying;
  const pieces = [], slots = [];
  for (const slot of physical) {
    if (!slot.ids.length) continue;
    const origin = { node: BORDER_NODE + slot.border, kind: BORDER_KIND, slot: slot.key };
    const { shown, shape } = slotView(slot, origin, !!layout.borders[slot.border].pattern);
    pieces.push(shown);
    slots.push({ piece: shown, shape });
  }
  kept.laying = { pieces, slots };
  return kept.laying;
}

// Each grid or border patch points to one physical slot in quilt
// coordinates. Loose centre pieces have no slots. Treat the map as
// read-only, just like the view. Changing block definitions can change
// the measurements even when the layout itself is unchanged.
const pieceSlots = new WeakMap();

function slotsByPiece({ layout, blocks }) {
  if (!layout?.centre) return new Map();
  const kept = pieceSlots.get(layout);
  if (kept && kept.blocks === blocks) return kept.byId;
  const byId = new Map(), borders = layout.borders || [];
  const definitions = definitionMap(Array.isArray(blocks) ? blocks : []), frame = frameOf(borders);
  for (const grid of layout.centre.grids || []) {
    const { physical } = gridPlan(grid, definitions, borders, frame);
    for (const slot of physical) for (const id of slot.ids) if (typeof id === 'string') byId.set(id, slot);
  }
  for (const slot of borderSlots(layout)) if (slot.ids.length) byId.set(slot.id, slot);
  pieceSlots.set(layout, { blocks, byId });
  return byId;
}

// ---- placing in drawing order
// Each id's place in `order`, its first when it repeats. Kept per order array, which only adding, removing and
// Reorder replace, so a move finds its pieces' places without reading the whole order again.
const placesByOrder = new WeakMap();

function placesIn(order) {
  let places = placesByOrder.get(order);
  if (!places) {
    places = new Map();
    order.forEach((id, i) => {
      if (!places.has(id)) places.set(id, i);
    });
    placesByOrder.set(order, places);
  }
  return places;
}

const asLaid = (piece) => piece;

// The tree's nodes as lists to place, { items, viewOf }: the centre's stored pieces, which viewOf makes view pieces
// inside the borders, then each grid's view pieces, then the borders' strips; the slots the grids and borders lay; and
// the borders' widths the centre is laid inside (frameOf).
function nodeLists(tree) {
  const { centre, borders } = tree.layout, definitions = definitionMap(tree.blocks), frame = frameOf(borders);
  const looseView = borders.length ? (piece) => framedPieceView(piece, borders, frame) : centrePieceView;
  const lists = [{ items: centre.pieces, viewOf: looseView }], slots = [];
  const layings = centre.grids.map((grid) => gridLaying(grid, definitions, borders, frame));
  if (borders.length) layings.push(borderLaying(tree.layout));
  for (const laying of layings) {
    lists.push({ items: laying.pieces, viewOf: asLaid });
    for (const slot of laying.slots) slots.push(slot);
  }
  return { lists, slots, frame };
}

// The view pieces at their places in `order`. A place whose id no piece holds stays empty.
function placed(lists, order) {
  const places = placesIn(order), drawn = new Array(order.length);
  for (const { items, viewOf } of lists) {
    for (const item of items) {
      const at = places.get(item.id);
      if (at !== undefined) drawn[at] = viewOf(item);
    }
  }
  return drawn;
}

// As placed(lists, order), from the pieces last drawn: only items that are not the same objects as there are placed
// again, so a one-piece move on a 57,600-piece quilt places one piece, not all of them. Null when the order, the
// borders' widths, the nodes, an item count or an item's id changed.
function placedAgain(last, { lists, frame }, order) {
  if (last.order !== order || last.frame !== frame || last.items.length !== lists.length) return null;
  const places = placesIn(order), drawn = last.drawn.slice();
  for (let l = 0; l < lists.length; l++) {
    const { items, viewOf } = lists[l], was = last.items[l];
    if (items === was) continue;
    if (items.length !== was.length) return null;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item === was[i]) continue;
      if (item.id !== was[i].id) return null;
      const at = places.get(item.id);
      if (at !== undefined) drawn[at] = viewOf(item);
    }
  }
  return drawn;
}

// The items and order the view last placed, and the pieces it drew. Never written once kept: the view hands its
// drawn pieces out.
let lastPlacing = null;

const isPlaced = (piece) => piece !== undefined;

// Every node's pieces in drawing order, on the quilt: the centre's inside the borders. An id in `order` that no piece
// holds draws nothing.
function viewPieces(order, nodes) {
  const drawn = (lastPlacing && placedAgain(lastPlacing, nodes, order)) || placed(nodes.lists, order);
  lastPlacing = { items: nodes.lists.map((list) => list.items), frame: nodes.frame, order, drawn };
  return drawn.includes(undefined) ? drawn.filter(isPlaced) : drawn;
}

// ---- shapes
const isLayoutShape = (shape) => typeof shape.id === 'string' && shape.id.startsWith(LAYOUT_PREFIX);

// The library each view's shapes were made from, so libraryOf hands back the same array the view was given.
const libraries = new WeakMap();
// Per library, reuse recent view arrays so a move keeps the editor's fast redraw.
const shapesByLibrary = new WeakMap();

// The library shapes among `shapes` (§7.6): the library a view was given when `shapes` is that view's, else the
// shapes that are not layout shapes, as the same array when there are none.
function libraryOf(shapes) {
  const library = libraries.get(shapes);
  if (library) return library;
  return shapes.some(isLayoutShape) ? shapes.filter((shape) => !isLayoutShape(shape)) : shapes;
}

// Distinct dimensions can round to one layout id. Use full precision for just those ids, on both the shapes
// and their pieces. Keep the cached slots and previous views unchanged when collisions appear or disappear.
function distinguishSizes(pieces, slots, collisions) {
  const replacements = new Map();
  for (const { piece, shape } of slots) {
    if (collisions.has(shape.id) && shape.id !== exactIds.get(shape)) replacements.set(piece, exactIds.get(shape));
  }
  return pieces.map((piece) => replacements.has(piece) ? { ...piece, shapeId: replacements.get(piece) } : piece);
}

// The library, then the layout shapes of the drawn slots in the order they are first drawn, each named after the
// first piece drawn of it: a plain block and a sashing strip of one size share a shape (§7.6).
function viewShapes(library, slots, order, pieces) {
  const places = placesIn(order), first = new Map(), ids = new Set(), collisions = new Set();
  for (const { piece, shape } of slots) {
    const at = places.get(piece.id);
    if (at === undefined) continue;
    const exactId = exactIds.get(shape), seen = first.get(exactId);
    if (!seen) {
      if (ids.has(shape.id)) collisions.add(shape.id);
      ids.add(shape.id);
    }
    if (!seen || at < seen.at) first.set(exactId, { at, shape, exactId });
  }
  if (!first.size) return { pieces, shapes: library };
  if (collisions.size) pieces = distinguishSizes(pieces, slots, collisions);
  const laid = [...first.values()].sort((a, b) => a.at - b.at);
  let byLaid = shapesByLibrary.get(library);
  if (!byLaid) shapesByLibrary.set(library, (byLaid = new Map()));
  const key = laid.map(({ exactId, shape }) => exactId + '|' + shape.name).join('\n');
  let shapes = byLaid.get(key);
  if (!shapes) {
    shapes = library.concat(laid.map(({ exactId, shape }) =>
      collisions.has(shape.id) && shape.id !== exactId ? { ...shape, id: exactId } : shape));
    libraries.set(shapes, library);
  }
  return { pieces, shapes: keepRecent(byLaid, key, shapes, RECENT_COMBINATIONS) };
}

// The last answer for each layout object, with the other inputs it was worked out from. Kept by layout so an undo, a
// redo or a dialog's preview in between does not cost the current tree its answer, and so it goes when the layout does.
const answers = new WeakMap();

// The view of the tree with the library: `shapes` may be the library or a view's shapes, read through libraryOf. The
// tree's piece ids are unique: layout checks and freshId keep them so. With an id held twice, which of its
// pieces is drawn would depend on the views worked out before.
function view(tree, shapes) {
  const library = libraryOf(shapes), kept = answers.get(tree.layout);
  if (kept && kept.blocks === tree.blocks && kept.order === tree.order && kept.library === library) return kept.answer;
  const nodes = nodeLists(tree);
  const pieces = viewPieces(tree.order, nodes);
  const answer = { ...viewShapes(library, nodes.slots, tree.order, pieces), ...quiltSize(tree.layout) };
  answers.set(tree.layout, { blocks: tree.blocks, order: tree.order, library, answer });
  return answer;
}

// ---------------------------------------------------------------- ids
const ownIds = (node) => (node ? Object.values(node.own).map((entry) => entry.id) : []);

// Every piece id the grid holds: its copies' ids, its cells' pieces', its plain blocks', its setting triangles' and
// its sashing's.
function gridIds(grid) {
  const ids = [];
  for (const cell of grid.cells) {
    if (cell.ids) ids.push(...Object.values(cell.ids));
    if (cell.plain) ids.push(cell.plain.id);
    if (cell.pieces) for (const piece of cell.pieces) ids.push(piece.id);
  }
  return ids.concat(ownIds(grid.triangles), ownIds(grid.sashing));
}

// IDs form one project-wide namespace across loose pieces, grid cells,
// sashing, setting triangles and borders. Cache by immutable layout identity.
const idsByLayout = new WeakMap();

function physicalIds(layout) {
  let index = idsByLayout.get(layout);
  if (!index) {
    const ids = new Set();
    let count = 0;
    function add(id) {
      ids.add(id);
      count++;
    }
    for (const piece of layout.centre.pieces) add(piece.id);
    for (const grid of layout.centre.grids) for (const id of gridIds(grid)) add(id);
    for (const border of layout.borders) for (const id of ownIds(border)) add(id);
    index = { ids, count };
    idsByLayout.set(layout, index);
  }
  return index;
}

// The key is as important as the ID. A renamed key occupies no drawn
// position even if its ID occurs exactly once in the stacking order.
function slotMapMatches(node, keys) {
  if (!geo.isPlainObject(node.own) || Object.keys(node.own).length !== keys.length) return false;
  return new Set(Object.values(node.own).map(slot => slot?.id)).size === keys.length &&
    keys.every(key => Object.hasOwn(node.own, key) && recordChecks.isOwnId(node.own[key]?.id));
}

function validGridSlots(grid, definition) {
  if (!grid.triangles && !grid.sashing) return true;
  const size = cellSizeOf(grid, definition);
  if (!size) return false;
  if (grid.triangles && !slotMapMatches(grid.triangles,
    layingApi.triangles(grid, size.w * Math.SQRT2).map(s => s.key))) return false;
  return !grid.sashing || slotMapMatches(grid.sashing,
    layingApi.sashingPlaces(grid, size.w, size.h).map(s => s.key));
}

function validSlots({ blocks, layout }) {
  const definitions = definitionMap(blocks);
  return layout.centre.grids.every(grid => validGridSlots(grid, definitions.get(grid.block)));
}

function validOrder({ layout, order }) {
  if (!Array.isArray(order)) return false;
  const { ids, count } = physicalIds(layout);
  return ids.size === count && order.length === count && new Set(order).size === count &&
    order.every(id => recordChecks.isOwnId(id) && ids.has(id));
}

// A new piece id no piece of the tree holds or lays. uid(prefix) makes ids as store.uid does; a file can hold any
// id, so the one it makes may be taken. uid must not repeat an id, or the search never ends.
function freshId(tree, uid) {
  const { ids: taken } = physicalIds(tree.layout);
  let id = uid(PIECE_ID_PREFIX);
  while (taken.has(id)) id = uid(PIECE_ID_PREFIX);
  return id;
}

// ---------------------------------------------------------------- slot fabrics (§7.5)
const PLAIN_FABRIC = 'plainFabric', CORNER_FABRIC = 'cornerFabric';
// Sashing's cornerstones are keyed k:…; its strips, and every other node's slots, take the node's `fabric`.
const CORNERSTONE_PREFIX = 'k:';

// A laid slot's fabric: its own entry's when that entry has a fabricId key, null included; else the node's field.
function slotFabric(node, field, slotKey) {
  const entry = node.own?.[slotKey];
  return entry && Object.hasOwn(entry, 'fabricId') ? entry.fabricId : node[field];
}

const withoutFabric = (entry) => {
  if (!Object.hasOwn(entry, 'fabricId')) return entry;
  const { fabricId, ...rest } = entry;
  return rest;
};

// The one fabric every slot takes; undefined when they differ or there is none.
const sharedFabric = (fabrics) => (fabrics.length && fabrics.every((f) => f === fabrics[0]) ? fabrics[0] : undefined);

// The node with its field set to the fabric every slot of that field takes, once they all take the same one, and the
// slots' own fabrics cleared: one fabric chosen for each strip in turn ends as the sashing's own. The same node when
// the slots differ or already take the field's fabric with none of their own. `field` is a grid's plainFabric (its
// plain blocks), a sashing's cornerFabric (its cornerstones), or a node's fabric (every other slot it lays).
function promoted(node, field) {
  if (field === PLAIN_FABRIC) return promotedPlain(node);
  const isCornerstoneField = field === CORNER_FABRIC;
  const keys = Object.keys(node.own).filter((key) => key.startsWith(CORNERSTONE_PREFIX) === isCornerstoneField);
  const fabric = sharedFabric(keys.map((key) => slotFabric(node, field, key)));
  if (fabric === undefined || !keys.some((key) => Object.hasOwn(node.own[key], 'fabricId'))) return node;
  const own = { ...node.own };
  for (const key of keys) own[key] = withoutFabric(own[key]);
  return { ...node, [field]: fabric, own };
}

function promotedPlain(grid) {
  const plains = grid.cells.filter((cell) => cell.plain).map((cell) => cell.plain);
  const fabric = sharedFabric(plains.map((plain) => (Object.hasOwn(plain, 'fabricId') ? plain.fabricId : grid.plainFabric)));
  if (fabric === undefined || !plains.some((plain) => Object.hasOwn(plain, 'fabricId'))) return grid;
  const cells = grid.cells.map((cell) => (cell.plain && Object.hasOwn(cell.plain, 'fabricId') ? { ...cell, plain: withoutFabric(cell.plain) } : cell));
  return { ...grid, [PLAIN_FABRIC]: fabric, cells };
}

// ---------------------------------------------------------------- unbacked counts
// How many things the open makes that the tree does not store: the ids of laid pieces (§11 step 10) and the cells
// a grid does not list (§11 step 8), worked out from counts and part totals with nothing laid (§11.1). It reads a
// tree as a file holds it, before §11's repairs, so a file is weighed before any of it is trusted: a field of the
// wrong kind counts nothing, and a count goes through Number() and reads as 1, §11's default, unless it is a whole
// number from 1. What the repairs drop is still counted, and an id two definitions hold counts the larger, so a raw
// tree never undercounts its repaired one. It may store fewer ids only by own entries whose keys name no slot, each
// as long in the file as an id it stores. A repaired tree counts exactly.
const { isPlainObject, isIdentifier, isPrototypeName } = geo;
const BORDER_STRIPS = 4;
const { ON_POINT } = blockMath;

const { listOf, recordsOf } = recordChecks;
const countOf = (value) => {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 ? n : 1;
};

// The setting triangles blocks.onPointLaying lays round `across` × `down` blocks on point.
const trianglesCount = (across, down) => 2 * (across - 1) + 2 * (down - 1) + 4;

// A slot node's own entries that store an id; a key naming a prototype is skipped, as §11 skips it.
function storedOwnIds(node) {
  const { own } = node;
  if (!isPlainObject(own)) return 0;
  return Object.keys(own).filter((key) => !isPrototypeName(key) && isPlainObject(own[key]) && isIdentifier(own[key].id)).length;
}

// The parts of a copy whose ids it stores.
function storedPartIds(ids, partIds) {
  if (!isPlainObject(ids)) return 0;
  return Object.keys(ids).filter((key) => !isPrototypeName(key) && partIds.has(key) && isIdentifier(ids[key])).length;
}

// Each definition's part count and part ids, by its id. §11 keeps the first definition of an id that passes its
// checks, which a raw tree cannot tell, so an id two definitions hold counts the larger part total and no stored ids.
function definitionsById(blocks) {
  const definitions = new Map();
  for (const definition of recordsOf(blocks)) {
    const parts = listOf(definition.parts), held = definitions.get(definition.id);
    definitions.set(definition.id, held
      ? { count: Math.max(held.count, parts.length), partIds: new Set() }
      : { count: parts.length, partIds: new Set(recordsOf(parts).map((part) => part.id)) });
  }
  return definitions;
}

// The cells a grid's counts give, in rows or on onPointLaying's lattice.
const placesCount = (across, down, arrangement) => across * down + (arrangement === ON_POINT ? (across - 1) * (down - 1) : 0);

const unbackedSlots = (slots, node) => Math.max(0, slots - storedOwnIds(node));

function unbackedInCell(cell, definition) {
  let count = 0;
  if (Object.hasOwn(cell, 'plain') && isPlainObject(cell.plain) && !isIdentifier(cell.plain.id)) count += 1;
  if (Object.hasOwn(cell, 'copy') && definition) count += definition.count - storedPartIds(cell.ids, definition.partIds);
  return count;
}

function unbackedInGrid(grid, definitions) {
  const across = countOf(grid.across), down = countOf(grid.down);
  let count = Math.max(0, placesCount(across, down, grid.arrangement) - listOf(grid.cells).length);
  for (const cell of recordsOf(grid.cells)) {
    // Before validation a damaged file may omit the reference. Budget
    // its possible expansion conservatively. The reader still refuses it.
    count += unbackedInCell(cell, definitions.get(cell.block ?? grid.block));
  }
  if (isPlainObject(grid.triangles)) count += unbackedSlots(trianglesCount(across, down), grid.triangles);
  if (isPlainObject(grid.sashing)) {
    let slots = layingApi.sashingCount(across, down, Boolean(grid.sashing.cornerstones));
    // A stored span is provisional. Check the actual slots again after
    // restoring its member, before accepting the saved strip map.
    if (grid.sashing.cornerstones === true && grid.span && across <= blockMath.MAX_BLOCKS && down <= blockMath.MAX_BLOCKS &&
        layingApi.spanFits(grid)) {
      slots -= layingApi.sashingCount(grid.span.across, grid.span.down, true);
    }
    count += unbackedSlots(slots, grid.sashing);
  }
  return count;
}

// The ids and cells the open would make without a stored backing id, counted without laying the tree.
function unbackedCount(tree) {
  const { blocks, layout } = isPlainObject(tree) ? tree : {};
  const { centre, borders } = isPlainObject(layout) ? layout : {};
  const { grids } = isPlainObject(centre) ? centre : {};
  const definitions = definitionsById(blocks);
  let count = 0;
  for (const grid of recordsOf(grids)) count += unbackedInGrid(grid, definitions);
  const layers = recordsOf(borders), sizes = layingApi.borderSizes({ centre, borders: layers });
  for (const [i, border] of layers.entries()) {
    const { width, height } = sizes[i];
    const unit = Number(border.width);
    const pattern = border.pattern && borderPattern.describe(width, height, unit, border.pattern);
    count += unbackedSlots(pattern?.ok ? pattern.count : BORDER_STRIPS, border);
  }
  return count;
}

// An edit inside a border can still give an exact fit but leave too many
// or too few units on a particular side. Check each key before committing.
function validBorders({ centre, borders }) {
  const sizes = layingApi.borderSizes({ centre, borders });
  let count = 0;
  for (const [i, b] of borders.entries()) {
    if (!Object.hasOwn(b, 'pattern')) {
      if (!slotMapMatches(b, ['left', 'right', 'top', 'bottom'])) return false;
      continue;
    }
    if (b.mitred || b.diagonalJoin || b.endWidth !== undefined || !geo.isPlainObject(b.own)) return false;
    const args = [sizes[i].width, sizes[i].height, b.width, b.pattern];
    const fit = borderPattern.describe(...args);
    if (!fit.ok || (count += fit.count) > MAX_LAID_PIECES || fit.count !== Object.keys(b.own).length) return false;
    if (!slotMapMatches(b, borderPattern.entries(...args).map(([key]) => key))) return false;
  }
  return true;
}

const FILL_SLACK = 0.01;
const fillsCentre = (centre, grid, size) =>
  centre.grids.length === 1 &&
  grid.left === 0 &&
  grid.top === 0 &&
  Math.abs(size.w - centre.width) <= FILL_SLACK &&
  Math.abs(size.h - centre.height) <= FILL_SLACK;

const layoutApi = {
  FILL_SLACK, fillsCentre,
  validBorders, validGridSlots, validSlots,
  LAYOUT_PREFIX,
  MAX_LAID_PIECES,
  MAX_GRIDS,
  MAX_BORDERS,
  // The view's name for the centre node (a view piece's origin.node), which no grid id may take.
  CENTRE,
  // What a border strip's node (a view piece's origin.node) starts with, the border's index after it: 'border:0' is the
  // innermost. borderIndexOf reads the index back.
  BORDER_NODE,
  borderIndexOf,
  emptyTree,
  centreFrame,
  quiltExtent,
  productionSize,
  quiltSize,
  view,
  libraryOf,
  placesOf,
  gridSlots,
  borderSlots,
  slotsByPiece,
  // The centre's frame: the view lays the centre inside the borders, and edits write view places back in the centre.
  bordersWidth,
  centreLimits,
  toQuilt,
  toCentre,
  independentPieces,
  piecesInCentre,
  placedGeometry,
  looseItemsInCentre,
  looseInCentre,
  gridInQuilt,
  placesInQuilt,
  placesCount,
  layoutShapeOf,
  gridIds, validOrder,
  freshId,
  slotFabric,
  promoted,
  unbackedCount,
};

export { layoutApi as layout };
