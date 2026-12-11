/* Quilt edits: works out a change to the quilt and applies it to the store.
 * Working out a change leaves the quilt it is given alone. Applying one checks the layout lock, refuses a change that
 * would put a piece or a shape out of reach, give a shape too many corners or pull a linked block apart (with a
 * message), makes one undo step and sends the redraw notice. Nothing here toasts or touches the selection. */
(function (Q) {
  'use strict';

  // The canvas, and so the quilt, runs from 1″ to 400″ each way. Q.borders and Q.resizeDesign refuse by this range too.
  const CANVAS_SIDE = { min: 1, max: 400 };

  // A change that changes nothing makes no commit, and one equal to the quilt as it is makes no undo step either:
  // Q.store.commit skips an unchanged snapshot. A change to some pieces of one linked block is first made in every
  // linked block of its kind (Q.blocks.followParts), and is what the checks then look at. A change that would put a piece
  // or a shape out of reach, give a shape too many corners, or pull a linked block apart is refused with a message
  // before anything is written; linked blocks' definitions no piece is laid from any more are dropped. Fabrics, the
  // quilt's name, quilt fields, shapes and pieces land in that order and make one undo step; a change marked
  // layout: false (fabric or print placement) is applied while the layout is locked.
  function applyChange(proposed) {
    const state = Q.store.state;
    if (state.locked && proposed.layout !== false) return { applied: false, reason: 'locked' };
    if (!proposed.ok) return { applied: false, reason: 'refused', message: proposed.message };
    const followed = Q.blocks.followParts(proposed, state);
    if (!followed.ok) return { applied: false, reason: 'refused', message: followed.message };
    const message = reachRefusal(followed, state) || Q.blocks.blockRefusal(followed, state);
    if (message) return { applied: false, reason: 'refused', message };
    const change = Q.blocks.withBlocksPruned(followed, state);
    if (changesNothing(change, state)) return { applied: true };
    const { fabrics = [], removedShapeIds = [], replacedShapes = [] } = change;
    // Each sends its own 'fabrics' notice, as the pattern import does; the commit below makes the undo step.
    for (const fabric of fabrics) Q.store.addFabric(fabric, { commit: false });
    if (renames(change, state)) state.name = change.name;
    setQuiltFields(state.quilt, change.quilt);
    const changesLibrary = removedShapeIds.length > 0 || replacedShapes.length > 0 || change.shapes.length > 0;
    if (changesLibrary) state.shapes = shapesAfter(state.shapes, { removedShapeIds, replacedShapes, added: change.shapes });
    // Assigned, never emptied and refilled: a canvas-size change hands back the same array.
    state.pieces = change.pieces;
    // The library redraws on 'shapes', as after deleting a shape.
    Q.store.commit(changesLibrary ? 'shapes' : 'quilt');
    return { applied: true };
  }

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
  // checked in that order: pieces, then a shape's points, then its corners. The piece list the quilt already holds is
  // not looked at again, so a change that leaves the pieces alone (a shape, the canvas size) does not walk them; a drag
  // hands over a new list, so every piece is checked.
  function reachRefusal(change, state) {
    const { replacedShapes = [] } = change;
    const piecesMessage = change.pieces === state.pieces ? null : pieceRefusal(change.pieces);
    if (piecesMessage) return piecesMessage;
    if (!change.shapes.every(isShapeInReach) || !replacedShapes.every(isShapeInReach)) return 'That shape is too big.';
    const tooManyCorners = change.shapes.some(hasTooManyCorners) || replacedShapes.some(hasTooManyCorners);
    return tooManyCorners ? 'That shape has too many corners.' : null;
  }

  // The change's quilt fields laid over the quilt; a field given as undefined is taken off, so a quilt whose last linked
  // block has gone keeps no blocks key.
  function setQuiltFields(quilt, fields = {}) {
    for (const [key, value] of Object.entries(fields)) {
      if (value === undefined) delete quilt[key];
      else quilt[key] = value;
    }
  }

  // True when the change names the quilt, in its optional `name`, something other than what it is called now.
  const renames = (change, state) => typeof change.name === 'string' && change.name !== state.name;

  // True when applying the change would leave the quilt as it is: no fabrics, name, quilt fields or library changes, and
  // the piece list the quilt already holds.
  function changesNothing(change, state) {
    const { fabrics = [], removedShapeIds = [], replacedShapes = [] } = change;
    return (
      fabrics.length === 0 &&
      !renames(change, state) &&
      Object.keys(change.quilt || {}).length === 0 &&
      change.shapes.length === 0 &&
      removedShapeIds.length === 0 &&
      replacedShapes.length === 0 &&
      change.pieces === state.pieces
    );
  }

  // The library with the removed shapes taken out, each replaced shape in its old place, and the added ones at the end.
  function shapesAfter(shapes, { removedShapeIds, replacedShapes, added }) {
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

  // Pure: the canvas alone changes size; pieces stay where they are. A side it is given outside CANVAS_SIDE is
  // refused, the width checked first, as { ok: false, message }.
  function canvasSize(state, { width, height }) {
    const refusal = sideRefusal('Width', width) || sideRefusal('Height', height);
    if (refusal) return refusal;
    const q = state.quilt;
    return {
      ok: true,
      quilt: {
        width: width === undefined ? q.width : Q.geo.round(width),
        height: height === undefined ? q.height : Q.geo.round(height),
      },
      shapes: [],
      pieces: state.pieces,
      added: [],
    };
  }

  // A change holding only the given fields: the quilt, its shapes and its pieces otherwise stay as they are. Q.blocks
  // works out its changes with it too.
  const changeWith = (state, fields) => ({ ok: true, quilt: {}, shapes: [], pieces: state.pieces, added: [], ...fields });

  // Finds a shape by its outline or makes it. shapeFor gives the first of `shapes`, or of the shapes it has made,
  // whose points match the outline type and params build; else a new shape named nameOf(points), made once
  // and listed in `made`. outlineFor does the same for points given directly, matching them once normalized (the same
  // points in the same order from the same start) and making a custom shape called `name`. A shape whose points are
  // not an array (a damaged file's) has no outline to match and is passed over. `shapes` itself is left alone.
  function shapeMaker(shapes, uid) {
    const known = shapes.slice();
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

  // Pure: takes the shape out of the library, every piece cut from it off the quilt, and every part cut from it out of the
  // linked blocks' definitions, so their other parts stay linked; a definition left with no part is dropped. The quilt
  // field is given only when a definition held the shape.
  function removeShape(state, shapeId) {
    const pieces = state.pieces.filter((p) => p.shapeId !== shapeId);
    const blocks = Q.blocks.withoutShapeParts(state.quilt.blocks, shapeId);
    return changeWith(state, {
      quilt: blocks === state.quilt.blocks ? {} : { blocks },
      pieces: pieces.length === state.pieces.length ? state.pieces : pieces,
      removedShapeIds: [shapeId],
    });
  }

  // A test for "this piece is one of `ids`". The ids become a Set once: searching the array for every piece makes
  // Ctrl+A on a 57,600-piece quilt take about 22 s.
  function isOneOf(ids) {
    const wanted = new Set(ids);
    return (piece) => wanted.has(piece.id);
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
  const EDGE_SLACK = 1e-6;

  // Where a new group's box starts (Q13): centred on `at`, its corner on the snap step; else after the pieces in
  // `afterIds`, top aligned, or under them from the left edge when that passes the quilt's right edge; else the top
  // left corner of an empty quilt; else centred on `centre`, its corner on the grid.
  function groupCorner(state, box, { at, afterIds = [], centre }) {
    const q = state.quilt;
    if (at) {
      const step = q.snapStep || 0.25;
      return [snapTo(at[0] - box.w / 2, step), snapTo(at[1] - box.h / 2, step)];
    }
    const after = boxOf(state.shapes, state.pieces.filter(isOneOf(afterIds)));
    if (after) return after.maxX + box.w > q.width + EDGE_SLACK ? [0, after.maxY] : [after.maxX, after.minY];
    if (!state.pieces.length) return [0, 0];
    const grid = q.gridSize || 1;
    return [snapTo(centre[0] - box.w / 2, grid), snapTo(centre[1] - box.h / 2, grid)];
  }

  // The new pieces added where `place` says; their ids are the change's `added`. A group the library holds none of the
  // shapes of has no box: it would not be drawn, so nothing is added.
  function addGroup(state, group, place) {
    const box = boxOf(state.shapes, group);
    if (!box) return changeWith(state, {});
    const [left, top] = groupCorner(state, box, place);
    const pieces = movePieces(group, left - box.minX, top - box.minY);
    return changeWith(state, { pieces: state.pieces.concat(pieces), added: pieces.map((p) => p.id) });
  }

  // A deep copy of each piece, with a new id, for the quilt in `state`: the copies of a whole linked block become a new
  // placed block, and every other copy of a linked piece a plain piece (Q.blocks.relinkedCopies).
  const copiesOf = (state, pieces, uid) =>
    Q.blocks.relinkedCopies(state, pieces.map((p) => ({ ...JSON.parse(JSON.stringify(p)), id: uid('pc') })));

  // Pure: a new piece of the shape, placed by `place`. A shape the library does not hold adds nothing.
  function addPiece(state, shapeId, place, uid) {
    if (!state.shapes.some((s) => s.id === shapeId)) return changeWith(state, {});
    const piece = { id: uid('pc'), shapeId, x: 0, y: 0, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: null, fill: {} };
    return addGroup(state, [piece], place);
  }

  // Pure: a copy of each given piece, as copiesOf copies them, the copies placed after the originals.
  // place needs no centre: copies that have a box are of originals that have one, so afterIds always places them.
  const duplicate = (state, ids, uid) => addGroup(state, copiesOf(state, state.pieces.filter(isOneOf(ids)), uid), { afterIds: ids });

  // Pure: a copy of each clipboard piece whose shape the library still holds, as copiesOf copies them, placed by `place`.
  // No clipboard (null), or none left, adds nothing.
  function paste(state, clipboard, place, uid) {
    const shapeIds = new Set(state.shapes.map((s) => s.id));
    const kept = (clipboard || []).filter((p) => shapeIds.has(p.shapeId));
    return addGroup(state, copiesOf(state, kept, uid), place);
  }

  // Pure: the quilt without the given pieces; the others keep their order.
  function removePieces(state, ids) {
    const isGiven = isOneOf(ids);
    const pieces = state.pieces.filter((p) => !isGiven(p));
    return changeWith(state, { pieces: pieces.length === state.pieces.length ? state.pieces : pieces });
  }

  // True when `edited` holds the same fields as `given`, each with the same value; an object such as `fill` counts as
  // the same only when it is the same object.
  function isUnchanged(edited, given) {
    const keys = Object.keys(edited);
    return (
      keys.every((k) => Object.prototype.hasOwnProperty.call(given, k) && edited[k] === given[k]) &&
      keys.length === Object.keys(given).length
    );
  }

  // A change putting edit(given) in the given pieces' places: `given` is the pieces among `ids`, in quilt order, and
  // edit gives them back changed, in that order, or null for no change. None given changes nothing. A change that
  // alters nothing sends no store notice, so nothing holding pieces can be told of new ones: an edited piece that
  // is unchanged stays the given object, and when none changes the piece list stays. A change that alters pieces carries
  // the ids it was given as `givenIds`, so Q.blocks.followParts can tell a whole linked block given an Angle or Size
  // from part of one, whichever of its pieces already had it; applyChange neither applies nor saves them. (Not
  // `pieceIds`: on a refusal that names the pieces its Show button selects.)
  function editPieces(state, ids, edit) {
    const isGiven = isOneOf(ids);
    const given = state.pieces.filter(isGiven);
    const edited = given.length ? edit(given) : null;
    if (!edited) return changeWith(state, {});
    const kept = edited.map((p, i) => (p === given[i] || isUnchanged(p, given[i]) ? given[i] : p));
    if (kept.every((p, i) => p === given[i])) return changeWith(state, {});
    let next = 0;
    return changeWith(state, { pieces: state.pieces.map((p) => (isGiven(p) ? kept[next++] : p)), givenIds: ids });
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

  // Pure: the given pieces moved by (dx, dy).
  const moveBy = (state, ids, dx, dy) => editPieces(state, ids, (given) => movePieces(given, dx, dy));

  // Pure: the given pieces moved so their box's top left corner is at (left, top); a side given as null stays.
  const moveTo = (state, ids, left, top) =>
    editGroup(state, ids, (given, box) => movePieces(given, (left ?? box.minX) - box.minX, (top ?? box.minY) - box.minY));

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
  // order in the quilt. Pieces already there keep the piece list.
  function reorder(state, ids, where) {
    const isGiven = isOneOf(ids);
    const given = state.pieces.filter(isGiven);
    if (!given.length) return changeWith(state, {});
    const rest = state.pieces.filter((p) => !isGiven(p));
    const pieces = where === 'front' ? rest.concat(given) : given.concat(rest);
    return changeWith(state, { pieces: pieces.every((p, i) => p === state.pieces[i]) ? state.pieces : pieces });
  }

  // As editPieces, each piece through `edit`: the given pieces, and for each given piece in a linked block the pieces
  // laid as the same part of every placed block of its definition. A part's fabric and print placement are the same in
  // every placed block, so one placed block cannot carry its own. Not a layout edit: fabric and print placement still
  // change while the layout is locked.
  const editFabricOf = (state, ids, edit) =>
    ({ ...editPieces(state, Q.blocks.partSiblings(state, ids), (given) => given.map(edit)), layout: false });

  // Pure: each given piece, and the same part of every placed block it is linked in, in this fabric; null takes the
  // fabric off. A fabric the library does not hold changes nothing: a drop from another page can carry any id, and a
  // stored one the open check refuses stops the quilt opening.
  function assignFabric(state, ids, fabricId) {
    const held = fabricId === null || state.fabrics.some((f) => f.id === fabricId);
    return editFabricOf(state, held ? ids : [], (p) => (p.fabricId === fabricId ? p : { ...p, fabricId }));
  }

  // Pure: the print placement of each given piece, and of the same part of every placed block it is linked in, with
  // `changes` laid over it: a key not in `changes` stays as each piece has it. A piece from an old file with none starts
  // empty.
  function setFill(state, ids, changes) {
    const keys = Object.keys(changes);
    const holdsChanges = (p) => p.fill && keys.every((k) => p.fill[k] === changes[k]);
    return editFabricOf(state, ids, (p) => (holdsChanges(p) ? p : { ...p, fill: { ...(p.fill || {}), ...changes } }));
  }

  Q.quiltEdits = {
    // Working out and applying a change, and the canvas
    changeWith,
    applyChange,
    canvasSize,
    canvasSide: CANVAS_SIDE,
    // Shapes
    shapeMaker,
    addShape,
    replaceShape,
    removeShape,
    // Pieces in and out
    addPiece,
    duplicate,
    paste,
    removePieces,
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
  };
})((window.Q = window.Q || {}));
