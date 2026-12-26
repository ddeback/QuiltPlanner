/* Saved blocks are independent .quilt snapshots. Opening or starting a project
 * never clears them. The block library validates the files when it reads them. */
(function (Q) {
  'use strict';

  const options = globalThis.QUILT_STORE_OPTIONS || {};
  const database = (options.dbName || 'quilt-designer') + '-blocks';

  function open() {
    return new Promise((resolve, reject) => {
      const factory = 'indexedDB' in options ? options.indexedDB : globalThis.indexedDB;
      const request = factory.open(database, 1);
      let blocked = false;
      request.onblocked = () => {
        blocked = true;
        reject(new DOMException('Block storage is busy.', 'BlockedError'));
      };
      request.onupgradeneeded = () => {
        if (blocked) request.transaction.abort();
        else request.result.createObjectStore('blocks', { keyPath: 'id', autoIncrement: true });
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        // A blocked open can still finish after the caller has seen a failure.
        if (blocked) request.result.close();
        else resolve(request.result);
      };
    });
  }

  async function run(mode, action) {
    let db;
    try {
      db = await open();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction('blocks', mode);
        const request = action(tx.objectStore('blocks'));
        // The request may succeed and still be rolled back at commit.
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = () => reject(tx.error);
      });
    } catch (cause) {
      let message = 'This browser cannot access your saved blocks. Check your site storage settings.';
      if (cause?.name === 'QuotaExceededError') message = 'Browser storage is full. Free some space or download a block file.';
      if (cause?.name === 'BlockedError') message = 'Close other QuiltPlanner tabs and try the block library again.';
      throw new Error(message, { cause });
    } finally {
      db?.close();
    }
  }

  const list = () => run('readonly', (blocks) => blocks.getAll());
  // Different blocks may have the same name. Only the generated key identifies a saved copy.
  async function add(name, text) {
    if (typeof name !== 'string' || !name.trim()) throw new Error('Give the block a name before saving it.');
    if (typeof text !== 'string' || !text.trim()) throw new Error('The block file is empty.');
    return run('readwrite', (blocks) => blocks.add({ name, text }));
  }
  async function remove(id) {
    if (!Number.isSafeInteger(id) || id < 1) throw new Error('Select a saved block to remove.');
    await run('readwrite', (blocks) => blocks.delete(id));
  }

  Q.savedBlocks = { list, add, remove };
})((globalThis.Q = globalThis.Q || {}));
