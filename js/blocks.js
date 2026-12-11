/* Linked blocks. A definition in quilt.blocks holds a block's geometry once: { id, name, width, height, parts }, each part
 * { id, shapeId, x, y, rotation, flipX, flipY, scale } with x and y its piece's box centre from the block's top left. A
 * placed block is the pieces whose block field reads { id: <definition id>, placed: <placed id>, part: <part id> };
 * its place is not stored but read from any one of its pieces. Fabric stays on each piece. Pure: nothing here reads
 * the store. */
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

  // ---------------------------------------------------------------- definitions and placements
  // The pieces, in the given order, as a definition measured from the top left corner of box ({ minX, minY, w, h }).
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
  const definitionsOf = (quilt) => quilt.blocks || [];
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
    const definitions = new Map(definitionsOf(state.quilt).map((d) => [d.id, d]));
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

  const placedIdsOf = (pieces) => pieces.filter((piece) => piece.block).map((piece) => piece.block.placed);
  const nextPlacedId = (state) => placedIdCounter(placedIdsOf(state.pieces))();

  // The given ids, and with each given linked piece the same part of every placed block of its definition: in drawing
  // order, each once. With no linked piece among them, the given ids as they are.
  function partSiblings(state, ids) {
    // Each definition's ids of the parts a given piece is linked as. Looked up by two keys, not one joined string: the
    // second pass reads every piece of the quilt.
    const given = new Set(ids), linkedParts = new Map();
    for (const piece of state.pieces) {
      const link = piece.block;
      if (!link || !given.has(piece.id)) continue;
      if (!linkedParts.has(link.id)) linkedParts.set(link.id, new Set());
      linkedParts.get(link.id).add(link.part);
    }
    if (!linkedParts.size) return Array.from(ids);
    const isLinkedPart = (link) => linkedParts.has(link.id) && linkedParts.get(link.id).has(link.part);
    return state.pieces.filter((piece) => given.has(piece.id) || (piece.block && isLinkedPart(piece.block))).map((piece) => piece.id);
  }

  // ---------------------------------------------------------------- reading
  // For readers outside this file that see a linked piece in its placed block's own frame, so that only this file reads
  // the block format.

  // (piece) => the turn of its placed block in degrees, as placementOf reads it from the piece; 0 for a plain piece and
  // for one whose link names a definition or part the quilt lacks. The template's grain arrow reads a piece's turn less
  // this (design call D3-21), so a block set on point is cut as an ordinary block. The quilt's definitions are indexed
  // when this is called, so a caller asking of many pieces calls it once.
  function blockTurnOf(state) {
    const definitions = new Map(definitionsOf(state.quilt).map((definition) => [definition.id, definition]));
    const partOf = partFinder(definitions);
    return (piece) => {
      const link = piece.block, part = link && partOf(link.id, link.part);
      return part ? placementOf(definitions.get(link.id), part, piece).rotation : 0;
    };
  }

  // ---------------------------------------------------------------- the quilt as a grid of blocks
  // Sashing starts with the blocks' counts when the quilt is a grid of one definition's cells (design call D3-20): it
  // then moves each cell's pieces rigidly, so every link stays. Q.quiltChecks loads after this file, so it is read when
  // the grid is worked out.

  // The whole number a count of blocks is within NEAR, or 0 when there is none from 1 up.
  function wholeCount(count) {
    const whole = Math.round(count);
    return whole >= 1 && Math.abs(count - whole) <= NEAR ? whole : 0;
  }

  // The index of the grid line a length from the quilt's edge lies on, within NEAR, among the `count` lines from 0 that
  // start a cell `size` long; -1 when it lies on none of them.
  function gridLine(length, size, count) {
    const line = Math.round(length / size);
    return line >= 0 && line < count && Math.abs(length - line * size) <= NEAR ? line : -1;
  }

  // True when a placed block at this placement covers its cell, its mirror whatever it is: turned a quarter turn, or a
  // half one, and square when turned on its side. Turned by any other angle it reaches into the cells round it.
  function coversItsCell(definition, { rotation }) {
    const quarters = Math.round(rotation / 90);
    if (!areAnglesNear(rotation, quarters * 90)) return false;
    return quarters % 2 === 0 || isSquare({ w: definition.width, h: definition.height });
  }

  // { across, down } when the quilt is exactly a grid of one definition's cells, each its width by its height from the
  // quilt's top left, else null. Every cell holds exactly one of: a whole placed block of the definition, whatever its
  // turn or mirror, covering the cell with its centre at the cell's centre; or one plain piece whose box is the cell
  // (Alternate's plain blocks). Every piece is in one such cell, and at least one cell holds a placed block. Every
  // length is compared within NEAR, and the counts too.
  function blocksGrid(state) {
    const placed = [...placedBlocks(state).values()];
    if (!placed.length) return null;
    const { definition } = placed[0], { width, height } = definition;
    const across = wholeCount(state.quilt.width / width), down = wholeCount(state.quilt.height / height);
    if (!across || !down) return null;
    // Each cell, numbered row by row, takes one thing; false for a cell off the grid or already taken.
    const taken = new Set();
    const take = (col, row) => {
      const cell = row * across + col;
      if (col < 0 || row < 0 || taken.has(cell)) return false;
      taken.add(cell);
      return true;
    };
    const inBlocks = new Set();
    for (const { definition: its, pieces } of placed) {
      if (its !== definition || !isIntact(definition, pieces)) return null;
      // Intact, so the pieces come one per part, in part order.
      const placement = placementOf(definition, definition.parts[0], pieces[0]);
      const col = gridLine(placement.x - width / 2, width, across), row = gridLine(placement.y - height / 2, height, down);
      if (!coversItsCell(definition, placement) || !take(col, row)) return null;
      for (const piece of pieces) inBlocks.add(piece);
    }
    const plain = state.pieces.filter((piece) => !inBlocks.has(piece));
    // A piece with no outline to read has no box, so it is in no cell.
    const items = Q.quiltChecks.readable({ shapes: state.shapes, pieces: plain });
    if (items.length !== plain.length) return null;
    for (const { box } of items) {
      const col = gridLine(box.minX, width, across), row = gridLine(box.minY, height, down);
      const isCell = col === gridLine(box.maxX - width, width, across) && row === gridLine(box.maxY - height, height, down);
      if (!isCell || !take(col, row)) return null;
    }
    return taken.size === across * down ? { across, down } : null;
  }

  // ---------------------------------------------------------------- edits
  // Repeat and Unlink work out a change with Q.quiltEdits.changeWith, for Q.quiltEdits.applyChange to apply; followParts,
  // blockRefusal and withBlocksPruned are three of the steps applyChange takes. Q.borders, Q.quiltChecks and
  // Q.quiltEdits load after this file, so they are read when a change is worked out.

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

  // 'Block' and one more than the largest number among the definitions named Block <n>, so Block 1 when there are none.
  const NUMBERED_NAME = /^Block (\d+)$/;
  function nextBlockName(quilt) {
    let largest = 0;
    for (const definition of definitionsOf(quilt)) {
      const match = NUMBERED_NAME.exec(definition.name);
      if (match) largest = Math.max(largest, Number(match[1]));
    }
    return 'Block ' + (largest + 1);
  }

  // count placed ids, counting up from the next one the quilt has free.
  function newPlacedIds(state, count) {
    const newPlacedId = placedIdCounter(placedIdsOf(state.pieces));
    return Array.from({ length: count }, () => newPlacedId());
  }

  // Where the grid's top left corner goes, and the quilt's size after (Call D3-7). A block that is the whole quilt moves
  // to the canvas's corner and the quilt becomes the grid's size; otherwise the grid starts at the block, and the quilt
  // grows only as far as the grid reaches and never shrinks.
  function gridOf(state, box, isWholeQuilt, { across, down }) {
    const left = isWholeQuilt ? 0 : box.minX, top = isWholeQuilt ? 0 : box.minY;
    const right = Q.geo.round(left + across * box.w), bottom = Q.geo.round(top + down * box.h);
    const { width, height } = state.quilt;
    return isWholeQuilt
      ? { left, top, width: right, height: bottom }
      : { left, top, width: Math.max(width, right), height: Math.max(height, bottom) };
  }

  // The layouts Repeat lays (design section 1.6); any other is laid straight. Turned spins the blocks as a pinwheel in
  // each two by two, by PINWHEEL_TURNS[row % 2][col % 2]; Alternate puts a plain block, one rectangle piece the block's
  // size, where row + col is odd.
  const LAYOUTS = ['straight', 'turned', 'alternate'];
  const PINWHEEL_TURNS = [[0, 90], [270, 180]];
  const PLAIN_BLOCK_WORD = 'Plain';
  const layoutOf = (answers) => (LAYOUTS.includes(answers.layout) ? answers.layout : 'straight');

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
  // A laying is what Repeat lays, worked out before a piece is made: width and height, the quilt's size after it; cells,
  // in the order they are laid, each a placed block's { placement } or a plain block's { plainBox } ({ left, top, w, h }),
  // the first always the selection's own block; and triangles, the setting triangles, each { kind, size, x, y,
  // rotation }: a shape of kind.type and that size, its box's centre at (x, y).
  const isPlacedBlock = (cell) => Boolean(cell.placement);

  // The layout's grid of cells, each the block's size, from gridOf's corner, and no setting triangle.
  function gridLaying(state, box, isWholeQuilt, layout, counts) {
    const grid = gridOf(state, box, isWholeQuilt, counts);
    const plainSize = { w: Q.geo.round(box.w), h: Q.geo.round(box.h) };
    const cells = cellsOf(layout, counts).map(({ row, col, isPlain, rotation }) => (isPlain
      ? { plainBox: { left: grid.left + col * box.w, top: grid.top + row * box.h, ...plainSize } }
      : { placement: { x: grid.left + (col + 0.5) * box.w, y: grid.top + (row + 0.5) * box.h, rotation, flipX: 1, flipY: 1 } }));
    return { width: grid.width, height: grid.height, cells, triangles: [] };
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

  // Refusals 5 to 9 of the Repeat dialog, once the block is measured: its size, which the repair on open keeps to,
  // Sashing's limits on the quilt's size and the pieces one change adds, the cap on definitions, and a selection holding
  // a linked piece. { selected, blockPieces, box, laying }: the selection, the pieces that become the block, its box and
  // what Repeat lays. The pieces added are every placed block's but the first's, the plain blocks and the setting
  // triangles.
  function layoutRefusal(state, { selected, blockPieces, box, laying }) {
    const f = Q.cutPlan.formatInches;
    if (box.w > LIMITS.side || box.h > LIMITS.side)
      return refusal(`A linked block is at most ${LIMITS.side}″ each way: these pieces span ${f(box.w)} × ${f(box.h)}`);
    const tooBig = Q.borders.tooBig(laying.width, laying.height);
    if (tooBig) return tooBig;
    const placedCount = laying.cells.filter(isPlacedBlock).length, plainCount = laying.cells.length - placedCount;
    const newPieces = (placedCount - 1) * blockPieces.length + plainCount + laying.triangles.length;
    if (newPieces > Q.borders.MAX_NEW_PIECES) return refusal(`That would add ${newPieces} pieces: use fewer blocks`);
    if (definitionsOf(state.quilt).length >= LIMITS.definitions)
      return refusal(`A quilt holds at most ${LIMITS.definitions} different linked blocks: unlink some first`);
    if (selected.some((piece) => piece.block)) return refusal('Unlink the blocks first');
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

  // True when Repeat can lay a block from these pieces: at least one has an outline the quilt checks can read.
  const hasRepeatablePiece = (state, pieces) => readableShapeIds(state, pieces).size > 0;

  const NOTHING_TO_REPEAT = 'These pieces have a missing or unreadable shape, so there is no block to repeat';

  // The given pieces, in drawing order, become a definition and its first placed block, and the other blocks are laid
  // from it as the arrangement says: a change, or { ok: false, message }. answers: { name, across, down, layout,
  // plainFabricId, setting, triangleFabricId }, the counts numbers or null, the name as typed (trimmed here; blank is the
  // next Block number), the layout one of LAYOUTS, the setting 'straight' or ON_POINT (which ignores the layout and the
  // plain blocks' fabric), and each fabric an id or null for Choose later.
  // Only the selected pieces with an outline the quilt checks can read become the block: a piece on a shape the library
  // lacks, or whose outline cannot be read, is never drawn or measured, and the open drops a definition with a part on
  // a missing shape. Such pieces stay where they are, plain. The block is the whole quilt (Call D3-7) only when the
  // selection holds every piece of the quilt: a piece left out may still be drawn (a flat shape is a line a click
  // selects), and a quilt never shrinks round a partial selection. Right after the answers' refusals come, in this order
  // (design section 1.9), On point's refusal of a selection that is not the whole quilt and the refusal of the block's
  // shape, whenever there is a block to measure. Refusal 10 is checked before refusals 5 to 9 because, without a
  // readable piece, there is no block to measure.
  function repeat(state, ids, answers, uid) {
    const { across, down } = answers;
    const typedName = typeof answers.name === 'string' ? answers.name.trim() : '';
    const answered = answersRefusal(typedName, across, down);
    if (answered) return refusal(answered);
    const arrangement = arrangementOf(answers);
    const given = new Set(ids);
    const selected = state.pieces.filter((piece) => given.has(piece.id));
    const isWholeQuilt = selected.length === state.pieces.length;
    if (arrangement === ON_POINT && !isWholeQuilt) return refusal(ON_POINT_WHOLE_QUILT);
    const readable = readableShapeIds(state, selected);
    const blockPieces = selected.filter((piece) => readable.has(piece.shapeId));
    const box = blockPieces.length ? Q.borders.piecesBox({ ...state, pieces: blockPieces }) : null;
    const misshapen = box && blockShapeRefusal(arrangement, box);
    if (misshapen) return misshapen;
    if (blockPieces.length > LIMITS.parts) return refusal(`A linked block holds at most ${LIMITS.parts} pieces: select fewer`);
    if (!blockPieces.length) return refusal(NOTHING_TO_REPEAT);
    const laying = arrangement === ON_POINT ? onPointLaying(box, answers) : gridLaying(state, box, isWholeQuilt, arrangement, answers);
    const refused = layoutRefusal(state, { selected, blockPieces, box, laying });
    if (refused) return refused;
    const definition = definitionFrom(blockPieces, box, { id: uid('blk'), name: typedName || nextBlockName(state.quilt) });
    const fabrics = { plain: answers.plainFabricId, triangles: answers.triangleFabricId };
    return repeatedChange(state, { blockPieces, definition, laying, fabrics }, uid);
  }

  // The placement a block laid at `placement` is read back at from its first part (placementsOf): lay rounds to 4
  // places, so the two can differ by a rounding step: on point at a turn that is not a quarter turn, and at any turn
  // when the block's box edge sits on a half step. Repeat lays each block
  // at this one, a fixed point of laying and reading back, so the first followed edit lays the untouched pieces exactly
  // where they are and keeps them the same objects (laidAgain).
  function settledPlacement(definition, placement) {
    const [first] = definition.parts;
    return placementOf(definition, first, lay(definition, first, placement));
  }

  // A piece with nothing shared with it, its print placement included, as Duplicate copies.
  const deepCopy = (piece) => JSON.parse(JSON.stringify(piece));

  // The change Repeat makes from the laying: the block's pieces laid at the first cell's settled placement as its first
  // placed block, keeping their ids, then, after every old piece, the other cells' pieces in their order and the setting
  // triangles. A placed block's pieces come in part order, each with the fabric and print placement of its part's piece;
  // a plain block is one rectangle piece the block's size, on a shape Q.borders.rectangleMaker finds or makes. Plain
  // blocks and setting triangles take their fabrics' ids (fabrics: { plain, triangles }) when the quilt holds them.
  // Placed ids go to the placed blocks only, in the same order. The change counts the placed and plain blocks and the
  // side and corner triangles, for the Repeat dialog's line.
  function repeatedChange(state, { blockPieces, definition, laying, fabrics }, uid) {
    const blockCells = laying.cells.filter(isPlacedBlock), plainCount = laying.cells.length - blockCells.length;
    const placedIds = newPlacedIds(state, blockCells.length);
    const placedIdOf = new Map(blockCells.map((cell, i) => [cell, placedIds[i]]));
    // The placed block of a cell, each part's piece laid from pieceOf(i), the piece it starts from, and linked.
    const layBlock = (cell, pieceOf) => {
      const placement = settledPlacement(definition, cell.placement);
      return definition.parts.map((part, i) =>
        ({ ...pieceOf(i), ...lay(definition, part, placement), block: { id: definition.id, placed: placedIdOf.get(cell), part: part.id } }));
    };
    const firstLaid = layBlock(laying.cells[0], (i) => blockPieces[i]);
    const firstBlock = new Map(blockPieces.map((piece, i) => [piece, firstLaid[i]]));
    const plainBlocks = plainCount ? Q.borders.rectangleMaker(state, uid) : null;
    const plainFabric = Q.borders.knownFabric(state, fabrics.plain);
    const laid = laying.cells.slice(1).flatMap((cell) => (isPlacedBlock(cell)
      ? layBlock(cell, (i) => ({ ...deepCopy(blockPieces[i]), id: uid('pc') }))
      : [plainBlocks.rectanglePiece(PLAIN_BLOCK_WORD, cell.plainBox, plainFabric)]));
    const triangles = settingTriangles(state, laying.triangles, Q.borders.knownFabric(state, fabrics.triangles), uid);
    const added = laid.concat(triangles.pieces);
    const trianglesOf = (kind) => laying.triangles.filter((triangle) => triangle.kind === kind).length;
    const { width, height } = state.quilt;
    return Q.quiltEdits.changeWith(state, {
      quilt: {
        blocks: [...definitionsOf(state.quilt), definition],
        ...(laying.width === width ? {} : { width: laying.width }),
        ...(laying.height === height ? {} : { height: laying.height }),
      },
      shapes: (plainBlocks ? plainBlocks.made : []).concat(triangles.made),
      pieces: state.pieces.map((piece) => firstBlock.get(piece) || piece).concat(added),
      added: added.map((piece) => piece.id),
      placedCount: blockCells.length,
      plainCount,
      sideCount: trianglesOf(SIDE_TRIANGLE),
      cornerCount: trianglesOf(CORNER_TRIANGLE),
    });
  }

  // The setting triangles' pieces, plain, in this fabric: each on the library's shape of its outline when the library
  // has one (only a shape with a clean outline counts, as for a border's strips), else on a shape made once and named by
  // its kind and its size to 3 places, as a border's strips are. { pieces, made }, made the new shapes.
  function settingTriangles(state, triangles, fabricId, uid) {
    if (!triangles.length) return { pieces: [], made: [] };
    const known = state.shapes.filter((shape) => Q.cutPlan.cleanOutline(shape.points) !== null);
    const { shapeFor, made } = Q.quiltEdits.shapeMaker(known, uid);
    const pieces = triangles.map(({ kind, size, x, y, rotation }) => {
      const shape = shapeFor(kind.type, { size }, () => `${kind.word} ${+size.toFixed(3)}`);
      return { id: uid('pc'), shapeId: shape.id, x: Q.geo.round(x), y: Q.geo.round(y), rotation, flipX: 1, flipY: 1, scale: 1, fabricId, fill: {} };
    });
    return { pieces, made };
  }

  // A piece's own fields but its link.
  const unlinked = ({ block, ...plain }) => plain;
  // The piece linked as the same part of placed block `placed`, or with no link when placed is null.
  const relinked = (piece, placed) => (placed === null ? unlinked(piece) : { ...piece, block: { ...piece.block, placed } });

  // Every placed block whose pieces are all among the ids loses its links; a placed block only partly among them stays
  // linked. The pieces stay where they are. Definitions left unplaced are pruned by applyChange (withBlocksPruned).
  function unlink(state, ids) {
    const given = new Set(ids), freed = new Set();
    for (const { pieces } of placedBlocks(state).values()) {
      if (pieces.every((piece) => given.has(piece.id))) for (const piece of pieces) freed.add(piece);
    }
    if (!freed.size) return Q.quiltEdits.changeWith(state, {});
    return Q.quiltEdits.changeWith(state, { pieces: state.pieces.map((piece) => (freed.has(piece) ? unlinked(piece) : piece)) });
  }

  // The quilt's blocks once the change is applied: the change's own list when it gives one (undefined takes it off).
  const blocksAfter = (change, state) => (change.quilt && hasOwn(change.quilt, 'blocks') ? change.quilt.blocks : state.quilt.blocks);
  const definitionsById = (definitions) => new Map((definitions || []).map((definition) => [definition.id, definition]));

  // The linked pieces among `pieces` whose placed block is one of `keys`, by '<definition id>|<placed id>'.
  function piecesOfPlacedBlocks(pieces, keys) {
    const found = new Map();
    for (const piece of pieces) {
      const key = piece.block && groupKey(piece.block);
      if (!key || !keys.has(key)) continue;
      if (found.has(key)) found.get(key).push(piece);
      else found.set(key, [piece]);
    }
    return found;
  }

  const PULLED_APART = 'That would pull a linked block apart: select the whole block, or unlink it first.';
  const RESHAPED = 'Linked blocks keep their size and shape: to make them bigger, use Resize the quilt, or unlink them first.';

  // True when the pieces, all linked as one placed block, are intact by its definition among `definitions` (a Map).
  function isWholeBlock(definitions, pieces) {
    const definition = definitions.get(pieces[0].block.id);
    return Boolean(definition) && isIntact(definition, pieces);
  }

  // A test for "the change was given this piece": one of the ids its edit was given, when it carries them as givenIds
  // (Q.quiltEdits' editPieces does), so a given piece the edit left as it was still counts; else a piece the change
  // replaced or removed, a piece it leaves alone being the same object.
  function givenPieceTest(change) {
    const ids = change.givenIds && new Set(change.givenIds);
    if (ids) return (piece) => ids.has(piece.id);
    const kept = new Set(change.pieces);
    return (piece) => !kept.has(piece);
  }

  // null, or the message refusing a change that would leave a placed block that was intact neither intact nor gone.
  // A change marked layout: false chooses a fabric or a print placement, which no block holds, so it is not looked at.
  // Otherwise only placed blocks holding a piece the change replaced or removed are, a piece being the same object
  // when the change leaves it alone, so a change to plain pieces costs one pass. A touched block the change leaves
  // intact or takes away passes whatever it was before, so only the others are looked at as they were. A block every
  // piece of which the change was given (givenPieceTest) was given a new size or angle whole, even when some of its
  // pieces already had it; else the change took some of its pieces and not the rest.
  function blockRefusal(change, state) {
    if (change.layout === false || change.pieces === state.pieces) return null;
    const kept = new Set(change.pieces), touched = new Set();
    for (const piece of state.pieces) if (piece.block && !kept.has(piece)) touched.add(groupKey(piece.block));
    if (!touched.size) return null;
    const definitionsNow = definitionsById(blocksAfter(change, state)), notWhole = new Set();
    for (const [key, pieces] of piecesOfPlacedBlocks(change.pieces, touched)) {
      if (!isWholeBlock(definitionsNow, pieces)) notWhole.add(key);
    }
    if (!notWhole.size) return null;
    const definitionsBefore = definitionsById(state.quilt.blocks);
    const broken = [...piecesOfPlacedBlocks(state.pieces, notWhole).values()].filter((pieces) => isWholeBlock(definitionsBefore, pieces));
    if (!broken.length) return null;
    const isGiven = givenPieceTest(change);
    return broken.every((pieces) => pieces.every(isGiven)) ? RESHAPED : PULLED_APART;
  }

  // The change with the definitions no piece of its links to taken out of its quilt.blocks; a list left empty becomes
  // blocks: undefined, which applyChange takes off the quilt. The change is given back as it is when nothing is pruned.
  function withBlocksPruned(change, state) {
    const definitions = blocksAfter(change, state);
    if (!Array.isArray(definitions)) return change;
    const linked = new Set();
    for (const piece of change.pieces) if (piece.block) linked.add(piece.block.id);
    const placed = definitions.filter((definition) => linked.has(definition.id));
    if (placed.length && placed.length === definitions.length) return change;
    return { ...change, quilt: { ...change.quilt, blocks: placed.length ? placed : undefined } };
  }

  // ---------------------------------------------------------------- edits that follow (design section 1.6)
  // A move, turn, mirror, Angle, Size or Delete of some but not all pieces of one placed block is made in every placed
  // block of its definition: the edited pieces are read back into their parts, and every placed block is laid again.

  const ONE_BLOCK_AT_A_TIME = "Change one block's pieces at a time: the change is made in every linked block";

  // True when `after` gives the piece a new shape, place, turn, mirror or size, read as Q.geo reads them. A new fabric
  // or print placement is not a new pose.
  const hasNewPose = (after, before) =>
    after.shapeId !== before.shapeId || after.x !== before.x || after.y !== before.y ||
    angleOf(after) !== angleOf(before) || flipOf(after.flipX) !== flipOf(before.flipX) ||
    flipOf(after.flipY) !== flipOf(before.flipY) || Q.geo.pieceScale(after) !== Q.geo.pieceScale(before);

  // Every placed block of the quilt the change was given a piece of (givenPieceTest), by '<definition id>|<placed id>':
  // { definition, size, given }, how many pieces it holds and how many of them were given. One pass over the quilt's
  // pieces, each linked piece keyed once.
  function givenBlocks(state, isGiven) {
    const definitions = definitionsById(state.quilt.blocks), blocks = new Map();
    for (const piece of state.pieces) {
      const link = piece.block, definition = link && definitions.get(link.id);
      if (!definition) continue;
      const key = groupKey(link);
      let block = blocks.get(key);
      if (!block) blocks.set(key, (block = { definition, size: 0, given: 0 }));
      block.size += 1;
      if (isGiven(piece)) block.given += 1;
    }
    for (const [key, block] of blocks) if (!block.given) blocks.delete(key);
    return blocks;
  }

  // How the change touches the `unsettled` placed blocks (keys of `given`, givenBlocks' answer), each looked at piece by
  // piece: a given piece is touched when the change removes it or gives it a new pose. { touched, partly, blocksTouched }:
  //   touched: each touched piece as the quilt holds it to the piece the change puts in its place, null when removed;
  //   partly: by key, { definition, pieces } as the quilt holds them, for each intact placed block some but not all of
  //     whose pieces are touched (one not intact has no placement to read, and is left to blockRefusal);
  //   blocksTouched: by definition id, how many of its placed blocks are touched, in part or whole, the placed blocks
  //     given whole and not unsettled among them.
  function touchedBlocks(change, state, given, unsettled, isGiven) {
    const blocksTouched = new Map(), touched = new Map(), partly = new Map();
    const count = (definition) => blocksTouched.set(definition.id, (blocksTouched.get(definition.id) || 0) + 1);
    for (const [key, { definition }] of given) if (!unsettled.has(key)) count(definition);
    const blocks = piecesOfPlacedBlocks(state.pieces, unsettled), wanted = new Set();
    for (const pieces of blocks.values()) for (const piece of pieces) if (isGiven(piece)) wanted.add(piece.id);
    // A given piece's replacement has its id; one the change leaves alone is itself.
    const afterOf = new Map();
    for (const piece of change.pieces) if (wanted.has(piece.id)) afterOf.set(piece.id, piece);
    for (const [key, pieces] of blocks) {
      const hits = pieces.filter((piece) => isGiven(piece) && (!afterOf.has(piece.id) || hasNewPose(afterOf.get(piece.id), piece)));
      if (!hits.length) continue;
      const { definition } = given.get(key);
      count(definition);
      if (hits.length === pieces.length || !isIntact(definition, pieces)) continue;
      for (const piece of hits) touched.set(piece, afterOf.get(piece.id) || null);
      partly.set(key, { definition, pieces });
    }
    return { touched, partly, blocksTouched };
  }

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

  // The definition as the followed placed block's touched pieces leave it: an edited piece's part takes its new pose in
  // the block's frame, and a removed piece's part is dropped. `pieces` is the placed block as the quilt holds it, intact,
  // with fewer than all of its pieces touched, so the placement is read from one the change leaves alone and at least
  // one part is kept. { definition, placement }, or the refusal of a part that would leave the block's rectangle.
  function followedDefinition(definition, pieces, touched, shapes) {
    const partById = partsById(definition);
    const still = pieces.find((piece) => !touched.has(piece));
    const placement = placementOf(definition, partById.get(still.block.part), still);
    const edited = new Map();
    for (const piece of pieces) {
      if (!touched.has(piece)) continue;
      const after = touched.get(piece), part = partById.get(piece.block.part);
      edited.set(part.id, after && partFromPiece(definition, part, after, placement));
    }
    for (const part of edited.values()) {
      if (part && !isInsideBlock(definition, part, shapes)) {
        const f = Q.cutPlan.formatInches;
        return refusal(`Pieces of a linked block stay inside its ${f(definition.width)} × ${f(definition.height)} rectangle`);
      }
    }
    const parts = definition.parts.filter((part) => edited.get(part.id) !== null).map((part) => edited.get(part.id) || part);
    return { definition: { ...definition, parts }, placement };
  }

  // The pieces with every placed block of the followed definitions laid again from its definition as followed, at
  // `placements` (by '<definition id>|<placed id>'), each piece keeping its id, fabric, print placement and link. A piece
  // whose part was dropped goes; a piece that already lies as laid stays the same object, so the canvas redraws only
  // the pieces that moved.
  function laidAgain(pieces, followed, placements) {
    const partOf = partFinder(followed), result = [];
    for (const piece of pieces) {
      const link = piece.block, placement = link && followed.has(link.id) && placements.get(groupKey(link));
      if (!placement) {
        result.push(piece);
        continue;
      }
      const part = partOf(link.id, link.part);
      if (!part) continue;
      const laid = lay(followed.get(link.id), part, placement);
      result.push(liesExactlyAs(piece, laid) ? piece : { ...piece, ...laid });
    }
    return result;
  }

  // True when the piece holds exactly the pose `laid` gives it.
  const liesExactlyAs = (piece, laid) => Object.keys(laid).every((key) => piece[key] === laid[key]);

  // Each placed block of the definitions' placement, by '<definition id>|<placed id>', read from its first piece in
  // drawing order whose part the definition (as the quilt holds it) has; `known` comes first, as it is.
  function placementsOf(state, definitions, known) {
    const placements = new Map(known), partOf = partFinder(definitions);
    for (const piece of state.pieces) {
      const link = piece.block;
      if (!link || !definitions.has(link.id)) continue;
      const key = groupKey(link), part = partOf(link.id, link.part);
      if (part && !placements.has(key)) placements.set(key, placementOf(definitions.get(link.id), part, piece));
    }
    return placements;
  }

  // The change as applyChange applies it: with a change to some but not all pieces of one placed block made in every
  // placed block of its definition, the definition rewritten in its quilt.blocks. Given back as it is when it chooses a
  // fabric or print placement (layout: false), when it rewrites the definitions itself (its quilt has a blocks key:
  // Repeat, Resize the quilt, removing a shape), when it touches no linked piece, or when every placed block it touches
  // is touched whole: those are blockRefusal's. Both checks that cost nothing come before any piece is compared.
  // Whole or part is read from the pieces the change was given (givenPieceTest): with the ids its edit was given, a
  // placed block given whole is touched whole, whatever the edit did to each of its pieces, and is settled in one pass
  // with no pose compared; without them, the poses decide. { ok: false, message } when another placed block of a
  // followed definition is touched too (laying it again would undo its own change), or when an edited part would leave
  // its block's rectangle.
  function followParts(change, state) {
    if (!change.ok || change.layout === false || hasOwn(change.quilt || {}, 'blocks')) return change;
    if (change.pieces === state.pieces) return change;
    const isGiven = givenPieceTest(change), given = givenBlocks(state, isGiven), unsettled = new Set();
    for (const [key, block] of given) if (!change.givenIds || block.given < block.size) unsettled.add(key);
    if (!unsettled.size) return change;
    const { touched, partly, blocksTouched } = touchedBlocks(change, state, given, unsettled, isGiven);
    if (!partly.size) return change;
    const followed = new Map(), known = new Map();
    for (const [key, { definition, pieces }] of partly) {
      if (blocksTouched.get(definition.id) > 1) return refusal(ONE_BLOCK_AT_A_TIME);
      const result = followedDefinition(definition, pieces, touched, state.shapes);
      if (!result.definition) return result;
      followed.set(definition.id, result.definition);
      known.set(key, result.placement);
    }
    const before = definitionsById(state.quilt.blocks);
    const placements = placementsOf(state, new Map([...followed.keys()].map((id) => [id, before.get(id)])), known);
    return {
      ...change,
      pieces: laidAgain(change.pieces, followed, placements),
      quilt: { ...change.quilt, blocks: state.quilt.blocks.map((definition) => followed.get(definition.id) || definition) },
    };
  }

  // ---------------------------------------------------------------- copies, shapes and sizes
  // What Duplicate and Paste, removing a shape from the library and Resize the quilt do to links and definitions, for the
  // changes Q.quiltEdits and Q.resizeDesign work out.

  // The copies Duplicate and Paste add (new pieces, each with its original's fields, its link among them), in their
  // order. The copies of one placed block become a new placed block, with the next placed id free, when they are whole
  // and intact by the quilt's definition as it is now: copies taken before their block's parts were edited, or before
  // the definition went, are not. Every other linked copy loses its link; a plain copy is given back as it is.
  function relinkedCopies(state, copies) {
    const linked = copies.filter((piece) => piece.block);
    if (!linked.length) return copies;
    const definitions = definitionsById(state.quilt.blocks), newPlacedId = placedIdCounter(placedIdsOf(state.pieces));
    const fates = new Map();
    for (const pieces of piecesOfPlacedBlocks(linked, new Set(linked.map((piece) => groupKey(piece.block)))).values()) {
      const placed = isWholeBlock(definitions, pieces) ? newPlacedId() : null;
      for (const piece of pieces) fates.set(piece, placed);
    }
    return copies.map((piece) => (fates.has(piece) ? relinked(piece, fates.get(piece)) : piece));
  }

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

  // The definitions at factor times their size, as Resize the quilt scales every piece: a block's sides and its parts'
  // places rounded with Q.geo.round, their scales not, so every placed block stays intact.
  function scaledDefinitions(blocks, factor) {
    const scaled = (length) => Q.geo.round(length * factor);
    return blocks.map((definition) => ({
      ...definition,
      width: scaled(definition.width),
      height: scaled(definition.height),
      parts: definition.parts.map((part) => ({ ...part, x: scaled(part.x), y: scaled(part.y), scale: part.scale * factor })),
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
    nextPlacedId,
    partSiblings,
    blockTurnOf,
    blocksGrid,
    nextBlockName,
    hasRepeatablePiece,
    repeat,
    unlink,
    blockRefusal,
    withBlocksPruned,
    followParts,
    relinkedCopies,
    withoutShapeParts,
    scaledDefinitions,
    repairBlocks,
  };
})((window.Q = window.Q || {}));
