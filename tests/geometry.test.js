/* Q.M matrix maths and Q.geo shape helpers (js/geometry.js). Lengths are in inches. */
(function () {
  'use strict';

  const M = Q.M, geo = Q.geo;
  const SQRT3 = Math.sqrt(3), SQRT2 = Math.sqrt(2);

  // ---------------------------------------------------------------- Q.M
  test('M.identity is [1, 0, 0, 1, 0, 0]', () => {
    assert.deepEqual(M.identity(), [1, 0, 0, 1, 0, 0]);
  });

  test('M.multiply by identity leaves a matrix unchanged', () => {
    const m = [2, 3, 4, 5, 6, 7];
    assert.deepEqual(M.multiply(M.identity(), m), m);
    assert.deepEqual(M.multiply(m, M.identity()), m);
  });

  test('M.multiply(m, n) applies n first, then m', () => {
    const m = M.multiply(M.translate(10, 0), M.scale(2));
    assert.deepEqual(M.apply(m, [1, 1]), [12, 2]);
  });

  test('M.translate and M.scale', () => {
    assert.deepEqual(M.apply(M.translate(2, 3), [1, 1]), [3, 4]);
    assert.deepEqual(M.scale(2), [2, 0, 0, 2, 0, 0]);
    assert.deepEqual(M.apply(M.scale(2, 3), [1, 1]), [2, 3]);
  });

  test('M.rotate turns counter-clockwise in maths axes (clockwise on screen)', () => {
    assert.pointsNear(M.apply(M.rotate(90), [1, 0]), [0, 1]);
    assert.pointsNear(M.apply(M.rotate(180), [1, 2]), [-1, -2]);
    assert.pointsNear(M.apply(M.rotate(45), [1, 0]), [SQRT2 / 2, SQRT2 / 2]);
  });

  test('M.chain applies the last matrix first', () => {
    const m = M.chain(M.translate(10, 0), M.rotate(90), M.scale(2));
    assert.pointsNear(M.apply(m, [1, 0]), [10, 2]);
    assert.deepEqual(M.chain(), M.identity());
  });

  test('M.toSvg formats an SVG matrix() and trims float noise', () => {
    assert.equal(M.toSvg(M.identity()), 'matrix(1 0 0 1 0 0)');
    assert.equal(M.toSvg([0.1 + 0.2, 0, 0, 1, 0, 0]), 'matrix(0.3 0 0 1 0 0)');
  });

  // ---------------------------------------------------------------- shape utilities
  test('geo.bounds gives min, max, width and height', () => {
    assert.deepEqual(geo.bounds([[1, 2], [4, -1], [0, 5]]), { minX: 0, minY: -1, maxX: 4, maxY: 5, w: 4, h: 6 });
  });

  test('geo.normalize moves the bounding box to 0,0 and rounds to 4 places', () => {
    assert.deepEqual(geo.normalize([[1, 2], [3, 5]]), [[0, 0], [2, 3]]);
    assert.deepEqual(geo.normalize([[0.1 + 0.2, 0], [1, 1]]), [[0, 0], [0.7, 1]]);
  });

  test('geo.round rounds to 4 decimal places', () => {
    assert.equal(geo.round(1.23456), 1.2346);
    assert.equal(geo.round(-0.00004), -0);
  });

  test('geo.roundWithoutMinusZero rounds as geo.round does, but a hair below 0 gives 0, not -0', () => {
    assert.equal(geo.roundWithoutMinusZero(1.23456), 1.2346);
    assert.equal(geo.roundWithoutMinusZero(-1.23456), -1.2346);
    assert.ok(Object.is(geo.roundWithoutMinusZero(-0.00004), 0));
    assert.ok(Object.is(geo.roundWithoutMinusZero(-0), 0));
  });

  test('geo.polygonArea is positive for either winding', () => {
    const square = [[0, 0], [3, 0], [3, 3], [0, 3]];
    assert.equal(geo.polygonArea(square), 9);
    assert.equal(geo.polygonArea(square.slice().reverse()), 9);
    assert.equal(geo.polygonArea([[0, 0], [4, 0], [0, 3]]), 6);
  });

  test('geo.pointInPolygon', () => {
    const tri = [[0, 0], [4, 0], [0, 4]];
    assert.equal(geo.pointInPolygon([1, 1], tri), true);
    assert.equal(geo.pointInPolygon([3, 3], tri), false);
    assert.equal(geo.pointInPolygon([-1, 1], tri), false);
  });

  test('geometry: SVG and canvas keep a curved closing edge after a zero-length arc', () => {
    const wire = [{ p: [0, 0] }, { p: [2, 0], bulge: 1 }, { p: [2, 0], bulge: -1 }];
    assert.equal(geo.bulgeWireToSvgPath(wire), 'M0 0 L2 0 L2 0 A1 1 0 0 0 0 0 Z');
    const calls = [];
    geo.traceBulgeWire({
      beginPath() {}, moveTo() {},
      lineTo(x, y) { calls.push(['line', x, y]); },
      arc(x, y, radius, start, end, ccw) { calls.push(['arc', x, y, radius, ccw]); },
      closePath() { calls.push(['close']); },
    }, wire);
    assert.deepEqual(calls, [['line', 2, 0], ['line', 2, 0], ['arc', 1, 0, 1, true], ['close']]);
  });

  test('geo.polygonPath writes an SVG path rounded to 4 places', () => {
    assert.equal(geo.polygonPath([[0, 0], [1, 0], [0, 1]]), 'M0 0L1 0L0 1Z');
    assert.equal(geo.polygonPath([[1 / 3, 2.5], [1, 0]]), 'M0.3333 2.5L1 0Z');
  });

  // ---------------------------------------------------------------- boxHits
  const squareAt = (x, y, s) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
  const boxOf = (minX, minY, maxX, maxY) => ({ minX, minY, maxX, maxY });
  const boxHits = (box, points) => geo.boxHits(box, { points, bounds: geo.bounds(points) });

  test('geo: boxHits is true for a piece with a corner inside the box', () => {
    assert.equal(boxHits(boxOf(0.5, 0.5, 3, 3), squareAt(0, 0, 1)), true);
  });

  // The box crosses the strip with no corner of either inside the other: a rule that counted crossing edges would say true.
  test('geo: boxHits is false for a strip the box crosses with no corner inside either', () => {
    assert.equal(boxHits(boxOf(10, -1, 12, 4), [[0, 0], [30, 0], [30, 2], [0, 2]]), false);
  });

  test('geo: boxHits is true for a box wholly inside a piece', () => {
    assert.equal(boxHits(boxOf(1, 1, 2, 2), squareAt(0, 0, 4)), true);
  });

  test('geo: boxHits is true for a piece that only touches the box, as today', () => {
    assert.equal(boxHits(boxOf(1, 0, 3, 1), squareAt(0, 0, 1)), true);
    assert.equal(boxHits(boxOf(1, 1, 3, 3), squareAt(0, 0, 1)), true);
    assert.equal(boxHits(boxOf(2, 0, 4, 2), [[0, 0], [2, 1], [0, 2]]), true);
  });

  test('geo: boxHits counts a box corner on a piece\'s left or top edge in, and on its right or bottom edge out, as today', () => {
    const piece = squareAt(0, 0, 1);
    assert.equal(boxHits(boxOf(-2, 0.2, 0, 0.8), piece), true);
    assert.equal(boxHits(boxOf(0.2, -2, 0.8, 0), piece), true);
    assert.equal(boxHits(boxOf(1, 0.2, 3, 0.8), piece), false);
    assert.equal(boxHits(boxOf(0.2, 1, 0.8, 3), piece), false);
  });

  test('geo: boxHits is false inside the bounds but outside the outline', () => {
    assert.equal(boxHits(boxOf(0.8, 0.8, 2, 2), [[0, 0], [1, 0], [0, 1]]), false);
    assert.equal(boxHits(boxOf(1.2, 1.2, 1.8, 1.8), [[0, 0], [2, 0], [2, 1], [1, 1], [1, 2], [0, 2]]), false);
  });

  // pieceHitsRect (js/editor.js) as it was before the rule moved to Q.geo, written over a box and a point list.
  function hitsToday(box, pts) {
    const b = geo.bounds(pts);
    if (b.maxX < box.minX || b.minX > box.maxX || b.maxY < box.minY || b.minY > box.maxY) return false;
    const inBox = ([x, y]) => x >= box.minX && x <= box.maxX && y >= box.minY && y <= box.maxY;
    if (pts.some(inBox)) return true;
    const corners = [[box.minX, box.minY], [box.maxX, box.minY], [box.minX, box.maxY], [box.maxX, box.maxY]];
    return corners.some((c) => geo.pointInPolygon(c, pts));
  }

  // A seeded generator, so the 300 cases below are the same on every run.
  function mulberry32(seed) {
    let a = seed;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  test('geo: boxHits agrees with today\'s pieceHitsRect on 300 seeded random cases', () => {
    const next = mulberry32(20261207);
    const onGrid = () => Math.floor(next() * 9) / 2; // 0, 0.5 ... 4: corners and edges often meet
    let hit = 0, miss = 0;
    for (let i = 0; i < 300; i++) {
      const points = Array.from({ length: 3 + Math.floor(next() * 6) }, () => [onGrid(), onGrid()]);
      const [x1, x2, y1, y2] = [onGrid(), onGrid(), onGrid(), onGrid()];
      const box = boxOf(Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2));
      if (i % 10 === 0) {
        if (next() < 0.5) box.maxX = box.minX; else box.maxY = box.minY;
      }
      const expected = hitsToday(box, points);
      assert.equal(boxHits(box, points), expected, `case ${i}: box ${JSON.stringify(box)}, points ${JSON.stringify(points)}`);
      if (expected) hit++; else miss++;
    }
    assert.ok(hit > 50 && miss > 50, `the cases reach both results often (${hit} hits, ${miss} misses)`);
  });

  // ---------------------------------------------------------------- snapTargets, nearestSnap
  // Typed arrays as plain ones, so deepEqual can compare them.
  const listed = ({ xs, ys, order }) => ({ xs: [...xs], ys: [...ys], order: [...order] });

  test('geo: snapTargets merges points within 1e-3 each way, keeping the first given, sorted by x and by y', () => {
    const near = geo.snapTargets([[0, 0], [0.0005, 0.0005], [0.0015, 0]]);
    assert.deepEqual(listed(near.byX), { xs: [0, 0.0015], ys: [0, 0], order: [0, 2] });
    assert.deepEqual(listed(near.byY), { xs: [0, 0.0015], ys: [0, 0], order: [0, 2] });
    const same = geo.snapTargets([[3, 1], [1, 1], [2, 1], [1, 1]]);
    assert.deepEqual(listed(same.byX), { xs: [1, 2, 3], ys: [1, 1, 1], order: [1, 2, 0] });
    assert.deepEqual(listed(same.byY), { xs: [3, 1, 2], ys: [1, 1, 1], order: [0, 1, 2] });
    // [0.0009, 0] is dropped against [0.0018, 0]; [0, 0] is then compared only with points kept, so it stays.
    const chain = geo.snapTargets([[0.0018, 0], [0.0009, 0], [0, 0]]);
    assert.deepEqual(listed(chain.byX), { xs: [0, 0.0018], ys: [0, 0], order: [2, 0] });
    assert.deepEqual(listed(chain.byY), { xs: [0.0018, 0], ys: [0, 0], order: [0, 2] });
  });

  test('geo: the limits a quilt is held to', () => {
    assert.equal(geo.MAX_COORDINATE, 100000);
    assert.equal(geo.MAX_PIECE_SCALE, 1000);
    assert.equal(geo.MAX_OUTLINE_POINTS, 1000);
    assert.deepEqual([100000, -100000, 100000.5, NaN, '5'].map((n) => geo.isCoordinate(n)), [true, true, false, false, false]);
  });

  test('geo: snapTargets returns for points past 2^53 cells', () => {
    assert.deepEqual(listed(geo.snapTargets([[1e17, 0], [0, 0]]).byX).xs, [0, 1e17]);
  });

  test('geo: snapTargets of two touching squares and the quilt\'s corners keeps 9 points', () => {
    const targets = geo.snapTargets([...squareAt(0, 0, 1), ...squareAt(1, 0, 1), [0, 0], [10, 0], [0, 10], [10, 10]]);
    assert.equal(targets.byX.xs.length, 9);
    assert.equal(targets.byY.ys.length, 9);
  });

  // snapDelta's search (js/editor.js) as it was before the search moved to Q.geo: every moving point against every
  // static point, strict <, the first nearest found wins.
  function scan(moving, statics, dx, dy, limit) {
    let bestD = limit * limit, best = null;
    for (const m of moving) {
      const px = m[0] + dx, py = m[1] + dy;
      for (const s of statics) {
        const ex = s[0] - px, ey = s[1] - py;
        const dd = ex * ex + ey * ey;
        if (dd < bestD) {
          bestD = dd;
          best = { ex, ey, point: s };
        }
      }
    }
    return best;
  }

  // A 0.01 grid never puts two different points within 1e-3, where the merge leaves out what a scan would see.
  test('geo: nearestSnap agrees with a full scan on 300 seeded random sets', () => {
    const next = mulberry32(20261208);
    let found = 0, none = 0;
    for (let i = 0; i < 300; i++) {
      const span = [2, 5, 20][Math.floor(next() * 3)];
      const onGrid = () => Math.floor(next() * (span * 100 + 1)) / 100;
      const point = () => [onGrid(), onGrid()];
      const moving = Array.from({ length: 1 + Math.floor(next() * 40) }, point);
      const statics = Array.from({ length: Math.floor(next() * 201) }, point);
      // Exact copies at random places: the merge must keep the one a scan meets first.
      for (let d = 0; d < 10 && statics.length; d++) {
        const [x, y] = statics[Math.floor(next() * statics.length)];
        statics.splice(Math.floor(next() * (statics.length + 1)), 0, [x, y]);
      }
      const dx = onGrid() - span / 2, dy = onGrid() - span / 2, limit = onGrid();
      const expected = scan(moving, statics, dx, dy, limit);
      const note = `set ${i}: dx ${dx}, dy ${dy}, limit ${limit}, moving ${JSON.stringify(moving)}, statics ${JSON.stringify(statics)}`;
      assert.deepEqual(geo.nearestSnap(geo.snapTargets(statics), moving, dx, dy, limit), expected, note);
      if (expected) found++; else none++;
    }
    assert.ok(found > 100 && none > 0, `the sets reach both results (${found} found, ${none} none)`);
  });

  // Four targets 1″ away: the first moving point's win, and of those the first given.
  test('geo: nearestSnap breaks ties as a full scan does', () => {
    const targets = geo.snapTargets([[11, 0], [1, 0], [-1, 0], [9, 0]]);
    assert.deepEqual(geo.nearestSnap(targets, [[0, 0], [10, 0]], 0, 0, 5), { ex: 1, ey: 0, point: [1, 0] });
  });

  test('geo: nearestSnap finds nothing at exactly the limit, or with no targets', () => {
    const targets = geo.snapTargets([[2, 0]]);
    assert.equal(geo.nearestSnap(targets, [[0, 0]], 0, 0, 2), null);
    assert.deepEqual(geo.nearestSnap(targets, [[0, 0]], 0, 0, 2.0001), { ex: 2, ey: 0, point: [2, 0] });
    assert.equal(geo.nearestSnap(geo.snapTargets([]), [[0, 0]], 0, 0, 2), null);
  });

  // A 240 × 240 quilt of 1″ squares, half of them moving: each square's corners go to moving or to static, row by row,
  // then the quilt's 4 corners to static, in the order the editor collects them.
  function halfQuiltDrag(isMoving) {
    const moving = [], statics = [];
    for (let r = 0; r < 240; r++) {
      for (let c = 0; c < 240; c++) (isMoving(r, c) ? moving : statics).push([c, r], [c + 1, r], [c + 1, r + 1], [c, r + 1]);
    }
    statics.push([0, 0], [240, 0], [0, 240], [240, 240]);
    return { moving, statics };
  }

  // Zoomed out to about 1 px per inch, the 10 px snap reaches 10″ (Review Focus 4).
  test.timed('geo: nearestSnap when dragging the left or top half of a quilt at a 10″ limit', () => {
    const left = halfQuiltDrag((r, c) => c < 120), top = halfQuiltDrag((r) => r < 120);
    const leftTargets = geo.snapTargets(left.statics), topTargets = geo.snapTargets(top.statics);
    const leftSnap = test.measure('left half', () => geo.nearestSnap(leftTargets, left.moving, 0.3, 0.45, 10));
    const topSnap = test.measure('top half', () => geo.nearestSnap(topTargets, top.moving, 0.3, 0.45, 10));
    // In floats the seam's rows 128 to 240 tie as the nearest, a hair nearer than the quilt's corner; the first met wins.
    assert.deepEqual(leftSnap?.point, [120, 128]);
    // The quilt's top-left corner, met from the first moving corner: every row-120 target is a hair farther in floats.
    assert.deepEqual(topSnap, { ex: -0.3, ey: -0.45, point: [0, 0] });
  });

  test.timed('geo: snapTargets indexes 115,204 corners', () => {
    const { statics } = halfQuiltDrag((r, c) => c < 120);
    assert.equal(statics.length, 115204);
    const targets = test.measure('snapTargets', () => geo.snapTargets(statics));
    assert.equal(targets.byX.xs.length, 29163);
    assert.equal(targets.byY.ys.length, 29163);
  });

  // ---------------------------------------------------------------- buildShape
  // Expected point count, area and bounding box for each shape type at its default size.
  const SHAPES = {
    square: { n: 4, area: 9, w: 3, h: 3 },
    rectangle: { n: 4, area: 18, w: 6, h: 3 },
    hst: { n: 3, area: 4.5, w: 3, h: 3 },
    qst: { n: 3, area: 9, w: 6, h: 3 },
    rightTriangle: { n: 3, area: 6, w: 4, h: 3 },
    isoTriangle: { n: 3, area: 9, w: 6, h: 3 },
    equilateral: { n: 3, area: 4 * SQRT3, w: 4, h: 2 * SQRT3 },
    diamond: { n: 4, area: 7.5, w: 3, h: 5 },
    angleDiamond: { n: 4, area: 2 * SQRT3, w: 2, h: 2 * SQRT3 },
    halfDiamond: { n: 3, area: SQRT3, w: 2 * SQRT3, h: 1 },
    quarterDiamond: { n: 3, area: SQRT3 / 2, w: SQRT3, h: 1 },
    parallelogram: { n: 4, area: 8, w: 6, h: 2 },
    trapezoid: { n: 4, area: 6.75, w: 6, h: 1.5 },
    hexagon: { n: 6, area: 6 * SQRT3, w: 4, h: 2 * SQRT3 },
    halfHexagon: { n: 4, area: 3 * SQRT3, w: 4, h: SQRT3 },
    octagon: { n: 8, area: 8 * (1 + SQRT2), w: 2 * (1 + SQRT2), h: 2 * (1 + SQRT2) },
    // Regular pentagon, side 2: area = s² · √(5(5 + 2√5)) / 4.
    polygon: { n: 5, area: Math.sqrt(5 * (5 + 2 * Math.sqrt(5))), w: 1 + Math.sqrt(5), h: (1 + Math.cos(Math.PI / 5)) / Math.sin(Math.PI / 5) },
    kite: { n: 4, area: 7.5, w: 3, h: 5 },
    // 5-point star: 2n triangles of ½·R·r·sin(π/n).
    star: { n: 10, area: 5 * 3 * 1.3 * Math.sin(Math.PI / 5), w: 6 * Math.cos(Math.PI / 10), h: 3 + 3 * Math.cos(Math.PI / 5) },
    // Circles are 72-gons / 24-step arcs, so areas are the polygon's, a little under πr².
    circle: { n: 72, area: 36 * 4 * Math.sin((5 * Math.PI) / 180), w: 4, h: 4 },
    quarterCircle: { n: 26, area: 24 * 8 * Math.sin((3.75 * Math.PI) / 180), w: 4, h: 4 },
    drunkardsPath: { n: 28, area: 16 - 24 * 0.5 * 6.25 * Math.sin((3.75 * Math.PI) / 180), w: 4, h: 4 },
  };

  test('every shape type has an expected-values row in this test', () => {
    assert.deepEqual(Object.keys(geo.SHAPE_TYPES).sort(), Object.keys(SHAPES).sort());
  });

  test.each('buildShape default points, area and bounds',
    Object.entries(SHAPES).map(([label, want]) => ({ label, want })), ({ label, want }) => {
      const pts = geo.buildShape(label, {});
      const b = geo.bounds(pts);
      assert.equal(pts.length, want.n, 'point count');
      assert.near(geo.polygonArea(pts), want.area, 1e-3, 'area');
      assert.equal(b.minX, 0, 'minX');
      assert.equal(b.minY, 0, 'minY');
      assert.near(b.w, want.w, 1e-3, 'width');
      assert.near(b.h, want.h, 1e-3, 'height');
    });

  test('buildShape: an HST is half the square of the same size', () => {
    const sq = geo.polygonArea(geo.buildShape('square', { size: 5 }));
    const hst = geo.polygonArea(geo.buildShape('hst', { size: 5 }));
    assert.equal(sq, 25);
    assert.equal(hst, 12.5);
  });

  test.each('buildShape square parameters', [
    { label: 'negative', size: -1, area: 9 },
    { label: 'zero', size: 0, area: 9 },
    { label: 'invalid string', size: 'abc', area: 9 },
    { label: 'numeric string', size: '5', area: 25 },
  ], ({ size, area }) => assert.equal(geo.polygonArea(geo.buildShape('square', { size })), area));

  test('buildShape: polygon sides are rounded and at least 3', () => {
    assert.equal(geo.buildShape('polygon', { sides: 1, side: 2 }).length, 3);
    assert.equal(geo.buildShape('polygon', { sides: 6.6, side: 2 }).length, 7);
  });

  test('shapeParams: a polygon\'s sides and a star\'s points are whole numbers from 3 to 100', () => {
    assert.equal(geo.shapeParams('star', { points: 1e9, outer: 3, inner: 1.3 }).points, 100);
    assert.equal(geo.shapeParams('polygon', { sides: 2.4, side: 2 }).sides, 3);
    assert.equal(geo.shapeParams('polygon', { sides: 6.6, side: 2 }).sides, 7);
    assert.equal(geo.shapeParams('polygon', { sides: 100.4, side: 2 }).sides, 100);
    assert.equal(geo.shapeParams('polygon', { sides: Infinity, side: 2 }).sides, 5, 'a value that is not finite gives the default');
    assert.equal(geo.shapeParams('star', { points: 12 }).points, 12);
    assert.equal(geo.shapeParams('star', { points: 1e9 }).outer, 3, 'a size is not limited');
    assert.equal(geo.shapeParams('square', { size: 1e9 }).size, 1e9, 'a size is not limited');
    assert.equal(geo.buildShape('star', { points: 1e9 }).length, 200);
    assert.equal(geo.buildShape('polygon', { sides: 1e9, side: 2 }).length, 100);
  });

  // ---------------------------------------------------------------- diamonds by side and angle, half and quarter diamonds, half hexagon
  const sizeOf =(type, params) => geo.bounds(geo.buildShape(type, params));

  test('buildShape: a diamond by side and angle, a half diamond, a quarter diamond and a half hexagon at their defaults', () => {
    assert.deepEqual(geo.buildShape('angleDiamond', {}), [[1, 0], [2, 1.7321], [1, 3.4641], [0, 1.7321]]);
    assert.deepEqual(geo.buildShape('halfDiamond', {}), [[0, 0], [3.4641, 0], [1.7321, 1]]);
    assert.deepEqual(geo.buildShape('quarterDiamond', {}), [[0, 0], [1.7321, 0], [0, 1]]);
    assert.deepEqual(geo.buildShape('halfHexagon', {}), [[1, 0], [3, 0], [4, 1.7321], [0, 1.7321]]);
    assert.deepEqual(geo.buildShape('angleDiamond', {}), geo.buildShape('diamond', { w: 2, h: 3.4641 }), 'the 60° diamond the library holds');
    assert.deepEqual(geo.buildShape('halfHexagon', {}), geo.buildShape('trapezoid', { top: 2, bottom: 4, h: 1.7321 }), 'the trapezoid it was drawn as');
  });

  test('buildShape: a diamond by side and angle is as wide and tall as its angle makes it', () => {
    const size = (angle) => { const b = sizeOf('angleDiamond', { side: 2, angle }); return [b.w, b.h]; };
    assert.pointsNear(size(30), [1.0353, 3.8637], 1e-4);
    assert.pointsNear(size(45), [1.5307, 3.6955], 1e-4);
    assert.pointsNear(size(60), [2, 2 * SQRT3], 1e-4);
  });

  test('buildShape: half and quarter diamonds and the half hexagon grow with their side', () => {
    const size = (type) => { const b = sizeOf(type, { side: 3 }); return [b.w, b.h]; };
    assert.pointsNear(size('halfDiamond'), [5.1962, 1.5], 1e-4);
    assert.pointsNear(size('quarterDiamond'), [2.5981, 1.5], 1e-4);
    assert.equal(sizeOf('halfHexagon', { side: 3 }).w, 6);
  });

  test('geo: the table lists the diamonds side by side, and the half hexagon after the hexagon', () => {
    const types = Object.keys(geo.SHAPE_TYPES);
    assert.deepEqual(types.slice(types.indexOf('diamond'), types.indexOf('diamond') + 4), ['diamond', 'angleDiamond', 'halfDiamond', 'quarterDiamond']);
    assert.equal(types[types.indexOf('hexagon') + 1], 'halfHexagon');
  });

  test('shapeParams: a size with choices keeps a number or a number in a string that is listed, and is otherwise its default', () => {
    const angles = [30, 45, 60, '45', 90, 72, 0, -60, 'abc', null, true, [45], 1e308];
    assert.deepEqual(angles.map((angle) => geo.shapeParams('angleDiamond', { side: 2, angle }).angle), [30, 45, 60, 45, 60, 60, 60, 60, 60, 60, 60, 60, 60]);
    assert.deepEqual(geo.shapeParams('angleDiamond', { side: 3 }), { side: 3, angle: 60 }, 'a missing angle');
  });

  // Guard: holds before the new types (no size is in degrees yet) and keeps the shape dialog's degree sign tied to a list.
  test('geo: every size in degrees carries a list of choices', () => {
    const sizes = Object.values(geo.SHAPE_TYPES).flatMap((def) => def.params);
    for (const size of sizes.filter((s) => s.unit === 'deg')) assert.ok(Array.isArray(size.choices) && size.choices.length > 0, `${size.key} has choices`);
  });

  // ---------------------------------------------------------------- the same outline
  const fromCorner = (points, start) => points.slice(start).concat(points.slice(0, start));

  test('geo: sameOutline matches the same corners in the same order, within a thousandth', () => {
    const sq = geo.buildShape('square', { size: 3 });
    const shifted = (by) => sq.map(([x, y]) => [x + by, y]);
    assert.equal(geo.sameOutline(sq, shifted(0.0005)), true, 'shifted 0.0005');
    assert.equal(geo.sameOutline(sq, shifted(0.002)), false, 'shifted 0.002');
    assert.equal(geo.sameOutline(sq, fromCorner(sq, 1)), false, 'the same corners from another start');
    assert.equal(geo.sameOutline(sq.slice(0, 3), sq), false, 'a shorter list');
    assert.equal(geo.sameOutline(sq, sq.slice(0, 3)), false, 'a longer list');
  });

  test('geo: sameOutlineFromAnyCorner matches from any start corner, either way round', () => {
    const H = geo.buildShape('halfHexagon', { side: 2 });
    const reversed = H.slice().reverse();
    for (let start = 0; start < H.length; start++) {
      assert.equal(geo.sameOutlineFromAnyCorner(H, fromCorner(H, start)), true, `from corner ${start}`);
      assert.equal(geo.sameOutlineFromAnyCorner(H, fromCorner(reversed, start)), true, `the other way round, from corner ${start}`);
    }
    const quarter = geo.buildShape('quarterDiamond', { side: 2 });
    const widest = Math.max(...quarter.map(([x]) => x));
    const mirrored = quarter.map(([x, y]) => [widest - x, y]);
    assert.pointsNear(mirrored, [[1.7321, 0], [0, 0], [1.7321, 1]], 1e-9, 'the quarter diamond mirrored left to right');
    assert.equal(geo.sameOutlineFromAnyCorner(quarter, mirrored), false, 'a mirrored outline');
    const square = (size) => geo.buildShape('square', { size });
    assert.equal(geo.sameOutlineFromAnyCorner(square(3), square(2)), false, 'a square of another size');
  });

  // ---------------------------------------------------------------- pieces
  // A 4 × 2 rectangle; a piece's x, y is where its bounding-box centre sits in the quilt.
  const rect = () => ({ points: geo.buildShape('rectangle', { w: 4, h: 2 }) });

  test('pieceWorldPoints centres the shape on the piece position', () => {
    const pts = geo.pieceWorldPoints({ x: 10, y: 20 }, rect());
    assert.pointsNear(pts, [[8, 19], [12, 19], [12, 21], [8, 21]]);
  });

  test('pieceWorldPoints rotates about the centre', () => {
    const pts = geo.pieceWorldPoints({ x: 10, y: 20, rotation: 90 }, rect());
    assert.pointsNear(pts, [[11, 18], [11, 22], [9, 22], [9, 18]]);
  });

  test('pieceWorldPoints mirrors with flipX / flipY', () => {
    const hst = { points: geo.buildShape('hst', { size: 2 }) };
    assert.pointsNear(geo.pieceWorldPoints({ x: 0, y: 0, flipX: -1 }, hst), [[1, -1], [-1, -1], [1, 1]]);
    assert.pointsNear(geo.pieceWorldPoints({ x: 0, y: 0, flipY: -1 }, hst), [[-1, 1], [1, 1], [-1, -1]]);
  });

  test('pieceWorldPoints scales about the centre', () => {
    const pts = geo.pieceWorldPoints({ x: 10, y: 20, scale: 2 }, rect());
    assert.pointsNear(pts, [[6, 18], [14, 18], [14, 22], [6, 22]]);
  });

  test('pieceMatrix with no transform is a translate to the top-left corner', () => {
    assert.pointsNear(geo.pieceMatrix({ x: 10, y: 20 }, rect()), [1, 0, 0, 1, 8, 19]);
  });

  test('shapeBounds caches by points array', () => {
    const shape = rect();
    assert.equal(geo.shapeBounds(shape), geo.shapeBounds(shape));
    assert.deepEqual(geo.shapeBounds(shape), { minX: 0, minY: 0, maxX: 4, maxY: 2, w: 4, h: 2 });
  });

  test('fabric tiles: zoom follows the print, and legacy zero pixel sides still give finite dimensions', () => {
    const piece = { scale: 3, fill: { zoom: 1.5 } };
    const tile = (imgW, imgH) => geo.fabricTile(piece, { widthIn: 8, imgW, imgH });
    assert.deepEqual(tile(120, 90), { w: 12, h: 9 });
    assert.deepEqual(tile(0, 1), tile(1, 1));
    assert.deepEqual(tile(6, 0), { w: 12, h: 2 });
  });

  test('fabricMatrix centres the fabric and undoes the piece scale', () => {
    // No fill, no flip, no scale: the fabric is centred on the shape.
    assert.pointsNear(geo.fabricMatrix({ x: 0, y: 0 }, rect()), [1, 0, 0, 1, 2, 1]);
    // A piece drawn at twice the size gets fabric scaled by ½ so the print stays the same size.
    assert.pointsNear(geo.fabricMatrix({ x: 0, y: 0, scale: 2 }, rect()), [0.5, 0, 0, 0.5, 2, 1]);
  });

  test('geo: rotateAround turns a point about a centre', () => {
    assert.deepEqual(geo.rotateAround([4.5, 1.5], [3, 1.5], 90).map(geo.round), [3, 3]);
  });

  test('geo: normAngle keeps an angle from 0 up to 360, to 3 places', () => {
    const norm = (deg) => geo.normAngle(deg);
    assert.deepEqual([-90, 370, 359.9999, 45.12345].map(norm), [270, 10, 0, 45.123]);
  });

  test('geo: normAngle brings an angle of any size into 0 up to 360', () => {
    for (const deg of [1e308, -1e308, 1e306, 1.8e305, 3.6e8, -3.6e8]) {
      const angle = Q.geo.normAngle(deg);
      assert.ok(angle >= 0 && angle < 360, `${deg} gives ${angle}`);
    }
    assert.equal(Q.geo.normAngle(1e308), 296);
    assert.equal(Q.geo.normAngle(-1e308), 64);
    assert.equal(Q.geo.normAngle(1e306), 288);
  });

  test('geo: normAngle gives what it gave before for angles a quilter can type', () => {   // guard
    for (const [deg, want] of [[-725, 355], [405, 45], [360, 0], [45.12345, 45.123], [-0.0004, 0], [359.9996, 0], [1e15, 280]]) {
      assert.equal(Q.geo.normAngle(deg), want, `${deg}`);
    }
  });

  const SQUARE_3 = { points: Q.geo.buildShape('square', { size: 3 }) };
  const turnedPiece = (rotation) => ({ x: 5, y: 5, rotation, flipX: 1, flipY: 1, scale: 1 });

  test('geo: a piece turned by an angle of any size has a finite outline', () => {
    for (const rotation of [1e308, -1e308, 6e307]) {
      const outline = Q.geo.pieceWorldPoints(turnedPiece(rotation), SQUARE_3);
      assert.ok(outline.flat().every(Number.isFinite), `${rotation} gives ${JSON.stringify(outline)}`);
    }
  });

  test('geo: a piece turned by less than a full turn is drawn as before', () => {   // guard
    // The outlines the code gave before an angle was brought within one turn first.
    const before = [
      [0, [[3.5, 3.5], [6.5, 3.5], [6.5, 6.5], [3.5, 6.5]]],
      [30, [[4.450961894323342, 2.950961894323342], [7.049038105676658, 4.450961894323342], [5.549038105676658, 7.049038105676658], [2.950961894323342, 5.549038105676658]]],
      [45, [[5, 2.878679656440357], [7.121320343559643, 5], [5, 7.121320343559643], [2.8786796564403576, 5]]],
      [90, [[6.5, 3.5], [6.5, 6.5], [3.5, 6.5], [3.5, 3.5]]],
      [180, [[6.5, 6.5], [3.5, 6.5], [3.4999999999999996, 3.5000000000000004], [6.5, 3.5]]],
      [270, [[3.5, 6.5], [3.4999999999999996, 3.5], [6.5, 3.4999999999999996], [6.5, 6.499999999999999]]],
      [359.999, [[3.4999738202896844, 3.5000261801672417], [6.499973819832759, 3.4999738202896844], [6.500026179710316, 6.499973819832759], [3.5000261801672417, 6.500026179710316]]],
    ];
    for (const [rotation, outline] of before) {
      assert.deepEqual(Q.geo.pieceWorldPoints(turnedPiece(rotation), SQUARE_3), outline, `${rotation}`);
    }
  });

  test('geo: pieceScale reads a missing, zero, negative or non-number scale as 1', () => {
    const scale = (piece) => geo.pieceScale(piece);
    assert.equal(scale({ scale: 2 }), 2);
    assert.deepEqual([{ scale: -1 }, { scale: Infinity }, { scale: '2' }, { scale: 0 }, {}].map(scale), [1, 1, 1, 1, 1]);
  });

  test('cutting: shapeParams repairs what buildShape repairs', () => {
    assert.deepEqual(Q.geo.shapeParams('square', { size: 0 }), { size: 3 });
    assert.deepEqual(Q.geo.shapeParams('square', { size: '4' }), { size: 4 });
    assert.equal(Q.geo.shapeParams('custom', null), null); assert.equal(Q.geo.shapeParams('square', null), null);
    assert.equal(Q.geo.shapeParams('square', [4]), null);
    assert.equal(Q.geo.shapeParams('square', 'x'), null);
    assert.equal(Q.geo.buildShape('unknownShape', {}), null);
    assert.equal(Q.geo.buildShape('__proto__', {}), null);
    assert.equal(Q.geo.buildShape('square', null), null);
    assert.equal(Q.geo.buildShape('square', [4]), null);
  });

  test('geometry: drunkardsPath omits duplicate corners when r reaches or rounds to size', () => {
    const normal = geo.buildShape('drunkardsPath', { size: 4, r: 2.5 });
    assert.equal(normal.length, 28);
    assert.ok(geo.offsetOutline(normal, 0.25).points.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)));
    for (const r of [4, 6, 3.99999]) {
      const full = geo.buildShape('drunkardsPath', { size: 4, r });
      assert.equal(full.length, 26, `r=${r}`);
      for (let i = 0; i < full.length; i++) {
        const a = full[i], b = full[(i + 1) % full.length];
        assert.ok(Math.hypot(b[0] - a[0], b[1] - a[1]) > 1e-6, `r=${r}, zero-length edge at ${i}`);
      }
      const cut = geo.offsetOutline(full, 0.25);
      assert.ok(cut, `r=${r}: cutting line exists`);
      assert.ok(cut.points.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)), `r=${r}: finite points`);
    }
  });

  test('geometry: offsetOutline and isSimplePolygon clean or reject degenerate and invalid inputs', () => {
    const dupSquare = geo.offsetOutline([[0, 0], [0, 0], [4, 0], [4, 4], [0, 4]], 0.25);
    assert.ok(dupSquare && dupSquare.points.length === 4);
    assert.ok(dupSquare.points.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)));
    const closedTri = geo.offsetOutline([[0, 0], [10, 0], [10, 5], [0, 0]], 0.25);
    assert.ok(closedTri && closedTri.points.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)));
    const sq = [[0, 0], [4, 0], [4, 4], [0, 4]];
    for (const badDistance of [0, -0.25, NaN, Infinity, '0.25']) assert.equal(geo.offsetOutline(sq, badDistance), null, `distance ${badDistance}`);
    assert.equal(geo.offsetOutline([[0, 0], [2, 0], [4, 0]], 0.25), null, 'collinear');
    assert.equal(geo.offsetOutline([[0, 0], [NaN, 0], [4, 4]], 0.25), null, 'NaN point');
    assert.equal(geo.offsetOutline(null, 0.25), null, 'non-array');
    assert.equal(geo.isSimplePolygon(sq), true);
    assert.equal(geo.isSimplePolygon([[NaN, NaN], [4, 0], [4, 4]]), false, 'NaN vertex');
    assert.equal(geo.isSimplePolygon([[0, 0], [0, 0], [4, 0], [4, 4]]), false, 'zero-length edge');
    assert.equal(geo.isSimplePolygon([[0, 0], [2, 0], [4, 0]]), false, 'collinear triangle');
    assert.equal(geo.isSimplePolygon(null), false, 'non-array');
  });

  test('geometry: signedArea is positive anticlockwise and negative clockwise', () => {
    const box = [[0, 0], [2, 0], [2, 1], [0, 1]];
    assert.equal(Q.geo.signedArea(box), 2);
    assert.equal(Q.geo.signedArea(box.slice().reverse()), -2);
  });

  // ---------------------------------------------------------------- offsetOutline
  // The cutting line at a ¼″ seam allowance, against the printable templates design's table (Part 1 §3), to 4 places.
  const SEAM = 0.25, PLACES = 1e-4;
  const cuttingLine = (points, seam = SEAM) => geo.offsetOutline(points, seam);
  const distanceFrom = (centre, p) => Math.hypot(p[0] - centre[0], p[1] - centre[1]);
  const middle = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  // A slot cut into a 3″ square from its top edge, from x = left to x = right, 2″ deep.
  const slot = (left, right) => [[0, 0], [3, 0], [3, 3], [right, 3], [right, 1], [left, 1], [left, 3], [0, 3]];
  const SEAM_SQUARE = [[-0.25, -0.25], [3.25, -0.25], [3.25, 3.25], [-0.25, 3.25]];

  test('geometry: offsetOutline moves a hexagon out by the seam allowance', () => {
    const line = cuttingLine(geo.buildShape('hexagon', { side: 2 }));
    assert.pointsNear(line.points, [[4.2887, 1.7321], [3.1443, 3.7141], [0.8557, 3.7141], [-0.2887, 1.7321], [0.8557, -0.25], [3.1443, -0.25]], PLACES);
    assert.equal(line.flats, 0);
  });

  test('geometry: offsetOutline mitres a kite\'s 90° and 46° points', () => {
    const line = cuttingLine(geo.buildShape('kite', { w: 3, h: 5, cross: 1.5 }));
    assert.pointsNear(line.points, [[1.5, -0.3536], [3.2965, 1.4429], [1.5, 5.6346], [-0.2965, 1.4429]], PLACES);
    assert.equal(line.flats, 0);
  });

  test('geometry: offsetOutline keeps a 30° point mitred', () => {
    const outline = geo.buildShape('quarterDiamond', { side: 2 }), line = cuttingLine(outline);
    assert.pointsNear(line.points, [[-0.25, -0.25], [2.6651, -0.25], [-0.25, 1.433]], PLACES);
    assert.near(distanceFrom(outline[1], line.points[1]), 0.9659, PLACES, 'the tip from its corner');
    assert.equal(line.flats, 0);
  });

  test('geometry: offsetOutline cuts a 20° point flat one seam allowance beyond it', () => {
    const line = cuttingLine([[0, 0], [4, 0], [0, 1.4559]]);
    assert.pointsNear(line.points, [[-0.25, -0.25], [4.2098, -0.25], [4.2826, 0.1632], [-0.25, 1.8129]], PLACES);
    assert.equal(line.flats, 1);
    assert.near(distanceFrom([4, 0], middle(line.points[1], line.points[2])), 0.25, PLACES, 'the flat\'s middle from the point');
  });

  test('geometry: offsetOutline moves a 36° point out by s / sin 18°', () => {
    const line = cuttingLine([[0, 0], [2.5994, 0], [1.2997, 4]]);
    assert.pointsNear(line.points, [[-0.3441, -0.25], [2.9435, -0.25], [1.2997, 4.809]], PLACES);
    assert.near(distanceFrom([1.2997, 4], line.points[2]), SEAM / Math.sin((18 * Math.PI) / 180), PLACES);
    assert.equal(line.flats, 0);
  });

  test('geometry: offsetOutline moves the Drunkard\'s Path curve in', () => {
    const line = cuttingLine(geo.buildShape('drunkardsPath', { size: 3, r: 2 }));
    assert.equal(line.points.length, 28);
    assert.pointsNear(line.points.slice(0, 6), [[1.7581, -0.25], [3.25, -0.25], [3.25, 3.25], [-0.25, 3.25], [-0.25, 1.7581], [0.1145, 1.7461]], PLACES);
    line.points.slice(5).forEach((p, i) => assert.near(distanceFrom([0, 0], p), 1.749866, PLACES, 'corner ' + (i + 5)));
  });

  test('geometry: offsetOutline leaves a curve tighter than the seam allowance as a short chamfer', () => {
    const line = cuttingLine(geo.buildShape('drunkardsPath', { size: 3, r: 0.2 }));
    assert.pointsNear(line.points, [[-0.0425, -0.25], [3.25, -0.25], [3.25, 3.25], [-0.25, 3.25], [-0.25, -0.0425], [-0.0486, -0.0486]], PLACES);
  });

  test('geometry: offsetOutline keeps a 4″ circle round', () => {
    const line = cuttingLine(geo.buildShape('circle', { d: 4 }));
    assert.equal(line.points.length, 72);
    line.points.forEach((p, i) => assert.near(distanceFrom([2, 2], p), 2.250238, PLACES, 'corner ' + i));
  });

  test('geometry: offsetOutline fills a slot no wider than two seam allowances', () => {
    assert.pointsNear(cuttingLine(slot(1.3, 1.7)).points, SEAM_SQUARE, PLACES, '0.4″');
    assert.pointsNear(cuttingLine(slot(1.25, 1.75)).points, SEAM_SQUARE, PLACES, '0.5″');
    assert.pointsNear(cuttingLine(slot(1.2, 1.8)).points,
      [[-0.25, -0.25], [3.25, -0.25], [3.25, 3.25], [1.55, 3.25], [1.55, 1.25], [1.45, 1.25], [1.45, 3.25], [-0.25, 3.25]], PLACES, '0.6″');
  });

  test('geometry: offsetOutline is null when the seam allowance would overlap itself', () => {
    assert.equal(cuttingLine(fx.ring(1.85, 2.15)), null, 'a 0.3″ gap');
    assert.pointsNear(cuttingLine(fx.ring(1.7, 2.3)).points, [[-0.25, -0.25], [4.25, -0.25], [4.25, 1.95], [2.75, 1.95], [2.75, 1.25], [1.25, 1.25],
      [1.25, 2.75], [2.75, 2.75], [2.75, 2.05], [4.25, 2.05], [4.25, 4.25], [-0.25, 4.25]], PLACES, 'a 0.6″ gap');
  });

  test('geometry: offsetOutline keeps the outline\'s direction', () => {
    assert.pointsNear(cuttingLine([[0, 0], [0, 3], [3, 3], [3, 0]]).points, [[-0.25, -0.25], [-0.25, 3.25], [3.25, 3.25], [3.25, -0.25]], PLACES, 'clockwise');
    assert.pointsNear(cuttingLine([[0, 0], [3, 0], [3, 3], [0, 3]]).points, SEAM_SQUARE, PLACES, 'anticlockwise');
  });

  // The shortest distance from p to any edge of the outline.
  function distanceToOutline(p, outline) {
    return Math.min(...outline.map((a, i) => {
      const b = outline[(i + 1) % outline.length], ab = [b[0] - a[0], b[1] - a[1]];
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1]) / (ab[0] * ab[0] + ab[1] * ab[1])));
      return Math.hypot(p[0] - a[0] - t * ab[0], p[1] - a[1] - t * ab[1]);
    }));
  }

  function checkAllowance(outline, line, seam) {
    assert.ok(line && geo.isSimplePolygon(line.points));
    for (const p of outline) {
      assert.ok(geo.pointInPolygon(p, line.points));
      assert.ok(distanceToOutline(p, line.points) >= seam - 1e-9);
    }
    for (const p of line.points) assert.ok(distanceToOutline(p, outline) >= seam - 1e-9);
  }

  test('geometry: a collapsed edge beside a sharp tip preserves the flat and the full allowance in either winding', () => {
    // The flat ends on the vertical side when the short return from the tip
    // disappears. A narrow projection may still be inside a bad cut.
    for (const dx of [0.125, 0.375]) for (const seam of fx.seams) for (const angle of [0, 37, 90]) {
      const points = [[4.5 + dx, 1.875], [4.5, 1], [4.5, 4], [0, 4], [0, 0], [4.5, 0]];
      const rotated = points.map(p => geo.rotateAround(p, [0, 0], angle));
      for (const outline of [rotated, rotated.slice().reverse()]) {
        const line = cuttingLine(outline, seam);
        checkAllowance(outline, line, seam);
        assert.equal(line.flats, 1);
        assert.near(distanceToOutline(rotated[0], line.points), seam);
      }
    }
  });

  test('geometry: competing collapses give the same cut from every corner, winding and rigid pose', () => {
    for (const [points, seam, count] of [
      [[[0, 0], [4, 0], [4.25, 0.125], [3.25, 0.25], [4.25, 0.375], [4, 4], [0, 4]], 0.25, 6],
      [[[0, 0], [4, 0], [4.25, 0.375], [3.5, 0.5], [4, 0.625], [4, 4], [0, 4]], 0.25, 6],
      // Both sides of the V close simultaneously. A slot with unequal sides keeps the longer side's overhang.
      [[[0, 0], [4, 0], [4, 1], [3, 1.25], [4, 1.5], [4, 4], [0, 4]], 0.375, 4],
      [[[0, 0], [4, 0], [4, 1], [2, 1], [2, 1.25], [3, 1.25], [3, 4], [0, 4]], 0.25, 6],
      // The proposed diagonal cuts into the ½″ allowance.
      [[[3.375, 0], [3.5, 0.125], [3.25, 0.125], [3, 0.375], [4, 0.375], [4, 4], [0, 4], [0, 0]], 0.5, 0],
    ]) {
      const reference = cuttingLine(points, seam);
      for (const angle of [0, 37, 90]) for (const flip of [1, -1]) {
        const pose = M.chain(M.translate(17, -9), M.rotate(angle), M.scale(flip, 1));
        const moved = points.map(p => M.apply(pose, p));
        for (let i = 0; i < points.length; i++) for (const reverse of [false, true]) {
          const outline = moved.slice(i).concat(moved.slice(0, i));
          if (reverse) outline.reverse();
          const line = cuttingLine(outline, seam);
          if (!count) {
            assert.equal(line, null);
            continue;
          }
          checkAllowance(outline, line, seam);
          assert.equal(line.points.length, count);
          assert.equal(Math.sign(geo.signedArea(line.points)), Math.sign(geo.signedArea(outline)));
          for (const p of reference.points) assert.ok(line.points.some(q => distanceFrom(M.apply(pose, p), q) < 1e-9));
        }
      }
    }
  });

  test('geometry: isolated tips keep the geometric mitre until its length exceeds four seams', () => {
    for (const degrees of [20, 28, 30, 45, 60]) for (const seam of fx.seams) {
      const half = degrees * Math.PI / 360, height = 0.5 / Math.tan(half);
      const line = cuttingLine([[0.5, 0], [1, height], [0, height]], seam);
      const mitre = seam / Math.sin(half), clipped = mitre > 4 * seam;
      assert.equal(line.flats, clipped ? 1 : 0);
      assert.near(Math.min(...line.points.map(p => p[1])), -(clipped ? seam : mitre));
    }
  });

  // GUARD: a property of every cutting line, not a value; it holds from the first build of offsetOutline.
  test('geometry: every corner of a cutting line is at least the seam allowance from the outline', () => {
    const shapes = [['hexagon', { side: 2 }], ['kite', { w: 3, h: 5, cross: 1.5 }], ['star', { points: 5, outer: 3, inner: 1.3 }],
      ['circle', { d: 4 }], ['drunkardsPath', { size: 3, r: 2 }]];
    for (const [type, params] of shapes) for (const seam of [0.125, 0.5]) {
      const outline = geo.buildShape(type, params), note = type + ' at ' + seam;
      cuttingLine(outline, seam).points.forEach((p, i) => assert.ok(distanceToOutline(p, outline) >= seam - 1e-9, note + ', corner ' + i));
    }
  });

  // tests/index.html sets QUILT_GEOMETRY_OPTIONS before geometry.js loads. Its onEdgesMeet callback counts full
  // edge comparisons in the simple-polygon test.
  test('geometry: offsetOutline compares two edges in full only where their boxes meet', () => {
    const meter = globalThis.QUILT_GEOMETRY_OPTIONS, n = 1000;
    const counted = (points) => {
      const before = meter.edgesMeetCalls, line = cuttingLine(points);
      return { line, comparisons: meter.edgesMeetCalls - before };
    };
    const pairs = (corners) => (corners * (corners - 3)) / 2;
    const angle = (i) => (2 * Math.PI * i) / n;
    const round = counted(Array.from({ length: n }, (_, i) => [10 + 10 * Math.cos(angle(i)), 10 + 10 * Math.sin(angle(i))]));
    assert.equal(round.line.points.length, n);
    assert.ok(round.comparisons < n, round.comparisons + ' comparisons in full for ' + n + ' corners, of ' + pairs(n) + ' pairs');
    // A right triangle with a 1″ notch in its upright side: the hypotenuse's box holds the notch's edges, so the meter
    // must count some comparisons, though fewer than every pair.
    const notched = counted([[0, 0], [4, 0], [4, 1], [3, 1], [3, 2], [4, 2], [4, 4]]);
    assert.equal(notched.line.points.length, 7);
    assert.ok(notched.comparisons > 0 && notched.comparisons < pairs(7), notched.comparisons + ' comparisons in full of ' + pairs(7) + ' pairs');
  });

  // Q.quiltChecks rules that js/borders.js shares. Here, not in tests/quilt-checks.test.js, which no lane edits.
  test('checks: readable leaves out missing and unreadable shapes and boxes the rest', () => {
    const sq = fx.shape('square', { size: 3 }), flat = fx.custom([[0, 0], [2, 0]]);
    const good = fx.at(sq, 1, 2), gone = fx.piece(sq, { shapeId: 'gone' }), bad = fx.piece(flat);
    const items = Q.quiltChecks.readable(fx.state({ shapes: [sq, flat], pieces: [gone, good, bad] }));
    assert.equal(items.length, 1);
    assert.equal(items[0].piece, good);
    assert.equal(items[0].shape, sq);
    const b = items[0].box;
    assert.pointsNear([[b.minX, b.minY], [b.maxX, b.maxY]], [[1, 2], [4, 5]]);
  });
  test('checks: reachesOutside counts a box only past an edge by more than NEAR', () => {
    const out = (minX, minY, maxX, maxY) => Q.quiltChecks.reachesOutside({ minX, minY, maxX, maxY }, 36, 30);
    assert.deepEqual([out(0, 0, 36, 30), out(-0.005, -0.005, 36.005, 30.005)], [false, false]);
    assert.deepEqual([out(-0.02, 0, 36, 30), out(0, -0.02, 36, 30), out(0, 0, 36.02, 30), out(0, 0, 36, 30.02)], [true, true, true, true]);
  });

  test('geometry (R14): buildShape defaults omitted params, freezes normalized vertices and cached bounds', () => {
    const sq = Q.geo.buildShape('square');
    assert.deepEqual(sq, [[0, 0], [3, 0], [3, 3], [0, 3]]);
    assert.equal(Object.isFrozen(sq), true, 'outer points array is frozen');
    assert.equal(sq.every((pt) => Object.isFrozen(pt)), true, 'every [x, y] vertex tuple is frozen');
    const shape = { id: 's1', type: 'square', params: { size: 3 }, points: sq };
    const b = Q.geo.shapeBounds(shape);
    assert.equal(Object.isFrozen(b), true, 'cached shapeBounds result is frozen');
    let threwPt = false, threwBox = false;
    try { sq[0][0] = 99; } catch (e) { threwPt = e instanceof TypeError; }
    try { b.w = 99; } catch (e) { threwBox = e instanceof TypeError; }
    assert.equal(threwPt, true, 'mutating frozen vertex throws TypeError');
    assert.equal(threwBox, true, 'mutating frozen bounds throws TypeError');
    // Normalized negative-zero input becomes +0 (plain round((-0) - 0) yields -0; roundWithoutMinusZero yields +0).
    const nz = Q.geo.normalize([[0, 0], [-0, 2], [2, 0]]);
    assert.equal(Object.is(nz[1][0], -0), false, 'no -0 in normalized points');
    assert.equal(Object.is(nz[1][0], 0), true, 'normalized -0 becomes +0');
  });

  test('geometry (R17): unified 2D vector primitives dot, cross, cross3, dist, unit and separated Q.shapeLabels', () => {
    assert.equal(Q.geo.dot([3, 4], [2, -1]), 2);
    assert.equal(Q.geo.cross([3, 0], [0, 4]), 12);
    assert.equal(Q.geo.cross([0, 4], [3, 0]), -12);
    assert.equal(Q.geo.cross3([1, 1], [4, 1], [4, 5]), 12);
    assert.equal(Q.geo.dist([1, 2], [4, 6]), 5);
    assert.pointsNear([Q.geo.unit([3, 4])], [[0.6, 0.8]], 1e-9);
    assert.deepEqual(Q.geo.unit([0, 0]), [0, 0], 'zero vector unit fallback is [0, 0]');

    assert.ok(Q.shapeLabels && typeof Q.shapeLabels.hydrateShapeTypes === 'function', 'Q.shapeLabels module loaded');
    assert.equal(Q.shapeLabels.labels.hst.label, 'Half-square triangle');
    assert.equal(Q.shapeLabels.labels.trapezoid.params.top, 'Top');
    assert.equal(Q.geo.SHAPE_TYPES.hst.label, Q.shapeLabels.labels.hst.label);
  });

  test('geometry (R22): analytical DXF bulge wires, exact radial offsetting, cusp flats, and 0.08″ notches', () => {
    assert.near(Q.geo.BULGE_90, Math.SQRT2 - 1, 1e-12);
    assert.near(Q.geo.BULGE_60, Math.tan(Math.PI / 12), 1e-12);

    // Format 2 buildShape polygon counts stay strictly unchanged (72, 26, 28).
    const circ = fx.shape('circle', { d: 6 });
    const qc = fx.shape('quarterCircle', { r: 3 });
    const dp = fx.shape('drunkardsPath', { size: 3.5, r: 2.5 });
    assert.deepEqual([circ.points.length, qc.points.length, dp.points.length], [72, 26, 28]);
    assert.equal(Q.geo.shapeBulgeWire(fx.shape('square', { size: 3 })), null);

    // Exact signed analytical areas match πr², ¼πr², and S² - ¼πr² to machine precision.
    const wCirc = Q.geo.shapeBulgeWire(circ);
    const wQc = Q.geo.shapeBulgeWire(qc);
    const wDp = Q.geo.shapeBulgeWire(dp);
    assert.near(Math.abs(Q.geo.signedBulgeArea(wCirc)), Math.PI * 9, 1e-9);
    assert.near(Math.abs(Q.geo.signedBulgeArea(wQc)), (Math.PI * 9) / 4, 1e-9);
    assert.near(Math.abs(Q.geo.signedBulgeArea(wDp)), 3.5 * 3.5 - (Math.PI * 6.25) / 4, 1e-9);

    // Mirror reflection negates bulge sign; 180° rotation (flipX=-1, flipY=-1) preserves bulge sign.
    const mFlip = Q.geo.pieceMatrix(fx.piece(qc, { flipX: -1 }), qc);
    const mRot = Q.geo.pieceMatrix(fx.piece(qc, { flipX: -1, flipY: -1 }), qc);
    const bOrig = wQc.find((v) => v.bulge !== 0).bulge;
    const bFlip = Q.geo.transformBulgeWire(wQc, mFlip).find((v) => v.bulge !== 0).bulge;
    const bRot = Q.geo.transformBulgeWire(wQc, mRot).find((v) => v.bulge !== 0).bulge;
    assert.near(bFlip, -bOrig, 1e-12);
    assert.near(bRot, bOrig, 1e-12);

    // Adaptive tessellation obeys sagitta <= 0.001″ even on a 30″ radius quarter circle.
    const qc30 = fx.shape('quarterCircle', { r: 30 });
    const tess30 = Q.geo.tessellateBulgeWire(Q.geo.shapeBulgeWire(qc30), 0.001);
    assert.ok(tess30.length > 60, '30″ radius quarter circle subdivides adaptively beyond fixed 24 segments');
    const arcPts30 = tess30.filter(([x, y]) => x > 0.01 && y > 0.01);
    for (const [x, y] of arcPts30) {
      assert.near(Math.hypot(x, y), 30, 1e-7);
    }

    // Exact radial offsetting: convex quarterCircle(r:3) -> outer arc r = 3.25″, box 3.5″ × 3.5″, 1 midpoint 0.08″ notch.
    const offQc = Q.geo.offsetBulgeWire(wQc, 0.25);
    assert.ok(offQc);
    const qcArcIdx = offQc.wire.findIndex((v) => Math.abs(v.bulge) > 1e-9);
    const qcArc = Q.geo.arcFromBulge(
      offQc.wire[qcArcIdx].p,
      offQc.wire[(qcArcIdx + 1) % offQc.wire.length].p,
      offQc.wire[qcArcIdx].bulge
    );
    assert.near(qcArc.radius, 3.25, 1e-6, 'convex outer arc radius is R + s = 3.25″');
    const qcBox = Q.geo.bulgeWireBounds(offQc.wire);
    assert.near(qcBox.w, 3.5, 1e-6);
    assert.near(qcBox.h, 3.5, 1e-6);
    assert.equal(offQc.notches.length, 1);
    assert.near(Q.geo.dist(offQc.notches[0][0], offQc.notches[0][1]), 0.08, 1e-6);

    // Concave drunkardsPath(size:3.5, r:2.5) -> inner concave cut arc r = 2.25″ (R - s) and 1 midpoint 0.08″ notch.
    const offDp = Q.geo.offsetBulgeWire(wDp, 0.25);
    assert.ok(offDp);
    const dpArcIdx = offDp.wire.findIndex((v) => Math.abs(v.bulge) > 1e-9);
    const dpArc = Q.geo.arcFromBulge(
      offDp.wire[dpArcIdx].p,
      offDp.wire[(dpArcIdx + 1) % offDp.wire.length].p,
      offDp.wire[dpArcIdx].bulge
    );
    assert.near(dpArc.radius, 2.25, 1e-6, 'concave cut arc radius is R - s = 2.25″');
    assert.equal(offDp.notches.length, 1);
    assert.near(Q.geo.dist(offDp.notches[0][0], offDp.notches[0][1]), 0.08, 1e-6);

    // Zero-shoulder cusp drunkardsPath(size:3, r:3) clips both acute tips flat (flats === 2).
    const dpCusp = fx.shape('drunkardsPath', { size: 3, r: 3 });
    const offCusp = Q.geo.offsetBulgeWire(Q.geo.shapeBulgeWire(dpCusp), 0.25);
    assert.ok(offCusp);
    assert.equal(offCusp.flats, 2, 'both zero-shoulder cusps are clipped flat');
  });
})();
