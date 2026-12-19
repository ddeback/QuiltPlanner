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

  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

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
  function overlap(items, stackOf, fabricIds) {
    const half = NEAR / 2;
    const boxes = items.map(({ box }) => ({ minX: box.minX + half, minY: box.minY + half, maxX: box.maxX - half, maxY: box.maxY - half }));
    const cell = Math.max(1, median(items.map(({ box }) => Math.max(box.w, box.h))));
    const partsByShape = new Map(), hit = new Uint8Array(items.length), buckets = new Map(), large = [];
    const test = (i, j) => {
      if (stackOf[i] === stackOf[j] || (hit[i] && hit[j]) || !boxesMeet(boxes[i], boxes[j])) return;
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
    const both = items.filter((_, i) => hit[i]);
    if (!both.length) return null;
    return check('overlap', 'info', both.map((it) => it.piece.id), fabricsOf(both, fabricIds),
      `${both.length} pieces overlap. Appliqué on top is expected; otherwise the amounts may be high.`);
  }

  function uncovered(items, w, h, settings) {
    if (settings.copies > 1) return null;
    const covered = items.reduce((sum, it) => sum + Q.geo.polygonArea(it.shape.points) * it.scale * it.scale, 0);
    const n = Math.floor(w * h - covered + Q.cutPlan.tolerance);
    if (n < 1) return null;
    return check('uncovered', 'info', [], [], `At least ${n} sq in of the quilt has no piece on it, so no fabric is listed for that area.`);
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

  // Checks come back in a fixed order; a quilt with no pieces has none.
  function run(state, settings) {
    if (!(state.pieces || []).length) return [];
    const fabricIds = new Set((state.fabrics || []).map((f) => f.id));
    const { readable, unreadable } = prepare(state);
    const w = state.quilt.width, h = state.quilt.height;
    const stackOf = stacks(readable);
    return [
      missingShape(unreadable, fabricIds),
      noFabric(readable, fabricIds),
      duplicate(readable, stackOf, fabricIds),
      outside(readable, w, h, fabricIds),
      overlap(readable, stackOf, fabricIds),
      uncovered(readable, w, h, settings),
      tooSmall(readable, settings, fabricIds),
    ].filter(Boolean);
  }

  // readable and reachesOutside are shared with the border tools, so their refusals agree with these checks.
  Q.quiltChecks = { run, readable: (state) => prepare(state).readable, reachesOutside };
})((globalThis.Q = globalThis.Q || {}));
