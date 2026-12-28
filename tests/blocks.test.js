/* Q.blocks, linked blocks (js/blocks.js): definitions, placements and placed blocks. Lengths are in inches. */
(function () {
  'use strict';

  const B = () => Q.blocks;
  const ids = (pieces) => pieces.map((p) => p.id);
  const spot = (p) => [p.x, p.y];

  // The 9 × 9 definition blk_9p made from NINE's pieces, its box measured from (0, 0).
  const nineDefinition = (state) => B().definitionFrom(state.pieces, Q.borders.piecesBox(state), { id: 'blk_9p', name: 'Nine Patch' });

  // ---------------------------------------------------------------- definitions and placements

  test('blocks: a part reads a missing flip as 1 and a scale it cannot use as 1, as the drawing does', () => {
    const state = fx.nine();
    const old = { ...state.pieces[0], flipX: undefined, flipY: undefined, scale: 0 };
    const [part] = B().definitionFrom([old], { minX: 0, minY: 0, w: 3, h: 3 }, { id: 'blk', name: 'Block 1' }).parts;
    assert.deepEqual([part.flipX, part.flipY, part.scale], [1, 1, 1]);
  });

  // A 9 × 9 definition holding only p1, a 3″ square at (1.5, 1.5).
  const corner = () => ({ id: 'blk_9p', name: 'Nine Patch', width: 9, height: 9,
    parts: [{ id: 'p1', shapeId: 'sq3', x: 1.5, y: 1.5, rotation: 0, flipX: 1, flipY: 1, scale: 1 }] });
  const at = (over) => ({ x: 13.5, y: 4.5, rotation: 0, flipX: 1, flipY: 1, ...over });

  test('blocks: a part laid at a placement', () => {
    const d = corner(), [p1] = d.parts;
    assert.deepEqual(B().lay(d, p1, at({})), { shapeId: 'sq3', x: 10.5, y: 1.5, rotation: 0, flipX: 1, flipY: 1, scale: 1 });
    assert.deepEqual(B().lay(d, p1, at({ rotation: 90 })), { shapeId: 'sq3', x: 16.5, y: 1.5, rotation: 90, flipX: 1, flipY: 1, scale: 1 });
    assert.deepEqual(B().lay(d, p1, at({ flipX: -1 })), { shapeId: 'sq3', x: 16.5, y: 1.5, rotation: 0, flipX: -1, flipY: 1, scale: 1 });
  });

  test('blocks: the placement read back from any piece', () => {
    const part = { id: 'p2', shapeId: 'sq3', x: 4.5, y: 1.5, rotation: 90, flipX: -1, flipY: 1, scale: 1 };
    const d = { ...corner(), parts: [part] };
    for (const rotation of [0, 90, 180, 270]) {
      for (const flipX of [1, -1]) {
        for (const flipY of [1, -1]) {
          const placement = { x: 20.5, y: 13.5, rotation, flipX, flipY }, note = JSON.stringify(placement);
          const got = B().placementOf(d, part, { id: 'x', ...B().lay(d, part, placement) });
          assert.near(got.x, 20.5, 1e-9, note);
          assert.near(got.y, 13.5, 1e-9, note);
          assert.near(got.rotation, rotation, 1e-9, note);
          assert.deepEqual([got.flipX, got.flipY], [flipX, flipY], note);
        }
      }
    }
  });

  // ---------------------------------------------------------------- placed blocks

  test('blocks: the limits and tolerances', () => {
    assert.deepEqual(B().LIMITS, { definitions: 500, parts: 5000, side: 1000, nameLength: 60 });
    assert.ok(Object.isFrozen(B().LIMITS));
    assert.deepEqual([B().NEAR, B().NEAR_ANGLE], [0.01, 0.01]);
  });

  // ---------------------------------------------------------------- Repeat and Unlink (D3a-3)
  let made = 0;
  const uid = (prefix) => prefix + '_r' + ++made;
  const isEveryBlockIntact = (state) => [...B().placedBlocks(state).values()].every((b) => B().isIntact(b.definition, b.pieces));

  // The Repeat dialog's name box shows the default name before Repeat runs (D3a-4), so the rule is exported.
  test('blocks: the next block name follows the largest Block number', () => {
    const quilt = { width: 36, height: 36, blocks: [{ id: 'd1', name: 'Block 4' }, { id: 'd2', name: 'Star' }] };
    assert.equal(B().nextBlockName(quilt), 'Block 5');
    assert.equal(B().nextBlockName({ width: 36, height: 36 }), 'Block 1', 'none yet');
  });

  // ---------------------------------------------------------------- D3a fix wave
  test('blocks: linkedFile takes an edit that changes the data in place or gives new data back', () => {
    assert.equal(JSON.parse(fx.linkedFile((data) => ({ ...data, name: 'Given back' }))).name, 'Given back');
    assert.equal(JSON.parse(fx.linkedFile((data) => { data.name = 'In place'; })).name, 'In place');
    assert.equal(JSON.parse(fx.linkedFile()).name, 'A quilt.blocks');
  });

  // NINE with one more piece, odd, on a shape Repeat cannot read: one the library lacks, no shape at all, or a shape the
  // open keeps whose outline cannot be read (three points in a line).
  function nineAndAnUnreadablePiece(kind, dx = 0, dy = 0) {
    const nine = fx.nine(dx, dy), flat = fx.custom([[0, 0], [3, 0], [6, 0]], 'Flat', 'flat');
    const shapeId = { missing: 'shp_gone', none: null, flat: 'flat' }[kind];
    const odd = { ...fx.piece(flat, { id: 'odd', x: 4.5, y: 4.5 }), shapeId };
    return fx.state({ ...nine, shapes: kind === 'flat' ? [...nine.shapes, flat] : nine.shapes, pieces: [...nine.pieces, odd] });
  }

  test.timed('blocks: Repeat rejects 4,000 pieces with distinct unreadable shapes', () => {
    const shapes = fx.many(4000, (i) => fx.custom([[0, 0], [1, 0], [2, 0]], 'Flat', 'flat' + i));
    const state = fx.design(fx.state({ shapes, pieces: shapes.map((shape, i) => fx.piece(shape, { id: 'f' + i, x: i })) }));
    const result = test.measure('hasRepeatablePiece', () => B().hasRepeatablePiece(state, state.pieces));
    assert.equal(result, false);
  });

  // ---------------------------------------------------------------- layouts in the Repeat dialog (D3b-1)
  // ARROW: NINE with its first square n1 cut as a 3″ half-square triangle (shape hst3) at rotation 0, so a turn or a
  // mirror shows: a 9″ × 9″ block in a 36″ × 36″ quilt.
  const ARROW = (() => {
    const nine = fx.nine(), hst3 = fx.shape('hst', { size: 3 }, 'hst3');
    return { ...nine, shapes: [...nine.shapes, hst3], pieces: [{ ...nine.pieces[0], shapeId: 'hst3' }, ...nine.pieces.slice(1)] };
  })();
  // SQUARES_400: a 20″ block of 400 one-inch squares (shape sq1), 20 across and 20 down from (0, 0).
  const SQUARES_400 = (() => {
    const sq1 = fx.shape('square', { size: 1 }, 'sq1');
    return fx.state({ shapes: [sq1], pieces: fx.many(400, (i) => fx.piece(sq1, { id: 'q' + i, x: 0.5 + (i % 20), y: 0.5 + Math.floor(i / 20) })) });
  })();
  const laidAs = (state, across, down, layout, plainFabricId = null) =>
    B().repeat(state, ids(state.pieces), { name: '', across, down, layout, plainFabricId }, uid);
  // Each placed block's placement, read from its first part's piece, by placed id.
  const placementsOf = (state) => Object.fromEntries([...B().placedBlocks(state).values()]
    .map(({ definition, placedId, pieces }) => [placedId, B().placementOf(definition, definition.parts[0], pieces[0])]));
  const turnsOf = (state) => Object.fromEntries(Object.entries(placementsOf(state)).map(([placed, { rotation }]) => [placed, Math.round(rotation)]));

  // ---------------------------------------------------------------- edits that follow (D3b-2)
  // A piece's place, turn, flips and size; and the pieces linked as this part, in drawing order.
  const pose = (p) => [p.x, p.y, p.rotation, p.flipX, p.flipY, p.scale];
  const ofPart = (state, part) => state.pieces.filter((p) => p.block && p.block.part === part);

  // ---------------------------------------------------------------- guards of the D3b fix wave
  // Guard of design call D3-20's premise: Sashing spreads the grid's cells, so on a turned layout, as on a straight one,
  // every block stays intact and keeps its turn. It is applied through the store, as the Sashing tool applies it. The
  // turns are each placed block's, read from its laid pieces, in cell order.
  test('blocks: sashing added to a turned layout keeps every block intact and turned', async () => {
    try {
      Q.store.importProjectFile(JSON.stringify(fx.projectFile(ARROW)));
      assert.deepEqual(Q.quiltEdits.applyChange(laidAs(Q.store.state, 2, 2, 'turned')), { applied: true });
      const TURNS = [0, 90, 270, 180], turns = () => Object.values(turnsOf(Q.store.state));
      assert.deepEqual(turns(), TURNS, 'turned as a pinwheel before the sashing');
      const sashing = Q.borders.addSashing(Q.store.state, { cols: 2, rows: 2, width: 2, fabricId: null, cornerstones: false, cornerFabricId: null }, Q.store.uid);
      assert.deepEqual(Q.quiltEdits.applyChange(sashing), { applied: true });
      const { quilt, pieces, layout } = Q.store.state;
      assert.deepEqual([quilt.width, quilt.height, pieces.length, pieces.filter((p) => p.block).length], [20, 20, 36 + 3, 36], 'three strips are added: one between the blocks of each row, one across the middle');
      assert.deepEqual([layout.centre.grids.length, layout.centre.grids[0].arrangement, layout.centre.grids[0].sashing.width], [1, 'turned', 2]);
      assert.equal(B().placedBlocks(Q.store.state).size, 4);
      assert.ok(isEveryBlockIntact(Q.store.state));
      assert.deepEqual(turns(), TURNS, 'and the same turns after it');
    } finally {
      await Q.store.saveNow();
    }
  });

  // ---------------------------------------------------------------- on point (D3c-1)
  // Within 1e-4 each way: one step of Q.geo.round, which a difference of two rounded values overshoots by float noise.
  const isWithinAStep = (a, b) => Math.abs(a - b) <= 1e-4 + 1e-9;
  const isNearPoint = ([x, y], [ex, ey]) => isWithinAStep(x, ex) && isWithinAStep(y, ey);
  const byNumber = (a, b) => a - b;

  // ================================================================ Repeat lays a block grid (task 1.6)
  // The quilt as the store holds it in Repeat adds a definition and a block grid to the tree, and the view lays
  // each copy's parts, the plain blocks and the setting triangles. Every state here goes through fx.design or fx.fromTree,
  // and every change through fx.applied, as applyChange applies it.
  let made2 = 0;
  const uid2 = (prefix) => prefix + '_g' + ++made2;
  const after = (state, change) => fx.applied(state, change);
  // Repeat of the pieces of pieceIds (every piece when none is given) with these answers, the name blank unless given.
  const repeat2 = (state, answers, pieceIds = ids(state.pieces)) => B().repeat(state, pieceIds, { name: '', ...answers }, uid2);
  const gridIn = (state, i = 0) => state.layout.centre.grids[i];
  // The view pieces a copy lays in the cell of this index, in part order; one of them by its part.
  const cellPieces = (state, index, grid = gridIn(state)) =>
    state.pieces.filter((p) => p.origin.node === grid.id && p.origin.kind === 'part' && p.origin.cell === index)
      .sort((a, b) => Number(a.block.part.slice(1)) - Number(b.block.part.slice(1)));
  const partPiece = (state, index, part) => cellPieces(state, index).find((p) => p.block.part === part);
  const kindOf = (state, kind) => state.pieces.filter((p) => p.origin.kind === kind);
  const isLaidIntact = (state) => [...B().placedBlocks(state).values()].every((b) => B().isIntact(b.definition, b.pieces));
  const shapeNamed = (state, piece) => state.shapes.find((s) => s.id === piece.shapeId);
  const NINE_IDS = fx.many(9, (i) => 'n' + (i + 1));
  const PARTS = fx.many(9, (i) => 'p' + (i + 1));
  const STRAIGHT_COPY = { rotation: 0, flipX: 1, flipY: 1 };
  const refusedWith = (message) => ({ ok: false, message });
  const BLOCKS_STAY = refusedWith('Blocks stay in their grid: to move one on its own, click Unlink');
  const RESHAPED = refusedWith('Linked blocks keep their size and shape: to make them bigger, use Resize the quilt, or unlink them first.');
  const BLOCKS_LAY = 'Plain blocks and setting triangles stay where the blocks lay them: to change them, click Change blocks';
  const ONE_AT_A_TIME = refusedWith("Change one block's pieces at a time: the change is made in every linked block");
  // NINE at (0, 0), repeated 3 across and 4 down: the state after, and the change.
  function nineByTwelve() {
    const nine = fx.design(fx.nine()), change = repeat2(nine, { across: 3, down: 4 });
    return { state: after(nine, change), change };
  }
  // ARROW laid across × down in the layout, from its project state.
  const arrowLaid = (across, down, layout, plainFabricId = null) => {
    const arrow = fx.design(ARROW);
    return after(arrow, repeat2(arrow, { across, down, layout, plainFabricId }));
  };
  const onPoint2 = (state, across, down, over = {}) => repeat2(state, { across, down, setting: 'onPoint', triangleFabricId: 'teal', ...over });

  test("blocks: a definition from a selection measures from its box's top left, and its parts carry the pieces' fabric", () => {
    const state = fx.nine(10, 10);
    const d = B().definitionFrom(state.pieces, Q.borders.piecesBox(state), { id: 'blk_9p', name: 'Nine Patch' });
    assert.deepEqual([d.id, d.name, d.width, d.height], ['blk_9p', 'Nine Patch', 9, 9]);
    assert.deepEqual(d.parts.map((p) => p.id), PARTS);
    assert.deepEqual(d.parts[0], { id: 'p1', shapeId: 'sq3', x: 1.5, y: 1.5, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: 'navy' });
    assert.deepEqual(d.parts[1], { id: 'p2', shapeId: 'sq3', x: 4.5, y: 1.5, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: 'cream' });
    assert.ok(d.parts.every((p) => !('fill' in p)), 'a piece with no print placement gives its part none');
    const [part] = B().definitionFrom([{ ...state.pieces[0], fill: { scale: 2 } }], { minX: 0, minY: 0, w: 3, h: 3 }, { id: 'b', name: 'B' }).parts;
    assert.deepEqual(part.fill, { scale: 2 }, 'a print placement goes with its part');
  });

  // NINE as a 2 × 1 grid grd_1 of blk_9p by hand, its copies n1…n9 and m1…m9, and one loose square: in format 2.
  function twoNines2() {
    const nine = fx.nine(), definition = nineDefinition(nine);
    const cell = (prefix) => ({ kind: 'linked', block: 'blk_9p', copy: STRAIGHT_COPY, ids: Object.fromEntries(PARTS.map((part, i) => [part, prefix + (i + 1)])) });
    const grid = { id: 'grd_1', left: 0, top: 0, block: 'blk_9p', arrangement: 'straight', across: 2, down: 1, cells: [cell('n'), cell('m')],
      plainFabric: null, triangles: null, sashing: null };
    const plain = { ...nine.pieces[0], id: 'plain', x: 30.5, fill: {} };
    const tree = { blocks: [definition], layout: { centre: { width: 36, height: 36, pieces: [plain], grids: [grid] }, borders: [] },
      order: [...NINE_IDS, ...fx.many(9, (i) => 'm' + (i + 1)), 'plain'] };
    return fx.fromTree(tree, { shapes: nine.shapes });
  }

  test("blocks: a placed block's pieces come in part order, whatever order they are drawn in", () => {
    const state = twoNines2();
    const found = B().placedBlocks({ ...state, pieces: state.pieces.slice().reverse() });
    assert.deepEqual([...found.keys()], ['blk_9p|grd_1:1', 'blk_9p|grd_1:0']);
    const first = found.get('blk_9p|grd_1:0');
    assert.equal(first.definition, state.blocks[0]);
    assert.equal(first.placedId, 'grd_1:0');
    assert.deepEqual(ids(first.pieces), NINE_IDS);
  });

  test('blocks: a link to a definition the quilt does not hold makes no placed block', () => {
    assert.equal(B().placedBlocks({ ...twoNines2(), blocks: [] }).size, 0);
  });

  test.timed('blocks: 57,600 linked pieces form 6,400 placed blocks', () => {
    const state = fx.linkedGrid57600();
    const result = test.measure('placedBlocks', () => B().placedBlocks(state));
    assert.equal(result.size, 6400);
    assert.deepEqual(ids(result.get('blk_9p|grd_1:6399').pieces), fx.many(9, (n) => 'pc_6400_p' + (n + 1)));
    assert.deepEqual(spot(result.get('blk_9p|grd_1:6399').pieces[0]), [237.5, 237.5]);
  });

  // ---------------------------------------------------------------- Repeat on the tree
  test('repeat: a Nine Patch 3 across and 4 down fills a 27″ by 36″ quilt', () => {
    const nine = fx.design(fx.nine()), before = JSON.stringify([nine.blocks, nine.layout, nine.order]);
    const change = repeat2(nine, { across: 3, down: 4 });
    assert.equal(JSON.stringify([nine.blocks, nine.layout, nine.order]), before, 'the state given is unchanged');
    assert.deepEqual([change.ok, change.shapes, change.placedCount], [true, [], 12]);
    const state = after(nine, change), { centre } = state.layout, [grid] = centre.grids, [definition] = state.blocks;
    assert.deepEqual([centre.width, centre.height, centre.pieces.length, centre.grids.length], [27, 36, 0, 1], 'the height stays 36″');
    assert.ok(/^blk_g\d+$/.test(definition.id), definition.id);
    assert.deepEqual([definition.name, definition.width, definition.height, definition.parts.length], ['Block 1', 9, 9, 9]);
    assert.deepEqual([grid.block, grid.arrangement, grid.across, grid.down, grid.left, grid.top, grid.cells.length, grid.triangles, grid.sashing],
      [definition.id, 'straight', 3, 4, 0, 0, 12, null, null]);
    assert.deepEqual(grid.cells[0], { kind: 'linked', block: definition.id, copy: STRAIGHT_COPY, ids: Object.fromEntries(PARTS.map((part, i) => [part, NINE_IDS[i]])) });
    assert.equal(state.pieces.length, 108);
    assert.deepEqual(ids(state.pieces.slice(0, 9)), NINE_IDS, 'n1…n9 keep their ids');
    assert.deepEqual(state.pieces.slice(0, 9).map((p) => p.block), PARTS.map((part) => ({ id: definition.id, placed: grid.id + ':0', part })));
    assert.deepEqual(state.pieces.slice(9).map((p) => p.origin.cell), fx.many(99, (i) => 1 + Math.floor(i / 9)), 'cells 1…11, row by row');
    assert.deepEqual(state.pieces.slice(9, 18).map((p) => p.block.part), PARTS, 'each in part order');
    assert.deepEqual(spot(partPiece(state, 1, 'p1')), [10.5, 1.5]);
    assert.deepEqual(spot(partPiece(state, 11, 'p9')), [25.5, 34.5]);
    assert.deepEqual(change.added, ids(state.pieces.slice(9)));
    assert.equal(new Set(ids(state.pieces)).size, 108, 'every piece has its own id');
    assert.deepEqual(cellPieces(state, 6).map((p) => p.fabricId), fx.nine().pieces.map((p) => p.fabricId), 'each part keeps its fabric');
    assert.equal(B().placedBlocks(state).size, 12);
    assert.ok(isLaidIntact(state));
  });

  test("repeat: a block that is the whole quilt starts the grid at the canvas's corner", () => {
    const nine = fx.design(fx.nine(10, 10)), state = after(nine, repeat2(nine, { across: 2, down: 2 }));
    assert.deepEqual(spot(state.pieces[0]), [1.5, 1.5]);
    assert.deepEqual([state.quilt.width, state.quilt.height, gridIn(state).left, gridIn(state).top], [18, 18, 0, 0]);
    assert.deepEqual(spot(partPiece(state, 3, 'p9')), [16.5, 16.5]);
    assert.ok(isLaidIntact(state));
  });

  test('repeat: with other pieces the quilt only grows', () => {
    const nine = fx.nine(), square = { ...nine.pieces[0], id: 'sq', x: 30, y: 30 };
    const state = fx.design({ ...nine, pieces: [...nine.pieces, square] }), sqBefore = state.pieces[9];
    const fourAcross = after(state, repeat2(state, { across: 4, down: 1 }, NINE_IDS));
    assert.deepEqual([fourAcross.quilt.width, fourAcross.quilt.height], [36, 36], 'a 36″ × 9″ grid fits the 36″ × 36″ quilt');
    assert.deepEqual(spot(fourAcross.pieces[0]), [1.5, 1.5], 'the grid starts at the block');
    assert.equal(fourAcross.pieces[9], sqBefore, 'the other piece stays as it was');
    assert.equal(fourAcross.layout.centre.pieces[0], state.layout.centre.pieces[9], 'and stays a loose piece of the centre');
    assert.deepEqual([fourAcross.pieces[10].origin.cell, fourAcross.pieces[10].block.part], [1, 'p1'], 'the new pieces come after the old ones');
    assert.deepEqual(spot(partPiece(fourAcross, 3, 'p3')), [34.5, 1.5]);
    const fiveAcross = after(state, repeat2(state, { across: 5, down: 1 }, NINE_IDS));
    assert.deepEqual([fiveAcross.quilt.width, fiveAcross.quilt.height], [45, 36]);
  });

  // A border is a node round the centre: the grid fills the centre, which grows, and the border is laid round it.
  test('repeat: Repeat inside a bordered quilt pushes the border outward', () => {
    const nine = fx.design(fx.nine()), bordered = after(nine, Q.borders.addBorder(nine, { width: 2, fabricId: null }, uid2));
    const state = after(bordered, repeat2(bordered, { across: 5, down: 4 }, NINE_IDS)), { centre, borders } = state.layout;
    assert.deepEqual([centre.width, centre.height, gridIn(state).left, gridIn(state).top], [45, 36, 0, 0]);
    assert.deepEqual([state.quilt.width, state.quilt.height], [49, 40], 'the border goes round the grown centre');
    assert.equal(borders, bordered.layout.borders);
    assert.deepEqual(spot(state.pieces[0]), [3.5, 3.5], 'the first copy stays where its pieces lay');
    assert.ok(isLaidIntact(state));
    const strips = state.pieces.filter((p) => p.origin.node === 'border:0');
    assert.deepEqual(strips.map(spot), [[1, 20], [48, 20], [24.5, 1], [24.5, 39]]);
  });

  // The milestone 3 review, I1: the border goes round the grown centre, so the 400″ limit counts it, as every other edit
  // that grows the centre does.
  test('repeat: in a bordered quilt Repeat is refused past 400″ counting the borders, by the line too', () => {
    const sq9 = fx.shape('square', { size: 9 }, 'sq9');
    const square = fx.design(fx.state({ shapes: [sq9], pieces: [fx.at(sq9, 0, 0, { id: 'a' })] }));
    const bordered = after(square, Q.borders.addBorder(square, { width: 10, fabricId: null }, uid2));
    const all = (n) => repeat2(bordered, { across: n, down: n }, ['a']);
    assert.deepEqual(all(44), refusedWith('That would make the quilt 416″ × 416″: the limit is 400″ each way'));
    assert.deepEqual(all(43), refusedWith('That would make the quilt 407″ × 407″: the limit is 400″ each way'), 'a centre of 387″ inside the border');
    const fits = all(42);
    assert.deepEqual([fits.ok, Q.layout.quiltSize(fits.tree.layout)], [true, { width: 398, height: 398 }]);
    const form = { name: '', across: '44', down: '44', setting: 'straight', layout: 'straight', plainFabricId: '', triangleFabricId: '' };
    assert.equal(Q.quiltTools.repeatText(bordered, ['a'], form), 'That would make the quilt 416″ × 416″: the limit is 400″ each way');
  });

  test('repeat: 1 across and 1 down links the block', () => {
    const nine = fx.design(fx.nine()), change = repeat2(nine, { across: 1, down: 1 }), state = after(nine, change);
    assert.deepEqual([state.pieces.length, state.quilt.width, state.quilt.height, state.blocks.length], [9, 9, 9, 1]);
    assert.deepEqual([change.placedCount, change.added], [1, []]);
    assert.deepEqual(state.pieces.map((p) => [p.block.placed, p.block.part]), PARTS.map((part) => [gridIn(state).id + ':0', part]));
    assert.equal(nineByTwelve().change.placedCount, 12);
  });

  test('repeat: the name is trimmed, and a blank name is the next Block number', () => {
    const nine = fx.design(fx.nine());
    assert.equal(repeat2(nine, { across: 1, down: 1, name: '  ' + 'x'.repeat(60) + '  ' }).tree.blocks[0].name, 'x'.repeat(60));
    assert.equal(repeat2(nine, { across: 1, down: 1, name: '   ' }).tree.blocks[0].name, 'Block 1');
    const named = { ...nine, blocks: [{ id: 'd1', name: 'Block 4' }, { id: 'd2', name: 'Star' }] };
    assert.equal(repeat2(named, { across: 1, down: 1 }).tree.blocks[2].name, 'Block 5');
    assert.equal(B().nextBlockName(named), 'Block 5', 'the state holds the definitions');
  });

  test('repeat: refusals in order', () => {
    const nine = fx.design(fx.nine()), all = (state, across, down, name = '') => repeat2(state, { across, down, name });
    const COUNTS = refusedWith('Blocks across and down: whole numbers from 1 to 100');
    // 1 and 2: the counts
    assert.deepEqual(all(nine, null, 4), refusedWith('Type how many blocks across and down'));
    assert.deepEqual(all(nine, 4, null), refusedWith('Type how many blocks across and down'));
    assert.deepEqual(all(nine, null, 101), refusedWith('Type how many blocks across and down'), '1 before 2');
    for (const [across, down] of [[101, 1], [0, 4], [2.5, 4], [4, 0], [NaN, 4]]) assert.deepEqual(all(nine, across, down), COUNTS, `${across} × ${down}`);
    // 3: the name
    assert.deepEqual(all(nine, 1, 1, 'x'.repeat(61)), refusedWith('Block name: up to 60 characters'));
    assert.deepEqual(all(nine, 101, 1, 'x'.repeat(61)), COUNTS, '2 before 3');
    // 4 and 5: what the repair on open keeps
    const sq1 = fx.shape('square', { size: 1 }, 'sq1');
    const squares = fx.design(fx.state({ shapes: [sq1], pieces: fx.many(5001, (i) => fx.piece(sq1, { id: 's' + i, x: 0.5 + (i % 100), y: 0.5 + Math.floor(i / 100) })) }));
    assert.deepEqual(all(squares, 1, 1), refusedWith('A linked block holds at most 5000 pieces: select fewer'));
    assert.deepEqual(all(squares, 1, 1, 'x'.repeat(61)), refusedWith('Block name: up to 60 characters'), '3 before 4');
    const sq3 = fx.shape('square', { size: 3 }, 'sq3');
    const huge = fx.design(fx.state({ shapes: [sq3], pieces: [fx.piece(sq3, { id: 'big', x: 600, y: 600, scale: 400 })] }));
    assert.deepEqual(all(huge, 1, 1), refusedWith('A linked block is at most 1000″ each way: these pieces span 1200″ × 1200″'), '5 before 6');
    // 6 and 7: Sashing's limits
    assert.deepEqual(all(nine, 45, 1), refusedWith('That would make the quilt 405″ × 9″: the limit is 400″ each way'));
    assert.deepEqual(all(nine, 24, 24), refusedWith('That would add 5,175 pieces: use fewer blocks'));
    assert.deepEqual(all(nine, 45, 24), refusedWith('That would make the quilt 405″ × 216″: the limit is 400″ each way'), '6 before 7');
    // 8: the cap is on definitions, not on copies
    const definitions = fx.many(500, (i) => ({ id: 'd' + i, name: 'Block ' + (i + 1), width: 3, height: 3, parts: [] }));
    const full = { ...nine, blocks: definitions };
    assert.deepEqual(all(full, 1, 1), refusedWith('A quilt holds at most 500 different linked blocks: unlink some first'));
    assert.deepEqual(all(full, 24, 24), refusedWith('That would add 5,175 pieces: use fewer blocks'), '7 before 8');
    assert.equal(all({ ...full, blocks: definitions.slice(1) }, 1, 1).ok, true, '499 definitions take one more');
  });

  // The task 1.10 milestone review, I1: a 501st grid is removed, with its pieces, the next time the quilt opens, so Repeat
  // refuses once the quilt holds the most grids, and its line says so too.
  const quiltOfGrids = (count) => {
    const nine = fx.design(fx.nine()), definition = { id: 'd0', name: 'Block 1', width: 3, height: 3, parts: [nineDefinition(fx.nine()).parts[0]] };
    const grids = fx.many(count, (i) => ({ id: 'g' + i, left: 0, top: 0, block: 'd0', arrangement: 'straight', across: 1, down: 1,
      cells: [{ kind: 'linked', block: 'd0', copy: STRAIGHT_COPY, ids: { p1: 'c' + i } }], plainFabric: null, triangles: null, sashing: null }));
    const tree = { blocks: [definition], layout: { ...nine.layout, centre: { ...nine.layout.centre, grids } }, order: [...nine.order, ...grids.map((g, i) => 'c' + i)] };
    return fx.fromTree(tree, { shapes: nine.shapes });
  };
  const GRIDS_FULL = refusedWith(`A quilt can hold ${Q.layout.MAX_GRIDS} block grids: unlink or delete one before repeating another`);

  test('repeat: a quilt that holds the most grids refuses another, one fewer takes it', () => {
    const max = Q.layout.MAX_GRIDS;
    assert.deepEqual(repeat2(quiltOfGrids(max), { across: 1, down: 1 }, NINE_IDS), GRIDS_FULL);
    assert.equal(repeat2(quiltOfGrids(max - 1), { across: 1, down: 1 }, NINE_IDS).ok, true, 'one fewer takes one more');
  });

  test('repeat: the Repeat line says the grids are full, as Apply does', () => {
    const form = { name: '', across: '1', down: '1' }, max = Q.layout.MAX_GRIDS;
    assert.equal(Q.quiltTools.repeatText(quiltOfGrids(max), NINE_IDS, form), GRIDS_FULL.message);
    assert.ok(Q.quiltTools.repeatText(quiltOfGrids(max - 1), NINE_IDS, form).startsWith('1 block, 9″ × 9″.'));
  });

  test('repeat: the laid pieces of a selection are left out, and a selection of laid pieces only is refused', () => {
    const nine = fx.nine(), plain = { ...nine.pieces[0], id: 'plain', x: 30 };
    const start = fx.design({ ...nine, pieces: [...nine.pieces, plain] }), state = after(start, repeat2(start, { across: 3, down: 1 }, NINE_IDS));
    assert.deepEqual(repeat2(state, { across: 1, down: 1 }, ids(cellPieces(state, 0))), refusedWith('Unlink the blocks first'));
    const change = repeat2(state, { across: 2, down: 1 }, ['plain', 'n5']), laid = after(state, change);
    assert.equal(change.ok, true, 'the loose piece is repeated');
    assert.deepEqual(laid.blocks[1].parts.map((part) => part.fabricId), ['navy'], 'only the loose piece is a part');
    assert.equal(laid.pieces.find((p) => p.id === 'n5'), state.pieces.find((p) => p.id === 'n5'), 'n5 stays as it was');
  });

  // The m4 review, I4.2: a cell's own pieces stay in their grid, which Repeat does not take. The refusal names, by the
  // grid they lie in, a step the Quilt panel offers that gives them back loose, and Repeat then takes them.
  const BETWEEN_SASHING_STAY = refusedWith('Pieces between sashing stay in their grid: to repeat them, click Change sashing in the Quilt panel, then Remove sashing');
  const FREED_PIECES_STAY = refusedWith('Pieces freed by Unlink stay in their grid: to repeat them, click Change blocks in the Quilt panel, then Unlink');
  const WITHOUT_SASHING_STAY = refusedWith('Pieces in a grid with no sashing stay in it: to repeat them, select the whole grid, then cut it with Ctrl+X and paste it with Ctrl+V');
  const quiltPanelChanges = (state) => Q.quiltTools.changeList(state).map((change) => [change.tool, change.node]);

  test('repeat: pieces the sashing goes between are refused with Remove sashing, which gives them back for Repeat', () => {
    const nine = fx.design(fx.nine());
    const pieced = after(nine, Q.borders.addSashing(nine, { cols: 3, rows: 3, width: 1, cornerstones: false, fabricId: null, cornerFabricId: null }, uid2));
    const state = withLooseSquare(pieced, 'loose', 1.5, 40), grid = gridIn(state), drawn = ids(kindOf(state, 'cell'));
    assert.deepEqual([grid.arrangement, drawn.length, kindOf(state, 'loose').length], ['pieced', 9, 1]);
    assert.deepEqual(repeat2(state, { across: 2, down: 1 }), BETWEEN_SASHING_STAY, 'everything selected');
    assert.deepEqual(repeat2(state, { across: 2, down: 1 }, drawn), BETWEEN_SASHING_STAY, 'the pieces between sashing alone');
    assert.deepEqual(quiltPanelChanges(state), [['changeSashing', grid.id]], 'the Quilt panel offers Change sashing');
    const removed = after(state, Q.borders.removeSashing(state, grid.id));
    assert.deepEqual(kindOf(removed, 'cell'), [], 'Remove sashing gives them back loose');
    assert.equal(repeat2(removed, { across: 2, down: 1 }, drawn).ok, true, 'and Repeat takes them');
  });

  // The m4 fix review, M2: a file may hold a pieced grid with no sashing, which opens unrepaired and has no Change in
  // the Quilt panel, so its refusal names the editor's Cut and Paste.
  test('repeat: pieces in a grid with no sashing are refused with cut and paste, which give them back for Repeat', () => {
    const nine = fx.design(fx.nine());
    const sashed = after(nine, Q.borders.addSashing(nine, { cols: 3, rows: 3, width: 1, cornerstones: false, fabricId: null, cornerFabricId: null }, uid2));
    const { centre } = sashed.layout, grids = [{ ...gridIn(sashed), sashing: null }];
    const unsashed = fx.fromTree({ blocks: sashed.blocks, layout: { ...sashed.layout, centre: { ...centre, grids } }, order: sashed.order },
      { shapes: Q.layout.libraryOf(sashed.shapes), fabrics: sashed.fabrics });
    const state = withLooseSquare(unsashed, 'loose', 1.5, 40), grid = gridIn(state), drawn = ids(kindOf(state, 'cell'));
    assert.deepEqual([grid.arrangement, grid.sashing, drawn.length, kindOf(state, 'loose').length], ['pieced', null, 9, 1]);
    assert.deepEqual(quiltPanelChanges(state), [], 'the Quilt panel offers no Change sashing');
    assert.deepEqual(repeat2(state, { across: 2, down: 1 }), WITHOUT_SASHING_STAY, 'everything selected');
    assert.deepEqual(repeat2(state, { across: 2, down: 1 }, drawn), WITHOUT_SASHING_STAY, 'the grid’s pieces alone');
    // Ctrl+X then Ctrl+V as the editor makes them: copy and delete the whole grid, then paste with nothing selected.
    const clipboard = Q.quiltEdits.clipboardOf(state, drawn), cut = after(state, Q.quiltEdits.removePieces(state, drawn));
    assert.deepEqual(cut.layout.centre.grids, [], 'cutting the whole grid takes the grid away');
    const pasted = Q.quiltEdits.paste(cut, clipboard, { afterIds: [], centre: [4.5, 4.5] }, uid2), back = after(cut, pasted);
    assert.deepEqual([kindOf(back, 'cell').length, pasted.added.length], [0, 9], 'pasting gives them back, none in a grid');
    assert.equal(repeat2(back, { across: 2, down: 1 }, pasted.added).ok, true, 'and Repeat takes them');
  });

  test('repeat: pieces of a grid whose every block Unlink freed are refused with Change blocks then Unlink, which gives them back for Repeat', () => {
    const laid = nineLaid(2, 2), freed = after(laid, B().unlink(laid, ids(laid.pieces))), grid = gridIn(freed), drawn = ids(kindOf(freed, 'cell'));
    assert.deepEqual([drawn.length, kindOf(freed, 'part').length], [36, 0], 'every block freed');
    assert.deepEqual(repeat2(freed, { across: 2, down: 1 }, drawn), FREED_PIECES_STAY);
    assert.deepEqual(quiltPanelChanges(freed), [['changeBlocks', grid.id]], 'the Quilt panel offers Change blocks');
    const unlinked = after(freed, B().unlinkGrid(freed, grid.id, uid2));
    assert.equal(repeat2(unlinked, { across: 2, down: 1 }, drawn).ok, true, 'its Unlink gives them back loose, and Repeat takes them');
  });

  test('repeat: the first copy keeps the selected pieces’ ids and places in order', () => {
    const nine = fx.nine(), square = { ...nine.pieces[0], id: 'sq', x: 30, y: 30 };
    const state = fx.design({ ...nine, pieces: [...nine.pieces.slice(0, 4), square, ...nine.pieces.slice(4)] });
    const change = repeat2(state, { across: 2, down: 1 }, NINE_IDS), laid = after(state, change);
    assert.deepEqual(laid.order.slice(0, 10), [...NINE_IDS.slice(0, 4), 'sq', ...NINE_IDS.slice(4)], 'the selected ids keep their places');
    assert.deepEqual(laid.order.slice(10), change.added, 'the second copy is drawn after them');
    assert.deepEqual(ids(laid.pieces.slice(0, 10)), laid.order.slice(0, 10));
    assert.deepEqual(laid.pieces.slice(0, 10).map(spot), state.pieces.map(spot), 'the first copy lies where its pieces lay');
  });

  test('repeat: a name of up to 60 characters is taken, counted as the format counts them', () => {
    const nine = fx.design(fx.nine()), named = (name) => repeat2(nine, { across: 1, down: 1, name });
    for (const count of [31, 60]) assert.equal(named('🧵'.repeat(count)).tree.blocks[0].name, '🧵'.repeat(count), count + ' emoji');
    assert.deepEqual(named('🧵'.repeat(61)), refusedWith('Block name: up to 60 characters'), '61 emoji');
  });

  test("blocks: a shape's parts are taken out of the definitions, and a definition left empty with them", () => {
    const [definition] = nineByTwelve().state.blocks;
    const square = { id: 'blk_sq', name: 'Square', width: 3, height: 3, parts: [{ ...definition.parts[0], x: 1.5, y: 1.5 }] };
    const triangle = { id: 'blk_hst', name: 'Triangle', width: 3, height: 3, parts: [{ ...definition.parts[0], id: 'p1', shapeId: 'hst3' }] };
    const blocks = [definition, square, triangle], before = JSON.stringify(blocks);
    assert.equal(B().withoutShapeParts(blocks, 'qst3'), blocks, 'no part of the shape: the list as given');
    const kept = B().withoutShapeParts(blocks, 'sq3');
    assert.equal(JSON.stringify(blocks), before, 'the definitions given are unchanged');
    assert.deepEqual(kept, [triangle]);
    assert.equal(kept[0], triangle, 'a definition without the shape is the same object');
    const mixed = { ...definition, parts: definition.parts.map((part) => (part.id === 'p5' ? { ...part, shapeId: 'hst3' } : part)) };
    assert.deepEqual(B().withoutShapeParts([mixed], 'hst3')[0].parts.map((part) => part.id), ['p1', 'p2', 'p3', 'p4', 'p6', 'p7', 'p8', 'p9']);
  });

  test('blocks: Repeat can lay a block only from pieces with an outline it can read', () => {
    // Three points in a line: the open keeps the shape, but its outline cannot be read, so its pieces are never measured.
    const flat = fx.custom([[0, 0], [3, 0], [6, 0]], 'Flat', 'flat'), sq3 = fx.shape('square', { size: 3 }, 'sq3');
    const flats = [fx.piece(flat, { id: 'f1', x: 3, y: 0 }), fx.piece(flat, { id: 'f2', x: 9, y: 0 })];
    const square = fx.piece(sq3, { id: 's1', x: 1.5, y: 4.5 });
    const state = fx.design(fx.state({ shapes: [flat, sq3], pieces: [...flats, square] }));
    const R = B().hasRepeatablePiece, [f1, f2, s1] = state.pieces;
    assert.equal(R(state, [f1, f2]), false, 'flat pieces only');
    assert.equal(R(state, [f1, f2, s1]), true, 'flat pieces and a square');
    assert.equal(R(state, [s1]), true, 'a square');
    const lost = { origin: { node: 'centre', kind: 'loose', slot: null }, ...fx.piece(fx.shape('square', { size: 3 }, 'gone'), { id: 'g1' }) };
    assert.equal(R(state, [lost]), false, 'a shape the library lacks');
    assert.deepEqual(repeat2(state, { across: 3, down: 4 }, ['f1', 'f2']),
      refusedWith('These pieces have a missing or unreadable shape, so there is no block to repeat'), 'Repeat refuses the flat pieces');
    const beside = repeat2(state, { across: 1, down: 1 }, ['f1', 's1']), laid = after(state, beside);
    assert.deepEqual([beside.placedCount, laid.blocks[0].parts.map((part) => part.shapeId)], [1, ['sq3']], 'the square is the block');
    assert.equal(laid.pieces.find((p) => p.id === 'f1'), f1, 'nor is the flat piece beside the square: it stays as it was');
  });

  test('repeat: a piece Repeat cannot read is left out of the block, so the next open keeps every link', () => {
    for (const kind of ['missing', 'none', 'flat']) {
      const state = fx.design(nineAndAnUnreadablePiece(kind)), odd = state.pieces[9];
      const change = repeat2(state, { across: 2, down: 1 }), laid = after(state, change);
      assert.deepEqual([change.ok, change.placedCount, laid.pieces.length], [true, 2, 19], `${kind}: 9 squares laid twice, and the odd piece`);
      assert.deepEqual(laid.blocks[0].parts.map((part) => part.shapeId), fx.many(9, () => 'sq3'), `${kind}: only the squares are parts`);
      assert.equal(laid.pieces.find((p) => p.id === 'odd'), odd, `${kind}: the odd piece stays as it was, loose`);
      assert.deepEqual([laid.quilt.width, laid.quilt.height], [18, 9], `${kind}: Ctrl+A's selection is the whole quilt`);
      const repairs = { ...Q.store.NO_REPAIRS }, raw = JSON.parse(Q.store.exportProjectFile(laid));
      const opened = Q.layoutChecks.readTree(raw, Q.layout.libraryOf(laid.shapes), repairs);
      assert.ok(opened.ok, `${kind}: the tree opens`);
      assert.deepEqual([opened.tree.blocks.length, opened.tree.layout.centre.grids.length], [1, 1], `${kind}: the next open keeps the grid`);
      assert.equal(Q.layout.view(opened.tree, opened.shapes).pieces.filter((p) => p.block).length, 18, `${kind}: and every copy`);
    }
  });

  test('repeat: a selection that leaves out a piece Repeat cannot read is not the whole quilt, so the quilt never shrinks', () => {
    // A flat piece is drawn as a line and a click selects it; here the quilter leaves it out.
    const state = fx.design(nineAndAnUnreadablePiece('flat', 10, 10)), laid = after(state, repeat2(state, { across: 1, down: 1 }, NINE_IDS));
    assert.deepEqual(spot(laid.pieces[0]), [11.5, 11.5], 'the block stays where it is');
    assert.deepEqual([laid.quilt.width, laid.quilt.height], [36, 36], 'the quilt keeps its 36″ × 36″');
  });

  // ---------------------------------------------------------------- layouts
  test('repeat turned: copies turn 0, 90, 270, 180 in each two by two', () => {
    const state = arrowLaid(2, 2, 'turned');
    assert.deepEqual([state.pieces.length, state.quilt.width, state.quilt.height], [36, 18, 18]);
    assert.deepEqual(gridIn(state).cells.map((cell) => cell.copy.rotation), [0, 90, 270, 180]);
    const p1 = partPiece(state, 1, 'p1');
    assert.deepEqual([p1.x, p1.y, p1.rotation], [16.5, 1.5, 90]);
    assert.ok(isLaidIntact(state));
    const cells = gridIn(arrowLaid(4, 4, 'turned')).cells;
    assert.deepEqual([10, 11, 14, 15].map((i) => cells[i].copy.rotation), [0, 90, 270, 180], 'in 4 × 4 the last two by two turns as the first');
  });

  test('repeat turned: a block that is not square is refused', () => {
    const nine = fx.nine(), sixSquares = fx.design({ ...nine, pieces: nine.pieces.slice(0, 6) });
    const laid = (state, across, down, layout, name = '') => repeat2(state, { across, down, layout, name });
    const NOT_SQUARE = refusedWith('Turned blocks must be square: this block is 9″ × 6″');
    assert.deepEqual(laid(sixSquares, 2, 2, 'turned'), NOT_SQUARE);
    assert.equal(laid(sixSquares, 2, 2, 'straight').ok, true, 'Straight takes any rectangle');
    assert.equal(laid(sixSquares, 2, 2, 'alternate').ok, true, 'and so does Alternate');
    assert.deepEqual(laid(sixSquares, 2, 2, 'turned', 'x'.repeat(61)), refusedWith('Block name: up to 60 characters'), '3 before the square refusal');
    assert.deepEqual(laid(sixSquares, 45, 1, 'turned'), NOT_SQUARE, 'the square refusal before 6');
    const sq1 = fx.shape('square', { size: 1 }, 'sq1');
    const squares = fx.design(fx.state({ shapes: [sq1], pieces: fx.many(5001, (i) => fx.piece(sq1, { id: 's' + i, x: 0.5 + (i % 100), y: 0.5 + Math.floor(i / 100) })) }));
    assert.deepEqual(laid(squares, 1, 1, 'turned'), refusedWith('Turned blocks must be square: this block is 100″ × 51″'), 'the square refusal before 4');
  });

  test('repeat: a layout not in the list is laid straight', () => {
    const lie = (state) => state.pieces.map((p) => [p.x, p.y, p.rotation, p.flipX, p.flipY, p.origin.cell, p.block.part]);
    const straight = arrowLaid(2, 2, 'straight'), mirrored = arrowLaid(2, 2, 'mirrored');
    assert.deepEqual([gridIn(mirrored).arrangement, gridIn(mirrored).cells.length], ['straight', 4]);
    assert.deepEqual(lie(mirrored), lie(straight));
  });

  test('repeat alternate: five copies and four plain blocks, on a layout shape', () => {
    const arrow = fx.design(ARROW), change = repeat2(arrow, { across: 3, down: 3, layout: 'alternate', plainFabricId: 'cream' }), state = after(arrow, change);
    assert.deepEqual([change.ok, change.placedCount, change.plainCount, state.quilt.width, state.quilt.height], [true, 5, 4, 27, 27]);
    const grid = gridIn(state), plain = kindOf(state, 'plain');
    assert.deepEqual([kindOf(state, 'part').length, plain.length, change.added.length], [45, 4, 40]);
    assert.deepEqual(grid.cells.map((cell) => ('plain' in cell ? 'plain' : 'copy')), ['copy', 'plain', 'copy', 'plain', 'copy', 'plain', 'copy', 'plain', 'copy']);
    assert.equal(grid.plainFabric, 'cream');
    assert.ok(isLaidIntact(state));
    assert.deepEqual(change.shapes, [], 'the library gains no shape');
    const plainShape = shapeNamed(state, plain[0]);
    assert.deepEqual([plainShape.id, plainShape.name, plainShape.type, plainShape.params, plainShape.layout], ['lay:rectangle:9x9', 'Plain 9×9', 'rectangle', { w: 9, h: 9 }, true]);
    assert.deepEqual(plain.map((p) => [p.x, p.y, p.rotation, p.shapeId, p.fabricId, p.origin.cell]),
      [[13.5, 4.5, 1], [4.5, 13.5, 3], [22.5, 13.5, 5], [13.5, 22.5, 7]].map(([x, y, cell]) => [x, y, 0, 'lay:rectangle:9x9', 'cream', cell]), 'row by row, where row + column is odd');
    assert.ok(plain.every((p) => change.added.includes(p.id) && grid.cells[p.origin.cell].plain.id === p.id), 'each plain block keeps its id in its cell');
    // ARROW's triangle fills half its 3″ square, so its line says so; NINE fills its rectangle.
    const alternateLine = (state) => Q.quiltTools.repeatText(state, ids(state.pieces), { name: '', across: '3', down: '3', layout: 'alternate', plainFabricId: 'cream' });
    assert.equal(alternateLine(fx.design(fx.nine())), '5 blocks and 4 plain blocks, each 9″ × 9″. The quilt becomes 27″ × 27″.');
    assert.equal(alternateLine(arrow), '5 blocks and 4 plain blocks, each 9″ × 9″. The quilt becomes 27″ × 27″.' +
      ' These pieces do not fill their 9″ × 9″ rectangle, so the blocks will have gaps between them.');
    assert.deepEqual(kindOf(arrowLaid(3, 3, 'alternate', 'gone'), 'plain').map((p) => p.fabricId), [null, null, null, null],
      'a fabric the quilt does not hold is Choose later');
  });

  test('repeat alternate: the piece cap counts the plain blocks', () => {
    const squares = fx.design(SQUARES_400), laid = (across, down, layout) => repeat2(squares, { across, down, layout });
    const fiveByFive = laid(5, 5, 'alternate');
    assert.deepEqual([fiveByFive.ok, fiveByFive.placedCount, fiveByFive.added.length], [true, 13, 12 * 400 + 12]);
    assert.deepEqual(laid(6, 5, 'alternate'), refusedWith('That would add 5,615 pieces: use fewer blocks'));
    assert.deepEqual(laid(5, 5, 'straight'), refusedWith('That would add 9,600 pieces: use fewer blocks'));
  });

  test('repeat turned: a block square to within 0.01″ is square', () => {
    const block = (h) => {
      const rect = fx.shape('rectangle', { w: 9, h }, 'rect');
      return fx.design(fx.state({ shapes: [rect], pieces: [fx.piece(rect, { id: 'r1', x: 4.5, y: h / 2 })] }));
    };
    const nearlySquare = repeat2(block(9.004), { across: 2, down: 2, layout: 'turned' });
    assert.deepEqual([nearlySquare.ok, nearlySquare.placedCount], [true, 4]);
    assert.deepEqual(repeat2(block(9.25), { across: 2, down: 2, layout: 'turned' }), refusedWith('Turned blocks must be square: this block is 9″ × 9¼″'));
  });

  // ---------------------------------------------------------------- Repeat equals v0.7.0's
  // The gate's start quilts, Repeat's answers and the files v0.7.0 saved after Repeat (tests/gate/fixtures), handed to
  // the page by tests/run-page.py as GATE_FIXTURES.
  const GATE = () => window.GATE_FIXTURES || {};
  // A piece as both versions lay it: its fields, with the ids Repeat makes and the definition's id left out (they are
  // random), the part kept, and its shape read by name, type and size (v0.7.0 made library shapes, v2 lays layout ones).
  function comparable(piece, shapes) {
    const { origin, block, id, shapeId, ...rest } = piece, shape = shapes.find((s) => s.id === shapeId);
    return { ...rest, id: /^k\d$/.test(id) ? id : 'new', part: block ? block.part : null, shape: shape && [shape.name, shape.type, JSON.stringify(shape.params)] };
  }
  for (const name of ['straight', 'turned', 'alternate', 'onpoint']) {
    test(`repeat: Repeat makes a grid whose view equals v0.7.0's pieces (${name})`, () => {
      const fixture = GATE()[name];
      assert.ok(fixture, 'tests/run-page.py hands the page the gate fixtures');
      const { start, answers, saved } = fixture;
      const state = fx.viewFile(start), savedView = fx.viewFile(saved);
      const change = B().repeat(state, ids(state.pieces), answers, uid2), laid = after(state, change);
      assert.equal(change.ok, true, change.message);
      assert.deepEqual([laid.quilt.width, laid.quilt.height], [savedView.quilt.width, savedView.quilt.height]);
      assert.deepEqual(laid.pieces.map((p) => comparable(p, laid.shapes)), savedView.pieces.map((p) => comparable(p, savedView.shapes)));
    });
  }

  // ---------------------------------------------------------------- edits of copies and parts
  const isNearStep = (a, b) => Math.abs(a - b) <= 1e-4 + 1e-9;
  const apply = (state, change) => (change.ok ? after(state, change) : change);

  test('follow: a part moved in one block moves in all', () => {
    const { state } = nineByTwelve(), change = Q.quiltEdits.moveBy(state, [partPiece(state, 4, 'p5').id], 0.5, 0), moved = after(state, change);
    assert.equal(moved.blocks[0].parts[4].x, 5, "the definition's part moves");
    assert.deepEqual(ofPart(moved, 'p5').map(spot), ofPart(state, 'p5').map((p) => [p.x + 0.5, p.y]), "every copy's p5 moves");
    const now = new Map(moved.pieces.map((p) => [p.id, p]));
    assert.deepEqual(state.pieces.filter((p) => p.block.part !== 'p5' && now.get(p.id) !== p).length, 0, 'every other piece is the same object');
    assert.deepEqual(moved.layout.centre.grids[0].cells, state.layout.centre.grids[0].cells, 'the cells stay as they are');
  });

  test('follow: moving a whole linked block is refused', () => {
    const { state } = nineByTwelve();
    assert.deepEqual(Q.quiltEdits.moveBy(state, ids(cellPieces(state, 4)), 1, 0), BLOCKS_STAY);
    assert.deepEqual(Q.quiltEdits.moveTo(state, ids(cellPieces(state, 4)), 0, 0), BLOCKS_STAY);
  });

  // Where v0.7.1's followParts put part p5 of every copy after `edit` of one copy's p5: the edited piece read back into
  // the block's frame at its copy's placement (partFromPiece), then laid at each copy's placement, read from its p1.
  function followedSpots(state, index, edit) {
    const [definition] = state.blocks, first = definition.parts[0], part = definition.parts[4];
    const placementIn = (k) => B().placementOf(definition, first, partPiece(state, k, 'p1'));
    const moved = B().partFromPiece(definition, part, edit(partPiece(state, index, 'p5')), placementIn(index));
    const followed = { ...definition, parts: definition.parts.map((p) => (p.id === 'p5' ? moved : p)) };
    return gridIn(state).cells.map((cell, k) => (cell.copy ? B().lay(followed, moved, placementIn(k)) : null)).filter(Boolean);
  }
  // ARROW 2 × 2 straight with the copy in cell 1 mirrored left to right and the one in cell 2 top to bottom, whole.
  function mirroredGrid() {
    const laid = arrowLaid(2, 2, 'straight');
    const one = after(laid, Q.quiltEdits.flip(laid, ids(cellPieces(laid, 1)), 'h'));
    const state = after(one, Q.quiltEdits.flip(one, ids(cellPieces(one, 2)), 'v'));
    assert.deepEqual(gridIn(state).cells.map(({ copy }) => [copy.flipX, copy.flipY]), [[1, 1], [-1, 1], [1, -1], [1, 1]]);
    return state;
  }
  const EDITS = {
    move: { builder: (state, id) => Q.quiltEdits.moveBy(state, [id], 0.5, 0), piece: (p) => ({ ...p, x: Q.geo.round(p.x + 0.5) }) },
    turn: { builder: (state, id) => Q.quiltEdits.rotate(state, [id], 90), piece: (p) => ({ ...p, rotation: Q.geo.normAngle(p.rotation + 90) }) },
    mirror: { builder: (state, id) => Q.quiltEdits.flip(state, [id], 'h'), piece: (p) => ({ ...p, flipX: -p.flipX, rotation: Q.geo.normAngle(-p.rotation) }) },
  };
  const GRIDS = {
    turned: () => arrowLaid(2, 2, 'turned'),
    mirrored: mirroredGrid,
    'on point': () => { const nine = fx.design(fx.ninePatch(6)); return after(nine, onPoint2(nine, 3, 3)); },
  };
  for (const [gridName, gridOfTest] of Object.entries(GRIDS)) {
    for (const [editName, { builder, piece }] of Object.entries(EDITS)) {
      test(`follow: a part edit follows the copy's frame in a ${gridName} grid (${editName})`, () => {
        const state = gridOfTest(), index = 1, expected = followedSpots(state, index, piece);
        const change = builder(state, partPiece(state, index, 'p5').id);
        assert.equal(change.ok, true, change.message);
        const laid = after(state, change), p5 = gridIn(laid).cells.map((cell, k) => (cell.copy ? partPiece(laid, k, 'p5') : null)).filter(Boolean);
        assert.equal(p5.length, expected.length);
        p5.forEach((p, k) => {
          const e = expected[k], note = `copy ${k}: ${JSON.stringify(pose(p))} for ${JSON.stringify(pose(e))}`;
          assert.ok(isNearStep(p.x, e.x) && isNearStep(p.y, e.y) && p.rotation === e.rotation && p.flipX === e.flipX && p.flipY === e.flipY, note);
        });
        assert.ok(isLaidIntact(laid));
      });
    }
  }

  test('follow: a turn or mirror of a whole block that still covers its cell works; others are refused', () => {
    const rect = fx.shape('rectangle', { w: 12, h: 10 }, 'r12');
    const oblong = fx.design(fx.state({ shapes: [rect], pieces: [fx.piece(rect, { id: 'r1', x: 6, y: 5, fabricId: 'navy' })] }));
    const state = after(oblong, repeat2(oblong, { across: 2, down: 1 })), second = ids(cellPieces(state, 1));
    const halfTurn = Q.quiltEdits.rotate(state, second, 180);
    assert.equal(halfTurn.ok, true, halfTurn.message);
    assert.deepEqual(gridIn(after(state, halfTurn)).cells[1].copy, { rotation: 180, flipX: 1, flipY: 1 });
    assert.deepEqual(Q.quiltEdits.rotate(state, second, 90), BLOCKS_STAY, 'a 12″ × 10″ block on its side leaves its cell');
    assert.deepEqual(Q.quiltEdits.rotate(state, second, 45), BLOCKS_STAY);
    const square = arrowLaid(2, 1, 'straight'), quarter = Q.quiltEdits.rotate(square, ids(cellPieces(square, 1)), 90);
    assert.equal(quarter.ok, true, quarter.message);
    assert.deepEqual(gridIn(after(square, quarter)).cells[1].copy, { rotation: 90, flipX: 1, flipY: 1 }, 'a square block turns a quarter');
    const mirrored = Q.quiltEdits.flip(square, ids(cellPieces(square, 0)), 'v');
    assert.deepEqual(gridIn(after(square, mirrored)).cells[0].copy, { rotation: 0, flipX: 1, flipY: -1 });
  });

  // A gate start quilt Repeated with its answers, as the v0.7.0 comparison above lays it.
  function gateLaid(name) {
    const { start, answers } = GATE()[name];
    const opened = fx.viewFile(start);
    return after(opened, B().repeat(opened, ids(opened.pieces), answers, uid2));
  }
  // The copy each change leaves in cell `index`, each change applied to `state` on its own.
  const copiesAfter = (state, index, changes) => changes.map((change) => {
    assert.equal(change.ok, true, change.message);
    const edited = after(state, change);
    assert.ok(isLaidIntact(edited));
    return gridIn(edited).cells[index].copy;
  });

  // The gate's on-point block (a kite and three 2″ squares in a 6″ block) leaves a corner of its square bare, so its
  // pieces' box middle, where Rotate and Flip turn it, is off its cell's centre. Each copy takes the turn and flips
  // v0.7.1 gives it (rotation 135, 225 and 315; Flip v 315 with flipY -1, Flip h 315 with flipX -1), at its own cell:
  // v0.7.1 also moved it off its place by up to 0.4950″.
  test('follow: a whole on-point copy whose pieces leave a corner of its square bare turns and mirrors at its own cell', () => {
    const laid = gateLaid('onpoint'), whole = ids(cellPieces(laid, 0));
    const changes = [90, 180, 270].map((deg) => Q.quiltEdits.rotate(laid, whole, deg)).concat(['v', 'h'].map((axis) => Q.quiltEdits.flip(laid, whole, axis)));
    assert.deepEqual(copiesAfter(laid, 0, changes), [
      { rotation: 135, flipX: 1, flipY: 1 }, { rotation: 225, flipX: 1, flipY: 1 }, { rotation: 315, flipX: 1, flipY: 1 },
      { rotation: 315, flipX: 1, flipY: -1 }, { rotation: 315, flipX: -1, flipY: 1 },
    ]);
  });

  // The gate's straight kite block 3 by 3, its p2 and p4 moved ½″ left in every copy: the pieces' box is ½″ narrower
  // than the block, so its middle is ¼″ left of the cell's centre. The centre copy takes v0.7.1's turn and flips at its
  // own cell (v0.7.1 moved it ½″ left on Rotate 180 and Flip h).
  test('follow: a whole copy whose box a part edit narrowed turns and mirrors at its own cell', () => {
    const laid = gateLaid('straight');
    const narrowed = after(laid, Q.quiltEdits.moveBy(laid, [partPiece(laid, 0, 'p2').id, partPiece(laid, 0, 'p4').id], -0.5, 0));
    const whole = ids(cellPieces(narrowed, 4));
    const changes = [Q.quiltEdits.rotate(narrowed, whole, 180), Q.quiltEdits.flip(narrowed, whole, 'h'), Q.quiltEdits.flip(narrowed, whole, 'v')];
    assert.deepEqual(copiesAfter(narrowed, 4, changes),
      [{ rotation: 180, flipX: 1, flipY: 1 }, { rotation: 0, flipX: -1, flipY: 1 }, { rotation: 0, flipX: 1, flipY: -1 }]);
    assert.deepEqual(Q.quiltEdits.moveBy(narrowed, whole, 0.5, 0), BLOCKS_STAY, 'a move of the whole copy is still refused');
  });

  test("follow: a change to pieces of two blocks of one definition is refused, part of one and the whole of another too", () => {
    const { state } = nineByTwelve(), p1 = partPiece(state, 0, 'p1').id;
    assert.deepEqual(Q.quiltEdits.moveBy(state, [p1, partPiece(state, 1, 'p2').id], 0.5, 0), ONE_AT_A_TIME);
    assert.deepEqual(Q.quiltEdits.moveBy(state, [p1, ...ids(cellPieces(state, 1))], 0.5, 0), ONE_AT_A_TIME, "cell 0's p1 with the whole of cell 1");
  });

  test("follow: a piece whose outline would leave its block's rectangle is refused, though its centre stays inside", () => {
    const { state } = nineByTwelve();
    assert.deepEqual(Q.quiltEdits.moveBy(state, [partPiece(state, 0, 'p1').id], -1, 0), refusedWith('Pieces of a linked block stay inside its 9″ × 9″ rectangle'));
  });

  test('follow: a new size for one piece is made in every block', () => {
    const { state } = nineByTwelve(), sized = apply(state, Q.quiltEdits.setScale(state, [partPiece(state, 4, 'p5').id], 0.5));
    assert.deepEqual(ofPart(sized, 'p5').map(pose), ofPart(state, 'p5').map((p) => [p.x, p.y, 0, 1, 1, 0.5]));
    assert.equal(sized.blocks[0].parts[4].scale, 0.5);
    assert.ok(isLaidIntact(sized));
  });

  test('follow: Size or Angle of a whole block is refused with RESHAPED, even when most of its parts already have the Angle', () => {
    const { state } = nineByTwelve(), whole = ids(cellPieces(state, 2));
    assert.deepEqual(Q.quiltEdits.setScale(state, whole, 0.5), RESHAPED);
    assert.deepEqual(Q.quiltEdits.setRotation(state, whole, 45), RESHAPED);
    // Four 3″ triangles, three of them at 90° and one at 0°: Angle 90 changes one piece, but the block was given whole.
    const hst3 = fx.shape('hst', { size: 3 }, 'hst3');
    const four = fx.design(fx.state({ shapes: [hst3], pieces: [[1.5, 1.5, 90], [4.5, 1.5, 90], [1.5, 4.5, 90], [4.5, 4.5, 0]]
      .map(([x, y, rotation], i) => fx.piece(hst3, { id: 't' + (i + 1), x, y, rotation })) }));
    const laid = after(four, repeat2(four, { across: 2, down: 1 }));
    assert.deepEqual(Q.quiltEdits.setRotation(laid, ids(cellPieces(laid, 1)), 90), RESHAPED);
  });

  test('blocks: deleting a whole block empties its cell', () => {
    const { state } = nineByTwelve(), gone = ids(cellPieces(state, 4)), emptied = apply(state, Q.quiltEdits.removePieces(state, gone));
    assert.deepEqual(gridIn(emptied).cells[4], { kind: 'empty' });
    assert.equal(emptied.pieces.length, 99);
    assert.ok(gone.every((id) => !emptied.order.includes(id)), 'its ids leave the drawing order');
    assert.equal(emptied.blocks.length, 1, 'the definition stays while copies lay it');
  });

  test('blocks: deleting a part removes it from the definition', () => {
    const { state } = nineByTwelve(), p5 = ids(ofPart(state, 'p5'));
    const less = apply(state, Q.quiltEdits.removePieces(state, [partPiece(state, 7, 'p5').id]));
    assert.deepEqual(less.blocks[0].parts.map((part) => part.id), PARTS.filter((part) => part !== 'p5'));
    assert.ok(gridIn(less).cells.every((cell) => !('p5' in cell.ids)), "every copy's ids lose it");
    assert.deepEqual([less.pieces.length, ofPart(less, 'p5').length], [96, 0]);
    assert.ok(p5.every((id) => !less.order.includes(id)));
  });

  test('blocks: deleting every plain block leaves empty cells; deleting every setting triangle gives triangles: null', () => {
    const alternate = arrowLaid(3, 3, 'alternate', 'cream'), plain = ids(kindOf(alternate, 'plain'));
    const one = Q.quiltEdits.removePieces(alternate, plain.slice(0, 1));
    assert.deepEqual([one.ok, one.message, one.pieceIds], [false, BLOCKS_LAY, plain.slice(0, 1)], 'one plain block is refused');
    const noPlain = apply(alternate, Q.quiltEdits.removePieces(alternate, plain));
    assert.deepEqual([1, 3, 5, 7].map((i) => gridIn(noPlain).cells[i]), Array(4).fill({ kind: 'empty' }));
    assert.equal(noPlain.pieces.length, 45);
    const nine = fx.design(fx.ninePatch(6)), onPoint = after(nine, onPoint2(nine, 3, 3)), triangles = ids(kindOf(onPoint, 'triangle'));
    assert.equal(Q.quiltEdits.removePieces(onPoint, triangles.slice(2, 3)).ok, false, 'one setting triangle is refused');
    const bare = apply(onPoint, Q.quiltEdits.removePieces(onPoint, triangles));
    assert.deepEqual([gridIn(bare).triangles, bare.pieces.length], [null, 117]);
    assert.ok(triangles.every((id) => !bare.order.includes(id)));
  });

  test('blocks: a fabric or fill chosen for a plain block or a setting triangle writes its slot, not a refusal', () => {
    const alternate = arrowLaid(3, 3, 'alternate', 'cream'), plain = ids(kindOf(alternate, 'plain'));
    const one = Q.quiltEdits.assignFabric(alternate, plain.slice(0, 1), 'navy');
    assert.deepEqual([one.ok, one.layout], [true, false], 'a fabric edit, made while the layout is locked');
    const navy = after(alternate, one), grid = gridIn(navy);
    assert.deepEqual([grid.plainFabric, grid.cells[1].plain], ['cream', { id: plain[0], fabricId: 'navy' }]);
    assert.deepEqual(kindOf(navy, 'plain').map((p) => p.fabricId), ['navy', 'cream', 'cream', 'cream']);
    const all = after(navy, Q.quiltEdits.assignFabric(navy, plain, 'navy')), allGrid = gridIn(all);
    assert.deepEqual([allGrid.plainFabric, ...[1, 3, 5, 7].map((i) => allGrid.cells[i].plain)], ['navy', ...plain.map((id) => ({ id }))],
      'every plain block alike: the fabric moves to the grid');
    const nine = fx.design(fx.ninePatch(6)), onPoint = after(nine, onPoint2(nine, 3, 3)), [triangle] = kindOf(onPoint, 'triangle');
    const filled = after(onPoint, Q.quiltEdits.setFill(onPoint, [triangle.id], { scale: 2 }));
    assert.deepEqual(gridIn(filled).triangles.own[triangle.origin.slot], { id: triangle.id, fill: { scale: 2 } });
    assert.deepEqual(filled.pieces.find((p) => p.id === triangle.id).fill, { scale: 2 });
    assert.deepEqual(Q.quiltEdits.moveBy(alternate, plain.slice(0, 1), 1, 0), { ok: false, message: BLOCKS_LAY, pieceIds: plain.slice(0, 1) },
      'a plain block refuses moving');
    assert.deepEqual(Q.quiltEdits.rotate(onPoint, [triangle.id], 90), { ok: false, message: BLOCKS_LAY, pieceIds: [triangle.id] },
      'and so does a setting triangle');
  });

  test('blocks: the fabric of a part, chosen on one copy, is the definition part’s in every copy', () => {
    const { state } = nineByTwelve(), change = Q.quiltEdits.assignFabric(state, [partPiece(state, 3, 'p2').id], 'navy');
    assert.equal(change.layout, false);
    const recoloured = after(state, change);
    assert.equal(recoloured.blocks[0].parts[1].fabricId, 'navy');
    assert.ok(ofPart(recoloured, 'p2').every((p) => p.fabricId === 'navy'));
    assert.ok(ofPart(recoloured, 'p3').every((p) => p.fabricId === 'navy') && ofPart(recoloured, 'p4').every((p) => p.fabricId === 'cream'));
  });

  test('blocks: repeated writes to a part keep the last fabric and last changed print placement within its definition', () => {
    const start = withLooseSquare(nineLaid(3, 1), 'extra', 1.5, 1.5);
    const state = after(start, repeat2(start, { across: 1, down: 1 }, ['extra']));
    const [first, second, third, extra] = ofPart(state, 'p1');
    const edit = Q.quiltEdits.piecesChange(state, [
      { ...third, fabricId: null, fill: { scale: 3 } },
      { ...second, fill: { scale: 2 } },
      { ...first, fabricId: 'cream' },
      { ...extra, fabricId: 'navy', fill: { scale: 4 } },
    ], []);
    const written = after(state, edit);
    assert.deepEqual(ofPart(written, 'p1').map(p => [p.fabricId, p.fill.scale]),
      [['cream', 2], ['cream', 2], ['cream', 2], ['navy', 4]]);
    assert.equal(written.blocks[0].parts[1], state.blocks[0].parts[1], 'untouched parts are shared');
    assert.equal(first.fabricId, 'navy', 'the original copy is unchanged');
  });

  // ---------------------------------------------------------------- Unlink
  test('unlink: the selected blocks become cells of loose pieces in the definition’s fabrics, the others stay linked', () => {
    const { state: laid } = nineByTwelve(), state = after(laid, Q.quiltEdits.assignFabric(laid, [partPiece(laid, 0, 'p1').id], 'cream'));
    const before = JSON.stringify([state.blocks, state.layout, state.order]);
    const chosen = [...cellPieces(state, 0), ...cellPieces(state, 1), ...cellPieces(state, 2), partPiece(state, 3, 'p5')];
    const change = B().unlink(state, ids(chosen)), freed = after(state, change), grid = gridIn(freed);
    assert.equal(JSON.stringify([state.blocks, state.layout, state.order]), before, 'the state given is unchanged');
    assert.deepEqual([change.ok, change.shapes, change.added], [true, [], []]);
    assert.deepEqual(freed.order, state.order, 'every id keeps its place in the drawing order');
    assert.deepEqual([kindOf(freed, 'cell').length, kindOf(freed, 'part').length], [27, 81], 'cell 3, only partly selected, stays linked');
    assert.deepEqual(grid.cells[0].pieces.map((p) => [p.id, p.x, p.y, p.fabricId]),
      NINE_IDS.map((id, i) => [id, 1.5 + 3 * (i % 3), 1.5 + 3 * Math.floor(i / 3), i % 2 ? 'cream' : (i ? 'navy' : 'cream')]), 'in the cell’s frame, in the definition’s fabrics');
    assert.deepEqual(grid.cells[1].pieces[0].x, 1.5, "cell 1's pieces measure from its own corner");
    assert.deepEqual(kindOf(freed, 'cell').map(spot), [...cellPieces(state, 0), ...cellPieces(state, 1), ...cellPieces(state, 2)].map(spot), 'they stay where they are');
    assert.ok(kindOf(freed, 'part').every((p) => state.pieces.includes(p)), 'a linked piece stays the same object');
    assert.equal(B().unlink(state, ids(cellPieces(state, 4)).slice(1)).tree.layout, state.layout, 'no whole block: nothing changes');
  });

  test('unlink: unlinking every block leaves every cell loose, and Unlink of the whole grid leaves loose pieces where they lie, ids and order kept', () => {
    const state = arrowLaid(3, 3, 'alternate', 'cream');
    const cells = after(state, B().unlink(state, ids(kindOf(state, 'part'))));
    assert.deepEqual([kindOf(cells, 'part').length, kindOf(cells, 'cell').length, kindOf(cells, 'plain').length], [0, 45, 4]);
    const change = B().unlinkGrid(state, gridIn(state).id, uid2), loose = after(state, change);
    assert.deepEqual([loose.layout.centre.grids, loose.blocks, loose.order], [[], [], state.order]);
    assert.deepEqual(loose.pieces.map((p) => [p.id, p.x, p.y, p.rotation, p.flipX, p.flipY, p.fabricId, p.origin.kind]),
      state.pieces.map((p) => [p.id, p.x, p.y, p.rotation, p.flipX, p.flipY, p.fabricId, 'loose']));
    const plainShapes = new Set(loose.pieces.filter((p) => kindOf(state, 'plain').some((q) => q.id === p.id)).map((p) => p.shapeId));
    assert.equal(plainShapes.size, 1);
    const [plainShape] = change.shapes;
    assert.deepEqual([change.shapes.length, plainShape.id === [...plainShapes][0], plainShape.name, plainShape.id.startsWith('lay:')], [1, true, 'Plain 9×9', false],
      'a plain block becomes a loose piece on a library shape');
    assert.deepEqual([loose.quilt.width, loose.quilt.height], [27, 27]);
  });

  test('unlink: interleaved grids share a new plain shape and another selected block stays in its cell', () => {
    const start = nineLaid(2, 1);
    let state = after(start, Q.quiltEdits.duplicate(start, start.order, uid2));
    for (const grid of state.layout.centre.grids.slice(1)) {
      state = after(state, changed(state, { across: 2, layout: 'alternate', plainFabricId: 'cream' }, grid));
    }
    const [original, a, b] = state.layout.centre.grids, plain = b.cells[1].plain.id;
    state = after(state, Q.quiltEdits.setFill(state, [plain], { scale: 2 }));
    state = after(state, Q.quiltEdits.reorder(state, [plain], 'back'));
    const inGrid = grid => ids(state.pieces.filter(p => p.origin.node === grid.id));
    const selected = [...inGrid(a), ...inGrid(b), ...ids(cellPieces(state, 0))];
    const change = Q.quiltEdits.unlinkPieces(state, selected, uid2), freed = after(state, change);
    assert.deepEqual(freed.layout.centre.grids.map(g => g.id), [original.id]);
    assert.deepEqual(gridIn(freed).cells.map(c => c.kind), ['independent', 'linked']);
    assert.deepEqual(ids(freed.layout.centre.pieces), [...inGrid(b), ...inGrid(a)], 'first grid drawn comes first in storage');
    assert.equal(change.shapes.length, 1);
    const plainIds = [plain, a.cells[1].plain.id];
    assert.deepEqual(freed.pieces.filter(p => plainIds.includes(p.id)).map(p => p.shapeId), [change.shapes[0].id, change.shapes[0].id]);
    const drawn = p => [p.id, ...pose(p), p.fabricId, p.fill || {}];
    assert.deepEqual(freed.pieces.map(drawn), state.pieces.map(drawn));
    const invalid = Q.quiltEdits.unlinkPieces(state, selected, () => 'lay:' + uid2('bad'));
    assert.deepEqual(invalid, refusedWith('Each new shape needs a unique identifier.'));
  });

  // ---------------------------------------------------------------- Remove shape
  test('blocks: Remove shape drops the empty definition and retains unrelated plain patches', () => {
    const arrow = arrowLaid(3, 3, 'alternate', 'cream');
    const lessTriangles = Q.quiltEdits.removeShape(arrow, 'hst3'), less = after(arrow, lessTriangles);
    assert.deepEqual([less.blocks[0].parts.length, less.pieces.length, lessTriangles.removedCount], [8, 44, 5]);
    const nine = fx.design(fx.nine()), alternate = after(nine, repeat2(nine, { across: 3, down: 3, layout: 'alternate', plainFabricId: 'cream' }));
    const change = Q.quiltEdits.removeShape(alternate, 'sq3'), gone = after(alternate, change);
    const plains = kindOf(alternate, 'plain');
    assert.deepEqual([gone.blocks, gone.pieces, gone.order], [[], plains, ids(plains)]);
    assert.equal(gridIn(gone).arrangement, 'pieced');
    assert.equal(change.removedCount, 45, 'only copies cut from the deleted shape go');
    assert.ok(!gone.shapes.some((s) => s.id === 'sq3'));
  });

  // ---------------------------------------------------------------- on point
  // The setting triangles by kind, each [x, y, rotation], in the order laid.
  const laidTrianglesOf = (state, type) => kindOf(state, 'triangle').filter((p) => shapeNamed(state, p).type === type).map((p) => [p.x, p.y, p.rotation]);
  const centresOf = (state) => gridIn(state).cells.map((cell, k) => B().placementOf(state.blocks[0], state.blocks[0].parts[0], partPiece(state, k, 'p1')));
  const onPointState = (w, across, down) => { const nine = fx.design(fx.ninePatch(w)), change = onPoint2(nine, across, down); return { change, state: after(nine, change) }; };

  test('on point: unlinking Pinwheel keeps the side setting triangle recipe and yardage', () => {
    const pinwheel = Q.blockLibrary.stateOf(fx.sampleBlocks().find(b => b.slug === 'pinwheel'));
    const fabricId = fx.cloth(pinwheel, 'Cream');
    const laid = after(pinwheel, B().changeBlocks(pinwheel, gridIn(pinwheel).id,
      { across: 3, down: 3, setting: 'onPoint', triangleFabricId: fabricId }, uid2));
    const side = kindOf(laid, 'triangle').find(p => shapeNamed(laid, p).type === 'qst');
    const drawn = fx.custom(shapeNamed(laid, side).points);
    const state = { ...laid, shapes: [drawn, ...laid.shapes] };
    const freed = after(state, B().unlinkGrid(state, gridIn(state).id, uid2));
    for (const project of [state, freed]) {
      const cream = Q.production.build(project).fabrics.find(f => f.fabricId === fabricId);
      const row = cream.rows.find(r => r.pieceIds.includes(side.id));
      assert.deepEqual([row.recipe.kind, row.cuts, row.recipe.cutW, cream.amount.value], ['square-cut', 2, 15.5, 1.5]);
    }
  });

  test('on point: 6″ blocks 3 by 3', () => {
    const { change, state } = onPointState(6, 3, 3);
    assert.deepEqual([change.ok, change.placedCount, change.plainCount, change.sideCount, change.cornerCount], [true, 13, 0, 8, 4]);
    assert.deepEqual([state.pieces.length, kindOf(state, 'part').length, kindOf(state, 'triangle').length], [129, 117, 12]);
    assert.deepEqual([state.quilt.width, state.quilt.height], [25.4558, 25.4558]);
    assert.equal(change.added.length, 120, 'twelve new copies and the twelve triangles');
    assert.ok(isLaidIntact(state));
    const grid = gridIn(state), d = 6 * Math.SQRT2;
    assert.deepEqual([grid.arrangement, grid.left, grid.top, grid.cells.length], ['onPoint', 0, 0, 13]);
    assert.ok(grid.cells.every((cell) => cell.copy.rotation === 45 && cell.copy.flipX === 1 && cell.copy.flipY === 1));
    const centres = [[0.5, 0.5], [1.5, 0.5], [2.5, 0.5], [1, 1], [2, 1], [0.5, 1.5], [1.5, 1.5], [2.5, 1.5], [1, 2], [2, 2],
      [0.5, 2.5], [1.5, 2.5], [2.5, 2.5]].map(([i, j]) => [i * d, j * d]);
    assert.ok(centresOf(state).every((p, k) => isNearPoint([p.x, p.y], centres[k]) && isNearStep(p.rotation, 45)), JSON.stringify(centresOf(state)));
    const sides = laidTrianglesOf(state, 'qst'), corners = laidTrianglesOf(state, 'hst');
    assert.deepEqual(sides.map(([, , r]) => r).sort(byNumber), [0, 0, 90, 90, 180, 180, 270, 270]);
    assert.deepEqual(corners.map(([, , r]) => r).sort(byNumber), [0, 90, 180, 270]);
    const W = 3 * d, q = d / 4;
    const sideAt = { 0: [[d, q], [2 * d, q]], 90: [[W - q, d], [W - q, 2 * d]], 180: [[d, W - q], [2 * d, W - q]], 270: [[q, d], [q, 2 * d]] };
    for (const [rotation, spots] of Object.entries(sideAt)) {
      const laid = sides.filter(([, , r]) => r === Number(rotation));
      assert.ok(spots.every((at) => laid.some(([x, y]) => isNearPoint([x, y], at))), `sides at ${rotation}: ${JSON.stringify(laid)}`);
    }
    const cornerAt = { 0: [q, q], 90: [W - q, q], 180: [W - q, W - q], 270: [q, W - q] };
    assert.ok(corners.every(([x, y, r]) => isNearPoint([x, y], cornerAt[r])), JSON.stringify(corners));
    const laidShapes = state.shapes.filter((s) => s.layout).map((s) => [s.name, s.type]);
    assert.deepEqual(laidShapes, [['Side setting triangle 8.485', 'qst'], ['Corner setting triangle 4.243', 'hst']]);
    assert.deepEqual(change.shapes, [], 'the triangles are cut from layout shapes: the library gains none');
    assert.ok(kindOf(state, 'triangle').every((p) => p.fabricId === 'teal' && change.added.includes(p.id)), 'the triangles take the fabric chosen');
    assert.deepEqual([grid.triangles.fabric, Object.keys(grid.triangles.own).length], ['teal', 12]);
  });

  test('on point: 6″ blocks 2 by 4', () => {
    const { change, state } = onPointState(6, 2, 4);
    assert.deepEqual([change.placedCount, change.sideCount, change.cornerCount, state.pieces.length], [11, 8, 4, 111]);
    assert.deepEqual([state.quilt.width, state.quilt.height], [16.9706, 33.9411]);
    assert.ok(isLaidIntact(state));
  });

  test('on point: 12″ blocks 3 by 4', () => {
    const { change, state } = onPointState(12, 3, 4);
    assert.deepEqual([change.placedCount, change.sideCount, change.cornerCount, state.pieces.length], [18, 10, 4, 176]);
    assert.deepEqual([state.quilt.width, state.quilt.height], [50.9117, 67.8823]);
    assert.ok(isLaidIntact(state));
  });

  test('on point: 1 by 1 gives one block and four corners', () => {
    const { change, state } = onPointState(6, 1, 1);
    assert.deepEqual([change.ok, change.placedCount, change.sideCount, change.cornerCount, state.pieces.length], [true, 1, 0, 4, 13]);
    assert.deepEqual(state.shapes.filter((s) => s.layout).map((s) => s.type), ['hst'], 'no side triangle, so no qst shape');
    assert.deepEqual([state.quilt.width, state.quilt.height], [8.4853, 8.4853]);
    assert.deepEqual(laidTrianglesOf(state, 'hst').map(([, , r]) => r).sort(byNumber), [0, 90, 180, 270]);
  });

  test("on point: the first block keeps the selection's ids", () => {
    const { state } = onPointState(6, 3, 3), first = state.pieces.slice(0, 9);
    assert.deepEqual(ids(first), NINE_IDS);
    assert.deepEqual(first.map((p) => [p.block.placed, p.block.part]), PARTS.map((part) => [gridIn(state).id + ':0', part]));
    assert.ok(first.every((p) => p.rotation === 45), 'turned 45° into place');
    const [b1] = centresOf(state), half = 3 * Math.SQRT2;
    assert.ok(isNearPoint([b1.x, b1.y], [half, half]) && isNearStep(b1.rotation, 45), JSON.stringify(b1));
    assert.deepEqual(first.map((p) => p.fabricId), fx.ninePatch(6).pieces.map((p) => p.fabricId), 'each keeps its fabric');
  });

  test('on point: the piece cap counts the triangles', () => {
    const squares = fx.design(SQUARES_400), allowed = onPoint2(squares, 3, 3);
    assert.deepEqual([allowed.ok, allowed.placedCount, allowed.added.length], [true, 13, 12 * 400 + 12]);
    assert.deepEqual(onPoint2(squares, 4, 3), refusedWith('That would add 6,814 pieces: use fewer blocks'));
  });

  test('on point: the layout is ignored', () => {
    const nine = fx.design(fx.ninePatch(6));
    const lie = (change) => after(nine, change).pieces.map((p) => [p.x, p.y, p.rotation, p.flipX, p.flipY, p.fabricId, p.origin.kind, p.block && p.block.part]);
    const straight = onPoint2(nine, 3, 3, { layout: 'straight' });
    assert.deepEqual(lie(onPoint2(nine, 3, 3, { layout: 'turned' })), lie(straight), 'turned');
    const alternate = onPoint2(nine, 3, 3, { layout: 'alternate', plainFabricId: 'cream' });
    assert.deepEqual([lie(alternate), alternate.plainCount], [lie(straight), 0], 'alternate, with no plain block');
  });

  test('on point: a block that is not square is refused', () => {
    const nine = fx.ninePatch(9), six = fx.design({ ...nine, pieces: nine.pieces.slice(0, 6) });
    const NOT_SQUARE = refusedWith('On point needs square blocks: this block is 9″ × 6″');
    assert.deepEqual(onPoint2(six, 3, 3), NOT_SQUARE);
    assert.deepEqual(onPoint2(six, 3, 3, { layout: 'turned' }), NOT_SQUARE, "the layout is ignored, so Turned's refusal is not given");
    assert.deepEqual(onPoint2(six, 3, 3, { name: 'x'.repeat(61) }), refusedWith('Block name: up to 60 characters'), '3 before it');
    assert.deepEqual(onPoint2(six, 45, 1), NOT_SQUARE, 'it before the limits');
  });

  test('on point: the selection must be every loose piece of a centre with no grid', () => {
    const WHOLE_QUILT = refusedWith('On point lays out the whole quilt: select every piece first');
    const nine = fx.nine(), square = { ...nine.pieces[0], id: 'sq', x: 30, y: 30 };
    const withSquare = fx.design({ ...nine, pieces: [...nine.pieces, square] });
    assert.deepEqual(repeat2(withSquare, { across: 3, down: 3, setting: 'onPoint' }, NINE_IDS), WHOLE_QUILT);
    const sixAndASquare = fx.design({ ...nine, pieces: [...nine.pieces.slice(0, 6), square] });
    assert.deepEqual(repeat2(sixAndASquare, { across: 3, down: 3, setting: 'onPoint' }, NINE_IDS.slice(0, 6)), WHOLE_QUILT, 'before the square refusal');
    assert.equal(repeat2(withSquare, { across: 3, down: 3, setting: 'straight' }, NINE_IDS).ok, true, 'Straight lays part of the quilt as before');
    const laid = after(withSquare, repeat2(withSquare, { across: 1, down: 1 }, ['sq']));
    assert.deepEqual(repeat2(laid, { across: 3, down: 3, setting: 'onPoint' }, NINE_IDS), WHOLE_QUILT, 'a centre holding a grid is not the whole quilt');
  });

  test("blocks: the turn of a piece's copy is its cell's", () => {
    const state = arrowLaid(2, 2, 'turned'), turnOf = B().blockTurnOf(state), p1 = partPiece(state, 1, 'p1');
    assert.equal(turnOf(p1), 90);
    assert.equal(turnOf(partPiece(state, 0, 'p1')), 0);
    assert.equal(turnOf(fx.design(fx.nine()).pieces[0]), 0, 'a loose piece');
    assert.equal(turnOf({ ...p1, origin: { ...p1.origin, node: 'grd_x' } }), 0, 'a grid the quilt lacks');
    assert.equal(turnOf({ ...p1, origin: { ...p1.origin, cell: 9 } }), 0, 'a cell the grid lacks');
    const { state: onPoint } = onPointState(6, 3, 3);
    assert.equal(B().blockTurnOf(onPoint)(partPiece(onPoint, 5, 'p2')), 45, 'on point');
  });

  test("follow: on point, a part edit leaves the other parts' pieces and the triangles the same objects", () => {
    const { state } = onPointState(6, 3, 3), turned = after(state, Q.quiltEdits.rotate(state, [partPiece(state, 4, 'p5').id], 90));
    assert.equal(ofPart(turned, 'p5').length, 13, 'every copy keeps its p5');
    assert.ok(ofPart(turned, 'p5').every((p) => p.rotation === 135), 'the turn is made in all 13 copies');
    const now = new Map(turned.pieces.map((p) => [p.id, p]));
    const renewed = state.pieces.filter((p) => !(p.block && p.block.part === 'p5') && now.get(p.id) !== p);
    assert.deepEqual(ids(renewed), [], `${renewed.length} pieces outside the p5 parts are new objects`);
  });

  // The store tests open NINE through a quilt file and Repeat it on point through Q.quiltEdits.applyChange, as the
  // Repeat dialog does. openNineOnPoint2 gives back the quilt as opened, as snapshotText writes it.
  const S2 = () => Q.store.state;
  const snapshot2 = () => JSON.stringify({ pieces: S2().pieces, shapes: S2().shapes, size: [S2().quilt.width, S2().quilt.height] });
  function openNineOnPoint2(triangleFabricId = null) {
    Q.store.importProjectFile(JSON.stringify(fx.projectFile(fx.nine())));
    const opened = snapshot2();
    const change = B().repeat(S2(), ids(S2().pieces), { name: '', across: 3, down: 3, setting: 'onPoint', triangleFabricId }, Q.store.uid);
    assert.deepEqual(Q.quiltEdits.applyChange(change), { applied: true }, 'NINE set on point 3 by 3');
    assert.equal(S2().pieces.length, 129);
    return opened;
  }

  test('follow: an edit inside an on-point block follows into every block', async () => {
    try {
      openNineOnPoint2();
      const before = S2().pieces, triangles = kindOf(S2(), 'triangle'), others = before.filter((p) => p.block && p.block.part !== 'p5');
      assert.deepEqual(Q.quiltEdits.applyChange(Q.quiltEdits.rotate(S2(), [partPiece(S2(), 4, 'p5').id], 90)), { applied: true });
      const p5Before = ofPart({ pieces: before }, 'p5'), p5After = ofPart(S2(), 'p5');
      assert.equal(p5After.length, 13);
      assert.ok(p5After.every((p, k) => isNearPoint(spot(p), spot(p5Before[k])) && p.rotation === Q.geo.normAngle(p5Before[k].rotation + 90)),
        JSON.stringify(p5After.map(pose)));
      const now = new Map(S2().pieces.map((p) => [p.id, p]));
      assert.ok(others.every((p) => now.get(p.id) === p), 'the other parts are the same objects');
      assert.ok(triangles.every((t) => S2().pieces.includes(t)), 'the setting triangles are the same objects');
      assert.equal(B().placedBlocks(S2()).size, 13);
      assert.ok(isLaidIntact(S2()));
      // The corner square moved ¼″ right in the quilt is ¼″ × cos 45° right and up in its block's frame, past the
      // block's top edge: refused.
      const pieces = S2().pieces;
      assert.deepEqual(Q.quiltEdits.applyChange(Q.quiltEdits.moveBy(S2(), [partPiece(S2(), 4, 'p1').id], 0.25, 0)),
        { applied: false, reason: 'refused', message: 'Pieces of a linked block stay inside its 9″ × 9″ rectangle' });
      assert.equal(S2().pieces, pieces, 'nothing moved');
      const c = Math.SQRT1_2, s = Math.SQRT1_2, inBlock = [0.25 * c, -0.25 * s], inQuilt = [c * inBlock[0] - s * inBlock[1], s * inBlock[0] + c * inBlock[1]];
      const p5Now = ofPart(S2(), 'p5');
      assert.deepEqual(Q.quiltEdits.applyChange(Q.quiltEdits.moveBy(S2(), [partPiece(S2(), 4, 'p5').id], 0.25, 0)), { applied: true });
      const moved = ofPart(S2(), 'p5');
      assert.ok(moved.every((p, k) => isNearPoint(spot(p), [p5Now[k].x + inQuilt[0], p5Now[k].y + inQuilt[1]])), JSON.stringify(moved.map(spot)));
      const part = S2().blocks[0].parts[4];
      assert.ok(isNearPoint([part.x, part.y], [4.5 + inBlock[0], 4.5 + inBlock[1]]), `part p5 at ${part.x}, ${part.y}`);
      assert.ok(isLaidIntact(S2()));
    } finally {
      await Q.store.saveNow();
    }
  });

  test('on point: one undo takes back the blocks and the setting triangles', async () => {
    try {
      const before = openNineOnPoint2('navy');
      assert.deepEqual([S2().pieces.length, S2().shapes.length, S2().quilt.width], [129, 3, 38.1838]);
      assert.deepEqual(Q.store.undo(), { applied: true });
      assert.equal(snapshot2(), before);
      assert.deepEqual(S2().blocks, []);
      assert.equal(Q.store.canUndo(), false, 'the Repeat was one step');
      assert.deepEqual(Q.store.redo(), { applied: true });
      assert.deepEqual([S2().pieces.length, S2().shapes.length, S2().blocks.length, S2().quilt.width, S2().quilt.height], [129, 3, 1, 38.1838, 38.1838]);
      assert.ok(isLaidIntact(S2()));
    } finally {
      await Q.store.saveNow();
    }
  });

  // ================================================================ Change blocks (task 2.2, design §9.3)
  // The answers Change blocks opens with for a grid (its first unless given): its counts, Setting and Layout, every
  // fabric kept (ruling 2: undefined), and deleted setting triangles left off; `over` laid on top.
  function answersOf(state, over = {}, grid = gridIn(state)) {
    const isOnPoint = grid.arrangement === 'onPoint';
    return {
      across: grid.across, down: grid.down, setting: isOnPoint ? 'onPoint' : 'straight', layout: isOnPoint ? 'straight' : grid.arrangement,
      plainFabricId: undefined, triangleFabricId: isOnPoint && !grid.triangles ? Q.blocks.TRIANGLES_OFF : undefined, ...over,
    };
  }
  const changed = (state, over = {}, grid = gridIn(state)) => B().changeBlocks(state, grid.id, answersOf(state, over, grid), uid2);
  // Answers that change nothing make a change that says "No change yet", shows nothing, is a fabric edit and holds the
  // state's own tree.
  function assertNoChange(change, state, note) {
    assert.deepEqual([change.ok, change.unchanged, change.line, change.pieceIds, change.layout], [true, true, 'No change yet', [], false], note);
    assert.ok(change.tree.blocks === state.blocks && change.tree.layout === state.layout && change.tree.order === state.order,
      `${note || 'no change'}: the tree stays the same objects`);
  }
  const cellKind = (cell) => (cell.copy ? 'copy' : cell.plain ? 'plain' : cell.pieces ? 'pieces' : 'empty');
  // Each cell of the grid by its place, '<row>,<col>' (half steps on point).
  const cellsByPlace = (state, grid = gridIn(state)) => {
    const places = Q.layout.placesOf(grid, state.blocks.find((d) => d.id === grid.block));
    return new Map(places.map((place) => [place.row + ',' + place.col, grid.cells[place.index]]));
  };
  // NINE at (0, 0) repeated across × down in the layout, plain blocks in Cream: the whole quilt.
  const nineLaid = (across, down, layout = 'straight') => {
    const nine = fx.design(fx.nine());
    return after(nine, repeat2(nine, { across, down, layout, plainFabricId: 'cream' }));
  };
  // The state with a loose piece `id` on its library's first shape added to the centre at (x, y), drawn on top.
  const withLooseSquare = (state, id, x, y) => {
    const { centre } = state.layout, library = Q.layout.libraryOf(state.shapes);
    const square = { id, shapeId: library[0].id, x, y, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: null, fill: {} };
    return fx.fromTree({ blocks: state.blocks, layout: { ...state.layout, centre: { ...centre, pieces: [...centre.pieces, square] } }, order: [...state.order, id] },
      { shapes: library, fabrics: state.fabrics });
  };
  const sashed = (state, width, cornerstones) =>
    after(state, Q.borders.addSashing(state, { cols: 3, rows: 3, width, cornerstones, fabricId: null, cornerFabricId: null }, uid2));
  const cellIds = (state, index) => gridIn(state).cells[index].pieces.map((p) => p.id);

  test('change blocks: more counts add copies, or plain blocks where the layout puts them; cells keep their contents by place', () => {
    let state = nineLaid(2, 2);
    state = after(state, Q.quiltEdits.rotate(state, ids(cellPieces(state, 2)), 90));
    state = after(state, Q.quiltEdits.removePieces(state, ids(cellPieces(state, 1))));
    state = after(state, B().unlink(state, ids(cellPieces(state, 3))));
    const before = gridIn(state).cells, change = changed(state, { across: 3, down: 3 }), grown = after(state, change), grid = gridIn(grown);
    assert.equal(change.ok, true, change.message);
    assert.deepEqual([grid.across, grid.down, grid.cells.length, grid.arrangement], [3, 3, 9, 'straight']);
    assert.ok([0, 1, 3, 4].every((index, k) => grid.cells[index] === before[k]), 'row 1, column 0 is cell 3 now, not cell 2');
    assert.deepEqual([grid.cells[3].copy.rotation, grid.cells[1], cellKind(grid.cells[4])], [90, { kind: 'empty' }, 'pieces'], 'the hand turn, the hole and the unlinked block stay');
    assert.deepEqual([2, 5, 6, 7, 8].map((i) => grid.cells[i].copy), fx.many(5, () => STRAIGHT_COPY), 'the new places take copies');
    assert.equal(change.added.length, 45);
    assert.deepEqual([grown.quilt.width, grown.quilt.height], [27, 27], 'a grid that filled the quilt keeps filling it');
    assert.ok(isLaidIntact(grown));
    const alternate = nineLaid(2, 2, 'alternate'), wider = gridIn(after(alternate, changed(alternate, { across: 3, down: 3 })));
    assert.deepEqual(wider.cells.map(cellKind), ['copy', 'plain', 'copy', 'plain', 'copy', 'plain', 'copy', 'plain', 'copy']);
    assert.ok(wider.cells[1] === gridIn(alternate).cells[1] && wider.cells[3] === gridIn(alternate).cells[2], 'the plain blocks keep their places');
  });

  test('change blocks: fewer counts drop the last rows and columns, and the line names how many blocks go', () => {
    const alternate = nineLaid(3, 3, 'alternate'), was = gridIn(alternate);
    const change = changed(alternate, { across: 2, down: 2 }), less = after(alternate, change), grid = gridIn(less);
    assert.deepEqual(grid.cells.map(cellKind), ['copy', 'plain', 'plain', 'copy']);
    assert.ok([0, 1, 3, 4].every((from, i) => grid.cells[i] === was.cells[from]), 'each kept cell is the one at its place');
    assert.equal(change.line, '3 blocks and 2 plain blocks go.');
    const goneIds = Q.layout.gridIds({ cells: [2, 5, 6, 7, 8].map((i) => was.cells[i]) });
    assert.equal(goneIds.length, 3 * 9 + 2);
    assert.ok(goneIds.every((id) => !less.order.includes(id)), 'their ids leave the drawing order');
    assert.deepEqual([less.pieces.length, less.quilt.width, less.quilt.height], [2 * 9 + 2, 18, 18]);
    assert.equal(changed(nineLaid(3, 4), { across: 3, down: 3 }).line, '3 blocks go.');
    assert.equal(changed(nineLaid(2, 1), { across: 1, down: 1 }).line, '1 block goes.');
  });

  test('change blocks: a dropped cell holding loose pieces is refused, with Show', () => {
    const laid = nineLaid(3, 3), one = after(laid, B().unlink(laid, ids(cellPieces(laid, 8))));
    assert.deepEqual(changed(one, { across: 2 }), { ok: false, pieceIds: cellIds(one, 8),
      message: '1 unlinked block is in a row or column that would go: delete its pieces first, or keep more blocks' });
    assert.equal(changed(one, { down: 4 }).ok, true, 'more blocks keep it');
    const two = after(one, B().unlink(one, ids(cellPieces(one, 7))));
    assert.deepEqual(changed(two, { across: 2, down: 2 }), { ok: false, pieceIds: [...cellIds(two, 7), ...cellIds(two, 8)],
      message: '2 unlinked blocks are in rows or columns that would go: delete their pieces first, or keep more blocks' });
  });

  test('change blocks: counts or fabrics alone keep hand turns and mirrors', () => {
    let state = nineLaid(3, 3, 'alternate');
    state = after(state, Q.quiltEdits.rotate(state, ids(cellPieces(state, 0)), 180));
    state = after(state, Q.quiltEdits.flip(state, ids(cellPieces(state, 4)), 'h'));
    const was = gridIn(state);
    assert.deepEqual([was.cells[0].copy.rotation, was.cells[4].copy.flipX], [180, -1]);
    const wider = gridIn(after(state, changed(state, { across: 4 })));
    assert.ok(wider.cells[0] === was.cells[0] && wider.cells[5] === was.cells[4], 'counts keep them');
    const recoloured = gridIn(after(state, changed(state, { plainFabricId: 'navy' })));
    assert.ok(recoloured.cells[0] === was.cells[0] && recoloured.cells[4] === was.cells[4], 'a fabric keeps them');
    assert.equal(recoloured.plainFabric, 'navy');
  });

  test('change blocks: changing the layout turns cells again and says so; an empty cell stays empty (D1)', () => {
    let state = arrowLaid(3, 3, 'straight');
    state = after(state, Q.quiltEdits.rotate(state, ids(cellPieces(state, 0)), 90));
    state = after(state, Q.quiltEdits.rotate(state, ids(cellPieces(state, 2)), 180));
    state = after(state, Q.quiltEdits.flip(state, ids(cellPieces(state, 8)), 'h'));
    state = after(state, Q.quiltEdits.removePieces(state, ids(cellPieces(state, 1))));
    const was = gridIn(state), change = changed(state, { layout: 'turned' }), turned = after(state, change), grid = gridIn(turned);
    assert.equal(change.line, '3 blocks turned or mirrored by hand will be turned again.');
    assert.equal(grid.arrangement, 'turned');
    assert.deepEqual(grid.cells.map((cell) => cell.copy && [cell.copy.rotation, cell.copy.flipX, cell.copy.flipY]),
      [[0, 1, 1], undefined, [0, 1, 1], [270, 1, 1], [180, 1, 1], [270, 1, 1], [0, 1, 1], [90, 1, 1], [0, 1, 1]], 'pinwheel turns, mirrors reset');
    assert.deepEqual(grid.cells[1], { kind: 'empty' }, 'the hole stays a hole');
    assert.ok(grid.cells.every((cell, i) => !cell.copy || cell.ids === was.cells[i].ids), 'each copy keeps its ids');
    assert.deepEqual([change.added, turned.order], [[], state.order]);
    assert.ok(isLaidIntact(turned));
    const alternate = changed(state, { layout: 'alternate' }), grid2 = gridIn(after(state, alternate));
    assert.deepEqual(grid2.cells.map(cellKind), ['copy', 'empty', 'copy', 'plain', 'copy', 'plain', 'copy', 'plain', 'copy'], 'a hole where a plain block goes stays a hole');
    assert.equal(alternate.line, '3 blocks turned or mirrored by hand will be turned again.');
    assert.equal(alternate.added.length, 3, 'one new id for each plain block');
    assert.ok(Q.layout.gridIds({ cells: [3, 5, 7].map((i) => was.cells[i]) }).every((id) => !after(state, alternate).order.includes(id)), 'the copies they replace go');
  });

  test('change blocks: a cell of loose pieces that would become a plain block is refused, with Show', () => {
    const laid = nineLaid(3, 3), odd = after(laid, B().unlink(laid, ids(cellPieces(laid, 1))));
    assert.deepEqual(changed(odd, { layout: 'alternate' }), { ok: false, pieceIds: cellIds(odd, 1),
      message: '1 unlinked block is where Alternate puts a plain block: delete its pieces first, or choose another layout' });
    const even = after(laid, B().unlink(laid, ids(cellPieces(laid, 4)))), grid = gridIn(after(even, changed(even, { layout: 'alternate' })));
    assert.equal(grid.cells[4], gridIn(even).cells[4], 'where Alternate puts a block, the unlinked block stays');
  });

  test('change blocks: changing Setting rebuilds the cells, counts the hand turns and the empty cells, and refuses loose pieces', () => {
    const nine = fx.design(fx.ninePatch(6));
    let state = after(nine, repeat2(nine, { across: 3, down: 3 }));
    state = after(state, Q.quiltEdits.rotate(state, ids(cellPieces(state, 0)), 90));
    state = after(state, Q.quiltEdits.removePieces(state, ids(cellPieces(state, 5))));
    const was = gridIn(state), change = changed(state, { setting: 'onPoint', triangleFabricId: 'teal' }), onPoint = after(state, change), grid = gridIn(onPoint);
    assert.equal(change.line, '1 block turned or mirrored by hand will be turned again. 1 empty cell gets its block back.');
    assert.deepEqual([grid.arrangement, grid.cells.length, grid.triangles.fabric, Object.keys(grid.triangles.own).length], ['onPoint', 13, 'teal', 12]);
    assert.ok(grid.cells.every((cell) => cell.copy && cell.copy.rotation === 45 && cell.copy.flipX === 1 && cell.copy.flipY === 1), 'every cell a copy, set on point');
    assert.deepEqual(grid.cells[0].ids, was.cells[0].ids, 'the first copy keeps its ids');
    assert.deepEqual([onPoint.pieces.length, onPoint.quilt.width, onPoint.quilt.height], [129, 25.4558, 25.4558]);
    assert.ok(isLaidIntact(onPoint));
    const straight = changed(onPoint, { setting: 'straight' }), back = after(onPoint, straight), backGrid = gridIn(back);
    assert.deepEqual([backGrid.arrangement, backGrid.cells.length, backGrid.triangles, back.pieces.length, back.quilt.width], ['straight', 9, null, 81, 18]);
    assert.ok(backGrid.cells.every((cell) => cell.copy.rotation === 0));
    assert.ok(Q.layout.gridIds({ cells: grid.cells.slice(9), triangles: grid.triangles }).every((id) => !back.order.includes(id)), 'the outer copies and triangles go');
    const unlinked = after(state, B().unlink(state, ids(cellPieces(state, 4))));
    assert.deepEqual(changed(unlinked, { setting: 'onPoint' }), { ok: false, pieceIds: cellIds(unlinked, 4),
      message: 'Changing the Setting lays every block again: delete the pieces of the unlinked block first' });
  });

  test('change blocks: to or from On point only when the grid is all the quilt holds, at its corner, with no sashing and a square block', () => {
    const TO = 'On point lays out the whole quilt with square blocks and no sashing: ';
    const nine = fx.design(fx.ninePatch(6)), withSquare = withLooseSquare(nine, 'sq', 30, 30);
    const beside = after(withSquare, repeat2(withSquare, { across: 3, down: 3 }, NINE_IDS));
    assert.deepEqual(changed(beside, { setting: 'onPoint' }), refusedWith(TO + 'the quilt holds 1 other piece'));
    const moved = withLooseSquare(fx.design(fx.state({ ...fx.ninePatch(6), pieces: fx.ninePatch(6).pieces.map((p) => ({ ...p, x: p.x + 2, y: p.y + 2 })) })), 'sq', 30, 30);
    const off = after(moved, repeat2(moved, { across: 2, down: 2 }, NINE_IDS));
    assert.deepEqual([gridIn(off).left, gridIn(off).top], [2, 2]);
    assert.deepEqual(changed(off, { setting: 'onPoint' }), refusedWith(TO + "the quilt holds 1 other piece and the blocks do not start at the quilt's top left corner"));
    const sashedNine = sashed(nineLaid(2, 2), 2, false);
    assert.deepEqual(changed(sashedNine, { setting: 'onPoint' }), refusedWith(TO + 'these blocks have sashing'));
    const sixSquares = fx.design({ ...fx.nine(), pieces: fx.nine().pieces.slice(0, 6) }), oblong = after(sixSquares, repeat2(sixSquares, { across: 2, down: 2 }));
    assert.deepEqual(changed(oblong, { setting: 'onPoint' }), refusedWith(TO + 'this block is 9″ × 6″'));
    const { state: onPoint } = onPointState(6, 3, 3);
    assert.deepEqual(changed(withLooseSquare(onPoint, 'sq', 3, 3), { setting: 'straight' }),
      refusedWith('Setting these blocks straight lays out the whole quilt again: the quilt holds 1 other piece'));
    assert.equal(changed(nineLaid(2, 2), { setting: 'onPoint' }).ok, true, 'the whole quilt goes on point');
  });

  // The m4 review, I3: a grid's corner is measured inside the borders, so on a bordered quilt the refusal says that is the
  // corner meant, and blocks moved there go on point. The quilt's own corner lies on the border.
  test('change blocks: on a bordered quilt, On point names the top left corner inside the border, and blocks moved there go on point', () => {
    const TO = 'On point lays out the whole quilt with square blocks and no sashing: ';
    const nine = fx.design(fx.ninePatch(6)), laid = after(nine, repeat2(nine, { across: 2, down: 2 }, NINE_IDS));
    const bordered = after(laid, Q.borders.addBorder(laid, { width: 2, fabricId: null }, uid2)), blocks = ids(bordered.pieces.filter((p) => p.origin.node === gridIn(bordered).id));
    const moved = after(bordered, Q.quiltEdits.moveBy(bordered, blocks, 2, 2));
    assert.deepEqual([gridIn(moved).left, gridIn(moved).top, blocks.length], [2, 2, 36]);
    assert.deepEqual(changed(moved, { setting: 'onPoint' }), refusedWith(TO + 'the blocks do not start at the top left corner inside the border'));
    const twice = after(moved, Q.borders.addBorder(moved, { width: 1, fabricId: null }, uid2));
    assert.deepEqual(changed(twice, { setting: 'onPoint' }), refusedWith(TO + 'the blocks do not start at the top left corner inside the borders'));
    const onBorder = after(moved, Q.quiltEdits.moveBy(moved, blocks, -4, -4));
    assert.equal(changed(onBorder, { setting: 'onPoint' }).ok, false, "moved to the quilt's own corner, on the border, they are still refused");
    const inside = after(moved, Q.quiltEdits.moveBy(moved, blocks, -2, -2));
    assert.equal(changed(inside, { setting: 'onPoint' }).ok, true, 'moved to the corner inside the border, they go on point');
  });

  test('change blocks: counts on a sashed grid lay the new strips and cornerstones, grow the centre by the gaps, and put new ids above the grid', () => {
    const start = withLooseSquare(sashed(nineLaid(2, 2), 2, true), 'loose', 1.5, 1.5), was = gridIn(start);
    assert.deepEqual([start.quilt.width, Object.keys(was.sashing.own).length], [20, 5]);
    const change = changed(start, { across: 3, down: 3 }), grown = after(start, change), grid = gridIn(grown), { own } = grid.sashing;
    const keys = Q.laying.sashing(grid, 9, 9).map((laid) => laid.key);
    assert.deepEqual([keys.length, Object.keys(own).sort()], [16, keys.slice().sort()], 'none missing, none doubled');
    assert.ok(Object.keys(was.sashing.own).every((key) => own[key] === was.sashing.own[key]), 'the strips there keep their entries');
    assert.equal(new Set(Object.values(own).map((entry) => entry.id)).size, 16);
    assert.deepEqual([grown.quilt.width, grown.quilt.height], [31, 31], 'the centre grows by the blocks and the gaps');
    assert.deepEqual(grown.order, [...start.order.slice(0, -1), ...change.added, 'loose'], 'new ids just above the grid, below the piece drawn after it');
    assert.equal(change.added.length, 5 * 9 + 11);
    const one = changed(grown, { across: 1, down: 1 }), single = after(grown, one);
    assert.equal(gridIn(single).sashing, null);
    assert.ok(Object.values(own).every((entry) => !single.order.includes(entry.id)), 'the strips leave the drawing order');
    assert.deepEqual([single.pieces.length, single.quilt.width, single.quilt.height], [10, 9, 9]);
  });

  test('change blocks: counts on an On point grid keep triangles.own in step with the lattice', () => {
    const { state } = onPointState(6, 3, 3), was = gridIn(state);
    const change = changed(state, { across: 4 }), wider = after(state, change), grid = gridIn(wider), { own } = grid.triangles;
    assert.deepEqual(Object.keys(own), Q.laying.triangleKeys({ across: 4, down: 3 }));
    assert.ok(Object.keys(was.triangles.own).every((key) => own[key] === was.triangles.own[key]), 'the triangles there keep their entries');
    assert.ok(['side:top:2', 'side:bottom:2'].every((key) => change.added.includes(own[key].id)));
    const placesBefore = cellsByPlace(state), placesAfter = cellsByPlace(wider);
    assert.ok([...placesBefore].every(([place, cell]) => placesAfter.get(place) === cell), 'each cell keeps its place on the lattice');
    assert.deepEqual([grid.cells.length, wider.pieces.length, wider.quilt.width, wider.quilt.height], [18, 18 * 9 + 14, 33.9411, 25.4558]);
    assert.ok(isLaidIntact(wider));
    const small = after(wider, changed(wider, { across: 2, down: 2 })), smallGrid = gridIn(small);
    assert.deepEqual(Object.keys(smallGrid.triangles.own), Q.laying.triangleKeys({ across: 2, down: 2 }));
    assert.ok(['side:top:1', 'side:top:2', 'side:right:1'].every((key) => !small.order.includes(own[key].id)), 'the triangles that go leave the drawing order');
    assert.deepEqual([smallGrid.cells.length, small.pieces.length], [5, 5 * 9 + 8]);
  });

  test('change blocks: deleted setting triangles are laid again for a fabric or Choose later; left off they read "No change yet"', () => {
    const { state } = onPointState(6, 3, 3), bare = after(state, Q.quiltEdits.removePieces(state, ids(kindOf(state, 'triangle'))));
    assert.equal(gridIn(bare).triangles, null);
    assertNoChange(changed(bare), bare, 'the list opens on "Deleted: leave them off"');
    assertNoChange(changed(bare, { triangleFabricId: undefined }), bare);
    const later = changed(bare, { triangleFabricId: null }), laid = gridIn(after(bare, later));
    assert.deepEqual([laid.triangles.fabric, Object.keys(laid.triangles.own), later.added.length, later.layout],
      [null, Q.laying.triangleKeys({ across: 3, down: 3 }), 12, undefined]);
    assert.equal(gridIn(after(bare, changed(bare, { triangleFabricId: 'teal' }))).triangles.fabric, 'teal');
    const left = nineLaid(2, 2);
    assertNoChange(changed(left), left, 'a grid left as it is');
  });

  test('change blocks: mixed fabrics are kept when no fabric is chosen; a fabric chosen goes to every plain block and triangle', () => {
    let state = nineLaid(3, 3, 'alternate');
    const plain = ids(kindOf(state, 'plain'));
    state = after(state, Q.quiltEdits.assignFabric(state, [plain[0]], 'navy'));
    state = after(state, Q.quiltEdits.setFill(state, [plain[1]], { scale: 2 }));
    const was = gridIn(state), kept = gridIn(after(state, changed(state, { down: 4 })));
    assert.ok(kept.cells[1] === was.cells[1] && kept.cells[3] === was.cells[3], 'undefined keeps their own fabric and fill');
    assert.deepEqual([kept.cells[1].plain.fabricId, kept.cells[3].plain.fill, kept.plainFabric], ['navy', { scale: 2 }, 'cream']);
    const cream = changed(state, { plainFabricId: 'cream' }), all = gridIn(after(state, cream));
    assert.equal(cream.line, '2 plain blocks with their own fabric will take this one too.');
    assert.deepEqual([all.plainFabric, ...[1, 3, 5, 7].map((i) => all.cells[i].plain)], ['cream', ...plain.map((id) => ({ id }))]);
    assert.equal(changed(state, { plainFabricId: null }).line, '2 plain blocks with their own fabric will lose it.');
    const { state: onPoint } = onPointState(6, 3, 3), triangles = ids(kindOf(onPoint, 'triangle'));
    let mixed = after(onPoint, Q.quiltEdits.assignFabric(onPoint, [triangles[0]], 'navy'));
    mixed = after(mixed, Q.quiltEdits.setFill(mixed, [triangles[1]], { scale: 2 }));
    const keys = Object.keys(gridIn(mixed).triangles.own), wider = gridIn(after(mixed, changed(mixed, { across: 4 })));
    assert.ok(keys.every((key) => wider.triangles.own[key] === gridIn(mixed).triangles.own[key]), 'undefined keeps the triangles’ own');
    const given = changed(mixed, { triangleFabricId: 'cream' }), recoloured = gridIn(after(mixed, given)).triangles;
    assert.equal(given.line, '2 setting triangles with their own fabric will take this one too.');
    assert.deepEqual([recoloured.fabric, keys.every((key) => Object.keys(recoloured.own[key]).join() === 'id')], ['cream', true]);
  });

  test('change blocks: Unlink the whole grid makes everything it lays loose pieces of the centre, ids and order kept, and names what it takes', () => {
    const laid = sashed(nineLaid(3, 3, 'alternate'), 2, false), state = after(laid, B().unlink(laid, ids(cellPieces(laid, 0))));
    const change = B().unlinkGrid(state, gridIn(state).id, uid2), loose = after(state, change);
    assert.deepEqual([change.line, change.pieceIds], ['4 linked blocks, 4 plain blocks, the sashing and the pieces become plain pieces.', []]);
    assert.deepEqual([loose.layout.centre.grids, loose.order], [[], state.order]);
    assert.deepEqual(loose.pieces.map((p) => [p.id, p.x, p.y, p.rotation, p.origin.kind]), state.pieces.map((p) => [p.id, p.x, p.y, p.rotation, 'loose']));
    const { state: onPoint } = onPointState(6, 2, 2);
    assert.equal(B().unlinkGrid(onPoint, gridIn(onPoint).id, uid2).line, '5 linked blocks and the setting triangles become plain pieces.');
    const nine = fx.design(fx.nine()), pieced = after(nine, Q.borders.addSashing(nine, { cols: 3, rows: 3, width: 1, cornerstones: false, fabricId: null, cornerFabricId: null }, uid2));
    assert.equal(gridIn(pieced).arrangement, 'pieced');
    const piecedLine = B().unlinkGrid(pieced, gridIn(pieced).id, uid2).line;
    assert.equal(piecedLine, 'The sashing and the pieces become plain pieces.');
    assert.ok(!piecedLine.includes('linked blocks'));
    const none = B().unlinkGrid(state, 'grd_none', uid2);
    assert.deepEqual([none.unchanged, none.line, none.pieceIds, none.tree.layout === state.layout], [true, '', [], true], 'a grid the quilt lacks: nothing to do');
  });

  // A 10″ block of 100 one-inch squares laid across × down by hand as grid grd_sq, with sashing of that width (none at 0).
  function squaresGrid(across, down, sashingWidth) {
    const sq1 = fx.shape('square', { size: 1 }, 'sq1');
    const parts = fx.many(100, (i) => ({ id: 'p' + (i + 1), shapeId: 'sq1', x: 0.5 + (i % 10), y: 0.5 + Math.floor(i / 10), rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: 'navy' }));
    const cells = fx.many(across * down, (k) => ({ kind: 'linked', block: 'blk_100', copy: STRAIGHT_COPY, ids: Object.fromEntries(parts.map((part) => [part.id, `c${k}_${part.id}`])) }));
    const bare = { id: 'grd_sq', left: 0, top: 0, block: 'blk_100', arrangement: 'straight', across, down, cells, plainFabric: null, triangles: null, sashing: null };
    const node = sashingWidth ? { width: sashingWidth, fabric: null, cornerstones: false, cornerFabric: null, own: {} } : null;
    const keys = node ? Q.laying.sashing({ ...bare, sashing: node }, 10, 10).map((laid) => laid.key) : [];
    const grid = { ...bare, sashing: node && { ...node, own: Object.fromEntries(keys.map((key, i) => [key, { id: 's' + i }])) } };
    const side = (n) => n * 10 + (n - 1) * sashingWidth;
    const tree = { blocks: [{ id: 'blk_100', name: 'Squares', width: 10, height: 10, parts }],
      layout: { centre: { width: side(across), height: side(down), pieces: [], grids: [grid] }, borders: [] },
      order: [...cells.flatMap((cell) => Object.values(cell.ids)), ...keys.map((_, i) => 's' + i)] };
    return fx.fromTree(tree, { shapes: [sq1] });
  }

  test('change blocks: count the new patches before allocating ids, including the plain cells in Alternate', () => {
    const state = Q.blockLibrary.stateOf(fx.sampleBlocks().find((block) => block.slug === 'pinwheel'));
    let calls = 0;
    const allocate = (prefix) => prefix + '_new_' + ++calls;
    const grow = (layout) => B().changeBlocks(state, gridIn(state).id, answersOf(state, { across: 28, down: 28, layout }), allocate);
    assert.deepEqual(grow('straight'), refusedWith('That would add 6,264 pieces: use fewer blocks'));
    assert.equal(calls, 0);
    const alternate = grow('alternate');
    assert.ok(alternate.ok, alternate.message);
    // 392 plain blocks and 392 Pinwheels, one Pinwheel already on the quilt.
    assert.equal(calls, 392 + 391 * 8);
    assert.equal(alternate.added.length, calls);
    assert.deepEqual(alternate.tree.order, state.order.concat(alternate.added));
  });

  test('change blocks: more counts past the most a quilt holds are refused with the cap’s words; sashing the change adds counts', () => {
    const plain = squaresGrid(9, 9, 0), withStrips = squaresGrid(9, 9, 1);
    assert.deepEqual([plain.pieces.length, withStrips.pieces.length], [8100, 8180]);
    assert.equal(changed(plain, { across: 10, down: 10 }).ok, true, '10,000 pieces is the most, and allowed');
    const noIds = () => { throw new Error('A refused grid change should not allocate ids.'); };
    const grow = (counts) => B().changeBlocks(withStrips, gridIn(withStrips).id, answersOf(withStrips, counts), noIds);
    assert.deepEqual(grow({ across: 10, down: 10 }), refusedWith('That would make 10,099 pieces: the most a quilt can hold is 10,000'));
    assert.deepEqual(grow({ across: 15 }), refusedWith('That would add 5,454 pieces: use fewer blocks'));
  });

  test('change blocks: refusals use Change’s words, not Repeat’s', () => {
    const nine = fx.design(fx.ninePatch(6)), withSquare = withLooseSquare(nine, 'sq', 30, 30);
    const beside = after(withSquare, repeat2(withSquare, { across: 3, down: 3 }, NINE_IDS));
    const laid = nineLaid(3, 3), unlinked = after(laid, B().unlink(laid, ids(cellPieces(laid, 4))));
    const words = [changed(beside, { setting: 'onPoint' }), changed(laid, { across: null }), changed(laid, { down: 101 }),
      changed(unlinked, { setting: 'onPoint' }), changed(unlinked, { across: 1 })].map((change) => change.message);
    assert.ok(words.every((text) => typeof text === 'string' && !/select/i.test(text)), JSON.stringify(words));
    assert.ok(!words.includes('On point lays out the whole quilt: select every piece first'));
    assert.deepEqual(words.slice(1, 3), ['Type how many blocks across and down', 'Blocks across and down: whole numbers from 1 to 100']);
    const pieced = after(fx.design(fx.nine()), Q.borders.addSashing(fx.design(fx.nine()), { cols: 3, rows: 3, width: 1, cornerstones: false, fabricId: null, cornerFabricId: null }, uid2));
    assert.deepEqual(B().changeBlocks(pieced, gridIn(pieced).id, answersOf(nineLaid(3, 3)), uid2),
      refusedWith('A grid of drawn pieces has no linked blocks to change: to change its sashing, click Change sashing'));
  });

  test('change blocks: the line counts loose pieces over the grid that stay where they are, with Show', () => {
    const withSquare = withLooseSquare(fx.design(fx.nine()), 'beside', 30, 30);
    const laid = withLooseSquare(after(withSquare, repeat2(withSquare, { across: 2, down: 2 }, NINE_IDS)), 'over', 10.5, 1.5);
    const one = changed(laid, { across: 3 });
    assert.deepEqual([one.line, one.pieceIds], ['1 piece over the blocks stays where it is.', ['over']]);
    const both = changed(laid, { across: 4, down: 4 });
    assert.deepEqual([both.line, both.pieceIds], ['2 pieces over the blocks stay where they are.', ['beside', 'over']]);
    const clear = changed(nineLaid(2, 2), { across: 3 });
    assert.deepEqual([clear.line, clear.pieceIds], ['', []], 'no piece over the blocks: nothing to say or show');
    const after3 = after(laid, one);
    assert.ok(['beside', 'over'].every((id) => after3.layout.centre.pieces.some((p) => p.id === id)), 'they stay loose pieces of the centre');
  });

  test('change blocks: a piece in a retained hole is clear, but one in a new sashing strip is shown', () => {
    const laid = nineLaid(2, 2);
    const holed = after(laid, Q.quiltEdits.removePieces(laid, ids(cellPieces(laid, 1))));
    const clear = withLooseSquare(holed, 'inside-hole', 10.5, 1.5);
    assert.deepEqual(changed(clear, { across: 3 }).pieceIds, [], 'the empty cell has no interior to overlap');
    const withSashing = sashed(laid, 3, false);
    const underStrip = withLooseSquare(withSashing, 'at-strip', 22.5, 1.5);
    const change = changed(underStrip, { across: 3 });
    assert.deepEqual(change.pieceIds, ['at-strip']);
    const result = after(underStrip, change);
    const hit = Q.quiltChecks.run(result, Q.cutPlan.settings(result.quilt)).find((c) => c.kind === 'overlap');
    assert.ok(hit.pieceIds.includes('at-strip'));
    assert.ok(result.pieces.some((p) => p.origin.kind === 'strip' && hit.pieceIds.includes(p.id)));
  });

  test('change blocks: a fabric-only answer carries layout: false; one that lays pieces does not', () => {
    const alternate = nineLaid(3, 3, 'alternate');
    assert.deepEqual([changed(alternate, { plainFabricId: 'navy' }).layout, changed(alternate, { plainFabricId: 'navy', down: 4 }).layout], [false, undefined]);
    assertNoChange(changed(alternate, { plainFabricId: 'cream' }), alternate, 'the fabric it has already');
    const { state } = onPointState(6, 3, 3);
    assert.equal(changed(state, { triangleFabricId: 'navy' }).layout, false);
    const bare = after(state, Q.quiltEdits.removePieces(state, ids(kindOf(state, 'triangle'))));
    assert.equal(changed(bare, { triangleFabricId: 'navy' }).layout, undefined, 'laying the triangles again is a layout change');
  });

  // The milestone 2 review, I1: Resize leaves an on-point centre a hair off the size its blocks' diagonals lay, within
  // the slack that says the grid fills the centre. A fabric changes no size, so the centre must not snap to the grid's.
  const resizedOnPoint = (state) => after(state, Q.resizeDesign.resize(state, 30.05));

  test('change blocks: a fabric-only change keeps the centre as it stands, though Resize left it a hair off the blocks', () => {
    const state = resizedOnPoint(onPointState(6, 3, 3).state), { centre } = state.layout;
    const laid = Q.geo.round(3 * state.blocks[0].width * Math.SQRT2);
    assert.ok(laid !== centre.width && Math.abs(laid - centre.width) <= 0.01, `the blocks lay ${laid}″ in a ${centre.width}″ centre`);
    const change = changed(state, { triangleFabricId: 'navy' }), kept = change.tree.layout.centre;
    assert.deepEqual([change.ok, change.layout, gridIn({ layout: change.tree.layout }).triangles.fabric], [true, false, 'navy']);
    assert.deepEqual([kept.width, kept.height, kept.pieces === centre.pieces], [centre.width, centre.height, true], 'the centre stands as it was');
  });

  test('change blocks: while the layout is locked a fabric-only change applies, and Undo takes it back', async () => {
    try {
      Q.store.importProjectFile(JSON.stringify(fx.projectFile(fx.ninePatch(6))));
      const S = () => Q.store.state;
      assert.deepEqual(Q.quiltEdits.applyChange(repeat2(S(), { across: 3, down: 3, setting: 'onPoint', triangleFabricId: 'teal' })), { applied: true });
      assert.deepEqual(Q.quiltEdits.applyChange(Q.resizeDesign.resize(S(), 30.05)), { applied: true });
      const before = JSON.stringify(S().layout);
      Q.store.setLocked(true);
      const change = B().changeBlocks(S(), gridIn(S()).id, answersOf(S(), { triangleFabricId: 'navy' }), Q.store.uid);
      assert.deepEqual(Q.quiltEdits.applyChange(change), { applied: true });
      assert.equal(gridIn(S()).triangles.fabric, 'navy');
      assert.deepEqual(Q.store.undo(), { applied: true }, 'a fabric change undoes on a locked layout');
      assert.equal(JSON.stringify(S().layout), before);
    } finally {
      Q.store.setLocked(false);
      await Q.store.saveNow();
    }
  });

  // The review, I3: a grid is taken away when no cell holds a copy, a plain block or a loose piece, and it has no sashing
  // and no triangles (§7.4). Change blocks keeps a hole by place (D1), so counts can leave only holes.
  test('change blocks: counts that leave the grid laying nothing take it away with its definition, and the line says so', () => {
    const laid = nineLaid(2, 2), holed = after(laid, Q.quiltEdits.removePieces(laid, ids(cellPieces(laid, 0))));
    const change = changed(holed, { across: 1, down: 1 }), emptied = after(holed, change);
    assert.equal(change.ok, true, change.message);
    assert.equal(change.line, '3 blocks go. The grid goes.');
    assert.deepEqual([emptied.layout.centre.grids, emptied.blocks, emptied.order, emptied.pieces], [[], [], [], []]);
    const deleted = after(holed, Q.quiltEdits.removePieces(holed, ids(kindOf(holed, 'part'))));
    assert.deepEqual([deleted.layout.centre.grids, deleted.blocks], [[], []], 'deleting those blocks takes the grid away by the same rule');
    const kept = changed(holed, { across: 2, down: 1 });
    assert.deepEqual([kept.line, gridIn({ layout: kept.tree.layout }).cells.length], ['2 blocks go.', 2], 'a grid still laying a block stays');
  });

  test('change blocks: on point, leaving off the setting triangles of a grid with no block left takes the grid away', () => {
    const { state } = onPointState(6, 2, 2), bare = after(state, Q.quiltEdits.removePieces(state, ids(kindOf(state, 'part'))));
    assert.deepEqual([gridIn(bare).cells.every((cell) => !cell.copy), Boolean(gridIn(bare).triangles)], [true, true], 'the triangles keep the grid');
    const change = changed(bare, { triangleFabricId: Q.blocks.TRIANGLES_OFF });
    assert.deepEqual([change.ok, change.line, change.tree.layout.centre.grids, change.tree.blocks, change.tree.order], [true, 'The grid goes.', [], [], []]);
  });

  test("editCore: gridOrderAfter keeps replacement sashing strips at the grid's old topmost slot", () => {
    const grid = {
      cells: [{ copy: STRAIGHT_COPY, ids: { p1: 'b1' } }, { copy: STRAIGHT_COPY, ids: { p1: 'b2' } }],
      sashing: { own: { 'u:r0:c0': { id: 'v0' }, 'a:r0': { id: 'a:r0' } } },
    };
    const order = ['b1', 'b2', 'v0', 'L1', 'a:r0'];
    const added = ['a:r0:c0', 'a:r0:c1', 'k:r0:c0'];
    assert.deepEqual(
      Q.editCore.gridOrderAfter(order, grid, { added, gone: ['a:r0'] }),
      ['b1', 'b2', 'v0', 'L1', ...added],
      "replacement strips stay after L1 at a:r0's old topmost slot"
    );
    assert.deepEqual(
      B().gridOrderAfter(order, grid, { added, gone: ['a:r0'] }),
      ['b1', 'b2', 'v0', 'L1', ...added],
      'Q.blocks.gridOrderAfter delegates to Q.editCore.gridOrderAfter'
    );
    const sashingOnly = { cells: [{}, {}], sashing: { own: { 'a:r0': { id: 'a:r0' } } } };
    assert.deepEqual(
      Q.editCore.gridOrderAfter(['a:r0', 'L1'], sashingOnly, { added: ['a:r0:c0', 'a:r0:c1'], gone: ['a:r0'] }),
      ['a:r0:c0', 'a:r0:c1', 'L1'],
      'sashing-only grid keeps replacement strips before L1'
    );
    assert.equal(Q.editCore.gridOrderAfter(order, grid, { added: [], gone: [] }), order, 'no-op returns same array');
  });

  test('blockMath: blockTurnOf reads cell.copy.rotation lazily without scanning state.pieces', () => {
    const state = arrowLaid(2, 2, 'turned');
    let pieceReads = 0;
    const guarded = {
      blocks: state.blocks,
      layout: state.layout,
      get pieces() {
        pieceReads += 1;
        return state.pieces;
      },
    };
    const turnOf = Q.blockMath.blockTurnOf(guarded);
    assert.equal(pieceReads, 0, 'constructing blockTurnOf does not scan state.pieces');
    const p1 = partPiece(state, 1, 'p1');
    assert.equal(turnOf(p1), 90);
    assert.equal(turnOf(partPiece(state, 0, 'p1')), 0);
    assert.equal(turnOf(fx.design(fx.nine()).pieces[0]), 0, 'loose piece');
    assert.equal(turnOf({ ...p1, origin: { ...p1.origin, node: 'grd_missing' } }), 0, 'missing grid');
    assert.equal(turnOf({ ...p1, origin: { ...p1.origin, cell: 99 } }), 0, 'missing cell');
    assert.equal(pieceReads, 0, 'grid-backed lookup never scans state.pieces');
    const { state: onPoint } = onPointState(6, 3, 3);
    assert.equal(Q.blockMath.blockTurnOf(onPoint)(partPiece(onPoint, 5, 'p2')), 45, 'on point');
  });

  test('blockMath: placedBlocks, isIntact, definitionFrom and isInsideBlock are authoritative and delegated by Q.blocks', () => {
    assert.equal(Q.blockMath.isIntact({ id: 'd0', name: 'Empty', width: 3, height: 3, parts: [] }, []), false, '0-part definition is never intact');
    const state = twoNines2(), [def] = state.blocks;
    const stray = { ...state.pieces[0], id: 'stray', block: { id: def.id, placed: 'grd_1:0', part: 'p_missing' } };
    const withStray = { ...state, pieces: [...state.pieces, stray] };
    const group = Q.blockMath.placedBlocks(withStray).get(`${def.id}|grd_1:0`);
    assert.equal(group.pieces.length, 10, 'unknown-part piece is preserved so isIntact rejects it');
    assert.equal(Q.blockMath.isIntact(def, group.pieces), false);
    assert.equal(Q.blockMath.isInsideBlock(def, def.parts[0], state.shapes), true, 'accepts shapes array');
    assert.equal(Q.blockMath.isInsideBlock(def, { ...def.parts[0], shapeId: 'missing' }, state.shapes), true, 'missing shape stays inside');
    const built = Q.blockMath.definitionFrom(fx.nine(10, 10).pieces, { minX: 10, minY: 10, w: 9.00001, h: 9.00001 }, { id: 'blk', name: 'B' });
    assert.deepEqual([built.width, built.height], [9.00001, 9.00001], 'matches Q.blocks.definitionFrom box dimensions');
    assert.equal(B().placedBlocks, Q.blockMath.placedBlocks);
    assert.equal(B().isIntact, Q.blockMath.isIntact);
    assert.equal(B().definitionFrom, Q.blockMath.definitionFrom);
    assert.equal(B().isInsideBlock, Q.blockMath.isInsideBlock);
    assert.equal(B().blockTurnOf, Q.blockMath.blockTurnOf);
  });
})();
