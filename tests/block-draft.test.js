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
    const samples = new Map(Q.blockLibrary.samples().map((block) => [block.slug, block]));
    const pinwheel = decoded(samples.get('pinwheel'));
    assert.deepEqual(pinwheel.cells.map((u) => u.rotation), [90, 180, 0, 270]);
    const ohio = decoded(samples.get('ohio-star'));
    assert.deepEqual(ohio.cells.map((u) => u.type === 'qst' ? u.rotation : null), [null, 0, null, 270, null, 90, null, 180, null]);
    const cubes = decoded(Q.squareCubes.blocks()[0]);
    assert.deepEqual([cubes.across, cubes.cells.filter((u) => u.type === 'hst').length], [6, 24]);
    assert.equal(decoded(samples.get('card-trick')), null);
    assert.equal(decoded(samples.get('log-cabin')), null);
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
