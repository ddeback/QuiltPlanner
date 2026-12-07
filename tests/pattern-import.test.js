/* Q.patternImport.detectGrid and colourName (js/pattern-import.js), on synthetic quilt images
 * drawn on a canvas. */
(function () {
  'use strict';

  const { detectGrid, colourName } = Q.patternImport;

  // detectGrid finds seams from luminance edges, so the test quilts alternate dark and light
  // fabrics (a checkerboard) in a few hues each. None is white, so a white border stands out.
  const DARK = ['#1b2631', '#7b241c', '#154360'];
  const LIGHT = ['#f9e79f', '#d5f5e3', '#fadbd8'];
  const checkerboard = (c, r) => ((c + r) % 2 ? LIGHT : DARK)[(c + 2 * r) % 3];

  // Draw a cols × rows grid of square cells, optionally inside a plain white border.
  function quiltImage(cols, rows, cell, border = 0, colourAt = checkerboard) {
    const w = cols * cell + 2 * border, h = rows * cell + 2 * border;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        ctx.fillStyle = colourAt(c, r);
        ctx.fillRect(border + c * cell, border + r * cell, cell, cell);
      }
    }
    return { data: ctx.getImageData(0, 0, w, h).data, w, h };
  }

  function detect(cols, rows, cell, border) {
    const img = quiltImage(cols, rows, cell, border);
    return detectGrid(img.data, img.w, img.h);
  }

  test('detectGrid: 4 × 4 grid with no border', () => {
    const g = detect(4, 4, 40, 0);
    assert.equal(g.cols, 4, 'cols');
    assert.equal(g.rows, 4, 'rows');
    assert.deepEqual(g.crop, { x: 0, y: 0, w: 160, h: 160 });
  });

  test('detectGrid: 6 × 3 grid with no border', () => {
    const g = detect(6, 3, 30, 0);
    assert.equal(g.cols, 6, 'cols');
    assert.equal(g.rows, 3, 'rows');
    assert.deepEqual(g.crop, { x: 0, y: 0, w: 180, h: 90 });
  });

  test('detectGrid: a plain white border is trimmed off', () => {
    const g = detect(4, 4, 40, 20);
    assert.deepEqual(g.crop, { x: 20, y: 20, w: 160, h: 160 });
    assert.equal(g.cols, 4, 'cols');
    assert.equal(g.rows, 4, 'rows');
  });

  test('detectGrid: 6 × 3 grid inside a white border', () => {
    const g = detect(6, 3, 30, 15);
    assert.deepEqual(g.crop, { x: 15, y: 15, w: 180, h: 90 });
    assert.equal(g.cols, 6, 'cols');
    assert.equal(g.rows, 3, 'rows');
  });

  // KNOWN LIMITATION (app behaviour, not fixed here): detectGrid measures seams by luminance edges
  // and scores each candidate grid against the strongest lines. When a few seams are strong and
  // the rest nearly invisible, it settles on the strong ones. Here four of the five colours share
  // a luminance of about 90-96 and only the yellow stands out, so a 6 × 3 quilt that is plain to
  // the eye comes back as a coarser grid. (An evenly weak red/green checkerboard is found fine.)
  // If detectGrid learns to see colour edges, flip this to expect 6 × 3.
  test('detectGrid: misses most seams when only one colour differs in luminance (known limitation)', () => {
    const fiveColours = ['#c0392b', '#2471a3', '#f1c40f', '#1e8449', '#7d3c98'];
    const img = quiltImage(6, 3, 30, 0, (c, r) => fiveColours[(c + 2 * r) % 5]);
    const g = detectGrid(img.data, img.w, img.h);
    assert.ok(!(g.cols === 6 && g.rows === 3), `found ${g.cols} × ${g.rows}`);
    assert.equal(g.cols, 2, 'cols');
  });

  test('detectGrid: an evenly low-contrast red/green checkerboard is still found', () => {
    const img = quiltImage(6, 3, 30, 0, (c, r) => ((c + r) % 2 ? '#1e8449' : '#c0392b'));
    const g = detectGrid(img.data, img.w, img.h);
    assert.equal(g.cols, 6, 'cols');
    assert.equal(g.rows, 3, 'rows');
  });

  test('colourName: neutrals', () => {
    assert.equal(colourName([255, 255, 255]), 'White');
    assert.equal(colourName([0, 0, 0]), 'Black');
    assert.equal(colourName([128, 128, 128]), 'Grey');
    assert.equal(colourName([210, 210, 210]), 'Light grey');
    assert.equal(colourName([60, 60, 60]), 'Dark grey');
  });

  test('colourName: clear hues', () => {
    assert.equal(colourName([255, 0, 0]), 'Red');
    assert.equal(colourName([255, 165, 0]), 'Orange');
    assert.equal(colourName([255, 255, 0]), 'Yellow');
    assert.equal(colourName([0, 200, 0]), 'Green');
    assert.equal(colourName([0, 0, 255]), 'Blue');
    assert.equal(colourName([102, 51, 153]), 'Purple');
  });

  // Hue bands are Purple 255–290° and Pink 290–340°, so CSS purple (#800080, hue 300°) reads as pink.
  test('colourName: magenta-purples fall in the pink band', () => {
    assert.equal(colourName([128, 0, 128]), 'Dark pink');
  });

  test('colourName: shade words (navy, brown, dark, light)', () => {
    assert.equal(colourName([0, 0, 128]), 'Navy');
    assert.equal(colourName([139, 69, 19]), 'Brown');
    assert.equal(colourName([0, 100, 0]), 'Dark green');
    assert.equal(colourName([170, 200, 240]), 'Light blue');
  });
})();
