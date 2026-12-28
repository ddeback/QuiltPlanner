/* Shared cutting guide projects, row lookups and dialog helpers. */
(function () {
  'use strict';


  const CG = Q.cuttingGuide;
  const CP = Q.cuttingPage;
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
  const sections = (html) => html.match(/<section class="cg-fabric">[\s\S]*?<\/section>/g);
  const legendOfState = (st) => CP.guideHtml(CP.build(st), st, () => '', {}).match(/<p class="cg-legend">([\s\S]*?)<\/p>/)[1];

  // The dialog's seam allowance list, its fabric-width box, its two print buttons and the print area, made and wired once by
  // CG.init as app.js does.
  // attachDialogPage() puts it in the document and returns it; the test that attaches it detaches it.
  const dialogPage = document.createElement('div');
  function attachDialogPage() {
    const firstUse = !dialogPage.hasChildNodes();
    if (firstUse) {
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
  const settled = () => new Promise((resolve) => setTimeout(resolve, 0));
  const closeDialog = (dialog) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('the dialog sent no close event')), 2000);
    dialog.addEventListener('close', () => { clearTimeout(timer); resolve(); }, { once: true });
    dialog.close();
  });
  async function inStore(st, fn) {
    // Keep the view and its physical layout together, including during a pending redraw.
    const fields = ({ quilt, shapes, fabrics, pieces, layout, blocks, order }) =>
      ({ quilt, shapes, fabrics, pieces, layout, blocks, order });
    const S = Q.store.state, own = fields(S);
    Object.assign(S, fields(st.layout ? st : fx.design(st)));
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

  // The binding joins a chosen fabric (B1)
  // navyQuilt(quilt, navy, more) is ten 4″ squares in Navy (f1; cut 4½″, nine to a 42″ strip: 2 strips, 9″) on a 60″ quilt at
  // 42″, whose binding is 7 strips of 2½″; quilt adds settings, navy Navy's own fields, more fabrics after it in the library.
  // bindingRows(g) every binding row of a guide; supplyRow(html, name) the supplies table's row of that name; pageOf(state)
  // the guide's page on screen.
  const square4 = fx.shape('square', { size: 4 });
  const navyQuilt = (quilt = {}, navy = {}, more = []) => fx.state({ shapes: [square4], fabrics: [{ ...fx.fabric('Navy', 'f1'), ...navy }, ...more],
    pieces: inFabric('f1', patches(square4, 10)), quilt: { width: 60, height: 60, fabricWidth: 42, ...quilt } });
  const bindingRows = (g) => g.fabrics.flatMap((f) => f.rows.filter((r) => r.binding));
  const pageOf = (state) => CP.guideHtml(CP.build(state), state, () => '', {});
  const NOT_ON_THE_BIAS = 'cut straight across the fabric, not on the bias';
  const domOf = (html) => { const t = document.createElement('template'); t.innerHTML = html; return t.content; };
  const textOf = (el) => el.textContent.replace(/\s+/g, ' ').trim();
  const fabricRows = (dom) => [...dom.querySelectorAll('.cg-table tr')].filter((r) => r.cells[0] && r.cells[0].querySelector('.cg-letter'));
  const toBuyLines = (dom) => [...dom.querySelectorAll('.cg-buy p, .cg-buy li')].map(textOf);
  const yd = (amount) => ({ amount, unit: 'yard' });
  const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
  const rightTriangle = fx.shape('rightTriangle', { w: 4, h: 3 });
  const rightTriangles = (o = {}, shape = rightTriangle) => fx.state({ shapes: [shape], fabrics: [fx.fabric('Navy', 'f1')],
    pieces: fx.many(3, () => fx.piece(rightTriangle, { fabricId: 'f1', ...o })) });
  const items = (html) => [...domOf(html).querySelectorAll('.cg-rows li')];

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

  // Strip pictures (C3)
  // rowsOf(st) build's rows of the quilt's first fabric; picture(row, widest) its strip picture as an <svg> element, null
  // for ''; viewBox(svg) and all(svg, cls) its viewBox and its elements of class cls; box(rect) a rect's [x, y, width,
  // height]; segments(path) the M…L lines of a path's d as [[x1, y1], [x2, y2]]; span(path) the [least x, most x] its
  // lines reach. near(a, b) compares numbers or lists of them to 0.001″, as svgNumber writes them.
  const rowsOf = (st) => CP.build(st).fabrics[0].rows;
  const picture = (row, widest = row.width) => { const html = CP.stripSvg(row, widest); return html ? domOf(html).querySelector('svg') : null; };
  const all = (svg, cls) => [...svg.querySelectorAll('.' + cls)];
  const box = (rect) => ['x', 'y', 'width', 'height'].map((a) => Number(rect.getAttribute(a)));
  const near = (a, b) => { const [p, q] = [[a].flat(Infinity), [b].flat(Infinity)]; return p.length === q.length && p.every((v, i) => Math.abs(v - q[i]) <= 0.001); };

  // A taking row stays with its giver on paper (C3 fix)
  // classesOf(state, print) the class of each listed row's li, in the guide's order: 'cg-takes' on a row that takes, which
  // the paper's rules keep with the row above, and '' on every other.
  const classesOf = (st, print = false) => items(CP.guideHtml(CP.build(st), st, () => '', { print })).map((li) => li.className);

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
  // timedPairs() 57,600 triangles in 28,800 pairs, 240 to a row, new pieces each call, sewn first.
  const timedPairs = () => sewnFirst(fx.hstPairs(28800, 240));
  const mainsOf = (st, fabricId) => wordsOf(st, fabricId).map(([main]) => main);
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
  const sewnRowWords = (st, fabricId) => { const g = CP.build(st);
    return g.fabrics.find((f) => f.fabricId === fabricId).rows.filter((r) => r.sewn).map((r) => CP.rowText(r, g.settings).main); };

  const EIGHT_CHURN_STEPS = {
    heading: '36 triangle squares from A Cream and B Navy, eight at a time (finish 4″)',
    steps: ['Put each A Cream 9¾″ square on a B Navy 9¾″ square, right sides together.',
      'Draw both lines from corner to corner on the back of the lighter square.',
      'Sew ¼″ from both lines on both sides.',
      'Cut the square in half across and down, then on both lines, and press open: 8 triangle squares. Square up each unit to 4½″, with the ruler\'s 45° line on the seam.'],
    closing: '5 pairs make 40 triangle squares; 4 are spare.',
  };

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

  // ---- templates
  // templateQuilt(shapes, pieces, quilt) a Test quilt with Cream (f1) and Navy (f2); hexQuilt(quilt, side) "the hexagon quilt":
  // Cream as A (2 hexagons, side 2 unless given) and Navy as B (1 hexagon). templatesOf(st) and templatesHtmlOf(st) read the
  // templates through the guide, as the Print templates button will. pagesNear(actual, expected) compares templatePages'
  // answer with [[key, x, y]] per page, ±1e-4.
  const templateQuilt = (shapes, pieces, quilt = {}) => fx.state({ shapes, pieces, quilt, fabrics: [fx.fabric('Cream', 'f1'), fx.fabric('Navy', 'f2')] });

  // Linked blocks with sew first and templates (D3a-7)
  // Guards: the guide reads pieces, never a link. repeated(st, across, down, layout) st (a format 1 state) in format 2 with
  // its pieces, all of them, repeated by Repeat, laid straight unless the layout says otherwise; unlinked(st) the same
  // pieces loose, every grid unlinked whole, and so no definition; freedOf(st, ids) st with the whole blocks among ids
  // unlinked; guideOfRows(st) each fabric of the guide
  // as [letter, name, amount, its rows as [words, key, count]]. plainFileState() file P of the D3 format probe as a state.
  let linkedMade = 0;
  const linkUid = (prefix) => prefix + '_g' + ++linkedMade;
  const repeated = (st, across, down, layout = 'straight') => {
    const start = fx.design(st);
    return fx.applied(start, Q.blocks.repeat(start, start.pieces.map((p) => p.id), { name: '', across, down, layout }, linkUid)); };

  fx.guide = {
    CG, CHURN_STEPS, CN, CP, CROSS_DETAIL, CT, EIGHT_CHURN_STEPS, FLIP, GOLD_FOR_NAVY, MM,
    NOTHING_SEWN, NOT_ON_THE_BIAS, OHIO_STEPS, OHIO_THREE, ONE_CORNER, RECTANGLE, SAME_AMOUNTS,
    SAWTOOTH_FLIP_STEPS, SAWTOOTH_STEPS, SHARE, SNOWBALL, TEAL_FOR_NAVY, THREE_CORNERS,
    THREE_STEPS, all, attachDialogPage, baseAt, bindingRows, box, churnSewn, classesOf,
    closeDialog, cornersState, count, detailsOf, dialogPage, domOf, fabricRows, hst4, hsts,
    inFabric, inStore, items, legendOfState, linkUid, longRectangle, mainsOf, navyQuilt, near,
    nextFrame, ohioThree, openWithPicture, packQuilt, pageOf, pairState, patches, picture,
    repeated, rightTriangle, rightTriangles, rowMains, rowsOf, sampleState, sawtoothFlip,
    sections, settled, sewSection, sewnFirst, sewnRowWords, shareState, sharedCharmQuilt, square4,
    squares, templateQuilt, textOf, threeGroupOf, timedPairs, toBuyLines, twoFabrics, wordsOf, yd,
  };
})();
