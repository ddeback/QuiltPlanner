/* A feature is one linked placement in the original grid. */
(function () {
  'use strict';

  const { preview } = Q.editCore;
  const { uid, exportProjectFile } = Q.store;
  const grid = (s) => s.layout.centre.grids[0];
  const sample = (slug) => fx.sampleBlocks().find((e) => e.slug === slug);
  const sampler = () => fx.framedSampler(true);
  const replace = (s, entry, opts = {}) => Q.featureBlock.change(s, { index: 0, across: 2, down: 2, entry, ...opts }, uid);
  function check(s, change) {
    assert.ok(change.ok, change.message);
    const v = preview(s, change);
    assert.deepEqual(v.quilt, s.quilt);
    assert.deepEqual(v.layout.borders, s.layout.borders);
    assert.ok(Q.mixedGrids.validSpan(grid(v), v.blocks));
    assert.deepEqual(Q.quiltChecks.coverage(v, v.quilt.width, v.quilt.height),
      { minimumGap: 0, uncertain: false, hasOverlap: false });
    assert.deepEqual(v.order, v.pieces.map((p) => p.id));
    assert.equal(new Set(v.order).size, v.order.length);
    assert.deepEqual(fx.viewFile(JSON.parse(exportProjectFile(v))).pieces, v.pieces);
    return v;
  }

  test('feature block: the same sampler can be framed before or after placing the feature', () => {
    const border = state => preview(state, Q.piecedBorders.change(state, {
      style: 'sawtooth', width: 4, replace: true, fabricId: fx.cloth(state, 'Navy'),
      accentId: fx.cloth(state, 'Cream'), cornerId: fx.cloth(state, 'Mustard'),
    }, uid));
    const top = sampler(), entry = sample('pinwheel'), framed = border(top);
    assert.equal(Q.targetSize.grid(framed), null);
    assert.equal(Q.featureBlock.grid(framed), grid(framed));
    const first = check(framed, replace(framed, entry));
    const second = border(check(top, replace(top, entry)));
    const cuts = state => Q.production.build(state).fabrics.map(f => ({
      amount: f.amount, rows: f.rows.map(r => [r.recipe.key, r.count]).sort(),
    }));
    assert.deepEqual(cuts(first), cuts(second));
    assert.equal(Q.featureBlock.grid(first), null);
  });

  test('feature block: alternating plains can be displaced, then linked updates explain the span restriction', () => {
    const nine = Q.blockLibrary.stateOf(sample('nine-patch'));
    const state = preview(nine, Q.blocks.changeBlocks(nine, grid(nine).id, {
      across: 3, down: 3, layout: 'alternate', plainFabricId: nine.fabrics[0].id,
    }, uid));
    const edit = replace(state, sample('pinwheel'));
    const next = check(state, edit);
    assert.deepEqual(edit.displaced, ['Nine Patch', 'Plain block', 'Plain block', 'Nine Patch']);
    const copies = Q.gridEdits.linkedCopies(next, grid(next).block);
    assert.ok(!copies.ok && copies.message.includes('variation'));
    assert.deepEqual(Q.blockDraft.updateLinked(next, grid(next).block, {}, uid), copies);
  });

  test('feature block: rotating one corner patch stays centred at both first and offset anchors', () => {
    for (const index of [0, 4]) {
      const s = sampler(), e = replace(s, sample('ohio-star'), { index });
      const placed = preview(s, e);
      const square = placed.pieces.filter((p) => p.block?.id === e.blockId &&
        placed.shapes.find((shape) => shape.id === p.shapeId).type === 'square')
        .sort((a, b) => a.x + a.y - b.x - b.y).at(-1);
      const change = Q.quiltEdits.setRotation(placed, [square.id], 90);
      assert.ok(change.ok, change.message);
      const after = preview(placed, change).pieces.find((p) => p.id === square.id);
      assert.deepEqual([after.x, after.y, after.rotation], [square.x, square.y, 90]);
    }
  });

  test('feature block: disclose all four displaced designs and retain all five other linked cells', () => {
    const s = sampler(), before = exportProjectFile(s), entry = sample('pinwheel'), original = JSON.stringify(entry);
    const edit = replace(s, entry), v = check(s, edit);
    assert.deepEqual(edit.displaced, ['Churn Dash', 'Sawtooth Star', 'Log Cabin', 'Card Trick']);
    assert.deepEqual([edit.width, edit.height, edit.frame, edit.added.length], [26, 26, null, 8]);
    assert.deepEqual([v.pieces.length, Q.blockMath.placedBlocks(v).size], [115, 6]);
    assert.equal(grid(v).block, grid(s).block);
    assert.equal(grid(v).cells[0].block, edit.blockId);
    for (const i of [1, 3, 4]) assert.deepEqual(grid(v).cells[i], { kind: 'empty' });
    for (const i of [2, 5, 6, 7, 8]) assert.deepEqual(grid(v).cells[i], grid(s).cells[i]);
    const sash = grid(v).sashing;
    assert.equal(Object.keys(sash.own).length, 11);
    for (const [key, slot] of Object.entries(sash.own)) assert.deepEqual(slot, grid(s).sashing.own[key]);
    assert.equal(exportProjectFile(s), before);
    assert.equal(JSON.stringify(entry), original);
  });

  test('feature block: a 24″ Ohio Star and its four frame strips become one finished 26″ placement', () => {
    const s = sampler(), frameFabricId = fx.cloth(s, 'Mustard');
    const edit = replace(s, sample('ohio-star'), { index: 4, inset: 1, frameFabricId });
    const v = check(s, edit), block = v.blocks.find((b) => b.id === edit.blockId);
    assert.deepEqual(edit.frame, { x: 1, y: 1 });
    assert.deepEqual(block.parts.slice(-4).map((p) => [p.id, p.x, p.y, p.rotation, p.fabricId]), [
      ['frame_left', 0.5, 13, 90, frameFabricId], ['frame_right', 25.5, 13, 90, frameFabricId],
      ['frame_top', 13, 0.5, 0, frameFabricId], ['frame_bottom', 13, 25.5, 0, frameFabricId],
    ]);
    assert.ok(block.parts.slice(0, -4).every((p) => p.scale === 2));
    assert.equal(block.parts.length, 25);
  });

  test('feature block: a saved turned design fits a rectangle with side strips and no distortion', () => {
    const entry = sample('pinwheel');
    entry.copy = { rotation: 90, flipX: -1, flipY: 1 };
    const [saved] = Q.blockLibrary.fromFile(Q.blockLibrary.toFile(entry));
    const s = sampler(), edit = replace(s, saved, { down: 1, frameFabricId: fx.cloth(s, 'Navy') });
    const v = check(s, edit), feature = v.blocks.find((b) => b.id === edit.blockId);
    assert.deepEqual([edit.width, edit.height, edit.frame], [26, 12, { x: 7, y: 0 }]);
    assert.deepEqual(grid(v).cells[0].copy, { rotation: 0, flipX: 1, flipY: 1 });
    assert.ok(feature.parts.slice(0, 8).every((p) => p.scale === 1.2 && p.flipX === -1));
    assert.equal(feature.parts.length, 10);
    const bare = fx.sampler(), plain = replace(bare, saved);
    assert.deepEqual(grid(check(bare, plain)).cells[0].copy, saved.copy);
    assert.equal(plain.width, 24);
  });

  test('feature block: split full bands around the feature, keeping custom fabrics at each intersection', () => {
    const base = sampler(), g = grid(base);
    const strips = preview(base, Q.borders.changeSashing(base, g.id, { cornerstones: false }, uid));
    const file = JSON.parse(exportProjectFile(strips)), fabric = fx.cloth(base, 'Terracotta');
    grid(file).sashing.own['a:r0'].fabricId = fabric;
    const s = fx.viewFile(file), change = replace(s, sample('pinwheel'));
    const result = check(s, change), sash = grid(result).sashing;
    assert.ok(change.line.includes('cornerstones'));
    assert.equal(sash.cornerstones, true);
    for (const k of ['a:r0:c2', 'k:r0:c1']) assert.equal(sash.own[k].fabricId, fabric);
    assert.equal(sash.cornerFabric, grid(s).sashing.fabric);
    assert.ok(!result.order.includes(grid(s).sashing.own['a:r0'].id));
  });

  test('feature block: refuse overhangs, invalid frames, damaged entries and another span', () => {
    const s = sampler(), entry = sample('pinwheel'), before = exportProjectFile(s);
    for (const opts of [{ index: -1 }, { index: 2 }, { index: 6 }, { across: 0.5 }, { across: 1, down: 1 },
      { inset: 13 }, { inset: -1 }, { inset: Infinity }, { entry: null }]) assert.ok(!replace(s, entry, opts).ok);
    const already = preview(s, replace(s, entry));
    assert.ok(!replace(already, entry).ok);
    entry.clipboard.fabrics.length = 0;
    assert.ok(!replace(s, entry).ok);
    assert.equal(exportProjectFile(s), before);
  });

  test('feature block: one undo restores the nine original linked placements and all strips', async () => {
    const { state } = Q.store;
    Q.store.importProjectFile(exportProjectFile(sampler()));
    try {
      const before = exportProjectFile(state);
      assert.deepEqual(Q.quiltEdits.applyChange(replace(state, sample('pinwheel'))), { applied: true });
      assert.equal(Q.blockMath.placedBlocks(state).size, 6);
      assert.deepEqual(Q.store.undo(), { applied: true });
      assert.equal(exportProjectFile(state), before);
      assert.equal(Q.store.canUndo(), false);
    } finally {
      await Q.store.saveNow();
    }
  });
})();
