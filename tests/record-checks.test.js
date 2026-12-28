/* Validation and repair tests for malformed/untrusted .quilt files and stored records (split from store.test.js). */
(function () {
  'use strict';

  const {
    store, S, storeTest, fresh, openQuilt, projectFile, stored, writesDuring,
    putRecord, putFabricRecord, saveCentre, saveQuilt, saveDamagedRecord, changeAndSave,
    PNG, UNREADABLE, NO_REPAIRS, repairs, withCentrePieces, sq, zigzag, colourFabric,
  } = window.QTestStore;

  test('record identity preserves drawing order and local IDs, independent of field order', () => {
    const a = { id: 'first', copy: { flipY: 1, rotation: 90 }, order: ['blue', 'red'] };
    const b = { order: ['blue', 'red'], copy: { rotation: 90, flipY: 1 }, id: 'first', optional: undefined };
    assert.ok(Q.sameValue(a, b));
    assert.equal(Q.sameValue(a, { ...b, order: ['red', 'blue'] }), false);
    const other = { ...b, id: 'another' };
    assert.equal(Q.sameValue(a, other), false);
    assert.ok(Q.patchLibrary.sameRecord(a, other), 'only detached record matching ignores the source ID');
  });

  // ---------------------------------------------------------------- quoted numbers

  // A hand-edited file can quote its numbers, and `+` joins quoted ones: "1.5" + 4 is "1.54".
  const sizeAndPlaces = () => [S().quilt.width, S().quilt.height, S().pieces.map((p) => [p.x, p.y])];

  storeTest('store: a project file with quoted sizes and positions opens with numbers, and a border lands right', async () => {
    const sq = fx.shape('square', { size: 3 });
    await openQuilt({ width: '36', height: '48' }, [sq], [fx.piece(sq, { x: '1.5', y: '2' })]);
    assert.deepEqual(sizeAndPlaces(), [36, 48, [[1.5, 2]]]);
    const change = Q.borders.addBorder(S(), { width: 4, fabricId: null }, store().uid);
    assert.equal(change.ok, true, change.message);
    const shown = Q.layout.view(change.tree, S().shapes);
    assert.deepEqual([shown.width, shown.height, shown.pieces[0].x, shown.pieces[0].y], [44, 56, 5.5, 6]);
    await store().saveNow();
  });

  storeTest('store: quoted sizes and positions saved in the browser load as numbers', async () => {
    await fresh();
    await saveCentre({ width: '36', height: '48', pieces: [{ id: 'q', x: '1.5', y: '2' }] });
    await store().load();
    assert.deepEqual(sizeAndPlaces(), [36, 48, [[1.5, 2]]]);
  });

  storeTest('store: a quilt side that is not a number above 0 opens as the default 36', async () => {
    await fresh();
    store().importProjectFile(projectFile({ width: 'abc', height: -5 }));
    assert.deepEqual([S().quilt.width, S().quilt.height], [36, 36]);
    await store().saveNow();
  });

  storeTest('store: a piece position that is not a number opens as 0', async () => {
    await fresh();
    store().importProjectFile(projectFile({}, [{ id: 'a', x: 'abc', y: 2 }, { id: 'b' }, { id: 'c', x: null, y: 'abc' }]));
    assert.deepEqual(S().pieces.map((p) => [p.x, p.y]), [[0, 2], [0, 0], [0, 0]]);
    await store().saveNow();
  });

  storeTest('store: good sizes and positions open as they are, a 500″ quilt included', async () => {
    await fresh();
    store().importProjectFile(projectFile({ width: 500, height: 48 }, [{ id: 'a', x: -3.25, y: 2 }]));
    assert.deepEqual(sizeAndPlaces(), [500, 48, [[-3.25, 2]]]);
    await store().saveNow();
  });

  storeTest('store: a project file with a quoted grid, snap step, angle and seam opens with numbers', async () => {
    await fresh();
    store().importProjectFile(projectFile({ gridSize: '2', snapStep: '0.25', seamAllowance: '0.5' }, [{ id: 'a', x: 1, y: 1, rotation: '90' }]));
    assert.deepEqual([S().quilt.gridSize, S().quilt.snapStep, S().pieces[0].rotation, S().quilt.seamAllowance], [2, 0.25, 90, 0.5]);
    assert.equal(Q.cutPlan.settings(S().quilt).seam, 0.5, 'the guide plans with the seam the file holds');
    await store().saveNow();
  });

  storeTest('store: a grid, snap step or angle that is not a usable number opens as 1, 0.5 or 0', async () => {
    await fresh();
    store().importProjectFile(projectFile({ gridSize: 'abc', snapStep: -1 }, [{ id: 'a', x: 1, y: 1, rotation: 'x' }]));
    assert.deepEqual([S().quilt.gridSize, S().quilt.snapStep, S().pieces[0].rotation], [1, 0.5, 0]);
    await store().saveNow();
  });

  storeTest('grid and snap settings use the same minimum in live edits and saved files', async () => {
    await fresh();
    store().setViewSettings({ gridSize: 1 / 32, snapStep: 1 / 64 });
    store().setViewSettings({ gridSize: 0, snapStep: 0.01 });
    for (const quilt of [S().quilt, JSON.parse(store().exportProjectFile()).quilt]) {
      assert.deepEqual([quilt.gridSize, quilt.snapStep], [1 / 32, 1 / 64]);
    }
    await store().saveNow();
  });

  storeTest('store: good grid, snap, angle and cutting values open as they are', async () => {
    await fresh();
    const quilt = { gridSize: 0.25, snapStep: 0.125, seamAllowance: 0.375, fabricWidth: 44, wastePercent: 0, backingOverage: 6, bindingStripWidth: 2.25, copies: 3 };
    store().importProjectFile(projectFile(quilt, [{ id: 'a', x: 1, y: 1, rotation: -90 }]));
    const opened = Object.fromEntries(Object.keys(quilt).map((k) => [k, S().quilt[k]]));
    assert.deepEqual([opened, S().pieces[0].rotation], [quilt, -90]);
    await store().saveNow();
  });

  storeTest('store: a cutting setting that is not a number is left for the guide to replace with its default', async () => {
    await fresh();
    store().importProjectFile(projectFile({ seamAllowance: 'abc', fabricWidth: '' }));
    assert.deepEqual([S().quilt.seamAllowance, S().quilt.fabricWidth], ['abc', '']);
    const { seam, width } = Q.cutPlan.settings(S().quilt);
    assert.deepEqual([seam, width], [0.25, 40]);
    await store().saveNow();
  });

  // ---------------------------------------------------------------- untrusted colours and ids

  const colourFile = (fabricColor, quilt) => JSON.stringify(fx.projectFile({ name: 'Colours', quilt,
    shapes: [sq()], fabrics: [{ id: 'f1', name: 'Probe', kind: 'color', color: fabricColor }],
    pieces: [fx.piece(sq(), { id: 'p1', fabricId: 'f1' })] }));
  const colours = () => [store().fabricById('f1').color, S().quilt.background, S().quilt.seamColor];

  // The order is fabric, background, seam.
  const DEFAULT_COLOURS = ['#bdbdbd', '#fbfaf7', '#2b2b2b'];
  storeTest.each('opening a quilt normalizes colours without a repair notice', [
    { label: 'unsafe markup', input: ['red"><img src=x onerror="window.__ran=1">', '#fff" onload="x', 'url(javascript:x)'], expected: DEFAULT_COLOURS },
    { label: 'preserve case', input: ['#ABC', '#aabbcc', '#AABBCC'], expected: ['#AABBCC', '#aabbcc', '#AABBCC'] },
    { label: 'expand short hex', input: ['#fA0', '#fff', '#000'], expected: ['#ffAA00', '#ffffff', '#000000'] },
    ...['#ffff', '#ffffffff', 'fff'].map((bad) => ({ label: bad, input: [bad, bad, bad], expected: DEFAULT_COLOURS })),
  ], async ({ input: [fabric, background, seamColor], expected }) => {
    await fresh();
    store().importProjectFile(colourFile(fabric, { background, seamColor }));
    assert.deepEqual(colours(), expected);
    assert.deepEqual(store().lastRepairs(), NO_REPAIRS);
    await store().saveNow();
  });

  storeTest('store: a file with an unreadable id is refused and changes nothing', async () => {
    await fresh();
    S().name = 'Open quilt';
    const shape = sq();
    const fabric = colourFabric();
    const piece = fx.piece(shape, { id: 'p1', fabricId: 'f1' });
    const files = {
      'piece id': libraryFile([shape], [fabric], [{ ...piece, id: 'p"><x' }]),
      'piece shapeId': libraryFile([shape], [fabric], [{ ...piece, shapeId: 'sq" onload="x' }]),
      'piece fabricId': libraryFile([shape], [fabric], [{ ...piece, fabricId: '<f1>' }]),
      'shape id': libraryFile([{ ...shape, id: 'a b' }], [fabric], [piece]),
      'fabric id': libraryFile([shape], [{ ...fabric, id: 'x'.repeat(65) }], [piece]),
    };
    for (const [what, text] of Object.entries(files)) {
      let message = null;
      try {
        store().importProjectFile(text);
      } catch (err) {
        message = err.message;
      }
      assert.equal(message, UNREADABLE, what);
      assert.equal(S().name, 'Open quilt', `${what}: the open quilt is untouched`);
    }
    await store().saveNow();
  });

  storeTest('store: a stored record with a bad colour opens repaired', async () => {
    await fresh();
    const f = store().addFabric({ name: 'Stored', kind: 'color', color: '#123456' });
    store().updateFabric(f.id, { color: 'red"><img src=x onerror="window.__ran=1">' });
    Object.assign(S().quilt, { background: '#fff" onload="x', seamColor: 'url(javascript:x)' });
    await store().saveNow();
    await store().load();
    assert.deepEqual([store().fabricById(f.id).color, S().quilt.background, S().quilt.seamColor], ['#bdbdbd', '#fbfaf7', '#2b2b2b']);
    assert.equal(store().saveStatus().ok, true, 'the record opened');
  });

  storeTest('store: a stored record opens with a 3-digit colour, a print placement and a fabric width made usable, without a notice', async () => {
    await fresh();
    // The in-memory database keeps only the last of overlapping writes to one store, so each fabric is saved on its own.
    const solid = store().addFabric({ name: 'Stored', kind: 'color', color: '#123456' });
    store().updateFabric(solid.id, { color: '#fA0' });
    await store().saveNow();
    const print = store().addFabric({ name: 'Print', kind: 'image', widthIn: 8, dataUrl: PNG, imgW: 1, imgH: 1 });
    store().updateFabric(print.id, { widthIn: 'wide' });
    Object.assign(S().quilt, { background: '#fff', seamColor: '#000' });
    await saveCentre({ pieces: [{ id: 'p1', x: 1, y: 1, fill: { zoom: '2', rotation: 'x' } }] });
    await store().load();
    assert.deepEqual([store().fabricById(solid.id).color, S().quilt.background, S().quilt.seamColor], ['#ffAA00', '#ffffff', '#000000']);
    assert.deepEqual([store().fabricById(print.id).widthIn, S().pieces[0].fill], [6, { zoom: 2 }]);
    assert.deepEqual(store().lastRepairs(), NO_REPAIRS);
  });

  storeTest('store: a stored record with an unreadable piece id is refused like a damaged one', async () => {
    const saved = await saveDamagedRecord((record) => withCentrePieces(record, record.layout.centre.pieces.map((p) => ({ ...p, id: 'p"><x' }))));
    try {
      await store().load();
      assert.deepEqual([S().name, S().pieces.length], ['Untitled quilt', 0], 'a blank quilt in memory');
      await changeAndSave();
      assert.deepEqual(await stored(), saved, 'the stored record and fabrics are unchanged');
      assert.deepEqual(store().saveStatus(), { ok: false, reason: 'unread', hold: 'replace', message: UNREADABLE });
    } finally {
      await fresh();
    }
  });

  // ---------------------------------------------------------------- a library that cannot be drawn is repaired

  const printFabric = (overrides = {}) => ({ id: 'f2', name: 'Print', kind: 'image', widthIn: 8, dataUrl: PNG, imgW: 1, imgH: 1, ...overrides });
  const libraryFile = (shapes, fabrics, pieces = []) => JSON.stringify({
    app: 'quilt-designer', version: 3, name: 'Bad', quilt: {}, locked: false,
    shapes, fabrics, blocks: [],
    layout: { centre: { width: 36, height: 36, pieces, grids: [] }, borders: [] },
    order: pieces.map(p => p?.id),
  });
  const goodShapes = () => [sq(), fx.shape('hst', { size: 3 }, 'hst')];
  const openQuiltFile = () => libraryFile(goodShapes(), [colourFabric()], [fx.piece(sq(), { id: 'p1', fabricId: 'f1' })]);
  const quiltInMemory = () => JSON.stringify([S().name, S().pieces, S().shapes, S().fabrics]);

  // Opens each file over the same open quilt and says what became of it: the message it was refused with (else
  // 'opened'), whether the quilt in memory is as it was, and what look() reads from the quilt now open.
  function attemptsAt(files, look = () => ({})) {
    return Object.fromEntries(Object.entries(files).map(([what, text]) => {
      store().importProjectFile(openQuiltFile());
      S().name = 'Open quilt';
      const before = quiltInMemory();
      let message = 'opened';
      try {
        store().importProjectFile(text);
      } catch (err) {
        message = err.message;
      }
      return [what, { message, untouched: quiltInMemory() === before, ...look() }];
    }));
  }
  const allAs = (files, outcome) => Object.fromEntries(Object.keys(files).map((what) => [what, outcome]));
  const libraryIds = () => ({ shapes: S().shapes.map((s) => s.id), fabrics: S().fabrics.map((f) => f.id) });
  const withRepairs = (look) => () => ({ ...look(), repairs: store().lastRepairs() });

  storeTest('store: refuse a missing library and count unusable entries inside valid lists', async () => {
    await fresh();
    const files = {
      'shapes {}': libraryFile({}, [colourFabric()]),
      "shapes 'x'": libraryFile('x', [colourFabric()]),
      'shapes 0': libraryFile(0, [colourFabric()]),
      'shapes false': libraryFile(false, [colourFabric()]),
      'fabrics 7': libraryFile(goodShapes(), 7),
      "fabrics ''": libraryFile(goodShapes(), ''),
    };
    assert.deepEqual(attemptsAt(files), allAs(files, { message: 'This quilt is missing its shapes or fabrics.', untouched: true }));
    const entries = {
      'a null shape and a numbered one': libraryFile([null, ...goodShapes(), 5], [colourFabric()]),
      'a null fabric and a list as one': libraryFile(goodShapes(), [null, colourFabric(), ['f9']]),
    };
    const opened = (library, counts) => ({ message: 'opened', untouched: false, ...library, repairs: repairs(counts) });
    assert.deepEqual(attemptsAt(entries, withRepairs(libraryIds)), {
      'a null shape and a numbered one': opened({ shapes: ['sq', 'hst'], fabrics: ['f1'] }, { shapesRemoved: 2 }),
      'a null fabric and a list as one': opened({ shapes: ['sq', 'hst'], fabrics: ['f1'] }, { fabricsRemoved: 2 }),
    });
    await store().saveNow();
  });

  // A file whose one damaged shape, 'bad', has the given fields, with a piece of it.
  const withBadShape = (fields) =>
    libraryFile([...goodShapes(), { id: 'bad', name: 'Bad', ...fields }], [colourFabric()], [fx.piece({ id: 'bad' }, { id: 'p1', fabricId: 'f1' })]);
  const badShape = () => {
    const shape = S().shapes.find((s) => s.id === 'bad');
    return { shapes: S().shapes.map((s) => s.id), points: shape ? shape.points : null, pieceShapes: S().pieces.map((p) => p.shapeId) };
  };

  storeTest('store: in format 3 a built-in shape builds its outline from its sizes, ignoring any stray stored points without counting a rebuild', async () => {
    await fresh();
    const hst = (points) => withBadShape({ type: 'hst', params: { size: 3 }, points });
    const noPoints = withBadShape({ type: 'hst', params: { size: 3 } });
    const files = {
      'an empty outline': hst([]),
      'two points': hst([[0, 0], [1, 1]]),
      'a number past the range': hst([[0, 0], [1, 'FAR'], [2, 2]]).replace('"FAR"', '1e999'),
      'no points': noPoints,
      'points null': hst(null),
      "points 'x'": hst('x'),
    };
    assert.equal(JSON.parse(files['a number past the range']).shapes[2].points[1][1], Infinity, 'the file really holds 1e999');
    const built = { message: 'opened', untouched: false, shapes: ['sq', 'hst', 'bad'], points: Q.geo.buildShape('hst', { size: 3 }),
      pieceShapes: ['bad'], repairs: NO_REPAIRS };
    assert.deepEqual(attemptsAt(files, withRepairs(badShape)), allAs(files, built));

    // A size that cannot be used is drawn at its default, as the shape dialog does.
    store().importProjectFile(withBadShape({ type: 'square', params: { size: 'big' } }));
    assert.deepEqual(badShape().points, Q.geo.buildShape('square', {}), 'the default size');
    await store().saveNow();
  });

  storeTest('record-checks & format 3: unknown types, counts > 100, or unknown choice angles refuse a Format 3 file as newer, while Q.recordChecks clamps and rebuilds raw shape records', async () => {
    await fresh();
    const newerMsg = 'This quilt was saved by a newer version of Quilt Designer: reload the page to get the newest version';
    const newerFiles = {
      'star count > 100': withBadShape({ type: 'star', params: { points: 1e6, outer: 3, inner: 1.3 } }),
      'polygon sides > 100': withBadShape({ type: 'polygon', params: { sides: 1e6, side: 2 } }),
      'angleDiamond 90°': withBadShape({ type: 'angleDiamond', params: { side: 2, angle: 90 } }),
      'unknown type blob': withBadShape({ type: 'blob', params: { size: 3 } }),
      'prototype type toString': withBadShape({ type: 'toString', params: {} }),
    };
    const refusedNewer = { message: newerMsg, untouched: true, repairs: NO_REPAIRS };
    assert.deepEqual(attemptsAt(newerFiles, withRepairs(() => ({}))), allAs(newerFiles, refusedNewer));

    // Direct Q.recordChecks.repairLibrary unit verification (used by record checks and offline upgrader)
    const rcCounts = { ...NO_REPAIRS };
    const rcLib = Q.recordChecks.repairLibrary([], [
      { id: 'st', name: 'Star', type: 'star', params: { points: 1e6, outer: 3, inner: 1.3 }, points: null },
      { id: 'ad', name: 'Diamond', type: 'angleDiamond', params: { side: 2, angle: 90 }, points: null },
    ], [], rcCounts);
    assert.equal(rcLib.shapes[0].points.length, 200);
    assert.equal(rcLib.shapes[0].params.points, 100);
    assert.deepEqual(rcLib.shapes[1].params, { side: 2, angle: 60 });
    assert.equal(rcCounts.shapesRebuilt, 2);
    await store().saveNow();
  });

  storeTest('store: a drawn shape with a garbled or missing outline, or a built-in shape with missing/unusable params, is removed and its pieces keep their shape id', async () => {
    await fresh();
    const files = {
      'a drawn shape of two points': withBadShape({ type: 'custom', params: null, points: [[0, 0], [1, 1]] }),
      'a drawn shape with no points': withBadShape({ type: 'custom', params: null }),
      'a built-in type with no sizes': withBadShape({ type: 'square' }),
      'a built-in type with sizes 3': withBadShape({ type: 'square', params: 3 }),
      'a built-in type whose sizes draw a point past the range': withBadShape({ type: 'polygon', params: { sides: 100, side: 1e308 } }),
    };
    const removed = { message: 'opened', untouched: false, shapes: ['sq', 'hst'], points: null, pieceShapes: ['bad'], repairs: repairs({ shapesRemoved: 1 }) };
    assert.deepEqual(attemptsAt(files, withRepairs(badShape)), allAs(files, removed));
    await store().saveNow();
  });

  const farRemoved = { message: 'opened', untouched: false, shapes: ['sq', 'hst'], points: null, pieceShapes: ['bad'], repairs: repairs({ shapesRemoved: 1 }) };

  storeTest('store: a drawn shape with a point past 100,000 inches is removed', async () => {
    await fresh();
    const files = { 'a point at 1e17': withBadShape({ type: 'custom', params: null, points: [[0, 0], [1e17, 0], [0, 1]] }) };
    assert.deepEqual(attemptsAt(files, withRepairs(badShape)), allAs(files, farRemoved));
    await store().saveNow();
  });

  storeTest('store: a built-in shape with no outline whose sizes draw a point past 100,000 inches is removed, not rebuilt', async () => {
    await fresh();
    const files = { 'a square of side 1e17': withBadShape({ type: 'square', params: { size: 1e17 } }) };
    assert.deepEqual(attemptsAt(files, withRepairs(badShape)), allAs(files, farRemoved));
    await store().saveNow();
  });

  storeTest('store: a drawn shape of 1,001 points is removed; one of 1,000 opens', async () => {
    await fresh();
    const files = { '1,001 points': withBadShape({ type: 'custom', params: null, points: zigzag(1001) }) };
    assert.deepEqual(attemptsAt(files, withRepairs(badShape)), allAs(files, farRemoved));
    store().importProjectFile(withBadShape({ type: 'custom', params: null, points: zigzag(1000) }));
    assert.deepEqual([badShape().points, store().lastRepairs()], [zigzag(1000), NO_REPAIRS]);
    await store().saveNow();
  });

  storeTest('store: explicit yardage opens like the default without changing unknown purchase units', async () => {
    await fresh();
    const print = printFabric(), future = { ...colourFabric(), boughtAs: 'bolt' };
    const yard = { ...print, boughtAs: 'yard' };
    store().importProjectFile(libraryFile(goodShapes(), [yard, future]));
    assert.deepEqual(S().fabrics, [print, future]);
    const fabrics = S().fabrics;
    store().updateFabric(print.id, { boughtAs: 'yard' });
    assert.equal(S().fabrics, fabrics, 'an equivalent purchase unit keeps the same library');
    assert.equal(store().canUndo(), false);
    await store().saveNow();
    await putFabricRecord(yard);
    await store().load();
    assert.deepEqual(JSON.parse(store().exportProjectFile()).fabrics, [print, future]);
    assert.deepEqual(store().lastRepairs(), NO_REPAIRS);
  });

  const repairedPrint = {
    id: 'f2', name: 'Print', kind: 'color', color: '#bdbdbd', boughtAs: 'fatQuarter', directional: true,
  };
  storeTest('store: a truncated raster is unavailable without rewriting the library or changing its purchasing settings', async () => {
    await fresh();
    const print = printFabric({ dataUrl: 'data:image/png;base64,iVBORw0KGgo=', boughtAs: 'fatQuarter', directional: true });
    store().importProjectFile(libraryFile(goodShapes(), [print, printFabric({ id: 'valid' })]));
    await store().saveNow();
    const { transactions } = await writesDuring(() => store().load());
    assert.deepEqual(transactions, []);
    assert.deepEqual(store().lastRepairs(), NO_REPAIRS);
    assert.equal(store().fabricAsset(store().fabricById('f2')), null);
    assert.ok(await store().fabricAsset(store().fabricById('valid')).ready);
    await store().retryPicture('f2');
    assert.ok(store().pictureUnavailable('f2'));
    const unavailable = store().fabricById('f2');
    assert.deepEqual(unavailable, print);
    assert.equal(store().canUndo(), false);
    store().updateFabric('f2', { dataUrl: PNG });
    const replacement = store().fabricById('f2');
    assert.deepEqual(unavailable, print, 'the previous photo and its settings survive replacement');
    assert.ok(await store().fabricAsset(replacement).ready);
    store().undo();
    assert.equal(store().fabricById('f2'), unavailable);
    store().redo();
    assert.equal(store().fabricById('f2'), replacement);
    await store().saveNow();
    await store().load();
    assert.deepEqual(store().lastRepairs(), NO_REPAIRS);
    assert.deepEqual(store().fabricById('f2'), { ...print, dataUrl: PNG });
    assert.ok(!store().pictureUnavailable('f2'));
  });

  storeTest('store: a blocked photo survives unrelated repairs and fabric edits, then recovers by retry or reload', async () => {
    await fresh();
    const print = printFabric({ boughtAs: 'charm', directional: true });
    store().importProjectFile(libraryFile(goodShapes(), [print]));
    await store().saveNow();
    const { project } = await stored();
    await putRecord({ ...project, shapes: [...project.shapes, project.shapes[0]] });
    const proto = HTMLImageElement.prototype, decode = proto.decode;
    const renamed = { ...print, name: 'Renamed' };
    try {
      proto.decode = async () => { throw new DOMException('Denied', 'EncodingError'); };
      const { written } = await writesDuring(() => store().load());
      assert.deepEqual(store().lastRepairs(), repairs({ shapesRemoved: 1 }));
      assert.deepEqual(written.fabrics, [print]);
      assert.ok(store().pictureUnavailable(print.id));
      store().updateFabric(print.id, { name: renamed.name });
      assert.ok(store().pictureUnavailable(print.id));
      assert.deepEqual(JSON.parse(store().exportProjectFile()).fabrics, [renamed]);
      await store().saveNow();
      assert.deepEqual((await stored()).fabrics, [renamed]);
      await store().load();
      assert.equal(store().fabricAsset(store().fabricById(print.id)), null);
    } finally {
      proto.decode = decode;
    }
    const { transactions } = await writesDuring(() => store().retryPicture(print.id));
    assert.deepEqual(transactions, []);
    assert.equal(store().canUndo(), false);
    assert.ok(await store().fabricAsset(store().fabricById(print.id)).ready);
    await store().load();
    assert.deepEqual(store().fabricById(print.id), renamed);
    assert.ok(await store().fabricAsset(store().fabricById(print.id)).ready);
  });

  storeTest('store: an image fabric without structurally valid raster data, or a fabric of no known kind, opens as a grey solid', async () => {
    await fresh();
    const withFabric = (fabric) =>
      libraryFile(goodShapes(), [colourFabric(), printFabric(), fabric], [fx.piece(sq(), { id: 'p1', fabricId: 'f3' })]);
    const noPicture = printFabric({ id: 'f3', name: 'Gone' });
    delete noPicture.dataUrl;
    const files = {
      'an image with no dataUrl': withFabric(noPicture),
      'dataUrl 7': withFabric(printFabric({ id: 'f3', name: 'Gone', dataUrl: 7 })),
      "dataUrl 'x'": withFabric(printFabric({ id: 'f3', name: 'Gone', dataUrl: 'x' })),
      'svg dataUrl': withFabric(printFabric({ id: 'f3', name: 'Gone', dataUrl: 'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9ImFsZXJ0KDEpIi8+' })),
      'html dataUrl': withFabric(printFabric({ id: 'f3', name: 'Gone', dataUrl: 'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==' })),
      'js dataUrl': withFabric(printFabric({ id: 'f3', name: 'Gone', dataUrl: 'data:application/javascript;base64,YWxlcnQoMSk=' })),
      'non-base64 png': withFabric(printFabric({ id: 'f3', name: 'Gone', dataUrl: 'data:image/png,AAAA' })),
      'empty data:,': withFabric(printFabric({ id: 'f3', name: 'Gone', dataUrl: 'data:,', imgW: 1600, imgH: 0 })),
      'imgW -1': withFabric(printFabric({ id: 'f3', name: 'Gone', imgW: -1 })),
      'imgH -1': withFabric(printFabric({ id: 'f3', name: 'Gone', imgH: -1 })),
      "imgW '5'": withFabric(printFabric({ id: 'f3', name: 'Gone', imgW: '5' })),
      'kind plaid': withFabric({ ...colourFabric(), id: 'f3', name: 'Gone', kind: 'plaid' }),
      'no kind': withFabric({ id: 'f3', name: 'Gone', color: '#123456' }),
    };
    const look = () => ({ fabrics: S().fabrics.map((f) => (f.id === 'f3' ? f : f.id)), pieceFabrics: S().pieces.map((p) => p.fabricId) });
    const grey = { message: 'opened', untouched: false, fabrics: ['f1', 'f2', { id: 'f3', name: 'Gone', kind: 'color', color: '#bdbdbd' }],
      pieceFabrics: ['f3'], repairs: repairs({ picturesLost: 1 }) };
    assert.deepEqual(attemptsAt(files, withRepairs(look)), allAs(files, grey));
    assert.equal(store().fabricAsset(store().fabricById('f3')), null, 'downgraded fabric mints no blob asset');
    await store().saveNow();
  });

  storeTest('store: raster image dataUrls open cleanly and uppercase headers normalize to lowercase', async () => {
    await fresh();
    const b64 = PNG.slice(PNG.indexOf(',') + 1);
    const fabrics = [
      printFabric({ id: 'p1', name: 'PNG', dataUrl: `data:image/png;base64,${b64}` }),
      printFabric({ id: 'p2', name: 'JPEG', dataUrl: `data:image/jpeg;base64,${b64}` }),
      printFabric({ id: 'p3', name: 'WEBP', dataUrl: `data:image/webp;base64,${b64}` }),
      printFabric({ id: 'p4', name: 'GIF', dataUrl: `data:image/gif;base64,${b64}` }),
      printFabric({ id: 'p5', name: 'UPPER', dataUrl: `DATA:IMAGE/PNG;BASE64,${b64}` }),
    ];
    store().importProjectFile(libraryFile(goodShapes(), fabrics));
    assert.deepEqual(store().lastRepairs(), NO_REPAIRS);
    for (const f of fabrics) {
      const opened = store().fabricById(f.id);
      assert.equal(opened.kind, 'image', f.name);
      assert.ok(store().fabricAsset(opened).url.startsWith('blob:'), f.name);
    }
    assert.equal(store().fabricById('p5').dataUrl, `data:image/png;base64,${b64}`, 'header normalized to lowercase');
    await store().saveNow();
  });

  storeTest.each('opening a print fabric normalizes its width without a repair notice', [
    ...['wide', 0, -3, null, ''].map((widthIn) => ({ label: JSON.stringify(widthIn), widthIn, expected: 6 })),
    { label: 'missing', widthIn: undefined, expected: 6 },
    { label: 'overflow', widthIn: 'FAR', expected: 6 },
    { label: 'quoted number', widthIn: '12.5', expected: 12.5 },
    ...[0.25, 8, 12.5].map((widthIn) => ({ label: String(widthIn), widthIn, expected: widthIn })),
  ], async ({ widthIn, expected }) => {
    await fresh();
    const file = libraryFile(goodShapes(), [printFabric({ widthIn })]).replace('"FAR"', '1e999');
    const look = withRepairs(() => ({ widthIn: store().fabricById('f2').widthIn }));
    assert.deepEqual(attemptsAt({ file }, look).file, { message: 'opened', untouched: false, widthIn: expected, repairs: NO_REPAIRS });
    await store().saveNow();
  });

  storeTest('store: an unreadable id is still refused, and changes nothing, when the rest of the file would be repaired', async () => {
    await fresh();
    const files = {
      'a bad piece id beside a garbled outline': libraryFile([sq(), { ...sq(), id: 'bad', points: null }], [colourFabric()], [fx.piece(sq(), { id: 'p"><x' })]),
      'a bad shape id beside a null fabric': libraryFile([{ ...sq(), id: 'a b' }], [null, colourFabric()]),
      'a bad fabric id beside an empty list': libraryFile([], [{ ...printFabric(), id: '<f2>', dataUrl: 7 }]),
    };
    const refused = { message: UNREADABLE, untouched: true, repairs: NO_REPAIRS };
    assert.deepEqual(attemptsAt(files, withRepairs(() => ({}))), allAs(files, refused));
    await store().saveNow();
  });

  // ---------------------------------------------------------------- a piece entry that is not a piece, and ids used twice

  const withPieces = (pieces) => libraryFile(goodShapes(), [colourFabric()], pieces);
  const piece1 = (overrides = {}) => fx.piece(sq(), { id: 'p1', fabricId: 'f1', ...overrides });
  const refusedAs = (files) => allAs(files, { message: UNREADABLE, untouched: true, repairs: NO_REPAIRS });

  storeTest('store: a null among the pieces refuses the open with the plain message, and changes nothing', async () => {
    await fresh();
    const files = { 'only a null': withPieces([null]), 'a null after a piece': withPieces([piece1(), null]) };
    assert.deepEqual(attemptsAt(files, withRepairs(() => ({}))), refusedAs(files));
    await store().saveNow();
  });

  // guard: an entry of another type has no readable id, so it was refused with this message already.
  storeTest('store: a number, text, true or a list among the pieces is refused with the plain message too', async () => {
    await fresh();
    const files = { 'a number': withPieces([5]), 'text': withPieces(['p1']), 'true': withPieces([true]), 'a list': withPieces([['p1']]) };
    assert.deepEqual(attemptsAt(files, withRepairs(() => ({}))), refusedAs(files));
    await store().saveNow();
  });

  const shapesOpened = () => ({ shapes: S().shapes.map((s) => [s.id, s.points]) });
  const openedShapes = (shapes, counts) => ({ message: 'opened', untouched: false, shapes, repairs: repairs(counts) });
  const fabricsOpened = () => ({ fabrics: S().fabrics });
  const openedFabrics = (fabrics, counts) => ({ message: 'opened', untouched: false, fabrics, repairs: repairs(counts) });

  storeTest('store: a second shape with an id already seen is dropped and counted, so the first is the one drawn', async () => {
    await fresh();
    const first = fx.shape('square', { size: 3 }, 's1'), second = fx.shape('hst', { size: 3 }, 's1');
    const other = fx.shape('square', { size: 5 }, 's2');
    const files = {
      'two shapes with one id': libraryFile([first, second], [colourFabric()], [fx.piece(first, { id: 'p1', fabricId: 'f1' })]),
      'a third, with another shape between': libraryFile([first, other, second, { ...second, name: 'Again' }], [colourFabric()]),
    };
    assert.ok(JSON.stringify(first.points) !== JSON.stringify(second.points), 'the two outlines differ');
    assert.deepEqual(attemptsAt(files, withRepairs(shapesOpened)), {
      'two shapes with one id': openedShapes([['s1', first.points]], { shapesRemoved: 1 }),
      'a third, with another shape between': openedShapes([['s1', first.points], ['s2', other.points]], { shapesRemoved: 2 }),
    });
    await store().saveNow();
  });

  storeTest('store: of shapes with one id, the first that survives its repair is kept and later duplicates are removed', async () => {
    await fresh();
    const good = fx.shape('square', { size: 3 }, 's1');
    const brokenDrawn = { id: 's1', name: 'Broken', type: 'custom', params: null, points: [[0, 0], [1, 1]] };
    const otherTyped = { id: 's1', name: 'Other', type: 'hst', params: { size: 3 } };
    const files = {
      'a good shape, then a duplicate': libraryFile([good, otherTyped], [colourFabric()]),
      'one that cannot be drawn, then a good one': libraryFile([brokenDrawn, good], [colourFabric()]),
      'another valid typed shape, then a good one': libraryFile([otherTyped, good], [colourFabric()]),
    };
    assert.deepEqual(attemptsAt(files, withRepairs(shapesOpened)), {
      'a good shape, then a duplicate': openedShapes([['s1', good.points]], { shapesRemoved: 1 }),
      'one that cannot be drawn, then a good one': openedShapes([['s1', good.points]], { shapesRemoved: 1 }),
      'another valid typed shape, then a good one': openedShapes([['s1', Q.geo.buildShape('hst', { size: 3 })]], { shapesRemoved: 1 }),
    });
    await store().saveNow();
  });

  storeTest('store: a second fabric with an id already seen is dropped and counted, so the first is the one drawn', async () => {
    await fresh();
    const colour = colourFabric(), otherColour = { ...colourFabric(), name: 'Other', color: '#abcdef' }, print = printFabric({ id: 'f1' });
    const files = {
      'two colours': libraryFile(goodShapes(), [colour, otherColour]),
      'a colour, then a picture': libraryFile(goodShapes(), [colour, print]),
      'a picture, then a colour': libraryFile(goodShapes(), [print, colour]),
      'three, with another fabric between': libraryFile(goodShapes(), [colour, printFabric(), otherColour, print]),
    };
    assert.deepEqual(attemptsAt(files, withRepairs(fabricsOpened)), {
      'two colours': openedFabrics([colour], { fabricsRemoved: 1 }),
      'a colour, then a picture': openedFabrics([colour], { fabricsRemoved: 1 }),
      'a picture, then a colour': openedFabrics([print], { fabricsRemoved: 1 }),
      'three, with another fabric between': openedFabrics([colour, printFabric()], { fabricsRemoved: 2 }),
    });
    await store().saveNow();
  });

  // A repeat is counted once, as removed, and nothing else: the opened quilt holds no grey fabric.
  storeTest('store: a repeated fabric whose picture cannot be shown is counted as removed only', async () => {
    await fresh();
    const colour = colourFabric(), noPicture = printFabric({ id: 'f1', dataUrl: 7 });
    const files = { 'a colour, then a picture that cannot be shown': libraryFile(goodShapes(), [colour, noPicture]) };
    assert.deepEqual(attemptsAt(files, withRepairs(fabricsOpened)), {
      'a colour, then a picture that cannot be shown': openedFabrics([colour], { fabricsRemoved: 1 }),
    });
    await store().saveNow();
  });

  // guard: the first fabric of an id is the one kept, grey when its picture cannot be shown.
  storeTest('store: of fabrics with one id, the first is kept, grey when its picture cannot be shown', async () => {
    await fresh();
    const noPicture = printFabric({ id: 'f1', dataUrl: 7 });
    const files = { 'a picture that cannot be shown, then a colour': libraryFile(goodShapes(), [noPicture, colourFabric()]) };
    const grey = { id: 'f1', name: 'Print', kind: 'color', color: '#bdbdbd' };
    assert.deepEqual(attemptsAt(files, withRepairs(fabricsOpened)), {
      'a picture that cannot be shown, then a colour': openedFabrics([grey], { picturesLost: 1, fabricsRemoved: 1 }),
    });
    await store().saveNow();
  });

  // guard: a shape, a fabric and a piece are looked up in their own lists, so one id may be in each.
  storeTest('store: a shape, a fabric and a piece with the same id all stay', async () => {
    await fresh();
    const shape = fx.shape('square', { size: 3 }, 'x');
    store().importProjectFile(libraryFile([shape], [{ ...colourFabric(), id: 'x' }], [fx.piece(shape, { id: 'x', fabricId: 'x' })]));
    assert.deepEqual([S().shapes.map((s) => s.id), S().fabrics.map((f) => f.id), S().pieces.map((p) => p.id), store().lastRepairs()],
      [['x'], ['x'], ['x'], NO_REPAIRS]);
    await store().saveNow();
  });

  const invalidOrder = 'The drawing order must identify each patch exactly once.';
  storeTest('store: ambiguous physical patch IDs leave the current quilt unchanged', async () => {
    await fresh();
    const files = {
      'one id three times': withPieces([piece1({ x: 1 }), piece1({ x: 2 }), piece1({ x: 3 })]),
      'two ids, the first again': withPieces([piece1({ x: 1 }), piece1({ id: 'p2', x: 2 }), piece1({ x: 3 })]),
    };
    assert.deepEqual(attemptsAt(files), allAs(files, { message: invalidOrder, untouched: true }));
    await store().saveNow();
  });

  storeTest('store: do not overwrite a stored quilt with ambiguous patch IDs on load', async () => {
    const { project } = await saveQuilt();
    const [first] = project.layout.centre.pieces;
    await putRecord({ ...withCentrePieces(project, [first, { ...first, x: 7 }]), order: [first.id, first.id] });
    const before = await stored();
    try {
      await store().load();
      assert.deepEqual(store().saveStatus(), { ok: false, reason: 'unread', hold: 'replace', message: invalidOrder });
      await store().saveNow();
      assert.deepEqual(await stored(), before);
    } finally {
      await fresh();
    }
  });

  storeTest('store: a stored quilt with a shape id used twice opens with the first, is written back, and opens clean next time', async () => {
    const { project } = await saveQuilt();
    const [first, second] = [project.shapes.find((s) => s.type === 'square'), project.shapes.find((s) => s.type === 'hst')];
    await putRecord({ ...project, shapes: [...project.shapes, { ...second, id: first.id }] });
    try {
      await store().load();
      const opened = { shapes: S().shapes.map((s) => s.id), points: S().shapes.find((s) => s.id === first.id).points, repairs: store().lastRepairs() };
      await store().saveNow();
      const written = (await stored()).project.shapes.map((s) => s.id);
      await store().load();
      assert.deepEqual(opened, { shapes: project.shapes.map((s) => s.id), points: Q.geo.buildShape('square', first.params), repairs: repairs({ shapesRemoved: 1 }) });
      assert.deepEqual(written, project.shapes.map((s) => s.id), 'the repeated shape is gone from storage');
      assert.deepEqual(store().lastRepairs(), NO_REPAIRS, 'the next load repairs nothing');
    } finally {
      await fresh();
    }
  });

  storeTest('store: a stored quilt with a broken drawn shape or missing image fabric opens repaired, is written back, and opens clean next time', async () => {
    const { project } = await saveQuilt();
    await putRecord({
      ...project,
      shapes: [...project.shapes, { id: 'drawn', name: 'Drawn', type: 'custom', params: null, points: [[0, 0], [1, 1]] }],
      fabricOrder: [...(project.fabricOrder || []), 'f2'],
    });
    const { dataUrl, ...missingPicture } = printFabric({ boughtAs: 'fatQuarter', directional: true });
    await putFabricRecord(missingPicture);
    try {
      const { written, transactions } = await writesDuring(() => store().load());
      const opened = { name: S().name, status: store().saveStatus(), repairs: store().lastRepairs() };
      await store().load();
      assert.deepEqual(opened, { name: 'Saved quilt', status: { ok: true }, repairs: repairs({ shapesRemoved: 1, picturesLost: 1 }) });
      assert.ok(!written.project.shapes.some((s) => s.id === 'drawn'), 'the removed shape is gone from storage');
      assert.deepEqual(written.fabrics.find((f) => f.id === 'f2'), repairedPrint, 'the fabric record is stored solid');
      assert.deepEqual(store().fabricById('f2'), repairedPrint);
      assert.deepEqual(transactions, [['kv', 'fabrics']], 'one transaction writes the record and the library back');
      assert.deepEqual([store().lastRepairs(), store().saveStatus()], [NO_REPAIRS, { ok: true }], 'the next load repairs nothing');
    } finally {
      await fresh();
    }
  });

  storeTest('store: files the app writes still open, and report no repairs', async () => {
    await fresh();
    Q.quiltEdits.applyChange(Q.quiltEdits.addShape(S(), fx.custom([[0, 0], [4, 0], [2, 3]], 'Drawn', 'drawn'), store().uid));
    store().addFabric({ name: 'Plain', kind: 'color', color: '#123456' });
    store().addFabric({ name: 'Print', kind: 'image', widthIn: 8, dataUrl: PNG, imgW: 1, imgH: 1 });
    // A picture 4000 px wide and 1 px high, as loadImageFile stores it (clamped to at least 1 px high).
    store().addFabric({ name: 'Thin print', kind: 'image', widthIn: 8, dataUrl: PNG, imgW: 1600, imgH: 1 });
    const written = store().exportProjectFile();
    const library = JSON.stringify([S().shapes, S().fabrics]);
    await fresh();
    store().importProjectFile(written);
    assert.equal(JSON.stringify([S().shapes, S().fabrics]), library, 'every default shape, the drawn one and every kind of fabric');
    assert.deepEqual(store().lastRepairs(), NO_REPAIRS, 'the file opened with no repairs');
    await store().saveNow();
    await store().load();
    assert.equal(JSON.stringify([S().shapes, S().fabrics]), library, 'the same library, read back from storage');
    assert.equal(store().saveStatus().ok, true, 'the stored quilt opened');
    assert.deepEqual(store().lastRepairs(), NO_REPAIRS, 'the stored quilt opened with no repairs');

    const bare = (extra) => JSON.stringify({ app: 'quilt-designer', version: 3, name: 'Bare', quilt: {}, blocks: [], layout: { centre: { width: 36, height: 36, pieces: [], grids: [] }, borders: [] }, order: [], ...extra });
    for (const [what, text] of [['no shapes or fabrics key', bare({})], ['both null', bare({ shapes: null, fabrics: null })]]) {
      let message;
      try { store().importProjectFile(text); } catch (error) { message = error.message; }
      assert.ok(message?.includes('missing'), what);
      assert.equal(JSON.stringify([S().shapes, S().fabrics]), library);
    }
    await store().saveNow();
  });

  // ---------------------------------------------------------------- a quilt's name that is not text
  const NOT_NAMES = [5, 0, true, {}, ['Star'], null, '', '   '];
  const namedFile = (fields) => JSON.stringify({ app: 'quilt-designer', version: 3, quilt: {}, shapes: [], fabrics: [], blocks: [], layout: { centre: { width: 40, height: 40, pieces: [], grids: [] }, borders: [] }, order: [], ...fields });

  storeTest('store: a quilt file whose name is not text, or is blank, opens as Untitled quilt', async () => {
    await fresh();
    for (const name of NOT_NAMES) {
      store().importProjectFile(namedFile({ name }));
      assert.equal(S().name, 'Untitled quilt', `name ${JSON.stringify(name)}`);
      assert.deepEqual(store().lastRepairs(), NO_REPAIRS, `name ${JSON.stringify(name)}: no repair counted`);
    }
    store().importProjectFile(namedFile({}));
    assert.equal(S().name, 'Untitled quilt', 'no name');
    await store().saveNow();
  });

  storeTest('store: a quilt file keeps a name that is text as the file has it', async () => { // guard
    await fresh();
    for (const name of ['Star quilt', ' Star ', '5']) {
      store().importProjectFile(namedFile({ name }));
      assert.equal(S().name, name);
    }
    await store().saveNow();
  });

  storeTest('store: a saved quilt whose name is not text, or is blank, opens as Untitled quilt and saves under it', async () => {
    const { project } = await saveQuilt();
    try {
      for (const name of NOT_NAMES) {
        await putRecord({ ...project, name });
        await store().load();
        assert.equal(S().name, 'Untitled quilt', `name ${JSON.stringify(name)}`);
        assert.equal(JSON.parse(store().exportProjectFile()).name, 'Untitled quilt', `name ${JSON.stringify(name)}: the file written`);
      }
      await putRecord({ ...project, name: 'Star quilt' });
      await store().load();
      assert.equal(S().name, 'Star quilt');
    } finally {
      await fresh();
    }
  });

})();
