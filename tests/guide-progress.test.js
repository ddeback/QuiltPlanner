/* Saved cutting progress across edits and settings. */
(function () {
  'use strict';
  const {
    CP, square4, inFabric, patches, items, domOf, textOf, navyQuilt, rightTriangles,
    rightTriangle, pageOf, bindingRows, inStore, openWithPicture, nextFrame,
  } = fx.guide;


  // Ticks on the cutting guide (B3)
  // firstRow(state) the guide's first row and keyOf(state) its key; squaresIn(fabricId, shape, quilt) ten pieces of shape in one fabric (none
  // when fabricId is null), laid out as navyQuilt's; rightTriangles(o) three 4 × 3 right triangles (a template with two hands) in Navy, each
  // with the piece fields o; items(html) the rows of a page; ticksOf(html) each row's tick box as [data-row, checked]; progressOf(html) the
  // progress line's text, or null, and its Clear ticks buttons; tickRow(page, n, checked) ticks or unticks the nth tick box of an open guide.
  const firstRow = (st) => CP.build(st).fabrics[0].rows[0];
  const keyOf = (st) => firstRow(st).key;
  const squaresIn = (fabricId, shape = square4, quilt = {}) => fx.state({ shapes: [shape], fabrics: fabricId ? [fx.fabric('Navy', fabricId)] : [],
    pieces: inFabric(fabricId, patches(shape, 10)), quilt: { width: 60, height: 60, fabricWidth: 42, ...quilt } });
  const ticksOf = (html) => items(html).map((li) => { const box = li.querySelector('input.cg-tick'); return box && [box.dataset.row, box.checked]; });
  const progressOf = (html) => { const line = domOf(html).querySelector('.cg-progress');
    return line && [textOf(line.querySelector('p')), [...line.querySelectorAll('button')].map((b) => [b.type, b.className, b.dataset.action, textOf(b)])]; };
  const CLEAR_TICKS = ['button', 'link-btn', 'clear-ticks', 'Clear ticks'];
  const tickRow = (page, n, checked) => { const box = page.querySelectorAll('#cutting-page input.cg-tick')[n];
    box.checked = checked; box.dispatchEvent(new Event('change', { bubbles: true })); return box; };

  test('ticks: a row\'s key names its fabric, cut, hand and seam', () => {
    const g = CP.build(navyQuilt()), row = g.fabrics[0].rows[0], key = CP.rowKey(row, g.settings);
    assert.equal(row.key, key, 'build gives each row its key');
    assert.ok(key.length < 200 && key.includes('|'), key);
    assert.equal(keyOf(squaresIn('f1')), key, 'the same cut in the same fabric');
    for (const [what, st] of [['another fabric', squaresIn('f2')], ['no fabric', squaresIn(null)], ['another cut', squaresIn('f1', fx.shape('square', { size: 5 }))],
      ['another seam', squaresIn('f1', square4, { seamAllowance: 0.5 })]]) assert.ok(keyOf(st) !== key, what);
    assert.ok(CP.rowKey({ ...row, hand: true }, g.settings) !== key, 'the other hand');
    assert.equal(keyOf(squaresIn('f1', square4, { fabricWidth: 40, wastePercent: 20, copies: 2 })), key, 'the other settings leave it');
    // Erase only arithmetic noise in calculated widths, not visible trim differences.
    const par = fx.shape('parallelogram', { w: 4.5, h: 2, slant: 2 }), parRow = firstRow(squaresIn('f1', par));
    assert.ok(parRow.key.includes(String(Q.measurements.keySide(parRow.recipe.cutW))));
    const recalc = { ...parRow.recipe, cutW: parRow.recipe.cutW + 1e-14 };
    assert.equal(CP.rowKey({ ...parRow, recipe: recalc }, g.settings), parRow.key);
  });
  test('ticks: a newly fixed print axis requires a fresh mark for the same rectangle', () => {
    const single = Q.blockLibrary.stateOf(fx.sampleBlocks().find(b => b.slug === 'rail-fence'));
    const [{ id }] = single.layout.centre.grids;
    const state = Q.editCore.preview(single, Q.blocks.changeBlocks(single, id, { across: 13, down: 1 }, Q.store.uid));
    const row = firstRow(state);
    const quilt = { ...state.quilt, cutDone: { [row.key]: row.tick.count } };
    const fabrics = state.fabrics.map(f => f.id === row.fabricId ? { ...f, directional: true } : f);
    const fixed = firstRow({ ...state, quilt, fabrics });
    assert.deepEqual([row.stripHeight, fixed.stripHeight], [6.5, 2.5]);
    assert.equal(fixed.tick.count, row.tick.count);
    assert.ok(!fixed.tick.ticked && fixed.key !== row.key);
    assert.ok(firstRow({ ...state, quilt }).tick.ticked);
  });
  test('ticks: an old rounded mark never certifies a new trim exactly on a thousandth', () => {
    const old = 'f1|rect|square|||4.125x4.125|3.531|plain|trim|4.031|0.25';
    const build = key => firstRow(squaresIn('f1', fx.shape('square', { size: 3.531 }), { cutDone: { [key]: 10 } }));
    const next = build(old);
    assert.equal(Q.geo.round(next.recipe.trimTo[0]), 4.031);
    assert.equal(next.tick.saved, null);
    assert.ok(build(next.key).tick.ticked);
  });
  test('ticks: directional trim fixes the print axis even with a square blank', () => {
    const shape = fx.shape('rectangle', { w: 3.6, h: 3.52 });
    const fabric = fx.fabric('Print', 'a');
    const state = fx.state({ shapes: [shape], pieces: [fx.at(shape, 0, 0, { fabricId: 'a' })],
      fabrics: [fabric], quilt: { width: 3.6, height: 3.52 } });
    const row = firstRow(state);
    assert.deepEqual([row.recipe.cutW, row.recipe.cutH, row.recipe.trimTo], [4.125, 4.125, [4.1, 4.02]]);
    const quilt = { ...state.quilt, cutDone: { [row.key]: 1 } };
    assert.ok(firstRow({ ...state, quilt }).tick.ticked);
    assert.ok(!firstRow({ ...state, quilt, fabrics: [{ ...fabric, directional: true }] }).tick.ticked);
  });
  test('ticks: the 44 inch sampler remembers only the marked border segments after reopening', () => {
    const state = fx.framedSampler(false), guide = CP.build(state);
    const border = g => g.fabrics.flatMap(f => f.rows).find(r => r.recipe?.cutW === 44.5);
    const row = border(guide);
    assert.deepEqual([row.width, row.strips, row.join], [40, 3, { fullStrips: 1, endPiece: 5, pieces: 2 }]);
    const old = row.fabricId + '|rect|rectangle|||44.5x4.5|44x4|plain|0.25';
    const saved = CP.cutDoneAfter(state, guide, { key: row.key, count: 2 });
    assert.ok(saved.ok);
    state.quilt.cutDone = saved.cutDone;
    const reopened = fx.viewFile(JSON.parse(Q.store.exportProjectFile(state)));
    const at = (fabricWidth, changes) => border(CP.build({ ...reopened, quilt: { ...reopened.quilt, fabricWidth, ...changes } }));
    const whole = at(45), shorter = at(22);
    assert.deepEqual([whole.join, whole.strips, whole.tick.saved], [null, 2, null]);
    assert.deepEqual([shorter.join, shorter.strips, shorter.tick.saved],
      [{ fullStrips: 2, endPiece: 1.5, pieces: 3 }, 5, null]);
    assert.equal(at(41).tick.saved, null, 'the same number of strips but different lengths');
    assert.equal(at(50).key, whole.key, 'one continuous piece at either width');
    assert.ok(at(40, { wastePercent: 30 }).tick.ticked);
    assert.deepEqual(at(40, { copies: 2 }).tick, { count: 4, saved: 2, ticked: false });
    for (const width of [40, 45]) assert.equal(at(width, { cutDone: { [old]: 2 } }).tick.saved, null);
  });
  test('ticks: equal measured cuts ignore spare fabric width but keep the join and trim instructions', () => {
    const shape = fx.shape('rectangle', { w: 40, h: 2 });
    const row = firstRow(squaresIn('f1', shape, { fabricWidth: 40 }));
    assert.deepEqual(row.join, { fullStrips: 0, endPiece: 20.5, pieces: 2 });
    assert.equal(firstRow(squaresIn('f1', shape, { fabricWidth: 39.75 })).key, row.key);
    const settings = Q.cutPlan.settings({ fabricWidth: 20 });
    const joined = Q.yardage.joinLayout(40, 9, 1, settings, { mitred: true, diagonal: true });
    const key = changes => CP.rowKey({ ...row, width: 20, join: { ...joined.join, ...changes } }, settings);
    assert.deepEqual(joined.join.middle, [{ count: 1, length: 18 }]);
    for (const change of [{ diagonal: false }, { trim: 'both' }, { middle: [{ count: 1, length: 17.875 }] }])
      assert.ok(key(change) !== key({}));
  });
  test('ticks: long directional cuts distinguish two precise trims within the saved key limit', () => {
    const id = 'f'.repeat(64), shapes = [123.275, 123.2751].map(w => fx.shape('rectangle', { w, h: 12.345 }));
    const state = fx.design(fx.state({ shapes, fabrics: [{ ...fx.fabric('Print', id), directional: true }],
      pieces: shapes.map((shape, i) => fx.at(shape, 0, 15 * i, { fabricId: id })),
      quilt: { width: 125, height: 30, seamAllowance: 0.375 } }));
    // Near the length limit a different trim still identifies different work.
    for (const fabricWidth of [20.123456789012, 20.123456789012344]) {
      state.quilt.fabricWidth = fabricWidth;
      const guide = CP.build(state), [first, second] = guide.fabrics[0].rows;
      assert.ok(first.join && second.join && first.key !== second.key && !second.key.endsWith('#2'));
      for (const row of [first, second]) {
        assert.equal(row.tick.saved, null);
        assert.ok(row.key.length <= Q.cutPlan.tickRules.maxKeyLength);
        const saved = CP.cutDoneAfter(state, guide, { key: row.key, count: 1 });
        assert.ok(saved.ok);
        state.quilt.cutDone = saved.cutDone;
      }
      const reopened = fx.viewFile(JSON.parse(Q.store.exportProjectFile(state)));
      assert.equal(CP.build(reopened).ticks.ticked, 2);
    }
  });
  test('ticks: only arithmetic noise in calculated dimensions shares a key', () => {
    const g = CP.build(navyQuilt()), row = g.fabrics[0].rows[0];
    const sized = (d) => CP.rowKey({ ...row, recipe: { ...row.recipe, key: 'another key', cutW: row.recipe.cutW + d, cutH: row.recipe.cutH - d,
      finished: row.recipe.finished.map((x) => x + d) } }, g.settings);
    assert.equal(sized(6e-16), row.key);
    assert.ok(sized(0.0004) !== row.key, 'a visible fourth decimal');
    assert.ok(sized(0.002) !== row.key, 'two thousandths apart');
  });
  test('ticks: a template\'s key is short whatever its outline and name, and changes with the seam', () => {
    const outline = fx.many(80, (i) => { const a = (i / 80) * 2 * Math.PI, r = 3 + (i % 3) * 0.37 + (i % 7) * 0.11; return [r * Math.cos(a), r * Math.sin(a)]; });
    const blob = fx.custom(outline, 'x'.repeat(300)), id = 'f'.repeat(64);
    const st = (quilt = {}) => fx.state({ shapes: [blob], fabrics: [fx.fabric('Navy', id)], pieces: [fx.piece(blob, { fabricId: id })], quilt: { width: 60, height: 60, ...quilt } });
    const row = firstRow(st());
    assert.deepEqual([row.recipe.kind, row.recipe.key.length > 200], ['template', true], 'the outline alone is longer than a key may be');
    assert.ok(row.key.length < 200 && !row.key.includes('xxx'), row.key);
    assert.ok(/\|tpl\|[0-9a-f]{8}\|/.test(row.key), row.key);
    assert.ok(keyOf(st({ seamAllowance: 0.5 })) !== row.key, 'the seam');
  });
  test('ticks: renaming a template\'s shape keeps its key', () => {
    const row = firstRow(rightTriangles());
    assert.deepEqual([row.recipe.kind, typeof row.key], ['template', 'string']);
    assert.equal(keyOf(rightTriangles({}, { ...rightTriangle, name: 'Corner' })), row.key);
  });
  test('ticks: mirroring every piece of a template changes its key', () => {
    const plain = firstRow(rightTriangles()), mirrored = firstRow(rightTriangles({ flipX: -1 }));
    assert.deepEqual([plain.reversed, mirrored.reversed], [false, false], 'neither is the quilt\'s second hand');
    assert.ok(plain.key !== mirrored.key);
  });
  const notched = () => fx.custom([[2, 0], [4, 0], [4, 4], [2.5, 4], [2, 3], [1.5, 4], [0, 4], [0, 2]]);
  test('ticks: a new grain across the same blank clears the guide and print marks after reopening', () => {
    const state = fx.design(fx.oneShape(notched(), 1, { x: 5, y: 4, rotation: 15 }));
    const guide = CP.build(state), [row] = guide.fabrics[0].rows;
    state.quilt.cutDone = CP.cutDoneAfter(state, guide, { key: row.key, count: 1 }).cutDone;
    const reopen = st => fx.viewFile(JSON.parse(Q.store.exportProjectFile(st)));
    const rotate = (st, by) => reopen(fx.applied(st, Q.quiltEdits.rotate(st, [st.pieces[0].id], by)));
    const marked = reopen(state), turned = rotate(marked, 60);
    const check = (st, angle, ticked) => {
      const g = CP.build(st), [cut] = g.fabrics[0].rows;
      assert.deepEqual([cut.recipe.cutW, cut.recipe.cutH, cut.recipe.drawing.grain.angle], [5.625, 5, angle]);
      assert.deepEqual(ticksOf(pageOf(st)), [[cut.key, ticked]]);
      const print = CP.guideHtml(g, st, () => '', { print: true });
      assert.equal(textOf(items(print)[0].querySelector('.cg-tick')), ticked ? '✓' : '');
    };
    check(marked, 15, true);
    check(turned, 75, false);
    assert.deepEqual(CP.build(turned).ticks, { rows: 1, ticked: 0, matched: 0, total: 1 });
    check(rotate(turned, -60), 15, true);
    check(rotate(marked, 90), 15, true);
  });
  test('ticks: a second fabric can remove the shared grain without changing either blank or count', () => {
    const shape = notched(), fabrics = [fx.fabric('Cream', 'A'), fx.fabric('Navy', 'B')];
    const pieces = fabrics.map(f => fx.piece(shape, { fabricId: f.id }));
    const state = fx.state({ shapes: [shape], fabrics, pieces }), row = firstRow(state);
    state.quilt.cutDone = { [row.key]: 1 };
    const withPeer = rotation => firstRow({ ...state, pieces: [pieces[0], { ...pieces[1], rotation }] });
    const mixed = withPeer(30);
    assert.deepEqual([row.recipe.drawing.grain.angle, mixed.recipe.drawing.grain], [0, { none: 'angles' }]);
    assert.deepEqual([mixed.recipe.cutW, mixed.recipe.cutH, mixed.count], [row.recipe.cutW, row.recipe.cutH, row.count]);
    assert.equal(mixed.tick.saved, null);
    assert.ok(withPeer(90).tick.ticked);
  });
  test('ticks: changing which hand supplies the paper drawing preserves each cut on grain', () => {
    const shape = notched(), fabrics = [fx.fabric('Cream', 'A'), fx.fabric('Navy', 'B')];
    const pair = angle => [fx.piece(shape, { fabricId: 'A', rotation: angle }),
      fx.piece(shape, { fabricId: 'B', rotation: 90 - angle, flipX: -1 })];
    const state = fx.state({ shapes: [shape], fabrics, pieces: pair(15) });
    const rows = pieces => CP.build({ ...state, pieces }).fabrics.map(f => f.rows[0]);
    state.quilt.cutDone = Object.fromEntries(rows(state.pieces).map(r => [r.key, 1]));
    const swapped = rows(state.pieces.slice().reverse());
    assert.deepEqual(swapped.map(r => [r.recipe.drawing.grain.angle, r.reversed, r.tick.ticked]),
      [[75, true, true], [75, false, true]]);
    assert.deepEqual(rows(pair(75)).map(r => r.tick.ticked), [false, false]);
  });
  test('ticks: a repeated key gets #2', () => {
    // Distinct source rows can still represent the same physical cut.
    const rows = Q.cutPlan.rows;
    Q.cutPlan.rows = (st, settings) => { const made = rows(st, settings), [row] = made.rows;
      const twin = (n) => ({ ...row, pieceIds: row.pieceIds.slice(n, n + 1), count: 1, recipe: { ...row.recipe, key: row.recipe.key + '|' + n, cutW: row.recipe.cutW + n * 1e-14 } });
      return { ...made, rows: [row, twin(1), twin(2)] }; };
    try {
      const g = CP.build(navyQuilt()), keys = g.fabrics[0].rows.map((r) => r.key);
      assert.deepEqual(keys, [keys[0], keys[0] + '#2', keys[0] + '#3']);
      assert.equal(CP.rowKey(g.fabrics[0].rows[2], g.settings), keys[0], 'rowKey gives the key before any #2');
    } finally { Q.cutPlan.rows = rows; }
  });
  test('ticks: the tick box carries the key and the li does not', () => {
    const st = navyQuilt({ bindingFabricId: 'f1' }), g = CP.build(st), html = pageOf(st);
    const boxes = items(html).map((li) => { const box = li.querySelector('input');
      return [li.hasAttribute('data-row'), li.firstElementChild === box, box.type, box.className, box.dataset.row, box.getAttribute('aria-label')]; });
    assert.deepEqual(boxes, g.fabrics[0].rows.map((row) => [false, true, 'checkbox', 'cg-tick', row.key, 'A Navy. ' + CP.rowText(row, g.settings).main]));
    assert.equal(g.fabrics[0].rows.length, 2, 'the squares and the binding');
  });
  test('ticks: a ticked row shows ticked', () => {
    const key = keyOf(navyQuilt()), st = navyQuilt({ bindingFabricId: 'f1', cutDone: { [key]: 10 } });
    assert.deepEqual(ticksOf(pageOf(st)).map(([, checked]) => checked), [true, false]);
    assert.ok(!items(pageOf(st))[0].textContent.includes('count changed'));
  });
  test('ticks: a changed count unticks the row and says what it was', () => {
    const key = keyOf(navyQuilt()), html = pageOf(navyQuilt({ bindingFabricId: 'f1', cutDone: { [key]: 16 } }));
    assert.deepEqual(ticksOf(html).map(([, checked]) => checked), [false, false]);
    const details = items(html).map((li) => textOf(li.querySelector('.cg-detail')));
    assert.ok(details[0].endsWith('(count changed: was 16)'), details[0]);
    assert.ok(!details[1].includes('count changed'), details[1]);
  });
  test('ticks: a changed row\'s tick box is described by its detail, whose id comes from the row\'s place, never its key', () => {
    const key = keyOf(navyQuilt()), st = navyQuilt({ bindingFabricId: 'f1', cutDone: { [key]: 16 } }), html = pageOf(st);
    const [changed, plain] = items(html), box = changed.querySelector('input'), detail = changed.querySelector('.cg-detail');
    assert.ok(detail.id && box.getAttribute('aria-describedby') === detail.id, `${box.getAttribute('aria-describedby')} / ${detail.id}`);
    assert.equal(detail.id, 'cg-was-0-0', 'the first fabric\'s first row');
    assert.equal(domOf(html).querySelectorAll(`[id="${detail.id}"]`).length, 1, 'one element has the id');
    assert.deepEqual([plain.querySelector('input').hasAttribute('aria-describedby'), plain.querySelector('.cg-detail').hasAttribute('id')], [false, false], 'a row whose count is unchanged');
    const print = CP.guideHtml(CP.build(st), st, () => '', { print: true });
    assert.equal(domOf(print).querySelectorAll('.cg-detail[id]').length, 0, 'paper has no box to describe, so its details have no id');
  });
  test('ticks: the binding row\'s tick follows its strips', () => {
    const st = (quilt) => navyQuilt({ bindingFabricId: 'f1', ...quilt }), binding = CP.build(st()).fabrics[0].rows[1];
    assert.deepEqual([binding.binding, binding.strips, binding.count], [true, 7, 1], 'the quilt as the test means it');
    assert.deepEqual(ticksOf(pageOf(st({ cutDone: { [binding.key]: 7 } })))[1], [binding.key, true]);
    const once = items(pageOf(st({ cutDone: { [binding.key]: 1 } })))[1];
    assert.deepEqual([once.querySelector('input').checked, textOf(once.querySelector('.cg-detail')).endsWith('(count changed: was 1)')], [false, true]);
    assert.ok(CP.build(st({ bindingStripWidth: 2.25 })).fabrics[0].rows[1].key !== binding.key, 'the strip width');
    assert.ok(CP.build(st({ seamAllowance: 0.5 })).fabrics[0].rows[1].key !== binding.key, 'the seam');
  });
  test('ticks: five straight binding strips of a different length need a new mark', () => {
    const state = fx.sampleFile('pinwheel');
    state.quilt.bindingFabricId = state.fabrics[0].id;
    const guide = CP.build(state), [first] = bindingRows(guide);
    assert.deepEqual([first.strips, first.width], [5, 40]);
    state.quilt.cutDone = CP.cutDoneAfter(state, guide, { key: first.key, count: 5 }).cutDone;
    const wider = Q.editCore.preview(state, Q.resizeDesign.resize(state, 55));
    wider.quilt.fabricWidth = 50;
    const reopened = fx.viewFile(JSON.parse(Q.store.exportProjectFile(wider)));
    const [next] = bindingRows(CP.build(reopened));
    assert.deepEqual([next.strips, next.width, next.tick.ticked], [5, 50, false]);
    const restored = Q.editCore.preview(reopened, Q.resizeDesign.resize(reopened, 40));
    restored.quilt.fabricWidth = 40;
    assert.ok(bindingRows(CP.build(restored))[0].tick.ticked, 'the original length is still marked');
  });
  test('ticks: a fat-quarter binding keeps the same usable length when yardage width changes', () => {
    const state = fx.sampleFile('pinwheel');
    state.quilt.bindingFabricId = state.fabrics[0].id;
    state.fabrics[0].boughtAs = 'fatQuarter';
    const [first] = bindingRows(CP.build(state));
    state.quilt.fabricWidth = 50;
    const [next] = bindingRows(CP.build(state));
    assert.deepEqual([first.width, next.width, next.key], [20, 20, first.key]);
  });
  test('ticks: the progress line counts ticked rows', () => {
    assert.deepEqual(progressOf(pageOf(navyQuilt())), ['0 of 1 row cut', []]);
    const key = keyOf(navyQuilt()), html = pageOf(navyQuilt({ bindingFabricId: 'f1', cutDone: { [key]: 10 } }));
    assert.deepEqual(progressOf(html), ['1 of 2 rows cut', [CLEAR_TICKS]]);
    const line = domOf(html).querySelector('.cg-progress');
    assert.ok(line.nextElementSibling.matches('section.cg-fabric') && !line.previousElementSibling.matches('section.cg-fabric'), 'above the first fabric section');
  });
  test('ticks: Clear ticks shows while a changed row remains', () => {
    const key = keyOf(navyQuilt()), clear = (cutDone) => progressOf(pageOf(navyQuilt({ cutDone })))[1];
    assert.deepEqual(clear({ [key]: 16 }), [CLEAR_TICKS], 'a changed row');
    assert.deepEqual(clear({ [key]: 10 }), [CLEAR_TICKS], 'a ticked row');
    assert.deepEqual(clear({ 'gone|row': 3 }), [], 'only a tick no row has');
  });
  test('ticks: Clear ticks asks first, counting the rows it matches', () => {
    const key = keyOf(navyQuilt()), binding = CP.build(navyQuilt({ bindingFabricId: 'f1' })).fabrics[0].rows[1].key;
    const question = (cutDone) => CP.clearTicksQuestion(CP.build(navyQuilt({ bindingFabricId: 'f1', cutDone })));
    assert.equal(question({ [key]: 10, [binding]: 3, 'gone|row': 2 }),
      'Clear 2 of 3 saved ticks in this guide? This includes 1 row with a changed count. Rows outside this guide keep their ticks.');
    assert.equal(question({ [key]: 16 }), 'Clear 1 saved tick in this guide? This includes 1 row with a changed count.');
  });
  test('ticks: clearing Cream A1 on Tumbling Cubes preserves A1 from other triangle methods', () => {
    const cubes = Q.squareCubes.example(Q.squareCubes.blocks()[0]);
    const method = (triangles, triangleSquares = 'twoAtATime', cutDone) =>
      ({ ...cubes, quilt: { ...cubes.quilt, sewing: { triangles, triangleSquares }, cutDone } });
    const cut = firstRow(method('cut')), two = firstRow(method('sew')), eight = firstRow(method('sew', 'eightAtATime'));
    assert.deepEqual([cut.tick.count, two.tick.count, eight.tick.count], [216, 108, 28]);
    const kept = { [cut.key]: 216, [eight.key]: 28, 'unknown|row': 7 };
    const st = method('sew', 'twoAtATime', { [two.key]: 108, ...kept });
    const guide = CP.build(st);
    assert.deepEqual(guide.ticks, { rows: 5, ticked: 1, matched: 1, total: 4 });
    const change = CP.cutDoneAfter(st, guide, { clearVisible: true });
    assert.deepEqual(change, { ok: true, cutDone: kept });
    assert.equal(firstRow(method('sew', 'twoAtATime', change.cutDone)).tick.saved, null);
    assert.ok(firstRow(method('sew', 'eightAtATime', change.cutDone)).tick.ticked);
    assert.ok(firstRow(method('cut', 'twoAtATime', change.cutDone)).tick.ticked);
  });
  test('ticks: Clear ticks, on OK, clears them and puts the focus on the first tick box; Cancel keeps them', () => {
    const key = keyOf(navyQuilt()), confirm = Q.ui.confirm, asked = [];
    let answer = false;
    Q.ui.confirm = (...args) => { asked.push(args); return Promise.resolve(answer); };
    return inStore(navyQuilt({ cutDone: { [key]: 10 } }), () => openWithPicture(new Promise(() => {}), 'blob:none', async ({ page }) => {
      const clear = () => page.querySelector('#cutting-page [data-action="clear-ticks"]');
      clear().focus();
      clear().click();
      await nextFrame();
      assert.deepEqual([asked, Q.store.state.quilt.cutDone], [[['Clear 1 saved tick in this guide?', 'Clear ticks', true]], { [key]: 10 }], 'Cancel');
      answer = true;
      clear().click();
      await nextFrame();
      assert.deepEqual([Object.prototype.hasOwnProperty.call(Q.store.state.quilt, 'cutDone'), clear()], [false, null], 'OK clears them');
      assert.equal(document.activeElement, page.querySelector('#cutting-page input.cg-tick'), 'the first tick box has the focus');
    })).finally(() => { Q.ui.confirm = confirm; });
  });
  test('ticks: Clear ticks counts the ticks the quilt has now, though a redraw is still waiting', () => {
    const key = keyOf(navyQuilt()), binding = CP.build(navyQuilt({ bindingFabricId: 'f1' })).fabrics[0].rows[1].key, confirm = Q.ui.confirm, asked = [];
    Q.ui.confirm = (question) => { asked.push(question); return Promise.resolve(false); };
    return inStore(navyQuilt({ bindingFabricId: 'f1', cutDone: { [key]: 10 } }), () => openWithPicture(new Promise(() => {}), 'blob:none', async ({ page }) => {
      Q.store.setGuideState({ cutDone: { [key]: 10, [binding]: 7 } });
      page.querySelector('#cutting-page [data-action="clear-ticks"]').click();
      await nextFrame();
      assert.deepEqual(asked, ['Clear 2 saved ticks in this guide?']);
    })).finally(() => { Q.ui.confirm = confirm; });
  });
  test('ticks: Undo clear restores a changed count and expires on the next tick', () => {
    const key = keyOf(navyQuilt()), cutDone = { [key]: 16, 'gone|row': 8 }, confirm = Q.ui.confirm;
    Q.ui.confirm = () => Promise.resolve(true);
    return inStore(navyQuilt({ cutDone }), () => openWithPicture(new Promise(() => {}), 'blob:none', async ({ page }) => {
      const clear = () => page.querySelector('#cutting-page [data-action="clear-ticks"]').click();
      const undo = () => page.querySelector('#cutting-page [data-action="undo-clear"]');
      clear();
      await nextFrame();
      assert.deepEqual(Q.store.state.quilt.cutDone, { 'gone|row': 8 });
      undo().click();
      await nextFrame();
      assert.deepEqual(Q.store.state.quilt.cutDone, cutDone);
      assert.ok(page.querySelector('#cutting-page .cg-detail').textContent.includes('count changed: was 16'));
      assert.equal(undo(), null);
      clear();
      await nextFrame();
      tickRow(page, 0, true);
      await nextFrame();
      assert.equal(undo(), null);
      assert.deepEqual(Q.store.state.quilt.cutDone, { [key]: 10, 'gone|row': 8 });
    })).finally(() => { Q.ui.confirm = confirm; });
  });
  test('ticks: a seam allowance changed and changed back keeps the other ticks', () => inStore(navyQuilt(), () => openWithPicture(new Promise(() => {}), 'blob:none', async ({ page }) => {
    const seam = async (seamAllowance) => { Q.store.setCuttingSettings({ seamAllowance }); await nextFrame(); };
    const quarter = tickRow(page, 0, true).dataset.row;
    assert.deepEqual(Q.store.state.quilt.cutDone, { [quarter]: 10 }, 'a tick saves the row\'s count');
    await seam(0.5);
    const box = page.querySelector('#cutting-page input.cg-tick'), half = box.dataset.row;
    assert.deepEqual([box.checked, half !== quarter], [false, true], 'at ½″ the row is another cut');
    tickRow(page, 0, true);
    await seam(0.25);
    const back = page.querySelector('#cutting-page input.cg-tick');
    assert.deepEqual([back.dataset.row, back.checked, Q.store.state.quilt.cutDone],
      [quarter, true, { [quarter]: 10, [half]: 10 }], 'back at ¼″ the tick is there, and the ½″ one is kept');
    tickRow(page, 0, false);
    assert.deepEqual(Q.store.state.quilt.cutDone, { [half]: 10 }, 'unticking removes the row\'s tick alone');
  })));
  test('ticks: only counts and keys that survive a project reopen can be saved', () => {
    const state = navyQuilt(), guide = CP.build(state), key = guide.fabrics[0].rows[0].key;
    const save = (count, id = key) => CP.cutDoneAfter(state, guide, { key: id, count });
    assert.deepEqual(save(1000000), { ok: true, cutDone: { [key]: 1000000 } });
    const written = save(1000000).cutDone;
    assert.deepEqual(Q.recordChecks.repairQuilt({ cutDone: written }, {}).cutDone, written);
    const over = save(71 * 71 * 200);
    assert.ok(!over.ok && over.message.includes('1,000,000') && over.message.includes('Make'));
    for (const count of [0, -1, 1.5, 1000001]) assert.ok(!save(count).ok);
    assert.ok(!save(10, key + 'x'.repeat(200)).ok);
    assert.ok(!save(10, 'invalid').ok);
  });
  test('ticks: a tick written past 2,000 first drops ticks no row has now, in saved order', () => {
    const gone = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => ['gone|' + i, 1]));
    const write = (cutDone, count = 10) => { const st = navyQuilt({ cutDone }), g = CP.build(st); return CP.cutDoneAfter(st, g, { key: g.fabrics[0].rows[0].key, count }); };
    const key = keyOf(navyQuilt());
    const fits = write(gone(1999));
    assert.deepEqual([fits.ok, Object.keys(fits.cutDone).length, fits.cutDone['gone|0'], fits.cutDone[key]], [true, 2000, 1, 10], 'nothing dropped while it fits');
    const past = write(gone(2000));
    assert.deepEqual([past.ok, Object.keys(past.cutDone).length, 'gone|0' in past.cutDone, past.cutDone['gone|1'], past.cutDone[key]], [true, 2000, false, 1, 10]);
    assert.deepEqual(write({ [key]: 10, 'gone|0': 1 }, null), { ok: true, cutDone: { 'gone|0': 1 } }, 'an untick');
    const rows = Object.keys(gone(2000)).map((k) => ({ key: k }));
    assert.deepEqual(CP.cutDoneAfter(navyQuilt({ cutDone: gone(2000) }), { fabrics: [{ rows }] }, { key, count: 10 }),
      { ok: false, message: 'Ticks are kept for up to 2,000 rows' }, 'every place taken by a row the guide has');
  });
  test('ticks: print shows a ✓ in a ticked box', () => {
    const key = keyOf(navyQuilt()), print = (st) => CP.guideHtml(CP.build(st), st, () => '', { print: true });
    const html = print(navyQuilt({ bindingFabricId: 'f1', cutDone: { [key]: 10 } }));
    assert.deepEqual(items(html).map((li) => li.firstElementChild.outerHTML), ['<span class="cg-tick">✓</span>', '<span class="cg-tick"></span>']);
    assert.deepEqual([domOf(html).querySelectorAll('input, button').length, progressOf(html)], [0, ['1 of 2 rows cut', []]], 'no box or button, and the count');
    assert.equal(progressOf(print(navyQuilt())), null, 'no count on paper while nothing is ticked');
  });
})();
