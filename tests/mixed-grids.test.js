/* Mixed grids preserve the patches, drawing order and links of their source quilts. */
(function () {
  'use strict';

  const { combine, mixed } = Q.mixedGrids;
  const { assignFabric, clipboardOf, paste, unlinkPieces } = Q.quiltEdits;
  const { uid } = Q.store;
  const { sampler, cloth, applyBlockEdit: applied } = fx;
  const framed = fx.framedSampler;
  const file = (state) => JSON.parse(Q.store.exportProjectFile(state));
  const grids = (state) => state.layout.centre.grids;
  const grid = (state) => grids(state)[0];
  const ids = (state, cell) => state.pieces.filter((p) => p.origin.cell === cell).map((p) => p.id);
  const drawing = (state) => state.pieces.map((p) =>
    [p.id, p.block?.id, p.block?.part, p.shapeId, p.x, p.y, p.rotation, p.flipX, p.flipY, p.scale, p.fabricId, p.fill]);
  const names = (state) => grid(state).cells.map((c) => state.blocks.find((b) => b.id === (c.block || grid(state).block)).name);
  test('mixed grids: join by position even when the saved grids are shuffled, preserving hand turns and mirrors', () => {
    const data = file(sampler()), source = grids(data);
    source[1].cells[0].copy = { rotation: 90, flipX: -1, flipY: 1 };
    source.reverse();
    const state = fx.viewFile(data), before = JSON.stringify(state);
    const result = combine(state), g = grid(result);
    assert.deepEqual([grids(result).length, g.across, g.down, mixed(g)], [1, 3, 3, true]);
    assert.deepEqual(names(result), ['Churn Dash', 'Sawtooth Star', 'Ohio Star',
      'Log Cabin', 'Card Trick', "Hunter's Star", 'Ohio Star', 'Nine Patch', 'Churn Dash']);
    assert.deepEqual(drawing(result), drawing(state));
    assert.equal(JSON.stringify(state), before);
    assert.equal(combine(result), null);
  });

  test('mixed grids: reject a hole, stacked cells, offsets, unequal block sizes and incompatible settings', () => {
    for (const edit of [
      (gs) => gs.splice(4, 1),
      (gs) => { gs[0].cells[0] = {}; },
      (gs) => { gs[0].left = gs[1].left; },
      (gs) => { gs[0].top += 0.25; },
      (gs, state) => { state.blocks[1].width = 10; },
      (gs, state) => { state.blocks[1].height += 0.000001; },
      (gs) => { gs[0].arrangement = 'onPoint'; },
    ]) {
      const state = sampler();
      edit(grids(state), state);
      assert.equal(combine(state), null);
      assert.equal(Q.borders.addSashing(state, { width: 2 }, uid).ok, false);
    }
  });

  test('mixed grids: joining drops only unused defaults and the result remains a library source', () => {
    const samples = fx.sampleBlocks();
    const first = Q.blockLibrary.stateOf(samples.find((e) => e.slug === 'nine-patch'));
    const ohio = samples.find((e) => e.slug === 'ohio-star');
    const resize = (s, across) => applied(s, Q.blocks.changeBlocks(s, grid(s).id, { across, down: 1 }, uid));
    const two = resize(first, 2);
    const one = resize(applied(two, Q.gridEdits.place(two, grid(two).id, 0, ohio, uid)), 1);
    const library = (s) => Q.blockLibrary.fromFile(Q.store.exportProjectFile(s)).map((b) => b.name);
    assert.deepEqual(library(one), ['Nine Patch', 'Ohio Star'], 'the original grid still names its default');
    const pair = applied(one, paste(one, clipboardOf(one, one.order), { corner: [12, 0] }, uid));
    const joined = combine(pair);
    assert.deepEqual(drawing(joined), drawing(pair));
    for (const next of [joined, applied(pair, Q.borders.addSashing(pair, { width: 2, fabricId: null }, uid))]) {
      assert.deepEqual(library(next), ['Ohio Star']);
      assert.deepEqual(fx.viewFile(file(next)).pieces, next.pieces);
      assert.deepEqual(names(next), ['Ohio Star', 'Ohio Star']);
    }
  });

  test('mixed grids: resize back to 12″, join with another 12″ design and keep the links through sashing and reopening', () => {
    const samples = fx.sampleBlocks(), nine = Q.blockLibrary.stateOf(samples.find((e) => e.slug === 'nine-patch'));
    const card = samples.find((e) => e.slug === 'card-trick');
    const resize = (state, width) => applied(state, Q.resizeDesign.resize(state, width));
    const back = resize(resize(nine, 11.75), 12);
    const pair = applied(back, paste(back, card.clipboard, { corner: [12, 0] }, uid));
    const joined = combine(pair);
    assert.deepEqual(names(joined), ['Nine Patch', 'Card Trick']);
    assert.deepEqual(drawing(joined), drawing(pair));
    const reopen = (state, gap) => {
      const data = file(state), opened = fx.viewFile(data);
      assert.deepEqual([opened.quilt.width, opened.quilt.height], [24 + gap, 12]);
      assert.equal(grids(data).length, 1);
      const base = opened.blocks.find((b) => b.id === grid(opened).block);
      assert.near(Q.layout.placesOf(grid(opened), base)[1].left, 12 + gap);
      assert.deepEqual(opened.layout, state.layout);
      assert.deepEqual(opened.pieces, state.pieces);
      return opened;
    };
    reopen(joined, 0);
    const sashed = reopen(applied(pair, Q.borders.addSashing(pair, { width: 2, fabricId: null }, uid)), 2);
    reopen(applied(sashed, Q.borders.changeSashing(sashed, grid(sashed).id, { width: 1 }, uid)), 1);
  });

  test('mixed grids: equivalent fractional and decimal blocks stay together when enlarged and reopened', () => {
    const samples = fx.sampleBlocks();
    const resize = (s, width) => applied(s, Q.resizeDesign.resize(s, Q.quiltTools.parseInches(width)));
    const sized = (slug, width) => resize(Q.blockLibrary.stateOf(samples.find(e => e.slug === slug)), width);
    const a = sized('pinwheel', '10 1/3'), b = sized('half-log-cabin', '10.333333333');
    const pair = applied(a, paste(a, clipboardOf(b, b.order), { corner: [a.quilt.width, 0] }, uid));
    const joined = fx.viewFile(file(combine(pair)));
    assert.equal(grids(joined).length, 1);
    const enlarged = resize(joined, '90'), opened = fx.viewFile(file(enlarged));
    assert.equal(grids(opened).length, 1);
    assert.ok(Q.targetSize.grid(opened));
    assert.deepEqual(opened.layout, enlarged.layout);
    assert.deepEqual(drawing(opened), drawing(enlarged));
  });

  test('mixed grids: an edit cannot leave a mismatched member that would detach on reopen', () => {
    const state = framed(true), member = grid(state).cells.find(c => c.block).block;
    const blocks = state.blocks.map(b => b.id === member ? { ...b, width: b.width + 0.000001 } : b);
    const tree = { ...Q.editCore.treeOf(state), blocks };
    const result = Q.editCore.prepare(state, { ok: true, tree });
    assert.ok(!result.ok && result.message.includes('mixed grid'));
  });

  test('mixed grids: keep a loose overlay where it is and refuse to spread the blocks under it', () => {
    const state = sampler(), patch = clipboardOf(state, [state.order[0]]);
    const overlaid = applied(state, paste(state, patch, { corner: [0, 0] }, uid));
    const joined = combine(overlaid);
    assert.deepEqual(drawing(joined), drawing(overlaid));
    const refusal = Q.borders.addSashing(overlaid, { width: 2 }, uid);
    assert.equal(refusal.ok, false);
    assert.deepEqual(refusal.pieceIds, [overlaid.order[overlaid.order.length - 1]]);
    assert.equal(Q.assemblyPlan.build(overlaid).grid, null);
  });

  test('mixed grids: format 3 stores a single grid and binds every linked copy to its design', () => {
    const state = framed(true), data = file(state), g = grid(data);
    assert.deepEqual([data.version, grids(data).length, g.cells.length], [3, 1, 9]);
    assert.ok(!Object.hasOwn(g, 'members'));
    assert.ok(g.cells.every((cell) => cell.kind === 'linked' && cell.block));
    const reopened = fx.viewFile(data);
    assert.deepEqual(reopened.layout, state.layout);
    assert.deepEqual(reopened.pieces, state.pieces);
    for (const damage of [
      (c) => { c.block = 'absent'; },
      (c) => { delete c.block; },
      (c) => { c.kind = 'plain'; },
      (c) => { c.pieces = []; },
    ]) {
      const copy = structuredClone(data);
      damage(grid(copy).cells[1]);
      assert.ok(!Q.layoutChecks.readTree(copy, copy.shapes, { ...Q.store.NO_REPAIRS }).ok);
    }
  });

  test('mixed grids: reopening the 48″ quilt preserves cutting and purchase totals', () => {
    const reopened = fx.viewFile(file(framed(true)));
    const guide = Q.cuttingPage.build(reopened);
    const allocation = Q.cutAllocation.build(reopened, guide);
    assert.deepEqual(allocation.fabrics.map((f) => [f.name, f.count, f.amount.usedInches, f.buy.toBuy]), [
      ['Cream', 90, 39.125, 1.25], ['Navy', 76, 57.25, 1.75], ['Terracotta', 5, 5.25, 0.25], ['Mustard', 8, 5.25, 0.25],
    ]);
    assert.deepEqual(guide.checks.filter((c) => c.level === 'warn' || c.kind === 'edgeFit'), []);
  });

  test('mixed grids: change the cornerstone rows to continuous strips, resize, then remove sashing inside the border', () => {
    const state = framed(true), id = grid(state).id;
    const continuous = applied(state, Q.borders.changeSashing(state, id, { cornerstones: false }, uid));
    assert.deepEqual([continuous.quilt.width, continuous.pieces.length], [48, 171]);
    assert.deepEqual(names(continuous), names(state));
    const narrower = applied(continuous, Q.borders.changeSashing(continuous, id, { width: 1 }, uid));
    assert.deepEqual([narrower.quilt.width, narrower.quilt.height], [46, 46]);
    const removed = applied(narrower, Q.borders.removeSashing(narrower, id));
    assert.deepEqual([removed.quilt.width, removed.quilt.height, grid(removed).sashing], [44, 44, null]);
    assert.deepEqual(names(removed), names(state));
    assert.deepEqual(removed.pieces.filter((p) => p.block), framed(false).pieces.filter((p) => p.block));
    assert.deepEqual(Q.cuttingPage.build(removed).fabrics.map((f) => f.buy.toBuy), [1, 1.5, 0.25, 0.25]);
  });

  test('mixed grids: edit both Ohio Stars, unlink just one, then transfer its still-linked partner to another quilt', () => {
    const state = framed(true), first = ids(state, 2), second = ids(state, 6);
    const mustard = cloth(state, 'Mustard'), terracotta = cloth(state, 'Terracotta');
    assert.ok(grid(state).cells[2].block && grid(state).cells[2].block === grid(state).cells[6].block);
    const edited = applied(state, assignFabric(state, [first[0]], mustard));
    assert.deepEqual(edited.pieces.filter((p, i) => p.fabricId !== state.pieces[i].fabricId).map((p) => p.id), [first[0], second[0]]);
    const freed = applied(edited, unlinkPieces(edited, first, uid));
    const repainted = applied(freed, assignFabric(freed, [first[0]], terracotta));
    const saved = fx.viewFile(file(repainted));
    assert.equal(grid(saved).cells[2].pieces.length, 21);
    assert.equal(saved.pieces.find((p) => p.id === first[0]).fabricId, terracotta);
    assert.equal(saved.pieces.find((p) => p.id === second[0]).fabricId, mustard);
    const entry = Q.blockLibrary.fromSelection(saved, second);
    assert.deepEqual([entry.name, entry.width, entry.height, entry.clipboard.pieces.length], ['Ohio Star', 12, 12, 21]);
    const target = Q.blockLibrary.stateOf(fx.sampleBlocks().find((e) => e.slug === 'churn-dash'));
    const pasted = applied(target, paste(target, entry.clipboard, { corner: [12, 0] }, uid));
    const transferred = pasted.pieces.filter((p) => p.block.id === pasted.blocks[1].id);
    assert.equal(pasted.blocks[1].name, 'Ohio Star');
    assert.ok(Q.blocks.isIntact(pasted.blocks[1], transferred));
    assert.equal(transferred[0].fabricId, cloth(pasted, 'Mustard'));
  });

  test('mixed grids: removing the only shape of the default design preserves the other design and its position', () => {
    const samples = fx.sampleBlocks();
    const nine = Q.blockLibrary.stateOf(samples.find((e) => e.slug === 'nine-patch'));
    const card = samples.find((e) => e.slug === 'card-trick');
    const state = combine(applied(nine, paste(nine, card.clipboard, { corner: [12, 0] }, uid)));
    const saved = state.pieces.filter((p) => p.origin.cell === 1);
    const removed = applied(state, Q.quiltEdits.removeShape(state, nine.shapes[0].id));
    assert.deepEqual(removed.blocks.map((b) => b.name), ['Card Trick']);
    assert.equal(grid(removed).block, removed.blocks[0].id);
    assert.deepEqual(grid(removed).cells[0], { kind: 'empty' });
    assert.deepEqual(fx.viewFile(file(removed)).pieces, saved);
  });

  test('mixed grids: turning and resizing retain each design while alternate and on-point layouts refuse replacement', () => {
    const state = combine(sampler());
    const change = (s, answers) => Q.blocks.changeBlocks(s, grid(s).id, { across: 3, down: 3, ...answers }, uid);
    const turned = applied(state, change(state, { layout: 'turned' }));
    assert.deepEqual(names(turned), names(state));
    assert.deepEqual(grid(turned).cells.map((c) => c.copy.rotation), [0, 90, 0, 270, 180, 270, 0, 90, 0]);
    assert.deepEqual(fx.viewFile(file(turned)).pieces, turned.pieces);
    const wider = applied(turned, change(turned, { layout: 'turned', across: 4 }));
    const restored = applied(wider, change(wider, { layout: 'turned' }));
    assert.deepEqual(restored.pieces, turned.pieces);
    for (const options of [{ layout: 'alternate' }, { setting: 'onPoint' }]) {
      const refusal = change(turned, options);
      assert.ok(!refusal.ok && refusal.message.includes('mixed'));
    }
  });

  test.each('mixed grids: removing the final default design keeps detached patches in drawing and cutting order', [
    { label: 'after clearing its last linked copy', clear: true },
    { label: 'beside a plain block and sashing', clear: false },
  ], ({ clear }) => {
    const samples = fx.sampleBlocks();
    const nine = Q.blockLibrary.stateOf(samples.find((e) => e.slug === 'nine-patch'));
    const card = samples.find((e) => e.slug === 'card-trick'), index = clear ? 1 : 2;
    const { id } = grid(nine), fabricId = nine.fabrics[0].id, preview = Q.editCore.preview;
    const row = preview(nine, Q.blocks.changeBlocks(nine, id, {
      across: index + 1, down: 1, layout: clear ? 'straight' : 'alternate', plainFabricId: fabricId,
    }, uid));
    const mixed = preview(row, Q.gridEdits.place(row, id, index, card, uid));
    const start = clear ? mixed : preview(mixed, Q.borders.addSashing(mixed, { width: 1, fabricId }, uid));
    const detached = preview(start, unlinkPieces(start, ids(start, index), uid));
    const ordered = preview(detached, Q.quiltEdits.reorder(detached, [ids(detached, index)[0]], 'front'));
    const before = fx.viewFile(file(clear ? preview(ordered, Q.quiltEdits.removePieces(ordered, ids(ordered, 0))) : ordered));
    const keep = before.pieces.filter((p) => !p.block);
    const change = Q.quiltEdits.removeShape(before, nine.shapes[0].id);
    const after = preview(before, change), reopened = fx.viewFile(file(after));
    assert.equal(change.removedCount, clear ? 0 : 9);
    assert.deepEqual(after.blocks, []);
    assert.deepEqual([grid(after).cellWidth, grid(after).cellHeight], [12, 12]);
    assert.deepEqual(grid(after).cells[index], grid(before).cells[index]);
    assert.deepEqual(grid(after).sashing, grid(before).sashing);
    assert.deepEqual(reopened.order, keep.map((p) => p.id));
    assert.deepEqual(reopened.pieces, keep);
    assert.deepEqual(reopened.layout, after.layout);
    const cuts = (s) => Q.productionCuts.analyze(s).cut.rows.map((r) => [r.fabricId, r.recipe.key, r.pieceIds]);
    assert.deepEqual(cuts(reopened), cuts({ ...before, pieces: keep }));
    if (!clear) {
      const closed = preview(reopened, Q.borders.removeSashing(reopened, id));
      const retained = keep.filter((p) => p.origin.kind !== 'strip').map((p) => p.id);
      assert.deepEqual(fx.viewFile(file(closed)).pieces.map((p) => p.id), retained);
    }
  });

  test('mixed grids: losing the last on-point design leaves independent pieces and setting triangles at their positions', () => {
    const nine = Q.blockLibrary.stateOf(fx.sampleBlocks().find((e) => e.slug === 'nine-patch'));
    const preview = Q.editCore.preview, shapeId = nine.shapes[0].id;
    const row = preview(nine, Q.blocks.changeBlocks(nine, grid(nine).id, { across: 2, down: 1, setting: 'onPoint' }, uid));
    const freed = preview(row, unlinkPieces(row, ids(row, 0), uid));
    const alternate = fx.shape('square', { size: 3 });
    const withShape = preview(freed, Q.quiltEdits.addShape(freed, alternate, uid));
    const patch = withShape.pieces.find((piece) => piece.origin.kind === 'cell');
    const before = preview(withShape, Q.quiltEdits.piecesChange(withShape, [{ ...patch, shapeId: alternate.id }], []));
    const after = preview(before, Q.quiltEdits.removeShape(before, shapeId, uid));
    const saved = fx.viewFile(file(after));
    const positions = (pieces) => pieces.map(({ id, x, y, rotation, fabricId }) => [id, x, y, rotation, fabricId]);
    assert.deepEqual(positions(saved.pieces), positions(before.pieces.filter((p) => p.shapeId !== shapeId)));
    assert.equal(saved.pieces.length, 7);
    assert.ok(saved.pieces.every((p) => p.origin.kind === 'loose'));
  });
})();
