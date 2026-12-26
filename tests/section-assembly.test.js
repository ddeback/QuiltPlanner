/* Sew the feature, then add the side sections before the full-width ends. */
(function () {
  'use strict';

  const samples = Q.blockLibrary.samples();
  const sample = (slug) => samples.find((b) => b.slug === slug);
  const sampler = () => Q.blockLayouts.framedSampler(fx.sampler(), true);
  const measure = (s) => [s.unfinishedWidth, s.unfinishedHeight];

  function feature(state, options) {
    const edit = Q.featureBlock.change(state, {
      index: 0, across: 2, down: 2, entry: sample('pinwheel'), frameFabricId: state.fabrics[0].id, ...options,
    }, Q.store.uid);
    assert.ok(edit.ok, edit.message);
    return Q.editCore.preview(state, edit);
  }

  // Every placed centre patch must fit its own diagram, including the strips
  // and cornerstones beside the feature. Count each exactly once.
  function checkParts(state, sections) {
    const inset = (axis) => Q.layout.toQuilt(state.layout.borders, 0, axis);
    const pieces = new Map(Q.quiltChecks.readable(state).filter(({ piece }) => piece.origin.kind !== 'border')
      .map(({ piece, box }) => [piece.id, box]));
    for (const part of sections.parts) {
      const left = part.left + inset('x'), top = part.top + inset('y');
      let area = 0;
      for (const row of part.rows) for (const item of row.items) {
        for (const id of item.ids) {
          const box = pieces.get(id);
          assert.ok(box && pieces.delete(id), 'missing or repeated patch ' + id);
          assert.ok(box.minX >= left - 0.0005 && box.maxX <= left + part.width + 0.0005 &&
            box.minY >= top - 0.0005 && box.maxY <= top + part.height + 0.0005, 'outside ' + part.letter);
        }
        area += item.w * item.h;
      }
      assert.near(area, part.width * part.height);
    }
    assert.equal(pieces.size, 0);
  }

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
    damaged.blocks[0].parts.find(p => p.id === 'frame_left').x += 0.5;
    assert.ok(!Q.assemblyViews.html(fx.viewFile(damaged)).includes('Piece the inner block'));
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
