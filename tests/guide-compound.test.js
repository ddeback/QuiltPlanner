/* Stitch-and-flip bases, corners and three-fabric hourglasses. */
(function () {
  'use strict';
  const {
    sawtoothFlip, sewnRowWords, CP, sewnFirst, sewSection, pageOf, SAWTOOTH_FLIP_STEPS,
    cornersState, baseAt, MM, SNOWBALL, THREE_CORNERS, RECTANGLE, ONE_CORNER, wordsOf, OHIO_THREE,
    CROSS_DETAIL, ohioThree, TEAL_FOR_NAVY, GOLD_FOR_NAVY, threeGroupOf, THREE_STEPS,
    SAME_AMOUNTS,
  } = fx.guide;

  const cornerSteps = (cornerSquare, baseCut, rest) => ['Draw a line from corner to corner on the back of each ' + cornerSquare + ' square.',
    'Put one on a corner of ' + baseCut + ', right sides together, the line across the corner, and sew on the line.',
    'Trim away the corner, leaving ¼″ past the seam, and press the triangle open.', ...rest];

  test('guide: stitch and flip, Sawtooth Star\'s goose row is rectangles and its side row squares', () => {
    const st = sawtoothFlip();
    assert.deepEqual(sewnRowWords(st, 'fabric-cream'), ['36 rectangles, cut 6½″ × 3½″, for 36 flying geese with side triangles of B Navy (finish 6″ × 3″)']);
    assert.deepEqual(sewnRowWords(st, 'fabric-navy'), ['72 squares, cut 3½″, for the side triangles of 36 flying geese in A Cream (finish 6″ × 3″)']);
    const guide = CP.build(st), details = guide.fabrics.flatMap((f) => f.rows.filter((r) => r.sewn).map((r) => CP.rowText(r, guide.settings).detail));
    assert.equal(details.length, 2);
    for (const detail of details) assert.ok(detail.includes('sewn first: see Sew first') && !detail.includes('not cut on the diagonal'), detail);
  });
  test('guide: stitch and flip changes Sawtooth Star\'s amounts and says which', () => {
    const needed = (state) => [...CP.neededTextByFabric(state)];
    assert.deepEqual(needed(sewnFirst(fx.sampleFile('sawtooth-star'), { triangles: 'cut' })), [['fabric-cream', '1⅞ yd'], ['fabric-navy', '⅞ yd']]);
    const st = sawtoothFlip();
    assert.deepEqual(CP.build(st).sewing.changed, [{ letter: 'A', name: 'Cream', neededSewn: '2⅛ yd', neededCutFirst: '1⅞ yd' },
      { letter: 'B', name: 'Navy', neededSewn: '1¼ yd', neededCutFirst: '⅞ yd' }]);
    assert.equal(sewSection(pageOf(st)).lines[0], 'Sewing first changes these amounts: A Cream 2⅛ yd (1⅞ yd cutting first), B Navy 1¼ yd (⅞ yd cutting first).');
  });
  test('guide: the side panel\'s amounts follow the sewing choice', () => {
    const st = sawtoothFlip(), changed = CP.build(st).sewing.changed;
    assert.deepEqual([...CP.neededTextByFabric(st)], [['fabric-cream', '2⅛ yd'], ['fabric-navy', '1¼ yd']]);
    assert.deepEqual([...CP.neededTextByFabric(st).values()], changed.map((c) => c.neededSewn), 'the guide\'s NEEDED');
  });
  test('guide: the Sew first section\'s steps for geese stitch and flip', () => {
    assert.deepEqual(sewSection(pageOf(sawtoothFlip())).groups, [SAWTOOTH_FLIP_STEPS]);
    const wide = sewSection(pageOf(sawtoothFlip({ seamAllowance: 0.375 }))).groups[0].steps;
    assert.deepEqual([wide[0], wide[2], wide[3]], ['Draw a line from corner to corner on the back of each B Navy 3¾″ square.',
      'Trim away the corner, leaving ⅜″ past the seam, and press the triangle open.',
      'Do the same with a second square on the right end, its line running from the bottom right corner up to the top edge, so the two lines cross ⅜″ below the top edge, at the middle: 1 flying goose, 6¾″ × 3¾″ with its seam allowance.']);
  });
  test('guide: the Sew first section\'s steps for corners, with 4, 3, 2 and 1 corners, each trimmed and pressed before the next', () => {
    const groups = (b) => sewSection(pageOf(cornersState([baseAt(b, 0, MM)]))).groups;
    assert.deepEqual(groups(SNOWBALL), [{ heading: '1 square of A Midnight with 4 corners of B Monochrome, stitch and flip (finish 10″)',
      steps: cornerSteps('B Monochrome 3″', 'a 10½″ square', ['Do the same on its other 3 corners, one at a time.']), closing: '1 square takes 4 corner squares.' }]);
    assert.deepEqual(groups(THREE_CORNERS), [{ heading: '1 square of A Midnight with 3 corners of B Monochrome, stitch and flip (finish 10″)',
      steps: cornerSteps('B Monochrome 3″', 'a 10½″ square', ['Do the same on its other 2 corners, one at a time.']), closing: '1 square takes 3 corner squares.' }]);
    assert.deepEqual(groups(RECTANGLE), [{ heading: '1 rectangle of A Midnight with 2 corners of B Monochrome, stitch and flip (finish 10″ × 6″)',
      steps: cornerSteps('B Monochrome 3″', 'a 10½″ × 6½″ rectangle', ['Do the same on its other corner.']), closing: '1 rectangle takes 2 corner squares.' }]);
    assert.deepEqual(groups(ONE_CORNER), [{ heading: '1 square of A Midnight with 1 corner of B Monochrome, stitch and flip (finish 10″)',
      steps: cornerSteps('B Monochrome 3″', 'a 10½″ square', []), closing: '1 square takes 1 corner square.' }]);
  });
  // snowballOf(size, leg) a snowball of side size with four corners of leg, in Midnight with Monochrome corners.
  const snowballOf = (size, leg) => fx.cornered([[leg, 0], [size - leg, 0], [size, leg], [size, size - leg], [size - leg, size], [leg, size], [0, size - leg], [0, leg]], 0,
    [[0, 0, 0], [size - leg, 0, 90], [size - leg, size - leg, 180], [0, size - leg, 270]], MM, leg);
  test('guide: a corner step says "an" before a size said with a vowel', () => {
    const secondStep = (size, leg) => sewSection(pageOf(cornersState([snowballOf(size, leg)], undefined, { width: 120, height: 120 }))).groups[0].steps[1];
    assert.equal(secondStep(8, 2), 'Put one on a corner of an 8½″ square, right sides together, the line across the corner, and sew on the line.');
    // Guards (after review): eleven and eighteen are said with a vowel, a hundred and ten is not.
    assert.deepEqual([[10.5, 0.5], [17.5, 2.5], [109.5, 2.5]].map(([size, leg]) => secondStep(size, leg).split(', ')[0]),
      ['Put one on a corner of an 11″ square', 'Put one on a corner of an 18″ square', 'Put one on a corner of a 110″ square']);
  });
  // Guard (after review): nothing of corners is cut on the diagonal after sewing.
  test('guide: a base row and a corner row send the quilter to Sew first, never to a diagonal', () => {
    const st = cornersState([baseAt(SNOWBALL, 0, MM)]);
    for (const fabricId of MM) {
      const details = wordsOf(st, fabricId).map(([, detail]) => detail);
      assert.equal(details.length, 1, fabricId);
      assert.ok(details[0].includes('sewn first: see Sew first') && !details[0].includes('not cut on the diagonal'), details[0]);
    }
  });
  test('guide: a corner row names the letters of several base fabrics', () => {
    const st = cornersState([baseAt(SNOWBALL, 0, ['midnight', 'mono']), baseAt(SNOWBALL, 12, ['blue', 'mono']), baseAt(SNOWBALL, 24, ['teal', 'mono'])]);
    assert.deepEqual(sewnRowWords(st, 'mono'), ['12 squares, cut 3″, for the corners sewn on 3 squares of A, B and C (finish 2½″ on the short sides)']);
    assert.deepEqual(sewnRowWords(st, 'midnight'), ['1 square, cut 10½″, with 4 corners of D Monochrome sewn on (finish 10″)']);
  });
  test('guide: corners of one fabric on squares of several fabrics are one Sew first block', () => {
    const st = cornersState([baseAt(SNOWBALL, 0, ['midnight', 'mono']), baseAt(SNOWBALL, 12, ['blue', 'mono'])]);
    const groups = CP.build(st).sewing.groups;
    assert.deepEqual(groups.map((g) => [g.set, g.way, g.finished, g.fabrics.map((f) => f.letter + ' ' + f.name), g.sewings, g.needed, g.parts.base.fabricId, g.parts.corner.count]),
      [['corners', 'stitchAndFlip', [10], ['C Monochrome', 'A Midnight', 'B Blue'], 2, 2, null, 4]]);
    const section = sewSection(pageOf(st)).groups;
    assert.deepEqual(section.map((g) => [g.heading, g.closing]), [['2 squares of A and B, each with 4 corners of C Monochrome, stitch and flip (finish 10″)', '2 squares take 8 corner squares.']]);
    assert.ok(section[0].steps.every((step) => !/Midnight|Blue/.test(step)), 'the steps name no base fabric');
    assert.deepEqual(sewnRowWords(st, 'mono'), ['8 squares, cut 3″, for the corners sewn on 2 squares of A and B (finish 2½″ on the short sides)']);
    const one = CP.build(cornersState([baseAt(SNOWBALL, 0, MM)])).sewing.groups[0];
    assert.equal(one.parts.base.fabricId, 'midnight', 'one base fabric: the base part names it');
  });
  test('guide: a base row of several bases says each', () => {
    const st = cornersState([baseAt(SNOWBALL, 0, MM), baseAt(SNOWBALL, 12, MM)]);
    assert.deepEqual(sewnRowWords(st, 'midnight'), ['2 squares, cut 10½″, each with 4 corners of B Monochrome sewn on (finish 10″)']);
    assert.deepEqual(sewSection(pageOf(st)).groups.map((g) => g.heading), ['2 squares of A Midnight, each with 4 corners of B Monochrome, stitch and flip (finish 10″)']);
    assert.deepEqual(sewnRowWords(st, 'mono'), ['8 squares, cut 3″, for the corners sewn on 2 squares of A Midnight (finish 2½″ on the short sides)']);
  });
  test('guide: a corner row on squares and a rectangle names both', () => {
    const st = cornersState([baseAt(SNOWBALL, 0, MM), baseAt(RECTANGLE, 12, MM)]);
    assert.deepEqual(sewnRowWords(st, 'mono'), ['6 squares, cut 3″, for the corners sewn on 1 square and 1 rectangle of A Midnight (finish 2½″ on the short sides)']);
  });
  test('guide: two base rows of one fabric and cut with different corners have different keys, and two blocks', () => {
    const st = cornersState([baseAt(SNOWBALL, 0, MM), baseAt(ONE_CORNER, 12, MM)]), guide = CP.build(st);
    const bases = guide.fabrics[0].rows.filter((r) => r.sewn);
    // Rows of one fabric and cut come in the order of their keys, which name the number of corners.
    assert.deepEqual(bases.map((r) => CP.rowText(r, guide.settings).main), ['1 square, cut 10½″, with 1 corner of B Monochrome sewn on (finish 10″)',
      '1 square, cut 10½″, with 4 corners of B Monochrome sewn on (finish 10″)']);
    assert.ok(bases[0].key !== bases[1].key, bases[0].key);
    assert.ok(bases.every((r) => !/#\d+$/.test(r.key)), bases.map((r) => r.key).join(' '));
    assert.deepEqual(guide.sewing.groups.map((g) => [g.set, g.parts.corner.count]), [['corners', 1], ['corners', 4]]);
    assert.deepEqual(sewnRowWords(st, 'mono'), ['5 squares, cut 3″, for the corners sewn on 2 squares of A Midnight (finish 2½″ on the short sides)']);
  });
  test('guide: a base row\'s key stays under 200 characters', () => {
    // At ⅜″, with ids of 64 characters, the corner fabric's id whole would make the key 208 characters; hashed it is 152.
    const [w, h, leg] = [10.125, 9.875, 2.375], baseId = 'm'.repeat(64), cornerId = 'n'.repeat(64);
    const rectangle = fx.cornered([[leg, 0], [w - leg, 0], [w, leg], [w, h - leg], [w - leg, h], [leg, h], [0, h - leg], [0, leg]], 0,
      [[0, 0, 0], [w - leg, 0, 90], [w - leg, h - leg, 180], [0, h - leg, 270]], [baseId, cornerId], leg);
    const st = cornersState([rectangle], [fx.fabric('Midnight', baseId), fx.fabric('Monochrome', cornerId)], { seamAllowance: 0.375 });
    const row = CP.build(st).fabrics[0].rows.find((r) => r.sewn);
    assert.equal(row.sewn.part, 'base');
    assert.ok(row.key.length <= 200, row.key.length + ' characters');
    assert.equal(row.key.length, 152);
    assert.ok(!row.key.includes(cornerId), 'the corner fabric\'s id is not whole');
    assert.ok(row.key.split('|').some((part) => /^[0-9a-f]{8}$/.test(part)), row.key);
  });
  test('guide: a rectangle base names both its sides', () => {
    assert.deepEqual(sewnRowWords(cornersState([baseAt(RECTANGLE, 0, MM)]), 'midnight'), ['1 rectangle, cut 10½″ × 6½″, with 2 corners of B Monochrome sewn on (finish 10″ × 6″)']);
  });

  test('guide: three-fabric hourglass rows name the shared fabric\'s partners, and another\'s shared fabric on two sides', () => {
    const st = OHIO_THREE();
    assert.deepEqual(sewnRowWords(st, 'fabric-cream'), ['18 squares, cut 5¼″, for 36 hourglass squares with B Navy and C Teal (finish 4″)']);
    assert.deepEqual(sewnRowWords(st, 'fabric-navy'), ['9 squares, cut 5¼″, for 36 hourglass squares with A Cream on two sides and C Teal (finish 4″)']);
    assert.deepEqual(sewnRowWords(st, 'fabric-teal'), ['9 squares, cut 5¼″, for 36 hourglass squares with A Cream on two sides and B Navy (finish 4″)']);
    const partners = CP.build(st).fabrics.find((f) => f.fabricId === 'fabric-navy').rows.find((r) => r.sewn).sewn.partners;
    assert.deepEqual(partners.map((p) => [p.fabricId, p.letter, p.name, p.withFabricId, p.withLetter, p.withName]), [['fabric-cream', 'A', 'Cream', 'fabric-teal', 'C', 'Teal']]);
    assert.ok(CROSS_DETAIL.test(wordsOf(st, 'fabric-navy')[0][1]), 'the detail sends the quilter to Sew first');
  });
  test('guide: three-fabric hourglass rows say their spare', () => {
    const st = ohioThree([[6, TEAL_FOR_NAVY]], 'Teal');
    assert.deepEqual(sewnRowWords(st, 'fabric-cream'), ['15 squares, cut 5¼″, for 30 hourglass squares with B Navy (finish 4″)',
      '4 squares, cut 5¼″, for 8 hourglass squares with B Navy and C Teal, 2 spare (finish 4″)']);
    assert.deepEqual(sewnRowWords(st, 'fabric-teal'), ['2 squares, cut 5¼″, for 8 hourglass squares with A Cream on two sides and B Navy, 2 spare (finish 4″)']);
  });
  test('guide: three-fabric hourglass rows of several partners name each', () => {
    const st = ohioThree([[8, TEAL_FOR_NAVY], [4, GOLD_FOR_NAVY]], 'Teal', 'Gold');
    assert.deepEqual(sewnRowWords(st, 'fabric-cream')[1], '6 squares, cut 5¼″, for 12 hourglass squares: 8 with B Navy and C Teal, 4 with B Navy and D Gold (finish 4″)');
    assert.deepEqual(sewnRowWords(st, 'fabric-navy')[1], '3 squares, cut 5¼″, for 12 hourglass squares: 8 with A Cream on two sides and C Teal, 4 with A Cream on two sides and D Gold (finish 4″)');
    // A fabric shared in one hourglass and not in another: each partner is the shared fabric, then the remaining one (R10-1).
    // Each partner's count is what its sewing makes (4), its spare by it, as every row of several partners says.
    const [navy, cream, teal] = ['fabric-navy', 'fabric-cream', 'fabric-teal'];
    const mixed = ohioThree([[2, () => [navy, cream, navy, teal]], [2, () => [teal, cream, teal, navy]]], 'Teal');
    assert.deepEqual(sewnRowWords(mixed, cream)[1],
      '2 squares, cut 5¼″, for 8 hourglass squares: 4 with B Navy on two sides and C Teal (2 spare), 4 with C Teal on two sides and B Navy (2 spare) (finish 4″)');
  });
  test('guide: the Sew first block for three-fabric hourglasses, with and without spare', () => {
    assert.deepEqual(threeGroupOf(OHIO_THREE()), {
      heading: '36 hourglass squares from A Cream, B Navy and C Teal, two at a time (finish 4″)', steps: THREE_STEPS,
      closing: '18 pairs, 9 of A Cream with B Navy and 9 of A Cream with C Teal, make 36 hourglass squares.' });
    const spare = threeGroupOf(ohioThree([[6, TEAL_FOR_NAVY]], 'Teal'));
    assert.deepEqual(spare, { heading: '6 hourglass squares from A Cream, B Navy and C Teal, two at a time (finish 4″)', steps: THREE_STEPS,
      closing: '4 pairs, 2 of A Cream with B Navy and 2 of A Cream with C Teal, make 8 hourglass squares; 2 are spare.' });
  });
  test('guide: the build gives one Sew first group per shared fabric and other two', () => {
    const groups = CP.build(OHIO_THREE()).sewing.groups;
    assert.deepEqual(groups.map((g) => [g.set, g.way, g.finished, g.fabrics.map((f) => f.letter + ' ' + f.name), g.sewings, g.made, g.needed, g.spare]),
      [['threeFabricHourglasses', 'twoAtATime', [4], ['A Cream', 'B Navy', 'C Teal'], 9, 36, 36, 0]]);
    assert.deepEqual(groups[0].parts, { shared: { fabricId: 'fabric-cream', cutW: 5.25, cutH: 5.25, count: 2 }, other: { fabricId: null, cutW: 5.25, cutH: 5.25, count: 1 } });
    const [navy, cream, teal] = ['fabric-navy', 'fabric-cream', 'fabric-teal'];
    const mixed = CP.build(ohioThree([[2, () => [navy, cream, navy, teal]], [2, () => [teal, cream, teal, navy]]], 'Teal')).sewing.groups;
    assert.deepEqual(mixed.filter((g) => g.set === 'threeFabricHourglasses').map((g) => g.fabrics.map((f) => f.letter)).sort(), [['B', 'A', 'C'], ['C', 'A', 'B']]);
  });
  test('guide: three-fabric hourglasses sewn first keep their amounts, and say so', () => {
    const st = OHIO_THREE();
    assert.deepEqual([...CP.neededTextByFabric(st)], [...CP.neededTextByFabric(sewnFirst(st, { triangles: 'cut' }))]);
    assert.deepEqual(CP.build(st).sewing.changed, []);
    assert.deepEqual(sewSection(pageOf(st)).lines, [SAME_AMOUNTS]);
  });
})();
