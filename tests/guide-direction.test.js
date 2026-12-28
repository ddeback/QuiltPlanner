/* Directional fabric, blank sizes and print rotation. */
(function () {
  'use strict';
  const {
    CP, domOf, textOf, shareState, classesOf, picture, all, box, near, detailsOf,
  } = fx.guide;


  // ---------------------------------------------------------------- directional fabrics (R8)
  test('guide: the placed edge of a drawn square determines exact trimming for plain and directional cuts', () => {
    const d = 1.7708, shape = fx.custom([[d, 0], [2*d, d], [d, 2*d], [0, d]]);
    for (const directional of [false, true]) for (const flipX of [1, -1]) {
      const fabric = { ...fx.fabric('Print', 'f1'), kind: 'image', directional };
      const pieces = [0, 45].map(rotation => fx.piece(shape, { fabricId: 'f1', rotation, flipX, fill: { rotation: flipX * 45 } }));
      for (const order of [pieces, [...pieces].reverse()]) {
        const state = fx.state({ shapes: [shape], fabrics: [fabric], pieces: order });
        const { rows } = CP.build(state).fabrics[0];
        assert.equal(rows.length, 2);
        const tilted = rows.find(r => r.pieceIds.includes(pieces[0].id)).recipe;
        assert.deepEqual([tilted.cutW, Q.geo.round(tilted.trimTo[0])], [3.125, 3.0043]);
        assert.equal(rows.find(r => r.pieceIds.includes(pieces[1].id)).recipe.cutW, 3);
      }
    }
  });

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

  test('guide directional: the full print width is needed even below half a degree', () => {
    const shape = fx.shape('rectangle', { w: 39.5, h: 4 });
    const fabric = { ...fx.fabric('Print'), kind: 'image', directional: true };
    for (const angle of [0.499, 0.501]) {
      const [straight, tilted] = [0, angle].map((rotation, i) =>
        fx.at(shape, 0, 4 * i, { fabricId: fabric.id, fill: { rotation } }));
      for (const pieces of [[straight, tilted], [tilted, straight]]) {
        const state = fx.state({ shapes: [shape], fabrics: [fabric], pieces, quilt: { width: 39.5, height: 8 } });
        const guide = CP.build(state), [{ rows, amount }] = guide.fabrics;
        assert.equal(rows.length, 2);
        assert.deepEqual(rows.find((row) => row.recipe.kind === 'rect').pieceIds, [straight.id]);
        const template = rows.find(row => row.recipe.kind === 'template');
        assert.deepEqual(template.pieceIds, [tilted.id]);
        assert.deepEqual([template.recipe.cutW, template.recipe.cutH], [40.125, 4.875]);
        assert.deepEqual([amount.value, amount.atLeast], [0.5, true]);
        assert.deepEqual(guide.checks.find((c) => c.kind === 'tooBig').pieceIds, [tilted.id]);
        assert.equal(CP.cutLine(state, pieces), '', 'the selection mixes two cuts');
      }
    }
  });

  test('free templates: crossing a charm width changes the purchase in either drawing order', () => {
    const shape = fx.shape('circle', { d: 4.5 }), fabric = { ...fx.fabric('Blue'), boughtAs: 'charm' };
    const circles = [1, 1.0005].map((scale, i) => fx.at(shape, i * 5, 0, { fabricId: fabric.id, scale }));
    for (const pieces of [circles, circles.slice().reverse()]) {
      const state = fx.state({ shapes: [shape], fabrics: [fabric], pieces });
      const guide = CP.build(state), [{ rows, amount }] = guide.fabrics;
      assert.deepEqual(rows.map(r => r.recipe.cutW).sort(), [5, 5.125]);
      assert.equal(amount.unit, 'yd');
      assert.ok(guide.checks.some(c => c.kind === 'unitMiss'));
      assert.equal(CP.templates(guide, state).length, 2);
      assert.equal(CP.cutLine(state, pieces), '');
    }
  });
  test('templates: a tick follows the physical blank across edits and unrelated rows', () => {
    const shape = fx.shape('rectangle', { w: 4.25, h: 1.375 });
    const fabric = { ...fx.fabric('Print'), kind: 'image', directional: true, boughtAs: 'charm' };
    const [small, large] = [9.803, 9.815].map((rotation, i) =>
      fx.at(shape, 0, 1.375 * i, { fabricId: fabric.id, fill: { rotation } }));
    const state = fx.state({ shapes: [shape], fabrics: [fabric], pieces: [small] });
    const guide = CP.build(state), row = guide.fabrics[0].rows[0];
    state.quilt.cutDone = CP.cutDoneAfter(state, guide, { key: row.key, count: row.tick.count }).cutDone;
    const quilt = Q.recordChecks.repairQuilt(JSON.parse(JSON.stringify(state.quilt)), {});
    const rows = pieces => CP.build({ ...state, quilt, pieces, fabrics: [{ ...fabric, name: 'Renamed' }] }).fabrics[0].rows;
    assert.ok(rows([small])[0].tick.ticked);
    assert.ok(!rows([large])[0].tick.ticked);
    assert.equal(rows([large, small]).find(r => r.recipe.cutW === 5).key, row.key);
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
})();
