/* Check the rendered ruler measurements, including column order, against
 * quarter-inch reference sizes and the guide's chosen trim allowances. */
(function () {
  'use strict';

  const { chartHtml, quiltSizes } = Q.cuttingCharts;
  const F = Q.cutPlan.formatInches;
  function chart(unit, method, options = {}) {
    const box = document.createElement('div');
    box.innerHTML = chartHtml({ unit, method, seam: 0.25, ...options });
    return box;
  }
  const cells = (table) => [...table.querySelectorAll('tbody tr')].map((row) => [...row.cells].map((c) => c.textContent));

  // Four at a time, Baird technique 3, Chart 1. Oversizing adds ¼″ to the ruler cut.
  const four = [2.625, 3.375, 4.125, 4.75, 5.5, 6.25, 6.875, 7.625, 8.375, 9, 9.75, 10.5, 11.125, 11.875, 12.625];
  test.each('charts: standard and oversized HSTs from 1″ to 8″ finished', [
    { label: 'one at a time', method: 'oneAtATime', cuts: (f) => [f + 0.5, f + 0.75] },
    { label: 'two at a time', method: 'twoAtATime', cuts: (f) => [f + 0.875, f + 1] },
    { label: 'four at a time', method: 'fourAtATime', cuts: (_, i) => [four[i], four[i] + 0.25] },
    { label: 'eight at a time', method: 'eightAtATime', cuts: (f) => [2 * f + 1.75, 2 * f + 2] },
  ], ({ method, cuts }) => {
    const box = chart('triangleSquares', method);
    assert.deepEqual(cells(box), four.map((_, i) => {
      const side = 1 + i / 2;
      return [side, ...cuts(side, i), side + 0.5].map(F);
    }));
    if (method === 'fourAtATime') assert.ok(box.textContent.includes('bias edges'));
  });

  test('charts: hourglass starting squares, unfinished size and center through 12″', () => {
    const rows = cells(chart('hourglasses'));
    assert.equal(rows.length, 23);
    rows.forEach((row, i) => {
      const f = 1 + i / 2;
      assert.deepEqual(row, [f, f + 1.25, f + 1.5, f + 0.5, f / 2 + 0.25].map(F));
    });
  });

  test.each('charts: goose width first, sky squares, trim and stitch-and-flip rectangle', [
    { label: 'standard', oversize: false, gooseExtra: 1.25, skyExtra: 0.875 },
    { label: 'oversized', oversize: true, gooseExtra: 1.5, skyExtra: 1 },
  ], ({ oversize, gooseExtra, skyExtra }) => {
    const size = (w, h) => F(w) + ' × ' + F(h);
    const rows = cells(chart('geese', 'fourAtATime', { oversize }));
    assert.equal(rows.length, 19);
    rows.forEach((row, i) => {
      const h = 0.5 + i / 4, w = h * 2;
      assert.deepEqual(row, [size(w, h), F(w + gooseExtra), F(h + skyExtra), size(w + 0.5, h + 0.5)]);
    });
    const flip = chart('geese', 'stitchAndFlip', { oversize });
    assert.ok(flip.textContent.includes('2 sky squares') && !flip.textContent.includes('Oversized'));
    const singles = cells(flip);
    assert.equal(singles.length, 23);
    singles.forEach((row, i) => {
      const w = i < 19 ? 1 + i / 2 : i - 8, h = w / 2, rectangle = size(w + 0.5, h + 0.5);
      assert.deepEqual(row, [size(w, h), rectangle, F(h + 0.5), rectangle]);
    });
  });

  test.each('charts: on-point corner and side cuts follow the laid triangles',
    fx.seams.map((seam) => ({ label: F(seam) + ' seam', seam })), ({ seam }) => {
      const rows = cells(chart('setting', null, { seam }));
      assert.equal(rows.length, 25);
      rows.forEach((row, i) => {
        const w = i < 12 ? 1.5 + i / 2 : i - 4;
        const { triangles } = Q.blockMath.onPointLaying({ w }, { across: 2, down: 2 });
        const cut = (type) => {
          const { size } = triangles.find((t) => t.kind.type === type);
          // Preserve the true diagonal, add the seam projection and allow
          // at least 1/16″ to trim before rounding up to a quarter inch.
          const extra = type === 'hst' ? 2 + Math.SQRT2 : 2 * (1 + Math.SQRT2);
          return Math.ceil(4 * (size + extra * seam + 1 / 16)) / 4;
        };
        assert.deepEqual(row, [w, cut('hst'), cut('qst')].map(F));
      });
      if (seam === 0.25) assert.deepEqual(rows[14], ['10″', '8″', '15½″']);
    });

  test('charts: selected seam recalculates the starting cuts and the target', () => {
    const box = chart('triangleSquares', 'twoAtATime', { seam: 0.375 });
    assert.deepEqual(cells(box)[6], ['4″', '5⅜″', '5½″', '4¾″']);
    assert.ok(box.querySelector('h3').textContent.includes('⅜″ seam'));
  });

  test.each('charts: highlight finished sizes without changing the quilt', [
    { label: 'churn-dash', unit: 'triangleSquares', method: 'twoAtATime', size: '4″' },
    { label: 'sawtooth-star', unit: 'geese', method: 'fourAtATime', size: '6″ × 3″' },
    { label: 'ohio-star', unit: 'hourglasses', method: null, size: '4″' },
    { label: 'nine-patch', unit: 'triangleSquares', method: 'fourAtATime', size: null },
  ], ({ label: slug, unit, method, size }) => {
    const state = fx.viewFile(Q.sampleQuiltFiles.files[slug]), before = JSON.stringify(state);
    const box = chart(unit, method, { matches: quiltSizes(state)[unit] });
    assert.deepEqual([...box.querySelectorAll('.chart-match th')].map((th) => th.textContent), size ? [size + '*'] : []);
    assert.ok(box.querySelector('a').href.startsWith('https://www.generations-quilt-patterns.com/'));
    assert.equal(JSON.stringify(state), before);
  });
})();
