/* Q.cutPlan numbers, settings and outlines (js/cut-plan.js). Lengths are in inches. */
(function () {
  'use strict';

  const CP = Q.cutPlan, S0 = fx.cuttingSettings(), SEAMS = fx.seams;
  const R = (type, params, scale = 1, seam = 0.25) => CP.recipeFor(fx.shape(type, params), scale, seam);
  const C = (points, scale = 1, seam = 0.25) => CP.recipeFor(fx.custom(points), scale, seam);

  test('cut-plan: round only the stock up before trimming both 60° diamond widths', () => {
    const cut = R('angleDiamond', { side: 2.31, angle: 60 });
    assert.equal(cut.cutH, 2.625);
    assert.equal(cut.spacing, cut.trimStrip);
    assert.ok(Math.abs(cut.trimStrip - (2.31 * Math.sqrt(3) / 2 + 0.5)) < 1e-9);
  });

  test('cut-plan: matching blanks with distinct sewing lines need separate templates', () => {
    const a = C([[0, 0], [5.9998, 0], [0, 5.9996]]);
    const b = C([[0, 0], [6.0002, 0], [0, 5.9996]]);
    assert.deepEqual([a.kind, a.cutW, a.cutH], ['template', b.cutW, b.cutH]);
    assert.ok(a.key !== b.key);
  });

  test('cut-plan: directional templates keep the lexical order of the complete key from any corner', () => {
    // "0,10;" comes before "0,1;" even though "0,1" is the shorter token.
    const points = [[0, 1], [0, 10], [4, 10], [4, 0], [1, 0]];
    const fabric = { ...fx.fabric('Print', 'A'), directional: true };
    for (let i = 0; i < points.length; i++) {
      const start = points.slice(i).concat(points.slice(0, i));
      for (const outline of [start, start.slice().reverse()]) {
        const shape = fx.custom(outline), piece = fx.piece(shape, { fabricId: fabric.id });
        const state = fx.state({ fabrics: [fabric], shapes: [shape], pieces: [piece] });
        const [row] = CP.rows(state, S0).rows;
        assert.equal(row.recipe.key, 'tpl|dir|0,10;0,1;1,0;4,0;4,10|stock|4.5x10.5');
      }
    }
  });
  test('cut-plan: mirrored outlines walked backwards share grain up to half a degree', () => {
    const shape = fx.custom([[0, 1], [0, 10], [4, 10], [4, 0], [1, 0]]);
    const mirror = fx.custom([[0, 10], [4, 10], [4, 1], [3, 0], [0, 0]]);
    const rows = rotation => CP.rows(fx.state({ shapes: [shape, mirror],
      pieces: [fx.piece(shape, { rotation: 15 }), fx.piece(mirror, { rotation })] }), S0).rows;
    const pair = rows(344.5);
    assert.deepEqual(pair.map(r => [r.hand, r.reversed, r.recipe.drawing.grain.angle]),
      [[false, false, 15], [true, true, 15]]);
    assert.equal(pair[0].recipe.key, pair[1].recipe.key);
    assert.deepEqual(rows(344.499)[0].recipe.drawing.grain, { none: 'angles' });
  });
  test('cut-plan: symmetric templates use the smallest face-up turn for grain', () => {
    const h = Math.sqrt(3), points = [[0, h], [1, 0], [3, 0], [4, h], [3, 2 * h], [1, 2 * h]];
    const shapes = [fx.custom(points), fx.custom(points.slice(1).concat([points[0]]))];
    const pieces = shapes.map(shape => fx.piece(shape, { rotation: 17 }));
    const { rows } = CP.rows(fx.state({ shapes, pieces }), S0);
    assert.deepEqual(rows.map(r => [r.count, r.recipe.drawing.grain.angle]), [[2, 17]]);
  });

  // ---------------------------------------------------------------- settings
  test('cut-plan: settings from a file are repaired', () => assert.deepEqual(
    CP.settings({ seamAllowance: 0.3, fabricWidth: 0, wastePercent: '80', backingOverage: null, bindingStripWidth: 3, copies: 2.7 }),
    { seam: 0.25, width: 20, waste: 10, backingExtra: 4, bindingStrip: 2.5, copies: 2 }));

  test('cut-plan: good settings pass through', () => assert.deepEqual(
    CP.settings({ seamAllowance: 0.5, fabricWidth: 108, wastePercent: 0, backingOverage: 6, bindingStripWidth: 2.25, copies: 12 }),
    { seam: 0.5, width: 108, waste: 0, backingExtra: 6, bindingStrip: 2.25, copies: 12 }));

  test('cut-plan: settings repairs file values to the ranges it exports', () => {
    const R = CP.settingRanges, at = (v) => CP.settings({ seamAllowance: v, fabricWidth: v, wastePercent: v, backingOverage: v, bindingStripWidth: v, copies: v });
    assert.deepEqual([R.seamAllowance.choices, R.bindingStripWidth.choices], [SEAMS, [2.25, 2.5]]);
    const low = at(-1e9), high = at(1e9), ends = (s) => [s.width, s.waste, s.backingExtra, s.copies];
    assert.deepEqual(ends(low), [R.fabricWidth.min, R.wastePercent.min, R.backingOverage.min, R.copies.min]);
    assert.deepEqual(ends(high), [R.fabricWidth.max, R.wastePercent.max, R.backingOverage.max, R.copies.max]);
    assert.equal(R.copies.whole, true); });

  test('cut-plan: one table gives every setting its field, key, default and range', () => {
    const T = Q.cutPlan.settingFields;
    assert.deepEqual(T.map((f) => f.field), ['seamAllowance', 'fabricWidth', 'wastePercent', 'backingOverage', 'bindingStripWidth', 'copies']);
    assert.deepEqual(T.map((f) => f.key), ['seam', 'width', 'waste', 'backingExtra', 'bindingStrip', 'copies']);
    assert.deepEqual(Q.cutPlan.settingDefaults(), { seamAllowance: 0.25, fabricWidth: 40, wastePercent: 10, backingOverage: 4, bindingStripWidth: 2.5, copies: 1 });
    assert.deepEqual(CP.settings({}), S0);
    for (const f of T) assert.deepEqual(Q.cutPlan.settingRanges[f.field].choices, f.choices);
  });

  // ---------------------------------------------------------------- numbers
  test('cut-plan: roundUp to the step, with one tolerance', () => {
    assert.equal(CP.roundUp(3.8536, 0.125), 3.875); assert.equal(CP.roundUp(3.5, 0.125), 3.5);
    assert.equal(CP.roundUp(3.5000000004, 0.125), 3.5); assert.equal(CP.roundUp(3.50001, 0.125), 3.625);
    assert.equal(CP.roundUp(40.50000000000001 / 36, 0.125), 1.125); assert.equal(CP.roundUp(3.2222, 0.25), 3.25);
    assert.ok(Object.is(CP.roundUp(-0.01, 0.125), 0)); });

  test('cut-plan: snapEighth within 0.005, never to zero', () => {
    assert.equal(CP.snapEighth(3.5001), 3.5); assert.equal(CP.snapEighth(3.4951), 3.5);
    assert.equal(CP.snapEighth(8.38), 8.375); assert.equal(CP.snapEighth(0.13), 0.125);
    assert.equal(CP.snapEighth(3.47), 3.47); assert.equal(CP.snapEighth(0.003), 0.003); });

  test('cut-plan: formatInches and formatYards', () => {
    assert.equal(CP.formatInches(3.875), '3⅞″'); assert.equal(CP.formatInches(0.5), '½″'); assert.equal(CP.formatInches(10), '10″');
    assert.equal(CP.formatInches(3.9), 'about 3⅞″'); assert.equal(CP.formatInches(3.47), 'about 3½″'); assert.equal(CP.formatInches(0.03), 'about ⅛″');
    assert.equal(CP.formatInches(0), '0″'); assert.equal(CP.formatInches(44.0000000001), '44″');
    assert.equal(CP.formatYards(1.125), '1⅛ yd'); assert.equal(CP.formatYards(0.5), '½ yd'); assert.equal(CP.formatYards(3), '3 yd'); assert.equal(CP.formatYards(0), '0 yd'); });

  test('readNumber: the size boxes\' forms, 0, and nothing else', () => {
    assert.deepEqual(['0', '2', '2.5', '2,5', '3/4', '1 1/2', '1-1/2', '1½', '½', ' 3 '].map(CP.readNumber), [0, 2, 2.5, 2.5, 0.75, 1.5, 1.5, 1.5, 0.5, 3]);
    for (const bad of ['2″', '2 yd', '-1', '1e3', '', 'abc', '3/2', '9'.repeat(400)]) assert.equal(CP.readNumber(bad), null, bad);
  });

  // ---------------------------------------------------------------- outlines and strips
  test('cut-plan: cleanOutline drops doubled points and refuses broken outlines', () => {
    assert.deepEqual(CP.cleanOutline([[0, 0], [3, 0], [3, 0.0005], [3, 3], [0, 3], [0, 0]]), [[0, 0], [3, 0], [3, 3], [0, 3]]);
    assert.equal(CP.cleanOutline([[0, 0], [NaN, 0], [3, 3]]), null); assert.equal(CP.cleanOutline([[0, 0], [1, 1]]), null);
    assert.equal(CP.cleanOutline([[0, 0], [1, 1], [2, 2]]), null); assert.equal(CP.cleanOutline(null), null); });

  test('cut-plan: perStrip for straight cuts and angled strips', () => {
    assert.equal(CP.perStrip({ kind: 'rect' }, 40, 5.5), 7); assert.equal(CP.perStrip({ kind: 'rect' }, 40, 4), 10);
    assert.equal(CP.perStrip({ kind: 'strip', lead: 1.299038, advance: 2.598076 }, 40), 14);
    assert.equal(CP.perStrip({ kind: 'strip', lead: 10.5, advance: 30.759145 }, 40), 0); });

  // ---------------------------------------------------------------- fixtures
  test('cut-plan: fixtures place pieces by their top-left corner, with unique ids', () => {
    const sq = fx.shape('square', { size: 3 }), p = fx.at(sq, 2, 5), q = fx.piece(sq);
    assert.deepEqual(Q.geo.bounds(Q.geo.pieceWorldPoints(p, sq)), { minX: 2, minY: 5, maxX: 5, maxY: 8, w: 3, h: 3 });
    assert.ok(p.id !== q.id); assert.deepEqual(fx.state({}).pieces, []); assert.equal(fx.state({}).quilt.width, 36); });

  // ---------------------------------------------------------------- rectangles
  test('cut-plan: 3″ square is cut 3½″', () => { const r = R('square', { size: 3 });
    assert.equal(r.kind, 'rect'); assert.equal(r.cutW, 3.5); assert.equal(r.cutH, 3.5); assert.equal(r.piecesPerCut, 1);
    assert.deepEqual(r.finished, [3]); assert.equal(r.odd, false); assert.equal(r.name, 'square'); });
  test('cut-plan: 6×3 and 3×6 rectangles are one cut', () => { const a = R('rectangle', { w: 6, h: 3 }), b = R('rectangle', { w: 3, h: 6 });
    assert.equal(a.key, b.key); assert.equal(a.cutW, 6.5); assert.equal(a.cutH, 3.5); assert.deepEqual(a.finished, [6, 3]); assert.equal(a.name, 'rectangle'); });
  test('cut-plan: a hair off an eighth is snapped', () => assert.equal(R('square', { size: 3 }, 1.16667).cutW, 4));
  test('cut-plan: off-grid sizes round up; odd past 1/16″', () => {
    assert.equal(R('square', { size: 3.47 }).cutW, 4); assert.equal(R('square', { size: 3.47 }).odd, false);
    assert.equal(R('square', { size: 3.9 }).cutW, 4.5); assert.equal(R('square', { size: 3.9 }).odd, true); });
  test('cut-plan: seam allowance ½″', () => assert.equal(R('square', { size: 3 }, 1, 0.5).cutW, 4));
  test('cut-plan: a square saved with a blank size is cut 3½″', () => assert.equal(R('square', { size: 0 }).cutW, 3.5));
  test('cut-plan: drawn four right angles are a plain square or rectangle, either direction', () => {
    const a = C([[0, 0], [3, 0], [3, 3], [0, 3]]), b = C([[0, 3], [3, 3], [3, 0], [0, 0]]);
    assert.equal(a.kind, 'rect'); assert.equal(a.name, 'square'); assert.equal(a.cutW, 3.5); assert.equal(a.key, b.key);
    assert.equal(C([[2, 0], [5, 3], [3, 5], [0, 2]]).kind, 'rect'); assert.equal(C([[2, 0], [5, 3], [3, 5], [0, 2]]).cutW, 4.75); });
  test('cut-plan: a 3 × 3 rectangle, a drawn 3″ square and a 3″ square are one row', () => {
    const k = R('square', { size: 3 }).key; assert.equal(R('rectangle', { w: 3, h: 3 }).key, k); assert.equal(C([[0, 0], [3, 0], [3, 3], [0, 3]]).key, k);
    assert.deepEqual(R('rectangle', { w: 3, h: 3 }).finished, [3]); assert.equal(R('rectangle', { w: 3, h: 3 }).name, 'square'); });

  // ---------------------------------------------------------------- templates
  test('cut-plan: a point sharper than 29° is cut flat one seam allowance beyond it', () => { const r = R('isoTriangle', { w: 2, h: 6 });
    assert.equal(r.kind, 'template'); assert.equal(r.exactW, 6.5); assert.equal(r.cutW, 6.5); assert.near(r.exactH, 2.5902, 1e-3); assert.equal(r.cutH, 2.625);
    assert.equal(r.odd, false); });
  test('cut-plan: needle points are blunted, not ballooned', () => { const r = R('isoTriangle', { w: 0.5, h: 12 });
    assert.equal(r.cutW, 12.5); assert.equal(r.cutH, 1.125); });
  test('cut-plan: doubled points never collapse the box', () => {
    assert.equal(R('drunkardsPath', { size: 3, r: 3 }).cutW, 3.5); assert.equal(R('drunkardsPath', { size: 4, r: 4 }).cutW, 4.5);
    const r = C([[0, 0], [3, 0], [3, 0], [3, 2], [1, 3], [0, 3], [0, 0]]); assert.equal(r.cutW, 3.5); assert.equal(r.cutH, 3.5); });
  test('cut-plan: a template\'s patch is the box of its cutting line', () => {
    const r = R('hexagon', { side: 2 });
    // Each tip extends the seam divided by sin(60°). Each flat gains the seam.
    assert.near(r.exactW, 4 + 1 / Math.sqrt(3), 1e-9);
    assert.near(r.exactH, 2 * Math.sqrt(3) + 0.5, 1e-9);
    assert.equal(r.cutW, 4.625); assert.equal(r.cutH, 4); });
  test('cut-plan: a template whose seam allowance overlaps itself gets a patch four seam allowances round', () => {
    const r = C(fx.ring(1.85, 2.15));
    assert.equal(r.kind, 'template'); assert.equal(r.exactW, 6); assert.equal(r.cutW, 6); assert.equal(r.cutH, 6); });
  test('cut-plan: a 4″ circle is cut 4½″, not 4⅝″', () => assert.equal(R('circle', { d: 4 }).cutW, 4.5));
  test('cut-plan: a notch does not grow the box', () => assert.equal(C([[0, 0], [2, 0], [2, 1], [1, 1], [1, 2], [0, 2]]).cutW, 2.5));
  test('cut-plan: templates carry their measurements', () => { const r = R('hexagon', { side: 2 });
    assert.equal(r.cutW, 4.625); assert.equal(r.cutH, 4); assert.deepEqual(r.measures, [['side', 2, false]]); assert.near(r.finished[0], 4, 1e-9);
    assert.deepEqual(R('hexagon', { side: 2 }, 2).measures, [['side', 4, false]]); assert.deepEqual(C([[0, 0], [3, 0], [0, 3]]).measures, []); });
  test('cut-plan: template measures are the values the shape is drawn with', () => {
    assert.deepEqual(R('drunkardsPath', { size: 3, r: 5 }).measures, [['square size', 3, false], ['curve radius', 3, false]]);
    assert.deepEqual(R('polygon', { sides: 6.6, side: 2 }).measures, [['sides', 7, true], ['side', 2, false]]); });
  test('cut-plan: template keys: same outline shares, different outline or scale does not', () => {
    const tri = [[0, 0], [3, 0], [0, 3]];
    assert.equal(C(tri).key, C(tri.map((p) => p.slice())).key); assert.ok(C(tri).key !== C(tri, 2).key);
    assert.ok(C(tri).key !== R('hexagon', { side: 2 }).key); assert.equal(R('hexagon', { side: 2 }).key, R('polygon', { sides: 6, side: 2 }).key); });
  test('cut-plan: a broken outline has no recipe', () => assert.equal(C([[0, 0], [NaN, 1], [2, 2]]), null));

  // ---------------------------------------------------------------- rows
  test('cut-plan: rows grouped per fabric, largest cut first, orphans reported', () => {
    const sq = fx.shape('square', { size: 3 }), re = fx.shape('rectangle', { w: 6, h: 3 }), bad = fx.custom([[0, 0], [Infinity, 0], [1, 1]]), navy = fx.fabric('Navy', 'A');
    const st = fx.state({ shapes: [sq, re, bad], fabrics: [navy], pieces: [
      ...fx.many(3, () => fx.piece(sq, { fabricId: 'A' })), ...fx.many(2, () => fx.piece(re, { fabricId: 'A' })),
      fx.piece(sq), fx.piece(sq, { fabricId: 'gone' }), { ...fx.piece(sq), id: 'orphan', shapeId: 'nope' }, { ...fx.piece(bad), id: 'broken' }] });
    const { rows, missing } = CP.rows(st, S0);
    assert.deepEqual(rows.map((r) => [r.fabricId, r.recipe.cutW, r.count]), [['A', 6.5, 2], ['A', 3.5, 3], [null, 3.5, 2]]);
    assert.deepEqual(missing, ['orphan', 'broken']); assert.equal(rows[0].pieceIds.length, 2); assert.equal(rows[0].flags.template, false); });
  test('cut-plan: copies multiply counts; a missing scale is 1', () => { const sq = fx.shape('square', { size: 3 });
    const p = fx.piece(sq); delete p.scale;
    const { rows } = CP.rows(fx.state({ shapes: [sq], pieces: [p, fx.piece(sq)] }), { ...S0, copies: 3 });
    assert.equal(rows.length, 1); assert.equal(rows[0].count, 6); assert.equal(rows[0].pieceIds.length, 2); });
  test('cut-plan: 4″ and 5″ squares scaled to the same finished size share a trim row', () => {
    const small = fx.shape('square', { size: 4 }), large = fx.shape('square', { size: 5 });
    const factor = 10 / 12;
    const state = fx.state({ shapes: [small, large], pieces: [
      fx.piece(small, { scale: factor }), fx.piece(large, { scale: 0.8 * factor }),
    ] });
    const { rows } = CP.rows(state, S0);
    assert.deepEqual(rows.map(r => r.count), [2]);
    assert.deepEqual(rows[0].recipe.trimTo, [4 * factor + 2 * S0.seam]);
  });
  test.each('cut-plan: grouping does not round away a different cut or trim instruction', [
    { label: 'rectangle stock', type: 'square', boundary: 3.25 + 0.125e-6, sizes: [3.5, 3.625] },
    { label: 'rectangle trim', type: 'square', boundary: 3.25 - 1e-6, sizes: [3.5, 3.5] },
    { label: 'triangle trim', type: 'hst', boundary: 3.25 + 0.125e-6, sizes: [3.75, 3.75] },
  ], ({ type, boundary, sizes }) => {
    const shape = fx.shape(type, { size: 1 });
    const pieces = [boundary - 1e-10, boundary + 1e-10].map(scale => fx.piece(shape, { scale, exactCut: true }));
    const { rows } = CP.rows(fx.state({ shapes: [shape], pieces }), { ...S0, seam: 0.125 });
    assert.deepEqual(rows.map(r => r.recipe.cutW).sort(), sizes);
    assert.deepEqual(rows.map(r => Boolean(r.recipe.trim || r.recipe.trimTo)).sort(), [false, true]);
  });
  test.timed('cut-plan: one row counts all 57,600 pieces of the same shape', () => {
    const q = fx.shape('qst', { size: 1 });
    const st = fx.state({ shapes: [q], pieces: fx.many(57600, () => fx.piece(q)) });
    const { rows } = test.measure('rows', () => CP.rows(st, S0));
    assert.equal(rows.length, 1);
    assert.equal(rows[0].count, 57600);
  });

  // ---------------------------------------------------------------- triangles cut from squares
  test.each('cut-plan: triangles cut from squares on the ruler', [
    { label: '3″ HST at ⅛″', type: 'hst', size: 3, seam: 0.125, cut: 3.5 },
    { label: '3″ HST at ¼″', type: 'hst', size: 3, seam: 0.25, cut: 3.875 },
    { label: '3″ HST at ⅜″', type: 'hst', size: 3, seam: 0.375, cut: 4.375 },
    { label: '6″ QST at ¼″', type: 'qst', size: 6, seam: 0.25, cut: 7.25 },
    { label: '6″ QST at ½″', type: 'qst', size: 6, seam: 0.5, cut: 8.5 },
  ], ({ type, size, seam, cut }) => {
    const r = R(type, { size }, 1, seam);
    assert.deepEqual([r.kind, r.name, r.finished, r.cutW, r.cutH], ['square-cut', 'triangle', [size], cut, cut]);
    assert.deepEqual([r.diagonal, r.piecesPerCut], type === 'hst' ? ['once', 2] : ['twice', 4]);
    assert.equal(r.trim, false);
    assert.equal(r.odd, false);
  });
  test('cut-plan: a right triangle with equal legs is the same cut', () => {
    assert.equal(R('rightTriangle', { w: 3, h: 3 }).kind, 'square-cut'); assert.equal(R('rightTriangle', { w: 3, h: 3 }).key, R('hst', { size: 3 }).key); });
  test('cut-plan: unequal right triangles are templates', () => assert.equal(R('rightTriangle', { w: 4, h: 3 }).kind, 'template'));
  test('cut-plan: a 2:1 goose is the quarter-square cut; a near miss is a template', () => {
    assert.equal(R('isoTriangle', { w: 6, h: 3 }).kind, 'square-cut'); assert.equal(R('isoTriangle', { w: 6, h: 3 }).key, R('qst', { size: 6 }).key);
    assert.equal(R('isoTriangle', { w: 6, h: 2.99 }).kind, 'template'); });
  // Off-ruler cuts need at least 1/16″ extra, then round up to the next ¼″.
  // The last three would have too little to trim if rounded without the margin.
  test.each('cut-plan: off-ruler triangle trim allowance', [
    { label: '14.1421″ QST', type: 'qst', size: 14.1421, exact: 15.349, cut: 15.5 },
    { label: '5.6569″ QST', type: 'qst', size: 5.6569, exact: 6.864, cut: 7 },
    { label: '7.0711″ HST', type: 'hst', size: 7.0711, exact: 7.925, cut: 8 },
    { label: '3.9″ HST', type: 'hst', size: 3.9, exact: 4.754, cut: 5 },
    { label: '8.4853″ QST', type: 'qst', size: 8.4853, exact: 9.6924, cut: 10 },
    { label: '6.364″ HST', type: 'hst', size: 6.364, exact: 7.2176, cut: 7.5 },
    { label: '14.1421″ HST', type: 'hst', size: 14.1421, exact: 14.9957, cut: 15.25 },
  ], ({ type, size, exact, cut }) => {
    const r = R(type, { size });
    assert.near(r.exactW, exact, 1e-3);
    assert.deepEqual([r.kind, r.cutW, r.cutH, r.trim, r.odd], ['square-cut', cut, cut, true, false]);
    assert.ok(r.cutW - r.exactW >= 0.0625);
  });
  test('cut-plan: every oversize triangle leaves at least 1⁄16″ to trim', () => {
    for (let size = 3.01; size < 20; size += 0.037) for (const type of ['hst', 'qst']) {
      const r = R(type, { size });
      if (r.trim) assert.ok(r.cutW - r.exactW >= 0.0625 - CP.tolerance, type + ' ' + size);
    }
  });
  test('cut-plan: an off-ruler right triangle and goose are trimmed like the half- and quarter-square cuts', () => {
    const tri = R('rightTriangle', { w: 3.9, h: 3.9 }), goose = R('isoTriangle', { w: 5.6569, h: 2.82845 });
    assert.equal(R('hst', { size: 3.9 }).key, 'sq|once|5|3.9');
    assert.equal(tri.cutW, 5); assert.equal(tri.trim, true); assert.equal(tri.key, R('hst', { size: 3.9 }).key);   // 3.9 + 0.8536 = 4.754
    assert.equal(goose.cutW, 7); assert.equal(goose.trim, true); assert.equal(goose.key, R('qst', { size: 5.6569 }).key); });   // 5.6569 + 1.2071 = 6.864
  test('cut-plan: the ⅛″ test reads the snapped size', () => {
    const near3 = R('hst', { size: 3.004 }), off3 = R('hst', { size: 3.01 });
    assert.equal(near3.cutW, 3.875); assert.equal(near3.trim, false);   // 3.004 snaps to 3: 3 + 0.8536 = 3.8536, up to the next ⅛″
    assert.equal(off3.cutW, 4); assert.equal(off3.trim, true); });      // 3.01 is 0.01 off 3, past the 0.005 reach: 3.01 + 0.8536 = 3.8636, up to the next ¼″
  test('cut-plan: off-ruler triangles at other seam allowances are cut to the next ¼″ and trimmed', () => {
    const hst = R('hst', { size: 3.9 }, 1, 0.125), qst = R('qst', { size: 5.6569 }, 1, 0.5);
    assert.equal(hst.cutW, 4.5); assert.equal(hst.trim, true);    // 3.9 + 3.4142 × 0.125 = 4.3268, up to the next ¼″
    assert.equal(qst.cutW, 8.25); assert.equal(qst.trim, true); });   // 5.6569 + 4.8284 × 0.5 = 8.0711, up to the next ¼″
  test('cut-plan: only the cuts made from squares carry trim', () => {
    for (const r of [R('square', { size: 3 }), R('equilateral', { size: 4 }), R('parallelogram', { w: 4, h: 2, slant: 2 }), R('hexagon', { side: 2 })]) assert.equal('trim' in r, false, r.kind); });
  test('cut-plan: a row of off-ruler triangles is not flagged odd', () => { const hst = fx.shape('hst', { size: 3.9 });
    const { rows } = CP.rows(fx.state({ shapes: [hst], pieces: [fx.piece(hst)] }), S0);
    assert.equal(rows.length, 1); assert.equal(rows[0].recipe.trim, true); assert.equal(rows[0].flags.odd, false); });

  // ---------------------------------------------------------------- angled strips and reversed pieces
  test('cut-plan: 60° triangle, side 4″', () => { const r = R('equilateral', { size: 4 });
    assert.equal(r.kind, 'strip'); assert.equal(r.cutH, 4.25); assert.near(r.lead, 2 + Math.sqrt(3) / 4); assert.near(r.advance, r.lead);
    assert.equal(r.angle, 60); assert.equal(CP.perStrip(r, 40), 15); assert.equal(r.odd, false); });
  test('cut-plan: a 60° diamond with 2″ sides, 15 per strip', () => { const r = R('diamond', { w: 2, h: 2 * Math.sqrt(3) });
    assert.equal(r.cutH, 2.25); assert.near(r.lead, 1 + 0.5 / Math.sqrt(3)); assert.near(r.advance, 2 + 1 / Math.sqrt(3));
    assert.deepEqual(r.finished, [2]); assert.equal(r.angle, 60); assert.equal(CP.perStrip(r, 40), 15); assert.equal(r.odd, false); });
  test('cut-plan: a square on point buys ruler stock and retains its exact sewn side', () => {
    const r = R('diamond', { w: 3, h: 3 });
    assert.equal(r.kind, 'rect');
    assert.equal(r.name, 'square');
    assert.equal(r.cutW, 2.625);
    assert.near(r.finished[0], 3 / Math.SQRT2);
    assert.near(r.trimTo[0], 3 / Math.SQRT2 + 0.5);
  });
  test('cut-plan: a 45° diamond rounds up by more than 1/16″ and is odd', () => { const r = R('diamond', { w: 1.53073, h: 3.69552 });
    assert.equal(r.cutH, 2); assert.equal(r.odd, true); assert.equal(r.angle, 45); });
  test('cut-plan: angles no ruler carries are templates', () => {
    assert.equal(R('diamond', { w: 3, h: 5 }).kind, 'template'); assert.equal(R('parallelogram', { w: 4, h: 2, slant: 1 }).kind, 'template'); });
  test('cut-plan: a near ruler angle must fit the actual length of the typed edge', () => {
    const sloped = (slant, scale = 1) => R('parallelogram', { w: 3, h: 16, slant }, scale);
    // Both edges are within ½° of 45°, but a 45° cut misses either endpoint by ¼″ horizontally.
    const left = sloped(15.75), right = sloped(16.25);
    assert.deepEqual([left.kind, right.kind, sloped(16).kind], ['template', 'template', 'strip']);
    assert.ok(left.key !== right.key);
    assert.equal(sloped(16.25, 1 / 16).kind, 'strip');
    const dia = { w: 10, h: 17.25 };
    assert.equal(R('diamond', dia).kind, 'template');
    assert.equal(R('diamond', dia, 0.25).kind, 'strip');
  });

  // ---------------------------------------------------------------- the diamond by side and angle, and the other new types
  const same = ({ shapeType, ...rest }) => rest;
  const round4 = (x) => Math.round(x * 1e4) / 1e4;

  test('cut-plan: three ways of drawing a rhombus share one cutting recipe at every scale', () => {
    for (const angle of [30, 45, 60]) for (const side of [2, 3, 3.3]) for (const scale of [1, 1.1547, 1.25]) {
      const half = (angle * Math.PI) / 360, w = 2 * side * Math.sin(half), h = 2 * side * Math.cos(half);
      const note = angle + '° side ' + side + ' × ' + scale, made = R('angleDiamond', { side, angle }, scale);
      assert.equal(made.kind, 'strip', note);
      const inferred = R('diamond', { w, h }, scale);
      assert.equal(inferred.key, made.key, note);
      assert.equal(inferred.cutH, made.cutH, note);
      assert.near(inferred.exactH, made.exactH, 1e-12);
      assert.near(inferred.advance, made.advance, 1e-12);
      const rise = round4(side * Math.sin(2 * half)), slant = round4(side * Math.cos(2 * half));
      const rhombus = R('parallelogram', { w: side, h: rise, slant }, scale);
      assert.deepEqual(same(made), same(rhombus), note);
    }
  });

  // GUARD: the outline readers already cut these two, whatever type drew them.
  test('cut-plan: a half diamond and a half hexagon of the new types are cut from strips', () => {
    assert.equal(R('halfDiamond', { side: 2 }).key, C(HALF_DIAMOND).key);
    assert.equal(R('halfHexagon', { side: 2 }).key, C(HALF_HEXAGON).key);
  });

  // GUARD: a quarter diamond has no cut of its own; it is a template piece with two hands.
  test('cut-plan: a quarter diamond is a template with its diamond side, in two hands', () => {
    const r = R('quarterDiamond', { side: 2 });
    assert.equal(r.kind, 'template'); assert.equal(r.chiral, true); assert.deepEqual(r.measures, [['diamond side', 2, false]]);
  });

  test('cut-plan: diamonds of both types and one size share a row at each scale, the larger cut first', () => {
    const old = fx.shape('diamond', { w: 2, h: 2 * Math.sqrt(3) }), made = fx.shape('angleDiamond', { side: 2, angle: 60 }), navy = fx.fabric('Navy', 'A');
    const place = (shape, plain, large) => [...fx.many(plain, () => fx.piece(shape, { fabricId: 'A' })), ...fx.many(large, () => fx.piece(shape, { fabricId: 'A', scale: 1.25 }))];
    const { rows } = CP.rows(fx.state({ shapes: [old, made], fabrics: [navy], pieces: [...place(old, 3, 2), ...place(made, 5, 2)] }), S0);
    assert.deepEqual(rows.map((r) => [r.recipe.kind, r.count]), [['strip', 4], ['strip', 8]]);
  });

  // ---------------------------------------------------------------- a half diamond and a half hexagon, cut from strips
  const HALF_DIAMOND = [[0, 0], [3.4641, 0], [1.7321, 1]];           // the v0.3.0 sample's hand-drawn outline
  const HALF_HEXAGON = [[1, 0], [3, 0], [4, 1.7321], [0, 1.7321]];
  const tri = (w, h) => [[0, h], [w / 2, 0], [w, h]];
  const trap = (top, bottom, h) => [[(bottom - top) / 2, 0], [(bottom + top) / 2, 0], [bottom, h], [0, h]];
  const fromCorner = (pts, k) => pts.slice(k).concat(pts.slice(0, k));
  const cut = (r) => [r.kind, r.name, r.cutH, r.spacing, r.angle, r.odd, !!r.trimStrip, r.finished, r.chiral];

  test('cut-plan: a half diamond is cut from a strip, whatever drew it', () => {
    const a = C(HALF_DIAMOND);
    assert.deepEqual(cut(a), ['strip', 'half diamond', 1.625, a.trimStrip, 30, false, true, [2], false]);
    assert.near(a.exactH, 1 + 0.25 * (1 + 2 / Math.sqrt(3)), 1e-9);
    assert.near(a.lead, 1.25 * Math.sqrt(3) + 0.5); assert.near(a.advance, a.lead);
    assert.equal(CP.perStrip(a, 40), 14);
    assert.equal(R('isoTriangle', { w: 3.4641, h: 1 }).key, a.key);
    assert.equal(C(fromCorner(HALF_DIAMOND.slice().reverse(), 1)).key, a.key);
    assert.deepEqual(C(tri(3.5, 1)).finished, [2.0156]);   // drawn on the ¼″ grid
    assert.deepEqual([1.25, 1.1547].map(scale => C(HALF_DIAMOND, scale).finished[0]), [2.5, 2.3094]);
    assert.ok(C(tri(3.6806, 1.0625)).trimStrip); // Even under 1⁄16″ over, trim before cutting.
  });

  test('cut-plan: a half hexagon is cut from a strip, whatever drew it', () => {
    const a = C(HALF_HEXAGON);
    assert.deepEqual(cut(a), ['strip', 'half hexagon', 2.25, 4 + Math.sqrt(3) / 2, 60, false, true, [2, 4], false]);
    assert.near(a.lead, 1 + 0.5 / Math.sqrt(3), 1e-9); assert.near(a.advance, 3 + 1 / Math.sqrt(3), 1e-9);
    assert.equal(CP.perStrip(a, 40), 10);
    assert.equal(R('trapezoid', { top: 2, bottom: 4, h: 1.7321 }).key, a.key);
    assert.equal(C(fromCorner(HALF_HEXAGON.slice().reverse(), 2)).key, a.key);
    for (const pts of [trap(2, 4, 1.75), trap(4, 8, 3.46), trap(2.3125, 4.625, 2)]) assert.equal(C(pts).name, 'half hexagon');
    assert.deepEqual([C(HALF_HEXAGON, 1.25).name, C(HALF_HEXAGON, 1.1547).name], ['half hexagon', 'half hexagon']);
    const jelly = C(trap(2.3125, 4.625, 2)), small = C(trap(1.5, 3, 1.299)), wideSeam = C(HALF_HEXAGON, 1, 0.375);
    assert.deepEqual([jelly.cutH, jelly.odd], [2.625, true]);
    assert.deepEqual([small.odd, CP.overCut(small.cutH, small.exactH), CP.overCut(small.spacing, small.exactSpacing)], [true, true, false]);
    assert.deepEqual([wideSeam.odd, CP.overCut(wideSeam.cutH, wideSeam.exactH), CP.overCut(wideSeam.spacing, wideSeam.exactSpacing)], [false, false, false]);
  });

  // GUARD: passes before the cuts exist. Each is a custom outline so that it reaches the two recognisers.
  test('cut-plan: near shapes are not mistaken for a half diamond or a half hexagon', () => {
    const others = { equilateral: tri(2, 1.7321), 'flying geese': tri(6, 3), 'quarter diamond': [[0, 0], [1.7321, 0], [0, 1]],
      'grid 3.75 x 1': tri(3.75, 1), 'grid 3.25 x 1': tri(3.25, 1), 'default trapezoid': trap(3, 6, 1.5), '60° trapezoid': trap(3, 5, 1.7321),
      '60° parallelogram': [[1, 0], [3, 0], [2, 1.7321], [0, 1.7321]], '60° diamond': [[1, 0], [2, 1.7321], [1, 3.4641], [0, 1.7321]] };
    for (const [name, pts] of Object.entries(others)) assert.equal(C(pts).kind, 'template', name);
  });

  test('cut-plan: turned, mirrored and resized pieces of one outline make strip rows, none reversed', () => {
    const hd = fx.custom(HALF_DIAMOND), hh = fx.custom(HALF_HEXAGON);
    const placed = (s) => [fx.piece(s), fx.piece(s, { flipX: -1 }), fx.piece(s, { rotation: 90, flipY: -1 }), fx.piece(s, { scale: 1.25 })];
    const { rows } = CP.rows(fx.state({ shapes: [hd, hh], pieces: [...placed(hd), ...placed(hh)] }), S0);
    assert.deepEqual(rows.map((r) => [r.recipe.name, r.recipe.kind, r.count, r.reversed]).sort(),
      [['half diamond', 'strip', 1, false], ['half diamond', 'strip', 3, false], ['half hexagon', 'strip', 1, false], ['half hexagon', 'strip', 3, false]]);
  });
  // The strip picture zigzags the cut lines of the strips whose pieces turn point up and point down along the strip.
  test('strip recipes say whether their cuts alternate', () => {
    const alternates = (r) => [r.name, r.angle, r.alternates];
    assert.deepEqual([R('equilateral', { size: 4 }), C(HALF_DIAMOND), C(HALF_HEXAGON)].map(alternates),
      [['triangle', 60, true], ['half diamond', 30, true], ['half hexagon', 60, true]]);
    assert.deepEqual([R('angleDiamond', { side: 2, angle: 45 }), R('angleDiamond', { side: 2, angle: 60 }), R('parallelogram', { w: 4, h: 2, slant: 2 })].map(alternates),
      [['diamond', 45, false], ['diamond', 60, false], ['parallelogram', 45, false]]);
  });
  test('cut-plan: parallelogram 4 × 2, slant 2', () => { const r = R('parallelogram', { w: 4, h: 2, slant: 2 });
    assert.equal(r.cutH, 2.5); assert.near(r.spacing, 4 * Math.SQRT1_2 + 0.5, 1e-9); assert.near(r.lead, 2.5, 1e-9); assert.near(r.advance, 4 + Math.SQRT1_2, 1e-9);
    assert.equal(r.angle, 45); assert.equal(r.chiral, true); assert.equal(CP.perStrip(r, 40), 7);
    assert.equal(CP.perStrip(r, 40.5), 8); });
  test('cut-plan: a rhombus is its own mirror image, checked before snapping', () => {
    for (const p of [{ w: 2.8284, h: 2, slant: 2 }, { w: 2.1213, h: 1.5, slant: 1.5 }]) {
      const r = R('parallelogram', p); assert.equal(r.kind, 'strip', JSON.stringify(p)); assert.equal(r.chiral, false, JSON.stringify(p)); } });
  test('cut-plan: a parallelogram uses exact slice spacing even between ruler marks', () => { const r = R('parallelogram', { w: 4.5, h: 2, slant: 2 });
    assert.equal(r.cutH, 2.5); assert.equal(r.spacing, r.exactSpacing); assert.near(r.exactSpacing, 3.681981, 1e-5); assert.equal(r.odd, false);
    assert.near(R('diamond', { w: 1.53073, h: 3.69552 }).exactSpacing, 1.914214, 1e-5); });
  test('cut-plan: a parallelogram too long for the fabric gives zero, not a crash', () =>
    assert.equal(CP.perStrip(R('parallelogram', { w: 30, h: 10, slant: 10 }), 40), 0));
  test('cut-plan: mirrored parallelograms are their own row; a double flip is not', () => { const par = fx.shape('parallelogram', { w: 4, h: 2, slant: 2 });
    const st = fx.state({ shapes: [par], pieces: [fx.piece(par), fx.piece(par, { flipX: -1 }), fx.piece(par, { flipX: -1, flipY: -1 })] });
    assert.deepEqual(CP.rows(st, S0).rows.map((r) => [r.reversed, r.count]), [[false, 2], [true, 1]]); });
  test('cut-plan: a quilt of only flipped parallelograms never says reversed; a later unflipped one is the reversed row', () => {
    const par = fx.shape('parallelogram', { w: 4.5, h: 2, slant: 2 }), flip = () => fx.piece(par, { flipX: -1 });
    const hands = (pieces) => CP.rows(fx.state({ shapes: [par], pieces }), S0).rows.map((r) => [r.reversed, r.count]);
    assert.deepEqual(hands(fx.many(3, flip)), [[false, 3]]);
    assert.deepEqual(hands([flip(), flip(), fx.piece(par)]), [[false, 2], [true, 1]]); });
  test('cut-plan: a quilt with one hand of a template never says reversed', () => {
    const a = fx.shape('rightTriangle', { w: 4, h: 3 }), b = fx.shape('rightTriangle', { w: 3, h: 4 });
    for (const scale of [1, 3]) for (const [shape, o] of [[a, {}], [b, {}], [a, { flipX: -1 }]]) {
      const { rows } = CP.rows(fx.state({ shapes: [shape], pieces: fx.many(2, () => fx.piece(shape, { scale, ...o })) }), S0);
      assert.equal(rows.length, 1, shape.params.w + '×' + shape.params.h + ' @' + scale); assert.equal(rows[0].reversed, false); } });
  test('cut-plan: 4 × 3 and 3 × 4 right triangles are opposite hands; the first piece is the plain one', () => {
    const a = fx.shape('rightTriangle', { w: 4, h: 3 }), b = fx.shape('rightTriangle', { w: 3, h: 4 });
    const { rows } = CP.rows(fx.state({ shapes: [a, b], pieces: [fx.piece(a), fx.piece(b), fx.piece(a, { flipY: -1 })] }), S0);
    assert.deepEqual(rows.map((r) => [r.reversed, r.count]), [[false, 1], [true, 2]]); assert.equal(rows[0].recipe.key, rows[1].recipe.key);
    const first = CP.rows(fx.state({ shapes: [a, b], pieces: [fx.piece(b), fx.piece(a)] }), S0).rows;
    assert.deepEqual(first.map((r) => [r.reversed, r.pieceIds.length]), [[false, 1], [true, 1]]);
    assert.deepEqual(rows[1].recipe.measures, [['base', 4, false], ['height', 3, false]]); });   // the reversed row names the template to turn over
  test('cut-plan: shapes that are their own mirror image never are reversed', () => {
    const sqs = fx.shape('square', { size: 3 }), kite = fx.shape('kite', { w: 3, h: 5, cross: 1.5 }), star = fx.shape('star', {}), hex = fx.shape('hexagon', { side: 2 });
    const { rows } = CP.rows(fx.state({ shapes: [sqs, kite, star, hex], pieces: [fx.piece(sqs, { flipX: -1 }), fx.piece(kite, { flipX: -1 }), fx.piece(kite),
      fx.piece(star), fx.piece(star, { flipX: -1 }), fx.piece(hex), fx.piece(hex, { flipY: -1 })] }), S0);
    assert.ok(rows.every((r) => r.reversed === false)); assert.equal(rows.length, 4); });
  // reversed says a row is the quilt's second hand; hand says which hand its pieces are cut in, as pieceHand gives it.
  test('rows: each row says the hand its pieces are cut in', () => {
    const par = fx.shape('parallelogram', { w: 4, h: 2, slant: 2 }), tri = fx.shape('rightTriangle', { w: 4, h: 3 }), sq = fx.shape('square', { size: 3 });
    const hands = (shape, pieces) => CP.rows(fx.state({ shapes: [shape], pieces }), S0).rows.map((r) => [r.reversed, r.hand]);
    const flipped = (shape) => fx.piece(shape, { flipX: -1 });
    assert.deepEqual(hands(par, [fx.piece(par), fx.piece(par)]), [[false, false]]);
    assert.deepEqual(hands(par, [flipped(par), flipped(par)]), [[false, true]], 'every piece mirrored: not reversed, but the other hand');
    assert.deepEqual(hands(par, [fx.piece(par), flipped(par)]), [[false, false], [true, true]]);
    const pieceHand = (piece) => CP.pieceHand(piece, CP.recipeFor(tri, 1, 0.25));
    assert.deepEqual([hands(tri, [fx.piece(tri)]), hands(tri, [flipped(tri)])], [[[false, pieceHand(fx.piece(tri))]], [[false, pieceHand(flipped(tri))]]]);
    assert.ok(pieceHand(fx.piece(tri)) !== pieceHand(flipped(tri)), 'a template\'s two hands');
    assert.deepEqual(hands(sq, [flipped(sq)]), [[false, false]], 'a cut that is its own mirror image');
  });
  test('cut-plan: the piece rules the guide shares: hand, flip, odd size, tolerance', () => {
    const a = fx.shape('rightTriangle', { w: 4, h: 3 }), b = fx.shape('rightTriangle', { w: 3, h: 4 }), par = fx.shape('parallelogram', { w: 4, h: 2, slant: 2 });
    const hand = (shape, o = {}) => CP.pieceHand(fx.piece(shape, o), CP.recipeFor(shape, 1, 0.25));
    assert.ok(hand(a) !== hand(b)); assert.equal(hand(a, { flipX: -1 }), hand(b)); assert.equal(hand(a, { flipX: -1, flipY: -1 }), hand(a));
    assert.deepEqual([hand(par), hand(par, { flipX: -1 }), hand(fx.shape('square', { size: 3 }), { flipX: -1 })], [false, true, false]);
    assert.deepEqual([CP.isFlipped({ flipX: -1 }), CP.isFlipped({ flipX: -1, flipY: -1 }), CP.isFlipped({ flipX: NaN })], [true, false, false]);
    assert.equal(CP.tolerance, 1e-6);
    assert.equal(CP.overCut(0.3125 + 1e-7, 0.25), false); assert.equal(CP.overCut(0.3125 + 2e-6, 0.25), true); });
  // One rule for the sign of a flip, the store's (a flip below 0 is -1, else 1), read by the hand and by the grain arrow's pose.
  test('cut-plan: flipSign reads a flip as the store cleans it, and isFlipped by it', () => {
    assert.deepEqual([-1, -0.5, 0, 1, 2, undefined, NaN].map(CP.flipSign), [-1, -1, 1, 1, 1, 1, 1]);
    assert.deepEqual([[-0.5, 1], [0, -1], [-2, -3]].map(([flipX, flipY]) => CP.isFlipped({ flipX, flipY })), [true, true, false]);
  });
  test('cut-plan: stars and polygons of every size are their own mirror image', () => {
    for (let points = 3; points <= 12; points++) for (const outer of [0.5, 1.75, 3, 6]) {
      const r = R('star', { points, outer, inner: outer * 0.4 }); assert.equal(r.chiral, false, 'star ' + points + '/' + outer); }
    for (let sides = 3; sides <= 24; sides++) assert.equal(R('polygon', { sides, side: 1.5 }).chiral, false, 'polygon ' + sides); });
  test('cut-plan: sweep of every library shape, three scales, four seam allowances', () => {
    // Each shape at its defaults, and again with each value of each parameter that offers a list to choose from.
    // guard: pins that every type and every listed choice has a recipe, and that no template row carries an angle measure.
    const choiceSets = (type) => Q.geo.SHAPE_TYPES[type].params.filter((prm) => prm.choices).flatMap((prm) => prm.choices.map((value) => ({ [prm.key]: value })));
    for (const type of Object.keys(Q.geo.SHAPE_TYPES)) for (const params of [{}, ...choiceSets(type)]) for (const scale of [0.05, 1, 10]) for (const seam of SEAMS) {
      const shape = fx.shape(type, params), r = CP.recipeFor(shape, scale, seam), note = type + JSON.stringify(params) + ' × ' + scale + ' @ ' + seam, b = Q.geo.bounds(shape.points);
      assert.ok(Number.isFinite(r.cutW) && r.cutW > 0, note); assert.ok(Number.isFinite(r.cutH) && r.cutH > 0, note);
      assert.ok(r.cutW >= r.cutH - 1e-9 || r.kind === 'strip', note); assert.ok(typeof r.key === 'string' && !r.key.includes('NaN'), note);
      if (r.kind === 'template') assert.ok(r.cutW >= Math.max(b.w, b.h) * scale + 2 * seam - 1e-9, note + ' box');
      if (r.kind === 'template') assert.ok(r.measures.every(([label]) => label !== 'angle'), note + ' no angle measure'); } });

  // ---------------------------------------------------------------- shared small rules
  test('cut-plan: fitsAcross and spanCount count whole cuts and joined lengths', () => {
    const P = Q.cutPlan;
    assert.equal(P.eighthInch, 0.125);
    assert.deepEqual([P.snapEighth(2.5004), P.snapEighth(2.15)], [2.5, 2.15]);
    assert.equal(P.fitsAcross(40, 5.5), 7);
    assert.equal(P.fitsAcross(40, 40.0000001), 1);
    assert.equal(P.fitsAcross(20, 5.5), 3);
    assert.equal(P.spanCount(62, 40, 1), 2);      // backing panels
    assert.equal(P.spanCount(40, 40, 1), 1);
    assert.equal(P.spanCount(10, 40, 1), 1);
    assert.equal(P.spanCount(242, 40, 2.5), 7);   // binding for a 50″ × 65″ quilt
  });
  test('cut-plan: isMultiple says whether a size lands on a step', () => {
    const P = Q.cutPlan;
    assert.deepEqual([P.isMultiple(3.25, 0.125), P.isMultiple(2.5, 0.5)], [true, true]);
    assert.deepEqual([P.isMultiple(3.3, 0.125), P.isMultiple(2.25, 0.5)], [false, false]);
  });
  test('cut-plan: cutSize reads the finished side to the ruler, adds a seam allowance each side and rounds up to ⅛″', () => {
    const P = Q.cutPlan;
    // 2.502 is within 0.005″ of 2½″, so it is read as 2½″
    assert.deepEqual([P.cutSize(3, 0.25), P.cutSize(2.15, 0.25), P.cutSize(2.502, 0.25), P.cutSize(1.3, 0.125), P.cutSize(4, 0.5)],
      [3.5, 2.75, 3, 1.625, 5]);
  });
  test('cut-plan: recipeLookup works each shape and scale out once, when asked, through the namespace', () => {
    const square = fx.shape('square', { size: 3 });
    const a = fx.piece(square), b = fx.piece(square), c = fx.piece(square, { scale: 2 }), d = fx.piece(square, { shapeId: 'gone' });
    const state = fx.state({ shapes: [square], pieces: [a, b, c, d] });
    const real = Q.cutPlan.recipeFor; let calls = 0;
    Q.cutPlan.recipeFor = (...args) => { calls++; return real(...args); };
    try {
      const lookup = Q.cutPlan.recipeLookup(state, 0.25);
      assert.equal(calls, 0);
      assert.equal(lookup(a), lookup(b));           // the same object
      assert.equal(calls, 1);
      assert.equal(lookup(a).key, real(square, 1, 0.25).key);
      assert.equal(lookup(c).cutW, 6.5);
      assert.equal(lookup(d), null);
    } finally { Q.cutPlan.recipeFor = real; }
  });
  // What is sewn first (D1.1)
  // Every state below is built afresh or holds new piece objects: sewnSets keeps its last answer by the identity of the
  // pieces, so a piece changed in place would hand back an earlier answer.
  // sewn(state, seam) the sets at the quilt's settings, or at that seam; repiece(state, change) the state with change
  // applied to a copy of each piece; at(state, id, fields) the state with one piece's fields replaced; byId(state, id) a
  // piece; sizes(found) how many of each kind; stillCut(found) how many stay cut first, by reason.
  const sewn = (state, seam) => CP.sewnSets(state, { ...CP.settings(state.quilt), ...(seam ? { seam } : {}) });
  const repiece = (state, change) => ({ ...state, pieces: state.pieces.map((p) => change({ ...p })) });
  const at = (state, id, fields) => repiece(state, (p) => (p.id === id ? { ...p, ...fields } : p));
  const byId = (state, id) => state.pieces.find((p) => p.id === id);
  const sizes = (found) => ['triangleSquares', 'hourglasses', 'threeFabricHourglasses', 'geese', 'corners'].map((kind) => kind + ' ' + found[kind].length);
  const stillCut = (found) => ({ meetNone: found.stillCut.meetNone.length, noFabric: found.stillCut.noFabric.length, toTrim: found.stillCut.toTrim.length });
  const NOTHING_CUT = { meetNone: 0, noFabric: 0, toTrim: 0 };
  // The quilt turned a quarter about its 44″ square, and mirrored across the line y = x.
  const turned = (state) => repiece(state, (p) => ({ ...p, x: 44 - p.y, y: p.x, rotation: (p.rotation + 90) % 360 }));
  const mirrored = (state) => repiece(state, (p) => ({ ...p, x: p.y, y: p.x, rotation: (((90 - p.rotation) % 360) + 360) % 360, flipY: -(p.flipY || 1) }));
  // One of Ohio Star's hourglasses, its four triangles round its centre (8, 4): Cream, Navy, Cream, Navy.
  const OHIO_HOURGLASS = ['piece-0006', 'piece-0018', 'piece-0010', 'piece-0014'];
  const ohioHourglassIn = (fabricIds) => OHIO_HOURGLASS.reduce((st, id, i) => at(st, id, { fabricId: fabricIds[i] }), fx.sampleFile('ohio-star'));

  test('sewn sets: Churn Dash pairs its 72 half-square triangles into 36 triangle squares of Cream and Navy', () => {
    const found = sewn(fx.sampleFile('churn-dash'));
    assert.deepEqual(sizes(found), ['triangleSquares 36', 'hourglasses 0', 'threeFabricHourglasses 0', 'geese 0', 'corners 0']);
    for (const set of found.triangleSquares) {
      assert.deepEqual([set.fabricIds, set.finished, set.pieceIds.length], [['fabric-cream', 'fabric-navy'], [4], 2]);
    }
    assert.deepEqual(new Set(found.triangleSquares.flatMap((set) => set.pieceIds)).size, 72);
    assert.deepEqual(found.stillCut, { meetNone: [], noFabric: [], toTrim: [] });
  });
  test('sewn sets: a pair\'s fabrics come in library order', () => {
    const st = fx.sampleFile('churn-dash'), found = sewn({ ...st, fabrics: st.fabrics.slice().reverse() });
    assert.equal(found.triangleSquares.length, 36);
    for (const set of found.triangleSquares) assert.deepEqual(set.fabricIds, ['fabric-navy', 'fabric-cream']);
    const set = found.triangleSquares[0];
    assert.deepEqual(set.pieceIds.map((id) => byId(st, id).fabricId), set.fabricIds, 'each piece in its fabric\'s place');
  });
  test('sewn sets: Ohio Star finds 36 hourglass squares of Cream and Navy', () => {
    const found = sewn(fx.sampleFile('ohio-star'));
    assert.deepEqual(sizes(found), ['triangleSquares 0', 'hourglasses 36', 'threeFabricHourglasses 0', 'geese 0', 'corners 0']);
    for (const set of found.hourglasses) assert.deepEqual([set.fabricIds, set.finished, set.pieceIds.length], [['fabric-cream', 'fabric-navy'], [4], 4]);
    assert.deepEqual(stillCut(found), NOTHING_CUT);
  });
  test('sewn sets: an hourglass names its four triangles round its centre', () => {
    const set = sewn(fx.sampleFile('ohio-star')).hourglasses.find((h) => h.pieceIds.includes('piece-0006'));
    const turn = set.pieceIds.concat(set.pieceIds), from = turn.indexOf('piece-0006');
    const order = turn.slice(from, from + 4);
    assert.ok([OHIO_HOURGLASS.join(), [OHIO_HOURGLASS[0], ...OHIO_HOURGLASS.slice(1).reverse()].join()].includes(order.join()), order.join());
  });
  test('sewn sets: Sawtooth Star finds 36 flying geese, a Cream goose with Navy side triangles', () => {
    const found = sewn(fx.sampleFile('sawtooth-star'));
    assert.deepEqual(sizes(found), ['triangleSquares 0', 'hourglasses 0', 'threeFabricHourglasses 0', 'geese 36', 'corners 0']);
    for (const set of found.geese) {
      assert.deepEqual([set.gooseFabricId, set.sideFabricId, set.finished, set.sides.length], ['fabric-cream', 'fabric-navy', [6, 3], 2]);
    }
    const goose = found.geese.find((g) => g.goose === 'piece-0006');
    assert.deepEqual(goose.sides.slice().sort(), ['piece-0010', 'piece-0014']);
    assert.deepEqual(stillCut(found), NOTHING_CUT);
  });
  test('sewn sets: turned, Churn Dash still makes 36', () => {
    const found = sewn(turned(fx.sampleFile('churn-dash')));
    assert.equal(found.triangleSquares.length, 36); assert.deepEqual(stillCut(found), NOTHING_CUT);
  });
  test('sewn sets: mirrored, Churn Dash still makes 36', () => {
    const found = sewn(mirrored(fx.sampleFile('churn-dash')));
    assert.equal(found.triangleSquares.length, 36); assert.deepEqual(stillCut(found), NOTHING_CUT);
  });
  test('sewn sets: two triangles drawn over each other never pair', () => {
    const hst = fx.shape('hst', { size: 4 });
    const found = sewn(fx.state({ shapes: [hst], fabrics: [fx.fabric('Cream', 'A'), fx.fabric('Navy', 'B')],
      pieces: [fx.at(hst, 0, 0, { fabricId: 'A' }), fx.at(hst, 0, 0, { fabricId: 'B' })] }));
    assert.equal(found.triangleSquares.length, 0); assert.deepEqual(stillCut(found), { ...NOTHING_CUT, meetNone: 2 });
  });
  test('sewn sets: an hourglass needs its four triangles all round its centre', () => {
    const st = fx.sampleFile('ohio-star'), a = byId(st, 'piece-0006');
    const found = sewn(at(st, 'piece-0014', { x: a.x, y: a.y, rotation: a.rotation }));
    assert.equal(found.hourglasses.length, 35); assert.deepEqual(stillCut(found), { ...NOTHING_CUT, meetNone: 4 });
  });
  test('sewn sets: a triangle 0.06″ out still pairs, 0.07″ out does not', () => {
    const navyMoved = (d) => repiece(fx.sampleFile('churn-dash'), (p) => (p.fabricId === 'fabric-navy' ? { ...p, x: p.x + d } : p));
    assert.equal(sewn(navyMoved(0.06)).triangleSquares.length, 36);
    const off = sewn(navyMoved(0.07));
    assert.equal(off.triangleSquares.length, 0); assert.deepEqual(stillCut(off), { ...NOTHING_CUT, meetNone: 72 });
  });
  test('sewn sets: a pair in one fabric, a triangle with no fabric and a lone triangle stay cut first', () => {
    const st = at(at(fx.sampleFile('churn-dash'), 'piece-0006', { fabricId: 'fabric-cream' }), 'piece-0007', { fabricId: null });
    const found = sewn({ ...st, pieces: st.pieces.filter((p) => p.id !== 'piece-0008') });
    assert.equal(found.triangleSquares.length, 33);
    assert.deepEqual(stillCut(found), { meetNone: 4, noFabric: 1, toTrim: 0 });
    assert.deepEqual(found.stillCut.noFabric, ['piece-0007']);
  });
  // A square of two triangles 4.1″: off the ruler, so each is cut large to trim.
  const toTrimSquare = (fabricIds) => { const hst = fx.shape('hst', { size: 4.1 });
    return fx.state({ shapes: [hst], fabrics: [fx.fabric('Cream', 'A'), fx.fabric('Navy', 'B')],
      pieces: [fx.at(hst, 0, 0, { fabricId: fabricIds[0] }), fx.at(hst, 0, 0, { rotation: 180, fabricId: fabricIds[1] })] }); };
  test('sewn sets: a triangle to trim is never paired', () => {
    const found = sewn(toTrimSquare(['A', 'B']));
    assert.equal(found.triangleSquares.length, 0); assert.deepEqual(stillCut(found), { ...NOTHING_CUT, toTrim: 2 });
  });
  test('sewn sets: a triangle counts under one reason, the first that applies', () => {
    assert.deepEqual(stillCut(sewn(toTrimSquare(['A', null]))), { ...NOTHING_CUT, toTrim: 2 });
  });

  // cornersQuilt({ base, baseFabricId, corners }) a base piece by fx.at at (0, 0) with corner triangles placed by fx.at, each
  // corner [left, top, rotation, fabricId, leg]; SNOWBALL is fx.SNOWBALL's 10″ square less four 2½″ corners, CORNERS the
  // four of them in Jade.
  const [SNOWBALL, SNOWBALL_CORNERS] = fx.SNOWBALL;
  const CORNERS = SNOWBALL_CORNERS.map((corner) => [...corner, 'J', 2.5]);
  const cornersQuilt = ({ base = fx.custom(SNOWBALL), baseFabricId = 'A', corners = CORNERS } = {}) => {
    const hsts = new Map(corners.map(([, , , , leg]) => [leg, fx.shape('hst', { size: leg })]));
    return fx.state({ shapes: [base, ...hsts.values()], fabrics: [fx.fabric('Cream', 'A'), fx.fabric('Jade', 'J'), fx.fabric('Gold', 'G')], pieces: [
      fx.at(base, 0, 0, { fabricId: baseFabricId }),
      ...corners.map(([left, top, rotation, fabricId, leg]) => fx.at(hsts.get(leg), left, top, { rotation, fabricId }))] });
  };
  test('sewn sets: a snowball is a square with four corners sewn on', () => {
    const st = cornersQuilt(), found = sewn(st);
    assert.deepEqual(sizes(found), ['triangleSquares 0', 'hourglasses 0', 'threeFabricHourglasses 0', 'geese 0', 'corners 1']);
    const set = found.corners[0];
    assert.deepEqual([set.base, set.baseFabricId, set.finished], [st.pieces[0].id, 'A', [10]]);
    assert.deepEqual(set.corners.map((c) => [c.fabricId, c.leg]), [['J', 2.5], ['J', 2.5], ['J', 2.5], ['J', 2.5]]);
    assert.deepEqual(set.corners.map((c) => c.pieceId).sort(), st.pieces.slice(1).map((p) => p.id).sort());
    assert.deepEqual(stillCut(found), NOTHING_CUT);
  });
  test('sewn sets: a square less one corner with that corner is a set', () => {
    const found = sewn(cornersQuilt({ base: fx.custom([[0, 0], [10, 0], [10, 7.5], [7.5, 10], [0, 10]]), corners: [CORNERS[2]] }));
    assert.equal(found.corners.length, 1); assert.equal(found.corners[0].corners.length, 1); assert.deepEqual(found.corners[0].finished, [10]);
  });
  test('sewn sets: a rectangle with its corners sewn on words its size long side first', () => {
    const base = fx.custom([[2.5, 0], [12.5, 0], [15, 2.5], [15, 7.5], [12.5, 10], [2.5, 10], [0, 7.5], [0, 2.5]]);
    const corners = [[0, 0, 0, 'J', 2.5], [12.5, 0, 90, 'J', 2.5], [12.5, 7.5, 180, 'J', 2.5], [0, 7.5, 270, 'J', 2.5]];
    assert.deepEqual(sewn(cornersQuilt({ base, corners })).corners.map((c) => c.finished), [[15, 10]]);
  });
  test('sewn sets: corners in the base\'s fabric, corners ⅛″ out, a base with no fabric, triangles drawn over a whole square, or a base notched to its far side are not', () => {
    const cases = {
      'in the base\'s fabric': cornersQuilt({ baseFabricId: 'J' }),
      '⅛″ out': cornersQuilt({ corners: CORNERS.map(([left, top, ...rest]) => [left + (left ? 0.125 : -0.125), top, ...rest]) }),
      'a base with no fabric': cornersQuilt({ baseFabricId: null }),
      'over a whole square': cornersQuilt({ base: fx.shape('square', { size: 10 }) }),
      'a base notched to its far side': cornersQuilt({ base: fx.custom([[2.5, 0], [4, 0], [5, 10], [6, 0], [7.5, 0], [10, 2.5], [10, 7.5], [7.5, 10], [2.5, 10], [0, 7.5], [0, 2.5]]) }),
    };
    for (const [name, st] of Object.entries(cases)) {
      const found = sewn(st);
      assert.equal(found.corners.length, 0, name); assert.deepEqual(stillCut(found), { ...NOTHING_CUT, meetNone: 4 }, name);
    }
  });
  test('sewn sets: a base whose corners differ in fabric or in leg is no set', () => {
    const cases = {
      'in fabric': cornersQuilt({ corners: [...CORNERS.slice(0, 3), [0, 7.5, 270, 'G', 2.5]] }),
      'in leg': cornersQuilt({ base: fx.custom([[2.5, 0], [7.5, 0], [10, 2.5], [10, 7], [7, 10], [2.5, 10], [0, 7.5], [0, 2.5]]),
        corners: [CORNERS[0], CORNERS[1], CORNERS[3], [7, 7, 180, 'J', 3]] }),
    };
    for (const [name, st] of Object.entries(cases)) {
      const found = sewn(st);
      assert.equal(found.corners.length, 0, name); assert.deepEqual(stillCut(found), { ...NOTHING_CUT, meetNone: 4 }, name);
    }
  });
  test('sewn sets: an hourglass of three fabrics, the opposite two alike, is a three-fabric hourglass', () => {
    const teal = (fabricIds) => sewn(fx.withFabrics(ohioHourglassIn(fabricIds), 'Teal'));
    const navyMadeTeal = teal(['fabric-cream', 'fabric-teal', 'fabric-cream', 'fabric-navy']);
    assert.equal(navyMadeTeal.hourglasses.length, 35);
    assert.deepEqual(navyMadeTeal.threeFabricHourglasses.map((h) => [h.sharedFabricId, h.fabricIds, h.finished, h.pieceIds.slice().sort()]),
      [['fabric-cream', ['fabric-navy', 'fabric-teal'], [4], OHIO_HOURGLASS.slice().sort()]]);
    assert.deepEqual(stillCut(navyMadeTeal), NOTHING_CUT);
    const creamMadeTeal = teal(['fabric-teal', 'fabric-navy', 'fabric-cream', 'fabric-navy']);
    assert.deepEqual(creamMadeTeal.threeFabricHourglasses.map((h) => [h.sharedFabricId, h.fabricIds]), [['fabric-navy', ['fabric-cream', 'fabric-teal']]]);
    assert.deepEqual(stillCut(creamMadeTeal), NOTHING_CUT);
  });
  test('sewn sets: a three-fabric hourglass mirrored is the same kind', () => {
    const found = sewn(mirrored(fx.withFabrics(ohioHourglassIn(['fabric-cream', 'fabric-teal', 'fabric-cream', 'fabric-navy']), 'Teal')));
    assert.deepEqual(found.threeFabricHourglasses.map((h) => [h.sharedFabricId, h.fabricIds]), [['fabric-cream', ['fabric-navy', 'fabric-teal']]]);
  });
  test('sewn sets: hourglasses side by side, of four fabrics, or of three with one side by side stay cut first', () => {
    for (const fabricIds of [
      ['fabric-cream', 'fabric-cream', 'fabric-navy', 'fabric-navy'],
      ['fabric-cream', 'fabric-navy', 'fabric-teal', 'fabric-gold'],
      ['fabric-cream', 'fabric-cream', 'fabric-navy', 'fabric-teal'],
    ]) {
      const found = sewn(fx.withFabrics(ohioHourglassIn(fabricIds), 'Teal', 'Gold'));
      assert.deepEqual([found.hourglasses.length, found.threeFabricHourglasses.length], [35, 0], fabricIds.join());
      assert.deepEqual(stillCut(found), { ...NOTHING_CUT, meetNone: 4 }, fabricIds.join());
    }
  });
  test('sewn sets: a goose whose side triangles differ stays cut first', () => {
    const found = sewn(fx.withFabrics(at(fx.sampleFile('sawtooth-star'), 'piece-0010', { fabricId: 'fabric-teal' }), 'Teal'));
    assert.equal(found.geese.length, 35); assert.deepEqual(stillCut(found), { ...NOTHING_CUT, meetNone: 3 });
  });
  test('loose geese: measure unequal wing fabrics without batching, and skip missing or overlapping triangles', () => {
    const { shapes, pieces } = fx.geeseRow([['cream', 'navy']], 6.004);
    pieces[2].fabricId = 'teal';
    const analyze = patches => Q.productionCuts.analyze(fx.state({
      shapes, pieces: patches, fabrics: fx.sewingFabrics(), quilt: { width: 6.004, height: 3.002, sewing: { triangles: 'sew' } },
    }));
    const { measured, cut } = analyze(pieces);
    assert.deepEqual(measured, { w: 6, h: 3 });
    assert.ok(cut.rows.every(row => !row.sewn));
    const incomplete = analyze(pieces.slice(0, 2));
    assert.ok(!incomplete.mismatch && !incomplete.measured);
    assert.equal(incomplete.sewnSize.status, 'unmeasured');
    for (const p of pieces) {
      const duplicate = { ...p, id: 'duplicate' };
      const ambiguous = analyze([...pieces, duplicate]);
      assert.ok(!ambiguous.mismatch && !ambiguous.measured);
      assert.equal(ambiguous.sewnSize.status, 'unmeasured');
    }
  });
  test('triangle units: two overlapping copies keep their own partners in loose cuts and sewing batches', () => {
    const state = fx.hstPairs(2);
    const [a, b, c, d] = state.pieces;
    // Both diagonals coincide. Put the other block's partner first.
    const pieces = [a, { ...d, x: a.x }, { ...c, x: a.x }, b];
    const cell = (first, second) => ({ kind: 'linked', block: 'pair', copy: { rotation: 0, flipX: 1, flipY: 1 }, ids: { first: first.id, second: second.id } });
    const cells = [cell(a, b), cell(c, d)];
    const layout = { centre: { grids: [{ block: 'pair', cells }] } };
    const blocks = [{ id: 'pair', construction: { units: [{ type: 'hst', partIds: ['first', 'second'] }] } }];
    const quilt = { ...state, pieces, layout, blocks };
    const pairs = [[a.id, b.id], [c.id, d.id]];
    const ids = sets => sets.map(s => s.pieceIds);
    const rows = CP.rows(quilt, S0).rows, byId = list => new Map(list.map(p => [p.id, p]));
    const loose = membership => [...CP.looseUnits(rows, byId(pieces), byId(quilt.shapes), membership)];
    assert.deepEqual(loose(), [], 'geometry alone cannot resolve the overlap');
    const measured = loose(Q.unitMembership(quilt));
    assert.deepEqual(ids(measured), pairs);
    assert.ok(measured.every(u => u.type === 'hst'));
    assert.deepEqual(ids(sewn(quilt).triangleSquares), pairs);
    const unscoped = sewn({ ...quilt, blocks: [] });
    assert.deepEqual(unscoped.triangleSquares, [], 'neither diagonal has a unique partner without the recorded units');
    assert.deepEqual(stillCut(unscoped), { ...NOTHING_CUT, meetNone: 4 });
  });
  test('triangle units: a measured perimeter cannot certify a hole in the middle', () => {
    const state = fx.hstPairs(9, 3);
    const pieces = state.pieces.filter(p => p.x !== 1.5 || p.y !== 1.5);
    assert.equal(pieces.length, 16);
    for (const triangles of ['cut', 'sew', 'sewAndTrim']) {
      const fit = Q.productionCuts.analyze({ ...state, pieces }, S0, { triangles });
      assert.ok(Object.values(fit.sewnSize.edges).every(edge => edge.status === 'verified'));
      assert.equal(fit.sewnSize.status, 'unmeasured');
      assert.ok(!fit.measured);
    }
  });
  test('triangle units: a print template cannot be trimmed up to its larger partner', () => {
    const state = fx.state({ ...fx.triangleRow([['cream', 'navy']], fx.shape('hst', { size: 2.496 })),
      fabrics: fx.sewingFabrics(), quilt: { width: 2.496, height: 2.496 } });
    const [cream, navy] = state.fabrics;
    const fit = printBoth => Q.productionCuts.analyze({ ...state, fabrics: [
      { ...cream, directional: true }, { ...navy, directional: printBoth },
    ] });
    assert.equal(fit(false).sewnSize.status, 'unmeasured');
    const templates = fit(true);
    assert.equal(templates.sewnSize.status, 'verified');
    assert.near(templates.sewnSize.edges.top.unfinished, 2.996);
  });
  test('sewn sets: near a selection, the selection\'s set is the one the whole quilt finds, from fewer pieces', () => {
    const st = fx.hstPairs(40), chosen = st.pieces[41].id, setOf = (found) => found.triangleSquares.find((s) => s.pieceIds.includes(chosen));
    const near = CP.sewnSets(st, S0, { near: [chosen] });
    assert.deepEqual(setOf(near), setOf(CP.sewnSets(st, S0)));
    assert.ok(near.triangleSquares.length < 40, String(near.triangleSquares.length));
  });

  // Parent squares and unfinished units for a 4″ finished triangle square.
  // Each column follows the ⅛″, ¼″, ⅜″, ½″ seam order.
  test.each('sewn cuts: triangle squares at all four seams', [
    { label: 'one at a time', way: 'oneAtATime', made: 1, cuts: [4.25, 4.5, 4.75, 5] },
    { label: 'one at a time with trim', way: 'oneAtATime', made: 1, cuts: [4.5, 4.75, 5, 5.25], trim: true },
    { label: 'two at a time', way: 'twoAtATime', made: 2, cuts: [4.5, 4.875, 5.375, 5.75] },
    { label: 'eight at a time', way: 'eightAtATime', made: 8, cuts: [8.875, 9.75, 10.625, 11.5] },
  ], ({ way, made, cuts, trim = false }) => {
    SEAMS.forEach((seam, i) => {
      const square = cuts[i], target = [4.25, 4.5, 4.75, 5][i];
      assert.deepEqual(CP.sewnCut({ set: 'triangleSquares', way, finished: [4], seam, trim }), {
        made, parts: { square: { cutW: square, cutH: square, count: 1 } },
        trimTo: [target, target], trimmed: trim, centre: null,
      }, seam + '″ seam');
    });
  });
  test('four triangle squares: perimeter seam spans the diagonal of the unfinished unit', () => {
    const way = 'fourAtATime', set = 'triangleSquares';
    for (const seam of SEAMS) {
      for (let f = 0.5; f <= 12; f += 0.125) {
        const args = { set, way, seam, finished: [f] }, cut = CP.sewnCut(args);
        const size = cut.parts.square.cutW, target = f + 2 * seam;
        assert.equal(cut.made, 4);
        assert.deepEqual(cut.trimTo, [target, target]);
        assert.ok((size - 2 * seam) / Math.SQRT2 >= target);
        assert.ok((size - 0.125 - 2 * seam) / Math.SQRT2 < target);
        assert.equal(CP.sewnCut({ ...args, trim: true }).parts.square.cutW, size + 0.25);
      }
    }
  });
  test('sewn cuts: two at a time cuts the square that cutting first cuts', () => {
    for (const seam of SEAMS) {
      for (let f = 1; f <= 12; f += 0.5) {
        const sewnSquare = CP.sewnCut({ set: 'triangleSquares', way: 'twoAtATime', finished: [f], seam, trim: false }).parts.square.cutW;
        assert.equal(sewnSquare, CP.recipeFor(fx.shape('hst', { size: f }), 1, seam).cutW, f + '″ at ' + seam);
      }
    }
  });
  test('sewn sets: asked again for an unchanged quilt, the same answer comes back', () => {
    const st = fx.sampleFile('churn-dash'), first = sewn(st);
    assert.equal(sewn(st), first);
    assert.equal(sewn({ ...st, pieces: st.pieces.slice() }), first, 'the same pieces in a new list');
  });
  // Each change is made to the quilt just asked about, so it differs from the kept input in that one respect only.
  test('sewn sets: a piece replaced, the shape list replaced, a fabric removed, the fabrics reversed or another seam each gives a new answer', () => {
    const st = fx.sampleFile('churn-dash');
    const changes = {
      'a piece replaced': [{ ...st, pieces: st.pieces.map((p, i) => (i === 5 ? { ...p, x: p.x + 0.5 } : p)) }],
      'the shape list replaced': [{ ...st, shapes: st.shapes.slice() }],
      'a fabric removed': [{ ...st, fabrics: st.fabrics.slice(1) }],
      // A reordered fabric library leaves every piece as it was.
      'the fabrics reversed': [{ ...st, fabrics: st.fabrics.slice().reverse() }],
      'another seam': [st, 0.5],
    };
    for (const [name, [changed, seam]] of Object.entries(changes)) {
      const kept = sewn(st);
      assert.ok(sewn(changed, seam) !== kept, name);
    }
    assert.deepEqual(stillCut(sewn({ ...st, fabrics: st.fabrics.slice(1) })), { meetNone: 36, noFabric: 36, toTrim: 0 }, 'Cream removed: its triangles have no fabric');
    sewn(st);
    assert.deepEqual(sewn({ ...st, fabrics: st.fabrics.slice().reverse() }).triangleSquares[0].fabricIds, ['fabric-navy', 'fabric-cream'], 'the pair named in the new order');
  });
  test.timed('sewn sets: 57,600 triangles form 28,800 pairs', () => {
    const st = fx.hstPairs(28800, 240);
    const found = test.measure('sewnSets', () => CP.sewnSets(st, S0));
    assert.equal(found.triangleSquares.length, 28800);
  });

  // The sewing choice (D1.2)
  // sewingOf(quilt) reads how the quilt makes triangles, a default filled in for every kind it does not hold; sewingRules
  // lists each kind's values, the first its default.
  const SEWING_DEFAULTS = { triangles: 'cut', triangleSquares: 'twoAtATime', flyingGeese: 'fourAtATime' };
  test('sewing choice: the rules list each kind\'s values, the first its default', () => assert.deepEqual(CP.sewingRules, {
    triangles: ['cut', 'sew', 'sewAndTrim'], triangleSquares: ['twoAtATime', 'fourAtATime', 'eightAtATime', 'oneAtATime'], flyingGeese: ['fourAtATime', 'stitchAndFlip'] }));
  test('sewing choice: defaults fill what the quilt does not hold', () => {
    assert.deepEqual(CP.sewingOf({}), SEWING_DEFAULTS);
    assert.deepEqual(CP.sewingOf({ sewing: { triangles: 'sew', flyingGeese: 'stitchAndFlip' } }),
      { triangles: 'sew', triangleSquares: 'twoAtATime', flyingGeese: 'stitchAndFlip' });
    assert.deepEqual(CP.sewingOf({ sewing: { triangles: 'boil' } }), SEWING_DEFAULTS);
  });
  test('sewing choice: a value of another kind, another type or no list reads as the default', () => {
    assert.deepEqual(CP.sewingOf({ sewing: { triangles: 'eightAtATime', triangleSquares: 'sew', flyingGeese: 'constructor' } }), SEWING_DEFAULTS);
    for (const value of [['sew'], { sew: 1 }, 1, true, null, undefined]) assert.deepEqual(CP.sewingOf({ sewing: { triangles: value } }), SEWING_DEFAULTS, JSON.stringify(value));
    for (const sewing of ['sew', ['sew'], 5, true, null, undefined]) assert.deepEqual(CP.sewingOf({ sewing }), SEWING_DEFAULTS, 'sewing ' + JSON.stringify(sewing));
  });
  test('sewing choice: only the quilt\'s own entries are read', () => {
    assert.deepEqual(CP.sewingOf(Object.create({ sewing: { triangles: 'sew' } })), SEWING_DEFAULTS, 'a sewing the quilt inherits');
    assert.deepEqual(CP.sewingOf({ sewing: Object.create({ triangles: 'sew' }) }), SEWING_DEFAULTS, 'a choice the sewing inherits');
    assert.deepEqual(CP.sewingOf({ sewing: JSON.parse('{"__proto__":{"triangles":"sew"},"flyingGeese":"stitchAndFlip"}') }),
      { ...SEWING_DEFAULTS, flyingGeese: 'stitchAndFlip' }, 'a __proto__ key of a file');
  });

  // Sew first, triangle squares two at a time (D1.3)
  // SEW the choice to sew first; sewnRowsOf(state, settings) the rows sewn first; pairsQuilt(pairs, size) a row of triangle
  // squares from (0, 0), each two half-square triangles of size in the fabrics of one [a, b] of pairs, the library Cream,
  // Navy and Teal (ids cream, navy, teal); rowOf(rows, fabricId) that fabric's one row.
  const SEW = { triangles: 'sew' };
  const sewnRowsOf = (state, settings = CP.settings(state.quilt)) => CP.rows(state, settings, SEW).rows;
  const pairsQuilt = (pairs, size = 4) => fx.state({
    ...fx.triangleRow(pairs, fx.shape('hst', { size })), fabrics: fx.sewingFabrics(),
    quilt: { width: pairs.length * size, height: size },
  });
  const rowOf = (rows, fabricId) => { const found = rows.filter((r) => r.fabricId === fabricId); assert.equal(found.length, 1, fabricId + ' rows'); return found[0]; };
  const CREAM_NAVY = ['cream', 'navy'], CREAM_TEAL = ['cream', 'teal'];

  test('sewn rows: Churn Dash sewn first has 18 + 18 squares 4⅞″ and no triangle row', () => {
    const rows = sewnRowsOf(fx.sampleFile('churn-dash'));
    assert.deepEqual(rows.filter((r) => r.recipe.kind === 'square-cut'), [], 'no triangle row');
    const sewn = rows.filter((r) => r.sewn);
    assert.deepEqual(sewn.map((r) => [r.fabricId, r.count, r.recipe.kind, r.recipe.name, r.recipe.cutW, r.recipe.cutH, r.recipe.finished, r.pieceIds.length]),
      [['fabric-cream', 18, 'rect', 'square', 4.875, 4.875, [4], 36], ['fabric-navy', 18, 'rect', 'square', 4.875, 4.875, [4], 36]]);
    const cream = sewn[0];
    assert.deepEqual(cream.sewn, { set: 'triangleSquares', way: 'twoAtATime', part: 'square', made: 36, needed: 36, spare: 0,
      partners: [{ fabricId: 'fabric-navy', squares: 18, made: 36, needed: 36, spare: 0 }] });
    assert.deepEqual(cream.recipe.sewn, { set: 'triangleSquares', way: 'twoAtATime', part: 'square', trimTo: [4.5, 4.5], trimmed: false, centre: null, cutAfter: true, corners: null });
    assert.equal(cream.recipe.key, 'sewn|triangleSquares|twoAtATime|square|4.875x4.875|4');
    assert.deepEqual([cream.hand, cream.reversed, cream.flags, cream.recipe.piecesPerCut, cream.recipe.odd], [false, false, { template: false, odd: false }, 1, false]);
  });
  test('sewn rows: a sewn row stands where the triangle row stood', () => {
    const st = fx.sampleFile('churn-dash'), settings = CP.settings(st.quilt);
    const places = (rows) => rows.map((r) => r.fabricId + ' ' + r.recipe.cutW + ' ' + r.recipe.cutH);
    assert.deepEqual(places(CP.rows(st, settings, SEW).rows), places(CP.rows(st, settings).rows));
  });
  test('sewn rows: Make 2 multiplies first, then pairs', () => {
    const st = fx.sampleFile('churn-dash'), rows = sewnRowsOf(st, { ...CP.settings(st.quilt), copies: 2 }).filter((r) => r.sewn);
    assert.deepEqual(rows.map((r) => [r.count, r.sewn.made, r.sewn.needed, r.sewn.spare]), [[36, 72, 72, 0], [36, 72, 72, 0]]);
  });
  test('sewn rows: three triangle squares take 2 + 2 squares, 1 spare', () => {
    const rows = sewnRowsOf(pairsQuilt([CREAM_NAVY, CREAM_NAVY, CREAM_NAVY]));
    for (const fabricId of CREAM_NAVY) {
      const row = rowOf(rows, fabricId);
      assert.deepEqual([row.count, row.sewn.made, row.sewn.needed, row.sewn.spare, row.pieceIds.length], [2, 4, 3, 1, 3], fabricId);
    }
  });
  test('sewn rows: a fabric paired with two fabrics has one row', () => {
    const rows = sewnRowsOf(pairsQuilt([CREAM_NAVY, CREAM_TEAL, CREAM_NAVY, CREAM_TEAL, CREAM_NAVY]));
    const cream = rowOf(rows, 'cream');
    assert.deepEqual([cream.count, cream.sewn.made, cream.sewn.needed, cream.sewn.spare, cream.pieceIds.length], [3, 6, 5, 1, 5]);
    assert.deepEqual(cream.sewn.partners, [{ fabricId: 'navy', squares: 2, made: 4, needed: 3, spare: 1 }, { fabricId: 'teal', squares: 1, made: 2, needed: 2, spare: 0 }]);
    assert.deepEqual(rowOf(rows, 'navy').sewn.partners, [{ fabricId: 'cream', squares: 2, made: 4, needed: 3, spare: 1 }]);
    assert.deepEqual(rowOf(rows, 'teal').sewn.partners, [{ fabricId: 'cream', squares: 1, made: 2, needed: 2, spare: 0 }]);
  });
  test('sewn rows: a sewn square wider than the fabric is too big, not joined', () => {
    const st = pairsQuilt([CREAM_NAVY], 39.5), settings = CP.settings(st.quilt);
    const row = rowOf(CP.rows(st, settings, SEW).rows, 'cream'), planned = Q.yardage.planRow(row, settings);
    assert.deepEqual([row.recipe.kind, row.recipe.cutW], ['rect', 40.375]);
    assert.deepEqual([planned.tooBig, planned.join], [true, null]);
  });
  test('sewn rows: the rows carry the sets sewn first and the triangles still cut', () => {
    const st = pairsQuilt([CREAM_NAVY, CREAM_NAVY, CREAM_NAVY]), sewn = CP.rows(st, CP.settings(st.quilt), SEW).sewn;
    assert.deepEqual(sewn.stillCut, { meetNone: [], noFabric: [], toTrim: [] });
    assert.deepEqual(sewn.sets.map((s) => [s.set, s.way, s.finished, s.fabricIds, s.needed, s.sewings, s.made, s.spare, s.pieceIds.length]),
      [['triangleSquares', 'twoAtATime', [4], CREAM_NAVY, 3, 2, 4, 1, 6]]);
    assert.deepEqual(sewn.sets[0].parts, { square: { fabricId: null, cutW: 4.875, cutH: 4.875, count: 1 } });
    assert.deepEqual([sewn.sets[0].trimTo, sewn.sets[0].centre], [[4.5, 4.5], null]);
  });
  // A way no entry of SEWN_WAYS names (the quilt never holds one: sewingOf keeps only the listed values) reads as its kind's default.
  test('sewn rows: a way no entry names reads as its kind\'s default', () => {
    const st = fx.sampleFile('churn-dash'), settings = CP.settings(st.quilt);
    const keys = (sewing) => CP.rows(st, settings, sewing).rows.map((r) => r.recipe.key);
    assert.ok(keys(SEW).some((key) => key.startsWith('sewn|triangleSquares|twoAtATime|')));
    for (const way of ['sixteenAtATime', 'stitchAndFlip', 'constructor']) assert.deepEqual(keys({ triangles: 'sew', triangleSquares: way }), keys(SEW), way);
  });
  // Guard: a third argument is ignored before D1.3, and cut first stays today's path after it.
  test('sewn rows: cut first gives today\'s rows exactly', () => {
    for (const slug of ['churn-dash', 'sawtooth-star', 'ohio-star']) {
      const st = fx.sampleFile(slug), settings = CP.settings(st.quilt);
      assert.deepEqual(CP.rows(st, settings, { triangles: 'cut', triangleSquares: 'eightAtATime', flyingGeese: 'stitchAndFlip' }), CP.rows(st, settings), slug);
    }
  });

  // Hourglass squares and geese (D1.4)
  // SEAMS the four seam allowances; sewnOf(rows) the rows sewn first as [fabric, count, kind, name, cutW, cutH, finished,
  // pieces]; geeseQuilt(pairs) fx.geeseRow's geese 6″ × 3″ in Cream and Navy (ids cream, navy).
  const sewnOf = (rows) => rows.filter((r) => r.sewn).map((r) => [r.fabricId, r.count, r.recipe.kind, r.recipe.name, r.recipe.cutW, r.recipe.cutH, r.recipe.finished, r.pieceIds.length]);
  const geeseQuilt = (pairs) => fx.state({ ...fx.geeseRow(pairs), fabrics: [fx.fabric('Cream', 'cream'), fx.fabric('Navy', 'navy')], quilt: { width: pairs.length * 6, height: 3 } });

  test('sewn cuts: hourglass at the four seams', () => {
    const cut = (seam) => CP.sewnCut({ set: 'hourglasses', way: 'twoAtATime', finished: [4], seam, trim: false });
    assert.deepEqual(SEAMS.map(cut), [[4.625, 4.25, 2.125], [5.25, 4.5, 2.25], [5.875, 4.75, 2.375], [6.5, 5, 2.5]].map(([square, trimmed, centre]) => (
      { made: 2, parts: { square: { cutW: square, cutH: square, count: 1 } }, trimTo: [trimmed, trimmed], trimmed: false, centre })));
  });
  test('sewn cuts: geese four at a time at the four seams', () => {
    const cut = (seam) => CP.sewnCut({ set: 'geese', way: 'fourAtATime', finished: [6, 3], seam, trim: false });
    assert.deepEqual(SEAMS.map(cut), [[6.625, 3.5], [7.25, 3.875], [7.875, 4.375], [8.5, 4.75]].map(([large, small], i) => (
      { made: 4, parts: { goose: { cutW: large, cutH: large, count: 1 }, side: { cutW: small, cutH: small, count: 4 } },
        trimTo: [6 + 2 * SEAMS[i], 3 + 2 * SEAMS[i]], trimmed: false, centre: 3 + SEAMS[i] })));
  });
  test('sewn cuts: hourglass and geese cut the squares cutting first cuts', () => {
    const cutFirst = (shape, seam) => CP.recipeFor(shape, 1, seam).cutW;
    for (const seam of SEAMS) {
      for (let f = 1; f <= 12; f += 0.5) {
        const hourglass = CP.sewnCut({ set: 'hourglasses', way: 'twoAtATime', finished: [f], seam, trim: false }).parts.square.cutW;
        assert.equal(hourglass, cutFirst(fx.shape('qst', { size: f }), seam), 'hourglass ' + f + '″ at ' + seam);
        const geese = CP.sewnCut({ set: 'geese', way: 'fourAtATime', finished: [f, f / 2], seam, trim: false }).parts;
        assert.equal(geese.goose.cutW, cutFirst(fx.shape('isoTriangle', { w: f, h: f / 2 }), seam), 'goose ' + f + '″ at ' + seam);
        assert.equal(geese.side.cutW, cutFirst(fx.shape('hst', { size: f / 2 }), seam), 'side ' + f / 2 + '″ at ' + seam);
      }
    }
  });
  test('sewn rows: Ohio Star sewn first has 18 + 18 squares 5¼″', () => {
    const rows = sewnRowsOf(fx.sampleFile('ohio-star'));
    assert.deepEqual(rows.filter((r) => r.recipe.kind === 'square-cut'), [], 'no triangle row');
    assert.deepEqual(sewnOf(rows), [['fabric-cream', 18, 'rect', 'square', 5.25, 5.25, [4], 72], ['fabric-navy', 18, 'rect', 'square', 5.25, 5.25, [4], 72]]);
    const cream = rows.find((r) => r.sewn);
    assert.deepEqual(cream.sewn, { set: 'hourglasses', way: 'twoAtATime', part: 'square', made: 36, needed: 36, spare: 0,
      partners: [{ fabricId: 'fabric-navy', squares: 18, made: 36, needed: 36, spare: 0 }] });
    assert.deepEqual(cream.recipe.sewn, { set: 'hourglasses', way: 'twoAtATime', part: 'square', trimTo: [4.5, 4.5], trimmed: false, centre: 2.25, cutAfter: true, corners: null });
    assert.equal(cream.recipe.key, 'sewn|hourglasses|twoAtATime|square|5.25x5.25|4');
  });
  test('sewn rows: Sawtooth Star sewn first has 9 Cream squares 7¼″ and 36 Navy squares 3⅞″', () => {
    const rows = sewnRowsOf(fx.sampleFile('sawtooth-star'));
    assert.deepEqual(rows.filter((r) => r.recipe.kind === 'square-cut'), [], 'no triangle row');
    assert.deepEqual(sewnOf(rows), [['fabric-cream', 9, 'rect', 'square', 7.25, 7.25, [6, 3], 36], ['fabric-navy', 36, 'rect', 'square', 3.875, 3.875, [6, 3], 72]]);
    const [goose, side] = rows.filter((r) => r.sewn);
    assert.deepEqual(goose.sewn, { set: 'geese', way: 'fourAtATime', part: 'goose', made: 36, needed: 36, spare: 0,
      partners: [{ fabricId: 'fabric-navy', squares: 9, made: 36, needed: 36, spare: 0 }] });
    assert.deepEqual(side.sewn, { set: 'geese', way: 'fourAtATime', part: 'side', made: 36, needed: 36, spare: 0,
      partners: [{ fabricId: 'fabric-cream', squares: 36, made: 36, needed: 36, spare: 0 }] });
    assert.deepEqual(goose.recipe.sewn, { set: 'geese', way: 'fourAtATime', part: 'goose', trimTo: [6.5, 3.5], trimmed: false, centre: 3.25, cutAfter: true, corners: null });
    assert.deepEqual([goose.recipe.key, side.recipe.key], ['sewn|geese|fourAtATime|goose|7.25x7.25|6x3', 'sewn|geese|fourAtATime|side|3.875x3.875|6x3']);
  });
  test('sewn rows: 37 geese take 10 large and 40 small squares, 3 spare', () => {
    const st = geeseQuilt(fx.many(37, () => ['cream', 'navy'])), sewn = CP.rows(st, CP.settings(st.quilt), SEW);
    assert.deepEqual(sewn.sewn.sets.map((s) => [s.set, s.way, s.fabricIds, s.needed, s.sewings, s.made, s.spare]), [['geese', 'fourAtATime', ['cream', 'navy'], 37, 10, 40, 3]]);
    assert.deepEqual(sewn.sewn.sets[0].parts, { goose: { fabricId: 'cream', cutW: 7.25, cutH: 7.25, count: 1 }, side: { fabricId: 'navy', cutW: 3.875, cutH: 3.875, count: 4 } });
    assert.deepEqual(sewnOf(sewn.rows), [['cream', 10, 'rect', 'square', 7.25, 7.25, [6, 3], 37], ['navy', 40, 'rect', 'square', 3.875, 3.875, [6, 3], 74]]);
    assert.deepEqual(sewn.rows.map((r) => [r.sewn.made, r.sewn.needed, r.sewn.spare]), [[40, 37, 3], [40, 37, 3]]);
  });

  // Eight at a time (D1.6)
  // EIGHT the choice to sew first with triangle squares eight at a time.
  const EIGHT = { triangles: 'sew', triangleSquares: 'eightAtATime' };
  test('sewn cuts: eight at a time rounds its own size, not twice the two-at-a-time cut', () => {
    const cut = (way) => CP.sewnCut({ set: 'triangleSquares', way, finished: [4], seam: 0.125, trim: false }).parts.square.cutW;
    assert.deepEqual([cut('twoAtATime'), cut('eightAtATime')], [4.5, 8.875]);
  });
  test('sewn rows: Churn Dash eight at a time is 5 + 5 squares 9¾″, 4 spare', () => {
    const st = fx.sampleFile('churn-dash'), sewn = CP.rows(st, CP.settings(st.quilt), EIGHT).rows.filter((r) => r.sewn);
    assert.deepEqual(sewn.map((r) => [r.fabricId, r.count, r.recipe.kind, r.recipe.cutW, r.recipe.cutH, r.recipe.finished, r.pieceIds.length]),
      [['fabric-cream', 5, 'rect', 9.75, 9.75, [4], 36], ['fabric-navy', 5, 'rect', 9.75, 9.75, [4], 36]]);
    const cream = sewn[0];
    assert.deepEqual(cream.sewn, { set: 'triangleSquares', way: 'eightAtATime', part: 'square', made: 40, needed: 36, spare: 4,
      partners: [{ fabricId: 'fabric-navy', squares: 5, made: 40, needed: 36, spare: 4 }] });
    assert.deepEqual(cream.recipe.sewn, { set: 'triangleSquares', way: 'eightAtATime', part: 'square', trimTo: [4.5, 4.5], trimmed: false, centre: null, cutAfter: true, corners: null });
    assert.equal(cream.recipe.key, 'sewn|triangleSquares|eightAtATime|square|9.75x9.75|4');
  });
  test('sewn rows: eight at a time counts Make first, then the sewings', () => {
    const st = fx.sampleFile('churn-dash'), rows = CP.rows(st, { ...CP.settings(st.quilt), copies: 2 }, EIGHT).rows.filter((r) => r.sewn);
    assert.deepEqual(rows.map((r) => [r.count, r.sewn.made, r.sewn.needed, r.sewn.spare]), [[9, 72, 72, 0], [9, 72, 72, 0]]);
  });
  test('sewn rows: eight at a time for 20″ triangle squares on 40″ fabric is too big, not joined', () => {
    const st = pairsQuilt([CREAM_NAVY], 20), settings = CP.settings(st.quilt);
    const row = rowOf(CP.rows(st, settings, EIGHT).rows, 'cream'), planned = Q.yardage.planRow(row, settings);
    assert.deepEqual([row.recipe.kind, row.recipe.cutW], ['rect', 41.75]);
    assert.deepEqual([planned.tooBig, planned.join], [true, null]);
  });
  test('sewn rows: the rows carry the sets sewn eight at a time', () => {
    const st = pairsQuilt([CREAM_NAVY, CREAM_NAVY, CREAM_NAVY]), sets = CP.rows(st, CP.settings(st.quilt), EIGHT).sewn.sets;
    assert.deepEqual(sets.map((s) => [s.set, s.way, s.finished, s.fabricIds, s.needed, s.sewings, s.made, s.spare, s.pieceIds.length]),
      [['triangleSquares', 'eightAtATime', [4], CREAM_NAVY, 3, 1, 8, 5, 6]]);
    assert.deepEqual(sets[0].parts, { square: { fabricId: null, cutW: 9.75, cutH: 9.75, count: 1 } });
  });

  // Stitch and flip (D1.5)
  // FLIP the choice to sew first with flying geese stitch and flip.
  const FLIP = { triangles: 'sew', flyingGeese: 'stitchAndFlip' };
  test('sewn cuts: stitch and flip geese at the four seams', () => {
    const cut = (seam) => CP.sewnCut({ set: 'geese', way: 'stitchAndFlip', finished: [6, 3], seam, trim: false });
    assert.deepEqual(SEAMS.map(cut), [[6.25, 3.25], [6.5, 3.5], [6.75, 3.75], [7, 4]].map(([w, h]) => (
      { made: 1, parts: { goose: { cutW: w, cutH: h, count: 1 }, side: { cutW: h, cutH: h, count: 2 } }, trimTo: null, trimmed: false, centre: null })));
  });
  test('sewn cuts: corners for a 10″ snowball with 2½″ corners', () => {
    const cut = (seam) => CP.sewnCut({ set: 'corners', way: 'stitchAndFlip', finished: [10], seam, trim: false, corners: 4, leg: 2.5 });
    assert.deepEqual(SEAMS.map(cut), [[10.25, 2.75], [10.5, 3], [10.75, 3.25], [11, 3.5]].map(([base, corner]) => (
      { made: 1, parts: { base: { cutW: base, cutH: base, count: 1 }, corner: { cutW: corner, cutH: corner, count: 4 } }, trimTo: null, trimmed: false, centre: null })));
    const rectangle = CP.sewnCut({ set: 'corners', way: 'stitchAndFlip', finished: [10, 6], seam: 0.25, trim: false, corners: 2, leg: 2.5 });
    assert.deepEqual(rectangle.parts, { base: { cutW: 10.5, cutH: 6.5, count: 1 }, corner: { cutW: 3, cutH: 3, count: 2 } }, 'a rectangle base cuts both its sides');
  });
  test('sewn rows: Sawtooth Star stitch and flip has 36 Cream rectangles 6½″ × 3½″ and 72 Navy squares 3½″', () => {
    const st = fx.sampleFile('sawtooth-star'), rows = CP.rows(st, CP.settings(st.quilt), FLIP).rows;
    assert.deepEqual(rows.filter((r) => r.recipe.kind === 'square-cut'), [], 'no triangle row');
    assert.deepEqual(sewnOf(rows), [['fabric-cream', 36, 'rect', 'rectangle', 6.5, 3.5, [6, 3], 36], ['fabric-navy', 72, 'rect', 'square', 3.5, 3.5, [6, 3], 72]]);
    const [goose, side] = rows.filter((r) => r.sewn);
    assert.deepEqual(goose.sewn, { set: 'geese', way: 'stitchAndFlip', part: 'goose', made: 36, needed: 36, spare: 0,
      partners: [{ fabricId: 'fabric-navy', squares: 36, made: 36, needed: 36, spare: 0 }] });
    assert.deepEqual(side.sewn, { set: 'geese', way: 'stitchAndFlip', part: 'side', made: 36, needed: 36, spare: 0,
      partners: [{ fabricId: 'fabric-cream', squares: 72, made: 36, needed: 36, spare: 0 }] });
    assert.deepEqual(goose.recipe.sewn, { set: 'geese', way: 'stitchAndFlip', part: 'goose', trimTo: null, trimmed: false, centre: null, cutAfter: false, corners: null });
    assert.deepEqual([goose.recipe.key, side.recipe.key], ['sewn|geese|stitchAndFlip|goose|6.5x3.5|6x3', 'sewn|geese|stitchAndFlip|side|3.5x3.5|6x3']);
  });
  // Replaces D1.4's "sets of a kind with no way of sewing yet stay in their cut-first rows (until D1.5 adds corners)":
  // corners are now sewn first, always stitch and flip, whatever the geese choice.
  test('sewn rows: the snowball fixture is a square 10½″ and 4 squares 3″', () => {
    const st = cornersQuilt(), sewn = CP.rows(st, CP.settings(st.quilt), SEW);
    assert.deepEqual(sewn.rows.filter((r) => !r.sewn), [], 'no cut-first row is left');
    assert.deepEqual(sewnOf(sewn.rows), [['A', 1, 'rect', 'square', 10.5, 10.5, [10], 1], ['J', 4, 'rect', 'square', 3, 3, [2.5], 4]]);
    const [base, corner] = sewn.rows;
    assert.deepEqual(base.sewn, { set: 'corners', way: 'stitchAndFlip', part: 'base', made: 1, needed: 1, spare: 0,
      partners: [{ fabricId: 'J', squares: 1, made: 1, needed: 1, spare: 0 }] });
    assert.deepEqual(base.recipe.sewn, { set: 'corners', way: 'stitchAndFlip', part: 'base', trimTo: null, trimmed: false, centre: null, cutAfter: false,
      corners: { count: 4, leg: 2.5, fabricId: 'J' } });
    assert.deepEqual(corner.sewn, { set: 'corners', way: 'stitchAndFlip', part: 'corner', made: 1, needed: 1, spare: 0,
      partners: [{ fabricId: 'A', squares: 4, made: 1, needed: 1, spare: 0 }], bases: { squares: 1, rectangles: 0 } });
    assert.equal(corner.recipe.sewn.corners, null);
    assert.deepEqual(sewn.sewn.sets.map((s) => [s.set, s.way, s.finished, s.fabricIds, s.needed, s.sewings, s.made, s.spare, s.pieceIds.length]),
      [['corners', 'stitchAndFlip', [10], ['J', 'A'], 1, 1, 1, 0, 5]]);
    assert.deepEqual(sewn.sewn.sets[0].parts, { base: { fabricId: 'A', cutW: 10.5, cutH: 10.5, count: 1 }, corner: { fabricId: 'J', cutW: 3, cutH: 3, count: 4 } });
    assert.deepEqual(sewn.sewn.stillCut, { meetNone: [], noFabric: [], toTrim: [] });
    assert.deepEqual(CP.rows(st, CP.settings(st.quilt), FLIP).rows, sewn.rows, 'the geese choice does not change corners');
  });
  // The snowball fixture beside a 10″ square of A with one corner of J: two Sew first blocks, one corner row.
  test('sewn rows: a corner row has one partner per base fabric, its counts summed over the blocks it serves', () => {
    const snowball = cornersQuilt(), oneCorner = fx.custom([[0, 0], [10, 0], [10, 7.5], [7.5, 10], [0, 10]]), hst = snowball.shapes[1];
    const st = { ...snowball, shapes: [...snowball.shapes, oneCorner],
      pieces: [...snowball.pieces, fx.at(oneCorner, 12, 0, { fabricId: 'A' }), fx.at(hst, 19.5, 7.5, { rotation: 180, fabricId: 'J' })] };
    const sewn = CP.rows(st, CP.settings(st.quilt), SEW), corner = sewn.rows.find((r) => r.fabricId === 'J');
    assert.equal(sewn.sewn.sets.length, 2, 'two blocks');
    assert.deepEqual([corner.count, corner.pieceIds.length, corner.sewn.partners, corner.sewn.bases],
      [5, 5, [{ fabricId: 'A', squares: 5, made: 2, needed: 2, spare: 0 }], { squares: 2, rectangles: 0 }]);
  });

  // Hourglass squares of three fabrics (D1.5b)
  // TEAL_FOR_NAVY an hourglass made with Teal for one of its Navy triangles; threeRows(rows) the rows of three-fabric
  // hourglasses as [fabric, part, count, made, needed, spare, pieces]; twoRows(rows) the two-fabric hourglass rows as sewnOf
  // gives them; partRow(rows, fabricId, part) that fabric's one row of that part.
  const TEAL_FOR_NAVY = fx.oneNavyIn('fabric-teal');
  const threeRows = (rows) => rows.filter((r) => r.sewn && r.sewn.set === 'threeFabricHourglasses')
    .map((r) => [r.fabricId, r.sewn.part, r.count, r.sewn.made, r.sewn.needed, r.sewn.spare, r.pieceIds.length]);
  const twoRows = (rows) => sewnOf(rows.filter((r) => r.sewn && r.sewn.set === 'hourglasses'));
  const partRow = (rows, fabricId, part) => {
    const found = rows.filter((r) => r.fabricId === fabricId && r.sewn && r.sewn.part === part);
    assert.equal(found.length, 1, fabricId + ' ' + part + ' rows');
    return found[0];
  };

  test('sewn cuts: three-fabric hourglass at the four seams', () => {
    const cut = (seam) => CP.sewnCut({ set: 'threeFabricHourglasses', way: 'twoAtATime', finished: [4], seam, trim: false });
    assert.deepEqual(SEAMS.map(cut), [[4.625, 4.25, 2.125], [5.25, 4.5, 2.25], [5.875, 4.75, 2.375], [6.5, 5, 2.5]].map(([square, trimmed, centre]) => (
      { made: 4, parts: { shared: { cutW: square, cutH: square, count: 2 }, other: { cutW: square, cutH: square, count: 1 } }, trimTo: [trimmed, trimmed], trimmed: false, centre })));
    for (const seam of SEAMS) {
      const two = CP.sewnCut({ set: 'hourglasses', way: 'twoAtATime', finished: [4], seam, trim: false }), three = cut(seam);
      assert.deepEqual([three.parts.shared.cutW, three.trimTo, three.centre], [two.parts.square.cutW, two.trimTo, two.centre], 'the two-fabric hourglass\'s at ' + seam);
    }
  });
  test('sewn rows: 36 three-fabric hourglasses take 18 squares of the shared fabric and 9 of each other', () => {
    const st = fx.ohioHourglasses([[36, TEAL_FOR_NAVY]], 'Teal'), result = CP.rows(st, CP.settings(st.quilt), SEW);
    assert.deepEqual(result.rows.filter((r) => r.recipe.kind === 'square-cut'), [], 'no triangle row');
    assert.deepEqual(twoRows(result.rows), [], 'no two-fabric hourglass row');
    assert.deepEqual(threeRows(result.rows), [['fabric-cream', 'shared', 18, 36, 36, 0, 72], ['fabric-navy', 'other', 9, 36, 36, 0, 36], ['fabric-teal', 'other', 9, 36, 36, 0, 36]]);
    const cream = partRow(result.rows, 'fabric-cream', 'shared'), navy = partRow(result.rows, 'fabric-navy', 'other'), teal = partRow(result.rows, 'fabric-teal', 'other');
    assert.deepEqual(cream.sewn.partners, [{ fabricId: 'fabric-navy', withFabricId: 'fabric-teal', squares: 18, made: 36, needed: 36, spare: 0 }]);
    assert.deepEqual(navy.sewn.partners, [{ fabricId: 'fabric-cream', withFabricId: 'fabric-teal', squares: 9, made: 36, needed: 36, spare: 0 }]);
    assert.deepEqual(teal.sewn.partners, [{ fabricId: 'fabric-cream', withFabricId: 'fabric-navy', squares: 9, made: 36, needed: 36, spare: 0 }]);
    assert.deepEqual([cream.recipe.kind, cream.recipe.name, cream.recipe.cutW, cream.recipe.cutH, cream.recipe.finished], ['rect', 'square', 5.25, 5.25, [4]]);
    assert.deepEqual(cream.recipe.sewn, { set: 'threeFabricHourglasses', way: 'twoAtATime', part: 'shared', trimTo: [4.5, 4.5], trimmed: false, centre: 2.25, cutAfter: true, corners: null });
    assert.deepEqual([cream.recipe.key, navy.recipe.key], ['sewn|threeFabricHourglasses|twoAtATime|shared|5.25x5.25|4', 'sewn|threeFabricHourglasses|twoAtATime|other|5.25x5.25|4']);
    assert.deepEqual(result.sewn.sets.map((s) => [s.set, s.way, s.finished, s.fabricIds, s.needed, s.sewings, s.made, s.spare, s.pieceIds.length]),
      [['threeFabricHourglasses', 'twoAtATime', [4], ['fabric-cream', 'fabric-navy', 'fabric-teal'], 36, 9, 36, 0, 144]]);
    assert.deepEqual(result.sewn.sets[0].parts, { shared: { fabricId: 'fabric-cream', cutW: 5.25, cutH: 5.25, count: 2 }, other: { fabricId: null, cutW: 5.25, cutH: 5.25, count: 1 } });
    // As cutting first takes for them: each square cut twice on the diagonal gives 4 triangles.
    const cutFirst = CP.rows(st, CP.settings(st.quilt)).rows.filter((r) => r.recipe.kind === 'square-cut');
    assert.deepEqual(cutFirst.map((r) => [r.fabricId, r.count / r.recipe.piecesPerCut, r.recipe.cutW]), [['fabric-cream', 18, 5.25], ['fabric-navy', 9, 5.25], ['fabric-teal', 9, 5.25]]);
  });
  test('sewn rows: 6 three-fabric hourglasses take 4 + 2 + 2 squares, 2 spare', () => {
    const st = fx.ohioHourglasses([[6, TEAL_FOR_NAVY]], 'Teal'), rows = sewnRowsOf(st);
    assert.deepEqual(threeRows(rows), [['fabric-cream', 'shared', 4, 8, 6, 2, 12], ['fabric-navy', 'other', 2, 8, 6, 2, 6], ['fabric-teal', 'other', 2, 8, 6, 2, 6]]);
    assert.deepEqual(partRow(rows, 'fabric-cream', 'shared').sewn.partners, [{ fabricId: 'fabric-navy', withFabricId: 'fabric-teal', squares: 4, made: 8, needed: 6, spare: 2 }]);
    assert.deepEqual(twoRows(rows), [['fabric-cream', 15, 'rect', 'square', 5.25, 5.25, [4], 60], ['fabric-navy', 15, 'rect', 'square', 5.25, 5.25, [4], 60]], 'the other 30 stay two-fabric rows');
  });
  test('sewn rows: a fabric shared in one three-fabric hourglass and not in another counts each apart', () => {
    const [navy, cream, teal] = ['fabric-navy', 'fabric-cream', 'fabric-teal'];
    const st = fx.ohioHourglasses([[2, () => [navy, cream, navy, teal]], [2, () => [teal, cream, teal, navy]]], 'Teal'), rows = sewnRowsOf(st);
    const creamOther = partRow(rows, cream, 'other');
    assert.deepEqual([creamOther.count, creamOther.sewn.made, creamOther.sewn.needed, creamOther.sewn.spare, creamOther.pieceIds.length], [2, 8, 4, 4, 4]);
    assert.deepEqual(creamOther.sewn.partners, [{ fabricId: navy, withFabricId: teal, squares: 1, made: 4, needed: 2, spare: 2 },
      { fabricId: teal, withFabricId: navy, squares: 1, made: 4, needed: 2, spare: 2 }]);
    assert.deepEqual([partRow(rows, navy, 'shared').sewn.partners, partRow(rows, navy, 'other').sewn.partners],
      [[{ fabricId: cream, withFabricId: teal, squares: 2, made: 4, needed: 2, spare: 2 }], [{ fabricId: teal, withFabricId: cream, squares: 1, made: 4, needed: 2, spare: 2 }]]);
  });
  // Guard: the two-fabric hourglass's rows and partners are as D1.4 pins them.
  test('sewn rows: two-fabric hourglasses keep their rows', () => {
    const rows = sewnRowsOf(fx.sampleFile('ohio-star'));
    assert.deepEqual(sewnOf(rows), [['fabric-cream', 18, 'rect', 'square', 5.25, 5.25, [4], 72], ['fabric-navy', 18, 'rect', 'square', 5.25, 5.25, [4], 72]]);
    assert.deepEqual(rows.filter((r) => r.sewn).map((r) => r.sewn.partners), [[{ fabricId: 'fabric-navy', squares: 18, made: 36, needed: 36, spare: 0 }],
      [{ fabricId: 'fabric-cream', squares: 18, made: 36, needed: 36, spare: 0 }]]);
  });

  // Trim to size (D1.7)
  // TRIM the choice to sew first and trim to size; trimCut(set, way, finished, seam) sewnCut's answer under it; sidesAt(set,
  // way, finished, part) that part's cut [cutW, cutH] at each of SEAMS under it.
  const TRIM = { triangles: 'sewAndTrim' };
  const trimCut = (set, way, finished, seam) => CP.sewnCut({ set, way, finished, seam, trim: true });
  const sidesAt = (set, way, finished, part) => SEAMS.map((seam) => { const p = trimCut(set, way, finished, seam).parts[part]; return [p.cutW, p.cutH]; });
  const squares = (sides) => sides.map((side) => [side, side]);

  test('sewn cuts: trim to size at the four seams', () => {
    assert.deepEqual(sidesAt('triangleSquares', 'twoAtATime', [4], 'square'), squares([4.75, 5, 5.5, 6]), 'two at a time');
    // Exact 8.854, 9.707, 10.561 and 11.414, plus ¼″, up to the ¼″.
    assert.deepEqual(sidesAt('triangleSquares', 'eightAtATime', [4], 'square'), squares([9.25, 10, 11, 11.75]), 'eight at a time');
    assert.deepEqual(sidesAt('hourglasses', 'twoAtATime', [4], 'square'), squares([4.75, 5.5, 6, 6.75]), 'hourglass');
    for (const part of ['shared', 'other']) assert.deepEqual(sidesAt('threeFabricHourglasses', 'twoAtATime', [4], part), squares([4.75, 5.5, 6, 6.75]), 'three fabrics, ' + part);
    assert.deepEqual(sidesAt('geese', 'fourAtATime', [6, 3], 'goose'), squares([6.75, 7.5, 8, 8.75]), 'geese, large');
    assert.deepEqual(sidesAt('geese', 'fourAtATime', [6, 3], 'side'), squares([3.75, 4, 4.5, 5]), 'geese, small');
    assert.deepEqual(trimCut('triangleSquares', 'twoAtATime', [4], 0.25),
      { made: 2, parts: { square: { cutW: 5, cutH: 5, count: 1 } }, trimTo: [4.5, 4.5], trimmed: true, centre: null }, 'the cut says it is trimmed, to the same size');
    assert.deepEqual([trimCut('geese', 'fourAtATime', [6, 3], 0.25).trimTo, trimCut('geese', 'fourAtATime', [6, 3], 0.25).centre], [[6.5, 3.5], 3.25]);
  });
  test('sewn cuts: trim to size gives the published sizes at ¼″', () => {
    const side = (set, way, finished, part = 'square') => trimCut(set, way, finished, 0.25).parts[part].cutW;
    for (let f = 2; f <= 12; f += 1) {
      assert.equal(side('triangleSquares', 'twoAtATime', [f]), f + 1, 'two at a time ' + f);
      assert.equal(side('hourglasses', 'twoAtATime', [f]), f + 1.5, 'hourglass ' + f);
      assert.equal(side('threeFabricHourglasses', 'twoAtATime', [f], 'shared'), f + 1.5, 'three-fabric hourglass ' + f);
      assert.equal(side('triangleSquares', 'eightAtATime', [f]), (f + 1) * 2, 'eight at a time ' + f);
      const w = f, h = w / 2;
      assert.equal(side('geese', 'fourAtATime', [w, h], 'goose'), w + 1.5, 'goose ' + w);
      assert.equal(side('geese', 'fourAtATime', [w, h], 'side'), h + 1, 'side ' + h);
    }
  });
  test('sewn cuts: eight at a time trimmed leaves each triangle square at least ⅛″ to trim', () => {
    for (const seam of SEAMS) {
      for (let f = 1; f <= 12; f += 0.5) {
        const cut = trimCut('triangleSquares', 'eightAtATime', [f], seam).parts.square.cutW;
        const toTrim = cut / 2 - Math.SQRT2 * seam - (f + 2 * seam);
        assert.ok(toTrim >= 0.125 - 0.001, f + '″ at ' + seam + ': ' + toTrim.toFixed(4));
      }
    }
  });
  // Guard: trim is ignored by stitch and flip and corners before D1.7 too.
  test('sewn cuts: trim to size leaves stitch and flip and corners exact', () => {
    for (const seam of SEAMS) {
      const flip = (trim) => CP.sewnCut({ set: 'geese', way: 'stitchAndFlip', finished: [6, 3], seam, trim });
      const corners = (trim) => CP.sewnCut({ set: 'corners', way: 'stitchAndFlip', finished: [10], seam, trim, corners: 4, leg: 2.5 });
      assert.deepEqual(flip(true), flip(false), 'stitch and flip at ' + seam);
      assert.deepEqual(corners(true), corners(false), 'corners at ' + seam);
    }
  });
  // Guard: the shipped rule for a triangle off the ruler does not change.
  test('cut plan: a triangle to trim keeps its 1⁄16″ rule', () => {
    const r = R('hst', { size: 4.1 });
    assert.deepEqual([r.cutW, r.trim], [5.25, true]);   // 4.1 + 0.8536 + 0.0625 = 5.016, up to the next ¼″
  });
  // Replaces D1.3's guard "sewn rows: trim to size cuts as sew first does (until D1.7 adds trim to size)".
  test('sewn rows: trim to size cuts Churn Dash\'s squares 5″, to trim to 4½″', () => {
    const st = fx.sampleFile('churn-dash'), settings = CP.settings(st.quilt), rows = CP.rows(st, settings, TRIM).rows;
    assert.deepEqual(sewnOf(rows), [['fabric-cream', 18, 'rect', 'square', 5, 5, [4], 36], ['fabric-navy', 18, 'rect', 'square', 5, 5, [4], 36]]);
    const cream = rows.find((r) => r.sewn);
    assert.deepEqual(cream.recipe.sewn, { set: 'triangleSquares', way: 'twoAtATime', part: 'square', trimTo: [4.5, 4.5], trimmed: true, centre: null, cutAfter: true, corners: null });
    assert.equal(cream.recipe.key, 'sewn|triangleSquares|twoAtATime|square|5x5|4');
    const eight = CP.rows(st, settings, { ...TRIM, triangleSquares: 'eightAtATime' }).rows.find((r) => r.sewn);
    assert.deepEqual([eight.count, eight.recipe.cutW, eight.recipe.sewn.trimmed], [5, 10, true], 'the kind\'s choice holds under trim to size');
  });
  test('sewn rows: trim to size cuts stitch and flip geese and corners as sew first does', () => {
    const keys = (st, sewing) => CP.rows(st, CP.settings(st.quilt), sewing).rows.map((r) => r.recipe.key);
    const sawtooth = fx.sampleFile('sawtooth-star');
    assert.deepEqual(keys(sawtooth, { ...TRIM, flyingGeese: 'stitchAndFlip' }), keys(sawtooth, FLIP), 'stitch and flip');
    assert.deepEqual(keys(cornersQuilt(), TRIM), keys(cornersQuilt(), SEW), 'corners');
    assert.equal(CP.rows(cornersQuilt(), CP.settings(cornersQuilt().quilt), TRIM).rows[0].recipe.sewn.trimmed, false);
  });
  // Guard (after review), extended for one at a time (after D3c): a way trims to size exactly when it says what its
  // squares are trimmed to (it has n), whether or not it cuts on the diagonal after sewing, and every way that cuts on the
  // diagonal after sewing is trimmed (D1-5), so a way added with trimTo and no n, or cutting after sewing with neither,
  // cannot be cut exact under trim to size unseen. Every way of every kind is reached through its rows.
  test('sewn rows: under trim to size every way that says what to trim to is trimmed, and no other', () => {
    const quilts = [[fx.sampleFile('churn-dash'), {}], [fx.sampleFile('churn-dash'), { triangleSquares: 'fourAtATime' }],
      [fx.sampleFile('churn-dash'), { triangleSquares: 'eightAtATime' }],
      [fx.sampleFile('churn-dash'), { triangleSquares: 'oneAtATime' }], [fx.sampleFile('ohio-star'), {}],
      [fx.ohioHourglasses([[36, TEAL_FOR_NAVY]], 'Teal'), {}], [fx.sampleFile('sawtooth-star'), {}], [fx.sampleFile('sawtooth-star'), { flyingGeese: 'stitchAndFlip' }],
      [cornersQuilt(), {}]];
    const reached = new Set();
    for (const [st, kinds] of quilts) {
      for (const row of CP.rows(st, CP.settings(st.quilt), { ...TRIM, ...kinds }).rows.filter((r) => r.sewn)) {
        const { set, way, part, trimmed, trimTo, cutAfter } = row.recipe.sewn;
        reached.add(set + ' ' + way);
        assert.equal(trimmed, trimTo !== null, set + ' ' + way + ' ' + part);
        if (cutAfter) assert.equal(trimmed, true, set + ' ' + way + ' ' + part + ' cuts after sewing');
      }
    }
    assert.deepEqual([...reached].sort(), ['corners stitchAndFlip', 'geese fourAtATime', 'geese stitchAndFlip', 'hourglasses twoAtATime',
      'threeFabricHourglasses twoAtATime', 'triangleSquares eightAtATime', 'triangleSquares fourAtATime', 'triangleSquares oneAtATime', 'triangleSquares twoAtATime']);
  });

  // The side panel sewn first (D1.8)
  // The first two are guards: D1.1 built sewnSets' near search to this task's rule.
  test('sewn sets: near a selection neither reads nor replaces the kept answer', () => {
    const st = fx.hstPairs(40), kept = sewn(st), chosen = kept.triangleSquares[0].pieceIds[0];
    const near = CP.sewnSets(st, CP.settings(st.quilt), { near: [chosen] });
    assert.ok(near.triangleSquares.length < kept.triangleSquares.length, String(near.triangleSquares.length));
    assert.equal(sewn(st), kept, 'the kept answer is still the whole quilt\'s');
  });
  test('sewn sets: near a selection with no piece left, nothing is found', () => {
    const st = fx.sampleFile('churn-dash'), chosen = st.pieces[0].id;
    const gone = { ...st, pieces: st.pieces.map((p) => (p.id === chosen ? { ...p, shapeId: 'gone' } : p)) };
    const empty = { triangleSquares: [], hourglasses: [], threeFabricHourglasses: [], geese: [], corners: [], stillCut: { meetNone: [], noFabric: [], toTrim: [] } };
    assert.deepEqual(CP.sewnSets(gone, CP.settings(st.quilt), { near: [chosen] }), empty, 'a piece whose shape is gone');
    assert.deepEqual(CP.sewnSets(st, CP.settings(st.quilt), { near: ['no-such-piece'] }), empty, 'no piece at all');
  });
  // Guard: a file's shape whose points do not start at 0,0 lies farther from its piece's centre than half its box's
  // diagonal; pieceMatrix places it by its box's size, so this base, its centre at (45, 45), is drawn from (0, 0) to (10, 10).
  // Measured by half its diagonal (7.07″), the reach (28.4″) would leave the base out of its corners' near search.
  test('sewn sets: near a corner, its base is found when the base\'s shape is drawn far from 0,0', () => {
    const [octagon, places] = fx.SNOWBALL;
    const base = fx.custom(octagon.map(([x, y]) => [x - 40, y - 40])), hst = fx.shape('hst', { size: 2.5 });
    const corners = places.map(([x, y, rotation]) => fx.at(hst, x, y, { rotation, fabricId: 'f2' }));
    const st = fx.state({ shapes: [base, hst], fabrics: [fx.fabric('One', 'f1'), fx.fabric('Two', 'f2')], quilt: { width: 60, height: 60 },
      pieces: [fx.piece(base, { x: 45, y: 45, fabricId: 'f1' }), ...corners] });
    const whole = sewn(st);
    assert.equal(whole.corners.length, 1, 'the whole quilt finds the base and its corners');
    assert.deepEqual(CP.sewnSets(st, CP.settings(st.quilt), { near: [corners[0].id] }).corners, whole.corners);
  });
  test('sewn pieces: the selected pieces of sets sewn alike share one answer, by kind, way, size and fabrics', () => {
    const st = fx.sampleFile('churn-dash'), settings = CP.settings(st.quilt), found = sewn(st);
    const ids = [...found.triangleSquares[0].pieceIds, found.triangleSquares[1].pieceIds[0]], loose = st.pieces.find((p) => !found.triangleSquares.some((s) => s.pieceIds.includes(p.id)));
    const byPiece = CP.sewnPieces(st, settings, CP.sewingOf({ sewing: { triangles: 'sew' } }), [...ids, loose.id]);
    assert.equal(byPiece.has(loose.id), false, 'a piece in no set has no answer');
    assert.ok(ids.every((id) => byPiece.get(id) === byPiece.get(ids[0])), 'one answer for all');
    assert.deepEqual(byPiece.get(ids[0]), { set: 'triangleSquares', way: 'twoAtATime', finished: [4], fabricIds: ['fabric-cream', 'fabric-navy'],
      cut: { made: 2, parts: { square: { cutW: 4.875, cutH: 4.875, count: 1 } }, trimTo: [4.5, 4.5], trimmed: false, centre: null } });
  });
  test('sewn pieces: a big selection takes the whole quilt\'s answer, kept until the quilt or the choice changes', () => {
    const st = fx.hstPairs(40), settings = CP.settings(st.quilt), all = st.pieces.map((p) => p.id);
    const sew = CP.sewingOf({ sewing: { triangles: 'sew' } }), trim = CP.sewingOf({ sewing: { triangles: 'sewAndTrim' } });
    const first = CP.sewnPieces(st, settings, sew, all);
    assert.equal(first.size, 80);
    assert.equal(CP.sewnPieces(st, settings, CP.sewingOf({ sewing: { triangles: 'sew' } }), all.slice(0, 50)), first, 'most of the quilt asked again');
    assert.ok(CP.sewnPieces(st, settings, trim, all) !== first, 'another choice');
    assert.ok(CP.sewnPieces(fx.hstPairs(40), settings, sew, all) !== first, 'another quilt');
    assert.deepEqual([...CP.sewnPieces(st, settings, sew, [all[40]]).keys()], [all[40]], 'a small selection: its own piece only');
  });

  // The D1 fix wave
  // piecesFound(found) how many pieces a search took in, in sets or still cut; nearOf(state, id) the search near one piece.
  const piecesFound = (found) => ['triangleSquares', 'hourglasses', 'threeFabricHourglasses'].reduce((n, kind) => n + found[kind].length * (kind === 'triangleSquares' ? 2 : 4), 0) +
    found.geese.length * 3 + found.corners.reduce((n, set) => n + 1 + set.corners.length, 0) + Object.values(found.stillCut).reduce((n, ids) => n + ids.length, 0);
  const nearOf = (state, id) => CP.sewnSets(state, CP.settings(state.quilt), { near: [id] });
  test('sewn sets: a shape no piece uses, or a piece far away at a larger scale, does not widen the search near a selection', () => {
    const st = fx.hstPairs(40), chosen = st.pieces[41].id, alone = piecesFound(nearOf(st, chosen));
    assert.ok(alone < 80, alone + ' pieces near');
    const unused = { ...st, shapes: [...st.shapes, fx.shape('rectangle', { w: 30, h: 1 })] };
    assert.equal(piecesFound(nearOf(unused, chosen)), alone, 'a shape no piece uses');
    // A ¼″ square at 400% reaches no farther than a triangle 1″ at 100%; the largest scale times the largest shape would.
    const small = fx.shape('square', { size: 0.25 }), far = fx.piece(small, { x: 20, y: 30, scale: 4, fabricId: 'f1' });
    const scaled = { ...st, shapes: [...st.shapes, small], pieces: [...st.pieces, far], quilt: { ...st.quilt, height: 40 } };
    assert.equal(piecesFound(nearOf(scaled, chosen)), alone, 'a small shape at a larger scale, far away');
  });
  test('sewn pieces: a small selection asked again with nothing changed gets the kept answer; another quilt, choice or selection a fresh one', () => {
    const st = fx.hstPairs(40), settings = CP.settings(st.quilt), ids = [st.pieces[10].id, st.pieces[11].id];
    const sew = CP.sewingOf({ sewing: { triangles: 'sew' } }), trim = CP.sewingOf({ sewing: { triangles: 'sewAndTrim' } });
    const first = CP.sewnPieces(st, settings, sew, ids);
    assert.deepEqual([...first.keys()], ids);
    assert.equal(CP.sewnPieces(st, settings, CP.sewingOf({ sewing: { triangles: 'sew' } }), ids.slice()), first, 'asked again');
    const moved = { ...st, pieces: st.pieces.map((p, i) => (i === 11 ? { ...p, y: p.y + 5 } : p)) };
    assert.deepEqual([...CP.sewnPieces(moved, settings, sew, ids).keys()], [], 'a piece moved away: no set');
    const reversed = { ...st, fabrics: st.fabrics.slice().reverse() };
    assert.deepEqual(CP.sewnPieces(reversed, settings, sew, ids).get(ids[0]).fabricIds, ['f2', 'f1'], 'the fabrics reversed');
    assert.equal(CP.sewnPieces(st, settings, trim, ids).get(ids[0]).cut.trimmed, true, 'another choice');
    assert.deepEqual([...CP.sewnPieces(st, settings, sew, [ids[0]]).keys()], [ids[0]], 'another selection');
    assert.deepEqual([...CP.sewnPieces(st, settings, sew, [ids[1]]).keys()], [ids[1]], 'another selection of the same length');
    const again = CP.sewnPieces(st, settings, sew, ids);
    assert.ok(again !== first, 'the kept answer went with the last change');
    assert.deepEqual([...again], [...first]);
  });
  // The gathered sets' fabric list comes through to each set the rows carry, so a kept gathering hands back the same list.
  test('sewn rows: asked again with nothing changed, the sets are gathered once; another quilt or choice gathers them again', () => {
    const st = fx.sampleFile('churn-dash'), settings = CP.settings(st.quilt);
    const setsOf = (state, sewing) => CP.rows(state, settings, sewing).sewn.sets;
    const first = setsOf(st, SEW)[0];
    assert.equal(setsOf(st, { ...SEW })[0].fabricIds, first.fabricIds, 'asked again');
    const eight = setsOf(st, { ...SEW, triangleSquares: 'eightAtATime' })[0];
    assert.deepEqual([eight.way, eight.fabricIds !== first.fabricIds], ['eightAtATime', true], 'another choice');
    const back = setsOf(st, SEW)[0];
    assert.deepEqual([back.way, back.fabricIds !== first.fabricIds], ['twoAtATime', true], 'the choice put back: gathered again');
    assert.deepEqual(setsOf({ ...st, fabrics: st.fabrics.slice().reverse() }, SEW)[0].fabricIds, ['fabric-navy', 'fabric-cream'], 'the fabrics reversed');
    const moved = at(st, 'piece-0006', { fabricId: 'fabric-cream' });
    assert.deepEqual(setsOf(moved, SEW).map((s) => s.needed), [35], 'a triangle given its partner\'s fabric');
  });

  // One at a time (after D3c)
  const ONE = { triangles: 'sew', triangleSquares: 'oneAtATime' };
  test('sewing choice: one at a time is read, and a way no list holds still reads as two at a time', () => {
    assert.deepEqual(CP.sewingOf({ sewing: ONE }), { ...SEWING_DEFAULTS, ...ONE });
    for (const way of ['OneAtATime', 'threeAtATime']) assert.deepEqual(CP.sewingOf({ sewing: { triangles: 'sew', triangleSquares: way } }), { ...SEWING_DEFAULTS, triangles: 'sew' }, way);
  });
  test('sewn rows: Churn Dash one at a time is 36 + 36 squares 4½″, none spare, its key its own', () => {
    const st = fx.sampleFile('churn-dash'), settings = CP.settings(st.quilt), rows = CP.rows(st, settings, ONE).rows;
    assert.deepEqual(rows.filter((r) => r.recipe.kind === 'square-cut'), [], 'no triangle row');
    assert.deepEqual(sewnOf(rows), [['fabric-cream', 36, 'rect', 'square', 4.5, 4.5, [4], 36], ['fabric-navy', 36, 'rect', 'square', 4.5, 4.5, [4], 36]]);
    const cream = rows.find((r) => r.sewn);
    assert.deepEqual(cream.sewn, { set: 'triangleSquares', way: 'oneAtATime', part: 'square', made: 36, needed: 36, spare: 0,
      partners: [{ fabricId: 'fabric-navy', squares: 36, made: 36, needed: 36, spare: 0 }] });
    assert.deepEqual(cream.recipe.sewn, { set: 'triangleSquares', way: 'oneAtATime', part: 'square', trimTo: [4.5, 4.5], trimmed: false, centre: null, cutAfter: false, corners: null });
    assert.equal(cream.recipe.key, 'sewn|triangleSquares|oneAtATime|square|4.5x4.5|4');
    const twoAtATime = CP.rows(st, settings, SEW).rows.find((r) => r.sewn).recipe.key;
    const plain = rows.find((r) => !r.sewn && r.fabricId === 'fabric-cream' && r.recipe.name === 'square' && r.recipe.cutW === 4.5);
    assert.ok(plain, 'Cream has a plain square row of the same cut');
    assert.deepEqual([cream.recipe.key !== twoAtATime, cream.recipe.key !== plain.recipe.key], [true, true], [cream.recipe.key, twoAtATime, plain.recipe.key].join(' '));
  });
  test('sewn rows: Churn Dash one at a time under trim to size cuts 36 + 36 squares 4¾″, to trim to 4½″', () => {
    const st = fx.sampleFile('churn-dash'), rows = CP.rows(st, CP.settings(st.quilt), { ...TRIM, triangleSquares: 'oneAtATime' }).rows;
    assert.deepEqual(sewnOf(rows), [['fabric-cream', 36, 'rect', 'square', 4.75, 4.75, [4], 36], ['fabric-navy', 36, 'rect', 'square', 4.75, 4.75, [4], 36]]);
    const cream = rows.find((r) => r.sewn);
    assert.deepEqual(cream.recipe.sewn, { set: 'triangleSquares', way: 'oneAtATime', part: 'square', trimTo: [4.5, 4.5], trimmed: true, centre: null, cutAfter: false, corners: null });
    assert.equal(cream.recipe.key, 'sewn|triangleSquares|oneAtATime|square|4.75x4.75|4');
  });
  test('sewn rows: one at a time sews each pair on its own, so a fabric with several partners at odd counts takes no extra square', () => {
    const st = pairsQuilt([...fx.many(3, () => ['navy', 'teal']), ...fx.many(3, () => ['cream', 'navy'])]), settings = CP.settings(st.quilt);
    const navy = (sewing) => rowOf(CP.rows(st, settings, sewing).rows, 'navy');
    const one = navy(ONE);
    assert.deepEqual([one.count, one.sewn.made, one.sewn.needed, one.sewn.spare, one.pieceIds.length], [6, 6, 6, 0, 6]);
    assert.deepEqual(one.sewn.partners, [{ fabricId: 'cream', squares: 3, made: 3, needed: 3, spare: 0 }, { fabricId: 'teal', squares: 3, made: 3, needed: 3, spare: 0 }]);
    assert.equal(navy(SEW).count, 4, 'two at a time takes one more square for each odd pairing');
  });

  // ---------------------------------------------------------------- directional fabrics (R8)
  const dirSolid = (id = 'D') => ({ ...fx.fabric('Dir Solid', id), directional: true });
  const dirImage = (id = 'DI') => ({ id, name: 'Dir Print', kind: 'image', dataUrl: 'data:image/png;base64,AAAA', imgW: 10, imgH: 10, widthIn: 6, directional: true });

  test('cut-plan directional: horizontal and vertical rectangles stay distinct rows with cutW/cutH locked to print axes', () => {
    const h = fx.shape('rectangle', { w: 6, h: 2 }), v = fx.shape('rectangle', { w: 2, h: 6 });
    const nonDir = CP.rows(fx.state({ shapes: [h, v], fabrics: [fx.fabric('A', 'A')], pieces: [fx.piece(h, { fabricId: 'A' }), fx.piece(v, { fabricId: 'A' })] }), S0).rows;
    assert.equal(nonDir.length, 1, 'non-directional merges 6×2 and 2×6');
    assert.equal('directional' in nonDir[0], false, 'non-directional row omits directional');

    const rows = CP.rows(fx.state({ shapes: [h, v], fabrics: [dirSolid()], pieces: [fx.piece(h, { fabricId: 'D' }), fx.piece(v, { fabricId: 'D' })] }), S0).rows;
    assert.equal(rows.length, 2, 'directional keeps 6×2 and 2×6 separate');
    assert.deepEqual(rows.map((r) => [r.recipe.cutW, r.recipe.cutH, r.recipe.finished, r.directional]), [
      [6.5, 2.5, [6, 2], true],
      [2.5, 6.5, [2, 6], true],
    ]);
    assert.ok(rows[0].recipe.key !== rows[1].recipe.key);
  });

  test('cut-plan directional: image fill.rotation -90 with piece.rotation 90 aligns upright and merges with vertical 2×6', () => {
    const h = fx.shape('rectangle', { w: 6, h: 2 }), v = fx.shape('rectangle', { w: 2, h: 6 });
    const pRotated = fx.piece(h, { fabricId: 'DI', rotation: 90, fill: { rotation: -90 } });
    const p270 = fx.piece(h, { fabricId: 'DI', rotation: 90, fill: { rotation: 270 } });
    const pVertical = fx.piece(v, { fabricId: 'DI' });
    const rows = CP.rows(fx.state({ shapes: [h, v], fabrics: [dirImage()], pieces: [pRotated, p270, pVertical] }), S0).rows;
    assert.equal(rows.length, 1, 'all three vertical upright cuts merge into one row');
    assert.deepEqual([rows[0].count, rows[0].recipe.cutW, rows[0].recipe.cutH, rows[0].recipe.finished], [3, 2.5, 6.5, [2, 6]]);
  });

  test('cut-plan directional: solid directional ignores stale fill.rotation; image handles 359.7° wraparound and oblique 45°', () => {
    const h = fx.shape('rectangle', { w: 6, h: 2 });
    const solidRow = CP.rows(fx.state({ shapes: [h], fabrics: [dirSolid()], pieces: [fx.piece(h, { fabricId: 'D', fill: { rotation: 45 } })] }), S0).rows[0];
    assert.equal(solidRow.recipe.kind, 'rect', 'solid ignores stale fill.rotation');
    assert.deepEqual([solidRow.recipe.cutW, solidRow.recipe.cutH], [6.5, 2.5]);

    const wrapRow = CP.rows(fx.state({ shapes: [h], fabrics: [dirImage()], pieces: [fx.piece(h, { fabricId: 'DI', fill: { rotation: 359.7 } })] }), S0).rows[0];
    assert.equal(wrapRow.recipe.kind, 'template', 'preserve the requested 359.7° print axis');
    assert.deepEqual([wrapRow.recipe.cutW, wrapRow.recipe.cutH], [6.625, 2.625]);

    const obliqueRow = CP.rows(fx.state({ shapes: [h], fabrics: [dirImage()], pieces: [fx.piece(h, { fabricId: 'DI', fill: { rotation: 45 } })] }), S0).rows[0];
    assert.equal(obliqueRow.recipe.kind, 'template', 'oblique 45° becomes directional template');
    assert.equal(obliqueRow.directional, true);
  });

  test('cut-plan directional: drawn rectangle tilted 0.4° includes the print-space overhang', () => {
    const rad = (0.4 * Math.PI) / 180, c = Math.cos(rad), s = Math.sin(rad);
    const rot = ([x, y]) => [x * c - y * s, x * s + y * c];
    const tilted = fx.custom([[0, 0], [40, 0], [40, 2], [0, 2]].map(rot));
    const row = CP.rows(fx.state({ shapes: [tilted], fabrics: [dirSolid()], pieces: [fx.piece(tilted, { fabricId: 'D' })] }), S0).rows[0];
    assert.equal(row.recipe.kind, 'template');
    assert.deepEqual([row.recipe.cutW, row.recipe.cutH], [40.625, 2.875]);
  });

  test('cut-plan directional: diamond, angleDiamond, equilateral, hst, qst and parallelogram routing', () => {
    const eqDia = fx.shape('diamond', { w: 4, h: 4 });
    const dia0 = CP.rows(fx.state({ shapes: [eqDia], fabrics: [dirImage()], pieces: [fx.piece(eqDia, { fabricId: 'DI' })] }), S0).rows[0];
    assert.equal(dia0.recipe.kind, 'template', 'equal-diagonal diamond at 0° is oblique template');
    const dia45 = CP.rows(fx.state({ shapes: [eqDia], fabrics: [dirImage()], pieces: [fx.piece(eqDia, { fabricId: 'DI', fill: { rotation: 45 } })] }), S0).rows[0];
    assert.equal(dia45.recipe.kind, 'rect', 'equal-diagonal diamond at fill.rotation 45° is axis-aligned square');

    const ad = fx.shape('angleDiamond', { side: 2, angle: 60 });
    const adRow = CP.rows(fx.state({ shapes: [ad], fabrics: [dirSolid()], pieces: [fx.piece(ad, { fabricId: 'D', scale: 2 })] }), S0).rows[0];
    assert.equal(adRow.recipe.kind, 'template');
    assert.deepEqual(adRow.recipe.measures, [['side', 4, false], ['angle', 60, false, 'deg']], 'angleDiamond keeps degree measure unscaled');

    for (const sh of [fx.shape('equilateral', { size: 4 }), fx.shape('hst', { size: 3 }), fx.shape('qst', { size: 6 })]) {
      const r = CP.rows(fx.state({ shapes: [sh], fabrics: [dirSolid()], pieces: [fx.piece(sh, { fabricId: 'D' })] }), S0).rows[0];
      assert.equal(r.recipe.kind, 'template', sh.type + ' routes to directional template');
    }

    // Rhombus parallelogram: 0° and 180° stay strip with chiral: true splitting / and \ leans; 90° becomes template
    const rhom = fx.shape('parallelogram', { w: 2, h: Math.sqrt(3), slant: 1 });
    const p0 = fx.piece(rhom, { fabricId: 'DI', flipX: 1 });
    const p180 = fx.piece(rhom, { fabricId: 'DI', flipX: 1, fill: { rotation: 180 } });
    const pFlip = fx.piece(rhom, { fabricId: 'DI', flipX: -1 });
    const p90 = fx.piece(rhom, { fabricId: 'DI', fill: { rotation: 90 } });
    const pRows = CP.rows(fx.state({ shapes: [rhom], fabrics: [dirImage()], pieces: [p0, p180, pFlip, p90] }), S0).rows;
    const stripRows = pRows.filter((r) => r.recipe.kind === 'strip');
    const tplRows = pRows.filter((r) => r.recipe.kind === 'template');
    assert.equal(stripRows.length, 2, 'chiral rhombus splits / and \\ leans into 2 strip rows');
    assert.deepEqual(stripRows.map((r) => r.count).sort((a, b) => a - b), [1, 2], '0° and 180° merge; flipped splits');
    assert.equal(tplRows.length, 1, '90° rotated parallelogram becomes template');
  });

  test('cut-plan directional: templates distinguish 0°, 90° and mirrored print orientations without sorting cutW/cutH', () => {
    const kite = fx.shape('kite', { w: 2, h: 6, cross: 1.5 });
    const p0 = fx.piece(kite, { fabricId: 'DI' });
    const p90 = fx.piece(kite, { fabricId: 'DI', fill: { rotation: 90 } });
    const pFlipY = fx.piece(kite, { fabricId: 'DI', flipY: -1 });
    const rows = CP.rows(fx.state({ shapes: [kite], fabrics: [dirImage()], pieces: [p0, p90, pFlipY] }), S0).rows;
    assert.equal(rows.length, 3, '0°, 90° and flipY=-1 stay three distinct directional template rows');
    const upright = rows.find((r) => r.pieceIds.includes(p0.id));
    const sideways = rows.find((r) => r.pieceIds.includes(p90.id));
    assert.ok(upright.recipe.cutW < upright.recipe.cutH, 'upright kite has cutW < cutH');
    assert.ok(sideways.recipe.cutW > sideways.recipe.cutH, '90°-rotated kite has cutW > cutH');
  });

  test('cut-plan directional: excluded from sewnSets and toggling directional invalidates sewnSets cache', () => {
    const st = pairsQuilt([['navy', 'cream']]);
    const settings = CP.settings(st.quilt);
    assert.equal(CP.sewnSets(st, settings).triangleSquares.length, 1, 'non-directional pairs sew first');
    st.fabrics.find((f) => f.id === 'navy').directional = true;
    const after = CP.sewnSets(st, settings);
    assert.equal(after.triangleSquares.length, 0, 'directional fabric excluded from sewnSets');
    assert.equal(after.stillCut.meetNone.length, 1, 'only the non-directional partner lands in stillCut.meetNone');
    const sewn = CP.rows(st, settings, SEW);
    assert.equal(sewn.sewn.sets.length, 0);
    assert.equal(sewn.rows.find((r) => r.fabricId === 'navy').recipe.kind, 'template');
  });

  test('cut-plan (R18c): mitred border layout trapezoid gets strip recipe with 3″ mitre allowance while library trapezoid stays template', () => {
    const sq12 = fx.shape('square', { size: 12 }, 'sq12');
    const base = fx.design(fx.state({
      shapes: [sq12],
      fabrics: [fx.fabric('Navy', 'navy'), fx.fabric('Cream', 'cream')],
      quilt: { width: 12, height: 24 },
      pieces: [fx.at(sq12, 0, 0, { fabricId: 'navy' }), fx.at(sq12, 0, 12, { fabricId: 'navy' })],
    }));
    let n = 0;
    const st = fx.applied(base, Q.borders.addBorder(base, { width: 3, fabricId: 'cream', mitred: true }, (p) => p + ++n));
    // Outer quilt is 18″ × 30″: top/bottom outer = 18″ -> cutW = 21″, cutH = 3.5″; left/right outer = 30″ -> cutW = 33″, cutH = 3.5″.
    const guide = Q.cuttingPage.build(st);
    const cream = guide.fabrics.find((f) => f.fabricId === 'cream');
    assert.equal(cream.rows.length, 2, 'two mitred border strip rows (18″ pair and 30″ pair)');
    const sorted = cream.rows.slice().sort((a, b) => a.recipe.cutW - b.recipe.cutW);
    assert.deepEqual(sorted.map((r) => [r.count, r.recipe.kind, r.recipe.name, r.recipe.cutW, r.recipe.cutH, r.recipe.mitredBorder]), [
      [2, 'rect', 'mitred border strip', 21, 3.5, true],
      [2, 'rect', 'mitred border strip', 33, 3.5, true],
    ]);
    const text = Q.cuttingPage.rowText(sorted[0], guide.settings);
    assert.ok(text.main.includes('mitred border strips') && text.detail.includes('includes extra length to mitre the 45° corners'), JSON.stringify(text));

    // Generic library trapezoid of the exact same dimensions remains a template cut
    const libTrap = fx.shape('trapezoid', { top: 12, bottom: 18, h: 3 }, 'lib_trap');
    assert.equal(CP.recipeFor(libTrap, 1, 0.25).kind, 'template');
  });

  test('cut-plan directional (mitred border): fill.rotation 0° keeps axes, 90° swaps cutW/cutH/finished, 30° falls back to directional template', () => {
    const mitreTrap = { ...fx.shape('trapezoid', { top: 12, bottom: 18, h: 3 }, 'mitre_trap'), mitredBorder: true };
    const p0 = fx.piece(mitreTrap, { fabricId: 'DI', fill: { rotation: 0 } });
    const p90 = fx.piece(mitreTrap, { fabricId: 'DI', fill: { rotation: 90 } });
    const p30 = fx.piece(mitreTrap, { fabricId: 'DI', fill: { rotation: 30 } });
    const rows = CP.rows(fx.state({ shapes: [mitreTrap], fabrics: [dirImage()], pieces: [p0, p90, p30] }), S0).rows;
    assert.equal(rows.length, 3, '0°, 90° and 30° directional mitred borders stay distinct rows');

    const r0 = rows.find((r) => r.pieceIds.includes(p0.id)).recipe;
    assert.deepEqual([r0.kind, r0.name, r0.mitredBorder, r0.directional, r0.cutW, r0.cutH, r0.exactW, r0.exactH, r0.finished],
      ['rect', 'mitred border strip', true, true, 21, 3.5, 21, 3.5, [18, 3]]);

    const r90 = rows.find((r) => r.pieceIds.includes(p90.id)).recipe;
    assert.deepEqual([r90.kind, r90.name, r90.mitredBorder, r90.directional, r90.cutW, r90.cutH, r90.exactW, r90.exactH, r90.finished],
      ['rect', 'mitred border strip', true, true, 3.5, 21, 3.5, 21, [3, 18]]);
    assert.ok(r0.key !== r90.key, '0° and 90° directional mitred borders have distinct keys');

    const r30 = rows.find((r) => r.pieceIds.includes(p30.id)).recipe;
    assert.equal(r30.kind, 'template', 'oblique 30° mitred border falls through to directionalTemplateRecipe');
    assert.equal(r30.directional, true);
    assert.equal(r30.mitredBorder, undefined);
  });

  test('cut-plan (R19): MAX_ANGLE_DRIFT bounds physical edge drift to 0.015″ while keeping 0.5° forgiveness on small patches', () => {
    assert.equal(CP.maxAngleDrift, 0.015);
    // 4″ × 40″ custom parallelogram skewed 0.358° (within 0.5° ANGLE_SLACK, but 40·sin(0.358°) = 0.250″ > 0.015″): must cut with template.
    const skewed4x40 = fx.custom([[0, 0], [4, 0], [4.25, 40], [0.25, 40]], 'Skewed 4x40');
    assert.equal(CP.recipeFor(skewed4x40, 1, 0.25).kind, 'template', 'non-directional skewed 4×40 routes to template');
    const dirSkewRow = CP.rows(fx.state({ shapes: [skewed4x40], fabrics: [dirSolid()], pieces: [fx.piece(skewed4x40, { fabricId: 'D' })] }), S0).rows[0];
    assert.equal(dirSkewRow.recipe.kind, 'template', 'directional skewed 4×40 routes to template');

    // Small 1.5″ × 1.5″ custom quad skewed 0.4° (1.5·sin(0.4°) = 0.0105″ <= 0.015″): stays rect.
    const dSmall = 1.5 * Math.tan((0.4 * Math.PI) / 180);
    const smallSkew = fx.custom([[0, 0], [1.5, 0], [1.5 + dSmall, 1.5], [dSmall, 1.5]], 'Small skew');
    assert.equal(CP.recipeFor(smallSkew, 1, 0.25).kind, 'rect', 'small 1.5″ patch within 0.015″ drift stays rect');
    const dirSmallRow = CP.rows(fx.state({ shapes: [smallSkew], fabrics: [dirSolid()], pieces: [fx.piece(smallSkew, { fabricId: 'D' })] }), S0).rows[0];
    assert.equal(dirSmallRow.recipe.kind, 'rect', 'directional small 1.5″ patch within 0.015″ drift stays rect');

    // True large half-diamond and half-hexagon stay strip; 0.3° custom vertex drift (> 0.015″) routes to template.
    const hd20 = fx.shape('halfDiamond', { side: 20 });
    assert.equal(CP.recipeFor(hd20, 1, 0.25).kind, 'strip');
    const hdPts = hd20.points.map((p) => [p[0], p[1]]);
    const tipIdx = hdPts.findIndex((p) => p[0] > 10);
    hdPts[tipIdx] = [hdPts[tipIdx][0], hdPts[tipIdx][1] + 0.15];
    assert.equal(CP.recipeFor(fx.custom(hdPts, 'Skewed half diamond'), 1, 0.25).kind, 'template');

    const hh20 = fx.shape('halfHexagon', { side: 20 });
    assert.equal(CP.recipeFor(hh20, 1, 0.25).kind, 'strip');
    const hhPts = hh20.points.map(([x, y]) => (y < 1 ? [x + 0.12, y] : [x, y]));
    assert.equal(CP.recipeFor(fx.custom(hhPts, 'Skewed half hexagon'), 1, 0.25).kind, 'template');
  });

  test('cut-plan (R20 & R21): diagonalJoin border recipes keep distinct keys and bindingGrainOf reads straight vs bias', () => {
    const plainBorder = { ...fx.shape('rectangle', { w: 48, h: 4 }, 'b_plain'), layout: true };
    const diagBorder = { ...fx.shape('rectangle', { w: 48, h: 4 }, 'b_diag'), layout: true, diagonalJoin: true };
    const mitreDiag = { ...fx.shape('trapezoid', { top: 40, bottom: 48, h: 4 }, 'b_mdiag'), layout: true, mitredBorder: true, diagonalJoin: true };

    const rPlain = CP.recipeFor(plainBorder, 1, 0.25);
    const rDiag = CP.recipeFor(diagBorder, 1, 0.25);
    const rMitreDiag = CP.recipeFor(mitreDiag, 1, 0.25);
    assert.equal(rPlain.diagonalJoin, undefined);
    assert.equal(rDiag.diagonalJoin, true);
    assert.ok(rPlain.key !== rDiag.key, 'diagonal-join rect does not merge with straight-join rect');
    assert.equal(rMitreDiag.mitredBorder, true);
    assert.equal(rMitreDiag.diagonalJoin, true);
    assert.ok(rMitreDiag.key.startsWith('mitre|diag|'), rMitreDiag.key);

    // Directional diagonalJoin border at 0° and 90° keeps diagonalJoin; oblique 30° falls back to template.
    const p0 = fx.piece(diagBorder, { fabricId: 'DI', fill: { rotation: 0 } });
    const p90 = fx.piece(diagBorder, { fabricId: 'DI', fill: { rotation: 90 } });
    const p30 = fx.piece(diagBorder, { fabricId: 'DI', fill: { rotation: 30 } });
    const dirRows = CP.rows(fx.state({ shapes: [diagBorder], fabrics: [dirImage()], pieces: [p0, p90, p30] }), S0).rows;
    assert.equal(dirRows.find((r) => r.pieceIds.includes(p0.id)).recipe.diagonalJoin, true);
    assert.equal(dirRows.find((r) => r.pieceIds.includes(p90.id)).recipe.diagonalJoin, true);
    assert.equal(dirRows.find((r) => r.pieceIds.includes(p30.id)).recipe.kind, 'template');

    assert.equal(CP.bindingGrainOf({}), 'straight');
    assert.equal(CP.bindingGrainOf({ bindingGrain: 'straight' }), 'straight');
    assert.equal(CP.bindingGrainOf({ bindingGrain: 'bias' }), 'bias');
    assert.equal(CP.bindingGrainOf({ bindingGrain: 'bogus' }), 'straight');
  });
})();
