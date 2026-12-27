/* Physical row order, individual patch coverage and drawing order are three
 * separate checks. Measure the actual outlines against the finished boxes. */
(function () {
  'use strict';

  const { gridSlots, borderSlots, slotsByPiece } = Q.layout;
  const base = { id: 'small', width: 6, height: 4 };
  const copy = { rotation: 0, flipX: 1, flipY: 1 };
  const sampler = () => fx.framedSampler(true);

  function checkCoverage(state) {
    const { blocks, pieces, shapes, layout } = state;
    const slots = layout.centre.grids.flatMap((grid) => gridSlots(Q.layout.gridInQuilt(layout.borders, grid),
      blocks.find((b) => b.id === grid.block))).concat(borderSlots(layout));
    const seen = new Set(), byId = slotsByPiece(state);
    for (const slot of slots) {
      for (const id of slot.ids) {
        assert.ok(!seen.has(id), 'repeated ' + id);
        seen.add(id);
        assert.deepEqual(byId.get(id).box, slot.box, id);
      }
    }
    assert.equal(byId.size, seen.size);
    const library = new Map(shapes.map((s) => [s.id, s]));
    for (const piece of pieces) {
      if (piece.origin.kind === 'loose') {
        assert.ok(!byId.has(piece.id));
        continue;
      }
      assert.ok(seen.delete(piece.id), 'missing ' + piece.id);
      const { kind, box, fabricId, blockId } = byId.get(piece.id);
      const { minX, minY, maxX, maxY } = Q.geo.bounds(Q.geo.pieceWorldPoints(piece, library.get(piece.shapeId)));
      const { left, top, w, h } = box;
      if (kind === 'block' || kind === 'cell') {
        if (kind === 'block') assert.equal(piece.block.id, blockId);
        assert.ok(minX >= left - 0.0002 && minY >= top - 0.0002 &&
          maxX <= left + w + 0.0002 && maxY <= top + h + 0.0002, piece.id);
      } else {
        assert.equal(piece.fabricId, fabricId);
        assert.near(minX, left, 0.0001, piece.id);
        assert.near(minY, top, 0.0001, piece.id);
        assert.near(maxX, left + w, 0.0001, piece.id);
        assert.near(maxY, top + h, 0.0001, piece.id);
      }
    }
    assert.equal(seen.size, 0);
  }

  test('physical slots: empty, unlinked and plain cells occupy their own positions among strips and cornerstones', () => {
    const grid = { id: 'g', left: 1, top: 2, across: 2, down: 2, arrangement: 'alternate', block: base.id,
      cells: [{ kind: 'linked', block: base.id, copy, ids: { p: 'a', q: 'b' } }, { kind: 'plain', plain: { id: 'c', fabricId: null } }, { kind: 'empty' }, { kind: 'independent', pieces: [{ id: 'd' }] }],
      plainFabric: 'red', sashing: { width: 1, cornerstones: true, fabric: 'blue', cornerFabric: 'red', own: {
        'u:r0:c0': { id: 'u' }, 'u:r1:c0': { id: 'v' }, 'a:r0:c0': { id: 's', fabricId: 'green' },
        'a:r0:c1': { id: 't' }, 'k:r0:c0': { id: 'k' },
      } } };
    const slots = gridSlots(grid, base);
    assert.deepEqual(slots.map(({ kind, role, ids, box: { left, top, w, h } }) => [role || kind, ids, left, top, w, h]), [
      ['block', ['a', 'b'], 1, 2, 6, 4], ['upright', ['u'], 7, 2, 1, 4], ['plain', ['c'], 8, 2, 6, 4],
      ['across', ['s'], 1, 6, 6, 1], ['cornerstone', ['k'], 7, 6, 1, 1], ['across', ['t'], 8, 6, 6, 1],
      ['empty', [], 1, 7, 6, 4], ['upright', ['v'], 7, 7, 1, 4], ['cell', ['d'], 8, 7, 6, 4],
    ]);
    assert.deepEqual(slots.slice(1, 6).map((s) => s.fabricId), ['blue', null, 'green', 'red', 'blue']);
    const band = gridSlots({ ...grid, sashing: { width: 1, cornerstones: false, own: { 'a:r0': { id: 'band' } } } }, base);
    assert.deepEqual(band.filter((s) => s.role === 'across').map((s) => s.box), [{ left: 1, top: 6, w: 13, h: 1 }]);
  });

  test('physical slots: the offset 26″ anchor absorbs three cells and five internal sashing positions', () => {
    const state = sampler();
    checkCoverage(state);
    const entry = fx.sampleBlocks().find((e) => e.slug === 'pinwheel');
    const edit = Q.featureBlock.change(state, { index: 4, across: 2, down: 2, entry }, Q.store.uid);
    assert.ok(edit.ok, edit.message);
    const next = Q.editCore.preview(state, edit), [grid] = next.layout.centre.grids;
    const slots = gridSlots(grid, next.blocks.find((b) => b.id === grid.block));
    assert.deepEqual(slots.filter((s) => s.kind === 'block').map((s) => s.index), [0, 1, 2, 3, 4, 6]);
    assert.equal(slots.filter((s) => s.kind === 'strip').length, 8);
    assert.equal(slots.filter((s) => s.kind === 'cornerstone').length, 3);
    const anchor = slots.find((s) => s.index === 4);
    assert.deepEqual(anchor.box, { left: 14, top: 14, w: 26, h: 26 });
    assert.deepEqual(slotsByPiece(next).get(anchor.ids[0]).box, { left: 18, top: 18, w: 26, h: 26 });
    checkCoverage(next);
  });

  test('physical slots: on-point patches and setting triangles keep their turned bounds and independent drawing order', () => {
    const shape = fx.shape('square', { size: 4 }), tree = Q.layout.emptyTree(12, 12);
    const block = { ...base, width: 4, parts: [fx.at(shape, 0, 0, { id: 'part' })] };
    const cells = fx.many(5, (i) => ({ kind: 'linked', block: base.id, copy: { ...copy, rotation: 45 }, ids: { part: 'c' + i } }));
    const keys = ['side:top:0', 'side:right:0', 'side:bottom:0', 'side:left:0',
      'corner:topLeft', 'corner:topRight', 'corner:bottomRight', 'corner:bottomLeft'];
    const own = Object.fromEntries(keys.map((key, i) => [key, { id: 't' + i }]));
    tree.blocks.push(block);
    tree.layout.centre.grids.push({ id: 'g', block: base.id, arrangement: 'onPoint', left: 0, top: 0, across: 2, down: 2,
      cells, triangles: { fabric: null, own } });
    tree.layout.centre.pieces.push(fx.at(shape, 1, 2, { id: 'loose' }));
    tree.order = ['loose', 't7', 'c4', 't6', 'c3', 't5', 'c2', 't4', 'c1', 't3', 'c0', 't2', 't1', 't0'];
    const shown = Q.layout.view(tree, [shape]);
    assert.deepEqual(shown.pieces.map((p) => p.id), tree.order);
    const index = slotsByPiece(tree);
    assert.equal(index.size, 13);
    assert.equal(index.get('t0').role, 'side');
    assert.equal(index.get('t7').role, 'corner');
    assert.near(index.get('c2').box.w, 4 * Math.SQRT2);
    checkCoverage({ ...tree, ...shown });
  });

  test('physical slots: nested borders preserve edge, corner and fabric assignments on each patch', () => {
    const s = sampler(), fabricId = fx.cloth(s, 'Navy'), accentId = fx.cloth(s, 'Cream'), cornerId = fx.cloth(s, 'Mustard');
    for (const style of ['sawtooth', 'geese', 'checkerboard', 'keys', 'diamond']) {
      const edit = Q.piecedBorders.change(s, { width: 4, style, direction: 'counterclockwise', replace: true,
        fabricId, accentId, cornerId }, Q.store.uid);
      assert.ok(edit.ok, edit.message);
      const inner = Q.editCore.preview(s, edit);
      const state = Q.editCore.preview(inner, Q.borders.addBorder(inner, { width: 2, endWidth: 1, fabricId }, Q.store.uid));
      const slots = borderSlots(state.layout), corners = slots.filter((p) => p.role === 'corner');
      assert.equal(corners.length, 4);
      assert.ok(corners.every((p) => p.fabricId === cornerId && p.side === undefined && p.border === 0));
      assert.deepEqual(corners[0].box, { left: 2, top: 1, w: 4, h: 4 });
      assert.deepEqual(slots.filter((p) => p.border === 1).map((p) => p.side), ['left', 'right', 'top', 'bottom']);
      assert.ok(slots.some((p) => p.role === 'secondary' && p.side === 'left' && p.fabricId === accentId));
      checkCoverage(state);
    }
  });

  test('physical slots: missing data is empty and replacing only the block definitions invalidates the piece map', () => {
    assert.equal(slotsByPiece({}).size, 0);
    const grid = { id: 'g', block: base.id, arrangement: 'straight', left: 0, top: 0, across: 2, down: 1,
      cells: [{ kind: 'linked', block: base.id, copy, ids: { p: 'first' } }, { copy }], sashing: { width: 1 } };
    const layout = { centre: { grids: [grid] }, borders: [] }, blocks = [base];
    assert.equal(slotsByPiece({ layout }).size, 0);
    const first = slotsByPiece({ layout, blocks });
    assert.equal(first.size, 1);
    assert.equal(slotsByPiece({ layout, blocks }), first);
    const second = slotsByPiece({ layout, blocks: [{ ...base, width: 8 }] });
    assert.equal(first.get('first').box.w, 6);
    assert.equal(second.get('first').box.w, 8);
  });
})();
