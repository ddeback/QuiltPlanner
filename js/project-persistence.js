/* IndexedDB writes include the project and palette atomically. One coordinator per open tab. */
(function (Q) {
  'use strict';

  function create(storeOptions, snapshot, onStatus) {
    const { uid } = Q.recordChecks;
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
      return dirty() ? { ...status, pending: true } : { ...status };
    }

    function setSaveStatus(next) {
      const changed = next.ok !== status.ok || next.reason !== status.reason;
      status = next;
      if (changed) onStatus();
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
      const revision = libraryRevision, writing = generation;
      const done = tx(storeNames, 'readwrite', fn).then(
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

    // A receipt for an earlier quilt or earlier edit never acknowledges the current one.
    let generation = 0, persisted = 0;
    // A conflict or unreadable record pauses all writes. The banner then
    // reports the hold, rather than promising a queued save.
    const dirty = () => !writesHeld && generation !== persisted;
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
      if (reason === 'fabrics') return saveProject();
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
      persist();
      await Promise.all(writesInFlight);
      return saveStatus();
    }

    async function flushPending() {
      if (dirty() && (saveTimer !== null || !writesInFlight.size)) persist();
      await Promise.all(writesInFlight);
      return saveStatus();
    }

    // A newer load, New, Open or edit supersedes the read, including during a flush.
    let loadId = 0;
    async function read(accept) {
      const id = ++loadId, started = generation;
      const superseded = () => id !== loadId || started !== generation;
      if (dirty()) {
        const result = await flushPending();
        if (superseded() || !result.ok || result.pending) return null;
      }
      const stored = await readStored();
      if (superseded()) return null;
      clearTimeout(saveTimer);
      saveTimer = null;
      if (stored.ok) {
        savedRevision = stored.revision;
        dirtyFabrics.clear();
        rewriteLibrary = false;
        persisted = generation;
        writesHeld = false;
        setSaveStatus({ ok: true });
      }
      if (!superseded()) accept(stored);
    }

    return { read, holdWrites, resumeWrites, scheduleSave, saveProject, markFabric,
      closeDatabase, saveStatus, saveNow, flushPending, onPending };
  }
  Q.projectPersistence = { create };
})((globalThis.Q = globalThis.Q || {}));
