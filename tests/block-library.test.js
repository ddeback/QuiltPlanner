/* Detached library entries, their .quilt files and the editor's normal paste. */
(function () {
  'use strict';

  const { samples, stateOf, fromSelection, fromFile, toFile } = Q.blockLibrary;

  function refused(fn, message) {
    let error;
    try { fn(); } catch (e) { error = e; }
    assert.ok(error instanceof Error && error.message.includes(message), error?.message || 'expected a refusal');
  }

  function paste(state, entry, x, y) {
    const change = Q.quiltEdits.paste(state, entry.clipboard, { corner: [x, y] }, Q.store.uid);
    return fx.applyBlockEdit(state, change);
  }

  function checkRepeat(entry) {
    const state = stateOf(entry);
    assert.deepEqual(Q.quiltChecks.coverage(state, entry.width, entry.height),
      { minimumGap: 0, hasOverlap: false, uncertain: false }, entry.slug);
    assert.ok(Q.blocks.isIntact(state.blocks[0], state.pieces), entry.slug);
    assert.deepEqual(fromFile(toFile(entry))[0].clipboard, entry.clipboard, entry.slug);
  }

  test('block library: all 12 rectangular sample repeats fill their own finished size and round-trip intact', () => {
    const source = JSON.stringify(Q.sampleQuiltFiles);
    const entries = samples(Q.sampleQuiltFiles);
    assert.deepEqual(entries.map((e) => [e.slug, e.width, e.height, e.clipboard.pieces.length]), [
      ['patchwork-squares', 9, 9, 4], ['nine-patch', 12, 12, 9], ['rail-fence', 6, 6, 3],
      ['log-cabin', 12, 12, 9], ['half-log-cabin', 10, 10, 9], ['pinwheel', 10, 10, 8],
      ['churn-dash', 12, 12, 17], ['sawtooth-star', 12, 12, 17], ['hunters-star', 12, 12, 24],
      ['ohio-star', 12, 12, 21], ['card-trick', 12, 12, 24], ['irish-chain-on-point', 10, 10, 25],
    ]);
    entries.forEach(checkRepeat);
    assert.equal(JSON.stringify(Q.sampleQuiltFiles), source);
  });

  test('block library: a freeform file retains its parts without inventing a row plan', () => {
    const entry = samples(Q.sampleQuiltFiles).find((e) => e.slug === 'nine-patch');
    const file = JSON.parse(toFile(entry));
    assert.equal(file.blocks[0].construction.units.length, 9);
    delete file.blocks[0].construction;
    const [freeform] = fromFile(JSON.stringify(file));
    assert.deepEqual(freeform.clipboard.blocks, file.blocks);
    const state = stateOf(freeform);
    assert.equal(Q.blockDraft.read(state.blocks[0], state.shapes), null);
    assert.ok(!String(Q.assemblyViews.html(state, Q.cuttingPage.build(state))).includes('as-unit-plan'));
    assert.deepEqual(JSON.parse(toFile(freeform)).blocks, file.blocks);
    const destination = stateOf(entry);
    const change = Q.quiltEdits.paste(destination, freeform.clipboard, { corner: [12, 0] }, Q.store.uid);
    const pasted = Q.editCore.preview(destination, change);
    assert.equal(pasted.blocks.length, 2);
    assert.deepEqual(pasted.blocks[0].construction, entry.clipboard.blocks[0].construction);
    assert.ok(!Object.hasOwn(pasted.blocks[1], 'construction'));
    const reopened = fx.viewFile(JSON.parse(Q.store.exportProjectFile(pasted)));
    assert.deepEqual(reopened.blocks, pasted.blocks);
  });

  test('block library: import each definition once, with only its own materials, without opening the file', () => {
    const before = Q.store.exportProjectFile(), events = [];
    const stop = Q.store.subscribe((reason) => events.push(reason));
    try {
      const list = samples(Q.sampleQuiltFiles), dash = list.find((e) => e.slug === 'churn-dash'), trick = list.find((e) => e.slug === 'card-trick');
      const state = paste(paste(stateOf(dash), trick, 12, 0), dash, 24, 0);
      const entries = fromFile(Q.store.exportProjectFile(state));
      assert.deepEqual(entries.map((e) => [e.name, e.clipboard.pieces.length, e.clipboard.fabrics.length]),
        [['Churn Dash', 17, 2], ['Card Trick', 24, 4]]);
      assert.deepEqual(entries[1].clipboard.pieces.map((p) => [p.x, p.y]), trick.clipboard.pieces.map((p) => [p.x, p.y]));
      assert.equal(Q.store.exportProjectFile(), before);
      assert.deepEqual(events, []);
    } finally { stop(); }
  });

  test('block library: a saved linked block keeps its empty left column beside a full block', () => {
    const list = samples(Q.sampleQuiltFiles), nine = stateOf(list.find((e) => e.slug === 'nine-patch'));
    const card = stateOf(list.find((e) => e.slug === 'card-trick'));
    const column = nine.pieces.filter((p) => p.x < 4).map((p) => p.id);
    const source = Q.editCore.preview(nine, Q.quiltEdits.removePieces(nine, column));
    assert.ok(!Object.hasOwn(source.blocks[0], 'construction'));
    const [entry] = fromFile(toFile(fromSelection(source, source.order)));
    assert.deepEqual([entry.width, entry.height, entry.clipboard.pieces.length], [12, 12, 6]);
    const placed = paste(card, entry, ...Q.blockLayouts.nextSpace(card, entry.width, entry.height));
    const { grids, width, height } = placed.layout.centre;
    assert.deepEqual([grids[1].left, grids[1].top, width, height], [12, 0, 24, 12]);
    assert.deepEqual(placed.pieces.slice(-6).map((p) => [p.x, p.y]), source.pieces.map((p) => [12 + p.x, p.y]));
    assert.ok(Q.mixedGrids.combine(placed));
    const tooWide = Q.quiltEdits.paste(card, entry.clipboard, { corner: [389, 0] }, Q.store.uid);
    assert.ok(!tooWide.ok && tooWide.message.includes('401″'), 'the whole frame counts toward the canvas limit');
  });

  test('block library: a whole turned and mirrored placement keeps its pose, drawing order and print', () => {
    const print = {
      id: 'fab_navy', name: 'Ink', kind: 'image', imgW: 1, imgH: 1, widthIn: 6, directional: true,
      boughtAs: 'fatQuarter', dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
    };
    const state = fx.viewFile(JSON.parse(fx.linkedFile((file) => {
      file.fabrics = file.fabrics.map((f) => f.id === print.id ? print : f);
      file.layout.centre.grids[0].cells[1].copy = { rotation: 90, flipX: -1, flipY: 1 };
      file.blocks[0].parts[0].fill = { zoom: 1.5, rotation: 30 };
      file.order.reverse();
    })));
    const selected = state.pieces.filter((p) => p.origin.cell === 1), ids = selected.map((p) => p.id);
    const entry = fromSelection(state, ids, '  Print  ');
    const file = toFile({ ...entry, name: 'Renamed' }), [again] = fromFile(file);
    assert.deepEqual([entry.name, entry.clipboard.blocks[0].name, again.name], ['Print', 'Print', 'Renamed']);
    assert.deepEqual(again.clipboard.fabrics.find((f) => f.id === print.id), print);
    assert.deepEqual(again.clipboard.pieces.map(({ id, x, y, rotation, flipX, fill }) => [id, x, y, rotation, flipX, fill]),
      selected.map(({ id, x, y, rotation, flipX, fill }) => [id, x - 9, y, rotation, flipX, fill]));
    assert.equal(state.blocks[0].name, 'Nine Patch');
    refused(() => fromSelection(state, ids.slice(1)), 'one whole linked block');
    refused(() => fromSelection(state, state.order), 'one whole linked block');
  });

  test('block library: loose patches form one block without moving the source or retaining unrelated records', () => {
    const source = fx.design(fx.nine(4, 6)), before = JSON.stringify(source);
    const entry = fromSelection(source, ['n1', 'n2'], 'Pair');
    assert.deepEqual([entry.width, entry.height, entry.clipboard.pieces.length], [6, 3, 2]);
    assert.deepEqual(entry.clipboard.pieces.map((p) => [p.x, p.y]), [[1.5, 1.5], [4.5, 1.5]]);
    entry.clipboard.shapes[0].params.size = 20;
    entry.clipboard.fabrics[0].name = 'Other';
    assert.equal(JSON.stringify(source), before);
    const [whole] = fromFile(Q.store.exportProjectFile(source));
    assert.deepEqual([whole.width, whole.height, whole.clipboard.pieces.length], [9, 9, 9]);
    const repeated = Q.blocks.repeat(source, source.order, { across: 1, down: 1 }, Q.store.uid);
    const [created] = repeated.tree.blocks;
    assert.equal(created.construction.across, 3);
    assert.deepEqual(whole.clipboard.blocks[0].construction, created.construction);
    assert.equal(Q.editCore.preview(source, repeated).blocks[0], created);
    refused(() => fromSelection(source, []), 'Select');
    refused(() => fromSelection(source, ['n1', 'missing']), 'Select');
    refused(() => fromSelection(source, ['n1'], 'x'.repeat(61)), '60');
  });

  test('block library: damaged blocks refuse the entire file before any project change', () => {
    const before = Q.store.exportProjectFile();
    refused(() => fromFile('{}'), 'not a Quilt Designer project');
    refused(() => fromFile(fx.linkedFile((file) => { file.blocks[0].parts[1].shapeId = 'gone'; })), 'remove a block or its parts');
    refused(() => fromFile(fx.linkedFile((file) => { file.blocks[0].parts[1].fabricId = 'gone'; })), 'fabric gone');
    refused(() => fromFile(fx.linkedFile((file) => { file.blocks.push({ ...file.blocks[0], id: 'unused' }); })), 'repairs');
    assert.equal(Q.store.exportProjectFile(), before);
  });

  test('block library: pieces unlinked inside a grid can be saved independently of the other cells', () => {
    const state = fx.viewFile(JSON.parse(fx.linkedFile()));
    const ids = state.pieces.filter((p) => p.origin.cell === 4).map((p) => p.id);
    const freed = fx.applied(state, Q.quiltEdits.unlinkPieces(state, ids, Q.store.uid));
    const saved = fromSelection(freed, ids, 'Only this one');
    assert.deepEqual([saved.width, saved.height, saved.clipboard.pieces.length], [9, 9, 9]);
    assert.deepEqual(saved.clipboard.pieces.map((p) => [p.x, p.y]), fx.nine().pieces.map((p) => [p.x, p.y]));
    assert.equal(freed.pieces.filter((p) => p.block).length, 99);
  });

  const reopen = state => fx.viewFile(JSON.parse(Q.store.exportProjectFile(state)));
  const resize = (state, width) => fx.applyBlockEdit(state, Q.resizeDesign.resize(state, width));
  const coordinates = patches => patches.map(({ x, y }) => [x, y]);

  test('block library: adjacent checkerboard repeats save as interchangeable Studio blocks after resizing and unlinking', () => {
    const base = stateOf(fx.sampleBlocks().find(e => e.slug === 'nine-patch'));
    const [fabricId, accentId] = base.fabrics.map(f => f.id), { uid } = Q.store;
    const bordered = fx.applyBlockEdit(base, Q.piecedBorders.change(base,
      { width: 3, style: 'checkerboard', fabricId, accentId, cornerId: fabricId }, uid));
    const scaled = reopen(resize(bordered, 20)), { own } = scaled.layout.borders[0];
    const loose = reopen(fx.applyBlockEdit(scaled, Q.borders.unlinkBorder(scaled, 0, uid)));
    // A 3″ band scaled by 20/18 holds two rows of 5/3″ checks.
    const checks = [0, 2].map(start => {
      const ids = [start, start + 1].flatMap(i => [own['top:' + i + ':0'].id, own['top:' + i + ':1'].id]);
      const [saved] = fromFile(toFile(fromSelection(loose, ids, 'Checks ' + start)));
      const { shapes, blocks: [block] } = saved.clipboard;
      assert.pointsNear([block.width, block.height], [10 / 3, 10 / 3], 1e-13);
      assert.pointsNear(coordinates(block.parts), [[5 / 6, 5 / 6], [5 / 6, 2.5], [2.5, 5 / 6], [2.5, 2.5]], 1e-13);
      assert.ok(block.parts.every(p => p.exactCut));
      assert.equal(Q.blockDraft.read(block, shapes).across, 2);
      return saved;
    });
    for (const [first, second] of [checks, checks.slice().reverse()]) {
      const state = stateOf(first), gridId = state.layout.centre.grids[0].id;
      const row = fx.applyBlockEdit(state, Q.blocks.changeBlocks(state, gridId, { across: 2, down: 1 }, uid));
      const placed = reopen(fx.applyBlockEdit(row, Q.gridEdits.place(row, gridId, 1, second, uid)));
      const cells = placed.layout.centre.grids[0].cells;
      assert.deepEqual(cells.map(c => placed.blocks.find(b => b.id === c.block).name), [first.name, second.name]);
      assert.ok(placed.blocks.every(b => Q.blockDraft.read(b, placed.shapes)?.across === 2));
    }
  });

  test.each('block library: unlink, regroup and resize preserve the original sewing units', [
    { label: 'Sawtooth Star', slug: 'sawtooth-star', large: 72 },
    { label: 'Card Trick', slug: 'card-trick', large: 36 },
  ], ({ slug, large }) => {
    const entry = fx.sampleBlocks().find(e => e.slug === slug);
    const source = resize(stateOf(entry), 6.25);
    const loose = reopen(fx.applyBlockEdit(source, Q.quiltEdits.unlinkPieces(source, source.order, Q.store.uid)));
    const [original] = source.blocks;
    assert.deepEqual(coordinates(loose.layout.centre.pieces), coordinates(original.parts));
    assert.deepEqual(coordinates(loose.pieces), coordinates(source.pieces));
    const repeat = Q.blocks.repeat(loose, loose.order, { name: entry.name, across: 1, down: 1 }, Q.store.uid);
    const saved = fromSelection(loose, loose.order, entry.name);
    const [imported] = fromFile(Q.store.exportProjectFile(loose));
    for (const block of [repeat.tree.blocks[0], saved.clipboard.blocks[0], imported.clipboard.blocks[0]]) {
      assert.deepEqual([block.width, block.height], [6.25, 6.25]);
      assert.deepEqual(block.parts, original.parts);
      assert.deepEqual(block.construction, original.construction);
    }

    let actual = reopen(stateOf(saved)), expected = source;
    for (const width of [6.25, large, 6.25]) {
      if (width !== actual.quilt.width) {
        actual = reopen(resize(actual, width));
        expected = reopen(resize(expected, width));
      }
      assert.deepEqual(actual.order, source.order);
      assert.deepEqual(coordinates(actual.pieces), coordinates(expected.pieces));
      assert.deepEqual(actual.blocks[0].construction, original.construction);
      const plan = Q.production.build(actual), control = Q.production.build(expected);
      assert.equal(plan.sewnSize.status, 'verified');
      assert.equal(plan.assembly.grid.rows.length, 1);
      assert.deepEqual(plan.assembly.grid, control.assembly.grid);
      assert.deepEqual(plan.checks, control.checks);
      const cuts = p => p.fabrics.map(f => [f.fabricId, f.buy.toBuy, f.rows.map(r => [r.recipe.key, r.count, r.pieceIds])]);
      assert.deepEqual(cuts(plan), cuts(control));
      assert.ok(Q.targetSize.find(actual, { width: width + 4, height: width + 4 }).choices.length);
    }
  });

  test('block library: a turned and mirrored Pinwheel keeps its fractional draft in a sashed cell and as loose patches', () => {
    const base = resize(stateOf(fx.sampleBlocks().find(e => e.slug === 'pinwheel')), 10.001);
    const repeated = fx.applyBlockEdit(base, Q.blocks.changeBlocks(base, base.layout.centre.grids[0].id,
      { across: 2, down: 2 }, Q.store.uid));
    const file = JSON.parse(Q.store.exportProjectFile(repeated));
    file.layout.centre.grids[0].cells[3].copy = { rotation: 180, flipX: -1, flipY: 1 };
    const turned = fx.viewFile(file), fabricId = turned.fabrics[0].id;
    const sashed = fx.applyBlockEdit(turned, Q.borders.addSashing(turned,
      { width: 1.125, cornerstones: true, fabricId, cornerFabricId: fabricId }, Q.store.uid));
    const source = fx.applyBlockEdit(sashed, Q.borders.addBorder(sashed, { width: 1.25, endWidth: 2.375, fabricId }, Q.store.uid));
    const ids = source.pieces.filter(p => p.origin.cell === 3).map(p => p.id);
    const independent = reopen(fx.applyBlockEdit(source, Q.quiltEdits.unlinkPieces(source, ids, Q.store.uid)));
    const [grid] = independent.layout.centre.grids;
    assert.equal(grid.cells[3].kind, 'independent');
    const expected = [[2.50025, 7.50075], [7.50075, 7.50075], [7.50075, 2.50025], [2.50025, 2.50025]];
    assert.deepEqual(coordinates(grid.cells[3].pieces), expected.concat(expected));
    const loose = reopen(fx.applyBlockEdit(independent, Q.blocks.unlinkGrid(independent, grid.id, Q.store.uid)));
    for (const state of [independent, loose]) {
      assert.deepEqual(state.order, source.order);
      assert.deepEqual(coordinates(state.pieces), coordinates(source.pieces));
      const saved = stateOf(fromSelection(state, ids, 'Pinwheel'));
      assert.deepEqual(coordinates(saved.blocks[0].parts), expected.concat(expected));
      const large = reopen(resize(saved, 72));
      assert.equal(Q.blockDraft.read(large.blocks[0], large.shapes).cells.length, 4);
      assert.equal(Q.production.build(large).assembly.grid.rows.length, 1);
    }
  });

  test('block library: sashing, border unlink and paste preserve coordinates between drawing marks', () => {
    const entry = fx.sampleBlocks().find(e => e.slug === 'nine-patch');
    const base = resize(stateOf(entry), 6.25), fabricId = base.fabrics[0].id;
    const loose = fx.applyBlockEdit(base, Q.quiltEdits.unlinkPieces(base, base.order, Q.store.uid));
    const sashed = fx.applyBlockEdit(loose, Q.borders.addSashing(loose, { cols: 3, rows: 3, width: 1, fabricId }, Q.store.uid));
    const closed = fx.applyBlockEdit(sashed, Q.borders.removeSashing(sashed, sashed.layout.centre.grids[0].id));
    const bordered = fx.applyBlockEdit(closed, Q.borders.addBorder(closed, { width: 2, endWidth: 3, fabricId }, Q.store.uid));
    const free = reopen(fx.applyBlockEdit(bordered, Q.borders.unlinkBorder(bordered, 0, Q.store.uid)));
    const snapshot = Q.quiltEdits.clipboardOf(free, base.order);
    const start = resize(stateOf(entry), 6.25003125);
    const destination = fx.applyBlockEdit(start, Q.quiltEdits.canvasSize(start, { width: 24 }));
    const corner = Q.blockLayouts.nextSpace(destination, 6.25, 6.25);
    assert.deepEqual(corner, [6.25003125, 0]);
    const result = reopen(paste(destination, { clipboard: snapshot }, ...corner));
    const placed = result.layout.centre.pieces;
    assert.equal(placed.length, 9);
    placed.forEach((piece, i) => {
      const before = base.blocks[0].parts[i];
      assert.near(piece.x, corner[0] + before.x, 1e-13);
      assert.near(piece.y, before.y, 1e-13);
    });
    const linked = reopen(paste(destination, entry, ...corner));
    assert.equal(linked.layout.centre.grids[1].left, corner[0]);
    assert.equal(linked.layout.centre.height, 12);
  });

  test('block library: a definition survives when its grid has only unlinked cells', () => {
    const state = fx.viewFile(JSON.parse(fx.linkedFile()));
    const freed = fx.applied(state, Q.blocks.unlink(state, state.order));
    assert.ok(freed.pieces.every((p) => !p.block));
    const [entry] = fromFile(Q.store.exportProjectFile(freed));
    assert.deepEqual(entry.clipboard.blocks, state.blocks);
    assert.ok(Q.blocks.isIntact(state.blocks[0], entry.clipboard.pieces));
    assert.deepEqual(fromFile(toFile(entry))[0].clipboard, entry.clipboard);
  });

  test('Tumbling Cubes: importing the 12″ repeat preserves the open quilt', () => {
    const before = Q.store.exportProjectFile(), [entry] = Q.squareCubes.blocks();
    assert.deepEqual([entry.slug, entry.name, entry.width, entry.height, entry.clipboard.pieces.length],
      ['tumbling-hst', 'Tumbling Cubes · HST', 12, 12, 60]);
    checkRepeat(entry);
    assert.equal(Q.store.exportProjectFile(), before);
  });

  test('Tumbling Cubes: the sample carries its example settings separately from the downloaded block', () => {
    const [entry] = structuredClone(Q.squareCubes.blocks());
    assert.equal(entry.example.label, 'Download 36″ quilt');
    assert.equal(entry.example.title, 'Tumbling Cubes · HST 36in');
    assert.ok(entry.example.note.includes('Two at a time'));
    assert.equal(fromFile(toFile(entry))[0].example, undefined);
    entry.example.grid = { across: 2, down: 1 };
    const state = Q.blockLibrary.repeatExample(entry);
    assert.deepEqual([state.quilt.width, state.quilt.height, state.pieces.length], [24, 12, 120]);
    assert.deepEqual(state.quilt.sewing, entry.example.sewing);
  });

  test('Tumbling Cubes: the repeat shows light tops and staggered denim and navy faces', () => {
    // Sample each inch above its centre so no probe falls on a diagonal seam.
    const triangles = ['NNDD', 'NCCD', 'CCCC', 'DCCN', 'DDNN', 'DDNN',
      'DDNN', 'CDNC', 'CCCC', 'CNDC', 'NNDD', 'NNDD'];
    const [entry] = Q.squareCubes.blocks();
    const state = stateOf(entry), patches = Q.quiltChecks.readable(state);
    const letters = new Map(state.fabrics.map((f) => [f.id, f.name[0]]));
    triangles.forEach((expected, y) => {
      let row = '';
      for (let x = 0; x < 12; x++) {
        const hit = patches.find(({ points }) => Q.geo.pointInPolygon([x + 0.5, y + 0.25], points));
        row += letters.get(hit?.piece.fabricId);
      }
      assert.equal(row, expected.repeat(12 / expected.length), entry.name + ' row ' + (y + 1));
    });
  });

  test('Tumbling Cubes: Sew first makes 24 HST units from paired squares alongside 12 solid squares', () => {
    const block = stateOf(Q.squareCubes.blocks()[0]);
    block.quilt.sewing = { triangles: 'sew', triangleSquares: 'twoAtATime' };
    const hst = Q.cuttingPage.build(block);
    assert.deepEqual(hst.sewing.groups.map((g) => [g.fabrics.map((f) => f.name), g.way, g.needed, g.sewings, g.trimTo]), [
      [['Cream', 'Denim'], 'twoAtATime', 12, 6, [2.5, 2.5]],
      [['Cream', 'Navy'], 'twoAtATime', 12, 6, [2.5, 2.5]],
    ]);
    const cuts = hst.fabrics.flatMap((f) => f.rows.map((r) => [f.name, r.count, r.recipe.cutW, r.recipe.cutH]));
    assert.deepEqual(cuts, [
      ['Cream', 12, 2.875, 2.875],
      ['Denim', 6, 2.875, 2.875], ['Denim', 6, 2.5, 2.5],
      ['Navy', 6, 2.875, 2.875], ['Navy', 6, 2.5, 2.5],
    ]);
  });

  test('Tumbling Cubes: a 3 × 3 repeat fits edge to edge with yardage for all nine linked blocks', () => {
    const [entry] = Q.squareCubes.blocks();
    const quilt = Q.squareCubes.example(entry), guide = Q.cuttingPage.build(quilt);
    assert.deepEqual(guide.sewing.groups.map(group => group.way), ['twoAtATime', 'twoAtATime']);
    assert.deepEqual(fromFile(Q.store.exportProjectFile(quilt))[0].clipboard, entry.clipboard);
    assert.deepEqual([quilt.quilt.width, quilt.quilt.height, Q.blocks.placedBlocks(quilt).size], [36, 36, 9]);
    assert.deepEqual(guide.checks.filter((c) => c.kind === 'edgeFit' || c.level === 'warn'), []);
    assert.deepEqual(guide.fabrics.map((f) => [f.name, f.rows.flatMap((row) => row.pieceIds).length, f.amount.unit, f.buy.toBuy]), [
      ['Cream', 216, 'yd', 7 / 8],
      ['Denim', 162, 'yd', 3 / 4],
      ['Navy', 162, 'yd', 3 / 4],
    ]);
  });
})();
