/* Storage status: save-failure banner, asking the browser to keep the data, storage usage line. */
(function () {
  'use strict';
  const S = () => Q.storageStatus;

  // In-memory stand-ins for localStorage and navigator.storage.
  function fakeMemory() {
    const m = new Map();
    return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
  }
  function fakeStorage({ persisted = false, grant = true, usage = 0, quota = 1e9 } = {}) {
    const s = { calls: 0, persisted: () => Promise.resolve(persisted), estimate: () => Promise.resolve({ usage, quota }) };
    s.persist = () => {
      s.calls++;
      persisted = grant;
      return Promise.resolve(grant);
    };
    return s;
  }
  const img = (id) => ({ id, kind: 'image' });
  const solid = (id) => ({ id, kind: 'color' });

  test('formatBytes picks a readable unit', () => {
    const f = S().formatBytes;
    assert.equal(f(0), '0 B');
    assert.equal(f(512), '512 B');
    assert.equal(f(1536), '1.5 KB');
    assert.equal(f(14 * 1024 * 1024), '14 MB');
    assert.equal(f(2.25 * 1024 ** 3), '2.3 GB');
  });

  test('bannerText explains each failure reason and is empty when saving works', () => {
    const t = S().bannerText;
    assert.equal(t({ ok: true }), '');
    assert.ok(/private/i.test(t({ ok: false, reason: 'unavailable' })), 'unavailable mentions private browsing');
    assert.ok(/full/i.test(t({ ok: false, reason: 'quota' })), 'quota says storage is full');
    assert.ok(/saving failed/i.test(t({ ok: false, reason: 'error', message: 'x' })), 'error says saving failed');
  });

  test('renderBanner shows on failure, hides on recovery, and its button saves', () => {
    const el = document.createElement('div');
    let saves = 0;
    S().renderBanner(el, { ok: false, reason: 'quota' }, () => saves++);
    assert.equal(el.hidden, false);
    assert.ok(/full/i.test(el.textContent));
    el.querySelector('button').click();
    assert.equal(saves, 1);
    S().renderBanner(el, { ok: true }, () => saves++);
    assert.equal(el.hidden, true);
  });

  test('persist asker ignores image fabrics that were there at start', async () => {
    const storage = fakeStorage();
    const ask = S().makePersistAsker({ storage, memory: fakeMemory(), initialFabrics: [img('sample1'), solid('s')] });
    assert.equal(await ask([img('sample1'), solid('s'), solid('new')]), false);
    assert.equal(storage.calls, 0);
  });

  test('persist asker asks once when the user adds an image fabric', async () => {
    const storage = fakeStorage();
    const memory = fakeMemory();
    const ask = S().makePersistAsker({ storage, memory, initialFabrics: [img('sample1')] });
    assert.equal(await ask([img('sample1'), img('mine')]), true);
    assert.equal(await ask([img('sample1'), img('mine'), img('mine2')]), false);
    assert.equal(storage.calls, 1);
    const later = S().makePersistAsker({ storage, memory, initialFabrics: [] });
    assert.equal(await later([img('again')]), false, 'remembered across sessions');
    assert.equal(storage.calls, 1);
  });

  test('persist asker does not ask when storage is already kept', async () => {
    const storage = fakeStorage({ persisted: true });
    const ask = S().makePersistAsker({ storage, memory: fakeMemory(), initialFabrics: [] });
    assert.equal(await ask([img('mine')]), false);
    assert.equal(storage.calls, 0);
  });

  test('persist asker is a quiet no-op without the API', async () => {
    const ask = S().makePersistAsker({ storage: undefined, memory: fakeMemory(), initialFabrics: [] });
    assert.equal(await ask([img('mine')]), false);
    const throwing = { persisted: () => Promise.reject(new Error('blocked')), persist: () => Promise.reject(new Error('blocked')) };
    const ask2 = S().makePersistAsker({ storage: throwing, memory: fakeMemory(), initialFabrics: [] });
    assert.equal(await ask2([img('mine')]), false);
  });

  test('storageLine describes usage and whether storage is kept', async () => {
    assert.equal(
      await S().storageLine(fakeStorage({ usage: 14 * 1024 * 1024, persisted: true })),
      'Saved in this browser · 14 MB · kept safe'
    );
    assert.equal(
      await S().storageLine(fakeStorage({ usage: 2048, persisted: false })),
      'Saved in this browser · 2 KB · may be cleared by the browser'
    );
    assert.equal(await S().storageLine(undefined), '', 'no API, no line');
  });
})();
