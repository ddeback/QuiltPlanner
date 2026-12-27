/* Read the same linked sampler and cutting guide used in the editor. */
(function () {
  'use strict';

  const { build } = Q.assemblyPlan;
  const { html } = Q.assemblyViews;
  const linked = (edit) => fx.viewFile(JSON.parse(fx.linkedFile(edit)));
  const { sampler, cloth } = fx;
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
  const drawings = (text) => [...text.matchAll(/<svg class="as-diagram" viewBox="([^"]+)"[^>]*>([\s\S]*?)<\/svg>/g)]
    .map(([, box, content]) => ({ box, content, patches: (content.match(/Z/g) || []).length }));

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
    const guide = Q.cuttingPage.build(state), text = html(state, guide);
    for (const part of ['Press seams toward the sashing strips', 'Pin each cornerstone intersection', 'Mustard cornerstone',
      '4″ finished · Butted corners', 'Navy', 'left and right strips first', '48½″ × 40½″ unfinished', '48″ × 48″ finished'])
      assert.ok(text.includes(part), part);
    const sides = text.indexOf('1. B2 · left and right · 40½″ × 4½″ each');
    const ends = text.indexOf('2. B1 · top and bottom · 48½″ × 4½″ each');
    assert.ok(sides > 0 && ends > sides);
    assert.ok(text.slice(sides, ends).includes('Measure down the centre before trimming'));
    assert.ok(text.slice(ends).includes('With the sides attached, measure across the centre before trimming'));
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
    assert.equal(drawings(text)[1].patches, 1);
    assert.ok(text.includes('40½″ length exceeds the 40″ fabric width') && text.includes('Join pieces end to end'));
    assert.ok(text.includes('Mark the upright strip positions') && !text.includes('cornerstone'));
    const cream = Q.cuttingPage.build(state).fabrics.find((f) => f.name === 'Cream');
    const strip = cream.rows.find((r) => r.recipe.cutW === 40.5 && r.recipe.cutH === 2.5);
    assert.deepEqual([strip.count, strip.join.pieces, strip.join.endPiece], [2, 2, 20.5]);
    const wider = { ...state, quilt: { ...state.quilt, fabricWidth: 42 } };
    assert.ok(!html(wider).includes('Join pieces end to end'));
  });

  test('assembly: only the sashing rows actually pieced from shorter cuts get joining instructions', () => {
    const file = JSON.parse(Q.store.exportProjectFile(sash(sampler(), false)));
    file.fabrics.push({ id: 'birds', name: 'Birds', kind: 'image', directional: true, widthIn: 6,
      imgW: 1, imgH: 1, dataUrl: 'data:image/png;base64,AAAA' });
    const { own } = file.layout.centre.grids[0].sashing;
    for (const key of ['a:r0', 'a:r1']) Object.assign(own[key], { fabricId: 'birds', fill: { rotation: 90 } });
    const along = fx.viewFile(file);
    const guide = Q.cuttingPage.build(along);
    const [strip] = guide.fabrics.find((f) => f.fabricId === 'birds').rows;
    assert.deepEqual([strip.recipe.cutW, strip.recipe.cutH, strip.join], [2.5, 40.5, null]);
    assert.ok(!html(along, guide).includes('Join pieces end to end'));
    assert.ok(!html(along).includes('Join pieces end to end'));

    file.quilt.fabricWidth = 42;
    file.fabrics.push({ ...fx.fabric('Print', 'fq'), boughtAs: 'fatQuarter' });
    own['a:r1'].fabricId = 'fq';
    const mixed = fx.viewFile(file), cuts = Q.cuttingPage.build(mixed);
    const quarter = cuts.fabrics.find((f) => f.fabricId === 'fq');
    assert.equal(quarter.rows[0].join.pieces, 3);
    assert.deepEqual(build(mixed, cuts).grid.sashing.joins.map((j) => [j.labels, j.ref]), [[['Sashing 2'], quarter.letter + '1']]);
    for (const print of [false, true]) {
      const page = Q.cuttingPage.guideHtml(cuts, mixed, () => '', { print });
      assert.ok(page.includes('Sashing 2 · ' + quarter.letter + '1') && page.includes('40½″ length exceeds the 20″ fabric width'));
      assert.ok(page.includes('Join pieces end to end'));
    }
    assert.ok(html(mixed).includes('40½″ length exceeds the 20″ fabric width'));
  });

  test('assembly: a single block column has full-width sashing even with cornerstones enabled', () => {
    const block = Q.blockLibrary.stateOf(fx.sampleBlocks().find((b) => b.slug === 'sawtooth-star'));
    const column = fx.applyBlockEdit(block, Q.blocks.changeBlocks(block, block.layout.centre.grids[0].id,
      { across: 1, down: 3 }, Q.store.uid));
    const state = add(column, Q.borders.addSashing, { width: 2, cornerstones: true, fabricId: cloth(column, 'Cream') });
    assert.equal(build(state).grid.sashing.cornerstones, 0);
    assert.ok(html(state).includes('Use one continuous strip'));
  });

  test('assembly: all 175 centre patches sit beside their row text and omit the four sampler borders', () => {
    const state = border(sash(sampler(), true)), guide = Q.cuttingPage.build(state);
    for (const print of [false, true]) {
      const page = Q.cuttingPage.guideHtml(guide, state, () => '', { print });
      const rows = page.split('<ul class="as-rows"')[1].split('</ul>')[0].split('<li>').slice(1);
      const pictures = rows.map((row) => drawings(row)[0]);
      assert.deepEqual(pictures.map((p) => p.box), ['4 4 40 12', '4 16 40 2', '4 18 40 12', '4 30 40 2', '4 32 40 12']);
      assert.equal(pictures.reduce((n, p) => n + p.patches, 0), 175);
      assert.ok(rows[2].includes('Card Trick') && pictures[2].content.includes('fill="#c8664a"'));
      assert.ok(pictures[1].content.includes('fill="#d9a441" d="M16 16L18 16L18 18L16 18ZM30 16L32 16L32 18L30 18Z"'));
      assert.ok(pictures[0].content.includes('M18 4L18 16L16 16L16 4Z'), 'first upright strip');
    }
  });

  test('assembly: Tumbling Cubes shows a full 60-patch block plus three rows and honors an individual turn and mirror', () => {
    const state = Q.squareCubes.example(Q.squareCubes.blocks()[0]);
    const text = html(state), pictures = drawings(text);
    assert.ok(text.includes('Keep all 9 blocks facing this way'));
    assert.deepEqual(pictures.map((p) => p.box), ['0 0 12 12', '0 0 36 12', '0 12 36 12', '0 24 36 12']);
    assert.deepEqual(pictures.map((p) => p.patches), [60, 180, 180, 180]);
    assert.ok(pictures[0].content.includes('fill="#22344f" d="M0 0L2 0L0 2Z'), 'top-left navy triangle');
    const file = JSON.parse(Q.store.exportProjectFile(state));
    file.layout.centre.grids[0].cells[0].copy = { rotation: 90, flipX: -1, flipY: 1 };
    const changed = html(fx.viewFile(file)), rows = drawings(changed);
    assert.ok(!changed.includes('Keep all 9 blocks facing this way'));
    assert.ok(changed.includes('mirror left to right, then turn 90° clockwise'));
    assert.ok(rows[0].content.includes('fill="#22344f" d="M12 12L12 10L10 12Z'), 'transformed to lower right');
    assert.deepEqual(rows.slice(1), pictures.slice(2));
  });

  test('assembly: fabric prints use one quilt picture under the row outlines, which remain if the picture is missing', () => {
    const state = border(sash(sampler(), true));
    state.fabrics = state.fabrics.map((f) => f.name === 'Mustard'
      ? { ...f, kind: 'image', widthIn: 4, imgW: 24, imgH: 24, dataUrl: 'data:image/png;base64,AAAA' } : f);
    const guide = Q.cuttingPage.build(state);
    for (const print of [false, true]) {
      const picture = 'blob:quilt-48';
      const page = Q.cuttingPage.guideHtml(guide, state, () => '', { print, picture });
      const layers = drawings(page).map(({ content }) => content.includes('href="blob:quilt-48"'));
      assert.deepEqual(layers, [false, true, true, true, false]);
      assert.ok(!page.includes('base64,AAAA'));
    }
    const band = drawings(html(state, guide))[1];
    assert.equal(band.patches, 5);
    assert.ok(band.content.includes('fill="none"') && !band.content.includes('href='));
  });

  test('assembly: resizing the 48″ sampler to 51″ preserves all rows despite four-place patch positions', () => {
    const framed = fx.framedSampler(true);
    const state = fx.viewFile(JSON.parse(Q.store.exportProjectFile(framed)));
    const resized = add(state, Q.resizeDesign.resize, 51);
    const { grid } = build(resized);
    assert.deepEqual(grid.rows.map((r) => r.label), ['Row 1', 'Sashing 1', 'Row 2', 'Sashing 2', 'Row 3']);
    assert.deepEqual(dimensions(grid.block), [13.25, 13.25]);
    assert.ok(html(resized).includes('as-rows'));
    const guide = Q.cuttingPage.build(resized);
    // Two corner squares each lose 1/16″ when trimmed. Both the complete
    // row and the shorter column must agree with their neighbours afterward.
    const warnings = guide.checks.filter(c => c.kind === 'edgeFit').map(c => c.text);
    for (const [raw, target] of [['51⅝″', '51½″'], ['13⅜″', '13¼″']]) {
      assert.ok(warnings.some(text => text.includes('Before trimming') && text.includes('trim targets') &&
        text.includes(raw) && text.includes(target)), warnings.join('\n'));
    }
    assert.ok(!Q.productionCuts.analyze(resized).mismatch);
    for (const print of [false, true]) {
      const page = Q.cuttingPage.guideHtml(guide, resized, () => '', { print });
      assert.ok(page.includes('trim to 3 11/16″ before sewing'));
      assert.ok(page.includes('square up to 3 11/16″'));
    }

    // A real gap around the centre square is still too large for a 9″ block.
    const gap = linked((file) => { file.blocks[0].parts[4].scale = 0.99975; });
    assert.equal(build(gap).grid, null);
  });

  test('assembly: mixed cells tolerate floating-point noise but require equal block sizes', () => {
    const state = sash(sampler(), true);
    const other = state.blocks.find((b) => b.id !== state.layout.centre.grids[0].block);
    other.width = 12.000000000000002;
    assert.ok(build(state).grid);
    other.width = 12.00001;
    assert.equal(build(state).grid, null);
  });

  test('assembly: the rounded positions of 144 squares do not add up to a missing patch', () => {
    const state = add(fx.patchwork(3), Q.resizeDesign.resize, 64.5);
    const [block] = state.blocks;
    assert.ok(Q.quiltChecks.coverage({ pieces: block.parts, shapes: state.shapes }, block.width, block.height).minimumGap > 0.01);
    assert.equal(build(state).grid.rows.length, 3);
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
    const text = html(state, Q.cuttingPage.build(state));
    assert.ok(text.includes('⅜″ seams') && text.includes('Top in Cream') && text.includes('diagonal joins'));
    assert.ok(text.includes('45° mitres') && text.indexOf('Border 1') < text.indexOf('Border 2'));
    assert.ok(text.includes('A3 · left and right · 39¾″ × 3¼″ each'));
    const mitres = text.slice(text.indexOf('Border 2'));
    assert.ok(mitres.includes('Centre the extra-long strips on all four edges.'));
    assert.ok(mitres.includes('A1 · left and right · 50″ × 2¼″ each'));
    assert.ok(mitres.includes('B1 · top · 40″ × 2¼″ / A2 · bottom · 40″ × 2¼″'));
    assert.ok(!mitres.includes('left and right strips first'));
  });

  function directionalBorder(mitred, angles, width = 16, height = 24, borderWidth = 2) {
    const cloth = { id: 'birds', name: 'Birds', kind: 'image', directional: true, imgW: 1, imgH: 1,
      widthIn: 8, dataUrl: QTestStore.PNG };
    const centre = fx.shape('rectangle', { w: width, h: height });
    const base = fx.v2(fx.state({ quilt: { width, height }, fabrics: [fx.fabric('Ink', 'ink'), cloth],
      shapes: [centre], pieces: [fx.at(centre, 0, 0, { fabricId: 'ink' })] }));
    const framed = add(base, Q.borders.addBorder, { width: borderWidth, fabricId: cloth.id, mitred });
    const file = JSON.parse(Q.store.exportProjectFile(framed));
    for (const [side, rotation] of Object.entries(angles)) file.layout.borders[0].own[side].fill = { rotation };
    return fx.viewFile(file);
  }

  test.each('assembly: an angled print needs a shaped piece cut from the blank', [
    { label: 'butted', mitred: false, blank: [19.125, 12.5], rotation: 30, raw: 20.5 },
    { label: 'mitred', mitred: true, blank: [18.375, 11.625], rotation: 210, raw: 20 + (1 + Math.SQRT2) / 2 },
  ], ({ mitred, blank, rotation, raw }) => {
    const state = directionalBorder(mitred, { top: 30 });
    const guide = Q.cuttingPage.build(state);
    const top = guide.assembly.borders[0].cuts[2];
    assert.deepEqual([top.stock.w, top.stock.h], blank);
    assert.deepEqual(top.target, { w: 20, h: 2 });
    assert.near(top.width, raw);
    assert.near(top.height, 2.5);
    assert.equal(top.rotation, rotation);
    assert.equal(top.template.key, guide.fabrics[1].rows.find(r => r.recipe.kind === 'template').recipe.key);
    assert.ok(html(state).includes('top template'));
    for (const print of [false, true]) {
      const page = document.createElement('div');
      page.innerHTML = Q.cuttingPage.guideHtml(guide, state, () => '', { print });
      const words = page.querySelector('.as-border').textContent;
      assert.ok(words.includes(top.ref + ' · top template') && words.includes('Add ¼″ on every edge'));
      assert.ok(words.includes(mitred ? '16″ inner edge, 20″ outer edge and 2″ depth' : 'template rectangle, raw 20½″ × 2½″'));
      assert.ok(!words.includes('top · 19⅛″ × 12½″') && !words.includes('extra-long strips on all four edges'));
      assert.equal(words.includes('Centre the extra-long strips on the remaining edges.'), mitred);
      assert.ok(words.includes('20″ × 28″ finished'));
    }
  });

  test.each('assembly: a printed border uses the direction cue on its template', [
    { label: 'room for an arrow', width: 2, height: 4, depth: 2, arrow: true },
    { label: 'no room for an arrow', width: 5.5, height: 5.5, depth: 0.5, arrow: false },
  ], ({ width, height, depth, arrow }) => {
    const state = directionalBorder(false, { top: 30 }, width, height, depth);
    const guide = Q.cuttingPage.build(state), top = guide.assembly.borders[0].cuts[2];
    assert.ok(top.template.printed);
    const entry = Q.cuttingPage.templates(guide, state).find(t => t.key === top.template.key);
    assert.equal(!entry.grain.none, arrow);
    for (const print of [false, true]) {
      const page = document.createElement('div');
      page.innerHTML = Q.cuttingPage.guideHtml(guide, state, () => '', { print });
      const words = page.querySelector('.as-border').textContent;
      assert.ok(words.includes('Use the full-size template.') && words.includes('30° clockwise'));
      assert.ok(!words.includes('For the sewing line, draw'));
      assert.equal(words.includes('Align the print arrow'), arrow);
      assert.equal(words.includes('Keep the printed page upright'), !arrow);
    }
  });

  test('assembly: opposite and reversed template placements keep their own face and turn', () => {
    const state = directionalBorder(true, { top: 30, bottom: 30, left: 330, right: 330 });
    const guide = Q.cuttingPage.build(state), cuts = guide.assembly.borders[0].cuts;
    assert.deepEqual(cuts.map(c => c.rotation), [60, 240, 210, 30]);
    assert.near(cuts[0].width, 2.5);
    assert.near(cuts[0].height, 28 + (1 + Math.SQRT2) / 2);
    assert.equal(cuts[2].ref, cuts[3].ref);
    assert.ok(html(state, guide).includes('Match the seam markings on each template piece.'));
    assert.ok(!html(state, guide).includes('extra-long strips'));
    // A reversed template row must retain that direction through allocation.
    const row = guide.fabrics[1].rows.find(r => r.recipe.key === cuts[2].template.key);
    row.reversed = true;
    assert.ok(html(state, { ...guide, assembly: build(state, guide) }).includes('Turn the template over.'));
  });

  test('assembly: mitred strips keep the tails while trimming only the width in print order', () => {
    const centre = fx.shape('square', { size: 27.8125 });
    const fabric = { id: 'B', name: 'Birds', kind: 'image', directional: true, imgW: 1, imgH: 1,
      widthIn: 8, dataUrl: QTestStore.PNG };
    const file = fx.v2File(fx.state({ quilt: { width: 27.8125, height: 27.8125 },
      fabrics: [fx.fabric('Ink', 'A'), fabric], shapes: [centre], pieces: [fx.at(centre, 0, 0, { fabricId: 'A' })] }));
    const own = {};
    for (const side of ['left', 'right', 'top', 'bottom']) {
      own[side] = { id: side };
      file.order.push(side);
    }
    own.left.fill = { rotation: 90 };
    file.layout.borders = [{ width: 2.0625, fabric: 'B', mitred: true, own }];
    const state = fx.viewFile(file), guide = Q.cuttingPage.build(state), { cuts, outer } = guide.assembly.borders[0];
    assert.deepEqual(cuts.map(c => [c.width, c.height]), [[2.5625, 35], [35, 2.5625], [35, 2.5625], [35, 2.5625]]);
    assert.near(27.8125 + 2 * (cuts[0].width - 2 * guide.settings.seam), outer.width);
    assert.deepEqual(guide.finishing.box, { w: 31.9375, h: 31.9375 });
    assert.deepEqual([guide.finishing.backing.standard.panels, guide.finishing.backing.standard.yards], [1, 1.25]);
    const left = state.pieces.find(p => p.id === 'left');
    assert.ok(Q.cuttingPage.cutLine(state, [left]).includes('trim to 2 9/16″ × 35″'));
    for (const print of [false, true]) {
      const page = Q.cuttingPage.guideHtml(guide, state, () => '', { print });
      for (const words of ['cut 2⅝″ × 35″, trim to 2 9/16″ × 35″ before sewing',
        'cut 35″ × 2⅝″, trim to 35″ × 2 9/16″ before sewing', '31 15/16″ × 31 15/16″ finished'])
        assert.ok(page.includes(words), words);
    }
    const { cut, settings, mismatch } = Q.productionCuts.analyze(state);
    assert.ok(!mismatch);
    const rows = cut.rows.map(r => r.recipe.mitredBorder ? { ...r, recipe: { ...r.recipe, trimTo: undefined } } : r);
    const problem = Q.edgeFit.analyze(state, settings, { ...cut, rows }).mismatch;
    assert.ok(problem.text.includes('2⅛″ wide'));
  });

  test('assembly: a temporary join keeps the cutting list block numbers when an unused default drops out', () => {
    const state = sampler(), [first, second] = state.blocks;
    first.name = second.name = 'Star';
    const unused = { ...first, id: 'unused', name: 'Default' };
    state.blocks.unshift(unused);
    const grid = state.layout.centre.grids.find((g) => g.block === first.id);
    grid.block = unused.id;
    grid.cells[0].block = first.id;
    const reopened = fx.viewFile(JSON.parse(Q.store.exportProjectFile(state)));
    const guide = Q.cuttingPage.build(reopened);
    const text = html(reopened, guide);
    assert.ok(text.includes('Star (#2)') && text.includes('Star (#3)') && !text.includes('Star (#1)'));
  });

  test('assembly: disambiguate duplicate names in definition order and escape block and fabric names', () => {
    const state = sampler();
    state.blocks[1].name = state.blocks[4].name = 'A <b>&';
    state.fabrics.find((f) => f.name === 'Navy').name = '<ink>';
    const text = html(add(state, Q.borders.addBorder, { width: 2, fabricId: cloth(state, '<ink>') }));
    assert.ok(text.includes('A &lt;b&gt;&amp; (#2)') && text.includes('A &lt;b&gt;&amp; (#5)'));
    assert.ok(text.includes('&lt;ink&gt;') && !text.includes('<ink>') && !text.includes('A <b>'));
  });

  test('assembly: same-named border sides, strips and cornerstones use the cutting guide letters', () => {
    const file = JSON.parse(Q.store.exportProjectFile(border(sash(sampler(), true))));
    file.fabrics.unshift(fx.fabric('Unused')); // Library positions are not guide letters.
    file.fabrics.push(fx.fabric('Navy', 'more_navy'));
    const layer = file.layout.borders[0], { own } = file.layout.centre.grids[0].sashing;
    layer.own.left.fabricId = 'more_navy';
    own['u:r0:c0'].fabricId = layer.fabric;
    own['u:r0:c1'].fabricId = own['k:r0:c0'].fabricId = 'more_navy';
    const state = fx.viewFile(file), guide = Q.cuttingPage.build(state);
    const plan = build(state, guide);
    assert.deepEqual(plan.borders[0].sides, ['E Navy', 'B Navy', 'B Navy', 'B Navy']);
    for (const print of [false, true]) {
      const page = Q.cuttingPage.guideHtml(guide, state, () => '', { print });
      for (const part of ['Left in E Navy · Right in B Navy · Top in B Navy · Bottom in B Navy',
        'B Navy strip → Sawtooth Star → E Navy strip', 'E Navy cornerstone']) assert.ok(page.includes(part), part);
    }
  });

  test('assembly: adjacent plain blocks in two fabrics named Navy stay separate', () => {
    const state = linked((file) => {
      file.fabrics.push(fx.fabric('Navy', 'more_navy'));
      const grid = file.layout.centre.grids[0];
      grid.plainFabric = 'fab_navy';
      grid.cells[0] = { plain: { id: 'plain1' } };
      grid.cells[1] = { plain: { id: 'plain2', fabricId: 'more_navy' } };
    });
    const guide = Q.cuttingPage.build(state);
    assert.ok(html(state, guide).includes('Plain block in A Navy → Plain block in C Navy'));
    assert.ok(!html(state).includes('2 × Plain block in Navy'));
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

  test('assembly: matching rounded rows still change block, quilt and finishing sizes', () => {
    const repeated = fx.patchwork(5);
    const state = fx.applied(repeated, Q.resizeDesign.resize(repeated, 64.5));
    const guide = Q.cuttingPage.build(state), plan = Q.assemblyPlan.build(state, guide);
    const warning = guide.checks.find((c) => c.kind === 'sizeDrift');
    assert.equal(warning.level, 'warn');
    assert.equal(Q.resizeDesign.preview(repeated, 64.5).edgeFit, warning.text);
    assert.ok(warning.text.includes('68″ unfinished (target 65″)'));
    // 60 × 1⅝″ less 59 joins of ½″ each. A block has 12 squares across.
    assert.equal(plan.grid.block.unfinishedWidth, 14);
    assert.equal(plan.grid.row.unfinishedWidth, 68);
    const quiet = { ...guide, checks: [] };
    assert.equal(Q.assemblyPlan.build(state, quiet).grid.row.unfinishedWidth, 68);
    assert.equal(quiet.assembly.grid.row.unfinishedWidth, 68);
    assert.ok(Q.cuttingPage.guideHtml(quiet, state, () => '').includes('67½″ × 67½″ from listed cuts'));
    assert.equal(plan.centre.unfinishedHeight, 68);
    assert.equal(state.quilt.width, 64.5, 'the cutting guide never changes the design');
    assert.deepEqual(guide.fabrics.map((f) => f.buy.toBuy), [3.75, 2, 2]);
    assert.deepEqual(guide.finishing.box, { w: 67.5, h: 67.5 });
    assert.equal(guide.finishing.batting.w, 75.5);
    assert.equal(guide.finishing.backing.needH, 75.5);
    for (const print of [false, true]) {
      const page = Q.cuttingPage.guideHtml(guide, state, () => '', { print });
      for (const word of ['67½″ × 67½″ from listed cuts', '14″ × 14″ unfinished', '68″ × 14″ unfinished', '68″ × 68″ unfinished'])
        assert.ok(page.includes(word), word);
      assert.ok(!page.includes('Block rows should measure 65″'));
      assert.ok(!page.includes('trim to 1.575″ before sewing'), 'verified untrimmed cuts set the block size');
    }
    const fabricId = guide.fabrics[0].fabricId;
    const bound = { ...state, quilt: { ...state.quilt, fabricWidth: 41, bindingFabricId: fabricId } };
    const boundGuide = Q.cuttingPage.build(bound);
    // Seven joined 41″ strips supply 272″, enough for 64½″ but short of 282″.
    assert.equal(boundGuide.finishing.binding.strips, 8);
    assert.equal(boundGuide.fabrics[0].rows.find((row) => row.binding).strips, 8);
    assert.equal(Q.cuttingPage.neededTextByFabric(bound).get(fabricId), Q.cutPlan.formatYards(boundGuide.fabrics[0].amount.value));
    const aligned = fx.applied(state, Q.resizeDesign.resize(state, 67.5));
    assert.ok(!Q.cuttingPage.build(aligned).checks.some((c) => c.kind === 'sizeDrift'));
  });
})();
