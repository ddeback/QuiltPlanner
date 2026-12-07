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

  test('geo.polygonPath writes an SVG path rounded to 4 places', () => {
    assert.equal(geo.polygonPath([[0, 0], [1, 0], [0, 1]]), 'M0 0L1 0L0 1Z');
    assert.equal(geo.polygonPath([[1 / 3, 2.5], [1, 0]]), 'M0.3333 2.5L1 0Z');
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
    parallelogram: { n: 4, area: 8, w: 6, h: 2 },
    trapezoid: { n: 4, area: 6.75, w: 6, h: 1.5 },
    hexagon: { n: 6, area: 6 * SQRT3, w: 4, h: 2 * SQRT3 },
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

  for (const [type, want] of Object.entries(SHAPES)) {
    test(`buildShape('${type}') at default size: points, area, bounds`, () => {
      const pts = geo.buildShape(type, {});
      const b = geo.bounds(pts);
      assert.equal(pts.length, want.n, 'point count');
      assert.near(geo.polygonArea(pts), want.area, 1e-3, 'area');
      assert.equal(b.minX, 0, 'minX');
      assert.equal(b.minY, 0, 'minY');
      assert.near(b.w, want.w, 1e-3, 'width');
      assert.near(b.h, want.h, 1e-3, 'height');
    });
  }

  test('buildShape: an HST is half the square of the same size', () => {
    const sq = geo.polygonArea(geo.buildShape('square', { size: 5 }));
    const hst = geo.polygonArea(geo.buildShape('hst', { size: 5 }));
    assert.equal(sq, 25);
    assert.equal(hst, 12.5);
  });

  test('buildShape: invalid or non-positive params fall back to the default', () => {
    assert.equal(geo.polygonArea(geo.buildShape('square', { size: -1 })), 9);
    assert.equal(geo.polygonArea(geo.buildShape('square', { size: 0 })), 9);
    assert.equal(geo.polygonArea(geo.buildShape('square', { size: 'abc' })), 9);
    assert.equal(geo.polygonArea(geo.buildShape('square', { size: '5' })), 25);
  });

  test('buildShape: polygon sides are rounded and at least 3', () => {
    assert.equal(geo.buildShape('polygon', { sides: 1, side: 2 }).length, 3);
    assert.equal(geo.buildShape('polygon', { sides: 6.6, side: 2 }).length, 7);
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

  test('fabricMatrix centres the fabric and undoes the piece scale', () => {
    // No fill, no flip, no scale: the fabric is centred on the shape.
    assert.pointsNear(geo.fabricMatrix({ x: 0, y: 0 }, rect()), [1, 0, 0, 1, 2, 1]);
    // A piece drawn at twice the size gets fabric scaled by ½ so the print stays the same size.
    assert.pointsNear(geo.fabricMatrix({ x: 0, y: 0, scale: 2 }, rect()), [0.5, 0, 0, 0.5, 2, 1]);
  });
})();
