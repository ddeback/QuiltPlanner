/* Numeric guide quantities and full requirements for previews. */
(function () {
  'use strict';
  const { summary, requirements } = Q.guideMaterials;
  const sampler = () => fx.framedSampler(true);

  test('materials: stock changes the shopping list, never the sampler requirements or the two backing options', () => {
    const s = sampler(), before = requirements(Q.cuttingPage.build(s));
    const id = s.fabrics[0].id;
    s.quilt.onHand = { [id]: { unit: 'yard', amount: 1.25 } };
    const guide = Q.cuttingPage.build(s), list = summary(guide);
    const withStock = requirements(guide);
    assert.deepEqual(withStock.get('buy:' + id), ['Cream · to buy', guide.fabrics.find((f) => f.fabricId === id).buy.text]);
    withStock.delete('buy:' + id);
    assert.deepEqual([...withStock], [...before]);
    assert.deepEqual(list.total, { unit: 'yd', value: 3.5, atLeast: false });
    assert.equal(list.separateBinding.yards, 0.5);
    assert.equal(list.backing.standard.yards, 3.25);
    assert.equal(list.backing.wide.yards, 1.75);
    assert.ok(list.wideSaves);
    assert.equal(list.toBuy.length, 3);
    assert.ok(!list.toBuy.some((f) => f.fabricId === id));
  });

  test('materials: sampler binding assigned to Cream counts once with either grain', () => {
    const s = sampler();
    s.quilt.bindingFabricId = s.fabrics[0].id;
    for (const [grain, yards] of [['straight', 4], ['bias', 4.25]]) {
      s.quilt.bindingGrain = grain;
      const guide = Q.cuttingPage.build(s), list = summary(guide);
      assert.equal(list.total.value, yards);
      assert.equal(list.counted.name, 'Cream');
      assert.equal(list.separateBinding, undefined);
      assert.ok(!requirements(guide).has('Binding'));
      assert.ok(list.counted.rows.includes(list.stock));
      assert.equal(list.stock.bindingPlan, list.binding);
      assert.equal(list.stock.strips, list.binding.strips);
    }
  });

  test('materials: multiple copies leave out all finishing purchases, including assigned binding', () => {
    const s = sampler();
    Object.assign(s.quilt, { copies: 2, bindingFabricId: s.fabrics[0].id });
    const guide = Q.cuttingPage.build(s), list = summary(guide);
    assert.equal(requirements(guide).size, guide.fabrics.length);
    assert.ok(!list.counted && !list.binding && !list.backing && !list.batting);
  });

  test('materials: a precut and a length of yardage have no combined yard total', () => {
    const sq = fx.shape('square', { size: 3 });
    const state = fx.state({
      shapes: [sq], fabrics: [{ ...fx.fabric('Blue', 'A'), boughtAs: 'charm' }, fx.fabric('Sand', 'B')],
      pieces: ['A', 'B'].map((fabricId) => fx.piece(sq, { fabricId })),
    });
    const guide = Q.cuttingPage.build(state);
    assert.equal(guide.packs[0].pieces, 1);
    assert.equal(summary(guide).total, null);
    assert.equal(summary(guide).toBuy.length, 2);
  });

  test('materials: allocations preserve minimum yardage, usable stock and whole precut counts', () => {
    const large = fx.shape('hst', { size: 42 }), small = fx.shape('square', { size: 3 });
    const state = fx.state({
      quilt: { width: 60, height: 60, onHand: { A: { unit: 'yard', amount: 1 / 3 }, B: { unit: 'charm', amount: 2 } } },
      shapes: [large, small], fabrics: [fx.fabric('Blue', 'A'), { ...fx.fabric('Sand', 'B'), boughtAs: 'charm' }],
      pieces: [fx.at(large, 0, 0, { fabricId: 'A' }), fx.at(small, 50, 50, { fabricId: 'B' })],
    });
    const guide = Q.cuttingPage.build(state), list = requirements(guide);
    const allocations = Q.allocationViews.html(state, guide);
    assert.equal(list.get('fabric:A')[1], 'at least 2⅝ yd');
    assert.equal(list.get('fabric:B')[1], '1 charm square');
    assert.ok(allocations.includes('Need at least 2⅝ yd · ¼ yd on hand'));
    assert.ok(allocations.includes('Need 1 charm square · 2 charm squares on hand'));
  });
})();
