/* Pure shared domain helpers for layout, block, border, resize, and piece edits.
 * Breaks mutual dependencies between Q.blocks, Q.borders, Q.resizeDesign, and Q.quiltEdits. */
(function (Q) {
  'use strict';

  const CANVAS_SIDE = { min: 1, max: 400 };
  const MIN_CENTRE_SIDE = 1;
  const MAX_NEW_PIECES = 5000;
  const NO_CHANGE = 'No change yet';
  const FILL_SLACK = 0.01;

  const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  const figureText = (count) => count.toLocaleString('en-GB');
  const plural = (n, one, many) => (n === 1 ? one : many.replace('N', n));
  const countText = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`;
  const takesText = (fabricId) => (fabricId === null ? 'will lose it' : 'will take this one too');
  const sentences = (notes) => notes.map((note) => `${note}.`).join(' ');

  const bordersTakeText = (bordersTake, side, word, verb = 'take') =>
    `The borders ${verb} ${bordersTake}: the quilt must be at least ${side} ${word}`;

  const treeOf = (state) => ({ blocks: state.blocks, layout: state.layout, order: state.order });
  const changeWith = (state, fields) => ({ ok: true, quilt: {}, shapes: [], tree: treeOf(state), added: [], ...fields });
  const unchangedChange = (state) => changeWith(state, { layout: false, unchanged: true, line: NO_CHANGE, pieceIds: [] });
  const withCentre = (state, centre, order = state.order) => ({ blocks: state.blocks, layout: { ...state.layout, centre }, order });

  // ---- piece & size refusals
  const isPieceFar = (p) => !(Q.geo.isCoordinate(p.x) && Q.geo.isCoordinate(p.y));
  const isPieceBig = (p) => p.scale > Q.geo.MAX_PIECE_SCALE;

  function pieceRefusal(pieces) {
    let big = false;
    for (const piece of pieces) {
      if (isPieceFar(piece)) return 'That would put a piece too far from the canvas.';
      big = big || isPieceBig(piece);
    }
    return big ? 'That would make a piece too big.' : null;
  }

  function pieceCountRefusal(count, state) {
    const max = Q.layout.MAX_LAID_PIECES;
    if (count <= max || count <= state.pieces.length) return null;
    return `That would make ${figureText(count)} pieces: the most a quilt can hold is ${figureText(max)}`;
  }

  const countRefusal = (seen, state) => pieceCountRefusal(seen.pieces.length, state);

  const newPiecesRefusal = (count) =>
    count > MAX_NEW_PIECES
      ? { ok: false, message: `That would add ${figureText(count)} pieces: use fewer blocks` }
      : null;

  function tooBig(width, height) {
    const max = Q.editCore.CANVAS_SIDE.max;
    if (width <= max && height <= max) return null;
    const f = Q.cutPlan.formatInches;
    return { ok: false, message: `That would make the quilt ${f(width)} × ${f(height)}: the limit is ${max}″ each way` };
  }

  function quiltTooBig(layout) {
    const { width, height } = Q.layout.quiltSize(layout);
    return tooBig(width, height);
  }

  // ---- library shape promotion & empty node pruning
  // A loaded file can contain an identifier the local generator would issue.
  function freshRecordId(prefix, known, uid) {
    let id;
    do id = uid(prefix);
    while (known.some((record) => record.id === id));
    return id;
  }

  function shapeMaker(shapes, uid) {
    const known = Q.layout.libraryOf(shapes).slice();
    const made = [];
    function findOrMake(points, makeShape) {
      let shape = known.find((s) => Array.isArray(s.points) && Q.geo.sameOutline(s.points, points));
      if (!shape) {
        shape = { id: freshRecordId('shp', known, uid), ...makeShape(points) };
        known.push(shape);
        made.push(shape);
      }
      return shape;
    }
    const shapeFor = (type, params, nameOf) =>
      findOrMake(Q.geo.buildShape(type, params), (points) => ({ name: nameOf(points), type, params, points }));
    const outlineFor = (points, name) =>
      findOrMake(Q.geo.normalize(points), (normalized) => ({ name, type: 'custom', params: null, points: normalized }));
    return { shapeFor, outlineFor, made };
  }

  function layoutOutline(state, shapeId) {
    if (typeof shapeId !== 'string' || !shapeId.startsWith(Q.layout.LAYOUT_PREFIX)) return null;
    const shape = state.shapes.find((s) => s.id === shapeId);
    return shape ? { name: shape.name, type: shape.type, params: shape.params } : null;
  }

  function libraryShapes(state, pieces, uid) {
    const { shapeFor, made } = shapeMaker(state.shapes, uid), ids = new Map();
    for (const piece of pieces) {
      const outline = piece.outline || layoutOutline(state, piece.shapeId);
      if (outline) ids.set(piece, shapeFor(outline.type, { ...outline.params }, () => outline.name).id);
    }
    return { shapeIdOf: (piece) => (ids.has(piece) ? ids.get(piece) : piece.shapeId), made };
  }

  const laysNothing = (grid) =>
    !grid.triangles && !grid.sashing && grid.cells.every((cell) => !cell.copy && !cell.plain && !cell.pieces);

  function withoutEmptyNodes(blocks, grids) {
    const definitions = new Map(blocks.map((definition) => [definition.id, definition]));
    const hasBlock = (grid) => grid.arrangement === 'pieced' || Boolean(definitions.get(grid.block) && definitions.get(grid.block).parts.length);
    // Removing a shape can empty one design without emptying the others.
    // Keep their ids and positions, choosing a new default if necessary.
    function survivingGrid(grid) {
      if (!grid.cells.some((cell) => cell.block)) return grid;
      const survives = (id) => definitions.get(id)?.parts.length;
      const block = survives(grid.block) ? grid.block : grid.cells.find((c) => survives(c.block))?.block;
      if (!block || (block === grid.block && grid.cells.every((c) => !c.block || survives(c.block)))) return grid;
      const cells = grid.cells.map((cell) => {
        if (!cell.copy) return cell;
        const id = cell.block || grid.block;
        if (!survives(id)) return {};
        return id === block ? { copy: cell.copy, ids: cell.ids } : cell;
      });
      return { ...grid, block, cells };
    }
    const kept = grids.map(survivingGrid).filter((grid) => hasBlock(grid) && !laysNothing(grid));
    const keptIds = new Set(kept.map((grid) => grid.id));
    const gone = grids.filter((grid) => !keptIds.has(grid.id)).flatMap(Q.layout.gridIds);
    const named = new Set(kept.map((grid) => grid.block));
    for (const grid of kept) for (const cell of grid.cells) if (cell.block) named.add(cell.block);
    const keptBlocks = blocks.filter((definition) => named.has(definition.id));
    return {
      blocks: keptBlocks.length === blocks.length ? blocks : keptBlocks,
      grids: kept.length === grids.length && kept.every((g, i) => g === grids[i]) ? grids : kept,
      gone,
    };
  }

  // ---- grid & centre helpers shared between blocks and borders
  const knownFabric = (state, fabricId) => (state.fabrics.some((f) => f.id === fabricId) ? fabricId : null);

  function piecesBox(state) {
    const items = Q.quiltChecks.readable(state);
    if (!items.length) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const { box } of items) {
      if (box.minX < minX) minX = box.minX;
      if (box.minY < minY) minY = box.minY;
      if (box.maxX > maxX) maxX = box.maxX;
      if (box.maxY > maxY) maxY = box.maxY;
    }
    return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
  }

  const looseOn = (items, { left, top, w, h }) =>
    items.filter(({ piece, box }) =>
      Q.blockMath.isLoose(piece) &&
      box.maxX > left + FILL_SLACK &&
      box.minX < left + w - FILL_SLACK &&
      box.maxY > top + FILL_SLACK &&
      box.minY < top + h - FILL_SLACK
    );

  const fillsCentre = (centre, grid, size) =>
    centre.grids.length === 1 &&
    grid.left === 0 &&
    grid.top === 0 &&
    Math.abs(size.w - centre.width) <= FILL_SLACK &&
    Math.abs(size.h - centre.height) <= FILL_SLACK;

  const centreGrownTo = (centre, grid, size) => ({
    width: Math.max(centre.width, Q.geo.round(grid.left + size.w)),
    height: Math.max(centre.height, Q.geo.round(grid.top + size.h)),
  });

  function hasLoosePiecePast(state, keptIds, w, h) {
    const kept = Q.layout.looseInCentre(state).filter(({ piece }) => keptIds.has(piece.id));
    return kept.some(({ box }) => box.maxX > w + FILL_SLACK || box.maxY > h + FILL_SLACK);
  }

  function centreSizeAfter(state, grid, was, size) {
    const { centre } = state.layout;
    if (!fillsCentre(centre, grid, was)) return centreGrownTo(centre, grid, size);
    const looseIds = new Set(centre.pieces.map((piece) => piece.id));
    if (hasLoosePiecePast(state, looseIds, size.w, size.h)) return centreGrownTo(centre, grid, size);
    return { width: size.w, height: size.h };
  }

  function freshGridId(state, uid) {
    const held = new Set(state.layout.centre.grids.map((grid) => grid.id));
    let id;
    do id = uid('grd');
    while (id === Q.layout.CENTRE || held.has(id));
    return id;
  }

  function gridOrderAfter(order, grid, { added, gone }) {
    const goneIds = gone instanceof Set ? gone : new Set(gone);
    if (!added.length && !goneIds.size) return order;
    const own = new Set(Q.layout.gridIds(grid));
    let top = -1;
    for (let i = 0; i < order.length; i++) if (own.has(order[i])) top = i;
    const at = top < 0 ? order.length : top + 1;
    const kept = (ids) => (goneIds.size ? ids.filter((id) => !goneIds.has(id)) : ids);
    return [...kept(order.slice(0, at)), ...added, ...kept(order.slice(at))];
  }

  const hasOwnFabric = (entry) => hasOwn(entry, 'fabricId') || hasOwn(entry, 'fill');
  const isOverridden = (entry, fabricId) =>
    Boolean(entry) && ((hasOwn(entry, 'fabricId') && entry.fabricId !== fabricId) || Boolean(entry.fill && Object.keys(entry.fill).length));

  function preview(state, change) {
    const library = Q.layout.libraryOf(state.shapes).concat(change.shapes || []);
    const { pieces, shapes, width, height } = Q.layout.view(change.tree, library);
    return { ...state, ...change.tree, pieces, shapes, fabrics: state.fabrics.concat(change.fabrics || []),
      quilt: { ...state.quilt, ...change.quilt, width, height } };
  }

  Q.editCore = {
    preview,
    CANVAS_SIDE,
    MIN_CENTRE_SIDE,
    MAX_NEW_PIECES,
    NO_CHANGE,
    FILL_SLACK,
    figureText,
    plural,
    countText,
    takesText,
    sentences,
    bordersTakeText,
    treeOf,
    changeWith,
    unchangedChange,
    withCentre,
    isPieceFar,
    isPieceBig,
    pieceRefusal,
    pieceCountRefusal,
    countRefusal,
    newPiecesRefusal,
    tooBig,
    quiltTooBig,
    freshRecordId,
    shapeMaker,
    layoutOutline,
    libraryShapes,
    laysNothing,
    withoutEmptyNodes,
    knownFabric,
    piecesBox,
    looseOn,
    fillsCentre,
    centreGrownTo,
    hasLoosePiecePast,
    centreSizeAfter,
    freshGridId,
    gridOrderAfter,
    hasOwnFabric,
    isOverridden,
  };
})((globalThis.Q = globalThis.Q || {}));
