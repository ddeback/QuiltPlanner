/* Geometry helpers: matrices, shape generators and piece transforms.
 * All lengths are in inches. */
(function (Q) {
  'use strict';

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

  // Shift points so the bounding box starts at 0,0, round off float noise without -0, and freeze vertices so
  // WeakMap-cached shapeBounds(shape) can never go stale under accidental mutation.
  function normalize(points) {
    const b = bounds(points);
    return Object.freeze(points.map(([x, y]) => Object.freeze([roundWithoutMinusZero(x - b.minX), roundWithoutMinusZero(y - b.minY)])));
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
  const unit = (a) => times(a, 1 / Math.hypot(a[0], a[1]));

  // Where two lines { p, u } that are not parallel cross.
  const lineCrossing = (a, b) => plus(a.p, times(a.u, cross(minus(b.p, a.p), b.u) / cross(a.u, b.u)));

  // Each edge as its line { p, u }, its outward normal, and its line moved out along that normal by distance.
  // sign: the sign of the outline's signed area, which says which side is out.
  function offsetEdges(points, distance, sign) {
    return points.map((p, i) => {
      const u = unit(minus(points[(i + 1) % points.length], p)), normal = [sign * u[1], -sign * u[0]];
      return { line: { p, u }, normal, offset: { p: plus(p, times(normal, distance)), u } };
    });
  }

  // A corner of the cutting line at one point.
  const cornerAt = (p) => ({ points: [p], enter: p, leave: p, isFlat: false });

  // Straight on, the corner has no point: a's offset ends where b's begins. Facing, the offsets have crossed or meet
  // when b's lies no further out than a's.
  function parallelCorner(a, b) {
    if (dot(a.line.u, b.line.u) > 0) return { points: [], enter: b.offset.p, leave: b.offset.p, isFlat: false };
    return { isFacing: true, isCrossed: dot(minus(b.offset.p, a.offset.p), a.normal) <= OFFSET_SLACK };
  }

  // An outward point keeps its mitre while that lies within the limit of the corner, measured along the bisector.
  // Sharper, it is cut flat, square to the bisector and one distance beyond the corner, where the two offsets cross the flat.
  function outwardCorner(a, b, mitre, distance) {
    const apex = lineCrossing(a.line, b.line), bisector = unit(minus(a.line.u, b.line.u));
    if (dot(minus(mitre, apex), bisector) <= OFFSET_MITRE_LIMIT * distance + OFFSET_SLACK) return cornerAt(mitre);
    const onFlat = (line) => plus(line.p, times(line.u, (distance - dot(minus(line.p, apex), bisector)) / dot(line.u, bisector)));
    const enter = onFlat(a.offset), leave = onFlat(b.offset);
    return { points: [enter, leave], enter, leave, isFlat: true };
  }

  // How the cutting line passes the corner between edge a and the edge b after it: { points, enter, leave, isFlat },
  // where a's offset ends at enter and b's begins at leave; or, for two edges that run opposite ways,
  // { isFacing, isCrossed }. An inward corner is where the two offsets cross.
  function offsetCorner(a, b, distance, sign) {
    const turn = cross(a.line.u, b.line.u);
    if (Math.abs(turn) < OFFSET_SLACK) return parallelCorner(a, b);
    const mitre = lineCrossing(a.offset, b.offset);
    return turn * sign < 0 ? cornerAt(mitre) : outwardCorner(a, b, mitre, distance);
  }

  const offsetCorners = (edges, distance, sign) =>
    edges.map((edge, i) => offsetCorner(edges[(i + edges.length - 1) % edges.length], edge, distance, sign));

  // The clean-up's next step, the facing rule and the backwards rule in their order:
  // - the first facing pair: { isSlit: true } when its offsets have not crossed (a slit cut into the shape, which no
  //   cutting line can follow), else { drop } that pair;
  // - else { drop } the first edge whose offset runs backwards between its two corners or has no length;
  // - else { drop: [] }: the offset is clean.
  function cleanUpStep(edges, corners) {
    const n = edges.length, facing = corners.findIndex((c) => c.isFacing);
    if (facing >= 0) return corners[facing].isCrossed ? { drop: [(facing + n - 1) % n, facing] } : { isSlit: true };
    const shrunk = edges.findIndex((edge, i) => dot(minus(corners[(i + 1) % n].enter, corners[i].leave), edge.line.u) <= OFFSET_SLACK);
    return { drop: shrunk >= 0 ? [shrunk] : [] };
  }

  // The corners of the offset edges once the clean-up has dropped every edge it drops, the corners worked out again
  // after each drop. Null on a slit, or when fewer than three edges are left.
  function cleanedCorners(edges, distance, sign) {
    let kept = edges;
    while (kept.length >= 3) {
      const corners = offsetCorners(kept, distance, sign), step = cleanUpStep(kept, corners);
      if (step.isSlit) return null;
      if (!step.drop.length) return corners;
      kept = kept.filter((_, i) => !step.drop.includes(i));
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
    onEdgesMeet();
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
      for (let j = i + 2; j < (i === 0 ? n - 1 : n); j++) if (boxesMeet(edges[i], edges[j]) && edgesMeet(edges[i], edges[j])) return false;
    }
    return true;
  }

  // The cutting line: an outline moved out by distance (finite and above OFFSET_SLACK) as { points, flats }: its
  // corners in the outline's own direction, starting where the first edge it keeps starts, and how many points it cut
  // flat. Null when the input is degenerate, distance is not positive, or the moved outline overlaps itself.
  function offsetOutline(points, distance) {
    if (!(typeof distance === 'number' && Number.isFinite(distance) && distance > OFFSET_SLACK)) return null;
    const clean = withoutZeroEdges(points);
    if (!clean) return null;
    const area = signedArea(clean);
    if (!(Math.abs(area) > OFFSET_SLACK)) return null;
    const sign = Math.sign(area);
    const corners = cleanedCorners(offsetEdges(clean, distance, sign), distance, sign);
    if (!corners) return null;
    const cutting = withoutZeroEdges(corners.flatMap((c) => c.points));
    return cutting && isSimplePolygon(cutting) ? { points: cutting, flats: corners.filter((c) => c.isFlat).length } : null;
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
  const SHAPE_TYPES = {
    square: {
      label: 'Square',
      params: [{ key: 'size', label: 'Size', def: 3 }],
      build: ({ size }) => [[0, 0], [size, 0], [size, size], [0, size]],
    },
    rectangle: {
      label: 'Rectangle',
      params: [{ key: 'w', label: 'Width', def: 6 }, { key: 'h', label: 'Height', def: 3 }],
      build: ({ w, h }) => [[0, 0], [w, 0], [w, h], [0, h]],
    },
    hst: {
      label: 'Half-square triangle',
      params: [{ key: 'size', label: 'Size', def: 3 }],
      build: ({ size }) => [[0, 0], [size, 0], [0, size]],
    },
    qst: {
      label: 'Quarter-square triangle',
      params: [{ key: 'size', label: 'Square size', def: 6 }],
      build: ({ size }) => [[0, 0], [size, 0], [size / 2, size / 2]],
    },
    rightTriangle: {
      label: 'Right triangle',
      params: [{ key: 'w', label: 'Base', def: 4 }, { key: 'h', label: 'Height', def: 3 }],
      build: ({ w, h }) => [[0, 0], [w, h], [0, h]],
    },
    isoTriangle: {
      label: 'Flying geese triangle',
      params: [{ key: 'w', label: 'Base', def: 6 }, { key: 'h', label: 'Height', def: 3 }],
      build: ({ w, h }) => [[0, h], [w / 2, 0], [w, h]],
    },
    equilateral: {
      label: 'Equilateral triangle',
      params: [{ key: 'size', label: 'Side', def: 4 }],
      build: ({ size }) => [[0, (size * Math.sqrt(3)) / 2], [size / 2, 0], [size, (size * Math.sqrt(3)) / 2]],
    },
    diamond: {
      label: 'Diamond',
      params: [{ key: 'w', label: 'Width', def: 3 }, { key: 'h', label: 'Height', def: 5 }],
      build: ({ w, h }) => [[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]],
    },
    angleDiamond: {
      label: 'Diamond (side, angle)',
      params: [
        { key: 'side', label: 'Side', def: 2 },
        { key: 'angle', label: 'Angle', def: 60, choices: [30, 45, 60], unit: 'deg' },
      ],
      build: ({ side, angle }) => {
        const half = (angle * Math.PI) / 360, w = 2 * side * Math.sin(half), h = 2 * side * Math.cos(half);
        return [[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]];
      },
    },
    halfDiamond: {
      label: 'Half diamond',
      params: [{ key: 'side', label: 'Diamond side', def: 2 }],
      build: ({ side }) => [[0, 0], [side * Math.sqrt(3), 0], [(side * Math.sqrt(3)) / 2, side / 2]],
    },
    quarterDiamond: {
      label: 'Quarter diamond',
      params: [{ key: 'side', label: 'Diamond side', def: 2 }],
      build: ({ side }) => [[0, 0], [(side * Math.sqrt(3)) / 2, 0], [0, side / 2]],
    },
    parallelogram: {
      label: 'Parallelogram',
      params: [
        { key: 'w', label: 'Width', def: 4 },
        { key: 'h', label: 'Height', def: 2 },
        { key: 'slant', label: 'Slant', def: 2 },
      ],
      build: ({ w, h, slant }) => [[slant, 0], [w + slant, 0], [w, h], [0, h]],
    },
    trapezoid: {
      label: 'Trapezoid',
      params: [
        { key: 'top', label: 'Top', def: 3 },
        { key: 'bottom', label: 'Bottom', def: 6 },
        { key: 'h', label: 'Height', def: 1.5 },
      ],
      build: ({ top, bottom, h }) => {
        const o = (bottom - top) / 2;
        return [[o, 0], [o + top, 0], [bottom, h], [0, h]];
      },
    },
    hexagon: {
      label: 'Hexagon',
      params: [{ key: 'side', label: 'Side', def: 2 }],
      build: ({ side }) => regular(6, side, 0),
    },
    halfHexagon: {
      label: 'Half hexagon',
      params: [{ key: 'side', label: 'Side', def: 2 }],
      build: ({ side }) => {
        const h = (side * Math.sqrt(3)) / 2;
        return [[side / 2, 0], [1.5 * side, 0], [2 * side, h], [0, h]];
      },
    },
    octagon: {
      label: 'Octagon',
      params: [{ key: 'side', label: 'Side', def: 2 }],
      build: ({ side }) => regular(8, side, 22.5),
    },
    polygon: {
      label: 'Regular polygon',
      params: [
        { key: 'sides', label: 'Sides', def: 5, integer: true },
        { key: 'side', label: 'Side', def: 2 },
      ],
      build: ({ sides, side }) => regular(Math.max(3, Math.round(sides)), side, -90),
    },
    kite: {
      label: 'Kite',
      params: [
        { key: 'w', label: 'Width', def: 3 },
        { key: 'h', label: 'Height', def: 5 },
        { key: 'cross', label: 'Crossbar from top', def: 1.5 },
      ],
      build: ({ w, h, cross }) => [[w / 2, 0], [w, cross], [w / 2, h], [0, cross]],
    },
    star: {
      label: 'Star',
      params: [
        { key: 'points', label: 'Points', def: 5, integer: true },
        { key: 'outer', label: 'Outer radius', def: 3 },
        { key: 'inner', label: 'Inner radius', def: 1.3 },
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
      label: 'Circle',
      params: [{ key: 'd', label: 'Diameter', def: 4 }],
      build: ({ d }) => arc(d / 2, d / 2, d / 2, 0, 360, 72).slice(0, -1),
    },
    quarterCircle: {
      label: 'Quarter circle',
      params: [{ key: 'r', label: 'Radius', def: 4 }],
      build: ({ r }) => [[0, 0], ...arc(0, 0, r, 0, 90, 24)],
    },
    drunkardsPath: {
      label: "Drunkard's path (L piece)",
      params: [
        { key: 'size', label: 'Square size', def: 4 },
        { key: 'r', label: 'Curve radius', def: 2.5 },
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

  // The params buildShape draws from: each one a positive number, else its default. A count param is also a whole
  // number from MIN_SHAPE_COUNT to MAX_SHAPE_COUNT; a size with choices is one of them, else its default.
  function shapeParams(type, params) {
    const def = Object.prototype.hasOwnProperty.call(SHAPE_TYPES, type) ? SHAPE_TYPES[type] : null;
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

  function buildShape(type, params = {}) {
    const clean = shapeParams(type, params);
    return clean ? normalize(SHAPE_TYPES[type].build(clean)) : null;
  }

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

  Q.M = M;
  Q.geo = {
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
    SHAPE_TYPES,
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
    buildShape,
    shapeParams,
    sameOutline,
    sameOutlineFromAnyCorner,
    pieceScale,
    pieceMatrix,
    pieceWorldPoints,
    shapeBounds,
    fabricMatrix,
  };
})((globalThis.Q = globalThis.Q || {}));
