// @ts-check
/* One coordinator per tab. Project and fabric writes commit together.
 * The editor owns the design. Only the database can acknowledge a save. */

import { sameValue } from './record-values.js';
import { recordChecks } from './record-checks.js';
import { reloadCheckpoint } from './reload-checkpoint.js';

/** @typedef {string | undefined} KnownRevision */
/** @typedef {{id:string}} Fabric */
/** @typedef {{version:3, name:string, fabricOrder:string[], layout:object, order:string[], blocks:object[], shapes:object[], quilt:object, locked:boolean}} Project */
/** @typedef {{project:Project, fabrics:readonly Fabric[]}} Snapshot */
/** @typedef {{revision:string, scope:symbol, fabrics:readonly Fabric[]}} Receipt */
/** @typedef {{ok:false, error:unknown}} ReadError */
/** @typedef {{ok:true, empty:boolean, revision:KnownRevision, project:unknown, fabrics:unknown[]} | ReadError} Stored */
/** @typedef {ReadError | {ok:true, empty:true} | {ok:true, empty?:false, opened:{fabrics:readonly Fabric[]}, incomplete?:string, repairs:Record<string,number>}} Prepared */
/** @typedef {'reload'|'replace'} Hold */
/** @typedef {'unavailable'|'quota'|'error'|'conflict'|'blocked'|'unread'|'unsupported'|'incomplete'} Failure */
/** @typedef {{ok:true, reason?:never, message?:never, hold?:never} | {ok:false, reason:Failure, message:string, hold?:Hold}} Status */
/** @typedef {{rewriteFabrics?:boolean, recoveryId?:string}} SaveOptions */

class StorageUnavailable extends Error {}
class SaveConflict extends Error {}
/** @param {unknown} err */
const errorText = err => err && typeof err === 'object' && 'message' in err ? String(err.message) : String(err);

/** @param {unknown} actual @param {KnownRevision} expected */
function checkRevision(actual, expected) {
  if (actual !== expected) throw new SaveConflict('Another tab saved a different version.');
}

/**
 * @param {{dbName?:string, indexedDB?:IDBFactory|null}} storeOptions
 * @param {() => Snapshot} snapshot
 * @param {() => void} onStatus
 * @param {() => symbol} currentScope
 */
function create(storeOptions, snapshot, onStatus, currentScope) {
  const { uid } = recordChecks;
  const DB_NAME = storeOptions.dbName || 'quilt-designer';
  const checkpoint = reloadCheckpoint.create(DB_NAME);
  /** @type {{id:string, generation:number} | undefined} */
  let handoff;
  /** @type {Receipt | undefined} */
  let committed;
  /** @type {Receipt | undefined} */
  let inFlight;
  const DB_VERSION = 3;
  /** @returns {Promise<IDBDatabase>} */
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
        req.onupgradeneeded = () => req.transaction?.abort();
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

  /** @type {Promise<IDBDatabase> | null} */
  let dbPromise = null;
  let forcedClose = false;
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
      /** @param {boolean} forced */
      function dropped(forced) {
        if (dbPromise !== opening) return;
        dbPromise = null;
        forcedClose = forced;
        committed = undefined;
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
    await drain;
    const pending = dbPromise;
    dbPromise = null;
    if (pending) await pending.then((d) => d.close(), () => {});
  }

  // An unread revision must never authorize a write against an empty row.
  const UNKNOWN = Symbol('revision not read');
  /** @type {typeof UNKNOWN | KnownRevision} */
  let savedRevision = UNKNOWN;

  /**
   * @param {string[]} names
   * @param {(kv:IDBObjectStore, t:IDBTransaction) => void} fn
   * @param {string} [next]
   * @returns {Promise<KnownRevision>}
   */
  async function tx(names, fn, next) {
    const d = await db();
    return new Promise((resolve, reject) => {
      const t = d.transaction(names, next === undefined ? 'readonly' : 'readwrite');
      const kv = t.objectStore('kv');
      const revision = kv.get('revision');
      t.onabort = () => reject(t.error || new Error('The browser cancelled the save.'));
      t.oncomplete = () => {
        if (next !== undefined) savedRevision = next;
        /** @type {unknown} */
        const token = revision.result;
        if (token !== undefined && typeof token !== 'string') reject(new Error('Invalid saved revision.'));
        else resolve(token);
      };
      if (next === undefined) return fn(kv, t);
      revision.onsuccess = () => {
        try {
          if (savedRevision === UNKNOWN) throw new SaveConflict('Reload the saved quilt before saving changes.');
          checkRevision(revision.result, savedRevision);
          fn(kv, t);
          kv.put(next, 'revision');
        } catch (error) {
          t.abort();
          reject(error);
        }
      };
    });
  }

  /** @type {Status} */
  let status = { ok: true };
  // Until a transaction succeeds each outstanding save must include the
  // library edits. A newer edit or a lost connection invalidates its receipt.
  /** @type {Set<string>} */
  const dirtyFabrics = new Set();
  let rewriteLibrary = false;
  let libraryRevision = 0;

  /** @param {string} id */
  function markFabric(id) {
    dirtyFabrics.add(id);
    libraryRevision++;
  }

  function markLibrary() {
    rewriteLibrary = true;
    libraryRevision++;
  }

  /** @type {Promise<void> | null} */
  let drain = null;
  let queued = false, requested = -1;

  /** @returns {Status & {pending?:boolean}} */
  function saveStatus() {
    return dirty() ? { ...status, pending: true } : { ...status };
  }

  /** @param {Status} next */
  function setSaveStatus(next) {
    const changed = next.ok !== status.ok || next.reason !== status.reason || next.message !== status.message || next.hold !== status.hold;
    status = next;
    if (changed) onStatus();
  }

  // The underlying failure explains the banner. The hold determines both
  // whether New/Open must ask about replacement and what can resume writes.
  /** @param {unknown} err @param {Failure} fallback @param {Hold} [hold] */
  function reportFailure(err, fallback, hold) {
    let reason = fallback;
    if (err instanceof SaveConflict) reason = 'conflict';
    if (err instanceof StorageUnavailable) {
      reason = err.cause instanceof DOMException && err.cause.name === 'BlockedError' ? 'blocked' : 'unavailable';
    }
    if (reason === 'conflict' || reason === 'blocked') hold = 'reload';
    setSaveStatus({ ok: false, reason, message: errorText(err), ...(hold && { hold }) });
  }

  /** @param {unknown} err @param {Failure} [reason] */
  function holdWrites(err, reason = 'unread') {
    reportFailure(err, reason, 'replace');
  }

  function resumeWrites() {
    // Explicit New and Open retire all previous recovery rights.
    checkpoint.discard();
    handoff = undefined;
    committed = undefined;
    if (status.hold === 'reload') return;
    // Explicit replacement can start from an unversioned record. Never
    // adopt an unseen writer's revision when the database becomes available.
    if (savedRevision === UNKNOWN) savedRevision = undefined;
    if (status.hold) {
      const { hold, ...next } = status;
      setSaveStatus(next);
    }
  }

  /** @param {string[]} storeNames @param {readonly Fabric[]} fabrics
   * @param {(kv:IDBObjectStore, t:IDBTransaction) => void} fn */
  async function write(storeNames, fabrics, fn) {
    const revision = libraryRevision, writing = generation;
    const receipt = { revision: uid('revision'), scope: currentScope(), fabrics };
    inFlight = receipt;
    try {
      await tx(storeNames, fn, receipt.revision);
    } catch (err) {
      if (storeNames.includes('fabrics')) rewriteLibrary = true;
      reportFailure(err, err instanceof DOMException && err.name === 'QuotaExceededError' ? 'quota' : 'error');
      return false;
    } finally {
      inFlight = undefined;
    }
    committed = receipt;
    if (handoff?.generation === writing) {
      checkpoint.discard(handoff.id);
      handoff = undefined;
    }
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
  }

  /** @returns {Promise<Stored>} */
  async function readStored() {
    try {
      // A second tab can save while this one opens. Read one consistent version.
      /** @type {{project?: IDBRequest<unknown>, fabrics?: IDBRequest<unknown[]>}} */
      const rows = {};
      const revision = await tx(['kv', 'fabrics'], (kv, t) => {
        rows.project = kv.get('project');
        rows.fabrics = t.objectStore('fabrics').getAll();
      });
      // Either a revision or a surviving fabric distinguishes a lost project from first use.
      if (!rows.project || !rows.fabrics) throw new Error('The saved project could not be read.');
      const project = rows.project.result, fabrics = rows.fabrics.result;
      const empty = project === undefined && revision === undefined && fabrics.length === 0;
      return { ok: true, empty, revision, project, fabrics };
    } catch (error) {
      return { ok: false, error };
    }
  }

  // A receipt for an earlier quilt or earlier edit never acknowledges the current one.
  let generation = 0, persisted = 0;
  // A conflict or unreadable record pauses all writes. The banner then
  // reports the hold, rather than promising a queued save.
  const dirty = () => !status.hold && generation !== persisted;
  /** @type {Set<(dirty:boolean) => void>} */
  const pendingListeners = new Set();
  /** @param {(dirty:boolean) => void} fn */
  function onPending(fn) {
    pendingListeners.add(fn);
    return () => pendingListeners.delete(fn);
  }
  function notifyPending() {
    for (const fn of pendingListeners) fn(dirty());
  }

  /** @type {number | undefined} */
  let saveTimer;
  function cancelDelayedSave() {
    clearTimeout(saveTimer);
    saveTimer = undefined;
  }

  /** @param {string} [reason] */
  function scheduleSave(reason) {
    if (reason === 'fabrics' || reason === 'name') return saveProject();
    edited();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => persist(), 400);
  }

  function edited() {
    const wasPending = dirty();
    generation++;
    if (!wasPending) notifyPending();
  }

  /** @param {SaveOptions} [options] */
  function saveProject(options) {
    edited();
    if (options?.recoveryId) handoff = { id: options.recoveryId, generation };
    return persist(options);
  }

  // Only the active transaction owns a snapshot. While blocked we retain
  // one request for the latest state, never a queue of stale project trees.
  /** @param {SaveOptions} [options] @param {boolean} [force] */
  function persist(options = {}, force = false) {
    cancelDelayedSave();
    if (options.rewriteFabrics) markLibrary();
    if (status.hold) return;
    if (!drain) drain = drainSnapshots();
    else if (generation !== requested || options.rewriteFabrics || force) queued = true;
  }

  async function drainSnapshots() {
    try {
      do {
        // An edit after the queued request may have armed another timer.
        // The snapshot below already includes it.
        cancelDelayedSave();
        queued = false;
        requested = generation;
        if (!await writeLatest()) break;
      } while (queued && !status.hold);
    } finally {
      drain = null;
    }
  }

  function writeLatest() {
    const { project, fabrics } = snapshot();
    // Capture both stores now. The database may still be opening when a
    // second quilt replaces this one, or a fabric is updated in place.
    const rewrite = rewriteLibrary;
    /** @type {Map<string, Fabric | null>} */
    const changes = new Map();
    if (rewrite || dirtyFabrics.size) {
      if (!rewrite) for (const id of dirtyFabrics) changes.set(id, null);
      for (const f of fabrics) if (rewrite || dirtyFabrics.has(f.id)) changes.set(f.id, { ...f });
    }
    return write(rewrite || changes.size ? ['kv', 'fabrics'] : ['kv'], fabrics, (kv, t) => {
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
    // A pending edit already has a generation. A caller may also explicitly
    // request a fresh write without a tracked change.
    persist({}, !dirty());
    await drain;
    return saveStatus();
  }

  async function flushPending() {
    if (dirty() && (saveTimer !== undefined || !drain || generation !== requested)) persist();
    await drain;
    return saveStatus();
  }

  // Both the old revision and the active write may be visible on reload.
  // A palette is immutable, so identity proves that no photo or colour delta
  // is missing, even when Undo returns to the exact previous library.
  function flushOnExit() {
    void flushPending();
    if (generation === persisted) return true;
    if (status.hold) return false;
    const { project, fabrics } = snapshot();
    const revisions = [];
    for (const receipt of [committed, inFlight]) {
      if (receipt?.scope === currentScope() && receipt.fabrics === fabrics) revisions.push(receipt.revision);
    }
    if (!revisions.length) return false;
    const id = checkpoint.save(project, revisions);
    if (id) handoff = { id, generation };
    // Undo can restore the committed palette while a different one is
    // still being written. Keep the checkpoint for a possible abort, but
    // warn unless it works with either outcome of the transaction.
    return !!id && !!committed && revisions.includes(committed.revision) &&
      (!inFlight || revisions.includes(inFlight.revision));
  }

  // A newer load, New, Open or edit supersedes the read, including during a flush.
  let loadId = 0;
  /** @param {(stored:Stored) => Promise<Prepared>} prepare
   * @param {(record:Prepared, recoveryId?:string) => void} accept */
  async function read(prepare, accept) {
    const id = ++loadId, started = generation;
    const superseded = () => id !== loadId || started !== generation;
    if (dirty() || drain) {
      const result = await flushPending();
      if (superseded() || !result.ok || result.pending) return null;
    }
    const readLibraryRevision = libraryRevision;
    const stored = await readStored();
    if (superseded()) return null;
    // Decoding photos may outlive the read. Keep the current revision and
    // pending edits intact until the replacement project is ready.
    const record = await prepare(stored);
    if (superseded()) return null;
    cancelDelayedSave();
    if (!stored.ok) return accept(record);

    // A successful read may still have been invalidated while decoding.
    // Never clear a rewrite request received during that window.
    const draft = record.ok && !record.empty && !record.incomplete && readLibraryRevision === libraryRevision
      ? checkpoint.read(stored.revision, record.opened.fabrics) : undefined;
    let accepted = record;
    if (draft && !sameValue(draft.project, stored.project)) {
      const candidate = await prepare({ ...stored, project: draft.project });
      if (superseded()) return null;
      if (candidate.ok && !candidate.empty && !candidate.incomplete && !recordChecks.wasRepaired(candidate.repairs))
        accepted = candidate;
    }
    if (draft && accepted === record) checkpoint.discard(draft.id);
    savedRevision = stored.revision;
    dirtyFabrics.clear();
    rewriteLibrary = readLibraryRevision !== libraryRevision;
    persisted = generation;
    committed = undefined;
    if (accepted.ok) {
      if (!accepted.empty && accepted.incomplete) holdWrites(accepted.incomplete, 'incomplete');
      else {
        if (!accepted.empty && !rewriteLibrary && stored.revision !== undefined) {
          committed = { revision: stored.revision, scope: currentScope(), fabrics: accepted.opened.fabrics };
        }
        setSaveStatus({ ok: true });
      }
    }
    if (!superseded()) accept(accepted, accepted !== record ? draft?.id : undefined);
  }

  return { read, holdWrites, resumeWrites, scheduleSave, saveProject, markFabric, editGeneration: () => generation,
    closeDatabase, saveStatus, saveNow, flushPending, flushOnExit, onPending };
}
export const projectPersistence = { create };
