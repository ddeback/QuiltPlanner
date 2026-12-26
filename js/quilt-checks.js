/* Quilt checks: missing shapes and fabric, stacked, overlapping and outside pieces, uncovered area,
   pieces too small to cut. Lengths are in inches. */
(function (Q) {
  'use strict';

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
    const shapes = new Map((state.shapes || []).map((s) => [s.id, s]));
    const outlineOk = new Map();
    const readable = [], unreadable = [];
    for (const piece of state.pieces || []) {
      const shape = shapes.get(piece.shapeId);
      if (shape && !outlineOk.has(shape)) outlineOk.set(shape, Q.cutPlan.cleanOutline(shape.points) !== null);
      if (!shape || !outlineOk.get(shape)) { unreadable.push({ piece }); continue; }
      const points = Q.geo.pieceWorldPoints(piece, shape);
      readable.push({ piece, shape, points, box: Q.geo.bounds(points), scale: Q.geo.pieceScale(piece) });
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

  function isStacked(a, b) {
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

  const reachesOutside = (box, w, h) => box.minX < -NEAR || box.minY < -NEAR || box.maxX > w + NEAR || box.maxY > h + NEAR;

  function outside(items, w, h, fabricIds) {
    const out = items.filter((it) => reachesOutside(it.box, w, h));
    if (!out.length) return null;
    return check('outside', 'warn', out.map((it) => it.piece.id), fabricsOf(out, fabricIds),
      plural(out.length, '1 piece reaches outside the quilt. Backing, binding and batting are sized to include it.',
        'N pieces reach outside the quilt. Backing, binding and batting are sized to include them.'));
  }

  // ---- overlaps: true outlines, split into convex parts, clipped against each other ----
  const LARGE_CELLS = 4096;  // a piece whose box spans more cells than this skips the grid

  const cross = Q.geo.cross3;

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
  function convexParts(shape) {
    const points = Q.cutPlan.cleanOutline(shape.points);
    const sign = Math.sign(Q.geo.signedArea(points));
    const parts = isConvex(points, sign) ? [points.map((_, i) => i)] : triangles(points, sign);
    return { points, parts };
  }

  // The world points of an item's convex parts, worked out the first time they are needed.
  function worldParts(it, partsByShape) {
    if (it.parts) return it.parts;
    let local = partsByShape.get(it.shape);
    if (!local) partsByShape.set(it.shape, (local = convexParts(it.shape)));
    const m = Q.geo.pieceMatrix(it.piece, it.shape);
    const world = local.points.map((p) => Q.M.apply(m, p));
    it.parts = local.parts.map((idx) => { const pts = idx.map((i) => world[i]); return { pts, box: Q.geo.bounds(pts) }; });
    return it.parts;
  }

  // Sutherland–Hodgman: the part of convex polygon `subject` inside convex polygon `clip`.
  function clipConvex(subject, clip) {
    const sign = Math.sign(Q.geo.signedArea(clip));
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

  // Deeper than NEAR: some clipped part is wider than NEAR, or, when the overlap is split over
  // several parts, its area over the diagonal of its box (a mean thickness) is.
  function outlinesOverlap(a, b, partsByShape) {
    let area = 0, minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const pa of worldParts(a, partsByShape)) {
      for (const pb of worldParts(b, partsByShape)) {
        if (!boxesMeet(pa.box, pb.box)) continue;
        const common = clipConvex(pa.pts, pb.pts);
        if (common.length < 3) continue;
        if (minWidth(common) > NEAR) return true;
        area += Q.geo.polygonArea(common);
        const box = Q.geo.bounds(common);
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
    const partsByShape = new Map(), hit = new Uint8Array(items.length), buckets = new Map(), large = [];
    const test = (i, j) => {
      if ((hit[i] && hit[j]) || skipPair(i, j) || !boxesMeet(boxes[i], boxes[j])) return;
      if (outlinesOverlap(items[i], items[j], partsByShape)) hit[i] = hit[j] = 1;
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
    return points.length === 4 || Math.abs(Q.geo.polygonArea(points) - box.w * box.h) < 1e-9;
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
    readable.forEach(({ points, shape, box, scale }, i) => {
      const stacked = stackOf[i] !== i;
      if (stacked) hasOverlap = true;
      if (!axisRectangle(points, box)) {
        const curved = shape.type === 'circle' || shape.type === 'quarterCircle' || shape.type === 'drunkardsPath';
        const wire = curved && Q.geo.shapeBulgeWire(shape);
        const area = wire ? Math.abs(Q.geo.signedBulgeArea(wire)) : Q.geo.polygonArea(shape.points);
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
    return { minimumGap, uncertain: uncertain && remaining > Q.cutPlan.tolerance, hasOverlap };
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
    const n = Math.floor(minimumGap + Q.cutPlan.tolerance);
    if (n < 1) return uncertain ? check('coverageUnknown', 'info', [], [], coverageNote) : null;
    return check('uncovered', 'info', [], [], `At least ${n} sq in of the quilt has no piece on it, so no fabric is listed for that area.` +
      (uncertain ? ' ' + coverageNote : ''));
  }

  function tooSmall(items, settings, fabricIds) {
    const min = 2 * settings.seam;
    const small = items.filter((it) => {
      const b = Q.geo.shapeBounds(it.shape);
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

  // Builds interior vertex clusters over unique (non-stacked) readable pieces and detects valence >= 6 swirl hubs
  // and closed interior Y-seam vertices lacking any 180° colinear through-running seam.
  function vertexTopologyAdvisories(uniqueItems, w, h, settings, fabricIds) {
    if (uniqueItems.length < 2) return [];
    // Skip expensive T-junction ray scans on huge synthetic stress grids (> 5,000 pieces) while still clustering vertices.
    const checkT = uniqueItems.length <= 5000;
    const cellStep = 0.05;
    const clusters = [];
    const grid = new Map();
    const gKey = (gx, gy) => gx + ',' + gy;

    function findOrCreateCluster(pt) {
      const gx = Math.floor(pt[0] / cellStep), gy = Math.floor(pt[1] / cellStep);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const list = grid.get(gKey(gx + dx, gy + dy));
          if (!list) continue;
          for (const idx of list) {
            const c = clusters[idx];
            if (Math.hypot(c.pt[0] - pt[0], c.pt[1] - pt[1]) <= NEAR) return c;
          }
        }
      }
      const cluster = { pt: [pt[0], pt[1]], entries: new Map(), rays: [], sectorSum: 0 };
      const idx = clusters.length;
      clusters.push(cluster);
      const key = gKey(gx, gy);
      if (grid.has(key)) grid.get(key).push(idx);
      else grid.set(key, [idx]);
      return cluster;
    }

    function addRay(rays, deg) {
      const d = normDeg360(deg);
      if (!rays.some((r) => angleDiffDeg(r, d) <= Y_SEAM_COLINEAR_DEG)) rays.push(d);
    }

    // 1. Register every piece vertex and its two incident boundary rays + interior sector angle.
    const itemEdges = [];
    for (let idx = 0; idx < uniqueItems.length; idx++) {
      const it = uniqueItems[idx];
      const curved = it.shape.type === 'circle' || it.shape.type === 'quarterCircle' || it.shape.type === 'drunkardsPath';
      if (curved) continue;
      const pts = Q.cutPlan.cleanOutline(it.points) || it.points;
      const n = pts.length;
      const sign = Math.sign(Q.geo.signedArea(pts)) || 1;
      const edges = [];
      for (let i = 0; i < n; i++) {
        const prev = pts[(i + n - 1) % n], p = pts[i], next = pts[(i + 1) % n];
        edges.push({ a: p, b: next, minX: Math.min(p[0], next[0]) - NEAR, maxX: Math.max(p[0], next[0]) + NEAR, minY: Math.min(p[1], next[1]) - NEAR, maxY: Math.max(p[1], next[1]) + NEAR });
        const c = findOrCreateCluster(p);
        if (!c.entries.has(idx)) {
          const rayPrev = (Math.atan2(prev[1] - p[1], prev[0] - p[0]) * 180) / Math.PI;
          const rayNext = (Math.atan2(next[1] - p[1], next[0] - p[0]) * 180) / Math.PI;
          addRay(c.rays, rayPrev);
          addRay(c.rays, rayNext);
          // Interior angle of polygon corner at p (handles reflex > 180° corners accurately)
          const u1 = Q.geo.unit([prev[0] - p[0], prev[1] - p[1]]), u2 = Q.geo.unit([next[0] - p[0], next[1] - p[1]]);
          const cr = Q.geo.cross(u2, u1) * sign, dt = Q.geo.dot(u2, u1);
          let ang = (Math.atan2(cr, dt) * 180) / Math.PI;
          if (ang <= 0) ang += 360;
          c.sectorSum += ang;
          c.entries.set(idx, it);
        }
      }
      if (checkT) itemEdges.push({ idx, it, edges });
    }

    // 2. Register T-junction passing edges (a straight edge whose interior passes within NEAR of an interior cluster).
    const interiorClusters = clusters.filter(({ pt, entries }) =>
      entries.size >= 2 && pt[0] > NEAR && pt[0] < w - NEAR && pt[1] > NEAR && pt[1] < h - NEAR);

    if (checkT && interiorClusters.length) {
      // Bucket interior clusters on a 2″ coarse grid so each piece edge only probes nearby clusters.
      const cStep = 2;
      const cBuckets = new Map();
      interiorClusters.forEach((c) => {
        const k = Math.floor(c.pt[0] / cStep) + ',' + Math.floor(c.pt[1] / cStep);
        if (cBuckets.has(k)) cBuckets.get(k).push(c);
        else cBuckets.set(k, [c]);
      });
      for (const { idx, it, edges } of itemEdges) {
        for (const e of edges) {
          const x0 = Math.floor(e.minX / cStep), x1 = Math.floor(e.maxX / cStep);
          const y0 = Math.floor(e.minY / cStep), y1 = Math.floor(e.maxY / cStep);
          for (let gx = x0; gx <= x1; gx++) {
            for (let gy = y0; gy <= y1; gy++) {
              const list = cBuckets.get(gx + ',' + gy);
              if (!list) continue;
              for (const c of list) {
                if (c.entries.has(idx)) continue;
                if (c.pt[0] < e.minX || c.pt[0] > e.maxX || c.pt[1] < e.minY || c.pt[1] > e.maxY) continue;
                if (pointSegmentDist(c.pt, e.a, e.b).d <= NEAR) {
                  const dir = (Math.atan2(e.b[1] - e.a[1], e.b[0] - e.a[0]) * 180) / Math.PI;
                  addRay(c.rays, dir);
                  addRay(c.rays, dir + 180);
                  c.sectorSum += 180;
                  c.entries.set(idx, it);
                }
              }
            }
          }
        }
      }
    }

    const swirlItems = new Map();
    let swirlHubs = 0;
    const ySeamItems = new Map();
    let ySeamVertices = 0;

    for (const c of interiorClusters) {
      if (c.entries.size >= SWIRL_MIN_PIECES) {
        swirlHubs += 1;
        for (const [idx, it] of c.entries) swirlItems.set(idx, it);
      }
      if (c.entries.size >= 2 && Math.abs(c.sectorSum - 360) <= 6) {
        let hasThroughLine = false;
        for (let i = 0; i < c.rays.length && !hasThroughLine; i++) {
          for (let j = i + 1; j < c.rays.length; j++) {
            if (Math.abs(angleDiffDeg(c.rays[i], c.rays[j]) - 180) <= Y_SEAM_COLINEAR_DEG) {
              hasThroughLine = true;
              break;
            }
          }
        }
        if (!hasThroughLine) {
          ySeamVertices += 1;
          for (const [idx, it] of c.entries) ySeamItems.set(idx, it);
        }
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
      const seamText = Q.cutPlan.formatInches(settings.seam);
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
      const u1 = Q.geo.unit([p[0] - prev[0], p[1] - prev[1]]);
      const u2 = Q.geo.unit([next[0] - p[0], next[1] - p[1]]);
      if (Math.abs(Q.geo.cross(u1, u2)) <= 1e-4 && Q.geo.dot(u1, u2) > 0) continue;
      out.push(p);
    }
    return out.length >= 3 ? out : pts;
  }

  function seamDensityWaveAdvisory(uniqueItems, fabricIds) {
    if (uniqueItems.length < WAVE_MIN_SEAMS + 2 || uniqueItems.length > 5000) return null;
    const eStep = 4;
    const edgeBuckets = new Map();
    const longEdges = [];
    const allEdges = [];
    for (let idx = 0; idx < uniqueItems.length; idx++) {
      const it = uniqueItems[idx];
      if (it.shape.type === 'circle' || it.shape.type === 'quarterCircle' || it.shape.type === 'drunkardsPath') continue;
      const pts = stripColinear(Q.cutPlan.cleanOutline(it.points) || it.points), n = pts.length;
      if (n > 12) continue;
      for (let i = 0; i < n; i++) {
        const a = pts[i], b = pts[(i + 1) % n], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < 0.25) continue;
        const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
        const box = { minX: Math.min(a[0], b[0]) - NEAR, maxX: Math.max(a[0], b[0]) + NEAR, minY: Math.min(a[1], b[1]) - NEAR, maxY: Math.max(a[1], b[1]) + NEAR };
        const rec = { idx, it, a, b, len, ux, uy, box };
        const edgeIdx = allEdges.length;
        allEdges.push(rec);
        const x0 = Math.floor(box.minX / eStep), x1 = Math.floor(box.maxX / eStep);
        const y0 = Math.floor(box.minY / eStep), y1 = Math.floor(box.maxY / eStep);
        for (let gx = x0; gx <= x1; gx++) {
          for (let gy = y0; gy <= y1; gy++) {
            const k = gx + ',' + gy;
            if (edgeBuckets.has(k)) edgeBuckets.get(k).push(edgeIdx);
            else edgeBuckets.set(k, [edgeIdx]);
          }
        }
        if (len >= WAVE_MIN_SPAN) longEdges.push(rec);
      }
    }
    if (!longEdges.length) return null;

    const flagged = new Map();
    let waveLines = 0;
    for (const le of longEdges) {
      const abutters = new Map();
      const seen = new Set();
      let spanLo = Infinity, spanHi = -Infinity;
      const x0 = Math.floor(le.box.minX / eStep), x1 = Math.floor(le.box.maxX / eStep);
      const y0 = Math.floor(le.box.minY / eStep), y1 = Math.floor(le.box.maxY / eStep);
      for (let gx = x0; gx <= x1; gx++) {
        for (let gy = y0; gy <= y1; gy++) {
          const list = edgeBuckets.get(gx + ',' + gy);
          if (!list) continue;
          for (const edgeIdx of list) {
            if (seen.has(edgeIdx)) continue;
            seen.add(edgeIdx);
            const oe = allEdges[edgeIdx];
            if (oe.idx === le.idx || !boxesMeet(le.box, oe.box)) continue;
            // Opposite-directed colinear shared boundary: u_long · u_other ≈ -1 (or ±1 if winding differs)
            if (Math.abs(le.ux * oe.ux + le.uy * oe.uy) < 0.999) continue;
            const perp = Math.abs((oe.a[0] - le.a[0]) * -le.uy + (oe.a[1] - le.a[1]) * le.ux);
            if (perp > NEAR) continue;
            const t0 = (oe.a[0] - le.a[0]) * le.ux + (oe.a[1] - le.a[1]) * le.uy;
            const t1 = (oe.b[0] - le.a[0]) * le.ux + (oe.b[1] - le.a[1]) * le.uy;
            const lo = Math.max(0, Math.min(t0, t1)), hi = Math.min(le.len, Math.max(t0, t1));
            if (hi - lo > NEAR * 2) {
              abutters.set(oe.idx, oe.it);
              if (lo < spanLo) spanLo = lo;
              if (hi > spanHi) spanHi = hi;
            }
          }
        }
      }
      const seams = abutters.size - 1;
      const sharedSpan = spanHi - spanLo;
      if (seams >= WAVE_MIN_SEAMS && sharedSpan >= WAVE_MIN_SPAN - NEAR && seams / sharedSpan >= WAVE_DENSITY_PER_24 - 1e-6) {
        waveLines += 1;
        flagged.set(le.idx, le.it);
        for (const [idx, it] of abutters) flagged.set(idx, it);
      }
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
  Q.quiltChecks = { run, advisories, readable: (state) => prepare(state).readable, reachesOutside, coverage, coverageNote, blockCoverage, overlapWith };
})((globalThis.Q = globalThis.Q || {}));
