/* Linked blocks. A definition in the tree's blocks holds a block once: { id, name, width, height, parts }, each part
 * { id, shapeId, x, y, rotation, flipX, flipY, scale, fabricId, fill? } with x and y its piece's box centre from the
 * block's top left, and its fabric and print placement the same in every copy. A block grid's cell holding
 * { copy, ids } is a copy (a placed block): the view lays each part there, its piece's block field reading
 * { id: <definition id>, placed: <grid id>:<cell index>, part: <part id> }. Pure: nothing here reads the store.
 * Format 1's quilt.blocks and linked pieces are read only by the repair on open (repairBlocks), before Q.v1Upgrade
 * turns them into grids. */
(function (Q) {
  'use strict';

  // The repair's caps (side: a definition's largest width or height, in inches), which Repeat keeps to as well.
  const LIMITS = Object.freeze({ definitions: 500, parts: 5000, side: 1000, nameLength: 60 });
  // How far a piece may lie from where its placed block puts it and still belong to it: inches, degrees, and scale.
  const NEAR = 0.01;
  const NEAR_ANGLE = 0.01;
  const NEAR_SCALE = 0.001;

  // Flips, angle and scale read as Q.geo reads a piece's: a missing flip is 1, a missing angle 0.
  const flipOf = (value) => value || 1;
  const angleOf = (piece) => piece.rotation || 0;

  // A view piece's origin kinds that this file reads: a copy's part, a loose piece of the centre, and a cell's own piece.
  const PART_KIND = 'part', LOOSE_KIND = 'loose', CELL_KIND = 'cell';

  // ---------------------------------------------------------------- definitions and placements
  // The pieces, in the given order, as a definition measured from the top left corner of box ({ minX, minY, w, h }),
  // each part in its piece's fabric and print placement.
  function definitionFrom(pieces, box, { id, name }) {
    const parts = pieces.map((piece, i) => ({
      id: 'p' + (i + 1),
      shapeId: piece.shapeId,
      x: Q.geo.round(piece.x - box.minX),
      y: Q.geo.round(piece.y - box.minY),
      rotation: angleOf(piece),
      flipX: flipOf(piece.flipX),
      flipY: flipOf(piece.flipY),
      scale: Q.geo.pieceScale(piece),
      fabricId: piece.fabricId ?? null,
      ...(piece.fill ? { fill: piece.fill } : {}),
    }));
    return { id, name, width: box.w, height: box.h, parts };
  }

  // Where a part lies from its placed block's centre at a placement's angle and flips: its offset from the block's
  // centre, mirrored by the flips, then turned as Q.geo.rotateAround turns. Not rounded.
  function partOffset(definition, part, { rotation, flipX, flipY }) {
    const offset = [flipX * (part.x - definition.width / 2), flipY * (part.y - definition.height / 2)];
    return Q.geo.rotateAround(offset, [0, 0], rotation);
  }

  // The piece a part becomes in a placed block at placement { x, y, rotation, flipX, flipY } (x and y its centre). A
  // flip turns the part's own angle the other way, as mirroring a turned piece does.
  function lay(definition, part, placement) {
    const { flipX, flipY } = placement;
    const [dx, dy] = partOffset(definition, part, placement);
    return {
      shapeId: part.shapeId,
      x: Q.geo.round(placement.x + dx),
      y: Q.geo.round(placement.y + dy),
      rotation: Q.geo.normAngle(placement.rotation + flipX * flipY * part.rotation),
      flipX: flipX * part.flipX,
      flipY: flipY * part.flipY,
      scale: part.scale,
    };
  }

  // The placement a piece laid as this part implies: lay read backwards.
  function placementOf(definition, part, piece) {
    const flipX = flipOf(piece.flipX) * part.flipX, flipY = flipOf(piece.flipY) * part.flipY;
    const rotation = Q.geo.normAngle(angleOf(piece) - flipX * flipY * part.rotation);
    const [dx, dy] = partOffset(definition, part, { rotation, flipX, flipY });
    return { x: piece.x - dx, y: piece.y - dy, rotation, flipX, flipY };
  }

  // ---------------------------------------------------------------- placed blocks
  // The definitions a state's tree holds, or a format 1 quilt's.
  const definitionsOf = (holder) => holder.blocks || [];
  const groupKey = (link) => link.id + '|' + link.placed;
  // Each part's id to its place in the definition's order.
  const partIndex = (definition) => new Map(definition.parts.map((part, i) => [part.id, i]));
  // Each part's id to the part.
  const partsById = (definition) => new Map(definition.parts.map((part) => [part.id, part]));

  // The part with this id in the definition with this id among `definitions` (a Map by id), or undefined. A definition's
  // parts are indexed the first time one of them is asked for: a quilt may hold 500 definitions of 5,000 parts.
  function partFinder(definitions) {
    const indexed = new Map();
    return (definitionId, partId) => {
      if (!indexed.has(definitionId)) {
        const definition = definitions.get(definitionId);
        indexed.set(definitionId, definition ? partsById(definition) : null);
      }
      const parts = indexed.get(definitionId);
      return parts ? parts.get(partId) : undefined;
    };
  }

  // Two angles in degrees, compared round the circle: 0.001 and 359.999 are 0.002 apart.
  function areAnglesNear(a, b) {
    const apart = Math.abs(a - b) % 360;
    return Math.min(apart, 360 - apart) <= NEAR_ANGLE;
  }

  // True when the piece lies as laid: centre within NEAR each way, angle within NEAR_ANGLE, the same flips, and its scale
  // within NEAR_SCALE.
  const liesAs = (piece, laid) =>
    Math.abs(piece.x - laid.x) <= NEAR &&
    Math.abs(piece.y - laid.y) <= NEAR &&
    areAnglesNear(angleOf(piece), laid.rotation) &&
    flipOf(piece.flipX) === laid.flipX &&
    flipOf(piece.flipY) === laid.flipY &&
    Math.abs(Q.geo.pieceScale(piece) - laid.scale) <= NEAR_SCALE;

  // Each piece's part, by its link, when the pieces hold exactly one piece for each part of the definition, each on
  // that part's shape; else null.
  function partsOfEachPiece(definition, pieces) {
    if (pieces.length !== definition.parts.length) return null;
    const index = partIndex(definition), taken = new Set(), partOfPiece = [];
    for (const piece of pieces) {
      const link = piece.block;
      const i = link && link.id === definition.id ? index.get(link.part) : undefined;
      const part = definition.parts[i];
      if (!part || taken.has(i) || piece.shapeId !== part.shapeId) return null;
      taken.add(i);
      partOfPiece.push(part);
    }
    return partOfPiece;
  }

  // True when the pieces are one whole placed block of the definition, every piece where the placement read from the
  // piece of its first part puts it. Fabric does not count. A definition with no parts has no place to read, so holds
  // no intact block.
  function isIntact(definition, pieces) {
    const partOfPiece = partsOfEachPiece(definition, pieces);
    if (!partOfPiece || !partOfPiece.length) return false;
    const first = definition.parts[0];
    const placement = placementOf(definition, first, pieces[partOfPiece.indexOf(first)]);
    return pieces.every((piece, i) => liesAs(piece, lay(definition, partOfPiece[i], placement)));
  }

  // Every placed block, by '<definition id>|<placed id>' in the order their first pieces are drawn: { definition,
  // placedId, pieces }, the pieces in part order. A piece whose link names a definition the quilt does not hold is in
  // none. Every other linked piece is kept, for isIntact to refuse: one whose part the definition lacks comes last, and a
  // part's second piece just after its first.
  function placedBlocks(state) {
    const definitions = new Map(definitionsOf(state).map((d) => [d.id, d]));
    const groups = new Map();
    for (const piece of state.pieces) {
      const link = piece.block;
      const definition = link && definitions.get(link.id);
      if (!definition) continue;
      const key = groupKey(link), group = groups.get(key);
      if (group) group.members.push(piece);
      else groups.set(key, { definition, placedId: link.placed, members: [piece] });
    }
    // Indexed once per definition with a placed block: a quilt may hold 500 definitions of 5,000 parts.
    const indexes = new Map(), found = new Map();
    for (const [key, { definition, placedId, members }] of groups) {
      if (!indexes.has(definition)) indexes.set(definition, partIndex(definition));
      found.set(key, { definition, placedId, pieces: inPartOrder(members, indexes.get(definition)) });
    }
    return found;
  }

  // The members sorted by their part's place in the definition; a part the definition lacks goes last. Stable, so a
  // part's pieces keep their drawing order.
  function inPartOrder(members, index) {
    const rankOf = (piece) => {
      const i = index.get(piece.block.part);
      return i === undefined ? index.size : i;
    };
    return members.slice().sort((a, b) => rankOf(a) - rankOf(b));
  }

  // New placed ids, one per call: 'b' and the numbers after the largest among the placed ids written b<n>, so b1 first
  // when there are none, passing over any already among placedIds. Only a number of up to 15 digits counts: a placed id
  // from a file may be b and 63 digits, and past 2⁵³ a number is not exact, so counting up from it would repeat.
  const NUMBERED_PLACED_ID = /^b([1-9]\d{0,14})$/;
  function placedIdCounter(placedIds) {
    const inUse = new Set(placedIds);
    let largest = 0;
    for (const placedId of inUse) {
      const match = NUMBERED_PLACED_ID.exec(placedId);
      if (match) largest = Math.max(largest, Number(match[1]));
    }
    return () => {
      let placedId;
      do placedId = 'b' + ++largest; while (inUse.has(placedId));
      return placedId;
    };
  }

  // ---------------------------------------------------------------- reading
  // For readers outside this file that see a linked piece in its copy's own frame, so that only this file reads the
  // block format.

  // (piece) => the turn of its copy in degrees, as its cell stores it; 0 for any other piece, and for one whose grid or
  // cell the quilt lacks. The template's grain arrow reads a piece's turn less this (design call D3-21), so a block set
  // on point is cut as an ordinary block. The quilt's grids are indexed once, when the first copy's piece is asked of,
  // so a caller asking of many pieces calls this once.
  function blockTurnOf(state) {
    let grids = null;
    return (piece) => {
      const origin = piece.origin;
      if (!origin || origin.kind !== PART_KIND) return 0;
      grids = grids || new Map(state.layout.centre.grids.map((grid) => [grid.id, grid]));
      const grid = grids.get(origin.node), cell = grid && grid.cells[origin.cell];
      return cell && cell.copy ? cell.copy.rotation : 0;
    };
  }

  // ---------------------------------------------------------------- edits
  // Repeat and Unlink work out a change with Q.quiltEdits.changeWith, for Q.quiltEdits.applyChange to apply. Q.borders,
  // Q.quiltChecks and Q.quiltEdits load after this file, so they are read when a change is worked out.

  const refusal = (message) => ({ ok: false, message });
  const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

  // A whole number of blocks across or down, in the range Sashing takes.
  const isBlockCount = (n) => Number.isInteger(n) && n >= 1 && n <= Q.borders.MAX_BLOCKS;

  // True when a block's name holds at most LIMITS.nameLength characters, counted as the format counts them: by
  // character, not by UTF-16 unit, so an emoji counts once. A character is at most two units, so a longer string is
  // refused before it is split.
  const isNameShortEnough = (name) => name.length <= 2 * LIMITS.nameLength && Array.from(name).length <= LIMITS.nameLength;

  // Refusals 1 to 3 of the Repeat dialog: the counts (null for a box left blank or not read as a number) and the
  // trimmed name.
  function answersRefusal(name, across, down) {
    if (typeof across !== 'number' || typeof down !== 'number') return 'Type how many blocks across and down';
    if (!isBlockCount(across) || !isBlockCount(down)) return `Blocks across and down: whole numbers from 1 to ${Q.borders.MAX_BLOCKS}`;
    if (!isNameShortEnough(name)) return `Block name: up to ${LIMITS.nameLength} characters`;
    return null;
  }

  // 'Block' and one more than the largest number among the state's definitions named Block <n>, so Block 1 when there
  // are none.
  const NUMBERED_NAME = /^Block (\d+)$/;
  function nextBlockName(state) {
    let largest = 0;
    for (const definition of definitionsOf(state)) {
      const match = NUMBERED_NAME.exec(definition.name);
      if (match) largest = Math.max(largest, Number(match[1]));
    }
    return 'Block ' + (largest + 1);
  }

  // Where the grid's top left corner goes, and the centre's size after (Call D3-7). A block that is the whole quilt
  // moves to the centre's corner and the centre becomes the grid's size; otherwise the grid starts at the block, and the
  // centre grows only as far as the grid reaches and never shrinks.
  function gridOf(state, box, isWholeQuilt, { across, down }) {
    const left = isWholeQuilt ? 0 : box.minX, top = isWholeQuilt ? 0 : box.minY;
    const right = Q.geo.round(left + across * box.w), bottom = Q.geo.round(top + down * box.h);
    const { width, height } = state.layout.centre;
    return isWholeQuilt
      ? { left, top, width: right, height: bottom }
      : { left, top, width: Math.max(width, right), height: Math.max(height, bottom) };
  }

  // The layouts Repeat lays (design section 1.6); any other is laid straight. Turned spins the blocks as a pinwheel in
  // each two by two, by PINWHEEL_TURNS[row % 2][col % 2]; Alternate puts a plain block, one rectangle piece the block's
  // size, where row + col is odd.
  const STRAIGHT = 'straight';
  const LAYOUTS = [STRAIGHT, 'turned', 'alternate'];
  const PINWHEEL_TURNS = [[0, 90], [270, 180]];
  const layoutOf = (answers) => (LAYOUTS.includes(answers.layout) ? answers.layout : STRAIGHT);

  // How Repeat sets the blocks: in the layout chosen, or on point (design section 1.8), which lays every block straight
  // and turned ON_POINT_TURN, whatever the layout (Call D3-13). An arrangement is one of LAYOUTS or ON_POINT.
  const ON_POINT = 'onPoint';
  const ON_POINT_TURN = 45;
  const arrangementOf = (answers) => (answers.setting === ON_POINT ? ON_POINT : layoutOf(answers));

  // The grid's cells, row by row, each { row, col, isPlain, rotation }: a plain block's, or a placed block's and its
  // turn. The first is always a placed block, unturned: the selection's own.
  function cellsOf(layout, { across, down }) {
    const cells = [];
    for (let row = 0; row < down; row++) {
      for (let col = 0; col < across; col++) {
        const isPlain = layout === 'alternate' && (row + col) % 2 === 1;
        const rotation = layout === 'turned' ? PINWHEEL_TURNS[row % 2][col % 2] : 0;
        cells.push({ row, col, isPlain, rotation });
      }
    }
    return cells;
  }

  // Square, for a layout that turns blocks: width and height within NEAR, since a box measured round turned pieces
  // carries float noise.
  const isSquare = (box) => Math.abs(box.w - box.h) <= NEAR;

  // The arrangements that turn blocks, and so need square ones, with the start of their refusal: a rectangle turned a
  // quarter turn would overlap its neighbours, and set on point its corners would not meet theirs.
  const SQUARE_ONLY = { turned: 'Turned blocks must be square', [ON_POINT]: 'On point needs square blocks' };

  // The refusal of a block the arrangement cannot lay.
  function blockShapeRefusal(arrangement, box) {
    if (!hasOwn(SQUARE_ONLY, arrangement) || isSquare(box)) return null;
    const f = Q.cutPlan.formatInches;
    return refusal(`${SQUARE_ONLY[arrangement]}: this block is ${f(box.w)} × ${f(box.h)}`);
  }

  // On point sets the whole quilt, so the setting triangles fill its edges.
  const ON_POINT_WHOLE_QUILT = 'On point lays out the whole quilt: select every piece first';

  // ---- what Repeat lays
  // A laying is what Repeat lays, worked out before a piece is made: left and top, the grid's corner; width and height,
  // the centre's size after it; cells, in the order they are laid, each a placed block's { placement } or a plain
  // block's { plainBox } ({ left, top, w, h }), the first always the selection's own block; and triangles, the setting
  // triangles, each { kind, size, x, y, rotation }: a shape of kind.type and that size, its box's centre at (x, y).
  const isPlacedBlock = (cell) => Boolean(cell.placement);

  // The layout's grid of cells, each the block's size, from gridOf's corner, and no setting triangle.
  function gridLaying(state, box, isWholeQuilt, layout, counts) {
    const grid = gridOf(state, box, isWholeQuilt, counts);
    const plainSize = { w: Q.geo.round(box.w), h: Q.geo.round(box.h) };
    const cells = cellsOf(layout, counts).map(({ row, col, isPlain, rotation }) => (isPlain
      ? { plainBox: { left: grid.left + col * box.w, top: grid.top + row * box.h, ...plainSize } }
      : { placement: { x: grid.left + (col + 0.5) * box.w, y: grid.top + (row + 0.5) * box.h, rotation, flipX: 1, flipY: 1 } }));
    return { left: grid.left, top: grid.top, width: grid.width, height: grid.height, cells, triangles: [] };
  }

  // The setting triangles' kinds: a side one is a quarter-square triangle (qst's long side is its top), a corner one a
  // half-square triangle (hst's right angle is its top left corner).
  const SIDE_TRIANGLE = { type: 'qst', word: 'Side setting triangle' };
  const CORNER_TRIANGLE = { type: 'hst', word: 'Corner setting triangle' };

  // On point (design section 1.8), for a square block w on a side: the blocks turned ON_POINT_TURN, d = w√2 apart,
  // centred on the outer lattice ((i + ½)d, (j + ½)d) and the inner one (i·d, j·d), row by row of centres from the top.
  // A side setting triangle, long side d, at each block corner along an edge, its long side on the edge and its box's
  // centre d/4 in: turned 0 on the top, 90 on the right, 180 on the bottom and 270 on the left. A corner setting
  // triangle, short sides d/2, in each corner, its box's centre d/4 in each way: turned 0 top left, 90 top right, 180
  // bottom right and 270 bottom left. The quilt is across·d × down·d.
  function onPointLaying(box, { across, down }) {
    const d = box.w * Math.SQRT2, width = across * d, height = down * d, inset = d / 4;
    const block = (x, y) => ({ placement: { x, y, rotation: ON_POINT_TURN, flipX: 1, flipY: 1 } });
    const cells = [];
    for (let row = 0; row < down; row++) {
      for (let i = 0; i < across; i++) cells.push(block((i + 0.5) * d, (row + 0.5) * d));
      if (row + 1 < down) for (let i = 1; i < across; i++) cells.push(block(i * d, (row + 1) * d));
    }
    const side = (x, y, rotation) => ({ kind: SIDE_TRIANGLE, size: d, x, y, rotation });
    const corner = (x, y, rotation) => ({ kind: CORNER_TRIANGLE, size: d / 2, x, y, rotation });
    // The block corners along an edge `count` blocks long, d apart from d.
    const along = (count, at) => Array.from({ length: count - 1 }, (_, k) => at((k + 1) * d));
    const triangles = [
      ...along(across, (x) => side(x, inset, 0)),
      ...along(down, (y) => side(width - inset, y, 90)),
      ...along(across, (x) => side(x, height - inset, 180)),
      ...along(down, (y) => side(inset, y, 270)),
      corner(inset, inset, 0), corner(width - inset, inset, 90), corner(width - inset, height - inset, 180), corner(inset, height - inset, 270),
    ];
    return { width: Q.geo.round(width), height: Q.geo.round(height), cells, triangles };
  }

  // Refusals 5 to 8 of the Repeat dialog, once the block is measured: its size, which the repair on open keeps to,
  // Sashing's limits on the quilt's size and the pieces one change adds, and the caps on definitions and on grids (a grid
  // past the cap is removed, with its pieces, the next time the quilt opens).
  // { blockPieces, box, laying }: the pieces that become the block, its box and what Repeat lays. The pieces added are
  // every placed block's but the first's, the plain blocks and the setting triangles.
  function layoutRefusal(state, { blockPieces, box, laying }) {
    const f = Q.cutPlan.formatInches;
    if (box.w > LIMITS.side || box.h > LIMITS.side)
      return refusal(`A linked block is at most ${LIMITS.side}″ each way: these pieces span ${f(box.w)} × ${f(box.h)}`);
    const tooBig = Q.borders.tooBig(laying.width, laying.height);
    if (tooBig) return tooBig;
    const placedCount = laying.cells.filter(isPlacedBlock).length, plainCount = laying.cells.length - placedCount;
    const newPieces = (placedCount - 1) * blockPieces.length + plainCount + laying.triangles.length;
    if (newPieces > Q.borders.MAX_NEW_PIECES) return refusal(`That would add ${newPieces} pieces: use fewer blocks`);
    if (definitionsOf(state).length >= LIMITS.definitions)
      return refusal(`A quilt holds at most ${LIMITS.definitions} different linked blocks: unlink some first`);
    if (state.layout.centre.grids.length >= Q.layout.MAX_GRIDS)
      return refusal(`A quilt can hold ${Q.layout.MAX_GRIDS} block grids: unlink or delete one before repeating another`);
    return null;
  }

  // The ids of the shapes, among these pieces', whose outline the quilt checks can read: what Q.borders.piecesBox
  // measures by. Whether an outline can be read is the shape's, so one piece of each shape is asked, all in one call;
  // the side panel asks on every redraw.
  function readableShapeIds(state, pieces) {
    const pieceOfShape = new Map();
    for (const piece of pieces) if (!pieceOfShape.has(piece.shapeId)) pieceOfShape.set(piece.shapeId, piece);
    const readable = Q.quiltChecks.readable({ shapes: state.shapes, pieces: [...pieceOfShape.values()] });
    return new Set(readable.map((item) => item.piece.shapeId));
  }

  // True when Repeat can lay a block from these pieces: at least one is a loose piece of the centre with an outline the
  // quilt checks can read.
  const isLoose = (piece) => piece.origin.kind === LOOSE_KIND;
  const hasRepeatablePiece = (state, pieces) => readableShapeIds(state, pieces.filter(isLoose)).size > 0;

  const NOTHING_TO_REPEAT = 'These pieces have a missing or unreadable shape, so there is no block to repeat';
  const UNLINK_FIRST = 'Unlink the blocks first';
  // Repeat takes loose pieces of the centre; the pieces Unlink frees stay in their grid's cell (design §9.1).
  const FREED_PIECES_STAY = 'Pieces freed by Unlink stay in their grid: to repeat them, select the whole grid and Unlink it';

  // The given pieces, in drawing order, become a definition and the first copy of a new block grid, and the other cells
  // are laid from it as the arrangement says (design §9.2): a change, or { ok: false, message }. answers: { name,
  // across, down, layout, plainFabricId, setting, triangleFabricId }, the counts numbers or null, the name as typed
  // (trimmed here; blank is the next Block number), the layout one of LAYOUTS, the setting 'straight' or ON_POINT (which
  // ignores the layout and the plain blocks' fabric), and each fabric an id or null for Choose later.
  // Only the loose pieces of the centre among them can become the block, and of those only the ones with an outline the
  // quilt checks can read: a piece on a shape the library lacks, or whose outline cannot be read, is never drawn or
  // measured, and the open drops a definition with a part on a missing shape. Such pieces stay where they are, loose,
  // and the pieces a layout lays stay where it lays them. A selection holding a piece Unlink freed into its cell is
  // refused rather than repeated without it. The block is the whole quilt (Call D3-7) only when the centre
  // holds no grid and the selection holds every loose piece: a piece left out may still be drawn (a flat shape is a line
  // a click selects), and a quilt never shrinks round a partial selection. Right after the answers' refusals and the
  // freed pieces' come, in this order (design section 1.9), On point's refusal of a selection that is not the whole quilt and the refusal of
  // the block's shape, whenever there is a block to measure. Refusal 10 is checked before refusals 5 to 8 because,
  // without a readable piece, there is no block to measure.
  function repeat(state, ids, answers, uid) {
    const { across, down } = answers;
    const typedName = typeof answers.name === 'string' ? answers.name.trim() : '';
    const answered = answersRefusal(typedName, across, down);
    if (answered) return refusal(answered);
    const arrangement = arrangementOf(answers);
    const given = new Set(ids);
    const selected = state.pieces.filter((piece) => given.has(piece.id)), loose = selected.filter(isLoose);
    if (selected.some((piece) => piece.origin.kind === CELL_KIND)) return refusal(FREED_PIECES_STAY);
    const isWholeQuilt = !state.layout.centre.grids.length && loose.length === state.pieces.filter(isLoose).length;
    if (arrangement === ON_POINT && !isWholeQuilt) return refusal(ON_POINT_WHOLE_QUILT);
    const readable = readableShapeIds(state, loose);
    const blockPieces = loose.filter((piece) => readable.has(piece.shapeId));
    const box = blockPieces.length ? Q.borders.piecesBox({ ...state, pieces: blockPieces }) : null;
    const misshapen = box && blockShapeRefusal(arrangement, box);
    if (misshapen) return misshapen;
    if (blockPieces.length > LIMITS.parts) return refusal(`A linked block holds at most ${LIMITS.parts} pieces: select fewer`);
    if (!blockPieces.length) return refusal(selected.length && !loose.length ? UNLINK_FIRST : NOTHING_TO_REPEAT);
    const laying = arrangement === ON_POINT
      ? { left: 0, top: 0, ...onPointLaying(box, answers) }
      : gridLaying(state, box, isWholeQuilt, arrangement, answers);
    const refused = layoutRefusal(state, { blockPieces, box, laying });
    if (refused) return refused;
    const definition = definitionFrom(blockPieces, box, { id: uid('blk'), name: typedName || nextBlockName(state) });
    const fabrics = { plain: answers.plainFabricId, triangles: answers.triangleFabricId };
    return repeatedChange(state, { blockPieces, definition, laying, arrangement, across, down, fabrics }, uid);
  }

  // The placement a block laid at `placement` is read back at from its first part (placementsOf): lay rounds to 4
  // places, so the two can differ by a rounding step: on point at a turn that is not a quarter turn, and at any turn
  // when the block's box edge sits on a half step. Each copy is laid at this one (Q.laying.copyPose), a fixed point of
  // laying and reading back, so an edit of a part lays the other parts exactly where they are and keeps them the same
  // objects.
  function settledPlacement(definition, placement) {
    const [first] = definition.parts;
    return placementOf(definition, first, lay(definition, first, placement));
  }

  // A grid id no grid of the centre holds, and never the centre's own name.
  function freshGridId(state, uid) {
    const taken = new Set(state.layout.centre.grids.map((grid) => grid.id)).add(Q.layout.CENTRE);
    let id = uid('grd');
    while (taken.has(id)) id = uid('grd');
    return id;
  }

  // The change Repeat makes from the laying: the definition, and a block grid at the laying's corner whose first cell is
  // a copy holding the selected pieces' ids, keeping their places in the drawing order; every other cell is a copy or
  // a plain block with new ids, drawn after every piece already there in cell order, then the setting triangles. The
  // selected pieces leave the centre and the centre takes the laying's size. Plain blocks and setting triangles take
  // their fabrics' ids (fabrics: { plain, triangles }) when the quilt holds them; both are cut from layout shapes, so the
  // library gains none. The change counts the placed and plain blocks and the side and corner triangles, for the Repeat
  // dialog's line.
  function repeatedChange(state, { blockPieces, definition, laying, arrangement, across, down, fabrics }, uid) {
    const tree = { blocks: state.blocks, layout: state.layout, order: state.order };
    const newId = () => Q.layout.freshId(tree, uid), added = [];
    const firstIds = Object.fromEntries(definition.parts.map((part, i) => [part.id, blockPieces[i].id]));
    const cells = laying.cells.map((cell, i) => {
      if (!isPlacedBlock(cell)) {
        const plain = { id: newId() };
        added.push(plain.id);
        return { plain };
      }
      const copy = { rotation: cell.placement.rotation, flipX: 1, flipY: 1 };
      if (i === 0) return { copy, ids: firstIds };
      const cellIds = Object.fromEntries(definition.parts.map((part) => [part.id, newId()]));
      added.push(...Object.values(cellIds));
      return { copy, ids: cellIds };
    });
    const grid = {
      id: freshGridId(state, uid), left: laying.left, top: laying.top, block: definition.id, arrangement, across, down, cells,
      plainFabric: arrangement === 'alternate' ? Q.borders.knownFabric(state, fabrics.plain) : null,
      triangles: laying.triangles.length ? settingTriangles(state, { across, down }, fabrics.triangles, newId, added) : null,
      sashing: null,
    };
    const inBlock = new Set(blockPieces.map((piece) => piece.id)), { centre } = state.layout;
    const laidCentre = {
      ...centre, width: laying.width, height: laying.height,
      pieces: centre.pieces.filter((piece) => !inBlock.has(piece.id)), grids: centre.grids.concat(grid),
    };
    const trianglesOf = (kind) => laying.triangles.filter((triangle) => triangle.kind === kind).length;
    const placedCount = laying.cells.filter(isPlacedBlock).length;
    return Q.quiltEdits.changeWith(state, {
      tree: { blocks: definitionsOf(state).concat(definition), layout: { ...state.layout, centre: laidCentre }, order: state.order.concat(added) },
      added,
      placedCount,
      plainCount: laying.cells.length - placedCount,
      sideCount: trianglesOf(SIDE_TRIANGLE),
      cornerCount: trianglesOf(CORNER_TRIANGLE),
    });
  }

  // An on-point grid's setting triangles: in this fabric when the quilt holds it, each slot (Q.laying.triangleKeys)
  // with a new id, added to `added` in laying order.
  function settingTriangles(state, counts, fabricId, newId, added) {
    const own = {};
    for (const key of Q.laying.triangleKeys(counts)) {
      own[key] = { id: newId() };
      added.push(own[key].id);
    }
    return { fabric: Q.borders.knownFabric(state, fabricId), own };
  }

  // A piece's own fields but its link.
  const unlinked = ({ block, ...plain }) => plain;
  // The piece linked as the same part of placed block `placed`, or with no link when placed is null.
  const relinked = (piece, placed) => (placed === null ? unlinked(piece) : { ...piece, block: { ...piece.block, placed } });

  // A laid piece as a piece the tree stores, measured from (left, top): no origin or link, and a print placement.
  function storedFrom({ origin, block, ...piece }, left, top) {
    return { ...piece, x: Q.geo.round(piece.x - left), y: Q.geo.round(piece.y - top), fill: piece.fill || {} };
  }

  // Every copy whose laid pieces are all among the ids becomes a cell of loose pieces where they lie, measured from the
  // cell's corner, each keeping its id, its place in the drawing order, and its part's fabric and print placement (design
  // §9.1). A copy only partly among them stays linked. The definition stays while its grid names it.
  function unlink(state, ids) {
    const given = new Set(ids), freed = new Map();
    for (const { pieces } of placedBlocks(state).values()) {
      if (!pieces.every((piece) => given.has(piece.id))) continue;
      const { node, cell } = pieces[0].origin;
      if (!freed.has(node)) freed.set(node, new Map());
      freed.get(node).set(cell, pieces);
    }
    if (!freed.size) return Q.quiltEdits.changeWith(state, {});
    const { centre } = state.layout, definitions = new Map(definitionsOf(state).map((d) => [d.id, d]));
    const grids = centre.grids.map((grid) => {
      const cells = freed.get(grid.id);
      if (!cells) return grid;
      const places = Q.layout.placesOf(grid, definitions.get(grid.block));
      return {
        ...grid,
        cells: grid.cells.map((cell, index) => {
          const pieces = cells.get(index);
          if (!pieces) return cell;
          const { left, top } = places[index];
          return { pieces: pieces.map((piece) => storedFrom(piece, left, top)) };
        }),
      };
    });
    return Q.quiltEdits.changeWith(state, { tree: { blocks: state.blocks, layout: { ...state.layout, centre: { ...centre, grids } }, order: state.order } });
  }

  // Unlink of a whole grid (design §9.3): every piece it lays becomes a loose piece of the centre where it lies, keeping
  // its id, its place in the drawing order and its fabric and print placement. A piece cut from a layout shape is cut
  // from the library's shape of that outline, else from a new one with the layout shape's name, made for the change.
  // The grid goes, and its definition with it when no other grid names it.
  function unlinkGrid(state, gridId, uid) {
    const { centre } = state.layout, grid = centre.grids.find((g) => g.id === gridId);
    if (!grid) return Q.quiltEdits.changeWith(state, {});
    const shapeById = new Map(state.shapes.map((shape) => [shape.id, shape]));
    const { shapeFor, made } = Q.quiltEdits.shapeMaker(state.shapes, uid);
    const libraryShapeOf = (shapeId) => {
      if (!shapeId.startsWith(Q.layout.LAYOUT_PREFIX)) return shapeId;
      const { type, params, name } = shapeById.get(shapeId);
      return shapeFor(type, params, () => name).id;
    };
    const freed = state.pieces
      .filter((piece) => piece.origin.node === gridId)
      .map((piece) => ({ ...storedFrom(piece, 0, 0), shapeId: libraryShapeOf(piece.shapeId) }));
    const grids = centre.grids.filter((g) => g !== grid);
    const isNamed = (definition) => grids.some((g) => g.block === definition.id);
    const blocks = definitionsOf(state).filter((definition) => definition.id !== grid.block || isNamed(definition));
    const freedCentre = { ...centre, pieces: centre.pieces.concat(freed), grids };
    return Q.quiltEdits.changeWith(state, { shapes: made, tree: { blocks, layout: { ...state.layout, centre: freedCentre }, order: state.order } });
  }

  // ---------------------------------------------------------------- edits of copies and parts (design §9.1)
  // A fabric or print placement chosen for a part's piece is the part's, so every copy takes it. A move, turn, mirror,
  // Angle, Size or Delete of some but not all pieces of one copy is made in the definition, so in every copy. One of a
  // whole copy turns or mirrors it, as long as it still covers its cell; Delete empties its cell.

  const BLOCKS_STAY = 'Blocks stay in their grid: to move one on its own, click Unlink';
  const isLaidId = (id) => typeof id === 'string';
  const isSquareBlock = (definition) => isSquare({ w: definition.width, h: definition.height });

  // The turns a copy may take and still cover its cell in a grid of this arrangement, { from, step }: on point its 45°
  // and each quarter turn from it, else a square block's quarter turns and any other block's half turns (§11 step 8).
  function coveringTurns(arrangement, definition) {
    if (arrangement === ON_POINT) return { from: ON_POINT_TURN, step: 90 };
    return { from: 0, step: isSquareBlock(definition) ? 90 : 180 };
  }

  // The covering turn `rotation` is near, to within NEAR_ANGLE round the circle, as a copy's cell stores it; null when a
  // copy at that turn leaves its cell. A mirror always covers it.
  function coveringTurn(arrangement, definition, rotation) {
    const { from, step } = coveringTurns(arrangement, definition);
    const turn = Q.geo.normAngle(from + Math.round((rotation - from) / step) * step);
    return areAnglesNear(rotation, turn) ? turn : null;
  }

  // The grid one block at this turn can be the copy of, { arrangement, rotation }: straight at a turn that covers a
  // straight cell, else on point (a square block only); null at any other turn. A whole block pasted or duplicated, and
  // a lone block of a v1 file, become a 1 × 1 grid by it.
  function coveringGrid(definition, rotation) {
    const straight = coveringTurn(STRAIGHT, definition, rotation);
    if (straight !== null) return { arrangement: STRAIGHT, rotation: straight };
    const onPoint = isSquareBlock(definition) ? coveringTurn(ON_POINT, definition, rotation) : null;
    return onPoint === null ? null : { arrangement: ON_POINT, rotation: onPoint };
  }

  // The copy a whole copy's pieces make once edited (in part order), { rotation, flipX, flipY }, its turn snapped to the
  // covering turn it is near; or the refusal of pieces that no longer make the block (RESHAPED) or leave its cell. A new
  // turn or mirror is the copy's at its own cell, wherever the edit turned it about: Rotate and Flip turn about the
  // pieces' box middle, which is off the cell's centre when the pieces leave part of the block bare, and a copy stores
  // no place of its own. An edit that keeps the turn and mirror moved the copy, so it must leave it on its place.
  function copyOf({ grid, definition, place, cell }, pieces) {
    if (!isIntact(definition, pieces)) return refusal(RESHAPED);
    const placement = placementOf(definition, definition.parts[0], pieces[0]);
    const rotation = coveringTurn(grid.arrangement, definition, placement.rotation);
    if (rotation === null) return refusal(BLOCKS_STAY);
    const copy = { rotation, flipX: placement.flipX, flipY: placement.flipY }, was = cell.copy;
    const isTurned = copy.rotation !== was.rotation || copy.flipX !== was.flipX || copy.flipY !== was.flipY;
    const isOnPlace = Math.abs(placement.x - (place.left + place.w / 2)) <= NEAR && Math.abs(placement.y - (place.top + place.h / 2)) <= NEAR;
    return isTurned || isOnPlace ? { ok: true, copy } : refusal(BLOCKS_STAY);
  }

  // Each copy holding a piece among `pieces` (view pieces of copies' parts), in the order first met: { grid, index,
  // cell, definition, place, placement, touched, isWhole }, touched its pieces among them by id, and isWhole when the
  // edit was given every piece the copy lays.
  function copiesOf(pieces, gridById, definitions, isGiven) {
    const copies = new Map(), placesByGrid = new Map();
    for (const piece of pieces) {
      const { node, cell: index } = piece.origin, key = node + ':' + index;
      if (!copies.has(key)) {
        const grid = gridById.get(node), cell = grid.cells[index], definition = definitions.get(grid.block);
        if (!placesByGrid.has(grid)) placesByGrid.set(grid, Q.layout.placesOf(grid, definition));
        const place = placesByGrid.get(grid)[index];
        const isWhole = definition.parts.every((part) => !isLaidId(cell.ids[part.id]) || isGiven(cell.ids[part.id]));
        copies.set(key, { grid, index, cell, definition, place, placement: Q.laying.copyPose(definition, place, cell), touched: new Map(), isWhole });
      }
      copies.get(key).touched.set(piece.id, piece);
    }
    return [...copies.values()];
  }

  // The copy's pieces once edited, in part order: `after` maps a touched piece's id to its edited piece, or to null
  // when the edit takes it away; an untouched part's piece lies as the copy lays it.
  function editedPieces({ cell, definition, placement }, after) {
    return definition.parts.filter((part) => isLaidId(cell.ids[part.id])).map((part) => {
      const id = cell.ids[part.id];
      return after.has(id) ? after.get(id) : { block: { id: definition.id, part: part.id }, ...lay(definition, part, placement) };
    });
  }

  // The definition as one copy's touched pieces leave it: an edited piece's part takes its new pose in the copy's frame,
  // keeping its fabric and print placement, and a removed piece's part goes. { definition, dropped }, dropped the ids
  // of the parts that went; or the refusal of a part that would leave the block's rectangle.
  function followedPart(copy, after, shapes) {
    const { definition, cell, placement } = copy, edited = new Map(), dropped = new Set();
    for (const part of definition.parts) {
      const id = cell.ids[part.id];
      if (!copy.touched.has(id)) continue;
      const piece = after.get(id);
      if (!piece) {
        dropped.add(part.id);
        continue;
      }
      const moved = { ...part, ...partFromPiece(definition, part, piece, placement) };
      if (!isInsideBlock(definition, moved, shapes)) {
        const f = Q.cutPlan.formatInches;
        return refusal(`Pieces of a linked block stay inside its ${f(definition.width)} × ${f(definition.height)} rectangle`);
      }
      edited.set(part.id, moved);
    }
    const parts = definition.parts.filter((part) => !dropped.has(part.id)).map((part) => edited.get(part.id) || part);
    return { ok: true, definition: { ...definition, parts }, dropped };
  }

  // The part in the fabric and print placement its piece was given.
  function recolouredPart(part, piece, before) {
    const fill = piece.fill === before.fill ? {} : { fill: piece.fill };
    return { ...part, fabricId: piece.fabricId ?? null, ...fill };
  }

  // The tree's definitions and centre grids as an edit of copies' pieces leaves them: { ok: true, blocks, grids, gone },
  // gone the ids that leave the quilt; or a refusal. `grids` are the centre's grids as the edit's other writers leave
  // them, `edited` the parts' pieces the edit gave new values, `removed` those it takes away, `beforeOf` each edited
  // piece's id to the piece as the quilt draws it, and isGiven(id) tells the pieces the edit was given: a copy given
  // whole is edited whole, whatever the edit did to each of its pieces. A fabric or print placement edit writes its
  // part. Whole copies are checked before parts are followed, and more than one copy of a definition touched, with one
  // of them in part, is refused: following the part would undo the other copies' own change.
  function editedCopies(state, { grids, edited, removed, beforeOf, isGiven }) {
    if (!edited.length && !removed.length) return { ok: true, blocks: state.blocks, grids, gone: [] };
    const definitions = new Map(definitionsOf(state).map((d) => [d.id, d]));
    const reposed = edited.filter((piece) => hasNewPose(piece, beforeOf.get(piece.id)));
    const recoloured = edited.filter((piece) => !hasNewPose(piece, beforeOf.get(piece.id)));
    const after = new Map(reposed.map((piece) => [piece.id, piece]));
    for (const piece of removed) after.set(piece.id, null);
    const copies = copiesOf(reposed.concat(removed), new Map(grids.map((grid) => [grid.id, grid])), definitions, isGiven);
    const touchedCount = new Map();
    for (const { definition } of copies) touchedCount.set(definition.id, (touchedCount.get(definition.id) || 0) + 1);
    if (copies.some((copy) => !copy.isWhole && touchedCount.get(copy.definition.id) > 1)) return refusal(ONE_BLOCK_AT_A_TIME);
    const newCells = new Map(), gone = [];
    for (const copy of copies.filter((c) => c.isWhole)) {
      const pieces = editedPieces(copy, after), kept = pieces.filter(Boolean);
      let cell = {};
      if (kept.length) {
        const made = kept.length === pieces.length ? copyOf(copy, pieces) : refusal(RESHAPED);
        if (!made.ok) return made;
        cell = { ...copy.cell, copy: made.copy };
      } else {
        gone.push(...Object.values(copy.cell.ids));
      }
      newCells.set(copy.cell, cell);
    }
    const dropped = new Map();
    for (const copy of copies.filter((c) => !c.isWhole)) {
      const followed = followedPart(copy, after, state.shapes);
      if (!followed.ok) return followed;
      definitions.set(copy.definition.id, followed.definition);
      if (followed.dropped.size) dropped.set(copy.definition.id, followed.dropped);
    }
    for (const piece of recoloured) {
      const definition = definitions.get(piece.block.id), before = beforeOf.get(piece.id);
      const parts = definition.parts.map((part) => (part.id === piece.block.part ? recolouredPart(part, piece, before) : part));
      definitions.set(definition.id, { ...definition, parts });
    }
    const cellAfter = (cell, partIds) => {
      if (newCells.has(cell)) return newCells.get(cell);
      if (!partIds || !cell.copy) return cell;
      const ids = { ...cell.ids };
      for (const partId of partIds) {
        if (hasOwn(ids, partId)) gone.push(ids[partId]);
        delete ids[partId];
      }
      return { ...cell, ids };
    };
    const isEdited = (grid) => dropped.has(grid.block) || grid.cells.some((cell) => newCells.has(cell));
    const editedGrids = grids.some(isEdited)
      ? grids.map((grid) => (isEdited(grid) ? { ...grid, cells: grid.cells.map((cell) => cellAfter(cell, dropped.get(grid.block))) } : grid))
      : grids;
    const blocks = definitionsOf(state).some((d) => definitions.get(d.id) !== d) ? definitionsOf(state).map((d) => definitions.get(d.id)) : state.blocks;
    return { ok: true, blocks, grids: editedGrids, gone: gone.filter(isLaidId) };
  }

  // ---------------------------------------------------------------- reading an edited part back (design §9.1)
  // editedCopies' and copyOf's refusals, and the maths of a part read back from its edited piece.

  const ONE_BLOCK_AT_A_TIME = "Change one block's pieces at a time: the change is made in every linked block";
  const RESHAPED = 'Linked blocks keep their size and shape: to make them bigger, use Resize the quilt, or unlink them first.';

  // True when `after` gives the piece a new shape, place, turn, mirror or size, read as Q.geo reads them. A new fabric
  // or print placement is not a new pose.
  const hasNewPose = (after, before) =>
    after.shapeId !== before.shapeId || after.x !== before.x || after.y !== before.y ||
    angleOf(after) !== angleOf(before) || flipOf(after.flipX) !== flipOf(before.flipX) ||
    flipOf(after.flipY) !== flipOf(before.flipY) || Q.geo.pieceScale(after) !== Q.geo.pieceScale(before);

  // The part a piece is when laid at this placement: lay read backwards, the placement known. Its id is the part's.
  function partFromPiece(definition, part, piece, { x, y, rotation, flipX, flipY }) {
    const [dx, dy] = Q.geo.rotateAround([piece.x - x, piece.y - y], [0, 0], -rotation);
    return {
      id: part.id,
      shapeId: piece.shapeId,
      x: Q.geo.round(flipX * dx + definition.width / 2),
      y: Q.geo.round(flipY * dy + definition.height / 2),
      rotation: Q.geo.normAngle(flipX * flipY * (angleOf(piece) - rotation)),
      flipX: flipOf(piece.flipX) * flipX,
      flipY: flipOf(piece.flipY) * flipY,
      scale: Q.geo.pieceScale(piece),
    };
  }

  // True when the part's outline, laid in its block's own frame, lies within the block's rectangle to within NEAR: its
  // centre alone is not enough, as a 3″ square moved 1″ past the edge keeps its centre inside. A part on a shape the
  // library lacks is never drawn, so it has nothing to leave the rectangle with.
  function isInsideBlock(definition, part, shapes) {
    const shape = shapes.find((s) => s.id === part.shapeId);
    if (!shape) return true;
    const box = Q.geo.bounds(Q.geo.pieceWorldPoints(part, shape));
    return box.minX >= -NEAR && box.minY >= -NEAR && box.maxX <= definition.width + NEAR && box.maxY <= definition.height + NEAR;
  }

  // ---------------------------------------------------------------- copies, shapes and sizes
  // What removing a shape from the library and Resize the quilt do to the definitions, for the changes Q.quiltEdits and
  // Q.resizeDesign work out.

  // The definitions without the parts cut from the shape, as removing it from the library leaves them; a definition left
  // with no part is dropped. The definitions as given when none has a part cut from it.
  function withoutShapeParts(blocks, shapeId) {
    const isOfShape = (part) => part.shapeId === shapeId;
    const holdsShape = (definition) => definition.parts.some(isOfShape);
    if (!(blocks || []).some(holdsShape)) return blocks;
    return blocks
      .map((definition) => (holdsShape(definition) ? { ...definition, parts: definition.parts.filter((part) => !isOfShape(part)) } : definition))
      .filter((definition) => definition.parts.length);
  }

  // The definitions at factor times their size, as Resize the quilt scales every piece: its parts' places rounded with
  // Q.geo.round, their scales and the block's sides not, so every placed block stays intact, and a plain block or setting
  // triangle sized by the block cuts as a part of the same size does.
  function scaledDefinitions(blocks, factor) {
    const placed = (length) => Q.geo.round(length * factor);
    return blocks.map((definition) => ({
      ...definition,
      width: definition.width * factor,
      height: definition.height * factor,
      parts: definition.parts.map((part) => ({ ...part, x: placed(part.x), y: placed(part.y), scale: part.scale * factor })),
    }));
  }

  // ---------------------------------------------------------------- opening
  // A quilt file or saved quilt may come from anywhere, or from an older version whose edits know nothing of links. Its
  // blocks are checked in four steps, as QUILT_FORMAT.md's Linked blocks section sets out: the definitions, then the
  // links, then each placed block, then the definitions no placed block uses. Every lookup by an id from the file is a
  // Map or a Set.

  // Every id is read by the format's Identifier, as Q.store reads them; an id used as a key must also not name an
  // object's prototype. Q.geo loads before this file.
  const { isIdentifier, isPrototypeName, isPlainObject } = Q.geo;
  const isOwnId = (id) => isIdentifier(id) && !isPrototypeName(id);

  const isFlip = (value) => value === 1 || value === -1;
  const isSide = (n) => typeof n === 'number' && n > 0 && n <= LIMITS.side;
  const isPartScale = (n) => typeof n === 'number' && n > 0 && n <= Q.geo.MAX_PIECE_SCALE;
  // The schema's rule: text of 1 to LIMITS.nameLength characters, one at least not a space. Kept as written; the Repeat
  // dialog trims what is typed before it saves a name.
  const isBlockName = (name) => typeof name === 'string' && isNameShortEnough(name) && /\S/.test(name);

  // A part of a definition, its id not among partIds (the parts before it) and its shape among shapeIds.
  const isPart = (part, partIds, shapeIds) =>
    isPlainObject(part) && isOwnId(part.id) && !partIds.has(part.id) && shapeIds.has(part.shapeId) &&
    Q.geo.isCoordinate(part.x) && Q.geo.isCoordinate(part.y) && Number.isFinite(part.rotation) &&
    isFlip(part.flipX) && isFlip(part.flipY) && isPartScale(part.scale);

  function arePartsUsable(parts, shapeIds) {
    if (!Array.isArray(parts) || parts.length < 1 || parts.length > LIMITS.parts) return false;
    const partIds = new Set();
    for (const part of parts) {
      if (!isPart(part, partIds, shapeIds)) return false;
      partIds.add(part.id);
    }
    return true;
  }

  const isDefinition = (definition, shapeIds) =>
    isPlainObject(definition) && isOwnId(definition.id) && isBlockName(definition.name) &&
    isSide(definition.width) && isSide(definition.height) && arePartsUsable(definition.parts, shapeIds);

  // Step 1: the definitions kept, by id, in their order. Only the first LIMITS.definitions entries of the list are read;
  // a definition is kept whole or dropped whole, and an id is taken by the first definition kept with it.
  function usableDefinitions(blocks, shapes) {
    const kept = new Map();
    if (!Array.isArray(blocks)) return kept;
    const shapeIds = new Set(shapes.map((shape) => shape.id));
    for (const definition of blocks.slice(0, LIMITS.definitions)) {
      if (isDefinition(definition, shapeIds) && !kept.has(definition.id)) kept.set(definition.id, definition);
    }
    return kept;
  }

  // A piece's block field: exactly an id, a placed id and a part id, each an Identifier, the placed id not a prototype
  // name (definition and part ids are looked up among those kept, which hold none).
  const LINK_FIELDS = ['id', 'placed', 'part'];
  const isLink = (link) =>
    isPlainObject(link) && Object.keys(link).length === LINK_FIELDS.length &&
    LINK_FIELDS.every((key) => hasOwn(link, key) && isIdentifier(link[key])) && !isPrototypeName(link.placed);

  // Step 2: the pieces whose link names a kept definition and one of its parts, on the piece's own shape, grouped by
  // placed block in drawing order: '<definition id>|<placed id>' to { definition, placedId, members }, each member
  // { piece, part }. Every other piece with a block field of its own is unlinked: fates maps it to null.
  function linkedGroups(pieces, definitions, fates) {
    const partOf = partFinder(definitions), groups = new Map();
    for (const piece of pieces) {
      if (!hasOwn(piece, 'block')) continue;
      const link = piece.block, definition = isLink(link) ? definitions.get(link.id) : undefined;
      const part = definition && partOf(link.id, link.part);
      if (!part || part.shapeId !== piece.shapeId) {
        fates.set(piece, null);
        continue;
      }
      const key = groupKey(link);
      if (!groups.has(key)) groups.set(key, { definition, placedId: link.placed, members: [] });
      groups.get(key).members.push({ piece, part });
    }
    return groups;
  }

  // Two placements agree when their centres lie within NEAR each way, their angles within NEAR_ANGLE round the circle,
  // and their flips are the same.
  const agrees = (a, b) =>
    Math.abs(a.x - b.x) <= NEAR && Math.abs(a.y - b.y) <= NEAR && areAnglesNear(a.rotation, b.rotation) &&
    a.flipX === b.flipX && a.flipY === b.flipY;

  // A placement's cell: its centre and angle rounded to whole steps of the tolerances, the angle's steps running 0 to
  // ANGLE_STEPS - 1 round the circle, and its flips. Two placements that agree lie in the same cell or next-door ones,
  // the angle's last step being next door to its first: NEXT_DOOR is every step of one or none on x, y and the angle.
  const ANGLE_STEPS = Math.round(360 / NEAR_ANGLE);
  const ONE_STEP = [-1, 0, 1];
  const NEXT_DOOR = ONE_STEP.flatMap((dx) => ONE_STEP.flatMap((dy) => ONE_STEP.map((da) => [dx, dy, da])));
  const cellOf = (placement) => [Math.round(placement.x / NEAR), Math.round(placement.y / NEAR), Math.round(placement.rotation / NEAR_ANGLE) % ANGLE_STEPS];
  const cellKey = ([x, y, a], { flipX, flipY }) => x + ',' + y + ',' + a + ',' + flipX + ',' + flipY;
  const nearbyCellKeys = (placement) => {
    const [x, y, a] = cellOf(placement);
    return NEXT_DOOR.map(([dx, dy, da]) => cellKey([x + dx, y + dy, (a + da + ANGLE_STEPS) % ANGLE_STEPS], placement));
  };

  // The members of one placed id in buckets: each joins the earliest bucket whose first member's placement its own agrees
  // with, searched in its cell and the next-door ones, or starts one. In time that grows with the members, not their
  // square. Each bucket: { placement, order, members, firsts }, firsts its earliest member for each part id.
  function bucketsOf(definition, members) {
    const buckets = [], byCell = new Map();
    for (const member of members) {
      const placement = placementOf(definition, member.part, member.piece);
      let bucket = null;
      for (const key of nearbyCellKeys(placement)) {
        for (const found of byCell.get(key) || []) {
          if ((!bucket || found.order < bucket.order) && agrees(found.placement, placement)) bucket = found;
        }
      }
      if (!bucket) {
        bucket = { placement, order: buckets.length, members: [], firsts: new Map() };
        buckets.push(bucket);
        const key = cellKey(cellOf(placement), placement);
        byCell.set(key, (byCell.get(key) || []).concat(bucket));
      }
      bucket.members.push(member);
      if (!bucket.firsts.has(member.part.id)) bucket.firsts.set(member.part.id, member);
    }
    return buckets;
  }

  // Step 3 for one placed id. Its buckets are taken most distinct parts first, then by their first member's place in
  // drawing order. A bucket whose earliest members cover every part and are intact is a placed block: the first keeps
  // the placed id, each later one takes newPlacedId() (fates maps its members to it). Every other member is unlinked
  // (fates maps it to null). True when the placed id still has a placed block.
  function settlePlacedId({ definition, placedId, members }, newPlacedId, fates) {
    const ranked = bucketsOf(definition, members).sort((a, b) => b.firsts.size - a.firsts.size || a.order - b.order);
    let isPlaced = false;
    for (const { members: bucketMembers, firsts } of ranked) {
      const set = [...firsts.values()];
      const isBlock = set.length === definition.parts.length && isIntact(definition, set.map((member) => member.piece));
      const placed = isBlock && (isPlaced ? newPlacedId() : placedId);
      for (const member of bucketMembers) {
        if (!isBlock || firsts.get(member.part.id) !== member) fates.set(member.piece, null);
        else if (placed !== placedId) fates.set(member.piece, placed);
      }
      isPlaced = isPlaced || isBlock;
    }
    return isPlaced;
  }

  const withoutBlocks = ({ blocks, ...rest }) => rest;

  // Step 4: the quilt holding only the kept definitions whose ids are in placedIds, in their order, and no blocks key when
  // there are none. The quilt as given when that is the list it holds.
  function withPlacedDefinitions(quilt, definitions, placedIds) {
    const kept = [...definitions.values()].filter((definition) => placedIds.has(definition.id));
    const { blocks } = quilt;
    if (!kept.length) return hasOwn(quilt, 'blocks') ? withoutBlocks(quilt) : quilt;
    const isAsGiven = Array.isArray(blocks) && blocks.length === kept.length && kept.every((definition, i) => definition === blocks[i]);
    return isAsGiven ? quilt : { ...quilt, blocks: kept };
  }

  // The quilt's blocks and the pieces' links as an open keeps them, with shapes the library the quilt opens with: the
  // definitions it can use and that a placed block uses, and the links of placed blocks that are whole and intact, a
  // second whole block on one placed id (an older version's paste) given a placed id of its own. { quilt, pieces }, each
  // the one given when nothing in it changed, and each piece the one given when its link did not. Every piece that loses
  // its link is counted in repairs.blockPiecesUnlinked; nothing else is.
  function repairBlocks(quilt, pieces, shapes, repairs) {
    if (!hasOwn(quilt, 'blocks') && !pieces.some((piece) => hasOwn(piece, 'block'))) return { quilt, pieces };
    const definitions = usableDefinitions(quilt.blocks, shapes);
    const fates = new Map();
    const groups = linkedGroups(pieces, definitions, fates);
    const newPlacedId = placedIdCounter([...groups.values()].map((group) => group.placedId));
    const placedIds = new Set();
    for (const group of groups.values()) {
      if (settlePlacedId(group, newPlacedId, fates)) placedIds.add(group.definition.id);
    }
    for (const fate of fates.values()) if (fate === null) repairs.blockPiecesUnlinked += 1;
    return {
      quilt: withPlacedDefinitions(quilt, definitions, placedIds),
      pieces: fates.size ? pieces.map((piece) => (fates.has(piece) ? relinked(piece, fates.get(piece)) : piece)) : pieces,
    };
  }

  Q.blocks = {
    LIMITS,
    NEAR,
    NEAR_ANGLE,
    definitionFrom,
    lay,
    placementOf,
    placedBlocks,
    isIntact,
    blockTurnOf,
    nextBlockName,
    // Q.layoutChecks reads a stored block's name by the format's rule.
    isBlockName,
    hasRepeatablePiece,
    repeat,
    // Q.laying lays an on-point grid's cells and setting triangles by it, and each copy at its settled placement.
    onPointLaying,
    settledPlacement,
    unlink,
    unlinkGrid,
    // Q.quiltEdits names a 1 × 1 grid a duplicated or pasted whole block makes by it.
    freshGridId,
    // Q.quiltEdits' piecesChange writes an edit of copies' pieces through it, and refuses with these words.
    editedCopies,
    hasNewPose,
    // The maths of a part read back from a piece, and of a part kept inside its block's rectangle.
    partFromPiece,
    isInsideBlock,
    // The turns at which a copy covers its cell (§11 step 8): Q.layoutChecks reads a stored copy by them, and
    // Q.quiltEdits and Q.v1Upgrade make a lone whole block a 1 × 1 grid.
    coveringTurn,
    coveringGrid,
    BLOCKS_STAY,
    RESHAPED,
    ONE_BLOCK_AT_A_TIME,
    withoutShapeParts,
    scaledDefinitions,
    repairBlocks,
  };
})((window.Q = window.Q || {}));
