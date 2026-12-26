/* Persistence of cutting settings, sewing choices, fabric on hand and cutting progress. */
(function () {
  'use strict';

  const {
    store, S, storeTest, fresh, projectFile, addPiece, pieceById, removeFabric, stored,
    writesDuring, putRecord, saveQuilt, NO_REPAIRS, TICKS, V042_QUILT, V050_QUILT, recordEmits,
  } = window.QTestStore;

  // ---------------------------------------------------------------- cutting settings

  const CUTTING_DEFAULTS = { seamAllowance: 0.25, fabricWidth: 40, wastePercent: 10, backingOverage: 4, bindingStripWidth: 2.5, copies: 1 };
  const cuttingOf = (quilt) => Object.fromEntries(Object.keys(CUTTING_DEFAULTS).map((k) => [k, quilt[k]]));

  storeTest('cutting: a project file without cutting settings loads the defaults and keeps its size', async () => {
    await fresh();
    store().importProjectFile(projectFile({ width: 50, height: 65 }));
    assert.deepEqual(cuttingOf(S().quilt), CUTTING_DEFAULTS);
    assert.equal(S().quilt.width, 50);
    assert.equal(S().quilt.height, 65);
    await store().saveNow();
  });

  storeTest('cutting: a project file keeps its seam allowance', async () => {
    await fresh();
    store().importProjectFile(projectFile({ width: 50, height: 65, seamAllowance: 0.5 }));
    assert.equal(S().quilt.seamAllowance, 0.5);
    await store().saveNow();
  });

  storeTest('cutting: setCuttingSettings is never an undo step', async () => {
    await fresh();
    store().setCuttingSettings({ seamAllowance: 0.5 });
    assert.equal(store().canUndo(), false);
    assert.equal(S().quilt.seamAllowance, 0.5);
    await store().saveNow();
  });

  storeTest('cutting: undoing a later change keeps the setting', async () => {
    await fresh();
    store().setCuttingSettings({ seamAllowance: 0.5 });
    addPiece(null);
    store().undo();
    assert.equal(S().pieces.length, 0, 'the piece step was undone');
    assert.equal(S().quilt.seamAllowance, 0.5);
    await store().saveNow();
  });

  storeTest('cutting: setCuttingSettings emits cutting', async () => {
    await fresh();
    const emits = recordEmits();
    store().setCuttingSettings({ copies: 3 });
    emits.stop();
    assert.deepEqual(emits.reasons, ['cutting']);
    await store().saveNow();
  });

  storeTest('cutting: a commit with nothing else changed adds no undo step', async () => {
    await fresh();
    store().setCuttingSettings({ fabricWidth: 44 });
    store().commit('change');
    assert.equal(store().canUndo(), false);
    await store().saveNow();
  });

  storeTest('cutting: setCuttingSettings between undo and redo keeps the redo', async () => {
    await fresh();
    const piece = addPiece(null);
    store().undo();
    store().setCuttingSettings({ wastePercent: 20 });
    assert.deepEqual(store().redo(), { applied: true }, 'redo still available');
    assert.ok(pieceById(piece.id), 'the undone change is back');
    assert.equal(S().quilt.wastePercent, 20);
    await store().saveNow();
  });

  storeTest('cutting: setCuttingSettings takes only the six cutting fields', async () => {
    await fresh();
    const width = S().quilt.width;
    store().setCuttingSettings({ width: 1 });
    assert.equal(S().quilt.width, width);
    await store().saveNow();
  });

  storeTest('cutting: setCuttingSettings clamps values at write time and ignores non-plain objects', async () => {
    await fresh();
    store().setCuttingSettings({
      seamAllowance: 999,
      fabricWidth: -10,
      copies: 'banana',
      wastePercent: '25',
      backingOverage: 50,
      bindingStripWidth: 9,
    });
    assert.deepEqual(cuttingOf(S().quilt), {
      seamAllowance: 0.25,
      fabricWidth: 20,
      wastePercent: 25,
      backingOverage: 12,
      bindingStripWidth: 2.5,
      copies: 1,
    });
    const exported = JSON.parse(store().exportProjectFile()).quilt;
    assert.deepEqual(cuttingOf(exported), cuttingOf(S().quilt));
    for (const bad of [null, undefined, 'invalid', [1, 2]]) {
      store().setCuttingSettings(bad);
      store().setGuideState(bad);
    }
    assert.equal(S().quilt.wastePercent, 25);
    await store().saveNow();
  });

  storeTest('quilt: a non-object quilt field opens with defaults and never spreads numeric keys', async () => {
    await fresh();
    for (const badQuilt of ['hello', [9, 8, 7], 42, true, null]) {
      store().importProjectFile(JSON.stringify({
        app: 'quilt-designer', version: 2, name: 'Malformed Quilt', quilt: badQuilt,
        shapes: [], fabrics: [], blocks: [],
        layout: { centre: { width: 20, height: 20, pieces: [], grids: [] }, borders: [] }, order: [],
      }));
      assert.ok(!Object.keys(S().quilt).some((k) => /^[0-9]+$/.test(k)), `state.quilt for ${JSON.stringify(badQuilt)}`);
      const exported = JSON.parse(store().exportProjectFile());
      assert.ok(!Object.keys(exported.quilt).some((k) => /^[0-9]+$/.test(k)), `exported.quilt for ${JSON.stringify(badQuilt)}`);
    }
    await store().saveNow();
  });

  storeTest('cutting: the setting is saved with the project', async () => {
    await fresh();
    store().setCuttingSettings({ seamAllowance: 0.5 });
    await store().saveNow();
    await store().load();
    assert.equal(S().quilt.seamAllowance, 0.5);
  });

  // Red until settingFields exists; from then on it guards the store.js edit.
  storeTest('cutting: a new quilt takes its cutting defaults from the table', async () => {
    await fresh();
    for (const f of Q.cutPlan.settingFields) assert.equal(S().quilt[f.field], f.default);
    await store().saveNow();
  });

  // ---------------------------------------------------------------- the guide's state (B1)
  // What the quilter chooses or notes in the cutting guide. The quilt holds a field only while it holds something.

  const SEWN = { triangles: 'sew', flyingGeese: 'stitchAndFlip' };
  // Insert raw JSON so hostile keys and very large maps reach the file reader unchanged.
  const guideFile = (field, json) => projectFile({ width: 40, height: 40, [field]: 'RAW' }).replace('"RAW"', () => json);
  const guideCases = [
    { label: 'bindingFabricId', value: (id) => id },
    { label: 'bindingGrain', value: () => 'bias' },
    { label: 'onHand', value: (id) => ({ [id]: { amount: 1.5, unit: 'yard' } }) },
    { label: 'cutDone', value: () => TICKS },
    { label: 'sewing', value: () => SEWN },
  ];
  const GUIDE_STATE_FIELDS = guideCases.map(({ label }) => label);
  const guideStateOf = (quilt) => GUIDE_STATE_FIELDS.filter((key) => Object.prototype.hasOwnProperty.call(quilt, key));

  const quiltKeys = (quilt) => Object.keys(quilt).sort();
  // The keys a quilt file's quilt holds for this quilt: from format 2 the size is the centre's.
  const fileQuiltKeys = (quilt) => quiltKeys(quilt).filter((key) => key !== 'width' && key !== 'height');

  storeTest('guide: only progress changes skip the fabric refresh, including clearing the last tick', async () => {
    await fresh();
    const id = S().fabrics[0].id;
    const emits = recordEmits();
    try {
      store().setGuideState({ cutDone: TICKS });
      store().setGuideState({ cutDone: null });
      store().setGuideState({ cutDone: TICKS, onHand: { [id]: { amount: 2, unit: 'yard' } } });
      store().setGuideState({ sewing: SEWN, cutDone: null });
    } finally {
      emits.stop();
    }
    assert.deepEqual(emits.reasons, ['cut-progress', 'cut-progress', 'cutting', 'cutting']);
    assert.equal(S().quilt.onHand[id].amount, 2);
    assert.ok(!S().quilt.cutDone);
    await store().saveNow();
  });

  storeTest.each('guide state survives undo, redo, file export and reload', guideCases, async ({ label: field, value }) => {
    await fresh();
    const expected = value(S().fabrics[0].id);
    store().setLocked(true);
    const emits = recordEmits();
    try {
      store().setGuideState({ [field]: expected, width: 1 });
    } finally {
      emits.stop();
      store().setLocked(false);
    }
    const reason = field === 'cutDone' ? 'cut-progress' : 'cutting';
    assert.deepEqual([S().quilt[field], S().quilt.width, emits.reasons], [expected, 36, [reason]], 'only guide fields change while locked');
    if (field === 'sewing') assert.ok(S().quilt[field] !== expected, 'the quilt holds its own copy');
    assert.equal(store().canUndo(), false, 'no undo step');
    store().commit('change');
    assert.equal(store().canUndo(), false, 'a commit with nothing else changed adds none');
    addPiece(null);
    store().undo();
    assert.deepEqual(S().quilt[field], expected, 'undo keeps the guide choice');
    store().redo();
    assert.deepEqual(S().quilt[field], expected, 'redo keeps it');
    const written = store().exportProjectFile();
    assert.deepEqual(JSON.parse(written).quilt[field], expected, 'the quilt file holds it');
    store().newProject(true);
    assert.deepEqual(guideStateOf(S().quilt), [], 'New quilt clears it');
    store().importProjectFile(written);
    assert.deepEqual([S().quilt[field], store().lastRepairs()], [expected, NO_REPAIRS], 'the file opens with it');
    await store().saveNow();
    await store().load();
    assert.deepEqual([S().quilt[field], store().lastRepairs()], [expected, NO_REPAIRS], 'the saved quilt opens with it');
  });

  storeTest('guide state: setGuideState alone writes the saved quilt, and is no edit of pieces or libraries', async () => {
    await fresh();
    const fabricId = S().fabrics[0].id, edits = store().pieceOrLibraryEdits();
    const { transactions, written: { project } } = await writesDuring(() => store().setGuideState({ bindingFabricId: fabricId }));
    assert.deepEqual(transactions, [['kv']], 'only the project is written');
    assert.equal(project.quilt.bindingFabricId, fabricId, 'the saved quilt holds the choice');
    assert.equal(store().pieceOrLibraryEdits(), edits, 'no edit of pieces or libraries counted');
  });

  storeTest('guide state: an empty value removes the key', async () => {
    await fresh();
    const held = Object.fromEntries(guideCases.map(({ label, value }) => [label, value('fab1')]));
    for (const [what, empty] of [["''", ''], ['{}', {}], ['null', null], ['undefined', undefined]]) {
      store().setGuideState(held);
      assert.deepEqual(guideStateOf(S().quilt), GUIDE_STATE_FIELDS, `${what}: all fields held first`);
      store().setGuideState(Object.fromEntries(GUIDE_STATE_FIELDS.map((key) => [key, empty])));
      assert.deepEqual(guideStateOf(S().quilt), [], `${what}: all fields removed`);
    }
    store().setGuideState(held);
    store().setGuideState({ cutDone: null });
    assert.deepEqual(guideStateOf(S().quilt), ['bindingFabricId', 'bindingGrain', 'onHand', 'sewing'], 'a key not named is left alone');
    await store().saveNow();
  });

  storeTest('repair: a binding fabric that is a number, or not an id, is removed with no repair counted', async () => {
    const bad = [5, 0, true, '', 'a b', '<b>x</b>', 'x'.repeat(65), {}, ['fab1'], null];
    await fresh();
    for (const value of bad) {
      store().importProjectFile(projectFile({ width: 40, height: 40, bindingFabricId: value }));
      assert.deepEqual([guideStateOf(S().quilt), store().lastRepairs()], [[], NO_REPAIRS], `file: ${JSON.stringify(value)}`);
    }
    const { project } = await saveQuilt();
    try {
      for (const value of bad) {
        await putRecord({ ...project, quilt: { ...project.quilt, bindingFabricId: value } });
        await store().load();
        assert.deepEqual([guideStateOf(S().quilt), store().lastRepairs()], [[], NO_REPAIRS], `saved: ${JSON.stringify(value)}`);
      }
    } finally {
      await fresh();
    }
  });

  storeTest.each('guide state adds no fields to older quilts', [
    { label: 'v0.4.2', quilt: V042_QUILT },
    { label: 'v0.5.0', quilt: V050_QUILT },
  ], async ({ quilt }) => {
    await fresh();
    store().importProjectFile(projectFile(quilt));
    assert.deepEqual([quiltKeys(S().quilt), store().lastRepairs()], [quiltKeys(quilt), NO_REPAIRS], 'file');
    assert.deepEqual(quiltKeys(JSON.parse(store().exportProjectFile()).quilt), fileQuiltKeys(quilt), 'the file written');
    const { project } = await saveQuilt();
    try {
      await putRecord({ ...project, quilt: { ...quilt } });
      await store().load();
      assert.deepEqual([quiltKeys(S().quilt), store().lastRepairs()], [quiltKeys(quilt), NO_REPAIRS], 'saved');
    } finally {
      await fresh();
    }
  });

  // Guard: an id made of digits is an id, and stays text: a fabric id is never read as a number.
  storeTest('repair: a binding fabric of "123" stays text', async () => {
    await fresh();
    store().importProjectFile(projectFile({ width: 40, height: 40, bindingFabricId: '123' }));
    assert.equal(S().quilt.bindingFabricId, '123', 'file');
    const { project } = await saveQuilt();
    try {
      await putRecord({ ...project, quilt: { ...project.quilt, bindingFabricId: '123' } });
      await store().load();
      assert.equal(S().quilt.bindingFabricId, '123', 'saved');
    } finally {
      await fresh();
    }
  });

  // ---------------------------------------------------------------- on hand (B2)
  // The amounts the quilter has of each fabric, by fabric id, in the unit a fabric's boughtAs names.

  storeTest('on hand: the file says yard, not yd', async () => {
    await fresh();
    const fabric = S().fabrics[0], state = { ...S(), fabrics: [fabric] };
    const change = Q.cuttingPage.onHandAfter(state, { fabricId: fabric.id, unit: 'yd', amount: 0.75 });
    assert.ok(change.ok, 'the guide accepts it');
    store().setGuideState({ onHand: change.onHand });
    assert.deepEqual(JSON.parse(store().exportProjectFile()).quilt.onHand, { [fabric.id]: { amount: 0.75, unit: 'yard' } });
    await store().saveNow();
  });

  storeTest('on hand: an entry for a deleted fabric is kept', async () => {
    await fresh();
    const fabric = store().addFabric({ name: 'Gone soon', kind: 'color', color: '#123456' });
    const onHand = { [fabric.id]: { amount: 3, unit: 'fatQuarter' } };
    store().setGuideState({ onHand });
    removeFabric(fabric.id);
    assert.deepEqual(S().quilt.onHand, onHand, 'deleting the fabric keeps its amount');
    store().importProjectFile(projectFile({ width: 40, height: 40, onHand }));
    assert.deepEqual([S().quilt.onHand, store().lastRepairs()], [onHand, NO_REPAIRS], 'a file naming no such fabric keeps it');
    await store().saveNow();
  });

  storeTest('repair: on hand of 1e308, -1, 2.5 charm squares, "<img>", the unit "yd", a key that is not an id, or a __proto__ key is dropped with no repair counted; the cleaned map\'s prototype is unchanged; a map left empty is removed', async () => {
    const good = { amount: 2, unit: 'charm' };
    // JSON.parse makes "__proto__" an own key, as a hostile file would hold it.
    const file = (onHand) => guideFile('onHand', onHand);
    const bad = ['{"amount":1e308,"unit":"yard"}', '{"amount":-1,"unit":"yard"}', '{"amount":2.5,"unit":"charm"}', '{"amount":"<img>","unit":"yard"}',
      '{"amount":1,"unit":"<img>"}', '{"amount":1,"unit":"yd"}', '{"amount":1}', '{"unit":"yard"}', '1', 'null', '[1,"yard"]'];
    await fresh();
    for (const entry of bad) {
      store().importProjectFile(file('{"fab1":' + entry + ',"fab2":' + JSON.stringify(good) + '}'));
      assert.deepEqual([S().quilt.onHand, store().lastRepairs()], [{ fab2: good }, NO_REPAIRS], entry);
      store().importProjectFile(file('{"fab1":' + entry + '}'));
      assert.deepEqual([Object.prototype.hasOwnProperty.call(S().quilt, 'onHand'), store().lastRepairs()], [false, NO_REPAIRS], 'left empty: ' + entry);
    }
    for (const key of ['__proto__', 'constructor', 'prototype', 'a b', '<img>', '']) {
      store().importProjectFile(file('{' + JSON.stringify(key) + ':{"amount":1,"unit":"yard"},"fab2":' + JSON.stringify(good) + '}'));
      const kept = S().quilt.onHand;
      assert.deepEqual([Object.keys(kept), kept.fab2, store().lastRepairs()], [['fab2'], good, NO_REPAIRS], 'key ' + key);
      assert.equal(Object.getPrototypeOf(kept), Object.prototype, 'the cleaned map\'s prototype, key ' + key);
      assert.equal(({}).amount, undefined, 'nothing reached Object.prototype, key ' + key);
    }
    for (const value of ['"text"', '5', '[]', 'null', '{}']) {
      store().importProjectFile(file(value));
      assert.deepEqual([Object.prototype.hasOwnProperty.call(S().quilt, 'onHand'), store().lastRepairs()], [false, NO_REPAIRS], 'onHand ' + value);
    }
    store().importProjectFile(file('{"fab1":{"amount":1,"unit":"yard","extra":"<img>"}}'));
    assert.deepEqual(S().quilt.onHand, { fab1: { amount: 1, unit: 'yard' } }, 'an entry keeps its amount and unit alone');
    const many = Object.fromEntries(Array.from({ length: 600 }, (_, i) => ['fab' + i, { amount: i, unit: 'charm' }]));
    store().importProjectFile(file(JSON.stringify(many)));
    assert.deepEqual(Object.keys(S().quilt.onHand), Object.keys(many).slice(0, 500), 'the first 500 entries are kept');
    const { project } = await saveQuilt();
    try {
      await putRecord({ ...project, quilt: { ...project.quilt, onHand: { fab1: { amount: 1, unit: 'yd' }, fab2: good } } });
      await store().load();
      assert.deepEqual([S().quilt.onHand, store().lastRepairs()], [{ fab2: good }, NO_REPAIRS], 'saved');
    } finally {
      await fresh();
    }
  });

  // Guard: New quilt starts with nothing on hand.

  // ---------------------------------------------------------------- ticks (B3)
  // The rows ticked as cut, by row key (opaque text the guide makes), each with the count the row had when ticked.
  const ticksFile = (cutDone) => guideFile('cutDone', cutDone);
  const holdsTicks = () => Object.prototype.hasOwnProperty.call(S().quilt, 'cutDone');

  storeTest('ticks: a key no row has is kept', async () => {
    await fresh();
    store().importProjectFile(ticksFile(JSON.stringify(TICKS)));
    assert.deepEqual([S().pieces.length, S().quilt.cutDone, store().lastRepairs()], [0, TICKS, NO_REPAIRS], 'a quilt with no rows keeps them');
    await fresh();
    store().setGuideState({ cutDone: TICKS });
    addPiece(S().fabrics[0].id);
    const guide = Q.cuttingPage.build(S()), row = guide.fabrics[0].rows[0];
    const change = Q.cuttingPage.cutDoneAfter(S(), guide, { key: row.key, count: row.count });
    store().setGuideState({ cutDone: change.cutDone });
    assert.deepEqual(S().quilt.cutDone, { ...TICKS, [row.key]: 1 }, 'a row ticked keeps the others');
    await store().saveNow();
  });

  storeTest('repair: ticks that are an array, hold 100,000 keys, a __proto__ key, a key 300 characters long or a value of "x" are cleaned with no repair counted', async () => {
    const good = '"fab2|row":4';
    const opened = (cutDone) => { store().importProjectFile(ticksFile(cutDone)); return [holdsTicks() ? S().quilt.cutDone : undefined, store().lastRepairs()]; };
    await fresh();
    for (const value of ['[1,2]', '[]', '"text"', '5', 'null', '{}']) assert.deepEqual(opened(value), [undefined, NO_REPAIRS], 'cutDone ' + value);
    // JSON.parse makes "__proto__" an own key, as a hostile file would hold it.
    for (const key of ['__proto__', 'constructor', 'prototype', 'no bar', '', 'a|' + 'b'.repeat(299), '|'.repeat(201)]) {
      const [kept, repairs] = opened('{' + JSON.stringify(key) + ':3,' + good + '}');
      assert.deepEqual([Object.keys(kept), kept['fab2|row'], repairs], [['fab2|row'], 4, NO_REPAIRS], 'key ' + key.slice(0, 20));
      assert.equal(Object.getPrototypeOf(kept), Object.prototype, 'the cleaned map\'s prototype, key ' + key.slice(0, 20));
    }
    assert.deepEqual(opened('{"' + 'a|'.repeat(100) + '":3}')[0], { ['a|'.repeat(100)]: 3 }, 'a key of 200 characters is kept');
    for (const value of ['"x"', '"3"', '0', '-1', '1.5', '1000001', '1e308', 'null', 'true', '[3]', '{}']) {
      assert.deepEqual(opened('{"fab1|row":' + value + ',' + good + '}'), [{ 'fab2|row': 4 }, NO_REPAIRS], 'value ' + value);
      assert.deepEqual(opened('{"fab1|row":' + value + '}'), [undefined, NO_REPAIRS], 'left empty: value ' + value);
    }
    assert.deepEqual(opened('{"fab1|row":1,"fab2|row":1000000}')[0], { 'fab1|row': 1, 'fab2|row': 1000000 }, 'the ends of the range');
    const many = Object.fromEntries(Array.from({ length: 100000 }, (_, i) => ['row|' + i, 1]));
    const [cleaned, repairs] = opened(JSON.stringify(many));
    assert.deepEqual([Object.keys(cleaned), repairs], [Object.keys(many).slice(0, 2000), NO_REPAIRS], 'the first 2,000 ticks are kept');
    const { project } = await saveQuilt();
    try {
      await putRecord({ ...project, quilt: { ...project.quilt, cutDone: { 'fab1|row': 'x', 'fab2|row': 4 } } });
      await store().load();
      assert.deepEqual([S().quilt.cutDone, store().lastRepairs()], [{ 'fab2|row': 4 }, NO_REPAIRS], 'saved');
    } finally {
      await fresh();
    }
  });

  // The sewing choice (D1.2)
  // How the guide makes triangles, by kind (Q.cutPlan.sewingRules). The quilt holds only the choices that are not a kind's
  // default, and no sewing at all while none is.
  const holdsSewing = () => Object.prototype.hasOwnProperty.call(S().quilt, 'sewing');
  const sewingFile = (sewing) => guideFile('sewing', sewing);

  storeTest('guide state: a sewing choice at its defaults removes the key', async () => {
    await fresh();
    const held = (sewing) => { store().setGuideState({ sewing: SEWN }); store().setGuideState({ sewing }); return holdsSewing() ? S().quilt.sewing : undefined; };
    assert.equal(held({ triangles: 'cut' }), undefined, 'one choice, at its default');
    assert.equal(held({ triangles: 'cut', triangleSquares: 'twoAtATime', flyingGeese: 'fourAtATime' }), undefined, 'every choice at its default');
    for (const [what, empty] of [['{}', {}], ['null', null], ['undefined', undefined], ["''", '']]) assert.equal(held(empty), undefined, what);
    assert.deepEqual(held({ triangles: 'cut', flyingGeese: 'stitchAndFlip' }), { flyingGeese: 'stitchAndFlip' }, 'the default is dropped, the rest kept');
    assert.deepEqual(held({ triangles: 'sewAndTrim', triangleSquares: 'eightAtATime', flyingGeese: 'stitchAndFlip' }),
      { triangles: 'sewAndTrim', triangleSquares: 'eightAtATime', flyingGeese: 'stitchAndFlip' }, 'all three kept');
    store().setGuideState({ bindingFabricId: 'fab1' });
    assert.deepEqual(S().quilt.sewing, { triangles: 'sewAndTrim', triangleSquares: 'eightAtATime', flyingGeese: 'stitchAndFlip' }, 'a key not named is left alone');
    await store().saveNow();
  });

  storeTest('guide state: setGuideState writes only the choices the rules list', async () => {
    await fresh();
    store().setGuideState({ sewing: { triangles: 'sew', triangleSquares: 'nine', extra: 1, constructor: 'x' } });
    assert.deepEqual(S().quilt.sewing, { triangles: 'sew' });
    store().setGuideState({ sewing: ['sew'] });
    assert.equal(holdsSewing(), false, 'an array is no choice');
    await store().saveNow();
  });

  storeTest('repair: sewing keeps known choices and drops the rest, with no repair counted', async () => {
    const opened = (sewing) => { store().importProjectFile(sewingFile(sewing)); return [holdsSewing() ? S().quilt.sewing : undefined, store().lastRepairs()]; };
    await fresh();
    assert.deepEqual(opened('{"triangles":"sew","triangleSquares":"nine","flyingGeese":"fourAtATime","extra":1}'), [{ triangles: 'sew' }, NO_REPAIRS], 'known choices kept, the rest dropped');
    assert.deepEqual(opened('{"flyingGeese":"stitchAndFlip","triangles":"sewAndTrim"}'), [{ triangles: 'sewAndTrim', flyingGeese: 'stitchAndFlip' }, NO_REPAIRS], 'kept in the order of the rules');
    for (const value of ['"sew"', '[]', '["sew"]', '5', 'true', 'null', '{}', '{"constructor":"x"}', '{"__proto__":{"triangles":"sew"}}', '{"prototype":"sew"}']) {
      assert.deepEqual(opened(value), [undefined, NO_REPAIRS], 'sewing ' + value);
    }
    for (const value of ['"cut"', '"boil"', '1', 'null', 'true', '["sew"]', '{"sew":1}', '"eightAtATime"', '"constructor"']) {
      assert.deepEqual(opened('{"triangles":' + value + ',"flyingGeese":"stitchAndFlip"}'), [{ flyingGeese: 'stitchAndFlip' }, NO_REPAIRS], 'triangles ' + value);
      assert.deepEqual(opened('{"triangles":' + value + '}'), [undefined, NO_REPAIRS], 'left empty: triangles ' + value);
    }
    // JSON.parse makes "__proto__" an own key, as a hostile file would hold it.
    const [kept] = opened('{"__proto__":{"triangles":"sew"},"flyingGeese":"stitchAndFlip"}');
    assert.deepEqual([kept, Object.getPrototypeOf(kept), kept.triangles], [{ flyingGeese: 'stitchAndFlip' }, Object.prototype, undefined], 'the cleaned choice\'s prototype');
    const many = JSON.stringify(Object.fromEntries(Array.from({ length: 100000 }, (_, i) => ['kind' + i, 'sew'])));
    assert.deepEqual(opened(many), [undefined, NO_REPAIRS], '100,000 keys of no kind');
    const { project } = await saveQuilt();
    try {
      await putRecord({ ...project, quilt: { ...project.quilt, sewing: { triangles: 'boil', flyingGeese: 'stitchAndFlip' } } });
      await store().load();
      assert.deepEqual([S().quilt.sewing, store().lastRepairs()], [{ flyingGeese: 'stitchAndFlip' }, NO_REPAIRS], 'saved');
      await putRecord({ ...project, quilt: { ...project.quilt, sewing: 'sew' } });
      await store().load();
      assert.deepEqual([holdsSewing(), store().lastRepairs()], [false, NO_REPAIRS], 'saved, not an object');
    } finally {
      await fresh();
    }
  });

  storeTest('guide state: New quilt removes the sewing choice', async () => {
    await fresh();
    for (const keepLibrary of [true, false]) {
      store().setGuideState({ sewing: SEWN });
      assert.equal(holdsSewing(), true, 'held first');
      store().newProject(keepLibrary);
      assert.equal(holdsSewing(), false, 'New quilt, library kept: ' + keepLibrary);
    }
    await store().saveNow();
    assert.equal('sewing' in (await stored()).project.quilt, false, 'the saved quilt holds none');
  });

  // One at a time (after D3c): a third value of triangleSquares, kept as the other two are.
  storeTest('guide state: one at a time is kept on write, through a quilt file and a saved quilt, with no repair counted', async () => {
    const ONE = { triangles: 'sew', triangleSquares: 'oneAtATime' };
    await fresh();
    store().setGuideState({ sewing: ONE });
    assert.deepEqual(S().quilt.sewing, ONE, 'written');
    assert.deepEqual(JSON.parse(store().exportProjectFile()).quilt.sewing, ONE, 'the quilt file written holds it');
    store().newProject(true);
    store().importProjectFile(sewingFile(JSON.stringify(ONE)));
    assert.deepEqual([S().quilt.sewing, store().lastRepairs()], [ONE, NO_REPAIRS], 'a quilt file holding it');
    const { project } = await saveQuilt();
    try {
      await putRecord({ ...project, quilt: { ...project.quilt, sewing: { triangleSquares: 'oneAtATime' } } });
      await store().load();
      assert.deepEqual([S().quilt.sewing, store().lastRepairs()], [{ triangleSquares: 'oneAtATime' }, NO_REPAIRS], 'a saved quilt holding it, cutting first');
    } finally {
      await fresh();
    }
  });
})();
