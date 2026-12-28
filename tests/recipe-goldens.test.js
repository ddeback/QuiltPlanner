/* Fixed recipe keys, ruler cuts and sewing checkpoints through the public cutting API. */
(function () {
  'use strict';

  const CP = Q.cutPlan;

  test('measurements: preserve exact border widths through the ruler and the two raw edges', () => {
    const m = Q.measurements;
    assert.equal(m.scaledSide(2.005, 1, false), 2);
    for (const seam of [0.125, 0.25, 0.375, 0.5]) {
      const width = m.scaledSide(2.005, 1, true);
      const { cutW, exactW, trimTo } = m.rectangle(width, 4, seam);
      assert.equal(cutW, 2.125 + 2 * seam);
      assert.equal(exactW, 2.005 + 2 * seam);
      assert.deepEqual(trimTo, [exactW, 4 + 2 * seam]);
      assert.near(20 * m.finished(trimTo[0], seam), 40.1);
      assert.equal(m.size(12, 8, seam).unfinishedWidth, 12 + 2 * seam);
    }
  });
  test('recipes: exact piano keys keep both trims and their stock through a change to drawn outlines', () => {
    const typed = fx.shape('rectangle', { w: 4.504, h: 2.252 }), drawn = fx.custom(typed.points);
    for (const rotation of [null, 0, 90]) {
      const fabric = { ...fx.fabric('Pool blue', 'blue'), boughtAs: 'charm',
        ...(rotation === null ? {} : { kind: 'image', directional: true }) };
      const state = fx.state({ shapes: [typed, drawn], fabrics: [fabric] });
      const lookup = CP.recipeLookup(state, 0.25);
      const cut = (shape, exactCut) => lookup({ ...fx.piece(shape, { fabricId: 'blue', fill: { rotation: rotation ?? 0 } }), exactCut });
      const r = cut(drawn, true), t = cut(typed, true);
      assert.equal(r.key, t.key);
      assert.deepEqual([r.cutW, r.cutH], rotation === 90 ? [2.875, 5.125] : [5.125, 2.875]);
      assert.deepEqual(r.trimTo, rotation === 90 ? [2.752, 5.004] : [5.004, 2.752]);
      assert.equal(cut(drawn, false).trimTo, undefined);
      for (const shape of [typed, drawn]) {
        const tilted = lookup(fx.piece(shape, { fabricId: 'blue', rotation: 45, fill: { rotation: rotation ?? 0 } }));
        assert.equal(tilted.key, r.key);
        assert.deepEqual(tilted.trimTo, r.trimTo);
      }
    }
  });
  test('measurements: square stock can still need two different trim dimensions', () => {
    const r = Q.measurements.rectangle(9.54, 9.5408, 0.25);
    assert.deepEqual([r.cutW, r.cutH, r.trimTo, r.square], [10.125, 10.125, [10.04, 10.0408], false]);
    assert.deepEqual(Q.measurements.rectangle(9.54, 9.54, 0.25).trimTo, [10.04]);
  });
  test.each('stitch and flip: trim the base before placing its corner and bind the actual top', [
    { label: 'sew first', triangles: 'sew' },
    { label: 'sew and trim', triangles: 'sewAndTrim' },
  ], ({ triangles }) => {
    const base = fx.custom([[2, 0], [7.4, 0], [7.4, 7.4], [0, 7.4], [0, 2]]);
    const corner = fx.shape('hst', { size: 2 });
    const source = fx.projectFile(fx.state({ shapes: [base, corner], fabrics: fx.sewingFabrics(),
      pieces: [fx.at(base, 0, 0, { fabricId: 'cream' }), fx.at(corner, 0, 0, { fabricId: 'navy' })],
      quilt: { width: 7.4, height: 7.4, fabricWidth: 41.75, sewing: { triangles }, bindingFabricId: 'cream' } }));
    const state = fx.viewFile(source), guide = Q.cuttingPage.build(state);
    const [row, binding] = guide.fabrics[0].rows;
    assert.deepEqual([row.recipe.cutW, row.recipe.trimTo], [8, [7.9, 7.9]]);
    assert.ok(!row.asCut && row.key.includes('|trim2|'));
    const { cut, measured } = Q.productionCuts.analyze(state);
    assert.deepEqual(cut.sewn.units, [{ pieceIds: state.order, width: 7.9, height: 7.9 }]);
    assert.deepEqual(measured, { w: 7.4, h: 7.4 });
    assert.deepEqual(guide.finishing.box, measured);
    assert.near(2 * (measured.w + measured.h) + 12, 41.6);
    assert.deepEqual([binding.strips, guide.finishing.binding.strips], [1, 1]);
    const trim = 'Trim each 8″ square to 7.9″ before placing the corners.';
    assert.ok(Q.cuttingPage.cutLine(state, state.pieces).includes(trim));
    for (const print of [false, true]) {
      const page = document.createElement('div');
      page.innerHTML = Q.cuttingPage.guideHtml(guide, state, () => '', { print });
      const steps = page.querySelectorAll('.cg-sew-group li');
      assert.ok(page.textContent.includes('cut 8″, trim to 7.9″ before placing the corners'));
      assert.equal(steps[0].textContent, trim);
      assert.ok(steps[2].textContent.includes('corner of a 7.9″ square'));
      assert.ok(page.textContent.includes('finish 7.4″'));
    }
    state.quilt.fabricWidth = 41.5;
    const less = Q.cuttingPage.build(state);
    assert.deepEqual([less.fabrics[0].rows[1].strips, less.finishing.binding.strips], [2, 2]);
  });

  test('stitch and flip: preserve both dimensions of a rounded rectangular base', () => {
    for (const seam of fx.seams) {
      const { base, corner } = CP.sewnCut({ set: 'corners', way: 'stitchAndFlip', finished: [7.4, 5.8],
        seam, trim: true, corners: 2, leg: 2.2 }).parts;
      assert.deepEqual(base.trimTo, [7.4 + 2 * seam, 5.8 + 2 * seam]);
      assert.deepEqual(corner.trimTo, [2.2 + 2 * seam, 2.2 + 2 * seam]);
      assert.ok(base.cutW >= base.trimTo[0] && base.cutH >= base.trimTo[1]);
    }
  });

  test('stitch and flip: a near-square base keeps its two trim targets', () => {
    const base = fx.custom([[2, 0], [7.4008, 0], [7.4008, 7.4], [0, 7.4], [0, 2]]);
    const corner = fx.shape('hst', { size: 2 });
    const state = fx.state({ shapes: [base, corner], fabrics: fx.sewingFabrics(),
      pieces: [fx.at(base, 0, 0, { fabricId: 'cream' }), fx.at(corner, 0, 0, { fabricId: 'navy' })],
      quilt: { width: 7.4008, height: 7.4, sewing: { triangles: 'sew' } } });
    const guide = Q.cuttingPage.build(state), [row] = guide.fabrics[0].rows;
    assert.equal(guide.sewnSize.status, 'verified');
    assert.ok(Q.cuttingPage.rowText(row, guide.settings).main.includes('cut 8″, trim to 7.9008″ × 7.9″'));
  });

  const pair = [['cream', 'navy']];

  // Three copies need two sewings of two units each. A quarter-square unit uses two loose triangles per fabric.
  test.each('recipes: three copies cut loose, sewn in pairs and trimmed', [
    { label: '3⅛″ half-square pair, ⅜″ seam', pieces: () => fx.triangleRow(pair, fx.shape('hst', { size: 3.125 })),
      seam: 0.375, loose: ['sq|once|4.5|3.125', 2, 3], sewn: 'triangleSquares', cut: 4.5, oversize: 4.75, target: 3.875, centre: null },
    { label: '4⅛″ quarter-square hourglass, ⅛″ seam', pieces: () => fx.hourglassRow(pair, 4.125),
      seam: 0.125, loose: ['sq|twice|4.75|4.125', 4, 6], sewn: 'hourglasses', cut: 4.75, oversize: 5, target: 4.375, centre: 2.1875 },
  ], ({ pieces, seam, loose, sewn, cut, oversize, target, centre }) => {
    const state = fx.state({ ...pieces(), fabrics: fx.sewingFabrics() });
    const rows = (triangles) => CP.rows(state, fx.cuttingSettings({ seam, copies: 3 }), { triangles }).rows;
    assert.deepEqual(rows('cut').map(({ recipe, count }) => [recipe.key, recipe.piecesPerCut, count]), [loose, loose]);
    for (const [method, size] of [['sew', cut], ['sewAndTrim', oversize]]) {
      const cuts = rows(method);
      assert.deepEqual(cuts.map((row) => row.fabricId), pair[0]);
      for (const { recipe, count, sewn: tally } of cuts) {
        assert.deepEqual([tally.set, count, tally.made, tally.spare], [sewn, 2, 4, 1]);
        assert.deepEqual([recipe.cutW, recipe.cutH, recipe.sewn.trimTo, recipe.sewn.centre], [size, size, [target, target], centre]);
      }
    }
  });

  test('recipes: the print determines which half-square triangles share a template', () => {
    const shape = fx.shape('hst', { size: 3.125 }), fabric = { id: 'print', kind: 'image', directional: true };
    const lookup = CP.recipeLookup(fx.state({ shapes: [shape], fabrics: [fabric] }), 0.375);
    const cut = (rotation, flipX = 1) => {
      const r = lookup(fx.piece(shape, { fabricId: fabric.id, fill: { rotation }, flipX }));
      return [r.key, r.cutW, r.cutH];
    };
    assert.deepEqual(cut(0), ['tpl|dir|0,0;3.125,0;0,3.125', 4.5, 4.5]);
    assert.deepEqual(cut(90), ['tpl|dir|0,0;3.125,3.125;0,3.125', 4.5, 4.5]);
    assert.deepEqual(cut(90, -1), cut(0));
    assert.deepEqual(cut(45), ['tpl|dir|0,2.209708691;2.209708691,0;2.209708691,4.419417382', 3.125, 6.25]);
  });

  test('recipes: mirror templates keep one key and opposite hands at a ⅜″ seam', () => {
    const key = 'tpl|3,126.869897646;4,90;5,143.130102354';
    const cut = (w, h) => {
      const r = CP.recipeFor(fx.shape('rightTriangle', { w, h }), 1, 0.375);
      return [r.key, r.ownReversed, r.cutW, r.cutH];
    };
    assert.deepEqual(cut(4, 3), [key, true, 5.5, 4.125]);
    assert.deepEqual(cut(3, 4), [key, false, 5.5, 4.125]);
  });

  test('recipes: an arc just beyond the ruler mark needs the next eighth', () => {
    const cut = (d) => CP.recipeFor(fx.shape('circle', { d }), 1, 0.125);
    assert.equal(cut(4).cutW, 4.25);
    const arc = cut(4.004);
    assert.near(arc.exactW, 4.254);
    assert.deepEqual([arc.cutW, arc.cutH], [4.375, 4.375]);
  });
})();
