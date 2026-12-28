/* Pure record validators, repairs, starter libraries, and storage field projections.
 * Extracted from js/store.js (R17) so layoutChecks and persistence share pure logic without IndexedDB state. */

import { blockMath } from './block-math.js';
import { cutPlan } from './cut-plan.js';
import { geo } from './geometry.js';

const uid = (prefix) => prefix + '_' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
const { isIdentifier, isPrototypeName, isPlainObject } = geo;
const listOf = (value) => (Array.isArray(value) ? value : []);
const recordsOf = (value) => listOf(value).filter(isPlainObject);
const isOwnId = (id) => isIdentifier(id) && !isPrototypeName(id);
const hasPrototypeKey = (obj) => Object.hasOwn(obj, '__proto__') || Object.hasOwn(obj, 'constructor') || Object.hasOwn(obj, 'prototype');
const withoutPrototypeKeys = (obj) =>
  hasPrototypeKey(obj) ? Object.fromEntries(Object.entries(obj).filter(([key]) => !isPrototypeName(key))) : { ...obj };

const STARTER_LEVEL = 1;
const STARTER_SHAPES = [
  ['Square', 'square', { size: 3 }, 0],
  ['Rectangle', 'rectangle', { w: 6, h: 3 }, 0],
  ['Half-square triangle', 'hst', { size: 3 }, 0],
  ['Quarter-square triangle', 'qst', { size: 6 }, 0],
  ['Flying geese', 'isoTriangle', { w: 6, h: 3 }, 0],
  ['Equilateral triangle', 'equilateral', { size: 4 }, 0],
  ['60° diamond', 'angleDiamond', { side: 2, angle: 60 }, 0],
  ['45° diamond', 'angleDiamond', { side: 2, angle: 45 }, 1],
  ['30° diamond', 'angleDiamond', { side: 2, angle: 30 }, 1],
  ['Half diamond', 'halfDiamond', { side: 2 }, 1],
  ['Quarter diamond', 'quarterDiamond', { side: 2 }, 1],
  ['Hexagon', 'hexagon', { side: 2 }, 0],
  ['Half hexagon', 'halfHexagon', { side: 2 }, 1],
  ['Parallelogram', 'parallelogram', { w: 4, h: 2, slant: 2 }, 0],
  ['Quarter circle', 'quarterCircle', { r: 3 }, 0],
  ["Drunkard's path", 'drunkardsPath', { size: 3, r: 2 }, 0],
  ['Octagon', 'octagon', { side: 1.25 }, 0],
];

const starterShape = ([name, type, params]) => ({
  id: uid('shp'),
  name,
  ...geo.typedShape(type, params),
});

function defaultShapes() {
  return STARTER_SHAPES.map(starterShape);
}

function starterShapesAfter(level) {
  return STARTER_SHAPES.filter(([, , , shapeLevel]) => shapeLevel > level).map(starterShape);
}

function starterLevelOf(project) {
  const level = project.starterLevel;
  return Number.isInteger(level) && level >= 0 ? level : 0;
}

function starterShapesLacking(shapes, level) {
  const outlines = shapes.map((s) => s.points).filter(Array.isArray);
  const isHeld = (starter) => outlines.some((points) => geo.sameOutlineFromAnyCorner(points, starter.points));
  return starterShapesAfter(level).filter((starter) => !isHeld(starter));
}

const SOLIDS = [
  ['Cream', '#f3ead8'],
  ['Blush', '#e9b8b0'],
  ['Terracotta', '#c8664a'],
  ['Mustard', '#d9a441'],
  ['Sage', '#9fb393'],
  ['Teal', '#2f7f86'],
  ['Navy', '#22344f'],
  ['Charcoal', '#3a3a3c'],
];

function defaultFabrics(makePrints) {
  const solids = SOLIDS.map(([name, color]) => ({ id: uid('fab'), name, kind: 'color', color }));
  return solids.concat(makePrints ? makePrints(uid) : []);
}

function defaultQuilt() {
  return {
    width: 36,
    height: 36,
    background: '#fbfaf7',
    gridSize: 1,
    snapStep: 0.5,
    showGrid: true,
    snapGrid: true,
    snapPieces: true,
    seams: true,
    seamColor: '#2b2b2b',
    ...cutPlan.settingDefaults(),
  };
}

const CUTTING_FIELDS = cutPlan.settingFields.map((f) => f.field);
const GUIDE_STATE_FIELDS = ['bindingFabricId', 'bindingGrain', 'onHand', 'cutDone', 'sewing'];
const isGuideField = (key) => CUTTING_FIELDS.includes(key) || GUIDE_STATE_FIELDS.includes(key);
const guideFieldsOf = (quilt) => Object.fromEntries(Object.entries(quilt).filter(([k]) => isGuideField(k)));
const withoutGuideFields = (quilt) => Object.fromEntries(Object.entries(quilt).filter(([k]) => !isGuideField(k)));
const isEmptyGuideValue = (value) =>
  value === '' || value === null || value === undefined || (isPlainObject(value) && Object.keys(value).length === 0);

const UNTITLED = 'Untitled quilt';
const nameOrUntitled = (value) => (typeof value === 'string' && value.trim() !== '' ? value : UNTITLED);
const UNNAMED_SHAPE = 'Shape', UNNAMED_FABRIC = 'Fabric';
const nameOr = (value, unnamed) => (typeof value === 'string' ? value : unnamed);

const RASTER_IMAGE_MIMES = Object.freeze(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const RASTER_MIME_SET = new Set(RASTER_IMAGE_MIMES);
const RASTER_DATA_URL_HEAD = /^data:([^;,]+);base64$/i;
const BASE64_BODY = /^[A-Za-z0-9+/]+={0,2}$/;

function parsedRasterDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string') throw new TypeError('Fabric image dataUrl must be a string.');
  const comma = dataUrl.indexOf(',');
  if (comma < 0) throw new TypeError('Fabric image dataUrl has no body.');
  const match = RASTER_DATA_URL_HEAD.exec(dataUrl.slice(0, comma));
  const mime = match ? match[1].toLowerCase() : '';
  if (!RASTER_MIME_SET.has(mime)) throw new TypeError('Unsupported fabric image MIME type.');
  const body = dataUrl.slice(comma + 1);
  if (!BASE64_BODY.test(body)) throw new TypeError('Fabric image dataUrl body is not valid base64.');
  return { mime, body };
}

function normalizedDataUrl(dataUrl) {
  const { mime, body } = parsedRasterDataUrl(dataUrl);
  try {
    atob(body);
  } catch (err) {
    if (err instanceof DOMException) throw new TypeError('Fabric image dataUrl body is not valid base64.');
    throw err;
  }
  return `data:${mime};base64,${body}`;
}

function dataUrlToBlob(dataUrl) {
  const { mime, body } = parsedRasterDataUrl(dataUrl);
  const bin = atob(body);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

function quiltFieldsOf(quilt) {
  if (!isPlainObject(quilt)) return {};
  const { width, height, blocks, ...fields } = quilt;
  return fields;
}

const QUILT_TOGGLES = ['showGrid', 'snapGrid', 'snapPieces', 'seams'];
function fileQuiltOf(quilt) {
  const fields = quiltFieldsOf(quilt), used = cutPlan.settings(fields);
  for (const { field, key } of cutPlan.settingFields) if (Object.hasOwn(fields, field)) fields[field] = used[key];
  for (const toggle of QUILT_TOGGLES) if (Object.hasOwn(fields, toggle)) fields[toggle] = Boolean(fields[toggle]);
  return fields;
}

const finiteOr = (value, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};
const positiveOr = (value, fallback) => {
  const n = finiteOr(value, 0);
  return n > 0 ? n : fallback;
};
const isCuttable = (length) => Number.isFinite(length) && geo.round(length) > 0;
const cuttableOr = (value, fallback) => {
  const n = finiteOr(value, 0);
  return isCuttable(n) ? n : fallback;
};

const knownFieldsOf = (record, known) =>
  Object.fromEntries(Object.entries(record).filter(([key]) => known.includes(key)));

const isQuotedNumber = (value) => typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value));
const unquoted = (value) => (isQuotedNumber(value) ? Number(value) : value);

const PIECE_FIELDS = Object.freeze(['id', 'shapeId', 'fabricId', 'x', 'y', 'rotation', 'scale', 'flipX', 'flipY', 'fill', 'exactCut']);
const DEFINITION_FIELDS = Object.freeze(['id', 'name', 'width', 'height', 'parts', 'construction']);

const FILL_FIELDS = ['zoom', 'rotation', 'offsetX', 'offsetY'];
const isFillValue = (key, n) => Number.isFinite(n) && (key !== 'zoom' || n > 0);
function repairFill(fill) {
  const repaired = withoutPrototypeKeys(fill);
  for (const key of FILL_FIELDS) {
    const n = Number(repaired[key]);
    if (isFillValue(key, n)) repaired[key] = n;
    else delete repaired[key];
  }
  return repaired;
}

function repairPiece(piece, repairs) {
  const flip = (v) => (Number(v) < 0 ? -1 : 1);
  const x = finiteOr(piece.x, 0), y = finiteOr(piece.y, 0), scale = positiveOr(piece.scale, 1);
  const isTooBig = scale > geo.MAX_PIECE_SCALE;
  if (!geo.isCoordinate(x) || !geo.isCoordinate(y) || isTooBig) repairs.piecesPutBack += 1;
  return {
    ...piece,
    x: geo.isCoordinate(x) ? x : 0,
    y: geo.isCoordinate(y) ? y : 0,
    rotation: finiteOr(piece.rotation, 0),
    scale: isTooBig ? 1 : scale,
    flipX: flip(piece.flipX),
    flipY: flip(piece.flipY),
    ...(isPlainObject(piece.fill) ? { fill: repairFill(piece.fill) } : {}),
  };
}

const isStoredPiece = (piece) =>
  Object.hasOwn(piece, 'shapeId') &&
  Object.hasOwn(piece, 'fabricId') &&
  (!Object.hasOwn(piece, 'exactCut') || piece.exactCut === true) &&
  (!Object.hasOwn(piece, 'fill') || isPlainObject(piece.fill)) &&
  Object.keys(piece).every((key) => PIECE_FIELDS.includes(key));

function pieceAsStored(piece) {
  if (isStoredPiece(piece)) return piece;
  const stored = knownFieldsOf(piece, PIECE_FIELDS);
  for (const key of ['shapeId', 'fabricId']) if (!Object.hasOwn(stored, key)) stored[key] = null;
  if (!isPlainObject(stored.fill)) delete stored.fill;
  if (stored.exactCut !== true) delete stored.exactCut;
  return stored;
}

const HEX_COLOUR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const sixDigits = (hex) => hex.replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3');
const colourOr = (value, fallback) => (typeof value === 'string' && HEX_COLOUR.test(value) ? sixDigits(value) : fallback);
// Compare valid solid colours without changing the spelling kept in a file.
// Invalid input must not match a different swatch through a fallback colour.
const colourKey = (value) => colourOr(value, null)?.toLowerCase() ?? value;
const FALLBACK_FABRIC_COLOUR = '#bdbdbd';

const MAX_STORED_SIDE = 1000;
const isStoredStep = step => Number.isFinite(step) && step >= 1 / 64;

// A resize must leave the dimensions that the reader uses to keep a grid.
// Linked blocks and pieced cells share the same side limit.
const isStoredCellSide = (side) => isCuttable(side) && side <= blockMath.LIMITS.side;
const isStoredSashingWidth = (width) => isCuttable(width) && width <= MAX_STORED_SIDE;

// The reader parses quoted dimensions before this check. Commands already
// carry numbers, including resized widths outside the border dialog's range.
function borderSizeRefusal(border) {
  const width = border?.width;
  const endWidth = border && Object.hasOwn(border, 'endWidth') ? border.endWidth : width;
  if (!isCuttable(width) || !isCuttable(endWidth))
    return 'That would make a border too narrow to save. Choose a larger width.';
  if (border.mitred === true && width !== endWidth)
    return 'Use equal side and end widths for 45° mitred corners.';
  return null;
}

function cleanedMap(map, max, isKept, entryOf) {
  const cleaned = {};
  let kept = 0;
  for (const key of Object.keys(map)) {
    if (kept === max) break;
    if (isPrototypeName(key) || !isKept(key, map[key])) continue;
    cleaned[key] = entryOf(map[key]);
    kept += 1;
  }
  return cleaned;
}

function isOnHandEntry(entry) {
  if (!isPlainObject(entry) || !Object.hasOwn(entry, 'amount') || !Object.hasOwn(entry, 'unit')) return false;
  const { amount, unit } = entry, rules = cutPlan.onHandRules;
  return rules.units.includes(unit) && typeof amount === 'number' && amount >= 0 && amount <= rules.maxAmount &&
    (unit === 'yard' || Number.isInteger(amount));
}

const cleanedOnHand = (map) =>
  cleanedMap(map, cutPlan.onHandRules.maxFabrics, (key, entry) => isOwnId(key) && isOnHandEntry(entry), (entry) => ({
    amount: entry.amount,
    unit: entry.unit,
  }));

const cleanedCutDone = (map) => cleanedMap(map, cutPlan.tickRules.maxRows, cutPlan.isTick, (count) => count);

function cleanedSewing(sewing) {
  if (!isPlainObject(sewing)) return undefined;
  const chosen = Object.entries(cutPlan.sewingRules).filter(
    ([kind, [, ...others]]) => Object.hasOwn(sewing, kind) && others.includes(sewing[kind])
  );
  return Object.fromEntries(chosen.map(([kind]) => [kind, sewing[kind]]));
}

function putGuideField(quilt, key, value) {
  if (isEmptyGuideValue(value)) delete quilt[key];
  else quilt[key] = value;
}

const cleanedBindingGrain = (value) => (value === 'bias' ? 'bias' : undefined);

const GUIDE_STATE_REPAIRS = {
  bindingFabricId: (value) => (isOwnId(value) ? value : undefined),
  bindingGrain: (value) => cleanedBindingGrain(value),
  onHand: (value) => (isPlainObject(value) ? cleanedOnHand(value) : undefined),
  cutDone: (value) => (isPlainObject(value) ? cleanedCutDone(value) : undefined),
  sewing: (value) => cleanedSewing(value),
};

function repairQuilt(quilt, repairs) {
  const fallback = defaultQuilt();
  const repaired = { ...fallback, ...(isPlainObject(quilt) ? withoutPrototypeKeys(quilt) : {}) };
  for (const key of ['width', 'height']) {
    const side = cuttableOr(repaired[key], fallback[key]);
    if (side > MAX_STORED_SIDE) repairs.sidesReduced += 1;
    repaired[key] = Math.min(side, MAX_STORED_SIDE);
  }
  for (const key of ['gridSize', 'snapStep']) {
    const step = finiteOr(repaired[key], 0);
    repaired[key] = isStoredStep(step) ? step : fallback[key];
  }
  for (const key of CUTTING_FIELDS) repaired[key] = unquoted(repaired[key]);
  for (const key of ['background', 'seamColor']) repaired[key] = colourOr(repaired[key], fallback[key]);
  for (const [key, repair] of Object.entries(GUIDE_STATE_REPAIRS)) {
    if (Object.hasOwn(repaired, key)) putGuideField(repaired, key, repair(repaired[key]));
  }
  return repaired;
}

const DEFAULT_PICTURE_WIDTH = 6;
const FABRIC_RECORD_FIELDS = Object.freeze({
  color: Object.freeze(['id', 'name', 'kind', 'color', 'boughtAs', 'directional']),
  image: Object.freeze(['id', 'name', 'kind', 'dataUrl', 'imgW', 'imgH', 'widthIn', 'boughtAs', 'directional']),
});

// Older quilts and detached blocks can spell out the default. Unknown
// purchase units still identify distinct stock, even when counted in yards.
function withoutDefaultUnit(fabric) {
  if (fabric.boughtAs !== 'yard') return fabric;
  const { boughtAs, ...rest } = fabric;
  return rest;
}

const isFabricKind = kind => typeof kind === 'string' && Object.hasOwn(FABRIC_RECORD_FIELDS, kind);

function normalizedFabric(fields, original) {
  fields = withoutDefaultUnit(fields);
  fields.name = nameOr(fields.name, UNNAMED_FABRIC);
  if (typeof fields.boughtAs !== 'string') delete fields.boughtAs;
  if (fields.directional !== true) delete fields.directional;
  if (fields.kind === 'color') return { ...fields, color: colourOr(fields.color, FALLBACK_FABRIC_COLOUR) };
  if (!hasImageSize(fields)) throw new TypeError('Missing fabric image dimensions.');
  // A name, grain or stock change can keep an already validated picture.
  const reuse = original?.kind === 'image' && fields.dataUrl === original.dataUrl;
  const dataUrl = reuse ? original.dataUrl : normalizedDataUrl(fields.dataUrl);
  return { ...fields, dataUrl, widthIn: positiveOr(fields.widthIn, DEFAULT_PICTURE_WIDTH) };
}

// Losing a picture doesn't change how the fabric is bought or cut.
function fallbackFabric(fabric) {
  return normalizedFabric({
    ...knownFieldsOf(fabric, FABRIC_RECORD_FIELDS.color),
    kind: 'color', color: FALLBACK_FABRIC_COLOUR,
  });
}

// A damaged saved photo can open as grey. A new photo with invalid data
// must reject the edit before any changes reach the active project.
function repairFabric(fabric) {
  if (!fabric || !isFabricKind(fabric.kind)) return fabric;
  const fields = knownFieldsOf(fabric, FABRIC_RECORD_FIELDS[fabric.kind]);
  if (fabric.kind === 'image' && !isReadableImage(fields)) {
    return fallbackFabric(fields);
  }
  return normalizedFabric(fields);
}

function newFabric(fabric, id) {
  if (!isPlainObject(fabric)) throw new TypeError('Fabric must be an object.');
  const kind = fabric.kind;
  if (!isFabricKind(kind)) throw new TypeError('Unsupported fabric kind.');
  if (!isOwnId(id)) throw new TypeError('Invalid fabric identifier.');
  const { id: originalId, ...fields } = knownFieldsOf(fabric, FABRIC_RECORD_FIELDS[kind]);
  return normalizedFabric({ id, ...fields, kind });
}

// Edits use the same allowed fields and defaults as new fabrics. A blank
// optional field clears it. Invalid names and image sizes keep their value.
function editedFabric(original, changes) {
  const kind = Object.hasOwn(changes, 'kind') && changes.kind !== undefined ? changes.kind : original.kind;
  if (!isFabricKind(kind)) throw new TypeError('Unsupported fabric kind.');
  const allowed = FABRIC_RECORD_FIELDS[kind];
  const patch = knownFieldsOf(changes, allowed);
  delete patch.id;
  if (!Object.keys(patch).length) return null;
  if (typeof patch.name !== 'string') delete patch.name;
  for (const key of ['imgW', 'imgH']) if (!isSize(patch[key])) delete patch[key];
  return normalizedFabric({ ...knownFieldsOf(original, allowed), ...patch, kind }, original);
}

// A compound edit supplies the ids already used by its proposed layout.
// Validate all additions against the original library before publishing any.
function fabricsAfter({ fabrics = [], removedFabricIds = [] }, current) {
  if (!fabrics.length && !removedFabricIds.length) return current;
  const taken = new Set(current.map((f) => f.id));
  const removed = new Set(removedFabricIds);
  const kept = current.filter((f) => !removed.has(f.id));
  for (const fabric of fabrics) {
    const f = newFabric(fabric, fabric?.id);
    if (taken.has(f.id)) throw new TypeError('Fabric id must be unique.');
    taken.add(f.id);
    kept.push(f);
  }
  return kept;
}

const isIdOrNone = (id) => id === null || id === undefined || isOwnId(id);
const isReadablePiece = (p) => isPlainObject(p) && isOwnId(p.id) && isIdOrNone(p.shapeId) && isIdOrNone(p.fabricId);
const UNREADABLE_ID = 'This file holds a piece, shape or fabric that cannot be read.';

const hasStoredFill = fill => fill === undefined || (isPlainObject(fill) && !hasPrototypeKey(fill) &&
  FILL_FIELDS.every(key => !Object.hasOwn(fill, key) || isFillValue(key, fill[key])));

// Files may need scalar repairs. Edits must already carry the values
// the reader would keep, including parts of currently unplaced blocks.
function hasStoredTransform(p) {
  const flip = n => n === 1 || n === -1;
  return Number.isFinite(p.rotation) && Number.isFinite(p.scale) && p.scale > 0 &&
    flip(p.flipX) && flip(p.flipY);
}

function validParts(parts, shapeIds) {
  if (!Array.isArray(parts) || !parts.length || parts.length > blockMath.LIMITS.parts) return false;
  const ids = new Set();
  for (const p of parts) {
    if (!isReadablePiece(p) || ids.has(p.id) || !shapeIds.has(p.shapeId)) return false;
    ids.add(p.id);
  }
  return true;
}

// A definition is an identity shared by every placement. Check IDs before
// indexing the definitions, which would silently pick the last duplicate.
function definitionRefusal(blocks, shapeIds, invalid = 'Check the block name, its parts and their shapes before applying this edit.') {
  if (blocks.length > blockMath.LIMITS.definitions) return invalid;
  const ids = new Set();
  for (const block of blocks) {
    if (!isPlainObject(block) || !isOwnId(block.id) || !blockMath.isBlockName(block.name) ||
        !validParts(block.parts, shapeIds)) return invalid;
    if (ids.has(block.id)) return 'Two blocks have the same definition ID.';
    ids.add(block.id);
  }
  return null;
}

const MIN_OUTLINE_POINTS = 3;
const isPoint = (p) => Array.isArray(p) && p.length === 2 && p.every((n) => geo.isCoordinate(n));
const isOutline = (points) =>
  Array.isArray(points) &&
  points.length >= MIN_OUTLINE_POINTS &&
  points.length <= geo.MAX_OUTLINE_POINTS &&
  points.every(isPoint);

const isSize = (n) => Number.isFinite(n) && n >= 0;
function isReadableDataUrl(dataUrl) {
  try {
    dataUrlToBlob(dataUrl);
    return true;
  } catch (err) {
    if (err instanceof TypeError || err instanceof DOMException) return false;
    throw err;
  }
}
const hasImageSize = (f) => isSize(f.imgW) && isSize(f.imgH);
const isReadableImage = (f) => hasImageSize(f) && isReadableDataUrl(f.dataUrl);
const isShowable = (f) => f.kind === 'color' || (f.kind === 'image' && isReadableImage(f));

const NO_REPAIRS = Object.freeze({
  shapesRebuilt: 0,
  shapesRemoved: 0,
  picturesLost: 0,
  fabricsRemoved: 0,
  sidesReduced: 0,
  piecesPutBack: 0,
});
const wasRepaired = (repairs) => Object.values(repairs).some((count) => count > 0);

function libraryEntries(list) {
  if (list === null || list === undefined) return { entries: [], removed: 0 };
  if (!Array.isArray(list)) return { entries: [], removed: 1 };
  const entries = list.filter(isPlainObject);
  return { entries, removed: list.length - entries.length };
}

const SHAPE_FIELDS = Object.freeze(['id', 'name', 'type', 'params', 'points']);
function repairShape(shape, repairs) {
  const fields = { ...knownFieldsOf(shape, SHAPE_FIELDS), name: nameOr(shape.name, UNNAMED_SHAPE) };
  if (isOutline(fields.points)) return fields;
  if (geo.isBuiltInType(fields.type) && isPlainObject(fields.params)) {
    const typed = geo.typedShape(fields.type, fields.params);
    if (isOutline(typed.points)) {
      repairs.shapesRebuilt += 1;
      return { ...fields, ...typed };
    }
  }
  repairs.shapesRemoved += 1;
  return null;
}

function repairFabricKind(fabric, repairs) {
  if (isShowable(fabric)) return fabric;
  repairs.picturesLost += 1;
  return fallbackFabric(fabric);
}

function firstOfEachId(entries) {
  const seen = new Set();
  return entries.filter((entry) => {
    if (seen.has(entry.id)) return false;
    seen.add(entry.id);
    return true;
  });
}

function repairShapes(entries, repairs) {
  const kept = new Map();
  for (const entry of entries) {
    if (kept.has(entry.id)) {
      repairs.shapesRemoved += 1;
      continue;
    }
    const shape = repairShape(entry, repairs);
    if (shape) kept.set(entry.id, shape);
  }
  return [...kept.values()];
}

const isReadableLibrary = (pieces, shapes, fabrics) =>
  Array.isArray(pieces) &&
  pieces.every(isReadablePiece) &&
  libraryEntries(shapes).entries.every((s) => isOwnId(s.id)) &&
  libraryEntries(fabrics).entries.every((f) => isOwnId(f.id));

function repairLibrary(pieces, shapes, fabrics, repairs) {
  if (!isReadableLibrary(pieces, shapes, fabrics)) throw new Error(UNREADABLE_ID);
  const shapeList = libraryEntries(shapes);
  const fabricList = libraryEntries(fabrics);
  const uniqueFabrics = firstOfEachId(fabricList.entries);
  repairs.shapesRemoved += shapeList.removed;
  repairs.fabricsRemoved += fabricList.removed + (fabricList.entries.length - uniqueFabrics.length);
  return {
    shapes: repairShapes(shapeList.entries, repairs),
    fabrics: uniqueFabrics.map((f) => repairFabricKind(f, repairs)),
  };
}

const recordFields = Object.freeze({
  piece: PIECE_FIELDS,
  definition: DEFINITION_FIELDS,
  shape: SHAPE_FIELDS,
  colorFabric: FABRIC_RECORD_FIELDS.color,
  imageFabric: FABRIC_RECORD_FIELDS.image,
});

export const recordChecks = {
  uid,
  STARTER_LEVEL,
  defaultShapes,
  starterShapesAfter,
  starterLevelOf,
  starterShapesLacking,
  defaultFabrics,
  defaultQuilt,
  CUTTING_FIELDS,
  GUIDE_STATE_FIELDS,
  isGuideField,
  guideFieldsOf,
  withoutGuideFields,
  isEmptyGuideValue,
  putGuideField,
  cleanedBindingGrain,
  cleanedSewing,
  cleanedOnHand,
  cleanedCutDone,
  unquoted,
  quiltFieldsOf,
  fileQuiltOf,
  UNTITLED,
  nameOrUntitled,
  UNNAMED_FABRIC,
  nameOr,
  colourOr,
  colourKey,
  FALLBACK_FABRIC_COLOUR,
  DEFAULT_PICTURE_WIDTH,
  listOf,
  recordsOf,
  isOwnId,
  isSize,
  isStoredStep,
  RASTER_IMAGE_MIMES,
  isReadableDataUrl,
  normalizedDataUrl,
  dataUrlToBlob,
  MAX_STORED_SIDE,
  finiteOr,
  positiveOr,
  isCuttable,
  isStoredCellSide,
  isStoredSashingWidth,
  borderSizeRefusal,
  cuttableOr,
  knownFieldsOf,
  recordFields,
  NO_REPAIRS,
  wasRepaired,
  UNREADABLE_ID,
  isReadablePiece,
  hasStoredFill,
  hasStoredTransform,
  definitionRefusal,
  isReadableLibrary,
  pieceAsStored,
  repairPiece,
  repairFill,
  repairShape,
  withoutDefaultUnit,
  newFabric,
  editedFabric,
  fabricsAfter,
  fallbackFabric,
  repairFabric,
  repairLibrary,
  repairQuilt,
};
