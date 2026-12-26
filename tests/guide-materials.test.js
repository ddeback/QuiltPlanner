/* Numeric guide quantities and full requirements for previews. */
(function () {
  'use strict';
  const { summary, requirements } = Q.guideMaterials;
  const sampler = () => Q.blockLayouts.framedSampler(fx.sampler(), true);

  test('materials: stock changes the shopping list, never the sampler requirements or the two backing options', () => {
    const s = sampler(), before = requirements(Q.cuttingPage.build(s));
    const id = s.fabrics[0].id;
    s.quilt.onHand = { [id]: { unit: 'yard', amount: 1.25 } };
    const guide = Q.cuttingPage.build(s), list = summary(guide);
    assert.deepEqual([...requirements(guide)], [...before]);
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
      if (grain === 'bias') assert.ok(list.counted.rows.includes(list.stock));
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
})();
