/* Quilt edits: works out a change to the quilt and applies it to the store.
 * Working out a change leaves the quilt it is given alone: the change carries the stored tree the edit makes (blocks,
 * layout and order). Applying one checks the layout lock, refuses a change that would put a piece or a shape out of
 * reach, give a shape too many corners or make more pieces than a quilt can hold (with a message), writes the tree,
 * works out the view every reader draws from, makes one undo step and sends the redraw notice. Nothing here toasts or
 * touches the selection. */
(function (Q) {
  'use strict';

  // The canvas, and so the quilt, runs from 1″ to 400″ each way. Q.borders and Q.resizeDesign refuse by this range too.
  const CANVAS_SIDE = { min: 1, max: 400 };

  const refused = (message) => ({ applied: false, reason: 'refused', message });
  const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  const isLaidId = (id) => typeof id === 'string';

  // A change that changes nothing makes no commit, and one equal to the quilt as it is makes no undo step either:
  // Q.store.commit skips an unchanged snapshot. A change that would put a piece or a shape out of reach, give a shape
  // too many corners, or add pieces past Q.layout.MAX_LAID_PIECES is refused with a message before anything is
  // written, each checked on the view of the tree and library the change makes. Fabrics, the quilt's name, quilt
  // fields, the library and the tree land in that order and make one undo step; a change marked layout: false (fabric
  // or print placement) is applied while the layout is locked. A change without a tree leaves the tree as it is.
  function applyChange(change) {
    const state = Q.store.state;
    if (state.locked && change.layout !== false) return { applied: false, reason: 'locked' };
    if (!change.ok) return refused(change.message);
    const tree = change.tree || treeOf(state);
    // The state's shapes are the view's: its library, then the layout shapes its pieces are cut from.
    const stateLibrary = Q.layout.libraryOf(state.shapes);
    const library = libraryAfter(stateLibrary, change);
    const seen = Q.layout.view(tree, library);
    const message = reachRefusal(change, tree, seen, state) || countRefusal(seen, state);
    if (message) return refused(message);
    if (changesNothing(change, tree, library === stateLibrary, state)) return { applied: true };
    // Each sends its own 'fabrics' notice, as the pattern import does; the commit below makes the undo step.
    for (const fabric of change.fabrics || []) Q.store.addFabric(fabric, { commit: false });
    for (const fabricId of change.removedFabricIds || []) Q.store.removeFabric(fabricId, { commit: false });
    if (renames(change, state)) state.name = change.name;
    setQuiltFields(state.quilt, change.quilt);
    const changesLibrary = library !== stateLibrary;
    // The store lays the same view again from its memo: one writer of the tree and the fields drawn from it.
    Q.store.putTree(tree, library);
    // The library redraws on 'shapes', as after deleting a shape.
    Q.store.commit(changesLibrary ? 'shapes' : 'quilt');
    return { applied: true };
  }

  // The tree the state holds, as a change carries it.
  const treeOf = (state) => ({ blocks: state.blocks, layout: state.layout, order: state.order });

  const isStateTree = (tree, state) => tree.blocks === state.blocks && tree.layout === state.layout && tree.order === state.order;

  // Out of reach, so the quilter cannot reach it: a piece's place past Q.geo.MAX_COORDINATE of the canvas's corner each
  // way, a piece's scale over Q.geo.MAX_PIECE_SCALE, or a shape's point past Q.geo.MAX_COORDINATE.
  const isPieceFar = (p) => !(Q.geo.isCoordinate(p.x) && Q.geo.isCoordinate(p.y));
  const isPieceBig = (p) => p.scale > Q.geo.MAX_PIECE_SCALE;
  const isShapeInReach = (s) => !Array.isArray(s.points) || s.points.every((pt) => Q.geo.isCoordinate(pt[0]) && Q.geo.isCoordinate(pt[1]));
  // More corners than an outline may hold: the next open would remove the shape.
  const hasTooManyCorners = (s) => Array.isArray(s.points) && s.points.length > Q.geo.MAX_OUTLINE_POINTS;

  // The message for the pieces' first fault, or null: one pass, and a piece too far anywhere in the list is named
  // before one too big.
  function pieceRefusal(pieces) {
    let tooBig = false;
    for (const piece of pieces) {
      if (isPieceFar(piece)) return 'That would put a piece too far from the canvas.';
      tooBig = tooBig || isPieceBig(piece);
    }
    return tooBig ? 'That would make a piece too big.' : null;
  }

  // The message for a change that puts a piece or an outline out of reach, or gives a shape too many corners, or null,
  // checked in that order: pieces, then a shape's points, then its corners. The pieces are those of `seen`, the view of
  // the change's tree, walked only when the tree is a new one: a change that leaves the tree alone (a shape) does not
  // walk them, and a drag makes a new tree, so every piece is checked.
  function reachRefusal(change, tree, seen, state) {
    const { shapes = [], replacedShapes = [] } = change;
    const piecesMessage = isStateTree(tree, state) ? null : pieceRefusal(seen.pieces);
    if (piecesMessage) return piecesMessage;
    if (!shapes.every(isShapeInReach) || !replacedShapes.every(isShapeInReach)) return 'That shape is too big.';
    const tooManyCorners = shapes.some(hasTooManyCorners) || replacedShapes.some(hasTooManyCorners);
    return tooManyCorners ? 'That shape has too many corners.' : null;
  }

  // A count as the refusals write it, its figure with thousands commas: 20,001.
  const figureText = (count) => count.toLocaleString('en-GB');

  // The message for a change that makes the quilt hold `count` pieces, more than Q.layout.MAX_LAID_PIECES, or null. A
  // quilt already past it still opens, and its pieces still move, turn and go: only a change that makes the quilt hold
  // more pieces is refused. A dialog that knows how many pieces its change adds asks this, and so does not lay the view.
  function pieceCountRefusal(count, state) {
    const max = Q.layout.MAX_LAID_PIECES;
    if (count <= max || count <= state.pieces.length) return null;
    return `That would make ${figureText(count)} pieces: the most a quilt can hold is ${figureText(max)}`;
  }

  // The same for the view `seen` the change makes.
  const countRefusal = (seen, state) => pieceCountRefusal(seen.pieces.length, state);

  // The change's quilt fields laid over the quilt; a field given as undefined is taken off.
  function setQuiltFields(quilt, fields = {}) {
    for (const [key, value] of Object.entries(fields)) {
      if (value === undefined) delete quilt[key];
      else quilt[key] = value;
    }
  }

  // True when the change names the quilt, in its optional `name`, something other than what it is called now.
  const renames = (change, state) => typeof change.name === 'string' && change.name !== state.name;

  // True when applying the change would leave the quilt as it is: no fabrics added or removed, no name or quilt fields,
  // the library as it is (keepsLibrary), and the tree the quilt already holds.
  function changesNothing(change, tree, keepsLibrary, state) {
    const { fabrics = [], removedFabricIds = [] } = change;
    return (
      fabrics.length === 0 &&
      removedFabricIds.length === 0 &&
      !renames(change, state) &&
      Object.keys(change.quilt || {}).length === 0 &&
      keepsLibrary &&
      isStateTree(tree, state)
    );
  }

  // The library with the removed shapes taken out, each replaced shape in its old place, and the added ones at the end;
  // the same array when the change names no shape, so the view keeps its answer.
  function libraryAfter(shapes, { shapes: added = [], removedShapeIds = [], replacedShapes = [] }) {
    if (!added.length && !removedShapeIds.length && !replacedShapes.length) return shapes;
    const removed = new Set(removedShapeIds);
    const replacement = new Map(replacedShapes.map((s) => [s.id, s]));
    return shapes.filter((s) => !removed.has(s.id)).map((s) => replacement.get(s.id) || s).concat(added);
  }

  const isSide = (side) => Number.isFinite(side) && side >= CANVAS_SIDE.min && side <= CANVAS_SIDE.max;

  // A side that is not given stays as it is, so it is not checked: an old file's 500″ height still lets the width change.
  function sideRefusal(label, side) {
    if (side === undefined || isSide(side)) return null;
    return { ok: false, message: `${label}: ${CANVAS_SIDE.min}″ to ${CANVAS_SIDE.max}″` };
  }

  // The least a centre side may be once the borders take their part of a typed size.
  const MIN_CENTRE_SIDE = 1;

  // The refusal of a quilt side that leaves the centre under MIN_CENTRE_SIDE inside the borders: "The borders take 8″:
  // the quilt must be at least 9″ wide". bordersTake and side are written lengths, word says which side ('wide' or
  // 'tall'), and verb is how the borders take it: Resize, which scales them too, says 'would take'.
  const bordersTakeText = (bordersTake, side, word, verb = 'take') =>
    `The borders ${verb} ${bordersTake}: the quilt must be at least ${side} ${word}`;

  // The centre's side for a typed whole-quilt side: the side less both sides' borders (design §9.2). Refused when that
  // leaves the centre under MIN_CENTRE_SIDE, saying how much the borders take.
  function centreSide(layout, side, word) {
    const borders = 2 * Q.layout.bordersWidth(layout.borders), centre = Q.geo.round(side - borders);
    if (centre >= MIN_CENTRE_SIDE) return { centre };
    const f = Q.cutPlan.formatInches;
    return { refusal: { ok: false, message: bordersTakeText(f(borders), f(borders + MIN_CENTRE_SIDE), word) } };
  }

  // Pure: the canvas alone changes size; pieces stay where they are. A size is the whole quilt's, borders and all, and
  // the centre takes it less the borders. A side it is given outside CANVAS_SIDE is refused, the width checked first, as
  // { ok: false, message }, and so is a side the borders leave no centre in.
  function canvasSize(state, { width, height }) {
    const refusal = sideRefusal('Width', width) || sideRefusal('Height', height);
    if (refusal) return refusal;
    const { centre } = state.layout;
    const across = width === undefined ? { centre: centre.width } : centreSide(state.layout, width, 'wide');
    const down = height === undefined ? { centre: centre.height } : centreSide(state.layout, height, 'tall');
    if (across.refusal || down.refusal) return across.refusal || down.refusal;
    return changeWith(state, { tree: withCentre(state, { ...centre, width: across.centre, height: down.centre }) });
  }

  // A change holding only the given fields: the quilt, its shapes and its tree otherwise stay as they are. Q.blocks
  // works out its changes with it too.
  const changeWith = (state, fields) => ({ ok: true, quilt: {}, shapes: [], tree: treeOf(state), added: [], ...fields });

  // The state's tree with this centre, and this drawing order when one is given.
  const withCentre = (state, centre, order = state.order) => ({ blocks: state.blocks, layout: { ...state.layout, centre }, order });

  // Finds a library shape by its outline or makes it. shapeFor gives the first of the library shapes among `shapes`
  // (Q.layout.libraryOf: a piece is cut from a layout shape only where a layout lays it), or of the shapes it has made,
  // whose points match the outline type and params build; else a new shape named nameOf(points), made once
  // and listed in `made`. outlineFor does the same for points given directly, matching them once normalized (the same
  // points in the same order from the same start) and making a custom shape called `name`. A shape whose points are
  // not an array (a damaged file's) has no outline to match and is passed over. `shapes` itself is left alone.
  function shapeMaker(shapes, uid) {
    const known = Q.layout.libraryOf(shapes).slice();
    const made = [];
    function findOrMake(points, makeShape) {
      let shape = known.find((s) => Array.isArray(s.points) && Q.geo.sameOutline(s.points, points));
      if (!shape) {
        shape = { id: uid('shp'), ...makeShape(points) };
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

  // Pure: a new library shape. Not a layout edit, so New shape works while the layout is locked.
  const addShape = (state, data, uid) => changeWith(state, { shapes: [{ id: uid('shp'), ...data }], layout: false });

  // Pure: the library shape with this id becomes `data`, keeping its id and its place; pieces cut from it take the new outline.
  // The id goes first, as in the library, so saving a shape unchanged makes no undo step.
  const replaceShape = (state, shapeId, data) => changeWith(state, { replacedShapes: [{ id: shapeId, ...data }] });

  // Pure: takes the shape out of the library, every loose piece and cell's piece cut from it off the quilt, and every
  // part cut from it out of its definition, so out of every copy (design §9.2). A definition left with no part goes,
  // and its grid with all it lays (withoutEmptyNodes). removedCount is how many pieces go, for the confirmation.
  function removeShape(state, shapeId) {
    const isCut = (piece) => piece.shapeId === shapeId, gone = new Set();
    const partsCut = new Map(state.blocks.map((d) => [d.id, new Set(d.parts.filter(isCut).map((part) => part.id))]));
    const withoutCut = (pieces) => {
      for (const piece of pieces) if (isCut(piece)) gone.add(piece.id);
      return pieces.filter((piece) => !isCut(piece));
    };
    const cellWithout = (cell, cut) => {
      if (cell.pieces) {
        const pieces = withoutCut(cell.pieces);
        return pieces.length === cell.pieces.length ? cell : pieces.length ? { ...cell, pieces } : {};
      }
      if (!cell.copy || !cut || !cut.size) return cell;
      const ids = { ...cell.ids };
      for (const partId of cut) {
        if (hasOwn(ids, partId)) gone.add(ids[partId]);
        delete ids[partId];
      }
      return { ...cell, ids };
    };
    const { centre } = state.layout, isSameList = (list, was) => list.every((item, i) => item === was[i]);
    const cutGrids = centre.grids.map((grid) => {
      const cells = grid.cells.map((cell) => cellWithout(cell, partsCut.get(grid.block)));
      return isSameList(cells, grid.cells) ? grid : { ...grid, cells };
    });
    const tidy = withoutEmptyNodes(Q.blocks.withoutShapeParts(state.blocks, shapeId), isSameList(cutGrids, centre.grids) ? centre.grids : cutGrids);
    const pieces = withoutCut(centre.pieces);
    for (const id of tidy.gone) gone.add(id);
    if (!gone.size && tidy.blocks === state.blocks && tidy.grids === centre.grids) return changeWith(state, { removedShapeIds: [shapeId], removedCount: 0 });
    const order = state.order.filter((id) => !gone.has(id));
    const tree = { blocks: tidy.blocks, layout: { ...state.layout, centre: { ...centre, pieces, grids: tidy.grids } }, order };
    const removedCount = state.pieces.filter((piece) => gone.has(piece.id)).length;
    return changeWith(state, { tree, removedShapeIds: [shapeId], removedCount });
  }

  // A test for "this piece is one of `ids`". The ids become a Set once: searching the array for every piece makes
  // Ctrl+A on a 57,600-piece quilt take about 22 s.
  function isOneOf(ids) {
    const wanted = new Set(ids);
    return (piece) => wanted.has(piece.id);
  }

  // The pieces of `pieces` whose id is in `ids`, in `pieces`'s order. Matches pieces.filter(isOneOf(ids)) while
  // skipping Set allocation and hashing for one selected piece or every piece selected in drawing order (Ctrl+A).
  function selectPieces(pieces, ids) {
    if (Array.isArray(ids)) {
      const n = ids.length;
      if (n === 0) return [];
      if (n === 1 && typeof ids[0] === 'string') {
        const target = ids[0], out = [];
        for (let i = 0; i < pieces.length; i++) if (pieces[i].id === target) out.push(pieces[i]);
        return out;
      }
      if (n === pieces.length) {
        let allMatch = true;
        for (let i = 0; i < n; i++) {
          if (pieces[i].id !== ids[i]) { allMatch = false; break; }
        }
        if (allMatch) return pieces.slice();
      }
    }
    const wanted = new Set(ids), out = [];
    for (let i = 0; i < pieces.length; i++) if (wanted.has(pieces[i].id)) out.push(pieces[i]);
    return out;
  }

  // The box around the pieces' outlines; null when the library holds none of their shapes.
  function boxOf(shapes, pieces) {
    const shapeById = new Map(shapes.map((s) => [s.id, s]));
    const points = [];
    for (const p of pieces) {
      const shape = shapeById.get(p.shapeId);
      if (shape) points.push(...Q.geo.pieceWorldPoints(p, shape));
    }
    return points.length ? Q.geo.bounds(points) : null;
  }

  // The pieces moved by (dx, dy), as new objects with their positions rounded.
  const movePieces = (pieces, dx, dy) => pieces.map((p) => ({ ...p, x: Q.geo.round(p.x + dx), y: Q.geo.round(p.y + dy) }));

  // The pieces turned deg degrees about centre, as new objects with their positions rounded and their angles brought
  // into 0 up to 360. A piece from an old file with no rotation turns from 0.
  const rotatePieces = (pieces, centre, deg) =>
    pieces.map((p) => {
      const [x, y] = Q.geo.rotateAround([p.x, p.y], centre, deg);
      return { ...p, x: Q.geo.round(x), y: Q.geo.round(y), rotation: Q.geo.normAngle((p.rotation || 0) + deg) };
    });

  const snapTo = (v, step) => Math.round(v / step) * step;

  // A group passing the quilt's right edge by no more than this still fits there: its box carries float noise.
  const RIGHT_EDGE_NOISE = 1e-6;

  // Where a new group's box starts (Q13), measured in the centre: the places it is given and finds are the quilt's, which
  // the centre's frame (Q.layout.toCentre) stores in the centre. Centred on `at`, its corner on the snap step; else after
  // the pieces in `afterIds`, top aligned, or under them from the centre's left edge when that passes its right edge;
  // else the top left corner of an empty quilt; else centred on `centre`, its corner on the grid.
  function groupCorner(state, box, { at, afterIds = [], centre }) {
    const q = state.quilt, { borders } = state.layout, inCentre = (length) => Q.layout.toCentre(borders, length);
    if (at) {
      const step = q.snapStep || 0.25;
      return [inCentre(snapTo(at[0] - box.w / 2, step)), inCentre(snapTo(at[1] - box.h / 2, step))];
    }
    const after = boxOf(state.shapes, state.pieces.filter(isOneOf(afterIds)));
    const rightEdge = Q.layout.toQuilt(borders, state.layout.centre.width);
    if (after) return after.maxX + box.w > rightEdge + RIGHT_EDGE_NOISE ? [0, inCentre(after.maxY)] : [inCentre(after.maxX), inCentre(after.minY)];
    if (state.pieces.every((piece) => piece.origin.kind === BORDER)) return [0, 0];
    const grid = q.gridSize || 1;
    return [inCentre(snapTo(centre[0] - box.w / 2, grid)), inCentre(snapTo(centre[1] - box.h / 2, grid))];
  }

  // The new pieces added where `place` says, drawn on top, their ids the change's `added` (design §9.1). `pieces` are
  // view or clipboard pieces, each copied deep with a new id. A piece on a layout shape goes on a library shape
  // (libraryShapes); the pieces of a whole linked block, intact by the quilt's definition as it is now, become a 1 × 1
  // grid of it, still linked (singleGrid); every other piece is loose, in the cell of loose pieces its box lies inside,
  // else in the centre. Whole blocks past Q.layout.MAX_GRIDS are added loose too, so nothing is lost, and the change's
  // `notice` says how many (gridLimitNotice). A group the library holds none of the shapes of has no box: it would not
  // be drawn, so nothing is added.
  function addGroup(state, pieces, place, uid) {
    const { shapeIdOf, made } = libraryShapes(state, pieces, uid);
    const shapes = state.shapes.concat(made);
    const copies = pieces.map((piece) => ({ ...JSON.parse(JSON.stringify(piece)), shapeId: shapeIdOf(piece) }));
    const box = boxOf(shapes, copies);
    if (!box) return changeWith(state, {});
    const [left, top] = groupCorner(state, box, place);
    const moved = movePieces(copies, left - box.minX, top - box.minY);
    const tree = treeOf(state), idOf = new Map(moved.map((piece) => [piece, Q.layout.freshId(tree, uid)]));
    const { centre } = state.layout, grids = [], linked = new Set(), room = Q.layout.MAX_GRIDS - centre.grids.length;
    let pastLimit = 0;
    for (const { definition, pieces: block } of wholeBlocks(state, moved)) {
      if (grids.length >= room) {
        pastLimit++;
        continue;
      }
      const taken = { layout: { centre: { grids: centre.grids.concat(grids) } } };
      const grid = singleGrid(definition, block, idOf, () => Q.blocks.freshGridId(taken, uid));
      if (!grid) continue;
      grids.push(grid);
      for (const piece of block) linked.add(piece);
    }
    const loose = moved.filter((piece) => !linked.has(piece)).map((piece) => {
      const { origin, block, outline, ...stored } = piece;
      return { ...stored, id: idOf.get(piece) };
    });
    const placed = withLoosePlaced({ ...centre, grids: centre.grids.concat(grids) }, loose, shapes, state.blocks);
    const grown = grownCentre(placed, grids, state.blocks);
    if (grown.width !== centre.width || grown.height !== centre.height) {
      const tooBig = Q.borders.quiltTooBig({ ...state.layout, centre: grown });
      if (tooBig) return tooBig;
    }
    const added = moved.map((piece) => idOf.get(piece)), notice = pastLimit ? { notice: gridLimitNotice(pastLimit) } : {};
    return changeWith(state, { shapes: made, tree: withCentre(state, grown, state.order.concat(added)), added, ...notice });
  }

  // What a change says of the whole blocks it added loose because the quilt holds the most grids it can.
  const gridLimitNotice = (count) =>
    `${figureText(count)} ${count === 1 ? 'block was' : 'blocks were'} left unlinked: the most a quilt can hold is ${figureText(Q.layout.MAX_GRIDS)} grids`;

  // Each piece's shape in the library (design §7.6): its own, or for a piece on a layout shape the library's own of that
  // outline, else a new one with the layout shape's name, listed in `made`. The outline is the piece's `outline`, as
  // clipboardOf carries it, else its layout shape's in the quilt. Adding a group (paste, duplicate) and both Unlinks
  // (a border's, a grid's) cut their pieces from the shapes this gives; `shapeIdOf` takes the piece itself.
  function libraryShapes(state, pieces, uid) {
    const { shapeFor, made } = shapeMaker(state.shapes, uid), ids = new Map();
    for (const piece of pieces) {
      const outline = piece.outline || layoutOutline(state, piece.shapeId);
      if (outline) ids.set(piece, shapeFor(outline.type, { ...outline.params }, () => outline.name).id);
    }
    return { shapeIdOf: (piece) => (ids.has(piece) ? ids.get(piece) : piece.shapeId), made };
  }

  // A layout shape's outline as the clipboard carries it, { name, type, params }; null for a library shape.
  function layoutOutline(state, shapeId) {
    if (typeof shapeId !== 'string' || !shapeId.startsWith(Q.layout.LAYOUT_PREFIX)) return null;
    const shape = state.shapes.find((s) => s.id === shapeId);
    return shape ? { name: shape.name, type: shape.type, params: shape.params } : null;
  }

  // The pieces that make whole linked blocks, intact by the quilt's definitions as they are now, each block's in part
  // order: [{ definition, pieces }]. A copy taken before its definition changed or went is not intact.
  function wholeBlocks(state, pieces) {
    const definitions = new Map(state.blocks.map((definition) => [definition.id, definition])), groups = new Map();
    for (const piece of pieces) {
      const link = piece.block, definition = link && definitions.get(link.id);
      if (!definition) continue;
      const key = link.id + '|' + link.placed;
      if (!groups.has(key)) groups.set(key, { definition, pieces: [] });
      groups.get(key).pieces.push(piece);
    }
    return [...groups.values()].filter(({ definition, pieces: block }) => Q.blocks.isIntact(definition, block));
  }

  const ON_POINT = 'onPoint';

  // A 1 × 1 grid laying a copy of the definition where the pieces of one whole block lie, its cell naming each part's new
  // id (idOf); null when the block's turn covers no grid's cell (Q.blocks.coveringGrid).
  function singleGrid(definition, pieces, idOf, newGridId) {
    const [first] = definition.parts;
    const placement = Q.blocks.placementOf(definition, first, pieces.find((piece) => piece.block.part === first.id));
    const covering = Q.blocks.coveringGrid(definition, placement.rotation);
    if (!covering) return null;
    const { arrangement, rotation } = covering;
    // An on-point grid's one block lies in the middle of the square its corners touch.
    const side = arrangement === ON_POINT ? definition.width * Math.SQRT2 : null, w = side ?? definition.width, h = side ?? definition.height;
    return {
      id: newGridId(), left: Q.geo.roundWithoutMinusZero(placement.x - w / 2), top: Q.geo.roundWithoutMinusZero(placement.y - h / 2), block: definition.id, arrangement,
      across: 1, down: 1, cells: [{ copy: { rotation, flipX: placement.flipX, flipY: placement.flipY }, ids: Object.fromEntries(pieces.map((piece) => [piece.block.part, idOf.get(piece)])) }],
      plainFabric: null, triangles: null, sashing: null,
    };
  }

  // The centre with each loose piece in the cell of loose pieces its box lies inside, in the cell's frame, else among the
  // centre's own pieces (design §9.1, by Add sashing's rule, Q.laying.cellOfBox). Cells of loose pieces are a pieced
  // grid's and an unlinked block's; an on-point grid's cells are turned, so none lies in one.
  function withLoosePlaced(centre, pieces, shapes, blocks) {
    if (!pieces.length) return centre;
    const definitions = new Map(blocks.map((definition) => [definition.id, definition]));
    const takers = centre.grids.map((grid) => ({ grid, places: Q.layout.placesOf(grid, definitions.get(grid.block)) }))
      .filter(({ grid }) => grid.arrangement !== ON_POINT && grid.cells.some((cell, i) => takesPieces(grid, i)));
    const joining = new Map(), own = [];
    for (const piece of pieces) {
      const box = takers.length ? boxOf(shapes, [piece]) : null;
      const found = box && cellHolding(takers, box);
      if (!found) {
        own.push(piece);
        continue;
      }
      const { grid, place } = found;
      if (!joining.has(grid)) joining.set(grid, new Map());
      const cellPieces = joining.get(grid);
      if (!cellPieces.has(place.index)) cellPieces.set(place.index, []);
      cellPieces.get(place.index).push({ ...piece, x: Q.geo.round(piece.x - place.left), y: Q.geo.round(piece.y - place.top) });
    }
    const grids = joining.size
      ? centre.grids.map((grid) => (joining.has(grid) ? { ...grid, cells: grid.cells.map((cell, i) => cellJoined(cell, joining.get(grid).get(i))) } : grid))
      : centre.grids;
    return { ...centre, pieces: own.length ? centre.pieces.concat(own) : centre.pieces, grids };
  }

  // True when the grid's cell holds loose pieces, or is an empty cell of a pieced grid.
  function takesPieces(grid, index) {
    const cell = grid.cells[index];
    return Boolean(cell) && (Boolean(cell.pieces) || (grid.arrangement === PIECED && !cell.copy && !cell.plain));
  }

  // The first grid's cell of loose pieces the box lies inside, to within Q.laying.EDGE_SLACK, as { grid, place }; or null.
  function cellHolding(takers, box) {
    const slack = Q.laying.EDGE_SLACK;
    for (const { grid, places } of takers) {
      const index = Q.laying.cellOfBox(grid, places, box), place = index === null ? null : places[index];
      if (place && takesPieces(grid, index) && box.minX >= place.left - slack && box.minY >= place.top - slack) return { grid, place };
    }
    return null;
  }

  const cellJoined = (cell, pieces) => (pieces ? { ...cell, pieces: (cell.pieces || []).concat(pieces) } : cell);

  // The right and bottom edges of all a grid lays: its cells and the sashing between them, or the square an on-point
  // grid's setting triangles close. Null for a grid that lays nothing.
  function gridEdges(grid, definition) {
    const places = Q.layout.placesOf(grid, definition);
    if (!places.length) return null;
    if (grid.arrangement === ON_POINT) {
      const d = places[0].w * Math.SQRT2;
      return { right: grid.left + grid.across * d, bottom: grid.top + grid.down * d };
    }
    let right = -Infinity, bottom = -Infinity;
    for (const place of places) {
      right = Math.max(right, place.left + place.w);
      bottom = Math.max(bottom, place.top + place.h);
    }
    return { right, bottom };
  }

  // The centre grown right and down to take in these grids, as Repeat grows it; the same centre when they lie inside.
  function grownCentre(centre, grids, blocks) {
    const definitions = new Map(blocks.map((definition) => [definition.id, definition]));
    let { width, height } = centre;
    for (const grid of grids) {
      const edges = gridEdges(grid, definitions.get(grid.block));
      if (!edges) continue;
      width = Math.max(width, Q.geo.round(edges.right));
      height = Math.max(height, Q.geo.round(edges.bottom));
    }
    return width === centre.width && height === centre.height ? centre : { ...centre, width, height };
  }

  // Pure: a new piece of the shape, placed by `place`. A shape the library does not hold adds nothing.
  function addPiece(state, shapeId, place, uid) {
    if (!state.shapes.some((s) => s.id === shapeId)) return changeWith(state, {});
    const piece = { id: null, shapeId, x: 0, y: 0, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: null, fill: {} };
    return addGroup(state, [piece], place, uid);
  }

  // Pure: a copy of each given piece, as addGroup copies them, the copies placed after the originals.
  // place needs no centre: copies that have a box are of originals that have one, so afterIds always places them.
  const duplicate = (state, ids, uid) => addGroup(state, state.pieces.filter(isOneOf(ids)), { afterIds: ids }, uid);

  // Pure: the given pieces as the clipboard keeps them, in drawing order: deep copies of the view's pieces, each on a
  // layout shape carrying that shape's outline and name, so a paste puts it on a library shape even after its node has
  // changed or gone, or in a New quilt (design §7.6).
  function clipboardOf(state, ids) {
    return state.pieces.filter(isOneOf(ids)).map((piece) => {
      const outline = layoutOutline(state, piece.shapeId);
      return JSON.parse(JSON.stringify(outline ? { ...piece, outline } : piece));
    });
  }

  // Pure: a copy of each clipboard piece whose shape the library still holds, or that carries its outline, as addGroup
  // copies them, placed by `place`. No clipboard (null), or none left, adds nothing.
  function paste(state, clipboard, place, uid) {
    const shapeIds = new Set(state.shapes.map((s) => s.id));
    const kept = (clipboard || []).filter((p) => p.outline || shapeIds.has(p.shapeId));
    return addGroup(state, kept, place, uid);
  }

  // The ids of the grids whose every laid piece is among `ids` (design §9.1): a selection holding all of a grid stands for
  // the grid. Read from the view, so a grid that lays nothing is never whole.
  function wholeGridIds(state, ids) {
    const whole = new Set(), { grids } = state.layout.centre;
    if (!grids.length) return whole;
    const isGiven = isOneOf(ids), laid = new Map(), held = new Map(), gridIds = new Set(grids.map((grid) => grid.id));
    for (const piece of state.pieces) {
      const { node } = piece.origin;
      if (!gridIds.has(node)) continue;
      laid.set(node, (laid.get(node) || 0) + 1);
      if (isGiven(piece)) held.set(node, (held.get(node) || 0) + 1);
    }
    for (const [node, count] of held) if (count === laid.get(node)) whole.add(node);
    return whole;
  }

  // The given ids less the pieces of these grids.
  const idsOutside = (state, ids, gridIds) => {
    const isGiven = isOneOf(ids);
    return state.pieces.filter((piece) => isGiven(piece) && !gridIds.has(piece.origin.node)).map((piece) => piece.id);
  };

  // Pure: the quilt without the given pieces; the others keep their order. A grid whose every piece is given goes whole,
  // with everything it lays, so Ctrl+A then Delete empties the quilt (design §9.1). A refusal's words read every id given.
  function removePieces(state, ids) {
    const whole = wholeGridIds(state, ids);
    if (!whole.size) return piecesChange(state, [], ids);
    const change = piecesChange(state, [], idsOutside(state, ids, whole), ids);
    return change.ok ? { ...change, tree: withoutGrids(change.tree, whole) } : change;
  }

  // The tree without these grids and what they lay, and without a definition no grid names any more.
  function withoutGrids(tree, gridIds) {
    const { centre } = tree.layout, gone = new Set();
    for (const grid of centre.grids) if (gridIds.has(grid.id)) for (const id of Q.layout.gridIds(grid)) gone.add(id);
    const tidy = withoutEmptyNodes(tree.blocks, centre.grids.filter((grid) => !gridIds.has(grid.id)));
    for (const id of tidy.gone) gone.add(id);
    return { blocks: tidy.blocks, layout: { ...tree.layout, centre: { ...centre, grids: tidy.grids } }, order: tree.order.filter((id) => !gone.has(id)) };
  }

  // The tree with these grids moved by (dx, dy), its centre grown to take them in.
  function withGridsMoved(tree, gridIds, dx, dy) {
    const { centre } = tree.layout, moved = [];
    const grids = centre.grids.map((grid) => {
      if (!gridIds.has(grid.id)) return grid;
      const shifted = { ...grid, left: Q.geo.roundWithoutMinusZero(grid.left + dx), top: Q.geo.roundWithoutMinusZero(grid.top + dy) };
      moved.push(shifted);
      return shifted;
    });
    return { ...tree, layout: { ...tree.layout, centre: grownCentre({ ...centre, grids }, moved, tree.blocks) } };
  }

  // The refusal a press-and-drag on these pieces meets, decided once at the press from their origins alone, with no
  // trial edit (design §9.1); null when any of them moves. A grid whose every piece is given moves, and so do a loose
  // piece, a cell's own piece and some pieces of one block (their parts). When none moves, the laid slots are named
  // first, as piecesChange names them on release, then whole blocks staying in their grid.
  function moveRefusal(state, ids) {
    const given = state.pieces.filter(isOneOf(ids));
    if (!given.length || given.some((piece) => piece.origin.kind === LOOSE || piece.origin.kind === CELL)) return null;
    if (wholeGridIds(state, ids).size) return null;
    const copyOfPiece = (piece) => piece.origin.node + ':' + piece.origin.cell, held = new Map();
    for (const piece of given) if (piece.origin.kind === PART) held.set(copyOfPiece(piece), (held.get(copyOfPiece(piece)) || 0) + 1);
    if (held.size) {
      const laid = new Map();
      for (const piece of state.pieces) {
        if (piece.origin.kind === PART && held.has(copyOfPiece(piece))) laid.set(copyOfPiece(piece), (laid.get(copyOfPiece(piece)) || 0) + 1);
      }
      if ([...held].some(([copy, count]) => count < laid.get(copy))) return null;
    }
    const slot = given.find(isSlot);
    return slot ? laidRefusalText(slot, given) : Q.blocks.BLOCKS_STAY;
  }

  // Pure: Unlink as the side panel's button makes it. A grid whose every piece is given is unlinked whole
  // (Q.blocks.unlinkGrid: all it lays becomes loose, its sashing strips, plain blocks and setting triangles too); then
  // each other whole block among the ids is freed into its cell (Q.blocks.unlink).
  function unlinkPieces(state, ids, uid) {
    let current = state;
    const made = [];
    for (const gridId of wholeGridIds(state, ids)) {
      const change = Q.blocks.unlinkGrid(current, gridId, uid);
      made.push(...change.shapes);
      current = stateAfter(current, change);
    }
    return changeWith(state, { shapes: made, tree: Q.blocks.unlink(current, ids).tree });
  }

  // The state with the change's tree and its added shapes, and the view of them: what the next step of one edit reads.
  function stateAfter(state, change) {
    const seen = Q.layout.view(change.tree, Q.layout.libraryOf(state.shapes).concat(change.shapes));
    return { ...state, ...change.tree, pieces: seen.pieces, shapes: seen.shapes };
  }

  // §9.4's words for a piece a layout lays, by its kind: what stays, then the Change that changes it. The side panel shows
  // that Change only for pieces of one node (changeableNode), so given more, the words point to the Quilt panel, which
  // lists every node's Change (§9.3).
  const SASHING_STAYS = {
    shown: 'Sashing strips stay where the sashing lays them: to change them, click Change sashing',
    reached: 'Sashing strips stay where the sashing lays them: to change them, click Change sashing in the Quilt panel',
  };
  const BLOCKS_LAY = {
    shown: 'Plain blocks and setting triangles stay where the blocks lay them: to change them, click Change blocks',
    reached: 'Plain blocks and setting triangles stay where the blocks lay them: to change them, click Change blocks in the Quilt panel',
  };
  const BORDER_STAYS = {
    shown: 'Border strips stay where the border lays them: to change them, click Change border',
    reached: 'Border strips stay where the border lays them: to change them, click Change border in the Quilt panel',
    // The side panel's Border section says this of a selection no one Change changes, in words of its own.
    panel: 'These strips stay where their borders lay them: to change a border, click Change border in the Quilt panel.',
  };
  const LOOSE = 'loose', CELL = 'cell', PART = 'part', PLAIN = 'plain', TRIANGLE = 'triangle', CORNERSTONE = 'cornerstone';
  const STRIP = 'strip', BORDER = 'border';
  const LAID_REFUSALS = new Map([[STRIP, SASHING_STAYS], [CORNERSTONE, SASHING_STAYS], [PLAIN, BLOCKS_LAY], [TRIANGLE, BLOCKS_LAY], [BORDER, BORDER_STAYS]]);
  const PIECED = 'pieced';

  // The own keys of a view piece laid from a stored loose or cell piece, in standard order (origin first, as Q.layout
  // lays it, with optional fill last). Matching this order lets withoutOrigin and bulk loose edits copy via an object
  // literal instead of rest destructuring while keeping exact key presence and key order (which Q.store's layout lock
  // serialises).
  const VIEW_PIECE_KEYS = ['origin', 'id', 'shapeId', 'x', 'y', 'rotation', 'flipX', 'flipY', 'scale', 'fabricId', 'fill'];

  function standardViewKeyCount(piece) {
    let i = 0;
    for (const key in piece) {
      if (key !== VIEW_PIECE_KEYS[i]) return 0;
      i++;
    }
    return i === 10 || i === 11 ? i : 0;
  }

  function withoutOrigin(piece) {
    const k = standardViewKeyCount(piece);
    if (k === 10) {
      return {
        id: piece.id, shapeId: piece.shapeId, x: piece.x, y: piece.y,
        rotation: piece.rotation, flipX: piece.flipX, flipY: piece.flipY,
        scale: piece.scale, fabricId: piece.fabricId,
      };
    }
    if (k === 11) {
      return {
        id: piece.id, shapeId: piece.shapeId, x: piece.x, y: piece.y,
        rotation: piece.rotation, flipX: piece.flipX, flipY: piece.flipY,
        scale: piece.scale, fabricId: piece.fabricId, fill: piece.fill,
      };
    }
    const { origin, ...stored } = piece;
    return stored;
  }
  const isSlot = (piece) => LAID_REFUSALS.has(piece.origin.kind);

  // The words refusing this laid piece, when the edit was given these view pieces.
  const laidRefusalText = (piece, given) => LAID_REFUSALS.get(piece.origin.kind)[nodeOfPieces(given) ? 'shown' : 'reached'];

  // The node that a piece's Change changes (design §9.3), by the piece's kind: its grid's sashing for a strip or
  // cornerstone, its grid's blocks for a part, plain block or setting triangle, and its border for a border strip. A
  // loose piece and a cell's own piece are drawn pieces, which no Change lays.
  const CHANGEABLE_NODES = new Map([[STRIP, 'sashing'], [CORNERSTONE, 'sashing'], [PART, 'blocks'], [PLAIN, 'blocks'], [TRIANGLE, 'blocks'], [BORDER, BORDER]]);

  // The one node every one of these view pieces is changed with, { kind: 'border' | 'sashing' | 'blocks', node }, node
  // being the pieces' origin.node: the border's ('border:<i>') or the grid's id. Null when one is a drawn piece or two
  // differ, as a selection spanning several nodes is offered no Change.
  function nodeOfPieces(pieces) {
    let found = null;
    for (const { origin } of pieces) {
      const kind = CHANGEABLE_NODES.get(origin.kind);
      if (!kind || (found && (found.kind !== kind || found.node !== origin.node))) return null;
      found = found || { kind, node: origin.node };
    }
    return found;
  }

  // Pure: the node the pieces of `ids` are changed with, for the side panel's Change (nodeOfPieces).
  const changeableNode = (state, ids) => nodeOfPieces(state.pieces.filter(isOneOf(ids)));

  // The pieces grouped by the node that lays them, in the order first met.
  function byNode(pieces) {
    const groups = new Map();
    for (const piece of pieces) {
      if (!groups.has(piece.origin.node)) groups.set(piece.origin.node, []);
      groups.get(piece.origin.node).push(piece);
    }
    return groups;
  }

  // The refusal of the laid slots among the touched pieces that an edit may not change: a new place, turn, mirror or
  // size for any, and taking away some but not all of a grid's plain blocks, of its setting triangles, of its sashing
  // strips and cornerstones, or of a border's four strips (all four are that border's Remove). In the first one's
  // words, with every refused piece's id for Show; null when none is refused.
  // givenIds are every id the edit was given, which decide how the words reach the Change they name.
  function slotRefusal(state, { edited, removed, beforeOf, givenIds }) {
    const refused = edited.filter((piece) => Q.blocks.hasNewPose(piece, beforeOf.get(piece.id)));
    for (const [node, pieces] of byNode(removed)) {
      const taken = new Set(pieces.map((piece) => piece.id));
      for (const piece of pieces) {
        const all = slotGroupIds(state, node, piece.origin.kind);
        if (!all || !all.every((id) => taken.has(id))) refused.push(piece);
      }
    }
    if (!refused.length) return null;
    const message = laidRefusalText(refused[0], state.pieces.filter(isOneOf(givenIds)));
    return { ok: false, message, pieceIds: refused.map((piece) => piece.id) };
  }

  const plainIds = (grid) => grid.cells.filter((cell) => cell.plain).map((cell) => cell.plain.id).filter(isLaidId);
  const ownSlotIds = (node) => Object.values(node.own).map((entry) => entry.id).filter(isLaidId);

  // The ids of the slots that go together with one of this kind laid by `node` (a grid id, or a border's node), or none
  // of them go: a border's strips, the grid's plain blocks, its setting triangles, or its sashing strips and
  // cornerstones. Null for a node the tree does not hold.
  function slotGroupIds(state, node, kind) {
    if (kind === BORDER) {
      const border = state.layout.borders[Q.layout.borderIndexOf(node)];
      return border ? ownSlotIds(border) : null;
    }
    const grid = state.layout.centre.grids.find((g) => g.id === node);
    if (!grid) return null;
    if (kind === PLAIN) return plainIds(grid);
    const slots = kind === TRIANGLE ? grid.triangles : grid.sashing;
    return slots ? ownSlotIds(slots) : null;
  }

  // The slot's own entry with the fabric and print placement its piece was given, each written only when it changed.
  function restyledEntry(entry, piece, before) {
    const fabric = piece.fabricId === before.fabricId ? {} : { fabricId: piece.fabricId };
    const fill = piece.fill === before.fill ? {} : { fill: piece.fill };
    return { ...entry, ...fabric, ...fill };
  }

  // The node with each restyled slot's entry rewritten, then its field promoted (Q.layout.promoted).
  function restyledNode(node, pieces, beforeOf, field) {
    const own = { ...node.own };
    for (const piece of pieces) own[piece.origin.slot] = restyledEntry(own[piece.origin.slot], piece, beforeOf.get(piece.id));
    return Q.layout.promoted({ ...node, own }, field);
  }

  // The grid as the edit leaves its slots: each restyled plain block, setting triangle, strip or cornerstone takes its
  // fabric and print placement in its own entry, and all of its plain blocks, setting triangles, or sashing strips and
  // cornerstones taken away go together, the plain blocks' cells left empty.
  function writtenSlots(grid, restyled, removed, beforeOf) {
    const ofKind = (pieces, kind) => pieces.filter((piece) => piece.origin.kind === kind);
    let written = grid;
    const plains = ofKind(restyled, PLAIN);
    if (plains.length) {
      const pieceOf = new Map(plains.map((piece) => [piece.origin.slot, piece]));
      const cells = grid.cells.map((cell, i) =>
        (pieceOf.has(i) ? { ...cell, plain: restyledEntry(cell.plain, pieceOf.get(i), beforeOf.get(pieceOf.get(i).id)) } : cell));
      written = Q.layout.promoted({ ...written, cells }, 'plainFabric');
    }
    if (ofKind(removed, PLAIN).length) written = { ...written, cells: written.cells.map((cell) => (cell.plain ? {} : cell)) };
    const triangles = ofKind(restyled, TRIANGLE);
    if (triangles.length) written = { ...written, triangles: restyledNode(written.triangles, triangles, beforeOf, 'fabric') };
    if (ofKind(removed, TRIANGLE).length) written = { ...written, triangles: null };
    const strips = ofKind(restyled, STRIP), cornerstones = ofKind(restyled, CORNERSTONE);
    if (strips.length) written = { ...written, sashing: restyledNode(written.sashing, strips, beforeOf, 'fabric') };
    if (cornerstones.length) written = { ...written, sashing: restyledNode(written.sashing, cornerstones, beforeOf, 'cornerFabric') };
    if (ofKind(removed, STRIP).length || ofKind(removed, CORNERSTONE).length) written = { ...written, sashing: null };
    return written;
  }

  // The grid as the edit leaves its cells' own pieces: an edited one written back in its cell's frame (its place where
  // the view lays it), a removed one taken out, and a cell left with none emptied.
  function writtenCells(layout, grid, definition, edited, removed) {
    const places = Q.layout.placesInQuilt(layout, grid, definition), gone = new Set(removed.map((piece) => piece.id));
    const writtenOf = new Map(edited.map((piece) => {
      const { left, top } = places[piece.origin.cell];
      return [piece.id, { ...withoutOrigin(piece), x: Q.geo.round(piece.x - left), y: Q.geo.round(piece.y - top) }];
    }));
    const touchedCells = new Set(edited.concat(removed).map((piece) => piece.origin.cell));
    const cells = grid.cells.map((cell, i) => {
      if (!touchedCells.has(i)) return cell;
      const pieces = cell.pieces.filter((piece) => !gone.has(piece.id)).map((piece) => writtenOf.get(piece.id) || piece);
      return pieces.length ? { ...cell, pieces } : {};
    });
    return { ...grid, cells };
  }

  // True when the grid lays no piece: no copy, plain block or piece in any cell, and no setting triangle or sashing.
  const laysNothing = (grid) => !grid.triangles && !grid.sashing && grid.cells.every((cell) => !cell.copy && !cell.plain && !cell.pieces);

  // The definitions and grids with what the edit left empty taken away: a grid that lays nothing, and a block grid
  // whose definition the tree lacks or holds no part, with everything it lays; then a definition no grid names.
  // { blocks, grids, gone }, gone the ids of the pieces the grids taken away laid. The same arrays when nothing goes.
  function withoutEmptyNodes(blocks, grids) {
    const definitions = new Map(blocks.map((definition) => [definition.id, definition]));
    const hasBlock = (grid) => grid.arrangement === PIECED || Boolean(definitions.get(grid.block) && definitions.get(grid.block).parts.length);
    const kept = grids.filter((grid) => hasBlock(grid) && !laysNothing(grid));
    const gone = grids.filter((grid) => !kept.includes(grid)).flatMap(Q.layout.gridIds);
    const named = new Set(kept.map((grid) => grid.block));
    const keptBlocks = blocks.filter((definition) => named.has(definition.id));
    return {
      blocks: keptBlocks.length === blocks.length ? blocks : keptBlocks,
      grids: kept.length === grids.length ? grids : kept,
      gone,
    };
  }

  // Replaces each loose piece in `kept` whose id appears in `looseEdited` via writtenLoose. When every kept piece is
  // edited in the same order (e.g. Ctrl+A on an un-reordered 57,600-piece quilt), writes directly without a Map.
  function replaceLoosePieces(layout, kept, looseEdited) {
    const n = kept.length;
    if (looseEdited.length === n) {
      let aligned = true;
      for (let i = 0; i < n; i++) {
        if (kept[i].id !== looseEdited[i].id) { aligned = false; break; }
      }
      if (aligned) {
        const out = new Array(n);
        for (let i = 0; i < n; i++) out[i] = writtenLoose(layout, kept[i], looseEdited[i]);
        return out;
      }
    }
    const replacement = new Map();
    for (let i = 0; i < looseEdited.length; i++) replacement.set(looseEdited[i].id, looseEdited[i]);
    const out = new Array(n);
    for (let i = 0; i < n; i++) {
      const p = kept[i], next = replacement.get(p.id);
      out[i] = next ? writtenLoose(layout, p, next) : p;
    }
    return out;
  }

  // Pure: the change writing `edited`, view pieces an edit has changed, back where the tree keeps them, and taking the
  // pieces of removedIds off the quilt; an id the quilt does not hold is passed over, and with nothing left the tree
  // stays. givenIds are the ids the edit was given, edited's by default: a copy given whole is edited whole, whatever
  // the edit did to each of its pieces. Each piece goes by its origin:
  //   - a loose piece of the centre (in the centre's frame, writtenLoose), or a cell's own piece (in its cell's frame), is
  //     replaced or taken out;
  //   - a copy's part is written by Q.blocks.editedCopies, which refuses what would pull a copy apart;
  //   - a plain block, setting triangle, sashing strip, cornerstone or border strip takes a new fabric or print placement
  //     in its slot, and every plain block, every setting triangle, every sashing strip and cornerstone of a grid, or the
  //     four strips of a border may go together; slotRefusal refuses the rest, before anything else is looked at. Sashing
  //     taken off closes its gaps (Q.borders.gapsClosed), and a border's strips taken off take the border away.
  // What goes leaves the drawing order, and so does all a grid lays when withoutEmptyNodes takes it away.
  function applyPiecesChange(state, edited, removedIds, getGivenIds) {
    const removed = removedIds.length ? selectPieces(state.pieces, removedIds) : [];
    if (!edited.length && !removed.length) return changeWith(state, {});
    const looseEdited = [], laidEdited = [], editedSlots = [], editedGridPieces = [], editedParts = [], editedBorders = [];
    for (let i = 0; i < edited.length; i++) {
      const p = edited[i], kind = p.origin.kind;
      if (kind === LOOSE) {
        looseEdited.push(p);
      } else if (kind === CELL) {
        editedGridPieces.push(p);
      } else {
        laidEdited.push(p);
        if (kind === PART) {
          editedParts.push(p);
        } else if (LAID_REFUSALS.has(kind)) {
          editedSlots.push(p);
          if (kind === BORDER) editedBorders.push(p);
          else editedGridPieces.push(p);
        }
      }
    }
    let gone = null;
    const removedSlots = [], removedGridPieces = [], removedParts = [], removedBorders = [];
    if (removed.length) {
      gone = new Set();
      for (let i = 0; i < removed.length; i++) {
        const p = removed[i], kind = p.origin.kind;
        if (kind !== PART) gone.add(p.id);
        if (kind === PART) {
          removedParts.push(p);
        } else if (kind === CELL) {
          removedGridPieces.push(p);
        } else if (LAID_REFUSALS.has(kind)) {
          removedSlots.push(p);
          if (kind === BORDER) removedBorders.push(p);
          else removedGridPieces.push(p);
        }
      }
    }
    let beforeOf = null;
    if (laidEdited.length) {
      beforeOf = new Map();
      if (laidEdited.length === 1 && typeof laidEdited[0].id === 'string') {
        const target = laidEdited[0].id;
        for (let i = 0; i < state.pieces.length; i++) {
          const p = state.pieces[i];
          if (p.id === target) beforeOf.set(target, p);
        }
      } else {
        const laidIds = new Set();
        for (let i = 0; i < laidEdited.length; i++) laidIds.add(laidEdited[i].id);
        for (let i = 0; i < state.pieces.length; i++) {
          const p = state.pieces[i];
          if (laidIds.has(p.id)) beforeOf.set(p.id, p);
        }
      }
    }
    let touchedIds = null;
    if (editedSlots.length || removedSlots.length) {
      touchedIds = getGivenIds().concat(removedIds);
      const slotsRefused = slotRefusal(state, { edited: editedSlots, removed: removedSlots, beforeOf, givenIds: touchedIds });
      if (slotsRefused) return slotsRefused;
    }
    const { centre } = state.layout;
    const grids = editedGridPieces.length || removedGridPieces.length
      ? writtenGrids(state, editedGridPieces, removedGridPieces, beforeOf)
      : centre.grids;
    let blocks = state.blocks, afterGrids = grids, copiesGone = null;
    if (editedParts.length || removedParts.length) {
      if (!touchedIds) touchedIds = getGivenIds().concat(removedIds);
      const given = new Set(touchedIds);
      const copies = Q.blocks.editedCopies(state, {
        grids, edited: editedParts, removed: removedParts, beforeOf, isGiven: (id) => given.has(id),
      });
      if (!copies.ok) return copies;
      blocks = copies.blocks;
      afterGrids = copies.grids;
      copiesGone = copies.gone;
    }
    const tidy = blocks.length || afterGrids.length
      ? withoutEmptyNodes(blocks, afterGrids)
      : { blocks, grids: afterGrids, gone: null };
    if (copiesGone && copiesGone.length) {
      if (!gone) gone = new Set();
      for (let i = 0; i < copiesGone.length; i++) gone.add(copiesGone[i]);
    }
    if (tidy.gone && tidy.gone.length) {
      if (!gone) gone = new Set();
      for (let i = 0; i < tidy.gone.length; i++) gone.add(tidy.gone[i]);
    }
    const hasGone = Boolean(gone && gone.size);
    const kept = hasGone ? centre.pieces.filter((p) => !gone.has(p.id)) : centre.pieces;
    const pieces = looseEdited.length ? replaceLoosePieces(state.layout, kept, looseEdited) : kept;
    const order = hasGone ? state.order.filter((id) => !gone.has(id)) : state.order;
    const written = pieces === centre.pieces && tidy.grids === centre.grids ? centre : { ...centre, pieces, grids: tidy.grids };
    const borders = editedBorders.length || removedBorders.length
      ? writtenBorders(state.layout.borders, editedBorders, removedBorders, beforeOf)
      : state.layout.borders;
    const closedCentre = written.grids === centre.grids ? written : Q.borders.gapsClosed(state, written);
    const layout = { ...state.layout, centre: closedCentre, borders };
    return changeWith(state, { tree: { blocks: tidy.blocks, layout, order } });
  }

  function piecesChange(state, edited, removedIds, givenIds) {
    return applyPiecesChange(state, edited, removedIds, givenIds === undefined ? () => edited.map((p) => p.id) : () => givenIds);
  }

  // A loose view piece written over the piece the centre stores: the view lays the centre inside the borders, so a place
  // the edit changed is measured in the centre again, and one it left keeps its stored value, unrounded (Q.layout.toCentre).
  function writtenLoose(layout, stored, edited) {
    const piece = withoutOrigin(edited), { borders } = layout;
    if (!borders.length) return piece;
    return { ...piece, x: Q.layout.toCentre(borders, edited.x, stored.x), y: Q.layout.toCentre(borders, edited.y, stored.y) };
  }

  // The borders as the edit leaves their strips: each restyled strip takes its fabric and print placement in its slot's
  // own entry, then the border's fabric is promoted (Q.layout.promoted), and a border whose strips are taken away goes
  // (slotRefusal has let only all four go). The same array when no strip is touched.
  function writtenBorders(borders, edited, removed, beforeOf) {
    const bordersOf = (pieces) => pieces.filter((piece) => piece.origin.kind === BORDER);
    const restyled = byNode(bordersOf(edited)), taken = new Set(bordersOf(removed).map((piece) => piece.origin.node));
    if (!restyled.size && !taken.size) return borders;
    return borders.flatMap((border, i) => {
      const node = Q.layout.BORDER_NODE + i, strips = restyled.get(node);
      if (taken.has(node)) return [];
      return [strips ? restyledNode(border, strips, beforeOf, 'fabric') : border];
    });
  }

  // The centre's grids as the edit leaves their slots and cells' own pieces: the same array when it touches neither.
  function writtenGrids(state, edited, removed, beforeOf) {
    const { grids } = state.layout.centre, definitions = new Map(state.blocks.map((d) => [d.id, d]));
    const isGridPiece = (p) => isSlot(p) || p.origin.kind === CELL;
    const editedOf = byNode(edited.filter(isGridPiece)), removedOf = byNode(removed.filter(isGridPiece));
    if (!editedOf.size && !removedOf.size) return grids;
    return grids.map((grid) => {
      const changed = editedOf.get(grid.id) || [], taken = removedOf.get(grid.id) || [];
      if (!changed.length && !taken.length) return grid;
      const cellsOf = (pieces) => pieces.filter((p) => p.origin.kind === CELL);
      const slotted = writtenSlots(grid, changed.filter(isSlot), taken.filter(isSlot), beforeOf);
      const cellEdited = cellsOf(changed), cellRemoved = cellsOf(taken);
      return cellEdited.length || cellRemoved.length ? writtenCells(state.layout, slotted, definitions.get(grid.block), cellEdited, cellRemoved) : slotted;
    });
  }

  // True when `edited` holds the same fields as `given`, each with the same value; an object such as `fill` counts as
  // the same only when it is the same object. Checks mutable piece fields first to avoid Object.keys allocations when
  // an edit changed a piece.
  function isUnchanged(edited, given) {
    if (
      edited.fabricId !== given.fabricId ||
      edited.x !== given.x ||
      edited.y !== given.y ||
      edited.rotation !== given.rotation ||
      edited.scale !== given.scale ||
      edited.flipX !== given.flipX ||
      edited.flipY !== given.flipY ||
      edited.fill !== given.fill
    ) {
      return false;
    }
    const keys = Object.keys(edited);
    return (
      keys.every((k) => hasOwn(given, k) && edited[k] === given[k]) &&
      keys.length === Object.keys(given).length
    );
  }

  // A change writing edit(given) through piecesChange: `given` is the view pieces among `ids`, in drawing order, and
  // edit gives them back changed, in that order, or null for no change. None given changes nothing. A change that
  // alters nothing sends no store notice, so nothing holding pieces can be told of new ones: an edited piece equal to
  // the one given is not written, so it stays the same object, and when none changes the tree stays. piecesChange is
  // told every piece given, changed or not: a linked block given whole is edited whole. A caller editing only part of
  // the selection passes the whole of it as selectedIds, which a refusal's words read.
  function editPieces(state, ids, edit, selectedIds) {
    const given = selectPieces(state.pieces, ids);
    const edited = given.length ? edit(given) : null;
    if (!edited) return changeWith(state, {});
    const changed = [];
    for (let i = 0; i < edited.length; i++) {
      const p = edited[i];
      if (p !== given[i] && !isUnchanged(p, given[i])) changed.push(p);
    }
    if (!changed.length) return changeWith(state, {});
    return applyPiecesChange(state, changed, [], selectedIds ? () => selectedIds : () => given.map((p) => p.id));
  }

  // As editPieces, edit also given the box around the given pieces. Pieces with no box (the library holds none of
  // their shapes) are not drawn, so they change nothing.
  const editGroup = (state, ids, edit) =>
    editPieces(state, ids, (given) => {
      const box = boxOf(state.shapes, given);
      return box && edit(given, box);
    });

  const middleOf = (box) => [box.minX + box.w / 2, box.minY + box.h / 2];

  // Each piece mirrored across the box's upright middle line ('h') or its level one ('v'): its place mirrored, its
  // hand turned over and its angle reversed. A piece from an old file with no flips or rotation counts them as 1 and 0.
  function mirrored(pieces, box, axis) {
    const [mx, my] = middleOf(box);
    const placeOf =
      axis === 'h'
        ? (p) => ({ x: Q.geo.round(2 * mx - p.x), flipX: -(p.flipX || 1) })
        : (p) => ({ y: Q.geo.round(2 * my - p.y), flipY: -(p.flipY || 1) });
    return pieces.map((p) => ({ ...p, ...placeOf(p), rotation: Q.geo.normAngle(-(p.rotation || 0)) }));
  }

  // True when every piece in `state` is a loose piece stored in centre.pieces in the exact same order, with no blocks,
  // grids or borders. Lets bulk edits write centre.pieces in one pass without allocating intermediate view copies.
  function isPlainLooseCentre(state) {
    const { centre, borders } = state.layout;
    if (state.blocks.length || centre.grids.length || borders.length) return false;
    const view = state.pieces, stored = centre.pieces;
    if (view.length !== stored.length) return false;
    for (let i = 0; i < view.length; i++) {
      if (view[i].origin.kind !== LOOSE || view[i].id !== stored[i].id) return false;
    }
    return true;
  }

  // Single-pass edit for a plain loose centre: calls `editOne(viewPiece)` on each selected piece, expecting null when
  // unchanged or the new stored piece (without `origin`) when changed. Returns null when `state` is not a plain loose
  // centre so the caller falls back to editPieces.
  function editPlainLooseCentre(state, ids, editOne, extra) {
    if (!isPlainLooseCentre(state)) return null;
    const view = state.pieces, stored = state.layout.centre.pieces, n = view.length;
    if (!n || (Array.isArray(ids) && !ids.length)) return changeWith(state, extra || {});
    let allSelected = false, singleId = null, wanted = null;
    if (Array.isArray(ids)) {
      if (ids.length === 1 && typeof ids[0] === 'string') {
        singleId = ids[0];
      } else if (ids.length === n) {
        allSelected = true;
        for (let i = 0; i < n; i++) {
          if (view[i].id !== ids[i]) { allSelected = false; break; }
        }
      }
    }
    if (!allSelected && singleId === null) wanted = new Set(ids);
    const out = new Array(n);
    let changed = false;
    for (let i = 0; i < n; i++) {
      const v = view[i];
      if (!allSelected && (singleId !== null ? v.id !== singleId : !wanted.has(v.id))) {
        out[i] = stored[i];
        continue;
      }
      const next = editOne(v);
      if (next === null) {
        out[i] = stored[i];
      } else {
        changed = true;
        out[i] = next;
      }
    }
    if (!changed) return changeWith(state, extra || {});
    const { centre } = state.layout;
    const layout = { ...state.layout, centre: { ...centre, pieces: out }, borders: state.layout.borders };
    return changeWith(state, { tree: { blocks: state.blocks, layout, order: state.order }, ...(extra || {}) });
  }

  // Pure: the given pieces moved by (dx, dy). A grid whose every piece is given moves whole (design §9.1): its left and
  // top change and the centre grows to take it in, refused past the quilt's largest size. The other pieces move as
  // piecesChange writes them.
  function moveBy(state, ids, dx, dy) {
    const direct = editPlainLooseCentre(state, ids, (v) => {
      const nx = Q.geo.round(v.x + dx), ny = Q.geo.round(v.y + dy);
      if (nx === v.x && ny === v.y) return null;
      const k = standardViewKeyCount(v);
      if (k === 10) {
        return {
          id: v.id, shapeId: v.shapeId, x: nx, y: ny,
          rotation: v.rotation, flipX: v.flipX, flipY: v.flipY,
          scale: v.scale, fabricId: v.fabricId,
        };
      }
      if (k === 11) {
        return {
          id: v.id, shapeId: v.shapeId, x: nx, y: ny,
          rotation: v.rotation, flipX: v.flipX, flipY: v.flipY,
          scale: v.scale, fabricId: v.fabricId, fill: v.fill,
        };
      }
      const { origin, ...rest } = v;
      return { ...rest, x: nx, y: ny };
    });
    if (direct) return direct;
    const whole = wholeGridIds(state, ids);
    if (!whole.size) return editPieces(state, ids, (given) => movePieces(given, dx, dy));
    const change = editPieces(state, idsOutside(state, ids, whole), (given) => movePieces(given, dx, dy), ids);
    if (!change.ok || (!dx && !dy)) return change;
    const tree = withGridsMoved(change.tree, whole, dx, dy), { centre } = tree.layout, was = state.layout.centre;
    const tooBig = (centre.width !== was.width || centre.height !== was.height) && Q.borders.quiltTooBig(tree.layout);
    return tooBig || { ...change, tree };
  }

  // Pure: the given pieces moved so their box's top left corner is at (left, top); a side given as null stays.
  function moveTo(state, ids, left, top) {
    const box = boxOf(state.shapes, state.pieces.filter(isOneOf(ids)));
    return box ? moveBy(state, ids, (left ?? box.minX) - box.minX, (top ?? box.minY) - box.minY) : changeWith(state, {});
  }

  // Pure: the given pieces turned deg degrees about the middle of their box, the centre the rotate handle turns about.
  const rotate = (state, ids, deg) => editGroup(state, ids, (given, box) => rotatePieces(given, middleOf(box), deg));

  // Pure: each given piece turned to deg, brought into 0 up to 360, about its own middle.
  function setRotation(state, ids, deg) {
    const rotation = Q.geo.normAngle(deg);
    return editPieces(state, ids, (given) => given.map((p) => ({ ...p, rotation })));
  }

  // Pure: the given pieces mirrored across the middle of their box, left to right ('h') or top to bottom ('v'). The
  // group then goes back to its box's top left corner: rounding a turned piece's mirrored place can shift the box.
  const flip = (state, ids, axis) =>
    editGroup(state, ids, (given, box) => {
      const flipped = mirrored(given, box, axis);
      const after = boxOf(state.shapes, flipped);
      return movePieces(flipped, box.minX - after.minX, box.minY - after.minY);
    });

  // A piece's scale runs from 5% to 100,000%, the range of the Size box.
  const PIECE_SCALE = { min: 0.05, max: Q.geo.MAX_PIECE_SCALE };

  // Pure: each given piece at this scale; a scale not above 0 changes nothing, and one outside PIECE_SCALE is refused
  // as { ok: false, message }.
  function setScale(state, ids, scale) {
    if (!(scale > 0)) return changeWith(state, {});
    if (scale < PIECE_SCALE.min || scale > PIECE_SCALE.max) return { ok: false, message: 'Size: 5% to 100,000%' };
    return editPieces(state, ids, (given) => given.map((p) => ({ ...p, scale })));
  }

  // Pure: the given pieces brought to the front ('front', drawn last) or sent to the back (drawn first), keeping their
  // order in the quilt. Only the drawing order changes, whatever laid the pieces; pieces already there keep it.
  function reorder(state, ids, where) {
    const wanted = new Set(ids);
    const given = state.order.filter((id) => wanted.has(id));
    if (!given.length) return changeWith(state, {});
    const rest = state.order.filter((id) => !wanted.has(id));
    const order = where === 'front' ? rest.concat(given) : given.concat(rest);
    if (order.every((id, i) => id === state.order[i])) return changeWith(state, {});
    return changeWith(state, { tree: { ...treeOf(state), order } });
  }

  // As editPieces, each piece through `edit`. A piece of a linked block writes its part, so the same part of every copy
  // takes it, and one a layout lays writes its slot (piecesChange). Not a layout edit: fabric and print placement still
  // change while the layout is locked.
  const editFabricOf = (state, ids, edit) => ({ ...editPieces(state, ids, (given) => given.map(edit)), layout: false });

  // Pure: each given piece, and the same part of every copy of a linked block it is a part of, in this fabric; null
  // takes the fabric off. A fabric the library does not hold changes nothing: a drop from another page can carry any id,
  // and a stored one the open check refuses stops the quilt opening.
  function assignFabric(state, ids, fabricId) {
    const held = fabricId === null || state.fabrics.some((f) => f.id === fabricId);
    if (!held) return { ...changeWith(state, {}), layout: false };
    const direct = editPlainLooseCentre(state, ids, (v) => {
      if (v.fabricId === fabricId) return null;
      const k = standardViewKeyCount(v);
      if (k === 10) {
        return {
          id: v.id, shapeId: v.shapeId, x: v.x, y: v.y,
          rotation: v.rotation, flipX: v.flipX, flipY: v.flipY,
          scale: v.scale, fabricId,
        };
      }
      if (k === 11) {
        return {
          id: v.id, shapeId: v.shapeId, x: v.x, y: v.y,
          rotation: v.rotation, flipX: v.flipX, flipY: v.flipY,
          scale: v.scale, fabricId, fill: v.fill,
        };
      }
      const { origin, ...rest } = v;
      return { ...rest, fabricId };
    }, { layout: false });
    if (direct) return direct;
    return editFabricOf(state, ids, (p) => (p.fabricId === fabricId ? p : { ...p, fabricId }));
  }

  // Pure: the print placement of each given piece, and of the same part of every copy of a linked block it is a part of,
  // with `changes` laid over it: a key not in `changes` stays as each piece has it. A piece from an old file with none
  // starts empty.
  function setFill(state, ids, changes) {
    const keys = Object.keys(changes);
    const holdsChanges = (p) => p.fill && keys.every((k) => p.fill[k] === changes[k]);
    return editFabricOf(state, ids, (p) => (holdsChanges(p) ? p : { ...p, fill: { ...(p.fill || {}), ...changes } }));
  }

  // The list with fn applied to each item; the same list when fn gives every item back as it was.
  function mappedList(list, fn) {
    const mapped = list.map(fn);
    return mapped.every((item, i) => item === list[i]) ? list : mapped;
  }

  // Pure: Remove fabric (design §9.2). The fabric leaves the library (applyChange removes it, removedFabricIds), and every
  // place the tree names it holds null instead: loose pieces, cells' pieces, definitions' parts, the slots' own entries
  // (the key kept, so the slot does not take its node's fabric) and the nodes' fabrics. Not a layout edit, so it applies
  // while the layout is locked. Each node and piece that does not name the fabric stays the same object.
  function removeFabric(state, fabricId) {
    const cleared = (item) => (item.fabricId === fabricId ? { ...item, fabricId: null } : item);
    const clearedAll = (items) => (items.some((item) => item.fabricId === fabricId) ? items.map(cleared) : items);
    const clearedOwn = (own) => (Object.values(own).some((entry) => entry.fabricId === fabricId)
      ? Object.fromEntries(Object.entries(own).map(([key, entry]) => [key, cleared(entry)])) : own);
    // A node with each of its fabric fields and its slots' own entries cleared.
    function clearedNode(node, fields) {
      if (!node) return node;
      const named = fields.filter((field) => node[field] === fabricId), own = node.own ? clearedOwn(node.own) : node.own;
      if (!named.length && own === node.own) return node;
      return { ...node, ...Object.fromEntries(named.map((field) => [field, null])), own };
    }
    function clearedCell(cell) {
      if (cell.pieces) {
        const pieces = clearedAll(cell.pieces);
        return pieces === cell.pieces ? cell : { ...cell, pieces };
      }
      return cell.plain && cell.plain.fabricId === fabricId ? { ...cell, plain: cleared(cell.plain) } : cell;
    }
    function clearedGrid(grid) {
      const cells = mappedList(grid.cells, clearedCell);
      const triangles = clearedNode(grid.triangles, ['fabric']), sashing = clearedNode(grid.sashing, ['fabric', 'cornerFabric']);
      const plainFabric = grid.plainFabric === fabricId ? null : grid.plainFabric;
      const isKept = cells === grid.cells && triangles === grid.triangles && sashing === grid.sashing && plainFabric === grid.plainFabric;
      return isKept ? grid : { ...grid, cells, triangles, sashing, plainFabric };
    }
    const blocks = mappedList(state.blocks, (definition) => {
      const parts = clearedAll(definition.parts);
      return parts === definition.parts ? definition : { ...definition, parts };
    });
    const { centre, borders } = state.layout;
    const pieces = clearedAll(centre.pieces), grids = mappedList(centre.grids, clearedGrid);
    const keptBorders = mappedList(borders, (border) => clearedNode(border, ['fabric']));
    const keptCentre = pieces === centre.pieces && grids === centre.grids ? centre : { ...centre, pieces, grids };
    const layout = keptCentre === centre && keptBorders === borders ? state.layout : { ...state.layout, centre: keptCentre, borders: keptBorders };
    const tree = blocks === state.blocks && layout === state.layout ? treeOf(state) : { blocks, layout, order: state.order };
    return changeWith(state, { tree, removedFabricIds: [fabricId], layout: false });
  }

  Q.quiltEdits = {
    // Working out and applying a change, and the canvas
    changeWith,
    piecesChange,
    applyChange,
    // Apply's refusal of a view's pieces out of reach, so a dialog's line can refuse what Apply would (Resize).
    pieceRefusal,
    // Apply's refusal of a view holding more pieces than a quilt can, for the same reason (Repeat, Add sashing).
    countRefusal,
    pieceCountRefusal,
    // How every refusal writes a count, so Q.borders' refusal of the pieces one change adds writes its count alike.
    figureText,
    canvasSize,
    canvasSide: CANVAS_SIDE,
    // Resize keeps the centre to the side a typed size keeps it to, and words its refusal alike.
    MIN_CENTRE_SIDE,
    bordersTakeText,
    // Shapes
    shapeMaker,
    libraryShapes,
    addShape,
    replaceShape,
    removeShape,
    // Pieces in and out
    addPiece,
    duplicate,
    clipboardOf,
    paste,
    removePieces,
    // Whole grids and Unlink (design §9.1)
    wholeGridIds,
    // A grid that lays nothing goes with its definition (§7.4), whether a Delete, Change blocks or Remove sashing empties it.
    withoutEmptyNodes,
    moveRefusal,
    unlinkPieces,
    // Where Change is found (design §9.3), and the side panel's words for border strips it finds none for.
    changeableNode,
    BORDERS_REACHED: BORDER_STAYS.panel,
    // Moving and turning
    movePieces,
    rotatePieces,
    moveBy,
    moveTo,
    rotate,
    setRotation,
    flip,
    setScale,
    reorder,
    // Fabric and print placement
    assignFabric,
    setFill,
    removeFabric,
  };
})((globalThis.Q = globalThis.Q || {}));
