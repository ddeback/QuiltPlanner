// The gate's own quilts, laid with v0.7.1's own tools on its own page (capture.py --make-fixtures adds this after
// tests/cutting-fixtures.js). Every change goes through Q.quiltEdits.applyChange, and every quilt is saved with
// Q.store.exportProjectFile, so the files are what v0.7.1 writes. Dev tooling only: nothing here ships with the app.
(function () {
  'use strict';

  const SASHING = { cols: 3, rows: 3, width: 2, cornerstones: true, fabricId: 'cream', cornerFabricId: 'navy' };
  const PASTE_CORNER = [19, 1];

  // tests/cutting-fixtures.js gives every fabric one colour, so the canvas could not tell them apart: each fabric is
  // given its own colour, by name, before a quilt is opened and saved.
  const FABRIC_COLOURS = { Navy: '#1f3a5f', Cream: '#f3ead3', Teal: '#2a8c8c', One: '#b5462f', Two: '#e3c35a' };
  const coloured = (fabric) => {
    if (!FABRIC_COLOURS[fabric.name]) throw new Error(`no gate colour for fabric ${fabric.name}`);
    return { ...fabric, kind: 'color', color: FABRIC_COLOURS[fabric.name] };
  };

  // Opens a state, its fabrics coloured, as the app opens a file.
  const open = (state) =>
    Q.store.importProjectFile(JSON.stringify({ app: 'quilt-designer', version: 1, ...state, fabrics: state.fabrics.map(coloured) }));

  function apply(change, what) {
    const result = Q.quiltEdits.applyChange(change);
    if (!result.applied) throw new Error(`${what} refused: ${result.reason} ${result.message || ''}`);
    return change;
  }

  const repeatAnswers = (answers) => ({
    name: '', across: 3, down: 3, setting: 'straight', layout: 'straight', plainFabricId: null, triangleFabricId: null, ...answers,
  });

  const pieceIdsOf = (placed) => Q.store.state.pieces.filter((p) => p.block && p.block.placed === placed).map((p) => p.id);

  // A 6″ × 4″ block from fx.kiteBlock()'s shapes: the kite in Navy at (1.5, 1), its box 0 to 2 down, and four 2″ squares
  // in Cream, one beside it at (5, 1) and three in a row below it. No two pieces overlap.
  function rectangleBlock() {
    const { shapes, fabrics, pieces: [kite, square] } = fx.kiteBlock();
    const squares = [[5, 1], [1, 3], [3, 3], [5, 3]].map(([x, y], i) => ({ ...square, id: 'k' + (i + 2), x, y }));
    return { shapes, fabrics, pieces: [{ ...kite, y: 1 }, ...squares] };
  }

  // The block placed with fx.state, saved as it stands before Repeat, then repeated with the answers.
  function repeatedKites(answers, block = fx.kiteBlock()) {
    open(fx.state(block));
    const start = Q.store.exportProjectFile();
    const ids = Q.store.state.pieces.map((p) => p.id);
    apply(Q.blocks.repeat(Q.store.state, ids, answers, Q.store.uid), 'Repeat');
    return { start, answers };
  }

  // After a straight 3 × 3 of the block, `edit` lays the fixture's change, then the quilt is saved.
  function straightThen(edit, block) {
    const made = repeatedKites(repeatAnswers({}), block);
    if (edit) edit();
    return { ...made, quilt: Q.store.exportProjectFile() };
  }

  const repeatedWith = (answers) => () => ({ ...repeatedKites(repeatAnswers(answers)), quilt: Q.store.exportProjectFile() });

  function addSashing() {
    return apply(Q.borders.addSashing(Q.store.state, SASHING, Q.store.uid), 'Sashing');
  }

  // A copy of b9, pasted as the editor pastes it after the copied pieces, then moved so its box's top left is at corner.
  function pasteB9At([left, top]) {
    const b9 = pieceIdsOf('b9');
    const clipboard = JSON.parse(JSON.stringify(Q.store.state.pieces.filter((p) => b9.includes(p.id))));
    const pasted = apply(Q.quiltEdits.paste(Q.store.state, clipboard, { afterIds: b9, centre: [0, 0] }, Q.store.uid), 'Paste');
    apply(Q.quiltEdits.moveTo(Q.store.state, pasted.added, left, top), 'Move of the pasted block');
  }

  function boxCornerOf(placed) {
    const ids = pieceIdsOf(placed);
    const box = Q.borders.piecesBox({ ...Q.store.state, pieces: Q.store.state.pieces.filter((p) => ids.includes(p.id)) });
    return [box.minX, box.minY];
  }

  // b5's piece of k1's part in Cream, written into the saved file, as files from v0.6.0 can hold.
  function recolouredB5() {
    const made = straightThen(null);
    const data = JSON.parse(made.quilt);
    const k1 = data.pieces.find((p) => p.id === 'k1');
    const target = data.pieces.find((p) => p.block && p.block.placed === 'b5' && p.block.part === k1.block.part);
    target.fabricId = 'cream';
    return { ...made, quilt: JSON.stringify(data, null, 1) };
  }

  const GATE = {
    straight: repeatedWith({}),
    turned: repeatedWith({ layout: 'turned' }),
    alternate: repeatedWith({ layout: 'alternate', plainFabricId: 'cream' }),
    onpoint: repeatedWith({ across: 3, down: 2, setting: 'onPoint', triangleFabricId: 'navy' }),
    sashed: () => straightThen(addSashing),
    'sashed-moved': () => straightThen(() => {
      const strip = addSashing().added[0];
      apply(Q.quiltEdits.moveBy(Q.store.state, [strip], 1, 0), 'Move of a sashing strip');
    }),
    dragged: () => straightThen(() => apply(Q.quiltEdits.moveBy(Q.store.state, pieceIdsOf('b9'), 30, 0), 'Move of b9')),
    turned30: () => straightThen(() => apply(Q.quiltEdits.rotate(Q.store.state, pieceIdsOf('b5'), 30), 'Turn of b5')),
    pasted: () => straightThen(() => pasteB9At(PASTE_CORNER)),
    // Two blocks claim one cell: a copy of b9 lies exactly over b5.
    overlap: () => straightThen(() => pasteB9At(boxCornerOf('b5'))),
    // A rectangular block turned a quarter turn no longer covers its cell.
    rect90: () => straightThen(() => apply(Q.quiltEdits.rotate(Q.store.state, pieceIdsOf('b5'), 90), 'Turn of b5'), rectangleBlock()),
    recoloured: recolouredB5,
  };

  // A state saved as v0.7.1 saves it.
  const saved = (state) => {
    open(state);
    return Q.store.exportProjectFile();
  };
  const stateOfText = (text) => {
    const { app, version, ...state } = JSON.parse(text);
    return state;
  };

  const FX = {
    'fx-linked': () => saved(stateOfText(fx.linkedFile())),
    'fx-plain': () => saved(stateOfText(fx.plainFile())),
    'fx-nine': () => saved(fx.nine()),
    'fx-ninepatch': () => saved(fx.ninePatch(12)),
    'fx-hst': () => saved(fx.hstPairs(8, 4)),
    'fx-pinwheel': () => saved(fx.state(fx.pinwheelBlock())),
    'fx-kite': () => saved(fx.state(fx.kiteBlock())),
  };

  const SQUARES_SIDE = 60;
  function squares3600() {
    const sq1 = fx.shape('square', { size: 1 }, 'sq1');
    const pieces = fx.many(SQUARES_SIDE * SQUARES_SIDE, (i) => {
      const col = i % SQUARES_SIDE, row = Math.floor(i / SQUARES_SIDE);
      return fx.piece(sq1, { id: 'sq_' + (i + 1), x: col + 0.5, y: row + 0.5, fabricId: (col + row) % 2 ? 'cream' : 'navy' });
    });
    return fx.state({ shapes: [sq1], fabrics: [fx.fabric('Navy', 'navy'), fx.fabric('Cream', 'cream')], pieces,
      quilt: { width: SQUARES_SIDE, height: SQUARES_SIDE } });
  }

  function loose57600() {
    const st = fx.linked57600();
    const { blocks, ...quilt } = st.quilt;
    return { ...st, quilt, pieces: st.pieces.map(({ block, ...piece }) => piece) };
  }

  const TIMING = {
    'repeat-30x30': () => {
      repeatedKites(repeatAnswers({ across: 30, down: 30 }));
      return Q.store.exportProjectFile();
    },
    'squares-3600': () => saved(squares3600()),
    'linked-57600': () => saved(fx.linked57600()),
    'loose-57600': () => saved(loose57600()),
  };

  window.gateFixtures = {
    gateNames: Object.keys(GATE), fxNames: Object.keys(FX), timingNames: Object.keys(TIMING),
    gate: (name) => GATE[name](),
    fxQuilt: (name) => FX[name](),
    timingQuilt: (name) => TIMING[name](),
  };
})();
