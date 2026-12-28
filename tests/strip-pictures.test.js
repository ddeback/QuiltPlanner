/* Shared strips and cutting diagrams. */
(function () {
  'use strict';
  const {
    detailsOf, shareState, SHARE, sampleState, CP, legendOfState, items, textOf, all, box, count,
    picture, rowsOf, domOf, near, sharedCharmQuilt, navyQuilt, classesOf,
  } = fx.guide;

  const FAT_QUARTER = { boughtAs: 'fatQuarter' };
  test('guide: a recipient trims only the saved end and counts its remaining strips separately', () => assert.deepEqual(detailsOf(shareState(SHARE.F)), [
    '3 strips 4⅞″ × width of fabric. 2 strips × 8 + last strip × 2 = 18 squares; cut each square once on the diagonal; if making a square, press and square up to 4½″. Reserve the last strip end for A2.',
    'Use the A1 strip 3 end (30¼″ × 4⅞″). Trim the 4⅞″ side to 4½″, then cut 12 rectangles. For the other 24, use 3 strips 2½″ × width of fabric. 3 strips × 8 = 24 rectangles']));
  test('guide: two full strips give, and the recipient takes all its squares from them', () => assert.deepEqual(detailsOf(shareState(SHARE.A)), [
    '2 strips 12½″ × width of fabric. 2 strips × 3 = 6 squares. Reserve both ends for A2.',
    'Use the A1 strip ends. Cut 10 squares in all, 5 from each of strips 1–2 (2½″ wide)']));
  test('guide: a row that takes and gives says both, in order', () => assert.equal(detailsOf(shareState(SHARE.E))[1],
    'Use the A1 strip ends. Cut 10 squares in all, 5 from each of strips 1–2 (2½″ wide). For the other 10, use 1 strip 2½″ × width of fabric. Reserve this end for A3.'));
  test('guide: fat quarters give and take in their own words', () => assert.deepEqual(detailsOf(shareState(SHARE.G, { wastePercent: 0 }, FAT_QUARTER)), [
    '2 strips 6½″ × 20″ (the long side of a fat quarter). 1 strip × 3 + last strip × 1 = 4 squares. Reserve the last strip end for A2.',
    'Use the A1 strip 2 end (13½″ × 6½″). Trim the 6½″ side to 3½″, then cut 3 squares. For the other 3, use 1 strip 3½″ × 10½″']));
  test('guide: packing a fat quarter keeps saved ends tied to the right cut numbers', () => {
    const state = shareState([
      ['rectangle', { w: 19.5, h: 3 }, 2], ['rectangle', { w: 17.5, h: 11.5 }, 2], ['square', { size: 1.5 }, 2],
    ], {}, FAT_QUARTER);
    const guide = CP.build(state), [fabric] = guide.fabrics;
    assert.equal(fabric.amount.value, 2);
    assert.deepEqual(fabric.rows.map(r => [r.stripHeight, r.strips]), [[12, 2], [3.5, 2], [2, 0]]);
    assert.deepEqual([fabric.rows[0].gives.to, fabric.rows[2].takes.from], [2, 0]);
    for (const print of [false, true]) {
      const html = CP.guideHtml(guide, state, () => '', { print });
      assert.ok(html.includes('Reserve the end of strip 1 for A3.'));
      assert.ok(html.includes('Use the A1 strip 1 end (2″ × 12″). Cut 2 squares'));
    }
  });
  test('guide: a fat-quarter fabric fallen back to the yard gives by the yard', () => assert.deepEqual(detailsOf(shareState(SHARE.H, {}, FAT_QUARTER)), [
    '1 strip 18½″ × width of fabric. Reserve this end for A2.',
    'Use the A1 end (21½″ × 18½″). Cut 1 square']));
  test('guide: a square-cut row takes squares and cuts them on the diagonal', () => assert.deepEqual(detailsOf(shareState(SHARE.I)), [
    '1 strip 12½″ × width of fabric. Reserve this end for A2.',
    'Use the A1 end (15″ × 12½″). Cut 4 squares; cut each square once on the diagonal; if making a square, press and square up to 2½″']));
  test('guide: one full strip gives', () => assert.deepEqual(detailsOf(shareState(SHARE.K)), [
    '1 strip 12½″ × width of fabric. Reserve this end for A2.',
    'Use the A1 end (2½″ × 12½″). Cut 5 squares']));
  test('guide: the recipient trims the last strip end and the two full strip ends', () => {
    const st = shareState([['qst', { size: 10 }, 32], ['rectangle', { w: 10.5, h: 2 }, 11]]);
    assert.deepEqual(detailsOf(st), [
      '3 strips 11¼″ × width of fabric. 2 strips × 3 + last strip × 2 = 8 squares; cut each square twice on the diagonal. Reserve all 3 ends for A2.',
      'Use the A1 strip ends. Trim each 11¼″ side to 11″. Cut 11 rectangles in all, 2 from each of strips 1–2 (6¼″ wide) and 7 from strip 3 (17½″ wide)']);
  });
  test('guide: Sawtooth Star gives from its last strip and a full one, both named', () => {
    const details = detailsOf(sampleState('sawtooth-star'));
    assert.equal(details.filter((d) => d.includes('Reserve')).length, 1);
    assert.ok(details.some((d) => d.includes('2 from strip 1 (3¾″ wide) and 6 from strip 2 (11″ wide)')), JSON.stringify(details));
  });
  test('guide: a one-strip giving row prints its strip whole', () => {
    const [byYard] = detailsOf(shareState(SHARE.H, {}, FAT_QUARTER));
    assert.ok(byYard.startsWith('1 strip 18½″ × width of fabric. ') && !byYard.includes('per strip'), byYard);
    assert.deepEqual(detailsOf(shareState([['square', { size: 6 }, 2], ['square', { size: 3 }, 2]], {}, FAT_QUARTER)), [
      '1 strip 6½″ × 20″ (the long side of a fat quarter). Reserve this end for A2.',
      'Use the A1 end (7″ × 6½″). Trim the 6½″ side to 3½″, then cut 2 squares']);
  });
  test('guide: a single strip names its recipient whether full or not', () => {
    assert.ok(detailsOf(shareState(SHARE.K))[0].endsWith('Reserve this end for A2.'), 'full');
    assert.ok(detailsOf(shareState(SHARE.H, {}, FAT_QUARTER))[0].endsWith('Reserve this end for A2.'), 'not full');
  });
  test('guide: a square-cut row that takes counts its cuts in squares', () => {
    const st = shareState(SHARE.I), g = CP.build(st), [giver, taker] = g.fabrics[0].rows.map((r) => CP.rowText(r, g.settings).detail);
    assert.equal(g.fabrics[0].rows[1].recipe.name, 'triangle');
    assert.ok(taker.includes('Cut 4 squares') && !taker.includes('triangle'), taker);
    assert.ok(!giver.includes('triangle'), giver);
  });
  test('guide: a taking row follows the row it takes from, and gives.to names it', () => {
    // Ohio V2's cream at 42″: 12½″ × 2½″ rectangles are planned first, then 5¼″ squares cut twice, then 4½″ squares.
    const st = shareState([['rectangle', { w: 12, h: 2 }, 40], ['qst', { size: 4 }, 104], ['square', { size: 4 }, 64]], { fabricWidth: 42 });
    assert.deepEqual(Q.cutPlan.rows(st, Q.cutPlan.settings(st.quilt)).rows.map((r) => r.recipe.cutW), [12.5, 5.25, 4.5], 'the planned order');
    const rows = CP.build(st).fabrics[0].rows;
    assert.deepEqual(rows.map((r) => r.recipe.cutW), [5.25, 4.5, 12.5]);
    assert.deepEqual(rows.map((r) => [r.gives ? r.gives.to : null, r.takes ? r.takes.from : null]), [[1, null], [2, 0], [null, 1]]);
  });
  test('guide: sharing moves no tick key', () => {
    const st = shareState(SHARE.C), g = CP.build(st), rows = g.fabrics[0].rows, unshared = Q.cutPlan.rows(st, g.settings).rows;
    assert.ok(rows.some((r) => r.gives), 'the quilt shares');
    for (const row of rows) assert.equal(row.key, CP.rowKey(unshared.find((r) => r.recipe.key === row.recipe.key && r.hand === row.hand), g.settings));
    const taker = rows.find((r) => r.takes), ticked = { ...st, quilt: { ...st.quilt, cutDone: { [taker.key]: taker.count } } };
    assert.equal(CP.build(ticked).fabrics[0].rows.find((r) => r.key === taker.key).tick.ticked, true);
    // Two rows of one key (their 2½″ squares differ past the third decimal, as in the #2 test): the first, thirty squares,
    // saves no strip by taking; the second, ten, takes and moves ahead of it. Its key stays the #2 it was planned with.
    const plannedRows = Q.cutPlan.rows;
    Q.cutPlan.rows = (state, settings) => { const made = plannedRows(state, settings), [big, small] = made.rows;
      const twin = { ...small, count: 30, recipe: { ...small.recipe, key: small.recipe.key + '|twin', cutW: small.recipe.cutW + 1e-4 } };
      return { ...made, rows: [big, twin, small] }; };
    try {
      const twins = shareState(SHARE.A), built = CP.build(twins), moved = built.fabrics[0].rows, key = CP.rowKey(moved[1], built.settings);
      assert.deepEqual(moved.map((r) => [r.count, r.takes ? r.takes.from : null]), [[6, null], [10, 0], [30, null]], 'the taking twin moves ahead');
      assert.deepEqual(moved.map((r) => r.key.endsWith('#2')), [false, true, false]);
      assert.equal(moved[2].key, key);
      const tickedTwin = { ...twins, quilt: { ...twins.quilt, cutDone: { [key + '#2']: 10 } } };
      assert.deepEqual(CP.build(tickedTwin).fabrics[0].rows.map((r) => r.tick.ticked), [false, true, false]);
    } finally { Q.cutPlan.rows = plannedRows; }
  });
  test('guide: the fabric\'s amount and the side panel fall together', () => {
    const st = shareState(SHARE.C);                                       // 27 + 2.7 = 29.7; ÷ 36 = 0.825; unshared 29.5 + 2.95, 1 yd
    assert.equal(CP.build(st).fabrics[0].amount.value, 0.875);
    assert.equal(CP.neededTextByFabric(st).get('f1'), '⅞ yd');
  });
  test('guide: the legend names what is left of a strip', () => assert.equal(legendOfState(shareState(SHARE.A)),
    'Reserve shared strip ends for the rows named in the cutting guide. For top fabrics by the yard, NEEDED adds 10% or 2″, whichever is greater, and rounds up in ⅛ yd steps.'));
  test('guide: a quilt that shares nothing keeps the legend\'s sentence (guard)', () => assert.equal(legendOfState(shareState(SHARE.B)),
    'Each cut size has its own strips, so a few small cuts can need more fabric than they seem to. For top fabrics by the yard, NEEDED adds 10% or 2″, whichever is greater, and rounds up in ⅛ yd steps.'));
  const viewBox = (svg) => svg.getAttribute('viewBox');
  const segments = (path) => [...path.getAttribute('d').matchAll(/M\s*([-\d.]+)[ ,]([-\d.]+)\s*L\s*([-\d.]+)[ ,]([-\d.]+)/g)]
    .map((m) => [[Number(m[1]), Number(m[2])], [Number(m[3]), Number(m[4])]]);
  const span = (path) => { const xs = segments(path).flat().map(([x]) => x); return [Math.min(...xs), Math.max(...xs)]; };
  const CHARM = { boughtAs: 'charm' };
  test('guide: the Tumbling HST strip counts agree with the pictured repetitions on screen and paper', () => {
    // The same 2⅞″ starting squares as the sewn pairs, plus the dark fabric’s plain 2½″ squares.
    const light = shareState([['square', { size: 2.375 }, 108]]);
    const dark = shareState([['square', { size: 2.375 }, 54], ['square', { size: 2 }, 54]]);
    for (const print of [false, true]) {
      const rows = (st) => items(CP.guideHtml(CP.build(st), st, () => '', { print }));
      const [cream] = rows(light), [pairs, plain] = rows(dark);
      for (const [li, counts, repeats, text] of [
        [cream, [13, 4], ['× 8', '× 1'], '8 strips × 13 + last strip × 4 = 108 squares'],
        [pairs, [13, 2], ['× 4', '× 1'], '4 strips × 13 + last strip × 2 = 54 squares'],
        [plain, [16, 5], ['× 2', '× 1'], '2 strips × 16 + last strip × 5 = 37 squares'],
      ]) {
        const detail = textOf(li.querySelector('.cg-detail'));
        assert.ok(detail.includes(text) && !detail.includes('per strip'), detail);
        const svg = li.querySelector('svg.cg-strip');
        assert.deepEqual(all(svg, 'cg-band').map((band) => all(svg, 'cg-cut').filter((cut) => box(cut)[1] === box(band)[1]).length), counts);
        assert.deepEqual([...li.querySelectorAll('.cg-repeats b')].map(textOf), repeats);
      }
      assert.ok(textOf(pairs).includes('Reserve all 5 ends for A2.'));
      assert.ok(!textOf(pairs).includes('Trim each'));
      assert.ok(textOf(plain).includes('Cut 17 squares in all, 1 from each of strips 1–4 (2⅝″ wide) and 13 from strip 5 (34¼″ wide)'));
      assert.deepEqual([...pairs.querySelectorAll('.cg-strip-key span')].map(textOf), ['This row', 'Reserved', 'Trim', 'Unused']);
    }
  });
  test('guide: the sampler A2 strip end is reserved once and subcut in A3 then A4', () => {
    const st = shareState([['rectangle', { w: 12, h: 2 }, 12], ['qst', { size: 6 }, 4],
      ['qst', { size: 4 }, 20], ['rectangle', { w: 6, h: 2 }, 1]]);
    const guide = CP.build(st);
    for (const print of [false, true]) {
      const lis = items(CP.guideHtml(guide, st, () => '', { print }));
      assert.deepEqual(lis.map((li) => textOf(li.querySelector('.cg-ref'))), ['A1', 'A2', 'A3', 'A4']);
      const details = lis.map((li) => textOf(li.querySelector('.cg-detail')));
      assert.ok(details[1].endsWith('Reserve this end for A3 and A4.'));
      assert.ok(details[2].startsWith('Use the A2 end (32¾″ × 7¼″). Cut 5 squares'));
      assert.equal(details[3], 'After A3, use the A2 end (6½″ × 7¼″). Cut 1 rectangle');
      assert.equal(count(details.join(' ').toLowerCase(), 'cut 5 squares'), 1);
      assert.equal(count(details.join(' ').toLowerCase(), 'cut 1 rectangle'), 1);
      assert.equal(lis[1].querySelectorAll('svg.cg-strip circle.cg-reserved').length, 6);
      assert.deepEqual([...lis[1].querySelectorAll('.cg-strip-key span')].map(textOf), ['This row', 'Reserved', 'Unused']);
    }
  });
  test('strip picture: partially used and untouched ends on full strips have their own bands', () => {
    const st = shareState([['square', { size: 12 }, 9], ['square', { size: 2 }, 7]]);
    const svg = picture(rowsOf(st)[0]);
    const reserved = all(svg, 'cg-give').map(box);
    assert.deepEqual(all(svg, 'cg-band').map(box).map(([, y, , h]) => reserved.filter(([, top]) => top >= y && top < y + h).length), [5, 2, 0]);
    assert.ok(detailsOf(st)[1].includes('5 from strip 1 (2½″ wide) and 2 from strip 2 (2½″ wide)'));
  });
  test('strip picture: a partial last precut shows its actual strips and cuts', () => {
    const st = shareState([['square', { size: 2 }, 9]], {}, CHARM);
    const svg = picture(rowsOf(st)[0]);
    assert.equal(detailsOf(st)[0], '5 strips 2½″ × 5″ (2 charm squares × 2 strips + 1 strip from the last square). 4 strips × 2 + last strip × 1 = 9 squares');
    assert.deepEqual(all(svg, 'cg-cut').map(box).map(([, y]) => y), [0, 0, 2.5, 2.5, 6]);
    const dom = domOf(CP.guideHtml(CP.build(st), st, () => '', {}));
    assert.deepEqual([...dom.querySelectorAll('.cg-repeats b')].map(textOf), ['× 2', '× 1']);
  });
  test('strip picture: 16 squares 2″ on 40″ draw one band 40 by 2½ with 16 cuts and nothing left over', () => {
    const [row] = rowsOf(shareState([['square', { size: 2 }, 16]])), html = CP.stripSvg(row, 40), svg = picture(row);
    assert.ok(html.startsWith('<svg class="cg-strip" viewBox="0 0 40 2.5" aria-hidden="true" focusable="false" style="--inches: 40; --share: 1">'), html);
    assert.deepEqual([all(svg, 'cg-band').map(box), all(svg, 'cg-cut').length, all(svg, 'cg-left').length], [[[0, 0, 40, 2.5]], 16, 0]);
    assert.deepEqual(all(svg, 'cg-cut').map(box).slice(0, 2), [[0, 0, 2.5, 2.5], [2.5, 0, 2.5, 2.5]]);
  });
  test('strip picture: 20 squares draw a second band with 4 cuts and what is left', () => {
    const svg = picture(rowsOf(shareState([['square', { size: 2 }, 20]]))[0]);
    assert.equal(viewBox(svg), '0 0 40 6');
    assert.deepEqual(all(svg, 'cg-band').map(box), [[0, 0, 40, 2.5], [0, 3.5, 40, 2.5]]);
    assert.deepEqual([all(svg, 'cg-cut').length, all(svg, 'cg-cut').filter((c) => box(c)[1] === 3.5).length], [20, 4]);
    assert.equal(all(svg, 'cg-left').length, 1);
    assert.deepEqual(span(all(svg, 'cg-left')[0]), [10, 40], 'past the last strip\'s four cuts');
  });
  test('strip picture: a row with one strip that is not full draws that strip as it is cut', () => {
    const svg = picture(rowsOf(shareState([['square', { size: 2 }, 4]]))[0]);
    assert.deepEqual([viewBox(svg), all(svg, 'cg-cut').length, all(svg, 'cg-left').length], ['0 0 40 2.5', 4, 1]);
    assert.ok(segments(all(svg, 'cg-left')[0]).flat().every(([x, y]) => x >= 10 - 1e-9 && x <= 40 && y >= 0 && y <= 2.5), 'every line inside what is left');
  });
  test('strip picture: a full last strip has no band of its own', () => {
    const svg = picture(rowsOf(shareState(SHARE.A))[0]);
    assert.deepEqual([viewBox(svg), all(svg, 'cg-band').length, all(svg, 'cg-cut').length, all(svg, 'cg-left').length], ['0 0 40 12.5', 1, 3, 0]);
    assert.deepEqual(all(svg, 'cg-give').map(box), [0, 1, 2, 3, 4].map((k) => [37.5, k * 2.5, 2.5, 2.5]), 'five in one column');
  });
  test('strip picture: a partly filled column leaves its corner over', () => {
    const svg = picture(rowsOf(shareState(SHARE.C))[0]);
    assert.deepEqual([viewBox(svg), all(svg, 'cg-cut').length, all(svg, 'cg-give').length, all(svg, 'cg-left').length], ['0 0 40 26', 6, 4, 2]);
    assert.ok(segments(all(svg, 'cg-left')[0]).flat().every(([x, y]) => x >= 37.5 - 1e-9 && y >= 10 - 1e-9), 'under the fourth cut');
  });
  test('strip picture: the strip under a full column of given cuts is left over', () => {
    const svg = picture(rowsOf(shareState(SHARE.I))[0]);
    assert.deepEqual([viewBox(svg), all(svg, 'cg-cut').length, all(svg, 'cg-trim').length, all(svg, 'cg-left').length], ['0 0 40 12.5', 2, 0, 1]);
    assert.ok(near(all(svg, 'cg-give').map(box), [0, 1, 2, 3].map((k) => [25, k * 2.875, 2.875, 2.875])), 'four in one column');
    const under = segments(all(svg, 'cg-left')[0]).filter((s) => s.every(([x, y]) => x >= 25 - 1e-9 && x <= 27.875 + 1e-9 && y >= 11.5 - 1e-9));
    const xs = under.flat().map(([x]) => x);
    assert.ok(under.length > 0 && near([Math.min(...xs), Math.max(...xs)], [25, 27.875]), JSON.stringify(under));
  });
  test('strip picture: a row that took draws only its own cuts, then what it gives', () => {
    const middle = rowsOf(shareState(SHARE.E))[1], svg = picture(middle);
    assert.deepEqual([middle.takes.cuts, middle.gives.cuts], [10, 7]);
    assert.deepEqual([viewBox(svg), all(svg, 'cg-band').length, all(svg, 'cg-cut').length], ['0 0 40 2.5', 1, 10]);
    assert.deepEqual(all(svg, 'cg-give').map(box), [0, 1, 2, 3, 4, 5, 6].map((k) => [25 + 2 * k, 0, 2, 2]));
    assert.deepEqual(all(svg, 'cg-trim').map(box), [[25, 2, 15, 0.5]]);
    assert.equal(all(svg, 'cg-left').length, 1);
    assert.deepEqual(span(all(svg, 'cg-left')[0]), [39, 40]);
  });
  test('strip picture: given cuts start where what is left of the strip begins, as sharing worked it out', () => {
    // gives.endW and gives.lastEndW come from Q.yardage's own-cuts rule; the picture's own cuts must end where they say.
    const givers = [SHARE.A, SHARE.C, SHARE.E, SHARE.F, SHARE.I, SHARE.K].map((c) => rowsOf(shareState(c)).filter((r) => r.gives))
      .concat([rowsOf(shareState(SHARE.G, { wastePercent: 0 }, FAT_QUARTER)).filter((r) => r.gives)]).flat();
    assert.equal(givers.length, 8);
    for (const row of givers) {
      const g = row.gives, svg = picture(row), bands = all(svg, 'cg-band').map(box), gives = all(svg, 'cg-give').map(box);
      const startIn = (band) => Math.min(...gives.filter(([, y]) => y >= band[1] - 1e-9 && y < band[1] + band[3] - 1e-9).map(([x]) => x));
      const want = g.lastEnd ? row.width - g.lastEndW : row.width - g.endW, band = g.lastEnd ? bands[bands.length - 1] : bands[0];
      assert.ok(near(startIn(band), want), JSON.stringify([row.recipe.key, startIn(band), want]));
    }
  });
  test('strip picture: what is left over is hatched across the diagonals and the angled cuts', () => {
    const lefts = [rowsOf(shareState(SHARE.F))[0], rowsOf(shareState([['angleDiamond', { side: 2, angle: 45 }, 4]]))[0]]
      .flatMap((row) => all(picture(row), 'cg-left'));
    assert.ok(lefts.length >= 2);
    for (const path of lefts) for (const [[x1, y1], [x2, y2]] of segments(path)) assert.ok(near(x2 - x1, y2 - y1) && x2 > x1, path.getAttribute('d'));
  });
  test('strip picture: a left over too small for a whole line gets one through its centre', () => {
    const base = rowsOf(shareState([['square', { size: 2 }, 4]]))[0];
    const tiny = { ...base, width: 0.8, stripHeight: 0.5, cuts: 1, strips: 1, perStrip: 1, recipe: { ...base.recipe, cutW: 0.5, cutH: 0.5 } };
    const [path] = all(picture(tiny), 'cg-left');
    assert.ok(path && near(segments(path), [[[0.5, 0.1], [0.8, 0.4]]]), path && path.getAttribute('d'));
  });
  test('strip picture: a square cut once draws one diagonal and twice draws two', () => {
    const diagonals = (type, n) => all(picture(rowsOf(shareState([[type, { size: 4 }, n]]))[0]), 'cg-diag').map((d) => segments(d).length);
    assert.deepEqual(diagonals('hst', 4), [1, 1]);
    assert.deepEqual(diagonals('qst', 8), [2, 2]);
    assert.deepEqual(all(picture(rowsOf(shareState([['square', { size: 4 }, 2]]))[0]), 'cg-diag'), []);
  });
  test('strip picture: a giving strip shows the cuts it gives and its trim', () => {
    const svg = picture(rowsOf(shareState(SHARE.F))[0]), second = 4.875 + 1, inSecond = (el) => box(el)[1] >= second - 1e-9;
    assert.deepEqual([viewBox(svg), all(svg, 'cg-band').map(box)], ['0 0 40 10.75', [[0, 0, 40, 4.875], [0, second, 40, 4.875]]]);
    assert.deepEqual([all(svg, 'cg-cut').length, all(svg, 'cg-cut').filter(inSecond).length], [10, 2]);
    const given = all(svg, 'cg-give');
    assert.ok(given.length === 12 && given.every((g) => inSecond(g) && near(box(g).slice(2), [2.5, 4.5])), JSON.stringify(given.map(box)));
    assert.ok(near(all(svg, 'cg-trim').map(box), [[9.75, second + 4.5, 30.25, 0.375]]), JSON.stringify(all(svg, 'cg-trim').map(box)));
  });
  test('strip picture: the taking row draws only its own strips', () => {
    const taker = rowsOf(shareState(SHARE.F))[1], svg = picture(taker);
    assert.deepEqual([taker.strips, viewBox(svg), all(svg, 'cg-band').length, all(svg, 'cg-cut').length, all(svg, 'cg-give').length], [3, '0 0 40 2.5', 1, 8, 0]);
  });
  test('strip picture: a fat quarter\'s band is 20 wide', () => {
    const [row] = rowsOf(shareState([['square', { size: 3 }, 4]], {}, FAT_QUARTER)), html = CP.stripSvg(row, 40);
    assert.ok(html.startsWith('<svg class="cg-strip" viewBox="0 0 20 3.5" aria-hidden="true" focusable="false" style="--inches: 20; --share: 0.5">'), html);
  });
  test('strip picture: a whole charm square is 5 by 5', () => {
    const svg = picture(rowsOf(shareState([['square', { size: 4.5 }, 3]], {}, CHARM))[0]);
    assert.deepEqual([viewBox(svg), all(svg, 'cg-cut').map(box), all(svg, 'cg-left').length], ['0 0 5 5', [[0, 0, 5, 5]], 0]);
  });
  test('strip picture: a charm row of 2½″ squares draws one charm square holding two strips', () => {
    const [row] = rowsOf(shareState([['square', { size: 2 }, 8]], {}, CHARM)), svg = picture(row);
    assert.deepEqual([row.strips, row.perStrip, row.stripHeight], [4, 2, 2.5]);
    assert.deepEqual([viewBox(svg), all(svg, 'cg-cut').map(box), all(svg, 'cg-left').length],
      ['0 0 5 5', [[0, 0, 2.5, 2.5], [2.5, 0, 2.5, 2.5], [0, 2.5, 2.5, 2.5], [2.5, 2.5, 2.5, 2.5]], 0]);
  });
  test('strip picture: a cut as tall as a charm square but narrower leaves the rest of its strip over', () => {
    const svg = picture(rowsOf(shareState([['rectangle', { w: 4.5, h: 3 }, 3]], {}, CHARM))[0]);
    assert.deepEqual([viewBox(svg), all(svg, 'cg-cut').map(box), all(svg, 'cg-left').length], ['0 0 5 5', [[0, 0, 3.5, 5]], 1]);
    assert.deepEqual(span(all(svg, 'cg-left')[0]), [3.5, 5]);
  });
  test('strip picture: the rest of a charm square is left over unless the fabric shares its squares', () => {
    const lone = picture(rowsOf(shareState([['square', { size: 3 }, 2]], {}, CHARM))[0]);
    assert.ok(segments(all(lone, 'cg-left')[0]).some((s) => s.every(([, y]) => y >= 3.5 - 1e-9)), 'below the strip');
    // Both sizes come from the same 40 squares. Show their actual strips,
    // without multiplying a second, independent supply of precuts.
    const shared = rowsOf(sharedCharmQuilt());
    assert.deepEqual(shared.map((r) => r.sharesPrecuts), [true, true]);
    assert.deepEqual(shared.map((r) => viewBox(picture(r))), ['0 0 5 3', '0 0 5 2']);
    assert.deepEqual(shared.map((r) => Q.cuttingSvg.stripPicture(r, 5).repeats), [[40], [40]]);
  });
  test.each('strip picture: the gauge sets the slicing height inside the purchased strip', [
    { label: '60° triangles', type: 'equilateral', params: { size: 4 }, stock: 4.25, height: 2 * Math.sqrt(3) + 0.75, angle: 60 },
    { label: '30° triangles', type: 'halfDiamond', params: { side: 2 }, stock: 1.625, height: 1.25 + 0.5 / Math.sqrt(3), angle: 30 },
    { label: '45° diamonds', type: 'angleDiamond', params: { side: 2, angle: 45 }, stock: 2, height: Math.SQRT2 + 0.5, angle: 45 },
  ], ({ type, params, stock, height, angle }) => {
    const state = shareState([[type, params, 4]]), guide = CP.build(state);
    const gauge = domOf(CP.templatesHtml(guide, state)).querySelector('.tpl-gauge');
    assert.near(parseFloat(gauge.getAttribute('width')), height, 0.00005);
    const radians = angle * Math.PI / 180, lead = height / Math.tan(radians);
    const parallel = type === 'angleDiamond', step = parallel ? height / Math.sin(radians) : lead;
    for (const print of [false, true]) {
      const [item] = items(CP.guideHtml(guide, state, () => '', { print }));
      const svg = item.querySelector('.cg-strip'), lines = segments(all(svg, 'cg-cut')[0]);
      assert.deepEqual(box(all(svg, 'cg-band')[0]), [0, 0, 40, stock]);
      assert.ok(near(box(all(svg, 'cg-trim')[0]), [0, height, 40, stock - height]));
      assert.equal(lines.length, 5, 'four cuts, five lines');
      for (const [i, line] of lines.entries()) {
        const x = i * step, up = parallel || i % 2 === 0;
        assert.ok(near(line, [[x, up ? height : 0], [x + lead, up ? 0 : height]]), JSON.stringify(line));
      }
    }
  });
  test('strip picture: a parallelogram cut the other hand leans the other way', () => {
    const par = fx.shape('parallelogram', { w: 4, h: 2, slant: 2 });
    const lines = (flipX) => { const [row] = rowsOf(fx.state({ shapes: [par], fabrics: [fx.fabric('Navy', 'f1')], pieces: fx.many(3, () => fx.piece(par, { fabricId: 'f1', flipX })) }));
      return { r: row.recipe, h: row.stripHeight, first: segments(all(picture(row), 'cg-cut')[0])[0] }; };
    const plain = lines(1), other = lines(-1);
    assert.ok(near(plain.first, [[0, plain.h], [plain.r.lead, 0]]), JSON.stringify(plain.first));
    assert.ok(near(other.first, [[0, 0], [other.r.lead, other.h]]), JSON.stringify(other.first));
  });
  test('strip picture: a flipped rhombus leans the way its words say', () => {
    const rhombus = fx.shape('parallelogram', { w: 2.8284, h: 2, slant: 2 });
    const st = fx.state({ shapes: [rhombus], fabrics: [fx.fabric('Navy', 'f1')], pieces: fx.many(3, () => fx.piece(rhombus, { fabricId: 'f1', flipX: -1 })) });
    const g = CP.build(st), [row] = g.fabrics[0].rows;
    assert.deepEqual([row.firstFlipped, row.recipe.chiral], [true, false]);
    assert.ok(CP.rowText(row, g.settings).detail.includes('leaning left ( \\ )'));
    assert.ok(near(segments(all(picture(row), 'cg-cut')[0])[0], [[0, 0], [row.recipe.lead, row.stripHeight]]), 'leans \\ as the words say');
  });
  test('strip picture: a diamond, its own mirror image, leans one way whichever hand its first piece is', () => {
    const dia = fx.shape('angleDiamond', { side: 2, angle: 45 });
    const [row] = rowsOf(fx.state({ shapes: [dia], fabrics: [fx.fabric('Navy', 'f1')], pieces: fx.many(3, () => fx.piece(dia, { fabricId: 'f1', flipX: -1 })) }));
    assert.deepEqual([row.firstFlipped, row.recipe.chiral], [true, false]);
    assert.ok(near(segments(all(picture(row), 'cg-cut')[0])[0], [[0, row.recipe.trimStrip], [row.recipe.lead, 0]]));
  });
  test('strip picture: a template, a join, a binding row, a row too big and a taker with no strips have none', () => {
    const kite = rowsOf(shareState([['kite', { w: 3, h: 5, cross: 1.5 }, 2]]))[0];
    const joined = rowsOf(shareState([['rectangle', { w: 50, h: 2 }, 2]]))[0];
    const binding = CP.build(navyQuilt({ bindingFabricId: 'f1' })).fabrics[0].rows.find((r) => r.binding);
    const big = rowsOf(shareState([['hst', { size: 45 }, 2]]))[0];
    const taker = rowsOf(shareState(SHARE.A))[1];
    assert.deepEqual([kite.recipe.kind, !!joined.join, !!binding, big.tooBig, taker.strips], ['template', true, true, true, 0]);
    assert.deepEqual([kite, joined, binding, big, taker].map((row) => CP.stripSvg(row, 40)), ['', '', '', '', '']);
  });
  test('strip picture: every picture shares one scale', () => {
    const sq = fx.shape('square', { size: 3 });
    const st = fx.state({ shapes: [sq], fabrics: [fx.fabric('Navy', 'f1'), { ...fx.fabric('Cream', 'f2'), boughtAs: 'fatQuarter' }],
      pieces: [...fx.many(4, () => fx.piece(sq, { fabricId: 'f1' })), ...fx.many(4, () => fx.piece(sq, { fabricId: 'f2' }))], quilt: { fabricWidth: 40 } });
    const styles = [...domOf(CP.guideHtml(CP.build(st), st, () => '', {})).querySelectorAll('svg.cg-strip')].map((s) => s.getAttribute('style'));
    assert.deepEqual(styles, ['--inches: 40; --share: 1', '--inches: 20; --share: 0.5']);
  });
  test('strip picture: no pattern, clip path or id in any picture', () => {
    const rows = Object.keys(Q.sampleQuiltFiles.files).flatMap((slug) => rowsOf(sampleState(slug)))
      .concat(rowsOf(sharedCharmQuilt()), rowsOf(shareState(SHARE.F)), rowsOf(shareState([['equilateral', { size: 4 }, 4]])));
    const pictures = rows.map((row) => CP.stripSvg(row, 40)).filter(Boolean);
    assert.ok(pictures.length > 20, String(pictures.length));
    for (const html of pictures) assert.ok(!/<pattern|<clipPath|clip-path|\sid=|url\(|<defs|<use/i.test(html), html);
  });
  test('strip picture: the li holds the picture after the detail, on screen and on paper', () => {
    const st = sampleState('churn-dash'), g = CP.build(st), pictured = g.fabrics.flatMap((f) => f.rows).filter((r) => CP.stripSvg(r, 40)).length;
    assert.ok(pictured > 0);
    for (const print of [false, true]) {
      const html = CP.guideHtml(g, st, () => '', { print }), lis = items(html), withPicture = lis.filter((li) => li.querySelector('svg.cg-strip'));
      assert.equal(withPicture.length, pictured, print ? 'paper' : 'screen');
      for (const li of withPicture) assert.deepEqual([...li.children].map((c) => c.getAttribute('class')), ['cg-tick', 'cg-main', 'cg-detail', 'cg-strip-figure']);
      if (print) assert.ok(domOf(html).querySelector('.cg-keep li svg.cg-strip'), 'the first row, kept with its heading');
    }
  });
  test('guide: a row that takes carries cg-takes on its li, on screen and on paper, and no other row does', () => {
    assert.deepEqual(classesOf(shareState(SHARE.F)), ['', 'cg-takes'], 'a giver, then its taker');
    assert.deepEqual(classesOf(shareState(SHARE.F), true), ['', 'cg-takes'], 'on paper');
    assert.equal(classesOf(shareState(SHARE.E))[1], 'cg-takes', 'a row that takes and gives');
    assert.deepEqual(classesOf(shareState(SHARE.B)), ['', ''], 'rows that share nothing');
  });
})();
