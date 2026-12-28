/* Q.yardage strips and amounts (js/yardage.js). Lengths are in inches. */
(function () {
  'use strict';

  const Y = Q.yardage, S = fx.cuttingSettings;
  const row = (recipe, count, fabricId = 'A') => ({ fabricId, count, pieceIds: [], reversed: false,
    recipe: { kind: 'rect', key: 'k' + recipe.cutW + 'x' + recipe.cutH, piecesPerCut: 1, odd: false, ...recipe }, flags: { template: false, odd: false } });
  const plan = (rows, s = S()) => rows.map((r) => Y.planRow(r, s));
  const once = (cut) => ({ kind: 'square-cut', cutW: cut, cutH: cut, piecesPerCut: 2, diagonal: 'once' });

  // Rows as Q.cutPlan.rows makes them, for the buying units.
  const settings = Q.cutPlan.settings({}), noWaste = { ...settings, waste: 0 };
  const rowOfShape = (shape, count) => Q.cutPlan.rows(fx.oneShape(shape, count), settings).rows[0];
  const rowOf = (count, w, h = w) => rowOfShape(w === h ? fx.shape('square', { size: w }) : fx.shape('rectangle', { w, h }), count);
  const fq = (r, s = settings) => Y.planRow(r, s, 'fatQuarter');
  const fabricOf = (rows, s = settings, unit = 'fatQuarter') => Y.fabricAmounts(rows.map((r) => Y.planRow(r, s, unit)), s)[0];
  const amount = (rows, s = settings, unit = 'fatQuarter') => fabricOf(rows, s, unit).amount;

  // ---------------------------------------------------------------- strips
  test('yardage: forty 5½″ squares', () => { const p = Y.planRow(row({ cutW: 5.5, cutH: 5.5 }, 40), S());
    assert.equal(p.cuts, 40); assert.equal(p.perStrip, 7); assert.equal(p.strips, 6); assert.equal(p.stripHeight, 5.5);
    assert.equal(p.lengthUsed, 33); assert.equal(p.spare, 0); assert.equal(p.usedWidth, null); assert.equal(p.join, null); assert.equal(p.tooBig, false); });
  test('yardage: the way round that uses less length wins', () => { const p = Y.planRow(row({ cutW: 6.5, cutH: 3.5 }, 22), S());
    assert.equal(p.stripHeight, 6.5); assert.equal(p.perStrip, 11); assert.equal(p.strips, 2); assert.equal(p.lengthUsed, 13); });
  test('yardage: a tie goes to the shorter strip', () => { const p = Y.planRow(row({ cutW: 4, cutH: 2 }, 20), S());
    assert.equal(p.stripHeight, 2); assert.equal(p.strips, 2); assert.equal(p.lengthUsed, 4); });
  test('yardage: triangles from squares, with the part strip measured', () => {
    const p = Y.planRow(row(once(3.875), 12), S());
    assert.equal(p.cuts, 6); assert.equal(p.perStrip, 10); assert.equal(p.strips, 1); assert.equal(p.lengthUsed, 3.875); assert.equal(p.usedWidth, 23.25); assert.equal(p.spare, 0);
    assert.equal(Y.planRow(row(once(3.875), 13), S()).spare, 1); });
  test('yardage: a cut exactly the width of the fabric fits', () => assert.equal(Y.planRow(row({ cutW: 40.0000001, cutH: 3 }, 2), S()).strips, 2));

  // ---------------------------------------------------------------- amounts
  test('yardage: forty squares need 1⅛ yd', () => { const [f] = Y.fabricAmounts(plan([row({ cutW: 5.5, cutH: 5.5 }, 40)]), S());
    assert.equal(f.fabricId, 'A'); assert.deepEqual(f.amount, { unit: 'yd', value: 1.125, usedInches: 33, atLeast: false }); });
  test('yardage: the design sketch\'s Navy', () => { const [f] = Y.fabricAmounts(plan([row({ cutW: 3.5, cutH: 3.5 }, 22), row(once(3.875), 12)]), S());
    assert.equal(f.amount.usedInches, 10.875); assert.equal(f.amount.value, 0.375); assert.equal(f.rows.length, 2); });   // 10.875 + 2 (10% is 1.09) = 12.875; ÷ 36 = 0.358
  test('yardage: no waste; an amount landing exactly on an eighth stays there', () => {
    assert.equal(Y.fabricAmounts(plan([row({ cutW: 3.4, cutH: 3.4 }, 110)], S({ waste: 0 })), S({ waste: 0 }))[0].amount.value, 1);   // 10 strips × 3.4 = 34; 36 ÷ 36
    assert.equal(Y.fabricAmounts(plan([row({ cutW: 4.5, cutH: 4.5 }, 80)]), S())[0].amount.value, 1.375); });                          // 10 strips × 4.5 = 45; 45 + 4.5 (10%) = 49.5; ÷ 36 = 1.375, exactly 1⅜
  test('yardage: one entry per fabric, in row order', () => assert.deepEqual(
    Y.fabricAmounts(plan([row({ cutW: 3.5, cutH: 3.5 }, 1, 'A'), row({ cutW: 2.5, cutH: 2.5 }, 1, 'B'), row({ cutW: 2.5, cutH: 2.5 }, 1, null)]), S()).map((f) => f.fabricId), ['A', 'B', null]));
  test.each('yardage: use the larger of waste or 2″ for squaring', [
    { label: 'short cut', inches: 10.5, waste: 10, yards: 0.375 },
    { label: 'long cut', inches: 123.25, waste: 10, yards: 3.875 },
    { label: 'zero waste', inches: 30, waste: 0, yards: 1 },
    { label: 'tie at 2″', inches: 20, waste: 10, yards: 0.625 },
    { label: 'never add both allowances', inches: 60, waste: 10, yards: 1.875 },
  ], ({ inches, waste, yards }) => {
    const row = { fabricId: 'A', lengthUsed: inches, unit: 'yd', tooBig: false };
    assert.equal(Y.fabricAmounts([row], S({ waste }))[0].amount.value, yards);
  });

  // ---------------------------------------------------------------- yardage on hand
  const purchase = (fabric, have, s = settings) => Q.cuttingPage.buyText(fabric.amount, have, fabric.rows, s);
  test('yardage: two short lengths cannot supply one 24½″ strip', () => {
    const need = fabricOf([rowOf(1, 24)], settings, 'yd');
    assert.equal(need.amount.value, 0.75);
    assert.deepEqual([0, 0.5, 0.75, 1].map((have) => purchase(need, have).toBuy), [0.75, 0.75, 0, 0]);
    assert.deepEqual(purchase(need, 0.5).split, [{ height: 24.5, onHand: 0, purchase: 1 }]);
  });
  test('yardage: fitting two short strips instead of the tallest saves an eighth yard', () => {
    const need = fabricOf([rowOf(1, 6), rowOf(10, 4)], settings, 'yd');
    assert.equal(need.amount.usedInches, 15.5);
    // 9″ on hand fits two 4½″ strips. Buy 9″ for 6½″ plus squaring.
    const buy = purchase(JSON.parse(JSON.stringify(need)), 0.25);
    assert.equal(buy.toBuy, 0.25);
    assert.deepEqual(buy.split, [{ height: 6.5, onHand: 0, purchase: 1 }, { height: 4.5, onHand: 2, purchase: 0 }]);
  });
  test('yardage: allow for squaring the new cut and keep the overall waste allowance', () => {
    const two = fabricOf([rowOf(10, 7)], noWaste, 'yd'); // two strips at 7½″
    assert.equal(purchase(two, 0.25, noWaste).toBuy, 0.375, 'a 9″ new cut leaves only 1½″ for squaring');
    const waste = S({ waste: 50 }), extra = fabricOf([rowOf(8, 8.5)], waste, 'yd'); // two strips at 9″ plus 9″ waste
    assert.equal(purchase(extra, 0.25, waste).toBuy, 0.5);
    assert.equal(purchase(extra, 0.5, waste).toBuy, 0.25);
  });
  test('yardage: large strip counts and the maximum HAVE', () => {
    const many = Y.fabricAmounts(plan([row({ cutW: 4.5, cutH: 4.5 }, 800000)]), noWaste)[0];
    assert.equal(many.amount.usedInches, 450000);
    const buy = purchase(many, 1000, noWaste);
    assert.equal(buy.toBuy, 11500.125);
    assert.deepEqual(buy.split, [{ height: 4.5, onHand: 8000, purchase: 92000 }]);
  });
  test('yardage: Card Trick needs whole strips on both lengths, on screen and in print', () => {
    const st = fx.sampleFile('card-trick'), id = st.fabrics.find((f) => f.name === 'Terracotta').id;
    const onHand = { [id]: { unit: 'yard', amount: 0.25 } };
    for (const [fabricWidth, needed, buy, text] of [[40, 0.625, 0.5, '½ yd'], [42, 0.5, 0.375, '⅜ yd']]) {
      const state = { ...st, quilt: { ...st.quilt, fabricWidth, onHand } };
      const guide = Q.cuttingPage.build(state), fabric = guide.fabrics.find((f) => f.fabricId === id);
      assert.deepEqual([fabric.amount.value, fabric.have, fabric.buy.toBuy], [needed, 0.25, buy]);
      for (const print of [false, true]) {
        const html = Q.cuttingPage.guideHtml(guide, state, () => '', { print });
        const line = html.split('<tr>').find((r) => r.includes(' Terracotta</td>')).split('</tr>')[0];
        assert.ok(line.includes('<td>' + text + '</td>'));
        if (fabricWidth === 42) assert.ok(html.includes('From the fabric on hand, cut 1 strip at 5¼″. From the new fabric, cut 2 strips at 4⅞″.'));
        assert.ok(html.includes('<li>' + fabric.letter + ' Terracotta: ' + text + '</li>'));
      }
    }
  });
  test('yardage: Irish Chain saves room on the original length for both 10½″ strips', () => {
    const st = fx.sampleFile('irish-chain-on-point'), id = st.fabrics.find((f) => f.name === 'Cream').id;
    const onHand = { [id]: { unit: 'yard', amount: 1.5 } };
    const state = { ...st, quilt: { ...st.quilt, fabricWidth: 40, onHand } };
    const guide = Q.cuttingPage.build(state), fabric = guide.fabrics.find((f) => f.fabricId === id);
    assert.equal(fabric.buy.toBuy, 0.25);
    // Cutting all eight narrow strips from stock leaves only 18½″ for two 10½″ strips.
    assert.deepEqual(fabric.buy.split, [
      { height: 15.5, onHand: 1, purchase: 0 },
      { height: 10.5, onHand: 2, purchase: 0 },
      { height: 2.5, onHand: 7, purchase: 1 },
    ]);
  });

  // ---------------------------------------------------------------- joins and cuts too big
  test('yardage: five 55½″ pieces take 8 strips, not 7', () => { const p = Y.planRow(row({ cutW: 55.5, cutH: 3.5 }, 5), S());
    assert.deepEqual(p.join, { fullStrips: 1, endPiece: 16, pieces: 2 }); assert.equal(p.strips, 8); assert.equal(p.stripHeight, 3.5); assert.equal(p.lengthUsed, 28);
    assert.equal(p.tooBig, false); assert.equal(p.perStrip, null); assert.equal(p.spare, 0); });
  test('yardage: the join loss follows the seam allowance', () => { const p = Y.planRow(row({ cutW: 60, cutH: 2.5 }, 3), S({ seam: 0.5 }));
    assert.deepEqual(p.join, { fullStrips: 1, endPiece: 21, pieces: 2 }); assert.equal(p.strips, 6); });
  test('yardage: a sliver end piece becomes equal pieces', () => {
    assert.deepEqual(Y.planRow(row({ cutW: 40.25, cutH: 3.5 }, 4), S()).join, { fullStrips: 0, endPiece: 20.375, pieces: 2 });
    assert.equal(Y.planRow(row({ cutW: 40.25, cutH: 3.5 }, 4), S()).strips, 8);
    const p = Y.planRow(row({ cutW: 79.5, cutH: 2.5 }, 1), S({ seam: 0.5 })); assert.deepEqual(p.join, { fullStrips: 0, endPiece: 27.25, pieces: 3, trim: 'end' }); assert.equal(p.strips, 3); });
  test('yardage: an odd fabric width never leaves an end piece short', () =>
    assert.deepEqual(Y.planRow(row({ cutW: 55.5, cutH: 3.5 }, 1), S({ width: 42.1 })).join, { fullStrips: 1, endPiece: 14, pieces: 2, trim: 'end' }));   // 13.9 rounded up
  test('yardage: both sides wider than the fabric', () => { const p = Y.planRow(row({ cutW: 45.5, cutH: 45.5 }, 1), S());
    assert.deepEqual(p.join, { fullStrips: 1, endPiece: 6, pieces: 2 }); assert.equal(p.strips, 2); assert.equal(p.lengthUsed, 91); });
  test('yardage: a 43″ square to be cut on the diagonal is too big', () => {
    const r = row({ kind: 'square-cut', cutW: 43, cutH: 43, piecesPerCut: 2, diagonal: 'once' }, 2), p = Y.planRow(r, S());
    assert.equal(p.tooBig, true); assert.equal(p.strips, 2); assert.equal(p.lengthUsed, 86);
    assert.equal(p.spare, null); assert.equal(p.join, null); assert.equal(p.perStrip, null); assert.equal(p.usedWidth, null);
    assert.equal(Y.fabricAmounts([p], S())[0].amount.atLeast, true); });
  test('yardage: a template too wide is cut lengthwise; too wide both ways is too big', () => {
    const p = Y.planRow(row({ kind: 'template', cutW: 41, cutH: 5 }, 4), S());
    assert.equal(p.tooBig, false); assert.equal(p.stripHeight, 41); assert.equal(p.perStrip, 8); assert.equal(p.strips, 1); assert.equal(p.lengthUsed, 41);
    assert.equal(Y.planRow(row({ kind: 'template', cutW: 41, cutH: 41 }, 1), S()).tooBig, true); });

  // ---------------------------------------------------------------- angled strips
  test('yardage: count diamonds after trimming, buy the untrimmed strips', () => {
    const shape = fx.shape('angleDiamond', { side: 2, angle: 60 });
    const { rows: [p], amount } = fabricOf([rowOfShape(shape, 120)], S({ waste: 15 }), 'yd');
    assert.deepEqual([p.perStrip, p.strips, p.lengthUsed, p.spare], [15, 8, 18, 0]);
    assert.equal(amount.value, 0.625);
  });
  test('yardage: a 45° diamond fits a 38″ bolt only after trimming', () => {
    const r = Q.cutPlan.recipeFor(fx.shape('angleDiamond', { side: 21.75, angle: 45 }), 1, 0.125);
    const plan = width => Y.planRow(row(r, 1), S({ seam: 0.125, width }));
    const required = (21.75 / Math.SQRT2 + 0.25) * (1 + Math.SQRT2);
    assert.near(r.cutW, required);
    assert.equal(plan(required - 0.001).tooBig, true);
    assert.equal(plan(required).tooBig, false);
    assert.deepEqual([plan(38).perStrip, plan(38).stripHeight], [1, 15.75]);
  });
  test('yardage: the trimmed altitude determines the count of alternating triangles', () => {
    const tri = rowOfShape(fx.shape('equilateral', { size: 4 }), 30);
    const p = Y.planRow(tri, S({ width: 39 }));
    assert.deepEqual([p.perStrip, p.strips, p.lengthUsed], [15, 2, 8.5]);
  });
  test('yardage: a parallelogram that does not fit once is too big, and finite', () => {
    const p = Y.planRow(row({ kind: 'strip', cutW: 41.259145, cutH: 10.5, lead: 10.5, advance: 30.759145, spacing: 21.75, angle: 45 }, 3), S());
    assert.equal(p.tooBig, true); assert.equal(p.perStrip, null); assert.equal(p.strips, 4); assert.equal(p.lengthUsed, 42); });

  // ---------------------------------------------------------------- fat quarters and precut pieces
  test('yardage: a fat-quarter fabric is planned across 20″ and counted in whole fat quarters', () => {
    const U = Q.yardage.units;
    assert.deepEqual(Object.keys(U), ['fatQuarter', 'charm', 'layerCake', 'jellyRoll']);
    assert.deepEqual([U.fatQuarter.width, U.fatQuarter.length], [20, 17.5]);
    assert.deepEqual([{ boughtAs: 'fatQuarter' }, { boughtAs: 'charm' }, { boughtAs: 'layerCake' }, { boughtAs: 'jellyRoll' }].map(Q.yardage.unitFor), ['fatQuarter', 'charm', 'layerCake', 'jellyRoll']);
    assert.deepEqual([{}, { boughtAs: 'yard' }, { boughtAs: 'FQ' }, { boughtAs: 'units' }, { boughtAs: 'toString' }, undefined, null].map(Q.yardage.unitFor), ['yd', 'yd', 'yd', 'yd', 'yd', 'yd', 'yd']);
    const row = fq(rowOf(40, 5));                                         // forty 5″ squares, cut 5½″
    assert.deepEqual([row.unit, row.width, row.perStrip, row.strips, row.lengthUsed, row.tooBig, row.unitMiss], ['fatQuarter', 20, 3, 14, 77, false, false]);
    assert.deepEqual(amount([rowOf(40, 5)]), { unit: 'fatQuarter', value: 5, usedInches: 77, atLeast: false });
  });
  test('yardage: a yard fabric is planned as before, and says so', () => {
    const row = Q.yardage.planRow(rowOf(40, 5), settings);
    assert.deepEqual([row.unit, row.width, row.unitMiss, row.perStrip, row.strips], ['yd', 40, false, 7, 6]);
    assert.deepEqual(Q.yardage.fabricAmounts([row], settings)[0].amount, { unit: 'yd', value: 1.125, usedInches: 33, atLeast: false });
  });
  test('yardage: the waste percentage can add a fat quarter when the strips nearly fill one', () => {
    assert.equal(amount([rowOf(9, 5)], noWaste).value, 1);                // 3 strips of 5½″ = 16½″
    assert.equal(amount([rowOf(9, 5)]).value, 2);                         // 16.5 × 1.1 = 18.15″
  });
  test('yardage: strips are packed whole, tallest first, whatever order the rows come in', () => {
    const tens = rowOf(3, 9.5), sevens = rowOf(3, 6.5);                   // 2 strips of 10″, 2 strips of 7″
    assert.equal(amount([tens, sevens], noWaste).value, 2);               // 10 + 7 twice
    assert.equal(amount([sevens, tens], noWaste).value, 2);               // in arrival order it would be 3
    assert.equal(amount([rowOf(5, 9.5)], noWaste).value, 3);              // 3 strips of 10″ = 30″: by length 2, but no two share a piece
    assert.equal(amount([rowOf(1, 17)], noWaste).value, 1);               // cut 17½″: exactly fits
  });
  test('yardage: a cut that fits 20″ only one way round is laid that way', () => {
    const row = fq(rowOf(2, 18.5, 9.5));                                  // cut 19″ × 10″: upright strips would be 19″ tall
    assert.deepEqual([row.stripHeight, row.perStrip, row.strips, row.tooBig], [10, 1, 2, false]);
    assert.equal(amount([rowOf(2, 18.5, 9.5)], noWaste).value, 2);
  });
  test('yardage: any cut taller than 17½″ is too big for a fat quarter, whatever its kind', () => {
    const hst = fx.shape('hst', { size: 17 });                            // cut from a 17⅞″ square
    const tri = Q.cutPlan.rows(fx.state({ shapes: [hst], pieces: [fx.piece(hst), fx.piece(hst)] }), settings).rows[0];
    assert.equal(fq(rowOf(1, 18)).tooBig, true);                          // cut 18½″ square: fits across, too tall
    assert.equal(fq(rowOf(1, 20)).tooBig, true);                          // cut 20½″: too wide as well
    assert.equal(fq(rowOf(1, 30, 19)).tooBig, true);                      // pieced, strips 19½″ tall
    assert.equal(fq(tri).tooBig, true);
    assert.equal(fq(rowOf(1, 17)).tooBig, false);
    // handed to fabricAmounts without planFabric, a too-big row is counted as one precut and flagged, not a crash
    assert.deepEqual(amount([rowOf(1, 18)], noWaste), { unit: 'fatQuarter', value: 1, usedInches: 18.5, atLeast: true });
    assert.equal(amount([rowOf(3, 8.5, 16.5)], noWaste).value, 2);          // cut 17″ × 9″: laid 9″ tall, one per strip and one strip per fat quarter, is 3; laid 17″ tall, two across 20″, is 2
  });
  test('yardage: a fabric with a piece that does not fit its unit is planned by the yard', () => {
    const big = rowOf(1, 18), small = rowOf(1, 5);
    const planned = Q.yardage.planFabric([big, small], settings, 'fatQuarter');
    assert.deepEqual(planned.map((r) => [r.unit, r.width, r.unitMiss, r.tooBig]), [['yd', 40, true, false], ['yd', 40, false, false]]);
    assert.deepEqual(Q.yardage.fabricAmounts(planned, settings)[0].amount, { unit: 'yd', value: 0.625, usedInches: 18.5, atLeast: false });   // the 5½″ square comes from what is left of the 18½″ strip: 18.5 + 2 = 20.5; ÷ 36 = 0.569, up to ⅝
    assert.deepEqual(Q.yardage.planFabric([small], settings, 'fatQuarter').map((r) => r.unit), ['fatQuarter']);
    assert.deepEqual(Q.yardage.planFabric([big, small], settings, 'yd').map((r) => [r.unit, r.unitMiss]), [['yd', false], ['yd', false]]);
    // a 5″ finished square is cut 5½″: no charm square yields it
    assert.deepEqual(Q.yardage.planFabric([small, rowOf(4, 2)], settings, 'charm').map((r) => [r.unit, r.unitMiss]), [['yd', true], ['yd', false]]);
  });
  test('yardage: a charm pack fabric is counted in 5″ squares, with nothing added', () => {
    const whole = Q.yardage.planRow(rowOf(64, 4.5), settings, 'charm');   // cut 5″: one per square
    assert.deepEqual([whole.unit, whole.width, whole.perStrip, whole.strips, whole.tooBig], ['charm', 5, 1, 64, false]);
    assert.deepEqual(amount([rowOf(64, 4.5)], settings, 'charm'), { unit: 'charm', value: 64, usedInches: 320, atLeast: false });
    assert.deepEqual(amount([rowOf(16, 2)], settings, 'charm'), { unit: 'charm', value: 4, usedInches: 20, atLeast: false });   // cut 2½″: four from each square
    const hst = fx.shape('hst', { size: 4 });                             // cut from a 4⅞″ square, two triangles each
    const tri = Q.cutPlan.rows(fx.state({ shapes: [hst], pieces: fx.many(8, () => fx.piece(hst)) }), settings).rows[0];
    assert.equal(amount([tri], settings, 'charm').value, 4);
    assert.equal(Q.yardage.planRow(rowOf(1, 5), settings, 'charm').tooBig, true);            // cut 5½″
    assert.equal(Q.yardage.planRow(rowOf(1, 6, 2), settings, 'charm').tooBig, true);         // cut 6½″ × 2½″: would need a join
  });
  test('yardage: a layer cake fabric is counted in 10″ squares', () => {
    assert.equal(amount([rowOf(8, 9.5)], settings, 'layerCake').value, 8);                   // cut 10″
    assert.deepEqual(amount([rowOf(16, 4.5)], settings, 'layerCake'), { unit: 'layerCake', value: 4, usedInches: 40, atLeast: false });   // cut 5″: four from each
    assert.equal(Q.yardage.planRow(rowOf(1, 10), settings, 'layerCake').tooBig, true);       // cut 10½″
  });
  test('yardage: a jelly roll fabric is counted in 2½″ strips the width of the fabric, and a strip may be joined', () => {
    const row = Q.yardage.planRow(rowOf(40, 2), settings, 'jellyRoll');   // cut 2½″ squares
    assert.deepEqual([row.unit, row.width, row.perStrip, row.strips, row.tooBig], ['jellyRoll', 40, 16, 3, false]);
    assert.deepEqual(amount([rowOf(40, 2)], settings, 'jellyRoll'), { unit: 'jellyRoll', value: 3, usedInches: 7.5, atLeast: false });
    const long = Q.yardage.planRow(rowOf(1, 60, 2), settings, 'jellyRoll');                  // cut 60½″ × 2½″
    assert.deepEqual([long.join, long.strips, long.tooBig], [{ fullStrips: 1, endPiece: 21, pieces: 2 }, 2, false]);
    const small = Q.yardage.planRow(rowOf(40, 1, 2), settings, 'jellyRoll');                 // cut 1½″ × 2½″: laid 2½″ tall, not the 1½″ the yard rule picks
    assert.deepEqual([small.stripHeight, small.perStrip, small.strips], [2.5, 26, 2]);
    assert.equal(amount([rowOf(40, 1, 2)], settings, 'jellyRoll').value, 2);                 // laid 1½″ tall it would be 3
    const few = Q.yardage.planRow(rowOf(8, 1, 2), settings, 'jellyRoll');                    // one strip either way: the full-height way wins the tie
    assert.deepEqual([few.stripHeight, few.perStrip, few.strips], [2.5, 26, 1]);
    assert.equal(amount([rowOf(8, 1, 2)], settings, 'jellyRoll').value, 1);
    assert.equal(Q.yardage.planRow(rowOf(1, 3), settings, 'jellyRoll').tooBig, true);        // cut 3½″
    const at = (width) => Q.yardage.planRow(rowOf(40, 2), { ...settings, width }, 'jellyRoll');
    assert.deepEqual([at(42).width, at(36).width, at(60).width, at(60).perStrip, at(60).strips], [42, 36, 42, 16, 3]);   // a 60″ background fabric does not make the strips longer
  });
  test.timed('yardage: 20,000 strips need one fat quarter each', () => {
    const rows = [rowOf(20000, 10)].map((r) => fq(r));                    // cut 10½″: one per strip, one strip per fat quarter
    const value = test.measure('fabricAmounts', () => Q.yardage.fabricAmounts(rows, settings)[0].amount.value);
    assert.equal(value, 20000);
  });

  // ---------------------------------------------------------------- backing, binding, batting
  test('yardage: backing for a 58 × 66 quilt (Missouri Star)', () => assert.deepEqual(Y.backingOptions(66, 74, 40),
    [{ panels: 2, panelLength: 66, inches: 132, yards: 3.75 }, { panels: 2, panelLength: 74, inches: 148, yards: 4.25 }]));
  test('yardage: backing for 45 × 55½ on 108″ (Riley Blake)', () => assert.deepEqual(Y.backingOptions(53, 63.5, 106)[0], { panels: 1, panelLength: 53, inches: 53, yards: 1.5 }));
  test('yardage: a baby quilt needs one length', () => assert.deepEqual(Y.backingOptions(38, 48, 40)[0], { panels: 1, panelLength: 48, inches: 48, yards: 1.5 }));
  test('yardage: a table runner gets one unseamed length when it costs the same', () => assert.deepEqual(Y.backingOptions(32, 68, 40)[0], { panels: 1, panelLength: 68, inches: 68, yards: 2 }));
  test('yardage: wider than wide backing', () => assert.deepEqual(Y.backingOptions(118, 118, 106)[0], { panels: 2, panelLength: 118, inches: 236, yards: 6.75 }));
  test('yardage: binding, published and worked examples', () => {
    assert.deepEqual(Y.binding(45, 55.5, S()), { strips: 6, stripWidth: 2.5, inches: 17, yards: 0.5 });
    assert.deepEqual(Y.binding(50, 65, S()), { strips: 7, stripWidth: 2.5, inches: 19.5, yards: 0.625 });
    assert.deepEqual(Y.binding(60, 80, S({ bindingStrip: 2.25 })), { strips: 8, stripWidth: 2.25, inches: 20, yards: 0.625 });
    assert.equal(Y.binding(40, 44, S({ width: 20 })).strips, 11); });
  test('yardage: quiltBox is the canvas, grown by pieces that reach past it', () => { const sq3 = fx.shape('square', { size: 3 });
    assert.deepEqual(Y.quiltBox(fx.state({ shapes: [sq3], pieces: [fx.at(sq3, 0, 0)] })), { w: 36, h: 36 });
    assert.deepEqual(Y.quiltBox(fx.state({ shapes: [sq3], pieces: [fx.at(sq3, 57, -4)] })), { w: 60, h: 40 }); });
  test('yardage: rounding split border placements leaves a 32″ top on one 40″ backing panel', () => {
    const width = 27.875, height = 29.875, centre = fx.shape('rectangle', { w: width, h: height });
    const base = fx.design(fx.state({
      quilt: { width, height }, shapes: [centre], fabrics: [fx.fabric('Cream', 'A'), fx.fabric('Navy', 'B')],
      pieces: [fx.at(centre, 0, 0, { fabricId: 'A' })],
    }));
    const border = Q.borders.addBorder(base, { width: 2.0625, endWidth: 1.0625, fabricId: 'B' }, Q.store.uid);
    assert.ok(border.ok, border.message);
    const { finishing, assembly } = Q.cuttingPage.build(fx.applied(base, border));
    const { outer } = assembly.borders[0];
    assert.deepEqual([outer.width, outer.height], [32, 32]);
    assert.deepEqual(finishing.box, { w: 32, h: 32 });
    assert.deepEqual(finishing.backing.standard, { panels: 1, panelLength: 40, inches: 40, yards: 1.25 });
    assert.deepEqual([finishing.batting.w, finishing.batting.h], [40, 40]);
  });
  test('yardage: keep canvas dimensions just past a backing panel boundary', () => {
    const quilt = { width: 32.001, height: 32.001 };
    const { box, backing } = Y.finishing(fx.state({ quilt }), S());
    assert.deepEqual(box, { w: quilt.width, h: quilt.height });
    assert.deepEqual([backing.needW, backing.needH, backing.standard.panels], [40.125, 40.125, 2]);
  });
  test.each('yardage: ignore half a drawing step at one edge without losing real overhang at the other', [
    { label: 'one drawing step', extra: 0.0001 },
    { label: 'one eighth', extra: 0.125 },
  ], ({ extra }) => {
    const patch = fx.shape('square', { size: 1 });
    const pieces = [fx.at(patch, -extra, -0.00005), fx.at(patch, 31.00005, 31 + extra)];
    const { box, backing } = Y.finishing(fx.state({ shapes: [patch], pieces, quilt: { width: 32, height: 32 } }), S());
    assert.near(box.w, 32 + extra);
    assert.near(box.h, 32 + extra);
    assert.deepEqual([backing.needW, backing.needH, backing.standard.panels], [40.125, 40.125, 2]);
  });
  test('yardage: finishing for the sketch\'s 50 × 65 quilt', () => { const f = Y.finishing(fx.state({ quilt: { width: 50, height: 65 } }), S());
    assert.deepEqual(f.backing.standard, { panels: 2, panelLength: 58, inches: 116, yards: 3.25 });
    assert.deepEqual(f.backing.wide, { panels: 1, panelLength: 58, inches: 58, yards: 1.75 });
    assert.equal(f.binding.strips, 7); assert.equal(f.binding.yards, 0.625); assert.deepEqual(f.batting, { w: 58, h: 73, size: { name: 'Twin', w: 72, h: 90 } }); });
  // ---------------------------------------------------------------- one backing length fewer, batting sizes
  const finishingFor = (width, height, fabricWidth = 42) => Y.finishing(fx.state({ quilt: { width, height } }), S({ width: fabricWidth }));
  test('yardage: a 76″ quilt on 42″ fabric is offered two lengths, not three', () => { const b = finishingFor(76, 76).backing;
    assert.deepEqual(b.standard, { panels: 3, panelLength: 84, inches: 252, yards: 7 });                                  // 84″ needed; two lengths with a 1″ seam cover 83″
    assert.deepEqual(b.fewer, { panels: 2, panelLength: 84, inches: 168, yards: 4.75, extraEachSide: 3.5 });              // (83 − 76) ÷ 2; 168 ÷ 36 = 4.67
    assert.deepEqual(b.wide, { panels: 1, panelLength: 84, inches: 84, yards: 2.5 }); });                                 // nothing is offered fewer for the wide backing
  test('yardage: the spare is measured from the quilt itself and rounded down to an eighth', () => {
    const wide = finishingFor(79.196, 79.196, 44).backing, narrow = finishingFor(79.196, 79.196, 42).backing;
    assert.deepEqual(wide.fewer, { panels: 2, panelLength: 87.25, inches: 174.5, yards: 5, extraEachSide: 3.875 });       // 2 × 44 − 1 = 87; (87 − 79.196) ÷ 2 = 3.902
    assert.equal(narrow.fewer, null); });                                                                                // 2 × 42 − 1 = 83; (83 − 79.196) ÷ 2 = 1.9
  test('yardage: the fewer length needs 3″ each side, and not less', () => {
    assert.equal(finishingFor(77, 77).backing.fewer.extraEachSide, 3);                                                   // (83 − 77) ÷ 2
    assert.equal(finishingFor(77.25, 77.25).backing.fewer, null); });                                                    // (83 − 77.25) ÷ 2 = 2.875
  test('yardage: no fewer length when one would not cover the quilt', () => assert.equal(finishingFor(60, 60).backing.fewer, null));   // 68″ needs two; one is 42″
  test('yardage: the fewer length is tried both ways round', () => { const b = finishingFor(76, 80).backing;
    assert.deepEqual(b.standard, { panels: 3, panelLength: 84, inches: 252, yards: 7 });                                  // 3 lengths of 84″ across the 88″ height
    assert.deepEqual(b.fewer, { panels: 2, panelLength: 88, inches: 176, yards: 5, extraEachSide: 3.5 });                 // 2 lengths of 88″ across the 76″ width; across the height (83 − 80) ÷ 2 = 1.5 is too little
    const turned = finishingFor(80, 76).backing;
    assert.deepEqual(turned.fewer, { panels: 2, panelLength: 88, inches: 176, yards: 5, extraEachSide: 3.5 }); });        // the same quilt turned: 2 lengths of 88″ across the 76″ height; across the width (83 − 80) ÷ 2 = 1.5 is too little
  test('yardage: no fewer length when it saves no yardage', () => { const b = finishingFor(76, 34).backing;
    assert.deepEqual(b.standard, { panels: 1, panelLength: 84, inches: 84, yards: 2.5 });                                 // need 84 × 42: one 84″ length across the 42″ height; 84 ÷ 36 = 2.33
    assert.equal(b.fewer, null); });                                                                                      // two 42″ lengths across the width: 3.5″ each side, but 2 × 42 = 84″, 2.5 yd again, with a seam added
  test('yardage: a backing is offered "fewer" only with fewer lengths than the standard one', () => {
    const oneLength = finishingFor(30, 76).backing;
    assert.deepEqual(oneLength.standard, { panels: 1, panelLength: 84, inches: 84, yards: 2.5 });                         // need 38 × 84: one 84″ length across the 38″ width; 84 ÷ 36 = 2.33
    assert.equal(oneLength.fewer, null);                                                                                  // 2 lengths of 38″ across the height: 2.25 yd, but 2 lengths against 1
    const twoLengths = finishingFor(70, 76).backing;
    assert.deepEqual(twoLengths.standard, { panels: 2, panelLength: 84, inches: 168, yards: 4.75 });                      // need 78 × 84: two 84″ lengths across the 78″ width; 168 ÷ 36 = 4.67
    assert.equal(twoLengths.fewer, null); });                                                                             // 2 lengths of 78″ across the height: 4.5 yd, but 2 lengths against 2
  test('yardage: batting is named by the smallest packaged size that covers it', () => {
    const size = (w, h) => finishingFor(w, h).batting.size;
    assert.deepEqual(size(60, 60), { name: 'Twin', w: 72, h: 90 });       // need 68 × 68: Throw is 60 wide
    assert.deepEqual(size(76, 76), { name: 'Queen', w: 90, h: 108 });     // need 84 × 84: Full is 81 wide
    assert.deepEqual(size(52, 52), { name: 'Throw', w: 60, h: 60 });      // need 60 × 60: exactly the Throw
    assert.deepEqual(size(112, 112), { name: 'King', w: 120, h: 120 });   // need 120 × 120: exactly the King
    assert.deepEqual(size(42, 36), { name: 'Crib', w: 45, h: 60 });       // need 50 × 44: only with the batting turned, listed as it is sold
    assert.equal(size(113, 113), null);                                   // need 121 × 121: King is 120
    size(60, 60).w = 1;                                                   // a caller changing what it was given leaves the list as listed
    assert.deepEqual(size(60, 60), { name: 'Twin', w: 72, h: 90 }); });
  test('yardage: pieces outside the canvas are never left out of the backing', () => { const sq3 = fx.shape('square', { size: 3 });
    assert.equal(Y.finishing(fx.state({ shapes: [sq3], pieces: [fx.at(sq3, 57, 0)] }), S()).backing.needW, 68);
    const f = Y.finishing(fx.state({ shapes: [sq3], pieces: [fx.at(sq3, 34.3, 0)] }), S());                 // box 37.3 wide
    assert.equal(f.backing.needW, 45.375); assert.equal(f.batting.w, 45.375); assert.deepEqual(f.backing.standard, { panels: 2, panelLength: 44, inches: 88, yards: 2.5 }); });
  test('yardage: finishing is left out when making several', () => assert.equal(Y.finishing(fx.state({}), S({ copies: 2 })), null));

  // ---------------------------------------------------------------- the binding as a fabric's row (B1)
  const QUILT_60 = { w: 60, h: 60 };
  test('binding row: strips times the strip width', () => {
    const at42 = S({ width: 42 }), strips = Y.binding(60, 60, at42).strips;   // 2 × 120 + 12 = 252″ in strips of 42″ less a 2½″ join: 7
    assert.equal(strips, 7);
    assert.deepEqual(Y.bindingRow(QUILT_60, at42, 'A', 'yd'), { fabricId: 'A', binding: true, bindingPlan: Y.binding(60, 60, at42), count: 1, pieceIds: [], reversed: false, recipe: null,
      flags: { template: false, odd: false }, cuts: strips, strips, stripHeight: 2.5, lengthUsed: strips * 2.5, perStrip: null, usedWidth: null, spare: 0,
      join: null, tooBig: false, unit: 'yd', width: 42, unitMiss: false });
    const narrow = Y.bindingRow(QUILT_60, S({ width: 42, bindingStrip: 2.25 }), 'A', 'yd');
    assert.deepEqual([narrow.stripHeight, narrow.lengthUsed], [2.25, strips * 2.25]);
  });
  test('binding row: a fat quarter plans at 20″', () => {
    const row = Y.bindingRow(QUILT_60, S({ width: 42 }), 'A', 'fatQuarter'), strips = Y.binding(60, 60, S({ width: 20 })).strips;
    assert.equal(strips, 15);                                             // 249½″ in 17½″ lengths
    assert.deepEqual([row.unit, row.width, row.strips, row.cuts, row.lengthUsed], ['fatQuarter', 20, strips, strips, strips * 2.5]);
  });
  test('binding row: a jelly roll plans at the fabric width, never over 42″', () => {
    const at = (width) => Y.bindingRow(QUILT_60, S({ width }), 'A', 'jellyRoll');
    assert.deepEqual([at(40).width, at(40).strips], [40, Y.binding(60, 60, S({ width: 40 })).strips]);
    assert.deepEqual([at(60).width, at(60).strips], [42, Y.binding(60, 60, S({ width: 42 })).strips]);
  });
  test('binding row: none for charm squares or a layer cake', () => {
    assert.equal(Y.bindingRow(QUILT_60, S(), 'A', 'charm'), null);
    assert.equal(Y.bindingRow(QUILT_60, S(), 'A', 'layerCake'), null);
  });
  test('binding row: one rule says which units can carry a binding, and bindingRow follows it', () => {
    const units = ['yd', 'fatQuarter', 'charm', 'layerCake', 'jellyRoll'];
    assert.deepEqual(units.map((u) => Y.holdsBinding(u)), [true, true, false, false, true]);
    assert.deepEqual(units.map((u) => Y.bindingRow(QUILT_60, S(), 'A', u) !== null), units.map((u) => Y.holdsBinding(u)));
  });

  // Sharing whole precuts across rows, including the binding.
  const OWN_SQUARES = [rowOf(1, 2.5), rowOf(1, 1.5)];                       // cut 3″ and 2″: alone one charm square each, together one
  test('amounts: a charm-square fabric whose cuts share their squares says so', () => {
    const fabric = fabricOf(OWN_SQUARES, settings, 'charm');
    assert.deepEqual(fabric.amount, { unit: 'charm', value: 1, usedInches: 5, atLeast: false });
    assert.equal(fabric.sharesPrecuts, true);
    assert.equal(fabricOf(OWN_SQUARES, settings, 'layerCake').sharesPrecuts, true);
  });
  test('amounts: one cut size does not share', () => {
    const fabric = fabricOf([rowOf(4, 2.5)], settings, 'charm');           // four 3″ squares, one to a charm square
    assert.equal(fabric.amount.value, 4);
    assert.equal(fabric.sharesPrecuts, false);
  });
  test('amounts: fat quarters can share across rows, yardage uses continuous cloth', () => {
    assert.equal(fabricOf(OWN_SQUARES, settings, 'yd').sharesPrecuts, false);
    assert.equal(fabricOf(OWN_SQUARES, settings, 'fatQuarter').sharesPrecuts, true);
    const rows = [rowOf(2, 19.5, 3), rowOf(2, 17.5, 11.5)];
    const spare = fabricOf(rows, S({ waste: 25 }), 'fatQuarter');
    assert.equal(spare.amount.value, 3);
    assert.equal(spare.sharesPrecuts, true, 'the third fat quarter covers waste');
    assert.equal(fabricOf([rowOf(2, 19.5, 10), rowOf(2, 17.5, 11.5)]).sharesPrecuts, false);
  });
  test('amounts: binding strips share a fat quarter with patchwork', () => {
    const binding = Y.bindingRow({ w: 12, h: 12 }, noWaste, 'A', 'fatQuarter');
    const top = Y.planRow(row({ cutW: 20, cutH: 7.5 }, 1), noWaste, 'fatQuarter');
    const [fabric] = Y.fabricAmounts([top, binding], noWaste);
    assert.deepEqual([binding.strips, fabric.amount.value, fabric.sharesPrecuts], [4, 1, true]);
  });
  test('amounts: a row too big for its precut square, handed in directly, does not make the fabric share', () => {
    const fabric = fabricOf([rowOf(1, 6)], settings, 'charm');             // cut 6½″: wider than a charm square, so its strips each take one
    assert.equal(fabric.amount.atLeast, true);
    assert.equal(fabric.sharesPrecuts, false);
  });
  test('amounts: two rows can share one jelly roll strip', () => {
    const rows = [rowOf(1, 1), rowOf(1, 0.5)];                             // cut 1½″ and 1″: one 2½″ jelly roll strip holds both, where one strip each would be two
    assert.equal(fabricOf(rows, settings, 'jellyRoll').amount.value, 1);
    assert.equal(fabricOf(rows, settings, 'jellyRoll').sharesPrecuts, true);
    assert.equal(fabricOf(rows, settings, 'charm').sharesPrecuts, true);
  });

  // Strip sharing (C2)
  // Use the same shape counts as the guide. Construct independent cut rows
  // in the specified order so the yardage check never depends on guide sorting.
  const trianglesOf = (type, count, size) => rowOfShape(fx.shape(type, { size }), count);
  const byYard = (rows) => ({ rows, s: settings, unit: 'yd' });
  function sharingCase(name) {
    const rows = fx.stripSharing[name].map(([type, params, count]) => rowOfShape(fx.shape(type, params), count));
    if (name === 'G' || name === 'H') return { rows, s: name === 'G' ? noWaste : settings, unit: 'fatQuarter' };
    return byYard(rows);
  }
  function shared({ rows, s, unit }) {
    const planned = Y.planFabric(rows, s, unit);
    return { rows: planned, amount: Y.fabricAmounts(planned, s)[0].amount };
  }
  const layoutOf = (r) => [r.strips, r.lengthUsed, r.usedWidth];
  const EPS = Q.cutPlan.tolerance;

  test('sharing: full-width rows never copy the remaining candidate list', () => {
    let copied = 0;
    class Plan extends Array {
      slice(...args) {
        const result = super.slice(...args);
        if (typeof this[0] === 'number') copied += result.length;
        return result;
      }
    }
    const full = Y.planRow(rowOf(1, settings.width - 0.5, 2), settings);
    const rows = Y.shareStrips(Plan.from({ length: 128 }, () => full));
    assert.ok(rows.every(row => row.strips === 1 && !row.takes && !row.gives));
    assert.equal(copied, 0);
  });

  test('sharing: a full last strip counts as a full strip (case A)', () => {
    const { rows: [big, small], amount } = shared(sharingCase('A'));
    assert.deepEqual([layoutOf(big), big.takes], [[2, 25, null], undefined]);
    assert.deepEqual(big.gives, [{ to: 1, name: 'square', cutW: 2.5, cutH: 2.5, endW: 2.5, endH: 12.5, lastEnd: 0, lastEndW: 0, fullEnds: 2, perFullEnd: 5, cuts: 10, trimTo: null }]);
    assert.deepEqual([layoutOf(small), small.takes, small.gives], [[0, 0, null], { from: 0, cuts: 10, ends: 2 }, undefined]);
    assert.deepEqual(amount, { unit: 'yd', value: 0.875, usedInches: 25, atLeast: false });   // 25 + 2.5 (10%) = 27.5; ÷ 36 = 0.76
    assert.equal(shared({ ...sharingCase('A'), s: noWaste }).amount.value, 0.75);             // 25 + 2 = 27; unshared 27.5 + 2 = 29.5, ⅞ yd
  });
  test('sharing: nothing to share when the cut does not fit (case B, guard)', () => {
    const c = sharingCase('B');                                          // what is left is 2½″ wide; the cut is 3½″ either way
    assert.deepEqual(Y.planFabric(c.rows, c.s, c.unit), c.rows.map((r) => Y.planRow(r, c.s)));
  });
  test('sharing: a row takes from as few strips as it needs (case C)', () => {
    const { rows: [big, middle, small], amount } = shared(sharingCase('C'));
    assert.deepEqual(big.gives, [{ to: 1, name: 'square', cutW: 2.5, cutH: 2.5, endW: 2.5, endH: 12.5, lastEnd: 0, lastEndW: 0, fullEnds: 1, perFullEnd: 5, cuts: 4, trimTo: null }]);
    assert.deepEqual([layoutOf(middle), middle.takes], [[0, 0, null], { from: 0, cuts: 4, ends: 1 }]);
    assert.deepEqual([layoutOf(small), small.takes, small.gives], [[1, 2, 40], undefined, undefined]);
    assert.deepEqual(amount, { unit: 'yd', value: 0.875, usedInches: 27, atLeast: false });   // 27 + 2.7 = 29.7; ÷ 36 = 0.825; unshared 29.5, 1 yd
  });
  test('sharing: a row takes only when it saves a strip (case D)', () => {
    const { rows: [big, passed, small], amount } = shared(sharingCase('D'));
    assert.deepEqual([layoutOf(passed), passed.takes], [[1, 2.5, 40], undefined], 'sixteen 2½″ squares keep their strip after taking ten');
    assert.deepEqual(big.gives, [{ to: 2, name: 'square', cutW: 2, cutH: 2, endW: 2.5, endH: 12.5, lastEnd: 0, lastEndW: 0, fullEnds: 1, perFullEnd: 6, cuts: 6, trimTo: null }]);
    assert.deepEqual([layoutOf(small), small.takes], [[0, 0, null], { from: 0, cuts: 6, ends: 1 }]);
    assert.deepEqual(amount, { unit: 'yd', value: 0.875, usedInches: 27.5, atLeast: false });   // unshared 29.5, 1 yd
  });
  test('sharing: a row that took gives from the strips it has left (case E)', () => {
    const { rows: [big, middle, small], amount } = shared(sharingCase('E'));
    assert.deepEqual(big.gives, [{ to: 1, name: 'square', cutW: 2.5, cutH: 2.5, endW: 2.5, endH: 12.5, lastEnd: 0, lastEndW: 0, fullEnds: 2, perFullEnd: 5, cuts: 10, trimTo: null }]);
    assert.deepEqual([layoutOf(middle), middle.takes], [[1, 2.5, null], { from: 0, cuts: 10, ends: 2 }]);
    assert.deepEqual(middle.gives, [{ to: 2, name: 'square', cutW: 2, cutH: 2, endW: 0, endH: 2.5, lastEnd: 7, lastEndW: 15, fullEnds: 0, perFullEnd: 0, cuts: 7, trimTo: 2 }]);
    assert.deepEqual([layoutOf(small), small.takes], [[0, 0, null], { from: 1, cuts: 7, ends: 1 }]);
    assert.deepEqual(amount, { unit: 'yd', value: 0.875, usedInches: 27.5, atLeast: false });   // unshared 32, 1 yd
  });
  test('sharing: a rectangle is turned in what is left when that way takes more (case F, Churn Dash navy)', () => {
    const { rows: [triangles, rectangles], amount } = shared(sharingCase('F'));
    assert.deepEqual(layoutOf(triangles), [3, 14.625, null]);
    assert.deepEqual(triangles.gives, [{ to: 1, name: 'rectangle', cutW: 2.5, cutH: 4.5, endW: 1, endH: 4.875, lastEnd: 12, lastEndW: 30.25, fullEnds: 0, perFullEnd: 0, cuts: 12, trimTo: 4.5 }]);
    assert.deepEqual([layoutOf(rectangles), rectangles.takes, rectangles.cuts, rectangles.perStrip], [[3, 7.5, null], { from: 0, cuts: 12, ends: 1 }, 36, 8]);
    assert.deepEqual(amount, { unit: 'yd', value: 0.75, usedInches: 22.125, atLeast: false });   // 22.125 × 1.1 = 24.34; ÷ 36 = 0.68; unshared 27⅛″, ⅞ yd
  });
  test('sharing: what is left is trimmed only with one row of cuts across', () => {
    assert.equal(shared(sharingCase('F')).rows[0].gives[0].trimTo, 4.5);   // 4⅞″ holds one 4½″ row
    const sawtoothCream = shared(byYard([trianglesOf('qst', 36, 6), rowOf(36, 3)])).rows[0];   // 7¼″ strips holding two 3½″ rows
    assert.deepEqual([sawtoothCream.gives[0].cuts, sawtoothCream.gives[0].endH, sawtoothCream.gives[0].trimTo], [8, 7.25, null]);
  });
  test('sharing: a fat-quarter fabric shares its strips (case G)', () => {
    const { rows: [big, small], amount } = shared(sharingCase('G'));
    assert.deepEqual(big.gives, [{ to: 1, name: 'square', cutW: 3.5, cutH: 3.5, endW: 0.5, endH: 6.5, lastEnd: 3, lastEndW: 13.5, fullEnds: 0, perFullEnd: 0, cuts: 3, trimTo: 3.5 }]);
    assert.deepEqual([layoutOf(small), small.takes], [[1, 3.5, 10.5], { from: 0, cuts: 3, ends: 1 }]);
    assert.deepEqual(amount, { unit: 'fatQuarter', value: 1, usedInches: 16.5, atLeast: false });   // 13 + 3½ fits one fat quarter's 17½″; unshared 20″, 2
    assert.equal(shared({ ...sharingCase('G'), s: settings }).amount.value, 2);                    // 16.5 × 1.1 = 18.15 > 17½
  });
  test('sharing: a fat-quarter fabric fallen back to the yard shares by the yard (case H)', () => {
    const { rows: [big, small], amount } = shared(sharingCase('H'));
    assert.deepEqual([big.unit, big.unitMiss, layoutOf(big)], ['yd', true, [1, 18.5, null]]);
    assert.deepEqual(big.gives, [{ to: 1, name: 'square', cutW: 5.5, cutH: 5.5, endW: 3, endH: 18.5, lastEnd: 1, lastEndW: 21.5, fullEnds: 0, perFullEnd: 0, cuts: 1, trimTo: null }]);
    assert.deepEqual([layoutOf(small), small.takes], [[0, 0, null], { from: 0, cuts: 1, ends: 1 }]);
    assert.deepEqual(amount, { unit: 'yd', value: 0.625, usedInches: 18.5, atLeast: false });   // 18.5 + 2 = 20.5; ÷ 36 = 0.57
  });
  test('sharing: a row of squares cut into triangles takes them as squares (case I)', () => {
    const { rows: [big, triangles], amount } = shared(sharingCase('I'));
    assert.deepEqual(big.gives, [{ to: 1, name: 'square', cutW: 2.875, cutH: 2.875, endW: 2.5, endH: 12.5, lastEnd: 4, lastEndW: 15, fullEnds: 0, perFullEnd: 0, cuts: 4, trimTo: null }]);
    assert.deepEqual([triangles.recipe.name, layoutOf(triangles), triangles.takes], ['triangle', [0, 0, null], { from: 0, cuts: 4, ends: 1 }]);
    assert.deepEqual(amount, { unit: 'yd', value: 0.5, usedInches: 12.5, atLeast: false });     // unshared 15⅜″, ½ yd as well
  });
  test('sharing: one full strip gives (case K)', () => {
    const { rows: [big, small], amount } = shared(sharingCase('K'));
    assert.deepEqual(big.gives, [{ to: 1, name: 'square', cutW: 2.5, cutH: 2.5, endW: 2.5, endH: 12.5, lastEnd: 0, lastEndW: 0, fullEnds: 1, perFullEnd: 5, cuts: 5, trimTo: null }]);
    assert.deepEqual([layoutOf(small), small.takes], [[0, 0, null], { from: 0, cuts: 5, ends: 1 }]);
    assert.deepEqual(amount, { unit: 'yd', value: 0.5, usedInches: 12.5, atLeast: false });
  });
  test('sharing: a join, a template, an angled strip and a row too big are left alone (guard)', () => {
    // Each fixture leaves room in what is left of the giving row's strips for the other row's cuts, so each would share
    // if its row were let in; fixtureHolds checks the fixture is the row it names.
    const house = fx.custom([[0, 0], [3, 0], [3, 2], [1.5, 3], [0, 2]]), bigHouse = fx.custom([[0, 0], [12, 0], [12, 8], [6, 12], [0, 8]]);
    const kindAt = (at, kind) => (planned) => planned[at].recipe.kind === kind;
    const mixes = [
      ['a join gives nothing', [rowOf(2, 55, 12), rowOf(10, 2)], (planned) => planned[0].join !== null],
      ['a template gives nothing', [rowOfShape(bigHouse, 2), rowOf(10, 2)], kindAt(0, 'template')],
      ['a template takes nothing', [rowOf(1, 12), rowOfShape(house, 4)], kindAt(1, 'template')],
      ['an angled strip gives nothing', [rowOfShape(fx.shape('equilateral', { size: 12 }), 1), rowOf(10, 2)], kindAt(0, 'strip')],
      ['an angled strip takes nothing', [rowOf(1, 12), rowOfShape(fx.shape('equilateral', { size: 2 }), 4)], kindAt(1, 'strip')],
      ['a row too big gives nothing', [trianglesOf('hst', 2, 43), rowOf(10, 2)], (planned) => planned[0].tooBig],
    ];
    const planned = mixes.map(([, rows]) => Y.planFabric(rows, settings, 'yd'));
    assert.deepEqual(mixes.filter(([, , fixtureHolds], i) => !fixtureHolds(planned[i])).map(([what]) => what), [], 'fixtures that are not the row they name');
    assert.deepEqual(mixes.filter((_, i) => planned[i].some((r) => r.gives || r.takes)).map(([what]) => what), [], 'mixes that share');
  });
  test('sharing: precut squares and jelly rolls keep today\'s rows (case J, guard)', () => {
    const today = (rows, unit) => rows.map((r) => Y.planRow(r, settings, unit));
    const jelly = [rowOf(3, 2), rowOf(30, 1.5)];
    assert.deepEqual(Y.planFabric(jelly, settings, 'jellyRoll'), today(jelly, 'jellyRoll'));
    for (const unit of ['charm', 'layerCake']) assert.deepEqual(Y.planFabric(OWN_SQUARES, settings, unit), today(OWN_SQUARES, unit), unit);
  });
  test('sharing: shareStrips leaves its input as it was', () => {
    const planned = sharingCase('A').rows.map((r) => Y.planRow(r, settings)), before = JSON.stringify(planned);
    const after = Y.shareStrips(planned);
    assert.equal(JSON.stringify(planned), before);
    assert.ok(after[0].gives, 'it shares');
    assert.deepEqual(after.map((r) => r.recipe.key), planned.map((r) => r.recipe.key), 'in the same order');
    assert.ok(after.every((r, i) => r !== planned[i]), 'as new rows');
  });

  // Strip-sharing properties. seeded(seed) a seeded generator (mulberry32), so a failing mix can be made again; mixRows(random)
  // the rows of two to six cut sizes of squares, rectangles and half- and quarter-square triangles finishing 1″ to 12″, 1 to 60
  // pieces each, all of which fit a fat quarter.
  function seeded(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const pick = (random, list) => list[Math.floor(random() * list.length)];
  const MIX_SIZES = Array.from({ length: 23 }, (_, i) => 1 + i / 2);
  function mixRows(random) {
    const shapes = fx.many(2 + Math.floor(random() * 5), () => {
      const type = pick(random, ['square', 'rectangle', 'hst', 'qst']);
      return type === 'rectangle' ? fx.shape(type, { w: pick(random, MIX_SIZES), h: pick(random, MIX_SIZES) }) : fx.shape(type, { size: pick(random, MIX_SIZES) });
    });
    const pieces = shapes.flatMap((shape) => fx.many(1 + Math.floor(random() * 60), () => fx.piece(shape, { fabricId: 'A' })));
    return Q.cutPlan.rows(fx.state({ shapes, fabrics: [fx.fabric('A', 'A')], pieces }), settings).rows;
  }
  // Every strip, own cut and taken cut of one fabric's planned rows as a rectangle on a sheet the rows' width wide: the rows'
  // strips one after another in row order, a row's own cuts side by side from each strip's start, and a giving row's given cuts
  // in columns across what is left of its strips, the last strip first, then its full strips from the first. Returns what is
  // wrong: a given cut that is not the taking row's cut, cuts that do not fit where gives says, a row whose rectangles do not
  // number its cuts, a rectangle outside the strips, and rectangles that overlap.
  function layoutProblems(rows) {
    const W = rows[0].width, rects = [], counts = rows.map(() => 0), stripsOf = rows.map(() => []), problems = [];
    let y = 0;
    rows.forEach((r, i) => {
      const along = Math.abs(r.stripHeight - r.recipe.cutH) <= EPS ? r.recipe.cutW : r.recipe.cutH;
      let own = r.cuts - (r.takes ? r.takes.cuts : 0);
      for (let s = 0; s < r.strips; s++, y += r.stripHeight) {
        const n = Math.min(r.perStrip, own);
        own -= n;
        for (let k = 0; k < n; k++) rects.push({ x: k * along, y, w: along, h: r.stripHeight });
        counts[i] += n;
        stripsOf[i].push({ y, h: r.stripHeight, used: n * along });
      }
    });
    rows.forEach((r, i) => {
      const gives = Y.givesOfRow(r);
      if (!gives.length) return;
      const strips = stripsOf[i];
      const full = Y.cutsInLastStrip(r) === r.perStrip ? strips : strips.slice(0, -1);
      for (const g of gives) {
        const taker = rows[g.to].recipe;
        if (!(g.cutW === taker.cutW && g.cutH === taker.cutH) && !(g.cutW === taker.cutH && g.cutH === taker.cutW)) {
          problems.push('row ' + i + ' gives another cut');
        }
        const fill = (strip, most) => {
          const across = Q.cutPlan.fitsAcross(strip.h, g.cutH);
          const columns = Q.cutPlan.fitsAcross(W - strip.used, g.cutW);
          let n = 0;
          for (let q = 0; q < columns && n < most; q++) {
            for (let p = 0; p < across && n < most; p++, n++) {
              rects.push({ x: strip.used + q * g.cutW, y: strip.y + p * g.cutH, w: g.cutW, h: g.cutH });
            }
          }
          if (n > 0) {
            strip.used += Math.ceil(n / across) * g.cutW;
            if (g.trimTo !== null) strip.h = Math.min(strip.h, g.trimTo);
          }
          return n;
        };
        let left = g.cuts - (g.lastEnd ? fill(strips[strips.length - 1], g.lastEnd) : 0);
        const start = g.fullStart || 0;
        for (let k = 0; k < g.fullEnds && left > 0; k++) left -= fill(full[start + k], Math.min(left, g.perFullEnd));
        if (left !== 0) problems.push('row ' + i + ' gives ' + g.cuts + ' but ' + left + ' do not fit');
        counts[g.to] += g.cuts - left;
      }
    });
    rows.forEach((r, i) => { if (counts[i] !== r.cuts) problems.push('row ' + i + ' has ' + counts[i] + ' rectangles for ' + r.cuts + ' cuts'); });
    for (const q of rects) if (q.x < -EPS || q.y < -EPS || q.x + q.w > W + EPS || q.y + q.h > y + EPS) problems.push('outside: ' + JSON.stringify(q));
    for (let i = 0; i < rects.length && problems.length < 5; i++) for (let j = i + 1; j < rects.length; j++) {
      const p = rects[i], q = rects[j];
      if (p.x < q.x + q.w - EPS && q.x < p.x + p.w - EPS && p.y < q.y + q.h - EPS && q.y < p.y + p.h - EPS) problems.push('overlap ' + JSON.stringify([p, q]));
    }
    return problems;
  }
  test.each('sharing: cuts fit on the fabric without overlap',
    Object.keys(fx.stripSharing).map((label) => ({ label })), ({ label }) => {
      const rows = shared(sharingCase(label)).rows;
      assert.equal(rows.some((r) => r.gives), label !== 'B');
      assert.deepEqual(layoutProblems(rows), []);
    });
  test('sharing: generated mixes fit on the fabric without overlap', () => {
    const random = seeded(9);
    for (let i = 0; i < 50; i++) {
      const s = { ...settings, width: pick(random, [40, 42, 44]) };
      assert.deepEqual(layoutProblems(Y.planFabric(mixRows(random), s, 'yd')), [], 'mix ' + i);
    }
  });
  test('sharing: no generated mix needs more inches or more fat quarters than unshared', () => {
    const random = seeded(20261210), sharing = { yd: 0, fatQuarter: 0 };
    for (const unit of ['yd', 'fatQuarter']) {
      for (let i = 0; i < 300; i++) {
        const s = { ...settings, width: pick(random, [40, 42, 44]), waste: pick(random, [0, 10]) }, rows = mixRows(random), what = unit + ' mix ' + i;
        const alone = Y.fabricAmounts(rows.map((r) => Y.planRow(r, s, unit)), s)[0].amount;
        const planned = Y.planFabric(rows, s, unit), together = Y.fabricAmounts(planned, s)[0].amount;
        assert.equal(together.unit, unit, what);
        assert.ok(together.usedInches <= alone.usedInches + EPS, what + ': ' + together.usedInches + ' against ' + alone.usedInches);
        assert.ok(together.value <= alone.value, what + ': ' + together.value + ' against ' + alone.value);
        if (planned.some((r) => r.gives)) sharing[unit]++;
      }
    }
    assert.ok(sharing.yd > 0 && sharing.fatQuarter > 0, JSON.stringify(sharing));
  });

  // One home for a row's own cuts (C3 review): what is left of a row's strips and the guide's strip picture read one rule.
  test('sharing: a row\'s own cuts and its last strip\'s cuts have one rule, which what is left of its strips follows', () => {
    const [giver, middle] = shared(sharingCase('E')).rows;
    assert.deepEqual([giver, middle].map((r) => [Y.ownCuts(r), Y.cutsInLastStrip(r)]), [[6, 3], [10, 10]], 'a giver; a row that took 10 of its 20');
    const [f] = shared(sharingCase('F')).rows;
    assert.deepEqual([Y.ownCuts(f), Y.cutsInLastStrip(f)], [18, 2]);
    assert.equal(f.gives[0].lastEndW, f.width - Y.cutsInLastStrip(f) * Y.alongStrip(f), 'the last strip\'s width left');
    assert.equal(middle.gives[0].lastEndW, middle.width - Y.cutsInLastStrip(middle) * Y.alongStrip(middle), 'a row that took');
  });

  // ---------------------------------------------------------------- directional fabrics (R8)
  test('yardage directional: refuses 90° rotation in shorterLayout even when rotated uses less length', () => {
    const r = { ...row({ cutW: 6.5, cutH: 3.5 }, 22), directional: true };
    const p = Y.planRow(r, S());
    assert.deepEqual([p.stripHeight, p.perStrip, p.strips, p.lengthUsed, p.directional], [3.5, 6, 4, 14, true]);
    // 33 cuts: non-directional is 3 strips × 6.5 = 19.5 (⅝ yd), directional is 6 strips × 3.5 = 21 (¾ yd)
    const p33 = Y.planRow({ ...row({ cutW: 6.5, cutH: 3.5 }, 33), directional: true }, S());
    assert.deepEqual([p33.stripHeight, p33.strips, p33.lengthUsed], [3.5, 6, 21]);
    assert.equal(Y.fabricAmounts([p33], S())[0].amount.value, 0.75);
  });

  test('yardage directional: precuts refuse 90° rotation and fall back to yardage preserving directional', () => {
    // 10″ × 19″ on a 20″ × 17.5″ fat quarter: non-directional rotates to stripHeight=10 (fits), directional must miss
    const fqRow = row({ cutW: 10, cutH: 19 }, 1);
    const [fqNonDir] = Y.planFabric([fqRow], S(), 'fatQuarter');
    assert.equal(fqNonDir.unit, 'fatQuarter', 'non-directional rotates onto fat quarter');
    const [fqDir] = Y.planFabric([fqRow], S(), 'fatQuarter', { directional: true });
    assert.deepEqual([fqDir.unit, fqDir.unitMiss, fqDir.stripHeight, fqDir.directional], ['yd', true, 19, true]);

    // 2.5″ × 6.5″ on a 42″ × 2.5″ jelly roll: non-directional rotates to stripHeight=2.5 (fits), directional must miss
    const jrRow = row({ cutW: 2.5, cutH: 6.5 }, 2);
    const [jrNonDir] = Y.planFabric([jrRow], S(), 'jellyRoll');
    assert.equal(jrNonDir.unit, 'jellyRoll', 'non-directional rotates onto jelly roll');
    const [jrDir] = Y.planFabric([jrRow], S(), 'jellyRoll', { directional: true });
    assert.deepEqual([jrDir.unit, jrDir.unitMiss, jrDir.stripHeight, jrDir.directional], ['yd', true, 6.5, true]);
  });

  test('yardage directional: wide template is tooBig; horizontal rect joins; vertical rect cuts lengthwise', () => {
    const wideTpl = Y.planRow({ ...row({ kind: 'template', cutW: 41, cutH: 5 }, 2), directional: true }, S());
    assert.equal(wideTpl.tooBig, true, 'directional wide template refuses 90° rotation');

    const horiz = Y.planRow({ ...row({ cutW: 42.5, cutH: 3.5 }, 2), directional: true }, S());
    assert.equal(horiz.tooBig, false);
    assert.ok(horiz.join, 'directional horizontal cut > WOF joins end-to-end');
    assert.equal(horiz.stripHeight, 3.5);

    const vert = Y.planRow({ ...row({ cutW: 3.5, cutH: 42.5 }, 2), directional: true }, S());
    assert.deepEqual([vert.tooBig, vert.join, vert.stripHeight, vert.perStrip, vert.strips, vert.lengthUsed], [false, null, 42.5, 11, 1, 42.5]);
  });

  test('yardage directional: strip sharing refuses 90°-turned takes and preserves gives.directional on upright takes', () => {
    // Giver: 1 cut of 34″ × 8″ (1 strip, left.lastW = 6″, height = 8″).
    // Taker A: 1 cut of 7″ × 4″ — fits only if turned 90° (4″ × 7″ fits in 6″ × 8″), so directional MUST refuse!
    const giver = row({ cutW: 34, cutH: 8 }, 1);
    const takerTurnedOnly = row({ cutW: 7, cutH: 4 }, 1);
    const nonDir = Y.planFabric([giver, takerTurnedOnly], S(), 'yd');
    assert.ok(nonDir[0].gives, 'non-directional shares by turning taker 90°');
    assert.equal('directional' in nonDir[0].gives[0], false, 'non-directional gives omits directional');

    const dirRefused = Y.planFabric([giver, takerTurnedOnly], S(), 'yd', { directional: true });
    assert.equal(dirRefused[0].gives, undefined, 'directional refuses 90°-turned take');
    assert.equal(dirRefused[1].takes, undefined);

    // Taker B: 1 cut of 2.5″ × 6.5″ — fits upright in 6″ × 8″!
    const takerUpright = row({ cutW: 2.5, cutH: 6.5 }, 1);
    const dirAllowed = Y.planFabric([giver, takerUpright], S(), 'yd', { directional: true });
    assert.ok(dirAllowed[0].gives, 'directional shares upright take');
    assert.deepEqual([dirAllowed[0].gives[0].cutW, dirAllowed[0].gives[0].cutH, dirAllowed[0].gives[0].directional], [2.5, 6.5, true]);
    assert.equal(dirAllowed[1].strips, 0);
  });

  test('sharing (R11): one wide strip tail feeds multiple smaller rows without overlap, capped at 3 takers', () => {
    // At W=40″: 2 squares of 12″ (cut 12.5″) use 25″ of one 12.5″ strip, leaving 15″ × 12.5″.
    // Taker 1: 2 squares of 5″ (cut 5.5″) -> 1 column (5.5″ × 11″), leaving 9.5″ × 12.5″.
    // Taker 2: 6 squares of 3.5″ (cut 4″) -> 2 columns (8″ × 12″), leaving 1.5″ × 12.5″.
    const twoTakers = shared(byYard([rowOf(2, 12), rowOf(2, 5), rowOf(6, 3.5)]));
    const [giver, t1, t2] = twoTakers.rows;
    assert.equal(Y.givesOfRow(giver).length, 2, 'giver feeds two takers');
    assert.deepEqual(giver.gives.map(g => [g.to, g.cuts]), [[1, 2], [2, 6]]);
    assert.deepEqual([t1.strips, t1.takes], [0, { from: 0, cuts: 2, ends: 1 }]);
    assert.deepEqual([t2.strips, t2.takes], [0, { from: 0, cuts: 6, ends: 1 }]);
    assert.equal(twoTakers.amount.usedInches, 12.5, 'all three rows cut from the single 12.5″ strip (unshared 22″)');
    assert.deepEqual(layoutProblems(twoTakers.rows), []);

    // Cap at MAX_TAKERS_PER_GIVER (3): 1 square of 12″ leaves 27.5″ × 12.5″; four tiny rows each fit in 1 column,
    // so the first 3 take from the giver and the 4th keeps its own strip (unless one of the others takes or gives).
    const fourCandidates = Y.planFabric([rowOf(1, 12), rowOf(2, 4.5), rowOf(2, 3.5), rowOf(2, 2.5), rowOf(2, 1.5)], settings, 'yd');
    assert.equal(Y.givesOfRow(fourCandidates[0]).length, 3, 'capped at 3 takers per giver');
    assert.equal(fourCandidates[4].takes, undefined, '4th candidate is not packed onto the same giver strip');
    assert.deepEqual(layoutProblems(fourCandidates), []);
  });

  test('sharing (R11): multi-taker trimTo clears on shared strip, multi-strip fullStart, directional multi-taker, and transitive chain', () => {
    // 1. Non-final taker on same strip must not trim whole tail down to 7.5″ when Taker 2 needs 2 × 5.5″ = 11″ height.
    const trimmed = shared(byYard([rowOf(2, 12), rowOf(1, 7), rowOf(2, 5)]));
    assert.equal(Y.givesOfRow(trimmed.rows[0]).length, 2, 'both takers share the 12.5″ strip tail');
    assert.equal(trimmed.rows[0].gives[0].trimTo, null, 'non-final shared-strip give omits whole-tail trimTo');
    assert.deepEqual(layoutProblems(trimmed.rows), []);

    // 2. Multi-strip giver: 4 × 14.5″ (cut 15″) = 2 full strips, each leaving 10″ × 15″.
    // Taker 1 takes full strip 0 (fullStart omitted); Taker 2 takes full strip 1 (fullStart = 1) and keeps its trimTo.
    const multiStrip = shared(byYard([rowOf(4, 14.5), rowOf(2, 5.5), rowOf(3, 3.5)]));
    const [mg, mt1, mt2] = multiStrip.rows;
    assert.equal(Y.givesOfRow(mg).length, 2);
    assert.equal(mg.gives[0].fullStart, undefined);
    assert.equal(mg.gives[1].fullStart, 1);
    assert.deepEqual([mt1.strips, mt2.strips], [0, 0]);
    assert.deepEqual(layoutProblems(multiStrip.rows), []);

    // 3. Directional multi-taker: both takers keep directional: true and upright cutW × cutH.
    const dirMulti = Y.planFabric([row({ cutW: 12.5, cutH: 12.5 }, 2), row({ cutW: 3.5, cutH: 6.5 }, 1), row({ cutW: 3.5, cutH: 4.5 }, 2)], S(), 'yd', { directional: true });
    assert.equal(Y.givesOfRow(dirMulti[0]).length, 2);
    assert.deepEqual([dirMulti[0].gives[0].cutW, dirMulti[0].gives[0].cutH, dirMulti[0].gives[0].directional], [3.5, 6.5, true]);
    assert.deepEqual([dirMulti[0].gives[1].cutW, dirMulti[0].gives[1].cutH, dirMulti[0].gives[1].directional], [3.5, 4.5, true]);
    assert.equal(dirMulti[0].gives[0].trimTo, null, 'non-final directional taker on shared strip omits trimTo');
    assert.deepEqual(layoutProblems(dirMulti), []);

    // 4. Transitive chain: A gives to B and D; B (after taking 1 from A) still has 1 strip and gives to C.
    const chain = shared(byYard([rowOf(2, 12), rowOf(4, 10), rowOf(2, 4), rowOf(2, 3.5)]));
    assert.deepEqual(Y.givesOfRow(chain.rows[0]).map((g) => g.to), [1, 2]);
    assert.deepEqual(Y.givesOfRow(chain.rows[1]).map((g) => g.to), [3]);
    assert.deepEqual([chain.rows[1].strips, chain.rows[2].strips, chain.rows[3].strips], [1, 0, 0]);
    assert.deepEqual(layoutProblems(chain.rows), []);

    // 5. Three-taker multi-strip giver: Taker 1 on strip 0, Taker 2 and Taker 3 sharing strip 1 (both fullStart = 1).
    const threeTaker = shared(byYard([rowOf(4, 14.5), rowOf(2, 5.5), rowOf(2, 5), rowOf(3, 3.5)]));
    const [tg] = threeTaker.rows;
    assert.equal(Y.givesOfRow(tg).length, 3);
    assert.equal(tg.gives[0].fullStart, undefined);
    assert.equal(tg.gives[1].fullStart, 1);
    assert.equal(tg.gives[2].fullStart, 1);
    assert.equal(tg.gives[1].trimTo, null, 'Taker 2 shares strip 1 with Taker 3 so its trimTo clears');
    assert.deepEqual(layoutProblems(threeTaker.rows), []);
  });

  test('yardage (R20): mitre-tail seam redistribution and 45° diagonal border joins', () => {
    const s40 = { width: 40, seam: 0.25 };
    // 81.25″ × 4.5″ mitred border on 40″ WOF: greedy stub is 2.25″ (< 4.5 + 2 + 0.5 = 7″) -> redistributed to 3 × 27.5″.
    const mitred81 = Y.joinLayout(81.25, 4.5, 2, s40, { mitred: true });
    assert.deepEqual(mitred81.join, { fullStrips: 0, endPiece: 27.5, pieces: 3, trim: 'both' });
    assert.equal(mitred81.strips, 6);

    // Non-mitred 81.25″ × 4.5″ border keeps greedy 2 full strips + 2.25″ stub (since 2.25″ >= 1.5″).
    const plain81 = Y.joinLayout(81.25, 4.5, 2, s40, { mitred: false });
    assert.deepEqual(plain81.join, { fullStrips: 2, endPiece: 2.25, pieces: 3 });

    // 44″ × 4.5″ mitred border on 40″ WOF: greedy stub 4.5″ (< 7″) -> redistributed to 2 × 22.25″.
    const mitred44 = Y.joinLayout(44, 4.5, 2, s40, { mitred: true });
    assert.deepEqual(mitred44.join, { fullStrips: 0, endPiece: 22.25, pieces: 2 });

    // 47″ × 3.5″ mitred border on 40″ WOF: greedy stub 7.5″ (>= 3.5 + 2 + 0.5 = 6″) -> keeps 1 full strip + 7.5″.
    const mitred47 = Y.joinLayout(47, 3.5, 2, s40, { mitred: true });
    assert.deepEqual(mitred47.join, { fullStrips: 1, endPiece: 7.5, pieces: 2 });

    // 45° diagonal border join loses stripHeight (4.5″) per seam instead of 2·seam (0.5″):
    // 81.25 + 2 * 4.5 = 90.25″ across 3 equal pieces -> 30.125″ (30⅛″) each.
    const diagMitred81 = Y.joinLayout(81.25, 4.5, 2, s40, { mitred: true, diagonal: true });
    assert.deepEqual(diagMitred81.join, { fullStrips: 0, endPiece: 30.125, pieces: 3, trim: 'both', diagonal: true });
  });

  test('yardage: trim a joined mitred strip equally only when its cuts exceed the required length', () => {
    const strip = row({ name: 'mitred border strip', finished: [78.25, 4], cutW: 81.25, cutH: 4.5, mitredBorder: true }, 1);
    for (const seam of fx.seams) {
      const settings = S({ seam }), planned = Y.planRow(strip, settings);
      const { pieces, endPiece, trim } = planned.join;
      const sewn = pieces * endPiece - (pieces - 1) * 2 * seam;
      const excess = sewn > 81.25;
      assert.equal(trim, excess ? 'both' : undefined);
      const instruction = excess ? 'trim equally from both ends to 81¼″' : '81¼″ long when joined';
      assert.ok(Q.cuttingPage.rowText(planned, settings).detail.includes(instruction), instruction);
    }
  });

  test('yardage: diagonal joins keep both mitres clear after redistributing the pieces', () => {
    const opts = { mitred: true, diagonal: true }, settings = S({ width: 20 });
    const blocked = Y.joinLayout(47, 10.5, 4, settings, opts);
    assert.deepEqual([blocked.join, blocked.tooBig, blocked.minimumEnd], [null, true, 23]);
    // 20 + 18 + 20 less two 9″ overlaps makes 40″. Equal thirds
    // would put both end seams inside the clearance zone.
    const exact = Y.joinLayout(40, 9, 1, settings, opts);
    assert.deepEqual(exact.join, { fullStrips: 0, endPiece: 20, middle: [{ count: 1, length: 18 }],
      pieces: 3, diagonal: true });
    const fractional = Y.joinLayout(375.625, 17.75, 1, S({ width: 20.01, seam: 0.125 }), { mitred: true });
    assert.deepEqual([fractional.join.pieces, fractional.join.endPiece], [20, 20]);
    assert.near(fractional.join.middle.reduce((v, m) => v + m.length * m.count, 40) - 19 * 0.25, 375.625);
    const example = row({ name: 'mitred border strip', finished: [37, 8.5], cutW: 40, cutH: 9,
      mitredBorder: true, diagonalJoin: true }, 1);
    const planned = Y.planFabric([example], settings, 'fatQuarter')[0];
    assert.equal(planned.unit, 'fatQuarter');
    assert.ok(Q.cuttingPage.rowText(planned, settings).detail.includes('two ends 20″ each and 1 piece 18″ for the middle'));
    // Check the end lengths after cutting away any excess, across
    // exact, rounded and multi-piece runs including a split middle.
    for (const length of [27.875, 32, 33, 35.625, 40, 47, 50.125, 50.625, 66.375, 99]) {
      for (const width of [4.5, 8, 8.5, 9, 9.125, 10.5]) {
        const { join, tooBig } = Y.joinLayout(length, width, 1, settings, opts);
        const clear = 2 * width + 2;
        if (tooBig) {
          assert.ok(clear > 20 || length + width < 2 * clear);
          continue;
        }
        const total = length + (join.pieces - 1) * width;
        const excess = join.middle ? 0 : join.pieces * join.endPiece - total;
        const first = join.fullStrips ? 20 : join.endPiece - excess / 2;
        const last = join.fullStrips ? total - join.fullStrips * 20 : first;
        assert.ok(first >= clear && last >= clear && first <= 20 && last <= 20);
        if (join.middle) {
          assert.near(2 * first + join.middle.reduce((v, m) => v + m.length * m.count, 0), total);
          assert.ok(join.middle.every(m => m.length >= width + 1 && m.length <= 20));
        }
      }
    }
  });

  test('yardage: an impossible fat-quarter mitre switches to feasible yardage on screen and paper', () => {
    const square = fx.shape('square', { size: 24 });
    const state = fx.design(fx.state({ quilt: { width: 24, height: 24 }, shapes: [square],
      fabrics: [fx.fabric('Ink', 'A'), { ...fx.fabric('Gold', 'B'), boughtAs: 'fatQuarter' }],
      pieces: [fx.at(square, 0, 0, { fabricId: 'A' })] }));
    const edit = Q.borders.addBorder(state, { width: 10, fabricId: 'B', mitred: true, diagonalJoin: true }, Q.store.uid);
    const framed = Q.editCore.preview(state, edit), guide = Q.cuttingPage.build(framed);
    const gold = guide.fabrics[1], [border] = gold.rows;
    assert.deepEqual([border.unit, border.unitMiss, border.strips, border.join.endPiece], ['yd', true, 8, 28.75]);
    assert.near(2 * border.join.endPiece - border.stripHeight, 47);
    assert.deepEqual([gold.amount.usedInches, gold.buy.toBuy], [84, 2.625]);
    assert.ok(guide.checks.find(c => c.kind === 'unitMiss').text.includes('23″ at each end'));
    for (const print of [false, true]) {
      const page = Q.cuttingPage.guideHtml(guide, framed, () => '', { print });
      assert.ok(page.includes('2 pieces 28¾″') && page.includes('47″ long when joined'));
      assert.ok(!page.includes('4 pieces 19⅝″'));
    }
    // When even the bolt is too narrow for the joins, only free
    // fabric can turn lengthwise. A directional print needs a warning.
    const narrow = { ...framed, quilt: { ...framed.quilt, fabricWidth: 20 } };
    const single = Q.cuttingPage.build(narrow).fabrics[1].rows[0];
    assert.deepEqual([single.join, single.stripHeight, single.tooBig], [null, 47, false]);
    narrow.fabrics = narrow.fabrics.map(f => ({ ...f, directional: true }));
    const blocked = Q.cuttingPage.build(narrow), unavailable = blocked.fabrics[1].rows[0];
    assert.ok(unavailable.tooBig && !unavailable.join && blocked.fabrics[1].amount.atLeast);
    assert.ok(Q.cuttingPage.rowText(unavailable, blocked.settings).detail.includes('Choose wider fabric'));
    assert.ok(!Q.assemblyViews.html(narrow, blocked).includes('Use diagonal joins'));
  });

  test('yardage (R21): continuous 45° bias-tube binding solver, multi-square splits, and precut eligibility', () => {
    // Exact asymmetric 2-seam formula on 24″ square (2.5″ strip, ¼″ seam): 6 rows -> (6*23.25 + 0.5)*√2 - 2.5 ≈ 195.49″ (vs naive 230.4″).
    const y24 = Y.biasSquareYield(24, 2.5, 0.25);
    assert.near(y24, 140 * Math.SQRT2 - 2.5, 1e-9);
    assert.ok(24 * 24 / 2.5 - y24 > 34, 'prevents >34″ naive area overestimate on a 24″ square');

    // 50″ × 65″ throw quilt (need = 242″) on 40″ WOF: 1 square 25½″ (243.22″ >= 242″, while 25⅜″ yields 241.98″ < 242″).
    const s40 = { width: 40, bindingStrip: 2.5, seam: 0.25, backingExtra: 4 };
    const throwBias = Y.biasBinding(50, 65, s40);
    assert.equal(throwBias.grain, 'bias');
    assert.equal(throwBias.squares, 1);
    assert.equal(throwBias.squareSide, 25.5);
    assert.ok(throwBias.yieldInches >= 242);
    assert.ok(Y.biasSquareYield(25.375, 2.5, 0.25) < 242, '25.5″ is the minimal ⅛″ square');
    assert.equal(throwBias.yards, 0.875);

    // Fat-quarter cap (maxSide = 17.5″): 17.5″ max yield is ~92.96″, so 242″ splits into 3 equal bias squares <= 17.5″.
    const fqRow = Y.bindingRow({ w: 50, h: 65 }, s40, 'f1', 'fatQuarter', 'bias');
    assert.ok(fqRow, 'fat quarter supports multi-square continuous bias binding');
    assert.equal(fqRow.squares, 3);
    assert.ok(fqRow.squareSide <= 17.5);
    assert.equal(fqRow.strips, 3);

    // Large perimeter exceeding one 40″ WOF square (~608.8″) splits into 2 equal squares <= 40″.
    const hugeBias = Y.biasBinding(160, 160, s40);
    assert.equal(hugeBias.squares, 2);
    assert.ok(hugeBias.squareSide <= 40);
    assert.ok(hugeBias.yieldInches >= 2 * (160 + 160) + 12);

    // Precut eligibility: jelly roll holds straight binding, never 45° bias binding.
    assert.equal(Y.holdsBinding('yd', 'bias'), true);
    assert.equal(Y.holdsBinding('fatQuarter', 'bias'), true);
    assert.equal(Y.holdsBinding('jellyRoll', 'straight'), true);
    assert.equal(Y.holdsBinding('jellyRoll', 'bias'), false);
    assert.equal(Y.bindingRow({ w: 36, h: 36 }, s40, 'f1', 'jellyRoll', 'bias'), null);
  });
})();
