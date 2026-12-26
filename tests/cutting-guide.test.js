/* Q.cuttingPage data, text and pages (js/cutting-page.js), and Q.cuttingGuide's dialog, picture and printing (js/cutting-guide.js). */
(function () {
  'use strict';

  // Helpers: CG the dialog module, CP the page module; quilt() 22 squares in Navy, 6 rectangles in an escaped-name fabric, 1 square with no fabric;
  // realSwatch throws on a missing fabric, like app.js swatchStyle; guideOf(shape, n, piece overrides, quilt settings) the guide of n pieces in
  // Navy and one(...) the words of its first row; count(html, s) counts s in html; rowMains(html) the main text of each cut row in html, in order.
  const CG = Q.cuttingGuide;
  const CP = Q.cuttingPage;
  const quilt = () => { const sq = fx.shape('square', { size: 3 }), re = fx.shape('rectangle', { w: 6, h: 3 });
    return fx.state({ shapes: [sq, re], fabrics: [fx.fabric('Navy', 'A'), fx.fabric('<b>Cream</b>', 'B')], pieces: [
      ...fx.many(22, () => fx.piece(sq, { fabricId: 'A' })), ...fx.many(6, () => fx.piece(re, { fabricId: 'B' })), fx.piece(sq)] }); };
  const realSwatch = (f) => 'background:' + f.color;
  const guideOf = (shape, count, piece, quilt) => CP.build(fx.oneShape(shape, count, piece, quilt));
  const one = (shape, n, o = {}, quilt = {}) => { const g = guideOf(shape, n, o, quilt); return CP.rowText(g.fabrics[0].rows[0], g.settings); };
  const count = (html, s) => html.split(s).length - 1;
  const rowMains = (html) => [...html.replace(/<b class="cg-ref">[^<]*<\/b>/g, '').matchAll(/<span class="cg-main">([\s\S]*?)<\/span>/g)].map((m) => m[1]);

  // Fat-quarter and pack helpers: squares[n] and hsts[n] finish n″ (a half-square triangle on its short sides), longRectangle 30″ × 3″;
  // patches(shape, n, corner) makes n pieces of one, each box at (corner, corner), so none reaches outside the 36″ quilt.
  // twoFabrics(navyPieces, navyExtra) puts navyPieces in Navy (f1, with navyExtra: fat quarters unless given) and forty 5″ squares in Cream
  // (f2, by the yard) in the far corner; packQuilt() eight 9½″ squares in Navy (f1, layer cake) and forty 2″ squares in each of Cream and
  // Rose (f2, f3, jelly roll). Each state holds the shapes its pieces use.
  const squares = Object.fromEntries([1.5, 2, 2.5, 3.5, 4.5, 5, 5.5, 9.5, 18].map((size) => [size, fx.shape('square', { size })]));
  const hsts = Object.fromEntries([4, 4.125].map((size) => [size, fx.shape('hst', { size })]));
  const longRectangle = fx.shape('rectangle', { w: 30, h: 3 });
  const patches = (shape, n, corner = 0) => fx.many(n, () => fx.at(shape, corner, corner));
  const inFabric = (fabricId, pieces) => pieces.map((p) => ({ ...p, fabricId }));
  const precutState = (fabrics, pieces) => fx.state({ fabrics, pieces,
    shapes: [...Object.values(squares), ...Object.values(hsts), longRectangle].filter((s) => pieces.some((p) => p.shapeId === s.id)) });
  const twoFabrics = (navyPieces, navyExtra = { boughtAs: 'fatQuarter' }) => precutState(
    [{ ...fx.fabric('Navy', 'f1'), ...navyExtra }, fx.fabric('Cream', 'f2')],
    [...inFabric('f1', navyPieces), ...inFabric('f2', patches(squares[5], 40, 31))]);
  const packQuilt = () => precutState(
    [{ ...fx.fabric('Navy', 'f1'), boughtAs: 'layerCake' }, { ...fx.fabric('Cream', 'f2'), boughtAs: 'jellyRoll' }, { ...fx.fabric('Rose', 'f3'), boughtAs: 'jellyRoll' }],
    [...inFabric('f1', patches(squares[9.5], 8)), ...inFabric('f2', patches(squares[2], 40)), ...inFabric('f3', patches(squares[2], 40))]);
  // sharedCharmQuilt() is the review's example: Navy (charm) holds forty 2½″ and eighty 1½″ squares, which Q.yardage fits into
  // 40 charm squares, a 3″ and a 2″ strip to each, while the rows on their own would take 40 + 20. cutOrder(square) is the
  // sentence a fabric section opens with when its rows share their squares; sections(html) the fabric sections of a page;
  // leadText(section) the paragraph between a section's heading and its rows, undefined when there is none.
  const sharedCharmQuilt = () => twoFabrics([...patches(squares[2.5], 40), ...patches(squares[1.5], 80)], { boughtAs: 'charm' });
  const cutOrder = (square) => 'Cut the widest strips first, and cut each strip from what is left of ' + square + ' before you start a new one.';
  const sections = (html) => html.match(/<section class="cg-fabric">[\s\S]*?<\/section>/g);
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
      '12 triangles from 3 squares 15½″ (finish about 14⅛″ on the long side) — cut large and trim after sewing: the exact square is about 15⅜″');
    const g = CP.build(fx.state({ shapes: [qst], fabrics: [fx.fabric('Navy', 'A')], pieces: fx.many(12, () => fx.piece(qst, { fabricId: 'A' })) }));
    assert.equal(g.fabrics[0].rows[0].recipe.trim, true); assert.ok(!g.checks.some((c) => c.kind === 'odd'));
    assert.ok(!one(fx.shape('hst', { size: 3 }), 12).main.includes(' — cut large')); });
  test('guide: 60° triangles and diamonds', () => {
    assert.deepEqual(one(fx.shape('equilateral', { size: 4 }), 30), { main: '30 triangles (60°), finish 4″ on each side',
      detail: '2 strips 4¼″ × width of fabric. 2 strips × 15 = 30 triangles; cut with the 60° line of a straight ruler, turning the ruler after each cut. With a blunt-tip 60° triangle ruler, cut the strip ¼″ narrower.' });
    assert.deepEqual(one(fx.shape('diamond', { w: 2, h: 3.4641 }), 28), { main: '28 diamonds (60°), finish 2″ on each side',
      detail: '2 strips 2¼″ × width of fabric. 2 strips × 14 = 28 diamonds; trim the strip end at 60°, then cut slices 2¼″ wide, measured square to the angled edge' });
    assert.ok(!one(fx.shape('equilateral', { size: 4 }), 30, {}, { seamAllowance: 0.5 }).detail.includes('blunt-tip')); });
  test('guide: odd sizes on angled strips name the strip or the slice width', () => {
    assert.equal(one(fx.shape('diamond', { w: 1.53073, h: 3.69552 }), 1).main, '1 diamond (45°), finish 2″ on each side — odd size: the exact strip, about 1⅞″, is not a ruler size');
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
  const CUT_A_LITTLE_LARGE = ' — cut a little large: match the wide corners; the extra is on the long edge';
  const HALF_DIAMOND_CUT = 'cut with the 30° line of a straight ruler (not the 60° line), turning the ruler after each cut';
  const HALF_HEXAGON_CUT = 'trim the strip end at 60°; from the sharp point measure 4⅞″ along that edge and cut at 60° the other way; turn the strip around for the next one';
  // The first row of the guide of n pieces of shape, with its words.
  const wordedRow = (shape, n, quilt) => { const g = guideOf(shape, n, {}, quilt), row = g.fabrics[0].rows[0]; return { row, text: CP.rowText(row, g.settings) }; };
  test('guide: half diamonds are cut from strips, a little large with the extra on the long edge', () => {
    assert.deepEqual(one(HD, 18), { main: '18 half diamonds (from a 60° diamond), finish 2″ on the short sides' + CUT_A_LITTLE_LARGE,
      detail: '2 strips 1⅝″ × width of fabric. 1 strip × 13 + last strip × 5 = 18 half diamonds; ' + HALF_DIAMOND_CUT });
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
    const detail = CP.rowText({ ...row, recipe: { ...row.recipe, name: 'kite strip' } }, g.settings).detail;
    assert.equal(detail, '2 strips 2¼″ × width of fabric. 2 strips × 14 = 28 kite strips'); assert.ok(!detail.endsWith('; ')); });
  // GUARDS: these pass before the guide has its new words, and pin what must not change.
  test('guide: a half diamond whose strip is within 1⁄16″ of the ruler has nothing to say about its size (guard)', () => {
    const { row, text } = wordedRow(fx.custom([[0, 1.0625], [1.8403, 0], [3.6806, 1.0625]], 'Half diamond'), 18);
    assert.equal(row.recipe.name, 'half diamond'); assert.ok(!text.main.includes(' — '), text.main); });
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

  test('guide: a partial Star edge warns when a ruler snap makes repeated squares too small', () => {
    for (const base of starLayouts()) {
      const state = Q.editCore.preview(base, Q.resizeDesign.resize(base, 36.03));
      const guide = CP.build(state), warning = Q.edgeFit.sizing(guide.checks);
      // Three 12.01″ design blocks would each sew up at 12″ with these cuts.
      assert.ok(warning.text.includes('round down'));
      assert.equal(warning.pieceIds.length, 45);
      assert.ok(!guide.asCut, 'individual patches cannot prove the size of the entire top');
      for (const print of [false, true])
        assert.ok(CP.guideHtml(guide, state, realSwatch, { print }).includes(warning.text));
    }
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
    assert.equal(line(fx.piece(d)), 'Cut from a 2¼″ strip: see the cutting guide. It finishes 2″ on each side; the strip includes the ¼″ seams.');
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
      'Cut 18¼″ square, twice on the diagonal: 4 triangles. Cut large: each finishes about 17″ on the long side. After sewing, trim ¼″ outside the seam points.');
    assert.equal(lineOf(fx.shape('hst', { size: 16.97 })),
      'Cut 18″ square, once on the diagonal: 2 triangles. Cut large: each finishes about 17″ on the short sides. After sewing, trim ¼″ outside the seam points.'); });
  test('panel cut line: a strip says what it finishes', () => {
    assert.equal(lineOf(fx.shape('diamond', { w: 2, h: 3.4641 })), 'Cut from a 2¼″ strip: see the cutting guide. It finishes 2″ on each side; the strip includes the ¼″ seams.');
    assert.equal(lineOf(fx.shape('equilateral', { size: 4 })), 'Cut from a 4¼″ strip: see the cutting guide. It finishes 4″ on each side; the strip includes the ¼″ seams.');
    assert.equal(lineOf(fx.shape('parallelogram', { w: 4, h: 2, slant: 2 })), 'Cut from a 2½″ strip: see the cutting guide. It finishes 4″ × 2″; the strip includes the ¼″ seams.'); });
  test('panel cut line: a half hexagon gives both measures', () => {
    assert.equal(lineOf(HH), 'Cut from a 2¼″ strip: see the cutting guide. It finishes 2″ on the short sides, 4″ on the long side; the strip includes the ¼″ seams.'); });
  test('panel cut line: an odd strip', () => {
    assert.equal(lineOf(fx.shape('diamond', { w: 1.53073, h: 3.69552 })),
      'Cut from a 2″ strip: see the cutting guide. Odd size: it is drawn 2″ on each side and finishes a little larger than drawn.'); });
  test('panel cut line: a half diamond cut a little large', () => {
    assert.equal(lineOf(HD), 'Cut from a 1⅝″ strip: see the cutting guide. Cut a little large: it finishes 2″ on the short sides; match the wide corners.'); });
  test('panel cut line: the seam in the sentence follows the quilt\'s setting', () => {
    const seam = { seamAllowance: 0.375 };
    assert.equal(lineOf(fx.shape('square', { size: 3 }), seam), 'Cut 3¾″ square. It finishes 3″ once the ⅜″ seams are sewn.');
    assert.equal(lineOf(fx.shape('diamond', { w: 2, h: 3.4641 }), seam), 'Cut from a 2½″ strip: see the cutting guide. It finishes 2″ on each side; the strip includes the ⅜″ seams.');
    assert.equal(lineOf(fx.shape('qst', { size: 16.97 }), seam),
      'Cut 19″ square, twice on the diagonal: 4 triangles. Cut large: each finishes about 17″ on the long side. After sewing, trim ⅜″ outside the seam points.'); });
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
    { label: 'equilateral triangle', type: 'equilateral', params: { size: 4 }, line: 'Cut from 4¼″ strips (¼″ seam allowance)' },
    { label: '45° diamond', type: 'angleDiamond', params: { side: 3, angle: 45 }, line: 'Cut from 2⅝″ strips (¼″ seam allowance)' },
    { label: 'half diamond', type: 'halfDiamond', params: { side: 2 }, line: 'Cut from 1⅝″ strips (¼″ seam allowance)' },
    { label: '60° diamond', type: 'angleDiamond', params: { side: 2, angle: 60 }, line: 'Cut from 2¼″ strips (¼″ seam allowance)' },
    { label: '60° diamond at ⅜″', type: 'angleDiamond', params: { side: 2, angle: 60 }, quilt: { seamAllowance: 0.375 }, line: 'Cut from 2½″ strips (⅜″ seam allowance)' },
    { label: 'equilateral triangle at ½″', type: 'equilateral', params: { size: 4 }, quilt: { seamAllowance: 0.5 }, line: 'Cut from 5″ strips (½″ seam allowance)' },
    { label: 'odd-size 45° diamond', type: 'angleDiamond', params: { side: 2, angle: 45 },
      line: 'Cut from 2″ strips (¼″ seam allowance) — an odd size: it finishes a little larger than drawn' },
  ], ({ type, params, quilt, line }) => assert.equal(stripOf(fx.shape(type, params), quilt), line));
  test('guide: stripLine is empty when a placed piece of the shape is not at 100%', () => {
    const d = fx.shape('angleDiamond', { side: 2, angle: 60 }), other = fx.shape('square', { size: 3 }), line = 'Cut from 2¼″ strips (¼″ seam allowance)';
    const of = (...pieces) => CP.stripLine(d, fx.state({ shapes: [d, other], pieces }));
    assert.equal(of(fx.piece(d, { scale: 1.25 })), ''); assert.equal(of(fx.piece(d), fx.piece(d, { scale: 0.5 })), '', 'any one piece');
    assert.equal(of(fx.piece(d)), line); assert.equal(of(), line, 'no piece placed');
    assert.equal(of(fx.piece(d), fx.piece(other, { scale: 2 })), line, 'another shape\'s scale does not count');
    const bare = { type: d.type, params: d.params, points: d.points };
    assert.equal(CP.stripLine(bare, fx.state({ shapes: [d], pieces: [{ ...fx.piece(d, { scale: 2 }), shapeId: undefined }] })), line, 'a shape with no id is never matched'); });
  test('guide: stripLine still gives the line for a piece at 100% within rounding', () => {
    // Resize design there and back leaves a scale such as 0.9999999999999999.
    const d = fx.shape('angleDiamond', { side: 2, angle: 60 }), line = 'Cut from 2¼″ strips (¼″ seam allowance)';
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
  const legendOfState = (st) => CP.guideHtml(CP.build(st), st, () => '', {}).match(/<p class="cg-legend">([\s\S]*?)<\/p>/)[1];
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
  test('guide: charm rows that share their squares do not count squares of their own, and the fabric says what to cut first', () => {
    const state = sharedCharmQuilt(), g = CP.build(state);
    assert.deepEqual(g.fabrics[0].amount, { unit: 'charm', value: 40, usedInches: 200, atLeast: false });
    assert.deepEqual(g.fabrics[0].rows.map((r) => CP.rowText(r, g.settings).detail), ['40 strips 3″ × 5″. 40 strips × 1 = 40 squares', '40 strips 2″ × 5″. 40 strips × 2 = 80 squares']);
    const html = CP.guideHtml(g, state, () => '', {}), [navy, cream] = sections(html);
    assert.ok(html.includes('<td class="num">40 charm squares</td>'));
    assert.ok(html.includes('<tr class="cg-pack"><td colspan="5">Charm packs: 40 charm squares in all, 1 pack of 42</td></tr>'));
    assert.equal(leadText(navy), cutOrder('a charm square'));
    assert.equal(leadText(cream), undefined);
  });
  test('guide: layer cake rows that share their squares are worded the same way', () => {
    const state = twoFabrics([...patches(squares[5.5], 6), ...patches(squares[3.5], 12)], { boughtAs: 'layerCake' }), g = CP.build(state);
    assert.equal(g.fabrics[0].amount.value, 6);
    assert.deepEqual(g.fabrics[0].rows.map((r) => CP.rowText(r, g.settings).detail), ['6 strips 6″ × 10″. 6 strips × 1 = 6 squares', '6 strips 4″ × 10″. 6 strips × 2 = 12 squares']);
    const html = CP.guideHtml(g, state, () => '', {});
    assert.ok(html.includes('<td class="num">6 layer cake squares</td>'));
    assert.ok(html.includes('Layer cakes: 6 layer cake squares in all, 1 pack of 42'));
    assert.equal(leadText(sections(html)[0]), cutOrder('a layer cake square'));
  });
  test('guide: single strips that share a charm square do not each say they come from one', () => {
    const state = twoFabrics([...patches(squares[2.5], 1), ...patches(squares[1.5], 2)], { boughtAs: 'charm' }), g = CP.build(state);
    assert.equal(g.fabrics[0].amount.value, 1);
    assert.deepEqual(g.fabrics[0].rows.map((r) => CP.rowText(r, g.settings).detail), ['1 strip 3″ × 3″', '1 strip 2″ × 4″']);
    assert.equal(leadText(sections(CP.guideHtml(g, state, () => '', {}))[0]), cutOrder('a charm square'));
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
    assert.equal(leadText(kept), cutOrder('a charm square'));
    assert.deepEqual(rowMains(kept), mains.slice(0, 1));
    assert.deepEqual(rowMains(rest), mains.slice(1));
  });

  // The dialog's seam allowance list, its fabric-width box, its two print buttons and the print area, made and wired once by
  // CG.init as app.js does.
  // attachDialogPage() puts it in the document and returns it; the test that attaches it detaches it.
  let dialogPage = null;
  function attachDialogPage() {
    const firstUse = !dialogPage;
    if (firstUse) {
      dialogPage = document.createElement('div');
      dialogPage.innerHTML = '<button id="btn-cutting"></button><dialog id="cutting-dialog"><div id="cutting-settings">'
        + '<div class="cg-setting"><label><select data-setting="seamAllowance"></select></label><small class="cg-setting-msg"></small></div>'
        + '<div class="cg-setting"><label><input data-setting="fabricWidth"></label><small class="cg-setting-msg"></small></div></div>'
        + '<button id="cutting-templates" hidden></button><button id="cutting-print"></button><div id="cutting-page"></div></dialog><div id="print-area"></div><style id="print-page-style"></style>';
    }
    document.body.append(dialogPage);
    if (firstUse) {
      CG.init({ select: () => {}, swatchStyle: () => '' });
      Q.printArea.init(CG.preparePrint);
    }
    return dialogPage;
  }
  // Opens the dialog on a 40″ width, types into the focused box and fires beforeprint as Ctrl+P does (no change event);
  // afterwards it clears the print area, closes the dialog, detaches the page and puts the store's width back.
  async function ctrlPWithTyped(typed, check) {
    attachDialogPage();
    const dialog = dialogPage.querySelector('dialog'), input = dialogPage.querySelector('input'), area = dialogPage.querySelector('#print-area');
    const width = Q.store.state.quilt.fabricWidth;
    try {
      Q.store.setCuttingSettings({ fabricWidth: 40 });
      dialog.showModal(); input.value = typed; input.focus(); assert.equal(document.activeElement, input, 'the box has focus');
      window.dispatchEvent(new Event('beforeprint'));
      await check({ input, area, msg: input.closest('.cg-setting').querySelector('.cg-setting-msg').textContent });
    } finally {
      window.dispatchEvent(new Event('afterprint')); dialogPage.querySelector('#print-page-style').textContent = '';
      dialog.close(); input.value = ''; input.removeAttribute('aria-invalid'); input.closest('.cg-setting').querySelector('.cg-setting-msg').textContent = '';
      dialogPage.remove(); Q.store.setCuttingSettings({ fabricWidth: width });
    } }
  test('guide: Ctrl+P while a settings box is being typed in saves the box and prints with it', () => ctrlPWithTyped('42', ({ area, msg }) => {
    assert.equal(Q.store.state.quilt.fabricWidth, 42); assert.equal(msg, '');
    assert.ok(area.classList.contains('cutting-guide')); assert.ok(area.innerHTML.includes('Amounts assume 42″ of usable fabric width.'), 'printed with 42″'); }));
  test('guide: Ctrl+P with a refused value in the box keeps the setting, says why and prints with the setting in use', () => ctrlPWithTyped('42,5', ({ input, area, msg }) => {
    assert.equal(Q.store.state.quilt.fabricWidth, 40); assert.equal(msg, 'Fabric width: 20″ to 120″'); assert.equal(input.value, '40');
    assert.ok(area.classList.contains('cutting-guide')); assert.ok(area.innerHTML.includes('Amounts assume 40″ of usable fabric width.'), 'printed with 40″'); }));
  test('guide: init fills the seam allowance list from the table, and a re-render selects the setting in use', async () => {
    const seam = Q.store.state.quilt.seamAllowance;
    Q.store.setCuttingSettings({ seamAllowance: 0.375 });
    try {
      await ctrlPWithTyped('42', () => {
        const list = dialogPage.querySelector('select[data-setting="seamAllowance"]');
        assert.deepEqual([...list.options].map((o) => [o.value, o.textContent]), [['0.125', '⅛″'], ['0.25', '¼″'], ['0.375', '⅜″'], ['0.5', '½″']]);
        assert.equal(list.value, '0.375');
      });
    } finally { Q.store.setCuttingSettings({ seamAllowance: seam }); } });

  // Opens the guide with its button, as the quilter does, with the picture stubbed: renderCanvas answers with the promise canvas (which
  // a test may hold back), the picture's blob URL is url, and each URL released is logged in released. run({ page, dialog, released })
  // works the dialog; afterwards it is closed, the stubs go back and the page is detached. settled() lets every waiting promise callback
  // run. closeDialog(dialog) closes the dialog and settles on its own close event, which Chrome sends with an animation frame.
  // inStore(state, fn) puts state's quilt, shapes, fabrics and pieces in the store, which the dialog reads, while fn runs.
  const pictureCanvas = { toBlob: (done) => done(new Blob(['png'], { type: 'image/png' })) };
  const settled = () => new Promise((resolve) => setTimeout(resolve, 0));
  // pictured(page) resolves as an img is written into the page's .cg-picture-slot (a MutationObserver callback, so no task runs first).
  const pictured = (page) => new Promise((resolve) => {
    const watch = new MutationObserver(() => {
      const slot = page.querySelector('#cutting-page .cg-picture-slot');
      if (slot && slot.querySelector('img')) { watch.disconnect(); resolve(); }
    });
    watch.observe(page.querySelector('#cutting-page'), { childList: true, subtree: true });
  });
  const closeDialog = (dialog) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('the dialog sent no close event')), 2000);
    dialog.addEventListener('close', () => { clearTimeout(timer); resolve(); }, { once: true });
    dialog.close();
  });
  async function inStore(st, fn) {
    const S = Q.store.state, own = { quilt: S.quilt, shapes: S.shapes, fabrics: S.fabrics, pieces: S.pieces };
    Object.assign(S, { quilt: st.quilt, shapes: st.shapes, fabrics: st.fabrics, pieces: st.pieces });
    try { return await fn(); } finally { Object.assign(S, own); } }
  async function openWithPicture(canvas, url, run) {
    const page = attachDialogPage(), dialog = page.querySelector('dialog'), released = [];
    const renderCanvas = Q.exporter.renderCanvas, create = URL.createObjectURL, revoke = URL.revokeObjectURL;
    Q.exporter.renderCanvas = () => canvas; URL.createObjectURL = () => url; URL.revokeObjectURL = (u) => released.push(u);
    try {
      page.querySelector('#btn-cutting').click();
      assert.ok(dialog.open, 'the guide opened');
      await run({ page, dialog, released });
    } finally {
      if (dialog.open) await closeDialog(dialog);
      Q.exporter.renderCanvas = renderCanvas; URL.createObjectURL = create; URL.revokeObjectURL = revoke;
      page.remove();
    } }
  test('guide: a picture that arrives after the guide has closed is released at once', () => {
    let arrive = null;
    const held = new Promise((resolve) => { arrive = resolve; });
    return openWithPicture(held, 'blob:late-picture', async ({ dialog, released }) => {
      await closeDialog(dialog);
      assert.deepEqual(released, [], 'nothing to release while the picture is still being drawn');
      arrive(pictureCanvas); await settled();
      assert.deepEqual(released, ['blob:late-picture']);
    }); });
  // The picture is written into its own place; the page is not drawn again for it.
  // The picture's URL is a data URL a page opened from disk can show, since the stub's URL is put in an img that loads.
  const OPEN_PICTURE = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  test('guide: closing the guide releases its picture', () => inStore(navyQuilt(), () => openWithPicture(Promise.resolve(pictureCanvas), OPEN_PICTURE, async ({ page, dialog, released }) => {
    const drawn = page.querySelector('.cg-page');
    assert.ok(await Promise.race([pictured(page).then(() => true), settled().then(() => false)]), 'the picture is written into its place');
    assert.equal(page.querySelector('.cg-page'), drawn, 'the page itself is the same node');
    assert.equal(page.querySelector('.cg-picture-slot img').getAttribute('src'), OPEN_PICTURE);
    assert.deepEqual(released, [], 'kept while the guide is open');
    await closeDialog(dialog);
    assert.deepEqual(released, [OPEN_PICTURE]);
  })));

  // The binding joins a chosen fabric (B1)
  // navyQuilt(quilt, navy, more) is ten 4″ squares in Navy (f1; cut 4½″, nine to a 42″ strip: 2 strips, 9″) on a 60″ quilt at
  // 42″, whose binding is 7 strips of 2½″; quilt adds settings, navy Navy's own fields, more fabrics after it in the library.
  // bindingRows(g) every binding row of a guide; supplyRow(html, name) the supplies table's row of that name; pageOf(state)
  // the guide's page on screen.
  const square4 = fx.shape('square', { size: 4 });
  const navyQuilt = (quilt = {}, navy = {}, more = []) => fx.state({ shapes: [square4], fabrics: [{ ...fx.fabric('Navy', 'f1'), ...navy }, ...more],
    pieces: inFabric('f1', patches(square4, 10)), quilt: { width: 60, height: 60, fabricWidth: 42, ...quilt } });
  const bindingRows = (g) => g.fabrics.flatMap((f) => f.rows.filter((r) => r.binding));
  const supplyRow = (html, name) => html.split('<tr').find((r) => r.includes('<td>' + name)).split('</tr>')[0];
  const pageOf = (state) => CP.guideHtml(CP.build(state), state, () => '', {});
  const NOT_ON_THE_BIAS = 'cut straight across the fabric, not on the bias';
  const JOINED = ', joined into one length with diagonal seams (the seams are allowed for)';
  test('guide: the 48″ top, backing and separate binding each show their own allowances on screen and paper', () => {
    for (const bindingGrain of ['straight', 'bias']) {
      const state = navyQuilt({ width: 48, height: 48, fabricWidth: 40, bindingGrain });
      const guide = CP.build(state);
      for (const print of [false, true]) {
        const html = CP.guideHtml(guide, state, () => '', { print });
        const figures = (row) => [...row.matchAll(/<td class="num">([^<]*)<\/td>/g)].map((match) => match[1]);
        const backing = supplyRow(html, 'Backing'), binding = supplyRow(html, 'Binding');
        assert.deepEqual(figures(backing), ['112″', '3¼ yd']);
        assert.ok(backing.includes('4″ extra each side') && backing.includes('¼ yd steps'));
        assert.ok(binding.includes('Add 2″ for squaring') && binding.includes('⅛ yd steps'));
        if (bindingGrain === 'straight') assert.deepEqual(figures(binding), ['15″', '½ yd']);
        else assert.equal(figures(binding)[0], Q.cutPlan.formatInches(guide.finishing.binding.lengthUsed));
      }
    }
    assert.ok(!pageOf(navyQuilt({ bindingFabricId: 'f1' })).includes('Add 2″ for squaring'));
    assert.ok(!pageOf(packQuilt()).includes('For top fabrics by the yard'));
  });
  test('guide: a chosen binding fabric\'s amount includes the binding', () => {
    const g = CP.build(navyQuilt({ bindingFabricId: 'f1' })), navy = g.fabrics[0], strips = Q.yardage.binding(60, 60, g.settings).strips;
    assert.equal(CP.build(navyQuilt()).fabrics[0].amount.usedInches, 9, 'the pieces alone');
    assert.equal(navy.amount.usedInches, 9 + strips * 2.5);
    assert.deepEqual([g.bindingFabricId, navy.rows.length, navy.rows[1].binding, navy.rows[1].strips], ['f1', 2, true, strips], 'the binding is the last row'); });
  test('guide: the waste is counted once', () => {
    const apart = navyQuilt(), together = navyQuilt({ bindingFabricId: 'f1' });
    assert.equal(CP.build(apart).fabrics[0].amount.value, 0.375);                                   // 9 + 2 = 11; ÷ 36 = 0.31
    assert.ok(supplyRow(pageOf(apart), 'Binding').includes('<td class="num">⅝ yd</td>'));           // 17½ + 2 = 19½; ÷ 36 = 0.54: ⅜ + ⅝ is 1 yd
    assert.equal(CP.build(together).fabrics[0].amount.value, 0.875);                                // 9 + 17½ = 26½, + 2.65 (10%) = 29.15; ÷ 36 = 0.81
    assert.ok(pageOf(together).includes('<td class="num">⅞ yd</td>')); });
  test('guide: a fabric used only for binding adds the waste as any fabric does', () => {
    const st = (quilt) => navyQuilt({ width: 90, height: 90, fabricWidth: 40, wastePercent: 10, ...quilt }, {}, [fx.fabric('Teal', 'f2')]);
    assert.equal(CP.build(st({})).finishing.binding.yards, 0.75);                                    // 10 strips: 25 + 2 = 27; ÷ 36 = 0.75
    const teal = CP.build(st({ bindingFabricId: 'f2' })).fabrics.find((f) => f.fabricId === 'f2');
    assert.deepEqual(teal.amount, { unit: 'yd', value: 0.875, usedInches: 25, atLeast: false }); });  // 25 + 2.5 (10%) = 27.5; ÷ 36 = 0.76
  test('guide: a precut fabric fallen back to the yard takes a yard row and can be chosen', () => {
    const st = navyQuilt({ bindingFabricId: 'f1' }, { boughtAs: 'charm' });
    st.shapes.push(squares[5]); st.pieces.push(fx.at(squares[5], 20, 20, { fabricId: 'f1' }));      // cut 5½″: no charm square holds it
    const g = CP.build(st), binding = bindingRows(g)[0];
    assert.equal(g.fabrics[0].amount.unit, 'yd'); assert.ok(binding, 'a binding row');
    assert.deepEqual([binding.unit, binding.width, binding.fabricId], ['yd', 42, 'f1']);
    assert.deepEqual(CP.bindingOptions(st, g)[1], { value: 'f1', label: 'A Navy', disabled: false }); });
  test('guide: the binding row says diagonal seams and not on the bias', () => {
    const g = CP.build(navyQuilt({ bindingFabricId: 'f1' }));
    assert.deepEqual(CP.rowText(bindingRows(g)[0], g.settings), { main: 'Binding: 7 strips 2½″ × width of fabric' + JOINED, detail: NOT_ON_THE_BIAS });
    const fq = CP.build(navyQuilt({ bindingFabricId: 'f1' }, { boughtAs: 'fatQuarter' }));
    assert.equal(CP.rowText(bindingRows(fq)[0], fq.settings).main, 'Binding: 15 strips 2½″ × 20″ (the long side of a fat quarter)' + JOINED);
    const [navy] = sections(pageOf(navyQuilt({ bindingFabricId: 'f1' })));
    assert.deepEqual(rowMains(navy).slice(1), ['Binding: 7 strips 2½″ × width of fabric' + JOINED], 'last in its fabric\'s section');
    assert.ok(!navy.includes('cg-outline')); });
  test('guide: one binding strip is not joined', () => {   // a 6″ quilt: 2 × 12 + 12 = 36″, one 40″ strip
    const sq = fx.shape('square', { size: 3 });
    const g = CP.build(fx.state({ shapes: [sq], fabrics: [fx.fabric('Navy', 'f1')], pieces: [fx.at(sq, 0, 0, { fabricId: 'f1' })], quilt: { width: 6, height: 6, bindingFabricId: 'f1' } }));
    assert.deepEqual(CP.rowText(bindingRows(g)[0], g.settings), { main: 'Binding: 1 strip 2½″ × width of fabric', detail: NOT_ON_THE_BIAS }); });
  test('guide: the Binding line says where it is counted', () => {
    const line = supplyRow(pageOf(navyQuilt({ bindingFabricId: 'f1' })), 'Binding');
    assert.ok(line.includes('<small class="cg-note">counted in A Navy; ' + NOT_ON_THE_BIAS + '</small>'), line);
    assert.deepEqual([count(line, '<td'), count(line, '<td class="num"></td>'), count(line, '<td></td>'), count(line, 'cg-box')], [5, 2, 2, 0], 'five columns, all empty');
    const today = supplyRow(pageOf(navyQuilt()), 'Binding');
    assert.ok(today.includes('<small class="cg-note">7 strips 2½″; ' + NOT_ON_THE_BIAS + '. Add 2″ for squaring, then round up in ⅛ yd steps.</small>'), today); });
  test('guide: a chosen fabric later bought as charm squares leaves the Binding line as today, with its amount', () => {
    const st = navyQuilt({ bindingFabricId: 'f1' }, { boughtAs: 'charm' }), g = CP.build(st), line = supplyRow(pageOf(st), 'Binding');
    assert.deepEqual([g.fabrics[0].amount.unit, bindingRows(g).length, g.bindingFabricId], ['charm', 0, null]);
    assert.ok(line.includes('7 strips 2½″; ' + NOT_ON_THE_BIAS), line);
    assert.ok(line.includes('<td class="num">17½″</td>') && line.includes('<td class="num">⅝ yd</td>'), line); assert.equal(count(line, 'cg-box'), 2); });
  test('guide: a fabric used only for binding comes after the quilt\'s fabrics and moves no letter', () => {
    // The default library's solids in their order (js/store.js), with Churn Dash laid on them as the sample picker lays it.
    const solids = [['Cream', '#f3ead8'], ['Blush', '#e9b8b0'], ['Terracotta', '#c8664a'], ['Mustard', '#d9a441'], ['Sage', '#9fb393'],
      ['Teal', '#2f7f86'], ['Navy', '#22344f'], ['Charcoal', '#3a3a3c']];
    const churnDash = (quilt) => { let n = 0; const uid = (prefix) => prefix + '-' + ++n;
      const library = fx.state({ fabrics: solids.map(([name, color]) => ({ id: name.toLowerCase(), name, kind: 'color', color })) });
      const change = Q.sampleQuilts.changeFrom(library, Q.sampleQuiltFiles.files['churn-dash'], uid), seen = Q.layout.view(change.tree, change.shapes);
      return { ...library, shapes: seen.shapes, pieces: [...seen.pieces], quilt: { ...library.quilt, ...change.quilt, width: seen.width, height: seen.height, ...quilt } }; };
    const letters = (st) => CP.build(st).fabrics.map((f) => f.letter + ' ' + f.name);
    assert.deepEqual(letters(churnDash({})), ['A Cream', 'B Navy']);
    assert.deepEqual(letters(churnDash({ bindingFabricId: 'teal' })), ['A Cream', 'B Navy', 'C Teal']);
    const bare = churnDash({ bindingFabricId: 'teal' }); bare.pieces.push({ ...bare.pieces[0], id: 'bare', fabricId: null });
    assert.deepEqual(letters(bare), ['A Cream', 'B Navy', 'C Teal', '– No fabric yet']); });
  test('guide: the binding list: letters, a disabled precut, and Not chosen for a fabric that is gone', () => {
    const rose = { ...fx.fabric('Rose', 'f3'), boughtAs: 'charm' }, sand = { ...fx.fabric('Sand', 'f4'), boughtAs: 'layerCake' };
    const st = fx.state({ shapes: [square4], fabrics: [fx.fabric('Teal', 'f5'), fx.fabric('Navy', 'f1'), sand, fx.fabric('Cream', 'f2'), rose],
      pieces: [...inFabric('f1', patches(square4, 2)), ...inFabric('f3', patches(square4, 2)), ...inFabric('f2', patches(square4, 2)), fx.piece(square4)],
      quilt: { bindingFabricId: 'gone' } });
    const g = CP.build(st);
    assert.deepEqual(CP.bindingOptions(st, g), [
      { value: '', label: 'Not chosen', disabled: false },
      { value: 'f1', label: 'A Navy', disabled: false },
      { value: 'f2', label: 'B Cream', disabled: false },
      { value: 'f3', label: 'C Rose (charm squares: too short)', disabled: true },
      { value: 'f5', label: 'Teal', disabled: false },
      { value: 'f4', label: 'Sand (layer cake squares: too short)', disabled: true },
    ]);
    assert.equal(g.bindingFabricId, null, 'a fabric that is gone holds no binding row, and no option names it: the list shows Not chosen'); });
  test('guide: the binding list keeps a fabric chosen only for binding in its library place, with its letter', () => {
    // Choosing moves no option, so arrow keys, which choose as they go, reach every fabric in turn.
    const st = (bindingFabricId) => fx.state({ shapes: [square4], fabrics: [fx.fabric('Teal', 'f5'), fx.fabric('Navy', 'f1'), fx.fabric('Cream', 'f2'), fx.fabric('Sand', 'f4')],
      pieces: [...inFabric('f1', patches(square4, 2)), ...inFabric('f2', patches(square4, 2))], quilt: { bindingFabricId } });
    const labels = (id) => { const s = st(id); return CP.bindingOptions(s, CP.build(s)).map((o) => o.value + ' ' + o.label); };
    assert.deepEqual(labels('f4'), [' Not chosen', 'f1 A Navy', 'f2 B Cream', 'f5 Teal', 'f4 C Sand']);
    assert.deepEqual(labels('f5'), [' Not chosen', 'f1 A Navy', 'f2 B Cream', 'f5 C Teal', 'f4 Sand']);
    assert.deepEqual(CP.build(st('f5')).fabrics.map((f) => f.letter + ' ' + f.name), ['A Navy', 'B Cream', 'C Teal'], 'the guide letters it after the quilt\'s fabrics'); });
  test('guide: no binding row on a quilt whose pieces have no readable shape', () => {
    const g = CP.build(fx.state({ fabrics: [fx.fabric('Navy', 'f1')], pieces: [{ ...fx.piece(square4, { fabricId: 'f1' }), shapeId: 'nope' }], quilt: { bindingFabricId: 'f1' } }));
    assert.deepEqual([g.fabrics, g.bindingFabricId], [[], null]); });
  test('guide: the side panel\'s amount agrees with the guide\'s', () => {
    const tealOnly = navyQuilt({ bindingFabricId: 'f2' }, {}, [fx.fabric('Teal', 'f2')]), g = CP.build(tealOnly);
    assert.deepEqual([...CP.neededTextByFabric(tealOnly)], [['f1', '⅜ yd'], ['f2', '⅝ yd']]);                     // Teal: 17½ + 2 = 19½; ÷ 36 = 0.54
    assert.deepEqual(g.fabrics.map((f) => f.amount.value), [0.375, 0.625]);
    assert.deepEqual([...CP.neededTextByFabric(navyQuilt({ bindingFabricId: 'f1' }))], [['f1', '⅞ yd']]); });
  // GUARDS: these pass before the binding can be chosen, and pin what must not change.
  test('guide: not chosen leaves every amount as it was (guard)', () => {
    const st = navyQuilt(), g = CP.build(st), line = supplyRow(pageOf(st), 'Binding');
    assert.deepEqual(g.fabrics.map((f) => f.amount), [{ unit: 'yd', value: 0.375, usedInches: 9, atLeast: false }]);
    assert.deepEqual([bindingRows(g).length, g.fabrics[0].rows.length], [0, 1]);
    assert.ok(line.includes('<td class="num">17½″</td>') && line.includes('<td class="num">⅝ yd</td>'), line);
    assert.deepEqual([...CP.neededTextByFabric(st)], [['f1', '⅜ yd']]); });
  test('guide: a deleted binding fabric leaves the Binding line as today (guard)', () => {
    const st = navyQuilt({ bindingFabricId: 'gone' }), g = CP.build(st), line = supplyRow(pageOf(st), 'Binding');
    assert.ok(line.includes('7 strips 2½″') && line.includes('<td class="num">17½″</td>') && line.includes('<td class="num">⅝ yd</td>'), line);
    assert.equal(count(line, 'cg-box'), 2);
    assert.deepEqual([bindingRows(g).length, g.fabrics[0].amount.value], [0, 0.375]); });
  test('guide: no binding row at Make 2 and none on an empty quilt (guard)', () => {
    const two = CP.build(navyQuilt({ bindingFabricId: 'f1', copies: 2 }));
    assert.equal(bindingRows(two).length, 0);
    assert.deepEqual(two.fabrics.map((f) => f.amount), CP.build(navyQuilt({ copies: 2 })).fabrics.map((f) => f.amount));
    assert.deepEqual(CP.build(fx.state({ fabrics: [fx.fabric('Navy', 'f1')], quilt: { bindingFabricId: 'f1' } })).fabrics, []); });

  // On hand and to buy (B2)
  // The HAVE box's two refusals and the page's lines under the table and in To buy. domOf(html) parses a page; textOf(el) its
  // text with spaces closed up; fabricRows(dom) the supplies table's lettered rows (No fabric yet included); toBuyLines(dom)
  // the To buy section's lines after its heading; yd(n) an amount on hand by the yard as the file holds it; nextFrame() waits
  // out a redraw (a frame, then a task). navyAndCream(quilt) is navyQuilt with ten 4″ squares in Cream (f2) too; bigNavy(onHand)
  // a 42″ half-square triangle in Navy, too big for the fabric width, so Navy is "at least", and a 4″ square with no fabric.
  const YARDS_REFUSAL = 'On hand: a number such as 1½ or 0.75, up to 1000';
  const PIECES_REFUSAL = 'On hand: a whole number, up to 1000';
  const OFFCUTS = 'HAVE counts one length of fabric at full width: smaller pieces and offcuts do not add up to yards.';
  const IN_FULL = 'A fabric with nothing under HAVE is counted in full.';
  const ENOUGH_OF_ALL = 'You have enough of every fabric.';
  const domOf = (html) => { const t = document.createElement('template'); t.innerHTML = html; return t.content; };
  const textOf = (el) => el.textContent.replace(/\s+/g, ' ').trim();
  const fabricRows = (dom) => [...dom.querySelectorAll('.cg-table tr')].filter((r) => r.cells[0] && r.cells[0].querySelector('.cg-letter'));
  const toBuyLines = (dom) => [...dom.querySelectorAll('.cg-buy p, .cg-buy li')].map(textOf);
  const yd = (amount) => ({ amount, unit: 'yard' });
  const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
  const navyAndCream = (quilt) => { const st = navyQuilt(quilt, {}, [fx.fabric('Cream', 'f2')]); st.pieces.push(...inFabric('f2', patches(square4, 10, 30))); return st; };
  const hst42 = fx.shape('hst', { size: 42 });
  const bigNavy = (onHand) => fx.state({ shapes: [hst42, square4], fabrics: [fx.fabric('Navy', 'f1')],
    pieces: [fx.at(hst42, 0, 0, { fabricId: 'f1' }), fx.at(square4, 50, 50)], quilt: { width: 60, height: 60, onHand } });
  // The supplies table's Backing, Binding and Batting at their needed amounts, as To buy lists them.
  const finishingLines = (g) => { const f = g.finishing;
    const { standard, wide } = f.backing;
    const backing = Q.cutPlan.formatYards(standard.yards) + ' at ' + Q.cutPlan.formatInches(g.settings.width) + ' wide' +
      (wide.yards < standard.yards ? ' or ' + Q.cutPlan.formatYards(wide.yards) + ' of 108″ wide backing' : '');
    return ['Backing: ' + backing, 'Binding: ' + Q.cutPlan.formatYards(f.binding.yards),
      'Batting: at least ' + Q.cutPlan.formatInches(f.batting.w) + ' × ' + Q.cutPlan.formatInches(f.batting.h)]; };

  test('fabric requirements: swatches, jobs and yardage match the 48″ sampler before and after the picture loads', () => {
    const st = fx.framedSampler(true);
    for (const print of [false, true]) {
      const dom = domOf(CP.guideHtml(CP.build(st), st, () => '', { print, picture: print ? 'blob:quilt' : '' }));
      const entries = [...dom.querySelectorAll('.cg-key li')];
      assert.equal(dom.querySelectorAll('.cg-key .mini-swatch').length, 4);
      assert.deepEqual(entries.map((li) => ['.cg-key-name', 'small', 'strong'].map((s) => textOf(li.querySelector(s)))), [
        ['A Cream', 'Blocks · Sashing', '1¼ yd'], ['B Navy', 'Blocks · Border', '1¾ yd'],
        ['C Terracotta', 'Blocks', '¼ yd'], ['D Mustard', 'Blocks · Cornerstones', '¼ yd'],
      ]);
      assert.equal(textOf(dom.querySelector('.cg-subtotal strong')), '3½ yd');
      assert.ok(toBuyLines(dom).includes('Backing: 3¼ yd at 40″ wide or 1¾ yd of 108″ wide backing'));
    }
    const sew = { ...st, quilt: { ...st.quilt, sewing: { triangles: 'sew' } } };
    const key = domOf(pageOf(sew)).querySelector('.cg-requirements');
    assert.ok(key.textContent.includes('Sew first'));
    assert.equal(textOf(key.querySelector('.cg-subtotal strong')), '3⅞ yd');
  });

  test('fabric requirements: include assigned binding once, preserve the full amount with stock, and keep precuts separate', () => {
    const st = navyQuilt({ bindingFabricId: 'f1', onHand: { f1: yd(2) } });
    const dom = domOf(pageOf(st)), total = textOf(dom.querySelector('.cg-subtotal strong'));
    assert.ok(textOf(dom.querySelector('.cg-key small')).includes('Binding'));
    assert.equal(textOf(dom.querySelector('.cg-subtotal span')), 'Quilt top and binding');
    assert.equal(total, Q.cutPlan.formatYards(CP.build(st).fabrics[0].amount.value));
    assert.ok(!toBuyLines(dom).some((line) => /^(A Navy|Binding):/.test(line)));
    const precut = domOf(pageOf(navyQuilt({}, { boughtAs: 'fatQuarter' })));
    assert.ok(!precut.querySelector('.cg-subtotal'));
    assert.ok(precut.querySelector('.cg-key strong').textContent.includes('fat quarter'));
    assert.ok(textOf(domOf(pageOf(bigNavy())).querySelector('.cg-subtotal strong')).startsWith('at least '));
  });

  test('on hand: read as the size boxes read', () => {
    const typed = [['3/4', 0.75], ['1 1/2', 1.5], ['1½', 1.5], ['0', 0], ['1 yd', 1], ['2 yards', 2], ['1/3', 0.25], ['0.3', 0.25], ['', null], ['1000', 1000], [' 2 yds ', 2]];
    for (const [text, amount] of typed) assert.deepEqual(CP.acceptOnHand(text, 'yd'), { ok: true, amount }, text);
    for (const text of ['abc', '-1', '1001', '1e3x', '1½″', '2in', 'yd']) assert.deepEqual(CP.acceptOnHand(text, 'yd'), { ok: false, message: YARDS_REFUSAL }, text);
    for (const [text, amount] of [['12', 12], ['0', 0], ['1000', 1000], [' ', null]]) assert.deepEqual(CP.acceptOnHand(text, 'charm'), { ok: true, amount }, text);
    for (const text of ['2.5', '1,000', '1001', '½', '-1', '3 yd']) assert.deepEqual(CP.acceptOnHand(text, 'fatQuarter'), { ok: false, message: PIECES_REFUSAL }, text);
  });
  test('buy text', () => {
    const need = { unit: 'yd', value: 1.25, usedInches: 0, atLeast: false };
    assert.deepEqual([null, 0, 0.5, 1.25, 1.3, 1.45, 2].map((have) => CP.buyText(need, have)), [
      { text: '', toBuy: 1.25 }, { text: '1¼ yd', toBuy: 1.25 }, { text: '¾ yd', toBuy: 0.75 }, { text: 'enough', toBuy: 0 }, { text: 'enough', toBuy: 0 },
      { text: 'enough, ⅛ yd left over', toBuy: 0 }, { text: 'enough, ¾ yd left over', toBuy: 0 }]);
    const charm = { unit: 'charm', value: 12, usedInches: 0, atLeast: false };
    assert.deepEqual([10, 12, 14, null].map((have) => CP.buyText(charm, have)),
      [{ text: '2 charm squares', toBuy: 2 }, { text: 'enough', toBuy: 0 }, { text: 'enough, 2 left over', toBuy: 0 }, { text: '', toBuy: 12 }]);
    const atLeast = { ...need, atLeast: true };
    assert.deepEqual([0, 2].map((have) => CP.buyText(atLeast, have)),
      [{ text: 'at least 1¼ yd', toBuy: 1.25 }, { text: 'may be enough: the amount needed is a minimum', toBuy: 0 }]);
  });
  test('guide: HAVE and BUY count the same rounded amount', () => {
    const st = navyQuilt({ onHand: { f1: yd(1.45) } }), [row] = fabricRows(domOf(pageOf(st)));
    assert.equal(CP.build(st).fabrics[0].have, 1.375);
    assert.equal(row.querySelector('[data-have]').value, '1⅜');
    assert.equal(textOf(row.cells[4]), 'enough, 1 yd left over');   // 1⅜ less the ⅜ needed
  });
  test('guide: the HAVE box holds the amount and its unit', () => {
    const facts = (row) => { const box = row.querySelector('input');
      return [box.dataset.have, box.getAttribute('aria-label'), box.getAttribute('inputmode'), box.value, textOf(row.cells[3])]; };
    const [yard] = fabricRows(domOf(pageOf(navyQuilt({ onHand: { f1: yd(2) } }))));
    assert.deepEqual(facts(yard), ['f1', 'On hand: Navy', 'decimal', '2', 'yd']);
    const [charm] = fabricRows(domOf(pageOf(navyQuilt({ onHand: { f1: { amount: 30, unit: 'charm' } } }, { boughtAs: 'charm' }))));
    assert.deepEqual(facts(charm), ['f1', 'On hand: Navy', 'numeric', '30', 'charm squares']);
  });
  test('guide: an amount in another unit is not used', () => {
    const st = navyQuilt({ onHand: { f1: { amount: 30, unit: 'charm' } } }), [row] = fabricRows(domOf(pageOf(st)));
    assert.deepEqual([row.querySelectorAll('[data-have]').length, row.querySelector('[data-have]').value, textOf(row.cells[4]), CP.build(st).fabrics[0].have],
      [1, '', '', null]);
  });
  test('guide: the fabric rows have a box and No fabric yet has none', () => {
    const st = navyQuilt(); st.pieces.push(fx.at(square4, 40, 40));
    const named = (r) => textOf(r.cells[0]).replace(/ ⚠$/, '');   // the stacked squares are a warning
    assert.deepEqual(fabricRows(domOf(pageOf(st))).map((r) => [named(r), r.querySelectorAll('input').length]), [['A Navy', 1], ['– No fabric yet', 0]]);
    const packs = domOf(pageOf(packQuilt()));
    assert.deepEqual([packs.querySelectorAll('.cg-pack').length > 0, packs.querySelectorAll('.cg-pack input').length, packs.querySelectorAll('[data-have]').length], [true, 0, 3]);
  });
  test('guide: the offcuts line shows only with a fabric by the yard', () => {
    assert.equal(count(pageOf(navyQuilt()), OFFCUTS), 1);
    assert.equal(count(pageOf(packQuilt()), OFFCUTS), 0);
    assert.equal(count(pageOf(navyQuilt({}, { boughtAs: 'fatQuarter' })), OFFCUTS), 0, 'the backing and binding, always by the yard, do not count');
  });
  test('guide: To buy says a fabric with no HAVE counts in full, and lists what is short, and backing and batting', () => {
    const st = navyAndCream({ onHand: { f1: yd(0.125) } }), dom = domOf(pageOf(st));
    assert.equal(textOf(dom.querySelector('.cg-buy h2')), 'TO BUY');
    assert.deepEqual(toBuyLines(dom), [IN_FULL, 'A Navy: ¼ yd', 'B Cream: ⅜ yd', ...finishingLines(CP.build(st))]);
  });
  test('guide: To buy lists at least, may be enough, and No fabric yet', () => {
    const short = bigNavy({ f1: yd(0) }), g = CP.build(short), [navy, none] = g.fabrics;
    assert.deepEqual([navy.amount.atLeast, none.name], [true, 'No fabric yet'], 'the quilt as the test means it');
    const lines = (st) => toBuyLines(domOf(pageOf(st))).slice(0, 3);
    assert.deepEqual(lines(short), [IN_FULL, 'A Navy: at least ' + Q.cutPlan.formatYards(navy.amount.value), '– No fabric yet: ' + Q.cutPlan.formatYards(none.amount.value)]);
    assert.deepEqual(lines(bigNavy({ f1: yd(100) })), [IN_FULL, 'A Navy: may be enough (the amount needed is a minimum)', '– No fabric yet: ' + Q.cutPlan.formatYards(none.amount.value)]);
    const buy = (st) => textOf(fabricRows(domOf(pageOf(st)))[0].cells[4]);
    assert.deepEqual([buy(short), buy(bigNavy({ f1: yd(100) }))], ['at least ' + Q.cutPlan.formatYards(navy.amount.value), 'may be enough: the amount needed is a minimum']);
  });
  test('guide: To buy says you have enough only when it lists no fabric', () => {
    const enough = navyQuilt({ onHand: { f1: yd(5) } });
    assert.deepEqual(toBuyLines(domOf(pageOf(enough))), [IN_FULL, ENOUGH_OF_ALL, ...finishingLines(CP.build(enough))]);
    assert.ok(!toBuyLines(domOf(pageOf(navyQuilt()))).includes(ENOUGH_OF_ALL));
    const bare = navyQuilt({ onHand: { f1: yd(5) } }); bare.pieces.push(fx.at(square4, 40, 40));
    assert.ok(!toBuyLines(domOf(pageOf(bare))).includes(ENOUGH_OF_ALL), 'No fabric yet is a fabric line');
  });
  test('guide: To buy leaves the binding out when a fabric carries it', () => {
    const binding = (st) => toBuyLines(domOf(pageOf(st))).filter((line) => line.startsWith('Binding'));
    assert.deepEqual(binding(navyQuilt()), ['Binding: ⅝ yd']);
    assert.deepEqual(binding(navyQuilt({ bindingFabricId: 'f1' })), []);
  });
  test('guide: To buy leaves finishing out at Make 2', () => {
    const st = navyQuilt({ copies: 2 });
    assert.deepEqual(toBuyLines(domOf(pageOf(st))), [IN_FULL, 'A Navy: ' + Q.cutPlan.formatYards(CP.build(st).fabrics[0].amount.value)]);
  });
  test('guide: print shows the amount or the empty box, and no empty picture place', () => {
    const st = navyAndCream({ onHand: { f1: yd(1.5) } }), print = CP.guideHtml(CP.build(st), st, () => '', { print: true }), dom = domOf(print);
    const cells = (row) => [3, 4].flatMap((i) => [textOf(row.cells[i]), row.cells[i].querySelectorAll('.cg-box').length]);
    assert.deepEqual(fabricRows(dom).map(cells), [['1½ yd', 0, 'enough, 1⅛ yd left over', 0], ['', 1, '', 1]]);
    assert.deepEqual([dom.querySelectorAll('input').length, count(print, 'cg-picture-slot'), count(print, 'cg-have-msg'), dom.querySelectorAll('.cg-buy').length], [0, 0, 0, 1]);
    assert.equal(count(CP.guideHtml(CP.build(st), st, () => '', { print: true, picture: 'blob:x' }), '<img src="blob:x"'), 1, 'a picture is printed');
    const slot = domOf(pageOf(st)).querySelector('.cg-picture-slot');
    assert.ok(slot && slot.hidden && !slot.children.length, 'on screen the place is there, empty and hidden');
  });
  test('guide: an amount written past 500 first drops those of fabrics no longer in the library, in saved order', () => {
    const gone = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => ['g' + i, yd(1)]));
    const write = (onHand, fabrics = []) => CP.onHandAfter(navyQuilt({ onHand }, {}, fabrics), { fabricId: 'f1', unit: 'yd', amount: 2 });
    const fits = write(gone(499));
    assert.deepEqual([fits.ok, Object.keys(fits.onHand).length, fits.onHand.g0, fits.onHand.f1], [true, 500, yd(1), yd(2)], 'nothing dropped while it fits');
    const past = write(gone(500));
    assert.deepEqual([past.ok, Object.keys(past.onHand).length, 'g0' in past.onHand, past.onHand.g1, past.onHand.f1], [true, 500, false, yd(1), yd(2)]);
    const library = Array.from({ length: 500 }, (_, i) => fx.fabric('F' + i, 'g' + i));
    assert.deepEqual(write(gone(500), library), { ok: false, message: 'On hand: amounts are kept for up to 500 fabrics' });
    assert.deepEqual(CP.onHandAfter(navyQuilt({ onHand: { f1: yd(1), f2: yd(1) } }), { fabricId: 'f1', unit: 'yd', amount: null }), { ok: true, onHand: { f2: yd(1) } }, 'an emptied box');
    assert.deepEqual(CP.onHandAfter(navyQuilt(), { fabricId: 'f1', unit: 'charm', amount: 3 }), { ok: true, onHand: { f1: { amount: 3, unit: 'charm' } } });
  });
  test('guide: the refusal line is written back after a redraw', () => inStore(navyQuilt(), () => openWithPicture(new Promise(() => {}), 'blob:none', async ({ page, dialog }) => {
    const box = () => page.querySelector('#cutting-page [data-have]'), line = () => page.querySelector('#cg-have-msg');
    const type = (text) => { const b = box(); b.value = text; b.dispatchEvent(new Event('change', { bubbles: true })); return b; };
    const refused = type('abc');
    assert.deepEqual([line().textContent, refused.getAttribute('aria-invalid')], [YARDS_REFUSAL, 'true'], 'said at once');
    await nextFrame();
    Q.store.setCuttingSettings({ wastePercent: 15 });
    await nextFrame();
    assert.ok(box() !== refused, 'the page was drawn again');
    assert.deepEqual([line().textContent, box().getAttribute('aria-invalid'), box().getAttribute('aria-describedby'), box().value],
      [YARDS_REFUSAL, 'true', 'cg-have-msg', ''], 'still said after a redraw, beside the saved value');
    type('1');
    await nextFrame();
    assert.deepEqual([line().textContent, box().hasAttribute('aria-invalid'), Q.store.state.quilt.onHand], ['', false, { f1: yd(1) }], 'an accepted amount clears it');
    type('abc');
    await closeDialog(dialog);
    page.querySelector('#btn-cutting').click();
    assert.equal(line().textContent, '', 'opening the guide again clears it');
  })));
  test('guide: a HAVE box typed in before a waiting redraw saves in the unit the fabric is counted in now', () => inStore(navyQuilt(), () => openWithPicture(new Promise(() => {}), 'blob:none', async ({ page }) => {
    const box = page.querySelector('#cutting-page [data-have]');
    Q.store.state.fabrics[0].boughtAs = 'fatQuarter'; // the page still shows Navy by the yard, as it does until the next frame
    box.value = '2';
    box.dispatchEvent(new Event('change', { bubbles: true }));
    assert.deepEqual(Q.store.state.quilt.onHand, { f1: { amount: 2, unit: 'fatQuarter' } });
  })));

  // Ticks on the cutting guide (B3)
  // firstRow(state) the guide's first row and keyOf(state) its key; squaresIn(fabricId, shape, quilt) ten pieces of shape in one fabric (none
  // when fabricId is null), laid out as navyQuilt's; rightTriangles(o) three 4 × 3 right triangles (a template with two hands) in Navy, each
  // with the piece fields o; items(html) the rows of a page; ticksOf(html) each row's tick box as [data-row, checked]; progressOf(html) the
  // progress line's text, or null, and its Clear ticks buttons; tickRow(page, n, checked) ticks or unticks the nth tick box of an open guide.
  const firstRow = (st) => CP.build(st).fabrics[0].rows[0];
  const keyOf = (st) => firstRow(st).key;
  const squaresIn = (fabricId, shape = square4, quilt = {}) => fx.state({ shapes: [shape], fabrics: fabricId ? [fx.fabric('Navy', fabricId)] : [],
    pieces: inFabric(fabricId, patches(shape, 10)), quilt: { width: 60, height: 60, fabricWidth: 42, ...quilt } });
  const rightTriangle = fx.shape('rightTriangle', { w: 4, h: 3 });
  const rightTriangles = (o = {}, shape = rightTriangle) => fx.state({ shapes: [shape], fabrics: [fx.fabric('Navy', 'f1')],
    pieces: fx.many(3, () => fx.piece(rightTriangle, { fabricId: 'f1', ...o })) });
  const items = (html) => [...domOf(html).querySelectorAll('.cg-rows li')];
  const ticksOf = (html) => items(html).map((li) => { const box = li.querySelector('input.cg-tick'); return box && [box.dataset.row, box.checked]; });
  const progressOf = (html) => { const line = domOf(html).querySelector('.cg-progress');
    return line && [textOf(line.querySelector('p')), [...line.querySelectorAll('button')].map((b) => [b.type, b.className, b.dataset.action, textOf(b)])]; };
  const CLEAR_TICKS = ['button', 'link-btn', 'clear-ticks', 'Clear ticks'];
  const tickRow = (page, n, checked) => { const box = page.querySelectorAll('#cutting-page input.cg-tick')[n];
    box.checked = checked; box.dispatchEvent(new Event('change', { bubbles: true })); return box; };

  test('ticks: a row\'s key names its fabric, cut, hand and seam', () => {
    const g = CP.build(navyQuilt()), row = g.fabrics[0].rows[0], key = CP.rowKey(row, g.settings);
    assert.equal(row.key, key, 'build gives each row its key');
    assert.ok(key.length < 200 && key.includes('|'), key);
    assert.equal(keyOf(squaresIn('f1')), key, 'the same cut in the same fabric');
    for (const [what, st] of [['another fabric', squaresIn('f2')], ['no fabric', squaresIn(null)], ['another cut', squaresIn('f1', fx.shape('square', { size: 5 }))],
      ['another seam', squaresIn('f1', square4, { seamAllowance: 0.5 })]]) assert.ok(keyOf(st) !== key, what);
    assert.ok(CP.rowKey({ ...row, hand: true }, g.settings) !== key, 'the other hand');
    assert.equal(keyOf(squaresIn('f1', square4, { fabricWidth: 40, wastePercent: 20, copies: 2 })), key, 'the other settings leave it');
    // A ruler cut worked out with sines (lead + advance) is read to 0.001″, never written as the engine works it out.
    const par = fx.shape('parallelogram', { w: 4.5, h: 2, slant: 2 }), parRow = firstRow(squaresIn('f1', par));
    assert.ok(!/\.\d{4}/.test(parRow.key) && /\.\d{4}/.test(String(parRow.recipe.cutW)), parRow.key);
  });
  test('ticks: sizes that differ past the third decimal share a key', () => {
    const g = CP.build(navyQuilt()), row = g.fabrics[0].rows[0];
    const sized = (d) => CP.rowKey({ ...row, recipe: { ...row.recipe, key: 'another key', cutW: row.recipe.cutW + d, cutH: row.recipe.cutH - d,
      finished: row.recipe.finished.map((x) => x + d) } }, g.settings);
    assert.deepEqual([sized(0.0004), sized(6e-16)], [row.key, row.key]);
    assert.ok(sized(0.002) !== row.key, 'two thousandths apart');
  });
  test('ticks: a template\'s key is short whatever its outline and name, and changes with the seam', () => {
    const outline = fx.many(80, (i) => { const a = (i / 80) * 2 * Math.PI, r = 3 + (i % 3) * 0.37 + (i % 7) * 0.11; return [r * Math.cos(a), r * Math.sin(a)]; });
    const blob = fx.custom(outline, 'x'.repeat(300)), id = 'f'.repeat(64);
    const st = (quilt = {}) => fx.state({ shapes: [blob], fabrics: [fx.fabric('Navy', id)], pieces: [fx.piece(blob, { fabricId: id })], quilt: { width: 60, height: 60, ...quilt } });
    const row = firstRow(st());
    assert.deepEqual([row.recipe.kind, row.recipe.key.length > 200], ['template', true], 'the outline alone is longer than a key may be');
    assert.ok(row.key.length < 200 && !row.key.includes('xxx'), row.key);
    assert.ok(/\|tpl\|[0-9a-f]{8}\|/.test(row.key), row.key);
    assert.ok(keyOf(st({ seamAllowance: 0.5 })) !== row.key, 'the seam');
  });
  test('ticks: renaming a template\'s shape keeps its key', () => {
    const row = firstRow(rightTriangles());
    assert.deepEqual([row.recipe.kind, typeof row.key], ['template', 'string']);
    assert.equal(keyOf(rightTriangles({}, { ...rightTriangle, name: 'Corner' })), row.key);
  });
  test('ticks: mirroring every piece of a template changes its key', () => {
    const plain = firstRow(rightTriangles()), mirrored = firstRow(rightTriangles({ flipX: -1 }));
    assert.deepEqual([plain.reversed, mirrored.reversed], [false, false], 'neither is the quilt\'s second hand');
    assert.ok(plain.key !== mirrored.key);
  });
  test('ticks: a repeated key gets #2', () => {
    // Two more rows whose recipes differ only past the third decimal, which no quilt of whole eighths makes.
    const rows = Q.cutPlan.rows;
    Q.cutPlan.rows = (st, settings) => { const made = rows(st, settings), [row] = made.rows;
      const twin = (n) => ({ ...row, pieceIds: row.pieceIds.slice(n, n + 1), count: 1, recipe: { ...row.recipe, key: row.recipe.key + '|' + n, cutW: row.recipe.cutW + n * 1e-4 } });
      return { ...made, rows: [row, twin(1), twin(2)] }; };
    try {
      const g = CP.build(navyQuilt()), keys = g.fabrics[0].rows.map((r) => r.key);
      assert.deepEqual(keys, [keys[0], keys[0] + '#2', keys[0] + '#3']);
      assert.equal(CP.rowKey(g.fabrics[0].rows[2], g.settings), keys[0], 'rowKey gives the key before any #2');
    } finally { Q.cutPlan.rows = rows; }
  });
  test('ticks: the tick box carries the key and the li does not', () => {
    const st = navyQuilt({ bindingFabricId: 'f1' }), g = CP.build(st), html = pageOf(st);
    const boxes = items(html).map((li) => { const box = li.querySelector('input');
      return [li.hasAttribute('data-row'), li.firstElementChild === box, box.type, box.className, box.dataset.row, box.getAttribute('aria-label')]; });
    assert.deepEqual(boxes, g.fabrics[0].rows.map((row) => [false, true, 'checkbox', 'cg-tick', row.key, CP.rowText(row, g.settings).main]));
    assert.equal(g.fabrics[0].rows.length, 2, 'the squares and the binding');
  });
  test('ticks: a ticked row shows ticked', () => {
    const key = keyOf(navyQuilt()), st = navyQuilt({ bindingFabricId: 'f1', cutDone: { [key]: 10 } });
    assert.deepEqual(ticksOf(pageOf(st)).map(([, checked]) => checked), [true, false]);
    assert.ok(!items(pageOf(st))[0].textContent.includes('count changed'));
  });
  test('ticks: a changed count unticks the row and says what it was', () => {
    const key = keyOf(navyQuilt()), html = pageOf(navyQuilt({ bindingFabricId: 'f1', cutDone: { [key]: 16 } }));
    assert.deepEqual(ticksOf(html).map(([, checked]) => checked), [false, false]);
    const details = items(html).map((li) => textOf(li.querySelector('.cg-detail')));
    assert.ok(details[0].endsWith('(count changed: was 16)'), details[0]);
    assert.ok(!details[1].includes('count changed'), details[1]);
  });
  test('ticks: a changed row\'s tick box is described by its detail, whose id comes from the row\'s place, never its key', () => {
    const key = keyOf(navyQuilt()), st = navyQuilt({ bindingFabricId: 'f1', cutDone: { [key]: 16 } }), html = pageOf(st);
    const [changed, plain] = items(html), box = changed.querySelector('input'), detail = changed.querySelector('.cg-detail');
    assert.ok(detail.id && box.getAttribute('aria-describedby') === detail.id, `${box.getAttribute('aria-describedby')} / ${detail.id}`);
    assert.equal(detail.id, 'cg-was-0-0', 'the first fabric\'s first row');
    assert.equal(domOf(html).querySelectorAll(`[id="${detail.id}"]`).length, 1, 'one element has the id');
    assert.deepEqual([plain.querySelector('input').hasAttribute('aria-describedby'), plain.querySelector('.cg-detail').hasAttribute('id')], [false, false], 'a row whose count is unchanged');
    const print = CP.guideHtml(CP.build(st), st, () => '', { print: true });
    assert.equal(domOf(print).querySelectorAll('.cg-detail[id]').length, 0, 'paper has no box to describe, so its details have no id');
  });
  test('ticks: the binding row\'s tick follows its strips', () => {
    const st = (quilt) => navyQuilt({ bindingFabricId: 'f1', ...quilt }), binding = CP.build(st()).fabrics[0].rows[1];
    assert.deepEqual([binding.binding, binding.strips, binding.count], [true, 7, 1], 'the quilt as the test means it');
    assert.deepEqual(ticksOf(pageOf(st({ cutDone: { [binding.key]: 7 } })))[1], [binding.key, true]);
    const once = items(pageOf(st({ cutDone: { [binding.key]: 1 } })))[1];
    assert.deepEqual([once.querySelector('input').checked, textOf(once.querySelector('.cg-detail')).endsWith('(count changed: was 1)')], [false, true]);
    assert.ok(CP.build(st({ bindingStripWidth: 2.25 })).fabrics[0].rows[1].key !== binding.key, 'the strip width');
    assert.ok(CP.build(st({ seamAllowance: 0.5 })).fabrics[0].rows[1].key !== binding.key, 'the seam');
  });
  test('ticks: five straight binding strips of a different length need a new mark', () => {
    const state = fx.sampleFile('pinwheel');
    state.quilt.bindingFabricId = state.fabrics[0].id;
    const guide = CP.build(state), [first] = bindingRows(guide);
    assert.deepEqual([first.strips, first.width], [5, 40]);
    state.quilt.cutDone = CP.cutDoneAfter(state, guide, { key: first.key, count: 5 }).cutDone;
    const wider = Q.editCore.preview(state, Q.resizeDesign.resize(state, 55));
    wider.quilt.fabricWidth = 50;
    const reopened = fx.viewFile(JSON.parse(Q.store.exportProjectFile(wider)));
    const [next] = bindingRows(CP.build(reopened));
    assert.deepEqual([next.strips, next.width, next.tick.ticked], [5, 50, false]);
    const restored = Q.editCore.preview(reopened, Q.resizeDesign.resize(reopened, 40));
    restored.quilt.fabricWidth = 40;
    assert.ok(bindingRows(CP.build(restored))[0].tick.ticked, 'the original length is still marked');
  });
  test('ticks: a fat-quarter binding keeps the same usable length when yardage width changes', () => {
    const state = fx.sampleFile('pinwheel');
    state.quilt.bindingFabricId = state.fabrics[0].id;
    state.fabrics[0].boughtAs = 'fatQuarter';
    const [first] = bindingRows(CP.build(state));
    state.quilt.fabricWidth = 50;
    const [next] = bindingRows(CP.build(state));
    assert.deepEqual([first.width, next.width, next.key], [20, 20, first.key]);
  });
  test('ticks: the progress line counts ticked rows', () => {
    assert.deepEqual(progressOf(pageOf(navyQuilt())), ['0 of 1 row cut', []]);
    const key = keyOf(navyQuilt()), html = pageOf(navyQuilt({ bindingFabricId: 'f1', cutDone: { [key]: 10 } }));
    assert.deepEqual(progressOf(html), ['1 of 2 rows cut', [CLEAR_TICKS]]);
    const line = domOf(html).querySelector('.cg-progress');
    assert.ok(line.nextElementSibling.matches('section.cg-fabric') && !line.previousElementSibling.matches('section.cg-fabric'), 'above the first fabric section');
  });
  test('ticks: Clear ticks shows while a changed row remains', () => {
    const key = keyOf(navyQuilt()), clear = (cutDone) => progressOf(pageOf(navyQuilt({ cutDone })))[1];
    assert.deepEqual(clear({ [key]: 16 }), [CLEAR_TICKS], 'a changed row');
    assert.deepEqual(clear({ [key]: 10 }), [CLEAR_TICKS], 'a ticked row');
    assert.deepEqual(clear({ 'gone|row': 3 }), [], 'only a tick no row has');
  });
  test('ticks: Clear ticks asks first, counting the rows it matches', () => {
    const key = keyOf(navyQuilt()), binding = CP.build(navyQuilt({ bindingFabricId: 'f1' })).fabrics[0].rows[1].key;
    const question = (cutDone) => CP.clearTicksQuestion(CP.build(navyQuilt({ bindingFabricId: 'f1', cutDone })));
    assert.equal(question({ [key]: 10, [binding]: 3, 'gone|row': 2 }),
      'Clear 2 of 3 saved ticks in this guide? This includes 1 row with a changed count. Rows outside this guide keep their ticks.');
    assert.equal(question({ [key]: 16 }), 'Clear 1 saved tick in this guide? This includes 1 row with a changed count.');
  });
  test('ticks: clearing Cream A1 on Tumbling Cubes preserves A1 from other triangle methods', () => {
    const cubes = Q.squareCubes.example(Q.squareCubes.blocks()[0]);
    const method = (triangles, triangleSquares = 'twoAtATime', cutDone) =>
      ({ ...cubes, quilt: { ...cubes.quilt, sewing: { triangles, triangleSquares }, cutDone } });
    const cut = firstRow(method('cut')), two = firstRow(method('sew')), eight = firstRow(method('sew', 'eightAtATime'));
    assert.deepEqual([cut.tick.count, two.tick.count, eight.tick.count], [216, 108, 28]);
    const kept = { [cut.key]: 216, [eight.key]: 28, 'unknown|row': 7 };
    const st = method('sew', 'twoAtATime', { [two.key]: 108, ...kept });
    const guide = CP.build(st);
    assert.deepEqual(guide.ticks, { rows: 5, ticked: 1, matched: 1, total: 4 });
    const change = CP.cutDoneAfter(st, guide, { clearVisible: true });
    assert.deepEqual(change, { ok: true, cutDone: kept });
    assert.equal(firstRow(method('sew', 'twoAtATime', change.cutDone)).tick.saved, null);
    assert.ok(firstRow(method('sew', 'eightAtATime', change.cutDone)).tick.ticked);
    assert.ok(firstRow(method('cut', 'twoAtATime', change.cutDone)).tick.ticked);
  });
  test('ticks: Clear ticks, on OK, clears them and puts the focus on the first tick box; Cancel keeps them', () => {
    const key = keyOf(navyQuilt()), confirm = Q.ui.confirm, asked = [];
    let answer = false;
    Q.ui.confirm = (...args) => { asked.push(args); return Promise.resolve(answer); };
    return inStore(navyQuilt({ cutDone: { [key]: 10 } }), () => openWithPicture(new Promise(() => {}), 'blob:none', async ({ page }) => {
      const clear = () => page.querySelector('#cutting-page [data-action="clear-ticks"]');
      clear().focus();
      clear().click();
      await nextFrame();
      assert.deepEqual([asked, Q.store.state.quilt.cutDone], [[['Clear 1 saved tick in this guide?', 'Clear ticks', true]], { [key]: 10 }], 'Cancel');
      answer = true;
      clear().click();
      await nextFrame();
      assert.deepEqual([Object.prototype.hasOwnProperty.call(Q.store.state.quilt, 'cutDone'), clear()], [false, null], 'OK clears them');
      assert.equal(document.activeElement, page.querySelector('#cutting-page input.cg-tick'), 'the first tick box has the focus');
    })).finally(() => { Q.ui.confirm = confirm; });
  });
  test('ticks: Clear ticks counts the ticks the quilt has now, though a redraw is still waiting', () => {
    const key = keyOf(navyQuilt()), binding = CP.build(navyQuilt({ bindingFabricId: 'f1' })).fabrics[0].rows[1].key, confirm = Q.ui.confirm, asked = [];
    Q.ui.confirm = (question) => { asked.push(question); return Promise.resolve(false); };
    return inStore(navyQuilt({ bindingFabricId: 'f1', cutDone: { [key]: 10 } }), () => openWithPicture(new Promise(() => {}), 'blob:none', async ({ page }) => {
      Q.store.setGuideState({ cutDone: { [key]: 10, [binding]: 7 } });
      page.querySelector('#cutting-page [data-action="clear-ticks"]').click();
      await nextFrame();
      assert.deepEqual(asked, ['Clear 2 saved ticks in this guide?']);
    })).finally(() => { Q.ui.confirm = confirm; });
  });
  test('ticks: Undo clear restores a changed count and expires on the next tick', () => {
    const key = keyOf(navyQuilt()), cutDone = { [key]: 16, 'gone|row': 8 }, confirm = Q.ui.confirm;
    Q.ui.confirm = () => Promise.resolve(true);
    return inStore(navyQuilt({ cutDone }), () => openWithPicture(new Promise(() => {}), 'blob:none', async ({ page }) => {
      const clear = () => page.querySelector('#cutting-page [data-action="clear-ticks"]').click();
      const undo = () => page.querySelector('#cutting-page [data-action="undo-clear"]');
      clear();
      await nextFrame();
      assert.deepEqual(Q.store.state.quilt.cutDone, { 'gone|row': 8 });
      undo().click();
      await nextFrame();
      assert.deepEqual(Q.store.state.quilt.cutDone, cutDone);
      assert.ok(page.querySelector('#cutting-page .cg-detail').textContent.includes('count changed: was 16'));
      assert.equal(undo(), null);
      clear();
      await nextFrame();
      tickRow(page, 0, true);
      await nextFrame();
      assert.equal(undo(), null);
      assert.deepEqual(Q.store.state.quilt.cutDone, { [key]: 10, 'gone|row': 8 });
    })).finally(() => { Q.ui.confirm = confirm; });
  });
  test('ticks: a seam allowance changed and changed back keeps the other ticks', () => inStore(navyQuilt(), () => openWithPicture(new Promise(() => {}), 'blob:none', async ({ page }) => {
    const seam = async (seamAllowance) => { Q.store.setCuttingSettings({ seamAllowance }); await nextFrame(); };
    const quarter = tickRow(page, 0, true).dataset.row;
    assert.deepEqual(Q.store.state.quilt.cutDone, { [quarter]: 10 }, 'a tick saves the row\'s count');
    await seam(0.5);
    const box = page.querySelector('#cutting-page input.cg-tick'), half = box.dataset.row;
    assert.deepEqual([box.checked, half !== quarter], [false, true], 'at ½″ the row is another cut');
    tickRow(page, 0, true);
    await seam(0.25);
    const back = page.querySelector('#cutting-page input.cg-tick');
    assert.deepEqual([back.dataset.row, back.checked, Q.store.state.quilt.cutDone],
      [quarter, true, { [quarter]: 10, [half]: 10 }], 'back at ¼″ the tick is there, and the ½″ one is kept');
    tickRow(page, 0, false);
    assert.deepEqual(Q.store.state.quilt.cutDone, { [half]: 10 }, 'unticking removes the row\'s tick alone');
  })));
  test('ticks: a tick written past 2,000 first drops ticks no row has now, in saved order', () => {
    const gone = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => ['gone|' + i, 1]));
    const write = (cutDone, count = 10) => { const st = navyQuilt({ cutDone }), g = CP.build(st); return CP.cutDoneAfter(st, g, { key: g.fabrics[0].rows[0].key, count }); };
    const key = keyOf(navyQuilt());
    const fits = write(gone(1999));
    assert.deepEqual([fits.ok, Object.keys(fits.cutDone).length, fits.cutDone['gone|0'], fits.cutDone[key]], [true, 2000, 1, 10], 'nothing dropped while it fits');
    const past = write(gone(2000));
    assert.deepEqual([past.ok, Object.keys(past.cutDone).length, 'gone|0' in past.cutDone, past.cutDone['gone|1'], past.cutDone[key]], [true, 2000, false, 1, 10]);
    assert.deepEqual(write({ [key]: 10, 'gone|0': 1 }, null), { ok: true, cutDone: { 'gone|0': 1 } }, 'an untick');
    const rows = Object.keys(gone(2000)).map((k) => ({ key: k }));
    assert.deepEqual(CP.cutDoneAfter(navyQuilt({ cutDone: gone(2000) }), { fabrics: [{ rows }] }, { key, count: 10 }),
      { ok: false, message: 'Ticks are kept for up to 2,000 rows' }, 'every place taken by a row the guide has');
  });
  test('ticks: print shows a ✓ in a ticked box', () => {
    const key = keyOf(navyQuilt()), print = (st) => CP.guideHtml(CP.build(st), st, () => '', { print: true });
    const html = print(navyQuilt({ bindingFabricId: 'f1', cutDone: { [key]: 10 } }));
    assert.deepEqual(items(html).map((li) => li.firstElementChild.outerHTML), ['<span class="cg-tick">✓</span>', '<span class="cg-tick"></span>']);
    assert.deepEqual([domOf(html).querySelectorAll('input, button').length, progressOf(html)], [0, ['1 of 2 rows cut', []]], 'no box or button, and the count');
    assert.equal(progressOf(print(navyQuilt())), null, 'no count on paper while nothing is ticked');
  });

  // Strip sharing (C2)
  // shareState(specs, quilt, fabric) a quilt of one fabric, f1 Navy (with fabric's fields added), holding count pieces of each
  // [type, params, count] spec, at 40″ unless quilt names a width; detailsOf(state) the detail of each of its rows in build's
  // order; sampleState(slug) a sample quilt laid on an empty library. SHARE holds the plan's hand-worked cases.
  const shareState = (specs, quilt = {}, fabric = {}) => {
    const shapes = specs.map(([type, params]) => fx.shape(type, params));
    return fx.state({ shapes, fabrics: [{ ...fx.fabric('Navy', 'f1'), ...fabric }], quilt: { fabricWidth: 40, ...quilt },
      pieces: specs.flatMap(([, , n], i) => fx.many(n, () => fx.piece(shapes[i], { fabricId: 'f1' }))) });
  };
  const detailsOf = (st) => { const g = CP.build(st); return g.fabrics[0].rows.map((r) => CP.rowText(r, g.settings).detail); };
  const sampleState = (slug) => { let n = 0; const library = fx.state({}), uid = (prefix) => prefix + '-' + ++n;
    const change = Q.sampleQuilts.changeFrom(library, Q.sampleQuiltFiles.files[slug], uid), seen = Q.layout.view(change.tree, change.shapes);
    return { ...library, fabrics: change.fabrics, shapes: seen.shapes, pieces: [...seen.pieces], quilt: { ...library.quilt, ...change.quilt, width: seen.width, height: seen.height } }; };
  const SHARE = fx.stripSharing;
  const FAT_QUARTER = { boughtAs: 'fatQuarter' };
  test('guide: a recipient trims only the saved end and counts its remaining strips separately', () => assert.deepEqual(detailsOf(shareState(SHARE.F)), [
    '3 strips 4⅞″ × width of fabric. 2 strips × 8 + last strip × 2 = 18 squares; cut each square once on the diagonal; if making a square, press and square up to 4½″. Reserve the last strip end for A2.',
    'Use the A1 strip 3 end (30¼″ × 4⅞″). Trim the 4⅞″ side to 4½″, then cut 12 rectangles. For the other 24, use 3 strips 2½″ × width of fabric. 3 strips × 8 = 24 rectangles']));
  test('guide: two full strips give, and the recipient takes all its squares from them', () => assert.deepEqual(detailsOf(shareState(SHARE.A)), [
    '2 strips 12½″ × width of fabric. 2 strips × 3 = 6 squares. Reserve both ends for A2.',
    'Use the A1 strip ends. Cut 10 squares in all, 5 from each of strips 1–2 (2½″ wide)']));
  test('guide: a row that takes and gives says both, in order', () => assert.equal(detailsOf(shareState(SHARE.E))[1],
    'Use the A1 strip ends. Cut 10 squares in all, 5 from each of strips 1–2 (2½″ wide). For the other 10, use 1 strip 2½″ × width of fabric. Reserve this end for A3.'));
  test('guide: fat quarters give and take in their own words', () => assert.deepEqual(detailsOf(shareState(SHARE.G, { wastePercent: 0 }, FAT_QUARTER)), [
    '2 strips 6½″ × 20″ (the long side of a fat quarter). 1 strip × 3 + last strip × 1 = 4 squares. Reserve the last strip end for A2.',
    'Use the A1 strip 2 end (13½″ × 6½″). Trim the 6½″ side to 3½″, then cut 3 squares. For the other 3, use 1 strip 3½″ × 10½″ (from a fat quarter)']));
  test('guide: a fat-quarter fabric fallen back to the yard gives by the yard', () => assert.deepEqual(detailsOf(shareState(SHARE.H, {}, FAT_QUARTER)), [
    '1 strip 18½″ × width of fabric. Reserve this end for A2.',
    'Use the A1 end (21½″ × 18½″). Cut 1 square']));
  test('guide: a square-cut row takes squares and cuts them on the diagonal', () => assert.deepEqual(detailsOf(shareState(SHARE.I)), [
    '1 strip 12½″ × width of fabric. Reserve this end for A2.',
    'Use the A1 end (15″ × 12½″). Cut 4 squares; cut each square once on the diagonal; if making a square, press and square up to 2½″']));
  test('guide: one full strip gives', () => assert.deepEqual(detailsOf(shareState(SHARE.K)), [
    '1 strip 12½″ × width of fabric. Reserve this end for A2.',
    'Use the A1 end (2½″ × 12½″). Cut 5 squares']));
  test('guide: the recipient trims the last strip end and the two full strip ends', () => {
    const st = shareState([['qst', { size: 10 }, 32], ['rectangle', { w: 10.5, h: 2 }, 11]]);
    assert.deepEqual(detailsOf(st), [
      '3 strips 11¼″ × width of fabric. 2 strips × 3 + last strip × 2 = 8 squares; cut each square twice on the diagonal. Reserve all 3 ends for A2.',
      'Use the A1 strip ends. Trim each 11¼″ side to 11″. Cut 11 rectangles in all, 2 from each of strips 1–2 (6¼″ wide) and 7 from strip 3 (17½″ wide)']);
  });
  test('guide: Sawtooth Star gives from its last strip and a full one, both named', () => {
    const details = detailsOf(sampleState('sawtooth-star'));
    assert.equal(details.filter((d) => d.includes('Reserve')).length, 1);
    assert.ok(details.some((d) => d.includes('2 from strip 1 (3¾″ wide) and 6 from strip 2 (11″ wide)')), JSON.stringify(details));
  });
  test('guide: a one-strip giving row prints its strip whole', () => {
    const [byYard] = detailsOf(shareState(SHARE.H, {}, FAT_QUARTER));
    assert.ok(byYard.startsWith('1 strip 18½″ × width of fabric. ') && !byYard.includes('per strip'), byYard);
    assert.deepEqual(detailsOf(shareState([['square', { size: 6 }, 2], ['square', { size: 3 }, 2]], {}, FAT_QUARTER)), [
      '1 strip 6½″ × 20″ (the long side of a fat quarter). Reserve this end for A2.',
      'Use the A1 end (7″ × 6½″). Trim the 6½″ side to 3½″, then cut 2 squares']);
  });
  test('guide: a single strip names its recipient whether full or not', () => {
    assert.ok(detailsOf(shareState(SHARE.K))[0].endsWith('Reserve this end for A2.'), 'full');
    assert.ok(detailsOf(shareState(SHARE.H, {}, FAT_QUARTER))[0].endsWith('Reserve this end for A2.'), 'not full');
  });
  test('guide: a square-cut row that takes counts its cuts in squares', () => {
    const st = shareState(SHARE.I), g = CP.build(st), [giver, taker] = g.fabrics[0].rows.map((r) => CP.rowText(r, g.settings).detail);
    assert.equal(g.fabrics[0].rows[1].recipe.name, 'triangle');
    assert.ok(taker.includes('Cut 4 squares') && !taker.includes('triangle'), taker);
    assert.ok(!giver.includes('triangle'), giver);
  });
  test('guide: a taking row follows the row it takes from, and gives.to names it', () => {
    // Ohio V2's cream at 42″: 12½″ × 2½″ rectangles are planned first, then 5¼″ squares cut twice, then 4½″ squares.
    const st = shareState([['rectangle', { w: 12, h: 2 }, 40], ['qst', { size: 4 }, 104], ['square', { size: 4 }, 64]], { fabricWidth: 42 });
    assert.deepEqual(Q.cutPlan.rows(st, Q.cutPlan.settings(st.quilt)).rows.map((r) => r.recipe.cutW), [12.5, 5.25, 4.5], 'the planned order');
    const rows = CP.build(st).fabrics[0].rows;
    assert.deepEqual(rows.map((r) => r.recipe.cutW), [5.25, 4.5, 12.5]);
    assert.deepEqual(rows.map((r) => [r.gives ? r.gives.to : null, r.takes ? r.takes.from : null]), [[1, null], [2, 0], [null, 1]]);
  });
  test('guide: sharing moves no tick key', () => {
    const st = shareState(SHARE.C), g = CP.build(st), rows = g.fabrics[0].rows, unshared = Q.cutPlan.rows(st, g.settings).rows;
    assert.ok(rows.some((r) => r.gives), 'the quilt shares');
    for (const row of rows) assert.equal(row.key, CP.rowKey(unshared.find((r) => r.recipe.key === row.recipe.key && r.hand === row.hand), g.settings));
    const taker = rows.find((r) => r.takes), ticked = { ...st, quilt: { ...st.quilt, cutDone: { [taker.key]: taker.count } } };
    assert.equal(CP.build(ticked).fabrics[0].rows.find((r) => r.key === taker.key).tick.ticked, true);
    // Two rows of one key (their 2½″ squares differ past the third decimal, as in the #2 test): the first, thirty squares,
    // saves no strip by taking; the second, ten, takes and moves ahead of it. Its key stays the #2 it was planned with.
    const plannedRows = Q.cutPlan.rows;
    Q.cutPlan.rows = (state, settings) => { const made = plannedRows(state, settings), [big, small] = made.rows;
      const twin = { ...small, count: 30, recipe: { ...small.recipe, key: small.recipe.key + '|twin', cutW: small.recipe.cutW + 1e-4 } };
      return { ...made, rows: [big, twin, small] }; };
    try {
      const twins = shareState(SHARE.A), built = CP.build(twins), moved = built.fabrics[0].rows, key = CP.rowKey(moved[1], built.settings);
      assert.deepEqual(moved.map((r) => [r.count, r.takes ? r.takes.from : null]), [[6, null], [10, 0], [30, null]], 'the taking twin moves ahead');
      assert.deepEqual(moved.map((r) => r.key.endsWith('#2')), [false, true, false]);
      assert.equal(moved[2].key, key);
      const tickedTwin = { ...twins, quilt: { ...twins.quilt, cutDone: { [key + '#2']: 10 } } };
      assert.deepEqual(CP.build(tickedTwin).fabrics[0].rows.map((r) => r.tick.ticked), [false, true, false]);
    } finally { Q.cutPlan.rows = plannedRows; }
  });
  test('guide: the fabric\'s amount and the side panel fall together', () => {
    const st = shareState(SHARE.C);                                       // 27 + 2.7 = 29.7; ÷ 36 = 0.825; unshared 29.5 + 2.95, 1 yd
    assert.equal(CP.build(st).fabrics[0].amount.value, 0.875);
    assert.equal(CP.neededTextByFabric(st).get('f1'), '⅞ yd');
  });
  test('guide: the legend names what is left of a strip', () => assert.equal(legendOfState(shareState(SHARE.A)),
    'Reserve shared strip ends for the rows named in the cutting guide. For top fabrics by the yard, NEEDED adds 10% or 2″, whichever is greater, and rounds up in ⅛ yd steps.'));
  test('guide: a quilt that shares nothing keeps the legend\'s sentence (guard)', () => assert.equal(legendOfState(shareState(SHARE.B)),
    'Each cut size has its own strips, so a few small cuts can need more fabric than they seem to. For top fabrics by the yard, NEEDED adds 10% or 2″, whichever is greater, and rounds up in ⅛ yd steps.'));

  // Strip pictures (C3)
  // rowsOf(st) build's rows of the quilt's first fabric; picture(row, widest) its strip picture as an <svg> element, null
  // for ''; viewBox(svg) and all(svg, cls) its viewBox and its elements of class cls; box(rect) a rect's [x, y, width,
  // height]; segments(path) the M…L lines of a path's d as [[x1, y1], [x2, y2]]; span(path) the [least x, most x] its
  // lines reach. near(a, b) compares numbers or lists of them to 0.001″, as svgNumber writes them.
  const rowsOf = (st) => CP.build(st).fabrics[0].rows;
  const picture = (row, widest = row.width) => { const html = CP.stripSvg(row, widest); return html ? domOf(html).querySelector('svg') : null; };
  const viewBox = (svg) => svg.getAttribute('viewBox');
  const all = (svg, cls) => [...svg.querySelectorAll('.' + cls)];
  const box = (rect) => ['x', 'y', 'width', 'height'].map((a) => Number(rect.getAttribute(a)));
  const segments = (path) => [...path.getAttribute('d').matchAll(/M\s*([-\d.]+)[ ,]([-\d.]+)\s*L\s*([-\d.]+)[ ,]([-\d.]+)/g)]
    .map((m) => [[Number(m[1]), Number(m[2])], [Number(m[3]), Number(m[4])]]);
  const span = (path) => { const xs = segments(path).flat().map(([x]) => x); return [Math.min(...xs), Math.max(...xs)]; };
  const near = (a, b) => { const [p, q] = [[a].flat(Infinity), [b].flat(Infinity)]; return p.length === q.length && p.every((v, i) => Math.abs(v - q[i]) <= 0.001); };
  const CHARM = { boughtAs: 'charm' };
  test('guide: the Tumbling HST strip counts agree with the pictured repetitions on screen and paper', () => {
    // The same 2⅞″ starting squares as the sewn pairs, plus the dark fabric’s plain 2½″ squares.
    const light = shareState([['square', { size: 2.375 }, 108]]);
    const dark = shareState([['square', { size: 2.375 }, 54], ['square', { size: 2 }, 54]]);
    for (const print of [false, true]) {
      const rows = (st) => items(CP.guideHtml(CP.build(st), st, () => '', { print }));
      const [cream] = rows(light), [pairs, plain] = rows(dark);
      for (const [li, counts, repeats, text] of [
        [cream, [13, 4], ['× 8', '× 1'], '8 strips × 13 + last strip × 4 = 108 squares'],
        [pairs, [13, 2], ['× 4', '× 1'], '4 strips × 13 + last strip × 2 = 54 squares'],
        [plain, [16, 5], ['× 2', '× 1'], '2 strips × 16 + last strip × 5 = 37 squares'],
      ]) {
        const detail = textOf(li.querySelector('.cg-detail'));
        assert.ok(detail.includes(text) && !detail.includes('per strip'), detail);
        const svg = li.querySelector('svg.cg-strip');
        assert.deepEqual(all(svg, 'cg-band').map((band) => all(svg, 'cg-cut').filter((cut) => box(cut)[1] === box(band)[1]).length), counts);
        assert.deepEqual([...li.querySelectorAll('.cg-repeats b')].map(textOf), repeats);
      }
      assert.ok(textOf(pairs).includes('Reserve all 5 ends for A2.'));
      assert.ok(!textOf(pairs).includes('Trim each'));
      assert.ok(textOf(plain).includes('Cut 17 squares in all, 1 from each of strips 1–4 (2⅝″ wide) and 13 from strip 5 (34¼″ wide)'));
      assert.deepEqual([...pairs.querySelectorAll('.cg-strip-key span')].map(textOf), ['This row', 'Reserved', 'Trim', 'Unused']);
    }
  });
  test('guide: the sampler A2 strip end is reserved once and subcut in A3 then A4', () => {
    const st = shareState([['rectangle', { w: 12, h: 2 }, 12], ['qst', { size: 6 }, 4],
      ['qst', { size: 4 }, 20], ['rectangle', { w: 6, h: 2 }, 1]]);
    const guide = CP.build(st);
    for (const print of [false, true]) {
      const lis = items(CP.guideHtml(guide, st, () => '', { print }));
      assert.deepEqual(lis.map((li) => textOf(li.querySelector('.cg-ref'))), ['A1', 'A2', 'A3', 'A4']);
      const details = lis.map((li) => textOf(li.querySelector('.cg-detail')));
      assert.ok(details[1].endsWith('Reserve this end for A3 and A4.'));
      assert.ok(details[2].startsWith('Use the A2 end (32¾″ × 7¼″). Cut 5 squares'));
      assert.equal(details[3], 'After A3, use the A2 end (6½″ × 7¼″). Cut 1 rectangle');
      assert.equal(count(details.join(' ').toLowerCase(), 'cut 5 squares'), 1);
      assert.equal(count(details.join(' ').toLowerCase(), 'cut 1 rectangle'), 1);
      assert.equal(lis[1].querySelectorAll('svg.cg-strip circle.cg-reserved').length, 6);
      assert.deepEqual([...lis[1].querySelectorAll('.cg-strip-key span')].map(textOf), ['This row', 'Reserved', 'Unused']);
    }
  });
  test('strip picture: partially used and untouched ends on full strips have their own bands', () => {
    const st = shareState([['square', { size: 12 }, 9], ['square', { size: 2 }, 7]]);
    const svg = picture(rowsOf(st)[0]);
    const reserved = all(svg, 'cg-give').map(box);
    assert.deepEqual(all(svg, 'cg-band').map(box).map(([, y, , h]) => reserved.filter(([, top]) => top >= y && top < y + h).length), [5, 2, 0]);
    assert.ok(detailsOf(st)[1].includes('5 from strip 1 (2½″ wide) and 2 from strip 2 (2½″ wide)'));
  });
  test('strip picture: a partial last precut shows its actual strips and cuts', () => {
    const st = shareState([['square', { size: 2 }, 9]], {}, CHARM);
    const svg = picture(rowsOf(st)[0]);
    assert.equal(detailsOf(st)[0], '5 strips 2½″ × 5″ (2 charm squares × 2 strips + 1 strip from the last square). 4 strips × 2 + last strip × 1 = 9 squares');
    assert.deepEqual(all(svg, 'cg-cut').map(box).map(([, y]) => y), [0, 0, 2.5, 2.5, 6]);
    const dom = domOf(CP.guideHtml(CP.build(st), st, () => '', {}));
    assert.deepEqual([...dom.querySelectorAll('.cg-repeats b')].map(textOf), ['× 2', '× 1']);
  });
  test('strip picture: 16 squares 2″ on 40″ draw one band 40 by 2½ with 16 cuts and nothing left over', () => {
    const [row] = rowsOf(shareState([['square', { size: 2 }, 16]])), html = CP.stripSvg(row, 40), svg = picture(row);
    assert.ok(html.startsWith('<svg class="cg-strip" viewBox="0 0 40 2.5" aria-hidden="true" focusable="false" style="--inches: 40; --share: 1">'), html);
    assert.deepEqual([all(svg, 'cg-band').map(box), all(svg, 'cg-cut').length, all(svg, 'cg-left').length], [[[0, 0, 40, 2.5]], 16, 0]);
    assert.deepEqual(all(svg, 'cg-cut').map(box).slice(0, 2), [[0, 0, 2.5, 2.5], [2.5, 0, 2.5, 2.5]]);
  });
  test('strip picture: 20 squares draw a second band with 4 cuts and what is left', () => {
    const svg = picture(rowsOf(shareState([['square', { size: 2 }, 20]]))[0]);
    assert.equal(viewBox(svg), '0 0 40 6');
    assert.deepEqual(all(svg, 'cg-band').map(box), [[0, 0, 40, 2.5], [0, 3.5, 40, 2.5]]);
    assert.deepEqual([all(svg, 'cg-cut').length, all(svg, 'cg-cut').filter((c) => box(c)[1] === 3.5).length], [20, 4]);
    assert.equal(all(svg, 'cg-left').length, 1);
    assert.deepEqual(span(all(svg, 'cg-left')[0]), [10, 40], 'past the last strip\'s four cuts');
  });
  test('strip picture: a row with one strip that is not full draws that strip as it is cut', () => {
    const svg = picture(rowsOf(shareState([['square', { size: 2 }, 4]]))[0]);
    assert.deepEqual([viewBox(svg), all(svg, 'cg-cut').length, all(svg, 'cg-left').length], ['0 0 40 2.5', 4, 1]);
    assert.ok(segments(all(svg, 'cg-left')[0]).flat().every(([x, y]) => x >= 10 - 1e-9 && x <= 40 && y >= 0 && y <= 2.5), 'every line inside what is left');
  });
  test('strip picture: a full last strip has no band of its own', () => {
    const svg = picture(rowsOf(shareState(SHARE.A))[0]);
    assert.deepEqual([viewBox(svg), all(svg, 'cg-band').length, all(svg, 'cg-cut').length, all(svg, 'cg-left').length], ['0 0 40 12.5', 1, 3, 0]);
    assert.deepEqual(all(svg, 'cg-give').map(box), [0, 1, 2, 3, 4].map((k) => [37.5, k * 2.5, 2.5, 2.5]), 'five in one column');
  });
  test('strip picture: a partly filled column leaves its corner over', () => {
    const svg = picture(rowsOf(shareState(SHARE.C))[0]);
    assert.deepEqual([viewBox(svg), all(svg, 'cg-cut').length, all(svg, 'cg-give').length, all(svg, 'cg-left').length], ['0 0 40 26', 6, 4, 2]);
    assert.ok(segments(all(svg, 'cg-left')[0]).flat().every(([x, y]) => x >= 37.5 - 1e-9 && y >= 10 - 1e-9), 'under the fourth cut');
  });
  test('strip picture: the strip under a full column of given cuts is left over', () => {
    const svg = picture(rowsOf(shareState(SHARE.I))[0]);
    assert.deepEqual([viewBox(svg), all(svg, 'cg-cut').length, all(svg, 'cg-trim').length, all(svg, 'cg-left').length], ['0 0 40 12.5', 2, 0, 1]);
    assert.ok(near(all(svg, 'cg-give').map(box), [0, 1, 2, 3].map((k) => [25, k * 2.875, 2.875, 2.875])), 'four in one column');
    const under = segments(all(svg, 'cg-left')[0]).filter((s) => s.every(([x, y]) => x >= 25 - 1e-9 && x <= 27.875 + 1e-9 && y >= 11.5 - 1e-9));
    const xs = under.flat().map(([x]) => x);
    assert.ok(under.length > 0 && near([Math.min(...xs), Math.max(...xs)], [25, 27.875]), JSON.stringify(under));
  });
  test('strip picture: a row that took draws only its own cuts, then what it gives', () => {
    const middle = rowsOf(shareState(SHARE.E))[1], svg = picture(middle);
    assert.deepEqual([middle.takes.cuts, middle.gives.cuts], [10, 7]);
    assert.deepEqual([viewBox(svg), all(svg, 'cg-band').length, all(svg, 'cg-cut').length], ['0 0 40 2.5', 1, 10]);
    assert.deepEqual(all(svg, 'cg-give').map(box), [0, 1, 2, 3, 4, 5, 6].map((k) => [25 + 2 * k, 0, 2, 2]));
    assert.deepEqual(all(svg, 'cg-trim').map(box), [[25, 2, 15, 0.5]]);
    assert.equal(all(svg, 'cg-left').length, 1);
    assert.deepEqual(span(all(svg, 'cg-left')[0]), [39, 40]);
  });
  test('strip picture: given cuts start where what is left of the strip begins, as sharing worked it out', () => {
    // gives.endW and gives.lastEndW come from Q.yardage's own-cuts rule; the picture's own cuts must end where they say.
    const givers = [SHARE.A, SHARE.C, SHARE.E, SHARE.F, SHARE.I, SHARE.K].map((c) => rowsOf(shareState(c)).filter((r) => r.gives))
      .concat([rowsOf(shareState(SHARE.G, { wastePercent: 0 }, FAT_QUARTER)).filter((r) => r.gives)]).flat();
    assert.equal(givers.length, 8);
    for (const row of givers) {
      const g = row.gives, svg = picture(row), bands = all(svg, 'cg-band').map(box), gives = all(svg, 'cg-give').map(box);
      const startIn = (band) => Math.min(...gives.filter(([, y]) => y >= band[1] - 1e-9 && y < band[1] + band[3] - 1e-9).map(([x]) => x));
      const want = g.lastEnd ? row.width - g.lastEndW : row.width - g.endW, band = g.lastEnd ? bands[bands.length - 1] : bands[0];
      assert.ok(near(startIn(band), want), JSON.stringify([row.recipe.key, startIn(band), want]));
    }
  });
  test('strip picture: what is left over is hatched across the diagonals and the angled cuts', () => {
    const lefts = [rowsOf(shareState(SHARE.F))[0], rowsOf(shareState([['angleDiamond', { side: 2, angle: 45 }, 4]]))[0]]
      .flatMap((row) => all(picture(row), 'cg-left'));
    assert.ok(lefts.length >= 2);
    for (const path of lefts) for (const [[x1, y1], [x2, y2]] of segments(path)) assert.ok(near(x2 - x1, y2 - y1) && x2 > x1, path.getAttribute('d'));
  });
  test('strip picture: a left over too small for a whole line gets one through its centre', () => {
    const base = rowsOf(shareState([['square', { size: 2 }, 4]]))[0];
    const tiny = { ...base, width: 0.8, stripHeight: 0.5, cuts: 1, strips: 1, perStrip: 1, recipe: { ...base.recipe, cutW: 0.5, cutH: 0.5 } };
    const [path] = all(picture(tiny), 'cg-left');
    assert.ok(path && near(segments(path), [[[0.5, 0.1], [0.8, 0.4]]]), path && path.getAttribute('d'));
  });
  test('strip picture: a square cut once draws one diagonal and twice draws two', () => {
    const diagonals = (type, n) => all(picture(rowsOf(shareState([[type, { size: 4 }, n]]))[0]), 'cg-diag').map((d) => segments(d).length);
    assert.deepEqual(diagonals('hst', 4), [1, 1]);
    assert.deepEqual(diagonals('qst', 8), [2, 2]);
    assert.deepEqual(all(picture(rowsOf(shareState([['square', { size: 4 }, 2]]))[0]), 'cg-diag'), []);
  });
  test('strip picture: a giving strip shows the cuts it gives and its trim', () => {
    const svg = picture(rowsOf(shareState(SHARE.F))[0]), second = 4.875 + 1, inSecond = (el) => box(el)[1] >= second - 1e-9;
    assert.deepEqual([viewBox(svg), all(svg, 'cg-band').map(box)], ['0 0 40 10.75', [[0, 0, 40, 4.875], [0, second, 40, 4.875]]]);
    assert.deepEqual([all(svg, 'cg-cut').length, all(svg, 'cg-cut').filter(inSecond).length], [10, 2]);
    const given = all(svg, 'cg-give');
    assert.ok(given.length === 12 && given.every((g) => inSecond(g) && near(box(g).slice(2), [2.5, 4.5])), JSON.stringify(given.map(box)));
    assert.ok(near(all(svg, 'cg-trim').map(box), [[9.75, second + 4.5, 30.25, 0.375]]), JSON.stringify(all(svg, 'cg-trim').map(box)));
  });
  test('strip picture: the taking row draws only its own strips', () => {
    const taker = rowsOf(shareState(SHARE.F))[1], svg = picture(taker);
    assert.deepEqual([taker.strips, viewBox(svg), all(svg, 'cg-band').length, all(svg, 'cg-cut').length, all(svg, 'cg-give').length], [3, '0 0 40 2.5', 1, 8, 0]);
  });
  test('strip picture: a fat quarter\'s band is 20 wide', () => {
    const [row] = rowsOf(shareState([['square', { size: 3 }, 4]], {}, FAT_QUARTER)), html = CP.stripSvg(row, 40);
    assert.ok(html.startsWith('<svg class="cg-strip" viewBox="0 0 20 3.5" aria-hidden="true" focusable="false" style="--inches: 20; --share: 0.5">'), html);
  });
  test('strip picture: a whole charm square is 5 by 5', () => {
    const svg = picture(rowsOf(shareState([['square', { size: 4.5 }, 3]], {}, CHARM))[0]);
    assert.deepEqual([viewBox(svg), all(svg, 'cg-cut').map(box), all(svg, 'cg-left').length], ['0 0 5 5', [[0, 0, 5, 5]], 0]);
  });
  test('strip picture: a charm row of 2½″ squares draws one charm square holding two strips', () => {
    const [row] = rowsOf(shareState([['square', { size: 2 }, 8]], {}, CHARM)), svg = picture(row);
    assert.deepEqual([row.strips, row.perStrip, row.stripHeight], [4, 2, 2.5]);
    assert.deepEqual([viewBox(svg), all(svg, 'cg-cut').map(box), all(svg, 'cg-left').length],
      ['0 0 5 5', [[0, 0, 2.5, 2.5], [2.5, 0, 2.5, 2.5], [0, 2.5, 2.5, 2.5], [2.5, 2.5, 2.5, 2.5]], 0]);
  });
  test('strip picture: a cut as tall as a charm square but narrower leaves the rest of its strip over', () => {
    const svg = picture(rowsOf(shareState([['rectangle', { w: 4.5, h: 3 }, 3]], {}, CHARM))[0]);
    assert.deepEqual([viewBox(svg), all(svg, 'cg-cut').map(box), all(svg, 'cg-left').length], ['0 0 5 5', [[0, 0, 3.5, 5]], 1]);
    assert.deepEqual(span(all(svg, 'cg-left')[0]), [3.5, 5]);
  });
  test('strip picture: the rest of a charm square is left over unless the fabric shares its squares', () => {
    const lone = picture(rowsOf(shareState([['square', { size: 3 }, 2]], {}, CHARM))[0]);
    assert.ok(segments(all(lone, 'cg-left')[0]).some((s) => s.every(([, y]) => y >= 3.5 - 1e-9)), 'below the strip');
    // Both sizes come from the same 40 squares. Show their actual strips,
    // without multiplying a second, independent supply of precuts.
    const shared = rowsOf(sharedCharmQuilt());
    assert.deepEqual(shared.map((r) => r.sharesPrecuts), [true, true]);
    assert.deepEqual(shared.map((r) => viewBox(picture(r))), ['0 0 5 3', '0 0 5 2']);
    assert.deepEqual(shared.map((r) => Q.cuttingSvg.stripPicture(r, 5).repeats), [[40], [40]]);
  });
  test('strip picture: equilateral cuts zigzag and diamond cuts are parallel', () => {
    const firstTwo = (type, params) => { const [row] = rowsOf(shareState([[type, params, 4]])), [path] = all(picture(row), 'cg-cut');
      return { r: row.recipe, h: row.stripHeight, lines: segments(path).slice(0, 2), n: segments(path).length }; };
    const eq = firstTwo('equilateral', { size: 4 });
    assert.equal(eq.n, 5, 'four cuts, five lines');
    assert.ok(near(eq.lines, [[[0, eq.h], [eq.r.lead, 0]], [[eq.r.advance, 0], [eq.r.advance + eq.r.lead, eq.h]]]), JSON.stringify(eq.lines));
    const dia = firstTwo('angleDiamond', { side: 2, angle: 45 });
    assert.ok(near(dia.lines, [[[0, dia.h], [dia.r.lead, 0]], [[dia.r.advance, dia.h], [dia.r.advance + dia.r.lead, 0]]]), JSON.stringify(dia.lines));
  });
  test('strip picture: a parallelogram cut the other hand leans the other way', () => {
    const par = fx.shape('parallelogram', { w: 4, h: 2, slant: 2 });
    const lines = (flipX) => { const [row] = rowsOf(fx.state({ shapes: [par], fabrics: [fx.fabric('Navy', 'f1')], pieces: fx.many(3, () => fx.piece(par, { fabricId: 'f1', flipX })) }));
      return { r: row.recipe, h: row.stripHeight, first: segments(all(picture(row), 'cg-cut')[0])[0] }; };
    const plain = lines(1), other = lines(-1);
    assert.ok(near(plain.first, [[0, plain.h], [plain.r.lead, 0]]), JSON.stringify(plain.first));
    assert.ok(near(other.first, [[0, 0], [other.r.lead, other.h]]), JSON.stringify(other.first));
  });
  test('strip picture: a flipped rhombus leans the way its words say', () => {
    const rhombus = fx.shape('parallelogram', { w: 2.8284, h: 2, slant: 2 });
    const st = fx.state({ shapes: [rhombus], fabrics: [fx.fabric('Navy', 'f1')], pieces: fx.many(3, () => fx.piece(rhombus, { fabricId: 'f1', flipX: -1 })) });
    const g = CP.build(st), [row] = g.fabrics[0].rows;
    assert.deepEqual([row.firstFlipped, row.recipe.chiral], [true, false]);
    assert.ok(CP.rowText(row, g.settings).detail.includes('leaning left ( \\ )'));
    assert.ok(near(segments(all(picture(row), 'cg-cut')[0])[0], [[0, 0], [row.recipe.lead, row.stripHeight]]), 'leans \\ as the words say');
  });
  test('strip picture: a diamond, its own mirror image, leans one way whichever hand its first piece is', () => {
    const dia = fx.shape('angleDiamond', { side: 2, angle: 45 });
    const [row] = rowsOf(fx.state({ shapes: [dia], fabrics: [fx.fabric('Navy', 'f1')], pieces: fx.many(3, () => fx.piece(dia, { fabricId: 'f1', flipX: -1 })) }));
    assert.deepEqual([row.firstFlipped, row.recipe.chiral], [true, false]);
    assert.ok(near(segments(all(picture(row), 'cg-cut')[0])[0], [[0, row.stripHeight], [row.recipe.lead, 0]]));
  });
  test('strip picture: a template, a join, a binding row, a row too big and a taker with no strips have none', () => {
    const kite = rowsOf(shareState([['kite', { w: 3, h: 5, cross: 1.5 }, 2]]))[0];
    const joined = rowsOf(shareState([['rectangle', { w: 50, h: 2 }, 2]]))[0];
    const binding = CP.build(navyQuilt({ bindingFabricId: 'f1' })).fabrics[0].rows.find((r) => r.binding);
    const big = rowsOf(shareState([['hst', { size: 45 }, 2]]))[0];
    const taker = rowsOf(shareState(SHARE.A))[1];
    assert.deepEqual([kite.recipe.kind, !!joined.join, !!binding, big.tooBig, taker.strips], ['template', true, true, true, 0]);
    assert.deepEqual([kite, joined, binding, big, taker].map((row) => CP.stripSvg(row, 40)), ['', '', '', '', '']);
  });
  test('strip picture: every picture shares one scale', () => {
    const sq = fx.shape('square', { size: 3 });
    const st = fx.state({ shapes: [sq], fabrics: [fx.fabric('Navy', 'f1'), { ...fx.fabric('Cream', 'f2'), boughtAs: 'fatQuarter' }],
      pieces: [...fx.many(4, () => fx.piece(sq, { fabricId: 'f1' })), ...fx.many(4, () => fx.piece(sq, { fabricId: 'f2' }))], quilt: { fabricWidth: 40 } });
    const styles = [...domOf(CP.guideHtml(CP.build(st), st, () => '', {})).querySelectorAll('svg.cg-strip')].map((s) => s.getAttribute('style'));
    assert.deepEqual(styles, ['--inches: 40; --share: 1', '--inches: 20; --share: 0.5']);
  });
  test('strip picture: no pattern, clip path or id in any picture', () => {
    const rows = Object.keys(Q.sampleQuiltFiles.files).flatMap((slug) => rowsOf(sampleState(slug)))
      .concat(rowsOf(sharedCharmQuilt()), rowsOf(shareState(SHARE.F)), rowsOf(shareState([['equilateral', { size: 4 }, 4]])));
    const pictures = rows.map((row) => CP.stripSvg(row, 40)).filter(Boolean);
    assert.ok(pictures.length > 20, String(pictures.length));
    for (const html of pictures) assert.ok(!/<pattern|<clipPath|clip-path|\sid=|url\(|<defs|<use/i.test(html), html);
  });
  test('strip picture: the li holds the picture after the detail, on screen and on paper', () => {
    const st = sampleState('churn-dash'), g = CP.build(st), pictured = g.fabrics.flatMap((f) => f.rows).filter((r) => CP.stripSvg(r, 40)).length;
    assert.ok(pictured > 0);
    for (const print of [false, true]) {
      const html = CP.guideHtml(g, st, () => '', { print }), lis = items(html), withPicture = lis.filter((li) => li.querySelector('svg.cg-strip'));
      assert.equal(withPicture.length, pictured, print ? 'paper' : 'screen');
      for (const li of withPicture) assert.deepEqual([...li.children].map((c) => c.getAttribute('class')), ['cg-tick', 'cg-main', 'cg-detail', 'cg-strip-figure']);
      if (print) assert.ok(domOf(html).querySelector('.cg-keep li svg.cg-strip'), 'the first row, kept with its heading');
    }
  });

  // A taking row stays with its giver on paper (C3 fix)
  // classesOf(state, print) the class of each listed row's li, in the guide's order: 'cg-takes' on a row that takes, which
  // the paper's rules keep with the row above, and '' on every other.
  const classesOf = (st, print = false) => items(CP.guideHtml(CP.build(st), st, () => '', { print })).map((li) => li.className);
  test('guide: a row that takes carries cg-takes on its li, on screen and on paper, and no other row does', () => {
    assert.deepEqual(classesOf(shareState(SHARE.F)), ['', 'cg-takes'], 'a giver, then its taker');
    assert.deepEqual(classesOf(shareState(SHARE.F), true), ['', 'cg-takes'], 'on paper');
    assert.equal(classesOf(shareState(SHARE.E))[1], 'cg-takes', 'a row that takes and gives');
    assert.deepEqual(classesOf(shareState(SHARE.B)), ['', ''], 'rows that share nothing');
  });
  // The three triangle samples at the default (D1.1)
  // Cut first, as phase C left them: every row's words and tick key, and each fabric's NEEDED, per fabric in the guide's order.
  // A guard: what sewing first may change is pinned here before any of it exists. sampleGuide(slug) gives each fabric's
  // NEEDED and rows, keyed by the fabric's id as the sample file has it.
  const SAMPLE_GUIDES = {
    'churn-dash': {
      'fabric-cream': { needed: '2 yd', rows: [
        ['2 rectangles, cut 44½″ × 2½″ (finish 44″ × 2″), joined',
         '3 strips 2½″ × width of fabric; for each piece, sew 1 full strip and 1 piece 5″ end to end with a straight seam, 44½″ long when joined',
         'fabric-cream|rect|rectangle|||44.5x2.5|44x2|plain|0.25'],
        ['4 rectangles, cut 40½″ × 2½″ (finish 40″ × 2″), joined',
         '8 strips 2½″ × width of fabric; for each piece, cut 2 pieces 20½″ and sew them end to end with a straight seam, 40½″ long when joined',
         'fabric-cream|rect|rectangle|||40.5x2.5|40x2|plain|0.25'],
        ['6 rectangles, cut 12½″ × 2½″ (finish 12″ × 2″)',
         '2 strips 2½″ × width of fabric. 2 strips × 3 = 6 rectangles',
         'fabric-cream|rect|rectangle|||12.5x2.5|12x2|plain|0.25'],
        ['36 triangles from 18 squares 4⅞″ (finish 4″ on the short sides)',
         '3 strips 4⅞″ × width of fabric. 2 strips × 8 + last strip × 2 = 18 squares; cut each square once on the diagonal; if making a square, press and square up to 4½″. Reserve the last strip end for A5.',
         'fabric-cream|square-cut|triangle||once|4.875x4.875|4|plain|0.25'],
        ['9 squares, cut 4½″ (finish 4″)',
         'Use the A4 strip 3 end (30¼″ × 4⅞″). Trim the 4⅞″ side to 4½″, then cut 6 squares. For the other 3, use 1 strip 4½″ × width of fabric. Reserve this end for A6.',
         'fabric-cream|rect|square|||4.5x4.5|4|plain|0.25'],
        ['36 rectangles, cut 4½″ × 2½″ (finish 4″ × 2″)',
         'Use the A5 end (26½″ × 4½″). Cut 10 rectangles. For the other 26, use 4 strips 2½″ × width of fabric. 3 strips × 8 + last strip × 2 = 26 rectangles',
         'fabric-cream|rect|rectangle|||4.5x2.5|4x2|plain|0.25'],
      ] },
      'fabric-navy': { needed: '¾ yd', rows: [
        ['36 triangles from 18 squares 4⅞″ (finish 4″ on the short sides)',
         '3 strips 4⅞″ × width of fabric. 2 strips × 8 + last strip × 2 = 18 squares; cut each square once on the diagonal; if making a square, press and square up to 4½″. Reserve the last strip end for B2.',
         'fabric-navy|square-cut|triangle||once|4.875x4.875|4|plain|0.25'],
        ['36 rectangles, cut 4½″ × 2½″ (finish 4″ × 2″)',
         'Use the B1 strip 3 end (30¼″ × 4⅞″). Trim the 4⅞″ side to 4½″, then cut 12 rectangles. For the other 24, use 3 strips 2½″ × width of fabric. 3 strips × 8 = 24 rectangles',
         'fabric-navy|rect|rectangle|||4.5x2.5|4x2|plain|0.25'],
      ] },
    },
    'sawtooth-star': {
      'fabric-cream': { needed: '1⅞ yd', rows: [
        ['2 rectangles, cut 44½″ × 2½″ (finish 44″ × 2″), joined',
         '3 strips 2½″ × width of fabric; for each piece, sew 1 full strip and 1 piece 5″ end to end with a straight seam, 44½″ long when joined',
         'fabric-cream|rect|rectangle|||44.5x2.5|44x2|plain|0.25'],
        ['4 rectangles, cut 40½″ × 2½″ (finish 40″ × 2″), joined',
         '8 strips 2½″ × width of fabric; for each piece, cut 2 pieces 20½″ and sew them end to end with a straight seam, 40½″ long when joined',
         'fabric-cream|rect|rectangle|||40.5x2.5|40x2|plain|0.25'],
        ['6 rectangles, cut 12½″ × 2½″ (finish 12″ × 2″)',
         '2 strips 2½″ × width of fabric. 2 strips × 3 = 6 rectangles',
         'fabric-cream|rect|rectangle|||12.5x2.5|12x2|plain|0.25'],
        ['36 triangles from 9 squares 7¼″ (finish 6″ on the long side)',
         '2 strips 7¼″ × width of fabric. 1 strip × 5 + last strip × 4 = 9 squares; cut each square twice on the diagonal. Reserve both ends for A5.',
         'fabric-cream|square-cut|triangle||twice|7.25x7.25|6|plain|0.25'],
        ['36 squares, cut 3½″ (finish 3″)',
         'Use the A4 strip ends. Cut 8 squares in all, 2 from strip 1 (3¾″ wide) and 6 from strip 2 (11″ wide). For the other 28, use 3 strips 3½″ × width of fabric. 2 strips × 11 + last strip × 6 = 28 squares',
         'fabric-cream|rect|square|||3.5x3.5|3|plain|0.25'],
      ] },
      'fabric-navy': { needed: '⅞ yd', rows: [
        ['9 squares, cut 6½″ (finish 6″)',
         '2 strips 6½″ × width of fabric. 1 strip × 6 + last strip × 3 = 9 squares',
         'fabric-navy|rect|square|||6.5x6.5|6|plain|0.25'],
        ['72 triangles from 36 squares 3⅞″ (finish 3″ on the short sides)',
         '4 strips 3⅞″ × width of fabric. 3 strips × 10 + last strip × 6 = 36 squares; cut each square once on the diagonal; if making a square, press and square up to 3½″',
         'fabric-navy|square-cut|triangle||once|3.875x3.875|3|plain|0.25'],
      ] },
    },
    'ohio-star': {
      'fabric-cream': { needed: '2⅛ yd', rows: [
        ['2 rectangles, cut 44½″ × 2½″ (finish 44″ × 2″), joined',
         '3 strips 2½″ × width of fabric; for each piece, sew 1 full strip and 1 piece 5″ end to end with a straight seam, 44½″ long when joined',
         'fabric-cream|rect|rectangle|||44.5x2.5|44x2|plain|0.25'],
        ['4 rectangles, cut 40½″ × 2½″ (finish 40″ × 2″), joined',
         '8 strips 2½″ × width of fabric; for each piece, cut 2 pieces 20½″ and sew them end to end with a straight seam, 40½″ long when joined',
         'fabric-cream|rect|rectangle|||40.5x2.5|40x2|plain|0.25'],
        ['6 rectangles, cut 12½″ × 2½″ (finish 12″ × 2″)',
         '2 strips 2½″ × width of fabric. 2 strips × 3 = 6 rectangles',
         'fabric-cream|rect|rectangle|||12.5x2.5|12x2|plain|0.25'],
        ['72 triangles from 18 squares 5¼″ (finish 4″ on the long side)',
         '3 strips 5¼″ × width of fabric. 2 strips × 7 + last strip × 4 = 18 squares; cut each square twice on the diagonal. Reserve the last strip end for A5.',
         'fabric-cream|square-cut|triangle||twice|5.25x5.25|4|plain|0.25'],
        ['36 squares, cut 4½″ (finish 4″)',
         'Use the A4 strip 3 end (19″ × 5¼″). Trim the 5¼″ side to 4½″, then cut 4 squares. For the other 32, use 4 strips 4½″ × width of fabric. 4 strips × 8 = 32 squares',
         'fabric-cream|rect|square|||4.5x4.5|4|plain|0.25'],
      ] },
      'fabric-navy': { needed: '⅝ yd', rows: [
        ['72 triangles from 18 squares 5¼″ (finish 4″ on the long side)',
         '3 strips 5¼″ × width of fabric. 2 strips × 7 + last strip × 4 = 18 squares; cut each square twice on the diagonal. Reserve the last strip end for B2.',
         'fabric-navy|square-cut|triangle||twice|5.25x5.25|4|plain|0.25'],
        ['9 squares, cut 4½″ (finish 4″)',
         'Use the B1 strip 3 end (19″ × 5¼″). Trim the 5¼″ side to 4½″, then cut 4 squares. For the other 5, use 1 strip 4½″ × 22½″',
         'fabric-navy|rect|square|||4.5x4.5|4|plain|0.25'],
      ] },
    },
  };
  const sampleGuide = (slug) => {
    const st = fx.sampleFile(slug), g = CP.build(st), needed = CP.neededTextByFabric(st);
    return Object.fromEntries(g.fabrics.map((f) => [f.fabricId, { needed: needed.get(f.fabricId),
      rows: f.rows.map((row) => { const t = CP.rowText(row, g.settings); return [t.main, t.detail, row.key]; }) }]));
  };
  test.each('guide: default rows, keys and amounts', [
    { label: 'Churn Dash', slug: 'churn-dash' },
    { label: 'Sawtooth Star', slug: 'sawtooth-star' },
    { label: 'Ohio Star', slug: 'ohio-star' },
  ], ({ slug }) => assert.deepEqual(sampleGuide(slug), SAMPLE_GUIDES[slug]));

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

  // Sew first, triangle squares two at a time (D1.3)
  // sewnFirst(state, sewing) the state with that sewing choice (Sew first unless given); churnSewn(quilt) Churn Dash from its
  // file, sewn first, with quilt's fields; wordsOf(state, fabricId) [main, detail] of each of that fabric's rows; pairState(pairs,
  // extra) a row of triangle squares 4″, each two half-square triangles in the fabrics of one [a, b] of pairs, Cream, Navy and
  // Teal (ids cream, navy, teal), with extra pieces of the triangle; sewSection(html) the Sew first section as text: its heading,
  // its lines and each block's heading, steps and closing line, or null when the page has none.
  const sewnFirst = (st, sewing = { triangles: 'sew' }) => ({ ...st, quilt: { ...st.quilt, sewing } });
  const churnSewn = (quilt = {}) => { const st = fx.sampleFile('churn-dash'); return sewnFirst({ ...st, quilt: { ...st.quilt, ...quilt } }); };
  const wordsOf = (st, fabricId) => { const g = CP.build(st);
    return g.fabrics.find((f) => f.fabricId === fabricId).rows.map((r) => { const t = CP.rowText(r, g.settings); return [t.main, t.detail]; }); };
  const hst4 = fx.shape('hst', { size: 4 });
  const pairState = (pairs, extra = []) => {
    const { shapes, pieces } = fx.triangleRow(pairs, hst4);
    return sewnFirst(fx.state({ shapes, pieces: pieces.concat(extra), fabrics: fx.sewingFabrics() }));
  };
  const sewSection = (html) => { const section = domOf(html).querySelector('.cg-sew');
    if (!section) return null;
    return { heading: textOf(section.querySelector('h2')), lines: [...section.querySelectorAll(':scope > p')].map(textOf),
      groups: [...section.querySelectorAll('.cg-sew-group')].map((g) => ({ heading: textOf(g.querySelector('h3')),
        steps: [...g.querySelectorAll('li')].map(textOf), closing: textOf(g.querySelector('p')) })) }; };
  const SAME_AMOUNTS = 'The fabric amounts are the same as cutting the triangles first.';
  const NOTHING_SEWN = 'Nothing in this quilt is sewn first.';
  const CHURN_STEPS = {
    heading: '36 triangle squares from A Cream and B Navy, two at a time (finish 4″)',
    steps: ['Put each A Cream 4⅞″ square on a B Navy 4⅞″ square, right sides together.',
      'Draw a line from corner to corner on the back of the lighter square.',
      'Sew ¼″ from the line on both sides.',
      'Cut on the line and press open: 2 triangle squares. Square up each unit to 4½″, with the ruler\'s 45° line on the seam.'],
    closing: '18 pairs make 36 triangle squares.',
  };
  const CN = ['cream', 'navy'], CT = ['cream', 'teal'];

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
  // timedPairs() 57,600 triangles in 28,800 pairs, 240 to a row, new pieces each call, sewn first.
  const timedPairs = () => sewnFirst(fx.hstPairs(28800, 240));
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
  const mainsOf = (st, fabricId) => wordsOf(st, fabricId).map(([main]) => main);
  const times = (n, pair) => fx.many(n, () => pair);
  const CROSS_DETAIL = /sewn first, not cut on the diagonal: see Sew first/;
  const OHIO_STEPS = {
    heading: '36 hourglass squares from A Cream and B Navy, two at a time (finish 4″)',
    steps: ['Put each A Cream 5¼″ square on a B Navy 5¼″ square, right sides together.',
      'Draw a line from corner to corner on the back of the lighter square, sew ¼″ from the line on both sides, cut on the line and press open: 2 triangle squares.',
      'Put two of them right sides together, A Cream on B Navy, the seams nested.',
      'Draw a line from corner to corner across the seam, sew ¼″ from it on both sides, cut on the line and press open: 2 hourglass squares. Square up each unit to 4½″, the seams crossing at the centre, 2¼″ from each side.'],
    closing: '18 pairs make 36 hourglass squares.',
  };
  const SAWTOOTH_STEPS = {
    heading: '36 flying geese, A Cream with side triangles of B Navy, four at a time (finish 6″ × 3″)',
    steps: ['Put two B Navy 3⅞″ squares on an A Cream 7¼″ square, right sides together, in opposite corners; they overlap in the middle.',
      'Draw a line from corner to corner across both small squares, sew ¼″ from the line on both sides, and cut on the line.',
      'Press the small triangles open. Put a B Navy 3⅞″ square on the corner of each large triangle, right sides together.',
      'Draw a line on it from the corner of the large triangle to the point between the two small triangles, sew ¼″ from the line on both sides, cut on the line and press open: 4 flying geese. Square up each unit to 6½″ × 3½″, keeping the point ¼″ below the top edge, at the middle (3¼″ from each side).'],
    closing: '9 large squares make 36 flying geese.',
  };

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
  const sewnRowWords = (st, fabricId) => { const g = CP.build(st);
    return g.fabrics.find((f) => f.fabricId === fabricId).rows.filter((r) => r.sewn).map((r) => CP.rowText(r, g.settings).main); };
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

  const EIGHT_CHURN_STEPS = {
    heading: '36 triangle squares from A Cream and B Navy, eight at a time (finish 4″)',
    steps: ['Put each A Cream 9¾″ square on a B Navy 9¾″ square, right sides together.',
      'Draw both lines from corner to corner on the back of the lighter square.',
      'Sew ¼″ from both lines on both sides.',
      'Cut the square in half across and down, then on both lines, and press open: 8 triangle squares. Square up each unit to 4½″, with the ruler\'s 45° line on the seam.'],
    closing: '5 pairs make 40 triangle squares; 4 are spare.',
  };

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

  // Stitch and flip (D1.5)
  // FLIP sew first with flying geese stitch and flip; sawtoothFlip(quilt) Sawtooth Star from its file so, with quilt's fields.
  // cornersState(bases, fabrics, quilt) those bases sewn first, the library Midnight, Blue, Teal and Monochrome (ids
  // midnight, blue, teal, mono) unless given. Each of SNOWBALL, ONE_CORNER, THREE_CORNERS and RECTANGLE is [points, corners]:
  // a 10″ square with four 2½″ corners, with one, with three, and a 10″ × 6″ rectangle with its top two; baseAt(it, left,
  // [base, corner]) lays it by fx.cornered. MM the fabrics [Midnight, Monochrome].
  const FLIP = { triangles: 'sew', flyingGeese: 'stitchAndFlip' };
  const sawtoothFlip = (quilt = {}) => { const st = fx.sampleFile('sawtooth-star'); return sewnFirst({ ...st, quilt: { ...st.quilt, ...quilt } }, FLIP); };
  const cornerFabrics = () => [['Midnight', 'midnight'], ['Blue', 'blue'], ['Teal', 'teal'], ['Monochrome', 'mono']].map(([name, id]) => fx.fabric(name, id));
  const cornersState = (bases, fabrics = cornerFabrics(), quilt = {}) => sewnFirst(fx.state({ shapes: bases.flatMap((b) => b.shapes), fabrics,
    pieces: bases.flatMap((b) => b.pieces), quilt: { width: 60, height: 12, ...quilt } }));
  const SNOWBALL = fx.SNOWBALL;
  const ONE_CORNER = [[[0, 0], [10, 0], [10, 7.5], [7.5, 10], [0, 10]], [[7.5, 7.5, 180]]];
  const THREE_CORNERS = [[[2.5, 0], [7.5, 0], [10, 2.5], [10, 10], [2.5, 10], [0, 7.5], [0, 2.5]], [[0, 0, 0], [7.5, 0, 90], [0, 7.5, 270]]];
  const RECTANGLE = [[[2.5, 0], [7.5, 0], [10, 2.5], [10, 6], [0, 6], [0, 2.5]], [[0, 0, 0], [7.5, 0, 90]]];
  const baseAt = ([points, corners], left, fabrics) => fx.cornered(points, left, corners, fabrics);
  const MM = ['midnight', 'mono'];
  const SAWTOOTH_FLIP_STEPS = {
    heading: '36 flying geese, A Cream with side triangles of B Navy, stitch and flip (finish 6″ × 3″)',
    steps: ['Draw a line from corner to corner on the back of each B Navy 3½″ square.',
      'Put one on the left end of an A Cream 6½″ × 3½″ rectangle, right sides together, the line running from the bottom left corner up to the top edge. Sew on the line.',
      'Trim away the corner, leaving ¼″ past the seam, and press the triangle open.',
      'Do the same with a second square on the right end, its line running from the bottom right corner up to the top edge, so the two lines cross ¼″ below the top edge, at the middle: 1 flying goose, 6½″ × 3½″ with its seam allowance.'],
    closing: '36 rectangles make 36 flying geese.',
  };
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

  // Hourglass squares of three fabrics (D1.5b)
  // ohioThree(makes, ...names) fx.ohioHourglasses sewn first; TEAL_FOR_NAVY, GOLD_FOR_NAVY an hourglass made with Teal or
  // Gold for one of its Navy triangles; OHIO_THREE Ohio Star with all 36 hourglasses so made (Cream A, Navy B, Teal C);
  // threeGroupOf(state) its Sew first block of three-fabric hourglasses; THREE_STEPS that block's steps at ¼″.
  const ohioThree = (makes, ...names) => sewnFirst(fx.ohioHourglasses(makes, ...names));
  const TEAL_FOR_NAVY = fx.oneNavyIn('fabric-teal'), GOLD_FOR_NAVY = fx.oneNavyIn('fabric-gold');
  const OHIO_THREE = () => ohioThree([[36, TEAL_FOR_NAVY]], 'Teal');
  const threeGroupOf = (st) => sewSection(pageOf(st)).groups.find((g) => g.heading.includes(', B Navy and C Teal,'));
  const THREE_STEPS = [
    'Put an A Cream 5¼″ square on each B Navy 5¼″ square and on each C Teal 5¼″ square, right sides together.',
    'Draw a line from corner to corner on the back of the lighter square, sew ¼″ from the line on both sides, cut on the line, open each triangle square and press its seam towards B Navy or C Teal, never A Cream: 2 triangle squares from each pair.',
    'Put a triangle square of A Cream and C Teal on one of A Cream and B Navy, right sides together, its A Cream on the B Navy, the seams nested.',
    'Draw a line from corner to corner across the seam, sew ¼″ from it on both sides, cut on the line and press open: 2 hourglass squares. Square up each unit to 4½″, the seams crossing at the centre, 2¼″ from each side.'];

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

  // ---- templates
  // templateQuilt(shapes, pieces, quilt) a Test quilt with Cream (f1) and Navy (f2); hexQuilt(quilt, side) "the hexagon quilt":
  // Cream as A (2 hexagons, side 2 unless given) and Navy as B (1 hexagon). templatesOf(st) and templatesHtmlOf(st) read the
  // templates through the guide, as the Print templates button will. pagesNear(actual, expected) compares templatePages'
  // answer with [[key, x, y]] per page, ±1e-4.
  const templateQuilt = (shapes, pieces, quilt = {}) => fx.state({ shapes, pieces, quilt, fabrics: [fx.fabric('Cream', 'f1'), fx.fabric('Navy', 'f2')] });
  const hexQuilt = (quilt = {}, side = 2) => { const hex = fx.shape('hexagon', { side });
    return templateQuilt([hex], [fx.piece(hex, { fabricId: 'f1' }), fx.piece(hex, { fabricId: 'f1' }), fx.piece(hex, { fabricId: 'f2' })], quilt); };
  const templatesOf = (st) => CP.templates(CP.build(st), st);
  const templatesHtmlOf = (st) => CP.templatesHtml(CP.build(st), st);
  const pagesNear = (actual, expected) => {
    assert.equal(actual.length, expected.length, JSON.stringify(actual));
    actual.forEach((page, i) => {
      assert.deepEqual(page.map((spot) => spot.key), expected[i].map(([key]) => key), 'page ' + (i + 1));
      assert.pointsNear(page.map((spot) => [spot.x, spot.y]), expected[i].map(([, x, y]) => [x, y]), 1e-4, 'page ' + (i + 1));
    });
  };
  test('templates: one per outline, counted by fabric letter', () => {
    const list = templatesOf(hexQuilt());
    assert.equal(list.length, 1);
    const [hex] = list;
    assert.deepEqual([hex.name, hex.size, hex.plain, hex.turned, hex.why, hex.captionLines],
      ['Hexagon', 'side 2″', [{ letter: 'A', count: 2 }, { letter: 'B', count: 1 }], [], '', 2]);
  });
  test('templates: a piece at another scale is another template', () => { const hex = fx.shape('hexagon', { side: 2 });
    const list = templatesOf(templateQuilt([hex], [fx.piece(hex, { fabricId: 'f1' }), fx.piece(hex, { fabricId: 'f1', scale: 1.5 })]));
    assert.deepEqual(list.map((t) => t.size).sort(), ['side 2″', 'side 3″']);
  });
  test('templates: the drawing is the cutting line round the sewing line, from 0, 0', () => {
    const [hex] = templatesOf(hexQuilt());
    assert.pointsNear([hex.w, hex.h], [4.5774, 3.9641], 1e-4);
    assert.pointsNear(hex.cuttingLine[0], [4.5774, 1.9821], 1e-4);
    assert.pointsNear(hex.outline[0], [4.2887, 1.9821], 1e-4);
    assert.equal(hex.flats, 0);
    const [wider] = templatesOf(hexQuilt({ seamAllowance: 0.375 }));
    assert.pointsNear([wider.w, wider.h], [4.8660, 4.2141], 1e-4);
  });
  test('templates: drawn in the hand of the first piece', () => { const qd = fx.shape('quarterDiamond', { side: 2 });
    const [t] = templatesOf(templateQuilt([qd], [fx.piece(qd, { fabricId: 'f1', flipX: -1 })]));
    assert.pointsNear(t.cuttingLine[0], [2.9151, 0], 1e-4);
    assert.pointsNear(t.outline[0], [2.6651, 0.25], 1e-4);
  });
  test('templates: a template too big for one page is marked and left off the pages', () => {
    const fits = fx.shape('hexagon', { side: 3.25 }), big = fx.shape('hexagon', { side: 3.375 });
    const list = templatesOf(templateQuilt([fits, big], [fx.piece(fits, { fabricId: 'f1' }), fx.piece(big, { fabricId: 'f1' })]));
    const bySize = new Map(list.map((t) => [t.size, t]));
    assert.equal(bySize.get('side 3⅜″').why, 'tooBig');
    assert.equal(bySize.get('side 3¼″').why, '');
    pagesNear(CP.templatePages(list), [[[bySize.get('side 3¼″').key, 0, 0]]]);
  });
  test('templates: an outline whose seam allowance overlaps itself is marked', () => {
    const ring = fx.custom(fx.ring(1.85, 2.15), 'Ring');
    const [t] = templatesOf(templateQuilt([ring], [fx.piece(ring, { fabricId: 'f1' })]));
    assert.equal(t.why, 'overlaps');
    assert.equal(t.cuttingLine, null);
    assert.deepEqual(CP.templatePages([t]), []);
  });
  test('templates: pages fill first by height, 0.2″ apart, and a new page when nothing fits', () => {
    const box = (key, w, h) => ({ key, w, h, captionLines: 2 });
    pagesNear(CP.templatePages([box('a', 3, 4), box('b', 3, 4), box('c', 3, 4)]), [[['a', 0, 0], ['b', 3.2, 0]], [['c', 0, 0]]]);
    pagesNear(CP.templatePages([box('tall', 2.5, 8.1), box('small', 1, 1)]), [[['tall', 0, 0], ['small', 3.2, 0]]]);
    // The starting library's five template shapes at scale 1, as Part 1 of the design packs them.
    const shapes = [fx.shape('hexagon', { side: 2 }), fx.shape('octagon', { side: 1.25 }), fx.shape('quarterCircle', { r: 3 }),
      fx.shape('drunkardsPath', { size: 3, r: 2 }), fx.shape('quarterDiamond', { side: 2 })];
    const list = templatesOf(templateQuilt(shapes, shapes.map((s) => fx.piece(s, { fabricId: 'f1' }))));
    const keyOf = new Map(list.map((t) => [t.name, t.key]));
    pagesNear(CP.templatePages(list), [
      [[keyOf.get('Hexagon'), 0, 0], [keyOf.get('Octagon'), 0, 4.5641], [keyOf.get('Quarter circle'), 3.7178, 4.5641]],
      [[keyOf.get("Drunkard's path (L piece)"), 0, 0], [keyOf.get('Quarter diamond'), 3.7, 0]]]);
  });
  test('templates: the page carries the 1″ square, the words and each template in inches', () => {
    const html = templatesHtmlOf(hexQuilt());
    for (const part of ['<svg class="tpl-square" width="1in" height="1in" viewBox="0 0 1 1">', '<b>Test quilt</b>: templates, page 1 of 1',
      '<span>Print with Scale and Margins at Default, not Fit to printable area.</span>',
      '<span>Measure the square before you cut: it must be 1″ on each side.</span>',
      '<span>Solid line: cut. Dashed line: sew. The ¼″ seam allowance is included.</span>',
      '<span>For English paper piecing, cut the papers on the dashed line.</span>',
      'width="4.5774in" height="3.9641in"', 'left:0in;top:0in;width:4.5774in', '<span>Hexagon (side 2″)</span>', '<span>Cut 2 in A and 1 in B</span>']) {
      assert.ok(html.includes(part), part);
    }
    assert.equal(count(html, '<section class="tpl-page">'), 1);
  });
  test('templates: the head follows the seam allowance setting', () => {
    assert.ok(templatesHtmlOf(hexQuilt({ seamAllowance: 0.375 })).includes('The ⅜″ seam allowance is included.'));
  });
  test('templates: two pages for hexagons of side 3 and 2.5', () => {
    const big = fx.shape('hexagon', { side: 3 }), small = fx.shape('hexagon', { side: 2.5 });
    const html = templatesHtmlOf(templateQuilt([big, small], [fx.piece(big, { fabricId: 'f1' }), fx.piece(small, { fabricId: 'f1' })]));
    assert.equal(count(html, '<section class="tpl-page">'), 2);
    assert.ok(html.includes('page 1 of 2')); assert.ok(html.includes('page 2 of 2'));
  });
  test('templates: pieces with no fabric are counted as such', () => { const hex = fx.shape('hexagon', { side: 2 });
    assert.ok(templatesHtmlOf(templateQuilt([hex], [fx.piece(hex), fx.piece(hex)])).includes('<span>Cut 2 with no fabric yet</span>'));
  });
  test('templates: the counts follow Make copies', () => {
    const st = hexQuilt({ copies: 2 });
    assert.deepEqual(templatesOf(st)[0].plain, [{ letter: 'A', count: 4 }, { letter: 'B', count: 2 }]);
    assert.ok(templatesHtmlOf(st).includes('<span>Cut 4 in A and 2 in B</span>'));
  });
  test('templates: a shape name is escaped', () => { const named = fx.custom(Q.geo.buildShape('hexagon', { side: 2 }), '<b>');
    const html = templatesHtmlOf(templateQuilt([named], [fx.piece(named, { fabricId: 'f1' })]));
    assert.ok(html.includes('<span>&lt;b&gt; ('), html); assert.equal(html.includes('<span><b> ('), false);
  });
  // Guard: a ruler cuts every piece, so nothing prints.
  test('templates: none for a quilt cut only with a ruler', () => { const sq = fx.shape('square', { size: 3 });
    const st = templateQuilt([sq], fx.many(4, () => fx.piece(sq, { fabricId: 'f1' })));
    assert.deepEqual(templatesOf(st), []); assert.equal(templatesHtmlOf(st), '');
  });

  // ---- templates: turned over, the grain arrow and points cut flat
  // grainOf(shapes, poses) the one template's grain for pieces in Cream, one a pose [shape, rotation, flipX]; the first is the
  // drawn piece. angleOf the same with the angle to 3 places, or the grain itself when there is no arrow. turned(points, deg)
  // the corners turned deg about (0, 0) and moved 5″ right and down, as the design's probes build their custom shapes.
  // NO_ANGLES and NO_ROOM the caption's two reasons for no arrow.
  const grainOf = (shapes, poses) => {
    const list = templatesOf(templateQuilt(shapes, poses.map(([shape, rotation, flipX = 1]) => fx.piece(shape, { fabricId: 'f1', rotation, flipX }))));
    assert.equal(list.length, 1, 'one template');
    return list[0].grain;
  };
  const angleOf = (shapes, poses) => { const grain = grainOf(shapes, poses);
    return grain && typeof grain.angle === 'number' ? Math.round(grain.angle * 1000) / 1000 : grain; };
  const turned = (points, deg) => points.map((p) => Q.geo.rotateAround(p, [0, 0], deg)).map(([x, y]) => [x + 5, y + 5]);
  const NO_ANGLES = 'No grain arrow: the pieces lie at different angles';
  const NO_ROOM = 'No grain arrow: no room inside the sewing line';

  test('templates: a reversed row is cut with the template turned over', () => { const qd = fx.shape('quarterDiamond', { side: 2 });
    const st = templateQuilt([qd], [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([flipX, flipY]) => fx.piece(qd, { fabricId: 'f1', flipX, flipY })));
    const list = templatesOf(st);
    assert.equal(list.length, 1);
    assert.deepEqual([list[0].plain, list[0].turned, list[0].grain.angle], [[{ letter: 'A', count: 2 }], [{ letter: 'A', count: 2 }], 0]);
    assert.ok(templatesHtmlOf(st).includes('<span>Turned over: 2 in A</span>'));
  });
  // Guard: B's plain piece is first in the file, so the cut plan makes it the plain hand, while the guide lists A's reversed
  // row first. The template is drawn from the plain row, wherever the guide lists it.
  test('templates: a reversed first row is counted turned over, and the template is drawn from the plain row', () => {
    const qd = fx.shape('quarterDiamond', { side: 2 });
    const st = templateQuilt([qd], [fx.piece(qd, { fabricId: 'f2' }), fx.piece(qd, { fabricId: 'f1', flipX: -1 }), fx.piece(qd, { fabricId: 'f1', flipX: -1 })]);
    const guide = CP.build(st);
    assert.deepEqual(guide.fabrics.flatMap((f) => f.rows.map((r) => [f.letter, !!r.reversed, r.count])), [['A', true, 2], ['B', false, 1]]);
    const [t] = CP.templates(guide, st);
    assert.deepEqual([t.plain, t.turned, t.captionLines], [[{ letter: 'B', count: 1 }], [{ letter: 'A', count: 2 }], 3]);
    assert.pointsNear(t.cuttingLine[0], [0, 0], 1e-4, 'the plain hand');
  });
  test('templates: the grain arrow follows the quilt\'s up–down, either way', () => { const hex = fx.shape('hexagon', { side: 2 });
    assert.equal(angleOf([hex], [[hex, 0], [hex, 0]]), 0);
    assert.equal(angleOf([hex], [[hex, 30], [hex, 30]]), 30);
    assert.equal(angleOf([hex], [[hex, 0], [hex, 90]]), 0);
    assert.equal(angleOf([hex], [[hex, 30], [hex, 30, -1]]), 30);
    assert.equal(angleOf([hex], [[hex, 30, -1]]), 30);
  });
  test('templates: a turned-over template\'s arrow lies on the grain', () => { const qd = fx.shape('quarterDiamond', { side: 2 });
    assert.equal(angleOf([qd], [[qd, 30, -1]]), 30);
    assert.equal(angleOf([qd], [[qd, 30], [qd, 330, -1]]), 30);
    assert.equal(angleOf([qd], [[qd, 120], [qd, 240, -1]]), 30);
    assert.deepEqual(angleOf([qd], [[qd, 30], [qd, 30, -1]]), { none: 'angles' });
  });
  test('templates: no arrow when the pieces lie at different angles', () => { const qd = fx.shape('quarterDiamond', { side: 2 });
    const st = templateQuilt([qd], [fx.piece(qd, { fabricId: 'f1' }), fx.piece(qd, { fabricId: 'f1', rotation: 45 })]);
    assert.deepEqual(templatesOf(st)[0].grain, { none: 'angles' });
    const html = templatesHtmlOf(st);
    assert.ok(html.includes('<span>' + NO_ANGLES + '</span>'), html);
    assert.equal(html.includes('class="tpl-grain"'), false);
    assert.deepEqual(angleOf([qd], [[qd, 60], [qd, 60, -1]]), { none: 'angles' });
  });
  test('templates: angles agree round the 90° circle', () => { const hex = fx.shape('hexagon', { side: 2 });
    assert.equal(angleOf([hex], [[hex, 89.8], [hex, 0.1]]), 89.8);
  });
  test('templates: an achiral shape whose mirror line is oblique gets no arrow in both hands', () => {
    const kite30 = fx.custom(turned([[1.5, 0], [3, 1.5], [1.5, 5], [0, 1.5]], 30), 'Kite turned');
    assert.deepEqual(angleOf([kite30], [[kite30, 0], [kite30, 0, -1]]), { none: 'angles' });
    assert.equal(angleOf([kite30], [[kite30, 0]]), 0);
  });
  test('templates: the mirror-line test reads the shape at scale 1', () => { const pentagon = fx.shape('polygon', { sides: 5, side: 2 });
    const st = templateQuilt([pentagon], [fx.piece(pentagon, { fabricId: 'f1', scale: 10 }), fx.piece(pentagon, { fabricId: 'f1', scale: 10, flipX: -1 })]);
    const [entry] = templatesOf(st);
    assert.deepEqual([entry.why, entry.grain.angle], ['tooBig', 0]);
  });
  test('templates: pieces of two shapes under one template are read in the drawn shape\'s frame', () => {
    const qd = fx.shape('quarterDiamond', { side: 2 }), qd30 = fx.custom(turned(qd.points, 30), 'Quarter diamond turned');
    const qdMirror = fx.custom(qd.points.map(([x, y]) => [2 - x, y]), 'Quarter diamond mirrored');
    const hex = fx.shape('hexagon', { side: 2 }), hexagon6 = fx.shape('polygon', { sides: 6, side: 2 });
    assert.deepEqual(angleOf([qd, qd30], [[qd, 0], [qd30, 0]]), { none: 'angles' });
    assert.equal(angleOf([qd, qd30], [[qd, 0], [qd30, 330]]), 0);
    assert.deepEqual(angleOf([qd, qdMirror], [[qd, 30], [qdMirror, 30]]), { none: 'angles' });
    assert.equal(angleOf([qd, qdMirror], [[qd, 30], [qdMirror, 330]]), 30);
    assert.deepEqual(angleOf([hex, hexagon6], [[hex, 0], [hexagon6, 0]]), { none: 'angles' });
    assert.equal(angleOf([hex, hexagon6], [[hex, 0], [hexagon6, 330]]), 0);
  });
  test('templates: a long arrow that leaves the outline is halved', () => { const qd = fx.shape('quarterDiamond', { side: 2 });
    assert.near(grainOf([qd], [[qd, 45]]).length, 0.3, 1e-9);
    assert.near(grainOf([qd], [[qd, 0]]).length, 0.6, 1e-9);
  });
  test('templates: the arrow sits at the outline\'s centroid', () => {
    const shapes = [[fx.shape('hexagon', { side: 2 }), [2.2887, 1.9821], 2], [fx.shape('quarterDiamond', { side: 2 }), [0.8274, 0.5833], 0.6],
      [fx.shape('drunkardsPath', { size: 3, r: 2 }), [2.099, 2.099], 1.8]];
    for (const [shape, at, length] of shapes) {
      const grain = grainOf([shape], [[shape, 0]]);
      assert.pointsNear(grain.at, at, 1e-4, shape.name);
      assert.near(grain.length, length, 1e-9, shape.name);
    }
  });
  test('templates: no arrow when neither centre is inside the shape', () => {
    const ring = fx.custom(fx.ring(1.7, 2.3), 'Ring');
    const st = templateQuilt([ring], [fx.piece(ring, { fabricId: 'f1' })]);
    assert.deepEqual(templatesOf(st)[0].grain, { none: 'room' });
    assert.ok(templatesHtmlOf(st).includes('<span>' + NO_ROOM + '</span>'));
  });
  test('templates: a point cut flat is said', () => { const tall = fx.shape('isoTriangle', { w: 2, h: 6 });
    const st = templateQuilt([tall], [fx.piece(tall, { fabricId: 'f1' })]);
    assert.equal(templatesOf(st)[0].flats, 1);
    assert.ok(templatesHtmlOf(st).includes('<span>Point cut flat: the sewing lines meet ¼″ in from it</span>'));
  });
  test('templates: the head explains the arrow', () => {
    assert.ok(templatesHtmlOf(hexQuilt()).includes('<span>Arrow: the straight grain, along the selvedge or straight across it.</span>'));
  });
  test('templates: a hexagon with one angle draws one arrow and no grain line', () => {
    const html = templatesHtmlOf(hexQuilt());
    assert.equal(count(html, 'class="tpl-grain"'), 1);
    assert.equal(html.includes('No grain arrow'), false);
  });

  // ---- Print templates
  // twoHexagons() the quilt of "checks from the quilt, then from the rows": two squares in Navy, one of them stacked on the
  // other, and two hexagons of side 2 with no fabric. hexagons(...sides) one hexagon in Cream per side given; ringQuilt() one
  // Ring in Cream, a square with a slot whose ¼″ seam allowance overlaps itself. templateCheckOf(st) the template check's text.
  const twoHexagons = () => { const sq = fx.shape('square', { size: 3 }), hex = fx.shape('hexagon', { side: 2 });
    return fx.state({ shapes: [sq, hex], fabrics: [fx.fabric('Navy', 'A')], pieces: [fx.at(sq, 0, 0, { fabricId: 'A' }), { ...fx.at(sq, 0, 0, { fabricId: 'A' }), id: 'copy' }, fx.at(hex, 10, 10), fx.at(hex, 20, 20)] }); };
  const hexagons = (...sides) => { const shapes = sides.map((side) => fx.shape('hexagon', { side }));
    return templateQuilt(shapes, shapes.map((s) => fx.piece(s, { fabricId: 'f1' }))); };
  const ringQuilt = () => { const ring = fx.custom(fx.ring(1.85, 2.15), 'Ring');
    return templateQuilt([ring], [fx.piece(ring, { fabricId: 'f1' })]); };
  const templateCheckOf = (st) => CP.build(st).checks.find((c) => c.kind === 'template').text;
  const NOT_PRINTED_BIG = 'not printed: Hexagon (side 3⅜″), too big for one page: draw it yourself at full size';

  test('guide: the template check covers printable, oversized, overlapping, and multi-template cases', () => {
    const small = fx.shape('hexagon', { side: 3.375 }), large = fx.shape('hexagon', { side: 3.5 });
    const cases = [
      ['printable', twoHexagons(), '2 pieces need a template (Hexagon): print it at full size with Print templates'],
      ['mixed oversized', hexagons(2, 2, 3.375), '3 pieces need a template (Hexagon): print it at full size with Print templates; ' + NOT_PRINTED_BIG],
      ['nothing to print', hexagons(3.375), '1 piece needs a template (Hexagon); ' + NOT_PRINTED_BIG],
      ['overlapping seam', ringQuilt(), '1 piece needs a template (Ring); not printed: Ring (finished size 4″ × 4″), its seam allowance overlaps itself: draw it yourself at full size'],
      ['two fabrics order', templateQuilt([small, large], [fx.piece(small, { fabricId: 'f1' }), fx.piece(large, { fabricId: 'f2' })]),
        '2 pieces need a template (Hexagon); not printed: Hexagon (side 3⅜″), too big for one page; Hexagon (side 3½″), too big for one page: draw them yourself at full size'],
      ['one fabric size order', hexagons(3.375, 3.5),
        '2 pieces need a template (Hexagon); not printed: Hexagon (side 3½″), too big for one page; Hexagon (side 3⅜″), too big for one page: draw them yourself at full size'],
    ];
    for (const [label, st, expected] of cases) assert.equal(templateCheckOf(st), expected, label);
  });
  // Guard: a row that takes from another's strips moves up under it (takersAfterGivers), so the rows the guide lists are not
  // the rows it planned. Template rows never share strips, so their order stays; the check names them as the pages list them.
  test('guide: the template check names the templates in the order the pages list them', () => {
    const st = shareState([...SHARE.C, ['hexagon', { side: 3.5 }, 1], ['hexagon', { side: 3.375 }, 1]]), guide = CP.build(st);
    const listed = guide.fabrics[0].rows, planned = Q.yardage.planFabric(Q.cutPlan.rows(st, guide.settings).rows, guide.settings, 'yd');
    const recipeKeys = (rows) => rows.map((r) => r.recipe.key);
    assert.ok(recipeKeys(listed).join('\n') !== recipeKeys(planned).join('\n'), 'sharing moves a row');
    const notPrinted = CP.templates(guide, st).filter((t) => t.why).map((t) => t.name + ' (' + t.size + ')');
    assert.deepEqual(notPrinted, ['Hexagon (side 3½″)', 'Hexagon (side 3⅜″)']);
    assert.equal(templateCheckOf(st), '2 pieces need a template (Hexagon); not printed: ' + notPrinted.join(', too big for one page; ') +
      ', too big for one page: draw them yourself at full size');
  });

  // Opens the guide on st, as the quilter does, with its picture never arriving (Print templates needs none) and window.print
  // stubbed to count its calls: run({ page, area, button,
  // printed }) works the dialog, printed() giving the count. Afterwards afterprint clears the print area, the stub goes back
  // and the store holds its own quilt again.
  async function withPrintStubbed(st, run) {
    const print = window.print;
    let calls = 0;
    window.print = () => { calls += 1; };
    try {
      await inStore(st, () => openWithPicture(new Promise(() => {}), 'blob:none', ({ page }) => run({
        page, area: page.querySelector('#print-area'), button: page.querySelector('#cutting-templates'), printed: () => calls })));
    } finally {
      window.print = print;
      window.dispatchEvent(new Event('afterprint')); dialogPage.querySelector('#print-page-style').textContent = '';
    } }
  const printKinds = (area) => ['cutting-guide', 'templates'].filter((kind) => area.classList.contains(kind));

  test('guide: Print templates fills the print area and prints', () => withPrintStubbed(hexQuilt(), async ({ page, area, button, printed }) => {
    button.click(); await settled();
    assert.deepEqual(printKinds(area), ['templates']);
    assert.equal(area.querySelectorAll('.tpl-page').length, 1);
    assert.equal(page.querySelector('#print-page-style').textContent, '@page { size: portrait; margin: 12mm; }');
    assert.equal(printed(), 1);
  }));
  test('guide: Print templates with nothing to print prints nothing', () => withPrintStubbed(hexagons(3.375), async ({ area, printed }) => {
    await CG.printTemplates();
    assert.equal(printed(), 0); assert.equal(area.innerHTML, ''); assert.deepEqual(printKinds(area), []);
  }));
  test('guide: beforeprint leaves the templates in the print area', () => withPrintStubbed(hexQuilt(), async ({ area, button }) => {
    button.click(); await settled();
    window.dispatchEvent(new Event('beforeprint'));
    assert.deepEqual(printKinds(area), ['templates']); assert.equal(area.querySelectorAll('.tpl-page').length, 1);
  }));
  test('guide: afterprint clears the templates', () => withPrintStubbed(hexQuilt(), async ({ area, button }) => {
    button.click(); await settled();
    window.dispatchEvent(new Event('afterprint'));
    assert.equal(area.innerHTML, ''); assert.deepEqual(printKinds(area), []);
  }));
  test('print area: changing print kind releases any old picture and resets page orientation', () => {
    const page = attachDialogPage(), area = page.querySelector('#print-area'), style = page.querySelector('#print-page-style');
    let released = 0;
    try {
      Q.printArea.show('picture-print', document.createElement('canvas'), { landscape: true, cleanup: () => released++ });
      window.dispatchEvent(new Event('beforeprint'));
      assert.ok(area.querySelector('canvas') && style.textContent.includes('landscape'));
      Q.printArea.show('templates', '<p>templates</p>');
      assert.equal(released, 1);
      assert.equal(area.classList.contains('picture-print'), false);
      assert.deepEqual(printKinds(area), ['templates']);
      assert.ok(style.textContent.includes('portrait'));
      Q.printArea.show('cutting-guide', '<h1>Guide</h1>');
      assert.equal(area.innerHTML, '<h1>Guide</h1>');
      assert.equal(style.textContent, '@page { size: portrait; margin: 12mm; }');
      assert.deepEqual(printKinds(area), ['cutting-guide']);
      window.dispatchEvent(new Event('afterprint'));
      assert.deepEqual([area.innerHTML, printKinds(area), style.textContent, released], ['', [], '', 1]);
    } finally {
      Q.printArea.clear();
      page.remove();
    }
  });
  // The quilt changes between openings; each opening draws the page, which shows or hides the button. Hexagons first, so the
  // button the markup starts hidden has been shown before it is asked to hide.
  test('guide: Print templates shows only when a template can be printed', async () => {
    const hiddenFor = async (st) => {
      let hidden = null;
      await withPrintStubbed(st, ({ button }) => { hidden = button.hidden; });
      return hidden; };
    assert.equal(await hiddenFor(hexQuilt()), false, 'the hexagon quilt');
    assert.equal(await hiddenFor(templateQuilt([squares[3.5]], [fx.piece(squares[3.5], { fabricId: 'f1' })])), true, 'squares only');
    assert.equal(await hiddenFor(hexagons(3.375)), true, 'a hexagon too big for one page');
  });
  // templates() works out every drawing and grain arrow, which only the printed pages need; a redraw follows every tick, so
  // the button reads the guide's whys instead, the ones the template check reads.
  test('guide: Print templates shows from the guide\'s whys, without working out the templates', async () => {
    const st = hexagons(2, 3.375), guide = CP.build(st);
    assert.deepEqual([...guide.templateWhys], CP.templates(guide, st).map((t) => [t.key, t.why]));
    assert.deepEqual([...guide.templateWhys.values()].sort(), ['', 'tooBig']);
    const templates = CP.templates;
    let calls = 0, hidden = null;
    CP.templates = (...args) => { calls += 1; return templates(...args); };
    try {
      await withPrintStubbed(st, ({ button }) => { hidden = button.hidden; });
    } finally {
      CP.templates = templates;
    }
    assert.deepEqual({ hidden, calls }, { hidden: false, calls: 0 });
  });

  // Linked blocks with sew first and templates (D3a-7)
  // Guards: the guide reads pieces, never a link. repeated(st, across, down, layout) st (a format 1 state) in format 2 with
  // its pieces, all of them, repeated by Repeat, laid straight unless the layout says otherwise; unlinked(st) the same
  // pieces loose, every grid unlinked whole, and so no definition; freedOf(st, ids) st with the whole blocks among ids
  // unlinked; guideOfRows(st) each fabric of the guide
  // as [letter, name, amount, its rows as [words, key, count]]. plainFileState() file P of the D3 format probe as a state.
  let linkedMade = 0;
  const linkUid = (prefix) => prefix + '_g' + ++linkedMade;
  const repeated = (st, across, down, layout = 'straight') => {
    const start = fx.v2(st);
    return fx.applied(start, Q.blocks.repeat(start, start.pieces.map((p) => p.id), { name: '', across, down, layout }, linkUid)); };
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
    const start = fx.v2(st);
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

  // ---------------------------------------------------------------- directional fabrics (R8)
  test('guide directional: fabric heading shows Directional badge, keeps .cg-name clean, and leaves non-directional unchanged', () => {
    const rect = fx.shape('rectangle', { w: 6, h: 3 });
    const fDir = { ...fx.fabric('Floral', 'f1'), directional: true };
    const fPlain = fx.fabric('Navy', 'f2');
    const st = fx.state({ shapes: [rect], fabrics: [fDir, fPlain], pieces: [fx.piece(rect, { fabricId: 'f1' }), fx.piece(rect, { fabricId: 'f2' })] });
    const g = CP.build(st);
    const dom = domOf(CP.guideHtml(g, st, () => '', {}));
    const heads = [...dom.querySelectorAll('.cg-fabric h2')];
    assert.equal(textOf(heads[0].querySelector('.cg-name')), 'Floral');
    assert.equal(textOf(heads[0].querySelector('.cg-dir')), 'Directional');
    assert.equal(heads[1].querySelector('.cg-dir'), null, 'non-directional heading has no .cg-dir');
  });

  test('guide directional: shared-strip recipient preserves cutW × cutH without max/min inversion', () => {
    const big = fx.shape('rectangle', { w: 33.5, h: 7.5 }); // cut 34 × 8
    const tall = fx.shape('rectangle', { w: 2, h: 6 }); // cut 2.5 × 6.5 (fits upright in 6 × 8 strip end)
    const fDir = { ...fx.fabric('Stripe', 'f1'), directional: true };
    const st = fx.state({ shapes: [big, tall], fabrics: [fDir], pieces: [fx.piece(big, { fabricId: 'f1' }), fx.piece(tall, { fabricId: 'f1' })] });
    const g = CP.build(st);
    const detail = CP.rowText(g.fabrics[0].rows[1], g.settings).detail;
    assert.ok(detail.includes('2½″ × 6½″'), 'preserves upright width × height: ' + detail);
    assert.ok(!detail.includes('6½″ × 2½″'), 'does not invert width × height: ' + detail);
  });

  test('guide directional: angleDiamond at scale 2 formats degree measure as 60°, not inches', () => {
    const ad = fx.shape('angleDiamond', { side: 2, angle: 60 });
    const fDir = { ...fx.fabric('Stripe', 'f1'), directional: true };
    const st = fx.state({ shapes: [ad], fabrics: [fDir], pieces: [fx.piece(ad, { fabricId: 'f1', scale: 2 })] });
    const g = CP.build(st);
    const main = CP.rowText(g.fabrics[0].rows[0], g.settings).main;
    assert.ok(main.includes('side 4″, angle 60°'), 'angle formatted in degrees: ' + main);
    assert.ok(!main.includes('120″') && !main.includes('60″'), 'angle never scaled or formatted in inches: ' + main);
  });

  test('guide directional: reversing pieces across the 0.5° threshold preserves cuts and yardage', () => {
    const shape = fx.shape('rectangle', { w: 39.5, h: 4 });
    const fabric = { ...fx.fabric('Print'), kind: 'image', directional: true };
    const [straight, tilted] = [0.499, 0.501].map((rotation, i) =>
      fx.at(shape, 0, 4 * i, { fabricId: fabric.id, fill: { rotation } }));
    for (const pieces of [[straight, tilted], [tilted, straight]]) {
      const state = fx.state({ shapes: [shape], fabrics: [fabric], pieces, quilt: { width: 39.5, height: 8 } });
      const guide = CP.build(state), [{ rows, amount }] = guide.fabrics;
      assert.equal(rows.length, 2);
      assert.deepEqual(rows.find((row) => row.recipe.kind === 'rect').pieceIds, [straight.id]);
      assert.deepEqual(rows.find((row) => row.recipe.kind === 'template').pieceIds, [tilted.id]);
      assert.deepEqual([amount.value, amount.atLeast], [0.5, true]);
      assert.deepEqual(guide.checks.find((c) => c.kind === 'tooBig').pieceIds, [tilted.id]);
      assert.equal(CP.cutLine(state, pieces), '', 'the selection mixes two cuts');
    }
  });

  test('templates with near-identical outlines on either side of a charm width stay separate', () => {
    const shape = fx.shape('rectangle', { w: 4.25, h: 1.375 });
    const fabric = { ...fx.fabric('Print'), kind: 'image', directional: true, boughtAs: 'charm' };
    const [small, large] = [9.803, 9.815].map((rotation, i) =>
      fx.at(shape, 0, 1.375 * i, { fabricId: fabric.id, fill: { rotation } }));
    for (const pieces of [[small, large], [large, small]]) {
      const state = fx.state({ shapes: [shape], fabrics: [fabric], pieces });
      const guide = CP.build(state), [{ rows, amount }] = guide.fabrics;
      assert.deepEqual(rows.map(r => r.recipe.cutW).sort(), [5, 5.125]);
      assert.equal(amount.unit, 'yd');
      assert.ok(guide.checks.some(c => c.kind === 'unitMiss'));
      assert.equal(CP.cutLine(state, pieces), '');
      const templates = CP.templates(guide, state);
      assert.equal(templates.length, 2);
      for (const row of rows) {
        const drawing = templates.find(t => t.key === row.recipe.key);
        assert.ok(drawing.w <= row.recipe.cutW && drawing.h <= row.recipe.cutH);
      }
    }
  });

  test('guide directional: a template must fit its charm square including the seam allowance', () => {
    const fabric = { ...fx.fabric('Print'), kind: 'image', directional: true, boughtAs: 'charm' };
    const plan = (shape, rotation) => {
      const piece = fx.at(shape, 0, 0, { fabricId: fabric.id, fill: { rotation } });
      const state = fx.state({ shapes: [shape], fabrics: [fabric], pieces: [piece] });
      const guide = CP.build(state), [tpl] = CP.templates(guide, state);
      const [{ rows: [row], amount }] = guide.fabrics;
      assert.ok(!tpl.why && row.recipe.cutW >= tpl.w - 1e-6 && row.recipe.cutH >= tpl.h - 1e-6);
      return [tpl.w, row.recipe.cutW, row.unitMiss, amount.unit];
    };
    assert.deepEqual(plan(fx.shape('rightTriangle', { w: 4, h: 3 }), 0), [5, 5, false, 'charm']);
    const [width, ...stock] = plan(fx.shape('rectangle', { w: 4.25, h: 1.375 }), 10);
    assert.near(width, 5.003427, 1e-6);
    assert.deepEqual(stock, [5.125, true, 'yd']);
  });

  test('guide directional: the patch encloses the actual curved cutting line at the print angle', () => {
    const shape = fx.shape('drunkardsPath', { size: 3, r: 1 });
    const fabric = { ...fx.fabric('Print', 'print'), kind: 'image', directional: true, widthIn: 6, imgW: 10, imgH: 10 };
    for (const rotation of [0, 45, 67, 90, 135, 225, 315]) {
      for (const flipX of [1, -1]) for (const scale of [1, 0.75]) {
        const piece = fx.at(shape, 2, 2, { fabricId: fabric.id, scale, flipX, fill: { rotation } });
        const state = fx.state({ shapes: [shape], fabrics: [fabric], pieces: [piece], quilt: { seamAllowance: 0.25 } });
        const guide = CP.build(state), [tpl] = CP.templates(guide, state);
        const { cutW, cutH } = guide.fabrics[0].rows[0].recipe;
        assert.ok(tpl.cutPath && tpl.directional && !tpl.why);
        assert.ok(cutW >= tpl.w - 1e-6 && cutH >= tpl.h - 1e-6, [rotation, flipX, scale, cutW, cutH, tpl.w, tpl.h].join(' '));
        if (rotation === 135 && flipX === 1 && scale === 1) assert.deepEqual([cutW, cutH], [5, 4.375]);
      }
    }
  });
  test('guide directional: templates draw upright in print space with single-headed upward arrow, caption, and header', () => {
    const kite = fx.shape('kite', { w: 2, h: 5, cross: 1.5 });
    const fDirImg = { id: 'fi', name: 'Birds', kind: 'image', dataUrl: 'data:image/png;base64,AAAA', imgW: 10, imgH: 10, widthIn: 6, directional: true };
    const st = fx.state({ shapes: [kite], fabrics: [fDirImg], pieces: [fx.piece(kite, { fabricId: 'fi', fill: { rotation: 90 } })] });
    const g = CP.build(st);
    const tpls = CP.templates(g, st);
    assert.equal(tpls.length, 1);
    assert.equal(tpls[0].directional, true);
    assert.ok(tpls[0].w > tpls[0].h, '90°-rotated directional kite template draws horizontal in print space');
    assert.equal(tpls[0].grain.angle, 0);
    assert.equal(tpls[0].grain.directional, true);

    const html = CP.templatesHtml(g, st);
    const dom = domOf(html);
    const pathD = dom.querySelector('.tpl-grain').getAttribute('d');
    assert.equal(pathD.split('M').length - 1, 2, 'single-headed arrow has exactly 2 strokes (shaft + top head): ' + pathD);
    const captions = [...dom.querySelectorAll('.tpl-caption span')].map(textOf);
    assert.ok(captions.includes('Directional print: arrow points up.'), JSON.stringify(captions));
    const headLines = [...dom.querySelectorAll('.tpl-lines span')].map(textOf);
    assert.ok(headLines.some((l) => l.includes('single-headed arrow')), JSON.stringify(headLines));

    // Tiny directional template where arrow cannot fit: { none: 'room' } still carries directional caption
    const tiny = fx.shape('kite', { w: 0.15, h: 0.15, cross: 0.075 });
    const stTiny = fx.state({ shapes: [tiny], fabrics: [fDirImg], pieces: [fx.piece(tiny, { fabricId: 'fi' })] });
    const gTiny = CP.build(stTiny);
    const tTiny = CP.templates(gTiny, stTiny)[0];
    assert.deepEqual([tTiny.directional, tTiny.grain], [true, { none: 'room' }]);
    const tinyCaptions = [...domOf(CP.templatesHtml(gTiny, stTiny)).querySelectorAll('.tpl-caption span')].map(textOf);
    assert.ok(tinyCaptions.includes('Directional print: keep upright.'), JSON.stringify(tinyCaptions));

    // All-directional quilt with HST does not offer Sew first
    const hst = fx.shape('hst', { size: 3 });
    const fDirA = { ...fx.fabric('A', 'a'), directional: true }, fDirB = { ...fx.fabric('B', 'b'), directional: true };
    const stHst = fx.state({ shapes: [hst], fabrics: [fDirA, fDirB], pieces: [fx.at(hst, 0, 0, { fabricId: 'a' }), fx.at(hst, 0, 0, { rotation: 180, fabricId: 'b' })] });
    assert.equal(CP.build(stHst).sewing.offered, false, 'all-directional HST quilt does not offer Sew first');
  });

  test('guide (R11): multi-taker giver orders both takers below it, names non-adjacent giver row, and draws abutting SVG columns', () => {
    const st = shareState([['square', { size: 12 }, 2], ['square', { size: 5 }, 2], ['square', { size: 3.5 }, 6]]);
    const g = CP.build(st);
    const rows = g.fabrics[0].rows;
    assert.equal(rows.length, 3);
    const details = rows.map((r) => CP.rowText(r, g.settings).detail);
    assert.deepEqual(details, [
      '1 strip 12½″ × width of fabric. Reserve this end for A2 and A3.',
      'Use the A1 end (15″ × 12½″). Cut 2 squares',
      'After A2, use the A1 end (9½″ × 12½″). Cut 6 squares',
    ]);
    assert.deepEqual(classesOf(st), ['', 'cg-takes', 'cg-takes']);

    const svg = picture(rows[0]);
    const givenBoxes = all(svg, 'cg-give').map(box);
    assert.equal(givenBoxes.length, 8, '2 squares of 5.5″ + 6 squares of 4″');
    assert.ok(near(givenBoxes[0], [25, 0, 5.5, 5.5]), JSON.stringify(givenBoxes[0]));
    assert.ok(near(givenBoxes[2], [30.5, 0, 4, 4]), JSON.stringify(givenBoxes[2]));
  });

  test('guide (R11): shared-strip trim omission, multi-strip fullStart SVG + wording, and transitive chain ordering', () => {
    // 1. Non-final taker on same strip emits no trim instruction and no cg-trim SVG rect.
    const stTrim = shareState([['square', { size: 12 }, 2], ['square', { size: 7 }, 1], ['square', { size: 5 }, 2]]);
    const gTrim = CP.build(stTrim);
    const dTrim = CP.rowText(gTrim.fabrics[0].rows[1], gTrim.settings).detail;
    assert.equal(dTrim.includes('trim'), false, 'non-final shared-strip give must not tell quilter to trim whole tail: ' + dTrim);
    const svgTrim = picture(gTrim.fabrics[0].rows[0]);
    assert.equal(all(svgTrim, 'cg-trim').length, 0, 'no cg-trim rect on shared strip when trimTo is cleared');
    assert.equal(all(svgTrim, 'cg-give').length, 3, '1 square 7.5″ + 2 squares 5.5″');

    // 2. Multi-strip fullStart > 0 draws both full-strip layouts and names both ends by number.
    const stMulti = shareState([['square', { size: 14.5 }, 4], ['square', { size: 5.5 }, 2], ['square', { size: 3.5 }, 3]]);
    const gMulti = CP.build(stMulti);
    const rowsMulti = gMulti.fabrics[0].rows;
    const dMulti = CP.rowText(rowsMulti[0], gMulti.settings).detail;
    assert.ok(dMulti.endsWith('Reserve the end of strip 1 for A2. Reserve the end of strip 2 for A3.'), dMulti);
    assert.ok(detailsOf(stMulti)[2].includes('A1 strip 2 end (10″ × 15″)'), dMulti);
    const svgMulti = picture(rowsMulti[0]);
    assert.equal(all(svgMulti, 'cg-band').length, 2, 'draws both distinct full strips (strip 0 and strip 1)');
    assert.equal(all(svgMulti, 'cg-give').length, 5, '2 squares of 6″ on strip 0 + 3 squares of 4″ on strip 1');

    // 3. Transitive chain: A -> B -> C, then A's second taker D naming A explicitly.
    const stChain = shareState([['square', { size: 12 }, 2], ['square', { size: 10 }, 4], ['square', { size: 4 }, 2], ['square', { size: 3.5 }, 2]]);
    const gChain = CP.build(stChain);
    const dChain = gChain.fabrics[0].rows.map((r) => CP.rowText(r, gChain.settings).detail);
    assert.deepEqual(classesOf(stChain), ['', 'cg-takes', 'cg-takes', 'cg-takes']);
    assert.ok(dChain[0].includes('Reserve this end for A2 and A4.'), dChain[0]);
    assert.ok(dChain[1].includes('A1 end') && dChain[1].includes('Reserve this end for A3.'), dChain[1]);
    assert.ok(dChain[2].includes('A2 end'), dChain[2]);
    assert.ok(dChain[3].includes('After A2, use the A1 end'), dChain[3]);
  });

  test.timed('strip picture (DoS guard): huge directional strips omit the picture and valid tall or wide rows bound the hatch path', () => {
    const fDir = { ...fx.fabric('Tall Dir', 'fd'), directional: true };
    const hugeRect = fx.shape('rectangle', { w: 0.01, h: 100000 }, 'huge_rect');
    const stHuge = fx.state({ shapes: [hugeRect], fabrics: [fDir], pieces: [fx.piece(hugeRect, { fabricId: 'fd', scale: 1000 })] });
    const { hugeRow, htmlHuge } = test.measure('build + guideHtml', () => {
      const guide = CP.build(stHuge);
      return { hugeRow: guide.fabrics[0].rows[0], htmlHuge: CP.guideHtml(guide, stHuge, () => '', {}) };
    });
    assert.equal(hugeRow.stripHeight, 100000000.5);
    assert.equal(CP.stripSvg(hugeRow, hugeRow.width), '', 'degenerate >400″ tall strip omits strip SVG');
    assert.equal(htmlHuge.includes('cg-strip'), false, 'guideHtml omits strip picture for degenerate tall strip');

    // A valid tall row still draws with a bounded number of hatch lines even when the leftover span exceeds 500.
    const tallRect = fx.shape('rectangle', { w: 10, h: 349.5 }, 'tall_rect');
    const stTall = fx.state({ shapes: [tallRect], fabrics: [fDir], pieces: [fx.piece(tallRect, { fabricId: 'fd' })] });
    const tallRow = CP.build(stTall).fabrics[0].rows[0];
    assert.equal(tallRow.stripHeight, 350);
    const { tallSvg, wideSvg } = test.measure('stripSvg', () => ({
      tallSvg: CP.stripSvg(tallRow, tallRow.width),
      wideSvg: CP.stripSvg({ ...tallRow, width: 5000 }, 5000),
    }));
    assert.ok(tallSvg.startsWith('<svg class="cg-strip"'), '350″ tall strip still draws a strip picture');
    assert.ok(wideSvg.startsWith('<svg class="cg-strip"'), 'wide/tall valid row draws a strip picture');
    const leftPath = wideSvg.match(/<path class="cg-left" d="([^"]+)"\/>/);
    assert.ok(leftPath, 'wide/tall valid row includes leftover hatch path');
    const hatchCount = leftPath[1].split('M').length - 1;
    assert.ok(hatchCount > 0 && hatchCount <= 505, 'hatchLines caps leftover path segments at ~500 (got ' + hatchCount + ')');
  });

  test('templates: returns [] immediately without scanning blockTurnOf when guide has no template rows', () => {
    const sq = fx.shape('square', { size: 4 });
    const st = fx.state({ shapes: [sq], fabrics: [fx.fabric('Navy', 'n')], pieces: [fx.piece(sq, { fabricId: 'n' })] });
    const g = CP.build(st);
    const origBlockTurnOf = Q.blockMath.blockTurnOf;
    let calls = 0;
    Q.blockMath.blockTurnOf = (...args) => { calls += 1; return origBlockTurnOf(...args); };
    try {
      assert.deepEqual(CP.templates(g, st), []);
      assert.equal(calls, 0, 'templates() returns early before calling Q.blockMath.blockTurnOf');
    } finally {
      Q.blockMath.blockTurnOf = origBlockTurnOf;
    }
  });

  test('guide: third recipient shares the second end after the second recipient', () => {
    const st = shareState([['square', { size: 14.5 }, 4], ['square', { size: 5.5 }, 2], ['square', { size: 5 }, 2], ['square', { size: 3.5 }, 3]]);
    const g = CP.build(st);
    const rows = g.fabrics[0].rows;
    const detail = CP.rowText(rows[0], g.settings).detail;
    assert.ok(detail.endsWith('Reserve the end of strip 1 for A2. Reserve the end of strip 2 for A3 and A4.'), detail);
    assert.deepEqual(detailsOf(st).slice(1), [
      'Use the A1 strip 1 end (10″ × 15″). Cut 2 squares',
      'Use the A1 strip 2 end (10″ × 15″). Cut 2 squares',
      'After A3, use the A1 strip 2 end (4½″ × 15″). Cut 3 squares',
    ]);
    const svg = picture(rows[0]);
    assert.equal(all(svg, 'cg-band').length, 2, 'still draws only the 2 distinct full strips');
    assert.equal(all(svg, 'cg-give').length, 7, '2 on strip 0 + 2 and 3 on strip 1');
  });

  test('guide: joined mitred border shows mitre note, omits butted-corner legend caveat, and mitred cutLine names 45° corners', () => {
    const sq38 = fx.shape('square', { size: 38 }, 'sq38');
    const base = fx.v2(fx.state({
      shapes: [sq38],
      fabrics: [fx.fabric('Navy', 'navy'), fx.fabric('Cream', 'cream')],
      quilt: { width: 38, height: 38, fabricWidth: 40 },
      pieces: [fx.at(sq38, 0, 0, { fabricId: 'navy' })],
    }));
    let n = 0;
    const stMitred = fx.applied(base, Q.borders.addBorder(base, { width: 3, fabricId: 'cream', mitred: true }, (p) => p + ++n));
    const gMitred = CP.build(stMitred);
    const creamMitred = gMitred.fabrics.find((f) => f.fabricId === 'cream');
    assert.ok(creamMitred.rows[0].join, '44″ outer + 3″ mitre allowance = 47″ > 40″ WOF is joined');
    const mitredText = CP.rowText(creamMitred.rows[0], gMitred.settings);
    assert.ok(mitredText.detail.includes('includes extra length to mitre the 45° corners'), mitredText.detail);
    const mitredHtml = CP.guideHtml(gMitred, stMitred, () => '', {});
    assert.equal(mitredHtml.includes('counted with butted corners'), false, 'joined mitred-only quilt must not print butted-corner +3″ legend');

    // Non-mitred joined border still prints the butted-corner legend caveat.
    const stButted = fx.applied(base, Q.borders.addBorder(base, { width: 3, fabricId: 'cream', mitred: false }, (p) => p + ++n));
    const gButted = CP.build(stButted);
    const buttedHtml = CP.guideHtml(gButted, stButted, () => '', {});
    assert.ok(buttedHtml.includes('counted with butted corners'), 'joined non-mitred border still prints butted-corner legend');

    // Mitred border strip cutLine wording in the inspector.
    const mitredStrip = stMitred.pieces.find((p) => p.fabricId === 'cream');
    assert.equal(
      CP.cutLine(stMitred, [mitredStrip]),
      'Cut 47″ × 3½″ (includes extra length for 45° mitred corners). It finishes 44″ × 3″ once the ¼″ seams and 45° corners are sewn.'
    );
  });

  test('guide (R20–R23): diagonal border join text, 45° bias binding UI, curved template A arcs + 0.08″ notches, and advisories section', () => {
    // 1. R20 + R21: Joined mitred border with diagonalJoin: true + bindingGrain: 'bias' + jelly-roll disabled reason.
    const sq40 = fx.shape('square', { size: 40 }, 'sq40');
    const fNavy = fx.fabric('Navy', 'navy');
    const fCream = fx.fabric('Cream', 'cream');
    const fJelly = { ...fx.fabric('Roll', 'roll'), boughtAs: 'jellyRoll' };
    const base = fx.v2(fx.state({
      shapes: [sq40],
      fabrics: [fNavy, fCream, fJelly],
      quilt: { width: 40, height: 40, fabricWidth: 40, bindingFabricId: 'cream', bindingGrain: 'bias' },
      pieces: [fx.at(sq40, 0, 0, { fabricId: 'navy' })],
    }));
    let seq = 0;
    const stDiag = fx.applied(base, Q.borders.addBorder(base, { width: 4, fabricId: 'cream', mitred: true, diagonalJoin: true }, (p) => p + ++seq));
    const gDiag = CP.build(stDiag);

    // Jelly roll is disabled for bias binding with 'too narrow for bias'.
    const opts = CP.bindingOptions(stDiag, gDiag);
    const jellyOpt = opts.find((o) => o.value === 'roll');
    assert.equal(jellyOpt.disabled, true);
    assert.ok(jellyOpt.label.includes('too narrow for bias'), jellyOpt.label);

    // Border row uses diagonal seams and mitre redistribution; binding row uses continuous 45° bias square.
    const creamSec = gDiag.fabrics.find((f) => f.fabricId === 'cream');
    const borderRow = creamSec.rows.find((r) => !r.binding);
    const bindRow = creamSec.rows.find((r) => r.binding);
    assert.equal(borderRow.join.diagonal, true);
    assert.ok(CP.rowText(borderRow, gDiag.settings).detail.includes('with a diagonal seam'), CP.rowText(borderRow, gDiag.settings).detail);
    assert.ok(CP.rowText(bindRow, gDiag.settings).main.startsWith('Binding (45° bias): 1 square '), CP.rowText(bindRow, gDiag.settings).main);
    const diagHtml = CP.guideHtml(gDiag, stDiag, () => '', {});
    assert.ok(diagHtml.includes('Binding (45° bias)'), 'supply table names Binding (45° bias)');

    // 2. R22: Curved templates render analytical SVG A arcs on both cut & sew paths plus 0.08″ .tpl-notch marks.
    const qc = fx.shape('quarterCircle', { r: 3 });
    const dp = fx.shape('drunkardsPath', { size: 3.5, r: 2.5 });
    const stCurves = templateQuilt([qc, dp], [fx.piece(qc, { fabricId: 'f1' }), fx.piece(dp, { fabricId: 'f1' })]);
    const gCurves = CP.build(stCurves);
    const tpls = CP.templates(gCurves, stCurves);
    assert.equal(tpls.length, 2);
    for (const t of tpls) {
      assert.ok(/\bA\d/.test(t.cutPath), t.name + ' cutPath uses analytical SVG A arc: ' + t.cutPath);
      assert.ok(/\bA\d/.test(t.sewPath), t.name + ' sewPath uses analytical SVG A arc: ' + t.sewPath);
      assert.equal(t.notches.length, 1, t.name + ' carries 0.08″ midpoint registration notch');
    }
    const tplDom = domOf(CP.templatesHtml(gCurves, stCurves));
    assert.equal(tplDom.querySelectorAll('.tpl-notch').length, 2, 'printed template SVG draws .tpl-notch ticks');

    // 3. R23: Pinwheel 2×2 renders PIECING & PRESSING NOTES with data-advisory Show button while keeping guide.checks empty.
    const stPin = repeated(fx.state(fx.pinwheelBlock()), 2, 2);
    const gPin = CP.build(stPin);
    assert.deepEqual(gPin.checks, [], 'pinwheel 2×2 keeps 0 cutting-validity checks');
    assert.ok(gPin.advisories.some((a) => a.kind === 'swirlPress'), 'pinwheel 2×2 emits swirlPress advisory');
    const pinDom = domOf(CP.guideHtml(gPin, stPin, () => '', {}));
    const advSec = pinDom.querySelector('section.cg-advisories');
    assert.ok(advSec, 'guideHtml renders <section class="cg-checks cg-advisories">');
    assert.equal(textOf(advSec.querySelector('h2')), 'PIECING & PRESSING NOTES');
    assert.ok(advSec.querySelector('button[data-advisory="0"]'), 'screen guide renders Show button for advisory');
    const pinPrintDom = domOf(CP.guideHtml(gPin, stPin, () => '', { print: true }));
    assert.equal(pinPrintDom.querySelector('button[data-advisory="0"]'), null, 'print guide omits Show button');
  });

  test('guide (review fixes): multi-square yard bias binding renders without throwing and fat-quarter supply row matches its cutting row', () => {
    // Multi-square continuous 45° bias binding by the yard (160″ × 160″ on 40″ WOF -> 2 squares, strips === 2, perStrip === 1, recipe === null).
    const sq160 = fx.shape('square', { size: 160 }, 'sq160');
    const fCream = fx.fabric('Cream', 'cream');
    const stHuge = fx.v2(fx.state({
      shapes: [sq160],
      fabrics: [fCream],
      quilt: { width: 160, height: 160, fabricWidth: 40, bindingFabricId: 'cream', bindingGrain: 'bias' },
      pieces: [fx.at(sq160, 0, 0, { fabricId: 'cream' })],
    }));
    const gHuge = CP.build(stHuge);
    const hugeBind = gHuge.fabrics[0].rows.find((r) => r.binding);
    const hugeText = CP.rowText(hugeBind, gHuge.settings);
    assert.ok(hugeText.main.startsWith('Binding (45° bias): 2 squares '), hugeText.main);
    assert.ok(hugeText.detail.includes('2 strips × 1 = 2 squares'), hugeText.detail);
    const hugeHtml = CP.guideHtml(gHuge, stHuge, () => '', {});
    assert.ok(hugeHtml.includes('Binding (45° bias)'), 'multi-square bias guide HTML renders cleanly');

    // Fat-quarter bias binding (50″ × 65″ on 40″ WOF made of FQ-sized 5″ squares): cutting row needs 3 squares (<= 17½″), supply table must agree (not WOF 1 square 25½″).
    const sq5 = fx.shape('square', { size: 5 }, 'sq5');
    const fFq = { ...fx.fabric('Cream', 'cream'), boughtAs: 'fatQuarter' };
    const stFq = fx.v2(fx.state({
      shapes: [sq5],
      fabrics: [fFq],
      quilt: { width: 50, height: 65, fabricWidth: 40, bindingFabricId: 'cream', bindingGrain: 'bias' },
      pieces: [fx.at(sq5, 0, 0, { fabricId: 'cream' }), fx.at(sq5, 45, 60, { fabricId: 'cream' })],
    }));
    const gFq = CP.build(stFq);
    const fqBind = gFq.fabrics[0].rows.find((r) => r.binding);
    assert.equal(fqBind.unit, 'fatQuarter');
    assert.equal(fqBind.squares, 3);
    const fqDom = domOf(CP.guideHtml(gFq, stFq, () => '', {}));
    const fqSupply = [...fqDom.querySelectorAll('.cg-table tr')].find((tr) => textOf(tr.cells[0]).startsWith('Binding (45° bias)'));
    assert.ok(fqSupply, 'supply table renders Binding (45° bias) row');
    const fqNote = textOf(fqSupply.querySelector('.cg-note'));
    assert.ok(fqNote.includes('3 squares'), 'supply table matches fat-quarter cutting row: ' + fqNote);
    assert.ok(!fqNote.includes('1 square'), 'supply table does not show WOF 1 square: ' + fqNote);
  });
})();
