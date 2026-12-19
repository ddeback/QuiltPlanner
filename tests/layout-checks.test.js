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
  const copy = (ids, rotation = 0) => ({ copy: turn(rotation), ids });
  const copyOf = (n, rotation) => copy({ p1: `c${n}a`, p2: `c${n}b` }, rotation);
  const copies = (count) => Array.from({ length: count }, (_, i) => copyOf(i + 1));
  const grid = (over = {}) => ({ id: 'grd_1', left: 0, top: 0, block: 'blk_1', arrangement: 'straight', across: 2, down: 1,
    cells: copies(2), plainFabric: null, triangles: null, sashing: null, ...over });
  const border = (width, over = {}) => ({ width, fabric: null, own: {}, ...over });

  // A v2 file: a 12 × 4 centre holding loose piece a and a 2 × 1 grid of Block 1, drawn in that order.
  const file = ({ centre = {}, borders = [], ...over } = {}) => ({
    version: 2,
    fabrics: [],
    blocks: [definition()],
    layout: { centre: { width: 12, height: 4, pieces: [piece('a', 10, 2)], grids: [grid()], ...centre }, borders },
    order: ['a', 'c1a', 'c1b', 'c2a', 'c2b'],
    ...over,
  });

  // readTree's answer and the repairs it counted, from no repairs.
  function read(raw, shapes = library()) {
    const repairs = { ...NO_REPAIRS() };
    return { result: Q.layoutChecks.readTree(raw, shapes, repairs), repairs };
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
    const again = opened({ version: 2, fabrics, ...tree }, shapes);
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
  test('layout-checks: a version above 2 is refused as newer', () => {
    for (const version of [3, '3', 2.5]) assert.equal(refusalOf(file({ version })), NEWER, `version ${version}`);
    opened(file({ version: 2 }));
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
    opened(edge);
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
    const linked = opened(file({ blocks: [threeParts], centre: { width: 400, height: 400, pieces: [], grids: [grid({ across: 100, down: 100, cells })] }, order: [] }));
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

  test('layout-checks: row 3: a bad part is dropped on its own and counted against its block', () => {
    const parts = [piece('p1', 1, 1), piece('p2', 3, 3, { shapeId: 'gone' }), piece('p1', 3, 1), piece('not an id', 1, 3), null, piece('p5', 2, 2, { fabricId: 7 })];
    const opening = opened(file({ blocks: [definition({ parts })] })), { tree, repairs } = opening;
    assert.deepEqual(tree.blocks[0].parts, [piece('p1', 1, 1)], 'the definition keeps its good part');
    assert.deepEqual(gridsOf(tree)[0].cells.map((cell) => cell.ids), [{ p1: 'c1a' }, { p1: 'c2a' }]);
    assert.deepEqual(repairs, counted({ blockPiecesRemoved: 5, blockPiecesRemovedNamed: [{ name: 'Block 1', pieces: 5 }] }));
    reopens(opening);
  });

  test('layout-checks: row 4: a definition outside v1’s limits is dropped, itself uncounted', () => {
    const many = Array.from({ length: 5001 }, (_, i) => piece('p' + i, 1, 1));
    const blocks = [
      definition({ id: 'wide', width: 1001 }), definition({ id: 'flat', height: 0 }), definition({ id: 'many', parts: many }),
      definition({ id: 'blank', name: ' ' }), definition({ name: 'First' }), definition({ name: 'Second' }),
    ];
    const grids = ['wide', 'flat', 'many', 'blank', 'blk_1'].map((id, i) => grid({ id: 'grd_' + i, block: id, top: 4 * i, across: 1, cells: [copy({})] }));
    const { tree, repairs } = opened(file({ blocks, centre: { grids, height: 20 } }));
    assert.deepEqual(tree.blocks.map((d) => [d.id, d.name]), [['blk_1', 'First']], 'the first of an id is kept');
    assert.deepEqual(gridsOf(tree).map((g) => g.block), ['blk_1']);
    const named = [{ name: 'Block 1', grids: 3, blocks: 3 }, { name: null, grids: 1, blocks: 1 }];
    assert.deepEqual(repairs, counted({ blockGridsRemoved: 4, blockGridsRemovedNamed: named }),
      'nothing counted at row 4: their grids go at row 7, the last without a name to show');
    // Only the first 500 definitions are read.
    const fillers = Array.from({ length: 500 }, (_, i) => definition({ id: 'fill_' + i }));
    const late = opened(file({ blocks: [...fillers, definition()] }));
    assert.deepEqual([late.tree.blocks, gridsOf(late.tree)], [[], []]);
  });

  // The milestone 4 review, M24: a side that rounds to 0 at the 0.0001″ the app keeps lengths to (under 0.00005″) cannot
  // be cut. A definition with one cannot be read, so its grid goes at row 7, counted by its name, and no plain block is
  // laid on a shape of no size; a pieced grid with such a cell is removed as one without a cell size.
  test('layout-checks: row 4: a definition whose side rounds to 0 is dropped, and its grid removed at row 7, counted by name', () => {
    const tiny = definition({ name: 'Tiny', width: 0.00001, height: 0.00001 });
    const plainBeside = grid({ arrangement: 'alternate', cells: [copyOf(1), { plain: { id: 'pl' } }] });
    const { tree, repairs } = opened(file({ blocks: [tiny], centre: { grids: [plainBeside] } }));
    assert.deepEqual([tree.blocks, gridsOf(tree), tree.order], [[], [], ['a']]);
    assert.deepEqual(repairs, counted({ blockGridsRemoved: 1, blockGridsRemovedNamed: [{ name: 'Tiny', grids: 1, blocks: 2 }] }));
    // At 0.00005″ a side rounds to 0.0001″, which can be cut.
    const thin = opened(file({ blocks: [definition({ width: 0.00005 })] }));
    assert.deepEqual([thin.tree.blocks.length, gridsOf(thin.tree).length, thin.repairs], [1, 1, NO_REPAIRS()]);
    const pieced = (cellWidth) => ({ id: 'grd_p', left: 0, top: 0, arrangement: 'pieced', cellWidth, cellHeight: 4, across: 1, down: 1,
      cells: [{ pieces: [] }], plainFabric: null, triangles: null, sashing: null });
    const cells = [0.00004, 0.00005].map((side) => opened(file({ centre: { grids: [pieced(side)] }, order: ['a'] })));
    assert.deepEqual(cells.map(({ tree: t }) => gridsOf(t).map((g) => g.cellWidth)), [[], [0.00005]], "a pieced grid's cell side");
    assert.deepEqual(cells[0].repairs, counted({ blockGridsRemoved: 1, blockGridsRemovedNamed: [{ name: null, grids: 1, blocks: 1 }] }));
  });

  test('layout-checks: row 5: borders past 20 are dropped outermost first, and so is a border without a width, counted', () => {
    const borders = [border(0), border(1e-300), ...Array.from({ length: 22 }, (_, i) => border(1, { fabric: 'f' + i }))];
    const opening = opened(file({ borders })), { tree, repairs } = opening;
    assert.deepEqual(tree.layout.borders.map((b) => b.fabric), Array.from({ length: 20 }, (_, i) => 'f' + i));
    assert.deepEqual(repairs, counted({ bordersRemoved: 4 }), 'one too thin to cut, as Q.geo.round reads it');
    reopens(opening);
  });

  test('layout-checks: row 6: the centre is reduced first, then outer borders are dropped, so no side passes 1,000″', () => {
    // 990″ across inside two 5″ borders is 1,010″: the centre loses 20″ across.
    const reduced = opened(file({ centre: { width: 990, height: 500 }, borders: [border(5), border(5)] }));
    assert.deepEqual([reduced.tree.layout.centre.width, reduced.tree.layout.centre.height, reduced.tree.layout.borders.length], [980, 500, 2]);
    assert.deepEqual(reduced.repairs, counted({ sidesReduced: 1 }));
    // Two 300″ borders leave no room for any centre: the outer one goes.
    const dropped = opened(file({ centre: { width: 100, height: 100 }, borders: [border(300), border(300)] }));
    assert.deepEqual([dropped.tree.layout.centre.width, dropped.tree.layout.borders.length], [100, 1]);
    assert.deepEqual(dropped.repairs, counted({ bordersRemoved: 1 }));
    // A side that is not above 0 is the default quilt's, uncounted, as v1 reads a quilt's side.
    const unsized = opened(file({ centre: { width: 'none', height: 0 } }));
    assert.deepEqual([unsized.tree.layout.centre.width, unsized.tree.layout.centre.height], [36, 36]);
    assert.deepEqual(unsized.repairs, NO_REPAIRS());
    // The milestone 4 review, I2: so is one that cannot be cut, rounding to 0 at the 0.0001″ the app keeps lengths to.
    const uncut = opened(file({ centre: { width: 0.00004, height: 0.00005 } }));
    assert.deepEqual([uncut.tree.layout.centre.width, uncut.tree.layout.centre.height, uncut.repairs], [36, 0.00005, NO_REPAIRS()]);
  });

  test('layout-checks: row 7: a bad grid field takes its default', () => {
    const sashing = { width: -2, fabric: null, cornerstones: false, cornerFabric: null, own: {} };
    const grids = [
      grid({ arrangement: 'diagonal', left: 'far', top: 1e9, sashing, plainFabric: 7 }),
      grid({ left: 20, cells: [copy({ p1: 'd1', p2: 'd2' }), copy({ p1: 'd3', p2: 'd4' })], sashing: { ...sashing, width: 1e-300 } }),
      grid({ id: 'grd_3', top: 8, arrangement: 'pieced', across: 101, cells: [copy({ p1: 'e1', p2: 'e2' }), copy({ p1: 'e3', p2: 'e4' })] }),
      grid({ id: 'grd_4', top: 12, block: 'blk_2', arrangement: 'onPoint', cells: [], cellWidth: 3 }),
      { id: 'grd_5', left: 0, top: 16, arrangement: 'straight', cellWidth: 4, cellHeight: 4, across: 1, down: 1, cells: [{ pieces: [piece('q', 1, 1)] }],
        plainFabric: null, triangles: null, sashing: { width: 1, fabric: 'f1', cornerstones: 'yes', cornerFabric: 'not a fabric', own: [] } },
      grid({ id: 'centre', top: 24, across: 1, cells: [copyOf(9)] }),
    ];
    const blocks = [definition(), definition({ id: 'blk_2', width: 4, height: 2, parts: [piece('p1', 1, 1)] })];
    const opening = opened(file({ blocks, centre: { grids, height: 28 } })), { tree, repairs } = opening;
    const [first, second, third, fourth, fifth, sixth] = gridsOf(tree);
    assert.deepEqual([first.arrangement, first.left, first.top, first.sashing, first.plainFabric], ['straight', 0, 0, null, null]);
    assert.ok(Q.geo.isIdentifier(second.id) && second.id !== 'grd_1', `a repeated id gets a new one: ${second.id}`);
    assert.equal(second.sashing, null, 'a sashing too thin to cut');
    assert.deepEqual([third.arrangement, third.across], ['straight', 1], "a block grid is never 'pieced'; across past MAX_BLOCKS is 1");
    assert.equal(fourth.arrangement, 'straight', 'on point needs a square block');
    assert.ok(!('cellWidth' in fourth), "a block grid's cell is its block's size, so a stored cell size goes");
    assert.deepEqual([fifth.arrangement, fifth.sashing], ['pieced', { width: 1, fabric: 'f1', cornerstones: false, cornerFabric: null, own: {} }],
      'a grid without a block is a pieced grid');
    assert.equal(Q.layout.CENTRE, 'centre');
    assert.ok(Q.geo.isIdentifier(sixth.id) && sixth.id !== Q.layout.CENTRE, `the centre's own name gets a new id: ${sixth.id}`);
    assert.deepEqual(repairs, counted({ blocksRemoved: 1 }), 'only the copy dropped with the extra cell, at row 8');
    reopens(opening);
  });

  test('layout-checks: row 7: a grid naming no definition is removed, by name', () => {
    const grids = [
      grid({ id: 'grd_9', block: 'blk_gone', across: 3, down: 3, cells: copies(9) }),
      grid(),
      { id: 'grd_p', left: 0, top: 8, arrangement: 'pieced', cellWidth: 0, cellHeight: 4, across: 1, down: 1, cells: [{ pieces: [piece('q', 1, 1)] }],
        plainFabric: null, triangles: null, sashing: null },
    ];
    const { tree, repairs } = opened(file({ centre: { grids, height: 20 } }));
    assert.deepEqual(gridsOf(tree).map((g) => g.id), ['grd_1']);
    assert.deepEqual(repairs, counted({ blockGridsRemoved: 2, blockGridsRemovedNamed: [{ name: null, grids: 2, blocks: 10 }] }),
      'no definition and no block to name them by');
    // The 501st grid is past the cap.
    const many = Array.from({ length: 501 }, (_, i) => grid({ id: 'grd_' + i, top: 4 * i, across: 1, cells: [copy({})] }));
    const capped = opened(file({ centre: { grids: many } }));
    assert.equal(gridsOf(capped.tree).length, 500);
    assert.deepEqual(capped.repairs, counted({ blockGridsRemoved: 1, blockGridsRemovedNamed: [{ name: 'Block 1', grids: 1, blocks: 1 }] }));
  });

  test('layout-checks: row 8: a misfitting cell is emptied and counted as blocks removed', () => {
    const cells = [copyOf(1), copyOf(2, 90), copyOf(3, 30), { copy: turn(), plain: { id: 'x' } }, { pieces: [piece('q', 1, 1)] }, { ids: { p1: 'zz' }, foo: 1 }];
    const grids = [grid({ across: 3, down: 2, cells }), grid({ id: 'grd_2', top: 8, across: 1, cells: [copyOf(7), copyOf(8)] })];
    const opening = opened(file({ centre: { grids, height: 20 } })), { tree, repairs } = opening;
    const [kept, trimmed] = gridsOf(tree);
    assert.deepEqual(kept.cells, [copyOf(1), copyOf(2, 90), {}, {}, { pieces: [piece('q', 1, 1)] }, {}],
      'a 30° turn and two kinds at once misfit; an empty cell holds nothing else');
    assert.deepEqual(trimmed.cells, [copyOf(7)], 'the extra cell is dropped');
    assert.deepEqual(repairs, counted({ blocksRemoved: 3 }));
    reopens(opening);
    const missing = opened(file({ centre: { grids: [grid({ across: 3, cells: [copyOf(1)] })] } }));
    assert.deepEqual(gridsOf(missing.tree)[0].cells, [copyOf(1), {}, {}], 'the missing cells are empty');
  });

  test('layout-checks: row 8: a copy fits its cell by its block’s shape, and a plain block or copy only a block grid', () => {
    const oblong = definition({ id: 'blk_2', width: 4, height: 2, parts: [piece('p1', 1, 1)] });
    const one = (rotation, flipX) => ({ copy: turn(rotation, flipX), ids: { p1: `o${rotation}_${flipX}` } });
    const onPointCopy = (rotation) => ({ copy: turn(rotation), ids: { p1: `q${rotation}a`, p2: `q${rotation}b` } });
    const grids = [
      grid({ block: 'blk_2', across: 4, down: 1, cells: [one(180, 1), one(0, -1), one(90, 1), one(270, -1)] }),
      grid({ id: 'grd_2', top: 4, arrangement: 'onPoint', across: 2, down: 2, cells: [onPointCopy(45), onPointCopy(135), onPointCopy(0), { plain: { id: 'pl' } }, {}] }),
      { id: 'grd_3', left: 0, top: 20, arrangement: 'pieced', cellWidth: 4, cellHeight: 4, across: 3, down: 1,
        cells: [copyOf(5), { plain: { id: 'pl2' } }, { pieces: [] }], plainFabric: null, triangles: null, sashing: null },
    ];
    const opening = opened(file({ blocks: [definition(), oblong], centre: { grids, width: 40, height: 40 } })), { tree, repairs } = opening;
    const [rectangles, onPoint, pieced] = gridsOf(tree);
    reopens(opening);
    assert.deepEqual(rectangles.cells, [one(180, 1), one(0, -1), {}, {}], 'a rectangle turns by halves; a mirror always fits');
    assert.deepEqual(onPoint.cells, [onPointCopy(45), onPointCopy(135), {}, {}, {}], 'on point: 45° plus quarters; no plain block');
    assert.deepEqual(pieced.cells, [{}, {}, { pieces: [] }]);
    assert.deepEqual(repairs, counted({ blocksRemoved: 4 }), 'the copies emptied; a plain block is no copy');
  });

  test('layout-checks: row 9: a grid laying a piece past ±100,000″ is moved to 0,0, its pieces counted as put back', () => {
    // The second copy's centre is at 100,000, so its part p2 lies at 100,001.
    const far = grid({ left: 99994 });
    const opening = opened(file({ centre: { grids: [far, grid({ id: 'grd_2', left: 99990, top: 8, across: 1, cells: [copyOf(3)] })], height: 20 } }));
    const { tree, repairs } = opening;
    assert.deepEqual(gridsOf(tree).map((g) => [g.left, g.top]), [[0, 0], [99990, 8]], 'a grid within reach stays');
    assert.deepEqual(repairs, counted({ piecesPutBack: 1 }));
    reopens(opening);
    // A part 99,999″ along its block lies past the range in the second copy wherever the grid goes: the grid is removed.
    const reaching = definition({ parts: [piece('p1', 99999, 1)] });
    const gone = opened(file({ blocks: [reaching], centre: { grids: [grid({ cells: [copy({ p1: 'r1' }), copy({ p1: 'r2' })] })] } }));
    assert.deepEqual(gridsOf(gone.tree), []);
    assert.deepEqual(gone.repairs, counted({ blockGridsRemoved: 1, blockGridsRemovedNamed: [{ name: 'Block 1', grids: 1, blocks: 2 }] }));
  });

  test('layout-checks: row 10: a repeated id gets a new one and a missing one is made, uncounted', () => {
    const sashing = { width: 1, fabric: null, cornerstones: false, cornerFabric: null, own: {} };
    const grids = [
      grid({ cells: [copy({ p1: 'a', p2: 7 }), copy({})], sashing }),
      grid({ id: 'grd_2', top: 8, arrangement: 'alternate', cells: [copyOf(3), { plain: {} }] }),
    ];
    const borders = [border(1, { own: { left: { id: 'c3a' } } })];
    const raw = file({ centre: { pieces: [piece('a', 10, 2), piece('a', 10, 3)], grids, height: 20 }, borders });
    const opening = opened(raw), { tree, repairs } = opening;
    const ids = pieceIdsOf(tree);
    assert.equal(ids.length, 2 + 4 + 1 + 3 + 4, 'loose, copies, the upright strip, the second grid, the border strips');
    assert.equal(new Set(ids).size, ids.length, 'every id unique');
    assert.ok(ids.every(Q.geo.isIdentifier), 'every id readable');
    assert.deepEqual([ids[0], gridsOf(tree)[1].cells[0].ids.p1], ['a', 'c3a'], 'the first holder keeps its id');
    assert.deepEqual(Object.keys(gridsOf(tree)[0].sashing.own), ['u:r0:c0'], 'the sashing strip has an entry');
    assert.deepEqual(Object.keys(tree.layout.borders[0].own).sort(), ['bottom', 'left', 'right', 'top']);
    assert.deepEqual(repairs, NO_REPAIRS());
    reopens(opening);
  });

  test('layout-checks: row 11: own keys that name no slot are dropped, uncounted', () => {
    const own = JSON.parse('{"left":{"id":"b1","fabricId":"f1"},"middle":{"id":"b9"},"__proto__":{"id":"b8"},"top":{"id":"b2","fabricId":5}}');
    const sashing = { width: 1, fabric: null, cornerstones: false, cornerFabric: null, own: { 'u:r0:c0': { id: 's1' }, 'u:r5:c0': { id: 's9' } } };
    const opening = opened(file({ centre: { grids: [grid({ sashing })] }, borders: [border(1, { own })] })), { tree, repairs } = opening;
    const kept = tree.layout.borders[0].own;
    assert.deepEqual(Object.keys(kept), ['left', 'right', 'top', 'bottom'], 'in slot order, made entries among them');
    assert.deepEqual([kept.left, kept.top], [{ id: 'b1', fabricId: 'f1' }, { id: 'b2' }], 'an own fabric that is no id is removed');
    assert.deepEqual(Object.keys(gridsOf(tree)[0].sashing.own), ['u:r0:c0']);
    assert.deepEqual(repairs, NO_REPAIRS());
    reopens(opening);
  });
  // Task 4.1's report: a print placement is an object (the schema's PrintPlacement). One that is not is removed, as an
  // own fabric that is no id is, so the slot shows its node's and the file the app saves again meets the schema.
  test('layout-checks: row 11: an own entry\'s or a plain block\'s fill that is not an object is removed, uncounted', () => {
    const own = { left: { id: 'b1', fill: 'zoom' }, right: { id: 'b2', fill: [2] }, top: { id: 'b3', fill: { zoom: '2' } }, bottom: { id: 'b4', fill: 5 } };
    const cells = [copyOf(1), { plain: { id: 'pl', fabricId: null, fill: 'big' } }];
    const opening = opened(file({ centre: { grids: [grid({ cells })] }, borders: [border(1, { own })], order: ['a', 'c1a', 'c1b', 'pl'] }));
    const { tree, repairs } = opening;
    assert.deepEqual(tree.layout.borders[0].own, { left: { id: 'b1' }, right: { id: 'b2' }, top: { id: 'b3', fill: { zoom: 2 } }, bottom: { id: 'b4' } });
    assert.deepEqual(gridsOf(tree)[0].cells[1], { plain: { id: 'pl', fabricId: null } });
    assert.deepEqual(repairs, NO_REPAIRS());
    reopens(opening);
  });
  // Task 4.1's report: format 2 links a block through its grid's cells, and a piece it stores has no block field
  // (QUILT_FORMAT.md). One a file gives a loose piece, a cell's piece or a part is dropped: the view would pass it on
  // as a link, and the file the app saves would not meet the schema.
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
    const opening = opened(file({
      borders: [
        { width: 2, fabric: 'navy', mitred: true, own: slots() },
        { width: 2, fabric: 'cream', mitred: false, own: { left: { id: 'cl' }, right: { id: 'cr' }, top: { id: 'ct' }, bottom: { id: 'cb' } } },
        { width: 2, fabric: null, mitred: 'yes', own: { left: { id: 'dl' }, right: { id: 'dr' }, top: { id: 'dt' }, bottom: { id: 'db' } } },
      ],
    }));
    const [b0, b1, b2] = opening.tree.layout.borders;
    assert.equal(b0.mitred, true);
    assert.deepEqual(Object.keys(b0), ['width', 'fabric', 'mitred', 'own'], 'mitred border key order matches Q.borders');
    assert.equal('mitred' in b1, false);
    assert.deepEqual(Object.keys(b1), ['width', 'fabric', 'own'], 'butted border key order matches Q.borders');
    assert.equal('mitred' in b2, false);
    assert.deepEqual(opening.repairs, NO_REPAIRS());
    reopens(opening);
  });

  test('layout-checks: prototype names in fabric references, slot entries, and laid piece ids are rejected or replaced', () => {
    const sashing = { width: 1, fabric: '__proto__', cornerstones: true, cornerFabric: 'constructor', own: { 'u:r0:c0': { id: 'prototype', fabricId: '__proto__' } } };
    const onPoint = grid({
      id: 'grd_2', top: 8, arrangement: 'onPoint', across: 1, down: 1,
      cells: [{ copy: turn(45), ids: { p1: '__proto__', p2: 'constructor' } }],
      triangles: { fabric: 'prototype', own: { 'corner:topLeft': { id: 'prototype', fabricId: 'constructor' } } },
    });
    const plain = grid({ id: 'grd_1', arrangement: 'alternate', across: 2, down: 1, plainFabric: '__proto__',
      cells: [copyOf(1), { plain: { id: 'constructor', fabricId: 'prototype' } }], sashing });
    const borders = [border(2, { fabric: 'constructor', own: { left: { id: '__proto__', fabricId: 'prototype' } } })];
    const opening = opened(file({ centre: { grids: [plain, onPoint], height: 20 }, borders }));
    const [g1, g2] = gridsOf(opening.tree), b0 = opening.tree.layout.borders[0];
    assert.equal(g1.plainFabric, null, 'plainFabric rejects prototype name');
    assert.equal(g1.sashing.fabric, null, 'sashing.fabric rejects prototype name');
    assert.equal(g1.sashing.cornerFabric, null, 'sashing.cornerFabric rejects prototype name');
    assert.equal('fabricId' in g1.sashing.own['u:r0:c0'], false, 'sashing slot fabricId drops prototype name');
    assert.equal('fabricId' in g1.cells[1].plain, false, 'plain cell fabricId drops prototype name');
    assert.equal(g2.triangles.fabric, null, 'triangles.fabric rejects prototype name');
    assert.equal('fabricId' in g2.triangles.own['corner:topLeft'], false, 'triangle slot fabricId drops prototype name');
    assert.equal(b0.fabric, null, 'border.fabric rejects prototype name');
    assert.equal('fabricId' in b0.own.left, false, 'border slot fabricId drops prototype name');
    const allIds = pieceIdsOf(opening.tree);
    assert.equal(allIds.some(Q.geo.isPrototypeName), false, 'no laid piece id keeps a prototype name');
    assert.ok(allIds.every(Q.geo.isIdentifier), 'every replacement id is a valid identifier');
    assert.deepEqual(opening.repairs, NO_REPAIRS());
    reopens(opening);
  });

  test('layout-checks: row 12: order gains missing ids at the end, uncounted', () => {
    const { tree, repairs } = opened(file({ order: ['c2b', 'zz', 'a', 'c2b', 42] }));
    assert.deepEqual(tree.order, ['c2b', 'a', 'c1a', 'c1b', 'c2a']);
    assert.deepEqual(repairs, NO_REPAIRS());
  });

  test('layout-checks: row 13: a definition no grid names is dropped, uncounted', () => {
    const { tree, repairs } = opened(file({ blocks: [definition({ id: 'blk_0' }), definition()] }));
    assert.deepEqual(tree.blocks.map((d) => d.id), ['blk_1']);
    assert.deepEqual(repairs, NO_REPAIRS());
  });

  // ---------------------------------------------------------------- reading
  test('layout-checks: quoted numbers and prototype keys are read as v1 reads them', () => {
    const text = JSON.stringify(file({ borders: [border(2)] }))
      .replace('"width":12', '"width":"12"')
      .replace('"across":2', '"across":"2"')
      .replace('"x":1,', '"x":"1",')
      .replace('"width":2,', '"width":"2",')
      .replace('"rotation":0,"flipX":1,"flipY":1},"ids":{"p1":"c1a"', '"rotation":"0","flipX":"-1","flipY":1},"ids":{"__proto__":"pc_x","p1":"c1a"')
      .replace('"own":{}}]', '"own":{"__proto__":{"id":"pc_y"}}}]')
      .replace('{"copy":{"rotation":"0"', '{"__proto__":{"x":1},"copy":{"__proto__":{"y":1},"rotation":"0"');
    const raw = JSON.parse(text);
    const opening = opened(raw), { tree, repairs } = opening;
    const { centre, borders } = tree.layout, [first] = centre.grids[0].cells;
    assert.deepEqual([centre.width, centre.grids[0].across, tree.blocks[0].parts[0].x, borders[0].width], [12, 2, 1, 2], 'quoted numbers');
    assert.deepEqual(first.copy, turn(0, -1), 'a quoted turn, and a flip read as v1 reads one; a prototype key goes');
    assert.deepEqual(Object.keys(first), ['copy', 'ids'], 'a cell key naming a prototype goes');
    assert.deepEqual(Object.keys(first.ids), ['p1', 'p2'], 'an ids key naming a prototype is skipped');
    assert.equal(Object.getPrototypeOf(first.ids), Object.prototype);
    assert.deepEqual(Object.keys(borders[0].own).sort(), ['bottom', 'left', 'right', 'top'], 'an own key naming a prototype is skipped');
    assert.equal(Object.getPrototypeOf(borders[0].own), Object.prototype);
    assert.equal(({}).id, undefined, 'nothing reached a prototype');
    assert.deepEqual(repairs, NO_REPAIRS());
    reopens(opening);
  });

  test('layout-checks: rows run in order: a definition dropped at row 4 removes its grid at row 7', () => {
    const star = definition({ name: 'Star', width: 0 });
    const { tree, repairs } = opened(file({ blocks: [star], centre: { grids: [grid({ across: 3, down: 3, cells: copies(9) })], height: 12 } }));
    assert.deepEqual([tree.blocks, gridsOf(tree), tree.order], [[], [], ['a']]);
    assert.deepEqual(repairs, counted({ blockGridsRemoved: 1, blockGridsRemovedNamed: [{ name: 'Star', grids: 1, blocks: 9 }] }));
    // A definition losing every part at row 3 goes at row 4, and its grid at row 7.
    const emptied = opened(file({ blocks: [definition({ parts: [piece('p1', 1, 1, { shapeId: 'gone' })] })] }));
    assert.deepEqual([emptied.tree.blocks, gridsOf(emptied.tree)], [[], []]);
    assert.deepEqual(emptied.repairs, counted({
      blockPiecesRemoved: 1, blockPiecesRemovedNamed: [{ name: 'Block 1', pieces: 1 }],
      blockGridsRemoved: 1, blockGridsRemovedNamed: [{ name: 'Block 1', grids: 1, blocks: 2 }],
    }));
  });

  test('layout-checks: removals are told once per block name, however many there are', () => {
    const losingOne = (id) => definition({ id, name: 'Star', parts: [piece('p1', 1, 1), piece('p2', 3, 3, { shapeId: 'gone' })] });
    const blocks = [definition({ id: 'blk_s', name: 'Star', width: 0 }), losingOne('blk_t'), losingOne('blk_u')];
    const nine = (id, top) => grid({ id, block: 'blk_s', top, across: 3, down: 3, cells: copies(9) });
    const one = (id, block, top) => grid({ id, block, top, across: 1, cells: [copy({})] });
    const grids = [nine('grd_a', 0), nine('grd_b', 12), one('grd_t', 'blk_t', 24), one('grd_u', 'blk_u', 28), ...new Array(200000).fill(0)];
    const { repairs } = opened(file({ blocks, centre: { grids, height: 40 } }));
    assert.deepEqual(repairs, counted({
      blockPiecesRemoved: 2, blockPiecesRemovedNamed: [{ name: 'Star', pieces: 2 }],
      blockGridsRemoved: 200002, blockGridsRemovedNamed: [{ name: 'Star', grids: 2, blocks: 18 }, { name: null, grids: 200000, blocks: 0 }],
    }));
  });

  test('layout-checks: a loose piece whose id cannot be read refuses the file, as v1 refuses one', () => {
    const unreadable = 'This file holds a piece, shape or fabric that cannot be read.';
    assert.equal(refusalOf(file({ centre: { pieces: [piece('not an id', 1, 1)] } })), unreadable, 'in the centre');
    assert.equal(refusalOf(file({ centre: { pieces: [null] } })), unreadable, 'not an object');
    const cellPieces = grid({ id: 'grd_2', top: 4, across: 1, cells: [{ pieces: [piece('q', 1, 1, { shapeId: 5 })] }] });
    assert.equal(refusalOf(file({ centre: { grids: [grid(), cellPieces], height: 8 } })), unreadable, 'in a cell');
  });
})();
