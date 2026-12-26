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

  test('draft assembly: skip a single square, a freeform block and an incomplete quilt', () => {
    assert.equal(instructions(corners('square', 1)), null);
    const cabin = Q.blockLibrary.samples().find((b) => b.slug === 'log-cabin');
    assert.equal(instructions(Q.blockLibrary.stateOf(cabin)), null);
    const state = corners();
    const edit = Q.quiltEdits.removePieces(state, [state.pieces[0].id]);
    assert.equal(instructions(fx.applyBlockEdit(state, edit)), null);
  });
})();
