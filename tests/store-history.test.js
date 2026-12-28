/* Undo and redo across fabric edits, layout locks and structural snapshots. */
(function () {
  'use strict';

  const {
    store, S, storeTest, fresh, applyTree, addPiece, pieceById, storedTree, removeFabric,
    imageFabric, pastedImage, db, writesDuring, PNG, NO_REPAIRS, APPLIED, ids, recordEmits,
    throwsTypeError,
  } = window.QTestStore;

  // ---------------------------------------------------------------- undoable fabrics

  storeTest('standalone fabric changes save the library and its order together before the next event', async () => {
    await fresh();
    async function checkSave(edit) {
      const { transactions, written: { project, fabrics } } = await writesDuring(edit);
      assert.deepEqual(transactions, [['kv', 'fabrics']]);
      assert.deepEqual(project.fabricOrder, ids(S().fabrics));
      assert.deepEqual(fabrics, S().fabrics);
    }
    await checkSave(() => store().addFabric({ id: 'solid', name: 'Rust', kind: 'color', color: '#a0522d' }));
    await checkSave(() => store().addFabric(pastedImage));
    await checkSave(() => store().updateFabric(pastedImage.id, { name: 'Renamed', widthIn: 12 }));
    await checkSave(() => store().removeFabric('solid'));
  });

  storeTest('addFabric is one undo step, and redo brings the same fabric back', async () => {
    await fresh();
    const before = S().fabrics;
    const f = store().addFabric({ name: 'Rust', kind: 'color', color: '#a0522d' });
    assert.ok(Object.isFrozen(f) && Object.isFrozen(S().fabrics));
    assert.ok(!before.includes(f));
    assert.ok(store().canUndo());
    store().undo();
    assert.equal(S().fabrics, before);
    assert.equal(store().canUndo(), false, 'exactly one step');
    store().redo();
    assert.equal(store().fabricById(f.id), f);
    await store().saveNow();
  });

  storeTest('saving the fabric dialog replaces just the edited record in one undo step', async () => {
    await fresh();
    const before = S().fabrics, solid = before.find((f) => f.kind === 'color');
    const old = { name: solid.name, color: solid.color };
    store().updateFabric(solid.id, { name: 'Renamed', color: '#000000' });
    const after = S().fabrics, edited = store().fabricById(solid.id);
    assert.ok(after !== before && edited !== solid);
    assert.ok(Object.isFrozen(after) && Object.isFrozen(edited) && Object.isFrozen(solid));
    assert.deepEqual({ name: solid.name, color: solid.color }, old, 'the dialog still holds the original values');
    assert.deepEqual(edited, { ...solid, name: 'Renamed', color: '#000000' });
    assert.ok(before.every((f, i) => after[i] === (f === solid ? edited : f)), 'same positions and unchanged records');
    assert.deepEqual(store().undo(), APPLIED);
    assert.equal(S().fabrics, before);
    assert.equal(store().canUndo(), false, 'exactly one step');
    assert.deepEqual(store().redo(), APPLIED);
    assert.equal(S().fabrics, after);
    await store().saveNow();
  });

  storeTest('updateFabric of an image width undoes and keeps the photo and its asset', async () => {
    await fresh();
    const img = imageFabric();
    const { dataUrl, widthIn } = img;
    const asset = store().fabricAsset(img);
    const before = S().fabrics;
    store().updateFabric(img.id, { dataUrl, widthIn });
    assert.equal(S().fabrics, before, 'a no-op keeps the library');
    assert.equal(store().fabricAsset(img), asset, 'resubmitting identical bytes keeps the decoded image');
    assert.equal(store().canUndo(), false);
    store().updateFabric(img.id, { widthIn: widthIn + 2 });
    const edited = store().fabricById(img.id);
    assert.equal(edited.widthIn, widthIn + 2);
    assert.equal(edited.dataUrl, dataUrl);
    assert.equal(img.widthIn, widthIn);
    assert.equal(store().fabricAsset(edited), asset);
    assert.deepEqual(store().undo(), APPLIED);
    assert.equal(store().fabricById(img.id), img);
    assert.equal(store().fabricAsset(img), asset);
    assert.deepEqual(store().redo(), APPLIED);
    assert.equal(store().fabricById(img.id), edited);
    assert.equal(store().fabricAsset(edited), asset);
    await store().saveNow();
  });

  storeTest('undoing removeFabric brings the photo back, in place, to the pieces and the database', async () => {
    await fresh();
    const img = imageFabric();
    const { dataUrl } = img;
    const index = S().fabrics.indexOf(img);
    const piece = addPiece(img.id);
    const oldUrl = store().fabricAsset(img).url;
    await store().fabricAsset(img).ready;

    removeFabric(img.id);
    assert.equal(store().fabricById(img.id), undefined);
    assert.equal(pieceById(piece.id).fabricId, null);

    store().undo();
    const back = store().fabricById(img.id);
    assert.ok(back, 'fabric is back');
    assert.equal(back.dataUrl, dataUrl, 'photo is back');
    assert.equal(S().fabrics.indexOf(back), index, 'same place in the library');
    assert.equal(pieceById(piece.id).fabricId, img.id, 'piece has it again');
    assert.ok(store().fabricAsset(back).url !== oldUrl, 'removal released the old object URL');
    assert.ok(store().canUndo(), 'the piece step is still there: removal was one step');

    await store().saveNow();
    await store().load();
    assert.equal(store().fabricById(img.id).dataUrl, dataUrl, 'written back to IndexedDB');
    assert.equal(pieceById(piece.id).fabricId, img.id);
  });

  storeTest('redoing removeFabric deletes it from the database again', async () => {
    await fresh();
    const img = imageFabric();
    removeFabric(img.id);
    store().undo();
    store().redo();
    assert.equal(store().fabricById(img.id), undefined);
    await store().saveNow();
    await store().load();
    assert.equal(store().fabricById(img.id), undefined, 'gone from IndexedDB');
  });

  storeTest('undo of a removed photo added this session restores its image data', async () => {
    await fresh();
    const f = store().addFabric({ name: 'Photo', kind: 'image', widthIn: 8, dataUrl: PNG, imgW: 1, imgH: 1 });
    removeFabric(f.id);
    store().undo();
    assert.equal(store().fabricById(f.id).dataUrl, PNG);
    store().undo();
    assert.equal(store().fabricById(f.id), undefined);
    store().redo();
    assert.equal(store().fabricById(f.id).dataUrl, PNG);
    await store().saveNow();
  });

  storeTest('snapshots keep fabric metadata in order but never image data', async () => {
    await fresh();
    store().addFabric({ name: 'Photo', kind: 'image', widthIn: 8, dataUrl: PNG, imgW: 1, imgH: 1 });
    const snap = store().snapshot();
    assert.ok(!snap.includes('data:'), 'no data: URL in the snapshot');
    const fabrics = JSON.parse(snap).fabrics;
    assert.deepEqual(ids(fabrics), ids(S().fabrics));
    assert.equal(fabrics[fabrics.length - 1].name, 'Photo');
    await store().saveNow();
  });

  storeTest('grouped adds (commit: false, then one commit) make one undo step', async () => {
    await fresh();
    const before = ids(S().fabrics);
    const { transactions } = db();
    const writes = transactions.length;
    const a = store().addFabric({ name: 'A', kind: 'color', color: '#111111' }, { commit: false });
    const b = store().addFabric({ name: 'B', kind: 'color', color: '#222222' }, { commit: false });
    await Promise.resolve();
    assert.equal(transactions.length, writes, 'no separate writes for the staged fabrics');
    assert.equal(store().canUndo(), false, 'no step yet');
    const imported = { id: 'pc_import', shapeId: S().shapes[0].id, x: 0, y: 0, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: a.id, fill: {} };
    applyTree((tree) => {
      tree.layout.centre.pieces.push(imported);
      tree.order.push(imported.id);
    });
    store().undo();
    assert.deepEqual(ids(S().fabrics), before);
    assert.equal(S().pieces.length, 0);
    assert.equal(store().canUndo(), false, 'one step for the whole import');
    store().redo();
    assert.ok(store().fabricById(a.id) && store().fabricById(b.id));
    assert.equal(pieceById('pc_import').fabricId, a.id);
    await store().saveNow();
    assert.deepEqual(transactions.slice(writes), [['kv', 'fabrics']], 'one transaction for the whole import');
  });

  storeTest('an undo that changes fabrics emits history (the app re-renders the library on it)', async () => {
    await fresh();
    store().addFabric({ name: 'X', kind: 'color', color: '#333333' });
    const emits = recordEmits();
    store().undo();
    emits.stop();
    assert.deepEqual(emits.reasons, ['history']);
    await store().saveNow();
  });

  storeTest('pieceOrLibraryEdits counts the commits, undos and redos that change the pieces, shapes or fabrics', async () => {
    await fresh();
    const counted = () => store().pieceOrLibraryEdits();
    const at = counted();
    const f = store().addFabric({ name: 'A', kind: 'color', color: '#111111' });
    store().updateFabric(f.id, { color: '#222222' });
    const counting = { id: 'pc_count', shapeId: S().shapes[0].id, x: 0, y: 0, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: f.id, fill: {} };
    applyTree((tree) => {
      tree.layout.centre.pieces.push(counting);
      tree.order.push(counting.id);
    });
    assert.equal(counted(), at + 3, 'add, colour and a piece');
    S().name = 'Renamed';
    store().commit('name');
    S().quilt.showGrid = !S().quilt.showGrid;
    store().commit('quilt');
    store().setLocked(true);
    store().setLocked(false);
    assert.equal(counted(), at + 3, 'a rename, the grid and the lock are not counted');
    store().undo(); // the grid
    assert.equal(counted(), at + 3, 'an undo that leaves the pieces and libraries as they were is not counted');
    store().undo(); // the rename
    store().undo(); // the piece
    assert.equal(counted(), at + 4, 'an undo of a piece is counted');
    store().redo();
    assert.equal(counted(), at + 5, 'so is its redo');
    await store().saveNow();
  });

  storeTest('newProject, importProjectFile and load still reset history', async () => {
    await fresh();
    store().addFabric({ name: 'X', kind: 'color', color: '#333333' });
    store().newProject(true);
    assert.equal(store().canUndo(), false, 'newProject');
    store().addFabric({ name: 'Y', kind: 'color', color: '#444444' });
    store().importProjectFile(store().exportProjectFile());
    assert.equal(store().canUndo(), false, 'importProjectFile');
    store().addFabric({ name: 'Z', kind: 'color', color: '#555555' });
    await store().saveNow();
    await store().load();
    assert.equal(store().canUndo(), false, 'load');
    assert.ok(S().fabrics.some((f) => f.name === 'Z'));
  });

  storeTest('store: directional fabric is normalized on add, update, open and round-trip without spurious undo', async () => {
    await fresh();
    const f = store().addFabric({ name: 'Stripe', kind: 'color', color: '#223344', directional: false });
    assert.equal('directional' in f, false, 'addFabric strips non-true directional');
    const dir = store().addFabric({ name: 'Floral', kind: 'color', color: '#884422', directional: true });
    assert.equal(dir.directional, true, 'addFabric keeps directional: true');

    // Untouched saves produce zero undo step (fresh baseline after importProjectFile)
    const exported = store().exportProjectFile();
    store().importProjectFile(exported);
    assert.equal(store().canUndo(), false, 'clean baseline after import');
    const f2 = store().fabricById(f.id);
    const dir2 = store().fabricById(dir.id);
    assert.equal('directional' in f2, false, 'non-directional stays omitted after round-trip');
    assert.equal(dir2.directional, true, 'directional: true survives .quilt export/import round-trip');

    // Saving untouched non-directional and untouched directional fabrics records no undo step
    store().updateFabric(f2.id, { name: f2.name, color: f2.color });
    assert.equal(store().canUndo(), false, 'untouched non-directional save records no undo');
    store().updateFabric(dir2.id, { name: dir2.name, color: dir2.color, directional: true });
    assert.equal(store().canUndo(), false, 'untouched directional save records no undo');

    // Clearing directional via undefined or false removes the property cleanly and records undo
    store().updateFabric(dir2.id, { directional: undefined });
    assert.equal('directional' in store().fabricById(dir2.id), false, 'undefined deletes directional');
    assert.equal(store().canUndo(), true);
    store().undo();
    assert.equal(store().fabricById(dir2.id).directional, true, 'undo restores directional');
    store().updateFabric(dir2.id, { directional: false });
    assert.equal('directional' in store().fabricById(dir2.id), false, 'false deletes directional');

    // Opening a file with malformed directional values keeps only strict boolean true on both solid and image fabrics
    const PNG1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=';
    const raw = JSON.parse(exported);
    raw.fabrics = [
      { id: 'c_true', name: 'CTrue', kind: 'color', color: '#112233', directional: true },
      { id: 'c_false', name: 'CFalse', kind: 'color', color: '#112233', directional: false },
      { id: 'c_str', name: 'CStr', kind: 'color', color: '#112233', directional: 'true' },
      { id: 'i_true', name: 'ITrue', kind: 'image', dataUrl: PNG1, imgW: 1, imgH: 1, widthIn: 6, directional: true },
      { id: 'i_num', name: 'INum', kind: 'image', dataUrl: PNG1, imgW: 1, imgH: 1, widthIn: 6, directional: 1 },
    ];
    store().importProjectFile(JSON.stringify(raw));
    assert.equal(store().fabricById('c_true').directional, true);
    assert.equal('directional' in store().fabricById('c_false'), false);
    assert.equal('directional' in store().fabricById('c_str'), false);
    assert.equal(store().fabricById('i_true').directional, true);
    assert.equal('directional' in store().fabricById('i_num'), false);
    assert.deepEqual(store().lastRepairs(), NO_REPAIRS);
    await store().saveNow();
  });

  // ---------------------------------------------------------------- undo on a locked layout

  const LOCKED = { applied: false, reason: 'locked' };

  storeTest('a false layout flag cannot bypass the lock on forward edits', async () => {
    await fresh();
    const a = addPiece(null);
    addPiece(null);
    const q = Q.quiltEdits;
    const shape = S().shapes.find((s) => s.id === a.shapeId);
    store().setLocked(true);
    await store().saveNow();
    const before = store().snapshot(), revision = store().revisionOf(S());
    const changes = [
      q.canvasSize(S(), { width: S().quilt.width + 2 }),
      q.reorder(S(), [a.id], 'front'),
      q.replaceShape(S(), shape.id, { ...shape, name: 'Different' }),
    ];
    for (const change of changes) {
      assert.ok(change.ok);
      assert.deepEqual(q.applyChange({ ...change, layout: false }), LOCKED);
      assert.equal(store().snapshot(), before);
      assert.equal(store().revisionOf(S()), revision);
      assert.equal(store().canRedo(), false);
    }
    store().setLocked(false);
    assert.deepEqual(store().undo(), APPLIED);
    assert.equal(S().pieces.length, 1, 'no intermediate history entries');
    await store().saveNow();
  });

  // Three steps: a piece added at (0, 0), moved to x = 6, then given the first fabric. Returns the piece's id.
  function moveThenFabric() {
    const piece = addPiece(null);
    Q.quiltEdits.applyChange(Q.quiltEdits.moveBy(S(), [piece.id], 6, 0));
    Q.quiltEdits.applyChange(Q.quiltEdits.assignFabric(S(), [piece.id], S().fabrics[0].id));
    return piece.id;
  }

  // The step `edit` makes, applied unlocked on a quilt with one piece, undone while the layout is locked: the undo's result.
  function undoLockedAfter(edit) {
    addPiece(null);
    edit();
    store().setLocked(true);
    return store().undo();
  }

  // A move on a quilt with layout shapes keeps the library and the view's shapes: the view's memo and the editor's fast
  // redraw both key on them (task 1.5 review, I3).
  storeTest('a move, undo and redo reuse both libraries and the view with layout shapes', async () => {
    await fresh();
    store().importProjectFile(JSON.stringify(fx.projectFile(fx.nine())));
    const repeat = Q.blocks.repeat(S(), S().pieces.map((p) => p.id), { name: '', across: 3, down: 3, layout: 'alternate', plainFabricId: null }, store().uid);
    assert.deepEqual(Q.quiltEdits.applyChange(repeat), APPLIED);
    const { shapes, fabrics } = S(), library = Q.layout.libraryOf(shapes);
    assert.ok(shapes.some((s) => s.layout), 'the plain blocks lay a layout shape');
    assert.ok(Object.isFrozen(shapes) && Object.isFrozen(library));
    const check = (result) => {
      assert.deepEqual(result, APPLIED);
      assert.equal(S().shapes, shapes, 'the same view shapes');
      assert.equal(Q.layout.libraryOf(S().shapes), library, 'the same shape library');
      assert.equal(S().fabrics, fabrics, 'the same fabric library');
    };
    check(Q.quiltEdits.applyChange(Q.quiltEdits.moveBy(S(), ['n5'], 0.5, 0)));
    check(store().undo());
    check(store().redo());
    await store().saveNow();
  });

  storeTest('locked: undo goes back through a fabric change, then refuses the move and changes nothing', async () => {
    await fresh();
    const id = moveThenFabric();
    store().setLocked(true);
    assert.deepEqual(store().undo(), APPLIED, 'the fabric change undoes');
    assert.equal(pieceById(id).fabricId, null, 'the fabric came off');
    const before = store().snapshot();
    assert.deepEqual(store().undo(), LOCKED, 'the move is refused');
    assert.equal(store().snapshot(), before, 'the quilt is as it was');
    assert.equal(pieceById(id).x, 6, 'the piece has not moved');
    assert.ok(store().canUndo() && store().canRedo(), 'both lists still hold their steps');
    store().commit('quilt');
    assert.ok(store().canRedo(), 'the last snapshot is the quilt as it is, so a commit makes no step');
    store().setLocked(false);
    assert.deepEqual(store().undo(), APPLIED, 'unlocked, the move undoes');
    assert.equal(pieceById(id).x, 0);
    assert.deepEqual([store().redo(), pieceById(id).x], [APPLIED, 6], 'redo brings the move back');
    assert.deepEqual([store().redo(), pieceById(id).fabricId], [APPLIED, S().fabrics[0].id], 'then the fabric');
    assert.equal(store().canRedo(), false, 'the redo list held exactly those two');
    await store().saveNow();
  });

  storeTest('locked: redo refuses a move and changes nothing, and goes on through a fabric change', async () => {
    await fresh();
    const id = moveThenFabric();
    store().undo();
    store().undo();
    store().setLocked(true);
    const before = store().snapshot();
    assert.deepEqual(store().redo(), LOCKED, 'the move is refused');
    assert.equal(store().snapshot(), before);
    assert.ok(store().canUndo() && store().canRedo());
    store().setLocked(false);
    store().redo();
    store().setLocked(true);
    assert.deepEqual(store().redo(), APPLIED, 'the fabric change redoes while locked');
    assert.equal(pieceById(id).fabricId, S().fabrics[0].id);
    await store().saveNow();
  });

  storeTest('unlocked: a fabric change and a move both undo', async () => {
    await fresh();
    const id = moveThenFabric();
    assert.deepEqual([store().undo(), store().undo()], [APPLIED, APPLIED]);
    assert.deepEqual([pieceById(id).x, pieceById(id).fabricId], [0, null]);
    await store().saveNow();
  });

  storeTest('locked: a print placement and a library-only shape undo', async () => {
    await fresh();
    const placed = undoLockedAfter(() => Q.quiltEdits.applyChange(Q.quiltEdits.setFill(S(), [S().pieces[0].id], { zoom: 2, rotation: 0, offsetX: 1, offsetY: 0 })));
    assert.deepEqual(placed, APPLIED, 'a print placement is not layout');
    await fresh();
    const added = undoLockedAfter(() => Q.quiltEdits.applyChange(Q.quiltEdits.addShape(S(), { ...S().shapes[0], id: 'shp_unused', name: 'Unused' }, store().uid)));
    assert.deepEqual(added, APPLIED, 'a shape no piece uses is not layout');
    assert.equal(store().shapeById('shp_unused'), undefined);
    await store().saveNow();
  });

  storeTest('locked: the canvas size, a used shape\'s outline or name, a reorder and linked blocks are each refused', async () => {
    const refused = {};
    const replaceFirstShape = (data) => Q.quiltEdits.applyChange(Q.quiltEdits.replaceShape(S(), S().shapes[0].id, { ...S().shapes[0], ...data }));
    await fresh();
    refused.size = undoLockedAfter(() => Q.quiltEdits.applyChange(Q.quiltEdits.canvasSize(S(), { width: S().quilt.width + 4 })));
    await fresh();
    refused.outline = undoLockedAfter(() => replaceFirstShape({ points: [[0, 0], [9, 0], [0, 9]] }));
    await fresh();
    refused.rename = undoLockedAfter(() => replaceFirstShape({ name: 'Renamed' }));
    await fresh();
    addPiece(null);
    refused.reorder = undoLockedAfter(() => Q.quiltEdits.applyChange(Q.quiltEdits.reorder(S(), [S().pieces[0].id], 'front')));
    await fresh();
    refused.blocks = undoLockedAfter(() => applyTree((tree) => tree.blocks.push({ id: 'blk_1', name: 'Block', width: 3, height: 3, parts: [] })));
    assert.deepEqual(refused, { size: LOCKED, outline: LOCKED, rename: LOCKED, reorder: LOCKED, blocks: LOCKED });
    await store().saveNow();
  });

  // Two single-square blocks with a 1″ upright sashing strip between them.
  const SASHED_GRID = (partId) => ({
    id: 'grd_1', left: 0, top: 0, block: 'blk_1', arrangement: 'straight', across: 2, down: 1,
    cells: ['pc_c1', 'pc_c2'].map(id => ({ kind: 'linked', block: 'blk_1',
      copy: { rotation: 0, flipX: 1, flipY: 1 }, ids: { [partId]: id } })),
    plainFabric: null, triangles: null,
    sashing: { width: 1, fabric: null, cornerstones: false, cornerFabric: null, own: { 'u:r0:c0': { id: 'pc_s1', fabricId: null } } },
  });
  // The quilt holding SASHED_GRID, its block and its pieces in the drawing order, as one undo step.
  function addSashedGrid(partId = 'p1') {
    const part = { id: partId, shapeId: S().shapes[0].id, x: 1.5, y: 1.5, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: null, fill: {} };
    applyTree((tree) => {
      tree.blocks.push({ id: 'blk_1', name: 'Block', width: 4, height: 4, parts: [part] });
      tree.layout.centre.grids.push(SASHED_GRID(partId));
      tree.order.push('pc_c1', 'pc_s1', 'pc_c2');
    });
  }
  const gridOf = (tree) => tree.layout.centre.grids[0];

  storeTest('locked: part ids matching metadata fields still protect swapped patches on undo and redo', async () => {
    for (const key of ['construction', 'fabricId', 'fill']) {
      await fresh();
      addSashedGrid(key);
      const first = () => gridOf(S()).cells[0].ids[key];
      assert.deepEqual(Q.quiltEdits.applyChange(Q.gridEdits.swap(S(), gridOf(S()).id, 0, 1)), APPLIED);
      store().setLocked(true);
      assert.deepEqual(store().undo(), LOCKED, key);
      assert.equal(first(), 'pc_c2');
      store().setLocked(false);
      assert.deepEqual(store().undo(), APPLIED);
      store().setLocked(true);
      assert.deepEqual(store().redo(), LOCKED, key);
      assert.equal(first(), 'pc_c1');
      store().setLocked(false);
    }
  });

  storeTest('locked: undo goes back through a fabric edit, Remove fabric and a fabric promoted to the sashing', async () => {
    const fabricOf = (step) => {
      addSashedGrid();
      addPiece(null);
      const fabric = S().fabrics[0].id;
      step(fabric);
      store().setLocked(true);
      const undone = store().undo();
      store().setLocked(false);
      return undone;
    };
    const undone = {};
    await fresh();
    undone.edit = fabricOf((fabric) => Q.quiltEdits.applyChange(Q.quiltEdits.assignFabric(S(), [S().pieces[0].id], fabric)));
    await fresh();
    undone.remove = fabricOf((fabric) => {
      applyTree((tree) => { tree.blocks[0].parts[0].fabricId = fabric; });
      removeFabric(fabric);
    });
    await fresh();
    undone.promoted = fabricOf((fabric) => {
      applyTree((tree) => { gridOf(tree).sashing.own['u:r0:c0'].fabricId = fabric; });
      applyTree((tree) => {
        gridOf(tree).sashing.fabric = fabric;
        delete gridOf(tree).sashing.own['u:r0:c0'].fabricId;
      });
    });
    assert.deepEqual(undone, { edit: APPLIED, remove: APPLIED, promoted: APPLIED });
    await store().saveNow();
  });

  storeTest('locked: undo refuses a centre size, grid counts, a sashing width and the drawing order, and changes nothing', async () => {
    const refusedAfter = (step) => {
      addSashedGrid();
      addPiece(null);
      step();
      store().setLocked(true);
      const before = store().snapshot();
      const undone = store().undo();
      const unchanged = store().snapshot() === before;
      store().setLocked(false);
      return [undone, unchanged];
    };
    const refused = {};
    await fresh();
    refused.size = refusedAfter(() => Q.quiltEdits.applyChange(Q.quiltEdits.canvasSize(S(), { height: 40 })));
    await fresh();
    refused.counts = refusedAfter(() => applyTree((tree) => {
      gridOf(tree).across = 3;
      gridOf(tree).cells.push({ kind: 'empty' });
      gridOf(tree).sashing.own['u:r0:c1'] = { id: 'pc_s2' };
      tree.order.push('pc_s2');
    }));
    await fresh();
    refused.sashing = refusedAfter(() => applyTree((tree) => { gridOf(tree).sashing.width = 2; }));
    await fresh();
    refused.order = refusedAfter(() => applyTree((tree) => tree.order.reverse()));
    const lockedAndUnchanged = [LOCKED, true];
    assert.deepEqual(refused, { size: lockedAndUnchanged, counts: lockedAndUnchanged, sashing: lockedAndUnchanged, order: lockedAndUnchanged });
    await store().saveNow();
  });

  storeTest('undo and redo with no step left say so', async () => {
    await fresh();
    const empty = { applied: false, reason: 'empty' };
    assert.deepEqual([store().undo(), store().redo()], [empty, empty]);
  });

  storeTest('format 3: fabric-only changeBorder on a reopened mitred border undoes while layout is locked', async () => {
    await fresh();
    const nine = fx.nine();
    store().importProjectFile(JSON.stringify(fx.projectFile({ ...nine, quilt: { ...nine.quilt, snapStep: 1 } })));
    assert.deepEqual(Q.quiltEdits.applyChange(Q.borders.addBorder(S(), { width: 2, fabricId: 'cream', mitred: true }, store().uid)), APPLIED);
    const saved = store().exportProjectFile();
    await fresh();
    store().importProjectFile(saved);
    assert.equal(S().layout.borders[0].mitred, true);
    assert.equal(S().layout.borders[0].fabric, 'cream');

    store().setLocked(true);
    const changed = Q.quiltEdits.applyChange(Q.borders.changeBorder(S(), 0, { fabricId: 'navy' }));
    assert.deepEqual(changed, APPLIED, 'fabric-only changeBorder applies while locked');
    assert.equal(S().layout.borders[0].fabric, 'navy');
    assert.deepEqual(store().undo(), APPLIED, 'undo of fabric-only changeBorder succeeds while locked');
    assert.equal(S().layout.borders[0].fabric, 'cream');
    assert.deepEqual(store().redo(), APPLIED, 'redo of fabric-only changeBorder succeeds while locked');
    assert.equal(S().layout.borders[0].fabric, 'navy');
    store().setLocked(false);
    await store().saveNow();
  });

  // Repeat lays its grid only from task 1.6, so the layout edits here are the ones that write the tree now: the canvas
  // size and a move.
  storeTest('format 3: undo of a layout edit keeps the ticks and on-hand amounts typed since', async () => {
    await fresh();
    const piece = addPiece(S().fabrics[0].id);
    Q.quiltEdits.applyChange(Q.quiltEdits.canvasSize(S(), { width: 40 }));
    Q.quiltEdits.applyChange(Q.quiltEdits.moveBy(S(), [piece.id], 3, 0));
    const typed = { cutDone: { 'row|fab1': 4 }, onHand: { [S().fabrics[0].id]: { amount: 1, unit: 'yard' } } };
    store().setGuideState(typed);
    assert.deepEqual([store().undo(), store().undo()], [APPLIED, APPLIED]);
    assert.deepEqual([S().quilt.width, pieceById(piece.id).x], [36, 0], 'the layout as it was');
    assert.deepEqual([S().quilt.cutDone, S().quilt.onHand], [typed.cutDone, typed.onHand], 'the ticks and on hand as typed');
    await store().saveNow();
  });

  storeTest('format 3: an undo rebuilds the view of the restored tree, and with freezeTree the tree and view cannot be written in place', async () => {
    await fresh();
    const piece = addPiece(null);
    Q.quiltEdits.applyChange(Q.quiltEdits.canvasSize(S(), { width: 40, height: 44 }));
    Q.quiltEdits.applyChange(Q.quiltEdits.moveBy(S(), [piece.id], 2, 1));
    store().undo();
    store().undo();
    const seen = Q.layout.view(storedTree(), S().shapes);
    assert.deepEqual([S().pieces, S().quilt.width, S().quilt.height], [seen.pieces, 36, 36], 'the view of the tree, and its size on the quilt');
    const writes = {
      'a loose piece': () => { S().layout.centre.pieces[0].x = 5; },
      'a view piece': () => { S().pieces[0].x = 5; },
      'the drawing order': () => S().order.push('x'),
      'the centre': () => { S().layout.centre.width = 5; },
    };
    assert.deepEqual(Object.keys(writes).filter((what) => !throwsTypeError(writes[what])), [], 'each write throws');
    await store().saveNow();
  });

  storeTest('format 3: with freezeTree, an in-place write to a loose piece throws', async () => {
    await fresh();
    addPiece(null);
    assert.equal(throwsTypeError(() => { S().layout.centre.pieces[0].x = 1; }), true);
    await store().saveNow();
  });

  storeTest('format 3: quilt settings written in place survive the next edit, on the same quilt object', async () => {
    await fresh();
    const piece = addPiece(null), quilt = S().quilt;
    store().setCuttingSettings({ seamAllowance: 0.5 });
    S().quilt.showGrid = false;
    assert.deepEqual(Q.quiltEdits.applyChange(Q.quiltEdits.moveBy(S(), [piece.id], 1, 0)), APPLIED);
    assert.deepEqual([S().quilt === quilt, S().quilt.seamAllowance, S().quilt.showGrid], [true, 0.5, false]);
    await store().saveNow();
  });

  storeTest('format 3: the edit counter counts a layout change and an order change', async () => {
    await fresh();
    const first = addPiece(null);
    addPiece(null);
    const at = store().pieceOrLibraryEdits();
    Q.quiltEdits.applyChange(Q.quiltEdits.canvasSize(S(), { width: 40 }));
    Q.quiltEdits.applyChange(Q.quiltEdits.reorder(S(), [first.id], 'front'));
    assert.equal(store().pieceOrLibraryEdits(), at + 2);
    await store().saveNow();
  });

  storeTest('format 3: Remove fabric writes through the tree, taking the fabric off loose pieces and block parts', async () => {
    await fresh();
    const fabric = S().fabrics[0].id;
    const piece = addPiece(fabric);
    const part = { id: 'p1', shapeId: S().shapes[0].id, x: 1.5, y: 1.5, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: fabric, fill: {} };
    applyTree((tree) => tree.blocks.push({ id: 'blk_1', name: 'Block', width: 3, height: 3, parts: [part] }));
    removeFabric(fabric);
    assert.deepEqual([pieceById(piece.id).fabricId, S().layout.centre.pieces[0].fabricId, S().blocks[0].parts[0].fabricId], [null, null, null]);
    assert.equal(S().fabrics.some((f) => f.id === fabric), false);
    assert.deepEqual(store().undo(), APPLIED, 'one undo step');
    assert.deepEqual([pieceById(piece.id).fabricId, S().blocks[0].parts[0].fabricId], [fabric, fabric]);
    await store().saveNow();
  });

  storeTest('history: replacing a shape freezes its sizes and every point and shares the other records', async () => {
    await fresh();
    const { shapes, fabrics } = S(), square = shapes.find(s => s.type === 'square');
    const larger = fx.shape('square', { size: square.params.size + 1 }, square.id);
    // A shallow freeze alone would still allow a point to change in every history entry.
    larger.points = Object.freeze(larger.points.map(p => [...p]));
    assert.deepEqual(Q.quiltEdits.applyChange(Q.quiltEdits.replaceShape(S(), square.id, larger)), APPLIED);
    const after = S().shapes, edited = store().shapeById(square.id);
    assert.equal(edited.params.size, square.params.size + 1);
    assert.ok(shapes.every((s, i) => after[i] === (s === square ? edited : s)));
    assert.equal(S().fabrics, fabrics);
    assert.ok(Object.isFrozen(shapes) && Object.isFrozen(after));
    for (const shape of [square, edited]) {
      assert.ok(Object.isFrozen(shape) && Object.isFrozen(shape.params));
      assert.ok(Object.isFrozen(shape.points) && shape.points.every(Object.isFrozen));
      assert.ok(throwsTypeError(() => { shape.points[0][0] = 99; }));
    }
    assert.deepEqual(store().undo(), APPLIED);
    assert.equal(S().shapes, shapes);
    assert.deepEqual(store().redo(), APPLIED);
    assert.equal(S().shapes, after);
    await store().saveNow();
  });

  storeTest('history: undo isolates fabric and quilt edits and shares unchanged libraries and tree nodes', async () => {
    await fresh();
    const firstPiece = addPiece(S().fabrics[0].id);
    const secondPiece = addPiece(S().fabrics[1].id);
    const treeBefore = S().layout.centre.pieces;
    const fabId = S().fabrics[0].id;
    const oldColor = S().fabrics[0].color;

    const shapes = S().shapes;
    store().updateFabric(fabId, { color: '#123abc', name: 'Edited Navy' });
    const fabrics = S().fabrics;
    assert.equal(S().shapes, shapes);
    S().quilt.showGrid = false;
    store().commit('quilt');

    // The quilt toggle does not need new copies of either library.
    assert.deepEqual(store().undo(), APPLIED);
    assert.equal(S().shapes, shapes);
    assert.equal(S().fabrics, fabrics);
    assert.equal(S().quilt.showGrid, true);
    assert.equal(store().fabricById(fabId).color, '#123abc');

    assert.deepEqual(store().undo(), APPLIED);
    assert.equal(store().fabricById(fabId).color, oldColor);
    assert.deepEqual(S().pieces.map((p) => p.id), [firstPiece.id, secondPiece.id]);
    assert.equal(S().layout.centre.pieces, treeBefore, 'unchanged centre pieces array is structurally shared');

    // Redo back forward twice and verify layout lock cache across repeated locked undo/redo attempts
    assert.deepEqual([store().redo(), store().redo()], [APPLIED, APPLIED]);
    assert.equal(store().fabricById(fabId).color, '#123abc');
    store().setLocked(true);
    assert.deepEqual([store().undo(), store().undo()], [APPLIED, APPLIED], 'quilt and fabric edits undo while locked');
    assert.deepEqual([store().undo(), store().undo()], [LOCKED, LOCKED], 'cached locked layout refuses piece addition consistently');
    store().setLocked(false);
    await store().saveNow();
  });
})();
