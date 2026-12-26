/* Project state, undo/redo history, Format 2 file I/O, and IndexedDB persistence.
 * Pure record checks, repairs, and default libraries live in Q.recordChecks (js/record-checks.js).
 * Legacy Format 1 files are converted offline via `node scripts/upgrade-v1-quilt.mjs`. */
(function (Q) {
  'use strict';

  const { isPlainObject } = Q.geo;
  const RC = Q.recordChecks;
  const {
    uid,
    STARTER_LEVEL,
    defaultShapes,
    starterLevelOf,
    starterShapesLacking,
    defaultFabrics,
    defaultQuilt,
    CUTTING_FIELDS,
    GUIDE_STATE_FIELDS,
    guideFieldsOf,
    withoutGuideFields,
    putGuideField,
    cleanedBindingGrain,
    cleanedSewing,
    unquoted,
    quiltFieldsOf,
    fileQuiltOf,
    UNTITLED,
    nameOrUntitled,
    UNNAMED_FABRIC,
    nameOr,
    colourOr,
    FALLBACK_FABRIC_COLOUR,
    DEFAULT_PICTURE_WIDTH,
    isOwnId,
    isSize,
    positiveOr,
    knownFieldsOf,
    RASTER_IMAGE_MIMES,
    normalizedDataUrl,
    dataUrlToBlob,
    recordFields,
    NO_REPAIRS,
    wasRepaired,
    repairQuilt,
  } = RC;

  const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

  function blankTree() {
    const { width, height } = defaultQuilt();
    return Q.layout.emptyTree(width, height);
  }

  const state = {
    name: UNTITLED,
    quilt: defaultQuilt(),
    shapes: [],
    fabrics: [],
    pieces: [],
    blocks: [],
    layout: blankTree().layout,
    order: [],
    locked: false,
  };

  const FORMAT = 2;
  const libraryOf = (shapes) => Q.layout.libraryOf(shapes);
  const withoutPoints = ({ points, ...shape }) => shape;
  const storedShapes = (shapes) => libraryOf(shapes).map((shape) => (shape.type === 'custom' ? shape : withoutPoints(shape)));

  function putTree(tree, library, fabrics = state.fabrics) {
    const { width, height, pieces, shapes } = Q.layout.view(tree, library);
    putPrepared({ ...tree, pieces, shapes, fabrics, name: state.name, quilt: { ...state.quilt, width, height } });
  }

  function putPrepared({ name, quilt, fabrics, blocks, layout, order, shapes, pieces }) {
    if (fabrics !== state.fabrics) putFabrics(fabrics);
    // Editor controls retain the current quilt reference across a normal edit.
    for (const key of Object.keys(state.quilt)) if (!hasOwn(quilt, key)) delete state.quilt[key];
    Object.assign(state.quilt, quilt);
    Object.assign(state, { name, blocks, layout, order, shapes, pieces });
    if (storeOptions.freezeTree) freezeWritten();
  }

  function freezeWritten() {
    deepFreeze({ blocks: state.blocks, layout: state.layout, order: state.order });
    deepFreeze(state.pieces);
  }

  function deepFreeze(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
    return value;
  }

  const listeners = new Set();
  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }
  // Previews capture the design and its libraries. Saving, selection and
  // cutting preferences leave those inputs intact, replacing a project does not.
  function onDesignChange(fn) {
    return subscribe((reason) => {
      if (!['save-status', 'selection', 'cutting', 'cut-progress'].includes(reason)) fn(reason);
    });
  }
  function emit(reason) {
    for (const fn of listeners) fn(reason);
  }

  const shapeById = (id) => state.shapes.find((s) => s.id === id);
  const fabricById = (id) => state.fabrics.find((f) => f.id === id);

  // ---------------- fabric image assets ----------------
  const fabricAssets = new Map();

  function fabricAsset(fabric) {
    if (!fabric || fabric.kind !== 'image') return null;
    let a = fabricAssets.get(fabric.id);
    if (!a) {
      let blob;
      try {
        blob = dataUrlToBlob(fabric.dataUrl);
      } catch (_) {
        return null;
      }
      const url = URL.createObjectURL(blob);
      const img = new Image();
      a = { url, img, ready: null };
      a.ready = new Promise((res) => {
        img.onload = () => res(img);
        img.onerror = () => res(null);
      });
      img.src = url;
      fabricAssets.set(fabric.id, a);
    }
    return a;
  }

  function releaseFabricAsset(id) {
    const a = fabricAssets.get(id);
    if (a) URL.revokeObjectURL(a.url);
    fabricAssets.delete(id);
  }

  // ---------------- structural undo / redo history ----------------
  const history = { past: [], future: [], limit: 150 };

  function withoutImage(fabric) {
    const { dataUrl, ...meta } = fabric;
    return meta;
  }

  const cloneShape = (shape) => ({
    ...shape,
    ...(shape.params ? { params: { ...shape.params } } : {}),
    ...(shape.points ? { points: shape.points.map(([x, y]) => [x, y]) } : {}),
  });

  function captureEntry() {
    return {
      name: state.name,
      quilt: structuredClone(quiltFieldsOf(withoutGuideFields(state.quilt))),
      shapes: libraryOf(state.shapes).map(cloneShape),
      // Shallow copies share immutable image strings. An older entry must
      // still refer to its own photo when an id gets reused after deletion.
      fabrics: state.fabrics.map((fabric) => ({ ...fabric })),
      blocks: state.blocks,
      layout: state.layout,
      order: state.order,
      layoutKey: null,
    };
  }

  function sameValue(a, b) {
    if (a === b || (Number.isNaN(a) && Number.isNaN(b))) return true;
    if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
    if (Array.isArray(a)) {
      return Array.isArray(b) && a.length === b.length && a.every((v, i) => sameValue(v, b[i]));
    }
    if (Array.isArray(b)) return false;
    const ka = Object.keys(a).filter((k) => a[k] !== undefined);
    const kb = Object.keys(b).filter((k) => b[k] !== undefined);
    return ka.length === kb.length && ka.every((k) => hasOwn(b, k) && sameValue(a[k], b[k]));
  }

  const samePiecesAndLibraries = (a, b) =>
    sameValue(a.shapes, b.shapes) &&
    sameValue(a.fabrics, b.fabrics) &&
    sameValue(a.blocks, b.blocks) &&
    sameValue(a.layout, b.layout) &&
    sameValue(a.order, b.order);

  const snapshot = () =>
    JSON.stringify({
      name: state.name,
      quilt: quiltFieldsOf(withoutGuideFields(state.quilt)),
      shapes: libraryOf(state.shapes),
      fabrics: state.fabrics.map(withoutImage),
      blocks: state.blocks,
      layout: state.layout,
      order: state.order,
    });

  let lastEntry = null;
  let pieceOrLibraryEdits = 0;

  // Local edit identity, independent of IndexedDB revisions and cutting progress.
  // New/Open invalidate old proposals even if both files contain identical records.
  let designRevision = 0;
  const revisionOf = (project) => project === state ? designRevision : null;

  function resetHistory() {
    designRevision++;
    history.past = [];
    history.future = [];
    lastEntry = captureEntry();
  }

  function commit(reason = 'change') {
    const next = captureEntry();
    if (!lastEntry) {
      lastEntry = next;
      designRevision++;
      scheduleSave(reason);
      emit(reason);
      return;
    }
    const piecesOrLibrariesChanged = !samePiecesAndLibraries(next, lastEntry);
    if (!piecesOrLibrariesChanged && next.name === lastEntry.name && sameValue(next.quilt, lastEntry.quilt)) return;
    history.past.push(lastEntry);
    if (history.past.length > history.limit) history.past.shift();
    history.future = [];
    if (piecesOrLibrariesChanged) pieceOrLibraryEdits += 1;
    lastEntry = next;
    designRevision++;
    scheduleSave(reason);
    emit(reason);
  }

  function restore(entry) {
    state.name = entry.name;
    state.quilt = { ...structuredClone(entry.quilt), ...guideFieldsOf(state.quilt) };
    putTree({ blocks: entry.blocks, layout: entry.layout, order: entry.order }, entry.shapes.map(cloneShape), entry.fabrics);
    const prev = lastEntry;
    lastEntry = entry;
    if (!samePiecesAndLibraries(entry, prev)) pieceOrLibraryEdits += 1;
    designRevision++;
    scheduleSave();
    emit('history');
  }

  // The full next library is valid before this runs. Keep unchanged records
  // and image assets. Queue differences for the same save as the new tree.
  function putFabrics(fabrics) {
    const current = new Map(state.fabrics.map((f) => [f.id, f]));
    state.fabrics = fabrics.map((f) => {
      const old = current.get(f.id);
      current.delete(f.id);
      if (sameValue(old, f)) return old;
      if (old && old.dataUrl !== f.dataUrl) releaseFabricAsset(f.id);
      markFabric(f.id);
      return { ...f };
    });
    for (const id of current.keys()) {
      releaseFabricAsset(id);
      markFabric(id);
    }
  }

  const FABRIC_FIELDS = new Set(['fabricId', 'fill', 'fabric', 'plainFabric', 'cornerFabric']);

  function layoutKeyOf(entry) {
    if (entry.layoutKey === null) {
      const usedIds = new Set();
      const tree = JSON.stringify({ blocks: entry.blocks, layout: entry.layout, order: entry.order }, (key, value) => {
        if (FABRIC_FIELDS.has(key)) return undefined;
        if (key === 'shapeId') usedIds.add(value);
        return value;
      });
      const library = new Map(entry.shapes.map((s) => [s.id, s]));
      entry.layoutKey = JSON.stringify({ tree, shapes: [...usedIds].map((id) => [id, library.get(id) ?? null]) });
    }
    return entry.layoutKey;
  }

  const isLockedStep = (entry) => state.locked && layoutKeyOf(entry) !== layoutKeyOf(lastEntry);

  function stepTo(from, to) {
    if (!from.length) return { applied: false, reason: 'empty' };
    if (isLockedStep(from[from.length - 1])) return { applied: false, reason: 'locked' };
    to.push(lastEntry);
    restore(from.pop());
    return { applied: true };
  }

  const undo = () => stepTo(history.past, history.future);
  const redo = () => stepTo(history.future, history.past);

  // ---------------- IndexedDB persistence ----------------
  const storeOptions = globalThis.QUILT_STORE_OPTIONS || {};
  const DB_NAME = storeOptions.dbName || 'quilt-designer';
  const DB_VERSION = 2;
  class StorageUnavailable extends Error {}
  class SaveConflict extends Error {}
  const errorText = (err) => (err && err.message) || String(err);

  let dbPromise = null;
  function db() {
    if (!dbPromise) {
      const opening = new Promise((resolve, reject) => {
        const factory = 'indexedDB' in storeOptions ? storeOptions.indexedDB : globalThis.indexedDB;
        if (!factory) throw new Error('This browser has no IndexedDB storage.');
        const req = factory.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const d = req.result;
          if (!d.objectStoreNames.contains('kv')) {
            // A browser clearing site data drops the connection and its
            // entire database. The new store has no revision to match.
            d.createObjectStore('kv');
            savedRevision = undefined;
          }
          if (!d.objectStoreNames.contains('fabrics')) d.createObjectStore('fabrics', { keyPath: 'id' });
        };
        req.onblocked = () => {
          // Let startup report unavailable storage even if an older tab
          // keeps the upgrade blocked. Release a late connection.
          req.onsuccess = () => req.result.close();
          reject(new Error('Close other Quilt Designer tabs and reload to finish updating browser storage.'));
        };
        req.onsuccess = () => {
          const d = req.result;
          const dropped = () => {
            if (dbPromise === opening) dbPromise = null;
            markLibrary();
          };
          d.onclose = dropped;
          d.onversionchange = () => {
            d.close();
            dropped();
          };
          resolve(d);
        };
        req.onerror = () => reject(req.error);
      }).catch((cause) => {
        if (dbPromise === opening) dbPromise = null;
        throw new StorageUnavailable(errorText(cause), { cause });
      });
      dbPromise = opening;
    }
    return dbPromise;
  }

  async function closeDatabase() {
    // IDBDatabase.close() lets pending transactions finish. Drain them before
    // switching connections so an old completion cannot set the new revision.
    await Promise.all(writesInFlight);
    const pending = dbPromise;
    dbPromise = null;
    if (pending) await pending.then((d) => d.close(), () => {});
  }

  // The revision covers both the quilt and its palette. Keep it in a small
  // separate row so even a lock change can check it without reading the tree
  // or any photos. Existing databases start with no revision.
  let savedRevision;
  async function tx(names, mode, fn) {
    const d = await db();
    return new Promise((resolve, reject) => {
      const t = d.transaction(names, mode);
      const kv = t.objectStore('kv');
      const revision = kv.get('revision');
      const writing = mode === 'readwrite';
      const next = writing && uid('revision');
      t.onabort = () => reject(t.error || new Error('The browser cancelled the save.'));
      t.oncomplete = () => {
        // IndexedDB serializes transactions that write kv. A queued save
        // must see our previous commit, but never the token of an abort.
        if (writing) savedRevision = next;
        resolve(revision.result);
      };
      if (!writing) return fn(kv, t);
      revision.onsuccess = () => {
        try {
          if (revision.result !== savedRevision) throw new SaveConflict('Another tab saved a different version.');
          fn(kv, t);
          kv.put(next, 'revision');
        } catch (error) {
          t.abort();
          reject(error);
        }
      };
    });
  }

  let status = { ok: true };
  // Until a transaction succeeds each outstanding save must include the
  // library edits. A newer edit or a lost connection invalidates its receipt.
  const dirtyFabrics = new Set();
  let rewriteLibrary = false;
  let libraryRevision = 0;

  function markFabric(id) {
    dirtyFabrics.add(id);
    libraryRevision++;
  }

  function markLibrary() {
    rewriteLibrary = true;
    libraryRevision++;
  }

  const writesInFlight = new Set();
  let writesHeld = false;

  function saveStatus() {
    return { ...status };
  }

  function setSaveStatus(next) {
    const changed = next.ok !== status.ok || next.reason !== status.reason;
    status = next;
    if (changed) emit('save-status');
  }

  function saveFailed(err) {
    if (err instanceof SaveConflict) {
      writesHeld = true;
      setSaveStatus({ ok: false, reason: 'conflict', message: err.message });
      return;
    }
    let reason = 'error';
    if (err instanceof StorageUnavailable) reason = 'unavailable';
    else if (err && err.name === 'QuotaExceededError') reason = 'quota';
    setSaveStatus({ ok: false, reason, message: errorText(err) });
  }

  function holdWrites(err) {
    writesHeld = true;
    const reason = err instanceof StorageUnavailable ? 'unavailable' : 'unread';
    setSaveStatus({ ok: false, reason, message: errorText(err) });
  }

  function resumeWrites() {
    // New/Open can replace an unreadable quilt. Only reloading can accept
    // another tab's newer version as the starting point for edits.
    if (status.reason !== 'conflict') writesHeld = false;
  }

  function write(storeNames, fn) {
    if (writesHeld) return Promise.resolve(false);
    const revision = libraryRevision;
    const done = tx(storeNames, 'readwrite', fn).then(
      () => {
        if (revision === libraryRevision) {
          dirtyFabrics.clear();
          rewriteLibrary = false;
          setSaveStatus({ ok: true });
        }
        return true;
      },
      (err) => {
        if (storeNames.includes('fabrics')) rewriteLibrary = true;
        saveFailed(err);
        return false;
      }
    );
    writesInFlight.add(done);
    done.then(() => writesInFlight.delete(done));
    return done;
  }

  async function readStored() {
    try {
      // A second tab can save while this one opens. Read one consistent version.
      let project, fabrics;
      const revision = await tx(['kv', 'fabrics'], 'readonly', (kv, t) => {
        project = kv.get('project');
        fabrics = t.objectStore('fabrics').getAll();
      });
      return { ok: true, revision, project: project.result, fabrics: fabrics.result };
    } catch (error) {
      return { ok: false, error };
    }
  }

  let saveTimer = null;
  let pendingLoad = null;
  function scheduleSave(reason) {
    pendingLoad = null;
    // A completed fabric dialog or upload can be followed by a reload.
    // Start its atomic save now. Staged fabrics save with their quilt edit.
    if (reason === 'fabrics') return saveProject();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveProject, 400);
  }

  function saveProject(options = {}) {
    pendingLoad = null;
    clearTimeout(saveTimer);
    saveTimer = null;
    const project = {
      version: FORMAT,
      name: state.name,
      quilt: quiltFieldsOf(state.quilt),
      shapes: storedShapes(state.shapes),
      blocks: state.blocks,
      layout: Q.mixedGrids.stored(state),
      order: state.order,
      locked: state.locked,
      fabricOrder: state.fabrics.map((f) => f.id),
      starterLevel: STARTER_LEVEL,
    };
    if (options.rewriteFabrics) markLibrary();
    // Capture both stores now. The database may still be opening when a
    // second quilt replaces this one, or a fabric is updated in place.
    const rewrite = rewriteLibrary;
    const changes = new Map();
    if (rewrite || dirtyFabrics.size) {
      if (!rewrite) for (const id of dirtyFabrics) changes.set(id, null);
      for (const f of state.fabrics) if (rewrite || dirtyFabrics.has(f.id)) changes.set(f.id, { ...f });
    }
    return write(rewrite || changes.size ? ['kv', 'fabrics'] : ['kv'], (kv, t) => {
      kv.put(project, 'project');
      if (!rewrite && !changes.size) return;
      const fabrics = t.objectStore('fabrics');
      if (rewrite) fabrics.clear();
      for (const [id, f] of changes) {
        if (f) fabrics.put(f);
        else fabrics.delete(id);
      }
    });
  }

  async function saveNow() {
    saveProject();
    await Promise.all(writesInFlight);
    return saveStatus();
  }

  // ---------------- Format 2 open & project I/O ----------------
  let repairsAtOpen = NO_REPAIRS;
  function lastRepairs() {
    return JSON.parse(JSON.stringify(repairsAtOpen));
  }

  let shapesAddedAtOpen = 0;
  let isLevelBehindAtOpen = false;
  function lastShapesAdded() {
    return shapesAddedAtOpen;
  }

  function openedV2(data, fabrics, level, repairs) {
    const read = Q.layoutChecks.readTree({ ...data, fabrics }, data.shapes, repairs);
    if (!read.ok) throw read.error;
    const added = level === null ? [] : starterShapesLacking(read.shapes, level);
    const quilt = quiltFieldsOf(repairQuilt(quiltFieldsOf(data.quilt), repairs));
    return { quilt, shapes: read.shapes.concat(added), fabrics: read.fabrics, tree: read.tree, added: added.length };
  }

  const UNKNOWN_RECORD = 'The saved quilt has a version Quilt Designer cannot read.';

  function storedState(project, fabrics) {
    if (!project || !project.quilt) throw new Error('The saved project holds no quilt.');
    if (!hasOwn(project, 'version') || !(Number(project.version) >= FORMAT)) throw new Error(UNKNOWN_RECORD);
    const repairs = { ...NO_REPAIRS };
    const level = starterLevelOf(project);
    const opened = openedV2(project, fabrics, level, repairs);
    const byId = new Map(opened.fabrics.map((f) => [f.id, f]));
    const ordered = (Array.isArray(project.fabricOrder) ? project.fabricOrder : []).map((id) => byId.get(id)).filter(Boolean);
    for (const f of opened.fabrics) if (!ordered.includes(f)) ordered.push(f);
    return {
      opened: { ...opened, name: nameOrUntitled(project.name), fabrics: ordered, locked: !!project.locked },
      repairs,
      shapesAdded: opened.added,
      isLevelBehind: level < STARTER_LEVEL,
    };
  }

  function putOpened({ name, quilt, shapes, fabrics, tree, locked }) {
    if (fabrics !== state.fabrics) {
      for (const id of fabricAssets.keys()) releaseFabricAsset(id);
    }
    state.name = name;
    state.quilt = quilt;
    state.fabrics = fabrics;
    state.locked = locked;
    putTree(tree, shapes);
  }

  function openStoredQuilt(project, fabrics) {
    try {
      const { opened, repairs, shapesAdded, isLevelBehind } = storedState(project, fabrics);
      putOpened(opened);
      repairsAtOpen = repairs;
      shapesAddedAtOpen = shapesAdded;
      isLevelBehindAtOpen = isLevelBehind;
      return { ok: true };
    } catch (error) {
      return { ok: false, error };
    }
  }

  function openBlankQuilt(keepLibrary) {
    const library = libraryOf(state.shapes);
    const shapes = keepLibrary && library.length ? library : defaultShapes();
    const fabrics = keepLibrary && state.fabrics.length ? state.fabrics : defaultFabrics();
    putOpened({ name: UNTITLED, quilt: defaultQuilt(), shapes, fabrics, tree: blankTree(), locked: false });
    repairsAtOpen = NO_REPAIRS;
    shapesAddedAtOpen = 0;
    isLevelBehindAtOpen = false;
  }

  async function load() {
    clearTimeout(saveTimer);
    const read = readStored();
    pendingLoad = read;
    const stored = await read;
    // A newer load, New, Open or edit supersedes this request.
    if (pendingLoad !== read) return;
    pendingLoad = null;
    if (stored.ok) {
      savedRevision = stored.revision;
      dirtyFabrics.clear();
      rewriteLibrary = false;
    }
    if (stored.ok && stored.project === undefined) {
      writesHeld = false;
      newProject(true);
    } else {
      const opened = stored.ok ? openStoredQuilt(stored.project, stored.fabrics) : stored;
      if (!opened.ok) {
        holdWrites(opened.error);
        openBlankQuilt(true);
      } else if (writesHeld) {
        writesHeld = false;
        setSaveStatus({ ok: true });
      }
      if (opened.ok && (wasRepaired(repairsAtOpen) || isLevelBehindAtOpen)) {
        saveProject({ rewriteFabrics: wasRepaired(repairsAtOpen) });
      }
    }
    resetHistory();
    emit('load');
  }

  function newProject(keepLibrary) {
    openBlankQuilt(keepLibrary);
    resumeWrites();
    saveProject({ rewriteFabrics: true });
    resetHistory();
    emit('load');
  }

  function exportProjectFile(project = state) {
    return JSON.stringify(
      {
        app: 'quilt-designer',
        version: FORMAT,
        name: project.name,
        quilt: fileQuiltOf(project.quilt),
        locked: project.locked,
        shapes: storedShapes(project.shapes),
        fabrics: project.fabrics,
        blocks: project.blocks,
        layout: Q.mixedGrids.stored(project),
        order: project.order,
      },
      null,
      1
    );
  }

  const NOT_A_QUILT_FILE = 'This file is not a Quilt Designer project.';
  const FORMAT_1_FILE =
    'This quilt was saved in format 1: convert it to format 2 with node scripts/upgrade-v1-quilt.mjs.';

  // Reading a file for the block library must not open it, release the current
  // quilt's pictures, change its undo history or queue an autosave.
  function readProjectFile(data) {
    if (!data || data.app !== 'quilt-designer') throw new Error(NOT_A_QUILT_FILE);
    if (!(Number(data.version) >= FORMAT)) {
      if (Array.isArray(data.pieces)) throw new Error(FORMAT_1_FILE);
      throw new Error(NOT_A_QUILT_FILE);
    }
    const repairs = { ...NO_REPAIRS };
    const opened = openedV2(data, data.fabrics, null, repairs);
    return { opened: { ...opened, name: nameOrUntitled(data.name), locked: !!data.locked }, repairs };
  }

  function importProjectFile(text) {
    const { opened, repairs } = readProjectFile(JSON.parse(text));
    putOpened(opened);
    repairsAtOpen = repairs;
    shapesAddedAtOpen = 0;
    isLevelBehindAtOpen = false;
    resumeWrites();
    saveProject({ rewriteFabrics: true });
    resetHistory();
    emit('load');
  }

  // ---------------- mutations used by the UI ----------------
  function applyDesign(change, prepare) {
    if (state.locked && change.layout !== false) return { applied: false, reason: 'locked' };
    if (change.ok && change.baseRevision !== designRevision) {
      return { applied: false, reason: 'stale', message: 'The quilt changed. Preview this edit again.' };
    }
    const prepared = prepare(state, change);
    if (!prepared.ok) return { applied: false, reason: 'refused', message: prepared.message };
    if (!prepared.unchanged) {
      putPrepared(prepared.project);
      commit(prepared.changesLibrary ? 'shapes' : 'quilt');
    }
    return { applied: true };
  }

  function rename(name) {
    state.name = nameOrUntitled(name.trim());
    commit('name');
  }

  function setViewSettings(fields) {
    for (const key of ['showGrid', 'snapGrid', 'snapPieces', 'seams']) {
      if (typeof fields[key] === 'boolean') state.quilt[key] = fields[key];
    }
    for (const key of ['gridSize', 'snapStep']) {
      if (isSize(fields[key])) state.quilt[key] = fields[key];
    }
    for (const key of ['background', 'seamColor']) {
      if (hasOwn(fields, key)) state.quilt[key] = colourOr(fields[key], state.quilt[key]);
    }
    commit('quilt');
  }

  function setLocked(locked) {
    state.locked = !!locked;
    saveProject();
    emit('lock');
  }

  function setCuttingSettings(changes) {
    if (!isPlainObject(changes)) return;
    const raw = {};
    for (const key of CUTTING_FIELDS) if (hasOwn(changes, key)) raw[key] = unquoted(changes[key]);
    const used = Q.cutPlan.settings(raw);
    for (const { field, key } of Q.cutPlan.settingFields) {
      if (hasOwn(raw, field)) state.quilt[field] = used[key];
    }
    saveProject();
    emit('cutting');
  }

  const guideValueWritten = (key, value) => (key === 'sewing' ? cleanedSewing(value) : key === 'bindingGrain' ? cleanedBindingGrain(value) : value);

  function setGuideState(changes) {
    if (!isPlainObject(changes)) return;
    const fields = GUIDE_STATE_FIELDS.filter((key) => hasOwn(changes, key));
    if (!fields.length) return;
    for (const key of fields) putGuideField(state.quilt, key, guideValueWritten(key, changes[key]));
    saveProject();
    // A batch that also changes stock or sewing must still refresh fabric amounts.
    emit(fields.length === 1 && fields[0] === 'cutDone' ? 'cut-progress' : 'cutting');
  }

  const FABRIC_MUTABLE_LIST = Object.freeze({
    color: Object.freeze(recordFields.colorFabric.filter((k) => k !== 'id')),
    image: Object.freeze(recordFields.imageFabric.filter((k) => k !== 'id')),
  });
  const MUTABLE_FABRIC_FIELDS = Object.freeze({
    color: new Set(FABRIC_MUTABLE_LIST.color),
    image: new Set(FABRIC_MUTABLE_LIST.image),
  });

  function newFabric(fabric, id) {
    if (!isPlainObject(fabric)) throw new TypeError('Fabric must be an object.');
    const kind = fabric.kind;
    if (!hasOwn(FABRIC_MUTABLE_LIST, kind)) throw new TypeError('Unsupported fabric kind.');
    if (!isOwnId(id)) throw new TypeError('Invalid fabric identifier.');
    const rest = knownFieldsOf(fabric, FABRIC_MUTABLE_LIST[kind]);
    const f = {
      id,
      ...rest,
      name: nameOr(rest.name, UNNAMED_FABRIC),
      kind,
      ...(kind === 'color'
        ? { color: colourOr(rest.color, FALLBACK_FABRIC_COLOUR) }
        : { dataUrl: normalizedDataUrl(rest.dataUrl), widthIn: positiveOr(rest.widthIn, DEFAULT_PICTURE_WIDTH) }),
    };
    if (typeof f.boughtAs !== 'string') delete f.boughtAs;
    if (f.directional !== true) delete f.directional;
    return f;
  }

  // Prepare a compound edit without writes, notifications or object URL changes.
  // Additions need explicit ids because the proposed layout already refers to them.
  function fabricsAfter({ fabrics = [], removedFabricIds = [] }, current) {
    if (!fabrics.length && !removedFabricIds.length) return current;
    const taken = new Set(current.map((f) => f.id));
    const removed = new Set(removedFabricIds);
    const kept = current.filter((f) => !removed.has(f.id));
    for (const fabric of fabrics) {
      const f = newFabric(fabric, fabric?.id);
      if (taken.has(f.id)) throw new TypeError('Fabric id must be unique.');
      if (f.kind === 'image' && (!isSize(f.imgW) || !isSize(f.imgH))) throw new TypeError('Missing fabric image dimensions.');
      taken.add(f.id);
      kept.push(f);
    }
    return kept;
  }

  function addFabric(fabric, options = {}) {
    const f = newFabric(fabric, fabric?.id === undefined ? uid('fab') : fabric.id);
    if (fabricById(f.id)) throw new TypeError('Fabric id must be unique.');
    state.fabrics.push(f);
    markFabric(f.id);
    if (options.commit !== false) commit('fabrics');
    return f;
  }

  function updateFabric(id, changes) {
    const f = fabricById(id);
    if (!f || !isPlainObject(changes)) return;
    const nextKind = hasOwn(changes, 'kind') && changes.kind !== undefined ? changes.kind : f.kind;
    if (!hasOwn(MUTABLE_FABRIC_FIELDS, nextKind)) throw new TypeError('Unsupported fabric kind.');
    const allowed = MUTABLE_FABRIC_FIELDS[nextKind];
    const nextDataUrl =
      nextKind === 'image' && (hasOwn(changes, 'dataUrl') || f.kind !== 'image')
        ? normalizedDataUrl(hasOwn(changes, 'dataUrl') ? changes.dataUrl : f.dataUrl)
        : null;
    const kindChanged = nextKind !== f.kind;
    const hadImage = f.kind === 'image';
    let touched = false;
    for (const [k, v] of Object.entries(changes)) {
      if (!allowed.has(k)) continue;
      touched = true;
      if (k === 'directional') {
        if (v === true) f.directional = true;
        else delete f.directional;
      } else if (k === 'boughtAs') {
        if (typeof v === 'string') f.boughtAs = v;
        else delete f.boughtAs;
      } else if (k === 'color') {
        f.color = colourOr(v, FALLBACK_FABRIC_COLOUR);
      } else if (k === 'dataUrl') {
        f.dataUrl = nextDataUrl;
      } else if (k === 'widthIn') {
        f.widthIn = positiveOr(v, DEFAULT_PICTURE_WIDTH);
      } else if (k === 'name') {
        if (typeof v === 'string') f.name = v;
      } else if (k === 'imgW' || k === 'imgH') {
        if (isSize(v)) f[k] = v;
      } else if (v === undefined) {
        delete f[k];
      } else {
        f[k] = v;
      }
    }
    if (!touched) return;
    if (kindChanged) {
      if (nextKind === 'image') {
        delete f.color;
        f.dataUrl = nextDataUrl;
        f.widthIn = positiveOr(f.widthIn, DEFAULT_PICTURE_WIDTH);
      } else {
        delete f.dataUrl;
        delete f.imgW;
        delete f.imgH;
        delete f.widthIn;
        f.color = colourOr(f.color, FALLBACK_FABRIC_COLOUR);
      }
    }
    if (hadImage && (kindChanged || hasOwn(changes, 'dataUrl'))) releaseFabricAsset(id);
    markFabric(f.id);
    commit('fabrics');
  }

  function removeFabric(id, options = {}) {
    state.fabrics = state.fabrics.filter((f) => f.id !== id);
    releaseFabricAsset(id);
    markFabric(id);
    if (options.commit !== false) commit('fabrics');
  }

  Q.store = {
    state,
    uid,
    RASTER_IMAGE_MIMES,
    subscribe,
    onDesignChange,
    emit,
    revisionOf,
    applyDesign,
    rename,
    setViewSettings,
    fabricsAfter,
    sameValue,
    commit,
    undo,
    redo,
    snapshot,
    canUndo: () => history.past.length > 0,
    canRedo: () => history.future.length > 0,
    pieceOrLibraryEdits: () => pieceOrLibraryEdits,
    setLocked,
    setCuttingSettings,
    setGuideState,
    load,
    newProject,
    saveNow,
    saveStatus,
    lastRepairs,
    lastShapesAdded,
    NO_REPAIRS,
    recordFields,
    FORMAT_1_FILE,
    closeDatabase,
    exportProjectFile,
    readProjectFile,
    importProjectFile,
    shapeById,
    fabricById,
    fabricAsset,
    addFabric,
    updateFabric,
    removeFabric,
    defaultShapes,
  };
})((globalThis.Q = globalThis.Q || {}));
