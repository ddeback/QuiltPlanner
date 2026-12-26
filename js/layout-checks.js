/* Layout checks: what refuses a saved tree on opening, and the repairs that make the rest whole (the design's §11).
 * readTree reads a v2 file or stored record as it comes. The fields v1 has (shapes, fabrics, pieces and parts) go
 * through v1's own readers and repairs in Q.store, so they open as v1 opens them. Every other number goes through
 * Number(), and a map key naming an object's prototype is skipped. Each repair is counted into the open's repairs as
 * §11's table says. Q.store, Q.borders and Q.laying are read when a tree is read, as Q.store and Q.borders load after
 * this file. All lengths are in inches. */
(function (Q) {
  'use strict';

  const { isIdentifier, isPrototypeName, isPlainObject, isCoordinate } = Q.geo;

  const VERSION = 2;
  const NEWER = 'This quilt was saved by a newer version of Quilt Designer: reload the page to get the newest version';
  const TOO_MANY = 'This quilt has more pieces than Quilt Designer can lay out';
  const DRAWN_TYPE = 'custom';
  const STRAIGHT = 'straight', ON_POINT = 'onPoint', PIECED = 'pieced';
  const BLOCK_ARRANGEMENTS = [STRAIGHT, 'turned', 'alternate', ON_POINT];
  const CELL_KINDS = ['copy', 'plain', 'pieces'];
  const GRID_ID_PREFIX = 'grd', PIECE_ID_PREFIX = 'pc';
  // Laying rounds and settles a copy by far less than this, so a grid whose box, widened by its pieces' reach and this,
  // stays in range lays every piece in range, and is not laid piece by piece.
  const REACH_SLACK = 1;

  const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  const listOf = (value) => (Array.isArray(value) ? value : []);
  const recordOf = (value) => (isPlainObject(value) ? value : {});
  const recordsOf = (value) => listOf(value).filter(isPlainObject);
  const isOwnId = (id) => isIdentifier(id) && !isPrototypeName(id);
  const fabricOr = (id) => (isOwnId(id) ? id : null);
  const flipOf = (value) => (Number(value) < 0 ? -1 : 1);
  const keyOf = (laid) => laid.key;
  // A record's own fields that the format stores on it (Q.recordChecks.knownFieldsOf), for the repaired copy of a record the
  // file holds. The fields each record of the tree holds, but a definition's and a piece's, which Q.store keeps for the
  // v1 upgrade's tree too:
  const fieldsOf = (record, known) => Q.recordChecks.knownFieldsOf(record, known);
  const GRID_FIELDS = Object.freeze(['id', 'left', 'top', 'block', 'cellWidth', 'cellHeight', 'arrangement', 'across', 'down', 'cells', 'members', 'span', 'plainFabric', 'triangles', 'sashing']);
  const CELL_FIELDS = Object.freeze({ copy: Object.freeze(['copy', 'ids']), plain: Object.freeze(['plain']), pieces: Object.freeze(['pieces']) });
  const TURN_FIELDS = Object.freeze(['rotation', 'flipX', 'flipY']);
  const SASHING_FIELDS = Object.freeze(['width', 'fabric', 'cornerstones', 'cornerFabric', 'own']);
  const TRIANGLES_FIELDS = Object.freeze(['fabric', 'own']);
  const BORDER_FIELDS = Object.freeze(['width', 'endWidth', 'pattern', 'fabric', 'mitred', 'diagonalJoin', 'own']);
  const SLOT_FIELDS = Object.freeze(['id', 'fabricId', 'fill']);

  const blockNameOf = (definition) => (Q.blockMath.isBlockName(definition.name) ? definition.name : null);

  // Each Named list's entries by block name, kept beside the repairs so they stay plain data.
  const entriesByName = new WeakMap();

  // A count the open notice words by block name: `count` added under `key`, and `share` (what the notice says of the
  // block, its name null when it has none to show) added into that name's entry under key + 'Named', a list made when
  // the first is counted. One entry a name keeps the notice short however many grids or parts a file loses: names come
  // from the first LIMITS.definitions definitions only, so the list holds at most one more entry than that.
  function countByName(repairs, key, count, share) {
    repairs[key] += count;
    const named = repairs[key + 'Named'] || (repairs[key + 'Named'] = []);
    if (!entriesByName.has(named)) entriesByName.set(named, new Map());
    const byName = entriesByName.get(named), entry = byName.get(share.name);
    if (!entry) {
      const first = { ...share };
      byName.set(share.name, first);
      named.push(first);
      return;
    }
    for (const field of Object.keys(share)) {
      if (field !== 'name') entry[field] += share[field];
    }
  }

  // ---------------------------------------------------------------- refused outright (§11.1)
  // A size this build cannot draw that a newer one might: a number its choices do not list, or more corners than it
  // draws. A value that is no number, or too few corners for any build, is damage, which Q.geo.shapeParams repairs.
  function isUnknownSize(param, value) {
    if (param.choices) {
      const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
      return Number.isFinite(n) && !param.choices.includes(n);
    }
    const n = Number(value);
    if (!param.integer || !Number.isFinite(n) || n <= 0) return false;
    return Math.round(n) > Q.geo.MAX_SHAPE_COUNT;
  }

  // A typed shape whose type, or one of whose listed sizes, this build does not know (§7.2).
  function isNewerShape(shape) {
    if (!isPlainObject(shape) || typeof shape.type !== 'string' || shape.type === DRAWN_TYPE) return false;
    if (!hasOwn(Q.geo.SHAPE_TYPES, shape.type)) return true;
    const { params } = shape;
    return isPlainObject(params) && Q.geo.SHAPE_TYPES[shape.type].params.some((param) => hasOwn(params, param.key) && isUnknownSize(param, params[param.key]));
  }

  // The message §11.1 refuses the file with, or null. The pieces are counted from counts and part totals: nothing is
  // laid and no id is made first.
  function refusalOf(raw, libraryShapes) {
    if (Number(raw.version) > VERSION || listOf(libraryShapes).some(isNewerShape)) return NEWER;
    if (Q.layout.unbackedCount(raw, true) > Q.layout.MAX_LAID_PIECES) return TOO_MANY;
    return null;
  }

  // ---------------------------------------------------------------- rows 1 and 2: shapes and fabrics
  // Row 1's own rules: a shape under the layout prefix is removed, and a typed shape's points are built from its sizes,
  // so points it stores are ignored and reading them is never counted as a rebuild. A typed shape without sizes gets no
  // points, so v1's repair removes it. A shape whose type is not text is read as a drawn shape, uncounted, as v1's
  // upgrade reads a shape of no type it knows, and a drawn shape has no sizes: either keeps its points when they are an
  // outline, so it saves and opens again the same, and v1's repair removes it otherwise. v1's repair also keeps only the
  // fields the format stores on a shape.
  function shapesToRead(libraryShapes, repairs) {
    if (!Array.isArray(libraryShapes)) return libraryShapes;
    const isLaidShape = (shape) => isPlainObject(shape) && typeof shape.id === 'string' && shape.id.startsWith(Q.layout.LAYOUT_PREFIX);
    const kept = libraryShapes.filter((shape) => !isLaidShape(shape));
    repairs.shapesRemoved += libraryShapes.length - kept.length;
    return kept.map(builtFromSizes);
  }

  function builtFromSizes(shape) {
    if (!isPlainObject(shape)) return shape;
    if (typeof shape.type !== 'string') return { ...shape, type: DRAWN_TYPE, params: null };
    if (shape.type === DRAWN_TYPE) return hasOwn(shape, 'params') && shape.params !== null ? { ...shape, params: null } : shape;
    if (!hasOwn(Q.geo.SHAPE_TYPES, shape.type)) return shape;
    if (!isPlainObject(shape.params)) return { ...shape, points: null };
    const { type, params } = shape;
    return { ...shape, params: Q.geo.shapeParams(type, params), points: Q.geo.buildShape(type, params) };
  }

  // A piece the file stores (a loose piece of the centre or of a cell, or a part) repaired as v1 repairs a piece, then
  // as the format stores it (Q.recordChecks.pieceAsStored), uncounted. That drops any `block` field: format 2 links a block
  // through its grid's cells, never on a piece, so one there is stray, and the view would pass it on to every reader as a
  // link. A piece already so is the object the repair made.
  function storedPiece(piece, repairs) {
    return Q.recordChecks.pieceAsStored(Q.recordChecks.repairPiece(piece, repairs));
  }

  // The loose pieces of the centre and of the grids' cells, as the file holds them.
  function loosePiecesOf(layout) {
    const centre = recordOf(recordOf(layout).centre);
    const cellPieces = recordsOf(centre.grids).flatMap((grid) => recordsOf(grid.cells).flatMap((cell) => listOf(cell.pieces)));
    return [...listOf(centre.pieces), ...cellPieces];
  }

  // Rows 1 and 2 through v1's repairs, counted as v1 counts them, or null when v1 cannot read an id of a loose piece
  // (centre or cell), a shape or a fabric, which refuses the file as v1 refuses one.
  function readLibrary(raw, libraryShapes, repairs) {
    const pieces = loosePiecesOf(raw.layout), shapes = shapesToRead(libraryShapes, repairs);
    if (!Q.recordChecks.isReadableLibrary(pieces, shapes, raw.fabrics)) return null;
    const library = Q.recordChecks.repairLibrary(pieces, shapes, raw.fabrics, repairs);
    return { shapes: library.shapes, fabrics: library.fabrics.map(Q.recordChecks.repairFabric) };
  }

  // ---------------------------------------------------------------- rows 3 and 4: definitions
  // Row 3: a part v1 cannot read as a piece, or whose id names a prototype or repeats, or whose shape the library does
  // not hold, is dropped on its own and counted against its block; the others are repaired as v1 repairs a piece.
  function readParts(definition, shapeIds, repairs) {
    const ids = new Set(), parts = [], given = listOf(definition.parts);
    for (const part of given) {
      if (!Q.recordChecks.isReadablePiece(part) || ids.has(part.id) || !shapeIds.has(part.shapeId)) continue;
      ids.add(part.id);
      parts.push(storedPiece(part, repairs));
    }
    const removed = given.length - parts.length;
    if (removed) countByName(repairs, 'blockPiecesRemoved', removed, { name: blockNameOf(definition), pieces: removed });
    return { ...fieldsOf(definition, Q.recordChecks.recordFields.definition), parts };
  }

  // A definition's side, read through Number(): one that can be cut (Q.recordChecks.isCuttable) and at most LIMITS.side, else
  // null. A thinner side lays its parts on a block of no size.
  function sideOf(value) {
    const side = Number(value);
    return Q.recordChecks.isCuttable(side) && side <= Q.blockMath.LIMITS.side ? side : null;
  }

  // Row 4: v1's rules for a definition, its sides read through Number(): its own id, a block name, both sides and 1 to
  // LIMITS.parts parts. The first definition kept takes its id, as in v1. A definition dropped is not counted here: its
  // grids are, at row 7.
  function readDefinitions(definitions) {
    const kept = new Map();
    for (const definition of definitions) {
      if (!isPlainObject(definition) || !isOwnId(definition.id) || kept.has(definition.id) || !Q.blockMath.isBlockName(definition.name)) continue;
      const width = sideOf(definition.width), height = sideOf(definition.height), count = definition.parts.length;
      if (width && height && count >= 1 && count <= Q.blockMath.LIMITS.parts) kept.set(definition.id, { ...definition, width, height });
    }
    return [...kept.values()];
  }

  // ---------------------------------------------------------------- rows 5 and 6: borders and centre
  // Row 5: a border is kept when its width reads as a number that can be cut (Q.recordChecks.isCuttable), then the first
  // MAX_BORDERS, the outer ones dropped. Its fabric is an id or none.
  function readBorders(given, repairs) {
    function isBorder(border) {
      if (!isPlainObject(border) || !Q.recordChecks.isCuttable(Number(border.width))) return false;
      if (!hasOwn(border, 'endWidth')) return true;
      const endWidth = Number(border.endWidth);
      return Q.recordChecks.isCuttable(endWidth) && (border.mitred !== true || endWidth === Number(border.width));
    }
    const borders = listOf(given).filter(isBorder).slice(0, Q.layout.MAX_BORDERS)
      .map((border) => ({
        width: Number(border.width),
        ...(hasOwn(border, 'endWidth') && Number(border.endWidth) !== Number(border.width) ? { endWidth: Number(border.endWidth) } : {}),
        ...(hasOwn(border, 'pattern') ? { pattern: fieldsOf(recordOf(border.pattern), ['style', 'direction']) } : {}),
        fabric: fabricOr(border.fabric),
        ...(border.mitred === true ? { mitred: true } : {}),
        ...(border.diagonalJoin === true ? { diagonalJoin: true } : {}),
        own: recordOf(border.own),
      }));
    repairs.bordersRemoved += listOf(given).length - borders.length;
    return borders;
  }

  // A damaged repeat must never silently turn into four plain strips. Check
  // dimensions and the cumulative slot budget before generating any patches.
  function checkPatterns({ centre, borders }) {
    let { width, height } = centre, count = 0;
    for (const border of borders) {
      if (border.pattern) {
        const plan = Q.borderPattern.describe(width, height, border.width, border.pattern);
        if (!plan.ok || border.mitred || border.diagonalJoin || border.endWidth)
          return 'A pieced border does not fit this quilt. Check the saved border and centre dimensions.';
        count += plan.count;
        if (count > Q.layout.MAX_LAID_PIECES) return TOO_MANY;
      }
      ({ width, height } = Q.layout.quiltSize({ centre: { width, height }, borders: [border] }));
    }
    return null;
  }

  // Row 6: the centre's sides read as v1 reads a quilt's (one that cannot be cut is the default quilt's, uncounted), and
  // the whole quilt's side kept to MAX_STORED_SIDE. The centre is reduced first, counted as v1 counts a side; outer
  // borders go only when they leave it no room. Its loose pieces are repaired as v1 repairs a piece.
  function readCentre(centre, given, repairs) {
    let borders = given;
    const room = (axis) => Q.geo.round(Q.recordChecks.MAX_STORED_SIDE - 2 * Q.layout.bordersWidth(borders, axis));
    while (borders.length && (room('x') <= 0 || room('y') <= 0)) {
      borders = borders.slice(0, -1);
      repairs.bordersRemoved += 1;
    }
    const fallback = Q.recordChecks.defaultQuilt();
    const sideIn = (key) => {
      const side = Q.recordChecks.cuttableOr(centre[key], fallback[key]);
      const limit = room(key === 'height' ? 'y' : 'x');
      if (side <= limit) return side;
      repairs.sidesReduced += 1;
      return limit;
    };
    const pieces = listOf(centre.pieces).map((piece) => storedPiece(piece, repairs));
    return { centre: { width: sideIn('width'), height: sideIn('height'), pieces, grids: listOf(centre.grids) }, borders };
  }

  // ---------------------------------------------------------------- rows 7 to 9: grids
  // Grids are read against the definitions kept at row 4, and named by the file's own when they are removed.
  function gridContext(blocks, definitions, repairs) {
    const kept = new Map(definitions.map((definition) => [definition.id, definition]));
    const names = new Map();
    for (const definition of recordsOf(listOf(blocks).slice(0, Q.blockMath.LIMITS.definitions))) {
      if (!names.has(definition.id) && Q.blockMath.isBlockName(definition.name)) names.set(definition.id, definition.name);
    }
    return {
      repairs,
      definitionOf: (grid) => (hasOwn(grid, 'block') ? kept.get(grid.block) : null),
      nameOf: (grid) => (hasOwn(grid, 'block') && names.has(grid.block) ? names.get(grid.block) : null),
    };
  }

  const holdsSomething = (cell) => isPlainObject(cell) && CELL_KINDS.some((kind) => hasOwn(cell, kind));

  // A grid removed, counted by its block's name with the blocks its cells hold.
  function countGridRemoved(context, grid) {
    const blocks = isPlainObject(grid) ? listOf(grid.cells).filter(holdsSomething).length : 0;
    countByName(context.repairs, 'blockGridsRemoved', 1, { name: isPlainObject(grid) ? context.nameOf(grid) : null, grids: 1, blocks });
  }

  function coordinateOf(value) {
    const n = Q.recordChecks.finiteOr(value, 0);
    return isCoordinate(n) ? n : 0;
  }

  function blockCountOf(value) {
    const n = Number(value);
    return Number.isInteger(n) && n >= 1 && n <= Q.blockMath.MAX_BLOCKS ? n : 1;
  }

  const isSquare = (definition) => Math.abs(definition.width - definition.height) <= Q.blockMath.NEAR;

  function arrangementOf(grid, definition) {
    if (!definition) return PIECED;
    const { arrangement } = grid;
    if (!BLOCK_ARRANGEMENTS.includes(arrangement)) return STRAIGHT;
    return arrangement === ON_POINT && !isSquare(definition) ? STRAIGHT : arrangement;
  }

  // A sashing is kept when its width can be cut and is no wider than a quilt's longest side.
  function sashingOf(sashing) {
    if (!isPlainObject(sashing)) return null;
    const width = Number(sashing.width);
    if (!Q.recordChecks.isCuttable(width) || width > Q.recordChecks.MAX_STORED_SIDE) return null;
    const { fabric, cornerstones, cornerFabric, own } = sashing;
    return { ...fieldsOf(sashing, SASHING_FIELDS), width, fabric: fabricOr(fabric), cornerstones: cornerstones === true, cornerFabric: fabricOr(cornerFabric), own: recordOf(own) };
  }

  function trianglesOf(triangles) {
    return isPlainObject(triangles) ? { ...fieldsOf(triangles, TRIANGLES_FIELDS), fabric: fabricOr(triangles.fabric), own: recordOf(triangles.own) } : null;
  }

  // A pieced grid's cell side, read as a definition's side is.
  const cellSidesOf = (grid) => ({ cellWidth: sideOf(grid.cellWidth), cellHeight: sideOf(grid.cellHeight) });

  // Row 7: a grid's fields, each that cannot be used taking its default. A block grid's cell is its block's size, so a
  // cell size it holds goes, and a later reader never takes it up. A pieced grid lays no plain block, so it has no plain
  // blocks' fabric.
  function readGridFields(grid, definition, id) {
    const arrangement = arrangementOf(grid, definition), isOnPoint = arrangement === ON_POINT;
    const { cellWidth, cellHeight, span, ...fields } = fieldsOf(grid, GRID_FIELDS);
    const read = {
      ...fields,
      ...(definition ? {} : cellSidesOf(grid)),
      id,
      left: coordinateOf(grid.left),
      top: coordinateOf(grid.top),
      arrangement,
      across: blockCountOf(grid.across),
      down: blockCountOf(grid.down),
      plainFabric: definition ? fabricOr(grid.plainFabric) : null,
      triangles: isOnPoint ? trianglesOf(grid.triangles) : null,
      sashing: isOnPoint ? null : sashingOf(grid.sashing),
    };
    if (span && Q.laying.spanFits({ ...read, span })) {
      const { index, across, down } = span;
      read.span = { index, across, down };
    }
    return read;
  }

  // A block grid naming a definition kept at row 4, or a pieced grid with both cell sides.
  function isUsableGrid(grid, definition) {
    if (!isPlainObject(grid)) return false;
    if (hasOwn(grid, 'block')) return Boolean(definition);
    const { cellWidth, cellHeight } = cellSidesOf(grid);
    return Boolean(cellWidth && cellHeight);
  }

  // Row 7: at most MAX_GRIDS usable grids; any other is removed, counted by name. A missing or repeated id, or the
  // view's name for the centre, is replaced, uncounted.
  function readGrids(given, context) {
    const taken = new Set(recordsOf(given).map((grid) => grid.id).filter(isOwnId)), used = new Set(), grids = [];
    for (const grid of given) {
      const definition = isPlainObject(grid) ? context.definitionOf(grid) : null;
      if (!isUsableGrid(grid, definition) || grids.length === Q.layout.MAX_GRIDS) {
        countGridRemoved(context, grid);
        continue;
      }
      let id = grid.id;
      if (!isOwnId(id) || id === Q.layout.CENTRE || used.has(id)) {
        do id = Q.recordChecks.uid(GRID_ID_PREFIX); while (taken.has(id) || used.has(id));
      }
      used.add(id);
      grids.push(readGridFields(grid, definition, id));
    }
    return grids;
  }

  function cellSizeOf(grid, definition) {
    return definition ? { w: definition.width, h: definition.height } : { w: grid.cellWidth, h: grid.cellHeight };
  }

  // A slot's own entry, or a plain block: its own fabric an id or null (No fabric yet), else removed so its node's
  // fabric shows; a print placement repaired as v1 repairs a piece's, and one that is not an object removed, as the
  // fabric is, so the slot has none of its own (a print placement is an object).
  function slotEntry(entry) {
    const { fabricId, fill, ...fields } = fieldsOf(entry, SLOT_FIELDS);
    const isOwnFabric = hasOwn(entry, 'fabricId') && (fabricId === null || isOwnId(fabricId));
    return { ...fields, ...(isOwnFabric ? { fabricId } : {}), ...(isPlainObject(fill) ? { fill: Q.recordChecks.repairFill(fill) } : {}) };
  }

  // Each kind of cell as it fits its grid, else null.
  const CELL_READERS = {
    copy(cell, grid, definition) {
      const { copy } = cell, rotation = isPlainObject(copy) ? Number(copy.rotation) : NaN;
      if (!definition || !Number.isFinite(rotation) || Q.blockMath.coveringTurn(grid.arrangement, definition, rotation) === null) return null;
      return { ...fieldsOf(cell, CELL_FIELDS.copy), copy: { ...fieldsOf(copy, TURN_FIELDS), rotation, flipX: flipOf(copy.flipX), flipY: flipOf(copy.flipY) }, ids: recordOf(cell.ids) };
    },
    plain(cell, grid, definition) {
      if (!definition || grid.arrangement === ON_POINT || !isPlainObject(cell.plain)) return null;
      return { ...fieldsOf(cell, CELL_FIELDS.plain), plain: slotEntry(cell.plain) };
    },
    pieces(cell, grid, definition, repairs) {
      if (!Array.isArray(cell.pieces)) return null;
      return { ...fieldsOf(cell, CELL_FIELDS.pieces), pieces: cell.pieces.map((piece) => storedPiece(piece, repairs)) };
    },
  };

  // An empty cell is {}: a field it holds would be read as a kind's by a later reader (a copy's ids).
  function readCell(cell, grid, definition, repairs) {
    if (!isPlainObject(cell)) return null;
    const kinds = CELL_KINDS.filter((kind) => hasOwn(cell, kind));
    if (!kinds.length) return {};
    return kinds.length === 1 ? CELL_READERS[kinds[0]](cell, grid, definition, repairs) : null;
  }

  // Row 8: as many cells as the grid's places, in laying order: a missing one empty, an extra one dropped, and one that
  // does not fit its grid emptied. Those that held a copy are counted as blocks removed.
  function readCells(grid, definition, repairs) {
    const { w, h } = cellSizeOf(grid, definition), count = Q.laying.cellPlaces(grid, w, h).length;
    const given = listOf(grid.cells), cells = [];
    const heldCopy = (cell) => isPlainObject(cell) && hasOwn(cell, 'copy');
    for (let i = 0; i < count; i++) {
      const read = i < given.length ? readCell(given[i], grid, definition, repairs) : {};
      if (!read && heldCopy(given[i])) repairs.blocksRemoved += 1;
      cells.push(read || {});
    }
    repairs.blocksRemoved += given.slice(count).filter(heldCopy).length;
    return cells;
  }

  // The box a grid's cells, sashing and triangles lie in, from its counts and sizes.
  function gridBox(grid, { w, h }) {
    const { left, top, across, down } = grid;
    if (grid.arrangement === ON_POINT) return { left, top, w: across * w * Math.SQRT2, h: down * w * Math.SQRT2 };
    const gap = grid.sashing ? grid.sashing.width : 0;
    return { left, top, w: across * w + (across - 1) * gap, h: down * h + (down - 1) * gap };
  }

  // How far past its cell's box a piece of the grid may lie: a part's distance from its block's centre, turned any
  // way, or a cell piece's distance from its cell's corner, plus REACH_SLACK.
  function reachOf(grid, definition, { w, h }) {
    let reach = 0;
    for (const part of definition ? definition.parts : []) reach = Math.max(reach, Math.hypot(part.x - w / 2, part.y - h / 2));
    for (const cell of grid.cells) {
      for (const piece of listOf(cell.pieces)) reach = Math.max(reach, Math.abs(piece.x), Math.abs(piece.y));
    }
    return reach + REACH_SLACK;
  }

  function isBoxInRange({ left, top, w, h }, reach) {
    return isCoordinate(left - reach) && isCoordinate(top - reach) && isCoordinate(left + w + reach) && isCoordinate(top + h + reach);
  }

  // The places of every piece the grid lays: its copies' parts, its cells' pieces, its plain blocks, triangles and
  // sashing.
  function laidPlaces(grid, definition) {
    const { w, h } = cellSizeOf(grid, definition), places = Q.laying.cellPlaces(grid, w, h);
    const ofCell = (place) => {
      const cell = grid.cells[place.index];
      if (hasOwn(cell, 'copy')) {
        const placement = Q.laying.copyPose(definition, place, cell);
        return definition.parts.map((part) => Q.blockMath.lay(definition, part, placement));
      }
      return listOf(cell.pieces).map((piece) => ({ x: place.left + piece.x, y: place.top + piece.y }));
    };
    return [
      ...places.flatMap(ofCell),
      ...Q.laying.plainBlocks(grid, places).map((laid) => laid.pose),
      ...Q.laying.triangles(grid, w * Math.SQRT2).map((laid) => laid.pose),
      ...Q.laying.sashing(grid, w, h).map((laid) => laid.pose),
    ];
  }

  const outOfRange = (grid, definition) => laidPlaces(grid, definition).filter((at) => !isCoordinate(at.x) || !isCoordinate(at.y)).length;

  // Row 9: a grid laying a piece past Q.geo.MAX_COORDINATE is moved to 0,0, and those pieces are counted as v1 counts a
  // piece put back. One that still lays a piece out of range there is removed, counted as row 7 counts a grid. The
  // pieces are laid one by one only when the grid's box, widened by their reach, leaves the range. Null when removed.
  function placeGrid(grid, definition, context) {
    const size = cellSizeOf(grid, definition);
    if (isBoxInRange(gridBox(grid, size), reachOf(grid, definition, size))) return grid;
    const outside = outOfRange(grid, definition);
    if (!outside) return grid;
    const moved = { ...grid, left: 0, top: 0 };
    if (outOfRange(moved, definition)) {
      countGridRemoved(context, grid);
      return null;
    }
    context.repairs.piecesPutBack += outside;
    return moved;
  }

  // ---------------------------------------------------------------- rows 10 and 11: ids and own
  // Every id a piece, part, plain block or slot of the tree holds, so a made id is never one of them.
  function idsHeld(centre, borders) {
    const held = new Set();
    const hold = (id) => {
      if (isOwnId(id)) held.add(id);
    };
    const valuesOf = (map) => Object.keys(map).filter((key) => !isPrototypeName(key)).map((key) => map[key]);
    const holdOwn = (own) => valuesOf(own).filter(isPlainObject).forEach((entry) => hold(entry.id));
    centre.pieces.forEach((piece) => hold(piece.id));
    for (const grid of centre.grids) {
      for (const cell of grid.cells) {
        if (hasOwn(cell, 'copy')) valuesOf(cell.ids).forEach(hold);
        if (hasOwn(cell, 'plain')) hold(cell.plain.id);
        listOf(cell.pieces).forEach((piece) => hold(piece.id));
      }
      if (grid.triangles) holdOwn(grid.triangles.own);
      if (grid.sashing) holdOwn(grid.sashing.own);
    }
    borders.forEach((border) => holdOwn(border.own));
    return held;
  }

  // Hands out each id once, in the order asked: one already handed out, or none, is replaced by a new id the tree does
  // not hold. `claimed` lists them as handed out.
  function idClaimer(held) {
    const claimed = [], given = new Set();
    const claim = (id) => {
      let kept = id;
      if (!isOwnId(kept) || given.has(kept)) {
        do kept = Q.recordChecks.uid(PIECE_ID_PREFIX); while (held.has(kept) || given.has(kept));
      }
      given.add(kept);
      claimed.push(kept);
      return kept;
    };
    return { claim, claimed };
  }

  const withId = (entry, id) => (entry.id === id ? entry : { ...entry, id });

  // Row 11: own keeps only the keys that name its node's slots, each entry cleaned as slotEntry cleans it; uncounted.
  function ownOfSlots(own, keys) {
    const kept = {};
    for (const key of keys) {
      if (hasOwn(own, key) && isPlainObject(own[key])) kept[key] = slotEntry(own[key]);
    }
    return kept;
  }

  // Row 10 for a slot node, row 11 first: every slot's entry holds an id, in slot order, so the tree opens again as it
  // was written.
  function ownWithIds(own, keys, claim) {
    const kept = ownOfSlots(own, keys);
    return Object.fromEntries(keys.map((key) => [key, withId(kept[key] || {}, claim(kept[key] && kept[key].id))]));
  }

  // Row 10 for a cell: a copy's ids rebuilt in its definition's part order, so a key naming no part goes.
  function cellWithIds(cell, definition, claim) {
    if (hasOwn(cell, 'copy')) {
      const ids = {};
      for (const part of definition.parts) ids[part.id] = claim(hasOwn(cell.ids, part.id) ? cell.ids[part.id] : null);
      return { ...cell, ids };
    }
    if (hasOwn(cell, 'plain')) return { ...cell, plain: withId(cell.plain, claim(cell.plain.id)) };
    if (hasOwn(cell, 'pieces')) return { ...cell, pieces: cell.pieces.map((piece) => withId(piece, claim(piece.id))) };
    return cell;
  }

  function gridWithIds(grid, context, claim) {
    const definition = context.definitionOf(grid);
    const { w, h } = cellSizeOf(grid, definition);
    const cells = grid.cells.map((cell) => cellWithIds(cell, cell.block ? context.definitionOf(cell) : definition, claim));
    const triangles = grid.triangles && { ...grid.triangles, own: ownWithIds(grid.triangles.own, Q.laying.triangles(grid, w * Math.SQRT2).map(keyOf), claim) };
    const sashing = grid.sashing && { ...grid.sashing, own: ownWithIds(grid.sashing.own, Q.laying.sashing(grid, w, h).map(keyOf), claim) };
    return { ...grid, cells, triangles, sashing };
  }

  // Row 10: every laid piece's id unique across the quilt, in tree order: the loose pieces, then each grid's cells,
  // setting triangles and sashing, then the borders. The first holder keeps a repeated id; a repeated or missing one is
  // made. Uncounted, as v1 gives a repeated piece id a new one without telling. `ids` lists every id in that order.
  function withUniqueIds(centre, borders, context) {
    const { claim, claimed } = idClaimer(idsHeld(centre, borders));
    const pieces = centre.pieces.map((piece) => withId(piece, claim(piece.id)));
    const grids = centre.grids.map((grid) => gridWithIds(grid, context, claim));
    const borderKeys = borders.map(() => []);
    Q.laying.borderStrips({ centre, borders }).forEach((strip) => borderKeys[strip.border].push(strip.key));
    const bordersWithIds = borders.map((border, i) => ({ ...border, own: ownWithIds(border.own, borderKeys[i], claim) }));
    return { centre: { ...centre, pieces, grids }, borders: bordersWithIds, ids: claimed };
  }

  // ---------------------------------------------------------------- rows 12 and 13: order and unused definitions
  // Row 12: each piece id once, in the file's order; unknown and repeated ones dropped, missing ones appended in tree
  // order. Uncounted.
  function readOrder(given, ids) {
    const known = new Set(ids), placed = new Set(), order = [];
    const place = (id) => {
      if (!known.has(id) || placed.has(id)) return;
      placed.add(id);
      order.push(id);
    };
    listOf(given).forEach(place);
    ids.forEach(place);
    return order;
  }

  // Row 13: a definition no grid names is dropped, uncounted.
  function definitionsInUse(definitions, grids) {
    const named = new Set(grids.filter((grid) => hasOwn(grid, 'block')).map((grid) => grid.block));
    return definitions.filter((definition) => named.has(definition.id));
  }

  // ---------------------------------------------------------------- reading a tree
  // The rows in order: { tree, shapes, fabrics }, or null when v1 cannot read an id.
  function readRows(raw, libraryShapes, repairs) {
    const library = readLibrary(raw, libraryShapes, repairs);
    if (!library) return null;
    const { shapes, fabrics } = library;
    const shapeIds = new Set(shapes.map((shape) => shape.id));
    const read = listOf(raw.blocks).slice(0, Q.blockMath.LIMITS.definitions).map((d) => (isPlainObject(d) ? readParts(d, shapeIds, repairs) : d));
    const definitions = readDefinitions(read);
    const layout = recordOf(raw.layout);
    const fitted = readCentre(recordOf(layout.centre), readBorders(layout.borders, repairs), repairs);
    const invalid = checkPatterns(fitted);
    if (invalid) return { error: new Error(invalid) };
    const context = gridContext(raw.blocks, definitions, repairs);
    const grids = readGrids(fitted.centre.grids, context)
      .map((grid) => ({ ...grid, cells: readCells(grid, context.definitionOf(grid), repairs) }))
      .map((grid) => placeGrid(grid, context.definitionOf(grid), context))
      .filter(Boolean);
    // Restore spans before repairing missing slot ids. There are no strips
    // inside a confirmed span, so the reader must not invent ids for them.
    const blocks = definitionsInUse(definitions, grids);
    const joined = Q.mixedGrids.restore({ blocks, layout: { centre: { ...fitted.centre, grids }, borders: fitted.borders } });
    if (grids.some((g) => g.span) && Q.layout.unbackedCount(joined) > Q.layout.MAX_LAID_PIECES)
      return { error: new Error(TOO_MANY) };
    const { centre, borders, ids } = withUniqueIds(joined.layout.centre, fitted.borders, context);
    const tree = { blocks, layout: { centre, borders }, order: readOrder(raw.order, ids) };
    return { tree, shapes, fabrics };
  }

  // A v2 file or stored record read for opening: { ok: true, tree, shapes, fabrics }, or { ok: false, error } when §11.1
  // refuses it or v1 cannot read an id. `raw` holds version, blocks, layout and order, and fabrics: a stored record's
  // are the fabric store's. libraryShapes is the library as stored. Each repair is counted into `repairs`, a copy of
  // Q.recordChecks.NO_REPAIRS; a refused file's counts mean nothing.
  function readTree(raw, libraryShapes, repairs) {
    const file = recordOf(raw);
    const refusal = refusalOf(file, libraryShapes);
    if (refusal) return { ok: false, error: new Error(refusal) };
    const read = readRows(file, libraryShapes, repairs);
    if (read?.error) return { ok: false, error: read.error };
    return read ? { ok: true, ...read } : { ok: false, error: new Error(Q.recordChecks.UNREADABLE_ID) };
  }

  Q.layoutChecks = {
    readTree,
    // The fields the open keeps on each record of the tree these checks read: the ones the format names for it.
    recordFields: Object.freeze({
      grid: GRID_FIELDS,
      copyCell: CELL_FIELDS.copy,
      plainCell: CELL_FIELDS.plain,
      piecesCell: CELL_FIELDS.pieces,
      copy: TURN_FIELDS,
      sashing: SASHING_FIELDS,
      triangles: TRIANGLES_FIELDS,
      border: BORDER_FIELDS,
      slotEntry: SLOT_FIELDS,
    }),
  };
})((globalThis.Q = globalThis.Q || {}));
