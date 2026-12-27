/* Check the outer frame using only the measured centre and border slots.
 * Counting the actual laid pieces catches missing or overlapping units. */
(function () {
  'use strict';

  const { describe, entries } = Q.borderPattern;
  const saw = { style: 'sawtooth', direction: 'clockwise' };
  const cornerKeys = ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'];

  function framed(width, height, unit, pattern) {
    const shape = fx.shape('rectangle', { w: width, h: height });
    const fabrics = ['primary', 'secondary', 'corner', 'inside'].map((id) => fx.fabric(id, id));
    const base = fx.design(fx.state({ shapes: [shape], fabrics, pieces: [fx.at(shape, 0, 0, { fabricId: 'inside' })],
      quilt: { width, height } }));
    const border = { width: unit, fabric: 'primary', pattern, own: {} }, order = base.order.slice();
    entries(width, height, unit, pattern).forEach(([key, { role }], i) => {
      const id = 'borderPatch' + i;
      border.own[key] = role === 'primary' ? { id } : { id, fabricId: role };
      order.push(id);
    });
    return fx.applied(base, { tree: { blocks: [], layout: { ...base.layout, borders: [border] }, order } });
  }

  test('border pattern: ten 4″ triangle squares per edge and four 4″ corners complete a 48″ top', () => {
    const state = framed(40, 40, 4, saw);
    assert.deepEqual([state.quilt.width, state.quilt.height], [48, 48]);
    const patches = state.pieces.filter((p) => p.origin.kind === 'border');
    assert.equal(patches.length, 84);
    const shapeOf = (p) => state.shapes.find((s) => s.id === p.shapeId);
    const corners = patches.filter((p) => p.fabricId === 'corner');
    assert.deepEqual(corners.map((p) => p.origin.slot), cornerKeys);
    assert.deepEqual(corners.map((p) => [p.x, p.y]), [[2, 2], [46, 2], [46, 46], [2, 46]]);
    assert.ok(corners.every((p) => shapeOf(p).type === 'square' && shapeOf(p).params.size === 4));
    for (const id of ['primary', 'secondary']) {
      const triangles = patches.filter((p) => p.fabricId === id);
      assert.equal(triangles.length, 40);
      assert.ok(triangles.every((p) => shapeOf(p).type === 'hst' && shapeOf(p).params.size === 4));
    }
  });

  // A 24″ × 16″ centre distinguishes the horizontal repeats from the vertical ones.
  for (const [style, pitch, across, down, primary, secondary] of [
    ['sawtooth', 4, 6, 4, 20, 20],
    ['geese', 8, 3, 2, 10, 20],
    ['checkerboard', 2, 12, 8, 40, 40],
    ['keys', 2, 12, 8, 20, 20],
    ['diamond', 4, 6, 4, 20, 80],
  ]) {
    test('border pattern: ' + style + ' covers all four edges in either direction', () => {
      const count = primary + secondary + 4;
      const starts = [];
      for (const direction of ['clockwise', 'counterclockwise']) {
        const pattern = { style, direction }, first = entries(24, 16, 4, pattern)[0][1];
        starts.push([first.role, first.pose.rotation]);
        assert.deepEqual(describe(24, 16, 4, pattern), { ok: true, across, down, count, pitch });
        const state = framed(24, 16, 4, pattern);
        assert.equal(state.pieces.length, count + 1);
        assert.deepEqual(['primary', 'secondary', 'corner'].map((id) => state.pieces.filter((p) => p.fabricId === id).length),
          [primary, secondary, 4]);
        assert.deepEqual(Q.quiltChecks.coverage(state, 32, 24), { minimumGap: 0, hasOverlap: false, uncertain: false });
        assert.equal(Q.layout.unbackedCount(state), 0);
      }
      assert.ok(starts[0][0] !== starts[1][0] || starts[0][1] !== starts[1][1]);
    });
  }

  test('border pattern: fit includes inner strips, and each outer strip shifts patches along its own axis', () => {
    const centre = { width: 20, height: 14 };
    const borders = [{ width: 2, endWidth: 1 }, { width: 4, pattern: saw }, { width: 3, endWidth: 2 }];
    const layout = { centre, borders }, placed = Q.laying.borderStrips(layout);
    assert.equal(placed.length, 4 + 44 + 4);
    const corner = placed.find((p) => p.border === 1 && p.key === 'bottomRight');
    assert.deepEqual([corner.pose.x, corner.pose.y], [33, 24]);
    assert.equal(Q.layout.unbackedCount({ layout }), 52);
  });

  test('border pattern: name the leftover and shortfall along each uneven edge, never lay a partial repeat', () => {
    const result = describe(41, 39, 4, saw);
    assert.ok(!result.ok);
    assert.ok(result.message.includes('Top and bottom have 1″ left over. Add 3″'));
    assert.ok(result.message.includes('Left and right sides have 3″ left over. Add 1″'));
    assert.deepEqual(entries(41, 39, 4, saw), []);
    assert.ok(describe(40, 40, 4, saw).ok);
  });

  test('border pattern: reject unknown, invalid or oversized repeats before allocating patches', () => {
    for (const args of [[40, 40, 4, { ...saw, style: 'constructor' }], [40, 40, 4, { ...saw, direction: 'sideways' }],
      [0, 40, 4, saw], [40, 40, NaN, saw], [40, 40, 0, saw], [400, 400, 0.5, saw]]) {
      assert.ok(!describe(...args).ok);
      assert.deepEqual(entries(...args), []);
    }
  });
})();
