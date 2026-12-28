/* Linked border edits, including the measurements of the layers inside. */
(function () {
  'use strict';

  const { preview } = Q.editCore;
  const { uid, exportProjectFile } = Q.store;
  const { change, valid } = Q.piecedBorders;
  const sampler = () => fx.framedSampler(true);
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

  test('pieced border: exact repeats survive adding a fractional width and replacing a scaled plain border', () => {
    const base = sampler(), scaled = preview(base, Q.resizeDesign.resize(base, 49));
    for (const [s, replace, width, count] of [[base, false, 4 / 3, 36], [scaled, true, outer(scaled).width, 10]]) {
      const edit = change(s, { ...options(s), replace, width }, uid);
      assert.ok(edit.ok, edit.message);
      assert.deepEqual([edit.across, edit.down], [count, count]);
      const reopened = fx.viewFile(JSON.parse(exportProjectFile(preview(s, edit))));
      assert.equal(outer(reopened).width, width);
      assert.ok(valid(reopened.layout));
    }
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

  test('pieced border: proportional resizes keep every repeat, slot and fabric after reopening', () => {
    for (const style of ['sawtooth', 'geese', 'keys', 'checkerboard', 'diamond']) {
      const base = sampler(), opts = { ...options(base), style };
      const edit = change(base, opts, uid), original = preview(base, edit);
      let s = original;
      for (const width of [49, 53, 61.125, 72, 47, 48]) {
        const proposal = Q.resizeDesign.preview(s, width);
        assert.ok(proposal.ok, style + ' ' + width + '″ ' + proposal.message);
        const resized = preview(s, Q.resizeDesign.resize(s, width));
        s = fx.viewFile(JSON.parse(exportProjectFile(resized)));
        const b = outer(s), { centre } = s.layout;
        const fit = Q.borderPattern.describe(centre.width, centre.height, b.width, b.pattern);
        assert.deepEqual([proposal.width, proposal.height, s.quilt.width, s.quilt.height], [width, width, width, width]);
        assert.deepEqual([fit.ok, fit.across, fit.down, fit.count], [true, edit.across, edit.down, edit.count]);
        assert.near(b.width, width / 12);
        assert.deepEqual(b.own, outer(original).own);
        assert.deepEqual(s.order, original.order);
        assert.ok(change(s, { ...opts, width: b.width }, withoutIds).unchanged);
      }
    }
  });

  test('pieced border: a tiny resize in either direction gives the same recipes before and after reopening', () => {
    const base = sampler(), recipes = (s) => Q.productionCuts.analyze(s).cut.rows.map((row) => row.recipe);
    let s = preview(base, change(base, options(base), uid));
    for (const width of [48.0001, 48]) {
      const resized = preview(s, Q.resizeDesign.resize(s, width));
      const current = recipes(resized);
      s = fx.viewFile(JSON.parse(exportProjectFile(resized)));
      assert.deepEqual(current, recipes(s), width + '″');
      const patch = resized.pieces.find((piece) => piece.origin.kind === 'border');
      const shape = resized.shapes.find((item) => item.id === patch.shapeId);
      assert.equal(shape.params.size, outer(resized).width);
    }
  });

  test('pieced border: a checkerboard patch just larger than a cornerstone keeps its own cut and saved piece id', () => {
    const base = sampler(), checked = preview(base, change(base, { ...options(base), style: 'checkerboard' }, uid));
    const resized = preview(checked, Q.resizeDesign.resize(checked, 48.0001));
    const file = JSON.parse(exportProjectFile(resized));
    // Keep the cornerstones at 2″ alongside the slightly larger checkerboard squares.
    file.layout.centre.grids[0].sashing.width = 2;
    const patchId = file.layout.borders[0].own['top:0:0'].id;
    const opened = fx.viewFile(file), saved = JSON.parse(exportProjectFile(opened));
    assert.deepEqual(saved.order, file.order);
    assert.deepEqual(saved.shapes, file.shapes);
    for (const s of [opened, fx.viewFile(saved)]) {
      const patch = s.pieces.find((p) => p.id === patchId);
      assert.equal(s.shapes.find((shape) => shape.id === patch.shapeId).params.size, outer(s).width / 2);
      const row = Q.productionCuts.analyze(s).cut.rows.find((r) => r.pieceIds.includes(patchId));
      assert.equal(row.recipe.cutW, 2.625);
    }
  });

  test.each('pieced border: keep exact patch centres inside an unequal outer border and through unlink', [
    { label: 'sawtooth', x: 6, y: 2 }, { label: 'geese', x: 8, y: 2 },
    { label: 'checkerboard', x: 5, y: 1 }, { label: 'keys', x: 5, y: 2 },
    { label: 'diamond', x: 6, y: 2 },
  ], ({ label: style, x, y }) => {
    const base = sampler(), opts = { ...options(base), style };
    const pieced = preview(base, change(base, opts, uid));
    const nested = preview(pieced, Q.borders.addBorder(pieced, { width: 1.25, endWidth: 2.375, fabricId: opts.fabricId }, uid));
    const scaled = preview(nested, Q.resizeDesign.resize(nested, 53)), factor = 53 / 50.5;
    const id = scaled.layout.borders[0].own['top:0:0'].id;
    const { pose } = Q.layout.slotsByPiece(scaled).get(id);
    assert.pointsNear([pose.x, pose.y], [(x + 1.25) * factor, (y + 2.375) * factor], 1e-13);
    const free = preview(scaled, Q.borders.unlinkBorder(scaled, 0, uid));
    const reopened = fx.viewFile(JSON.parse(exportProjectFile(free)));
    const stored = reopened.layout.centre.pieces.find(p => p.id === id);
    assert.pointsNear([stored.x, stored.y], [x * factor, y * factor], 1e-13);
    const drawn = state => state.pieces.map(p => [p.id, p.x, p.y]);
    assert.deepEqual(drawn(reopened), drawn(scaled));
  });

  test('pieced border: unlink an inner border without rounding the enclosing repeat', () => {
    const base = sampler(), opts = { ...options(base), replace: false };
    const nested = preview(base, change(base, opts, uid));
    const sized = preview(nested, Q.resizeDesign.resize(nested, 53.125));
    const released = preview(sized, Q.borders.unlinkBorder(sized, 0, uid));
    const opened = fx.viewFile(JSON.parse(exportProjectFile(released)));
    assert.equal(opened.quilt.width, 53.125);
    assert.deepEqual(outer(opened), outer(sized));
    assert.deepEqual(opened.order, sized.order);
    assert.equal(Q.assemblyPlan.build(opened).borders[0].across, 12);
  });

  test('pieced border: sewing checks use the typed square size when an unlinked checkerboard is enlarged', () => {
    const base = Q.blockLibrary.stateOf(fx.sampleBlocks().find(e => e.slug === 'nine-patch'));
    const [fabricId, accentId] = base.fabrics.map(f => f.id);
    const bordered = preview(base, change(base, { style: 'checkerboard', width: 3, fabricId, accentId, cornerId: fabricId }, uid));
    const scaled = preview(bordered, Q.resizeDesign.resize(bordered, 20));
    const detached = preview(scaled, Q.borders.unlinkBorder(scaled, 0, uid));
    const loose = fx.viewFile(JSON.parse(exportProjectFile(detached)));
    // Each 5/3″ check scales to 25″. Scaling the drawing's 1.6667″ creates a false overlap.
    const large = preview(loose, Q.resizeDesign.resize(loose, 300));
    const { sewnSize } = Q.productionCuts.analyze(large);
    assert.equal(sewnSize.status, 'verified');
    for (const edge of Object.values(sewnSize.edges)) assert.near(edge.unfinished, 300.5);
  });

  test('pieced border: reuse a scaled width without rounding and limit only newly entered widths', () => {
    const base = sampler(), opts = options(base), first = preview(base, change(base, opts, uid));
    for (const side of [4, 49, 300]) {
      const sized = preview(first, Q.resizeDesign.resize(first, side));
      const width = outer(sized).width;
      const turned = preview(sized, change(sized, { ...opts, direction: 'counterclockwise', width }, withoutIds));
      assert.equal(outer(turned).width, width);
      const extra = change(sized, { ...opts, replace: false, width }, uid);
      if (side === 49) {
        assert.equal(extra.across, 12);
        assert.equal(outer(preview(sized, extra)).width, width);
      } else assert.ok(!extra.ok);
    }
  });

  test('pieced border: replace a scaled plain layer above a pattern at its existing width', () => {
    const base = sampler(), opts = options(base);
    const first = preview(base, change(base, opts, uid));
    const nested = preview(first, Q.borders.addBorder(first, { width: 4, fabricId: opts.fabricId }, uid));
    const scaled = preview(nested, Q.resizeDesign.resize(nested, 53));
    const width = outer(scaled).width;
    for (const replace of [true, false]) {
      const next = preview(scaled, change(scaled, { ...opts, width, replace }, uid));
      assert.equal(outer(next).width, width);
      assert.ok(valid(next.layout));
    }
  });

  test('pieced border: nested repeats on a rectangle scale together without allowing partial repeats', () => {
    const base = sampler(), rect = preview(base, Q.borders.changeBorder(base, 0, { endWidth: 6 }));
    const opts = { ...options(rect), replace: false };
    const inner = preview(rect, change(rect, opts, uid));
    const original = preview(inner, change(inner, { ...opts, style: 'keys' }, uid));
    const resized = Q.resizeDesign.resize(original, 57.125);
    assert.ok(resized.ok, resized.message);
    const raw = JSON.parse(exportProjectFile(preview(original, resized))), s = fx.viewFile(raw);
    assert.deepEqual([s.quilt.width, s.quilt.height], [57.125, Q.geo.round(68 * 57.125 / 64)]);
    assert.deepEqual(s.order, original.order);
    assert.deepEqual(Q.assemblyPlan.build(s).borders.slice(1).map((b) => [b.across, b.down]), [[12, 13], [28, 30]]);
    const restored = preview(s, Q.resizeDesign.resize(s, 64));
    assert.deepEqual(restored.layout.borders, original.layout.borders);
    assert.equal(restored.quilt.height, 68);
    raw.layout.borders[1].width += 0.000001;
    assert.ok(!valid(raw.layout));
    assert.ok(!Q.layoutChecks.readTree(raw, raw.shapes, { ...Q.store.NO_REPAIRS }).ok);
  });

  test('pieced border: refuse to shrink an inner strip below the width a file can keep', () => {
    const base = sampler(), framed = preview(base, change(base, { ...options(base), replace: false }, uid));
    const raw = JSON.parse(exportProjectFile(framed));
    raw.layout.borders[0].width = 0.0001;
    raw.layout.centre.width = raw.layout.centre.height = 47.9998;
    const s = fx.viewFile(raw);
    const refused = Q.resizeDesign.resize(s, 12);
    assert.ok(!refused.ok && refused.message.includes('too narrow'), refused.message);
    assert.deepEqual(Q.resizeDesign.preview(s, 12), refused);
  });

  test('pieced border: report the exact shortfall and refuse oversized repeats before allocating IDs', () => {
    const s = sampler(), opts = options(s);
    const bad = change(s, { ...opts, width: 3 }, withoutIds);
    assert.ok(!bad.ok && bad.message.includes('1″ left over') && bad.message.includes('Add 2″'), bad.message);
    for (const over of [{ width: 0 }, { width: 25 }, { style: 'plain' }, { direction: 'left' }])
      assert.ok(!change(s, { ...opts, ...over }, withoutIds).ok);
    const empty = fx.design(fx.state({ quilt: { width: 396, height: 396 } }));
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

  test('pieced border: edit the selected inner layer without invalidating or replacing the outer one', () => {
    const base = sampler(), opts = options(base);
    const middle = preview(base, change(base, opts, uid));
    const state = preview(middle, change(middle, { ...opts, style: 'keys', replace: false }, uid));
    const [inner, outside] = state.layout.borders;
    const selected = Q.quiltTools.selectionChange(state, [inner.own.topLeft.id]);
    assert.deepEqual(selected, { tool: 'changePiecedBorder', name: 'Inner border', node: 'border:0', label: 'Change pieced border…' });
    assert.deepEqual(Q.quiltTools.changeList(state).at(-2), selected);
    const repaint = change(state, { ...opts, index: 0, cornerId: opts.accentId }, withoutIds);
    assert.equal(repaint.layout, false);
    const result = preview(state, repaint);
    assert.deepEqual(result.order, state.order);
    assert.deepEqual(outer(result), outside);
    assert.equal(result.layout.borders[0].own.topLeft.fabricId, opts.accentId);
    const shifted = change(state, { ...opts, index: 0, width: 2 }, uid);
    assert.ok(!shifted.ok && shifted.message.includes('outer pieced border'));
    const replacement = preview(state, change(state, { ...opts, index: 0, style: 'diamond' }, uid));
    const reopened = fx.viewFile(JSON.parse(exportProjectFile(replacement)));
    assert.deepEqual(outer(reopened), outside);
    assert.deepEqual(reopened.pieces, replacement.pieces);
    assert.deepEqual(Q.quiltChecks.coverage(reopened, 56, 56), { minimumGap: 0, uncertain: false, hasOverlap: false });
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
