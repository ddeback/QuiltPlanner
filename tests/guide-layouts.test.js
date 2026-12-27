/* Linked and on-point layouts. */
(function () {
  'use strict';
  const {
    linkUid, CP, repeated, domOf, textOf, sewnFirst, sewSection, pageOf, NOTHING_SEWN,
  } = fx.guide;

  const unlinked = (st) => st.layout.centre.grids.reduce((freed, grid) => fx.applied(freed, Q.blocks.unlinkGrid(freed, grid.id, linkUid)), st);
  const freedOf = (st, ids) => fx.applied(st, Q.blocks.unlink(st, ids));
  const guideOfRows = (st) => { const g = CP.build(st);
    return g.fabrics.map((f) => [f.letter, f.name, f.amount, f.rows.map((row) => [CP.rowText(row, g.settings).main, row.key, row.count])]); };
  const plainFileState = () => fx.plainState();
  const linkedCount = (st) => st.pieces.filter((p) => p.block).length;
  const pinwheels3x3 = () => repeated(fx.state({ ...fx.pinwheelBlock(), quilt: { sewing: { triangles: 'sew' } } }), 3, 3);

  test('guide: a repeated Nine Patch cuts as the same pieces with no links', () => {
    const fileP = plainFileState(), firstBlock = { ...fileP, pieces: fileP.pieces.slice(0, 9) };
    const st = repeated(firstBlock, 3, 4);
    assert.deepEqual([linkedCount(st), st.quilt.width, st.quilt.height, Q.blocks.placedBlocks(st).size], [108, 27, 36, 12]);
    const rows = guideOfRows(st);
    assert.deepEqual(rows.map(([letter, name, , fabricRows]) => [letter, name, fabricRows.reduce((sum, [, , count]) => sum + count, 0)]),
      [['A', 'Navy', 60], ['B', 'Cream', 48]]);
    assert.deepEqual(rows, guideOfRows(fileP));
  });

  test('guide: a repeated pinwheel sewn first gives the same sets and rows linked or not', () => {
    const st = pinwheels3x3(), plain = unlinked(st);
    assert.deepEqual([st.pieces.length, linkedCount(st), linkedCount(plain)], [72, 72, 0]);
    const sets = Q.cutPlan.sewnSets(st, Q.cutPlan.settings(st.quilt));
    assert.deepEqual(['triangleSquares', 'hourglasses', 'threeFabricHourglasses', 'geese', 'corners'].map((kind) => sets[kind].length), [36, 0, 0, 0, 0]);
    assert.deepEqual(sets.stillCut, { meetNone: [], noFabric: [], toTrim: [] });
    assert.deepEqual(sets, Q.cutPlan.sewnSets(plain, Q.cutPlan.settings(plain.quilt)));
    assert.deepEqual(guideOfRows(st), guideOfRows(plain));
  });

  test('guide: unlinking keeps every tick', () => {
    const st = pinwheels3x3(), rows = (state) => CP.build(state).fabrics.flatMap((f) => f.rows);
    const cutDone = Object.fromEntries(rows(st).map((row) => [row.key, row.tick.count]));
    const ticked = { ...st, quilt: { ...st.quilt, cutDone } };
    assert.ok(rows(ticked).every((row) => row.tick.ticked), 'every row ticked while linked');
    const freed = freedOf(ticked, ticked.pieces.map((p) => p.id));
    assert.equal(linkedCount(freed), 0);
    const tickOf = (row) => [row.key, row.tick.count, row.tick.ticked];
    assert.deepEqual(rows(freed).map(tickOf), rows(ticked).map(tickOf));
    assert.ok(rows(freed).every((row) => row.tick.ticked), 'every row still ticked');
  });

  test('templates: a repeated block prints one template, counted in every block', () => {
    const st = repeated(fx.state(fx.kiteBlock()), 3, 3);
    const captionOf = (state) => [...domOf(CP.templatesHtml(CP.build(state), state)).querySelectorAll('.tpl-caption span')].map(textOf);
    const firstCell = st.layout.centre.grids[0].id + ':0';
    assert.deepEqual([st.pieces.length, st.pieces[0].id, st.pieces[0].block.placed, st.pieces[0].block.part], [36, 'k1', firstCell, 'p1'], "the drawn piece is the first copy's p1, its id kept");
    const straight = CP.templates(CP.build(st), st);
    assert.equal(straight.length, 1);
    const [kite] = straight;
    assert.deepEqual([kite.plain, kite.turned, kite.grain.angle, kite.captionLines], [[{ letter: 'A', count: 9 }], [], 0, 2]);
    assert.deepEqual(captionOf(st), ['kite (finished size about 2⅝″ × 2″)', 'Cut 9 in A']);
    const flipped = Q.quiltEdits.flip(st, st.pieces.filter((p) => p.origin.cell === 1).map((p) => p.id), 'h');
    assert.equal(flipped.ok, true, 'the second copy mirrored whole is applied');
    const mirrored = fx.applied(st, flipped);
    const [turned] = CP.templates(CP.build(mirrored), mirrored);
    assert.deepEqual([turned.plain, turned.turned, turned.captionLines, turned.grain.angle], [[{ letter: 'A', count: 8 }], [{ letter: 'A', count: 1 }], 3, 0]);
    assert.equal(captionOf(mirrored)[2], 'Turned over: 1 in A');
  });

  // Turned layouts (D3b-1). Guards once the blocks are turned: repeated(st, 2, 2, 'turned') st's pieces laid in Repeat's
  // Turned layout; turnsOf(st) each placed block's turn, read from its first part's piece.
  const turnsOf = (st) => [...Q.blocks.placedBlocks(st).values()]
    .map(({ definition, pieces }) => Math.round(Q.blocks.placementOf(definition, definition.parts[0], pieces[0]).rotation));

  test('guide: a turned pinwheel sewn first gives the same sets and rows linked or not', () => {
    const st = repeated(fx.state({ ...fx.pinwheelBlock(), quilt: { sewing: { triangles: 'sew' } } }), 2, 2, 'turned'), plain = unlinked(st);
    assert.deepEqual([st.pieces.length, linkedCount(st), turnsOf(st)], [32, 32, [0, 90, 270, 180]], 'four blocks, turned as a pinwheel');
    const sets = Q.cutPlan.sewnSets(st, Q.cutPlan.settings(st.quilt));
    assert.equal(sets.triangleSquares.length, 16);
    assert.deepEqual(sets.stillCut, { meetNone: [], noFabric: [], toTrim: [] });
    assert.deepEqual(sets, Q.cutPlan.sewnSets(plain, Q.cutPlan.settings(plain.quilt)));
    assert.deepEqual(guideOfRows(st), guideOfRows(plain));
  });

  test('templates: a turned layout keeps one grain arrow', () => {
    const st = repeated(fx.state(fx.kiteBlock()), 2, 2, 'turned');
    assert.deepEqual(turnsOf(st), [0, 90, 270, 180], 'four blocks, turned as a pinwheel');
    const entries = CP.templates(CP.build(st), st);
    assert.equal(entries.length, 1);
    const [kite] = entries;
    assert.deepEqual([kite.plain, kite.grain.angle], [[{ letter: 'A', count: 4 }], 0]);
  });

  // On point (D3c-1). With D3a-7's helpers, on fx.ninePatch(w), the Nine Patch probe d3/rev12 part 1 draws: onPoint(st,
  // across, down, triangleFabricId) st's pieces, all of them, set on point by Repeat, the shapes it makes added to the
  // library; tealRows(st) the Teal rows as [key, count, words]. The words and keys are from
  // docs/plans/2026-12-09-beginner-path-phase-cd-probes/d3/on-point.json and rev12/d3-rev12.log, and the review's
  // rev12-review/on-point-16/on-point-16.log; on-point.json's detail strings predate strip sharing and are not used.
  const onPoint = (st, across, down, triangleFabricId = 'teal') => {
    const start = fx.design(st);
    return fx.applied(start, Q.blocks.repeat(start, start.pieces.map((p) => p.id), { name: '', across, down, setting: 'onPoint', triangleFabricId }, linkUid)); };
  const tealRows = (st) => { const g = CP.build(st);
    return g.fabrics.find((f) => f.fabricId === 'teal').rows.map((row) => [row.key, row.count, CP.rowText(row, g.settings).main]); };
  const SIDE_6 = '8 triangles from 2 squares 10″ (finish about 8½″ on the long side) — cut large and trim after sewing: the exact square is about 9¾″';
  const CORNER_6 = '4 triangles from 2 squares 5¼″ (finish about 4¼″ on the short sides) — cut large and trim after sewing: the exact square is about 5⅛″';
  const TEAL_6 = [['teal|square-cut|triangle||twice|10x10|8.485|plain|0.25', 8, SIDE_6], ['teal|square-cut|triangle||once|5.25x5.25|4.243|plain|0.25', 4, CORNER_6]];

  test('guide: 6″ on point cuts side squares 10″ and corner squares 5¼″', () => {
    const st = onPoint(fx.ninePatch(6), 3, 3);
    assert.equal(st.pieces.length, 129);
    assert.deepEqual(tealRows(st).map(([, , words]) => words), [SIDE_6, CORNER_6]);
  });

  test('guide: 12″ on point cuts 10 sides from 3 squares 18¼″ and corners from 2 squares 9½″', () => {
    const st = onPoint(fx.ninePatch(12), 3, 4);
    assert.equal(st.pieces.length, 176);
    assert.deepEqual(tealRows(st).map(([, , words]) => words), [
      '10 triangles from 3 squares 18¼″ (finish about 17″ on the long side) — cut large and trim after sewing: the exact square is about 18⅛″',
      '4 triangles from 2 squares 9½″ (finish about 8½″ on the short sides) — cut large and trim after sewing: the exact square is about 9⅜″']);
  });

  // Pins of D1's rule as it meets on point (review of revision 12, M3 and M8): not guards, they need the on-point layout.
  test('guide: on point, sewing first leaves the setting triangles cut from squares', () => {
    const st = onPoint(fx.ninePatch(6), 3, 3);
    assert.deepEqual(tealRows(st), TEAL_6, 'cutting first');
    for (const triangles of ['sew', 'sewAndTrim']) {
      const sewn = sewnFirst(st, { triangles }), { sewing } = CP.build(sewn);
      assert.deepEqual(tealRows(sewn), TEAL_6, `${triangles}: the rows of cutting first`);
      assert.deepEqual([sewing.offered, sewing.stillCut], [false, { meetNone: 0, noFabric: 0, toTrim: 12 }], triangles);
      assert.equal(sewSection(pageOf(sewn)), null, `${triangles}: no Sew first section`);
    }
  });

  test('guide: on point with 3″ or 16″ blocks offers the Triangles list and sews nothing', () => {
    const three = onPoint(fx.ninePatch(3), 3, 3);
    const threeRows = ['8 triangles from 2 squares 5¾″ (finish about 4¼″ on the long side) — cut large and trim after sewing: the exact square is about 5½″',
      '4 triangles from 2 squares 3″ (finish 2⅛″ on the short sides)'];
    assert.equal(CP.build(three).sewing.offered, true, '3″: offered');
    assert.deepEqual(sewSection(pageOf(sewnFirst(three))), { heading: 'Sew first', groups: [],
      lines: [NOTHING_SEWN, '12 triangles are still cut from squares: 4 have no partner to sew first with, 8 are triangles to trim.'] });
    for (const st of [three, sewnFirst(three), sewnFirst(three, { triangles: 'sewAndTrim' })]) {
      assert.deepEqual(tealRows(st).map(([, , words]) => words), threeRows, '3″ rows');
    }
    const sixteen = onPoint(fx.ninePatch(16), 3, 3);
    const sixteenRows = ['8 triangles from 2 squares 23⅞″ (finish 22⅝″ on the long side)',
      '4 triangles from 2 squares 12¼″ (finish about 11⅜″ on the short sides) — cut large and trim after sewing: the exact square is about 12⅛″'];
    assert.equal(CP.build(sixteen).sewing.offered, true, '16″: offered');
    assert.equal(sewSection(pageOf(sewnFirst(sixteen))).lines[1], '12 triangles are still cut from squares: 8 have no partner to sew first with, 4 are triangles to trim.');
    for (const st of [sixteen, sewnFirst(sixteen), sewnFirst(sixteen, { triangles: 'sewAndTrim' })]) {
      assert.deepEqual(tealRows(st).map(([, , words]) => words), sixteenRows, '16″ rows');
    }
  });

  test('guide: an on-point pinwheel sewn first gives the same sets and rows linked or not', () => {
    const pinwheel = fx.state({ ...fx.pinwheelBlock(), quilt: { sewing: { triangles: 'sew' } } });
    const st = onPoint({ ...pinwheel, fabrics: [...pinwheel.fabrics, fx.fabric('Teal', 'teal')] }, 3, 3), plain = unlinked(st);
    assert.deepEqual([st.pieces.length, linkedCount(st), linkedCount(plain)], [116, 104, 0]);
    const sets = Q.cutPlan.sewnSets(st, Q.cutPlan.settings(st.quilt));
    assert.equal(sets.triangleSquares.length, 52);
    assert.deepEqual([sets.stillCut.meetNone, sets.stillCut.noFabric, sets.stillCut.toTrim.length], [[], [], 12]);
    assert.deepEqual(sets, Q.cutPlan.sewnSets(plain, Q.cutPlan.settings(plain.quilt)));
    assert.deepEqual(guideOfRows(st), guideOfRows(plain), 'the same rows, keys and amounts');
  });

  // The grain arrow on point (Call D3-21): a linked piece is read in its placed block's frame. kitesOnPoint(across,
  // down, parts) fx.kiteBlock(), with more parts when given, set on point with the setting triangles in Choose later.
  const kitesOnPoint = (across, down, more = []) => { const block = fx.kiteBlock();
    return onPoint(fx.state({ ...block, pieces: [...block.pieces, ...more] }), across, down, null); };
  const kiteEntries = (st) => CP.templates(CP.build(st), st).map((e) => ({ plain: e.plain, grain: e.grain.none ? { none: e.grain.none } : { angle: e.grain.angle } }));

  test('templates: on point, the grain arrow follows the block', () => {
    const st = kitesOnPoint(3, 3);
    assert.equal(st.pieces.filter((p) => p.shapeId === 'kite').length, 13);
    assert.deepEqual(kiteEntries(st), [{ plain: [{ letter: 'A', count: 13 }], grain: { angle: 0 } }]);
  });

  test('templates: on point, a loose piece lying straight shares the block\'s arrow', () => {
    // Added after the Repeat, outside the quilt: On point refuses a selection that is not the whole quilt.
    const st = kitesOnPoint(3, 3), kite = st.shapes.find((s) => s.id === 'kite');
    const withLoose = { ...st, pieces: [...st.pieces, fx.piece(kite, { id: 'loose', x: 30, y: 30, fabricId: 'navy' })] };
    assert.deepEqual(kiteEntries(withLoose), [{ plain: [{ letter: 'A', count: 14 }], grain: { angle: 0 } }]);
    const captions = [...domOf(CP.templatesHtml(CP.build(withLoose), withLoose)).querySelectorAll('.tpl-caption span')].map(textOf);
    // The kite's template is printed, so the page read below is the printed one.
    assert.ok(captions.includes('Cut 14 in A'), JSON.stringify(captions));
    assert.ok(!captions.some((line) => line.startsWith('No grain arrow')), JSON.stringify(captions));
  });

  test('templates: on point, pieces at different angles within the block still get no arrow', () => {
    const kite = fx.kiteBlock().shapes[0];
    const st = kitesOnPoint(2, 2, [fx.piece(kite, { id: 'k5', x: 3, y: 3, rotation: 45, fabricId: 'navy' })]);
    assert.deepEqual(kiteEntries(st), [{ plain: [{ letter: 'A', count: 10 }], grain: { none: 'angles' } }], '5 blocks of 2 kites');
  });

  test("templates: an unlinked on-point block reads the quilt's up–down", () => {
    const st = kitesOnPoint(3, 3), freed = freedOf(st, st.pieces.map((p) => p.id));
    assert.equal(linkedCount(freed), 0);
    assert.deepEqual(kiteEntries(freed), [{ plain: [{ letter: 'A', count: 13 }], grain: { angle: 45 } }]);
  });

  test('templates: on point, one block unlinked leaves its shared template with no arrow', () => {
    const st = kitesOnPoint(3, 3), b7 = st.pieces.filter((p) => p.block && p.origin.cell === 6).map((p) => p.id);
    assert.equal(b7.length, 4);
    const freed = freedOf(st, b7);
    assert.equal(linkedCount(freed), 48);
    assert.deepEqual(kiteEntries(freed), [{ plain: [{ letter: 'A', count: 13 }], grain: { none: 'angles' } }]);
  });
})();
