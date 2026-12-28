/* Cutting guide row text, inspector and page layout. */
(function () {
  'use strict';
  const {
    CP, CG, count, rowMains, twoFabrics, patches, squares, longRectangle, packQuilt, hsts,
    legendOfState, sharedCharmQuilt, shareState, sections,
  } = fx.guide;

  const quilt = () => { const sq = fx.shape('square', { size: 3 }), re = fx.shape('rectangle', { w: 6, h: 3 });
    return fx.state({ shapes: [sq, re], fabrics: [fx.fabric('Navy', 'A'), fx.fabric('<b>Cream</b>', 'B')], pieces: [
      ...fx.many(22, () => fx.piece(sq, { fabricId: 'A' })), ...fx.many(6, () => fx.piece(re, { fabricId: 'B' })), fx.piece(sq)] }); };
  const realSwatch = (f) => 'background:' + f.color;
  const guideOf = (shape, count, piece, quilt) => CP.build(fx.oneShape(shape, count, piece, quilt));
  const one = (shape, n, o = {}, quilt = {}) => { const g = guideOf(shape, n, o, quilt); return CP.rowText(g.fabrics[0].rows[0], g.settings); };
  const cutOrder = (unit) => 'Cut the widest strips first, in the order shown. For each strip, use the first ' +
    unit + ' with enough room left. Start a new one only if none fits.';
  const leadText = (section) => (section.match(/<\/h2>\s*<p>([^<]*)<\/p>\s*<ul class="cg-rows">/) || [])[1];

  test('guide: the page is built by its own module, the dialog by another', () => {
    assert.deepEqual(Object.keys(Q.cuttingPage).sort(),
      ['acceptOnHand', 'acceptSetting', 'bindingOptions', 'build', 'buyText', 'clearTicksQuestion', 'cutDoneAfter', 'cutLine', 'guideHtml', 'neededTextByFabric',
        'onHandAfter', 'outlineSvg', 'pictureHtml', 'rowKey', 'rowText', 'settingOptionsHtml', 'stripLine', 'stripSvg', 'templatePages', 'templates', 'templatesHtml']);
    for (const name of Object.keys(Q.cuttingPage)) assert.equal(Q.cuttingGuide[name], undefined, name);
    assert.equal(typeof Q.cuttingGuide.init, 'function');
  });
  test('guide: fabrics lettered in order, no-fabric group last', () => { const g = CP.build(quilt());
    assert.deepEqual(g.fabrics.map((f) => [f.letter, f.name]), [['A', 'Navy'], ['B', '<b>Cream</b>'], ['–', 'No fabric yet']]);
    assert.equal(g.fabrics[0].amount.usedInches, 7); assert.equal(g.fabrics[0].amount.value, 0.25); });   // 7 + 2 (10% is 0.7) = 9; ÷ 36 = 0.25
  test('guide: letters run past Z', () => { const sq = fx.shape('square', { size: 3 });
    const fabrics = fx.many(28, (i) => fx.fabric('F' + i, 'f' + i));
    const g = CP.build(fx.state({ shapes: [sq], fabrics, pieces: fabrics.map((f) => fx.piece(sq, { fabricId: f.id })) }));
    assert.equal(g.fabrics[25].letter, 'Z'); assert.equal(g.fabrics[26].letter, 'AA'); assert.equal(g.fabrics[27].letter, 'AB'); });
  test('guide: rowText for squares and rectangles', () => { const g = CP.build(quilt());
    assert.deepEqual(CP.rowText(g.fabrics[0].rows[0], g.settings), { main: '22 squares, cut 3½″ (finish 3″)', detail: '2 strips 3½″ × width of fabric. 2 strips × 11 = 22 squares' });
    assert.deepEqual(CP.rowText(g.fabrics[1].rows[0], g.settings), { main: '6 rectangles, cut 6½″ × 3½″ (finish 6″ × 3″)', detail: '1 strip 3½″ × 39″' });
    assert.equal(CP.rowText(g.fabrics[2].rows[0], g.settings).main, '1 square, cut 3½″ (finish 3″)'); });
  test.each('guide: the printed near-square cuts fit the listed strips', [
    { label: 'plain', directional: false, stock: [10.125, 10], trim: [10.0008, 10] },
    { label: 'directional', directional: true, stock: [10, 10.125], trim: [10, 10.0008] },
  ], ({ directional, stock, trim }) => {
    const shape = fx.shape('rectangle', { w: 9.5, h: 9.5008 });
    const state = fx.oneShape(shape, 1, { x: 8, y: 8, rotation: 45 }, { width: 16, height: 16, copies: 8, fabricWidth: 40 });
    state.fabrics[0].directional = directional;
    const guide = CP.build(state), { amount } = guide.fabrics[0];
    assert.equal(amount.value, 0.625);
    for (const print of [false, true]) {
      const [item] = fx.guide.items(CP.guideHtml(guide, state, realSwatch, { print }));
      const main = item.querySelector('.cg-main').textContent, detail = item.querySelector('.cg-detail').textContent;
      const sizes = main.match(/^8 rectangles, cut (.+?)″ × (.+?)″, trim to (.+?)″ × (.+?)″ before sewing/);
      assert.ok(sizes, main);
      const [w, h, tw, th] = sizes.slice(1).map(Q.cutPlan.readNumber);
      assert.deepEqual([w, h, tw, th], [...stock, ...trim]);
      assert.ok(w >= tw && h >= th);
      const strips = detail.match(/^(\d+) strips (.+?)″ × width of fabric\. \d+ strips × (\d+) = 8 rectangles/);
      assert.ok(strips, detail);
      const height = Q.cutPlan.readNumber(strips[2]), across = height === h ? w : h;
      assert.ok(height === w || height === h);
      assert.equal(across * Number(strips[3]), 40);
      assert.equal(Number(strips[1]) * Number(strips[3]), 8);
      assert.equal(height * Number(strips[1]), amount.usedInches);
      assert.ok(amount.usedInches <= 36 * amount.value);
    }
  });
  test('guide: rowText for templates', () => { const hex = fx.shape('hexagon', { side: 2 }), tri = fx.custom([[0, 0], [3, 0], [0, 3]]);
    const g = CP.build(fx.state({ shapes: [hex, tri], fabrics: [fx.fabric('Navy', 'A')], pieces: [...fx.many(4, () => fx.piece(hex, { fabricId: 'A' })), fx.piece(tri, { fabricId: 'A' })] }));
    assert.deepEqual(CP.rowText(g.fabrics[0].rows[0], g.settings), { main: '4 Hexagon pieces (side 2″): cut with a template',
      detail: '1 strip 4″ × 18½″; each patch fits 4⅝″ × 4″ including the ¼″ seam allowance' });
    assert.equal(CP.rowText(g.fabrics[0].rows[1], g.settings).main, '1 Custom shape piece (finished size 3″ × 3″): cut with a template'); });
  test('guide: html escapes names; amounts, legend and boxes are present', () => { const st = quilt(); st.name = '<i>Q</i>';
    const html = CP.guideHtml(CP.build(st), st, realSwatch, {});
    assert.ok(html.includes('&lt;b&gt;Cream&lt;/b&gt;')); assert.ok(!html.includes('<b>Cream</b>')); assert.ok(html.includes('&lt;i&gt;Q&lt;/i&gt;'));
    for (const s of ['¼ yd', '7″', 'NEEDED', 'HAVE', 'For top fabrics by the yard, NEEDED adds 10% or 2″, whichever is greater, and rounds up in ⅛ yd steps.', '22 squares, cut 3½″ (finish 3″)',
      'Cut sizes include a ¼″ seam allowance. Amounts assume 40″ of usable fabric width.', 'mini-swatch empty']) assert.ok(html.includes(s), s); });   // Navy: 7 + 2 = 9; ÷ 36 = ¼ yd
  test('guide: the picture is small enough for a queen-size quilt', () => {
    assert.equal(CG.pictureDpi(36, 36), 33); assert.equal(CG.pictureDpi(120, 120), 10); assert.equal(CG.pictureDpi(6, 6), 100); assert.equal(CG.pictureDpi(400, 20), 10); });
  test('guide: save notices and selection changes do not re-render the page', () => {
    assert.equal(CG.shouldRerender('save-status'), false); assert.equal(CG.shouldRerender('selection'), false);
    assert.equal(CG.shouldRerender('cutting'), true); assert.equal(CG.shouldRerender('change'), true); });
  test('guide: the printed page repeats its header and carries the picture', () => { const sq = fx.shape('square', { size: 3 });
    const st = fx.state({ shapes: [sq], fabrics: [fx.fabric('Navy', 'A')], pieces: [fx.piece(sq, { fabricId: 'A' })] });
    const html = CP.guideHtml(CP.build(st), st, () => '', { print: true, picture: 'data:image/png;base64,AAAA' });
    assert.ok(html.includes('<thead>')); assert.ok(html.indexOf('Cut sizes include') < html.indexOf('</thead>')); assert.ok(html.includes('src="data:image/png;base64,AAAA"'));
    assert.ok(!CP.guideHtml(CP.build(st), st, () => '', {}).includes('<thead>')); });
  test('guide: triangles cut from squares', () => {
    assert.deepEqual(one(fx.shape('hst', { size: 3 }), 12), { main: '12 triangles from 6 squares 3⅞″ (finish 3″ on the short sides)', detail: '1 strip 3⅞″ × 23¼″; cut each square once on the diagonal; if making a square, press and square up to 3½″' });
    assert.equal(one(fx.shape('hst', { size: 3 }), 50).detail, '3 strips 3⅞″ × width of fabric. 2 strips × 10 + last strip × 5 = 25 squares; cut each square once on the diagonal; if making a square, press and square up to 3½″');
    assert.equal(one(fx.shape('hst', { size: 3 }), 2).main, '2 triangles from 1 square 3⅞″ (finish 3″ on the short sides)');
    assert.deepEqual(one(fx.shape('qst', { size: 6 }), 7), { main: '7 triangles from 2 squares 7¼″ (finish 6″ on the long side)', detail: '1 strip 7¼″ × 14½″; cut each square twice on the diagonal; 1 spare' }); });
  test.each('guide: a loose HST pair gives the unfinished square-up target', [
    { label: 'on the ruler', size: 2, seamAllowance: 0.375, target: '2¾″' },
    { label: 'resized sampler', size: 3.1875, seamAllowance: 0.25, target: '3 11/16″' },
    { label: 'off the ruler', size: 2.11, seamAllowance: 0.375, target: '2.86″' },
  ], ({ size, seamAllowance, target }) => {
    const { detail } = one(fx.shape('hst', { size }), 2, {}, { seamAllowance });
    assert.equal(Q.cutPlan.formatTarget(size + 2 * seamAllowance), target);
    assert.ok(detail.includes('if making a square, press and square up to ' + target), detail);
  });
  test('guide: a triangle cut large says to trim it, and is not an odd size', () => { const qst = fx.shape('qst', { size: 14.1421 });
    assert.equal(one(qst, 12).main,
      '12 triangles from 3 squares 15½″ (finish 14.1421″ on the long side) — cut large and trim after sewing');
    const g = CP.build(fx.state({ shapes: [qst], fabrics: [fx.fabric('Navy', 'A')], pieces: fx.many(12, () => fx.piece(qst, { fabricId: 'A' })) }));
    assert.equal(g.fabrics[0].rows[0].recipe.trim, true); assert.ok(!g.checks.some((c) => c.kind === 'odd'));
    assert.ok(!one(fx.shape('hst', { size: 3 }), 12).main.includes(' — cut large')); });
  test('guide: 60° triangles and diamonds', () => {
    assert.deepEqual(one(fx.shape('equilateral', { size: 4 }), 30), { main: '30 triangles (60°), finish 4″ on each side',
      detail: '2 strips 4¼″ × width of fabric. 2 strips × 15 = 30 triangles; trim each strip to 4.2141″ using the gauge in Print templates before slicing; cut with the 60° line of a straight ruler, turning the ruler after each cut.' });
    assert.deepEqual(one(fx.shape('diamond', { w: 2, h: 3.4641 }), 28), { main: '28 diamonds (60°), finish 2″ on each side',
      detail: '2 strips 2¼″ × width of fabric. 1 strip × 15 + last strip × 13 = 28 diamonds; trim each strip to 2.2321″ using the gauge in Print templates before slicing; trim the strip end at 60°, then cut slices 2.2321″ wide, measured square to the angled edge' });
    assert.ok(!one(fx.shape('equilateral', { size: 4 }), 30, {}, { seamAllowance: 0.5 }).detail.includes('blunt-tip')); });
  test('guide: odd sizes on angled strips name the strip or the slice width', () => {
    assert.equal(one(fx.shape('diamond', { w: 1.53073, h: 3.69552 }), 1).main, '1 diamond (45°), finish 2″ on each side');
    assert.equal(one(fx.shape('parallelogram', { w: 4.5, h: 2, slant: 2 }), 1).main, '1 parallelogram, finish 4½″ × 2″ — odd size: the exact slice width, about 3⅝″, is not a ruler size'); });
  // Plan fixture one(par, 7, { flipX: -1 }) changed for the T9 rule (only flipped parallelograms never say reversed); see the build log, Go back.
  test('guide: parallelograms, and reversed', () => { const par = fx.shape('parallelogram', { w: 4, h: 2, slant: 2 });
    assert.deepEqual(one(par, 7), { main: '7 parallelograms, finish 4″ × 2″',
      detail: '1 strip 2½″ × width of fabric; open the strip flat, right side up, one layer; trim the end at 45° leaning right ( / ), then cut slices 3⅜″ wide, measured square to the angled edge' });
    const flipped = one(par, 7, { flipX: -1 }); assert.equal(flipped.main, '7 parallelograms, finish 4″ × 2″'); assert.ok(flipped.detail.includes('leaning left ( \\ )'));
    const st = fx.state({ shapes: [par], fabrics: [fx.fabric('Navy', 'A')], pieces: [fx.piece(par, { fabricId: 'A' }), ...fx.many(7, () => fx.piece(par, { fabricId: 'A', flipX: -1 }))] });
    const g = CP.build(st), r = CP.rowText(g.fabrics[0].rows[1], g.settings);
    assert.equal(r.main, '7 parallelograms, finish 4″ × 2″, reversed'); assert.ok(r.detail.includes('leaning left ( \\ )')); });
  // A half diamond (a 60° diamond cut in half, 2″ short sides) and a half hexagon (2″ short side, 4″ long side); SMALL_HH has 1½″ and 3″.
  // The sentences are written out here, whole, as the quilter reads them.
  const HD = fx.custom([[0, 0], [3.4641, 0], [1.7321, 1]], 'Half diamond');
  const HH = fx.custom([[1, 0], [3, 0], [4, 1.7321], [0, 1.7321]], 'Half hexagon');
  const SMALL_HH = fx.custom([[0.75, 0], [2.25, 0], [3, 1.299], [0, 1.299]], 'Half hexagon');
  const HALF_DIAMOND_CUT = 'cut with the 30° line of a straight ruler (not the 60° line), turning the ruler after each cut';
  const HALF_HEXAGON_CUT = 'trim the strip end at 60°; from the sharp point measure 4⅞″ along that edge and cut at 60° the other way; turn the strip around for the next one';
  // The first row of the guide of n pieces of shape, with its words.
  const wordedRow = (shape, n, quilt) => { const g = guideOf(shape, n, {}, quilt), row = g.fabrics[0].rows[0]; return { row, text: CP.rowText(row, g.settings) }; };
  test('guide: half diamonds are trimmed before the angled cuts', () => {
    assert.deepEqual(one(HD, 18), { main: '18 half diamonds (from a 60° diamond), finish 2″ on the short sides',
      detail: '2 strips 1⅝″ × width of fabric. 1 strip × 14 + last strip × 4 = 18 half diamonds; trim each strip to 1.5387″ using the gauge in Print templates before slicing; ' + HALF_DIAMOND_CUT });
    assert.ok(!one(HD, 18).main.includes('odd size')); });
  test('guide: half hexagons are cut from strips, the long side measured along the trimmed end', () => {
    assert.deepEqual(one(HH, 10), { main: '10 half hexagons (60°), finish 2″ on the short sides, 4″ on the long side',
      detail: '1 strip 2¼″ × width of fabric; ' + HALF_HEXAGON_CUT }); });
  test('guide: a half hexagon off the ruler names its long side, or the strip and the long side', () => {
    const seam = { seamAllowance: 0.375 }, F = Q.cutPlan.formatInches, long = wordedRow(HH, 10, seam), both = wordedRow(SMALL_HH, 10, seam);
    assert.equal(long.text.main, '10 half hexagons (60°), finish 2″ on the short sides, 4″ on the long side'
      + ' — odd size: the exact long side, ' + F(long.row.recipe.exactSpacing) + ', is not a ruler size');
    assert.equal(both.text.main, '10 half hexagons (60°), finish 1½″ on the short sides, 3″ on the long side'
      + ' — odd size: the exact strip, ' + F(both.row.recipe.exactH) + ', and long side, ' + F(both.row.recipe.exactSpacing) + ', are not ruler sizes'); });
  test('guide: a strip the guide has no words for adds no cutting sentence and no stray "; "', () => {
    const g = guideOf(fx.shape('diamond', { w: 2, h: 3.4641 }), 28), row = g.fabrics[0].rows[0];
    const detail = CP.rowText({ ...row, recipe: { ...row.recipe, name: 'kite strip', trimStrip: undefined } }, g.settings).detail;
    assert.equal(detail, '2 strips 2¼″ × width of fabric. 1 strip × 15 + last strip × 13 = 28 kite strips'); assert.ok(!detail.endsWith('; ')); });
  // GUARDS: these pass before the guide has its new words, and pin what must not change.
  test('guide: even a small excess on a half diamond gets a trim gauge', () => {
    const { row, text } = wordedRow(fx.custom([[0, 1.0625], [1.8403, 0], [3.6806, 1.0625]], 'Half diamond'), 18);
    assert.equal(row.recipe.name, 'half diamond'); assert.ok(text.detail.includes('using the gauge in Print templates')); });
  test('guide: a half hexagon off the ruler on its strip only keeps the strip sentence (guard)', () => {
    const { row, text } = wordedRow(SMALL_HH, 10, { seamAllowance: 0.25 });
    assert.equal(row.recipe.name, 'half hexagon');
    assert.ok(text.main.endsWith(' — odd size: the exact strip, ' + Q.cutPlan.formatInches(row.recipe.exactH) + ', is not a ruler size'), text.main); });
  test('guide: a half diamond too wide for the fabric is a row and a warning that are too big (guard)', () => {
    const g = guideOf(fx.custom([[0, 0], [43.3013, 0], [21.6506, 12.5]], 'Half diamond'), 1), row = g.fabrics[0].rows[0];   // a 25″ side on 40″ fabric
    assert.equal(row.recipe.name, 'half diamond'); assert.equal(row.tooBig, true); assert.ok(g.checks.some((c) => c.kind === 'tooBig')); });
  test('guide: a half diamond and a half hexagon bought as precuts fit where their strips fit (guard)', () => {
    const bought = (shape, boughtAs) => { const g = CP.build(fx.state({ shapes: [shape], fabrics: [{ ...fx.fabric('Navy', 'f1'), boughtAs }], pieces: [fx.piece(shape, { fabricId: 'f1' })] }));
      return { unit: g.fabrics[0].amount.unit, miss: g.checks.some((c) => c.kind === 'unitMiss') }; };
    const fits = { 'half diamond': [HD, { charm: false, jellyRoll: true, fatQuarter: true }], 'half hexagon': [HH, { charm: true, jellyRoll: true, fatQuarter: true }] };
    for (const [name, [shape, units]] of Object.entries(fits)) for (const [unit, fit] of Object.entries(units))
      assert.deepEqual(bought(shape, unit), fit ? { unit, miss: false } : { unit: 'yd', miss: true }, name + ' as ' + unit); });
  test('guide: a fractional bolt width used in full must not lose length in the join instructions', () => {
    const fabricWidth = 20.05, seamAllowance = 0.25;
    const strip = (w) => one(fx.shape('rectangle', { w, h: 0.875 }), 2, {}, { fabricWidth, seamAllowance }).detail;
    const detail = strip(97.75);
    const count = Number(detail.match(/sew (\d+) full strips end to end/)?.[1]);
    assert.equal(count * fabricWidth - (count - 1) * 2 * seamAllowance, 98.25, detail);
    assert.ok(detail.includes('98¼″ long when joined'), detail);
    assert.ok(strip(96).includes('4 full strips and 1 piece 18⅜″ end to end with straight seams, then trim to 96½″'));
    const state = fx.oneShape(fx.shape('rectangle', { w: 97.75, h: 0.875 }), 2, {}, { fabricWidth, seamAllowance });
    for (const print of [false, true]) {
      const page = CP.guideHtml(CP.build(state), state, realSwatch, { print });
      assert.ok(page.includes('20.05″ of usable fabric width'));
      assert.ok(page.includes('sew 5 full strips end to end'));
    }
    const backing = fx.oneShape(fx.shape('square', { size: 3 }), 1, { x: 1.5, y: 1.5 }, {
      width: 88.25, height: 88.25, fabricWidth, seamAllowance, onHand: { A: { unit: 'yard', amount: 3 } },
    });
    const printed = CP.guideHtml(CP.build(backing), backing, realSwatch, { print: true });
    assert.ok(printed.includes('5 lengths of 96¼″, 20.05″ wide'));
    assert.ok(printed.includes(' at 20.05″ wide'));
  });
  test('guide: joins, too big and odd sizes', () => {
    assert.deepEqual(one(fx.shape('rectangle', { w: 55, h: 3 }), 5), { main: '5 rectangles, cut 55½″ × 3½″ (finish 55″ × 3″), joined',
      detail: '8 strips 3½″ × width of fabric; for each piece, sew 1 full strip and 1 piece 16″ end to end with a straight seam, 55½″ long when joined' });
    assert.equal(one(fx.shape('rectangle', { w: 90, h: 3 }), 1).detail, '3 strips 3½″ × width of fabric; for each piece, sew 2 full strips and 1 piece 11½″ end to end with straight seams, 90½″ long when joined');
    assert.equal(one(fx.shape('rectangle', { w: 39.75, h: 3 }), 4).detail, '8 strips 3½″ × width of fabric; for each piece, cut 2 pieces 20⅜″ and sew them end to end with a straight seam, 40¼″ long when joined');
    assert.deepEqual(one(fx.shape('rectangle', { w: 78.5, h: 1.5 }), 1, {}, { seamAllowance: 0.5 }), { main: '1 rectangle, cut 79½″ × 2½″ (finish 78½″ × 1½″), joined',
      detail: '3 strips 2½″ × width of fabric; for each piece, cut 3 pieces 27¼″ and sew them end to end with straight seams, then trim to 79½″' });
    assert.equal(one(fx.shape('hst', { size: 42 }), 2).detail, 'Too big for the fabric width: work this one out by hand. The amount allows 85¾″ of length.');
    assert.equal(one(fx.shape('square', { size: 3.9 }), 1).main, '1 square, cut 4½″, trim to 4.4″ before sewing (finish 3.9″)'); });

  test('guide: a full precut that needs trimming is never described as ready to sew', () => {
    for (const [boughtAs, size, target, stock] of [
      ['charm', 4.41, '4.91″', '1 charm square'], ['layerCake', 9.46, '9.96″', '1 layer cake square'],
    ]) {
      const shape = fx.shape('square', { size });
      const state = fx.state({ fabrics: [{ ...fx.fabric('Blue', 'A'), boughtAs }],
        shapes: [shape], pieces: [fx.at(shape, 0, 0, { fabricId: 'A' })] });
      const guide = CP.build(state);
      assert.equal(CP.rowText(guide.fabrics[0].rows[0], guide.settings).detail, 'use ' + stock);
      for (const print of [false, true]) {
        const page = CP.guideHtml(guide, state, realSwatch, { print });
        assert.ok(page.includes('trim to ' + target + ' before sewing'));
        assert.ok(page.includes('use ' + stock) && !page.includes('use ' + stock + ' as it is'));
      }
    }
  });

  test('guide: changing a trimmed patch into a verified full repeat retires its tick and updates the inspector', () => {
    const size = 4.41, shape = fx.shape('square', { size });
    const first = fx.at(shape, 0, 0, { fabricId: 'A' });
    const state = fx.state({ quilt: { width: 2 * size, height: 2 * size }, shapes: [shape], pieces: [first],
      fabrics: [{ ...fx.fabric('Blue', 'A'), boughtAs: 'charm' }, fx.fabric('White', 'B')] });
    const trimmed = CP.build(state).fabrics[0].rows[0];
    assert.ok(CP.cutLine(state, [first]).includes('trim to 4.91″'));
    state.quilt.cutDone = { [trimmed.key]: 1 };
    assert.ok(CP.build(state).fabrics[0].rows[0].tick.ticked);
    for (const [x, y] of [[size, 0], [0, size], [size, size]]) state.pieces.push(fx.at(shape, x, y, { fabricId: 'B' }));
    const guide = CP.build(state), whole = guide.fabrics.find((f) => f.fabricId === 'A').rows[0];
    assert.ok(!whole.tick.ticked && whole.key !== trimmed.key);
    assert.equal(CP.rowKey(whole, guide.settings), whole.key);
    assert.deepEqual(CP.rowText(whole, guide.settings),
      { main: '1 square, cut 5″ (finish 4½″)', detail: 'use 1 charm square as it is' });
    assert.equal(CP.cutLine(state, [first]), 'Cut 5″ square. Use as cut. It finishes 4½″.');
  });

  function starLayouts() {
    const loose = fx.viewFile(Q.sampleQuiltFiles.files['sawtooth-star']);
    const block = Q.blockLibrary.stateOf(fx.sampleBlocks().find((b) => b.slug === 'sawtooth-star'));
    const linked = fx.applyBlockEdit(block, Q.blocks.changeBlocks(block, block.layout.centre.grids[0].id,
      { across: 3, down: 3 }, Q.store.uid));
    return [loose, linked];
  }

  test('guide: complete Star edges measure the repeated squares and flying geese together', () => {
    for (const base of starLayouts()) {
      const state = Q.editCore.preview(base, Q.resizeDesign.resize(base, 36.03));
      const guide = CP.build(state), warning = Q.edgeFit.sizing(guide.checks);
      // Each edge has three 12″ blocks and two outer seam allowances.
      for (const side of ['top', 'left'])
        assert.ok(warning.text.includes(side + ' edge joins 9 pieces to measure 36½″ unfinished (target 36.53″)'), warning.text);
      // Each block contributes two squares and three triangles to an edge.
      // The top left square is shared by the two edges.
      assert.equal(warning.pieceIds.length, 2 * 3 * 5 - 1);
      assert.ok(!guide.asCut, 'individual patches cannot prove the size of the entire top');
      for (const print of [false, true])
        assert.ok(CP.guideHtml(guide, state, realSwatch, { print }).includes(warning.text));
    }
  });

  test('guide: incomplete Star edges warn about short patches without guessing an edge length', () => {
    const base = fx.viewFile(Q.sampleQuiltFiles.files['sawtooth-star']);
    const goose = base.shapes.find(s => s.type === 'isoTriangle');
    const ids = base.pieces.filter(p => p.shapeId === goose.id).map(p => p.id);
    const partial = Q.editCore.preview(base, Q.quiltEdits.removePieces(base, ids));
    const state = Q.editCore.preview(partial, Q.resizeDesign.resize(partial, 36.03));
    const guide = CP.build(state), warning = Q.edgeFit.sizing(guide.checks);
    assert.ok(warning.text.includes('round down'), warning.text);
    assert.equal(warning.pieceIds.length, 45);
    assert.ok(!guide.asCut && !Q.productionCuts.analyze(state).mismatch);
    for (const print of [false, true])
      assert.ok(CP.guideHtml(guide, state, realSwatch, { print }).includes(warning.text));
  });

  test('guide: loose and linked Sawtooth Stars give the same square trim targets after resizing', () => {
    for (const base of starLayouts()) {
      const state = Q.editCore.preview(base, Q.resizeDesign.resize(base, 36.5));
      const guide = CP.build(state);
      for (const print of [false, true]) {
        const page = CP.guideHtml(guide, state, realSwatch, { print });
        // Three blocks span the quilt. Each has ¼, ½ and ¼ of a block across.
        assert.ok(page.includes('36 squares, cut 3⅝″, trim to 3.5417″ before sewing'));
        assert.ok(page.includes('9 squares, cut 6⅝″, trim to 6.5833″ before sewing'));
      }
    }
  });
  test('guide: only the second hand of a template is reversed', () => { const a = fx.shape('rightTriangle', { w: 4, h: 3 });
    const st = fx.state({ shapes: [a], fabrics: [fx.fabric('Navy', 'A')], pieces: [fx.piece(a, { fabricId: 'A' }), fx.piece(a, { fabricId: 'A', flipX: -1 })] });
    const g = CP.build(st), mains = g.fabrics[0].rows.map((r) => CP.rowText(r, g.settings).main);
    assert.equal(mains.filter((m) => m.endsWith(', reversed: turn the template over')).length, 1);
    assert.equal(one(a, 3).main.includes('reversed'), false); assert.equal(one(a, 3, { flipX: -1 }).main.includes('reversed'), false);
    const html = CP.guideHtml(g, st, () => '', {}); assert.equal((html.match(/class="cg-outline"/g) || []).length, 2); assert.ok(html.includes('scale(-1 1)')); });
  test('guide: the outline shows each row\'s hand as placed; a reversed row names the template to turn over', () => {
    const a = fx.shape('rightTriangle', { w: 4, h: 3 }), b = fx.shape('rightTriangle', { w: 3, h: 4 }), navy = fx.fabric('Navy', 'A');
    const flippedOnly = fx.state({ shapes: [a], fabrics: [navy], pieces: fx.many(2, () => fx.piece(a, { fabricId: 'A', flipX: -1 })) });
    assert.ok(CP.guideHtml(CP.build(flippedOnly), flippedOnly, () => '', {}).includes('scale(-1 1)'));
    const both = fx.state({ shapes: [a, b], fabrics: [navy], pieces: [fx.piece(a, { fabricId: 'A' }), fx.piece(b, { fabricId: 'A' })] }), g = CP.build(both);
    assert.equal(CP.rowText(g.fabrics[0].rows[1], g.settings).main, '1 Right triangle piece (base 4″, height 3″): cut with a template, reversed: turn the template over');
    assert.ok(!CP.guideHtml(g, both, () => '', {}).includes('scale(-1 1)')); });
  test('guide: backing, binding, batting for 50 × 65', () => { const sq = fx.shape('square', { size: 3 });
    const st = fx.state({ shapes: [sq], fabrics: [fx.fabric('Navy', 'A')], pieces: [fx.at(sq, 0, 0, { fabricId: 'A' })], quilt: { width: 50, height: 65 } });
    const g = CP.build(st), html = CP.guideHtml(g, st, () => '', {}); assert.ok(g.finishing);
    for (const s of ['Backing (4″ extra each side)', '3¼ yd', '2 lengths of 58″, 40″ wide; or 1¾ yd of 108″ wide backing', '7 strips 2½″', '⅝ yd', 'at least 58″ × 73″',
      'Twin size (72″ × 90″) covers it; sizes differ by maker']) assert.ok(html.includes(s), s);
    assert.ok(!html.includes('is enough')); });
  test('guide: the batting size sits in one cell across the CUTS USE and NEEDED columns', () => { const sq = fx.shape('square', { size: 3 });
    const st = fx.state({ shapes: [sq], fabrics: [fx.fabric('Navy', 'A')], pieces: [fx.at(sq, 0, 0, { fabricId: 'A' })], quilt: { width: 50, height: 65 } });
    const html = CP.guideHtml(CP.build(st), st, () => '', {}), row = (name) => html.split('<tr').find((r) => r.includes('<td>' + name)).split('</tr>')[0];
    assert.ok(row('Batting').includes('<td class="num" colspan="2">at least 58″ × 73″</td>')); assert.ok(!row('Batting').includes('<td class="num"></td>'));
    assert.equal(count(row('Batting'), '<td'), 4); assert.equal(count(row('Backing'), '<td'), 5); assert.equal(count(row('Binding'), '<td'), 5);   // name, figure, two boxes; the others add CUTS USE
    assert.ok(!row('Backing').includes('colspan')); assert.ok(!row('Binding').includes('colspan')); });
  test('guide: a backing one length fewer is offered with the extra it leaves, between the standard and the wide answers', () => { const sq = fx.shape('square', { size: 3 });
    const page = (quilt) => { const st = fx.state({ shapes: [sq], fabrics: [fx.fabric('Navy', 'A')], pieces: [fx.at(sq, 0, 0, { fabricId: 'A' })], quilt });
      return CP.guideHtml(CP.build(st), st, () => '', {}); };
    assert.ok(page({ width: 76, height: 76, fabricWidth: 42 }).includes(
      '3 lengths of 84″, 42″ wide; or 2 lengths of 84″ (4¾ yd) if 3½″ extra on two sides is enough; or 2½ yd of 108″ wide backing'));   // 2 × 42 − 1 seam = 83 across 76: 3½″ each side
    assert.ok(page({ width: 34, height: 34 }).includes(
      '2 lengths of 42″, 40″ wide; or 1 length of 42″ (1¼ yd) if 3″ extra on two sides is enough; or 1¼ yd of 108″ wide backing')); });   // 40 across 34: 3″ each side
  test('guide: batting names no size when the quilt needs more than the largest', () => { const sq = fx.shape('square', { size: 3 });
    const st = fx.state({ shapes: [sq], fabrics: [fx.fabric('Navy', 'A')], pieces: [fx.at(sq, 0, 0, { fabricId: 'A' })], quilt: { width: 113, height: 113 } });
    const html = CP.guideHtml(CP.build(st), st, () => '', {});
    assert.ok(html.includes('at least 121″ × 121″')); assert.ok(!html.includes('covers it')); });   // 113 + 8 = 121, past the 120″ King
  test('guide: making several leaves the backing out and says why', () => { const sq = fx.shape('square', { size: 3 });
    const st = fx.state({ shapes: [sq], pieces: [fx.piece(sq)], quilt: { copies: 12 } }), g = CP.build(st), html = CP.guideHtml(g, st, () => '', {});
    assert.equal(g.finishing, null); assert.ok(html.includes('Backing, binding and batting are left out: the guide can\'t tell how the 12 copies will be set together.'));
    assert.ok(html.includes('Amounts are for 12 copies of this design.')); assert.ok(!html.includes('Batting')); assert.equal(g.fabrics[0].rows[0].count, 12); });
  test('guide: a square backing prints its one option once; one binding strip is singular', () => { const sq = fx.shape('square', { size: 3 });
    const page = (quilt) => { const st = fx.state({ shapes: [sq], fabrics: [fx.fabric('Navy', 'A')], pieces: [fx.at(sq, 0, 0, { fabricId: 'A' })], quilt });
      return CP.guideHtml(CP.build(st), st, () => '', {}); };
    const square = page({});
    assert.equal(count(square, 'lengths of 44″'), 1); assert.equal(count(square, '2 lengths of 44″, 40″ wide; or 1¼ yd of 108″ wide backing'), 1);
    const wide = page({ fabricWidth: 106 });
    assert.equal(count(wide, '1 length of 44″, 106″ wide'), 1); assert.ok(!wide.includes('108″ wide backing'));
    assert.ok(page({ width: 6, height: 6 }).includes('1 strip 2½″; cut straight across the fabric, not on the bias. Add 2″ for squaring')); });
  test('guide: checks from the quilt, then from the rows', () => { const sq = fx.shape('square', { size: 3 }), hex = fx.shape('hexagon', { side: 2 });
    const st = fx.state({ shapes: [sq, hex], fabrics: [fx.fabric('Navy', 'A')], pieces: [fx.at(sq, 0, 0, { fabricId: 'A' }), { ...fx.at(sq, 0, 0, { fabricId: 'A' }), id: 'copy' }, fx.at(hex, 10, 10), fx.at(hex, 20, 20)] });
    const g = CP.build(st); assert.deepEqual(g.checks.map((c) => c.kind), ['noFabric', 'duplicate', 'uncovered', 'template']);
    assert.equal(g.checks[3].text, '2 pieces need a template (Hexagon): print it at full size with Print templates'); assert.equal(g.checks[3].level, 'info'); assert.equal(g.checks[3].pieceIds.length, 2);
    assert.deepEqual(g.fabrics.map((f) => [f.letter, f.warn]), [['A', true], ['–', true]]); });
  test('guide: a piece too big for the fabric is a warning', () => { const h = fx.shape('hst', { size: 42 });
    const g = CP.build(fx.state({ shapes: [h], fabrics: [fx.fabric('Navy', 'A')], pieces: [fx.at(h, 0, 0, { fabricId: 'A' })], quilt: { width: 42, height: 42 } }));
    const c = g.checks.find((k) => k.kind === 'tooBig'); assert.equal(c.level, 'warn'); assert.equal(c.text, '1 piece is too big for the fabric width: work it out by hand'); assert.equal(g.fabrics[0].warn, true); });
  test('guide: a clean quilt marks nothing', () => { const big = fx.shape('square', { size: 36 });
    const g = CP.build(fx.state({ shapes: [big], fabrics: [fx.fabric('Navy', 'A')], pieces: [fx.at(big, 0, 0, { fabricId: 'A' })] }));
    assert.deepEqual(g.checks, []); assert.equal(g.fabrics[0].warn, false); });
  test('guide: the checks block, with Show where it can work', () => { const sq = fx.shape('square', { size: 3 });
    const st = fx.state({ shapes: [sq], pieces: [fx.at(sq, 0, 0), { ...fx.piece(sq), id: 'orphan', shapeId: 'nope' }] });
    const g = CP.build(st), html = CP.guideHtml(g, st, () => '', {});
    assert.ok(html.includes('CHECK BEFORE YOU CUT')); assert.ok(html.includes('1 piece has no fabric')); assert.ok(html.indexOf('CHECK BEFORE YOU CUT') < html.indexOf('NEEDED'));
    assert.equal(g.checks[0].kind, 'missingShape'); assert.ok(!html.includes('data-check="0"')); assert.ok(html.includes('data-check="1"'));
    assert.ok(!CP.guideHtml(g, st, () => '', { print: true }).includes('data-check=')); });
  test('guide: reads the quilt\'s settings through the clamps', () => { const sq = fx.shape('square', { size: 3 });
    const g = CP.build(fx.state({ shapes: [sq], pieces: [fx.piece(sq)], quilt: { seamAllowance: 0.5, fabricWidth: 5000, copies: 3 } }));
    assert.equal(g.settings.seam, 0.5); assert.equal(g.settings.width, 120); assert.equal(g.fabrics[0].rows[0].count, 3); assert.equal(g.fabrics[0].rows[0].recipe.cutW, 4); });
  test('guide: typed settings are refused, never clamped', () => {
    assert.deepEqual(CP.acceptSetting('fabricWidth', '42.5'), { ok: true, value: 42.5 });
    assert.deepEqual(CP.acceptSetting('fabricWidth', '42,5'), { ok: false, message: 'Fabric width: 20″ to 120″' });
    assert.equal(CP.acceptSetting('fabricWidth', '5000').ok, false); assert.equal(CP.acceptSetting('fabricWidth', '').ok, false);
    assert.equal(CP.acceptSetting('wastePercent', '-1').ok, false); assert.deepEqual(CP.acceptSetting('backingOverage', '6'), { ok: true, value: 6 });
    assert.deepEqual(CP.acceptSetting('copies', '2.5'), { ok: false, message: 'Make: a whole number from 1 to 200' });
    assert.deepEqual(CP.acceptSetting('copies', ' 12 '), { ok: true, value: 12 }); assert.deepEqual(CP.acceptSetting('seamAllowance', '0.375'), { ok: true, value: 0.375 }); });
  test('guide: the seam and binding lists are written from the table', () => {
    assert.equal(CP.settingOptionsHtml('seamAllowance'),
      '<option value="0.125">⅛″</option><option value="0.25">¼″</option><option value="0.375">⅜″</option><option value="0.5">½″</option>');
    assert.equal(CP.settingOptionsHtml('bindingStripWidth'), '<option value="2.25">2¼″</option><option value="2.5">2½″</option>');
  });
  test('guide: cutLine, one line when every selected piece is the same cut', () => {
    const sq = fx.shape('square', { size: 3 }), re = fx.shape('rectangle', { w: 6, h: 3 }), h = fx.shape('hst', { size: 3 }), q = fx.shape('qst', { size: 6 }),
      d = fx.shape('diamond', { w: 2, h: 3.4641 }), t = fx.shape('isoTriangle', { w: 2, h: 6 });
    const st = fx.state({ shapes: [sq, re, h, q, d, t] }), line = (...ps) => CP.cutLine(st, ps);
    assert.equal(line(fx.piece(sq)), 'Cut 3½″ square. It finishes 3″ once the ¼″ seams are sewn.');
    assert.equal(line(fx.piece(sq), fx.piece(sq)), 'Cut 3½″ square. It finishes 3″ once the ¼″ seams are sewn.');
    assert.equal(line(fx.piece(re)), 'Cut 6½″ × 3½″. It finishes 6″ × 3″ once the ¼″ seams are sewn.');
    assert.equal(line(fx.piece(h)), 'Cut 3⅞″ square, once on the diagonal: 2 triangles. Each finishes 3″ on the short sides once the ¼″ seams are sewn.');
    assert.equal(line(fx.piece(q)), 'Cut 7¼″ square, twice on the diagonal: 4 triangles. Each finishes 6″ on the long side once the ¼″ seams are sewn.');
    assert.equal(line(fx.piece(d)), 'Cut from a 2¼″ strip: see the cutting guide. Trim the strip to 2.2321″ before slicing. It finishes 2″ on each side.');
    assert.equal(line(fx.piece(t)), 'Cut with a template: patch 6½″ × 2⅝″ with seam allowance');
    assert.equal(line(fx.piece(sq), fx.piece(re)), ''); assert.equal(line({ ...fx.piece(sq), shapeId: 'nope' }), ''); assert.equal(line(), ''); });
  test('guide: cutLine is empty for two hands of one template', () => {
    const a = fx.shape('rightTriangle', { w: 4, h: 3 }), b = fx.shape('rightTriangle', { w: 3, h: 4 }), st = fx.state({ shapes: [a, b] });
    assert.equal(CP.cutLine(st, [fx.piece(a), fx.piece(b)]), ''); assert.equal(CP.cutLine(st, [fx.piece(a), fx.piece(a, { flipX: -1 })]), '');
    assert.equal(CP.cutLine(st, [fx.piece(a), fx.piece(b, { flipX: -1 })]), 'Cut with a template: patch 5″ × 3¾″ with seam allowance'); });
  test('guide: cutLine works each shape out once and stops at the first different cut', () => {
    const sq = fx.shape('square', { size: 3 }), c = fx.shape('circle', { d: 4 }), st = fx.state({ shapes: [sq, c] });
    const recipeFor = Q.cutPlan.recipeFor; let calls = 0; Q.cutPlan.recipeFor = (...args) => { calls++; return recipeFor(...args); };
    try {
      assert.equal(CP.cutLine(st, fx.many(500, () => fx.piece(c))), 'Cut with a template: patch 4½″ × 4½″ with seam allowance'); assert.equal(calls, 1);
      calls = 0; assert.equal(CP.cutLine(st, [fx.piece(sq), ...fx.many(500, () => fx.piece(c))]), ''); assert.equal(calls, 2);
    } finally { Q.cutPlan.recipeFor = recipeFor; } });
  test('guide: cutLine on four pieces of one shape at one scale works the cut out once; a missing or unreadable shape, or another scale, leaves no line', () => {
    const sq = fx.shape('square', { size: 3 }), flat = fx.custom([[0, 0], [3, 0], [6, 0]]), st = fx.state({ shapes: [sq, flat] });
    const threeAnd = (last) => [...fx.many(3, () => fx.piece(sq, { scale: 2 })), last];
    const recipeFor = Q.cutPlan.recipeFor; let calls = 0; Q.cutPlan.recipeFor = (...args) => { calls++; return recipeFor(...args); };
    try {
      assert.equal(CP.cutLine(st, threeAnd(fx.piece(sq, { scale: 2 }))), 'Cut 6½″ square. It finishes 6″ once the ¼″ seams are sewn.'); assert.equal(calls, 1);
      assert.equal(CP.cutLine(st, threeAnd({ ...fx.piece(sq, { scale: 2 }), shapeId: 'nope' })), '', 'missing shape');
      assert.equal(CP.cutLine(st, threeAnd(fx.piece(flat, { scale: 2 }))), '', 'unreadable shape');
      assert.equal(CP.cutLine(st, threeAnd(fx.piece(sq))), '', 'another scale');
    } finally { Q.cutPlan.recipeFor = recipeFor; } });
  // The side panel's cut line for one piece of shape, in a quilt with these settings. Each test builds the shape the sentence's
  // table row names and writes the sentence out whole, as the quilter reads it.
  const lineOf = (shape, quilt = {}) => CP.cutLine(fx.state({ shapes: [shape], quilt }), [fx.piece(shape)]);
  test('panel cut line: a square says what it finishes', () => {
    assert.equal(lineOf(fx.shape('square', { size: 3 })), 'Cut 3½″ square. It finishes 3″ once the ¼″ seams are sewn.'); });
  test('panel cut line: a rectangle keeps the cut\'s order', () => {
    assert.equal(lineOf(fx.shape('rectangle', { w: 6, h: 3 })), 'Cut 6½″ × 3½″. It finishes 6″ × 3″ once the ¼″ seams are sewn.');
    assert.equal(lineOf(fx.shape('rectangle', { w: 3, h: 6 })), 'Cut 6½″ × 3½″. It finishes 6″ × 3″ once the ¼″ seams are sewn.'); });
  test('panel cut line: a rounded rectangle or square gives the design trim target', () => {
    assert.equal(lineOf(fx.shape('square', { size: 3.03 })), 'Cut 3⅝″ square. To match the design, trim to 3.53″ before sewing.');
    assert.equal(lineOf(fx.shape('rectangle', { w: 6.01, h: 3 })), 'Cut 6⅝″ × 3½″. To match the design, trim to 6.51″ × 3½″ before sewing.');
  });
  test('panel cut line: a half-square triangle', () => {
    assert.equal(lineOf(fx.shape('hst', { size: 3 })),
      'Cut 3⅞″ square, once on the diagonal: 2 triangles. Each finishes 3″ on the short sides once the ¼″ seams are sewn.'); });
  test('panel cut line: a quarter-square triangle', () => {
    assert.equal(lineOf(fx.shape('qst', { size: 6 })),
      'Cut 7¼″ square, twice on the diagonal: 4 triangles. Each finishes 6″ on the long side once the ¼″ seams are sewn.'); });
  test('panel cut line: a triangle to trim says to trim outside the seam points', () => {
    assert.equal(lineOf(fx.shape('qst', { size: 16.97 })),
      'Cut 18¼″ square, twice on the diagonal: 4 triangles. Cut large: each finishes 16.97″ on the long side. After sewing, trim ¼″ outside the seam points.');
    assert.equal(lineOf(fx.shape('hst', { size: 16.97 })),
      'Cut 18″ square, once on the diagonal: 2 triangles. Cut large: each finishes 16.97″ on the short sides. After sewing, trim ¼″ outside the seam points.'); });
  test('panel cut line: a strip says what it finishes', () => {
    assert.equal(lineOf(fx.shape('diamond', { w: 2, h: 3.4641 })), 'Cut from a 2¼″ strip: see the cutting guide. Trim the strip to 2.2321″ before slicing. It finishes 2″ on each side.');
    assert.equal(lineOf(fx.shape('equilateral', { size: 4 })), 'Cut from a 4¼″ strip: see the cutting guide. Trim the strip to 4.2141″ before slicing. It finishes 4″ on each side.');
    assert.equal(lineOf(fx.shape('parallelogram', { w: 4, h: 2, slant: 2 })), 'Cut from a 2½″ strip: see the cutting guide. It finishes 4″ × 2″; the strip includes the ¼″ seams.'); });
  test('panel cut line: a half hexagon gives both measures', () => {
    assert.equal(lineOf(HH), 'Cut from a 2¼″ strip: see the cutting guide. It finishes 2″ on the short sides, 4″ on the long side; the strip includes the ¼″ seams.'); });
  test('panel cut line: an odd strip', () => {
    assert.equal(lineOf(fx.shape('diamond', { w: 1.53073, h: 3.69552 })),
      'Cut from a 2″ strip: see the cutting guide. Trim the strip to 1.9142″ before slicing. It finishes 2″ on each side.'); });
  test('panel cut line: a half diamond cut a little large', () => {
    assert.equal(lineOf(HD), 'Cut from a 1⅝″ strip: see the cutting guide. Trim the strip to 1.5387″ before slicing. It finishes 2″ on the short sides.'); });
  test('panel cut line: the seam in the sentence follows the quilt\'s setting', () => {
    const seam = { seamAllowance: 0.375 };
    assert.equal(lineOf(fx.shape('square', { size: 3 }), seam), 'Cut 3¾″ square. It finishes 3″ once the ⅜″ seams are sewn.');
    assert.equal(lineOf(fx.shape('diamond', { w: 2, h: 3.4641 }), seam), 'Cut from a 2½″ strip: see the cutting guide. Trim the strip to 2.4821″ before slicing. It finishes 2″ on each side.');
    assert.equal(lineOf(fx.shape('qst', { size: 16.97 }), seam),
      'Cut 19″ square, twice on the diagonal: 4 triangles. Cut large: each finishes 16.97″ on the long side. After sewing, trim ⅜″ outside the seam points.'); });
  // GUARD: this passes before the line has its new words, and pins what must not change.
  test('panel cut line: a template line is unchanged (guard)', () => {
    assert.equal(lineOf(fx.shape('isoTriangle', { w: 2, h: 6 })), 'Cut with a template: patch 6½″ × 2⅝″ with seam allowance');
    assert.equal(lineOf(fx.shape('circle', { d: 4 })), 'Cut with a template: patch 4½″ × 4½″ with seam allowance'); });
  test('guide: a joined cut says joined', () => {
    const { main } = one(fx.shape('rectangle', { w: 55, h: 3 }), 5);
    assert.equal(main, '5 rectangles, cut 55½″ × 3½″ (finish 55″ × 3″), joined'); assert.ok(!main.includes('pieced'), main); });
  // stripLine(shape, state): the dialog's line under the size boxes, worked out for a piece at 100%.
  const stripOf = (shape, quilt = {}, pieces = []) => CP.stripLine(shape, fx.state({ shapes: [shape], pieces, quilt }));
  test('guide: stripLine is empty unless the shape is cut from a strip', () => {
    assert.equal(stripOf(fx.shape('square', { size: 3 })), ''); assert.equal(stripOf(fx.shape('quarterDiamond', { side: 2 })), '');
    assert.equal(stripOf(fx.custom([[0, 0], [1, 0]])), '', 'unreadable outline'); });
  test.each('guide: stripLine uses the cut width and quilt seam allowance', [
    { label: 'equilateral triangle', type: 'equilateral', params: { size: 4 }, line: '4¼″ strip · trim to 4.2141″ (¼″ seams)' },
    { label: '45° diamond', type: 'angleDiamond', params: { side: 3, angle: 45 }, line: '2⅝″ strip · trim to 2.6213″ (¼″ seams)' },
    { label: 'half diamond', type: 'halfDiamond', params: { side: 2 }, line: '1⅝″ strip · trim to 1.5387″ (¼″ seams)' },
    { label: '60° diamond', type: 'angleDiamond', params: { side: 2, angle: 60 }, line: '2¼″ strip · trim to 2.2321″ (¼″ seams)' },
    { label: '60° diamond at ⅜″', type: 'angleDiamond', params: { side: 2, angle: 60 }, quilt: { seamAllowance: 0.375 }, line: '2½″ strip · trim to 2.4821″ (⅜″ seams)' },
    { label: 'equilateral triangle at ½″', type: 'equilateral', params: { size: 4 }, quilt: { seamAllowance: 0.5 }, line: '5″ strip · trim to 4.9641″ (½″ seams)' },
    { label: 'odd-size 45° diamond', type: 'angleDiamond', params: { side: 2, angle: 45 },
      line: '2″ strip · trim to 1.9142″ (¼″ seams)' },
  ], ({ type, params, quilt, line }) => assert.equal(stripOf(fx.shape(type, params), quilt), line));
  test('guide: stripLine is empty when a placed piece of the shape is not at 100%', () => {
    const d = fx.shape('angleDiamond', { side: 2, angle: 60 }), other = fx.shape('square', { size: 3 }), line = '2¼″ strip · trim to 2.2321″ (¼″ seams)';
    const of = (...pieces) => CP.stripLine(d, fx.state({ shapes: [d, other], pieces }));
    assert.equal(of(fx.piece(d, { scale: 1.25 })), ''); assert.equal(of(fx.piece(d), fx.piece(d, { scale: 0.5 })), '', 'any one piece');
    assert.equal(of(fx.piece(d)), line); assert.equal(of(), line, 'no piece placed');
    assert.equal(of(fx.piece(d), fx.piece(other, { scale: 2 })), line, 'another shape\'s scale does not count');
    const bare = { type: d.type, params: d.params, points: d.points };
    assert.equal(CP.stripLine(bare, fx.state({ shapes: [d], pieces: [{ ...fx.piece(d, { scale: 2 }), shapeId: undefined }] })), line, 'a shape with no id is never matched'); });
  test('guide: stripLine still gives the line for a piece at 100% within rounding', () => {
    // Resize design there and back leaves a scale such as 0.9999999999999999.
    const d = fx.shape('angleDiamond', { side: 2, angle: 60 }), line = '2¼″ strip · trim to 2.2321″ (¼″ seams)';
    for (const scale of [0.9999999999999999, 1.0000000000000002]) assert.equal(CP.stripLine(d, fx.state({ shapes: [d], pieces: [fx.piece(d, { scale })] })), line, String(scale)); });
  test('guide: an accepted setting clears the refused one\'s message', () => { const box = document.createElement('div');
    box.innerHTML = '<div class="cg-setting"><label><input data-setting="fabricWidth"></label><small class="cg-setting-msg"></small></div>'
      + '<div class="cg-setting"><label><input data-setting="wastePercent"></label><small class="cg-setting-msg"></small></div>';
    const inputs = [...box.querySelectorAll('input')], [width, waste] = inputs, msg = (i) => i.closest('.cg-setting').querySelector('.cg-setting-msg').textContent;
    width.value = '42,5'; assert.deepEqual(CG.checkSettingBox(inputs, width), { ok: false, message: 'Fabric width: 20″ to 120″' });
    assert.equal(msg(width), 'Fabric width: 20″ to 120″'); assert.equal(width.getAttribute('aria-invalid'), 'true');
    waste.value = '12'; assert.deepEqual(CG.checkSettingBox(inputs, waste), { ok: true, value: 12 });
    assert.equal(msg(width), ''); assert.ok(width.getAttribute('aria-invalid') !== 'true'); assert.equal(msg(waste), ''); });
  test('guide: neededTextByFabric, keyed for the inspector, without running the checks', () => { const sq = fx.shape('square', { size: 5 });
    const st = fx.state({ shapes: [sq], fabrics: [fx.fabric('Navy', 'A')], pieces: [...fx.many(40, () => fx.piece(sq, { fabricId: 'A' })), fx.piece(sq)] });
    const run = Q.quiltChecks.run; Q.quiltChecks.run = () => { throw new Error('checks ran'); };
    try { assert.deepEqual([...CP.neededTextByFabric(st)], [['A', '1⅛ yd'], ['', '¼ yd']]); } finally { Q.quiltChecks.run = run; } });
  test('guide: the legend and the odd-size check print the numbers the plan uses', () => {
    assert.equal(Q.yardage.squaringInches, 2); assert.equal(Q.cutPlan.oddMargin, 0.0625);
    const sq = fx.shape('square', { size: 3.9 }), st = fx.state({ shapes: [sq], fabrics: [fx.fabric('Navy', 'A')], pieces: [fx.piece(sq, { fabricId: 'A' })] });
    const legend = () => CP.guideHtml(CP.build(st), st, () => '', {}), odd = () => CP.build(st).checks.find((c) => c.kind === 'odd').text;
    assert.ok(legend().includes('For top fabrics by the yard, NEEDED adds 10% or 2″, whichever is greater, and rounds up in ⅛ yd steps.')); assert.equal(odd(), '1 piece has an odd size: the cut is rounded up by more than 1⁄16″');
    const squaring = Q.yardage.squaringInches, margin = Q.cutPlan.oddMargin; Q.yardage.squaringInches = 3; Q.cutPlan.oddMargin = 0.125;
    try { assert.ok(legend().includes('or 3″, whichever is greater')); assert.ok(odd().endsWith('more than 1⁄8″')); }
    finally { Q.yardage.squaringInches = squaring; Q.cutPlan.oddMargin = margin; } });
  test('guide: a quilt picture that cannot be drawn is logged, and told to the quilter only for the current opening', async () => {
    const renderCanvas = Q.exporter.renderCanvas, toast = Q.ui.toast, error = console.error, toasts = [], logged = [];
    Q.exporter.renderCanvas = () => Promise.reject(new Error('no canvas')); Q.ui.toast = (m) => toasts.push(m); console.error = (e) => logged.push(e);
    try {
      assert.equal(await CG.drawPicture(fx.state({}), () => true), ''); assert.deepEqual(toasts, ['The quilt picture could not be drawn; the guide will print without it']);
      assert.equal(await CG.drawPicture(fx.state({}), () => false), ''); assert.equal(toasts.length, 1); assert.equal(logged.length, 2);
    } finally { Q.exporter.renderCanvas = renderCanvas; Q.ui.toast = toast; console.error = error; } });
  test('guide: on screen each fabric\'s rows are one list', () => {
    const sqs = [3, 4, 5].map((size) => fx.shape('square', { size }));
    const st = fx.state({ shapes: sqs, fabrics: [fx.fabric('Navy', 'A'), fx.fabric('Cream', 'B')],
      pieces: [...sqs.map((s) => fx.piece(s, { fabricId: 'A' })), fx.piece(sqs[0], { fabricId: 'B' })] });
    const g = CP.build(st), sections = CP.guideHtml(g, st, () => '', {}).match(/<section class="cg-fabric">[\s\S]*?<\/section>/g);
    assert.deepEqual(g.fabrics.map((f) => f.rows.length), [3, 1]); assert.equal(sections.length, 2);
    sections.forEach((section, i) => {
      const fabric = g.fabrics[i], mains = fabric.rows.map((r) => CP.rowText(r, g.settings).main);
      assert.ok(!section.includes('cg-keep'), fabric.name); assert.equal(count(section, '<ul class="cg-rows">'), 1, fabric.name);
      assert.ok(/^<section class="cg-fabric">\s*<h2>[\s\S]*?<\/h2>\s*<ul class="cg-rows">/.test(section), fabric.name);
      assert.deepEqual(rowMains(section), mains, fabric.name);
    });
  });
  test('guide: the printed page keeps a fabric heading with its first row', () => {
    const sqs = [3, 4, 5].map((size) => fx.shape('square', { size }));
    const st = fx.state({ shapes: sqs, fabrics: [fx.fabric('Navy', 'A')], pieces: sqs.map((s) => fx.piece(s, { fabricId: 'A' })) });
    const g = CP.build(st), section = CP.guideHtml(g, st, () => '', { print: true }).match(/<section class="cg-fabric">[\s\S]*?<\/section>/)[0];
    assert.ok(/<div class="cg-keep"><h2>[\s\S]*?<\/h2>\s*<ul class="cg-rows"><li>[\s\S]*?<\/li><\/ul><\/div>/.test(section));
    assert.equal(section.match(/<li[\s>]/g).length, 3);
    assert.equal(section.match(/<div class="cg-keep">[\s\S]*?<\/div>/)[0].match(/<li[\s>]/g).length, 1);
    const [kept, rest] = section.split('</div>'), mains = g.fabrics[0].rows.map((r) => CP.rowText(r, g.settings).main);
    assert.deepEqual(rowMains(kept), mains.slice(0, 1));
    assert.equal(count(rest, '<ul class="cg-rows">'), 1); assert.deepEqual(rowMains(rest), mains.slice(1));
  });
  test('guide: the picture is a blob URL, and a canvas too big to draw is reported', async () => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 4, height: 4 });
    const url = await CG.pictureUrl(canvas);
    assert.ok(url.startsWith('blob:'));
    let rejected = null;
    await CG.pictureUrl({ toBlob: (done) => done(null) }).catch((err) => { rejected = err; });
    assert.ok(rejected instanceof Error);
    const calls = [], real = URL.revokeObjectURL;
    URL.revokeObjectURL = (u) => calls.push(u);
    try { CG.releasePicture(url); CG.releasePicture(''); } finally { URL.revokeObjectURL = real; real.call(URL, url); }
    assert.deepEqual(calls, [url]);
  });
  test('guide: a refused setting says why outside the label', () => {
    const box = document.createElement('div');
    box.innerHTML = '<div class="cg-setting"><label><input data-setting="fabricWidth" aria-describedby="t3-msg"></label><small class="cg-setting-msg" id="t3-msg" role="alert"></small></div>';
    const input = box.querySelector('input'), msg = box.querySelector('.cg-setting-msg');
    input.value = '5000';
    assert.equal(CG.checkSettingBox([input], input).ok, false);
    assert.equal(msg.textContent, 'Fabric width: 20″ to 120″');
    assert.equal(input.closest('label').querySelector('.cg-setting-msg'), null);
  });
  test('guide: a fat-quarter fabric is counted in fat quarters, on the page and in the inspector', () => {
    const state = twoFabrics(patches(squares[5], 40)), g = CP.build(state);
    assert.deepEqual(g.fabrics[0].amount, { unit: 'fatQuarter', value: 5, usedInches: 77, atLeast: false });
    assert.deepEqual(g.fabrics[1].amount, { unit: 'yd', value: 1.125, usedInches: 33, atLeast: false });
    assert.deepEqual(g.packs, []);
    assert.equal(CP.rowText(g.fabrics[0].rows[0], g.settings).detail, '14 strips 5½″ × 20″ (the long side of a fat quarter). 13 strips × 3 + last strip × 1 = 40 squares');
    assert.equal(CP.rowText(g.fabrics[1].rows[0], g.settings).detail, '6 strips 5½″ × width of fabric. 5 strips × 7 + last strip × 5 = 40 squares');
    const html = CP.guideHtml(g, state, () => '', {});
    assert.ok(html.includes('<td class="num">77″ of 20″ strips</td>'));
    assert.ok(html.includes('<td class="num">5 fat quarters</td>'));
    assert.ok(html.includes('Fat quarters are counted at 17½″ × 20″ usable (they are sold as 18″ × 21″ or 22″): measure yours before you cut.'));
    assert.ok(html.includes('Fat-quarter counts include the 10% and are rounded up to whole fat quarters; no 2″ is added.'));
    assert.deepEqual([...CP.neededTextByFabric(state).values()], ['5 fat quarters', '1⅛ yd']);
  });
  test('guide: one fat quarter is singular, and a quilt bought by the yard mentions neither fat quarters nor packs', () => {
    assert.deepEqual([...CP.neededTextByFabric(twoFabrics(patches(squares[5], 1))).values()], ['1 fat quarter', '1⅛ yd']);
    const plain = twoFabrics(patches(squares[5], 40), {});
    assert.equal(/fat.quarter|pack|jelly|layer cake/i.test(CP.guideHtml(CP.build(plain), plain, () => '', {})), false);
  });
  test('guide: a fat-quarter fabric with a piece too big for one is counted by the yard, and says so', () => {
    const big = fx.at(squares[18], 0, 0);
    const state = twoFabrics([big, ...patches(squares[5], 1)]), g = CP.build(state);
    assert.deepEqual(g.fabrics[0].amount, { unit: 'yd', value: 0.625, usedInches: 18.5, atLeast: false });   // the 5½″ square is cut from what is left of the 18½″ strip: 18.5 + 2 = 20.5; ÷ 36 = 0.569, up to ⅝
    const check = g.checks.find((k) => k.kind === 'unitMiss');
    assert.deepEqual([check.level, check.text, check.pieceIds, check.fabricIds],
      ['warn', '1 piece of Navy is too big for a fat quarter, so Navy is counted by the yard', [big.id], ['f1']]);
    assert.equal(g.fabrics[0].warn, true);
    assert.equal(g.checks.some((k) => k.kind === 'tooBig'), false);
    assert.equal(/fat quarters? *<\/td>/.test(CP.guideHtml(g, state, () => '', {})), false);
    assert.equal(CP.neededTextByFabric(state).get('f1'), '⅝ yd');
  });
  test('guide: a joined strip in a fat-quarter fabric is made from 20″ lengths', () => {
    const g = CP.build(twoFabrics(patches(longRectangle, 1))), row = g.fabrics[0].rows[0];
    assert.equal(CP.rowText(row, g.settings).detail, '2 strips 3½″ × 20″ (the long side of a fat quarter); for each piece, sew 1 full strip and 1 piece 11″ end to end with a straight seam, 30½″ long when joined');
  });
  test('guide: a charm pack fabric is counted in charm squares, and the packs are totalled', () => {
    const state = twoFabrics([...patches(squares[4.5], 64), ...patches(squares[2], 16)], { boughtAs: 'charm' }), g = CP.build(state);
    assert.deepEqual(g.fabrics[0].amount, { unit: 'charm', value: 68, usedInches: 340, atLeast: false });
    assert.deepEqual(g.packs, [{ unit: 'charm', pieces: 68, perPack: 42, packs: 2, apart: 2 }]);
    const [whole, cut] = g.fabrics[0].rows.map((r) => CP.rowText(r, g.settings).detail);
    assert.equal(whole, 'use 64 charm squares as they are');
    assert.equal(cut, '8 strips 2½″ × 5″ (2 strips from each charm square). 8 strips × 2 = 16 squares');
    const html = CP.guideHtml(g, state, () => '', {});
    assert.ok(html.includes('<td class="num">68 charm squares</td>'));
    assert.ok(html.includes('Charm packs: 68 charm squares in all, 2 packs of 42'));
    assert.ok(html.includes('<td class="num">—</td>'));
    assert.equal(html.includes('340″'), false);
    assert.ok(html.includes('<tr class="cg-pack"><td colspan="5">Charm packs: 68 charm squares in all, 2 packs of 42</td></tr>'));
    assert.ok(html.includes('For top fabrics by the yard, NEEDED adds 10% or 2″, whichever is greater, and rounds up in ⅛ yd steps.'));
    assert.ok(html.includes('Packs differ by maker (42 squares or 40 strips is common): count the pieces in yours. Precuts are counted at full size with no trimming room (measure pinked edges from the peaks), and nothing extra is added.'));
    assert.equal(CP.neededTextByFabric(state).get('f1'), '68 charm squares');
  });
  test('guide: fabrics of one pack type are added together; layer cakes and jelly rolls have their own lines', () => {
    // Navy: eight 9½″ squares from a layer cake. Cream (f2) and Rose (f3): forty 2″ squares each from a jelly roll.
    const state = packQuilt(), g = CP.build(state);
    assert.deepEqual(g.packs, [{ unit: 'layerCake', pieces: 8, perPack: 42, packs: 1, apart: 1 }, { unit: 'jellyRoll', pieces: 6, perPack: 40, packs: 1, apart: 2 }]);
    const html = CP.guideHtml(g, state, () => '', {});
    assert.ok(html.includes('Layer cakes: 8 layer cake squares in all, 1 pack of 42'));
    assert.ok(html.includes('Jelly rolls: 6 jelly roll strips in all: 1 pack of 40 if mixed, 2 if each fabric comes from its own packs'));
    assert.deepEqual([...CP.neededTextByFabric(state).values()], ['8 layer cake squares', '3 jelly roll strips', '3 jelly roll strips']);
    assert.equal(CP.rowText(g.fabrics[0].rows[0], g.settings).detail, 'use 8 layer cake squares as they are');
    assert.equal(CP.rowText(g.fabrics[1].rows[0], g.settings).detail, '3 strips 2½″ × width of fabric. 2 strips × 16 + last strip × 8 = 40 squares');
  });
  test('guide: a pack fabric with a piece too big for its precut is counted by the yard, and is left out of the pack total', () => {
    const state = twoFabrics([...patches(squares[5], 1), ...patches(squares[2], 4)], { boughtAs: 'charm' }), g = CP.build(state);
    assert.equal(g.fabrics[0].amount.unit, 'yd');
    assert.equal(g.checks.find((k) => k.kind === 'unitMiss').text, '1 piece of Navy is too big for a charm square, so Navy is counted by the yard');
    assert.deepEqual(g.packs, []);
  });
  test('guide: a precut is used "as it is" only when nothing is cut from it', () => {
    const detail = (pieces) => { const g = CP.build(twoFabrics(pieces, { boughtAs: 'charm' })); return CP.rowText(g.fabrics[0].rows[0], g.settings).detail; };
    assert.equal(detail(patches(squares[4.5], 1)), 'use 1 charm square as it is');
    assert.equal(detail(patches(squares[2], 2)), '1 strip 2½″ × 5″ (from a charm square)');
    const whole = detail(patches(hsts[4.125], 12));
    assert.ok(whole.startsWith('use 6 charm squares; cut each square once on the diagonal'));
    assert.equal(whole.includes('as they are'), false);
    const trimmed = detail(patches(hsts[4], 8));
    assert.ok(trimmed.startsWith('4 strips 4⅞″ × 5″ (1 strip from each charm square). 4 strips × 1 = 4 squares; cut each square once on the diagonal'));
  });
  test('guide: pieces too big for their unit are counted in the warning', () => {
    const g = CP.build(twoFabrics([...patches(squares[18], 3), ...patches(squares[5], 1)]));
    assert.equal(g.checks.find((k) => k.kind === 'unitMiss').text, '3 pieces of Navy are too big for a fat quarter, so Navy is counted by the yard');
  });
  test('guide: the waste allowance applies to top fabrics by the yard', () => {
    const plain = twoFabrics(patches(squares[5], 40), {});
    assert.ok(CP.guideHtml(CP.build(plain), plain, () => '', {}).includes('<p class="cg-legend">Each cut size has its own strips, so a few small cuts can need more fabric than they seem to. For top fabrics by the yard, NEEDED adds 10% or 2″, whichever is greater, and rounds up in ⅛ yd steps.</p>'));
  });
  test('guide: at 0% waste the legend says NEEDED adds 2″, and any other waste keeps its sentence', () => {
    const legend = (state, wastePercent) => { const st = { ...state, quilt: { ...state.quilt, wastePercent } }; return CP.guideHtml(CP.build(st), st, () => '', {}); };
    const plain = twoFabrics(patches(squares[5], 40), {}), mixed = twoFabrics(patches(squares[5], 1));
    assert.ok(legend(plain, 0).includes('<p class="cg-legend">Each cut size has its own strips, so a few small cuts can need more fabric than they seem to. For top fabrics by the yard, NEEDED adds 2″ and rounds up in ⅛ yd steps.</p>'));
    assert.ok(!legend(plain, 0).includes('NEEDED adds 0%')); assert.ok(!legend(plain, 0).includes('whichever is greater'));
    assert.ok(legend(mixed, 0).includes('For top fabrics by the yard, NEEDED adds 2″ and rounds up in ⅛ yd steps.'));
    assert.ok(legend(mixed, 0).includes('Fat-quarter counts include the 0% and are rounded up to whole fat quarters; no 2″ is added.'));   // that sentence is left as it was
    assert.ok(legend(plain, 5).includes('For top fabrics by the yard, NEEDED adds 5% or 2″, whichever is greater, and rounds up in ⅛ yd steps.'));
    assert.ok(legend(mixed, 5).includes('For top fabrics by the yard, NEEDED adds 5% or 2″, whichever is greater, and rounds up in ⅛ yd steps.')); });
  // How border corners are counted (B4)
  // legendOfState(state) the text of the guide's first legend paragraph; legendOfRect(w, n) that of n Navy rectangles w″ × 3″, joined when w is over the fabric's width.
  const BUTTED = 'If a joined strip is a border, it is counted with butted corners: each strip ends square against the next. To mitre the corners instead (a 45° seam at each corner), cut every strip as long as that border\'s outer edge, plus 3″, and buy for that extra length.';
  const legendOfRect = (w, n) => { const rect = fx.shape('rectangle', { w, h: 3 });
    return legendOfState(fx.state({ shapes: [rect], fabrics: [fx.fabric('Navy', 'A')], pieces: fx.many(n, () => fx.piece(rect, { fabricId: 'A' })) })); };
  test('guide: the legend names butted corners when a row is joined', () => {
    assert.equal(legendOfRect(55, 5), 'Each cut size has its own strips, so a few small cuts can need more fabric than they seem to. For top fabrics by the yard, NEEDED adds 10% or 2″, whichever is greater, and rounds up in ⅛ yd steps. ' + BUTTED);
    const mixed = legendOfState(twoFabrics(patches(longRectangle, 1)));   // a joined strip in a fat-quarter fabric: the sentence follows the fat-quarter one
    assert.ok(mixed.includes('Fat-quarter counts include the 10%'), mixed); assert.ok(mixed.endsWith(' ' + BUTTED), mixed); });
  test('guide: the legend names butted corners when a row is joined and not otherwise', () => {
    assert.ok(!legendOfRect(30, 5).includes('butted'), 'a 30″ strip is cut whole');
    assert.ok(!legendOfState(twoFabrics(patches(squares[5], 40), {})).includes('butted'));
    assert.ok(!legendOfState(packQuilt()).includes('butted'), 'a pack quilt has no joined row'); });
  test('guide: a single fat-quarter strip says it comes from a fat quarter', () => {
    const g = CP.build(twoFabrics(patches(squares[5], 1)));
    assert.equal(CP.rowText(g.fabrics[0].rows[0], g.settings).detail, '1 strip 5½″ × 5½″ (from a fat quarter)');
  });
  test('guide: a template is never a whole precut, even one cut the size of a charm square', () => {
    const circle = fx.shape('circle', { d: 4.5 });
    const g = CP.build(fx.state({ shapes: [circle], fabrics: [{ ...fx.fabric('Navy', 'f1'), boughtAs: 'charm' }], pieces: [fx.at(circle, 0, 0, { fabricId: 'f1' })] }));
    assert.equal(CP.rowText(g.fabrics[0].rows[0], g.settings).detail, '1 strip 5″ × 5″ (from a charm square); each patch fits 5″ × 5″ including the ¼″ seam allowance');
  });
  test.each('guide: the listed strip order fits the two precuts purchased on screen and paper', [
    { label: 'fat quarters', boughtAs: 'fatQuarter', unit: 'fat quarter', stock: 17.5, short: [20, 3.5], tall: [18, 12] },
    { label: 'jelly roll', boughtAs: 'jellyRoll', unit: 'jelly roll strip', stock: 2.5, short: [40, 1], tall: [39, 1.5] },
  ], ({ boughtAs, unit, stock, short, tall }) => {
    const cuts = [short, tall].map(([w, h]) => ['rectangle', { w: w - 0.5, h: h - 0.5 }, 2]);
    const state = shareState(cuts, { width: 40 }, { boughtAs });
    const guide = CP.build(state), [fabric] = guide.fabrics;
    assert.deepEqual([fabric.amount.unit, fabric.amount.value, fabric.sharesPrecuts], [boughtAs, 2, true]);
    assert.deepEqual(fabric.rows.map(r => [r.stripHeight, r.strips]), [[tall[1], 2], [short[1], 2]]);
    // Follow the printed order one strip at a time, with two unopened precuts.
    const room = [stock, stock];
    for (const row of fabric.rows) for (let i = 0; i < row.strips; i++) {
      const at = room.findIndex(space => space >= row.stripHeight);
      assert.ok(at >= 0, 'a third precut would be needed');
      room[at] -= row.stripHeight;
    }
    const left = stock - tall[1] - short[1];
    assert.deepEqual(room, [left, left]);
    for (const print of [false, true]) {
      const [section] = sections(CP.guideHtml(guide, state, () => '', { print }));
      assert.equal(leadText(section), cutOrder(unit));
      assert.deepEqual(rowMains(section), fabric.rows.map(r => CP.rowText(r, guide.settings).main));
    }
  });
  test('guide: charm rows that share their squares do not count squares of their own, and the fabric says what to cut first', () => {
    const state = sharedCharmQuilt(), g = CP.build(state);
    assert.deepEqual(g.fabrics[0].amount, { unit: 'charm', value: 40, usedInches: 200, atLeast: false });
    assert.deepEqual(g.fabrics[0].rows.map((r) => CP.rowText(r, g.settings).detail), ['40 strips 3″ × 5″. 40 strips × 1 = 40 squares', '40 strips 2″ × 5″. 40 strips × 2 = 80 squares']);
    const html = CP.guideHtml(g, state, () => '', {}), [navy, cream] = sections(html);
    assert.ok(html.includes('<td class="num">40 charm squares</td>'));
    assert.ok(html.includes('<tr class="cg-pack"><td colspan="5">Charm packs: 40 charm squares in all, 1 pack of 42</td></tr>'));
    assert.equal(leadText(navy), cutOrder('charm square'));
    assert.equal(leadText(cream), undefined);
  });
  test('guide: layer cake rows that share their squares are worded the same way', () => {
    const state = twoFabrics([...patches(squares[5.5], 6), ...patches(squares[3.5], 12)], { boughtAs: 'layerCake' }), g = CP.build(state);
    assert.equal(g.fabrics[0].amount.value, 6);
    assert.deepEqual(g.fabrics[0].rows.map((r) => CP.rowText(r, g.settings).detail), ['6 strips 6″ × 10″. 6 strips × 1 = 6 squares', '6 strips 4″ × 10″. 6 strips × 2 = 12 squares']);
    const html = CP.guideHtml(g, state, () => '', {});
    assert.ok(html.includes('<td class="num">6 layer cake squares</td>'));
    assert.ok(html.includes('Layer cakes: 6 layer cake squares in all, 1 pack of 42'));
    assert.equal(leadText(sections(html)[0]), cutOrder('layer cake square'));
  });
  test('guide: single strips that share a charm square do not each say they come from one', () => {
    const state = twoFabrics([...patches(squares[2.5], 1), ...patches(squares[1.5], 2)], { boughtAs: 'charm' }), g = CP.build(state);
    assert.equal(g.fabrics[0].amount.value, 1);
    assert.deepEqual(g.fabrics[0].rows.map((r) => CP.rowText(r, g.settings).detail), ['1 strip 3″ × 3″', '1 strip 2″ × 4″']);
    assert.equal(leadText(sections(CP.guideHtml(g, state, () => '', {}))[0]), cutOrder('charm square'));
  });
  test('guide: charm rows that fill squares of their own keep saying how many strips each square gives', () => {
    const state = twoFabrics(patches(squares[1.5], 80), { boughtAs: 'charm' }), g = CP.build(state);
    assert.equal(g.fabrics[0].amount.value, 20);
    assert.equal(CP.rowText(g.fabrics[0].rows[0], g.settings).detail, '40 strips 2″ × 5″ (2 strips from each charm square). 40 strips × 2 = 80 squares');
    for (const print of [false, true]) assert.equal(CP.guideHtml(g, state, () => '', { print }).includes('Cut the widest'), false, 'print: ' + print);
  });
  test('guide: charm squares used whole keep their wording beside rows that share squares', () => {
    // Two whole squares, then a 3″ and a 2″ strip that share a third: 4 squares row by row, 3 counted.
    const g = CP.build(twoFabrics([...patches(squares[4.5], 2), ...patches(squares[2.5], 1), ...patches(squares[1.5], 2)], { boughtAs: 'charm' }));
    assert.equal(g.fabrics[0].amount.value, 3);
    assert.equal(CP.rowText(g.fabrics[0].rows[0], g.settings).detail, 'use 2 charm squares as they are');
  });
  test('guide: the printed page keeps a fabric\'s cutting order with its heading and first row', () => {
    const state = sharedCharmQuilt(), g = CP.build(state), mains = g.fabrics[0].rows.map((r) => CP.rowText(r, g.settings).main);
    const [kept, rest] = sections(CP.guideHtml(g, state, () => '', { print: true }))[0].split('</div>');
    assert.ok(/^<section class="cg-fabric">\s*<div class="cg-keep"><h2>[\s\S]*?<\/h2>\s*<p>[^<]*<\/p>\s*<ul class="cg-rows"><li>[\s\S]*?<\/li><\/ul>$/.test(kept));
    assert.equal(leadText(kept), cutOrder('charm square'));
    assert.deepEqual(rowMains(kept), mains.slice(0, 1));
    assert.deepEqual(rowMains(rest), mains.slice(1));
  });
})();
