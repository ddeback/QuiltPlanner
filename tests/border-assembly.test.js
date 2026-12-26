/* Follow the actual cuts into each pieced border, then measure the joins. */
(function () {
  'use strict';
  const sampler = () => Q.blockLayouts.framedSampler(fx.sampler(), true);
  const raw = (s) => [s.unfinishedWidth, s.unfinishedHeight];
  function pieced(base, options = {}) {
    const edit = Q.piecedBorders.change(base, {
      style: 'sawtooth', direction: 'clockwise', width: 4, replace: true,
      fabricId: fx.cloth(base, 'Navy'), accentId: fx.cloth(base, 'Cream'), cornerId: fx.cloth(base, 'Terracotta'),
      ...options,
    }, Q.store.uid);
    assert.ok(edit.ok, edit.message);
    return Q.editCore.preview(base, edit);
  }

  test('piano keys: flag the untrimmed run even when the adjacent pinwheel has no rectangular edges', () => {
    const base = Q.blockLibrary.stateOf(Q.blockLibrary.samples().find(e => e.slug === 'pinwheel'));
    const s = Q.editCore.preview(base, Q.resizeDesign.resize(base, 36));
    const [a, b] = s.fabrics;
    const next = Q.editCore.preview(s, Q.piecedBorders.change(s, {
      width: 1.125, style: 'keys', fabricId: a.id, accentId: b.id, cornerId: a.id,
    }, Q.store.uid));
    const guide = Q.cuttingPage.build(next), sizing = Q.edgeFit.sizing(guide.checks);
    assert.ok(sizing.text.includes('40½″') && sizing.text.includes('36½″'));
    const keys = guide.fabrics.flatMap(f => f.rows).filter(r => r.count === 128);
    assert.equal(keys.length, 2);
    for (const row of keys) {
      const text = Q.cuttingViews.rowText(row, guide.settings, sizing).main;
      assert.ok(text.includes('trim to 1⅝″ × 1 1/16″ before sewing'), text);
    }
  });

  test.each('resized pieced borders keep the exact repeat before rounding the cut', [
    { label: 'piano keys', style: 'keys', seam: 0.25, count: 80 },
    { label: 'directional keys', style: 'keys', seam: 0.375, count: 80, directional: true },
    { label: 'checkerboard', style: 'checkerboard', seam: 0.125, count: 160 },
  ], ({ style, seam, count, directional }) => {
    const base = pieced(sampler(), { style });
    const s = Q.editCore.preview(base, Q.resizeDesign.resize(base, 48.12));
    s.quilt = { ...s.quilt, seamAllowance: seam };
    if (directional) s.fabrics = s.fabrics.map((f) => ({ ...f, directional: true }));
    const guide = Q.cuttingPage.build(s), sizing = Q.edgeFit.sizing(guide.checks);
    const ids = new Set(Q.layout.borderSlots(s.layout).filter((slot) => slot.side).map((slot) => slot.id));
    assert.equal(ids.size, count);
    const rawKey = 2.005 + 2 * seam;
    for (const row of guide.fabrics.flatMap((f) => f.rows)) {
      if (!row.pieceIds.some((id) => ids.has(id))) continue;
      const r = row.recipe;
      assert.near(Math.min(r.exactW, r.exactH), rawKey);
      assert.equal(Math.min(r.cutW, r.cutH), 2.125 + 2 * seam);
      const text = Q.cuttingViews.rowText(row, guide.settings, sizing).main;
      assert.ok(text.includes(Q.cutPlan.formatTarget(rawKey)), text);
      for (const id of row.pieceIds) ids.delete(id);
    }
    assert.equal(ids.size, 0);
    const sewn = 20 * rawKey - 19 * 2 * seam;
    assert.near(sewn, 40.1 + 2 * seam);
    assert.ok(sizing.text.includes(Q.cutPlan.formatTarget(sewn)), sizing.text);
    assert.ok(Q.assemblyPlan.html(s, guide).includes(Q.cutPlan.formatTarget(rawKey)));
  });

  test('sawtooth repeats just over a ruler mark need extra cloth even in sew-first mode', () => {
    const base = pieced(sampler());
    const s = Q.editCore.preview(base, Q.resizeDesign.resize(base, 48.048));
    s.quilt = { ...s.quilt, sewing: { triangles: 'sew' } };
    const guide = Q.cuttingPage.build(s);
    const ids = new Set(Q.layout.borderSlots(s.layout).filter((slot) => slot.side).map((slot) => slot.id));
    assert.equal(ids.size, 80);
    for (const row of guide.fabrics.flatMap((f) => f.rows)) {
      if (!row.pieceIds.some((id) => ids.has(id))) continue;
      assert.near(row.recipe.finished[0], 4.004);
      assert.equal(row.recipe.cutW, 5);
      assert.ok(row.recipe.trim);
      for (const id of row.pieceIds) ids.delete(id);
    }
    assert.equal(ids.size, 0);
  });

  test.each('sawtooth border: replace the 48″ sampler strips and reconcile shared cuts', [
    { label: 'cut squares', triangles: 'cut', seam: 0.25, square: 4.875, navy: 39.375, cream: 51.75 },
    { label: 'sew and trim', triangles: 'sewAndTrim', seam: 0.375, square: 5.5, navy: 47.75, cream: 63.5 },
    { label: 'wide seams', triangles: 'cut', seam: 0.5, square: 5.75, navy: 50.5, cream: 68.75 },
  ], ({ triangles, seam, square, navy, cream }) => {
    const base = sampler(), state = pieced(base);
    state.quilt = { ...state.quilt, seamAllowance: seam, sewing: { triangles } };
    const guide = Q.cuttingPage.build(state);
    const cuts = Q.cutAllocation.borderCuts(state.layout, guide);
    const allocations = Q.cutAllocation.build(state, guide);
    const [layer] = Q.assemblyPlan.build(state, guide).borders;
    const allIds = guide.fabrics.flatMap((f) => f.rows.flatMap((r) => r.pieceIds));
    for (const { id } of Object.values(base.layout.borders[0].own)) assert.ok(!allIds.includes(id));
    assert.equal(new Set(allIds).size, 175 + 84);
    assert.equal(allocations.count, 175 + 84);
    assert.equal(cuts.size, 84);
    for (const [key, { id }] of Object.entries(state.layout.borders[0].own)) {
      const cut = cuts.get(id), isCorner = !key.includes(':');
      const side = isCorner ? 4 + 2 * seam : square;
      assert.deepEqual([cut.width, cut.height], [side, side]);
      assert.equal(cut.sewn, !isCorner && triangles !== 'cut' ? 'triangleSquares' : undefined);
      assert.ok(layer.groups.some((g) => g.refs.includes(cut.ref)));
    }
    for (const [name, inches] of [['Cream', cream], ['Navy', navy]]) {
      const fabric = allocations.fabrics.find((f) => f.name === name);
      assert.near(fabric.amount.usedInches, inches);
      assert.near(fabric.buy.toBuy, Math.ceil(inches * 1.1 / 36 * 8) / 8);
      const used = fabric.rows.flatMap((r) => r.allocations).filter((a) => a.kind === 'border');
      assert.deepEqual(used.map((a) => [a.role, a.count]), [[name === 'Cream' ? 'secondary' : 'primary', 40]]);
    }
    const short = 4 + 2 * seam, inner = 40 + 2 * seam, outer = 48 + 2 * seam;
    assert.deepEqual([layer.unit, layer.side, layer.afterSides, layer.end, layer.fullEnd, layer.outer].map(raw),
      [[short, short], [short, inner], [outer, inner], [inner, short], [outer, short], [outer, outer]]);
    for (const print of [false, true]) {
      const page = document.createElement('div');
      page.innerHTML = Q.cuttingPage.guideHtml(guide, state, () => '', { print });
      const border = page.querySelector('.as-pieced-border'), words = border.textContent;
      for (const part of ['40 half-square triangle units', '10 per side', '10 per end', '4 corner squares in Terracotta',
        triangles === 'cut' ? 'Join loose triangles' : 'Sew first', '48″ × 48″ finished']) assert.ok(words.includes(part), part);
      assert.ok(!words.includes('before trimming'));
      assert.equal(border.querySelector('.as-diagram').getAttribute('viewBox'), '0 0 48 48');
      assert.ok(page.textContent.includes('4 patches for border 1 corner squares'));
    }
  });

  test.each('pieced borders: use the selected method and turn the repeat', [
    { label: 'sawtooth', across: 10, main: 40, accent: 40, set: 'triangleSquares', text: 'upper right' },
    { label: 'geese', across: 5, main: 20, accent: 40, set: 'geese', text: 'away from the quilt centre' },
    { label: 'checkerboard', across: 20, main: 80, accent: 80, text: 'contrast square on the outside' },
    { label: 'keys', across: 20, main: 40, accent: 40, text: 'contrast key' },
    { label: 'diamond', across: 10, main: 40, accent: 160, set: 'corners', text: 'Square up evenly' },
  ], ({ label, across, main, accent, set, text }) => {
    const state = pieced(sampler(), { style: label, direction: 'counterclockwise' });
    state.quilt.sewing = { triangles: 'sewAndTrim' };
    const guide = Q.cuttingPage.build(state), [layer] = Q.assemblyPlan.build(state, guide).borders;
    assert.deepEqual([layer.across, layer.down, layer.units], [across, across, across * 4]);
    assert.deepEqual(raw(layer.unit), [40 / across + 0.5, 4.5]);
    assert.deepEqual(layer.groups.map((g) => [g.name, g.count]), [['Navy', main], ['Cream', accent], ['Terracotta', 4]]);
    const cuts = Q.cutAllocation.borderCuts(state.layout, guide);
    assert.equal(cuts.size, main + accent + 4);
    assert.equal(cuts.get(state.layout.borders[0].own['top:0:0'].id).sewn, set);
    const page = document.createElement('div');
    page.innerHTML = Q.assemblyPlan.html(state, guide);
    const figure = page.querySelector('.as-pieced-border');
    assert.ok(figure.textContent.includes('counterclockwise') && figure.textContent.includes(text));
    assert.equal(figure.textContent.includes('Sew first'), !!set);
    const drawn = [...figure.querySelectorAll('path')].map((p) => p.getAttribute('d')).join('');
    assert.equal(drawn.split('Z').length - 1, main + accent + 4);
  });

  test('pieced borders: share a corner fabric and nest between unequal plain borders', () => {
    const base = sampler();
    const inner = Q.editCore.preview(base, Q.borders.changeBorder(base, 0, { endWidth: 6 }));
    const ring = pieced(inner, { replace: false, cornerId: fx.cloth(base, 'Navy') });
    const state = Q.editCore.preview(ring, Q.borders.addBorder(ring, { width: 1, endWidth: 3, fabricId: fx.cloth(base, 'Cream') }, Q.store.uid));
    state.quilt.copies = 2;
    const guide = Q.cuttingPage.build(state), plan = Q.assemblyPlan.build(state, guide);
    const [a, b, c] = plan.borders;
    assert.deepEqual([a.outer, b.side, b.end, b.outer, c.outer].map(raw),
      [[48.5, 52.5], [4.5, 52.5], [48.5, 4.5], [56.5, 60.5], [58.5, 66.5]]);
    assert.deepEqual([b.across, b.down, b.units], [12, 13, 50]);
    assert.ok(a.cuts.every(Boolean) && c.cuts.every(Boolean));
    const navy = Q.cutAllocation.build(state, guide).fabrics.find((f) => f.name === 'Navy');
    assert.deepEqual(navy.allocations.filter((a) => a.number === 2).map((a) => a.count).sort((x, y) => x - y), [8, 100]);
    const roles = Q.cutAllocation.requirements(state, guide).find((r) => r.fabric.name === 'Navy').roles;
    for (const label of ['Border 1', 'Border 2 main', 'Border 2 corner squares']) assert.ok(roles.includes(label), label);
    const page = document.createElement('div');
    page.innerHTML = Q.assemblyPlan.html(state, guide);
    assert.equal(page.querySelector('.as-pieced-border .as-diagram').getAttribute('viewBox'), '1 3 56 60');
  });
})();
