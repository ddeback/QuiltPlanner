/* Recovery from unreadable saves and migration of the starter library. */
(function () {
  'use strict';

  const {
    store, S, storeTest, fresh, projectFile, addPiece, db, memoryIndexedDB, withIndexedDB, stored,
    writesDuring, putRecord, saveQuilt, saveDamagedRecord, changeAndSave, UNREADABLE, NO_REPAIRS,
    repairs, withCentrePieces, ids,
  } = window.QTestStore;

  // ---------------------------------------------------------------- a saved quilt load() cannot read

  const READ_ERROR = 'The stored record could not be read.';

  // factory's existing database, except that read-only transactions on storeName abort with READ_ERROR, the way a
  // failed request aborts its transaction (the request's error becomes the transaction's, then "abort" fires).
  // Writes still reach the database.
  function failingReads(factory, storeName) {
    const failedRead = () => {
      const t = { error: null, abort() {}, objectStore: () => ({ get: () => ({}), getAll: () => ({}) }) };
      queueMicrotask(() => {
        t.error = new DOMException(READ_ERROR, 'UnknownError');
        t.onabort();
      });
      return t;
    };
    const isFailing = (names, mode) => mode === 'readonly' && [].concat(names).includes(storeName);
    return {
      open(name, version) {
        const opening = factory.open(name, version);
        const req = {};
        opening.onsuccess = () => {
          const d = opening.result;
          req.result = { ...d, transaction: (names, mode) => (isFailing(names, mode) ? failedRead() : d.transaction(names, mode)) };
          req.onsuccess();
        };
        return req;
      },
    };
  }

  // A stand-in whose first open() throws, as open() does when the page may not use storage (a SecurityError);
  // later calls open factory's database.
  function failingFirstOpen(factory) {
    let opens = 0;
    return {
      open(name, version) {
        opens += 1;
        if (opens === 1) throw new DOMException('The database could not be opened.', 'SecurityError');
        return factory.open(name, version);
      },
    };
  }

  // Loads through standIn and runs fn there, then leaves a fresh store, so no later test is left holding writes.
  async function loadThrough(standIn, fn) {
    try {
      await withIndexedDB(standIn, async () => {
        await store().load();
        await fn();
      });
    } finally {
      await fresh();
    }
  }

  storeTest('store: a saved quilt that cannot be read is never written over, even after changes', async () => {
    const saved = await saveQuilt();
    await loadThrough(failingReads(db(), 'kv'), async () => {
      assert.deepEqual([S().name, S().pieces.length], ['Untitled quilt', 0], 'a blank quilt in memory');
      await changeAndSave();
      assert.deepEqual(await stored(), saved, 'the stored project and fabrics are unchanged');
      assert.deepEqual(store().saveStatus(), { ok: false, reason: 'unread', hold: 'replace', message: READ_ERROR });
    });
  });

  storeTest('store: a fabric library that cannot be read keeps the saved quilt from being written over too', async () => {
    const saved = await saveQuilt();
    await loadThrough(failingReads(db(), 'fabrics'), async () => {
      assert.deepEqual([S().name, S().pieces.length], ['Untitled quilt', 0], 'a blank quilt in memory');
      await changeAndSave();
      assert.deepEqual(await stored(), saved, 'the stored project and fabrics are unchanged');
      assert.equal(store().saveStatus().reason, 'unread');
    });
  });

  storeTest('store: after a failed read, a new quilt is written and saving is ok again', async () => {
    const saved = await saveQuilt();
    await loadThrough(failingReads(db(), 'kv'), async () => {
      await changeAndSave();
      assert.deepEqual(await stored(), saved, 'nothing written before the quilter replaced the quilt');
      store().newProject(false);
      assert.deepEqual(await store().saveNow(), { ok: true });
      const { project } = await stored();
      assert.deepEqual([project.name, project.layout.centre.pieces, project.fabricOrder], ['Untitled quilt', [], ids(S().fabrics)]);
    });
  });

  storeTest('store: after a failed read, an opened file is written and saving is ok again', async () => {
    const saved = await saveQuilt();
    await loadThrough(failingReads(db(), 'kv'), async () => {
      await changeAndSave();
      assert.deepEqual(await stored(), saved, 'nothing written before the quilter replaced the quilt');
      store().importProjectFile(projectFile({ width: 50, height: 65 }));
      assert.deepEqual(await store().saveNow(), { ok: true });
      const { project, fabrics } = await stored();
      assert.deepEqual([project.name, project.layout.centre.width, project.layout.centre.pieces, fabrics], ['File', 50, [], []]);
    });
  });

  storeTest('store: a database that fails to open at load is not written over when it opens later', async () => {
    const saved = await saveQuilt();
    await loadThrough(failingFirstOpen(db()), async () => {
      await changeAndSave();
      assert.deepEqual(await stored(), saved, 'the stored project and fabrics are unchanged');
      const status = store().saveStatus();
      assert.equal(status.reason, 'unavailable');
      assert.ok(Q.storageStatus.replacementWarning(status, 'Opening a file').includes('fabrics'));
      await store().load();
      assert.deepEqual([S().name, store().saveStatus()], [saved.project.name, { ok: true }]);
      assert.deepEqual(await stored(), saved, 'a successful retry reads the original project and palette');
    });
  });

  storeTest('store: after a failed read, a later load that reads the quilt lets saving resume', async () => {
    await saveQuilt();
    await withIndexedDB(failingReads(db(), 'kv'), () => store().load());
    await store().load();
    assert.deepEqual([S().name, store().saveStatus()], ['Saved quilt', { ok: true }]);
    const piece = addPiece(null);
    await store().saveNow();
    assert.ok((await stored()).project.layout.centre.pieces.some((p) => p.id === piece.id), 'the change is written');
  });

  storeTest('store: a stored record without a quilt is never written over, even after changes', async () => {
    const saved = await saveDamagedRecord((record) => {
      delete record.quilt;
      return record;
    });
    try {
      await store().load();
      assert.deepEqual([S().name, S().pieces.length], ['Untitled quilt', 0], 'a blank quilt in memory');
      await changeAndSave();
      assert.deepEqual(await stored(), saved, 'the stored record and fabrics are unchanged');
      assert.deepEqual(store().saveStatus(), { ok: false, reason: 'unread', hold: 'replace', message: 'The saved project holds no quilt.' });
    } finally {
      await fresh();
    }
  });

  storeTest('store: a stored record with a null piece is never written over, and load() still resolves', async () => {
    const saved = await saveDamagedRecord((record) => withCentrePieces(record, [...record.layout.centre.pieces, null]));
    try {
      S().shapes = [];
      S().fabrics = []; // as before the app's first load, so a blank quilt takes the default library
      const loading = await store().load().then(() => 'resolved', (err) => `rejected: ${err.message}`);
      assert.equal(loading, 'resolved');
      const inMemory = [S().name, S().pieces.length, S().fabrics.some((f) => f.name === 'Saved')];
      assert.deepEqual(inMemory, ['Untitled quilt', 0, false], 'a blank quilt and the default library in memory');
      await changeAndSave();
      assert.deepEqual(await stored(), saved, 'the stored record and fabrics are unchanged');
      assert.deepEqual(store().saveStatus(), { ok: false, reason: 'unread', hold: 'replace', message: UNREADABLE }, 'the plain message');
    } finally {
      await fresh();
    }
  });

  storeTest('store: a first visit, with nothing stored, writes the new quilt', async () => {
    await fresh();
    const empty = memoryIndexedDB();
    let status;
    await withIndexedDB(empty, async () => {
      await store().load();
      status = await store().flushPending();
    });
    assert.deepEqual(status, { ok: true });
    const { project, fabrics } = await stored(empty);
    assert.ok(fabrics.length > 0);
    assert.deepEqual(project.fabricOrder, ids(fabrics), 'startup writes the project and its library');
  });

  // The saved record as v0.7.1 wrote it (file format 1): no version, the quilt's size in its quilt, its pieces in one list
  // in drawing order, and every shape with its points (a shape given a points key keeps it as given).
  function v1RecordOf({ version, blocks, layout, order, ...record }) {
    const { width, height, pieces } = layout.centre;
    const byId = new Map(pieces.map((p) => [p.id, p]));
    const shapes = record.shapes.map((s) => ('points' in s ? s : { ...s, points: Q.geo.buildShape(s.type, s.params) }));
    return { ...record, quilt: { ...record.quilt, width, height }, shapes, pieces: order.map((id) => byId.get(id)) };
  }

  const NEWER = 'The saved quilt has a version Quilt Designer cannot read.';

  storeTest('format 1 removal: importProjectFile refuses Format 1 .quilt files with Q.store.UNSUPPORTED_FILE, and load() holds writes on legacy v1 IDB records', async () => {
    await fresh();
    S().name = 'Open quilt';
    for (const v1Obj of [
      { app: 'quilt-designer', version: 2, quilt: {}, layout: {}, blocks: [] },
      { app: 'quilt-designer', version: 1, name: 'Old v1', quilt: { width: 36, height: 36 }, shapes: [], fabrics: [], pieces: [] },
      { app: 'quilt-designer', name: 'Versionless v1', quilt: { width: 36, height: 36 }, shapes: [], fabrics: [], pieces: [] },
    ]) {
      let errMsg = null;
      try {
        store().importProjectFile(JSON.stringify(v1Obj));
      } catch (err) {
        errMsg = err.message;
      }
      assert.equal(errMsg, store().UNSUPPORTED_FILE, 'rejects unsupported files');
      assert.equal(S().name, 'Open quilt', 'open quilt untouched');
    }

    // Unsupported IndexedDB record is held unread and never overwritten
    const saved = await saveDamagedRecord((record) => v1RecordOf(record));
    try {
      await store().load();
      assert.deepEqual([S().name, S().pieces.length], ['Untitled quilt', 0], 'blank quilt in memory');
      await changeAndSave();
      assert.deepEqual(await stored(), saved, 'stored Format 1 record is never overwritten');
      assert.equal(store().saveStatus().ok, false);
      assert.equal(store().saveStatus().reason, 'unsupported');
      assert.equal(store().saveStatus().message, 'The saved quilt has a version Quilt Designer cannot read.');
    } finally {
      await fresh();
    }
  });

  storeTest('format 3: a record with version 4 is held unread, with writes held', async () => {
    const saved = await saveDamagedRecord((record) => ({ ...record, version: 4 }));
    try {
      await store().load();
      assert.deepEqual([S().name, S().pieces.length], ['Untitled quilt', 0], 'a blank quilt in memory');
      await changeAndSave();
      assert.deepEqual(await stored(), saved, 'the stored record and fabrics are unchanged');
      assert.deepEqual(store().saveStatus(), { ok: false, reason: 'unsupported', hold: 'replace', message: NEWER });
    } finally {
      await fresh();
    }
  });

  // ---------------------------------------------------------------- the library a first visit starts with
  test('store: the default library holds a diamond at each angle, the half and quarter diamond and the half hexagon', () => {
    assert.deepEqual(store().defaultShapes().map((s) => [s.name, s.type, s.params]), [
      ['Square', 'square', { size: 3 }],
      ['Rectangle', 'rectangle', { w: 6, h: 3 }],
      ['Half-square triangle', 'hst', { size: 3 }],
      ['Quarter-square triangle', 'qst', { size: 6 }],
      ['Flying geese', 'isoTriangle', { w: 6, h: 3 }],
      ['Equilateral triangle', 'equilateral', { size: 4 }],
      ['60° diamond', 'angleDiamond', { side: 2, angle: 60 }],
      ['45° diamond', 'angleDiamond', { side: 2, angle: 45 }],
      ['30° diamond', 'angleDiamond', { side: 2, angle: 30 }],
      ['Half diamond', 'halfDiamond', { side: 2 }],
      ['Quarter diamond', 'quarterDiamond', { side: 2 }],
      ['Hexagon', 'hexagon', { side: 2 }],
      ['Half hexagon', 'halfHexagon', { side: 2 }],
      ['Parallelogram', 'parallelogram', { w: 4, h: 2, slant: 2 }],
      ['Quarter circle', 'quarterCircle', { r: 3 }],
      ["Drunkard's path", 'drunkardsPath', { size: 3, r: 2 }],
      ['Octagon', 'octagon', { side: 1.25 }],
    ]);
  });
  test('store: the default library\'s 60° diamond is set by side and angle', () => {
    const diamond = store().defaultShapes().find((s) => s.name === '60° diamond');
    assert.equal(diamond.type, 'angleDiamond');
    assert.deepEqual(diamond.params, { side: 2, angle: 60 });
    assert.deepEqual(diamond.points, [[1, 0], [2, 1.7321], [1, 3.4641], [0, 1.7321]]);
  });

  // ---------------------------------------------------------------- the starting shapes a saved quilt from before v0.4.0 gains
  const NEW_FIVE = ['45° diamond', '30° diamond', 'Half diamond', 'Quarter diamond', 'Half hexagon'];
  // The twelve starting shapes as v0.3.0 stored them; its 60° diamond was set by width and height, with today's outline.
  const OLD_LIBRARY = [
    ['Square', 'square', { size: 3 }],
    ['Rectangle', 'rectangle', { w: 6, h: 3 }],
    ['Half-square triangle', 'hst', { size: 3 }],
    ['Quarter-square triangle', 'qst', { size: 6 }],
    ['Flying geese', 'isoTriangle', { w: 6, h: 3 }],
    ['Equilateral triangle', 'equilateral', { size: 4 }],
    ['60° diamond', 'diamond', { w: 2, h: 3.4641 }],
    ['Hexagon', 'hexagon', { side: 2 }],
    ['Parallelogram', 'parallelogram', { w: 4, h: 2, slant: 2 }],
    ['Quarter circle', 'quarterCircle', { r: 3 }],
    ["Drunkard's path", 'drunkardsPath', { size: 3, r: 2 }],
    ['Octagon', 'octagon', { side: 1.25 }],
  ].map(([name, type, params], i) => ({ id: `old${i + 1}`, name, type, params, points: Q.geo.buildShape(type, params) }));
  const shapeNames = (shapes) => shapes.map((s) => s.name);
  // Library shapes as a record holds them: a typed shape by its sizes alone, a custom one with its points.
  const asStored = (shapes) => shapes.map(({ points, ...shape }) => (shape.type === 'custom' ? { ...shape, points } : shape));

  // Replaces the saved quilt's record with one holding `shapes` at the starting level `starterLevel`, or at none, as a
  // release before the levels wrote it, when it is left out.
  async function putSavedLibrary(shapes, starterLevel) {
    const { project } = await saveQuilt();
    const record = { ...project, shapes, starterLevel };
    if (starterLevel === undefined) delete record.starterLevel;
    await putRecord(record);
  }

  storeTest('store: a saved quilt from before the new starting shapes gains them at the end, once', async () => {
    await putSavedLibrary(OLD_LIBRARY);
    try {
      await store().load();
      const starting = new Map(store().defaultShapes().map((s) => [s.name, s]));
      const added = S().shapes.slice(12);
      assert.equal(S().shapes.length, 17, 'seventeen shapes');
      assert.deepEqual(S().shapes.slice(0, 12).map((s) => s.id), OLD_LIBRARY.map((s) => s.id), 'the record\'s own shapes first, in order');
      assert.deepEqual(shapeNames(added), NEW_FIVE, 'the five new ones at the end');
      assert.deepEqual(added.map((s) => [s.type, s.params, s.points]), NEW_FIVE.map((name) => {
        const s = starting.get(name);
        return [s.type, s.params, s.points];
      }), 'each as the starting library holds it');
      assert.equal(new Set(S().shapes.map((s) => s.id)).size, 17, 'each with an id of its own');
      assert.deepEqual([store().lastShapesAdded(), store().lastRepairs()], [5, NO_REPAIRS]);
      // No saveNow() here: the record must hold what load() itself wrote back.
      const { project } = await stored();
      assert.deepEqual(project.shapes, asStored(S().shapes), 'the stored record holds the same seventeen');
      assert.equal(project.starterLevel, 1, 'the stored record is at the current level');
    } finally {
      await fresh();
    }
  });

  storeTest('store: the top-up happens once', async () => {
    await putSavedLibrary(OLD_LIBRARY);
    try {
      await store().load();
      assert.equal((await stored()).project.starterLevel, 1, 'the first load wrote the record back');
      await store().load();
      assert.deepEqual([S().shapes.length, store().lastShapesAdded()], [17, 0]);
    } finally {
      await fresh();
    }
  });

  storeTest('store: a starting shape deleted after the top-up stays deleted', async () => {
    await putSavedLibrary(OLD_LIBRARY);
    try {
      await store().load();
      const thirty = S().shapes.find((s) => s.name === '30° diamond');
      assert.ok(Q.quiltEdits.applyChange(Q.quiltEdits.removeShape(S(), thirty.id)).applied, 'the shape is removed');
      await store().saveNow();
      await store().load();
      assert.deepEqual([S().shapes.length, shapeNames(S().shapes).includes('30° diamond'), store().lastShapesAdded()], [16, false, 0]);
    } finally {
      await fresh();
    }
  });

  storeTest('store: a library that already holds an outline does not gain it again', async () => {
    const H = Q.geo.buildShape('halfHexagon', { side: 2 });
    const [a, b, c, d] = H;
    const drawn = (points, name) => ({ id: 'mine', name, type: 'custom', params: null, points });
    try {
      for (const [what, points] of [['as built', H], ['from the third corner, the other way round', [c, b, a, d]]]) {
        await putSavedLibrary([...OLD_LIBRARY, drawn(points, 'My half hex')]);
        await store().load();
        const names = shapeNames(S().shapes);
        assert.deepEqual([store().lastShapesAdded(), names.includes('Half hexagon'), S().shapes.length], [4, false, 17], what);
      }
      await putSavedLibrary([...OLD_LIBRARY, drawn(Q.geo.buildShape('square', { size: 2 }), 'Half diamond')]);
      await store().load();
      const halfDiamonds = shapeNames(S().shapes).filter((name) => name === 'Half diamond');
      assert.deepEqual([store().lastShapesAdded(), halfDiamonds.length], [5, 2], 'a name alone does not stop the starting shape');
    } finally {
      await fresh();
    }
  });

  storeTest('store: a library from v0.4.0 with no level gains nothing and is marked, without rewriting the fabrics', async () => {
    const library = store().defaultShapes();
    await putSavedLibrary(library);
    try {
      const { written, transactions } = await writesDuring(() => store().load());
      assert.deepEqual(S().shapes.map((s) => s.id), library.map((s) => s.id), 'the same seventeen, in order');
      assert.equal(store().lastShapesAdded(), 0);
      assert.equal(written.project.starterLevel, 1, 'the stored record is marked');
      assert.deepEqual(transactions, [['kv']], 'load() wrote the record alone');
    } finally {
      await fresh();
    }
  });

  storeTest('store: a saved quilt already at the current level gains nothing', async () => {
    const square = fx.shape('square', { size: 3 }, 'sq');
    try {
      for (const level of [1, 7]) {
        await putSavedLibrary([square], level);
        await store().load();
        assert.deepEqual([S().shapes.length, store().lastShapesAdded()], [1, 0], `level ${level}`);
      }
      assert.equal((await stored()).project.starterLevel, 7, 'a later level is not written back');
      for (const level of ['1', -1, 1.5, null]) {
        await putSavedLibrary(OLD_LIBRARY, level);
        await store().load();
        assert.equal(store().lastShapesAdded(), 5, `level ${JSON.stringify(level)} reads as 0`);
      }
    } finally {
      await fresh();
    }
  });

  storeTest('store: a quilt file opens with its own library and is saved at the current level', async () => {
    await putSavedLibrary(OLD_LIBRARY);
    try {
      await store().load();
      assert.equal(store().lastShapesAdded(), 5, 'the saved quilt open before the file gained five');
      store().importProjectFile(JSON.stringify(fx.projectFile({ name: 'Old file', quilt: {}, shapes: OLD_LIBRARY, fabrics: [], pieces: [] })));
      assert.deepEqual([S().shapes.length, store().lastShapesAdded()], [12, 0], 'the file\'s own twelve');
      await store().saveNow();
      assert.equal((await stored()).project.starterLevel, 1, 'saved at the current level');
      await store().load();
      assert.deepEqual([S().shapes.length, store().lastShapesAdded()], [12, 0], 'still twelve after a load');
      // Guard: the file format is unchanged.
      assert.ok(!Object.prototype.hasOwnProperty.call(JSON.parse(store().exportProjectFile()), 'starterLevel'), 'a quilt file holds no level');
    } finally {
      await fresh();
    }
  });

  storeTest('store: a repair and a top-up are written back together', async () => {
    const { project } = await saveQuilt();
    const brokenDrawn = { id: 'bad_drawn', name: 'Bad', type: 'custom', params: null, points: [[0, 0], [1, 1]] };
    const record = { ...project, shapes: [...asStored(OLD_LIBRARY), brokenDrawn] };
    delete record.starterLevel;
    await putRecord(record);
    try {
      const { written, transactions } = await writesDuring(() => store().load());
      assert.deepEqual([store().lastRepairs(), store().lastShapesAdded()], [repairs({ shapesRemoved: 1 }), 5]);
      const { shapes, starterLevel } = written.project;
      assert.equal(shapes.some((s) => s.id === 'bad_drawn'), false);
      assert.deepEqual([shapeNames(shapes.slice(12)), starterLevel], [NEW_FIVE, 1], 'the five new ones and the level are stored');
      assert.deepEqual(transactions, [['kv', 'fabrics']], 'one transaction writes the record and the library back');
    } finally {
      await fresh();
    }
  });

  // Guard: a first visit's library already holds every starting shape.
  storeTest('store: a new quilt starts with all the starting shapes and nothing to add', async () => {
    await putSavedLibrary(OLD_LIBRARY);
    await store().load();
    await fresh();
    assert.deepEqual([S().shapes.length, store().lastShapesAdded()], [17, 0]);
    assert.equal((await stored()).project.starterLevel, 1, 'the stored record is at the current level');
    const [first, second] = [store().defaultShapes(), store().defaultShapes()];
    assert.ok(first.every((shape, i) => shape.params !== second[i].params), 'two libraries share no sizes object');
  });

  storeTest('format 3: the starting-shape top-up runs on a library without starterLevel and compares outlines built from sizes', async () => {
    const { project } = await saveQuilt();
    const record = { ...project, shapes: asStored(OLD_LIBRARY) };
    delete record.starterLevel;
    await putRecord(record);
    try {
      await store().load();
      assert.deepEqual([S().shapes.length, store().lastShapesAdded()], [17, 5], 'a pre-starterLevel record gains the five');
      const { project: written } = await stored();
      const halfHexagon = { id: 'mine', name: 'My half hex', type: 'halfHexagon', params: { side: 2 } };
      await putRecord({ ...written, shapes: [...asStored(OLD_LIBRARY), halfHexagon], starterLevel: 0 });
      await store().load();
      assert.deepEqual([store().lastShapesAdded(), shapeNames(S().shapes).includes('Half hexagon')], [4, false], 'a record gains the four it lacks');
    } finally {
      await fresh();
    }
  });
})();
