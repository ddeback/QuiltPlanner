/* Native feature spans and their surrounding sashing. */
(function () {
  'use strict';

  const { coveredBySpan, sashing, cellOfBox } = Q.laying;
  const { validSpan } = Q.mixedGrids;
  const gridOf = (state) => state.layout.centre.grids[0];
  const file = state => JSON.parse(Q.store.exportProjectFile(state));

  // The 26″ feature uses two parts with different ids from a regular copy.
  // Write the tree directly to check reading independently of the editor.
  function fixture(span = { index: 0, across: 2, down: 2 }, gap = 2) {
    const w = span.across * (12 + gap) - gap, h = span.down * (12 + gap) - gap;
    const small = fx.shape('square', { size: 12 }, 'square');
    const large = fx.shape('rectangle', { w, h: h / 2 }, 'half');
    const blocks = [
      { id: 'small', name: 'Small', width: 12, height: 12, parts: [fx.at(small, 0, 0, { id: 's' })] },
      { id: 'large', name: 'Large', width: w, height: h, parts: [
        fx.at(large, 0, 0, { id: 'a' }), fx.at(large, 0, h / 2, { id: 'b' }),
      ] },
    ];
    const copy = { rotation: 0, flipX: 1, flipY: 1 };
    const cells = fx.many(9, (i) => ({ kind: 'linked', block: 'small', copy, ids: { s: 'small' + i } }));
    for (let row = 0; row < span.down; row++)
      for (let col = 0; col < span.across; col++) cells[span.index + row * 3 + col] = { kind: 'empty' };
    cells[span.index] = { kind: 'linked', copy: { ...copy, flipX: -1 }, block: 'large', ids: { a: 'upper', b: 'lower' } };
    const grid = { id: 'parent', left: 0, top: 0, block: 'small', arrangement: 'straight', across: 3, down: 3, cells, span,
      plainFabric: null, triangles: null, sashing: gap ? { width: gap, cornerstones: true, fabric: null, cornerFabric: null, own: {} } : null };
    for (const [i, { key }] of sashing(grid, 12, 12).entries()) grid.sashing.own[key] = { id: 'sash' + i };
    const side = 36 + 2 * gap, { layout } = Q.layout.emptyTree(side, side);
    layout.centre.grids = [grid];
    const tree = { blocks, layout, order: Q.layout.gridIds(grid).reverse() };
    const { shapes, pieces } = Q.layout.view(tree, [small, large]);
    return { ...fx.state({ shapes, pieces, quilt: { width: side, height: side } }), ...tree };
  }

  test('feature layout: the feature absorbs four short strips and a cornerstone and leaves its neighbours intact', () => {
    const state = fixture(), grid = gridOf(state), places = Q.layout.placesOf(grid, state.blocks[0]);
    assert.ok(validSpan(grid, state.blocks));
    assert.deepEqual([places.length, places[0].w, places[0].h], [9, 26, 26]);
    assert.deepEqual(places.filter((p) => coveredBySpan(grid, p.index)).map((p) => p.index), [1, 3, 4]);
    assert.deepEqual(Object.keys(grid.sashing.own), ['u:r0:c1', 'u:r1:c1', 'u:r2:c0', 'u:r2:c1',
      'a:r0:c2', 'a:r1:c0', 'a:r1:c1', 'a:r1:c2', 'k:r0:c1', 'k:r1:c0', 'k:r1:c1']);
    assert.deepEqual(state.pieces.filter((p) => p.block?.id === 'large').map((p) => [p.id, p.x, p.y]),
      [['lower', 13, 19.5], ['upper', 13, 6.5]]);
    assert.deepEqual(Q.quiltChecks.coverage(state, 40, 40), { minimumGap: 0, hasOverlap: false, uncertain: false });
    const locate = (x, y) => cellOfBox(grid, places, { minX: x, minY: y, maxX: x + 1, maxY: y + 1 });
    assert.deepEqual([locate(12, 12), locate(18, 20), locate(28, 14), locate(26, 19)], [0, 0, 5, null]);
  });

  test('feature layout: square, rectangular, offset and unsashed spans round-trip with the same part and strip ids', () => {
    for (const [index, across, down, gap] of [[0, 2, 2, 2], [4, 2, 2, 2], [1, 1, 3, 1.25], [3, 3, 1, 0], [0, 3, 3, 2]]) {
      const span = { index, across, down };
      const state = fixture(span, gap), data = file(state), [parent] = data.layout.centre.grids;
      assert.deepEqual(parent.span, span);
      assert.equal(Q.layout.unbackedCount(data), 0);
      assert.equal(Q.layout.unbackedCount(state), 0);
      assert.equal(parent.cells[index].block, 'large');
      const child = Q.layout.placesOf(gridOf(state), state.blocks[0])[index];
      assert.deepEqual([child.left, child.top], [index % 3 * (12 + gap), Math.floor(index / 3) * (12 + gap)]);
      const reopened = fx.viewFile(data);
      assert.deepEqual(reopened.layout, state.layout);
      assert.deepEqual(reopened.order, state.order);
      assert.deepEqual(reopened.pieces, state.pieces);
      assert.equal(reopened.layout.centre.grids.length, 1);
      const current = JSON.parse(Q.store.exportProjectFile(reopened));
      assert.equal(current.layout.centre.grids.length, 1);
      assert.equal(gridOf(current).cells[index].block, 'large');
      assert.deepEqual(fx.viewFile(current).pieces, state.pieces);
    }
  });

  test('feature layout: reject stale anchors and occupied span positions instead of losing a patch', () => {
    for (const damage of [
      g => { g.span.index = 2; },
      g => { g.span.down = 0; },
      g => { delete g.span; },
      g => { g.cells[4] = { kind: 'plain', plain: { id: 'occupied' } }; },
      g => { g.cells[0].block = 'missing'; },
      (g, data) => { data.blocks[1].width -= 0.001; },
    ]) {
      const data = file(fixture());
      damage(gridOf(data), data);
      assert.ok(!Q.layoutChecks.readTree(data, data.shapes, { ...Q.store.NO_REPAIRS }).ok);
    }
  });

  test('feature layout: reject an edit that would change the frame under a linked span', () => {
    const state = fixture(), grid = gridOf(state);
    assert.ok(!validSpan(grid, state.blocks.slice(1)));
    assert.ok(!validSpan(grid, state.blocks.slice(0, 1)));
    assert.ok(!validSpan({ ...grid, sashing: { ...grid.sashing, cornerstones: false } }, state.blocks));
    assert.ok(!validSpan({ ...grid, sashing: { ...grid.sashing, width: 1 } }, state.blocks));
    assert.ok(!validSpan({ ...grid, cells: grid.cells.map((c, i) => i === 4 ? grid.cells[2] : c) }, state.blocks));
    assert.ok(!validSpan({ ...grid, cells: grid.cells.map((c, i) => i === 0 ? { kind: 'empty' } : c) }, state.blocks));
  });

  const sample = slug => fx.sampleBlocks().find(b => b.slug === slug);
  const anchor = state => gridOf(state).cells[0];
  const definition = state => state.blocks.find(b => b.id === anchor(state).block);
  const resize = (state, width) => fx.viewFile(file(Q.editCore.preview(state, Q.resizeDesign.resize(state, width))));

  function fitted(state, entry, options = {}) {
    const change = Q.featureBlock.change(state, {
      index: 0, across: 2, down: 2, entry, inset: 1, frameFabricId: state.fabrics[0].id, ...options,
    }, Q.store.uid);
    assert.ok(change.ok, change.message);
    return Q.editCore.preview(state, change);
  }

  function savedFeature(state) {
    const entry = Q.blockLibrary.fromSelection(state, Object.values(anchor(state).ids), 'Framed block');
    return Q.blockLibrary.fromFile(Q.blockLibrary.toFile(entry))[0];
  }

  test('feature precision: a fitted Nine Patch retains thirds and its chart when doubled and returned', () => {
    let state = fitted(fx.framedSampler(true), sample('nine-patch'), { inset: 0 });
    for (const width of [48, 96, 48]) {
      if (width !== state.quilt.width) state = resize(state, width);
      const block = definition(state);
      assert.near(block.parts[0].x, block.width / 6);
      assert.equal(Q.draftUnits.read(block, state.shapes).cells.length, 9);
      assert.equal(Q.production.build(state).sewnSize.status, 'verified');
    }
  });

  test.each('feature construction: a saved, mirrored core keeps its original units inside a second frame',
    ['pinwheel', 'nine-patch', 'sawtooth-star', 'card-trick'].map(label => ({ label })), ({ label }) => {
      const entry = sample(label), plan = entry.clipboard.blocks[0].construction;
      const sampler = fx.framedSampler(true);
      const once = fx.viewFile(file(fitted(sampler, entry)));
      const original = savedFeature(once), before = Q.blockLibrary.toFile(original);
      const copy = { rotation: 90, flipX: -1, flipY: 1 };
      const nested = fitted(sampler, { ...original, copy }, { across: 3, frameFabricId: sampler.fabrics[1].id });
      assert.equal(Q.blockLibrary.toFile(original), before);
      const standalone = Q.blockLibrary.stateOf(savedFeature(nested));
      const larger = resize(standalone, 80), restored = resize(resize(larger, 57.125), 40);
      for (const state of [once, nested, standalone, larger, restored]) {
        const block = definition(state), { core, layers } = Q.blockMath.frameOf(block, state.shapes);
        assert.deepEqual(core.construction, plan);
        assert.equal(layers.length, state === once ? 1 : 2);
        const membership = Q.unitMembership(state), { ids } = anchor(state);
        for (const unit of plan.units) {
          const group = membership.get(ids[unit.partIds[0]]);
          assert.ok(group);
          for (const partId of unit.partIds) assert.equal(membership.get(ids[partId]), group);
          if (unit.type !== 'patch') assert.deepEqual(group.unit, unit);
        }
        const guide = Q.production.build(state);
        assert.equal(guide.sewnSize.status, 'verified');
        const page = Q.assemblyViews.html(state, guide);
        assert.ok(page.includes('Piece the inner block'));
        if (plan.across) {
          assert.equal(Q.draftUnits.read(core, state.shapes).cells.length, plan.units.length);
          assert.ok(page.includes('· 1 inner block'));
          if (state !== once) assert.ok(page.includes('Mirror this chart from left to right') &&
            page.includes('Turn the inner block 90° clockwise'));
        }
        if (state !== once) {
          assert.deepEqual(layers.map(l => l.endsFirst), [true, false]);
          const { rotation, flipX, flipY } = block.construction.core;
          assert.deepEqual({ rotation, flipX, flipY }, copy);
          assert.deepEqual(layers.map(l => l.parts.left.fabricId), sampler.fabrics.slice(0, 2).map(f => f.id));
        }
      }
      const purchases = state => Q.production.build(state).fabrics.map(f => [
        f.name, f.amount, f.rows.map(r => [r.count, r.recipe.key]).sort(),
      ]);
      assert.deepEqual(purchases(restored), purchases(standalone));
    });

  test('feature construction: strip roles survive arbitrary names and a freeform core stays freeform', () => {
    const entry = sample('nine-patch');
    delete entry.clipboard.blocks[0].construction;
    const data = file(fitted(fx.framedSampler(true), entry));
    const { parts, construction: { layers } } = definition(data);
    const [layer] = layers, { ids } = anchor(data);
    const strip = parts.find(p => p.id === layer.left);
    ids.binding = ids[strip.id];
    delete ids[strip.id];
    strip.id = 'binding';
    layer.left = strip.id;
    const standalone = Q.blockLibrary.stateOf(savedFeature(fx.viewFile(data)));
    const frame = Q.blockMath.frameOf(definition(standalone), standalone.shapes);
    assert.equal(frame.layers[0].parts.left.id, 'binding');
    assert.equal(frame.core.construction, undefined);
    // The copy owns the freeform pieces without inventing any inner units.
    const membership = Q.unitMembership(standalone), cell = anchor(standalone);
    for (const part of frame.core.parts) assert.equal(membership.get(cell.ids[part.id]), cell);
    assert.ok(Q.assemblyViews.html(standalone).includes('Piece the inner block'));
  });

  test('feature construction: reject a stale core, missing strips, changed order and ambiguous membership', () => {
    const state = fitted(fx.framedSampler(true), sample('pinwheel'));
    for (const corrupt of [
      ({ core }) => { core.partIds.pop(); },
      ({ core }) => { core.partIds[0] = core.partIds[1]; },
      ({ core }) => { core.rotation = 45; },
      ({ core }) => { core.flipX = 0; },
      ({ core }) => { core.construction.units.reverse(); },
      ({ core, layers }) => { core.construction.units[0].partIds[0] = layers[0].left; },
      ({ layers }) => { layers[0].left = layers[0].right; },
      ({ layers }) => { delete layers[0].bottom; },
      ({ layers }) => { layers[0].endsFirst = true; },
      ({ layers }) => { layers.push(layers[0]); },
    ]) {
      const data = file(state);
      corrupt(definition(data).construction);
      assert.ok(!Q.layoutChecks.readTree(data, data.shapes, { ...Q.store.NO_REPAIRS }).ok);
    }
  });

  test('feature construction: a local core is independent, including through undo and redo', async () => {
    const { state } = Q.store;
    Q.store.importProjectFile(Q.store.exportProjectFile(fx.framedSampler(true)));
    try {
      const source = state.blocks.find(b => b.name === 'Nine Patch');
      const original = structuredClone(source);
      const change = Q.featureBlock.change(state, {
        entry: source.id, index: 0, across: 2, down: 2, inset: 1, frameFabricId: state.fabrics[0].id,
      }, Q.store.uid);
      assert.deepEqual(Q.quiltEdits.applyChange(change), { applied: true });
      const saved = file(state), part = definition(state).parts[0];
      const other = state.fabrics.find(f => f.id !== part.fabricId);
      assert.deepEqual(Q.quiltEdits.applyChange(Q.quiltEdits.assignFabric(state, [anchor(state).ids[part.id]], other.id)),
        { applied: true });
      assert.equal(definition(state).parts[0].fabricId, other.id);
      assert.deepEqual(state.blocks.find(b => b.id === source.id), original);
      assert.deepEqual(Q.store.undo(), { applied: true });
      assert.deepEqual(file(state), saved);
      assert.deepEqual(Q.store.undo(), { applied: true });
      assert.deepEqual(Q.store.redo(), { applied: true });
      assert.deepEqual(file(state), saved);
      assert.deepEqual(definition(state).construction.core.construction, original.construction);
    } finally {
      await Q.store.saveNow();
    }
  });
})();
