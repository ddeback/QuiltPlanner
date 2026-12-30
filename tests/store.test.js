/* IndexedDB saves, pending writes, concurrent tabs, connection failures and upgrades. */
(function () {
  'use strict';

  const {
    store, S, storeTest, fresh, projectFile, addPiece, options, db, memoryIndexedDB, resetDatabase,
    withIndexedDB, stored, writesDuring, putRecord, saveQuilt, PNG, NO_REPAIRS, colourFabric,
    APPLIED, ids, pastedImage, recordEmits,
  } = window.QTestStore;

  // An indexedDB stand-in. Transactions whose store names match failOn abort with the given error,
  // the way a full disk reports QuotaExceededError; the rest complete.
  function fakeIndexedDB({ failOn = () => true, name = 'QuotaExceededError', message = 'The quota has been exceeded.' } = {}) {
    const objectStore = { put() {}, delete() {}, clear() {}, get: () => ({}), getAll: () => ({}) };
    const database = {
      transaction(names) {
        const t = { error: null, objectStore: () => objectStore, abort() {} };
        queueMicrotask(() => {
          if (failOn([].concat(names))) {
            t.error = new DOMException(message, name);
            t.onabort();
          } else {
            t.oncomplete();
          }
        });
        return t;
      },
      close() {},
    };
    return {
      open() {
        const req = {};
        queueMicrotask(() => {
          req.result = database;
          req.onsuccess();
        });
        return req;
      },
    };
  }

  // ---------------------------------------------------------------- test database

  storeTest('store opens the test database named in QUILT_STORE_OPTIONS, never the real one', async () => {
    await fresh();
    const opened = [];
    const recording = { open: (name, version) => (opened.push(name), db().open(name, version)) };
    await withIndexedDB(recording, () => store().saveNow());
    assert.deepEqual(opened, ['quilt-designer-tests']);
    assert.deepEqual(db().databaseNames(), ['quilt-designer-tests']);
  });

  // ---------------------------------------------------------------- save status

  storeTest('saveStatus is ok after a good save', async () => {
    await fresh();
    assert.deepEqual(store().saveStatus(), { ok: true });
  });

  storeTest('rename, undo and redo each start one project write without waiting for a flush', async () => {
    await fresh();
    const original = S().name;
    for (const [edit, name] of [
      [() => store().rename('  Blue sky  '), 'Blue sky'],
      [() => store().undo(), original],
      [() => store().redo(), 'Blue sky'],
    ]) {
      const { written, transactions } = await writesDuring(edit);
      assert.deepEqual(transactions, [['kv']]);
      assert.equal(written.project.name, name);
    }
  });

  storeTest('store: loading immediately after resizing Pinwheel from 40″ to 55″ saves the resize first', async () => {
    await fresh();
    store().importProjectFile(JSON.stringify(Q.sampleQuiltFiles.files.pinwheel));
    await store().saveNow();
    assert.equal(S().quilt.width, 40);
    assert.deepEqual(Q.quiltEdits.applyChange(Q.resizeDesign.resize(S(), 55)), { applied: true });
    assert.equal(store().saveStatus().pending, true);
    await store().load();
    assert.deepEqual([S().quilt.width, S().pieces.length, store().canUndo()], [55, 128, false]);
    assert.equal((await stored()).project.layout.centre.width, 55);
    assert.deepEqual(store().saveStatus(), { ok: true });
  });

  // Shrinking only the canvas leaves the old 12″ cells intact. A later resize can
  // scale those cells or the sashing beyond the file limit even on a small canvas.
  storeTest.each('store: resize keeps a pieced grid readable through autosave and file open', [
    { label: 'cell side', gap: 2, limit: 250, over: 251 },
    { label: 'sashing width', gap: 20, limit: 150, over: 200 },
  ], async ({ gap, limit, over }) => {
    await fresh();
    store().importProjectFile(JSON.stringify(Q.sampleQuiltFiles.files['nine-patch']));
    const sash = { cols: 3, rows: 4, width: gap, fabricId: S().fabrics[0].id };
    assert.deepEqual(Q.quiltEdits.applyChange(Q.borders.addSashing(S(), sash, store().uid)), APPLIED);
    assert.deepEqual(Q.quiltEdits.applyChange(Q.quiltEdits.canvasSize(S(), { width: 3, height: 3 })), APPLIED);
    await store().load();
    assert.equal(S().pieces.length, 71);
    const before = store().exportProjectFile();
    const refused = Q.resizeDesign.resize(S(), over);
    assert.equal(refused.ok, false);
    assert.deepEqual(Q.resizeDesign.preview(S(), over), refused);
    assert.deepEqual(Q.quiltEdits.applyChange(refused), { applied: false, reason: 'refused', message: refused.message });
    assert.equal(store().exportProjectFile(), before);
    assert.equal(store().canUndo(), false);
    assert.deepEqual(store().saveStatus(), { ok: true });

    assert.deepEqual(Q.quiltEdits.applyChange(Q.resizeDesign.resize(S(), limit)), APPLIED);
    const grid = S().layout.centre.grids[0];
    assert.equal(Math.max(grid.cellWidth, grid.cellHeight, grid.sashing.width), 1000);
    const file = store().exportProjectFile(), pieces = S().pieces;
    await store().load();
    assert.deepEqual(store().lastRepairs(), NO_REPAIRS);
    assert.deepEqual(S().pieces, pieces);
    store().importProjectFile(file);
    assert.deepEqual(store().lastRepairs(), NO_REPAIRS);
    assert.deepEqual(S().pieces, pieces);
  });

  storeTest('store: a quota failure before load keeps the unsaved quilt and its undo step for retry', async () => {
    await fresh();
    const piece = addPiece(null), local = store().exportProjectFile();
    db().setFailWriteOn(() => true);
    try { await store().load(); } finally { db().setFailWriteOn(null); }
    const status = store().saveStatus();
    assert.deepEqual([status.ok, status.pending, status.reason], [false, true, 'quota']);
    assert.equal(store().exportProjectFile(), local);
    assert.equal(store().canUndo(), true);
    assert.deepEqual((await stored()).project.order, [], 'the failed write left the previous save intact');
    await store().flushPending();
    assert.deepEqual((await stored()).project.order, [piece.id]);
    assert.deepEqual(store().saveStatus(), { ok: true });
  });

  storeTest('store: finishing an earlier save leaves a newer edit pending until it is flushed', async () => {
    await fresh();
    const first = addPiece(null), saving = store().saveNow();
    const second = addPiece(null);
    await saving;
    assert.deepEqual((await stored()).project.order, [first.id]);
    assert.equal(store().saveStatus().pending, true);
    await store().flushPending();
    assert.deepEqual((await stored()).project.order, [first.id, second.id]);
    assert.deepEqual(store().saveStatus(), { ok: true });
    const clean = await writesDuring(() => store().flushPending());
    assert.deepEqual(clean.transactions, [], 'flushing again without edits does not write');
  });

  // Do all edits in one turn. No transaction can complete until this turn
  // yields, independent of browser speed or the machine running the tests.
  storeTest('store: Undo during a palette save cannot guarantee a safe exit until both writes finish', async () => {
    await fresh();
    const original = S().fabrics;
    store().addFabric({ name: 'Provisional', kind: 'color', color: '#113355' });
    store().undo();
    assert.equal(S().fabrics, original, 'Undo restores the last committed palette');
    store().rename('After undo');
    const safe = store().flushOnExit();
    assert.deepEqual(await store().flushPending(), { ok: true });
    assert.equal(safe, false, 'the in-flight addition could commit before Undo reaches the database');
    assert.equal(store().flushOnExit(), true);
    const { project, fabrics } = await stored();
    assert.deepEqual([project.name, project.fabricOrder], ['After undo', ids(original)]);
    assert.equal(fabrics.length, original.length);
  });

  storeTest('store: a burst of 256 purchase edits saves the first and latest snapshots only', async () => {
    await fresh();
    const before = db().transactions.length;
    const activity = [];
    const stop = store().onPending(dirty => activity.push(dirty));
    try {
      for (let i = 1; i <= 256; i++) store().setCuttingSettings({ copies: 1 + i % 199 });
      assert.deepEqual(await store().flushPending(), { ok: true });
      assert.deepEqual(db().transactions.slice(before), [['kv'], ['kv']]);
      assert.equal((await stored()).project.quilt.copies, 58);
      assert.deepEqual(activity, [true, false], 'an old completion must not acknowledge newer edits');
    } finally {
      stop();
    }
  });

  storeTest('store: drain a replacement and all its palette edits before closing the database', async () => {
    await fresh();
    const before = db().transactions.length;
    store().rename('Outgoing');
    store().addFabric({ name: 'Outgoing blue', kind: 'color', color: '#1111ff' });
    store().importProjectFile(projectFile());
    const incoming = store().addFabric({ name: 'Incoming', kind: 'color', color: '#771122' });
    store().setCuttingSettings({ copies: 7 });
    await store().closeDatabase();
    const { project, fabrics } = await stored();
    assert.deepEqual(db().transactions.slice(before), [['kv'], ['kv', 'fabrics']]);
    assert.deepEqual([project.name, project.quilt.copies, fabrics], [S().name, 7, S().fabrics]);
    assert.deepEqual(project.fabricOrder, ids(S().fabrics));
    assert.ok(project.fabricOrder.includes(incoming.id));
    assert.deepEqual(store().saveStatus(), { ok: true });
  });

  storeTest('store: abort stops a burst, keeps its latest intent dirty and rewrites the palette on retry', async () => {
    await fresh();
    const previous = await stored(), before = db().transactions.length;
    db().setFailWriteOn(() => true);
    try {
      const fabric = store().addFabric({ name: 'Pending', kind: 'color', color: '#123456' });
      store().updateFabric(fabric.id, { color: '#ffeebb' });
      store().setCuttingSettings({ copies: 13 });
      const result = await store().flushPending();
      assert.deepEqual([result.ok, result.pending, result.reason], [false, true, 'quota']);
      assert.equal(db().transactions.length - before, 1, 'no implicit retry');
      assert.deepEqual(await stored(), previous);
    } finally {
      db().setFailWriteOn(null);
    }
    assert.deepEqual(await store().flushPending(), { ok: true });
    const { project, fabrics } = await stored();
    assert.equal(project.quilt.copies, 13);
    assert.equal(fabrics.at(-1).color, '#ffeebb');
    assert.deepEqual(fabrics, S().fabrics);
  });

  storeTest('a quota abort fails saving with reason quota and emits save-status once', async () => {
    await fresh();
    const emits = recordEmits();
    let first, second;
    await withIndexedDB(fakeIndexedDB(), async () => {
      first = await store().saveNow();
      second = await store().saveNow();
    });
    emits.stop();
    assert.deepEqual(first, { ok: false, reason: 'quota', message: 'The quota has been exceeded.' });
    assert.deepEqual(second, first, 'repeated failure keeps the status');
    assert.equal(emits.count('save-status'), 1, 'identical failures emit once');
  });

  storeTest('a later good save sets saving back to ok and emits save-status', async () => {
    await fresh();
    await withIndexedDB(fakeIndexedDB(), () => store().saveNow());
    const emits = recordEmits();
    const status = await store().saveNow();
    emits.stop();
    assert.deepEqual(status, { ok: true });
    assert.deepEqual(store().saveStatus(), { ok: true });
    assert.equal(emits.count('save-status'), 1);
  });

  storeTest('a different failure reason emits save-status again', async () => {
    await fresh();
    const emits = recordEmits();
    await withIndexedDB(fakeIndexedDB(), () => store().saveNow());
    let status;
    await withIndexedDB(fakeIndexedDB({ name: 'UnknownError', message: 'Disk broke.' }), async () => {
      status = await store().saveNow();
    });
    emits.stop();
    assert.deepEqual(status, { ok: false, reason: 'error', message: 'Disk broke.' });
    assert.equal(emits.count('save-status'), 2);
    await store().saveNow();
  });

  storeTest('a failed fabric write keeps saving failed until the library is written again', async () => {
    await fresh();
    let f, afterProjectSave;
    await withIndexedDB(fakeIndexedDB({ failOn: (names) => names.includes('fabrics') }), async () => {
      f = store().addFabric({ name: 'Lost', kind: 'color', color: '#010203' });
      // The fabric failure aborts the project save too.
      afterProjectSave = await store().saveNow();
    });
    assert.equal(afterProjectSave.ok, false);
    assert.equal(afterProjectSave.reason, 'quota');
    assert.deepEqual(await store().saveNow(), { ok: true }, 'the next save rewrites the library');
    await store().load();
    assert.ok(store().fabricById(f.id), 'the fabric reached the database');
  });

  storeTest('store: newProject and importProjectFile write kv and fabrics in one atomic transaction and roll back on quota error', async () => {
    await fresh();
    const baseline = await stored();

    db().setFailWriteOn((names) => names.includes('fabrics'));
    const imported = await writesDuring(() => store().importProjectFile(JSON.stringify({
      app: 'quilt-designer', version: 3, name: 'Imported Quilt', quilt: {}, shapes: [],
      fabrics: [{ id: 'imp1', name: 'Teal', kind: 'color', color: '#008080' }],
      blocks: [], layout: { centre: { width: 20, height: 20, pieces: [], grids: [] }, borders: [] }, order: [],
    })));
    assert.deepEqual(imported.transactions, [['kv', 'fabrics']], 'importProjectFile uses one atomic transaction');
    assert.deepEqual(imported.written, baseline, 'aborted transaction leaves both stores untouched');
    assert.equal(store().saveStatus().ok, false);
    assert.equal(store().saveStatus().reason, 'quota');

    db().setFailWriteOn(null);
    const recovered = await writesDuring(() => store().saveNow());
    assert.deepEqual(recovered.result, { ok: true });
    assert.deepEqual(recovered.transactions, [['kv', 'fabrics']], 'recovery rewrites both stores together');
    assert.equal(recovered.written.project.name, 'Imported Quilt');

    const created = await writesDuring(() => store().newProject(false));
    assert.deepEqual(created.transactions, [['kv', 'fabrics']], 'newProject uses one atomic transaction');
    assert.equal(store().saveStatus().ok, true);
  });

  // The browser closes a connection itself when site data is cleared: it refuses transactions, then fires close.
  function browserCloses(connection) {
    connection.closed = true;
    if (connection.onclose) connection.onclose(new Event('close'));
  }

  storeTest('store: a connection the browser closes is reopened by the next save', async () => {
    await fresh();
    const [first] = db().connections;
    const before = db().transactions.length;
    browserCloses(first);
    const status = await store().saveNow();
    assert.deepEqual(status, { ok: true });
    assert.equal(db().connections.length, 2, 'the save opened a second connection');
    assert.deepEqual(db().transactions.slice(before), [['kv', 'fabrics']], 'the save rewrote the fabric library');
  });

  // An origin clear may also interrupt the first open after the close event.
  // No transaction has started yet. A second tab can still win the revision.
  function interruptedOpen(name, next) {
    let attempts = 0;
    return {
      get attempts() { return attempts; },
      open(...args) {
        if (++attempts > 1 && next) return next.open(...args);
        const req = {};
        queueMicrotask(() => {
          req.error = new DOMException('The connection was closed.', name);
          req.onerror();
        });
        return req;
      },
    };
  }

  storeTest('store: concurrent saves share one retry after a forced close interrupts reopening', async () => {
    await fresh();
    browserCloses(db().connections[0]);
    const empty = memoryIndexedDB(), interrupted = interruptedOpen('AbortError', empty);
    await withIndexedDB(interrupted, async () => {
      S().name = 'First save';
      const first = store().saveNow();
      S().name = 'Latest save';
      const last = store().saveNow();
      assert.ok((await first).ok && (await last).ok);
      assert.equal(interrupted.attempts, 2);
      const { project, fabrics } = await stored(empty);
      assert.equal(project.name, 'Latest save');
      assert.deepEqual(fabrics, S().fabrics);
    });
  });

  storeTest('store: a repeated disconnect stops after one retry and a refused open never retries', async () => {
    for (const [name, attempts] of [['UnknownError', 2], ['SecurityError', 1], ['VersionError', 1]]) {
      await fresh();
      browserCloses(db().connections[0]);
      const interrupted = interruptedOpen(name);
      await withIndexedDB(interrupted, async () => {
        assert.equal((await store().saveNow()).reason, 'unavailable');
        assert.equal(interrupted.attempts, attempts, name);
      });
    }
  });

  storeTest('store: a version change closes the connection', async () => {
    await fresh();
    const [first] = db().connections;
    if (first.onversionchange) first.onversionchange(new Event('versionchange'));
    assert.ok(first.closed, 'close() was called');
    assert.deepEqual(await store().saveNow(), { ok: true });
    assert.equal(db().connections.length, 2, 'the save opened a second connection');
  });

  storeTest('store: clearing site data lets the next save rebuild both stores from memory', async () => {
    await fresh();
    browserCloses(db().connections[0]);
    const empty = memoryIndexedDB();
    await withIndexedDB(empty, async () => {
      S().name = 'After clearing';
      assert.ok((await store().saveNow()).ok);
      const { project, fabrics } = await stored(empty);
      assert.equal(project.name, 'After clearing');
      assert.deepEqual(fabrics, S().fabrics);
    });
  });

  // Load the real store in a separate window with an independent connection,
  // history and autosave state, sharing only this test's in-memory database.
  async function withOtherTab(run) {
    const frame = document.createElement('iframe');
    frame.hidden = true;
    document.body.append(frame);
    const tab = frame.contentWindow;
    tab.QUILT_STORE_OPTIONS = options;
    try {
      // The iframe must import the module itself. Importing it here would
      // reuse the test page's store and connection.
      const script = tab.document.createElement('script');
      const url = new URL('../js/store.js', document.baseURI);
      script.textContent = `window.storeModule = import(${JSON.stringify(url.href)});`;
      tab.document.head.append(script);
      const { store } = await tab.storeModule;
      tab.Q = { store };
      await tab.Q.store.load();
      await run(tab.Q.store);
    } finally {
      frame.remove();
    }
  }

  // Damage one half of a committed save, then open it in a tab with no cached library.
  async function photoProject() {
    await fresh();
    const file = JSON.parse(projectFile({}, [{ id: 'piece', shapeId: 'square', fabricId: pastedImage.id,
      x: 2, y: 2, rotation: 0, flipX: 1, flipY: 1, scale: 1 }]));
    file.shapes.push({ id: 'square', name: 'Square', type: 'square', params: { size: 4 } });
    file.fabrics.push(pastedImage, colourFabric());
    store().importProjectFile(JSON.stringify(file));
    assert.deepEqual(await store().flushPending(), { ok: true });
    return file;
  }

  function removeRows(keys, fabricIds = []) {
    return new Promise((resolve) => {
      const opening = db().open(options.dbName);
      opening.onsuccess = () => {
        const t = opening.result.transaction(['kv', 'fabrics'], 'readwrite');
        for (const key of keys) t.objectStore('kv').delete(key);
        for (const id of fabricIds) t.objectStore('fabrics').delete(id);
        t.oncomplete = resolve;
      };
    });
  }

  async function checkHeld(tab, before, message) {
    const status = tab.saveStatus();
    assert.equal(status.ok, false);
    assert.equal(status.reason, 'incomplete');
    assert.ok(message.test(status.message), status.message);
    assert.deepEqual(JSON.parse(tab.exportProjectFile()).fabrics, before.fabrics, 'surviving fabrics can be downloaded');
    tab.rename('An ordinary edit');
    assert.equal(tab.flushOnExit(), false, 'edits on a held project need an exit warning');
    assert.deepEqual(await tab.flushPending(), status);
    tab.addFabric({ name: 'New', kind: 'color', color: '#ff00ff' });
    tab.setLocked(true);
    assert.deepEqual(await tab.saveNow(), status);
    assert.deepEqual(await stored(), before, 'the original rows remain intact');
  }

  storeTest('store: a healthy reload preserves the photograph, assignment and fabric order', async () => {
    const file = await photoProject();
    const { transactions } = await writesDuring(() => withOtherTab(async (tab) => {
      assert.deepEqual(tab.saveStatus(), { ok: true });
      assert.deepEqual(tab.state.fabrics, file.fabrics);
      assert.equal(tab.state.pieces[0].fabricId, pastedImage.id);
    }));
    assert.deepEqual(transactions, []);
  });

  storeTest.each('store: a missing project protects the remnants until starting a new quilt', [
    { label: 'revision and fabrics' }, { label: 'fabrics alone', noRevision: true }, { label: 'revision alone', noFabrics: true },
  ], async ({ noRevision, noFabrics }) => {
    const file = await photoProject();
    await removeRows(noRevision ? ['project', 'revision'] : ['project'], noFabrics ? ids(file.fabrics) : []);
    const before = await stored(), count = db().transactions.length;
    await withOtherTab(async (tab) => {
      assert.equal(tab.state.pieces.length, 0);
      await checkHeld(tab, before, /missing.*quilt|quilt.*missing/i);
      assert.equal(db().transactions.length, count, 'no startup or edit writes');
      await tab.load();
      tab.newProject(true);
      assert.deepEqual(await tab.flushPending(), { ok: true });
      const { project, fabrics } = await stored();
      assert.equal(project.name, 'Untitled quilt');
      if (!noFabrics) assert.deepEqual(fabrics, file.fabrics, 'New retains the recovered photos');
    });
  });

  storeTest('store: a missing photo protects the manifest and quilt until a file replaces them', async () => {
    const file = await photoProject();
    await removeRows([], [pastedImage.id]);
    const before = await stored(), count = db().transactions.length;
    await withOtherTab(async (tab) => {
      assert.equal(tab.state.pieces[0].fabricId, pastedImage.id);
      await checkHeld(tab, before, /missing.*fabric|fabric.*missing/i);
      const input = { text: async () => JSON.stringify(file) };
      assert.equal(await tab.openBrowserFile(input, () => true, () => false), false);
      assert.equal(db().transactions.length, count, 'cancel keeps writes on hold');
      assert.equal(await tab.openBrowserFile(input, () => true, () => true), true);
      assert.deepEqual(await tab.flushPending(), { ok: true });
      const { project, fabrics } = await stored();
      assert.deepEqual([project.fabricOrder, fabrics], [ids(file.fabrics), file.fabrics]);
    });
  });

  storeTest('store: a confirmed replacement cannot overwrite another tab’s later recovery', async () => {
    await photoProject();
    await removeRows(['project']);
    await withOtherTab(async (tab) => {
      assert.equal(tab.saveStatus().reason, 'incomplete');
      store().newProject(true);
      assert.deepEqual(await store().flushPending(), { ok: true });
      const recovered = await stored();
      tab.importProjectFile(projectFile());
      assert.equal((await tab.flushPending()).reason, 'conflict');
      assert.deepEqual(await stored(), recovered);
    });
  });

  storeTest('store: reconnecting after a failed open still honours the other tab’s revision', async () => {
    await fresh();
    browserCloses(db().connections[0]);
    await withOtherTab(async (other) => {
      other.state.name = 'Newer quilt';
      assert.ok((await other.saveNow()).ok);
    });
    const saved = await stored();
    assert.equal(saved.project.name, 'Newer quilt');
    const interrupted = interruptedOpen('AbortError', db());
    await withIndexedDB(interrupted, async () => {
      assert.equal((await store().saveNow()).reason, 'conflict');
      assert.equal(interrupted.attempts, 2);
      assert.deepEqual(await stored(), saved);
    });
  });

  storeTest('store: a stale project-only save cannot pair the old quilt with a new palette', async () => {
    await fresh();
    addPiece(S().fabrics[0].id);
    await store().saveNow();
    await withOtherTab(async (other) => {
      const file = { ...JSON.parse(projectFile()), fabrics: [colourFabric()] };
      other.importProjectFile(JSON.stringify(file));
      assert.ok((await other.saveNow()).ok);
      const saved = await stored();
      store().setLocked(true);
      assert.equal((await store().saveNow()).reason, 'conflict');
      const local = JSON.parse(store().exportProjectFile());
      assert.equal(local.locked, true, 'local edits remain available for download');
      assert.deepEqual(local.order, S().order);
      assert.ok(local.fabrics.some((f) => f.id === S().pieces[0].fabricId));
      assert.deepEqual(await stored(), saved, 'the other quilt and palette are intact');
      store().newProject(false);
      store().importProjectFile(JSON.stringify(local));
      assert.equal((await store().saveNow()).reason, 'conflict', 'a replacement does not silently resume saving');
      assert.deepEqual(await stored(), saved);
      await store().load();
      assert.deepEqual([S().name, S().fabrics, store().saveStatus()], ['File', file.fabrics, { ok: true }]);
      store().setLocked(true);
      assert.ok((await store().saveNow()).ok);
      assert.equal((await stored()).project.locked, true, 'edits after reloading save normally');
    });
  });

  storeTest('store: overlapping writes to the same fabric id check the revision inside the write transaction', async () => {
    await fresh();
    const { id } = S().fabrics.find((f) => f.kind === 'color');
    await withOtherTab(async (other) => {
      // Both tabs start on the same revision. Queue both saves before either commits.
      store().updateFabric(id, { name: 'First' });
      other.updateFabric(id, { name: 'Second' });
      const [first, second] = await Promise.all([store().saveNow(), other.saveNow()]);
      assert.equal(first.ok, true, 'our next queued save sees our own commit');
      assert.equal(second.reason, 'conflict');
      assert.equal(other.fabricById(id).name, 'Second');
      assert.equal((await stored()).fabrics.find((f) => f.id === id).name, 'First');
    });
  });

  storeTest('store: opening a file while load is pending keeps the displayed and saved palettes together', async () => {
    await fresh();
    const opening = store().load();
    store().importProjectFile(projectFile());
    await opening;
    store().setLocked(true);
    assert.ok((await store().saveNow()).ok);
    const { project, fabrics } = await stored();
    assert.deepEqual([S().name, S().fabrics, project.name, project.fabricOrder, fabrics], ['File', [], 'File', [], []]);
  });

  storeTest('store: a late photo decode during reload cannot displace a newly opened quilt', async () => {
    await fresh();
    store().addFabric({ name: 'Photo', kind: 'image', widthIn: 8, dataUrl: PNG, imgW: 1, imgH: 1 });
    await store().saveNow();
    const proto = HTMLImageElement.prototype, decode = proto.decode;
    let release;
    const started = new Promise((resolve) => {
      proto.decode = function () {
        proto.decode = decode;
        return new Promise((done) => { release = done; resolve(); });
      };
    });
    try {
      const load = store().load();
      await started;
      store().importProjectFile(projectFile());
      release();
      await load;
      assert.ok((await store().saveNow()).ok);
      const { project, fabrics } = await stored();
      assert.deepEqual([S().name, S().fabrics, project.name, fabrics], ['File', [], 'File', []]);
    } finally {
      proto.decode = decode;
    }
  });

  storeTest('missing IndexedDB means saving is unavailable, and the store keeps working in memory', async () => {
    await fresh();
    let status, added;
    await withIndexedDB(null, async () => {
      status = await store().saveNow();
      added = store().addFabric({ name: 'In memory', kind: 'color', color: '#445566' });
    });
    assert.equal(status.ok, false);
    assert.equal(status.reason, 'unavailable');
    assert.ok(status.message, 'has a message');
    assert.equal(Q.storageStatus.replacementWarning(status, 'Opening a file'), '', 'a write failure after a read has no replacement hold');
    assert.ok(store().fabricById(added.id), 'fabric still added');
    await store().saveNow();
  });

  storeTest('an IndexedDB that refuses to open (private mode) means unavailable, including at load', async () => {
    await fresh();
    const refusing = {
      open() {
        throw new DOMException('The user denied permission to access the database.', 'SecurityError');
      },
    };
    await withIndexedDB(refusing, async () => {
      await store().load();
      await store().saveNow();
    });
    assert.deepEqual(store().saveStatus(), {
      ok: false,
      reason: 'unavailable',
      hold: 'replace',
      message: 'The user denied permission to access the database.',
    });
    assert.ok(S().fabrics.length > 0 && S().shapes.length > 0, 'a working project in memory');
    await store().saveNow();
  });

  storeTest('an open request that errors means unavailable', async () => {
    await fresh();
    const failing = {
      open() {
        const req = {};
        queueMicrotask(() => {
          req.error = new DOMException('A mutation operation was attempted on a database that did not allow mutations.', 'InvalidStateError');
          req.onerror();
        });
        return req;
      },
    };
    let status;
    await withIndexedDB(failing, async () => {
      status = await store().saveNow();
    });
    assert.equal(status.reason, 'unavailable');
    assert.ok(/mutation/.test(status.message));
    await store().saveNow();
  });

  // Both older database versions have the same two stores and no saved revision.
  function legacyDatabase(version, { project, fabrics }) {
    return new Promise((resolve, reject) => {
      const opening = db().open(options.dbName, version);
      opening.onupgradeneeded = () => {
        opening.result.createObjectStore('kv');
        opening.result.createObjectStore('fabrics', { keyPath: 'id' });
      };
      opening.onsuccess = () => {
        const t = opening.result.transaction(['kv', 'fabrics'], 'readwrite');
        t.objectStore('kv').put(project, 'project');
        for (const fabric of fabrics) t.objectStore('fabrics').put(fabric);
        t.oncomplete = () => {
          opening.result.close();
          resolve();
        };
      };
      opening.onerror = () => reject(opening.error);
    });
  }

  storeTest.each('format 3: a direct upgrade to database version 3 preserves project and fabrics', [
    { label: 'from version 1', version: 1 },
    { label: 'from version 2', version: 2 },
  ], async ({ version }) => {
    const saved = await saveQuilt();
    await resetDatabase();
    await legacyDatabase(version, saved);
    try {
      await store().load();
      assert.equal(db().versionOf(options.dbName), 3);
      assert.deepEqual([S().name, S().fabrics, store().saveStatus()], [saved.project.name, saved.fabrics, { ok: true }]);
      assert.deepEqual(await stored(), saved, 'the database upgrade keeps both stores intact');
    } finally {
      await fresh();
    }
  });

  storeTest('store: two tabs opening an upgraded quilt without a revision cannot both make the first save', async () => {
    const saved = await saveQuilt();
    await resetDatabase();
    await legacyDatabase(2, saved);
    await store().load();
    await withOtherTab(async (other) => {
      assert.equal(other.state.name, saved.project.name);
      store().setLocked(true);
      const first = store().saveNow();
      other.importProjectFile(projectFile());
      const [winner, stale] = await Promise.all([first, other.saveNow()]);
      assert.deepEqual(winner, { ok: true });
      assert.equal(stale.reason, 'conflict');
      assert.deepEqual(await stored(), { project: { ...saved.project, locked: true }, fabrics: saved.fabrics });
    });
  });

  storeTest('store: each known fabric is restored once, with unlisted fabrics last', async () => {
    const { project, fabrics } = await saveQuilt();
    const [first, second, ...rest] = ids(fabrics);
    const ordered = [second, first, ...rest];
    await putRecord({ ...project, fabricOrder: [second, second, first, first] });
    await store().load();
    assert.deepEqual(ids(S().fabrics), ordered);
    assert.deepEqual(ids(JSON.parse(store().exportProjectFile()).fabrics), ordered);
    await store().saveNow();
    assert.deepEqual((await stored()).project.fabricOrder, ordered);
    await store().load();
    assert.deepEqual(ids(S().fabrics), ordered, 'the corrected order survives a second restore');
  });

  storeTest('store: an unassigned missing fabric also blocks automatic repairs and library upgrades', async () => {
    const { project, fabrics } = await saveQuilt();
    const [first, second, ...rest] = ids(fabrics);
    await putRecord({ ...project, starterLevel: 0, shapes: [...project.shapes, project.shapes[0]],
      fabricOrder: [second, 'missing', second, first, first] });
    const before = await stored();
    try {
      const { written, transactions } = await writesDuring(() => store().load());
      assert.equal(store().saveStatus().reason, 'incomplete');
      assert.equal(store().lastRepairs().shapesRemoved, 1);
      assert.deepEqual(ids(S().fabrics), [second, first, ...rest]);
      assert.deepEqual(transactions, []);
      assert.deepEqual(written, before);
    } finally {
      await fresh();
    }
  });

  storeTest('store: non-array project.fabricOrder in IndexedDB recovers cleanly on load', async () => {
    const { project, fabrics } = await saveQuilt();
    try {
      for (const badOrder of ['corrupted', 42, { a: 1 }]) {
        await putRecord({ ...project, fabricOrder: badOrder });
        await store().load();
        assert.deepEqual(store().saveStatus(), { ok: true }, `recovered from fabricOrder=${JSON.stringify(badOrder)}`);
        assert.equal(S().name, 'Saved quilt');
        assert.equal(S().fabrics.length, fabrics.length, `all fabrics kept for fabricOrder=${JSON.stringify(badOrder)}`);
      }
    } finally {
      await fresh();
    }
  });
})();
