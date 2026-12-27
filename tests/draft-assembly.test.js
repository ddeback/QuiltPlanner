/* Check the sewing sequence and diagrams against the cuts, including printed copies. */
(function () {
  'use strict';

  function corners(type = 'hst', across = 3) {
    const fabrics = [fx.fabric('Navy', 'navy'), fx.fabric('Cream', 'cream')];
    const unit = { type: 'square', rotation: 0, primary: 'navy', secondary: 'cream' };
    const cells = Q.blockDraft.paint(Array(across * across).fill(unit), across, 0, { ...unit, type }, 'four');
    return Q.blockLibrary.stateOf(Q.blockDraft.entry({ name: 'Corners', size: 12, across, cells, fabrics }));
  }

  const instructions = (state) => {
    const sheet = document.createElement('div');
    sheet.innerHTML = Q.assemblyViews.html(state, Q.cuttingPage.build(state));
    return sheet.querySelector('.as-unit-plan');
  };
  const text = (section) => section.textContent.replace(/\s+/g, ' ');
  const strips = (section) => [...section.querySelectorAll('.as-unit-strip')];

  test('draft assembly: four reflected HST corners keep the diagonal, guide letters and opposite pressing on paper', () => {
    const state = corners();
    state.quilt.sewing = { triangles: 'sew', triangleSquares: 'twoAtATime' };
    state.fabrics.unshift(fx.fabric('Unused', 'unused'));
    const guide = Q.cuttingPage.build(state);
    for (const print of [false, true]) {
      const sheet = document.createElement('div');
      sheet.innerHTML = Q.cuttingPage.guideHtml(guide, state, () => '', { print });
      const plan = sheet.querySelector('.as-unit-plan'), words = text(plan);
      for (const phrase of ['5 squares and 4 half-square triangle units', 'two at a time', '4½″ square', 'A Navy · B Cream',
        '12½″ × 4½″ unfinished', '12½″ square unfinished']) assert.ok(words.includes(phrase), phrase);
      assert.deepEqual([...plan.querySelectorAll('li span')].map((s) => s.lastChild.textContent),
        ['Press right →', 'Press left ←', 'Press right →']);
      assert.deepEqual(strips(plan).map((s) => s.getAttribute('aria-label')), [
        'A at upper left, B at lower right · A · A at upper right, B at lower left',
        'A · A · A',
        'A at lower left, B at upper right · A · A at lower right, B at upper left',
      ]);
      assert.deepEqual(strips(plan).map((s) => s.querySelectorAll('path').length), [5, 3, 5]);
    }
  });

  test.each('draft assembly: triangle method and seam change the instructions', [
    { label: 'loose halves', type: 'hst', triangles: 'cut', seam: 0.125, step: 'along their long edges', unit: '4¼″', block: '12¼″' },
    { label: 'trimmed halves', type: 'hst', triangles: 'sewAndTrim', seam: 0.375, step: 'eight at a time', unit: '4¾″', block: '12¾″' },
    { label: 'loose quarters', type: 'qst', triangles: 'cut', seam: 0.5, step: 'along their short edges', unit: '5″', block: '13″' },
    { label: 'sewn hourglasses', type: 'qst', triangles: 'sew', seam: 0.375, step: 'hourglasses two at a time', unit: '4¾″', block: '12¾″' },
  ], ({ type, triangles, seam, step, unit, block }) => {
    const state = corners(type);
    state.quilt.sewing = { triangles, triangleSquares: 'eightAtATime' };
    state.quilt.seamAllowance = seam;
    const plan = instructions(state), words = text(plan);
    assert.ok(words.includes(step));
    assert.equal(words.includes('Sew first'), triangles !== 'cut');
    assert.ok(words.includes((triangles === 'sewAndTrim' ? 'Trim each unit to ' : 'Check each unit measures ') + unit));
    assert.ok(words.includes(block + ' × ' + unit + ' unfinished'));
    if (type === 'qst') {
      assert.ok(words.includes((seam === 0.5 ? '2½″' : '2⅜″') + ' from each edge'));
      assert.ok(strips(plan)[0].getAttribute('aria-label').startsWith('A at top and bottom, B on both sides'));
    }
  });

  test('draft assembly: Tumbling Cubes has one six-row chart for nine repeats, separate from the quilt rows', () => {
    const state = Q.squareCubes.example(Q.squareCubes.blocks()[0]);
    const plan = instructions(state), rows = strips(plan);
    assert.equal(plan.parentElement.querySelectorAll('.as-unit-plan').length, 1);
    assert.ok(text(plan).includes('9 blocks') && text(plan).includes('12 squares and 24 half-square triangle units'));
    assert.ok(text(plan).includes('12½″ × 2½″ unfinished'));
    assert.deepEqual(rows.map((row) => row.querySelectorAll('path').length), [12, 12, 6, 12, 12, 6]);
    assert.equal(rows[2].getAttribute('aria-label'), 'B · C · B · C · B · C');
    assert.equal(rows[5].getAttribute('aria-label'), 'C · B · C · B · C · B');
    assert.equal(plan.parentElement.querySelectorAll('.as-rows li').length, 3);
  });

  test('draft assembly: resizing preserves authored rows and uses measured units for checkpoints', () => {
    const resize = (state, side) => {
      const next = Q.editCore.preview(state, Q.resizeDesign.resize(state, side));
      return fx.viewFile(JSON.parse(Q.store.exportProjectFile(next)));
    };
    const state = corners('hst', 2);
    const chart = (plan) => strips(plan).map((s) => s.getAttribute('aria-label'));
    const before = chart(instructions(state));
    const scaled = resize(state, 10.123), plan = instructions(scaled);
    assert.deepEqual(chart(plan), before);
    assert.ok(text(plan).includes('Trim each unit to 5.5615″ square'));
    assert.ok(text(plan).includes('10.623″ × 5.5615″ unfinished'));
    const snapped = instructions(resize(scaled, 10.001));
    assert.deepEqual(chart(snapped), before);
    assert.ok(text(snapped).includes('test block') && !text(snapped).includes('5.5005″'));
    const squares = instructions(resize(corners('square', 2), 10.123));
    assert.ok(text(squares).includes('10¾″ × 5⅝″ unfinished'));
    assert.ok(text(squares).includes('10¾″ square unfinished'));
  });

  test('draft assembly: a 7.5625″ hourglass variation keeps both rows when enlarged to 100″', () => {
    const resize = (state, width) => Q.editCore.preview(state, Q.resizeDesign.resize(state, width));
    const small = resize(corners('qst', 2), 7.5625);
    const current = Q.blockDraft.read(small.blocks[0], small.shapes);
    const variation = Q.blockDraft.entry({ ...current, name: 'Variation', fabrics: small.fabrics }, current);
    const [saved] = Q.blockLibrary.fromFile(Q.blockLibrary.toFile(variation));
    const large = resize(Q.blockLibrary.stateOf(saved), 100);
    const reopened = fx.viewFile(JSON.parse(Q.store.exportProjectFile(large)));
    for (const state of [large, reopened]) {
      assert.deepEqual(Q.blockDraft.read(state.blocks[0], state.shapes), { ...current, size: 100 });
      const plan = instructions(state);
      assert.ok(plan, 'The enlarged variation needs an assembly chart');
      assert.equal(strips(plan).length, 2);
      assert.ok(text(plan).includes('100½″ × 50½″ unfinished'));
    }
  });

  test('draft assembly: inconsistent saved unit references never supply instructions', () => {
    const state = corners('qst', 2);
    state.blocks[0].construction.units[0].partIds.reverse();
    assert.equal(instructions(state), null);
  });

  test('draft assembly: skip a single square, a freeform block and an incomplete quilt', () => {
    assert.equal(instructions(corners('square', 1)), null);
    const cabin = fx.sampleBlocks().find((b) => b.slug === 'log-cabin');
    assert.equal(instructions(Q.blockLibrary.stateOf(cabin)), null);
    const state = corners();
    const edit = Q.quiltEdits.removePieces(state, [state.pieces[0].id]);
    assert.equal(instructions(fx.applyBlockEdit(state, edit)), null);
  });
})();
