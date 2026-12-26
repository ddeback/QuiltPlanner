/* The Format 2 reader handles an enlarged member without generating extra
 * strips inside it or restoring stale hints over any other cell. */
(function () {
  'use strict';

  const { coveredBySpan, sashing, cellOfBox } = Q.laying;
  const { validSpan } = Q.mixedGrids;
  const gridOf = (state) => state.layout.centre.grids[0];
  const file = (state) => JSON.parse(Q.store.exportProjectFile(state));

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
    const cells = fx.many(9, (i) => ({ copy, ids: { s: 'small' + i } }));
    for (let row = 0; row < span.down; row++)
      for (let col = 0; col < span.across; col++) cells[span.index + row * 3 + col] = {};
    cells[span.index] = { copy: { ...copy, flipX: -1 }, block: 'large', ids: { a: 'upper', b: 'lower' } };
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
      const state = fixture(span, gap), data = file(state), [parent, child] = data.layout.centre.grids;
      assert.deepEqual(parent.span, span);
      assert.equal(Q.layout.unbackedCount(data, true), 0);
      assert.equal(Q.layout.unbackedCount(state), 0);
      assert.equal(parent.members[index], child.id);
      assert.deepEqual([child.left, child.top], [index % 3 * (12 + gap), Math.floor(index / 3) * (12 + gap)]);
      const reopened = fx.viewFile(data);
      assert.deepEqual(reopened.layout, state.layout);
      assert.deepEqual(reopened.order, state.order);
      assert.deepEqual(reopened.pieces, state.pieces);
      assert.equal(Q.mixedGrids.storedCount(reopened.layout.centre.grids), 2);
    }
  });

  test('feature layout: an invalid span cannot bypass the limit on generating missing strips', () => {
    const data = file(fixture()), g = gridOf(data);
    g.across = g.down = g.span.across = g.span.down = 60;
    g.cells = fx.many(3600, () => ({}));
    g.sashing.own = {};
    const read = Q.layoutChecks.readTree(data, data.shapes, { ...Q.store.NO_REPAIRS });
    assert.ok(!read.ok && read.error.message.includes('more pieces'));
  });

  test('feature layout: stale hints leave the larger member independent and keep unrelated pieces and sashing', () => {
    for (const damage of [
      (g) => { g.span.index = 2; },
      (g) => { g.span.index = '0'; },
      (g) => { g.span.down = 0; },
      (g) => { g.span = null; },
      (g) => { delete g.members; },
      (g) => { g.cells[4] = { plain: { id: 'occupied' } }; },
      (g) => { g.sashing.own['k:r0:c0'] = { id: 'occupied' }; },
      (g, child) => { child.top = 1; },
      (g, child, state) => { state.blocks[1].width -= 0.001; },
    ]) {
      const data = file(fixture()), [parent, child] = data.layout.centre.grids;
      damage(parent, child, data);
      const reopened = fx.viewFile(data), g = gridOf(reopened);
      assert.equal(reopened.layout.centre.grids.length, 2);
      assert.ok(!g.span);
      assert.deepEqual(g.cells[0], {});
      assert.equal(Object.keys(g.sashing.own).length, 16);
      assert.ok(data.order.every((id) => reopened.order.includes(id)));
      if (parent.cells[4].plain || parent.sashing.own['k:r0:c0']) assert.ok(reopened.order.includes('occupied'));
    }
  });

  test('feature layout: reject an edit that would change the frame under a linked span', () => {
    const state = fixture(), grid = gridOf(state);
    assert.ok(!validSpan(grid, state.blocks.slice(1)));
    assert.ok(!validSpan(grid, state.blocks.slice(0, 1)));
    assert.ok(!validSpan({ ...grid, sashing: { ...grid.sashing, cornerstones: false } }, state.blocks));
    assert.ok(!validSpan({ ...grid, sashing: { ...grid.sashing, width: 1 } }, state.blocks));
    assert.ok(!validSpan({ ...grid, cells: grid.cells.map((c, i) => i === 4 ? grid.cells[2] : c) }, state.blocks));
    assert.ok(!validSpan({ ...grid, cells: grid.cells.map((c, i) => i === 0 ? {} : c) }, state.blocks));
  });
})();
