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
  const options = window.QUILT_STORE_OPTIONS;
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

  // Enough of IndexedDB for the store: named databases with object stores, put/get/getAll/delete/clear,
  // and transactions that commit on a timer, or apply nothing when a request throws.
  function memoryIndexedDB() {
    const databases = new Map(); // name -> Map(storeName -> { keyPath, rows: Map })
    function connect(stores) {
      return {
        createObjectStore(name, { keyPath } = {}) {
          stores.set(name, { keyPath, rows: new Map() });
        },
        transaction(names, mode) {
          const staged = new Map([].concat(names).map((n) => [n, new Map(stores.get(n).rows)]));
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
            for (const [name, rows] of staged) stores.get(name).rows = rows;
            t.oncomplete();
          });
          return t;
        },
        close() {},
      };
    }
    return {
      open(name) {
        const req = {};
        setTimeout(() => {
          const isNew = !databases.has(name);
          if (isNew) databases.set(name, new Map());
          req.result = connect(databases.get(name));
          if (isNew && req.onupgradeneeded) req.onupgradeneeded();
          req.onsuccess();
        });
        return req;
      },
      databaseNames: () => [...databases.keys()],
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
  function addPiece(fabricId) {
    const piece = { id: store().uid('pc'), shapeId: S().shapes[0].id, x: 0, y: 0, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId, fill: {} };
    S().pieces.push(piece);
    store().commit('change');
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

  storeTest('moveFabric is one undo step', async () => {
    await fresh();
    const before = ids(S().fabrics);
    const last = before[before.length - 1];
    store().moveFabric(last, 0);
    assert.equal(S().fabrics[0].id, last);
    store().undo();
    assert.deepEqual(ids(S().fabrics), before);
    assert.equal(store().canUndo(), false, 'exactly one step');
    store().redo();
    assert.equal(S().fabrics[0].id, last);
    await store().saveNow();
  });

  storeTest('undoing removeFabric brings the photo back, in place, to the pieces and the database', async () => {
    await fresh();
    const img = imageFabric();
    const { dataUrl } = img;
    const index = S().fabrics.indexOf(img);
    const piece = addPiece(img.id);
    const oldUrl = store().fabricAsset(img).url;

    store().removeFabric(img.id);
    assert.equal(store().fabricById(img.id), undefined);
    assert.equal(store().pieceById(piece.id).fabricId, null);

    store().undo();
    const back = store().fabricById(img.id);
    assert.ok(back, 'fabric is back');
    assert.equal(back.dataUrl, dataUrl, 'photo is back');
    assert.equal(S().fabrics.indexOf(back), index, 'same place in the library');
    assert.equal(store().pieceById(piece.id).fabricId, img.id, 'piece has it again');
    assert.ok(store().fabricAsset(back).url !== oldUrl, 'removal released the old object URL');
    assert.ok(store().canUndo(), 'the piece step is still there: removal was one step');

    await store().saveNow();
    await store().load();
    assert.equal(store().fabricById(img.id).dataUrl, dataUrl, 'written back to IndexedDB');
    assert.equal(store().pieceById(piece.id).fabricId, img.id);
  });

  storeTest('redoing removeFabric deletes it from the database again', async () => {
    await fresh();
    const img = imageFabric();
    store().removeFabric(img.id);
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
    store().removeFabric(f.id);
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
    S().pieces.push({ id: 'pc_import', shapeId: S().shapes[0].id, x: 0, y: 0, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: a.id, fill: {} });
    store().commit('import');
    store().undo();
    assert.deepEqual(ids(S().fabrics), before);
    assert.equal(S().pieces.length, 0);
    assert.equal(store().canUndo(), false, 'one step for the whole import');
    store().redo();
    assert.ok(store().fabricById(a.id) && store().fabricById(b.id));
    assert.equal(store().pieceById('pc_import').fabricId, a.id);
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
})();
