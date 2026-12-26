/* Read the same linked sampler and cutting guide used in the editor. */
(function () {
  'use strict';

  const { build, html } = Q.assemblyPlan;
  const linked = (edit) => fx.viewFile(JSON.parse(fx.linkedFile(edit)));
  const sampler = () => Q.blockLayouts.sampler(Q.blockLibrary.samples()).state;
  const cloth = (state, name) => state.fabrics.find((f) => f.name === name).id;
  const add = (state, edit, options) => {
    const change = edit(state, options, Q.store.uid);
    assert.ok(change.ok, change.message);
    return fx.applied(state, change);
  };
  const sash = (state, cornerstones) => add(state, Q.borders.addSashing, {
    width: 2, cornerstones, fabricId: cloth(state, 'Cream'), cornerFabricId: cloth(state, 'Mustard'),
  });
  const border = (state, options = {}) => add(state, Q.borders.addBorder, { width: 4, fabricId: cloth(state, 'Navy'), ...options });
  const dimensions = (unit) => [unit.unfinishedWidth, unit.unfinishedHeight];

  test('assembly: the separate grids of Mixed-sampler.quilt read in sewing order without changing the quilt', () => {
    const state = sampler(), before = JSON.stringify(state);
    const { grid } = build(state);
    assert.deepEqual(grid.rows.map((row) => row.items.map((item) => item.name)), [
      ['Churn Dash', 'Sawtooth Star', 'Ohio Star'],
      ['Log Cabin', 'Card Trick', "Hunter's Star"],
      ['Ohio Star', 'Nine Patch', 'Churn Dash'],
    ]);
    assert.deepEqual(grid.counts.map(({ name, count }) => [name, count]), [
      ['Churn Dash', 2], ['Sawtooth Star', 1], ['Ohio Star', 2], ['Log Cabin', 1],
      ['Card Trick', 1], ["Hunter's Star", 1], ['Nine Patch', 1],
    ]);
    assert.equal(JSON.stringify(state), before);
    const plan = build(border(state));
    assert.deepEqual([plan.centre, plan.borders[0].outer].map(dimensions), [[36.5, 36.5], [44.5, 44.5]]);
    assert.equal(plan.grid.sashing, null);
  });

  test('assembly: the 48″ sampler alternates block rows and cornerstone rows, then adds sides before top and bottom', () => {
    const state = border(sash(sampler(), true)), plan = build(state), { grid, centre, borders } = plan;
    const { block, row, sashing, rows } = grid;
    assert.deepEqual([sashing.uprights, sashing.strips, sashing.cornerstones], [6, 6, 4]);
    assert.deepEqual(rows.map((r) => r.label), ['Row 1', 'Sashing 1', 'Row 2', 'Sashing 2', 'Row 3']);
    assert.deepEqual(rows[2].items.map((i) => i.name), ['Log Cabin', 'Cream', 'Card Trick', 'Cream', "Hunter's Star"]);
    for (const r of [rows[1], rows[3]]) assert.deepEqual(r.items.map((i) => i.name), ['Cream', 'Mustard', 'Cream', 'Mustard', 'Cream']);
    assert.deepEqual([block, row, sashing.band, centre, borders[0].outer].map(dimensions),
      [[12.5, 12.5], [40.5, 12.5], [40.5, 2.5], [40.5, 40.5], [48.5, 48.5]]);
    const text = html(state);
    for (const part of ['Press seams toward the sashing strips', 'Pin each cornerstone intersection', 'Mustard cornerstone',
      '4″ finished · Butted corners', 'Navy', 'left and right strips first', '48½″ × 40½″ unfinished', '48″ × 48″ finished'])
      assert.ok(text.includes(part), part);
    const guide = Q.cuttingPage.build(state);
    for (const print of [false, true]) {
      const page = Q.cuttingPage.guideHtml(guide, state, () => '', { print });
      assert.ok(page.includes(text));
      assert.equal(page.includes('data-section="assembly"'), !print);
    }
    const { opened } = Q.store.readProjectFile(JSON.parse(Q.store.exportProjectFile(state)));
    const view = Q.layout.view(opened.tree, opened.shapes);
    assert.deepEqual(build({ ...opened, ...opened.tree, ...view }), plan);
  });

  test('assembly: continuous sashing uses two joined 40½″ strips on 40″ fabric and marks the upright positions', () => {
    const state = sash(sampler(), false), { grid } = build(state), text = html(state);
    assert.deepEqual([grid.sashing.uprights, grid.sashing.strips, grid.sashing.cornerstones], [6, 2, 0]);
    assert.equal(grid.rows[1].items.length, 1);
    assert.ok(text.includes('40½″ length exceeds the 40″ fabric width') && text.includes('Join pieces end to end'));
    assert.ok(text.includes('Mark the upright strip positions') && !text.includes('cornerstone'));
    const cream = Q.cuttingPage.build(state).fabrics.find((f) => f.name === 'Cream');
    const strip = cream.rows.find((r) => r.recipe.cutW === 40.5 && r.recipe.cutH === 2.5);
    assert.deepEqual([strip.count, strip.join.pieces, strip.join.endPiece], [2, 2, 20.5]);
    const wider = { ...state, quilt: { ...state.quilt, fabricWidth: 42 } };
    assert.ok(!html(wider).includes('Join pieces end to end'));
  });

  test('assembly: each saved copy uses its own mirror and turn, including plain block fabric overrides', () => {
    const state = linked((file) => {
      const grid = file.layout.centre.grids[0];
      grid.plainFabric = 'fab_cream';
      grid.cells[0].copy = { flipX: -1, flipY: 1, rotation: 90 };
      grid.cells[1] = { plain: { id: 'plain1', fabricId: 'fab_navy' } };
      grid.cells[2].copy = { flipX: 1, flipY: -1, rotation: 270 };
      grid.cells[3].copy = { flipX: -1, flipY: -1, rotation: 90 };
      grid.cells[4] = { plain: { id: 'plain2' } };
    });
    const { grid } = build(state), text = html(state);
    assert.deepEqual(grid.counts.map((c) => [c.count, c.mirrored]), [[10, 2], [1, 0], [1, 0]]);
    assert.ok(text.includes('mirror left to right, then turn 90° clockwise'));
    assert.ok(text.includes('mirror top to bottom, then turn 270° clockwise'));
    assert.ok(text.includes('turn 270° clockwise) → Plain block in Cream'));
    assert.ok(text.includes('Plain block in Navy'));
  });

  test('assembly: ⅜″ seams, named slots and layered mitred borders use the actual rectangular layout', () => {
    const base = add(linked(), Q.borders.addSashing, { width: 1, fabricId: 'fab_cream', cornerstones: false });
    const layers = border(border(base, { width: 2.5 }), { width: 1.5, mitred: true, diagonalJoin: true });
    const file = JSON.parse(Q.store.exportProjectFile(layers));
    file.quilt.seamAllowance = 0.375;
    file.layout.centre.grids[0].sashing.own['u:r0:c1'].fabricId = 'fab_navy';
    file.layout.borders[1].own.top.fabricId = 'fab_cream';
    const state = fx.viewFile(file), plan = build(state);
    assert.deepEqual([plan.centre, ...plan.borders.map((b) => b.outer)].map(dimensions),
      [[29.75, 39.75], [34.75, 44.75], [37.75, 47.75]]);
    assert.deepEqual(plan.grid.rows[0].items.map((i) => i.name), ['Nine Patch', 'Cream', 'Nine Patch', 'Navy', 'Nine Patch']);
    assert.deepEqual(plan.borders[1].sides, ['Navy', 'Navy', 'Cream', 'Navy']);
    const text = html(state);
    assert.ok(text.includes('⅜″ seams') && text.includes('Top in Cream') && text.includes('diagonal joins'));
    assert.ok(text.includes('45° mitres') && text.indexOf('Border 1') < text.indexOf('Border 2'));
  });

  test('assembly: disambiguate duplicate names in definition order and escape block and fabric names', () => {
    const state = sampler();
    state.blocks[1].name = state.blocks[4].name = 'A <b>&';
    state.fabrics.find((f) => f.name === 'Navy').name = '<ink>';
    const text = html(add(state, Q.borders.addBorder, { width: 2, fabricId: cloth(state, '<ink>') }));
    assert.ok(text.includes('A &lt;b&gt;&amp; (#2)') && text.includes('A &lt;b&gt;&amp; (#5)'));
    assert.ok(text.includes('&lt;ink&gt;') && !text.includes('<ink>') && !text.includes('A <b>'));
  });

  test('assembly: skip loose-only tops and withhold unsafe rows for incomplete, overlaid, off-grid or on-point layouts', () => {
    const loose = fx.v2(fx.ninePatch(12));
    assert.equal(build(loose), null);
    assert.equal(html(loose), '');
    const pointed = fx.applied(loose, Q.blocks.repeat(loose, loose.order, {
      name: 'Nine Patch', across: 2, down: 2, setting: 'onPoint', triangleFabricId: 'teal',
    }, Q.store.uid));
    const full = linked();
    const freed = fx.applied(full, Q.blocks.unlink(full, full.pieces.filter((p) => !p.origin.cell).map((p) => p.id)));
    const irregular = sampler();
    irregular.layout.centre.grids[0].left += 1;
    for (const state of [freed, pointed, irregular,
      linked((file) => { file.layout.centre.width += 1; }),
      linked((file) => { file.layout.centre.grids[0].cells[0] = {}; }),
      linked((file) => { file.blocks[0].parts.pop(); }),
      linked((file) => { file.blocks[0].parts[1].x = file.blocks[0].parts[0].x; })]) {
      assert.equal(build(state).grid, null);
      assert.ok(build(state).note && !html(state).includes('as-rows'));
    }
    const framed = border(freed);
    assert.ok(html(framed).includes('Border 1') && !html(framed).includes('Prepare the blocks'));
  });
})();
