/* A disposable browser database for success, and request doubles for storage
 * failures. No writes to the autosave database or the user's block library. */
(function () {
  'use strict';

  const { list, add, remove } = Q.savedBlocks;

  async function withFactory(factory, check) {
    const options = window.QUILT_STORE_OPTIONS;
    const previous = Object.getOwnPropertyDescriptor(options, 'indexedDB');
    options.indexedDB = factory;
    try {
      await check();
    } finally {
      if (previous) Object.defineProperty(options, 'indexedDB', previous);
      else delete options.indexedDB;
    }
  }

  async function refusal(promise, phrase) {
    const error = await promise.catch((err) => err);
    assert.ok(error instanceof Error && error.message.includes(phrase), error?.message);
  }

  test('saved blocks: independent copies with the same name survive reopening and removing one', async () => {
    const scratch = 'quilt-designer-tests-blocks-' + Math.random();
    const factory = {
      open(name, version) {
        assert.equal(name, 'quilt-designer-tests-blocks');
        return indexedDB.open(scratch, version);
      },
    };
    const file = JSON.stringify(fx.v2File(fx.nine()));
    const printed = JSON.stringify({ ...JSON.parse(file), name: 'Printed' });
    const before = Q.store.exportProjectFile();
    try {
      await withFactory(factory, async () => {
        assert.deepEqual(await list(), []);
        const first = await add('Nine Patch', file);
        const second = await add('Nine Patch', printed);
        assert.ok(first > 0 && second > first);
        const saved = await list();
        assert.deepEqual(saved, [
          { id: first, name: 'Nine Patch', text: file },
          { id: second, name: 'Nine Patch', text: printed },
        ]);
        saved[1].name = 'Changed outside the library';
        await remove(first);
        assert.deepEqual(await list(), [{ id: second, name: 'Nine Patch', text: printed }]);
        assert.equal(Q.store.exportProjectFile(), before);
      });
    } finally {
      await new Promise((resolve, reject) => {
        const deletion = indexedDB.deleteDatabase(scratch);
        deletion.onblocked = () => reject(new Error('The block library left a connection open.'));
        deletion.onsuccess = resolve;
        deletion.onerror = () => reject(deletion.error);
      });
    }
  });

  test.each('saved blocks reject invalid input before opening storage', [
    { label: 'blank name', operation: () => add('   ', '{}'), message: 'name' },
    { label: 'empty file', operation: () => add('Star', ''), message: 'empty' },
    { label: 'text key', operation: () => remove('1'), message: 'Select' },
    { label: 'zero key', operation: () => remove(0), message: 'Select' },
  ], async ({ operation, message }) => {
    let opens = 0;
    const factory = { open() { opens++; throw new Error('Unexpected open'); } };
    await withFactory(factory, () => refusal(operation(), message));
    assert.equal(opens, 0);
  });

  test('saved blocks: unavailable storage explains the problem', () =>
    withFactory(null, () => refusal(list(), 'storage settings')));

  test('saved blocks: a late blocked open cannot write', async () => {
    let closed = false, wrote = false;
    const request = { result: { close() { closed = true; }, transaction() { wrote = true; } } };
    await withFactory({ open: () => request }, async () => {
      const saving = add('Star', '{}');
      request.onblocked();
      await refusal(saving, 'Close other');
      request.onsuccess();
      assert.ok(closed && !wrote);
    });
  });

  test('saved blocks: a quota failure at commit rejects a successful add and closes the connection', async () => {
    let closed = false;
    const factory = {
      open() {
        const request = { result: {
          close() { closed = true; },
          transaction() {
            const tx = { objectStore: () => ({ add: () => ({ result: 1 }) }) };
            queueMicrotask(() => {
              tx.error = new DOMException('Out of space', 'QuotaExceededError');
              tx.onabort();
            });
            return tx;
          },
        } };
        queueMicrotask(() => request.onsuccess());
        return request;
      },
    };
    await withFactory(factory, () => refusal(add('Star', '{}'), 'storage is full'));
    assert.ok(closed);
  });
})();
