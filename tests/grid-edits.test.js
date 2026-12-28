/* Cell edits must survive the normal save/open path, including when
 * a new design replaces the last copy of a grid's original default. */
(function () {
  'use strict';

  const { editable, swap, place, fillEmpty, checkerboard, replaceLinked } = Q.gridEdits;
  const { fromFile, fromSelection, stateOf, toFile } = Q.blockLibrary;
  const { uid, exportProjectFile } = Q.store;
  const { applyBlockEdit: apply } = fx;
  const grid = (s) => s.layout.centre.grids[0];
  const ids = (s, index) => Object.values(grid(s).cells[index].ids);
  const design = (s, index) => grid(s).cells[index].block || grid(s).block;
  const reopen = (s) => fx.viewFile(JSON.parse(exportProjectFile(s)));
  const refused = (change, text) => assert.ok(!change.ok && change.message.includes(text), change.message);
  const turn = { rotation: 90, flipX: -1, flipY: 1 };

  function checkFile(s) {
    const result = reopen(s);
    assert.deepEqual(result.layout, s.layout);
    assert.deepEqual(result.pieces, s.pieces);
    assert.deepEqual(result.order, s.order);
    assert.equal(new Set(s.order).size, s.pieces.length);
    assert.deepEqual(result.blocks, s.blocks);
  }

  // Different one-block files can use the same ids for unrelated records.
  function solid(name, size = 12) {
    const shape = fx.shape('square', { size }, 'sq'), fabric = fx.fabric(name, 'cloth');
    const block = fx.design(fx.state({ shapes: [shape], fabrics: [fabric], pieces: [fx.at(shape, 0, 0, { fabricId: fabric.id })] }));
    return fromSelection(block, block.order, name);
  }

  function repeat(entry, across, down, options = {}) {
    const state = stateOf(entry);
    return apply(state, Q.blocks.changeBlocks(state, grid(state).id, { across, down, ...options }, uid));
  }

  function layeredBlock({ redFirst = false } = {}) {
    const shapes = [12, 6].map((size) => fx.shape('square', { size }));
    const fabrics = [fx.fabric('Blue', 'blue'), { ...fx.fabric('Red', 'red'), color: '#ff0000' }];
    const pieces = shapes.map((shape, i) => fx.piece(shape, { x: 6, y: 6, fabricId: fabrics[i].id }));
    if (redFirst) pieces.reverse();
    const state = fx.design(fx.state({ shapes, fabrics, pieces }));
    return fromFile(toFile(fromSelection(state, state.order, 'Layered squares')))[0];
  }

  function redOnBlue() {
    const hidden = stateOf(layeredBlock({ redFirst: true }));
    const visible = apply(hidden, Q.quiltEdits.reorder(hidden, [hidden.order[0]], 'front'));
    return fromFile(toFile(fromSelection(visible, visible.order)))[0];
  }

  test('grid growth: a red square brought to the front stays visible after library import, paste and reopening', () => {
    const saved = redOnBlue();
    const blank = fx.design(fx.state({ quilt: { width: 12, height: 12 } }));
    const pasted = reopen(apply(blank, Q.quiltEdits.paste(blank, saved.clipboard, { corner: [0, 0] }, uid)));
    const name = p => pasted.fabrics.find(f => f.id === p.fabricId).name;
    assert.deepEqual(pasted.blocks[0].parts.map(name), ['Red', 'Blue']);
    assert.deepEqual(pasted.pieces.map(name), ['Blue', 'Red']);
    const { id } = grid(pasted), edit = Q.blocks.changeBlocks(pasted, id, { across: 3, down: 1 }, uid);
    const row = reopen(Q.editCore.preview(pasted, edit));
    for (const i of [0, 1, 2]) {
      assert.deepEqual(row.pieces.filter(p => p.origin.cell === i).map(name), ['Blue', 'Red']);
      assert.ok(place(row, id, i, saved, uid).unchanged);
    }
    assert.deepEqual(row.blocks, pasted.blocks);
    assert.deepEqual(row.order, pasted.order.concat(edit.added));
  });

  const cellLayers = (state, gridId, index) => state.pieces
    .filter(p => p.origin.node === gridId && p.origin.cell === index).map(p => p.fabricId);

  test('grid growth: placing a local design in another grid carries its layers into the new copies', () => {
    const saved = redOnBlue(), source = stateOf(saved);
    const other = fx.sampleBlocks().find(b => b.slug === 'nine-patch');
    const two = reopen(apply(source, Q.quiltEdits.paste(source, other.clipboard, { corner: [30, 0] }, uid)));
    const { id } = two.layout.centre.grids[1];
    const local = reopen(Q.editCore.preview(two, place(two, id, 0, grid(two).block, uid)));
    assert.deepEqual(cellLayers(local, id, 0), ['blue', 'red']);
    assert.ok(place(local, id, 0, saved, uid).unchanged);
    const row = reopen(Q.editCore.preview(local, Q.blocks.changeBlocks(local, id, { across: 3, down: 1 }, uid)));
    for (const i of [0, 1, 2]) assert.deepEqual(cellLayers(row, id, i), ['blue', 'red']);
  });

  test('grid growth: replacing linked blocks uses the local layers of each destination grid', () => {
    const saved = redOnBlue(), pair = repeat(saved, 2, 1);
    const pasted = apply(pair, Q.quiltEdits.paste(pair, saved.clipboard, { corner: [30, 0] }, uid));
    const [left, right] = pasted.layout.centre.grids;
    const both = apply(pasted, Q.blocks.changeBlocks(pasted, right.id, { across: 2, down: 1 }, uid));
    const green = solid('Green');
    const one = apply(both, place(both, left.id, 1, green, uid));
    const mixed = apply(one, place(one, right.id, 1, green, uid));
    const blue = mixed.pieces.find(p => p.origin.node === right.id && p.fabricId === 'blue');
    const start = apply(mixed, Q.quiltEdits.reorder(mixed, [blue.id], 'front'));
    const change = replaceLinked(start, design(start, 1), left.block, uid);
    assert.equal(change.count, 2);
    const row = reopen(Q.editCore.preview(start, change));
    for (const i of [0, 1]) {
      assert.deepEqual(cellLayers(row, left.id, i), ['blue', 'red']);
      assert.deepEqual(cellLayers(row, right.id, i), ['red', 'blue']);
    }
  });

  test('grid growth: a local layer override and loose patches keep their drawing slots', () => {
    const pair = repeat(layeredBlock(), 2, 1), { id } = grid(pair);
    const [blue, red, otherBlue, otherRed] = pair.order;
    const loose = apply(pair, Q.quiltEdits.addPiece(pair, pair.shapes[0].id, { at: [6, 6] }, uid));
    const top = apply(loose, Q.quiltEdits.addPiece(loose, pair.shapes[1].id, { at: [18, 6] }, uid));
    const [between, overlay] = top.order.slice(-2);
    // The second copy draws first, but the first cell supplies the layers
    // for new copies. The loose overlay above the grid stays above it.
    const start = reopen({ ...top, order: [otherBlue, red, between, otherRed, blue, overlay] });
    const edit = Q.blocks.changeBlocks(start, id, { across: 3, down: 1 }, uid);
    const row = reopen(Q.editCore.preview(start, edit));
    assert.deepEqual(row.order, [otherBlue, red, between, otherRed, blue, ...edit.added, overlay]);
    assert.deepEqual(grid(row).cells.slice(0, 2), grid(start).cells);
    assert.deepEqual(row.layout.centre.pieces, start.layout.centre.pieces);
    assert.deepEqual(cellLayers(row, id, 2), ['red', 'blue']);
  });

  test('grid growth: new cells and local fills share the layers of the first matching design', () => {
    const pair = repeat(layeredBlock(), 2, 1), { id, block } = grid(pair);
    const mixed = apply(pair, place(pair, id, 0, solid('Green'), uid));
    const source = apply(mixed, Q.quiltEdits.reorder(mixed, [ids(mixed, 1)[0]], 'front'));
    const grow = s => reopen(Q.editCore.preview(s, Q.blocks.changeBlocks(s, id, { across: 3, down: 1 }, uid)));
    const row = grow(source);
    assert.deepEqual(cellLayers(row, id, 2), ['red', 'blue']);
    const hole = apply(row, Q.quiltEdits.removePieces(row, ids(row, 2)));
    const filled = reopen(Q.editCore.preview(hole, fillEmpty(hole, id, block, uid)));
    assert.deepEqual(cellLayers(filled, id, 2), ['red', 'blue']);
    // With no linked copies left, the definition supplies the layers.
    const independent = apply(source, Q.blocks.unlink(source, ids(source, 1)));
    assert.deepEqual(cellLayers(grow(independent), id, 2), ['blue', 'red']);
  });

  test.each('grid edits: reuse after resize and reopen keeps the linked Nine Patches and their ids',
    [[10, 21], [11, 25], [13, 30], [14, 29], [16, 33], [17, 35]].map(([side, width]) =>
      ({ label: side + '″ block via ' + width + '″', side, width })), ({ side, width }) => {
      const resize = (s, w) => reopen(apply(s, Q.resizeDesign.resize(s, w)));
      const single = resize(stateOf(fx.sampleBlocks().find((b) => b.slug === 'nine-patch')), side);
      const [saved] = fromFile(toFile(fromSelection(single, single.order)));
      const { id } = grid(single);
      const pair = reopen(apply(single, Q.blocks.changeBlocks(single, id, { across: 2, down: 1 }, uid)));
      assert.ok(place(pair, id, 0, saved, uid).unchanged);
      const back = resize(resize(pair, width), 2 * side);
      const change = place(back, id, 0, saved, uid);
      assert.ok(change.unchanged);
      const reused = reopen(apply(back, change));
      assert.deepEqual(reused.order, pair.order);
      assert.deepEqual(reused.blocks, back.blocks);
      const first = reused.pieces[0], fabric = reused.fabrics.find((f) => f.id !== first.fabricId);
      const edited = reopen(apply(reused, Q.quiltEdits.assignFabric(reused, [first.id], fabric.id)));
      const copies = edited.pieces.filter((p) => p.block.part === first.block.part);
      assert.deepEqual(copies.map((p) => p.fabricId), [fabric.id, fabric.id]);
    });

  test.each('grid edits: equivalent file encodings keep one Nine Patch and one Cream stock', [
    { label: 'hex case', custom: false },
    { label: 'custom shape with omitted parameters', custom: true },
  ], ({ custom }) => {
    const pair = repeat(fx.sampleBlocks().find(b => b.slug === 'nine-patch'), 2, 1);
    const cream = fx.cloth(pair, 'Cream'), file = JSON.parse(exportProjectFile(pair));
    file.quilt.onHand = { [cream]: { amount: 1, unit: 'yard' } };
    const swatch = file.fabrics.find(f => f.id === cream);
    if (custom) {
      const { id, name, points } = pair.shapes[0];
      file.shapes[0] = { id, name, type: 'custom', points };
      delete file.blocks[0].construction;
    } else swatch.color = '#F3EAD8';

    const source = JSON.stringify(file), [saved] = fromFile(source);
    const original = fx.viewFile(file);
    assert.ok(place(original, grid(original).id, 1, saved, uid).unchanged);
    // A different writer (including the editor) can spell the same record differently.
    if (custom) file.shapes[0].params = null;
    else swatch.color = '#f3ead8';
    const state = fx.viewFile(file), before = exportProjectFile(state);
    const change = place(state, grid(state).id, 1, fromFile(source)[0], uid);
    assert.ok(change.unchanged);
    const reused = reopen(Q.editCore.preview(state, change));
    assert.equal(exportProjectFile(reused), before);
    assert.equal(reused.blocks.length, 1);
    assert.deepEqual(reused.order, pair.order);
    const rows = Q.cuttingPage.build(reused).fabrics.filter(f => f.name === 'Cream');
    assert.deepEqual(rows.map(f => [f.fabricId, f.amount.value, f.have, f.buy.toBuy]), [[cream, 0.25, 1, 0]]);

    const first = reused.pieces.find(p => p.fabricId !== cream);
    const edited = reopen(apply(reused, Q.quiltEdits.assignFabric(reused, [first.id], cream)));
    assert.deepEqual(edited.pieces.filter(p => p.block.part === first.block.part).map(p => p.fabricId), [cream, cream]);
    assert.equal(edited.pieces.length, 18);
    assert.deepEqual(edited.order, pair.order);
  });

  test('grid edits: short hex matches the same solid only with the same name, grain and stock', () => {
    const short = { id: 'a', kind: 'color', color: '#aBc', name: 'Blue', boughtAs: 'yard' };
    const full = { id: 'b', kind: 'color', color: '#AABBCC', name: 'Blue' };
    assert.ok(Q.patchLibrary.sameFabric(short, full));
    assert.equal(Q.sameValue(short, { ...short, color: full.color }), false);
    for (const change of [{ color: '#AABBCD' }, { name: 'Sky' }, { directional: true }, { boughtAs: 'charm' }])
      assert.equal(Q.patchLibrary.sameFabric(short, { ...full, ...change }), false);
  });

  test('grid edits: returning to yardage keeps a saved Nine Patch linked to its original stock', async () => {
    const pair = repeat(fx.sampleBlocks().find((b) => b.slug === 'nine-patch'), 2, 1);
    const { state } = Q.store;
    Q.store.importProjectFile(exportProjectFile(pair));
    try {
      const cream = fx.cloth(state, 'Cream');
      Q.store.setGuideState({ onHand: { [cream]: { amount: 1, unit: 'yard' } } });
      const [saved] = fromFile(toFile(fromSelection(state, ids(state, 1))));
      Q.store.updateFabric(cream, { boughtAs: 'fatQuarter' });
      assert.ok(place(state, grid(state).id, 1, saved, uid).fabrics.length, 'different stock stays separate');
      Q.store.updateFabric(cream, { boughtAs: 'yard' });
      const change = place(state, grid(state).id, 1, saved, uid);
      const reused = reopen(Q.editCore.preview(state, change));
      const rows = Q.cuttingPage.build(reused).fabrics.filter((f) => f.name === 'Cream');
      assert.deepEqual(rows.map((f) => [f.fabricId, f.amount.value, f.have, f.buy.toBuy]), [[cream, 0.25, 1, 0]]);
      assert.ok(change.unchanged);
      assert.deepEqual(reused.order, pair.order);
      assert.deepEqual(reused.blocks, pair.blocks);
      assert.deepEqual(reused.fabrics, pair.fabrics);
    } finally { await Q.store.saveNow(); }
  });

  test('grid edits: saved definitions still distinguish small edits, construction, print placement and stock', () => {
    const entry = fx.sampleBlocks().find((b) => b.slug === 'nine-patch');
    entry.clipboard.blocks[0].parts[0].fill = { zoom: 1 };
    const pair = repeat(entry, 2, 1);
    for (const edit of [
      (d) => { d.parts[0].x += 1e-10; },
      (d) => { d.parts[0].scale += 1e-10; },
      (d) => { d.parts[0].fill.zoom += Number.EPSILON; },
      (d) => { d.parts[0].exactCut = true; },
      (d) => { delete d.construction; },
      (d, fabrics) => { fabrics[0].boughtAs = 'fatQuarter'; },
      (d, fabrics) => { fabrics[0].boughtAs = 'bolt'; },
    ]) {
      const changed = structuredClone(entry);
      edit(changed.clipboard.blocks[0], changed.clipboard.fabrics);
      const replaced = reopen(Q.editCore.preview(pair, place(pair, grid(pair).id, 0, changed, uid)));
      assert.equal(replaced.blocks.length, 2);
      assert.ok(design(replaced, 0) !== design(replaced, 1));
      assert.deepEqual(ids(replaced, 1), ids(pair, 1));
    }
  });

  test.each('grid edits: reapply a saved block only in its original drawing slots', [
    { label: 'same pose' }, { label: 'new turn and mirror', copy: turn },
  ], async ({ copy }) => {
    const saved = layeredBlock(), pair = repeat(saved, 2, 1);
    const [blue, red] = ids(pair, 0), [otherBlue, otherRed] = ids(pair, 1);
    const entry = copy ? { ...saved, copy } : saved;
    // Bring the background in front of the red square, leaving both
    // patches of another linked copy between the target's patches.
    const changed = apply(pair, Q.quiltEdits.reorder(pair, [blue], 'front'));
    const { state } = Q.store;
    Q.store.importProjectFile(exportProjectFile(changed));
    try {
      const before = exportProjectFile(), g = grid(state);
      assert.deepEqual(state.order, [red, otherBlue, otherRed, blue]);
      assert.ok(place(state, g.id, 0, g.block, uid).unchanged, 'a local id has no saved layer order');
      const edit = place(state, g.id, 0, entry, uid);
      assert.deepEqual([edit.count, edit.added], [1, []]);
      const preview = Q.editCore.preview(state, edit);
      assert.deepEqual(preview.order, [blue, otherBlue, otherRed, red]);
      assert.deepEqual(preview.pieces.map((p) => p.fabricId), ['blue', 'blue', 'red', 'red']);
      assert.deepEqual(grid(preview).cells[0].ids, g.cells[0].ids);
      assert.deepEqual(grid(preview).cells[0].copy, entry.copy);
      assert.deepEqual(grid(preview).cells[1], g.cells[1]);
      assert.equal(exportProjectFile(), before);
      assert.deepEqual(Q.quiltEdits.applyChange(edit), { applied: true });
      assert.equal(exportProjectFile(), exportProjectFile(preview));
      checkFile(state);
      assert.ok(place(state, g.id, 0, entry, uid).unchanged);
      assert.deepEqual(Q.store.undo(), { applied: true });
      assert.equal(exportProjectFile(), before);
      assert.equal(Q.store.canUndo(), false);
    } finally { await Q.store.saveNow(); }
  });

  test('grid edits: a saved checkerboard design can have a different order from its definition', () => {
    const entry = layeredBlock(), row = repeat(entry, 3, 1), { id } = grid(row);
    const mixed = apply(row, place(row, id, 1, solid('Green'), uid));
    const [a, b] = ids(mixed, 0), [c] = ids(mixed, 1), [d, e] = ids(mixed, 2);
    const start = reopen({ ...mixed, order: [a, d, c, b, e] });
    const file = JSON.parse(toFile(entry));
    file.order.reverse();
    const [reversed] = fromFile(JSON.stringify(file));
    const alternate = design(start, 1);
    const edit = checkerboard(start, id, reversed, alternate, uid);
    assert.deepEqual([edit.count, edit.added], [2, []]);
    const next = Q.editCore.preview(start, edit);
    assert.deepEqual(next.order, [b, e, c, a, d]);
    assert.deepEqual(next.layout, start.layout);
    assert.ok(checkerboard(next, id, reversed, alternate, uid).unchanged);
    assert.ok(checkerboard(next, id, design(next, 0), alternate, uid).unchanged);
    checkFile(next);
  });

  test.each('grid edits: replacing the left block leaves a loose appliqué above it', [
    { label: 'one patch', replacement: () => solid('Gold') },
    { label: 'extra patches', replacement: layeredBlock },
  ], async ({ replacement }) => {
    const row = repeat(solid('Green'), 2, 1), [left, right] = row.order;
    const placed = apply(row, Q.quiltEdits.paste(row, solid('Appliqué', 6).clipboard, { corner: [3, 3] }, uid));
    const overlay = placed.order.at(-1);
    const loose = apply(placed, Q.quiltEdits.unlinkPieces(placed, [overlay], uid));
    const start = apply(loose, Q.quiltEdits.reorder(loose, [right], 'front'));
    const { state } = Q.store;
    Q.store.importProjectFile(exportProjectFile(start));
    try {
      assert.deepEqual(state.order, [left, overlay, right]);
      const before = exportProjectFile(), edit = place(state, grid(state).id, 0, replacement(), uid);
      const preview = Q.editCore.preview(state, edit);
      assert.deepEqual(preview.order, [...edit.added, overlay, right]);
      assert.deepEqual(Q.quiltEdits.applyChange(edit), { applied: true });
      assert.deepEqual(state.order, preview.order);
      checkFile(state);
      assert.deepEqual(Q.store.undo(), { applied: true });
      assert.equal(exportProjectFile(), before);
    } finally { await Q.store.saveNow(); }
  });

  test('grid edits: a checkerboard counts a reordered copy and a replacement, leaving the third copy intact', () => {
    const entry = layeredBlock(), row = repeat(entry, 3, 1), { id } = grid(row);
    const [a, b] = ids(row, 0), [c, d] = ids(row, 1), [e, f] = ids(row, 2);
    const start = reopen({ ...row, order: [b, c, e, d, a, f] });
    const saved = { ...entry, copy: turn }, other = solid('Green');
    const edit = checkerboard(start, id, saved, other, uid);
    assert.deepEqual([edit.count, edit.added.length], [2, 1]);
    const next = apply(start, edit);
    assert.deepEqual(next.order, [a, ...edit.added, e, b, f]);
    for (const i of [0, 2]) assert.deepEqual(grid(next).cells[i], grid(start).cells[i]);
    assert.ok(checkerboard(next, id, saved, other, uid).unchanged);
    checkFile(next);
  });

  test('grid edits: moving into a hole carries ids, print, turn and mirror without disturbing the other copies', () => {
    const entry = solid('Blue');
    entry.copy = turn;
    const start = repeat(entry, 3, 1);
    const printed = apply(start, Q.quiltEdits.setFill(start, ids(start, 0), { zoom: 2, rotation: 45 }));
    const partial = apply(printed, Q.quiltEdits.removePieces(printed, ids(printed, 1)));
    const before = exportProjectFile(partial), g = grid(partial);
    const change = swap(partial, g.id, 0, 1), moved = apply(partial, change);
    assert.equal(change.count, 1);
    assert.equal(moved.order, partial.order);
    assert.equal(grid(moved).cells[1], g.cells[0]);
    assert.deepEqual(grid(moved).cells[0], { kind: 'empty' });
    assert.equal(grid(moved).cells[2], g.cells[2]);
    assert.deepEqual(grid(moved).cells[1].copy, turn);
    assert.deepEqual(moved.pieces[0].fill, { zoom: 2, rotation: 45 });
    assert.ok(place(moved, g.id, 1, g.block, uid).unchanged);
    assert.equal(exportProjectFile(partial), before);
    checkFile(moved);
  });

  test('grid edits: saved and imported blocks keep drawing order and share a definition on repeat placement', () => {
    const start = repeat(solid('Blue'), 3, 1), g = grid(start);
    const entry = Q.squareCubes.blocks()[0];
    entry.clipboard.pieces.reverse();
    const [saved] = fromFile(toFile({ ...entry, copy: turn }));
    const first = place(start, g.id, 1, saved, uid), one = apply(start, first);
    const [imported] = fromFile(exportProjectFile(one)).filter((e) => e.name === saved.name);
    const second = place(one, g.id, 2, imported, uid), two = apply(one, second);
    assert.equal(first.blockId, second.blockId);
    assert.deepEqual([two.blocks.length, second.shapes.length, second.fabrics.length], [2, 0, 0]);
    assert.equal(grid(two).block, first.blockId);
    assert.equal(design(two, 0), g.block);
    for (const index of [1, 2]) {
      assert.deepEqual(grid(two).cells[index].copy, turn);
      const pieces = two.pieces.filter((p) => p.origin.cell === index);
      assert.deepEqual(pieces.map((p) => p.block.part), saved.clipboard.pieces.map((p) => p.block.part));
      assert.ok(Q.blockMath.isIntact(two.blocks[1], pieces));
    }
    assert.ok(place(two, g.id, 1, imported, uid).unchanged);
    const last = apply(two, place(two, g.id, 0, imported, uid));
    assert.deepEqual(last.blocks.map((b) => b.id), [first.blockId]);
    assert.ok(!Q.mixedGrids.mixed(grid(last)));
    checkFile(last);
  });

  test('grid edits: fill only holes, keep plain and unlinked cells, refuse overwriting independent pieces', () => {
    const start = repeat(solid('Blue'), 3, 2, { layout: 'alternate' });
    const freed = apply(start, Q.quiltEdits.unlinkPieces(start, ids(start, 2), uid));
    const partial = apply(freed, Q.quiltEdits.removePieces(freed, ids(freed, 4)));
    const g = grid(partial), entry = solid('Red');
    const change = fillEmpty(partial, g.id, entry, uid), filled = apply(partial, change);
    assert.equal(change.count, 1);
    assert.deepEqual(filled.order, [...partial.order, ...change.added]);
    for (const i of [0, 1, 2, 3, 5]) assert.deepEqual(grid(filled).cells[i], g.cells[i]);
    assert.equal(design(filled, 4), change.blockId);
    refused(fillEmpty(filled, g.id, entry, uid), 'no empty');
    refused(place(filled, g.id, 2, entry, uid), 'unlinked');
    refused(swap(filled, g.id, 0, 2), 'unlinked');
    refused(checkerboard(filled, g.id, g.block, entry, uid), 'unlinked');
    const replaced = apply(filled, place(filled, g.id, 1, entry, uid));
    assert.ok(!replaced.order.includes(g.cells[1].plain.id));
    checkFile(replaced);
  });

  test('grid edits: 512 secondary placements still occupy one mixed grid on reopen', () => {
    const a = solid('Blue'), b = solid('Gold'), start = repeat(a, 32, 32);
    const board = reopen(apply(start, checkerboard(start, grid(start).id, a, b, uid)));
    assert.equal(board.layout.centre.grids.length, 1);
    assert.equal(grid(board).cells.length, 1024);
    for (const block of board.blocks)
      assert.equal(grid(board).cells.filter(cell => cell.block === block.id).length, 512);
  });

  test('grid edits: two library designs with colliding ids alternate correctly on even-width rows', () => {
    const start = repeat(solid('Blue'), 4, 2), g = grid(start);
    const a = solid('A'), b = solid('B');
    a.copy = turn;
    b.clipboard.fabrics[0].boughtAs = 'fatQuarter';
    const before = JSON.stringify([start, a, b]);
    const change = checkerboard(start, g.id, a, b, uid);
    const board = apply(start, change), [first, second] = board.blocks;
    assert.deepEqual([change.count, change.shapes.length, change.fabrics.length, board.blocks.length], [8, 0, 2, 2]);
    assert.deepEqual(board.fabrics.map((f) => f.name), ['Blue', 'A', 'B']);
    assert.deepEqual([first.parts[0].fabricId, second.parts[0].fabricId], board.fabrics.slice(1).map((f) => f.id));
    assert.equal(board.fabrics[2].boughtAs, 'fatQuarter');
    assert.deepEqual(grid(board).cells.map((c) => c.block || grid(board).block),
      [first.id, second.id, first.id, second.id, second.id, first.id, second.id, first.id]);
    assert.deepEqual(grid(board).cells.map((c) => c.copy.rotation), [90, 0, 90, 0, 0, 90, 0, 90]);
    assert.ok(checkerboard(board, g.id, first.id, second.id, uid).unchanged);
    assert.equal(JSON.stringify([start, a, b]), before);
    checkFile(board);
  });

  test('grid edits: replace linked designs in different grids at their original poses, preserving independent cells', () => {
    const start = repeat(solid('Blue'), 2, 2, { layout: 'turned' });
    const freed = apply(start, Q.quiltEdits.unlinkPieces(start, ids(start, 1), uid));
    const copy = Q.quiltEdits.clipboardOf(freed, ids(freed, 3));
    const pair = apply(freed, Q.quiltEdits.paste(freed, copy, { corner: [24, 0] }, uid));
    const oldId = grid(pair).block, before = exportProjectFile(pair);
    const change = replaceLinked(pair, oldId, solid('Gold'), uid), after = apply(pair, change);
    assert.equal(change.count, 4);
    assert.deepEqual(after.blocks.map((b) => b.id), [change.blockId]);
    assert.equal(after.layout.centre.grids.length, 2);
    const poses = (s) => s.layout.centre.grids.flatMap((g) => g.cells.map((c) => c.copy));
    assert.deepEqual(poses(after), poses(pair));
    assert.deepEqual(grid(after).cells[1], grid(pair).cells[1]);
    assert.equal(exportProjectFile(pair), before);
    refused(replaceLinked(after, oldId, solid('A'), uid), 'no linked copies');
    checkFile(after);
  });

  test('grid edits: linked updates keep on-point turns and setting triangles, direct mixing excludes on-point grids', () => {
    const start = repeat(solid('Blue'), 2, 2, { setting: 'onPoint' }), g = grid(start);
    assert.ok(!editable(g));
    refused(place(start, g.id, 0, solid('Gold'), uid), 'straight');
    const next = apply(start, replaceLinked(start, g.block, solid('Gold'), uid));
    assert.deepEqual(grid(next).triangles, g.triangles);
    assert.ok(grid(next).cells.every((c) => c.copy.rotation === 45));
    checkFile(next);
  });

  test('grid edits: stale coordinates, partial imports and inconsistent sizes leave the original intact', () => {
    const start = repeat(solid('Blue'), 2, 2), g = grid(start), before = exportProjectFile(start);
    const a = solid('A'), b = solid('B', 10), broken = solid('Missing');
    broken.clipboard.fabrics.length = 0;
    for (const index of [-1, 0.5, 4, '0']) refused(swap(start, g.id, 0, index), 'cell');
    refused(place(start, 'wrong', 0, a, uid), 'cell');
    refused(place(start, g.id, 0, 'wrong', uid), 'still in this quilt');
    refused(checkerboard(start, g.id, a, a, uid), 'two different');
    refused(checkerboard(start, g.id, a, b, uid), '12″');
    refused(place(start, g.id, 0, broken, uid), 'missing');
    refused(replaceLinked(start, g.block, b, uid), '12″');
    const partial = Q.squareCubes.blocks()[0];
    partial.clipboard.pieces.pop();
    refused(place(start, g.id, 0, partial, uid), 'complete');
    assert.equal(exportProjectFile(start), before);
  });

  test('grid edits: a large checkerboard is one grid, while batches of new patches are still limited', () => {
    const large = repeat(solid('Blue'), 32, 32), g = grid(large);
    const board = Q.editCore.preview(large, checkerboard(large, g.id, g.block, solid('Red'), uid));
    const stored = JSON.parse(exportProjectFile(board)).layout.centre.grids;
    assert.deepEqual([stored.length, stored[0].cells.length, Object.hasOwn(stored[0], 'members')], [1, 1024, false]);
    checkFile(board);
    const entry = Q.squareCubes.blocks()[0];
    let issued = 0;
    refused(replaceLinked(large, g.block, entry, (kind) => kind + '_' + (++issued)), 'fewer blocks');
    assert.ok(issued < 10, 'checked before allocating ids for over 60,000 patches');
  });

  test('grid edits: never turn a member that falls just outside the square tolerance', () => {
    const rectangle = (name, w) => {
      const shape = fx.shape('rectangle', { w, h: 12 });
      const definition = { id: 'sample', name, width: w, height: 12, parts: [fx.at(shape, 0, 0)] };
      return Q.blockLibrary.fromDefinition({ definition, shapes: [shape], fabrics: [] });
    };
    const a = rectangle('A', 12.01), b = rectangle('B', 12.010000002);
    const row = repeat(a, 2, 1), { id } = grid(row);
    const mixed = Q.editCore.preview(row, place(row, id, 1, b, uid));
    const before = exportProjectFile(mixed), [base, member] = mixed.blocks;
    assert.ok(Q.mixedGrids.sameSize(base, member));
    assert.equal(Q.blockMath.coveringTurn('turned', base, 90), 90);
    assert.equal(Q.blockMath.coveringTurn('turned', member, 90), null);
    const turned = { across: 2, down: 1, layout: 'turned' };
    refused(Q.blocks.changeBlocks(mixed, id, turned, uid), 'square');
    const turnedRow = Q.editCore.preview(row, Q.blocks.changeBlocks(row, id, turned, uid));
    refused(replaceLinked(turnedRow, base.id, b, uid), 'turn');
    assert.equal(exportProjectFile(mixed), before);
    checkFile(mixed);
  });

  test('grid edits: all four cell kinds are explicit and conflicting occupants cannot be applied', () => {
    const row = repeat(solid('Blue'), 5, 1, { layout: 'alternate' });
    const free = Q.editCore.preview(row, Q.quiltEdits.unlinkPieces(row, ids(row, 2), uid));
    const holes = Q.editCore.preview(free, Q.quiltEdits.removePieces(free, ids(free, 4)));
    const stored = grid(JSON.parse(exportProjectFile(holes)));
    assert.deepEqual(stored.cells.map((c) => c.kind), ['linked', 'plain', 'independent', 'plain', 'empty']);
    assert.equal(stored.cells[0].block, grid(holes).block);
    checkFile(holes);
    const tree = structuredClone(Q.editCore.treeOf(holes)), [first, plain] = grid(tree).cells;
    Object.assign(first, plain);
    assert.equal(Q.mixedGrids.cellOf(first), null);
    assert.ok(!Q.editCore.prepare(holes, { ok: true, tree }).ok);
    assert.deepEqual(grid(holes).cells[0], grid(row).cells[0]);
  });
})();
