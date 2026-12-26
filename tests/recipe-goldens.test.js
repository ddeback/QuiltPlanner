/* Fixed recipe keys, ruler cuts and sewing checkpoints through the public cutting API. */
(function () {
  'use strict';

  const CP = Q.cutPlan;

  test('measurements: preserve exact border widths through the ruler and the two raw edges', () => {
    const m = Q.measurements;
    assert.equal(m.scaledSide(2.005, 1, false), 2);
    for (const seam of [0.125, 0.25, 0.375, 0.5]) {
      const width = m.scaledSide(2.005, 1, true);
      const { cutW, exactW, trimTo } = m.rectangle(width, 4, seam, false);
      assert.equal(cutW, 2.125 + 2 * seam);
      assert.equal(exactW, 2.005 + 2 * seam);
      assert.deepEqual(trimTo, [exactW, 4 + 2 * seam]);
      assert.near(20 * m.finished(trimTo[0], seam), 40.1);
      assert.equal(m.size(12, 8, seam).unfinishedWidth, 12 + 2 * seam);
    }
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
    assert.deepEqual(cut(0), ['tpl|dir|0.000,0.000;3.125,0.000;0.000,3.125', 4.5, 4.5]);
    assert.deepEqual(cut(90), ['tpl|dir|0.000,0.000;3.125,3.125;0.000,3.125', 4.5, 4.5]);
    assert.deepEqual(cut(90, -1), cut(0));
    assert.deepEqual(cut(45), ['tpl|dir|0.000,2.210;2.210,0.000;2.210,4.419', 3.125, 6.25]);
  });

  test('recipes: mirror templates keep one key and opposite hands at a ⅜″ seam', () => {
    const key = 'tpl|3.000,126.87;4.000,90.00;5.000,143.13';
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
