/* Geometry helpers: matrices, shape generators and piece transforms.
 * All lengths are in inches. */

import { measurements } from './measurements.js';
import { shapeLabels } from './shape-labels.js';

// ---- 2D affine matrices as [a, b, c, d, e, f] (same layout as SVG / DOMMatrix) ----
const M = {
  identity: () => [1, 0, 0, 1, 0, 0],
  multiply(m, n) {
    return [
      m[0] * n[0] + m[2] * n[1],
      m[1] * n[0] + m[3] * n[1],
      m[0] * n[2] + m[2] * n[3],
      m[1] * n[2] + m[3] * n[3],
      m[0] * n[4] + m[2] * n[5] + m[4],
      m[1] * n[4] + m[3] * n[5] + m[5],
    ];
  },
  translate: (x, y) => [1, 0, 0, 1, x, y],
  scale: (sx, sy = sx) => [sx, 0, 0, sy, 0, 0],
  // The remainder by one turn comes first: deg * Math.PI overflows to Infinity from about 5.7e307, and the same turn is
  // the same matrix.
  rotate(deg) {
    const r = ((deg % 360) * Math.PI) / 180;
    const c = Math.cos(r), s = Math.sin(r);
    return [c, s, -s, c, 0, 0];
  },
  chain(...ms) {
    return ms.reduce((acc, m) => M.multiply(acc, m), M.identity());
  },
  apply(m, p) {
    return [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];
  },
  toSvg(m) {
    return `matrix(${m.map((v) => +v.toFixed(6)).join(' ')})`;
  },
};

// ---- Shape utilities ----
function bounds(points) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of points) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return Object.freeze({ minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY });
}

function round(v) {
  return Math.round(v * 10000) / 10000;
}

// round, with the -0 that a value a hair below 0 rounds to made 0: a file writes -0 as 0, so a tree holding -0 would
// not open again unchanged.
function roundWithoutMinusZero(v) {
  return round(v) + 0;
}

// Shift points so the bounding box starts at 0,0. Drawing coordinates round to four places.
// Freeze vertices so WeakMap-cached shapeBounds(shape) cannot go stale under accidental mutation.
function normalize(points, coordinate = roundWithoutMinusZero) {
  const b = bounds(points);
  return Object.freeze(points.map(([x, y]) => Object.freeze([coordinate(x - b.minX), coordinate(y - b.minY)])));
}

// Rounded to 3 places, then brought into 0 ≤ angle < 360. The sum runs in whole thousandths of a degree, which are
// exact, so 45.12345 gives 45.123 and not 45.12299999999999. The remainder by a million turns comes first, as the same
// angle: deg * 1000 overflows to Infinity for a huge angle, and under a million turns the remainder is deg itself.
function normAngle(deg) {
  const turn = 360 * 1000;
  const thousandths = Math.round((deg % 360e6) * 1000);
  return (((thousandths % turn) + turn) % turn) / 1000;
}

// The point turned deg degrees about centre, the way M.rotate turns; not rounded.
function rotateAround([x, y], [cx, cy], deg) {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r), s = Math.sin(r);
  return [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c];
}

function polygonPath(points) {
  return 'M' + points.map((p) => `${+p[0].toFixed(4)} ${+p[1].toFixed(4)}`).join('L') + 'Z';
}

function pointInPolygon(pt, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// The box-select rule. `outline.bounds` must be bounds(outline.points): the early out reads it in their place. Only
// the outline's points and the box's corners count, so a strip the box only crosses is not hit and a box drawn in
// from outside a border leaves the border out. pointInPolygon counts a left or top edge in and a right or bottom edge
// out; selection keeps that.
function boxHits(box, outline) {
  const b = outline.bounds, pts = outline.points;
  if (b.maxX < box.minX || b.minX > box.maxX || b.maxY < box.minY || b.minY > box.maxY) return false;
  const inBox = ([x, y]) => x >= box.minX && x <= box.maxX && y >= box.minY && y <= box.maxY;
  if (pts.some(inBox)) return true;
  const corners = [[box.minX, box.minY], [box.maxX, box.minY], [box.minX, box.maxY], [box.maxX, box.maxY]];
  return corners.some((c) => pointInPolygon(c, pts));
}

function polygonArea(points) {
  let a = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    a += (points[j][0] + points[i][0]) * (points[j][1] - points[i][1]);
  }
  return Math.abs(a / 2);
}

// Positive when the points run anticlockwise (with y pointing up).
function signedArea(points) {
  let a = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) a += points[j][0] * points[i][1] - points[i][0] * points[j][1];
  return a / 2;
}

// ---- The cutting line: an outline moved out by the seam allowance ----
// A point whose mitre would reach further than this many seam allowances from it is cut flat. It is SVG's default
// mitre limit, which keeps the mitre on every point of 28.955° or more.
const OFFSET_MITRE_LIMIT = 4;
// Cross products, lengths and gaps this small count as none.
const OFFSET_SLACK = 1e-9;

const plus = (a, b) => [a[0] + b[0], a[1] + b[1]];
const minus = (a, b) => [a[0] - b[0], a[1] - b[1]];
const times = (a, k) => [a[0] * k, a[1] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const cross3 = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const unit = (a) => { const len = Math.hypot(a[0], a[1]); return len ? [a[0] / len, a[1] / len] : [0, 0]; };

// Where two lines { p, u } that are not parallel cross.
const lineCrossing = (a, b) => plus(a.p, times(a.u, cross(minus(b.p, a.p), b.u) / cross(a.u, b.u)));

// Each edge as its line { p, u }, its outward normal, and its line moved out along that normal by distance.
// sign: the sign of the outline's signed area, which says which side is out.
function offsetEdges(points, distance, sign) {
  return points.map((p, i) => offsetLine(p, points[(i + 1) % points.length], distance, sign));
}

function offsetLine(p, next, distance, sign) {
  const u = unit(minus(next, p)), normal = [sign * u[1], -sign * u[0]];
  return { line: { p, u }, normal, offset: { p: plus(p, times(normal, distance)), u } };
}

// A corner of the cutting line at one point.
const flatCorner = (enter, leave) => ({ points: [enter, leave], enter, leave, isFlat: true });
const cornerAt = (p) => ({ points: [p], enter: p, leave: p, isFlat: false });

// An outward point keeps its mitre while that lies within the limit of the corner, measured along the bisector.
// Sharper, it is cut flat, square to the bisector and one distance beyond the corner, where the two offsets cross the flat.
function outwardCorner(a, b, mitre, distance) {
  const apex = lineCrossing(a.line, b.line), bisector = unit(minus(a.line.u, b.line.u));
  if (dot(minus(mitre, apex), bisector) <= OFFSET_MITRE_LIMIT * distance + OFFSET_SLACK) return cornerAt(mitre);
  const onFlat = (line) => plus(line.p, times(line.u, (distance - dot(minus(line.p, apex), bisector)) / dot(line.u, bisector)));
  const enter = onFlat(a.offset), leave = onFlat(b.offset);
  return flatCorner(enter, leave);
}

// How the cutting line passes the corner between edge a and the edge b after it: { points, enter, leave, isFlat },
// where a's offset ends at enter and b's begins at leave. Parallel offsets have no unique intersection.
// Record how far b lies beyond a along a's outward normal instead.
function offsetCorner(a, b, distance, sign) {
  const turn = cross(a.line.u, b.line.u);
  if (Math.abs(turn) < OFFSET_SLACK) return {
    parallel: true, facing: dot(a.line.u, b.line.u) < 0, gap: dot(minus(b.offset.p, a.offset.p), a.normal),
  };
  const mitre = lineCrossing(a.offset, b.offset);
  return turn * sign < 0 ? cornerAt(mitre) : outwardCorner(a, b, mitre, distance);
}

const offsetCorners = (edges, distance, sign) =>
  edges.map((edge, i) => offsetCorner(edges[(i + edges.length - 1) % edges.length], edge, distance, sign));

// Merge straight runs onto their outer support before measuring neighbouring edges.
// Facing offsets appear when a slot closes. Retain any overhang of the longer
// side. If they have not yet met, the slit cannot be cut.
function parallelDrops(edges, corners) {
  const n = edges.length, drop = new Set();
  for (let i = 0; i < n; i++) {
    const c = corners[i];
    if (c.parallel && !c.facing) drop.add(c.gap > OFFSET_SLACK ? (i + n - 1) % n : i);
  }
  if (drop.size) return drop;
  for (let i = 0; i < n; i++) {
    if (!corners[i].facing) continue;
    if (corners[i].gap > OFFSET_SLACK) return null;
    const prev = (i + n - 1) % n, next = (i + 1) % n;
    const span = corners[prev].facing || corners[next].facing ? 0
      : dot(minus(corners[next].enter, corners[prev].leave), edges[prev].line.u);
    if (span <= OFFSET_SLACK) drop.add(prev);
    if (span >= -OFFSET_SLACK) drop.add(i);
  }
  return drop;
}

// While neighbours stay the same, both ends of an edge move linearly as
// the seam grows. Interpolate its signed length from the unshifted supports
// to the requested offset. Remove only the earliest zeroes, including ties,
// since the new neighbours can keep a later edge from ever reversing.
function collapsedEdges(edges, corners, distance) {
  if (corners.some(c => c.parallel)) return parallelDrops(edges, corners);
  const origin = i => lineCrossing(edges.at(i - 1).line, edges[i].line);
  const events = [];
  let earliest = Infinity;
  for (let i = 0; i < edges.length; i++) {
    const next = (i + 1) % edges.length, u = edges[i].line.u;
    const span = dot(minus(corners[next].enter, corners[i].leave), u);
    if (span > OFFSET_SLACK) continue;
    const start = dot(minus(origin(next), origin(i)), u);
    const at = start <= OFFSET_SLACK ? 0 : distance * start / (start - Math.min(0, span));
    earliest = Math.min(earliest, at);
    events.push({ i, at });
  }
  const drop = new Set();
  for (const { i, at } of events) if (at <= earliest + OFFSET_SLACK) drop.add(i);
  return drop;
}

// If an edge beside a clipped point collapses, the flat still has to
// meet the next surviving edge. Treat the flat as its own offset line.
// Stepping back one seam gives its support through the original tip.
function flatEdge({ enter, leave }, distance, sign) {
  const { line, normal, offset } = offsetLine(enter, leave, -distance, sign);
  return { line: offset, normal, offset: line, isFlat: true };
}

// Recompute the corners after each drop. Preserve the original flats
// before the first drop. Null on a slit or fewer than three edges.
function cleanedCorners(edges, distance, sign) {
  let kept = edges;
  while (kept.length >= 3) {
    const corners = offsetCorners(kept, distance, sign), drop = collapsedEdges(kept, corners, distance);
    if (!drop) return null;
    if (!drop.size) return {
      points: corners.flatMap(c => c.points),
      flats: corners.filter(c => c.isFlat).length + kept.filter(edge => edge.isFlat).length,
    };
    if (kept === edges && corners.some(c => c.isFlat)) {
      kept = kept.flatMap((edge, i) => corners[i].isFlat ? [flatEdge(corners[i], distance, sign), edge] : [edge]);
    } else kept = kept.filter((_, i) => !drop.has(i));
  }
  return null;
}

// A page may set QUILT_GEOMETRY_OPTIONS = { onEdgesMeet } before this file loads: the test page counts with it how
// often the simple-polygon test compares two edges in full (edgesMeet). The app sets nothing.
const onEdgesMeet = (globalThis.QUILT_GEOMETRY_OPTIONS || {}).onEdgesMeet || (() => {});

// Each edge of a polygon by its ends, with its box grown by OFFSET_SLACK: the box a point on the edge lies in.
function polygonEdges(points) {
  return points.map(([ax, ay], i) => {
    const [bx, by] = points[(i + 1) % points.length];
    return {
      ax, ay, bx, by,
      minX: Math.min(ax, bx) - OFFSET_SLACK, maxX: Math.max(ax, bx) + OFFSET_SLACK,
      minY: Math.min(ay, by) - OFFSET_SLACK, maxY: Math.max(ay, by) + OFFSET_SLACK,
    };
  });
}

const boxesMeet = (s, t) => s.minX <= t.maxX && t.minX <= s.maxX && s.minY <= t.maxY && t.minY <= s.maxY;
// Which side of the line through edge e the point x, y lies: positive on its left, negative on its right.
const sideOfEdge = (e, x, y) => (e.bx - e.ax) * (y - e.ay) - (e.by - e.ay) * (x - e.ax);
const isOpposite = (u, v) => (u > OFFSET_SLACK && v < -OFFSET_SLACK) || (u < -OFFSET_SLACK && v > OFFSET_SLACK);
// side: the point's side of e, already worked out.
const isOnEdge = (e, side, x, y) => Math.abs(side) <= OFFSET_SLACK && x >= e.minX && x <= e.maxX && y >= e.minY && y <= e.maxY;

// Whether two edges cross, touch or overlap: each straddles the other's line, or an end of one lies on the other.
function edgesMeet(s, t) {
  const tA = sideOfEdge(s, t.ax, t.ay), tB = sideOfEdge(s, t.bx, t.by), sA = sideOfEdge(t, s.ax, s.ay), sB = sideOfEdge(t, s.bx, s.by);
  return (isOpposite(tA, tB) && isOpposite(sA, sB)) ||
    isOnEdge(s, tA, t.ax, t.ay) || isOnEdge(s, tB, t.bx, t.by) || isOnEdge(t, sA, s.ax, s.ay) || isOnEdge(t, sB, s.bx, s.by);
}

const isFinitePoint = (p) => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]);

// Strips consecutive duplicate corners (within OFFSET_SLACK) and a closing repeat of the first corner; null when any
// coordinate is not finite or fewer than three distinct corners remain.
function withoutZeroEdges(points) {
  if (!Array.isArray(points)) return null;
  const kept = [];
  for (const p of points) {
    if (!isFinitePoint(p)) return null;
    if (!kept.length || Math.hypot(p[0] - kept[kept.length - 1][0], p[1] - kept[kept.length - 1][1]) > OFFSET_SLACK) {
      kept.push([p[0], p[1]]);
    }
  }
  if (kept.length > 1 && Math.hypot(kept[0][0] - kept[kept.length - 1][0], kept[0][1] - kept[kept.length - 1][1]) <= OFFSET_SLACK) {
    kept.pop();
  }
  return kept.length >= 3 ? kept : null;
}

// Three corners or more, finite coordinates, positive area, non-zero edges, and no two edges that do not share a
// corner cross, touch or overlap. Two edges whose boxes do not meet cannot meet, so only the few pairs whose boxes
// do are compared in full.
function isSimplePolygon(points) {
  if (!Array.isArray(points) || points.length < 3 || !points.every(isFinitePoint)) return false;
  if (!(Math.abs(signedArea(points)) > OFFSET_SLACK)) return false;
  const n = points.length, edges = polygonEdges(points);
  for (let i = 0; i < n; i++) {
    if (Math.hypot(edges[i].bx - edges[i].ax, edges[i].by - edges[i].ay) <= OFFSET_SLACK) return false;
    // The last edge shares the first edge's first corner.
    for (let j = i + 2; j < (i === 0 ? n - 1 : n); j++) {
      if (!boxesMeet(edges[i], edges[j])) continue;
      onEdgesMeet();
      if (edgesMeet(edges[i], edges[j])) return false;
    }
  }
  return true;
}

// Squared distance to the nearest point on the finite segment.
function edgeDistanceSquared(e, x, y) {
  const dx = e.bx - e.ax, dy = e.by - e.ay, px = x - e.ax, py = y - e.ay;
  const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy)));
  return (px - t * dx) ** 2 + (py - t * dy) ** 2;
}

// A connected sewing line stays inside a simple cut if it starts inside
// and never crosses the cut. For disjoint segments the nearest pair
// includes an endpoint of at least one segment. Check both directions,
// including sewing points that project onto the middle of a cut edge.
function allowsSeam(cutting, outline, distance) {
  if (!pointInPolygon(outline[0], cutting)) return false;
  const cuts = polygonEdges(cutting), seams = polygonEdges(outline);
  const required = (distance - OFFSET_SLACK) ** 2;
  for (const a of cuts) for (const b of seams) {
    if (a.maxX + distance < b.minX || b.maxX + distance < a.minX ||
        a.maxY + distance < b.minY || b.maxY + distance < a.minY) continue;
    if (boxesMeet(a, b) && edgesMeet(a, b)) return false;
    if (edgeDistanceSquared(a, b.ax, b.ay) < required || edgeDistanceSquared(a, b.bx, b.by) < required ||
        edgeDistanceSquared(b, a.ax, a.ay) < required || edgeDistanceSquared(b, a.bx, a.by) < required) return false;
  }
  return true;
}

// The cutting line: an outline moved out by distance (finite and above OFFSET_SLACK) as { points, flats }: its
// corners in the outline's own direction, starting where the first edge it keeps starts, and how many points it cut
// flat. Null for a degenerate input, a self-intersection or an incomplete allowance.
function offsetOutline(points, distance) {
  if (!(typeof distance === 'number' && Number.isFinite(distance) && distance > OFFSET_SLACK)) return null;
  const clean = withoutZeroEdges(points);
  if (!clean || !isSimplePolygon(clean)) return null;
  const sign = Math.sign(signedArea(clean));
  const corners = cleanedCorners(offsetEdges(clean, distance, sign), distance, sign);
  if (!corners) return null;
  const cutting = withoutZeroEdges(corners.points);
  if (!cutting || !isSimplePolygon(cutting) || !allowsSeam(cutting, clean, distance)) return null;
  return { points: cutting, flats: corners.flats };
}

// ---- Snapping: the static corner nearest to any moving corner ----
// Static corners closer than this each way are one snap target.
const SNAP_MERGE = 1e-3;

// Indices of the points the merge keeps, in given order: a point is dropped when a kept point lies strictly within
// SNAP_MERGE of it each way. Kept points are filed in cells twice that size, so only the 3 × 3 cells around a point can
// hold one near it; two cells sharing a key (far apart, or past 2^31 cells) only cost extra comparisons. The 3 × 3
// walk counts offsets, not cells: past 2^53 cells, cx + 1 is cx, and a loop on the cell number would never end.
function keptSnapIndices(points) {
  const cellOf = (v) => Math.floor(v / (2 * SNAP_MERGE));
  const keyOf = (cx, cy) => cx * 4194304 + cy;
  const cells = new Map(), kept = [];
  const isNear = (i, x, y) => Math.abs(points[i][0] - x) < SNAP_MERGE && Math.abs(points[i][1] - y) < SNAP_MERGE;
  const hasKeptNear = (x, y, cx, cy) => {
    for (let da = -1; da <= 1; da++) {
      for (let db = -1; db <= 1; db++) {
        const cell = cells.get(keyOf(cx + da, cy + db));
        if (cell && cell.some((i) => isNear(i, x, y))) return true;
      }
    }
    return false;
  };
  points.forEach(([x, y], i) => {
    const cx = cellOf(x), cy = cellOf(y);
    if (hasKeptNear(x, y, cx, cy)) return;
    const key = keyOf(cx, cy), cell = cells.get(key);
    if (cell) cell.push(i);
    else cells.set(key, [i]);
    kept.push(i);
  });
  return kept;
}

// The kept points sorted on one axis (0 for x, 1 for y), ties in given order.
function sortedSnapTargets(points, kept, axis) {
  const order = Uint32Array.from(kept.slice().sort((a, b) => points[a][axis] - points[b][axis]));
  return { xs: Float64Array.from(order, (i) => points[i][0]), ys: Float64Array.from(order, (i) => points[i][1]), order };
}

// points: the static corners in the order a full scan meets them. Sorted twice, so nearestSnap can search either axis.
function snapTargets(points) {
  const kept = keptSnapIndices(points);
  return { byX: sortedSnapTargets(points, kept, 0), byY: sortedSnapTargets(points, kept, 1) };
}

function firstAtLeast(sorted, v) {
  let lo = 0, hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sorted[mid] < v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function firstAbove(sorted, v) {
  let lo = 0, hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sorted[mid] <= v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

// The targets within r of (px, py) along x or along y, whichever holds fewer: one axis's window can take in a whole
// column or row of a big quilt.
function snapWindow({ byX, byY }, px, py, r) {
  const xLo = firstAtLeast(byX.xs, px - r), xHi = firstAbove(byX.xs, px + r);
  const yLo = firstAtLeast(byY.ys, py - r), yHi = firstAbove(byY.ys, py + r);
  return xHi - xLo <= yHi - yLo ? { set: byX, lo: xLo, hi: xHi } : { set: byY, lo: yLo, hi: yHi };
}

// Widens the window past the best distance so float rounding cannot leave out a target at that distance.
const SNAP_WINDOW_SLACK = 1e-9;

// The nearest target to any moving point shifted by (dx, dy), strictly closer than limit, or null. It returns what a
// full scan returns (each moving point in turn against every target in given order, the first nearest found winning):
// an equal distance replaces the best only for the same moving point and an earlier target. ex and ey are
// target − (point + offset), worked out in that order, so the floats match the scan's too. Nothing beats distance 0.
function nearestSnap(targets, movingPoints, dx, dy, limit) {
  let bestD = limit * limit, best = null, bestMoving = -1, bestOrder = 0;
  for (let i = 0; i < movingPoints.length && bestD > 0; i++) {
    const px = movingPoints[i][0] + dx, py = movingPoints[i][1] + dy;
    const { set, lo, hi } = snapWindow(targets, px, py, Math.sqrt(bestD) + SNAP_WINDOW_SLACK);
    for (let k = lo; k < hi; k++) {
      const ex = set.xs[k] - px, ey = set.ys[k] - py;
      const dd = ex * ex + ey * ey;
      if (dd < bestD || (dd === bestD && i === bestMoving && set.order[k] < bestOrder)) {
        bestD = dd;
        bestMoving = i;
        bestOrder = set.order[k];
        best = { ex, ey, point: [set.xs[k], set.ys[k]] };
      }
    }
  }
  return best;
}

// ---- Shape generators for the basic-shape builder ----
const regular = (n, side, startDeg) => {
  const r = side / (2 * Math.sin(Math.PI / n));
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = ((startDeg + (360 / n) * i) * Math.PI) / 180;
    pts.push([r * Math.cos(a), r * Math.sin(a)]);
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

// Each type: label, params [{key, label, def, integer, choices, unit}], build(params) -> points. A size marked `integer`
// is a count; one with `choices` may take only the values listed; `unit: 'deg'` marks an angle, which always has choices.
const SHAPE_SPECS = {
  square: {
    params: [{ key: 'size', def: 3 }],
    build: ({ size }) => [[0, 0], [size, 0], [size, size], [0, size]],
  },
  rectangle: {
    params: [{ key: 'w', def: 6 }, { key: 'h', def: 3 }],
    build: ({ w, h }) => [[0, 0], [w, 0], [w, h], [0, h]],
  },
  hst: {
    params: [{ key: 'size', def: 3 }],
    build: ({ size }) => [[0, 0], [size, 0], [0, size]],
  },
  qst: {
    params: [{ key: 'size', def: 6 }],
    build: ({ size }) => [[0, 0], [size, 0], [size / 2, size / 2]],
  },
  rightTriangle: {
    params: [{ key: 'w', def: 4 }, { key: 'h', def: 3 }],
    build: ({ w, h }) => [[0, 0], [w, h], [0, h]],
  },
  isoTriangle: {
    params: [{ key: 'w', def: 6 }, { key: 'h', def: 3 }],
    build: ({ w, h }) => [[0, h], [w / 2, 0], [w, h]],
  },
  equilateral: {
    params: [{ key: 'size', def: 4 }],
    build: ({ size }) => [[0, (size * Math.sqrt(3)) / 2], [size / 2, 0], [size, (size * Math.sqrt(3)) / 2]],
  },
  diamond: {
    params: [{ key: 'w', def: 3 }, { key: 'h', def: 5 }],
    build: ({ w, h }) => [[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]],
  },
  angleDiamond: {
    params: [
      { key: 'side', def: 2 },
      { key: 'angle', def: 60, choices: [30, 45, 60], unit: 'deg' },
    ],
    build: ({ side, angle }) => {
      const half = (angle * Math.PI) / 360, w = 2 * side * Math.sin(half), h = 2 * side * Math.cos(half);
      return [[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]];
    },
  },
  halfDiamond: {
    params: [{ key: 'side', def: 2 }],
    build: ({ side }) => [[0, 0], [side * Math.sqrt(3), 0], [(side * Math.sqrt(3)) / 2, side / 2]],
  },
  quarterDiamond: {
    params: [{ key: 'side', def: 2 }],
    build: ({ side }) => [[0, 0], [(side * Math.sqrt(3)) / 2, 0], [0, side / 2]],
  },
  parallelogram: {
    params: [
      { key: 'w', def: 4 },
      { key: 'h', def: 2 },
      { key: 'slant', def: 2 },
    ],
    build: ({ w, h, slant }) => [[slant, 0], [w + slant, 0], [w, h], [0, h]],
  },
  trapezoid: {
    params: [
      { key: 'top', def: 3 },
      { key: 'bottom', def: 6 },
      { key: 'h', def: 1.5 },
    ],
    build: ({ top, bottom, h }) => {
      const o = (bottom - top) / 2;
      return [[o, 0], [o + top, 0], [bottom, h], [0, h]];
    },
  },
  hexagon: {
    params: [{ key: 'side', def: 2 }],
    build: ({ side }) => regular(6, side, 0),
  },
  halfHexagon: {
    params: [{ key: 'side', def: 2 }],
    build: ({ side }) => {
      const h = (side * Math.sqrt(3)) / 2;
      return [[side / 2, 0], [1.5 * side, 0], [2 * side, h], [0, h]];
    },
  },
  octagon: {
    params: [{ key: 'side', def: 2 }],
    build: ({ side }) => regular(8, side, 22.5),
  },
  polygon: {
    params: [
      { key: 'sides', def: 5, integer: true },
      { key: 'side', def: 2 },
    ],
    build: ({ sides, side }) => regular(Math.max(3, Math.round(sides)), side, -90),
  },
  kite: {
    params: [
      { key: 'w', def: 3 },
      { key: 'h', def: 5 },
      { key: 'cross', def: 1.5 },
    ],
    build: ({ w, h, cross }) => [[w / 2, 0], [w, cross], [w / 2, h], [0, cross]],
  },
  star: {
    params: [
      { key: 'points', def: 5, integer: true },
      { key: 'outer', def: 3 },
      { key: 'inner', def: 1.3 },
    ],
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
  circle: {
    params: [{ key: 'd', def: 4 }],
    build: ({ d }) => arc(d / 2, d / 2, d / 2, 0, 360, 72).slice(0, -1),
  },
  quarterCircle: {
    params: [{ key: 'r', def: 4 }],
    build: ({ r }) => [[0, 0], ...arc(0, 0, r, 0, 90, 24)],
  },
  drunkardsPath: {
    params: [
      { key: 'size', def: 4 },
      { key: 'r', def: 2.5 },
    ],
    build: ({ size, r }) => {
      const rr = Math.min(r, size);
      const outer = round(rr) < round(size)
        ? [[rr, 0], [size, 0], [size, size], [0, size], [0, rr]]
        : [[size, 0], [size, size], [0, size]];
      return [...outer, ...arc(0, 0, rr, 90, 0, 24).slice(1, -1)];
    },
  },
};

const SHAPE_TYPES = shapeLabels
  ? shapeLabels.hydrateShapeTypes(SHAPE_SPECS)
  : Object.fromEntries(
      Object.entries(SHAPE_SPECS).map(([type, spec]) => [
        type,
        { label: type, params: spec.params.map((prm) => ({ ...prm, label: prm.key })), build: spec.build },
      ])
    );

// The fewest and most corners a count param (a polygon's sides, a star's points) may ask for. The top limit keeps a
// damaged file from asking buildShape for a billion of them.
const MIN_SHAPE_COUNT = 3;
const MAX_SHAPE_COUNT = 100;
const wholeCount = (v) => Math.min(MAX_SHAPE_COUNT, Math.max(MIN_SHAPE_COUNT, Math.round(v)));

// The furthest a piece's position or an outline's point may lie from 0, in inches, the largest size a piece may be
// scaled to, and the most points an outline may hold. A damaged file past them could stall every loop that walks
// the canvas cell by cell.
const MAX_COORDINATE = 100000;
const MAX_PIECE_SCALE = 1000;
const MAX_OUTLINE_POINTS = 1000;
const isCoordinate = (n) => Number.isFinite(n) && Math.abs(n) <= MAX_COORDINATE;

// The file format's Identifier (the schema's $defs.Identifier), the one rule every id in a quilt file is read by: ids
// are written into markup and looked up by, so one that is not plain letters, digits, _ or - is never used. The names
// that would reach an object's prototype when used as a key, which the Identifier also allows. A plain object: not
// null and not a list.
const IDENTIFIER = /^[A-Za-z0-9_-]{1,64}$/;
const isIdentifier = (id) => typeof id === 'string' && IDENTIFIER.test(id);
const PROTOTYPE_NAMES = ['__proto__', 'constructor', 'prototype'];
const isPrototypeName = (key) => PROTOTYPE_NAMES.includes(key);
const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// The value of a size with choices: a number, or a string that reads as one, kept when listed; anything else is the
// default. A list or true never counts, though Number([45]) is 45 and Number(true) is 1.
function listedChoice(prm, raw) {
  const v = typeof raw === 'number' || typeof raw === 'string' ? Number(raw) : NaN;
  return prm.choices.includes(v) ? v : prm.def;
}

const isBuiltInType = (type) => typeof type === 'string' && Object.hasOwn(SHAPE_TYPES, type);

// The params buildShape draws from: each one a positive number, else its default. A count param is also a whole
// number from MIN_SHAPE_COUNT to MAX_SHAPE_COUNT; a size with choices is one of them, else its default.
function shapeParams(type, params) {
  const def = isBuiltInType(type) ? SHAPE_TYPES[type] : null;
  if (!def || !isPlainObject(params)) return null;
  const p = {};
  for (const prm of def.params) {
    if (prm.choices) {
      p[prm.key] = listedChoice(prm, params[prm.key]);
      continue;
    }
    const v = Number(params[prm.key]);
    const value = Number.isFinite(v) && v > 0 ? v : prm.def;
    p[prm.key] = prm.integer ? wholeCount(value) : value;
  }
  return p;
}

// A typed outline is derived from exactly the parameters that survive a
// file round trip. Only a custom shape stores its own vertices.
function typedShape(type, params, coordinate) {
  const clean = shapeParams(type, params);
  if (!clean) return null;
  return { type, params: clean, points: normalize(SHAPE_TYPES[type].build(clean), coordinate) };
}

function buildShape(type, params = {}, coordinate) {
  return typedShape(type, params, coordinate)?.points ?? null;
}

// Measure a typed patch from its dimensions before applying the piece's scale and turn.
// A custom shape already carries its source vertices.
function designShape(shape) {
  if (!shape.params) return shape;
  const points = buildShape(shape.type, shape.params, value => value);
  return points ? { ...shape, points } : shape;
}

// Sewing, joins and material estimates use the same source vertices at
// every scale. Canvas outlines are rounded before the patch is placed.
const designShapesById = shapes => new Map(shapes.map(shape => [shape.id, designShape(shape)]));

// Points within this of each other, each way, make the same outline.
const OUTLINE_TOLERANCE = 1e-3;
const sameOutline = (a, b) =>
  a.length === b.length && a.every((p, i) => Math.abs(p[0] - b[i][0]) < OUTLINE_TOLERANCE && Math.abs(p[1] - b[i][1]) < OUTLINE_TOLERANCE);

// The same outline from whichever corner either list starts and whichever way round it goes. The outline itself is not
// turned or mirrored: a turned or mirrored outline is another one. A list with no corners matches nothing, not even
// another empty one (sameOutline matches two empty lists); no stored outline has fewer than three corners.
function sameOutlineFromAnyCorner(a, b) {
  if (a.length !== b.length) return false;
  const fromCorner = (points, start) => points.slice(start).concat(points.slice(0, start));
  const reversed = a.slice().reverse();
  return a.some((_, start) => sameOutline(fromCorner(a, start), b) || sameOutline(fromCorner(reversed, start), b));
}

// ---- Pieces: a placed copy of a shape ----
// piece: { x, y } = world position of the shape's bbox centre, rotation in degrees,
// flipX / flipY = ±1, scale = uniform size multiplier.
const boundsCache = new WeakMap();
function shapeBounds(shape) {
  let b = boundsCache.get(shape.points);
  if (!b) {
    b = bounds(shape.points);
    boundsCache.set(shape.points, b);
  }
  return b;
}

// The one scale rule every reader uses: a finite number above 0, else 1.
const pieceScale = (piece) => (Number.isFinite(piece.scale) && piece.scale > 0 ? piece.scale : 1);

function pieceMatrix(piece, shape) {
  const b = shapeBounds(shape);
  const s = pieceScale(piece);
  return M.chain(
    M.translate(piece.x, piece.y),
    M.rotate(piece.rotation || 0),
    M.scale((piece.flipX || 1) * s, (piece.flipY || 1) * s),
    M.translate(-b.w / 2, -b.h / 2)
  );
}

function pieceWorldPoints(piece, shape) {
  const m = pieceMatrix(piece, shape);
  return shape.points.map((p) => M.apply(m, p));
}

// A circle's centre and radius survive every turn and reflection. A drawn
// polygon with the same vertices as the display ring still has straight edges.
function pieceWorldGeometry(piece, shape, worldPoints) {
  const params = shape.type === 'circle' && shapeParams(shape.type, shape.params);
  if (params) {
    const { x, y } = piece, radius = params.d * pieceScale(piece) / 2;
    const box = bounds([[x - radius, y - radius], [x + radius, y + radius]]);
    return { box, circle: { center: [x, y], radius }, wire: null };
  }
  // A turned arc can reach past the vertices sampled for display.
  const local = shapeBulgeWire(shape);
  const wire = local && transformBulgeWire(local, pieceMatrix(piece, shape));
  const box = wire ? bulgeWireBounds(wire) : bounds(worldPoints ?? pieceWorldPoints(piece, shape));
  return { box, circle: null, wire };
}

const pieceWorldBounds = (piece, shape, worldPoints) => pieceWorldGeometry(piece, shape, worldPoints).box;

// Allow subtraction noise at the warning and linked-edit threshold.
// Always keep the original bounds for sizing stock.
function reachesOutside(box, w, h, tolerance) {
  const excess = Math.max(-box.minX, -box.minY, box.maxX - w, box.maxY - h);
  return excess > tolerance && !measurements.sameCalculated(excess, tolerance, Math.max(w, h));
}

// Add just the opposite corners to a selection's bounds. Keep these
// separate from real vertices used for corner snapping and hit testing.
function includePieceBounds(extents, piece, shape, worldPoints) {
  const box = pieceWorldBounds(piece, shape, worldPoints);
  extents.push([box.minX, box.minY], [box.maxX, box.maxY]);
}

// Size of one image repeat in inches, independent of the patch's scale.
// Legacy files can declare a zero pixel side. Use the uploader's one-pixel
// minimum without discarding a readable image or changing the stored file.
function fabricTile(piece, fabric) {
  const w = (fabric.widthIn || 6) * (piece.fill?.zoom || 1);
  const aspect = (fabric.imgH || 1) / (fabric.imgW || 1);
  return { w, h: w * aspect };
}

// Fabric pattern transform in the piece's local space. The fabric follows the piece's
// rotation (like real cut fabric) but is not mirrored or resized when the piece is.
function fabricMatrix(piece, shape) {
  const b = shapeBounds(shape);
  const s = pieceScale(piece);
  const f = piece.fill || {};
  return M.chain(
    M.translate(b.w / 2, b.h / 2),
    M.scale((piece.flipX || 1) / s, (piece.flipY || 1) / s),
    M.rotate(f.rotation || 0),
    M.translate(f.offsetX || 0, f.offsetY || 0)
  );
}

// ---- DXF bulge curved wires: b = tan(Δθ / 4) ----
const BULGE_90 = Math.SQRT2 - 1;
const BULGE_60 = 2 - Math.sqrt(3);
const DEFAULT_NOTCH_LENGTH = 0.08;
const TWO_PI = 2 * Math.PI;

function bulgeFromSweep(sweepDeg) {
  if (!Number.isFinite(sweepDeg) || Math.abs(sweepDeg) <= OFFSET_SLACK) return 0;
  return Math.tan((sweepDeg * Math.PI) / 720);
}

function arcMidpoint(p0, p1, bulge) {
  const dx = p1[0] - p0[0], dy = p1[1] - p0[1];
  return [(p0[0] + p1[0]) / 2 + (bulge * dy) / 2, (p0[1] + p1[1]) / 2 - (bulge * dx) / 2];
}

// Recovers exact circular arc geometry from chord endpoints and scalar bulge b = tan(Δθ / 4).
function arcFromBulge(p0, p1, bulge) {
  if (!Number.isFinite(bulge) || Math.abs(bulge) <= OFFSET_SLACK || !isFinitePoint(p0) || !isFinitePoint(p1)) return null;
  const dx = p1[0] - p0[0], dy = p1[1] - p0[1], chord = Math.hypot(dx, dy);
  if (!(chord > OFFSET_SLACK)) return null;
  const b2 = bulge * bulge;
  const sweep = 4 * Math.atan(bulge);
  const radius = (chord * (1 + b2)) / (4 * Math.abs(bulge));
  const k = (1 - b2) / (2 * bulge);
  const cx = (p0[0] + p1[0]) / 2 - (k * dy) / 2;
  const cy = (p0[1] + p1[1]) / 2 + (k * dx) / 2;
  const startAngle = Math.atan2(p0[1] - cy, p0[0] - cx);
  return {
    p0: [p0[0], p0[1]],
    p1: [p1[0], p1[1]],
    bulge,
    chord,
    sweep,
    radius,
    center: [cx, cy],
    mid: arcMidpoint(p0, p1, bulge),
    startAngle,
    endAngle: startAngle + sweep,
  };
}

const isCurved = shape => shape.type === 'circle' || shape.type === 'quarterCircle' || shape.type === 'drunkardsPath';

// Exact analytical bulge wire for built-in curved shapes in shape-local [0, w] × [0, h] space; null for straight/custom shapes.
function shapeBulgeWire(shape) {
  if (!shape || !isCurved(shape) || !isPlainObject(shape.params)) return null;
  const params = shapeParams(shape.type, shape.params);
  if (!params) return null;
  if (shape.type === 'circle') {
    const d = params.d, r = d / 2;
    return Object.freeze([
      Object.freeze({ p: Object.freeze([d, r]), bulge: BULGE_90 }),
      Object.freeze({ p: Object.freeze([r, d]), bulge: BULGE_90 }),
      Object.freeze({ p: Object.freeze([0, r]), bulge: BULGE_90 }),
      Object.freeze({ p: Object.freeze([r, 0]), bulge: BULGE_90 }),
    ]);
  }
  if (shape.type === 'quarterCircle') {
    const r = params.r;
    return Object.freeze([
      Object.freeze({ p: Object.freeze([0, 0]), bulge: 0 }),
      Object.freeze({ p: Object.freeze([r, 0]), bulge: BULGE_90 }),
      Object.freeze({ p: Object.freeze([0, r]), bulge: 0 }),
    ]);
  }
  if (shape.type === 'drunkardsPath') {
    const size = params.size, rr = Math.min(params.r, size);
    const vertices = rr < size
      ? [[[rr, 0], 0], [[size, 0], 0], [[size, size], 0], [[0, size], 0], [[0, rr], -BULGE_90]]
      : [[[size, 0], 0], [[size, size], 0], [[0, size], -BULGE_90]];
    return Object.freeze(vertices.map(([pt, b]) => Object.freeze({ p: Object.freeze(pt), bulge: b })));
  }
  return null;
}

// Applies a 2D similarity matrix [a, b, c, d, e, f] to a bulge wire; reflections (det < 0) negate bulge signs.
function transformBulgeWire(wire, m) {
  if (!Array.isArray(wire) || !Array.isArray(m)) return null;
  const det = m[0] * m[3] - m[1] * m[2];
  const sign = det < 0 ? -1 : 1;
  return wire.map(({ p, bulge }) => ({ p: M.apply(m, p), bulge: bulge ? sign * bulge : 0 }));
}

function sweepContainsAngle(startAngle, sweep, targetAngle) {
  if (sweep >= 0) {
    const delta = (((targetAngle - startAngle) % TWO_PI) + TWO_PI) % TWO_PI;
    return delta <= sweep + OFFSET_SLACK;
  }
  const delta = (((startAngle - targetAngle) % TWO_PI) + TWO_PI) % TWO_PI;
  return delta <= -sweep + OFFSET_SLACK;
}

// Exact axis-aligned bounding box of a bulge wire, including cardinal extrema swept by circular arcs.
function bulgeWireBounds(wire) {
  const pts = wire.map((v) => v.p);
  for (let i = 0; i < wire.length; i++) {
    const b = wire[i].bulge;
    if (!b || Math.abs(b) <= OFFSET_SLACK) continue;
    const arc = arcFromBulge(wire[i].p, wire[(i + 1) % wire.length].p, b);
    if (!arc) continue;
    for (const k of [0, 1, 2, 3]) {
      const ang = (k * Math.PI) / 2;
      if (sweepContainsAngle(arc.startAngle, arc.sweep, ang)) {
        pts.push([arc.center[0] + arc.radius * Math.cos(ang), arc.center[1] + arc.radius * Math.sin(ang)]);
      }
    }
  }
  return bounds(pts);
}

function signedBulgeArea(wire) {
  let area = signedArea(wire.map((v) => v.p));
  for (let i = 0; i < wire.length; i++) {
    const b = wire[i].bulge;
    if (!b || Math.abs(b) <= OFFSET_SLACK) continue;
    const arc = arcFromBulge(wire[i].p, wire[(i + 1) % wire.length].p, b);
    if (arc) area += 0.5 * arc.radius * arc.radius * (arc.sweep - Math.sin(arc.sweep));
  }
  return area;
}

// Native SVG path ('M ... L ... A r r 0 largeArc sweep x y ... Z') from a bulge wire.
function bulgeWireToSvgPath(wire, digits = 4) {
  if (!Array.isArray(wire) || wire.length < 2) return '';
  const f = (v) => String(+(Math.round(v * 10 ** digits) / 10 ** digits + 0));
  const parts = ['M' + f(wire[0].p[0]) + ' ' + f(wire[0].p[1])];
  for (let i = 0; i < wire.length; i++) {
    const curr = wire[i], next = wire[(i + 1) % wire.length];
    const arc = arcFromBulge(curr.p, next.p, curr.bulge);
    if (!arc) {
      // The closing Z already draws the final straight edge.
      if (i < wire.length - 1) parts.push('L' + f(next.p[0]) + ' ' + f(next.p[1]));
      continue;
    }
    const r = f(arc.radius);
    const largeArc = Math.abs(curr.bulge) > 1 + OFFSET_SLACK ? 1 : 0;
    const sweepFlag = curr.bulge > 0 ? 1 : 0;
    parts.push(`A${r} ${r} 0 ${largeArc} ${sweepFlag} ${f(next.p[0])} ${f(next.p[1])}`);
  }
  parts.push('Z');
  return parts.join(' ');
}

// Native Canvas 2D path tracing using ctx.arc() for curved bulge segments.
function traceBulgeWire(ctx, wire) {
  if (!ctx || !Array.isArray(wire) || !wire.length) return;
  ctx.beginPath();
  ctx.moveTo(wire[0].p[0], wire[0].p[1]);
  for (let i = 0; i < wire.length; i++) {
    const curr = wire[i], next = wire[(i + 1) % wire.length];
    const arc = arcFromBulge(curr.p, next.p, curr.bulge);
    if (arc) ctx.arc(arc.center[0], arc.center[1], arc.radius, arc.startAngle, arc.endAngle, curr.bulge < 0);
    else if (i < wire.length - 1) ctx.lineTo(next.p[0], next.p[1]);
  }
  ctx.closePath();
}

// Sagitta-adaptive polygonization guaranteeing mid-chord deviation δ <= maxSagitta inches at any radius.
function tessellateBulgeWire(wire, maxSagitta = 0.001) {
  if (!Array.isArray(wire) || !wire.length) return [];
  const tol = Number.isFinite(maxSagitta) && maxSagitta > 1e-6 ? maxSagitta : 0.001;
  const pts = [];
  for (let i = 0; i < wire.length; i++) {
    const curr = wire[i], next = wire[(i + 1) % wire.length], b = curr.bulge || 0;
    pts.push([curr.p[0], curr.p[1]]);
    if (Math.abs(b) > OFFSET_SLACK) {
      const arc = arcFromBulge(curr.p, next.p, b);
      if (arc && arc.radius > tol) {
        const maxHalfStep = Math.acos(Math.max(-1, Math.min(1, 1 - tol / arc.radius)));
        const steps = Math.min(512, Math.max(2, Math.ceil(Math.abs(arc.sweep) / (2 * Math.max(1e-4, maxHalfStep)))));
        for (let k = 1; k < steps; k++) {
          const ang = arc.startAngle + (arc.sweep * k) / steps;
          pts.push([arc.center[0] + arc.radius * Math.cos(ang), arc.center[1] + arc.radius * Math.sin(ang)]);
        }
      }
    }
  }
  return pts;
}

function lineCircleNearest(line, center, radius, nearPt) {
  const rel = minus(line.p, center);
  const bProj = dot(rel, line.u);
  const cVal = dot(rel, rel) - radius * radius;
  const disc = bProj * bProj - cVal;
  if (disc < -1e-7) return null;
  const sq = Math.sqrt(Math.max(0, disc));
  const p1 = plus(line.p, times(line.u, -bProj - sq));
  const p2 = plus(line.p, times(line.u, -bProj + sq));
  return dist(p1, nearPt) <= dist(p2, nearPt) ? p1 : p2;
}

function bulgeBetweenOnCircle(p0, p1, center, sweepSign) {
  const a0 = Math.atan2(p0[1] - center[1], p0[0] - center[0]);
  const a1 = Math.atan2(p1[1] - center[1], p1[0] - center[0]);
  let dTheta = a1 - a0;
  if (sweepSign > 0) {
    while (dTheta <= OFFSET_SLACK) dTheta += TWO_PI;
    if (dTheta >= TWO_PI - OFFSET_SLACK) return 0;
  } else {
    while (dTheta >= -OFFSET_SLACK) dTheta -= TWO_PI;
    if (dTheta <= -TWO_PI + OFFSET_SLACK) return 0;
  }
  return Math.tan(dTheta / 4);
}

// The sign of the wire sets the outside. A concave arc loses radius.
function offsetWireEdge({ p: p0, bulge = 0 }, { p: p1 }, distance, sign) {
  if (Math.abs(bulge) <= OFFSET_SLACK) {
    const edge = offsetLine(p0, p1, distance, sign);
    return { ...edge, kind: 'line', p0, tStart: edge.line.u, tEnd: edge.line.u };
  }
  const arc = arcFromBulge(p0, p1, bulge);
  if (!arc) return null;
  const newR = arc.radius + (sign * bulge > 0 ? distance : -distance);
  if (!(newR > OFFSET_SLACK)) return null;
  const sweepSign = Math.sign(bulge);
  const tangent = ([x, y]) => unit([sweepSign * (arc.center[1] - y), sweepSign * (x - arc.center[0])]);
  return { kind: 'arc', p0, arc, center: arc.center, newR, sweepSign, tStart: tangent(p0), tEnd: tangent(p1) };
}

// A line meeting an arc can form a cusp (as in a full-radius Drunkard’s
// Path). Keep the flat perpendicular to the bisector and preserve which
// end of the flat meets the arc, including on a mirrored template.
function lineArcCorner(prev, curr, distance, sign) {
  const lineFirst = prev.kind === 'line';
  const line = (lineFirst ? prev : curr).offset, arc = lineFirst ? curr : prev;
  const v = curr.p0, incoming = prev.tEnd, outgoing = curr.tStart;
  const cosine = dot(incoming, outgoing), cusp = cosine < -0.999999;
  const outward = cross(incoming, outgoing) * sign > 0;
  const tooLong = 1 / Math.sqrt((1 + cosine) / 2) > OFFSET_MITRE_LIMIT + OFFSET_SLACK;
  if (!cusp && !(outward && tooLong)) {
    const hit = lineCircleNearest(line, arc.center, arc.newR, v);
    return hit && cornerAt(hit);
  }
  const bisector = cusp ? incoming : unit(minus(incoming, outgoing));
  const flat = { p: plus(v, times(bisector, distance)), u: [-bisector[1], bisector[0]] };
  if (Math.abs(cross(line.u, flat.u)) <= OFFSET_SLACK) return null;
  const onLine = lineCrossing(line, flat);
  const onArc = lineCircleNearest(flat, arc.center, arc.newR, v);
  if (!onArc) return null;
  return lineFirst ? flatCorner(onLine, onArc) : flatCorner(onArc, onLine);
}

function wireCorner(prev, curr, distance, sign) {
  if (prev.kind !== curr.kind) return lineArcCorner(prev, curr, distance, sign);
  if (curr.kind === 'line') {
    const corner = offsetCorner(prev, curr, distance, sign);
    return corner.isFacing ? null : corner;
  }
  // Adjacent arcs must belong to the same circle.
  if (dist(prev.center, curr.center) > 1e-5 || Math.abs(prev.newR - curr.newR) > 1e-5) return null;
  const radial = unit(minus(curr.p0, curr.center));
  return cornerAt(plus(curr.center, times(radial, curr.newR)));
}

function joinWireEdges(prims, corners, distance) {
  const n = prims.length;
  const outWire = [];
  const notches = [];
  const notchLen = Math.min(DEFAULT_NOTCH_LENGTH, 0.6 * distance);
  for (let i = 0; i < n; i++) {
    const c = corners[i], nextC = corners[(i + 1) % n], prim = prims[i];
    if (c.points.length === 2) outWire.push({ p: c.points[0], bulge: 0 });
    if (prim.kind === 'line') {
      if (dot(minus(nextC.enter, c.leave), prim.line.u) <= OFFSET_SLACK) return null;
      outWire.push({ p: c.leave, bulge: 0 });
    } else {
      const newBulge = bulgeBetweenOnCircle(c.leave, nextC.enter, prim.center, prim.sweepSign);
      if (!newBulge || Math.abs(newBulge) <= OFFSET_SLACK) return null;
      outWire.push({ p: c.leave, bulge: newBulge });
      const cutMid = arcMidpoint(c.leave, nextC.enter, newBulge);
      const inward = unit(minus(prim.arc.mid, cutMid));
      notches.push([cutMid, plus(cutMid, times(inward, notchLen))]);
    }
  }
  return { wire: outWire, flats: corners.filter(c => c.isFlat).length, notches };
}

// Exact analytical outward parallel offset of a bulge wire by seam distance, returning { wire, flats, notches } or null.
function offsetBulgeWire(wire, distance) {
  if (!Array.isArray(wire) || wire.length < 2) return null;
  if (!(typeof distance === 'number' && Number.isFinite(distance) && distance > OFFSET_SLACK)) return null;
  const area = signedBulgeArea(wire);
  if (!(Math.abs(area) > OFFSET_SLACK)) return null;
  const sign = Math.sign(area);
  const n = wire.length;

  const edges = wire.map((edge, i) => offsetWireEdge(edge, wire[(i + 1) % n], distance, sign));
  if (edges.includes(null)) return null;
  const corners = edges.map((edge, i) => wireCorner(edges[(i + n - 1) % n], edge, distance, sign));
  if (corners.includes(null)) return null;
  return joinWireEdges(edges, corners, distance);
}

export { M };
export const geo = {
  dot,
  cross,
  cross3,
  dist,
  unit,
  bounds,
  normalize,
  round,
  roundWithoutMinusZero,
  normAngle,
  rotateAround,
  polygonPath,
  pointInPolygon,
  boxHits,
  snapTargets,
  nearestSnap,
  polygonArea,
  signedArea,
  isSimplePolygon,
  offsetOutline,
  OFFSET_MITRE_LIMIT,
  BULGE_90,
  BULGE_60,
  bulgeFromSweep,
  arcMidpoint,
  arcFromBulge,
  isCurved,
  shapeBulgeWire,
  transformBulgeWire,
  bulgeWireBounds,
  signedBulgeArea,
  bulgeWireToSvgPath,
  traceBulgeWire,
  tessellateBulgeWire,
  offsetBulgeWire,
  SHAPE_TYPES,
  isBuiltInType,
  MIN_SHAPE_COUNT,
  MAX_SHAPE_COUNT,
  MAX_COORDINATE,
  MAX_PIECE_SCALE,
  MAX_OUTLINE_POINTS,
  isCoordinate,
  IDENTIFIER,
  isIdentifier,
  isPrototypeName,
  isPlainObject,
  typedShape,
  buildShape,
  designShape,
  designShapesById,
  shapeParams,
  sameOutline,
  sameOutlineFromAnyCorner,
  pieceScale,
  pieceMatrix,
  pieceWorldPoints,
  pieceWorldGeometry,
  pieceWorldBounds,
  reachesOutside,
  includePieceBounds,
  shapeBounds,
  fabricTile,
  fabricMatrix,
};
