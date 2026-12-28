/* Saved blocks are independent .quilt snapshots. Opening or starting a project
 * never clears them. Keep the raw rows available for recovery. */

import { blockLibrary } from './block-library.js';
import { fabricAssets } from './fabric-assets.js';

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
    if (cause?.name === 'BlockedError') message = 'Close other Quilt Designer tabs and try the block library again.';
    throw new Error(message, { cause });
  } finally {
    db?.close();
  }
}

const list = () => run('readonly', (blocks) => blocks.getAll());
const decode = (text) => blockLibrary.fromBrowserFile(text, fabricAssets.readBrowserFile);
// Different blocks may have the same name.
async function add(name, text) {
  if (typeof name !== 'string' || !name.trim()) throw new Error('Give the block a name before saving it.');
  if (typeof text !== 'string' || !text.trim()) throw new Error('The block file is empty.');
  // Validate the exact serialized snapshot before either the picker or the
  // block designer can commit it. Decoding images can outlive a transaction.
  await decode(text);
  return run('readwrite', (blocks) => blocks.add({ name, text }));
}

// Recreating the database can give a different block the same key. Compare
// the snapshot shown to the user and delete it in one write transaction.
async function remove(row) {
  const { id, name, text } = row || {};
  if (!Number.isSafeInteger(id) || id < 1 || typeof name !== 'string' || typeof text !== 'string')
    throw new Error('Select a saved block to remove.');
  let removed = false;
  await run('readwrite', (blocks) => {
    const request = blocks.get(id);
    request.onsuccess = () => {
      const current = request.result;
      if (current?.id !== id || current.name !== name || current.text !== text) return;
      blocks.delete(id);
      removed = true;
    };
    return request;
  });
  return removed;
}

export const savedBlocks = { list, decode, add, remove };
