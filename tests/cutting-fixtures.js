(function () {
  'use strict';
  let n = 0;
  // The samples whose files were cut to 36″ in format 3 (task 2.4); the cutting tests read them as v0.7.1 saved them.
  const FULL_QUILT_FIXTURES = ['churn-dash', 'sawtooth-star', 'ohio-star'];
  const next = (prefix) => prefix + ++n;
  const fx = {
    shape: (type, params = {}, id = next('shape')) => ({ id, name: Q.geo.SHAPE_TYPES[type].label, type, params, points: Q.geo.buildShape(type, params) }),
    custom: (points, name = 'Custom shape', id = next('shape')) => ({ id, name, type: 'custom', params: null, points }),
    fabric: (name, id = next('fabric')) => ({ id, name, kind: 'color', color: '#345678' }),
    piece: (shape, overrides = {}) => ({ id: next('piece'), shapeId: shape.id, x: 0, y: 0, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: null, ...overrides }),
    // A scale-1 piece whose bounding box starts at (left, top): x and y are the box centre (js/geometry.js pivots there).
    at(shape, left, top, overrides = {}) { const b = Q.geo.shapeBounds(shape); return fx.piece(shape, { x: left + b.w / 2, y: top + b.h / 2, ...overrides }); },
    many: (count, make) => Array.from({ length: count }, (_, i) => make(i)),
    // The corners of a 4″ square ring round a 2″ hole, cut open on its right from y = low to y = high: the design's
    // overlap cases. Open 0.3″ (1.85 to 2.15), its ¼″ seam allowance overlaps itself; open 0.6″ (1.7 to 2.3), it does not.
    ring: (low, high) => [[0, 0], [4, 0], [4, low], [3, low], [3, 1], [1, 1], [1, 3], [3, 3], [3, high], [4, high], [4, 4], [0, 4]],
    state: ({ shapes = [], fabrics = [], pieces = [], quilt = {} } = {}) => ({ name: 'Test quilt', quilt: { width: 36, height: 36, ...quilt }, shapes, fabrics, pieces, locked: false }),
    // Independent reference values for strip, recipe and chart tests.
    seams: Object.freeze([0.125, 0.25, 0.375, 0.5]),
    cuttingSettings: (overrides) => ({ seam: 0.25, width: 40, waste: 10, backingExtra: 4, bindingStrip: 2.5, copies: 1, ...overrides }),
    oneShape: (shape, count, piece = {}, quilt = {}) => fx.state({
      shapes: [shape], fabrics: [fx.fabric('Navy', 'A')], quilt,
      pieces: fx.many(count, () => fx.piece(shape, { fabricId: 'A', ...piece })),
    }),
    // Hand-worked strip sharing examples. Each row gives the shape, finished
    // measures and patch count. The guide and yardage tests check different outputs.
    stripSharing: {
      A: [['square', { size: 12 }, 6], ['square', { size: 2 }, 10]],
      B: [['square', { size: 12 }, 6], ['square', { size: 3 }, 10]],
      C: [['square', { size: 12 }, 6], ['square', { size: 2 }, 4], ['square', { size: 1.5 }, 20]],
      D: [['square', { size: 12 }, 6], ['square', { size: 2 }, 16], ['square', { size: 1.5 }, 6]],
      E: [['square', { size: 12 }, 6], ['square', { size: 2 }, 20], ['square', { size: 1.5 }, 7]],
      F: [['hst', { size: 4 }, 36], ['rectangle', { w: 4, h: 2 }, 36]],
      G: [['square', { size: 6 }, 4], ['square', { size: 3 }, 6]],
      H: [['square', { size: 18 }, 1], ['square', { size: 5 }, 1]],
      I: [['square', { size: 12 }, 2], ['hst', { size: 2 }, 8]],
      K: [['square', { size: 12 }, 3], ['square', { size: 2 }, 5]],
    },

    // A flat fx.state object converted into a Format 3 .quilt JSON object (for Q.store.importProjectFile).
    projectFile(state) {
      const q = state.quilt || {};
      const { width = 36, height = 36, blocks: _ignoredBlocks, ...quilt } = q;
      const shapes = (state.shapes || []).map((s) => (
        s.type === 'custom'
          ? { id: s.id, name: s.name, type: 'custom', params: null, points: structuredClone(s.points) }
          : { id: s.id, name: s.name, type: s.type, params: structuredClone(s.params || {}) }
      ));
      const loose = (state.pieces || []).map(({ block, origin, ...p }) => structuredClone(p));
      return {
        app: 'quilt-designer', version: 3, name: state.name || 'Test quilt', quilt: structuredClone(quilt),
        locked: Boolean(state.locked), shapes, fabrics: structuredClone(state.fabrics || []),
        blocks: [], layout: { centre: { width, height, pieces: loose, grids: [] }, borders: [] },
        order: loose.map((p) => p.id),
      };
    },
    // View any Format 3 .quilt file object into the in-memory store state shape.
    viewFile(rawFile) {
      const file = structuredClone(rawFile);
      const read = Q.layoutChecks.readTree(file, file.shapes, { ...Q.store.NO_REPAIRS });
      if (!read.ok) throw new Error(read.error);
      const seen = Q.layout.view(read.tree, read.shapes);
      const { width: _w, height: _h, blocks: _b, ...quiltRest } = file.quilt || {};
      return { name: file.name, quilt: { ...quiltRest, width: seen.width, height: seen.height }, shapes: seen.shapes, fabrics: read.fabrics, pieces: seen.pieces, locked: Boolean(file.locked), ...read.tree };
    },
    // A state fx.state makes, as the store holds a quilt in format 3: its tree (blocks, layout, order) and the view of it.
    design(state) {
      const q = state.quilt || {};
      const { width = 36, height = 36, blocks: _b, ...quilt } = q;
      const shapes = (state.shapes || []).slice();
      const loose = (state.pieces || []).map(({ block, origin, ...p }) => structuredClone(p));
      const tree = { blocks: [], layout: { centre: { width, height, pieces: loose, grids: [] }, borders: [] }, order: loose.map((p) => p.id) };
      const seen = Q.layout.view(tree, shapes);
      return { ...state, fabrics: (state.fabrics || []).slice(), quilt: { ...quilt, width: seen.width, height: seen.height }, shapes: seen.shapes, pieces: seen.pieces, ...tree };
    },
    // A sample quilt's file as the store opens it: its tree with the view of it. Churn Dash, Sawtooth Star and Ohio Star
    // are served from the 44″ Format 3 gate fixtures (tests/gate/fixtures/), so tests counting their sashing, border and
    // 165 or 201 pieces keep their exact geometry.
    sampleFile(slug) {
      if (FULL_QUILT_FIXTURES.includes(slug)) {
        const gf = (window.GATE_FIXTURES || {})[slug];
        if (!gf) throw new Error(`fx.sampleFile('${slug}') needs the gate sample file in window.GATE_FIXTURES: run the page with tests/run-page.py`);
        return fx.viewFile(gf.saved);
      }
      return fx.viewFile(Q.sampleQuiltFiles.files[slug]);
    },
    // Each fabric pair fills a square with the second triangle turned 180°.
    triangleRow(pairs, shape) {
      const { size } = shape.params;
      return { shapes: [shape], pieces: pairs.flatMap(([a, b], i) => [
        fx.at(shape, i * size, 0, { fabricId: a }),
        fx.at(shape, i * size, 0, { rotation: 180, fabricId: b }),
      ]) };
    },
    sewingFabrics: () => [fx.fabric('Cream', 'cream'), fx.fabric('Navy', 'navy'), fx.fabric('Teal', 'teal')],
    // A row of hourglass squares of side size from (0, 0), each four quarter-square triangles in the fabrics of one [a, b]
    // of pairs: a above and below its centre, b left and right of it, as Ohio Star lays them. { shapes, pieces }.
    hourglassRow(pairs, size = 4) {
      const qst = fx.shape('qst', { size }), half = size / 2, quarter = size / 4;
      return { shapes: [qst], pieces: pairs.flatMap(([a, b], i) => [
        fx.at(qst, i * size, 0, { fabricId: a }), fx.at(qst, i * size, half, { rotation: 180, fabricId: a }),
        fx.at(qst, i * size - quarter, quarter, { rotation: 270, fabricId: b }), fx.at(qst, i * size + quarter, quarter, { rotation: 90, fabricId: b })]) };
    },
    // A row of flying geese w × w/2 from (0, 0), pointing down as Sawtooth Star's top row does, each a goose in a and its
    // two side triangles in b of one [a, b] of pairs. { shapes, pieces }.
    geeseRow(pairs, w = 6) {
      const goose = fx.shape('isoTriangle', { w, h: w / 2 }), side = fx.shape('hst', { size: w / 2 });
      return { shapes: [goose, side], pieces: pairs.flatMap(([a, b], i) => [
        fx.at(goose, i * w, 0, { rotation: 180, fabricId: a }),
        fx.at(side, i * w, 0, { rotation: 270, fabricId: b }), fx.at(side, i * w + w / 2, 0, { rotation: 180, fabricId: b })]) };
    },
    // A state with fabrics of names added at the end of its library, each with the id a sample quilt's file would give
    // it: fabric-teal for Teal.
    withFabrics: (state, ...names) => ({ ...state, fabrics: [...state.fabrics, ...names.map((name) => fx.fabric(name, 'fabric-' + name.toLowerCase()))] }),
    // Ohio Star's file with fabrics of names added to its library by withFabrics, some of its 36 hourglass
    // squares made again: for each [count, fabricsOf] of makes, the next count hourglasses each get, in order round its
    // centre, the four fabrics fabricsOf gives from the four it has (Cream, Navy, Cream, Navy or Navy, Cream, Navy, Cream).
    // The rest stay as they are. The hourglasses are taken in the order Q.cutPlan.sewnSets finds them.
    ohioHourglasses(makes, ...names) {
      const st = fx.withFabrics(fx.sampleFile('ohio-star'), ...names);
      const fabricOf = new Map(st.pieces.map((p) => [p.id, p.fabricId])), wanted = new Map();
      const hourglasses = Q.cutPlan.sewnSets(st, Q.cutPlan.settings(st.quilt)).hourglasses.slice();
      for (const [count, fabricsOf] of makes) {
        for (const set of hourglasses.splice(0, count)) {
          fabricsOf(set.pieceIds.map((id) => fabricOf.get(id))).forEach((fabricId, k) => wanted.set(set.pieceIds[k], fabricId));
        }
      }
      return { ...st, pieces: st.pieces.map((p) => (wanted.has(p.id) ? { ...p, fabricId: wanted.get(p.id) } : p)) };
    },
    // For ohioHourglasses: an hourglass's fabrics with its first Navy triangle in fabricId instead.
    oneNavyIn: (fabricId) => (fabricIds) => { const k = fabricIds.indexOf('fabric-navy'); return fabricIds.map((id, j) => (j === k ? fabricId : id)); },
    // cells triangle squares 1″ from (0, 0), across cells to a row (all of them in one row unless given), each two
    // half-square triangles 1″, One and Two (ids f1, f2), in a quilt just big enough. New pieces each call.
    hstPairs(cells, across = cells) {
      const hst = fx.shape('hst', { size: 1 });
      return fx.state({ shapes: [hst], fabrics: [fx.fabric('One', 'f1'), fx.fabric('Two', 'f2')], quilt: { width: across, height: Math.ceil(cells / across) },
        pieces: fx.many(cells, (i) => [0, 180].map((rotation, k) => fx.at(hst, i % across, Math.floor(i / across), { rotation, fabricId: k ? 'f2' : 'f1' }))).flat() });
    },
    // A snowball, [points, corners]: a 10″ square less four 2½″ corners, and the four half-square triangles that fill
    // them, each [x, y, rotation] from the square's top left, as cornered lays them.
    SNOWBALL: [[[2.5, 0], [7.5, 0], [10, 2.5], [10, 7.5], [7.5, 10], [2.5, 10], [0, 7.5], [0, 2.5]], [[0, 0, 0], [7.5, 0, 90], [7.5, 7.5, 180], [0, 7.5, 270]]],
    // A custom base of points at (left, 0), in fabric base, with half-square triangles of leg (2½″ unless given) in fabric
    // corner at each [x, y, rotation] of corners from it: { shapes, pieces }.
    cornered(points, left, corners, [base, corner], leg = 2.5) {
      const shape = fx.custom(points), hst = fx.shape('hst', { size: leg });
      return { shapes: [shape, hst], pieces: [fx.at(shape, left, 0, { fabricId: base }),
        ...corners.map(([x, y, rotation]) => fx.at(hst, left + x, y, { rotation, fabricId: corner }))] };
    },

    // ---------------------------------------------------------------- linked blocks (D3): every call makes new objects
    // NINE: a 36″ × 36″ quilt of nine 3″ squares (shape sq3) n1…n9, row by row from (0, 0), moved by (dx, dy): Navy
    // (navy) on n1, n3, n5, n7 and n9 and Cream (cream) on the rest.
    nine(dx = 0, dy = 0) {
      const sq3 = fx.shape('square', { size: 3 }, 'sq3');
      return fx.state({ shapes: [sq3], fabrics: navyAndCream(),
        pieces: fx.many(9, (i) => fx.piece(sq3, { id: 'n' + (i + 1), x: dx + 1.5 + 3 * (i % 3), y: dy + 1.5 + 3 * Math.floor(i / 3), fabricId: i % 2 ? 'cream' : 'navy' })) });
    },
    // A w″ Nine Patch in a 36″ × 36″ quilt, as the on-point probes draw it: nine w/3″ squares (shape sq) n1…n9, row by row
    // from (0, 0), Navy (navy) where column + row is even and Cream (cream) elsewhere, with Teal (teal) in the library
    // for the setting triangles.
    ninePatch(w) {
      const s = w / 3, sq = fx.shape('square', { size: s }, 'sq');
      return fx.state({ shapes: [sq], fabrics: [...navyAndCream(), fx.fabric('Teal', 'teal')],
        pieces: fx.many(9, (i) => fx.piece(sq, { id: 'n' + (i + 1), x: s * ((i % 3) + 0.5), y: s * (Math.floor(i / 3) + 0.5),
          fabricId: ((i % 3) + Math.floor(i / 3)) % 2 ? 'cream' : 'navy' })) });
    },
    // The text of file A of the D3 format probe (docs/plans/2026-12-09-beginner-path-phase-cd-probes/d3/make_fixtures.py):
    // a Nine Patch (blk_9p) laid 3 across and 4 down as placed blocks b1…b12, 27″ × 36″. edit(data), when given, either
    // changes the file's data in place or gives back new data, an object, which is written instead. Anything else it
    // gives back is not data (an arrow such as (data) => data.pieces.push(…) gives the list's new length).
    linkedFile(edit) {
      const data = probeLinked('A quilt.blocks');
      const given = edit ? edit(data) : undefined;
      return JSON.stringify(Q.geo.isPlainObject(given) ? given : data, null, 1);
    },
    // File P of the probe as a flat state and as a Format 3 .quilt JSON string: 108 loose pieces, no blocks.
    plainState: () => probePlainState('P plain'),
    plainFile: () => JSON.stringify(fx.projectFile(probePlainState('P plain')), null, 1),
    // A 240″ × 240″ state of 57,600 linked 1″ squares (shape sq1): a 3 × 3 definition blk_9p, parts p1…p9 at
    // (0.5 + c, 0.5 + r) row by row, placed as b1…b6400, 80 across and 80 down from the top left. Piece pc_<k>_p<n> is
    // part n of placed block k, Navy (navy) on odd parts and Cream (cream) on even ones.
    // A state the store would hold for this format 3 tree: the tree, and the view of it on the library `shapes`, with
    // fx.state's other fields (Navy and Cream when no fabrics are given).
    fromTree(tree, { shapes = [], fabrics = navyAndCream(), quilt = {} } = {}) {
      const seen = Q.layout.view(tree, shapes);
      return { ...fx.state({ shapes: seen.shapes, fabrics, pieces: seen.pieces, quilt: { ...quilt, width: seen.width, height: seen.height } }), ...tree };
    },
    // The format 3 state with the change applied as Q.quiltEdits.applyChange applies it: its quilt fields, its library
    // (removed shapes out, replaced ones in their place, added ones last) and its tree, with the view of them.
    applied(state, change) {
      const removed = new Set(change.removedShapeIds || []), replaced = new Map((change.replacedShapes || []).map((s) => [s.id, s]));
      const library = Q.layout.libraryOf(state.shapes).filter((s) => !removed.has(s.id)).map((s) => replaced.get(s.id) || s).concat(change.shapes || []);
      const tree = change.tree || { blocks: state.blocks, layout: state.layout, order: state.order };
      const seen = Q.layout.view(tree, library);
      return { ...state, quilt: { ...state.quilt, ...change.quilt, width: seen.width, height: seen.height }, shapes: seen.shapes, pieces: seen.pieces, ...tree };
    },
    // linked57600 in format 3: the definition blk_9p and one straight grid grd_1 of 80 × 80 copies, the copy in cell k
    // holding pieces pc_<k + 1>_p1…pc_<k + 1>_p9. Navy on odd parts, Cream on even ones, as the definition's parts hold.
    linkedGrid57600() {
      const sq1 = fx.shape('square', { size: 1 }, 'sq1');
      const parts = fx.many(9, (i) => ({ id: 'p' + (i + 1), shapeId: 'sq1', x: 0.5 + (i % 3), y: 0.5 + Math.floor(i / 3), rotation: 0, flipX: 1,
        flipY: 1, scale: 1, fabricId: i % 2 ? 'cream' : 'navy' }));
      const cells = fx.many(6400, (k) => ({ kind: 'linked', block: 'blk_9p', copy: { rotation: 0, flipX: 1, flipY: 1 }, ids: Object.fromEntries(parts.map((part) => [part.id, 'pc_' + (k + 1) + '_' + part.id])) }));
      const grid = { id: 'grd_1', left: 0, top: 0, block: 'blk_9p', arrangement: 'straight', across: 80, down: 80, cells, plainFabric: null, triangles: null, sashing: null };
      const order = cells.flatMap((cell) => Object.values(cell.ids));
      const tree = { blocks: [{ id: 'blk_9p', name: 'Nine Patch', width: 3, height: 3, parts }], layout: { centre: { width: 240, height: 240, pieces: [], grids: [grid] }, borders: [] }, order };
      return fx.fromTree(tree, { shapes: [sq1] });
    },
    linked57600() {
      const sq1 = fx.shape('square', { size: 1 }, 'sq1');
      const parts = fx.many(9, (i) => ({ id: 'p' + (i + 1), shapeId: 'sq1', x: 0.5 + (i % 3), y: 0.5 + Math.floor(i / 3), rotation: 0, flipX: 1, flipY: 1, scale: 1 }));
      const pieces = fx.many(6400, (k) => parts.map((part, n) => fx.piece(sq1, {
        id: 'pc_' + (k + 1) + '_' + part.id, x: part.x + 3 * (k % 80), y: part.y + 3 * Math.floor(k / 80), fabricId: n % 2 ? 'cream' : 'navy',
        block: { id: 'blk_9p', placed: 'b' + (k + 1), part: part.id } }))).flat();
      const blocks = [{ id: 'blk_9p', name: 'Nine Patch', width: 3, height: 3, parts }];
      return fx.state({ shapes: [sq1], fabrics: navyAndCream(), pieces, quilt: { width: 240, height: 240, blocks } });
    },
    // A 6″ pinwheel of 3″ half-square triangles (shape hst3), four pairs w1…w8 at (1.5, 1.5), (4.5, 1.5), (4.5, 4.5) and
    // (1.5, 4.5): w1, w3, w5, w7 Navy at 0, 90, 180, 270 and their partners w2, w4, w6, w8 Cream at 180, 270, 0, 90.
    // { shapes, fabrics, pieces }, the fabrics Navy (navy) and Cream (cream).
    pinwheelBlock() {
      const hst3 = fx.shape('hst', { size: 3 }, 'hst3');
      const pieces = [[1.5, 1.5, 0], [4.5, 1.5, 90], [4.5, 4.5, 180], [1.5, 4.5, 270]].flatMap(([x, y, rotation], i) => [
        fx.piece(hst3, { id: 'w' + (2 * i + 1), x, y, rotation, fabricId: 'navy' }),
        fx.piece(hst3, { id: 'w' + (2 * i + 2), x, y, rotation: Q.geo.normAngle(rotation + 180), fabricId: 'cream' })]);
      return { shapes: [hst3], fabrics: navyAndCream(), pieces };
    },
    // A 6″ block of one kite (custom shape kite, not its own mirror image) in Navy at (1.5, 1.5) and three 2″ squares
    // (shape sq2) in Cream at (5, 1), (1, 5) and (5, 5): k1…k4. { shapes, fabrics, pieces }, as pinwheelBlock.
    kiteBlock() {
      const kite = fx.custom([[0, 0], [2, 0], [2.6, 1.7], [0.4, 2]], 'kite', 'kite'), sq2 = fx.shape('square', { size: 2 }, 'sq2');
      const squares = [[5, 1], [1, 5], [5, 5]].map(([x, y], i) => fx.piece(sq2, { id: 'k' + (i + 2), x, y, fabricId: 'cream' }));
      return { shapes: [kite, sq2], fabrics: navyAndCream(), pieces: [fx.piece(kite, { id: 'k1', x: 1.5, y: 1.5, fabricId: 'navy' }), ...squares] };
    },
  };

  function navyAndCream() {
    return [fx.fabric('Navy', 'navy'), fx.fabric('Cream', 'cream')];
  }

  // The D3 format probe's Nine Patch in Format 3: parts p1…p9 row by row, corners and centre Navy, sides Cream.
  const probePartFabric = (id) => (['p1', 'p3', 'p5', 'p7', 'p9'].includes(id) ? 'fab_navy' : 'fab_cream');
  const probeParts = () => Array.from({ length: 9 }, (_, i) => {
    const id = 'p' + (i + 1);
    return { id, shapeId: 'shp_sq3', x: 1.5 + 3 * (i % 3), y: 1.5 + 3 * Math.floor(i / 3), rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: probePartFabric(id), fill: {} };
  });
  const probeFabrics = () => [
    { id: 'fab_navy', name: 'Navy', kind: 'color', color: '#22344f' },
    { id: 'fab_cream', name: 'Cream', kind: 'color', color: '#f3ead8' },
  ];

  function probeLinked(name) {
    const parts = probeParts();
    const cells = fx.many(12, (k) => ({
      kind: 'linked', block: 'blk_9p',
      copy: { rotation: 0, flipX: 1, flipY: 1 },
      ids: Object.fromEntries(parts.map((part) => [part.id, `pc_${k + 1}_${part.id}`])),
    }));
    const order = cells.flatMap((cell) => parts.map((part) => cell.ids[part.id]));
    return {
      app: 'quilt-designer', version: 3, name, quilt: {}, locked: false,
      shapes: [{ id: 'shp_sq3', name: 'Square 3', type: 'square', params: { size: 3 } }],
      fabrics: probeFabrics(),
      blocks: [{ id: 'blk_9p', name: 'Nine Patch', width: 9, height: 9, parts,
        construction: { across: 3, units: parts.map(p => ({ type: 'square', partIds: [p.id] })) } }],
      layout: {
        centre: {
          width: 27, height: 36, pieces: [],
          grids: [{ id: 'grd_1', left: 0, top: 0, block: 'blk_9p', arrangement: 'straight', across: 3, down: 4, cells, plainFabric: null, triangles: null, sashing: null }],
        },
        borders: [],
      },
      order,
    };
  }

  function probePlainState(name) {
    const pieces = [];
    for (let b = 1; b <= 12; b++) {
      const col = (b - 1) % 3, row = Math.floor((b - 1) / 3);
      for (const part of probeParts()) {
        pieces.push({
          id: 'pc_' + b + '_' + part.id, shapeId: 'shp_sq3', fabricId: part.fabricId,
          x: part.x + 9 * col, y: part.y + 9 * row, rotation: 0, flipX: 1, flipY: 1, scale: 1, fill: {},
        });
      }
    }
    return {
      name, quilt: { width: 27, height: 36 },
      shapes: [{ id: 'shp_sq3', name: 'Square 3', type: 'square', params: { size: 3 }, points: [[0, 0], [3, 0], [3, 3], [0, 3]] }],
      fabrics: probeFabrics(), pieces, locked: false,
    };
  }

  window.fx = fx;
})();
