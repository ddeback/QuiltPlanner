/* Store tests (lane D): save status and undoable fabric changes.
 *
 * tests/run.sh dumps the page from headless Chrome on virtual time, which does not wait for real
 * IndexedDB I/O, so these tests run the store on an in-memory IndexedDB (memoryIndexedDB) through
 * window.QUILT_STORE_OPTIONS.indexedDB. Q.store.closeDatabase() makes the next write reopen with
 * whatever that option holds; fresh() and withIndexedDB() swap it. */
(function () {
  'use strict';

  const store = () => Q.store;
  const S = () => Q.store.state;
  const pieceById = (id) => S().pieces.find((p) => p.id === id);
  // Remove fabric as the fabric dialog's Delete applies it: one edit on the tree (design §9.2).
  const removeFabric = (id) => Q.quiltEdits.applyChange(Q.quiltEdits.removeFabric(S(), id));
  const options = window.QUILT_STORE_OPTIONS;
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

  // Enough of IndexedDB for the store: named databases at a version, with object stores, put/get/getAll/delete/clear,
  // and transactions that commit on a timer, or apply nothing when a request throws. Each connection
  // is kept in `connections`, records the stores it wrote in `wrote`, and refuses transactions once closed.
  // A transaction copies the rows when it is created, so a read made before an earlier write's commit sees the old rows.
  // An open at a higher version than the database's (a new database is at 0) runs onupgradeneeded first, where
  // objectStoreNames lists the stores and createObjectStore refuses one that exists with a ConstraintError, which fails
  // the open and leaves the version; an open at a lower version fails with a VersionError; one with no version opens
  // the database as it is.
  function memoryIndexedDB() {
    const databases = new Map(); // name -> { version, stores: Map(storeName -> { keyPath, rows: Map }) }
    const connections = [];
    let failWriteOn = null;
    function connect(stores) {
      const connection = {
        closed: false,
        wrote: [],
        transactions: [],
        objectStoreNames: { contains: (name) => stores.has(name) },
        createObjectStore(name, { keyPath } = {}) {
          if (stores.has(name)) throw new DOMException(`An object store named ${name} already exists.`, 'ConstraintError');
          stores.set(name, { keyPath, rows: new Map() });
        },
        transaction(names, mode) {
          if (connection.closed) throw new DOMException('The database connection is closing.', 'InvalidStateError');
          const list = [].concat(names);
          if (mode === 'readwrite') {
            connection.wrote.push(...list);
            connection.transactions.push(list);
          }
          const staged = new Map(list.map((n) => [n, new Map(stores.get(n).rows)]));
          const t = { error: null, abort() {} };
          t.objectStore = (name) => {
            const { keyPath } = stores.get(name);
            const rows = staged.get(name);
            const request = (result) => ({ result });
            const writable = () => {
              if (mode !== 'readwrite') throw new DOMException('The transaction is read-only.', 'ReadOnlyError');
            };
            return {
              put(value, key) {
                writable();
                rows.set(keyPath ? value[keyPath] : key, structuredClone(value));
                return request(undefined);
              },
              delete(key) {
                writable();
                rows.delete(key);
                return request(undefined);
              },
              clear() {
                writable();
                rows.clear();
                return request(undefined);
              },
              get: (key) => request(rows.has(key) ? structuredClone(rows.get(key)) : undefined),
              getAll: () => request([...rows.values()].map((v) => structuredClone(v))),
            };
          };
          setTimeout(() => {
            if (mode === 'readwrite' && failWriteOn && failWriteOn(list)) {
              t.error = new DOMException('The quota has been exceeded.', 'QuotaExceededError');
              t.onabort();
              return;
            }
            for (const [name, rows] of staged) stores.get(name).rows = rows;
            t.oncomplete();
          });
          return t;
        },
        close() {
          connection.closed = true;
        },
      };
      connections.push(connection);
      return connection;
    }
    function upgraded(database, version, req) {
      const was = database.version;
      database.version = version;
      try {
        if (req.onupgradeneeded) req.onupgradeneeded();
        return true;
      } catch (error) {
        database.version = was;
        req.error = error;
        if (req.onerror) req.onerror();
        return false;
      }
    }
    return {
      connections,
      open(name, version) {
        const req = {};
        setTimeout(() => {
          if (!databases.has(name)) databases.set(name, { version: 0, stores: new Map() });
          const database = databases.get(name);
          const wanted = version === undefined ? Math.max(database.version, 1) : version;
          if (wanted < database.version) {
            req.error = new DOMException('The requested version is less than the existing version.', 'VersionError');
            if (req.onerror) req.onerror();
            return;
          }
          req.result = connect(database.stores);
          if (wanted > database.version && !upgraded(database, wanted, req)) return;
          req.onsuccess();
        });
        return req;
      },
      databaseNames: () => [...databases.keys()],
      versionOf: (name) => databases.get(name).version,
      setFailWriteOn(fn) {
        failWriteOn = fn;
      },
    };
  }

  // The harness has no time limit; a save that never settles should fail its test, not stall the page.
  // Timers run on virtual time under tests/run.sh, so this costs nothing when tests pass.
  function storeTest(name, fn) {
    test(name, () => {
      let timer;
      const limit = new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(new Error('timed out after 1 s')), 1000);
      });
      return Promise.race([fn(), limit]).finally(() => clearTimeout(timer));
    });
  }

  // A new empty in-memory database, a new quilt with the default library, no history, saving ok.
  let memory = null;
  async function fresh() {
    await store().closeDatabase();
    memory = memoryIndexedDB();
    options.indexedDB = memory;
    store().newProject(false);
    await store().saveNow();
  }

  async function withIndexedDB(factory, fn) {
    await store().closeDatabase();
    options.indexedDB = factory;
    try {
      await fn();
    } finally {
      options.indexedDB = memory;
      await store().closeDatabase();
    }
  }

  // An indexedDB stand-in. Transactions whose store names match failOn abort with the given error,
  // the way a full disk reports QuotaExceededError; the rest complete.
  function fakeIndexedDB({ failOn = () => true, name = 'QuotaExceededError', message = 'The quota has been exceeded.' } = {}) {
    const objectStore = { put() {}, delete() {}, clear() {}, get: () => ({}), getAll: () => ({}) };
    const database = {
      transaction(names) {
        const t = { error: null, objectStore: () => objectStore, abort() {} };
        setTimeout(() => {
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
        setTimeout(() => {
          req.result = database;
          req.onsuccess();
        });
        return req;
      },
    };
  }

  function recordEmits() {
    const reasons = [];
    const stop = store().subscribe((r) => reasons.push(r));
    return { reasons, stop, count: (r) => reasons.filter((x) => x === r).length };
  }

  const ids = (list) => list.map((f) => f.id);
  const imageFabric = () => S().fabrics.find((f) => f.kind === 'image');
  // The quilt's tree with `edit(tree)` run on a deep copy of it: the tree a change carries.
  function treeEdited(edit) {
    const tree = JSON.parse(JSON.stringify({ blocks: S().blocks, layout: S().layout, order: S().order }));
    edit(tree);
    return tree;
  }
  // Applies the tree treeEdited(edit) gives, with the change's other fields in `more`, as one undo step.
  const applyTree = (edit, more = {}) => Q.quiltEdits.applyChange(Q.quiltEdits.changeWith(S(), { tree: treeEdited(edit), ...more }));

  // A piece of the first shape at (0, 0), added to the centre and the drawing order as one undo step.
  function addPiece(fabricId) {
    const piece = { id: store().uid('pc'), shapeId: S().shapes[0].id, x: 0, y: 0, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId, fill: {} };
    applyTree((tree) => {
      tree.layout.centre.pieces.push(piece);
      tree.order.push(piece.id);
    });
    return piece;
  }

  // ---------------------------------------------------------------- test database

  storeTest('store opens the test database named in QUILT_STORE_OPTIONS, never the real one', async () => {
    await fresh();
    const opened = [];
    const recording = { open: (name, version) => (opened.push(name), memory.open(name, version)) };
    await withIndexedDB(recording, () => store().saveNow());
    assert.deepEqual(opened, ['quilt-designer-tests']);
    assert.deepEqual(memory.databaseNames(), ['quilt-designer-tests']);
  });

  // ---------------------------------------------------------------- save status

  storeTest('saveStatus is ok after a good save', async () => {
    await fresh();
    assert.deepEqual(store().saveStatus(), { ok: true });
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
      // The project record still saves, but the fabric did not, so saving is not ok.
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
    const txCountBefore = () => memory.connections.reduce((n, c) => n + c.transactions.length, 0);
    const txsSince = (before) => memory.connections.flatMap((c) => c.transactions).slice(before);
    const baseline = await stored();

    memory.setFailWriteOn((names) => names.includes('fabrics'));
    const beforeImport = txCountBefore();
    store().importProjectFile(JSON.stringify({
      app: 'quilt-designer', version: 2, name: 'Imported Quilt', quilt: {}, shapes: [],
      fabrics: [{ id: 'imp1', name: 'Teal', kind: 'color', color: '#008080' }],
      blocks: [], layout: { centre: { width: 20, height: 20, pieces: [], grids: [] }, borders: [] }, order: [],
    }));
    await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(txsSince(beforeImport), [['kv', 'fabrics']], 'importProjectFile uses one atomic transaction');
    assert.deepEqual(await stored(), baseline, 'aborted transaction leaves both stores untouched');
    assert.equal(store().saveStatus().ok, false);
    assert.equal(store().saveStatus().reason, 'quota');

    memory.setFailWriteOn(null);
    const beforeRecover = txCountBefore();
    assert.deepEqual(await store().saveNow(), { ok: true });
    assert.deepEqual(txsSince(beforeRecover), [['kv', 'fabrics']], 'recovery rewrites both stores together');
    assert.equal((await stored()).project.name, 'Imported Quilt');

    const beforeNew = txCountBefore();
    store().newProject(false);
    await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(txsSince(beforeNew), [['kv', 'fabrics']], 'newProject uses one atomic transaction');
    assert.equal(store().saveStatus().ok, true);
  });

  // The browser closes a connection itself when site data is cleared: it refuses transactions, then fires close.
  function browserCloses(connection) {
    connection.closed = true;
    if (connection.onclose) connection.onclose(new Event('close'));
  }

  storeTest('store: a connection the browser closes is reopened by the next save', async () => {
    await fresh();
    const [first] = memory.connections;
    browserCloses(first);
    const status = await store().saveNow();
    assert.deepEqual(status, { ok: true });
    assert.equal(memory.connections.length, 2, 'the save opened a second connection');
    assert.ok(memory.connections[1].wrote.includes('fabrics'), 'the save rewrote the fabric library');
  });

  storeTest('store: a version change closes the connection', async () => {
    await fresh();
    const [first] = memory.connections;
    if (first.onversionchange) first.onversionchange(new Event('versionchange'));
    assert.ok(first.closed, 'close() was called');
    assert.deepEqual(await store().saveNow(), { ok: true });
    assert.equal(memory.connections.length, 2, 'the save opened a second connection');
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
        setTimeout(() => {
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

  // ---------------------------------------------------------------- undoable fabrics

  storeTest('addFabric is one undo step, and redo brings the same fabric back', async () => {
    await fresh();
    const before = ids(S().fabrics);
    const f = store().addFabric({ name: 'Rust', kind: 'color', color: '#a0522d' });
    assert.ok(store().canUndo());
    store().undo();
    assert.deepEqual(ids(S().fabrics), before);
    assert.equal(store().canUndo(), false, 'exactly one step');
    store().redo();
    assert.deepEqual(store().fabricById(f.id), f);
    await store().saveNow();
  });

  storeTest('updateFabric of name and colour is one undo step', async () => {
    await fresh();
    const solid = S().fabrics.find((f) => f.kind === 'color');
    const old = { name: solid.name, color: solid.color };
    store().updateFabric(solid.id, { name: 'Renamed', color: '#000000' });
    store().undo();
    const back = store().fabricById(solid.id);
    assert.deepEqual({ name: back.name, color: back.color }, old);
    assert.equal(store().canUndo(), false, 'exactly one step');
    store().redo();
    assert.equal(store().fabricById(solid.id).name, 'Renamed');
    assert.equal(store().fabricById(solid.id).color, '#000000');
    await store().saveNow();
  });

  storeTest('updateFabric of an image width undoes and keeps the photo and its asset', async () => {
    await fresh();
    const img = imageFabric();
    const { dataUrl, widthIn } = img;
    const url = store().fabricAsset(img).url;
    store().updateFabric(img.id, { widthIn: widthIn + 2 });
    store().undo();
    const back = store().fabricById(img.id);
    assert.equal(back.widthIn, widthIn);
    assert.equal(back.dataUrl, dataUrl);
    assert.equal(store().fabricAsset(back).url, url, 'same image, same object URL');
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

  storeTest('grouped adds (commit: false, then one commit) make one undo step, as a pattern import does', async () => {
    await fresh();
    const before = ids(S().fabrics);
    const a = store().addFabric({ name: 'A', kind: 'color', color: '#111111' }, { commit: false });
    const b = store().addFabric({ name: 'B', kind: 'color', color: '#222222' }, { commit: false });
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

  // ---------------------------------------------------------------- undo on a locked layout

  const APPLIED = { applied: true };
  const LOCKED = { applied: false, reason: 'locked' };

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
  storeTest('state.shapes is the same array after a move', async () => {
    await fresh();
    store().importProjectFile(JSON.stringify(fx.v2File(fx.nine())));
    const repeat = Q.blocks.repeat(S(), S().pieces.map((p) => p.id), { name: '', across: 3, down: 3, layout: 'alternate', plainFabricId: null }, store().uid);
    assert.deepEqual(Q.quiltEdits.applyChange(repeat), APPLIED);
    const shapes = S().shapes, library = Q.layout.libraryOf(shapes);
    assert.ok(shapes.some((s) => s.layout), 'the plain blocks lay a layout shape');
    assert.deepEqual(Q.quiltEdits.applyChange(Q.quiltEdits.moveBy(S(), ['n5'], 0.5, 0)), APPLIED);
    assert.equal(S().shapes, shapes, 'the same view shapes');
    assert.equal(Q.layout.libraryOf(S().shapes), library, 'the same library');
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

  // A block grid of two 4″ blocks side by side, each one square (part p1), with a 1″ upright sashing strip between them
  // that has a fabric slot of its own: stored data only, as the view lays no grid before task 1.6.
  const SASHED_GRID = () => ({
    id: 'grd_1', left: 0, top: 0, block: 'blk_1', arrangement: 'straight', across: 2, down: 1,
    cells: [{ copy: { rotation: 0, flipX: 1, flipY: 1 }, ids: { p1: 'pc_c1' } }, { copy: { rotation: 0, flipX: 1, flipY: 1 }, ids: { p1: 'pc_c2' } }],
    plainFabric: null, triangles: null,
    sashing: { width: 1, fabric: null, cornerstones: false, cornerFabric: null, own: { 'u:r0:c0': { id: 'pc_s1', fabricId: null } } },
  });
  // The quilt holding SASHED_GRID, its block and its pieces in the drawing order, as one undo step.
  function addSashedGrid() {
    const part = { id: 'p1', shapeId: S().shapes[0].id, x: 1.5, y: 1.5, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: null, fill: {} };
    applyTree((tree) => {
      tree.blocks.push({ id: 'blk_1', name: 'Block', width: 4, height: 4, parts: [part] });
      tree.layout.centre.grids.push(SASHED_GRID());
      tree.order.push('pc_c1', 'pc_s1', 'pc_c2');
    });
  }
  const gridOf = (tree) => tree.layout.centre.grids[0];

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
      gridOf(tree).cells.push({});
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

  // ---------------------------------------------------------------- cutting settings

  const CUTTING_DEFAULTS = { seamAllowance: 0.25, fabricWidth: 40, wastePercent: 10, backingOverage: 4, bindingStripWidth: 2.5, copies: 1 };
  const projectFile = (quilt = {}, pieces = []) => {
    const hasW = Object.prototype.hasOwnProperty.call(quilt, 'width');
    const hasH = Object.prototype.hasOwnProperty.call(quilt, 'height');
    const { width, height, ...rest } = quilt;
    const loose = Array.isArray(pieces) ? pieces : [];
    const order = loose.filter((p) => p && typeof p.id === 'string').map((p) => p.id);
    return JSON.stringify({
      app: 'quilt-designer', version: 2, name: 'File', quilt: rest, locked: false,
      shapes: [], fabrics: [], blocks: [],
      layout: { centre: { width: hasW ? width : 36, height: hasH ? height : 36, pieces: loose, grids: [] }, borders: [] },
      order,
    });
  };
  const cuttingOf = (quilt) => Object.fromEntries(Object.keys(CUTTING_DEFAULTS).map((k) => [k, quilt[k]]));

  storeTest('cutting: a project file without cutting settings loads the defaults and keeps its size', async () => {
    await fresh();
    store().importProjectFile(projectFile({ width: 50, height: 65 }));
    assert.deepEqual(cuttingOf(S().quilt), CUTTING_DEFAULTS);
    assert.equal(S().quilt.width, 50);
    assert.equal(S().quilt.height, 65);
    await store().saveNow();
  });

  storeTest('cutting: a project file keeps its seam allowance', async () => {
    await fresh();
    store().importProjectFile(projectFile({ width: 50, height: 65, seamAllowance: 0.5 }));
    assert.equal(S().quilt.seamAllowance, 0.5);
    await store().saveNow();
  });

  storeTest('cutting: setCuttingSettings is never an undo step', async () => {
    await fresh();
    store().setCuttingSettings({ seamAllowance: 0.5 });
    assert.equal(store().canUndo(), false);
    assert.equal(S().quilt.seamAllowance, 0.5);
    await store().saveNow();
  });

  storeTest('cutting: undoing a later change keeps the setting', async () => {
    await fresh();
    store().setCuttingSettings({ seamAllowance: 0.5 });
    addPiece(null);
    store().undo();
    assert.equal(S().pieces.length, 0, 'the piece step was undone');
    assert.equal(S().quilt.seamAllowance, 0.5);
    await store().saveNow();
  });

  storeTest('cutting: setCuttingSettings emits cutting', async () => {
    await fresh();
    const emits = recordEmits();
    store().setCuttingSettings({ copies: 3 });
    emits.stop();
    assert.deepEqual(emits.reasons, ['cutting']);
    await store().saveNow();
  });

  storeTest('cutting: a commit with nothing else changed adds no undo step', async () => {
    await fresh();
    store().setCuttingSettings({ fabricWidth: 44 });
    store().commit('change');
    assert.equal(store().canUndo(), false);
    await store().saveNow();
  });

  storeTest('cutting: setCuttingSettings between undo and redo keeps the redo', async () => {
    await fresh();
    const piece = addPiece(null);
    store().undo();
    store().setCuttingSettings({ wastePercent: 20 });
    assert.deepEqual(store().redo(), { applied: true }, 'redo still available');
    assert.ok(pieceById(piece.id), 'the undone change is back');
    assert.equal(S().quilt.wastePercent, 20);
    await store().saveNow();
  });

  storeTest('cutting: setCuttingSettings takes only the six cutting fields', async () => {
    await fresh();
    const width = S().quilt.width;
    store().setCuttingSettings({ width: 1 });
    assert.equal(S().quilt.width, width);
    await store().saveNow();
  });

  storeTest('cutting: setCuttingSettings clamps values at write time and ignores non-plain objects', async () => {
    await fresh();
    store().setCuttingSettings({
      seamAllowance: 999,
      fabricWidth: -10,
      copies: 'banana',
      wastePercent: '25',
      backingOverage: 50,
      bindingStripWidth: 9,
    });
    assert.deepEqual(cuttingOf(S().quilt), {
      seamAllowance: 0.25,
      fabricWidth: 20,
      wastePercent: 25,
      backingOverage: 12,
      bindingStripWidth: 2.5,
      copies: 1,
    });
    const exported = JSON.parse(store().exportProjectFile()).quilt;
    assert.deepEqual(cuttingOf(exported), cuttingOf(S().quilt));
    for (const bad of [null, undefined, 'invalid', [1, 2]]) {
      store().setCuttingSettings(bad);
      store().setGuideState(bad);
    }
    assert.equal(S().quilt.wastePercent, 25);
    await store().saveNow();
  });

  storeTest('quilt: a non-object quilt field opens with defaults and never spreads numeric keys', async () => {
    await fresh();
    for (const badQuilt of ['hello', [9, 8, 7], 42, true, null]) {
      store().importProjectFile(JSON.stringify({
        app: 'quilt-designer', version: 2, name: 'Malformed Quilt', quilt: badQuilt,
        shapes: [], fabrics: [], blocks: [],
        layout: { centre: { width: 20, height: 20, pieces: [], grids: [] }, borders: [] }, order: [],
      }));
      assert.ok(!Object.keys(S().quilt).some((k) => /^[0-9]+$/.test(k)), `state.quilt for ${JSON.stringify(badQuilt)}`);
      const exported = JSON.parse(store().exportProjectFile());
      assert.ok(!Object.keys(exported.quilt).some((k) => /^[0-9]+$/.test(k)), `exported.quilt for ${JSON.stringify(badQuilt)}`);
    }
    await store().saveNow();
  });

  storeTest('cutting: the setting is saved with the project', async () => {
    await fresh();
    store().setCuttingSettings({ seamAllowance: 0.5 });
    await store().saveNow();
    await store().load();
    assert.equal(S().quilt.seamAllowance, 0.5);
  });

  // Red until settingFields exists; from then on it guards the store.js edit.
  storeTest('cutting: a new quilt takes its cutting defaults from the table', async () => {
    await fresh();
    for (const f of Q.cutPlan.settingFields) assert.equal(S().quilt[f.field], f.default);
    await store().saveNow();
  });

  // ---------------------------------------------------------------- the guide's state (B1)
  // What the quilter chooses or notes in the cutting guide. The quilt holds a field only while it holds something.
  const GUIDE_STATE_FIELDS = ['bindingFabricId', 'onHand', 'cutDone'];
  const guideStateOf = (quilt) => GUIDE_STATE_FIELDS.filter((key) => Object.prototype.hasOwnProperty.call(quilt, key));
  // A quilt as v0.4.2 writes it: the canvas, its look and the six cutting settings, and nothing of the guide's state.
  const V042_QUILT = { width: 44, height: 44, background: '#fbfaf7', gridSize: 1, snapStep: 0.5, showGrid: true, snapGrid: true, snapPieces: true,
    seams: true, seamColor: '#2b2b2b', seamAllowance: 0.25, fabricWidth: 40, wastePercent: 10, backingOverage: 4, bindingStripWidth: 2.5, copies: 1 };
  const quiltKeys = (quilt) => Object.keys(quilt).sort();
  // The keys a quilt file's quilt holds for this quilt: from format 2 the size is the centre's.
  const fileQuiltKeys = (quilt) => quiltKeys(quilt).filter((key) => key !== 'width' && key !== 'height');

  storeTest('guide state: kept with the quilt, out of undo, through a quilt file and back', async () => {
    await fresh();
    const fabricId = S().fabrics[0].id;
    store().setLocked(true);
    const emits = recordEmits();
    store().setGuideState({ bindingFabricId: fabricId, width: 1 });
    emits.stop();
    store().setLocked(false);
    assert.deepEqual([S().quilt.bindingFabricId, S().quilt.width, emits.reasons], [fabricId, 36, ['cutting']], 'set while locked; nothing else');
    assert.equal(store().canUndo(), false, 'no undo step');
    store().commit('change');
    assert.equal(store().canUndo(), false, 'a commit with nothing else changed adds none');
    addPiece(null);
    store().undo();
    assert.equal(S().quilt.bindingFabricId, fabricId, 'an undo keeps it');
    store().redo();
    assert.equal(S().quilt.bindingFabricId, fabricId, 'a redo keeps it');
    const written = store().exportProjectFile();
    assert.equal(JSON.parse(written).quilt.bindingFabricId, fabricId, 'the quilt file holds it');
    store().newProject(true);
    assert.deepEqual(guideStateOf(S().quilt), [], 'New quilt clears it');
    store().importProjectFile(written);
    assert.deepEqual([S().quilt.bindingFabricId, store().lastRepairs()], [fabricId, NO_REPAIRS], 'the file opens with it');
    await store().saveNow();
    await store().load();
    assert.deepEqual([S().quilt.bindingFabricId, store().lastRepairs()], [fabricId, NO_REPAIRS], 'the saved quilt opens with it');
  });

  storeTest('guide state: setGuideState alone writes the saved quilt, and is no edit of pieces or libraries', async () => {
    await fresh();
    const fabricId = S().fabrics[0].id, edits = store().pieceOrLibraryEdits();
    store().setGuideState({ bindingFabricId: fabricId });
    // No saveNow(): the record must hold what setGuideState wrote. Its write lands within a few timer turns; 100 ms is
    // well short of the 400 ms autosave, so no other save writes it. One read only: the memory database commits a
    // read's copy too, so a read taken while the write is under way would put the old record back.
    await new Promise((resolve) => setTimeout(resolve, 100));
    const { project } = await stored();
    assert.equal(project.quilt.bindingFabricId, fabricId, 'the saved quilt holds the choice');
    assert.equal(store().pieceOrLibraryEdits(), edits, 'no edit of pieces or libraries counted');
  });

  storeTest('guide state: an empty value removes the key', async () => {
    await fresh();
    const held = { bindingFabricId: 'fab1', onHand: { fab1: { amount: 1, unit: 'yard' } }, cutDone: { 'row|fab1': 4 } };
    for (const [what, empty] of [["''", ''], ['{}', {}], ['null', null], ['undefined', undefined]]) {
      store().setGuideState(held);
      assert.deepEqual(guideStateOf(S().quilt), GUIDE_STATE_FIELDS, `${what}: all three held first`);
      store().setGuideState({ bindingFabricId: empty, onHand: empty, cutDone: empty });
      assert.deepEqual(guideStateOf(S().quilt), [], `${what}: all three removed`);
    }
    store().setGuideState(held);
    store().setGuideState({ cutDone: null });
    assert.deepEqual(guideStateOf(S().quilt), ['bindingFabricId', 'onHand'], 'a key not named is left alone');
    await store().saveNow();
  });

  storeTest('repair: a binding fabric that is a number, or not an id, is removed with no repair counted', async () => {
    const bad = [5, 0, true, '', 'a b', '<b>x</b>', 'x'.repeat(65), {}, ['fab1'], null];
    await fresh();
    for (const value of bad) {
      store().importProjectFile(projectFile({ width: 40, height: 40, bindingFabricId: value }));
      assert.deepEqual([guideStateOf(S().quilt), store().lastRepairs()], [[], NO_REPAIRS], `file: ${JSON.stringify(value)}`);
    }
    const { project } = await saveQuilt();
    try {
      for (const value of bad) {
        await putRecord({ ...project, quilt: { ...project.quilt, bindingFabricId: value } });
        await store().load();
        assert.deepEqual([guideStateOf(S().quilt), store().lastRepairs()], [[], NO_REPAIRS], `saved: ${JSON.stringify(value)}`);
      }
    } finally {
      await fresh();
    }
  });

  // Guard: v0.4.2 wrote none of the three, and opening its quilt here must add none.
  storeTest('guide state: a v0.4.2 quilt gains no key on open, file or saved', async () => {
    await fresh();
    store().importProjectFile(projectFile(V042_QUILT));
    assert.deepEqual([quiltKeys(S().quilt), store().lastRepairs()], [quiltKeys(V042_QUILT), NO_REPAIRS], 'file');
    assert.deepEqual(quiltKeys(JSON.parse(store().exportProjectFile()).quilt), fileQuiltKeys(V042_QUILT), 'the file written');
    const { project } = await saveQuilt();
    try {
      await putRecord({ ...project, quilt: { ...V042_QUILT } });
      await store().load();
      assert.deepEqual([quiltKeys(S().quilt), store().lastRepairs()], [quiltKeys(V042_QUILT), NO_REPAIRS], 'saved');
    } finally {
      await fresh();
    }
  });

  // Guard: an id made of digits is an id, and stays text: a fabric id is never read as a number.
  storeTest('repair: a binding fabric of "123" stays text', async () => {
    await fresh();
    store().importProjectFile(projectFile({ width: 40, height: 40, bindingFabricId: '123' }));
    assert.equal(S().quilt.bindingFabricId, '123', 'file');
    const { project } = await saveQuilt();
    try {
      await putRecord({ ...project, quilt: { ...project.quilt, bindingFabricId: '123' } });
      await store().load();
      assert.equal(S().quilt.bindingFabricId, '123', 'saved');
    } finally {
      await fresh();
    }
  });

  // ---------------------------------------------------------------- on hand (B2)
  // The amounts the quilter has of each fabric, by fabric id, in the unit a fabric's boughtAs names.
  storeTest('on hand: kept with the quilt, out of undo, through a quilt file and back', async () => {
    await fresh();
    const fabricId = S().fabrics[0].id, onHand = { [fabricId]: { amount: 1.5, unit: 'yard' } };
    store().setLocked(true);
    store().setGuideState({ onHand });
    store().setLocked(false);
    assert.deepEqual(S().quilt.onHand, onHand, 'set while locked');
    assert.equal(store().canUndo(), false, 'no undo step');
    addPiece(null);
    store().undo();
    assert.deepEqual(S().quilt.onHand, onHand, 'an undo keeps it');
    const written = store().exportProjectFile();
    assert.deepEqual(JSON.parse(written).quilt.onHand, onHand, 'the quilt file holds it');
    store().newProject(true);
    store().importProjectFile(written);
    assert.deepEqual([S().quilt.onHand, store().lastRepairs()], [onHand, NO_REPAIRS], 'the file opens with it');
    await store().saveNow();
    await store().load();
    assert.deepEqual([S().quilt.onHand, store().lastRepairs()], [onHand, NO_REPAIRS], 'the saved quilt opens with it');
  });

  storeTest('on hand: the file says yard, not yd', async () => {
    await fresh();
    const fabric = S().fabrics[0], state = { ...S(), fabrics: [fabric] };
    const change = Q.cuttingPage.onHandAfter(state, { fabricId: fabric.id, unit: 'yd', amount: 0.75 });
    assert.ok(change.ok, 'the guide accepts it');
    store().setGuideState({ onHand: change.onHand });
    assert.deepEqual(JSON.parse(store().exportProjectFile()).quilt.onHand, { [fabric.id]: { amount: 0.75, unit: 'yard' } });
    await store().saveNow();
  });

  storeTest('on hand: an entry for a deleted fabric is kept', async () => {
    await fresh();
    const fabric = store().addFabric({ name: 'Gone soon', kind: 'color', color: '#123456' });
    const onHand = { [fabric.id]: { amount: 3, unit: 'fatQuarter' } };
    store().setGuideState({ onHand });
    removeFabric(fabric.id);
    assert.deepEqual(S().quilt.onHand, onHand, 'deleting the fabric keeps its amount');
    store().importProjectFile(projectFile({ width: 40, height: 40, onHand }));
    assert.deepEqual([S().quilt.onHand, store().lastRepairs()], [onHand, NO_REPAIRS], 'a file naming no such fabric keeps it');
    await store().saveNow();
  });

  storeTest('repair: on hand of 1e308, -1, 2.5 charm squares, "<img>", the unit "yd", a key that is not an id, or a __proto__ key is dropped with no repair counted; the cleaned map\'s prototype is unchanged; a map left empty is removed', async () => {
    const good = { amount: 2, unit: 'charm' };
    // JSON.parse makes "__proto__" an own key, as a hostile file would hold it.
    const file = (onHand) => '{"app":"quilt-designer","version":2,"name":"File","quilt":{"onHand":' + onHand + '},"shapes":[],"fabrics":[],"blocks":[],"layout":{"centre":{"width":40,"height":40,"pieces":[],"grids":[]},"borders":[]},"order":[]}';
    const bad = ['{"amount":1e308,"unit":"yard"}', '{"amount":-1,"unit":"yard"}', '{"amount":2.5,"unit":"charm"}', '{"amount":"<img>","unit":"yard"}',
      '{"amount":1,"unit":"<img>"}', '{"amount":1,"unit":"yd"}', '{"amount":1}', '{"unit":"yard"}', '1', 'null', '[1,"yard"]'];
    await fresh();
    for (const entry of bad) {
      store().importProjectFile(file('{"fab1":' + entry + ',"fab2":' + JSON.stringify(good) + '}'));
      assert.deepEqual([S().quilt.onHand, store().lastRepairs()], [{ fab2: good }, NO_REPAIRS], entry);
      store().importProjectFile(file('{"fab1":' + entry + '}'));
      assert.deepEqual([Object.prototype.hasOwnProperty.call(S().quilt, 'onHand'), store().lastRepairs()], [false, NO_REPAIRS], 'left empty: ' + entry);
    }
    for (const key of ['__proto__', 'constructor', 'prototype', 'a b', '<img>', '']) {
      store().importProjectFile(file('{' + JSON.stringify(key) + ':{"amount":1,"unit":"yard"},"fab2":' + JSON.stringify(good) + '}'));
      const kept = S().quilt.onHand;
      assert.deepEqual([Object.keys(kept), kept.fab2, store().lastRepairs()], [['fab2'], good, NO_REPAIRS], 'key ' + key);
      assert.equal(Object.getPrototypeOf(kept), Object.prototype, 'the cleaned map\'s prototype, key ' + key);
      assert.equal(({}).amount, undefined, 'nothing reached Object.prototype, key ' + key);
    }
    for (const value of ['"text"', '5', '[]', 'null', '{}']) {
      store().importProjectFile(file(value));
      assert.deepEqual([Object.prototype.hasOwnProperty.call(S().quilt, 'onHand'), store().lastRepairs()], [false, NO_REPAIRS], 'onHand ' + value);
    }
    store().importProjectFile(file('{"fab1":{"amount":1,"unit":"yard","extra":"<img>"}}'));
    assert.deepEqual(S().quilt.onHand, { fab1: { amount: 1, unit: 'yard' } }, 'an entry keeps its amount and unit alone');
    const many = Object.fromEntries(Array.from({ length: 600 }, (_, i) => ['fab' + i, { amount: i, unit: 'charm' }]));
    store().importProjectFile(file(JSON.stringify(many)));
    assert.deepEqual(Object.keys(S().quilt.onHand), Object.keys(many).slice(0, 500), 'the first 500 entries are kept');
    const { project } = await saveQuilt();
    try {
      await putRecord({ ...project, quilt: { ...project.quilt, onHand: { fab1: { amount: 1, unit: 'yd' }, fab2: good } } });
      await store().load();
      assert.deepEqual([S().quilt.onHand, store().lastRepairs()], [{ fab2: good }, NO_REPAIRS], 'saved');
    } finally {
      await fresh();
    }
  });

  // Guard: New quilt starts with nothing on hand.
  storeTest('on hand: New quilt has none', async () => {
    await fresh();
    store().setGuideState({ onHand: { fab1: { amount: 1, unit: 'yard' } } });
    store().newProject(true);
    assert.equal(Object.prototype.hasOwnProperty.call(S().quilt, 'onHand'), false);
    await store().saveNow();
  });

  // ---------------------------------------------------------------- ticks (B3)
  // The rows ticked as cut, by row key (opaque text the guide makes), each with the count the row had when ticked.
  const TICKS = { 'fab1|rect|square||4.5x4.5|4|plain|0.25': 12, 'fab1|binding|2.5|0.25': 7 };
  const ticksFile = (cutDone) => '{"app":"quilt-designer","version":2,"name":"File","quilt":{"cutDone":' + cutDone + '},"shapes":[],"fabrics":[],"blocks":[],"layout":{"centre":{"width":40,"height":40,"pieces":[],"grids":[]},"borders":[]},"order":[]}';
  const holdsTicks = () => Object.prototype.hasOwnProperty.call(S().quilt, 'cutDone');

  storeTest('ticks: kept with the quilt, out of undo, through a quilt file and back', async () => {
    await fresh();
    store().setLocked(true);
    store().setGuideState({ cutDone: TICKS });
    store().setLocked(false);
    assert.deepEqual(S().quilt.cutDone, TICKS, 'set while locked');
    assert.equal(store().canUndo(), false, 'no undo step');
    addPiece(null);
    store().undo();
    assert.deepEqual(S().quilt.cutDone, TICKS, 'an undo keeps them');
    const written = store().exportProjectFile();
    assert.deepEqual(JSON.parse(written).quilt.cutDone, TICKS, 'the quilt file holds them');
    store().newProject(true);
    assert.equal(holdsTicks(), false, 'New quilt clears them');
    store().importProjectFile(written);
    assert.deepEqual([S().quilt.cutDone, store().lastRepairs()], [TICKS, NO_REPAIRS], 'the file opens with them');
    await store().saveNow();
    await store().load();
    assert.deepEqual([S().quilt.cutDone, store().lastRepairs()], [TICKS, NO_REPAIRS], 'the saved quilt opens with them');
  });

  storeTest('ticks: a key no row has is kept', async () => {
    await fresh();
    store().importProjectFile(ticksFile(JSON.stringify(TICKS)));
    assert.deepEqual([S().pieces.length, S().quilt.cutDone, store().lastRepairs()], [0, TICKS, NO_REPAIRS], 'a quilt with no rows keeps them');
    await fresh();
    store().setGuideState({ cutDone: TICKS });
    addPiece(S().fabrics[0].id);
    const guide = Q.cuttingPage.build(S()), row = guide.fabrics[0].rows[0];
    const change = Q.cuttingPage.cutDoneAfter(S(), guide, { key: row.key, count: row.count });
    store().setGuideState({ cutDone: change.cutDone });
    assert.deepEqual(S().quilt.cutDone, { ...TICKS, [row.key]: 1 }, 'a row ticked keeps the others');
    await store().saveNow();
  });

  storeTest('repair: ticks that are an array, hold 100,000 keys, a __proto__ key, a key 300 characters long or a value of "x" are cleaned with no repair counted', async () => {
    const good = '"fab2|row":4';
    const opened = (cutDone) => { store().importProjectFile(ticksFile(cutDone)); return [holdsTicks() ? S().quilt.cutDone : undefined, store().lastRepairs()]; };
    await fresh();
    for (const value of ['[1,2]', '[]', '"text"', '5', 'null', '{}']) assert.deepEqual(opened(value), [undefined, NO_REPAIRS], 'cutDone ' + value);
    // JSON.parse makes "__proto__" an own key, as a hostile file would hold it.
    for (const key of ['__proto__', 'constructor', 'prototype', 'no bar', '', 'a|' + 'b'.repeat(299), '|'.repeat(201)]) {
      const [kept, repairs] = opened('{' + JSON.stringify(key) + ':3,' + good + '}');
      assert.deepEqual([Object.keys(kept), kept['fab2|row'], repairs], [['fab2|row'], 4, NO_REPAIRS], 'key ' + key.slice(0, 20));
      assert.equal(Object.getPrototypeOf(kept), Object.prototype, 'the cleaned map\'s prototype, key ' + key.slice(0, 20));
    }
    assert.deepEqual(opened('{"' + 'a|'.repeat(100) + '":3}')[0], { ['a|'.repeat(100)]: 3 }, 'a key of 200 characters is kept');
    for (const value of ['"x"', '"3"', '0', '-1', '1.5', '1000001', '1e308', 'null', 'true', '[3]', '{}']) {
      assert.deepEqual(opened('{"fab1|row":' + value + ',' + good + '}'), [{ 'fab2|row': 4 }, NO_REPAIRS], 'value ' + value);
      assert.deepEqual(opened('{"fab1|row":' + value + '}'), [undefined, NO_REPAIRS], 'left empty: value ' + value);
    }
    assert.deepEqual(opened('{"fab1|row":1,"fab2|row":1000000}')[0], { 'fab1|row': 1, 'fab2|row': 1000000 }, 'the ends of the range');
    const many = Object.fromEntries(Array.from({ length: 100000 }, (_, i) => ['row|' + i, 1]));
    const [cleaned, repairs] = opened(JSON.stringify(many));
    assert.deepEqual([Object.keys(cleaned), repairs], [Object.keys(many).slice(0, 2000), NO_REPAIRS], 'the first 2,000 ticks are kept');
    const { project } = await saveQuilt();
    try {
      await putRecord({ ...project, quilt: { ...project.quilt, cutDone: { 'fab1|row': 'x', 'fab2|row': 4 } } });
      await store().load();
      assert.deepEqual([S().quilt.cutDone, store().lastRepairs()], [{ 'fab2|row': 4 }, NO_REPAIRS], 'saved');
    } finally {
      await fresh();
    }
  });

  // ---------------------------------------------------------------- damaged pieces

  // A hand-edited or damaged project: each value goes through Number(), then a scale must be above 0
  // and finite (else 1), and a flip is -1 when below 0 (else 1). Other fields are kept.
  const damagedPieces = () => [
    { id: 'a', x: 5, scale: '2', flipX: '-1' }, { id: 'b', x: 5, scale: -2, flipX: 'x' }, { id: 'c', x: 5, scale: 0, flipY: -0.5 },
    { id: 'd', x: 5, scale: null }, { id: 'e', x: 5, scale: 1.5, flipX: -1, flipY: 1 },
  ];
  const REPAIRED = [['a', 5, 2, -1, 1], ['b', 5, 1, 1, 1], ['c', 5, 1, 1, -1], ['d', 5, 1, 1, 1], ['e', 5, 1.5, -1, 1]];
  const sizesAndHands = () => S().pieces.map((p) => [p.id, p.x, p.scale, p.flipX, p.flipY]);

  storeTest('pieces: a project file with damaged scales and flips is repaired on import', async () => {
    await fresh();
    store().importProjectFile(projectFile({}, damagedPieces()));
    assert.deepEqual(sizesAndHands(), REPAIRED);
    await store().saveNow();
  });

  storeTest('pieces: damaged scales and flips saved in the browser are repaired on load', async () => {
    await fresh();
    await saveCentre({ pieces: damagedPieces() });
    await store().load();
    assert.deepEqual(sizesAndHands(), REPAIRED);
  });

  const farPieces = () => [
    { id: 'a', x: 1e17, y: 3, scale: 2 }, { id: 'b', x: 4, y: -100000.5, scale: 1e9 },
    { id: 'c', x: 100000, y: -100000, scale: 1000 }, { id: 'd', x: 5, y: 5, scale: 2 },
  ];
  const PUT_BACK = [['a', 0, 3, 2], ['b', 4, 0, 1], ['c', 100000, -100000, 1000], ['d', 5, 5, 2]];
  const placesAndSizes = () => S().pieces.map((p) => [p.id, p.x, p.y, p.scale]);
  const fileOf = (quilt, pieces) => projectFile(quilt, pieces);

  storeTest('pieces: far positions and huge scales in a quilt file are put back, and counted once a piece', async () => {
    await fresh();
    store().importProjectFile(fileOf({}, farPieces()));
    assert.deepEqual(placesAndSizes(), PUT_BACK);
    assert.deepEqual(store().lastRepairs(), repairs({ piecesPutBack: 2 }));
    await store().saveNow();
  });

  storeTest('pieces: far positions in the saved quilt are put back on load, and not reported again on the next load', async () => {
    await fresh();
    await saveCentre({ pieces: farPieces() });
    await store().load();
    assert.deepEqual(placesAndSizes(), PUT_BACK);
    assert.deepEqual(store().lastRepairs(), repairs({ piecesPutBack: 2 }));
    // No saveNow() here: the record must hold what load() itself wrote back.
    const { project } = await stored();
    assert.deepEqual(project.layout.centre.pieces.map((p) => [p.id, p.x, p.y, p.scale]), PUT_BACK, 'load() wrote the put-back pieces');
    await store().load();
    assert.deepEqual(store().lastRepairs(), repairs({}));
  });

  storeTest('quilt: a side over 1000 opens as 1000 and is counted; a 500 inch side is kept', async () => {
    await fresh();
    store().importProjectFile(fileOf({ width: 1e12, height: 500 }, []));
    assert.deepEqual([S().quilt.width, S().quilt.height], [1000, 500]);
    assert.deepEqual(store().lastRepairs(), repairs({ sidesReduced: 1 }));
    await store().saveNow();
  });

  storeTest('quilt: a grid or snap step under 1/64 opens as the default, without a notice', async () => {
    await fresh();
    store().importProjectFile(fileOf({ gridSize: 1e-320, snapStep: 0.001 }, []));
    assert.deepEqual([S().quilt.gridSize, S().quilt.snapStep], [1, 0.5]);
    assert.deepEqual(store().lastRepairs(), repairs({}));
    await store().saveNow();
  });

  // guard: the limits themselves are kept, with no notice.
  storeTest('quilt: sides of exactly 1000 and steps of exactly 1/64 open as they are, without a notice', async () => {
    await fresh();
    store().importProjectFile(fileOf({ width: 1000, height: 1000, gridSize: 1 / 64, snapStep: 1 / 64 }, []));
    assert.deepEqual([S().quilt.width, S().quilt.height, S().quilt.gridSize, S().quilt.snapStep], [1000, 1000, 1 / 64, 1 / 64]);
    assert.deepEqual(store().lastRepairs(), repairs({}));
    await store().saveNow();
  });

  // guard: only a finite value out of range is counted; an unreadable one is reset silently, as before.
  storeTest('pieces: unreadable positions and scales in a quilt file are reset without a notice', async () => {
    await fresh();
    // JSON.stringify cannot write Infinity, so the file's text carries 1e999 by hand, which JSON.parse reads as Infinity.
    const text = fileOf({}, [{ id: 'a', x: 'x', y: 3, scale: -2 }, { id: 'b', x: 'FAR', y: 'NaN', scale: 0 }]).replace('"FAR"', '1e999');
    assert.equal(JSON.parse(text).layout.centre.pieces[1].x, Infinity, 'the file really holds 1e999');
    store().importProjectFile(text);
    assert.deepEqual(placesAndSizes(), [['a', 0, 3, 1], ['b', 0, 0, 1]]);
    assert.deepEqual(store().lastRepairs(), repairs({}));
    await store().saveNow();
  });

  // Each piece of a quilt file holds one of `fills` as its print placement; undefined is a piece with none.
  const fillsOpenedFrom = (fills) => {
    // JSON.stringify cannot write a number past the double range, so the file's text carries 1e999 by hand.
    const pieces = fills.map((fill, i) => ({ id: `p${i}`, x: i, y: 0, fill }));
    store().importProjectFile(fileOf({}, pieces).replaceAll('"FAR"', '1e999'));
    return S().pieces.map((p) => p.fill);
  };

  storeTest('pieces: a print placement field that is not a number is removed, a quoted one is made a number, without a notice', async () => {
    await fresh();
    const opened = fillsOpenedFrom([
      { zoom: 'x', rotation: 30 },
      { zoom: '2' },
      { rotation: '45', offsetX: '-0.5', offsetY: 'FAR' },
      { zoom: 'FAR', offsetX: { n: 1 }, offsetY: 'y' },
    ]);
    assert.deepEqual(opened, [{ rotation: 30 }, { zoom: 2 }, { rotation: 45, offsetX: -0.5 }, {}]);
    assert.deepEqual(store().lastRepairs(), repairs({}));
    await store().saveNow();
  });

  // guard: Number() reads these as a number, so they are kept as that number, not removed; the two it reads as NaN are removed.
  // The milestone 4 review, I1: a zoom is kept only above 0, as the schema's PrintPlacement has it, so one read as 0 goes.
  storeTest('pieces: a print placement field that Number() reads as 0 or 1 is kept as that number, but a zoom of 0 is removed', async () => {
    await fresh();
    const opened = fillsOpenedFrom([
      { zoom: null, rotation: true },
      { offsetX: '', offsetY: ' ' },
      { zoom: [] },
      { zoom: {}, rotation: [1, 2] },
    ]);
    assert.deepEqual(opened, [{ rotation: 1 }, { offsetX: 0, offsetY: 0 }, {}, {}]);
    assert.deepEqual(store().lastRepairs(), repairs({}));
    await store().saveNow();
  });

  // guard: a print placement the drawing can already use is left as it is, with the fields this build does not know.
  storeTest('pieces: a usable print placement, an empty one and none at all open as they are', async () => {
    await fresh();
    const kept = { zoom: 1.25, rotation: 45, offsetX: -0.5, offsetY: 3, note: 'kept' };
    assert.deepEqual(fillsOpenedFrom([kept, {}, undefined]).slice(0, 2), [kept, {}]);
    assert.equal('fill' in S().pieces[2], false, 'a piece with no print placement is given none');
    assert.deepEqual(store().lastRepairs(), repairs({}));
    await store().saveNow();
  });

  // guard: a side in the saved quilt is reduced and reported once, as a quilt file's is.
  storeTest('quilt: a side over 1000 in the saved quilt opens as 1000 on load, and is not reported again on the next load', async () => {
    await fresh();
    await saveCentre({ width: 1e12 });
    await store().load();
    assert.equal(S().quilt.width, 1000);
    assert.deepEqual(store().lastRepairs(), repairs({ sidesReduced: 1 }));
    // No saveNow() here: the record must hold what load() itself wrote back.
    const { project } = await stored();
    assert.equal(project.layout.centre.width, 1000, 'load() wrote the reduced side');
    await store().load();
    assert.deepEqual(store().lastRepairs(), repairs({}));
  });

  // ---------------------------------------------------------------- whole-quilt changes (Q.quiltEdits)

  // A quilt with exactly these shapes and pieces and no history. fresh() alone leaves the 12 default shapes.
  async function openQuilt(quilt, shapes, pieces, fabrics = []) {
    await fresh();
    store().importProjectFile(JSON.stringify(fx.v2File({ name: 'T', quilt, shapes, fabrics, pieces })));
  }
  const sizes = () => [S().quilt.width, S().quilt.height, S().pieces.length, S().shapes.length];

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
    // the size it already has (36.00001 rounds to 36): applied, and nothing to undo
    assert.deepEqual(Q.quiltEdits.applyChange(Q.quiltEdits.canvasSize(S(), { width: 36.00001 })), { applied: true });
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
    assert.deepEqual(emits.reasons, ['fabrics', 'quilt'], 'each new fabric sends its own notice before the one commit');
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
    assert.deepEqual(emits.reasons, ['fabrics', 'fabrics', 'shapes'], 'the import made a 2″ square, so the library redraws');
    assert.deepEqual(sizes(), [4, 2, 2, 2]);
    assert.deepEqual(S().fabrics.map((f) => f.name), ['Black', 'Grey']);
    assert.deepEqual(store().undo(), { applied: true });
    assert.deepEqual([...sizes(), S().fabrics.length, store().canUndo()], [36, 48, 1, 1, 0, false]);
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

  // How many times Q.store.commit is called while fn runs; the store's own commit is restored after.
  function countCommits(fn) {
    const real = store().commit;
    let count = 0;
    store().commit = (...args) => {
      count++;
      return real(...args);
    };
    try {
      fn();
    } finally {
      store().commit = real;
    }
    return count;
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

  // ---------------------------------------------------------------- quoted numbers

  // A hand-edited file can quote its numbers, and `+` joins quoted ones: "1.5" + 4 is "1.54".
  const sizeAndPlaces = () => [S().quilt.width, S().quilt.height, S().pieces.map((p) => [p.x, p.y])];

  storeTest('store: a project file with quoted sizes and positions opens with numbers, and a border lands right', async () => {
    const sq = fx.shape('square', { size: 3 });
    await openQuilt({ width: '36', height: '48' }, [sq], [fx.piece(sq, { x: '1.5', y: '2' })]);
    assert.deepEqual(sizeAndPlaces(), [36, 48, [[1.5, 2]]]);
    const change = Q.borders.addBorder(S(), { width: 4, fabricId: null }, store().uid);
    assert.equal(change.ok, true, change.message);
    const shown = Q.layout.view(change.tree, S().shapes);
    assert.deepEqual([shown.width, shown.height, shown.pieces[0].x, shown.pieces[0].y], [44, 56, 5.5, 6]);
    await store().saveNow();
  });

  storeTest('store: quoted sizes and positions saved in the browser load as numbers', async () => {
    await fresh();
    await saveCentre({ width: '36', height: '48', pieces: [{ id: 'q', x: '1.5', y: '2' }] });
    await store().load();
    assert.deepEqual(sizeAndPlaces(), [36, 48, [[1.5, 2]]]);
  });

  storeTest('store: a quilt side that is not a number above 0 opens as the default 36', async () => {
    await fresh();
    store().importProjectFile(projectFile({ width: 'abc', height: -5 }));
    assert.deepEqual([S().quilt.width, S().quilt.height], [36, 36]);
    await store().saveNow();
  });

  storeTest('store: a piece position that is not a number opens as 0', async () => {
    await fresh();
    store().importProjectFile(projectFile({}, [{ id: 'a', x: 'abc', y: 2 }, { id: 'b' }, { id: 'c', x: null, y: 'abc' }]));
    assert.deepEqual(S().pieces.map((p) => [p.x, p.y]), [[0, 2], [0, 0], [0, 0]]);
    await store().saveNow();
  });

  storeTest('store: good sizes and positions open as they are, a 500″ quilt included', async () => {
    await fresh();
    store().importProjectFile(projectFile({ width: 500, height: 48 }, [{ id: 'a', x: -3.25, y: 2 }]));
    assert.deepEqual(sizeAndPlaces(), [500, 48, [[-3.25, 2]]]);
    await store().saveNow();
  });

  storeTest('store: a project file with a quoted grid, snap step, angle and seam opens with numbers', async () => {
    await fresh();
    store().importProjectFile(projectFile({ gridSize: '2', snapStep: '0.25', seamAllowance: '0.5' }, [{ id: 'a', x: 1, y: 1, rotation: '90' }]));
    assert.deepEqual([S().quilt.gridSize, S().quilt.snapStep, S().pieces[0].rotation, S().quilt.seamAllowance], [2, 0.25, 90, 0.5]);
    assert.equal(Q.cutPlan.settings(S().quilt).seam, 0.5, 'the guide plans with the seam the file holds');
    await store().saveNow();
  });

  storeTest('store: a grid, snap step or angle that is not a usable number opens as 1, 0.5 or 0', async () => {
    await fresh();
    store().importProjectFile(projectFile({ gridSize: 'abc', snapStep: -1 }, [{ id: 'a', x: 1, y: 1, rotation: 'x' }]));
    assert.deepEqual([S().quilt.gridSize, S().quilt.snapStep, S().pieces[0].rotation], [1, 0.5, 0]);
    await store().saveNow();
  });

  storeTest('store: good grid, snap, angle and cutting values open as they are', async () => {
    await fresh();
    const quilt = { gridSize: 0.25, snapStep: 0.125, seamAllowance: 0.375, fabricWidth: 44, wastePercent: 0, backingOverage: 6, bindingStripWidth: 2.25, copies: 3 };
    store().importProjectFile(projectFile(quilt, [{ id: 'a', x: 1, y: 1, rotation: -90 }]));
    const opened = Object.fromEntries(Object.keys(quilt).map((k) => [k, S().quilt[k]]));
    assert.deepEqual([opened, S().pieces[0].rotation], [quilt, -90]);
    await store().saveNow();
  });

  storeTest('store: a cutting setting that is not a number is left for the guide to replace with its default', async () => {
    await fresh();
    store().importProjectFile(projectFile({ seamAllowance: 'abc', fabricWidth: '' }));
    assert.deepEqual([S().quilt.seamAllowance, S().quilt.fabricWidth], ['abc', '']);
    const { seam, width } = Q.cutPlan.settings(S().quilt);
    assert.deepEqual([seam, width], [0.25, 40]);
    await store().saveNow();
  });

  // ---------------------------------------------------------------- a saved quilt load() cannot read

  const READ_ERROR = 'The stored record could not be read.';

  // factory's existing database, except that read-only transactions on storeName abort with READ_ERROR, the way a
  // failed request aborts its transaction (the request's error becomes the transaction's, then "abort" fires).
  // Writes still reach the database.
  function failingReads(factory, storeName) {
    const failedRead = () => {
      const t = { error: null, abort() {}, objectStore: () => ({ get: () => ({}), getAll: () => ({}) }) };
      setTimeout(() => {
        t.error = new DOMException(READ_ERROR, 'UnknownError');
        t.onabort();
      });
      return t;
    };
    const isFailing = (names, mode) => mode === 'readonly' && [].concat(names).includes(storeName);
    return {
      open(name, version) {
        const opening = factory.open(name, version);
        const req = {};
        opening.onsuccess = () => {
          const d = opening.result;
          req.result = { ...d, transaction: (names, mode) => (isFailing(names, mode) ? failedRead() : d.transaction(names, mode)) };
          req.onsuccess();
        };
        return req;
      },
    };
  }

  // A stand-in whose first open() throws, as open() does when the page may not use storage (a SecurityError);
  // later calls open factory's database.
  function failingFirstOpen(factory) {
    let opens = 0;
    return {
      open(name, version) {
        opens += 1;
        if (opens === 1) throw new DOMException('The database could not be opened.', 'SecurityError');
        return factory.open(name, version);
      },
    };
  }

  // The project record and the fabric records a database holds, read past the store.
  function stored(factory = memory) {
    return new Promise((resolve) => {
      const opening = factory.open(options.dbName);
      opening.onsuccess = () => {
        const t = opening.result.transaction(['kv', 'fabrics'], 'readonly');
        const project = t.objectStore('kv').get('project');
        const fabrics = t.objectStore('fabrics').getAll();
        t.oncomplete = () => resolve({ project: project.result, fabrics: fabrics.result });
      };
    });
  }

  // A saved quilt with its own name, a piece and an added fabric; resolves with what the database holds.
  async function saveQuilt() {
    await fresh();
    S().name = 'Saved quilt';
    store().addFabric({ name: 'Saved', kind: 'color', color: '#123456' });
    addPiece(null);
    await store().saveNow();
    return stored();
  }

  // A fabric write and a project write: one fabric and one piece added, then saveNow().
  function changeAndSave() {
    store().addFabric({ name: 'Later', kind: 'color', color: '#654321' });
    addPiece(null);
    return store().saveNow();
  }

  // Loads through standIn and runs fn there, then leaves a fresh store, so no later test is left holding writes.
  async function loadThrough(standIn, fn) {
    try {
      await withIndexedDB(standIn, async () => {
        await store().load();
        await fn();
      });
    } finally {
      await fresh();
    }
  }

  storeTest('store: a saved quilt that cannot be read is never written over, even after changes', async () => {
    const saved = await saveQuilt();
    await loadThrough(failingReads(memory, 'kv'), async () => {
      assert.deepEqual([S().name, S().pieces.length], ['Untitled quilt', 0], 'a blank quilt in memory');
      await changeAndSave();
      assert.deepEqual(await stored(), saved, 'the stored project and fabrics are unchanged');
      assert.deepEqual(store().saveStatus(), { ok: false, reason: 'unread', message: READ_ERROR });
    });
  });

  storeTest('store: a fabric library that cannot be read keeps the saved quilt from being written over too', async () => {
    const saved = await saveQuilt();
    await loadThrough(failingReads(memory, 'fabrics'), async () => {
      assert.deepEqual([S().name, S().pieces.length], ['Untitled quilt', 0], 'a blank quilt in memory');
      await changeAndSave();
      assert.deepEqual(await stored(), saved, 'the stored project and fabrics are unchanged');
      assert.equal(store().saveStatus().reason, 'unread');
    });
  });

  storeTest('store: after a failed read, a new quilt is written and saving is ok again', async () => {
    const saved = await saveQuilt();
    await loadThrough(failingReads(memory, 'kv'), async () => {
      await changeAndSave();
      assert.deepEqual(await stored(), saved, 'nothing written before the quilter replaced the quilt');
      store().newProject(false);
      assert.deepEqual(await store().saveNow(), { ok: true });
      const { project } = await stored();
      assert.deepEqual([project.name, project.layout.centre.pieces, project.fabricOrder], ['Untitled quilt', [], ids(S().fabrics)]);
    });
  });

  storeTest('store: after a failed read, an opened file is written and saving is ok again', async () => {
    const saved = await saveQuilt();
    await loadThrough(failingReads(memory, 'kv'), async () => {
      await changeAndSave();
      assert.deepEqual(await stored(), saved, 'nothing written before the quilter replaced the quilt');
      store().importProjectFile(projectFile({ width: 50, height: 65 }));
      assert.deepEqual(await store().saveNow(), { ok: true });
      const { project, fabrics } = await stored();
      assert.deepEqual([project.name, project.layout.centre.width, project.layout.centre.pieces, fabrics], ['File', 50, [], []]);
    });
  });

  storeTest('store: a database that fails to open at load is not written over when it opens later', async () => {
    const saved = await saveQuilt();
    await loadThrough(failingFirstOpen(memory), async () => {
      await changeAndSave();
      assert.deepEqual(await stored(), saved, 'the stored project and fabrics are unchanged');
      assert.equal(store().saveStatus().reason, 'unavailable');
    });
  });

  storeTest('store: after a failed read, a later load that reads the quilt lets saving resume', async () => {
    await saveQuilt();
    await withIndexedDB(failingReads(memory, 'kv'), () => store().load());
    await store().load();
    assert.deepEqual([S().name, store().saveStatus()], ['Saved quilt', { ok: true }]);
    const piece = addPiece(null);
    await store().saveNow();
    assert.ok((await stored()).project.layout.centre.pieces.some((p) => p.id === piece.id), 'the change is written');
  });

  // Writes one row into a store of the in-memory database, past the store module and its repairs.
  function putRow(storeName, value, key) {
    return new Promise((resolve) => {
      const opening = memory.open(options.dbName);
      opening.onsuccess = () => {
        const t = opening.result.transaction(storeName, 'readwrite');
        t.objectStore(storeName).put(value, key);
        t.oncomplete = resolve;
      };
    });
  }
  // Replaces the project record, or adds a fabric record.
  const putRecord = (project) => putRow('kv', project, 'project');
  const putFabricRecord = (fabric) => putRow('fabrics', fabric);

  // Saves the quilt, then gives its record's centre the fields of `centre`, past the store, as a hand edit or a damaged
  // disk might leave it; the drawing order is the centre's pieces in their order.
  async function saveCentre(centre) {
    await store().saveNow();
    const { project } = await stored();
    const merged = { ...project.layout.centre, ...centre };
    await putRecord({ ...project, layout: { ...project.layout, centre: merged }, order: merged.pieces.map((p) => p.id) });
  }

  // The saved record as v0.7.1 wrote it (file format 1): no version, the quilt's size in its quilt, its pieces in one list
  // in drawing order, and every shape with its points (a shape given a points key keeps it as given).
  function v1RecordOf({ version, blocks, layout, order, ...record }) {
    const { width, height, pieces } = layout.centre;
    const byId = new Map(pieces.map((p) => [p.id, p]));
    const shapes = record.shapes.map((s) => ('points' in s ? s : { ...s, points: Q.geo.buildShape(s.type, s.params) }));
    return { ...record, quilt: { ...record.quilt, width, height }, shapes, pieces: order.map((id) => byId.get(id)) };
  }

  // A saved quilt whose project record damage(record) then replaces; resolves with what the database holds.
  async function saveDamagedRecord(damage) {
    const { project } = await saveQuilt();
    await putRecord(damage({ ...project }));
    return stored();
  }

  storeTest('store: a stored record without a quilt is never written over, even after changes', async () => {
    const saved = await saveDamagedRecord((record) => {
      delete record.quilt;
      return record;
    });
    try {
      await store().load();
      assert.deepEqual([S().name, S().pieces.length], ['Untitled quilt', 0], 'a blank quilt in memory');
      await changeAndSave();
      assert.deepEqual(await stored(), saved, 'the stored record and fabrics are unchanged');
      assert.deepEqual(store().saveStatus(), { ok: false, reason: 'unread', message: 'The saved project holds no quilt.' });
    } finally {
      await fresh();
    }
  });

  // A record's centre with `pieces` for its pieces: the damage a test writes past the store.
  const withCentrePieces = (record, pieces) => ({ ...record, layout: { ...record.layout, centre: { ...record.layout.centre, pieces } } });

  storeTest('store: a stored record with a null piece is never written over, and load() still resolves', async () => {
    const saved = await saveDamagedRecord((record) => withCentrePieces(record, [...record.layout.centre.pieces, null]));
    try {
      S().shapes = [];
      S().fabrics = []; // as before the app's first load, so a blank quilt takes the default library
      const loading = await store().load().then(() => 'resolved', (err) => `rejected: ${err.message}`);
      assert.equal(loading, 'resolved');
      const inMemory = [S().name, S().pieces.length, S().fabrics.some((f) => f.name === 'Saved')];
      assert.deepEqual(inMemory, ['Untitled quilt', 0, false], 'a blank quilt and the default library in memory');
      await changeAndSave();
      assert.deepEqual(await stored(), saved, 'the stored record and fabrics are unchanged');
      assert.deepEqual(store().saveStatus(), { ok: false, reason: 'unread', message: UNREADABLE }, 'the plain message');
    } finally {
      await fresh();
    }
  });

  storeTest('store: a first visit, with nothing stored, writes the new quilt', async () => {
    await fresh();
    const empty = memoryIndexedDB();
    let status;
    await withIndexedDB(empty, async () => {
      await store().load();
      status = await store().saveNow();
    });
    assert.deepEqual(status, { ok: true });
    assert.ok((await stored(empty)).project, 'a project record is written');
  });

  // ---------------------------------------------------------------- untrusted colours and ids

  const UNREADABLE = 'This file holds a piece, shape or fabric that cannot be read.';
  const sq = () => fx.shape('square', { size: 3 }, 'sq');
  const colourFile = (fabricColor, quilt) => JSON.stringify(fx.v2File({ name: 'Colours', quilt,
    shapes: [sq()], fabrics: [{ id: 'f1', name: 'Probe', kind: 'color', color: fabricColor }],
    pieces: [fx.piece(sq(), { id: 'p1', fabricId: 'f1' })] }));
  const colours = () => [store().fabricById('f1').color, S().quilt.background, S().quilt.seamColor];

  storeTest("store: an opened file's bad colours are replaced", async () => {
    await fresh();
    store().importProjectFile(colourFile('red"><img src=x onerror="window.__ran=1">', { background: '#fff" onload="x', seamColor: 'url(javascript:x)' }));
    assert.deepEqual(colours(), ['#bdbdbd', '#fbfaf7', '#2b2b2b']);
    await store().saveNow();
  });

  storeTest('store: hex colours keep their case, and a short one is written out in full', async () => {
    await fresh();
    store().importProjectFile(colourFile('#ABC', { background: '#aabbcc', seamColor: '#AABBCC' }));
    assert.deepEqual(colours(), ['#AABBCC', '#aabbcc', '#AABBCC']);
    await store().saveNow();
  });

  storeTest('store: a 3-digit colour opens as 6 digits, each digit doubled as written, without a notice', async () => {
    await fresh();
    store().importProjectFile(colourFile('#fA0', { background: '#fff', seamColor: '#000' }));
    assert.deepEqual(colours(), ['#ffAA00', '#ffffff', '#000000']);
    assert.deepEqual(store().lastRepairs(), repairs({}));
    await store().saveNow();
  });

  // guard: only #RGB and #RRGGBB are colours; the others open as the default, without a notice.
  storeTest('store: a 4-digit colour, an 8-digit colour and one with no # are not accepted', async () => {
    await fresh();
    for (const bad of ['#ffff', '#ffffffff', 'fff']) {
      store().importProjectFile(colourFile(bad, { background: bad, seamColor: bad }));
      assert.deepEqual(colours(), ['#bdbdbd', '#fbfaf7', '#2b2b2b'], bad);
      assert.deepEqual(store().lastRepairs(), repairs({}), bad);
    }
    await store().saveNow();
  });

  storeTest('store: a file with an unreadable id is refused and changes nothing', async () => {
    await fresh();
    S().name = 'Open quilt';
    const shape = sq();
    const fabric = { id: 'f1', name: 'Plain', kind: 'color', color: '#123456' };
    const piece = fx.piece(shape, { id: 'p1', fabricId: 'f1' });
    const file = (shapes, fabrics, pieces) => JSON.stringify({
      app: 'quilt-designer', version: 2, name: 'Bad', quilt: {}, locked: false,
      shapes, fabrics, blocks: [],
      layout: { centre: { width: 36, height: 36, pieces, grids: [] }, borders: [] },
      order: [],
    });
    const files = {
      'piece id': file([shape], [fabric], [{ ...piece, id: 'p"><x' }]),
      'piece shapeId': file([shape], [fabric], [{ ...piece, shapeId: 'sq" onload="x' }]),
      'piece fabricId': file([shape], [fabric], [{ ...piece, fabricId: '<f1>' }]),
      'shape id': file([{ ...shape, id: 'a b' }], [fabric], [piece]),
      'fabric id': file([shape], [{ ...fabric, id: 'x'.repeat(65) }], [piece]),
    };
    for (const [what, text] of Object.entries(files)) {
      let message = null;
      try {
        store().importProjectFile(text);
      } catch (err) {
        message = err.message;
      }
      assert.equal(message, UNREADABLE, what);
      assert.equal(S().name, 'Open quilt', `${what}: the open quilt is untouched`);
    }
    await store().saveNow();
  });

  storeTest('store: a stored record with a bad colour opens repaired', async () => {
    await fresh();
    const f = store().addFabric({ name: 'Stored', kind: 'color', color: '#123456' });
    store().updateFabric(f.id, { color: 'red"><img src=x onerror="window.__ran=1">' });
    Object.assign(S().quilt, { background: '#fff" onload="x', seamColor: 'url(javascript:x)' });
    await store().saveNow();
    await store().load();
    assert.deepEqual([store().fabricById(f.id).color, S().quilt.background, S().quilt.seamColor], ['#bdbdbd', '#fbfaf7', '#2b2b2b']);
    assert.equal(store().saveStatus().ok, true, 'the record opened');
  });

  storeTest('store: a stored record opens with a 3-digit colour, a print placement and a fabric width made usable, without a notice', async () => {
    await fresh();
    // The in-memory database keeps only the last of overlapping writes to one store, so each fabric is saved on its own.
    const solid = store().addFabric({ name: 'Stored', kind: 'color', color: '#123456' });
    store().updateFabric(solid.id, { color: '#fA0' });
    await store().saveNow();
    const print = store().addFabric({ name: 'Print', kind: 'image', widthIn: 8, dataUrl: PNG, imgW: 1, imgH: 1 });
    store().updateFabric(print.id, { widthIn: 'wide' });
    Object.assign(S().quilt, { background: '#fff', seamColor: '#000' });
    await saveCentre({ pieces: [{ id: 'p1', x: 1, y: 1, fill: { zoom: '2', rotation: 'x' } }] });
    await store().load();
    assert.deepEqual([store().fabricById(solid.id).color, S().quilt.background, S().quilt.seamColor], ['#ffAA00', '#ffffff', '#000000']);
    assert.deepEqual([store().fabricById(print.id).widthIn, S().pieces[0].fill], [6, { zoom: 2 }]);
    assert.deepEqual(store().lastRepairs(), repairs({}));
  });

  storeTest('store: a stored record with an unreadable piece id is refused like a damaged one', async () => {
    const saved = await saveDamagedRecord((record) => withCentrePieces(record, record.layout.centre.pieces.map((p) => ({ ...p, id: 'p"><x' }))));
    try {
      await store().load();
      assert.deepEqual([S().name, S().pieces.length], ['Untitled quilt', 0], 'a blank quilt in memory');
      await changeAndSave();
      assert.deepEqual(await stored(), saved, 'the stored record and fabrics are unchanged');
      assert.deepEqual(store().saveStatus(), { ok: false, reason: 'unread', message: UNREADABLE });
    } finally {
      await fresh();
    }
  });

  // ---------------------------------------------------------------- a library that cannot be drawn is repaired

  const colourFabric = () => ({ id: 'f1', name: 'Plain', kind: 'color', color: '#123456' });
  const printFabric = (overrides = {}) => ({ id: 'f2', name: 'Print', kind: 'image', widthIn: 8, dataUrl: PNG, imgW: 1, imgH: 1, ...overrides });
  const libraryFile = (shapes, fabrics, pieces = []) => JSON.stringify({
    app: 'quilt-designer', version: 2, name: 'Bad', quilt: {}, locked: false,
    shapes, fabrics, blocks: [],
    layout: { centre: { width: 36, height: 36, pieces, grids: [] }, borders: [] },
    order: [],
  });
  const goodShapes = () => [sq(), fx.shape('hst', { size: 3 }, 'hst')];
  const openQuiltFile = () => libraryFile(goodShapes(), [colourFabric()], [fx.piece(sq(), { id: 'p1', fabricId: 'f1' })]);
  const quiltInMemory = () => JSON.stringify([S().name, S().pieces, S().shapes, S().fabrics]);
  // The store's own zero counts, so a count a later format adds needs no edit here.
  const NO_REPAIRS = Q.store.NO_REPAIRS;
  const repairs = (counts) => ({ ...NO_REPAIRS, ...counts });

  // Opens each file over the same open quilt and says what became of it: the message it was refused with (else
  // 'opened'), whether the quilt in memory is as it was, and what look() reads from the quilt now open.
  function attemptsAt(files, look = () => ({})) {
    return Object.fromEntries(Object.entries(files).map(([what, text]) => {
      store().importProjectFile(openQuiltFile());
      S().name = 'Open quilt';
      const before = quiltInMemory();
      let message = 'opened';
      try {
        store().importProjectFile(text);
      } catch (err) {
        message = err.message;
      }
      return [what, { message, untouched: quiltInMemory() === before, ...look() }];
    }));
  }
  const allAs = (files, outcome) => Object.fromEntries(Object.keys(files).map((what) => [what, outcome]));
  const libraryIds = () => ({ shapes: S().shapes.map((s) => s.id), fabrics: S().fabrics.map((f) => f.id) });
  const withRepairs = (look) => () => ({ ...look(), repairs: store().lastRepairs() });

  storeTest('store: a shapes or fabrics value that is not a list opens as an empty one, and an entry that is not an object is removed', async () => {
    await fresh();
    const files = {
      'shapes {}': libraryFile({}, [colourFabric()]),
      "shapes 'x'": libraryFile('x', [colourFabric()]),
      'shapes 0': libraryFile(0, [colourFabric()]),
      'shapes false': libraryFile(false, [colourFabric()]),
      'fabrics 7': libraryFile(goodShapes(), 7),
      "fabrics ''": libraryFile(goodShapes(), ''),
      'a null shape and a numbered one': libraryFile([null, ...goodShapes(), 5], [colourFabric()]),
      'a null fabric and a list as one': libraryFile(goodShapes(), [null, colourFabric(), ['f9']]),
    };
    const noShapes = { shapes: [], fabrics: ['f1'] }, noFabrics = { shapes: ['sq', 'hst'], fabrics: [] };
    const opened = (library, counts) => ({ message: 'opened', untouched: false, ...library, repairs: repairs(counts) });
    assert.deepEqual(attemptsAt(files, withRepairs(libraryIds)), {
      'shapes {}': opened(noShapes, { shapesRemoved: 1 }),
      "shapes 'x'": opened(noShapes, { shapesRemoved: 1 }),
      'shapes 0': opened(noShapes, { shapesRemoved: 1 }),
      'shapes false': opened(noShapes, { shapesRemoved: 1 }),
      'fabrics 7': opened(noFabrics, { fabricsRemoved: 1 }),
      "fabrics ''": opened(noFabrics, { fabricsRemoved: 1 }),
      'a null shape and a numbered one': opened({ shapes: ['sq', 'hst'], fabrics: ['f1'] }, { shapesRemoved: 2 }),
      'a null fabric and a list as one': opened({ shapes: ['sq', 'hst'], fabrics: ['f1'] }, { fabricsRemoved: 2 }),
    });
    await store().saveNow();
  });

  // A file whose one damaged shape, 'bad', has the given fields, with a piece of it.
  const withBadShape = (fields) =>
    libraryFile([...goodShapes(), { id: 'bad', name: 'Bad', ...fields }], [colourFabric()], [fx.piece({ id: 'bad' }, { id: 'p1', fabricId: 'f1' })]);
  const badShape = () => {
    const shape = S().shapes.find((s) => s.id === 'bad');
    return { shapes: S().shapes.map((s) => s.id), points: shape ? shape.points : null, pieceShapes: S().pieces.map((p) => p.shapeId) };
  };

  storeTest('store: in format 2 a built-in shape builds its outline from its sizes, ignoring any stray stored points without counting a rebuild', async () => {
    await fresh();
    const hst = (points) => withBadShape({ type: 'hst', params: { size: 3 }, points });
    const noPoints = withBadShape({ type: 'hst', params: { size: 3 } });
    const files = {
      'an empty outline': hst([]),
      'two points': hst([[0, 0], [1, 1]]),
      'a number past the range': hst([[0, 0], [1, 'FAR'], [2, 2]]).replace('"FAR"', '1e999'),
      'no points': noPoints,
      'points null': hst(null),
      "points 'x'": hst('x'),
    };
    assert.equal(JSON.parse(files['a number past the range']).shapes[2].points[1][1], Infinity, 'the file really holds 1e999');
    const built = { message: 'opened', untouched: false, shapes: ['sq', 'hst', 'bad'], points: Q.geo.buildShape('hst', { size: 3 }),
      pieceShapes: ['bad'], repairs: repairs({}) };
    assert.deepEqual(attemptsAt(files, withRepairs(badShape)), allAs(files, built));

    // A size that cannot be used is drawn at its default, as the shape dialog does.
    store().importProjectFile(withBadShape({ type: 'square', params: { size: 'big' } }));
    assert.deepEqual(badShape().points, Q.geo.buildShape('square', {}), 'the default size');
    await store().saveNow();
  });

  storeTest('record-checks & format 2: unknown types, counts > 100, or unknown choice angles refuse a v2 file as newer, while Q.recordChecks clamps and rebuilds raw shape records', async () => {
    await fresh();
    const newerMsg = 'This quilt was saved by a newer version of Quilt Designer: reload the page to get the newest version';
    const newerFiles = {
      'star count > 100': withBadShape({ type: 'star', params: { points: 1e6, outer: 3, inner: 1.3 } }),
      'polygon sides > 100': withBadShape({ type: 'polygon', params: { sides: 1e6, side: 2 } }),
      'angleDiamond 90°': withBadShape({ type: 'angleDiamond', params: { side: 2, angle: 90 } }),
      'unknown type blob': withBadShape({ type: 'blob', params: { size: 3 } }),
      'prototype type toString': withBadShape({ type: 'toString', params: {} }),
    };
    const refusedNewer = { message: newerMsg, untouched: true, repairs: NO_REPAIRS };
    assert.deepEqual(attemptsAt(newerFiles, withRepairs(() => ({}))), allAs(newerFiles, refusedNewer));

    // Direct Q.recordChecks.repairLibrary unit verification (used by record checks and offline upgrader)
    const rcCounts = { ...NO_REPAIRS };
    const rcLib = Q.recordChecks.repairLibrary([], [
      { id: 'st', name: 'Star', type: 'star', params: { points: 1e6, outer: 3, inner: 1.3 }, points: null },
      { id: 'ad', name: 'Diamond', type: 'angleDiamond', params: { side: 2, angle: 90 }, points: null },
    ], [], rcCounts);
    assert.equal(rcLib.shapes[0].points.length, 200);
    assert.equal(rcLib.shapes[0].params.points, 100);
    assert.deepEqual(rcLib.shapes[1].params, { side: 2, angle: 60 });
    assert.equal(rcCounts.shapesRebuilt, 2);
    await store().saveNow();
  });

  storeTest('store: a drawn shape with a garbled or missing outline, or a built-in shape with missing/unusable params, is removed and its pieces keep their shape id', async () => {
    await fresh();
    const files = {
      'a drawn shape of two points': withBadShape({ type: 'custom', params: null, points: [[0, 0], [1, 1]] }),
      'a drawn shape with no points': withBadShape({ type: 'custom', params: null }),
      'a built-in type with no sizes': withBadShape({ type: 'square' }),
      'a built-in type with sizes 3': withBadShape({ type: 'square', params: 3 }),
      'a built-in type whose sizes draw a point past the range': withBadShape({ type: 'polygon', params: { sides: 100, side: 1e308 } }),
    };
    const removed = { message: 'opened', untouched: false, shapes: ['sq', 'hst'], points: null, pieceShapes: ['bad'], repairs: repairs({ shapesRemoved: 1 }) };
    assert.deepEqual(attemptsAt(files, withRepairs(badShape)), allAs(files, removed));
    await store().saveNow();
  });

  const zigzag = (count) => Array.from({ length: count }, (_, i) => [i, i % 2]);
  const farRemoved = { message: 'opened', untouched: false, shapes: ['sq', 'hst'], points: null, pieceShapes: ['bad'], repairs: repairs({ shapesRemoved: 1 }) };

  storeTest('store: a drawn shape with a point past 100,000 inches is removed', async () => {
    await fresh();
    const files = { 'a point at 1e17': withBadShape({ type: 'custom', params: null, points: [[0, 0], [1e17, 0], [0, 1]] }) };
    assert.deepEqual(attemptsAt(files, withRepairs(badShape)), allAs(files, farRemoved));
    await store().saveNow();
  });

  storeTest('store: a built-in shape with no outline whose sizes draw a point past 100,000 inches is removed, not rebuilt', async () => {
    await fresh();
    const files = { 'a square of side 1e17': withBadShape({ type: 'square', params: { size: 1e17 } }) };
    assert.deepEqual(attemptsAt(files, withRepairs(badShape)), allAs(files, farRemoved));
    await store().saveNow();
  });

  storeTest('store: a drawn shape of 1,001 points is removed; one of 1,000 opens', async () => {
    await fresh();
    const files = { '1,001 points': withBadShape({ type: 'custom', params: null, points: zigzag(1001) }) };
    assert.deepEqual(attemptsAt(files, withRepairs(badShape)), allAs(files, farRemoved));
    store().importProjectFile(withBadShape({ type: 'custom', params: null, points: zigzag(1000) }));
    assert.deepEqual([badShape().points, store().lastRepairs()], [zigzag(1000), repairs({})]);
    await store().saveNow();
  });

  storeTest('store: an image fabric whose picture cannot be shown, or a fabric of no known kind, opens as a grey solid', async () => {
    await fresh();
    const withFabric = (fabric) =>
      libraryFile(goodShapes(), [colourFabric(), printFabric(), fabric], [fx.piece(sq(), { id: 'p1', fabricId: 'f3' })]);
    const noPicture = printFabric({ id: 'f3', name: 'Gone' });
    delete noPicture.dataUrl;
    const files = {
      'an image with no dataUrl': withFabric(noPicture),
      'dataUrl 7': withFabric(printFabric({ id: 'f3', name: 'Gone', dataUrl: 7 })),
      "dataUrl 'x'": withFabric(printFabric({ id: 'f3', name: 'Gone', dataUrl: 'x' })),
      'svg dataUrl': withFabric(printFabric({ id: 'f3', name: 'Gone', dataUrl: 'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9ImFsZXJ0KDEpIi8+' })),
      'html dataUrl': withFabric(printFabric({ id: 'f3', name: 'Gone', dataUrl: 'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==' })),
      'js dataUrl': withFabric(printFabric({ id: 'f3', name: 'Gone', dataUrl: 'data:application/javascript;base64,YWxlcnQoMSk=' })),
      'non-base64 png': withFabric(printFabric({ id: 'f3', name: 'Gone', dataUrl: 'data:image/png,AAAA' })),
      'empty data:,': withFabric(printFabric({ id: 'f3', name: 'Gone', dataUrl: 'data:,', imgW: 1600, imgH: 0 })),
      'imgW -1': withFabric(printFabric({ id: 'f3', name: 'Gone', imgW: -1 })),
      'imgH -1': withFabric(printFabric({ id: 'f3', name: 'Gone', imgH: -1 })),
      "imgW '5'": withFabric(printFabric({ id: 'f3', name: 'Gone', imgW: '5' })),
      'kind plaid': withFabric({ ...colourFabric(), id: 'f3', name: 'Gone', kind: 'plaid' }),
      'no kind': withFabric({ id: 'f3', name: 'Gone', color: '#123456' }),
    };
    const look = () => ({ fabrics: S().fabrics.map((f) => (f.id === 'f3' ? f : f.id)), pieceFabrics: S().pieces.map((p) => p.fabricId) });
    const grey = { message: 'opened', untouched: false, fabrics: ['f1', 'f2', { id: 'f3', name: 'Gone', kind: 'color', color: '#bdbdbd' }],
      pieceFabrics: ['f3'], repairs: repairs({ picturesLost: 1 }) };
    assert.deepEqual(attemptsAt(files, withRepairs(look)), allAs(files, grey));
    assert.equal(store().fabricAsset(store().fabricById('f3')), null, 'downgraded fabric mints no blob asset');
    await store().saveNow();
  });

  storeTest('store: raster image dataUrls open cleanly and uppercase headers normalize to lowercase', async () => {
    await fresh();
    const b64 = PNG.slice(PNG.indexOf(',') + 1);
    const fabrics = [
      printFabric({ id: 'p1', name: 'PNG', dataUrl: `data:image/png;base64,${b64}` }),
      printFabric({ id: 'p2', name: 'JPEG', dataUrl: `data:image/jpeg;base64,${b64}` }),
      printFabric({ id: 'p3', name: 'WEBP', dataUrl: `data:image/webp;base64,${b64}` }),
      printFabric({ id: 'p4', name: 'GIF', dataUrl: `data:image/gif;base64,${b64}` }),
      printFabric({ id: 'p5', name: 'UPPER', dataUrl: `DATA:IMAGE/PNG;BASE64,${b64}` }),
    ];
    store().importProjectFile(libraryFile(goodShapes(), fabrics));
    assert.deepEqual(store().lastRepairs(), NO_REPAIRS);
    for (const f of fabrics) {
      const opened = store().fabricById(f.id);
      assert.equal(opened.kind, 'image', f.name);
      assert.ok(store().fabricAsset(opened).url.startsWith('blob:'), f.name);
    }
    assert.equal(store().fabricById('p5').dataUrl, `data:image/png;base64,${b64}`, 'header normalized to lowercase');
    await store().saveNow();
  });

  // What opening each print fabric's file leaves its width as, and the repairs counted.
  const widthsOpened = (widths) => {
    const files = Object.fromEntries(Object.entries(widths).map(([what, widthIn]) =>
      [what, libraryFile(goodShapes(), [printFabric({ widthIn })]).replace('"FAR"', '1e999')]));
    const look = () => ({ widthIn: store().fabricById('f2').widthIn });
    return attemptsAt(files, withRepairs(look));
  };
  const openedWith = (widthIn) => ({ message: 'opened', untouched: false, widthIn, repairs: repairs({}) });

  storeTest('store: an image fabric width that is not a number above 0 opens as 6, without a notice', async () => {
    await fresh();
    const unusable = { "'wide'": 'wide', 0: 0, '-3': -3, null: null, 'no width': undefined, '1e999': 'FAR', "''": '' };
    assert.deepEqual(widthsOpened(unusable), allAs(unusable, openedWith(6)));
    await store().saveNow();
  });

  storeTest('store: an image fabric width that is a quoted number opens as that number', async () => {
    await fresh();
    assert.deepEqual(widthsOpened({ "'12.5'": '12.5' }), { "'12.5'": openedWith(12.5) });
    await store().saveNow();
  });

  // guard: a width the drawing can use is kept, with no notice.
  storeTest('store: an image fabric width above 0 opens as it is', async () => {
    await fresh();
    const widths = { 0.25: 0.25, 8: 8, 12.5: 12.5 };
    assert.deepEqual(widthsOpened(widths), Object.fromEntries(Object.keys(widths).map((w) => [w, openedWith(+w)])));
    await store().saveNow();
  });

  storeTest('store: an unreadable id is still refused, and changes nothing, when the rest of the file would be repaired', async () => {
    await fresh();
    const files = {
      'a bad piece id beside a garbled outline': libraryFile([sq(), { ...sq(), id: 'bad', points: null }], [colourFabric()], [fx.piece(sq(), { id: 'p"><x' })]),
      'a bad shape id beside a null fabric': libraryFile([{ ...sq(), id: 'a b' }], [null, colourFabric()]),
      'a bad fabric id beside a list read as empty': libraryFile(0, [{ ...printFabric(), id: '<f2>', dataUrl: 7 }]),
    };
    const refused = { message: UNREADABLE, untouched: true, repairs: NO_REPAIRS };
    assert.deepEqual(attemptsAt(files, withRepairs(() => ({}))), allAs(files, refused));
    await store().saveNow();
  });

  // ---------------------------------------------------------------- a piece entry that is not a piece, and ids used twice

  const withPieces = (pieces) => libraryFile(goodShapes(), [colourFabric()], pieces);
  const piece1 = (overrides = {}) => fx.piece(sq(), { id: 'p1', fabricId: 'f1', ...overrides });
  const refusedAs = (files) => allAs(files, { message: UNREADABLE, untouched: true, repairs: NO_REPAIRS });

  storeTest('store: a null among the pieces refuses the open with the plain message, and changes nothing', async () => {
    await fresh();
    const files = { 'only a null': withPieces([null]), 'a null after a piece': withPieces([piece1(), null]) };
    assert.deepEqual(attemptsAt(files, withRepairs(() => ({}))), refusedAs(files));
    await store().saveNow();
  });

  // guard: an entry of another type has no readable id, so it was refused with this message already.
  storeTest('store: a number, text, true or a list among the pieces is refused with the plain message too', async () => {
    await fresh();
    const files = { 'a number': withPieces([5]), 'text': withPieces(['p1']), 'true': withPieces([true]), 'a list': withPieces([['p1']]) };
    assert.deepEqual(attemptsAt(files, withRepairs(() => ({}))), refusedAs(files));
    await store().saveNow();
  });

  const shapesOpened = () => ({ shapes: S().shapes.map((s) => [s.id, s.points]) });
  const openedShapes = (shapes, counts) => ({ message: 'opened', untouched: false, shapes, repairs: repairs(counts) });
  const fabricsOpened = () => ({ fabrics: S().fabrics });
  const openedFabrics = (fabrics, counts) => ({ message: 'opened', untouched: false, fabrics, repairs: repairs(counts) });

  storeTest('store: a second shape with an id already seen is dropped and counted, so the first is the one drawn', async () => {
    await fresh();
    const first = fx.shape('square', { size: 3 }, 's1'), second = fx.shape('hst', { size: 3 }, 's1');
    const other = fx.shape('square', { size: 5 }, 's2');
    const files = {
      'two shapes with one id': libraryFile([first, second], [colourFabric()], [fx.piece(first, { id: 'p1', fabricId: 'f1' })]),
      'a third, with another shape between': libraryFile([first, other, second, { ...second, name: 'Again' }], [colourFabric()]),
    };
    assert.ok(JSON.stringify(first.points) !== JSON.stringify(second.points), 'the two outlines differ');
    assert.deepEqual(attemptsAt(files, withRepairs(shapesOpened)), {
      'two shapes with one id': openedShapes([['s1', first.points]], { shapesRemoved: 1 }),
      'a third, with another shape between': openedShapes([['s1', first.points], ['s2', other.points]], { shapesRemoved: 2 }),
    });
    await store().saveNow();
  });

  storeTest('store: of shapes with one id, the first that survives its repair is kept and later duplicates are removed', async () => {
    await fresh();
    const good = fx.shape('square', { size: 3 }, 's1');
    const brokenDrawn = { id: 's1', name: 'Broken', type: 'custom', params: null, points: [[0, 0], [1, 1]] };
    const otherTyped = { id: 's1', name: 'Other', type: 'hst', params: { size: 3 } };
    const files = {
      'a good shape, then a duplicate': libraryFile([good, otherTyped], [colourFabric()]),
      'one that cannot be drawn, then a good one': libraryFile([brokenDrawn, good], [colourFabric()]),
      'another valid typed shape, then a good one': libraryFile([otherTyped, good], [colourFabric()]),
    };
    assert.deepEqual(attemptsAt(files, withRepairs(shapesOpened)), {
      'a good shape, then a duplicate': openedShapes([['s1', good.points]], { shapesRemoved: 1 }),
      'one that cannot be drawn, then a good one': openedShapes([['s1', good.points]], { shapesRemoved: 1 }),
      'another valid typed shape, then a good one': openedShapes([['s1', Q.geo.buildShape('hst', { size: 3 })]], { shapesRemoved: 1 }),
    });
    await store().saveNow();
  });

  storeTest('store: a second fabric with an id already seen is dropped and counted, so the first is the one drawn', async () => {
    await fresh();
    const colour = colourFabric(), otherColour = { ...colourFabric(), name: 'Other', color: '#abcdef' }, print = printFabric({ id: 'f1' });
    const files = {
      'two colours': libraryFile(goodShapes(), [colour, otherColour]),
      'a colour, then a picture': libraryFile(goodShapes(), [colour, print]),
      'a picture, then a colour': libraryFile(goodShapes(), [print, colour]),
      'three, with another fabric between': libraryFile(goodShapes(), [colour, printFabric(), otherColour, print]),
    };
    assert.deepEqual(attemptsAt(files, withRepairs(fabricsOpened)), {
      'two colours': openedFabrics([colour], { fabricsRemoved: 1 }),
      'a colour, then a picture': openedFabrics([colour], { fabricsRemoved: 1 }),
      'a picture, then a colour': openedFabrics([print], { fabricsRemoved: 1 }),
      'three, with another fabric between': openedFabrics([colour, printFabric()], { fabricsRemoved: 2 }),
    });
    await store().saveNow();
  });

  // A repeat is counted once, as removed, and nothing else: the opened quilt holds no grey fabric.
  storeTest('store: a repeated fabric whose picture cannot be shown is counted as removed only', async () => {
    await fresh();
    const colour = colourFabric(), noPicture = printFabric({ id: 'f1', dataUrl: 7 });
    const files = { 'a colour, then a picture that cannot be shown': libraryFile(goodShapes(), [colour, noPicture]) };
    assert.deepEqual(attemptsAt(files, withRepairs(fabricsOpened)), {
      'a colour, then a picture that cannot be shown': openedFabrics([colour], { fabricsRemoved: 1 }),
    });
    await store().saveNow();
  });

  // guard: the first fabric of an id is the one kept, grey when its picture cannot be shown.
  storeTest('store: of fabrics with one id, the first is kept, grey when its picture cannot be shown', async () => {
    await fresh();
    const noPicture = printFabric({ id: 'f1', dataUrl: 7 });
    const files = { 'a picture that cannot be shown, then a colour': libraryFile(goodShapes(), [noPicture, colourFabric()]) };
    const grey = { id: 'f1', name: 'Print', kind: 'color', color: '#bdbdbd' };
    assert.deepEqual(attemptsAt(files, withRepairs(fabricsOpened)), {
      'a picture that cannot be shown, then a colour': openedFabrics([grey], { picturesLost: 1, fabricsRemoved: 1 }),
    });
    await store().saveNow();
  });

  // guard: a shape, a fabric and a piece are looked up in their own lists, so one id may be in each.
  storeTest('store: a shape, a fabric and a piece with the same id all stay', async () => {
    await fresh();
    const shape = fx.shape('square', { size: 3 }, 'x');
    store().importProjectFile(libraryFile([shape], [{ ...colourFabric(), id: 'x' }], [fx.piece(shape, { id: 'x', fabricId: 'x' })]));
    assert.deepEqual([S().shapes.map((s) => s.id), S().fabrics.map((f) => f.id), S().pieces.map((p) => p.id), store().lastRepairs()],
      [['x'], ['x'], ['x'], NO_REPAIRS]);
    await store().saveNow();
  });

  storeTest('store: a second piece with an id already seen gets a new id, silently, and keeps its place and fields', async () => {
    await fresh();
    const files = {
      'one id three times': [piece1({ x: 1 }), piece1({ x: 2 }), piece1({ x: 3 })],
      'two ids, the first again': [piece1({ x: 1 }), piece1({ id: 'p2', x: 2 }), piece1({ x: 3 })],
    };
    for (const [what, pieces] of Object.entries(files)) {
      store().importProjectFile(withPieces(pieces));
      const opened = S().pieces;
      const ids = opened.map((p) => p.id);
      assert.deepEqual(opened.map((p) => p.x), [1, 2, 3], `${what}: the pieces keep their order`);
      assert.deepEqual([ids[0], new Set(ids).size, opened.every((p) => p.shapeId === 'sq' && p.fabricId === 'f1')], ['p1', 3, true], `${what}: three ids, the first kept`);
      assert.deepEqual(store().lastRepairs(), repairs({}), `${what}: nothing is counted`);
      if (what === 'two ids, the first again') assert.equal(ids[1], 'p2', 'the other piece keeps its id');
      await store().saveNow();
      await store().load();
      assert.deepEqual([S().pieces.map((p) => p.id), store().lastRepairs()], [ids, NO_REPAIRS], `${what}: the new ids are read back as they are`);
    }
  });

  storeTest('store: the new id of a repeated piece is not one that another piece in the file holds', async () => {
    await fresh();
    const realRandom = Math.random, realNow = Date.now;
    try {
      // The first two draws make the id the app would give; the third makes another.
      const draws = [0.5, 0.5, 0.25];
      let drawn = 0;
      Math.random = () => draws[Math.min(drawn++, draws.length - 1)];
      Date.now = () => 1e12;
      const clash = store().uid('pc');
      drawn = 0;
      store().importProjectFile(withPieces([piece1({ x: 1 }), piece1({ x: 2 }), piece1({ id: clash, x: 3 })]));
    } finally {
      Math.random = realRandom;
      Date.now = realNow;
    }
    const ids = S().pieces.map((p) => p.id);
    assert.deepEqual([S().pieces.map((p) => p.x), ids[0], ids[2] === ids[1], new Set(ids).size], [[1, 2, 3], 'p1', false, 3]);
    await store().saveNow();
  });

  storeTest('store: a stored quilt with a piece id used twice opens with new ids, silently', async () => {
    await saveQuilt();
    const { project } = await stored();
    const [first] = project.layout.centre.pieces;
    await putRecord({ ...withCentrePieces(project, [first, { ...first, x: 7 }]), order: [first.id, first.id] });
    try {
      await store().load();
      const ids = S().pieces.map((p) => p.id);
      assert.deepEqual([S().pieces.length, new Set(ids).size, ids[0] === first.id], [2, 2, true], 'two pieces, two ids, the first kept');
      assert.deepEqual([store().lastRepairs(), store().saveStatus()], [NO_REPAIRS, { ok: true }]);
    } finally {
      await fresh();
    }
  });

  storeTest('store: a stored quilt with a shape id used twice opens with the first, is written back, and opens clean next time', async () => {
    await saveQuilt();
    const { project } = await stored();
    const [first, second] = [project.shapes.find((s) => s.type === 'square'), project.shapes.find((s) => s.type === 'hst')];
    await putRecord({ ...project, shapes: [...project.shapes, { ...second, id: first.id }] });
    try {
      await store().load();
      const opened = { shapes: S().shapes.map((s) => s.id), points: S().shapes.find((s) => s.id === first.id).points, repairs: store().lastRepairs() };
      await store().saveNow();
      const written = (await stored()).project.shapes.map((s) => s.id);
      await store().load();
      assert.deepEqual(opened, { shapes: project.shapes.map((s) => s.id), points: Q.geo.buildShape('square', first.params), repairs: repairs({ shapesRemoved: 1 }) });
      assert.deepEqual(written, project.shapes.map((s) => s.id), 'the repeated shape is gone from storage');
      assert.deepEqual(store().lastRepairs(), NO_REPAIRS, 'the next load repairs nothing');
    } finally {
      await fresh();
    }
  });

  storeTest('store: a stored v2 quilt with a broken drawn shape or missing image fabric opens repaired, is written back, and opens clean next time', async () => {
    await saveQuilt();
    const { project } = await stored();
    await putRecord({
      ...project,
      shapes: [...project.shapes, { id: 'drawn', name: 'Drawn', type: 'custom', params: null, points: [[0, 0], [1, 1]] }],
      fabricOrder: [...(project.fabricOrder || []), 'gone'],
    });
    await putFabricRecord({ id: 'gone', name: 'Gone', kind: 'image', widthIn: 8, imgW: 1, imgH: 1 });
    try {
      const wroteBefore = memory.connections.map((c) => c.wrote.length);
      await store().load();
      const opened = { name: S().name, status: store().saveStatus(), repairs: store().lastRepairs() };
      const written = await stored();
      const loadWrote = memory.connections.flatMap((c, i) => c.wrote.slice(wroteBefore[i] || 0));
      await store().load();
      assert.deepEqual(opened, { name: 'Saved quilt', status: { ok: true }, repairs: repairs({ shapesRemoved: 1, picturesLost: 1 }) });
      assert.ok(!written.project.shapes.some((s) => s.id === 'drawn'), 'the removed shape is gone from storage');
      assert.deepEqual(written.fabrics.find((f) => f.id === 'gone'), { id: 'gone', name: 'Gone', kind: 'color', color: '#bdbdbd' }, 'the fabric record is stored solid');
      assert.deepEqual(loadWrote, ['kv', 'fabrics'], 'one transaction writes the record and the library back');
      assert.deepEqual([store().lastRepairs(), store().saveStatus()], [NO_REPAIRS, { ok: true }], 'the next load repairs nothing');
    } finally {
      await fresh();
    }
  });

  storeTest('store: files the app writes still open, and report no repairs', async () => {
    await fresh();
    Q.quiltEdits.applyChange(Q.quiltEdits.addShape(S(), fx.custom([[0, 0], [4, 0], [2, 3]], 'Drawn', 'drawn'), store().uid));
    store().addFabric({ name: 'Plain', kind: 'color', color: '#123456' });
    store().addFabric({ name: 'Print', kind: 'image', widthIn: 8, dataUrl: PNG, imgW: 1, imgH: 1 });
    // A picture 4000 px wide and 1 px high, as loadImageFile stores it (clamped to at least 1 px high).
    store().addFabric({ name: 'Thin print', kind: 'image', widthIn: 8, dataUrl: PNG, imgW: 1600, imgH: 1 });
    const written = store().exportProjectFile();
    const library = JSON.stringify([S().shapes, S().fabrics]);
    await fresh();
    store().importProjectFile(written);
    assert.equal(JSON.stringify([S().shapes, S().fabrics]), library, 'every default shape, the drawn one and every kind of fabric');
    assert.deepEqual(store().lastRepairs(), NO_REPAIRS, 'the file opened with no repairs');
    await store().saveNow();
    await store().load();
    assert.equal(JSON.stringify([S().shapes, S().fabrics]), library, 'the same library, read back from storage');
    assert.equal(store().saveStatus().ok, true, 'the stored quilt opened');
    assert.deepEqual(store().lastRepairs(), NO_REPAIRS, 'the stored quilt opened with no repairs');

    const bare = (extra) => JSON.stringify({ app: 'quilt-designer', version: 2, name: 'Bare', quilt: {}, blocks: [], layout: { centre: { width: 36, height: 36, pieces: [], grids: [] }, borders: [] }, order: [], ...extra });
    for (const [what, text] of [['no shapes or fabrics key', bare({})], ['both null', bare({ shapes: null, fabrics: null })]]) {
      store().importProjectFile(text);
      assert.deepEqual([S().shapes, S().fabrics, store().lastRepairs()], [[], [], NO_REPAIRS], `${what}: empty lists, no repairs`);
    }
    await store().saveNow();
  });

  // ---------------------------------------------------------------- a quilt's name that is not text
  const NOT_NAMES = [5, 0, true, {}, ['Star'], null, '', '   '];
  const namedFile = (fields) => JSON.stringify({ app: 'quilt-designer', version: 2, quilt: {}, shapes: [], fabrics: [], blocks: [], layout: { centre: { width: 40, height: 40, pieces: [], grids: [] }, borders: [] }, order: [], ...fields });

  storeTest('store: a quilt file whose name is not text, or is blank, opens as Untitled quilt', async () => {
    await fresh();
    for (const name of NOT_NAMES) {
      store().importProjectFile(namedFile({ name }));
      assert.equal(S().name, 'Untitled quilt', `name ${JSON.stringify(name)}`);
      assert.deepEqual(store().lastRepairs(), NO_REPAIRS, `name ${JSON.stringify(name)}: no repair counted`);
    }
    store().importProjectFile(namedFile({}));
    assert.equal(S().name, 'Untitled quilt', 'no name');
    await store().saveNow();
  });

  storeTest('store: a quilt file keeps a name that is text as the file has it', async () => { // guard
    await fresh();
    for (const name of ['Star quilt', ' Star ', '5']) {
      store().importProjectFile(namedFile({ name }));
      assert.equal(S().name, name);
    }
    await store().saveNow();
  });

  storeTest('store: a saved quilt whose name is not text, or is blank, opens as Untitled quilt and saves under it', async () => {
    await saveQuilt();
    const { project } = await stored();
    try {
      for (const name of NOT_NAMES) {
        await putRecord({ ...project, name });
        await store().load();
        assert.equal(S().name, 'Untitled quilt', `name ${JSON.stringify(name)}`);
        assert.equal(JSON.parse(store().exportProjectFile()).name, 'Untitled quilt', `name ${JSON.stringify(name)}: the file written`);
      }
      await putRecord({ ...project, name: 'Star quilt' });
      await store().load();
      assert.equal(S().name, 'Star quilt');
    } finally {
      await fresh();
    }
  });

  // ---------------------------------------------------------------- the library a first visit starts with
  test('store: the default library holds a diamond at each angle, the half and quarter diamond and the half hexagon', () => {
    assert.deepEqual(store().defaultShapes().map((s) => [s.name, s.type, s.params]), [
      ['Square', 'square', { size: 3 }],
      ['Rectangle', 'rectangle', { w: 6, h: 3 }],
      ['Half-square triangle', 'hst', { size: 3 }],
      ['Quarter-square triangle', 'qst', { size: 6 }],
      ['Flying geese', 'isoTriangle', { w: 6, h: 3 }],
      ['Equilateral triangle', 'equilateral', { size: 4 }],
      ['60° diamond', 'angleDiamond', { side: 2, angle: 60 }],
      ['45° diamond', 'angleDiamond', { side: 2, angle: 45 }],
      ['30° diamond', 'angleDiamond', { side: 2, angle: 30 }],
      ['Half diamond', 'halfDiamond', { side: 2 }],
      ['Quarter diamond', 'quarterDiamond', { side: 2 }],
      ['Hexagon', 'hexagon', { side: 2 }],
      ['Half hexagon', 'halfHexagon', { side: 2 }],
      ['Parallelogram', 'parallelogram', { w: 4, h: 2, slant: 2 }],
      ['Quarter circle', 'quarterCircle', { r: 3 }],
      ["Drunkard's path", 'drunkardsPath', { size: 3, r: 2 }],
      ['Octagon', 'octagon', { side: 1.25 }],
    ]);
  });
  test('store: the default library\'s 60° diamond is set by side and angle', () => {
    const diamond = store().defaultShapes().find((s) => s.name === '60° diamond');
    assert.equal(diamond.type, 'angleDiamond');
    assert.deepEqual(diamond.params, { side: 2, angle: 60 });
    assert.deepEqual(diamond.points, [[1, 0], [2, 1.7321], [1, 3.4641], [0, 1.7321]]);
  });

  // ---------------------------------------------------------------- the starting shapes a saved quilt from before v0.4.0 gains
  const NEW_FIVE = ['45° diamond', '30° diamond', 'Half diamond', 'Quarter diamond', 'Half hexagon'];
  // The twelve starting shapes as v0.3.0 stored them; its 60° diamond was set by width and height, with today's outline.
  const OLD_LIBRARY = [
    ['Square', 'square', { size: 3 }],
    ['Rectangle', 'rectangle', { w: 6, h: 3 }],
    ['Half-square triangle', 'hst', { size: 3 }],
    ['Quarter-square triangle', 'qst', { size: 6 }],
    ['Flying geese', 'isoTriangle', { w: 6, h: 3 }],
    ['Equilateral triangle', 'equilateral', { size: 4 }],
    ['60° diamond', 'diamond', { w: 2, h: 3.4641 }],
    ['Hexagon', 'hexagon', { side: 2 }],
    ['Parallelogram', 'parallelogram', { w: 4, h: 2, slant: 2 }],
    ['Quarter circle', 'quarterCircle', { r: 3 }],
    ["Drunkard's path", 'drunkardsPath', { size: 3, r: 2 }],
    ['Octagon', 'octagon', { side: 1.25 }],
  ].map(([name, type, params], i) => ({ id: `old${i + 1}`, name, type, params, points: Q.geo.buildShape(type, params) }));
  const shapeNames = (shapes) => shapes.map((s) => s.name);
  // Library shapes as a record holds them: a typed shape by its sizes alone, a custom one with its points.
  const asStored = (shapes) => shapes.map(({ points, ...shape }) => (shape.type === 'custom' ? { ...shape, points } : shape));

  // Replaces the saved quilt's record with one holding `shapes` at the starting level `starterLevel`, or at none, as a
  // release before the levels wrote it, when it is left out.
  async function putSavedLibrary(shapes, starterLevel) {
    const { project } = await saveQuilt();
    const record = { ...project, shapes, starterLevel };
    if (starterLevel === undefined) delete record.starterLevel;
    await putRecord(record);
  }

  // What the database holds after `loading`, and the stores it wrote to, in the order it wrote them.
  async function storesWrittenBy(loading) {
    const wroteBefore = memory.connections.map((c) => c.wrote.length);
    await loading();
    const written = await stored();
    return { written, wrote: memory.connections.flatMap((c, i) => c.wrote.slice(wroteBefore[i] || 0)) };
  }

  storeTest('store: a saved quilt from before the new starting shapes gains them at the end, once', async () => {
    await putSavedLibrary(OLD_LIBRARY);
    try {
      await store().load();
      const starting = new Map(store().defaultShapes().map((s) => [s.name, s]));
      const added = S().shapes.slice(12);
      assert.equal(S().shapes.length, 17, 'seventeen shapes');
      assert.deepEqual(S().shapes.slice(0, 12).map((s) => s.id), OLD_LIBRARY.map((s) => s.id), 'the record\'s own shapes first, in order');
      assert.deepEqual(shapeNames(added), NEW_FIVE, 'the five new ones at the end');
      assert.deepEqual(added.map((s) => [s.type, s.params, s.points]), NEW_FIVE.map((name) => {
        const s = starting.get(name);
        return [s.type, s.params, s.points];
      }), 'each as the starting library holds it');
      assert.equal(new Set(S().shapes.map((s) => s.id)).size, 17, 'each with an id of its own');
      assert.deepEqual([store().lastShapesAdded(), store().lastRepairs()], [5, NO_REPAIRS]);
      // No saveNow() here: the record must hold what load() itself wrote back.
      const { project } = await stored();
      assert.deepEqual(project.shapes, asStored(S().shapes), 'the stored record holds the same seventeen');
      assert.equal(project.starterLevel, 1, 'the stored record is at the current level');
    } finally {
      await fresh();
    }
  });

  storeTest('store: the top-up happens once', async () => {
    await putSavedLibrary(OLD_LIBRARY);
    try {
      await store().load();
      // load()'s write-back commits on a timer. stored() opens a new connection, which lands on a later timer, after
      // that commit, so it reads the written record and the next load opens what the first one wrote.
      assert.equal((await stored()).project.starterLevel, 1, 'the first load wrote the record back');
      await store().load();
      assert.deepEqual([S().shapes.length, store().lastShapesAdded()], [17, 0]);
    } finally {
      await fresh();
    }
  });

  storeTest('store: a starting shape deleted after the top-up stays deleted', async () => {
    await putSavedLibrary(OLD_LIBRARY);
    try {
      await store().load();
      const thirty = S().shapes.find((s) => s.name === '30° diamond');
      assert.ok(Q.quiltEdits.applyChange(Q.quiltEdits.removeShape(S(), thirty.id)).applied, 'the shape is removed');
      await store().saveNow();
      await store().load();
      assert.deepEqual([S().shapes.length, shapeNames(S().shapes).includes('30° diamond'), store().lastShapesAdded()], [16, false, 0]);
    } finally {
      await fresh();
    }
  });

  storeTest('store: a library that already holds an outline does not gain it again', async () => {
    const H = Q.geo.buildShape('halfHexagon', { side: 2 });
    const [a, b, c, d] = H;
    const drawn = (points, name) => ({ id: 'mine', name, type: 'custom', params: null, points });
    try {
      for (const [what, points] of [['as built', H], ['from the third corner, the other way round', [c, b, a, d]]]) {
        await putSavedLibrary([...OLD_LIBRARY, drawn(points, 'My half hex')]);
        await store().load();
        const names = shapeNames(S().shapes);
        assert.deepEqual([store().lastShapesAdded(), names.includes('Half hexagon'), S().shapes.length], [4, false, 17], what);
      }
      await putSavedLibrary([...OLD_LIBRARY, drawn(Q.geo.buildShape('square', { size: 2 }), 'Half diamond')]);
      await store().load();
      const halfDiamonds = shapeNames(S().shapes).filter((name) => name === 'Half diamond');
      assert.deepEqual([store().lastShapesAdded(), halfDiamonds.length], [5, 2], 'a name alone does not stop the starting shape');
    } finally {
      await fresh();
    }
  });

  storeTest('store: a library from v0.4.0 with no level gains nothing and is marked, without rewriting the fabrics', async () => {
    const library = store().defaultShapes();
    await putSavedLibrary(library);
    try {
      const { written, wrote } = await storesWrittenBy(() => store().load());
      assert.deepEqual(S().shapes.map((s) => s.id), library.map((s) => s.id), 'the same seventeen, in order');
      assert.equal(store().lastShapesAdded(), 0);
      assert.equal(written.project.starterLevel, 1, 'the stored record is marked');
      assert.deepEqual(wrote, ['kv'], 'load() wrote the record alone');
    } finally {
      await fresh();
    }
  });

  storeTest('store: a saved quilt already at the current level gains nothing', async () => {
    const square = fx.shape('square', { size: 3 }, 'sq');
    try {
      for (const level of [1, 7]) {
        await putSavedLibrary([square], level);
        await store().load();
        assert.deepEqual([S().shapes.length, store().lastShapesAdded()], [1, 0], `level ${level}`);
      }
      assert.equal((await stored()).project.starterLevel, 7, 'a later level is not written back');
      for (const level of ['1', -1, 1.5, null]) {
        await putSavedLibrary(OLD_LIBRARY, level);
        await store().load();
        assert.equal(store().lastShapesAdded(), 5, `level ${JSON.stringify(level)} reads as 0`);
      }
    } finally {
      await fresh();
    }
  });

  storeTest('store: a quilt file opens with its own library and is saved at the current level', async () => {
    await putSavedLibrary(OLD_LIBRARY);
    try {
      await store().load();
      assert.equal(store().lastShapesAdded(), 5, 'the saved quilt open before the file gained five');
      store().importProjectFile(JSON.stringify(fx.v2File({ name: 'Old file', quilt: {}, shapes: OLD_LIBRARY, fabrics: [], pieces: [] })));
      assert.deepEqual([S().shapes.length, store().lastShapesAdded()], [12, 0], 'the file\'s own twelve');
      await store().saveNow();
      assert.equal((await stored()).project.starterLevel, 1, 'saved at the current level');
      await store().load();
      assert.deepEqual([S().shapes.length, store().lastShapesAdded()], [12, 0], 'still twelve after a load');
      // Guard: the file format is unchanged.
      assert.ok(!Object.prototype.hasOwnProperty.call(JSON.parse(store().exportProjectFile()), 'starterLevel'), 'a quilt file holds no level');
    } finally {
      await fresh();
    }
  });

  storeTest('store: a repair and a top-up are written back together', async () => {
    const { project } = await saveQuilt();
    const brokenDrawn = { id: 'bad_drawn', name: 'Bad', type: 'custom', params: null, points: [[0, 0], [1, 1]] };
    const record = { ...project, shapes: [...asStored(OLD_LIBRARY), brokenDrawn] };
    delete record.starterLevel;
    await putRecord(record);
    try {
      const { written, wrote } = await storesWrittenBy(() => store().load());
      assert.deepEqual([store().lastRepairs(), store().lastShapesAdded()], [repairs({ shapesRemoved: 1 }), 5]);
      const { shapes, starterLevel } = written.project;
      assert.equal(shapes.some((s) => s.id === 'bad_drawn'), false);
      assert.deepEqual([shapeNames(shapes.slice(12)), starterLevel], [NEW_FIVE, 1], 'the five new ones and the level are stored');
      assert.deepEqual(wrote, ['kv', 'fabrics'], 'one transaction writes the record and the library back');
    } finally {
      await fresh();
    }
  });

  // Guard: a first visit's library already holds every starting shape.
  storeTest('store: a new quilt starts with all the starting shapes and nothing to add', async () => {
    await putSavedLibrary(OLD_LIBRARY);
    await store().load();
    await fresh();
    assert.deepEqual([S().shapes.length, store().lastShapesAdded()], [17, 0]);
    assert.equal((await stored()).project.starterLevel, 1, 'the stored record is at the current level');
    const [first, second] = [store().defaultShapes(), store().defaultShapes()];
    assert.ok(first.every((shape, i) => shape.params !== second[i].params), 'two libraries share no sizes object');
  });

  // The sewing choice (D1.2)
  // How the guide makes triangles, by kind (Q.cutPlan.sewingRules). The quilt holds only the choices that are not a kind's
  // default, and no sewing at all while none is.
  const SEWN = { triangles: 'sew', flyingGeese: 'stitchAndFlip' };
  const holdsSewing = () => Object.prototype.hasOwnProperty.call(S().quilt, 'sewing');
  const sewingFile = (sewing) => '{"app":"quilt-designer","version":2,"name":"File","quilt":{"sewing":' + sewing + '},"shapes":[],"fabrics":[],"blocks":[],"layout":{"centre":{"width":40,"height":40,"pieces":[],"grids":[]},"borders":[]},"order":[]}';
  // A quilt as v0.5.0 writes it: v0.4.2's, and the three fields of the guide's state.
  const V050_QUILT = { ...V042_QUILT, bindingFabricId: 'fab1', onHand: { fab1: { amount: 2, unit: 'yard' } }, cutDone: TICKS };

  storeTest('guide state: sewing is kept with the quilt, out of undo, through a quilt file and back', async () => {
    await fresh();
    store().setLocked(true);
    const emits = recordEmits();
    store().setGuideState({ sewing: SEWN });
    emits.stop();
    store().setLocked(false);
    assert.deepEqual([S().quilt.sewing, emits.reasons], [SEWN, ['cutting']], 'set while locked; nothing else');
    assert.ok(S().quilt.sewing !== SEWN, 'the quilt holds its own copy');
    assert.equal(store().canUndo(), false, 'no undo step');
    addPiece(null);
    store().undo();
    assert.deepEqual(S().quilt.sewing, SEWN, 'an undo keeps it');
    store().redo();
    assert.deepEqual(S().quilt.sewing, SEWN, 'a redo keeps it');
    const written = store().exportProjectFile();
    assert.deepEqual(JSON.parse(written).quilt.sewing, SEWN, 'the quilt file holds it');
    store().newProject(true);
    assert.equal(holdsSewing(), false, 'New quilt clears it');
    store().importProjectFile(written);
    assert.deepEqual([S().quilt.sewing, store().lastRepairs()], [SEWN, NO_REPAIRS], 'the file opens with it');
    await store().saveNow();
    await store().load();
    assert.deepEqual([S().quilt.sewing, store().lastRepairs()], [SEWN, NO_REPAIRS], 'the saved quilt opens with it');
  });

  storeTest('guide state: a sewing choice at its defaults removes the key', async () => {
    await fresh();
    const held = (sewing) => { store().setGuideState({ sewing: SEWN }); store().setGuideState({ sewing }); return holdsSewing() ? S().quilt.sewing : undefined; };
    assert.equal(held({ triangles: 'cut' }), undefined, 'one choice, at its default');
    assert.equal(held({ triangles: 'cut', triangleSquares: 'twoAtATime', flyingGeese: 'fourAtATime' }), undefined, 'every choice at its default');
    for (const [what, empty] of [['{}', {}], ['null', null], ['undefined', undefined], ["''", '']]) assert.equal(held(empty), undefined, what);
    assert.deepEqual(held({ triangles: 'cut', flyingGeese: 'stitchAndFlip' }), { flyingGeese: 'stitchAndFlip' }, 'the default is dropped, the rest kept');
    assert.deepEqual(held({ triangles: 'sewAndTrim', triangleSquares: 'eightAtATime', flyingGeese: 'stitchAndFlip' }),
      { triangles: 'sewAndTrim', triangleSquares: 'eightAtATime', flyingGeese: 'stitchAndFlip' }, 'all three kept');
    store().setGuideState({ bindingFabricId: 'fab1' });
    assert.deepEqual(S().quilt.sewing, { triangles: 'sewAndTrim', triangleSquares: 'eightAtATime', flyingGeese: 'stitchAndFlip' }, 'a key not named is left alone');
    await store().saveNow();
  });

  storeTest('guide state: setGuideState writes only the choices the rules list', async () => {
    await fresh();
    store().setGuideState({ sewing: { triangles: 'sew', triangleSquares: 'nine', extra: 1, constructor: 'x' } });
    assert.deepEqual(S().quilt.sewing, { triangles: 'sew' });
    store().setGuideState({ sewing: ['sew'] });
    assert.equal(holdsSewing(), false, 'an array is no choice');
    await store().saveNow();
  });

  storeTest('repair: sewing keeps known choices and drops the rest, with no repair counted', async () => {
    const opened = (sewing) => { store().importProjectFile(sewingFile(sewing)); return [holdsSewing() ? S().quilt.sewing : undefined, store().lastRepairs()]; };
    await fresh();
    assert.deepEqual(opened('{"triangles":"sew","triangleSquares":"nine","flyingGeese":"fourAtATime","extra":1}'), [{ triangles: 'sew' }, NO_REPAIRS], 'known choices kept, the rest dropped');
    assert.deepEqual(opened('{"flyingGeese":"stitchAndFlip","triangles":"sewAndTrim"}'), [{ triangles: 'sewAndTrim', flyingGeese: 'stitchAndFlip' }, NO_REPAIRS], 'kept in the order of the rules');
    for (const value of ['"sew"', '[]', '["sew"]', '5', 'true', 'null', '{}', '{"constructor":"x"}', '{"__proto__":{"triangles":"sew"}}', '{"prototype":"sew"}']) {
      assert.deepEqual(opened(value), [undefined, NO_REPAIRS], 'sewing ' + value);
    }
    for (const value of ['"cut"', '"boil"', '1', 'null', 'true', '["sew"]', '{"sew":1}', '"eightAtATime"', '"constructor"']) {
      assert.deepEqual(opened('{"triangles":' + value + ',"flyingGeese":"stitchAndFlip"}'), [{ flyingGeese: 'stitchAndFlip' }, NO_REPAIRS], 'triangles ' + value);
      assert.deepEqual(opened('{"triangles":' + value + '}'), [undefined, NO_REPAIRS], 'left empty: triangles ' + value);
    }
    // JSON.parse makes "__proto__" an own key, as a hostile file would hold it.
    const [kept] = opened('{"__proto__":{"triangles":"sew"},"flyingGeese":"stitchAndFlip"}');
    assert.deepEqual([kept, Object.getPrototypeOf(kept), kept.triangles], [{ flyingGeese: 'stitchAndFlip' }, Object.prototype, undefined], 'the cleaned choice\'s prototype');
    const many = JSON.stringify(Object.fromEntries(Array.from({ length: 100000 }, (_, i) => ['kind' + i, 'sew'])));
    assert.deepEqual(opened(many), [undefined, NO_REPAIRS], '100,000 keys of no kind');
    const { project } = await saveQuilt();
    try {
      await putRecord({ ...project, quilt: { ...project.quilt, sewing: { triangles: 'boil', flyingGeese: 'stitchAndFlip' } } });
      await store().load();
      assert.deepEqual([S().quilt.sewing, store().lastRepairs()], [{ flyingGeese: 'stitchAndFlip' }, NO_REPAIRS], 'saved');
      await putRecord({ ...project, quilt: { ...project.quilt, sewing: 'sew' } });
      await store().load();
      assert.deepEqual([holdsSewing(), store().lastRepairs()], [false, NO_REPAIRS], 'saved, not an object');
    } finally {
      await fresh();
    }
  });

  storeTest('guide state: New quilt removes the sewing choice', async () => {
    await fresh();
    for (const keepLibrary of [true, false]) {
      store().setGuideState({ sewing: SEWN });
      assert.equal(holdsSewing(), true, 'held first');
      store().newProject(keepLibrary);
      assert.equal(holdsSewing(), false, 'New quilt, library kept: ' + keepLibrary);
    }
    await store().saveNow();
    assert.equal('sewing' in (await stored()).project.quilt, false, 'the saved quilt holds none');
  });

  // Guard: v0.5.0 wrote the three fields of the guide's state and no sewing, and opening its quilt here must add none.
  storeTest('guide state: a v0.5.0 quilt gains no sewing key on open, file or saved', async () => {
    await fresh();
    store().importProjectFile(projectFile(V050_QUILT));
    assert.deepEqual([quiltKeys(S().quilt), store().lastRepairs()], [quiltKeys(V050_QUILT), NO_REPAIRS], 'file');
    assert.deepEqual(quiltKeys(JSON.parse(store().exportProjectFile()).quilt), fileQuiltKeys(V050_QUILT), 'the file written');
    const { project } = await saveQuilt();
    try {
      await putRecord({ ...project, quilt: { ...V050_QUILT } });
      await store().load();
      assert.deepEqual([quiltKeys(S().quilt), store().lastRepairs()], [quiltKeys(V050_QUILT), NO_REPAIRS], 'saved');
    } finally {
      await fresh();
    }
  });

  // One at a time (after D3c): a third value of triangleSquares, kept as the other two are.
  storeTest('guide state: one at a time is kept on write, through a quilt file and a saved quilt, with no repair counted', async () => {
    const ONE = { triangles: 'sew', triangleSquares: 'oneAtATime' };
    await fresh();
    store().setGuideState({ sewing: ONE });
    assert.deepEqual(S().quilt.sewing, ONE, 'written');
    assert.deepEqual(JSON.parse(store().exportProjectFile()).quilt.sewing, ONE, 'the quilt file written holds it');
    store().newProject(true);
    store().importProjectFile(sewingFile(JSON.stringify(ONE)));
    assert.deepEqual([S().quilt.sewing, store().lastRepairs()], [ONE, NO_REPAIRS], 'a quilt file holding it');
    const { project } = await saveQuilt();
    try {
      await putRecord({ ...project, quilt: { ...project.quilt, sewing: { triangleSquares: 'oneAtATime' } } });
      await store().load();
      assert.deepEqual([S().quilt.sewing, store().lastRepairs()], [{ triangleSquares: 'oneAtATime' }, NO_REPAIRS], 'a saved quilt holding it, cutting first');
    } finally {
      await fresh();
    }
  });

  // ---------------------------------------------------------------- linked blocks in Format 2
  const linkedPieces = (pieces) => pieces.filter((p) => Object.prototype.hasOwnProperty.call(p, 'block'));
  const linkedFileGrid = () => ({ across: 3, down: 4, block: 'blk_9p', arrangement: 'straight',
    ids: fx.many(12, (k) => Object.fromEntries(fx.many(9, (i) => ['p' + (i + 1), `pc_${k + 1}_p${i + 1}`]))) });
  const gridOfFile = ({ across, down, block, arrangement, cells }) => ({ across, down, block, arrangement, ids: cells.map((cell) => cell.ids) });
  const linkedFileDefinition = () => JSON.parse(fx.linkedFile()).blocks[0];

  storeTest('blocks file: opens a format 2 linked grid, counts no repair, and saves it back', async () => {
    await fresh();
    store().importProjectFile(fx.linkedFile());
    assert.deepEqual([linkedPieces(S().pieces).length, store().lastRepairs()], [108, NO_REPAIRS], 'opened cleanly');
    const written = JSON.parse(store().exportProjectFile());
    assert.deepEqual([written.blocks.length, written.blocks[0].parts.length, written.layout.centre.grids.length, written.layout.centre.pieces.length],
      [1, 9, 1, 0], 'the file written');
    assert.deepEqual(written.blocks, [linkedFileDefinition()]);
    assert.deepEqual(gridOfFile(written.layout.centre.grids[0]), linkedFileGrid());
    await store().saveNow();
  });

  storeTest('blocks file: a saved quilt with blocks reloads with them', async () => {
    await fresh();
    store().importProjectFile(fx.linkedFile());
    await store().saveNow();
    await store().load();
    assert.deepEqual([S().blocks, gridOfFile(S().layout.centre.grids[0]), linkedPieces(S().pieces).length, store().lastRepairs()],
      [[linkedFileDefinition()], linkedFileGrid(), 108, NO_REPAIRS]);
  });

  storeTest('blocks file: a quilt with no blocks gains no blocks key and no piece gains a block, file or saved', async () => {
    const FILES = {
      'v0.4.2 settings': projectFile(V042_QUILT),
      'v0.5.0 settings': projectFile(V050_QUILT),
      'plain nine-patch': fx.plainFile(),
    };
    const blockFieldsOf = (quilt, tree, pieces) =>
      [Object.prototype.hasOwnProperty.call(quilt, 'blocks') || tree.blocks.length > 0 || tree.layout.centre.grids.length > 0, linkedPieces(pieces).length];
    for (const [what, text] of Object.entries(FILES)) {
      await fresh();
      store().importProjectFile(text);
      assert.ok(S().pieces.length || what !== 'plain nine-patch', 'the plain file has pieces');
      assert.deepEqual([...blockFieldsOf(S().quilt, S(), S().pieces), store().lastRepairs()], [false, 0, NO_REPAIRS], what + ': file');
      const written = JSON.parse(store().exportProjectFile());
      assert.deepEqual(blockFieldsOf(written.quilt, written, written.layout.centre.pieces), [false, 0], what + ': the file written');
      await store().saveNow();
      await store().load();
      assert.deepEqual([...blockFieldsOf(S().quilt, S(), S().pieces), store().lastRepairs()], [false, 0, NO_REPAIRS], what + ': saved');
    }
    await fresh();
  });

  storeTest('blocks file: in format 2, a part on a shape the open removes drops the part and its emptied definition and grid', async () => {
    await fresh();
    const noOutline = (data) => { data.shapes[0] = { id: 'shp_sq3', name: 'Square 3', type: 'custom', params: null }; };
    store().importProjectFile(fx.linkedFile(noOutline));
    assert.deepEqual([S().shapes.length, S().blocks.length, S().layout.centre.grids.length, S().pieces.length], [0, 0, 0, 0]);
    assert.equal(store().lastRepairs().shapesRemoved, 1);
    assert.equal(store().lastRepairs().blockPiecesRemoved, 9);
    assert.equal(store().lastRepairs().blockGridsRemoved, 1);
    await store().saveNow();
  });

  // Guard: the count of pieces unlinked stays at 0 for a quilt with no blocks.
  storeTest('blocks file: a v0.4.2 file counts no repair', async () => {
    await fresh();
    store().importProjectFile(projectFile(V042_QUILT));
    assert.deepEqual(store().lastRepairs(), NO_REPAIRS);
    await store().saveNow();
  });

  // ---------------------------------------------------------------- format 2: the store on the tree (task 1.5)
  const NEWER = 'This quilt was saved by a newer version of Quilt Designer: reload the page to get the newest version';
  const storedTree = () => ({ blocks: S().blocks, layout: S().layout, order: S().order });
  const withoutOrigins = (pieces) => pieces.map(({ origin, ...piece }) => piece);
  // Whether `write` throws a TypeError, as a write to a frozen object does in strict code.
  function throwsTypeError(write) {
    try {
      write();
      return false;
    } catch (error) {
      return error instanceof TypeError;
    }
  }

  storeTest('format 1 removal: importProjectFile refuses Format 1 .quilt files with Q.store.FORMAT_1_FILE, and load() holds writes on legacy v1 IDB records', async () => {
    await fresh();
    S().name = 'Open v2 quilt';
    for (const v1Obj of [
      { app: 'quilt-designer', version: 1, name: 'Old v1', quilt: { width: 36, height: 36 }, shapes: [], fabrics: [], pieces: [] },
      { app: 'quilt-designer', name: 'Versionless v1', quilt: { width: 36, height: 36 }, shapes: [], fabrics: [], pieces: [] },
    ]) {
      let errMsg = null;
      try {
        store().importProjectFile(JSON.stringify(v1Obj));
      } catch (err) {
        errMsg = err.message;
      }
      assert.equal(errMsg, store().FORMAT_1_FILE, 'refuses Format 1 file with standalone converter message');
      assert.equal(S().name, 'Open v2 quilt', 'open quilt untouched');
    }

    // Legacy non-v2 IndexedDB record is held unread and never overwritten
    const saved = await saveDamagedRecord((record) => v1RecordOf(record));
    try {
      await store().load();
      assert.deepEqual([S().name, S().pieces.length], ['Untitled quilt', 0], 'blank quilt in memory');
      await changeAndSave();
      assert.deepEqual(await stored(), saved, 'stored Format 1 record is never overwritten');
      assert.equal(store().saveStatus().ok, false);
      assert.equal(store().saveStatus().reason, 'unread');
      assert.equal(store().saveStatus().message, 'The saved quilt has a version Quilt Designer cannot read.');
    } finally {
      await fresh();
    }
  });

  storeTest('format 2: a record with version 3 is held unread, with writes held', async () => {
    const saved = await saveDamagedRecord((record) => ({ ...record, version: 3 }));
    try {
      await store().load();
      assert.deepEqual([S().name, S().pieces.length], ['Untitled quilt', 0], 'a blank quilt in memory');
      await changeAndSave();
      assert.deepEqual(await stored(), saved, 'the stored record and fabrics are unchanged');
      assert.deepEqual(store().saveStatus(), { ok: false, reason: 'unread', message: NEWER });
    } finally {
      await fresh();
    }
  });

  // Makes the database as v0.7.1 left it: version 1, its two stores holding this record and these fabrics.
  function versionOneDatabase(factory, record, fabrics) {
    return new Promise((resolve, reject) => {
      const opening = factory.open(options.dbName, 1);
      opening.onupgradeneeded = () => {
        opening.result.createObjectStore('kv');
        opening.result.createObjectStore('fabrics', { keyPath: 'id' });
      };
      opening.onsuccess = () => {
        const t = opening.result.transaction(['kv', 'fabrics'], 'readwrite');
        t.objectStore('kv').put(record, 'project');
        for (const fabric of fabrics) t.objectStore('fabrics').put(fabric);
        t.oncomplete = () => {
          opening.result.close();
          resolve();
        };
      };
      opening.onerror = () => reject(opening.error);
    });
  }

  storeTest('format 2: opening a version 1 database upgrades schema version to 2 without losing kv and fabrics stores', async () => {
    const { project, fabrics } = await saveQuilt();
    await store().closeDatabase();
    memory = memoryIndexedDB();
    options.indexedDB = memory;
    await versionOneDatabase(memory, project, fabrics);
    try {
      await store().load();
      assert.deepEqual([S().name, S().fabrics.some((f) => f.name === 'Saved'), store().saveStatus()], ['Saved quilt', true, { ok: true }], 'the v2 quilt opened');
      assert.equal(memory.versionOf(options.dbName), 2, 'the database is at version 2');
      const after = await stored();
      assert.deepEqual([after.project.version, after.fabrics.length], [2, fabrics.length], 'both stores keep their rows');
    } finally {
      await fresh();
    }
  });

  storeTest('format 2: a file round-trips its tree, and holds no pieces and no quilt size', async () => {
    await fresh();
    Q.quiltEdits.applyChange(Q.quiltEdits.addShape(S(), fx.custom([[0, 0], [4, 0], [2, 3]], 'Drawn', 'drawn'), store().uid));
    const piece = addPiece(S().fabrics[0].id);
    Q.quiltEdits.applyChange(Q.quiltEdits.canvasSize(S(), { width: 40, height: 50 }));
    const tree = JSON.parse(JSON.stringify(storedTree()));
    const text = store().exportProjectFile(), file = JSON.parse(text);
    assert.deepEqual(Object.keys(file), ['app', 'version', 'name', 'quilt', 'locked', 'shapes', 'fabrics', 'blocks', 'layout', 'order'], 'the keys, in order');
    assert.deepEqual([file.version, 'width' in file.quilt, 'height' in file.quilt], [2, false, false]);
    assert.ok(file.shapes.every((shape) => (shape.type === 'custom') === ('points' in shape)), 'a typed shape is saved by its sizes, a custom one by its points');
    await fresh();
    store().importProjectFile(text);
    assert.deepEqual(storedTree(), tree, 'the same tree');
    assert.deepEqual([S().quilt.width, S().quilt.height, pieceById(piece.id).fabricId, store().lastRepairs()], [40, 50, piece.fabricId, NO_REPAIRS]);
    await store().saveNow();
  });

  // The milestone 3 review, M7: a quilt with borders saved and opened again is the same quilt, with nothing repaired. Its
  // outer border is 2⅓″ wide as a file may hold it, past the 0.0001″ the app stores, and one of its strips is on Choose
  // later, a slot's own null.
  storeTest('format 2: a quilt with borders saves and opens again as it was, its widths and a strip on Choose later kept', async () => {
    await fresh();
    const nine = fx.nine();
    store().importProjectFile(JSON.stringify(fx.v2File({ ...nine, quilt: { ...nine.quilt, snapStep: 1 } })));
    Q.quiltEdits.applyChange(Q.borders.addBorder(S(), { width: 2, fabricId: 'cream' }, store().uid));
    Q.quiltEdits.applyChange(Q.borders.addBorder(S(), { width: 3, fabricId: 'navy' }, store().uid));
    const strip = S().pieces.find((p) => p.origin.node === 'border:1');
    Q.quiltEdits.applyChange(Q.quiltEdits.assignFabric(S(), [strip.id], null));
    const file = JSON.parse(store().exportProjectFile());
    file.layout.borders[1].width = 7 / 3;
    store().importProjectFile(JSON.stringify(file));
    const quiltNow = () => ({ tree: JSON.parse(JSON.stringify(storedTree())), size: [S().quilt.width, S().quilt.height],
      pieces: S().pieces.map((p) => [p.id, p.x, p.y, p.fabricId]) });
    const before = quiltNow(), text = store().exportProjectFile();
    assert.deepEqual([before.tree.layout.borders.map((border) => border.width), before.size], [[2, 7 / 3], [44.6667, 44.6667]]);
    assert.deepEqual(Object.values(before.tree.layout.borders[1].own).filter((entry) => 'fabricId' in entry), [{ id: strip.id, fabricId: null }]);
    await fresh();
    store().importProjectFile(text);
    assert.deepEqual(quiltNow(), before);
    assert.deepEqual(store().lastRepairs(), NO_REPAIRS);
    await store().saveNow();
  });

  // Task 4.5, A7: a shape whose type is not text but whose points the drawing can use opens as a drawn shape with those
  // points, uncounted, as v1's upgrade reads a shape of no type it knows. Saved, it keeps them, so it opens again the same.
  storeTest('format 2: a shape whose type is not text opens as a drawn shape, and saves and opens again as it was', async () => {
    await fresh();
    const points = [[0, 0], [2, 0], [2, 2], [0, 2]];
    const piece = { id: 'p1', shapeId: 'odd', x: 1, y: 1, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: null };
    const file = { app: 'quilt-designer', version: 2, name: 'Odd shape', quilt: {}, locked: false, shapes: [{ id: 'odd', name: 'Odd', type: 5, points }],
      fabrics: [], blocks: [], layout: { centre: { width: 10, height: 10, pieces: [piece], grids: [] }, borders: [] }, order: ['p1'] };
    const quiltNow = () => ({ shapes: JSON.parse(JSON.stringify(Q.layout.libraryOf(S().shapes))), pieces: S().pieces.map((p) => [p.id, p.shapeId, p.x, p.y]) });
    store().importProjectFile(JSON.stringify(file));
    const first = quiltNow();
    assert.deepEqual([first.shapes, store().lastRepairs()], [[{ id: 'odd', name: 'Odd', type: 'custom', params: null, points }], NO_REPAIRS], 'a drawn shape, uncounted');
    store().importProjectFile(store().exportProjectFile());
    assert.deepEqual(quiltNow(), first, 'the same shapes and pieces');
    assert.deepEqual(store().lastRepairs(), NO_REPAIRS, 'nothing repaired on the second open');
    await store().saveNow();
  });

  storeTest('format 2: sashed.quilt gate fixture opens with its sashing grid intact and 0 repairs', async () => {
    await fresh();
    assert.ok(window.GATE_FIXTURES, 'fixtures not given: run tests/run.sh');
    store().importProjectFile(JSON.stringify(window.GATE_FIXTURES.sashed.saved));
    const centre = storedTree().layout.centre;
    assert.deepEqual([centre.grids.map((grid) => Boolean(grid.sashing)), centre.pieces, store().lastRepairs()], [[true], [], NO_REPAIRS]);
    await store().saveNow();
  });

  // v0.7.x refuses a file whose pieces are not a list (its importProjectFile tests !Array.isArray(data.pieces)), so it
  // says the file is not one of its own instead of opening a v2 file as an empty quilt.
  storeTest('format 2: an old version refuses the file, which holds no list of pieces', async () => {
    await fresh();
    addPiece(null);
    const file = JSON.parse(store().exportProjectFile());
    const refusedByV07 = (data) => !data || data.app !== 'quilt-designer' || !Array.isArray(data.pieces);
    assert.deepEqual([refusedByV07(file), refusedByV07({ app: 'quilt-designer', version: 2 })], [true, true]);
    await store().saveNow();
  });

  // Repeat lays its grid only from task 1.6, so the layout edits here are the ones that write the tree now: the canvas
  // size and a move.
  storeTest('format 2: undo of a layout edit keeps the ticks and on-hand amounts typed since', async () => {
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

  storeTest('format 2: an undo rebuilds the view of the restored tree, and with freezeTree the tree and view cannot be written in place', async () => {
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

  storeTest('format 2: with freezeTree, an in-place write to a loose piece throws', async () => {
    await fresh();
    addPiece(null);
    assert.equal(throwsTypeError(() => { S().layout.centre.pieces[0].x = 1; }), true);
    await store().saveNow();
  });

  storeTest('format 2: quilt settings written in place survive the next edit, on the same quilt object', async () => {
    await fresh();
    const piece = addPiece(null), quilt = S().quilt;
    store().setCuttingSettings({ seamAllowance: 0.5 });
    S().quilt.showGrid = false;
    assert.deepEqual(Q.quiltEdits.applyChange(Q.quiltEdits.moveBy(S(), [piece.id], 1, 0)), APPLIED);
    assert.deepEqual([S().quilt === quilt, S().quilt.seamAllowance, S().quilt.showGrid], [true, 0.5, false]);
    await store().saveNow();
  });

  storeTest('format 2: the edit counter counts a layout change and an order change', async () => {
    await fresh();
    const first = addPiece(null);
    addPiece(null);
    const at = store().pieceOrLibraryEdits();
    Q.quiltEdits.applyChange(Q.quiltEdits.canvasSize(S(), { width: 40 }));
    Q.quiltEdits.applyChange(Q.quiltEdits.reorder(S(), [first.id], 'front'));
    assert.equal(store().pieceOrLibraryEdits(), at + 2);
    await store().saveNow();
  });

  storeTest('format 2: Remove fabric writes through the tree, taking the fabric off loose pieces and block parts', async () => {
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

  storeTest('format 2: the starting-shape top-up runs on a v2 library without starterLevel and compares outlines built from sizes', async () => {
    const { project } = await saveQuilt();
    const record = { ...project, shapes: asStored(OLD_LIBRARY) };
    delete record.starterLevel;
    await putRecord(record);
    try {
      await store().load();
      assert.deepEqual([S().shapes.length, store().lastShapesAdded()], [17, 5], 'a pre-starterLevel v2 record gains the five');
      const { project: written } = await stored();
      const halfHexagon = { id: 'mine', name: 'My half hex', type: 'halfHexagon', params: { side: 2 } };
      await putRecord({ ...written, shapes: [...asStored(OLD_LIBRARY), halfHexagon], starterLevel: 0 });
      await store().load();
      assert.deepEqual([store().lastShapesAdded(), shapeNames(S().shapes).includes('Half hexagon')], [4, false], 'a v2 record gains the four it lacks');
    } finally {
      await fresh();
    }
  });

  storeTest('history: structural undo snapshots isolate in-place fabric and quilt edits and share unchanged tree nodes', async () => {
    await fresh();
    const firstPiece = addPiece(S().fabrics[0].id);
    const secondPiece = addPiece(S().fabrics[1].id);
    const treeBefore = S().layout.centre.pieces;
    const fabId = S().fabrics[0].id;
    const oldColor = S().fabrics[0].color;

    // Mutate fabric in place via updateFabric and toggle quilt setting in place
    store().updateFabric(fabId, { color: '#123abc', name: 'Edited Navy' });
    S().quilt.showGrid = false;
    store().commit('quilt');

    // Undo quilt toggle, then undo fabric edit: neither in-place mutation corrupted the earlier entry
    assert.deepEqual(store().undo(), APPLIED);
    assert.equal(S().quilt.showGrid, true);
    assert.equal(store().fabricById(fabId).color, '#123abc');

    assert.deepEqual(store().undo(), APPLIED);
    assert.equal(store().fabricById(fabId).color, oldColor);
    assert.deepEqual(S().pieces.map((p) => p.id), [firstPiece.id, secondPiece.id]);
    assert.equal(S().layout.centre.pieces, treeBefore, 'unchanged centre pieces array is structurally shared');

    // Redo back forward twice and verify locked layoutKey cache across repeated locked undo/redo attempts
    assert.deepEqual([store().redo(), store().redo()], [APPLIED, APPLIED]);
    assert.equal(store().fabricById(fabId).color, '#123abc');
    store().setLocked(true);
    assert.deepEqual([store().undo(), store().undo()], [APPLIED, APPLIED], 'quilt and fabric edits undo while locked');
    assert.deepEqual([store().undo(), store().undo()], [LOCKED, LOCKED], 'cached layoutKey refuses piece addition consistently');
    store().setLocked(false);
    await store().saveNow();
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

  storeTest('format 2: fabric-only changeBorder on a reopened mitred border undoes while layout is locked', async () => {
    await fresh();
    const nine = fx.nine();
    store().importProjectFile(JSON.stringify(fx.v2File({ ...nine, quilt: { ...nine.quilt, snapStep: 1 } })));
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

  storeTest('security: repairQuilt and repairFill strip own prototype keys while preserving forward-compat fields', async () => {
    const rawQuilt = JSON.parse('{"__proto__":{"polluted":true},"constructor":"bad","prototype":"bad","futureSetting":{"on":true}}');
    const repairedQuilt = Q.recordChecks.repairQuilt(rawQuilt, { ...NO_REPAIRS });
    for (const key of ['__proto__', 'constructor', 'prototype']) {
      assert.equal(Object.prototype.hasOwnProperty.call(repairedQuilt, key), false, `repairQuilt strips ${key}`);
    }
    assert.equal(Object.getPrototypeOf(repairedQuilt), Object.prototype);
    assert.equal(({}).polluted, undefined);
    assert.deepEqual(repairedQuilt.futureSetting, { on: true });

    const rawFill = JSON.parse('{"__proto__":{"polluted":true},"constructor":"bad","prototype":"bad","zoom":"2","futureField":"ok"}');
    const repairedFill = Q.recordChecks.repairFill(rawFill);
    for (const key of ['__proto__', 'constructor', 'prototype']) {
      assert.equal(Object.prototype.hasOwnProperty.call(repairedFill, key), false, `repairFill strips ${key}`);
    }
    assert.equal(Object.getPrototypeOf(repairedFill), Object.prototype);
    assert.equal(({}).polluted, undefined);
    assert.deepEqual(repairedFill, { zoom: 2, futureField: 'ok' });

    await fresh();
    const text = JSON.stringify({
      app: 'quilt-designer', version: 2, name: 'Proto strip',
      quilt: { futureSetting: { on: true } }, locked: false,
      shapes: [sq()], fabrics: [colourFabric()], blocks: [],
      layout: { centre: { width: 36, height: 36, pieces: [fx.piece(sq(), { id: 'p1', fabricId: 'f1', fill: { zoom: 2, futureField: 'ok' } })], grids: [] }, borders: [] },
      order: ['p1'],
    })
      .replace('"futureSetting"', '"__proto__":{"polluted":true},"futureSetting"')
      .replace('"futureField"', '"__proto__":{"polluted":true},"futureField"');
    store().importProjectFile(text);
    assert.equal(Object.prototype.hasOwnProperty.call(S().quilt, '__proto__'), false, 'imported quilt has no own __proto__');
    assert.equal(Object.prototype.hasOwnProperty.call(S().layout.centre.pieces[0].fill, '__proto__'), false, 'imported fill has no own __proto__');
    assert.deepEqual(S().quilt.futureSetting, { on: true });
    assert.deepEqual(S().layout.centre.pieces[0].fill, { zoom: 2, futureField: 'ok' });
    assert.equal(({}).polluted, undefined);
    await store().saveNow();
  });

  storeTest('security: prototype-name ids on pieces, shapes, fabrics are refused and bindingFabricId is stripped', async () => {
    await fresh();
    S().name = 'Open quilt';
    const shape = sq();
    const fabric = colourFabric();
    const piece = fx.piece(shape, { id: 'p1', fabricId: 'f1' });
    const fileWith = (shapes, fabrics, pieces) => JSON.stringify({
      app: 'quilt-designer', version: 2, name: 'Bad proto', quilt: {}, locked: false,
      shapes, fabrics, blocks: [],
      layout: { centre: { width: 36, height: 36, pieces, grids: [] }, borders: [] },
      order: [],
    });
    for (const proto of ['__proto__', 'constructor', 'prototype']) {
      const badCases = {
        [`piece id ${proto}`]: fileWith([shape], [fabric], [{ ...piece, id: proto }]),
        [`piece shapeId ${proto}`]: fileWith([shape], [fabric], [{ ...piece, shapeId: proto }]),
        [`piece fabricId ${proto}`]: fileWith([shape], [fabric], [{ ...piece, fabricId: proto }]),
        [`shape id ${proto}`]: fileWith([{ ...shape, id: proto }], [fabric], [piece]),
        [`fabric id ${proto}`]: fileWith([shape], [{ ...fabric, id: proto }], [piece]),
      };
      for (const [what, text] of Object.entries(badCases)) {
        let message = null;
        try {
          store().importProjectFile(text);
        } catch (err) {
          message = err.message;
        }
        assert.equal(message, UNREADABLE, what);
        assert.equal(S().name, 'Open quilt', `${what}: open quilt untouched`);
      }

      store().importProjectFile(projectFile({ width: 36, height: 36, bindingFabricId: proto }));
      assert.equal(Object.prototype.hasOwnProperty.call(S().quilt, 'bindingFabricId'), false, `bindingFabricId ${proto} stripped`);
      assert.deepEqual(store().lastRepairs(), NO_REPAIRS, `bindingFabricId ${proto} uncounted`);
      S().name = 'Open quilt';
    }
    await store().saveNow();
  });

  storeTest('security: normalizedDataUrl fails closed, and addFabric/updateFabric validate fields, colors, ids, prototype keys, and dataUrls', async () => {
    await fresh();
    const SVG_URL = 'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9ImFsZXJ0KDEpIi8+';
    for (const badUrl of [SVG_URL, 'data:text/html;base64,PHNjcmlwdD4=', 'javascript:alert(1)', 'data:image/png;base64,%%%', 'data:image/png;base64,A', '', null, 7]) {
      assert.equal(throwsTypeError(() => Q.recordChecks.normalizedDataUrl(badUrl)), true, `normalizedDataUrl rejects ${JSON.stringify(badUrl)}`);
    }

    // addFabric: sanitizes invalid color and normalizes 3-digit hex, strips __proto__ and unknown keys
    const sanitized = store().addFabric(JSON.parse('{"name":"BadCol","kind":"color","color":"red\\"><img src=x>","__proto__":{"polluted":1},"extra":9}'));
    assert.equal(sanitized.color, '#bdbdbd', 'addFabric sanitizes invalid color');
    assert.equal(Object.prototype.hasOwnProperty.call(sanitized, '__proto__'), false);
    assert.equal('extra' in sanitized, false);
    assert.equal(({}).polluted, undefined);
    const shortHex = store().addFabric({ name: 'Short', kind: 'color', color: '#fA0' });
    assert.equal(shortHex.color, '#ffAA00', 'addFabric normalizes 3-digit hex');

    // addFabric: rejects duplicate id, prototype-name id, invalid id, and non-raster/invalid dataUrl
    const countBefore = S().fabrics.length;
    assert.equal(throwsTypeError(() => store().addFabric({ id: sanitized.id, name: 'Dup', kind: 'color', color: '#112233' })), true, 'rejects duplicate id overwrite');
    for (const badId of ['__proto__', 'constructor', 'prototype', 'bad id', 42]) {
      assert.equal(throwsTypeError(() => store().addFabric({ id: badId, name: 'BadId', kind: 'color', color: '#112233' })), true, `rejects id ${badId}`);
    }
    for (const badUrl of [SVG_URL, 'javascript:alert(1)', 'data:image/png;base64,%%%', undefined, 7]) {
      assert.equal(throwsTypeError(() => store().addFabric({ name: 'BadImg', kind: 'image', widthIn: 8, dataUrl: badUrl, imgW: 1, imgH: 1 })), true, `addFabric rejects dataUrl ${String(badUrl)}`);
    }
    assert.equal(S().fabrics.length, countBefore, 'rejected addFabric calls do not mutate state');

    // updateFabric: ignores id overwrite & prototype/unknown keys, sanitizes color, rejects bad dataUrl atomically
    const solid = store().addFabric({ name: 'Solid', kind: 'color', color: '#112233' });
    const img = store().addFabric({ name: 'Photo', kind: 'image', widthIn: 8, dataUrl: PNG, imgW: 1, imgH: 1 });
    store().importProjectFile(store().exportProjectFile()); // clean undo baseline
    const solid2 = store().fabricById(solid.id);
    const img2 = store().fabricById(img.id);
    const asset = store().fabricAsset(img2);
    await asset.ready;
    const assetBefore = asset.url;
    assert.ok(assetBefore.startsWith('blob:'));

    store().updateFabric(solid2.id, JSON.parse('{"id":"hijacked","__proto__":{"polluted":2},"constructor":"bad","prototype":"bad","unknown":1}'));
    assert.equal(solid2.id, solid.id, 'updateFabric ignores id overwrite');
    assert.equal(Object.prototype.hasOwnProperty.call(solid2, '__proto__'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(solid2, 'constructor'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(solid2, 'prototype'), false);
    assert.equal('unknown' in solid2, false);
    assert.equal(({}).polluted, undefined);
    assert.equal(store().canUndo(), false, 'no-op disallowed updateFabric creates no undo step');

    store().updateFabric(solid2.id, { color: 'red"><img src=x>' });
    assert.equal(solid2.color, '#bdbdbd', 'updateFabric sanitizes invalid color immediately');
    store().updateFabric(solid2.id, { color: '#0aF' });
    assert.equal(solid2.color, '#00aaFF', 'updateFabric normalizes 3-digit hex');

    const undoCountBefore = store().canUndo();
    assert.equal(throwsTypeError(() => store().updateFabric(img2.id, { name: 'ShouldNotApply', dataUrl: SVG_URL })), true, 'updateFabric rejects SVG dataUrl');
    assert.equal(throwsTypeError(() => store().updateFabric(img2.id, { dataUrl: 'data:image/png;base64,%%%' })), true, 'updateFabric rejects corrupt base64 dataUrl');
    assert.equal(throwsTypeError(() => store().updateFabric(img2.id, { dataUrl: undefined })), true, 'updateFabric rejects missing dataUrl');
    assert.equal(img2.name, 'Photo', 'failed updateFabric does not partially mutate sibling fields');
    assert.equal(img2.dataUrl, PNG, 'failed updateFabric keeps valid dataUrl');
    assert.equal(store().fabricAsset(img2).url, assetBefore, 'failed updateFabric keeps existing blob asset');
    assert.equal(store().canUndo(), undoCountBefore);
    await store().saveNow();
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


  storeTest('R17 & R18b: Q.store exposes slimmed persistence surface while Q.recordChecks owns pure validators and Q.swStatus tracks SW lifecycle', async () => {
    const prunedFromStore = [
      'repairPiece', 'repairFill', 'repairShape', 'repairFabric', 'repairLibrary', 'repairQuilt',
      'pieceAsStored', 'knownFieldsOf', 'isReadablePiece', 'isReadableLibrary',
      'defaultQuilt', 'finiteOr', 'isCuttable', 'cuttableOr',
    ];
    for (const fn of prunedFromStore) {
      assert.equal(fn in store(), false, `${fn} moved off Q.store`);
      assert.equal(typeof Q.recordChecks[fn], 'function', `${fn} exported on Q.recordChecks`);
    }
    assert.equal(store().NO_REPAIRS, Q.recordChecks.NO_REPAIRS);
    assert.equal(store().recordFields, Q.recordChecks.recordFields);
    assert.equal(typeof store().FORMAT_1_FILE, 'string');
    assert.equal('v1Upgrade' in Q, false, 'Q.v1Upgrade removed from active runtime');

    assert.ok(Q.swStatus, 'Q.swStatus is loaded');
    assert.equal(Q.swStatus.UPDATE_READY_TOAST, 'Update ready — reload for the newest version');
    assert.equal('status' in Q.swStatus, false, 'unused Q.swStatus.status alias removed');

    const makeFakeTarget = () => {
      const listeners = {};
      return {
        listeners,
        addEventListener(type, cb) { (listeners[type] || (listeners[type] = [])).push(cb); },
        emit(type) { for (const cb of listeners[type] || []) cb(); },
      };
    };

    try {
      // 1. file: protocol or missing sw -> unsupported
      assert.deepEqual(await Q.swStatus.observe(null, 'https:'), {
        state: 'unsupported', controlled: false, updateReady: false, error: null,
      });
      assert.deepEqual(await Q.swStatus.observe({ register: async () => null }, 'file:'), {
        state: 'unsupported', controlled: false, updateReady: false, error: null,
      });

      // 2. First-time install (hadController === false): installed does NOT toast/set updateReady; activated sets ready
      {
        const toasts = [];
        const worker = Object.assign(makeFakeTarget(), { state: 'installing' });
        const reg = Object.assign(makeFakeTarget(), { installing: worker, waiting: null });
        const sw = Object.assign(makeFakeTarget(), { controller: null, register: async () => reg });
        await Q.swStatus.init({ sw, protocol: 'https:', onToast: (m) => toasts.push(m) });
        worker.state = 'installed';
        worker.emit('statechange');
        assert.deepEqual(toasts, [], 'first-time install does not toast');
        assert.equal(Q.swStatus.get().updateReady, false);
        worker.state = 'activated';
        worker.emit('statechange');
        assert.equal(Q.swStatus.get().state, 'ready');
        // Later superseded after activation must not clobber ready with install error
        worker.state = 'redundant';
        worker.emit('statechange');
        assert.equal(Q.swStatus.get().state, 'ready');
        assert.equal(Q.swStatus.get().error, null);
      }

      // 3. Healthy skipWaiting() update (hadController === true): installed sets update-ready + toasts ONCE,
      //    controllerchange deduplicates toast, and superseded worker activated -> redundant does NOT clobber state/error
      {
        const toasts = [];
        const worker = Object.assign(makeFakeTarget(), { state: 'installing' });
        const reg = Object.assign(makeFakeTarget(), { installing: worker, waiting: null });
        const sw = Object.assign(makeFakeTarget(), { controller: { id: 'old-sw' }, register: async () => reg });
        await Q.swStatus.init({ sw, protocol: 'https:', onToast: (m) => toasts.push(m) });
        worker.state = 'installed';
        worker.emit('statechange');
        assert.equal(Q.swStatus.get().state, 'update-ready');
        assert.equal(Q.swStatus.get().updateReady, true);
        assert.deepEqual(toasts, [Q.swStatus.UPDATE_READY_TOAST]);

        sw.emit('controllerchange');
        assert.deepEqual(toasts, [Q.swStatus.UPDATE_READY_TOAST], 'controllerchange deduplicates toast');

        worker.state = 'activated';
        worker.emit('statechange');
        worker.state = 'redundant';
        worker.emit('statechange');
        assert.equal(Q.swStatus.get().state, 'update-ready', 'activated -> redundant does not clobber update-ready');
        assert.equal(Q.swStatus.get().error, null, 'activated -> redundant sets no install error');
      }

      // 3b. Early controllerchange before sw.register() settles is captured immediately
      {
        const toasts = [];
        let resolveReg;
        const sw = Object.assign(makeFakeTarget(), {
          controller: { id: 'old-sw' },
          register: () => new Promise((r) => { resolveReg = r; }),
        });
        const pending = Q.swStatus.observe(sw, 'https:', (m) => toasts.push(m));
        sw.emit('controllerchange');
        assert.equal(Q.swStatus.get().state, 'update-ready');
        assert.deepEqual(toasts, [Q.swStatus.UPDATE_READY_TOAST]);
        await Promise.resolve();
        resolveReg(Object.assign(makeFakeTarget(), { installing: null, waiting: null }));
        await pending;
        assert.equal(Q.swStatus.get().state, 'update-ready');
      }

      // 4. Failed install (installing -> redundant without ever installing) sets state: 'redundant' and error
      {
        const toasts = [];
        const worker = Object.assign(makeFakeTarget(), { state: 'installing' });
        const reg = Object.assign(makeFakeTarget(), { installing: worker, waiting: null });
        const sw = Object.assign(makeFakeTarget(), { controller: { id: 'old-sw' }, register: async () => reg });
        await Q.swStatus.observe(sw, 'https:', (m) => toasts.push(m));
        worker.state = 'redundant';
        worker.emit('statechange');
        assert.equal(Q.swStatus.get().state, 'redundant');
        assert.equal(Q.swStatus.get().error, 'Service worker install became redundant');
        assert.deepEqual(toasts, []);
      }

      // 5. Already-waiting worker (reg.waiting && hadController) sets update-ready immediately AND still attaches updatefound
      {
        const toasts = [];
        const reg = Object.assign(makeFakeTarget(), { installing: null, waiting: { state: 'installed' } });
        const sw = Object.assign(makeFakeTarget(), { controller: { id: 'old-sw' }, register: async () => reg });
        await Q.swStatus.observe(sw, 'https:', (m) => toasts.push(m));
        assert.equal(Q.swStatus.get().state, 'update-ready');
        assert.deepEqual(toasts, [Q.swStatus.UPDATE_READY_TOAST]);
        assert.equal((reg.listeners.updatefound || []).length, 1, 'updatefound still attached when reg.waiting is present');
        const nextWorker = Object.assign(makeFakeTarget(), { state: 'installing' });
        reg.installing = nextWorker;
        reg.emit('updatefound');
        assert.equal((nextWorker.listeners.statechange || []).length, 1, 'subsequent updatefound worker is tracked');
      }

      // 6. sw.register() rejection sets state: 'failed' and error
      {
        const sw = Object.assign(makeFakeTarget(), {
          controller: null,
          register: async () => { throw new Error('blocked by policy'); },
        });
        const res = await Q.swStatus.observe(sw, 'https:', () => {});
        assert.equal(res.state, 'failed');
        assert.equal(res.error, 'blocked by policy');
      }

      // 7. Deduplication: calling observe twice on the same sw does not double-register controllerchange or updatefound
      {
        const toasts = [];
        const reg = Object.assign(makeFakeTarget(), { installing: null, waiting: null });
        const sw = Object.assign(makeFakeTarget(), { controller: { id: 'old-sw' }, register: async () => reg });
        await Q.swStatus.observe(sw, 'https:', (m) => toasts.push(m));
        await Q.swStatus.observe(sw, 'https:', (m) => toasts.push(m));
        assert.equal((sw.listeners.controllerchange || []).length, 1, 'controllerchange listener deduplicated per sw');
        assert.equal((reg.listeners.updatefound || []).length, 1, 'updatefound listener deduplicated per reg');
        sw.emit('controllerchange');
        assert.deepEqual(toasts, [Q.swStatus.UPDATE_READY_TOAST]);
      }
    } finally {
      // 8. Cleanly restore Q.swStatus state without leaking failed/redundant state
      await Q.swStatus.observe(null, 'file:');
    }

    // Regression guards for Q.ui & Q.editor in DOM-less test page
    assert.equal('focusCanvas' in Q.ui, false, 'unused Q.ui.focusCanvas export removed');
    assert.equal('isFocusLost' in Q.ui, false, 'unused Q.ui.isFocusLost export removed');
    Q.ui.notice('x');
    Q.ui.closeNotice();
    assert.equal(Q.ui.swatchStyle({ kind: 'color', color: '#123456' }), 'background:#123456');
    assert.equal(Q.ui.swatchStyle({ kind: 'color', color: 'red"><img src=x>' }), 'background:#bdbdbd');
    assert.equal(Q.ui.swatchStyle({ kind: 'image', id: 'missing-asset', widthIn: 6 }), 'background:#bdbdbd');
    assert.equal(Q.editor.valueView(), false);
    assert.equal(Q.editorStage.MIN_ZOOM, 1);
    assert.equal(Q.editorStage.MAX_ZOOM, 400);
  });
})();
