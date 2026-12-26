/* Detached library entries, their .quilt files and the editor's normal paste. */
(function () {
  'use strict';

  const { samples, stateOf, fromSelection, fromFile, toFile } = Q.blockLibrary;

  function refused(fn, message) {
    let error;
    try { fn(); } catch (e) { error = e; }
    assert.ok(error instanceof Error && error.message.includes(message), error?.message || 'expected a refusal');
  }

  function paste(state, entry, x, y) {
    const change = Q.quiltEdits.paste(state, entry.clipboard, { corner: [x, y] }, Q.store.uid);
    assert.ok(change.ok, change.message);
    return { ...fx.applied(state, change), fabrics: state.fabrics.concat(change.fabrics) };
  }

  test('block library: all 12 rectangular sample repeats fill their own finished size and round-trip intact', () => {
    const source = JSON.stringify(Q.sampleQuiltFiles);
    const entries = samples();
    assert.deepEqual(entries.map((e) => [e.slug, e.width, e.height, e.clipboard.pieces.length]), [
      ['patchwork-squares', 9, 9, 4], ['nine-patch', 12, 12, 9], ['rail-fence', 6, 6, 3],
      ['log-cabin', 12, 12, 9], ['half-log-cabin', 10, 10, 9], ['pinwheel', 10, 10, 8],
      ['churn-dash', 12, 12, 17], ['sawtooth-star', 12, 12, 17], ['hunters-star', 12, 12, 24],
      ['ohio-star', 12, 12, 21], ['card-trick', 12, 12, 24], ['irish-chain-on-point', 10, 10, 25],
    ]);
    for (const entry of entries) {
      const state = stateOf(entry);
      assert.deepEqual(Q.quiltChecks.coverage(state, entry.width, entry.height),
        { minimumGap: 0, hasOverlap: false, uncertain: false }, entry.slug);
      assert.ok(Q.blocks.isIntact(state.blocks[0], state.pieces), entry.slug);
      assert.deepEqual(fromFile(toFile(entry))[0].clipboard, entry.clipboard, entry.slug);
    }
    assert.equal(JSON.stringify(Q.sampleQuiltFiles), source);
  });

  test('block library: import each definition once, with only its own materials, without opening the file', () => {
    const before = Q.store.exportProjectFile(), events = [];
    const stop = Q.store.subscribe((reason) => events.push(reason));
    try {
      const list = samples(), dash = list.find((e) => e.slug === 'churn-dash'), trick = list.find((e) => e.slug === 'card-trick');
      const state = paste(paste(stateOf(dash), trick, 12, 0), dash, 24, 0);
      const entries = fromFile(Q.store.exportProjectFile(state));
      assert.deepEqual(entries.map((e) => [e.name, e.clipboard.pieces.length, e.clipboard.fabrics.length]),
        [['Churn Dash', 17, 2], ['Card Trick', 24, 4]]);
      assert.deepEqual(entries[1].clipboard.pieces.map((p) => [p.x, p.y]), trick.clipboard.pieces.map((p) => [p.x, p.y]));
      assert.equal(Q.store.exportProjectFile(), before);
      assert.deepEqual(events, []);
    } finally { stop(); }
  });

  test('block library: a whole turned and mirrored placement keeps its pose, drawing order and print', () => {
    const print = {
      id: 'fab_navy', name: 'Ink', kind: 'image', imgW: 1, imgH: 1, widthIn: 6, directional: true,
      boughtAs: 'fatQuarter', dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
    };
    const state = fx.viewFile(JSON.parse(fx.linkedFile((file) => {
      file.fabrics = file.fabrics.map((f) => f.id === print.id ? print : f);
      file.layout.centre.grids[0].cells[1].copy = { rotation: 90, flipX: -1, flipY: 1 };
      file.blocks[0].parts[0].fill = { zoom: 1.5, rotation: 30 };
      file.order.reverse();
    })));
    const selected = state.pieces.filter((p) => p.origin.cell === 1), ids = selected.map((p) => p.id);
    const entry = fromSelection(state, ids, '  Print  ');
    const file = toFile({ ...entry, name: 'Renamed' }), [again] = fromFile(file);
    assert.deepEqual([entry.name, entry.clipboard.blocks[0].name, again.name], ['Print', 'Print', 'Renamed']);
    assert.deepEqual(again.clipboard.fabrics.find((f) => f.id === print.id), print);
    assert.deepEqual(again.clipboard.pieces.map(({ id, x, y, rotation, flipX, fill }) => [id, x, y, rotation, flipX, fill]),
      selected.map(({ id, x, y, rotation, flipX, fill }) => [id, x - 9, y, rotation, flipX, fill]));
    assert.equal(state.blocks[0].name, 'Nine Patch');
    refused(() => fromSelection(state, ids.slice(1)), 'one whole linked block');
    refused(() => fromSelection(state, state.order), 'one whole linked block');
  });

  test('block library: loose patches form one block without moving the source or retaining unrelated records', () => {
    const source = fx.v2(fx.nine(4, 6)), before = JSON.stringify(source);
    const entry = fromSelection(source, ['n1', 'n2'], 'Pair');
    assert.deepEqual([entry.width, entry.height, entry.clipboard.pieces.length], [6, 3, 2]);
    assert.deepEqual(entry.clipboard.pieces.map((p) => [p.x, p.y]), [[1.5, 1.5], [4.5, 1.5]]);
    entry.clipboard.shapes[0].params.size = 20;
    entry.clipboard.fabrics[0].name = 'Other';
    assert.equal(JSON.stringify(source), before);
    const [whole] = fromFile(Q.store.exportProjectFile(source));
    assert.deepEqual([whole.width, whole.height, whole.clipboard.pieces.length], [9, 9, 9]);
    refused(() => fromSelection(source, []), 'Select');
    refused(() => fromSelection(source, ['n1', 'missing']), 'Select');
    refused(() => fromSelection(source, ['n1'], 'x'.repeat(61)), '60');
  });

  test('block library: damaged blocks refuse the entire file before any project change', () => {
    const before = Q.store.exportProjectFile();
    refused(() => fromFile('{}'), 'not a Quilt Designer project');
    refused(() => fromFile(fx.linkedFile((file) => { file.blocks[0].parts[1].shapeId = 'gone'; })), 'repairs');
    refused(() => fromFile(fx.linkedFile((file) => { file.blocks[0].parts[1].fabricId = 'gone'; })), 'fabric gone');
    refused(() => fromFile(fx.linkedFile((file) => { file.blocks.push({ ...file.blocks[0], id: 'unused' }); })), 'repairs');
    assert.equal(Q.store.exportProjectFile(), before);
  });

  test('block library: pieces unlinked inside a grid can be saved independently of the other cells', () => {
    const state = fx.viewFile(JSON.parse(fx.linkedFile()));
    const ids = state.pieces.filter((p) => p.origin.cell === 4).map((p) => p.id);
    const freed = fx.applied(state, Q.quiltEdits.unlinkPieces(state, ids, Q.store.uid));
    const saved = fromSelection(freed, ids, 'Only this one');
    assert.deepEqual([saved.width, saved.height, saved.clipboard.pieces.length], [9, 9, 9]);
    assert.deepEqual(saved.clipboard.pieces.map((p) => [p.x, p.y]), fx.nine().pieces.map((p) => [p.x, p.y]));
    assert.equal(freed.pieces.filter((p) => p.block).length, 99);
  });

  test('block library: a definition survives when its grid has only unlinked cells', () => {
    const state = fx.viewFile(JSON.parse(fx.linkedFile()));
    const freed = fx.applied(state, Q.blocks.unlink(state, state.order));
    assert.ok(freed.pieces.every((p) => !p.block));
    const [entry] = fromFile(Q.store.exportProjectFile(freed));
    assert.deepEqual(entry.clipboard.blocks, state.blocks);
    assert.ok(Q.blocks.isIntact(state.blocks[0], entry.clipboard.pieces));
    assert.deepEqual(fromFile(toFile(entry))[0].clipboard, entry.clipboard);
  });
})();
