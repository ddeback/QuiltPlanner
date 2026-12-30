/* Full-size templates, orientation and printing. */
(function () {
  'use strict';
  const {
    templateQuilt, CP, count, shareState, SHARE, inStore, openWithPicture, dialogPage, settled,
    CG, attachDialogPage, squares,
  } = fx.guide;

  const hexQuilt = (quilt = {}, side = 2) => { const hex = fx.shape('hexagon', { side });
    return templateQuilt([hex], [fx.piece(hex, { fabricId: 'f1' }), fx.piece(hex, { fabricId: 'f1' }), fx.piece(hex, { fabricId: 'f2' })], quilt); };
  const triangleQuilt = (size, quilt = {}) => {
    const tri = fx.shape('equilateral', { size });
    return templateQuilt([tri], ['f1', 'f2'].map((fabricId) => fx.piece(tri, { fabricId })), quilt);
  };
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
    // The starting library's five template shapes at scale 1. The long
    // Drunkard's path title now reserves a separate line for its measurements.
    const shapes = [fx.shape('hexagon', { side: 2 }), fx.shape('octagon', { side: 1.25 }), fx.shape('quarterCircle', { r: 3 }),
      fx.shape('drunkardsPath', { size: 3, r: 2 }), fx.shape('quarterDiamond', { side: 2 })];
    const list = templatesOf(templateQuilt(shapes, shapes.map((s) => fx.piece(s, { fabricId: 'f1' }))));
    const keyOf = new Map(list.map((t) => [t.name, t.key]));
    pagesNear(CP.templatePages(list), [
      [[keyOf.get('Hexagon'), 0, 0], [keyOf.get('Quarter circle'), 0, 4.5641], [keyOf.get('Quarter diamond'), 3.7, 4.5641]],
      [[keyOf.get("Drunkard's path (L piece)"), 0, 0], [keyOf.get('Octagon'), 3.7, 0]]]);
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
  test('strip gauge: two fabrics share the width after trimming, with no cutting template or sewing instructions', () => {
    const st = triangleQuilt(2, { copies: 3 });
    const guide = CP.build(st), html = CP.templatesHtml(guide, st);
    assert.deepEqual(CP.templates(guide, st), []);
    assert.equal(guide.templateWhys.size, 0);
    assert.equal(count(html, 'class="tpl-gauge"'), 1);
    assert.ok(html.includes('width="2.4821in"'), '2 × √3 / 2 + three ¼″ seams');
    assert.ok(html.includes('2.4821″ strip width') && html.includes('For triangles · A1 and B1'));
    assert.ok(html.includes('Place tape on the ruler') && html.includes('class="tpl-square"'));
    assert.ok(!html.includes('tpl-cut') && !html.includes('Dashed line'));
    assert.ok(templatesHtmlOf(triangleQuilt(2, { seamAllowance: 0.375 })).includes('width="2.8571in"'));
  });
  test('strip gauge: angled slices use the finished base and fit eight on a 40½″ strip', () => {
    const par = fx.shape('parallelogram', { w: 4, h: 2, slant: 2 });
    const quilt = templateQuilt([par], fx.many(48, () => fx.piece(par, { fabricId: 'f1' })), { fabricWidth: 40.5 });
    const guide = CP.build(quilt), [fabric] = guide.fabrics, [row] = fabric.rows;
    assert.near((row.recipe.spacing - 0.5) / Math.SQRT1_2, 4);
    assert.deepEqual([row.perStrip, row.strips, fabric.buy.toBuy], [8, 6, 0.5]);
    const html = CP.templatesHtml(guide, quilt);
    assert.ok(html.includes('width="3.3284in"') && html.includes('3.3284″ slice width'));
    const tall = fx.shape('parallelogram', { w: 4, h: 2.04, slant: 2.04 });
    const both = templatesHtmlOf(templateQuilt([tall], [fx.piece(tall, { fabricId: 'f1' })]));
    assert.ok(both.includes('2.54″ strip width') && both.includes('3.3284″ slice width'));
  });
  test('strip gauge: widths over 7″ are omitted without scaling down the drawing', () => {
    assert.ok(Q.templatePlan.fitsStripGauge(7));
    assert.ok(!Q.templatePlan.fitsStripGauge(7.0001));
    assert.equal(templatesHtmlOf(triangleQuilt(8)), '');
  });
  test('strip gauge: omit a diamond that cannot be cut across the fabric', () => {
    const diamond = fx.shape('angleDiamond', { side: 11.125, angle: 30 });
    const quilt = (fabricWidth) => templateQuilt([diamond], [fx.piece(diamond, { fabricId: 'f1' })], { fabricWidth });
    assert.ok(templatesHtmlOf(quilt(40)).includes('6 1/16″ strip width'));
    assert.equal(templatesHtmlOf(quilt(20)), '');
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

  // Turning the printed arrow upright also turns every point of the cutting
  // line. Measure that polygon independently of the blank calculation.
  function onGrain(template) {
    const angle = template.grain.angle * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
    const span = values => Math.max(...values) - Math.min(...values);
    const w = span(template.cuttingLine.map(([x, y]) => x * c - y * s));
    const h = span(template.cuttingLine.map(([x, y]) => x * s + y * c));
    return template.directional ? [w, h] : [Math.max(w, h), Math.min(w, h)];
  }

  const slanted = () => fx.shape('parallelogram', { w: 2.25, h: 3, slant: 1.75 });
  const charm = (id) => ({ ...fx.fabric('Cream', id), boughtAs: 'charm' });
  test('templates: the straight-grain blank can outgrow a 5″ charm square', () => {
    const shape = slanted(), fabric = charm('A');
    for (const [seamAllowance, expected] of [[0.125, [5.5, 2.875]], [0.25, [6, 3.125]]]) {
      const state = fx.state({ shapes: [shape], fabrics: [fabric], quilt: { seamAllowance },
        pieces: [fx.piece(shape, { fabricId: 'A', rotation: 45 })] });
      const guide = CP.build(state), [template] = CP.templates(guide, state);
      const [{ rows: [row], amount }] = guide.fabrics;
      assert.equal(template.grain.angle, 45);
      const [long, short] = onGrain(template);
      assert.near(long, seamAllowance === 0.25 ? 5.91885 : 5.43430, 1e-5);
      assert.ok(row.recipe.cutW >= long && row.recipe.cutH >= short);
      assert.deepEqual([row.recipe.cutW, row.recipe.cutH], expected);
      assert.deepEqual([amount.unit, row.unitMiss], ['yd', true]);
    }
  });

  test('templates: mirror hands on two fabrics share the same on-grain blank', () => {
    const shape = slanted();
    for (const flipX of [1, -1]) {
      const pieces = [fx.piece(shape, { fabricId: 'B', rotation: 30, flipX }),
        fx.piece(shape, { fabricId: 'A', rotation: 330, flipX: -flipX })];
      const state = fx.state({ shapes: [shape], fabrics: [charm('A'), charm('B')], pieces });
      const guide = CP.build(state), templates = CP.templates(guide, state), [t] = templates;
      assert.deepEqual([templates.length, t.plain, t.turned], [1, [{ letter: 'B', count: 1 }], [{ letter: 'A', count: 1 }]]);
      const [w, h] = onGrain(t);
      for (const { rows: [{ recipe }], amount } of guide.fabrics) {
        assert.near(recipe.exactW, w, 1e-8);
        assert.near(recipe.exactH, h, 1e-8);
        assert.equal(amount.unit, w > 5 ? 'yd' : 'charm');
      }
    }
  });

  test('templates: inspector excludes a sewn corner base when resolving the loose copy’s grain', () => {
    const base = fx.custom([[2, 0], [4, 0], [4, 4], [0, 4], [0, 2]]), corner = fx.shape('hst', { size: 2 });
    const loose = fx.piece(base, { x: 9, y: 4, rotation: 45, fabricId: 'cream' });
    const pieces = [fx.at(base, 0, 0, { fabricId: 'cream' }), fx.at(corner, 0, 0, { fabricId: 'navy' }), loose];
    for (const triangles of ['cut', 'sew', 'sewAndTrim']) {
      const state = fx.state({ shapes: [base, corner], pieces, fabrics: fx.sewingFabrics(),
        quilt: { width: 12, height: 8, sewing: { triangles } } });
      const blank = triangles === 'cut' ? '4½″ × 4½″' : '6⅜″ × 4⅞″';
      assert.ok(CP.cutLine(state, [loose]).includes(blank), triangles);
      const guide = CP.build(state), row = guide.fabrics[0].rows.find(r => r.pieceIds.includes(loose.id));
      assert.ok(CP.rowText(row, guide.settings).detail.includes(blank));
      assert.equal(row.count, triangles === 'cut' ? 2 : 1);
      if (triangles !== 'cut') assert.equal(CP.cutLine(state, [loose, pieces[0]]), '');
    }
  });

  test('templates: mixed angles use the printed frame and a directional print keeps its own axes', () => {
    const shape = slanted(), pieces = [0, 45].map(rotation => fx.piece(shape, { fabricId: 'A', rotation }));
    pieces.push(fx.piece(shape, { fabricId: 'B', rotation: 45, fill: { rotation: 90 } }));
    const state = fx.state({ shapes: [shape], pieces, fabrics: [charm('A'), { ...charm('B'), kind: 'image', directional: true }] });
    const guide = CP.build(state), [free, print] = CP.templates(guide, state);
    assert.deepEqual(free.grain, { none: 'angles' });
    assert.equal(CP.cutLine(state, [pieces[1]]), 'Cut with a template: patch 4⅞″ × 3½″ with seam allowance');
    assert.deepEqual([print.grain.angle, print.grain.directional], [0, true]);
    assert.deepEqual(guide.fabrics.map(({ rows: [{ recipe }], amount }) =>
      [recipe.cutW, recipe.cutH, amount.unit]), [[4.875, 3.5, 'charm'], [3.5, 4.875, 'charm']]);
  });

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
  test('templates: opposite hands of an oblique kite need a compensating turn for a face-up arrow', () => {
    const kite30 = fx.custom(turned([[1.5, 0], [3, 1.5], [1.5, 5], [0, 1.5]], 30), 'Kite turned');
    assert.deepEqual(angleOf([kite30], [[kite30, 0], [kite30, 0, -1]]), { none: 'angles' });
    assert.equal(angleOf([kite30], [[kite30, 0], [kite30, 60, -1]]), 0);
    assert.equal(angleOf([kite30], [[kite30, 0]]), 0);
  });
  test('templates: a large mirrored pentagon keeps its shared grain', () => { const pentagon = fx.shape('polygon', { sides: 5, side: 2 });
    const st = templateQuilt([pentagon], [fx.piece(pentagon, { fabricId: 'f1', scale: 10 }), fx.piece(pentagon, { fabricId: 'f1', scale: 10, flipX: -1 })]);
    const [entry] = templatesOf(st);
    assert.deepEqual([entry.why, entry.grain.angle], ['tooBig', 0]);
  });
  test('templates: pieces of two shapes under one template are read in the drawn shape\'s frame', () => {
    const qd = fx.shape('quarterDiamond', { side: 2 }), points = [[0, 0], [Math.sqrt(3), 0], [0, 1]];
    const qd30 = fx.custom(turned(points, 30), 'Quarter diamond turned');
    const qdMirror = fx.custom(points.map(([x, y]) => [2 - x, y]), 'Quarter diamond mirrored');
    const hex = fx.shape('hexagon', { side: 2 }), hexagon6 = fx.shape('polygon', { sides: 6, side: 2 });
    assert.deepEqual(angleOf([qd, qd30], [[qd, 0], [qd30, 0]]), { none: 'angles' });
    assert.equal(angleOf([qd, qd30], [[qd, 0], [qd30, 330]]), 0);
    assert.deepEqual(angleOf([qd, qdMirror], [[qd, 30], [qdMirror, 30]]), { none: 'angles' });
    assert.equal(angleOf([qd, qdMirror], [[qd, 30], [qdMirror, 330]]), 30);
    assert.equal(angleOf([hex, hexagon6], [[hex, 0], [hexagon6, 0]]), 0);
    assert.deepEqual(angleOf([hex, hexagon6], [[hex, 0], [hexagon6, 15]]), { none: 'angles' });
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

  test('guide: a stepped layout needs either a printable outline or complete drafting directions', () => {
    const step = fx.custom([[0, 0], [5, 0], [5, 5], [15, 5], [15, 10], [0, 10]]);
    const stairs = fx.custom([[0, 0], [5, 0], [5, 2.5], [8, 2.5], [8, 5],
      [12, 5], [12, 7.5], [15, 7.5], [15, 10], [0, 10]]);
    for (const [patch, scale] of [[step, 0.25], [step, 1], [stairs, 1]]) {
      const pieces = [0, 180].map((rotation, i) =>
        fx.piece(patch, { x: (7.5 + i * 5) * scale, y: 5 * scale, rotation, scale }));
      const state = fx.state({ shapes: [patch], pieces, quilt: { width: 20 * scale, height: 10 * scale } });
      const guide = CP.build(state), size = guide.sewnSize;
      assert.equal(size.status, patch === step ? 'verified' : 'unmeasured');
      if (patch === stairs) {
        assert.equal(size.measured, undefined);
        assert.ok(size.note.includes('full-size pattern') && templateCheckOf(state).includes('full-size pattern'));
      } else if (scale === 1) {
        assert.equal(templateCheckOf(state).split(' → ').length, 6);
        // Lose the usable cutting line while keeping the seam geometry intact.
        const cut = Q.cutPlan.rows(state, guide.settings);
        cut.rows[0].recipe.drawing.cuttingLine = null;
        assert.equal(Q.edgeFit.analyze(state, guide.settings, cut).sewnSize.status, 'unmeasured');
      } else assert.ok(templateCheckOf(state).includes('Print templates'));
    }
  });
  test('guide: the template check covers printable, oversized, overlapping, and multi-template cases', () => {
    const small = fx.shape('hexagon', { side: 3.375 }), large = fx.shape('hexagon', { side: 3.5 });
    const cases = [
      ['printable', twoHexagons(), '2 pieces need a template (Hexagon): print it at full size with Print templates'],
      ['mixed oversized', hexagons(2, 2, 3.375), '3 pieces need a template (Hexagon): print it at full size with Print templates; ' + NOT_PRINTED_BIG],
      ['nothing to print', hexagons(3.375), '1 piece needs a template (Hexagon); ' + NOT_PRINTED_BIG],
      ['overlapping seam', ringQuilt(), '1 piece needs a template (Ring); not printed: Ring (finished size 4″ × 4″), its seam allowance overlaps itself. The box alone cannot show the outline. Obtain a full-size pattern before cutting'],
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
  test('guide: Print templates shows only when a template or strip gauge can be printed', async () => {
    const hiddenFor = async (st) => {
      let hidden = null;
      await withPrintStubbed(st, ({ button }) => { hidden = button.hidden; });
      return hidden; };
    assert.equal(await hiddenFor(hexQuilt()), false, 'the hexagon quilt');
    assert.equal(await hiddenFor(triangleQuilt(2)), false, 'strip gauge only');
    assert.equal(await hiddenFor(triangleQuilt(8)), true, 'a strip gauge too wide for one page');
    assert.equal(await hiddenFor(templateQuilt([squares[3.5]], [fx.piece(squares[3.5], { fabricId: 'f1' })])), true, 'squares only');
    assert.equal(await hiddenFor(hexagons(3.375)), true, 'a hexagon too big for one page');
  });
  // A redraw follows every tick. The button uses the guide's printability
  // checks without rebuilding captions and SVG paths.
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
})();
