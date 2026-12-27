/* Shared store and record-repair fixtures. Each fresh() starts a separate in-memory database. */
(function () {
  'use strict';

  const store = () => Q.store;
  const S = () => Q.store.state;
  const options = window.QUILT_STORE_OPTIONS;
  const APPLIED = { applied: true };
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
  const UNREADABLE = 'This file holds a piece, shape or fabric that cannot be read.';
  const colourFabric = () => ({ id: 'f1', name: 'Plain', kind: 'color', color: '#123456' });
  const NO_REPAIRS = Q.store.NO_REPAIRS;
  const repairs = (counts) => ({ ...NO_REPAIRS, ...counts });
  const sq = () => fx.shape('square', { size: 3 }, 'sq');
  const zigzag = (count) => Array.from({ length: count }, (_, i) => [i, i % 2]);

  const pastedImage = { id: 'ink', name: 'Ink', kind: 'image', imgW: 1, imgH: 1, widthIn: 8, dataUrl: PNG };
  const ids = (list) => list.map((f) => f.id);
  const imageFabric = () => S().fabrics.find((f) => f.kind === 'image');
  const pieceById = (id) => S().pieces.find((p) => p.id === id);
  // Remove fabric as the fabric dialog's Delete applies it: one edit on the tree (design §9.2).
  const removeFabric = (id) => Q.quiltEdits.applyChange(Q.quiltEdits.removeFabric(S(), id));

  function recordEmits() {
    const reasons = [];
    const stop = store().subscribe((r) => reasons.push(r));
    return { reasons, stop, count: (r) => reasons.filter((x) => x === r).length };
  }

  // Whether `write` throws a TypeError, as a write to a frozen object does in strict code.
  function throwsTypeError(write) {
    try {
      write();
      return false;
    } catch (error) {
      return error instanceof TypeError;
    }
  }

  const TICKS = { 'fab1|rect|square||4.5x4.5|4|plain|0.25': 12, 'fab1|binding|2.5|0.25': 7 };
  // A quilt as v0.4.2 writes it: the canvas, its look and the six cutting settings, and nothing of the guide's state.
  const V042_QUILT = { width: 44, height: 44, background: '#fbfaf7', gridSize: 1, snapStep: 0.5, showGrid: true, snapGrid: true, snapPieces: true,
    seams: true, seamColor: '#2b2b2b', seamAllowance: 0.25, fabricWidth: 40, wastePercent: 10, backingOverage: 4, bindingStripWidth: 2.5, copies: 1 };
  // A quilt as v0.5.0 writes it: v0.4.2's, and the three fields of the guide's state.
  const V050_QUILT = { ...V042_QUILT, bindingFabricId: 'fab1', onHand: { fab1: { amount: 2, unit: 'yard' } }, cutDone: TICKS };

  // The page driver guards a stalled run. Racing a save against a per-case timer
  // could start the next test while the previous one was still changing its database.
  const storeTest = test;

  let memory;
  const db = () => memory;
  async function resetDatabase() {
    await store().closeDatabase();
    memory = memoryIndexedDB();
    options.indexedDB = memory;
  }

  // An empty database, a new quilt with the default library, no history and a completed save.
  async function fresh() {
    await resetDatabase();
    store().newProject(false);
    await store().saveNow();
  }

  // Enough of IndexedDB for the store: named databases at a version, with object stores, put/get/getAll/delete/clear,
  // and transactions that commit in a microtask. Record read-write transactions in the order they start,
  // across all connections. Each connection refuses transactions once closed.
  // Run requests in transaction order, including those added in a get's success handler.
  // An open at a higher version than the database's (a new database is at 0) runs onupgradeneeded first, where
  // objectStoreNames lists the stores and createObjectStore refuses one that exists with a ConstraintError, which fails
  // the open and leaves the version; an open at a lower version fails with a VersionError; one with no version opens
  // the database as it is.
  function memoryIndexedDB() {
    const databases = new Map(); // name -> { version, stores: Map(storeName -> { keyPath, rows: Map }) }
    const connections = [], transactions = [];
    let failWriteOn = null;
    function connect(stores) {
      const connection = {
        closed: false,
        objectStoreNames: { contains: (name) => stores.has(name) },
        createObjectStore(name, { keyPath } = {}) {
          if (stores.has(name)) throw new DOMException(`An object store named ${name} already exists.`, 'ConstraintError');
          stores.set(name, { keyPath, rows: new Map() });
        },
        transaction(names, mode) {
          if (connection.closed) throw new DOMException('The database connection is closing.', 'InvalidStateError');
          const list = [].concat(names);
          if (mode === 'readwrite') transactions.push(list);
          const staged = new Map();
          const requests = [];
          let aborted = false;
          const t = { error: null, abort() { aborted = true; } };
          t.objectStore = (name) => {
            const { keyPath } = stores.get(name);
            const request = (run) => {
              const req = {};
              requests.push(() => {
                req.result = run(staged.get(name));
                req.onsuccess?.();
              });
              return req;
            };
            const write = (run) => {
              if (mode !== 'readwrite') throw new DOMException('The transaction is read-only.', 'ReadOnlyError');
              return request(run);
            };
            return {
              put(value, key) {
                const copy = structuredClone(value);
                return write((rows) => rows.set(keyPath ? copy[keyPath] : key, copy));
              },
              delete: (key) => write((rows) => rows.delete(key)),
              clear: () => write((rows) => rows.clear()),
              get: (key) => request((rows) => structuredClone(rows.get(key))),
              getAll: () => request((rows) => structuredClone([...rows.values()])),
            };
          };
          queueMicrotask(() => {
            for (const name of list) staged.set(name, new Map(stores.get(name).rows));
            for (const run of requests) {
              if (aborted) break;
              run();
            }
            if (aborted) return t.onabort();
            if (mode === 'readwrite' && failWriteOn && failWriteOn(list)) {
              t.error = new DOMException('The quota has been exceeded.', 'QuotaExceededError');
              t.onabort();
              return;
            }
            if (mode === 'readwrite') for (const [name, rows] of staged) stores.get(name).rows = rows;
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
      connections, transactions,
      open(name, version) {
        const req = {};
        queueMicrotask(() => {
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

  // Let the memory database commit in microtasks, without a timer or a forced save.
  // Keep transaction boundaries so two separate writes cannot pass an atomicity check.
  async function writesDuring(edit) {
    const before = memory.transactions.length;
    const result = await edit();
    const written = await stored();
    return { result, written, transactions: memory.transactions.slice(before) };
  }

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

  // A record's centre with `pieces` for its pieces: the damage a test writes past the store.
  const withCentrePieces = (record, pieces) => ({ ...record, layout: { ...record.layout, centre: { ...record.layout.centre, pieces } } });

  const projectFile = (quilt = {}, pieces = []) => {
    const hasW = Object.prototype.hasOwnProperty.call(quilt, 'width');
    const hasH = Object.prototype.hasOwnProperty.call(quilt, 'height');
    const { width, height, ...rest } = quilt;
    const loose = Array.isArray(pieces) ? pieces : [];
    const order = loose.filter((p) => p && typeof p.id === 'string').map((p) => p.id);
    return JSON.stringify({
      app: 'quilt-designer', version: 3, name: 'File', quilt: rest, locked: false,
      shapes: [], fabrics: [], blocks: [],
      layout: { centre: { width: hasW ? width : 36, height: hasH ? height : 36, pieces: loose, grids: [] }, borders: [] },
      order,
    });
  };

  // A quilt with exactly these shapes and pieces and no history.
  async function openQuilt(quilt, shapes, pieces, fabrics = []) {
    await fresh();
    store().importProjectFile(JSON.stringify(fx.projectFile({ name: 'T', quilt, shapes, fabrics, pieces })));
  }

  const storedTree = () => ({ blocks: S().blocks, layout: S().layout, order: S().order });

  // The quilt's tree with `edit(tree)` run on a deep copy of it: the tree a change carries.
  function treeEdited(edit) {
    const tree = JSON.parse(JSON.stringify(storedTree()));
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

  // A saved quilt whose project record damage(record) then replaces; resolves with what the database holds.
  async function saveDamagedRecord(damage) {
    const { project } = await saveQuilt();
    await putRecord(damage({ ...project }));
    return stored();
  }

  window.QTestStore = {
    store, S, storeTest, fresh, openQuilt, projectFile, applyTree, addPiece,
    pieceById, storedTree, removeFabric, imageFabric, pastedImage, ids, recordEmits, throwsTypeError,
    options, db, memoryIndexedDB, resetDatabase, withIndexedDB, stored, writesDuring,
    putRecord, putFabricRecord, saveCentre, saveQuilt, saveDamagedRecord, changeAndSave,
    APPLIED, V042_QUILT, V050_QUILT, TICKS,
    PNG, UNREADABLE, NO_REPAIRS, repairs, withCentrePieces, sq, zigzag, colourFabric,
  };
})();
