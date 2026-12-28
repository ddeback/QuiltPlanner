/* Project file round trips, linked definitions and repair of damaged records. */
(function () {
  'use strict';

  const {
    store, S, storeTest, fresh, projectFile, addPiece, pieceById, storedTree, stored, saveCentre,
    PNG, UNREADABLE, NO_REPAIRS, repairs, sq, colourFabric, V042_QUILT, V050_QUILT, throwsTypeError,
  } = window.QTestStore;

  // ---------------------------------------------------------------- linked blocks in Format 3
  const linkedPieces = (pieces) => pieces.filter((p) => Object.prototype.hasOwnProperty.call(p, 'block'));
  const linkedFileGrid = () => ({ across: 3, down: 4, block: 'blk_9p', arrangement: 'straight',
    ids: fx.many(12, (k) => Object.fromEntries(fx.many(9, (i) => ['p' + (i + 1), `pc_${k + 1}_p${i + 1}`]))) });
  const gridOfFile = ({ across, down, block, arrangement, cells }) => ({ across, down, block, arrangement, ids: cells.map((cell) => cell.ids) });
  const linkedFileDefinition = () => ({
    ...JSON.parse(fx.linkedFile()).blocks[0],
    construction: { across: 3, units: fx.many(9, (i) => ({ type: 'square', partIds: ['p' + (i + 1)] })) },
  });

  storeTest('blocks file: opens a format 3 linked grid, counts no repair, and saves it back', async () => {
    await fresh();
    store().importProjectFile(fx.linkedFile());
    assert.deepEqual([linkedPieces(S().pieces).length, store().lastRepairs()], [108, NO_REPAIRS], 'opened cleanly');
    const written = JSON.parse(store().exportProjectFile());
    assert.deepEqual([written.blocks.length, written.blocks[0].parts.length, written.layout.centre.grids.length, written.layout.centre.pieces.length],
      [1, 9, 1, 0], 'the file written');
    assert.deepEqual(written.blocks, [linkedFileDefinition()]);
    assert.deepEqual(gridOfFile(written.layout.centre.grids[0]), linkedFileGrid());
    await store().saveNow();
  });

  storeTest('blocks file: a saved quilt with blocks reloads with them', async () => {
    await fresh();
    store().importProjectFile(fx.linkedFile());
    await store().saveNow();
    await store().load();
    assert.deepEqual([S().blocks, gridOfFile(S().layout.centre.grids[0]), linkedPieces(S().pieces).length, store().lastRepairs()],
      [[linkedFileDefinition()], linkedFileGrid(), 108, NO_REPAIRS]);
  });

  storeTest('blocks file: a quilt with no blocks gains no blocks key and no piece gains a block, file or saved', async () => {
    const FILES = {
      'v0.4.2 settings': projectFile(V042_QUILT),
      'v0.5.0 settings': projectFile(V050_QUILT),
      'plain nine-patch': fx.plainFile(),
    };
    const blockFieldsOf = (quilt, tree, pieces) =>
      [Object.prototype.hasOwnProperty.call(quilt, 'blocks') || tree.blocks.length > 0 || tree.layout.centre.grids.length > 0, linkedPieces(pieces).length];
    for (const [what, text] of Object.entries(FILES)) {
      await fresh();
      store().importProjectFile(text);
      assert.ok(S().pieces.length || what !== 'plain nine-patch', 'the plain file has pieces');
      assert.deepEqual([...blockFieldsOf(S().quilt, S(), S().pieces), store().lastRepairs()], [false, 0, NO_REPAIRS], what + ': file');
      const written = JSON.parse(store().exportProjectFile());
      assert.deepEqual(blockFieldsOf(written.quilt, written, written.layout.centre.pieces), [false, 0], what + ': the file written');
      await store().saveNow();
      await store().load();
      assert.deepEqual([...blockFieldsOf(S().quilt, S(), S().pieces), store().lastRepairs()], [false, 0, NO_REPAIRS], what + ': saved');
    }
    await fresh();
  });

  storeTest('blocks file: refusing a missing outline keeps the active project intact', async () => {
    await fresh();
    store().importProjectFile(fx.linkedFile());
    const before = store().exportProjectFile();
    const noOutline = data => { data.shapes[0] = { id: 'shp_sq3', name: 'Square 3', type: 'custom', params: null }; };
    let message;
    try { store().importProjectFile(fx.linkedFile(noOutline)); } catch (error) { message = error.message; }
    assert.ok(message?.includes('remove a block'));
    assert.equal(store().exportProjectFile(), before);
    await store().saveNow();
  });

  // Guard: the count of pieces unlinked stays at 0 for a quilt with no blocks.
  storeTest('blocks file: a v0.4.2 file counts no repair', async () => {
    await fresh();
    store().importProjectFile(projectFile(V042_QUILT));
    assert.deepEqual(store().lastRepairs(), NO_REPAIRS);
    await store().saveNow();
  });

  storeTest('format 3: a file round-trips its tree, and holds no pieces and no quilt size', async () => {
    await fresh();
    Q.quiltEdits.applyChange(Q.quiltEdits.addShape(S(), fx.custom([[0, 0], [4, 0], [2, 3]], 'Drawn', 'drawn'), store().uid));
    const piece = addPiece(S().fabrics[0].id);
    Q.quiltEdits.applyChange(Q.quiltEdits.canvasSize(S(), { width: 40, height: 50 }));
    const tree = JSON.parse(JSON.stringify(storedTree()));
    const text = store().exportProjectFile(), file = JSON.parse(text);
    assert.deepEqual(Object.keys(file), ['app', 'version', 'name', 'quilt', 'locked', 'shapes', 'fabrics', 'blocks', 'layout', 'order'], 'the keys, in order');
    assert.deepEqual([file.version, 'width' in file.quilt, 'height' in file.quilt], [3, false, false]);
    assert.ok(file.shapes.every((shape) => (shape.type === 'custom') === ('points' in shape)), 'a typed shape is saved by its sizes, a custom one by its points');
    await fresh();
    store().importProjectFile(text);
    assert.deepEqual(storedTree(), tree, 'the same tree');
    assert.deepEqual([S().quilt.width, S().quilt.height, pieceById(piece.id).fabricId, store().lastRepairs()], [40, 50, piece.fabricId, NO_REPAIRS]);
    await store().saveNow();
  });

  // The milestone 3 review, M7: a quilt with borders saved and opened again is the same quilt, with nothing repaired. Its
  // outer border is 2⅓″ wide as a file may hold it, past the 0.0001″ the app stores, and one of its strips is on Choose
  // later, a slot's own null.
  storeTest('format 3: a quilt with borders saves and opens again as it was, its widths and a strip on Choose later kept', async () => {
    await fresh();
    const nine = fx.nine();
    store().importProjectFile(JSON.stringify(fx.projectFile({ ...nine, quilt: { ...nine.quilt, snapStep: 1 } })));
    Q.quiltEdits.applyChange(Q.borders.addBorder(S(), { width: 2, fabricId: 'cream' }, store().uid));
    Q.quiltEdits.applyChange(Q.borders.addBorder(S(), { width: 3, fabricId: 'navy' }, store().uid));
    const strip = S().pieces.find((p) => p.origin.node === 'border:1');
    Q.quiltEdits.applyChange(Q.quiltEdits.assignFabric(S(), [strip.id], null));
    const file = JSON.parse(store().exportProjectFile());
    file.layout.borders[1].width = 7 / 3;
    store().importProjectFile(JSON.stringify(file));
    const quiltNow = () => ({ tree: JSON.parse(JSON.stringify(storedTree())), size: [S().quilt.width, S().quilt.height],
      pieces: S().pieces.map((p) => [p.id, p.x, p.y, p.fabricId]) });
    const before = quiltNow(), text = store().exportProjectFile();
    assert.deepEqual([before.tree.layout.borders.map((border) => border.width), before.size], [[2, 7 / 3], [44.6667, 44.6667]]);
    assert.deepEqual(Object.values(before.tree.layout.borders[1].own).filter((entry) => 'fabricId' in entry), [{ id: strip.id, fabricId: null }]);
    await fresh();
    store().importProjectFile(text);
    assert.deepEqual(quiltNow(), before);
    assert.deepEqual(store().lastRepairs(), NO_REPAIRS);
    await store().saveNow();
  });

  // Task 4.5, A7: a shape whose type is not text but whose points the drawing can use opens as a drawn shape with those
  // points, uncounted, as v1's upgrade reads a shape of no type it knows. Saved, it keeps them, so it opens again the same.
  storeTest('format 3: a shape whose type is not text opens as a drawn shape, and saves and opens again as it was', async () => {
    await fresh();
    const points = [[0, 0], [2, 0], [2, 2], [0, 2]];
    const piece = { id: 'p1', shapeId: 'odd', x: 1, y: 1, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: null };
    const file = { app: 'quilt-designer', version: 3, name: 'Odd shape', quilt: {}, locked: false, shapes: [{ id: 'odd', name: 'Odd', type: 5, points }],
      fabrics: [], blocks: [], layout: { centre: { width: 10, height: 10, pieces: [piece], grids: [] }, borders: [] }, order: ['p1'] };
    const quiltNow = () => ({ shapes: JSON.parse(JSON.stringify(Q.layout.libraryOf(S().shapes))), pieces: S().pieces.map((p) => [p.id, p.shapeId, p.x, p.y]) });
    store().importProjectFile(JSON.stringify(file));
    const first = quiltNow();
    assert.deepEqual([first.shapes, store().lastRepairs()], [[{ id: 'odd', name: 'Odd', type: 'custom', params: null, points }], NO_REPAIRS], 'a drawn shape, uncounted');
    store().importProjectFile(store().exportProjectFile());
    assert.deepEqual(quiltNow(), first, 'the same shapes and pieces');
    assert.deepEqual(store().lastRepairs(), NO_REPAIRS, 'nothing repaired on the second open');
    await store().saveNow();
  });

  storeTest('format 3: sashed.quilt gate fixture opens with its sashing grid intact and 0 repairs', async () => {
    await fresh();
    assert.ok(window.GATE_FIXTURES, 'fixtures not given: run tests/run.sh');
    store().importProjectFile(JSON.stringify(window.GATE_FIXTURES.sashed.saved));
    const centre = storedTree().layout.centre;
    assert.deepEqual([centre.grids.map((grid) => Boolean(grid.sashing)), centre.pieces, store().lastRepairs()], [[true], [], NO_REPAIRS]);
    await store().saveNow();
  });

  // v0.7.x refuses a file whose pieces are not a list (its importProjectFile tests !Array.isArray(data.pieces)), so it
  // says the file is not one of its own instead of opening a Format 3 file as an empty quilt.
  storeTest('format 3: an old version refuses the file, which holds no list of pieces', async () => {
    await fresh();
    addPiece(null);
    const file = JSON.parse(store().exportProjectFile());
    const refusedByV07 = (data) => !data || data.app !== 'quilt-designer' || !Array.isArray(data.pieces);
    assert.deepEqual([refusedByV07(file), refusedByV07({ app: 'quilt-designer', version: 3 })], [true, true]);
    await store().saveNow();
  });

  // ---------------------------------------------------------------- damaged pieces

  // A hand-edited or damaged project: each value goes through Number(), then a scale must be above 0
  // and finite (else 1), and a flip is -1 when below 0 (else 1). Other fields are kept.
  const damagedPieces = () => [
    { id: 'a', x: 5, scale: '2', flipX: '-1' }, { id: 'b', x: 5, scale: -2, flipX: 'x' }, { id: 'c', x: 5, scale: 0, flipY: -0.5 },
    { id: 'd', x: 5, scale: null }, { id: 'e', x: 5, scale: 1.5, flipX: -1, flipY: 1 },
  ];
  const REPAIRED = [['a', 5, 2, -1, 1], ['b', 5, 1, 1, 1], ['c', 5, 1, 1, -1], ['d', 5, 1, 1, 1], ['e', 5, 1.5, -1, 1]];
  const sizesAndHands = () => S().pieces.map((p) => [p.id, p.x, p.scale, p.flipX, p.flipY]);

  storeTest('pieces: a project file with damaged scales and flips is repaired on import', async () => {
    await fresh();
    store().importProjectFile(projectFile({}, damagedPieces()));
    assert.deepEqual(sizesAndHands(), REPAIRED);
    await store().saveNow();
  });

  storeTest('pieces: damaged scales and flips saved in the browser are repaired on load', async () => {
    await fresh();
    await saveCentre({ pieces: damagedPieces() });
    await store().load();
    assert.deepEqual(sizesAndHands(), REPAIRED);
  });

  const farPieces = () => [
    { id: 'a', x: 1e17, y: 3, scale: 2 }, { id: 'b', x: 4, y: -100000.5, scale: 1e9 },
    { id: 'c', x: 100000, y: -100000, scale: 1000 }, { id: 'd', x: 5, y: 5, scale: 2 },
  ];
  const PUT_BACK = [['a', 0, 3, 2], ['b', 4, 0, 1], ['c', 100000, -100000, 1000], ['d', 5, 5, 2]];
  const placesAndSizes = () => S().pieces.map((p) => [p.id, p.x, p.y, p.scale]);

  storeTest('pieces: far positions and huge scales in a quilt file are put back, and counted once a piece', async () => {
    await fresh();
    store().importProjectFile(projectFile({}, farPieces()));
    assert.deepEqual(placesAndSizes(), PUT_BACK);
    assert.deepEqual(store().lastRepairs(), repairs({ piecesPutBack: 2 }));
    await store().saveNow();
  });

  storeTest('pieces: far positions in the saved quilt are put back on load, and not reported again on the next load', async () => {
    await fresh();
    await saveCentre({ pieces: farPieces() });
    await store().load();
    assert.deepEqual(placesAndSizes(), PUT_BACK);
    assert.deepEqual(store().lastRepairs(), repairs({ piecesPutBack: 2 }));
    // No saveNow() here: the record must hold what load() itself wrote back.
    const { project } = await stored();
    assert.deepEqual(project.layout.centre.pieces.map((p) => [p.id, p.x, p.y, p.scale]), PUT_BACK, 'load() wrote the put-back pieces');
    await store().load();
    assert.deepEqual(store().lastRepairs(), repairs({}));
  });

  storeTest('quilt: a side over 1000 opens as 1000 and is counted; a 500 inch side is kept', async () => {
    await fresh();
    store().importProjectFile(projectFile({ width: 1e12, height: 500 }, []));
    assert.deepEqual([S().quilt.width, S().quilt.height], [1000, 500]);
    assert.deepEqual(store().lastRepairs(), repairs({ sidesReduced: 1 }));
    await store().saveNow();
  });

  storeTest('quilt: a grid or snap step under 1/64 opens as the default, without a notice', async () => {
    await fresh();
    store().importProjectFile(projectFile({ gridSize: 1e-320, snapStep: 0.001 }, []));
    assert.deepEqual([S().quilt.gridSize, S().quilt.snapStep], [1, 0.5]);
    assert.deepEqual(store().lastRepairs(), repairs({}));
    await store().saveNow();
  });

  // guard: the limits themselves are kept, with no notice.
  storeTest('quilt: sides of exactly 1000 and steps of exactly 1/64 open as they are, without a notice', async () => {
    await fresh();
    store().importProjectFile(projectFile({ width: 1000, height: 1000, gridSize: 1 / 64, snapStep: 1 / 64 }, []));
    assert.deepEqual([S().quilt.width, S().quilt.height, S().quilt.gridSize, S().quilt.snapStep], [1000, 1000, 1 / 64, 1 / 64]);
    assert.deepEqual(store().lastRepairs(), repairs({}));
    await store().saveNow();
  });

  // guard: only a finite value out of range is counted; an unreadable one is reset silently, as before.
  storeTest('pieces: unreadable positions and scales in a quilt file are reset without a notice', async () => {
    await fresh();
    // JSON.stringify cannot write Infinity, so the file's text carries 1e999 by hand, which JSON.parse reads as Infinity.
    const text = projectFile({}, [{ id: 'a', x: 'x', y: 3, scale: -2 }, { id: 'b', x: 'FAR', y: 'NaN', scale: 0 }]).replace('"FAR"', '1e999');
    assert.equal(JSON.parse(text).layout.centre.pieces[1].x, Infinity, 'the file really holds 1e999');
    store().importProjectFile(text);
    assert.deepEqual(placesAndSizes(), [['a', 0, 3, 1], ['b', 0, 0, 1]]);
    assert.deepEqual(store().lastRepairs(), repairs({}));
    await store().saveNow();
  });

  // Each piece of a quilt file holds one of `fills` as its print placement; undefined is a piece with none.
  const fillsOpenedFrom = (fills) => {
    // JSON.stringify cannot write a number past the double range, so the file's text carries 1e999 by hand.
    const pieces = fills.map((fill, i) => ({ id: `p${i}`, x: i, y: 0, fill }));
    store().importProjectFile(projectFile({}, pieces).replaceAll('"FAR"', '1e999'));
    return S().pieces.map((p) => p.fill);
  };

  storeTest('pieces: a print placement field that is not a number is removed, a quoted one is made a number, without a notice', async () => {
    await fresh();
    const opened = fillsOpenedFrom([
      { zoom: 'x', rotation: 30 },
      { zoom: '2' },
      { rotation: '45', offsetX: '-0.5', offsetY: 'FAR' },
      { zoom: 'FAR', offsetX: { n: 1 }, offsetY: 'y' },
    ]);
    assert.deepEqual(opened, [{ rotation: 30 }, { zoom: 2 }, { rotation: 45, offsetX: -0.5 }, {}]);
    assert.deepEqual(store().lastRepairs(), repairs({}));
    await store().saveNow();
  });

  // guard: Number() reads these as a number, so they are kept as that number, not removed; the two it reads as NaN are removed.
  // The milestone 4 review, I1: a zoom is kept only above 0, as the schema's PrintPlacement has it, so one read as 0 goes.
  storeTest('pieces: a print placement field that Number() reads as 0 or 1 is kept as that number, but a zoom of 0 is removed', async () => {
    await fresh();
    const opened = fillsOpenedFrom([
      { zoom: null, rotation: true },
      { offsetX: '', offsetY: ' ' },
      { zoom: [] },
      { zoom: {}, rotation: [1, 2] },
    ]);
    assert.deepEqual(opened, [{ rotation: 1 }, { offsetX: 0, offsetY: 0 }, {}, {}]);
    assert.deepEqual(store().lastRepairs(), repairs({}));
    await store().saveNow();
  });

  // guard: a print placement the drawing can already use is left as it is, with the fields this build does not know.
  storeTest('pieces: a usable print placement, an empty one and none at all open as they are', async () => {
    await fresh();
    const kept = { zoom: 1.25, rotation: 45, offsetX: -0.5, offsetY: 3, note: 'kept' };
    assert.deepEqual(fillsOpenedFrom([kept, {}, undefined]).slice(0, 2), [kept, {}]);
    assert.equal('fill' in S().pieces[2], false, 'a piece with no print placement is given none');
    assert.deepEqual(store().lastRepairs(), repairs({}));
    await store().saveNow();
  });

  // guard: a side in the saved quilt is reduced and reported once, as a quilt file's is.
  storeTest('quilt: a side over 1000 in the saved quilt opens as 1000 on load, and is not reported again on the next load', async () => {
    await fresh();
    await saveCentre({ width: 1e12 });
    await store().load();
    assert.equal(S().quilt.width, 1000);
    assert.deepEqual(store().lastRepairs(), repairs({ sidesReduced: 1 }));
    // No saveNow() here: the record must hold what load() itself wrote back.
    const { project } = await stored();
    assert.equal(project.layout.centre.width, 1000, 'load() wrote the reduced side');
    await store().load();
    assert.deepEqual(store().lastRepairs(), repairs({}));
  });

  storeTest('security: repairQuilt and repairFill strip own prototype keys while preserving forward-compat fields', async () => {
    const rawQuilt = JSON.parse('{"__proto__":{"polluted":true},"constructor":"bad","prototype":"bad","futureSetting":{"on":true}}');
    const repairedQuilt = Q.recordChecks.repairQuilt(rawQuilt, { ...NO_REPAIRS });
    for (const key of ['__proto__', 'constructor', 'prototype']) {
      assert.equal(Object.prototype.hasOwnProperty.call(repairedQuilt, key), false, `repairQuilt strips ${key}`);
    }
    assert.equal(Object.getPrototypeOf(repairedQuilt), Object.prototype);
    assert.equal(({}).polluted, undefined);
    assert.deepEqual(repairedQuilt.futureSetting, { on: true });

    const rawFill = JSON.parse('{"__proto__":{"polluted":true},"constructor":"bad","prototype":"bad","zoom":"2","futureField":"ok"}');
    const repairedFill = Q.recordChecks.repairFill(rawFill);
    for (const key of ['__proto__', 'constructor', 'prototype']) {
      assert.equal(Object.prototype.hasOwnProperty.call(repairedFill, key), false, `repairFill strips ${key}`);
    }
    assert.equal(Object.getPrototypeOf(repairedFill), Object.prototype);
    assert.equal(({}).polluted, undefined);
    assert.deepEqual(repairedFill, { zoom: 2, futureField: 'ok' });

    await fresh();
    const text = JSON.stringify({
      app: 'quilt-designer', version: 3, name: 'Proto strip',
      quilt: { futureSetting: { on: true } }, locked: false,
      shapes: [sq()], fabrics: [colourFabric()], blocks: [],
      layout: { centre: { width: 36, height: 36, pieces: [fx.piece(sq(), { id: 'p1', fabricId: 'f1', fill: { zoom: 2, futureField: 'ok' } })], grids: [] }, borders: [] },
      order: ['p1'],
    })
      .replace('"futureSetting"', '"__proto__":{"polluted":true},"futureSetting"')
      .replace('"futureField"', '"__proto__":{"polluted":true},"futureField"');
    store().importProjectFile(text);
    assert.equal(Object.prototype.hasOwnProperty.call(S().quilt, '__proto__'), false, 'imported quilt has no own __proto__');
    assert.equal(Object.prototype.hasOwnProperty.call(S().layout.centre.pieces[0].fill, '__proto__'), false, 'imported fill has no own __proto__');
    assert.deepEqual(S().quilt.futureSetting, { on: true });
    assert.deepEqual(S().layout.centre.pieces[0].fill, { zoom: 2, futureField: 'ok' });
    assert.equal(({}).polluted, undefined);
    await store().saveNow();
  });

  storeTest('security: prototype-name ids on pieces, shapes, fabrics are refused and bindingFabricId is stripped', async () => {
    await fresh();
    S().name = 'Open quilt';
    const shape = sq();
    const fabric = colourFabric();
    const piece = fx.piece(shape, { id: 'p1', fabricId: 'f1' });
    const fileWith = (shapes, fabrics, pieces) => JSON.stringify({
      app: 'quilt-designer', version: 3, name: 'Bad proto', quilt: {}, locked: false,
      shapes, fabrics, blocks: [],
      layout: { centre: { width: 36, height: 36, pieces, grids: [] }, borders: [] },
      order: [],
    });
    for (const proto of ['__proto__', 'constructor', 'prototype']) {
      const badCases = {
        [`piece id ${proto}`]: fileWith([shape], [fabric], [{ ...piece, id: proto }]),
        [`piece shapeId ${proto}`]: fileWith([shape], [fabric], [{ ...piece, shapeId: proto }]),
        [`piece fabricId ${proto}`]: fileWith([shape], [fabric], [{ ...piece, fabricId: proto }]),
        [`shape id ${proto}`]: fileWith([{ ...shape, id: proto }], [fabric], [piece]),
        [`fabric id ${proto}`]: fileWith([shape], [{ ...fabric, id: proto }], [piece]),
      };
      for (const [what, text] of Object.entries(badCases)) {
        let message = null;
        try {
          store().importProjectFile(text);
        } catch (err) {
          message = err.message;
        }
        assert.equal(message, UNREADABLE, what);
        assert.equal(S().name, 'Open quilt', `${what}: open quilt untouched`);
      }

      store().importProjectFile(projectFile({ width: 36, height: 36, bindingFabricId: proto }));
      assert.equal(Object.prototype.hasOwnProperty.call(S().quilt, 'bindingFabricId'), false, `bindingFabricId ${proto} stripped`);
      assert.deepEqual(store().lastRepairs(), NO_REPAIRS, `bindingFabricId ${proto} uncounted`);
      S().name = 'Open quilt';
    }
    await store().saveNow();
  });

  storeTest('fabric edits: switching kinds replaces only the edited record and keeps its ID and position', async () => {
    await fresh();
    const solid = store().addFabric({ name: 'Print', kind: 'color', color: '#225511', boughtAs: 'charm' });
    const { id } = solid, index = S().fabrics.indexOf(solid);
    store().updateFabric(id, { kind: 'image', dataUrl: PNG, widthIn: 4, imgW: 1, imgH: 1 });
    const print = store().fabricById(id);
    assert.equal(S().fabrics[index], print);
    assert.deepEqual([solid.kind, solid.color], ['color', '#225511']);
    assert.ok(!('color' in print));
    const asset = store().fabricAsset(print);
    assert.ok(await asset.ready, 'load the print before replacing its object URL');
    store().updateFabric(id, { kind: undefined, name: 7, imgH: -1, directional: true });
    const directional = store().fabricById(id);
    assert.equal(store().fabricAsset(directional), asset);
    assert.deepEqual([directional.kind, directional.name, directional.imgH, directional.directional], ['image', 'Print', 1, true]);
    assert.ok(!('directional' in print), 'the previous record stays unchanged');
    store().updateFabric(id, { imgH: 0 });
    assert.equal(store().fabricById(id).imgH, 0, 'Format 3 allows a zero pixel height for legacy images');
    store().updateFabric(id, { kind: 'color', color: '#ace', directional: false });
    assert.equal(S().fabrics[index], store().fabricById(id));
    assert.deepEqual(store().fabricById(id), { id, kind: 'color', name: 'Print', color: '#aaccee', boughtAs: 'charm' });
    await store().saveNow();
  });

  storeTest('security: normalizedDataUrl fails closed, and addFabric/updateFabric validate fields, colors, ids, prototype keys, and dataUrls', async () => {
    await fresh();
    const SVG_URL = 'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9ImFsZXJ0KDEpIi8+';
    for (const badUrl of [SVG_URL, 'data:text/html;base64,PHNjcmlwdD4=', 'javascript:alert(1)', 'data:image/png;base64,%%%', 'data:image/png;base64,A', '', null, 7]) {
      assert.equal(throwsTypeError(() => Q.recordChecks.normalizedDataUrl(badUrl)), true, `normalizedDataUrl rejects ${JSON.stringify(badUrl)}`);
    }

    // addFabric: sanitizes invalid color and normalizes 3-digit hex, strips __proto__ and unknown keys
    const sanitized = store().addFabric(JSON.parse('{"name":"BadCol","kind":"color","color":"red\\"><img src=x>","__proto__":{"polluted":1},"extra":9}'));
    assert.equal(sanitized.color, '#bdbdbd', 'addFabric sanitizes invalid color');
    assert.equal(Object.prototype.hasOwnProperty.call(sanitized, '__proto__'), false);
    assert.equal('extra' in sanitized, false);
    assert.equal(({}).polluted, undefined);
    const shortHex = store().addFabric({ name: 'Short', kind: 'color', color: '#fA0' });
    assert.equal(shortHex.color, '#ffAA00', 'addFabric normalizes 3-digit hex');

    // addFabric: rejects duplicate id, prototype-name id, invalid id, and non-raster/invalid dataUrl
    const countBefore = S().fabrics.length;
    assert.equal(throwsTypeError(() => store().addFabric({ id: sanitized.id, name: 'Dup', kind: 'color', color: '#112233' })), true, 'rejects duplicate id overwrite');
    for (const badId of ['__proto__', 'constructor', 'prototype', 'bad id', 42]) {
      assert.equal(throwsTypeError(() => store().addFabric({ id: badId, name: 'BadId', kind: 'color', color: '#112233' })), true, `rejects id ${badId}`);
    }
    for (const badUrl of [SVG_URL, 'javascript:alert(1)', 'data:image/png;base64,%%%', undefined, 7]) {
      assert.equal(throwsTypeError(() => store().addFabric({ name: 'BadImg', kind: 'image', widthIn: 8, dataUrl: badUrl, imgW: 1, imgH: 1 })), true, `addFabric rejects dataUrl ${String(badUrl)}`);
    }
    const noDimensions = { kind: 'image', dataUrl: PNG };
    assert.ok(throwsTypeError(() => store().addFabric(noDimensions)));
    assert.ok(throwsTypeError(() => store().updateFabric(sanitized.id, noDimensions)));
    assert.equal(store().fabricById(sanitized.id), sanitized);
    assert.equal(sanitized.kind, 'color');
    assert.equal(S().fabrics.length, countBefore, 'rejected addFabric calls do not mutate state');

    // updateFabric: ignores id overwrite & prototype/unknown keys, sanitizes color, rejects bad dataUrl atomically
    const solid = store().addFabric({ name: 'Solid', kind: 'color', color: '#112233' });
    const img = store().addFabric({ name: 'Photo', kind: 'image', widthIn: 8, dataUrl: PNG, imgW: 1, imgH: 1 });
    store().importProjectFile(store().exportProjectFile()); // clean undo baseline
    const solid2 = store().fabricById(solid.id);
    const img2 = store().fabricById(img.id);
    const asset = store().fabricAsset(img2);
    await asset.ready;
    const assetBefore = asset.url;
    assert.ok(assetBefore.startsWith('blob:'));

    store().updateFabric(solid2.id, JSON.parse('{"id":"hijacked","__proto__":{"polluted":2},"constructor":"bad","prototype":"bad","unknown":1}'));
    assert.equal(store().fabricById(solid.id), solid2, 'a rejected patch does not replace the record');
    assert.equal(solid2.id, solid.id, 'updateFabric ignores id overwrite');
    assert.equal(Object.prototype.hasOwnProperty.call(solid2, '__proto__'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(solid2, 'constructor'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(solid2, 'prototype'), false);
    assert.equal('unknown' in solid2, false);
    assert.equal(({}).polluted, undefined);
    assert.equal(store().canUndo(), false, 'no-op disallowed updateFabric creates no undo step');

    store().updateFabric(solid2.id, { color: 'red"><img src=x>' });
    assert.equal(store().fabricById(solid.id).color, '#bdbdbd', 'updateFabric sanitizes invalid color immediately');
    store().updateFabric(solid2.id, { color: '#0aF' });
    assert.equal(store().fabricById(solid.id).color, '#00aaFF', 'updateFabric normalizes 3-digit hex');
    assert.equal(solid2.color, '#112233', 'the original record stays unchanged');

    const undoCountBefore = store().canUndo();
    assert.equal(throwsTypeError(() => store().updateFabric(img2.id, { name: 'ShouldNotApply', dataUrl: SVG_URL })), true, 'updateFabric rejects SVG dataUrl');
    assert.equal(throwsTypeError(() => store().updateFabric(img2.id, { dataUrl: 'data:image/png;base64,%%%' })), true, 'updateFabric rejects corrupt base64 dataUrl');
    assert.equal(throwsTypeError(() => store().updateFabric(img2.id, { dataUrl: undefined })), true, 'updateFabric rejects missing dataUrl');
    assert.equal(store().fabricById(img.id), img2, 'failed updateFabric keeps the image record');
    assert.equal(img2.name, 'Photo', 'failed updateFabric does not partially mutate sibling fields');
    assert.equal(img2.dataUrl, PNG, 'failed updateFabric keeps valid dataUrl');
    assert.equal(store().fabricAsset(img2).url, assetBefore, 'failed updateFabric keeps existing blob asset');
    assert.equal(store().canUndo(), undoCountBefore);
    await store().saveNow();
  });
})();
