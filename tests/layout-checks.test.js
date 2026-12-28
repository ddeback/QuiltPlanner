/* Q.layoutChecks (js/layout-checks.js): the refusals and repairs on opening a saved tree (the design's §11). One test
 * per refusal and per row of §11's table, in its order. Lengths are in inches. */
(function () {
  'use strict';

  const NEWER = 'This quilt was saved by a newer version of Quilt Designer: reload the page to get the newest version';
  const TOO_MANY = 'This quilt has more pieces than Quilt Designer can lay out';
  const NO_REPAIRS = () => Q.store.NO_REPAIRS;
  const counted = (counts) => ({ ...NO_REPAIRS(), ...counts });

  const library = () => [{ id: 'sq', name: 'Square', type: 'square', params: { size: 2 } }];
  // A loose piece and a part have the same fields; a part's place is in its block's frame.
  const piece = (id, x, y, over = {}) => ({ id, shapeId: 'sq', x, y, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: null, fill: {}, ...over });
  // Block 1: two 2″ squares in a 4 × 4 block, on its diagonal.
  const definition = (over = {}) => ({ id: 'blk_1', name: 'Block 1', width: 4, height: 4, parts: [piece('p1', 1, 1), piece('p2', 3, 3)], ...over });
  const turn = (rotation = 0, flipX = 1) => ({ rotation, flipX, flipY: 1 });
  const copy = (ids, rotation = 0) => ({ kind: 'linked', block: 'blk_1', copy: turn(rotation), ids });
  const copyOf = (n, rotation) => copy({ p1: `c${n}a`, p2: `c${n}b` }, rotation);
  const copies = (count) => Array.from({ length: count }, (_, i) => copyOf(i + 1));
  const grid = (over = {}) => ({ id: 'grd_1', left: 0, top: 0, block: 'blk_1', arrangement: 'straight', across: 2, down: 1,
    cells: copies(2), plainFabric: null, triangles: null, sashing: null, ...over });
  const border = (width, over = {}) => ({ width, fabric: null, own: {}, ...over });

  // A project: a 12 × 4 centre holding loose piece a and a 2 × 1 grid of Block 1, drawn in that order.
  const file = ({ centre = {}, borders = [], ...over } = {}) => ({
    version: 3,
    fabrics: [],
    blocks: [definition()],
    layout: { centre: { width: 12, height: 4, pieces: [piece('a', 10, 2)], grids: [grid()], ...centre }, borders },
    order: ['a', 'c1a', 'c1b', 'c2a', 'c2b'],
    ...over,
  });

  // readTree's answer and the repairs it counted, from no repairs.
  function read(raw, shapes = library()) {
    const repairs = { ...NO_REPAIRS() };
    // Fixtures describe the expected in-memory cells. Encode their intent
    // without hiding contradictory fields in damaged records.
    const centre = raw.layout.centre;
    const grids = centre.grids.map(grid => !grid?.cells ? grid : ({ ...grid, cells: grid.cells.map(cell => {
      if (cell.copy) return { kind: 'linked', block: grid.block, ...cell };
      return { kind: cell.plain ? 'plain' : cell.pieces ? 'independent' : 'empty', ...cell };
    }) }));
    const layout = { ...raw.layout, centre: { ...centre, grids } };
    return { result: Q.layoutChecks.readTree({ ...raw, layout }, shapes, repairs), repairs };
  }

  function opened(raw, shapes) {
    const { result, repairs } = read(raw, shapes);
    assert.ok(result.ok, `opened, not refused: ${result.error}`);
    return { ...result, repairs };
  }

  const refusalOf = (raw, shapes) => {
    const { result } = read(raw, shapes);
    assert.equal(result.ok, false, 'refused');
    return result.error.message;
  };

  // A repaired tree opens again byte for byte, with nothing counted (§11: "opens again unchanged").
  function reopens({ tree, shapes, fabrics }) {
    const again = opened({ version: 3, fabrics, ...tree }, shapes);
    assert.equal(JSON.stringify(again.tree), JSON.stringify(tree), 'opens again unchanged');
    assert.deepEqual(again.repairs, NO_REPAIRS(), 'nothing counted when it opens again');
  }

  const gridsOf = (tree) => tree.layout.centre.grids;
  const pieceIdsOf = (tree) => {
    const { centre, borders } = tree.layout;
    const own = (node) => (node ? Object.values(node.own).map((entry) => entry.id) : []);
    const cellIds = (cell) => (cell.copy ? Object.values(cell.ids) : cell.plain ? [cell.plain.id] : (cell.pieces || []).map((p) => p.id));
    return [
      ...centre.pieces.map((p) => p.id),
      ...centre.grids.flatMap((g) => [...g.cells.flatMap(cellIds), ...own(g.triangles), ...own(g.sashing)]),
      ...borders.flatMap(own),
    ];
  };

  // ---------------------------------------------------------------- a whole tree
  test('layout-checks: a whole tree opens as it is, with nothing counted', () => {
    const raw = file(), opening = opened(raw), { tree, shapes, fabrics, repairs } = opening;
    assert.deepEqual(tree, { blocks: raw.blocks, layout: raw.layout, order: raw.order });
    assert.deepEqual(shapes, [{ ...library()[0], points: Q.geo.buildShape('square', { size: 2 }) }], 'the library, with built points');
    assert.deepEqual(fabrics, []);
    assert.deepEqual(repairs, NO_REPAIRS());
    reopens(opening);
  });

  // ---------------------------------------------------------------- refused outright (§11.1)
  test('layout-checks: only the current version opens', () => {
    for (const version of [4, '4', 2.5, 3.5]) assert.equal(refusalOf(file({ version })), NEWER, `version ${version}`);
    opened(file({ version: 3 }));
  });

  test('layout-checks: an unknown shape type is refused as newer', () => {
    const newer = {
      'a type this build lacks': { id: 'h', name: 'Heart', type: 'heart', params: { size: 2 } },
      'an angle it does not list': { id: 'd', name: 'Diamond', type: 'angleDiamond', params: { side: 2, angle: 75 } },
      'more sides than it draws': { id: 'p', name: 'Polygon', type: 'polygon', params: { sides: 120, side: 1 } },
    };
    for (const [what, shape] of Object.entries(newer)) assert.equal(refusalOf(file(), [...library(), shape]), NEWER, what);
    const listed = { id: 'd', name: 'Diamond', type: 'angleDiamond', params: { side: 2, angle: '45' } };
    assert.deepEqual(opened(file(), [...library(), listed]).shapes[1].params, { side: 2, angle: 45 }, 'a listed angle, quoted');
    // No build draws fewer than 3 sides, so 2 is damage, repaired as v1 repairs it, not a newer file.
    const fewer = { id: 'p', name: 'Polygon', type: 'polygon', params: { sides: 2, side: 1 } };
    assert.deepEqual(opened(file(), [...library(), fewer]).shapes[1].params, { sides: 3, side: 1 }, 'too few sides');
  });

  // Q.laying[name] spied on while fn runs: how many times it was called.
  function callsDuring(name, fn) {
    const real = Q.laying[name];
    let calls = 0;
    Q.laying[name] = (...args) => {
      calls += 1;
      return real(...args);
    };
    try {
      fn();
    } finally {
      Q.laying[name] = real;
    }
    return calls;
  }

  test('layout-checks: laid pieces without stored ids past the cap are refused, before any piece is laid', () => {
    const cells = Array.from({ length: 200 * 200 }, () => ({ copy: turn() }));
    const wide = file({ centre: { width: 800, height: 800, pieces: [], grids: [grid({ across: 200, down: 200, cells })] }, order: [] });
    let message;
    const laid = callsDuring('copyPose', () => {
      message = refusalOf(wide);
    });
    assert.equal(message, TOO_MANY, '200 × 200 copies of 2 parts, no ids');
    assert.equal(laid, 0, 'no copy laid');
    // Within the counts Repeat allows: 100 × 100 copies of a 3-part block lay 30,000 pieces.
    const threeParts = definition({ parts: [piece('p1', 1, 1), piece('p2', 3, 3), piece('p3', 3, 1)] });
    const full = Array.from({ length: 100 * 100 }, () => ({ copy: turn() }));
    const big = file({ blocks: [threeParts], centre: { width: 400, height: 400, pieces: [], grids: [grid({ across: 100, down: 100, cells: full })] }, order: [] });
    assert.equal(refusalOf(big), TOO_MANY, '100 × 100 copies of 3 parts, no ids');
    // A file listing every cell, as the app writes one, at the cap exactly: 100 copies of 2 parts across, in as many
    // rows as the cap allows, no ids. The rows follow the cap, which task 1.5 set from a measured move.
    const rows = Q.layout.MAX_LAID_PIECES / 200;
    const listed = Array.from({ length: 100 * rows }, () => ({ copy: turn() }));
    const edge = file({ centre: { width: 400, height: 400, pieces: [], grids: [grid({ across: 100, down: rows, cells: listed })] }, order: [] });
    assert.equal(Q.layout.unbackedCount(edge), Q.layout.MAX_LAID_PIECES);
    assert.ok(refusalOf(edge).includes('invalid block placement'), 'even at the cap every linked copy needs its IDs');
  });

  test('layout-checks: a definition id held twice is counted at its larger part total, before any piece is laid', () => {
    // Row 4 keeps the first that passes, here the second: a 1-part decoy with no name to show goes first.
    const decoy = definition({ name: ' ', parts: [piece('p1', 1, 1)] });
    const large = definition({ parts: Array.from({ length: 5000 }, (_, i) => piece('p' + i, 1, 1)) });
    const cells = Array.from({ length: 5 }, () => ({ copy: turn(), ids: {} }));
    const raw = file({ blocks: [decoy, large], centre: { width: 20, grids: [grid({ across: 5, cells })] } });
    let message;
    const laid = callsDuring('copyPose', () => {
      message = refusalOf(raw);
    });
    assert.equal(message, TOO_MANY, '5 copies of 5,000 parts, no ids');
    assert.equal(laid, 0, 'no copy laid');
  });

  test('layout-checks: cells a file does not list count against the cap, refused before any cell is made', () => {
    const grids = Array.from({ length: 500 }, (_, i) => grid({ id: 'grd_' + i, arrangement: 'onPoint', across: 100, down: 100, cells: [] }));
    const raw = file({ centre: { width: 1000, height: 1000, pieces: [], grids }, order: [] });
    let message;
    const placed = callsDuring('cellPlaces', () => {
      message = refusalOf(raw);
    });
    assert.equal(message, TOO_MANY, '500 on-point 100 × 100 grids listing no cells');
    assert.equal(placed, 0, 'no cell made');
  });

  test('layout-checks: a quilt of stored pieces past the cap opens', () => {
    const pieces = Array.from({ length: 25000 }, (_, i) => piece('pc_' + i, 1 + (i % 100) * 2, 1 + Math.floor(i / 100) * 2));
    const raw = file({ centre: { width: 200, height: 500, pieces, grids: [] }, blocks: [], order: pieces.map((p) => p.id) });
    const { tree, repairs } = opened(raw);
    assert.equal(tree.layout.centre.pieces.length, 25000);
    assert.deepEqual(repairs, NO_REPAIRS());
    // An upgraded linked quilt's case: 100 × 100 copies of a 3-part block, every id stored, lay 30,000 pieces.
    const threeParts = definition({ parts: [piece('p1', 1, 1), piece('p2', 3, 3), piece('p3', 3, 1)] });
    const cells = Array.from({ length: 100 * 100 }, (_, i) => copy({ p1: `s${i}a`, p2: `s${i}b`, p3: `s${i}c` }));
    const linked = opened(file({ blocks: [threeParts], centre: { width: 400, height: 400, pieces: [], grids: [grid({ across: 100, down: 100, cells })] }, order: cells.flatMap(c => Object.values(c.ids)) }));
    assert.equal(Q.layout.view(linked.tree, linked.shapes).pieces.length, 30000);
    assert.deepEqual(linked.repairs, NO_REPAIRS());
  });

  // ---------------------------------------------------------------- the rows, in order
  test('layout-checks: row 1: a typed shape is built from its sizes, uncounted; a drawn shape needs its points; a layout id is removed', () => {
    const typed = { id: 'hst', name: 'Half', type: 'hst', params: { size: '3' }, points: [[0, 0], [9, 9]] };
    const drawn = { id: 'kite', name: 'Kite', type: 'custom', params: null, points: [[0, 0], [2, 0], [1, 3]] };
    const unmade = { id: 'bent', name: 'Bent', type: 'custom', params: null, points: [[0, 0]] };
    const huge = { id: 'big', name: 'Big', type: 'square', params: { size: 1e308 } };
    const laid = { id: 'lay:rectangle:44x2', name: 'Border 44×2', type: 'rectangle', params: { w: 44, h: 2 } };
    const { shapes, repairs } = opened(file(), [...library(), typed, drawn, unmade, huge, laid]);
    assert.deepEqual(shapes.map((s) => s.id), ['sq', 'hst', 'kite']);
    assert.deepEqual(shapes[1], { ...typed, params: { size: 3 }, points: Q.geo.buildShape('hst', { size: 3 }) }, 'its stored points ignored');
    assert.deepEqual(shapes[2], drawn);
    assert.deepEqual(repairs, counted({ shapesRemoved: 3 }), 'never rebuilt: removed the drawn shape, the huge one and the layout one');
  });

  test('layout-checks: row 2: fabrics are repaired and counted as v1 repairs them', () => {
    const fabrics = [
      { id: 'f1', name: 'Plain', kind: 'color', color: '#abc' },
      { id: 'f1', name: 'Again', kind: 'color', color: '#123456' },
      { id: 'f2', name: 'Print', kind: 'image', widthIn: 8, dataUrl: 'data:image/png;base64,%%%', imgW: 1, imgH: 1 },
    ];
    const opening = opened(file({ fabrics }));
    assert.deepEqual(opening.fabrics, [
      { id: 'f1', name: 'Plain', kind: 'color', color: '#aabbcc' },
      { id: 'f2', name: 'Print', kind: 'color', color: '#bdbdbd' },
    ]);
    assert.deepEqual(opening.repairs, counted({ fabricsRemoved: 1, picturesLost: 1 }));
  });

  test('layout-checks: a broken or missing part refuses the whole definition', () => {
    for (const part of [piece('p2', 3, 3, { shapeId: 'gone' }), piece('p1', 3, 1),
      piece('not an id', 1, 3), null, piece('p5', 2, 2, { fabricId: 7 })]) {
      const parts = [piece('p1', 1, 1), part];
      assert.ok(refusalOf(file({ blocks: [definition({ parts })] })).includes('remove a block'));
    }
  });

  test('layout-checks: validate block sides, names and counts before constructing grids', () => {
    const parts = Array.from({ length: 5001 }, (_, i) => piece('p' + i, 1, 1));
    for (const fields of [{ width: 1001 }, { width: 0.00004 }, { height: 0 }, { name: ' ' }, { parts }, { parts: [] }])
      assert.ok(refusalOf(file({ blocks: [definition(fields)] })).includes('remove a block'));
    const fillers = Array.from({ length: 500 }, (_, i) => definition({ id: 'fill_' + i }));
    assert.ok(refusalOf(file({ blocks: [...fillers, definition()] })).includes('remove a block'));
    const thin = opened(file({ blocks: [definition({ width: 0.00005 })] }));
    assert.equal(thin.tree.blocks[0].width, 0.00005);
  });

  const layer = (width, prefix) => border(width, { own: Object.fromEntries(
    ['left', 'right', 'top', 'bottom'].map(key => [key, { id: prefix + key }])) });
  function framed(borders, centre = {}) {
    const raw = file({ borders, centre });
    raw.order = pieceIdsOf(raw);
    return raw;
  }

  test('layout-checks: excess, uncuttable and oversized borders cannot disappear on open', () => {
    const many = Array.from({ length: 20 }, (_, i) => layer(1, 'b' + i));
    reopens(opened(framed(many)));
    for (const layers of [[...many, layer(1, 'extra')], [layer(0.00004, 'b')], [layer(300, 'a'), layer(300, 'b')]])
      assert.ok(refusalOf(framed(layers)).includes('remove a border'));
  });

  test('layout-checks: check mitres after parsing quoted widths, including widths outside the dialog range', () => {
    const raw = fields => framed([{ ...layer('2', 'b'), mitred: true, ...fields }]);
    for (const fields of [{}, { endWidth: '2.0' }, { width: 0.125, endWidth: '0.125' }]) {
      const opening = opened(raw(fields)), [b] = opening.tree.layout.borders;
      assert.equal(b.width, fields.width ?? 2);
      assert.equal(b.mitred, true);
      assert.ok(!Object.hasOwn(b, 'endWidth'));
      reopens(opening);
    }
    assert.ok(refusalOf(raw({ endWidth: '3' })).includes('remove a border'));
    const butted = opened(raw({ endWidth: '3', mitred: false }));
    assert.equal(butted.tree.layout.borders[0].endWidth, 3);
    reopens(butted);
  });

  test('layout-checks: a centre can shrink if all borders fit', () => {
    const reduced = opened(framed([layer(5, 'b'), layer(5, 'c')], { width: 990, height: 500 }));
    assert.equal(reduced.tree.layout.centre.width, 980);
    assert.deepEqual(reduced.repairs, counted({ sidesReduced: 1 }));
    for (const width of [0.00004, 'none', 0])
      assert.equal(opened(file({ centre: { width, height: 0.00005 } })).tree.layout.centre.width, 36);
  });

  test('layout-checks: refuse missing designs, lost sashing, changed settings and excess grids', () => {
    const message = fields => refusalOf(file({ centre: { grids: [grid(fields)] } }));
    for (const invalid of [{ block: 'gone' }, { block: undefined, cellWidth: 0, cellHeight: 1 }])
      assert.ok(message(invalid).includes('remove a block'));
    for (const invalid of [{ arrangement: 'unknown' }, { sashing: { width: 0 } }, { triangles: { own: {} } }])
      assert.ok(message(invalid).includes('sashing or setting triangles'));
    const grids = [grid(), ...new Array(200000).fill(0)];
    assert.ok(refusalOf(file({ centre: { grids } })).includes('invalid block placement'));
  });

  test('layout-checks: row 8: reject conflicting, truncated and surplus cells before any copy can be lost', () => {
    for (const cells of [
      [copyOf(1), copyOf(2, 30)], [copyOf(1), { ...copyOf(2), plain: { id: 'x' } }],
      [copyOf(1), { ids: { p1: 'zz' } }], [copyOf(1)], copies(3)
    ]) assert.ok(refusalOf(file({ centre: { grids: [grid({ cells })] } })).includes('invalid block placement'));
  });

  test('layout-checks: row 8: reject invalid poses and copies on pieced grids', () => {
    const oblong = definition({ id: 'blk_2', width: 4, height: 2, parts: [piece('p1', 1, 1)] });
    const one = (rotation, flipX) => ({ copy: turn(rotation, flipX), ids: { p1: `o${rotation}_${flipX}` } });
    const onPointCopy = (rotation) => ({ copy: turn(rotation), ids: { p1: `q${rotation}a`, p2: `q${rotation}b` } });
    const grids = [
      grid({ block: 'blk_2', across: 4, down: 1, cells: [one(180, 1), one(0, -1), one(90, 1), one(270, -1)] }),
      grid({ id: 'grd_2', top: 4, arrangement: 'onPoint', across: 2, down: 2, cells: [onPointCopy(45), onPointCopy(135), onPointCopy(0), { plain: { id: 'pl' } }, {}] }),
      { id: 'grd_3', left: 0, top: 20, arrangement: 'pieced', cellWidth: 4, cellHeight: 4, across: 3, down: 1,
        cells: [copyOf(5), { plain: { id: 'pl2' } }, { pieces: [] }], plainFabric: null, triangles: null, sashing: null },
    ];
    for (const grid of grids) {
      const raw = file({ blocks: [definition(), oblong], centre: { grids: [grid], width: 40, height: 40 } });
      assert.ok(refusalOf(raw).includes('invalid block placement'));
    }
  });

  test('layout-checks: row 9: a grid laying a piece past ±100,000″ is moved to 0,0, its pieces counted as put back', () => {
    // The second copy's centre is at 100,000, so its part p2 lies at 100,001.
    const far = grid({ left: 99994 });
    const opening = opened(file({ centre: { grids: [far, grid({ id: 'grd_2', left: 99990, top: 8, across: 1, cells: [copyOf(3)] })], height: 20 }, order: [...file().order, 'c3a', 'c3b'] }));
    const { tree, repairs } = opening;
    assert.deepEqual(gridsOf(tree).map((g) => [g.left, g.top]), [[0, 0], [99990, 8]], 'a grid within reach stays');
    assert.deepEqual(repairs, counted({ piecesPutBack: 1 }));
    reopens(opening);
    // A part 99,999″ along its block lies past the range in the second copy wherever the grid goes: the grid is removed.
    const reaching = definition({ parts: [piece('p1', 99999, 1)] });
    assert.ok(refusalOf(file({ blocks: [reaching], centre: { grids: [grid({ cells: [
      copy({ p1: 'r1' }), copy({ p1: 'r2' })] })] } })).includes('invalid block placement'));
  });

  test('layout-checks: reject duplicate, absent and prototype slot IDs without generating replacements', () => {
    for (const id of ['a', 'constructor', '__proto__', undefined, 'bright']) {
      const raw = framed([layer(1, 'b')]);
      raw.layout.borders[0].own.left.id = id;
      assert.ok(refusalOf(raw));
    }
    for (const key of ['nonSlot', 'constructor', 'toString']) {
      const raw = framed([layer(1, 'b')]), { own } = raw.layout.borders[0];
      own[key] = own.left;
      delete own.left;
      assert.ok(refusalOf(raw).includes('border'));
    }
  });

  test('layout-checks: safe print defaults preserve every slot and plain patch ID', () => {
    const b = layer(2, 'b');
    Object.assign(b.own.left, { fabricId: 'constructor', fill: 0 });
    const plain = { kind: 'plain', plain: { id: 'q', fill: 'bad' } };
    const raw = framed([b], { grids: [grid({ cells: [copyOf(1), plain] })] });
    const opening = opened(raw);
    assert.deepEqual(opening.tree.layout.borders[0].own.left, { id: 'bleft' });
    assert.deepEqual(gridsOf(opening.tree)[0].cells[1], { kind: 'plain', plain: { id: 'q' } });
    reopens(opening);
  });

  test('layout-checks: a block field on a loose piece, a cell\'s piece or a part is dropped, uncounted', () => {
    const link = { id: 'blk_1', placed: 'b1', part: 'p1' };
    const pieced = { id: 'grd_2', left: 0, top: 0, arrangement: 'pieced', cellWidth: 4, cellHeight: 4, across: 1, down: 1,
      cells: [{ pieces: [piece('q', 2, 2, { block: link })] }], plainFabric: null, triangles: null, sashing: null };
    const raw = file({ blocks: [definition({ parts: [piece('p1', 1, 1, { block: link }), piece('p2', 3, 3)] })],
      centre: { pieces: [piece('a', 10, 2, { block: link })], grids: [grid(), pieced] }, order: ['a', 'c1a', 'c1b', 'c2a', 'c2b', 'q'] });
    const opening = opened(raw), { tree, repairs } = opening;
    const stored = [tree.layout.centre.pieces[0], gridsOf(tree)[1].cells[0].pieces[0], tree.blocks[0].parts[0]];
    assert.deepEqual(stored.map((p) => [p.id, 'block' in p]), [['a', false], ['q', false], ['p1', false]]);
    assert.deepEqual(stored.map(({ block, ...rest }) => rest), [piece('a', 10, 2), piece('q', 2, 2), piece('p1', 1, 1)], 'every other field kept');
    const seen = Q.layout.view(tree, opening.shapes).pieces;
    assert.deepEqual(['a', 'q'].map((id) => 'block' in seen.find((p) => p.id === id)), [false, false], 'the view links neither');
    assert.deepEqual(repairs, NO_REPAIRS());
    reopens(opening);
  });

  // The measure of opening a big quilt: v1's repair already makes each piece a new object, so a piece with no block field
  // is kept as it was made, not copied again.
  test('layout-checks: a piece with no block field is the object the repair made, not a copy of it', () => {
    const real = Q.recordChecks.repairPiece, made = new Set();
    Q.recordChecks.repairPiece = (given, repairs) => {
      const repaired = real(given, repairs);
      made.add(repaired);
      return repaired;
    };
    let opening;
    try {
      opening = opened(file({ centre: { pieces: [piece('a', 10, 2), piece('b', 8, 2)], grids: [grid()] }, order: ['a', 'b', 'c1a', 'c1b', 'c2a', 'c2b'] }));
    } finally {
      Q.recordChecks.repairPiece = real;
    }
    assert.deepEqual(opening.tree.layout.centre.pieces.map((p) => made.has(p)), [true, true]);
    assert.deepEqual(opening.tree.blocks[0].parts.map((p) => made.has(p)), [true, true], 'a block\'s parts too');
  });

  test('layout-checks (R18c): border mitred flag keeps true and omits false or non-boolean values without counting a repair', () => {
    const slots = () => ({ left: { id: 'bl' }, right: { id: 'br' }, top: { id: 'bt' }, bottom: { id: 'bb' } });
    const opening = opened(framed([
        { width: 2, fabric: 'navy', mitred: true, own: slots() },
        { width: 2, fabric: 'cream', mitred: false, own: { left: { id: 'cl' }, right: { id: 'cr' }, top: { id: 'ct' }, bottom: { id: 'cb' } } },
        { width: 2, fabric: null, mitred: 'yes', own: { left: { id: 'dl' }, right: { id: 'dr' }, top: { id: 'dt' }, bottom: { id: 'db' } } },
      ]));
    const [b0, b1, b2] = opening.tree.layout.borders;
    assert.equal(b0.mitred, true);
    assert.deepEqual(Object.keys(b0), ['width', 'fabric', 'mitred', 'own'], 'mitred border key order matches Q.borders');
    assert.equal('mitred' in b1, false);
    assert.deepEqual(Object.keys(b1), ['width', 'fabric', 'own'], 'butted border key order matches Q.borders');
    assert.equal('mitred' in b2, false);
    assert.deepEqual(opening.repairs, NO_REPAIRS());
    reopens(opening);
  });

  test('layout-checks: a complete drawing order is required', () => {
    for (const order of [[], ['c2b', 'zz', 'a', 'c2b', 42], [...file().order, 'ghost']])
      assert.ok(refusalOf(file({ order })).includes('drawing order'));
    const order = file().order.reverse();
    assert.deepEqual(opened(file({ order })).tree.order, order);
  });

  test('layout-checks: row 13: a definition no grid names is dropped, uncounted', () => {
    const { tree, repairs } = opened(file({ blocks: [definition({ id: 'blk_0' }), definition()] }));
    assert.deepEqual(tree.blocks.map((d) => d.id), ['blk_1']);
    assert.deepEqual(repairs, NO_REPAIRS());
  });

  // ---------------------------------------------------------------- reading
  test('layout-checks: quoted dimensions are parsed and unknown cell fields excluded', () => {
    const raw = framed([layer('2', 'b')], { width: '12' });
    const g = raw.layout.centre.grids[0];
    g.across = '2';
    Object.assign(g.cells[0], JSON.parse('{"__proto__":{"bad":true}}'));
    const { tree } = opened(raw);
    assert.deepEqual([tree.layout.centre.width, gridsOf(tree)[0].across, tree.layout.borders[0].width], [12, 2, 2]);
    assert.deepEqual(gridsOf(tree)[0].cells[0], copyOf(1));
    assert.equal(Object.getPrototypeOf(gridsOf(tree)[0].cells[0]), Object.prototype);
  });

  test('layout-checks: a loose piece whose id cannot be read refuses the file, as v1 refuses one', () => {
    const unreadable = 'This file holds a piece, shape or fabric that cannot be read.';
    assert.equal(refusalOf(file({ centre: { pieces: [piece('not an id', 1, 1)] } })), unreadable, 'in the centre');
    assert.equal(refusalOf(file({ centre: { pieces: [null] } })), unreadable, 'not an object');
    const cellPieces = grid({ id: 'grd_2', top: 4, across: 1, cells: [{ pieces: [piece('q', 1, 1, { shapeId: 5 })] }] });
    assert.equal(refusalOf(file({ centre: { grids: [grid(), cellPieces], height: 8 } })), unreadable, 'in a cell');
  });
})();
