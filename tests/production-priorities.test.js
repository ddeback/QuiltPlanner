/* Production after cell and size edits. The headless checks verify that these examples
 * match the downloadable .quilt files. The unedited matrix lives in sample-production.test.mjs. */
(function () {
  'use strict';

  const { applyBlockEdit: apply } = fx;
  const { uid } = Q.store;
  const grid = (state) => state.layout.centre.grids[0];
  const sampler = () => Q.blockLayouts.framedSampler(fx.sampler(), true);
  const purchases = (guide) => Object.fromEntries(guide.fabrics.map((f) => [f.name, f.buy.toBuy]));
  const unfinished = (size) => [size.unfinishedWidth, size.unfinishedHeight];

  test('production: swapping Churn Dash and Nine Patch moves the row pictures, keeps the cuts and takes one undo', async () => {
    const { state } = Q.store;
    Q.store.importProjectFile(Q.store.exportProjectFile(sampler()));
    try {
      const before = Q.store.exportProjectFile();
      const original = Q.assemblyPlan.build(state).grid.drawing.diagrams;
      const frame = state.pieces.filter((p) => !p.block);
      const cuts = (triangles) => {
        const guide = Q.cuttingPage.build({ ...state, quilt: { ...state.quilt, sewing: { triangles } } });
        return {
          buy: purchases(guide),
          cuts: guide.fabrics.map((f) => f.rows.map((r) => [r.recipe.cutW, r.recipe.cutH, r.cuts, r.strips])),
        };
      };
      const cut = cuts('cut'), sew = cuts('sew');
      assert.deepEqual(cut.buy, { Cream: 1.25, Navy: 1.75, Terracotta: 0.25, Mustard: 0.25 });
      assert.deepEqual(sew.buy, { Cream: 1.25, Navy: 1.875, Terracotta: 0.375, Mustard: 0.375 });
      const change = Q.gridEdits.swap(state, grid(state).id, 0, 7);
      assert.deepEqual(Q.quiltEdits.applyChange(change), { applied: true });
      const { rows, drawing } = Q.assemblyPlan.build(state).grid;
      assert.deepEqual([rows[0].items[0].name, rows[4].items[2].name], ['Nine Patch', 'Churn Dash']);
      assert.deepEqual(drawing.diagrams[0].units[0], original[4].units[2]);
      assert.deepEqual(drawing.diagrams[4].units[2], original[0].units[0]);
      const churn = state.blocks.find((b) => b.name === 'Churn Dash');
      const copies = state.pieces.filter((p) => p.block?.id === churn.id);
      assert.deepEqual([...new Set(copies.map((p) => p.origin.cell))].sort(), [7, 8]);
      assert.deepEqual(state.pieces.filter((p) => !p.block), frame, 'sashing, cornerstones and border');
      assert.deepEqual([state.quilt.width, state.quilt.height, state.pieces.length], [48, 48, 179]);
      assert.deepEqual(cuts('cut'), cut);
      assert.deepEqual(cuts('sew'), sew);
      assert.deepEqual(Q.store.undo(), { applied: true });
      assert.equal(Q.store.exportProjectFile(), before);
      assert.equal(Q.store.canUndo(), false);
    } finally {
      await Q.store.saveNow();
    }
  });

  // Cut allowances for an HST and a quarter-square triangle on an eighth-inch ruler.
  // The finished patch scales with the quilt. Its allowance stays fixed.
  const cases = [
    { label: '12″ blocks, ¼″ seam', scale: 1, seam: 0.25, hst: 0.875, qst: 1.25,
      samplerYards: [1.25, 1.75, 0.25, 0.125], cubeYards: [0.875, 0.75], starYards: [0.75, 0.875] },
    { label: '12″ blocks, ⅜″ seam', scale: 1, seam: 0.375, hst: 1.375, qst: 1.875,
      samplerYards: [1.5, 2, 0.25, 0.25], cubeYards: [1.125, 0.875], starYards: [0.875, 1] },
    { label: '15″ blocks, ⅛″ seam', scale: 1.25, seam: 0.125, hst: 0.5, qst: 0.625,
      samplerYards: [1.75, 2.25, 0.25, 0.25], cubeYards: [0.875, 0.75], starYards: [1.125, 1] },
    { label: '15″ blocks, ½″ seam', scale: 1.25, seam: 0.5, hst: 1.75, qst: 2.5,
      samplerYards: [2.25, 2.875, 0.25, 0.25], cubeYards: [1.625, 1.375], starYards: [1.5, 1.625] },
  ];

  function plan(source, { seam, scale }) {
    const sewn = { ...source, quilt: { ...source.quilt, seamAllowance: seam, sewing: { triangles: 'sew' } } };
    const state = scale === 1 ? sewn : apply(sewn, Q.resizeDesign.resize(sewn, sewn.quilt.width * scale));
    const guide = Q.cuttingPage.build(state), assembly = Q.assemblyPlan.build(state, guide);
    assert.equal(guide.settings.seam, seam);
    assert.ok(assembly.grid, assembly.note);
    const side = 12 * scale + 2 * seam;
    assert.deepEqual(unfinished(assembly.grid.block), [side, side]);
    const top = source.quilt.width * scale + 2 * seam;
    assert.deepEqual(unfinished(assembly.borders.at(-1)?.outer || assembly.centre), [top, top]);
    return { guide, assembly, allocation: Q.cutAllocation.build(state, guide) };
  }

  test.each('production: replacing Card Trick with a second Nine Patch reallocates the sampler cuts', cases, (c) => {
    const state = sampler(), nine = state.blocks.find((b) => b.name === 'Nine Patch');
    const replaced = apply(state, Q.gridEdits.place(state, grid(state).id, 4, nine.id, uid));
    const { assembly, guide, allocation } = plan(replaced, c);
    const { scale, seam, samplerYards: [Cream, Navy, Terracotta, Mustard] } = c;
    const centre = 40 * scale + 2 * seam;
    assert.deepEqual(unfinished(assembly.centre), [centre, centre]);
    assert.equal(assembly.grid.rows[2].items[2].name, 'Nine Patch');
    assert.equal(allocation.count, 179 - 24 + 9);
    const uses = allocation.fabrics.flatMap((f) => f.allocations);
    assert.ok(!uses.some((u) => u.name === 'Card Trick'));
    assert.deepEqual(uses.filter((u) => u.blockId === nine.id).map((u) => u.count), [8, 10]);
    assert.ok(!guide.sewing.groups.some((g) => g.set === 'threeFabricHourglasses'));
    // Only the Log Cabin centre and the four cornerstones still use the accent fabrics.
    for (const [name, count, size] of [['Terracotta', 1, 4], ['Mustard', 4, 2]]) {
      const { rows } = guide.fabrics.find((f) => f.name === name);
      const side = size * scale + 2 * seam;
      assert.deepEqual(rows.map((r) => [r.cuts, r.recipe.cutW, r.recipe.cutH]), [[count, side, side]]);
    }
    assert.deepEqual(purchases(guide), { Cream, Navy, Terracotta, Mustard });
  });

  test.each('production: filling three holes in Tumbling Cubes restores nine upright repeats', cases, (c) => {
    const state = Q.squareCubes.example(Q.squareCubes.blocks()[0]);
    const ids = state.pieces.filter((p) => [0, 4, 8].includes(p.origin.cell)).map((p) => p.id);
    const partial = apply(state, Q.quiltEdits.removePieces(state, ids));
    const filled = apply(partial, Q.gridEdits.fillEmpty(partial, grid(partial).id, state.blocks[0].id, uid));
    const { guide, assembly, allocation } = plan(filled, c);
    const { scale, seam, hst, cubeYards: [Cream, dark] } = c;
    assert.equal(allocation.count, 9 * (24 * 2 + 12));
    assert.deepEqual(assembly.grid.rows.map((r) => r.items.length), [3, 3, 3]);
    assert.ok(assembly.grid.rows.every((r) => r.items.every((item) => !item.turn && !item.mirror)));
    const side = 2 * scale, raw = side + 2 * seam;
    assert.deepEqual(guide.sewing.groups.map((g) => g.fabrics.map((f) => f.name)), [['Cream', 'Denim'], ['Cream', 'Navy']]);
    for (const g of guide.sewing.groups) {
      assert.deepEqual([g.way, g.needed, g.sewings, g.parts.square.cutW, g.trimTo],
        ['twoAtATime', 108, 54, side + hst, [raw, raw]]);
    }
    const plain = guide.fabrics.flatMap((f) => f.rows.filter((r) => !r.sewn).map((r) => [f.name, r.cuts, r.recipe.cutW]));
    assert.deepEqual(plain, [['Denim', 54, raw], ['Navy', 54, raw]]);
    assert.deepEqual(purchases(guide), { Cream, Denim: dark, Navy: dark });
  });

  test.each('production: Sawtooth Star checkerboard needs five batches of four flying geese', cases, (c) => {
    // The sample file is loose patchwork. Use its 12″ repeat from the library for a linked layout.
    const samples = Q.blockLibrary.samples();
    const star = samples.find((e) => e.slug === 'sawtooth-star'), nine = samples.find((e) => e.slug === 'nine-patch');
    const block = Q.blockLibrary.stateOf(star);
    const quilt = apply(block, Q.blocks.changeBlocks(block, grid(block).id, { across: 3, down: 3 }, uid));
    const checked = apply(quilt, Q.gridEdits.checkerboard(quilt, grid(quilt).id, star, nine, uid));
    const { guide, assembly, allocation } = plan(checked, c);
    const { scale, seam, hst, qst, starYards: [Cream, Navy] } = c;
    const a = star.name, b = nine.name;
    assert.deepEqual(assembly.grid.rows.map((r) => r.items.map((item) => item.name)), [[a, b, a], [b, a, b], [a, b, a]]);
    assert.equal(allocation.count, 5 * 17 + 4 * 9);
    assert.equal(guide.sewing.groups.length, 1);
    const [geese] = guide.sewing.groups;
    assert.deepEqual([geese.set, geese.way, geese.needed, geese.sewings], ['geese', 'fourAtATime', 20, 5]);
    assert.deepEqual(geese.trimTo, [6 * scale + 2 * seam, 3 * scale + 2 * seam]);
    const starts = guide.fabrics.flatMap((f) => f.rows.filter((r) => r.sewn).map((r) => [f.name, r.cuts, r.recipe.cutW]));
    assert.deepEqual(starts, [['Cream', 5, 6 * scale + qst], ['Navy', 20, 3 * scale + hst]]);
    assert.deepEqual(purchases(guide), { Cream, Navy });
  });

  const targets = cases.flatMap(({ label, scale, seam }) => [true, false].map((sashed) => ({
    label: label + (sashed ? ', keep sashing' : ', remove sashing'), scale, seam, sashed,
  })));
  test.each('production: frame nine sewn blocks with different side and end strips', targets, ({ scale, seam, sashed }) => {
    const width = 48 * scale, height = 52 * scale;
    const gap = sashed ? 2 * scale : 0, block = 12 * scale, centre = 3 * block + 2 * gap;
    const side = (width - centre) / 2, end = (height - centre) / 2;
    // Resize the source before solving. The solver must preserve the new block size.
    const prepared = (s) => {
      const sized = scale === 1 ? s : apply(s, Q.resizeDesign.resize(s, s.quilt.width * scale));
      return { ...sized, quilt: { ...sized.quilt, seamAllowance: seam } };
    };
    const plain = fx.sampler(), source = prepared(Q.blockLayouts.framedSampler(plain, true));
    const choices = Q.targetSize.options(source, { width, height, keepBlocks: true });
    const spec = choices.find((o) => o.across === 3 && o.down === 3 && o.gap === gap);
    assert.ok(spec, 'exact option for this sashing width');
    assert.deepEqual([spec.width, spec.endWidth], [side, end]);
    const change = Q.targetSize.change(source, spec, {
      borderFabricId: fx.cloth(source, 'Navy'), sashFabricId: fx.cloth(source, 'Cream'),
    }, uid);
    assert.ok(change.ok, change.message);
    const preview = Q.editCore.preview(source, change);
    const file = JSON.parse(Q.store.exportProjectFile(preview)), reopened = fx.viewFile(file);
    assert.ok(!Q.recordChecks.wasRepaired(Q.store.readProjectFile(file).repairs));
    assert.deepEqual(reopened.layout, preview.layout);
    assert.deepEqual([reopened.quilt.width, reopened.quilt.height, reopened.pieces.length], [width, height, sashed ? 179 : 163]);

    const guide = Q.cuttingPage.build(reopened), plan = Q.assemblyPlan.build(reopened, guide);
    const raw = (length) => length + 2 * seam;
    assert.equal(plan.grid.rows.length, sashed ? 5 : 3);
    assert.deepEqual(unfinished(plan.grid.block), [raw(block), raw(block)]);
    assert.deepEqual(unfinished(plan.centre), [raw(centre), raw(centre)]);
    const [border] = plan.borders;
    assert.deepEqual(unfinished(border.outer), [raw(width), raw(height)]);
    const sides = [raw(centre), raw(side)], ends = [raw(width), raw(end)];
    assert.deepEqual(border.cuts.map((cut) => [cut.width, cut.height]), [sides, sides, ends, ends]);
    const html = Q.assemblyViews.html(reopened, guide);
    assert.ok(html.includes('viewBox="' + [side, end, centre, block].join(' ') + '"'), 'first block row starts inside both borders');

    // On a 40″ bolt two 36″ sides need two strips. A 40″ side plus seams
    // needs two halves longer than 20″. At 45–50″ two short extensions
    // share one strip. At 60″ each extension needs its own strip.
    const sideStrips = scale > 1 ? 3 : sashed ? 4 : 2, endStrips = scale > 1 ? 4 : 3;
    const navy = (g) => g.fabrics.find((f) => f.name === 'Navy');
    const unframed = Q.cuttingPage.build(prepared(plain));
    const inches = navy(unframed).amount.usedInches + sideStrips * raw(side) + endStrips * raw(end);
    assert.equal(navy(guide).amount.usedInches, inches);
    // Removing sashing also removes the Cream strips and Mustard cornerstones.
    const unchanged = purchases(sashed ? Q.cuttingPage.build(source) : unframed);
    assert.deepEqual(purchases(guide), { ...unchanged, Navy: Math.ceil(inches * 1.1 / 36 * 8) / 8 });
    assert.deepEqual([guide.finishing.backing.needW, guide.finishing.backing.needH], [width + 8, height + 8]);
  });
})();
