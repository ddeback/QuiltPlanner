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
  // The store's save status: setStatus changes it and sends the notice, as store.js does.
  function fakeStore(status = { ok: true }) {
    const listeners = [];
    return {
      state: { fabrics: [] },
      saveStatus: () => ({ ...status }),
      subscribe: (fn) => listeners.push(fn),
      publish: (reason) => listeners.forEach((fn) => fn(reason)),
      setStatus(next) {
        status = next;
        for (const fn of listeners) fn('save-status');
      },
    };
  }
  // The quilt panel's Storage section, as app.js builds it.
  function storageSection() {
    const section = document.createElement('section');
    section.className = 'insp-section';
    section.hidden = true;
    section.innerHTML = '<p class="storage-line" id="storage-line"></p>';
    return { section, line: section.firstElementChild };
  }
  const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

  test('formatBytes picks a readable unit', () => {
    const f = S().formatBytes;
    assert.equal(f(0), '0 B');
    assert.equal(f(512), '512 B');
    assert.equal(f(1536), '1.5 KB');
    assert.equal(f(14 * 1024 * 1024), '14 MB');
    assert.equal(f(2.25 * 1024 ** 3), '2.3 GB');
  });

  test.each('save failure explains the problem and hides the storage line', [
    { label: 'unavailable', message: /private/i },
    { label: 'quota', message: /full/i },
    { label: 'conflict', message: /another tab.*autosave is paused.*save a quilt file before reloading/i },
    { label: 'blocked', message: /blocking a storage update.*autosave is paused.*save a quilt file.*clos.*tabs.*reload/i },
    { label: 'error', message: /saving failed/i },
    { label: 'unread', message: /autosave paused.*browser.*reload.*replace/i },
    { label: 'unsupported', message: /autosave paused.*browser.*format 3.*replace/i },
  ], async ({ label: reason, message }) => {
    const status = { ok: false, reason, message: 'x' };
    const banner = S().bannerText(status);
    if (typeof message === 'string') assert.equal(banner, message);
    else assert.ok(message.test(banner), banner);
    const { section, line } = storageSection();
    await S().fillStorageLine(line, fakeStorage(), fakeStore(status));
    assert.equal(section.hidden, true);
  });

  test('renderBanner shows on failure, hides on recovery, and its button saves', () => {
    const el = document.createElement('div');
    let saves = 0;
    S().renderBanner(el, { ok: false, reason: 'quota' }, () => saves++);
    assert.equal(el.hidden, false);
    assert.ok(/full/i.test(el.textContent));
    el.querySelector('button').click();
    assert.equal(saves, 1);
    assert.equal(S().bannerText({ ok: true }), '');
    S().renderBanner(el, { ok: true }, () => saves++);
    assert.equal(el.hidden, true);
  });

  test('startup offers confirmed replacement instead of downloading the blank canvas as a backup', () => {
    const el = document.createElement('div');
    const clicks = [];
    const actions = { newQuilt: () => clicks.push('new'), openFile: () => clicks.push('open') };
    for (const reason of ['unsupported', 'unread']) {
      const status = { ok: false, reason, hold: 'replace' };
      S().renderBanner(el, status, () => clicks.push('save'), actions);
      assert.equal(el.hidden, false);
      assert.equal(/reload/i.test(el.textContent), reason === 'unread');
      assert.ok(!/keep a copy/i.test(el.textContent));
      const buttons = [...el.querySelectorAll('button')];
      assert.deepEqual(buttons.map(b => b.textContent), ['New quilt', 'Open file']);
      buttons.forEach(b => b.click());
      for (const action of ['Starting a new quilt', 'Opening a file']) {
        const warning = S().replacementWarning(status, action);
        assert.ok(warning.includes(action) && /replace.*shapes and fabrics/i.test(warning));
        assert.ok(!/reload/i.test(warning));
      }
    }
    assert.deepEqual(clicks, ['new', 'open', 'new', 'open']);
    S().renderBanner(el, { ok: true }, () => {}, actions);
    assert.equal(el.hidden, true);
  });

  test('incomplete saves explain the loss and warn before New or Open replaces the saved data', () => {
    const status = { ok: false, reason: 'incomplete', hold: 'replace', message: '1 fabric is missing from the saved library.' };
    const banner = S().bannerText(status);
    assert.ok(banner.includes(status.message) && /autosave is paused/i.test(banner));
    for (const action of ['Starting a new quilt', 'Opening a file']) {
      const warning = S().replacementWarning(status, action);
      assert.ok(warning.includes(status.message) && warning.includes(action) && warning.includes('replaces the saved data'));
      assert.equal(S().replacementWarning({ ok: true }, action), '');
    }
  });

  test('persistence requests share a status check, including rejection and a marker written while waiting', async () => {
    for (const mode of ['request', 'persisted', 'marked', 'reject']) {
      const storage = fakeStorage(), memory = fakeMemory();
      const ask = S().makePersistAsker({ storage, memory, initialFabrics: [] });
      let queries = 0, finish;
      storage.persisted = () => {
        queries++;
        return new Promise((resolve, reject) => {
          finish = () => mode === 'reject' ? reject(Error('unavailable')) : resolve(mode === 'persisted');
        });
      };
      const burst = [ask([img('a')]), ask([img('a'), img('b')])];
      assert.equal(queries, 1);
      if (mode === 'marked') memory.setItem('quilt-designer.persist-asked', '1');
      finish();
      const requested = mode === 'request';
      assert.deepEqual(await Promise.all(burst), [requested, requested], mode);
      assert.equal(storage.calls, Number(requested), mode);
      assert.equal(await ask([img('b')]), false, 'both photo IDs were recorded');
      if (mode === 'reject') {
        storage.persisted = async () => false;
        assert.equal(await ask([img('c')]), true, 'a failed query can be retried for a new photo');
        assert.equal(storage.calls, 1);
      }
    }
  });

  test('persist asker ignores image fabrics that were there at start', async () => {
    const storage = fakeStorage();
    const ask = S().makePersistAsker({ storage, memory: fakeMemory(), initialFabrics: [img('sample1'), solid('s')] });
    assert.equal(await ask([img('sample1'), solid('s'), solid('new')]), false);
    assert.equal(storage.calls, 0);
  });

  test.each('adding a photo asks for storage once', [
    { label: 'fabrics' }, { label: 'quilt' }, { label: 'shapes' },
  ], async ({ label: reason }) => {
    const store = fakeStore(), storage = fakeStorage();
    S().init({ store, storage, memory: fakeMemory(), container: document.createElement('div') });
    store.state.fabrics = [img('pasted')];
    store.publish(reason);
    await settled();
    assert.equal(storage.calls, 1, 'asked on the original edit');
    store.publish('history');
    await settled();
    assert.equal(storage.calls, 1, 'history does not ask again');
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

  test('init puts the save banner first in its container, before what the container already holds', () => {
    const container = document.createElement('div');
    container.innerHTML = '<div class="stage-pills"></div><div id="notice"></div>';
    S().init({ save: () => {}, container, store: fakeStore(), storage: fakeStorage(), memory: fakeMemory() });
    assert.deepEqual([...container.children].map((c) => c.className || c.id), ['save-banner', 'stage-pills', 'notice']);
  });

  test('a showing storage line goes when saving fails and returns when it works again', async () => {
    const store = fakeStore();
    const storage = fakeStorage({ usage: 2048 });
    const { section, line } = storageSection();
    document.body.append(section);
    try {
      S().init({ save: () => {}, container: document.createElement('div'), store, storage, memory: fakeMemory() });
      await S().fillStorageLine(line, storage, store);
      assert.equal(section.hidden, false);
      store.setStatus({ ok: false, reason: 'quota' });
      assert.equal(section.hidden, true, 'gone as soon as saving fails');
      store.setStatus({ ok: true });
      await settled();
      assert.equal(section.hidden, false, 'back when saving works');
      assert.equal(line.textContent, 'Saved in this browser · 2 KB · may be cleared by the browser');
    } finally {
      section.remove();
    }
  });

  test('a save that fails while the browser is still measuring leaves no "Saved" line', async () => {
    let measure;
    const storage = { estimate: () => new Promise((resolve) => (measure = resolve)) };
    const store = fakeStore();
    const { section, line } = storageSection();
    const filling = S().fillStorageLine(line, storage, store);
    store.setStatus({ ok: false, reason: 'error' });
    measure({ usage: 2048 });
    await filling;
    assert.equal(section.hidden, true);
    assert.equal(line.textContent, '');
  });
})();
