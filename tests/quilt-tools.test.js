/* Q.quiltTools typed sizes, dialog text and dialogs (js/quilt-tools.js). */
(function () {
  'use strict';

  // A quilt held as a tree, as the store holds it: the border and resize lines work out their changes on the tree.
  const quiltOf = (parts) => fx.v2(fx.state(parts));

  // A 36 × 48 quilt covered by one rectangle.
  function full() {
    const rect = fx.shape('rectangle', { w: 36, h: 48 });
    return quiltOf({ shapes: [rect], pieces: [fx.at(rect, 0, 0)], quilt: { width: 36, height: 48 } });
  }

  // A quilt of that size holding one 3″ square in its top left corner.
  function one(w, h) {
    const sq = fx.shape('square', { size: 3 });
    return quiltOf({ shapes: [sq], pieces: [fx.at(sq, 0, 0)], quilt: { width: w, height: h } });
  }

  // A 36 × 36 quilt holding squares finishing 3″, 4″, 5″, 6″ and 9″, side by side along the top.
  function five() {
    const shapes = [3, 4, 5, 6, 9].map((size) => fx.shape('square', { size }));
    let left = 0;
    const pieces = shapes.map((s) => {
      const p = fx.at(s, left, 0);
      left += s.params.size;
      return p;
    });
    return quiltOf({ shapes, pieces, quilt: { width: 36, height: 36 } });
  }

  // A 36 × 36 quilt with one piece cut with a template (a hexagon: tests/cut-plan.test.js, "templates carry their measurements").
  function templates() {
    const hex = fx.shape('hexagon', { side: 2 });
    return quiltOf({ shapes: [hex], pieces: [fx.at(hex, 0, 0)], quilt: { width: 36, height: 36 } });
  }

  // A 24 × 36 quilt of six 12″ squares, one per block of 2 across and 3 down.
  function blocks() {
    const sq = fx.shape('square', { size: 12 });
    return quiltOf({ shapes: [sq], pieces: fx.many(6, (i) => fx.at(sq, (i % 2) * 12, Math.floor(i / 2) * 12)), quilt: { width: 24, height: 36 } });
  }

  const withSeam = (state, seamAllowance) => ({ ...state, quilt: { ...state.quilt, seamAllowance } });

  // The cutting guide's row for each strip a border of that width adds: the border applied to a copy of the
  // state (its tree viewed, as Q.quiltEdits.applyChange does), then the guide's rows at the quilt's own settings.
  function borderStripRows(state, width, mitred = false) {
    let n = 0;
    const change = Q.borders.addBorder(state, { width, fabricId: null, mitred }, (prefix) => `${prefix}-strip${++n}`);
    assert.ok(change.ok, change.message);
    const seen = Q.layout.view(change.tree, [...state.shapes, ...change.shapes]);
    const bordered = { ...state, quilt: { ...state.quilt, ...change.quilt, width: seen.width, height: seen.height }, shapes: seen.shapes, pieces: seen.pieces };
    const { rows } = Q.cutPlan.rows(bordered, Q.cutPlan.settings(bordered.quilt));
    return change.added.map((id) => rows.find((row) => row.pieceIds.includes(id)));
  }

  test('tools: sizes are read the way quilters and the app write them', () => {
    const p = Q.quiltTools.parseInches;
    assert.deepEqual(['2.5', ' 4 ', '2 1/2', '1/4', '10 3/8', '2½', '2 ½', '¼', '2-1/2', '2.5″', '2.5"', '2.5 in', '2,5', '.5', '3.', '2½″'].map(p),
      [2.5, 4, 2.5, 0.25, 10.375, 2.5, 2.5, 0.25, 2.5, 2.5, 2.5, 2.5, 2.5, 0.5, 3, 2.5]);
    for (const bad of ['', 'abc', '-3', '0', '1/0', '3/2', '2 3/2', '2 0/4', '.', ',', '2 1/2 3', '1e2', '0x10', 'Infinity', '2,500.5', '１２']) assert.equal(p(bad), null, bad);
    assert.deepEqual(['3', ' 12 ', '0', '2.5', '-1', '', 'x'].map(Q.quiltTools.parseCount), [3, 12, null, null, null, null, null]);
  });
  test('tools: sizes typed with curly inch marks, as iOS smart punctuation writes them, are read', () => {
    const p = Q.quiltTools.parseInches;
    assert.deepEqual(['2.5”', '2 1/2 “', '2½”', '3 ”'].map(p), [2.5, 2.5, 2.5, 3]);
    for (const bad of ['”', '“2.5']) assert.equal(p(bad), null, bad);
  });
  test('tools: optional frame widths accept zero and marked fractions without permitting zero elsewhere', () => {
    const frame = (text) => Q.quiltTools.parseInches(text, { allowZero: true });
    assert.deepEqual(['0', '0″', '1/2″', '1½ in', '-1', '1/0', '″'].map(frame), [0, 0, 0.5, 1.5, null, null, null]);
    assert.equal(Q.quiltTools.parseInches('0″'), null);
  });
  // Number() reads 400 nines as Infinity. The harness prints Infinity as null, so each note names what was read.
  test('tools: a typed number too long to be finite is refused', () => {
    const huge = '9'.repeat(400);
    for (const [label, typed] of [['digits', huge], ['digits and a fraction', huge + ' 1/2'], ['digits and ½', huge + '½']]) {
      const size = Q.quiltTools.parseInches(typed);
      assert.equal(size, null, `size from ${label} read as ${size}`);
    }
    const count = Q.quiltTools.parseCount(huge);
    assert.equal(count, null, `count read as ${count}`);
  });
  // A quilt file may hold any piece id, the one the line's own ids start with too: the line asks again for an id no
  // piece holds, so it must be given a new one each time.
  test('tools: the border line works on a quilt holding a piece whose id is the bare piece prefix', () => {
    const sq = fx.shape('square', { size: 3 });
    const state = quiltOf({ shapes: [sq], pieces: [fx.at(sq, 0, 0, { id: 'pc' })], quilt: { width: 36, height: 48 } });
    assert.equal(Q.quiltTools.borderText(state, '4'), 'Cut strips 4½″ wide. The quilt becomes 44″ × 56″. The pieces cover only 3″ × 3″ of the quilt: the border goes round the quilt\'s edge, not round the pieces.');
  });
  test('tools: the border line names the cut and the new size, or says what to type', () => {
    const T = Q.quiltTools.borderText;
    assert.equal(T(full(), '4'), 'Cut strips 4½″ wide. The quilt becomes 44″ × 56″.');
    assert.equal(T(full(), '2 1/2'), 'Cut strips 3″ wide. The quilt becomes 41″ × 53″.');
    assert.equal(T(full(), '2.15'), 'Cut strips 2¾″ wide. The quilt becomes about 40¼″ × about 52¼″.');   // 2.65″ rounds up, as the guide's cut does
    assert.equal(T(full(), '30'), 'Border width: ½″ to 24″');
    assert.equal(T(full(), ''), 'Type a size such as 2.5 or 2 1/2');
    assert.equal(T(full(), 'wide'), 'Type a size such as 2.5 or 2 1/2');
    assert.equal(T(one(36, 48), '4'), 'Cut strips 4½″ wide. The quilt becomes 44″ × 56″. The pieces cover only 3″ × 3″ of the quilt: the border goes round the quilt\'s edge, not round the pieces.');
  });
  // The milestone 3 review, M2: the line runs every refusal Apply runs (design §9.3), the count of pieces too.
  test('tools: the border line refuses, as Apply does, a border that would pass the most pieces a quilt can hold', () => {
    const sq1 = fx.shape('square', { size: 1 }, 'sq1'), count = Q.layout.MAX_LAID_PIECES - 2;
    const pieces = fx.many(count, (i) => fx.piece(sq1, { id: 'p' + i, x: 0.5 + (i % 140), y: 0.5 + Math.floor(i / 140) }));
    const nearlyFull = quiltOf({ shapes: [sq1], pieces, quilt: { width: 140, height: 143 } });
    assert.equal(Q.quiltTools.borderText(nearlyFull, '2'), 'That would make 10,002 pieces: the most a quilt can hold is 10,000');
  });
  // The line counts the pieces the border adds from the change's own count: laying the whole preview tree to count them
  // threw away the views the real quilt keeps, so the next real edit laid them again (~7 ms at 10,000 pieces).
  test('tools: the border line counts the pieces without laying the quilt again, and allows a border that brings it to exactly the most', () => {
    const sq1 = fx.shape('square', { size: 1 }, 'sq1'), count = Q.layout.MAX_LAID_PIECES - 4;
    const pieces = fx.many(count, (i) => fx.piece(sq1, { id: 'p' + i, x: 0.5 + (i % 140), y: 0.5 + Math.floor(i / 140) }));
    const fills = quiltOf({ shapes: [sq1], pieces, quilt: { width: 140, height: 143 } });
    const real = Q.layout.view;
    // the count the line relies on: the quilt's pieces and the strips the border adds are the pieces of the view it makes
    let n = 0;
    const change = Q.borders.addBorder(fills, { width: 2, fabricId: null }, (prefix) => `${prefix}-c${++n}`);
    assert.equal(real(change.tree, fills.shapes).pieces.length, fills.pieces.length + change.added.length);
    let laid = 0;
    Q.layout.view = (...args) => {
      laid += 1;
      return real(...args);
    };
    let line;
    try {
      line = Q.quiltTools.borderText(fills, '2');
    } finally {
      Q.layout.view = real;
    }
    assert.ok(line.startsWith('Cut strips 2½″ wide. The quilt becomes 144″ × 147″.'), line);
    assert.equal(laid, 0, 'no view laid');
  });
  // A border goes round the borders already there; the line says so, since a quilter who wanted a wider border would
  // change the one there instead (design §9.2).
  test('tools: with a border already, Add border\'s line says "This adds a second border. To widen the one there, select it and click Change border"', () => {
    let n = 0;
    const T = Q.quiltTools.borderText, uid = (prefix) => `${prefix}-b${++n}`;
    const bordered = (state, width) => fx.applied(state, Q.borders.addBorder(state, { width, fabricId: null }, uid));
    const once = bordered(full(), 4);
    assert.equal(T(once, '4'), 'This adds a second border. To widen the one there, select it and click Change border. Cut strips 4½″ wide. The quilt becomes 52″ × 64″.');
    assert.equal(T(bordered(once, 2), '1'), 'This adds a third border. To widen one there, select it and click Change border. Cut strips 1½″ wide. The quilt becomes 50″ × 62″.');
    assert.equal(T(full(), '1'), 'Cut strips 1½″ wide. The quilt becomes 38″ × 50″.', 'the first border is not named');
  });
  // The line names the border by a table of ordinals that has no word for a number past it, so it must reach the most a quilt holds.
  test('tools: with borders already, Add border\'s line names each border up to the most a quilt can hold, the last the twentieth', () => {
    let n = 0;
    const uid = (prefix) => `${prefix}-o${++n}`;
    let state = full();
    const named = [];
    for (let count = 0; count < Q.layout.MAX_BORDERS; count++) {
      named.push(/^This adds an? ([a-z]+) border\./.exec(Q.quiltTools.borderText(state, '1'))?.[1] || '');
      if (count < Q.layout.MAX_BORDERS - 1) state = fx.applied(state, Q.borders.addBorder(state, { width: 0.5, fabricId: null }, uid));
    }
    assert.deepEqual(named.slice(0, 4).concat(named.slice(-2)), ['', 'second', 'third', 'fourth', 'nineteenth', 'twentieth']);
    assert.ok(named.slice(1).every((word) => /^[a-z]+(th|rd|nd)$/.test(word)), named.join());
  });
  // guard: the cut the border dialog names is the cut the cutting guide lists for every strip the border adds, at either seam allowance
  test('tools: the border line names the cut the cutting guide lists for every strip the border adds', () => {
    const widths = [['0.5', 0.5], ['2.15', 2.15], ['4', 4], ['1 3/8', 1.375]];
    for (const seamAllowance of [0.25, 0.5]) for (const [typed, width] of widths) {
      const state = withSeam(full(), seamAllowance), note = typed + ' @ ' + seamAllowance;
      const cut = /^Cut strips (.+?) wide\./.exec(Q.quiltTools.borderText(state, typed));
      assert.ok(cut, note);
      const strips = borderStripRows(state, width);
      assert.equal(strips.length, 4, note);
      for (const row of strips) {
        assert.ok(row, note + ': a strip has no row in the guide');
        assert.equal(cut[1], Q.cutPlan.formatInches(row.recipe.cutH), note);
      }
    }
  });
  test('tools: adding and changing mitres requires full stock width before trimming, even just above a ruler mark', () => {
    let n = 0;
    for (const seam of [0.125, 0.25, 0.375, 0.5]) {
      const state = withSeam(full(), seam);
      const once = fx.applied(state, Q.borders.addBorder(state, { width: 3, mitred: true }, (p) => p + ++n));
      for (const [width, mitred, extra] of [[2.004, true, 0.125], [2.004, false, 0], [2.00004, true, 0]]) {
        const expected = 2 + 2 * seam + extra;
        const text = `Cut ${mitred ? 'mitred ' : ''}strips ${Q.cutPlan.formatInches(expected)} wide.`;
        const add = Q.quiltTools.borderText(state, String(width), { mitred });
        const change = Q.quiltTools.changeBorderLine(once, 0, { width: String(width), mitred });
        assert.ok(add.startsWith(text), add);
        assert.ok(change.text.startsWith(text), change.text);
        for (const row of borderStripRows(state, width, mitred)) assert.equal(row.recipe.cutH, expected);
      }
    }
  });
  test('tools: the resize line counts off-ruler sizes without predicting an unverified finished size', () => {
    const T = Q.quiltTools.resizeText;
    const advice = ' Check the cutting list for trim targets and measure a test block.';
    assert.equal(T(one(36, 48), '48'), 'The quilt becomes 48″ × 64″. Every finished size stays on the ⅛″ ruler.');
    assert.equal(T(one(36, 36), '40'), 'The quilt becomes 40″ × 40″. 1 of 1 finished sizes is off the ⅛″ ruler.' + advice);
    // 9″ × 37/36 is 9¼″, on the ruler; the other four are not
    assert.equal(T(five(), '37'), 'The quilt becomes 37″ × 37″. 4 of 5 finished sizes are off the ⅛″ ruler.' + advice);
    assert.equal(T(quiltOf({ quilt: { width: 36, height: 36 } }), '40'), 'The quilt becomes 40″ × 40″.');
    assert.equal(T(templates(), '40'), 'The quilt becomes 40″ × 40″. Pieces cut with a template are not checked against the ruler.');
    assert.equal(T(one(100, 50), '101'), 'The quilt becomes 101″ × 50½″. 1 of 1 finished sizes is off the ⅛″ ruler.' + advice);
    assert.equal(T(one(36, 48), '36'), 'The quilt is already that wide');
    assert.equal(T(one(36, 48), '500'), 'New width: 1″ to 400″');
    assert.equal(T(one(36, 48), 'x'), 'Type a size such as 2.5 or 2 1/2');
  });
  test('tools: a resize to a width off the ⅛″ ruler promises no exact size', () => {
    assert.equal(Q.quiltTools.resizeText(one(36, 36), '40.2'),
      'The quilt becomes about 40¼″ × about 40¼″. 1 of 1 finished sizes is off the ⅛″ ruler. Check the cutting list for trim targets and measure a test block.');
  });
  test('tools: a trimmed border can meet the exact width even when the blanks are off the ruler', () => {
    const nine = Q.blockLibrary.stateOf(fx.sampleBlocks().find((b) => b.slug === 'nine-patch'));
    const top = Q.editCore.preview(nine, Q.borders.addBorder(nine, { width: 2, fabricId: nine.fabrics[0].id }, Q.store.uid));
    const message = Q.quiltTools.resizeText(top, '18.5');
    const next = Q.editCore.preview(top, Q.resizeDesign.resize(top, 18.5));
    const guide = Q.production.build(next);
    const cuts = guide.fabrics.flatMap((fabric) => fabric.rows.map((row) => row.recipe));
    const square = cuts.find((r) => r.name === 'square'), border = cuts.find((r) => r.trimTo?.[0] === 19);
    const seam = guide.settings.seam;
    assert.equal(3 * (square.cutW - 2 * seam) + 2 * (border.trimTo[1] - 2 * seam), 18.5);
    assert.ok(message.includes('Before trimming') && message.includes('trim targets') && !message.includes('will not measure exactly'), message);
  });
  test('tools: the sashing line gives the block size, the cut and the new size, or says why not', () => {
    const T = Q.quiltTools.sashingText;
    assert.equal(T(blocks(), { cols: '2', rows: '3', width: '2' }), '2 blocks across, 3 down, each 12″ × 12″. Cut sashing 2½″ wide. The quilt becomes 26″ × 40″.');
    assert.equal(T(blocks(), { cols: '2', rows: '3', width: '1 1/2' }), '2 blocks across, 3 down, each 12″ × 12″. Cut sashing 2″ wide. The quilt becomes 25½″ × 39″.');
    assert.equal(T(blocks(), { cols: '1', rows: '3', width: '2' }), '1 block across, 3 down, each 24″ × 12″. Cut sashing 2½″ wide. The quilt becomes 24″ × 40″.');
    assert.equal(T(blocks(), { cols: '', rows: '3', width: '2' }), 'Type how many blocks the quilt has across and down');
    assert.equal(T(blocks(), { cols: '2', rows: '3', width: 'x' }), 'Type a size such as 2.5 or 2 1/2');
    assert.equal(T(blocks(), { cols: '2', rows: '3', width: '30' }), 'Sashing width: ½″ to 24″');
    assert.equal(T(blocks(), { cols: '3', rows: '3', width: '2' }), '3 blocks across, 3 down, each 8″ × 12″: 6 pieces cross a block edge');
  });
  test('tools: of the sashing refusals that name pieces, only the one about block edges says how the quilt was divided', () => {
    const sq = fx.shape('square', { size: 3 });
    const past = quiltOf({ shapes: [sq], pieces: [fx.at(sq, 35, 0)], quilt: { width: 36, height: 36 } });
    assert.equal(Q.quiltTools.sashingText(past, { cols: '2', rows: '2', width: '2' }), '1 piece reaches outside the quilt: move it in or change the quilt\'s size first');
  });
  test('tools: the sashing cut takes the quilt\'s seam allowance and rounds up to the next ⅛″', () => {
    const line = Q.quiltTools.sashingText(withSeam(blocks(), 0.5), { cols: '2', rows: '3', width: '2.15' });
    assert.equal(/Cut sashing (.+?) wide\./.exec(line)?.[1], '3¼″', line);   // 2.15″ + 2 × ½″ = 3.15″
  });
  test('tools: the sashing line counts cornerstones against the piece limit', () => {
    const cell = fx.shape('square', { size: 1 }), T = Q.quiltTools.sashingText;
    const grid = quiltOf({ shapes: [cell], pieces: [fx.at(cell, 0, 0)], quilt: { width: 100, height: 100 } }), form = { cols: '50', rows: '50', width: '1' };
    assert.equal(T(grid, form), '50 blocks across, 50 down, each 2″ × 2″. Cut sashing 1½″ wide. The quilt becomes 149″ × 149″.');
    assert.equal(T(grid, { ...form, cornerstones: true }), 'That would add 7,301 pieces: use fewer blocks');
  });
  // A quilt of max − 50 one-inch squares, 100 to a row: Add sashing 10 × 10 adds 99 strips, 49 past what a quilt holds.
  test('tools: the Add sashing line never promises a size Apply refuses', () => {
    const sq1 = fx.shape('square', { size: 1 }), count = Q.layout.MAX_LAID_PIECES - 50;
    const full = quiltOf({ shapes: [sq1], pieces: fx.many(count, (i) => fx.at(sq1, i % 100, Math.floor(i / 100))), quilt: { width: 100, height: 100 } });
    assert.equal(Q.quiltTools.sashingText(full, { cols: '10', rows: '10', width: '1' }), 'That would make 10,049 pieces: the most a quilt can hold is 10,000');
  });
  // The line puts how the quilt is divided before the refusal of the one kind that depends on it, read from the kind.
  test('tools: the sashing line reads the crossing refusal by its kind, not its words', () => {
    const kept = Q.borders.addSashing, form = { cols: '2', rows: '3', width: '2' };
    try {
      Q.borders.addSashing = () => ({ ok: false, message: '2 pieces cross a block edge', pieceIds: ['a', 'b'] });
      assert.equal(Q.quiltTools.sashingText(blocks(), form), '2 pieces cross a block edge');
      Q.borders.addSashing = () => ({ ok: false, kind: Q.borders.CROSSING, message: 'Pieces lie across', pieceIds: ['a'] });
      assert.equal(Q.quiltTools.sashingText(blocks(), form), '2 blocks across, 3 down, each 12″ × 12″: Pieces lie across');
    } finally {
      Q.borders.addSashing = kept;
    }
  });
  // NINE repeated 3 × 4 by Repeat: the sashing goes on that grid, so its counts are read from it, not from the boxes.
  test('tools: on a grid of linked blocks the sashing line reads the counts from the grid', () => {
    let made = 0;
    const nine = fx.v2(fx.nine()), state = fx.applied(nine, Q.blocks.repeat(nine, NINE_IDS, { name: '', across: 3, down: 4 }, (prefix) => prefix + '_t' + ++made));
    const line = '3 blocks across, 4 down, each 9″ × 9″. Cut sashing 2½″ wide. The quilt becomes 31″ × 42″.';
    assert.equal(Q.quiltTools.sashingText(state, { cols: '', rows: '', width: '2' }), line);
    assert.equal(Q.quiltTools.sashingText(state, { cols: '2', rows: '2', width: '2' }), line);
  });
  // NINE repeated 2 × 2 beside a loose square: the 18″ grid spreads to 20″ inside the 36″ quilt, whose size stays.
  test('tools: the sashing line says nothing of the quilt\'s size when it stays the same', () => {
    let made = 0;
    const nine = fx.nine(), far = fx.at(nine.shapes[0], 30, 0, { id: 'far' }), start = fx.v2({ ...nine, pieces: [...nine.pieces, far] });
    const state = fx.applied(start, Q.blocks.repeat(start, NINE_IDS, { name: '', across: 2, down: 2 }, (prefix) => prefix + '_s' + ++made));
    assert.equal(Q.quiltTools.sashingText(state, { cols: '', rows: '', width: '2' }), '2 blocks across, 2 down, each 9″ × 9″. Cut sashing 2½″ wide.');
  });
  test('tools: the message after a change says when "Snap every" moved', () => {
    const D = Q.quiltTools.doneText;
    assert.equal(D('border', { quilt: { width: 44, height: 56 } }), 'Border added — Ctrl+Z to undo');
    assert.equal(D('resize', { quilt: { width: 48, height: 64 } }), 'Quilt resized — Ctrl+Z to undo');
    assert.equal(D('sashing', { quilt: { width: 26, height: 40 } }), 'Sashing added — Ctrl+Z to undo');
    assert.equal(D('border', { quilt: { width: 40.5, height: 52.5, snapStep: 0.25 } }), 'Border added. "Snap every" is now ¼″ so pieces stay on the grid — Ctrl+Z undoes both');
  });

  // Repeat as a block (D3a-4)

  // NINE (fx.nine): a 36″ × 36″ quilt of nine 3″ squares n1…n9 from (0, 0), all of them selected.
  const NINE_IDS = ['n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7', 'n8', 'n9'];
  // Repeat reads the tree (format 2): each state below is built in format 1 and passed through fx.v2.
  const repeatText = (state, ids, across, down, name = 'Block 1') => Q.quiltTools.repeatText(fx.v2(state), ids, { name, across, down });

  test('repeat line: 12 blocks, each 9″ × 9″. The quilt becomes 27″ × 36″.', () => {
    assert.equal(repeatText(fx.nine(), NINE_IDS, '3', '4'), '12 blocks, each 9″ × 9″. The quilt becomes 27″ × 36″.');
  });
  test('repeat line: 1 block, 9″ × 9″. The quilt becomes 9″ × 9″.', () => {
    assert.equal(repeatText(fx.nine(), NINE_IDS, '1', '1'), '1 block, 9″ × 9″. The quilt becomes 9″ × 9″.');
  });
  test('repeat line: The quilt stays 36″ × 36″.', () => {
    const nine = fx.nine();
    const withSquare = { ...nine, pieces: nine.pieces.concat(fx.at(nine.shapes[0], 30, 30)) };
    assert.equal(repeatText(withSquare, NINE_IDS, '4', '1'), '4 blocks, each 9″ × 9″. The quilt stays 36″ × 36″.');
  });
  test('repeat line: pieces that do not fill their rectangle say so', () => {
    const nine = fx.nine();
    const holed = { ...nine, pieces: nine.pieces.filter((p) => p.id !== 'n5') };
    assert.equal(repeatText(holed, NINE_IDS.filter((id) => id !== 'n5'), '3', '4'),
      '12 blocks, each 9″ × 9″. The quilt becomes 27″ × 36″. These pieces do not fill their 9″ × 9″ rectangle, so the blocks will have gaps between them.');
  });
  test('repeat line: a duplicate cannot cover a missing quadrant, and the guide measures all four gaps', () => {
    const square = fx.shape('square', { size: 4.5 });
    const pieces = [[0, 0], [0, 4.5], [4.5, 4.5], [0, 0]].map(([x, y]) => fx.at(square, x, y));
    const state = quiltOf({ shapes: [square], pieces, quilt: { width: 9, height: 9 } });
    const form = { across: '2', down: '2' };
    const line = Q.quiltTools.repeatText(state, state.order, form);
    assert.ok(line.includes('gaps') && line.includes('overlap'), line);
    const change = Q.blocks.repeat(state, state.order, { across: 2, down: 2 }, changeUid);
    assert.ok(change.ok);
    const after = fx.applied(state, change);
    const guide = Q.cuttingPage.build(after);
    assert.equal(guide.checks.find((c) => c.kind === 'duplicate').pieceIds.length, 4);
    assert.ok(guide.checks.find((c) => c.kind === 'uncovered').text.startsWith('At least 81 sq in'));
  });
  test('repeat line: unsupported overlapping outlines ask for a visual check of coverage', () => {
    const triangle = fx.shape('hst', { size: 3 });
    const state = quiltOf({ shapes: [triangle], pieces: [fx.at(triangle, 0, 0), fx.at(triangle, 0, 0)] });
    const line = Q.quiltTools.repeatText(state, state.order, { across: '1', down: '1' });
    assert.ok(line.includes('Check for gaps by eye') && line.includes('overlap'), line);
  });
  test('repeat line: blank counts ask for them', () => {
    assert.equal(repeatText(fx.nine(), NINE_IDS, '', '4'), 'Type how many blocks across and down');
    assert.equal(repeatText(fx.nine(), NINE_IDS, '3', '  '), 'Type how many blocks across and down');
  });
  test('repeat line: 0 or 2.5 is told the range', () => {
    assert.equal(repeatText(fx.nine(), NINE_IDS, '0', '4'), 'Blocks across and down: whole numbers from 1 to 100');
    assert.equal(repeatText(fx.nine(), NINE_IDS, '2.5', '4'), 'Blocks across and down: whole numbers from 1 to 100');
  });
  test('repeat line: pieces with no outline to read say there is no block to repeat (D3a-4 fix)', () => {
    const flat = fx.custom([[0, 0], [3, 0], [6, 0]], 'Flat', 'flat');
    const state = fx.state({ shapes: [flat], pieces: [fx.piece(flat, { id: 'f1', x: 3, y: 0 })] });
    assert.equal(repeatText(state, ['f1'], '3', '4'), 'These pieces have a missing or unreadable shape, so there is no block to repeat');
  });

  // Apply refuses a quilt past Q.layout.MAX_LAID_PIECES (10,000). One 1″ square of 9,001 repeated 40 by 30 adds 1,199
  // pieces, under Repeat's own cap of 5,000 a change, so only the quilt's cap says no, and the line says it in Apply's
  // words; 20 by 30 adds 599 and is promised.
  test("repeat line: the Repeat line never promises what Apply refuses", () => {
    const sq1 = fx.shape('square', { size: 1 }, 'sq1');
    const pieces = fx.many(9001, (i) => fx.piece(sq1, { id: 's' + i, x: 0.5 + (i % 100), y: 0.5 + Math.floor(i / 100) }));
    const state = fx.state({ shapes: [sq1], pieces });
    assert.equal(repeatText(state, ['s0'], '40', '30'), 'That would make 10,200 pieces: the most a quilt can hold is 10,000');
    assert.ok(repeatText(state, ['s0'], '20', '30').startsWith('600 blocks, each 1″ × 1″.'));
  });
  test('repeat done: one block or many', () => {
    const D = Q.quiltTools.doneText;
    assert.equal(D('repeat', { quilt: {}, placedCount: 1 }), 'Repeated as 1 linked block — Ctrl+Z to undo');
    assert.equal(D('repeat', { quilt: {}, placedCount: 12 }), 'Repeated as 12 linked blocks — Ctrl+Z to undo');
  });

  // Layouts in the Repeat dialog (D3b-1)

  test('repeat alternate: one plain block or none', () => {
    const alternate = (across, down) => ({ name: 'Block 1', across, down, layout: 'alternate', plainFabricId: '' });
    const nine = fx.v2(fx.nine());
    assert.equal(Q.quiltTools.repeatText(nine, NINE_IDS, alternate('2', '1')), '1 block and 1 plain block, each 9″ × 9″. The quilt becomes 18″ × 9″.');
    assert.equal(Q.quiltTools.repeatText(nine, NINE_IDS, alternate('1', '1')), '1 block, 9″ × 9″. The quilt becomes 9″ × 9″.');
    const single = Q.blocks.repeat(nine, NINE_IDS, { name: '', across: 1, down: 1, layout: 'alternate', plainFabricId: null }, (prefix) => prefix);
    assert.deepEqual([single.ok, fx.applied(nine, single).pieces.length, single.added, single.shapes], [true, 9, [], []], 'no plain block made');
  });

  // On point in the Repeat dialog (D3c-2)

  // A 6″ Nine Patch of 2″ squares from (0, 0) in a 36″ × 36″ quilt, every piece of which is selected; onPoint(across,
  // down) its Repeat dialog's line with Setting On point.
  const SIX_IDS = fx.many(9, (i) => 'n' + (i + 1));
  function sixInchNine() {
    const sq2 = fx.shape('square', { size: 2 }, 'sq2');
    return fx.state({ shapes: [sq2], pieces: SIX_IDS.map((id, i) => fx.at(sq2, 2 * (i % 3), 2 * Math.floor(i / 3), { id })) });
  }
  const onPoint = (across, down) => Q.quiltTools.repeatText(fx.v2(sixInchNine()), SIX_IDS,
    { name: 'Block 1', across, down, layout: 'straight', plainFabricId: '', setting: 'onPoint', triangleFabricId: '' });

  test('repeat line: 13 blocks set on point, each 6″ × 6″, with 8 side and 4 corner setting triangles. The quilt becomes about 25½″ × 25½″.', () => {
    assert.equal(onPoint('3', '3'), '13 blocks set on point, each 6″ × 6″, with 8 side and 4 corner setting triangles. The quilt becomes about 25½″ × 25½″.');
  });
  test('repeat line: on point in the singular', () => {
    assert.equal(onPoint('1', '1'), '1 block set on point, 6″ × 6″, with 4 corner setting triangles. The quilt becomes about 8½″ × 8½″.');
    assert.equal(onPoint('2', '1'), '2 blocks set on point, each 6″ × 6″, with 2 side and 4 corner setting triangles. The quilt becomes about 17″ × 8½″.');
  });

  // Change sashing and Change blocks (design §9.3, task 2.2b)

  let changeIds = 0;
  const changeUid = (prefix) => `${prefix}_c${++changeIds}`;
  // `start` (NINE in format 2 unless given) with NINE_IDS repeated by Repeat's `answers`, then sashed by Add sashing's
  // `sashing` answers when given.
  function laidNine(answers, sashing = null, start = fx.v2(fx.nine())) {
    const laid = fx.applied(start, Q.blocks.repeat(start, NINE_IDS, { name: '', ...answers }, changeUid));
    if (!sashing) return laid;
    const added = Q.borders.addSashing(laid, { cols: 3, rows: 3, cornerstones: false, fabricId: null, cornerFabricId: null, ...sashing }, changeUid);
    return fx.applied(laid, added);
  }
  const firstGridId = (state) => state.layout.centre.grids[0].id;
  const LOCKED_LINE = 'The layout is locked: only fabrics can change';
  const NO_CHANGE_LINE = { text: 'No change yet', isRefusal: false, canApply: false, pieceIds: null };
  const applicable = (text, pieceIds = null) => ({ text, isRefusal: false, canApply: true, pieceIds });
  const refused = (text) => ({ text, isRefusal: true, canApply: false, pieceIds: null });

  // The Change sashing dialog's line for its form, filled in from the sashing as opened unless `form` says otherwise.
  const sashingLineOf = (state, opened) => (form = {}) => Q.quiltTools.changeSashingLine(state, firstGridId(state), { ...opened, ...form });
  // The Change blocks dialog's line, likewise.
  const blocksLineOf = (state, opened) => (form = {}) => Q.quiltTools.changeBlocksLine(state, firstGridId(state), { ...opened, ...form });

  test('inner changes preview the same pieced-border refusal as Apply', () => {
    const pin = Q.blockLibrary.stateOf(fx.sampleBlocks().find(e => e.slug === 'pinwheel'));
    const id = firstGridId(pin);
    const grid = Q.editCore.preview(pin, Q.blocks.changeBlocks(pin, id, { across: 2, down: 2 }, changeUid));
    const [main, accent] = pin.fabrics;
    const framed = Q.editCore.preview(grid, Q.borders.addBorder(grid, { width: 2, fabricId: main.id }, changeUid));
    const outer = Q.editCore.preview(framed, Q.piecedBorders.change(framed, {
      style: 'sawtooth', width: 2, fabricId: main.id, accentId: accent.id, cornerId: main.id,
    }, changeUid));
    const proposal = Q.borders.changeBorder(outer, 0, { width: 3 });
    const refusal = Q.editCore.prepare(outer, proposal);
    assert.equal(refusal.ok, false);
    assert.ok(refusal.message.includes('pieced border'));
    const width = { width: '3', fabricId: main.id };
    assert.deepEqual(Q.quiltTools.changeBorderLine(outer, 0, width), refused(refusal.message));
    const count = { across: '3', down: '2', layout: 'straight', setting: 'straight' };
    assert.deepEqual(blocksLineOf(outer, count)(), refused(refusal.message));
    assert.ok(Q.quiltTools.changeBorderLine(framed, 0, width).canApply);
    assert.ok(blocksLineOf(framed, count)().canApply);
  });

  test('change sashing line: the model\'s refusals, "No change yet" waiting with no refusal colour, and what a change does', () => {
    const state = laidNine({ across: 3, down: 3 }, { width: 2, cornerstones: true, fabricId: 'cream', cornerFabricId: 'navy' });
    const line = sashingLineOf(state, { width: '2', cornerstones: true, fabricId: 'cream', cornerFabricId: 'navy' });
    assert.deepEqual(line(), NO_CHANGE_LINE);
    assert.deepEqual(line({ width: '1' }), applicable('Cut sashing 1½″ wide. The quilt becomes 29″ × 29″.'));
    assert.deepEqual(line({ cornerFabricId: 'cream' }), applicable('Cut sashing 2½″ wide.'), 'a fabric leaves the quilt its size');
    assert.deepEqual(line({ width: '30' }), refused('Sashing width: ½″ to 24″'));
    assert.deepEqual(line({ width: 'wide' }), refused('Type a size such as 2.5 or 2 1/2'));
  });

  test('change sashing line: Mixed fabrics keeps each strip\'s own, Choose later and a fabric take it, and the line says so first', () => {
    const sashed = laidNine({ across: 3, down: 3 }, { width: 2, fabricId: 'cream' });
    const strip = sashed.pieces.find((p) => p.origin.kind === 'strip');
    const state = fx.applied(sashed, Q.quiltEdits.assignFabric(sashed, [strip.id], 'navy'));
    const line = sashingLineOf(state, { width: '2', cornerstones: false, fabricId: 'mixed', cornerFabricId: '' });
    assert.deepEqual(line(), NO_CHANGE_LINE);
    assert.deepEqual(line({ fabricId: 'cream' }), applicable('1 strip with its own fabric will take this one too. Cut sashing 2½″ wide.'));
    assert.equal(line({ fabricId: '' }).canApply, true, 'Choose later takes the strip\'s own fabric too');
  });

  test('change blocks line: the model\'s refusals, "No change yet" waiting with no refusal colour, and what the grid and quilt become', () => {
    const state = laidNine({ across: 3, down: 3 });
    const line = blocksLineOf(state, { across: '3', down: '3', setting: 'straight', layout: 'straight', plainFabricId: '', triangleFabricId: '' });
    assert.deepEqual(line(), NO_CHANGE_LINE);
    assert.deepEqual(line({ across: '4', down: '4' }), applicable('16 blocks, each 9″ × 9″. The quilt becomes 36″ × 36″.'));
    assert.deepEqual(line({ across: '2', down: '2' }), applicable('5 blocks go. 4 blocks, each 9″ × 9″. The quilt becomes 18″ × 18″.'));
    assert.deepEqual(line({ layout: 'alternate', plainFabricId: 'cream' }), applicable('5 blocks and 4 plain blocks, each 9″ × 9″. The quilt stays 27″ × 27″.'));
    assert.deepEqual(line({ setting: 'onPoint' }),
      applicable('13 blocks set on point, each 9″ × 9″, with 8 side and 4 corner setting triangles. The quilt becomes about 38⅛″ × 38⅛″.'));
    assert.deepEqual(line({ across: '0' }), refused('Blocks across and down: whole numbers from 1 to 100'));
    assert.deepEqual(line({ down: '' }), refused('Type how many blocks across and down'));
  });

  // NINE repeated 2 × 2 from (0, 0) in its 36″ quilt, with a loose square 'over' at (19, 1): beside the blocks until a
  // third column reaches it.
  test('change blocks line: loose pieces the new blocks reach are counted, and the line carries them for Show', () => {
    const nine = fx.nine(), over = fx.at(nine.shapes[0], 19, 1, { id: 'over' });
    const state = laidNine({ across: 2, down: 2 }, null, fx.v2({ ...nine, pieces: [...nine.pieces, over] }));
    const line = blocksLineOf(state, { across: '2', down: '2', setting: 'straight', layout: 'straight', plainFabricId: '', triangleFabricId: '' });
    assert.deepEqual(line({ across: '3' }), applicable('1 piece over the blocks stays where it is. 6 blocks, each 9″ × 9″. The quilt stays 36″ × 36″.', ['over']));
    assert.deepEqual(line({ down: '3' }).pieceIds, null, 'a piece beside the blocks is not shown');
  });
  test('repeat and change blocks: touching grids stay quiet, overlapping grids show only existing neighbors', () => {
    const square = fx.shape('square', { size: 3 });
    const pieces = [fx.at(square, 0, 0, { id: 'left' }), fx.at(square, 6, 0, { id: 'right' })];
    const start = quiltOf({ shapes: [square], pieces, quilt: { width: 9, height: 3 } });
    const one = (state, id) => fx.applied(state, Q.blocks.repeat(state, [id], { across: 1, down: 1 }, changeUid));
    const right = one(start, 'right');
    const repeat = (across) => Q.quiltTools.repeatText(right, ['left'], { across, down: '1' });
    assert.ok(!repeat('2').includes('overlap'));
    assert.ok(repeat('3').includes('overlap 1 piece in another grid'));
    const both = one(right, 'left'), id = both.layout.centre.grids[1].id;
    const preview = (across) => Q.quiltTools.changeBlocksLine(both, id, { across, down: '1', layout: 'straight' });
    assert.equal(preview('2').pieceIds, null);
    const overlapping = preview('3');
    assert.ok(overlapping.canApply && overlapping.text.includes('overlap 1 piece in another grid'), overlapping.text);
    assert.deepEqual(overlapping.pieceIds, ['right']);
    const change = Q.blocks.changeBlocks(both, id, { across: 3, down: 1 }, changeUid);
    assert.deepEqual(change.pieceIds, overlapping.pieceIds);
    const after = fx.applied(both, change);
    assert.equal(Q.cuttingPage.build(after).checks.find((c) => c.kind === 'duplicate').pieceIds.length, 1);
  });

  test('change lines while the layout is locked: untouched they say only fabrics can change, a fabric applies, and a layout answer is refused', () => {
    const laid = laidNine({ across: 3, down: 3, layout: 'alternate', plainFabricId: 'cream' }, { width: 2, fabricId: 'cream' });
    const state = { ...laid, locked: true };
    const sashing = sashingLineOf(state, { width: '2', cornerstones: false, fabricId: 'cream', cornerFabricId: '' });
    assert.deepEqual(sashing(), { ...NO_CHANGE_LINE, text: LOCKED_LINE });
    assert.deepEqual(sashing({ fabricId: 'navy' }), applicable('Cut sashing 2½″ wide.'));
    assert.deepEqual(sashing({ width: '3' }), refused(LOCKED_LINE));
    const blocks = blocksLineOf(state, { across: '3', down: '3', setting: 'straight', layout: 'alternate', plainFabricId: 'cream', triangleFabricId: '' });
    assert.deepEqual(blocks(), { ...NO_CHANGE_LINE, text: LOCKED_LINE });
    assert.equal(blocks({ plainFabricId: 'navy' }).canApply, true);
    assert.deepEqual(blocks({ across: '4' }), refused(LOCKED_LINE));
  });

  // The milestone 2 review, M3 and I2: Resize scales the sashing off the ruler, and the width box shows it as the dialog
  // writes inches ("about ⅝″"). Left as shown, the box keeps the width, even one past ½″ to 24″.
  test('change sashing line: a width Resize scaled off the ruler shows as the dialog writes inches; left as shown it keeps the width', () => {
    const sashed = laidNine({ across: 3, down: 3 }, { width: 2, fabricId: 'cream' });
    for (const [size, shown] of [[9, 'about ⅝″'], [7, 'about ½″']]) {
      const state = fx.applied(sashed, Q.resizeDesign.resize(sashed, size)), { width } = state.layout.centre.grids[0].sashing;
      assert.equal(Q.cutPlan.formatInches(width), shown, `${size}″ scales the sashing to ${width}″`);
      const line = sashingLineOf(state, { width: shown, cornerstones: false, fabricId: 'cream', cornerFabricId: '' });
      assert.deepEqual(line(), NO_CHANGE_LINE, `${size}″`);
      assert.equal(line({ fabricId: 'navy' }).canApply, true, `${size}″: ${line({ fabricId: 'navy' }).text}`);
    }
    const nine = fx.applied(sashed, Q.resizeDesign.resize(sashed, 9));
    const typed = sashingLineOf(nine, { width: '⅝', cornerstones: false, fabricId: 'cream', cornerFabricId: '' })();
    assert.ok(typed.canApply && typed.text.startsWith('Cut sashing 1⅛″ wide.'), typed.text);
  });

  // The review, I3: Change blocks takes away a grid it leaves laying nothing.
  test('change blocks line: counts that leave only an empty cell say the grid goes, and what the quilt becomes', () => {
    const laid = laidNine({ across: 2, down: 2 }), corner = laid.pieces.filter((p) => p.origin.kind === 'part' && p.origin.cell === 0).map((p) => p.id);
    const state = fx.applied(laid, Q.quiltEdits.removePieces(laid, corner));
    const line = blocksLineOf(state, { across: '2', down: '2', setting: 'straight', layout: 'straight', plainFabricId: '', triangleFabricId: '' });
    assert.deepEqual(line({ across: '1', down: '1' }), applicable('3 blocks go. The grid goes. The quilt becomes 9″ × 9″.'));
  });

  // The review, M6: while locked only the fabric lists answer, and a straight grid of copies shows none.
  test('change blocks line while the layout is locked: blocks with no fabric list to answer say so', () => {
    const locked = (state) => ({ ...state, locked: true });
    const straight = locked(laidNine({ across: 3, down: 3 }));
    const form = { across: '3', down: '3', setting: 'straight', layout: 'straight', plainFabricId: '', triangleFabricId: '' };
    assert.deepEqual(blocksLineOf(straight, form)(), { ...NO_CHANGE_LINE, text: 'The layout is locked: these blocks have no fabric to change here' });
    const onPoint = locked(laidNine({ across: 2, down: 2, setting: 'onPoint', triangleFabricId: 'navy' }));
    assert.deepEqual(blocksLineOf(onPoint, { ...form, across: '2', down: '2', setting: 'onPoint', triangleFabricId: 'navy' })(), { ...NO_CHANGE_LINE, text: LOCKED_LINE },
      'on point the setting triangles have a fabric list');
  });

  // Where Change is found (design §9.3, task 2.3): the side panel names what laid the selection and offers its Change;
  // the Quilt panel lists every node's Change.
  const kindIds = (state, kind) => state.pieces.filter((p) => p.origin.kind === kind).map((p) => p.id);
  const sashingChange = (node) => ({ tool: 'changeSashing', node, name: 'Sashing', label: 'Change sashing…' });
  const blocksChange = (node, name) => ({ tool: 'changeBlocks', node, name, label: 'Change blocks…' });
  // `state` with the pieces of its first grid's first copy pasted as a second grid of one block, at (40, 40).
  function pastedOnce(state) {
    const copy = state.pieces.filter((p) => p.origin.kind === 'part' && p.origin.cell === 0).map((p) => p.id);
    return fx.applied(state, Q.quiltEdits.paste(state, Q.quiltEdits.clipboardOf(state, copy), { at: [40, 40] }, changeUid));
  }

  test('where Change is found: a sashing strip or cornerstone shows "Sashing" and "Change sashing…"; a part, a plain block and a setting triangle show Change blocks with the grid\'s own count', () => {
    const change = (state, ids) => Q.quiltTools.selectionChange(state, ids);
    const sashed = laidNine({ name: 'Nine Patch', across: 3, down: 3 }, { width: 2, cornerstones: true }), gridId = firstGridId(sashed);
    assert.deepEqual(change(sashed, kindIds(sashed, 'strip').slice(0, 1)), sashingChange(gridId), 'a strip');
    assert.deepEqual(change(sashed, kindIds(sashed, 'cornerstone').slice(0, 1)), sashingChange(gridId), 'a cornerstone');
    assert.deepEqual(change(sashed, kindIds(sashed, 'part').slice(0, 1)), blocksChange(gridId, 'Nine Patch: 9 linked blocks'), 'a part');
    const two = pastedOnce(sashed), [, pasted] = two.layout.centre.grids;
    assert.deepEqual(change(two, kindIds(two, 'part').slice(0, 1)), blocksChange(gridId, 'Nine Patch: 9 linked blocks'), "this grid's copies, not the pasted one's");
    const pastedPart = two.pieces.find((p) => p.origin.node === pasted.id);
    assert.deepEqual(change(two, [pastedPart.id]), blocksChange(pasted.id, 'Nine Patch: 1 linked block'), 'the pasted grid of one block');
    const alternate = laidNine({ name: 'Nine Patch', across: 3, down: 3, layout: 'alternate', plainFabricId: null });
    assert.deepEqual(change(alternate, kindIds(alternate, 'plain').slice(0, 2)), blocksChange(firstGridId(alternate), 'Nine Patch: 5 linked blocks'), 'plain blocks');
    const onPoint = laidNine({ name: 'Nine Patch', across: 2, down: 2, setting: 'onPoint', triangleFabricId: null });
    const triangles = kindIds(onPoint, 'triangle');
    assert.deepEqual(change(onPoint, triangles), blocksChange(firstGridId(onPoint), 'Setting triangles'), 'setting triangles alone');
    assert.deepEqual(change(onPoint, [...triangles, ...kindIds(onPoint, 'part')]), blocksChange(firstGridId(onPoint), 'Nine Patch: 5 linked blocks'),
      'triangles with blocks name the blocks');
  });

  test('where Change is found: a cell piece of a pieced grid, and a selection spanning two nodes or a sashing strip and a block of one grid, show none', () => {
    const change = (state, ids) => Q.quiltTools.selectionChange(state, ids);
    const nine = fx.v2(fx.nine());
    const pieced = fx.applied(nine, Q.borders.addSashing(nine, { cols: 3, rows: 3, width: 1, cornerstones: false, fabricId: null, cornerFabricId: null }, changeUid));
    assert.equal(change(pieced, kindIds(pieced, 'cell').slice(0, 1)), null, 'a cell piece of a pieced grid');
    assert.deepEqual(change(pieced, kindIds(pieced, 'strip').slice(0, 1)), sashingChange(firstGridId(pieced)), 'its strips offer Change sashing');
    const sashed = laidNine({ name: 'Nine Patch', across: 3, down: 3 }, { width: 2 });
    assert.equal(change(sashed, [kindIds(sashed, 'strip')[0], kindIds(sashed, 'part')[0]]), null, 'a sashing strip and a block of one grid');
    const two = pastedOnce(sashed), [first, second] = two.layout.centre.grids.map((grid) => two.pieces.find((p) => p.origin.node === grid.id).id);
    assert.equal(change(two, [first, second]), null, 'blocks of two grids');
  });

  test("where Change is found: the Quilt panel lists each grid's sashing, then its blocks, each with its Change; a pieced grid its sashing only", () => {
    const sashed = laidNine({ name: 'Nine Patch', across: 3, down: 3 }, { width: 2 }), gridId = firstGridId(sashed);
    assert.deepEqual(Q.quiltTools.changeList(sashed), [sashingChange(gridId), blocksChange(gridId, 'Nine Patch: 9 linked blocks')]);
    const two = pastedOnce(sashed), [, pasted] = two.layout.centre.grids;
    assert.deepEqual(Q.quiltTools.changeList(two),
      [sashingChange(gridId), blocksChange(gridId, 'Nine Patch: 9 linked blocks'), blocksChange(pasted.id, 'Nine Patch: 1 linked block')]);
    const nine = fx.v2(fx.nine());
    const pieced = fx.applied(nine, Q.borders.addSashing(nine, { cols: 3, rows: 3, width: 1, cornerstones: false, fabricId: null, cornerFabricId: null }, changeUid));
    assert.deepEqual(Q.quiltTools.changeList(pieced), [sashingChange(firstGridId(pieced))]);
    assert.deepEqual(Q.quiltTools.changeList(nine), [], 'a quilt of loose pieces has none');
  });

  // The review, M5: an Alternate grid whose every copy was deleted still lays its plain blocks.
  test('where Change is found: a grid with no linked block left is named "no linked blocks", not "0 linked blocks"', () => {
    const alternate = laidNine({ name: 'Nine Patch', across: 3, down: 3, layout: 'alternate', plainFabricId: null });
    const bare = fx.applied(alternate, Q.quiltEdits.removePieces(alternate, kindIds(alternate, 'part'))), gridId = firstGridId(bare);
    assert.deepEqual(Q.quiltTools.changeList(bare), [blocksChange(gridId, 'Nine Patch: no linked blocks')]);
    assert.deepEqual(Q.quiltTools.selectionChange(bare, kindIds(bare, 'plain').slice(0, 1)), blocksChange(gridId, 'Nine Patch: no linked blocks'));
  });

  test('change done: Change sashing, Change blocks, Remove sashing and Unlink say what they did', () => {
    const D = Q.quiltTools.doneText;
    assert.equal(D('changeSashing', { quilt: {} }), 'Sashing changed — Ctrl+Z to undo');
    assert.equal(D('changeBlocks', { quilt: {} }), 'Blocks changed — Ctrl+Z to undo');
    assert.equal(D('removeSashing', { quilt: {} }), 'Sashing removed — Ctrl+Z to undo');
    assert.equal(D('unlink', { quilt: {} }), 'Unlinked — Ctrl+Z to undo');
  });

  // Change border (design §9.3, task 3.2): the Add border dialog reopened on a border, and where its Change is found.

  // full() with Navy and Cream in the library, inside borders of these widths, innermost first, each in Cream.
  function framedFull(...widths) {
    let state = { ...full(), fabrics: [fx.fabric('Navy', 'navy'), fx.fabric('Cream', 'cream')] };
    for (const width of widths) state = fx.applied(state, Q.borders.addBorder(state, { width, fabricId: 'cream' }, changeUid));
    return state;
  }
  // The Change border dialog's line for border `index`, filled in from the border as opened unless `form` says otherwise.
  const borderLineOf = (state, index, opened) => (form = {}) => Q.quiltTools.changeBorderLine(state, index, { ...opened, ...form });
  const borderChange = (border, name) => ({ tool: 'changeBorder', node: 'border:' + border, name, label: 'Change border…' });
  const stripIds = (state, i) => state.pieces.filter((p) => p.origin.node === 'border:' + i).map((p) => p.id);

  test('change border line: the model\'s refusals, "No change yet" waiting with no refusal colour, and the cut and size a width makes', () => {
    const state = framedFull(4), line = borderLineOf(state, 0, { width: '4″', fabricId: 'cream' });
    assert.deepEqual(line(), NO_CHANGE_LINE);
    assert.deepEqual(line({ width: '4' }), NO_CHANGE_LINE, 'the width it has, typed');
    assert.deepEqual(line({ width: '6' }), applicable('Cut strips 6½″ wide. The quilt becomes 48″ × 60″.'));
    assert.deepEqual(line({ fabricId: 'navy' }), applicable('Cut strips 4½″ wide.'), 'a fabric leaves the quilt its size');
    assert.deepEqual(line({ width: '30' }), refused('Border width: ½″ to 24″'));
    assert.deepEqual(line({ width: 'wide' }), refused('Type a size such as 2.5 or 2 1/2'));
  });

  test('change border line: Mixed fabrics keeps each strip\'s own, a fabric takes it and the line says so first; while locked only a fabric applies', () => {
    const state = framedFull(4), own = fx.applied(state, Q.quiltEdits.assignFabric(state, stripIds(state, 0).slice(0, 1), 'navy'));
    const mixed = borderLineOf(own, 0, { width: '4″', fabricId: 'mixed' });
    assert.deepEqual(mixed(), NO_CHANGE_LINE);
    assert.deepEqual(mixed({ fabricId: 'cream' }), applicable('1 strip with its own fabric will take this one too. Cut strips 4½″ wide.'));
    const locked = borderLineOf({ ...state, locked: true }, 0, { width: '4″', fabricId: 'cream' });
    assert.deepEqual(locked(), { ...NO_CHANGE_LINE, text: LOCKED_LINE });
    assert.deepEqual(locked({ fabricId: 'navy' }), applicable('Cut strips 4½″ wide.'));
    assert.deepEqual(locked({ width: '5' }), refused(LOCKED_LINE));
  });

  test('where Change is found: a border\'s strips show "Border", "Inner border", "Outer border" or "Border 2 of 4, from the inside" and "Change border…"', () => {
    const change = (state, ids) => Q.quiltTools.selectionChange(state, ids);
    const one = framedFull(4);
    assert.deepEqual(change(one, stripIds(one, 0).slice(0, 1)), borderChange(0, 'Border'), 'the only border');
    const four = framedFull(1, 2, 3, 4);
    assert.deepEqual([0, 1, 2, 3].map((i) => change(four, stripIds(four, i))),
      [borderChange(0, 'Inner border'), borderChange(1, 'Border 2 of 4, from the inside'), borderChange(2, 'Border 3 of 4, from the inside'), borderChange(3, 'Outer border')]);
    assert.equal(change(four, [...stripIds(four, 0), ...stripIds(four, 1)]), null, 'strips of two borders');
  });

  test("where Change is found: the Quilt panel lists the borders from the inside out, after each grid's sashing and blocks", () => {
    const sashed = laidNine({ name: 'Nine Patch', across: 3, down: 3 }, { width: 2 }), gridId = firstGridId(sashed);
    const inner = fx.applied(sashed, Q.borders.addBorder(sashed, { width: 2, fabricId: null }, changeUid));
    const framedTwice = fx.applied(inner, Q.borders.addBorder(inner, { width: 3, fabricId: null }, changeUid));
    assert.deepEqual(Q.quiltTools.changeList(framedTwice),
      [sashingChange(gridId), blocksChange(gridId, 'Nine Patch: 9 linked blocks'), borderChange(0, 'Inner border'), borderChange(1, 'Outer border')]);
    assert.deepEqual(Q.quiltTools.changeList(framedFull(4)), [borderChange(0, 'Border')], 'a quilt of loose pieces lists its border');
  });

  // The borders cleanup (B1): a Change names its node by one string, the view's origin.node: a grid id or 'border:<i>'.
  test('changeList names each node by one string', () => {
    let state = laidNine({ name: 'Nine Patch', across: 3, down: 3 }, { width: 2 });
    const gridId = firstGridId(state);
    for (const width of [1, 2, 3]) state = fx.applied(state, Q.borders.addBorder(state, { width, fabricId: null }, changeUid));
    const changes = Q.quiltTools.changeList(state);
    assert.deepEqual(changes.map((change) => [change.tool, change.node]),
      [['changeSashing', gridId], ['changeBlocks', gridId], ['changeBorder', 'border:0'], ['changeBorder', 'border:1'], ['changeBorder', 'border:2']],
      "in the Quilt panel's order");
    assert.ok(changes.every((change) => !('border' in change) && !('gridId' in change)), 'no entry has a border or gridId key');
  });

  test('change done: Change border and Remove this border say what they did', () => {
    const D = Q.quiltTools.doneText;
    assert.equal(D('changeBorder', { quilt: {} }), 'Border changed — Ctrl+Z to undo');
    assert.equal(D('removeBorder', { quilt: {} }), 'Border removed — Ctrl+Z to undo');
    assert.equal(D('changeBorder', { quilt: { snapStep: 0.5 } }), 'Border changed. "Snap every" is now ½″ so pieces stay on the grid — Ctrl+Z undoes both');
  });
  // The milestone 3 review, M4: the pieces Remove leaves reaching outside the quilt, in the quilt check's words.
  test('change done: Remove this border says how many pieces now reach outside the quilt', () => {
    const D = Q.quiltTools.doneText;
    assert.equal(D('removeBorder', { quilt: {}, pieceIds: [] }), 'Border removed — Ctrl+Z to undo');
    assert.equal(D('removeBorder', { quilt: {}, pieceIds: ['a'] }), 'Border removed. 1 piece now reaches outside the quilt — Ctrl+Z to undo');
    assert.equal(D('removeBorder', { quilt: {}, pieceIds: ['a', 'b'] }), 'Border removed. 2 pieces now reach outside the quilt — Ctrl+Z to undo');
  });

  test('quilt-tools (R18c): borderLine and changeBorderLine describe 45° mitred border strips', () => {
    const sq12 = fx.shape('square', { size: 12 }, 'sq12');
    const base = fx.v2(fx.state({
      shapes: [sq12],
      fabrics: [fx.fabric('Cream', 'cream'), fx.fabric('Navy', 'navy')],
      quilt: { width: 12, height: 12 },
      pieces: [fx.at(sq12, 0, 0, { fabricId: 'cream' })],
    }));
    const addText = Q.quiltTools.borderText(base, '2', { mitred: true });
    assert.equal(addText, 'Cut mitred strips 2½″ wide. The quilt becomes 16″ × 16″.');
    let n = 0;
    const mitredState = fx.applied(base, Q.borders.addBorder(base, { width: 2, fabricId: 'cream', mitred: true }, (p) => p + ++n));
    const toggleOff = Q.quiltTools.changeBorderLine(mitredState, 0, { width: '2', fabricId: undefined, mitred: false });
    assert.deepEqual([toggleOff.isRefusal, toggleOff.canApply, toggleOff.text], [false, true, 'Cut strips 2½″ wide.']);

    // While layout is locked on a mitred border: toggling mitred refuses with LOCKED_LINE,
    // while changing fabric only allows and keeps the mitred strip wording.
    const lockedMitred = { ...mitredState, locked: true };
    const lockedToggle = Q.quiltTools.changeBorderLine(lockedMitred, 0, { width: '2″', fabricId: 'cream', mitred: false });
    assert.deepEqual(lockedToggle, refused(LOCKED_LINE));
    const lockedFabric = Q.quiltTools.changeBorderLine(lockedMitred, 0, { width: '2″', fabricId: 'navy', mitred: true });
    assert.deepEqual(lockedFabric, applicable('Cut mitred strips 2½″ wide.'));
  });
})();
