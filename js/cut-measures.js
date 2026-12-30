/* Ruler tolerances, outline measurements and print orientation shared by cutting recipes. Lengths are in inches. */

import { orientation } from './orientation.js';
import { geo, M } from './geometry.js';
import { measurements } from './measurements.js';

const { EPS, EIGHTH_INCH, roundUp, isMultiple, snapEighth, cutSize } = measurements;
// Two lengths this close are the same length.
const { SAME_LENGTH, keySide } = measurements;
// Two measured sides of an outline this close are the same side.
const SAME_SIDE = 0.002;
// Degrees an outline's angle may sit off a right angle or a ruler angle, bounded by MAX_ANGLE_DRIFT physical skew.
const ANGLE_SLACK = 0.5;
// Maximum perpendicular vertex drift (in inches) allowed when snapping an off-angle outline edge onto a rotary cut.
const MAX_ANGLE_DRIFT = 0.015;

// Keep local coordinates for transforms and template wires. Only the
// physical size of a placed edge determines whether it can be discarded.
function cleanOutline(points, scale = 1) {
  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) * scale <= SAME_LENGTH;
  if (!Array.isArray(points)) return null;
  const kept = [];
  for (const p of points) {
    if (!Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) return null;
    if (!kept.length || !near(p, kept[kept.length - 1])) kept.push([p[0], p[1]]);
  }
  if (kept.length > 1 && near(kept[0], kept[kept.length - 1])) kept.pop();
  if (kept.length < 3 || geo.polygonArea(kept) * scale * scale < EPS) return null;
  return kept;
}

// Use the same retained vertices as the recipe, in the original placement
// frame. Keep the original points for shapes with analytic arcs.
function placedOutline(piece, shape) {
  if (geo.shapeBulgeWire(shape)) return geo.pieceWorldPoints(piece, shape);
  const local = cleanOutline(shape.points, geo.pieceScale(piece));
  if (!local) return [];
  const matrix = geo.pieceMatrix(piece, shape);
  return local.map(p => M.apply(matrix, p));
}

// ---------------------------------------------------------------- outline measurements
const { cross, dot } = geo;

// The directions of the edges arriving at and leaving vertex i.
function edgesAt(pts, i) {
  const n = pts.length, prev = pts[(i + n - 1) % n], p = pts[i], next = pts[(i + 1) % n];
  return [geo.unit([p[0] - prev[0], p[1] - prev[1]]), geo.unit([next[0] - p[0], next[1] - p[1]])];
}

function turnDegrees(pts, i) {
  const [d1, d2] = edgesAt(pts, i);
  return (Math.atan2(cross(d1, d2), dot(d1, d2)) * 180) / Math.PI;
}

// An outline must not come out short: a cut that is bigger than the exact size by more than 1/16″ is called odd.
const ODD_MARGIN = 0.0625;
const overCut = (cut, exact) => cut - exact > ODD_MARGIN + EPS;

function withinAngleAndDrift(deg, want, span) {
  const diff = Math.abs(deg - want);
  if (diff > ANGLE_SLACK + EPS) return false;
  return !(span > 0) || span * Math.sin((diff * Math.PI) / 180) <= MAX_ANGLE_DRIFT + EPS;
}

// The sign of a flip, -1 or 1, by the rule the store cleans a flip with (js/store.js repairPiece): below 0 is -1, else 1.
const flipSign = (flip) => (flip < 0 ? -1 : 1);
const isFlipped = (piece) => orientation.hand(piece) < 0;

// Only print (image) fabrics carry visible print placement; solid directional fabrics ignore stale piece.fill.
const fillRotationFor = (piece, fabric) =>
  (fabric && fabric.kind === 'image' && piece.fill && Number.isFinite(piece.fill.rotation) ? geo.normAngle(piece.fill.rotation) : 0);

export const cutMeasures = {
  EPS, EIGHTH_INCH, SAME_LENGTH, SAME_SIDE, ANGLE_SLACK, MAX_ANGLE_DRIFT, ODD_MARGIN, keySide,
  roundUp, isMultiple, snapEighth, cutSize, overCut, cleanOutline, placedOutline, turnDegrees, withinAngleAndDrift,
  flipSign, isFlipped, fillRotationFor,
};
