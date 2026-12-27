/* Service worker update notifications and the public store and UI interfaces. */
(function () {
  'use strict';

  const { store, storeTest } = window.QTestStore;

  storeTest('R17 & R18b: Q.store exposes slimmed persistence surface while Q.recordChecks owns pure validators and Q.swStatus tracks SW lifecycle', async () => {
    const prunedFromStore = [
      'repairPiece', 'repairFill', 'repairShape', 'repairFabric', 'repairLibrary', 'repairQuilt',
      'pieceAsStored', 'knownFieldsOf', 'isReadablePiece', 'isReadableLibrary',
      'defaultQuilt', 'finiteOr', 'isCuttable', 'cuttableOr',
    ];
    for (const fn of prunedFromStore) {
      assert.equal(fn in store(), false, `${fn} moved off Q.store`);
      assert.equal(typeof Q.recordChecks[fn], 'function', `${fn} exported on Q.recordChecks`);
    }
    assert.equal(store().NO_REPAIRS, Q.recordChecks.NO_REPAIRS);
    assert.equal(store().recordFields, Q.recordChecks.recordFields);
    assert.equal(typeof store().UNSUPPORTED_FILE, 'string');
    assert.equal('v1Upgrade' in Q, false, 'Q.v1Upgrade removed from active runtime');

    assert.ok(Q.swStatus, 'Q.swStatus is loaded');
    assert.equal(Q.swStatus.UPDATE_READY_TOAST, 'Update ready — reload for the newest version');
    assert.equal('status' in Q.swStatus, false, 'unused Q.swStatus.status alias removed');

    const makeFakeTarget = () => {
      const listeners = {};
      return {
        listeners,
        addEventListener(type, cb) { (listeners[type] || (listeners[type] = [])).push(cb); },
        emit(type) { for (const cb of listeners[type] || []) cb(); },
      };
    };

    try {
      // 1. file: protocol or missing sw -> unsupported
      assert.deepEqual(await Q.swStatus.observe(null, 'https:'), {
        state: 'unsupported', controlled: false, updateReady: false, error: null,
      });
      assert.deepEqual(await Q.swStatus.observe({ register: async () => null }, 'file:'), {
        state: 'unsupported', controlled: false, updateReady: false, error: null,
      });

      // 2. First-time install (hadController === false): installed does NOT toast/set updateReady; activated sets ready
      {
        const toasts = [];
        const worker = Object.assign(makeFakeTarget(), { state: 'installing' });
        const reg = Object.assign(makeFakeTarget(), { installing: worker, waiting: null });
        const sw = Object.assign(makeFakeTarget(), { controller: null, register: async () => reg });
        await Q.swStatus.init({ sw, protocol: 'https:', onToast: (m) => toasts.push(m) });
        worker.state = 'installed';
        worker.emit('statechange');
        assert.deepEqual(toasts, [], 'first-time install does not toast');
        assert.equal(Q.swStatus.get().updateReady, false);
        worker.state = 'activated';
        worker.emit('statechange');
        assert.equal(Q.swStatus.get().state, 'ready');
        // Later superseded after activation must not clobber ready with install error
        worker.state = 'redundant';
        worker.emit('statechange');
        assert.equal(Q.swStatus.get().state, 'ready');
        assert.equal(Q.swStatus.get().error, null);
      }

      // 3. Healthy skipWaiting() update (hadController === true): installed sets update-ready + toasts ONCE,
      //    controllerchange deduplicates toast, and superseded worker activated -> redundant does NOT clobber state/error
      {
        const toasts = [];
        const worker = Object.assign(makeFakeTarget(), { state: 'installing' });
        const reg = Object.assign(makeFakeTarget(), { installing: worker, waiting: null });
        const sw = Object.assign(makeFakeTarget(), { controller: { id: 'old-sw' }, register: async () => reg });
        await Q.swStatus.init({ sw, protocol: 'https:', onToast: (m) => toasts.push(m) });
        worker.state = 'installed';
        worker.emit('statechange');
        assert.equal(Q.swStatus.get().state, 'update-ready');
        assert.equal(Q.swStatus.get().updateReady, true);
        assert.deepEqual(toasts, [Q.swStatus.UPDATE_READY_TOAST]);

        sw.emit('controllerchange');
        assert.deepEqual(toasts, [Q.swStatus.UPDATE_READY_TOAST], 'controllerchange deduplicates toast');

        worker.state = 'activated';
        worker.emit('statechange');
        worker.state = 'redundant';
        worker.emit('statechange');
        assert.equal(Q.swStatus.get().state, 'update-ready', 'activated -> redundant does not clobber update-ready');
        assert.equal(Q.swStatus.get().error, null, 'activated -> redundant sets no install error');
      }

      // 3b. Early controllerchange before sw.register() settles is captured immediately
      {
        const toasts = [];
        let resolveReg;
        const sw = Object.assign(makeFakeTarget(), {
          controller: { id: 'old-sw' },
          register: () => new Promise((r) => { resolveReg = r; }),
        });
        const pending = Q.swStatus.observe(sw, 'https:', (m) => toasts.push(m));
        sw.emit('controllerchange');
        assert.equal(Q.swStatus.get().state, 'update-ready');
        assert.deepEqual(toasts, [Q.swStatus.UPDATE_READY_TOAST]);
        await Promise.resolve();
        resolveReg(Object.assign(makeFakeTarget(), { installing: null, waiting: null }));
        await pending;
        assert.equal(Q.swStatus.get().state, 'update-ready');
      }

      // 4. Failed install (installing -> redundant without ever installing) sets state: 'redundant' and error
      {
        const toasts = [];
        const worker = Object.assign(makeFakeTarget(), { state: 'installing' });
        const reg = Object.assign(makeFakeTarget(), { installing: worker, waiting: null });
        const sw = Object.assign(makeFakeTarget(), { controller: { id: 'old-sw' }, register: async () => reg });
        await Q.swStatus.observe(sw, 'https:', (m) => toasts.push(m));
        worker.state = 'redundant';
        worker.emit('statechange');
        assert.equal(Q.swStatus.get().state, 'redundant');
        assert.equal(Q.swStatus.get().error, 'Service worker install became redundant');
        assert.deepEqual(toasts, []);
      }

      // 5. Already-waiting worker (reg.waiting && hadController) sets update-ready immediately AND still attaches updatefound
      {
        const toasts = [];
        const reg = Object.assign(makeFakeTarget(), { installing: null, waiting: { state: 'installed' } });
        const sw = Object.assign(makeFakeTarget(), { controller: { id: 'old-sw' }, register: async () => reg });
        await Q.swStatus.observe(sw, 'https:', (m) => toasts.push(m));
        assert.equal(Q.swStatus.get().state, 'update-ready');
        assert.deepEqual(toasts, [Q.swStatus.UPDATE_READY_TOAST]);
        assert.equal((reg.listeners.updatefound || []).length, 1, 'updatefound still attached when reg.waiting is present');
        const nextWorker = Object.assign(makeFakeTarget(), { state: 'installing' });
        reg.installing = nextWorker;
        reg.emit('updatefound');
        assert.equal((nextWorker.listeners.statechange || []).length, 1, 'subsequent updatefound worker is tracked');
      }

      // 6. sw.register() rejection sets state: 'failed' and error
      {
        const sw = Object.assign(makeFakeTarget(), {
          controller: null,
          register: async () => { throw new Error('blocked by policy'); },
        });
        const res = await Q.swStatus.observe(sw, 'https:', () => {});
        assert.equal(res.state, 'failed');
        assert.equal(res.error, 'blocked by policy');
      }

      // 7. Deduplication: calling observe twice on the same sw does not double-register controllerchange or updatefound
      {
        const toasts = [];
        const reg = Object.assign(makeFakeTarget(), { installing: null, waiting: null });
        const sw = Object.assign(makeFakeTarget(), { controller: { id: 'old-sw' }, register: async () => reg });
        await Q.swStatus.observe(sw, 'https:', (m) => toasts.push(m));
        await Q.swStatus.observe(sw, 'https:', (m) => toasts.push(m));
        assert.equal((sw.listeners.controllerchange || []).length, 1, 'controllerchange listener deduplicated per sw');
        assert.equal((reg.listeners.updatefound || []).length, 1, 'updatefound listener deduplicated per reg');
        sw.emit('controllerchange');
        assert.deepEqual(toasts, [Q.swStatus.UPDATE_READY_TOAST]);
      }
    } finally {
      // 8. Cleanly restore Q.swStatus state without leaking failed/redundant state
      await Q.swStatus.observe(null, 'file:');
    }

    // Regression guards for Q.ui & Q.editor in DOM-less test page
    assert.equal('focusCanvas' in Q.ui, false, 'unused Q.ui.focusCanvas export removed');
    assert.equal('isFocusLost' in Q.ui, false, 'unused Q.ui.isFocusLost export removed');
    Q.ui.notice('x');
    Q.ui.closeNotice();
    assert.equal(Q.ui.swatchStyle({ kind: 'color', color: '#123456' }), 'background:#123456');
    assert.equal(Q.ui.swatchStyle({ kind: 'color', color: 'red"><img src=x>' }), 'background:#bdbdbd');
    assert.equal(Q.ui.swatchStyle({ kind: 'image', id: 'missing-asset', widthIn: 6 }), 'background:#bdbdbd');
    assert.equal(Q.editor.valueView(), false);
    assert.equal(Q.editorStage.MIN_ZOOM, 1);
    assert.equal(Q.editorStage.MAX_ZOOM, 400);
  });
})();
