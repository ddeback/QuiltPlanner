/* Q.v1Upgrade (js/v1-upgrade.js): a format 1 quilt as the stored tree of format 2 (the design's §12.1), its linked blocks
 * written by v0.7.0 as block grids (§12.3). Its input has been through v1's repairs, as the store's open runs them first;
 * the repair of linked blocks on open (Q.blocks.repairBlocks, isIntact) is tested here with it. Lengths are in inches. */
(function () {
  'use strict';

  const B = () => Q.blocks;
  const NO_REPAIRS = () => Q.store.NO_REPAIRS;
  const upgrade = (v1, repairs = { ...NO_REPAIRS() }) => Q.v1Upgrade.fromV1(v1, repairs);
  const withoutOrigin = ({ origin, ...piece }) => piece;
  const ids = (pieces) => pieces.map((p) => p.id);

  // A sample's quilt as a format 1 file shows it: Churn Dash, Sawtooth Star and Ohio Star are the 44″ files v0.7.1 wrote
  // (tests/run-page.py hands them to the page); the other five are the format 2 sample files written back out as format 1.
  function v1FileOf(slug) {
    const kept = (window.GATE_FIXTURES || {})[slug];
    if (kept) return structuredClone(kept.saved);
    const file = structuredClone(Q.sampleQuiltFiles.files[slug]);
    return {
      quilt: { ...file.quilt, ...Q.layout.quiltSize(file.layout) },
      shapes: file.shapes.map((s) => (s.type === 'custom' ? s : { ...s, points: Q.geo.buildShape(s.type, s.params) })),
      pieces: file.layout.centre.pieces,
    };
  }

  // A sample's file through v1's piece repairs, as the store opens it: its quilt, shapes and pieces.
  function repairedSample(slug) {
    const file = v1FileOf(slug), repairs = { ...NO_REPAIRS() };
    return { quilt: file.quilt, shapes: file.shapes, pieces: file.pieces.map((p) => Q.store.repairPiece(p, repairs)) };
  }

  test('v1 upgrade: a v1 file opens as a tree of loose pieces with the same view', () => {
    const slugs = Object.keys(Q.sampleQuiltFiles.files);
    assert.equal(slugs.length, 8, 'the eight samples');
    for (const slug of slugs) {
      const v1 = repairedSample(slug);
      const { shapes, tree } = upgrade(v1);
      const seen = Q.layout.view(tree, shapes);
      assert.equal(JSON.stringify(seen.pieces.map(withoutOrigin)), JSON.stringify(v1.pieces), `${slug}: the pieces, in order, with their fields`);
      assert.deepEqual([seen.width, seen.height], [v1.quilt.width, v1.quilt.height], `${slug}: the quilt's size`);
    }
  });

  test('v1 upgrade: shapes become typed when their points match, else custom', () => {
    const hst = fx.shape('hst', { size: 3 }, 'hst');
    const quoted = { ...fx.shape('square', { size: 3 }, 'quoted'), params: { size: '3' } };
    const edited = { ...fx.shape('square', { size: 3 }, 'edited'), points: [[0, 0], [3, 0], [0, 3]] };
    const unknown = { id: 'unknown', name: 'Blob', type: 'blob', params: { size: 2 }, points: [[0, 0], [2, 0], [2, 2]] };
    const drawn = fx.custom([[0, 0], [4, 0], [2, 3]], 'Drawn', 'drawn');
    const { shapes } = upgrade({ quilt: { width: 12, height: 12 }, shapes: [hst, quoted, edited, unknown, drawn], pieces: [] });
    assert.deepEqual(shapes, [
      hst,
      { ...quoted, params: { size: 3 } },
      { ...edited, type: 'custom', params: null },
      { ...unknown, type: 'custom', params: null },
      drawn,
    ]);
    assert.deepEqual(shapes[1].points, Q.geo.buildShape('square', { size: 3 }), 'a typed shape carries the points its sizes build');
  });

  // ---------------------------------------------------------------- matchingParams (moved from geometry.test.js)
  // Which v1 shapes stay typed: the sizes that build a shape's stored points, else null (§12.1).
  const geo = Q.geo, matchingParams = (shape) => Q.v1Upgrade.matchingParams(shape);
  const sizesAt = (type) => Object.fromEntries(geo.SHAPE_TYPES[type].params.map((size) => [size.key, size.def]));
  const built = (type, params) => ({ type, params, points: geo.buildShape(type, params) });
  const square = () => built('square', { size: 3 });
  const movedCorner = (by) => ({ ...square(), points: [[0, 0], [3, 0], [3 + by, 3 + by], [0, 3]] });

  test('v1 upgrade: matchingParams gives the sizes of a shape of every type built at its defaults', () => {
    for (const type of Object.keys(geo.SHAPE_TYPES)) {
      assert.deepEqual(matchingParams(built(type, sizesAt(type))), sizesAt(type), type);
    }
  });

  test('v1 upgrade: matchingParams gives the sizes of each shape in the default library', () => {
    const shapes = Q.store.defaultShapes();
    assert.ok(shapes.length > 0, 'the library holds shapes');
    for (const shape of shapes) assert.deepEqual(matchingParams(shape), shape.params, shape.name);
  });

  test('v1 upgrade: matchingParams gives the cleaned sizes, as buildShape reads them', () => {
    const shape = { type: 'square', params: { size: '3' }, points: geo.buildShape('square', { size: 3 }) };
    assert.deepEqual(matchingParams(shape), { size: 3 });
    const star = { type: 'star', params: { points: 1e9, outer: 3, inner: 1.3 }, points: geo.buildShape('star', { points: 100, outer: 3, inner: 1.3 }) };
    assert.deepEqual(matchingParams(star), { points: 100, outer: 3, inner: 1.3 });
  });

  test('v1 upgrade: matchingParams is null for an outline the sizes do not build', () => {
    // An angle the shape cannot hold is read as 60, which draws a different outline.
    const fifty = { type: 'angleDiamond', params: { side: 2, angle: 50 }, points: [[0.8452, 0], [1.6905, 1.8126], [0.8452, 3.6252], [0, 1.8126]] };
    assert.equal(matchingParams(fifty), null);
    const reversed = { ...square(), points: square().points.slice().reverse() };
    const fromAnotherCorner = { ...square(), points: [...square().points.slice(1), square().points[0]] };
    const extraCorner = { ...square(), points: [[0, 0], [3, 0], [3, 3], [1.5, 3], [0, 3]] };
    assert.deepEqual([reversed, fromAnotherCorner, extraCorner].map((shape) => matchingParams(shape)), [null, null, null], 'order, starting corner and count');
  });

  test('v1 upgrade: matchingParams allows a corner to lie 0.001″ away by distance, not by each axis', () => {
    assert.equal(matchingParams(movedCorner(0.0009)), null, '0.0009 on both axes is 0.0013 away');
    assert.deepEqual(matchingParams(movedCorner(0.0005)), { size: 3 }, '0.0005 on both axes is 0.0007 away');
  });

  test('v1 upgrade: matchingParams is null, and never throws, for a shape that is not a built-in shape', () => {
    const points = square().points;
    const sparse = [[0, 0], [3, 0], [3, 3], [0, 3]];
    delete sparse[1];
    const nulls = [
      { type: 'constructor', params: {}, points: [] },
      { type: 'toString', params: {}, points },
      { type: 'custom', params: null, points },
      { type: 'square', params: null, points },
      { type: 'square', params: 3, points },
      { type: 'square', params: '3', points },
      { type: 'square', params: [3], points },
      { type: 'square', params: { size: 3 }, points: 'x' },
      { type: 'square', params: { size: 3 }, points: null },
      { type: 'square', params: { size: 3 }, points: { length: 4 } },
      { type: 'square', params: { size: 3 }, points: [[0, 0], [3, 0], [3, 3], null] },
      { type: 'square', params: { size: 3 }, points: [[0, 0], [3, 0], [3, 3], [0]] },
      { type: 'square', params: { size: 3 }, points: [[0, 0], [3, 0], [3, 3], [0, 3, 0]] },
      { type: 'square', params: { size: 3 }, points: [[0, 0], [3, 0], [3, 3], ['0', '3']] },
      { type: 'square', params: { size: 3 }, points: [[0, 0], [3, 0], [3, 3], [0, NaN]] },
      { type: 'square', params: { size: 3 }, points: sparse },
      { type: 'square', params: { size: 3 } },
      null,
      undefined,
    ];
    assert.deepEqual(nulls.map((shape) => matchingParams(shape)), nulls.map(() => null));
  });

  test('v1 upgrade: the quilt keeps its fields, its width and height become the centre\'s size, and its blocks leave it', () => {
    const quilt = { width: 40, height: 50, background: '#ffffff', seamAllowance: 0.5, onHand: { f1: { amount: 1, unit: 'yard' } },
      blocks: [{ id: 'blk_1', name: 'Block', width: 3, height: 3, parts: [] }] };
    const upgraded = upgrade({ quilt, shapes: [], pieces: [] });
    assert.deepEqual(upgraded.quilt, { background: '#ffffff', seamAllowance: 0.5, onHand: { f1: { amount: 1, unit: 'yard' } } });
    assert.deepEqual(upgraded.tree, { blocks: [], layout: { centre: { width: 40, height: 50, pieces: [], grids: [] }, borders: [] }, order: [] });
  });

  // A piece linked to a definition the quilt does not hold is in no placed block: v1's repairs unlink it, and the upgrade
  // given one anyway keeps it loose without its link.
  test('v1 upgrade: every piece is a loose piece of the centre in the v1 order, as given, its block link dropped', () => {
    const sq = fx.shape('square', { size: 3 }, 'sq');
    // A piece as an old file can hold it: no flips, no print placement.
    const bare = { id: 'bare', shapeId: 'sq', x: 4, y: 4, rotation: 0, scale: 1, fabricId: null };
    const linked = fx.piece(sq, { id: 'linked', x: 1.5, y: 1.5, fill: { zoom: 2 }, block: { id: 'blk_1', placed: 'b1', part: 'p1' } });
    const last = fx.piece(sq, { id: 'last', x: 7.5, y: 1.5, fabricId: 'f1', fill: {} });
    const { tree } = upgrade({ quilt: { width: 12, height: 12 }, shapes: [sq], pieces: [last, bare, linked] });
    const { block, ...unlinked } = linked;
    assert.deepEqual(tree.layout.centre.pieces, [last, bare, unlinked]);
    assert.deepEqual(tree.order, ['last', 'bare', 'linked']);
    assert.equal('flipX' in tree.layout.centre.pieces[1] || 'fill' in tree.layout.centre.pieces[1], false, 'no field is filled in');
  });

  test('v1 upgrade: an upgrade alone is no repair, and leaves what it is given as it was', () => {
    const sq = fx.shape('square', { size: 3 }, 'sq');
    const v1 = { quilt: { width: 12, height: 12, blocks: [] }, shapes: [sq, { ...sq, id: 'edited', points: [[0, 0], [3, 0], [0, 3]] }],
      pieces: [fx.piece(sq, { id: 'p1', block: { id: 'blk_1', placed: 'b1', part: 'p1' } })] };
    const given = JSON.stringify(v1), repairs = { ...NO_REPAIRS() };
    upgrade(v1, repairs);
    assert.deepEqual(repairs, NO_REPAIRS(), 'nothing counted');
    assert.equal(JSON.stringify(v1), given, 'the v1 quilt is unchanged');
  });

  // ---------------------------------------------------------------- the repair of linked blocks on open (moved from blocks.test.js)
  // The 9 × 9 definition blk_9p made from NINE's pieces, its box measured from (0, 0).
  const nineDefinition = (state) => B().definitionFrom(state.pieces, Q.borders.piecesBox(state), { id: 'blk_9p', name: 'Nine Patch' });

  // pieces linked as placed block `placed` of definition, part by part in their order.
  const linkedAs = (pieces, definition, placed) =>
    pieces.map((p, i) => ({ ...p, block: { id: definition.id, placed, part: definition.parts[i].id } }));

  // NINE linked as one placed block b1, the definition in the quilt: { state, definition }.
  function linkedNine() {
    const nine = fx.nine();
    const definition = nineDefinition(nine);
    const state = { ...nine, quilt: { ...nine.quilt, blocks: [definition] }, pieces: linkedAs(nine.pieces, definition, 'b1') };
    return { state, definition };
  }

  // A format 1 quilt's placed blocks: Q.blocks.placedBlocks reads the definitions from a holder's blocks, and format 1
  // keeps them in its quilt.
  const placedBlocksOf = (opened) => B().placedBlocks({ blocks: opened.quilt.blocks || [], pieces: opened.pieces });
  const isEveryBlockIntact = (opened) => [...placedBlocksOf(opened).values()].every((b) => B().isIntact(b.definition, b.pieces));

  // fn's result and the milliseconds it took.
  function timeOf(fn) {
    const start = performance.now();
    const result = fn();
    return { result, ms: performance.now() - start };
  }

  // A group turn, as the app's Rotate makes one: NINE, loose, turned about the middle of its box.
  test('blocks: a placed block is intact after a group turn of 45°', () => {
    const nine = fx.v2(fx.nine()), definition = nineDefinition(fx.nine());
    const turned = linkedAs(fx.applied(nine, Q.quiltEdits.rotate(nine, ids(nine.pieces), 45)).pieces.map(withoutOrigin), definition, 'b1');
    assert.ok(turned.every((p) => p.rotation === 45));
    assert.equal(B().isIntact(definition, turned), true);
  });

  test('blocks: a placed block with one piece moved 1″ is not intact', () => {
    const { state, definition } = linkedNine();
    assert.equal(B().isIntact(definition, state.pieces), true);
    const moved = state.pieces.map((p, i) => (i === 4 ? { ...p, x: p.x + 1 } : p));
    assert.equal(B().isIntact(definition, moved), false);
  });

  test('blocks: a placed block given a new scale is not intact', () => {
    const { state, definition } = linkedNine();
    const sized = state.pieces.map((p, i) => (i === 4 ? { ...p, scale: 1.5 } : p));
    assert.equal(B().isIntact(definition, sized), false);
  });

  test('blocks: a placed block missing a part, or with a part twice, is not intact', () => {
    const { state, definition } = linkedNine();
    assert.equal(B().isIntact(definition, state.pieces.slice(0, 8)), false, 'p9 missing');
    const twice = state.pieces.map((p, i) => (i === 8 ? { ...state.pieces[7], id: 'again' } : p));
    assert.equal(B().isIntact(definition, twice), false, 'p8 twice, p9 missing');
    assert.equal(B().isIntact(definition, [...state.pieces, { ...state.pieces[4], id: 'extra' }]), false, 'p5 twice');
  });

  test('blocks: a piece on another shape than its part is not intact', () => {
    const { state, definition } = linkedNine();
    const reshaped = state.pieces.map((p, i) => (i === 4 ? { ...p, shapeId: 'other' } : p));
    assert.equal(B().isIntact(definition, reshaped), false);
  });

  test('blocks: a turn just either side of 0° is intact', () => {
    const { state, definition } = linkedNine();
    const turned = state.pieces.map((p, i) => ({ ...p, rotation: i === 0 ? 0.001 : 359.999 }));
    assert.equal(B().isIntact(definition, turned), true);
  });

  test('blocks: a definition with no parts holds no intact block', () => {
    assert.equal(B().isIntact({ id: 'blk_empty', name: 'Empty', width: 3, height: 3, parts: [] }, []), false);
  });

  // A quilt's quilt, pieces and shapes as repairBlocks opens them: what it gives back, with count the pieces it unlinked
  // and linked the pieces still linked.
  function repairedOf({ quilt, pieces, shapes }) {
    const repairs = { blockPiecesUnlinked: 0 };
    const repaired = B().repairBlocks(quilt, pieces, shapes, repairs);
    return { ...repaired, count: repairs.blockPiecesUnlinked, linked: repaired.pieces.filter((p) => 'block' in p).length };
  }
  // File A of the format probe (fx.linkedFile), changed in place by edit(data), as repairBlocks opens it; data is the
  // file as it was given.
  function repairedFile(edit) {
    const data = JSON.parse(fx.linkedFile(edit));
    return { data, ...repairedOf(data) };
  }
  const pieceOf = (holder, id) => holder.pieces.find((p) => p.id === id);
  const plainIds = (pieces) => pieces.filter((p) => !('block' in p)).map((p) => p.id);
  // The ids of placed block b<b>'s pieces in file A, p1 to p9.
  const fileBlockIds = (b) => fx.many(9, (i) => `pc_${b}_p${i + 1}`);
  const sorted = (list) => list.slice().sort();

  test('repair blocks: an intact file keeps every link and counts nothing', () => {
    const opened = repairedFile();
    assert.deepEqual([opened.count, opened.linked], [0, 108]);
    assert.equal(opened.quilt, opened.data.quilt, 'the quilt is given back as it was');
    assert.equal(opened.pieces, opened.data.pieces, 'the pieces are given back as they were');
    assert.equal(placedBlocksOf(opened).size, 12);
    assert.ok(isEveryBlockIntact(opened));
  });

  test("repair blocks: an older version's duplicate is unlinked alone", () => {
    const opened = repairedFile((data) => {
      data.pieces.push({ ...pieceOf(data, 'pc_1_p5'), id: 'pc_ya2f0ifxqob', x: 7.5, y: 4.5 });
      pieceOf(data, 'pc_2_p1').fabricId = 'fab_cream';
    });
    assert.deepEqual([opened.count, opened.linked, plainIds(opened.pieces)], [1, 108, ['pc_ya2f0ifxqob']]);
    assert.deepEqual(pieceOf(opened, 'pc_2_p1').block, { id: 'blk_9p', placed: 'b2', part: 'p1' }, 'the recoloured square keeps its link');
    assert.equal(pieceOf(opened, 'pc_1_p5'), pieceOf(opened.data, 'pc_1_p5'), 'a piece the repair leaves alone is the same object');
    assert.equal(opened.quilt, opened.data.quilt, 'the definition is still placed, so the quilt is as it was');
    assert.ok(isEveryBlockIntact(opened));
  });

  test('repair blocks: a piece moved in an older version unlinks its block', () => {
    const opened = repairedFile((data) => { pieceOf(data, 'pc_3_p1').x += 1; });
    assert.deepEqual([opened.count, opened.linked, plainIds(opened.pieces)], [9, 99, fileBlockIds(3)]);
    assert.ok(isEveryBlockIntact(opened));
  });

  test('repair blocks: a piece deleted in an older version unlinks its block', () => {
    const opened = repairedFile((data) => { data.pieces = data.pieces.filter((p) => p.id !== 'pc_4_p9'); });
    assert.deepEqual([opened.count, opened.linked, plainIds(opened.pieces)], [8, 99, fileBlockIds(4).slice(0, 8)]);
  });

  test('repair blocks: a whole block pasted in an older version becomes a new placed block', () => {
    const opened = repairedFile((data) => {
      data.quilt.width = 54;
      const b1 = data.pieces.filter((p) => p.block.placed === 'b1');
      data.pieces.push(...b1.map((p) => ({ ...p, id: p.id + '_pasted', x: p.x + 27 })));
    });
    assert.deepEqual([opened.count, opened.linked], [0, 117]);
    assert.deepEqual(opened.pieces.slice(0, 9).map((p) => p.block.placed), fx.many(9, () => 'b1'), 'the first set drawn keeps b1');
    assert.deepEqual(opened.pieces.slice(108).map((p) => p.block), fx.many(9, (i) => ({ id: 'blk_9p', placed: 'b13', part: 'p' + (i + 1) })));
    assert.equal(placedBlocksOf(opened).size, 13);
    assert.ok(isEveryBlockIntact(opened));
  });

  test('repair blocks: a link to a missing block or part is removed', () => {
    const opened = repairedFile((data) => {
      pieceOf(data, 'pc_2_p1').block.id = 'blk_x';
      pieceOf(data, 'pc_3_p1').block.part = 'p10';
    });
    assert.deepEqual([opened.count, opened.linked], [18, 90], 'the two links, then the 16 other pieces of b2 and b3');
    assert.deepEqual(plainIds(opened.pieces), [...fileBlockIds(2), ...fileBlockIds(3)]);
  });

  test('repair blocks: the placement most parts agree on wins, not the most pieces', () => {
    const strays = fx.many(10, (i) => 'pc_stray' + i);
    const opened = repairedFile((data) => {
      const p5 = pieceOf(data, 'pc_1_p5');
      data.pieces.unshift(...strays.map((id) => ({ ...p5, id, x: 20.5, y: 20.5 })));
    });
    assert.deepEqual([opened.count, opened.linked, plainIds(opened.pieces)], [10, 108, strays]);
    assert.deepEqual(fileBlockIds(1).map((id) => pieceOf(opened, id).block.placed), fx.many(9, () => 'b1'), 'b1 keeps its 9 links');
  });

  test('repair blocks: a piece resized in an older version unlinks its block', () => {
    const opened = repairedFile((data) => { pieceOf(data, 'pc_1_p5').scale = 1.5; });
    assert.deepEqual([opened.count, opened.linked, plainIds(opened.pieces)], [9, 99, fileBlockIds(1)]);
    assert.ok(isEveryBlockIntact(opened));
  });

  test('repair blocks: a set that drifts past the tolerance from p1 is unlinked', () => {
    const opened = repairedFile((data) => {
      const [p1, p2, p3, ...rest] = data.pieces.slice(0, 9);
      for (const p of [p2, ...rest]) p.x += 0.008;
      p3.x += 0.016;
      data.pieces = [p2, p1, p3, ...rest, ...data.pieces.slice(9)];
    });
    assert.deepEqual([opened.count, opened.linked, sorted(plainIds(opened.pieces))], [9, 99, sorted(fileBlockIds(1))]);
    assert.ok(isEveryBlockIntact(opened));
  });

  test('repair blocks: a turn either side of 0° keeps the block', () => {
    const opened = repairedFile((data) => data.pieces.slice(0, 9).forEach((p, i) => { p.rotation = i === 0 ? 359.994 : 0.002; }));
    assert.deepEqual([opened.count, opened.linked], [0, 108]);
    assert.ok(isEveryBlockIntact(opened));
  });

  // A quilt of 20,000 pieces linked to placed block b1 of a definition of one 3″ square (sq3) at (1.5, 1.5), each piece
  // where placeOf(i) gives: { quilt, pieces, shapes }.
  function squaresOnOnePlacedId(placeOf) {
    const sq3 = fx.shape('square', { size: 3 }, 'sq3');
    const definition = { id: 'blk_sq', name: 'Square', width: 3, height: 3, parts: [{ id: 'p1', shapeId: 'sq3', x: 1.5, y: 1.5, rotation: 0, flipX: 1, flipY: 1, scale: 1 }] };
    const pieces = fx.many(20000, (i) => fx.piece(sq3, { id: 'sq' + i, ...placeOf(i), block: { id: 'blk_sq', placed: 'b1', part: 'p1' } }));
    return { quilt: { width: 300, height: 600, blocks: [definition] }, pieces, shapes: [sq3] };
  }

  test.timed('repair blocks: many pieces on one placed id are sorted out in linear time', () => {
    const timedRepair = (quilt) => {
      const repairs = { blockPiecesUnlinked: 0 };
      const { result, ms } = timeOf(() => B().repairBlocks(quilt.quilt, quilt.pieces, quilt.shapes, repairs));
      return { ...result, count: repairs.blockPiecesUnlinked, ms };
    };
    const apart = timedRepair(squaresOnOnePlacedId((i) => ({ x: 1.5 + 3 * (i % 100), y: 1.5 + 3 * Math.floor(i / 100) })));
    assert.equal(apart.count, 0, 'each at its own place');
    assert.deepEqual(apart.pieces.map((p) => p.block.placed), fx.many(20000, (i) => 'b' + (i + 1)), '20,000 placed blocks, b1 to b20000');
    const stacked = timedRepair(squaresOnOnePlacedId(() => ({ x: 1.5, y: 1.5 })));
    assert.deepEqual([stacked.count, stacked.pieces.filter((p) => 'block' in p).map((p) => p.id)], [19999, ['sq0']], 'all at one place');
    assert.ok(apart.ms < 1000, `each at its own place: ${apart.ms.toFixed(1)} ms`);
    assert.ok(stacked.ms < 1000, `all at one place: ${stacked.ms.toFixed(1)} ms`);
  });

  test('repair blocks: a bad definition is dropped and its pieces unlinked', () => {
    // Each changes file A's one definition, d, in place; some change the pieces' links to match it.
    const BAD = {
      'width −1': (d) => { d.width = -1; },
      'width 1001': (d) => { d.width = 1001; },
      'height 0': (d) => { d.height = 0; },
      'width "9"': (d) => { d.width = '9'; },
      'parts: []': (d) => { d.parts = []; },
      'parts not a list': (d) => { d.parts = { p1: d.parts[0] }; },
      '5,001 parts': (d) => { d.parts = fx.many(5001, (i) => ({ ...d.parts[i % 9], id: 'p' + (i + 1) })); },
      'a part on shape shp_gone': (d) => { d.parts[4].shapeId = 'shp_gone'; },
      'a part with flipX 0': (d) => { d.parts[0].flipX = 0; },
      'a part with no flipY': (d) => { delete d.parts[0].flipY; },
      'a part at x 100,001': (d) => { d.parts[0].x = 100001; },
      'a part with rotation "0"': (d) => { d.parts[0].rotation = '0'; },
      'a part of scale 0': (d) => { d.parts[0].scale = 0; },
      'a part of scale 1,001': (d) => { d.parts[0].scale = 1001; },
      'a part that is null': (d) => { d.parts[8] = null; },
      'a part id used twice': (d) => { d.parts[8].id = 'p1'; },
      'a part id that is no Identifier': (d) => { d.parts[0].id = 'p 1'; },
      'name of 61 characters': (d) => { d.name = 'x'.repeat(61); },
      "name '   '": (d) => { d.name = '   '; },
      "name ''": (d) => { d.name = ''; },
      'name 7': (d) => { d.name = 7; },
      'id that is no Identifier': (d) => { d.id = 'blk 9p'; },
      'id __proto__': (d, data) => { d.id = '__proto__'; data.pieces.forEach((p) => { p.block.id = '__proto__'; }); },
      'id constructor': (d, data) => { d.id = 'constructor'; data.pieces.forEach((p) => { p.block.id = 'constructor'; }); },
      'a part whose id is constructor': (d, data) => {
        d.parts[0].id = 'constructor';
        data.pieces.filter((p) => p.block.part === 'p1').forEach((p) => { p.block.part = 'constructor'; });
      },
    };
    for (const [what, spoil] of Object.entries(BAD)) {
      const opened = repairedFile((data) => spoil(data.quilt.blocks[0], data));
      assert.deepEqual([opened.count, opened.linked, 'blocks' in opened.quilt], [108, 0, false], what);
    }
    const twice = repairedFile((data) => data.quilt.blocks.push({ ...data.quilt.blocks[0], name: 'Second' }));
    assert.deepEqual([twice.count, twice.linked, twice.quilt.blocks.map((d) => d.name)], [0, 108, ['Nine Patch']], 'a repeated id keeps the first');
    const firstDropped = repairedFile((data) => data.quilt.blocks.unshift({ ...data.quilt.blocks[0], name: 7 }));
    assert.deepEqual([firstDropped.count, firstDropped.linked, firstDropped.quilt.blocks.map((d) => d.name)], [0, 108, ['Nine Patch']],
      'an id is taken only by a definition that is kept');
    for (const name of ['   ' + 'x'.repeat(57), '🧵'.repeat(60)]) {
      const kept = repairedFile((data) => { data.quilt.blocks[0].name = name; });
      assert.deepEqual([kept.count, kept.quilt.blocks[0].name], [0, name], 'a name of 60 characters is kept as it is: ' + name);
    }
  });

  test('repair blocks: block fields of the wrong form are removed', () => {
    const WRONG = {
      "'b1'": 'b1',
      null: null,
      'an extra field': { id: 'blk_9p', placed: 'b1', part: 'p1', extra: 1 },
      'no part': { id: 'blk_9p', placed: 'b1' },
      "placed 'b 1'": { id: 'blk_9p', placed: 'b 1', part: 'p1' },
      "placed '__proto__'": { id: 'blk_9p', placed: '__proto__', part: 'p1' },
      'placed 1': { id: 'blk_9p', placed: 1, part: 'p1' },
    };
    for (const [what, block] of Object.entries(WRONG)) {
      const opened = repairedFile((data) => { pieceOf(data, 'pc_1_p1').block = block; });
      assert.deepEqual([opened.count, opened.linked, plainIds(opened.pieces)], [9, 99, fileBlockIds(1)], what);
    }
    const noKey = repairedFile((data) => { delete pieceOf(data, 'pc_1_p1').block; });
    assert.deepEqual([noKey.count, noKey.linked], [8, 99], 'a piece with no block key is plain: only b1\'s other 8 are counted');
    const otherShape = repairedFile((data) => {
      data.shapes.push({ ...data.shapes[0], id: 'shp_other' });
      pieceOf(data, 'pc_1_p1').shapeId = 'shp_other';
    });
    assert.deepEqual([otherShape.count, otherShape.linked], [9, 99], "a piece on another shape than its part's");
  });

  test('repair blocks: a blocks list holding something other than definitions', () => {
    for (const blocks of [[null], [7], ['blk_9p'], [[]], 'blk_9p', {}, null]) {
      const opened = repairedFile((data) => { data.quilt.blocks = blocks; });
      assert.deepEqual([opened.count, opened.linked, 'blocks' in opened.quilt], [108, 0, false], JSON.stringify(blocks));
    }
  });

  test('repair blocks: a definition no piece links to is removed with no repair counted', () => {
    const opened = repairedFile((data) => data.quilt.blocks.push({ ...data.quilt.blocks[0], id: 'blk_spare' }));
    assert.deepEqual([opened.count, opened.linked, opened.quilt.blocks.map((d) => d.id)], [0, 108, ['blk_9p']]);
    assert.equal(opened.pieces, opened.data.pieces, 'the pieces are given back as they were');
  });

  test('repair blocks: a definition no piece links to is removed with no repair counted, and a list left empty removes the key', () => {
    const unlinked = repairedFile((data) => data.pieces.forEach((p) => { delete p.block; }));
    assert.deepEqual([unlinked.count, 'blocks' in unlinked.quilt], [0, false]);
    assert.equal(unlinked.pieces, unlinked.data.pieces, 'the pieces are given back as they were');
    const empty = repairedFile((data) => { data.quilt.blocks = []; data.pieces.forEach((p) => { delete p.block; }); });
    assert.deepEqual([empty.count, 'blocks' in empty.quilt], [0, false], 'blocks: []');
    const plain = JSON.parse(fx.plainFile());
    const untouched = repairedOf(plain);
    assert.deepEqual([untouched.quilt, untouched.pieces, untouched.count], [plain.quilt, plain.pieces, 0], 'a quilt with no blocks is given back as it was');
    assert.ok(untouched.quilt === plain.quilt && untouched.pieces === plain.pieces, 'the same objects');
  });

  test('repair blocks: definitions after the 500th are dropped', () => {
    const sq3 = fx.shape('square', { size: 3 }, 'sq3');
    const part = { id: 'p1', shapeId: 'sq3', x: 1.5, y: 1.5, rotation: 0, flipX: 1, flipY: 1, scale: 1 };
    const blocks = fx.many(501, (i) => ({ id: 'blk_' + i, name: 'Block ' + (i + 1), width: 3, height: 3, parts: [part] }));
    const pieces = fx.many(501, (i) => fx.piece(sq3, { id: 'sq' + i, x: 1.5 + 3 * (i % 25), y: 1.5 + 3 * Math.floor(i / 25), block: { id: 'blk_' + i, placed: 'b1', part: 'p1' } }));
    const opened = repairedOf({ quilt: { width: 75, height: 63, blocks }, pieces, shapes: [sq3] });
    assert.deepEqual([opened.quilt.blocks.length, opened.quilt.blocks[499].id, opened.count, plainIds(opened.pieces)], [500, 'blk_499', 1, ['sq500']]);
  });

  // Fix round 1. Any Identifier is a placed id on open, b and 63 digits among them: numbers past 2⁵³ are not exact.
  const IDENTIFIER = /^[A-Za-z0-9_-]{1,64}$/;
  const HUGE_PLACED_IDS = ['b9007199254740993', 'b1000000000000000000000'];

  test('repair blocks: pastes on a placed id numbered past 2⁵³ each get an id of their own', () => {
    // File A with b1 renamed b1Id and pasted whole `pastes` times to its right, as an older version leaves it.
    const pastedOn = (b1Id, pastes) => repairedFile((data) => {
      data.quilt.width = 27 * (pastes + 1);
      const b1 = data.pieces.filter((p) => p.block.placed === 'b1');
      b1.forEach((p) => { p.block.placed = b1Id; });
      for (let k = 1; k <= pastes; k++) data.pieces.push(...b1.map((p) => ({ ...p, id: p.id + '_pasted' + k, x: p.x + 27 * k })));
    });
    for (const [b1Id, pastes] of [[HUGE_PLACED_IDS[0], 2], [HUGE_PLACED_IDS[1], 1]]) {
      const opened = pastedOn(b1Id, pastes), placedIds = [...placedBlocksOf(opened).values()].map((b) => b.placedId);
      assert.deepEqual([opened.count, placedIds.length], [0, 12 + pastes], `${b1Id}: each paste a placed block of its own`);
      assert.ok(placedIds.every((id) => IDENTIFIER.test(id)), `${b1Id}: every placed id an Identifier: ${placedIds}`);
      assert.ok(isEveryBlockIntact(opened), `${b1Id}: every placed block intact`);
      const again = repairedOf(JSON.parse(JSON.stringify({ quilt: opened.quilt, pieces: opened.pieces, shapes: opened.data.shapes })));
      assert.equal(again.count, 0, `${b1Id}: a second open counts nothing`);
    }
  });

  // ---------------------------------------------------------------- linked blocks written by v0.7.0 (§12.3)
  // A v1 file's data through v1's repairs as the store's open runs them on a file (the library top-up aside, which a
  // file never gets): each piece, the library, then the linked blocks. The fixtures hold no quilt field to repair.
  // { v1: { quilt, shapes, pieces }, repairs, fabrics }.
  function repairedV1(data) {
    const repairs = { ...NO_REPAIRS() };
    const stored = data.pieces.map((p) => Q.store.repairPiece(p, repairs));
    const library = Q.store.repairLibrary(stored, data.shapes, data.fabrics, repairs);
    const { quilt, pieces } = B().repairBlocks(data.quilt, stored, library.shapes, repairs);
    return { v1: { quilt, shapes: library.shapes, pieces }, repairs, fabrics: library.fabrics.map(Q.store.repairFabric) };
  }

  // A gate fixture's file as v0.7.0 saved it (tests/run-page.py hands them to the page), new objects each call.
  const savedFixture = (name) => structuredClone(window.GATE_FIXTURES[name].saved);

  // A gate fixture opened as the store opens a v1 file: { data, v1, given, repairs, fabrics, quilt, shapes, tree, grids,
  // loose }, given the v1 quilt as text before the upgrade.
  function openedFixture(name) {
    const data = savedFixture(name), { v1, repairs, fabrics } = repairedV1(data), given = JSON.stringify(v1);
    const upgraded = upgrade(v1, repairs);
    const { grids, pieces: loose } = upgraded.tree.layout.centre;
    return { data, v1, given, repairs, fabrics, ...upgraded, grids, loose };
  }

  const placedNames = (count) => fx.many(count, (i) => 'b' + (i + 1));
  const piecesOfPlaced = (pieces, placed) => pieces.filter((p) => p.block && p.block.placed === placed);
  // The cell a copy of placed block `placed` makes: its turn, no mirror, and its pieces' ids by part.
  const copyOf = (pieces, placed, rotation = 0) =>
    ({ copy: { rotation, flipX: 1, flipY: 1 }, ids: Object.fromEntries(piecesOfPlaced(pieces, placed).map((p) => [p.block.part, p.id])) });
  // Placed block `placed`'s pieces as ordinary pieces: their own fields, no link.
  const freedPieces = (pieces, placed) => piecesOfPlaced(pieces, placed).map(({ block, ...piece }) => piece);
  const looseOf = (pieces) => pieces.filter((p) => !p.block);
  const frameOf = ({ left, top, across, down, arrangement }) => ({ left, top, across, down, arrangement });
  // The id of the loose piece lying where each laid piece is laid, centre within 1e-4.
  const idsLaidAt = (laid, pieces) => laid.map(({ pose }) => {
    const found = pieces.find((p) => Math.abs(p.x - pose.x) <= 1e-4 && Math.abs(p.y - pose.y) <= 1e-4);
    return found && found.id;
  });

  test("v1 upgrade: straight becomes one straight grid of copies, its parts in the first block's fabrics", () => {
    const opened = openedFixture('straight'), [grid] = opened.grids;
    assert.equal(opened.grids.length, 1);
    assert.deepEqual(frameOf(grid), { left: 0, top: 0, across: 3, down: 3, arrangement: 'straight' });
    assert.deepEqual([grid.block, grid.plainFabric, grid.triangles, grid.sashing], [opened.tree.blocks[0].id, null, null, null]);
    assert.deepEqual(grid.cells, placedNames(9).map((placed) => copyOf(opened.data.pieces, placed)));
    assert.deepEqual(opened.tree.blocks[0].parts.map((part) => [part.id, part.fabricId, 'fill' in part]),
      [['p1', 'navy', false], ['p2', 'cream', false], ['p3', 'cream', false], ['p4', 'cream', false]]);
    assert.deepEqual([opened.loose, opened.tree.order, opened.repairs], [[], ids(opened.data.pieces), NO_REPAIRS()]);
  });

  test("v1 upgrade: turned becomes one grid in Turned's pattern", () => {
    const opened = openedFixture('turned'), [grid] = opened.grids, turns = [0, 90, 0, 270, 180, 270, 0, 90, 0];
    assert.equal(opened.grids.length, 1);
    assert.deepEqual(frameOf(grid), { left: 0, top: 0, across: 3, down: 3, arrangement: 'turned' });
    assert.deepEqual(grid.cells, placedNames(9).map((placed, i) => copyOf(opened.data.pieces, placed, turns[i])));
    assert.deepEqual([opened.loose, opened.repairs], [[], NO_REPAIRS()]);
  });

  test('v1 upgrade: on point becomes one on-point grid that holds every setting triangle', () => {
    const opened = openedFixture('onpoint'), [grid] = opened.grids;
    assert.equal(opened.grids.length, 1);
    assert.deepEqual(frameOf(grid), { left: 0, top: 0, across: 3, down: 2, arrangement: 'onPoint' });
    assert.deepEqual(grid.cells, placedNames(8).map((placed) => copyOf(opened.data.pieces, placed, 45)));
    assert.ok(grid.triangles, 'the setting triangles are adopted');
    const laid = Q.laying.triangles(grid, 6 * Math.SQRT2), triangleIds = idsLaidAt(laid, looseOf(opened.data.pieces));
    assert.equal(laid.length, 10);
    assert.deepEqual(grid.triangles, { fabric: 'navy', own: Object.fromEntries(laid.map(({ key }, i) => [key, { id: triangleIds[i] }])) },
      'each keeps its id in its slot, and their one fabric is the field\'s');
    assert.deepEqual([opened.loose, opened.repairs], [[], NO_REPAIRS()], 'no loose triangle is left');
  });

  test('v1 upgrade: alternate becomes one grid whose plain blocks are the loose rectangles, in the plain fabric', () => {
    const opened = openedFixture('alternate'), [grid] = opened.grids, rectangles = looseOf(opened.data.pieces);
    const plainIn = (index) => rectangles.find((p) => Math.floor(p.x / 6) + 3 * Math.floor(p.y / 6) === index).id;
    const blocksIn = { 0: 'b1', 2: 'b2', 4: 'b3', 6: 'b4', 8: 'b5' };
    assert.equal(opened.grids.length, 1);
    assert.deepEqual(frameOf(grid), { left: 0, top: 0, across: 3, down: 3, arrangement: 'alternate' });
    assert.deepEqual(grid.cells, fx.many(9, (i) => (blocksIn[i] ? copyOf(opened.data.pieces, blocksIn[i]) : { plain: { id: plainIn(i) } })));
    assert.equal(grid.plainFabric, 'cream');
    assert.deepEqual([opened.loose, opened.repairs], [[], NO_REPAIRS()]);
  });

  test('v1 upgrade: sashed becomes one 3 × 3 grid whose sashing holds every strip and cornerstone in its slot', () => {
    const opened = openedFixture('sashed'), [grid] = opened.grids;
    assert.equal(opened.grids.length, 1);
    assert.deepEqual(frameOf(grid), { left: 0, top: 0, across: 3, down: 3, arrangement: 'straight' });
    assert.deepEqual(grid.cells, placedNames(9).map((placed) => copyOf(opened.data.pieces, placed)));
    assert.ok(grid.sashing, 'the sashing is adopted');
    const laid = Q.laying.sashing(grid, 6, 6), slotIds = idsLaidAt(laid, looseOf(opened.data.pieces));
    assert.equal(laid.length, 16);
    assert.deepEqual(grid.sashing, { width: 2, fabric: 'cream', cornerstones: true, cornerFabric: 'navy',
      own: Object.fromEntries(laid.map(({ key }, i) => [key, { id: slotIds[i] }])) });
    assert.deepEqual([opened.loose, opened.repairs], [[], NO_REPAIRS()], 'no loose strip is left');
  });

  test('v1 upgrade: sashed with one strip moved adopts no sashing, and each block becomes a 1 × 1 grid', () => {
    const opened = openedFixture('sashed-moved');
    assert.deepEqual(opened.grids.map(frameOf), fx.many(9, (i) => ({ left: 8 * (i % 3), top: 8 * Math.floor(i / 3), across: 1, down: 1, arrangement: 'straight' })));
    assert.deepEqual(opened.grids.map((grid) => [grid.cells, grid.sashing]), placedNames(9).map((placed) => [[copyOf(opened.data.pieces, placed)], null]));
    assert.deepEqual([opened.loose, opened.repairs], [looseOf(opened.data.pieces), NO_REPAIRS()], 'the strips and cornerstones stay loose pieces');
  });

  test('v1 upgrade: dragged becomes a 3 × 3 grid with one empty cell, and a 1 × 1 grid where the block lies', () => {
    const opened = openedFixture('dragged'), [grid, lone] = opened.grids;
    assert.equal(opened.grids.length, 2);
    assert.deepEqual(frameOf(grid), { left: 0, top: 0, across: 3, down: 3, arrangement: 'straight' });
    assert.deepEqual(grid.cells, [...placedNames(8).map((placed) => copyOf(opened.data.pieces, placed)), {}]);
    assert.deepEqual([frameOf(lone), lone.cells], [{ left: 42, top: 12, across: 1, down: 1, arrangement: 'straight' }, [copyOf(opened.data.pieces, 'b9')]]);
    assert.deepEqual([opened.loose, opened.repairs], [[], NO_REPAIRS()]);
  });

  test('v1 upgrade: pasted becomes the 3 × 3 grid and a 1 × 1 grid at (19, 1), off its lattice', () => {
    const opened = openedFixture('pasted'), [grid, lone] = opened.grids;
    assert.equal(opened.grids.length, 2);
    assert.deepEqual(grid.cells, placedNames(9).map((placed) => copyOf(opened.data.pieces, placed)));
    assert.deepEqual([frameOf(lone), lone.cells], [{ left: 19, top: 1, across: 1, down: 1, arrangement: 'straight' }, [copyOf(opened.data.pieces, 'b10')]]);
    assert.deepEqual([opened.loose, opened.repairs], [[], NO_REPAIRS()]);
  });

  // §12.3 steps 1 and 7: the block lies where it lay, as ordinary pieces, and the open notice counts it.
  for (const [name, what] of [['recoloured', 'recoloured in one part'], ['turned30', 'turned 30°'], ['rect90', 'of a rectangle turned 90°']]) {
    test(`v1 upgrade: ${name}: a block ${what} becomes ordinary pieces, counted, and its cell is empty`, () => {
      const opened = openedFixture(name), [grid] = opened.grids;
      assert.equal(opened.grids.length, 1);
      assert.deepEqual(frameOf(grid), { left: 0, top: 0, across: 3, down: 3, arrangement: 'straight' });
      assert.deepEqual(grid.cells, placedNames(9).map((placed) => (placed === 'b5' ? {} : copyOf(opened.data.pieces, placed))));
      assert.deepEqual([opened.loose, opened.repairs], [freedPieces(opened.data.pieces, 'b5'), { ...NO_REPAIRS(), blocksFreed: 1 }]);
    });
  }

  test('v1 upgrade: overlap: a block lying over a cell another block holds becomes ordinary pieces, counted', () => {
    const opened = openedFixture('overlap'), [grid] = opened.grids;
    assert.equal(opened.grids.length, 1);
    assert.deepEqual(grid.cells, placedNames(9).map((placed) => copyOf(opened.data.pieces, placed)));
    assert.deepEqual([opened.loose, opened.repairs], [freedPieces(opened.data.pieces, 'b10'), { ...NO_REPAIRS(), blocksFreed: 1 }]);
  });

  // A definition of one 1″ square (shape sq1), and its placed blocks: one piece each, at the centres given, b1, b2 and on.
  const SQ1 = () => fx.shape('square', { size: 1 }, 'sq1');
  const ONE_SQUARE = { id: 'blk_1', name: 'Square', width: 1, height: 1, parts: [{ id: 'p1', shapeId: 'sq1', x: 0.5, y: 0.5, rotation: 0, flipX: 1, flipY: 1, scale: 1 }] };
  const squaresAt = (centres) => centres.map(([x, y], i) => fx.piece(SQ1(), { id: 'sq' + i, x, y, block: { id: 'blk_1', placed: 'b' + (i + 1), part: 'p1' } }));

  test('v1 upgrade: lone blocks past 500 grids become loose pieces', () => {
    // 3″ apart: none touches another, and no sashing lies between them.
    const pieces = squaresAt(fx.many(501, (i) => [0.5 + 3 * (i % 25), 0.5 + 3 * Math.floor(i / 25)]));
    const repairs = { ...NO_REPAIRS() };
    const { tree } = upgrade({ quilt: { width: 75, height: 63, blocks: [ONE_SQUARE] }, shapes: [SQ1()], pieces }, repairs);
    const { grids } = tree.layout.centre;
    assert.deepEqual([grids.length, grids.every((grid) => grid.across === 1 && grid.down === 1)], [500, true]);
    assert.deepEqual(grids.map((grid) => grid.cells[0].ids.p1), ids(pieces.slice(0, 500)), 'the first 500 drawn keep their links');
    const { block, ...last } = pieces[500];
    assert.deepEqual([tree.layout.centre.pieces, repairs], [[last], { ...NO_REPAIRS(), blocksFreed: 1 }]);
  });

  // Blocks laid corner to corner make a grid of n × n cells for n blocks: the cells left empty are made from the counts,
  // not from the file, so they are counted against MAX_LAID_PIECES before any is made.
  test('v1 upgrade: the empty cells a grid of blocks would make are counted before it is made, within the budget', () => {
    const diagonal = (n, left) => fx.many(n, (k) => [left + k + 0.5, k + 0.5]);
    const pieces = squaresAt([...diagonal(100, 0), ...diagonal(100, 200), ...diagonal(101, 400)]);
    const repairs = { ...NO_REPAIRS() };
    const { tree } = upgrade({ quilt: { width: 501, height: 101, blocks: [ONE_SQUARE] }, shapes: [SQ1()], pieces }, repairs);
    const { grids } = tree.layout.centre;
    const emptyCells = grids.reduce((sum, grid) => sum + grid.cells.filter((cell) => !cell.copy).length, 0);
    assert.deepEqual(frameOf(grids[0]), { left: 0, top: 0, across: 100, down: 100, arrangement: 'straight' }, 'the first diagonal fits');
    assert.equal(emptyCells, 9900, 'its 9,900 empty cells, and no other');
    assert.ok(emptyCells <= Q.layout.MAX_LAID_PIECES);
    assert.equal(grids.length, 1 + 100 + 101, 'the second would pass the budget, the third MAX_BLOCKS: each of their blocks is a grid of its own');
    assert.ok(grids.slice(1).every((grid) => grid.across === 1 && grid.down === 1));
    assert.deepEqual([tree.layout.centre.pieces, repairs, Q.layout.unbackedCount(tree)], [[], NO_REPAIRS(), 0]);
  });

  // ---------------------------------------------------------------- the fixtures as a whole
  // A piece as the view shows it and as v0.7.0 drew it, with the fields that may differ set apart: the link's placed id
  // (a copy's is its grid cell's), and the shape of a piece a grid adopted (cut from a layout shape of its outline).
  function compareWithV070(seen, drawn, shapes, note) {
    const { origin, block: seenLink, shapeId: seenShape, ...seenRest } = seen;
    const { block: drawnLink, shapeId: drawnShape, ...drawnRest } = drawn;
    assert.deepEqual(seenRest, drawnRest, note);
    if (seenLink) assert.deepEqual([seenLink.id, seenLink.part], [drawnLink.id, drawnLink.part], note + ': its link');
    if (seenShape === drawnShape) return;
    assert.ok(seenShape.startsWith(Q.layout.LAYOUT_PREFIX), note + ': adopted, so cut from a layout shape');
    assert.pointsNear(Q.geo.pieceWorldPoints(seen, shapes.get(seenShape)), Q.geo.pieceWorldPoints(drawn, shapes.get(drawnShape)), 1e-4, note + ': its outline');
  }

  test("v1 upgrade: every converted fixture's view deep-equals v0.7.0's pieces, less origin", () => {
    const names = Object.keys(window.GATE_FIXTURES);
    assert.equal(names.length, 22, 'the 12 Repeat fixtures, the 7 quilts of the cutting fixtures and the 3 v0.7.1 sample quilts');
    for (const name of names) {
      const opened = openedFixture(name), seen = Q.layout.view(opened.tree, opened.shapes);
      const shapes = new Map([...opened.v1.shapes, ...seen.shapes].map((shape) => [shape.id, shape]));
      assert.deepEqual(ids(seen.pieces), ids(opened.v1.pieces), name + ': every piece, in drawing order');
      seen.pieces.forEach((piece, i) => compareWithV070(piece, opened.v1.pieces[i], shapes, `${name}: ${piece.id}`));
      const freed = new Set(opened.v1.pieces.filter((p, i) => p.block && !seen.pieces[i].block).map((p) => p.block.placed));
      assert.equal(freed.size, opened.repairs.blocksFreed, name + ': only the blocks counted are freed');
    }
  });

  test('v1 upgrade: an upgraded quilt passes readTree with no counted repair, and opens again unchanged', () => {
    for (const name of Object.keys(window.GATE_FIXTURES)) {
      const opened = openedFixture(name);
      assert.equal(JSON.stringify(opened.v1), opened.given, name + ': the v1 quilt given is unchanged');
      const file = JSON.parse(JSON.stringify({ version: 2, blocks: opened.tree.blocks, layout: opened.tree.layout, order: opened.tree.order, fabrics: opened.fabrics }));
      const repairs = { ...NO_REPAIRS() };
      const read = Q.layoutChecks.readTree(file, JSON.parse(JSON.stringify(opened.shapes)), repairs);
      assert.ok(read.ok, name + ': opens');
      assert.deepEqual(repairs, NO_REPAIRS(), name + ': nothing counted');
      assert.deepEqual(read.tree, opened.tree, name + ': the tree as the upgrade made it');
    }
  });

  // ---------------------------------------------------------------- random damage (the budget rule, task 1.4's review)
  // A seeded random number generator (mulberry32): the same seed gives the same runs, so a failing run can be made again.
  function seeded(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // What an older version, or a hand, may have done to a v0.7.0 file: each damage changes the data in place.
  const FUZZ_BASES = ['straight', 'turned', 'alternate', 'onpoint', 'sashed', 'rect90', 'pasted'];
  const FUZZ_OFFSETS = [0, 0.004, -0.004, 0.02, 0.5, -0.5, 1, 2, -2, 6, -6, 8, -8, 12, 30];
  const FUZZ_TURNS = [90, 180, 270, 45, 30, 0.004];
  // How many blocks or plain blocks a chain adds: at 101 its box passes MAX_BLOCKS (task 1.9's review, C1).
  const FUZZ_CHAINS = [1, 2, 8, 40, 101];
  const DIAGONALS = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  const pick = (random, list) => list[Math.floor(random() * list.length)];
  const round = (v) => Q.geo.round(v);

  function fuzzDamages(random) {
    let made = 0;
    const linked = (data) => data.pieces.filter((p) => p.block);
    const loose = (data) => data.pieces.filter((p) => !p.block);
    const someBlock = (data) => {
      const pieces = linked(data);
      return pieces.length ? piecesOfPlaced(data.pieces, pick(random, pieces).block.placed) : [];
    };
    // A block's centre, read from its first piece's part.
    const centreOf = (data, pieces) => {
      const definition = data.quilt.blocks[0], part = definition.parts.find((p) => p.id === pieces[0].block.part);
      const { x, y } = B().placementOf(definition, part, pieces[0]);
      return [x, y];
    };
    // A copy of a block's pieces moved by dx, dy, as a placed block of its own.
    function copiedBlock(pieces, dx, dy) {
      const placed = 'bc' + ++made;
      return pieces.map((p) => ({ ...p, id: 'pc_fz' + ++made, x: round(p.x + dx), y: round(p.y + dy), block: { ...p.block, placed } }));
    }
    return {
      moveBlock(data) {
        const dx = pick(random, FUZZ_OFFSETS), dy = pick(random, FUZZ_OFFSETS);
        someBlock(data).forEach((p) => { p.x = round(p.x + dx); p.y = round(p.y + dy); });
      },
      turnBlock(data) {
        const pieces = someBlock(data), deg = pick(random, FUZZ_TURNS);
        if (!pieces.length) return;
        const centre = centreOf(data, pieces);
        for (const p of pieces) {
          const [x, y] = Q.geo.rotateAround([p.x, p.y], centre, deg);
          Object.assign(p, { x: round(x), y: round(y), rotation: Q.geo.normAngle(p.rotation + deg) });
        }
      },
      mirrorBlock(data) {
        const pieces = someBlock(data);
        if (!pieces.length) return;
        const [cx] = centreOf(data, pieces);
        pieces.forEach((p) => Object.assign(p, { x: round(2 * cx - p.x), flipX: -p.flipX, rotation: Q.geo.normAngle(-p.rotation) }));
      },
      recolourPart(data) {
        const pieces = linked(data);
        if (!pieces.length) return;
        const p = pick(random, pieces);
        if (random() < 0.5) p.fabricId = pick(random, [...data.fabrics.map((f) => f.id), null]);
        else p.fill = { rotation: 30 };
      },
      deletePiece(data) { data.pieces.splice(Math.floor(random() * data.pieces.length), 1); },
      deleteBlock(data) {
        const gone = new Set(someBlock(data));
        data.pieces = data.pieces.filter((p) => !gone.has(p));
      },
      pasteBlock(data) {
        const pieces = someBlock(data), dx = pick(random, FUZZ_OFFSETS), dy = pick(random, FUZZ_OFFSETS);
        if (!pieces.length) return;
        const placed = random() < 0.5 ? pieces[0].block.placed : 'bz' + ++made;
        data.pieces.push(...pieces.map((p) => ({ ...p, id: 'pc_fz' + ++made, x: round(p.x + dx), y: round(p.y + dy), block: { ...p.block, placed } })));
      },
      unlinkPiece(data) {
        const pieces = linked(data);
        if (pieces.length) delete pick(random, pieces).block;
      },
      scalePiece(data) {
        if (data.pieces.length) pick(random, data.pieces).scale = 1.5;
      },
      moveLoose(data) {
        const pieces = loose(data);
        if (pieces.length) Object.assign(pick(random, pieces), { x: round(pick(random, pieces).x + pick(random, FUZZ_OFFSETS)) });
      },
      turnLoose(data) {
        const pieces = loose(data);
        if (pieces.length) { const p = pick(random, pieces); p.rotation = Q.geo.normAngle(p.rotation + pick(random, [90, 180])); }
      },
      recolourLoose(data) {
        const pieces = loose(data);
        if (pieces.length) pick(random, pieces).fabricId = pick(random, [...data.fabrics.map((f) => f.id), null]);
      },
      // Copies of a block corner to corner from it: one lattice whose box grows as the square of the chain.
      chainBlocks(data) {
        const pieces = someBlock(data), length = pick(random, FUZZ_CHAINS), [dx, dy] = pick(random, DIAGONALS);
        const { width: w, height: h } = data.quilt.blocks[0];
        for (let k = 1; pieces.length && k <= length; k++) data.pieces.push(...copiedBlock(pieces, k * dx * w, k * dy * h));
      },
      // Loose pieces lying as plain blocks corner to corner from a block, then a copy of the block past them: blocks
      // joined by plain blocks alone, round cells no block reaches (C1, I2).
      plainChain(data) {
        const pieces = someBlock(data), length = pick(random, FUZZ_CHAINS), [dx, dy] = pick(random, DIAGONALS);
        if (!pieces.length) return;
        const { width: w, height: h } = data.quilt.blocks[0], [cx, cy] = centreOf(data, pieces);
        const plain = fx.shape('rectangle', { w: Math.max(w, h), h: Math.min(w, h) }, 'shp_fz_plain');
        if (!data.shapes.some((shape) => shape.id === plain.id)) data.shapes.push(plain);
        for (let k = 1; k <= length; k++) {
          data.pieces.push(fx.piece(plain, { id: 'pc_fz' + ++made, x: round(cx + k * dx * w), y: round(cy + k * dy * h), rotation: h > w ? 90 : 0 }));
        }
        data.pieces.push(...copiedBlock(pieces, (length + 1) * dx * w, (length + 1) * dy * h));
      },
    };
  }

  const isNearAngle = (a, b) => {
    const apart = Math.abs(a - b) % 360;
    return Math.min(apart, 360 - apart) <= B().NEAR_ANGLE + 1e-9;
  };

  // One run's checks: the open lays every piece the file holds and no other, makes nothing past the budget, counts only
  // the blocks it frees, moves no piece past NEAR, changes no fabric, and its tree reopens with nothing counted.
  // { ms: the upgrade's own time, tree, repairs }
  function checkUpgraded(raw, note) {
    const { v1, repairs, fabrics } = repairedV1(raw), before = { ...repairs }, started = performance.now();
    const upgraded = upgrade(v1, repairs), ms = performance.now() - started, { tree } = upgraded, { grids } = tree.layout.centre;
    const laid = Q.layout.laidCount(tree);
    assert.ok(raw.pieces.length >= laid, `${note}: ${raw.pieces.length} pieces raw, ${laid} repaired`);
    assert.deepEqual([laid, Q.layout.unbackedCount(tree)], [v1.pieces.length, 0], note + ': every piece laid, nothing made without its id');
    const emptyCells = grids.reduce((sum, grid) => sum + grid.cells.filter((cell) => !cell.copy && !cell.plain).length, 0);
    assert.ok(grids.length <= Q.layout.MAX_GRIDS && emptyCells <= Q.layout.MAX_LAID_PIECES, note + ': within the budget');
    assert.ok(grids.every((grid) => grid.across <= Q.borders.MAX_BLOCKS && grid.down <= Q.borders.MAX_BLOCKS), note + ': counts within MAX_BLOCKS');
    const copies = grids.reduce((sum, grid) => sum + grid.cells.filter((cell) => cell.copy).length, 0);
    const placed = placedBlocksOf(v1).size;
    assert.deepEqual(repairs, { ...before, blocksFreed: placed - copies }, note + ': only the freed blocks counted');
    const seen = Q.layout.view(tree, upgraded.shapes).pieces;
    assert.deepEqual(ids(seen), ids(v1.pieces), note + ': drawing order');
    seen.forEach((piece, i) => {
      const drawn = v1.pieces[i];
      const isStill = Math.abs(piece.x - drawn.x) <= B().NEAR + 1e-9 && Math.abs(piece.y - drawn.y) <= B().NEAR + 1e-9 &&
        isNearAngle(piece.rotation, drawn.rotation) && piece.flipX === drawn.flipX && piece.flipY === drawn.flipY;
      assert.ok(isStill, `${note}: ${piece.id} stays where it lay`);
      assert.equal(piece.fabricId, drawn.fabricId ?? null, `${note}: ${piece.id} keeps its fabric`);
    });
    const file = JSON.parse(JSON.stringify({ version: 2, ...tree, fabrics }));
    const again = { ...NO_REPAIRS() }, read = Q.layoutChecks.readTree(file, JSON.parse(JSON.stringify(upgraded.shapes)), again);
    assert.ok(read.ok, note + ': opens again');
    assert.deepEqual(again, NO_REPAIRS(), note + ': nothing counted when opened again');
    assert.deepEqual(read.tree, tree, note + ': opens again unchanged');
    return { ms, tree, repairs };
  }

  test('v1 upgrade: a quilt made from random v0.7.0 damage never has fewer counted pieces raw than repaired', () => {
    const SEED = 1909, RUNS = 5000, random = seeded(SEED), damages = fuzzDamages(random), kinds = Object.keys(damages);
    const bases = Object.fromEntries(FUZZ_BASES.map((name) => [name, window.GATE_FIXTURES[name].saved]));
    for (let run = 0; run < RUNS; run++) {
      const name = pick(random, FUZZ_BASES), raw = structuredClone(bases[name]), done = [];
      for (let k = 1 + Math.floor(random() * 4); k > 0; k--) {
        const kind = pick(random, kinds);
        damages[kind](raw);
        done.push(kind);
      }
      // As a file holds it: a damage's rounding may leave -0, which JSON writes as 0.
      checkUpgraded(JSON.parse(JSON.stringify(raw)), `seed ${SEED}, run ${run}, ${name} after ${done.join(', ')}`);
    }
  });

  // ---------------------------------------------------------------- files no version wrote (task 1.9's review)
  // A v1 file of blocks of `definition` (ONE_SQUARE's id and part) at the block centres given, then loose 1″ squares at
  // the loose centres given.
  function squaresFile(blockCentres, looseCentres = [], definition = ONE_SQUARE) {
    const loose = looseCentres.map(([x, y], i) => fx.piece(SQ1(), { id: 'lq' + i, x, y }));
    return { quilt: { width: 1000, height: 1000, blocks: [definition] }, shapes: [SQ1()], fabrics: [], pieces: [...squaresAt(blockCentres), ...loose] };
  }

  const HALF_A_SECOND = 500;
  const oneByOne = (grids) => grids.every((grid) => grid.across === 1 && grid.down === 1 && grid.cells.length === 1);

  // Blocks corner to corner reach one lattice whose box is n × n cells for n blocks.
  test.timed('v1 upgrade: a diagonal of 3,000 blocks opens in under half a second, the first 500 drawn as 1 × 1 grids', () => {
    const { ms, tree, repairs } = checkUpgraded(squaresFile(fx.many(3000, (k) => [k + 0.5, k + 0.5])), 'a diagonal of 3,000');
    assert.ok(ms < HALF_A_SECOND, `the upgrade took ${Math.round(ms)} ms`);
    const { grids } = tree.layout.centre;
    assert.deepEqual([grids.length, oneByOne(grids), repairs.blocksFreed], [500, true, 2500]);
  });

  // Loose squares lying as plain blocks join three blocks into one lattice whose box is 1,003 × 1,003 cells.
  test.timed('v1 upgrade: three blocks joined by 1,000 loose squares open in under half a second, each block a 1 × 1 grid', () => {
    const raw = squaresFile([[0.5, 0.5], [1001.5, 1001.5], [1002.5, 1002.5]], fx.many(1000, (k) => [k + 1.5, k + 1.5]));
    const { ms, tree, repairs } = checkUpgraded(raw, 'three blocks and 1,000 loose squares');
    assert.ok(ms < HALF_A_SECOND, `the upgrade took ${Math.round(ms)} ms`);
    const { grids, pieces } = tree.layout.centre;
    assert.deepEqual(grids.map(frameOf), [0, 1001, 1002].map((at) => ({ left: at, top: at, across: 1, down: 1, arrangement: 'straight' })));
    assert.deepEqual([ids(pieces), repairs], [ids(raw.pieces.slice(3)), NO_REPAIRS()]);
  });

  // A definition not twice NEAR wide: the next cell's centre lies within NEAR of the same block, so it lays no lattice.
  const tinySquare = (side) => ({ ...ONE_SQUARE, width: side, height: side, parts: [{ ...ONE_SQUARE.parts[0], x: side / 2, y: side / 2 }] });

  test('v1 upgrade: a block of a definition 0.005″ wide opens as one 1 × 1 grid of its one piece', () => {
    const raw = squaresFile([[5, 5]], [], tinySquare(0.005));
    const { tree, repairs } = checkUpgraded(raw, 'a definition 0.005″ wide');
    assert.deepEqual([tree.layout.centre.grids.map((grid) => grid.cells), repairs], [[[copyOf(raw.pieces, 'b1')]], NO_REPAIRS()]);
  });

  // The milestone 4 review, M24, and task 4.5, A9: a side that rounds to 0 at the 0.0001″ the app keeps lengths to
  // (under 0.00005″) cannot be cut, so the thinnest definition v1 uses is 0.00005″ wide. One thinner (1e-6″, which this
  // test laid until then) is one v1 cannot use: its block's piece loses its link, counted, and stays a loose piece.
  test.timed('v1 upgrade: a block of a definition 0.00005″ wide, the thinnest that can be cut, opens in under half a second, as one 1 × 1 grid', () => {
    const raw = squaresFile([[5, 5]], [], tinySquare(0.00005));
    const { ms, tree } = checkUpgraded(raw, 'a definition 0.00005″ wide');
    assert.ok(ms < HALF_A_SECOND, `the upgrade took ${Math.round(ms)} ms`);
    assert.deepEqual(tree.layout.centre.grids.map((grid) => grid.cells), [[copyOf(raw.pieces, 'b1')]]);
    const thinner = squaresFile([[5, 5]], [], tinySquare(1e-6));
    const { tree: unlinked, repairs } = checkUpgraded(thinner, 'a definition 1e-6″ wide');
    const { grids, pieces } = unlinked.layout.centre;
    assert.deepEqual([grids, ids(pieces), repairs], [[], ids(thinner.pieces), { ...NO_REPAIRS(), blockPiecesUnlinked: 1 }], 'a definition 1e-6″ wide');
  });

  // §12.3 step 4 adopts a plain block in an empty cell of the blocks' box. A square on the lattice past that box is a
  // piece the quilter drew there: it stays a loose piece, to move or delete on its own.
  test("v1 upgrade: loose squares on the lattice outside the blocks' box stay loose pieces", () => {
    const raw = savedFixture('straight'), square = fx.shape('square', { size: 6 }, 'sq6');
    // A column right of the grid, one touching its last square at a corner, and one below b7.
    const centres = [[21, 3], [21, 9], [21, 15], [27, 21], [3, 21]];
    raw.shapes.push(square);
    raw.pieces.push(...centres.map(([x, y], i) => fx.piece(square, { id: 'pc_l' + i, x, y })));
    const { tree, repairs } = checkUpgraded(raw, 'straight and five loose squares');
    const { grids, pieces } = tree.layout.centre;
    assert.deepEqual(grids.map(frameOf), [{ left: 0, top: 0, across: 3, down: 3, arrangement: 'straight' }]);
    assert.deepEqual(grids[0].cells, placedNames(9).map((placed) => copyOf(raw.pieces, placed)));
    assert.deepEqual([ids(pieces), repairs], [centres.map((centre, i) => 'pc_l' + i), NO_REPAIRS()]);
  });
})();
