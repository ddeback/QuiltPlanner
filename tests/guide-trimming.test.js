/* Trimming, inspector sewing instructions and method changes. */
(function () {
  'use strict';
  const {
    sewnFirst, sewSection, pageOf, sewnRowWords, CP, CROSS_DETAIL, CHURN_STEPS, EIGHT_CHURN_STEPS,
    mainsOf, OHIO_STEPS, CN, CT, TEAL_FOR_NAVY, GOLD_FOR_NAVY, threeGroupOf, THREE_STEPS,
    SAWTOOTH_STEPS, SAWTOOTH_FLIP_STEPS, FLIP, cornersState, baseAt, SNOWBALL, MM, churnSewn,
    SAME_AMOUNTS, OHIO_THREE, sawtoothFlip, ONE_CORNER, THREE_CORNERS, RECTANGLE, ohioThree,
    timedPairs, domOf, wordsOf, fabricRows, textOf, toBuyLines, NOT_ON_THE_BIAS, pairState, items,
  } = fx.guide;


  // Trim to size (D1.7)
  // TRIM sew first, trim to size; trimmed(state, kinds) the state sewn first so, with each kind's choice of kinds;
  // TRIM_SQUARES the triangle squares' trimming words; lastStep(state) the last step of its first Sew first block.
  const TRIM = { triangles: 'sewAndTrim' };
  const trimmed = (st, kinds = {}) => sewnFirst(st, { ...TRIM, ...kinds });
  const TRIM_SQUARES = 'Trim each to 4½″, with the ruler\'s 45° line on the seam.';
  const TRIM_HOURGLASSES = 'Draw a line from corner to corner across the seam, sew ¼″ from it on both sides, cut on the line and press open: 2 hourglass squares. ' +
    'Trim each to 4½″, the seams crossing at the centre, 2¼″ from each side.';
  const lastStep = (st) => sewSection(pageOf(st)).groups[0].steps.slice(-1)[0];

  test('guide: trim to size, Churn Dash cuts 18 + 18 squares 5″ to trim to 4½″', () => {
    const st = trimmed(fx.sampleFile('churn-dash'));
    assert.deepEqual(sewnRowWords(st, 'fabric-cream'), ['18 squares, cut 5″, for 36 triangle squares with B Navy (trim to 4½″, finish 4″)']);
    assert.deepEqual(sewnRowWords(st, 'fabric-navy'), ['18 squares, cut 5″, for 36 triangle squares with A Cream (trim to 4½″, finish 4″)']);
    const guide = CP.build(st), cream = guide.fabrics[0].rows.find((r) => r.sewn);
    assert.equal(cream.key, 'fabric-cream|sewn|triangleSquares|twoAtATime|square|5x5|4|plain|0.25');
    assert.ok(CROSS_DETAIL.test(CP.rowText(cream, guide.settings).detail), 'the detail sends the quilter to Sew first');
    assert.deepEqual(sewSection(pageOf(st)).groups, [{ ...CHURN_STEPS,
      steps: ['Put each A Cream 5″ square on a B Navy 5″ square, right sides together.', CHURN_STEPS.steps[1], CHURN_STEPS.steps[2],
        'Cut on the line and press open: 2 triangle squares. ' + TRIM_SQUARES] }]);
  });
  test('guide: trim to size, triangle squares eight at a time', () => {
    const st = trimmed(fx.sampleFile('churn-dash'), { triangleSquares: 'eightAtATime' });
    assert.deepEqual(sewnRowWords(st, 'fabric-cream'), ['5 squares, cut 10″, for 40 triangle squares with B Navy, 4 spare (trim to 4½″, finish 4″)']);
    assert.deepEqual(sewSection(pageOf(st)).groups, [{ ...EIGHT_CHURN_STEPS,
      steps: ['Put each A Cream 10″ square on a B Navy 10″ square, right sides together.', EIGHT_CHURN_STEPS.steps[1], EIGHT_CHURN_STEPS.steps[2],
        'Cut the square in half across and down, then on both lines, and press open: 8 triangle squares. ' + TRIM_SQUARES] }]);
  });
  test('guide: trim to size, hourglass squares', () => {
    const st = trimmed(fx.sampleFile('ohio-star'));
    assert.equal(mainsOf(st, 'fabric-cream')[3], '18 squares, cut 5½″, for 36 hourglass squares with B Navy (trim to 4½″, finish 4″)');
    assert.deepEqual(sewSection(pageOf(st)).groups, [{ ...OHIO_STEPS,
      steps: ['Put each A Cream 5½″ square on a B Navy 5½″ square, right sides together.', OHIO_STEPS.steps[1], OHIO_STEPS.steps[2],
        TRIM_HOURGLASSES] }]);
  });
  test('guide: hourglass seam placement keeps sixteenths on screen and on paper', () => {
    const state = fx.state({ ...fx.hourglassRow([CN], 3.125), fabrics: fx.sewingFabrics() });
    for (const st of [sewnFirst(state), trimmed(state)]) {
      const guide = CP.build(st);
      assert.equal(guide.sewing.groups[0].centre, 1.8125);
      for (const print of [false, true]) {
        const html = CP.guideHtml(guide, st, () => '', { print });
        assert.ok(html.includes('3⅝″, the seams crossing at the centre, 1 13/16″ from each side.'));
      }
    }
  });
  test('guide: trim to size, hourglass squares of three fabrics', () => {
    const st = trimmed(fx.ohioHourglasses([[36, TEAL_FOR_NAVY]], 'Teal'));
    assert.deepEqual(sewnRowWords(st, 'fabric-cream'), ['18 squares, cut 5½″, for 36 hourglass squares with B Navy and C Teal (trim to 4½″, finish 4″)']);
    assert.deepEqual(sewnRowWords(st, 'fabric-navy'), ['9 squares, cut 5½″, for 36 hourglass squares with A Cream on two sides and C Teal (trim to 4½″, finish 4″)']);
    assert.deepEqual(threeGroupOf(st).steps, ['Put an A Cream 5½″ square on each B Navy 5½″ square and on each C Teal 5½″ square, right sides together.',
      THREE_STEPS[1], THREE_STEPS[2],
      TRIM_HOURGLASSES]);
  });
  test('guide: trim to size, flying geese four at a time', () => {
    const st = trimmed(fx.sampleFile('sawtooth-star'));
    assert.deepEqual(sewnRowWords(st, 'fabric-cream'), ['9 squares, cut 7½″, for 36 flying geese with side triangles of B Navy (trim to 6½″ × 3½″, finish 6″ × 3″)']);
    assert.deepEqual(sewnRowWords(st, 'fabric-navy'), ['36 squares, cut 4″, for the side triangles of 36 flying geese in A Cream (trim to 6½″ × 3½″, finish 6″ × 3″)']);
    assert.deepEqual(sewSection(pageOf(st)).groups, [{ ...SAWTOOTH_STEPS,
      steps: ['Put two B Navy 4″ squares on an A Cream 7½″ square, right sides together, in opposite corners; they overlap in the middle.', SAWTOOTH_STEPS.steps[1],
        'Press the small triangles open. Put a B Navy 4″ square on the corner of each large triangle, right sides together.',
        'Draw a line on it from the corner of the large triangle to the point between the two small triangles, sew ¼″ from the line on both sides, cut on the line and press open: 4 flying geese. ' +
          'Trim each to 6½″ × 3½″, keeping the point ¼″ below the top edge, at the middle (3¼″ from each side).'] }]);
  });
  // Guard: stitch and flip and corners are cut exact and trimmed past the seam in their own steps, whatever is chosen.
  test('guide: trim to size leaves the stitch and flip and corner rows and steps as sew first gives them', () => {
    const sawtooth = fx.sampleFile('sawtooth-star'), flip = trimmed(sawtooth, { flyingGeese: 'stitchAndFlip' });
    assert.deepEqual(sewSection(pageOf(flip)).groups, [SAWTOOTH_FLIP_STEPS]);
    assert.deepEqual(sewnRowWords(flip, 'fabric-cream'), sewnRowWords(sewnFirst(sawtooth, FLIP), 'fabric-cream'));
    const corners = cornersState([baseAt(SNOWBALL, 0, MM)]), cornersTrimmed = sewnFirst(corners, TRIM);
    assert.deepEqual(sewSection(pageOf(cornersTrimmed)).groups, sewSection(pageOf(corners)).groups);
    assert.deepEqual(sewnRowWords(cornersTrimmed, 'mono'), sewnRowWords(corners, 'mono'));
  });
  test('guide: trim to size at ⅜″ cuts 5½″ and trims to 4¾″', () => {
    const st = trimmed(churnSewn({ seamAllowance: 0.375 }));
    assert.deepEqual(sewnRowWords(st, 'fabric-cream'), ['18 squares, cut 5½″, for 36 triangle squares with B Navy (trim to 4¾″, finish 4″)']);
    assert.equal(lastStep(st), 'Cut on the line and press open: 2 triangle squares. Trim each to 4¾″, with the ruler\'s 45° line on the seam.');
  });
  // Guards (after review): the amounts sentence under trim to size, where it first changes what a quilter buys and where
  // it does not.
  test('guide: trim to size changes Sawtooth Star\'s Navy and says so', () => {
    assert.equal(sewSection(pageOf(trimmed(fx.sampleFile('sawtooth-star')))).lines[0], 'Sewing first changes these amounts: B Navy 1 yd (⅞ yd cutting first).');
  });
  test('guide: trim to size keeps Churn Dash\'s amounts two at a time and says so', () => {
    assert.equal(sewSection(pageOf(trimmed(fx.sampleFile('churn-dash')))).lines[0], SAME_AMOUNTS);
  });

  // The side panel sewn first (D1.8)
  // wholeSets(state) the sets the guide's own search finds in the whole quilt; idsOfSet(set) every piece of a set of any kind;
  // piecesOf(state, ids) those pieces; panelLines(state, kind, n) the side panel's lines for each piece of the first n sets of
  // kind alone, for each set whole and for the n sets together, each line once (so one line when they all agree);
  // CHURN_TRIANGLE the side panel's line today for a Churn Dash triangle cut first.
  const SEWN_KINDS = ['triangleSquares', 'hourglasses', 'threeFabricHourglasses', 'geese', 'corners'];
  const wholeSets = (st) => Q.cutPlan.sewnSets(st, Q.cutPlan.settings(st.quilt));
  const idsOfSet = (set) => set.pieceIds || (set.goose ? [set.goose, ...set.sides] : [set.base, ...set.corners.map((c) => c.pieceId)]);
  const piecesOf = (st, ids) => ids.map((id) => st.pieces.find((p) => p.id === id));
  const panelLines = (st, kind, n = 1) => {
    const sets = wholeSets(st)[kind].slice(0, n).map(idsOfSet), line = (ids) => CP.cutLine(st, piecesOf(st, ids));
    return [...new Set([...sets.flat().map((id) => line([id])), ...sets.map(line), line(sets.flat())])];
  };
  const CHURN_TRIANGLE = 'Cut 4⅞″ square, once on the diagonal: 2 triangles. Each finishes 4″ on the short sides once the ¼″ seams are sewn.';
  const CHURN_SEWN = 'Sewn first: a 4⅞″ square of Cream with one of Navy makes 2 triangle squares. Each triangle square finishes 4″ once the ¼″ seams are sewn.';
  const OHIO_SEWN = 'Sewn first: a 5¼″ square of Cream with one of Navy makes 2 hourglass squares. Each hourglass square finishes 4″ once the ¼″ seams are sewn.';
  const SAWTOOTH_SEWN = 'Sewn first: a 7¼″ square of Cream with four 3⅞″ squares of Navy makes 4 flying geese. Each flying goose finishes 6″ × 3″ once the ¼″ seams are sewn.';

  test('side panel: a Churn Dash triangle sewn first says it is sewn from two squares', () => {
    assert.deepEqual(panelLines(churnSewn(), 'triangleSquares', 2), [CHURN_SEWN]);
  });
  test('side panel: trim to size says what each triangle square is trimmed to', () => {
    assert.deepEqual(panelLines(trimmed(fx.sampleFile('churn-dash')), 'triangleSquares'),
      ['Sewn first: a 5″ square of Cream with one of Navy makes 2 triangle squares; trim each to 4½″. Each triangle square finishes 4″ once the ¼″ seams are sewn.']);
  });
  test('side panel: eight at a time names the large square and the 8 it makes', () => {
    assert.deepEqual(panelLines(sewnFirst(fx.sampleFile('churn-dash'), { triangles: 'sew', triangleSquares: 'eightAtATime' }), 'triangleSquares'),
      ['Sewn first: a 9¾″ square of Cream with one of Navy makes 8 triangle squares. Each triangle square finishes 4″ once the ¼″ seams are sewn.']);
  });
  test('side panel: an Ohio Star triangle sewn first makes hourglass squares', () => {
    assert.deepEqual(panelLines(sewnFirst(fx.sampleFile('ohio-star')), 'hourglasses', 2), [OHIO_SEWN]);
  });
  test('side panel: a three-fabric hourglass is sewn from two squares of the shared fabric and one of each other', () => {
    assert.deepEqual(panelLines(OHIO_THREE(), 'threeFabricHourglasses', 2),
      ['Sewn first: two 5¼″ squares of Cream with one of Navy and one of Teal make 4 hourglass squares. Each hourglass square finishes 4″ once the ¼″ seams are sewn.']);
  });
  test('side panel: a goose or a side triangle sewn four at a time names the large square and the four small ones', () => {
    assert.deepEqual(panelLines(sewnFirst(fx.sampleFile('sawtooth-star')), 'geese', 2), [SAWTOOTH_SEWN]);
  });
  test('side panel: a goose sewn by stitch and flip names its rectangle and two squares', () => {
    assert.deepEqual(panelLines(sawtoothFlip(), 'geese', 2),
      ['Sewn first: a 6½″ × 3½″ rectangle of Cream with two 3½″ squares of Navy makes 1 flying goose. The flying goose finishes 6″ × 3″ once the ¼″ seams are sewn.']);
  });
  test('side panel: a base and its corners name the squares sewn on its corners', () => {
    const line = (base) => panelLines(cornersState([baseAt(base, 0, MM)]), 'corners');
    assert.deepEqual(line(SNOWBALL), ['Sewn first: a 10½″ square of Midnight with four 3″ squares of Monochrome sewn on its corners. The square finishes 10″ once the ¼″ seams are sewn.']);
    assert.deepEqual(line(ONE_CORNER), ['Sewn first: a 10½″ square of Midnight with a 3″ square of Monochrome sewn on one corner. The square finishes 10″ once the ¼″ seams are sewn.']);
    assert.deepEqual(line(THREE_CORNERS), ['Sewn first: a 10½″ square of Midnight with three 3″ squares of Monochrome sewn on three corners. The square finishes 10″ once the ¼″ seams are sewn.']);
    assert.deepEqual(line(RECTANGLE), ['Sewn first: a 10½″ × 6½″ rectangle of Midnight with two 3″ squares of Monochrome sewn on two corners. The rectangle finishes 10″ × 6″ once the ¼″ seams are sewn.']);
  });
  test('side panel: bases of two fabrics with the same corners get no line together', () => {
    const st = cornersState([baseAt(SNOWBALL, 0, MM), baseAt(SNOWBALL, 12, ['blue', 'mono'])]), [one, two] = wholeSets(st).corners;
    assert.equal(CP.cutLine(st, piecesOf(st, [one.base, two.base])), '');
    assert.equal(CP.cutLine(st, piecesOf(st, [one.base])).split('.')[0], 'Sewn first: a 10½″ square of Midnight with four 3″ squares of Monochrome sewn on its corners');
    assert.equal(CP.cutLine(st, piecesOf(st, [two.base])).split('.')[0], 'Sewn first: a 10½″ square of Blue with four 3″ squares of Monochrome sewn on its corners');
  });
  test('side panel: a three-fabric hourglass and one of two fabrics get no line together', () => {
    const st = ohioThree([[1, TEAL_FOR_NAVY]], 'Teal'), found = wholeSets(st);
    assert.equal(CP.cutLine(st, piecesOf(st, [found.threeFabricHourglasses[0].pieceIds[0], found.hourglasses[0].pieceIds[0]])), '');
  });
  test('side panel: a triangle sewn first with one still cut from a square gets no line; the one still cut alone gets today\'s', () => {
    const before = churnSewn(), [first, second] = wholeSets(before).triangleSquares, navy = first.pieceIds[1];
    const st = { ...before, pieces: before.pieces.map((p) => (p.id === navy ? { ...p, fabricId: 'fabric-cream' } : p)) };
    assert.equal(CP.cutLine(st, piecesOf(st, [navy, second.pieceIds[0]])), '');
    assert.equal(CP.cutLine(st, piecesOf(st, [second.pieceIds[0], navy])), '', 'the sewn triangle is selected first');
    assert.equal(CP.cutLine(st, piecesOf(st, [navy])), CHURN_TRIANGLE);
  });
  test('side panel: under sew first every piece of the three samples gets the line of the set the guide puts it in', () => {
    for (const [slug, kind, line] of [['churn-dash', 'triangleSquares', CHURN_SEWN], ['ohio-star', 'hourglasses', OHIO_SEWN], ['sawtooth-star', 'geese', SAWTOOTH_SEWN]]) {
      const st = sewnFirst(fx.sampleFile(slug)), cutFirst = fx.sampleFile(slug), found = wholeSets(st);
      const kindOf = new Map(SEWN_KINDS.flatMap((k) => found[k].flatMap((set) => idsOfSet(set).map((id) => [id, k]))));
      assert.deepEqual([...new Set(kindOf.values())], [kind], slug + ': its sets are of one kind');
      for (const piece of st.pieces) {
        assert.equal(CP.cutLine(st, [piece]), kindOf.has(piece.id) ? line : CP.cutLine(cutFirst, [piece]), slug + ' ' + piece.id);
      }
    }
  });
  const TIMED_SEWN = 'Sewn first: a 1⅞″ square of One with one of Two makes 2 triangle squares. Each triangle square finishes 1″ once the ¼″ seams are sewn.';
  test.timed('side panel: one of 57,600 triangles gets its sewn line', () => {
    const st = timedPairs(), piece = st.pieces[2 * (240 * 60 + 120)];
    const line = test.measure('cutLine', () => CP.cutLine(st, [piece]));
    assert.equal(line, TIMED_SEWN);
  });
  test.timed('side panel: all 57,600 selected triangles get their sewn line once the quilt has been searched', () => {
    const st = timedPairs();
    CP.cutLine(st, st.pieces);
    const line = test.measure('cutLine', () => CP.cutLine(st, st.pieces));
    assert.equal(line, TIMED_SEWN);
  });
  // tiled(state, n) the quilt laid n × n times side by side, each copy's piece ids ending -k (k from 0, row by row).
  const tiled = (st, n) => ({ ...st, quilt: { ...st.quilt, width: st.quilt.width * n, height: st.quilt.height * n },
    pieces: fx.many(n * n, (k) => st.pieces.map((p) => ({ ...p, id: p.id + '-' + k, x: p.x + (k % n) * st.quilt.width, y: p.y + Math.floor(k / n) * st.quilt.height }))).flat() });
  // Churn Dash's 44″ border puts its whole 3 × 3 tiling within reach of any piece, so 5 × 5: from the corner copy the side panel
  // searches under half the quilt.
  test('side panel: on Churn Dash laid 5 × 5, each piece of a corner copy gets the line of the set the guide puts it in', () => {
    const cutFirst = tiled(fx.sampleFile('churn-dash'), 5), st = sewnFirst(cutFirst), found = wholeSets(st);
    const inSet = new Set(found.triangleSquares.flatMap((s) => s.pieceIds)), corner = st.pieces.filter((p) => p.id.endsWith('-0'));
    const near = Q.cutPlan.sewnSets(st, Q.cutPlan.settings(st.quilt), { near: [corner[0].id] });
    assert.ok(near.triangleSquares.length * 2 < found.triangleSquares.length, near.triangleSquares.length + ' of ' + found.triangleSquares.length);
    assert.ok(corner.some((p) => inSet.has(p.id)) && corner.some((p) => !inSet.has(p.id)), 'the corner copy holds pieces of both');
    for (const piece of corner) assert.equal(CP.cutLine(st, [piece]), inSet.has(piece.id) ? CHURN_SEWN : CP.cutLine(cutFirst, [piece]), piece.id);
  });
  // Guards: the trim words on every way that is trimmed after sewing.
  test('side panel: trim to size says what eight at a time, hourglass squares and flying geese are trimmed to', () => {
    assert.deepEqual(panelLines(trimmed(fx.sampleFile('churn-dash'), { triangleSquares: 'eightAtATime' }), 'triangleSquares'),
      ['Sewn first: a 10″ square of Cream with one of Navy makes 8 triangle squares; trim each to 4½″. Each triangle square finishes 4″ once the ¼″ seams are sewn.']);
    assert.deepEqual(panelLines(trimmed(fx.sampleFile('ohio-star')), 'hourglasses'),
      ['Sewn first: a 5½″ square of Cream with one of Navy makes 2 hourglass squares; trim each to 4½″. Each hourglass square finishes 4″ once the ¼″ seams are sewn.']);
    assert.deepEqual(panelLines(trimmed(fx.sampleFile('sawtooth-star')), 'geese'),
      ['Sewn first: a 7½″ square of Cream with four 4″ squares of Navy makes 4 flying geese; trim each to 6½″ × 3½″. Each flying goose finishes 6″ × 3″ once the ¼″ seams are sewn.']);
  });
  // Guards: selectionCut already gives no line for differing recipes, and cutting first is today's path.
  test('side panel: a selection of a set piece and a plain square gets no line', () => {
    const st = churnSewn(), square = st.shapes.find((s) => s.type === 'square');
    assert.equal(CP.cutLine(st, [...piecesOf(st, wholeSets(st).triangleSquares[0].pieceIds), st.pieces.find((p) => p.shapeId === square.id)]), '');
  });
  test('side panel: cut first keeps today\'s line', () => {
    const st = fx.sampleFile('churn-dash');
    assert.equal(CP.cutLine(st, piecesOf(st, wholeSets(st).triangleSquares[0].pieceIds)), CHURN_TRIANGLE);
  });
  test.timed('side panel: the same 20,000 of 57,600 triangles get their sewn line on a repeat selection', () => {
    const st = timedPairs(), selected = st.pieces.slice(0, 20000);
    CP.cutLine(st, selected);
    const line = test.measure('cutLine', () => CP.cutLine(st, selected));
    assert.equal(line, TIMED_SEWN);
  });

  // The D1 fix wave
  // renamed(state, names) the state with its fabrics renamed, by id; KEYED Churn Dash's and Sawtooth Star's fabrics named
  // as a pattern names them, by its key: A Cream and B Navy.
  const renamed = (st, names) => ({ ...st, fabrics: st.fabrics.map((f) => (names[f.id] ? { ...f, name: names[f.id] } : f)) });
  const KEYED = { 'fabric-cream': 'A Cream', 'fabric-navy': 'B Navy' };
  test('guide: a fabric named after its own letter is said with the letter once, wherever the guide puts the letter before the name', () => {
    const st = renamed(churnSewn({ bindingFabricId: 'fabric-cream' }), KEYED), guide = CP.build(st), page = pageOf(st), dom = domOf(page);
    assert.equal(wordsOf(st, 'fabric-cream')[3][0], '18 squares, cut 4⅞″, for 36 triangle squares with B Navy (finish 4″)');
    assert.deepEqual(sewSection(page).groups, [CHURN_STEPS], 'the Sew first heading, steps and closing line');
    assert.deepEqual(fabricRows(dom).map((r) => [r.cells[0].querySelector('.cg-letter').textContent, textOf(r.cells[0])]), [['A', 'A Cream'], ['B', 'B Navy']]);
    assert.deepEqual([...dom.querySelectorAll('.cg-fabric h2')].map((h) => [h.querySelector('.cg-letter').textContent, textOf(h)]), [['A', 'A Cream'], ['B', 'B Navy']]);
    assert.deepEqual(toBuyLines(dom).filter((line) => line.includes(': ')).map((line) => line.split(': ')[0]), ['A Cream', 'B Navy', 'Backing', 'Batting']);
    assert.ok(page.includes('counted in A Cream; ' + NOT_ON_THE_BIAS), 'the Binding line');
    assert.deepEqual(CP.bindingOptions(st, guide).map((o) => o.label), ['Not chosen', 'A Cream', 'B Navy']);
    const key = domOf(CP.pictureHtml(guide, st, () => '', 'blob:picture')).querySelectorAll('.cg-key li');
    assert.deepEqual([...key].map((li) => [li.querySelector('.cg-letter').textContent, textOf(li.querySelector('.cg-key-name'))]), [['A', 'A Cream'], ['B', 'B Navy']]);
    const flip = renamed(sawtoothFlip(), KEYED);
    assert.deepEqual(sewnRowWords(flip, 'fabric-navy'), ['72 squares, cut 3½″, for the side triangles of 36 flying geese in A Cream (finish 6″ × 3″)']);
    assert.equal(sewSection(pageOf(flip)).lines[0], 'Sewing first changes these amounts: A Cream 2⅛ yd (1⅞ yd cutting first), B Navy 1¼ yd (⅞ yd cutting first).');
    assert.equal(sewSection(pageOf(flip)).groups[0].heading, SAWTOOTH_FLIP_STEPS.heading);
    const bare = renamed(churnSewn(), { 'fabric-cream': 'A' });
    assert.equal(wordsOf(bare, 'fabric-navy')[0][0], '18 squares, cut 4⅞″, for 36 triangle squares with A (finish 4″)', 'a name that is the letter alone');
    assert.deepEqual(fabricRows(domOf(pageOf(bare))).map((r) => textOf(r.cells[0])), ['A', 'B Navy']);
  });
  // Guard: only a name that starts with its own letter and a space, in the same case, loses the letter.
  test('guide: a name that starts with another letter, a small letter or a word is left alone', () => {
    for (const [cream, navy] of [['B Navy', 'A Cream'], ['a cream', 'b navy'], ['Aqua', 'Blue']]) {
      const st = renamed(churnSewn(), { 'fabric-cream': cream, 'fabric-navy': navy });
      assert.equal(wordsOf(st, 'fabric-cream')[3][0], '18 squares, cut 4⅞″, for 36 triangle squares with B ' + navy + ' (finish 4″)', cream);
      assert.deepEqual(fabricRows(domOf(pageOf(st))).map((r) => textOf(r.cells[0])), ['A ' + cream, 'B ' + navy]);
    }
  });
  // A quilt file is not repaired for a fabric's name, so a fabric with none, or with a number, still gets its letter.
  test('guide: a fabric whose name is missing or not a string is said by its letter', () => {
    const nameless = (name) => ({ ...churnSewn(), fabrics: churnSewn().fabrics.map(({ name: own, ...f }) => (f.id === 'fabric-cream' ? (name === undefined ? f : { ...f, name }) : { ...f, name: own })) });
    for (const [name, words] of [[undefined, 'A'], [7, 'A 7']]) {
      const st = nameless(name), guide = CP.build(st), dom = domOf(pageOf(st));
      assert.equal(wordsOf(st, 'fabric-navy')[0][0], '18 squares, cut 4⅞″, for 36 triangle squares with ' + words + ' (finish 4″)', String(name));
      assert.deepEqual(fabricRows(dom).map((r) => [r.cells[0].querySelector('.cg-letter').textContent, textOf(r.cells[0])]), [['A', words], ['B', 'B Navy']], String(name));
      assert.equal(CP.bindingOptions(st, guide)[1].label, words, String(name));
    }
  });
  // toTrimPairs(n) n squares of two triangles 4.1″, Cream and Navy: off the ruler, so each triangle is cut large to trim;
  // and one triangle square 4″ below them, so the quilt is offered sewing first.
  const toTrimPairs = (n) => { const hst = fx.shape('hst', { size: 4.1 }), st = pairState([CN]);
    return { ...st, shapes: [...st.shapes, hst], quilt: { ...st.quilt, width: 4.1 * n, height: 20 },
      pieces: [...st.pieces, ...fx.many(n, (i) => [fx.at(hst, i * 4.1, 10, { fabricId: 'cream' }), fx.at(hst, i * 4.1, 10, { rotation: 180, fabricId: 'navy' })]).flat()] }; };
  test('guide: triangles still cut for one reason say the count once', () => {
    assert.equal(sewSection(pageOf(toTrimPairs(16))).lines[1], '32 triangles are still cut from squares: they are triangles to trim.');
  });

  // Sew first as a button (ruled by the user, 2026-12-10)
  // sewnItems(html) each row whose detail sends the quilter to Sew first; pressablesOf(el) each link or button in it, as
  // [tag, type, data-see, href, text].
  const sewnItems = (html) => items(html).filter((li) => textOf(li.querySelector('.cg-detail')).includes('see Sew first'));
  const pressablesOf = (el) => [...el.querySelectorAll('a, button')].map((b) => [b.tagName, b.getAttribute('type'), b.dataset.see, b.getAttribute('href'), textOf(b)]);
  test('guide: on screen, Sew first in a sewn row\'s detail is a button known by its row, and the section\'s heading can take the focus', () => {
    for (const [st, words] of [[churnSewn(), 'sewn first, not cut on the diagonal: see Sew first'], [sawtoothFlip(), 'sewn first: see Sew first']]) {
      const html = pageOf(st), section = domOf(html).querySelector('.cg-sew'), sewn = sewnItems(html);
      assert.equal(section.id, 'cg-sew-first', words);
      assert.equal(section.querySelector('h2').getAttribute('tabindex'), '-1', words);
      assert.ok(sewn.length > 1, words);
      for (const li of sewn) {
        const detail = li.querySelector('.cg-detail');
        assert.ok(textOf(detail).includes(words), textOf(detail));
        assert.deepEqual(pressablesOf(detail), [['BUTTON', 'button', li.querySelector('input.cg-tick').dataset.row, null, 'Sew first']], textOf(detail));
      }
      assert.equal(domOf(html).querySelectorAll('.cg-rows a, .cg-rows button').length, sewn.length, words + ': only the sewn rows have one');
    }
  });
  // Guard: paper has nothing to press, so the words stay plain and the section has no id to clash with the screen's.
  test('guide: on paper, Sew first in a sewn row\'s detail is plain words, and the section has no id or focus stop', () => {
    const st = churnSewn(), html = CP.guideHtml(CP.build(st), st, () => '', { print: true }), section = domOf(html).querySelector('.cg-sew');
    assert.ok(sewnItems(html).length > 0);
    assert.deepEqual(pressablesOf(domOf(html)), []);
    assert.deepEqual([section.hasAttribute('id'), section.querySelector('h2').hasAttribute('tabindex')], [false, false]);
  });

  // One at a time (after D3c)
  // ONE sew first with triangle squares one at a time; oneAtSeam(seam, kinds) Churn Dash so at that seam allowance, with
  // each kind's choice of kinds; ONE_CHURN_STEPS its Sew first block at ¼″; ONE_CUT_OFF(s) step 3's first sentence at seam
  // s; ONE_LAST_STEP(s, c) step 3 at seam s, the squares pressed open to c.
  const ONE = { triangles: 'sew', triangleSquares: 'oneAtATime' };
  const oneAtSeam = (seam, kinds = {}) => sewnFirst(churnSewn({ seamAllowance: seam }), { ...ONE, ...kinds });
  const ONE_CUT_OFF = (s) => 'Cut through both squares ' + s + ' from the seam, on either side, and throw away the two triangles you cut off. ';
  const ONE_LAST_STEP = (s, c) => ONE_CUT_OFF(s) + 'Press the top square open over the seam: 1 triangle square, ' + c + ' with its seam allowance.';
  const ONE_CHURN_STEPS = {
    heading: '36 triangle squares from A Cream and B Navy, one at a time (finish 4″)',
    steps: ['Put each A Cream 4½″ square on a B Navy 4½″ square, right sides together.',
      'Draw a line from corner to corner on the back of the lighter square, and sew on the line.',
      ONE_LAST_STEP('¼″', '4½″')],
    closing: '36 pairs make 36 triangle squares.',
  };
  const ONE_TRIMMED = 'Press the top square open over the seam: 1 triangle square. Trim it to 4½″, with the ruler\'s 45° line on the seam.';

  test('guide: one at a time, each fabric\'s row reads 36 squares, cut 4½″, for 36 triangle squares with its partner (finish 4″)', () => {
    const st = sewnFirst(fx.sampleFile('churn-dash'), ONE);
    assert.deepEqual(sewnRowWords(st, 'fabric-cream'), ['36 squares, cut 4½″, for 36 triangle squares with B Navy (finish 4″)']);
    assert.deepEqual(sewnRowWords(st, 'fabric-navy'), ['36 squares, cut 4½″, for 36 triangle squares with A Cream (finish 4″)']);
    const guide = CP.build(st), detail = CP.rowText(guide.fabrics[0].rows.find((r) => r.sewn), guide.settings).detail;
    assert.ok(detail.includes('sewn first: see Sew first') && !detail.includes('not cut on the diagonal'), detail);
  });
  test('guide: one at a time, the row key is its own, apart from two at a time\'s and from the plain square row of the same cut', () => {
    const rows = CP.build(sewnFirst(fx.sampleFile('churn-dash'), ONE)).fabrics[0].rows;
    assert.deepEqual(rows.filter((r) => r.sewn).map((r) => r.key), ['fabric-cream|sewn|triangleSquares|oneAtATime|square|4.5x4.5|4|plain|0.25']);
    assert.ok(rows.some((r) => r.key === 'fabric-cream|rect|square|||4.5x4.5|4|plain|0.25'), 'the plain square row is its own');
  });
  test('guide: the Sew first section\'s steps for one at a time, at ¼″ and ⅜″', () => {
    assert.deepEqual(sewSection(pageOf(sewnFirst(fx.sampleFile('churn-dash'), ONE))).groups, [ONE_CHURN_STEPS]);
    assert.deepEqual(sewSection(pageOf(oneAtSeam(0.375))).groups, [{ ...ONE_CHURN_STEPS,
      steps: ['Put each A Cream 4¾″ square on a B Navy 4¾″ square, right sides together.', ONE_CHURN_STEPS.steps[1], ONE_LAST_STEP('⅜″', '4¾″')] }]);
  });
  test('guide: trim to size, the steps and row for one at a time, at ¼″ and ⅜″', () => {
    const st = oneAtSeam(0.25, TRIM);
    assert.deepEqual(sewnRowWords(st, 'fabric-cream'), ['36 squares, cut 4¾″, for 36 triangle squares with B Navy (trim to 4½″, finish 4″)']);
    assert.deepEqual(sewSection(pageOf(st)).groups, [{ ...ONE_CHURN_STEPS,
      steps: ['Put each A Cream 4¾″ square on a B Navy 4¾″ square, right sides together.', ONE_CHURN_STEPS.steps[1],
        ONE_CUT_OFF('¼″') + ONE_TRIMMED] }]);
    const wide = oneAtSeam(0.375, TRIM);
    assert.deepEqual(sewnRowWords(wide, 'fabric-cream'), ['36 squares, cut 5″, for 36 triangle squares with B Navy (trim to 4¾″, finish 4″)']);
    assert.deepEqual(sewSection(pageOf(wide)).groups[0].steps, ['Put each A Cream 5″ square on a B Navy 5″ square, right sides together.', ONE_CHURN_STEPS.steps[1],
      ONE_CUT_OFF('⅜″') +
        'Press the top square open over the seam: 1 triangle square. Trim it to 4¾″, with the ruler\'s 45° line on the seam.']);
  });
  test('guide: one at a time changes Churn Dash\'s amounts and says which', () => {
    const st = sewnFirst(fx.sampleFile('churn-dash'), ONE);
    assert.deepEqual([...CP.neededTextByFabric(st)], [['fabric-cream', '2⅛ yd'], ['fabric-navy', '1 yd']]);
    assert.equal(sewSection(pageOf(st)).lines[0], 'Sewing first changes these amounts: A Cream 2⅛ yd (2 yd cutting first), B Navy 1 yd (¾ yd cutting first).');
  });
  test('side panel: one at a time makes 1 triangle square, which finishes 4″', () => {
    assert.deepEqual(panelLines(sewnFirst(fx.sampleFile('churn-dash'), ONE), 'triangleSquares', 2),
      ['Sewn first: a 4½″ square of Cream with one of Navy makes 1 triangle square. The triangle square finishes 4″ once the ¼″ seams are sewn.']);
    assert.deepEqual(panelLines(oneAtSeam(0.25, TRIM), 'triangleSquares'),
      ['Sewn first: a 4¾″ square of Cream with one of Navy makes 1 triangle square; trim it to 4½″. The triangle square finishes 4″ once the ¼″ seams are sewn.']);
  });
})();
