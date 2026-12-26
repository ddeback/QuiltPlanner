/* Linked border edits, including the measurements of the layers inside. */
(function () {
  'use strict';

  const { preview } = Q.editCore;
  const { uid, exportProjectFile } = Q.store;
  const { change, valid } = Q.piecedBorders;
  const sampler = () => Q.blockLayouts.framedSampler(fx.sampler(), true);
  const options = (s) => ({
    width: 4, style: 'sawtooth', direction: 'clockwise', replace: true,
    fabricId: fx.cloth(s, 'Navy'), accentId: fx.cloth(s, 'Cream'), cornerId: fx.cloth(s, 'Mustard'),
  });
  const outer = (s) => s.layout.borders.at(-1);
  const withoutIds = () => { throw new Error('A failed change or a recolour should not make IDs.'); };

  test('pieced border: replace four strips with 40 HST pairs and four separate corners in one layer', () => {
    const s = sampler(), before = exportProjectFile(s), opts = options(s);
    const edit = change(s, opts, uid);
    assert.ok(edit.ok, edit.message);
    const v = preview(s, edit), b = outer(v);
    assert.deepEqual([edit.across, edit.down, edit.pitch, edit.count], [10, 10, 4, 84]);
    assert.deepEqual([v.quilt.width, v.quilt.height, v.pieces.length, v.layout.borders.length], [48, 48, 259, 1]);
    assert.deepEqual(v.layout.centre, s.layout.centre);
    assert.deepEqual(v.order, s.order.slice(0, -4).concat(edit.added));
    for (const { id } of Object.values(outer(s).own)) assert.ok(!v.order.includes(id));
    assert.equal(b.fabric, opts.fabricId);
    assert.equal(b.own['top:0:1'].fabricId, opts.accentId);
    for (const key of ['topLeft', 'topRight', 'bottomLeft', 'bottomRight']) assert.equal(b.own[key].fabricId, opts.cornerId);
    assert.ok(valid(v.layout));
    assert.equal(exportProjectFile(s), before);
  });

  test('pieced border: save all five styles, turn the pattern, then change only the corner squares', () => {
    for (const style of ['sawtooth', 'geese', 'keys', 'checkerboard', 'diamond']) {
      const s = sampler(), opts = { ...options(s), style };
      const v = preview(s, change(s, opts, uid));
      const file = fx.viewFile(JSON.parse(exportProjectFile(v)));
      assert.deepEqual(file.layout.borders, v.layout.borders);
      assert.deepEqual(file.pieces, v.pieces);
      assert.ok(change(file, opts, withoutIds).unchanged);
      const reverse = { ...opts, direction: 'counterclockwise' };
      const turned = preview(file, change(file, reverse, withoutIds));
      const next = preview(turned, change(turned, { ...reverse, cornerId: null }, withoutIds));
      assert.deepEqual(next.order, v.order);
      assert.equal(outer(next).pattern.direction, reverse.direction);
      assert.deepEqual(next.pieces.slice(0, -4), turned.pieces.slice(0, -4));
      assert.ok(next.pieces.slice(-4).every((p) => p.fabricId === null));
    }
  });

  test('pieced border: report the exact shortfall and refuse oversized repeats before allocating IDs', () => {
    const s = sampler(), opts = options(s);
    const bad = change(s, { ...opts, width: 3 }, withoutIds);
    assert.ok(!bad.ok && bad.message.includes('1″ left over') && bad.message.includes('Add 2″'), bad.message);
    for (const over of [{ width: 0 }, { width: 25 }, { style: 'plain' }, { direction: 'left' }])
      assert.ok(!change(s, { ...opts, ...over }, withoutIds).ok);
    const empty = fx.v2(fx.state({ quilt: { width: 396, height: 396 } }));
    assert.ok(!change(empty, opts, withoutIds).ok);
    const tooMany = change(empty, { ...opts, width: 0.5, replace: false }, withoutIds);
    assert.ok(!tooMany.ok && tooMany.message.includes('5,000'), tooMany.message);
    const tooLarge = change(empty, { ...opts, replace: false }, withoutIds);
    assert.ok(!tooLarge.ok && tooLarge.message.includes('400'), tooLarge.message);
  });

  test('pieced border: check each side and each slot against the measured inner rectangle', () => {
    const base = sampler(), s = preview(base, Q.borders.changeBorder(base, 0, { endWidth: 6 }));
    const edit = change(s, { ...options(s), replace: false }, uid);
    assert.deepEqual([edit.across, edit.down], [12, 13]);
    const v = preview(s, edit), [inner, b] = v.layout.borders;
    assert.ok(valid(v.layout));
    const fits = (first, second) => valid({ ...v.layout, borders: [first, second] });
    // Swapping the axes preserves the total patch count, but not the slots.
    assert.ok(!fits({ ...inner, width: 6, endWidth: 4 }, b));
    assert.ok(!fits({ ...inner, width: 4.5 }, b));
    const { topLeft, ...missing } = b.own;
    for (const own of [missing, { ...missing, wrong: topLeft }, { ...b.own, topRight: topLeft }, { ...b.own, extra: topLeft }])
      assert.ok(!fits(inner, { ...b, own }));
    for (const flags of [{ mitred: true }, { diagonalJoin: true }, { endWidth: 6 }, { pattern: null }])
      assert.ok(!fits(inner, { ...b, ...flags }));
    const file = JSON.parse(exportProjectFile(v));
    file.layout.borders[0].width = 4.5;
    assert.ok(!Q.layoutChecks.readTree(file, file.shapes, { ...Q.store.NO_REPAIRS }).ok);
  });

  test('pieced border: preserve removal and unlinking but refuse a plain width change on a pattern', () => {
    const s = sampler(), v = preview(s, change(s, { ...options(s), style: 'diamond' }, uid));
    assert.ok(!Q.borders.changeBorder(v, 0, { width: 2 }).ok);
    const removed = preview(v, Q.borders.removeBorder(v, 0));
    assert.deepEqual(removed.pieces, preview(s, Q.borders.removeBorder(s, 0)).pieces);
    const free = preview(v, Q.borders.unlinkBorder(v, 0, uid));
    assert.equal(free.layout.borders.length, 0);
    const positions = (state) => state.pieces.map(({ id, x, y, rotation, scale, fabricId }) => [id, x, y, rotation, scale, fabricId]);
    assert.deepEqual(positions(free), positions(v));
    assert.deepEqual(Q.quiltChecks.coverage(free, 48, 48), { minimumGap: 0, uncertain: false, hasOverlap: false });
  });

  test('pieced border: refuse an inside change that breaks the repeat and undo back to the plain border', async () => {
    const { state } = Q.store;
    Q.store.importProjectFile(exportProjectFile(sampler()));
    try {
      const before = exportProjectFile(state);
      assert.deepEqual(Q.quiltEdits.applyChange(change(state, options(state), uid)), { applied: true });
      const pieced = exportProjectFile(state);
      const sash = state.layout.centre.grids[0];
      const edit = Q.borders.changeSashing(state, sash.id, { width: 1 }, uid);
      assert.ok(edit.ok);
      const refused = Q.quiltEdits.applyChange(edit);
      assert.ok(!refused.applied && refused.message.includes('pieced border'));
      assert.equal(exportProjectFile(state), pieced);
      assert.deepEqual(Q.store.undo(), { applied: true });
      assert.equal(exportProjectFile(state), before);
      assert.equal(Q.store.canUndo(), false);
    } finally {
      await Q.store.saveNow();
    }
  });
})();
