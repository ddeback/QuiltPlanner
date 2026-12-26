/* Block library placement suggestions and the sampler assembled from the real sample quilts. */
(function () {
  'use strict';

  const square = fx.shape('square', { size: 12 });
  const quilt = (positions) => fx.v2(fx.state({
    quilt: { width: 36, height: 24 }, shapes: [square],
    pieces: positions.map(([x, y]) => fx.at(square, x, y)),
  }));
  const next = (state) => Q.blockLayouts.nextSpace(state, 12, 12);

  test('block library: fill a row from the top left, wrap, then suggest growing the centre to the right', () => {
    const positions = [];
    for (const corner of [[0, 0], [12, 0], [24, 0], [0, 12], [12, 12], [24, 12]]) {
      assert.deepEqual(next(quilt(positions)), corner);
      positions.push(corner);
    }
    assert.deepEqual(next(quilt(positions)), [36, 0]);
  });

  test('block library: prefer an exact gap between existing patches, regardless of drawing order', () => {
    const state = quilt([[24, 0], [12, 12], [0, 0]]);
    assert.deepEqual(next(state), [12, 0]);
    assert.deepEqual(Q.blockLayouts.nextSpace(state, 12, 12.5), [36, 0], 'a taller block would cover the next row');
  });

  test('block library: the next space starts after the empty right edge of a linked block', () => {
    const nine = Q.blockLibrary.stateOf(Q.blockLibrary.samples().find((e) => e.slug === 'nine-patch'));
    const column = nine.pieces.filter((p) => p.x > 8).map((p) => p.id);
    const source = fx.applied(nine, Q.quiltEdits.removePieces(nine, column));
    const wider = fx.applied(source, Q.quiltEdits.canvasSize(source, { width: 24 }));
    assert.deepEqual(next(wider), [12, 0]);
    const duplicate = Q.quiltEdits.duplicate(wider, wider.order, Q.store.uid);
    assert.equal(duplicate.tree.layout.centre.grids[1].left, 12);
  });

  test('block library: top and left offsets start inside all borders', () => {
    let id = 0;
    const bordered = (state, width) => fx.applied(state,
      Q.borders.addBorder(state, { width, fabricId: null }, (prefix) => prefix + ++id));
    const state = bordered(bordered(quilt([[0, 0], [24, 0], [12, 0], [0, 12]]), 1.25), 2);
    assert.deepEqual([state.quilt.width, state.quilt.height], [42.5, 30.5]);
    assert.deepEqual(next(state), [12, 12]);
  });

  test('block library: the mixed sampler uses seven definitions for nine complete linked blocks without editing the open quilt', () => {
    const before = Q.store.exportProjectFile();
    const samples = Q.blockLibrary.samples(), original = JSON.stringify(samples);
    const { width, height, rows, state, clipboard } = Q.blockLayouts.sampler(samples);
    assert.equal(Q.store.exportProjectFile(), before);
    assert.equal(JSON.stringify(samples), original);
    assert.deepEqual([width, height, state.quilt.width, state.quilt.height], [36, 36, 36, 36]);
    assert.deepEqual(rows, [
      ['Churn Dash', 'Sawtooth Star', 'Ohio Star'],
      ['Log Cabin', 'Card Trick', "Hunter's Star"],
      ['Ohio Star', 'Nine Patch', 'Churn Dash'],
    ]);
    assert.deepEqual([state.blocks.length, state.pieces.length, clipboard.blocks.length, clipboard.pieces.length], [7, 159, 7, 159]);
    const placements = Q.blocks.placedBlocks(state);
    assert.equal(placements.size, 9);
    for (const { definition, pieces } of placements.values()) assert.ok(Q.blocks.isIntact(definition, pieces), definition.name);
    const byId = new Map(state.blocks.map((b) => [b.id, b.name]));
    const grid = state.layout.centre.grids;
    assert.equal(grid.length, 9);
    rows.forEach((row, y) => row.forEach((name, x) => {
      const placed = grid.find((g) => g.left === x * 12 && g.top === y * 12);
      assert.equal(byId.get(placed?.block), name);
    }));
    const patches = Q.quiltChecks.readable(state);
    assert.equal(patches.length, 159);
    assert.near(patches.reduce((sum, p) => sum + Q.geo.polygonArea(p.points), 0), 36 * 36);
    assert.deepEqual(Q.quiltChecks.coverage(state, 36, 36), { minimumGap: 0, uncertain: false, hasOverlap: false });
  });

  test('block library: every sampler patch appears once under its own fabric, including when triangles are sewn first', () => {
    const { state } = Q.blockLayouts.sampler(Q.blockLibrary.samples());
    const expected = new Map(state.pieces.map((p) => [p.id, p.fabricId]));
    assert.equal(expected.size, 159);
    for (const triangles of ['cut', 'sew', 'sewAndTrim']) {
      const guide = Q.cuttingPage.build({ ...state, quilt: { ...state.quilt, sewing: { triangles } } });
      const remaining = new Map(expected);
      const fabricTotals = {};
      for (const fabric of guide.fabrics) {
        const ids = fabric.rows.flatMap((row) => row.pieceIds);
        for (const id of ids) {
          assert.equal(remaining.get(id), fabric.fabricId, triangles + ' ' + id);
          remaining.delete(id);
        }
        fabricTotals[fabric.name] = [ids.length, fabric.amount.unit, fabric.buy.toBuy];
      }
      assert.equal(remaining.size, 0, triangles);
      assert.deepEqual(fabricTotals, {
        Cream: [78, 'yd', 1], Navy: [72, 'yd', 7 / 8],
        Terracotta: [5, 'yd', triangles === 'cut' ? 1 / 4 : 3 / 8], Mustard: [4, 'yd', 1 / 4],
      }, triangles);
      assert.deepEqual(guide.checks.filter((c) => c.kind === 'edgeFit' || c.level === 'warn'), [], triangles);
    }
  });
})();
