/* Sew the feature, then add the side sections before the full-width ends. */
(function () {
  'use strict';

  const samples = fx.sampleBlocks();
  const sample = (slug) => samples.find((b) => b.slug === slug);
  const sampler = () => fx.framedSampler(true);
  const measure = (s) => [s.unfinishedWidth, s.unfinishedHeight];

  function feature(state, options) {
    const edit = Q.featureBlock.change(state, {
      index: 0, across: 2, down: 2, entry: sample('pinwheel'), frameFabricId: state.fabrics[0].id, ...options,
    }, Q.store.uid);
    assert.ok(edit.ok, edit.message);
    return Q.editCore.preview(state, edit);
  }

  function squares(across) {
    const fabrics = [fx.fabric('Ink', 'ink')];
    const cells = fx.many(across ** 2, () => ({ type: 'square', rotation: 0, primary: 'ink' }));
    return Q.blockDraft.entry({ name: 'Squares', size: 12, across, cells, fabrics });
  }

  function grid(count, divisions = 2) {
    const state = Q.blockLibrary.stateOf(squares(divisions));
    return fx.applyBlockEdit(state, Q.blocks.changeBlocks(state, state.layout.centre.grids[0].id,
      { across: count, down: count }, Q.store.uid));
  }

  const reopened = (state) => fx.viewFile(JSON.parse(Q.store.exportProjectFile(state)));

  // Every placed centre patch must fit its own diagram, including the strips
  // and cornerstones beside the feature. Count each exactly once.
  function checkParts(state, sections) {
    const inset = (axis) => Q.layout.toQuilt(state.layout.borders, 0, axis);
    const pieces = new Map(Q.quiltChecks.readable(state).filter(({ piece }) => piece.origin.kind !== 'border')
      .map(({ piece, box }) => [piece.id, box]));
    for (const part of sections.parts) {
      const { drawing } = part;
      const left = drawing.left + inset('x'), top = drawing.top + inset('y');
      let area = 0;
      for (const row of part.rows) for (const item of row.items) {
        for (const id of item.ids) {
          const box = pieces.get(id);
          assert.ok(box && pieces.delete(id), 'missing or repeated patch ' + id);
          assert.ok(box.minX >= left - 0.0005 && box.maxX <= left + drawing.width + 0.0005 &&
            box.minY >= top - 0.0005 && box.maxY <= top + drawing.height + 0.0005, 'outside ' + part.letter);
        }
        area += item.w * item.h;
      }
      assert.near(area, drawing.width * drawing.height);
    }
    assert.equal(pieces.size, 0);
  }

  test.each('sections: rounded square cuts determine every checkpoint while pictures retain the drawn size',
    fx.seams.map((seam) => ({ label: Q.cutPlan.formatTarget(seam), seam })), ({ seam }) => {
      const original = feature(grid(3), { entry: squares(4) });
      const state = reopened(fx.applyBlockEdit(original, Q.resizeDesign.resize(original, 36.3)));
      state.quilt.seamAllowance = seam;
      const guide = Q.cuttingPage.build(state), { centre, sections } = guide.assembly;
      const { parts, block, joins } = sections;
      // The drawing has six 6.05″ squares across. Sew the actual ruler cuts
      // with two allowances lost at each join, including between sections.
      const cut = 6.125 + 2 * seam;
      const raw = (n) => n * cut - (n - 1) * 2 * seam;
      assert.equal(guide.asCut.cutW, cut);
      assert.deepEqual([centre.width, centre.height], [guide.asCut.width, guide.asCut.height]);
      assert.deepEqual(measure(centre), [raw(6), raw(6)]);
      assert.deepEqual(measure(block), [raw(2), raw(2)]);
      assert.deepEqual(parts.map(measure), [[raw(4), raw(4)], [raw(2), raw(4)], [raw(6), raw(2)]]);
      assert.deepEqual(measure(parts[1].rows[1].size), measure(block));
      assert.deepEqual(measure(parts[1].rows[1].joined), measure(parts[1]));
      assert.deepEqual(parts[2].rows[0].widths, [raw(4), raw(6)]);
      assert.deepEqual(joins.map((j) => measure(j.size)), [[raw(6), raw(4)], measure(centre)]);
      assert.deepEqual(Q.assemblyPlan.build(state, { ...guide, checks: [] }).sections, sections);
      checkParts(state, sections);
      if (seam !== 0.25) return;
      for (const print of [false, true]) {
        const page = document.createElement('div');
        page.innerHTML = Q.cuttingPage.guideHtml(guide, state, () => '', { print });
        const text = page.querySelector('.as-sections').textContent;
        for (const step of ['25″ × 25″', '25″ → 37¼″', '37¼″ × 25″', '37¼″ × 37¼″']) assert.ok(text.includes(step), step);
        assert.ok(!text.includes('36.8″'));
        assert.deepEqual([...page.querySelectorAll('.as-section .as-diagram')].map((p) => p.getAttribute('viewBox')),
          ['0 0 24.2 24.2', '24.2 0 12.1 24.2', '0 24.2 36.3 12.1']);
      }
    });

  test('sections: fitted square frame strips retain the trim target through resize', () => {
    const source = feature(grid(3, 1), { entry: squares(1), index: 3, across: 3, down: 1 });
    const state = reopened(fx.applyBlockEdit(source, Q.resizeDesign.resize(source, 36.3)));
    const { sections, centre } = Q.assemblyPlan.build(state);
    const { frame } = sections;
    const cuts = Q.production.build(state).fabrics.flatMap(f => f.rows);
    assert.ok(cuts.some(r => r.recipe.cutW === 12.625 && Math.abs(r.recipe.trimTo?.[0] - 12.6) < 1e-8));
    assert.deepEqual(measure(frame.core), [12.6, 12.6]);
    assert.deepEqual(frame.sides.strip, frame.core);
    assert.deepEqual(measure(frame.sides.after), [36.8, 12.6]);
    assert.deepEqual(measure(sections.parts[0]), measure(frame.sides.after));
    assert.deepEqual(sections.joins.at(-1).size, centre);
  });

  function savedFrame() {
    const first = feature(grid(2), { entry: squares(4), inset: 1 });
    const entry = Q.blockLibrary.fromSelection(first, first.order, 'Framed squares');
    const file = JSON.parse(Q.blockLibrary.toFile(entry));
    // Neither a similar name nor the old frame prefix determines a role.
    const { parts, construction: { core } } = file.blocks[0];
    const part = parts[0], ids = file.layout.centre.grids[0].cells[0].ids;
    const renamed = 'frame_title';
    ids[renamed] = ids[part.id];
    delete ids[part.id];
    core.partIds[0] = renamed;
    core.construction.units[0].partIds[0] = renamed;
    part.id = renamed;
    return Q.blockLibrary.fromFile(JSON.stringify(file))[0];
  }

  test('sections: sew a saved frame before its new outer frame and reject misplaced strips', () => {
    const state = reopened(feature(grid(3), { entry: savedFrame(), across: 3, down: 3, inset: 6 }));
    const guide = Q.cuttingPage.build(state), { frame } = guide.assembly.sections;
    const [inner] = frame.inner;
    assert.deepEqual([inner.sides.strip, inner.ends.strip].map(measure), [[1.5, 22.5], [24.5, 1.5]]);
    assert.deepEqual([inner.core, inner.sides.after, inner.ends.after, frame.sides.after, frame.ends.after].map(measure),
      [[22.5, 22.5], [24.5, 22.5], [24.5, 24.5], [36.5, 24.5], [36.5, 36.5]]);
    const text = Q.assemblyViews.html(state, guide);
    assert.equal(text.split('Piece the inner block').length - 1, 1);
    assert.equal(text.split('frame strips').length - 1, 4);
    assert.ok(text.includes('1½″ × 22½″') && text.indexOf('1½″ × 22½″') < text.indexOf('6½″ × 24½″'));

    // Swap left and right positions without affecting overall coverage.
    // Only the individual frame checks can detect the misplaced names.
    const file = JSON.parse(Q.store.exportProjectFile(state));
    const { parts, construction: { layers } } = file.blocks.find((b) => b.width === 36);
    assert.ok(parts.some((p) => p.id === 'frame_title'));
    for (const layer of layers) {
      const left = parts.find((p) => p.id === layer.left);
      const right = parts.find((p) => p.id === layer.right);
      [left.x, right.x] = [right.x, left.x];
      assert.ok(!Q.layoutChecks.readTree(file, file.shapes, { ...Q.store.NO_REPAIRS }).ok);
      [left.x, right.x] = [right.x, left.x];
    }
  });

  test('sections: a turned and reflected inner frame needs its ends sewn before its sides', () => {
    const entry = savedFrame();
    entry.copy = { rotation: 90, flipX: -1, flipY: 1 };
    const state = reopened(feature(grid(3), { entry, across: 3, down: 2 }));
    const guide = Q.cuttingPage.build(state), { frame } = guide.assembly.sections;
    const [inner] = frame.inner;
    assert.deepEqual([inner.ends.strip, inner.sides.strip].map(measure), [[22.5, 1.5], [1.5, 24.5]]);
    assert.deepEqual([inner.ends.after, inner.sides.after, frame.sides.after].map(measure),
      [[22.5, 24.5], [24.5, 24.5], [36.5, 24.5]]);
    const text = Q.assemblyViews.html(state, guide);
    assert.ok(text.includes('top and bottom frame strips') &&
      text.indexOf('top and bottom frame strips') < text.indexOf('left and right frame strips'));
  });

  test('reuse a framed Pinwheel from My blocks and sew each frame once per copy', () => {
    const unit = Q.blockLibrary.stateOf(sample('nine-patch'));
    const repeat = (s) => fx.applyBlockEdit(s, Q.blocks.changeBlocks(s, s.layout.centre.grids[0].id,
      { across: 2, down: 2 }, Q.store.uid));
    const original = feature(repeat(unit), { inset: 1 });
    const saved = Q.blockLibrary.fromSelection(original, original.order, 'Framed Pinwheel');
    const [entry] = Q.blockLibrary.fromFile(Q.blockLibrary.toFile(saved));
    const block = Q.blockLibrary.stateOf(entry);
    const repeated = fx.viewFile(JSON.parse(Q.store.exportProjectFile(repeat(block))));
    for (const seamAllowance of fx.seams) {
      const plan = (state) => Q.assemblyPlan.build({ ...state, quilt: { ...state.quilt, seamAllowance } });
      const frame = plan(original).sections.frame;
      assert.deepEqual(plan(block).frames[0].frame, frame);
      const frames = plan(repeated).frames;
      assert.deepEqual(frames.map(f => [f.name, f.count, f.frame]), [['Framed Pinwheel', 4, frame]]);
    }
    for (const state of [original, block, repeated]) {
      const text = Q.assemblyViews.html(state, Q.cuttingPage.build(state));
      assert.equal(text.split('Piece the inner block').length, 2);
      for (const line of ['22½″ × 22½″', '1½″ × 22½″', '24½″ × 1½″']) assert.ok(text.includes(line), line);
    }
    const damaged = JSON.parse(Q.store.exportProjectFile(block));
    const [definition] = damaged.blocks;
    definition.parts.find(p => p.id === definition.construction.layers[0].left).x += 0.5;
    assert.ok(!Q.layoutChecks.readTree(damaged, damaged.shapes, { ...Q.store.NO_REPAIRS }).ok);
  });

  test.each('sections: unused shapes cannot change the frame cuts or assembly after reopening', [
    { label: 'identical hand-drawn outline', inset: 1, shape: fx.custom([[0, 0], [22, 0], [22, 1], [0, 1]]) },
    { label: 'typed rectangle across a ruler rounding boundary', inset: 1.005,
      shape: fx.shape('rectangle', { w: 21.99, h: 1.0055 }) },
  ], ({ inset, shape }) => {
    const base = grid(2, 1), options = { entry: sample('nine-patch'), inset };
    const plan = state => Q.production.build(reopened(feature(state, options)));
    const clean = plan(base), extra = plan(reopened({ ...base, shapes: base.shapes.concat(shape) }));
    const cuts = guide => guide.fabrics.find(f => f.name === 'Ink').rows
      .map(({ count, recipe }) => [count, recipe.cutW, recipe.cutH, recipe.trimTo]);
    assert.ok(clean.assembly.sections.frame);
    assert.deepEqual(extra.assembly.sections.frame, clean.assembly.sections.frame);
    assert.deepEqual(cuts(extra), cuts(clean));
    const raw = inset === 1 ? 1.5 : 1.625;
    assert.deepEqual(cuts(extra).map(row => row.slice(0, 3)), [[2, 24.5, raw], [2, 22.5, raw]]);
    const { frame } = extra.assembly.sections;
    for (const [i, pair] of [frame.ends, frame.sides].entries()) {
      const [, w, h, trim] = cuts(extra)[i];
      assert.near(trim?.[1] ?? h, inset + 0.5);
      assert.near(Math.min(...measure(pair.strip)), trim?.[1] ?? h);
      assert.near(Math.max(...measure(pair.strip)), trim?.[0] ?? w);
    }
  });

  test.each('sections: frame a 24″ Ohio Star to fill four spaces in the 48″ sampler',
    fx.seams.map((seam) => ({ label: Q.cutPlan.formatTarget(seam), seam })), ({ seam }) => {
      const base = sampler();
      const state = feature(base, { entry: sample('ohio-star'), inset: 1, frameFabricId: fx.cloth(base, 'Terracotta') });
      state.quilt.seamAllowance = seam;
      const guide = Q.cuttingPage.build(state), plan = Q.assemblyPlan.build(state, guide);
      const { sections, borders } = plan, { parts, frame, joins } = sections;
      const raw = (w, h) => [w + 2 * seam, h + 2 * seam];
      assert.equal(plan.grid, null);
      assert.deepEqual([sections.strips, sections.cornerstones], [8, 3]);
      assert.deepEqual(parts.map((p) => [p.letter, p.position, ...measure(p)]), [
        ['A', 'feature', ...raw(26, 26)], ['B', 'right', ...raw(14, 26)], ['C', 'bottom', ...raw(40, 14)],
      ]);
      assert.deepEqual([frame.core, frame.sides.strip, frame.sides.after, frame.ends.strip, frame.ends.after].map(measure),
        [raw(24, 24), raw(1, 24), raw(26, 24), raw(26, 1), raw(26, 26)]);
      assert.deepEqual(joins.map((j) => measure(j.size)), [raw(40, 26), raw(40, 40)]);
      assert.deepEqual(measure(borders[0].outer), raw(48, 48));
      assert.deepEqual(parts[2].rows[1].widths, [14, 26, 28, 40].map((w) => w + 2 * seam));
      checkParts(state, sections);
      if (seam !== 0.25) return;
      for (const print of [false, true]) {
        const page = document.createElement('div');
        page.innerHTML = Q.cuttingPage.guideHtml(guide, state, () => '', { print });
        assert.equal(page.querySelector('.as-section-map').textContent.trim().replace(/\s/g, ''), 'ABC');
        assert.deepEqual([...page.querySelectorAll('.as-section .as-diagram')].map((p) => p.getAttribute('viewBox')),
          ['4 4 26 26', '30 4 14 26', '4 30 40 14']);
        const words = page.querySelector('.as-sections').textContent;
        for (const part of ['Terracotta', '8 sashing strips', '3 cornerstones', '40½″ × 26½″', '40½″ × 40½″'])
          assert.ok(words.includes(part), part);
      }
    });

  test.each('sections: cover the centre without double-counting a strip', [
    { label: 'bottom right', index: 4, across: 2, down: 2, edges: ['left', 'top'] },
    { label: 'vertical', index: 1, across: 1, down: 3, edges: ['left', 'right'] },
    { label: 'horizontal', index: 3, across: 3, down: 1, edges: ['top', 'bottom'] },
    { label: 'whole centre', index: 0, across: 3, down: 3, edges: [] },
  ], ({ index, across, down, edges }) => {
    const state = feature(sampler(), { index, across, down });
    const { sections } = Q.assemblyPlan.build(state);
    assert.deepEqual(sections.joins.map((j) => j.position), edges);
    checkParts(state, sections);
  });

  test('sections: an unsashed interior span joins on all four edges after reopening', () => {
    const unit = Q.blockLibrary.stateOf(sample('nine-patch'));
    const source = fx.applyBlockEdit(unit, Q.blocks.changeBlocks(unit, unit.layout.centre.grids[0].id,
      { across: 4, down: 4 }, Q.store.uid));
    const state = fx.viewFile(JSON.parse(Q.store.exportProjectFile(feature(source, { index: 5 }))));
    const { sections } = Q.assemblyPlan.build(state);
    assert.deepEqual(sections.joins.map(({ position, size }) => [position, ...measure(size)]), [
      ['left', 36.5, 24.5], ['right', 48.5, 24.5], ['top', 48.5, 36.5], ['bottom', 48.5, 48.5],
    ]);
    checkParts(state, sections);
  });

  test('sections: refuse missing patches, incomplete definitions and occupied covered cells', () => {
    for (const damage of [
      (s) => s.pieces.splice(0, 1),
      (s) => { s.blocks.find((b) => b.width === 26).parts[0].scale *= 0.5; },
      (s) => { s.layout.centre.grids[0].cells[1] = { plain: { id: 'occupied' } }; },
    ]) {
      const state = structuredClone(feature(sampler()));
      damage(state);
      const plan = Q.assemblyPlan.build(state);
      assert.ok(!plan.grid && !plan.sections && plan.note);
    }
  });
})();
