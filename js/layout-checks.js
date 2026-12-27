/* Format 3 boundary. Check references and placement before constructing a
 * live design. Optional unit relationships must agree with their patches.
 * Invalid mixed cells are refused instead of being replaced on autosave. */

import { blockMath } from './block-math.js';
import { geo } from './geometry.js';
import { laying } from './laying.js';
import { blockConstruction } from './block-construction.js';
import { layout as layoutApi } from './layout.js';
import { mixedGrids } from './mixed-grids.js';
import { recordChecks } from './record-checks.js';

const { isPlainObject, isCoordinate } = geo;

const VERSION = 3;
const INVALID_GRID = 'This quilt has an invalid block placement. Keep the original file and check its grid cells.';
const NEWER = 'This quilt was saved by a newer version of Quilt Designer: reload the page to get the newest version';
const TOO_MANY = 'This quilt has more pieces than Quilt Designer can lay out';
const DRAWN_TYPE = 'custom';
const { STRAIGHT, ON_POINT } = blockMath;
const PIECED = 'pieced';
const BLOCK_ARRANGEMENTS = [...blockMath.LAYOUTS, ON_POINT];
const INVALID_BLOCK = 'Opening this quilt would remove a block or its parts. Check the definitions and shapes.';
const INVALID_BORDER = 'Opening this quilt would remove a border. Check its width.';
const GRID_ID_PREFIX = 'grd';
// Laying rounds and settles a copy by far less than this, so a grid whose box, widened by its pieces' reach and this,
// stays in range lays every piece in range, and is not laid piece by piece.
const REACH_SLACK = 1;

const recordOf = (value) => (isPlainObject(value) ? value : {});
const { isOwnId, listOf, recordsOf } = recordChecks;
const fabricOr = (id) => (isOwnId(id) ? id : null);
// Store only known fields. Definitions and pieces use the shared record validators.
const fieldsOf = (record, known) => recordChecks.knownFieldsOf(record, known);
const GRID_FIELDS = Object.freeze(['id', 'left', 'top', 'block', 'cellWidth', 'cellHeight', 'arrangement', 'across', 'down', 'cells', 'span', 'plainFabric', 'triangles', 'sashing']);
const CELL_FIELDS = Object.freeze({ copy: Object.freeze(['copy', 'ids']), plain: Object.freeze(['plain']), pieces: Object.freeze(['pieces']) });
const TURN_FIELDS = Object.freeze(['rotation', 'flipX', 'flipY']);
const SASHING_FIELDS = Object.freeze(['width', 'fabric', 'cornerstones', 'cornerFabric', 'own']);
const TRIANGLES_FIELDS = Object.freeze(['fabric', 'own']);
const BORDER_FIELDS = Object.freeze(['width', 'endWidth', 'pattern', 'fabric', 'mitred', 'diagonalJoin', 'own']);
const SLOT_FIELDS = Object.freeze(['id', 'fabricId', 'fill']);

// ---------------------------------------------------------------- refused outright (§11.1)
// A size this build cannot draw that a newer one might: a number its choices do not list, or more corners than it
// draws. A value that is no number, or too few corners for any build, is damage, which geo.shapeParams repairs.
function isUnknownSize(param, value) {
  if (param.choices) {
    const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
    return Number.isFinite(n) && !param.choices.includes(n);
  }
  const n = Number(value);
  if (!param.integer || !Number.isFinite(n) || n <= 0) return false;
  return Math.round(n) > geo.MAX_SHAPE_COUNT;
}

// A typed shape whose type, or one of whose listed sizes, this build does not know (§7.2).
function isNewerShape(shape) {
  if (!isPlainObject(shape) || typeof shape.type !== 'string' || shape.type === DRAWN_TYPE) return false;
  if (!geo.isBuiltInType(shape.type)) return true;
  const { params } = shape;
  return isPlainObject(params) && geo.SHAPE_TYPES[shape.type].params.some((param) => Object.hasOwn(params, param.key) && isUnknownSize(param, params[param.key]));
}

// The message §11.1 refuses the file with, or null. The pieces are counted from counts and part totals: nothing is
// laid and no id is made first.
function refusalOf(raw, libraryShapes) {
  if (raw.version !== VERSION || listOf(libraryShapes).some(isNewerShape)) return NEWER;
  const { centre, borders } = recordOf(raw.layout);
  if (!isPlainObject(centre) || ![centre.grids, centre.pieces, borders, raw.blocks, raw.order].every(Array.isArray))
    return 'This quilt is missing part of its layout.';
  if (recordsOf(centre.grids).some(g => Object.hasOwn(g, 'members') ||
      (Object.hasOwn(g, 'span') && (!isPlainObject(g.span) || !laying.spanFits(g))))) return INVALID_GRID;
  if (layoutApi.unbackedCount(raw) > layoutApi.MAX_LAID_PIECES) return TOO_MANY;
  return null;
}

// ---------------------------------------------------------------- rows 1 and 2: shapes and fabrics
// Rebuild typed shapes from their sizes. Only a custom shape supplies its own outline.
function shapesToRead(libraryShapes, repairs) {
  if (!Array.isArray(libraryShapes)) return libraryShapes;
  const isLaidShape = (shape) => isPlainObject(shape) && typeof shape.id === 'string' && shape.id.startsWith(layoutApi.LAYOUT_PREFIX);
  const kept = libraryShapes.filter((shape) => !isLaidShape(shape));
  repairs.shapesRemoved += libraryShapes.length - kept.length;
  return kept.map(builtFromSizes);
}

function builtFromSizes(shape) {
  if (!isPlainObject(shape)) return shape;
  if (typeof shape.type !== 'string') return { ...shape, type: DRAWN_TYPE, params: null };
  if (shape.type === DRAWN_TYPE) return Object.hasOwn(shape, 'params') && shape.params !== null ? { ...shape, params: null } : shape;
  if (!geo.isBuiltInType(shape.type)) return shape;
  if (!isPlainObject(shape.params)) return { ...shape, points: null };
  const { type, params } = shape;
  return { ...shape, params: geo.shapeParams(type, params), points: geo.buildShape(type, params) };
}

// Only a cell can supply a block link. A loose piece or definition part cannot.
function storedPiece(piece, repairs) {
  return recordChecks.pieceAsStored(recordChecks.repairPiece(piece, repairs));
}

// The loose pieces of the centre and of the grids' cells, as the file holds them.
function loosePiecesOf(layout) {
  const centre = recordOf(recordOf(layout).centre);
  const cellPieces = recordsOf(centre.grids).flatMap((grid) => recordsOf(grid.cells).flatMap((cell) => listOf(cell.pieces)));
  return [...listOf(centre.pieces), ...cellPieces];
}

// Check all library and loose-piece IDs before repairing individual records.
function readLibrary(raw, libraryShapes, repairs) {
  const pieces = loosePiecesOf(raw.layout), shapes = shapesToRead(libraryShapes, repairs);
  if (!recordChecks.isReadableLibrary(pieces, shapes, raw.fabrics)) return null;
  const library = recordChecks.repairLibrary(pieces, shapes, raw.fabrics, repairs);
  return { shapes: library.shapes, fabrics: library.fabrics.map(recordChecks.repairFabric) };
}

// ---------------------------------------------------------------- rows 3 and 4: definitions
// Fail at the first unusable part. Reassigning its ID or dropping the part
// would change every placement and could invalidate the sewing sequence.
function readParts(definition, shapeIds, repairs) {
  const ids = new Set(), parts = [];
  for (const part of definition.parts) {
    if (!recordChecks.isReadablePiece(part) || ids.has(part.id) || !shapeIds.has(part.shapeId)) return null;
    ids.add(part.id);
    parts.push(storedPiece(part, repairs));
  }
  return parts;
}

// A definition's side, read through Number(): one that can be cut (recordChecks.isCuttable) and at most LIMITS.side, else
// null. A thinner side lays its parts on a block of no size.
function sideOf(value) {
  const side = Number(value);
  return recordChecks.isStoredCellSide(side) ? side : null;
}

function readDefinitions(given, byId, repairs) {
  if (given.length > blockMath.LIMITS.definitions) return null;
  const definitions = [];
  for (const d of given) {
    if (!isPlainObject(d) || !isOwnId(d.id) || !blockMath.isBlockName(d.name)) return null;
    const width = sideOf(d.width), height = sideOf(d.height);
    if (!width || !height || !Array.isArray(d.parts) || !d.parts.length || d.parts.length > blockMath.LIMITS.parts) return null;
    const parts = readParts(d, byId, repairs);
    if (!parts) return null;
    definitions.push({ ...fieldsOf(d, recordChecks.recordFields.definition), width, height, parts });
  }
  return definitions;
}

// ---------------------------------------------------------------- rows 5 and 6: borders and centre
function readBorders(given) {
  function isBorder(border) {
    if (!isPlainObject(border) || !recordChecks.isCuttable(Number(border.width))) return false;
    if (!Object.hasOwn(border, 'endWidth')) return true;
    const endWidth = Number(border.endWidth);
    return recordChecks.isCuttable(endWidth) && (border.mitred !== true || endWidth === Number(border.width));
  }
  if (given.length > layoutApi.MAX_BORDERS || !given.every(isBorder)) return null;
  return given
    .map((border) => ({
      width: Number(border.width),
      ...(Object.hasOwn(border, 'endWidth') && Number(border.endWidth) !== Number(border.width) ? { endWidth: Number(border.endWidth) } : {}),
      ...(Object.hasOwn(border, 'pattern') ? { pattern: fieldsOf(recordOf(border.pattern), ['style', 'direction']) } : {}),
      fabric: fabricOr(border.fabric),
      ...(border.mitred === true ? { mitred: true } : {}),
      ...(border.diagonalJoin === true ? { diagonalJoin: true } : {}),
      own: recordOf(border.own),
    }));
}

// A centre may shrink to the canvas limit only if every border still fits.
function readCentre(centre, borders, repairs) {
  if (!borders) return null;
  const room = (axis) => geo.round(recordChecks.MAX_STORED_SIDE - 2 * layoutApi.bordersWidth(borders, axis));
  if (room('x') <= 0 || room('y') <= 0) return null;
  const fallback = recordChecks.defaultQuilt();
  const sideIn = (key) => {
    const side = recordChecks.cuttableOr(centre[key], fallback[key]);
    const limit = room(key === 'height' ? 'y' : 'x');
    if (side <= limit) return side;
    repairs.sidesReduced += 1;
    return limit;
  };
  const pieces = listOf(centre.pieces).map((piece) => storedPiece(piece, repairs));
  return { centre: { width: sideIn('width'), height: sideIn('height'), pieces, grids: listOf(centre.grids) }, borders };
}

// ---------------------------------------------------------------- rows 7 to 9: grids
function gridContext(definitions, repairs) {
  const kept = new Map(definitions.map(definition => [definition.id, definition]));
  return { repairs, definitionOf: grid => kept.get(grid.block) };
}

function arrangementOf(grid, definition) {
  if (!definition) return PIECED;
  const { arrangement } = grid;
  if (!BLOCK_ARRANGEMENTS.includes(arrangement)) return STRAIGHT;
  return arrangement === ON_POINT && !blockMath.isSquareBlock(definition) ? STRAIGHT : arrangement;
}

// A sashing is kept when its width can be cut and is no wider than a quilt's longest side.
function sashingOf(sashing) {
  if (!isPlainObject(sashing)) return null;
  const width = Number(sashing.width);
  if (!recordChecks.isStoredSashingWidth(width)) return null;
  const { fabric, cornerstones, cornerFabric, own } = sashing;
  return { ...fieldsOf(sashing, SASHING_FIELDS), width, fabric: fabricOr(fabric), cornerstones: cornerstones === true, cornerFabric: fabricOr(cornerFabric), own: recordOf(own) };
}

function trianglesOf(triangles) {
  return isPlainObject(triangles) ? { ...fieldsOf(triangles, TRIANGLES_FIELDS), fabric: fabricOr(triangles.fabric), own: recordOf(triangles.own) } : null;
}

// A pieced grid's cell side, read as a definition's side is.
const cellSidesOf = (grid) => ({ cellWidth: sideOf(grid.cellWidth), cellHeight: sideOf(grid.cellHeight) });

function readGridFields(grid, definition, id) {
  const arrangement = arrangementOf(grid, definition), isOnPoint = arrangement === ON_POINT;
  const { cellWidth, cellHeight, span, ...fields } = fieldsOf(grid, GRID_FIELDS);
  const read = {
    ...fields,
    ...(definition ? {} : cellSidesOf(grid)),
    id,
    left: Number(grid.left),
    top: Number(grid.top),
    arrangement,
    across: Number(grid.across),
    down: Number(grid.down),
    plainFabric: fabricOr(grid.plainFabric),
    triangles: isOnPoint ? trianglesOf(grid.triangles) : null,
    sashing: isOnPoint ? null : sashingOf(grid.sashing),
  };
  if (span && laying.spanFits({ ...read, span })) {
    const { index, across, down } = span;
    read.span = { index, across, down };
  }
  return read;
}

function isUsableGrid(grid, definition) {
  if (!isPlainObject(grid)) return false;
  if (Object.hasOwn(grid, 'block')) return Boolean(definition);
  const { cellWidth, cellHeight } = cellSidesOf(grid);
  return Boolean(cellWidth && cellHeight);
}

// A grid ID is local. Physical patch IDs are always preserved.
function readGrids(given, context) {
  if (given.length > layoutApi.MAX_GRIDS) return { error: new Error(INVALID_GRID) };
  const taken = new Set(recordsOf(given).map((grid) => grid.id).filter(isOwnId)), used = new Set(), grids = [];
  for (const grid of given) {
    const definition = isPlainObject(grid) ? context.definitionOf(grid) : null;
    if (!isUsableGrid(grid, definition)) return { error: new Error(INVALID_BLOCK) };
    let id = grid.id;
    if (!isOwnId(id) || id === layoutApi.CENTRE || used.has(id)) {
      do id = recordChecks.uid(GRID_ID_PREFIX); while (taken.has(id) || used.has(id));
    }
    used.add(id);
    const read = readGridFields(grid, definition, id);
    if (!mixedGrids.validGridFrame(read)) return { error: new Error(INVALID_GRID) };
    if (read.arrangement !== grid.arrangement || Boolean(read.sashing) !== Boolean(grid.sashing) ||
        Boolean(read.triangles) !== Boolean(grid.triangles))
      return { error: new Error('Opening this quilt would change its grid layout, sashing or setting triangles.') };
    grids.push(read);
  }
  return { grids };
}

function cellSizeOf(grid, definition) {
  return definition ? { w: definition.width, h: definition.height } : { w: grid.cellWidth, h: grid.cellHeight };
}

// A slot's own entry, or a plain block: its own fabric an id or null (No fabric yet), else removed so its node's
// fabric shows; a print placement repaired like a loose piece's, and one that is not an object removed, as the
// fabric is, so the slot has none of its own (a print placement is an object).
function slotEntry(entry) {
  const { fabricId, fill, ...fields } = fieldsOf(entry, SLOT_FIELDS);
  const isOwnFabric = Object.hasOwn(entry, 'fabricId') && (fabricId === null || isOwnId(fabricId));
  return { ...fields, ...(isOwnFabric ? { fabricId } : {}), ...(isPlainObject(fill) ? { fill: recordChecks.repairFill(fill) } : {}) };
}

// A saved cell and a live cell carry the same kind and definition ID.
function readCell(cell, grid, context) {
  const entry = mixedGrids.cellOf(cell);
  if (!entry) return null;
  switch (entry.kind) {
    case 'empty': return { kind: 'empty' };
    case 'plain':
      return grid.arrangement !== ON_POINT && isPlainObject(entry.plain) ? { kind: 'plain', plain: slotEntry(entry.plain) } : null;
    case 'independent':
      return { kind: 'independent', pieces: entry.pieces.map((piece) => storedPiece(piece, context.repairs)) };
    case 'linked': {
      if (!grid.block || !isOwnId(cell.block) || !isPlainObject(entry.copy)) return null;
      const { rotation, flipX, flipY } = entry.copy;
      const copy = { rotation, flipX, flipY };
      if (!mixedGrids.validPose(grid.arrangement, context.definitionOf(entry), copy)) return null;
      return { kind: 'linked', block: entry.block, copy, ids: entry.ids };
    }
  }
}

function readCells(grid, definition, context) {
  const { w, h } = cellSizeOf(grid, definition);
  const given = listOf(grid.cells);
  if (given.length !== laying.cellPlaces(grid, w, h).length) return null;
  const cells = given.map(cell => readCell(cell, grid, context));
  return cells.every(Boolean) ? cells : null;
}

// The box a grid's cells, sashing and triangles lie in, from its counts and sizes.
function gridBox(grid, { w, h }) {
  return { left: grid.left, top: grid.top, ...laying.gridExtent(grid, w, h) };
}

// How far past its cell's box a piece of the grid may lie: a part's distance from its block's centre, turned any
// way, or a cell piece's distance from its cell's corner, plus REACH_SLACK.
function reachOf(grid, definition, { w, h }, context) {
  let reach = 0;
  const designs = new Set([definition]);
  for (const cell of grid.cells) if (cell.block) designs.add(context.definitionOf(cell));
  for (const block of designs) for (const part of block?.parts || [])
    reach = Math.max(reach, Math.hypot(part.x - block.width / 2, part.y - block.height / 2));
  for (const cell of grid.cells) {
    for (const piece of listOf(cell.pieces)) reach = Math.max(reach, Math.abs(piece.x), Math.abs(piece.y));
  }
  return reach + REACH_SLACK;
}

function isBoxInRange({ left, top, w, h }, reach) {
  return isCoordinate(left - reach) && isCoordinate(top - reach) && isCoordinate(left + w + reach) && isCoordinate(top + h + reach);
}

// The places of every piece the grid lays: its copies' parts, its cells' pieces, its plain blocks, triangles and
// sashing.
function laidPlaces(grid, definition, context) {
  const { w, h } = cellSizeOf(grid, definition), places = laying.cellPlaces(grid, w, h);
  const ofCell = (place) => {
    const cell = grid.cells[place.index];
    if (Object.hasOwn(cell, 'copy')) {
      const block = context.definitionOf(cell);
      const placement = laying.copyPose(place, cell);
      return block.parts.map((part) => blockMath.lay(block, part, placement));
    }
    return listOf(cell.pieces).map((piece) => ({ x: place.left + piece.x, y: place.top + piece.y }));
  };
  return [
    ...places.flatMap(ofCell),
    ...laying.plainBlocks(grid, places).map((laid) => laid.pose),
    ...laying.triangles(grid, w * Math.SQRT2).map((laid) => laid.pose),
    ...laying.sashing(grid, w, h).map((laid) => laid.pose),
  ];
}

const outOfRange = (grid, definition, context) => laidPlaces(grid, definition, context).filter((at) => !isCoordinate(at.x) || !isCoordinate(at.y)).length;

// Try the origin once for an outlying patch. Refuse a grid that still cannot fit.
function placeGrid(grid, definition, context) {
  const size = cellSizeOf(grid, definition);
  if (isBoxInRange(gridBox(grid, size), reachOf(grid, definition, size, context))) return grid;
  const outside = outOfRange(grid, definition, context);
  if (!outside) return grid;
  const moved = { ...grid, left: 0, top: 0 };
  if (outOfRange(moved, definition, context)) return null;
  context.repairs.piecesPutBack += outside;
  return moved;
}

// Clean optional print fields without replacing IDs or dropping unknown keys.
// The same slot and order checks apply to proposed edits and saved projects.
function cleanSlots(node) {
  if (!node) return node;
  const own = Object.fromEntries(Object.entries(node.own).map(([key, entry]) =>
    [key, isPlainObject(entry) ? slotEntry(entry) : {}]));
  return { ...node, own };
}

// ---------------------------------------------------------------- reading a tree
// The rows in order: { tree, shapes, fabrics }, or null for an unreadable ID.
function readRows(raw, libraryShapes, repairs) {
  const library = readLibrary(raw, libraryShapes, repairs);
  if (!library) return null;
  const { shapes, fabrics } = library;
  const byId = new Map(shapes.map(s => [s.id, s]));
  const definitions = readDefinitions(raw.blocks, byId, repairs);
  if (!definitions) return { error: new Error(INVALID_BLOCK) };
  if (new Set(definitions.map(block => block.id)).size !== definitions.length)
    return { error: new Error('Two blocks have the same definition ID.') };
  if (definitions.some(block => Object.hasOwn(block, 'construction') && !blockConstruction.valid(block, byId)))
    return { error: new Error('This quilt has a sewing unit that does not match its block parts.') };
  const layout = recordOf(raw.layout);
  const fitted = readCentre(recordOf(layout.centre), readBorders(layout.borders), repairs);
  if (!fitted) return { error: new Error(INVALID_BORDER) };
  if (!layoutApi.validBorders(fitted))
    return { error: new Error('A plain or pieced border does not fit this quilt. Check its dimensions and patch slots.') };
  const context = gridContext(definitions, repairs);
  const read = readGrids(fitted.centre.grids, context);
  if (read.error) return read;
  const grids = [];
  for (const grid of read.grids) {
    const base = context.definitionOf(grid);
    const cells = readCells(grid, base, context);
    if (!cells) return { error: new Error(INVALID_GRID) };
    const placed = placeGrid({ ...grid, cells }, base, context);
    if (!placed) return { error: new Error(INVALID_GRID) };
    grids.push({ ...placed, triangles: cleanSlots(placed.triangles), sashing: cleanSlots(placed.sashing) });
  }
  const blocks = mixedGrids.definitionsInUse(definitions, grids);
  const centre = { ...fitted.centre, grids };
  const tree = { blocks, layout: { centre, borders: fitted.borders.map(cleanSlots) }, order: raw.order };
  if (!mixedGrids.validMembers(grids, blocks) || grids.some(grid => !mixedGrids.validSpan(grid, blocks)) ||
      !layoutApi.validSlots(tree)) return { error: new Error(INVALID_GRID) };
  if (!layoutApi.validOrder(tree)) return { error: new Error('The drawing order must identify each patch exactly once.') };
  return { tree, shapes, fabrics };
}

// Shared strict pass for file, library and autosave reads.
function readTree(raw, libraryShapes, repairs) {
  const file = recordOf(raw);
  const refusal = refusalOf(file, libraryShapes);
  if (refusal) return { ok: false, error: new Error(refusal) };
  const read = readRows(file, libraryShapes, repairs);
  if (read?.error) return { ok: false, error: read.error };
  return read ? { ok: true, ...read } : { ok: false, error: new Error(recordChecks.UNREADABLE_ID) };
}

export const layoutChecks = {
  version: VERSION, readTree,
  // The fields the open keeps on each record of the tree these checks read: the ones the format names for it.
  recordFields: Object.freeze({
    grid: GRID_FIELDS,
    copyCell: CELL_FIELDS.copy,
    plainCell: CELL_FIELDS.plain,
    piecesCell: CELL_FIELDS.pieces,
    copy: TURN_FIELDS,
    sashing: SASHING_FIELDS,
    triangles: TRIANGLES_FIELDS,
    border: BORDER_FIELDS,
    slotEntry: SLOT_FIELDS,
  }),
};
