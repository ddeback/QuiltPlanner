/* Q.sampleQuiltFiles (js/sample-quilt-files.js): the rules every sample quilt file keeps. A sample file is a format 2
 * file whose pieces are all loose in the layout's centre.
 *
 * Each rule is a function over one file's object that returns the problems it finds, so the last tests can
 * show every rule going red on a damaged copy of Churn Dash. A test reads Q.sampleQuiltFiles only when it
 * runs: a missing script then shows as failing tests, not as a page error that hides the count. */
(function () {
  'use strict';

  // The sample quilts in list order, as the picker promises them. `period` is how far the grid samples repeat
  // across and down; Tumbling Blocks is no grid sample.
  const SAMPLES = [
    { file: 'patchwork-squares', name: 'Patchwork squares', line: 'A good first quilt: squares only.', width: 36, height: 45, pieces: 80, period: 9 },
    { file: 'nine-patch', name: 'Nine Patch', line: 'Squares only: nine make a block.', width: 36, height: 48, pieces: 60, period: 24 },
    { file: 'rail-fence', name: 'Rail Fence', line: 'Strips only, and no seams to match between blocks.', width: 36, height: 48, pieces: 144, period: 12 },
    { file: 'log-cabin', name: 'Log Cabin', line: 'Strips sewn round a square: nothing to match.', width: 36, height: 48, pieces: 108, period: 12 },
    { file: 'half-log-cabin', name: 'Half Log Cabin', line: 'Turned half log cabins: strips build four nested squares.', width: 40, height: 40, pieces: 144, period: 20 },
    { file: 'pinwheel', name: 'Pinwheel', line: 'Triangles only: four half-square triangles spin into a pinwheel.', width: 40, height: 40, pieces: 128, period: 10 },
    { file: 'churn-dash', name: 'Churn Dash', line: 'Adds triangles: two triangles make a square.', width: 36, height: 36, pieces: 153, period: 12 },
    { file: 'sawtooth-star', name: 'Sawtooth Star', line: 'Adds flying geese: one big triangle with two small ones.', width: 36, height: 36, pieces: 153, period: 12 },
    { file: 'hunters-star', name: "Hunter's Star", line: 'Two colours, turned blocks: squares and triangles form eight-point stars.', width: 48, height: 48, pieces: 384, period: 24 },
    { file: 'ohio-star', name: 'Ohio Star', line: 'Harder: four triangles meet in the middle of a square.', width: 36, height: 36, pieces: 189, period: 12 },
    { file: 'card-trick', name: 'Card Trick', line: 'Four overlapping cards: mixes half- and quarter-square triangles.', width: 48, height: 48, pieces: 384, period: 12 },
    { file: 'irish-chain-on-point', name: 'Irish Chain On Point', line: 'Blocks turned on point, with setting triangles along the edges.', width: 42.4264, height: 42.4264, pieces: 241, period: null },
    { file: 'tumbling-blocks', name: 'Tumbling Blocks', line: 'Hard, not a first quilt: three seams meet at a point.', width: 34.641, height: 36, pieces: 377, period: null },
  ];
  const GRID_SAMPLES = SAMPLES.filter((s) => s.period !== null);
  const BLOCK_SAMPLES = ['churn-dash', 'sawtooth-star', 'ohio-star'];
  const V1_SAMPLE_SIZE = 44;
  const AREA_TOLERANCE = 0.01;
  const DECIMALS = 1e4;

  const data = () => Q.sampleQuiltFiles;
  const piecesOf = (file) => file.layout.centre.pieces;
  const sizeOf = (file) => Q.layout.quiltSize(file.layout);
  // A typed shape holds no outline in a format 2 file: its type and sizes build it.
  const outlineOf = (shape) => shape.points ?? Q.geo.buildShape(shape.type, shape.params);
  const round4 = (n) => Math.round(n * DECIMALS) / DECIMALS;
  const byId = (list) => new Map(list.map((item) => [item.id, item]));
  const copyOf = (file) => JSON.parse(JSON.stringify(file));
  const shoelaceArea = (points) =>
    Math.abs(points.reduce((sum, [x1, y1], i) => { const [x2, y2] = points[(i + 1) % points.length]; return sum + x1 * y2 - x2 * y1; }, 0)) / 2;

  // ---------------- the rules: one file's object in, the problems found out ----------------
  function factsProblems(file, sample) {
    const found = { name: file.name, ...sizeOf(file), pieces: piecesOf(file).length };
    const wanted = { name: sample.name, width: sample.width, height: sample.height, pieces: sample.pieces };
    return Object.keys(wanted).filter((k) => found[k] !== wanted[k]).map((k) => `${k} is ${found[k]}, not ${wanted[k]}`);
  }

  // Opens the file as a quilter would. Every count in lastRepairs() must be 0, whatever counts there are.
  function openProblems(file) {
    Q.store.importProjectFile(JSON.stringify(file));
    return Object.entries(Q.store.lastRepairs()).filter(([, count]) => count !== 0).map(([what, count]) => `opening repaired ${what}: ${count}`);
  }

  // Format 2, with no flat piece list and no size of the quilt's own: the tree and its drawing order.
  function versionProblems(file) {
    return [
      ...(file.version === 2 ? [] : [`version is ${JSON.stringify(file.version)}, not 2`]),
      ...('pieces' in file ? ['the file holds a top-level pieces list'] : []),
      ...('width' in file.quilt || 'height' in file.quilt ? ['the quilt holds a width or a height'] : []),
      ...(JSON.stringify(file.order) === JSON.stringify(piecesOf(file).map((p) => p.id)) ? [] : ['order is not the centre\'s pieces in order']),
    ];
  }

  // A sample is its pieces loose in the centre: Q.sampleQuilts lays nothing else.
  function looseProblems(file) {
    const { centre, borders } = file.layout;
    return [
      ...(file.blocks.length === 0 ? [] : [`the file holds ${file.blocks.length} blocks`]),
      ...(centre.grids.length === 0 ? [] : [`the centre holds ${centre.grids.length} grids`]),
      ...(borders.length === 0 ? [] : [`the layout holds ${borders.length} borders`]),
    ];
  }

  function solidsProblems(file) {
    return file.fabrics.filter((f) => f.kind !== 'color').map((f) => `fabric ${f.id} is ${f.kind}, not color`);
  }

  function danglingProblems(file) {
    const shapes = byId(file.shapes), fabrics = byId(file.fabrics);
    return piecesOf(file).flatMap((p) => [
      ...(shapes.has(p.shapeId) ? [] : [`piece ${p.id} names shape ${p.shapeId}, which the file does not hold`]),
      ...(fabrics.has(p.fabricId) ? [] : [`piece ${p.id} names fabric ${p.fabricId}, which the file does not hold`]),
    ]);
  }

  function unusedProblems(file) {
    const shapesUsed = new Set(piecesOf(file).map((p) => p.shapeId)), fabricsUsed = new Set(piecesOf(file).map((p) => p.fabricId));
    return [
      ...file.shapes.filter((s) => !shapesUsed.has(s.id)).map((s) => `shape ${s.id} is unused`),
      ...file.fabrics.filter((f) => !fabricsUsed.has(f.id)).map((f) => `fabric ${f.id} is unused`),
    ];
  }

  function lockedProblems(file) {
    return file.locked === false ? [] : [`locked is ${JSON.stringify(file.locked)}, not false`];
  }

  function areaProblems(file) {
    const shapes = byId(file.shapes);
    const pieces = piecesOf(file).reduce((sum, p) => sum + shoelaceArea(outlineOf(shapes.get(p.shapeId))) * p.scale ** 2, 0);
    const quilt = sizeOf(file).width * sizeOf(file).height;
    return Math.abs(pieces - quilt) <= AREA_TOLERANCE ? [] : [`the pieces add up to ${pieces.toFixed(3)} sq in, the quilt to ${quilt.toFixed(3)}`];
  }

  // The grid samples lay every piece true to the grid: quarter turns, whole size, no flips.
  function gridProblems(file) {
    return piecesOf(file).flatMap((p) => [
      ...(p.rotation % 90 === 0 ? [] : [`piece ${p.id} is turned ${p.rotation}°`]),
      ...(p.scale === 1 ? [] : [`piece ${p.id} has scale ${p.scale}`]),
      ...(p.flipX === 1 && p.flipY === 1 ? [] : [`piece ${p.id} is flipped`]),
    ]);
  }

  // A piece repeats `period` away across and down, wherever that place lies within the span of the pieces' centres:
  // same shape, fabric and rotation, position rounded to 4 places.
  function twinProblems(file, period) {
    const checked = piecesOf(file);
    const keyAt = (p, x, y) => [p.shapeId, p.fabricId, p.rotation, x, y].join('|');
    const placed = new Set(checked.map((p) => keyAt(p, round4(p.x), round4(p.y))));
    const xs = checked.map((p) => round4(p.x)), ys = checked.map((p) => round4(p.y));
    const span = { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
    const steps = [[period, 0], [-period, 0], [0, period], [0, -period]];
    return checked.flatMap((p) => steps.flatMap(([dx, dy]) => {
      const x = round4(p.x + dx), y = round4(p.y + dy);
      const outside = x < span.left || x > span.right || y < span.top || y > span.bottom;
      return outside || placed.has(keyAt(p, x, y)) ? [] : [`piece ${p.id} has no twin at x ${x}, y ${y}`];
    }));
  }

  // The rules every file keeps, apart from the ones that need the app's store or the sample's own table.
  const fileRules = {
    'every fabric is a solid colour': solidsProblems,
    'every piece names a shape and a fabric the file holds': danglingProblems,
    'no shape or fabric is unused': unusedProblems,
    'the quilt is not locked': lockedProblems,
    'the layout holds loose pieces only': looseProblems,
    'the pieces add up to the quilt\'s area': areaProblems,
  };

  // ---------------- the sample files ----------------
  test('sample quilt files: the list holds the thirteen sample quilts in order, with their card lines', () => {
    assert.deepEqual(data().list, SAMPLES.map(({ file, line }) => ({ file, line })));
    assert.deepEqual(Object.keys(data().files), SAMPLES.map((s) => s.file));
  });

  test('sample quilt files: each has its name, size and piece count', () => {
    for (const sample of SAMPLES) assert.deepEqual(factsProblems(data().files[sample.file], sample), [], sample.file);
  });

  for (const [rule, check] of Object.entries(fileRules)) {
    test(`sample quilt files: ${rule}`, () => {
      for (const sample of SAMPLES) assert.deepEqual(check(data().files[sample.file]), [], sample.file);
    });
  }

  // Tumbling Blocks is last, so the quilt left open is the one that most needs the repair check; then a fresh quilt for later tests.
  test('sample quilt files: every sample file is version 2 and opens with no repair', () => {
    try {
      for (const sample of SAMPLES) {
        assert.deepEqual(versionProblems(data().files[sample.file]), [], sample.file);
        assert.deepEqual(openProblems(data().files[sample.file]), [], sample.file);
      }
    } finally {
      Q.store.newProject(false);
    }
  });

  test('sample quilt files: the grid samples lay every piece at a quarter turn, whole size, unflipped', () => {
    for (const sample of GRID_SAMPLES) assert.deepEqual(gridProblems(data().files[sample.file]), [], sample.file);
  });

  test('sample quilt files: the grid samples repeat across and down, apart from sashing and borders', () => {
    for (const sample of GRID_SAMPLES) assert.deepEqual(twinProblems(data().files[sample.file], sample.period), [], sample.file);
  });

  test('sample quilt files: Irish Chain On Point has on-point squares and setting triangles with no quilt checks', () => {
    const file = data().files['irish-chain-on-point'];
    const shapes = byId(file.shapes);
    const counts = {};
    for (const p of piecesOf(file)) {
      const name = shapes.get(p.shapeId).name;
      counts[name] = (counts[name] || 0) + 1;
      if (shapes.get(p.shapeId).type === 'square') assert.equal(p.rotation, 45, `${p.id} square is turned 45°`);
    }
    assert.deepEqual(counts, {
      'Square 2″': 225,
      'Square 10″': 4,
      'Side setting triangle': 8,
      'Corner setting triangle': 4,
    });
    Q.store.importProjectFile(JSON.stringify(file));
    try {
      assert.deepEqual(Q.quiltChecks.run(Q.store.state, Q.cutPlan.settings(Q.store.state.quilt)), []);
    } finally {
      Q.store.newProject(false);
    }
  });

  test('sample quilt files: Churn Dash, Sawtooth Star and Ohio Star are 36″ × 36″ with no Sashing, Cornerstone or Border shape', () => {
    for (const slug of BLOCK_SAMPLES) {
      const file = data().files[slug];
      assert.deepEqual(sizeOf(file), { width: 36, height: 36 }, slug);
      assert.deepEqual(file.shapes.map((s) => s.name).filter((name) => /^(Sashing|Cornerstone|Border)/.test(name)), [], slug);
    }
  });

  // The three 44″ sashed & bordered gate sample files in tests/gate/fixtures/ are stored in Format 2 (their Format 1
  // originals live in tests/gate/fixtures/v1-samples/ and are verified by tests/upgrade-v1-quilt.test.mjs).
  test('sample quilt files: the three 44″ gate sample files open cleanly in format 2 with 0 repairs', () => {
    for (const slug of BLOCK_SAMPLES) {
      const saved = structuredClone(window.GATE_FIXTURES[slug].saved);
      assert.equal(saved.version, 2, `${slug} gate fixture is format 2`);
      const repairs = { ...Q.store.NO_REPAIRS };
      const read = Q.layoutChecks.readTree(saved, saved.shapes, repairs);
      assert.equal(read.ok, true, slug);
      assert.deepEqual(repairs, Q.store.NO_REPAIRS, `${slug}: 0 repairs`);
      const seen = Q.layout.view(read.tree, read.shapes);
      assert.deepEqual([seen.width, seen.height], [V1_SAMPLE_SIZE, V1_SAMPLE_SIZE], `${slug}: 44″ × 44″`);
    }
  });

  // ---------------- every rule goes red on a wrong copy of Churn Dash ----------------
  const CHURN_DASH = SAMPLES.find((s) => s.file === 'churn-dash');
  const churnDash = () => data().files[CHURN_DASH.file];
  const pieceOfShape = (file, shapeName) => {
    const shape = file.shapes.find((s) => s.name === shapeName);
    return piecesOf(file).find((p) => p.shapeId === shape.id);
  };
  const REPORTED = [
    ['one triangle turned 90° breaks the repeat', (file) => { const p = pieceOfShape(file, 'Half-square triangle 4″'); p.rotation = (p.rotation + 90) % 360; return file; },
      (file) => twinProblems(file, CHURN_DASH.period)],
    ['one square nudged 0.005″ breaks the repeat', (file) => { pieceOfShape(file, 'Square 4″').x += 0.005; return file; },
      (file) => twinProblems(file, CHURN_DASH.period)],
    ['an added unused shape is reported', (file) => ({ ...file, shapes: [...file.shapes, { id: 'shape-unused', name: 'Square 9″', type: 'square', params: { size: 9 } }] }),
      unusedProblems],
    ['one piece at scale 1.1 changes the area', (file) => { piecesOf(file)[0].scale = 1.1; return file; }, areaProblems],
    ['one fabric made an image is not solid', (file) => { file.fabrics[0].kind = 'image'; return file; }, solidsProblems],
    ['a piece naming a shape the file lacks is reported', (file) => { piecesOf(file)[0].shapeId = 'shape-missing'; return file; }, danglingProblems],
    ['a locked quilt is reported', (file) => ({ ...file, locked: true }), lockedProblems],
    ['a border is reported', (file) => { file.layout.borders.push({ width: 2, fabric: 'fabric-cream', own: {} }); return file; }, looseProblems],
    ['a version 1 file is reported', (file) => ({ ...file, version: 1 }), versionProblems],
    ['an order that is not the pieces in order is reported', (file) => ({ ...file, order: file.order.slice().reverse() }), versionProblems],
  ];
  for (const [fault, damage, rule] of REPORTED) {
    test(`sample quilt files: a wrong copy of Churn Dash, ${fault}`, () => {
      assert.deepEqual(rule(churnDash()), [], 'the right copy passes the rule');
      assert.ok(rule(damage(copyOf(churnDash()))).length > 0, 'the wrong copy is reported');
    });
  }
  test('sample quilt files: a wrong copy of Churn Dash with a piece turned 45° is not a grid sample', () => {
    assert.deepEqual(gridProblems(churnDash()), []);
    const wrong = copyOf(churnDash());
    piecesOf(wrong)[0].rotation = 45;
    assert.ok(gridProblems(wrong).length > 0);
  });
  test('sample quilt files: a wrong copy of Churn Dash with a piece at scale 2 is not a grid sample', () => {
    assert.deepEqual(gridProblems(churnDash()), []);
    const wrong = copyOf(churnDash());
    piecesOf(wrong)[0].scale = 2;
    assert.ok(gridProblems(wrong).length > 0);
  });
  test('sample quilt files: a wrong copy of Churn Dash with a piece flipped is not a grid sample', () => {
    assert.deepEqual(gridProblems(churnDash()), []);
    const wrong = copyOf(churnDash());
    piecesOf(wrong)[0].flipX = -1;
    assert.ok(gridProblems(wrong).length > 0);
  });
})();
