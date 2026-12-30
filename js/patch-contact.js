/* Narrow-phase overlap in placed inches. A curved patch is a disk,
 * or a square frame intersected with the inside or outside of a disk.
 * Keep the physical boundary separate from the display vertices. */
import { geo, M } from './geometry.js';
import { measurements } from './measurements.js';

const cross = geo.cross3;

// Distances to lines can subtract nearly equal world coordinates. Include
// a crossing on the boundary even when its last bit falls outside a frame.
function insideLimit(points) {
  let scale = 1;
  for (const [x, y] of points) scale = Math.max(scale, Math.abs(x), Math.abs(y));
  return (distance, limit = 0) => distance <= limit || measurements.sameCalculated(distance, limit, scale);
}
const { dot, dist, unit } = geo;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const along = (p, u, d) => [p[0] + d * u[0], p[1] + d * u[1]];
const opposite = ([x, y]) => [-x, -y];

function quadrant({ piece, design, scale, box }) {
  const { w } = geo.shapeBounds(design);
  const matrix = geo.pieceMatrix(piece, design);
  const pts = [[0, 0], [w, 0], [w, w], [0, w]].map(p => M.apply(matrix, p));
  const disk = { center: pts[0], radius: Math.min(w, design.params.r) * scale };
  if (design.type === 'quarterCircle') return { pts, box, circle: disk };
  return { pts, box, cutout: disk };
}

// Keep the part on the nonnegative side of a line.
function clipSide(points, distance) {
  const kept = [];
  let p = points.at(-1), dp = distance(p);
  for (const q of points) {
    const dq = distance(q);
    if (dp * dq < 0) kept.push(along(p, sub(q, p), dp / (dp - dq)));
    if (dq >= 0) kept.push(q);
    p = q;
    dp = dq;
  }
  return kept;
}

function clipConvex(subject, clip) {
  const sign = Math.sign(geo.signedArea(clip));
  let out = subject;
  for (let i = 0, j = clip.length - 1; i < clip.length && out.length; j = i++) {
    out = clipSide(out, p => sign * cross(clip[j], clip[i], p));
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

// An edge of the frame survives between its first and last points
// inside every disk. A single disk can also clip several pieces of a
// split polygon. Keep its area contribution for the mean thickness test.
function boundary(points, disks) {
  const inside = insideLimit(points);
  const sign = Math.sign(geo.signedArea(points));
  const edges = [], ends = [];
  let twiceArea = 0;
  const [disk] = disks;
  function sector(p, q) {
    const a = sub(p, disk.center), b = sub(q, disk.center);
    return disk.radius ** 2 * Math.atan2(geo.cross(a, b), dot(a, b));
  }
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[j], b = points[i], length = dist(a, b);
    if (inside(length)) continue;
    const u = unit(sub(b, a)), normal = [sign * u[1], -sign * u[0]];
    edges.push({ normal, a });
    let start = 0, end = length;
    for (const { center, radius } of disks) {
      const offset = sub(center, a), h = Math.abs(dot(normal, offset));
      if (h >= radius) { end = 0; break; }
      const half = Math.sqrt((radius - h) * (radius + h)), foot = dot(u, offset);
      start = Math.max(start, foot - half);
      end = Math.min(end, foot + half);
    }
    if (start >= end) {
      if (disks.length === 1) twiceArea += sector(a, b);
      continue;
    }
    const p = along(a, u, start), q = along(a, u, end);
    ends.push(p, q);
    if (disks.length === 1) twiceArea += sector(a, p) + cross(disk.center, p, q) + sector(q, b);
  }
  const inFrame = p => edges.every(({ normal, a }) => inside(dot(normal, sub(p, a))));
  if (disks.length === 2) {
    for (const p of crossings(...disks)) if (inFrame(p)) ends.push(p);
  }
  return { edges, ends, inFrame, inside, area: Math.abs(twiceArea) / 2 };
}

// The common chord is perpendicular to the line between centres.
// Coincident or nested rings have no isolated crossing.
function crossings(a, b) {
  const d = dist(a.center, b.center), sum = a.radius + b.radius, diff = a.radius - b.radius;
  if (d <= Math.abs(diff) || d >= sum) return [];
  const n = unit(sub(b.center, a.center));
  const foot = along(a.center, n, (d + diff * sum / d) / 2);
  const h = Math.sqrt((sum + d) * (sum - d) * (d + diff) * (d - diff)) / (2 * d);
  return [along(foot, [-n[1], n[0]], h), along(foot, [n[1], -n[0]], h)];
}

// Support in a direction is either a clipped endpoint or the point on an
// arc with that outward normal. Check every possible minimum caliper:
// straight edge, vertex opposite an arc, and two arcs on a common radius.
function convexContact(frame, disks) {
  if (frame.length < 3) return null;
  if (!disks.length) return { width: minWidth(frame), box: geo.bounds(frame), area: geo.polygonArea(frame) };
  const { edges, ends, inFrame, inside, area } = boundary(frame, disks);
  if (edges.length < 3) return null;
  function support(n) {
    let best = -Infinity;
    for (const p of ends) best = Math.max(best, dot(n, p));
    for (const disk of disks) {
      const p = along(disk.center, n, disk.radius);
      if (inFrame(p) && disks.every(d => d === disk || inside(dist(p, d.center), d.radius))) {
        best = Math.max(best, dot(n, disk.center) + disk.radius);
      }
    }
    return best;
  }
  const span = n => support(n) + support(opposite(n));
  let width = Infinity;
  for (const { normal } of edges) width = Math.min(width, span(normal));
  for (const { center, radius } of disks) {
    width = Math.min(width, 2 * radius);
    for (const p of ends) {
      const d = dist(p, center);
      if (d > 0 && d < radius) width = Math.min(width, span(unit(sub(p, center))));
    }
  }
  if (disks.length === 2 && dist(disks[0].center, disks[1].center) > 0) {
    width = Math.min(width, span(unit(sub(disks[0].center, disks[1].center))));
  }
  if (!(width > 0)) return null;
  const box = { minX: -support([-1, 0]), maxX: support([1, 0]), minY: -support([0, -1]), maxY: support([0, 1]) };
  const diagonal = Math.hypot(box.maxX - box.minX, box.maxY - box.minY);
  return { width, area: Math.min(area, width * diagonal), box };
}

// A cutout subtracts a disk. Every convex patch clear of that disk has
// a separating tangent, whose normal lies between the two square axes.
// Bound a range of normals by moving the middle tangent back by the
// largest possible change in projection over the frame. Only an actual
// tangent can confirm contact. A relaxed one can only rule it out.
function tangentRange({ cutout, pts }) {
  const axis = unit(sub(pts[2], pts[0]));
  return { ...cutout, angle: Math.atan2(axis[1], axis[0]), half: Math.PI / 4 };
}

// In axes along and across the middle normal, any projection in the
// range is at most x + |y| sin(half) because x is in the same quadrant.
// The secant of |y| over the frame gives a single conservative clip line.
function tangentBound(frame, center, n, half) {
  let lo = 0, hi = 0;
  for (const p of frame) {
    const y = geo.cross(n, sub(p, center));
    lo = Math.min(lo, y);
    hi = Math.max(hi, y);
  }
  const k = hi > lo ? Math.sin(half) / (hi - lo) : 0;
  return { slope: (hi + lo) * k, offset: -2 * hi * lo * k };
}

function outside(frame, ranges, relaxed) {
  for (const { center, radius, angle, half } of ranges) {
    const n = [Math.cos(angle), Math.sin(angle)];
    const { slope, offset } = relaxed ? tangentBound(frame, center, n, half) : { slope: 0, offset: 0 };
    frame = clipSide(frame, p => {
      const v = sub(p, center);
      return dot(n, v) + slope * geo.cross(n, v) + offset - radius;
    });
    if (frame.length < 3) return [];
  }
  return frame;
}

// Width in any separating direction is bounded by the furthest possible
// radial excess. In particular, the width of a concentric seam is just
// the difference of the radii, regardless of the length of the seam.
function canClear(frame, disks, ranges, wider) {
  return ranges.every(({ center, radius, angle, half }) => {
    const axis = [Math.cos(angle), Math.sin(angle)], c = Math.cos(half), s = Math.sin(half);
    // The maximum projection over this interval is radial if it contains
    // the bearing of p, otherwise it occurs at the closer endpoint.
    function reach(p) {
      const v = sub(p, center), x = dot(v, axis), y = Math.abs(geo.cross(v, axis));
      return y * c <= x * s ? Math.hypot(x, y) : x * c + y * s;
    }
    return disks.every(d => wider(reach(d.center) + d.radius - radius)) &&
      frame.some(p => wider(reach(p) - radius));
  });
}

// Inward arcs cannot contribute a new extreme point of a convex hull.
// Their endpoints can, including the crossing of two cutouts. The hull
// bounds the width from above even for disconnected patches.
function exteriorHull(frame, ranges) {
  const clips = ranges.map(range => boundary(frame, [range]));
  const { inside, inFrame } = clips[0];
  const retained = p => ranges.every(r => inside(r.radius, dist(p, r.center)));
  const vertices = frame.concat(...clips.map(c => c.ends)).filter(retained);
  if (ranges.length === 2) vertices.push(...crossings(...ranges).filter(inFrame));
  vertices.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  function chain(points) {
    const edge = [];
    for (const p of points) {
      while (edge.length > 1 && cross(edge.at(-2), edge.at(-1), p) <= 0) edge.pop();
      edge.push(p);
    }
    edge.pop();
    return edge;
  }
  const lower = chain(vertices);
  return lower.concat(chain(vertices.reverse()));
}

function cutoutContact(frame, disks, ranges, wider) {
  if (!canClear(frame, disks, ranges, wider)) return null;
  if (!disks.length) {
    frame = exteriorHull(frame, ranges);
    if (frame.length < 3 || !wider(minWidth(frame))) return null;
    // Test contacts at the exact corners before searching between them.
    for (const p of frame) {
      const tangent = ranges.map(r => ({ ...r, angle: Math.atan2(p[1] - r.center[1], p[0] - r.center[0]) }));
      const witness = convexContact(outside(frame, tangent, false), disks);
      if (witness && wider(witness.width)) return witness;
    }
  }
  // Bisect only unresolved intervals. The relaxed and actual clips
  // converge, stopping at the precision of the angle representation.
  const stack = [ranges];
  while (stack.length) {
    const current = stack.pop();
    if (!canClear(frame, disks, current, wider)) continue;
    const possible = outside(frame, current, true);
    if (!possible.length || !canClear(possible, disks, current, wider)) continue;
    const bound = convexContact(possible, disks);
    if (!bound || !wider(bound.width)) continue;
    const actual = convexContact(outside(frame, current, false), disks);
    if (actual && wider(actual.width)) return actual;
    const next = current.reduce((a, b) => a.half >= b.half ? a : b);
    const half = next.half / 2;
    if (half <= Number.EPSILON) continue;
    for (const angle of [next.angle - half, next.angle + half]) {
      stack.push(current.map(range => range === next ? { ...range, angle, half } : range));
    }
  }
  return null;
}

// A straight concave outline may cross the cutout in several thin parts.
// Accumulate the actual area outside the disk, even when none of those
// parts alone reaches the width threshold. Its extrema are retained
// corners of the polygon or intersections of an edge with the circle.
function remainder(frame, cutout) {
  const { ends, area, inside } = boundary(frame, [cutout]);
  const corners = frame.concat(ends).filter(p => inside(cutout.radius, dist(p, cutout.center)));
  if (!corners.length) return null;
  return { width: 0, area: Math.max(0, geo.polygonArea(frame) - area), box: geo.bounds(corners) };
}

// Only split straight polygons use the area and box to combine thin
// intersections. Curved pairs use width alone, even for long seams.
function measure(a, b, wider, split) {
  if (!a.pts && !b.pts) {
    const { center, radius } = a.circle, other = b.circle;
    const width = Math.min(2 * radius, 2 * other.radius, radius + other.radius - dist(center, other.center));
    return { width };
  }
  const frame = a.pts && b.pts ? clipConvex(a.pts, b.pts) : a.pts || b.pts;
  if (frame.length < 3) return null;
  const disks = [a.circle, b.circle].filter(Boolean);
  if (disks.length && !split && !wider(minWidth(frame))) return null;
  if (!a.cutout && !b.cutout) return convexContact(frame, disks);
  const ranges = [a, b].filter(shape => shape.cutout).map(tangentRange);
  const contact = cutoutContact(frame, disks, ranges, wider);
  if (contact || !split) return contact;
  return remainder(frame, a.cutout || b.cutout);
}

export const patchContact = { quadrant, measure };
