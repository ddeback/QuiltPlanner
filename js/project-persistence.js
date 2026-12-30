/* IndexedDB writes include the project and palette atomically. One coordinator per open tab. */

import { recordChecks } from './record-checks.js';

// Navigation can end a transaction before its revision check runs. Keep
// only the pending name in this tab, never a second copy of the quilt.
function takeReloadName(key, revision) {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return;
    sessionStorage.removeItem(key);
    if (performance.getEntriesByType('navigation')[0]?.type !== 'reload') return;
    const draft = JSON.parse(raw);
    if (typeof revision === 'string' && Array.isArray(draft?.revisions) && draft.revisions.includes(revision) &&
        typeof draft.name === 'string' && draft.name.trim()) return draft.name;
  } catch {
    // Tab storage may be disabled or contain malformed data.
  }
}

function create(storeOptions, snapshot, onStatus) {
  const { uid } = recordChecks;
  const DB_NAME = storeOptions.dbName || 'quilt-designer';
  const nameKey = DB_NAME + '.pending-name';
  // The next load can see the last commit or any write already in flight.
  // Only revisions belonging to the currently open project are eligible.
  const namesByRevision = new Map();
  // Versions 1 and 2 wrote without checking a revision. Keep the stores and
  // records intact, but make those tabs' next open fail with VersionError.
  const DB_VERSION = 3;
  class StorageUnavailable extends Error {}
  class SaveConflict extends Error {}
  const errorText = (err) => (err && err.message) || String(err);

  function openDatabase() {
    return new Promise((resolve, reject) => {
      const factory = 'indexedDB' in storeOptions ? storeOptions.indexedDB : globalThis.indexedDB;
      if (!factory) throw new Error('This browser has no IndexedDB storage.');
      const req = factory.open(DB_NAME, DB_VERSION);
      let created = false;
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains('kv')) {
          d.createObjectStore('kv');
          created = true;
        }
        if (!d.objectStoreNames.contains('fabrics')) d.createObjectStore('fabrics', { keyPath: 'id' });
      };
      req.onblocked = () => {
        // Startup continues in memory. Leave the old database alone even if
        // the other tab closes later and the upgrade becomes unblocked.
        req.onupgradeneeded = () => req.transaction.abort();
        req.onsuccess = () => req.result.close();
        reject(new DOMException('Close other Quilt Designer tabs and reload to finish updating browser storage.', 'BlockedError'));
      };
      req.onsuccess = () => {
        // Only a committed upgrade can establish a new, empty store.
        if (created) savedRevision = undefined;
        resolve(req.result);
      };
      req.onerror = () => reject(req.error);
    });
  }

  let dbPromise = null, forcedClose = false;
  function db() {
    if (dbPromise) return dbPromise;
    const reconnect = forcedClose;
    forcedClose = false;
    const opening = openDatabase().catch((cause) => {
      // Clearing site data can interrupt the reopen itself. Share one retry
      // before any transaction starts. Never replay a write or an upgrade refusal.
      if (reconnect && (cause.name === 'AbortError' || cause.name === 'UnknownError')) return openDatabase();
      throw cause;
    }).then((d) => {
      function dropped(forced) {
        if (dbPromise !== opening) return;
        dbPromise = null;
        forcedClose = forced;
        markLibrary();
      }
      d.onclose = () => dropped(true);
      d.onversionchange = () => {
        d.close();
        dropped(false);
      };
      return d;
    }).catch((cause) => {
      if (dbPromise === opening) dbPromise = null;
      throw new StorageUnavailable(errorText(cause), { cause });
    });
    dbPromise = opening;
    return opening;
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
  // or any photos. An unfinished read cannot certify a missing legacy token.
  const UNKNOWN = Symbol('revision not read');
  let savedRevision = UNKNOWN;
  async function tx(names, fn, next) {
    const d = await db();
    return new Promise((resolve, reject) => {
      const writing = next !== undefined;
      const t = d.transaction(names, writing ? 'readwrite' : 'readonly');
      const kv = t.objectStore('kv');
      const revision = kv.get('revision');
      t.onabort = () => reject(t.error || new Error('The browser cancelled the save.'));
      t.oncomplete = () => {
        // IndexedDB serializes transactions that write kv. A queued save
        // must see our previous commit, but never the token of an abort.
        if (writing) {
          namesByRevision.delete(savedRevision);
          savedRevision = next;
        }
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

  function saveStatus() {
    return dirty() ? { ...status, pending: true } : { ...status };
  }

  function setSaveStatus(next) {
    const changed = next.ok !== status.ok || next.reason !== status.reason || next.message !== status.message || next.hold !== status.hold;
    status = next;
    if (changed) onStatus();
  }

  // The underlying failure explains the banner. The hold determines both
  // whether New/Open must ask about replacement and what can resume writes.
  function reportFailure(err, fallback, hold) {
    let reason = fallback;
    if (err instanceof SaveConflict) reason = 'conflict';
    if (err instanceof StorageUnavailable) {
      reason = err.cause?.name === 'BlockedError' ? 'blocked' : 'unavailable';
    }
    if (reason === 'conflict' || reason === 'blocked') hold = 'reload';
    setSaveStatus({ ok: false, reason, message: errorText(err), ...(hold && { hold }) });
  }

  function holdWrites(err, reason = 'unread') {
    reportFailure(err, reason, 'replace');
  }

  function resetNameTargets() {
    namesByRevision.clear();
  }

  function resumeWrites() {
    // New and Open replace the project even if their first save aborts.
    resetNameTargets();
    if (status.hold === 'reload') return;
    // Explicit replacement can start from an unversioned record. Never
    // adopt an unseen writer's revision when the database becomes available.
    if (savedRevision === UNKNOWN) savedRevision = undefined;
    if (status.hold) {
      const { hold, ...next } = status;
      setSaveStatus(next);
    }
  }

  function write(storeNames, name, fn) {
    if (status.hold) return Promise.resolve(false);
    const revision = libraryRevision, writing = generation;
    const next = uid('revision');
    namesByRevision.set(next, name);
    const done = tx(storeNames, fn, next).then(
      () => {
        if (writing === generation) {
          persisted = writing;
          notifyPending();
        }
        if (revision === libraryRevision) {
          dirtyFabrics.clear();
          rewriteLibrary = false;
          setSaveStatus({ ok: true });
        }
        return true;
      },
      (err) => {
        namesByRevision.delete(next);
        if (storeNames.includes('fabrics')) rewriteLibrary = true;
        reportFailure(err, err?.name === 'QuotaExceededError' ? 'quota' : 'error');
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
      const revision = await tx(['kv', 'fabrics'], (kv, t) => {
        project = kv.get('project');
        fabrics = t.objectStore('fabrics').getAll();
      });
      // Either a revision or a surviving fabric distinguishes a lost project from first use.
      const empty = project.result === undefined && revision === undefined && fabrics.result.length === 0;
      return { ok: true, empty, revision, project: project.result, fabrics: fabrics.result };
    } catch (error) {
      return { ok: false, error };
    }
  }

  // A receipt for an earlier quilt or earlier edit never acknowledges the current one.
  let generation = 0, persisted = 0;
  // A conflict or unreadable record pauses all writes. The banner then
  // reports the hold, rather than promising a queued save.
  const dirty = () => !status.hold && generation !== persisted;
  const pendingListeners = new Set();
  function onPending(fn) {
    pendingListeners.add(fn);
    return () => pendingListeners.delete(fn);
  }
  function notifyPending() {
    for (const fn of pendingListeners) fn(dirty());
  }

  let saveTimer = null;
  function scheduleSave(reason) {
    if (reason === 'fabrics' || reason === 'name') return saveProject();
    edited();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(persist, 400);
  }

  function edited() {
    const wasPending = dirty();
    generation++;
    if (!wasPending) notifyPending();
  }

  function saveProject(options) {
    edited();
    return persist(options);
  }

  function persist(options = {}) {
    clearTimeout(saveTimer);
    saveTimer = null;
    const { project, fabrics } = snapshot();
    if (options.rewriteFabrics) markLibrary();
    // Capture both stores now. The database may still be opening when a
    // second quilt replaces this one, or a fabric is updated in place.
    const rewrite = rewriteLibrary;
    const changes = new Map();
    if (rewrite || dirtyFabrics.size) {
      if (!rewrite) for (const id of dirtyFabrics) changes.set(id, null);
      for (const f of fabrics) if (rewrite || dirtyFabrics.has(f.id)) changes.set(f.id, { ...f });
    }
    return write(rewrite || changes.size ? ['kv', 'fabrics'] : ['kv'], project.name, (kv, t) => {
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
    persist();
    await Promise.all(writesInFlight);
    return saveStatus();
  }

  async function flushPending() {
    if (dirty() && (saveTimer !== null || !writesInFlight.size)) persist();
    await Promise.all(writesInFlight);
    return saveStatus();
  }

  function flushOnExit(name) {
    void flushPending();
    const revisions = [];
    if (dirty()) {
      for (const [id, savedName] of namesByRevision) {
        if (name !== savedName) revisions.push(id);
      }
    }
    try {
      // A restored page may exit again after Undo or a completed save.
      if (revisions.length) sessionStorage.setItem(nameKey, JSON.stringify({ name, revisions }));
      else sessionStorage.removeItem(nameKey);
    } catch {
      // The normal IndexedDB write still runs when tab storage is unavailable.
    }
  }

  // A newer load, New, Open or edit supersedes the read, including during a flush.
  let loadId = 0;
  async function read(prepare, accept) {
    const id = ++loadId, started = generation;
    const superseded = () => id !== loadId || started !== generation;
    if (dirty()) {
      const result = await flushPending();
      if (superseded() || !result.ok || result.pending) return null;
    }
    const stored = await readStored();
    if (superseded()) return null;
    // Decoding photos may outlive the read. Keep the current revision and
    // pending edits intact until the replacement project is ready.
    const record = await prepare(stored);
    if (superseded()) return null;
    const name = takeReloadName(nameKey, stored.revision);
    clearTimeout(saveTimer);
    saveTimer = null;
    if (stored.ok) {
      savedRevision = stored.revision;
      resetNameTargets();
      dirtyFabrics.clear();
      rewriteLibrary = false;
      persisted = generation;
      // Keep the revision for a confirmed replacement, but never announce a
      // successful load or allow a subscriber to write a partial snapshot.
      if (record.incomplete) holdWrites(record.incomplete, 'incomplete');
      else if (record.ok) {
        if (record.opened && typeof savedRevision === 'string') namesByRevision.set(savedRevision, record.opened.name);
        setSaveStatus({ ok: true });
      }
    }
    if (!superseded()) accept(record, name);
  }

  return { read, holdWrites, resumeWrites, resetNameTargets, scheduleSave, saveProject, markFabric, editGeneration: () => generation,
    closeDatabase, saveStatus, saveNow, flushPending, flushOnExit, onPending };
}
export const projectPersistence = { create };
