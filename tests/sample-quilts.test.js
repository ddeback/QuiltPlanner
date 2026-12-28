/* Q.sampleQuilts (js/sample-quilts.js): a sample quilt's file as a change to an empty quilt, its card and its picture.
 * Q.sampleQuilts and Q.sampleQuiltFiles are read only when a test runs, so a missing script shows as failing tests. */
(function () {
  'use strict';

  const SAMPLES = [
    { file: 'patchwork-squares', name: 'Patchwork squares', line: 'A good first quilt: squares only.', width: 36, height: 45, pieces: 80, facts: '36″ × 45″ · 80 pieces' },
    { file: 'nine-patch', name: 'Nine Patch', line: 'Squares only: nine make a block.', width: 36, height: 48, pieces: 60, facts: '36″ × 48″ · 60 pieces' },
    { file: 'rail-fence', name: 'Rail Fence', line: 'Strips only, and no seams to match between blocks.', width: 36, height: 48, pieces: 144, facts: '36″ × 48″ · 144 pieces' },
    { file: 'log-cabin', name: 'Log Cabin', line: 'Strips sewn round a square: nothing to match.', width: 36, height: 48, pieces: 108, facts: '36″ × 48″ · 108 pieces' },
    { file: 'half-log-cabin', name: 'Half Log Cabin', line: 'Turned half log cabins: strips build four nested squares.', width: 40, height: 40, pieces: 144, facts: '40″ × 40″ · 144 pieces' },
    { file: 'pinwheel', name: 'Pinwheel', line: 'Triangles only: four half-square triangles spin into a pinwheel.', width: 40, height: 40, pieces: 128, facts: '40″ × 40″ · 128 pieces' },
    { file: 'churn-dash', name: 'Churn Dash', line: 'Adds triangles: two triangles make a square.', width: 36, height: 36, pieces: 153, facts: '36″ × 36″ · 153 pieces' },
    { file: 'sawtooth-star', name: 'Sawtooth Star', line: 'Adds flying geese: one big triangle with two small ones.', width: 36, height: 36, pieces: 153, facts: '36″ × 36″ · 153 pieces' },
    { file: 'hunters-star', name: "Hunter's Star", line: 'Two colours, turned blocks: squares and triangles form eight-point stars.', width: 48, height: 48, pieces: 384, facts: '48″ × 48″ · 384 pieces' },
    { file: 'ohio-star', name: 'Ohio Star', line: 'Harder: four triangles meet in the middle of a square.', width: 36, height: 36, pieces: 189, facts: '36″ × 36″ · 189 pieces' },
    { file: 'card-trick', name: 'Card Trick', line: 'Four overlapping cards: mixes half- and quarter-square triangles.', width: 48, height: 48, pieces: 384, facts: '48″ × 48″ · 384 pieces' },
    { file: 'irish-chain-on-point', name: 'Irish Chain On Point', line: 'Blocks turned on point, with setting triangles along the edges.', width: 42.4264, height: 42.4264, pieces: 241, facts: 'about 42⅜″ × about 42⅜″ · 241 pieces' },
    { file: 'tumbling-blocks', name: 'Tumbling Blocks', line: 'Hard, not a first quilt: three seams meet at a point.', width: 34.641, height: 36, pieces: 377, facts: 'about 34⅝″ × 36″ · 377 pieces' },
  ];
  const TUMBLING_BLOCKS_CHECK = 'info: 4 pieces need a template (Quarter diamond): print it at full size with Print templates';
  const EMPTY_QUILT_MESSAGE = 'A sample quilt goes on an empty quilt';
  const SOLIDS_MESSAGE = 'A sample quilt holds solid colours only';

  let n = 0;
  const uid = (p) => p + '-new' + (++n);
  const fileOf = (slug) => Q.sampleQuiltFiles.files[slug];
  // A sample file is format 3: its pieces are loose in the layout's centre, and its typed shapes hold no outline.
  const filePieces = (file) => file.layout.centre.pieces;
  const fileOutline = (shape) => shape.points ?? Q.geo.buildShape(shape.type, shape.params);
  const changeFrom = (state, file) => Q.sampleQuilts.changeFrom(state, file, uid);
  const lay = (state) => Q.sampleQuilts.changeFrom(state, Q.sampleQuiltFiles.files['tumbling-blocks'], uid);
  const copyOf = (file) => JSON.parse(JSON.stringify(file));
  const byId = (list) => new Map(list.map((item) => [item.id, item]));
  // A quilt held as a tree, as the store holds it.
  const quiltOf = (parts) => fx.design(fx.state(parts));
  // The state with the change applied by hand, as Q.quiltEdits.applyChange applies it, the quilt's name included: its
  // fields, fabrics and library shapes, the tree, and the view of it every reader draws from.
  function next(state, c) {
    const seen = Q.layout.view(c.tree, state.shapes.concat(c.shapes));
    return {
      ...state,
      name: typeof c.name === 'string' ? c.name : state.name,
      quilt: { ...state.quilt, ...c.quilt, width: seen.width, height: seen.height },
      fabrics: state.fabrics.concat(c.fabrics),
      shapes: seen.shapes,
      pieces: seen.pieces,
      ...c.tree,
    };
  }
  // The pieces a change lays, as the quilt draws them, without their origin; and the quilt's size after it.
  const piecesOf = (c) => Q.layout.view(c.tree, []).pieces.map(({ origin, ...piece }) => piece);
  const sizeOf = (c) => Q.layout.quiltSize(c.tree.layout);
  // The quilt with every piece gone and its libraries kept.
  const cleared = (state) => ({ ...state, pieces: [], ...Q.layout.emptyTree(state.quilt.width, state.quilt.height) });
  // A quilt holding the library a new project starts with. The store is left on that fresh quilt.
  function defaultLibrary({ shapes = [], fabrics = [], quilt = {} } = {}) {
    Q.store.newProject(false);
    return quiltOf({ shapes: Q.store.state.shapes.concat(shapes), fabrics: Q.store.state.fabrics.concat(fabrics), quilt });
  }
  const checkLines = (state) => Q.cuttingPage.build(state).checks.map((k) => `${k.level}: ${k.text}`);
  // The pieces counted by shape name, then fabric name.
  function countsOf(state) {
    const shapeName = new Map(state.shapes.map((s) => [s.id, s.name]));
    const fabricName = new Map(state.fabrics.map((f) => [f.id, f.name]));
    const counts = {};
    for (const p of state.pieces) {
      const byFabric = (counts[shapeName.get(p.shapeId)] = counts[shapeName.get(p.shapeId)] || {});
      byFabric[fabricName.get(p.fabricId)] = (byFabric[fabricName.get(p.fabricId)] || 0) + 1;
    }
    return counts;
  }
  const checksOf = (state) => Q.quiltChecks.run(state, Q.cutPlan.settings(state.quilt));

  // ---------------------------------------------------------------- cards
  test('sample quilts: the cards are the thirteen sample quilts in list order, with their names, lines and facts', () => {
    assert.deepEqual(Q.sampleQuilts.cards(), SAMPLES.map(({ file, name, line, facts }) => ({ file, name, line, facts })));
  });

  // ---------------------------------------------------------------- each sample on the default library
  for (const sample of SAMPLES) {
    test(`sample quilts: ${sample.name} lays on the default library`, () => {
      const state = defaultLibrary(), file = fileOf(sample.file);
      const stateBefore = JSON.stringify(state), fileBefore = JSON.stringify(file);
      const c = changeFrom(state, file), pieces = piecesOf(c);
      assert.equal(c.ok, true);
      assert.equal(pieces.length, sample.pieces);
      for (const axis of ['width', 'height'])
        assert.equal(c.tree.layout.centre[axis], file.layout.centre[axis], 'source centre ' + axis);
      assert.deepEqual(sizeOf(c), { width: sample.width, height: sample.height });
      assert.deepEqual(c.quilt, {}, 'only the size changes, and that is the tree\'s');
      assert.deepEqual(c.added, pieces.map((p) => p.id));
      const shapes = byId(state.shapes.concat(c.shapes)), fabrics = byId(state.fabrics.concat(c.fabrics));
      assert.ok(pieces.every((p) => shapes.has(p.shapeId) && fabrics.has(p.fabricId)), 'every piece names a shape and a fabric the quilt will hold');
      // In file order, with new ids, the file's outline and colour, and every other field as the file has it.
      const fileShapes = byId(file.shapes), fileFabrics = byId(file.fabrics);
      pieces.forEach((p, i) => {
        const { id, shapeId, fabricId, ...rest } = p;
        const { id: fileId, shapeId: fileShapeId, fabricId: fileFabricId, ...fileRest } = filePieces(file)[i];
        assert.ok(id.startsWith('pc-new') && id !== fileId, `piece ${i} has a new id`);
        const stored = c.tree.layout.centre.pieces[i];
        assert.deepEqual(stored, { ...fileRest, id, shapeId, fabricId }, `stored piece ${i}`);
        assert.deepEqual(rest, { ...fileRest, x: Q.geo.round(fileRest.x), y: Q.geo.round(fileRest.y) }, `displayed piece ${i}`);
        assert.pointsNear(shapes.get(shapeId).points, fileOutline(fileShapes.get(fileShapeId)), 1e-3, `piece ${i}'s outline`);
        assert.equal(fabrics.get(fabricId).color.toLowerCase(), fileFabrics.get(fileFabricId).color.toLowerCase(), `piece ${i}'s colour`);
      });
      assert.equal(JSON.stringify(state), stateBefore, 'the state given is unchanged');
      assert.equal(JSON.stringify(file), fileBefore, 'the file is unchanged');
      assert.deepEqual(checkLines(next(state, c)), sample.file === 'tumbling-blocks' ? [TUMBLING_BLOCKS_CHECK] : []);
    });
  }

  test('sample quilts: the default-palette samples bring no fabric to the default library', () => {
    const state = defaultLibrary();
    for (const sample of SAMPLES.filter((s) => s.file !== 'tumbling-blocks')) {
      assert.deepEqual(changeFrom(state, fileOf(sample.file)).fabrics, [], sample.file);
    }
  });

  test('sample quilts: the cutting settings and the grid stay as they were', () => {
    const state = defaultLibrary({ quilt: { seamAllowance: 0.375, showGrid: false } });
    const after = next(state, changeFrom(state, fileOf('churn-dash')));
    assert.deepEqual([after.quilt.seamAllowance, after.quilt.showGrid], [0.375, false]);
  });

  test('sample quilts: a quilt with pieces is refused and left alone', () => {
    const sq = fx.shape('square', { size: 3 }), state = quiltOf({ shapes: [sq], pieces: [fx.at(sq, 0, 0)] });
    const before = JSON.stringify(state);
    for (const sample of SAMPLES) {
      assert.deepEqual(changeFrom(state, fileOf(sample.file)), { ok: false, message: EMPTY_QUILT_MESSAGE }, sample.file);
    }
    assert.equal(JSON.stringify(state), before);
  });

  // ---------------------------------------------------------------- the library the quilter already has
  test('sample quilts: the quilter\'s own fabric and shape stay in the library', () => {
    const print = { id: 'own-print', name: 'Own print', kind: 'image', dataUrl: 'data:,', imgW: 1, imgH: 1, widthIn: 1 };
    const drawn = fx.custom([[0, 0], [5, 0], [1, 3]], 'Own shape', 'own-shape');
    const state = defaultLibrary({ shapes: [drawn], fabrics: [print] });
    const after = next(state, changeFrom(state, fileOf('ohio-star')));
    assert.ok(after.fabrics.includes(print) && after.shapes.includes(drawn));
    assert.ok(state.fabrics.every((f) => after.fabrics.includes(f)) && state.shapes.every((s) => after.shapes.includes(s)));
  });

  test('sample quilts: a second lay adds no fabrics or shapes', () => {
    const state = defaultLibrary();
    for (const sample of SAMPLES) {
      const emptied = cleared(next(state, changeFrom(state, fileOf(sample.file))));
      const again = changeFrom(emptied, fileOf(sample.file));
      assert.deepEqual([again.fabrics, again.shapes], [[], []], sample.file);
    }
  });

  test('sample quilts: a fabric is matched by colour, under another name and in another case', () => {
    const state = quiltOf({ fabrics: [{ id: 'dark', name: 'Midnight', kind: 'color', color: '#22344F' }] });
    const c = changeFrom(state, fileOf('nine-patch'));
    assert.deepEqual(c.fabrics.map(({ id, ...rest }) => rest), [{ name: 'Cream', kind: 'color', color: '#f3ead8' }]);
    const navy = filePieces(fileOf('nine-patch')).filter((p) => p.fabricId === 'fabric-navy').length;
    assert.equal(piecesOf(c).filter((p) => p.fabricId === 'dark').length, navy, 'every navy piece is cut from Midnight');
  });

  test('sample quilts: a new fabric whose name is taken gets a number', () => {
    const c = lay(quiltOf({ fabrics: [{ id: 'old', name: 'Rust', kind: 'color', color: '#aa0000' }] }));
    assert.deepEqual(c.fabrics.map((f) => f.name), ['Pine green', 'Rust 2', 'Ink navy']);
  });

  test('sample quilts: an image fabric is never matched, even of the same name', () => {
    const state = quiltOf({ fabrics: [{ id: 'img', name: 'Rust', kind: 'image', color: '#b46b43', dataUrl: 'data:,' }] });
    const c = lay(state);
    assert.deepEqual(c.fabrics.map((f) => [f.name, f.color]), [['Pine green', '#3e6554'], ['Rust 2', '#b46b43'], ['Ink navy', '#26385c']]);
    assert.ok(piecesOf(c).every((p) => p.fabricId !== 'img'));
  });

  test('sample quilts: a new fabric\'s colour is written in lower case', () => {
    const file = copyOf(fileOf('nine-patch'));
    file.fabrics[0].color = '#ABCDEF';
    assert.equal(changeFrom(quiltOf(), file).fabrics[0].color, '#abcdef');
  });

  test('sample quilts: a shape the library lacks is added with its type and params', () => {
    const c = changeFrom(defaultLibrary(), fileOf('churn-dash'));
    const hst = c.shapes.find((s) => s.name === 'Half-square triangle 4″');
    assert.deepEqual([hst.type, hst.params, hst.points], ['hst', { size: 4 }, [[0, 0], [4, 0], [0, 4]]]);
  });

  test('sample quilts: a matching typed shape is reused, and one with damaged points passed over', () => {
    const state = defaultLibrary(), diamond = state.shapes.find((s) => s.name === '60° diamond');
    const reused = lay(state);
    assert.ok(!reused.shapes.some((s) => s.name === '60° diamond'), 'the library\'s diamond is not added again');
    assert.equal(piecesOf(reused).filter((p) => p.shapeId === diamond.id).length, 345);
    const damaged = { ...fx.shape('diamond', { w: 2, h: 3.4641 }, 'damaged'), points: null };
    const passedOver = lay(quiltOf({ shapes: [damaged] }));
    assert.ok(passedOver.shapes.some((s) => s.name === '60° diamond'));
    assert.ok(piecesOf(passedOver).every((p) => p.shapeId !== 'damaged'));
  });

  test('sample quilts: an unused drawn triangle cannot change the Pinwheel cuts or purchases', () => {
    const drawn = fx.custom([[0, 0], [5, 0], [0, 5]]);
    const state = quiltOf({ shapes: [drawn] });
    const laid = next(state, changeFrom(state, fileOf('pinwheel')));
    const guide = Q.production.build(laid);
    assert.deepEqual(guide.fabrics.map(({ rows: [row], amount }) =>
      [row.recipe.kind, row.cuts, row.strips, amount.value]), [
      ['square-cut', 32, 6, 1.125], ['square-cut', 32, 6, 1.125],
    ]);
    assert.ok(laid.shapes.includes(drawn));
    assert.deepEqual(changeFrom(cleared(laid), fileOf('pinwheel')).shapes, []);
  });

  test('sample quilts: a custom file shape is added as a custom shape', () => {
    const file = copyOf(fileOf('tumbling-blocks'));
    Object.assign(file.shapes.find((s) => s.name === 'Half diamond'), { type: 'custom', params: null, points: [[0, 0], [3.4641, 0], [1.7321, 1]] });   // no sample file holds a custom shape
    const half = changeFrom(quiltOf(), file).shapes.find((s) => s.name === 'Half diamond');
    assert.deepEqual([half.type, half.params, half.points], ['custom', null, [[0, 0], [3.4641, 0], [1.7321, 1]]]);
  });

  test('sample quilts: laid pieces and added shapes hold copies of the file\'s fill and params, not the objects themselves', () => {
    const file = fileOf('churn-dash'), c = changeFrom(quiltOf(), file);
    piecesOf(c).forEach((p, i) => {
      assert.ok(p.fill !== filePieces(file)[i].fill, `piece ${i}'s fill is not the file's object`);
      assert.deepEqual(p.fill, filePieces(file)[i].fill, `piece ${i}'s fill`);
    });
    assert.ok(c.shapes.length > 0 && c.shapes.every((s) => s.type !== 'custom'), 'churn-dash adds typed shapes');
    for (const shape of c.shapes) {
      const fileShape = file.shapes.find((s) => s.name === shape.name);
      assert.ok(shape.params !== fileShape.params, `${shape.name}'s params are not the file's object`);
      assert.deepEqual(shape.params, fileShape.params, `${shape.name}'s params`);
    }
  });

  test('sample quilts: a file with an image fabric in use is refused', () => {
    const file = copyOf(fileOf('churn-dash'));
    file.fabrics[0] = { ...file.fabrics[0], kind: 'image', dataUrl: 'data:,' };
    assert.deepEqual(changeFrom(quiltOf(), file), { ok: false, message: SOLIDS_MESSAGE });
  });

  test('sample quilts: an untitled quilt takes the sample\'s name, a named one keeps its own', () => {
    const untitled = changeFrom({ ...quiltOf(), name: 'Untitled quilt' }, fileOf('log-cabin'));
    assert.equal(untitled.name, 'Log Cabin');
    assert.equal(next({ ...quiltOf(), name: 'Untitled quilt' }, untitled).name, 'Log Cabin');
    const named = changeFrom(quiltOf(), fileOf('log-cabin'));
    assert.ok(!('name' in named), 'no name on "Test quilt"');
  });

  // ---------------------------------------------------------------- picture
  test('sample quilts: the picture draws one polygon per piece, in the quilt\'s own size', () => {
    for (const sample of SAMPLES) {
      const svg = Q.sampleQuilts.picture(fileOf(sample.file));
      assert.ok(svg.startsWith(`<svg viewBox="0 0 ${sample.width} ${sample.height}" aria-hidden="true" focusable="false">`), sample.file);
      assert.equal(svg.split('<polygon').length - 1, sample.pieces, sample.file);
    }
  });

  test('sample quilts: the picture draws the pieces in piece order, each filled with its fabric\'s colour', () => {
    const file = fileOf('nine-patch'), shapes = byId(file.shapes), colours = new Map(file.fabrics.map((f) => [f.id, f.color]));
    assert.ok(new Set(filePieces(file).map((p) => p.fabricId)).size >= 2, 'nine-patch holds pieces of two fabrics');
    const polygons = [...Q.sampleQuilts.picture(file).matchAll(/<polygon points="([^"]*)" fill="([^"]*)"\/>/g)];
    assert.equal(polygons.length, filePieces(file).length);
    filePieces(file).forEach((p, i) => {
      const [, points, fill] = polygons[i];
      assert.equal(fill, colours.get(p.fabricId), `polygon ${i}'s fill`);
      const drawn = points.split(' ').map((xy) => xy.split(',').map(Number));
      assert.pointsNear(drawn, Q.geo.pieceWorldPoints(p, { points: fileOutline(shapes.get(p.shapeId)) }), 1e-3, `polygon ${i} is piece ${i}`);
    });
  });

  // A format 3 file holds the sizes of a typed shape and not its outline, so the cards and the pictures build it.
  test('sample quilts: the sample picker\'s cards and pictures draw from Format 3 files', () => {
    for (const sample of SAMPLES) {
      const file = fileOf(sample.file);
      assert.equal(file.version, 3, `${sample.file} is a version 3 file`);
      assert.ok(!('pieces' in file) && !('width' in file.quilt), `${sample.file} holds no flat piece list and no size of the quilt's own`);
      assert.ok(file.shapes.every((s) => s.type === 'custom' || !('points' in s)), `${sample.file}'s typed shapes hold no outline`);
      assert.equal(Q.sampleQuilts.cards().find((card) => card.file === sample.file).facts, sample.facts, `${sample.file}'s card`);
      // Each polygon is the piece the sample lays, outline and place.
      const state = defaultLibrary(), laid = next(state, changeFrom(state, file));
      const outlines = new Map(laid.shapes.map((s) => [s.id, s]));
      const drawn = [...Q.sampleQuilts.picture(file).matchAll(/<polygon points="([^"]*)"/g)].map((m) => m[1].split(' ').map((xy) => xy.split(',').map(Number)));
      assert.equal(drawn.length, laid.pieces.length, `${sample.file}'s polygons`);
      laid.pieces.forEach((p, i) => assert.pointsNear(drawn[i], Q.geo.pieceWorldPoints(p, outlines.get(p.shapeId)), 1e-3, `${sample.file}: polygon ${i}`));
    }
  });

  test('sample quilts: the picture escapes what the file holds', () => {
    const file = copyOf(fileOf('nine-patch'));
    file.fabrics[0].color = '"><script>';
    assert.ok(!Q.sampleQuilts.picture(file).includes('<script'));
  });

  // ---------------------------------------------------------------- Tumbling Blocks (from tests/samples.test.js)
  test('sample quilts: Tumbling Blocks lays 377 pieces on an empty quilt', () => {
    const state = quiltOf(), before = JSON.stringify(state);
    const c = lay(state), pieces = piecesOf(c);
    assert.equal(c.ok, true);
    assert.deepEqual(sizeOf(c), { width: 34.641, height: 36 });
    assert.equal(pieces.length, 377);
    assert.deepEqual(c.added, pieces.map((p) => p.id));
    const fabricIds = new Set(c.fabrics.map((f) => f.id));
    assert.ok(pieces.every((p) => p.scale === 1 && fabricIds.has(p.fabricId)));
    assert.equal(JSON.stringify(state), before, 'the state given is unchanged');
    // the grain of a whole diamond follows its face: tops lie flat, left faces stand at 150°, right faces at 30°
    const turnOf = new Map(c.shapes.map((s) => [s.id, s.name]));
    const rotations = (name) => [...new Set(pieces.filter((p) => c.fabrics.find((f) => f.id === p.fabricId).name === name && turnOf.get(p.shapeId) === '60° diamond').map((p) => p.rotation))];
    assert.deepEqual([rotations('Pine green'), rotations('Rust'), rotations('Ink navy')], [[90], [150], [30]]);
  });
  test('sample quilts: Tumbling Blocks, the counts by shape and fabric', () => {
    const state = quiltOf();
    assert.deepEqual(countsOf(next(state, lay(state))), {
      '60° diamond': { Rust: 120, 'Ink navy': 120, 'Pine green': 105 },
      'Equilateral triangle 2″': { 'Pine green': 10 },
      'Half diamond': { 'Pine green': 18 },
      'Quarter diamond': { 'Pine green': 4 },
    });
  });
  test('sample quilts: Tumbling Blocks brings its fabrics and shapes', () => {
    const c = lay(quiltOf());
    assert.deepEqual(c.fabrics.map(({ id, ...rest }) => rest), [
      { name: 'Pine green', kind: 'color', color: '#3e6554' },
      { name: 'Rust', kind: 'color', color: '#b46b43' },
      { name: 'Ink navy', kind: 'color', color: '#26385c' },
    ]);
    assert.deepEqual(c.shapes.map((s) => [s.name, s.type, s.params]), [
      ['60° diamond', 'angleDiamond', { side: 2, angle: 60 }],
      ['Equilateral triangle 2″', 'equilateral', { size: 2 }],
      ['Half diamond', 'halfDiamond', { side: 2 }],
      ['Quarter diamond', 'quarterDiamond', { side: 2 }],
    ]);
  });
  test('sample quilts: Tumbling Blocks tiles', () => {
    const state = quiltOf(), after = next(state, lay(state));
    assert.deepEqual(checksOf(after), []);
    const shapeById = new Map(after.shapes.map((s) => [s.id, s]));
    const area = after.pieces.reduce((sum, p) => sum + Q.geo.polygonArea(Q.geo.pieceWorldPoints(p, shapeById.get(p.shapeId))), 0);
    assert.near(area, 34.641 * 36, 0.05, 'the pieces add up to the quilt\'s area');
  });
  const HALF_DIAMOND_ROW = '18 half diamonds (from a 60° diamond), finish 2″ on the short sides';
  test('sample quilts: Tumbling Blocks, the cutting guide has cuts and no warning', () => {
    const state = quiltOf(), after = next(state, lay(state)), g = Q.cuttingPage.build(after);
    assert.deepEqual(g.checks.map((k) => [k.kind, k.level]), [['template', 'info']]);
    assert.equal(g.checks[0].pieceIds.length, 4);
    const mainsOf = (fabric) => fabric.rows.map((row) => Q.cuttingPage.rowText(row, g.settings).main);
    const rust = g.fabrics.find((f) => f.name === 'Rust');
    assert.deepEqual(Q.cuttingPage.rowText(rust.rows[0], g.settings), {
      main: '120 diamonds (60°), finish 2″ on each side',
      detail: '8 strips 2¼″ × width of fabric. 8 strips × 15 = 120 diamonds; trim each strip to 2.2321″ using the gauge in Print templates before slicing; trim the strip end at 60°, then cut slices 2.2321″ wide, measured square to the angled edge',
    });
    const pine = mainsOf(g.fabrics.find((f) => f.name === 'Pine green'));
    assert.ok(pine.includes('10 triangles (60°), finish 2″ on each side'));
    assert.ok(pine.includes(HALF_DIAMOND_ROW), pine.join(' | '));
    assert.equal(Q.cuttingPage.neededTextByFabric(after).get(after.fabrics.find((f) => f.name === 'Pine green').id), '⅞ yd');   // 1 yd while the half diamonds were templates
  });
  // What the guide prints for Pine green, the fabric of the half and quarter diamonds.
  function pineRows(state) {
    const g = Q.cuttingPage.build(state), pine = g.fabrics.find((f) => f.name === 'Pine green');
    return pine.rows.map((row) => Q.cuttingPage.rowText(row, g.settings).main);
  }
  const quarterRows = (state) => pineRows(state).filter((main) => main.includes('Quarter diamond'));
  test('sample quilts: Tumbling Blocks, on a fresh library the quarter diamond rows name the diamond side', () => {
    const state = quiltOf(), after = next(state, lay(state));
    assert.deepEqual(quarterRows(after), [
      '2 Quarter diamond pieces (diamond side 2″): cut with a template',
      '2 Quarter diamond pieces (diamond side 2″): cut with a template, reversed: turn the template over',
    ]);
  });
  test('sample quilts: Tumbling Blocks keeps legacy shapes and adds missing typed diamonds only once', () => {
    const state = quiltOf({ shapes: [
      fx.shape('diamond', { w: 2, h: 3.4641 }),
      fx.shape('equilateral', { size: 2 }),
      fx.custom([[0, 0], [3.4641, 0], [1.7321, 1]], 'Half diamond'),
      fx.custom([[0, 0], [1.7321, 0], [0, 1]], 'Quarter diamond'),
    ] });
    const c = lay(state), after = next(state, c);
    assert.deepEqual(c.shapes.map(s => s.type), ['angleDiamond', 'halfDiamond', 'quarterDiamond']);
    assert.ok(state.shapes.every(shape => after.shapes.includes(shape)));
    assert.deepEqual(lay(cleared(after)).shapes, []);
    assert.deepEqual(checkLines(after), [TUMBLING_BLOCKS_CHECK]);
    assert.ok(pineRows(after).includes(HALF_DIAMOND_ROW));
    const fresh = quiltOf();
    assert.deepEqual(quarterRows(after), quarterRows(next(fresh, lay(fresh))));
  });
  test('sample quilts: Tumbling Blocks, the default library\'s 60° diamond, half diamond and quarter diamond are reused', () => {
    const state = quiltOf({ shapes: Q.store.defaultShapes() });
    const libraryId = (name) => state.shapes.find((s) => s.name === name).id;
    const c = lay(state);
    assert.deepEqual(c.shapes.map((s) => s.name), ['Equilateral triangle 2″']);
    assert.equal(piecesOf(c).filter((p) => p.shapeId === libraryId('60° diamond')).length, 345);
    for (const name of ['Half diamond', 'Quarter diamond']) {
      assert.ok(piecesOf(c).some((p) => p.shapeId === libraryId(name)), `${name}: the library's own is used`);
    }
  });
  test('sample quilts: Tumbling Blocks, a quilt with pieces is refused', () => {
    const sq = fx.shape('square', { size: 3 }), state = quiltOf({ shapes: [sq], pieces: [fx.at(sq, 0, 0)] });
    assert.deepEqual(lay(state), { ok: false, message: 'A sample quilt goes on an empty quilt' });
  });
  test('sample quilts: Tumbling Blocks, a second try adds no fabrics or shapes', () => {
    const state = quiltOf(), emptied = cleared(next(state, lay(state)));
    const again = lay(emptied);
    assert.deepEqual([again.fabrics, again.shapes], [[], []]);
    assert.equal(piecesOf(again).length, 377);
  });
  test('sample quilts: Tumbling Blocks, fabrics match by colour, and a taken name gets a number', () => {
    const forest = { id: 'forest', kind: 'color', color: '#3E6554', name: 'Forest' };
    const reused = lay(quiltOf({ fabrics: [forest] }));
    assert.deepEqual(reused.fabrics.map((f) => f.name), ['Rust', 'Ink navy'], 'Forest is not added again');
    assert.equal(piecesOf(reused).filter((p) => p.fabricId === 'forest').length, 105 + 10 + 18 + 4, 'every green piece is cut from Forest');
    const taken = lay(quiltOf({ fabrics: [{ id: 'old', kind: 'color', color: '#aa0000', name: 'Rust' }] }));
    assert.deepEqual(taken.fabrics.map((f) => f.name), ['Pine green', 'Rust 2', 'Ink navy']);
    const printed = lay(quiltOf({ fabrics: [{ id: 'img', kind: 'image', color: '#3e6554', name: 'Print', dataUrl: 'data:,' }] }));
    assert.deepEqual(printed.fabrics.map((f) => f.name), ['Pine green', 'Rust', 'Ink navy'], 'an image fabric is never matched');
  });
  test('sample quilts: Tumbling Blocks, a changed library still gets a quilt that tiles', () => {
    const diamond = fx.shape('angleDiamond', { angle: 60, side: 2 });
    const withDiamond = quiltOf({ shapes: [diamond] }), c = lay(withDiamond);
    assert.equal(c.shapes.length, 3);
    assert.equal(piecesOf(c).filter((p) => p.shapeId === diamond.id).length, 345);
    const edited = quiltOf({ shapes: [fx.shape('diamond', { w: 3, h: 5 }), { id: 'bad', name: 'x', type: 'custom', params: null, points: 'x' }] });
    const changed = lay(edited);
    assert.equal(changed.shapes.length, 4);
    assert.deepEqual(checksOf(next(edited, changed)), []);
  });
  test('sample quilts: Tumbling Blocks, only the size changes on the quilt', () => {
    const c = lay(quiltOf());
    assert.deepEqual([c.quilt, sizeOf(c)], [{}, { width: 34.641, height: 36 }]);
  });
  test('sample quilts: a sample laid on an empty quilt gives the sample\'s tree, its pieces loose in the centre in file order', () => {
    const c = changeFrom(defaultLibrary(), fileOf('nine-patch')), { blocks, layout: { centre, borders }, order } = c.tree;
    assert.deepEqual([blocks, borders, centre.grids, centre.width, centre.height], [[], [], [], 36, 48]);
    assert.deepEqual([order, centre.pieces.map((p) => p.id)], [c.added, c.added]);
    assert.ok(centre.pieces.every((p) => !('origin' in p)), 'a stored piece carries no origin');
  });
  // Each sample laid covers its quilt exactly: a gap or an overlap between pieces shows as a total off the quilt's area.
  test('sample quilts: every sample\'s view covers its quilt', () => {
    for (const { file } of SAMPLES) {
      const state = defaultLibrary(), laid = next(state, changeFrom(state, fileOf(file)));
      const outlines = new Map(laid.shapes.map((shape) => [shape.id, shape.points]));
      const covered = laid.pieces.reduce((sum, piece) => sum + Q.geo.polygonArea(outlines.get(piece.shapeId)) * Q.geo.pieceScale(piece) ** 2, 0);
      assert.near(covered, laid.quilt.width * laid.quilt.height, 0.01, file);
    }
  });
  // A typed shape of a file is laid as the library shape its type and sizes build.
  test('sample quilts: a typed file shape lays the shape its type and sizes build', () => {
    for (const slug of ['nine-patch', 'tumbling-blocks']) {
      const file = fileOf(slug), made = changeFrom(quiltOf(), file).shapes;
      assert.ok(made.length > 0, slug);
      for (const shape of made) {
        const fileShape = file.shapes.find((s) => s.name === shape.name);
        assert.deepEqual([shape.type, shape.params], [fileShape.type, fileShape.params], `${slug}: ${shape.name}`);
        assert.pointsNear(shape.points, Q.geo.buildShape(fileShape.type, fileShape.params), 1e-3, `${slug}: ${shape.name}'s outline`);
      }
    }
  });

  // ---------------------------------------------------------------- cutting and sew-first coverage for the five new samples
  test('sample quilts: Pinwheel cuts 64 HST pairs into 8 eight-at-a-time sets with 0 spare', () => {
    const state = defaultLibrary(), after = next(state, changeFrom(state, fileOf('pinwheel')));
    const settings = Q.cutPlan.settings(after.quilt);
    const sets = Q.cutPlan.sewnSets(after, settings);
    assert.equal(sets.triangleSquares.length, 64);
    const planned = Q.cutPlan.rows(after, settings, { triangles: 'sew', triangleSquares: 'eightAtATime' });
    assert.deepEqual(planned.sewn.sets.map((s) => [s.set, s.way, s.needed, s.sewings, s.made, s.spare]), [['triangleSquares', 'eightAtATime', 64, 8, 64, 0]]);
    assert.ok(planned.rows.every((r) => r.sewn && r.sewn.spare === 0));
    assert.deepEqual(checkLines(after), []);
  });

  test('sample quilts: Half Log Cabin cuts every piece 2½″ wide (fits a jelly roll)', () => {
    const state = defaultLibrary(), after = next(state, changeFrom(state, fileOf('half-log-cabin')));
    const g = Q.cuttingPage.build(after);
    assert.deepEqual(checkLines(after), []);
    for (const f of g.fabrics) {
      for (const row of f.rows) assert.equal(row.recipe.cutH, 2.5, `${f.name}: ${row.recipe.name}`);
    }
    const jelly = { ...after, fabrics: after.fabrics.map((f) => ({ ...f, boughtAs: 'jellyRoll' })) };
    const jg = Q.cuttingPage.build(jelly);
    assert.ok(jg.fabrics.every((f) => f.amount.unit === 'jellyRoll'), 'every fabric counts in jelly rolls with no fallback to yardage');
  });

  test("sample quilts: Hunter's Star cuts 128 HST pairs into 16 eight-at-a-time sets with 0 spare", () => {
    const state = defaultLibrary(), after = next(state, changeFrom(state, fileOf('hunters-star')));
    const settings = Q.cutPlan.settings(after.quilt);
    const sets = Q.cutPlan.sewnSets(after, settings);
    assert.equal(sets.triangleSquares.length, 128);
    const planned = Q.cutPlan.rows(after, settings, { triangles: 'sew', triangleSquares: 'eightAtATime' });
    assert.deepEqual(planned.sewn.sets.map((s) => [s.set, s.way, s.needed, s.sewings, s.made, s.spare]), [['triangleSquares', 'eightAtATime', 128, 16, 128, 0]]);
    assert.ok(planned.rows.filter((r) => r.sewn).every((r) => r.sewn.spare === 0));
    assert.deepEqual(checkLines(after), []);
  });

  test('sample quilts: Card Trick finds 16 three-fabric hourglasses and 64 triangle squares with 0 spare under Sew first', () => {
    const state = defaultLibrary(), after = next(state, changeFrom(state, fileOf('card-trick')));
    const settings = Q.cutPlan.settings(after.quilt);
    const sets = Q.cutPlan.sewnSets(after, settings);
    assert.equal(sets.threeFabricHourglasses.length, 16);
    assert.equal(sets.triangleSquares.length, 64);
    const nameOf = (id) => after.fabrics.find((f) => f.id === id).name;
    for (const hg of sets.threeFabricHourglasses) {
      assert.equal(nameOf(hg.sharedFabricId), 'Navy');
      assert.deepEqual(hg.fabricIds.map(nameOf).sort(), ['Mustard', 'Terracotta']);
    }
    const planned = Q.cutPlan.rows(after, settings, { triangles: 'sew', triangleSquares: 'eightAtATime' });
    assert.ok(planned.rows.filter((r) => r.sewn).every((r) => r.sewn.spare === 0), '0 spare on every sewn row');
    assert.deepEqual(checkLines(after), []);
  });

  test('sample quilts: Irish Chain On Point marks its 8 side and 4 corner setting triangles to trim, with no template', () => {
    const state = defaultLibrary(), after = next(state, changeFrom(state, fileOf('irish-chain-on-point')));
    const g = Q.cuttingPage.build(after);
    assert.deepEqual(checkLines(after), []);
    const allRows = g.fabrics.flatMap((f) => f.rows);
    assert.ok(allRows.every((r) => !r.flags.template), 'no template rows');
    const trimmed = allRows.filter((r) => r.recipe.trim).map((r) => [r.recipe.diagonal, r.count]).sort();
    assert.deepEqual(trimmed, [['once', 4], ['twice', 8]]);
  });

  test('samples: the module\'s surface', () => {
    assert.deepEqual(Object.keys(Q.samples).sort(), ['makeSampleFabrics']);
  });
})();
