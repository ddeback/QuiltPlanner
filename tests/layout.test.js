/* Q.layout (js/layout.js): the stored tree, the quilt's size, and the view every reader draws from (loose pieces). */
(function () {
  'use strict';

  const LOOSE = { node: 'centre', kind: 'loose', slot: null };
  const library = [{ id: 's1', name: 'Square', type: 'square', params: { size: 2 }, points: [[0, 0], [2, 0], [2, 2], [0, 2]] }];
  const borderOf = (width) => ({ width, fabric: null, own: {} });

  const piece = (id, x, y) => ({ id, shapeId: 's1', x, y, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: null, fill: {} });

  // The tree with its centre's pieces replaced; its blocks and order stay the same objects.
  const withPieces = (tree, pieces) => ({ ...tree, layout: { ...tree.layout, centre: { ...tree.layout.centre, pieces } } });

  // A 36 × 48 tree whose centre holds `pieces`, drawn in `order` (their own order when none is given).
  const treeOf = (pieces, order = pieces.map((p) => p.id)) => ({ ...withPieces(Q.layout.emptyTree(36, 48), pieces), order });

  const threePieces = () => [piece('a', 1, 1), piece('b', 3, 1), piece('c', 5, 1)];

  test('emptyTree gives an empty centre of the size', () => {
    assert.deepEqual(Q.layout.emptyTree(36, 48).layout.centre, { width: 36, height: 48, pieces: [], grids: [] });
    assert.deepEqual(Q.layout.emptyTree(36, 48), {
      blocks: [],
      layout: { centre: { width: 36, height: 48, pieces: [], grids: [] }, borders: [] },
      order: [],
    });
  });

  test('quiltSize adds twice each border', () => {
    const layout = { centre: { width: 36, height: 48, pieces: [], grids: [] }, borders: [borderOf(2), borderOf(3)] };
    assert.deepEqual(Q.layout.quiltSize(layout), { width: 46, height: 58 });
  });

  test('bordersWidth is the width the borders take on one side, from the borders themselves', () => {
    assert.equal(Q.layout.bordersWidth([borderOf(2), borderOf(3)]), 5);
    assert.equal(Q.layout.bordersWidth([]), 0);
  });

  // Odd widths with a fractional total, and several borders.
  const oddBorders = [[borderOf(0.375)], [borderOf(1.125)], [borderOf(0.375), borderOf(1.125), borderOf(2)]];
  const storedPlaces = [0, 3.3333, 7.125, 12.0625, 0.0001];

  test('toQuilt and toCentre round-trip a stored place exactly', () => {
    for (const borders of oddBorders) {
      for (const stored of storedPlaces) {
        assert.equal(Q.layout.toCentre(borders, Q.layout.toQuilt(borders, stored), stored), stored, `borders ${borders.map((b) => b.width).join(', ')} at ${stored}`);
      }
    }
  });

  test('toQuilt and toCentre round-trip a place moved and moved back, without the unmoved-place rule', () => {
    for (const borders of oddBorders) {
      for (const stored of storedPlaces) {
        assert.equal(Q.layout.toCentre(borders, Q.layout.toQuilt(borders, stored)), stored, `borders ${borders.map((b) => b.width).join(', ')} at ${stored}`);
      }
    }
  });

  test('toCentre of a moved place takes the borders away', () => {
    for (const borders of oddBorders) {
      for (const stored of storedPlaces) {
        assert.equal(Q.layout.toCentre(borders, Q.layout.toQuilt(borders, stored) + 1, stored), Q.geo.round(stored + 1),
          `borders ${borders.map((b) => b.width).join(', ')} at ${stored}`);
      }
    }
  });

  test('with no borders both are the identity', () => {
    assert.equal(Q.layout.toQuilt([], 5.5), 5.5);
    assert.equal(Q.layout.toCentre([], 5.5), 5.5);
    assert.equal(Q.layout.toCentre([], 5.5, 2), 5.5);
  });

  test('view lists loose pieces in order', () => {
    const pieces = threePieces();
    const shown = Q.layout.view(treeOf(pieces, ['c', 'a', 'b']), library).pieces;
    assert.deepEqual(shown.map((p) => p.id), ['c', 'a', 'b']);
    for (const p of shown) assert.deepEqual(p.origin, LOOSE, p.id);
    assert.deepEqual(shown[0], { ...pieces[2], origin: LOOSE }, 'a view piece is the stored piece plus its origin');
  });

  test('view leaves out an order id no piece holds', () => {
    const shown = Q.layout.view(treeOf(threePieces(), ['a', 'gone', 'b', 'c']), library).pieces;
    assert.deepEqual(shown.map((p) => p.id), ['a', 'b', 'c']);
  });

  test('view of the same tree is the same object', () => {
    const t = treeOf(threePieces());
    assert.equal(Q.layout.view(t, library), Q.layout.view(t, library));
    assert.equal(Q.layout.view({ ...t }, library), Q.layout.view(t, library), 'the same blocks, layout and order');
    assert.ok(Q.layout.view(t, library.slice()) !== Q.layout.view(t, library), 'another library is another answer');
  });

  test('moving one loose piece renews one view piece', () => {
    const before = treeOf(threePieces());
    const after = withPieces(before, before.layout.centre.pieces.map((p) => (p.id === 'b' ? { ...p, x: p.x + 2 } : p)));
    const [a1, b1, c1] = Q.layout.view(before, library).pieces;
    const [a2, b2, c2] = Q.layout.view(after, library).pieces;
    assert.equal(a2, a1, 'a');
    assert.equal(c2, c1, 'c');
    assert.ok(b2 !== b1, 'b is a new view piece');
    assert.equal(b2.x, 5);
  });

  test('a moved piece keeps its place when the order names an id no piece holds', () => {
    const before = treeOf(threePieces(), ['a', 'gone', 'b', 'c']);
    Q.layout.view(before, library);
    const after = withPieces(before, before.layout.centre.pieces.map((p) => (p.id === 'c' ? { ...p, y: 7 } : p)));
    const shown = Q.layout.view(after, library).pieces;
    assert.deepEqual(shown.map((p) => [p.id, p.y]), [['a', 1], ['b', 1], ['c', 7]]);
  });

  test('a piece swapped for another id in the centre takes that id’s place in order', () => {
    const before = treeOf(threePieces(), ['d', 'a', 'b', 'c']);
    Q.layout.view(before, library);
    const after = withPieces(before, before.layout.centre.pieces.map((p) => (p.id === 'b' ? piece('d', 9, 9) : p)));
    assert.deepEqual(Q.layout.view(after, library).pieces.map((p) => p.id), ['d', 'a', 'c']);
  });

  test('a Reorder keeps every view piece', () => {
    const before = treeOf(threePieces());
    const shown = Q.layout.view(before, library).pieces;
    const reordered = Q.layout.view({ ...before, order: ['c', 'b', 'a'] }, library).pieces;
    assert.deepEqual(reordered.map((p) => p.id), ['c', 'b', 'a']);
    for (const p of shown) assert.equal(reordered.find((q) => q.id === p.id), p, p.id);
  });

  test.timed('layout: the view reflects five individual moves among 57,600 loose pieces', () => {
    let tree = treeOf(Array.from({ length: 57600 }, (_, i) => piece('pc_' + i, i % 240, Math.floor(i / 240))));
    Q.layout.view(tree, library);
    for (const moved of [100, 20000, 40000, 57599, 7]) {
      tree = withPieces(tree, tree.layout.centre.pieces.map((p, i) => (i === moved ? { ...p, x: p.x + 1 } : p)));
      const shown = test.measure(`view piece ${moved}`, () => Q.layout.view(tree, library).pieces);
      assert.equal(shown[moved].x, tree.layout.centre.pieces[moved].x, `piece ${moved}`);
    }
  });

  test('view shapes stay the same array while the library and layout shapes are unchanged', () => {
    const before = treeOf(threePieces());
    const after = withPieces(before, [piece('a', 9, 9)]);
    const shapes = Q.layout.view(before, library).shapes;
    assert.equal(Q.layout.view(after, library).shapes, shapes);
    assert.equal(shapes[0], library[0], 'the library shape itself');
  });

  test('view width and height follow quiltSize', () => {
    const t = treeOf(threePieces());
    const bordered = { ...t, layout: { ...t.layout, borders: [borderOf(2), borderOf(3)] } };
    const { width, height } = Q.layout.view(bordered, library);
    assert.deepEqual({ width, height }, Q.layout.quiltSize(bordered.layout));
    assert.deepEqual({ width, height }, { width: 46, height: 58 });
  });

  test('freshId skips an id a loose piece holds', () => {
    let made = 0;
    const uid = (prefix) => prefix + '_' + ++made;
    assert.equal(Q.layout.freshId(treeOf([piece('pc_1', 0, 0), piece('pc_2', 2, 0)]), uid), 'pc_3');
  });

  // ---------------------------------------------------------------- laid counts (§11.1)
  const twoParts = { id: 'blk_1', name: 'Block 1', width: 4, height: 4, parts: [piece('p1', 1, 1), piece('p2', 3, 3)] };
  const copyCell = (ids) => ({ kind: 'linked', block: 'blk_1', copy: { rotation: 0, flipX: 1, flipY: 1 }, ids });
  const sashingOf = (cornerstones, own) => ({ width: 1, fabric: null, cornerstones, cornerFabric: null, own });

  // Alternate 2 × 2, sashed with cornerstones: 2 copies, 2 plain blocks, 2 upright and 2 across strips, 1 cornerstone.
  const alternate = () => ({ id: 'grd_1', left: 0, top: 0, block: 'blk_1', arrangement: 'alternate', across: 2, down: 2,
    cells: [copyCell({ p1: 'c1', p2: 'c2' }), { plain: { id: 'pl1' } }, { plain: {} }, copyCell({ p1: 'c3' })], plainFabric: null,
    triangles: null, sashing: sashingOf(true, { 'u:r0:c0': { id: 's1' }, 'k:r0:c0': { fabricId: null } }) });
  // On point, 2 × 2: 5 copies and 8 setting triangles.
  const onPoint = () => ({ id: 'grd_2', left: 20, top: 0, block: 'blk_1', arrangement: 'onPoint', across: 2, down: 2,
    cells: Array.from({ length: 5 }, () => copyCell({})), plainFabric: null, triangles: { fabric: null, own: { 'corner:topLeft': { id: 't1' } } }, sashing: null });
  // Pieced, 2 × 1: one cell holding two pieces, and one upright strip.
  const pieced = () => ({ id: 'grd_3', left: 0, top: 20, arrangement: 'pieced', cellWidth: 4, cellHeight: 4, across: 2, down: 1,
    cells: [{ pieces: [piece('q1', 1, 1), piece('q2', 3, 3)] }, {}], plainFabric: null, triangles: null, sashing: sashingOf(false, {}) });

  const countedTree = () => ({
    blocks: [twoParts],
    layout: {
      centre: { width: 40, height: 40, pieces: [piece('a', 1, 1), piece('b', 3, 1)], grids: [alternate(), onPoint(), pieced()] },
      borders: [{ width: 2, fabric: null, own: { left: { id: 'b1' } } }],
    },
    order: [],
  });

  test('layout: unbackedCount counts the laid pieces whose ids the tree does not store', () => {
    // The strips and triangles are as many as Q.laying lays; a copy's part without an id in ids, a plain block
    // without one, and each slot without an own id are counted.
    assert.equal(Q.laying.sashing(alternate(), 4, 4).length, 5);
    assert.equal(Q.laying.triangles(onPoint(), 4 * Math.SQRT2).length, 8);
    assert.equal(Q.laying.sashing(pieced(), 4, 4).length, 1);
    const alternates = 1 + 1 + (5 - 1), onPoints = 5 * 2 + (8 - 1), pieceds = 1, borderStrips = 4 - 1;
    assert.equal(Q.layout.unbackedCount(countedTree()), alternates + onPoints + pieceds + borderStrips);
    assert.equal(Q.layout.unbackedCount(treeOf(threePieces())), 0, 'loose pieces keep their ids');
  });

  test('layout: unbackedCount reads a damaged or quoted tree as it comes, without throwing', () => {
    const damaged = { blocks: 5, layout: { centre: { pieces: 'none', grids: [null, { block: 'blk_9', across: 'many', cells: 'none', sashing: 3 }] }, borders: 'none' } };
    assert.equal(Q.layout.unbackedCount(damaged), 1, 'the one cell its counts give, unlisted');
    assert.deepEqual([Q.layout.unbackedCount({}), Q.layout.unbackedCount({ layout: [] })], [0, 0]);
    const quoted = { blocks: [twoParts], layout: { centre: { pieces: [], grids: [{ ...alternate(), across: '2', down: '2' }] }, borders: [] } };
    assert.equal(Q.layout.unbackedCount(quoted), 1 + 1 + (5 - 1), 'quoted counts count the sashing they say');
  });

  test('layout: unbackedCount counts the cells a grid does not list, which the open would make', () => {
    const listed = (count) => Array.from({ length: count }, () => ({}));
    const straight = { blocks: [twoParts], layout: { centre: { pieces: [], grids: [{ ...alternate(), sashing: null, cells: listed(3) }] }, borders: [] } };
    assert.equal(Q.layout.unbackedCount(straight), 1, 'a 2 × 2 grid listing 3 cells');
    const diamonds = { blocks: [twoParts], layout: { centre: { pieces: [], grids: [{ ...onPoint(), triangles: null, cells: [] }] }, borders: [] } };
    assert.equal(Q.layout.unbackedCount(diamonds), 5, 'on point, 2 × 2 lists none of its 5 cells');
  });

  // ---------------------------------------------------------------- grids in the view (task 1.6)
  const sq3 = { id: 'sq3', name: 'Square', type: 'square', params: { size: 3 }, points: [[0, 0], [3, 0], [3, 3], [0, 3]] };
  const part = (id, x, y, fabricId) => ({ id, shapeId: 'sq3', x, y, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId });
  // A 6″ block of two 3″ squares, p1 Navy at the top left and p2 Cream at the bottom right.
  const twoSquares = () => ({ id: 'blk_1', name: 'Block 1', width: 6, height: 6, parts: [part('p1', 1.5, 1.5, 'navy'), part('p2', 4.5, 4.5, 'cream')] });
  const copy = (rotation, ids) => ({ kind: 'linked', block: 'blk_1', copy: { rotation, flipX: 1, flipY: 1 }, ids });
  // Alternate 2 × 2 of twoSquares from (6, 0): copies in cells 0 and 3 (the second turned 90°), plain blocks in 1 and 2.
  const alternateGrid = () => ({ id: 'grd_a', left: 6, top: 0, block: 'blk_1', arrangement: 'alternate', across: 2, down: 2,
    cells: [copy(0, { p1: 'c1', p2: 'c2' }), { plain: { id: 'pl1' } }, { plain: { id: 'pl2', fabricId: 'navy' } }, copy(90, { p1: 'c3', p2: 'c4' })],
    plainFabric: 'cream', triangles: null, sashing: null });
  const gridTree = (grid = alternateGrid(), loose = [piece('a', 1, 1)]) => ({
    blocks: [twoSquares()],
    layout: { centre: { width: 18, height: 12, pieces: loose, grids: [grid] }, borders: [] },
    order: ['c1', 'a', 'c2', 'pl1', 'pl2', 'c3', 'c4'],
  });
  const lib = [library[0], sq3];

  test("view: a grid lays its copies' parts, each from the definition and its cell's turn", () => {
    const shown = Q.layout.view(gridTree(), lib).pieces;
    assert.deepEqual(shown.map((p) => p.id), ['c1', 'a', 'c2', 'pl1', 'pl2', 'c3', 'c4']);
    assert.deepEqual(shown[0], { origin: { node: 'grd_a', kind: 'part', slot: 'p1', cell: 0 }, block: { id: 'blk_1', placed: 'grd_a:0', part: 'p1' },
      id: 'c1', shapeId: 'sq3', x: 7.5, y: 1.5, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: 'navy' });
    assert.deepEqual(Object.keys(shown[0]).slice(0, 2), ['origin', 'block'], 'the origin and the block go first');
    const c3 = shown[5];
    assert.deepEqual([c3.x, c3.y, c3.rotation, c3.fabricId, c3.origin.cell, c3.block.placed], [16.5, 7.5, 90, 'navy', 3, 'grd_a:3'], 'turned a quarter about its cell');
  });

  test('view: plain blocks are laid on a layout shape, in the grid’s fabric unless their slot has its own', () => {
    const { pieces, shapes } = Q.layout.view(gridTree(), lib);
    const [pl1, pl2] = pieces.filter((p) => p.origin.kind === 'plain');
    assert.deepEqual(pl1, { origin: { node: 'grd_a', kind: 'plain', slot: 1, cell: 1 }, id: 'pl1', shapeId: 'lay:rectangle:6x6', x: 15, y: 3,
      rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: 'cream', fill: {} });
    assert.equal(pl2.fabricId, 'navy');
    assert.deepEqual(shapes.slice(0, 2), lib, 'the library comes first');
    assert.deepEqual(shapes.slice(2).map((s) => [s.id, s.name, s.layout]), [['lay:rectangle:6x6', 'Plain 6×6', true]]);
    assert.equal(Q.layout.libraryOf(shapes), lib, 'the library the view was given');
    assert.equal(Q.layout.libraryOf(lib), lib);
  });

  test("view: a cell's own pieces are laid from its corner, and a slot without an id lays nothing", () => {
    const grid = { ...alternateGrid(), cells: [{ pieces: [piece('q1', 1, 1)] }, { plain: {} }, {}, {}] };
    const tree = { ...gridTree(grid), order: ['q1', 'a'] };
    const shown = Q.layout.view(tree, lib).pieces;
    assert.deepEqual(shown.map((p) => [p.id, p.x, p.y, p.origin.kind, p.origin.cell]), [['q1', 7, 1, 'cell', 0], ['a', 1, 1, 'loose', undefined]]);
  });

  test("view: moving one part renews that part's piece in each copy and nothing else", () => {
    const before = gridTree(), shownBefore = Q.layout.view(before, lib).pieces;
    const [definition] = before.blocks, moved = { ...definition, parts: [{ ...definition.parts[0], x: 2 }, definition.parts[1]] };
    const shownAfter = Q.layout.view({ ...before, blocks: [moved] }, lib).pieces;
    const renewed = shownAfter.filter((p, i) => p !== shownBefore[i]).map((p) => p.id);
    assert.deepEqual(renewed, ['c1', 'c3']);
    assert.equal(shownAfter[0].x, 8);
  });

  test('view: each node keeps its pieces while it is the same object, and shapes stay the same array', () => {
    const before = gridTree(), first = Q.layout.view(before, lib);
    const [a] = before.layout.centre.pieces, centre = before.layout.centre;
    const after = { ...before, layout: { ...before.layout, centre: { ...centre, pieces: [{ ...a, x: 2 }] } } };
    const second = Q.layout.view(after, lib);
    assert.deepEqual(first.pieces.map((p, i) => p === second.pieces[i]), [true, false, true, true, true, true, true], 'a loose move renews one piece');
    assert.equal(second.shapes, first.shapes, 'the same layout shapes: the same array');
  });

  test("view: a layout shape is named after the first piece laid of it in drawing order", () => {
    const grid = { ...alternateGrid(), sashing: { width: 6, fabric: null, cornerstones: false, cornerFabric: null, own: { 'u:r0:c0': { id: 's1' } } } };
    // The upright strip between the top two cells is 6″ × 6″ too, as the plain blocks are: one shape, two names.
    const tree = { ...gridTree(grid), order: ['s1', 'pl1', 'pl2', 'c1'] };
    const named = (order) => Q.layout.view({ ...tree, order }, lib).shapes.filter((s) => s.layout).map((s) => s.name);
    assert.deepEqual(named(['s1', 'pl1', 'pl2', 'c1']), ['Sashing 6×6']);
    assert.deepEqual(named(['pl1', 's1', 'pl2', 'c1']), ['Plain 6×6']);
  });

  test('view: equal rounded sizes with different dimensions stay distinct in either drawing order', () => {
    const width = 6.000008;
    const grid = { ...alternateGrid(), sashing: { width, cornerstones: false, own: { 'u:r0:c0': { id: 'strip' } } } };
    const tree = gridTree(grid), order = [...tree.order, 'strip'];
    const ids = (drawn) => {
      const { pieces, shapes } = Q.layout.view({ ...tree, order: drawn }, lib);
      const generated = shapes.filter((shape) => shape.layout);
      assert.equal(generated.length, 2);
      const shapeId = (id) => pieces.find((p) => p.id === id).shapeId;
      const params = (id) => generated.find((shape) => shape.id === shapeId(id)).params;
      assert.deepEqual(params('strip'), { w: width, h: 6 });
      assert.deepEqual(params('pl1'), { w: 6, h: 6 });
      assert.equal(shapeId('pl1'), shapeId('pl2'));
      return [shapeId('strip'), shapeId('pl1')];
    };
    assert.deepEqual(ids(order), ids(order.slice().reverse()));
  });

  test('view: setting triangles are laid round an on-point grid, in their fabric unless their slot has its own', () => {
    const grid = { id: 'grd_p', left: 0, top: 0, block: 'blk_1', arrangement: 'onPoint', across: 1, down: 1, cells: [copy(45, { p1: 'c1', p2: 'c2' })],
      plainFabric: null, sashing: null, triangles: { fabric: 'teal', own: { 'corner:topLeft': { id: 't1' }, 'corner:topRight': { id: 't2', fabricId: null },
        'corner:bottomRight': { id: 't3' }, 'corner:bottomLeft': { id: 't4' } } } };
    const tree = { blocks: [twoSquares()], layout: { centre: { width: 8.4853, height: 8.4853, pieces: [], grids: [grid] }, borders: [] }, order: ['c1', 'c2', 't1', 't2', 't3', 't4'] };
    const shown = Q.layout.view(tree, lib).pieces.filter((p) => p.origin.kind === 'triangle');
    assert.deepEqual(shown.map((p) => [p.id, p.origin.slot, p.fabricId, p.rotation, p.shapeId]), [['t1', 'corner:topLeft', 'teal', 0, 'lay:hst:4.2426'],
      ['t2', 'corner:topRight', null, 90, 'lay:hst:4.2426'], ['t3', 'corner:bottomRight', 'teal', 180, 'lay:hst:4.2426'], ['t4', 'corner:bottomLeft', 'teal', 270, 'lay:hst:4.2426']]);
  });

  // ---------------------------------------------------------------- borders (task 3.1)
  // gridTree inside a 2″ border in teal: the right strip's slot takes no fabric and the top strip's has a fill.
  const twoInchBorder = () => ({ width: 2, fabric: 'teal',
    own: { left: { id: 'b1' }, right: { id: 'b2', fabricId: null }, top: { id: 'b3', fill: { zoom: 2 } }, bottom: { id: 'b4' } } });
  const borderedTree = (borders = [twoInchBorder()], tree = gridTree()) =>
    ({ ...tree, layout: { ...tree.layout, borders }, order: [...tree.order, 'b1', 'b2', 'b3', 'b4'] });
  const borderStrip = (slot) => ({ node: 'border:0', kind: 'border', slot });

  test('view: border previews evict old sizes and reuse the open quilt and recent outlines', () => {
    const tree = gridTree(), active = borderedTree([{ ...twoInchBorder(), width: 0.75 }], tree);
    const current = Q.layout.view(active, lib);
    const preview = width => Q.layout.view(borderedTree([{ ...twoInchBorder(), width }], tree), lib);
    const first = preview(0.5);
    for (let i = 0; i < 100; i++) preview(1 + i / 8);
    const recent = preview(2);
    preview(2.125);
    assert.equal(preview(2).shapes, recent.shapes, 'returning to a recent width');
    assert.equal(Q.layout.view(active, lib), current, 'previews leave the active tree cached');
    assert.equal(Q.layout.libraryOf(first.shapes), lib, 'old views still identify their library');

    const rebuilt = preview(0.5);
    assert.ok(rebuilt.shapes !== first.shapes, 'the library no longer caches the first combination');
    assert.ok(rebuilt.shapes.at(-1) !== first.shapes.at(-1), 'the first border outline was evicted');
    assert.equal(rebuilt.shapes[lib.length], first.shapes[lib.length], 'the frequently drawn plain block is reused');
    assert.deepEqual(rebuilt, first, 'the same pieces, dimensions and outlines after eviction');
  });

  test("view: a border lays its four strips round the centre, in the border's fabric unless their slot has its own", () => {
    const { pieces, shapes, width, height } = Q.layout.view(borderedTree(), lib);
    const strips = pieces.filter((p) => p.origin.node === 'border:0');
    assert.deepEqual(strips.map((p) => p.id), ['b1', 'b2', 'b3', 'b4'], 'drawn in order, after the centre');
    assert.deepEqual(strips[0], { origin: borderStrip('left'), id: 'b1', shapeId: 'lay:rectangle:12x2', x: 1, y: 8, rotation: 90, flipX: 1, flipY: 1, scale: 1,
      fabricId: 'teal', fill: {} });
    assert.deepEqual(strips.slice(1).map((p) => [p.origin.slot, p.shapeId, p.x, p.y, p.rotation, p.fabricId, p.fill]), [
      ['right', 'lay:rectangle:12x2', 21, 8, 90, null, {}],
      ['top', 'lay:rectangle:22x2', 11, 1, 0, 'teal', { zoom: 2 }],
      ['bottom', 'lay:rectangle:22x2', 11, 15, 0, 'teal', {}],
    ]);
    assert.deepEqual([width, height], [22, 16]);
    assert.deepEqual(shapes.filter((s) => s.layout).map((s) => s.name), ['Plain 6×6', 'Border 12×2', 'Border 22×2']);
  });

  test("a border strip's origin kind is border", () => {
    const sashing = { width: 1, fabric: null, cornerstones: true, cornerFabric: null, own: { 'u:r0:c0': { id: 's1' }, 'k:r0:c0': { id: 'k1' } } };
    const tree = borderedTree([twoInchBorder()], { ...gridTree({ ...alternateGrid(), sashing }), order: [...gridTree().order, 's1', 'k1'] });
    const { pieces } = Q.layout.view(tree, lib);
    const strips = pieces.filter((p) => p.origin.node.startsWith('border:')), sashed = pieces.filter((p) => p.id === 's1' || p.id === 'k1');
    assert.deepEqual(strips.map((p) => [p.id, p.origin.kind]), [['b1', 'border'], ['b2', 'border'], ['b3', 'border'], ['b4', 'border']]);
    assert.deepEqual(sashed.map((p) => [p.id, p.origin.kind]), [['s1', 'strip'], ['k1', 'cornerstone']], 'the sashing keeps its kinds');
  });

  test("view: the centre's loose pieces and grids are laid inside the borders; the tree stores them in the centre's frame", () => {
    const tree = borderedTree(), shown = new Map(Q.layout.view(tree, lib).pieces.map((p) => [p.id, p]));
    assert.deepEqual(['a', 'c1', 'pl1', 'c3'].map((id) => [shown.get(id).x, shown.get(id).y]), [[3, 3], [9.5, 3.5], [17, 5], [18.5, 9.5]]);
    assert.deepEqual(shown.get('a'), { ...tree.layout.centre.pieces[0], origin: LOOSE, x: 3, y: 3 });
    assert.deepEqual([tree.layout.centre.pieces[0].x, tree.layout.centre.grids[0].left], [1, 6], 'the tree is not moved');
    const twice = borderedTree([twoInchBorder(), { width: 1.5, fabric: null, own: {} }]);
    assert.deepEqual(Q.layout.view(twice, lib).pieces.find((p) => p.id === 'a').x, 4.5, 'inside both borders');
  });

  test('view: a centre edit inside borders renews only what it touched, and another border width lays the centre again', () => {
    const before = borderedTree(), first = Q.layout.view(before, lib).pieces;
    const [a] = before.layout.centre.pieces, centre = before.layout.centre;
    const moved = { ...before, layout: { ...before.layout, centre: { ...centre, pieces: [{ ...a, x: 2 }] } } };
    const second = Q.layout.view(moved, lib).pieces;
    assert.deepEqual(first.map((p, i) => p === second[i]), [true, false, true, true, true, true, true, true, true, true, true], 'a loose move renews one piece');
    assert.equal(second[1].x, 4);
    const wider = { ...before, layout: { ...before.layout, borders: [{ ...twoInchBorder(), width: 3 }] } };
    const third = Q.layout.view(wider, lib).pieces;
    assert.deepEqual(['c1', 'a', 'b1'].map((id) => third.find((p) => p.id === id).x), [10.5, 4, 1.5]);
    assert.equal(Q.layout.view(before, lib).pieces.find((p) => p.id === 'a').x, 3, 'the narrower border lays it back');
  });

  test('layout: round the view once after adding both border widths', () => {
    const tree = { ...Q.layout.emptyTree(169.5517, 120.25), order: ['l0'] };
    tree.layout = { ...tree.layout, borders: [{ width: 1.9089, fabric: null, own: { left: { id: 'l0' } } }, borderOf(3.5)] };
    assert.deepEqual(Q.layout.quiltSize(tree.layout), { width: 180.3695, height: 131.0678 });
    const [left] = Q.layout.view(tree, lib).pieces;
    assert.deepEqual([left.id, left.x, left.y], ['l0', 4.4544, 65.5339]);
  });

  test('freshId skips every id the tree holds', () => {
    const grid = { ...alternateGrid(), cells: [{ pieces: [piece('pc_1', 1, 1)] }, { plain: { id: 'pc_2' } }, copy(0, { p1: 'pc_3' }), {}],
      triangles: { fabric: null, own: { 'corner:topLeft': { id: 'pc_4' } } }, sashing: { width: 1, fabric: null, cornerstones: false, cornerFabric: null, own: { 'u:r0:c0': { id: 'pc_5' } } } };
    const tree = { ...gridTree(grid, [piece('pc_6', 1, 1)]), layout: { centre: { width: 18, height: 12, pieces: [piece('pc_6', 1, 1)], grids: [grid] },
      borders: [{ width: 1, fabric: null, own: { left: { id: 'pc_7' } } }] } };
    let made = 0;
    assert.equal(Q.layout.freshId(tree, (prefix) => prefix + '_' + ++made), 'pc_8');
  });

  test('slotFabric: a present own fabricId wins, null included; else the field', () => {
    const node = { fabric: 'teal', own: { a: { id: 'x' }, b: { id: 'y', fabricId: null }, c: { id: 'z', fabricId: 'navy' } } };
    assert.deepEqual(['a', 'b', 'c', 'gone'].map((key) => Q.layout.slotFabric(node, 'fabric', key)), ['teal', null, 'navy', 'teal']);
    const sashing = { width: 1, fabric: 'cream', cornerFabric: 'navy', cornerstones: true, own: {} };
    assert.deepEqual([Q.layout.slotFabric(sashing, 'fabric', 'u:r0:c0'), Q.layout.slotFabric(sashing, 'cornerFabric', 'k:r0:c0')], ['cream', 'navy']);
  });

  test('promoted: every slot of a field alike moves its fabric to the field; otherwise the node is the same object', () => {
    const triangles = { fabric: 'teal', own: { a: { id: 'x', fabricId: 'navy' }, b: { id: 'y', fabricId: 'navy', fill: { scale: 2 } } } };
    assert.deepEqual(Q.layout.promoted(triangles, 'fabric'), { fabric: 'navy', own: { a: { id: 'x' }, b: { id: 'y', fill: { scale: 2 } } } });
    const mixed = { fabric: 'teal', own: { a: { id: 'x', fabricId: 'navy' }, b: { id: 'y' } } };
    assert.equal(Q.layout.promoted(mixed, 'fabric'), mixed, 'one slot still takes teal');
    const plain = alternateGrid(), allNavy = { ...plain, cells: plain.cells.map((cell) => (cell.plain ? { plain: { ...cell.plain, fabricId: 'navy' } } : cell)) };
    const grid = Q.layout.promoted(allNavy, 'plainFabric');
    assert.deepEqual([grid.plainFabric, grid.cells[1], grid.cells[2], grid.cells[0]], ['navy', { plain: { id: 'pl1' } }, { plain: { id: 'pl2' } }, plain.cells[0]]);
    assert.equal(Q.layout.promoted(plain, 'plainFabric'), plain, 'cream and navy: as it is');
    const sashing = { width: 1, fabric: 'cream', cornerstones: true, cornerFabric: null, own: { 'u:r0:c0': { id: 's1' }, 'k:r0:c0': { id: 'k1', fabricId: 'navy' } } };
    assert.deepEqual(Q.layout.promoted(sashing, 'cornerFabric'), { ...sashing, cornerFabric: 'navy', own: { 'u:r0:c0': { id: 's1' }, 'k:r0:c0': { id: 'k1' } } },
      'the cornerstones apart from the strips');
  });

  // The upgrade matches v0.7.x pieces against the view's own shapes and counts cells by the view's rule, so both are shared.
  test('the cells a grid lays are counted by arrangement, and a layout shape is one object for one outline', () => {
    assert.deepEqual([Q.layout.placesCount(3, 4, 'straight'), Q.layout.placesCount(3, 4, 'onPoint')], [12, 12 + 6]);
    const outline = { type: 'square', params: { size: 3 }, word: 'tri' };
    assert.equal(Q.layout.layoutShapeOf(outline), Q.layout.layoutShapeOf({ ...outline }));
  });

  test('the layout prefix and the caps on grids, borders and laid pieces', () => {
    assert.equal(Q.layout.LAYOUT_PREFIX, 'lay:');
    assert.equal(Q.layout.MAX_GRIDS, 500);
    assert.equal(Q.layout.MAX_BORDERS, 20);
    assert.ok(Number.isInteger(Q.layout.MAX_LAID_PIECES), 'a whole number');
    assert.ok(Q.layout.MAX_LAID_PIECES >= Q.borders.MAX_NEW_PIECES, 'room for the most one change may add');
  });
})();
