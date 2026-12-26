/* Actual guide rows and purchases, with each placed patch assigned to one destination. */
(function () {
  'use strict';
  const { build } = Q.cutAllocation;
  const { html } = Q.allocationViews;
  const counts = (item) => Object.fromEntries(item.allocations.map((a) => [a.name, a.count]));
  const sum = (items) => items.reduce((n, item) => n + item.count, 0);

  function checkTotals(fabric) {
    assert.equal(sum(fabric.allocations), fabric.count);
    assert.equal(sum(fabric.rows), fabric.count);
    assert.near(fabric.rows.reduce((n, row) => n + row.source.lengthUsed, 0), fabric.amount.usedInches);
    for (const row of fabric.rows) assert.equal(sum(row.allocations), row.count);
  }

  test('cut allocation: label the 48″ sampler border pairs at the cuts and in the table, even for two copies', () => {
    const framed = Q.blockLayouts.framedSampler(fx.sampler(), true);
    const state = { ...framed, quilt: { ...framed.quilt, copies: 2 } };
    const guide = Q.cuttingPage.build(state), table = html(state, guide);
    const [ends, sides] = build(state, guide).fabrics.find((f) => f.name === 'Navy').rows;
    assert.deepEqual([ends.ref, sides.ref], ['B1', 'B2']);
    for (const [line, target, length] of [[sides, 'left and right first', '40½″'], [ends, 'top and bottom second', '48½″']]) {
      assert.equal(line.count, 4);
      assert.ok(table.includes('4 for border 1 · attach ' + target));
      for (const print of [false, true]) {
        const page = Q.cuttingPage.guideHtml(guide, state, () => '', { print });
        const item = page.split('class="cg-ref">' + line.ref + '</b>')[1].split('</li>')[0];
        assert.ok(item.includes('Border 1 · attach ' + target) && item.includes(length + ' × 4½″') && item.includes('before trimming'), item);
      }
    }
  });

  test('cut allocation: a single cut can supply all four edges without implying four extra strips', () => {
    const base = fx.v2(fx.state({ quilt: { width: 20, height: 28 } }));
    const state = fx.applied(base, Q.borders.addBorder(base, { width: 4 }, Q.store.uid));
    const guide = Q.cuttingPage.build(state), [fabric] = build(state, guide).fabrics;
    assert.equal(fabric.rows.length, 1);
    assert.equal(fabric.rows[0].count, 4);
    assert.ok(html(state, guide).includes('4 for border 1 · attach left and right first · attach top and bottom second'));
  });

  test('cut allocation: a shared row sets aside only the border pieces for each copy', () => {
    const square = fx.shape('square', { size: 4 });
    const base = fx.v2(fx.state({
      quilt: { width: 4, height: 4, copies: 3 }, fabrics: [fx.fabric('Navy', 'navy')],
      shapes: [square], pieces: [fx.at(square, 0, 0, { fabricId: 'navy' })],
    }));
    const state = fx.applied(base, Q.borders.addBorder(base, { width: 4, fabricId: 'navy' }, Q.store.uid));
    const guide = Q.cuttingPage.build(state), shared = guide.fabrics[0].rows.find((row) => row.count === 9);
    assert.ok(Q.cutAllocation.borderLabel(shared, state).startsWith('6 for border 1 · attach left and right first'));
    assert.ok(html(state, guide).includes('3 for loose pieces · 6 for border 1 · attach left and right first'));
  });

  test.each('cut allocation: all 159 sampler patches reconcile by fabric and block', [
    { label: 'cut from squares', triangles: 'cut', terracotta: 1 / 4 },
    { label: 'sew first', triangles: 'sew', terracotta: 3 / 8 },
    { label: 'sew first and trim', triangles: 'sewAndTrim', terracotta: 3 / 8 },
  ], ({ triangles, terracotta }) => {
    const { state } = Q.blockLayouts.sampler(Q.blockLibrary.samples());
    const expected = {
      Cream: { 'Churn Dash': 18, 'Sawtooth Star': 8, 'Ohio Star': 24, 'Log Cabin': 4, 'Card Trick': 8, "Hunter's Star": 12, 'Nine Patch': 4 },
      Navy: { 'Churn Dash': 16, 'Sawtooth Star': 9, 'Ohio Star': 18, 'Log Cabin': 4, 'Card Trick': 8, "Hunter's Star": 12, 'Nine Patch': 5 },
      Terracotta: { 'Log Cabin': 1, 'Card Trick': 4 }, Mustard: { 'Card Trick': 4 },
    };
    const s = { ...state, quilt: { ...state.quilt, sewing: { triangles } } }, guide = Q.cuttingPage.build(s);
    const before = JSON.stringify([s, guide]), plan = build(s, guide);
    assert.equal(plan.count, 159);
    assert.deepEqual(plan.fabrics.map((f) => f.buy.toBuy), [1, 7 / 8, terracotta, 1 / 4]);
    for (const f of plan.fabrics) {
      assert.deepEqual(counts(f), expected[f.name]);
      checkTotals(f);
    }
    if (triangles === 'cut') {
      const [giver, shared, next] = plan.fabrics[0].rows;
      assert.deepEqual(counts(shared), { 'Ohio Star': 16, 'Card Trick': 4 });
      assert.deepEqual([shared.source.cuts, shared.source.strips, next.source.strips], [5, 0, 0]);
      assert.deepEqual(shared.takes, { from: giver.ref, cuts: 5 });
      assert.deepEqual(next.takes, { from: giver.ref, cuts: 1 });
      assert.ok(html(s, guide).includes('5 from A1 strip ends'));
    }
    assert.equal(JSON.stringify([s, guide]), before);
  });

  test('cut allocation: blocks and cornerstones share squares, binding adds yardage but no patches', () => {
    let id = 0;
    const uid = (prefix) => prefix + ++id, start = fx.v2(fx.nine());
    const linked = fx.applied(start, Q.blocks.repeat(start, start.pieces.map((p) => p.id), { name: 'Nine <&>', across: 2, down: 2 }, uid));
    const sashed = fx.applied(linked, Q.borders.addSashing(linked, { width: 3, cornerstones: true, fabricId: 'navy', cornerFabricId: 'navy' }, uid));
    const bordered = fx.applied(sashed, Q.borders.addBorder(sashed, { width: 3, fabricId: 'navy' }, uid));
    const state = { ...bordered, quilt: { ...bordered.quilt, bindingFabricId: 'navy', onHand: { navy: { unit: 'yard', amount: 1 / 8 } } } };
    const guide = Q.cuttingPage.build(state), navy = build(state, guide).fabrics[0];
    checkTotals(navy);
    assert.deepEqual(counts(navy), { 'Nine <&>': 20, sashing: 4, cornerstones: 1, 'border 1': 4 });
    assert.deepEqual(counts(navy.rows.find((r) => r.count === 21)), { 'Nine <&>': 20, cornerstones: 1 });
    assert.equal(navy.rows.find((r) => r.source.binding).count, 0);
    assert.deepEqual([navy.amount.usedInches, navy.have, navy.buy.toBuy], [34.5, 1 / 8, 1]);
    const out = html(state, guide);
    assert.ok(out.includes('Nine &lt;&amp;&gt;') && !out.includes('Nine <&>'));
    assert.ok(out.includes('⅛ yd on hand') && out.includes('Buy 1 yd'));
  });

  test('cut allocation: two block links and loose triangles share a parent, then sew eight at a time for two copies', () => {
    const state = fx.hstPairs(3);
    state.blocks = [{ id: 'left', name: 'Left' }, { id: 'right', name: 'Right' }];
    state.pieces.slice(0, 4).forEach((p, i) => {
      const cell = Math.floor(i / 2);
      p.origin = { node: 'same-grid', kind: 'part', cell };
      p.block = { id: state.blocks[cell].id, placed: 'same-grid:' + cell };
    });
    const cut = build(state, Q.cuttingPage.build(state)).fabrics[0].rows[0];
    assert.deepEqual(counts(cut), { Left: 1, Right: 1, 'loose pieces': 1 });
    assert.deepEqual([cut.source.cuts, cut.source.spare], [2, 1]);
    state.quilt = { ...state.quilt, copies: 2, sewing: { triangles: 'sew', triangleSquares: 'eightAtATime' },
      onHand: { f1: { unit: 'yard', amount: 5 / 8 } } };
    const guide = Q.cuttingPage.build(state), plan = build(state, guide);
    assert.equal(plan.count, 12);
    assert.deepEqual(plan.groups.map((g) => [g.needed, g.made, g.spare]), [[6, 8, 2]]);
    for (const fabric of plan.fabrics) {
      checkTotals(fabric);
      assert.deepEqual(fabric.rows.map((r) => r.source.cuts), [1]);
      assert.deepEqual(counts(fabric), { Left: 2, Right: 2, 'loose pieces': 2 });
    }
    const out = html(state, guide);
    assert.equal(out.split('2 triangle squares finishing').length - 1, 1);
    assert.ok(out.includes('⅜ yd left over'));
  });
})();
