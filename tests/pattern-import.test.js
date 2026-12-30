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

  // Sample actual pixels, including a contrasting seam between colours.
  function analyseCells(cols, colourAt, colours = 0) {
    const canvas = document.createElement('canvas');
    canvas.width = cols * 16;
    canvas.height = 16;
    const ctx = canvas.getContext('2d');
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < canvas.width; x++) {
        ctx.fillStyle = colourAt(Math.floor(x / 16), x % 16, y);
        ctx.fillRect(x, y, 1, 1);
      }
    }
    return Q.patternImport.analyse(canvas, {
      crop: { x: 0, y: 0, w: canvas.width, h: canvas.height },
      cols, rows: 1, detail: 50, colours, triangles: true, splits: true,
    });
  }

  test('pattern import: adjacent triangle squares and an hourglass keep their orientation and ignore seam lines', () => {
    const result = analyseCells(3, (cell, x, y) => {
      if (x === y || x + y === 15) return 'red';
      const dark = [x + y < 16, x > y, Math.abs(x - 7.5) < Math.abs(y - 7.5)];
      return dark[cell] ? 'black' : 'white';
    });
    const dark = result.pieces.filter((p) => result.allPalette[p.colour].hex === '#000000');
    assert.equal(result.palette.length, 2);
    assert.equal(result.pieces.length, 8);
    assert.deepEqual(dark.map(({ kind, cx, cy, rotation }) => [kind, cx, cy, rotation]), [
      ['hst', 0.5, 0.5, 0], ['hst', 1.5, 0.5, 90],
      ['qst', 2.5, 0.25, 0], ['qst', 2.5, 0.75, 180],
    ]);
  });

  test('pattern import: automatic merging combines close shades, an explicit palette keeps them separate', () => {
    const shades = (cell) => ['#111111', '#171717', '#eeeeee'][cell];
    const auto = analyseCells(3, shades), manual = analyseCells(3, shades, 3);
    assert.deepEqual(auto.palette.map((g) => g.hex), ['#141414', '#eeeeee']);
    assert.deepEqual(auto.pieces.map((p) => p.colour), [0, 0, 1]);
    assert.deepEqual(manual.pieces.map((p) => manual.allPalette[p.colour].hex), [0, 1, 2].map(shades));
  });

  // ---------------------------------------------------------------- importChange
  // Results in the shape analyse gives them: palette colours { index, lab, rgb, hex }, and pieces
  // { kind, cx, cy, rotation, colour } in grid units. White is Lab (100, 0, 0) and black (0, 0, 0).
  const paletteColour = (index, lab, hex) => ({ index, lab, rgb: [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), hex });
  const BLACK = paletteColour(0, [0, 0, 0], '#000000');

  // A cols × rows grid of plain squares in row order; piece i takes palette colour colourOf(i).
  function grid(cols, rows, palette = [BLACK], colourOf = () => 0) {
    const pieces = [];
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) pieces.push({ kind: 'square', cx: col + 0.5, cy: row + 0.5, rotation: 0, colour: colourOf(pieces.length) });
    }
    return { cols, rows, palette, allPalette: palette, pieces };
  }

  let n = 0;
  const uid = (p) => p + '-new' + (++n);
  // importChange's result, after checking the state it was given is as it was.
  function importOf(state, result, cellSize, mode) {
    const before = JSON.stringify(state);
    const change = Q.patternImport.importChange(state, result, cellSize, mode, uid);
    assert.equal(JSON.stringify(state), before, 'the state given is unchanged');
    return change;
  }

  const sq3 = fx.shape('square', { size: 3 });
  // A quilt held as a tree, as the store holds it.
  const quiltOf = (parts) => fx.design(fx.state(parts));
  const quilt = (fields) => quiltOf({ shapes: [sq3], pieces: [fx.at(sq3, 0, 0)], quilt: { width: 36, height: 48, ...fields } });
  // The pieces of the quilt an import leaves, as the quilt draws them, without their origin; and the quilt's size with
  // the fields the import sets on it.
  const piecesOf = (change) => Q.layout.view(change.tree, []).pieces.map(({ origin, ...piece }) => piece);
  const quiltAfter = (change) => ({ ...Q.layout.quiltSize(change.tree.layout), ...change.quilt });

  test('import: replace mode sets the quilt to the grid\'s size and the grid size to fit the cell', () => {
    const state = quilt({ gridSize: 1 }), c = importOf(state, grid(4, 3), 3, 'replace'), pieces = piecesOf(c);
    assert.equal(c.replacesDesign, true, 'Replace starts a new design even when the name is unchanged');
    assert.deepEqual([c.ok, quiltAfter(c), c.quilt], [true, { width: 12, height: 9 }, {}]);
    assert.equal(pieces.length, 12);
    assert.deepEqual(c.added, pieces.map((p) => p.id));
    assert.deepEqual(c.tree.order, c.added);
    assert.deepEqual(c.shapes, [], 'the library\'s 3″ square is reused');
    const black = c.fabrics[0].id;
    assert.deepEqual(pieces[5], { id: pieces[5].id, shapeId: sq3.id, x: 4.5, y: 4.5, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: black, fill: {} });
    assert.deepEqual(quiltAfter(importOf(quilt({ gridSize: 2 }), grid(4, 3), 3, 'replace')), { width: 12, height: 9, gridSize: 3 });
    // Each typed unit is found or made once, named by its size as before.
    const mixed = { ...grid(1, 1), pieces: ['hst', 'hst', 'rect', 'quad', 'square'].map((kind) => ({ kind, cx: 0.5, cy: 0.5, rotation: 0, colour: 0 })) };
    const m = importOf(state, mixed, 3, 'replace');
    assert.deepEqual(m.shapes.map((s) => s.name), ['Half-square triangle 3×3', 'Rectangle 3×1.5', 'Square 1.5×1.5']);
    assert.deepEqual(piecesOf(m).map((p) => p.shapeId), [m.shapes[0].id, m.shapes[0].id, m.shapes[1].id, m.shapes[2].id, sq3.id]);
  });
  test('import: a photo HST keeps its cutting method even with an identical drawn triangle', () => {
    const state = quiltOf({ shapes: [fx.custom([[0, 0], [3, 0], [0, 3]])] });
    const pair = { ...grid(1, 1), pieces: [0, 180].map(rotation => ({ kind: 'hst', cx: 0.5, cy: 0.5, rotation, colour: 0 })) };
    const c = importOf(state, pair, 3, 'replace');
    assert.deepEqual(c.shapes.map(s => [s.type, s.params]), [['hst', { size: 3 }]]);
    assert.ok(piecesOf(c).every(p => p.shapeId === c.shapes[0].id));
  });
  test('import: replacing the quilt clears its blocks, grids and borders, and its centre takes the picture\'s size', () => {
    const state = quilt({ gridSize: 1 }), definition = { id: 'blk_1', name: 'Block A', width: 12, height: 12, parts: [] };
    const grid1 = { id: 'grd_1', left: 0, top: 0, block: 'blk_1', arrangement: 'straight', across: 1, down: 1, cells: [{}] };
    const laid = { ...state, blocks: [definition], layout: { centre: { ...state.layout.centre, grids: [grid1] }, borders: [{ width: 2, fabric: null, own: {} }] } };
    const c = importOf(laid, grid(4, 3), 3, 'replace');
    assert.deepEqual([c.tree.blocks, c.tree.layout.borders, c.tree.layout.centre.grids], [[], [], []]);
    assert.deepEqual([c.tree.layout.centre.width, c.tree.layout.centre.height, c.tree.layout.centre.pieces.length], [12, 9, 12]);
  });
  test('import: a library shape with no points is passed over and the import makes its own', () => {
    const state = quiltOf({ shapes: [{ ...sq3, points: null }], pieces: [], quilt: { width: 36, height: 48 } });
    const c = importOf(state, grid(2, 2), 3, 'replace');
    assert.equal(c.ok, true);
    assert.deepEqual(c.shapes.map((s) => s.name), ['Square 3×3']);
    assert.ok(piecesOf(c).every((p) => p.shapeId === c.shapes[0].id), 'every piece is cut from the shape the import made');
  });
  test('import: a picture that would make a quilt over 400″ is refused', () => {
    const state = quilt({ gridSize: 1 });
    assert.deepEqual(importOf(state, grid(120, 2), 3.5, 'replace'), { ok: false, message: 'This picture would make a quilt wider than 400″. Use a smaller cell size.' });
    assert.deepEqual(importOf(state, grid(2, 120), 3.5, 'replace'), { ok: false, message: 'This picture would make a quilt taller than 400″. Use a smaller cell size.' });
    assert.deepEqual(importOf(state, grid(1, 4), 0.5, 'replace'), { ok: false, message: 'This picture would make a quilt narrower than 1″. Use a larger cell size.' });
    assert.deepEqual(importOf(state, grid(4, 1), 0.5, 'replace'), { ok: false, message: 'This picture would make a quilt shorter than 1″. Use a larger cell size.' });
    assert.deepEqual(quiltAfter(importOf(state, grid(100, 4), 4, 'replace')), { width: 400, height: 16 }, '400″ is allowed');
    assert.deepEqual(quiltAfter(importOf(state, grid(4, 4), 0.25, 'replace')), { width: 1, height: 1, gridSize: 0.25 }, '1″ is allowed');
  });
  test('import: add mode never changes the quilt\'s size and is never refused for size', () => {
    const state = quilt({ gridSize: 2 });
    for (const [result, cell] of [[grid(120, 2), 3.5], [grid(1, 1), 0.5]]) {
      const c = importOf(state, result, cell, 'add'), pieces = c.tree.layout.centre.pieces;
      assert.equal(c.replacesDesign, false, 'Add keeps the current design');
      assert.deepEqual([c.ok, c.quilt, quiltAfter(c)], [true, {}, { width: 36, height: 48 }]);
      assert.equal(pieces.length, 1 + result.pieces.length);
      assert.equal(pieces[0], state.layout.centre.pieces[0]);
      assert.deepEqual(c.added, pieces.slice(1).map((p) => p.id));
      assert.deepEqual(c.tree.order, [...state.order, ...c.added], 'the import goes on top');
    }
  });
  test('import: new fabrics travel in the change and nothing is added to the library before it is applied', () => {
    const white = { id: 'white', name: 'White', kind: 'color', color: '#ffffff' }, taken = { id: 'navy', name: 'Grey', kind: 'color', color: '#123456' };
    const state = quiltOf({ shapes: [sq3], fabrics: [white, taken] });
    const palette = [
      paletteColour(0, [98.5, 0, 0], '#fbfbfb'), // 1.5 from white: the library's White
      paletteColour(1, [0, 0, 0], '#000000'), // a new Black
      paletteColour(2, [1, 1, 1], '#030303'), // 1.7 from the Black this import made: that Black again
      paletteColour(3, [50, 0, 0], '#777777'), // a new grey, and "Grey" is taken
    ];
    const c = importOf(state, grid(4, 1, palette, (i) => i), 3, 'replace');
    assert.deepEqual(c.fabrics.map((f) => [f.name, f.kind, f.color]), [['Black', 'color', '#000000'], ['Grey 2', 'color', '#777777']]);
    assert.ok(c.fabrics.every((f) => /^fab-new\d+$/.test(f.id)), c.fabrics.map((f) => f.id).join());
    assert.deepEqual(piecesOf(c).map((p) => p.fabricId), ['white', c.fabrics[0].id, c.fabrics[0].id, c.fabrics[1].id]);
    assert.equal(state.fabrics.length, 2);
  });
})();
