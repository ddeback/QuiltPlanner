/* Project state, undo/redo history and browser persistence (IndexedDB). */
(function (Q) {
  'use strict';

  const uid = (prefix) => prefix + '_' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);

  function defaultShapes() {
    const g = Q.geo;
    const mk = (name, type, params) => ({ id: uid('shp'), name, type, params, points: g.buildShape(type, params) });
    return [
      mk('Square', 'square', { size: 3 }),
      mk('Rectangle', 'rectangle', { w: 6, h: 3 }),
      mk('Half-square triangle', 'hst', { size: 3 }),
      mk('Quarter-square triangle', 'qst', { size: 6 }),
      mk('Flying geese', 'isoTriangle', { w: 6, h: 3 }),
      mk('Equilateral triangle', 'equilateral', { size: 4 }),
      mk('60° diamond', 'diamond', { w: 2, h: 3.4641 }),
      mk('Hexagon', 'hexagon', { side: 2 }),
      mk('Parallelogram', 'parallelogram', { w: 4, h: 2, slant: 2 }),
      mk('Quarter circle', 'quarterCircle', { r: 3 }),
      mk("Drunkard's path", 'drunkardsPath', { size: 3, r: 2 }),
      mk('Octagon', 'octagon', { side: 1.25 }),
    ];
  }

  const SOLIDS = [
    ['Cream', '#f3ead8'],
    ['Blush', '#e9b8b0'],
    ['Terracotta', '#c8664a'],
    ['Mustard', '#d9a441'],
    ['Sage', '#9fb393'],
    ['Teal', '#2f7f86'],
    ['Navy', '#22344f'],
    ['Charcoal', '#3a3a3c'],
  ];

  function defaultFabrics() {
    const solids = SOLIDS.map(([name, color]) => ({ id: uid('fab'), name, kind: 'color', color }));
    return solids.concat(Q.samples ? Q.samples.makeSampleFabrics(uid) : []);
  }

  function defaultQuilt() {
    return {
      width: 36,
      height: 36,
      background: '#fbfaf7',
      gridSize: 1,
      snapStep: 0.5,
      showGrid: true,
      snapGrid: true,
      snapPieces: true,
      seams: true,
      seamColor: '#2b2b2b',
      seamAllowance: 0.25,
      fabricWidth: 40,
      wastePercent: 10,
      backingOverage: 4,
      bindingStripWidth: 2.5,
      copies: 1,
    };
  }

  // Cutting settings are saved with the project but kept out of undo history, like the layout lock.
  const CUTTING_FIELDS = ['seamAllowance', 'fabricWidth', 'wastePercent', 'backingOverage', 'bindingStripWidth', 'copies'];
  const isCuttingField = (key) => CUTTING_FIELDS.includes(key);
  const cuttingSettingsOf = (quilt) => Object.fromEntries(Object.entries(quilt).filter(([k]) => isCuttingField(k)));
  const withoutCuttingSettings = (quilt) => Object.fromEntries(Object.entries(quilt).filter(([k]) => !isCuttingField(k)));

  // ---------------- state ----------------
  const state = {
    name: 'Untitled quilt',
    quilt: defaultQuilt(),
    shapes: [],
    fabrics: [],
    pieces: [],
    locked: false, // layout lock: saved with the project but kept out of undo history
  };

  const listeners = new Set();
  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }
  function emit(reason) {
    for (const fn of listeners) fn(reason);
  }

  const shapeById = (id) => state.shapes.find((s) => s.id === id);
  const fabricById = (id) => state.fabrics.find((f) => f.id === id);
  const pieceById = (id) => state.pieces.find((p) => p.id === id);

  // ---------------- fabric images ----------------
  // Each image fabric gets an object URL (cheap to reference from SVG) and a decoded Image.
  const fabricAssets = new Map(); // id -> { url, img, ready }

  function dataUrlToBlob(dataUrl) {
    const [head, body] = dataUrl.split(',');
    const mime = (head.match(/data:([^;]+)/) || [])[1] || 'image/png';
    const bin = atob(body);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }

  function fabricAsset(fabric) {
    if (!fabric || fabric.kind !== 'image') return null;
    let a = fabricAssets.get(fabric.id);
    if (!a) {
      const url = URL.createObjectURL(dataUrlToBlob(fabric.dataUrl));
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

  // ---------------- history ----------------
  // Snapshots hold fabric metadata but not image data (it can be large). Photos stay in fabricImages
  // for the session instead, so undoing a delete brings the photo back.
  const history = { past: [], future: [], limit: 150 };
  const fabricImages = new Map(); // fabric id -> dataUrl

  function withoutImage(fabric) {
    const { dataUrl, ...meta } = fabric;
    return meta;
  }

  const snapshot = () =>
    JSON.stringify({
      name: state.name,
      quilt: withoutCuttingSettings(state.quilt),
      shapes: state.shapes,
      fabrics: state.fabrics.map(withoutImage),
      pieces: state.pieces,
    });

  function rememberImages() {
    for (const f of state.fabrics) if (f.dataUrl) fabricImages.set(f.id, f.dataUrl);
  }

  let lastSnap = null;
  function resetHistory() {
    history.past = [];
    history.future = [];
    fabricImages.clear();
    rememberImages();
    lastSnap = snapshot();
  }

  // Call after any user-visible change that should be undoable.
  function commit(reason = 'change') {
    const snap = snapshot();
    if (snap === lastSnap) return;
    rememberImages();
    history.past.push(lastSnap);
    if (history.past.length > history.limit) history.past.shift();
    history.future = [];
    lastSnap = snap;
    scheduleSave();
    emit(reason);
  }

  function restore(snap) {
    const s = JSON.parse(snap);
    state.name = s.name;
    state.quilt = { ...s.quilt, ...cuttingSettingsOf(state.quilt) };
    state.shapes = s.shapes;
    restoreFabrics(s.fabrics);
    state.pieces = s.pieces;
    lastSnap = snap;
    scheduleSave();
    emit('history');
  }

  // Rebuilds the library from snapshot metadata plus the session's images, then brings IndexedDB and
  // the object URLs in line: fabrics that came back or changed are written, ones that went are deleted.
  function restoreFabrics(metas) {
    const current = new Map(state.fabrics.map((f) => [f.id, f]));
    state.fabrics = metas.map((meta) => {
      const f = fabricImages.has(meta.id) ? { ...meta, dataUrl: fabricImages.get(meta.id) } : meta;
      const old = current.get(meta.id);
      current.delete(meta.id);
      if (old && old.dataUrl === f.dataUrl && JSON.stringify(withoutImage(old)) === JSON.stringify(meta)) return old;
      if (old && old.dataUrl !== f.dataUrl) releaseFabricAsset(f.id);
      saveFabric(f);
      return f;
    });
    for (const id of current.keys()) {
      releaseFabricAsset(id);
      deleteFabricRecord(id);
    }
  }

  function undo() {
    if (!history.past.length) return false;
    history.future.push(lastSnap);
    restore(history.past.pop());
    return true;
  }

  function redo() {
    if (!history.future.length) return false;
    history.past.push(lastSnap);
    restore(history.future.pop());
    return true;
  }

  // ---------------- persistence ----------------
  // A page may set QUILT_STORE_OPTIONS = { dbName, indexedDB } before this file loads; the test page
  // does, so tests never touch the real autosave. The app sets neither.
  const storeOptions = window.QUILT_STORE_OPTIONS || {};
  const DB_NAME = storeOptions.dbName || 'quilt-designer';
  // IndexedDB is missing, refused (some private modes) or failed to open.
  class StorageUnavailable extends Error {}
  const errorText = (err) => (err && err.message) || String(err);

  let dbPromise = null;
  function db() {
    if (!dbPromise) {
      const opening = new Promise((resolve, reject) => {
        const factory = 'indexedDB' in storeOptions ? storeOptions.indexedDB : window.indexedDB;
        if (!factory) throw new Error('This browser has no IndexedDB storage.');
        const req = factory.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          const d = req.result;
          d.createObjectStore('kv');
          d.createObjectStore('fabrics', { keyPath: 'id' });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      }).catch((cause) => {
        if (dbPromise === opening) dbPromise = null; // the next save tries again
        throw new StorageUnavailable(errorText(cause), { cause });
      });
      dbPromise = opening;
    }
    return dbPromise;
  }

  // Drops the connection so the next read or write reopens it with the current QUILT_STORE_OPTIONS
  // (tests swap QUILT_STORE_OPTIONS.indexedDB this way).
  function closeDatabase() {
    const pending = dbPromise;
    dbPromise = null;
    // An open that failed has nothing to close; its failure was already reported.
    return pending ? pending.then((d) => d.close(), () => {}) : Promise.resolve();
  }

  // One transaction over storeNames; fn gets the first store and the transaction. Resolves with the
  // last request's result and rejects with the error that ended the transaction.
  async function tx(storeNames, mode, fn) {
    const names = [].concat(storeNames);
    const d = await db();
    return new Promise((resolve, reject) => {
      const t = d.transaction(names, mode);
      // A failed request aborts its transaction, and a full disk (QuotaExceededError) only shows as an abort.
      t.onabort = () => reject(t.error || new Error('The browser cancelled the save.'));
      let result;
      try {
        result = fn(t.objectStore(names[0]), t);
      } catch (err) {
        t.abort(); // no partial writes
        throw err;
      }
      t.oncomplete = () => resolve(result && 'result' in result ? result.result : true);
    });
  }

  // ---------------- save status ----------------
  let status = { ok: true };
  // A fabric write failed, so the stored library may be stale: saving is not ok until the next
  // project save has rewritten it.
  let fabricsUnsaved = false;
  const writesInFlight = new Set();

  function saveStatus() {
    return { ...status };
  }

  function setSaveStatus(next) {
    const changed = next.ok !== status.ok || next.reason !== status.reason;
    status = next;
    if (changed) emit('save-status');
  }

  function saveFailed(err) {
    let reason = 'error';
    if (err instanceof StorageUnavailable) reason = 'unavailable';
    else if (err && err.name === 'QuotaExceededError') reason = 'quota';
    setSaveStatus({ ok: false, reason, message: errorText(err) });
  }

  // Every write reports to saveStatus and resolves true or false, never rejects, so callers may fire and forget.
  function write(storeNames, fn) {
    const done = tx(storeNames, 'readwrite', fn).then(
      () => {
        if (!fabricsUnsaved) setSaveStatus({ ok: true });
        return true;
      },
      (err) => {
        if ([].concat(storeNames).includes('fabrics')) fabricsUnsaved = true;
        saveFailed(err);
        return false;
      }
    );
    writesInFlight.add(done);
    done.then(() => writesInFlight.delete(done));
    return done;
  }

  // Reads fall back to null so the app keeps working in memory; the failure shows in saveStatus.
  async function read(storeName, fn) {
    try {
      return await tx(storeName, 'readonly', fn);
    } catch (err) {
      saveFailed(err);
      return null;
    }
  }

  let saveTimer = null;
  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveProject, 400);
  }

  function saveProject() {
    const project = {
      name: state.name,
      quilt: state.quilt,
      shapes: state.shapes,
      pieces: state.pieces,
      locked: state.locked,
      fabricOrder: state.fabrics.map((f) => f.id),
    };
    const rewriteFabrics = fabricsUnsaved;
    fabricsUnsaved = false; // a failed rewrite sets it again
    return write(rewriteFabrics ? ['kv', 'fabrics'] : 'kv', (kv, t) => {
      kv.put(project, 'project');
      if (rewriteFabrics) putAllFabrics(t.objectStore('fabrics'), state.fabrics);
    });
  }

  // Writes the project now instead of after the autosave delay, and resolves with saveStatus() once
  // every write started so far has finished.
  async function saveNow() {
    clearTimeout(saveTimer);
    saveProject();
    await Promise.all(writesInFlight);
    return saveStatus();
  }

  function saveFabric(f) {
    return write('fabrics', (s) => s.put(f));
  }

  function deleteFabricRecord(id) {
    return write('fabrics', (s) => s.delete(id));
  }

  function putAllFabrics(fabricStore, fabrics) {
    fabricStore.clear();
    for (const f of fabrics) fabricStore.put(f);
  }

  function replaceAllFabrics(fabrics) {
    return write('fabrics', (s) => putAllFabrics(s, fabrics));
  }

  // A hand-edited or damaged project could be drawn at one size or hand and planned at another. Each value goes
  // through Number() (so "2" is 2): a scale must be finite and above 0, else 1; a flip below 0 is -1, else 1.
  function repairPiece(piece) {
    const scale = Number(piece.scale);
    const flip = (v) => (Number(v) < 0 ? -1 : 1);
    return { ...piece, scale: Number.isFinite(scale) && scale > 0 ? scale : 1, flipX: flip(piece.flipX), flipY: flip(piece.flipY) };
  }

  async function load() {
    const project = await read('kv', (s) => s.get('project'));
    const fabrics = await read('fabrics', (s) => s.getAll());
    if (project && project.quilt) {
      const byId = new Map((fabrics || []).map((f) => [f.id, f]));
      const ordered = (project.fabricOrder || []).map((id) => byId.get(id)).filter(Boolean);
      for (const f of fabrics || []) if (!ordered.includes(f)) ordered.push(f);
      state.name = project.name || 'Untitled quilt';
      state.quilt = { ...defaultQuilt(), ...project.quilt };
      state.shapes = project.shapes || [];
      state.fabrics = ordered;
      state.pieces = (project.pieces || []).map(repairPiece);
      state.locked = !!project.locked;
    } else {
      newProject(true);
    }
    resetHistory();
    emit('load');
  }

  function newProject(keepLibrary) {
    const shapes = keepLibrary && state.shapes.length ? state.shapes : defaultShapes();
    const fabrics = keepLibrary && state.fabrics.length ? state.fabrics : defaultFabrics();
    state.name = 'Untitled quilt';
    state.quilt = defaultQuilt();
    state.shapes = shapes;
    state.fabrics = fabrics;
    state.pieces = [];
    state.locked = false;
    replaceAllFabrics(fabrics);
    saveProject();
    resetHistory();
    emit('load');
  }

  // ---------------- project files ----------------
  function exportProjectFile() {
    return JSON.stringify(
      {
        app: 'quilt-designer',
        version: 1,
        name: state.name,
        quilt: state.quilt,
        shapes: state.shapes,
        fabrics: state.fabrics,
        pieces: state.pieces,
        locked: state.locked,
      },
      null,
      1
    );
  }

  function importProjectFile(text) {
    const data = JSON.parse(text);
    if (!data || data.app !== 'quilt-designer' || !Array.isArray(data.pieces)) {
      throw new Error('This file is not a Quilt Designer project.');
    }
    const pieces = data.pieces.map(repairPiece); // before any state changes, so a piece that cannot be read leaves the open quilt alone
    for (const id of fabricAssets.keys()) releaseFabricAsset(id);
    state.name = data.name || 'Untitled quilt';
    state.quilt = { ...defaultQuilt(), ...data.quilt };
    state.shapes = data.shapes || [];
    state.fabrics = data.fabrics || [];
    state.pieces = pieces;
    state.locked = !!data.locked;
    replaceAllFabrics(state.fabrics);
    saveProject();
    resetHistory();
    emit('load');
  }

  // ---------------- mutations used by the UI ----------------
  function setLocked(locked) {
    state.locked = !!locked;
    saveProject();
    emit('lock');
  }

  function setCuttingSettings(changes) {
    for (const key of CUTTING_FIELDS) if (Object.prototype.hasOwnProperty.call(changes, key)) state.quilt[key] = changes[key];
    saveProject();
    emit('cutting');
  }

  // { commit: false } leaves the undo step to the caller's own commit, so a pattern import that adds
  // several fabrics and then its pieces stays one step.
  function addFabric(fabric, options = {}) {
    const f = { id: uid('fab'), ...fabric };
    state.fabrics.push(f);
    saveFabric(f);
    if (options.commit === false) emit('fabrics');
    else commit('fabrics');
    return f;
  }

  function updateFabric(id, changes) {
    const f = fabricById(id);
    if (!f) return;
    Object.assign(f, changes);
    saveFabric(f);
    commit('fabrics');
  }

  function removeFabric(id) {
    state.fabrics = state.fabrics.filter((f) => f.id !== id);
    for (const p of state.pieces) if (p.fabricId === id) p.fabricId = null;
    releaseFabricAsset(id);
    deleteFabricRecord(id);
    commit('fabrics');
  }

  function moveFabric(id, toIndex) {
    const i = state.fabrics.findIndex((f) => f.id === id);
    if (i < 0) return;
    const [f] = state.fabrics.splice(i, 1);
    state.fabrics.splice(Math.max(0, Math.min(toIndex, state.fabrics.length)), 0, f);
    commit('fabrics');
  }

  Q.store = {
    state,
    uid,
    subscribe,
    emit,
    commit,
    undo,
    redo,
    snapshot,
    canUndo: () => history.past.length > 0,
    canRedo: () => history.future.length > 0,
    setLocked,
    setCuttingSettings,
    load,
    newProject,
    saveNow,
    saveStatus,
    closeDatabase,
    exportProjectFile,
    importProjectFile,
    shapeById,
    fabricById,
    pieceById,
    fabricAsset,
    addFabric,
    updateFabric,
    removeFabric,
    moveFabric,
    defaultShapes,
  };
})((window.Q = window.Q || {}));
