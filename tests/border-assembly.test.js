/* Follow the actual cuts into each pieced border, then measure the joins. */
(function () {
  'use strict';
  const sampler = () => fx.framedSampler(true);
  const raw = (s) => [s.unfinishedWidth, s.unfinishedHeight];
  function pieced(base, options = {}) {
    const edit = Q.piecedBorders.change(base, {
      style: 'sawtooth', direction: 'clockwise', width: 4, replace: true,
      fabricId: fx.cloth(base, 'Navy'), accentId: fx.cloth(base, 'Cream'), cornerId: fx.cloth(base, 'Terracotta'),
      ...options,
    }, Q.store.uid);
    assert.ok(edit.ok, edit.message);
    return Q.editCore.preview(base, edit);
  }

  test.each('a pieced repeat keeps the same cuts and purchases after unlink and paste', [
    { label: 'keys', style: 'keys', width: 48.12 },
    { label: 'checkerboard', style: 'checkerboard', width: 48.12 },
    { label: 'sawtooth', style: 'sawtooth', width: 48.048 },
  ], ({ style, width }) => {
    const base = pieced(sampler(), { style });
    const source = Q.editCore.preview(base, Q.resizeDesign.resize(base, width));
    const uid = Q.store.uid, clip = Q.quiltEdits.clipboardOf(source, source.pieces.map(p => p.id));
    const blank = fx.design({ quilt: { width, height: width } });
    const unlinked = Q.editCore.preview(source, Q.borders.unlinkBorder(source, 0, uid));
    const copy = Q.editCore.preview(blank, Q.quiltEdits.paste(blank, clip, { corner: [0, 0] }, uid));
    const reopen = (s) => fx.viewFile(JSON.parse(Q.store.exportProjectFile(s)));
    const states = [unlinked, reopen(unlinked), copy, reopen(copy)];
    for (const seamAllowance of [0.125, 0.25, 0.375, 0.5]) {
      const cuts = (s) => {
        const guide = Q.cuttingPage.build({ ...s, quilt: { ...s.quilt, seamAllowance } });
        return guide.fabrics.map(f => [f.name, f.buy.toBuy, f.rows.map(r =>
          [r.recipe.key, r.count, r.recipe.trimTo, r.recipe.exactW, r.recipe.exactH]).sort()]).sort();
      };
      const before = cuts(source);
      for (const state of states) assert.deepEqual(cuts(state), before, style + ' at ' + seamAllowance);
    }
  });

  test('a detached run saved to My blocks keeps exact cuts through the file and definition', () => {
    const base = pieced(sampler(), { style: 'keys' });
    const source = Q.editCore.preview(base, Q.resizeDesign.resize(base, 48.12));
    const ids = Q.layout.borderSlots(source.layout).filter(slot => slot.side === 'top').map(slot => slot.id);
    const loose = Q.editCore.preview(source, Q.borders.unlinkBorder(source, 0, Q.store.uid));
    const entry = Q.blockLibrary.fromSelection(loose, ids, 'Piano key strip');
    const [saved] = Q.blockLibrary.fromFile(Q.blockLibrary.toFile(entry));
    const block = Q.blockLibrary.stateOf(saved);
    assert.equal(block.pieces.length, 20);
    const guide = Q.cuttingPage.build(block), trim = 'trim to 4.51″ × 2.505″ before sewing';
    assert.ok(!guide.asCut);
    assert.deepEqual(raw(guide.assembly.centre), [40.6, 4.51]);
    assert.deepEqual(guide.finishing.box, { w: 40.1, h: 4.01 });
    assert.equal(guide.finishing.backing.needW, 48.125);
    assert.ok(Q.cuttingPage.cutLine(block, [block.pieces[0]]).includes(trim));
    for (const print of [false, true]) {
      const page = Q.cuttingPage.guideHtml(guide, block, () => '', { print });
      assert.ok(page.includes(trim) && !page.includes('42½″'));
    }
    const done = {};
    for (const fabric of guide.fabrics) {
      assert.equal(fabric.rows.length, 1);
      const [row] = fabric.rows;
      assert.deepEqual(row.recipe.trimTo, [4.51, 2.505]);
      assert.ok(!row.asCut && row.key !== Q.cuttingPage.rowKey({ ...row, asCut: true }, guide.settings));
      done[row.key] = row.count;
    }
    const checked = { ...block, quilt: { ...block.quilt, cutDone: done } };
    const reopened = fx.viewFile(JSON.parse(Q.store.exportProjectFile(checked)));
    for (const fabric of Q.cuttingPage.build(reopened).fabrics) assert.ok(fabric.rows[0].tick.ticked);
  });

  test('piano keys: flag the untrimmed run even when the adjacent pinwheel has no rectangular edges', () => {
    const base = Q.blockLibrary.stateOf(fx.sampleBlocks().find(e => e.slug === 'pinwheel'));
    const s = Q.editCore.preview(base, Q.resizeDesign.resize(base, 36));
    const [a, b] = s.fabrics;
    const next = Q.editCore.preview(s, Q.piecedBorders.change(s, {
      width: 1.125, style: 'keys', fabricId: a.id, accentId: b.id, cornerId: a.id,
    }, Q.store.uid));
    const guide = Q.cuttingPage.build(next), sizing = Q.edgeFit.sizing(guide.checks);
    assert.ok(sizing.text.includes('40½″') && sizing.text.includes('36½″'));
    const keys = guide.fabrics.flatMap(f => f.rows).filter(r => r.count === 128);
    assert.equal(keys.length, 2);
    for (const row of keys) {
      const text = Q.cuttingPage.rowText(row, guide.settings).main;
      assert.ok(text.includes('trim to 1⅝″ × 1 1/16″ before sewing'), text);
    }
  });

  test.each('resized pieced borders keep the exact repeat before rounding the cut', [
    { label: 'piano keys', style: 'keys', seam: 0.25, count: 80 },
    { label: 'directional keys', style: 'keys', seam: 0.375, count: 80, directional: true },
    { label: 'checkerboard', style: 'checkerboard', seam: 0.125, count: 160 },
  ], ({ style, seam, count, directional }) => {
    const base = pieced(sampler(), { style });
    const s = Q.editCore.preview(base, Q.resizeDesign.resize(base, 48.12));
    s.quilt = { ...s.quilt, seamAllowance: seam };
    if (directional) s.fabrics = s.fabrics.map((f) => ({ ...f, directional: true }));
    const guide = Q.cuttingPage.build(s), sizing = Q.edgeFit.sizing(guide.checks);
    const ids = new Set(Q.layout.borderSlots(s.layout).filter((slot) => slot.side).map((slot) => slot.id));
    assert.equal(ids.size, count);
    const rawKey = 2.005 + 2 * seam;
    for (const row of guide.fabrics.flatMap((f) => f.rows)) {
      if (!row.pieceIds.some((id) => ids.has(id))) continue;
      const r = row.recipe;
      assert.near(Math.min(r.exactW, r.exactH), rawKey);
      assert.equal(Math.min(r.cutW, r.cutH), 2.125 + 2 * seam);
      const text = Q.cuttingPage.rowText(row, guide.settings).main;
      assert.ok(text.includes(Q.cutPlan.formatTarget(rawKey)), text);
      for (const id of row.pieceIds) ids.delete(id);
    }
    assert.equal(ids.size, 0);
    const sewn = 20 * rawKey - 19 * 2 * seam;
    assert.near(sewn, 40.1 + 2 * seam);
    assert.ok(sizing.text.includes(Q.cutPlan.formatTarget(sewn)), sizing.text);
    assert.ok(Q.assemblyViews.html(s, guide).includes(Q.cutPlan.formatTarget(rawKey)));
  });

  test('sawtooth repeats just over a ruler mark need extra cloth even in sew-first mode', () => {
    const base = pieced(sampler());
    const s = Q.editCore.preview(base, Q.resizeDesign.resize(base, 48.048));
    s.quilt = { ...s.quilt, sewing: { triangles: 'sew' } };
    const guide = Q.cuttingPage.build(s);
    const ids = new Set(Q.layout.borderSlots(s.layout).filter((slot) => slot.side).map((slot) => slot.id));
    assert.equal(ids.size, 80);
    for (const row of guide.fabrics.flatMap((f) => f.rows)) {
      if (!row.pieceIds.some((id) => ids.has(id))) continue;
      assert.near(row.recipe.finished[0], 4.004);
      assert.equal(row.recipe.cutW, 5);
      assert.ok(row.recipe.trim);
      for (const id of row.pieceIds) ids.delete(id);
    }
    assert.equal(ids.size, 0);
  });

  test.each('sawtooth border: replace the 48″ sampler strips and reconcile shared cuts', [
    { label: 'cut squares', triangles: 'cut', seam: 0.25, square: 4.875, navy: 39.375, cream: 51.75 },
    { label: 'sew and trim', triangles: 'sewAndTrim', seam: 0.375, square: 5.5, navy: 47.75, cream: 63.5 },
    { label: 'wide seams', triangles: 'cut', seam: 0.5, square: 5.75, navy: 50.5, cream: 68.75 },
  ], ({ triangles, seam, square, navy, cream }) => {
    const base = sampler(), state = pieced(base);
    state.quilt = { ...state.quilt, seamAllowance: seam, sewing: { triangles } };
    const guide = Q.cuttingPage.build(state);
    const cuts = Q.cutAllocation.borderCuts(state.layout, guide);
    const allocations = Q.cutAllocation.build(state, guide);
    const [layer] = Q.assemblyPlan.build(state, guide).borders;
    const allIds = guide.fabrics.flatMap((f) => f.rows.flatMap((r) => r.pieceIds));
    for (const { id } of Object.values(base.layout.borders[0].own)) assert.ok(!allIds.includes(id));
    assert.equal(new Set(allIds).size, 175 + 84);
    assert.equal(allocations.count, 175 + 84);
    assert.equal(cuts.size, 84);
    for (const [key, { id }] of Object.entries(state.layout.borders[0].own)) {
      const cut = cuts.get(id), isCorner = !key.includes(':');
      const side = isCorner ? 4 + 2 * seam : square;
      assert.deepEqual([cut.width, cut.height], [side, side]);
      assert.equal(cut.sewn, !isCorner && triangles !== 'cut' ? 'triangleSquares' : undefined);
      assert.ok(layer.groups.some((g) => g.refs.includes(cut.ref)));
    }
    for (const [name, inches] of [['Cream', cream], ['Navy', navy]]) {
      const fabric = allocations.fabrics.find((f) => f.name === name);
      assert.near(fabric.amount.usedInches, inches);
      assert.near(fabric.buy.toBuy, Math.ceil(inches * 1.1 / 36 * 8) / 8);
      const used = fabric.rows.flatMap((r) => r.allocations).filter((a) => a.kind === 'border');
      assert.deepEqual(used.map((a) => [a.role, a.count]), [[name === 'Cream' ? 'secondary' : 'primary', 40]]);
    }
    const short = 4 + 2 * seam, inner = 40 + 2 * seam, outer = 48 + 2 * seam;
    assert.deepEqual([layer.unit, layer.side, layer.afterSides, layer.end, layer.fullEnd, layer.outer].map(raw),
      [[short, short], [short, inner], [outer, inner], [inner, short], [outer, short], [outer, outer]]);
    for (const print of [false, true]) {
      const page = document.createElement('div');
      page.innerHTML = Q.cuttingPage.guideHtml(guide, state, () => '', { print });
      const border = page.querySelector('.as-pieced-border'), words = border.textContent;
      for (const part of ['40 half-square triangle units', '10 per side', '10 per end', '4 corner squares in Terracotta',
        triangles === 'cut' ? 'Join loose triangles' : 'Sew first', '48″ × 48″ finished']) assert.ok(words.includes(part), part);
      assert.ok(!words.includes('before trimming'));
      assert.equal(border.querySelector('.as-diagram').getAttribute('viewBox'), '0 0 48 48');
      assert.ok(page.textContent.includes('4 patches for border 1 corner squares'));
    }
  });

  test.each('pieced borders: use the selected method and turn the repeat', [
    { label: 'sawtooth', across: 10, main: 40, accent: 40, set: 'triangleSquares', text: 'upper right' },
    { label: 'geese', across: 5, main: 20, accent: 40, set: 'geese', text: 'away from the quilt centre' },
    { label: 'checkerboard', across: 20, main: 80, accent: 80, text: 'contrast square on the outside' },
    { label: 'keys', across: 20, main: 40, accent: 40, text: 'contrast key' },
    { label: 'diamond', across: 10, main: 40, accent: 160, set: 'corners', text: 'Square up evenly' },
  ], ({ label, across, main, accent, set, text }) => {
    const state = pieced(sampler(), { style: label, direction: 'counterclockwise' });
    state.quilt.sewing = { triangles: 'sewAndTrim' };
    const guide = Q.cuttingPage.build(state), [layer] = Q.assemblyPlan.build(state, guide).borders;
    assert.deepEqual([layer.across, layer.down, layer.units], [across, across, across * 4]);
    assert.deepEqual(raw(layer.unit), [40 / across + 0.5, 4.5]);
    assert.deepEqual(layer.groups.map((g) => [g.name, g.count]), [['Navy', main], ['Cream', accent], ['Terracotta', 4]]);
    const cuts = Q.cutAllocation.borderCuts(state.layout, guide);
    assert.equal(cuts.size, main + accent + 4);
    assert.equal(cuts.get(state.layout.borders[0].own['top:0:0'].id).sewn, set);
    const page = document.createElement('div');
    page.innerHTML = Q.assemblyViews.html(state, guide);
    const figure = page.querySelector('.as-pieced-border');
    assert.ok(figure.textContent.includes('counterclockwise') && figure.textContent.includes(text));
    assert.equal(figure.textContent.includes('Sew first'), !!set);
    const drawn = [...figure.querySelectorAll('path')].map((p) => p.getAttribute('d')).join('');
    assert.equal(drawn.split('Z').length - 1, main + accent + 4);
  });

  test('pieced borders: share a corner fabric and nest between unequal plain borders', () => {
    const base = sampler();
    const inner = Q.editCore.preview(base, Q.borders.changeBorder(base, 0, { endWidth: 6 }));
    const ring = pieced(inner, { replace: false, cornerId: fx.cloth(base, 'Navy') });
    const state = Q.editCore.preview(ring, Q.borders.addBorder(ring, { width: 1, endWidth: 3, fabricId: fx.cloth(base, 'Cream') }, Q.store.uid));
    state.quilt.copies = 2;
    const guide = Q.cuttingPage.build(state), plan = Q.assemblyPlan.build(state, guide);
    const [a, b, c] = plan.borders;
    assert.deepEqual([a.outer, b.side, b.end, b.outer, c.outer].map(raw),
      [[48.5, 52.5], [4.5, 52.5], [48.5, 4.5], [56.5, 60.5], [58.5, 66.5]]);
    assert.deepEqual([b.across, b.down, b.units], [12, 13, 50]);
    assert.ok(a.cuts.every(Boolean) && c.cuts.every(Boolean));
    const navy = Q.cutAllocation.build(state, guide).fabrics.find((f) => f.name === 'Navy');
    assert.deepEqual(navy.allocations.filter((a) => a.number === 2).map((a) => a.count).sort((x, y) => x - y), [8, 100]);
    const roles = Q.cutAllocation.requirements(state, guide).find((r) => r.fabric.name === 'Navy').roles;
    for (const label of ['Border 1', 'Border 2 main', 'Border 2 corner squares']) assert.ok(roles.includes(label), label);
    const page = document.createElement('div');
    page.innerHTML = Q.assemblyViews.html(state, guide);
    assert.equal(page.querySelector('.as-pieced-border .as-diagram').getAttribute('viewBox'), '1 3 56 60');
  });

  test('checkerboard: a recoloured outer square makes one all-Navy pair', () => {
    const nine = Q.blockLibrary.stateOf(fx.sampleBlocks().find((e) => e.slug === 'nine-patch'));
    const cream = fx.cloth(nine, 'Cream'), navy = fx.cloth(nine, 'Navy');
    const base = Q.editCore.preview(nine, Q.piecedBorders.change(nine, {
      width: 4, style: 'checkerboard', fabricId: cream, accentId: navy, cornerId: cream,
    }, Q.store.uid));
    const id = base.layout.borders[0].own['top:0:0'].id;
    const state = Q.editCore.preview(base, Q.quiltEdits.assignFabric(base, [id], navy));
    const guide = Q.cuttingPage.build(state);
    for (const print of [false, true]) {
      const page = document.createElement('div');
      page.innerHTML = Q.cuttingPage.guideHtml(guide, state, () => '', { print });
      const words = page.querySelector('.as-pieced-border').textContent;
      for (const part of ['24 pairs of squares', '1 main patch in Navy', '23 main patches in Cream',
        '24 contrast patches in Navy', 'each outer square', 'its own edge in the diagram']) assert.ok(words.includes(part), part);
      for (const part of ['one of each fabric', 'Alternate', 'press toward the main fabric', 'like the top one'])
        assert.ok(!words.includes(part), part);
    }
  });

  test.each('pieced borders: follow each edge after repainting a side patch', [
    { label: 'keys', keep: 'long edges', omit: 'Alternate colours' },
    { label: 'sawtooth', keep: 'diagonal', omit: 'main triangle' },
    { label: 'geese', keep: 'away from the quilt centre' },
    { label: 'diamond', keep: 'Square up evenly' },
  ], ({ label, keep, omit }) => {
    const base = pieced(sampler(), { style: label, direction: 'counterclockwise' });
    const id = base.layout.borders[0].own['left:0:0'].id;
    const state = Q.editCore.preview(base, Q.quiltEdits.assignFabric(base, [id], fx.cloth(base, 'Terracotta')));
    const words = Q.assemblyViews.html(state, Q.cuttingPage.build(state));
    assert.ok(words.includes('its own edge in the diagram') && words.includes(keep));
    assert.ok(!words.includes('like the top one') && (!omit || !words.includes(omit)));
  });

  test.each('piano keys: follow the local print direction even when cut sizes agree', [
    { label: 'uniform print', rotation: 0, direction: 'like the top one' },
    { label: 'quarter turn', rotation: 90, direction: 'toward the quilt centre' },
    { label: 'half turn', rotation: 180, direction: 'to the left' },
  ], ({ rotation, direction }) => {
    const nine = Q.blockLibrary.stateOf(fx.sampleBlocks().find((e) => e.slug === 'nine-patch'));
    const cream = fx.cloth(nine, 'Cream'), navy = fx.cloth(nine, 'Navy');
    const state = Q.editCore.preview(nine, Q.piecedBorders.change(nine, {
      width: 4, style: 'keys', fabricId: cream, accentId: navy, cornerId: navy,
    }, Q.store.uid));
    const file = JSON.parse(Q.store.exportProjectFile(state));
    file.fabrics = file.fabrics.map((f) => f.id === cream ? { id: cream, name: f.name, kind: 'image',
      directional: true, imgW: 1, imgH: 1, widthIn: 6, dataUrl: QTestStore.PNG } : f);
    file.layout.borders[0].own['right:0:0'].fill = { rotation };
    const opened = fx.viewFile(file), guide = Q.cuttingPage.build(opened);
    const cuts = Q.cutAllocation.borderCuts(opened.layout, guide);
    const ref = (key) => cuts.get(opened.layout.borders[0].own[key].id).ref;
    assert.equal(ref('right:0:0') !== ref('top:0:0'), rotation === 90);
    for (const print of [false, true]) {
      const page = document.createElement('div');
      page.innerHTML = Q.cuttingPage.guideHtml(guide, opened, () => '', { print });
      const words = page.querySelector('.as-pieced-border').textContent;
      assert.equal(words.includes('like the top one'), !rotation);
      assert.ok(words.includes(direction), words);
      if (rotation) {
        assert.ok(words.includes('Right edge, key 1 · ' + ref('right:0:0')), words);
        assert.ok(words.includes('Other main keys · ' + ref('top:0:0')), words);
      }
    }
  });

  test('piano keys: a single fabric for both roles cannot alternate', () => {
    const base = sampler(), state = pieced(base, { style: 'keys', accentId: fx.cloth(base, 'Navy') });
    const words = Q.assemblyViews.html(state, Q.cuttingPage.build(state));
    assert.ok(words.includes('long edges') && !words.includes('Alternate colours'));
  });

  test('pieced borders: printed corner locations distinguish equal cuts and a single template with the picture off', () => {
    const base = pieced(sampler(), { style: 'keys' });
    const file = JSON.parse(Q.store.exportProjectFile(base));
    const { own } = file.layout.borders[0], id = own.topLeft.fabricId;
    file.fabrics = file.fabrics.map(f => f.id === id ? { id, name: f.name, kind: 'image',
      directional: true, imgW: 1, imgH: 1, widthIn: 6, dataUrl: QTestStore.PNG } : f);
    const corners = { topLeft: 90, topRight: 180, bottomRight: 45, bottomLeft: 0 };
    for (const [key, rotation] of Object.entries(corners)) own[key].fill = { rotation };
    const state = fx.viewFile(file), guide = Q.cuttingPage.build(state);
    const [layer] = guide.assembly.borders;
    const byKey = new Map(layer.placements.map(p => [p.key, p]));
    assert.equal(byKey.size, 84);
    assert.equal(byKey.get('topLeft').ref, byKey.get('topRight').ref);
    assert.ok(byKey.get('topLeft').ref !== byKey.get('bottomRight').ref);
    const refs = new Map();
    for (const f of guide.fabrics) f.rows.forEach((row, i) => {
      for (const piece of row.pieceIds) refs.set(piece, f.letter + (i + 1));
    });
    for (const [key, entry] of Object.entries(own)) {
      const placement = byKey.get(key);
      assert.equal(placement.id, entry.id);
      assert.equal(placement.ref, refs.get(entry.id));
    }
    for (const print of [false, true]) {
      const text = Q.cuttingPage.guideHtml(guide, state, () => '', { print }).split('as-pieced-border').at(-1);
      for (const [key, label] of Object.entries({ topLeft: 'Top left', topRight: 'Top right', bottomRight: 'Bottom right', bottomLeft: 'Bottom left' })) {
        const placement = byKey.get(key);
        assert.equal(placement.print, corners[key]);
        assert.ok(text.includes(label + ' · ' + placement.ref + ' · print ' + corners[key] + '° clockwise from upright'));
      }
    }
  });
})();
