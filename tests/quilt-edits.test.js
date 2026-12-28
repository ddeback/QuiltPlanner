/* Q.quiltEdits pure edits (js/quilt-edits.js): the change each works out, and the tree it carries. Applying one is
 * tested in store-edits.test.js, and here for the tree it writes, the refusals it makes and linked blocks. */
(function () {
  'use strict';

  // ---------------------------------------------------------------- module test fixtures
  // A 36″ quilt holding two 3″ squares side by side, a (x 1.5, y 1.5) and b (x 4.5, y 1.5), as the store holds it
  // (fx.design); `fields` replace its shapes, pieces, quilt or fabrics first.
  const sq = fx.shape('square', { size: 3 });
  const a = fx.at(sq, 0, 0), b = fx.at(sq, 3, 0);
  const TWO_QUILT = { width: 36, height: 36, snapStep: 0.25, gridSize: 1 };
  const two = (fields = {}) => fx.design(fx.state({ shapes: [sq], pieces: [a, b], quilt: TWO_QUILT, ...fields }));
  // The loose pieces of a tree's centre: a change's tree, or the tree a state holds.
  const centrePieces = (tree) => tree.layout.centre.pieces;
  const storedPiece = (tree, id) => centrePieces(tree).find((p) => p.id === id);
  // True when the change's tree is the state's own: its blocks, layout and order the same objects.
  const keepsTree = (c, state) => c.tree.blocks === state.blocks && c.tree.layout === state.layout && c.tree.order === state.order;
  // The pieces every reader draws after the change: the view of its tree.
  const shown = (c, state) => Q.layout.view(c.tree, state.shapes).pieces;
  let n = 0;
  const uid = (p) => p + '-new' + (++n);
  // Every edit is pure: fn's result, after checking the state it was given is as it was.
  function untouched(state, fn) {
    const before = JSON.stringify(state);
    const result = fn();
    assert.equal(JSON.stringify(state), before, 'the state given is unchanged');
    return result;
  }

  // A quilt of the given size holding one 3″ square.
  const square = fx.shape('square', { size: 3 });
  const quiltOf = (width, height) => fx.design(fx.state({ shapes: [square], pieces: [fx.at(square, 0, 0)], quilt: { width, height } }));
  // A quilt's width and height are not stored: they follow from the tree's layout.
  const sizeAfter = (state, size) => {
    const c = Q.quiltEdits.canvasSize(state, size);
    return [c.ok, Q.layout.quiltSize(c.tree.layout)];
  };

  test('edits: canvasSize works out a new size and leaves the quilt it was given alone', () => {
    const sq = fx.shape('square', { size: 3 }), state = fx.design(fx.state({ shapes: [sq], pieces: [fx.at(sq, 0, 0)], quilt: { width: 36, height: 48 } }));
    const before = JSON.stringify(state), c = Q.quiltEdits.canvasSize(state, { width: 40.12345 });
    assert.equal(JSON.stringify(state), before);
    assert.deepEqual([c.ok, Q.layout.quiltSize(c.tree.layout), c.quilt, c.shapes, c.added], [true, { width: 40.1235, height: 48 }, {}, [], []]);
    assert.equal(centrePieces(c.tree), centrePieces(state), 'the pieces stay where they are');
    assert.deepEqual(Q.layout.quiltSize(Q.quiltEdits.canvasSize(state, { height: 60 }).tree.layout), { width: 36, height: 60 });
  });
  test('edits: canvasSize refuses a width or height outside 1″ to 400″ and leaves the state as it was', () => {
    const state = quiltOf(36, 48), before = JSON.stringify(state);
    for (const side of [400.5, 0.5, 0, NaN, Infinity]) {
      assert.deepEqual(Q.quiltEdits.canvasSize(state, { width: side }), { ok: false, message: 'Width: 1″ to 400″' }, `width ${side}`);
      assert.deepEqual(Q.quiltEdits.canvasSize(state, { height: side }), { ok: false, message: 'Height: 1″ to 400″' }, `height ${side}`);
    }
    assert.equal(JSON.stringify(state), before);
  });
  test('edits: canvasSize takes 1″ and 400″ each way', () => {
    const state = quiltOf(36, 48);
    assert.deepEqual(sizeAfter(state, { width: 1 }), [true, { width: 1, height: 48 }]);
    assert.deepEqual(sizeAfter(state, { width: 400 }), [true, { width: 400, height: 48 }]);
    assert.deepEqual(sizeAfter(state, { height: 1 }), [true, { width: 36, height: 1 }]);
    assert.deepEqual(sizeAfter(state, { height: 400 }), [true, { width: 36, height: 400 }]);
  });
  test('edits: a side canvasSize is not given is not checked, so an old file\'s 500″ height still lets the width change', () => {
    assert.deepEqual(sizeAfter(quiltOf(36, 500), { width: 40 }), [true, { width: 40, height: 500 }]);
  });
  test('edits: with both sides out of range, canvasSize gives the width\'s refusal', () => {
    assert.deepEqual(Q.quiltEdits.canvasSize(quiltOf(36, 48), { width: 0, height: 500 }), { ok: false, message: 'Width: 1″ to 400″' });
  });


  // ---------------------------------------------------------------- borders (task 3.1)
  // The state with a border this wide added, as Q.quiltEdits.applyChange applies it.
  const withBorder = (state, width) => fx.applied(state, Q.borders.addBorder(state, { width, fabricId: null }, (p) => p + '-border' + (++n)));

  test('edits: a typed size sets the centre to it less the borders; under 1″ it is refused: "The borders take 8″: the quilt must be at least 9″ wide"', () => {
    const bordered = withBorder(quiltOf(36, 48), 4), c = untouched(bordered, () => Q.quiltEdits.canvasSize(bordered, { width: 50, height: 60 }));
    assert.deepEqual([c.ok, c.tree.layout.centre.width, c.tree.layout.centre.height, Q.layout.quiltSize(c.tree.layout)], [true, 42, 52, { width: 50, height: 60 }]);
    assert.equal(c.tree.layout.borders, bordered.layout.borders, 'the border stays as it is');
    assert.equal(centrePieces(c.tree), centrePieces(bordered), 'the pieces stay where they are');
    assert.deepEqual(sizeAfter(bordered, { width: 9 }), [true, { width: 9, height: 56 }]);
    assert.deepEqual(Q.quiltEdits.canvasSize(bordered, { width: 8.5 }), { ok: false, message: 'The borders take 8″: the quilt must be at least 9″ wide' });
    assert.deepEqual(Q.quiltEdits.canvasSize(bordered, { height: 8 }), { ok: false, message: 'The borders take 8″: the quilt must be at least 9″ tall' });
    assert.deepEqual(Q.quiltEdits.canvasSize(bordered, { width: 0.5 }), { ok: false, message: 'Width: 1″ to 400″' }, 'the range is checked first');
    const twice = withBorder(bordered, 1.5);
    assert.deepEqual(Q.quiltEdits.canvasSize(twice, { width: 11 }), { ok: false, message: 'The borders take 11″: the quilt must be at least 12″ wide' });
  });

  // The borders cleanup (C2) pins the typed size's refusal as v0.7.2 words it, wide and tall, before its wording moves.
  test('edits: the typed size refusal keeps its v0.7.2 words, wide and tall', () => {
    const bordered = withBorder(withBorder(quiltOf(36, 48), 0.625), 1.125);
    assert.deepEqual([Q.quiltEdits.canvasSize(bordered, { width: 4 }), Q.quiltEdits.canvasSize(bordered, { height: 3 })], [
      { ok: false, message: 'The borders take 3½″: the quilt must be at least 4½″ wide' },
      { ok: false, message: 'The borders take 3½″: the quilt must be at least 4½″ tall' },
    ]);
  });

  test('bordersTakeText builds the refusal', () => {
    assert.equal(Q.quiltEdits.bordersTakeText('¾″', '2″', 'wide'), 'The borders take ¾″: the quilt must be at least 2″ wide');
    assert.equal(Q.quiltEdits.bordersTakeText('8″', '9″', 'tall'), 'The borders take 8″: the quilt must be at least 9″ tall');
  });

  // ---------------------------------------------------------------- shapes
  const square4 = { name: 'Square 4', type: 'square', params: { size: 4 }, points: Q.geo.buildShape('square', { size: 4 }) };

  test('edits: shapeMaker reuses an exact typed shape or makes one, once', () => {
    const shapes = [sq];
    const named = (points) => 'Square ' + Q.geo.bounds(points).w;
    const { found, made, first, again } = untouched(shapes, () => {
      const maker = Q.quiltEdits.shapeMaker(shapes, uid);
      const found = maker.shapeFor('square', { size: 3 }, () => 'unused');
      const madeBefore = maker.made.slice();
      const first = maker.shapeFor('square', { size: 4 }, named);
      return { found, made: [madeBefore, maker.made], first, again: maker.shapeFor('square', { size: 4 }, () => 'Square 4') };
    });
    assert.equal(found, sq);
    assert.deepEqual(made[0], []);
    assert.equal(again, first);
    assert.deepEqual(made[1], [first]);
    assert.deepEqual(first, { id: first.id, ...square4 });
    assert.ok(/^shp-new\d+$/.test(first.id), first.id);
  });

  test('edits: a matching outline or matching dimensions alone cannot replace a typed shape', () => {
    const exact = fx.shape('square', { size: 4 });
    const library = [
      fx.custom(exact.points),
      fx.shape('rectangle', { w: 4, h: 4 }),
      fx.shape('square', { size: 4.00001 }), // same rounded points
      { ...exact, id: 'missing', params: null },
      { ...exact, id: 'invalid', params: { size: -4 } },
      { ...exact, id: 'stale', points: fx.shape('square', { size: 4.0005 }).points },
      exact,
    ];
    const maker = Q.quiltEdits.shapeMaker(library, uid);
    assert.equal(maker.shapeFor('square', { size: 4 }, () => 'unused'), exact);
    assert.deepEqual(maker.made, []);
  });
  test('edits: shapeMaker passes over library shapes whose points are missing, null or not an array', () => {
    const damaged = [
      { id: 'bad1', name: 'x', type: 'square' },
      { id: 'bad2', name: 'x', type: 'square', points: null },
      { id: 'bad3', name: 'x', type: 'square', points: '0000' },
      sq,
    ];
    const { found, made, fresh } = untouched(damaged, () => {
      const maker = Q.quiltEdits.shapeMaker(damaged, uid);
      return { found: maker.shapeFor('square', { size: 3 }, () => 'unused'), fresh: maker.shapeFor('square', { size: 4 }, () => 'Square 4'), made: maker.made };
    });
    assert.equal(found, sq, 'the damaged shapes are passed over for the sound one');
    assert.equal(fresh.name, 'Square 4');
    assert.deepEqual(made, [fresh], 'one new shape, listed in made');
  });
  test('edits: shapeMaker.outlineFor makes a custom shape once', () => {
    const library = [];
    const { first, again, made } = untouched(library, () => {
      const maker = Q.quiltEdits.shapeMaker(library, uid);
      const first = maker.outlineFor([[5, 5], [8.4641, 5], [6.7321, 6]], 'Half diamond');
      return { first, again: maker.outlineFor([[5, 5], [8.4641, 5], [6.7321, 6]], 'Half diamond'), made: maker.made };
    });
    assert.deepEqual(first, { id: first.id, name: 'Half diamond', type: 'custom', params: null, points: [[0, 0], [3.4641, 0], [1.7321, 1]] });
    assert.ok(/^shp-new\d+$/.test(first.id), first.id);
    assert.equal(again, first);
    assert.equal(made.length, 1);
    assert.equal(made[0], first);
  });
  test('edits: shapeMaker.outlineFor finds a library shape with the same outline', () => {
    const triangle = fx.shape('rightTriangle', { w: 4, h: 3 });
    const library = [{ id: 'bad', name: 'x', type: 'custom', params: null, points: null }, triangle];
    const { found, made } = untouched(library, () => {
      const maker = Q.quiltEdits.shapeMaker(library, uid);
      return { found: maker.outlineFor(triangle.points, 'unused'), made: maker.made };
    });
    assert.equal(found, triangle, 'the shape with a null outline is passed over');
    assert.deepEqual(made, []);
    assert.equal(library.length, 2);
  });
  // The one helper Add group (paste, duplicate) and both Unlinks (a border's, a grid's) cut their pieces' library shapes with.
  test('edits: libraryShapes keeps library shapes and promotes each typed layout shape once', () => {
    const state = two(), bordered = fx.applied(state, Q.borders.addBorder(state, { width: 4, fabricId: null }, uid));
    const loose = bordered.pieces.filter(Q.blocks.isLoose), strips = bordered.pieces.filter((p) => !Q.blocks.isLoose(p));
    assert.ok(loose.length > 0 && strips.length === 4, 'two loose squares and the border\'s four strips');
    const { shapeIdOf, made } = untouched(bordered, () => Q.quiltEdits.libraryShapes(bordered, bordered.pieces, uid));
    assert.deepEqual(loose.map(shapeIdOf), loose.map((p) => p.shapeId), 'a library shape passes through unchanged');
    const [left, right, top, bottom] = strips.map(shapeIdOf);
    assert.deepEqual([left === right, top === bottom, left === top], [true, true, false], 'a shape per outline, shared by the strips of it');
    assert.deepEqual(made.map((s) => [s.id, s.name, s.type]), [[left, 'Border 36×4', 'rectangle'], [top, 'Border 44×4', 'rectangle']]);
    assert.ok(made.every((s) => !s.id.startsWith(Q.layout.LAYOUT_PREFIX) && !s.layout), 'library shapes, not layout shapes');
  });
  test('edits: removeShape takes the shape and every piece cut from it, as a layout edit', () => {
    const hst = fx.shape('hst', { size: 3 }), t = fx.at(hst, 6, 0);
    const state = two({ shapes: [sq, hst], pieces: [a, t, b] });
    const c = untouched(state, () => Q.quiltEdits.removeShape(state, sq.id));
    assert.deepEqual([c.ok, c.quilt, c.shapes, c.added, c.removedShapeIds], [true, {}, [], [], [sq.id]]);
    assert.equal(centrePieces(c.tree).length, 1);
    assert.equal(centrePieces(c.tree)[0], storedPiece(state, t.id));
    assert.deepEqual(c.tree.order, [t.id]);
    assert.ok(!('layout' in c), 'a layout edit has no layout field');
    // a shape no piece is cut from leaves the piece list as it was
    assert.equal(centrePieces(untouched(state, () => Q.quiltEdits.removeShape(state, hst.id)).tree).length, 2);
    const spare = two({ shapes: [sq, hst, fx.shape('qst', { size: 3 }, 'spare')], pieces: [a, t, b] });
    assert.ok(keepsTree(untouched(spare, () => Q.quiltEdits.removeShape(spare, 'spare')), spare));
  });
  test('edits: addShape adds a shape with a new id and is not a layout edit', () => {
    const state = two();
    const c = untouched(state, () => Q.quiltEdits.addShape(state, square4, uid));
    assert.deepEqual([c.ok, c.layout, c.quilt, c.added], [true, false, {}, []]);
    assert.ok(keepsTree(c, state));
    assert.deepEqual(c.shapes, [{ id: c.shapes[0].id, ...square4 }]);
    assert.ok(/^shp-new\d+$/.test(c.shapes[0].id), c.shapes[0].id);
  });
  test('edits: replaceShape keeps the id and its place, replaces the rest, and is a layout edit', () => {
    const hst = fx.shape('hst', { size: 3 }), state = two({ shapes: [sq, hst] });
    const c = untouched(state, () => Q.quiltEdits.replaceShape(state, sq.id, square4));
    assert.deepEqual(c.replacedShapes, [{ id: sq.id, ...square4 }]);
    assert.deepEqual(Object.keys(c.replacedShapes[0]), ['id', 'name', 'type', 'params', 'points'], 'keys in the library\'s order, so saving a shape unchanged makes no undo step');
    assert.deepEqual([c.ok, c.quilt, c.shapes, c.added], [true, {}, [], []]);
    assert.ok(keepsTree(c, state));
    assert.ok(!('layout' in c), 'a layout edit has no layout field');
  });

  // ---------------------------------------------------------------- pieces in and out
  // A new piece of this shape whose box centre is (x, y), without its id.
  const newPiece = (shapeId, x, y) => ({ shapeId, x, y, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: null, fill: {} });
  // The stored piece drawn last: on top of the change's drawing order.
  const last = (c) => storedPiece(c.tree, c.tree.order[c.tree.order.length - 1]);
  const spot = (p) => [p.x, p.y];
  const middleOfView = { afterIds: [], centre: [20, 20] };

  test('edits: addPiece drops a piece centred on the point, its corner on the snap step', () => {
    const state = two();
    const c = untouched(state, () => Q.quiltEdits.addPiece(state, sq.id, { at: [10.1, 10.1], centre: [0, 0] }, uid));
    const piece = last(c);
    assert.deepEqual(piece, { id: piece.id, ...newPiece(sq.id, 10, 10) });
    assert.ok(/^pc-new\d+$/.test(piece.id), piece.id);
    assert.deepEqual([c.ok, c.added, centrePieces(c.tree).length, c.quilt, c.shapes], [true, [piece.id], 3, {}, []]);
    assert.equal(centrePieces(c.tree)[0], centrePieces(state)[0], 'the pieces already there stay the same objects');
    assert.ok(!('layout' in c), 'a layout edit has no layout field');
  });
  test('edits: addPiece goes after the selected group and wraps at the right edge', () => {
    const after = { afterIds: [a.id, b.id], centre: [0, 0] };
    const state = two();
    assert.deepEqual(spot(last(untouched(state, () => Q.quiltEdits.addPiece(state, sq.id, after, uid)))), [7.5, 1.5]);
    const narrow = two({ quilt: { ...TWO_QUILT, width: 8 } });
    assert.deepEqual(spot(last(untouched(narrow, () => Q.quiltEdits.addPiece(narrow, sq.id, after, uid)))), [1.5, 4.5]);
  });
  test('edits: addPiece on an empty quilt starts at the top left corner', () => {
    const state = two({ pieces: [] });
    const c = untouched(state, () => Q.quiltEdits.addPiece(state, sq.id, middleOfView, uid));
    assert.deepEqual(centrePieces(c.tree).map(spot), [[1.5, 1.5]]);
  });
  test('edits: addPiece with nothing selected goes to the middle of the view, on the grid', () => {
    const state = two();
    assert.deepEqual(spot(last(untouched(state, () => Q.quiltEdits.addPiece(state, sq.id, middleOfView, uid)))), [20.5, 20.5]);
  });
  test("edits: a piece placed at quilt coordinates lands in the centre less the borders' width", () => {
    const state = withBorder(two(), 4);
    const c = untouched(state, () => Q.quiltEdits.addPiece(state, sq.id, { at: [10.1, 10.1], centre: [0, 0] }, uid)), piece = last(c);
    assert.deepEqual(spot(piece), [6, 6], 'stored in the centre');
    assert.deepEqual(spot(shown(c, state).find((p) => p.id === piece.id)), [10, 10], 'drawn where it was dropped');
    const after = untouched(state, () => Q.quiltEdits.addPiece(state, sq.id, { afterIds: [a.id, b.id], centre: [0, 0] }, uid));
    assert.deepEqual(spot(last(after)), [7.5, 1.5], 'after the selected pieces, as without a border');
    const pasted = untouched(state, () => Q.quiltEdits.duplicate(state, [a.id], uid));
    assert.deepEqual(spot(storedPiece(pasted.tree, pasted.added[0])), [4.5, 1.5], 'a copy beside its piece');
  });
  test("edits: piecesChange writes an edited view piece back in the centre's frame", () => {
    const state = withBorder(two(), 4), shownA = state.pieces.find((p) => p.id === a.id);
    assert.deepEqual(spot(shownA), [5.5, 5.5]);
    const moved = untouched(state, () => Q.quiltEdits.moveBy(state, [a.id], 1, 0));
    assert.deepEqual(spot(storedPiece(moved.tree, a.id)), [2.5, 1.5], 'moved 1″, not by the border');
    const edited = untouched(state, () => Q.quiltEdits.piecesChange(state, [{ ...shownA, x: 6.5 }], []));
    assert.deepEqual(storedPiece(edited.tree, a.id), { ...storedPiece(state, a.id), x: 2.5 }, 'stored without its origin, its y as it was');
    const turned = untouched(state, () => Q.quiltEdits.rotate(state, [a.id], 90));
    assert.deepEqual([...spot(storedPiece(turned.tree, a.id)), storedPiece(turned.tree, a.id).rotation], [1.5, 1.5, 90], 'turned where it lies');
  });
  // The milestone 3 review, M1: the view rounds a place once per border and the centre's frame takes the widths' sum
  // away, which agree only for widths of at most four places. Widths typed in 32nds and 64ths have five.
  test('edits: inside borders typed in 32nds a loose piece moved 1″ is drawn 1″ further, and inside 64ths a typed size comes out exactly', () => {
    const sq2 = fx.shape('square', { size: 2 }, 'sq2');
    const framed = (widths, x) => widths.reduce(withBorder, fx.design(fx.state({ shapes: [sq2], pieces: [fx.piece(sq2, { id: 'p', x, y: 5 })], quilt: { width: 40, height: 40 } })));
    const shownX = (state) => state.pieces.find((p) => p.id === 'p').x;
    const offBy = [];
    for (let k = 0; k < 100; k++) {
      const state = framed([2 + 3 / 32, 1 + 5 / 32, 3 + 7 / 32], Q.geo.round(1 + k * 0.1013));
      const moved = shownX(fx.applied(state, Q.quiltEdits.moveBy(state, ['p'], 1, 0)));
      if (moved !== Q.geo.round(shownX(state) + 1)) offBy.push([shownX(state), moved]);
    }
    assert.deepEqual(offBy, [], 'drawn before and after a move of 1″');
    const sixtyFourths = framed([1 + 1 / 64, 2 + 3 / 64, 5 / 8], 1);
    const typed = [50, 60.5, 77.125];
    assert.deepEqual(typed.map((width) => Q.layout.quiltSize(Q.quiltEdits.canvasSize(sixtyFourths, { width }).tree.layout).width), typed);
  });
  test('edits: addPiece of a shape the library does not hold changes nothing', () => {
    const state = two();
    const c = untouched(state, () => Q.quiltEdits.addPiece(state, 'gone', middleOfView, uid));
    assert.ok(keepsTree(c, state));
    assert.deepEqual([c.ok, c.added], [true, []]);
  });
  test('edits: duplicate places copies after the originals, with new ids and everything else kept', () => {
    const state = two();
    const c = untouched(state, () => Q.quiltEdits.duplicate(state, [a.id, b.id], uid));
    const copies = centrePieces(c.tree).slice(2);
    assert.deepEqual(copies.map(spot), [[7.5, 1.5], [10.5, 1.5]]);
    assert.deepEqual(c.added, copies.map((p) => p.id));
    assert.ok(copies.every((p) => p.id !== a.id && p.id !== b.id && /^pc-new\d+$/.test(p.id)), JSON.stringify(c.added));
    assert.deepEqual(centrePieces(c.tree).slice(0, 2), centrePieces(state));
    assert.equal(centrePieces(c.tree)[0], centrePieces(state)[0], 'the originals stay the same objects');
    const dressed = fx.at(sq, 0, 0, { fabricId: 'f1', rotation: 90, fill: { zoom: 2 } });
    const one = two({ pieces: [dressed] }), stored = storedPiece(one, dressed.id);
    const copy = centrePieces(untouched(one, () => Q.quiltEdits.duplicate(one, [dressed.id], uid)).tree)[1];
    assert.deepEqual({ ...copy, id: stored.id, x: stored.x }, stored, 'only the id and the place change');
    assert.deepEqual([copy.fabricId, copy.rotation], ['f1', 90]);
    assert.ok(copy.fill !== stored.fill, 'a deep copy');
    assert.ok(keepsTree(untouched(state, () => Q.quiltEdits.duplicate(state, ['gone'], uid)), state), 'an id the quilt does not hold is ignored');
  });
  test('edits: duplicate of pieces whose shapes are all gone from the library adds nothing, as there is nothing to draw', () => {
    const orphan = fx.piece({ id: 'gone' }, { x: 10, y: 1.5 }), state = two({ pieces: [a, orphan] });
    const c = untouched(state, () => Q.quiltEdits.duplicate(state, [orphan.id], uid));
    assert.ok(keepsTree(c, state));
    assert.deepEqual([c.ok, c.added], [true, []]);
    // with a piece that has its shape, the group is placed by that piece's box and both are copied, as today
    const mixed = untouched(state, () => Q.quiltEdits.duplicate(state, [a.id, orphan.id], uid));
    assert.deepEqual(centrePieces(mixed.tree).slice(2).map((p) => [p.shapeId, ...spot(p)]), [[sq.id, 4.5, 1.5], ['gone', 13, 1.5]]);
  });
  test('edits: a missing dependency refuses the whole paste, even if the other shape is available', () => {
    const state = two(), orphan = fx.piece({ id: 'gone' }, { x: 20, y: 20 });
    for (const clipboard of [[a, orphan], [orphan]]) {
      const c = untouched(clipboard, () => untouched(state, () => Q.quiltEdits.paste(state, clipboard, middleOfView, uid)));
      assert.ok(!c.ok && c.message.includes('shape gone'));
    }
  });
  test('edits: removePieces takes the pieces out and keeps the others in order', () => {
    const third = fx.at(sq, 6, 0), state = two({ pieces: [a, b, third] });
    const c = untouched(state, () => Q.quiltEdits.removePieces(state, [b.id]));
    assert.equal(centrePieces(c.tree).length, 2);
    assert.equal(centrePieces(c.tree)[0], storedPiece(state, a.id));
    assert.equal(centrePieces(c.tree)[1], storedPiece(state, third.id));
    assert.deepEqual([c.ok, c.quilt, c.shapes, c.added], [true, {}, [], []]);
    assert.ok(!('layout' in c), 'a layout edit has no layout field');
    assert.ok(keepsTree(untouched(state, () => Q.quiltEdits.removePieces(state, ['gone'])), state), 'an id the quilt does not hold is ignored');
  });
  test('edits: paste with no clipboard (null) changes nothing', () => {
    const state = two();
    const c = untouched(state, () => Q.quiltEdits.paste(state, null, middleOfView, uid));
    assert.ok(keepsTree(c, state));
    assert.deepEqual([c.ok, c.added], [true, []]);
  });

  // ---------------------------------------------------------------- moving and turning
  const spotAndAngle = (p) => [p.x, p.y, p.rotation];
  const flipOf = (p) => [p.x, p.y, p.rotation, p.flipX, p.flipY];
  // 57,600 1″ squares, 240 by 240, as a picture import makes them, and every piece's id.
  function bigQuilt() {
    const one = fx.shape('square', { size: 1 });
    const state = fx.design(fx.state({ shapes: [one], pieces: fx.many(57600, (i) => fx.at(one, i % 240, Math.floor(i / 240))), quilt: { width: 240, height: 240 } }));
    return { state, ids: state.pieces.map((p) => p.id) };
  }

  test('edits: moveBy moves only the given pieces, rounded to 4 places', () => {
    const state = two();
    const c = untouched(state, () => Q.quiltEdits.moveBy(state, [a.id], 2.00004, -1));
    assert.deepEqual(spot(centrePieces(c.tree)[0]), [3.5, 0.5]);
    assert.ok(centrePieces(c.tree)[0] !== centrePieces(state)[0], 'a moved piece is a new object');
    assert.equal(centrePieces(c.tree)[1], centrePieces(state)[1]);
    assert.deepEqual([c.ok, c.quilt, c.shapes, c.added], [true, {}, [], []]);
    assert.ok(!('layout' in c), 'a layout edit has no layout field');
  });
  test("edits: moveTo moves the group's top left corner; a side given as null stays", () => {
    const state = two();
    assert.deepEqual(centrePieces(untouched(state, () => Q.quiltEdits.moveTo(state, [a.id, b.id], 10, null)).tree).map(spot), [[11.5, 1.5], [14.5, 1.5]]);
    const down = untouched(state, () => Q.quiltEdits.moveTo(state, [b.id], null, 5));
    assert.deepEqual(centrePieces(down.tree).map(spot), [[1.5, 1.5], [4.5, 6.5]]);
    assert.equal(centrePieces(down.tree)[0], storedPiece(state, a.id));
  });
  test('edits: rotate turns the group about the middle of its box', () => {
    const state = two(), both = [a.id, b.id];
    assert.deepEqual(centrePieces(untouched(state, () => Q.quiltEdits.rotate(state, both, 90)).tree).map(spotAndAngle), [[3, 0, 90], [3, 3, 90]]);
    const turned = untouched(state, () => Q.quiltEdits.rotate(state, both, 45));
    assert.deepEqual(shown(turned, state).map(spotAndAngle), [
      [1.9393, 0.4393, 45],
      [4.0607, 2.5607, 45],
    ]);
    const [left, right] = centrePieces(turned.tree);
    assert.ok(Math.abs(left.x - (3 - 1.5 / Math.SQRT2)) < 1e-12);
    assert.ok(Math.abs(right.y - (1.5 + 1.5 / Math.SQRT2)) < 1e-12);
  });
  test('edits: setRotation sets the angle from 0 up to 360; with nothing given it changes nothing', () => {
    const state = two();
    const turned = (deg) => centrePieces(untouched(state, () => Q.quiltEdits.setRotation(state, [a.id], deg)).tree);
    assert.deepEqual(spotAndAngle(turned(370)[0]), [1.5, 1.5, 10], 'each piece turns about its own middle');
    assert.equal(turned(-90)[0].rotation, 270);
    assert.equal(turned(-90)[1], storedPiece(state, b.id));
    assert.ok(keepsTree(untouched(state, () => Q.quiltEdits.setRotation(state, [], 45)), state));
  });
  test('edits: turning or mirroring a piece whose angle is huge leaves an angle from 0 up to 360', () => {
    const state = two({ pieces: [{ ...a, rotation: 1e306 }, b] });
    for (const [what, change] of [['rotate', (s) => Q.quiltEdits.rotate(s, [a.id], 90)], ['flip', (s) => Q.quiltEdits.flip(s, [a.id], 'h')], ['setRotation', (s) => Q.quiltEdits.setRotation(s, [a.id], 1e308)]]) {
      const angle = storedPiece(change(state).tree, a.id).rotation;
      assert.ok(angle >= 0 && angle < 360, `${what} gives ${angle}`);
    }
  });
  test('edits: flip mirrors the group and keeps its corner where it was', () => {
    const state = two();
    assert.deepEqual(centrePieces(untouched(state, () => Q.quiltEdits.flip(state, [a.id, b.id], 'h')).tree).map(flipOf), [
      [4.5, 1.5, 0, -1, 1],
      [1.5, 1.5, 0, -1, 1],
    ]);
    const hst = fx.shape('hst', { size: 3 }), t = fx.piece(hst, { x: 10, y: 10, rotation: 45 });
    const tilted = two({ shapes: [sq, hst], pieces: [t] });
    const mirrored = (axis) => untouched(tilted, () => Q.quiltEdits.flip(tilted, [t.id], axis));
    assert.deepEqual(flipOf(centrePieces(mirrored('h').tree)[0]), [10, 10, 315, -1, 1]);
    const vertical = mirrored('v');
    assert.deepEqual(flipOf(shown(vertical, tilted)[0]), [10, 7.8787, 315, 1, -1]);
    assert.ok(Math.abs(centrePieces(vertical.tree)[0].y - (10 - 3 / Math.SQRT2)) < 1e-12);
  });
  test('edits: a precise move onto the previous canvas mark still changes the stored centre', () => {
    const pair = two({ pieces: [{ ...a, x: 1.50004 }, { ...b, x: 1.5, y: 4.5 }] });
    for (const state of [pair, withBorder(pair, 1.375)]) {
      const flipped = Q.quiltEdits.flip(state, [a.id, b.id], 'h');
      assert.deepEqual(centrePieces(flipped.tree).map(spot), [[1.5, 1.5], [1.50004, 4.5]]);
      const moved = Q.quiltEdits.moveBy(state, [a.id], -0.00004, 0, { exact: true });
      assert.deepEqual(spot(storedPiece(moved.tree, a.id)), [1.5, 1.5]);
    }
  });
  test('edits: turns and mirrors use the typed sewing widths for the group centre', () => {
    // Two adjoining squares span 6.00008 inches. The first draws 3.0001 inches wide.
    const wide = fx.shape('square', { size: 3.00008 });
    const pair = two({ shapes: [wide, sq], pieces: [
      { ...a, shapeId: wide.id, x: 1.50004 }, { ...b, x: 4.50008 },
    ] });
    const ids = [a.id, b.id];
    for (const edit of [Q.quiltEdits.rotate(pair, ids, 180), Q.quiltEdits.flip(pair, ids, 'h')]) {
      assert.deepEqual(centrePieces(edit.tree).map(p => p.x), [4.50004, 1.5]);
    }
  });
  test("edits: setScale sets each given piece's scale; a scale not above 0 changes nothing", () => {
    const state = two();
    const c = untouched(state, () => Q.quiltEdits.setScale(state, [a.id], 2));
    assert.deepEqual([centrePieces(c.tree)[0].scale, spot(centrePieces(c.tree)[0])], [2, [1.5, 1.5]]);
    assert.equal(centrePieces(c.tree)[1], storedPiece(state, b.id));
    for (const scale of [0, -1, NaN]) {
      assert.ok(keepsTree(untouched(state, () => Q.quiltEdits.setScale(state, [a.id], scale)), state), `scale ${scale}`);
    }
  });
  test('edits: setScale refuses a scale under 5% or over 100,000%, and takes the two limits themselves', () => {
    const state = two();
    for (const scale of [0.00001, 1000.5]) {
      assert.deepEqual(untouched(state, () => Q.quiltEdits.setScale(state, [a.id], scale)), { ok: false, message: 'Size: 5% to 100,000%' }, `scale ${scale}`);
    }
    for (const scale of [0.05, 1000]) {
      assert.equal(centrePieces(untouched(state, () => Q.quiltEdits.setScale(state, [a.id], scale)).tree)[0].scale, scale, `scale ${scale}`);
    }
  });
  test('edits: reorder brings pieces to the front or sends them to the back, keeping their own order', () => {
    const p3 = fx.at(sq, 6, 0), state = two({ pieces: [a, b, p3] });
    const order = (ids, where) => untouched(state, () => Q.quiltEdits.reorder(state, ids, where)).tree.order;
    assert.deepEqual(order([a.id, b.id], 'front'), [p3.id, a.id, b.id]);
    assert.deepEqual(order([b.id, a.id], 'front'), [p3.id, a.id, b.id], 'the quilt\'s order, not the order the ids came in');
    assert.deepEqual(order([p3.id], 'back'), [p3.id, a.id, b.id]);
    assert.equal(order([], 'front'), state.order);
  });
  // b is drawn last, so it is at the front; a is at the back.
  test('edits: reorder of pieces already at the front keeps the list', () => {
    const state = two();
    assert.ok(keepsTree(untouched(state, () => Q.quiltEdits.reorder(state, [b.id], 'front')), state));
    assert.ok(keepsTree(untouched(state, () => Q.quiltEdits.reorder(state, [a.id, b.id], 'front')), state), 'every piece given');
  });
  test('edits: reorder of pieces already at the back keeps the list', () => {
    const state = two();
    assert.ok(keepsTree(untouched(state, () => Q.quiltEdits.reorder(state, [a.id], 'back')), state));
    assert.ok(keepsTree(untouched(state, () => Q.quiltEdits.reorder(state, [a.id, b.id], 'back')), state), 'every piece given');
  });
  test('edits: a piece from an old file with no rotation, flips or scale turns and flips as 0, 1 and 1', () => {
    const old = { id: 'old', shapeId: sq.id, x: 1.5, y: 1.5 }, state = two({ pieces: [old] });
    assert.deepEqual(spotAndAngle(centrePieces(untouched(state, () => Q.quiltEdits.rotate(state, [old.id], 90)).tree)[0]), [1.5, 1.5, 90]);
    assert.deepEqual(flipOf(centrePieces(untouched(state, () => Q.quiltEdits.flip(state, [old.id], 'h')).tree)[0]), [1.5, 1.5, 0, -1, undefined]);
  });
  test('edits: an id the quilt does not hold is ignored', () => {
    const state = two();
    const c = untouched(state, () => Q.quiltEdits.moveBy(state, ['gone', a.id], 1, 0));
    assert.deepEqual(centrePieces(c.tree).map(spot), [[2.5, 1.5], [4.5, 1.5]]);
    assert.equal(centrePieces(c.tree)[1], storedPiece(state, b.id));
    assert.ok(keepsTree(untouched(state, () => Q.quiltEdits.moveBy(state, ['gone'], 1, 0)), state));
  });
  test('edits: rotate, flip and moveTo of pieces whose shapes are all gone change nothing, as they have no box', () => {
    const orphan = fx.piece({ id: 'gone' }, { x: 10, y: 1.5 }), state = two({ pieces: [a, orphan] });
    const edits = { rotate: (s) => Q.quiltEdits.rotate(s, [orphan.id], 90), flip: (s) => Q.quiltEdits.flip(s, [orphan.id], 'h'),
      moveTo: (s) => Q.quiltEdits.moveTo(s, [orphan.id], 5, 5) };
    for (const [name, edit] of Object.entries(edits)) assert.ok(keepsTree(untouched(state, () => edit(state)), state), name);
  });
  test('edits: an edit that changes no value keeps the piece list', () => {
    const state = two(), both = [a.id, b.id];
    const edits = {
      'setRotation to 360 on a piece at 0': (s) => Q.quiltEdits.setRotation(s, [a.id], 360),
      'moveBy (0, 0)': (s) => Q.quiltEdits.moveBy(s, both, 0, 0),
      'setScale to the scale it has': (s) => Q.quiltEdits.setScale(s, [a.id], a.scale),
      "moveTo the group's own corner": (s) => Q.quiltEdits.moveTo(s, both, 0, 0),
    };
    const changed = Object.keys(edits).filter((name) => !keepsTree(untouched(state, () => edits[name](state)), state));
    assert.deepEqual(changed, []);
  });
  test('edits: a piece an edit leaves as it was stays the same object beside the pieces it changes', () => {
    const turned = { ...b, rotation: 90 }, state = two({ pieces: [a, turned] });
    const c = untouched(state, () => Q.quiltEdits.setRotation(state, [a.id, turned.id], 90));
    assert.deepEqual(centrePieces(c.tree)[0], { ...storedPiece(state, a.id), rotation: 90 });
    assert.equal(centrePieces(c.tree)[1], storedPiece(state, turned.id));
  });
  test('edits: movePieces and rotatePieces give new pieces, rounded, and rotate is rotatePieces about the middle of the box', () => {
    const state = two(), pieces = state.pieces;
    const moved = untouched(state, () => Q.quiltEdits.movePieces(pieces, 0.00004, 1));
    assert.deepEqual(moved.map(spot), [[1.5, 2.5], [4.5, 2.5]]);
    assert.ok(moved[0] !== pieces[0] && moved[1] !== pieces[1], 'new objects');
    const turned = untouched(state, () => Q.quiltEdits.rotatePieces(pieces, [3, 1.5], 30));
    assert.deepEqual(turned, shown(untouched(state, () => Q.quiltEdits.rotate(state, [a.id, b.id], 30)), state));
    assert.deepEqual(turned.map(spotAndAngle), [[1.701, 0.75, 30], [4.299, 2.25, 30]]);
  });
  test.timed('edits: moveBy with all 57,600 pieces selected', () => {
    const { state, ids } = bigQuilt();
    const result = untouched(state, () => test.measure('moveBy', () => Q.quiltEdits.moveBy(state, ids, 1, 0)));
    assert.deepEqual(spot(centrePieces(result.tree)[57599]), [240.5, 239.5]);
  });
  test.timed('edits: movePieces of all 57,600 pieces', () => {
    const { state } = bigQuilt();
    const result = untouched(state, () => test.measure('movePieces', () => Q.quiltEdits.movePieces(state.pieces, 1, 0)));
    assert.deepEqual(spot(result[57599]), [240.5, 239.5]);
  });

  // ---------------------------------------------------------------- fabric and print placement
  // assignFabric sets only a fabric the library holds.
  const f1 = fx.fabric('F1', 'f1');
  const withF1 = (state) => ({ ...state, fabrics: [f1] });
  test('edits: assignFabric sets the fabric on the given pieces and is not a layout edit', () => {
    const state = withF1(two());
    const c = untouched(state, () => Q.quiltEdits.assignFabric(state, [a.id], 'f1'));
    assert.deepEqual(centrePieces(c.tree)[0], { ...storedPiece(state, a.id), fabricId: 'f1' });
    assert.equal(centrePieces(c.tree)[1], storedPiece(state, b.id), 'a piece not given stays the same object');
    assert.deepEqual([c.ok, c.layout, c.quilt, c.shapes, c.added], [true, false, {}, [], []]);
    const painted = { ...state, ...c.tree, pieces: shown(c, state) };
    const cleared = untouched(painted, () => Q.quiltEdits.assignFabric(painted, [a.id], null));
    assert.deepEqual(centrePieces(cleared.tree).map((p) => p.fabricId), [null, null], 'null takes the fabric off');
    const none = untouched(state, () => Q.quiltEdits.assignFabric(state, ['gone'], 'f1'));
    assert.deepEqual([keepsTree(none, state), none.layout], [true, false], 'an id the quilt does not hold is ignored');
  });
  // A fabric dropped from another page can carry any id; stored, it would stop the quilt opening at the next load.
  test('edits: assignFabric of a fabric the library does not hold changes nothing and is not a layout edit', () => {
    const state = withF1(two());
    for (const fabricId of ['gone', '<img src=x>', '', undefined]) {
      const c = untouched(state, () => Q.quiltEdits.assignFabric(state, [a.id, b.id], fabricId));
      assert.deepEqual([c.ok, keepsTree(c, state), c.layout], [true, true, false], `fabric ${fabricId}`);
    }
  });
  test("edits: setFill adds to each piece's print placement and is not a layout edit", () => {
    // b, as fx makes it, has no print placement at all, as a piece from an old file
    const placed = { ...a, fill: { rotation: 10 } }, state = two({ pieces: [placed, b] });
    const c = untouched(state, () => Q.quiltEdits.setFill(state, [placed.id, b.id], { zoom: 2 }));
    assert.deepEqual(centrePieces(c.tree).map((p) => p.fill), [{ rotation: 10, zoom: 2 }, { zoom: 2 }]);
    assert.deepEqual(centrePieces(c.tree)[0], { ...storedPiece(state, placed.id), fill: { rotation: 10, zoom: 2 } });
    assert.deepEqual([c.ok, c.layout, c.quilt, c.shapes, c.added], [true, false, {}, [], []]);
    assert.equal(centrePieces(untouched(state, () => Q.quiltEdits.setFill(state, [b.id], { zoom: 2 })).tree)[0], storedPiece(state, placed.id), 'a piece not given stays the same object');
    const plain = two(), both = centrePieces(untouched(plain, () => Q.quiltEdits.setFill(plain, [a.id, b.id], { zoom: 2 })).tree);
    assert.ok(both[0].fill !== both[1].fill, 'each piece gets its own print placement');
    const partly = { ...a, fill: { zoom: 2 } }, partState = two({ pieces: [partly, b] });
    const filled = centrePieces(untouched(partState, () => Q.quiltEdits.setFill(partState, [partly.id], { zoom: 2, rotation: 7 })).tree)[0];
    assert.ok(filled !== storedPiece(partState, partly.id), 'a piece holding only some of the changes is a new object');
    assert.deepEqual(filled.fill, { zoom: 2, rotation: 7 });
  });
  // A change that alters nothing sends no store notice, so nothing holding pieces can be told of new ones: an
  // unchanged piece must stay the same object.
  test('edits: a piece already in that fabric or print placement stays the same object; when none changes, the piece list stays', () => {
    const placed = { ...a, fabricId: 'f1', fill: { rotation: 10, zoom: 2 } }, state = withF1(two({ pieces: [placed, b] }));
    const c = untouched(state, () => Q.quiltEdits.assignFabric(state, [placed.id, b.id], 'f1'));
    assert.equal(centrePieces(c.tree)[0], storedPiece(state, placed.id));
    assert.deepEqual(centrePieces(c.tree)[1], { ...storedPiece(state, b.id), fabricId: 'f1' });
    assert.ok(keepsTree(untouched(state, () => Q.quiltEdits.assignFabric(state, [placed.id], 'f1')), state));
    assert.ok(keepsTree(untouched(state, () => Q.quiltEdits.setFill(state, [placed.id], { zoom: 2 })), state));
    assert.equal(centrePieces(untouched(state, () => Q.quiltEdits.setFill(state, [placed.id, b.id], { zoom: 2 })).tree)[0], storedPiece(state, placed.id));
  });
  test.timed('edits: assignFabric with all 57,600 pieces selected', () => {
    const { state: big, ids } = bigQuilt(), state = withF1(big);
    const result = untouched(state, () => test.measure('assignFabric', () => Q.quiltEdits.assignFabric(state, ids, 'f1')));
    assert.equal(centrePieces(result.tree)[57599].fabricId, 'f1');
  });

  // ---------------------------------------------------------------- the tree a change writes, and where it stops
  const S = () => Q.store.state;
  const apply = (change) => Q.quiltEdits.applyChange(change);
  const refusedWith = (message) => ({ applied: false, reason: 'refused', message });
  // §9.4's words for what a layout lays: what stays, then the Change that changes it. A selection the side panel offers
  // no Change for, as it holds other pieces too, is told where the Change is: the Quilt panel lists every one (§9.3).
  const SASHING_STAYS = 'Sashing strips stay where the sashing lays them: to change them, click Change sashing';
  const BLOCKS_LAY = 'Plain blocks and setting triangles stay where the blocks lay them: to change them, click Change blocks';
  const SASHING_STAYS_REACHED = 'Sashing strips stay where the sashing lays them: to change them, click Change sashing in the Quilt panel';
  const BLOCKS_LAY_REACHED = 'Plain blocks and setting triangles stay where the blocks lay them: to change them, click Change blocks in the Quilt panel';
  // A view piece of this kind as a grid would lay it, at (10, 10), beside the quilt's own: no grid lays pieces yet.
  const laidPiece = (kind) => ({ ...fx.at(sq, 10, 10), id: kind + '-laid', origin: { node: 'grd_1', kind, slot: 'u:r0:c0' } });
  const withLaid = (state, laid) => ({ ...state, pieces: [...state.pieces, laid] });
  // A count as the refusals write it: 20,001.
  const countText = (count) => count.toLocaleString('en-GB');
  // fn run with the store's state holding `quilt` (made by fx.design) in place of its own fields, which are put back after,
  // once the store's writes are done.
  async function inStore(quilt, fn) {
    const state = Q.store.state, own = { ...state };
    Object.assign(state, quilt);
    try {
      fn();
    } finally {
      for (const key of Object.keys(state)) if (!(key in own)) delete state[key];
      Object.assign(state, own);
      await Q.store.saveNow();
    }
  }

  test('edits: prepare checks fabrics against the supplied quilt and leaves the open quilt alone', () => inStore(withF1(two()), () => {
    const blue = fx.fabric('Blue', 'blue');
    const state = two({ fabrics: [blue], pieces: [{ ...a, fabricId: blue.id }, b] });
    const change = { ...Q.quiltEdits.removeFabric(state, blue.id), fabrics: [{ ...f1, extra: true }] };
    const ready = untouched([state, change, S()], () => Q.editCore.prepare(state, change));
    assert.deepEqual([ready.ok, ready.unchanged, ready.changesLibrary], [true, false, false]);
    assert.deepEqual(ready.project.fabrics, [f1], 'the new fabric is normalized even though its id is taken in the open quilt');
    assert.equal(ready.project.pieces[0].fabricId, null);
    assert.deepEqual(Q.editCore.prepare(state, { ok: true, fabrics: [blue] }), { ok: false, message: 'Fabric id must be unique.' });
    assert.deepEqual(Q.editCore.prepare(state, { ok: true, removedFabricIds: [blue.id] }),
      { ok: false, message: 'A piece needs a fabric missing from the library.' });
  }));
  test('edits: prepare lays the remaining pieces with the replacement shape', () => {
    const hst = fx.shape('hst', { size: 3 }), state = two({ shapes: [sq, hst], pieces: [a, fx.at(hst, 3, 0)] });
    const change = { ...Q.quiltEdits.removeShape(state, hst.id), replacedShapes: [{ id: sq.id, ...square4 }] };
    const ready = untouched(state, () => Q.editCore.prepare(state, change));
    assert.deepEqual([ready.ok, ready.unchanged, ready.changesLibrary], [true, false, true]);
    assert.deepEqual(ready.project.shapes, change.replacedShapes);
    assert.deepEqual(ready.project.pieces.map((p) => p.id), [a.id]);
    assert.deepEqual(ready.project.order, [a.id]);
  });
  test('edits: prepare updates the name and quilt fields, removes undefined fields and takes dimensions from the layout', () => {
    const state = two(), change = { ...Q.quiltEdits.canvasSize(state, { width: 42 }), name: 'Sampler', quilt: { gridSize: 2, snapStep: undefined } };
    const { project } = untouched(state, () => Q.editCore.prepare(state, change));
    assert.equal(project.name, 'Sampler');
    assert.deepEqual(project.quilt, { width: 42, height: 36, gridSize: 2 });
  });
  test('edits: prepare distinguishes an unchanged quilt from a rename alone', () => {
    const state = two();
    const ready = Q.editCore.prepare(state, { ok: true, name: state.name });
    assert.deepEqual([ready.ok, ready.unchanged, ready.changesLibrary], [true, true, false]);
    assert.deepEqual(ready.project, state);
    assert.equal(Q.editCore.prepare(state, { ok: true, name: 'Sampler' }).unchanged, false);
  });

  test("edits: moveBy on a loose piece writes the centre's piece", () => {
    const state = two();
    const c = untouched(state, () => Q.quiltEdits.moveBy(state, [a.id], 2, 0));
    assert.equal(storedPiece(c.tree, a.id).x, storedPiece(state, a.id).x + 2);
    assert.ok(!('origin' in storedPiece(c.tree, a.id)), 'the stored piece carries no origin');
    assert.equal(c.tree.order, state.order, 'a move keeps the drawing order');
  });
  test('edits: removePieces drops the ids from order', () => {
    const third = fx.at(sq, 6, 0), state = two({ pieces: [a, b, third] });
    const c = untouched(state, () => Q.quiltEdits.removePieces(state, [a.id, third.id]));
    assert.deepEqual(c.tree.order, [b.id]);
    assert.deepEqual(centrePieces(c.tree).map((p) => p.id), [b.id]);
  });
  test('edits: reorder edits only order', () => {
    const state = two();
    const c = untouched(state, () => Q.quiltEdits.reorder(state, [a.id], 'front'));
    assert.equal(c.tree.layout, state.layout);
    assert.equal(c.tree.blocks, state.blocks);
    assert.deepEqual(c.tree.order, [b.id, a.id]);
  });
  test('edits: duplicate and paste put new pieces on top of order', () => {
    const state = two();
    const copies = untouched(state, () => Q.quiltEdits.duplicate(state, [a.id], uid));
    assert.deepEqual(copies.tree.order, [a.id, b.id, ...copies.added]);
    // the editor's clipboard holds view pieces, so their origins come along
    const clipboard = JSON.parse(JSON.stringify(state.pieces));
    const pasted = untouched(state, () => Q.quiltEdits.paste(state, clipboard, middleOfView, uid));
    assert.equal(pasted.added.length, 2);
    assert.deepEqual(pasted.tree.order, [a.id, b.id, ...pasted.added]);
    assert.ok(pasted.added.every((id) => !('origin' in storedPiece(pasted.tree, id))), 'a pasted piece is stored without the origin');
  });
  // Review Focus 4: one refusal, nothing half applied. The loose piece beside the strip takes the side panel's Change
  // away, so the words say how to reach it.
  test('edits: a mixed selection is refused whole', () => {
    const strip = laidPiece('strip'), state = withLaid(two(), strip), ids = [a.id, strip.id];
    const edits = {
      rotate: (s) => Q.quiltEdits.rotate(s, ids, 90),
      moveBy: (s) => Q.quiltEdits.moveBy(s, ids, 1, 0),
      removePieces: (s) => Q.quiltEdits.removePieces(s, ids),
    };
    for (const [name, edit] of Object.entries(edits)) {
      assert.deepEqual(untouched(state, () => edit(state)), { ok: false, message: SASHING_STAYS_REACHED, pieceIds: [strip.id] }, name);
    }
    // A whole linked block in the selection too: b repeated 1 × 1 is a copy's part.
    const loose = two(), linked = withLaid(fx.applied(loose, Q.blocks.repeat(loose, [b.id], { name: '', across: 1, down: 1 }, uid)), strip);
    const mixed = [a.id, b.id, strip.id];
    for (const edit of [(s) => Q.quiltEdits.rotate(s, mixed, 90), (s) => Q.quiltEdits.moveBy(s, mixed, 1, 0), (s) => Q.quiltEdits.removePieces(s, mixed)]) {
      assert.deepEqual(untouched(linked, () => edit(linked)), { ok: false, message: SASHING_STAYS_REACHED, pieceIds: [strip.id] }, 'with a whole linked block');
    }
  });
  test('edits: each kind of piece a layout lays is refused with its own words', () => {
    const kinds = { strip: SASHING_STAYS, cornerstone: SASHING_STAYS, plain: BLOCKS_LAY, triangle: BLOCKS_LAY };
    for (const [kind, message] of Object.entries(kinds)) {
      const laid = laidPiece(kind), state = withLaid(two(), laid);
      assert.deepEqual(Q.quiltEdits.setScale(state, [laid.id], 2), { ok: false, message, pieceIds: [laid.id] }, kind);
    }
  });
  test('edits: applyChange writes the tree and works out the view again', () => inStore(two(), () => {
    const quilt = S().quilt, c = Q.quiltEdits.moveBy(S(), [a.id], 2, 0);
    assert.deepEqual(apply(c), { applied: true });
    assert.deepEqual([S().blocks === c.tree.blocks, S().layout === c.tree.layout, S().order === c.tree.order], [true, true, true]);
    const seen = Q.layout.view(c.tree, S().shapes);
    assert.deepEqual([S().pieces === seen.pieces, S().shapes === seen.shapes], [true, true]);
    assert.deepEqual(S().pieces.map(spot), [[3.5, 1.5], [4.5, 1.5]]);
    assert.deepEqual(apply(Q.quiltEdits.canvasSize(S(), { width: 40 })), { applied: true });
    assert.deepEqual([S().quilt.width, S().quilt.height, S().layout.centre.width], [40, 36, 40]);
    assert.equal(S().quilt, quilt, 'the quilt stays the same object');
  }));
  test('edits: applyChange refuses in reach as today', () => inStore(two(), () => {
    const layout = S().layout;
    assert.deepEqual(apply(Q.quiltEdits.moveBy(S(), [a.id], Q.geo.MAX_COORDINATE, 0)), refusedWith('That would put a piece too far from the canvas.'));
    assert.equal(S().layout, layout, 'nothing is written');
  }));
  // A quilt already past the cap still opens; only an edit that adds pieces is refused.
  test('edits: applyChange refuses past MAX_LAID_PIECES', async () => {
    const max = Q.layout.MAX_LAID_PIECES, one = fx.shape('square', { size: 1 });
    const quiltOfCount = (count) => fx.design(fx.state({ shapes: [one], pieces: fx.many(count, (i) => fx.at(one, i % 200, Math.floor(i / 200))), quilt: { width: 200, height: 200 } }));
    await inStore(quiltOfCount(max), () => {
      const layout = S().layout, clipboard = [S().pieces[0]];
      assert.deepEqual(apply(Q.quiltEdits.paste(S(), clipboard, middleOfView, Q.store.uid)),
        refusedWith(`That would make ${countText(max + 1)} pieces: the most a quilt can hold is ${countText(max)}`));
      assert.equal(S().layout, layout, 'nothing is written');
    });
    await inStore(quiltOfCount(max + 1), () => {
      assert.deepEqual(apply(Q.quiltEdits.moveBy(S(), [S().pieces[0].id], 1, 0)), { applied: true }, 'a move');
      assert.deepEqual(apply(Q.quiltEdits.removePieces(S(), [S().pieces[0].id])), { applied: true }, 'a delete');
    });
  });

  // The count Apply's refusal reads from the view, given as a number, so a dialog's line need not lay a view to count.
  test('edits: pieceCountRefusal refuses a count past the most a quilt can hold, as countRefusal does, unless the quilt holds that many already', () => {
    const max = Q.layout.MAX_LAID_PIECES, refusal = (count) => `That would make ${countText(count)} pieces: the most a quilt can hold is ${countText(max)}`;
    const state = two(), crowded = { pieces: Array.from({ length: max + 5 }) };
    assert.deepEqual([Q.quiltEdits.pieceCountRefusal(max, state), Q.quiltEdits.pieceCountRefusal(max + 1, state)], [null, refusal(max + 1)]);
    assert.deepEqual([Q.quiltEdits.pieceCountRefusal(max + 5, crowded), Q.quiltEdits.pieceCountRefusal(max + 6, crowded)], [null, refusal(max + 6)]);
    for (const [count, held] of [[max + 1, state], [max + 5, crowded], [max + 6, crowded]]) {
      assert.equal(Q.quiltEdits.countRefusal({ pieces: Array.from({ length: count }) }, held), Q.quiltEdits.pieceCountRefusal(count, held), String(count));
    }
  });

  // The m4 fix review, M3: the figure every refusal writes has a name of its own, apart from Q.blocks.countText's "3 blocks".
  test('edits: figureText writes a count with thousands commas, as the refusals write it', () => {
    assert.deepEqual([999, 5616, 20001].map((count) => Q.quiltEdits.figureText(count)), ['999', '5,616', '20,001']);
  });

  // These apply changes to the test page's store, so each waits for the store's writes before the next test.
  const storeTest = (name, fn) => test(name, async () => {
    try { fn(); } finally {
      Q.store.setLocked(false);
      await Q.store.saveNow();
    }
  });

  function assertStale(change) {
    const history = () => [Q.store.canUndo(), Q.store.canRedo(), Q.store.pieceOrLibraryEdits()];
    const before = history(), result = untouched(S(), () => apply(change));
    assert.deepEqual([result.applied, result.reason], [false, 'stale']);
    assert.deepEqual(history(), before, 'the undo and redo lists and edit count stay as they were');
  }

  storeTest('edits: joining adjacent grids preserves the starting revision for sashing and swaps', () => {
    Q.store.importProjectFile(Q.store.exportProjectFile(fx.sampler()));
    const original = Q.store.exportProjectFile(), staged = Q.mixedGrids.combine(S());
    const swap = (view) => Q.gridEdits.swap(view, view.layout.centre.grids[0].id, 0, 1);
    const sash = Q.borders.addSashing(S(), { width: 2, fabricId: null }, Q.store.uid);
    assert.deepEqual(apply(sash), { applied: true });
    assert.deepEqual([S().quilt.width, S().layout.centre.grids.length], [40, 1]);
    assertStale(swap(staged));
    assert.deepEqual(Q.store.undo(), { applied: true });
    assert.equal(Q.store.exportProjectFile(), original);
    assertStale(sash);
    assert.deepEqual(apply(swap(Q.mixedGrids.combine(S()))), { applied: true });
    assert.equal(S().layout.centre.grids.length, 1);
  });

  storeTest('edits: a pending Pinwheel resize cannot overwrite the 48″ sampler opened after it', () => {
    Q.store.importProjectFile(JSON.stringify(Q.sampleQuiltFiles.files.pinwheel));
    const resize = Q.resizeDesign.resize(S(), 50);
    assert.ok(resize.ok, resize.message);
    Q.store.importProjectFile(Q.store.exportProjectFile(fx.framedSampler(true)));
    assert.deepEqual([S().quilt.width, S().pieces.length], [48, 179]);
    assertStale(resize);
  });

  storeTest('edits: a pending resize cannot undo a later move in the same quilt', () => {
    openNine();
    const original = Q.store.exportProjectFile(), resize = Q.resizeDesign.resize(S(), 48);
    assert.ok(resize.ok, resize.message);
    assert.deepEqual(apply(Q.quiltEdits.moveBy(S(), ['n1'], 12, 0)), { applied: true });
    assertStale(resize);
    assert.deepEqual(Q.store.undo(), { applied: true });
    assert.equal(Q.store.exportProjectFile(), original, 'one undo takes back the move');
    assert.equal(Q.store.canUndo(), false);
  });

  storeTest('edits: recording cutting progress keeps a pending resize valid and the tick survives undo', () => {
    openNine();
    const resize = Q.resizeDesign.resize(S(), 48);
    const row = Q.cuttingPage.build(S()).fabrics[0].rows[0], cutDone = { [row.key]: row.count };
    Q.store.setGuideState({ cutDone });
    assert.deepEqual(apply(resize), { applied: true });
    assert.deepEqual([S().quilt.width, S().quilt.cutDone], [48, cutDone]);
    assert.deepEqual(Q.store.undo(), { applied: true });
    assert.deepEqual([S().quilt.width, S().quilt.cutDone, Q.store.canUndo()], [36, cutDone, false]);
  });

  // Linked blocks (D3a-3)
  // The pieces of the copy v0.7's placed id b<n> named: Repeat lays its copies in the n-th cell of the store's grid.
  const cellOfPlaced = (placed) => Number(placed.slice(1)) - 1;
  const isInPlaced = (p, placed) => Boolean(p.block) && p.origin.cell === cellOfPlaced(placed);
  const idsIn = (placed) => S().pieces.filter((p) => isInPlaced(p, placed)).map((p) => p.id);
  const BLOCKS_STAY = 'Blocks stay in their grid: to move one on its own, click Unlink';
  const ONE_BLOCK_AT_A_TIME = "Change one block's pieces at a time: the change is made in every linked block";
  const RESHAPED = 'Linked blocks keep their size and shape: to make them bigger, use Resize the quilt, or unlink them first.';

  // Opens NINE in the store as a quilt file, with nothing to undo.
  function openNine() {
    Q.store.importProjectFile(JSON.stringify(fx.projectFile(fx.nine())));
  }
  // Repeats every piece the store's quilt holds, laid straight.
  const repeatAll = (across, down) =>
    apply(Q.blocks.repeat(S(), S().pieces.map((p) => p.id), { name: '', across, down }, Q.store.uid));
  // The store holding NINE repeated 3 across and 4 down, the Repeat its one undo step.
  function openNinePatch3x4() {
    openNine();
    assert.deepEqual(repeatAll(3, 4), { applied: true }, 'the Repeat is applied');
  }
  // True when the store holds `count` placed blocks, each intact, and every piece is linked.
  function areBlocksWhole(count) {
    const placed = Q.blocks.placedBlocks(S());
    return placed.size === count && [...placed.values()].every((b) => Q.blocks.isIntact(b.definition, b.pieces)) && S().pieces.every((p) => p.block);
  }

  // Rewritten in D3b-2: a change to some pieces of one block is made in every block (design section 1.6).
  storeTest('blocks: moving one piece of a block moves that part in every block', () => {
    openNinePatch3x4();
    const p5Before = S().pieces.filter((p) => p.block.part === 'p5').map((p) => [p.x, p.y]);
    assert.deepEqual(apply(Q.quiltEdits.moveBy(S(), ['n5'], 1, 0)), { applied: true });
    assert.deepEqual(S().pieces.filter((p) => p.block.part === 'p5').map((p) => [p.x, p.y]), p5Before.map(([x, y]) => [x + 1, y]));
    assert.equal(S().blocks[0].parts[4].x, 5.5);
    assert.ok(areBlocksWhole(12));
  });

  storeTest('blocks: deleting part of a block deletes those parts in every block', () => {
    openNinePatch3x4();
    assert.deepEqual(apply(Q.quiltEdits.removePieces(S(), ['n1', 'n2'])), { applied: true });
    assert.deepEqual([S().pieces.length, S().blocks[0].parts.length], [84, 7]);
    assert.ok(areBlocksWhole(12));
    assert.deepEqual(apply(Q.quiltEdits.removePieces(S(), [...idsIn('b1'), idsIn('b2')[0]])), refusedWith(ONE_BLOCK_AT_A_TIME), 'b1 whole and one piece of b2');
    assert.equal(S().pieces.length, 84);
  });

  storeTest('blocks: a new size for whole blocks is refused', () => {
    openNinePatch3x4();
    assert.deepEqual(apply(Q.quiltEdits.setScale(S(), idsIn('b1'), 1.5)), refusedWith(RESHAPED));
    assert.deepEqual(apply(Q.quiltEdits.setRotation(S(), [...idsIn('b1'), ...idsIn('b2')], 30)), refusedWith(RESHAPED), 'a new Angle too');
    assert.ok(areBlocksWhole(12));
  });

  storeTest('blocks: moving a whole block is refused, and turning and mirroring it is applied and it stays linked', () => {
    openNinePatch3x4();
    assert.deepEqual(apply(Q.quiltEdits.moveBy(S(), idsIn('b1'), 0.5, 0)), refusedWith(BLOCKS_STAY));
    assert.deepEqual([S().pieces[0].x, areBlocksWhole(12)], [1.5, true], 'not moved');
    assert.deepEqual(apply(Q.quiltEdits.rotate(S(), idsIn('b2'), 90)), { applied: true });
    assert.ok(areBlocksWhole(12), 'turned');
    assert.deepEqual(apply(Q.quiltEdits.flip(S(), idsIn('b3'), 'h')), { applied: true });
    assert.ok(areBlocksWhole(12), 'mirrored');
    assert.equal(S().blocks.length, 1);
  });

  storeTest('blocks: deleting whole blocks is applied', () => {
    openNinePatch3x4();
    assert.deepEqual(apply(Q.quiltEdits.removePieces(S(), [...idsIn('b1'), ...idsIn('b2')])), { applied: true });
    assert.deepEqual([S().pieces.length, S().blocks.length], [90, 1]);
    assert.ok(areBlocksWhole(10));
  });

  storeTest('blocks: deleting every block removes the grid and the definition', () => {
    openNinePatch3x4();
    assert.deepEqual(apply(Q.quiltEdits.removePieces(S(), S().pieces.map((p) => p.id))), { applied: true });
    assert.equal(S().pieces.length, 0);
    assert.deepEqual([S().blocks, S().layout.centre.grids], [[], []]);
  });

  storeTest('blocks: undo after Repeat gives back the nine pieces and no definition, redo the 108', () => {
    openNinePatch3x4();
    assert.deepEqual(Q.store.undo(), { applied: true });
    assert.deepEqual(S().pieces.map((p) => p.id), fx.many(9, (i) => 'n' + (i + 1)));
    assert.ok(S().pieces.every((p) => !('block' in p)), 'no piece is linked');
    assert.deepEqual([S().blocks.length, S().quilt.width, S().quilt.height], [0, 36, 36]);
    assert.equal(Q.store.canUndo(), false, 'the Repeat was one step');
    assert.deepEqual(Q.store.redo(), { applied: true });
    assert.deepEqual([S().pieces.length, S().blocks.length, S().quilt.width, S().quilt.height], [108, 1, 27, 36]);
    assert.ok(areBlocksWhole(12));
  });

  storeTest('blocks: Repeat and Unlink are refused while the layout is locked', () => {
    openNine();
    Q.store.setLocked(true);
    assert.deepEqual(repeatAll(3, 4), { applied: false, reason: 'locked' }, 'Repeat');
    assert.equal(S().pieces.length, 9);
    Q.store.setLocked(false);
    assert.deepEqual(repeatAll(3, 4), { applied: true });
    Q.store.setLocked(true);
    assert.deepEqual(apply(Q.blocks.unlink(S(), idsIn('b1'))), { applied: false, reason: 'locked' }, 'Unlink');
    assert.ok(areBlocksWhole(12));
  });

  storeTest('blocks: Unlink applied frees the blocks, and Unlink of the whole grid takes the definition away', () => {
    openNinePatch3x4();
    assert.deepEqual(apply(Q.blocks.unlink(S(), idsIn('b1'))), { applied: true });
    assert.deepEqual([S().pieces.filter((p) => !p.block).length, S().blocks.length], [9, 1]);
    assert.deepEqual(apply(Q.blocks.unlink(S(), S().pieces.map((p) => p.id))), { applied: true });
    assert.equal(S().pieces.filter((p) => p.block).length, 0, 'every copy is a cell of loose pieces');
    assert.deepEqual(apply(Q.blocks.unlinkGrid(S(), S().layout.centre.grids[0].id, Q.store.uid)), { applied: true });
    assert.deepEqual([S().blocks.length, S().layout.centre.grids.length, S().pieces.length], [0, 0, 108]);
    assert.deepEqual(Q.store.undo(), { applied: true });
    assert.equal(S().blocks.length, 1, 'undo brings the definition back');
  });

  // guard: a change that touches no linked piece is applied as it always was.
  storeTest('blocks: a change that touches no linked piece is checked no further', () => {
    openNine();
    assert.deepEqual(apply(Q.quiltEdits.moveBy(S(), ['n1'], 1, 0)), { applied: true });
    assert.deepEqual([S().pieces[0].x, S().pieces[0].y, S().pieces.length, S().blocks.length], [2.5, 1.5, 9, 0]);
  });

  // Linked blocks: fabric (D3a-5)
  // The id of the piece linked as this part of this placed block.
  const idOf = (placed, part) => S().pieces.find((p) => isInPlaced(p, placed) && p.block.part === part).id;
  // The pieces linked as this part, in every placed block.
  const piecesOfPart = (part) => S().pieces.filter((p) => p.block && p.block.part === part);
  // How many pieces the cutting guide counts in each fabric, by the fabric's name.
  const countsByFabric = () => Object.fromEntries(Q.cuttingPage.build(S()).fabrics.map((f) =>
    [f.name, f.rows.filter((row) => !row.binding).reduce((sum, row) => sum + row.count, 0)]));

  storeTest('blocks: a fabric for one piece changes that piece in every block', () => {
    openNinePatch3x4();
    assert.deepEqual(countsByFabric(), { Navy: 60, Cream: 48 });
    assert.deepEqual(apply(Q.quiltEdits.assignFabric(S(), [idOf('b5', 'p1')], 'cream')), { applied: true });
    assert.deepEqual(piecesOfPart('p1').map((p) => p.fabricId), fx.many(12, () => 'cream'));
    assert.deepEqual(countsByFabric(), { Navy: 48, Cream: 60 });
    assert.ok(areBlocksWhole(12));
  });

  storeTest('blocks: a fabric for a whole block changes every block', () => {
    openNinePatch3x4();
    assert.deepEqual(apply(Q.quiltEdits.assignFabric(S(), idsIn('b5'), 'navy')), { applied: true });
    assert.deepEqual(S().pieces.map((p) => p.fabricId), fx.many(108, () => 'navy'));
    assert.deepEqual(countsByFabric(), { Navy: 108 });
  });

  storeTest('editor: fabric and print edits accept explicit Set selections', () => {
    openNinePatch3x4();
    const ids = new Set([idOf('b5', 'p1')]);
    assert.equal(Q.editor.applyFabric('cream', new Set()), false);
    assert.equal(Q.editor.setFill({ zoom: 2 }, new Set()), false);
    assert.ok(Q.editor.applyFabric('cream', ids));
    assert.ok(Q.editor.setFill({ zoom: 2 }, ids));
    assert.ok(piecesOfPart('p1').every(p => p.fabricId === 'cream' && p.fill.zoom === 2));
    assert.equal(S().pieces.filter(p => p.fill?.zoom === 2).length, 12);
  });

  storeTest('blocks: print placement follows the part', () => {
    openNinePatch3x4();
    const turned = { zoom: 2, rotation: 15 };
    assert.deepEqual(apply(Q.quiltEdits.setFill(S(), [idOf('b5', 'p1')], turned)), { applied: true });
    const placedSo = S().pieces.filter((p) => p.fill && p.fill.zoom === 2 && p.fill.rotation === 15);
    assert.deepEqual(placedSo.map((p) => p.id), piecesOfPart('p1').map((p) => p.id));
    assert.equal(placedSo.length, 12);
    const preview = fx.applied(S(), Q.quiltEdits.setFill(S(), [idOf('b7', 'p2')], { offsetX: 1 })).pieces;
    assert.equal(preview.filter((p) => p.fill && p.fill.offsetX === 1).length, 12, 'the side panel\'s preview follows too');
  });

  storeTest('blocks: fabric follows while the layout is locked', () => {
    openNinePatch3x4();
    Q.store.setLocked(true);
    assert.deepEqual(apply(Q.quiltEdits.assignFabric(S(), [idOf('b5', 'p1')], 'cream')), { applied: true });
    assert.deepEqual(piecesOfPart('p1').map((p) => p.fabricId), fx.many(12, () => 'cream'));
    assert.deepEqual(apply(Q.quiltEdits.setFill(S(), [idOf('b2', 'p9')], { zoom: 3 })), { applied: true });
    assert.deepEqual(piecesOfPart('p9').map((p) => p.fill.zoom), fx.many(12, () => 3));
  });

  // guard: a piece no block is laid from is the only one a fabric chosen for it changes, beside linked blocks too.
  storeTest("blocks: a plain piece's fabric changes it alone", () => {
    openNinePatch3x4();
    assert.deepEqual(apply(Q.blocks.unlink(S(), idsIn('b1'))), { applied: true });
    const before = S().pieces.map((p) => p.fabricId);
    assert.deepEqual(apply(Q.quiltEdits.assignFabric(S(), ['n1'], 'cream')), { applied: true });
    assert.deepEqual(S().pieces.map((p) => p.fabricId), ['cream', ...before.slice(1)]);
  });

  // guard: the sets Sew first finds are kept while every piece is the same object, so the follow must never edit a piece
  // in place.
  storeTest('blocks: sew first follows a fabric chosen for one part', () => {
    const pinwheel = fx.state({ ...fx.pinwheelBlock(), quilt: { sewing: { triangles: 'sew' } } });
    Q.store.importProjectFile(JSON.stringify(fx.projectFile(pinwheel)));
    assert.deepEqual(repeatAll(3, 3), { applied: true }, 'the pinwheel repeated 3 across and 3 down');
    assert.deepEqual([S().pieces.length, S().quilt.width, S().quilt.height], [72, 18, 18]);
    const sewnSets = (state) => Q.cutPlan.sewnSets(state, Q.cutPlan.settings(state.quilt));
    const before = sewnSets(S());
    assert.deepEqual(apply(Q.quiltEdits.assignFabric(S(), [idOf('b5', 'p1')], 'cream')), { applied: true });
    const after = sewnSets(S());
    assert.ok(JSON.stringify(after) !== JSON.stringify(before), 'the sets change with the fabric');
    assert.deepEqual(after, sewnSets({ ...S(), pieces: S().pieces.map((p) => ({ ...p })) }));
  });

  test.timed('blocks: a fabric for one of 57,600 linked pieces changes it in every block', () => {
    const linked = fx.linkedGrid57600(), state = { ...linked, fabrics: [...linked.fabrics, f1] };
    const result = untouched(state, () => test.measure('assignFabric', () => Q.quiltEdits.assignFabric(state, ['pc_1_p1'], 'f1')));
    assert.deepEqual(fx.applied(state, result).pieces.filter((p) => p.fabricId === 'f1').map((p) => p.id), fx.many(6400, (k) => 'pc_' + (k + 1) + '_p1'));
  });

  // Linked blocks: duplicate, paste and removing a shape (D3a-7)
  // newest(count) the last count pieces of the store's quilt; clipboardOf(ids) those pieces as the editor's copySelected
  // keeps them; theMiddle a paste with nothing selected, the view on the 27″ × 36″ quilt's middle; areLinkedBlocksIntact(count)
  // true when the store holds count placed blocks, each intact, whatever plain pieces it holds beside them.
  const newest = (count) => S().pieces.slice(-count);
  const clipboardOf = (ids) => Q.quiltEdits.clipboardOf(S(), ids);
  const theMiddle = { afterIds: [], centre: [13.5, 18] };
  const linkedCount = () => S().pieces.filter((p) => 'block' in p).length;
  const partIds = (count) => fx.many(count, (i) => 'p' + (i + 1));
  function areLinkedBlocksIntact(count) {
    const placed = Q.blocks.placedBlocks(S());
    return placed.size === count && [...placed.values()].every((b) => Q.blocks.isIntact(b.definition, b.pieces));
  }

  // a whole block duplicated or pasted becomes a 1 × 1 grid of its definition,
  // still linked, so its placed id is that grid's first cell.
  const gridsOf = () => S().layout.centre.grids;
  const placedIdsOf = (pieces) => pieces.map((p) => p.block.placed);

  storeTest('blocks: duplicating a whole block makes a new linked block', () => {
    openNinePatch3x4();
    assert.deepEqual(apply(Q.quiltEdits.duplicate(S(), idsIn('b1'), Q.store.uid)), { applied: true });
    assert.deepEqual([S().pieces.length, linkedCount()], [117, 117]);
    const made = gridsOf()[1];
    assert.deepEqual([gridsOf().length, made.across, made.down, made.block], [2, 1, 1, S().blocks[0].id], 'a 1 × 1 grid of the same definition');
    assert.deepEqual(newest(9).map((p) => [p.block.placed, p.block.part]), partIds(9).map((part) => [made.id + ':0', part]));
    assert.ok(areBlocksWhole(13), 'b1 to b12 and the copy, each intact');
  });

  storeTest('blocks: duplicating part of a block gives plain pieces', () => {
    openNinePatch3x4();
    assert.deepEqual(apply(Q.quiltEdits.duplicate(S(), ['n1', 'n2'], Q.store.uid)), { applied: true });
    assert.deepEqual([S().pieces.length, linkedCount()], [110, 108]);
    assert.ok(newest(2).every((p) => !('block' in p)), 'the copies are plain');
    assert.ok(areLinkedBlocksIntact(12));
  });

  storeTest('blocks: pasting whole blocks into the same quilt links them', () => {
    openNinePatch3x4();
    const clipboard = clipboardOf([...idsIn('b1'), ...idsIn('b2')]);
    assert.deepEqual(apply(Q.quiltEdits.paste(S(), clipboard, theMiddle, Q.store.uid)), { applied: true });
    assert.deepEqual([S().pieces.length, linkedCount()], [126, 126]);
    const [, first, second] = gridsOf().map((grid) => grid.id + ':0');
    assert.deepEqual(placedIdsOf(newest(18)), [...fx.many(9, () => first), ...fx.many(9, () => second)], 'each whole block its own placed id');
    assert.ok(areBlocksWhole(14));
    assert.deepEqual(apply(Q.quiltEdits.paste(S(), clipboard, theMiddle, Q.store.uid)), { applied: true });
    const [third, fourth] = gridsOf().slice(3).map((grid) => grid.id + ':0');
    assert.deepEqual(placedIdsOf(newest(18)), [...fx.many(9, () => third), ...fx.many(9, () => fourth)], 'a second paste counts on');
  });

  storeTest('blocks: pasting whole blocks into another quilt brings their missing definition', () => {
    openNinePatch3x4();
    const clipboard = clipboardOf(idsIn('b1'));
    openNine();
    assert.deepEqual(apply(Q.quiltEdits.paste(S(), clipboard, theMiddle, Q.store.uid)), { applied: true });
    assert.deepEqual([S().pieces.length, linkedCount(), S().blocks.length, gridsOf().length], [18, 9, 1, 1]);
  });

  storeTest('paste: refuse a missing source record even if the destination has its id', () => {
    openNinePatch3x4();
    const copy = clipboardOf(idsIn('b1'));
    openNine();
    const before = Q.store.exportProjectFile();
    for (const [key, word] of [['shapes', 'shape sq3'], ['fabrics', 'fabric navy'], ['blocks', 'block']]) {
      const incomplete = { ...copy, [key]: [] };
      const plan = Q.quiltEdits.paste(S(), incomplete, theMiddle, Q.store.uid);
      assert.ok(!plan.ok && plan.message.includes(word), plan.message);
      assert.equal(apply(plan).reason, 'refused');
      assert.equal(Q.store.exportProjectFile(), before);
      assert.equal(Q.store.canUndo(), false);
    }
  });

  storeTest('paste: the linked block brings its print and square past colliding ids in one undo step', () => {
    const source = fx.projectFile(fx.nine());
    const print = { id: 'navy', name: 'Navy', kind: 'image', imgW: 1, imgH: 1, widthIn: 6, directional: true,
      boughtAs: 'fatQuarter', dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=' };
    source.fabrics[0] = print;
    Q.store.importProjectFile(JSON.stringify(source));
    repeatAll(3, 4);
    const copy = clipboardOf(idsIn('b1'));
    const destination = fx.projectFile(fx.nine());
    destination.shapes[0].params.size = 2;
    Q.store.importProjectFile(JSON.stringify(destination));
    const before = Q.store.exportProjectFile();
    const plan = Q.quiltEdits.paste(S(), copy, { corner: [36, 0] }, Q.store.uid);
    assert.equal(Q.store.exportProjectFile(), before, 'preview leaves the destination intact');
    assert.deepEqual(apply(plan), { applied: true });
    const pasted = newest(9), { shapeId, fabricId } = pasted[0];
    assert.ok(shapeId !== 'sq3' && fabricId !== 'navy');
    assert.deepEqual(Q.store.fabricById(fabricId), { ...print, id: fabricId });
    assert.deepEqual([Q.store.shapeById('sq3').params.size, Q.store.shapeById(shapeId).params.size, S().quilt.width], [2, 3, 45]);
    assert.deepEqual(pasted.map((p) => p.fabricId), fx.many(9, (i) => i % 2 ? 'cream' : fabricId));
    assert.ok(areLinkedBlocksIntact(1));
    const after = Q.store.exportProjectFile();
    Q.store.undo();
    assert.equal(Q.store.exportProjectFile(), before);
    Q.store.redo();
    assert.equal(Q.store.exportProjectFile(), after);
    Q.store.importProjectFile(after);
    assert.ok(areLinkedBlocksIntact(1));
    assert.deepEqual(Q.store.fabricById(fabricId), { ...print, id: fabricId });
    const next = Q.quiltEdits.paste(S(), copy, { corner: [36, 9] }, Q.store.uid);
    assert.deepEqual([next.shapes, next.fabrics, next.tree.blocks.length], [[], [], 1], 'second paste reuses the imported records');
  });

  storeTest('paste: two identical swatches remain separate stocks, reserving an exact id match first', () => {
    const file = fx.projectFile(fx.nine());
    file.fabrics[0] = { ...file.fabrics[1], id: 'navy' };
    Q.store.importProjectFile(JSON.stringify(file));
    const copy = clipboardOf(['n1', 'n2']);
    // A detached clipboard can spell out the default unit on the exact match.
    copy.fabrics.find(f => f.id === 'cream').boughtAs = 'yard';
    openNine();
    const change = Q.quiltEdits.paste(S(), copy, theMiddle, Q.store.uid);
    assert.deepEqual(apply(change), { applied: true });
    const [first, second] = newest(2);
    assert.equal(second.fabricId, 'cream');
    assert.ok(!['navy', 'cream'].includes(first.fabricId));
    assert.deepEqual(Q.store.fabricById(first.fabricId), { ...Q.store.fabricById('cream'), id: first.fabricId });
  });

  storeTest('blocks: a changed definition keeps its own copies and the clipboard keeps the original', () => {
    openNinePatch3x4();
    const clipboard = clipboardOf(idsIn('b1')), [definition] = S().blocks;
    const moved = { ...definition, parts: definition.parts.map((part) => (part.id === 'p1' ? { ...part, x: part.x + 1 } : part)) };
    const edited = fx.applied(S(), Q.quiltEdits.changeWith(S(), { tree: { blocks: [moved], layout: S().layout, order: S().order } }));
    const change = Q.quiltEdits.paste(edited, clipboard, theMiddle, Q.store.uid), after = fx.applied(edited, change);
    assert.deepEqual([change.added.length, after.pieces.length, after.layout.centre.grids.length], [9, 117, 2]);
    assert.equal(after.blocks[0], moved);
    assert.ok(after.blocks[1].id !== moved.id);
    assert.deepEqual(after.blocks[1].parts, definition.parts);
    assert.ok(Q.blocks.isIntact(after.blocks[1], after.pieces.slice(108)));
    // Against the definition as the quilt holds it, the same copies are a whole block.
    const linked = fx.applied(S(), Q.quiltEdits.paste(S(), clipboard, theMiddle, Q.store.uid));
    assert.ok(linked.pieces.slice(108).every((p) => p.block && p.block.placed === linked.layout.centre.grids[1].id + ':0'));
  });

  storeTest('paste: linked blocks survive New and changes to their original definition', () => {
    openNinePatch3x4();
    const clipboard = clipboardOf(idsIn('b1'));
    Q.store.newProject(true);
    assert.deepEqual(apply(Q.quiltEdits.paste(S(), clipboard, theMiddle, Q.store.uid)), { applied: true }, 'in a New quilt keeping the library');
    assert.deepEqual([S().pieces.length, linkedCount(), S().blocks.length, gridsOf().length], [9, 9, 1, 1]);
    openNinePatch3x4();
    const copied = clipboardOf(idsIn('b1'));
    assert.deepEqual(apply(Q.quiltEdits.moveBy(S(), [idsIn('b5')[4]], 0.5, 0)), { applied: true }, "the definition's p5 moves in every block");
    assert.deepEqual(apply(Q.quiltEdits.paste(S(), copied, theMiddle, Q.store.uid)), { applied: true });
    assert.deepEqual([S().pieces.length, linkedCount(), gridsOf().length, S().layout.centre.pieces.length], [117, 117, 2, 0]);
  });

  storeTest('paste: of whole blocks makes one 1 × 1 grid each, linked: a fabric chosen for a pasted part changes every copy', () => {
    openNinePatch3x4();
    assert.deepEqual(apply(Q.quiltEdits.paste(S(), clipboardOf([...idsIn('b3'), ...idsIn('b4')]), theMiddle, Q.store.uid)), { applied: true });
    const made = gridsOf().slice(1);
    assert.deepEqual(made.map((grid) => [grid.across, grid.down, grid.block, grid.cells.length]), fx.many(2, () => [1, 1, S().blocks[0].id, 1]));
    const pastedP1 = newest(9).find((p) => p.block.part === 'p1');
    assert.deepEqual(apply(Q.quiltEdits.assignFabric(S(), [pastedP1.id], 'cream')), { applied: true });
    assert.deepEqual(piecesOfPart('p1').map((p) => p.fabricId), fx.many(14, () => 'cream'), 'all 14 copies');
  });

  storeTest('blocks: removing a shape removes its parts', () => {
    const nine = fx.nine(), hst3 = fx.shape('hst', { size: 3 }, 'hst3');
    const withTriangle = { ...nine, shapes: [...nine.shapes, hst3], pieces: nine.pieces.map((p) => (p.id === 'n5' ? { ...p, shapeId: 'hst3' } : p)) };
    Q.store.importProjectFile(JSON.stringify(fx.projectFile(withTriangle)));
    assert.deepEqual(repeatAll(2, 1), { applied: true }, 'eight squares and a triangle at p5, repeated 2 across and 1 down');
    assert.equal(S().pieces.length, 18);
    assert.deepEqual(apply(Q.quiltEdits.removeShape(S(), 'hst3')), { applied: true });
    assert.deepEqual([S().pieces.length, linkedCount(), S().shapes.some((s) => s.id === 'hst3')], [16, 16, false]);
    assert.equal(S().blocks.length, 1);
    assert.deepEqual(S().blocks[0].parts.map((part) => part.id), partIds(9).filter((id) => id !== 'p5'));
    assert.ok(areBlocksWhole(2));
    assert.deepEqual(apply(Q.quiltEdits.removeShape(S(), 'sq3')), { applied: true }, 'a definition left with no part');
    assert.deepEqual([S().pieces.length, S().blocks.length, S().layout.centre.grids.length], [0, 0, 0]);
  });

  // Linked blocks (D3a fix wave)
  // The fabric and print placement of each piece linked as this part, in drawing order.
  const fabricsOfPart = (part) => piecesOfPart(part).map((p) => p.fabricId);
  const fillsOfPart = (part) => piecesOfPart(part).map((p) => p.fill);

  // Detached pieces keep their own print and fabric when linked copies change.
  storeTest('blocks: an unlinked cell keeps its own fabric and print placement while fabric and fill edits reach every linked copy', () => {
    Q.store.importProjectFile(fx.linkedFile((data) => {
      const grid = data.layout.centre.grids[0];
      grid.cells[2] = { kind: 'empty' };
      for (const part of data.blocks[0].parts) {
        data.layout.centre.pieces.push({
          ...part,
          id: `pc_3_${part.id}`,
          x: part.x + 18,
          fabricId: part.id === 'p1' ? 'fab_cream' : part.fabricId,
          fill: part.id === 'p1' ? { rotation: 30 } : {},
        });
      }
    }));
    const freed = () => S().pieces.find((p) => p.id === 'pc_3_p1');
    assert.deepEqual([fabricsOfPart('p1'), 'block' in freed(), freed().fabricId],
      [fx.many(11, () => 'fab_navy'), false, 'fab_cream'], 'opened with cell 3 as loose pieces, its p1 cream');
    assert.deepEqual(apply(Q.quiltEdits.assignFabric(S(), ['pc_7_p1'], 'fab_cream')), { applied: true });
    assert.deepEqual(fabricsOfPart('p1'), fx.many(11, () => 'fab_cream'));
    assert.deepEqual(apply(Q.quiltEdits.setFill(S(), ['pc_5_p1'], { zoom: 2 })), { applied: true });
    assert.deepEqual([fillsOfPart('p1'), freed().fill], [fx.many(11, () => ({ zoom: 2 })), { rotation: 30 }], 'the loose piece keeps its print placement');
  });

  // guard: the paste path never gives a grid an id the quilt holds. a pasted block's placed id
  // is its new grid's, so the id that must not repeat is the grid's. The ids made here first name the grid the quilt
  // holds, then the one the first paste took.
  storeTest('blocks: two whole pastes into a quilt are two new linked blocks, each with a grid id of its own', () => {
    openNinePatch3x4();
    const held = gridsOf()[0].id, gridIds = [held, 'grd_a', held, 'grd_a', 'grd_b'];
    const uidOf = (prefix) => (prefix === 'grd' ? gridIds.shift() : Q.store.uid(prefix));
    const clipboard = clipboardOf(idsIn('b1'));
    assert.deepEqual(apply(Q.quiltEdits.paste(S(), clipboard, theMiddle, uidOf)), { applied: true });
    assert.deepEqual(apply(Q.quiltEdits.paste(S(), clipboard, theMiddle, uidOf)), { applied: true });
    const [first, second] = [newest(18).slice(0, 9), newest(9)].map((pieces) => [...new Set(placedIdsOf(pieces))]);
    assert.deepEqual([first, second, gridsOf().map((grid) => grid.id)], [['grd_a:0'], ['grd_b:0'], [held, 'grd_a', 'grd_b']]);
    assert.ok(areBlocksWhole(14), 'b1 to b12 and the two pastes, each intact');
  });

  // Linked blocks: edits that follow (D3b-2)
  // Each piece as JSON, by id, to tell which pieces a change touched.
  const piecesById = () => Object.fromEntries(S().pieces.map((p) => [p.id, JSON.stringify(p)]));

  storeTest("follow: a whole block's new Angle is refused, and its deletion takes that block only", () => {
    openNinePatch3x4();
    const b4 = idsIn('b4'), before = piecesById();
    const turn = Q.quiltEdits.setRotation(S(), b4, 30);
    assert.deepEqual(apply(turn), refusedWith(RESHAPED));
    const deletion = Q.quiltEdits.removePieces(S(), b4);
    assert.deepEqual(apply(deletion), { applied: true });
    const after = piecesById();
    assert.equal(S().pieces.length, 99);
    assert.ok(Object.keys(after).every((id) => after[id] === before[id]) && b4.every((id) => !(id in after)), 'b4 alone is gone, the other 11 untouched');
    assert.ok(areBlocksWhole(11));
  });

  storeTest('follow: a fabric for one part is not refused', () => {
    openNinePatch3x4();
    const places = S().pieces.map((p) => [p.x, p.y, p.rotation]);
    const fabric = Q.quiltEdits.assignFabric(S(), [idOf('b5', 'p1')], 'cream');
    assert.deepEqual(apply(fabric), { applied: true });
    assert.deepEqual(piecesOfPart('p1').map((p) => p.fabricId), fx.many(12, () => 'cream'));
    assert.deepEqual(S().pieces.map((p) => [p.x, p.y, p.rotation]), places, 'no piece moved');
  });

  // Guard: a followed edit is one undo step, and undo gives back the definition and every piece as they were.
  storeTest('follow: undo takes a followed edit back, the definition and every block', () => {
    openNinePatch3x4();
    const definitions = JSON.parse(JSON.stringify(S().blocks)), pieces = JSON.stringify(S().pieces);
    assert.deepEqual(apply(Q.quiltEdits.rotate(S(), [idOf('b5', 'p5')], 45)), { applied: true });
    assert.deepEqual(piecesOfPart('p5').map((p) => p.rotation), fx.many(12, () => 45), 'the edit was followed in every block');
    assert.equal(S().blocks[0].parts[4].rotation, 45);
    assert.deepEqual(Q.store.undo(), { applied: true });
    assert.deepEqual(S().blocks, definitions, 'the definition as before the edit');
    assert.equal(JSON.stringify(S().pieces), pieces, 'every piece as before the edit');
    assert.ok(areBlocksWhole(12));
  });

  // Linked blocks: a whole block's Angle or Size (D3b-2 fix round 1)
  // The store holding fx.pinwheelBlock() repeated 2 across and 2 down: b1 is w1…w8, its triangles at 0°, 90°, 180° and
  // 270°, so some of each block's pieces already sit at any quarter turn typed.
  function openPinwheel2x2() {
    Q.store.importProjectFile(JSON.stringify(fx.projectFile(fx.state(fx.pinwheelBlock()))));
    assert.deepEqual(repeatAll(2, 2), { applied: true }, 'the pinwheel repeated 2 across and 2 down');
    assert.equal(S().pieces.length, 32);
  }

  storeTest("follow: a whole block given an Angle some of its pieces already have is refused, not followed", () => {
    openPinwheel2x2();
    const before = JSON.stringify(S().pieces);
    assert.deepEqual(apply(Q.quiltEdits.setRotation(S(), idsIn('b2'), 90)), refusedWith(RESHAPED));
    assert.equal(JSON.stringify(S().pieces), before, 'every piece where it was');
  });

  storeTest("follow: two whole blocks given the same Angle get D3a's message", () => {
    openPinwheel2x2();
    const before = JSON.stringify(S().pieces);
    assert.deepEqual(apply(Q.quiltEdits.setRotation(S(), [...idsIn('b1'), ...idsIn('b2')], 90)), refusedWith(RESHAPED));
    assert.equal(JSON.stringify(S().pieces), before, 'every piece where it was');
  });

  storeTest('follow: a whole block given a Size one of its parts already has is refused, not followed', () => {
    openPinwheel2x2();
    assert.deepEqual(apply(Q.quiltEdits.setScale(S(), [idOf('b1', 'p1')], 0.5)), { applied: true }, 'one part made half size in every block');
    assert.deepEqual(piecesOfPart('p1').map((p) => p.scale), [0.5, 0.5, 0.5, 0.5]);
    const before = JSON.stringify(S().pieces);
    assert.deepEqual(apply(Q.quiltEdits.setScale(S(), idsIn('b2'), 0.5)), refusedWith(RESHAPED));
    assert.equal(JSON.stringify(S().pieces), before, 'every piece where it was');
  });

  // ---------------------------------------------------------------- whole grids, Remove fabric, containers (task 1.7)
  // SQ3 is a 3″ square; BLOCK_3 a 3″ block of one Navy square. sashedTwo(): BLOCK_3 laid twice across from (left, top)
  // with a 1″ Cream sashing strip s1 between the copies c1 and c2, in a 36″ centre holding `pieces` loose, drawn first.
  const SQ3 = fx.shape('square', { size: 3 }, 'sq3');
  const partAt = (id, fabricId, x = 1.5, y = 1.5) => ({ id, shapeId: 'sq3', x, y, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId });
  const BLOCK_3 = { id: 'blk_3', name: 'Square', width: 3, height: 3, parts: [partAt('p1', 'navy')] };
  const copyCell = (id, rotation = 0) => ({ kind: 'linked', block: 'blk_3', copy: { rotation, flipX: 1, flipY: 1 }, ids: { p1: id } });
  const treeOf = (blocks, pieces, grids, order) => ({ blocks, layout: { centre: { width: 36, height: 36, pieces, grids }, borders: [] }, order });
  function sashedTwo({ left = 0, top = 0, pieces = [] } = {}) {
    const grid = { id: 'grd_s', left, top, block: 'blk_3', arrangement: 'straight', across: 2, down: 1, cells: [copyCell('c1'), copyCell('c2')],
      plainFabric: null, triangles: null, sashing: { width: 1, fabric: 'cream', cornerstones: false, cornerFabric: null, own: { 'u:r0:c0': { id: 's1' } } } };
    return fx.fromTree(treeOf([BLOCK_3], pieces, [grid], [...pieces.map((p) => p.id), 'c1', 's1', 'c2']), { shapes: [SQ3] });
  }
  // A 6″ Nine Patch repeated across × down by Repeat, straight or (setting 'onPoint') on point with Teal setting triangles.
  function repeatedNine(across, down, setting = 'straight') {
    const nine = fx.design(fx.ninePatch(6));
    return fx.applied(nine, Q.blocks.repeat(nine, nine.pieces.map((p) => p.id), { name: '', across, down, setting, triangleFabricId: 'teal' }, uid));
  }
  const idsOf = (pieces) => pieces.map((p) => p.id);
  const cellIds = (state, cell) => idsOf(state.pieces.filter((p) => p.origin.kind === 'part' && p.origin.cell === cell));
  const gridsIn = (tree) => tree.layout.centre.grids;

  test('paste: keep the full linked frame inside borders while partial selections use their patch bounds', () => {
    const block = repeatedNine(1, 1);
    const source = fx.applied(block, Q.quiltEdits.removePieces(block, block.pieces.filter((p) => p.x < 2 || p.y < 2).map((p) => p.id)));
    const target = withBorder(quiltOf(6, 6), 1);
    const paste = (ids) => {
      const clipboard = Q.quiltEdits.clipboardOf(source, ids);
      const change = untouched(clipboard, () => Q.quiltEdits.paste(target, clipboard, { corner: [6, 7] }, uid));
      assert.ok(change.ok, change.message);
      return fx.applied(target, change);
    };
    const whole = paste(source.order), [grid] = gridsIn(whole);
    assert.deepEqual([grid.left, grid.top, whole.quilt.width, whole.quilt.height], [6, 7, 14, 15]);
    const linked = whole.pieces.filter((p) => p.block);
    assert.deepEqual(linked.map(spot), source.pieces.map((p) => [7 + p.x, 8 + p.y]));
    const part = paste([source.order[0]]);
    assert.deepEqual([gridsIn(part).length, part.quilt.width, part.quilt.height], [0, 10, 11]);
    assert.deepEqual(spot(part.layout.centre.pieces[1]), [7, 8]);
  });

  // An on-point copy pasted with its box at the quilt's top left: its grid's place is worked out from the block's centre,
  // a hair below 0 by rounding, and is stored as 0. A -0 would print as 0 but fail a deepEqual of the tree.
  test('grids: a whole on-point block pasted at the top left stores its grid at 0, never -0', () => {
    const laid = repeatedNine(1, 1, 'onPoint'), side = 6 * Math.SQRT2;
    const c = Q.quiltEdits.paste(laid, Q.quiltEdits.clipboardOf(laid, cellIds(laid, 0)), { at: [side / 2, side / 2] }, uid);
    const made = gridsIn(c.tree)[1];
    assert.deepEqual([Object.is(made.left, -0), Object.is(made.top, -0)], [false, false], 'left and top are -0');
    assert.deepEqual([made.arrangement, made.left, made.top], ['onPoint', 0, 0]);
  });

  test('precise keyboard steps survive repeated movement of grids and framed pieces', () => {
    const step = 1 / 64;
    for (const start of [sashedTwo(), withBorder(two(), 1.375)]) {
      const grid = gridsIn(start).length > 0;
      const ids = grid ? idsOf(start.pieces) : [a.id];
      const x = state => grid ? gridsIn(state)[0].left : storedPiece(state, a.id).x;
      let state = start;
      for (const direction of [1, 1, 1, -1, -1, -1]) {
        const before = x(state);
        const edit = Q.quiltEdits.moveBy(state, ids, direction * step, 0, { exact: true });
        state = fx.applied(state, edit);
        assert.equal(x(state), before + direction * step);
      }
      assert.equal(x(state), x(start));
    }
  });

  test('grids: selecting the whole grid and moving it moves the grid, and the centre grows to take it in', () => {
    const state = sashedTwo(), all = idsOf(state.pieces);
    const c = untouched(state, () => Q.quiltEdits.moveBy(state, all, 31, 2)), [grid] = gridsIn(c.tree);
    assert.deepEqual([grid.left, grid.top, c.tree.layout.centre.width, c.tree.layout.centre.height], [31, 2, 38, 36]);
    assert.deepEqual(shown(c, state).map(spot), state.pieces.map((p) => [p.x + 31, p.y + 2]), 'every piece it lays moves with it');
    assert.deepEqual([c.tree.blocks === state.blocks, c.tree.order === state.order, grid.cells === gridsIn(state)[0].cells], [true, true, true]);
    const withLoose = sashedTwo({ pieces: [fx.at(SQ3, 20, 20, { id: 'loose', fill: {} })] });
    const both = Q.quiltEdits.moveTo(withLoose, idsOf(withLoose.pieces), 2, 1);
    assert.deepEqual([gridsIn(both.tree)[0].left, gridsIn(both.tree)[0].top, spot(storedPiece(both.tree, 'loose'))], [2, 1, [23.5, 22.5]], 'Position moves a loose piece with it');
  });

  // A grid moved to a hair below 0 rounds to -0, which a file writes as 0 but a deepEqual of the tree would tell apart.
  test('grids: moving the whole grid to a hair below 0 stores its place as 0, never -0', () => {
    const state = sashedTwo(), c = Q.quiltEdits.moveBy(state, idsOf(state.pieces), -0.00004, -0.00004), [grid] = gridsIn(c.tree);
    assert.deepEqual([Object.is(grid.left, -0), Object.is(grid.top, -0)], [false, false], 'left and top are -0');
    assert.deepEqual([grid.left, grid.top], [0, 0]);
  });

  test('grids: Unlink on the whole grid frees everything it lays: a former sashing strip and setting triangle then move', () => {
    const sashed = sashedTwo();
    assert.deepEqual(Q.quiltEdits.moveBy(sashed, ['s1'], 1, 0), { ok: false, message: SASHING_STAYS, pieceIds: ['s1'] }, 'refused while laid');
    const freed = fx.applied(sashed, untouched(sashed, () => Q.quiltEdits.unlinkPieces(sashed, idsOf(sashed.pieces), uid)));
    assert.deepEqual([gridsIn(freed).length, freed.blocks.length, freed.pieces.map((p) => p.origin.kind)], [0, 0, ['loose', 'loose', 'loose']]);
    const strip = freed.pieces.find((p) => p.id === 's1'), moved = Q.quiltEdits.moveBy(freed, ['s1'], 1, 0);
    assert.deepEqual(spot(storedPiece(moved.tree, 's1')), [strip.x + 1, strip.y]);
    const onPoint = repeatedNine(2, 2, 'onPoint'), triangle = onPoint.pieces.find((p) => p.origin.kind === 'triangle');
    assert.deepEqual(Q.quiltEdits.moveBy(onPoint, [triangle.id], 1, 0), { ok: false, message: BLOCKS_LAY, pieceIds: [triangle.id] }, 'refused while laid');
    const loose = fx.applied(onPoint, Q.quiltEdits.unlinkPieces(onPoint, idsOf(onPoint.pieces), uid));
    assert.deepEqual([gridsIn(loose).length, Q.quiltEdits.moveBy(loose, [triangle.id], 1, 0).ok], [0, true]);
    // A whole block alone is freed into its cell, as Unlink frees blocks.
    const one = fx.applied(sashed, Q.quiltEdits.unlinkPieces(sashed, ['c1'], uid));
    assert.deepEqual(one.pieces.map((p) => p.origin.kind), ['cell', 'strip', 'part']);
  });

  test('grids: Ctrl+A then Delete empties the quilt: no loose piece, no grid, order empty', () => {
    for (const state of [sashedTwo({ pieces: [fx.at(SQ3, 20, 20, { id: 'loose', fill: {} })] }), repeatedNine(2, 2, 'onPoint')]) {
      const c = untouched(state, () => Q.quiltEdits.removePieces(state, idsOf(state.pieces)));
      assert.deepEqual([c.ok, c.tree.blocks, c.tree.layout.centre.pieces, gridsIn(c.tree), c.tree.order], [true, [], [], [], []]);
    }
  });

  test('grids: deleting one linked copy leaves every patch of its neighbour intact', () => {
    const state = repeatedNine(2, 1), first = cellIds(state, 0), second = cellIds(state, 1);
    const selected = new Set(first.slice().reverse());
    for (const ids of [first.concat(first[0]), selected]) {
      const change = untouched(state, () => Q.quiltEdits.removePieces(state, ids));
      const after = fx.applied(state, change);
      assert.deepEqual(after.order, second);
      assert.deepEqual(gridsIn(after)[0].cells, [{ kind: 'empty' }, gridsIn(state)[0].cells[1]]);
      assert.equal(after.blocks, state.blocks);
    }
    const given = new Set([first[0]]);
    const removal = Q.quiltEdits.piecesChange(state, [], new Set(first.slice(1)), given);
    assert.deepEqual(removal, { ok: false, message: RESHAPED });
    assert.deepEqual([...given], [first[0]], 'adding removed ids leaves the caller’s selection intact');
    assert.deepEqual([...selected], first.slice().reverse());
  });

  test('grids: a Set can move a whole grid with a part, then delete the grid with a whole copy', () => {
    const base = repeatedNine(2, 1), copy = cellIds(base, 0), neighbour = cellIds(base, 1);
    const extra = Q.quiltEdits.duplicate(base, copy, uid), state = fx.applied(base, extra);
    const ids = new Set([copy[4], ...extra.added]);
    const moved = fx.applied(state, Q.quiltEdits.moveBy(state, ids, 0.5, 0));
    assert.equal(gridsIn(moved)[1].left, gridsIn(state)[1].left + 0.5);
    assert.equal(moved.blocks[0].parts[4].x, state.blocks[0].parts[4].x + 0.5);
    const after = fx.applied(moved, Q.quiltEdits.removePieces(moved, new Set([...extra.added, ...copy])));
    assert.deepEqual(after.order, neighbour);
    assert.equal(gridsIn(after).length, 1);
  });

  test('grids: a press refuses moving by kind, from the selection alone, after the whole-grid rule', () => {
    const laid = repeatedNine(3, 3), sashed = sashedTwo({ pieces: [fx.at(SQ3, 20, 20, { id: 'loose', fill: {} })] });
    const refusal = (state, ids) => untouched(state, () => Q.quiltEdits.moveRefusal(state, ids));
    assert.equal(refusal(laid, cellIds(laid, 4)), BLOCKS_STAY, 'a whole block of a 3 × 3 grid');
    assert.equal(refusal(laid, [...cellIds(laid, 4), ...cellIds(laid, 5)]), BLOCKS_STAY, 'two whole blocks');
    assert.equal(refusal(laid, cellIds(laid, 4).slice(0, 2)), null, 'some pieces of a block move their parts');
    assert.equal(refusal(laid, idsOf(laid.pieces)), null, 'the whole grid moves');
    assert.equal(refusal(sashed, ['s1']), SASHING_STAYS);
    assert.equal(refusal(sashed, ['c1', 's1']), SASHING_STAYS_REACHED,
      'a block and a strip: the strip is named first, as on release, and the side panel offers no Change for the two');
    assert.equal(refusal(sashed, ['c1', 'loose']), null, 'a selection mixing movable and refused pieces');
    assert.equal(refusal(sashed, idsOf(sashed.pieces)), null);
  });

  // The milestone 2 review, M4: a whole grid moves by its place, so only the pieces outside it are edited as pieces; the
  // words still read the whole selection, which spans two nodes, so the side panel shows no Change for it.
  test('grids: a move or Delete of a whole grid with a laid piece of another is refused in words that find its Change in the Quilt panel', () => {
    const pastedOnce = (state, ids) => fx.applied(state, Q.quiltEdits.paste(state, Q.quiltEdits.clipboardOf(state, ids), { at: [30, 30] }, uid));
    const wholeOf = (state) => idsOf(state.pieces.filter((p) => p.origin.node === gridsIn(state)[1].id));
    const sashed = pastedOnce(sashedTwo(), ['c1']), withStrip = [...wholeOf(sashed), 's1'];
    assert.equal(gridsIn(sashed).length, 2);
    assert.deepEqual(untouched(sashed, () => Q.quiltEdits.moveBy(sashed, withStrip, 1, 0)), { ok: false, message: SASHING_STAYS_REACHED, pieceIds: ['s1'] });
    const laid = repeatedNine(2, 2, 'onPoint'), onPoint = pastedOnce(laid, cellIds(laid, 0));
    const [triangle, other] = idsOf(onPoint.pieces.filter((p) => p.origin.kind === 'triangle' && p.origin.node === gridsIn(onPoint)[0].id));
    const withTriangle = [...wholeOf(onPoint), triangle];
    assert.deepEqual(untouched(onPoint, () => Q.quiltEdits.moveBy(onPoint, withTriangle, 1, 0)), { ok: false, message: BLOCKS_LAY_REACHED, pieceIds: [triangle] });
    assert.deepEqual(untouched(onPoint, () => Q.quiltEdits.removePieces(onPoint, withTriangle)), { ok: false, message: BLOCKS_LAY_REACHED, pieceIds: [triangle] });
    const reversed = new Set([other, triangle, ...wholeOf(onPoint)]);
    for (const edit of ['moveBy', 'moveTo', 'removePieces']) {
      assert.deepEqual(untouched(onPoint, () => Q.quiltEdits[edit](onPoint, reversed, 1, 1)),
        { ok: false, message: BLOCKS_LAY_REACHED, pieceIds: [triangle, other] }, edit + ' keeps drawing order');
    }
  });

  // Design §9.3, task 2.3: the side panel offers the Change of the node that laid the selection, and none for a drawn
  // piece: a grid's sashing (Change sashing) or its blocks (Change blocks).
  test('grids: a sashing strip or cornerstone is changed with its grid\'s sashing; a part, a plain block and a setting triangle with its blocks', () => {
    const changeable = (state, ids) => untouched(state, () => Q.quiltEdits.changeableNode(state, ids));
    const sashed = sashedTwo();
    assert.deepEqual(changeable(sashed, ['s1']), { kind: 'sashing', node: 'grd_s' }, 'a strip');
    assert.deepEqual(changeable(sashed, ['c1']), { kind: 'blocks', node: 'grd_s' }, 'a part');
    assert.deepEqual(changeable(sashed, ['c1', 'c2']), { kind: 'blocks', node: 'grd_s' }, 'two blocks of one grid');
    const nine = fx.design(fx.ninePatch(6)), laid = fx.applied(nine, Q.blocks.repeat(nine, idsOf(nine.pieces), { name: '', across: 3, down: 3 }, uid));
    const cornered = fx.applied(laid, Q.borders.addSashing(laid, { cols: 3, rows: 3, width: 1, cornerstones: true, fabricId: null, cornerFabricId: null }, uid));
    const gridId = gridsIn(cornered)[0].id, cornerstone = cornered.pieces.find((p) => p.origin.kind === 'cornerstone');
    assert.deepEqual(changeable(cornered, [cornerstone.id]), { kind: 'sashing', node: gridId }, 'a cornerstone');
    const alternate = fx.applied(nine, Q.blocks.repeat(nine, idsOf(nine.pieces), { name: '', across: 3, down: 3, layout: 'alternate' }, uid));
    const plain = alternate.pieces.find((p) => p.origin.kind === 'plain');
    assert.deepEqual(changeable(alternate, [plain.id]), { kind: 'blocks', node: gridsIn(alternate)[0].id }, 'a plain block');
    const onPoint = repeatedNine(2, 2, 'onPoint'), triangles = idsOf(onPoint.pieces.filter((p) => p.origin.kind === 'triangle'));
    const onPointGrid = gridsIn(onPoint)[0].id;
    assert.deepEqual(changeable(onPoint, triangles.slice(0, 2)), { kind: 'blocks', node: onPointGrid }, 'setting triangles');
    assert.deepEqual(changeable(onPoint, idsOf(onPoint.pieces)), { kind: 'blocks', node: onPointGrid }, 'its blocks and triangles together');
  });

  test('grids: strips and cornerstones are one deletion group, separate from plain cells', () => {
    const nine = fx.design(fx.ninePatch(6));
    const laid = fx.applied(nine, Q.blocks.repeat(nine, idsOf(nine.pieces), { name: '', across: 3, down: 3, layout: 'alternate' }, uid));
    const state = fx.applied(laid, Q.borders.addSashing(laid, { width: 1, cornerstones: true, fabricId: null, cornerFabricId: null }, uid));
    const slots = idsOf(state.pieces.filter(p => ['strip', 'cornerstone'].includes(p.origin.kind)));
    const plain = idsOf(state.pieces.filter(p => p.origin.kind === 'plain'));
    const remove = ids => Q.quiltEdits.removePieces(state, new Set(ids));
    const incomplete = slots.slice(1);
    assert.ok(plain.length > 1 && slots.length > 4);
    assert.deepEqual(remove([...incomplete, ...plain]).pieceIds, incomplete, 'Show keeps drawing order for incomplete groups');
    assert.deepEqual(remove([...slots, plain[0]]).pieceIds, [plain[0]]);
    const result = fx.applied(state, remove(slots));
    assert.deepEqual(result.order, laid.order);
    assert.equal(gridsIn(result)[0].sashing, null);
  });

  test('grids: a drawn piece has no node to change: a loose piece, a cell piece of a pieced grid, a piece Unlink freed into its cell', () => {
    const changeable = (state, ids) => untouched(state, () => Q.quiltEdits.changeableNode(state, ids));
    const withLoose = sashedTwo({ pieces: [fx.at(SQ3, 20, 20, { id: 'loose', fill: {} })] });
    assert.equal(changeable(withLoose, ['loose']), null, 'a loose piece');
    const nine = fx.design(fx.nine()), pieced = fx.applied(nine, Q.borders.addSashing(nine, { cols: 3, rows: 3, width: 1, cornerstones: false, fabricId: null, cornerFabricId: null }, uid));
    assert.equal(gridsIn(pieced)[0].arrangement, 'pieced');
    const cellPiece = pieced.pieces.find((p) => p.origin.kind === 'cell'), strip = pieced.pieces.find((p) => p.origin.kind === 'strip');
    assert.equal(changeable(pieced, [cellPiece.id]), null, 'a cell piece of a pieced grid');
    assert.deepEqual(changeable(pieced, [strip.id]), { kind: 'sashing', node: gridsIn(pieced)[0].id }, 'its strip is changed with the sashing');
    const freed = nineAndFreed(), freedPiece = freed.pieces.find((p) => p.origin.kind === 'cell');
    assert.equal(changeable(freed, [freedPiece.id]), null, 'a piece freed into its cell');
    assert.equal(changeable(withLoose, []), null, 'nothing given');
  });

  test('grids: a selection touching two nodes, or a drawn piece beside a laid one, has none to change', () => {
    const changeable = (state, ids) => untouched(state, () => Q.quiltEdits.changeableNode(state, ids));
    const sashed = sashedTwo({ pieces: [fx.at(SQ3, 20, 20, { id: 'loose', fill: {} })] });
    assert.equal(changeable(sashed, ['s1', 'c1']), null, 'a sashing strip and a block of one grid');
    assert.equal(changeable(sashed, ['s1', 'loose']), null, 'a strip and a loose piece: the selection spans two nodes');
    assert.equal(changeable(sashed, idsOf(sashed.pieces)), null, 'everything');
    const one = repeatedNine(1, 1), pasted = fx.applied(one, Q.quiltEdits.paste(one, Q.quiltEdits.clipboardOf(one, idsOf(one.pieces)), { at: [20, 20] }, uid));
    const [first, second] = gridsIn(pasted).map((grid) => pasted.pieces.find((p) => p.origin.node === grid.id).id);
    assert.equal(gridsIn(pasted).length, 2);
    assert.equal(changeable(pasted, [first, second]), null, 'blocks of two grids');
  });

  test("grids: a drag on a 1 × 1 grid's block moves it", () => {
    const one = repeatedNine(1, 1), block = idsOf(one.pieces);
    assert.equal(Q.quiltEdits.moveRefusal(one, block), null);
    const c = Q.quiltEdits.moveBy(one, block, 5, 4), [grid] = gridsIn(c.tree);
    assert.deepEqual([grid.left, grid.top, c.tree.layout.centre.width, c.tree.layout.centre.height], [5, 4, 11, 10]);
    assert.deepEqual(shown(c, one).map(spot), one.pieces.map((p) => [p.x + 5, p.y + 4]));
  });

  // Remove fabric on grids Repeat lays (the task 1.6 review, M4): a 6″ Nine Patch repeated 3 across in the Alternate layout
  // with Teal plain blocks, and on point 2 × 2 with Teal setting triangles. No tool lays sashing or a border as a node
  // before tasks 1.8 and 1.9, so the Alternate grid is then given Teal sashing with Teal cornerstones and the quilt a Teal
  // border; a plain block, a strip, a setting triangle and a border strip each hold Teal of their own.
  const withOwnTeal = (own) => { const [first] = Object.keys(own); return { ...own, [first]: { ...own[first], fabricId: 'teal' } }; };
  function tealAlternate() {
    const nine = fx.design(fx.ninePatch(6));
    const laid = fx.applied(nine, Q.blocks.repeat(nine, idsOf(nine.pieces), { name: '', across: 3, down: 1, layout: 'alternate', plainFabricId: 'teal' }, uid));
    const [grid] = gridsIn(laid), plainAt = grid.cells.findIndex((cell) => cell.plain);
    const cells = grid.cells.map((cell, i) => (i === plainAt ? { plain: { ...cell.plain, fabricId: 'teal' } } : cell));
    const sashing = { width: 1, fabric: 'teal', cornerstones: true, cornerFabric: 'teal', own: { 'u:r0:c0': { id: 's1', fabricId: 'teal' }, 'u:r0:c1': { id: 's2' } } };
    const borders = [{ width: 2, fabric: 'teal', own: { left: { id: 'b1', fabricId: 'teal' }, right: { id: 'b2' } } }];
    const layout = { ...laid.layout, centre: { ...laid.layout.centre, grids: [{ ...grid, cells, sashing }] }, borders };
    return fx.fromTree({ blocks: laid.blocks, layout, order: laid.order.concat('s1', 's2') }, { shapes: Q.layout.libraryOf(laid.shapes), fabrics: laid.fabrics });
  }
  function tealOnPoint() {
    const laid = repeatedNine(2, 2, 'onPoint'), [grid] = gridsIn(laid);
    const triangles = { ...grid.triangles, own: withOwnTeal(grid.triangles.own) };
    return fx.fromTree({ ...laid, layout: { ...laid.layout, centre: { ...laid.layout.centre, grids: [{ ...grid, triangles }] } } },
      { shapes: Q.layout.libraryOf(laid.shapes), fabrics: laid.fabrics });
  }
  const viewedFabrics = (state, tree) => Q.layout.view(tree, Q.layout.libraryOf(state.shapes)).pieces.map((p) => p.fabricId);

  // Review Focus 5 of the borders cleanup: a selection holding a border strip is refused in the words it met at v0.7.2,
  // whichever kind the view gives the strip. With a sashing strip, the sashing strip comes first in drawing order, so
  // the words are the sashing's, pointing to the Quilt panel.
  test('a border strip moved with a sashing strip is refused in v0.7.2 words: the sashing first, the border alone', () => {
    const loose = fx.at(SQ3, 20, 20, { id: 'loose', fill: {} });
    const state = withBorder(sashedTwo({ pieces: [loose] }), 2), strip = state.pieces.find((p) => p.origin.node === 'border:0').id;
    const named = (ids) => ids.map((id) => (id === strip ? 'strip' : id));
    const moved = (ids) => { const c = Q.quiltEdits.moveBy(state, ids, 1, 0); return [c.ok, c.message, named(c.pieceIds)]; };
    assert.deepEqual([moved([strip, 's1']), moved(['s1', strip]), Q.quiltEdits.moveRefusal(state, [strip, 's1']), Q.quiltEdits.moveRefusal(state, [strip]),
      moved([strip]), moved([strip, 'loose'])], [
      [false, 'Sashing strips stay where the sashing lays them: to change them, click Change sashing in the Quilt panel', ['s1', 'strip']],
      [false, 'Sashing strips stay where the sashing lays them: to change them, click Change sashing in the Quilt panel', ['s1', 'strip']],
      'Sashing strips stay where the sashing lays them: to change them, click Change sashing in the Quilt panel',
      'Border strips stay where the border lays them: to change them, click Change border',
      [false, 'Border strips stay where the border lays them: to change them, click Change border', ['strip']],
      [false, 'Border strips stay where the border lays them: to change them, click Change border in the Quilt panel', ['strip']],
    ]);
  });

  test('fabric: Remove fabric nulls every place the tree names the fabric, and leaves every other node the same object', () => {
    const alternate = tealAlternate(), [grid] = gridsIn(alternate);
    assert.ok(alternate.pieces.filter((p) => p.origin.kind === 'plain').every((p) => p.fabricId === 'teal'), 'Repeat laid Teal plain blocks');
    const c = untouched(alternate, () => Q.quiltEdits.removeFabric(alternate, 'teal')), [after] = gridsIn(c.tree);
    assert.deepEqual([c.ok, c.layout, c.removedFabricIds], [true, false, ['teal']]);
    assert.deepEqual([after.plainFabric, after.cells.map((cell) => cell.plain || null).filter(Boolean)], [null, [{ id: grid.cells[1].plain.id, fabricId: null }]], 'plain blocks');
    assert.deepEqual(after.sashing, { width: 1, fabric: null, cornerstones: true, cornerFabric: null, own: { 'u:r0:c0': { id: 's1', fabricId: null }, 'u:r0:c1': { id: 's2' } } },
      'sashing and cornerstones; a strip without a fabric of its own keeps none');
    assert.deepEqual(c.tree.layout.borders, [{ width: 2, fabric: null, own: { left: { id: 'b1', fabricId: null }, right: { id: 'b2' } } }], 'the border');
    assert.deepEqual([c.tree.blocks === alternate.blocks, after.cells[0] === grid.cells[0], after.cells[2] === grid.cells[2]], [true, true, true], 'the copies stay');
    assert.ok(!viewedFabrics(alternate, c.tree).includes('teal'), 'no piece shows Teal');
    const onPoint = tealOnPoint(), [laid] = gridsIn(onPoint), keys = Object.keys(laid.triangles.own);
    assert.ok(onPoint.pieces.filter((p) => p.origin.kind === 'triangle').every((p) => p.fabricId === 'teal'), 'Repeat laid Teal setting triangles');
    const t = Q.quiltEdits.removeFabric(onPoint, 'teal'), { triangles } = gridsIn(t.tree)[0];
    assert.deepEqual([triangles.fabric, triangles.own[keys[0]], triangles.own[keys[1]] === laid.triangles.own[keys[1]]], [null, { id: laid.triangles.own[keys[0]].id, fabricId: null }, true], 'setting triangles');
    assert.ok(!viewedFabrics(onPoint, t.tree).includes('teal'), 'no setting triangle shows Teal');
    assert.ok(keepsTree(untouched(onPoint, () => Q.quiltEdits.removeFabric(onPoint, 'not-held')), onPoint), 'a fabric the tree does not name leaves it as it is');
  });

  test("fabric: Remove fabric takes the fabric off the definition's parts, a cell's own pieces and loose pieces, keeping the others", () => {
    const freed = nineAndFreed(), withLoose = Q.quiltEdits.addPiece(freed, 'sq3', { at: [30, 30] }, uid);
    const state = fx.applied(freed, Q.quiltEdits.assignFabric(fx.applied(freed, withLoose), withLoose.added, 'navy')), [grid] = gridsIn(state);
    const c = untouched(state, () => Q.quiltEdits.removeFabric(state, 'navy')), [after] = gridsIn(c.tree), [definition] = c.tree.blocks;
    assert.deepEqual(definition.parts.map((p) => p.fabricId), state.blocks[0].parts.map((p) => (p.fabricId === 'navy' ? null : p.fabricId)), 'parts');
    assert.deepEqual(after.cells[1].pieces.map((p) => p.fabricId), grid.cells[1].pieces.map((p) => (p.fabricId === 'navy' ? null : p.fabricId)), "the freed cell's pieces");
    const creamPart = state.blocks[0].parts.findIndex((p) => p.fabricId === 'cream');
    assert.equal(definition.parts[creamPart], state.blocks[0].parts[creamPart], 'a Cream part stays the same object');
    assert.deepEqual(c.tree.layout.centre.pieces.map((p) => p.fabricId), [null], 'the loose piece');
  });

  storeTest('fabric: Remove fabric is one edit that works while the layout is locked', () => {
    openNinePatch3x4();
    Q.store.setLocked(true);
    assert.deepEqual(apply(Q.quiltEdits.removeFabric(S(), 'cream')), { applied: true });
    assert.deepEqual([S().fabrics.some((f) => f.id === 'cream'), piecesOfPart('p2').map((p) => p.fabricId)], [false, fx.many(12, () => null)]);
    assert.deepEqual(Q.store.undo(), { applied: true }, 'one undo step, taken back while locked');
    assert.deepEqual([S().fabrics.some((f) => f.id === 'cream'), piecesOfPart('p2').map((p) => p.fabricId)], [true, fx.many(12, () => 'cream')]);
    assert.equal(Q.store.canUndo(), true, 'the Repeat before it is still there');
  });

  // Which container (design §9.1). NINE repeated 2 × 1, two 9″ blocks side by side, then the second block (cell 1)
  // unlinked: its cell holds loose pieces, the first cell a linked copy.
  function nineAndFreed() {
    const nine = fx.design(fx.nine()), laid = fx.applied(nine, Q.blocks.repeat(nine, idsOf(nine.pieces), { name: '', across: 2, down: 1 }, uid));
    return fx.applied(laid, Q.blocks.unlink(laid, cellIds(laid, 1)));
  }
  const originOf = (c, state, id) => { const { node, kind, cell } = shown(c, state).find((p) => p.id === id).origin; return [node, kind, cell]; };

  test('containers: a new, pasted or dropped piece whose box lies inside a cell of loose pieces joins that cell; otherwise the centre; a piece moved by hand stays in its container', () => {
    const state = nineAndFreed(), gridId = gridsIn(state)[0].id, inCell = (id) => [gridId, 'cell', 1];
    const dropped = untouched(state, () => Q.quiltEdits.addPiece(state, 'sq3', { at: [13.5, 4.5] }, uid)), [newId] = dropped.added;
    assert.deepEqual(originOf(dropped, state, newId), inCell(newId), 'dropped in the freed cell');
    const stored = gridsIn(dropped.tree)[0].cells[1].pieces.find((p) => p.id === newId);
    assert.deepEqual([spot(stored), dropped.tree.layout.centre.pieces.length, dropped.tree.order.slice(-1)], [[4.5, 4.5], 0, [newId]], "in the cell's frame, drawn on top");
    for (const [at, where] of [[[4.5, 4.5], 'on the linked copy'], [[9, 4.5], 'across the two cells'], [[30, 30], 'outside the grid']]) {
      const c = Q.quiltEdits.addPiece(state, 'sq3', { at }, uid);
      assert.deepEqual(originOf(c, state, c.added[0]).slice(0, 2), ['centre', 'loose'], where);
    }
    const clipboard = [fx.at(SQ3, 0, 0, { fabricId: 'navy' })];
    const pasted = Q.quiltEdits.paste(state, clipboard, { at: [16.5, 7.5] }, uid);
    assert.deepEqual(originOf(pasted, state, pasted.added[0]), inCell(), 'pasted');
    const cellPiece = state.pieces.find((p) => p.origin.kind === 'cell' && p.x === 10.5 && p.y === 1.5);
    const twin = Q.quiltEdits.duplicate(state, [cellPiece.id], uid);
    assert.deepEqual(originOf(twin, state, twin.added[0]), inCell(), 'duplicated beside it, inside the cell');
    const moved = Q.quiltEdits.moveBy(state, [cellPiece.id], 20, 0);
    assert.deepEqual(originOf(moved, state, cellPiece.id), inCell(), 'moved by hand past the cell, it stays in it');
  });

  // The task 1.6 review, I3: pieces Unlink frees stay in their grid's cell, which Repeat does not take; it says so rather
  // than lay a block of the loose pieces alone.
  test('repeat: a selection holding pieces freed by Unlink is refused, with or without loose pieces', () => {
    const freed = nineAndFreed(), withLoose = fx.applied(freed, Q.quiltEdits.addPiece(freed, 'sq3', { at: [30, 30] }, uid));
    const cellPieces = idsOf(withLoose.pieces.filter((p) => p.origin.kind === 'cell')), [loose] = withLoose.layout.centre.pieces;
    const refused = { ok: false, message: 'Pieces freed by Unlink stay in their grid: to repeat them, click Change blocks in the Quilt panel, then Unlink' };
    const repeat = (ids) => untouched(withLoose, () => Q.blocks.repeat(withLoose, ids, { name: '', across: 2, down: 1 }, uid));
    assert.deepEqual(repeat([...cellPieces, loose.id]), refused, 'freed pieces and a loose one');
    assert.deepEqual(repeat(cellPieces), refused, 'freed pieces alone');
    assert.equal(repeat([loose.id]).ok, true, 'the loose piece alone repeats');
  });

  test("copy: a laid strip pastes on a matching library rectangle or a new one with the strip's name", () => {
    const state = sashedTwo(), strip = state.pieces.find((p) => p.id === 's1'), stripShape = state.shapes.find((s) => s.id === strip.shapeId);
    const clipboard = untouched(state, () => Q.quiltEdits.clipboardOf(state, ['s1']));
    assert.equal(JSON.stringify(clipboard.pieces[0].outline), JSON.stringify({ name: stripShape.name, type: 'rectangle', params: { w: 3, h: 1 } }));
    const pasted = untouched(state, () => Q.quiltEdits.paste(state, clipboard, middleOfView, uid)), made = pasted.shapes;
    assert.deepEqual(made.map((s) => [s.name, s.type, s.params, s.id.startsWith('lay:')]), [[stripShape.name, 'rectangle', { w: 3, h: 1 }, false]]);
    const copy = last(pasted);
    assert.deepEqual([copy.shapeId, copy.rotation, 'outline' in copy, 'origin' in copy], [made[0].id, 90, false, false], 'a loose piece on the new shape');
    const own = fx.shape('rectangle', { w: 3, h: 1 }, 'r31'), withOwn = fx.fromTree(treeOf(state.blocks, [], gridsIn(state), state.order), { shapes: [SQ3, own] });
    const onOwn = Q.quiltEdits.paste(withOwn, clipboard, middleOfView, uid);
    assert.deepEqual([onOwn.shapes, last(onOwn).shapeId], [[], 'r31'], "the library's own");
    const twin = untouched(state, () => Q.quiltEdits.duplicate(state, ['s1'], uid));
    assert.deepEqual([twin.shapes.length, last(twin).shapeId === twin.shapes[0].id, twin.shapes[0].name], [1, true, stripShape.name], 'Duplicate too');
  });

  storeTest('copy: a laid strip copied pastes in a New quilt, on a new library shape with its name', () => {
    const state = sashedTwo(), clipboard = Q.quiltEdits.clipboardOf(state, ['s1']);
    Q.store.newProject(false);
    assert.deepEqual(apply(Q.quiltEdits.paste(S(), clipboard, theMiddle, Q.store.uid)), { applied: true });
    const [piece] = S().pieces, shape = S().shapes.find((s) => s.id === piece.shapeId);
    assert.deepEqual([S().pieces.length, piece.origin.kind, shape.name, shape.type, shape.params], [1, 'loose', clipboard.pieces[0].outline.name, 'rectangle', { w: 3, h: 1 }]);
  });

  test('paste: refuse to lose a link at the grid limit, while Duplicate retains its loose-piece notice', () => {
    const quiltOf = (count) => {
      const grids = fx.many(count, (i) => ({ id: 'g' + i, left: 3 * (i % 10), top: 3 * Math.floor(i / 10), block: 'blk_3',
        arrangement: 'straight', across: 1, down: 1, cells: [copyCell('c' + i)], plainFabric: null, triangles: null, sashing: null }));
      return fx.fromTree({ ...treeOf([BLOCK_3], [], grids, grids.map((g, i) => 'c' + i)), layout: { centre: { width: 30, height: 150, pieces: [], grids }, borders: [] } }, { shapes: [SQ3] });
    };
    const max = Q.layout.MAX_GRIDS, full = quiltOf(max);
    const c = Q.quiltEdits.paste(full, Q.quiltEdits.clipboardOf(full, ['c0']), middleOfView, uid);
    assert.ok(!c.ok && c.message.includes('copied grids'));
    assert.equal(full.layout.centre.pieces.length, 0);
    const nearly = quiltOf(max - 1), twin = Q.quiltEdits.duplicate(nearly, ['c0', 'c1', 'c2'], uid);
    assert.deepEqual([gridsIn(twin.tree).length, twin.tree.layout.centre.pieces.length, twin.notice], [max, 2, '2 blocks were left unlinked: the most a quilt can hold is 500 grids']);
    assert.ok(!('notice' in Q.quiltEdits.duplicate(nearly, ['c0'], uid)), 'a change within the limit carries no notice');
  });

  // Parity tests for bulk loose-edit fast paths (editPlainLooseCentre / copyStandardViewPiece / replaceLoosePieces / isUnchanged).
  test('bulk loose-edit fast path: key presence, key order and non-standard piece fallbacks', () => {
    const fabrics = [fx.fabric('Navy', 'navy'), fx.fabric('Cream', 'cream')];
    const p10 = { id: 'p10', shapeId: sq.id, x: 1.5, y: 1.5, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: null };
    const p11 = { id: 'p11', shapeId: sq.id, x: 4.5, y: 1.5, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: null, fill: {} };
    const pExtra = { id: 'pExtra', shapeId: sq.id, x: 7.5, y: 1.5, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: null, fill: {}, custom: 1 };
    const pReordered = { id: 'pReord', shapeId: sq.id, y: 1.5, x: 10.5, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: null };
    const pShort = { id: 'pShort', shapeId: sq.id, x: 13.5, y: 1.5, rotation: 0, flipX: 1, fabricId: null };
    const pieces = [p10, p11, pExtra, pReordered, pShort];
    const state = fx.fromTree(
      { blocks: [], layout: { centre: { width: 36, height: 36, pieces, grids: [] }, borders: [] }, order: pieces.map((p) => p.id) },
      { shapes: [sq], fabrics }
    );
    const allIds = pieces.map((p) => p.id);

    const moved = untouched(state, () => Q.quiltEdits.moveBy(state, allIds, 1, 2));
    assert.equal(moved.ok, true);
    const movedById = new Map(centrePieces(moved.tree).map((p) => [p.id, p]));
    assert.deepEqual(Object.keys(movedById.get('p10')), Object.keys(p10), '10-key piece keeps fill absent');
    assert.equal('fill' in movedById.get('p10'), false);
    assert.deepEqual(Object.keys(movedById.get('p11')), Object.keys(p11), '11-key piece preserves key order');
    assert.deepEqual(Object.keys(movedById.get('pExtra')), Object.keys(pExtra), 'extra-key piece preserves keys & order');
    assert.equal(movedById.get('pExtra').custom, 1);
    assert.deepEqual(Object.keys(movedById.get('pReord')), Object.keys(pReordered), 'reordered-key piece preserves y before x');
    assert.deepEqual(Object.keys(movedById.get('pShort')), Object.keys(pShort), '<10-key piece preserves keys & order');
    assert.deepEqual([movedById.get('p10').x, movedById.get('p10').y, movedById.get('pReord').x, movedById.get('pReord').y], [2.5, 3.5, 11.5, 3.5]);

    const coloured = untouched(state, () => Q.quiltEdits.assignFabric(state, allIds, 'navy'));
    assert.deepEqual([coloured.ok, coloured.layout], [true, false]);
    const colById = new Map(centrePieces(coloured.tree).map((p) => [p.id, p]));
    for (const orig of pieces) {
      const next = colById.get(orig.id);
      assert.deepEqual(Object.keys(next), Object.keys(orig), `assignFabric key order for ${orig.id}`);
      assert.equal(next.fabricId, 'navy', `assignFabric value for ${orig.id}`);
    }
    assert.equal(colById.get('pExtra').custom, 1);
  });

  test('bulk loose-edit fast path: editPlainLooseCentre selection modes and no-op tree identity', () => {
    const fabrics = [fx.fabric('Navy', 'navy')];
    const pieces = [
      fx.at(sq, 0, 0, { id: 'k1', fabricId: 'navy', fill: {} }),
      fx.at(sq, 3, 0, { id: 'k2', fabricId: null, fill: {} }),
      fx.at(sq, 6, 0, { id: 'k3', fabricId: null, fill: {} }),
    ];
    const state = fx.fromTree(
      { blocks: [], layout: { centre: { width: 36, height: 36, pieces, grids: [] }, borders: [] }, order: ['k1', 'k2', 'k3'] },
      { shapes: [sq], fabrics }
    );
    // ids.length === 1
    const one = Q.quiltEdits.moveBy(state, ['k2'], 2, 0);
    assert.deepEqual(centrePieces(one.tree).map((p) => p.x), [1.5, 6.5, 7.5]);
    assert.equal(centrePieces(one.tree)[0], pieces[0], 'unselected piece keeps object identity');
    // partial selection
    const partial = Q.quiltEdits.assignFabric(state, ['k1', 'k3'], 'navy');
    assert.deepEqual(centrePieces(partial.tree).map((p) => p.fabricId), ['navy', null, 'navy']);
    assert.equal(centrePieces(partial.tree)[0], pieces[0], 'already-navy piece stays unchanged object');
    assert.equal(centrePieces(partial.tree)[1], pieces[1], 'unselected piece stays unchanged object');
    // shuffled n-length array
    const shuffled = Q.quiltEdits.moveBy(state, ['k3', 'k1', 'k2'], 0, 1);
    assert.deepEqual(centrePieces(shuffled.tree).map((p) => p.y), [2.5, 2.5, 2.5]);
    // Set iterable
    const fromSet = Q.quiltEdits.assignFabric(state, new Set(['k2', 'k3']), 'navy');
    assert.deepEqual(centrePieces(fromSet.tree).map((p) => p.fabricId), ['navy', 'navy', 'navy']);
    // empty ids (array and Set), moveBy(0, 0), and same-fabric assignFabric return unchanged tree identity
    assert.ok(keepsTree(Q.quiltEdits.moveBy(state, [], 5, 5), state), 'empty array moveBy keeps tree');
    assert.ok(keepsTree(Q.quiltEdits.moveBy(state, new Set(), 5, 5), state), 'empty Set moveBy keeps tree');
    assert.ok(keepsTree(Q.quiltEdits.assignFabric(state, [], 'navy'), state), 'empty array assignFabric keeps tree');
    assert.ok(keepsTree(Q.quiltEdits.moveBy(state, ['k1', 'k2', 'k3'], 0, 0), state), 'moveBy(0, 0) keeps tree');
    assert.ok(keepsTree(Q.quiltEdits.assignFabric(state, ['k1'], 'navy'), state), 'same-fabric assignFabric keeps tree');
  });

  test('bulk loose-edit fallback: replaceLoosePieces handles aligned and misaligned state.order cleanly', () => {
    const fabrics = [fx.fabric('Navy', 'navy')];
    const pieces = [
      fx.at(sq, 0, 0, { id: 'a1', fabricId: null, fill: {} }),
      fx.at(sq, 3, 0, { id: 'a2', fabricId: null, fill: {} }),
      fx.at(sq, 6, 0, { id: 'a3', fabricId: null, fill: {} }),
    ];
    // Aligned replaceLoosePieces (border present disables plain-loose fast path, order matches centre.pieces)
    const bordered = withBorder(
      fx.fromTree({ blocks: [], layout: { centre: { width: 36, height: 36, pieces, grids: [] }, borders: [] }, order: ['a1', 'a2', 'a3'] }, { shapes: [sq], fabrics }),
      2
    );
    const alignedMove = Q.quiltEdits.moveBy(bordered, ['a1', 'a2', 'a3'], 1, 2);
    assert.deepEqual(centrePieces(alignedMove.tree).map((p) => [p.id, p.x, p.y]), [['a1', 2.5, 3.5], ['a2', 5.5, 3.5], ['a3', 8.5, 3.5]]);
    // Misaligned replaceLoosePieces (state.order differs from centre.pieces order)
    const reordered = fx.fromTree(
      { blocks: [], layout: { centre: { width: 36, height: 36, pieces, grids: [] }, borders: [] }, order: ['a3', 'a1', 'a2'] },
      { shapes: [sq], fabrics }
    );
    const misMove = Q.quiltEdits.moveBy(reordered, ['a3', 'a1', 'a2'], 2, 1);
    assert.deepEqual(centrePieces(misMove.tree).map((p) => [p.id, p.x, p.y]), [['a1', 3.5, 2.5], ['a2', 6.5, 2.5], ['a3', 9.5, 2.5]]);
    assert.deepEqual(misMove.tree.order, ['a3', 'a1', 'a2']);
    const misCol = Q.quiltEdits.assignFabric(reordered, ['a2'], 'navy');
    assert.deepEqual(centrePieces(misCol.tree).map((p) => [p.id, p.fabricId]), [['a1', null], ['a2', 'navy'], ['a3', null]]);
  });

  test('isUnchanged: detects added, removed or changed extra key when all 8 mutable fields match', () => {
    const fill = {};
    const base = { id: 'p1', shapeId: sq.id, x: 1.5, y: 1.5, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: null, fill };
    assert.equal(Q.quiltEdits.isUnchanged({ ...base }, base), true, 'identical copy');
    assert.equal(Q.quiltEdits.isUnchanged({ ...base, extra: 1 }, base), false, 'added extra key');
    assert.equal(Q.quiltEdits.isUnchanged({ ...base, extra: undefined }, base), false, 'added undefined extra key');
    assert.equal(Q.quiltEdits.isUnchanged(base, { ...base, extra: 1 }), false, 'removed extra key');
    assert.equal(Q.quiltEdits.isUnchanged({ ...base, extra: 2 }, { ...base, extra: 1 }), false, 'changed extra key');
    assert.equal(Q.quiltEdits.isUnchanged({ ...base, shapeId: 'other' }, base), false, 'changed non-mutable shapeId');
  });
})();
