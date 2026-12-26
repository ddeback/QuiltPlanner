/* Actual guide rows and purchases, with each placed patch assigned to one destination. */
(function () {
  'use strict';
  const { build, html } = Q.cutAllocation;
  const counts = (item) => Object.fromEntries(item.allocations.map((a) => [a.name, a.count]));
  const sum = (items) => items.reduce((n, item) => n + item.count, 0);

  function checkTotals(fabric) {
    assert.equal(sum(fabric.allocations), fabric.count);
    assert.equal(sum(fabric.rows), fabric.count);
    assert.near(fabric.rows.reduce((n, row) => n + row.source.lengthUsed, 0), fabric.amount.usedInches);
    for (const row of fabric.rows) assert.equal(sum(row.allocations), row.count);
  }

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
