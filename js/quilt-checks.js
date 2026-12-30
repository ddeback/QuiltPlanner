/* Quilt checks: missing shapes and fabric, stacked, overlapping and outside pieces, uncovered area,
   pieces too small to cut. Lengths are in inches. */

import { cutPlan } from './cut-plan.js';
import { geo, M } from './geometry.js';
import { measurements } from './measurements.js';

const NEAR = 0.01;         // world points this close count as the same point
const BUCKET = 10;         // duplicate buckets: box corners rounded to 1/BUCKET inch

const plural = (n, one, many) => (n === 1 ? one : many.replace('N', n));

function check(kind, level, pieceIds, fabricIds, text) {
  return { kind, level, pieceIds, fabricIds, text };
}

// The fabrics of these items, each once in first-seen order; null for "no fabric".
function fabricsOf(items, fabricIds) {
  const seen = new Set();
  for (const it of items) seen.add(fabricIds.has(it.piece.fabricId) ? it.piece.fabricId : null);
  return [...seen];
}

// Splits the pieces into those whose shape can be read and those it cannot.
function prepare(state) {
  // Keep the published library record for identity. Calculate a precise
  // design outline once per used shape, then clean it at each placed scale.
  const shapes = new Map((state.shapes || []).map(shape => [shape.id, { shape, design: null, byScale: null }]));
  const readable = [], unreadable = [];
  for (const piece of state.pieces || []) {
    const entry = shapes.get(piece.shapeId);
    if (!entry) { unreadable.push({ piece }); continue; }
    const scale = geo.pieceScale(piece);
    const design = entry.design ??= geo.designShape(entry.shape);
    const byScale = entry.byScale ??= new Map();
    if (!byScale.has(scale)) byScale.set(scale, cutPlan.cleanOutline(design.points, scale));
    const outline = byScale.get(scale);
    if (!outline) { unreadable.push({ piece }); continue; }
    const points = geo.pieceWorldPoints(piece, design);
    const { box, circle, wire } = geo.pieceWorldGeometry(piece, design, points);
    readable.push({ piece, shape: entry.shape, design, points, outline, scale, box, circle, wire });
  }
  return { readable, unreadable };
}

function missingShape(unreadable, fabricIds) {
  if (!unreadable.length) return null;
  return check('missingShape', 'warn', unreadable.map((it) => it.piece.id), fabricsOf(unreadable, fabricIds),
    plural(unreadable.length, '1 piece has a missing or unreadable shape and is left out', 'N pieces have a missing or unreadable shape and are left out'));
}

function noFabric(items, fabricIds) {
  const bare = items.filter((it) => !fabricIds.has(it.piece.fabricId));
  if (!bare.length) return null;
  return check('noFabric', 'warn', bare.map((it) => it.piece.id), [null], plural(bare.length, '1 piece has no fabric', 'N pieces have no fabric'));
}

function eachPointNear(a, b) {
  return a.every(([x, y]) => b.some(([u, v]) => Math.abs(x - u) <= NEAR && Math.abs(y - v) <= NEAR));
}

// A small gap can come from subtracting two large world coordinates.
const magnitude = box => Math.max(Math.abs(box.minX), Math.abs(box.minY), Math.abs(box.maxX), Math.abs(box.maxY));
const beyondNear = (gap, a, b) => gap > NEAR &&
  !measurements.sameCalculated(gap, NEAR, Math.max(magnitude(a.box), magnitude(b.box)));

function isStacked(a, b) {
  if (a.circle || b.circle) {
    if (!a.circle || !b.circle) return false;
    const [x, y] = a.circle.center, [u, v] = b.circle.center;
    // Maximum discrepancy of corresponding extrema on either axis.
    const diff = Math.max(Math.abs(x - u), Math.abs(y - v)) + Math.abs(a.circle.radius - b.circle.radius);
    return !beyondNear(diff, a, b);
  }
  if (a.points.length !== b.points.length) return false;
  const p = a.box, q = b.box;
  if (Math.abs(p.minX - q.minX) > NEAR || Math.abs(p.minY - q.minY) > NEAR || Math.abs(p.maxX - q.maxX) > NEAR || Math.abs(p.maxY - q.maxY) > NEAR) return false;
  return eachPointNear(a.points, b.points) && eachPointNear(b.points, a.points);
}

// Groups pieces lying exactly on top of each other. Returns, for each item, the index of the
// first item of its stack (its own index when it is first or alone).
function stacks(items) {
  const first = items.map((_, i) => i);
  const root = (i) => { while (first[i] !== i) i = first[i] = first[first[i]]; return i; };
  const buckets = new Map();
  const keyOf = (kx, ky) => kx + ',' + ky;
  items.forEach((it, i) => {
    const kx = Math.round(it.box.minX * BUCKET), ky = Math.round(it.box.minY * BUCKET);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      for (const j of buckets.get(keyOf(kx + dx, ky + dy)) || []) {
        if (!isStacked(items[j], it)) continue;
        const a = root(i), b = root(j);
        if (a !== b) first[Math.max(a, b)] = Math.min(a, b);
      }
    }
    const key = keyOf(kx, ky);
    if (buckets.has(key)) buckets.get(key).push(i); else buckets.set(key, [i]);
  });
  return items.map((_, i) => root(i));
}

function duplicate(items, stackOf, fabricIds) {
  const extra = items.filter((_, i) => stackOf[i] !== i);
  if (!extra.length) return null;
  return check('duplicate', 'warn', extra.map((it) => it.piece.id), fabricsOf(extra, fabricIds),
    plural(extra.length, '1 piece sits exactly on top of another piece and is counted twice', 'N pieces sit exactly on top of other pieces and are counted twice'));
}

const reachesOutside = (box, w, h) => geo.reachesOutside(box, w, h, NEAR);

function outside(items, w, h, fabricIds) {
  const out = items.filter((it) => reachesOutside(it.box, w, h));
  if (!out.length) return null;
  return check('outside', 'warn', out.map((it) => it.piece.id), fabricsOf(out, fabricIds),
    plural(out.length, '1 piece reaches outside the quilt. Backing, binding and batting are sized to include it.',
      'N pieces reach outside the quilt. Backing, binding and batting are sized to include them.'));
}

// ---- overlaps: true outlines, split into convex parts, clipped against each other ----
const LARGE_CELLS = 4096;  // a piece whose box spans more cells than this skips the grid

const cross = geo.cross3;

// Collinear corners (a cross product near zero next to the edge lengths) count as neither turn.
function turn(o, a, b) {
  const c = cross(o, a, b);
  return Math.abs(c) <= 1e-9 * Math.hypot(a[0] - o[0], a[1] - o[1]) * Math.hypot(b[0] - a[0], b[1] - a[1]) ? 0 : Math.sign(c);
}

function isConvex(points, sign) {
  const n = points.length;
  for (let i = 0; i < n; i++) if (turn(points[(i + n - 1) % n], points[i], points[(i + 1) % n]) === -sign) return false;
  return true;
}

function inTriangle(p, a, b, c, sign) {
  return sign * cross(a, b, p) >= 0 && sign * cross(b, c, p) >= 0 && sign * cross(c, a, p) >= 0;
}

// Ear clipping: the outline as triangles of point indices.
function triangles(points, sign) {
  const left = points.map((_, i) => i), out = [];
  while (left.length > 3) {
    let cut = -1;
    for (let k = 0; k < left.length && cut < 0; k++) {
      const ia = left[(k + left.length - 1) % left.length], ib = left[k], ic = left[(k + 1) % left.length];
      const t = turn(points[ia], points[ib], points[ic]);
      if (t === 0) { cut = k; continue; }   // a straight corner adds no area: drop it
      if (t !== sign) continue;
      const blocked = left.some((j) => j !== ia && j !== ib && j !== ic && inTriangle(points[j], points[ia], points[ib], points[ic], sign));
      if (!blocked) { out.push([ia, ib, ic]); cut = k; }
    }
    if (cut < 0) { out.push([left[left.length - 1], left[0], left[1]]); cut = 0; }   // a corrupt outline: cut on regardless
    left.splice(cut, 1);
  }
  out.push(left);
  return out;
}

// A shape's convex parts as index lists into its clean outline: one part when it is convex.
function convexParts(points) {
  const sign = Math.sign(geo.signedArea(points));
  const parts = isConvex(points, sign) ? [points.map((_, i) => i)] : triangles(points, sign);
  return { points, parts };
}

// A disk is already convex. Split polygon outlines only when first needed.
function worldParts(it, other, partsByOutline) {
  if (it.circle) return [it];
  if (it.wire && other.circle) {
    // Near an arc's endpoints the straight sides can clip the contact.
    // Refine in placed inches, independently of the display and source scale.
    if (it.refined) return it.refined;
    const world = geo.tessellateBulgeWire(it.wire, NEAR / 20);
    it.refined = placedParts(convexParts(world).parts, world);
    return it.refined;
  }
  if (it.parts) return it.parts;
  let local = partsByOutline.get(it.outline);
  if (!local) partsByOutline.set(it.outline, (local = convexParts(it.outline)));
  const m = geo.pieceMatrix(it.piece, it.design);
  const world = local.points.map((p) => M.apply(m, p));
  it.parts = placedParts(local.parts, world);
  return it.parts;
}

function placedParts(parts, world) {
  return parts.map(idx => { const pts = idx.map(i => world[i]); return { pts, box: geo.bounds(pts) }; });
}

// Sutherland–Hodgman: the part of convex polygon `subject` inside convex polygon `clip`.
function clipConvex(subject, clip) {
  const sign = Math.sign(geo.signedArea(clip));
  let out = subject;
  for (let i = 0, j = clip.length - 1; i < clip.length && out.length; j = i++) {
    const a = clip[j], b = clip[i], input = out;
    out = [];
    for (let k = 0, l = input.length - 1; k < input.length; l = k++) {
      const p = input[l], q = input[k], dp = sign * cross(a, b, p), dq = sign * cross(a, b, q);
      if (dp >= 0) out.push(p);
      if ((dp >= 0) !== (dq >= 0)) { const t = dp / (dp - dq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
    }
  }
  return out;
}

// The narrowest width of a convex polygon, measured across each of its edges.
function minWidth(points) {
  let best = 0, found = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const ex = points[i][0] - points[j][0], ey = points[i][1] - points[j][1], len = Math.hypot(ex, ey);
    if (len < 1e-12) continue;
    const nx = -ey / len, ny = ex / len;
    let lo = Infinity, hi = -Infinity;
    for (const [x, y] of points) { const d = x * nx + y * ny; if (d < lo) lo = d; if (d > hi) hi = d; }
    if (!found || hi - lo < best) { best = hi - lo; found = true; }
  }
  return best;
}

const boxesMeet = (a, b) => a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY;

// Clip each edge of a convex part to the disk. Work relative to the centre
// so its arc contributes a circular sector and each straight span a triangle.
function clipToCircle({ center: [cx, cy], radius: r }, points) {
  const local = points.map(([x, y]) => [x - cx, y - cy]);
  const sign = Math.sign(geo.signedArea(local));
  const sector = (a, b) => r * r * Math.atan2(geo.cross(a, b), geo.dot(a, b));
  const edges = [], ends = [];
  let twiceArea = 0;
  for (let i = 0, j = local.length - 1; i < local.length; j = i++) {
    const a = local[j], b = local[i], u = geo.unit([b[0] - a[0], b[1] - a[1]]);
    const normal = [sign * u[1], -sign * u[0]], limit = geo.dot(normal, a);
    if (limit <= -r) return null;
    edges.push({ normal, limit });
    // The chord extends equally far in each direction from the perpendicular foot.
    const half = Math.sqrt(Math.max(0, (r - limit) * (r + limit)));
    const start = geo.dot(a, u), end = geo.dot(b, u);
    if (!half || start >= half || end <= -half) {
      twiceArea += sector(a, b);
      continue;
    }
    const p = start < -half ? [a[0] - u[0] * (half + start), a[1] - u[1] * (half + start)] : a;
    const q = end > half ? [b[0] + u[0] * (half - end), b[1] + u[1] * (half - end)] : b;
    ends.push(p, q);
    twiceArea += sector(a, p) + geo.cross(p, q) + sector(q, b);
  }
  if (!ends.length && edges.some(edge => edge.limit < 0)) return null;

  // Furthest projection is on the arc if the extreme point lies inside
  // every half-plane. Otherwise one of the clipped endpoints attains it.
  function support(n) {
    if (edges.every(({ normal, limit }) => r * geo.dot(normal, n) <= limit)) return r;
    let furthest = -Infinity;
    for (const p of ends) furthest = Math.max(furthest, geo.dot(n, p));
    return furthest;
  }
  // Minimum width occurs at a straight edge normal or between an arc
  // and a vertex on the same radius. A whole disk spans its diameter.
  const span = ([x, y]) => support([x, y]) + support([-x, -y]);
  let width = 2 * r;
  for (const { normal } of edges) width = Math.min(width, span(normal));
  for (const p of local) {
    const d = Math.hypot(...p);
    if (d > 0 && d < r) width = Math.min(width, span(geo.unit(p)));
  }
  const box = { minX: cx - support([-1, 0]), maxX: cx + support([1, 0]),
    minY: cy - support([0, -1]), maxY: cy + support([0, 1]) };
  // At a tangent nearly equal sectors can cancel imperfectly. Bound the
  // area by the minimum width times the diagonal of the enclosing box.
  const diagonal = Math.hypot(box.maxX - box.minX, box.maxY - box.minY);
  return { width, area: Math.min(Math.abs(twiceArea) / 2, Math.max(0, width) * diagonal), box };
}

function intersectParts(a, b) {
  if (a.circle) return clipToCircle(a.circle, b.pts);
  if (b.circle) return clipToCircle(b.circle, a.pts);
  const points = clipConvex(a.pts, b.pts);
  if (points.length < 3) return null;
  return { width: minWidth(points), area: geo.polygonArea(points), box: geo.bounds(points) };
}

// The other built-in curves each have one quarter arc. A disk approaches
// a sector from outside its circle and a Drunkard's Path from inside it.
function diskOnArc(disk, other) {
  const { wire } = other;
  const i = wire.findIndex(edge => edge.bulge);
  const arc = geo.arcFromBulge(wire[i].p, wire[(i + 1) % wire.length].p, wire[i].bulge);
  if (!arc) return null;
  const { center, radius } = disk.circle, [x, y] = arc.center;
  const distance = geo.dist(center, arc.center);
  const inward = other.design.type === 'quarterCircle' ? 1 : -1;
  const depth = radius + inward * (arc.radius - distance);
  if (!beyondNear(depth, disk, other)) return false;

  // Prove the overlap by fitting a NEAR-wide disk just inside the arc.
  // Its centre must clear the square's edges, even after a reflection.
  const half = NEAR / 2, reach = arc.radius - inward * half;
  if (!distance || Math.abs(distance - reach) >= radius - half) return null;
  const size = geo.shapeBounds(other.design).w * other.scale;
  for (const [u, v] of [arc.p0, arc.p1]) {
    const projection = ((center[0] - x) * (u - x) + (center[1] - y) * (v - y)) / (distance * arc.radius);
    const offset = reach * projection;
    if (offset <= half || offset >= size - half) return null;
  }
  return true;
}

// Deeper than NEAR: some clipped part is wider than NEAR, or, when the overlap is split over
// several parts, its area over the diagonal of its box (a mean thickness) is.
function outlinesOverlap(a, b, partsByOutline) {
  if (a.circle && b.circle) {
    // The lens is narrowest along the line of centres. A contained
    // circle contributes at most its own diameter.
    const sum = a.circle.radius + b.circle.radius;
    const depth = Math.min(2 * a.circle.radius, 2 * b.circle.radius, sum - geo.dist(a.circle.center, b.circle.center));
    return beyondNear(depth, a, b);
  }
  if (a.circle && b.wire || b.circle && a.wire) {
    const contact = a.circle ? diskOnArc(a, b) : diskOnArc(b, a);
    if (contact !== null) return contact;
  }
  const first = worldParts(a, b, partsByOutline), second = worldParts(b, a, partsByOutline);
  let area = 0, minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const pa of first) {
    for (const pb of second) {
      if (!boxesMeet(pa.box, pb.box)) continue;
      const common = intersectParts(pa, pb);
      if (!common) continue;
      if (a.circle || b.circle) {
        if (beyondNear(common.width, a, b)) return true;
        if (first.length === 1 && second.length === 1) return false;
      } else if (common.width > NEAR) return true;
      area += common.area;
      const { box } = common;
      minX = Math.min(minX, box.minX); minY = Math.min(minY, box.minY); maxX = Math.max(maxX, box.maxX); maxY = Math.max(maxY, box.maxY);
    }
  }
  return area > NEAR * Math.hypot(maxX - minX, maxY - minY);
}

function median(values) {
  const sorted = Float64Array.from(values).sort();
  return sorted.length ? sorted[sorted.length >> 1] : 0;
}

// Candidate pairs come from a grid of buckets; boxes are shrunk by NEAR / 2 a side first, since
// boxes meeting by NEAR or less cannot hold an overlap deeper than that.
function overlappingItems(items, skipPair) {
  const half = NEAR / 2;
  const boxes = items.map(({ box }) => ({ minX: box.minX + half, minY: box.minY + half, maxX: box.maxX - half, maxY: box.maxY - half }));
  const cell = Math.max(1, median(items.map(({ box }) => Math.max(box.w, box.h))));
  const partsByOutline = new Map(), hit = new Uint8Array(items.length), buckets = new Map(), large = [];
  const test = (i, j) => {
    if ((hit[i] && hit[j]) || skipPair(i, j) || !boxesMeet(boxes[i], boxes[j])) return;
    if (outlinesOverlap(items[i], items[j], partsByOutline)) hit[i] = hit[j] = 1;
  };
  boxes.forEach((b, i) => {
    if (b.maxX <= b.minX || b.maxY <= b.minY) return;   // thinner than NEAR: cannot overlap deeper than that
    const x0 = Math.floor(b.minX / cell), x1 = Math.floor(b.maxX / cell), y0 = Math.floor(b.minY / cell), y1 = Math.floor(b.maxY / cell);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > LARGE_CELLS) { large.push(i); return; }
    // counted by offset: past 2^53 cells, cx + 1 is cx, and a loop on the cell number would never end
    for (let dx = 0; dx <= x1 - x0; dx++) for (let dy = 0; dy <= y1 - y0; dy++) {
      const cx = x0 + dx, cy = y0 + dy, key = cx + ',' + cy, list = buckets.get(key);
      // each pair is tested once: in the cell holding the top-left corner of where its boxes meet
      for (const j of list || []) {
        if (Math.floor(Math.max(b.minX, boxes[j].minX) / cell) === cx && Math.floor(Math.max(b.minY, boxes[j].minY) / cell) === cy) test(j, i);
      }
      if (list) list.push(i); else buckets.set(key, [i]);
    }
  });
  const isLarge = new Set(large);
  for (const i of large) for (let j = 0; j < items.length; j++) if (j !== i && (!isLarge.has(j) || j > i)) test(i, j);
  return items.filter((_, i) => hit[i]);
}

// A proposed view already replaces any moved grid. Compare only across the two
// sets, including stacks, so Show can select neighbors in the original quilt.
function overlapWith(view, isProposed) {
  const { readable, unreadable } = prepare(view);
  const proposed = readable.map(({ piece }) => Boolean(isProposed(piece)));
  const pieceIds = [], proposedIds = [], unreadableIds = unreadable.map(({ piece }) => piece.id);
  if (proposed.includes(true) && proposed.includes(false)) {
    const hits = overlappingItems(readable, (i, j) => proposed[i] === proposed[j]);
    for (const { piece } of hits) (isProposed(piece) ? proposedIds : pieceIds).push(piece.id);
  }
  return { pieceIds, proposedIds, unreadableIds };
}

function overlap(both, fabricIds) {
  if (!both.length) return null;
  return check('overlap', 'info', both.map((it) => it.piece.id), fabricsOf(both, fabricIds),
    `${both.length} pieces overlap. Appliqué on top is expected; otherwise the amounts may be high.`);
}

// Sweep left to right. A segment tree over the sorted y coordinates keeps
// the covered height between consecutive x events, counting each span once
// even when several patches share it. O(n log n) time, O(n) storage.
function rectangleUnion(events) {
  if (!events.length) return 0;
  const ys = [...new Set(events.flatMap(({ top, bottom }) => [top, bottom]))].sort((a, b) => a - b);
  const index = new Map(ys.map((y, i) => [y, i]));
  const layers = new Int32Array(4 * ys.length), lengths = new Float64Array(4 * ys.length);
  function update(node, start, end, top, bottom, delta) {
    if (top <= start && bottom >= end) layers[node] += delta;
    else {
      const middle = Math.floor((start + end) / 2);
      if (top < middle) update(node * 2, start, middle, top, bottom, delta);
      if (bottom > middle) update(node * 2 + 1, middle, end, top, bottom, delta);
    }
    lengths[node] = layers[node] ? ys[end] - ys[start]
      : end - start === 1 ? 0 : lengths[node * 2] + lengths[node * 2 + 1];
  }
  let area = 0, previous = 0;
  for (const { x, top, bottom, delta } of events.sort((a, b) => a.x - b.x)) {
    area += (x - previous) * lengths[1];
    update(1, 0, ys.length - 1, index.get(top), index.get(bottom), delta);
    previous = x;
  }
  return area;
}

// Test the placed outline, not the name of its library shape. Allow only
// floating-point noise from quarter turns, never the overlap tolerance.
function axisRectangle(points, box) {
  if (points.length < 4) return false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    if (Math.abs(points[i][0] - points[j][0]) > 1e-9 && Math.abs(points[i][1] - points[j][1]) > 1e-9) return false;
  }
  // Drawn rectangles can have extra points on a straight side. An L shape
  // also has only horizontal and vertical edges, but does not fill its box.
  return points.length === 4 || Math.abs(geo.polygonArea(points) - box.w * box.h) < 1e-9;
}

function inspect(state) {
  const { readable, unreadable } = prepare(state), stackOf = stacks(readable);
  const overlapping = overlappingItems(readable, (i, j) => stackOf[i] === stackOf[j]);
  return { readable, unreadable, stackOf, overlapping };
}

// Rectangles are clipped to the canvas before union. Other outlines can
// contribute at most their own area. Where these overlap or cross an edge,
// only the lower bound on missing area is known. A full rectangle underneath
// appliqué still proves coverage regardless of the shapes above it.
function coverageOf({ readable, unreadable, stackOf, overlapping }, w, h, edgeSlack = 0) {
  const events = [], hits = new Set(overlapping);
  let otherArea = 0, uncertain = unreadable.length > 0, hasOverlap = hits.size > 0;
  readable.forEach(({ points, design: shape, box, scale }, i) => {
    const stacked = stackOf[i] !== i;
    if (stacked) hasOverlap = true;
    if (!axisRectangle(points, box)) {
      const curved = geo.isCurved(shape);
      const wire = curved && geo.shapeBulgeWire(shape);
      const area = wire ? Math.abs(geo.signedBulgeArea(wire)) : geo.polygonArea(shape.points);
      otherArea += area * scale * scale;
      if (curved || stacked || hits.has(readable[i]) || reachesOutside(box, w, h)) uncertain = true;
      return;
    }
    const left = Math.max(0, box.minX - edgeSlack), right = Math.min(w, box.maxX + edgeSlack);
    const top = Math.max(0, box.minY - edgeSlack), bottom = Math.min(h, box.maxY + edgeSlack);
    if (left < right && top < bottom) events.push({ x: left, top, bottom, delta: 1 }, { x: right, top, bottom, delta: -1 });
  });
  const remaining = w * h - rectangleUnion(events);
  const minimumGap = unreadable.length ? 0 : Math.max(0, remaining - otherArea);
  return { minimumGap, uncertain: uncertain && remaining > cutPlan.tolerance, hasOverlap };
}

const coverage = (state, w, h) => coverageOf(inspect(state), w, h);
const coverageNote = 'Check for gaps by eye. The area covered by these outlines cannot be measured exactly.';

// Resize rounds each patch centre to 0.0001″. Allow half a step on each
// rectangle edge before measuring gaps so a dense grid's tiny seams do
// not add up to a hole. Overlaps and outside edges use the original boxes.
function blockCoverage({ parts, width, height }, shapes) {
  const checked = inspect({ pieces: parts, shapes });
  const { minimumGap, hasOverlap, uncertain } = coverageOf(checked, width, height, 0.00005);
  const outside = checked.readable.some(({ box }) => reachesOutside(box, width, height));
  return { minimumGap, hasOverlap, outside, uncertain: uncertain || checked.unreadable.length > 0 };
}

function uncovered(checked, w, h, settings) {
  if (settings.copies > 1) return null;
  const { minimumGap, uncertain } = coverageOf(checked, w, h);
  const n = Math.floor(minimumGap + cutPlan.tolerance);
  if (n < 1) return uncertain ? check('coverageUnknown', 'info', [], [], coverageNote) : null;
  return check('uncovered', 'info', [], [], `At least ${n} sq in of the quilt has no piece on it, so no fabric is listed for that area.` +
    (uncertain ? ' ' + coverageNote : ''));
}

function tooSmall(items, settings, fabricIds) {
  const min = 2 * settings.seam;
  const small = items.filter((it) => {
    const b = geo.shapeBounds(it.design);
    return b.w * it.scale < min || b.h * it.scale < min;
  });
  if (!small.length) return null;
  return check('tooSmall', 'info', small.map((it) => it.piece.id), fabricsOf(small, fabricIds),
    plural(small.length, '1 piece is smaller than its seam allowances', 'N pieces are smaller than their seam allowances'));
}


// ---- Piecing & textile-physics advisories (R23): valence >= 6 swirl hubs, Y-seams, and seam-density wave ----
const SWIRL_MIN_PIECES = 6;
const Y_SEAM_COLINEAR_DEG = 1.8;
const WAVE_MIN_SPAN = 16;
const WAVE_MIN_SEAMS = 8;
const WAVE_DENSITY_PER_24 = 8 / 24; // >= 8 perpendicular seams per 24″ shared span

function normDeg360(deg) {
  return ((deg % 360) + 360) % 360;
}

function angleDiffDeg(a, b) {
  const d = Math.abs(normDeg360(a - b));
  return d > 180 ? 360 - d : d;
}

function pointSegmentDist(pt, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], len2 = dx * dx + dy * dy;
  if (len2 <= 1e-12) return { d: Infinity, t: 0 };
  const t = ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / len2;
  if (t <= NEAR / Math.sqrt(len2) || t >= 1 - NEAR / Math.sqrt(len2)) return { d: Infinity, t };
  return { d: Math.hypot(pt[0] - (a[0] + t * dx), pt[1] - (a[1] + t * dy)), t };
}

// All three searches visit buckets left to right, top to bottom, so
// coincident vertices keep the same representative in piece order.
function seamIndex(step) {
  const buckets = new Map();
  function* keys({ minX, minY, maxX, maxY }) {
    const x = Math.floor(minX / step), y = Math.floor(minY / step);
    const cols = Math.floor(maxX / step) - x, rows = Math.floor(maxY / step) - y;
    for (let dx = 0; dx <= cols; dx++) {
      for (let dy = 0; dy <= rows; dy++) yield (x + dx) + ',' + (y + dy);
    }
  }
  function put(box, value) {
    for (const key of keys(box)) {
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(value);
    }
  }
  function* near(box) {
    for (const key of keys(box)) {
      const bucket = buckets.get(key);
      if (bucket) yield* bucket;
    }
  }
  return { put, near };
}

function seamBox(a, b = a, margin = NEAR) {
  return {
    minX: Math.min(a[0], b[0]) - margin, maxX: Math.max(a[0], b[0]) + margin,
    minY: Math.min(a[1], b[1]) - margin, maxY: Math.max(a[1], b[1]) + margin,
  };
}

function vertexAt(index, clusters, pt) {
  for (const cluster of index.near(seamBox(pt))) {
    if (geo.dist(cluster.pt, pt) <= NEAR) return cluster;
  }
  const cluster = { pt, entries: new Map(), rays: [], sectorSum: 0 };
  clusters.push(cluster);
  index.put(seamBox(pt, pt, 0), cluster);
  return cluster;
}

function addRay(rays, deg) {
  const d = normDeg360(deg);
  if (!rays.some(r => angleDiffDeg(r, d) <= Y_SEAM_COLINEAR_DEG)) rays.push(d);
}

const direction = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
const curvedPatch = it => geo.isCurved(it.shape);

function registerCorner(cluster, idx, it, prev, next, sign, p) {
  if (cluster.entries.has(idx)) return;
  addRay(cluster.rays, direction(p, prev));
  addRay(cluster.rays, direction(p, next));
  // A reflex corner contributes more than 180 degrees.
  const u = geo.unit([prev[0] - p[0], prev[1] - p[1]]), v = geo.unit([next[0] - p[0], next[1] - p[1]]);
  const angle = Math.atan2(geo.cross(v, u) * sign, geo.dot(v, u)) * 180 / Math.PI;
  cluster.sectorSum += angle <= 0 ? angle + 360 : angle;
  cluster.entries.set(idx, it);
}

// A seam passing through a cluster contributes a half turn. An endpoint
// was already counted as a corner and must not be counted again.
function registerPassingEdges(interior, edges) {
  const index = seamIndex(2);
  for (const c of interior) index.put(seamBox(c.pt, c.pt, 0), c);
  for (const { idx, it, a, b } of edges) {
    const box = seamBox(a, b);
    for (const c of index.near(box)) {
      if (c.entries.has(idx)) continue;
      const [x, y] = c.pt;
      if (x < box.minX || x > box.maxX || y < box.minY || y > box.maxY) continue;
      if (pointSegmentDist(c.pt, a, b).d > NEAR) continue;
      const dir = direction(a, b);
      addRay(c.rays, dir);
      addRay(c.rays, dir + 180);
      c.sectorSum += 180;
      c.entries.set(idx, it);
    }
  }
}

function interiorVertices(items, w, h) {
  // Keep clustering large quilts, omitting the existing expensive T-junction scan.
  const checkT = items.length <= 5000;
  const vertices = seamIndex(0.05), clusters = [], edges = [];
  for (const [idx, it] of items.entries()) {
    if (curvedPatch(it)) continue;
    const pts = cutPlan.cleanOutline(it.points) || it.points, n = pts.length;
    const sign = Math.sign(geo.signedArea(pts)) || 1;
    for (let i = 0; i < n; i++) {
      const prev = pts[(i + n - 1) % n], p = pts[i], next = pts[(i + 1) % n];
      registerCorner(vertexAt(vertices, clusters, p), idx, it, prev, next, sign, p);
      if (checkT) edges.push({ idx, it, a: p, b: next });
    }
  }
  const interior = clusters.filter(({ pt, entries }) =>
    entries.size >= 2 && pt[0] > NEAR && pt[0] < w - NEAR && pt[1] > NEAR && pt[1] < h - NEAR);
  if (checkT && interior.length) registerPassingEdges(interior, edges);
  return interior;
}

function isYSeam({ sectorSum, rays }) {
  if (Math.abs(sectorSum - 360) > 6) return false;
  return !rays.some(a => rays.some(b => Math.abs(angleDiffDeg(a, b) - 180) <= Y_SEAM_COLINEAR_DEG));
}

function vertexTopologyAdvisories(uniqueItems, w, h, settings, fabricIds) {
  if (uniqueItems.length < 2) return [];
  const swirlItems = new Map(), ySeamItems = new Map();
  let swirlHubs = 0, ySeamVertices = 0;
  for (const c of interiorVertices(uniqueItems, w, h)) {
    if (c.entries.size >= SWIRL_MIN_PIECES) {
      swirlHubs++;
      for (const [idx, it] of c.entries) swirlItems.set(idx, it);
    }
    if (isYSeam(c)) {
      ySeamVertices++;
      for (const [idx, it] of c.entries) ySeamItems.set(idx, it);
    }
  }

  const out = [];
  if (swirlHubs > 0) {
    const items = [...swirlItems.values()];
    out.push(check(
      'swirlPress', 'info', items.map((it) => it.piece.id), fabricsOf(items, fabricIds),
      plural(swirlHubs,
        '1 interior seam hub joins 6 or more pieces: swirl-press the final seam intersection to flatten bulk',
        'N interior seam hubs join 6 or more pieces: swirl-press the final seam intersections to flatten bulk')
    ));
  }
  if (ySeamVertices > 0) {
    const items = [...ySeamItems.values()];
    const seamText = cutPlan.formatInches(settings.seam);
    out.push(check(
      'ySeam', 'info', items.map((it) => it.piece.id), fabricsOf(items, fabricIds),
      plural(ySeamVertices,
        '1 interior point meets in a Y-seam with no straight seam through it.',
        'N interior points meet in Y-seams with no straight seam through them.') +
      ` Mark where the seam lines meet, ${seamText} from both raw edges. Stop stitching at the mark (or paper-piece in sections).`
    ));
  }
  return out;
}

// Detects turn-of-cloth border-wave risk where a long unpieced strip/border (>= 16″) abuts >= 9 smaller pieces
// (>= 8 perpendicular seams and >= 8 seams per 24″) along a shared straight boundary line.
function stripColinear(pts) {
  const n = pts.length;
  if (n < 4) return pts;
  const out = [];
  for (let i = 0; i < n; i++) {
    const prev = pts[(i + n - 1) % n], p = pts[i], next = pts[(i + 1) % n];
    const u1 = geo.unit([p[0] - prev[0], p[1] - prev[1]]);
    const u2 = geo.unit([next[0] - p[0], next[1] - p[1]]);
    if (Math.abs(geo.cross(u1, u2)) <= 1e-4 && geo.dot(u1, u2) > 0) continue;
    out.push(p);
  }
  return out.length >= 3 ? out : pts;
}

function straightEdges(items) {
  const index = seamIndex(4), longEdges = [];
  for (const [idx, it] of items.entries()) {
    if (curvedPatch(it)) continue;
    const pts = stripColinear(cutPlan.cleanOutline(it.points) || it.points);
    if (pts.length > 12) continue;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], len = geo.dist(a, b);
      if (len < 0.25) continue;
      const edge = { idx, it, a, b, len, ux: (b[0] - a[0]) / len, uy: (b[1] - a[1]) / len, box: seamBox(a, b) };
      index.put(edge.box, edge);
      if (len >= WAVE_MIN_SPAN) longEdges.push(edge);
    }
  }
  return { index, longEdges };
}

// Project the neighbour onto the length of the strip. Accept either
// polygon winding and ignore neighbours that touch only at an endpoint.
function sharedInterval(edge, other) {
  if (other.idx === edge.idx || !boxesMeet(edge.box, other.box)) return null;
  const { a, ux, uy, len } = edge;
  if (Math.abs(ux * other.ux + uy * other.uy) < 0.999) return null;
  if (Math.abs((other.a[0] - a[0]) * -uy + (other.a[1] - a[1]) * ux) > NEAR) return null;
  const project = p => (p[0] - a[0]) * ux + (p[1] - a[1]) * uy;
  const t0 = project(other.a), t1 = project(other.b);
  const lo = Math.max(0, Math.min(t0, t1)), hi = Math.min(len, Math.max(t0, t1));
  return hi - lo > NEAR * 2 ? { lo, hi } : null;
}

function denseNeighbours(edge, index) {
  const abutters = new Map();
  let start = Infinity, end = -Infinity;
  // An edge can span several buckets, and a piece can have several edges.
  for (const other of new Set(index.near(edge.box))) {
    const shared = sharedInterval(edge, other);
    if (!shared) continue;
    abutters.set(other.idx, other.it);
    start = Math.min(start, shared.lo);
    end = Math.max(end, shared.hi);
  }
  const seams = abutters.size - 1, span = end - start;
  return seams >= WAVE_MIN_SEAMS && span >= WAVE_MIN_SPAN - NEAR && seams / span >= WAVE_DENSITY_PER_24 - 1e-6
    ? abutters : null;
}

function seamDensityWaveAdvisory(uniqueItems, fabricIds) {
  if (uniqueItems.length < WAVE_MIN_SEAMS + 2 || uniqueItems.length > 5000) return null;
  const { index, longEdges } = straightEdges(uniqueItems);
  const flagged = new Map();
  let waveLines = 0;
  for (const edge of longEdges) {
    const neighbours = denseNeighbours(edge, index);
    if (!neighbours) continue;
    waveLines++;
    flagged.set(edge.idx, edge.it);
    for (const [idx, it] of neighbours) flagged.set(idx, it);
  }
  if (!waveLines) return null;
  const items = [...flagged.values()];
  return check(
    'seamWave', 'info', items.map((it) => it.piece.id), fabricsOf(items, fabricIds),
    plural(waveLines,
      '1 long unpieced strip meets a high-seam edge (8+ seams per 24″): measure through the quilt centre and ease to prevent wavy borders',
      'N long unpieced strips meet high-seam edges (8+ seams per 24″): measure through the quilt centre and ease to prevent wavy borders')
  );
}

function advisoriesFromPrepared(readable, stackOf, w, h, settings, fabricIds) {
  const unique = readable.filter((_, i) => stackOf[i] === i);
  const topo = vertexTopologyAdvisories(unique, w, h, settings, fabricIds);
  const wave = seamDensityWaveAdvisory(unique, fabricIds);
  return wave ? [...topo, wave] : topo;
}

function advisories(state, settings) {
  if (!(state.pieces || []).length) return [];
  const fabricIds = new Set((state.fabrics || []).map((f) => f.id));
  const { readable } = prepare(state);
  if (!readable.length) return [];
  const stackOf = stacks(readable);
  return advisoriesFromPrepared(readable, stackOf, state.quilt.width, state.quilt.height, settings, fabricIds);
}

// Checks come back in a fixed order; a quilt with no pieces has none. Pass { advisories: true } to include piecing advisories.
function run(state, settings, options) {
  if (!(state.pieces || []).length) return [];
  const fabricIds = new Set((state.fabrics || []).map((f) => f.id));
  const checked = inspect(state), { readable, unreadable, stackOf, overlapping } = checked;
  const w = state.quilt.width, h = state.quilt.height;
  const base = [
    missingShape(unreadable, fabricIds),
    noFabric(readable, fabricIds),
    duplicate(readable, stackOf, fabricIds),
    outside(readable, w, h, fabricIds),
    overlap(overlapping, fabricIds),
    uncovered(checked, w, h, settings),
    tooSmall(readable, settings, fabricIds),
  ].filter(Boolean);
  return options && options.advisories ? base.concat(advisoriesFromPrepared(readable, stackOf, w, h, settings, fabricIds)) : base;
}

// readable and reachesOutside are shared with the border tools, so their refusals agree with these checks.
export const quiltChecks = { run, advisories, readable: (state) => prepare(state).readable, reachesOutside, coverage, coverageNote, blockCoverage, overlapWith };
