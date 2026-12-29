/* Applying complete quilt edits, publishing changes and refusing invalid proposals. */
(function () {
  'use strict';

  const {
    store, S, storeTest, fresh, openQuilt, pieceById, removeFabric, imageFabric, pastedImage, db,
    stored, zigzag, ids, recordEmits, applyTree,
  } = window.QTestStore;

  // ---------------------------------------------------------------- whole-quilt changes (Q.quiltEdits)

  const sizes = () => [S().quilt.width, S().quilt.height, S().pieces.length, S().shapes.length];

  storeTest('edits: a repeated definition ID cannot replace an existing design or enter autosave', async () => {
    const sq = fx.shape('square', { size: 3 });
    const first = fx.at(sq, 0, 0), second = fx.at(sq, 3, 0);
    await openQuilt({ width: 6, height: 3 }, [sq], [first, second]);
    const uid = prefix => prefix === 'blk' ? 'blk_collision' : store().uid(prefix);
    const repeat = id => Q.blocks.repeat(S(), [id], { name: id, across: 1, down: 1 }, uid);
    assert.ok(Q.quiltEdits.applyChange(repeat(first.id)).applied);
    store().importProjectFile(store().exportProjectFile());
    const before = store().exportProjectFile();
    assertRefused(repeat(second.id), { applied: false, reason: 'refused', message: 'Two blocks have the same definition ID.' });
    await store().flushPending();
    await store().load();
    assert.deepEqual(JSON.parse(store().exportProjectFile()), JSON.parse(before));
  });

  storeTest('edits: malformed definitions, part poses and grid records cannot be published', async () => {
    const sq = fx.shape('square', { size: 3 }), patch = fx.at(sq, 0, 0);
    await openQuilt({ width: 3, height: 3 }, [sq], [patch]);
    const change = Q.blocks.repeat(S(), [patch.id], { name: 'Test', across: 1, down: 1 }, store().uid);
    assert.ok(Q.quiltEdits.applyChange(change).applied);
    store().importProjectFile(store().exportProjectFile());
    const before = store().exportProjectFile();
    for (const edit of [
      t => t.blocks.push(structuredClone(t.blocks[0])),
      t => { t.blocks[0].name = ''; },
      t => { t.layout.centre.grids[0].id = 'centre'; },
      t => { t.layout.centre.grids[0].members = ['ghost']; },
      ...[{ shapeId: 'missing' }, { id: 'bad id' }, { fabricId: 'bad id' }, { scale: -1 },
        { rotation: 'test' }, { flipX: 0 }, { fill: { zoom: -1 } }].map(fields => t => Object.assign(t.blocks[0].parts[0], fields)),
    ]) {
      assert.equal(applyTree(edit).reason, 'refused', String(edit));
      assert.equal(store().exportProjectFile(), before);
    }
    assert.equal(store().canUndo(), false);
  });

  storeTest('edits: whole layouts must reopen without losing a border or shrinking the centre', async () => {
    await openQuilt({ width: 24, height: 36 }, [], []);
    const wrap = (count, width, endWidth) => tree => {
      for (let i = 0; i < count; i++) {
        const own = {};
        for (const edge of ['left', 'right', 'top', 'bottom']) {
          const id = edge + i;
          own[edge] = { id };
          tree.order.push(id);
        }
        tree.layout.borders.push({ width, endWidth, fabric: null, own });
      }
    };
    const before = store().exportProjectFile(), revision = store().revisionOf(S());
    for (const edit of [
      wrap(21, 1, 2),
      wrap(2, 250, 1), wrap(2, 1, 250), // No room for the centre.
      wrap(2, 244.01, 1), wrap(2, 1, 241.01), // Enough room only after shrinking it.
      tree => { tree.layout.centre.height = 0; },
    ]) {
      assert.equal(applyTree(edit).reason, 'refused');
      assert.equal(store().revisionOf(S()), revision);
      assert.equal(store().exportProjectFile(), before);
      assert.equal(store().canUndo(), false);
    }

    // The stored limit is larger than the size the dialog can create.
    assert.ok(applyTree(wrap(20, 24.4, 24.1)).applied);
    assert.deepEqual([S().quilt.width, S().quilt.height], [1000, 1000]);
    const file = JSON.parse(store().exportProjectFile());
    const { opened, repairs } = store().readProjectFile(file);
    assert.equal(repairs.sidesReduced, 0);
    assert.deepEqual(opened.tree.layout, file.layout);
    file.layout.centre.height = 37;
    store().importProjectFile(JSON.stringify(file));
    assert.equal(S().layout.centre.height, 36);
    assert.ok(applyTree(tree => { tree.layout.centre.width = 23; }).applied);
    assert.deepEqual([S().quilt.width, S().quilt.height], [999, 1000]);
  });

  storeTest('edits: unequal mitres fail before publication, history or autosave', async () => {
    const nine = fx.nine();
    await openQuilt({ width: 9, height: 9 }, nine.shapes, nine.pieces, nine.fabrics);
    const add = Q.borders.addBorder(S(), { width: 2, mitred: true, fabricId: 'cream' }, store().uid);
    assert.ok(Q.quiltEdits.applyChange(add).applied);
    assert.deepEqual(await store().flushPending(), { ok: true });
    const saved = await stored(), writes = db().transactions.length;
    const file = store().exportProjectFile(), revision = store().revisionOf(S());
    const tree = structuredClone(Q.editCore.treeOf(S()));
    tree.layout.borders[0].endWidth = 3;
    const change = Q.quiltEdits.changeWith(S(), { tree });
    const refused = Q.borders.changeBorder(S(), 0, { endWidth: 3 });
    assert.ok(!refused.ok && refused.message.includes('equal side and end widths'));
    assert.deepEqual(Q.editCore.prepare(S(), change), refused);
    assert.deepEqual(Q.quiltEdits.applyChange(change), { applied: false, reason: 'refused', message: refused.message });
    assert.equal(store().revisionOf(S()), revision);
    assert.equal(store().exportProjectFile(), file);
    assert.deepEqual(await store().flushPending(), { ok: true });
    assert.equal(db().transactions.length, writes);
    assert.deepEqual(await stored(), saved);
    assert.ok(store().undo().applied);
    assert.equal(S().pieces.length, 9);
    assert.equal(store().canUndo(), false);
    assert.ok(store().redo().applied);
    await store().flushPending();
    await store().load();
    assert.equal(S().pieces.length, 13);
    assert.equal(store().exportProjectFile(), file);
  });

  storeTest('cutting: a border is one undo step, and undo takes its shapes back out of the library', async () => {
    const sq = fx.shape('square', { size: 3 });
    await openQuilt({ width: 36, height: 48 }, [sq], [fx.at(sq, 0, 0)]);
    assert.deepEqual(Q.quiltEdits.applyChange(Q.borders.addBorder(S(), { width: 4, fabricId: null }, store().uid)), { applied: true });
    assert.deepEqual(sizes(), [44, 56, 5, 3]);
    assert.deepEqual(store().undo(), { applied: true });
    assert.deepEqual(sizes(), [36, 48, 1, 1]);
    assert.equal(store().canUndo(), false);
    assert.deepEqual(store().redo(), { applied: true });
    assert.deepEqual(sizes(), [44, 56, 5, 3]);
    await store().saveNow();
  });
  // guard: sashing with cornerstones is one undo step, and that undo takes back its 9 pieces and the 2 shapes it made.
  storeTest('cutting: sashing is one undo step', async () => {
    const sq12 = fx.shape('square', { size: 12 });
    await openQuilt({ width: 24, height: 36 }, [sq12], fx.many(6, (i) => fx.at(sq12, (i % 2) * 12, Math.floor(i / 2) * 12)));
    assert.deepEqual(Q.quiltEdits.applyChange(Q.borders.addSashing(S(), { cols: 2, rows: 3, width: 2, fabricId: null, cornerstones: true, cornerFabricId: null }, store().uid)), { applied: true });
    assert.deepEqual(sizes(), [26, 40, 15, 3]);
    assert.deepEqual(store().undo(), { applied: true });
    assert.deepEqual(sizes(), [24, 36, 6, 1]);
    assert.equal(store().canUndo(), false);
    await store().saveNow();
  });
  storeTest('cutting: a resize is one undo step and undo gives the exact sizes back', async () => {
    const sq = fx.shape('square', { size: 3 });
    await openQuilt({ width: 36, height: 48 }, [sq], [fx.at(sq, 0, 0)]);
    assert.deepEqual(Q.quiltEdits.applyChange(Q.resizeDesign.resize(S(), 48)), { applied: true });
    assert.deepEqual(sizes(), [48, 64, 1, 1]);
    store().undo();
    assert.deepEqual([S().quilt.width, S().pieces[0].scale, S().pieces[0].x], [36, 1, 1.5]);
    await store().saveNow();
  });
  storeTest('cutting: a locked layout refuses a change, and a refused change is never applied', async () => {
    const sq = fx.shape('square', { size: 3 });
    await openQuilt({ width: 36, height: 48 }, [sq], [fx.at(sq, 0, 0)]);
    const change = Q.borders.addBorder(S(), { width: 4, fabricId: null }, store().uid);
    store().setLocked(true);
    try {
      assert.deepEqual(Q.quiltEdits.applyChange(change), { applied: false, reason: 'locked' });
      assert.deepEqual(Q.quiltEdits.applyChange({ ok: false, message: 'no' }), { applied: false, reason: 'locked' });
    } finally { store().setLocked(false); }
    assert.deepEqual(Q.quiltEdits.applyChange({ ok: false, message: 'no' }), { applied: false, reason: 'refused', message: 'no' });
    assert.deepEqual(sizes(), [36, 48, 1, 1]);
    assert.equal(store().canUndo(), false);
    await store().saveNow();
  });
  storeTest('cutting: the canvas size is layout: one undo step, and refused while the layout is locked', async () => {
    const sq = fx.shape('square', { size: 3 });
    await openQuilt({ width: 36, height: 48, gridSize: 1 }, [sq], [fx.at(sq, 0, 0)]);
    // Only floating-point noise at the current size is a no-op.
    const width = 36 + 36 * Number.EPSILON;
    assert.deepEqual(Q.quiltEdits.applyChange(Q.quiltEdits.canvasSize(S(), { width })), { applied: true });
    assert.deepEqual(sizes(), [36, 48, 1, 1]);
    assert.equal(store().canUndo(), false);
    // Rounding this edit to the drawing grid would lose a real change in stock demand.
    assert.deepEqual(Q.quiltEdits.applyChange(Q.quiltEdits.canvasSize(S(), { width: 36.00001 })), { applied: true });
    assert.equal(S().layout.centre.width, 36.00001);
    assert.equal(Q.layout.productionSize(S()).width, 36.00001);
    assert.deepEqual(store().undo(), { applied: true });
    assert.equal(S().layout.centre.width, 36);
    assert.deepEqual(sizes(), [36, 48, 1, 1]);
    assert.equal(store().canUndo(), false);
    assert.deepEqual(Q.quiltEdits.applyChange(Q.quiltEdits.canvasSize(S(), { width: 40 })), { applied: true });
    assert.deepEqual(sizes(), [40, 48, 1, 1]);
    assert.deepEqual([S().pieces[0].x, S().pieces[0].y], [1.5, 1.5]);
    store().setLocked(true);
    try { assert.deepEqual(Q.quiltEdits.applyChange(Q.quiltEdits.canvasSize(S(), { height: 60 })), { applied: false, reason: 'locked' }); }
    finally { store().setLocked(false); }
    assert.deepEqual(sizes(), [40, 48, 1, 1]);
    assert.deepEqual(store().undo(), { applied: true });
    assert.deepEqual(sizes(), [36, 48, 1, 1]);
    assert.equal(store().canUndo(), false);
    // a size preset sets both at once: still one step
    assert.deepEqual(Q.quiltEdits.applyChange(Q.quiltEdits.canvasSize(S(), { width: 50, height: 65 })), { applied: true });
    assert.deepEqual(sizes(), [50, 65, 1, 1]);
    store().undo();
    assert.deepEqual(sizes(), [36, 48, 1, 1]);
    await store().saveNow();
  });

  // A Change whose tree holds these pieces as the centre's, drawn in their order, and nothing else; the quilt's own view
  // pieces give the quilt's own tree. more holds its optional fields.
  function piecesChange(pieces, more = {}) {
    if (pieces === S().pieces) return Q.quiltEdits.changeWith(S(), more);
    const stored = pieces.map(({ origin, ...piece }) => piece);
    const tree = { blocks: S().blocks, layout: { ...S().layout, centre: { ...S().layout.centre, pieces: stored } }, order: stored.map((p) => p.id) };
    return Q.quiltEdits.changeWith(S(), { tree, ...more });
  }

  storeTest('edits: a change marked layout: false is applied while the layout is locked', async () => {
    const sq = fx.shape('square', { size: 3 });
    await openQuilt({ width: 36, height: 48 }, [sq], [fx.at(sq, 0, 0)], [fx.fabric('F1', 'f1')]);
    const painted = [{ ...S().pieces[0], fabricId: 'f1' }];
    store().setLocked(true);
    try {
      assert.deepEqual(Q.quiltEdits.applyChange(piecesChange(painted, { layout: false })), { applied: true });
      assert.equal(store().canUndo(), true);
      assert.equal(S().pieces[0].fabricId, 'f1');
      assert.deepEqual(Q.quiltEdits.applyChange(piecesChange(painted)), { applied: false, reason: 'locked' });
    } finally { store().setLocked(false); }
    await store().saveNow();
  });
  storeTest('edits: a change can take shapes out of the library and replace one in place, as one undo step', async () => {
    const s1 = fx.shape('square', { size: 3 }), s2 = fx.shape('rectangle', { w: 6, h: 3 }), s3 = fx.shape('hst', { size: 3 });
    await openQuilt({ width: 36, height: 48 }, [s1, s2, s3], [fx.at(s2, 0, 0)]);
    const change = piecesChange(S().pieces, { removedShapeIds: [s1.id], replacedShapes: [{ ...s3, name: 'New' }] });
    assert.deepEqual(Q.quiltEdits.applyChange(change), { applied: true });
    assert.deepEqual(S().shapes.map((s) => s.name), [s2.name, 'New']);
    assert.deepEqual(store().undo(), { applied: true });
    assert.deepEqual(S().shapes, [s1, s2, s3]);
    assert.equal(store().canUndo(), false);
    await store().saveNow();
  });
  storeTest('edits: the store notice is \'shapes\' when the library changed and \'quilt\' when it did not', async () => {
    const sq = fx.shape('square', { size: 3 }), spare = fx.shape('hst', { size: 3 });
    await openQuilt({ width: 36, height: 48 }, [sq, spare], [fx.at(sq, 0, 0)]);
    const emits = recordEmits();
    try {
      Q.quiltEdits.applyChange(piecesChange([{ ...S().pieces[0], x: 4.5 }]));
      Q.quiltEdits.applyChange(piecesChange(S().pieces, { removedShapeIds: [spare.id] }));
    } finally { emits.stop(); }
    assert.deepEqual(emits.reasons, ['quilt', 'shapes']);
    assert.deepEqual(S().shapes.map((s) => s.id), [sq.id]);
    await store().saveNow();
  });
  storeTest('edits: new fabrics in a change are added with their ids in the same undo step; a refused change adds none', async () => {
    const sq = fx.shape('square', { size: 3 });
    await openQuilt({ width: 36, height: 48 }, [sq], [fx.at(sq, 0, 0)]);
    const fabric = { id: 'fab-x', name: 'X', kind: 'color', color: '#112233' };
    const change = () => piecesChange([{ ...S().pieces[0], fabricId: 'fab-x' }], { fabrics: [fabric] });
    const count = S().fabrics.length;
    const emits = recordEmits();
    try { assert.deepEqual(Q.quiltEdits.applyChange(change()), { applied: true }); } finally { emits.stop(); }
    assert.deepEqual(emits.reasons, ['quilt'], 'the new fabric and its piece publish together');
    assert.deepEqual(store().fabricById('fab-x'), fabric);
    assert.equal(S().pieces[0].fabricId, 'fab-x');
    assert.deepEqual(store().undo(), { applied: true });
    assert.deepEqual([S().fabrics.length, S().pieces[0].fabricId], [count, null]);
    assert.equal(store().canUndo(), false);
    store().setLocked(true);
    try { assert.deepEqual(Q.quiltEdits.applyChange(change()), { applied: false, reason: 'locked' }); }
    finally { store().setLocked(false); }
    assert.equal(S().fabrics.length, count);
    await store().saveNow();
  });
  storeTest('edits: an import is one undo step with its fabrics; a locked layout adds no fabric', async () => {
    const sq = fx.shape('square', { size: 3 });
    await openQuilt({ width: 36, height: 48, gridSize: 1 }, [sq], [fx.at(sq, 0, 0)]);
    // What Q.patternImport.analyse gives for two 2″ cells, black and grey, side by side.
    const palette = [{ index: 0, lab: [0, 0, 0], rgb: [0, 0, 0], hex: '#000000' }, { index: 1, lab: [50, 0, 0], rgb: [119, 119, 119], hex: '#777777' }];
    const result = { cols: 2, rows: 1, palette, allPalette: palette, pieces: [0, 1].map((i) => ({ kind: 'square', cx: i + 0.5, cy: 0.5, rotation: 0, colour: i })) };
    const importChange = () => Q.patternImport.importChange(S(), result, 2, 'replace', store().uid);
    store().setLocked(true);
    try { assert.deepEqual(Q.quiltEdits.applyChange(importChange()), { applied: false, reason: 'locked' }); }
    finally { store().setLocked(false); }
    assert.deepEqual([S().fabrics.length, store().canUndo()], [0, false]);
    const emits = recordEmits();
    try { assert.deepEqual(Q.quiltEdits.applyChange(importChange()), { applied: true }); } finally { emits.stop(); }
    assert.deepEqual(emits.reasons, ['shapes'], 'the import made a 2″ square, so the library redraws');
    assert.deepEqual(sizes(), [4, 2, 2, 2]);
    assert.deepEqual(S().fabrics.map((f) => f.name), ['Black', 'Grey']);
    assert.deepEqual(store().undo(), { applied: true });
    assert.deepEqual([...sizes(), S().fabrics.length, store().canUndo()], [36, 48, 1, 1, 0, false]);
    await store().saveNow();
  });
  storeTest('edits: subscribers see a complete sample, fabric removal and each undo or redo exactly once', async () => {
    await openQuilt({}, [], []);
    const sample = Q.sampleQuilts.changeFrom(S(), Q.sampleQuiltFiles.files['card-trick'], store().uid);
    const notices = [];
    const stop = store().subscribe((reason) => {
      const missing = S().pieces.filter((p) => !store().shapeById(p.shapeId) || (p.fabricId != null && !store().fabricById(p.fabricId)));
      notices.push([reason, S().pieces.length, S().fabrics.length, missing.length]);
    });
    try {
      assert.deepEqual(Q.quiltEdits.applyChange(sample), { applied: true });
      store().undo();
      assert.equal(store().canUndo(), false);
      store().redo();
      const cream = S().fabrics.find((f) => f.name === 'Cream');
      assert.deepEqual(removeFabric(cream.id), { applied: true });
      assert.equal(S().pieces.filter((p) => p.fabricId === null).length, 128);
      store().undo();
      assert.equal(S().pieces.filter((p) => p.fabricId === cream.id).length, 128);
      store().redo();
    } finally { stop(); }
    assert.deepEqual(notices, [
      ['shapes', 384, 4, 0], ['history', 0, 0, 0], ['history', 384, 4, 0],
      ['quilt', 384, 3, 0], ['history', 384, 4, 0], ['history', 384, 3, 0],
    ]);
    await store().saveNow();
    await store().load();
    assert.equal(S().pieces.filter((p) => p.fabricId === null).length, 128);
    assert.equal(S().fabrics.length, 3);
  });

  storeTest('edits: bad dependencies refuse the entire edit before publishing, revoking images or writing', async () => {
    const sq = fx.shape('square', { size: 3 }), p = fx.at(sq, 0, 0, { fabricId: pastedImage.id });
    await openQuilt({}, [sq], [p], [pastedImage]);
    await store().saveNow();
    const original = store().exportProjectFile(), asset = store().fabricAsset(imageFabric());
    await asset.ready;
    const before = db().transactions.length, emits = recordEmits();
    const blue = fx.fabric('Blue');
    try {
      for (const bad of [
        { fabrics: [blue, blue] },
        { fabrics: [blue, pastedImage], removedFabricIds: [pastedImage.id] },
        { fabrics: [blue, { ...pastedImage, id: 'photo', dataUrl: 'bad' }] },
        { fabrics: [blue, { ...pastedImage, id: 'photo', imgH: -1 }] },
        { fabrics: [blue], shapes: [sq] },
        { fabrics: [blue], shapes: [{ ...sq, id: 'new', params: null }] },
        { fabrics: [blue], shapes: [{ ...sq, id: Q.layout.LAYOUT_PREFIX + 'reserved' }] },
        { fabrics: [blue], removedShapeIds: [sq.id] },
        { fabrics: [blue], removedFabricIds: [pastedImage.id] },
      ]) {
        const change = piecesChange([{ ...p, x: 6 }], { name: 'Rejected', ...bad });
        assert.equal(Q.quiltEdits.applyChange(change).reason, 'refused');
        assert.equal(store().exportProjectFile(), original);
        assert.equal(store().fabricAsset(imageFabric()), asset);
      }
    } finally { emits.stop(); }
    assert.deepEqual(emits.reasons, []);
    assert.equal(store().canUndo(), false);
    await new Promise((resolve) => setTimeout(resolve, 420));
    assert.equal(db().transactions.length, before, 'no autosave was queued');
  });

  storeTest('edits: a pasted photo, shape and piece save together on quota retry, undo and redo', async () => {
    await openQuilt({}, [], []);
    await store().saveNow();
    const before = await stored();
    const count = db().transactions.length;
    const sq = fx.shape('square', { size: 3 }), p = fx.at(sq, 0, 0, { fabricId: pastedImage.id });
    const change = piecesChange([p], { added: [p.id], shapes: [sq], fabrics: [pastedImage] });
    db().setFailWriteOn((names) => names.includes('fabrics'));
    assert.deepEqual(Q.quiltEdits.applyChange(change), { applied: true });
    assert.equal((await store().saveNow()).reason, 'quota');
    assert.deepEqual(await stored(), before);
    db().setFailWriteOn(null);
    assert.deepEqual(await store().saveNow(), { ok: true });
    const saved = await stored();
    assert.deepEqual(saved.fabrics, [pastedImage]);
    assert.deepEqual(saved.project.order, [p.id]);
    assert.deepEqual(ids(saved.project.shapes), [sq.id]);
    store().undo();
    await store().saveNow();
    assert.deepEqual(await stored(), before);
    store().redo();
    await store().saveNow();
    assert.deepEqual(await stored(), saved);
    assert.deepEqual(db().transactions.slice(count), fx.many(4, () => ['kv', 'fabrics']));
    await store().load();
    assert.deepEqual(store().fabricById(pieceById(p.id).fabricId), pastedImage);
  });

  storeTest('edits: history keeps the original image when a later paste reuses its removed id', async () => {
    await openQuilt({}, [], [], [pastedImage]);
    const original = imageFabric();
    const asset = store().fabricAsset(original);
    await asset.ready;
    removeFabric(pastedImage.id);
    assert.equal(store().fabricAsset(original), null, 'a deleted photo cannot repopulate the cache');
    const other = { ...pastedImage, dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=' };
    Q.quiltEdits.applyChange(piecesChange(S().pieces, { fabrics: [other] }));
    assert.equal(store().fabricAsset(original), null, 'the old photo cannot take the replacement’s cache slot');
    const replacement = store().fabricAsset(imageFabric());
    assert.ok(replacement !== asset);
    await replacement.ready;
    store().undo();
    store().undo();
    assert.deepEqual(imageFabric(), pastedImage);
    store().redo();
    store().redo();
    assert.deepEqual(imageFabric(), other);
    await store().saveNow();
  });

  storeTest('edits: an import finds the white a quilt file saved as #fff, and makes no second white', async () => {
    const sq = fx.shape('square', { size: 3 });
    await openQuilt({ width: 36, height: 48 }, [sq], [], [{ id: 'f1', name: 'White', kind: 'color', color: '#fff' }]);
    // What Q.patternImport.analyse gives for one 2″ cell of white.
    const palette = [{ index: 0, lab: [100, 0, 0], rgb: [255, 255, 255], hex: '#ffffff' }];
    const result = { cols: 1, rows: 1, palette, allPalette: palette, pieces: [{ kind: 'square', cx: 0.5, cy: 0.5, rotation: 0, colour: 0 }] };
    const change = Q.patternImport.importChange(S(), result, 2, 'add', store().uid);
    assert.deepEqual(change.fabrics, []);
    assert.deepEqual(Q.layout.view(change.tree, S().shapes).pieces.map((p) => p.fabricId), ['f1'], 'the piece is in the white the quilt already had');
    await store().saveNow();
  });
  storeTest('edits: fabric and print placement apply while the layout is locked, one undo step each', async () => {
    const sq = fx.shape('square', { size: 3 });
    await openQuilt({ width: 36, height: 48 }, [sq], [fx.at(sq, 0, 0), fx.at(sq, 3, 0)], [fx.fabric('F1', 'f1')]);
    const [first, second] = S().pieces.map((p) => p.id);
    const looks = () => S().pieces.map((p) => [p.fabricId, p.fill]);
    store().setLocked(true);
    const emits = recordEmits();
    try {
      assert.deepEqual(Q.quiltEdits.applyChange(Q.quiltEdits.assignFabric(S(), [first, second], 'f1')), { applied: true });
      assert.deepEqual(Q.quiltEdits.applyChange(Q.quiltEdits.setFill(S(), [first], { zoom: 2 })), { applied: true });
    } finally {
      emits.stop();
      store().setLocked(false);
    }
    assert.deepEqual(emits.reasons, ['quilt', 'quilt'], 'one notice each');
    assert.deepEqual(looks(), [['f1', { zoom: 2 }], ['f1', undefined]]);
    assert.deepEqual(store().undo(), { applied: true });
    assert.deepEqual(looks(), [['f1', undefined], ['f1', undefined]]);
    assert.deepEqual(store().undo(), { applied: true });
    assert.deepEqual(looks(), [[null, undefined], [null, undefined]]);
    assert.equal(store().canUndo(), false);
    await store().saveNow();
  });

  // The limits of reach, refused in this order: a piece's place within 100,000″ of the canvas's corner, its scale up to 1000, a shape's points within 100,000″, a shape's corners up to 1,000.
  const TOO_FAR = { applied: false, reason: 'refused', message: 'That would put a piece too far from the canvas.' };
  const PIECE_TOO_BIG = { applied: false, reason: 'refused', message: 'That would make a piece too big.' };
  const SHAPE_TOO_BIG = { applied: false, reason: 'refused', message: 'That shape is too big.' };
  const TOO_MANY_CORNERS = { applied: false, reason: 'refused', message: 'That shape has too many corners.' };
  const pieceWith = (changes) => ({ ...S().pieces[0], ...changes });
  const shapeWith = (points) => ({ id: 'shp-test', name: 'Test', type: 'custom', params: null, points });
  const OUT_OF_REACH = [[0, 0], [100000.5, 0], [0, 1]], AT_THE_LIMIT = [[0, 0], [100000, 0], [0, -100000]];

  // The change is refused with `result`, and the quilt and its undo history are as they were.
  function assertRefused(change, result, label) {
    const [pieces, library] = [S().pieces, S().shapes];
    assert.deepEqual(Q.quiltEdits.applyChange(change), result, label);
    assert.equal(S().pieces, pieces, label);
    assert.equal(S().shapes, library, label);
    assert.equal(store().canUndo(), false, label);
  }
  storeTest.each('edits: typed geometry must survive saving and reopening', [
    { label: 'unsupported angle', type: 'angleDiamond', params: { side: 2, angle: 75 } },
    { label: 'inconsistent square', type: 'square', params: { size: 3 }, points: [[0, 0], [5, 0], [5, 5], [0, 5]] },
  ], async ({ type, params, points = Q.geo.buildShape(type, params) }) => {
    const sq = fx.shape('square', { size: 3 });
    await openQuilt({ width: 6, height: 6 }, [sq], [fx.at(sq, 0, 0)]);
    await store().flushPending();
    const before = await stored();
    const bad = { name: 'Bad', type, params, points };
    for (const edit of [Q.quiltEdits.addShape(S(), bad, store().uid), Q.quiltEdits.replaceShape(S(), sq.id, bad)]) {
      assert.equal(Q.quiltEdits.applyChange(edit).reason, 'refused');
      assert.equal(store().canUndo(), false);
      assert.deepEqual(await store().flushPending(), { ok: true });
      assert.deepEqual(await stored(), before);
    }
    const valid = fx.shape('angleDiamond', { side: 2, angle: 45 }, sq.id);
    assert.ok(Q.quiltEdits.applyChange(Q.quiltEdits.replaceShape(S(), sq.id, valid)).applied);
    await store().flushPending();
    await store().load();
    assert.deepEqual(store().shapeById(sq.id), valid);
  });
  storeTest('edits: a piece placed past 100,000″ or scaled past 1000 is refused, and the quilt is left as it was', async () => {
    const sq = fx.shape('square', { size: 3 });
    await openQuilt({ width: 36, height: 48 }, [sq], [fx.at(sq, 0, 0)]);
    for (const changes of [{ x: 100000.5 }, { y: -100000.5 }, { x: Infinity }, { y: NaN }]) {
      assertRefused(piecesChange([pieceWith(changes)]), TOO_FAR, JSON.stringify(changes));
    }
    assertRefused(piecesChange([pieceWith({ scale: 1000.5 })]), PIECE_TOO_BIG, 'scale');
    await store().saveNow();
  });
  storeTest('edits: a change holding a piece too far and another too big is refused for the position, wherever each is', async () => {
    const sq = fx.shape('square', { size: 3 });
    await openQuilt({ width: 36, height: 48 }, [sq], [fx.at(sq, 0, 0)]);
    const tooBig = pieceWith({ id: 'big', scale: 1000.5 }), tooFar = pieceWith({ id: 'far', x: 100000.5 });
    assertRefused(piecesChange([tooBig, tooFar]), TOO_FAR, 'too big first');
    assertRefused(piecesChange([tooFar, tooBig]), TOO_FAR, 'too far first');
    await store().saveNow();
  });
  // guard: the limits themselves are in reach.
  storeTest('edits: a piece placed at 100,000″ or scaled to 1000 is applied', async () => {
    const sq = fx.shape('square', { size: 3 });
    await openQuilt({ width: 36, height: 48 }, [sq], [fx.at(sq, 0, 0)]);
    for (const changes of [{ x: 100000 }, { y: -100000 }, { scale: 1000 }]) {
      assert.deepEqual(Q.quiltEdits.applyChange(piecesChange([pieceWith(changes)])), { applied: true }, JSON.stringify(changes));
      assert.equal(store().canUndo(), true);
      assert.deepEqual(store().undo(), { applied: true });
    }
    await store().saveNow();
  });
  storeTest('edits: a shape added or replaced with a point past 100,000″ is refused, and the quilt is left as it was', async () => {
    const sq = fx.shape('square', { size: 3 });
    await openQuilt({ width: 36, height: 48 }, [sq], [fx.at(sq, 0, 0)]);
    assertRefused(piecesChange(S().pieces, { shapes: [shapeWith(OUT_OF_REACH)] }), SHAPE_TOO_BIG, 'added');
    assertRefused(piecesChange(S().pieces, { replacedShapes: [{ ...sq, points: OUT_OF_REACH }] }), SHAPE_TOO_BIG, 'replaced');
    assertRefused(piecesChange(S().pieces, { shapes: [shapeWith([[0, 0], [1, NaN], [0, 1]])] }), SHAPE_TOO_BIG, 'not a number');
    await store().saveNow();
  });
  storeTest('edits: a shape added or replaced with more than 1,000 corners is refused, and the quilt is left as it was', async () => {
    const sq = fx.shape('square', { size: 3 });
    await openQuilt({ width: 36, height: 48 }, [sq], [fx.at(sq, 0, 0)]);
    assertRefused(piecesChange(S().pieces, { shapes: [shapeWith(zigzag(1001))] }), TOO_MANY_CORNERS, 'added');
    assertRefused(piecesChange(S().pieces, { replacedShapes: [{ ...sq, points: zigzag(1001) }] }), TOO_MANY_CORNERS, 'replaced');
    assertRefused(piecesChange(S().pieces, { shapes: [shapeWith([...zigzag(1000), [100000.5, 0]])] }), SHAPE_TOO_BIG, 'too big first');
    await store().saveNow();
  });
  // guard: an outline of exactly 1,000 corners is in reach.
  storeTest('edits: a shape added with 1,000 corners is applied', async () => {
    const sq = fx.shape('square', { size: 3 });
    await openQuilt({ width: 36, height: 48 }, [sq], [fx.at(sq, 0, 0)]);
    assert.deepEqual(Q.quiltEdits.applyChange(piecesChange(S().pieces, { shapes: [shapeWith(zigzag(1000))] })), { applied: true });
    assert.deepEqual(S().shapes.map((s) => s.id), [sq.id, 'shp-test']);
    await store().saveNow();
  });
  // guard: a shape reaching exactly 100,000″ is in reach.
  storeTest('edits: a shape added with points at 100,000″ is applied', async () => {
    const sq = fx.shape('square', { size: 3 });
    await openQuilt({ width: 36, height: 48 }, [sq], [fx.at(sq, 0, 0)]);
    assert.deepEqual(Q.quiltEdits.applyChange(piecesChange(S().pieces, { shapes: [shapeWith(AT_THE_LIMIT)] })), { applied: true });
    assert.deepEqual(S().shapes.map((s) => s.id), [sq.id, 'shp-test']);
    await store().saveNow();
  });
  storeTest('edits: a change with both a far piece and a too-big shape is refused for the piece', async () => {
    const sq = fx.shape('square', { size: 3 });
    await openQuilt({ width: 36, height: 48 }, [sq], [fx.at(sq, 0, 0)]);
    assertRefused(piecesChange([pieceWith({ x: 100000.5 })], { shapes: [shapeWith(OUT_OF_REACH)] }), TOO_FAR);
    await store().saveNow();
  });

  // Observe completed writes through the public revision, including no-ops.
  function countCommits(fn) {
    const before = store().revisionOf(S());
    fn();
    return store().revisionOf(S()) - before;
  }

  storeTest('edits: a change that changes nothing makes no commit, notice or undo step', async () => {
    const sq = fx.shape('square', { size: 3 });
    await openQuilt({ width: 36, height: 48 }, [sq], [fx.at(sq, 0, 0)]);
    const noChanges = [
      () => piecesChange(S().pieces),
      () => Q.quiltEdits.removePieces(S(), []),
      () => Q.quiltEdits.duplicate(S(), [], store().uid),
      // a fabric the library does not hold gives the piece no new look
      () => Q.quiltEdits.assignFabric(S(), [S().pieces[0].id], 'not-held'),
    ];
    const emits = recordEmits();
    let commits;
    try {
      commits = countCommits(() => {
        for (const change of noChanges) assert.deepEqual(Q.quiltEdits.applyChange(change()), { applied: true });
      });
    } finally { emits.stop(); }
    assert.equal(commits, 0);
    assert.deepEqual(emits.reasons, []);
    assert.equal(store().canUndo(), false);
    await store().saveNow();
  });
  storeTest('edits: a locked no-op is still refused as locked', async () => {
    const sq = fx.shape('square', { size: 3 });
    await openQuilt({ width: 36, height: 48 }, [sq], [fx.at(sq, 0, 0)]);
    store().setLocked(true);
    try { assert.deepEqual(Q.quiltEdits.applyChange(piecesChange(S().pieces)), { applied: false, reason: 'locked' }); }
    finally { store().setLocked(false); }
    await store().saveNow();
  });
  storeTest('edits: a change with only a quilt field, a fabric, an added, a removed or a replaced shape still commits', async () => {
    const sq = fx.shape('square', { size: 3 }), unused = fx.shape('hst', { size: 3 });
    const cases = {
      'a quilt field': () => piecesChange(S().pieces, { quilt: { background: '#000000' } }),
      'a fabric': () => piecesChange(S().pieces, { fabrics: [{ id: 'fab-x', name: 'X', kind: 'color', color: '#112233' }] }),
      'an added shape': () => piecesChange(S().pieces, { shapes: [fx.shape('rectangle', { w: 6, h: 3 })] }),
      'a removed shape': () => piecesChange(S().pieces, { removedShapeIds: [unused.id] }),
      'a replaced shape': () => piecesChange(S().pieces, { replacedShapes: [{ ...unused, name: 'New' }] }),
    };
    for (const [name, change] of Object.entries(cases)) {
      await openQuilt({ width: 36, height: 48 }, [sq, unused], [fx.at(sq, 0, 0)]);
      let applied;
      const commits = countCommits(() => { applied = Q.quiltEdits.applyChange(change()); });
      assert.deepEqual(applied, { applied: true }, name);
      assert.equal(commits, 1, name);
      assert.equal(store().canUndo(), true, name);
    }
    await store().saveNow();
  });

  // fresh() names the quilt 'Untitled quilt'.
  storeTest('applyChange: a change\'s name becomes the quilt\'s name in the same undo step', async () => {
    await fresh();
    assert.equal(S().name, 'Untitled quilt');
    const change = { ...piecesChange(S().pieces), name: 'Rail Fence' };
    assert.deepEqual(Q.quiltEdits.applyChange(change), { applied: true });
    assert.equal(S().name, 'Rail Fence');
    assert.equal(store().canUndo(), true);
    assert.deepEqual(store().undo(), { applied: true });
    assert.equal(S().name, 'Untitled quilt');
    assert.deepEqual(store().redo(), { applied: true });
    assert.equal(S().name, 'Rail Fence');
    await store().saveNow();
  });
  storeTest('applyChange: a refused change and a locked layout leave the quilt\'s name', async () => {
    await fresh();
    const named = (more) => ({ ...piecesChange(S().pieces), name: 'X', ...more });
    assert.deepEqual(Q.quiltEdits.applyChange({ ok: false, message: 'no', name: 'X' }), { applied: false, reason: 'refused', message: 'no' });
    assert.equal(S().name, 'Untitled quilt');
    store().setLocked(true);
    try { assert.deepEqual(Q.quiltEdits.applyChange(named()), { applied: false, reason: 'locked' }); }
    finally { store().setLocked(false); }
    assert.equal(S().name, 'Untitled quilt');
    assert.equal(store().canUndo(), false);
    await store().saveNow();
  });
  storeTest('applyChange: a change with the quilt\'s own name and nothing else makes no commit or undo step', async () => {
    await fresh();
    const commits = countCommits(() => {
      assert.deepEqual(Q.quiltEdits.applyChange({ ...piecesChange(S().pieces), name: S().name }), { applied: true });
    });
    assert.equal(commits, 0);
    assert.equal(S().name, 'Untitled quilt');
    assert.equal(store().canUndo(), false);
    await store().saveNow();
  });
  storeTest('applyChange: a border change, which holds no name, leaves the quilt\'s name', async () => {
    const sq = fx.shape('square', { size: 3 });
    await openQuilt({ width: 36, height: 48 }, [sq], [fx.at(sq, 0, 0)]);
    const name = S().name;
    assert.deepEqual(Q.quiltEdits.applyChange(Q.borders.addBorder(S(), { width: 4, fabricId: null }, store().uid)), { applied: true });
    assert.equal(S().name, name);
    assert.deepEqual(store().undo(), { applied: true });
    assert.equal(S().name, name);
    await store().saveNow();
  });
})();
