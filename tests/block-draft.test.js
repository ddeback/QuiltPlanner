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
  const reopen = (s) => fx.viewFile(JSON.parse(Q.store.exportProjectFile(s)));
  const repeat = (s, across, down) => Q.editCore.preview(s, Q.blocks.changeBlocks(s,
    s.layout.centre.grids[0].id, { across, down }, Q.store.uid));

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

  test('draft: authored units survive reversed layers, library reuse and editing by part ID', () => {
    const cells = [half, square, quarter, { ...half, rotation: 270 }];
    const block = entry(draft({ across: 2, cells })), [source] = block.clipboard.blocks;
    const ids = source.parts.map((p) => p.id);
    assert.deepEqual(source.construction, { across: 2, units: [
      { type: 'hst', partIds: ids.slice(0, 2) }, { type: 'square', partIds: ids.slice(2, 3) },
      { type: 'qst', partIds: ids.slice(3, 7) }, { type: 'hst', partIds: ids.slice(7) },
    ] });
    source.parts.reverse();
    block.clipboard.pieces.reverse();
    const [saved] = fromFile(toFile(block));
    assert.deepEqual(decoded(saved).cells, cells);
    const state = stateOf(saved), [definition] = state.blocks;
    const revised = paint(cells, 2, 2, { ...quarter, rotation: 90 });
    const update = Q.blockDraft.updateLinked(state, definition.id, draft({ across: 2, cells: revised }), Q.store.uid);
    const next = Q.editCore.preview(state, update);
    assert.deepEqual(next.blocks[0].construction, source.construction);
    assert.deepEqual(next.blocks[0].parts.map((p) => p.id), ids.reverse());
    assert.deepEqual(next.order, state.order);
    assert.deepEqual(read(next.blocks[0], next.shapes).cells, revised);
    assert.deepEqual(decoded(saved).cells, cells);
  });

  test('draft: repeated resize and reopen keeps exact quarter centres, order and editable units', () => {
    const cells = [0, 90, 180, 270].map((rotation) => ({ ...quarter, rotation }));
    const original = stateOf(entry(draft({ size: 8.25, across: 2, cells })));
    const [source] = original.blocks;
    assert.equal(source.parts[0].y, 1.03125);
    let state = original;
    for (const size of [10.123, 7.5625, 10.001, 9.5, 10.9925, 8.25]) {
      const resized = Q.editCore.preview(state, Q.resizeDesign.resize(state, size));
      state = fx.viewFile(JSON.parse(Q.store.exportProjectFile(resized)));
      const [definition] = state.blocks, current = read(definition, state.shapes);
      assert.deepEqual(current, { size, across: 2, cells });
      assert.deepEqual(definition.construction, source.construction);
      assert.deepEqual(state.order, original.order);
      const spec = { ...current, name: source.name, fabrics };
      assert.ok(Q.blockDraft.updateLinked(state, definition.id, spec, Q.store.uid).unchanged);
      assert.deepEqual(decoded(entry(spec, current)), current);
      if (size === 10.123) {
        const changed = { ...spec, cells: paint(cells, 2, 0, { ...quarter, rotation: 270 }) };
        const turned = Q.editCore.preview(state, Q.blockDraft.updateLinked(state, definition.id, changed, Q.store.uid));
        assert.equal(turned.blocks[0].parts[0].x, size / 8);
        assert.deepEqual(turned.order, state.order);
        assert.deepEqual(read(turned.blocks[0], turned.shapes).cells, changed.cells);
      }
    }
    assert.deepEqual(state.blocks, original.blocks);
    assert.deepEqual(state.pieces, original.pieces);
  });

  test('draft: stale, repeated and conflicting unit IDs are discarded without touching the parts', () => {
    const block = entry(draft()), { clipboard } = block, [source] = clipboard.blocks;
    const { construction, ...freeform } = source;
    assert.equal(read(freeform, clipboard.shapes), null);
    assert.deepEqual(Q.draftUnits.withConstruction(freeform, clipboard.shapes), source);
    for (const corrupt of [
      (c) => c.units.pop(),
      (c) => c.units.reverse(),
      (c) => { c.units[0].partIds[1] = c.units[0].partIds[0]; },
      (c) => { c.units[1].partIds[0] = 'gone'; },
      (c) => { c.units[0].type = 'qst'; },
      (c) => { c.across = 13; },
      (c) => { c.units[1] = null; },
    ]) {
      const damaged = { ...source, construction: structuredClone(construction) };
      corrupt(damaged.construction);
      assert.equal(read(damaged, clipboard.shapes), null);
      const repaired = Q.draftUnits.withConstruction(damaged, clipboard.shapes);
      assert.deepEqual(repaired, freeform);
      assert.equal(repaired.parts, source.parts);
    }
    const state = stateOf(block);
    const moved = Q.editCore.preview(state, Q.quiltEdits.moveBy(state, [state.order[6]], 0.125, 0));
    assert.ok(!Object.hasOwn(moved.blocks[0], 'construction'));
    assert.equal(read(moved.blocks[0], moved.shapes), null);
    assert.ok(Q.draftUnits.validConstruction(source, clipboard.shapes));
  });

  test('draft: changing a fabric preserves seams until the two-colour diagram is available again', () => {
    const state = stateOf(entry(draft())), [id] = state.order;
    for (const next of [null, 'cream']) {
      const edited = Q.editCore.preview(state, Q.quiltEdits.assignFabric(state, [id], next));
      const saved = fx.viewFile(JSON.parse(Q.store.exportProjectFile(edited)));
      assert.deepEqual(saved.blocks[0].construction, state.blocks[0].construction);
      assert.equal(read(saved.blocks[0], saved.shapes), null);
      const restored = Q.editCore.preview(saved, Q.quiltEdits.assignFabric(saved, [id], 'navy'));
      assert.deepEqual(read(restored.blocks[0], restored.shapes).cells, corners());
    }
  });

  test('draft: creating blocks from samples records interleaved patches and multiple fabric pairs', () => {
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

  test('draft: linked edits and saved variations keep a 40⅛″ checkerboard at its trimmed size', () => {
    const { uid } = Q.store, { preview } = Q.editCore;
    const row = (s) => preview(s, Q.blocks.changeBlocks(s, s.layout.centre.grids[0].id, { across: 20, down: 1 }, uid));
    const base = stateOf(fx.sampleBlocks().find((b) => b.slug === 'nine-patch'));
    const [primary, secondary] = base.fabrics.map((f) => f.id);
    const bordered = preview(base, Q.piecedBorders.change(base,
      { width: 2, style: 'checkerboard', fabricId: primary, accentId: secondary, cornerId: primary }, uid));
    const ids = bordered.pieces.filter((p) => /^top:[01]:/.test(p.origin.slot)).map((p) => p.id);
    const loose = preview(bordered, Q.borders.unlinkBorder(bordered, 0, uid));
    const block = Q.blockLibrary.fromSelection(loose, ids, 'Checks');
    const start = row(stateOf(block)), source = reopen(preview(start, Q.resizeDesign.resize(start, 40.125)));
    const [definition] = source.blocks, original = read(definition, source.shapes);
    const renamed = { ...original, name: 'Small checks', fabrics: source.fabrics };
    const split = { ...renamed, cells: paint(original.cells, 2, 0, { ...half, primary, secondary }) };
    const linked = (spec) => reopen(preview(source, Q.blockDraft.updateLinked(source, definition.id, spec, uid)));
    const saved = (spec) => reopen(row(stateOf(fromFile(toFile(entry(spec, original)))[0])));

    // 40 units finish at 1.003125″ each. The trim includes two ¼″ allowances.
    const positions = (pieces) => pieces.map(({ x, y, rotation, fabricId }) => [x, y, rotation, fabricId]).sort();
    function check(state, changed) {
      assert.equal(state.pieces.length, changed ? 100 : 80);
      assert.ok(state.pieces.every((p) => p.exactCut));
      const squares = state.pieces.filter((p) => state.shapes.find((s) => s.id === p.shapeId).type === 'square');
      assert.equal(squares.length, changed ? 60 : 80);
      const kept = source.pieces.filter((p) => !changed || p.block.part !== definition.construction.units[0].partIds[0]);
      assert.deepEqual(positions(squares), positions(kept));
      const guide = Q.production.build(state);
      assert.equal(guide.sewnSize.status, 'verified');
      assert.equal(guide.sewnSize.measured.w, 40.125);
      const rows = guide.fabrics.flatMap((f) => f.rows);
      assert.equal(rows.length, changed ? 4 : 2);
      for (const { recipe } of rows) {
        assert.deepEqual(recipe.finished, [1.003125]);
        if (recipe.kind === 'rect') assert.deepEqual([recipe.cutW, recipe.trimTo], [1.625, [1.503125]]);
        else assert.deepEqual([recipe.shapeType, recipe.cutW, recipe.trim], ['hst', 2, true]);
      }
    }
    check(source, false);
    check(linked(renamed), false);
    check(saved(renamed), false);
    check(linked(split), true);
    check(saved(split), true);
  });

  test('draft: exact cuts follow individual parts through a repaint and a neighbouring rebuild', () => {
    const block = entry(draft({ across: 2, cells: [quarter, square, half, square] }));
    const [source] = block.clipboard.blocks;
    source.parts[1].exactCut = source.parts[6].exactCut = true;
    source.parts.reverse();
    const before = decoded(block);
    const repainted = paint(before.cells, 2, 0, { ...quarter, rotation: 90 });
    const cells = paint(repainted, 2, 1, half);
    const saved = entry({ ...before, name: 'Two changes', cells, fabrics }, before);
    const cuts = (b) => b.clipboard.blocks[0].parts.map((p) => !!p.exactCut);
    assert.deepEqual(cuts(saved), [false, true, false, false, false, false, false, true, false]);
    assert.deepEqual(cuts(entry({ ...before, name: 'New grid', across: 1, cells: [quarter], fabrics }, before)),
      [false, false, false, false]);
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

  test('draft: splitting and rejoining one unit leaves interleaved copies and a loose patch in place', () => {
    const { uid } = Q.store, { preview } = Q.editCore;
    const cells = [square, square, square, { ...square, primary: 'cream' }];
    const block = entry(draft({ across: 2, cells }));
    block.clipboard.blocks[0].parts.reverse();
    const pair = repeat(stateOf(block), 2, 1);
    const loose = preview(pair, Q.quiltEdits.addPiece(pair, pair.shapes[0].id, { at: [3, 3] }, uid));
    const overlay = loose.order.at(-1);
    const coloured = preview(loose, Q.quiltEdits.assignFabric(loose, [overlay], 'cream'));
    const [a, b, c, d, e, f, g, h] = pair.order;
    const original = reopen({ ...coloured, order: [h, b, e, c, d, overlay, f, a, g] });
    const [source] = original.blocks, before = read(source, original.shapes);
    const update = (s, cells) => Q.blockDraft.updateLinked(s, source.id, { ...before, name: source.name, cells }, uid);
    const split = update(original, paint(cells, 2, 3, half));
    const next = reopen(preview(original, split));
    const [left1, left2, right1, right2] = split.added;
    assert.equal(split.added.length, 4);
    assert.deepEqual(next.order, [right1, right2, b, e, c, left1, left2, overlay, f, a, g]);
    assert.deepEqual(next.blocks[0].construction.units.slice(0, 3), source.construction.units.slice(0, 3));
    assert.deepEqual(next.blocks[0].parts.slice(2), source.parts.slice(1));
    assert.deepEqual(next.pieces.filter((p) => original.order.includes(p.id)), original.pieces.filter((p) => p.id !== d && p.id !== h));
    assert.deepEqual(next.pieces.filter((p) => p.x === 3 && p.y === 3).map((p) => p.fabricId), ['cream', 'navy']);

    // Each pair loses one of its own slots even when the other copy sits between them.
    const crossed = reopen({ ...next, order: [right2, b, e, c, left1, overlay, f, right1, a, left2, g] });
    const join = update(crossed, cells), back = reopen(preview(crossed, join));
    const [left, right] = join.added;
    assert.equal(join.added.length, 2);
    assert.deepEqual(back.order, [right, b, e, c, left, overlay, f, a, g]);
    assert.deepEqual(read(back.blocks[0], back.shapes), before);
  });

  test('draft: a 23 × 23 Nine Patch split needs only two new triangles per copy', () => {
    const state = repeat(stateOf(fx.sampleBlocks().find((b) => b.slug === 'nine-patch')), 23, 23);
    const [source] = state.blocks, spec = { ...read(source, state.shapes), name: source.name };
    const [primary, secondary] = state.fabrics.map((f) => f.id);
    const cells = paint(spec.cells, 3, 8, { ...half, primary, secondary });
    const edit = Q.blockDraft.updateLinked(state, source.id, { ...spec, cells }, Q.store.uid);
    assert.ok(edit.ok, edit.message);
    assert.deepEqual([edit.count, edit.added.length], [529, 1058]);
    const next = reopen(Q.editCore.preview(state, edit));
    assert.equal(next.pieces.length, 5290);
    const [changed] = source.construction.units[8].partIds, fresh = new Set(edit.added);
    assert.deepEqual(next.order.filter((id) => !fresh.has(id)), state.pieces.filter((p) => p.block.part !== changed).map((p) => p.id));
    const all = Array(9).fill({ ...half, primary, secondary });
    const refused = Q.blockDraft.updateLinked(state, source.id, { ...spec, cells: all }, () => {
      throw new Error('Check the batch before allocating ids');
    });
    assert.ok(!refused.ok && refused.message.includes('fewer blocks'));
  });

  test('draft: a triangle repaint keeps the other print and both cut references on every copy and variation', () => {
    const print = { ...QTestStore.pastedImage, id: 'navy', directional: true };
    const changed = { ...half, secondary: 'unused' };
    const block = entry(draft({ across: 2, cells: [half, half, half, changed], fabrics: [print, ...fabrics.slice(1)] }));
    const four = repeat(stateOf(block), 2, 2);
    const fill = { rotation: 90, zoom: 1.25, offsetX: 0.75 };
    const start = reopen(Q.editCore.preview(four, Q.quiltEdits.setFill(four, [four.order[0]], fill)));
    const [source] = start.blocks, before = read(source, start.shapes);
    const spec = (brush) => ({ ...before, name: source.name, fabrics: start.fabrics, cells: paint(before.cells, 2, 0, brush) });
    const update = (brush) => Q.blockDraft.updateLinked(start, source.id, spec(brush), Q.store.uid);
    assert.ok(update(half).unchanged);
    const preview = entry(spec(changed), before);
    const [saved] = fromFile(toFile(preview));
    for (const state of [stateOf(preview), stateOf(saved), reopen(Q.editCore.preview(start, update(changed)))]) {
      const copies = state.layout.centre.grids[0].cells.length;
      const pieces = state.pieces.filter((p) => p.block.part === 'p1');
      assert.deepEqual(pieces.map((p) => p.fill), Array(copies).fill(fill));
      assert.equal(read(state.blocks[0], state.shapes).cells[0].secondary, 'unused');
      const guide = Q.cuttingPage.build(state);
      assert.deepEqual(guide.fabrics[0].rows.map((r) => r.count), [3 * copies, copies]);
      assert.deepEqual(guide.fabrics[0].rows[1].pieceIds, pieces.map((p) => p.id));
      const page = Q.cuttingPage.guideHtml(guide, state, () => '', { print: true });
      assert.ok(page.includes('A1 (print 0°)') && page.includes('A2 (print 90°)'));
    }
  });

  test('draft: a fill brush preserves individual reflected placements only on unchanged hourglass members', () => {
    const placements = [0, 1, 2, 3].map((i) => ({ flipX: -1, flipY: 1, fill: { offsetX: i + 1 } }));
    const block = entry(draft({ across: 2, cells: [
      { ...quarter, placements }, { ...quarter, placements, rotation: 90 }, { ...half, placements }, square,
    ] }));
    const original = decoded(block);
    assert.deepEqual(original.cells[0].placements, placements);
    const brush = { ...quarter, primary: 'unused' };
    const spec = draft({ across: 2, cells: Array(4).fill(brush) });
    const state = { ...stateOf(block), fabrics };
    const linked = Q.blockDraft.updateLinked(state, state.blocks[0].id, spec, Q.store.uid);
    const applied = reopen(Q.editCore.preview(state, linked));
    const reset = { flipX: 1, flipY: 1, fill: {} };
    for (const result of [decoded(entry(spec, original)), read(applied.blocks[0], applied.shapes)]) {
      assert.deepEqual(result.cells[0].placements, [reset, placements[1], reset, placements[3]]);
      for (const unit of result.cells.slice(1)) assert.deepEqual(unit, brush);
    }
  });

  test('draft: matching another My block keeps the designs independent through undo and reopening', async () => {
    const { state, uid, exportProjectFile } = Q.store;
    const squares = Array(9).fill(square), spec = draft({ name: 'My block', cells: squares });
    const [solid] = fromFile(toFile(entry(spec)));
    // Save the same split from a separate quilt so even the surviving
    // local part ids match the design we'll make in the two outer cells.
    const otherQuilt = { ...stateOf(solid), fabrics };
    const splitEdit = Q.blockDraft.updateLinked(otherQuilt, otherQuilt.blocks[0].id,
      { ...spec, cells: paint(squares, 3, 0, half) }, uid);
    const [split] = fromFile(exportProjectFile(Q.editCore.preview(otherQuilt, splitEdit)));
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
    assert.equal(next.blocks[1].construction.across, 2);
    assert.ok(Q.draftUnits.validConstruction(next.blocks[1], next.shapes));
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
