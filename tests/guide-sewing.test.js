/* Triangle sewing methods and partner counts. */
(function () {
  'use strict';
  const {
    shareState, CP, sampleState, rowsOf, navyQuilt, rightTriangles, wordsOf, churnSewn, pairState,
    CN, CT, sewSection, pageOf, SAME_AMOUNTS, CHURN_STEPS, hst4, sewnFirst, NOTHING_SEWN, count,
    timedPairs, mainsOf, CROSS_DETAIL, OHIO_STEPS, SAWTOOTH_STEPS, sewnRowWords,
    EIGHT_CHURN_STEPS, yd,
  } = fx.guide;


  // The sewing choice (D1.2)
  // The guide offers its Triangles list when the cut-first rows hold a triangle cut from a square that is not a triangle to trim;
  // build(state).sewing is { choice, offered }. trimmedHsts(n) n half-square triangles of 4.1″, off the ruler, so each row is
  // a triangle to trim.
  const trimmedHsts = (n) => shareState([['hst', { size: 4.1 }, n]]);
  const isOffered = (st) => CP.build(st).sewing.offered;
  test('guide: exactly the six samples with triangles cut from squares offer the Triangles list', () => {
    const offered = Object.keys(Q.sampleQuiltFiles.files).filter((slug) => isOffered(sampleState(slug)));
    assert.deepEqual(offered.sort(), ['card-trick', 'churn-dash', 'hunters-star', 'ohio-star', 'pinwheel', 'sawtooth-star']);
    assert.equal(isOffered(sampleState('nine-patch')), false);
  });
  test('guide: a quilt whose only triangles are triangles to trim is not offered the list', () => {
    const rows = rowsOf(trimmedHsts(4));
    assert.deepEqual([rows.length, rows[0].recipe.kind, rows[0].recipe.trim], [1, 'square-cut', true], 'a row of triangles to trim');
    assert.equal(isOffered(trimmedHsts(4)), false);
    const mixed = shareState([['hst', { size: 4.1 }, 4], ['hst', { size: 4 }, 4]]);
    assert.equal(isOffered(mixed), true, 'one triangle on the ruler is enough');
  });
  test('guide: a quilt with no triangle, a binding row or no piece is not offered the list', () => {
    assert.equal(isOffered(navyQuilt({ bindingFabricId: 'f1' })), false, 'squares with a binding row');
    assert.equal(isOffered(shareState([['rectangle', { w: 4, h: 2 }, 6]])), false, 'rectangles');
    assert.equal(isOffered(rightTriangles()), false, 'triangles cut with a template');
    assert.equal(isOffered(fx.state({})), false, 'an empty quilt');
  });
  test('guide: build gives the saved sewing choice with every default filled in', () => {
    assert.deepEqual(CP.build(navyQuilt()).sewing.choice, { triangles: 'cut', triangleSquares: 'twoAtATime', flyingGeese: 'fourAtATime' });
    assert.deepEqual(CP.build(navyQuilt({ sewing: { triangles: 'sew', flyingGeese: 'stitchAndFlip' } })).sewing.choice,
      { triangles: 'sew', triangleSquares: 'twoAtATime', flyingGeese: 'stitchAndFlip' });
  });
  // Guard: under cut first a kind's choice is kept for Sew first and changes no row or amount.
  test('guide: under cut first a kind\'s sewing choice changes no row of the guide', () => {
    const rowsAndAmounts = (st) => CP.build(st).fabrics.map((f) => [f.amount, f.rows.map((r) => [r.key, r.count])]);
    const base = sampleState('churn-dash'), kept = { ...base, quilt: { ...base.quilt, sewing: { triangleSquares: 'eightAtATime', flyingGeese: 'stitchAndFlip' } } };
    assert.deepEqual(rowsAndAmounts(kept), rowsAndAmounts(base));
  });

  test('guide: sew first, the Cream row reads 18 squares, cut 4⅞″, for 36 triangle squares with B Navy (finish 4″)', () => {
    assert.deepEqual(wordsOf(churnSewn(), 'fabric-cream')[3], ['18 squares, cut 4⅞″, for 36 triangle squares with B Navy (finish 4″)',
      '3 strips 4⅞″ × width of fabric. 2 strips × 8 + last strip × 2 = 18 squares; sewn first, not cut on the diagonal: see Sew first. Reserve the last strip end for A5.']);
  });
  test('guide: sew first, the Navy row names A Cream', () => {
    assert.deepEqual(wordsOf(churnSewn(), 'fabric-navy')[0], ['18 squares, cut 4⅞″, for 36 triangle squares with A Cream (finish 4″)',
      '3 strips 4⅞″ × width of fabric. 2 strips × 8 + last strip × 2 = 18 squares; sewn first, not cut on the diagonal: see Sew first. Reserve the last strip end for B2.']);
  });
  test('guide: a fabric paired with two fabrics names both, each spare by its partner', () => {
    const st = pairState([CN, CT, CN, CT, CN]);
    assert.equal(wordsOf(st, 'cream')[0][0], '3 squares, cut 4⅞″, for 6 triangle squares. Pair 2 squares with B Navy for 4 (1 spare) and 1 square with C Teal for 2 (finish 4″)');
    assert.equal(wordsOf(st, 'navy')[0][0], '2 squares, cut 4⅞″, for 4 triangle squares with A Cream, 1 spare (finish 4″)');
    assert.ok(!/spare/.test(wordsOf(st, 'cream')[0][1]), 'no spare in the detail');
    const partners = CP.build(st).fabrics[0].rows[0].sewn.partners;
    assert.deepEqual(partners.map((p) => [p.fabricId, p.letter, p.name]), [['navy', 'B', 'Navy'], ['teal', 'C', 'Teal']]);
  });
  test('guide: sew first, the row key is its own', () => {
    const cream = CP.build(churnSewn()).fabrics[0].rows.filter((r) => r.sewn);
    assert.deepEqual(cream.map((r) => r.key), ['fabric-cream|sewn|triangleSquares|twoAtATime|square|4.875x4.875|4|plain|0.25']);
  });
  test('guide: sew first, the amounts are the same and the guide says so', () => {
    const needed = (st) => [...CP.neededTextByFabric(st)];
    assert.deepEqual(needed(churnSewn()), needed(fx.sampleFile('churn-dash')));
    assert.deepEqual(needed(churnSewn()), [['fabric-cream', '2 yd'], ['fabric-navy', '¾ yd']]);
    const st = churnSewn(), guide = CP.build(st);
    assert.deepEqual(guide.sewing.changed, []);
    assert.deepEqual(guide.fabrics.map((f) => f.amount), CP.build(fx.sampleFile('churn-dash')).fabrics.map((f) => f.amount));
    assert.deepEqual(sewSection(pageOf(st)).lines, [SAME_AMOUNTS]);
  });
  test('guide: the Sew first section\'s steps for two at a time', () => {
    const section = sewSection(pageOf(churnSewn()));
    assert.equal(section.heading, 'Sew first');
    assert.deepEqual(section.groups, [CHURN_STEPS]);
    const wide = sewSection(pageOf(churnSewn({ seamAllowance: 0.375 }))).groups[0];
    assert.deepEqual(wide.steps, ['Put each A Cream 5⅜″ square on a B Navy 5⅜″ square, right sides together.', CHURN_STEPS.steps[1],
      'Sew ⅜″ from the line on both sides.', 'Cut on the line and press open: 2 triangle squares. Square up each unit to 4¾″, with the ruler\'s 45° line on the seam.']);
    const spare = sewSection(pageOf(pairState([CN, CN, CN]))).groups[0];
    assert.deepEqual([spare.heading, spare.closing], ['3 triangle squares from A Cream and B Navy, two at a time (finish 4″)', '2 pairs make 4 triangle squares; 1 is spare.']);
    const one = sewSection(pageOf(pairState([CN]))).groups[0];
    assert.deepEqual([one.heading, one.closing], ['1 triangle square from A Cream and B Navy, two at a time (finish 4″)', '1 pair makes 2 triangle squares; 1 is spare.']);
  });
  test('guide: the build gives one Sew first group per fabric pair, in the order of its first row', () => {
    const groups = CP.build(pairState([CT, CN, CT])).sewing.groups;
    assert.deepEqual(groups.map((g) => [g.set, g.way, g.finished, g.fabrics.map((f) => f.letter + ' ' + f.name), g.sewings, g.made, g.needed, g.spare]),
      [['triangleSquares', 'twoAtATime', [4], ['A Cream', 'B Navy'], 1, 2, 1, 1], ['triangleSquares', 'twoAtATime', [4], ['A Cream', 'C Teal'], 1, 2, 2, 0]]);
    assert.deepEqual(groups[0].parts, { square: { fabricId: null, cutW: 4.875, cutH: 4.875, count: 1 } });
    assert.deepEqual([groups[0].trimTo, groups[0].centre], [[4.5, 4.5], null]);
  });
  test('guide: the section counts the triangles still cut first', () => {
    const st = (({ pieces, ...rest }) => ({ ...rest, pieces: pieces.filter((p) => p.id !== 'piece-0008')
      .map((p) => (p.id === 'piece-0006' ? { ...p, fabricId: 'fabric-cream' } : p.id === 'piece-0007' ? { ...p, fabricId: null } : p)) }))(churnSewn());
    assert.deepEqual(CP.build(st).sewing.stillCut, { meetNone: 4, noFabric: 1, toTrim: 0 });
    assert.equal(sewSection(pageOf(st)).lines[1], '5 triangles are still cut from squares: 4 have no partner to sew first with, 1 has no fabric yet.');
    assert.deepEqual(CP.build({ ...st, quilt: { ...st.quilt, copies: 2 } }).sewing.stillCut, { meetNone: 8, noFabric: 2, toTrim: 0 }, 'times Make');
  });
  test('guide: one still cut first reads in the singular', () => {
    const st = pairState([CN], [fx.at(hst4, 20, 20)]);
    assert.deepEqual(sewSection(pageOf(st)).lines, [SAME_AMOUNTS, '1 triangle is still cut from a square: it has no fabric yet.']);
  });
  test('guide: triangles to trim are counted as still cut', () => {
    const toTrim = fx.shape('hst', { size: 4.1 });
    const st = sewnFirst(fx.state({ shapes: [hst4, toTrim], fabrics: [fx.fabric('Navy', 'f1')],
      pieces: [fx.at(toTrim, 0, 0, { fabricId: 'f1' }), fx.at(toTrim, 10, 0, { fabricId: 'f1' }), fx.at(hst4, 20, 0, { fabricId: 'f1' })] }));
    assert.deepEqual(sewSection(pageOf(st)).lines, [NOTHING_SEWN, '3 triangles are still cut from squares: 1 has no partner to sew first with, 2 are triangles to trim.']);
  });
  test('guide: nothing found says so', () => {
    const st = sewnFirst(fx.state({ shapes: [hst4], fabrics: [fx.fabric('Cream', 'cream'), fx.fabric('Navy', 'navy')],
      pieces: [fx.at(hst4, 0, 0, { fabricId: 'cream' }), fx.at(hst4, 0, 0, { fabricId: 'navy' })] }));
    assert.deepEqual(sewSection(pageOf(st)), { heading: 'Sew first', lines: [NOTHING_SEWN, '2 triangles are still cut from squares: they have no partner to sew first with.'], groups: [] });
  });
  test('guide: the cut-first plan beside sew first keeps the binding', () => {
    const sewing = CP.build(churnSewn({ bindingFabricId: 'fabric-navy' })).sewing;
    assert.deepEqual([sewing.changed, sewing.offered], [[], true]);
  });
  test('guide: an amount sewing first changes is named with both figures', () => {
    // One pair at 20″: sewn first, Navy also pairs with Teal, so each pair takes its own 20⅞″ square where cutting first
    // cuts Navy's two triangles from one.
    const big = fx.shape('hst', { size: 20 });
    const st = sewnFirst(fx.state({ shapes: [big], fabrics: fx.sewingFabrics(), quilt: { width: 40, height: 20 },
      pieces: [fx.at(big, 0, 0, { fabricId: 'cream' }), fx.at(big, 0, 0, { rotation: 180, fabricId: 'navy' }),
        fx.at(big, 20, 0, { fabricId: 'navy' }), fx.at(big, 20, 0, { rotation: 180, fabricId: 'teal' })] }));
    const sewnNavy = CP.neededTextByFabric(st).get('navy'), cutNavy = CP.neededTextByFabric(sewnFirst(st, { triangles: 'cut' })).get('navy');
    assert.deepEqual([sewnNavy, cutNavy], ['1⅜ yd', '¾ yd']);
    assert.deepEqual(CP.build(st).sewing.changed, [{ letter: 'B', name: 'Navy', neededSewn: '1⅜ yd', neededCutFirst: '¾ yd' }]);
    assert.equal(sewSection(pageOf(st)).lines[0], 'Sewing first changes these amounts: B Navy 1⅜ yd (¾ yd cutting first).');
  });
  test('guide: a tick on the cut-first row comes back when cut first is chosen again', () => {
    const st = fx.sampleFile('churn-dash'), guide = CP.build(st), row = guide.fabrics[0].rows[3];
    assert.equal(row.recipe.kind, 'square-cut');
    const ticked = { ...st, quilt: { ...st.quilt, cutDone: CP.cutDoneAfter(st, guide, { key: row.key, count: row.tick.count }).cutDone } };
    const sewnRows = CP.build(sewnFirst(ticked)).fabrics[0].rows;
    assert.ok(!sewnRows.some((r) => r.key === row.key), 'the triangle row is gone');
    assert.deepEqual(sewnRows.filter((r) => r.sewn).map((r) => r.tick.ticked), [false]);
    assert.equal(CP.build(sewnFirst(ticked, { triangles: 'cut' })).fabrics[0].rows[3].tick.ticked, true);
  });
  test('guide: print holds the Sew first section after the fabric sections', () => {
    const st = churnSewn(), html = CP.guideHtml(CP.build(st), st, () => '', { print: true });
    assert.ok(html.indexOf('<section class="cg-sew"') > html.lastIndexOf('<section class="cg-fabric"'), 'after the fabric sections');
    assert.deepEqual(sewSection(html).groups, [CHURN_STEPS]);
    const screen = pageOf(st);
    assert.ok(screen.indexOf('<section class="cg-sew"') > screen.lastIndexOf('<section class="cg-fabric"'), 'on screen too');
  });
  // Guards: the section is drawn only under sew first, for a quilt with a triangle cut from a square.
  test('guide: no Sew first section under cut first', () => assert.equal(sewSection(pageOf(fx.sampleFile('churn-dash'))), null));
  test('guide: an empty quilt under sew first shows no Sew first section', () => {
    const html = pageOf(sewnFirst(fx.state({})));
    assert.deepEqual([sewSection(html), count(html, 'cg-empty')], [null, 1]);
  });
  test('guide: a quilt with no triangle under sew first shows no Sew first section', () => {
    const st = sewnFirst(fx.sampleFile('nine-patch'));
    assert.deepEqual([sewSection(pageOf(st)), sewSection(CP.guideHtml(CP.build(st), st, () => '', { print: true }))], [null, null]);
  });
  test('guide: a fabric bought as charm squares needs as many squares sewing first as cutting first', () => {
    const charm = (st) => ({ ...st, fabrics: st.fabrics.map((f) => (f.id === 'fabric-navy' ? { ...f, boughtAs: 'charm' } : f)) });
    const navyAmount = (st) => CP.build(st).fabrics.find((f) => f.fabricId === 'fabric-navy').amount;
    assert.deepEqual(navyAmount(charm(churnSewn())), navyAmount(charm(fx.sampleFile('churn-dash'))));
  });
  test('guide: a sewn row\'s strip picture draws squares, not diagonals', () => {
    const guide = CP.build(churnSewn()), navy = guide.fabrics[1].rows[0], svg = CP.stripSvg(navy, 40);
    assert.ok(navy.sewn, 'the Navy sewn row');
    assert.deepEqual(['cg-cut', 'cg-give', 'cg-trim', 'cg-diag'].map((c) => svg.includes('class="' + c + '"')), [true, true, true, false]);
  });
  test.timed('side panel: fabric amounts for 57,600 triangles sewn first', () => {
    const st = timedPairs();
    const needed = test.measure('neededTextByFabric', () => CP.neededTextByFabric(st));
    assert.equal(needed.size, 2);
  });
  test.timed('side panel: fabric amounts for 57,600 triangles when asked again with nothing changed', () => {
    const st = timedPairs();
    CP.neededTextByFabric(st);
    const needed = test.measure('neededTextByFabric', () => CP.neededTextByFabric(st));
    assert.equal(needed.size, 2);
  });

  // Hourglass squares and geese (D1.4)
  // rowState(row, pairs) fx.hourglassRow's or fx.geeseRow's pieces in Cream, Navy and Teal (ids cream, navy, teal), sewn
  // first; mainsOf(state, fabricId) the main words of that fabric's rows; OHIO_STEPS and SAWTOOTH_STEPS each sample's
  // Sew first block at ¼″.
  const rowState = (row, pairs) => sewnFirst(fx.state({ ...row(pairs), fabrics: fx.sewingFabrics(),
    quilt: { width: 240, height: 6 } }));
  const times = (n, pair) => fx.many(n, () => pair);

  test('guide: sew first, Ohio Star\'s rows read 18 squares, cut 5¼″, for 36 hourglass squares', () => {
    const st = sewnFirst(fx.sampleFile('ohio-star'));
    assert.equal(mainsOf(st, 'fabric-cream')[3], '18 squares, cut 5¼″, for 36 hourglass squares with B Navy (finish 4″)');
    assert.equal(mainsOf(st, 'fabric-navy')[0], '18 squares, cut 5¼″, for 36 hourglass squares with A Cream (finish 4″)');
    assert.ok(CROSS_DETAIL.test(wordsOf(st, 'fabric-navy')[0][1]), 'the detail sends the quilter to Sew first');
  });
  test('guide: sew first, Sawtooth Star\'s goose row and side row', () => {
    const st = sewnFirst(fx.sampleFile('sawtooth-star'));
    assert.equal(mainsOf(st, 'fabric-cream')[3], '9 squares, cut 7¼″, for 36 flying geese with side triangles of B Navy (finish 6″ × 3″)');
    assert.equal(mainsOf(st, 'fabric-navy')[1], '36 squares, cut 3⅞″, for the side triangles of 36 flying geese in A Cream (finish 6″ × 3″)');
    for (const fabricId of ['fabric-cream', 'fabric-navy']) assert.ok(wordsOf(st, fabricId).some(([, detail]) => CROSS_DETAIL.test(detail)), fabricId);
  });
  test('guide: hourglass squares with several partners name each, its spare by it', () => {
    const many = rowState(fx.hourglassRow, [...times(36, CN), ...times(24, CT)]);
    assert.deepEqual(mainsOf(many, 'cream'), ['30 squares, cut 5¼″, for 60 hourglass squares: 36 with B Navy, 24 with C Teal (finish 4″)']);
    const odd = rowState(fx.hourglassRow, [...times(3, CN), ...times(2, CT)]);
    assert.deepEqual(mainsOf(odd, 'cream'), ['3 squares, cut 5¼″, for 6 hourglass squares: 4 with B Navy (1 spare), 2 with C Teal (finish 4″)']);
    assert.deepEqual(mainsOf(odd, 'navy'), ['2 squares, cut 5¼″, for 4 hourglass squares with A Cream, 1 spare (finish 4″)']);
  });
  test('guide: a goose fabric with two side fabrics names both', () => {
    const st = rowState(fx.geeseRow, [...times(24, CN), ...times(16, CT)]);
    assert.deepEqual(mainsOf(st, 'cream'), ['10 squares, cut 7¼″, for 40 flying geese: 24 with side triangles of B Navy, 16 with side triangles of C Teal (finish 6″ × 3″)']);
    assert.deepEqual(mainsOf(st, 'teal'), ['16 squares, cut 3⅞″, for the side triangles of 16 flying geese in A Cream (finish 6″ × 3″)']);
  });
  test('guide: a side fabric for two goose fabrics names both, each spare by it', () => {
    const NC = ['navy', 'cream'], TC = ['teal', 'cream'];
    const st = rowState(fx.geeseRow, [...times(24, NC), ...times(16, TC)]);
    assert.deepEqual(mainsOf(st, 'cream'), ['40 squares, cut 3⅞″, for the side triangles of 40 flying geese: 24 in B Navy, 16 in C Teal (finish 6″ × 3″)']);
    const odd = rowState(fx.geeseRow, [...times(5, NC), ...times(3, TC)]);
    assert.deepEqual(mainsOf(odd, 'cream'), ['12 squares, cut 3⅞″, for the side triangles of 12 flying geese: 8 in B Navy (3 spare), 4 in C Teal (1 spare) (finish 6″ × 3″)']);
    assert.deepEqual(mainsOf(odd, 'navy'), ['2 squares, cut 7¼″, for 8 flying geese with side triangles of A Cream, 3 spare (finish 6″ × 3″)']);
    // Guards: a goose fabric whose two side fabrics each leave a spare, and a side row with one partner and a spare.
    const oddGoose = rowState(fx.geeseRow, [...times(5, CN), ...times(3, CT)]);
    assert.deepEqual(mainsOf(oddGoose, 'cream'), ['3 squares, cut 7¼″, for 12 flying geese: 8 with side triangles of B Navy (3 spare), 4 with side triangles of C Teal (1 spare) (finish 6″ × 3″)']);
    assert.deepEqual(mainsOf(oddGoose, 'navy'), ['8 squares, cut 3⅞″, for the side triangles of 8 flying geese in A Cream, 3 spare (finish 6″ × 3″)']);
  });
  test('guide: the Sew first section\'s steps for hourglass squares and for geese four at a time', () => {
    assert.deepEqual(sewSection(pageOf(sewnFirst(fx.sampleFile('ohio-star')))).groups, [OHIO_STEPS]);
    assert.deepEqual(sewSection(pageOf(sewnFirst(fx.sampleFile('sawtooth-star')))).groups, [SAWTOOTH_STEPS]);
  });
  test('guide: the geese steps say "a" or "an" as the fabric\'s letter is said', () => {
    const goose = sewSection(pageOf(rowState(fx.geeseRow, times(4, ['navy', 'cream'])))).groups[0];
    assert.deepEqual([goose.heading, goose.steps[0], goose.closing], ['4 flying geese, B Navy with side triangles of A Cream, four at a time (finish 6″ × 3″)',
      'Put two A Cream 3⅞″ squares on a B Navy 7¼″ square, right sides together, in opposite corners; they overlap in the middle.', '1 large square makes 4 flying geese.']);
    assert.equal(goose.steps[2], 'Press the small triangles open. Put an A Cream 3⅞″ square on the corner of each large triangle, right sides together.');
  });
  test('guide: Ohio Star and Sawtooth Star sewn first keep their amounts, and say so', () => {
    for (const slug of ['ohio-star', 'sawtooth-star']) {
      const cutFirst = fx.sampleFile(slug), st = sewnFirst(fx.sampleFile(slug));
      assert.deepEqual([...CP.neededTextByFabric(st)], [...CP.neededTextByFabric(cutFirst)], slug);
      assert.deepEqual(CP.build(st).sewing.changed, [], slug);
      assert.deepEqual(sewSection(pageOf(st)).lines, [SAME_AMOUNTS], slug);
    }
  });

  // Eight at a time (D1.6)
  // EIGHT the choice to sew first with triangle squares eight at a time; churnTriangles() Churn Dash with its 72 half-square
  // triangles alone; sewnRowWords(state, fabricId) the main text of that fabric's sewn rows.
  const EIGHT = { triangles: 'sew', triangleSquares: 'eightAtATime' };
  const churnTriangles = () => { const st = fx.sampleFile('churn-dash');
    return { ...st, pieces: st.pieces.filter((p) => p.shapeId === 'shape-half-square-triangle-4') }; };
  test.each('four at a time: Churn Dash bias warning, starting cuts and square-up target in both guides', [
    { label: 'sew first', triangles: 'sew', side: 6.875 },
    { label: 'sew and trim', triangles: 'sewAndTrim', side: 7.125 },
  ], ({ triangles, side }) => {
    const state = sewnFirst(fx.sampleFile('churn-dash'), { triangles, triangleSquares: 'fourAtATime' });
    const guide = CP.build(state), g = guide.sewing.groups[0];
    assert.deepEqual([g.needed, g.sewings, g.made, g.spare, g.parts.square.cutW], [36, 9, 36, 0, side]);
    for (const fabric of guide.fabrics) {
      const row = fabric.rows.find((r) => r.sewn);
      assert.deepEqual([row.cuts, row.recipe.cutW, row.key.includes('|triangleSquares|fourAtATime|')], [9, side, true]);
    }
    for (const print of [false, true]) {
      const html = CP.guideHtml(guide, state, () => '', { print });
      assert.ok(html.includes('Sew ¼″ inside all four edges') && html.includes('both diagonals'));
      assert.ok(html.includes('on the bias') && html.includes('Square up each unit to 4½″'));
      assert.ok(!html.includes('Compare the alternatives'));
    }
  });

  test('method comparison counts copies once, rounds up whole pairs and keeps the selected method', () => {
    const state = sewnFirst(pairState(Array(3).fill(CN)), { triangles: 'sew', triangleSquares: 'fourAtATime' });
    const guide = CP.build({ ...state, quilt: { ...state.quilt, copies: 3 } });
    const ways = Q.cutPlan.sewingAlternatives(guide.sewing.groups[0], guide.settings, guide.sewing.choice);
    assert.deepEqual(ways.map((w) => [w.value, w.sewings, w.spare, w.selected]), [
      ['twoAtATime', 5, 1, false], ['fourAtATime', 3, 3, true], ['eightAtATime', 2, 7, false], ['oneAtATime', 9, 0, false],
    ]);
    const html = Q.cuttingViews.methodComparisonHtml(guide);
    assert.ok(html.includes('3 squares at 6⅞″ per fabric') && html.includes('Four at a time (bias edges)'));
  });

  test('method comparison distinguishes geese from triangle squares and keeps both cut shapes', () => {
    const guide = CP.build(sewnFirst(fx.sampleFile('sawtooth-star')));
    const html = Q.cuttingViews.methodComparisonHtml(guide);
    assert.ok(html.includes('7¼″') && html.includes('3⅞″') && html.includes('6½″ × 3½″'));
    assert.ok(html.includes('Stitch and flip') && !html.includes('bias edges'));
  });

  test('guide: eight at a time, each fabric\'s row reads 5 squares, cut 9¾″, for 40 triangle squares with its partner, 4 spare (finish 4″)', () => {
    const st = sewnFirst(fx.sampleFile('churn-dash'), EIGHT);
    assert.deepEqual(sewnRowWords(st, 'fabric-cream'), ['5 squares, cut 9¾″, for 40 triangle squares with B Navy, 4 spare (finish 4″)']);
    assert.deepEqual(sewnRowWords(st, 'fabric-navy'), ['5 squares, cut 9¾″, for 40 triangle squares with A Cream, 4 spare (finish 4″)']);
    const detail = CP.rowText(CP.build(st).fabrics[0].rows.find((r) => r.sewn), CP.build(st).settings).detail;
    assert.ok(detail.includes('sewn first, not cut on the diagonal: see Sew first'), detail);
    assert.ok(!/spare/.test(detail), 'the spare is said in the main text only');
  });
  test('guide: eight at a time, the row key is its own', () => {
    assert.deepEqual(CP.build(sewnFirst(fx.sampleFile('churn-dash'), EIGHT)).fabrics[0].rows.filter((r) => r.sewn).map((r) => r.key),
      ['fabric-cream|sewn|triangleSquares|eightAtATime|square|9.75x9.75|4|plain|0.25']);
  });
  test('guide: the Sew first section\'s steps for eight at a time', () => {
    const section = sewSection(pageOf(sewnFirst(fx.sampleFile('churn-dash'), EIGHT)));
    assert.deepEqual(section.groups, [EIGHT_CHURN_STEPS]);
    const wide = sewSection(pageOf(sewnFirst(churnSewn({ seamAllowance: 0.375 }), EIGHT))).groups[0];
    assert.deepEqual(wide.steps, ['Put each A Cream 10⅝″ square on a B Navy 10⅝″ square, right sides together.', EIGHT_CHURN_STEPS.steps[1],
      'Sew ⅜″ from both lines on both sides.', 'Cut the square in half across and down, then on both lines, and press open: 8 triangle squares. Square up each unit to 4¾″, with the ruler\'s 45° line on the seam.']);
    const exact = sewSection(pageOf(sewnFirst(pairState(Array(8).fill(CN)), EIGHT))).groups[0];
    assert.deepEqual([exact.heading, exact.closing], ['8 triangle squares from A Cream and B Navy, eight at a time (finish 4″)', '1 pair makes 8 triangle squares.']);
  });
  test('guide: eight at a time changes the amounts of Churn Dash\'s triangles alone and says which', () => {
    const st = sewnFirst(churnTriangles(), EIGHT), needed = (state) => [...CP.neededTextByFabric(state)];
    assert.deepEqual(needed(sewnFirst(churnTriangles(), { triangles: 'cut' })), [['fabric-cream', '½ yd'], ['fabric-navy', '½ yd']]);
    assert.deepEqual(needed(st), [['fabric-cream', '⅝ yd'], ['fabric-navy', '⅝ yd']]);
    assert.deepEqual(CP.build(st).sewing.changed, [{ letter: 'A', name: 'Cream', neededSewn: '⅝ yd', neededCutFirst: '½ yd' },
      { letter: 'B', name: 'Navy', neededSewn: '⅝ yd', neededCutFirst: '½ yd' }]);
    assert.equal(sewSection(pageOf(st)).lines[0], 'Sewing first changes these amounts: A Cream ⅝ yd (½ yd cutting first), B Navy ⅝ yd (½ yd cutting first).');
    assert.deepEqual(CP.build(sewnFirst(churnTriangles())).sewing.changed, [], 'two at a time changes none');
  });
  test('guide: unchanged yardage can still change the purchase for Churn Dash', () => {
    const st = sewnFirst(fx.sampleFile('churn-dash'), EIGHT);
    const state = { ...st, quilt: { ...st.quilt, onHand: { 'fabric-navy': yd(0.125) } } };
    const guide = CP.build(state);
    assert.deepEqual(guide.sewing.changed, [{ letter: 'B', name: 'Navy', buySewn: '¾ yd', buyCutFirst: '⅝ yd' }]);
    for (const print of [false, true]) {
      const html = CP.guideHtml(guide, state, () => '', { print });
      assert.ok(html.includes('B Navy buy ¾ yd (⅝ yd cutting first)'));
      assert.ok(!html.includes(SAME_AMOUNTS));
    }
  });
  test('guide: eight at a time on the whole Churn Dash keeps its amounts once strips are shared, and says so', () => {
    const st = sewnFirst(fx.sampleFile('churn-dash'), EIGHT), needed = (state) => [...CP.neededTextByFabric(state)];
    assert.deepEqual(sewnRowWords(st, 'fabric-cream').length, 1, 'cut as eight at a time cuts');
    assert.equal(CP.build(st).fabrics[0].rows.find((r) => r.sewn).recipe.cutW, 9.75);
    assert.deepEqual(needed(st), [['fabric-cream', '2 yd'], ['fabric-navy', '¾ yd']]);
    assert.deepEqual(needed(st), needed(fx.sampleFile('churn-dash')));
    assert.deepEqual(CP.build(st).sewing.changed, []);
    assert.deepEqual(sewSection(pageOf(st)).lines, [SAME_AMOUNTS]);
  });
  // Guard: a kind's choice changes the rows of its own kind only, so a quilt with no triangle square reads the same either way.
  test('guide: the triangle squares choice changes nothing in a quilt with no triangle square', () => {
    const rowsAndAmounts = (st) => CP.build(st).fabrics.map((f) => [f.amount, f.rows.map((r) => [r.key, r.count])]);
    for (const slug of ['sawtooth-star', 'ohio-star']) {
      const st = fx.sampleFile(slug);
      assert.deepEqual(rowsAndAmounts(sewnFirst(st, EIGHT)), rowsAndAmounts(sewnFirst(st)), slug);
    }
  });

  // The pair of squares' first step (D1 fixes)
  test('guide: the triangle squares steps say "an" before a fabric whose letter is said with a vowel', () => {
    // A fabric's letter is given among the fabrics in use, so four squares hold B to E.
    const names = ['Cream', 'Navy', 'Teal', 'Gold', 'Rose', 'Multi'], square = fx.shape('square', { size: 4 });
    const fabrics = names.map((name) => fx.fabric(name, name.toLowerCase()));
    const squares = names.slice(1, 5).map((name, i) => fx.at(square, 4 + i * 4, 0, { fabricId: name.toLowerCase() }));
    const st = fx.state({ shapes: [hst4, square], fabrics, quilt: { width: 20, height: 4 },
      pieces: [fx.at(hst4, 0, 0, { fabricId: 'cream' }), fx.at(hst4, 0, 0, { rotation: 180, fabricId: 'multi' }), ...squares] });
    const firstStep = (sewing) => sewSection(pageOf(sewnFirst(st, sewing))).groups[0].steps[0];
    assert.equal(firstStep({ triangles: 'sew' }), 'Put each A Cream 4⅞″ square on an F Multi 4⅞″ square, right sides together.');
    assert.equal(firstStep(EIGHT), 'Put each A Cream 9¾″ square on an F Multi 9¾″ square, right sides together.');
  });
})();
