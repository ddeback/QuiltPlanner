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
    return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
  }

  // Shift points so the bounding box starts at 0,0 and round off float noise.
  function normalize(points) {
    const b = bounds(points);
    return points.map(([x, y]) => [round(x - b.minX), round(y - b.minY)]);
  }

  function round(v) {
    return Math.round(v * 10000) / 10000;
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
        return [[rr, 0], [size, 0], [size, size], [0, size], [0, rr], ...arc(0, 0, rr, 90, 0, 24).slice(1, -1)];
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
    if (!def || !params) return null;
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

  function buildShape(type, params) {
    return normalize(SHAPE_TYPES[type].build(shapeParams(type, params)));
  }

  // As close, by distance, as a built corner must come to the stored one for the shape still to be its type.
  const SAME_CORNER = 0.001;
  const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
  const isPair = (point) => Array.isArray(point) && point.length === 2 && typeof point[0] === 'number' && typeof point[1] === 'number';

  // The shape's cleaned sizes when they build its stored points corner for corner (the same count, order and starting
  // corner), else null: an edited outline is not its type any more. Null too for a shape this cannot read, never a throw.
  function matchingParams(shape) {
    const { type, params, points } = shape || {};
    // The spread reads a hole in a sparse array as undefined, which every would skip.
    if (!isPlainObject(params) || !Array.isArray(points) || ![...points].every(isPair)) return null;
    const sizes = shapeParams(type, params);
    if (!sizes) return null;
    const drawn = buildShape(type, sizes);
    const same = drawn.length === points.length && drawn.every(([x, y], i) => Math.hypot(x - points[i][0], y - points[i][1]) <= SAME_CORNER);
    return same ? sizes : null;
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
    normAngle,
    rotateAround,
    polygonPath,
    pointInPolygon,
    boxHits,
    snapTargets,
    nearestSnap,
    polygonArea,
    signedArea,
    SHAPE_TYPES,
    MIN_SHAPE_COUNT,
    MAX_SHAPE_COUNT,
    MAX_COORDINATE,
    MAX_PIECE_SCALE,
    MAX_OUTLINE_POINTS,
    isCoordinate,
    buildShape,
    shapeParams,
    matchingParams,
    sameOutline,
    sameOutlineFromAnyCorner,
    pieceScale,
    pieceMatrix,
    pieceWorldPoints,
    shapeBounds,
    fabricMatrix,
  };
})((window.Q = window.Q || {}));
