/* Quilt tools: the whole-quilt dialogs (add a border, add sashing, resize, and Repeat as a block, which lays the selected
 * pieces across the quilt as linked blocks), and Change border, Change sashing and Change blocks, which reopen the
 * border, sashing and Repeat dialogs on a border or a laid grid (design §9.3). They ask the questions, read the typed
 * answers and hand the change to Q.quiltEdits. The Changes a quilt offers, with the words the side panel and the Quilt
 * panel show them in, are worked out here too. */
(function (Q) {
  'use strict';

  // ---------------------------------------------------------------- typed sizes

  const TYPE_A_SIZE = 'Type a size such as 2.5 or 2 1/2';
  const TYPE_BLOCK_COUNTS = 'Type how many blocks the quilt has across and down';
  // iOS smart punctuation can turn a typed " into ” or “ (not checked on a device).
  const UNIT = /(?:″|"|”|“|in)$/;
  const COUNT = /^[0-9]+$/;

  // A size is the number Q.cutPlan.readNumber reads once any inch mark is taken off, and must be above 0.
  function parseInches(raw) {
    const value = Q.cutPlan.readNumber(String(raw).trim().replace(UNIT, ''));
    return value !== null && value > 0 ? value : null;
  }

  function parseCount(raw) {
    const text = String(raw).trim();
    const count = COUNT.test(text) ? Number(text) : null;
    return Number.isFinite(count) && count >= 1 ? count : null;
  }

  // ---------------------------------------------------------------- the dialogs' live lines

  // A pieces box this much smaller than the canvas leaves a gap the border would not close.
  const GAP_SLACK = 0.01;
  // addBorder and addSashing need ids for the pieces they work out; a line only reads the sizes. Each id is new, as
  // Q.layout.freshId asks again for as long as a piece of the quilt holds the one it was given.
  let lineIds = 0;
  const lineUid = (prefix) => prefix + '_line' + (++lineIds);

  // A line's pieces for Show: null when it names none.
  const shownIds = (pieceIds) => (pieceIds && pieceIds.length ? pieceIds : null);
  // A refusal holds Apply back and turns the refusal colour once the quilter has typed; a plain line can be applied; a
  // quiet line ("No change yet") holds Apply back with no refusal colour, waiting for an answer.
  const refusalLine = (text, pieceIds) => ({ text, isRefusal: true, canApply: false, pieceIds: shownIds(pieceIds) });
  const plainLine = (text, pieceIds) => ({ text, isRefusal: false, canApply: true, pieceIds: shownIds(pieceIds) });
  const quietLine = (text) => ({ text, isRefusal: false, canApply: false, pieceIds: null });
  const sizeText = (w, h) => Q.cutPlan.formatInches(w) + ' × ' + Q.cutPlan.formatInches(h);

  // The quilt's size once laid out as `layout`, and whether that is another size than it has now.
  function sizeAfter(state, layout) {
    const { width, height } = Q.layout.quiltSize(layout);
    return { width, height, isResized: width !== state.quilt.width || height !== state.quilt.height };
  }

  function piecesGapText(state) {
    const box = state.pieces.length ? Q.borders.piecesBox(state) : null;
    const q = state.quilt;
    if (!box || (box.w >= q.width - GAP_SLACK && box.h >= q.height - GAP_SLACK)) return '';
    return ` The pieces cover only ${sizeText(box.w, box.h)} of the quilt: the border goes round the quilt's edge, not round the pieces.`;
  }

  // As many as Q.layout.MAX_BORDERS: Add border refuses one more before its line names it.
  const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth',
    'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth', 'twentieth'];

  // What the line says first when the quilt has borders already: Add border goes round them, and a quilter after a wider
  // border changes the one there instead (design §9.2). Nothing for a quilt with none.
  function anotherBorderText(state) {
    const count = state.layout.borders.length;
    if (!count) return '';
    const which = ORDINALS[count], article = /^[aeiou]/.test(which) ? 'an' : 'a';
    const there = count === 1 ? 'the one there' : 'one there';
    return `This adds ${article} ${which} border. To widen ${there}, select it and click Change border. `;
  }

  // "Cut strips 4½″ wide." for a border's strips, "Cut sashing 2½″ wide." for sashing (`what`), then " The quilt becomes
  // 44″ × 56″." when the layout makes the quilt another size: a grid that spreads inside the quilt, or a fabric
  // changed, leaves its size alone, and the line then says nothing of it. The cut is Q.cutPlan.cutSize, the rule the
  // cutting guide cuts them by, so the line and the guide agree.
  function cutText(state, what, width, layout, endWidth = width) {
    const wide = (w) => Q.cutPlan.formatInches(Q.cutPlan.cutSize(w, Q.cutPlan.settings(state.quilt).seam));
    const strips = width === endWidth ? `${what} ${wide(width)} wide` : `side strips ${wide(width)} wide and end strips ${wide(endWidth)} wide`;
    const { width: quiltWidth, height, isResized } = sizeAfter(state, layout);
    return `Cut ${strips}.${isResized ? ` The quilt becomes ${sizeText(quiltWidth, height)}.` : ''}`;
  }

  // Apply's count of the pieces the view would hold runs here too, so the line never promises a border Apply refuses. The
  // border adds its strips and moves nothing else in or out, so the count is the quilt's and the strips': the view is
  // not laid just to count them.
  function borderLine(state, raw, options = {}) {
    const width = parseInches(raw);
    if (width === null) return refusalLine(TYPE_A_SIZE);
    const mitred = options && options.mitred === true;
    const diagonalJoin = options && options.diagonalJoin === true;
    const change = Q.borders.addBorder(state, { width, endWidth: options?.endWidth, fabricId: null, mitred, diagonalJoin }, lineUid);
    if (!change.ok) return refusalLine(change.message, change.pieceIds);
    const tooMany = Q.editCore.pieceCountRefusal(state.pieces.length + change.added.length, state);
    if (tooMany) return refusalLine(tooMany);
    const what = mitred ? 'mitred strips' : 'strips';
    return plainLine(anotherBorderText(state) + cutText(state, what, width, change.tree.layout, options?.endWidth) + piecesGapText(state));
  }

  function rulerText({ sizes, offRuler, width }) {
    if (!sizes) return '';
    if (!offRuler) return ' Every finished size stays on the ⅛″ ruler.';
    const verb = offRuler === 1 ? 'is' : 'are';
    // A width off the ruler prints as "about …", and "exactly about" says nothing.
    const outcome = Q.cutPlan.isMultiple(width, Q.cutPlan.eighthInch)
      ? `will not measure exactly ${Q.cutPlan.formatInches(width)}`
      : 'will not come out at exactly that size';
    return ` ${offRuler} of ${sizes} finished sizes ${verb} off the ⅛″ ruler, so the sewn quilt ${outcome}.`;
  }

  function resizeLine(state, raw) {
    const width = parseInches(raw);
    if (width === null) return refusalLine(TYPE_A_SIZE);
    const p = Q.resizeDesign.preview(state, width);
    if (!p.ok) return refusalLine(p.message);
    const templates = p.templates ? ' Pieces cut with a template are not checked against the ruler.' : '';
    return plainLine(`The quilt becomes ${sizeText(p.width, p.height)}.` + rulerText(p) + templates + (p.edgeFit ? ' ' + p.edgeFit : ''));
  }

  // The sashing dialog's typed answers, read for addSashing; a count or width that cannot be read is null.
  const sashingAnswers = (form) => ({
    cols: parseCount(form.cols), rows: parseCount(form.rows), width: parseInches(form.width),
    cornerstones: form.cornerstones === true, fabricId: form.fabricId || null, cornerFabricId: form.cornerFabricId || null,
  });

  // How Add sashing divides the quilt (Q.borders.sashingCells): "2 blocks across, 3 down, each 12″ × 12″".
  const blocksText = ({ across, down, w, h }) => `${across} ${across === 1 ? 'block' : 'blocks'} across, ${down} down, each ${sizeText(w, h)}`;

  // The counts are typed on loose pieces and the grid's on a grid, whatever the boxes hold. Of the refusals, only the
  // crossing kind depends on how the quilt is divided, so it alone is put after the division. Apply's count of the
  // pieces the view would hold runs here too, so the line never promises a size Apply refuses.
  function sashingLine(state, form) {
    const answers = sashingAnswers(form);
    if (Q.borders.asksForCounts(state) && (answers.cols === null || answers.rows === null)) return refusalLine(TYPE_BLOCK_COUNTS);
    if (answers.width === null) return refusalLine(TYPE_A_SIZE);
    const change = Q.borders.addSashing(state, answers, lineUid);
    const blocks = () => blocksText(Q.borders.sashingCells(state, answers));
    if (!change.ok) return refusalLine(change.kind === Q.borders.CROSSING ? `${blocks()}: ${change.message}` : change.message, change.pieceIds);
    const tooMany = Q.quiltEdits.countRefusal(Q.layout.view(change.tree, state.shapes), state);
    if (tooMany) return refusalLine(tooMany);
    const join = state.layout.centre.grids.length > 1 ? 'Join these blocks in one grid and keep their links. ' : '';
    return plainLine(join + `${blocks()}. ${cutText(state, 'sashing', answers.width, change.tree.layout)}`);
  }

  // The Repeat dialog's answers, read for Q.blocks.repeat: a count that cannot be read is null, the name as typed, the
  // setting and layout as chosen, and the plain blocks' and setting triangles' fabrics null for Choose later.
  const repeatAnswers = (form) => ({
    name: form.name, across: Q.cutPlan.readNumber(form.across), down: Q.cutPlan.readNumber(form.down),
    setting: form.setting, layout: form.layout, plainFabricId: form.plainFabricId || null, triangleFabricId: form.triangleFabricId || null,
  });

  // Pieces covering this many square inches less than their block's rectangle leave gaps between the blocks.
  const GAP_AREA = 0.01;

  // A definition's parts are already in its own frame, even when the grid
  // turns them on point. Count overlaps separately from missing coverage.
  function blockCoverageText(state, definition) {
    const { width, height } = definition;
    const { minimumGap, hasOverlap, uncertain } = Q.quiltChecks.blockCoverage(definition, state.shapes);
    const gaps = minimumGap > GAP_AREA
      ? ` These pieces do not fill their ${sizeText(width, height)} rectangle, so the blocks will have gaps between them.`
      : '';
    const overlap = hasOverlap ? ' Some pieces overlap within the block.' : '';
    const check = uncertain ? ' ' + Q.quiltChecks.coverageNote : '';
    return gaps + overlap + check;
  }

  // "1 block", "5 blocks", "1 plain block", "4 plain blocks": counted as the Change lines count (Q.blocks loads first).
  const { countText } = Q.editCore;

  // Only On point lays setting triangles, and it always lays the four corners.
  const isSetOnPoint = (change) => change.cornerCount > 0;

  // The placed blocks and their size, set as `set` says when it says anything: "1 block, 9″ × 9″", "12 blocks set on
  // point, each 6″ × 6″".
  const placedText = (placedCount, block, set = '') =>
    (placedCount === 1 ? `1 block${set}, ${block}` : `${placedCount} blocks${set}, each ${block}`);

  // What a grid lays: the placed blocks, with the plain blocks between them or the setting triangles round them when
  // there are any, each count in its own number. A 1 × 1 on point has no side triangle, so no side count, and blocks on
  // point whose setting triangles the quilter deleted have none to count.
  function laidText({ isOnPoint, placedCount, plainCount, sideCount, cornerCount }, block) {
    if (isOnPoint) {
      const placed = placedText(placedCount, block, ' set on point');
      if (!cornerCount) return `${placed}.`;
      const sides = sideCount ? `${sideCount} side and ` : '';
      return `${placed}, with ${sides}${cornerCount} corner setting triangles.`;
    }
    if (plainCount) return `${countText(placedCount, 'block')} and ${countText(plainCount, 'plain block')}, each ${block}.`;
    return `${placedText(placedCount, block)}.`;
  }

  // On point the quilt's sides are a whole number of block diagonals, never on the ruler, so its size is "about" once
  // for both: "about 25½″ × 25½″".
  const aboutSizeText = (w, h) => `about ${Q.cutPlan.formatEighths(w)}″ × ${Q.cutPlan.formatEighths(h)}″`;

  // " The quilt becomes 27″ × 36″." or " The quilt stays 36″ × 36″.", about that size on point.
  function quiltSizeText(state, layout, isOnPoint) {
    const { width, height, isResized } = sizeAfter(state, layout);
    return ` The quilt ${isResized ? 'becomes' : 'stays'} ${isOnPoint ? aboutSizeText(width, height) : sizeText(width, height)}.`;
  }

  // The line is worked out from the change Repeat would make: its new definition is the last of its tree's blocks, and
  // its new grid the last of the centre's, the first copy holding the pieces that make the block. It refuses, in Apply's
  // words, a change that would make more pieces than a quilt can hold, which only the view of its tree counts.
  function repeatLine(state, pieceIds, form) {
    const change = Q.blocks.repeat(state, pieceIds, repeatAnswers(form), lineUid);
    if (!change.ok) return refusalLine(change.message);
    const view = Q.layout.view(change.tree, state.shapes);
    const tooMany = Q.quiltEdits.countRefusal(view, state);
    if (tooMany) return refusalLine(tooMany);
    const { blocks, layout } = change.tree, { grids } = layout.centre;
    const definition = blocks[blocks.length - 1], grid = grids[grids.length - 1];
    const block = sizeText(definition.width, definition.height), isOnPoint = isSetOnPoint(change);
    const laid = laidText({ ...change, isOnPoint }, block) + quiltSizeText(state, layout, isOnPoint);
    const neighbors = Q.blocks.gridOverlap(view, grid.id);
    const notes = Q.editCore.sentences(neighbors.notes);
    return plainLine(laid + blockCoverageText(state, definition) + (notes ? ' ' + notes : ''), neighbors.pieceIds);
  }

  // ---------------------------------------------------------------- the Change dialogs' lines (design §9.3)

  const ON_POINT = 'onPoint', PIECED = 'pieced';
  // A fabric list's value that keeps what each piece has (ruling 2: the answer left undefined).
  const MIXED = 'mixed';
  const LOCKED_LINE = 'The layout is locked: only fabrics can change';
  const LOCKED_NO_FABRIC_LINE = 'The layout is locked: these blocks have no fabric to change here';

  // A fabric list's answer: undefined for Mixed fabrics, null for Choose later, else the list's value (a fabric's id, or
  // the setting triangles' Deleted: leave them off).
  const listAnswer = (value) => (value === MIXED ? undefined : value || null);

  // A Change dialog's line from the change its model works out: the refusal; a quiet line when nothing changes yet,
  // which while the layout is locked says what can (lockedText); else what the change takes and leaves (the model's
  // line), then describe()'s words on what the quilt becomes. While locked, a change of the layout is refused in the
  // words the quiet line uses, so the line never promises what Apply refuses.
  function changeLine(state, change, describe, lockedText = LOCKED_LINE) {
    if (!change.ok) return refusalLine(change.message, change.pieceIds);
    if (change.unchanged) return quietLine(state.locked ? lockedText : change.line);
    if (state.locked && change.layout !== false) return refusalLine(lockedText);
    return plainLine([change.line, describe()].filter(Boolean).join(' '), change.pieceIds);
  }

  // A border's or sashing's width as the Change dialog's box shows it: on the ruler's eighths, else "about ⅝″" (a width
  // Resize scaled).
  const widthText = (node) => Q.cutPlan.formatInches(node.width);
  // A width box's answer: undefined, which keeps the node's width, while it shows the width as opened; else the typed
  // width, or null when it cannot be read. A node gone from the quilt has no width to keep.
  const widthAnswer = (node, typed) => (node && typed === widthText(node) ? undefined : parseInches(typed));

  function endAnswer(border, form) {
    if (form.endWidth === undefined) return undefined;
    if (!form.endWidth.trim()) return widthAnswer(border, form.width) ?? border?.width;
    return widthAnswer(border?.endWidth && { width: border.endWidth }, form.endWidth);
  }

  // The Change border dialog's answers, read for Q.borders.changeBorder.
  const changeBorderAnswers = (state, index, form) => ({
    width: widthAnswer(state.layout.borders[index], form.width),
    endWidth: endAnswer(state.layout.borders[index], form),
    fabricId: listAnswer(form.fabricId),
    ...(form.mitred === undefined ? {} : { mitred: form.mitred === true }),
    ...(form.diagonalJoin === undefined ? {} : { diagonalJoin: form.diagonalJoin === true }),
  });

  // "1 strip with its own fabric will take this one too. Cut strips 4½″ wide."
  function changeBorderLine(state, index, form) {
    const answers = changeBorderAnswers(state, index, form);
    if (answers.width === null) return refusalLine(TYPE_A_SIZE);
    const change = Q.borders.changeBorder(state, index, answers);
    return changeLine(state, change, () => {
      const { layout } = change.tree, border = layout.borders[index];
      const what = border.mitred ? 'mitred strips' : 'strips';
      return cutText(state, what, border.width, layout, border.endWidth);
    });
  }

  // The Change sashing dialog's answers, read for Q.borders.changeSashing.
  function changeSashingAnswers(state, gridId, form) {
    const grid = gridOf(state, gridId);
    return {
      width: widthAnswer(grid && grid.sashing, form.width),
      cornerstones: form.cornerstones === true, fabricId: listAnswer(form.fabricId), cornerFabricId: listAnswer(form.cornerFabricId),
    };
  }

  // "1 strip with its own fabric will take this one too. Cut sashing 2½″ wide."
  function changeSashingLine(state, gridId, form) {
    const answers = changeSashingAnswers(state, gridId, form);
    if (answers.width === null) return refusalLine(TYPE_A_SIZE);
    const change = Q.borders.changeSashing(state, gridId, answers, lineUid);
    return changeLine(state, change, () => {
      const { layout } = change.tree;
      return cutText(state, 'sashing', gridOf({ layout }, gridId).sashing.width, layout);
    });
  }

  // The Change blocks dialog's answers, read for Q.blocks.changeBlocks as Repeat's are read for Repeat.
  const changeBlocksAnswers = (form) => ({
    across: Q.cutPlan.readNumber(form.across), down: Q.cutPlan.readNumber(form.down), setting: form.setting, layout: form.layout,
    plainFabricId: listAnswer(form.plainFabricId), triangleFabricId: listAnswer(form.triangleFabricId),
  });

  // What a laid grid holds, counted as Repeat counts what it lays. A side setting triangle's slot key starts side: and a
  // corner's corner: (QUILT_FORMAT.md).
  function laidCounts(grid) {
    const keys = grid.triangles ? Object.keys(grid.triangles.own) : [];
    const sideCount = keys.filter((key) => key.startsWith('side:')).length;
    return {
      isOnPoint: grid.arrangement === ON_POINT, sideCount, cornerCount: keys.length - sideCount,
      placedCount: grid.cells.filter((cell) => cell.copy).length, plainCount: grid.cells.filter((cell) => cell.plain).length,
    };
  }

  // "5 blocks go. 4 blocks, each 9″ × 9″. The quilt becomes 18″ × 18″." A grid the change leaves laying nothing goes,
  // and the line then says only what the quilt becomes. While locked, blocks whose form shows no fabric list say so.
  function changeBlocksLine(state, gridId, form) {
    const change = Q.blocks.changeBlocks(state, gridId, changeBlocksAnswers(form), lineUid);
    const lists = shownFabricLists(form), lockedText = lists.plain || lists.triangles ? LOCKED_LINE : LOCKED_NO_FABRIC_LINE;
    return changeLine(state, change, () => {
      const { blocks, layout } = change.tree, grid = gridOf({ layout }, gridId);
      if (!grid) return quiltSizeText(state, layout, form.setting === ON_POINT).trimStart();
      const definition = blocks.find((d) => d.id === grid.block), laid = laidCounts(grid);
      const coverage = laid.placedCount && change.layout !== false ? blockCoverageText(state, definition) : '';
      const before = gridOf(state, gridId);
      const grows = grid.across > before.across || grid.down > before.down;
      const extra = grows && Q.mixedGrids.mixed(before) ? ' New positions use ' + Q.blockMath.blockNames(state.blocks).get(before.block) + '.' : '';
      return laidText(laid, sizeText(definition.width, definition.height)) + quiltSizeText(state, layout, laid.isOnPoint) + extra + coverage;
    }, lockedText);
  }

  // ---------------------------------------------------------------- where Change is found (design §9.3)

  // The Change dialog of each kind of node (Q.quiltEdits.changeableNode): a border, and a grid's sashing and its blocks.
  const CHANGE_TOOLS = { border: 'changeBorder', sashing: 'changeSashing', blocks: 'changeBlocks' };
  const SASHING_NAME = 'Sashing', TRIANGLES_NAME = 'Setting triangles';

  // A node's Change as the side panel and the Quilt panel offer it: { tool, node, name, label }, node the one string the
  // view names it by (a grid's id, or 'border:<i>'), which the tool opens on. `name` says what the node is, and the
  // label is its button's, the dialog's title ("Change sashing…").
  function nodeChange({ kind, node }, name) {
    const tool = CHANGE_TOOLS[kind];
    return { tool, node, name, label: `${TOOLS[tool].words.title}…` };
  }

  // A border's name counts from the inside (design §9.3): "Inner border", "Border 2 of 4, from the inside", "Outer
  // border", and "Border" for a quilt's only border.
  function borderName(index, count) {
    if (count === 1) return 'Border';
    if (index === 0) return 'Inner border';
    return index === count - 1 ? 'Outer border' : `Border ${index + 1} of ${count}, from the inside`;
  }
  const borderChange = (state, node) =>
    nodeChange({ kind: 'border', node }, borderName(Q.layout.borderIndexOf(node), state.layout.borders.length));

  const definitionOf = (state, grid) => state.blocks.find((definition) => definition.id === grid.block);

  // "Block 1: 9 linked blocks", counting the copies this grid lays, not every grid's of its definition; "Block 1: no
  // linked blocks" for a grid that lays only plain blocks.
  function blocksName(definition, grid) {
    const copies = grid.cells.filter((cell) => cell.copy).length;
    if (Q.mixedGrids.mixed(grid)) return 'Mixed grid · ' + grid.across + ' × ' + grid.down + ' · ' + countText(copies, 'linked block');
    return `${definition.name}: ${copies ? countText(copies, 'linked block') : 'no linked blocks'}`;
  }

  // The Change the side panel offers for the selected pieces, or null (Q.quiltEdits.changeableNode). Setting triangles
  // selected alone are named for themselves, and with any of their grid's blocks for the blocks.
  function selectionChange(state, ids) {
    const found = Q.quiltEdits.changeableNode(state, ids);
    if (!found) return null;
    if (found.kind === 'border') return borderChange(state, found.node);
    if (found.kind === 'sashing') return nodeChange(found, SASHING_NAME);
    const given = new Set(ids), grid = gridOf(state, found.node);
    const isTrianglesOnly = state.pieces.every((piece) => !given.has(piece.id) || piece.origin.kind === 'triangle');
    return nodeChange(found, isTrianglesOnly ? TRIANGLES_NAME : blocksName(definitionOf(state, grid), grid));
  }

  // The Quilt panel's Change list: each grid's sashing, then its blocks; then the borders from the inside out, as they are
  // named. A grid of drawn pieces has its sashing only, and a block grid whose definition the quilt does not hold lays
  // nothing to change.
  function changeList(state) {
    const grids = state.layout.centre.grids.flatMap((grid) => {
      const definition = grid.arrangement === PIECED ? null : definitionOf(state, grid);
      return [
        ...(grid.sashing ? [nodeChange({ kind: 'sashing', node: grid.id }, SASHING_NAME)] : []),
        ...(definition ? [nodeChange({ kind: 'blocks', node: grid.id }, blocksName(definition, grid))] : []),
      ];
    });
    return grids.concat(state.layout.borders.map((border, index) => borderChange(state, Q.layout.BORDER_NODE + index)));
  }

  const borderText = (state, raw, options) => borderLine(state, raw, options).text;
  const resizeText = (state, raw) => resizeLine(state, raw).text;
  const sashingText = (state, form) => sashingLine(state, form).text;
  const repeatText = (state, pieceIds, form) => repeatLine(state, pieceIds, form).text;

  // What each tool did, from the change it applied.
  const DONE = {
    border: () => 'Border added',
    resize: () => 'Quilt resized',
    sashing: () => 'Sashing added',
    // The placed blocks laid, not the pieces added.
    repeat: ({ placedCount }) => `Repeated as ${placedCount} linked ${placedCount === 1 ? 'block' : 'blocks'}`,
    changeBorder: () => 'Border changed',
    changeSashing: () => 'Sashing changed',
    changeBlocks: () => 'Blocks changed',
    // The pieces left reaching outside the quilt, in the quilt check's words; its row shows them.
    removeBorder: ({ pieceIds = [] }) => (pieceIds.length
      ? `Border removed. ${Q.blocks.plural(pieceIds.length, '1 piece now reaches outside the quilt', 'N pieces now reach outside the quilt')}`
      : 'Border removed'),
    removeSashing: () => 'Sashing removed',
    unlink: () => 'Unlinked',
  };

  // A change that lowers "Snap every" says so: a setting the quilter chose has moved, and one undo puts both back.
  function doneText(tool, change) {
    const done = DONE[tool](change), step = change.quilt.snapStep;
    if (step === undefined) return `${done} — Ctrl+Z to undo`;
    return `${done}. "Snap every" is now ${Q.cutPlan.formatInches(step)} so pieces stay on the grid — Ctrl+Z undoes both`;
  }

  // ---------------------------------------------------------------- dialogs

  const LINE_DELAY = 150;   // ms after the last keystroke before the live line is worked out again
  const BOX = 'input[type=text]';   // the boxes a dialog's answers are typed in
  // The controls a dialog's answers are given in; with a Change dialog's actions (Remove sashing, Unlink…), every one
  // but the fabric lists is a layout edit.
  const FIELDS = '.modal-body input, .modal-body select';
  const LAYOUT_CONTROLS = `${FIELDS}, .tool-actions button`;
  const FABRIC_LIST = 'select[data-fabric-list]';
  const el = (id) => document.getElementById(id);
  // A tool that shares another's dialog names it (TOOLS' `dialog`); every other tool's dialog bears its own name. A
  // control's id is its dialog's name and its own: sashing-width.
  const dialogOf = (tool) => TOOLS[tool].dialog || tool;
  const control = (dialog, name) => el(`${dialog}-${name}`);
  const part = (tool, name) => control(dialogOf(tool), name);

  const gridOf = (state, gridId) => state.layout.centre.grids.find((grid) => grid.id === gridId);

  // A fabric list: Choose later, then the quilt's fabrics, after the `firsts` a Change dialog offers.
  function fillFabricChoices(list, fabrics, firsts = []) {
    list.replaceChildren(...firsts, new Option('Choose later', ''), ...fabrics.map((f) => new Option(f.name, f.id)));
  }

  // A node's fabric list in a Change dialog, filled in from the node (ruling 2): on "Mixed fabrics: keep them" when any
  // of its pieces' slots (`slots`) holds a fabric or print placement of its own, which a fabric chosen in the list would
  // take; else on the node's `fabric`, Choose later for none.
  function fillNodeFabric(list, fabrics, fabric, slots) {
    const isMixed = slots.some(Q.blocks.hasOwnFabric);
    fillFabricChoices(list, fabrics, isMixed ? [new Option('Mixed fabrics: keep them', MIXED)] : []);
    list.value = isMixed ? MIXED : fabric || '';
  }

  // The setting triangles' list: on "Deleted: leave them off" when the quilter deleted those of an on-point grid, else
  // filled in from them as fillNodeFabric fills a list.
  function fillTriangleFabric(list, fabrics, grid) {
    const { triangles } = grid;
    if (grid.arrangement === ON_POINT && !triangles) {
      fillFabricChoices(list, fabrics, [new Option('Deleted: leave them off', Q.blocks.TRIANGLES_OFF)]);
      list.value = Q.blocks.TRIANGLES_OFF;
    } else {
      fillNodeFabric(list, fabrics, triangles ? triangles.fabric : null, triangles ? Object.values(triangles.own) : []);
    }
  }

  // The sashing's strips' slots, or its cornerstones': a cornerstone's slot key starts k: (QUILT_FORMAT.md).
  const sashingSlots = (sashing, isCornerstone) =>
    Object.keys(sashing.own).filter((key) => key.startsWith('k:') === isCornerstone).map((key) => sashing.own[key]);

  const BORDER_HINT_BUTTED = "Cut border strips last: measure the sewn top through the middle and cut to that length. The guide lists the drawn length. The corners are butted: each strip ends square against the next. To mitre them instead (a 45° seam at each corner), cut every strip as long as its side of the quilt plus twice the border's width, plus 3″, and buy for that extra length.";
  const BORDER_HINT_MITRED = "Cut border strips last: measure the sewn top through the middle and cut to that length. The guide lists the drawn length. The corners are mitred at 45°: each strip is counted at the border's outer length plus 3″ for the diagonal corner seams.";

  function refreshBorderHint() {
    const hint = el('border-hint');
    if (hint) hint.textContent = el('border-mitred').checked ? BORDER_HINT_MITRED : BORDER_HINT_BUTTED;
  }

  const diagBoxChecked = () => { const box = el('border-diagonal-join'); return Boolean(box && box.checked); };
  const newEnd = () => el('border-end-width').value.trim() ? parseInches(el('border-end-width').value) : undefined;
  const borderForm = () => ({
    width: el('border-width').value,
    endWidth: el('border-end-width').value,
    fabricId: el('border-fabric').value,
    mitred: el('border-mitred').checked,
    diagonalJoin: diagBoxChecked(),
  });

  const sashingForm = () => ({
    cols: el('sashing-cols').value, rows: el('sashing-rows').value, width: el('sashing-width').value,
    cornerstones: el('sashing-cornerstones').checked, fabricId: el('sashing-fabric').value, cornerFabricId: el('sashing-corner-fabric').value,
  });

  // The cornerstone fabric list shows only while Cornerstones is ticked.
  const showCornerFabric = () => { el('sashing-corner-field').hidden = !el('sashing-cornerstones').checked; };

  const repeatForm = () => ({
    name: el('repeat-name').value, across: el('repeat-across').value, down: el('repeat-down').value,
    setting: el('repeat-setting').value, layout: el('repeat-layout').value,
    plainFabricId: el('repeat-plain-fabric').value, triangleFabricId: el('repeat-triangle-fabric').value,
  });

  // The Repeat and Change blocks dialogs' fabric lists a form shows: the plain blocks' while the layout is Alternate,
  // and the setting triangles' while set on point (design call D3-13).
  const shownFabricLists = ({ setting, layout }) => ({ plain: setting !== ON_POINT && layout === 'alternate', triangles: setting === ON_POINT });

  // On point has one arrangement of its own, with setting triangles and no layout to choose (design call D3-13): it
  // shows the setting triangles' fabric and the on-point hint in place of Layout and the straight grid's hint. The plain
  // block fabric list shows only while the layout shown is Alternate with plain blocks. The straight grid's hint says the
  // blocks will be laid to the first one's right and below it, which is wrong of a grid already laid, so Change blocks
  // never shows it.
  function showRepeatChoices() {
    const isOnPoint = el('repeat-setting').value === ON_POINT, lists = shownFabricLists(repeatForm());
    el('repeat-layout-field').hidden = isOnPoint;
    el('repeat-plain-field').hidden = !lists.plain;
    el('repeat-triangle-field').hidden = !lists.triangles;
    el('repeat-grid-hint').hidden = isOnPoint || ui.tool === 'changeBlocks';
    el('repeat-on-point-hint').hidden = !isOnPoint;
  }

  // Each dialog: its words when it shares its dialog with another tool, what it starts with, its live line and the
  // change it applies, all read from its boxes. start is given the quilt and the options open was given. A Change dialog
  // also opens while the layout is locked, to change fabrics (isFabricEdit), and has the node's actions: remove (Remove
  // this border, Remove sashing), whose toast DONE[removed] words, and unlink (Unlink…).
  const TOOLS = {
    border: {
      words: { title: 'Add a border', go: 'Add border' },
      start(state) {
        el('border-width').value = '3';
        el('border-end-width').value = '';
        el('border-mitred').checked = false;
        if (el('border-diagonal-join')) el('border-diagonal-join').checked = false;
        refreshBorderHint();
        fillFabricChoices(el('border-fabric'), state.fabrics);
        el('border-actions').hidden = true;
      },
      line: (state) => borderLine(state, el('border-width').value, { endWidth: newEnd(), mitred: el('border-mitred').checked, diagonalJoin: diagBoxChecked() }),
      change: (state) => Q.borders.addBorder(state,
        { width: parseInches(el('border-width').value), endWidth: newEnd(), fabricId: el('border-fabric').value || null, mitred: el('border-mitred').checked, diagonalJoin: diagBoxChecked() }, Q.store.uid),
    },
    // A Change dialog's node is kept in ui.node while it is open; Change border works on its border's index.
    changeBorder: {
      dialog: 'border',
      words: { title: 'Change border', go: 'Apply' },
      isFabricEdit: true,
      start(state, { node }) {
        const border = state.layout.borders[Q.layout.borderIndexOf(node)];
        ui.node = node;
        el('border-width').value = widthText(border);
        el('border-end-width').value = border.endWidth ? widthText({ width: border.endWidth }) : '';
        el('border-mitred').checked = border.mitred === true;
        if (el('border-diagonal-join')) el('border-diagonal-join').checked = border.diagonalJoin === true;
        refreshBorderHint();
        fillNodeFabric(el('border-fabric'), state.fabrics, border.fabric, Object.values(border.own));
        el('border-actions').hidden = false;
      },
      line: (state) => changeBorderLine(state, openBorder(), borderForm()),
      change: (state) => Q.borders.changeBorder(state, openBorder(), changeBorderAnswers(state, openBorder(), borderForm())),
      remove: (state) => Q.borders.removeBorder(state, openBorder()),
      removed: 'removeBorder',
      unlink: (state) => Q.borders.unlinkBorder(state, openBorder(), Q.store.uid),
    },
    // On loose pieces the counts start empty, for the quilter to type. On a grid the sashing goes between its own blocks,
    // so its counts are shown in the line, not as boxes to type in. A grid with sashing already has it changed instead
    // (design §9.2).
    sashing: {
      words: { title: 'Add sashing', go: 'Add sashing' },
      instead(state) {
        const { grids } = state.layout.centre;
        return grids.length === 1 && grids[0].sashing ? { tool: 'changeSashing', options: { node: grids[0].id } } : null;
      },
      start(state) {
        const isTyped = Q.borders.asksForCounts(state), cells = isTyped ? null : Q.borders.sashingCells(state, {});
        el('sashing-cols').value = isTyped ? '' : String(cells.across);
        el('sashing-rows').value = isTyped ? '' : String(cells.down);
        el('sashing-cols').closest('.row').hidden = !isTyped;
        el('sashing-width').value = '2';
        el('sashing-cornerstones').checked = false;
        showCornerFabric();
        fillFabricChoices(el('sashing-fabric'), state.fabrics);
        fillFabricChoices(el('sashing-corner-fabric'), state.fabrics);
        el('sashing-actions').hidden = true;
      },
      line: (state) => sashingLine(state, sashingForm()),
      change: (state) => Q.borders.addSashing(state, sashingAnswers(sashingForm()), Q.store.uid),
    },
    // The grid's counts are its own, so they are not asked. A grid of drawn pieces has no blocks to unlink: its sashing
    // is all there is to change (§9.3).
    changeSashing: {
      dialog: 'sashing',
      words: { title: 'Change sashing', go: 'Apply' },
      isFabricEdit: true,
      start(state, { node }) {
        const grid = gridOf(state, node), { sashing } = grid;
        ui.node = node;
        el('sashing-cols').closest('.row').hidden = true;
        el('sashing-width').value = widthText(sashing);
        el('sashing-cornerstones').checked = sashing.cornerstones;
        showCornerFabric();
        fillNodeFabric(el('sashing-fabric'), state.fabrics, sashing.fabric, sashingSlots(sashing, false));
        fillNodeFabric(el('sashing-corner-fabric'), state.fabrics, sashing.cornerFabric, sashingSlots(sashing, true));
        el('sashing-actions').hidden = false;
        el('sashing-unlink').hidden = grid.arrangement === PIECED;
      },
      line: (state) => changeSashingLine(state, ui.node, sashingForm()),
      change: (state) => Q.borders.changeSashing(state, ui.node, changeSashingAnswers(state, ui.node, sashingForm()), Q.store.uid),
      remove: (state) => Q.borders.removeSashing(state, ui.node),
      removed: 'removeSashing',
      unlink: (state) => Q.borders.unlinkSashing(state, ui.node, Q.store.uid),
    },
    resize: {
      start(state) {
        el('resize-width').value = String(state.quilt.width);
      },
      line: (state) => resizeLine(state, el('resize-width').value),
      change: (state) => Q.resizeDesign.resize(state, parseInches(el('resize-width').value)),
    },
    // The selection to repeat is kept in ui.repeatIds while the dialog is open: ui.pieceIds is the live line's.
    repeat: {
      words: { title: 'Repeat as a block', go: 'Repeat' },
      start(state, { pieceIds }) {
        ui.repeatIds = pieceIds;
        el('repeat-across').value = '';
        el('repeat-down').value = '';
        el('repeat-name').value = Q.blocks.nextBlockName(state);
        el('repeat-setting').value = 'straight';
        el('repeat-layout').value = 'straight';
        fillFabricChoices(el('repeat-plain-fabric'), state.fabrics);
        fillFabricChoices(el('repeat-triangle-fabric'), state.fabrics);
        el('repeat-name-field').hidden = false;
        el('repeat-actions').hidden = true;
        showRepeatChoices();
      },
      line: (state) => repeatLine(state, ui.repeatIds, repeatForm()),
      change: (state) => Q.blocks.repeat(state, ui.repeatIds, repeatAnswers(repeatForm()), Q.store.uid),
    },
    // The block keeps its name: Change blocks changes how the grid lays it.
    changeBlocks: {
      dialog: 'repeat',
      words: { title: 'Change blocks', go: 'Apply' },
      isFabricEdit: true,
      start(state, { node }) {
        const grid = gridOf(state, node), isOnPoint = grid.arrangement === ON_POINT;
        ui.node = node;
        el('repeat-across').value = String(grid.across);
        el('repeat-down').value = String(grid.down);
        el('repeat-setting').value = isOnPoint ? ON_POINT : 'straight';
        el('repeat-layout').value = isOnPoint ? 'straight' : grid.arrangement;
        fillNodeFabric(el('repeat-plain-fabric'), state.fabrics, grid.plainFabric, grid.cells.filter((cell) => cell.plain).map((cell) => cell.plain));
        fillTriangleFabric(el('repeat-triangle-fabric'), state.fabrics, grid);
        el('repeat-name-field').hidden = true;
        el('repeat-actions').hidden = false;
        showRepeatChoices();
      },
      line: (state) => changeBlocksLine(state, ui.node, repeatForm()),
      change: (state) => Q.blocks.changeBlocks(state, ui.node, changeBlocksAnswers(repeatForm()), Q.store.uid),
      unlink: (state) => Q.blocks.unlinkGrid(state, ui.node, Q.store.uid),
    },
  };

  // Set by init: the app's follow-ups and the open dialog's state.
  let ui = null;
  // The index of the border the open Change border dialog works on.
  const openBorder = () => Q.layout.borderIndexOf(ui.node);

  // A refusal turns the refusal colour, and marks the dialog's boxes invalid, only once the quilter has typed in this
  // opening. Apply waits on a refusal and on a quiet line.
  function showLine(line) {
    const lineBox = part(ui.tool, 'line'), show = part(ui.tool, 'show');
    const showsRefusal = line.isRefusal && ui.typed;
    lineBox.textContent = line.text;
    lineBox.classList.toggle('refused', showsRefusal);
    for (const box of part(ui.tool, 'dialog').querySelectorAll(BOX)) {
      if (showsRefusal) box.setAttribute('aria-invalid', 'true');
      else box.removeAttribute('aria-invalid');
    }
    part(ui.tool, 'go').disabled = !line.canApply;
    ui.pieceIds = line.pieceIds;
    if (show) show.hidden = !line.pieceIds;
  }

  function refreshLine() {
    clearTimeout(ui.timer);
    const line = TOOLS[ui.tool].line(Q.store.state);
    showLine(line);
    return line;
  }

  function onTyping() {
    ui.typed = true;
    clearTimeout(ui.timer);
    ui.timer = setTimeout(refreshLine, LINE_DELAY);
  }

  // Applies a change the open dialog made, saying what it did by DONE[done]: the dialog closes and the app follows the
  // change. While the layout is locked the editor says so; any other refusal shows on the line.
  function applyFromDialog(done, change) {
    const result = Q.quiltEdits.applyChange(change);
    if (result.applied) {
      part(ui.tool, 'dialog').close();
      if (Q.ui) Q.ui.toast(doneText(done, change));
      ui.afterChange(change, ui.opener);
    } else if (result.reason === 'locked') {
      if (Q.editor) Q.editor.layoutLocked();
    } else {
      showLine(refusalLine(result.message, change.pieceIds));
    }
  }

  function apply() {
    if (!refreshLine().canApply) return;
    applyFromDialog(ui.tool, TOOLS[ui.tool].change(Q.store.state));
  }

  // Remove this border and Remove sashing apply at once, in one undo step (design §9.3).
  const removeNode = () => applyFromDialog(TOOLS[ui.tool].removed, TOOLS[ui.tool].remove(Q.store.state));

  // Unlink… asks first, in the words of its change's line ("9 linked blocks and the sashing become plain pieces.
  // Unlink?", "Borders 1 to 3 become plain pieces. Unlink?"), then applies in one undo step. The question is modal over the dialog, so the quilt cannot change while
  // it is asked.
  async function unlinkNode() {
    const change = TOOLS[ui.tool].unlink(Q.store.state);
    if (change.unchanged) return;
    if (await Q.ui.confirm(`${change.line} Unlink?`, 'Unlink')) applyFromDialog('unlink', change);
  }

  // The focus goes to the first field shown that can be answered, its typed text selected: Add sashing on a grid hides
  // its counts, and a Change dialog on a locked layout has only its fabric lists, or none, when it goes to Cancel.
  function focusFirstField(dialog) {
    const field = [...dialog.querySelectorAll(FIELDS)].find((input) => !input.disabled && !input.closest('[hidden]'));
    const target = field || dialog.querySelector('.modal-foot [data-close]');
    target.focus();
    if (target.matches(BOX)) target.select();
  }

  // options: what the tool needs beyond the quilt: Repeat's { pieceIds }, the pieces to repeat; a Change tool's { node },
  // the node it changes as the view names it ('border:<i>' or a grid's id). A tool whose `instead` names another for this quilt opens that one. Every tool is a
  // layout edit, so none opens while the layout is locked but a Change dialog, which then opens with only its fabric
  // lists to answer (design §9.3).
  function open(tool, options) {
    const state = Q.store.state, { words, isFabricEdit, instead } = TOOLS[tool];
    const other = instead && instead(state);
    if (other) return open(other.tool, other.options);
    if (state.locked && !isFabricEdit) return;
    const dialog = part(tool, 'dialog');
    ui.tool = tool;
    ui.typed = false;
    ui.opener = document.activeElement;
    if (words) {
      part(tool, 'title').textContent = words.title;
      part(tool, 'go').textContent = words.go;
    }
    TOOLS[tool].start(state, options);
    for (const field of dialog.querySelectorAll(LAYOUT_CONTROLS)) field.disabled = state.locked && !field.matches(FABRIC_LIST);
    refreshLine();
    dialog.showModal();
    focusFirstField(dialog);
  }

  // Binds a dialog once, whichever tools share it: each control acts for the tool open in it (ui.tool).
  function bindDialog(name) {
    const dialog = control(name, 'dialog'), show = control(name, 'show');
    const isBox = (target) => target.matches(BOX);
    dialog.addEventListener('input', (e) => isBox(e.target) && onTyping());
    dialog.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || !isBox(e.target)) return;
      e.preventDefault();
      apply();
    });
    // Repeat's selection and a Change dialog's border or grid are let go with the dialog: the next opening is given its
    // own. The close event comes a moment after the dialog closes, when this dialog or another may have opened for the
    // next tool, whose line and answers it must leave alone.
    dialog.addEventListener('close', () => {
      if (dialog.open || dialogOf(ui.tool) !== name) return;
      clearTimeout(ui.timer);
      ui.repeatIds = null;
      ui.node = null;
    });
    control(name, 'go').addEventListener('click', apply);
    if (show) {
      show.addEventListener('click', () => {
        dialog.close();
        ui.select(ui.pieceIds);
      });
    }
    const remove = control(name, 'remove'), unlink = control(name, 'unlink');
    if (remove) remove.addEventListener('click', removeNode);
    if (unlink) unlink.addEventListener('click', unlinkNode);
  }

  // Choosing the border's fabric is not typing: it works the line out again at once, as Change border's line counts the
  // strips a fabric takes their own from.
  function bindBorderChoices() {
    el('border-fabric').addEventListener('change', refreshLine);
    el('border-mitred').addEventListener('change', () => {
      refreshBorderHint();
      refreshLine();
    });
    if (el('border-diagonal-join')) el('border-diagonal-join').addEventListener('change', refreshLine);
  }

  // Ticking Cornerstones is not typing: it works the line out again at once, and a refusal it brings keeps the plain
  // colour until a box has been typed in. Choosing a fabric does too, as Change sashing's line counts what a fabric
  // takes.
  function bindSashingChoices() {
    el('sashing-cornerstones').addEventListener('change', () => {
      showCornerFabric();
      refreshLine();
    });
    for (const id of ['sashing-fabric', 'sashing-corner-fabric']) el(id).addEventListener('change', refreshLine);
  }

  // The Repeat dialog's lists fire change, not the input the boxes fire (bindDialog), so choosing in one works the line
  // out again at once; like Cornerstones, a refusal it brings keeps the plain colour until a box has been typed in.
  // Setting and Layout also show or hide the lists that go with them.
  function bindRepeatLists() {
    for (const id of ['repeat-setting', 'repeat-layout']) {
      el(id).addEventListener('change', () => {
        showRepeatChoices();
        refreshLine();
      });
    }
    for (const id of ['repeat-plain-fabric', 'repeat-triangle-fabric']) el(id).addEventListener('change', refreshLine);
  }

  // select(pieceIds) shows pieces as the cutting guide's Show does; afterChange(change, opener) follows an applied change,
  // opener being the control that had the focus when the dialog opened, which the change may have taken off the page.
  function init({ select, afterChange }) {
    ui = { select, afterChange, tool: null, typed: false, timer: 0, pieceIds: null, repeatIds: null, node: null, opener: null };
    for (const dialog of new Set(Object.keys(TOOLS).map(dialogOf))) bindDialog(dialog);
    bindBorderChoices();
    bindSashingChoices();
    bindRepeatLists();
  }

  Q.quiltTools = {
    parseInches, parseCount, borderText, resizeText, sashingText, repeatText, changeBorderLine, changeSashingLine, changeBlocksLine,
    doneText, selectionChange, changeList, open, init,
  };
})((globalThis.Q = globalThis.Q || {}));
