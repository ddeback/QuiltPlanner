/* Binding, finishing supplies, on hand and to buy. */
(function () {
  'use strict';
  const {
    navyQuilt, CP, pageOf, packQuilt, squares, bindingRows, NOT_ON_THE_BIAS, sections, rowMains,
    count, square4, inFabric, patches, domOf, textOf, toBuyLines, yd, fabricRows, inStore,
    openWithPicture, nextFrame, closeDialog,
  } = fx.guide;

  const supplyRow = (html, name) => html.split('<tr').find((r) => r.includes('<td>' + name)).split('</tr>')[0];
  const JOINED = ', joined into one length with diagonal seams (the seams are allowed for)';
  test('guide: the 48″ top, backing and separate binding each show their own allowances on screen and paper', () => {
    for (const bindingGrain of ['straight', 'bias']) {
      const state = navyQuilt({ width: 48, height: 48, fabricWidth: 40, bindingGrain });
      const guide = CP.build(state);
      for (const print of [false, true]) {
        const html = CP.guideHtml(guide, state, () => '', { print });
        const figures = (row) => [...row.matchAll(/<td class="num">([^<]*)<\/td>/g)].map((match) => match[1]);
        const backing = supplyRow(html, 'Backing'), binding = supplyRow(html, 'Binding');
        assert.deepEqual(figures(backing), ['112″', '3¼ yd']);
        assert.ok(backing.includes('4″ extra each side') && backing.includes('¼ yd steps'));
        assert.ok(binding.includes('Add 2″ for squaring') && binding.includes('⅛ yd steps'));
        if (bindingGrain === 'straight') assert.deepEqual(figures(binding), ['15″', '½ yd']);
        else assert.equal(figures(binding)[0], Q.cutPlan.formatInches(guide.finishing.binding.lengthUsed));
      }
    }
    assert.ok(!pageOf(navyQuilt({ bindingFabricId: 'f1' })).includes('Add 2″ for squaring'));
    assert.ok(!pageOf(packQuilt()).includes('For top fabrics by the yard'));
  });
  test('guide: a chosen binding fabric\'s amount includes the binding', () => {
    const g = CP.build(navyQuilt({ bindingFabricId: 'f1' })), navy = g.fabrics[0], strips = Q.yardage.binding(60, 60, g.settings).strips;
    assert.equal(CP.build(navyQuilt()).fabrics[0].amount.usedInches, 9, 'the pieces alone');
    assert.equal(navy.amount.usedInches, 9 + strips * 2.5);
    assert.deepEqual([g.bindingFabricId, navy.rows.length, navy.rows[1].binding, navy.rows[1].strips], ['f1', 2, true, strips], 'the binding is the last row'); });
  test('guide: the waste is counted once', () => {
    const apart = navyQuilt(), together = navyQuilt({ bindingFabricId: 'f1' });
    assert.equal(CP.build(apart).fabrics[0].amount.value, 0.375);                                   // 9 + 2 = 11; ÷ 36 = 0.31
    assert.ok(supplyRow(pageOf(apart), 'Binding').includes('<td class="num">⅝ yd</td>'));           // 17½ + 2 = 19½; ÷ 36 = 0.54: ⅜ + ⅝ is 1 yd
    assert.equal(CP.build(together).fabrics[0].amount.value, 0.875);                                // 9 + 17½ = 26½, + 2.65 (10%) = 29.15; ÷ 36 = 0.81
    assert.ok(pageOf(together).includes('<td class="num">⅞ yd</td>')); });
  test('guide: a fabric used only for binding adds the waste as any fabric does', () => {
    const st = (quilt) => navyQuilt({ width: 90, height: 90, fabricWidth: 40, wastePercent: 10, ...quilt }, {}, [fx.fabric('Teal', 'f2')]);
    assert.equal(CP.build(st({})).finishing.binding.yards, 0.75);                                    // 10 strips: 25 + 2 = 27; ÷ 36 = 0.75
    const teal = CP.build(st({ bindingFabricId: 'f2' })).fabrics.find((f) => f.fabricId === 'f2');
    assert.deepEqual(teal.amount, { unit: 'yd', value: 0.875, usedInches: 25, atLeast: false }); });  // 25 + 2.5 (10%) = 27.5; ÷ 36 = 0.76
  test('guide: a precut fabric fallen back to the yard takes a yard row and can be chosen', () => {
    const st = navyQuilt({ bindingFabricId: 'f1' }, { boughtAs: 'charm' });
    st.shapes.push(squares[5]); st.pieces.push(fx.at(squares[5], 20, 20, { fabricId: 'f1' }));      // cut 5½″: no charm square holds it
    const g = CP.build(st), binding = bindingRows(g)[0];
    assert.equal(g.fabrics[0].amount.unit, 'yd'); assert.ok(binding, 'a binding row');
    assert.deepEqual([binding.unit, binding.width, binding.fabricId], ['yd', 42, 'f1']);
    assert.deepEqual(CP.bindingOptions(st, g)[1], { value: 'f1', label: 'A Navy', disabled: false }); });
  test('guide: the binding row says diagonal seams and not on the bias', () => {
    const g = CP.build(navyQuilt({ bindingFabricId: 'f1' }));
    assert.deepEqual(CP.rowText(bindingRows(g)[0], g.settings), { main: 'Binding: 7 strips 2½″ × width of fabric' + JOINED, detail: NOT_ON_THE_BIAS });
    const fq = CP.build(navyQuilt({ bindingFabricId: 'f1' }, { boughtAs: 'fatQuarter' }));
    assert.equal(fq.finishing.binding.strips, 15);
    assert.equal(fq.finishing.binding, bindingRows(fq)[0].bindingPlan);
    assert.equal(CP.rowText(bindingRows(fq)[0], fq.settings).main, 'Binding: 15 strips 2½″ × 20″ (the long side of a fat quarter)' + JOINED);
    const [navy] = sections(pageOf(navyQuilt({ bindingFabricId: 'f1' })));
    assert.deepEqual(rowMains(navy).slice(1), ['Binding: 7 strips 2½″ × width of fabric' + JOINED], 'last in its fabric\'s section');
    assert.ok(!navy.includes('cg-outline')); });
  test('guide: one binding strip is not joined', () => {   // a 6″ quilt: 2 × 12 + 12 = 36″, one 40″ strip
    const sq = fx.shape('square', { size: 3 });
    const g = CP.build(fx.state({ shapes: [sq], fabrics: [fx.fabric('Navy', 'f1')], pieces: [fx.at(sq, 0, 0, { fabricId: 'f1' })], quilt: { width: 6, height: 6, bindingFabricId: 'f1' } }));
    assert.deepEqual(CP.rowText(bindingRows(g)[0], g.settings), { main: 'Binding: 1 strip 2½″ × width of fabric', detail: NOT_ON_THE_BIAS }); });
  test('guide: the Binding line says where it is counted', () => {
    const line = supplyRow(pageOf(navyQuilt({ bindingFabricId: 'f1' })), 'Binding');
    assert.ok(line.includes('<small class="cg-note">counted in A Navy; ' + NOT_ON_THE_BIAS + '</small>'), line);
    assert.deepEqual([count(line, '<td'), count(line, '<td class="num"></td>'), count(line, '<td></td>'), count(line, 'cg-box')], [5, 2, 2, 0], 'five columns, all empty');
    const today = supplyRow(pageOf(navyQuilt()), 'Binding');
    assert.ok(today.includes('<small class="cg-note">7 strips 2½″; ' + NOT_ON_THE_BIAS + '. Add 2″ for squaring, then round up in ⅛ yd steps.</small>'), today); });
  test('guide: a chosen fabric later bought as charm squares leaves the Binding line as today, with its amount', () => {
    const st = navyQuilt({ bindingFabricId: 'f1' }, { boughtAs: 'charm' }), g = CP.build(st), line = supplyRow(pageOf(st), 'Binding');
    assert.deepEqual([g.fabrics[0].amount.unit, bindingRows(g).length, g.bindingFabricId], ['charm', 0, null]);
    assert.ok(line.includes('7 strips 2½″; ' + NOT_ON_THE_BIAS), line);
    assert.ok(line.includes('<td class="num">17½″</td>') && line.includes('<td class="num">⅝ yd</td>'), line); assert.equal(count(line, 'cg-box'), 2); });
  test('guide: a fabric used only for binding comes after the quilt\'s fabrics and moves no letter', () => {
    // The default library's solids in their order (js/store.js), with Churn Dash laid on them as the sample picker lays it.
    const solids = [['Cream', '#f3ead8'], ['Blush', '#e9b8b0'], ['Terracotta', '#c8664a'], ['Mustard', '#d9a441'], ['Sage', '#9fb393'],
      ['Teal', '#2f7f86'], ['Navy', '#22344f'], ['Charcoal', '#3a3a3c']];
    const churnDash = (quilt) => { let n = 0; const uid = (prefix) => prefix + '-' + ++n;
      const library = fx.state({ fabrics: solids.map(([name, color]) => ({ id: name.toLowerCase(), name, kind: 'color', color })) });
      const change = Q.sampleQuilts.changeFrom(library, Q.sampleQuiltFiles.files['churn-dash'], uid), seen = Q.layout.view(change.tree, change.shapes);
      return { ...library, shapes: seen.shapes, pieces: [...seen.pieces], quilt: { ...library.quilt, ...change.quilt, width: seen.width, height: seen.height, ...quilt } }; };
    const letters = (st) => CP.build(st).fabrics.map((f) => f.letter + ' ' + f.name);
    assert.deepEqual(letters(churnDash({})), ['A Cream', 'B Navy']);
    assert.deepEqual(letters(churnDash({ bindingFabricId: 'teal' })), ['A Cream', 'B Navy', 'C Teal']);
    const bare = churnDash({ bindingFabricId: 'teal' }); bare.pieces.push({ ...bare.pieces[0], id: 'bare', fabricId: null });
    assert.deepEqual(letters(bare), ['A Cream', 'B Navy', 'C Teal', '– No fabric yet']); });
  test('guide: the binding list: letters, a disabled precut, and Not chosen for a fabric that is gone', () => {
    const rose = { ...fx.fabric('Rose', 'f3'), boughtAs: 'charm' }, sand = { ...fx.fabric('Sand', 'f4'), boughtAs: 'layerCake' };
    const st = fx.state({ shapes: [square4], fabrics: [fx.fabric('Teal', 'f5'), fx.fabric('Navy', 'f1'), sand, fx.fabric('Cream', 'f2'), rose],
      pieces: [...inFabric('f1', patches(square4, 2)), ...inFabric('f3', patches(square4, 2)), ...inFabric('f2', patches(square4, 2)), fx.piece(square4)],
      quilt: { bindingFabricId: 'gone' } });
    const g = CP.build(st);
    assert.deepEqual(CP.bindingOptions(st, g), [
      { value: '', label: 'Not chosen', disabled: false },
      { value: 'f1', label: 'A Navy', disabled: false },
      { value: 'f2', label: 'B Cream', disabled: false },
      { value: 'f3', label: 'C Rose (charm squares: too short)', disabled: true },
      { value: 'f5', label: 'Teal', disabled: false },
      { value: 'f4', label: 'Sand (layer cake squares: too short)', disabled: true },
    ]);
    assert.equal(g.bindingFabricId, null, 'a fabric that is gone holds no binding row, and no option names it: the list shows Not chosen'); });
  test('guide: the binding list keeps a fabric chosen only for binding in its library place, with its letter', () => {
    // Choosing moves no option, so arrow keys, which choose as they go, reach every fabric in turn.
    const st = (bindingFabricId) => fx.state({ shapes: [square4], fabrics: [fx.fabric('Teal', 'f5'), fx.fabric('Navy', 'f1'), fx.fabric('Cream', 'f2'), fx.fabric('Sand', 'f4')],
      pieces: [...inFabric('f1', patches(square4, 2)), ...inFabric('f2', patches(square4, 2))], quilt: { bindingFabricId } });
    const labels = (id) => { const s = st(id); return CP.bindingOptions(s, CP.build(s)).map((o) => o.value + ' ' + o.label); };
    assert.deepEqual(labels('f4'), [' Not chosen', 'f1 A Navy', 'f2 B Cream', 'f5 Teal', 'f4 C Sand']);
    assert.deepEqual(labels('f5'), [' Not chosen', 'f1 A Navy', 'f2 B Cream', 'f5 C Teal', 'f4 Sand']);
    assert.deepEqual(CP.build(st('f5')).fabrics.map((f) => f.letter + ' ' + f.name), ['A Navy', 'B Cream', 'C Teal'], 'the guide letters it after the quilt\'s fabrics'); });
  test('guide: no binding row on a quilt whose pieces have no readable shape', () => {
    const g = CP.build(fx.state({ fabrics: [fx.fabric('Navy', 'f1')], pieces: [{ ...fx.piece(square4, { fabricId: 'f1' }), shapeId: 'nope' }], quilt: { bindingFabricId: 'f1' } }));
    assert.deepEqual([g.fabrics, g.bindingFabricId], [[], null]); });
  test('guide: the side panel\'s amount agrees with the guide\'s', () => {
    const tealOnly = navyQuilt({ bindingFabricId: 'f2' }, {}, [fx.fabric('Teal', 'f2')]), g = CP.build(tealOnly);
    assert.deepEqual([...CP.neededTextByFabric(tealOnly)], [['f1', '⅜ yd'], ['f2', '⅝ yd']]);                     // Teal: 17½ + 2 = 19½; ÷ 36 = 0.54
    assert.deepEqual(g.fabrics.map((f) => f.amount.value), [0.375, 0.625]);
    assert.deepEqual([...CP.neededTextByFabric(navyQuilt({ bindingFabricId: 'f1' }))], [['f1', '⅞ yd']]); });
  // GUARDS: these pass before the binding can be chosen, and pin what must not change.
  test('guide: not chosen leaves every amount as it was (guard)', () => {
    const st = navyQuilt(), g = CP.build(st), line = supplyRow(pageOf(st), 'Binding');
    assert.deepEqual(g.fabrics.map((f) => f.amount), [{ unit: 'yd', value: 0.375, usedInches: 9, atLeast: false }]);
    assert.deepEqual([bindingRows(g).length, g.fabrics[0].rows.length], [0, 1]);
    assert.ok(line.includes('<td class="num">17½″</td>') && line.includes('<td class="num">⅝ yd</td>'), line);
    assert.deepEqual([...CP.neededTextByFabric(st)], [['f1', '⅜ yd']]); });
  test('guide: a deleted binding fabric leaves the Binding line as today (guard)', () => {
    const st = navyQuilt({ bindingFabricId: 'gone' }), g = CP.build(st), line = supplyRow(pageOf(st), 'Binding');
    assert.ok(line.includes('7 strips 2½″') && line.includes('<td class="num">17½″</td>') && line.includes('<td class="num">⅝ yd</td>'), line);
    assert.equal(count(line, 'cg-box'), 2);
    assert.deepEqual([bindingRows(g).length, g.fabrics[0].amount.value], [0, 0.375]); });
  test('guide: no binding row at Make 2 and none on an empty quilt (guard)', () => {
    const two = CP.build(navyQuilt({ bindingFabricId: 'f1', copies: 2 }));
    assert.equal(bindingRows(two).length, 0);
    assert.deepEqual(two.fabrics.map((f) => f.amount), CP.build(navyQuilt({ copies: 2 })).fabrics.map((f) => f.amount));
    assert.deepEqual(CP.build(fx.state({ fabrics: [fx.fabric('Navy', 'f1')], quilt: { bindingFabricId: 'f1' } })).fabrics, []); });

  // On hand and to buy (B2)
  // The HAVE box's two refusals and the page's lines under the table and in To buy. domOf(html) parses a page; textOf(el) its
  // text with spaces closed up; fabricRows(dom) the supplies table's lettered rows (No fabric yet included); toBuyLines(dom)
  // the To buy section's lines after its heading; yd(n) an amount on hand by the yard as the file holds it; nextFrame() waits
  // out a redraw (a frame, then a task). navyAndCream(quilt) is navyQuilt with ten 4″ squares in Cream (f2) too; bigNavy(onHand)
  // a 42″ half-square triangle in Navy, too big for the fabric width, so Navy is "at least", and a 4″ square with no fabric.
  const YARDS_REFUSAL = 'On hand: a number such as 1½ or 0.75, up to 1000';
  const PIECES_REFUSAL = 'On hand: a whole number, up to 1000';
  const OFFCUTS = 'HAVE counts one length of fabric at full width: smaller pieces and offcuts do not add up to yards.';
  const IN_FULL = 'A fabric with nothing under HAVE is counted in full.';
  const ENOUGH_OF_ALL = 'You have enough of every fabric.';
  const navyAndCream = (quilt) => { const st = navyQuilt(quilt, {}, [fx.fabric('Cream', 'f2')]); st.pieces.push(...inFabric('f2', patches(square4, 10, 30))); return st; };
  const hst42 = fx.shape('hst', { size: 42 });
  const bigNavy = (onHand) => fx.state({ shapes: [hst42, square4], fabrics: [fx.fabric('Navy', 'f1')],
    pieces: [fx.at(hst42, 0, 0, { fabricId: 'f1' }), fx.at(square4, 50, 50)], quilt: { width: 60, height: 60, onHand } });
  // The supplies table's Backing, Binding and Batting at their needed amounts, as To buy lists them.
  const finishingLines = (g) => { const f = g.finishing;
    const { standard, wide } = f.backing;
    const backing = Q.cutPlan.formatYards(standard.yards) + ' at ' + Q.cutPlan.formatInches(g.settings.width) + ' wide' +
      (wide.yards < standard.yards ? ' or ' + Q.cutPlan.formatYards(wide.yards) + ' of 108″ wide backing' : '');
    return ['Backing: ' + backing, 'Binding: ' + Q.cutPlan.formatYards(f.binding.yards),
      'Batting: at least ' + Q.cutPlan.formatInches(f.batting.w) + ' × ' + Q.cutPlan.formatInches(f.batting.h)]; };

  test('fabric requirements: swatches, jobs and yardage match the 48″ sampler before and after the picture loads', () => {
    const st = fx.framedSampler(true);
    for (const print of [false, true]) {
      const dom = domOf(CP.guideHtml(CP.build(st), st, () => '', { print, picture: print ? 'blob:quilt' : '' }));
      const entries = [...dom.querySelectorAll('.cg-key li')];
      assert.equal(dom.querySelectorAll('.cg-key .mini-swatch').length, 4);
      assert.deepEqual(entries.map((li) => ['.cg-key-name', 'small', 'strong'].map((s) => textOf(li.querySelector(s)))), [
        ['A Cream', 'Blocks · Sashing', '1¼ yd'], ['B Navy', 'Blocks · Border', '1¾ yd'],
        ['C Terracotta', 'Blocks', '¼ yd'], ['D Mustard', 'Blocks · Cornerstones', '¼ yd'],
      ]);
      assert.equal(textOf(dom.querySelector('.cg-subtotal strong')), '3½ yd');
      assert.ok(toBuyLines(dom).includes('Backing: 3¼ yd at 40″ wide or 1¾ yd of 108″ wide backing'));
    }
    const sew = { ...st, quilt: { ...st.quilt, sewing: { triangles: 'sew' } } };
    const key = domOf(pageOf(sew)).querySelector('.cg-requirements');
    assert.ok(key.textContent.includes('Sew first'));
    assert.equal(textOf(key.querySelector('.cg-subtotal strong')), '3⅞ yd');
  });

  test('fabric requirements: include assigned binding once, preserve the full amount with stock, and keep precuts separate', () => {
    const st = navyQuilt({ bindingFabricId: 'f1', onHand: { f1: yd(2) } });
    const dom = domOf(pageOf(st)), total = textOf(dom.querySelector('.cg-subtotal strong'));
    assert.ok(textOf(dom.querySelector('.cg-key small')).includes('Binding'));
    assert.equal(textOf(dom.querySelector('.cg-subtotal span')), 'Quilt top and binding');
    assert.equal(total, Q.cutPlan.formatYards(CP.build(st).fabrics[0].amount.value));
    assert.ok(!toBuyLines(dom).some((line) => /^(A Navy|Binding):/.test(line)));
    const precut = domOf(pageOf(navyQuilt({}, { boughtAs: 'fatQuarter' })));
    assert.ok(!precut.querySelector('.cg-subtotal'));
    assert.ok(precut.querySelector('.cg-key strong').textContent.includes('fat quarter'));
    assert.ok(textOf(domOf(pageOf(bigNavy())).querySelector('.cg-subtotal strong')).startsWith('at least '));
  });

  test('on hand: read as the size boxes read', () => {
    const typed = [['3/4', 0.75], ['1 1/2', 1.5], ['1½', 1.5], ['0', 0], ['1 yd', 1], ['2 yards', 2], ['1/3', 0.25], ['0.3', 0.25], ['', null], ['1000', 1000], [' 2 yds ', 2]];
    for (const [text, amount] of typed) assert.deepEqual(CP.acceptOnHand(text, 'yd'), { ok: true, amount }, text);
    for (const text of ['abc', '-1', '1001', '1e3x', '1½″', '2in', 'yd']) assert.deepEqual(CP.acceptOnHand(text, 'yd'), { ok: false, message: YARDS_REFUSAL }, text);
    for (const [text, amount] of [['12', 12], ['0', 0], ['1000', 1000], [' ', null]]) assert.deepEqual(CP.acceptOnHand(text, 'charm'), { ok: true, amount }, text);
    for (const text of ['2.5', '1,000', '1001', '½', '-1', '3 yd']) assert.deepEqual(CP.acceptOnHand(text, 'fatQuarter'), { ok: false, message: PIECES_REFUSAL }, text);
  });
  test('buy text', () => {
    const need = { unit: 'yd', value: 1.25, usedInches: 0, atLeast: false };
    assert.deepEqual([null, 0, 0.5, 1.25, 1.3, 1.45, 2].map((have) => CP.buyText(need, have)), [
      { text: '', toBuy: 1.25 }, { text: '1¼ yd', toBuy: 1.25 }, { text: '¾ yd', toBuy: 0.75 }, { text: 'enough', toBuy: 0 }, { text: 'enough', toBuy: 0 },
      { text: 'enough, ⅛ yd left over', toBuy: 0 }, { text: 'enough, ¾ yd left over', toBuy: 0 }]);
    const charm = { unit: 'charm', value: 12, usedInches: 0, atLeast: false };
    assert.deepEqual([10, 12, 14, null].map((have) => CP.buyText(charm, have)),
      [{ text: '2 charm squares', toBuy: 2 }, { text: 'enough', toBuy: 0 }, { text: 'enough, 2 left over', toBuy: 0 }, { text: '', toBuy: 12 }]);
    const atLeast = { ...need, atLeast: true };
    assert.deepEqual([0, 2].map((have) => CP.buyText(atLeast, have)),
      [{ text: 'at least 1¼ yd', toBuy: 1.25 }, { text: 'may be enough: the amount needed is a minimum', toBuy: 0 }]);
  });
  test('guide: HAVE and BUY count the same rounded amount', () => {
    const st = navyQuilt({ onHand: { f1: yd(1.45) } }), [row] = fabricRows(domOf(pageOf(st)));
    assert.equal(CP.build(st).fabrics[0].have, 1.375);
    assert.equal(row.querySelector('[data-have]').value, '1⅜');
    assert.equal(textOf(row.cells[4]), 'enough, 1 yd left over');   // 1⅜ less the ⅜ needed
  });
  test('guide: the HAVE box holds the amount and its unit', () => {
    const facts = (row) => { const box = row.querySelector('input');
      return [box.dataset.have, box.getAttribute('aria-label'), box.getAttribute('inputmode'), box.value, textOf(row.cells[3])]; };
    const [yard] = fabricRows(domOf(pageOf(navyQuilt({ onHand: { f1: yd(2) } }))));
    assert.deepEqual(facts(yard), ['f1', 'On hand: Navy', 'decimal', '2', 'yd']);
    const [charm] = fabricRows(domOf(pageOf(navyQuilt({ onHand: { f1: { amount: 30, unit: 'charm' } } }, { boughtAs: 'charm' }))));
    assert.deepEqual(facts(charm), ['f1', 'On hand: Navy', 'numeric', '30', 'charm squares']);
  });
  test('guide: an amount in another unit is not used', () => {
    const st = navyQuilt({ onHand: { f1: { amount: 30, unit: 'charm' } } }), [row] = fabricRows(domOf(pageOf(st)));
    assert.deepEqual([row.querySelectorAll('[data-have]').length, row.querySelector('[data-have]').value, textOf(row.cells[4]), CP.build(st).fabrics[0].have],
      [1, '', '', null]);
  });
  test('guide: the fabric rows have a box and No fabric yet has none', () => {
    const st = navyQuilt(); st.pieces.push(fx.at(square4, 40, 40));
    const named = (r) => textOf(r.cells[0]).replace(/ ⚠$/, '');   // the stacked squares are a warning
    assert.deepEqual(fabricRows(domOf(pageOf(st))).map((r) => [named(r), r.querySelectorAll('input').length]), [['A Navy', 1], ['– No fabric yet', 0]]);
    const packs = domOf(pageOf(packQuilt()));
    assert.deepEqual([packs.querySelectorAll('.cg-pack').length > 0, packs.querySelectorAll('.cg-pack input').length, packs.querySelectorAll('[data-have]').length], [true, 0, 3]);
  });
  test('guide: the offcuts line shows only with a fabric by the yard', () => {
    assert.equal(count(pageOf(navyQuilt()), OFFCUTS), 1);
    assert.equal(count(pageOf(packQuilt()), OFFCUTS), 0);
    assert.equal(count(pageOf(navyQuilt({}, { boughtAs: 'fatQuarter' })), OFFCUTS), 0, 'the backing and binding, always by the yard, do not count');
  });
  test('guide: To buy says a fabric with no HAVE counts in full, and lists what is short, and backing and batting', () => {
    const st = navyAndCream({ onHand: { f1: yd(0.125) } }), dom = domOf(pageOf(st));
    assert.equal(textOf(dom.querySelector('.cg-buy h2')), 'TO BUY');
    assert.deepEqual(toBuyLines(dom), [IN_FULL, 'A Navy: ¼ yd', 'B Cream: ⅜ yd', ...finishingLines(CP.build(st))]);
  });
  test('guide: To buy lists at least, may be enough, and No fabric yet', () => {
    const short = bigNavy({ f1: yd(0) }), g = CP.build(short), [navy, none] = g.fabrics;
    assert.deepEqual([navy.amount.atLeast, none.name], [true, 'No fabric yet'], 'the quilt as the test means it');
    const lines = (st) => toBuyLines(domOf(pageOf(st))).slice(0, 3);
    assert.deepEqual(lines(short), [IN_FULL, 'A Navy: at least ' + Q.cutPlan.formatYards(navy.amount.value), '– No fabric yet: ' + Q.cutPlan.formatYards(none.amount.value)]);
    assert.deepEqual(lines(bigNavy({ f1: yd(100) })), [IN_FULL, 'A Navy: may be enough (the amount needed is a minimum)', '– No fabric yet: ' + Q.cutPlan.formatYards(none.amount.value)]);
    const buy = (st) => textOf(fabricRows(domOf(pageOf(st)))[0].cells[4]);
    assert.deepEqual([buy(short), buy(bigNavy({ f1: yd(100) }))], ['at least ' + Q.cutPlan.formatYards(navy.amount.value), 'may be enough: the amount needed is a minimum']);
  });
  test('guide: To buy says you have enough only when it lists no fabric', () => {
    const enough = navyQuilt({ onHand: { f1: yd(5) } });
    assert.deepEqual(toBuyLines(domOf(pageOf(enough))), [IN_FULL, ENOUGH_OF_ALL, ...finishingLines(CP.build(enough))]);
    assert.ok(!toBuyLines(domOf(pageOf(navyQuilt()))).includes(ENOUGH_OF_ALL));
    const bare = navyQuilt({ onHand: { f1: yd(5) } }); bare.pieces.push(fx.at(square4, 40, 40));
    assert.ok(!toBuyLines(domOf(pageOf(bare))).includes(ENOUGH_OF_ALL), 'No fabric yet is a fabric line');
  });
  test('guide: To buy leaves the binding out when a fabric carries it', () => {
    const binding = (st) => toBuyLines(domOf(pageOf(st))).filter((line) => line.startsWith('Binding'));
    assert.deepEqual(binding(navyQuilt()), ['Binding: ⅝ yd']);
    assert.deepEqual(binding(navyQuilt({ bindingFabricId: 'f1' })), []);
  });
  test('guide: To buy leaves finishing out at Make 2', () => {
    const st = navyQuilt({ copies: 2 });
    assert.deepEqual(toBuyLines(domOf(pageOf(st))), [IN_FULL, 'A Navy: ' + Q.cutPlan.formatYards(CP.build(st).fabrics[0].amount.value)]);
  });
  test('guide: print shows the amount or the empty box, and no empty picture place', () => {
    const st = navyAndCream({ onHand: { f1: yd(1.5) } }), print = CP.guideHtml(CP.build(st), st, () => '', { print: true }), dom = domOf(print);
    const cells = (row) => [3, 4].flatMap((i) => [textOf(row.cells[i]), row.cells[i].querySelectorAll('.cg-box').length]);
    assert.deepEqual(fabricRows(dom).map(cells), [['1½ yd', 0, 'enough, 1⅛ yd left over', 0], ['', 1, '', 1]]);
    assert.deepEqual([dom.querySelectorAll('input').length, count(print, 'cg-picture-slot'), count(print, 'cg-have-msg'), dom.querySelectorAll('.cg-buy').length], [0, 0, 0, 1]);
    assert.equal(count(CP.guideHtml(CP.build(st), st, () => '', { print: true, picture: 'blob:x' }), '<img src="blob:x"'), 1, 'a picture is printed');
    const slot = domOf(pageOf(st)).querySelector('.cg-picture-slot');
    assert.ok(slot && slot.hidden && !slot.children.length, 'on screen the place is there, empty and hidden');
  });
  test('guide: an amount written past 500 first drops those of fabrics no longer in the library, in saved order', () => {
    const gone = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => ['g' + i, yd(1)]));
    const write = (onHand, fabrics = []) => CP.onHandAfter(navyQuilt({ onHand }, {}, fabrics), { fabricId: 'f1', unit: 'yd', amount: 2 });
    const fits = write(gone(499));
    assert.deepEqual([fits.ok, Object.keys(fits.onHand).length, fits.onHand.g0, fits.onHand.f1], [true, 500, yd(1), yd(2)], 'nothing dropped while it fits');
    const past = write(gone(500));
    assert.deepEqual([past.ok, Object.keys(past.onHand).length, 'g0' in past.onHand, past.onHand.g1, past.onHand.f1], [true, 500, false, yd(1), yd(2)]);
    const library = Array.from({ length: 500 }, (_, i) => fx.fabric('F' + i, 'g' + i));
    assert.deepEqual(write(gone(500), library), { ok: false, message: 'On hand: amounts are kept for up to 500 fabrics' });
    assert.deepEqual(CP.onHandAfter(navyQuilt({ onHand: { f1: yd(1), f2: yd(1) } }), { fabricId: 'f1', unit: 'yd', amount: null }), { ok: true, onHand: { f2: yd(1) } }, 'an emptied box');
    assert.deepEqual(CP.onHandAfter(navyQuilt(), { fabricId: 'f1', unit: 'charm', amount: 3 }), { ok: true, onHand: { f1: { amount: 3, unit: 'charm' } } });
  });
  test('guide: the refusal line is written back after a redraw', () => inStore(navyQuilt(), () => openWithPicture(new Promise(() => {}), 'blob:none', async ({ page, dialog }) => {
    const box = () => page.querySelector('#cutting-page [data-have]'), line = () => page.querySelector('#cg-have-msg');
    const type = (text) => { const b = box(); b.value = text; b.dispatchEvent(new Event('change', { bubbles: true })); return b; };
    const refused = type('abc');
    assert.deepEqual([line().textContent, refused.getAttribute('aria-invalid')], [YARDS_REFUSAL, 'true'], 'said at once');
    await nextFrame();
    Q.store.setCuttingSettings({ wastePercent: 15 });
    await nextFrame();
    assert.ok(box() !== refused, 'the page was drawn again');
    assert.deepEqual([line().textContent, box().getAttribute('aria-invalid'), box().getAttribute('aria-describedby'), box().value],
      [YARDS_REFUSAL, 'true', 'cg-have-msg', ''], 'still said after a redraw, beside the saved value');
    type('1');
    await nextFrame();
    assert.deepEqual([line().textContent, box().hasAttribute('aria-invalid'), Q.store.state.quilt.onHand], ['', false, { f1: yd(1) }], 'an accepted amount clears it');
    type('abc');
    await closeDialog(dialog);
    page.querySelector('#btn-cutting').click();
    assert.equal(line().textContent, '', 'opening the guide again clears it');
  })));
  test('guide: a HAVE box typed in before a waiting redraw saves in the unit the fabric is counted in now', () => inStore(navyQuilt(), () => openWithPicture(new Promise(() => {}), 'blob:none', async ({ page }) => {
    const box = page.querySelector('#cutting-page [data-have]');
    Q.store.state.fabrics[0].boughtAs = 'fatQuarter'; // the page still shows Navy by the yard, as it does until the next frame
    box.value = '2';
    box.dispatchEvent(new Event('change', { bubbles: true }));
    assert.deepEqual(Q.store.state.quilt.onHand, { f1: { amount: 2, unit: 'fatQuarter' } });
  })));
})();
