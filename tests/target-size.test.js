/* Solve from finished dimensions, preview using ordinary edits, commit once. */
(function () {
  'use strict';

  const { options, change, grid } = Q.targetSize;
  const { preview } = Q.editCore;
  const { uid, exportProjectFile } = Q.store;
  const sampler = () => fx.framedSampler(true);
  const size = (s) => [s.quilt.width, s.quilt.height];
  const apply = (s, spec, fabrics = {}) => {
    const edit = change(s, spec, fabrics, uid);
    assert.ok(edit.ok, edit.message);
    const next = preview(s, edit);
    assert.deepEqual(size(next), [spec.targetWidth, spec.targetHeight]);
    return next;
  };

  test('target size: keep nine 12″ blocks and rank current sashing and plain borders first', () => {
    const s = sampler(), original = exportProjectFile(s);
    const specs = options(s, { width: 48, height: 48 });
    assert.deepEqual(specs.slice(0, 2).map((p) => [p.gap, p.width, p.endWidth]), [[2, 4, 4], [0, 6, 6]]);
    assert.ok(specs.every((p) => p.across === 3 && p.down === 3 && !p.added && !p.removed));
    assert.ok(change(s, specs[0], {}, uid).unchanged);
    const next = apply(s, specs[1]);
    assert.equal(grid(next).sashing, null);
    assert.equal(next.layout.centre.width, 36);
    assert.deepEqual(next.layout.borders[0].own, s.layout.borders[0].own);
    assert.deepEqual(grid(next).cells, grid(s).cells);
    assert.deepEqual(next.blocks, s.blocks);
    assert.equal(exportProjectFile(s), original);
  });

  test('target size: join adjacent grids, add fabrics and use separate end widths on eighth-inch marks', () => {
    const s = fx.sampler(), original = exportProjectFile(s);
    const specs = options(s, { width: 48.25, height: 52.75 });
    assert.deepEqual(specs.slice(0, 2).map((p) => [p.gap, p.width, p.endWidth]), [[0, 6.125, 8.375], [2, 4.125, 6.375]]);
    const borderFabricId = fx.cloth(s, 'Navy'), sashFabricId = fx.cloth(s, 'Cream');
    const next = apply(s, specs[1], { borderFabricId, sashFabricId });
    assert.deepEqual([next.layout.centre.grids.length, next.layout.borders[0].fabric, grid(next).sashing.fabric], [1, borderFabricId, sashFabricId]);
    assert.equal(next.quilt.snapStep, 0.125);
    assert.deepEqual(next.blocks, s.blocks);
    assert.equal(exportProjectFile(s), original);
    const saved = fx.viewFile(JSON.parse(exportProjectFile(next)));
    assert.deepEqual(saved.layout, next.layout);
  });

  test('target size: changing counts is opt-in and keeps each surviving copy in its row and column', () => {
    const s = sampler();
    assert.deepEqual(options(s, { width: 24, height: 36 }), []);
    const [smaller] = options(s, { width: 24, height: 36, keepBlocks: false });
    assert.deepEqual([smaller.across, smaller.down, smaller.removed, smaller.added, smaller.width], [2, 3, 3, 0, 0]);
    const cut = apply(s, smaller);
    assert.deepEqual(cut.layout.borders, []);
    assert.deepEqual(grid(cut).cells, [0, 1, 3, 4, 6, 7].map((i) => grid(s).cells[i]));
    const more = options(s, { width: 48, height: 60, keepBlocks: false }).find((p) => p.down === 4 && p.gap === 2);
    assert.deepEqual([more.added, more.removed], [3, 0]);
    const grown = apply(s, more);
    assert.deepEqual(grid(grown).cells.slice(0, 9), grid(s).cells);
    assert.ok(grid(grown).cells.slice(9).every((c) => c.kind === 'linked' && c.block === grid(grown).block));
    assert.equal(new Set(grown.order).size, grown.pieces.length);
  });

  test('target size: preserve inner borders, strip overrides, cornerstones and print placement', () => {
    const base = sampler(), file = JSON.parse(exportProjectFile(base));
    const { sashing } = file.layout.centre.grids[0];
    sashing.own['u:r0:c0'].fabricId = fx.cloth(base, 'Mustard');
    const source = fx.viewFile(file);
    const layer = Q.borders.addBorder(source, { width: 2, mitred: true, fabricId: fx.cloth(base, 'Cream') }, uid);
    const saved = JSON.parse(exportProjectFile(preview(source, layer)));
    saved.layout.borders[1].own.left.fill = { rotation: 30 };
    const s = fx.viewFile(saved);
    const spec = options(s, { width: 53, height: 55 }).find((p) => p.gap === 1.5);
    assert.deepEqual([spec.width, spec.endWidth, spec.butted], [3, 4, true]);
    const next = apply(s, spec);
    assert.deepEqual(next.layout.borders[0], s.layout.borders[0]);
    assert.deepEqual(next.layout.borders[1].own, s.layout.borders[1].own);
    assert.ok(!next.layout.borders[1].mitred);
    assert.deepEqual(grid(next).sashing.own, grid(s).sashing.own);
    assert.equal(grid(next).sashing.cornerFabric, grid(s).sashing.cornerFabric);
  });

  test('target size: shrink the frame first near the canvas limit and reject invalid or stale proposals', () => {
    const single = Q.blockLibrary.stateOf(Q.squareCubes.blocks()[0]);
    const long = preview(single, Q.blocks.changeBlocks(single, grid(single).id, { across: 30, down: 1 }, uid));
    const framed = preview(long, Q.borders.addBorder(long, { width: 20 }, uid));
    const spec = options(framed, { width: 400, height: 24, keepBlocks: false }).find((p) => p.across === 31 && p.gap === 0);
    assert.ok(spec);
    assert.equal(grid(apply(framed, spec)).across, 31);
    for (const width of [0, 48.1, NaN, Infinity, 401]) assert.deepEqual(options(single, { width, height: 48 }), []);
    assert.ok(!change(single, spec, {}, uid).ok);
    assert.ok(!change(single, { ...spec, down: 100 }, {}, uid).ok);
    const partial = preview(framed, Q.quiltEdits.removePieces(framed, Object.values(grid(framed).cells[0].ids)));
    assert.equal(grid(partial), null);
    assert.deepEqual(options(partial, { width: 400, height: 52 }), []);
  });

  test('target size: trade sashing for more columns in either direction near the canvas limit', () => {
    const single = Q.blockLibrary.stateOf(fx.sampleBlocks().find(b => b.slug === 'nine-patch'));
    const row = preview(single, Q.blocks.changeBlocks(single, grid(single).id, { across: 25, down: 1 }, uid));
    const start = preview(row, Q.borders.addSashing(row, { width: 4 }, uid));
    // Fitting 28 columns with the original 4″ strips would exceed 400″.
    const moreColumns = apply(start, { across: 28, down: 1, gap: 2, width: 0, targetWidth: 390, targetHeight: 12 });
    const restored = apply(moreColumns, { across: 25, down: 1, gap: 4, width: 0, targetWidth: 396, targetHeight: 12 });
    assert.deepEqual(grid(restored), grid(start));
    assert.deepEqual(restored.order, start.order);
  });

  test('target size: Apply rechecks counts, strip widths and patch capacity before making pieces', () => {
    const single = Q.blockLibrary.stateOf(Q.squareCubes.blocks()[0]);
    const spec = { across: 1, down: 1, gap: 0, width: 0 };
    let issued = 0;
    for (const [fields, message] of [
      [{ gap: 2 }, 'valid block counts'],
      [{ endWidth: 1 }, 'valid block counts'],
      [{ added: 1 }, 'grid has changed'],
      [{ removed: 1 }, 'grid has changed'],
      [{ targetHeight: 13 }, 'grid has changed'],
      [{ across: 10, down: 10 }, 'too many patches'],
    ]) {
      const edit = change(single, { ...spec, ...fields }, {}, (kind) => kind + '_' + (++issued));
      assert.ok(!edit.ok && edit.message.includes(message), edit.message);
    }
    assert.equal(issued, 0);
  });

  test('target size: find a three-quarter inch sash when no preset fits four sewn blocks', () => {
    const single = Q.blockLibrary.stateOf(fx.sampleBlocks().find(b => b.slug === 'nine-patch'));
    const state = preview(single, Q.blocks.changeBlocks(single, grid(single).id, { across: 2, down: 2 }, uid));
    const [fit] = options(state, { width: 24.75, height: 24.75 });
    assert.deepEqual([fit.across, fit.down, fit.gap, fit.width], [2, 2, 0.75, 0]);
    assert.deepEqual(size(apply(state, fit)), [24.75, 24.75]);
  });

  test('target size: removing the last border must still give the requested sewn size', () => {
    const block = Q.blockDraft.entry({
      name: 'Grid', size: 12, across: 2,
      cells: Array.from({ length: 4 }, (_, i) => ({ type: 'square', rotation: 0, primary: i % 2 ? 'a' : 'b' })),
      fabrics: [{ id: 'a', kind: 'color', name: 'Ink', color: '#123456' },
                { id: 'b', kind: 'color', name: 'Rose', color: '#ff0000' }]
    });
    const single = Q.blockLibrary.stateOf(block);
    const four = preview(single, Q.blocks.changeBlocks(single, grid(single).id, { across: 2, down: 2 }, uid));
    const resized = preview(four, Q.resizeDesign.resize(four, 24.25));
    const framed = preview(resized, Q.borders.addBorder(resized, { width: 2, fabricId: resized.fabrics[0].id }, uid));
    const spec = { across: 2, down: 2, gap: 0, width: 0, targetWidth: 24.25, targetHeight: 24.25 };
    for (const seamAllowance of [0.125, 0.25, 0.375, 0.5]) {
      const s = { ...framed, quilt: { ...framed.quilt, seamAllowance } };
      const { choices, message } = Q.targetSize.find(s, { width: 24.25, height: 24.25 });
      assert.deepEqual(choices, []);
      assert.ok(message.includes('24½″ × 24½″'));
      const edit = change(s, spec, {}, uid);
      assert.ok(!edit.ok && edit.message === message);
      const fit = options(s, { width: 26.25, height: 26.25 }).find((p) => p.width === 1 && !p.gap);
      assert.deepEqual(size(apply(s, fit)), [26.25, 26.25]);
    }
  });

  test('target size: flying geese expose the same short Sawtooth Star edges in all three cutting modes', () => {
    const star = Q.blockLibrary.stateOf(fx.sampleBlocks().find(b => b.slug === 'sawtooth-star'));
    const stars = preview(star, Q.blocks.changeBlocks(star, grid(star).id, { across: 13, down: 13 }, uid));
    const short = preview(stars, Q.resizeDesign.resize(stars, 78.125));
    const exact = preview(stars, Q.resizeDesign.resize(stars, 78));
    const spec = { across: 13, down: 13, gap: 0, width: 2, targetWidth: 82.125, targetHeight: 82.125 };
    // Each edge repeats 1½″ + 3″ + 1½″. The 13 sewn blocks finish at 78″.
    for (const triangles of ['cut', 'sew', 'sewAndTrim']) {
      const method = s => ({ ...s, quilt: { ...s.quilt, seamAllowance: 0.25, sewing: { triangles } } });
      const state = method(short);
      const { choices, message } = Q.targetSize.find(state, { width: 82.125, height: 82.125 });
      assert.deepEqual(choices, [], triangles);
      assert.ok(message.includes('78½″ unfinished (target 78⅝″)'), message);
      assert.ok(message.includes('top edge') && message.includes('left edge'), message);
      const edit = change(state, spec, {}, uid);
      assert.ok(!edit.ok && edit.message === message, edit.message);
      const fit = options(method(exact), { width: 82, height: 82 });
      assert.ok(fit.some(p => !p.gap && p.width === 2 && p.endWidth === 2), triangles);
    }
  });

  test.each('target size: measure the triangles left outside sewing batches', [
    { label: 'half and two quarters', slug: 'card-trick', count: 9, finish: 54, units: 27 },
    { label: 'template and half', slug: 'pinwheel', count: 13, finish: 65, units: 26, print: 0 },
    { label: 'template and wings', slug: 'sawtooth-star', count: 13, finish: 78, units: 39, print: 0 },
    { label: 'template wings', slug: 'sawtooth-star', count: 13, finish: 78, units: 39, print: 1 },
  ], ({ slug, count, finish, units, print }) => {
    const single = Q.blockLibrary.stateOf(fx.sampleBlocks().find(b => b.slug === slug));
    const many = preview(single, Q.blocks.changeBlocks(single, grid(single).id, { across: count, down: count }, uid));
    const fabrics = many.fabrics.map((f, i) => i === print ? { ...f, directional: true } : f);
    const sized = width => ({ ...preview(many, Q.resizeDesign.resize(many, width)), fabrics });
    const short = sized(finish + 0.125), exact = sized(finish);
    const spec = side => ({ across: count, down: count, gap: 0, width: 2, targetWidth: side, targetHeight: side });
    const target = { width: finish + 4.125, height: finish + 4.125 };
    for (const triangles of ['cut', 'sew', 'sewAndTrim']) {
      const method = s => ({ ...s, quilt: { ...s.quilt, sewing: { triangles }, seamAllowance: 0.25 } });
      const state = method(short);
      const { choices, message } = Q.targetSize.find(state, target);
      assert.deepEqual(choices, [], triangles);
      assert.ok(message.includes(units + ' pieces to measure ' + finish + '½″ unfinished (target ' + finish + '⅝″)'), message);
      const edit = change(state, spec(target.width), {}, uid);
      assert.ok(!edit.ok && edit.message === message, edit.message);
      const guide = Q.cuttingPage.build(state);
      assert.equal(guide.sewnSize.status, 'mismatched');
      assert.equal(guide.sewnSize.edges.left.unfinished, finish + 0.5);
      assert.equal(guide.assembly.sewnSize, guide.sewnSize);
      assert.near(guide.assembly.grid.block.width, finish / count);
      assert.near(guide.assembly.grid.row.unfinishedWidth, finish + 0.5);
      assert.deepEqual(guide.finishing.box, { w: finish, h: finish });
      assert.ok(message.endsWith(guide.assembly.sizing.text));
      const bordered = preview(state, Q.borders.addBorder(state, { width: 2, fabricId: fabrics[0].id }, uid));
      const packet = Q.cuttingPage.build(bordered);
      assert.equal(packet.sewnSize.status, 'mismatched');
      assert.ok(packet.assembly.sizing.text.includes('⅛″ difference'));
      assert.ok(Q.assemblyViews.html(bordered, packet).includes(packet.assembly.sizing.text));

      const ok = method(exact), fit = spec(finish + 4);
      const next = apply(ok, fit, { borderFabricId: fabrics[0].id });
      const control = Q.cuttingPage.build(next);
      assert.equal(control.sewnSize.status, 'verified');
      assert.equal(control.assembly.grid.row.unfinishedWidth, finish + 0.5);
      assert.equal(control.assembly.borders[0].cuts[0].width, finish + 0.5);
      assert.deepEqual(control.finishing.box, { w: finish + 4, h: finish + 4 });
    }
    assert.ok(options(exact, { width: finish + 4, height: finish + 4 }).some(o => !o.gap && o.width === 2));
  });

  test('target size: unmeasured edges cannot certify an exact result', () => {
    const triangle = fx.shape('hst', { size: 4 });
    const loose = fx.design(fx.state({ quilt: { width: 4, height: 4 }, shapes: [triangle],
      fabrics: [fx.fabric('Ink', 'ink')], pieces: [fx.at(triangle, 0, 0, { fabricId: 'ink' })] }));
    const block = Q.blockLibrary.stateOf(Q.blockLibrary.fromSelection(loose, loose.order, 'Single triangle'));
    const fit = Q.productionCuts.analyze(block);
    assert.equal(fit.sewnSize.status, 'unmeasured');
    assert.ok(!fit.mismatch && !fit.measured);
    const { choices, message } = Q.targetSize.find(block, { width: 8, height: 8 });
    assert.deepEqual(choices, []);
    assert.equal(message, 'No exact fit. ' + fit.sewnSize.note);
    for (const state of [loose, block]) {
      const guide = Q.cuttingPage.build(state);
      for (const print of [true, false])
        assert.ok(Q.cuttingPage.guideHtml(guide, state, () => '', { print }).includes(fit.sewnSize.note));
    }
    const edit = change(block, { across: 1, down: 1, gap: 0, width: 2 }, {}, uid);
    assert.ok(!edit.ok && edit.message === message);
  });

  test('target size: reject short cube rows before and after adding unequal borders', () => {
    const single = Q.blockLibrary.stateOf(Q.squareCubes.blocks()[0]);
    const five = preview(single, Q.blocks.changeBlocks(single, grid(single).id, { across: 5, down: 5 }, uid));
    const resized = preview(five, Q.resizeDesign.resize(five, 60.125));
    const bordered = preview(resized, Q.borders.addBorder(resized, { width: 1, endWidth: 2 }, uid));
    const spec = { across: 5, down: 5, gap: 0, width: 1, endWidth: 2, targetWidth: 62.125, targetHeight: 64.125 };
    for (const base of [resized, bordered]) {
      const state = fx.viewFile(JSON.parse(exportProjectFile(base))), original = exportProjectFile(state);
      const { choices, message } = Q.targetSize.find(state, { width: 62.125, height: 64.125 });
      assert.deepEqual(choices, []);
      assert.ok(message.includes('No exact fit') && message.includes(base === resized ? '60½″' : '⅛″ difference'));
      const edit = change(state, spec, {}, uid);
      assert.ok(!edit.ok && edit.message === message);
      assert.equal(exportProjectFile(state), original);
    }
    const guide = Q.cuttingPage.build(bordered);
    assert.equal(guide.checks.filter(c => c.kind === 'edgeFit').length, 2);
    for (const print of [false, true]) {
      const page = Q.cuttingPage.guideHtml(guide, bordered, () => '', { print });
      assert.ok(page.includes('60⅝″ unfinished') && page.includes('60½″ (⅛″ difference)'));
    }
  });

  test('target size: test a newly framed candidate even when the current block has no complete run', () => {
    const square = fx.shape('square', { size: 2.004 });
    const loose = fx.design(fx.state({ quilt: { width: 2.004, height: 2.004 }, shapes: [square],
      fabrics: [fx.fabric('Ink', 'ink')], pieces: [fx.at(square, 0, 0, { fabricId: 'ink' })] }));
    const block = Q.blockLibrary.stateOf(Q.blockLibrary.fromSelection(loose, loose.order, 'Small repeat'));
    const target = { width: 10.016, height: 10.016, keepBlocks: false };
    const spec = { targetWidth: target.width, targetHeight: target.height, across: 4, down: 4, gap: 0, width: 1 };
    assert.ok(!Q.productionCuts.analyze(block).mismatch);
    assert.ok(!options(block, target).some(p => p.width === 1 && !p.gap));
    const edit = change(block, spec, {}, uid);
    assert.ok(!edit.ok && edit.message.includes('No exact fit'), edit.message);
  });

  test('target size: equal stock lengths can hide a mismatch after trimming', () => {
    const shapes = [1.004, 1.06, 2.064].map(w => fx.shape('rectangle', { w, h: 1.5 }));
    const pieces = [[0, 0], [1.004, 0], [0, 1.5]].map(([x, y], i) => fx.at(shapes[i], x, y, { fabricId: 'A' }));
    const state = fx.design(fx.state({ quilt: { width: 2.064, height: 3 }, shapes, pieces, fabrics: [fx.fabric('Ink', 'A')] }));
    // Both rows initially measure 2⅝″ unfinished. The first patch
    // snapped down to 1″ and cannot be trimmed up to match.
    const result = Q.productionCuts.analyze(state);
    assert.equal(result.mismatch.kind, 'edgeFit');
    assert.ok(result.mismatch.text.includes('After trimming') && result.mismatch.text.includes('0.004″ difference'));
  });

  test('target size: a real trim resolves a pre-trim discrepancy', () => {
    const nine = Q.blockLibrary.stateOf(fx.sampleBlocks().find(b => b.slug === 'nine-patch'));
    const framed = preview(nine, Q.borders.addBorder(nine, { width: 2 }, uid));
    const resized = preview(framed, Q.resizeDesign.resize(framed, 18.5));
    const check = Q.productionCuts.analyze(resized);
    assert.ok(check.checks.some(c => c.text.includes('Before trimming')));
    assert.ok(!check.mismatch);
    const [fit] = options(resized, { width: 18.875, height: 18.875 });
    assert.deepEqual(size(apply(resized, fit)), [18.875, 18.875]);
  });

  test('target size: one undo restores the original grid, border, sashing and drawing order', async () => {
    const { state } = Q.store;
    Q.store.importProjectFile(exportProjectFile(sampler()));
    try {
      const before = exportProjectFile(state);
      const [spec] = options(state, { width: 24, height: 36, keepBlocks: false });
      const edit = change(state, spec, {}, uid);
      assert.equal(exportProjectFile(state), before);
      assert.deepEqual(Q.quiltEdits.applyChange(edit), { applied: true });
      assert.deepEqual(size(state), [24, 36]);
      assert.deepEqual(Q.store.undo(), { applied: true });
      assert.equal(exportProjectFile(state), before);
      assert.equal(Q.store.canUndo(), false);
    } finally {
      await Q.store.saveNow();
    }
  });
})();
