/* Mixed grids preserve the patches, drawing order and links of their source quilts. */
(function () {
  'use strict';

  const { combine, mixed, storedCount } = Q.mixedGrids;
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
      assert.near(grids(data)[1].left, 12 + gap);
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

  test('mixed grids: v2 stores ordinary child grids and restores the same 48″ linked layout and cutting totals', () => {
    const state = framed(true), data = file(state);
    assert.deepEqual([data.version, storedCount(grids(state)), grids(data).length], [2, 8, 8]);
    assert.ok(grids(data).every((g) => !mixed(g)));
    assert.equal(Object.keys(grid(data).members).length, 7);
    const reopened = fx.viewFile(data);
    assert.deepEqual(reopened.layout, state.layout);
    assert.deepEqual(reopened.pieces, state.pieces);
    const guide = Q.cuttingPage.build(reopened);
    const allocation = Q.cutAllocation.build(reopened, guide);
    assert.deepEqual(allocation.fabrics.map((f) => [f.name, f.count, f.amount.usedInches, f.buy.toBuy]), [
      ['Cream', 90, 39.125, 1.25], ['Navy', 76, 57.25, 1.75], ['Terracotta', 5, 5.25, 0.25], ['Mustard', 8, 5.25, 0.25],
    ]);
    assert.deepEqual(guide.checks.filter((c) => c.level === 'warn' || c.kind === 'edgeFit'), []);
  });

  test('mixed grids: stale explicit hints never move a member back or swallow any of its patches', () => {
    const state = framed(true), data = file(state);
    const child = grids(data).find((g) => g.id === grid(data).members[1]);
    grid(data).members[1] = grid(data).members[2];
    const stale = fx.viewFile(data);
    assert.equal(grids(stale).length, 2);
    assert.equal(grids(stale)[1].id, child.id);
    assert.deepEqual(drawing(stale), drawing(state));

    grid(data).members[1] = child.id;
    child.left += 1;
    const moved = fx.viewFile(data);
    assert.equal(grids(moved).length, 2);
    assert.deepEqual(grid(moved).cells[1], {});
    assert.equal(grids(moved)[1].id, child.id);
    delete grid(data).members;
    assert.deepEqual(drawing(moved), drawing(fx.viewFile(data)));
    assert.deepEqual(drawing(fx.viewFile(file(moved))), drawing(moved));
    assert.equal(moved.pieces.length, 179);

    grid(data).members = [];
    assert.equal(grids(fx.viewFile(data)).length, 8, 'a malformed explicit map disables recovery');
  });

  test('mixed grids: recover a legacy save missing the map only from matching, unambiguous child ids', () => {
    const state = framed(true), data = file(state);
    delete grid(data).members;
    assert.deepEqual(fx.viewFile(data).layout, state.layout);
    for (const [label, change, count, patches] of [
      ['moved', (f, g) => { g.top += 0.001; }, 2, 179],
      ['small move', (f, g) => { g.left += 0.000001; }, 2, 179],
      ['old serial id', (f, g) => { g.id = 'grd_member_99'; }, 2, 179],
      ['different size', (f, g) => { f.blocks.find((b) => b.id === g.block).height = 13; }, 2, 179],
      ['small resize', (f, g) => { f.blocks.find((b) => b.id === g.block).width += 0.000001; }, 2, 179],
      ['occupied', (f) => { grid(f).cells[1] = { plain: { id: 'extra' } }; }, 2, 180],
      ['two members in one place', (f, g) => { grids(f)[2].left = g.left; }, 3, 179],
    ]) {
      const copy = structuredClone(data), child = grids(copy)[1];
      change(copy, child);
      const reopened = fx.viewFile(copy);
      assert.equal(grids(reopened).length, count, label);
      assert.equal(grids(reopened)[1].id, child.id, label);
      assert.equal(reopened.pieces.length, patches, label);
    }
  });

  test('mixed grids: a reserved member id already used by a separate grid stays with that grid', () => {
    const state = combine(sampler()), patch = clipboardOf(state, ids(state, 0));
    const wider = applied(state, paste(state, patch, { corner: [36, 0] }, uid));
    const reserved = 'grd_member_1_' + grid(wider).id;
    grids(wider)[1].id = reserved;
    const data = file(wider);
    assert.ok(grid(data).members[1] !== reserved);
    const explicit = fx.viewFile(data);
    assert.deepEqual(grids(explicit).map((g) => g.id), [grid(wider).id, reserved]);
    delete grid(data).members;
    const legacy = fx.viewFile(data);
    assert.equal(grids(legacy).length, 3);
    assert.deepEqual(drawing(legacy), drawing(explicit));
  });

  test('mixed grids: a long parent id uses the explicit map and the fallback grids can be read without hints', () => {
    const input = file(sampler());
    grid(input).id = 'g'.repeat(64);
    const state = combine(fx.viewFile(input)), data = file(state);
    assert.ok(grids(data).every((g) => Q.geo.isIdentifier(g.id)));
    assert.deepEqual(fx.viewFile(data).layout, state.layout);
    delete grid(data).members;
    const separate = fx.viewFile(data);
    assert.equal(grids(separate).length, 8);
    assert.deepEqual(drawing(separate), drawing(state));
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
    assert.deepEqual(grid(removed).cells[0], {});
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
})();
