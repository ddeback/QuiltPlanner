/* The v1 upgrade: a quilt saved in file format 1 as the stored tree of format 2 (design §12). Its pieces become loose
 * pieces of the centre, its shapes typed or drawn, and the linked blocks v0.7.0 wrote become block grids (§12.3), read
 * once from where their links say they lie. What v0.7.0 laid round a grid is adopted only where v2 lays it exactly.
 * Nothing moves further than Q.blocks.NEAR and no fabric changes. */
(function (Q) {
  'use strict';

  const DRAWN = 'custom';

  // As close, by distance, as a built corner must come to the stored one for the shape still to be its type.
  const SAME_CORNER = 0.001;
  const isPair = (point) => Array.isArray(point) && point.length === 2 && typeof point[0] === 'number' && typeof point[1] === 'number';

  // The shape's cleaned sizes when they build its stored points corner for corner (the same count, order and starting
  // corner), else null: an edited outline is not its type any more. Null too for a shape this cannot read, never a throw.
  function matchingParams(shape) {
    const { type, params, points } = shape || {};
    // The spread reads a hole in a sparse array as undefined, which every would skip.
    if (!Q.geo.isPlainObject(params) || !Array.isArray(points) || ![...points].every(isPair)) return null;
    const sizes = Q.geo.shapeParams(type, params);
    if (!sizes) return null;
    const drawn = Q.geo.buildShape(type, sizes);
    const same = drawn.length === points.length && drawn.every(([x, y], i) => Math.hypot(x - points[i][0], y - points[i][1]) <= SAME_CORNER);
    return same ? sizes : null;
  }

  // A library shape as format 2 holds it (§12.1 step 5): one whose stored outline its type and sizes build stays typed,
  // with its cleaned sizes and the outline they build; any other is drawn from the points it holds, as v1 drew it.
  function upgradedShape(shape) {
    if (shape.type === DRAWN) return shape;
    const sizes = matchingParams(shape);
    if (sizes) return { ...shape, params: sizes, points: Q.geo.buildShape(shape.type, sizes) };
    return { ...shape, type: DRAWN, params: null };
  }

  // A piece without its link to a block. A piece with no link is kept as the same object: one rebuilt key by key
  // holds its fields outside the object, which makes the store's snapshot of 57,600 pieces a third slower to write.
  const unlinked = (piece) => {
    if (!Object.prototype.hasOwnProperty.call(piece, 'block')) return piece;
    const { block, ...rest } = piece;
    return rest;
  };

  // ---------------------------------------------------------------- linked blocks written by v0.7.0 (§12.3)
  const STRAIGHT = 'straight', TURNED = 'turned', ALTERNATE = 'alternate', ON_POINT = 'onPoint';
  // v0.7.0's Turned pattern: a copy's turn by its row and column, each counted from 0, even or odd. Kept here, not read
  // from Q.blocks' own copy for Repeat: it reads what v0.7.0 wrote, so a later change to Repeat must not reach it.
  const TURNED_TURNS = [[0, 90], [270, 180]];
  // The upgrade makes the tree's only grids, so it numbers them in the order it makes them.
  const GRID_ID_PREFIX = 'grd_';
  // Cells that touch at an edge or a corner (step 3): on rows the eight round a cell; on point, where row and col count
  // half steps, the four that share an edge and the four whose corners meet.
  const TOUCHING_ON_ROWS = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
  const TOUCHING_ON_POINT = [[-1, -1], [1, -1], [-1, 1], [1, 1], [-2, 0], [2, 0], [0, -2], [0, 2]];
  // The fields of a loose piece its slot entry and the view keep (§7.5). A piece holding any other stays loose, so
  // adopting a piece loses nothing it holds.
  const SLOT_PIECE_FIELDS = new Set(['id', 'shapeId', 'x', 'y', 'rotation', 'flipX', 'flipY', 'scale', 'fabricId', 'fill']);
  // The side of a square bucket of placeFinder: over twice NEAR, so the places within NEAR of a point lie in at most
  // four buckets.
  const BUCKET_SIDE = 0.05;

  const byRank = (a, b) => a.rank - b.rank;
  const isNearMultiple = (angle, step) => {
    const rest = ((angle % step) + step) % step;
    return Math.min(rest, step - rest) <= Q.blocks.NEAR_ANGLE;
  };
  const isNearAngle = (a, b) => isNearMultiple(a - b, 360);

  // The things lying within NEAR of a point on both axes, each placed at its x and y. Found by square buckets, so a
  // quilt of 6,400 blocks is searched in linear time.
  function placeFinder(things) {
    const buckets = new Map(), keyOf = (i, j) => i + ',' + j, bucketOf = (v) => Math.floor(v / BUCKET_SIDE);
    for (const thing of things) {
      const key = keyOf(bucketOf(thing.x), bucketOf(thing.y)), bucket = buckets.get(key);
      if (bucket) bucket.push(thing);
      else buckets.set(key, [thing]);
    }
    return (x, y) => {
      const near = Q.blocks.NEAR, found = [];
      for (let i = bucketOf(x - near); i <= bucketOf(x + near); i++) {
        for (let j = bucketOf(y - near); j <= bucketOf(y + near); j++) {
          for (const thing of buckets.get(keyOf(i, j)) || []) {
            if (Math.abs(thing.x - x) <= near && Math.abs(thing.y - y) <= near) found.push(thing);
          }
        }
      }
      return found;
    };
  }

  // Every placed block of the quilt, in the order its first piece is drawn, with the placement its first part's piece
  // gives: { definition, pieces (in part order), rank, x, y (its centre), rotation, flipX, flipY }. v1's repairs leave
  // every placed block whole and intact; a group that is not is no block, and its pieces stay as they lie.
  function placedBlocksOf(quilt, pieces) {
    const holder = { blocks: Array.isArray(quilt.blocks) ? quilt.blocks : [], pieces }, blocks = [];
    for (const { definition, pieces: parts } of Q.blocks.placedBlocks(holder).values()) {
      if (!Q.blocks.isIntact(definition, parts)) continue;
      blocks.push({ definition, pieces: parts, rank: blocks.length, ...Q.blocks.placementOf(definition, definition.parts[0], parts[0]) });
    }
    return blocks;
  }

  // ---- step 1: fabrics
  const printOf = (fill) => JSON.stringify(Object.entries(fill || {}).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  // The same fabric and print placement, a missing fabric being none and a missing print placement an empty one.
  const looksAlike = (a, b) => (a.fabricId ?? null) === (b.fabricId ?? null) && (a.fill === b.fill || printOf(a.fill) === printOf(b.fill));

  // The definition with each part in the fabric and print placement of its piece in a block of it, as v1 makes a
  // definition (Q.blocks.definitionFrom).
  function definitionIn(definition, pieces) {
    const parts = definition.parts.map(({ fabricId, fill, ...part }, i) => {
      const piece = pieces[i];
      return { ...part, fabricId: piece.fabricId ?? null, ...(piece.fill ? { fill: piece.fill } : {}) };
    });
    return { ...definition, parts };
  }

  // Step 1: each part takes the fabric and print placement of its definition's first block drawn, and a later block
  // whose pieces differ from that one's is freed. { definitions: each by its id, as a grid lays it; kept; freed }
  function partFabrics(blocks) {
    const firsts = new Map(), kept = [], freed = [];
    for (const block of blocks) {
      const first = firsts.get(block.definition);
      if (!first) firsts.set(block.definition, block);
      const isAlike = !first || block.pieces.every((piece, i) => looksAlike(piece, first.pieces[i]));
      (isAlike ? kept : freed).push(block);
    }
    const definitions = new Map([...firsts.values()].map((first) => [first.definition.id, definitionIn(first.definition, first.pieces)]));
    return { definitions, kept, freed };
  }

  // ---- step 4: what v0.7.0 laid round a grid
  const hasPrint = (fill) => Q.geo.isPlainObject(fill) && Object.keys(fill).length > 0;
  const isAdoptable = (piece) =>
    !piece.block && Object.keys(piece).every((key) => SLOT_PIECE_FIELDS.has(key)) && (piece.fill == null || Q.geo.isPlainObject(piece.fill));

  // The loose pieces a grid may adopt, found by place, ranked in drawing order; `taken` holds those adopted so far.
  function loosePieces(pieces, library) {
    const candidates = pieces.filter(isAdoptable);
    return {
      find: placeFinder(candidates),
      rank: new Map(candidates.map((piece, i) => [piece, i])),
      taken: new Set(),
      library: new Map(library.map((shape) => [shape.id, shape])),
    };
  }

  // Whether the piece lies exactly as v2 lays this slot: the same outline, corner for corner, at the same place and
  // turn within NEAR, unmirrored and unscaled as every laid piece is.
  function liesAsLaid(piece, laid, library) {
    const { pose } = laid, shape = library.get(piece.shapeId), near = Q.blocks.NEAR;
    if (!shape || !Array.isArray(shape.points)) return false;
    if (piece.flipX !== pose.flipX || piece.flipY !== pose.flipY || piece.scale !== pose.scale || !isNearAngle(piece.rotation, pose.rotation)) return false;
    const drawn = Q.geo.pieceWorldPoints(piece, shape), laidPoints = Q.geo.pieceWorldPoints(pose, Q.layout.layoutShapeOf(laid.shape));
    return drawn.length === laidPoints.length && drawn.every(([x, y], i) => Math.abs(x - laidPoints[i][0]) <= near && Math.abs(y - laidPoints[i][1]) <= near);
  }

  // The first loose piece drawn, not taken nor in `claimed`, that lies as the slot is laid; undefined when none does.
  function pieceLaidAs(loose, laid, claimed) {
    let found;
    for (const piece of loose.find(laid.pose.x, laid.pose.y)) {
      if (loose.taken.has(piece) || claimed.has(piece) || !liesAsLaid(piece, laid, loose.library)) continue;
      if (!found || loose.rank.get(piece) < loose.rank.get(found)) found = piece;
    }
    return found;
  }

  // A different piece for each slot, in their order, or null when a slot has none: all of them, or none.
  function piecesLaidAs(loose, laids) {
    const claimed = new Set();
    for (const laid of laids) {
      const piece = pieceLaidAs(loose, laid, claimed);
      if (!piece) return null;
      claimed.add(piece);
    }
    return [...claimed];
  }

  // Whether a loose piece lies as the plain block a w × h cell centred at x, y would take.
  function plainLiesAt(loose, { width: w, height: h }, x, y) {
    if (!loose.find(x, y).length) return false;
    const [laid] = Q.laying.plainBlocks({ cells: [{ plain: {} }] }, [{ index: 0, left: x - w / 2, top: y - h / 2, w, h }]);
    return Boolean(pieceLaidAs(loose, laid, new Set()));
  }

  // An adopted piece as its slot holds it: its id and fabric, and its print placement when it has one.
  const slotEntryOf = (piece) => ({ id: piece.id, fabricId: piece.fabricId ?? null, ...(hasPrint(piece.fill) ? { fill: piece.fill } : {}) });
  const ownOf = (laids, pieces) => Object.fromEntries(laids.map((laid, i) => [laid.key, slotEntryOf(pieces[i])]));

  // ---- steps 2 and 3: lattices
  // On a lattice whose step is not over twice NEAR, a block lies within NEAR of the next cell's centre too, so cells
  // cannot tell blocks apart. v0.7.0 never laid one: each block on it is a lattice of its own.
  const isLattice = (...steps) => steps.every((step) => step > 2 * Q.blocks.NEAR);

  // The cells on rows `gap` apart from ref's, measured from ref so no error adds up, that reach ref's through cells
  // touching at an edge or a corner. A cell is reached when free blocks lie on it (centre within NEAR, in drawing order)
  // or a loose piece lies as its plain block. [{ col, row, blocks }]
  function rowsComponent(ref, gap, isFree, findBlock, loose) {
    const { definition } = ref, stepX = definition.width + gap, stepY = definition.height + gap;
    const xOf = (col) => ref.x + col * stepX, yOf = (row) => ref.y + row * stepY;
    return component(isLattice(stepX, stepY) ? TOUCHING_ON_ROWS : [], isFree, (col, row) => findBlock(xOf(col), yOf(row)),
      (col, row) => plainLiesAt(loose, definition, xOf(col), yOf(row)));
  }

  // The cells on onPointLaying's lattice that reach ref's, at half steps from it; a plain block takes no cell on point.
  function pointComponent(ref, isFree, findBlock) {
    const halfStep = (ref.definition.width * Math.SQRT2) / 2;
    return component(isLattice(halfStep) ? TOUCHING_ON_POINT : [], isFree,
      (col, row) => findBlock(ref.x + col * halfStep, ref.y + row * halfStep), () => false);
  }

  // The cells reached from (0, 0) through `touching`. A cell holds the free blocks blocksAt finds on it, less those an
  // earlier cell holds, so a block holds one cell and the walk visits at most nine cells for each block or plain block.
  // A cell holding none is reached when isPlain says a loose piece lies as its plain block.
  function component(touching, isFree, blocksAt, isPlain) {
    const cells = [], held = new Set(), seen = new Set(['0,0']), queue = [[0, 0]];
    while (queue.length) {
      const [col, row] = queue.pop(), blocks = blocksAt(col, row).filter((block) => isFree(block) && !held.has(block));
      if (!blocks.length && !isPlain(col, row)) continue;
      for (const block of blocks) held.add(block);
      cells.push({ col, row, blocks: blocks.sort(byRank) });
      for (const [dc, dr] of touching) {
        const key = col + dc + ',' + (row + dr);
        if (!seen.has(key)) {
          seen.add(key);
          queue.push([col + dc, row + dr]);
        }
      }
    }
    return cells;
  }

  const heldCells = (cells) => cells.filter((cell) => cell.blocks.length);
  const holdersOf = (cells) => heldCells(cells).map((cell) => cell.blocks[0]);

  // The least and the greatest of the numbers, read in one pass: a spread into Math.min throws past about 150,000.
  function rangeOf(numbers) {
    let least = Infinity, most = -Infinity;
    for (const number of numbers) {
      least = Math.min(least, number);
      most = Math.max(most, number);
    }
    return { least, most };
  }

  // A group of blocks that may become one grid: { definition, family, gap, ref, cells, sashing, rank }, its rank its
  // first block's. Blocks lying on a cell another holds go to `over` (step 7).
  function groupOf(definition, family, gap, ref, cells, over) {
    for (const cell of cells) for (const block of cell.blocks.slice(1)) over.push(block);
    return { definition, family, gap, ref, cells, sashing: null, rank: rangeOf(holdersOf(cells).map((block) => block.rank)).least };
  }

  const loneGroup = (block) => groupOf(block.definition, block.covering.arrangement, 0, block, [{ col: 0, row: 0, blocks: [block] }], []);

  // The box of a group on rows, from ref's lattice: the bounding cells of its blocks (step 3). A plain block's cell may
  // join blocks into one group, but one past their box is a piece the quilter drew there, not one v0.7.0 laid.
  // { left, top, across, down, colMin, rowMin }
  function rowsFrame({ definition, gap, ref, cells }) {
    const held = heldCells(cells), cols = rangeOf(held.map((cell) => cell.col)), rows = rangeOf(held.map((cell) => cell.row));
    return {
      left: Q.geo.roundWithoutMinusZero(ref.x - definition.width / 2 + cols.least * (definition.width + gap)),
      top: Q.geo.roundWithoutMinusZero(ref.y - definition.height / 2 + rows.least * (definition.height + gap)),
      across: cols.most - cols.least + 1, down: rows.most - rows.least + 1, colMin: cols.least, rowMin: rows.least,
    };
  }

  // Whether a grid of the group in this frame keeps within the caps, read from counts before any of it is laid: its
  // sides within MAX_BLOCKS (§11 step 7 reads a larger count as 1), and its cells with no copy, which the plain blocks
  // it adopts only lessen, within what is left of MAX_LAID_PIECES after `empties`.
  function fitsCaps(group, frame, empties) {
    const { across, down } = frame, copies = heldCells(group.cells).length;
    return across <= Q.borders.MAX_BLOCKS && down <= Q.borders.MAX_BLOCKS && empties + Q.layout.placesCount(across, down, group.family) - copies <= Q.layout.MAX_LAID_PIECES;
  }

  // The gaps v0.7.0's Add sashing may have spread these blocks by: from each block to the next along its row or column,
  // one or two cells on, its distance less the block's side. [{ from, gap }], from the earlier drawn of the two.
  function sashingGaps(blocks, definition) {
    const gaps = [], near = Q.blocks.NEAR;
    const along = (axis, across, side) => {
      const sorted = blocks.slice().sort((a, b) => a[across] - b[across]);
      let line = [];
      const close = () => {
        line.sort((a, b) => a[axis] - b[axis]);
        for (let i = 1; i < line.length; i++) {
          const a = line[i - 1], b = line[i], apart = b[axis] - a[axis], from = a.rank < b.rank ? a : b;
          for (const cellsOn of [1, 2]) {
            const gap = Q.geo.roundWithoutMinusZero(apart / cellsOn - side);
            if (gap > near && gap <= Q.store.MAX_STORED_SIDE) gaps.push({ from, gap });
          }
        }
      };
      for (const block of sorted) {
        if (line.length && block[across] - line[0][across] > near) {
          close();
          line = [];
        }
        line.push(block);
      }
      close();
    };
    along('x', 'y', definition.width);
    along('y', 'x', definition.height);
    return gaps.sort((a, b) => a.from.rank - b.from.rank);
  }

  // The sashing v2 lays for the group's box at its gap, when loose pieces lie as all of it, with or without
  // cornerstones: { cornerstones, laids, pieces }, else null.
  function sashingLaidAs(group, frame, loose) {
    const { definition, gap } = group;
    for (const cornerstones of [false, true]) {
      const laids = Q.laying.sashing({ ...frame, sashing: { width: gap, cornerstones } }, definition.width, definition.height);
      const pieces = piecesLaidAs(loose, laids);
      if (pieces) return { cornerstones, laids, pieces };
    }
    return null;
  }

  // Blocks alone on rows with no gap, spread by sashing: on each gap found, the blocks that reach one another form a
  // group when its grid keeps within the caps and loose pieces lie as all of its sashing, which is then taken.
  // { groups, alone }
  function sashedGroups(alone, definition, loose, over) {
    const free = new Set(alone), findBlock = placeFinder(alone), tried = new Set(), groups = [];
    const triedKey = (block, gap) => block.rank + '|' + gap;
    for (const { from, gap } of sashingGaps(alone, definition)) {
      if (!free.has(from) || tried.has(triedKey(from, gap))) continue;
      const cells = rowsComponent(from, gap, (block) => free.has(block), findBlock, loose);
      const holders = holdersOf(cells);
      const group = holders.length > 1 ? groupOf(definition, STRAIGHT, gap, from, cells, []) : null;
      const frame = group && rowsFrame(group);
      const sashing = group && fitsCaps(group, frame, 0) && sashingLaidAs(group, frame, loose);
      if (!sashing) {
        for (const block of holders) tried.add(triedKey(block, gap));
        continue;
      }
      for (const cell of cells) for (const block of cell.blocks) free.delete(block);
      for (const cell of cells) for (const block of cell.blocks.slice(1)) over.push(block);
      for (const piece of sashing.pieces) loose.taken.add(piece);
      groups.push({ ...group, sashing });
    }
    return { groups, alone: alone.filter((block) => free.has(block)) };
  }

  // Steps 2 and 3 for one definition's blocks that cover a cell on rows: the groups on lattices with no gap, then those
  // spread by sashing among the blocks left alone, then each block still alone.
  function rowsGroups(blocks, definition, loose, over) {
    const free = new Set(blocks), findBlock = placeFinder(blocks), groups = [], alone = [];
    for (const ref of blocks) {
      if (!free.has(ref)) continue;
      const cells = rowsComponent(ref, 0, (block) => free.has(block), findBlock, loose);
      for (const cell of cells) for (const block of cell.blocks) free.delete(block);
      const group = groupOf(definition, STRAIGHT, 0, ref, cells, over);
      if (holdersOf(cells).length > 1) groups.push(group);
      else alone.push(ref);
    }
    const sashed = sashedGroups(alone, definition, loose, over);
    return [...groups, ...sashed.groups, ...sashed.alone.map(loneGroup)];
  }

  function pointGroups(blocks, definition, over) {
    const free = new Set(blocks), findBlock = placeFinder(blocks), groups = [];
    for (const ref of blocks) {
      if (!free.has(ref)) continue;
      const cells = pointComponent(ref, (block) => free.has(block), findBlock);
      for (const cell of cells) for (const block of cell.blocks) free.delete(block);
      groups.push(groupOf(definition, ON_POINT, 0, ref, cells, over));
    }
    return groups;
  }

  // Steps 2 and 3: every definition's blocks in groups, one per lattice they reach one another on, ranked by their first
  // block drawn. A block's turn says the grid it covers a cell of, by §11 step 8's rule as a pasted block's
  // (Q.blocks.coveringGrid). Blocks that cover no cell, or lie on a cell another holds, go to `freed`.
  function blockGroups(blocks, loose, freed) {
    const byDefinition = new Map();
    for (const block of blocks) {
      block.covering = Q.blocks.coveringGrid(block.definition, block.rotation);
      if (!block.covering) freed.push(block);
      else if (byDefinition.has(block.definition)) byDefinition.get(block.definition).push(block);
      else byDefinition.set(block.definition, [block]);
    }
    const groups = [...byDefinition].flatMap(([definition, ofDefinition]) => {
      const onRows = ofDefinition.filter((block) => block.covering.arrangement === STRAIGHT);
      const onPoint = ofDefinition.filter((block) => block.covering.arrangement === ON_POINT);
      return [...rowsGroups(onRows, definition, loose, freed), ...pointGroups(onPoint, definition, freed)];
    });
    return groups.sort(byRank);
  }

  // ---- steps 3 to 6: grids
  // The cell a block's copy is: its covering turn and flips, and its pieces' ids by part.
  const copyCellOf = (block) => ({
    copy: { rotation: block.covering.rotation, flipX: block.flipX, flipY: block.flipY },
    ids: Object.fromEntries(block.definition.parts.map((part, i) => [part.id, block.pieces[i].id])),
  });

  // The box of an on-point group: the cell lattice's first half step across and down, A and B, of the same parity as
  // every block's, so a block at half steps (col, row) from ref lies in cell (col − A, row − B), outer when both are
  // even and inner when both are odd. Of the two that fit, the smaller grid. { left, top, across, down, colMin, rowMin }
  function pointFrame({ definition, ref, cells }) {
    const colMin = rangeOf(cells.map((cell) => cell.col)).least, rowMin = rangeOf(cells.map((cell) => cell.row)).least;
    const countFor = (from, at) => (at - from) % 2 === 0 ? (at - from) / 2 + 1 : (at - from + 3) / 2;
    const frameAt = (col0) => {
      const row0 = (rowMin - col0) % 2 === 0 ? rowMin : rowMin - 1;
      const across = rangeOf(cells.map((cell) => countFor(col0, cell.col))).most;
      const down = rangeOf(cells.map((cell) => countFor(row0, cell.row))).most;
      return { col0, row0, across, down };
    };
    const [first, second] = [frameAt(colMin), frameAt(colMin - 1)];
    const { col0, row0, across, down } = second.across * second.down < first.across * first.down ? second : first;
    const halfStep = (definition.width * Math.SQRT2) / 2;
    return { left: Q.geo.roundWithoutMinusZero(ref.x + (col0 - 1) * halfStep), top: Q.geo.roundWithoutMinusZero(ref.y + (row0 - 1) * halfStep), across, down, colMin: col0, rowMin: row0 };
  }

  const frameOfGroup = (group) => (group.family === ON_POINT ? pointFrame : rowsFrame)(group);

  // What one grid of the group in this frame would be, before anything is taken: the grid with its copies, and the plain
  // blocks and setting triangles loose pieces lie as (step 4). `empties` counts the cells it makes from counts with
  // nothing in them.
  function plannedGrid(group, frame, definition, loose) {
    const isOnPoint = group.family === ON_POINT, { width: w, height: h } = definition;
    const grid = {
      id: null, left: frame.left, top: frame.top, block: definition.id, arrangement: isOnPoint ? ON_POINT : STRAIGHT,
      across: frame.across, down: frame.down, cells: [], plainFabric: null, triangles: null,
      sashing: group.sashing ? { width: group.gap, cornerstones: group.sashing.cornerstones } : null,
    };
    const places = Q.laying.cellPlaces(grid, w, h), indexOf = new Map(places.map((place) => [place.col + ',' + place.row, place.index]));
    grid.cells = places.map(() => ({}));
    for (const { col, row, blocks: [holder] } of group.cells) {
      if (holder) grid.cells[indexOf.get(col - frame.colMin + ',' + (row - frame.rowMin))] = copyCellOf(holder);
    }
    const plains = isOnPoint ? [] : plainsLaidAs(grid, places, loose);
    const triangleLaids = isOnPoint ? Q.laying.triangles({ ...grid, triangles: {} }, w * Math.SQRT2) : [];
    const triangles = triangleLaids.length ? piecesLaidAs(loose, triangleLaids) : null;
    const copies = heldCells(group.cells).length;
    return { grid, plains, triangles: triangles && { laids: triangleLaids, pieces: triangles }, empties: places.length - copies - plains.length };
  }

  // The empty cells a loose piece lies as the plain block of, each a different piece: [{ index, piece }].
  function plainsLaidAs(grid, places, loose) {
    if (grid.cells.every((cell) => cell.copy)) return [];
    const probe = { cells: grid.cells.map((cell) => (cell.copy ? cell : { plain: {} })) }, claimed = new Set(), plains = [];
    for (const laid of Q.laying.plainBlocks(probe, places)) {
      const piece = pieceLaidAs(loose, laid, claimed);
      if (!piece) continue;
      claimed.add(piece);
      plains.push({ index: laid.key, piece });
    }
    return plains;
  }

  // Step 5: on point for blocks at 45°, alternate when plain blocks were adopted, turned when every copy follows the
  // Turned pattern and one is turned, else straight.
  function arrangementOf(grid, hasPlains) {
    if (grid.arrangement === ON_POINT) return ON_POINT;
    if (hasPlains) return ALTERNATE;
    let isTurned = false;
    for (let i = 0; i < grid.cells.length; i++) {
      const { copy } = grid.cells[i];
      if (!copy) continue;
      const turn = TURNED_TURNS[Math.floor(i / grid.across) % 2][(i % grid.across) % 2];
      if (copy.flipX !== 1 || copy.flipY !== 1 || copy.rotation !== turn) return STRAIGHT;
      if (turn) isTurned = true;
    }
    return isTurned ? TURNED : STRAIGHT;
  }

  // The planned grid made: its plain blocks, triangles and sashing adopted, each field's shared fabric promoted (§7.5).
  // Every piece it lays goes into `laid`.
  function madeGrid(plan, group, id, loose, laid) {
    const { grid, plains, triangles } = plan;
    for (const { index, piece } of plains) grid.cells[index] = { plain: slotEntryOf(piece) };
    let made = { ...grid, id, arrangement: arrangementOf(grid, plains.length > 0) };
    if (plains.length) made = Q.layout.promoted(made, 'plainFabric');
    if (triangles) made.triangles = Q.layout.promoted({ fabric: null, own: ownOf(triangles.laids, triangles.pieces) }, 'fabric');
    if (group.sashing) {
      const { cornerstones, laids, pieces } = group.sashing;
      const sashing = { width: group.gap, fabric: null, cornerstones, cornerFabric: null, own: ownOf(laids, pieces) };
      made.sashing = Q.layout.promoted(Q.layout.promoted(sashing, 'fabric'), 'cornerFabric');
    }
    const adopted = [...plains.map((plain) => plain.piece), ...(triangles ? triangles.pieces : []), ...(group.sashing ? group.sashing.pieces : [])];
    for (const piece of adopted) {
      loose.taken.add(piece);
      laid.add(piece);
    }
    for (const block of holdersOf(group.cells)) for (const piece of block.pieces) laid.add(piece);
    return made;
  }

  // Steps 3 to 7 with the caps. Each group, in the order its first block is drawn, becomes one grid when the grids stay
  // within MAX_GRIDS and its frame within the caps (fitsCaps), all read from counts before any of it is laid, so a file
  // cannot make a box of millions of cells for a handful of blocks. Else each of its blocks becomes a 1 × 1 grid
  // (step 6) while the grid cap allows, and ordinary pieces past it (step 7).
  function madeGrids(groups, definitions, loose, freed) {
    const grids = [], laid = new Set();
    let empties = 0;
    const make = (plan, group) => grids.push(madeGrid(plan, group, GRID_ID_PREFIX + (grids.length + 1), loose, laid));
    for (const group of groups) {
      const definition = definitions.get(group.definition.id), frame = frameOfGroup(group);
      if (grids.length < Q.layout.MAX_GRIDS && fitsCaps(group, frame, empties)) {
        const plan = plannedGrid(group, frame, definition, loose);
        make(plan, group);
        empties += plan.empties;
        continue;
      }
      if (group.sashing) for (const piece of group.sashing.pieces) loose.taken.delete(piece);
      for (const block of holdersOf(group.cells).sort(byRank)) {
        if (grids.length === Q.layout.MAX_GRIDS) {
          freed.push(block);
          continue;
        }
        const lone = loneGroup(block);
        make(plannedGrid(lone, frameOfGroup(lone), definition, loose), lone);
      }
    }
    return { grids, laid };
  }

  // Steps 1 to 7: the grids v0.7.0's linked blocks become, the definitions they use in the quilt's order, the pieces they
  // lay, and how many blocks became ordinary pieces.
  function blockGrids(quilt, pieces, library) {
    const blocks = placedBlocksOf(quilt, pieces);
    if (!blocks.length) return { grids: [], definitions: [], laid: new Set(), freed: 0 };
    const { definitions, kept, freed } = partFabrics(blocks);
    const loose = loosePieces(pieces, library);
    const groups = blockGroups(kept, loose, freed);
    const { grids, laid } = madeGrids(groups, definitions, loose, freed);
    const used = new Set(grids.map((grid) => grid.block));
    const inUse = quilt.blocks.filter((definition) => used.has(definition.id)).map((definition) => definitions.get(definition.id));
    return { grids, definitions: inUse, laid, freed: freed.length };
  }

  // A v1 quilt (its quilt, shapes and pieces, through v1's repairs and repairBlocks) as format 2 holds it: { quilt,
  // shapes, tree }. The quilt's width and height become the centre's. Linked blocks become grids (§12.3), and every
  // other piece a loose piece of the centre, as given but for its link to a block; `order` is v1's drawing order. The
  // blocks that become ordinary pieces are counted in repairs.blocksFreed; the upgrade counts nothing else and changes
  // nothing it is given.
  function fromV1({ quilt, shapes, pieces }, repairs) {
    const { width, height, blocks, ...settings } = quilt;
    const library = shapes.map(upgradedShape);
    const { grids, definitions, laid, freed } = blockGrids(quilt, pieces, library);
    repairs.blocksFreed += freed;
    const loose = pieces.filter((piece) => !laid.has(piece)).map(unlinked);
    const tree = {
      blocks: definitions,
      layout: { centre: { width, height, pieces: loose, grids }, borders: [] },
      order: pieces.map((piece) => piece.id),
    };
    return { quilt: settings, shapes: library, tree };
  }

  Q.v1Upgrade = {
    fromV1,
    // Q.sampleQuilts reads a sample's v1 shapes by it until the sample files are format 2.
    matchingParams,
  };
})((globalThis.Q = globalThis.Q || {}));
