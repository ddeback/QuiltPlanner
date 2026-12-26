/* Linked blocks. A definition in the tree's blocks holds a block once: { id, name, width, height, parts }, each part
 * { id, shapeId, x, y, rotation, flipX, flipY, scale, fabricId, fill? } with x and y its piece's box centre from the
 * block's top left, and its fabric and print placement the same in every copy. A block grid's cell holding
 * { copy, ids } is a copy (a placed block): the view lays each part there, its piece's block field reading
 * { id: <definition id>, placed: <grid id>:<cell index>, part: <part id> }. Pure: nothing here reads the store.
 * Format 1's quilt.blocks and linked pieces are read only by the repair on open (repairBlocks), before Q.v1Upgrade
 * turns them into grids. */
(function (Q) {
  'use strict';

  const {
    LIMITS, NEAR, NEAR_ANGLE, CELL_KIND, STRAIGHT, LAYOUTS, PINWHEEL_TURNS, ON_POINT, ON_POINT_TURN,
    SIDE_TRIANGLE, CORNER_TRIANGLE, isLoose, isSquare, isSquareBlock, isNameShortEnough, areAnglesNear,
    definitionsOf, definitionFrom, lay, placementOf, settledPlacement, isIntact, placedBlocks, blockTurnOf,
    onPointLaying, coveringTurn, coveringGrid, hasNewPose, partFromPiece, isInsideBlock, withoutShapeParts,
    scaledDefinitions,
  } = Q.blockMath;
  const {
    NO_CHANGE, plural, countText, takesText, sentences, unchangedChange, freshGridId, gridOrderAfter,
    hasOwnFabric, isOverridden,
  } = Q.editCore;

  // ---------------------------------------------------------------- edits
  // Repeat and Unlink work out a change with Q.editCore.changeWith, for Q.quiltEdits.applyChange to apply. Q.borders,
  // Q.quiltChecks and Q.quiltEdits load after this file, so they are read when a change is worked out.

  const refusal = (message) => ({ ok: false, message });
  const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

  // A whole number of blocks across or down, in the range Sashing takes.
  const isBlockCount = (n) => Number.isInteger(n) && n >= 1 && n <= Q.blockMath.MAX_BLOCKS;

  // Refusals 1 and 2 of the Repeat dialog, and Change blocks' first: the counts, null for a box left blank or not read
  // as a number.
  function countsRefusal(across, down) {
    if (typeof across !== 'number' || typeof down !== 'number') return 'Type how many blocks across and down';
    if (!isBlockCount(across) || !isBlockCount(down)) return `Blocks across and down: whole numbers from 1 to ${Q.blockMath.MAX_BLOCKS}`;
    return null;
  }

  // Refusals 1 to 3 of the Repeat dialog: the counts and the trimmed name.
  function answersRefusal(name, across, down) {
    const counted = countsRefusal(across, down);
    if (counted) return counted;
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

  const layoutOf = (answers) => (LAYOUTS.includes(answers.layout) ? answers.layout : STRAIGHT);
  const arrangementOf = (answers) => (answers.setting === ON_POINT ? ON_POINT : layoutOf(answers));

  // What an arrangement lays at a cell's place, { isPlain, rotation }: a plain block, or a placed block and its turn. On
  // point's row and col count half steps of its lattice (Q.laying.cellPlaces); every block there is turned alike.
  function laidCell(arrangement, row, col) {
    if (arrangement === ON_POINT) return { isPlain: false, rotation: ON_POINT_TURN };
    return {
      isPlain: arrangement === 'alternate' && (row + col) % 2 === 1,
      rotation: arrangement === 'turned' ? PINWHEEL_TURNS[row % 2][col % 2] : 0,
    };
  }

  // The grid's cells, row by row, each { row, col, isPlain, rotation }. The first is always a placed block, unturned:
  // the selection's own.
  function cellsOf(layout, { across, down }) {
    const cells = [];
    for (let row = 0; row < down; row++) {
      for (let col = 0; col < across; col++) cells.push({ row, col, ...laidCell(layout, row, col) });
    }
    return cells;
  }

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

  // Refusals 5 to 8 of the Repeat dialog, once the block is measured: its size, which the repair on open keeps to,
  // Sashing's limits on the quilt's size and the pieces one change adds, and the caps on definitions and on grids (a grid
  // past the cap is removed, with its pieces, the next time the quilt opens).
  // { blockPieces, box, laying }: the pieces that become the block, its box and what Repeat lays. The pieces added are
  // every placed block's but the first's, the plain blocks and the setting triangles. The size limit is the whole
  // quilt's: the borders go round the centre Repeat grows.
  function layoutRefusal(state, { blockPieces, box, laying }) {
    const f = Q.cutPlan.formatInches;
    if (box.w > LIMITS.side || box.h > LIMITS.side)
      return refusal(`A linked block is at most ${LIMITS.side}″ each way: these pieces span ${f(box.w)} × ${f(box.h)}`);
    const { layout } = state, tooBig = Q.editCore.quiltTooBig({ ...layout, centre: { ...layout.centre, width: laying.width, height: laying.height } });
    if (tooBig) return tooBig;
    const placedCount = laying.cells.filter(isPlacedBlock).length, plainCount = laying.cells.length - placedCount;
    const tooManyNew = Q.editCore.newPiecesRefusal((placedCount - 1) * blockPieces.length + plainCount + laying.triangles.length);
    if (tooManyNew) return tooManyNew;
    if (definitionsOf(state).length >= LIMITS.definitions)
      return refusal(`A quilt holds at most ${LIMITS.definitions} different linked blocks: unlink some first`);
    if (Q.mixedGrids.storedCount(state.layout.centre.grids) >= Q.layout.MAX_GRIDS)
      return refusal(`A quilt can hold ${Q.layout.MAX_GRIDS} block grids: unlink or delete one before repeating another`);
    return null;
  }

  // The ids of the shapes, among these pieces', whose outline the quilt checks can read: what Q.editCore.piecesBox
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
  const hasRepeatablePiece = (state, pieces) => readableShapeIds(state, pieces.filter(isLoose)).size > 0;

  const NOTHING_TO_REPEAT = 'These pieces have a missing or unreadable shape, so there is no block to repeat';
  const UNLINK_FIRST = 'Unlink the blocks first';
  // Repeat takes loose pieces of the centre; a cell's own pieces stay in their grid's cell (design §9.1). The refusal
  // names the step that gives them back loose, by their grid: Remove sashing for the drawn pieces sashing went round, and
  // Unlink of the whole grid for a block grid's freed blocks, whether any block there is still linked or none is, both
  // in the Quilt panel. A pieced grid with no sashing, which only a file made outside the app holds, has no Change there,
  // so its pieces are cut and pasted: the cut takes the whole grid away, and the paste puts them in no grid. Duplicate
  // would not do: its copies land beside the pieces, in a cell of the same grid.
  const BETWEEN_SASHING_STAY = 'Pieces between sashing stay in their grid: to repeat them, click Change sashing in the Quilt panel, then Remove sashing';
  const FREED_PIECES_STAY = 'Pieces freed by Unlink stay in their grid: to repeat them, click Change blocks in the Quilt panel, then Unlink';
  const WITHOUT_SASHING_STAY = 'Pieces in a grid with no sashing stay in it: to repeat them, select the whole grid, then cut it with Ctrl+X and paste it with Ctrl+V';
  // A grid of drawn pieces, which Add sashing makes on loose pieces (Q.borders).
  const PIECED = 'pieced';
  // Repeat's refusal of a selection holding this cell's own piece, by the grid the piece lies in.
  function cellPieceRefusal(state, piece) {
    const grid = state.layout.centre.grids.find((g) => g.id === piece.origin.node);
    if (!grid || grid.arrangement !== PIECED) return refusal(FREED_PIECES_STAY);
    return refusal(grid.sashing ? BETWEEN_SASHING_STAY : WITHOUT_SASHING_STAY);
  }

  // The given pieces, in drawing order, become a definition and the first copy of a new block grid, and the other cells
  // are laid from it as the arrangement says (design §9.2): a change, or { ok: false, message }. answers: { name,
  // across, down, layout, plainFabricId, setting, triangleFabricId }, the counts numbers or null, the name as typed
  // (trimmed here; blank is the next Block number), the layout one of LAYOUTS, the setting 'straight' or ON_POINT (which
  // ignores the layout and the plain blocks' fabric), and each fabric an id or null for Choose later.
  // Only the loose pieces of the centre among them can become the block, and of those only the ones with an outline the
  // quilt checks can read: a piece on a shape the library lacks, or whose outline cannot be read, is never drawn or
  // measured, and the open drops a definition with a part on a missing shape. Such pieces stay where they are, loose,
  // and the pieces a layout lays stay where it lays them. A selection holding a cell's own piece (one Unlink freed into
  // its cell, or one drawn in a pieced grid) is refused rather than repeated without it. The block is the whole quilt (Call D3-7) only when the centre
  // holds no grid and the selection holds every loose piece: a piece left out may still be drawn (a flat shape is a line
  // a click selects), and a quilt never shrinks round a partial selection. Right after the answers' refusals and the
  // cell pieces' come, in this order (design section 1.9), On point's refusal of a selection that is not the whole quilt and the refusal of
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
    const cellPiece = selected.find((piece) => piece.origin.kind === CELL_KIND);
    if (cellPiece) return cellPieceRefusal(state, cellPiece);
    const isWholeQuilt = !state.layout.centre.grids.length && loose.length === state.pieces.filter(isLoose).length;
    if (arrangement === ON_POINT && !isWholeQuilt) return refusal(ON_POINT_WHOLE_QUILT);
    const readable = readableShapeIds(state, loose);
    // Measured in the centre, where the grid and the definition's parts are kept: the view lays them inside the borders.
    const blockPieces = Q.layout.piecesInCentre(state.layout, loose.filter((piece) => readable.has(piece.shapeId)));
    const box = blockPieces.length ? Q.editCore.piecesBox({ ...state, pieces: blockPieces }) : null;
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
      plainFabric: arrangement === 'alternate' ? Q.editCore.knownFabric(state, fabrics.plain) : null,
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
    return Q.editCore.changeWith(state, {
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
    return { fabric: Q.editCore.knownFabric(state, fabricId), own };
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
    if (!freed.size) return Q.editCore.changeWith(state, {});
    const { centre } = state.layout, definitions = new Map(definitionsOf(state).map((d) => [d.id, d]));
    const grids = centre.grids.map((grid) => {
      const cells = freed.get(grid.id);
      if (!cells) return grid;
      const places = Q.layout.placesInQuilt(state.layout, grid, definitions.get(grid.block));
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
    const { blocks } = Q.editCore.withoutEmptyNodes(state.blocks, grids);
    return Q.editCore.changeWith(state, { tree: { blocks, layout: { ...state.layout, centre: { ...centre, grids } }, order: state.order } });
  }

  // What Unlink of the whole grid takes, as its line and the question before it name it (design §9.3): "9 linked blocks
  // and the sashing become plain pieces." A grid of drawn pieces has no linked blocks to name.
  function unlinkGridLine(grid) {
    const copies = grid.cells.filter((cell) => cell.copy).length, plains = grid.cells.filter((cell) => cell.plain).length;
    const taken = [
      copies && { text: countText(copies, 'linked block'), isOne: copies === 1 },
      plains && { text: countText(plains, 'plain block'), isOne: plains === 1 },
      grid.triangles && ownIdsOf(grid.triangles).length && { text: 'the setting triangles', isOne: false },
      grid.sashing && ownIdsOf(grid.sashing).length && { text: 'the sashing', isOne: true },
      grid.cells.some(hasPieces) && { text: 'the pieces', isOne: false },
    ].filter(Boolean);
    const verb = taken.length === 1 && taken[0].isOne ? 'becomes' : 'become';
    const line = `${listText(taken.map((item) => item.text))} ${verb} plain pieces.`;
    return line.charAt(0).toUpperCase() + line.slice(1);
  }

  // Unlink of a whole grid (design §9.3): every piece it lays becomes a loose piece of the centre where it lies, keeping
  // its id, its place in the drawing order and its fabric and print placement. A piece cut from a layout shape is cut
  // from the library's shape of that outline, else from a new one with the layout shape's name, made for the change.
  // The grid goes, and its definition with it when no other grid names it. The change's line names what it takes, as
  // every Change line does (changeBlocks); it shows no pieces.
  function unlinkGrid(state, gridId, uid) {
    const { centre } = state.layout, grid = centre.grids.find((g) => g.id === gridId);
    if (!grid) return Q.editCore.changeWith(state, { unchanged: true, line: '', pieceIds: [] });
    const laid = state.pieces.filter((piece) => piece.origin.node === gridId), laidInCentre = Q.layout.piecesInCentre(state.layout, laid);
    const { shapeIdOf, made } = Q.editCore.libraryShapes(state, laid, uid);
    const freed = laid.map((piece, i) => ({ ...storedFrom(laidInCentre[i], 0, 0), shapeId: shapeIdOf(piece) }));
    const grids = centre.grids.filter((g) => g !== grid);
    const { blocks } = Q.editCore.withoutEmptyNodes(state.blocks, grids);
    const freedCentre = { ...centre, pieces: centre.pieces.concat(freed), grids };
    return Q.editCore.changeWith(state, {
      shapes: made, tree: { blocks, layout: { ...state.layout, centre: freedCentre }, order: state.order }, line: unlinkGridLine(grid), pieceIds: [],
    });
  }

  // ---------------------------------------------------------------- Change blocks (design §9.3)
  // Change blocks lays a block grid again from new answers and keeps what the quilter made of it where it can: a cell
  // keeps its contents by place (§7.4), a slot its id and its own fabric (§7.5), and a copy its hand turn until the
  // Setting or Layout changes. Besides the change's tree, it carries what every Change dialog reads (Q.borders'
  // changeSashing carries the same): `line`, the sentences of the dialog's line in the order it reads them (what the
  // change overrides first), `pieceIds`, the loose pieces the line's Show selects, and `unchanged` when nothing changes.

  // The sentence of a change that leaves the grid laying nothing, which takes it away.
  const GRID_GOES = 'The grid goes';
  // The setting triangles' answer that leaves deleted ones off.
  const TRIANGLES_OFF = 'off';
  const ALTERNATE = 'alternate';

  const NOT_BLOCKS = 'A grid of drawn pieces has no linked blocks to change: to change its sashing, click Change sashing';
  const TO_ON_POINT = 'On point lays out the whole quilt with square blocks and no sashing';
  const FROM_ON_POINT = 'Setting these blocks straight lays out the whole quilt again';

  // "a", "a and b", "a, b and c".
  const listText = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);

  const hasPieces = (cell) => Boolean(cell.pieces && cell.pieces.length);
  const ownIdsOf = (node) => Object.values(node.own).map((entry) => entry.id).filter(isLaidId);
  // The ids of the pieces a copy or a plain block lays; a cell of loose pieces never goes, so its ids are not asked for.
  const laidIdsOf = (cell) => (cell.ids ? Object.values(cell.ids).filter(isLaidId) : cell.plain ? [cell.plain.id] : []);
  const copyAt = (rotation) => ({ rotation, flipX: 1, flipY: 1 });
  const isSameCopy = (a, b) => areAnglesNear(a.rotation, b.rotation) && a.flipX === b.flipX && a.flipY === b.flipY;
  // True when a copy lies other than its arrangement lays it at its place: the quilter turned or mirrored it.
  const isHandSet = (copy, laid) => !isSameCopy(copy, copyAt(laid.rotation));

  // The ids a change makes and takes away, each list in laying order. A new id is unique across the quilt.
  function idLedger(state, uid) {
    const tree = { blocks: state.blocks, layout: state.layout, order: state.order }, added = [], gone = [];
    const newId = () => {
      const id = Q.layout.freshId(tree, uid);
      added.push(id);
      return id;
    };
    const drop = (laidIds) => {
      for (const id of laidIds) gone.push(id);
    };
    return { added, gone, newId, drop };
  }

  // A cell as the arrangement lays it new: a copy at its turn, each part with a new id, or a plain block.
  function freshCell(definition, laid, ids) {
    if (laid.isPlain) return { plain: { id: ids.newId() } };
    return { copy: copyAt(laid.rotation), ids: Object.fromEntries(definition.parts.map((part) => [part.id, ids.newId()])) };
  }

  // A cell the Layout lays again (§9.3): a copy takes the new turn, its mirrors reset, unless a plain block goes there;
  // a copy and a plain block swap where the layout says, with new ids; a hole or a cell of loose pieces stays as it is.
  function relaidCell(cell, laid, definition, ids) {
    if (cell.copy && !laid.isPlain) {
      const copy = copyAt(laid.rotation);
      return isSameCopy(cell.copy, copy) ? cell : { ...cell, copy };
    }
    const isSwapped = laid.isPlain ? Boolean(cell.copy) : Boolean(cell.plain);
    if (!isSwapped) return cell;
    ids.drop(laidIdsOf(cell));
    return freshCell(definition, laid, ids);
  }

  // What the line and the refusals need to know of the cells a change lays.
  const NONE = Object.freeze([]);
  const NO_TALLY = Object.freeze({ handSet: 0, refilled: 0, droppedCopies: 0, droppedPlains: 0, loose: NONE, droppedLoose: NONE, intoPlain: NONE });
  const placeKey = (place) => place.row + ',' + place.col;

  // The cells at the places the new counts drop: their copies' and plain blocks' ids go, and a cell of loose pieces
  // there refuses.
  function droppedCells(grid, places, ids) {
    const dropped = places.map((place) => grid.cells[place.index]).filter(Boolean);
    for (const cell of dropped) ids.drop(laidIdsOf(cell));
    return {
      droppedCopies: dropped.filter((cell) => cell.copy).length,
      droppedPlains: dropped.filter((cell) => cell.plain).length,
      droppedLoose: dropped.filter(hasPieces),
    };
  }

  // The cells of a grid whose Setting stays, each kept by its place (§7.4): when only the counts change it stays as it
  // is, and when the Layout changes it is laid again (relaidCell). A new place takes what the arrangement lays there. A
  // hole stays a hole (D1). The tally counts the hand turns laid again and collects the cells of loose pieces that would
  // have to become plain blocks or go.
  function cellsKeptByPlace({ grid, definition, next, counts }, ids) {
    const before = Q.layout.placesOf(grid, definition), after = Q.layout.placesOf({ ...grid, ...counts, arrangement: next }, definition);
    const oldAt = new Map(before.map((place) => [placeKey(place), place])), isRelaid = next !== grid.arrangement, intoPlain = [];
    let handSet = 0;
    const cells = after.map((place) => {
      const was = oldAt.get(placeKey(place)), old = was && grid.cells[was.index], laid = laidCell(next, place.row, place.col);
      if (!old) return freshCell(definition, laid, ids);
      if (!isRelaid) return old;
      if (hasPieces(old) && laid.isPlain) intoPlain.push(old);
      const cell = relaidCell(old, laid, definition, ids);
      if (old.copy && cell.copy && cell !== old && isHandSet(old.copy, laidCell(grid.arrangement, was.row, was.col))) handSet += 1;
      return cell;
    });
    const kept = new Set(after.map(placeKey));
    return { ...NO_TALLY, cells, handSet, intoPlain, ...droppedCells(grid, before.filter((place) => !kept.has(placeKey(place))), ids) };
  }

  // The cells of a grid whose Setting changes. Places do not carry across (on point the outer blocks lie at even half
  // steps), so every place takes what the new arrangement lays there, holes included. A copy keeps the ids of the copy
  // laid at its index before; every other id the cells held goes. The tally counts the hand turns and the holes, and
  // collects the cells of loose pieces, which refuse.
  function rebuiltCells({ grid, definition, next, counts }, ids) {
    const before = Q.layout.placesOf(grid, definition), after = Q.layout.placesOf({ ...grid, ...counts, arrangement: next }, definition);
    const cells = after.map((place) => {
      const old = grid.cells[place.index], laid = laidCell(next, place.row, place.col);
      return old && old.copy && !laid.isPlain ? { copy: copyAt(laid.rotation), ids: old.ids } : freshCell(definition, laid, ids);
    });
    grid.cells.forEach((cell, i) => {
      const isKept = cell.copy && cells[i] && cells[i].ids === cell.ids;
      if (!isKept) ids.drop(laidIdsOf(cell));
    });
    const isHole = (cell) => !cell.copy && !cell.plain && !hasPieces(cell);
    const isTurnedByHand = (cell, i) => cell.copy && before[i] && isHandSet(cell.copy, laidCell(grid.arrangement, before[i].row, before[i].col));
    return { ...NO_TALLY, cells, handSet: grid.cells.filter(isTurnedByHand).length, refilled: grid.cells.filter(isHole).length, loose: grid.cells.filter(hasPieces) };
  }

  // The refusal of cells of loose pieces the change would lay over or drop, with their pieces for Show; null when none.
  function looseCellsRefusal({ loose, droppedLoose, intoPlain }) {
    const refused = (cells, one, many) => ({ ok: false, message: plural(cells.length, one, many), pieceIds: cells.flatMap((cell) => cell.pieces.map((piece) => piece.id)) });
    if (loose.length) {
      return refused(loose, 'Changing the Setting lays every block again: delete the pieces of the unlinked block first',
        'Changing the Setting lays every block again: delete the pieces of the N unlinked blocks first');
    }
    if (droppedLoose.length) {
      return refused(droppedLoose, '1 unlinked block is in a row or column that would go: delete its pieces first, or keep more blocks',
        'N unlinked blocks are in rows or columns that would go: delete their pieces first, or keep more blocks');
    }
    if (intoPlain.length) {
      return refused(intoPlain, '1 unlinked block is where Alternate puts a plain block: delete its pieces first, or choose another layout',
        'N unlinked blocks are where Alternate puts plain blocks: delete their pieces first, or choose another layout');
    }
    return null;
  }

  // The corner a grid's left and top are measured from: the quilt's own, or with borders the one inside them, since a
  // grid at the quilt's own corner lies on a border.
  const gridCornerText = (borders) =>
    (borders.length ? plural(borders.length, 'the top left corner inside the border', 'the top left corner inside the borders') : "the quilt's top left corner");

  // To or from On point lays the whole quilt again, as Repeat lays On point: the grid must be all the centre holds, at
  // its corner, with no sashing and a square block. The refusal names each of those the grid misses.
  function settingRefusal(state, grid, definition, isToOnPoint) {
    const { centre, borders } = state.layout, f = Q.cutPlan.formatInches;
    const missing = [
      centre.grids.length > 1 && plural(centre.grids.length - 1, 'the quilt holds 1 other grid of blocks', 'the quilt holds N other grids of blocks'),
      centre.pieces.length > 0 && plural(centre.pieces.length, 'the quilt holds 1 other piece', 'the quilt holds N other pieces'),
      (grid.left !== 0 || grid.top !== 0) && `the blocks do not start at ${gridCornerText(borders)}`,
      Boolean(grid.sashing) && 'these blocks have sashing',
      !isSquareBlock(definition) && `this block is ${f(definition.width)} × ${f(definition.height)}`,
    ].filter(Boolean);
    return missing.length ? refusal(`${isToOnPoint ? TO_ON_POINT : FROM_ON_POINT}: ${listText(missing)}`) : null;
  }

  // ---- fabrics (ruling 2): an answer left undefined keeps each slot's own fabric and print placement; null (Choose
  // later) or a fabric goes to the node, and every slot's own goes. `overridden` counts the slots whose own fabric or
  // print placement that changes, for the line.
  const withoutOwnFabric = ({ fabricId, fill, ...entry }) => entry;

  // The cells' plain blocks and the grid's plainFabric given the plain blocks' answer: { cells, plainFabric, overridden,
  // isChanged }.
  function withPlainFabric(state, grid, cells, answer) {
    if (answer === undefined) return { cells, plainFabric: grid.plainFabric, overridden: 0, isChanged: false };
    const plainFabric = Q.editCore.knownFabric(state, answer);
    const owning = new Set(cells.filter((cell) => cell.plain && hasOwnFabric(cell.plain)));
    const overridden = [...owning].filter((cell) => isOverridden(cell.plain, plainFabric)).length;
    const recoloured = owning.size ? cells.map((cell) => (owning.has(cell) ? { ...cell, plain: withoutOwnFabric(cell.plain) } : cell)) : cells;
    return { cells: recoloured, plainFabric, overridden, isChanged: plainFabric !== grid.plainFabric || owning.size > 0 };
  }

  // A slot node (the setting triangles) given its answer, as withPlainFabric gives the plain blocks theirs: { node,
  // overridden, isChanged }.
  function withNodeFabric(state, node, answer) {
    if (answer === undefined) return { node, overridden: 0, isChanged: false };
    const fabric = Q.editCore.knownFabric(state, answer), owning = Object.keys(node.own).filter((key) => hasOwnFabric(node.own[key]));
    if (fabric === node.fabric && !owning.length) return { node, overridden: 0, isChanged: false };
    const own = { ...node.own };
    for (const key of owning) own[key] = withoutOwnFabric(own[key]);
    return { node: { ...node, fabric, own }, overridden: owning.filter((key) => isOverridden(node.own[key], fabric)).length, isChanged: true };
  }

  // ---- slots kept by key (§7.5)
  // A slot node's own entries for these keys, in their order: an entry there stays as it is, a new key gets a new id,
  // and a key that goes takes its id out of the quilt. The same object when the keys are the ones there.
  function reconciledOwn(own, keys, ids) {
    const wanted = new Set(keys), goneKeys = Object.keys(own).filter((key) => !wanted.has(key));
    if (!goneKeys.length && keys.every((key) => hasOwn(own, key))) return own;
    ids.drop(goneKeys.map((key) => own[key].id).filter(isLaidId));
    return Object.fromEntries(keys.map((key) => [key, hasOwn(own, key) ? own[key] : { id: ids.newId() }]));
  }

  // The setting triangles once changed: none off On point, or when the answer leaves them off; a deleted set stays
  // deleted unless its answer gives a fabric or Choose later; a set laid new (on point newly, or deleted before) takes
  // the answer's fabric; a set there keeps each slot by its key (Q.laying.triangleKeys) and takes its answer.
  // { triangles, overridden, isLaid (pieces laid or taken off), isRecoloured }.
  function changedTriangles(state, grid, { next, counts, answer }, ids) {
    const was = grid.arrangement === ON_POINT ? grid.triangles : null;
    const isWanted = next === ON_POINT && answer !== TRIANGLES_OFF && Boolean(was || grid.arrangement !== ON_POINT || answer !== undefined);
    if (!isWanted) {
      if (was) ids.drop(ownIdsOf(was));
      return { triangles: null, overridden: 0, isLaid: Boolean(was), isRecoloured: false };
    }
    const own = reconciledOwn(was ? was.own : {}, Q.laying.triangleKeys(counts), ids);
    if (!was) return { triangles: { fabric: Q.editCore.knownFabric(state, answer ?? null), own }, overridden: 0, isLaid: true, isRecoloured: false };
    const { node, overridden, isChanged } = withNodeFabric(state, own === was.own ? was : { ...was, own }, answer);
    return { triangles: node, overridden, isLaid: false, isRecoloured: isChanged };
  }

  // The grid's sashing at its new counts, each slot kept by its key as the triangles' are; none at one block across and
  // one down, where there is nothing to put it between.
  function changedSashing(grid, draft, definition, ids) {
    const { sashing } = grid;
    if (!sashing) return null;
    if (draft.across === 1 && draft.down === 1) {
      ids.drop(ownIdsOf(sashing));
      return null;
    }
    const keys = Q.laying.sashing({ ...draft, sashing }, definition.width, definition.height).map((laid) => laid.key);
    const own = reconciledOwn(sashing.own, keys, ids);
    return own === sashing.own ? sashing : { ...sashing, own };
  }

  // ---- the grid in the centre
  // The size a block grid lays from its corner: its blocks and the sashing between them, or on point its blocks'
  // diagonals.
  function gridSize(grid, definition) {
    const { across, down } = grid;
    if (grid.arrangement === ON_POINT) {
      const d = definition.width * Math.SQRT2;
      return { w: Q.geo.round(across * d), h: Q.geo.round(down * d) };
    }
    const gap = grid.sashing ? grid.sashing.width : 0;
    return { w: Q.geo.round(across * definition.width + (across - 1) * gap), h: Q.geo.round(down * definition.height + (down - 1) * gap) };
  }

  // ---- the line
  // "3 blocks and 2 plain blocks go", "1 block goes"; null when none goes.
  function goneText({ droppedCopies, droppedPlains }) {
    const gone = [droppedCopies && countText(droppedCopies, 'block'), droppedPlains && countText(droppedPlains, 'plain block')].filter(Boolean);
    if (!gone.length) return null;
    return `${listText(gone)} ${droppedCopies + droppedPlains === 1 ? 'goes' : 'go'}`;
  }

  // Compare the pieces the proposed grid will actually lay, including sashing
  // and setting triangles. Empty cells and unfilled corners are not solid.
  // Only neighbors already on the quilt can be selected with Show.
  function gridOverlap(view, gridId) {
    const belongs = (piece) => piece.origin.node === gridId && piece.origin.kind !== 'border';
    if (view.pieces.every(belongs)) return { notes: [], pieceIds: [] };
    const { pieceIds, unreadableIds } = Q.quiltChecks.overlapWith(view, belongs);
    const hit = new Set(pieceIds);
    const grids = new Set();
    let loose = 0, borders = 0;
    for (const piece of view.pieces) {
      if (!hit.has(piece.id)) continue;
      if (isLoose(piece)) loose++;
      else if (piece.origin.kind === 'border') borders++;
      else grids.add(piece.origin.node);
    }
    const others = pieceIds.length - loose - borders;
    const notes = [
      loose && plural(loose, '1 piece over the blocks stays where it is', 'N pieces over the blocks stay where they are'),
      others && `The blocks would overlap ${countText(others, 'piece')} in ${grids.size === 1 ? 'another grid' : 'other grids'}`,
      borders && `The blocks would overlap ${countText(borders, 'border strip')}`,
      unreadableIds.length && 'Some shapes could not be checked for overlap',
    ].filter(Boolean);
    return { notes, pieceIds };
  }

  // The line's sentences: what the change overrides (fabrics, hand turns, holes), then what goes.
  function changeNotes({ plain, triangles, tally }) {
    return [
      plain.overridden && plural(plain.overridden, `1 plain block with its own fabric ${takesText(plain.fabric)}`,
        `N plain blocks with their own fabric ${takesText(plain.fabric)}`),
      triangles.overridden && plural(triangles.overridden, `1 setting triangle with its own fabric ${takesText(triangles.fabric)}`,
        `N setting triangles with their own fabric ${takesText(triangles.fabric)}`),
      tally.handSet && plural(tally.handSet, '1 block turned or mirrored by hand will be turned again', 'N blocks turned or mirrored by hand will be turned again'),
      tally.refilled && plural(tally.refilled, '1 empty cell gets its block back', 'N empty cells get their blocks back'),
      goneText(tally),
    ].filter(Boolean);
  }

  // The change that puts the changed grid in the centre, or the refusal Apply would give it: the quilt's size, the pieces
  // one change adds and the most a quilt holds, the last counted only when the change adds more pieces than it takes.
  // The centre is sized again only when the grid's size changes: Resize can leave it a hair off the grid, and a fabric
  // must not move it (§7.4). A grid left laying nothing goes, with its definition, by the rule a Delete follows.
  function placedGridChange(state, { grid, nextGrid, definition, ids, facts, isFabricOnly }) {
    const { centre } = state.layout, size = gridSize(nextGrid, definition), wasSize = gridSize(grid, definition);
    const isResized = size.w !== wasSize.w || size.h !== wasSize.h;
    const sized = isResized ? { ...centre, ...Q.editCore.centreSizeAfter(state, grid, wasSize, size) } : centre;
    const tidy = Q.editCore.withoutEmptyNodes(state.blocks, centre.grids.map((g) => (g === grid ? nextGrid : g)));
    const layout = { ...state.layout, centre: { ...sized, grids: tidy.grids } };
    const sizeRefused = Q.editCore.quiltTooBig(layout) || Q.editCore.newPiecesRefusal(ids.added.length);
    if (sizeRefused) return sizeRefused;
    const order = gridOrderAfter(state.order, grid, { added: ids.added, gone: ids.gone.concat(tidy.gone) });
    const tree = { blocks: tidy.blocks, layout, order };
    const view = Q.layout.view(tree, state.shapes);
    const tooMany = ids.added.length > ids.gone.length && Q.editCore.countRefusal(view, state);
    if (tooMany) return refusal(tooMany);
    const isGone = !tidy.grids.includes(nextGrid);
    const { notes, pieceIds } = isGone ? { notes: [GRID_GOES], pieceIds: [] } : gridOverlap(view, grid.id);
    return Q.editCore.changeWith(state, {
      tree, added: ids.added, line: sentences([...changeNotes(facts), ...notes]), pieceIds,
      ...(isFabricOnly ? { layout: false } : {}),
    });
  }

  // Change blocks (design §9.3): the grid laid again at the answers' counts, Setting and Layout, with their plain block
  // and setting triangle fabrics; a change, or { ok: false, message, pieceIds? }. Answers that change nothing make the
  // unchanged change, whose line is NO_CHANGE. answers: { across, down, setting, layout, plainFabricId, triangleFabricId }, read as Repeat reads them, each
  // fabric by ruling 2, and the triangles' TRIANGLES_OFF leaving deleted ones off. A change of fabrics alone is a fabric
  // edit (layout: false), so it works while the layout is locked.
  function changeBlocks(state, gridId, answers, uid) {
    const grid = state.layout.centre.grids.find((g) => g.id === gridId);
    const definition = grid && definitionsOf(state).find((d) => d.id === grid.block);
    if (!definition) return refusal(NOT_BLOCKS);
    if (grid.span) return refusal('A feature block fixes the rows and columns. Unlink the grid to move pieces individually.');
    const counted = countsRefusal(answers.across, answers.down);
    if (counted) return refusal(counted);
    const next = arrangementOf(answers), isRebuilt = (next === ON_POINT) !== (grid.arrangement === ON_POINT);
    if ((isRebuilt || next === 'alternate') && Q.mixedGrids.mixed(grid))
      return refusal('Keep mixed blocks straight or turned. Alternating or setting on point would replace individual designs.');
    const shapeRefused = isRebuilt
      ? settingRefusal(state, grid, definition, next === ON_POINT)
      : next !== grid.arrangement && blockShapeRefusal(next, { w: definition.width, h: definition.height });
    if (shapeRefused) return shapeRefused;
    const counts = { across: answers.across, down: answers.down }, ids = idLedger(state, uid);
    const relaid = (isRebuilt ? rebuiltCells : cellsKeptByPlace)({ grid, definition, next, counts }, ids);
    const looseRefused = looseCellsRefusal(relaid);
    if (looseRefused) return looseRefused;
    const hasPlainBlocks = next === ALTERNATE || relaid.cells.some((cell) => cell.plain);
    const plain = withPlainFabric(state, grid, relaid.cells, hasPlainBlocks ? answers.plainFabricId : undefined);
    const triangles = changedTriangles(state, grid, { next, counts, answer: answers.triangleFabricId }, ids);
    const draft = { ...grid, arrangement: next, ...counts, cells: plain.cells, plainFabric: plain.plainFabric, triangles: triangles.triangles };
    const nextGrid = { ...draft, sashing: changedSashing(grid, draft, definition, ids) };
    const isLaidAgain = next !== grid.arrangement || counts.across !== grid.across || counts.down !== grid.down || triangles.isLaid;
    if (!isLaidAgain && !plain.isChanged && !triangles.isRecoloured) return unchangedChange(state);
    const facts = {
      plain: { overridden: plain.overridden, fabric: plain.plainFabric },
      triangles: { overridden: triangles.overridden, fabric: triangles.triangles && triangles.triangles.fabric },
      tally: relaid,
    };
    return placedGridChange(state, { grid, nextGrid, definition, ids, facts, isFabricOnly: !isLaidAgain });
  }

  // ---------------------------------------------------------------- edits of copies and parts (design §9.1)
  // A fabric or print placement chosen for a part's piece is the part's, so every copy takes it. A move, turn, mirror,
  // Angle, Size or Delete of some but not all pieces of one copy is made in the definition, so in every copy. One of a
  // whole copy turns or mirrors it, as long as it still covers its cell; Delete empties its cell.

  const BLOCKS_STAY = 'Blocks stay in their grid: to move one on its own, click Unlink';
  const isLaidId = (id) => typeof id === 'string';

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
  // edit was given every piece the copy lays. Its place and placement are where the view lays it, inside the borders.
  function copiesOf(layout, pieces, gridById, definitions, isGiven) {
    const copies = new Map(), placesByGrid = new Map();
    for (const piece of pieces) {
      const { node, cell: index } = piece.origin, key = node + ':' + index;
      if (!copies.has(key)) {
        const grid = gridById.get(node), cell = grid.cells[index], definition = definitions.get(cell.block || grid.block);
        // Cell spacing always comes from the base grid. A feature block
        // already includes the adjoining cells and the intervening sashing.
        if (!placesByGrid.has(grid)) placesByGrid.set(grid, Q.layout.placesInQuilt(layout, grid, definitions.get(grid.block)));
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
    const copies = copiesOf(state.layout, reposed.concat(removed), new Map(grids.map((grid) => [grid.id, grid])), definitions, isGiven);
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
    const isEdited = (grid) => dropped.has(grid.block) || grid.cells.some((cell) => newCells.has(cell) || dropped.has(cell.block));
    const editedGrids = grids.some(isEdited)
      ? grids.map((grid) => (isEdited(grid) ? { ...grid, cells: grid.cells.map((cell) => cellAfter(cell, dropped.get(cell.block || grid.block))) } : grid))
      : grids;
    const blocks = definitionsOf(state).some((d) => definitions.get(d.id) !== d) ? definitionsOf(state).map((d) => definitions.get(d.id)) : state.blocks;
    return { ok: true, blocks, grids: editedGrids, gone: gone.filter(isLaidId) };
  }

  // ---------------------------------------------------------------- reading an edited part back (design §9.1)
  // editedCopies' and copyOf's refusals, and the maths of a part read back from its edited piece.

  const ONE_BLOCK_AT_A_TIME = "Change one block's pieces at a time: the change is made in every linked block";
  const RESHAPED = 'Linked blocks keep their size and shape: to make them bigger, use Resize the quilt, or unlink them first.';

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
    isBlockName: Q.blockMath.isBlockName,
    hasRepeatablePiece,
    repeat,
    // Q.laying lays an on-point grid's cells and setting triangles by it, and each copy at its settled placement.
    onPointLaying,
    settledPlacement,
    unlink,
    unlinkGrid,
    changeBlocks,
    gridOverlap,
    // The Change blocks dialog gives it as the setting triangles' list value for "Deleted: leave them off".
    TRIANGLES_OFF,
    // What every Change's line is made of, so Change sashing (Q.borders) and the dialogs (Q.quiltTools) word theirs
    // alike: the change of answers that change nothing, the counted words, what a slot with its own fabric does under the
    // fabric chosen, and a line's sentences.
    unchangedChange,
    plural,
    countText,
    takesText,
    sentences,
    // Whether a piece is a loose piece of the centre, which a Change never moves.
    isLoose,
    // Whether a slot's own entry holds a fabric or print placement of its own, and whether a fabric chosen for its node
    // overrides it, for Change sashing's line and the dialogs' "Mixed fabrics" as for Change blocks'.
    hasOwnFabric,
    isOverridden,
    // Q.borders' Change sashing puts the slots it adds in the drawing order by the same rule (§7.7).
    gridOrderAfter,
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
  };
})((globalThis.Q = globalThis.Q || {}));
