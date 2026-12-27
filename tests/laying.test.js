/* Q.laying (js/laying.js): where each node of the layout lays its pieces. Lengths are in inches.
 * The numbers expected here are what v0.7.1 (3d425a1) lays: Q.borders' addBorder and sashingLayout, and Repeat's
 * gridLaying, read off those functions. Those functions are rewritten by later tasks, so their numbers are written
 * out. On point reads Q.blocks.onPointLaying itself, which stays. */
(function () {
  'use strict';

  const L = () => Q.laying;

  const pose = (x, y, rotation = 0) => ({ x, y, rotation, flipX: 1, flipY: 1, scale: 1 });
  // The pose of a strip whose box is w × h from (left, top), laid as v0.7.1 lays one: centred on its box, turned 90° when
  // taller than wide, on a rectangle long × short.
  const strip = (left, top, w, h) => pose(left + w / 2, top + h / 2, h > w ? 90 : 0);
  const rectangle = (word, long, short) => ({ type: 'rectangle', params: { w: long, h: short }, word });

  const grid = (over) => ({ id: 'grd_1', left: 0, top: 0, arrangement: 'straight', across: 3, down: 3, cells: [], plainFabric: null,
    triangles: null, sashing: null, ...over });
  const sashed = (cornerstones, over) => grid({ sashing: { width: 2, fabric: null, cornerstones, cornerFabric: null, own: {} }, ...over });

  // The on-point grid of 6″ blocks, across 3 and down 2, and what v0.7.1's onPointLaying lays for it.
  const onPoint = () => grid({ arrangement: 'onPoint', across: 3, down: 2, triangles: { fabric: null, own: {} } });
  const onPointLaying = () => Q.blocks.onPointLaying({ w: 6 }, { across: 3, down: 2 });

  // ---------------------------------------------------------------- cells
  test('laying: cellPlaces of a straight 3 × 2 grid of 12 × 10 cells', () => {
    const places = L().cellPlaces(grid({ down: 2 }), 12, 10);
    assert.equal(places.length, 6);
    assert.deepEqual(places.map((p) => [p.index, p.row, p.col]), [[0, 0, 0], [1, 0, 1], [2, 0, 2], [3, 1, 0], [4, 1, 1], [5, 1, 2]]);
    assert.deepEqual(places[3], { index: 3, row: 1, col: 0, left: 0, top: 10, w: 12, h: 10 });
    assert.deepEqual(places[5], { index: 5, row: 1, col: 2, left: 24, top: 10, w: 12, h: 10 });
  });

  test("laying: a sashed grid's places are spread by the sashing width, from the grid's own corner", () => {
    const places = L().cellPlaces(sashed(false, { left: 5, top: 7, across: 2, down: 2 }), 12, 10);
    assert.deepEqual(places.map((p) => [p.left, p.top, p.w, p.h]), [[5, 7, 12, 10], [19, 7, 12, 10], [5, 19, 12, 10], [19, 19, 12, 10]]);
  });

  test("laying: cellPlaces on point follow onPointLaying's order", () => {
    const places = L().cellPlaces(onPoint(), 6, 6), { cells } = onPointLaying();
    assert.equal(places.length, 3 * 2 + 2 * 1);
    places.forEach((place, i) => {
      assert.equal(place.index, i);
      assert.deepEqual([place.w, place.h], [6, 6], `place ${i}`);
      assert.near(place.left + place.w / 2, cells[i].placement.x, 1e-9, `place ${i} x`);
      assert.near(place.top + place.h / 2, cells[i].placement.y, 1e-9, `place ${i} y`);
    });
    // Rows and columns count half steps of the lattice: the outer blocks on even ones, the blocks between on odd ones.
    assert.deepEqual(places.map((p) => [p.row, p.col]), [[0, 0], [0, 2], [0, 4], [1, 1], [1, 3], [2, 0], [2, 2], [2, 4]]);
  });

  const part = (id, x, y) => ({ id, shapeId: 'shp_r', x, y, rotation: 0, flipX: 1, flipY: 1, scale: 1 });

  test("laying: copyPose puts a copy's centre on its place, with the cell's turn and flips", () => {
    const block = { id: 'blk_1', name: 'Block 1', width: 12, height: 10, parts: [part('p1', 6, 5)] };
    const place = L().cellPlaces(grid({ down: 2 }), 12, 10)[4];
    assert.deepEqual(L().copyPose(block, place, { copy: { rotation: 180, flipX: -1, flipY: 1 }, ids: {} }),
      { x: 18, y: 15, rotation: 180, flipX: -1, flipY: 1 });
  });

  // v0.7.1's Repeat on point, 3 × 2, of a 6″ block of two 3″ × 6″ rectangles side by side: each copy's parts' x and y,
  // copy by copy in laying order. Repeat laid each copy at its settled placement, a rounding step off the lattice for
  // some of them.
  const ON_POINT_COPIES = [
    [3.182, 3.182, 5.3033, 5.3033], [11.6673, 3.182, 13.7886, 5.3033], [20.1525, 3.182, 22.2738, 5.3033],
    [7.4246, 7.4246, 9.5459, 9.5459], [15.9099, 7.4246, 18.0312, 9.5459],
    [3.182, 11.6673, 5.3033, 13.7886], [11.6673, 11.6673, 13.7886, 13.7886], [20.1525, 11.6673, 22.2738, 13.7886],
  ];

  test('laying: copies laid on point land where Repeat laid them', () => {
    const halves = { id: 'blk_1', name: 'Block 1', width: 6, height: 6, parts: [part('p1', 1.5, 3), part('p2', 4.5, 3)] };
    const cell = { copy: { rotation: 45, flipX: 1, flipY: 1 }, ids: {} };
    const copies = L().cellPlaces(onPoint(), 6, 6).map((place) =>
      halves.parts.map((p) => Q.blocks.lay(halves, p, L().copyPose(halves, place, cell))));
    assert.deepEqual(copies.map((parts) => parts.flatMap((p) => [p.x, p.y])), ON_POINT_COPIES);
    assert.deepEqual([...new Set(copies.flat().map((p) => p.rotation))], [45]);
  });

  test("laying: plain blocks lie in the plain cells only, each a rectangle the cell's size, as Repeat's Alternate lays them", () => {
    // Cells 10 wide and 12 tall, so each plain block is turned; the width carries float noise, which Repeat rounds off.
    const copy = { copy: { rotation: 0, flipX: 1, flipY: 1 }, ids: {} }, plain = (id) => ({ plain: { id } });
    const alternate = grid({ arrangement: 'alternate', cells: [copy, plain('pc1'), copy, plain('pc2'), {}, plain('pc3'), copy, { plain: { id: 'pc4', fabricId: 'f1' } }, copy] });
    const laid = L().plainBlocks(alternate, L().cellPlaces(alternate, 10 + 1e-12, 12));
    assert.deepEqual(laid.map((p) => p.key), [1, 3, 5, 7]);
    for (const p of laid) assert.deepEqual(p.shape, rectangle('Plain', 12, 10));
    assert.deepEqual(laid.map((p) => p.pose), [pose(15, 6, 90), pose(5, 18, 90), pose(25, 18, 90), pose(15, 30, 90)]);
  });

  // ---------------------------------------------------------------- sashing
  // v0.7.1's sashingLayout on a 36″ × 36″ quilt of 3 × 3 blocks, 2″ wide: the upright strips row by row, then across.
  const UPRIGHT = [[12, 0], [26, 0], [12, 14], [26, 14], [12, 28], [26, 28]].map(([left, top]) => strip(left, top, 2, 12));
  const UPRIGHT_KEYS = ['u:r0:c0', 'u:r0:c1', 'u:r1:c0', 'u:r1:c1', 'u:r2:c0', 'u:r2:c1'];

  test('laying: preflight counts agree with placed strips and cornerstones, including a spanning feature', () => {
    for (const across of [1, 2, 5]) for (const down of [1, 3, 4]) for (const corners of [false, true]) {
      const base = sashed(corners, { across, down });
      const count = L().sashingCount(across, down, corners);
      assert.equal(count, L().sashingPlaces(base, 10, 8).length);
      if (!corners || across < 2 || down < 3) continue;
      const span = { index: across * (down - 2), across: 2, down: 2 };
      assert.equal(count - 5, L().sashingPlaces({ ...base, span }, 10, 8).length);
    }
  });

  test('laying: preserve fractional cell spans until setting the drawn centre size', () => {
    const g = grid({ sashing: { width: 1.125 }, across: 3, down: 2 });
    const w = 10 / 3, h = 4 / 3;
    assert.deepEqual(L().gridExtent(g, w, h), { w: 12.25, h: 8 / 3 + 1.125 });
    assert.deepEqual(L().gridSize(g, { width: w, height: h }), { w: 12.25, h: 3.7917 });
    assert.deepEqual(L().gridSize(onPoint(), { width: 6, height: 6 }), { w: 25.4558, h: 16.9706 });
  });

  test('laying: sashing keys without cornerstones', () => {
    const laid = L().sashing(sashed(false), 12, 12);
    assert.deepEqual(laid.map((s) => s.key), [...UPRIGHT_KEYS, 'a:r0', 'a:r1']);
    assert.deepEqual(laid.map((s) => s.kind), Array(8).fill('strip'));
    const across = [strip(0, 12, 40, 2), strip(0, 26, 40, 2)];
    assert.deepEqual(laid.map((s) => s.pose), [...UPRIGHT, ...across]);
    assert.deepEqual(laid.map((s) => s.shape), [...Array(6).fill(rectangle('Sashing', 12, 2)), ...Array(2).fill(rectangle('Sashing', 40, 2))]);
  });

  test('laying: sashing keys with cornerstones', () => {
    const laid = L().sashing(sashed(true), 12, 12);
    const acrossKeys = ['a:r0:c0', 'a:r0:c1', 'a:r0:c2', 'a:r1:c0', 'a:r1:c1', 'a:r1:c2'];
    assert.deepEqual(laid.map((s) => s.key), [...UPRIGHT_KEYS, ...acrossKeys, 'k:r0:c0', 'k:r0:c1', 'k:r1:c0', 'k:r1:c1']);
    assert.deepEqual(laid.map((s) => s.kind), [...Array(12).fill('strip'), ...Array(4).fill('cornerstone')]);
    const across = [[0, 12], [14, 12], [28, 12], [0, 26], [14, 26], [28, 26]].map(([left, top]) => strip(left, top, 12, 2));
    const corners = [[12, 12], [26, 12], [12, 26], [26, 26]].map(([left, top]) => strip(left, top, 2, 2));
    assert.deepEqual(laid.map((s) => s.pose), [...UPRIGHT, ...across, ...corners]);
    assert.deepEqual(laid.slice(6, 12).map((s) => s.shape), Array(6).fill(rectangle('Sashing', 12, 2)));
    assert.deepEqual(laid.slice(12).map((s) => s.shape), Array(4).fill({ type: 'square', params: { size: 2 }, word: 'Cornerstone' }));
  });

  test("laying: a grid's sashing starts at its own corner, and a grid without sashing lays none", () => {
    const atCorner = L().sashing(sashed(true), 12, 12), moved = L().sashing(sashed(true, { left: 5, top: 7 }), 12, 12);
    assert.deepEqual(moved.map((s) => [s.key, s.pose.x, s.pose.y]), atCorner.map((s) => [s.key, s.pose.x + 5, s.pose.y + 7]));
    assert.deepEqual(Object.keys(atCorner[0]), ['key', 'kind', 'shape', 'pose']);
    assert.deepEqual(L().sashing(grid(), 12, 12), []);
  });

  test('laying: sashing between blocks wider than tall steps across by their width and down by their height', () => {
    // v0.7.1's addSashing on a 36″ × 20″ quilt of 3 × 2 blocks 12″ × 10″, 2″ wide.
    const lie = (cornerstones) => L().sashing(sashed(cornerstones, { down: 2 }), 12, 10).map(({ key, shape, pose: p }) =>
      [key, p.x, p.y, p.rotation, L().layoutShape(shape.type, shape.params, shape.word).name]);
    const upright = [['u:r0:c0', 13, 5, 90, 'Sashing 10×2'], ['u:r0:c1', 27, 5, 90, 'Sashing 10×2'],
      ['u:r1:c0', 13, 17, 90, 'Sashing 10×2'], ['u:r1:c1', 27, 17, 90, 'Sashing 10×2']];
    assert.deepEqual(lie(false), [...upright, ['a:r0', 20, 11, 0, 'Sashing 40×2']]);
    assert.deepEqual(lie(true), [...upright,
      ['a:r0:c0', 6, 11, 0, 'Sashing 12×2'], ['a:r0:c1', 20, 11, 0, 'Sashing 12×2'], ['a:r0:c2', 34, 11, 0, 'Sashing 12×2'],
      ['k:r0:c0', 13, 11, 0, 'Cornerstone 2×2'], ['k:r0:c1', 27, 11, 0, 'Cornerstone 2×2']]);
  });

  // ---------------------------------------------------------------- setting triangles
  // onPointLaying turns a side triangle by its edge and a corner one by its corner.
  const TURN_AT = { top: 0, right: 90, bottom: 180, left: 270, topLeft: 0, topRight: 90, bottomRight: 180, bottomLeft: 270 };

  test("laying: triangles' keys", () => {
    const d = 6 * Math.SQRT2, laid = L().triangles(onPoint(), d), { triangles } = onPointLaying();
    assert.deepEqual(laid.map((t) => t.key), ['side:top:0', 'side:top:1', 'side:right:0', 'side:bottom:0', 'side:bottom:1', 'side:left:0',
      'corner:topLeft', 'corner:topRight', 'corner:bottomRight', 'corner:bottomLeft']);
    assert.equal(laid.length, triangles.length);
    laid.forEach((t, i) => {
      const isSide = i < 6;
      assert.equal(t.shape.type, isSide ? 'qst' : 'hst', t.key);
      assert.equal(t.shape.word, isSide ? 'Side setting triangle' : 'Corner setting triangle', t.key);
      assert.near(t.shape.params.size, isSide ? d : d / 2, 1e-9, t.key);
      // As Repeat makes a setting triangle's piece: onPointLaying's centre, rounded, and its turn.
      const expected = pose(Q.geo.round(triangles[i].x), Q.geo.round(triangles[i].y), triangles[i].rotation);
      for (const field of Object.keys(expected)) assert.near(t.pose[field], expected[field], 1e-9, `${t.key} ${field}`);
      // A key names the triangle's own place, which its turn shows.
      assert.equal(t.pose.rotation, TURN_AT[t.key.split(':')[1]], `${t.key} turn`);
    });
    assert.deepEqual(L().triangles({ ...onPoint(), triangles: null }, d), []);
  });

  // ---------------------------------------------------------------- borders
  const centre = { width: 36, height: 48, pieces: [], grids: [] };
  const border = (width) => ({ width, fabric: null, own: {} });

  // A border strip is its slot, its layout shape and its pose, as the plan's Shared interfaces give it: the box Add border
  // read when it laid loose strips went with that code (task 3.1).
  test('laying: borderStrips lay sides the height inside them, then top and bottom the full width', () => {
    const laid = L().borderStrips({ centre, borders: [border(2)] });
    assert.deepEqual(laid.map((s) => [s.border, s.key]), [[0, 'left'], [0, 'right'], [0, 'top'], [0, 'bottom']]);
    assert.deepEqual(laid.map((s) => s.pose),
      [strip(0, 2, 2, 48), strip(38, 2, 2, 48), strip(0, 0, 40, 2), strip(0, 50, 40, 2)]);
    assert.deepEqual(laid.map((s) => s.shape),
      [rectangle('Border', 48, 2), rectangle('Border', 48, 2), rectangle('Border', 40, 2), rectangle('Border', 40, 2)]);
    assert.deepEqual(Object.keys(laid[0]), ['border', 'key', 'shape', 'pose']);
  });

  test('laying: a second border goes round the first, which moves out by its width', () => {
    const laid = L().borderStrips({ centre, borders: [border(2), border(3)] });
    assert.deepEqual(laid.map((s) => [s.border, s.key]),
      [[0, 'left'], [0, 'right'], [0, 'top'], [0, 'bottom'], [1, 'left'], [1, 'right'], [1, 'top'], [1, 'bottom']]);
    assert.deepEqual(laid.map((s) => s.pose), [
      strip(3, 5, 2, 48), strip(41, 5, 2, 48), strip(3, 3, 40, 2), strip(3, 53, 40, 2),
      strip(0, 3, 3, 52), strip(43, 3, 3, 52), strip(0, 0, 46, 3), strip(0, 55, 46, 3),
    ]);
    assert.deepEqual(L().borderStrips({ centre, borders: [] }), []);
  });

  // What v0.7.1 (3d425a1) laid when its Add border ran twice on a 169.5517″ × 120.25″ quilt, 1.9089″ then 3.5″, read from
  // its addBorder in a scratch run. The second border moved the first one's strips out by 3.5″, rounding each place once
  // more; rounding the two widths' sum once puts the inner side strips 0.0001″ away (task 1.2 review, finding 3).
  test('laying: borderStrips round each place once per border, as v0.7.1 added borders one at a time', () => {
    const quilt = { width: 169.5517, height: 120.25, pieces: [], grids: [] };
    const laid = L().borderStrips({ centre: quilt, borders: [border(1.9089), border(3.5)] });
    assert.deepEqual(laid.map((s) => [s.pose.x, s.pose.y, s.pose.rotation]), [
      [4.4545, 65.5339, 90], [175.9151, 65.5339, 90], [90.1847, 4.4545, 0], [90.1847, 126.6134, 0],
      [1.75, 65.5339, 90], [178.6195, 65.5339, 90], [90.1847, 1.75, 0], [90.1847, 129.3178, 0],
    ]);
    assert.deepEqual(laid.map((s) => [s.shape.params.w, s.shape.params.h]), [
      [120.25, 1.9089], [120.25, 1.9089], [173.3695, 1.9089], [173.3695, 1.9089],
      [124.0678, 3.5], [124.0678, 3.5], [180.3695, 3.5], [180.3695, 3.5],
    ]);
  });

  // ---------------------------------------------------------------- layout shapes
  test('laying: layoutShape ids', () => {
    assert.equal(L().layoutShape('rectangle', { w: 44, h: 2 }).id, 'lay:rectangle:44x2');
    assert.deepEqual(L().layoutShape('rectangle', { w: 44, h: 2 }, 'Border'), {
      id: 'lay:rectangle:44x2', name: 'Border 44×2', type: 'rectangle', params: { w: 44, h: 2 },
      points: Q.geo.buildShape('rectangle', { w: 44, h: 2 }), layout: true,
    });
    assert.equal(L().layoutShape('rectangle', { w: 44, h: 2 }).name, 'Rectangle 44×2', 'named by its type when not asked for a piece');
    const cornerstone = L().layoutShape('square', { size: 2 }, 'Cornerstone');
    assert.deepEqual([cornerstone.id, cornerstone.name], ['lay:square:2', 'Cornerstone 2×2']);
    const side = L().layoutShape('qst', { size: 6 * Math.SQRT2 }, 'Side setting triangle');
    assert.deepEqual([side.id, side.name], ['lay:qst:8.4853', 'Side setting triangle 8.485']);
    assert.equal(L().layoutShape('rectangle', { w: 40 + 1e-9, h: 2 }).id, 'lay:rectangle:40x2', 'float noise makes the same shape');
  });

  // ---------------------------------------------------------------- which cell a box lies in
  // Add sashing's sort rule (v0.7.1's sortIntoBlocks, 3d425a1): the cell holding the box's top left corner nudged in by
  // 0.01″, the counts clamped, and no cell when the box passes that cell's far edge by more than 0.01″. The cells are
  // 12″ × 10″, 3 across and 2 down from (0, 0); the answers are what sortIntoBlocks gives each box today.
  const SORTED = [
    [[0, 0, 12, 10], 0], [[12, 0, 24, 10], 1], [[11.995, 0, 23.995, 10], 1], [[11.98, 0, 23.98, 10], null], [[24, 10, 36, 20], 5],
    [[-0.5, 0, 3, 3], 0], [[30, 15, 37, 21], null], [[35, 19, 36.005, 20.005], 5], [[2, 9.995, 4, 19.995], 3], [[40, 25, 42, 27], null],
    [[12, 10, 12, 10], 4],
  ];
  const boxFrom = ([minX, minY, maxX, maxY]) => ({ minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY });

  test('laying: cellOfBox matches sortIntoBlocks', () => {
    const g = grid({ down: 2 }), places = L().cellPlaces(g, 12, 10);
    for (const [box, cell] of SORTED) assert.equal(L().cellOfBox(g, places, boxFrom(box)), cell, JSON.stringify(box));
  });

  test("laying: cellOfBox reads a sashed grid's cells from its corner, and a box in a gap is in none", () => {
    const g = sashed(false, { left: 5, top: 7, across: 2, down: 2 }), places = L().cellPlaces(g, 12, 10);
    assert.equal(L().cellOfBox(g, places, boxFrom([19, 7, 31, 17])), 1);
    assert.equal(L().cellOfBox(g, places, boxFrom([5, 19, 17, 29])), 2);
    assert.equal(L().cellOfBox(g, places, boxFrom([17.5, 7, 18.5, 8])), null);
  });

  test('laying: borderStrips with mitred: true lays four 45° trapezoids, alone and nested with butted or mitred borders', () => {
    const mitred = (width) => ({ width, fabric: null, mitred: true, own: {} });
    const trap = (top, bottom, h) => ({ type: 'trapezoid', params: { top, bottom, h }, word: 'Mitred border', mitredBorder: true });

    const single = L().borderStrips({ centre, borders: [mitred(2)] });
    assert.deepEqual(single.map((s) => [s.border, s.key]), [[0, 'left'], [0, 'right'], [0, 'top'], [0, 'bottom']]);
    assert.deepEqual(single.map((s) => s.shape), [trap(48, 52, 2), trap(48, 52, 2), trap(36, 40, 2), trap(36, 40, 2)]);
    assert.deepEqual(single.map((s) => s.pose), [pose(1, 26, 90), pose(39, 26, 270), pose(20, 1, 180), pose(20, 51, 0)]);

    const mitredThenButted = L().borderStrips({ centre, borders: [mitred(2), border(3)] });
    assert.deepEqual(mitredThenButted.slice(0, 4).map((s) => s.pose), [pose(4, 29, 90), pose(42, 29, 270), pose(23, 4, 180), pose(23, 54, 0)]);
    assert.deepEqual(mitredThenButted.slice(0, 4).map((s) => s.shape), [trap(48, 52, 2), trap(48, 52, 2), trap(36, 40, 2), trap(36, 40, 2)]);
    assert.deepEqual(mitredThenButted.slice(4).map((s) => s.pose), [strip(0, 3, 3, 52), strip(43, 3, 3, 52), strip(0, 0, 46, 3), strip(0, 55, 46, 3)]);
    assert.deepEqual(mitredThenButted.slice(4).map((s) => s.shape), [rectangle('Border', 52, 3), rectangle('Border', 52, 3), rectangle('Border', 46, 3), rectangle('Border', 46, 3)]);

    const bothMitred = L().borderStrips({ centre, borders: [mitred(2), mitred(3)] });
    assert.deepEqual(bothMitred.slice(0, 4).map((s) => s.pose), [pose(4, 29, 90), pose(42, 29, 270), pose(23, 4, 180), pose(23, 54, 0)]);
    assert.deepEqual(bothMitred.slice(4).map((s) => s.shape), [trap(52, 58, 3), trap(52, 58, 3), trap(40, 46, 3), trap(40, 46, 3)]);
    assert.deepEqual(bothMitred.slice(4).map((s) => s.pose), [pose(1.5, 29, 90), pose(44.5, 29, 270), pose(23, 1.5, 180), pose(23, 56.5, 0)]);
  });

  test('laying: layoutShape marks mitred border trapezoids with lay:mitred: prefix and mitredBorder flag', () => {
    const shape = L().layoutShape('trapezoid', { top: 36, bottom: 40, h: 2 }, 'Mitred border', { mitredBorder: true });
    assert.deepEqual(shape, {
      id: 'lay:mitred:trapezoid:36x40x2',
      name: 'Mitred border 36×40×2',
      type: 'trapezoid',
      params: { top: 36, bottom: 40, h: 2 },
      points: Q.geo.buildShape('trapezoid', { top: 36, bottom: 40, h: 2 }),
      layout: true,
      mitredBorder: true,
    });
    const plainTrap = L().layoutShape('trapezoid', { top: 36, bottom: 40, h: 2 }, 'Trapezoid');
    assert.deepEqual([plainTrap.id, 'mitredBorder' in plainTrap], ['lay:trapezoid:36x40x2', false]);
  });
})();
