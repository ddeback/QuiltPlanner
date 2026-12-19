/* Project state, undo/redo history and browser persistence (IndexedDB). The quilt is held as file format 2's tree
 * (Q.layout) with the view of it every reader draws from; a quilt in format 1 is upgraded as it opens. */
(function (Q) {
  'use strict';

  const uid = (prefix) => prefix + '_' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  // The format's id rule, the names that would reach an object's prototype, and what a plain object is, as Q.geo keeps
  // them for every file the app reads.
  const { isIdentifier, isPrototypeName, isPlainObject } = Q.geo;

  // The starting shapes, each with the level of the starting library that first held it. A saved quilt records the
  // level it has been brought to, so a later level's shapes are offered to it once.
  const STARTER_LEVEL = 1;
  const STARTER_SHAPES = [
    ['Square', 'square', { size: 3 }, 0],
    ['Rectangle', 'rectangle', { w: 6, h: 3 }, 0],
    ['Half-square triangle', 'hst', { size: 3 }, 0],
    ['Quarter-square triangle', 'qst', { size: 6 }, 0],
    ['Flying geese', 'isoTriangle', { w: 6, h: 3 }, 0],
    ['Equilateral triangle', 'equilateral', { size: 4 }, 0],
    ['60° diamond', 'angleDiamond', { side: 2, angle: 60 }, 0],
    ['45° diamond', 'angleDiamond', { side: 2, angle: 45 }, 1],
    ['30° diamond', 'angleDiamond', { side: 2, angle: 30 }, 1],
    ['Half diamond', 'halfDiamond', { side: 2 }, 1],
    ['Quarter diamond', 'quarterDiamond', { side: 2 }, 1],
    ['Hexagon', 'hexagon', { side: 2 }, 0],
    ['Half hexagon', 'halfHexagon', { side: 2 }, 1],
    ['Parallelogram', 'parallelogram', { w: 4, h: 2, slant: 2 }, 0],
    ['Quarter circle', 'quarterCircle', { r: 3 }, 0],
    ["Drunkard's path", 'drunkardsPath', { size: 3, r: 2 }, 0],
    ['Octagon', 'octagon', { side: 1.25 }, 0],
  ];

  // Each shape made gets sizes of its own, so no two libraries share one.
  const starterShape = ([name, type, params]) =>
    ({ id: uid('shp'), name, type, params: { ...params }, points: Q.geo.buildShape(type, params) });

  function defaultShapes() {
    return STARTER_SHAPES.map(starterShape);
  }

  // The starting shapes a level after `level` added, in the starting library's order.
  function starterShapesAfter(level) {
    return STARTER_SHAPES.filter(([, , , shapeLevel]) => shapeLevel > level).map(starterShape);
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
      ...Q.cutPlan.settingDefaults(),
    };
  }

  // The cutting guide's fields: its settings, and its state, what the quilter chooses or notes in the guide (the binding
  // fabric, the amounts on hand, the rows ticked as cut). Both are saved with the quilt but kept out of undo history, like
  // the layout lock. A quilt holds a field of the guide's state only while it has something in it.
  const CUTTING_FIELDS = Q.cutPlan.settingFields.map((f) => f.field);
  const GUIDE_STATE_FIELDS = ['bindingFabricId', 'onHand', 'cutDone', 'sewing'];
  const isGuideField = (key) => CUTTING_FIELDS.includes(key) || GUIDE_STATE_FIELDS.includes(key);
  const guideFieldsOf = (quilt) => Object.fromEntries(Object.entries(quilt).filter(([k]) => isGuideField(k)));
  const withoutGuideFields = (quilt) => Object.fromEntries(Object.entries(quilt).filter(([k]) => !isGuideField(k)));
  const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  // '', null, undefined or an object with no key: nothing to keep.
  const isEmptyGuideValue = (value) =>
    value === '' || value === null || value === undefined || (isPlainObject(value) && Object.keys(value).length === 0);

  // A new quilt's tree: an empty centre of the default quilt's size.
  function blankTree() {
    const { width, height } = defaultQuilt();
    return Q.layout.emptyTree(width, height);
  }

  const UNTITLED = 'Untitled quilt';
  // A quilt's name as it opens: the text given, when it is text with something in it.
  const nameOrUntitled = (value) => (typeof value === 'string' && value.trim() !== '' ? value : UNTITLED);
  // A shape's or fabric's name as it opens: the text given, else the name the shape builder or the fabric library gives
  // one left unnamed, silently. A name the format holds is text.
  const UNNAMED_SHAPE = 'Shape', UNNAMED_FABRIC = 'Fabric';
  const nameOr = (value, unnamed) => (typeof value === 'string' ? value : unnamed);

  // ---------------- state ----------------
  // The quilt as §7.8 of the format 2 design has it: the tree (blocks, layout, order) is the truth; pieces, shapes and
  // the quilt's width and height are the view of it, written with it by putTree alone.
  const state = {
    name: UNTITLED,
    quilt: defaultQuilt(),
    shapes: [],
    fabrics: [],
    pieces: [],
    locked: false, // layout lock: saved with the project but kept out of undo history
    ...blankTree(),
  };

  // The file format the app writes (design §7.1), as a file's and the saved record's `version`.
  const FORMAT = 2;

  // A library shape is one a quilter keeps; the view adds the layout's own shapes after them (§7.6), never saved. The
  // library of the view's shapes is the array the view was given, so the view keeps its answer.
  const libraryOf = (shapes) => Q.layout.libraryOf(shapes);

  // The library as a file and the record hold it (§7.2): a typed shape by its type and sizes, its outline built again
  // as it opens; only a drawn shape keeps its points.
  const withoutPoints = ({ points, ...shape }) => shape;
  const storedShapes = (shapes) => libraryOf(shapes).map((shape) => (shape.type === 'custom' ? shape : withoutPoints(shape)));

  // The tree into the state, with the view of it laid on the library: the pieces, the shapes and the quilt's size every
  // reader draws from.
  function putTree(tree, library) {
    const seen = Q.layout.view(tree, library);
    state.blocks = tree.blocks;
    state.layout = tree.layout;
    state.order = tree.order;
    state.pieces = seen.pieces;
    state.shapes = seen.shapes;
    state.quilt.width = seen.width;
    state.quilt.height = seen.height;
    freezeWritten();
  }

  // Under QUILT_STORE_OPTIONS.freezeTree (the test page) the tree and the view are frozen once written, so a write in
  // place throws, in strict code, where it is made, instead of slipping past the undo step and the redraw. The quilt
  // stays open: the guide's settings and choices are written on it in place.
  function freezeWritten() {
    if (!storeOptions.freezeTree) return;
    for (const written of [state.blocks, state.layout, state.order, state.pieces]) deepFreeze(written);
  }

  // A part already frozen was frozen whole, so the walk stops there: an edit freezes only what it made.
  function deepFreeze(value) {
    if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return;
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }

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

  // ---------------- fabric images ----------------
  // Each image fabric gets an object URL (cheap to reference from SVG) and a decoded Image.
  const fabricAssets = new Map(); // id -> { url, img, ready }

  // Only passive raster formats may be turned into same-origin blob: URLs; active document types such as
  // text/html or image/svg+xml are refused with TypeError so isReadableDataUrl rejects them on import/open.
  const RASTER_IMAGE_MIMES = Object.freeze(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
  const RASTER_MIME_SET = new Set(RASTER_IMAGE_MIMES);
  const RASTER_DATA_URL_HEAD = /^data:([^;,]+);base64$/i;
  const BASE64_BODY = /^[A-Za-z0-9+/]+={0,2}$/;

  function parsedRasterDataUrl(dataUrl) {
    if (typeof dataUrl !== 'string') throw new TypeError('Fabric image dataUrl must be a string.');
    const comma = dataUrl.indexOf(',');
    if (comma < 0) throw new TypeError('Fabric image dataUrl has no body.');
    const match = RASTER_DATA_URL_HEAD.exec(dataUrl.slice(0, comma));
    const mime = match ? match[1].toLowerCase() : '';
    if (!RASTER_MIME_SET.has(mime)) throw new TypeError('Unsupported fabric image MIME type.');
    const body = dataUrl.slice(comma + 1);
    if (!BASE64_BODY.test(body)) throw new TypeError('Fabric image dataUrl body is not valid base64.');
    return { mime, body };
  }

  function normalizedDataUrl(dataUrl) {
    try {
      const { mime, body } = parsedRasterDataUrl(dataUrl);
      return `data:${mime};base64,${body}`;
    } catch (_) {
      return dataUrl;
    }
  }

  function dataUrlToBlob(dataUrl) {
    const { mime, body } = parsedRasterDataUrl(dataUrl);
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
  // History entries hold structural references to the immutable tree (blocks, layout, order) plus detached copies of
  // quilt settings, library shapes, and fabric metadata (never image dataUrls, which stay in fabricImages for the
  // session so undoing a delete brings the photo back). Unchanged sub-trees share memory across all 150 undo steps.
  const history = { past: [], future: [], limit: 150 };
  const fabricImages = new Map(); // fabric id -> dataUrl

  function withoutImage(fabric) {
    const { dataUrl, ...meta } = fabric;
    return meta;
  }

  const cloneShape = (shape) => ({
    ...shape,
    ...(shape.params ? { params: { ...shape.params } } : {}),
    ...(shape.points ? { points: shape.points.map(([x, y]) => [x, y]) } : {}),
  });

  // The quilt's own fields: its width and height are the tree's (the view's), and format 2 keeps no blocks on it.
  function quiltFieldsOf(quilt) {
    if (!isPlainObject(quilt)) return {};
    const { width, height, blocks, ...fields } = quilt;
    return fields;
  }

  function captureEntry() {
    return {
      name: state.name,
      quilt: structuredClone(quiltFieldsOf(withoutGuideFields(state.quilt))),
      shapes: libraryOf(state.shapes).map(cloneShape),
      fabrics: state.fabrics.map(withoutImage),
      blocks: state.blocks,
      layout: state.layout,
      order: state.order,
      layoutKey: null,
    };
  }

  // Structural equality that short-circuits in O(1) on shared sub-tree references and matches JSON snapshot semantics.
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

  // Public JSON snapshot string for callers/tests inspecting the whole undoable state as JSON.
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

  function rememberImages() {
    for (const f of state.fabrics) if (f.dataUrl) fabricImages.set(f.id, f.dataUrl);
  }

  let lastEntry = null;
  // Commits, undos and redos that changed the tree (and so the pieces), the shapes or the fabrics, since the page opened.
  let pieceOrLibraryEdits = 0;

  function resetHistory() {
    history.past = [];
    history.future = [];
    fabricImages.clear();
    rememberImages();
    lastEntry = captureEntry();
  }

  // Call after any user-visible change that should be undoable.
  function commit(reason = 'change') {
    const next = captureEntry();
    if (!lastEntry) {
      rememberImages();
      lastEntry = next;
      scheduleSave();
      emit(reason);
      return;
    }
    const piecesOrLibrariesChanged = !samePiecesAndLibraries(next, lastEntry);
    if (!piecesOrLibrariesChanged && next.name === lastEntry.name && sameValue(next.quilt, lastEntry.quilt)) return;
    rememberImages();
    history.past.push(lastEntry);
    if (history.past.length > history.limit) history.past.shift();
    history.future = [];
    if (piecesOrLibrariesChanged) pieceOrLibraryEdits += 1;
    lastEntry = next;
    scheduleSave();
    emit(reason);
  }

  function restore(entry) {
    state.name = entry.name;
    state.quilt = { ...structuredClone(entry.quilt), ...guideFieldsOf(state.quilt) };
    restoreFabrics(entry.fabrics);
    putTree({ blocks: entry.blocks, layout: entry.layout, order: entry.order }, entry.shapes.map(cloneShape));
    const prev = lastEntry;
    lastEntry = entry;
    if (!samePiecesAndLibraries(entry, prev)) pieceOrLibraryEdits += 1;
    scheduleSave();
    emit('history');
  }

  // Rebuilds the library from snapshot metadata plus the session's images, then brings IndexedDB and
  // the object URLs in line: fabrics that came back or changed are written, ones that went are deleted.
  function restoreFabrics(metas) {
    const current = new Map(state.fabrics.map((f) => [f.id, f]));
    state.fabrics = metas.map((meta) => {
      const f = fabricImages.has(meta.id) ? { ...meta, dataUrl: fabricImages.get(meta.id) } : { ...meta };
      const old = current.get(meta.id);
      current.delete(meta.id);
      if (old && old.dataUrl === f.dataUrl && sameValue(withoutImage(old), meta)) return old;
      if (old && old.dataUrl !== f.dataUrl) releaseFabricAsset(f.id);
      saveFabric(f);
      return f;
    });
    for (const id of current.keys()) {
      releaseFabricAsset(id);
      deleteFabricRecord(id);
    }
  }

  // The tree's fabric fields (§7.5): a loose piece's or a part's fabric and print placement, a slot's own fabric and
  // print placement (its id stays), and the fabric of a border, of a grid's plain blocks, triangles, sashing and
  // cornerstones.
  const FABRIC_FIELDS = new Set(['fabricId', 'fill', 'fabric', 'plainFabric', 'cornerFabric']);

  // The part of an entry the layout lock guards: the tree without its fabric fields, and the library shapes its
  // pieces and parts use (name, type, sizes and outline). Computed lazily when locked undo/redo runs and cached on the entry.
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

  // While the layout is locked, a step that would change it is refused.
  const isLockedStep = (entry) => state.locked && layoutKeyOf(entry) !== layoutKeyOf(lastEntry);

  // Undo and redo answer as Q.quiltEdits.applyChange does: { applied: true }, or { applied: false, reason } with the
  // reason 'empty' (no step to take) or 'locked' (the step would change a locked layout; nothing changes).
  function stepTo(from, to) {
    if (!from.length) return { applied: false, reason: 'empty' };
    if (isLockedStep(from[from.length - 1])) return { applied: false, reason: 'locked' };
    to.push(lastEntry);
    restore(from.pop());
    return { applied: true };
  }

  const undo = () => stepTo(history.past, history.future);
  const redo = () => stepTo(history.future, history.past);

  // ---------------- persistence ----------------
  // A page may set QUILT_STORE_OPTIONS = { dbName, indexedDB } before this file loads; the test page
  // does, so tests never touch the real autosave. The app sets neither.
  const storeOptions = globalThis.QUILT_STORE_OPTIONS || {};
  const DB_NAME = storeOptions.dbName || 'quilt-designer';
  // Version 2 holds the record in file format 2. Opening at 2 closes a v0.7.x tab's connection (its versionchange),
  // and that tab's next open, at 1, fails, so it can never write a format 1 record over this one.
  const DB_VERSION = 2;
  // IndexedDB is missing, refused (some private modes) or failed to open.
  class StorageUnavailable extends Error {}
  const errorText = (err) => (err && err.message) || String(err);

  let dbPromise = null;
  function db() {
    if (!dbPromise) {
      const opening = new Promise((resolve, reject) => {
        const factory = 'indexedDB' in storeOptions ? storeOptions.indexedDB : globalThis.indexedDB;
        if (!factory) throw new Error('This browser has no IndexedDB storage.');
        const req = factory.open(DB_NAME, DB_VERSION);
        // A database from version 1 already has both stores, rows in them; createObjectStore throws for one that exists.
        req.onupgradeneeded = () => {
          const d = req.result;
          if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
          if (!d.objectStoreNames.contains('fabrics')) d.createObjectStore('fabrics', { keyPath: 'id' });
        };
        req.onsuccess = () => {
          const d = req.result;
          // The browser closes the connection when site data is cleared, and another tab's upgrade waits until we
          // close it. Either way the next save reopens and rewrites the library, which a clear deleted.
          const dropped = () => {
            if (dbPromise === opening) dbPromise = null;
            fabricsUnsaved = true;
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
  // Set while the quilt in memory stands in for a stored one that load() could not read or open.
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
    let reason = 'error';
    if (err instanceof StorageUnavailable) reason = 'unavailable';
    else if (err && err.name === 'QuotaExceededError') reason = 'quota';
    setSaveStatus({ ok: false, reason, message: errorText(err) });
  }

  // A load that could not read or open the stored quilt holds every write, or the blank quilt in memory would
  // replace it: writes can work while a read fails, and db() tries a failed open again on the next write.
  function holdWrites(err) {
    writesHeld = true;
    const reason = err instanceof StorageUnavailable ? 'unavailable' : 'unread';
    setSaveStatus({ ok: false, reason, message: errorText(err) });
  }

  // Writes resume when the quilter replaces the quilt (New quilt, Open file) or a later load opens the stored one.
  // A project save while held clears fabricsUnsaved without writing the library. That is safe: every way out of the
  // hold either rewrites the whole library (New quilt, Open file) or reads it back from storage (load).
  function resumeWrites() {
    writesHeld = false;
  }

  // Every write reports to saveStatus and resolves true or false, never rejects, so callers may fire and forget.
  // A held write does nothing and resolves false: saveStatus already says why.
  function write(storeNames, fn) {
    if (writesHeld) return Promise.resolve(false);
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

  // The stored project record (undefined on a first visit) and fabric library: { ok: true, project, fabrics },
  // or { ok: false, error } when either cannot be read, so load() can tell a failed read from nothing stored.
  async function readStored() {
    try {
      const project = await tx('kv', 'readonly', (s) => s.get('project'));
      const fabrics = await tx('fabrics', 'readonly', (s) => s.getAll());
      return { ok: true, project, fabrics };
    } catch (error) {
      return { ok: false, error };
    }
  }

  let saveTimer = null;
  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveProject, 400);
  }

  // The record is the file's fields (§7.1) less the fabrics, which have a store of their own, plus their order and the
  // starting level.
  function saveProject(options = {}) {
    clearTimeout(saveTimer);
    saveTimer = null;
    const project = {
      version: FORMAT,
      name: state.name,
      quilt: quiltFieldsOf(state.quilt),
      shapes: storedShapes(state.shapes),
      blocks: state.blocks,
      layout: state.layout,
      order: state.order,
      locked: state.locked,
      fabricOrder: state.fabrics.map((f) => f.id),
      starterLevel: STARTER_LEVEL,
    };
    const rewriteFabrics = Boolean((isPlainObject(options) && options.rewriteFabrics) || fabricsUnsaved);
    fabricsUnsaved = false; // a failed rewrite sets it again
    return write(rewriteFabrics ? ['kv', 'fabrics'] : 'kv', (kv, t) => {
      kv.put(project, 'project');
      if (rewriteFabrics) putAllFabrics(t.objectStore('fabrics'), state.fabrics);
    });
  }

  // Writes the project now instead of after the autosave delay, and resolves with saveStatus() once
  // every write started so far has finished.
  async function saveNow() {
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

  // Number(value) when it is finite (and, for positiveOr, above 0), else fallback.
  const finiteOr = (value, fallback) => {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  };
  const positiveOr = (value, fallback) => {
    const n = finiteOr(value, 0);
    return n > 0 ? n : fallback;
  };
  // A length that can be cut: finite and above 0 at the 0.0001″ Q.geo.round keeps lengths to, so at least 0.00005″. A
  // thinner one is cut from a shape of no size.
  const isCuttable = (length) => Number.isFinite(length) && Q.geo.round(length) > 0;
  const cuttableOr = (value, fallback) => {
    const n = finiteOr(value, 0);
    return isCuttable(n) ? n : fallback;
  };

  // A record's own fields that `known` lists, in the record's order. The format keeps no other field on a record but the
  // quilt and a print placement (the fix plan's call 1), and no key it lists names an object's prototype, which a later
  // copy made by Object.assign or for…in would set a prototype from.
  const knownFieldsOf = (record, known) => Object.fromEntries(Object.entries(record).filter(([key]) => known.includes(key)));

  // A quoted number ("0.5") becomes its number; any other value is returned as it is. A blank string is left alone:
  // Number('') is 0, which the guide would clamp to the setting's minimum (a 20″ fabric width), not its default.
  const isQuotedNumber = (value) => typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value));
  const unquoted = (value) => (isQuotedNumber(value) ? Number(value) : value);

  // The fields the format stores on a piece and on a block's part, and on a block definition.
  const PIECE_FIELDS = Object.freeze(['id', 'shapeId', 'fabricId', 'x', 'y', 'rotation', 'scale', 'flipX', 'flipY', 'fill']);
  const DEFINITION_FIELDS = Object.freeze(['id', 'name', 'width', 'height', 'parts']);

  // A hand-edited or damaged project could be drawn at one size, place, angle or hand and planned at another, and `+`
  // joins a quoted number instead of adding it ("1.5" + 4 is "1.54"). Each value goes through Number() (so "2" is 2):
  // a scale must be finite, above 0 and at most Q.geo.MAX_PIECE_SCALE, else 1; a position must be within
  // Q.geo.MAX_COORDINATE of 0, else 0; an angle must be finite, else 0; a flip below 0 is -1, else 1. A piece put back
  // from a finite position or scale past those limits is counted in repairs.piecesPutBack, once: the quilter placed it
  // somewhere, and a far-off piece stalls the snap and overlap searches. A print placement is repaired by repairFill. Its
  // other fields are kept as v1 kept them, as the v1 upgrade reads them (pieceAsStored drops what the format lacks).
  function repairPiece(piece, repairs) {
    const flip = (v) => (Number(v) < 0 ? -1 : 1);
    const x = finiteOr(piece.x, 0), y = finiteOr(piece.y, 0), scale = positiveOr(piece.scale, 1);
    const isTooBig = scale > Q.geo.MAX_PIECE_SCALE;
    if (!Q.geo.isCoordinate(x) || !Q.geo.isCoordinate(y) || isTooBig) repairs.piecesPutBack += 1;
    const repaired = {
      ...piece,
      x: Q.geo.isCoordinate(x) ? x : 0,
      y: Q.geo.isCoordinate(y) ? y : 0,
      rotation: finiteOr(piece.rotation, 0),
      scale: isTooBig ? 1 : scale,
      flipX: flip(piece.flipX),
      flipY: flip(piece.flipY),
    };
    if (isPlainObject(piece.fill)) repaired.fill = repairFill(piece.fill);
    return repaired;
  }

  // A piece or part as the format stores it: only PIECE_FIELDS (so no link to a block), a missing shape or fabric as
  // none (null), as the app reads one, and a print placement only when it is an object. The piece itself when it is
  // already so: opening a big quilt copies no piece it need not.
  const isStoredPiece = (piece) =>
    hasOwn(piece, 'shapeId') && hasOwn(piece, 'fabricId') && (!hasOwn(piece, 'fill') || isPlainObject(piece.fill)) &&
    Object.keys(piece).every((key) => PIECE_FIELDS.includes(key));
  function pieceAsStored(piece) {
    if (isStoredPiece(piece)) return piece;
    const stored = knownFieldsOf(piece, PIECE_FIELDS);
    for (const key of ['shapeId', 'fabricId']) if (!hasOwn(stored, key)) stored[key] = null;
    if (!isPlainObject(stored.fill)) delete stored.fill;
    return stored;
  }

  // A print placement's four fields each go through Number(): a finite result is kept as a number ("2" becomes 2), any
  // other value is removed so the reader's default applies (a string makes the drawing's pattern attributes NaN). A zoom
  // is kept only above 0, as the format's is. Fields this version does not know are kept.
  const FILL_FIELDS = ['zoom', 'rotation', 'offsetX', 'offsetY'];
  const isFillValue = (key, n) => Number.isFinite(n) && (key !== 'zoom' || n > 0);
  function repairFill(fill) {
    const repaired = { ...fill };
    for (const key of FILL_FIELDS) {
      const n = Number(repaired[key]);
      if (isFillValue(key, n)) repaired[key] = n;
      else delete repaired[key];
    }
    return repaired;
  }

  // A new piece id that is not in `taken`, the ids of the file or record.
  function unusedPieceId(taken) {
    let id = uid('pc');
    while (taken.has(id)) id = uid('pc');
    return id;
  }

  // The pieces of a file or stored record, each repaired. A second piece with an id already used gets a new id, silently:
  // the app finds a piece by its id, and the first match would stand for both.
  function repairPieces(list, repairs) {
    const pieces = list.map((piece) => repairPiece(piece, repairs));
    const taken = new Set(pieces.map((piece) => piece.id));
    const used = new Set();
    return pieces.map((piece) => {
      if (!used.has(piece.id)) {
        used.add(piece.id);
        return piece;
      }
      const id = unusedPieceId(taken);
      taken.add(id);
      return { ...piece, id };
    });
  }

  // A colour from a file or a stored record is used only when it is a hex colour, and #RGB opens as #RRGGBB (each
  // digit doubled as written: #fA0 is #ffAA00), the form every reader of a colour expects.
  const HEX_COLOUR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
  const sixDigits = (hex) => hex.replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3');
  const colourOr = (value, fallback) => (typeof value === 'string' && HEX_COLOUR.test(value) ? sixDigits(value) : fallback);
  const FALLBACK_FABRIC_COLOUR = '#bdbdbd';

  // The longest side a quilt opens with, in inches: at 1,000″ a side the export's largest size is exactly 10 pixels
  // an inch, its floor (js/export.js), so a longer side would export past the size limits. The smallest grid or snap
  // step: the boxes offer none under ⅛″, and a step of 1e-320 snaps a drag to Infinity.
  const MAX_STORED_SIDE = 1000;
  const MIN_STORED_STEP = 1 / 64;

  // The quilt the same way: its width and height must be finite and can be cut (isCuttable), else the default quilt's,
  // and a side over MAX_STORED_SIDE becomes MAX_STORED_SIDE, counted in repairs.sidesReduced. Its grid size and snap step
  // must be at least MIN_STORED_STEP, else the default quilt's, uncounted: such a step was never usable. A cutting
  // setting that is a quoted number becomes its number; any other value is left to Q.cutPlan.settings, which replaces
  // what it cannot use. Its background and seam colour must be hex colours, else the default quilt's: they are written
  // into markup. Each field of the guide's state it holds is cleaned by its own rule (GUIDE_STATE_REPAIRS), never
  // counted.
  function repairQuilt(quilt, repairs) {
    const fallback = defaultQuilt();
    const repaired = { ...fallback, ...(isPlainObject(quilt) ? quilt : {}) };
    for (const key of ['width', 'height']) {
      const side = cuttableOr(repaired[key], fallback[key]);
      if (side > MAX_STORED_SIDE) repairs.sidesReduced += 1;
      repaired[key] = Math.min(side, MAX_STORED_SIDE);
    }
    for (const key of ['gridSize', 'snapStep']) {
      const step = finiteOr(repaired[key], 0);
      repaired[key] = step >= MIN_STORED_STEP ? step : fallback[key];
    }
    for (const key of CUTTING_FIELDS) repaired[key] = unquoted(repaired[key]);
    for (const key of ['background', 'seamColor']) repaired[key] = colourOr(repaired[key], fallback[key]);
    for (const [key, repair] of Object.entries(GUIDE_STATE_REPAIRS)) {
      if (hasOwn(repaired, key)) putGuideField(repaired, key, repair(repaired[key]));
    }
    return repaired;
  }

  // How a field of the guide's state opens: its rule gives the value to keep, or an empty one (undefined) to remove it.
  // None is counted as a repair: the guide works as well without it. A binding fabric is kept when it is an id, an
  // amount on hand when its key is one, even an id that names no fabric now, and a tick whatever row its key names, so
  // an undo that brings the fabric or the row back finds it again. A sewing choice is kept for the kinds and values the
  // rules list, and not when it is a kind's default.
  const GUIDE_STATE_REPAIRS = {
    bindingFabricId: (value) => (isIdentifier(value) ? value : undefined),
    onHand: (value) => (isPlainObject(value) ? cleanedOnHand(value) : undefined),
    cutDone: (value) => (isPlainObject(value) ? cleanedCutDone(value) : undefined),
    sewing: (value) => cleanedSewing(value),
  };

  // A map of the guide's state built afresh from its own entries, in their order, keeping at most max of those that
  // isKept(key, value) accepts, each as entryOf(value) gives it; nothing in the file reaches the map's prototype.
  function cleanedMap(map, max, isKept, entryOf) {
    const cleaned = {};
    let kept = 0;
    for (const key of Object.keys(map)) {
      if (kept === max) break;
      if (isPrototypeName(key) || !isKept(key, map[key])) continue;
      cleaned[key] = entryOf(map[key]);
      kept += 1;
    }
    return cleaned;
  }

  // The amounts on hand, by Q.cutPlan.onHandRules: at most maxFabrics entries, keyed by fabric id, each { amount, unit }
  // with an amount from 0 to maxAmount, whole in any unit but the yard.
  const cleanedOnHand = (map) => cleanedMap(map, Q.cutPlan.onHandRules.maxFabrics, (key, entry) => isIdentifier(key) && isOnHandEntry(entry),
    (entry) => ({ amount: entry.amount, unit: entry.unit }));

  // The ticks, by Q.cutPlan.tickRules: at most maxRows entries, each a row key the guide made (never read here) with
  // the count the row had when ticked.
  const cleanedCutDone = (map) => cleanedMap(map, Q.cutPlan.tickRules.maxRows, isTick, (count) => count);

  // The sewing choice, by Q.cutPlan.sewingRules: a new object holding, in the rules' order, each kind the quilt holds as an
  // entry of its own with a value of that kind other than its default (the first), so a key the file names that is no
  // kind (__proto__ among them) never reaches the result; none held, or no object, is undefined. It is cleaned the same
  // way when the quilt is opened and when a choice is written.
  function cleanedSewing(sewing) {
    if (!isPlainObject(sewing)) return undefined;
    const chosen = Object.entries(Q.cutPlan.sewingRules).filter(([kind, [, ...others]]) => hasOwn(sewing, kind) && others.includes(sewing[kind]));
    return Object.fromEntries(chosen.map(([kind]) => [kind, sewing[kind]]));
  }

  function isTick(key, count) {
    const rules = Q.cutPlan.tickRules;
    return key.length <= rules.maxKeyLength && key.includes(rules.keySeparator) && Number.isInteger(count) && count >= 1 && count <= rules.maxCount;
  }

  function isOnHandEntry(entry) {
    if (!isPlainObject(entry) || !hasOwn(entry, 'amount') || !hasOwn(entry, 'unit')) return false;
    const { amount, unit } = entry, rules = Q.cutPlan.onHandRules;
    return rules.units.includes(unit) && typeof amount === 'number' && amount >= 0 && amount <= rules.maxAmount &&
      (unit === 'yard' || Number.isInteger(amount));
  }

  // Puts a field of the guide's state on the quilt, or removes it when the value is empty.
  function putGuideField(quilt, key, value) {
    if (isEmptyGuideValue(value)) delete quilt[key];
    else quilt[key] = value;
  }

  // A solid fabric's colour the same way, else a mid grey. A picture's width, in inches, must be a number above 0 (a
  // quoted number becomes its number), else DEFAULT_PICTURE_WIDTH, the width the drawing already falls back to. It is
  // kept, not removed: the format requires it. Only the fields FABRIC_RECORD_FIELDS lists for its kind are kept, and a
  // boughtAs that is text, a unit this version does not know among them: the guide counts such a fabric by the yard. A
  // name that is not text is the one the app gives a fabric left unnamed (nameOr).
  const DEFAULT_PICTURE_WIDTH = 6;
  const FABRIC_RECORD_FIELDS = Object.freeze({
    color: Object.freeze(['id', 'name', 'kind', 'color', 'boughtAs', 'directional']),
    image: Object.freeze(['id', 'name', 'kind', 'dataUrl', 'imgW', 'imgH', 'widthIn', 'boughtAs', 'directional']),
  });
  function repairFabric(fabric) {
    if (!fabric || !hasOwn(FABRIC_RECORD_FIELDS, fabric.kind)) return fabric;
    const fields = { ...knownFieldsOf(fabric, FABRIC_RECORD_FIELDS[fabric.kind]), name: nameOr(fabric.name, UNNAMED_FABRIC) };
    if (typeof fields.boughtAs !== 'string') delete fields.boughtAs;
    if (fields.directional !== true) delete fields.directional;
    if (fabric.kind === 'color') return { ...fields, color: colourOr(fabric.color, FALLBACK_FABRIC_COLOUR) };
    return { ...fields, dataUrl: normalizedDataUrl(fabric.dataUrl), widthIn: positiveOr(fabric.widthIn, DEFAULT_PICTURE_WIDTH) };
  }

  // An id that is not an Identifier is refused rather than remapped. A piece may have no fabric, and one without a shape
  // is left out of the drawing.
  const isIdOrNone = (id) => id === null || id === undefined || isIdentifier(id);
  const isReadablePiece = (p) => isPlainObject(p) && isIdentifier(p.id) && isIdOrNone(p.shapeId) && isIdOrNone(p.fabricId);
  const UNREADABLE_ID = 'This file holds a piece, shape or fabric that cannot be read.';

  // A shape or fabric the drawing cannot use is repaired rather than refused. An outline is 3 to
  // Q.geo.MAX_OUTLINE_POINTS pairs of numbers within Q.geo.MAX_COORDINATE of 0 (a quoted number is not one: the app
  // never writes one). A shape without one is redrawn from its built-in type and sizes, or else removed, and its pieces
  // are left out of the drawing as a piece without a shape is. A fabric is a colour, or an image with a size of 0 or
  // more (a picture over about 3200 times wider than high is stored with a height of 0) and a data URL dataUrlToBlob
  // can read; any other becomes a grey solid.
  const MIN_OUTLINE_POINTS = 3;
  const isPoint = (p) => Array.isArray(p) && p.length === 2 && p.every((n) => Q.geo.isCoordinate(n));
  const isOutline = (points) =>
    Array.isArray(points) &&
    points.length >= MIN_OUTLINE_POINTS &&
    points.length <= Q.geo.MAX_OUTLINE_POINTS &&
    points.every(isPoint);
  const isBuiltInType = (type) => Object.prototype.hasOwnProperty.call(Q.geo.SHAPE_TYPES, type);

  const isSize = (n) => Number.isFinite(n) && n >= 0;
  // Not a string (TypeError) or a body atob refuses (DOMException) are the throws the drawing would meet; any other
  // error is a fault in the app and travels up.
  function isReadableDataUrl(dataUrl) {
    try {
      dataUrlToBlob(dataUrl);
      return true;
    } catch (err) {
      if (err instanceof TypeError || err instanceof DOMException) return false;
      throw err;
    }
  }
  const isReadableImage = (f) => isSize(f.imgW) && isSize(f.imgH) && isReadableDataUrl(f.dataUrl);
  const isShowable = (f) => f.kind === 'color' || (f.kind === 'image' && isReadableImage(f));

  // What the last open repaired: each count above 0 is a change the quilter is told about. A count the open notice words
  // by block name also lists each block's share, under its key plus 'Named', only when it counted any. Frozen, as an
  // open counts into a copy and the tests compare against these zeros.
  const NO_REPAIRS = Object.freeze({
    shapesRebuilt: 0,
    shapesRemoved: 0,
    picturesLost: 0,
    fabricsRemoved: 0,
    sidesReduced: 0,
    piecesPutBack: 0,
    blockPiecesUnlinked: 0,
    blockPiecesRemoved: 0,
    bordersRemoved: 0,
    blockGridsRemoved: 0,
    blocksRemoved: 0,
    blocksFreed: 0,
  });
  let repairsAtOpen = NO_REPAIRS;
  const wasRepaired = (repairs) => Object.values(repairs).some((count) => count > 0);

  // A copy whose Named lists are copies too, so a reader never changes the counts kept.
  function lastRepairs() {
    return JSON.parse(JSON.stringify(repairsAtOpen));
  }

  // What the last open added to the library: only a saved quilt behind the current starting level gains shapes, and
  // load() writes such a quilt back at the current level.
  let shapesAddedAtOpen = 0;
  let isLevelBehindAtOpen = false;

  function lastShapesAdded() {
    return shapesAddedAtOpen;
  }

  // A library from a file or a stored record is a list, or missing or null for an empty one. Any other value reads as
  // an empty list and counts as one entry removed; an entry that is not an object is removed.
  function libraryEntries(list) {
    if (list === null || list === undefined) return { entries: [], removed: 0 };
    if (!Array.isArray(list)) return { entries: [], removed: 1 };
    const entries = list.filter(isPlainObject);
    return { entries, removed: list.length - entries.length };
  }

  // The shape as the drawing can use it, or null when it cannot be redrawn: a built-in type's sizes can draw a point
  // past the range (a polygon of side 1e308), which is no outline either. Only the fields SHAPE_FIELDS lists are kept,
  // and a name that is not text is the one the app gives a shape left unnamed (nameOr).
  const SHAPE_FIELDS = Object.freeze(['id', 'name', 'type', 'params', 'points']);
  function repairShape(shape, repairs) {
    const fields = { ...knownFieldsOf(shape, SHAPE_FIELDS), name: nameOr(shape.name, UNNAMED_SHAPE) };
    if (isOutline(fields.points)) return fields;
    if (isBuiltInType(fields.type) && isPlainObject(fields.params)) {
      const points = Q.geo.buildShape(fields.type, fields.params);
      if (isOutline(points)) {
        repairs.shapesRebuilt += 1;
        return { ...fields, params: Q.geo.shapeParams(fields.type, fields.params), points };
      }
    }
    repairs.shapesRemoved += 1;
    return null;
  }

  function repairFabricKind(fabric, repairs) {
    if (isShowable(fabric)) return fabric;
    repairs.picturesLost += 1;
    return { id: fabric.id, name: fabric.name, kind: 'color', color: FALLBACK_FABRIC_COLOUR };
  }

  // The first entry of each id. The drawing looks an entry up by the first match and the cutting guide, which builds a
  // Map of the shapes and of the fabrics, by the last, so a repeat would be drawn one way and cut another.
  function firstOfEachId(entries) {
    const seen = new Set();
    return entries.filter((entry) => {
      if (seen.has(entry.id)) return false;
      seen.add(entry.id);
      return true;
    });
  }

  // The shapes the drawing can use. The first shape of an id to survive its repair stays; a later one with that id is
  // removed, counted once as removed and not repaired, so a repeat is never counted as rebuilt. A shape that cannot be
  // drawn does not keep its id from a later one that can.
  function repairShapes(entries, repairs) {
    const kept = new Map();
    for (const entry of entries) {
      if (kept.has(entry.id)) {
        repairs.shapesRemoved += 1;
        continue;
      }
      const shape = repairShape(entry, repairs);
      if (shape) kept.set(entry.id, shape);
    }
    return [...kept.values()];
  }

  // The shapes and fabrics a file or stored record opens with; what was repaired is counted in the open's repairs.
  // `shapes` and `fabrics` are as the file or record holds them. A second fabric with an id already seen is removed and
  // counted, before the repairs: a fabric repair never removes one, so the first stays whatever it is repaired to. Throws,
  // before anything changes, when an id cannot be read: a piece's, its shape's or fabric's, or a shape's or fabric's own.
  function repairLibrary(pieces, shapes, fabrics, repairs) {
    if (!isReadableLibrary(pieces, shapes, fabrics)) throw new Error(UNREADABLE_ID);
    const shapeEntries = libraryEntries(shapes);
    const fabricEntries = libraryEntries(fabrics);
    const fabricsKept = firstOfEachId(fabricEntries.entries);
    repairs.shapesRemoved += shapeEntries.removed;
    repairs.fabricsRemoved += fabricEntries.removed + fabricEntries.entries.length - fabricsKept.length;
    return {
      shapes: repairShapes(shapeEntries.entries, repairs),
      fabrics: fabricsKept.map((f) => repairFabricKind(f, repairs)),
    };
  }

  // Whether every id repairLibrary reads can be read: a piece's, its shape's or fabric's, and a shape's or fabric's own.
  function isReadableLibrary(pieces, shapes, fabrics) {
    return pieces.every(isReadablePiece) &&
      libraryEntries(shapes).entries.every((s) => isIdentifier(s.id)) &&
      libraryEntries(fabrics).entries.every((f) => isIdentifier(f.id));
  }

  // A saved quilt's starting level: a whole number from 0 up, else 0, as for a record from before the levels.
  function starterLevelOf(project) {
    const level = project.starterLevel;
    return Number.isInteger(level) && level >= 0 ? level : 0;
  }

  // The starting shapes of a level after `level` whose outline no shape in `shapes` has, from any corner and either way
  // round. A shape whose points are not a list has no outline to match and is passed over.
  function starterShapesLacking(shapes, level) {
    const outlines = shapes.map((s) => s.points).filter(Array.isArray);
    const isHeld = (starter) => outlines.some((points) => Q.geo.sameOutlineFromAnyCorner(points, starter.points));
    return starterShapesAfter(level).filter((starter) => !isHeld(starter));
  }

  // The quilt and pieces an open keeps, from the quilt as stored and the pieces repairPieces gave: the quilt repaired,
  // then its linked blocks checked against the pieces and the library the quilt opens with (shapes). Last of the
  // repairs, as a link needs its piece, its shape and the quilt's definitions repaired first. { quilt, pieces }.
  function repairedLayout(quilt, pieces, shapes, repairs) {
    return Q.blocks.repairBlocks(repairQuilt(quilt, repairs), pieces, shapes, repairs);
  }

  // ---------------- opening a quilt (§8, §10, §11, §12.1) ----------------
  // Both formats open into the same parts: { quilt, shapes, fabrics, tree, added }, added the number of starting shapes
  // put at the end of the library. A record gets the starting shapes its level lacks; a file (level null) keeps its own
  // library. Every repair is counted into `repairs`; each throws, before anything changes, what refuses the quilt.

  // Format 1 (§12.1): v1's repairs in v1's order, the top-up on the library as v1 held it, then the upgrade.
  function openedV1(data, fabrics, level, repairs) {
    const storedPieces = repairPieces(data.pieces || [], repairs);
    const library = repairLibrary(storedPieces, data.shapes, fabrics, repairs);
    const added = level === null ? [] : starterShapesLacking(library.shapes, level);
    const shapes = library.shapes.concat(added);
    const { quilt, pieces } = repairedLayout(data.quilt, storedPieces, shapes, repairs);
    const upgraded = Q.v1Upgrade.fromV1({ quilt, shapes, pieces }, repairs);
    return { quilt: upgraded.quilt, shapes: upgraded.shapes, fabrics: library.fabrics.map(repairFabric), tree: treeAsStored(upgraded.tree), added: added.length };
  }

  // The upgraded tree as the format stores it: its definitions, their parts and its loose pieces hold only the format's
  // fields. Dropped after the upgrade, not before: v0.7.x adopted no piece holding a field the format lacks into a slot
  // (§12.3), and the upgrade reads every field a piece holds to keep that so. Its grids and slots hold only the
  // format's fields already.
  function treeAsStored(tree) {
    const { centre } = tree.layout;
    const definitionAsStored = (definition) => ({ ...knownFieldsOf(definition, DEFINITION_FIELDS), parts: definition.parts.map(pieceAsStored) });
    return {
      ...tree,
      blocks: tree.blocks.map(definitionAsStored),
      layout: { ...tree.layout, centre: { ...centre, pieces: centre.pieces.map(pieceAsStored) } },
    };
  }

  // Format 2 (§11): Q.layoutChecks.readTree, whose typed shapes carry the outlines their sizes build, so the top-up
  // compares those; the quilt's own fields as v1 repairs them, without the size the centre holds.
  function openedV2(data, fabrics, level, repairs) {
    const read = Q.layoutChecks.readTree({ ...data, fabrics }, data.shapes, repairs);
    if (!read.ok) throw read.error;
    const added = level === null ? [] : starterShapesLacking(read.shapes, level);
    const quilt = quiltFieldsOf(repairQuilt(quiltFieldsOf(data.quilt), repairs));
    return { quilt, shapes: read.shapes.concat(added), fabrics: read.fabrics, tree: read.tree, added: added.length };
  }

  // A saved record's format: v1 wrote no version, format 2 and later write theirs. Any other value is damage the store
  // does not guess past (null).
  function recordFormat(project) {
    if (!hasOwn(project, 'version')) return 1;
    return Number(project.version) >= FORMAT ? FORMAT : null;
  }
  const UNKNOWN_RECORD = 'The saved quilt has a version Quilt Designer cannot read.';

  // The state a saved quilt opens with, what was repaired, how many starting shapes were added at the end of its
  // library, whether its starting level was behind and whether it was upgraded from format 1. Throws, before anything
  // changes, when the record holds no quilt, its format cannot be read, its tree is refused or an id cannot be read.
  function storedState(project, fabrics) {
    if (!project || !project.quilt) throw new Error('The saved project holds no quilt.');
    const format = recordFormat(project);
    if (!format) throw new Error(UNKNOWN_RECORD);
    const repairs = { ...NO_REPAIRS };
    const level = starterLevelOf(project);
    const opened = (format === FORMAT ? openedV2 : openedV1)(project, fabrics, level, repairs);
    const byId = new Map(opened.fabrics.map((f) => [f.id, f]));
    const ordered = (project.fabricOrder || []).map((id) => byId.get(id)).filter(Boolean);
    for (const f of opened.fabrics) if (!ordered.includes(f)) ordered.push(f);
    return {
      opened: { ...opened, name: nameOrUntitled(project.name), fabrics: ordered, locked: !!project.locked },
      repairs,
      shapesAdded: opened.added,
      isLevelBehind: level < STARTER_LEVEL,
      isUpgrade: format !== FORMAT,
    };
  }

  // Puts an opened quilt into the state: its name, quilt fields, fabrics and lock, and its tree with the view of it.
  function putOpened({ name, quilt, shapes, fabrics, tree, locked }) {
    state.name = name;
    state.quilt = quilt;
    state.fabrics = fabrics;
    state.locked = locked;
    putTree(tree, shapes);
  }

  // Puts the stored project into the state: { ok: true, isUpgrade }, or { ok: false, error } with the state unchanged.
  function openStoredQuilt(project, fabrics) {
    try {
      const { opened, repairs, shapesAdded, isLevelBehind, isUpgrade } = storedState(project, fabrics);
      putOpened(opened);
      repairsAtOpen = repairs;
      shapesAddedAtOpen = shapesAdded;
      isLevelBehindAtOpen = isLevelBehind;
      return { ok: true, isUpgrade };
    } catch (error) {
      return { ok: false, error };
    }
  }

  // The default size and no pieces; keepLibrary keeps the shapes and fabrics in memory, when there are any.
  function openBlankQuilt(keepLibrary) {
    const library = libraryOf(state.shapes);
    const shapes = keepLibrary && library.length ? library : defaultShapes();
    const fabrics = keepLibrary && state.fabrics.length ? state.fabrics : defaultFabrics();
    putOpened({ name: UNTITLED, quilt: defaultQuilt(), shapes, fabrics, tree: blankTree(), locked: false });
    repairsAtOpen = NO_REPAIRS;
    shapesAddedAtOpen = 0;
    isLevelBehindAtOpen = false;
  }

  // A stored quilt that cannot be read or opened opens as a blank one in memory, and nothing is written until the
  // quilter replaces the quilt or a later load opens it. A damaged record never makes load() reject. A stored quilt that
  // opened repaired, upgraded from format 1, or behind the current starting level, is written back at once, so the next
  // load opens it as it is now and adds no starting shape again.
  async function load() {
    const stored = await readStored();
    if (stored.ok && stored.project === undefined) {
      newProject(true); // nothing is stored yet, so the new quilt is written
    } else {
      const opened = stored.ok ? openStoredQuilt(stored.project, stored.fabrics) : stored;
      if (!opened.ok) {
        holdWrites(opened.error);
        openBlankQuilt(true);
      } else if (writesHeld) {
        resumeWrites();
        setSaveStatus({ ok: true }); // the stored quilt is open again, so nothing is unsaved
      }
      if (opened.ok && (wasRepaired(repairsAtOpen) || isLevelBehindAtOpen || opened.isUpgrade)) {
        // A repair is one write of the record and the library, so a failure leaves neither half repaired; an upgrade or
        // a level that was behind, on its own, writes the record alone.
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

  // ---------------- project files ----------------
  // The quilt's toggles, each on when it reads as true, as the canvas and its buttons read them.
  const QUILT_TOGGLES = ['showGrid', 'snapGrid', 'snapPieces', 'seams'];

  // The quilt's fields as a quilt file holds them: each cutting setting as the cutting guide uses it (Q.cutPlan.settings
  // clamps it or gives its default) and each toggle true or false, so the file meets the format. The quilt keeps what
  // it opened with: the cutting guide clamps the settings when it runs.
  function fileQuiltOf(quilt) {
    const fields = quiltFieldsOf(quilt), used = Q.cutPlan.settings(fields);
    for (const { field, key } of Q.cutPlan.settingFields) if (hasOwn(fields, field)) fields[field] = used[key];
    for (const toggle of QUILT_TOGGLES) if (hasOwn(fields, toggle)) fields[toggle] = Boolean(fields[toggle]);
    return fields;
  }

  // The file (§7.1): no pieces, so a release before format 2 refuses it rather than opening it empty.
  function exportProjectFile() {
    return JSON.stringify(
      {
        app: 'quilt-designer',
        version: FORMAT,
        name: state.name,
        quilt: fileQuiltOf(state.quilt),
        locked: state.locked,
        shapes: storedShapes(state.shapes),
        fabrics: state.fabrics,
        blocks: state.blocks,
        layout: state.layout,
        order: state.order,
      },
      null,
      1
    );
  }

  const NOT_A_QUILT_FILE = 'This file is not a Quilt Designer project.';

  // A file of format 1 (a version of 1, or none) needs its list of pieces. Before any state changes, so a piece that is
  // not an object, or an id that cannot be read, leaves the open quilt alone.
  function openedV1File(data, repairs) {
    if (!Array.isArray(data.pieces)) throw new Error(NOT_A_QUILT_FILE);
    if (!data.pieces.every(isPlainObject)) throw new Error(UNREADABLE_ID);
    return openedV1(data, data.fabrics, null, repairs);
  }

  function importProjectFile(text) {
    const data = JSON.parse(text);
    if (!data || data.app !== 'quilt-designer') throw new Error(NOT_A_QUILT_FILE);
    const repairs = { ...NO_REPAIRS };
    const opened = Number(data.version) >= FORMAT ? openedV2(data, data.fabrics, null, repairs) : openedV1File(data, repairs);
    for (const id of fabricAssets.keys()) releaseFabricAsset(id);
    putOpened({ ...opened, name: nameOrUntitled(data.name), locked: !!data.locked });
    repairsAtOpen = repairs;
    // A quilt file keeps its own library, and is saved at the current starting level.
    shapesAddedAtOpen = 0;
    isLevelBehindAtOpen = false;
    resumeWrites();
    saveProject({ rewriteFabrics: true });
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

  // What a write puts on the quilt for a field of the guide's state: the sewing choice as it is cleaned on open, the
  // other fields as given.
  const guideValueWritten = (key, value) => (key === 'sewing' ? cleanedSewing(value) : value);

  // Each field of the guide's state that `changes` names is put on the quilt, or removed when its value is empty. Like
  // the guide's settings it is saved at once and is no undo step, and it may change while the layout is locked.
  function setGuideState(changes) {
    if (!isPlainObject(changes)) return;
    for (const key of GUIDE_STATE_FIELDS) if (hasOwn(changes, key)) putGuideField(state.quilt, key, guideValueWritten(key, changes[key]));
    saveProject();
    emit('cutting');
  }

  // { commit: false } leaves the undo step to the caller's own commit, so a pattern import that adds
  // several fabrics and then its pieces stays one step.
  function addFabric(fabric, options = {}) {
    const f = { id: uid('fab'), ...fabric };
    if (f.directional !== true) delete f.directional;
    state.fabrics.push(f);
    saveFabric(f);
    if (options.commit === false) emit('fabrics');
    else commit('fabrics');
    return f;
  }

  function updateFabric(id, changes) {
    const f = fabricById(id);
    if (!f) return;
    for (const [k, v] of Object.entries(changes)) {
      if (v === undefined || (k === 'directional' && v !== true)) delete f[k];
      else f[k] = v;
    }
    saveFabric(f);
    commit('fabrics');
  }

  // The fabric out of the library, its picture released and its record deleted. Only Remove fabric
  // (Q.quiltEdits.removeFabric) calls this, through applyChange, with commit: false: the tree it writes in the same step
  // already names the fabric nowhere.
  function removeFabric(id, options = {}) {
    state.fabrics = state.fabrics.filter((f) => f.id !== id);
    releaseFabricAsset(id);
    deleteFabricRecord(id);
    if (options.commit === false) emit('fabrics');
    else commit('fabrics');
  }

  Q.store = {
    state,
    uid,
    subscribe,
    emit,
    // Q.quiltEdits.applyChange writes a change's tree by it, then commits.
    putTree,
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
    // v1's readers and repairs, which a v2 open (Q.layoutChecks.readTree) applies to the same fields.
    MAX_STORED_SIDE,
    defaultQuilt,
    finiteOr,
    isCuttable,
    cuttableOr,
    knownFieldsOf,
    // The fields the open keeps on each record these repairs read: the ones the format names for it.
    recordFields: Object.freeze({
      piece: PIECE_FIELDS,
      definition: DEFINITION_FIELDS,
      shape: SHAPE_FIELDS,
      colorFabric: FABRIC_RECORD_FIELDS.color,
      imageFabric: FABRIC_RECORD_FIELDS.image,
    }),
    pieceAsStored,
    isReadablePiece,
    isReadableLibrary,
    UNREADABLE_ID,
    repairPiece,
    repairFill,
    repairLibrary,
    repairFabric,
    STARTER_LEVEL,
    closeDatabase,
    exportProjectFile,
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
