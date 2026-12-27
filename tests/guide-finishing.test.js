/* Border, binding and template integration. */
(function () {
  'use strict';
  const {
    shareState, CP, detailsOf, picture, all, templateQuilt, domOf, repeated, textOf,
  } = fx.guide;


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
    const base = fx.design(fx.state({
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
    const base = fx.design(fx.state({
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
    const stHuge = fx.design(fx.state({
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
    const stFq = fx.design(fx.state({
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
