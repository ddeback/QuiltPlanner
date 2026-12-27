/* Q.resizeDesign resize and preview (js/resize-design.js). Lengths are in inches. */
(function () {
  'use strict';

  const sq = fx.shape('square', { size: 3 });
  // A quilt held as a tree, as the store holds it.
  const quiltOf = (parts) => fx.design(fx.state(parts));
  const one = (width, height) => quiltOf({ shapes: [sq], pieces: [fx.at(sq, 0, 0)], quilt: { width, height } });
  // The quilt's size after a resize, and its pieces as the quilt draws them.
  const sizeOf = (change) => Q.layout.quiltSize(change.tree.layout);
  const shown = (change) => Q.layout.view(change.tree, [sq]).pieces;
  // A hexagon is cut with a template (tests/cut-plan.test.js, "templates carry their measurements").
  const templateShape = () => fx.shape('hexagon', { side: 2 });

  test('resize: 36″ to 48″ scales the quilt, each position and each size, and nothing else', () => {
    const a = fx.at(sq, 0, 0), b = fx.at(sq, 3, 0, { scale: 2, rotation: 45, flipX: -1, fabricId: 'f1', fill: { zoom: 2, offsetX: 1 } });
    const lost = fx.piece(sq, { shapeId: 'gone', x: 3, y: 3 });
    const state = quiltOf({ shapes: [sq], pieces: [a, b, lost], quilt: { width: 36, height: 48 } }), before = JSON.stringify(state);
    const c = Q.resizeDesign.resize(state, 48), pieces = shown(c);
    assert.equal(JSON.stringify(state), before);
    assert.deepEqual([sizeOf(c), c.quilt], [{ width: 48, height: 64 }, {}]);
    assert.deepEqual([pieces[0].x, pieces[0].y], [2, 2]);
    assert.near(pieces[0].scale, 4 / 3);
    assert.near(pieces[1].scale, 8 / 3);
    assert.deepEqual([pieces[1].rotation, pieces[1].flipX, pieces[1].fabricId, pieces[1].fill], [45, -1, 'f1', { zoom: 2, offsetX: 1 }]);
    assert.deepEqual([pieces[2].x, pieces[2].y, pieces[2].shapeId], [4, 4, 'gone']);
    assert.deepEqual([c.shapes, c.added], [[], []]);
    assert.deepEqual([c.tree.blocks === state.blocks, c.tree.order === state.order, c.tree.layout.borders], [true, true, []]);
  });
  // What v0.7.1 (3d425a1) gave for this quilt, read from its resize and preview in a scratch run: a factor of 10/9 rounds
  // places to four places and leaves scales as they come.
  test("resize: the view equals v0.7.1's Resize output", () => {
    const state = quiltOf({ shapes: [sq], quilt: { width: 36, height: 48 }, pieces: [
      fx.at(sq, 0, 0, { id: 'a', fabricId: 'f1' }),
      fx.at(sq, 10, 20, { id: 'b', rotation: 45, flipX: -1, scale: 2, fill: { zoom: 2, offsetX: 1 } }),
    ] });
    const c = Q.resizeDesign.resize(state, 40);
    assert.deepEqual(shown(c).map(({ origin, ...piece }) => piece), [
      { id: 'a', shapeId: sq.id, x: 1.6667, y: 1.6667, rotation: 0, flipX: 1, flipY: 1, scale: 1.1111111111111112, fabricId: 'f1' },
      { id: 'b', shapeId: sq.id, x: 12.7778, y: 23.8889, rotation: 45, flipX: -1, flipY: 1, scale: 2.2222222222222223, fabricId: null, fill: { zoom: 2, offsetX: 1 } },
    ]);
    assert.deepEqual([sizeOf(c), c.tree.layout.centre.width, c.tree.layout.centre.height], [{ width: 40, height: 53.3333 }, 40, 48 * (40 / 36)]);
    assert.deepEqual(Q.resizeDesign.preview(state, 40), { ok: true, width: 40, height: 53.3333, factor: 1.1111111111111112, sizes: 2, offRuler: 2, templates: false });
  });
  // Apply refuses a piece out of reach (Q.quiltEdits.applyChange); the dialog's line runs the same refusal, so it never
  // promises a size Apply refuses. A piece too far anywhere is named before one too big, as Apply names them.
  // B10 (the plan's review): v0.7.1 scaled each border's loose strips, so a 23″ centre inside three 2″ borders resized to
  // 400″ came out 399.9997″ wide. Only the displayed outside measurement may round.
  test('resize: all three border widths and the centre scale together to the exact typed width', () => {
    let state = one(23, 23), n = 0;
    for (let i = 0; i < 3; i++) state = fx.applied(state, Q.borders.addBorder(state, { width: 2, fabricId: null }, (prefix) => prefix + '-b' + ++n));
    const c = Q.resizeDesign.resize(state, 400), { centre, borders } = c.tree.layout;
    assert.deepEqual(sizeOf(c), { width: 400, height: 400 });
    assert.deepEqual([borders.map((border) => border.width), centre.width, centre.height], [Array(3).fill(2 * (400 / 35)), 23 * (400 / 35), 23 * (400 / 35)]);
    assert.deepEqual(borders.map((border) => border.own), state.layout.borders.map((border) => border.own), 'the strips keep their ids');
    assert.deepEqual([centre.pieces[0].x, centre.pieces[0].y], Array(2).fill(1.5 * (400 / 35)), 'the centre scales from its own corner');
    assert.deepEqual([Q.resizeDesign.preview(state, 400).width, Q.resizeDesign.preview(state, 400).height], [400, 400]);
  });

  // The task 3.1 report: the Quilt panel's typed size refuses to leave the centre under 1″ inside the borders (§9.2), and
  // Resize, which scales the borders with the centre, refuses it too, naming the width that leaves the centre 1″.
  test('resize: a width that would scale the centre under 1″ inside the borders is refused, by the line too', () => {
    let sequence = 0;
    const framed = (width, height, borders) => borders.reduce((state, border) =>
      fx.applied(state, Q.borders.addBorder(state, { width: border, fabricId: null }, (prefix) => `${prefix}-r${++sequence}`)), one(width, height));
    const wide = framed(4, 6, [1, 1]), tall = framed(8, 4, [2]);
    assert.deepEqual(Q.resizeDesign.resize(wide, 1.5), { ok: false, message: 'The borders would take ¾″: the quilt must be at least 2″ wide' });
    assert.equal(Q.resizeDesign.resize(wide, 2).ok, true, 'at 2″ the centre is 1″');
    assert.deepEqual(Q.resizeDesign.resize(tall, 2.25), { ok: false, message: 'The borders would take ¾″: the quilt must be at least 3″ wide' }, 'the centre\'s height is the side that runs short');
    assert.equal(Q.resizeDesign.resize(tall, 3).ok, true);
    assert.equal(Q.quiltTools.resizeText(wide, '1.5'), 'The borders would take ¾″: the quilt must be at least 2″ wide');
  });

  // The borders cleanup (C2) pins Resize's refusal as v0.7.2 words it, the centre's width and then its height running
  // short, before its wording moves.
  test('resize: the refusal keeps its v0.7.2 words whichever side runs short', () => {
    const framed = (width, height, border) => fx.applied(one(width, height), Q.borders.addBorder(one(width, height), { width: border, fabricId: null }, (prefix) => `${prefix}-p`));
    assert.deepEqual([Q.resizeDesign.resize(framed(6, 12, 1.125), 1.25), Q.resizeDesign.resize(framed(12, 6, 1.125), 2)], [
      { ok: false, message: 'The borders would take about ⅜″: the quilt must be at least 1⅜″ wide' },
      { ok: false, message: 'The borders would take about ⅜″: the quilt must be at least 2⅜″ wide' },
    ]);
  });
  // The milestone 3 review, M3: a file may hold a border 0.0001″ wide, which the open keeps; scaled down it would round
  // to no width, and the next open would drop it.
  test('resize: reject shrinking a border below drawing precision before it can disappear on reopen', () => {
    const state = one(36, 36), own = { left: { id: 'l' }, right: { id: 'r' }, top: { id: 't' }, bottom: { id: 'b' } };
    const thin = fx.applied(state, { tree: { blocks: state.blocks, layout: { ...state.layout, borders: [{ width: 0.0001, fabric: null, own }] },
      order: state.order.concat(['l', 'r', 't', 'b']) } });
    const c = Q.resizeDesign.resize(thin, 12);
    assert.ok(!c.ok && c.message.includes('too narrow'));
  });
  test("resize: a size that would put a piece out of reach is refused in Apply's words, by the line too", () => {
    const big = fx.piece(sq, { x: 3, y: 3, scale: 500 }), far = fx.piece(sq, { x: 60000, y: 3 });
    const quiltWith = (...pieces) => quiltOf({ shapes: [sq], pieces, quilt: { width: 36, height: 36 } });
    const tooBig = { ok: false, message: 'That would make a piece too big.' };
    const tooFar = { ok: false, message: 'That would put a piece too far from the canvas.' };
    assert.deepEqual([Q.resizeDesign.resize(quiltWith(big), 74), Q.resizeDesign.preview(quiltWith(big), 74)], [tooBig, tooBig]);
    assert.deepEqual([Q.resizeDesign.resize(quiltWith(big, far), 74), Q.resizeDesign.preview(quiltWith(big, far), 74)], [tooFar, tooFar]);
    assert.equal(Q.resizeDesign.preview(quiltWith(big), 72).ok, true, 'a scale of 1,000 is within reach');
    assert.equal(Q.quiltTools.resizeText(quiltWith(big), '74'), tooBig.message);
  });
  test('resize: the preview counts finished sizes that leave the ⅛″ ruler', () => {
    assert.deepEqual(Q.resizeDesign.preview(one(36, 48), 48), { ok: true, width: 48, height: 64, factor: 4 / 3, sizes: 1, offRuler: 0, templates: false });
    const off = (from, to) => Q.resizeDesign.preview(one(from, from), to).offRuler;
    assert.equal(off(36, 40), 1);      // the 3″ square finishes 3⅓″: cut 3⅞″, and twelve sew to 40½″
    assert.equal(off(36, 42), 0);      // 3½″
    assert.equal(off(36, 39), 0);      // 3¼″
    const p = Q.resizeDesign.preview(one(100, 50), 101);
    assert.deepEqual([p.width, p.height, p.sizes, p.offRuler], [101, 50.5, 1, 1]);
  });
  test('resize: one size in four fabrics counts once; an empty or all-template quilt has no sizes to count', () => {
    const fabrics = ['a', 'b', 'c', 'd'].map((id) => fx.fabric(id, id));
    const four = quiltOf({ shapes: [sq], fabrics, pieces: fabrics.map((f, i) => fx.at(sq, i * 3, 0, { fabricId: f.id })), quilt: { width: 36, height: 36 } });
    const p = Q.resizeDesign.preview(four, 40);
    assert.deepEqual([p.sizes, p.offRuler, p.templates], [1, 1, false]);
    const none = Q.resizeDesign.preview(quiltOf({ quilt: { width: 36, height: 36 } }), 40);
    assert.deepEqual([none.sizes, none.offRuler, none.templates], [0, 0, false]);
    const t = templateShape();
    const tp = Q.resizeDesign.preview(quiltOf({ shapes: [t], pieces: [fx.piece(t)], quilt: { width: 36, height: 36 } }), 40);
    assert.deepEqual([tp.sizes, tp.offRuler, tp.templates], [0, 0, true]);
  });
  test('resize: a width outside 1″ to 400″, the width it has, or a height out of range is refused', () => {
    for (const w of [0, 0.5, 401, NaN, '48', null]) assert.deepEqual(Q.resizeDesign.resize(one(36, 48), w), { ok: false, message: 'New width: 1″ to 400″' });
    assert.deepEqual(Q.resizeDesign.resize(one(36, 48), 36), { ok: false, message: 'The quilt is already that wide' });
    assert.equal(Q.resizeDesign.preview(one(36, 48), 36).ok, false);
    assert.deepEqual(Q.resizeDesign.resize(one(10, 30), 400), { ok: false, message: 'That would make the quilt 400″ × 1200″: each side must be 1″ to 400″' });
  });
  test('resize: the side range is the one Q.quiltEdits keeps', () => {
    const kept = Q.quiltEdits.canvasSide;
    Q.quiltEdits.canvasSide = { min: 2, max: 50 };
    try {
      for (const w of [60, 1.5]) assert.deepEqual(Q.resizeDesign.resize(one(36, 48), w), { ok: false, message: 'New width: 2″ to 50″' });
      assert.deepEqual(Q.resizeDesign.resize(one(20, 40), 30), { ok: false, message: 'That would make the quilt 30″ × 60″: each side must be 2″ to 50″' });
    } finally {
      Q.quiltEdits.canvasSide = kept;
    }
  });
  test('resize: a piece with a damaged scale is resized from 1', () => {
    assert.equal(shown(Q.resizeDesign.resize(quiltOf({ shapes: [sq], pieces: [fx.piece(sq, { scale: 'big' })], quilt: { width: 36, height: 36 } }), 72))[0].scale, 2);
  });
  test.timed('resize: a quilt with 57,600 pieces shrinks from 240″ to 120″', () => {
    const cell = fx.shape('square', { size: 1 });
    const big = quiltOf({ shapes: [cell], pieces: fx.many(57600, (i) => fx.at(cell, i % 240, Math.floor(i / 240))), quilt: { width: 240, height: 240 } });
    const c = test.measure('resize', () => Q.resizeDesign.resize(big, 120));
    assert.equal(c.ok, true);
    assert.deepEqual(sizeOf(c), { width: 120, height: 120 });
  });

  // ---------------------------------------------------------------- linked blocks (D3a-7)
  // NINE repeated 3 across and 4 down by Repeat: a 27″ × 36″ quilt of 12 linked Nine Patches, each 9″ × 9″, as the
  // store holds it (one definition and one grid).
  let made = 0;
  const uid = (prefix) => prefix + '_z' + ++made;
  const repeated = (state, across, down, answers = {}) =>
    fx.applied(state, Q.blocks.repeat(state, state.pieces.map((p) => p.id), { name: '', across, down, ...answers }, uid));
  const ninePatch3x4 = () => repeated(fx.design(fx.nine()), 3, 4);
  // The state with the change applied, as Q.quiltEdits.applyChange applies it.
  const resized = (state, change) => fx.applied(state, change);

  test('resize: a hidden default definition must still reopen at its original scale', async () => {
    const shape = fx.shape('square', { size: 0.125 }), fabric = fx.fabric('Blue');
    const square = fx.piece(shape, { x: 2, y: 2, scale: 32, fabricId: fabric.id });
    const base = quiltOf({ shapes: [shape], fabrics: [fabric], pieces: [square], quilt: { width: 4, height: 4 } });
    const pair = repeated(base, 2, 1, { layout: 'alternate', plainFabricId: fabric.id });
    const { state, exportProjectFile } = Q.store;
    Q.store.importProjectFile(exportProjectFile(pair));
    try {
      assert.ok(Q.quiltEdits.applyChange(Q.quiltEdits.removePieces(state, [square.id])).applied);
      assert.deepEqual([state.quilt.width, state.pieces.length, state.pieces[0].origin.kind], [8, 1, 'plain']);
      const before = exportProjectFile(), revision = Q.store.revisionOf(state);
      const refused = Q.resizeDesign.preview(state, 256);
      assert.deepEqual(refused, { ok: false, message: 'That would make a piece too big.' });
      assert.deepEqual(Q.resizeDesign.resize(state, 256), refused);
      const tree = { ...Q.editCore.treeOf(state), blocks: Q.blockMath.scaledDefinitions(state.blocks, 32) };
      assert.deepEqual(Q.quiltEdits.applyChange(Q.editCore.changeWith(state, { tree })),
        { applied: false, reason: 'refused', message: refused.message });
      assert.equal(exportProjectFile(), before);
      assert.equal(Q.store.revisionOf(state), revision);
      assert.ok(Q.store.undo().applied && state.pieces.length === 2 && !Q.store.canUndo());
      assert.ok(Q.store.redo().applied && exportProjectFile() === before);

      // 32 × (250 / 8) reaches the maximum scale exactly.
      assert.ok(Q.quiltEdits.applyChange(Q.resizeDesign.resize(state, 250)).applied);
      const saved = exportProjectFile();
      assert.ok((await Q.store.flushPending()).ok);
      await Q.store.load();
      assert.equal(state.blocks[0].parts[0].scale, 1000);
      assert.deepEqual(Q.store.lastRepairs(), Q.store.NO_REPAIRS);
      assert.equal(Q.blockLibrary.fromFile(saved)[0].clipboard.pieces[0].scale, 1000);
    } finally {
      await Q.store.saveNow();
    }
  });

  test.each('Pinwheel: preview and packet flag the same short row for every triangle method',
    fx.seams.map(seam => ({ label: Q.cutPlan.formatTarget(seam), seam })), ({ seam }) => {
      const unit = Q.blockLibrary.stateOf(fx.sampleBlocks().find(b => b.slug === 'pinwheel'));
      const grid = fx.applyBlockEdit(unit, Q.blocks.changeBlocks(unit, unit.layout.centre.grids[0].id,
        { across: 16, down: 2 }, Q.store.uid));
      const row = Q.cutPlan.formatTarget(32 * 2.5 + 2 * seam), target = Q.cutPlan.formatTarget(80.125 + 2 * seam);
      for (const triangles of ['cut', 'sew', 'sewAndTrim']) {
        const base = { ...grid, quilt: { ...grid.quilt, seamAllowance: seam, sewing: { triangles } } };
        const preview = Q.resizeDesign.preview(base, 80.125);
        const state = Q.editCore.preview(base, Q.resizeDesign.resize(base, 80.125));
        const guide = Q.cuttingPage.build(state), warning = Q.edgeFit.sizing(guide.checks);
        assert.equal(warning?.kind, 'sizeDrift', triangles);
        assert.ok(warning.text.includes(row + ' unfinished (target ' + target + ')'), warning.text);
        assert.equal(preview.edgeFit, warning.text);
        assert.ok(Q.assemblyViews.html(state, guide).includes(warning.text));
        assert.equal(Q.resizeDesign.preview(base, 80).edgeFit, undefined);
      }
    });

  test.each('resize: equivalent triangle scales keep the construction and share stock', [
    { label: 'pair of halves', type: 'hst' },
    { label: 'four quarters', type: 'qst' },
    { label: 'half and two quarters', type: 'split' },
  ], ({ type }) => {
    const source = Q.blockLibrary.stateOf(fx.sampleBlocks().find(b => b.slug === 'card-trick'));
    const file = JSON.parse(Q.store.exportProjectFile(source)), [block] = file.blocks;
    const unit = block.construction.units.find(u => u.type === type);
    const part = block.parts.find(p => p.id === unit.partIds[0]);
    const shape = file.shapes.find(s => s.id === part.shapeId);
    // The same 4″ side represented as 5 × 0.8. After resizing the block
    // to 10″ the two paths to 10/3 disagree in the last decimal place.
    file.shapes.push({ ...shape, id: 'larger', params: { size: 5 } });
    Object.assign(part, { shapeId: 'larger', scale: 0.8 });
    let state = fx.viewFile(file);
    for (const width of [10, 12]) {
      state = Q.editCore.preview(state, Q.resizeDesign.resize(state, width));
      state = fx.viewFile(JSON.parse(Q.store.exportProjectFile(state)));
      assert.deepEqual(state.blocks[0].construction, block.construction);
      const { cut, sewnSize } = Q.productionCuts.analyze(state);
      assert.equal(sewnSize.status, 'verified');
      const diagonal = shape.type === 'hst' ? 'once' : 'twice';
      const rows = cut.rows.filter(r => r.fabricId === part.fabricId && r.recipe.diagonal === diagonal);
      assert.equal(rows.length, 1);
      assert.ok(rows[0].count > 1);
      assert.near(rows[0].recipe.finished[0], width / 3, 1e-12);
    }
  });

  function mixedPinwheel() {
    const unit = Q.blockLibrary.stateOf(fx.sampleBlocks().find(b => b.slug === 'pinwheel'));
    const raw = JSON.parse(Q.store.exportProjectFile(unit)), parts = raw.blocks[0].parts;
    parts[0].fabricId = parts[4].fabricId;
    parts[2].fabricId = parts[6].fabricId;
    const recoloured = fx.viewFile(raw);
    return fx.applyBlockEdit(recoloured, Q.blocks.changeBlocks(recoloured,
      recoloured.layout.centre.grids[0].id, { across: 16, down: 2 }, Q.store.uid));
  }

  test('Pinwheel: a same-fabric pair contributes to the row even when other pairs are sewn first', () => {
    const grid = mixedPinwheel();
    for (const triangles of ['cut', 'sew', 'sewAndTrim']) {
      const base = { ...grid, quilt: { ...grid.quilt, sewing: { triangles } } };
      const preview = Q.resizeDesign.preview(base, 80.125);
      assert.ok(preview.edgeFit?.includes('32 pieces to measure 80½″ unfinished (target 80⅝″)'), triangles);
    }
  });

  test('Pinwheel: sewing batches count both copies while loose and sewn units cover one top exactly once', () => {
    const grid = mixedPinwheel();
    const resized = Q.editCore.preview(grid, Q.resizeDesign.resize(grid, 80.125));
    for (const triangles of ['sew', 'sewAndTrim']) {
      const state = { ...resized, quilt: { ...resized.quilt, copies: 2, sewing: { triangles } } };
      const { cut, checks } = Q.productionCuts.analyze(state);
      const { units, sets } = cut.sewn;
      // Each of 32 blocks contributes two pairs of different fabrics and two of the same fabric.
      assert.equal(sets.reduce((n, set) => n + set.needed, 0), 128);
      assert.equal(units.length, 64);
      assert.ok(units.every((u) => u.pieceIds.length === 2 && u.width === 3 && u.height === 3));
      const loose = cut.rows.filter((row) => row.recipe.kind === 'square-cut').flatMap((row) => row.pieceIds);
      assert.equal(loose.length, 128);
      assert.deepEqual(loose.concat(units.flatMap((u) => u.pieceIds)).sort(), state.pieces.map((p) => p.id).sort());
      assert.ok(Q.edgeFit.sizing(checks).text.includes('32 pieces to measure 80½″ unfinished (target 80⅝″)'), triangles);
    }
  });

  const fitWarnings = (guide) => guide.checks.filter((c) => c.kind === 'edgeFit');
  const linkedNine = () => repeated(fx.design(fx.ninePatch(12)), 3, 4, { layout: 'alternate', plainFabricId: 'cream' });
  const atWidth = (state, width) => width === state.quilt.width ? state : resized(state, Q.resizeDesign.resize(state, width));
  const withSashing = (state) => resized(state, Q.borders.addSashing(state, {
    cols: 3, rows: 4, width: 2, cornerstones: false, fabricId: state.fabrics[0].id,
  }, uid));

  test('edge fit: snapped cuts can still add up to a shorter row than the adjoining strip', () => {
    const patch = fx.shape('square', { size: 1 }), strip = fx.shape('rectangle', { w: 32, h: 1 });
    const pieces = fx.many(32, (i) => fx.at(patch, i, 0)).concat(fx.at(strip, 0, 1));
    const state = quiltOf({ shapes: [patch, strip], pieces, quilt: { width: 32, height: 2 } });
    assert.deepEqual(fitWarnings(Q.cuttingPage.build(state)), []);
    // 1.00390625″ snaps to 1″. The sewn row measures 32 × 1½″ minus 31 × ½″.
    const preview = Q.resizeDesign.preview(state, 32.125);
    assert.equal(preview.offRuler, 0);
    const [warning] = fitWarnings(Q.cuttingPage.build(atWidth(state, 32.125)));
    assert.ok(warning.text.includes('32½″') && warning.text.includes('32⅝″') && warning.text.includes('⅛″ difference'));
    assert.equal(warning.pieceIds.length, 33);
    assert.equal(preview.edgeFit, warning.text);
  });

  test('edge fit: overlap elsewhere on a seam leaves a separate block checkable', () => {
    const patch = fx.shape('rectangle', { w: 16 / 3, h: 2 }), strip = fx.shape('rectangle', { w: 16, h: 2 });
    const square = fx.shape('square', { size: 2 });
    const row = fx.many(3, (i) => fx.at(patch, i * 16 / 3, 0)).concat(fx.at(strip, 0, 2));
    const check = (extra) => fitWarnings(Q.cuttingPage.build(quiltOf({
      shapes: [patch, strip, square], pieces: row.concat(extra), quilt: { width: 23, height: 4 },
    })));
    const clear = check([]);
    assert.equal(clear.length, 1);
    assert.ok(clear[0].text.includes('16⅝″') && clear[0].text.includes('16½″'));
    assert.deepEqual(check([fx.at(square, 20, 0), fx.at(square, 21, 0)]), clear);
    assert.deepEqual(check([fx.at(square, 1, 0)]), [], 'an overlap in the row itself makes the fit ambiguous');
  });

  test('edge fit: the original and linked Nine Patch share the same resize and guide warning', () => {
    for (const state of [fx.sampleFile('nine-patch'), linkedNine()]) {
      const after = atWidth(state, 48), guide = Q.cuttingPage.build(after);
      const [warning] = fitWarnings(guide);
      // Three 5⅞″ cuts minus two joins of ½″, next to a single 16½″ cut.
      assert.equal(fitWarnings(guide).length, 1, 'same mismatch in both directions');
      assert.ok(warning.text.includes('16⅝″') && warning.text.includes('16½″') && warning.text.includes('⅛″ difference'));
      assert.equal(warning.pieceIds.length, 4);
      assert.ok(warning.pieceIds.every((id) => after.pieces.some((p) => p.id === id)));
      assert.equal(Q.resizeDesign.preview(state, 48).edgeFit, warning.text);
      assert.ok(Q.quiltTools.resizeText(state, '48').includes(warning.text));
      for (const print of [false, true]) assert.ok(Q.cuttingPage.guideHtml(guide, after, () => '', { print }).includes(warning.text));
      const sashed = withSashing(after), sashedGuide = Q.cuttingPage.build(sashed);
      const strip = fitWarnings(sashedGuide).find((w) => w.text.includes('52¾″'));
      assert.ok(strip.text.includes('52½″') && strip.text.includes('¼″ difference'));
      assert.ok(strip.text.includes('before cutting sashing'));
      assert.ok(sashed.pieces.some((p) => p.origin.kind === 'strip' && strip.pieceIds.includes(p.id)));
      const firstSashed = withSashing(state), at72 = Q.cuttingPage.build(atWidth(firstSashed, 72));
      assert.equal(Q.resizeDesign.preview(firstSashed, 72).edgeFit, fitWarnings(at72).map((w) => w.text).join(' '));
      assert.ok(Q.quiltTools.resizeText(firstSashed, '72').includes('72⅞″'));
    }
  });

  test('edge fit: Nine Patch controls match with and without sashing', () => {
    for (const state of [fx.sampleFile('nine-patch'), linkedNine()]) {
      for (const width of [36, 45, 54]) {
        const after = atWidth(state, width);
        if (width !== 36) assert.equal(Q.resizeDesign.preview(state, width).edgeFit, undefined);
        assert.deepEqual(fitWarnings(Q.cuttingPage.build(after)), []);
        assert.deepEqual(fitWarnings(Q.cuttingPage.build(withSashing(after))), []);
      }
    }
  });

  test('edge fit: each join consumes two of the chosen seam allowances, independent of Make', () => {
    const st = fx.sampleFile('nine-patch');
    st.quilt.seamAllowance = 0.375;
    st.quilt.copies = 2;
    const [warning] = fitWarnings(Q.cuttingPage.build(atWidth(st, 48)));
    // 3 × 6⅛″ minus 4 × ⅜″ = 16⅞″.
    assert.ok(warning.text.includes('16⅞″') && warning.text.includes('16¾″'));
    assert.equal(warning.pieceIds.length, 4);
  });

  test('edge fit: a trimmed triangle square contributes its target, never its parent square', () => {
    const st = fx.hstPairs(1), side = fx.shape('rectangle', { w: 0.5, h: 1 / 3 });
    // Three adjoining cuts ⅞″ high give a 1⅝″ column. The 1″ triangle square
    // is sewn from larger squares and trimmed to 1½″ before joining.
    const parts = fx.many(3, (i) => fx.at(side, 1, i / 3, { fabricId: 'f1' }));
    st.shapes.push(side);
    st.pieces.push(...parts);
    st.quilt.width = 1.5;
    for (const way of Q.cutPlan.sewingRules.triangleSquares) {
      st.quilt.sewing = { triangles: 'sewAndTrim', triangleSquares: way };
      const [w] = fitWarnings(Q.cuttingPage.build(st));
      assert.ok(w.text.includes('1⅝″') && w.text.includes('sewn unit measures 1½″'), way);
      assert.equal(w.pieceIds.length, 5);
    }
    st.pieces = st.pieces.filter((p) => p !== parts[1]);
    assert.deepEqual(fitWarnings(Q.cuttingPage.build(st)), [], 'gap between parts');
    st.pieces.push(parts[1], { ...parts[1], id: 'duplicate' });
    assert.deepEqual(fitWarnings(Q.cuttingPage.build(st)), [], 'overlap makes the join ambiguous');
  });

  // Resize scales the definitions, the grids and the loose pieces in one pass (design §9.2).
  test('resize: blocks are scaled with the quilt', () => {
    const state = ninePatch3x4(), before = JSON.stringify(state);
    const c = Q.resizeDesign.resize(state, 54);
    assert.equal(JSON.stringify(state), before, 'the state given is unchanged');
    assert.deepEqual([sizeOf(c).width, sizeOf(c).height, c.tree.blocks.length], [54, 72, 1]);
    const [definition] = c.tree.blocks;
    assert.deepEqual([definition.id, definition.width, definition.height], [state.blocks[0].id, 18, 18]);
    assert.deepEqual(definition.parts[0], { ...state.blocks[0].parts[0], x: 3, y: 3, scale: 2 });
    const after = resized(state, c);
    const placed = [...Q.blocks.placedBlocks(after).values()];
    assert.equal(placed.length, 12);
    assert.ok(placed.every((b) => Q.blocks.isIntact(b.definition, b.pieces)), 'all 12 intact');
    assert.equal(Q.quiltEdits.pieceRefusal(after.pieces), null, 'applyChange lets it through');
  });

  // Repeat accepts a block within 0.01″ of square. Enlarging it can take the difference past that limit.
  const nearlySquare = (answers) => {
    const shape = fx.shape('rectangle', { w: 3, h: 3.009 });
    return repeated(quiltOf({ shapes: [shape], pieces: [fx.at(shape, 0, 0)] }), 2, 2, answers);
  };

  test('resize: the preview and edit refuse sizes that would lose on-point or quarter-turned copies on open', () => {
    const straight = nearlySquare({});
    const handTurned = fx.applied(straight, Q.quiltEdits.rotate(straight, [straight.pieces[0].id], 90));
    assert.equal(handTurned.pieces[0].rotation, 90);
    for (const state of [nearlySquare({ setting: 'onPoint' }), nearlySquare({ layout: 'turned' }), handTurned]) {
      const before = JSON.stringify(state);
      const change = Q.resizeDesign.resize(state, 18);
      assert.equal(change.ok, false);
      assert.ok(change.message.includes('square'));
      assert.deepEqual(Q.resizeDesign.preview(state, 18), change);
      assert.equal(JSON.stringify(state), before);
    }
    assert.equal(Q.resizeDesign.resize(straight, 18).ok, true, 'a straight grid needs no quarter turns');
  });

  test('resize: valid turned and on-point grids keep every copy and setting triangle across a file round trip', () => {
    for (const answers of [{ layout: 'turned' }, { setting: 'onPoint' }]) {
      const state = nearlySquare(answers);
      const change = Q.resizeDesign.resize(state, state.quilt.width * 1.05);
      assert.equal(change.ok, true);
      const file = JSON.parse(Q.store.exportProjectFile(resized(state, change)));
      const opened = fx.viewFile(file);
      assert.deepEqual(opened.layout, change.tree.layout);
      assert.deepEqual(opened.pieces, resized(state, change).pieces);
      assert.deepEqual(opened.order, state.order);
    }
  });

  test('resize: a turned square feature spans two rectangular cells', () => {
    const shape = fx.shape('rectangle', { w: 12, h: 6 });
    const grid = repeated(quiltOf({ shapes: [shape], pieces: [fx.at(shape, 0, 0)] }), 3, 4);
    const entry = fx.sampleBlocks().find((b) => b.slug === 'pinwheel');
    entry.copy = { ...entry.copy, rotation: 90 };
    const span = { index: 1, across: 1, down: 2 };
    const state = Q.editCore.preview(grid, Q.featureBlock.change(grid, { ...span, entry }, uid));
    assert.deepEqual([state.quilt.width, state.quilt.height], [36, 24]);
    const preview = Q.resizeDesign.preview(state, 72);
    assert.deepEqual([preview.ok, preview.width, preview.height], [true, 72, 48]);
    const next = Q.editCore.preview(state, Q.resizeDesign.resize(state, 72));
    const file = JSON.parse(Q.store.exportProjectFile(next)), opened = fx.viewFile(file);
    const [restored] = opened.layout.centre.grids, cell = restored.cells[span.index];
    const feature = opened.blocks.find((b) => b.id === cell.block);
    assert.deepEqual([feature.width, feature.height, cell.copy.rotation, restored.span], [24, 24, 90, span]);
    assert.deepEqual(opened.pieces, next.pieces);
    assert.deepEqual(Q.store.readProjectFile(file).repairs, Q.store.NO_REPAIRS);
  });

  // ---------------------------------------------------------------- linked blocks (D3a fix wave)
  test('resize: a change that would make a linked block over 1000″ each way is refused', () => {
    // A 9″ block repeated 1 × 1 makes a 9″ quilt; the canvas is then set to 3″, and Resize to 400″ scales it by 133⅓.
    const one = repeated(fx.design(fx.nine()), 1, 1);
    const state = resized(one, Q.quiltEdits.canvasSize(one, { width: 3, height: 3 }));
    assert.deepEqual([state.blocks[0].width, state.blocks[0].height], [9, 9]);
    assert.deepEqual(Q.resizeDesign.resize(state, 400), { ok: false, message: 'That would make a linked block 1200″ × 1200″: the limit is 1000″ each way' });
    assert.equal(Q.resizeDesign.resize(state, 333).ok, true, '999″ is within the limit');
  });

  // ---------------------------------------------------------------- grids (task 1.7)
  test('every grid change must survive the file reader, even outside Resize', () => {
    const state = withSashing(fx.sampleFile('nine-patch'));
    const { centre } = state.layout, [grid] = centre.grids;
    const check = fields => {
      const layout = { ...state.layout, centre: { ...centre, grids: [{ ...grid, ...fields }] } };
      return Q.editCore.prepare(state, Q.editCore.changeWith(state, { tree: { ...Q.editCore.treeOf(state), layout } }));
    };
    assert.ok(check({}).ok);
    assert.equal(check({ cellHeight: 1001 }).ok, false);
    assert.equal(check({ sashing: { ...grid.sashing, width: 1001 } }).ok, false);
  });

  test.each('resize: shrinking a saved grid below file precision is refused', [
    { label: 'pieced cell width', shrink: (grid) => { grid.cellWidth = 0.0001; } },
    { label: 'pieced cell height', shrink: (grid) => { grid.cellHeight = 0.0001; } },
    { label: 'sashing width', shrink: (grid) => { grid.sashing.width = 0.0001; } },
    { label: 'linked block', linked: true, shrink: (_, block) => {
      const factor = 0.0001 / block.width;
      block.width = block.height = 0.0001;
      for (const part of block.parts) {
        part.x *= factor;
        part.y *= factor;
        part.scale *= factor;
      }
    } },
  ], ({ shrink, linked }) => {
    const source = linked ? ninePatch3x4() : withSashing(fx.sampleFile('nine-patch'));
    const file = JSON.parse(Q.store.exportProjectFile(source));
    shrink(file.layout.centre.grids[0], file.blocks[0]);
    const state = fx.viewFile(file), before = JSON.stringify(state);
    const change = Q.resizeDesign.resize(state, state.quilt.width / 4);
    assert.equal(change.ok, false);
    assert.deepEqual(Q.resizeDesign.preview(state, state.quilt.width / 4), change);
    assert.equal(JSON.stringify(state), before);
  });

  test('resize: a grid is scaled with its definition: its place, its cell size and its sashing', () => {
    const sq3 = fx.shape('square', { size: 3 }, 'sq3');
    const part = { id: 'p1', shapeId: 'sq3', x: 1.5, y: 1.5, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: null };
    const block = { id: 'grd_b', left: 2, top: 4, block: 'blk_1', arrangement: 'straight', across: 2, down: 1, plainFabric: null, triangles: null,
      cells: [1, 2].map((k) => ({ kind: 'linked', block: 'blk_1', copy: { rotation: 0, flipX: 1, flipY: 1 }, ids: { p1: 'c' + k } })),
      sashing: { width: 1, fabric: null, cornerstones: false, cornerFabric: null, own: { 'u:r0:c0': { id: 's1' } } } };
    const pieced = { id: 'grd_p', left: 10, top: 10, arrangement: 'pieced', across: 1, down: 1, cellWidth: 4, cellHeight: 2, plainFabric: null,
      triangles: null, sashing: null, cells: [{ kind: 'independent', pieces: [fx.at(sq3, 0, 0, { id: 'k1', fill: {} })] }] };
    const tree = { blocks: [{ id: 'blk_1', name: 'Block', width: 3, height: 3, parts: [part] }],
      layout: { centre: { width: 20, height: 20, pieces: [], grids: [block, pieced] }, borders: [] }, order: ['c1', 's1', 'c2', 'k1'] };
    const state = fx.fromTree(tree, { shapes: [sq3] }), c = Q.resizeDesign.resize(state, 30), [scaledBlock, scaledPieced] = c.tree.layout.centre.grids;
    assert.deepEqual([scaledBlock.left, scaledBlock.top, scaledBlock.sashing.width, scaledBlock.cells], [3, 6, 1.5, block.cells]);
    assert.deepEqual([scaledPieced.left, scaledPieced.top, scaledPieced.cellWidth, scaledPieced.cellHeight], [15, 15, 6, 3]);
    assert.deepEqual(scaledPieced.cells[0].pieces[0], { ...pieced.cells[0].pieces[0], x: 2.25, y: 2.25, scale: 1.5 }, "a cell's piece scales in its cell's frame");
    assert.deepEqual(Q.layout.view(c.tree, [sq3]).pieces.map((p) => [p.id, p.x, p.y]),
      state.pieces.map((p) => [p.id, Q.geo.round(p.x * 1.5), Q.geo.round(p.y * 1.5)]), 'each piece where v0.7.0 would put it');
  });

  // The task 1.7 review, I3: Resize scales lengths without rounding them, as v0.7.1 scaled each piece's size, so a
  // cornerstone and a block's square of one size and fabric still cut on one row. v0.7.1 (3d425a1) on the same quilt,
  // resized 22″ → 37″ (scratch probe): the rows below, and the line's "2 of 2 finished sizes" off the ruler.
  test('resize: sashing and blocks resized by 37/22 cut their same-size squares on one row, as v0.7.1 did', () => {
    const laid = repeated(fx.design(fx.ninePatch(6)), 3, 3);
    const answers = { cols: 3, rows: 3, width: 2, cornerstones: true, fabricId: 'navy', cornerFabricId: 'cream' };
    const sashed = resized(laid, Q.borders.addSashing(laid, answers, uid));
    assert.equal(sashed.quilt.width, 22);
    const preview = Q.resizeDesign.preview(sashed, 37);
    assert.deepEqual([preview.sizes, preview.offRuler], [2, 2], 'the line reads 2 of 2 finished sizes');
    const after = resized(sashed, Q.resizeDesign.resize(sashed, 37));
    // The row keeps the full-precision dimensions even when its grouping
    // key ignores arithmetic noise from equivalent shapes.
    const rows = Q.cutPlan.rows(after, Q.cutPlan.settings(after.quilt)).rows.map(({ recipe, fabricId, count }) =>
      [recipe.kind, recipe.cutW, recipe.cutH, recipe.finished, fabricId, count]);
    const v071 = [['rect', 10.625, 3.875, [10.090909090909092, 3.3636363636363638], 'navy', 12],
      ['rect', 3.875, 3.875, [3.3636363636363638], 'navy', 45],
      ['rect', 3.875, 3.875, [3.3636363636363638], 'cream', 40]];
    assert.deepEqual(rows.map((row) => JSON.stringify(row)).sort(), v071.map((row) => JSON.stringify(row)).sort());
  });

  // v0.7.0's resize (85ca60f, js/resize-design.js): every piece's place times the factor, rounded to four places, and its
  // scale times the factor; the quilt's width the one typed and its height times the factor, rounded.
  const resizedInV070 = (piece, factor) => ({ ...piece, x: Q.geo.round(piece.x * factor), y: Q.geo.round(piece.y * factor), scale: Q.geo.pieceScale(piece) * factor });
  // A piece as both versions lay it, as the Repeat gate compares them: Repeat's ids and the definition's left out.
  function comparable(piece, shapes) {
    const { origin, block, id, shapeId, ...rest } = piece, shape = shapes.find((s) => s.id === shapeId);
    return { ...rest, id: /^k\d$/.test(id) ? id : 'new', part: block ? block.part : null, shape: shape && [shape.name, shape.type, JSON.stringify(shape.params)] };
  }

  test("resize: a grid scaled with its definition gives the view of v0.7.0's Resize output on straight.quilt", () => {
    const fixture = (window.GATE_FIXTURES || {}).straight;
    assert.ok(fixture, 'tests/run-page.py hands the page the gate fixtures');
    const { start, answers, saved } = fixture;
    const savedView = fx.viewFile(saved);
    const laid = repeated(fx.viewFile(start), answers.across, answers.down, answers);
    const after = resized(laid, Q.resizeDesign.resize(laid, 27)), factor = 27 / savedView.quilt.width;
    assert.deepEqual([after.quilt.width, after.quilt.height], [27, Q.geo.round(savedView.quilt.height * factor)]);
    assert.deepEqual(after.pieces.map((p) => comparable(p, after.shapes)), savedView.pieces.map((p) => comparable(resizedInV070(p, factor), savedView.shapes)));
  });

  test('resize (R18c): scales a mitred border while preserving mitred: true and seam-free corner geometry', () => {
    const sq10 = fx.shape('square', { size: 10 }, 'sq10');
    const base = fx.design(fx.state({ shapes: [sq10], fabrics: [fx.fabric('Navy', 'navy')], quilt: { width: 10, height: 10 }, pieces: [fx.at(sq10, 0, 0, { fabricId: 'navy' })] }));
    let n = 0;
    const bordered = fx.applied(base, Q.borders.addBorder(base, { width: 2, fabricId: 'navy', mitred: true }, (p) => p + ++n));
    const scaled = resized(bordered, Q.resizeDesign.resize(bordered, 28));
    assert.deepEqual([scaled.quilt.width, scaled.quilt.height], [28, 28]);
    assert.equal(scaled.layout.borders[0].mitred, true);
    assert.equal(scaled.layout.borders[0].width, 4);
    assert.deepEqual(Q.quiltChecks.run(scaled, Q.cutPlan.settings(scaled.quilt)).filter(Boolean), []);
  });

  test('resize (mitred): rectangular quilt with mitred border scales non-integer factors, previews off-ruler sizes, supports multi-border mitred+butted, and refuses below MIN_CENTRE_SIDE', () => {
    const sq12 = fx.shape('square', { size: 12 }, 'sq12');
    const rectBase = fx.design(fx.state({
      shapes: [sq12],
      fabrics: [fx.fabric('Navy', 'navy'), fx.fabric('Cream', 'cream')],
      quilt: { width: 12, height: 24 },
      pieces: [fx.at(sq12, 0, 0, { id: 'a', fabricId: 'navy' }), fx.at(sq12, 0, 12, { id: 'b', fabricId: 'navy' })],
    }));
    const rectMitred = fx.applied(rectBase, Q.borders.addBorder(rectBase, { width: 2, fabricId: 'cream', mitred: true }, uid));
    assert.deepEqual([rectMitred.quilt.width, rectMitred.quilt.height], [16, 28]);

    // Integer scale on W != H preserves distinct horizontal & vertical mitred trapezoid sizes.
    const doubled = resized(rectMitred, Q.resizeDesign.resize(rectMitred, 32));
    assert.deepEqual([doubled.quilt.width, doubled.quilt.height, doubled.layout.borders[0].width, doubled.layout.borders[0].mitred], [32, 56, 4, true]);
    const doubledTraps = doubled.shapes.filter((s) => s.mitredBorder).map((s) => [s.params.top, s.params.bottom, s.params.h]);
    assert.deepEqual(doubledTraps, [[48, 56, 4], [24, 32, 4]]);
    assert.deepEqual(Q.quiltChecks.run(doubled, Q.cutPlan.settings(doubled.quilt)).filter(Boolean), []);

    // Non-integer scaling: preview reports off-ruler finished sizes cleanly (16 → 19.2 or 18 → 20 via 3″ border).
    const preview = Q.resizeDesign.preview(rectMitred, 19.2);
    assert.equal(preview.ok, true);
    assert.deepEqual([preview.width, preview.height], [19.2, 33.6]);
    assert.equal(preview.offRuler, 3, `expected all 3 finished sizes off-ruler, got ${JSON.stringify(preview)}`);
    const scaledNonInt = resized(rectMitred, Q.resizeDesign.resize(rectMitred, 19.2));
    assert.equal(scaledNonInt.layout.borders[0].mitred, true);
    assert.deepEqual(Q.quiltChecks.run(scaledNonInt, Q.cutPlan.settings(scaledNonInt.quilt)).filter(Boolean), []);

    // Multi-border mitred + butted resize preserves both border types.
    const multi = fx.applied(rectMitred, Q.borders.addBorder(rectMitred, { width: 3, fabricId: 'navy', mitred: false }, uid));
    assert.deepEqual([multi.quilt.width, multi.quilt.height], [22, 34]);
    const multiScaled = resized(multi, Q.resizeDesign.resize(multi, 44));
    assert.deepEqual(multiScaled.layout.borders.map((b) => [b.width, b.mitred === true]), [[4, true], [6, false]]);
    assert.deepEqual([multiScaled.quilt.width, multiScaled.quilt.height], [44, 68]);
    assert.deepEqual(Q.quiltChecks.run(multiScaled, Q.cutPlan.settings(multiScaled.quilt)).filter(Boolean), []);

    // Shrinking a mitred-bordered quilt below MIN_CENTRE_SIDE is refused, and allowed at the exact boundary.
    const small = fx.applied(one(4, 6), Q.borders.addBorder(one(4, 6), { width: 2, fabricId: null, mitred: true }, uid));
    assert.deepEqual(Q.resizeDesign.resize(small, 1.5), { ok: false, message: 'The borders would take ¾″: the quilt must be at least 2″ wide' });
    const minOk = Q.resizeDesign.resize(small, 2);
    assert.deepEqual([minOk.ok, minOk.tree.layout.borders[0].mitred], [true, true]);
  });
})();
