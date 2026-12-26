/* Drafts travel through the same library files and production guide as freehand designs. */
(function () {
  'use strict';

  const { divisions, paint, entry, read } = Q.blockDraft;
  const { stateOf, toFile, fromFile } = Q.blockLibrary;
  const fabrics = [
    { id: 'navy', name: 'Navy', kind: 'color', color: '#183354' },
    { id: 'cream', name: 'Cream', kind: 'color', color: '#fff2dd' },
    { id: 'unused', name: 'Gold', kind: 'color', color: '#efb540' },
  ];
  const square = { type: 'square', rotation: 0, primary: 'navy', secondary: null };
  const half = { ...square, type: 'hst', secondary: 'cream' };
  const quarter = { ...half, type: 'qst' };
  const corners = () => paint(Array(9).fill(square), 3, 0, half, 'four');
  const draft = (over = {}) => ({ name: 'Four corners', size: 12, across: 3, cells: corners(), fabrics, ...over });
  const decoded = (block) => read(block.clipboard.blocks[0], block.clipboard.shapes);

  test('draft: offer only grids with exact eighth-inch units and reject incomplete designs', () => {
    assert.deepEqual(divisions(12), [1, 2, 3, 4, 6, 8, 12]);
    assert.deepEqual(divisions(26), [1, 2, 4, 8]);
    assert.deepEqual(divisions(12.375), [1, 3, 9, 11]);
    for (const size of [0, -1, null, NaN, Infinity, 12.1, 401]) assert.deepEqual(divisions(size), []);
    const bad = (change, message) => {
      let error;
      try { entry(draft(change)); } catch (err) { error = err; }
      assert.ok(error?.message.includes(message), error?.message || 'expected a refusal');
    };
    bad({ name: ' ' }, 'name');
    bad({ size: NaN }, 'finished size');
    bad({ size: 26 }, '⅛″');
    bad({ cells: corners().slice(1) }, 'whole grid');
    bad({ cells: Array(9) }, 'every cell');
    bad({ cells: Array(9).fill({ ...half, rotation: 45 }) }, '90°');
    bad({ cells: Array(9).fill({ ...half, secondary: 'navy' }) }, 'two different fabrics');
    bad({ fabrics: [] }, 'fabric');
  });

  test('draft: mirrors follow the painted corner and leave cells on the symmetry axis facing as chosen', () => {
    const original = Array(9).fill(square), cells = paint(original, 3, 0, half, 'four');
    assert.deepEqual(cells.map((u) => u.type === 'hst' ? u.rotation : null), [0, null, 90, null, null, null, 270, null, 180]);
    assert.ok(original.every((u) => u === square));
    const turned = { ...half, rotation: 180 };
    const row = paint(original, 3, 4, turned, 'four');
    assert.equal(row[4].rotation, 180);
    assert.equal(row.filter((u) => u.type === 'hst').length, 1);
    const middle = paint(original, 3, 1, turned, 'four');
    assert.deepEqual([middle[1].rotation, middle[7].rotation], [180, 90]);
    const mirror = paint(original, 3, 8, turned, 'horizontal');
    assert.deepEqual([mirror[6].rotation, mirror[8].rotation, mirror[2].type], [270, 180, 'square']);
    const vertical = paint(original, 3, 8, quarter, 'vertical');
    assert.deepEqual([vertical[2].rotation, vertical[8].rotation, vertical[6].type], [180, 0, 'square']);
    assert.equal(paint(original, 3, 0, half, 'none').filter((u) => u.type === 'hst').length, 1);
  });

  test('draft: a 12″ mirror exercise saves a linked block, cuts five squares and makes four HSTs in pairs', () => {
    const before = Q.store.exportProjectFile();
    const block = entry(draft({ name: '  Four corners  ' })), [saved] = fromFile(toFile(block));
    assert.equal(block.name, 'Four corners');
    assert.deepEqual(saved.clipboard, block.clipboard);
    assert.deepEqual(saved.clipboard.fabrics, fabrics.slice(0, 2));
    assert.deepEqual(decoded(saved), { size: 12, across: 3, cells: corners() });
    const state = stateOf(saved);
    assert.equal(state.pieces.length, 13);
    assert.ok(Q.blockMath.isIntact(state.blocks[0], state.pieces));
    assert.deepEqual(Q.quiltChecks.coverage(state, 12, 12), { minimumGap: 0, hasOverlap: false, uncertain: false });
    state.quilt.sewing = { triangles: 'sew', triangleSquares: 'twoAtATime' };
    const guide = Q.cuttingPage.build(state);
    assert.deepEqual(guide.fabrics.flatMap((f) => f.rows.map((r) => [f.name, r.count, r.recipe.cutW, r.recipe.cutH])), [
      ['Navy', 2, 4.875, 4.875], ['Navy', 5, 4.5, 4.5], ['Cream', 2, 4.875, 4.875],
    ]);
    assert.deepEqual(guide.sewing.groups.map((g) => [g.needed, g.sewings, g.trimTo]), [[4, 2, [4.5, 4.5]]]);
    state.quilt.seamAllowance = 0.375;
    assert.deepEqual(Q.cuttingPage.build(state).sewing.groups[0].trimTo, [4.75, 4.75]);
    assert.equal(Q.store.exportProjectFile(), before);
  });

  test('draft: every hourglass turn survives odd eighths, file rounding and Sew first', () => {
    const cells = [0, 90, 180, 270].map((rotation) => ({ ...quarter, rotation }));
    const [block] = fromFile(toFile(entry(draft({ size: 8.25, across: 2, cells }))));
    assert.deepEqual(decoded(block), { size: 8.25, across: 2, cells });
    const state = stateOf(block);
    state.quilt.sewing = { triangles: 'sew' };
    const guide = Q.cuttingPage.build(state);
    assert.deepEqual(guide.sewing.groups.map((g) => [g.set, g.needed, g.trimTo]), [['hourglasses', 4, [4.625, 4.625]]]);
    assert.deepEqual(guide.checks.filter((c) => c.level === 'warn'), []);
  });

  test('draft: recover existing blocks by geometry, including interleaved patches and multiple fabric pairs', () => {
    const samples = new Map(fx.sampleBlocks().map((block) => [block.slug, block]));
    const pinwheel = decoded(samples.get('pinwheel'));
    assert.deepEqual(pinwheel.cells.map((u) => u.rotation), [90, 180, 0, 270]);
    const ohio = decoded(samples.get('ohio-star'));
    assert.deepEqual(ohio.cells.map((u) => u.type === 'qst' ? u.rotation : null), [null, 0, null, 270, null, 90, null, 180, null]);
    const cubes = decoded(Q.squareCubes.blocks()[0]);
    assert.deepEqual([cubes.across, cubes.cells.filter((u) => u.type === 'hst').length], [6, 24]);
    assert.equal(decoded(samples.get('card-trick')), null);
    assert.equal(decoded(samples.get('log-cabin')), null);
  });

  test('draft: opening an unchanged linked block preserves omitted optional fills', () => {
    const state = fx.sampler(), block = state.blocks.find((b) => b.name === 'Ohio Star');
    for (const part of block.parts) delete part.fill;
    const spec = { name: block.name, ...read(block, state.shapes) };
    const change = Q.blockDraft.updateLinked(state, block.id, spec, Q.store.uid);
    assert.ok(change.unchanged);
    assert.equal(change.tree.blocks, state.blocks);
  });

  test('draft: editing a fabric uses the existing Ohio Star parts in both copies of the 48″ sampler', () => {
    const state = fx.framedSampler(true);
    const ohio = state.blocks.find((d) => d.name === 'Ohio Star');
    const original = Q.store.exportProjectFile(state);
    const spec = { name: ohio.name, ...read(ohio, state.shapes) };
    const update = (cells) => Q.blockDraft.updateLinked(state, ohio.id, { ...spec, cells }, () => {
      throw new Error('A fabric edit must not allocate ids');
    });
    const same = update(spec.cells);
    assert.ok(same.unchanged);
    assert.equal(same.tree.blocks, state.blocks);
    const cells = paint(spec.cells, 3, 0, { ...spec.cells[0], primary: fx.cloth(state, 'Mustard') });
    const change = update(cells), next = Q.editCore.preview(state, change);
    assert.equal(change.count, 2);
    assert.equal(next.order, state.order);
    assert.equal(next.layout, state.layout);
    const changed = next.pieces.filter((p, i) => p.fabricId !== state.pieces[i].fabricId);
    assert.equal(changed.length, 2);
    assert.ok(changed.every((p) => p.block.id === ohio.id && p.fabricId === cells[0].primary));
    assert.deepEqual(next.pieces.map((p) => p.block), state.pieces.map((p) => p.block));
    assert.equal(Q.store.exportProjectFile(state), original);
    const reopened = fx.viewFile(JSON.parse(Q.store.exportProjectFile(next)));
    assert.deepEqual(reopened.pieces, next.pieces);
    assert.deepEqual(read(reopened.blocks.find((b) => b.id === ohio.id), reopened.shapes).cells, cells);
  });

  test('draft: updating an hourglass moves its four parts without reordering any layer', () => {
    const state = stateOf(entry(draft({ cells: Array(4).fill(quarter), size: 8.25, across: 2 })));
    const b = state.blocks[0], spec = read(b, state.shapes);
    const cells = paint(spec.cells, 2, 3, { ...quarter, rotation: 270 });
    const update = Q.blockDraft.updateLinked(state, b.id, { ...spec, cells, name: 'Turned' }, Q.store.uid);
    const next = Q.editCore.preview(state, update);
    assert.equal(next.order, state.order);
    assert.deepEqual(read(next.blocks[0], next.shapes).cells, cells);
    assert.equal(next.blocks[0].name, 'Turned');
    assert.deepEqual(fx.viewFile(JSON.parse(Q.store.exportProjectFile(next))).pieces, next.pieces);
  });

  test('draft: matching another My block keeps the designs independent through undo and reopening', async () => {
    const { state, uid, exportProjectFile } = Q.store;
    const saved = (cells) => fromFile(toFile(entry(draft({ name: 'My block', cells }))))[0];
    const squares = Array(9).fill(square), solid = saved(squares), split = saved(paint(squares, 3, 0, half));
    solid.copy = { rotation: 270, flipX: -1, flipY: 1 };
    const first = stateOf(solid), gridId = first.layout.centre.grids[0].id;
    const row = Q.editCore.preview(first, Q.blocks.changeBlocks(first, gridId, { across: 3, down: 1 }, uid));
    const mixed = Q.editCore.preview(row, Q.gridEdits.place(row, gridId, 1, split, uid));
    const links = (s) => s.layout.centre.grids.map((g) => [g.block, g.cells.map((c) => [c.block, c.copy])]);
    // Draw the last part of the left copy beneath the entire middle copy.
    const [left, middle, right] = mixed.layout.centre.grids[0].cells.map((c) => Object.values(c.ids));
    const order = [left.pop(), ...middle, ...left, ...right];
    Q.store.importProjectFile(exportProjectFile({ ...mixed, order }));
    try {
      const [source, other] = state.blocks, before = exportProjectFile();
      const spec = { name: other.name, ...read(other, state.shapes) };
      const change = Q.blockDraft.updateLinked(state, source.id, spec, uid);
      assert.deepEqual([change.blockId, change.count], [source.id, 2]);
      assert.deepEqual(Q.quiltEdits.applyChange(change), { applied: true });
      assert.deepEqual(state.blocks, [{ ...other, id: source.id }, other]);
      assert.deepEqual(links(state), links(mixed));
      assert.deepEqual(state.pieces.map((p) => p.origin.cell),
        [0, ...Array(10).fill(1), ...Array(9).fill(0), ...Array(10).fill(2)]);
      const updated = exportProjectFile();
      assert.deepEqual(Q.store.undo(), { applied: true });
      assert.equal(exportProjectFile(), before);
      assert.deepEqual(Q.store.redo(), { applied: true });
      assert.equal(exportProjectFile(), updated);
      const reopened = fx.viewFile(JSON.parse(updated));
      assert.deepEqual(links(reopened), links(mixed));
      const cream = fx.cloth(reopened, 'Cream');
      const piece = reopened.pieces.find((p) => p.block.id === source.id && p.fabricId !== cream);
      const recoloured = Q.editCore.preview(reopened, Q.quiltEdits.assignFabric(reopened, [piece.id], cream));
      assert.deepEqual(recoloured.blocks[1], other);
      assert.deepEqual([0, 1, 2].map((i) => recoloured.pieces.filter((p) =>
        p.origin.cell === i && p.fabricId === cream).length), [2, 1, 2]);
    } finally {
      await Q.store.saveNow();
    }
  });

  test('draft: changing the number of units needs no spare definition even in a full library', () => {
    const count = Q.blockMath.LIMITS.definitions, across = 25, down = count / across;
    const first = stateOf(entry(draft({ size: 2, across: 1, cells: [square] })));
    const grid = first.layout.centre.grids[0];
    const full = Q.editCore.preview(first, Q.blocks.changeBlocks(first, grid.id, { across, down }, Q.store.uid));
    const blocks = full.layout.centre.grids[0].cells.map((cell, i) => {
      if (!i) return first.blocks[0];
      cell.block = 'block_' + i;
      return { ...first.blocks[0], id: cell.block };
    });
    const state = fx.viewFile(JSON.parse(Q.store.exportProjectFile({ ...full, blocks })));
    const spec = draft({ size: 2, across: 2, cells: Array(4).fill(square) });
    const change = Q.blockDraft.updateLinked(state, blocks[1].id, spec, Q.store.uid);
    const next = Q.editCore.preview(state, change);
    assert.deepEqual(next.blocks.map((b) => b.id), blocks.map((b) => b.id));
    assert.equal(next.blocks[1].parts.length, 4);
    assert.equal(next.pieces.length, count + 3);
    assert.deepEqual(fx.viewFile(JSON.parse(Q.store.exportProjectFile(next))).pieces, next.pieces);
  });

  test('draft: reject gaps, wrong triangle pairs, conflicting quarter fabrics and off-grid edits', () => {
    const { clipboard } = entry(draft({ size: 4, across: 1, cells: [quarter] }));
    const { parts } = clipboard.blocks[0];
    const changed = (parts) => read({ ...clipboard.blocks[0], parts }, clipboard.shapes);
    assert.equal(changed(parts.slice(1)), null);
    assert.equal(changed([parts[0], parts[1], parts[0], parts[1]]), null);
    assert.equal(changed([{ ...parts[0], x: parts[0].x + 0.01 }, ...parts.slice(1)]), null);
    assert.equal(changed([{ ...parts[0], fabricId: 'unused' }, ...parts.slice(1)]), null);
    assert.equal(changed([{ ...parts[0], rotation: 45 }, ...parts.slice(1)]), null);
    const pair = entry(draft({ size: 4, across: 1, cells: [half] }));
    pair.clipboard.blocks[0].parts[1].rotation = 90;
    assert.equal(decoded(pair), null);
  });

  test('draft: flipping triangle shapes and positioning a print survive editing an adjoining cell', () => {
    const block = entry(draft()), { parts } = block.clipboard.blocks[0];
    Object.assign(parts[0], { flipX: -1, rotation: 270, fill: { rotation: 30, zoom: 1.5, offsetX: 0.5 } });
    const grid = decoded(block);
    assert.equal(grid.cells[0].rotation, 0);
    const edited = entry(draft({ cells: paint(grid.cells, 3, 4, quarter) }));
    assert.deepEqual(edited.clipboard.blocks[0].parts[0], parts[0]);
    assert.deepEqual(decoded(edited).cells[4], quarter);
  });
})();
