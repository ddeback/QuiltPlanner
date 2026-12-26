/* Q.quiltChecks warnings (js/quilt-checks.js). Lengths are in inches. */
(function () {
  'use strict';

  const QC = Q.quiltChecks, S0 = { seam: 0.25, width: 40, waste: 10, backingExtra: 4, bindingStrip: 2.5, copies: 1 };
  const kinds = (st, s = S0) => QC.run(st, s).map((c) => c.kind), find = (st, kind, s = S0) => QC.run(st, s).find((c) => c.kind === kind);
  const sq = fx.shape('square', { size: 3 }), big = fx.shape('square', { size: 36 }), navy = fx.fabric('Navy', 'A');
  const full = (extra = []) => fx.state({ shapes: [sq, big], fabrics: [navy], pieces: [fx.at(big, 0, 0, { fabricId: 'A' }), ...extra] });

  // ---------------------------------------------------------------- nothing to report
  test('checks: an empty quilt has none', () => assert.deepEqual(QC.run(fx.state({}), S0), []));
  test('checks: a fully covered, fully assigned quilt has none', () => assert.deepEqual(kinds(full()), []));

  // ---------------------------------------------------------------- fabrics and shapes
  test('checks: no fabric, and a fabric that no longer exists', () => {
    const st = fx.state({ shapes: [big, sq], fabrics: [navy], pieces: [fx.at(big, 0, 0), fx.at(sq, 0, 0, { fabricId: 'gone' })] });
    const c = find(st, 'noFabric');
    assert.equal(c.level, 'warn'); assert.equal(c.pieceIds.length, 2); assert.deepEqual(c.fabricIds, [null]); assert.equal(c.text, '2 pieces have no fabric'); });
  test('checks: missing or unreadable shape', () => { const bad = fx.custom([[0, 0], [NaN, 0], [1, 1]]);
    const st = full([{ ...fx.piece(sq), id: 'orphan', shapeId: 'nope' }]); st.shapes.push(bad); st.pieces.push({ ...fx.piece(bad), id: 'broken' });
    const c = QC.run(st, S0)[0]; assert.equal(c.kind, 'missingShape'); assert.deepEqual(c.pieceIds, ['orphan', 'broken']);
    assert.equal(c.text, '2 pieces have a missing or unreadable shape and are left out'); });

  // ---------------------------------------------------------------- stacks
  test('checks: a stacked copy is a duplicate, even turned 90°; a shifted one is not', () => {
    const a = fx.at(sq, 3, 3, { fabricId: 'A' }), b = { ...fx.at(sq, 3, 3, { fabricId: 'A' }), rotation: 90, id: 'copy' };
    const c = find(full([a, b]), 'duplicate');
    assert.deepEqual(c.pieceIds, ['copy']); assert.deepEqual(c.fabricIds, ['A']);
    assert.equal(c.text, '1 piece sits exactly on top of another piece and is counted twice');
    assert.ok(!kinds(full([a, fx.at(sq, 3.02, 3, { fabricId: 'A' })])).includes('duplicate')); });
  test('checks: three stacked copies list each extra piece once', () => {
    const c = find(full(fx.many(3, (i) => ({ ...fx.at(sq, 6, 6, { fabricId: 'A' }), id: 'c' + i }))), 'duplicate');
    assert.deepEqual(c.pieceIds, ['c1', 'c2']); assert.deepEqual(c.fabricIds, ['A']); });

  // ---------------------------------------------------------------- the canvas
  test('checks: outside the quilt by more than 0.01″', () => {
    const st = fx.state({ shapes: [sq], fabrics: [navy], pieces: [fx.at(sq, 34, 0, { fabricId: 'A' })] });
    assert.equal(find(st, 'outside').text, '1 piece reaches outside the quilt. Backing, binding and batting are sized to include it.');
    assert.ok(!kinds(fx.state({ shapes: [sq], fabrics: [navy], pieces: [fx.at(sq, 33, 33, { fabricId: 'A' })] })).includes('outside'));
    assert.ok(!kinds(fx.state({ shapes: [sq], fabrics: [navy], pieces: [fx.at(sq, 33.005, 0, { fabricId: 'A' })] })).includes('outside')); });
  test('checks: uncovered area is a floor, in whole square inches; left out when making several', () => {
    const st = fx.state({ shapes: [sq], fabrics: [navy], pieces: [fx.at(sq, 0, 0, { fabricId: 'A' })] });
    const c = find(st, 'uncovered');
    assert.equal(c.level, 'info'); assert.deepEqual(c.fabricIds, []); assert.equal(c.text, 'At least 1287 sq in of the quilt has no piece on it, so no fabric is listed for that area.');
    assert.equal(find(st, 'uncovered', { ...S0, copies: 2 }), undefined); });
  test('checks: a gap under one square inch is not reported', () => { const nearly = fx.shape('rectangle', { w: 36, h: 35.98 });   // 0.72 sq in short
    assert.equal(find(fx.state({ shapes: [nearly], fabrics: [navy], pieces: [fx.at(nearly, 0, 0, { fabricId: 'A' })] }), 'uncovered'), undefined); });
  test('checks: count only the union inside the quilt, including rotated and mirrored rectangles', () => {
    const bar = fx.shape('rectangle', { w: 6, h: 3 });
    const st = fx.state({ shapes: [bar], quilt: { width: 6, height: 6 }, pieces: [
      fx.at(bar, -1, 0), // 5 × 3 inside
      fx.piece(bar, { x: 4.5, y: 3, rotation: 90, flipX: -1 }), // 3 × 6, overlapping 2 × 3
      fx.at(bar, 8, 0), // entirely outside
    ] });
    assert.near(QC.coverage(st, 6, 6).minimumGap, 9);
    assert.ok(find(st, 'uncovered').text.startsWith('At least 9 sq in'));
    assert.equal(find(st, 'overlap').pieceIds.length, 2);
    assert.equal(find(st, 'outside').pieceIds.length, 2);
  });
  test('checks: a drawn rectangle with a straight-side midpoint counts only once', () => {
    const drawn = fx.custom([[0, 0], [1, 0], [3, 0], [3, 3], [0, 3]]);
    const st = fx.state({ shapes: [sq, drawn], pieces: [fx.at(sq, 0, 0), fx.at(drawn, 0, 0)] });
    assert.deepEqual(QC.coverage(st, 6, 3), { minimumGap: 9, uncertain: false, hasOverlap: true });
  });
  test('checks: smaller than the seam allowances', () => { const tiny = fx.shape('square', { size: 0.4 });
    const st = fx.state({ shapes: [big, tiny], fabrics: [navy], pieces: [fx.at(big, 0, 0, { fabricId: 'A' }), fx.at(tiny, 40, 40, { fabricId: 'A' })] });
    assert.equal(find(st, 'tooSmall').text, '1 piece is smaller than its seam allowances'); });

  // ---------------------------------------------------------------- shape of the result, and speed
  test('checks: every check names its fabrics as an array', () => {
    const st = fx.state({ shapes: [sq], pieces: [fx.at(sq, 34, 0), fx.at(sq, 34, 0)] });
    assert.ok(QC.run(st, S0).every((c) => Array.isArray(c.fabricIds) && Array.isArray(c.pieceIds))); });
  test.timed('checks: 14,400 squares stacked in pairs are found in under 2 s', () => { const one = fx.shape('square', { size: 1 });
    const st = fx.state({ shapes: [one], quilt: { width: 120, height: 60 }, pieces: fx.many(14400, (i) => fx.at(one, (i >> 1) % 120, Math.floor((i >> 1) / 120))) });
    const t = performance.now(); const c = find(st, 'duplicate'); assert.equal(c.pieceIds.length, 7200); assert.ok(performance.now() - t < 2000); });

  // ---------------------------------------------------------------- overlaps
  const circ = fx.shape('circle', { d: 2 }), qc = fx.shape('quarterCircle', { r: 2 }), dp = fx.shape('drunkardsPath', { size: 3, r: 2 });
  const hst = fx.shape('hst', { size: 3 }), hex = fx.shape('hexagon', { side: 2 }), q1 = fx.shape('qst', { size: 1 });
  const lone = (pieces, quilt) => fx.state({ shapes: [sq, big, circ, qc, dp, hst, hex, q1], fabrics: [navy], pieces, quilt });
  const overlap = (st) => find(st, 'overlap');
  test('checks: a triangle stack can hide missing coverage, but a full appliqué background is conclusive', () => {
    const quilt = { width: 3, height: 3 };
    const stacked = lone([fx.at(hst, 0, 0), fx.at(hst, 0, 0)], quilt);
    assert.equal(find(stacked, 'coverageUnknown').level, 'info');
    assert.equal(find(stacked, 'uncovered'), undefined, 'no unsupported area figure');
    const applique = lone([fx.at(sq, 0, 0), fx.at(circ, 0.5, 0.5)], quilt);
    assert.deepEqual(QC.coverage(applique, 3, 3), { minimumGap: 0, uncertain: false, hasOverlap: true });
    assert.ok(!kinds(applique).includes('coverageUnknown'));
  });
  test('checks: placement compares actual outlines across groups, including coincident copies', () => {
    const st = lone([
      fx.at(hst, 0, 0, { id: 'base' }),
      fx.at(hst, 0, 0, { id: 'mate', rotation: 180 }),
      fx.at(hst, 0, 0, { id: 'copy' }),
      fx.at(sq, 3, 0, { id: 'edge' }),
      fx.at(sq, 3, 0, { id: 'existing-stack' }),
      fx.at(sq, 8, 8, { id: 'missing', shapeId: 'missing' }),
    ]);
    assert.deepEqual(QC.overlapWith(st, (p) => p.id === 'copy'), {
      pieceIds: ['base'], proposedIds: ['copy'], unreadableIds: ['missing'],
    });
    assert.deepEqual(QC.overlapWith(st, (p) => p.id === 'base' || p.id === 'copy').pieceIds, [],
      'complementary triangles, touching squares and pre-existing stacks do not collide across groups');
  });
  // four quarter-square triangles filling the 1″ cell at (cx, cy); qst points are [[0,0],[1,0],[0.5,0.5]]
  const qstCell = (cx, cy) => [[0.5, 0.25, 0], [0.75, 0.5, 90], [0.5, 0.75, 180], [0.25, 0.5, 270]].map(([x, y, rotation]) => fx.piece(q1, { x: cx + x, y: cy + y, rotation }));

  test('checks: two squares one inch apart overlap', () => { const c = overlap(lone([fx.at(sq, 0, 0, { fabricId: 'A' }), fx.at(sq, 1, 1, { fabricId: 'A' })]));
    assert.equal(c.level, 'info'); assert.equal(c.pieceIds.length, 2); assert.deepEqual(c.fabricIds, ['A']);
    assert.equal(c.text, '2 pieces overlap. Appliqué on top is expected; otherwise the amounts may be high.'); });
  test('checks: a piece overlapping two others is listed once', () =>
    assert.equal(overlap(lone([fx.at(sq, 0, 0), fx.at(sq, 2, 0), fx.at(sq, 4, 0)])).pieceIds.length, 3));
  test('checks: touching along an edge or at a corner is not an overlap', () => {
    assert.equal(overlap(lone([fx.at(sq, 0, 0), fx.at(sq, 3, 0)])), undefined); assert.equal(overlap(lone([fx.at(sq, 0, 0), fx.at(sq, 3, 3)])), undefined); });
  test('checks: a hair of 0.005″ is not an overlap; 0.05″ is', () => {
    assert.equal(overlap(lone([fx.at(sq, 0, 0), fx.at(sq, 2.995, 0)])), undefined); assert.ok(overlap(lone([fx.at(sq, 0, 0), fx.at(sq, 2.95, 0)]))); });
  test('checks: pieced layouts that tile are not overlaps', () => {
    assert.equal(overlap(lone([fx.at(hst, 0, 0), fx.at(hst, 0, 0, { rotation: 180 })])), undefined);                                      // two triangles make a square
    assert.equal(overlap(lone(qstCell(0, 0))), undefined);                                                                                 // four quarter-square triangles
    assert.equal(overlap(lone([fx.piece(sq, { x: 5, y: 5, rotation: 45 }), fx.piece(sq, { x: 7.12132, y: 7.12132, rotation: 45 })])), undefined); // squares on point
    assert.equal(overlap(lone([fx.at(hex, 0, 0), fx.at(hex, 0, 3.4641), fx.at(hex, 3, 1.7321)])), undefined); });                         // hexagons
  test('checks: a quarter circle set into its drunkard\'s-path piece is not an overlap', () =>
    assert.equal(overlap(lone([fx.at(qc, 0, 0), fx.at(dp, 0, 0)])), undefined));
  test('checks: a circle appliquéd on a square is an overlap, at info level', () =>
    assert.equal(overlap(lone([fx.at(sq, 0, 0), fx.at(circ, 0.5, 0.5)])).level, 'info'));
  test('checks: a stacked copy is reported as a duplicate, not twice', () => {
    const ks = kinds(lone([fx.at(sq, 0, 0), fx.at(sq, 0, 0)])); assert.ok(ks.includes('duplicate')); assert.ok(!ks.includes('overlap'));
    const ks3 = kinds(lone(fx.many(3, () => fx.at(sq, 0, 0)))); assert.ok(ks3.includes('duplicate')); assert.ok(!ks3.includes('overlap')); });
  test('checks: return for a wide thin piece placed past 2^53 cells', () => {
    const strip = fx.custom([[0, 0], [100, 0], [100, 0.5], [0, 0.5]]);
    const st = fx.state({ shapes: [sq, strip], pieces: [fx.at(sq, 0, 0), fx.at(sq, 5, 5), fx.piece(strip, { x: 1e17, y: 3 })] });
    assert.ok(Array.isArray(QC.run(st, S0))); });
  test.timed('checks: 57,600 quarter-square triangles are checked in under 2 s', () => {
    const pieces = []; for (let y = 0; y < 120; y++) for (let x = 0; x < 120; x++) pieces.push(...qstCell(x, y));
    const st = lone(pieces, { width: 120, height: 120 }), t = performance.now(), ks = kinds(st);
    assert.ok(!ks.includes('overlap')); assert.ok(!ks.includes('duplicate')); assert.ok(performance.now() - t < 2000); });
  test.timed('checks: one big background piece under small ones does not slow the check', () => {
    const back = fx.shape('square', { size: 120 }), one = fx.shape('square', { size: 1 });
    const st = fx.state({ shapes: [back, one], quilt: { width: 120, height: 120 }, pieces: [fx.at(back, 0, 0), ...fx.many(14400, (i) => fx.at(one, i % 120, Math.floor(i / 120)))] });
    const t = performance.now(); assert.equal(overlap(st).pieceIds.length, 14401); assert.ok(performance.now() - t < 2000); });

  // ---------------------------------------------------------------- scale
  test('checks: a piece\'s scale is read by the plan\'s rule, so a damaged -2 is size 1, not too small', () => {
    const piece = fx.at(sq, 10, 10, { fabricId: 'A', scale: -2 });
    assert.equal(Q.geo.pieceScale(piece), 1); assert.ok(!kinds(full([piece])).includes('tooSmall')); });

  // ---------------------------------------------------------------- linked blocks (D3a-7)
  // Guard: the checks read pieces, and a link is no more than a field on one.
  test('checks: a repeated Nine Patch raises no check', () => {
    let made = 0;
    const nine = fx.v2(fx.nine()), uid = (prefix) => prefix + '_k' + ++made;
    const st = fx.applied(nine, Q.blocks.repeat(nine, nine.pieces.map((p) => p.id), { name: '', across: 3, down: 4 }, uid));
    assert.deepEqual([st.pieces.filter((p) => p.block).length, st.quilt.width, st.quilt.height], [108, 27, 36]);
    assert.deepEqual(QC.run(st, S0), []);
  });

  // ---------------------------------------------------------------- on point (D3c-1)
  // Guarded against the probe (docs/plans/2026-12-09-beginner-path-phase-cd-probes/d3/on-point.js): no overlap, no gap
  // and nothing outside the quilt once the blocks are turned 45° and the setting triangles fill the edges.
  test('checks: an on-point quilt raises no check', () => {
    let made = 0;
    const nine = fx.v2(fx.nine()), uid = (prefix) => prefix + '_k' + ++made;
    const st = fx.applied(nine, Q.blocks.repeat(nine, nine.pieces.map((p) => p.id), { name: '', across: 3, down: 3, setting: 'onPoint', triangleFabricId: 'navy' }, uid));
    assert.deepEqual([st.pieces.length, st.pieces.filter((p) => p.block).length, st.quilt.width, st.quilt.height], [129, 117, 38.1838, 38.1838]);
    assert.deepEqual(QC.run(st, S0), []);
  });

  // ---------------------------------------------------------------- piecing & pressing advisories (R23)
  test('checks (R23): advisories detect valence >= 6 swirl hubs, true Y-seams, and high-density seam wave without altering QC.run()', () => {
    // 1. Valence-8 interior hub (four QST cells meeting at (1, 1) -> 8 triangles around (1, 1)): triggers swirlPress, no ySeam.
    const qst8 = [...qstCell(0, 0), ...qstCell(1, 0), ...qstCell(0, 1), ...qstCell(1, 1)].map((p) => ({ ...p, fabricId: 'A' }));
    const stSwirl = lone(qst8, { width: 2, height: 2 });
    assert.deepEqual(QC.run(stSwirl, S0), [], 'default QC.run keeps 0 errors on clean QST block');
    const advSwirl = QC.advisories(stSwirl, S0);
    assert.ok(advSwirl.some((a) => a.kind === 'swirlPress' && a.level === 'info'), JSON.stringify(advSwirl));
    assert.equal(advSwirl.some((a) => a.kind === 'ySeam'), false, 'QST hub has through-running seams so it is not a Y-seam');
    assert.deepEqual(QC.run(stSwirl, S0, { advisories: true }), advSwirl);

    // Standard Nine-Patch (valence-4 interior intersections): 0 advisories.
    const nine = fx.v2(fx.nine());
    assert.deepEqual(QC.advisories(nine, S0), []);

    // 2. Three hexagons meeting at an interior 120°+120°+120° vertex: triggers ySeam.
    const stHex = lone([fx.at(hex, 0, 0, { fabricId: 'A' }), fx.at(hex, 0, 3.4641, { fabricId: 'A' }), fx.at(hex, 3, 1.7321, { fabricId: 'A' })], { width: 8, height: 8 });
    const advHex = QC.advisories(stHex, S0);
    assert.ok(advHex.some((a) => a.kind === 'ySeam' && a.pieceIds.length === 3), JSON.stringify(advHex));
    const junction = QC.advisories(stHex, { ...S0, seam: 0.375 }).find((a) => a.kind === 'ySeam');
    assert.ok(junction.text.includes('Mark where the seam lines meet, ⅜″ from both raw edges. Stop stitching at the mark'));

    // Log Cabin T-junction (two 3″ squares abutting one continuous 6″ × 3″ strip): 180° through-line -> 0 ySeam advisories.
    const bar6x3 = fx.shape('rectangle', { w: 6, h: 3 });
    const stT = fx.state({
      shapes: [sq, bar6x3],
      fabrics: [navy],
      quilt: { width: 6, height: 6 },
      pieces: [fx.at(sq, 0, 0, { fabricId: 'A' }), fx.at(sq, 3, 0, { fabricId: 'A' }), fx.at(bar6x3, 0, 3, { fabricId: 'A' })],
    });
    assert.deepEqual(QC.advisories(stT, S0), [], 'T-junction has a 180° through-running seam, never a Y-seam');

    // 3. Long unpieced 24″ border abutting 9 strips of 2.6667″ (8 perpendicular seams over 24″ = 8 seams / 24″): triggers seamWave.
    const longBorder = fx.shape('rectangle', { w: 24, h: 3 });
    const narrow = fx.shape('rectangle', { w: 8 / 3, h: 6 });
    const wavePieces = [
      fx.at(longBorder, 0, 0, { id: 'b_long', fabricId: 'A' }),
      ...fx.many(9, (i) => fx.at(narrow, (i * 8) / 3, 3, { id: 's_' + i, fabricId: 'A' })),
    ];
    const stWave = fx.state({ shapes: [longBorder, narrow], fabrics: [navy], quilt: { width: 24, height: 9 }, pieces: wavePieces });
    const advWave = QC.advisories(stWave, S0);
    assert.ok(advWave.some((a) => a.kind === 'seamWave' && a.pieceIds.includes('b_long')), JSON.stringify(advWave));

    // Same 24″ border abutting only four 6″ squares (3 perpendicular seams over 24″): 0 seamWave advisories.
    const sq6 = fx.shape('square', { size: 6 });
    const calmPieces = [
      fx.at(longBorder, 0, 0, { id: 'b_calm', fabricId: 'A' }),
      ...fx.many(4, (i) => fx.at(sq6, i * 6, 3, { id: 'q_' + i, fabricId: 'A' })),
    ];
    const stCalm = fx.state({ shapes: [longBorder, sq6], fabrics: [navy], quilt: { width: 24, height: 9 }, pieces: calmPieces });
    assert.equal(QC.advisories(stCalm, S0).some((a) => a.kind === 'seamWave'), false);
  });

  test('checks (R23 review fixes): seamWave recognizes custom borders with colinear midpoint vertices and ignores curved shapes cleanly', () => {
    const colinearBorder = fx.custom([[0, 0], [12, 0], [24, 0], [24, 3], [12, 3], [0, 3]], 'Border with midpoints');
    const narrow = fx.shape('rectangle', { w: 8 / 3, h: 6 });
    const wavePieces = [
      fx.at(colinearBorder, 0, 0, { id: 'b_mid', fabricId: 'A' }),
      ...fx.many(9, (i) => fx.at(narrow, (i * 8) / 3, 3, { id: 'm_' + i, fabricId: 'A' })),
    ];
    const stMid = fx.state({ shapes: [colinearBorder, narrow], fabrics: [navy], quilt: { width: 24, height: 9 }, pieces: wavePieces });
    const advMid = QC.advisories(stMid, S0);
    assert.ok(advMid.some((a) => a.kind === 'seamWave' && a.pieceIds.includes('b_mid')), JSON.stringify(advMid));

    const circ = fx.shape('circle', { d: 4 });
    const qc = fx.shape('quarterCircle', { r: 3 });
    const dp = fx.shape('drunkardsPath', { size: 3.5, r: 2.5 });
    const stCurved = fx.state({
      shapes: [circ, qc, dp],
      fabrics: [navy],
      quilt: { width: 12, height: 12 },
      pieces: [
        fx.at(circ, 0, 0, { id: 'c1', fabricId: 'A' }),
        fx.at(qc, 4, 0, { id: 'q1', fabricId: 'A' }),
        fx.at(dp, 8, 0, { id: 'd1', fabricId: 'A' }),
      ],
    });
    assert.deepEqual(QC.advisories(stCurved, S0), []);
  });
})();
