/* Q.borders borders and sashing (js/borders.js). Lengths are in inches. */
(function () {
  'use strict';

  // A uid that counts each prefix on its own: shp1, shp2, pc1, ...
  function ids() {
    const counts = {};
    return (prefix) => prefix + (counts[prefix] = (counts[prefix] || 0) + 1);
  }

  // The state with a tree change applied by hand, as Q.quiltEdits.applyChange applies it: the quilt's fields, the
  // library with the change's shapes, the tree, and the view of it every reader draws from.
  function applied(state, change) {
    const seen = Q.layout.view(change.tree, [...state.shapes, ...change.shapes]);
    return {
      ...state,
      quilt: { ...state.quilt, ...change.quilt, width: seen.width, height: seen.height },
      shapes: seen.shapes,
      pieces: seen.pieces,
      ...change.tree,
    };
  }
  // The quilt's size after a tree change.
  const sizeOf = (change) => Q.layout.quiltSize(change.tree.layout);

  const box = (state, piece) => Q.geo.bounds(Q.geo.pieceWorldPoints(piece, state.shapes.find((s) => s.id === piece.shapeId)));
  const edges = (b) => [b.minX, b.maxX, b.minY, b.maxY];

  const LAYOUT_CHECKS = ['overlap', 'outside', 'duplicate'];
  const clean = (state) => Q.quiltChecks.run(state, Q.cutPlan.settings(state.quilt)).filter((c) => LAYOUT_CHECKS.includes(c.kind));

  // A 36 × 48 quilt with fabric f1 and one 3″ square in its top left corner, held as a tree.
  function plain() {
    const sq = fx.shape('square', { size: 3 });
    const state = fx.design(fx.state({ shapes: [sq], fabrics: [fx.fabric('Fabric 1', 'f1')], pieces: [fx.at(sq, 0, 0)], quilt: { width: 36, height: 48 } }));
    return { sq, state };
  }

  // A 24 × 36 quilt held as a tree, with fabrics f1 and f2 and six 12″ squares, one in each 12″ block, in row order.
  // blocksWith(more) the same quilt with the pieces more(sq12) gives after the six; blocksOf(sq12, pieces) with only those.
  const SQ12 = fx.shape('square', { size: 12 }, 'sq12');
  const sixSquares = () => fx.many(6, (i) => fx.at(SQ12, (i % 2) * 12, Math.floor(i / 2) * 12));
  const blocksOf = (pieces, quilt = { width: 24, height: 36 }) =>
    fx.design(fx.state({ shapes: [SQ12], fabrics: [fx.fabric('Fabric 1', 'f1'), fx.fabric('Fabric 2', 'f2')], pieces, quilt }));
  const blocks = () => ({ sq12: SQ12, state: blocksOf(sixSquares()) });
  const blocksWith = (more) => blocksOf([...sixSquares(), ...more(SQ12)]);

  const ask = (state, over) =>
    Q.borders.addSashing(state, { cols: 2, rows: 3, width: 2, fabricId: 'f1', cornerstones: false, cornerFabricId: null, ...over }, ids());
  const CROSSING = 'crossing';
  // The view after a change, as Q.quiltEdits.applyChange lays it, and its pieces by id.
  const laidAfter = (state, change) => {
    const laid = fx.applied(state, change);
    return { laid, byId: new Map(laid.pieces.map((p) => [p.id, p])) };
  };
  const shapeName = (state, piece) => state.shapes.find((s) => s.id === piece.shapeId).name;
  const spot = (p) => [p.x, p.y];
  // What `run` gives, and how many times it asked Q.quiltChecks.readable to measure a quilt's pieces: the work that grows
  // with the quilt (a quilt of 10,000 pieces took each pass ~50 ms).
  function measuring(run) {
    const real = Q.quiltChecks.readable;
    let calls = 0;
    Q.quiltChecks.readable = (state) => {
      calls += 1;
      return real(state);
    };
    try {
      return { result: run(), calls };
    } finally {
      Q.quiltChecks.readable = real;
    }
  }

  test('borders: a 4″ border grows the quilt, lays four strips that tile the frame, and lays every piece inside it', () => {
    const { state } = plain(), before = JSON.stringify(state);
    const c = Q.borders.addBorder(state, { width: 4, fabricId: 'f1' }, ids());
    assert.equal(JSON.stringify(state), before);
    assert.deepEqual([sizeOf(c), c.quilt, c.shapes], [{ width: 44, height: 56 }, {}, []]);
    const s2 = applied(state, c), pieces = s2.pieces;
    assert.deepEqual([pieces[0].x, pieces[0].y], [5.5, 5.5]);
    assert.equal(pieces.length, 5);
    assert.deepEqual(c.added, pieces.slice(1).map((p) => p.id));
    assert.deepEqual(pieces.slice(1).map((p) => [shapeName(s2, p), p.origin]), [['Border 48×4', 'left'], ['Border 48×4', 'right'], ['Border 44×4', 'top'],
      ['Border 44×4', 'bottom']].map(([name, slot]) => [name, { node: 'border:0', kind: 'border', slot }]));
    const [left, right, top, bottom] = pieces.slice(1).map((p) => edges(box(s2, p)));
    assert.pointsNear(left, [0, 4, 4, 52]);
    assert.pointsNear(right, [40, 44, 4, 52]);
    assert.pointsNear(top, [0, 44, 0, 4]);
    assert.pointsNear(bottom, [0, 44, 52, 56]);
    assert.deepEqual(pieces.slice(1).map((p) => p.rotation), [90, 90, 0, 0]);
    for (const p of pieces.slice(1)) assert.deepEqual([p.fabricId, p.scale, p.flipX, p.flipY, p.fill], ['f1', 1, 1, 1, {}]);
    assert.deepEqual(clean(s2), []);
  });
  // What v0.7.1 (3d425a1) gave for this quilt, read from its addBorder in a scratch run: its pieces, size, snap step,
  // added ids and shapes. v0.7.0's addBorder (85ca60f) is the same code. The border is a node of the layout now: its
  // strips are its four slots, cut from layout shapes, so the library gains none, and the centre is not touched.
  test("borders: Add border appends a border and the view equals v0.7.0's addBorder output", () => {
    const sq = fx.shape('square', { size: 3 }, 'sq3');
    const state = fx.design(fx.state({ shapes: [sq], fabrics: [fx.fabric('Fabric 1', 'f1')], quilt: { width: 36, height: 48, snapStep: 0.5 }, pieces: [
      fx.at(sq, 0, 0, { id: 'a', fabricId: 'f1' }),
      fx.at(sq, 10, 20, { id: 'b', rotation: 45, flipX: -1, scale: 2, fill: { zoom: 2, offsetX: 1 } }),
    ] }));
    const c = Q.borders.addBorder(state, { width: 2.25, fabricId: 'f1' }, ids()), laid = applied(state, c);
    const [long, short] = ['lay:rectangle:48x2.25', 'lay:rectangle:40.5x2.25'];
    const strip = (id, shapeId, x, y, rotation) => ({ id, shapeId, x, y, rotation, flipX: 1, flipY: 1, scale: 1, fabricId: 'f1', fill: {} });
    assert.deepEqual(laid.pieces.map(({ origin, ...piece }) => piece), [
      { id: 'a', shapeId: 'sq3', x: 3.75, y: 3.75, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: 'f1' },
      { id: 'b', shapeId: 'sq3', x: 13.75, y: 23.75, rotation: 45, flipX: -1, flipY: 1, scale: 2, fabricId: null, fill: { zoom: 2, offsetX: 1 } },
      strip('pc1', long, 1.125, 26.25, 90), strip('pc2', long, 39.375, 26.25, 90),
      strip('pc3', short, 20.25, 1.125, 0), strip('pc4', short, 20.25, 51.375, 0),
    ]);
    assert.deepEqual([sizeOf(c), c.quilt, c.added, c.shapes], [{ width: 40.5, height: 52.5 }, { snapStep: 0.25 }, ['pc1', 'pc2', 'pc3', 'pc4'], []]);
    assert.deepEqual(laid.shapes.filter((shape) => shape.layout).map(({ id, name, type, params, points }) => [id, name, type, params, points]), [
      [long, 'Border 48×2.25', 'rectangle', { w: 48, h: 2.25 }, [[0, 0], [48, 0], [48, 2.25], [0, 2.25]]],
      [short, 'Border 40.5×2.25', 'rectangle', { w: 40.5, h: 2.25 }, [[0, 0], [40.5, 0], [40.5, 2.25], [0, 2.25]]],
    ]);
    const { centre, borders } = c.tree.layout;
    assert.equal(centre, state.layout.centre, 'the centre is not touched');
    assert.deepEqual([borders, c.tree.order], [[{ width: 2.25, fabric: 'f1', own: { left: { id: 'pc1' }, right: { id: 'pc2' }, top: { id: 'pc3' }, bottom: { id: 'pc4' } } }],
      ['a', 'b', 'pc1', 'pc2', 'pc3', 'pc4']]);
    assert.equal(c.tree.blocks, state.blocks);
  });
  test('borders: a grid in the centre stays where the tree stores it, and the view lays it inside the border', () => {
    const state = nineGrid(), c = Q.borders.addBorder(state, { width: 3, fabricId: null }, ids());
    assert.equal(c.tree.layout.centre, state.layout.centre);
    const before = new Map(state.pieces.map((p) => [p.id, p])), laid = applied(state, c).pieces.filter((p) => before.has(p.id));
    assert.equal(laid.length, state.pieces.length);
    assert.deepEqual(laid.map(spot), laid.map((p) => spot(before.get(p.id)).map((v) => Q.geo.round(v + 3))));
  });
  test('borders: an eighth-inch width keeps its exact size in the layout shape and its name', () => {
    const { state } = plain(), c = Q.borders.addBorder(state, { width: 1.125, fabricId: null }, ids());
    assert.deepEqual(sizeOf(c), { width: 38.25, height: 50.25 });
    const [side] = applied(state, c).shapes.filter((shape) => shape.layout);
    assert.deepEqual([side.name, side.params], ['Border 48×1.125', { w: 48, h: 1.125 }]);
  });

  test('borders: separate widths tile a 24 × 36 centre and produce two pairs of cuts through save and open', () => {
    const { state } = blocks();
    const change = Q.borders.addBorder(state, { width: 2, endWidth: 5, fabricId: 'f1' }, ids());
    const framed = fx.applied(state, change), data = JSON.parse(Q.store.exportProjectFile(framed));
    assert.deepEqual([data.version, data.layout.borders[0].endWidth], [3, 5]);
    const reopened = fx.viewFile(data);
    assert.deepEqual(reopened.layout, framed.layout);
    assert.deepEqual(reopened.pieces, framed.pieces);
    assert.deepEqual([reopened.quilt.width, reopened.quilt.height], [28, 46]);
    const strips = reopened.pieces.filter((p) => p.origin.kind === 'border');
    assert.pointsNear(strips.map((p) => edges(box(reopened, p))),
      [[0, 2, 5, 41], [26, 28, 5, 41], [0, 28, 0, 5], [0, 28, 41, 46]]);
    assert.deepEqual(clean(reopened), []);
    for (const seam of [0.25, 0.375]) {
      const guide = Q.cuttingPage.build({ ...reopened, quilt: { ...reopened.quilt, seamAllowance: seam } });
      const cuts = Q.cutAllocation.borderCuts(reopened.layout, guide);
      const sizes = strips.map((p) => [cuts.get(p.id).width, cuts.get(p.id).height]);
      assert.deepEqual(sizes, [[36, 2], [36, 2], [28, 5], [28, 5]].map((pair) => pair.map((n) => n + 2 * seam)));
    }
  });

  test('borders: nested frames keep loose pieces and sashed grids aligned when changing or unlinking ends', () => {
    const { state } = blocks(), uid = ids();
    const inner = fx.applied(state, Q.borders.addBorder(state, { width: 2, endWidth: 5 }, uid));
    const sashed = fx.applied(inner, ask(inner));
    assert.deepEqual([sashed.quilt.width, sashed.quilt.height], [30, 50]);
    assert.deepEqual(sashed.pieces.slice(0, 6).map(spot), [[8, 11], [22, 11], [8, 25], [22, 25], [8, 39], [22, 39]]);
    const outer = fx.applied(sashed, Q.borders.addBorder(sashed, { width: 4, endWidth: 1 }, uid));
    const changed = fx.applied(outer, Q.borders.changeBorder(outer, 1, { endWidth: 3 }));
    assert.equal(changed.layout.borders[1].own, outer.layout.borders[1].own);
    assert.deepEqual([changed.quilt.width, changed.quilt.height], [38, 56]);
    assert.deepEqual([spot(outer.pieces[0]), spot(changed.pieces[0])], [[12, 12], [12, 14]]);
    const freed = fx.applied(changed, Q.borders.unlinkBorder(changed, 0, uid));
    const positions = (s) => s.pieces.map((p) => [p.id, ...edges(box(s, p))]);
    assert.deepEqual(positions(freed), positions(changed));
    assert.deepEqual([freed.layout.centre.grids[0].left, freed.layout.centre.grids[0].top], [2, 5]);
    assert.deepEqual(freed.layout.borders, [changed.layout.borders[1]]);
    assert.deepEqual(clean(freed), []);
    const removed = fx.applied(changed, Q.borders.removeBorder(changed, 0));
    assert.deepEqual([removed.quilt.width, removed.quilt.height, spot(removed.pieces[0])], [34, 46, [10, 9]]);
  });

  test('borders: changing just the ends shifts every sampler block and sashing strip vertically on the quilt', () => {
    const sampler = fx.framedSampler(true);
    const taller = fx.applied(sampler, Q.borders.changeBorder(sampler, 0, { endWidth: 7 }));
    assert.equal(taller.layout.centre, sampler.layout.centre);
    assert.deepEqual([taller.quilt.width, taller.quilt.height], [48, 54]);
    const inside = (s) => s.pieces.filter((p) => p.origin.kind !== 'border');
    assert.deepEqual(inside(taller), inside(sampler).map((p) => ({ ...p, y: p.y + 3 })));
    const reopened = fx.viewFile(JSON.parse(Q.store.exportProjectFile(taller)));
    assert.deepEqual(reopened.pieces, taller.pieces);
    assert.deepEqual(reopened.layout, taller.layout);
    assert.deepEqual(clean(reopened), []);
  });

  test('borders: paste, move, duplicate and sizing use the correct horizontal and vertical offsets', () => {
    const { state, sq } = plain(), uid = ids();
    const framed = fx.applied(state, Q.borders.addBorder(state, { width: 4, endWidth: 2 }, uid));
    const added = fx.applied(framed, Q.quiltEdits.addPiece(framed, sq.id, { at: [10.5, 12.5] }, uid));
    assert.deepEqual(spot(added.layout.centre.pieces[1]), [6.5, 10.5]);
    const moved = fx.applied(added, Q.quiltEdits.moveBy(added, [added.order[0]], 1, 3));
    const copied = fx.applied(moved, Q.quiltEdits.duplicate(moved, [moved.order[0]], uid));
    assert.deepEqual(copied.layout.centre.pieces.map(spot), [[2.5, 4.5], [6.5, 10.5], [5.5, 4.5]]);
    assert.deepEqual(Q.blockLayouts.nextSpace(framed, 12, 12), [3, 0]);
    const resized = fx.applied(framed, Q.resizeDesign.resize(framed, 88)), [border] = resized.layout.borders;
    assert.deepEqual([border.width, border.endWidth, resized.quilt.height, spot(resized.pieces[0])], [8, 4, 104, [11, 7]]);
    const canvas = Q.quiltEdits.canvasSize(framed, { width: 20, height: 14 }).tree.layout.centre;
    assert.deepEqual([canvas.width, canvas.height], [12, 10]);
    assert.ok(!Q.quiltEdits.canvasSize(framed, { height: 4.5 }).ok);
    assert.ok(Q.quiltEdits.canvasSize(framed, { height: 5 }).ok);
  });

  test('borders: preserve a separate end width on side-only edits and require equal widths for mitres', () => {
    const { state } = plain();
    state.quilt.snapStep = 1;
    const add = (endWidth, mitred) => Q.borders.addBorder(state, { width: 2, endWidth, mitred }, ids());
    const change = add(3.125), framed = fx.applied(state, change);
    assert.deepEqual(change.quilt, { snapStep: 0.125 });
    const edit = (answers) => Q.borders.changeBorder(framed, 0, answers);
    for (const endWidth of [0.25, 25, '5', null, NaN, Infinity]) {
      assert.ok(!add(endWidth).ok);
      assert.ok(!edit({ endWidth }).ok);
    }
    assert.ok(!add(4, true).ok);
    assert.ok(!edit({ mitred: true }).ok);
    assert.ok(edit({ endWidth: 3.125 }).unchanged);
    assert.deepEqual(sizeOf(edit({ width: 4 })), { width: 44, height: 54.25 });
    assert.equal(edit({ fabricId: null }).tree.layout.borders[0].endWidth, 3.125);
    const equal = fx.applied(framed, edit({ endWidth: 2, mitred: true }));
    assert.ok(!('endWidth' in equal.layout.borders[0]));
    assert.deepEqual(sizeOf(Q.borders.changeBorder(equal, 0, { width: 4 })), { width: 44, height: 56 });
  });

  test('borders: opening refuses lossy border removal and caps the two axes independently', () => {
    const { state } = plain();
    const framed = fx.applied(state, Q.borders.addBorder(state, { width: 3, endWidth: 6 }, ids()));
    const read = (overrides) => {
      const data = JSON.parse(Q.store.exportProjectFile(framed));
      Object.assign(data.layout.borders[0], overrides);
      return Q.store.readProjectFile(data);
    };
    for (const invalid of [{ endWidth: 0 }, { endWidth: 500 }, { mitred: true }]) {
      let message;
      try { read(invalid); } catch (error) { message = error.message; }
      assert.ok(message?.includes('remove a border'));
    }
    const { opened, repairs } = read({ endWidth: 490 });
    assert.equal(repairs.sidesReduced, 1);
    assert.deepEqual(Q.layout.quiltSize(opened.tree.layout), { width: 42, height: 1000 });
  });
  test('borders: a width outside ½″ to 24″ is refused; an unknown fabric means no fabric yet', () => {
    const { state } = plain();
    for (const width of [0, 0.25, 24.5, NaN, Infinity, '4', null])
      assert.deepEqual(Q.borders.addBorder(state, { width, fabricId: 'f1' }, ids()), { ok: false, message: 'Border width: ½″ to 24″' });
    assert.equal(Q.borders.addBorder(state, { width: 4, fabricId: 'gone' }, ids()).tree.layout.borders[0].fabric, null);
  });
  test('borders: a quilt that would pass 400″ is refused', () => {
    const sq = fx.shape('square', { size: 3 });
    const wide = fx.design(fx.state({ shapes: [sq], pieces: [fx.at(sq, 0, 0)], quilt: { width: 396, height: 48 } }));
    assert.deepEqual(Q.borders.addBorder(wide, { width: 4, fabricId: null }, ids()), { ok: false, message: 'That would make the quilt 404″ × 56″: the limit is 400″ each way' });
  });
  test('borders: the quilt size limit is the one Q.quiltEdits keeps', () => {
    const kept = Q.quiltEdits.canvasSide;
    Q.quiltEdits.canvasSide = { min: 1, max: 39 };
    try {
      assert.deepEqual(Q.borders.addBorder(plain().state, { width: 4, fabricId: null }, ids()),
        { ok: false, message: 'That would make the quilt 44″ × 56″: the limit is 39″ each way' });
      assert.deepEqual(ask(blocks().state), { ok: false, message: 'That would make the quilt 26″ × 40″: the limit is 39″ each way' });
    } finally {
      Q.quiltEdits.canvasSide = kept;
    }
  });
  test('borders: pieces reaching outside the quilt are named and nothing is added', () => {
    const sq = fx.shape('square', { size: 3 }), over = fx.at(sq, 34, 0), parked = fx.at(sq, 37, 0);
    const quiltWith = (...more) => fx.design(fx.state({ shapes: [sq], pieces: [fx.at(sq, 0, 0), ...more], quilt: { width: 36, height: 48 } }));
    assert.deepEqual(Q.borders.addBorder(quiltWith(over), { width: 4, fabricId: null }, ids()),
      { ok: false, message: "1 piece reaches outside the quilt: move it in or change the quilt's size first", pieceIds: [over.id] });
    assert.deepEqual(Q.borders.addBorder(quiltWith(over, parked), { width: 4, fabricId: null }, ids()),
      { ok: false, message: "2 pieces reach outside the quilt: move them in or change the quilt's size first", pieceIds: [over.id, parked.id] });
  });
  test('borders: an empty quilt gets a border, and piecesBox says what the pieces cover', () => {
    const empty = fx.design(fx.state({ quilt: { width: 36, height: 36 } }));
    assert.equal(applied(empty, Q.borders.addBorder(empty, { width: 4, fabricId: null }, ids())).pieces.length, 4);
    assert.equal(Q.borders.piecesBox(empty), null);
    const b = Q.borders.piecesBox(plain().state);
    assert.pointsNear([b.minX, b.minY, b.maxX, b.maxY, b.w, b.h], [0, 0, 3, 3, 3, 3]);
  });
  test('borders: a width off the snap step lowers the step so pieces stay on it', () => {
    const { state } = plain(), snap = (width, snapStep) => {
      const c = Q.borders.addBorder({ ...state, quilt: { ...state.quilt, snapStep } }, { width, fabricId: null }, ids());
      return { ...sizeOf(c), ...c.quilt };
    };
    assert.deepEqual(snap(2.25, 0.5), { width: 40.5, height: 52.5, snapStep: 0.25 });
    assert.deepEqual(snap(4, 0.5), { width: 44, height: 56 });
    assert.deepEqual(snap(2.5, 1), { width: 41, height: 53, snapStep: 0.5 });
  });
  test('borders: a second border goes round the first', () => {
    const { state } = plain(), uid = ids();
    const once = applied(state, Q.borders.addBorder(state, { width: 4, fabricId: 'f1' }, uid));
    const twice = Q.borders.addBorder(once, { width: 2, fabricId: null }, uid), both = applied(once, twice);
    assert.deepEqual(sizeOf(twice), { width: 48, height: 60 });
    assert.equal(new Set(both.pieces.map((p) => p.id)).size, 9);
    assert.deepEqual(clean(both), []);
  });
  // Guard: stage one's join rule. Built by hand, without addBorder.
  test('borders: a border longer than the fabric is cut as a pieced strip', () => {
    const strip = fx.shape('rectangle', { w: 48, h: 4 }), S = Q.cutPlan.settings({});
    const st = fx.state({ shapes: [strip], pieces: [fx.piece(strip), fx.piece(strip)] });
    const row48 = Q.yardage.planRow(Q.cutPlan.rows(st, S).rows[0], S);
    assert.equal(row48.recipe.cutW, 48.5);
    assert.deepEqual(row48.join, { fullStrips: 1, endPiece: 9, pieces: 2 });
    assert.equal(row48.strips, 3);
  });
  test.timed('borders: a 4″ border surrounds 57,600 pieces', () => {
    const sq = fx.shape('square', { size: 1 });
    const big = fx.design(fx.state({ shapes: [sq], pieces: fx.many(57600, (i) => fx.at(sq, i % 240, Math.floor(i / 240))), quilt: { width: 240, height: 240 } }));
    const uid = ids();
    const c = test.measure('addBorder', () => Q.borders.addBorder(big, { width: 4, fabricId: null }, uid));
    assert.equal(c.ok, true);
    assert.deepEqual(sizeOf(c), { width: 248, height: 248 });
  });
  test('borders: sashing without cornerstones spreads the blocks and fills the gaps exactly', () => {
    const { state } = blocks(), before = JSON.stringify(state), c = ask(state);
    assert.equal(JSON.stringify(state), before);
    assert.deepEqual([sizeOf(c), c.quilt, c.shapes], [{ width: 26, height: 40 }, {}, []]);
    const { laid, byId } = laidAfter(state, c);
    assert.deepEqual(spot(byId.get(state.pieces[5].id)), [20, 34]);          // block (column 1, row 2) was centred on 18, 30
    assert.equal(c.added.length, 5);
    const strips = c.added.map((id) => byId.get(id));
    assert.deepEqual(strips.map((p) => shapeName(laid, p)), ['Sashing 12×2', 'Sashing 12×2', 'Sashing 12×2', 'Sashing 26×2', 'Sashing 26×2']);
    const boxes = strips.map((p) => box(laid, p));
    assert.pointsNear(edges(boxes[0]), [12, 14, 0, 12]);
    assert.pointsNear(edges(boxes[3]), [0, 26, 12, 14]);
    assert.near(boxes.reduce((sum, b) => sum + b.w * b.h, 0), 26 * 40 - 24 * 36);
    assert.deepEqual(clean(laid), []);
  });
  test('borders: sashing with cornerstones uses block-length strips and a square at each crossing', () => {
    const { state } = blocks(), c = ask(state, { cornerstones: true, cornerFabricId: 'f2' });
    assert.equal(c.added.length, 9);                                      // 3 upright, 4 across, 2 cornerstones
    const { laid, byId } = laidAfter(state, c), added = c.added.map((id) => byId.get(id));
    assert.deepEqual([...new Set(added.map((p) => { const s = laid.shapes.find((x) => x.id === p.shapeId); return s.name + ' ' + s.type; }))],
      ['Sashing 12×2 rectangle', 'Cornerstone 2×2 square']);
    const corner = added[added.length - 2];
    assert.pointsNear(edges(box(laid, corner)), [12, 14, 12, 14]);
    assert.equal(corner.fabricId, 'f2');
    assert.ok(added.slice(0, 7).every((p) => p.fabricId === 'f1'));
    assert.deepEqual(clean(laid), []);
  });
  test('borders: one column with cornerstones adds strips under the blocks and no cornerstone', () => {
    const { state } = blocks(), c = ask(state, { cols: 1, cornerstones: true });
    assert.deepEqual(sizeOf(c), { width: 24, height: 40 });
    assert.equal(c.added.length, 2);
    const { laid, byId } = laidAfter(state, c);
    assert.deepEqual([...new Set(c.added.map((id) => shapeName(laid, byId.get(id))))], ['Sashing 24×2']);
  });
  test('borders: sashing refuses counts and widths that cannot work, in plain words', () => {
    const { state } = blocks();
    assert.deepEqual(ask(state, { width: 30 }), { ok: false, message: 'Sashing width: ½″ to 24″' });
    for (const cols of [0, 2.5, 101, NaN, '2']) assert.deepEqual(ask(state, { cols }), { ok: false, message: 'Blocks across and down: whole numbers from 1 to 100' });
    assert.deepEqual(ask(state, { cols: 1, rows: 1 }), { ok: false, message: 'One block across and one down is the whole quilt: there is nothing to put sashing between' });
    const cell = fx.shape('square', { size: 1 });
    const grid = fx.design(fx.state({ shapes: [cell], pieces: [fx.at(cell, 0, 0)], quilt: { width: 100, height: 100 } }));
    assert.deepEqual(ask(grid, { cols: 100, rows: 100, width: 1 }), { ok: false, message: 'That would add 9,999 pieces: use fewer blocks' });
    assert.deepEqual(ask(fx.design(fx.state({ shapes: [cell], pieces: [fx.at(cell, 0, 0)], quilt: { width: 390, height: 36 } })), { cols: 10, rows: 1 }),
      { ok: false, message: 'That would make the quilt 408″ × 36″: the limit is 400″ each way' });
  });
  // The m4 fixes, B10: the count is written as the piece-count refusal beside it writes its own, with a thousands comma.
  test('borders: one change may add 5,000 pieces, and past that the refusal writes the count as 5,616', () => {
    const refusal = (message) => ({ ok: false, message });
    assert.deepEqual([5000, 5001, 5616].map(Q.borders.newPiecesRefusal),
      [null, refusal('That would add 5,001 pieces: use fewer blocks'), refusal('That would add 5,616 pieces: use fewer blocks')]);
  });
  test('borders: sashing names the pieces outside the quilt, then the pieces that cross a block edge', () => {
    const outsideFirst = blocksWith((sq12) => [fx.at(sq12, 6, 0), fx.at(sq12, -3, 0)]), outside = outsideFirst.pieces[7];
    assert.deepEqual(ask(outsideFirst),
      { ok: false, message: "1 piece reaches outside the quilt: move it in or change the quilt's size first", pieceIds: [outside.id] });
    const one = blocksWith((sq12) => [fx.at(sq12, 6, 0)]);
    assert.deepEqual(ask(one), { ok: false, kind: CROSSING, message: '1 piece crosses a block edge', pieceIds: [one.pieces[6].id] });
    const two = blocksWith((sq12) => [fx.at(sq12, 6, 0), fx.at(sq12, 6, 12)]);
    assert.deepEqual(ask(two), { ok: false, kind: CROSSING, message: '2 pieces cross a block edge', pieceIds: two.pieces.slice(6).map((p) => p.id) });
  });
  test('borders: sashing places turned and mirrored pieces by their true outline, and carries a piece with no shape along', () => {
    const half = fx.shape('rectangle', { w: 12, h: 6 });
    // turned 90° the rectangle is 6 wide and 12 tall: centred on (15, 6) it fills the left half of block (column 1, row 0)
    const turned = fx.piece(half, { x: 15, y: 6, rotation: 90, flipX: -1 }), lost = fx.piece(half, { shapeId: 'gone', x: 18, y: 6 });
    const state = fx.design(fx.state({ shapes: [half], pieces: [turned, lost], quilt: { width: 24, height: 36 } })), c = ask(state);
    assert.equal(c.ok, true);
    const { byId } = laidAfter(state, c), t = byId.get(turned.id);
    assert.deepEqual([t.x, t.y, t.rotation, t.flipX], [17, 6, 90, -1]);
    assert.deepEqual(spot(byId.get(lost.id)), [20, 6]);
  });
  // v0.7.1 refused this: its border was loose strips, which crossed the block edges. A border is a node now, round the
  // centre the sashing spreads.
  test('borders: Add sashing works inside existing borders', () => {
    const { state } = blocks(), uid = ids();
    const bordered = applied(state, Q.borders.addBorder(state, { width: 3, fabricId: null }, uid));
    const c = Q.borders.addSashing(bordered, { cols: 2, rows: 3, width: 2, fabricId: null, cornerstones: false, cornerFabricId: null }, uid);
    assert.equal(c.ok, true, c.message);
    assert.deepEqual(sizeOf(c), { width: 32, height: 46 });
    assert.equal(c.tree.layout.borders, bordered.layout.borders, 'the border goes round the sashed centre');
    const { laid, byId } = laidAfter(bordered, c);
    assert.deepEqual(spot(byId.get(state.pieces[5].id)), [23, 37]);          // [20, 34] without the border
    assert.equal(c.added.length, 5);
    assert.deepEqual(clean(laid), []);
  });
  test('borders: sashing refuses a piece across a horizontal block edge', () => {
    const state = blocksOf([fx.at(SQ12, 0, 6)]);
    assert.deepEqual(ask(state), { ok: false, kind: CROSSING, message: '1 piece crosses a block edge', pieceIds: [state.pieces[0].id] });
  });
  test('borders: turned squares with float noise on their edges stay in their blocks', () => {
    const turned = blocksOf(sixSquares().map((p, i) => ({ ...p, rotation: [90, 180, 270][i % 3] })));
    assert.equal(ask(turned).ok, true);
  });
  test('borders: sashing lowers the snap step as a border does', () => {
    const { state } = blocks(), c = ask({ ...state, quilt: { ...state.quilt, snapStep: 1 } }, { width: 2.5 });
    assert.deepEqual({ ...sizeOf(c), ...c.quilt }, { width: 26.5, height: 41, snapStep: 0.5 });
  });
  test.timed('borders: sashing sorts 57,600 pieces into 400 blocks', () => {
    const cell = fx.shape('square', { size: 1 });
    const big = fx.design(fx.state({ shapes: [cell], pieces: fx.many(57600, (i) => fx.at(cell, i % 240, Math.floor(i / 240))), quilt: { width: 240, height: 240 } }));
    const uid = ids();
    const c = test.measure('addSashing', () => Q.borders.addSashing(big, {
      cols: 20, rows: 20, width: 2, fabricId: null, cornerstones: true, cornerFabricId: null,
    }, uid));
    assert.equal(c.ok, true);
    assert.equal(c.tree.layout.centre.grids[0].cells.length, 400);
  });

  // ---------------------------------------------------------------- Add sashing on the tree (format 3, task 1.8)
  const grids = (change) => change.tree.layout.centre.grids;

  test('borders: sashing on loose pieces makes a pieced grid whose cells hold them, ids and order kept', () => {
    const { state } = blocks(), c = ask(state, { cornerstones: true, cornerFabricId: 'f2' });
    const { centre } = c.tree.layout, [grid] = centre.grids;
    assert.deepEqual([centre.width, centre.height, centre.pieces, centre.grids.length], [26, 40, [], 1]);
    assert.deepEqual([grid.left, grid.top, grid.block, grid.cellWidth, grid.cellHeight, grid.arrangement, grid.across, grid.down],
      [0, 0, undefined, 12, 12, 'pieced', 2, 3]);
    assert.deepEqual(Object.keys(grid), ['id', 'left', 'top', 'cellWidth', 'cellHeight', 'arrangement', 'across', 'down', 'cells', 'plainFabric', 'triangles', 'sashing']);
    assert.deepEqual(grid.cells.map((cell) => cell.pieces.map((p) => [p.id, p.x, p.y])), state.pieces.map((p) => [[p.id, 6, 6]]));
    assert.deepEqual(grid.sashing, { width: 2, fabric: 'f1', cornerstones: true, cornerFabric: 'f2', own: {
      'u:r0:c0': { id: c.added[0] }, 'u:r1:c0': { id: c.added[1] }, 'u:r2:c0': { id: c.added[2] },
      'a:r0:c0': { id: c.added[3] }, 'a:r0:c1': { id: c.added[4] }, 'a:r1:c0': { id: c.added[5] }, 'a:r1:c1': { id: c.added[6] },
      'k:r0:c0': { id: c.added[7] }, 'k:r1:c0': { id: c.added[8] } } });
    assert.deepEqual(c.tree.order, [...state.order, ...c.added]);
    assert.deepEqual(fx.applied(state, c).pieces.map((p) => p.id), [...state.pieces.map((p) => p.id), ...c.added]);
  });

  test('borders: pieces crossing a block edge are refused with today\'s text, their ids and the crossing kind', () => {
    const state = blocksOf([fx.at(SQ12, 6, 0), fx.at(SQ12, 0, 12)]), before = JSON.stringify(state);
    assert.deepEqual(ask(state), { ok: false, kind: CROSSING, message: '1 piece crosses a block edge', pieceIds: [state.pieces[0].id] });
    assert.equal(Q.borders.CROSSING, CROSSING);
    assert.equal(JSON.stringify(state), before);
  });

  // NINE (fx.nine) repeated 3 across and 4 down by Repeat, as format 3 lays it: a 27″ × 36″ centre filled by one block grid
  // of 12 linked Nine Patches, 9″ each.
  function nineGrid(over = {}) {
    const nine = fx.design(fx.nine()), change = Q.blocks.repeat(nine, nine.pieces.map((p) => p.id), { name: '', across: 3, down: 4, ...over }, ids());
    return fx.applied(nine, change);
  }

  test('borders: sashing on a block grid sets its sashing, keeps every copy and grows the centre it filled', () => {
    const state = nineGrid(), c = ask(state, { cols: 2, rows: 2, width: 2, fabricId: 'cream', cornerstones: false });
    const [grid] = grids(c), [before] = state.layout.centre.grids;
    assert.deepEqual({ ...grid, sashing: null }, before, 'only the sashing changes');
    assert.deepEqual([grid.sashing.width, grid.sashing.fabric, grid.sashing.cornerstones, grid.sashing.cornerFabric], [2, 'cream', false, null]);
    assert.deepEqual(Object.keys(grid.sashing.own), ['u:r0:c0', 'u:r0:c1', 'u:r1:c0', 'u:r1:c1', 'u:r2:c0', 'u:r2:c1', 'u:r3:c0', 'u:r3:c1', 'a:r0', 'a:r1', 'a:r2']);
    assert.deepEqual([sizeOf(c), c.added.length, c.shapes, c.tree.blocks], [{ width: 31, height: 42 }, 11, [], state.blocks]);
    assert.deepEqual(c.tree.order, [...state.order, ...c.added]);
    const { laid } = laidAfter(state, c);
    assert.deepEqual([laid.pieces.length, laid.pieces.filter((p) => p.block).length, [...Q.blocks.placedBlocks(laid).values()].length], [108 + 11, 108, 12]);
    assert.ok([...Q.blocks.placedBlocks(laid).values()].every((b) => Q.blocks.isIntact(b.definition, b.pieces)));
    assert.deepEqual(clean(laid), []);
  });

  // The sashed gate fixture: v0.7.0 Repeated a 6″ kite block 3 × 3 straight on a 36″ quilt, then added the sashing
  // tests/gate/v070_fixtures.js names (SASHING), and saved the file (tests/gate/fixtures/sashed.quilt). The pieces are
  // compared by their fields, ids Repeat and Add sashing made left out, and their shape's type and size: v0.7.0 cut a
  // cornerstone from the library's 2″ square and named it so, format 3 cuts it from a layout shape.
  test("borders: sashing on a block grid lays the pieces v0.7.0's Add sashing laid", () => {
    const fixture = (window.GATE_FIXTURES || {}).sashed;
    assert.ok(fixture, 'tests/run-page.py hands the page the sashed gate fixture');
    const { start, answers, saved } = fixture;
    const opened = fx.viewFile(start), savedView = fx.viewFile(saved);
    const repeated = fx.applied(opened, Q.blocks.repeat(opened, opened.pieces.map((p) => p.id), answers, ids()));
    const c = Q.borders.addSashing(repeated, { cols: 3, rows: 3, width: 2, cornerstones: true, fabricId: 'cream', cornerFabricId: 'navy' }, ids());
    assert.equal(c.ok, true, c.message);
    const laid = fx.applied(repeated, c);
    const comparable = (piece, shapes) => {
      const { origin, block, id, shapeId, ...rest } = piece, shape = shapes.find((s) => s.id === shapeId);
      return { ...rest, id: /^k\d$/.test(id) ? id : 'new', part: block ? block.part : null, shape: shape && [shape.type, JSON.stringify(shape.params)] };
    };
    assert.deepEqual([laid.quilt.width, laid.quilt.height, laid.quilt.snapStep], [savedView.quilt.width, savedView.quilt.height, savedView.quilt.snapStep]);
    assert.deepEqual(laid.pieces.map((p) => comparable(p, laid.shapes)), savedView.pieces.map((p) => comparable(p, savedView.shapes)));
  });

  test('borders: loose pieces over the grid\'s cells are refused, and loose pieces beside it stay', () => {
    const nine = fx.nine(), extra = [fx.at(nine.shapes[0], 0, 0, { id: 'over1' }), fx.at(nine.shapes[0], 4, 10, { id: 'over2' }),
      fx.at(nine.shapes[0], 30, 0, { id: 'beside' })];
    const state = fx.design({ ...nine, pieces: [...nine.pieces, ...extra] });
    const repeated = fx.applied(state, Q.blocks.repeat(state, nine.pieces.map((p) => p.id), { name: '', across: 2, down: 2 }, ids()));
    assert.deepEqual(ask(repeated, { width: 2 }), { ok: false, message: '2 pieces lie over the blocks: move them off, or delete them', pieceIds: ['over1', 'over2'] });
    const besideOnly = fx.design({ ...nine, pieces: [...nine.pieces, extra[2]] });
    const laid = fx.applied(besideOnly, Q.blocks.repeat(besideOnly, nine.pieces.map((p) => p.id), { name: '', across: 2, down: 2 }, ids()));
    const c = ask(laid, { width: 2 });
    assert.equal(c.ok, true, c.message);
    assert.deepEqual(c.tree.layout.centre.pieces, laid.layout.centre.pieces, 'the loose piece beside the grid stays');
    assert.deepEqual([c.tree.layout.centre.width, c.tree.layout.centre.height], [36, 36], 'a centre the grid did not fill keeps its size');
  });

  // NINE repeated 2 × 2 from (0, 0) in its 36″ quilt, with loose 3″ squares: an 18″ grid that does not fill the centre,
  // which 2″ sashing spreads to 20″. v0.7.1 divided the whole quilt by the typed counts and sashed round such pieces;
  // format 3 sashes only between the grid's blocks, so a piece in the 2″ band it spreads into is refused in its own words.
  function nineByTwoWith(...loose) {
    const nine = fx.nine(), state = fx.design({ ...nine, pieces: [...nine.pieces, ...loose.map(([id, left, top]) => fx.at(nine.shapes[0], left, top, { id }))] });
    return fx.applied(state, Q.blocks.repeat(state, nine.pieces.map((p) => p.id), { name: '', across: 2, down: 2 }, ids()));
  }
  const SPREAD = 'lie where the sashing spreads the blocks';

  test('borders: loose pieces where the sashing spreads the blocks are refused in words of their own, after those over the blocks', () => {
    assert.deepEqual(ask(nineByTwoWith(['over', 6, 9], ['band', 18, 0])),
      { ok: false, message: '1 piece lies over the blocks: move it off, or delete it', pieceIds: ['over'] });
    assert.deepEqual(ask(nineByTwoWith(['band', 18, 0])),
      { ok: false, message: `1 piece ${SPREAD.replace('lie', 'lies')}: move it further away, or delete it`, pieceIds: ['band'] });
    assert.deepEqual(ask(nineByTwoWith(['band', 18, 0], ['below', 0, 19])),
      { ok: false, message: `2 pieces ${SPREAD}: move them further away, or delete them`, pieceIds: ['band', 'below'] });
    const clear = ask(nineByTwoWith(['clear', 20, 0]));
    assert.equal(clear.ok, true, clear.message);
  });

  // v0.7.1 refused this too, as pieces crossing a block edge. A border is a node now, so the sashing goes inside it.
  test('borders: sashing on a block grid inside a border spreads its blocks inside the border', () => {
    const state = nineGrid(), bordered = fx.applied(state, Q.borders.addBorder(state, { width: 3, fabricId: null }, ids()));
    const c = ask(bordered, { cols: 3, rows: 4, width: 2, fabricId: null });
    assert.deepEqual([c.ok, sizeOf(c)], [true, { width: 37, height: 48 }]);
    assert.ok(areIntact(placedAfter(bordered, c)));
  });

  // The quilt with these loose pieces added to its centre, placed in the centre's frame as the tree stores them.
  function withLoose(state, pieces) {
    const { centre } = state.layout;
    const tree = { blocks: state.blocks, layout: { ...state.layout, centre: { ...centre, pieces: centre.pieces.concat(pieces) } },
      order: state.order.concat(pieces.map((p) => p.id)) };
    return fx.applied(state, { tree, shapes: [] });
  }
  const outsideChecks = (state) => clean(state).filter((check) => check.kind === 'outside');
  const OUTSIDE_ONE = "1 piece reaches outside the quilt: move it in or change the quilt's size first";

  // The milestone 3 review, I2: a loose piece on a border lies inside the quilt, as the quilt check says, so Add sashing
  // measures its reach against the whole quilt (design §9.2) and leaves it where it is.
  test('borders: Add sashing on a bordered grid lets a loose piece lie on the border, and still refuses one outside the quilt', () => {
    const grid = nineGrid(), bordered = fx.applied(grid, Q.borders.addBorder(grid, { width: 3, fabricId: null }, ids()));
    const corner = (x) => fx.piece(grid.shapes.find((s) => s.id === 'sq3'), { id: 'corner', x, y: -1.5 });
    const onBorder = withLoose(bordered, [corner(-1.5)]);
    assert.deepEqual([spot(onBorder.pieces.find((p) => p.id === 'corner')), outsideChecks(onBorder)], [[1.5, 1.5], []], 'on the border, inside the quilt');
    const c = ask(onBorder, { cols: 3, rows: 4, width: 2, fabricId: null });
    assert.equal(c.ok, true, c.message);
    assert.deepEqual(spot(laidAfter(onBorder, c).byId.get('corner')), [1.5, 1.5], 'it stays where it lies');
    const past = withLoose(bordered, [corner(-4.5)]);
    assert.deepEqual(ask(past, { cols: 3, rows: 4, width: 2, fabricId: null }), { ok: false, message: OUTSIDE_ONE, pieceIds: ['corner'] });
  });

  // On loose pieces the sashing makes a pieced grid of the centre, and a piece on a border lies in no block of it.
  test('borders: Add sashing on loose pieces refuses a piece lying on a border in words of its own, after the pieces outside the quilt', () => {
    const { state } = blocks(), bordered = applied(state, Q.borders.addBorder(state, { width: 3, fabricId: null }, ids()));
    const small = (id, x, y) => fx.piece(SQ12, { id, x, y, scale: 0.25 });   // a 3″ square
    const one = withLoose(bordered, [small('left', -1.5, 6)]);
    assert.deepEqual(outsideChecks(one), [], 'on the border, inside the quilt');
    assert.deepEqual(ask(one), { ok: false, message: '1 piece lies on a border: move it inside the border first', pieceIds: ['left'] });
    const two = withLoose(bordered, [small('left', -1.5, 6), small('bottom', 6, 37.5)]);
    assert.deepEqual(ask(two), { ok: false, message: '2 pieces lie on a border: move them inside the border first', pieceIds: ['left', 'bottom'] });
    const outside = withLoose(bordered, [small('left', -1.5, 6), small('far', -4.5, 6)]);
    assert.deepEqual(ask(outside), { ok: false, message: OUTSIDE_ONE, pieceIds: ['far'] }, 'outside the quilt first');
  });

  // The measure of Add sashing on a big quilt: it measured the loose pieces twice, once on their own in the centre and
  // once with the rest, and did so before the cheap check of the quilt's size. One pass measures them all, and a quilt
  // that would be too big is refused without one.
  test('borders: Add sashing measures the quilt\'s pieces once, and none when the sashed quilt would be too big', () => {
    const { state } = blocks(), bordered = applied(state, Q.borders.addBorder(state, { width: 3, fabricId: null }, ids()));
    for (const [name, quilt] of [['loose pieces', bordered], ['a grid', nineGrid()]]) {
      const measured = measuring(() => ask(quilt));
      assert.equal(measured.result.ok, true, name + ': ' + measured.result.message);
      assert.equal(measured.calls, 1, name);
    }
    const tooBig = measuring(() => ask(bordered, { cols: 100, rows: 2, width: 24 }));
    assert.deepEqual([tooBig.result.ok, /^That would make the quilt/.test(tooBig.result.message), tooBig.calls], [false, true, 0]);
    const outside = measuring(() => ask(withLoose(bordered, [fx.piece(SQ12, { id: 'far', x: -40, y: 6, scale: 0.25 })])));
    assert.deepEqual([outside.result.message, outside.calls], [OUTSIDE_ONE, 1], 'outside the quilt after one pass');
  });

  test('borders: sashing on an on-point grid is refused, and the refusal names Change blocks', () => {
    const nine = fx.design(fx.nine());
    const onPoint = fx.applied(nine, Q.blocks.repeat(nine, nine.pieces.map((p) => p.id), { name: '', across: 3, down: 3, setting: 'onPoint', triangleFabricId: null }, ids()));
    assert.deepEqual(ask(onPoint), { ok: false, message: 'Sashing cannot go between blocks set on point: use Change blocks to set them straight, or add a border instead' });
  });

  test('borders: sashing on two grids is refused, and on a grid with sashing already, whose refusal names Change sashing', () => {
    const state = nineGrid(), [grid] = state.layout.centre.grids;
    const centre = { ...state.layout.centre, width: 60, grids: [grid, { ...grid, id: 'grd_second', left: 30, cells: grid.cells.map(() => ({})) }] };
    const twoGrids = fx.fromTree({ blocks: state.blocks, layout: { ...state.layout, centre }, order: state.order }, { shapes: Q.layout.libraryOf(state.shapes) });
    assert.deepEqual(ask(twoGrids), { ok: false, message: 'Align equal-size blocks edge to edge in complete rows before adding sashing.' });
    const sashed = fx.applied(state, ask(state));
    assert.deepEqual(ask(sashed), { ok: false, message: 'These blocks have sashing already: to change it, click Change sashing' });
  });

  test('borders: Add sashing adds no library shape, and the shape library lists no layout shape', () => {
    for (const state of [blocks().state, nineGrid()]) {
      const c = ask(state, { cols: 2, rows: 3, cornerstones: true }), laid = fx.applied(state, c);
      assert.deepEqual(c.shapes, []);
      assert.deepEqual(Q.layout.libraryOf(laid.shapes), Q.layout.libraryOf(state.shapes));
      assert.ok(Q.layout.libraryOf(laid.shapes).every((s) => !s.layout));
      assert.ok(laid.shapes.some((s) => s.layout && s.name === 'Cornerstone 2×2'), 'the view cuts the cornerstones from a layout shape');
    }
  });

  // The laid sashing's strips and cornerstones of a quilt, in laying order.
  const sashingPieces = (state) => state.pieces.filter((p) => p.origin.kind === 'strip' || p.origin.kind === 'cornerstone');
  const SASHING_STAYS = 'Sashing strips stay where the sashing lays them: to change them, click Change sashing';

  test('borders: a sashing strip refuses moving, and the refusal names Change sashing', () => {
    for (const state of [blocks().state, nineGrid()]) {
      const sashed = fx.applied(state, ask(state, { cornerstones: true })), [strip] = sashingPieces(sashed);
      assert.deepEqual(Q.quiltEdits.moveBy(sashed, [strip.id], 1, 0), { ok: false, message: SASHING_STAYS, pieceIds: [strip.id] });
    }
  });

  test('borders: a fabric or fill chosen for a strip or cornerstone writes its slot', () => {
    const state = nineGrid(), sashed = fx.applied(state, ask(state, { cols: 3, rows: 4, fabricId: 'cream', cornerstones: true, cornerFabricId: 'navy' }));
    const laid = sashingPieces(sashed), strip = laid[0], corner = laid[laid.length - 1];
    const recoloured = fx.applied(sashed, Q.quiltEdits.assignFabric(sashed, [strip.id, corner.id], 'navy'));
    const { sashing } = recoloured.layout.centre.grids[0];
    assert.deepEqual([sashing.fabric, sashing.cornerFabric, sashing.own[strip.origin.slot], sashing.own[corner.origin.slot]],
      ['cream', 'navy', { id: strip.id, fabricId: 'navy' }, { id: corner.id }]);
    const filled = fx.applied(sashed, Q.quiltEdits.setFill(sashed, [strip.id], { zoom: 2 }));
    assert.deepEqual(filled.layout.centre.grids[0].sashing.own[strip.origin.slot], { id: strip.id, fill: { zoom: 2 } });
    assert.deepEqual(filled.pieces.find((p) => p.id === strip.id).fill, { zoom: 2 });
  });

  // ---------------------------------------------------------------- a border's strips (task 3.1)
  // A quilt inside a 4″ border: the border is a node, and its strips are laid where it lays them.
  const BORDER_STAYS = 'Border strips stay where the border lays them: to change them, click Change border';
  const borderPieces = (state) => state.pieces.filter((p) => p.origin.node.startsWith('border:'));
  const withBorder = (state, width = 4) => fx.applied(state, Q.borders.addBorder(state, { width, fabricId: 'f1' }, ids()));

  test('borders: a border strip refuses moving, resizing, turning and deleting on its own, and the refusal names Change border', () => {
    const bordered = withBorder(plain().state), [strip] = borderPieces(bordered), refused = { ok: false, message: BORDER_STAYS, pieceIds: [strip.id] };
    assert.deepEqual(Q.quiltEdits.moveBy(bordered, [strip.id], 1, 0), refused, 'move');
    assert.deepEqual(Q.quiltEdits.setScale(bordered, [strip.id], 2), refused, 'resize');
    assert.deepEqual(Q.quiltEdits.rotate(bordered, [strip.id], 90), refused, 'turn');
    assert.deepEqual(Q.quiltEdits.removePieces(bordered, [strip.id]), refused, 'delete');
    assert.equal(Q.quiltEdits.moveRefusal(bordered, [strip.id]), BORDER_STAYS, 'a drag is refused at the press');
    assert.deepEqual(Q.quiltEdits.changeableNode(bordered, [strip.id]), { kind: 'border', node: 'border:0' }, "the side panel offers its border's Change, not Change sashing");
  });

  test('borders: a fabric or fill chosen for a border strip writes its slot', () => {
    const bordered = withBorder(plain().state), [left, right] = borderPieces(bordered);
    const recoloured = fx.applied(bordered, Q.quiltEdits.assignFabric(bordered, [left.id], null));
    const [border] = recoloured.layout.borders;
    assert.deepEqual([border.fabric, border.own.left, border.own.right], ['f1', { id: left.id, fabricId: null }, { id: right.id }]);
    assert.deepEqual(borderPieces(recoloured).map((p) => p.fabricId), [null, 'f1', 'f1', 'f1']);
    const filled = fx.applied(bordered, Q.quiltEdits.setFill(bordered, [right.id], { zoom: 2 }));
    assert.deepEqual([filled.layout.borders[0].own.right, borderPieces(filled)[1].fill], [{ id: right.id, fill: { zoom: 2 } }, { zoom: 2 }]);
  });

  test('borders: inside a border, a part moved in one copy moves in every copy, and Unlink leaves every piece where it lies', () => {
    const bordered = withBorder(nineGrid(), 3), part = bordered.pieces.find((p) => p.origin.kind === 'part');
    const moved = Q.quiltEdits.moveBy(bordered, [part.id], 0.5, 0);
    assert.equal(moved.ok, true, moved.message);
    const was = bordered.blocks[0].parts.find((p) => p.id === part.origin.slot), now = moved.tree.blocks[0].parts.find((p) => p.id === part.origin.slot);
    assert.equal(now.x, Q.geo.round(was.x + 0.5));
    const unlinked = fx.applied(bordered, Q.blocks.unlinkGrid(bordered, bordered.layout.centre.grids[0].id, ids()));
    const before = new Map(bordered.pieces.map((p) => [p.id, spot(p)]));
    assert.deepEqual(unlinked.pieces.map((p) => spot(p)), unlinked.pieces.map((p) => before.get(p.id)), 'nothing moves on the quilt');
    assert.equal(unlinked.layout.centre.pieces[0].x, Q.geo.round(before.get(unlinked.layout.centre.pieces[0].id)[0] - 3), 'stored in the centre');
  });

  test("borders: inside a border, a cell's own piece moved by 1″ moves 1″ in its cell", () => {
    const { state } = blocks(), sashed = fx.applied(state, ask(state)), bordered = withBorder(sashed, 3);
    const piece = bordered.pieces.find((p) => p.origin.kind === 'cell'), stored = (s) => s.layout.centre.grids[0].cells[piece.origin.cell].pieces[0];
    const moved = fx.applied(bordered, Q.quiltEdits.moveBy(bordered, [piece.id], 0, 1));
    assert.deepEqual(spot(stored(moved)), [stored(bordered).x, stored(bordered).y + 1]);
  });

  test('borders: deleting every sashing strip and cornerstone removes the sashing and closes the gaps', () => {
    const state = nineGrid(), sashed = fx.applied(state, ask(state, { cols: 3, rows: 4, cornerstones: true }));
    const stripIds = sashingPieces(sashed).map((p) => p.id);
    assert.deepEqual(Q.quiltEdits.removePieces(sashed, stripIds.slice(1)),
      { ok: false, message: SASHING_STAYS, pieceIds: stripIds.slice(1) }, 'some of the sashing cannot go');
    const closed = fx.applied(sashed, Q.quiltEdits.removePieces(sashed, stripIds));
    assert.deepEqual(closed.layout, state.layout, 'the block grid keeps its place with the gaps closed, and the centre it filled shrinks with it');
    assert.deepEqual([closed.order, closed.pieces.map(spot)], [state.order, state.pieces.map(spot)]);
  });

  test('borders: deleting every strip of a pieced grid dissolves it, its pieces loose again, ids and order kept', () => {
    const { state } = blocks(), sashed = fx.applied(state, ask(state)), strips = sashingPieces(sashed);
    assert.deepEqual([strips.length, sashed.layout.centre.grids.map((grid) => grid.arrangement)], [5, ['pieced']]);
    const dissolved = fx.applied(sashed, Q.quiltEdits.removePieces(sashed, strips.map((p) => p.id)));
    assert.deepEqual(dissolved.layout, state.layout);
    assert.deepEqual([dissolved.order, dissolved.pieces], [state.order, state.pieces]);
  });

  // ---------------------------------------------------------------- the limits Repeat shares (D3a-3)
  test('borders: Repeat shares the limits Sashing uses', () => {
    assert.equal(Q.borders.MAX_BLOCKS, 100);
    assert.equal(Q.borders.MAX_NEW_PIECES, 5000);
    assert.deepEqual(Q.borders.tooBig(405, 9), { ok: false, message: 'That would make the quilt 405″ × 9″: the limit is 400″ each way' });
    assert.equal(Q.borders.tooBig(400, 400), null);
  });

  // The limit is the whole quilt's, borders and all: a size worked out of the centre alone passes what the borders make too big.
  test('borders: quiltTooBig refuses a layout whose borders push the quilt past the limit, though its centre alone is under it', () => {
    const border = (width) => ({ width, fabric: null, own: {} }), centre = { width: 395, height: 380, pieces: [], grids: [] };
    const layout = { centre, borders: [border(4), border(0.5)] };
    assert.equal(Q.borders.tooBig(centre.width, centre.height), null, 'the centre alone is under the limit');
    assert.deepEqual(Q.borders.quiltTooBig(layout), Q.borders.tooBig(404, 389));
    assert.deepEqual(Q.borders.quiltTooBig(layout), { ok: false, message: 'That would make the quilt 404″ × 389″: the limit is 400″ each way' });
    assert.equal(Q.borders.quiltTooBig({ centre, borders: [border(2)] }), null, 'a quilt of 399″ is under');
    assert.equal(Q.borders.quiltTooBig({ centre, borders: [border(2.5)] }), null, 'and one of 400″ is at the limit');
    assert.equal(Q.borders.quiltTooBig({ centre, borders: [] }), null, 'no borders');
  });

  // ---------------------------------------------------------------- linked blocks (D3a-7)
  // A border moves the block grid and sashing spreads its cells, so every copy stays whole. placedAfter(state, change)
  // the placed blocks of the quilt after the change, and areIntact(placed) whether each is intact.
  const placedAfter = (state, change) => [...Q.blocks.placedBlocks(fx.applied(state, change)).values()];
  const areIntact = (placed) => placed.every((b) => Q.blocks.isIntact(b.definition, b.pieces));

  test('borders: a border keeps blocks linked', () => {
    const state = nineGrid(), c = Q.borders.addBorder(state, { width: 3, fabricId: null }, ids());
    assert.deepEqual([c.ok, sizeOf(c)], [true, { width: 33, height: 42 }]);
    const placed = placedAfter(state, c);
    assert.deepEqual([placed.length, areIntact(placed)], [12, true]);
  });

  test("borders: sashing on the blocks' grid keeps them linked", () => {
    const state = nineGrid(), c = ask(state, { cols: 3, rows: 4, width: 2, fabricId: null });
    assert.deepEqual([c.ok, sizeOf(c)], [true, { width: 31, height: 42 }]);
    const placed = placedAfter(state, c);
    assert.deepEqual([placed.length, areIntact(placed), fx.applied(state, c).pieces.filter((p) => p.block).length], [12, true, 108]);
  });

  // v0.7.1 sorted the pieces into the typed counts and refused the 12 squares that crossed a block edge; a block grid
  // knows its own blocks, so the sashing goes between them and no block is split.
  test('borders: sashing on a block grid goes between its own blocks, whatever counts are typed', () => {
    const state = nineGrid(), c = ask(state, { cols: 2, rows: 2, width: 2, fabricId: null });
    assert.deepEqual([c.ok, sizeOf(c), grids(c)[0].across, grids(c)[0].down], [true, { width: 31, height: 42 }, 3, 4]);
    assert.ok(areIntact(placedAfter(state, c)));
  });

  // ---------------------------------------------------------------- Change sashing, Remove sashing and Unlink sashing (format 3, task 2.1)
  const gridOf = (state) => state.layout.centre.grids[0];
  const treeOf = (state) => ({ blocks: state.blocks, layout: state.layout, order: state.order });
  // The state holding `tree` on the same library, fabrics and quilt fields.
  const retreed = (state, tree) => fx.fromTree(tree, { shapes: Q.layout.libraryOf(state.shapes), fabrics: state.fabrics, quilt: state.quilt });
  // Change sashing on the state's one grid.
  const alter = (state, answers) => Q.borders.changeSashing(state, gridOf(state).id, answers, ids());
  // The answers that leave the sashing as it is: every fabric left to "Mixed fabrics: keep them".
  const KEEP = { fabricId: undefined, cornerFabricId: undefined };
  const keeping = (state, over = {}) => {
    const { width, cornerstones } = gridOf(state).sashing;
    return { width, cornerstones, ...KEEP, ...over };
  };
  const isStrip = (p) => p.origin.kind === 'strip';
  const isCornerstone = (p) => p.origin.kind === 'cornerstone';

  // The state with loose 3″ squares [id, left, top] drawn above everything, as a quilter draws them after the sashing.
  function withLooseOnTop(state, ...loose) {
    const sq3 = Q.layout.libraryOf(state.shapes).find((s) => s.id === 'sq3'), { centre } = state.layout;
    const pieces = loose.map(([id, left, top]) => ({ ...fx.at(sq3, left, top, { id }), fill: {} }));
    return retreed(state, {
      blocks: state.blocks, layout: { ...state.layout, centre: { ...centre, pieces: [...centre.pieces, ...pieces] } }, order: [...state.order, ...pieces.map((p) => p.id)],
    });
  }

  // NINE repeated 3 × 3 (or as `over` says) with Teal in the library, then sashed 2″ with cornerstones: strips Cream and
  // cornerstones Navy.
  function sashedNine(over = {}, answers = {}) {
    const nine = fx.nine(), state = fx.design({ ...nine, fabrics: [...nine.fabrics, fx.fabric('Teal', 'teal')] });
    const repeated = fx.applied(state, Q.blocks.repeat(state, nine.pieces.map((p) => p.id), { name: '', across: 3, down: 3, ...over }, ids()));
    return fx.applied(repeated, ask(repeated, { cols: 3, rows: 3, width: 2, fabricId: 'cream', cornerstones: true, cornerFabricId: 'navy', ...answers }));
  }
  // The state after Teal and a print placement are chosen for each of these pieces, one by one.
  function withTealOn(state, pieces) {
    const teal = fx.applied(state, Q.quiltEdits.assignFabric(state, pieces.map((p) => p.id), 'teal'));
    return fx.applied(teal, Q.quiltEdits.setFill(teal, pieces.map((p) => p.id), { zoom: 2 }));
  }
  // sashedNine with Teal and a zoom on two strips and two cornerstones, and Navy (the strips' new fabric) on a third strip.
  function sashedWithOwn() {
    const sashed = sashedNine(), strips = sashingPieces(sashed).filter(isStrip), corners = sashingPieces(sashed).filter(isCornerstone);
    const teal = withTealOn(sashed, [strips[0], strips[1], corners[0], corners[1]]);
    return fx.applied(teal, Q.quiltEdits.assignFabric(teal, [strips[2].id], 'navy'));
  }
  // The laid pieces of a change's sashing by slot key.
  const laidSlots = (state, change) => new Map(fx.applied(state, change).pieces.filter((p) => isStrip(p) || isCornerstone(p)).map((p) => [p.origin.slot, p]));

  test("borders: Change sashing: changing the width keeps every strip's and cornerstone's fabric, fill and id", () => {
    const state = sashedWithOwn(), was = gridOf(state).sashing, before = JSON.stringify(state);
    assert.deepEqual(Object.values(was.own).filter((entry) => entry.fabricId || entry.fill).length, 5, 'the fixture holds five own entries');
    const c = alter(state, keeping(state, { width: 3 }));
    assert.equal(c.ok, true, c.message);
    const { sashing } = gridOf({ layout: c.tree.layout });
    assert.deepEqual([sashing.width, sashing.fabric, sashing.cornerstones, sashing.cornerFabric], [3, 'cream', true, 'navy']);
    assert.deepEqual(sashing.own, was.own, 'every entry keeps its id, fabric and fill');
    assert.deepEqual([sizeOf(c), c.added, c.tree.order], [{ width: 33, height: 33 }, [], state.order]);
    const laid = laidSlots(state, c), [own] = [...laid.values()];
    assert.deepEqual([own.fabricId, own.fill], ['teal', { zoom: 2 }]);
    assert.equal(JSON.stringify(state), before, 'the quilt it was given is left alone');
  });

  test('borders: Change sashing: choosing a fabric gives it to every strip, and the line says so first', () => {
    const state = sashedWithOwn(), was = gridOf(state).sashing;
    const c = alter(state, keeping(state, { fabricId: 'navy' })), { sashing } = gridOf({ layout: c.tree.layout });
    assert.equal(c.line, '2 strips with their own fabric will take this one too.');
    assert.equal(sashing.fabric, 'navy');
    for (const [key, entry] of Object.entries(sashing.own)) {
      const isCorner = key.startsWith('k:');
      assert.deepEqual(entry, isCorner ? was.own[key] : { id: was.own[key].id }, key);
    }
    const laid = [...laidSlots(state, c).values()];
    assert.ok(laid.filter(isStrip).every((p) => p.fabricId === 'navy' && Object.keys(p.fill).length === 0), 'every strip is drawn in it, with no print placement of its own');
    assert.deepEqual(laid.filter(isCornerstone).slice(0, 2).map((p) => [p.fabricId, p.fill]), [['teal', { zoom: 2 }], ['teal', { zoom: 2 }]], 'the cornerstones stay');
    const corners = alter(state, keeping(state, { cornerFabricId: 'cream' }));
    assert.equal(corners.line, '2 cornerstones with their own fabric will take this one too.');
    const one = withTealOn(sashedNine(), sashingPieces(sashedNine()).slice(0, 1));
    assert.equal(alter(one, keeping(one, { fabricId: 'navy' })).line, '1 strip with its own fabric will take this one too.');
  });

  test('borders: Change sashing: mixed fabrics keep them, and Choose later clears them', () => {
    const state = sashedWithOwn(), was = gridOf(state).sashing;
    const mixed = alter(state, keeping(state));
    assert.deepEqual([mixed.unchanged, mixed.line], [true, 'No change yet']);
    const later = alter(state, keeping(state, { cornerFabricId: null })), { sashing } = gridOf({ layout: later.tree.layout });
    assert.equal(sashing.cornerFabric, null);
    for (const [key, entry] of Object.entries(sashing.own)) assert.deepEqual(entry, key.startsWith('k:') ? { id: was.own[key].id } : was.own[key], key);
    assert.equal(later.line, '2 cornerstones with their own fabric will lose it.');
    const strips = alter(state, keeping(state, { fabricId: null })).tree.layout.centre.grids[0].sashing;
    assert.equal(strips.fabric, null);
    assert.ok(Object.entries(strips.own).filter(([key]) => !key.startsWith('k:')).every(([key, entry]) => Object.keys(entry).join() === 'id'));
    const unknown = alter(state, keeping(state, { fabricId: 'no-such-fabric' }));
    assert.equal(gridOf({ layout: unknown.tree.layout }).sashing.fabric, null, 'a fabric the quilt lacks means Choose later');
  });

  // NINE 2 × 2 sashed 2″ without cornerstones, then block piece `top` drawn above the sashing and a loose piece above that.
  function liftedSashing() {
    const base = nineByTwoWith(), sashed = fx.applied(base, ask(base, { width: 2, fabricId: 'cream' }));
    const [top] = Object.values(gridOf(sashed).cells[0].ids);
    const lifted = withLooseOnTop(retreed(sashed, { ...treeOf(sashed), order: [...sashed.order.filter((id) => id !== top), top] }), ['over', 28, 28]);
    return { lifted, top };
  }

  test("borders: Change sashing: ticking cornerstones adds slots just above the grid's topmost piece; unticking removes them", () => {
    const { lifted, top } = liftedSashing(), was = gridOf(lifted).sashing.own;
    const ticked = alter(lifted, keeping(lifted, { cornerstones: true }));
    const { own } = gridOf({ layout: ticked.tree.layout }).sashing;
    assert.deepEqual(Object.keys(own), ['u:r0:c0', 'u:r1:c0', 'a:r0:c0', 'a:r0:c1', 'k:r0:c0']);
    assert.deepEqual([own['u:r0:c0'], own['u:r1:c0']], [was['u:r0:c0'], was['u:r1:c0']], 'the strips that stay keep their entries');
    const added = [own['a:r0:c0'].id, own['a:r0:c1'].id, own['k:r0:c0'].id], { order } = ticked.tree;
    assert.deepEqual(ticked.added, added);
    assert.ok(!Object.values(own).some((entry) => entry.id === was['a:r0'].id) && !order.includes(was['a:r0'].id), 'the strip they replace leaves own and the order');
    const at = order.indexOf(top);
    assert.deepEqual([order.slice(at + 1, at + 4), order[order.length - 1], order.length], [added, 'over', lifted.order.length + 2]);
    assert.deepEqual(laidSlots(lifted, ticked).get('k:r0:c0').fabricId, null);
    const back = fx.applied(lifted, ticked), unticked = alter(back, keeping(back, { cornerstones: false }));
    const kept = gridOf({ layout: unticked.tree.layout }).sashing;
    assert.deepEqual(Object.keys(kept.own), ['u:r0:c0', 'u:r1:c0', 'a:r0']);
    assert.equal(kept.cornerFabric, null);
    const [newId] = unticked.added;
    assert.deepEqual([unticked.added.length, kept.own['a:r0'].id], [1, newId]);
    for (const id of added) assert.ok(!unticked.tree.order.includes(id), id + ' leaves the order');
    const upAt = unticked.tree.order.indexOf(top);
    assert.deepEqual([unticked.tree.order[upAt + 1], unticked.tree.order[upAt + 2]], [newId, 'over']);
  });

  test('borders: Change sashing: a width that needs a finer Snap lowers it, and keeps it when the width is not changed', () => {
    const state = sashedNine(), snapped = (snapStep) => ({ ...state, quilt: { ...state.quilt, snapStep } });
    assert.deepEqual(alter(snapped(1), keeping(state, { width: 2.5 })).quilt, { snapStep: 0.5 });
    assert.deepEqual(alter(snapped(0.5), keeping(state, { width: 2.25 })).quilt, { snapStep: 0.25 });
    assert.deepEqual(alter(snapped(1), keeping(state, { width: 3 })).quilt, {});
    assert.deepEqual(alter(snapped(4), keeping(state, { cornerFabricId: 'cream' })).quilt, {}, 'a width left alone leaves the step alone');
  });

  test('borders: Change sashing: the centre follows the grid it filled, or only grows', () => {
    const filled = sashedNine(), wider = alter(filled, keeping(filled, { width: 4 }));
    assert.deepEqual(sizeOf(wider), { width: 35, height: 35 });
    const narrower = alter(filled, keeping(filled, { width: 1 }));
    assert.deepEqual(sizeOf(narrower), { width: 29, height: 29 }, 'the centre shrinks with the grid it filled');
    const base = nineByTwoWith(['beside', 30, 0]), sashed = fx.applied(base, ask(base, { width: 2, fabricId: 'cream' }));
    assert.deepEqual(sizeOf(alter(sashed, keeping(sashed, { width: 1 }))), { width: 36, height: 36 }, 'a grid that did not fill it leaves it alone');
    assert.deepEqual(sizeOf(alter(sashed, keeping(sashed, { width: 24 }))), { width: 42, height: 42 }, 'and a grid grown past it takes it in');
    const past = withLooseOnTop(filled, ['past', 28, 0]);
    assert.deepEqual(sizeOf(alter(past, keeping(past, { width: 1 }))), { width: 31, height: 31 }, 'a loose piece past the new size keeps the centre from shrinking');
  });

  test('borders: Change sashing: loose pieces over the grid stay, and the line counts them with their ids', () => {
    const base = nineByTwoWith(['beside', 30, 0]), sashed = fx.applied(base, ask(base, { width: 2, fabricId: 'cream' }));
    const state = withLooseOnTop(sashed, ['over1', 4, 4], ['over2', 12, 12]);
    const c = alter(state, keeping(state, { width: 3 }));
    assert.equal(c.ok, true, c.message);
    assert.deepEqual([c.line, c.pieceIds], ['2 pieces over the blocks stay where they are.', ['over1', 'over2']]);
    assert.deepEqual(c.tree.layout.centre.pieces, state.layout.centre.pieces, 'every loose piece stays where it is');
    const one = withLooseOnTop(sashed, ['over1', 4, 4]);
    assert.deepEqual([alter(one, keeping(one, { width: 3 })).line, alter(one, keeping(one, { width: 3 })).pieceIds], ['1 piece over the blocks stays where it is.', ['over1']]);
    const fabricOnly = alter(state, keeping(state, { fabricId: 'navy' }));
    assert.deepEqual([fabricOnly.pieceIds, fabricOnly.line], [[], '']);
  });

  test('borders: Change sashing on a pieced grid widens the sashing and keeps its cells', () => {
    const { state } = blocks(), sashed = fx.applied(state, ask(state)), c = alter(sashed, keeping(sashed, { width: 3 }));
    assert.equal(c.ok, true, c.message);
    assert.deepEqual([sizeOf(c), gridOf(fx.applied(sashed, c)).cells], [{ width: 27, height: 42 }, gridOf(sashed).cells]);
    assert.equal(gridOf(fx.applied(sashed, c)).sashing.width, 3);
  });

  test('borders: Change sashing: the line runs every refusal Apply runs, and no field changed gives "No change yet"', () => {
    const state = sashedNine(), same = keeping(state, { fabricId: 'cream', cornerFabricId: 'navy' });
    const none = alter(state, same);
    assert.deepEqual([none.ok, none.unchanged, none.line, none.pieceIds, none.layout], [true, true, 'No change yet', [], false]);
    assert.deepEqual([none.tree.blocks, none.tree.layout, none.tree.order], [state.blocks, state.layout, state.order], 'the tree stays the same objects');
    assert.deepEqual(alter(state, keeping(state, { width: 25 })), { ok: false, message: 'Sashing width: ½″ to 24″' });
    assert.deepEqual(alter(state, keeping(state, { width: 0.25 })), { ok: false, message: 'Sashing width: ½″ to 24″' });
    assert.deepEqual(alter(state, keeping(state, { width: null })), { ok: false, message: 'Sashing width: ½″ to 24″' });
    assert.deepEqual(Q.borders.changeSashing(state, 'grd_none', same, ids()).ok, false);
    const plainGrid = nineGrid(), noSashing = Q.borders.changeSashing(plainGrid, gridOf(plainGrid).id, same, ids());
    assert.deepEqual(noSashing, { ok: false, message: 'These blocks have no sashing: to put some between them, click Add sashing' });
    const row = nineGrid({ across: 39, down: 1 }), wide = fx.applied(row, ask(row, { width: 1 }));
    assert.deepEqual(alter(wide, keeping(wide, { width: 2 })), Q.borders.tooBig(351 + 38 * 2, wide.layout.centre.height));
  });

  // One 3″ square, Repeated across × down as linked blocks of one piece each, then sashed 1″.
  function sashedSquares(across, down) {
    const sq3 = fx.shape('square', { size: 3 }, 'sq3'), one = fx.design(fx.state({ shapes: [sq3], fabrics: [fx.fabric('Navy', 'navy')], pieces: [fx.at(sq3, 0, 0)] }));
    const repeated = fx.applied(one, Q.blocks.repeat(one, one.pieces.map((p) => p.id), { name: '', across, down }, ids()));
    return fx.applied(repeated, ask(repeated, { width: 1, fabricId: 'navy' }));
  }

  // 100 across and 26 down: 2,600 blocks and 2,599 strips, 399″ wide. Ticking cornerstones lays 4,975 strips and
  // cornerstones in place of 25: fewer than one change may add, more than a quilt can hold.
  test('borders: Change sashing: ticking cornerstones past the most pieces a quilt can hold is refused with that count', () => {
    const sashed = sashedSquares(100, 26);
    assert.equal(sashed.pieces.length, 2600 + 2599);
    const c = alter(sashed, keeping(sashed, { cornerstones: true })), total = 2600 + 26 * 99 + 25 * 100 + 25 * 99;
    assert.deepEqual(c, { ok: false, message: `That would make ${total.toLocaleString('en-GB')} pieces: the most a quilt can hold is ${Q.layout.MAX_LAID_PIECES.toLocaleString('en-GB')}` });
    assert.equal(alter(sashed, keeping(sashed, { width: 0.5 })).ok, true, 'a width adds no piece');
  });

  // The milestone 2 review, M7: one change adds at most MAX_NEW_PIECES, in Change sashing as in Add sashing and Change
  // blocks. 70 across and 70 down sashed: ticking cornerstones would lay 9,591 strips and cornerstones in place of 69.
  test('borders: Change sashing: ticking cornerstones that would add more than 5,000 pieces is refused as Add sashing refuses it', () => {
    const sashed = sashedSquares(70, 70);
    assert.deepEqual(alter(sashed, keeping(sashed, { cornerstones: true })), { ok: false, message: 'That would add 9,591 pieces: use fewer blocks' });
  });

  // The review, I2: Resize scales the sashing freely, and the ½″ to 24″ range is for a width typed in the dialog (§9.2).
  test('borders: Change sashing: a width Resize took outside ½″ to 24″ stays: a fabric applies, and untouched reads "No change yet"', () => {
    const state = sashedNine();
    for (const size of [7, 400]) {
      const resized = fx.applied(state, Q.resizeDesign.resize(state, size)), { width } = gridOf(resized).sashing;
      assert.ok(width < 0.5 || width > 24, `${size}″ scales the sashing to ${width}″`);
      const same = alter(resized, keeping(resized));
      assert.deepEqual([same.ok, same.unchanged, same.line], [true, true, 'No change yet'], `${size}″`);
      for (const answers of [keeping(resized, { fabricId: 'navy' }), { ...KEEP, fabricId: 'navy' }]) {
        const navy = alter(resized, answers);
        assert.deepEqual([navy.ok, navy.layout, gridOf({ layout: navy.tree.layout }).sashing.width], [true, false, width], `${size}″: ${navy.message}`);
      }
      assert.deepEqual(alter(resized, keeping(resized, { width: width + 0.01 })), { ok: false, message: 'Sashing width: ½″ to 24″' }, 'a new width keeps to the range');
    }
  });

  // The review, M1: a print placement of its own is the slot's own, as Change blocks counts it.
  test('borders: Change sashing: a strip or cornerstone with only a print placement of its own is counted when its kind takes a fabric', () => {
    const sashed = sashedNine(), strip = sashingPieces(sashed).find(isStrip), corner = sashingPieces(sashed).find(isCornerstone);
    const zoomed = fx.applied(sashed, Q.quiltEdits.setFill(sashed, [strip.id, corner.id], { zoom: 2 }));
    assert.equal(alter(zoomed, keeping(zoomed, { fabricId: 'cream' })).line, '1 strip with its own fabric will take this one too.');
    assert.equal(alter(zoomed, keeping(zoomed, { cornerFabricId: 'navy' })).line, '1 cornerstone with its own fabric will take this one too.');
  });

  // The review, M2: ticking Cornerstones replaces each strip across with one per block, and unticking puts one back; a
  // strip replaced loses the fabric it had of its own.
  test('borders: Change sashing: ticking or unticking Cornerstones says how many strips lose a fabric of their own', () => {
    const slotPiece = (state, slot) => state.pieces.find((p) => p.origin.slot === slot);
    const plainSashed = sashedNine({}, { cornerstones: false });
    const own = withTealOn(plainSashed, [slotPiece(plainSashed, 'a:r0'), slotPiece(plainSashed, 'u:r0:c0')]);
    assert.equal(alter(own, keeping(own, { cornerstones: true })).line, '1 sashing strip with its own fabric will lose it.');
    const cornered = sashedNine(), cut = withTealOn(cornered, ['a:r0:c0', 'a:r0:c1', 'k:r0:c0'].map((slot) => slotPiece(cornered, slot)));
    assert.equal(alter(cut, keeping(cut, { cornerstones: false })).line, '2 sashing strips with their own fabric will lose it.');
    assert.equal(alter(cornered, keeping(cornered, { cornerstones: false })).line, '', 'strips with no fabric of their own lose nothing');
  });

  // The review, M9: one row of blocks has no crossing, so Cornerstones lays the same strips ticked or not. The m4 review,
  // M23: the tick is still kept in the layout the lock guards, so it is a layout change.
  test('borders: Change sashing: ticking Cornerstones where the sashing has no crossing lays nothing new, yet is a layout change', () => {
    const row = sashedNine({ across: 3, down: 1 }, { cornerstones: false }), c = alter(row, keeping(row, { cornerstones: true }));
    const { sashing } = gridOf({ layout: c.tree.layout });
    assert.deepEqual([c.ok, 'layout' in c, c.added, sashing.cornerstones, sashing.own === gridOf(row).sashing.own], [true, false, [], true, true]);
    assert.equal('layout' in alter(sashedNine(), keeping(sashedNine(), { cornerstones: false })), false, 'unticking where cornerstones lie is one');
  });

  test('borders: Change sashing: a fabric-only answer carries layout: false, and a width or cornerstones answer does not', () => {
    const state = sashedWithOwn();
    assert.equal(alter(state, keeping(state, { fabricId: 'navy' })).layout, false);
    assert.equal(alter(state, keeping(state, { cornerFabricId: null })).layout, false);
    assert.equal('layout' in alter(state, keeping(state, { width: 3 })), false);
    assert.equal('layout' in alter(state, keeping(state, { cornerstones: false })), false);
  });

  // The test page's store holding NINE repeated 3 × 3 and sashed 2″ (two undo steps), its snap step 1.
  function openSashedNine() {
    const nine = fx.nine();
    Q.store.importProjectFile(JSON.stringify(fx.projectFile({ ...nine, quilt: { ...nine.quilt, snapStep: 1 } })));
    const S = () => Q.store.state;
    assert.deepEqual(Q.quiltEdits.applyChange(Q.blocks.repeat(S(), S().pieces.map((p) => p.id), { name: '', across: 3, down: 3 }, Q.store.uid)), { applied: true });
    assert.deepEqual(Q.quiltEdits.applyChange(Q.borders.addSashing(S(), { cols: 3, rows: 3, width: 2, fabricId: 'cream', cornerstones: true, cornerFabricId: null }, Q.store.uid)), { applied: true });
    return S;
  }
  const storeTest = (name, fn) => test(name, async () => {
    try { fn(); } finally {
      Q.store.setLocked(false);
      await Q.store.saveNow();
    }
  });

  storeTest('locked sampler: JSON field order has no effect on Undo or Redo of sashing fabric', () => {
    const file = JSON.parse(Q.store.exportProjectFile(fx.framedSampler(true)));
    const [grid] = file.layout.centre.grids;
    grid.sashing = Object.fromEntries(Object.entries(grid.sashing).reverse());
    file.locked = true;
    Q.store.importProjectFile(JSON.stringify(file));
    assert.deepEqual(Q.store.lastRepairs(), Q.store.NO_REPAIRS);
    const state = Q.store.state;
    const before = grid.sashing.fabric, after = state.fabrics.find(f => f.id !== before).id;
    const edit = Q.borders.changeSashing(state, grid.id, { fabricId: after }, Q.store.uid);
    assert.deepEqual(Q.quiltEdits.applyChange(edit), { applied: true });
    assert.deepEqual(Q.store.undo(), { applied: true });
    assert.equal(gridOf(state).sashing.fabric, before);
    assert.deepEqual(Q.store.redo(), { applied: true });
    assert.equal(gridOf(state).sashing.fabric, after);
  });

  storeTest('borders: Change sashing is one undo step, taking back the width and the lowered Snap together', () => {
    const S = openSashedNine(), before = S().layout;
    const c = Q.borders.changeSashing(S(), gridOf(S()).id, { width: 2.5, cornerstones: true, fabricId: undefined, cornerFabricId: undefined }, Q.store.uid);
    assert.deepEqual(Q.quiltEdits.applyChange(c), { applied: true });
    assert.deepEqual([gridOf(S()).sashing.width, S().quilt.snapStep], [2.5, 0.5]);
    assert.deepEqual(Q.store.undo(), { applied: true });
    assert.deepEqual([S().layout, S().quilt.snapStep], [before, 1]);
    assert.equal(Q.store.canUndo(), true, 'the sashing before it is still there');
  });

  storeTest('borders: Change sashing: a fabric-only answer applies while the layout is locked and a width answer does not', () => {
    const S = openSashedNine();
    Q.store.setLocked(true);
    const fabric = Q.borders.changeSashing(S(), gridOf(S()).id, { width: 2, cornerstones: true, fabricId: 'navy', cornerFabricId: undefined }, Q.store.uid);
    assert.deepEqual(Q.quiltEdits.applyChange(fabric), { applied: true });
    assert.equal(gridOf(S()).sashing.fabric, 'navy');
    const wider = Q.borders.changeSashing(S(), gridOf(S()).id, { width: 3, cornerstones: true, fabricId: undefined, cornerFabricId: undefined }, Q.store.uid);
    assert.deepEqual(Q.quiltEdits.applyChange(wider), { applied: false, reason: 'locked' });
    assert.equal(gridOf(S()).sashing.width, 2);
  });

  // The m4 review, M23: on a 2 × 1 sashed grid a Cornerstones tick lays nothing new, but the lock guards it as it guards
  // any layout step: refused while locked, and undone only once the layout is unlocked.
  storeTest('borders: Change sashing: a Cornerstones tick on one row of blocks is refused while locked, and undone as a layout step', () => {
    const nine = fx.nine(), S = () => Q.store.state;
    Q.store.importProjectFile(JSON.stringify(fx.projectFile(nine)));
    assert.deepEqual(Q.quiltEdits.applyChange(Q.blocks.repeat(S(), S().pieces.map((p) => p.id), { name: '', across: 2, down: 1 }, Q.store.uid)), { applied: true });
    assert.deepEqual(Q.quiltEdits.applyChange(Q.borders.addSashing(S(), { cols: 2, rows: 1, width: 2, fabricId: 'cream', cornerstones: false, cornerFabricId: null }, Q.store.uid)), { applied: true });
    const tick = () => Q.borders.changeSashing(S(), gridOf(S()).id, { width: 2, cornerstones: true, fabricId: undefined, cornerFabricId: undefined }, Q.store.uid);
    assert.deepEqual([tick().ok, 'layout' in tick()], [true, false], 'no layout: false');
    Q.store.setLocked(true);
    assert.deepEqual(Q.quiltEdits.applyChange(tick()), { applied: false, reason: 'locked' });
    assert.equal(gridOf(S()).sashing.cornerstones, false, 'refused while locked');
    Q.store.setLocked(false);
    assert.deepEqual(Q.quiltEdits.applyChange(tick()), { applied: true });
    Q.store.setLocked(true);
    assert.deepEqual([Q.store.undo(), gridOf(S()).sashing.cornerstones], [{ applied: false, reason: 'locked' }, true], 'no undo while locked');
    Q.store.setLocked(false);
    assert.deepEqual([Q.store.undo(), gridOf(S()).sashing.cornerstones], [{ applied: true }, false], 'undone once unlocked');
  });

  storeTest('borders: Change sashing tells the quilter "Sashing changed — Ctrl+Z to undo"', () => {
    const S = openSashedNine();
    const c = Q.borders.changeSashing(S(), gridOf(S()).id, { width: 3, cornerstones: true, fabricId: undefined, cornerFabricId: undefined }, Q.store.uid);
    assert.equal(Q.quiltTools.doneText('changeSashing', c), 'Sashing changed — Ctrl+Z to undo');
    const lowered = Q.borders.changeSashing(S(), gridOf(S()).id, { width: 2.5, cornerstones: true, fabricId: undefined, cornerFabricId: undefined }, Q.store.uid);
    assert.equal(Q.quiltTools.doneText('changeSashing', lowered), 'Sashing changed. "Snap every" is now ½″ so pieces stay on the grid — Ctrl+Z undoes both');
  });

  test('borders: Remove sashing on a block grid closes the gaps and keeps the grid, and equals deleting every strip', () => {
    const state = sashedWithOwn(), before = JSON.stringify(state), strips = new Set(sashingPieces(state).map((p) => p.id));
    const c = Q.borders.removeSashing(state, gridOf(state).id);
    assert.equal(c.ok, true, c.message);
    const removed = fx.applied(state, c), [grid] = removed.layout.centre.grids;
    assert.deepEqual([grid.sashing, grid.id, grid.cells], [null, gridOf(state).id, gridOf(state).cells]);
    assert.deepEqual([removed.layout.centre.width, removed.layout.centre.height], [27, 27], 'the centre it filled shrinks with it');
    assert.deepEqual(removed.order, state.order.filter((id) => !strips.has(id)));
    assert.deepEqual(c.tree.blocks, state.blocks);
    assert.deepEqual(c.tree, Q.quiltEdits.removePieces(state, sashingPieces(state).map((p) => p.id)).tree);
    assert.equal(JSON.stringify(state), before);
    assert.equal(Q.borders.removeSashing.length, 2, 'it mints nothing, so it takes no uid');
    const base = nineByTwoWith(['beside', 30, 0]), sashed = fx.applied(base, ask(base, { width: 2, fabricId: 'cream' }));
    assert.deepEqual([fx.applied(sashed, Q.borders.removeSashing(sashed, gridOf(sashed).id)).layout.centre.width], [36], 'a grid that did not fill the centre leaves it');
  });

  test('borders: Remove sashing on a pieced grid returns the pieces to the centre, ids and order kept, and the centre follows', () => {
    const { state } = blocks(), sashed = fx.applied(state, ask(state));
    const c = Q.borders.removeSashing(sashed, gridOf(sashed).id), removed = fx.applied(sashed, c);
    assert.deepEqual(removed.layout, state.layout);
    assert.deepEqual([removed.order, removed.pieces], [state.order, state.pieces]);
    assert.deepEqual(c.tree, Q.quiltEdits.removePieces(sashed, sashingPieces(sashed).map((p) => p.id)).tree);
  });

  // The review, I3: with every block deleted the sashing keeps the grid; taking it off leaves a grid laying nothing, which
  // goes (§7.4), as a Delete of every strip takes it.
  test('borders: Remove sashing on a grid whose blocks were all deleted takes the grid away with its definition, as deleting every strip does', () => {
    const sashed = sashedNine(), parts = sashed.pieces.filter((p) => p.origin.kind === 'part').map((p) => p.id);
    const emptied = fx.applied(sashed, Q.quiltEdits.removePieces(sashed, parts));
    assert.ok(gridOf(emptied) && gridOf(emptied).sashing, 'the sashing still lays strips, so the grid stays');
    const c = Q.borders.removeSashing(emptied, gridOf(emptied).id);
    assert.equal(c.ok, true, c.message);
    assert.deepEqual([c.tree.layout.centre.grids, c.tree.blocks, c.tree.order], [[], [], []]);
    assert.deepEqual(c.tree, Q.quiltEdits.removePieces(emptied, sashingPieces(emptied).map((p) => p.id)).tree);
  });

  test("borders: Remove sashing and Unlink sashing refuse a grid the quilt lacks, and Remove one with no sashing", () => {
    const plainGrid = nineGrid();
    assert.equal(Q.borders.removeSashing(plainGrid, 'grd_none').ok, false);
    assert.deepEqual(Q.borders.removeSashing(plainGrid, gridOf(plainGrid).id), { ok: false, message: 'These blocks have no sashing: to put some between them, click Add sashing' });
  });

  test('borders: Unlink sashing dissolves the grid, and the line says what becomes plain pieces', () => {
    const state = sashedNine(), c = Q.borders.unlinkSashing(state, gridOf(state).id, ids());
    assert.equal(c.ok, true, c.message);
    assert.deepEqual([c.line, c.pieceIds], ['9 linked blocks and the sashing become plain pieces.', []]);
    assert.deepEqual([c.tree.layout.centre.grids, c.tree.layout.centre.pieces.length, c.tree.order], [[], 81 + 12 + 4, state.order]);
    assert.deepEqual(c.tree.layout.centre.pieces.map((p) => p.id).sort(), state.pieces.map((p) => p.id).sort());
    const alternate = sashedNine({ layout: 'alternate', plainFabricId: 'cream' });
    assert.equal(Q.borders.unlinkSashing(alternate, gridOf(alternate).id, ids()).line, '5 linked blocks, 4 plain blocks and the sashing become plain pieces.');
    const onPoint = nineGrid({ across: 3, down: 3, setting: 'onPoint', triangleFabricId: null });
    assert.equal(Q.borders.unlinkSashing(onPoint, gridOf(onPoint).id, ids()).line, '13 linked blocks and the setting triangles become plain pieces.');
    const { state: loose } = blocks(), pieced = fx.applied(loose, ask(loose)), unlinked = Q.borders.unlinkSashing(pieced, gridOf(pieced).id, ids());
    assert.equal(unlinked.line, 'The sashing and the pieces become plain pieces.');
    assert.deepEqual([fx.applied(pieced, unlinked).pieces.map((p) => p.id), unlinked.tree.layout.centre.grids], [pieced.pieces.map((p) => p.id), []]);
    const none = Q.borders.unlinkSashing(state, 'grd_none', ids());
    assert.equal(none.tree.layout, state.layout, 'no such grid, nothing to do');
    assert.deepEqual([none.unchanged, none.line], [true, '']);
  });

  // ---------------------------------------------------------------- Change, Remove and Unlink border (task 3.2)
  // plain()'s quilt with Fabric 2 (f2) in the library too, inside borders of these widths, innermost first, each in f1.
  function framed(...widths) {
    const uid = ids(), { state: start } = plain();
    let state = { ...start, fabrics: [...start.fabrics, fx.fabric('Fabric 2', 'f2')] };
    for (const width of widths) state = fx.applied(state, Q.borders.addBorder(state, { width, fabricId: 'f1' }, uid));
    return state;
  }
  // The strips border i lays, in laying order (left, right, top, bottom).
  const stripsOf = (state, i) => state.pieces.filter((p) => p.origin.node === 'border:' + i);
  // framed(4) with Fabric 2 on its left strip and a print placement on its right one.
  function framedWithOwn() {
    const state = framed(4), [left, right] = stripsOf(state, 0);
    const own = fx.applied(state, Q.quiltEdits.assignFabric(state, [left.id], 'f2'));
    return fx.applied(own, Q.quiltEdits.setFill(own, [right.id], { zoom: 2 }));
  }
  const BORDER_GONE = 'That border is no longer in the quilt';
  const BORDER_WIDTH = 'Border width: ½″ to 24″';
  const KEEP_BORDER = { width: undefined, fabricId: undefined };
  const changed = (state, i, answers) => Q.borders.changeBorder(state, i, { ...KEEP_BORDER, ...answers });

  test("borders: a wider border keeps its strips' ids and every fabric", () => {
    const state = framedWithOwn(), was = state.layout.borders[0], before = JSON.stringify(state);
    const c = changed(state, 0, { width: 6 });
    assert.equal(c.ok, true, c.message);
    const [border] = c.tree.layout.borders;
    assert.deepEqual([border.width, border.fabric, border.own], [6, 'f1', was.own], 'every strip keeps its id, fabric and print placement');
    assert.deepEqual([sizeOf(c), c.tree.layout.centre, c.tree.order, c.added], [{ width: 48, height: 60 }, state.layout.centre, state.order, []]);
    assert.deepEqual([c.line, c.pieceIds, 'layout' in c], ['', [], false], 'a new width is a layout change');
    const strip = (p) => [p.id, p.fabricId, p.fill];
    assert.deepEqual(stripsOf(fx.applied(state, c), 0).map(strip), stripsOf(state, 0).map(strip));
    assert.equal(JSON.stringify(state), before);
    assert.equal(Q.borders.changeBorder.length, 3, 'it mints nothing, so it takes no uid');
  });

  test('borders: Change border: a fabric goes to every strip and the line first counts those with their own; Mixed keeps them; a fabric alone is no layout change', () => {
    const state = framedWithOwn(), was = state.layout.borders[0];
    const plainOwn = Object.fromEntries(Object.entries(was.own).map(([key, entry]) => [key, { id: entry.id }]));
    for (const [fabricId, fabric] of [['f2', 'f2'], ['f1', 'f1'], [null, null], ['gone', null]]) {
      const c = changed(state, 0, { fabricId }), [border] = c.tree.layout.borders;
      assert.deepEqual([c.ok, c.layout, border.fabric, border.own, border.width], [true, false, fabric, plainOwn, 4], String(fabricId));
    }
    assert.equal(changed(state, 0, { fabricId: 'f2' }).line, '1 strip with its own fabric will take this one too.', 'the strip in Fabric 2 already has it');
    assert.equal(changed(state, 0, { fabricId: 'f1' }).line, '2 strips with their own fabric will take this one too.', 'f1');
    assert.equal(changed(state, 0, { fabricId: null }).line, '2 strips with their own fabric will lose it.', 'Choose later');
    const none = changed(state, 0, {});
    assert.deepEqual([none.ok, none.unchanged, none.line, none.pieceIds, none.layout], [true, true, 'No change yet', [], false]);
    assert.deepEqual([none.tree.layout === state.layout, none.tree.order === state.order], [true, true], 'the tree stays the same objects');
    assert.equal(changed(framed(4), 0, { width: 4, fabricId: 'f1' }).unchanged, true, "a border's own width and fabric change nothing");
    assert.equal('layout' in changed(state, 0, { width: 5, fabricId: 'f2' }), false, 'a width with a fabric is a layout change');
  });

  // The m4 review, M13: Choose later takes a strip's own fabric away and gives it none, so the line says it will lose it,
  // as Change blocks says of a plain block.
  test('borders: Change sashing and Change border with Choose later say a strip with its own fabric will lose it', () => {
    const sashed = sashedNine(), oneTeal = withTealOn(sashed, sashingPieces(sashed).filter(isStrip).slice(0, 1));
    assert.equal(alter(oneTeal, keeping(oneTeal, { fabricId: null })).line, '1 strip with its own fabric will lose it.', 'Change sashing');
    assert.equal(alter(oneTeal, keeping(oneTeal, { fabricId: 'navy' })).line, '1 strip with its own fabric will take this one too.', 'a fabric');
    const bordered = framed(4), [left] = stripsOf(bordered, 0), oneF2 = fx.applied(bordered, Q.quiltEdits.assignFabric(bordered, [left.id], 'f2'));
    assert.equal(changed(oneF2, 0, { fabricId: null }).line, '1 strip with its own fabric will lose it.', 'Change border');
    assert.equal(changed(oneF2, 0, { fabricId: 'f1' }).line, '1 strip with its own fabric will take this one too.', 'a fabric');
  });

  test('borders: Change border refuses a typed width outside ½″ to 24″, a quilt past the limit, and a border the quilt lacks', () => {
    const state = framed(4);
    for (const width of [25, 0.25, null]) assert.deepEqual(changed(state, 0, { width }), { ok: false, message: BORDER_WIDTH }, String(width));
    assert.deepEqual(changed(state, 1, {}), { ok: false, message: BORDER_GONE });
    const empty = fx.design(fx.state({ quilt: { width: 380, height: 380 } })), big = fx.applied(empty, Q.borders.addBorder(empty, { width: 4, fabricId: null }, ids()));
    assert.deepEqual(changed(big, 0, { width: 12 }), Q.borders.tooBig(404, 404));
  });

  test('borders: Change border: a width that needs a finer Snap lowers it, and a fabric alone leaves it', () => {
    const state = framed(4), snapped = (snapStep) => ({ ...state, quilt: { ...state.quilt, snapStep } });
    assert.deepEqual(changed(snapped(1), 0, { width: 2.5 }).quilt, { snapStep: 0.5 });
    assert.deepEqual(changed(snapped(1), 0, { width: 3 }).quilt, {});
    assert.deepEqual(changed(snapped(4), 0, { fabricId: 'f2' }).quilt, {});
  });

  // Resize scales a border freely, and the ½″ to 24″ range is for a width typed in the dialog (§9.2).
  test('borders: Change border: a width Resize took outside ½″ to 24″ stays, and a fabric applies', () => {
    const state = framed(4), resized = fx.applied(state, Q.resizeDesign.resize(state, 5)), { width } = resized.layout.borders[0];
    assert.ok(width < 0.5, `5″ scales the border to ${width}″`);
    assert.deepEqual([changed(resized, 0, {}).unchanged, changed(resized, 0, {}).line], [true, 'No change yet']);
    const f2 = changed(resized, 0, { fabricId: 'f2' });
    assert.deepEqual([f2.ok, f2.layout, f2.tree.layout.borders[0].width], [true, false, width]);
    assert.deepEqual(changed(resized, 0, { width: width + 0.01 }), { ok: false, message: BORDER_WIDTH }, 'a new width keeps to the range');
  });

  // The milestone 3 review, M1: a width is stored to 0.0001″, as Resize stores one, so the view's rounding once per
  // border and the centre's frame agree.
  test('borders: Add border and Change border store a width to 0.0001″, and a width typed again that rounds the same is no change', () => {
    const state = framed(2 + 3 / 32), [border] = state.layout.borders;
    assert.equal(border.width, 2.0938);
    const c = changed(state, 0, { width: 3 + 7 / 32 });
    assert.deepEqual([c.ok, c.tree.layout.borders[0].width, sizeOf(c)], [true, 3.2188, { width: 42.4376, height: 54.4376 }]);
    assert.deepEqual([changed(state, 0, { width: 2 + 3 / 32 }).unchanged, changed(state, 0, { width: 2 + 3 / 32 }).line], [true, 'No change yet']);
  });

  test('borders: Remove this border shrinks the quilt by twice its width', () => {
    const state = framed(4, 2), inner = stripsOf(state, 0).map((p) => p.id), before = JSON.stringify(state);
    const c = Q.borders.removeBorder(state, 0);
    assert.equal(c.ok, true, c.message);
    assert.deepEqual([Q.layout.quiltSize(state.layout), sizeOf(c)], [{ width: 48, height: 60 }, { width: 40, height: 52 }]);
    assert.deepEqual(c.tree.layout.borders, [state.layout.borders[1]]);
    assert.equal(c.tree.layout.centre, state.layout.centre, 'the centre and everything in it stay');
    assert.deepEqual(c.tree.order, state.order.filter((id) => !inner.includes(id)));
    assert.deepEqual(stripsOf(fx.applied(state, c), 0).map((p) => p.id), stripsOf(state, 1).map((p) => p.id), 'the outer border is the only one left');
    assert.deepEqual(Q.borders.removeBorder(state, 2), { ok: false, message: BORDER_GONE });
    assert.equal(Q.borders.removeBorder.length, 2, 'it mints nothing, so it takes no uid');
    assert.equal(JSON.stringify(state), before);
  });

  // The milestone 3 review, M4: a loose piece stays where the centre's frame puts it, so one that lay on a border the
  // quilt loses reaches outside it after; the change names those pieces, as the quilt check then does, and none other.
  test('borders: Remove this border names the pieces it leaves reaching outside the quilt, and not those outside already', () => {
    const state = framed(3, 2), sq = state.shapes.find((s) => !s.layout);
    const square = (id, x, y) => fx.piece(sq, { id, x, y });
    const loose = withLoose(state, [square('onInner', -1.5, 10), square('onOuter', 20, -3.5), square('inside', 10, 10), square('out', -6.5, 10)]);
    assert.deepEqual(outsideChecks(loose).map((check) => check.pieceIds), [['out']], 'one piece outside before');
    const inner = Q.borders.removeBorder(loose, 0), outer = Q.borders.removeBorder(loose, 1);
    assert.deepEqual([inner.pieceIds, outer.pieceIds], [['onInner', 'onOuter'], ['onOuter']]);
    assert.deepEqual(outsideChecks(fx.applied(loose, inner)).map((check) => check.pieceIds), [['onInner', 'onOuter', 'out']], 'as the quilt check names them after');
    assert.deepEqual(Q.borders.removeBorder(state, 0).pieceIds, [], 'none on a quilt of pieces inside its centre');
  });

  // The measure of Remove border on a big quilt: it measured the quilt as it is whether or not anything left it. It is
  // measured only to say which pieces did not reach outside before, so when none reaches outside after, it is not.
  test('borders: Remove this border measures the quilt as it was only when a piece reaches outside the one it leaves', () => {
    const state = framed(3, 2), sq = state.shapes.find((s) => !s.layout);
    const none = measuring(() => Q.borders.removeBorder(state, 0));
    assert.deepEqual([none.result.pieceIds, none.calls], [[], 1], 'the new view alone');
    const loose = withLoose(state, [fx.piece(sq, { id: 'onInner', x: -1.5, y: 10 })]);
    const some = measuring(() => Q.borders.removeBorder(loose, 0));
    assert.deepEqual([some.result.pieceIds, some.calls], [['onInner'], 2], 'the new view, then the old quilt');
  });

  test("borders: deleting all four strips is that border's Remove", () => {
    const state = framed(4, 2), outer = stripsOf(state, 1).map((p) => p.id);
    assert.deepEqual(Q.quiltEdits.removePieces(state, outer.slice(1)), { ok: false, message: BORDER_STAYS, pieceIds: outer.slice(1) }, 'three strips of four cannot go');
    const c = Q.quiltEdits.removePieces(state, outer);
    assert.equal(c.ok, true, c.message);
    assert.deepEqual(c.tree, Q.borders.removeBorder(state, 1).tree);
    const both = Q.quiltEdits.removePieces(state, [...stripsOf(state, 0), ...stripsOf(state, 1)].map((p) => p.id));
    assert.deepEqual([both.tree.layout.borders, both.tree.layout.centre, both.tree.order], [[], state.layout.centre, state.layout.centre.pieces.map((p) => p.id)]);
  });

  test('borders: Select all then Delete empties a bordered quilt, its grids and borders with it', () => {
    const state = withBorder(withBorder(nineGrid(), 3), 2), c = Q.quiltEdits.removePieces(state, state.pieces.map((p) => p.id));
    assert.equal(c.ok, true, c.message);
    assert.deepEqual([c.tree.blocks, c.tree.layout.borders, c.tree.layout.centre.grids, c.tree.layout.centre.pieces, c.tree.order], [[], [], [], [], []]);
  });

  test("borders: a border strip with other pieces refuses in words that send the quilter to the Quilt panel, and only one border's strips offer its Change", () => {
    const state = framed(4, 2), [inner] = stripsOf(state, 0), [outer] = stripsOf(state, 1), square = state.pieces.find((p) => p.origin.kind === 'loose');
    const reached = BORDER_STAYS + ' in the Quilt panel';
    assert.deepEqual(Q.quiltEdits.moveBy(state, [inner.id, square.id], 1, 0), { ok: false, message: reached, pieceIds: [inner.id] });
    assert.deepEqual(Q.quiltEdits.moveBy(state, [inner.id, outer.id], 1, 0), { ok: false, message: reached, pieceIds: [inner.id, outer.id] });
    assert.deepEqual(Q.quiltEdits.removePieces(state, [...stripsOf(state, 0).map((p) => p.id), outer.id]),
      { ok: false, message: reached, pieceIds: [outer.id] }, 'a whole border and one strip of another');
    assert.deepEqual(Q.quiltEdits.changeableNode(state, stripsOf(state, 1).map((p) => p.id)), { kind: 'border', node: 'border:1' });
    assert.equal(Q.quiltEdits.changeableNode(state, [inner.id, outer.id]), null, 'strips of two borders');
    assert.equal(Q.quiltEdits.changeableNode(state, [inner.id, square.id]), null, 'a border strip and a loose piece');
  });

  test('borders: Unlink border takes every border inside it, with "Borders 1 to 3 become plain pieces"; the centre grows and nothing moves on the quilt', () => {
    const uid = ids();
    let state = nineByTwoWith(['beside', 30, 0]);
    for (const width of [1.3, 2.15, 0.75, 3]) state = fx.applied(state, Q.borders.addBorder(state, { width, fabricId: 'cream' }, uid));
    const navyStrip = stripsOf(state, 1)[2];
    state = fx.applied(state, Q.quiltEdits.assignFabric(state, [navyStrip.id], 'navy'));
    const c = Q.borders.unlinkBorder(state, 2, uid);
    assert.equal(c.ok, true, c.message);
    assert.deepEqual([c.line, c.pieceIds], ['Borders 1 to 3 become plain pieces.', []]);
    const after = fx.applied(state, c), was = new Map(state.pieces.map((p) => [p.id, p]));
    assert.deepEqual(after.pieces.map((p) => edges(box(after, p))), after.pieces.map((p) => edges(box(state, was.get(p.id)))), 'nothing moves on the quilt');
    assert.deepEqual([after.pieces.length, c.tree.order], [state.pieces.length, state.order]);
    assert.deepEqual([c.tree.layout.borders, sizeOf(c)], [state.layout.borders.slice(3), Q.layout.quiltSize(state.layout)]);
    const { centre } = c.tree.layout, grown = Q.layout.quiltSize({ centre: state.layout.centre, borders: state.layout.borders.slice(0, 3) });
    assert.deepEqual([centre.width, centre.height], [grown.width, grown.height], 'the centre grows by twice the inner borders');
    assert.deepEqual([centre.grids[0].left, centre.grids[0].top], [4.2, 4.2], 'the grid moves in the centre by their widths');
    const freedIds = new Set([0, 1, 2].flatMap((i) => stripsOf(state, i).map((p) => p.id))), freed = after.pieces.filter((p) => freedIds.has(p.id));
    assert.deepEqual([freed.length, freed.every((p) => p.origin.kind === 'loose')], [12, true], 'their strips are plain pieces now');
    const kept = (p) => [p.id, p.fabricId, p.fill, p.rotation];
    assert.deepEqual(freed.map(kept), freed.map((p) => kept(was.get(p.id))), 'each keeps its id, fabric and print placement');
    assert.equal(after.pieces.find((p) => p.id === navyStrip.id).fabricId, 'navy');
    assert.ok(c.shapes.length > 0 && c.shapes.every((s) => !s.layout && s.type === 'rectangle' && s.name.startsWith('Border ')),
      'their shapes join the library, named for what they were');
    assert.deepEqual(stripsOf(after, 0).map((p) => p.id), stripsOf(state, 3).map((p) => p.id), 'the outer border stays');
  });

  test('borders: Unlink border names the borders it takes, and a border the quilt lacks takes nothing', () => {
    const line = (state, i) => Q.borders.unlinkBorder(state, i, ids()).line;
    assert.equal(line(framed(4), 0), 'The border becomes plain pieces.');
    const two = framed(4, 2), none = Q.borders.unlinkBorder(two, 2, ids());
    assert.deepEqual([line(two, 0), line(two, 1)], ['The inner border becomes plain pieces.', 'Borders 1 and 2 become plain pieces.']);
    assert.deepEqual([none.unchanged, none.line, none.tree.layout === two.layout], [true, '', true]);
  });

  // §11 row 5 keeps at most Q.layout.MAX_BORDERS on open; the plan's call 10 set it at 20, and Add border keeps to it.
  test('borders: more than 20 borders: Add border is refused, by the line too', () => {
    const uid = ids();
    let state = fx.design(fx.state({ quilt: { width: 10, height: 10 } }));
    for (let i = 0; i < Q.layout.MAX_BORDERS; i++) state = fx.applied(state, Q.borders.addBorder(state, { width: 0.5, fabricId: null }, uid));
    assert.deepEqual([state.layout.borders.length, state.pieces.length], [20, 80]);
    const refusal = 'That would make 21 borders: the most a quilt can hold is 20';
    assert.deepEqual(Q.borders.addBorder(state, { width: 1, fabricId: null }, uid), { ok: false, message: refusal });
    assert.equal(Q.quiltTools.borderText(state, '1'), refusal);
  });

  // The task 3.1 report: a view piece's node names a border only as "border:" and a whole number, which no grid id can
  // be, since a grid id is an identifier (Q.geo.isIdentifier, §11 row 7).
  test('borders: only "border:" and a whole number name a border node', () => {
    const named = ['border:0', 'border:19', 'border:', 'border:01', 'border:1x', 'border:-1', 'border: 1', 'grd1', 'centre', undefined];
    assert.deepEqual(named.map(Q.layout.borderIndexOf), [0, 19, -1, -1, -1, -1, -1, -1, -1, -1]);
  });

  // The same report's name clash: a damaged file whose grid id is "border:0" is opened with a new grid id (§11 row 7),
  // so its sashing strips are read as sashing, never as that border's strips.
  test('borders: a file whose grid id is "border:0" opens with a new id, its sashing read as sashing and its border as the border', () => {
    const state = withBorder(sashedNine(), 2), layout = { ...state.layout, centre: { ...state.layout.centre, grids: [{ ...gridOf(state), id: 'border:0' }] } };
    const file = JSON.parse(Q.store.exportProjectFile({ ...state, layout }));
    const read = Q.layoutChecks.readTree(file, Q.layout.libraryOf(state.shapes), { ...Q.store.NO_REPAIRS });
    assert.ok(read.ok, String(read.error));
    const opened = fx.fromTree(read.tree, { shapes: read.shapes, fabrics: read.fabrics }), gridId = gridOf(opened).id;
    assert.ok(gridId !== 'border:0' && Q.geo.isIdentifier(gridId), gridId);
    const sashingStrip = opened.pieces.find((p) => p.origin.node === gridId && p.origin.kind === 'strip'), [borderStrip] = stripsOf(opened, 0);
    assert.deepEqual(Q.quiltEdits.changeableNode(opened, [sashingStrip.id]), { kind: 'sashing', node: gridId });
    assert.deepEqual(Q.quiltEdits.moveBy(opened, [sashingStrip.id], 1, 0), { ok: false, message: SASHING_STAYS, pieceIds: [sashingStrip.id] });
    assert.deepEqual(Q.quiltEdits.changeableNode(opened, [borderStrip.id]), { kind: 'border', node: 'border:0' });
  });

  // The test page's store holding NINE inside a 2″ border in Cream (one undo step), its snap step 1.
  function openBorderedNine() {
    const nine = fx.nine();
    Q.store.importProjectFile(JSON.stringify(fx.projectFile({ ...nine, quilt: { ...nine.quilt, snapStep: 1 } })));
    assert.deepEqual(Q.quiltEdits.applyChange(Q.borders.addBorder(Q.store.state, { width: 2, fabricId: 'cream' }, Q.store.uid)), { applied: true });
    return () => Q.store.state;
  }

  storeTest('borders: Change border, Remove this border and Unlink are each one undo step, and the width takes back the lowered Snap with it', () => {
    const S = openBorderedNine(), before = S().layout;
    assert.deepEqual(Q.quiltEdits.applyChange(changed(S(), 0, { width: 2.5 })), { applied: true });
    assert.deepEqual([S().layout.borders[0].width, S().quilt.snapStep], [2.5, 0.5]);
    assert.deepEqual(Q.store.undo(), { applied: true });
    assert.deepEqual([S().layout, S().quilt.snapStep], [before, 1]);
    for (const propose of [() => Q.borders.removeBorder(S(), 0), () => Q.borders.unlinkBorder(S(), 0, Q.store.uid)]) {
      const change = propose();
      assert.deepEqual([Q.quiltEdits.applyChange(change), S().layout.borders], [{ applied: true }, []]);
      assert.deepEqual(Q.store.undo(), { applied: true });
      assert.equal(Q.quiltEdits.applyChange(change).reason, 'stale', 'undo invalidates old edits');
      assert.deepEqual(S().layout, before);
    }
  });

  storeTest('borders: Change border: a fabric alone applies while the layout is locked, and a width or Remove does not', () => {
    const S = openBorderedNine();
    Q.store.setLocked(true);
    assert.deepEqual(Q.quiltEdits.applyChange(changed(S(), 0, { fabricId: 'navy' })), { applied: true });
    assert.equal(S().layout.borders[0].fabric, 'navy');
    assert.deepEqual(Q.quiltEdits.applyChange(changed(S(), 0, { width: 3 })), { applied: false, reason: 'locked' });
    assert.deepEqual(Q.quiltEdits.applyChange(Q.borders.removeBorder(S(), 0)), { applied: false, reason: 'locked' });
    assert.deepEqual(S().layout.borders.map((border) => border.width), [2]);
  });

  // ================================================================ R18c: 45° Mitred borders
  test('mitred border: lays four 45° trapezoid strips with zero overlaps or gaps, toggles cleanly, and unlinks in place', () => {
    const sq12 = fx.shape('square', { size: 12 }, 'sq12');
    const base = fx.design(fx.state({
      shapes: [sq12],
      fabrics: [fx.fabric('Navy', 'navy'), fx.fabric('Cream', 'cream')],
      quilt: { width: 12, height: 24 },
      pieces: [fx.at(sq12, 0, 0, { id: 'topSq', fabricId: 'navy' }), fx.at(sq12, 0, 12, { id: 'botSq', fabricId: 'navy' })],
    }));

    const add = Q.borders.addBorder(base, { width: 3, fabricId: 'cream', mitred: true }, ids());
    assert.equal(add.ok, true, add.message);
    assert.equal(add.tree.layout.borders[0].mitred, true);
    const mitredState = fx.applied(base, add);
    assert.deepEqual([mitredState.quilt.width, mitredState.quilt.height, mitredState.pieces.length], [18, 30, 6]);

    const strips = mitredState.pieces.filter((p) => p.origin && p.origin.node === 'border:0');
    assert.deepEqual(strips.map((p) => [p.origin.slot, p.rotation]), [['left', 90], ['right', 270], ['top', 180], ['bottom', 0]]);
    for (const strip of strips) {
      const shape = mitredState.shapes.find((s) => s.id === strip.shapeId);
      assert.equal(shape.type, 'trapezoid');
      assert.equal(shape.name.startsWith('Mitred border '), true);
    }
    assert.deepEqual(
      Q.quiltChecks.run(mitredState, Q.cutPlan.settings(mitredState.quilt)).filter(Boolean),
      [],
      'zero overlaps or uncovered gaps at 45° corners'
    );

    // No-op when mitred is unchanged
    const same = Q.borders.changeBorder(mitredState, 0, { width: 3, fabricId: undefined, mitred: true });
    assert.deepEqual([same.ok, same.unchanged, same.line], [true, true, 'No change yet']);

    // Toggling mitred is a layout change (not layout: false), so Q.quiltEdits.applyChange refuses it when locked
    const mitreChange = Q.borders.changeBorder(mitredState, 0, { width: 3, fabricId: undefined, mitred: false });
    assert.equal(mitreChange.ok, true);
    assert.equal(mitreChange.layout === false, false, 'mitre toggle is a layout mutation');
    const fabricOnlyMitre = Q.borders.changeBorder(mitredState, 0, { width: 3, fabricId: 'navy', mitred: true });
    assert.equal(fabricOnlyMitre.layout, false, 'fabric-only change on mitred border stays allowed when locked');

    // Override one strip's fabric, then toggle mitred off -> preserves slot IDs and per-strip fabric override
    const leftId = strips[0].id;
    const customStripState = fx.applied(mitredState, Q.quiltEdits.assignFabric(mitredState, [leftId], 'navy'));
    const toButted = Q.borders.changeBorder(customStripState, 0, { width: 3, fabricId: undefined, mitred: false });
    assert.equal(toButted.ok, true);
    assert.equal('mitred' in toButted.tree.layout.borders[0], false);
    const buttedState = fx.applied(customStripState, toButted);
    assert.equal(buttedState.pieces.find((p) => p.id === leftId).fabricId, 'navy', 'per-strip fabric override preserved across mitre toggle');
    assert.deepEqual(Q.quiltChecks.run(buttedState, Q.cutPlan.settings(buttedState.quilt)).filter(Boolean), []);

    // Unlink mitred border promotes Mitred border trapezoid shapes to library without moving any corner
    const cornersOf = (st) => st.pieces.map((p) => [p.id, Q.geo.pieceWorldPoints(p, st.shapes.find((s) => s.id === p.shapeId))]);
    const unlinked = fx.applied(mitredState, Q.borders.unlinkBorder(mitredState, 0, ids()));
    assert.equal(unlinked.layout.borders.length, 0);
    assert.equal(unlinked.shapes.some((s) => s.layout), false, 'all border shapes promoted to library');
    assert.deepEqual(cornersOf(unlinked), cornersOf(mitredState), 'every unlinked mitred border vertex stays in place');
  });

  test('mitred border: multi-border mitred and butted combinations toggle independently and unlink outer with inner', () => {
    const sq12 = fx.shape('square', { size: 12 }, 'sq12');
    const base = fx.design(fx.state({
      shapes: [sq12],
      fabrics: [fx.fabric('Navy', 'navy'), fx.fabric('Cream', 'cream')],
      quilt: { width: 12, height: 24 },
      pieces: [fx.at(sq12, 0, 0, { id: 'topSq', fabricId: 'navy' }), fx.at(sq12, 0, 12, { id: 'botSq', fabricId: 'navy' })],
    }));
    const gen = ids();
    const innerButted = fx.applied(base, Q.borders.addBorder(base, { width: 2, fabricId: 'cream', mitred: false }, gen));
    const both = fx.applied(innerButted, Q.borders.addBorder(innerButted, { width: 3, fabricId: 'navy', mitred: true }, gen));
    assert.deepEqual([both.quilt.width, both.quilt.height, both.layout.borders.length], [22, 34, 2]);
    assert.deepEqual(both.layout.borders.map((b) => b.mitred === true), [false, true]);
    assert.deepEqual(Q.quiltChecks.run(both, Q.cutPlan.settings(both.quilt)).filter(Boolean), []);

    // Toggle inner to mitred -> outer stays mitred; toggle outer to butted -> inner stays mitred.
    const bothMitred = fx.applied(both, Q.borders.changeBorder(both, 0, { mitred: true }));
    assert.deepEqual(bothMitred.layout.borders.map((b) => b.mitred === true), [true, true]);
    assert.deepEqual(Q.quiltChecks.run(bothMitred, Q.cutPlan.settings(bothMitred.quilt)).filter(Boolean), []);
    const innerMitredOnly = fx.applied(bothMitred, Q.borders.changeBorder(bothMitred, 1, { mitred: false }));
    assert.deepEqual(innerMitredOnly.layout.borders.map((b) => b.mitred === true), [true, false]);
    assert.deepEqual(Q.quiltChecks.run(innerMitredOnly, Q.cutPlan.settings(innerMitredOnly.quilt)).filter(Boolean), []);

    // Unlink outer (index 1) takes inner (index 0) too without moving any corner.
    const cornersOf = (st) => st.pieces.map((p) => [p.id, Q.geo.pieceWorldPoints(p, st.shapes.find((s) => s.id === p.shapeId))]);
    const unlinkChange = Q.borders.unlinkBorder(both, 1, gen);
    assert.equal(unlinkChange.line, 'Borders 1 and 2 become plain pieces.');
    const unlinked = fx.applied(both, unlinkChange);
    assert.deepEqual([unlinked.layout.borders.length, unlinked.quilt.width, unlinked.quilt.height], [0, 22, 34]);
    assert.deepEqual(cornersOf(unlinked), cornersOf(both), 'every unlinked vertex stays in place');
  });

  test('mitred border: unlinking promotes trapezoids without mitredBorder flag so they cut as templates', () => {
    const sq12 = fx.shape('square', { size: 12 }, 'sq12');
    const base = fx.design(fx.state({
      shapes: [sq12],
      fabrics: [fx.fabric('Navy', 'navy')],
      quilt: { width: 12, height: 12 },
      pieces: [fx.at(sq12, 0, 0, { id: 'c1', fabricId: 'navy' })],
    }));
    const mitredState = fx.applied(base, Q.borders.addBorder(base, { width: 2, fabricId: 'navy', mitred: true }, ids()));
    const laidShape = mitredState.shapes.find((s) => s.layout);
    assert.equal(laidShape.mitredBorder, true);
    assert.equal(Q.cutPlan.recipeFor(laidShape, 1, 0.25).mitredBorder, true, 'laid mitred border cuts as rotary strip');

    const unlinked = fx.applied(mitredState, Q.borders.unlinkBorder(mitredState, 0, ids()));
    const promoted = unlinked.shapes.filter((s) => s.type === 'trapezoid');
    assert.ok(promoted.length > 0, 'promoted trapezoid shapes exist in library');
    for (const shape of promoted) {
      assert.equal('mitredBorder' in shape, false, 'promoted library trapezoid has no mitredBorder flag');
      assert.equal('layout' in shape, false);
      assert.equal(Q.cutPlan.recipeFor(shape, 1, 0.25).kind, 'template', 'promoted trapezoid cuts as a template');
    }
  });

  storeTest('mitred border: locked layout refuses mitred toggle while fabric-only change applies and keeps mitred: true', () => {
    const nine = fx.nine();
    Q.store.importProjectFile(JSON.stringify(fx.projectFile(nine)));
    const S = () => Q.store.state;
    assert.deepEqual(
      Q.quiltEdits.applyChange(Q.borders.addBorder(S(), { width: 2, fabricId: 'cream', mitred: true }, Q.store.uid)),
      { applied: true }
    );
    assert.equal(S().layout.borders[0].mitred, true);
    Q.store.setLocked(true);
    assert.deepEqual(
      Q.quiltEdits.applyChange(Q.borders.changeBorder(S(), 0, { mitred: false })),
      { applied: false, reason: 'locked' }
    );
    assert.equal(S().layout.borders[0].mitred, true, 'mitred stays true after locked refusal');
    assert.deepEqual(
      Q.quiltEdits.applyChange(Q.borders.changeBorder(S(), 0, { fabricId: 'navy' })),
      { applied: true }
    );
    assert.deepEqual([S().layout.borders[0].fabric, S().layout.borders[0].mitred], ['navy', true]);
  });

  storeTest('diagonalJoin border (R20): addBorder, changeBorder, layout lock, and round-trip omit false and preserve true', () => {
    const nine = fx.nine();
    Q.store.importProjectFile(JSON.stringify(fx.projectFile(nine)));
    const S = () => Q.store.state;
    assert.deepEqual(
      Q.quiltEdits.applyChange(Q.borders.addBorder(S(), { width: 3, fabricId: 'cream', mitred: true, diagonalJoin: true }, Q.store.uid)),
      { applied: true }
    );
    assert.deepEqual([S().layout.borders[0].mitred, S().layout.borders[0].diagonalJoin], [true, true]);
    const laidShape = S().shapes.find((s) => s.layout);
    assert.equal(laidShape.diagonalJoin, true);

    // Locked layout refuses toggling diagonalJoin while allowing fabric-only change.
    Q.store.setLocked(true);
    assert.deepEqual(
      Q.quiltEdits.applyChange(Q.borders.changeBorder(S(), 0, { diagonalJoin: false })),
      { applied: false, reason: 'locked' }
    );
    assert.equal(S().layout.borders[0].diagonalJoin, true);
    assert.deepEqual(
      Q.quiltEdits.applyChange(Q.borders.changeBorder(S(), 0, { fabricId: 'navy' })),
      { applied: true }
    );
    assert.deepEqual([S().layout.borders[0].fabric, S().layout.borders[0].diagonalJoin], ['navy', true]);

    // Unlock and untick diagonalJoin -> property is omitted cleanly from the border record.
    Q.store.setLocked(false);
    assert.deepEqual(
      Q.quiltEdits.applyChange(Q.borders.changeBorder(S(), 0, { diagonalJoin: false })),
      { applied: true }
    );
    assert.equal('diagonalJoin' in S().layout.borders[0], false);
  });
})();
