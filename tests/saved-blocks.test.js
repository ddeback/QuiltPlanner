/* A disposable browser database for success, and request doubles for storage
 * failures. No writes to the autosave database or the user's block library. */
(function () {
  'use strict';

  const { list, add, remove } = Q.savedBlocks;
  const star = () => JSON.stringify(Q.sampleQuiltFiles.files['ohio-star']);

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

  async function withScratch(check) {
    const scratch = 'quilt-designer-tests-blocks-' + Math.random();
    const factory = {
      open(name, version) {
        assert.equal(name, 'quilt-designer-tests-blocks');
        return indexedDB.open(scratch, version);
      },
    };
    const reset = () => new Promise((resolve, reject) => {
      const deletion = indexedDB.deleteDatabase(scratch);
      deletion.onblocked = () => reject(new Error('The block library left a connection open.'));
      deletion.onsuccess = resolve;
      deletion.onerror = () => reject(deletion.error);
    });
    try {
      await withFactory(factory, () => check(reset));
    } finally {
      await reset();
    }
  }

  test('saved blocks: independent copies with the same name survive reopening and removing one', async () => {
    const file = JSON.stringify(fx.projectFile(fx.nine()));
    const printed = JSON.stringify({ ...JSON.parse(file), name: 'Printed' });
    const before = Q.store.exportProjectFile();
    await withScratch(async () => {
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
      assert.equal(await remove(saved[1]), false);
      assert.equal(await remove(saved[0]), true);
      assert.deepEqual(await list(), [{ id: second, name: 'Nine Patch', text: printed }]);
      assert.equal(Q.store.exportProjectFile(), before);
    });
  });

  test('saved blocks: a stale confirmation cannot remove a new block with the same key and name', async () => {
    await withScratch(async (reset) => {
      const name = 'My block';
      await add(name, JSON.stringify(Q.sampleQuiltFiles.files.pinwheel));
      const [shown] = await list();
      await reset();
      const text = star();
      assert.equal(await add(name, text), shown.id);
      assert.equal(await remove(shown), false);
      const current = await list();
      assert.deepEqual(current, [{ id: shown.id, name, text }]);
      const results = await Promise.all([remove(current[0]), remove(current[0])]);
      assert.equal(results.filter(Boolean).length, 1, 'only one transaction can delete the matching row');
      assert.deepEqual(await list(), []);
    });
  });

  test.each('saved blocks reject invalid input before opening storage', [
    { label: 'blank name', operation: () => add('   ', '{}'), message: 'name' },
    { label: 'empty file', operation: () => add('Star', ''), message: 'empty' },
    { label: 'invalid project', operation: () => add('Star', '{}'), message: 'project' },
    { label: 'unavailable photo', operation() {
      const file = JSON.parse(star());
      const { id, name } = file.fabrics[0];
      file.fabrics[0] = { id, name, kind: 'image', widthIn: 4, imgW: 10, imgH: 10, dataUrl: 'data:image/png;base64,YWJj' };
      return add('Star', JSON.stringify(file));
    }, message: 'photo is unavailable' },
    { label: 'bare key', operation: () => remove(1), message: 'Select' },
    { label: 'missing text', operation: () => remove({ id: 1, name: 'Star' }), message: 'Select' },
    { label: 'missing name', operation: () => remove({ id: 1, text: '{}' }), message: 'Select' },
    { label: 'text key', operation: () => remove({ id: '1', name: 'Star', text: '{}' }), message: 'Select' },
    { label: 'zero key', operation: () => remove({ id: 0, name: 'Star', text: '{}' }), message: 'Select' },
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
    await withFactory({ open() {
      queueMicrotask(() => request.onblocked());
      return request;
    } }, async () => {
      const saving = add('Star', star());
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
    await withFactory(factory, () => refusal(add('Star', star()), 'storage is full'));
    assert.ok(closed);
  });
})();
