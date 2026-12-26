#!/usr/bin/env node
/* Standalone converter from legacy Quilt Designer Format 1 (.quilt with top-level `pieces` and
 * `quilt.width` / `quilt.height` / optional `quilt.blocks`) to Format 2 (tree of `blocks`, `layout`, `order`).
 *
 * Kept out of the active browser runtime so app modules carry only Format 2 persistence and layout code.
 *
 * CLI usage:
 *   node scripts/upgrade-v1-quilt.mjs <input.quilt> [output.quilt]
 *   node scripts/upgrade-v1-quilt.mjs --in-place <file.quilt> [...]
 *   node scripts/upgrade-v1-quilt.mjs --stdin < old.quilt > new.quilt
 *
 * Programmatic usage:
 *   import { isV1Quilt, upgradeV1Object, upgradeV1Json, NO_V1_REPAIRS } from './scripts/upgrade-v1-quilt.mjs';
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const FORMAT = 2;
const MAX_INPUT_BYTES = 64 * 1024 * 1024;
const UNTITLED = 'Untitled quilt';
const UNNAMED_SHAPE = 'Shape';
const UNNAMED_FABRIC = 'Fabric';
const FALLBACK_FABRIC_COLOUR = '#bdbdbd';
const DEFAULT_PICTURE_WIDTH = 6;
const MAX_STORED_SIDE = 1000;
const MIN_STORED_STEP = 1 / 64;
const MIN_OUTLINE_POINTS = 3;
const MAX_OUTLINE_POINTS = 1000;
const MAX_COORDINATE = 100000;
const MAX_PIECE_SCALE = 1000;
const MIN_SHAPE_COUNT = 3;
const MAX_SHAPE_COUNT = 100;
const MAX_BLOCKS = 100;
const MAX_LAID_PIECES = 10000;
const MAX_GRIDS = 500;
const LIMITS = Object.freeze({ definitions: 500, parts: 5000, side: 1000, nameLength: 60 });
const NEAR = 0.01;
const NEAR_ANGLE = 0.01;
const NEAR_SCALE = 0.001;
const OUTLINE_TOLERANCE = 1e-3;
const LAYOUT_PREFIX = 'lay:';

const IDENTIFIER = /^[A-Za-z0-9_-]{1,64}$/;
const PROTOTYPE_NAMES = ['__proto__', 'constructor', 'prototype'];
const HEX_COLOUR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const RASTER_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const RASTER_DATA_URL_HEAD = /^data:([^;,]+);base64$/i;
const BASE64_BODY = /^[A-Za-z0-9+/]+={0,2}$/;

export const NO_V1_REPAIRS = Object.freeze({
  shapesRebuilt: 0,
  shapesRemoved: 0,
  picturesLost: 0,
  fabricsRemoved: 0,
  sidesReduced: 0,
  piecesPutBack: 0,
  blockPiecesUnlinked: 0,
  blockPiecesRemoved: 0,
  bordersRemoved: 0,
  blockGridsRemoved: 0,
  blocksRemoved: 0,
  blocksFreed: 0,
});

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isPrototypeName = (k) => PROTOTYPE_NAMES.includes(k);
const isIdentifier = (id) => typeof id === 'string' && IDENTIFIER.test(id);
const isOwnId = (id) => isIdentifier(id) && !isPrototypeName(id);
const isCoordinate = (n) => Number.isFinite(n) && Math.abs(n) <= MAX_COORDINATE;
const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const isQuotedNumber = (v) => typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v));
const unquoted = (v) => (isQuotedNumber(v) ? Number(v) : v);

const round = (v) => Math.round(v * 10000) / 10000;
const roundWithoutMinusZero = (v) => round(v) + 0;
function normAngle(deg) {
  const turn = 360 * 1000;
  const thousandths = Math.round((deg % 360e6) * 1000);
  return (((thousandths % turn) + turn) % turn) / 1000;
}

function withoutPrototypeKeys(obj) {
  const out = {};
  for (const [key, value] of Object.entries(obj)) {
    if (!isPrototypeName(key)) out[key] = value;
  }
  return out;
}

const M = {
  translate: (tx, ty) => [1, 0, 0, 1, tx, ty],
  scale: (sx, sy) => [sx, 0, 0, sy, 0, 0],
  rotate: (deg) => {
    const r = (deg * Math.PI) / 180;
    const c = Math.cos(r), s = Math.sin(r);
    return [c, s, -s, c, 0, 0];
  },
  mul: (A, B) => [
    A[0] * B[0] + A[2] * B[1],
    A[1] * B[0] + A[3] * B[1],
    A[0] * B[2] + A[2] * B[3],
    A[1] * B[2] + A[3] * B[3],
    A[0] * B[4] + A[2] * B[5] + A[4],
    A[1] * B[4] + A[3] * B[5] + A[5],
  ],
  apply: (m, [x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]],
};

function bounds(points) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of points) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

function normalize(points) {
  const b = bounds(points);
  return points.map(([x, y]) => [roundWithoutMinusZero(x - b.minX), roundWithoutMinusZero(y - b.minY)]);
}

function rotateAround([x, y], [cx, cy], deg) {
  const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  const dx = x - cx, dy = y - cy;
  return [cx + dx * c - dy * s, cy + dx * s + dy * c];
}

const regular = (n, side, startDeg) => {
  const R = side / (2 * Math.sin(Math.PI / n));
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = ((startDeg + (360 / n) * i) * Math.PI) / 180;
    pts.push([R * Math.cos(a), R * Math.sin(a)]);
  }
  return pts;
};

const arc = (cx, cy, r, fromDeg, toDeg, steps) => {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const a = ((fromDeg + ((toDeg - fromDeg) * i) / steps) * Math.PI) / 180;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return pts;
};

const SHAPE_TYPES = {
  square: { label: 'Square', params: [{ key: 'size', def: 3 }], build: ({ size }) => [[0, 0], [size, 0], [size, size], [0, size]] },
  rectangle: { label: 'Rectangle', params: [{ key: 'w', def: 6 }, { key: 'h', def: 3 }], build: ({ w, h }) => [[0, 0], [w, 0], [w, h], [0, h]] },
  hst: { label: 'Half-square triangle', params: [{ key: 'size', def: 3 }], build: ({ size }) => [[0, 0], [size, 0], [0, size]] },
  qst: { label: 'Quarter-square triangle', params: [{ key: 'size', def: 6 }], build: ({ size }) => [[0, 0], [size, 0], [size / 2, size / 2]] },
  rightTriangle: { label: 'Right triangle', params: [{ key: 'w', def: 4 }, { key: 'h', def: 3 }], build: ({ w, h }) => [[0, 0], [w, h], [0, h]] },
  isoTriangle: { label: 'Flying geese triangle', params: [{ key: 'w', def: 6 }, { key: 'h', def: 3 }], build: ({ w, h }) => [[0, h], [w / 2, 0], [w, h]] },
  equilateral: { label: 'Equilateral triangle', params: [{ key: 'size', def: 4 }], build: ({ size }) => [[0, (size * Math.sqrt(3)) / 2], [size / 2, 0], [size, (size * Math.sqrt(3)) / 2]] },
  diamond: { label: 'Diamond', params: [{ key: 'w', def: 3 }, { key: 'h', def: 5 }], build: ({ w, h }) => [[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]] },
  angleDiamond: {
    label: 'Diamond (side, angle)',
    params: [{ key: 'side', def: 2 }, { key: 'angle', def: 60, choices: [30, 45, 60] }],
    build: ({ side, angle }) => {
      const half = (angle * Math.PI) / 360, w = 2 * side * Math.sin(half), h = 2 * side * Math.cos(half);
      return [[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]];
    },
  },
  halfDiamond: { label: 'Half diamond', params: [{ key: 'side', def: 2 }], build: ({ side }) => [[0, 0], [side * Math.sqrt(3), 0], [(side * Math.sqrt(3)) / 2, side / 2]] },
  quarterDiamond: { label: 'Quarter diamond', params: [{ key: 'side', def: 2 }], build: ({ side }) => [[0, 0], [(side * Math.sqrt(3)) / 2, 0], [0, side / 2]] },
  parallelogram: { label: 'Parallelogram', params: [{ key: 'w', def: 4 }, { key: 'h', def: 2 }, { key: 'slant', def: 2 }], build: ({ w, h, slant }) => [[slant, 0], [w + slant, 0], [w, h], [0, h]] },
  trapezoid: {
    label: 'Trapezoid',
    params: [{ key: 'top', def: 3 }, { key: 'bottom', def: 6 }, { key: 'h', def: 1.5 }],
    build: ({ top, bottom, h }) => {
      const o = (bottom - top) / 2;
      return [[o, 0], [o + top, 0], [bottom, h], [0, h]];
    },
  },
  hexagon: { label: 'Hexagon', params: [{ key: 'side', def: 2 }], build: ({ side }) => regular(6, side, 0) },
  halfHexagon: {
    label: 'Half hexagon',
    params: [{ key: 'side', def: 2 }],
    build: ({ side }) => {
      const h = (side * Math.sqrt(3)) / 2;
      return [[side / 2, 0], [1.5 * side, 0], [2 * side, h], [0, h]];
    },
  },
  octagon: { label: 'Octagon', params: [{ key: 'side', def: 2 }], build: ({ side }) => regular(8, side, 22.5) },
  polygon: { label: 'Regular polygon', params: [{ key: 'sides', def: 5, integer: true }, { key: 'side', def: 2 }], build: ({ sides, side }) => regular(Math.max(3, Math.round(sides)), side, -90) },
  kite: { label: 'Kite', params: [{ key: 'w', def: 3 }, { key: 'h', def: 5 }, { key: 'cross', def: 1.5 }], build: ({ w, h, cross }) => [[w / 2, 0], [w, cross], [w / 2, h], [0, cross]] },
  star: {
    label: 'Star',
    params: [{ key: 'points', def: 5, integer: true }, { key: 'outer', def: 3 }, { key: 'inner', def: 1.3 }],
    build: ({ points, outer, inner }) => {
      const n = Math.max(3, Math.round(points));
      const pts = [];
      for (let i = 0; i < n * 2; i++) {
        const r = i % 2 ? inner : outer;
        const a = ((-90 + (180 / n) * i) * Math.PI) / 180;
        pts.push([r * Math.cos(a), r * Math.sin(a)]);
      }
      return pts;
    },
  },
  circle: { label: 'Circle', params: [{ key: 'd', def: 4 }], build: ({ d }) => arc(d / 2, d / 2, d / 2, 0, 360, 72).slice(0, -1) },
  quarterCircle: { label: 'Quarter circle', params: [{ key: 'r', def: 4 }], build: ({ r }) => [[0, 0], ...arc(0, 0, r, 0, 90, 24)] },
  drunkardsPath: {
    label: "Drunkard's path (L piece)",
    params: [{ key: 'size', def: 4 }, { key: 'r', def: 2.5 }],
    build: ({ size, r }) => {
      const rr = Math.min(r, size);
      const outer = round(rr) < round(size)
        ? [[rr, 0], [size, 0], [size, size], [0, size], [0, rr]]
        : [[size, 0], [size, size], [0, size]];
      return [...outer, ...arc(0, 0, rr, 90, 0, 24).slice(1, -1)];
    },
  },
};

const wholeCount = (v) => Math.min(MAX_SHAPE_COUNT, Math.max(MIN_SHAPE_COUNT, Math.round(v)));

function listedChoice(prm, raw) {
  const v = typeof raw === 'number' || typeof raw === 'string' ? Number(raw) : NaN;
  return prm.choices.includes(v) ? v : prm.def;
}

function shapeParams(type, params) {
  const def = hasOwn(SHAPE_TYPES, type) ? SHAPE_TYPES[type] : null;
  if (!def || !isPlainObject(params)) return null;
  const full = {};
  for (const prm of def.params) {
    const raw = hasOwn(params, prm.key) ? params[prm.key] : undefined;
    if (prm.choices) {
      full[prm.key] = listedChoice(prm, raw);
      continue;
    }
    const v = Number(raw);
    const value = Number.isFinite(v) && v > 0 ? v : prm.def;
    full[prm.key] = prm.integer ? wholeCount(value) : value;
  }
  return full;
}

function buildShape(type, params = {}) {
  const clean = shapeParams(type, params);
  return clean ? normalize(SHAPE_TYPES[type].build(clean)) : null;
}

const pieceScale = (piece) => (Number.isFinite(piece.scale) && piece.scale > 0 ? piece.scale : 1);

function shapeBounds(shape) {
  const b = bounds(shape.points);
  return { ...b, cx: b.minX + b.w / 2, cy: b.minY + b.h / 2 };
}

function pieceMatrix(piece, shape) {
  const b = shapeBounds(shape);
  const s = pieceScale(piece);
  const fx = (piece.flipX || 1) * s;
  const fy = (piece.flipY || 1) * s;
  return M.mul(
    M.translate(piece.x, piece.y),
    M.mul(M.rotate(piece.rotation || 0), M.mul(M.scale(fx, fy), M.translate(-b.cx, -b.cy)))
  );
}

const pieceWorldPoints = (piece, shape) => {
  if (!shape) return [];
  const m = pieceMatrix(piece, shape);
  return shape.points.map((pt) => M.apply(m, pt));
};

// ---------------------------------------------------------------- Settings & V1 Repairs (matching js/cut-plan.js & js/store.js)

// Keep this file runnable on its own. tests/upgrade-v1-quilt.test.mjs compares
// common field repairs with the current application on the same inputs.
const SETTING_FIELDS = [
  { field: 'seamAllowance', key: 'seam', default: 0.25, choices: [0.125, 0.25, 0.375, 0.5] },
  { field: 'fabricWidth', key: 'width', default: 40, min: 20, max: 120 },
  { field: 'wastePercent', key: 'waste', default: 10, min: 0, max: 50 },
  { field: 'backingOverage', key: 'backingExtra', default: 4, min: 0, max: 12 },
  { field: 'bindingStripWidth', key: 'bindingStrip', default: 2.5, choices: [2.25, 2.5] },
  { field: 'copies', key: 'copies', default: 1, min: 1, max: 200, whole: true },
];
const CUTTING_FIELDS = SETTING_FIELDS.map((f) => f.field);

const SEWING_RULES = Object.freeze({
  triangles: Object.freeze(['cut', 'sew', 'sewAndTrim']),
  triangleSquares: Object.freeze(['twoAtATime', 'fourAtATime', 'eightAtATime', 'oneAtATime']),
  flyingGeese: Object.freeze(['fourAtATime', 'stitchAndFlip']),
});

const ON_HAND_UNITS = Object.freeze(['yard', 'fatQuarter', 'jellyRoll', 'charm', 'layerCake']);
const QUILT_TOGGLES = ['showGrid', 'snapGrid', 'snapPieces', 'seams'];
const PIECE_FIELDS = Object.freeze(['id', 'shapeId', 'fabricId', 'x', 'y', 'rotation', 'scale', 'flipX', 'flipY', 'fill']);
const DEFINITION_FIELDS = Object.freeze(['id', 'name', 'width', 'height', 'parts']);
const SHAPE_FIELDS = Object.freeze(['id', 'name', 'type', 'params', 'points']);
const FABRIC_RECORD_FIELDS = Object.freeze({
  color: Object.freeze(['id', 'name', 'kind', 'color', 'boughtAs', 'directional']),
  image: Object.freeze(['id', 'name', 'kind', 'dataUrl', 'imgW', 'imgH', 'widthIn', 'boughtAs', 'directional']),
});

const uid = (prefix) => prefix + '_' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
const nameOrUntitled = (v) => (typeof v === 'string' && v.trim() !== '' ? v : UNTITLED);
const nameOr = (v, unnamed) => (typeof v === 'string' ? v : unnamed);
const sixDigits = (hex) => hex.replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3');
const colourOr = (v, fallback) => (typeof v === 'string' && HEX_COLOUR.test(v) ? sixDigits(v) : fallback);
const knownFieldsOf = (record, known) => Object.fromEntries(Object.entries(record).filter(([k]) => known.includes(k)));

const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const oneOf = (v, allowed, def) => (isNumber(v) && allowed.includes(v) ? v : def);

function repairedSetting(f, v) {
  if (f.choices) return oneOf(v, f.choices, f.default);
  if (!isNumber(v)) return f.default;
  return clamp(f.whole ? Math.floor(v) : v, f.min, f.max);
}

function cutPlanSettings(quilt) {
  const q = quilt || {};
  return Object.fromEntries(SETTING_FIELDS.map((f) => [f.key, repairedSetting(f, q[f.field])]));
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
    ...Object.fromEntries(SETTING_FIELDS.map((f) => [f.field, f.default])),
  };
}

const finiteOr = (value, fallback) => {
  const n = unquoted(value);
  return typeof n === 'number' && Number.isFinite(n) ? n : fallback;
};
const positiveOr = (value, fallback) => {
  const n = unquoted(value);
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : fallback;
};
const isCuttable = (length) => Number.isFinite(length) && round(length) > 0;
const cuttableOr = (value, fallback) => {
  const n = unquoted(value);
  return typeof n === 'number' && isCuttable(n) ? n : fallback;
};

const FILL_FIELDS = ['zoom', 'rotation', 'offsetX', 'offsetY'];
const isFillValue = (key, n) => Number.isFinite(n) && (key !== 'zoom' || n > 0);
function repairFill(fill) {
  if (!isPlainObject(fill)) return undefined;
  const out = withoutPrototypeKeys(fill);
  for (const key of FILL_FIELDS) {
    if (!hasOwn(out, key)) continue;
    const raw = out[key], n = typeof raw === 'boolean' || raw === null ? NaN : unquoted(raw);
    if (typeof n === 'number' && isFillValue(key, n)) out[key] = n;
    else delete out[key];
  }
  return out;
}

function repairPiece(piece, repairs) {
  const x = finiteOr(piece.x, 0), y = finiteOr(piece.y, 0);
  const scale = positiveOr(piece.scale, 1);
  const farX = !isCoordinate(x), farY = !isCoordinate(y);
  const hugeScale = scale > MAX_PIECE_SCALE;
  if (repairs && (farX || farY || hugeScale)) repairs.piecesPutBack += 1;
  const fill = repairFill(piece.fill);
  const repaired = {
    ...piece,
    shapeId: piece.shapeId ?? null,
    fabricId: piece.fabricId ?? null,
    x: farX ? 0 : x,
    y: farY ? 0 : y,
    rotation: finiteOr(piece.rotation, 0),
    scale: hugeScale ? 1 : scale,
    flipX: Number(piece.flipX) < 0 ? -1 : 1,
    flipY: Number(piece.flipY) < 0 ? -1 : 1,
  };
  if (fill === undefined) delete repaired.fill;
  else repaired.fill = fill;
  return repaired;
}

function unusedPieceId(taken) {
  let id;
  do id = uid('pc');
  while (taken.has(id));
  return id;
}

function repairPieces(list, repairs) {
  const raw = list.filter(isPlainObject);
  const taken = new Set(raw.map((p) => p.id).filter(isOwnId));
  const seen = new Set();
  return raw.map((piece) => {
    const repaired = repairPiece(piece, repairs);
    if (!seen.has(repaired.id)) {
      seen.add(repaired.id);
      return repaired;
    }
    const id = unusedPieceId(taken);
    taken.add(id);
    seen.add(id);
    return { ...repaired, id };
  });
}

function isOnHandEntry(entry) {
  if (!isPlainObject(entry) || !hasOwn(entry, 'amount') || !hasOwn(entry, 'unit')) return false;
  const { amount, unit } = entry;
  if (!ON_HAND_UNITS.includes(unit)) return false;
  if (!(typeof amount === 'number' && Number.isFinite(amount))) return false;
  if (!(amount >= 0 && amount <= 1000)) return false;
  return unit === 'yard' || Number.isInteger(amount);
}

function isTick(key, count) {
  return (
    typeof key === 'string' &&
    key.length <= 200 &&
    key.includes('|') &&
    Number.isInteger(count) &&
    count >= 1 &&
    count <= 1000000
  );
}

function cleanedMap(map, max, isKept, entryOf) {
  if (!isPlainObject(map)) return undefined;
  const out = {};
  let kept = 0;
  for (const [key, entry] of Object.entries(map)) {
    if (kept >= max) break;
    if (isPrototypeName(key) || !isKept(key, entry)) continue;
    out[key] = entryOf(entry);
    kept += 1;
  }
  return kept > 0 ? out : undefined;
}

function cleanedSewing(sewing) {
  if (!isPlainObject(sewing)) return undefined;
  const entries = Object.entries(SEWING_RULES)
    .filter(([kind, allowed]) => hasOwn(sewing, kind) && allowed.includes(sewing[kind]) && sewing[kind] !== allowed[0])
    .map(([kind]) => [kind, sewing[kind]]);
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

const isEmptyGuideValue = (value) =>
  value === '' || value === null || value === undefined || (isPlainObject(value) && Object.keys(value).length === 0);

function putGuideField(quilt, key, value) {
  if (isEmptyGuideValue(value)) delete quilt[key];
  else quilt[key] = value;
}

const GUIDE_STATE_REPAIRS = {
  bindingFabricId: (value) => (isOwnId(value) ? value : undefined),
  bindingGrain: (value) => (value === 'bias' ? 'bias' : undefined),
  onHand: (value) => (isPlainObject(value) ? cleanedMap(value, 500, (key, entry) => isOwnId(key) && isOnHandEntry(entry), ({ amount, unit }) => ({ amount, unit })) : undefined),
  cutDone: (value) => (isPlainObject(value) ? cleanedMap(value, 2000, isTick, (count) => count) : undefined),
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
    repaired[key] = step >= MIN_STORED_STEP ? step : fallback[key];
  }
  for (const key of CUTTING_FIELDS) repaired[key] = unquoted(repaired[key]);
  for (const key of ['background', 'seamColor']) repaired[key] = colourOr(repaired[key], fallback[key]);
  for (const [key, repair] of Object.entries(GUIDE_STATE_REPAIRS)) {
    if (hasOwn(repaired, key)) putGuideField(repaired, key, repair(repaired[key]));
  }
  return repaired;
}

function parsedRasterDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string') return null;
  const comma = dataUrl.indexOf(',');
  if (comma < 0) return null;
  const head = RASTER_DATA_URL_HEAD.exec(dataUrl.slice(0, comma));
  if (!head) return null;
  const mime = head[1].toLowerCase();
  if (!RASTER_MIMES.has(mime)) return null;
  const body = dataUrl.slice(comma + 1);
  if (!BASE64_BODY.test(body)) return null;
  if (body.length % 4 === 1 || (body.includes('=') && body.length % 4 !== 0)) return null;
  try {
    return atob(body).length > 0 ? { mime, b64: body } : null;
  } catch {
    return null;
  }
}

function normalizedDataUrl(dataUrl) {
  const parsed = parsedRasterDataUrl(dataUrl);
  return parsed ? `data:${parsed.mime};base64,${parsed.b64}` : dataUrl;
}

const isPoint = (p) => Array.isArray(p) && p.length === 2 && p.every(isCoordinate);
const isOutline = (points) =>
  Array.isArray(points) &&
  points.length >= MIN_OUTLINE_POINTS &&
  points.length <= MAX_OUTLINE_POINTS &&
  points.every(isPoint);
const isBuiltInType = (type) => hasOwn(SHAPE_TYPES, type);
const isSize = (n) => Number.isFinite(n) && n >= 0;
const isReadableImage = (f) => isSize(f.imgW) && isSize(f.imgH) && parsedRasterDataUrl(f.dataUrl) !== null;
const isShowable = (f) => f.kind === 'color' || (f.kind === 'image' && isReadableImage(f));

const isIdOrNone = (id) => id === null || id === undefined || isOwnId(id);
const isReadablePiece = (p) => isPlainObject(p) && isOwnId(p.id) && isIdOrNone(p.shapeId) && isIdOrNone(p.fabricId);
const UNREADABLE_ID = 'This file holds a piece, shape or fabric that cannot be read.';
const NOT_A_QUILT_FILE = 'This file is not a Quilt Designer project.';

function libraryEntries(list) {
  if (list === null || list === undefined) return { entries: [], removed: 0 };
  if (!Array.isArray(list)) return { entries: [], removed: 1 };
  const entries = list.filter(isPlainObject);
  return { entries, removed: list.length - entries.length };
}

function repairShape(shape, repairs) {
  const kept = knownFieldsOf(shape, SHAPE_FIELDS);
  const named = { ...kept, name: nameOr(kept.name, UNNAMED_SHAPE) };
  if (isOutline(named.points)) return named;
  const full = isBuiltInType(named.type) ? shapeParams(named.type, named.params) : null;
  if (!full) {
    repairs.shapesRemoved += 1;
    return null;
  }
  const points = buildShape(named.type, full);
  if (!isOutline(points)) {
    repairs.shapesRemoved += 1;
    return null;
  }
  repairs.shapesRebuilt += 1;
  return { ...named, params: full, points };
}

function repairFabricKind(fabric, repairs) {
  if (isShowable(fabric)) return fabric;
  repairs.picturesLost += 1;
  // Keep purchase and cutting settings for repairFabric to validate.
  return { ...knownFieldsOf(fabric, FABRIC_RECORD_FIELDS.color), kind: 'color', color: FALLBACK_FABRIC_COLOUR };
}

function repairFabric(fabric) {
  if (!fabric || !hasOwn(FABRIC_RECORD_FIELDS, fabric.kind)) return fabric;
  const kept = { ...knownFieldsOf(fabric, FABRIC_RECORD_FIELDS[fabric.kind]), name: nameOr(fabric.name, UNNAMED_FABRIC) };
  if (typeof kept.boughtAs !== 'string') delete kept.boughtAs;
  if (kept.directional !== true) delete kept.directional;
  if (fabric.kind === 'image') {
    return { ...kept, dataUrl: normalizedDataUrl(fabric.dataUrl), widthIn: positiveOr(fabric.widthIn, DEFAULT_PICTURE_WIDTH) };
  }
  return { ...kept, color: colourOr(fabric.color, FALLBACK_FABRIC_COLOUR) };
}

function firstOfEachId(entries) {
  const seen = new Set();
  const kept = [];
  let duplicates = 0;
  for (const entry of entries) {
    if (seen.has(entry.id)) {
      duplicates += 1;
      continue;
    }
    seen.add(entry.id);
    kept.push(entry);
  }
  return { kept, duplicates };
}

function repairShapes(entries, repairs) {
  const seen = new Set();
  const kept = [];
  for (const entry of entries) {
    if (seen.has(entry.id)) {
      repairs.shapesRemoved += 1;
      continue;
    }
    const shape = repairShape(entry, repairs);
    if (!shape) continue;
    seen.add(shape.id);
    kept.push(shape);
  }
  return kept;
}

function repairLibrary(pieces, shapes, fabrics, repairs) {
  const shapeList = libraryEntries(shapes);
  const fabricList = libraryEntries(fabrics);
  repairs.shapesRemoved += shapeList.removed;
  const keptShapes = repairShapes(shapeList.entries, repairs);
  const uniqueFabrics = firstOfEachId(fabricList.entries);
  repairs.fabricsRemoved += fabricList.removed + uniqueFabrics.duplicates;
  const keptFabrics = uniqueFabrics.kept.map((f) => repairFabricKind(f, repairs));
  return { pieces, shapes: keptShapes, fabrics: keptFabrics };
}

function isReadableLibrary(pieces, shapes, fabrics) {
  return (
    Array.isArray(pieces) &&
    pieces.every(isReadablePiece) &&
    libraryEntries(shapes).entries.every((s) => isOwnId(s.id)) &&
    libraryEntries(fabrics).entries.every((f) => isOwnId(f.id))
  );
}

// ---------------------------------------------------------------- Format 1 linked block repair (matching js/blocks.js)

const flipOf = (v) => v || 1;
const angleOf = (p) => p.rotation || 0;

function partOffset(definition, part, { rotation, flipX, flipY }) {
  const dx = (part.x - definition.width / 2) * flipOf(flipX);
  const dy = (part.y - definition.height / 2) * flipOf(flipY);
  return rotateAround([dx, dy], [0, 0], rotation);
}

function lay(definition, part, placement) {
  const flipX = flipOf(placement.flipX), flipY = flipOf(placement.flipY);
  const rotation = placement.rotation || 0;
  const [ox, oy] = partOffset(definition, part, { rotation, flipX, flipY });
  return {
    shapeId: part.shapeId,
    x: round(placement.x + ox),
    y: round(placement.y + oy),
    rotation: normAngle(flipX * flipY * angleOf(part) + rotation),
    flipX: flipOf(part.flipX) * flipX,
    flipY: flipOf(part.flipY) * flipY,
    scale: pieceScale(part),
  };
}

function placementOf(definition, part, piece) {
  const flipX = flipOf(part.flipX) * flipOf(piece.flipX);
  const flipY = flipOf(part.flipY) * flipOf(piece.flipY);
  const rotation = normAngle(angleOf(piece) - flipX * flipY * angleOf(part));
  const [ox, oy] = partOffset(definition, part, { rotation, flipX, flipY });
  return { x: piece.x - ox, y: piece.y - oy, rotation, flipX, flipY };
}

function areAnglesNear(a, b) {
  const diff = Math.abs(normAngle(a) - normAngle(b));
  return Math.min(diff, 360 - diff) <= NEAR_ANGLE;
}

const liesAs = (piece, laid) =>
  piece.shapeId === laid.shapeId &&
  Math.abs(piece.x - laid.x) <= NEAR &&
  Math.abs(piece.y - laid.y) <= NEAR &&
  areAnglesNear(angleOf(piece), laid.rotation) &&
  flipOf(piece.flipX) === laid.flipX &&
  flipOf(piece.flipY) === laid.flipY &&
  Math.abs(pieceScale(piece) - laid.scale) <= NEAR_SCALE;

function partsOfEachPiece(definition, pieces) {
  const byId = new Map(definition.parts.map((part) => [part.id, part]));
  const parts = pieces.map((piece) => piece.block && piece.block.id === definition.id && byId.get(piece.block.part));
  return parts.every(Boolean) && new Set(parts).size === definition.parts.length ? parts : null;
}

function isIntact(definition, pieces) {
  if (pieces.length !== definition.parts.length) return false;
  const parts = partsOfEachPiece(definition, pieces);
  if (!parts) return false;
  const placement = placementOf(definition, parts[0], pieces[0]);
  return pieces.every((piece, i) => liesAs(piece, lay(definition, parts[i], placement)));
}

const groupKey = (link) => link.id + '|' + link.placed;

function partFinder(definitions) {
  const byDefinition = new Map(
    definitions.map((d) => [d.id, { definition: d, index: new Map(d.parts.map((p, i) => [p.id, i])), parts: new Map(d.parts.map((p) => [p.id, p])) }])
  );
  return (piece) => {
    const link = piece.block, entry = link && byDefinition.get(link.id);
    const part = entry && entry.parts.get(link.part);
    return part ? { definition: entry.definition, index: entry.index, part } : null;
  };
}

function inPartOrder(members, index) {
  return members.slice().sort((a, b) => index.get(a.part.id) - index.get(b.part.id)).map((m) => m.piece);
}

function placedBlocks(state) {
  const definitions = state.blocks || [];
  if (!definitions.length) return new Map();
  const find = partFinder(definitions), groups = new Map();
  for (const piece of state.pieces) {
    const found = find(piece);
    if (!found) continue;
    const key = groupKey(piece.block);
    if (!groups.has(key)) groups.set(key, { definition: found.definition, index: found.index, placedId: piece.block.placed, members: [] });
    groups.get(key).members.push({ piece, part: found.part });
  }
  const out = new Map();
  for (const [key, { definition, index, placedId, members }] of groups) {
    out.set(key, { definition, placedId, pieces: inPartOrder(members, index) });
  }
  return out;
}

const isFlip = (v) => v === 1 || v === -1;
const isSide = (n) => typeof n === 'number' && n <= LIMITS.side && isCuttable(n);
const isPartScale = (n) => typeof n === 'number' && n > 0 && n <= MAX_PIECE_SCALE;
const isNameShortEnough = (name) => name.length <= 2 * LIMITS.nameLength && Array.from(name).length <= LIMITS.nameLength;
const isBlockName = (name) => typeof name === 'string' && isNameShortEnough(name) && /\S/.test(name);

const isPart = (part, partIds, shapeIds) =>
  isPlainObject(part) && isOwnId(part.id) && !partIds.has(part.id) && shapeIds.has(part.shapeId) &&
  isCoordinate(part.x) && isCoordinate(part.y) && isCoordinate(part.rotation) &&
  isFlip(part.flipX) && isFlip(part.flipY) && isPartScale(part.scale);

function arePartsUsable(parts, shapeIds) {
  if (!Array.isArray(parts) || parts.length < 1 || parts.length > LIMITS.parts) return false;
  const partIds = new Set();
  for (const part of parts) {
    if (!isPart(part, partIds, shapeIds)) return false;
    partIds.add(part.id);
  }
  return true;
}

const isDefinition = (definition, shapeIds) =>
  isPlainObject(definition) && isOwnId(definition.id) && isBlockName(definition.name) &&
  isSide(definition.width) && isSide(definition.height) && arePartsUsable(definition.parts, shapeIds);

function usableDefinitions(blocks, shapes) {
  if (!Array.isArray(blocks)) return new Map();
  const shapeIds = new Set(shapes.map((s) => s.id)), kept = new Map();
  for (const definition of blocks) {
    if (kept.size >= LIMITS.definitions) break;
    if (!isDefinition(definition, shapeIds) || kept.has(definition.id)) continue;
    const parts = definition.parts.map((part) => pieceAsStored(repairPiece(part)));
    kept.set(definition.id, { id: definition.id, name: definition.name, width: definition.width, height: definition.height, parts });
  }
  return kept;
}

const LINK_FIELDS = ['id', 'placed', 'part'];
const isLink = (link) =>
  isPlainObject(link) && Object.keys(link).length === LINK_FIELDS.length && LINK_FIELDS.every((key) => isOwnId(link[key]));

function linkedGroups(pieces, definitions, fates) {
  const groups = new Map();
  for (const piece of pieces) {
    if (!hasOwn(piece, 'block')) continue;
    if (!isLink(piece.block) || !definitions.has(piece.block.id)) {
      fates.set(piece, null);
      continue;
    }
    const key = groupKey(piece.block);
    if (!groups.has(key)) groups.set(key, { definition: definitions.get(piece.block.id), placedId: piece.block.placed, members: [] });
    groups.get(key).members.push(piece);
  }
  return groups;
}

const agrees = (a, b) =>
  a.flipX === b.flipX && a.flipY === b.flipY && areAnglesNear(a.rotation, b.rotation) &&
  Math.abs(a.x - b.x) <= 2 * NEAR && Math.abs(a.y - b.y) <= 2 * NEAR;

const ANGLE_STEPS = Math.round(360 / NEAR_ANGLE);
const ONE_STEP = [-1, 0, 1];
const NEXT_DOOR = ONE_STEP.flatMap((dx) => ONE_STEP.flatMap((dy) => ONE_STEP.map((da) => [dx, dy, da])));
const cellOf = (placement) => [Math.round(placement.x / NEAR), Math.round(placement.y / NEAR), Math.round(placement.rotation / NEAR_ANGLE) % ANGLE_STEPS];
const cellKey = ([x, y, a], { flipX, flipY }) => x + ',' + y + ',' + a + ',' + flipX + ',' + flipY;
const nearbyCellKeys = (placement) => {
  const [x, y, a] = cellOf(placement);
  return NEXT_DOOR.map(([dx, dy, da]) => cellKey([x + dx, y + dy, (a + da + ANGLE_STEPS) % ANGLE_STEPS], placement));
};

function bucketsOf(definition, members) {
  const parts = new Map(definition.parts.map((part) => [part.id, part])), buckets = [], byCell = new Map();
  for (const piece of members) {
    const part = parts.get(piece.block.part);
    if (!part || piece.shapeId !== part.shapeId || Math.abs(pieceScale(piece) - pieceScale(part)) > NEAR_SCALE) continue;
    const placement = placementOf(definition, part, piece);
    let bucket = null;
    for (const key of nearbyCellKeys(placement)) {
      const candidate = (byCell.get(key) || []).find((b) => !b.taken.has(part.id) && agrees(b.placement, placement));
      if (candidate) {
        bucket = candidate;
        break;
      }
    }
    if (!bucket) {
      const key = cellKey(cellOf(placement), placement);
      bucket = { placement, pieces: [], taken: new Set() };
      buckets.push(bucket);
      if (!byCell.has(key)) byCell.set(key, []);
      byCell.get(key).push(bucket);
    }
    bucket.pieces.push(piece);
    bucket.taken.add(part.id);
  }
  return buckets.filter((b) => b.pieces.length === definition.parts.length && isIntact(definition, b.pieces));
}

const NUMBERED_PLACED_ID = /^b([1-9]\d{0,14})$/;
function placedIdCounter(placedIds) {
  let next = 1;
  for (const id of placedIds) {
    const match = NUMBERED_PLACED_ID.exec(id);
    if (match) next = Math.max(next, Number(match[1]) + 1);
  }
  return () => {
    while (placedIds.has('b' + next)) next += 1;
    const id = 'b' + next++;
    placedIds.add(id);
    return id;
  };
}

function settlePlacedId({ definition, placedId, members }, newPlacedId, fates) {
  const intact = bucketsOf(definition, members);
  intact.forEach((bucket, index) => {
    const id = index === 0 ? placedId : newPlacedId();
    for (const piece of bucket.pieces) fates.set(piece, id);
  });
  for (const piece of members) if (!fates.has(piece)) fates.set(piece, null);
  return intact.length > 0;
}

const unlinked = ({ block, ...plain }) => plain;
const relinked = (piece, placed) => (placed === null ? unlinked(piece) : { ...piece, block: { ...piece.block, placed } });
const withoutBlocks = ({ blocks, ...rest }) => rest;

function withPlacedDefinitions(quilt, definitions, placedIds) {
  if (!placedIds.size) return withoutBlocks(quilt);
  const blocks = quilt.blocks.map((raw) => definitions.get(raw && raw.id)).filter((d) => d && placedIds.has(d.id));
  return blocks.length ? { ...quilt, blocks } : withoutBlocks(quilt);
}

function repairBlocks(quilt, pieces, shapes, repairs) {
  const definitions = usableDefinitions(quilt.blocks, shapes), fates = new Map();
  const groups = [...linkedGroups(pieces, definitions, fates).values()];
  const newPlacedId = placedIdCounter(new Set(groups.map((g) => g.placedId)));
  const placedDefinitions = new Set();
  for (const group of groups) {
    if (settlePlacedId(group, newPlacedId, fates)) placedDefinitions.add(group.definition.id);
  }
  if (!fates.size) return { quilt: withoutBlocks(quilt), pieces };
  for (const placed of fates.values()) if (placed === null) repairs.blockPiecesUnlinked += 1;
  const repaired = pieces.map((p) => (!fates.has(p) || fates.get(p) === p.block.placed ? p : relinked(p, fates.get(p))));
  return { quilt: withPlacedDefinitions(quilt, definitions, placedDefinitions), pieces: repaired };
}

// ---------------------------------------------------------------- Laying & Layout helpers (matching js/laying.js & js/layout.js)

const DRAWN = 'custom';
const STRAIGHT = 'straight', TURNED = 'turned', ALTERNATE = 'alternate', ON_POINT = 'onPoint';
const TURNED_TURNS = [[0, 90], [270, 180]];
const GRID_ID_PREFIX = 'grd_';
const TOUCHING_ON_ROWS = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
const TOUCHING_ON_POINT = [[-1, -1], [1, -1], [-1, 1], [1, 1], [-2, 0], [2, 0], [0, -2], [0, 2]];
const SLOT_PIECE_FIELDS = new Set(['id', 'shapeId', 'x', 'y', 'rotation', 'flipX', 'flipY', 'scale', 'fabricId', 'fill']);
const BUCKET_SIDE = 0.05;
const SAME_CORNER = 0.001;
const SIDE_TRIANGLE = { type: 'qst', word: 'Side setting triangle' };
const CORNER_TRIANGLE = { type: 'hst', word: 'Corner setting triangle' };
const PLAIN_WORD = 'Plain', SASHING_WORD = 'Sashing', CORNERSTONE_WORD = 'Cornerstone';
const PLAIN_FABRIC = 'plainFabric', CORNER_FABRIC = 'cornerFabric', CORNERSTONE_PREFIX = 'k:';

const pose = (x, y, rotation) => ({ x, y, rotation, flipX: 1, flipY: 1, scale: 1 });
const boxPose = ({ left, top, w, h }, rotation) => pose(round(left + w / 2), round(top + h / 2), rotation);

function laidRectangle(word, box) {
  const isUpright = box.h > box.w;
  const long = isUpright ? box.h : box.w, short = isUpright ? box.w : box.h;
  return { shape: { type: 'rectangle', params: { w: long, h: short }, word }, pose: boxPose(box, isUpright ? 90 : 0) };
}
const laidSquare = (word, box) => ({ shape: { type: 'square', params: { size: box.w }, word }, pose: boxPose(box, 0) });

function onPointLaying(box, { across, down }) {
  const d = box.w * Math.SQRT2, width = across * d, height = down * d, inset = d / 4;
  const block = (x, y) => ({ placement: { x, y, rotation: 45, flipX: 1, flipY: 1 } });
  const cells = [];
  for (let row = 0; row < down; row++) {
    for (let i = 0; i < across; i++) cells.push(block((i + 0.5) * d, (row + 0.5) * d));
    if (row + 1 < down) for (let i = 1; i < across; i++) cells.push(block(i * d, (row + 1) * d));
  }
  const side = (x, y, rotation) => ({ kind: SIDE_TRIANGLE, size: d, x, y, rotation });
  const corner = (x, y, rotation) => ({ kind: CORNER_TRIANGLE, size: d / 2, x, y, rotation });
  const along = (count, at) => Array.from({ length: count - 1 }, (_, k) => at((k + 1) * d));
  const tris = [
    ...along(across, (x) => side(x, inset, 0)),
    ...along(down, (y) => side(width - inset, y, 90)),
    ...along(across, (x) => side(x, height - inset, 180)),
    ...along(down, (y) => side(inset, y, 270)),
    corner(inset, inset, 0), corner(width - inset, inset, 90), corner(width - inset, height - inset, 180), corner(inset, height - inset, 270),
  ];
  return { width: round(width), height: round(height), cells, triangles: tris };
}

function rowPlaces(grid, cellW, cellH) {
  const gap = grid.sashing ? grid.sashing.width : 0, places = [];
  for (let row = 0; row < grid.down; row++) {
    for (let col = 0; col < grid.across; col++) {
      places.push({ index: places.length, row, col, left: grid.left + col * (cellW + gap), top: grid.top + row * (cellH + gap), w: cellW, h: cellH });
    }
  }
  return places;
}

function onPointPlaces(grid, cellW, cellH) {
  const halfStep = (cellW * Math.SQRT2) / 2;
  return onPointLaying({ w: cellW }, grid).cells.map(({ placement: { x, y } }, index) => ({
    index, row: Math.round(y / halfStep) - 1, col: Math.round(x / halfStep) - 1,
    left: grid.left + x - cellW / 2, top: grid.top + y - cellH / 2, w: cellW, h: cellH,
  }));
}

const cellPlaces = (grid, cellW, cellH) => (grid.arrangement === ON_POINT ? onPointPlaces : rowPlaces)(grid, cellW, cellH);

function plainBlocks(grid, places) {
  const isPlain = (place) => Boolean(grid.cells[place.index] && grid.cells[place.index].plain);
  return places.filter(isPlain).map(({ index, left, top, w, h }) =>
    ({ key: index, ...laidRectangle(PLAIN_WORD, { left, top, w: round(w), h: round(h) }) }));
}

const EDGES = ['top', 'right', 'bottom', 'left'];
const CORNERS = ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'];
function triangleKeys({ across, down }) {
  const sideCount = { top: across - 1, right: down - 1, bottom: across - 1, left: down - 1 };
  const sides = EDGES.flatMap((edge) => Array.from({ length: sideCount[edge] }, (_, k) => `side:${edge}:${k}`));
  return [...sides, ...CORNERS.map((corner) => `corner:${corner}`)];
}

function triangles(grid, d) {
  if (!grid.triangles) return [];
  const keys = triangleKeys(grid);
  return onPointLaying({ w: d / Math.SQRT2 }, grid).triangles.map(({ kind, size, x, y, rotation }, i) => ({
    key: keys[i],
    shape: { type: kind.type, params: { size }, word: kind.word },
    pose: pose(round(grid.left + x), round(grid.top + y), rotation),
  }));
}

const sashingStrip = (key, box) => ({ key, kind: 'strip', ...laidRectangle(SASHING_WORD, box) });
const cornerstone = (key, box) => ({ key, kind: 'cornerstone', ...laidSquare(CORNERSTONE_WORD, box) });

function sashing(grid, cellW, cellH) {
  if (!grid.sashing) return [];
  const { width, cornerstones } = grid.sashing, { across, down } = grid;
  const blockLeft = (c) => grid.left + c * (cellW + width), blockTop = (r) => grid.top + r * (cellH + width);
  const gapLeft = (c) => blockLeft(c) - width, gapTop = (r) => blockTop(r) - width;
  const fullWidth = round(across * cellW + (across - 1) * width);
  const upright = [], acrossStrips = [], corners = [];
  for (let r = 0; r < down; r++) {
    for (let c = 1; c < across; c++) upright.push(sashingStrip(`u:r${r}:c${c - 1}`, { left: gapLeft(c), top: blockTop(r), w: width, h: cellH }));
  }
  for (let r = 1; r < down; r++) {
    if (!cornerstones) acrossStrips.push(sashingStrip(`a:r${r - 1}`, { left: grid.left, top: gapTop(r), w: fullWidth, h: width }));
    else for (let c = 0; c < across; c++) acrossStrips.push(sashingStrip(`a:r${r - 1}:c${c}`, { left: blockLeft(c), top: gapTop(r), w: cellW, h: width }));
  }
  if (cornerstones) {
    for (let r = 1; r < down; r++) {
      for (let c = 1; c < across; c++) corners.push(cornerstone(`k:r${r - 1}:c${c - 1}`, { left: gapLeft(c), top: gapTop(r), w: width, h: width }));
    }
  }
  return [...upright, ...acrossStrips, ...corners];
}

function layoutShape(type, params, word = SHAPE_TYPES[type].label) {
  const sizes = SHAPE_TYPES[type].params.map((param) => params[param.key]);
  const nameSizes = type === 'square' ? [params.size, params.size] : sizes;
  return {
    id: LAYOUT_PREFIX + type + ':' + sizes.map(round).join('x'),
    name: word + ' ' + nameSizes.map((size) => +size.toFixed(3)).join('×'),
    type,
    params,
    points: buildShape(type, params),
    layout: true,
  };
}

const layoutShapesCache = new Map();
function layoutShapeOf({ type, params, word }) {
  const built = layoutShape(type, params, word), key = `${built.id}|${built.name}`;
  let shape = layoutShapesCache.get(key);
  if (!shape) {
    shape = built;
    layoutShapesCache.set(key, shape);
  }
  return shape;
}

const placesCount = (across, down, arrangement) => across * down + (arrangement === ON_POINT ? (across - 1) * (down - 1) : 0);

function slotFabric(node, field, slotKey) {
  const entry = node.own[slotKey];
  return entry && hasOwn(entry, 'fabricId') ? entry.fabricId : node[field];
}
const withoutFabric = (entry) => {
  if (!hasOwn(entry, 'fabricId')) return entry;
  const { fabricId, ...rest } = entry;
  return rest;
};
const sharedFabric = (fabrics) => (fabrics.length && fabrics.every((f) => f === fabrics[0]) ? fabrics[0] : undefined);

function promotedPlain(grid) {
  const plains = grid.cells.filter((cell) => cell.plain).map((cell) => cell.plain);
  const fabric = sharedFabric(plains.map((plain) => (hasOwn(plain, 'fabricId') ? plain.fabricId : grid.plainFabric)));
  if (fabric === undefined || !plains.some((plain) => hasOwn(plain, 'fabricId'))) return grid;
  const cells = grid.cells.map((cell) => (cell.plain && hasOwn(cell.plain, 'fabricId') ? { ...cell, plain: withoutFabric(cell.plain) } : cell));
  return { ...grid, [PLAIN_FABRIC]: fabric, cells };
}

function promoted(node, field) {
  if (field === PLAIN_FABRIC) return promotedPlain(node);
  const isCornerstoneField = field === CORNER_FABRIC;
  const keys = Object.keys(node.own).filter((key) => key.startsWith(CORNERSTONE_PREFIX) === isCornerstoneField);
  const fabric = sharedFabric(keys.map((key) => slotFabric(node, field, key)));
  if (fabric === undefined || !keys.some((key) => hasOwn(node.own[key], 'fabricId'))) return node;
  const own = { ...node.own };
  for (const key of keys) own[key] = withoutFabric(own[key]);
  return { ...node, [field]: fabric, own };
}

// ---------------------------------------------------------------- V1 -> V2 Upgrade Engine (verbatim js/v1-upgrade.js semantics)

const isPair = (point) => Array.isArray(point) && point.length === 2 && typeof point[0] === 'number' && typeof point[1] === 'number';
const isSquare = (box) => Math.abs(box.w - box.h) <= NEAR;
const isSquareBlock = (definition) => isSquare({ w: definition.width, h: definition.height });

function coveringTurns(arrangement, definition) {
  if (arrangement === ON_POINT) return isSquareBlock(definition) ? [45, 135, 225, 315] : [];
  return isSquareBlock(definition) ? [0, 90, 180, 270] : [0, 180];
}

function coveringTurn(arrangement, definition, rotation) {
  const turn = coveringTurns(arrangement, definition).find((wanted) => areAnglesNear(rotation, wanted));
  return turn === undefined ? null : turn;
}

function coveringGrid(definition, rotation) {
  for (const arrangement of [STRAIGHT, ON_POINT]) {
    const turn = coveringTurn(arrangement, definition, rotation);
    if (turn !== null) return { arrangement, rotation: turn };
  }
  return null;
}

function matchingParams(shape) {
  if (!hasOwn(SHAPE_TYPES, shape.type) || !Array.isArray(shape.points) || !shape.points.every(isPair)) return null;
  const params = shapeParams(shape.type, shape.params);
  if (!params) return null;
  const built = buildShape(shape.type, params);
  const matches =
    built.length === shape.points.length &&
    built.every(([x, y], i) => Math.abs(x - shape.points[i][0]) <= SAME_CORNER && Math.abs(y - shape.points[i][1]) <= SAME_CORNER);
  return matches ? params : null;
}

function upgradedShape(shape) {
  if (shape.type === DRAWN) return { ...shape, params: null };
  const params = matchingParams(shape);
  if (!params) return { ...shape, type: DRAWN, params: null };
  return { ...shape, params, points: buildShape(shape.type, params) };
}

const unlinkedV1Piece = (piece) => {
  const { block, ...rest } = piece;
  return rest;
};

const byRank = (a, b) => a.rank - b.rank;
const isNearMultiple = (angle, step) => {
  const off = Math.abs(angle - Math.round(angle / step) * step);
  return Math.min(off, step - off) <= NEAR_ANGLE;
};
const isNearAngle = (a, b) => isNearMultiple(a - b, 360);

function placeFinder(things) {
  const buckets = new Map(), keyOf = (i, j) => i + ',' + j, bucketOf = (v) => Math.floor(v / BUCKET_SIDE);
  for (const thing of things) {
    const key = keyOf(bucketOf(thing.x), bucketOf(thing.y)), bucket = buckets.get(key);
    if (bucket) bucket.push(thing);
    else buckets.set(key, [thing]);
  }
  return (x, y) => {
    const found = [];
    for (let i = bucketOf(x - NEAR); i <= bucketOf(x + NEAR); i++) {
      for (let j = bucketOf(y - NEAR); j <= bucketOf(y + NEAR); j++) {
        for (const thing of buckets.get(keyOf(i, j)) || []) {
          if (Math.abs(thing.x - x) <= NEAR && Math.abs(thing.y - y) <= NEAR) found.push(thing);
        }
      }
    }
    return found;
  };
}

function placedBlocksOf(quilt, pieces) {
  const holder = { blocks: Array.isArray(quilt.blocks) ? quilt.blocks : [], pieces }, blocks = [];
  for (const { definition, pieces: parts } of placedBlocks(holder).values()) {
    if (!isIntact(definition, parts)) continue;
    blocks.push({ definition, pieces: parts, rank: blocks.length, ...placementOf(definition, definition.parts[0], parts[0]) });
  }
  return blocks;
}

const printOf = (fill) => JSON.stringify(Object.entries(fill || {}).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
const looksAlike = (a, b) => (a.fabricId ?? null) === (b.fabricId ?? null) && (a.fill === b.fill || printOf(a.fill) === printOf(b.fill));

function definitionIn(definition, pieces) {
  const parts = definition.parts.map(({ fabricId, fill, ...part }, i) => {
    const piece = pieces[i];
    return { ...part, fabricId: piece.fabricId ?? null, ...(piece.fill ? { fill: piece.fill } : {}) };
  });
  return { ...definition, parts };
}

function partFabrics(blocks) {
  const firsts = new Map(), kept = [], freed = [];
  for (const block of blocks) {
    const first = firsts.get(block.definition);
    if (!first) firsts.set(block.definition, block);
    const isAlike = !first || block.pieces.every((piece, i) => looksAlike(piece, first.pieces[i]));
    (isAlike ? kept : freed).push(block);
  }
  const definitions = new Map([...firsts.values()].map((first) => [first.definition.id, definitionIn(first.definition, first.pieces)]));
  return { definitions, kept, freed };
}

const hasPrint = (fill) => isPlainObject(fill) && Object.keys(fill).length > 0;
const isAdoptable = (piece) =>
  !piece.block && Object.keys(piece).every((key) => SLOT_PIECE_FIELDS.has(key)) && (piece.fill == null || isPlainObject(piece.fill));

function loosePieces(pieces, library) {
  const candidates = pieces.filter(isAdoptable);
  return {
    find: placeFinder(candidates),
    rank: new Map(candidates.map((piece, i) => [piece, i])),
    taken: new Set(),
    library: new Map(library.map((shape) => [shape.id, shape])),
  };
}

function liesAsLaid(piece, laid, library) {
  const { pose: laidPose } = laid, shape = library.get(piece.shapeId);
  if (!shape || !Array.isArray(shape.points)) return false;
  if (piece.flipX !== laidPose.flipX || piece.flipY !== laidPose.flipY || piece.scale !== laidPose.scale || !isNearAngle(piece.rotation, laidPose.rotation)) return false;
  const drawn = pieceWorldPoints(piece, shape), laidPoints = pieceWorldPoints(laidPose, layoutShapeOf(laid.shape));
  return drawn.length === laidPoints.length && drawn.every(([x, y], i) => Math.abs(x - laidPoints[i][0]) <= NEAR && Math.abs(y - laidPoints[i][1]) <= NEAR);
}

function pieceLaidAs(loose, laid, claimed) {
  let found;
  for (const piece of loose.find(laid.pose.x, laid.pose.y)) {
    if (loose.taken.has(piece) || claimed.has(piece) || !liesAsLaid(piece, laid, loose.library)) continue;
    if (!found || loose.rank.get(piece) < loose.rank.get(found)) found = piece;
  }
  return found;
}

function piecesLaidAs(loose, laids) {
  const claimed = new Set();
  for (const laid of laids) {
    const piece = pieceLaidAs(loose, laid, claimed);
    if (!piece) return null;
    claimed.add(piece);
  }
  return [...claimed];
}

function plainLiesAt(loose, { width: w, height: h }, x, y) {
  if (!loose.find(x, y).length) return false;
  const [laid] = plainBlocks({ cells: [{ plain: {} }] }, [{ index: 0, left: x - w / 2, top: y - h / 2, w, h }]);
  return Boolean(pieceLaidAs(loose, laid, new Set()));
}

const slotEntryOf = (piece) => ({ id: piece.id, fabricId: piece.fabricId ?? null, ...(hasPrint(piece.fill) ? { fill: piece.fill } : {}) });
const ownOf = (laids, pieces) => Object.fromEntries(laids.map((laid, i) => [laid.key, slotEntryOf(pieces[i])]));
const isLattice = (...steps) => steps.every((step) => step > 2 * NEAR);

function rowsComponent(ref, gap, isFree, findBlock, loose) {
  const { definition } = ref, stepX = definition.width + gap, stepY = definition.height + gap;
  const xOf = (col) => ref.x + col * stepX, yOf = (row) => ref.y + row * stepY;
  return component(
    isLattice(stepX, stepY) ? TOUCHING_ON_ROWS : [],
    isFree,
    (col, row) => findBlock(xOf(col), yOf(row)),
    (col, row) => plainLiesAt(loose, definition, xOf(col), yOf(row))
  );
}

function pointComponent(ref, isFree, findBlock) {
  const halfStep = (ref.definition.width * Math.SQRT2) / 2;
  return component(
    isLattice(halfStep) ? TOUCHING_ON_POINT : [],
    isFree,
    (col, row) => findBlock(ref.x + col * halfStep, ref.y + row * halfStep),
    () => false
  );
}

function component(touching, isFree, blocksAt, isPlain) {
  const cells = [], held = new Set(), seen = new Set(['0,0']), queue = [[0, 0]];
  while (queue.length) {
    const [col, row] = queue.pop(), blocks = blocksAt(col, row).filter((block) => isFree(block) && !held.has(block));
    if (!blocks.length && !isPlain(col, row)) continue;
    for (const block of blocks) held.add(block);
    cells.push({ col, row, blocks: blocks.sort(byRank) });
    for (const [dc, dr] of touching) {
      const key = col + dc + ',' + (row + dr);
      if (!seen.has(key)) {
        seen.add(key);
        queue.push([col + dc, row + dr]);
      }
    }
  }
  return cells;
}

const heldCells = (cells) => cells.filter((cell) => cell.blocks.length);
const holdersOf = (cells) => heldCells(cells).map((cell) => cell.blocks[0]);

function rangeOf(numbers) {
  let least = Infinity, most = -Infinity;
  for (const number of numbers) {
    least = Math.min(least, number);
    most = Math.max(most, number);
  }
  return { least, most };
}

function groupOf(definition, family, gap, ref, cells, over) {
  for (const cell of cells) for (const block of cell.blocks.slice(1)) over.push(block);
  return { definition, family, gap, ref, cells, sashing: null, rank: rangeOf(holdersOf(cells).map((block) => block.rank)).least };
}

const loneGroup = (block) => groupOf(block.definition, block.covering.arrangement, 0, block, [{ col: 0, row: 0, blocks: [block] }], []);

function rowsFrame({ definition, gap, ref, cells }) {
  const held = heldCells(cells), cols = rangeOf(held.map((cell) => cell.col)), rows = rangeOf(held.map((cell) => cell.row));
  return {
    left: roundWithoutMinusZero(ref.x - definition.width / 2 + cols.least * (definition.width + gap)),
    top: roundWithoutMinusZero(ref.y - definition.height / 2 + rows.least * (definition.height + gap)),
    across: cols.most - cols.least + 1,
    down: rows.most - rows.least + 1,
    colMin: cols.least,
    rowMin: rows.least,
  };
}

function fitsCaps(group, frame, empties) {
  const { across, down } = frame, copies = heldCells(group.cells).length;
  return across <= MAX_BLOCKS && down <= MAX_BLOCKS && empties + placesCount(across, down, group.family) - copies <= MAX_LAID_PIECES;
}

function sashingGaps(blocks, definition) {
  const gaps = [];
  const along = (axis, across, side) => {
    const sorted = blocks.slice().sort((a, b) => a[across] - b[across]);
    let line = [];
    const close = () => {
      line.sort((a, b) => a[axis] - b[axis]);
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1], b = line[i], apart = b[axis] - a[axis], from = a.rank < b.rank ? a : b;
        for (const cellsOn of [1, 2]) {
          const gap = roundWithoutMinusZero(apart / cellsOn - side);
          if (gap > NEAR && gap <= MAX_STORED_SIDE) gaps.push({ from, gap });
        }
      }
    };
    for (const block of sorted) {
      if (line.length && block[across] - line[0][across] > NEAR) {
        close();
        line = [];
      }
      line.push(block);
    }
    close();
  };
  along('x', 'y', definition.width);
  along('y', 'x', definition.height);
  return gaps.sort((a, b) => a.from.rank - b.from.rank);
}

function sashingLaidAs(group, frame, loose) {
  const { definition, gap } = group;
  for (const cornerstones of [false, true]) {
    const laids = sashing({ ...frame, sashing: { width: gap, cornerstones } }, definition.width, definition.height);
    const pieces = piecesLaidAs(loose, laids);
    if (pieces) return { cornerstones, laids, pieces };
  }
  return null;
}

function sashedGroups(alone, definition, loose, over) {
  const free = new Set(alone), findBlock = placeFinder(alone), tried = new Set(), groups = [];
  const triedKey = (block, gap) => block.rank + '|' + gap;
  for (const { from, gap } of sashingGaps(alone, definition)) {
    if (!free.has(from) || tried.has(triedKey(from, gap))) continue;
    const cells = rowsComponent(from, gap, (block) => free.has(block), findBlock, loose);
    const holders = holdersOf(cells);
    const group = holders.length > 1 ? groupOf(definition, STRAIGHT, gap, from, cells, []) : null;
    const frame = group && rowsFrame(group);
    const sashingFound = group && fitsCaps(group, frame, 0) && sashingLaidAs(group, frame, loose);
    if (!sashingFound) {
      for (const block of holders) tried.add(triedKey(block, gap));
      continue;
    }
    for (const cell of cells) for (const block of cell.blocks) free.delete(block);
    for (const cell of cells) for (const block of cell.blocks.slice(1)) over.push(block);
    for (const piece of sashingFound.pieces) loose.taken.add(piece);
    groups.push({ ...group, sashing: sashingFound });
  }
  return { groups, alone: alone.filter((block) => free.has(block)) };
}

function rowsGroups(blocks, definition, loose, over) {
  const free = new Set(blocks), findBlock = placeFinder(blocks), groups = [], alone = [];
  for (const ref of blocks) {
    if (!free.has(ref)) continue;
    const cells = rowsComponent(ref, 0, (block) => free.has(block), findBlock, loose);
    for (const cell of cells) for (const block of cell.blocks) free.delete(block);
    const group = groupOf(definition, STRAIGHT, 0, ref, cells, over);
    if (holdersOf(cells).length > 1) groups.push(group);
    else alone.push(ref);
  }
  const sashed = sashedGroups(alone, definition, loose, over);
  return [...groups, ...sashed.groups, ...sashed.alone.map(loneGroup)];
}

function pointGroups(blocks, definition, over) {
  const free = new Set(blocks), findBlock = placeFinder(blocks), groups = [];
  for (const ref of blocks) {
    if (!free.has(ref)) continue;
    const cells = pointComponent(ref, (block) => free.has(block), findBlock);
    for (const cell of cells) for (const block of cell.blocks) free.delete(block);
    groups.push(groupOf(definition, ON_POINT, 0, ref, cells, over));
  }
  return groups;
}

function blockGroups(blocks, loose, freed) {
  const byDefinition = new Map();
  for (const block of blocks) {
    block.covering = coveringGrid(block.definition, block.rotation);
    if (!block.covering) freed.push(block);
    else if (byDefinition.has(block.definition)) byDefinition.get(block.definition).push(block);
    else byDefinition.set(block.definition, [block]);
  }
  const groups = [...byDefinition].flatMap(([definition, ofDefinition]) => {
    const onRows = ofDefinition.filter((block) => block.covering.arrangement === STRAIGHT);
    const onPoint = ofDefinition.filter((block) => block.covering.arrangement === ON_POINT);
    return [...rowsGroups(onRows, definition, loose, freed), ...pointGroups(onPoint, definition, freed)];
  });
  return groups.sort(byRank);
}

const copyCellOf = (block) => ({
  copy: { rotation: block.covering.rotation, flipX: block.flipX, flipY: block.flipY },
  ids: Object.fromEntries(block.definition.parts.map((part, i) => [part.id, block.pieces[i].id])),
});

function pointFrame({ definition, ref, cells }) {
  const colMin = rangeOf(cells.map((cell) => cell.col)).least, rowMin = rangeOf(cells.map((cell) => cell.row)).least;
  const countFor = (from, at) => (at - from) % 2 === 0 ? (at - from) / 2 + 1 : (at - from + 3) / 2;
  const frameAt = (col0) => {
    const row0 = (rowMin - col0) % 2 === 0 ? rowMin : rowMin - 1;
    const across = rangeOf(cells.map((cell) => countFor(col0, cell.col))).most;
    const down = rangeOf(cells.map((cell) => countFor(row0, cell.row))).most;
    return { col0, row0, across, down };
  };
  const [first, second] = [frameAt(colMin), frameAt(colMin - 1)];
  const { col0, row0, across, down } = second.across * second.down < first.across * first.down ? second : first;
  const halfStep = (definition.width * Math.SQRT2) / 2;
  return { left: roundWithoutMinusZero(ref.x + (col0 - 1) * halfStep), top: roundWithoutMinusZero(ref.y + (row0 - 1) * halfStep), across, down, colMin: col0, rowMin: row0 };
}

const frameOfGroup = (group) => (group.family === ON_POINT ? pointFrame : rowsFrame)(group);

function plainsLaidAs(grid, places, loose) {
  if (grid.cells.every((cell) => cell.copy)) return [];
  const probe = { cells: grid.cells.map((cell) => (cell.copy ? cell : { plain: {} })) }, claimed = new Set(), plains = [];
  for (const laid of plainBlocks(probe, places)) {
    const piece = pieceLaidAs(loose, laid, claimed);
    if (!piece) continue;
    claimed.add(piece);
    plains.push({ index: laid.key, piece });
  }
  return plains;
}

function plannedGrid(group, frame, definition, loose) {
  const isOnPoint = group.family === ON_POINT, { width: w, height: h } = definition;
  const grid = {
    id: null, left: frame.left, top: frame.top, block: definition.id, arrangement: isOnPoint ? ON_POINT : STRAIGHT,
    across: frame.across, down: frame.down, cells: [], plainFabric: null, triangles: null,
    sashing: group.sashing ? { width: group.gap, cornerstones: group.sashing.cornerstones } : null,
  };
  const places = cellPlaces(grid, w, h), indexOf = new Map(places.map((place) => [place.col + ',' + place.row, place.index]));
  grid.cells = places.map(() => ({}));
  for (const { col, row, blocks: [holder] } of group.cells) {
    if (holder) grid.cells[indexOf.get(col - frame.colMin + ',' + (row - frame.rowMin))] = copyCellOf(holder);
  }
  const plains = isOnPoint ? [] : plainsLaidAs(grid, places, loose);
  const triangleLaids = isOnPoint ? triangles({ ...grid, triangles: {} }, w * Math.SQRT2) : [];
  const tris = triangleLaids.length ? piecesLaidAs(loose, triangleLaids) : null;
  const copies = heldCells(group.cells).length;
  return { grid, plains, triangles: tris && { laids: triangleLaids, pieces: tris }, empties: places.length - copies - plains.length };
}

function arrangementOf(grid, hasPlains) {
  if (grid.arrangement === ON_POINT) return ON_POINT;
  if (hasPlains) return ALTERNATE;
  let isTurned = false;
  for (let i = 0; i < grid.cells.length; i++) {
    const { copy } = grid.cells[i];
    if (!copy) continue;
    const turn = TURNED_TURNS[Math.floor(i / grid.across) % 2][(i % grid.across) % 2];
    if (copy.flipX !== 1 || copy.flipY !== 1 || copy.rotation !== turn) return STRAIGHT;
    if (turn) isTurned = true;
  }
  return isTurned ? TURNED : STRAIGHT;
}

function madeGrid(plan, group, id, loose, laid) {
  const { grid, plains, triangles: tris } = plan;
  for (const { index, piece } of plains) grid.cells[index] = { plain: slotEntryOf(piece) };
  let made = { ...grid, id, arrangement: arrangementOf(grid, plains.length > 0) };
  if (plains.length) made = promoted(made, 'plainFabric');
  if (tris) made.triangles = promoted({ fabric: null, own: ownOf(tris.laids, tris.pieces) }, 'fabric');
  if (group.sashing) {
    const { cornerstones, laids, pieces } = group.sashing;
    const sashingNode = { width: group.gap, fabric: null, cornerstones, cornerFabric: null, own: ownOf(laids, pieces) };
    made.sashing = promoted(promoted(sashingNode, 'fabric'), 'cornerFabric');
  }
  const adopted = [...plains.map((p) => p.piece), ...(tris ? tris.pieces : []), ...(group.sashing ? group.sashing.pieces : [])];
  for (const piece of adopted) {
    loose.taken.add(piece);
    laid.add(piece);
  }
  for (const block of holdersOf(group.cells)) for (const piece of block.pieces) laid.add(piece);
  return made;
}

function madeGrids(groups, definitions, loose, freed) {
  const grids = [], laid = new Set();
  let empties = 0;
  const make = (plan, group) => grids.push(madeGrid(plan, group, GRID_ID_PREFIX + (grids.length + 1), loose, laid));
  for (const group of groups) {
    const definition = definitions.get(group.definition.id), frame = frameOfGroup(group);
    if (grids.length < MAX_GRIDS && fitsCaps(group, frame, empties)) {
      const plan = plannedGrid(group, frame, definition, loose);
      make(plan, group);
      empties += plan.empties;
      continue;
    }
    if (group.sashing) for (const piece of group.sashing.pieces) loose.taken.delete(piece);
    for (const block of holdersOf(group.cells).sort(byRank)) {
      if (grids.length === MAX_GRIDS) {
        freed.push(block);
        continue;
      }
      const lone = loneGroup(block);
      make(plannedGrid(lone, frameOfGroup(lone), definition, loose), lone);
    }
  }
  return { grids, laid };
}

function blockGrids(quilt, pieces, library) {
  const blocks = placedBlocksOf(quilt, pieces);
  if (!blocks.length) return { grids: [], definitions: [], laid: new Set(), freed: 0 };
  const { definitions, kept, freed } = partFabrics(blocks);
  const loose = loosePieces(pieces, library);
  const groups = blockGroups(kept, loose, freed);
  const { grids, laid } = madeGrids(groups, definitions, loose, freed);
  const used = new Set(grids.map((grid) => grid.block));
  const inUse = quilt.blocks.filter((definition) => used.has(definition.id)).map((definition) => definitions.get(definition.id));
  return { grids, definitions: inUse, laid, freed: freed.length };
}

function fromV1({ quilt, shapes, pieces }, repairs) {
  const { width, height, blocks, ...settings } = quilt;
  const library = shapes.map(upgradedShape);
  const { grids, definitions, laid, freed } = blockGrids(quilt, pieces, library);
  repairs.blocksFreed += freed;
  const loose = pieces.filter((piece) => !laid.has(piece)).map(unlinkedV1Piece);
  const tree = {
    blocks: definitions,
    layout: { centre: { width, height, pieces: loose, grids }, borders: [] },
    order: pieces.map((piece) => piece.id),
  };
  return { quilt: settings, shapes: library, tree };
}

function quiltFieldsOf(quilt) {
  if (!isPlainObject(quilt)) return {};
  const { width, height, blocks, ...fields } = withoutPrototypeKeys(quilt);
  return fields;
}

function fileQuiltOf(quilt) {
  const fields = quiltFieldsOf(quilt), used = cutPlanSettings(fields);
  for (const { field, key } of SETTING_FIELDS) if (hasOwn(fields, field)) fields[field] = used[key];
  for (const toggle of QUILT_TOGGLES) if (hasOwn(fields, toggle)) fields[toggle] = Boolean(fields[toggle]);
  return fields;
}

const isStoredPiece = (piece) =>
  Object.keys(piece).every((key) => PIECE_FIELDS.includes(key)) && piece.shapeId !== undefined && piece.fabricId !== undefined;

function pieceAsStored(piece) {
  if (isStoredPiece(piece)) return piece;
  const out = { ...knownFieldsOf(piece, PIECE_FIELDS), shapeId: piece.shapeId ?? null, fabricId: piece.fabricId ?? null };
  if (piece.fill === undefined) delete out.fill;
  return out;
}

function treeAsStored(tree) {
  const { centre } = tree.layout;
  const definitionAsStored = (definition) => ({ ...knownFieldsOf(definition, DEFINITION_FIELDS), parts: definition.parts.map(pieceAsStored) });
  return {
    ...tree,
    blocks: tree.blocks.map(definitionAsStored),
    layout: { ...tree.layout, centre: { ...centre, pieces: centre.pieces.map(pieceAsStored) } },
  };
}

const withoutPoints = ({ points, ...shape }) => shape;
const storedShapes = (shapes) => shapes.map((shape) => (shape.type === 'custom' ? shape : withoutPoints(shape)));

export function isV1Quilt(data) {
  if (!isPlainObject(data) || data.app !== 'quilt-designer') return false;
  const v = Number(data.version);
  return !(v >= FORMAT) && Array.isArray(data.pieces);
}

export function upgradeV1Object(data, { allowV2 = false } = {}) {
  if (!isPlainObject(data) || data.app !== 'quilt-designer') {
    throw new Error(NOT_A_QUILT_FILE);
  }
  const version = Number(data.version);
  if (version > FORMAT) {
    throw new Error(`Unsupported future project format ${data.version}; upgrade-v1-quilt only supports format 1.`);
  }
  if (version === FORMAT) {
    if (allowV2) return { file: structuredClone(data), repairs: { ...NO_V1_REPAIRS }, alreadyV2: true };
    throw new Error(`Project is already format ${data.version}; upgrade-v1-quilt only converts format 1 files.`);
  }
  if (!Array.isArray(data.pieces)) {
    throw new Error(NOT_A_QUILT_FILE);
  }
  if (!isReadableLibrary(data.pieces, data.shapes, data.fabrics)) {
    throw new Error(UNREADABLE_ID);
  }
  const repairs = { ...NO_V1_REPAIRS };
  const storedPieces = repairPieces(data.pieces, repairs);
  const library = repairLibrary(storedPieces, data.shapes, data.fabrics, repairs);
  const { quilt, pieces } = repairBlocks(repairQuilt(data.quilt, repairs), storedPieces, library.shapes, repairs);
  const upgraded = fromV1({ quilt, shapes: library.shapes, pieces }, repairs);
  const cleanTree = treeAsStored(upgraded.tree);
  const file = {
    app: 'quilt-designer',
    version: FORMAT,
    name: nameOrUntitled(data.name),
    quilt: fileQuiltOf(upgraded.quilt),
    locked: Boolean(data.locked),
    shapes: storedShapes(upgraded.shapes),
    fabrics: library.fabrics.map(repairFabric),
    blocks: cleanTree.blocks,
    layout: cleanTree.layout,
    order: cleanTree.order,
  };
  return { file, repairs, alreadyV2: false };
}

export function upgradeV1Json(text, options = {}) {
  const data = JSON.parse(text);
  const { file, repairs, alreadyV2 } = upgradeV1Object(data, options);
  return { json: JSON.stringify(file, null, 1) + '\n', file, repairs, alreadyV2 };
}

function usage() {
  return [
    'Usage:',
    '  node scripts/upgrade-v1-quilt.mjs <input.quilt> [output.quilt]',
    '  node scripts/upgrade-v1-quilt.mjs --in-place <file.quilt> [...]',
    '  node scripts/upgrade-v1-quilt.mjs --stdin',
  ].join('\n');
}

function parseCliArgs(argv) {
  let help = false;
  let inPlace = false;
  let stdin = false;
  let endOfFlags = false;
  const positional = [];

  for (const arg of argv) {
    if (!endOfFlags) {
      if (arg === '--') {
        endOfFlags = true;
        continue;
      }
      if (arg === '--help' || arg === '-h') {
        help = true;
        continue;
      }
      if (arg === '--in-place' || arg === '-i') {
        inPlace = true;
        continue;
      }
      if (arg === '--stdin') {
        stdin = true;
        continue;
      }
      if (arg.startsWith('-')) {
        return { error: `Unknown option: ${arg}` };
      }
    }
    positional.push(arg);
  }
  return { help, inPlace, stdin, positional };
}

function readFdBounded(fd, maxBytes, label) {
  const chunks = [];
  let total = 0;
  const buf = Buffer.allocUnsafe(65536);
  while (true) {
    let bytesRead;
    try {
      bytesRead = fs.readSync(fd, buf, 0, buf.length, null);
    } catch (err) {
      if (err && err.code === 'EINTR') continue;
      throw err;
    }
    if (bytesRead === 0) break;
    total += bytesRead;
    if (total > maxBytes) {
      throw new Error(`Input exceeds maximum size of ${maxBytes} bytes: ${label}`);
    }
    chunks.push(Buffer.from(buf.subarray(0, bytesRead)));
  }
  return Buffer.concat(chunks, total).toString('utf8');
}

function readRegularFile(filePath, maxBytes = MAX_INPUT_BYTES) {
  const stat = fs.lstatSync(filePath);
  if (stat.isSymbolicLink()) {
    throw new Error(`Refusing symbolic link: ${filePath}`);
  }
  if (!stat.isFile()) {
    throw new Error(`Not a regular file: ${filePath}`);
  }
  if (stat.size > maxBytes) {
    throw new Error(`File exceeds maximum size of ${maxBytes} bytes: ${filePath}`);
  }
  const openFlags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0);
  const fd = fs.openSync(filePath, openFlags);
  try {
    const fstat = fs.fstatSync(fd);
    if (!fstat.isFile()) {
      throw new Error(`Not a regular file: ${filePath}`);
    }
    if (fstat.size > maxBytes) {
      throw new Error(`File exceeds maximum size of ${maxBytes} bytes: ${filePath}`);
    }
    const text = readFdBounded(fd, maxBytes, filePath);
    return { text, mode: fstat.mode & 0o777 };
  } finally {
    fs.closeSync(fd);
  }
}

function checkOutputTarget(targetPath) {
  let stat;
  try {
    stat = fs.lstatSync(targetPath);
  } catch (err) {
    if (err && err.code === 'ENOENT') return { exists: false, mode: 0o666 };
    throw err;
  }
  if (stat.isSymbolicLink()) {
    throw new Error(`Refusing to overwrite symbolic link: ${targetPath}`);
  }
  if (!stat.isFile()) {
    throw new Error(`Output path is not a regular file: ${targetPath}`);
  }
  return { exists: true, mode: stat.mode & 0o777 };
}

function writeFileAtomic(targetPath, content, mode = 0o666) {
  const dir = path.dirname(targetPath);
  const base = path.basename(targetPath);
  let tmpPath = null;
  let fd = null;
  for (let attempt = 0; attempt < 8; attempt++) {
    const suffix = crypto.randomBytes(6).toString('hex');
    const candidate = path.join(dir, `.${base}.${process.pid}.${suffix}.tmp`);
    try {
      fd = fs.openSync(candidate, 'wx', mode);
      tmpPath = candidate;
      break;
    } catch (err) {
      if (err && err.code === 'EEXIST') continue;
      throw err;
    }
  }
  if (fd === null || tmpPath === null) {
    throw new Error(`Could not create temporary file for ${targetPath}`);
  }
  try {
    fs.writeFileSync(fd, content, 'utf8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    checkOutputTarget(targetPath);
    fs.renameSync(tmpPath, targetPath);
    tmpPath = null;
  } finally {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch {}
    }
    if (tmpPath !== null) {
      try { fs.unlinkSync(tmpPath); } catch {}
    }
  }
}

function runCli(argv) {
  const parsed = parseCliArgs(argv);
  if (parsed.error) {
    process.stderr.write(`upgrade-v1-quilt: ${parsed.error}\n` + usage() + '\n');
    return 1;
  }
  if (parsed.help) {
    process.stdout.write(usage() + '\n');
    return 0;
  }
  if (parsed.stdin) {
    if (parsed.inPlace || parsed.positional.length > 0) {
      process.stderr.write('upgrade-v1-quilt: --stdin cannot be combined with --in-place or file arguments.\n' + usage() + '\n');
      return 1;
    }
    const raw = readFdBounded(0, MAX_INPUT_BYTES, 'stdin');
    const { json } = upgradeV1Json(raw, { allowV2: true });
    process.stdout.write(json);
    return 0;
  }
  if (parsed.inPlace) {
    if (!parsed.positional.length) {
      process.stderr.write('upgrade-v1-quilt: --in-place requires at least one .quilt file.\n' + usage() + '\n');
      return 1;
    }
    const pending = [];
    const seenPaths = new Set();
    for (const target of parsed.positional) {
      const { text, mode } = readRegularFile(target);
      const { json, alreadyV2 } = upgradeV1Json(text, { allowV2: true });
      const resolved = path.resolve(target);
      if (!alreadyV2 && !seenPaths.has(resolved)) {
        seenPaths.add(resolved);
        pending.push({ target, json, mode });
      }
    }
    for (const { target, json, mode } of pending) {
      writeFileAtomic(target, json, mode);
    }
    return 0;
  }
  if (parsed.positional.length < 1 || parsed.positional.length > 2) {
    process.stderr.write(usage() + '\n');
    return 1;
  }
  const [inputPath, outputPath] = parsed.positional;
  const { text } = readRegularFile(inputPath);
  const targetInfo = outputPath ? checkOutputTarget(outputPath) : null;
  const { json } = upgradeV1Json(text, { allowV2: true });
  if (outputPath) writeFileAtomic(outputPath, json, targetInfo.mode);
  else process.stdout.write(json);
  return 0;
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isDirectRun) {
  try {
    process.exitCode = runCli(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`upgrade-v1-quilt: ${err && err.message ? err.message : String(err)}\n`);
    process.exitCode = 1;
  }
}
