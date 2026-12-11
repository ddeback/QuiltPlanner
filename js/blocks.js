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

  // ---------------------------------------------------------------- edits
  // Repeat and Unlink work out a change with Q.quiltEdits.changeWith, for Q.quiltEdits.applyChange to apply; blockRefusal
  // and withBlocksPruned are two of the steps applyChange takes. Q.borders, Q.quiltChecks and Q.quiltEdits load after this
  // file, so they are read when a change is worked out.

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

  // Refusals 5 to 9 of the Repeat dialog, once the block is measured: its size, which the repair on open keeps to,
  // Sashing's limits on the quilt's size and the pieces one change adds, the cap on definitions, and a selection holding
  // a linked piece. { selected, blockPieces, box, grid }: the selection, the pieces that become the block, its box and
  // the grid.
  function layoutRefusal(state, { selected, blockPieces, box, grid }, { across, down }) {
    const f = Q.cutPlan.formatInches;
    if (box.w > LIMITS.side || box.h > LIMITS.side)
      return refusal(`A linked block is at most ${LIMITS.side}″ each way: these pieces span ${f(box.w)} × ${f(box.h)}`);
    const tooBig = Q.borders.tooBig(grid.width, grid.height);
    if (tooBig) return tooBig;
    const newPieces = (across * down - 1) * blockPieces.length;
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

  // The given pieces, in drawing order, become a definition and its first placed block, and the grid's other cells are
  // laid from it: a change, or { ok: false, message }. answers: { name, across, down }, the counts numbers or null, the
  // name as typed (trimmed here; blank is the next Block number).
  // Only the selected pieces with an outline the quilt checks can read become the block: a piece on a shape the library
  // lacks, or whose outline cannot be read, is never drawn or measured, and the open drops a definition with a part on
  // a missing shape. Such pieces stay where they are, plain. The block is the whole quilt (Call D3-7) only when the
  // selection holds every piece of the quilt: a piece left out may still be drawn (a flat shape is a line a click
  // selects), and a quilt never shrinks round a partial selection. Refusal 10 is checked before refusals 5 to 9 because,
  // without a readable piece, there is no block to measure.
  function repeat(state, ids, answers, uid) {
    const { across, down } = answers;
    const typedName = typeof answers.name === 'string' ? answers.name.trim() : '';
    const answered = answersRefusal(typedName, across, down);
    if (answered) return refusal(answered);
    const given = new Set(ids);
    const selected = state.pieces.filter((piece) => given.has(piece.id));
    const readable = readableShapeIds(state, selected);
    const blockPieces = selected.filter((piece) => readable.has(piece.shapeId));
    if (blockPieces.length > LIMITS.parts) return refusal(`A linked block holds at most ${LIMITS.parts} pieces: select fewer`);
    if (!blockPieces.length) return refusal(NOTHING_TO_REPEAT);
    const box = Q.borders.piecesBox({ ...state, pieces: blockPieces });
    const grid = gridOf(state, box, selected.length === state.pieces.length, answers);
    const refused = layoutRefusal(state, { selected, blockPieces, box, grid }, answers);
    if (refused) return refused;
    const definition = definitionFrom(blockPieces, box, { id: uid('blk'), name: typedName || nextBlockName(state.quilt) });
    return repeatedChange(state, { blockPieces, box, grid, definition, across, down }, uid);
  }

  // A piece with nothing shared with it, its print placement included, as Duplicate copies.
  const deepCopy = (piece) => JSON.parse(JSON.stringify(piece));

  // The change Repeat makes: the block's pieces moved to the grid's corner and linked as its first placed block, the
  // other cells' pieces added after every old piece, block by block, row by row, each in part order, each with the
  // fabric and print placement of its part's piece.
  function repeatedChange(state, { blockPieces, box, grid, definition, across, down }, uid) {
    const placedIds = newPlacedIds(state, across * down);
    const linkAs = (placed, i) => ({ id: definition.id, placed, part: definition.parts[i].id });
    const moved = Q.quiltEdits.movePieces(blockPieces, grid.left - box.minX, grid.top - box.minY);
    const firstBlock = new Map(blockPieces.map((piece, i) => [piece, { ...moved[i], block: linkAs(placedIds[0], i) }]));
    const laid = [];
    for (let row = 0; row < down; row++) {
      for (let col = 0; col < across; col++) {
        if (row === 0 && col === 0) continue;
        const placement = { x: grid.left + (col + 0.5) * box.w, y: grid.top + (row + 0.5) * box.h, rotation: 0, flipX: 1, flipY: 1 };
        const placed = placedIds[row * across + col];
        definition.parts.forEach((part, i) =>
          laid.push({ ...deepCopy(blockPieces[i]), ...lay(definition, part, placement), id: uid('pc'), block: linkAs(placed, i) }));
      }
    }
    const { width, height } = state.quilt;
    return Q.quiltEdits.changeWith(state, {
      quilt: {
        blocks: [...definitionsOf(state.quilt), definition],
        ...(grid.width === width ? {} : { width: grid.width }),
        ...(grid.height === height ? {} : { height: grid.height }),
      },
      pieces: state.pieces.map((piece) => firstBlock.get(piece) || piece).concat(laid),
      added: laid.map((piece) => piece.id),
      placedCount: across * down,
    });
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

  // null, or the message refusing a change that would leave a placed block that was intact neither intact nor gone.
  // A change marked layout: false chooses a fabric or a print placement, which no block holds, so it is not looked at.
  // Otherwise only placed blocks holding a piece the change replaced or removed are, a piece being the same object
  // when the change leaves it alone, so a change to plain pieces costs one pass. A touched block the change leaves
  // intact or takes away passes whatever it was before, so only the others are looked at as they were. A block whose
  // every piece the change replaced was given a new size or angle whole; else the change took some of its pieces and
  // not the rest.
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
    return broken.every((pieces) => pieces.every((piece) => !kept.has(piece))) ? RESHAPED : PULLED_APART;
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
    const partsOf = new Map(), groups = new Map();
    const partOf = (definition, partId) => {
      if (!partsOf.has(definition)) partsOf.set(definition, new Map(definition.parts.map((part) => [part.id, part])));
      return partsOf.get(definition).get(partId);
    };
    for (const piece of pieces) {
      if (!hasOwn(piece, 'block')) continue;
      const link = piece.block, definition = isLink(link) ? definitions.get(link.id) : undefined;
      const part = definition && partOf(definition, link.part);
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
    nextBlockName,
    hasRepeatablePiece,
    repeat,
    unlink,
    blockRefusal,
    withBlocksPruned,
    relinkedCopies,
    withoutShapeParts,
    scaledDefinitions,
    repairBlocks,
  };
})((window.Q = window.Q || {}));
