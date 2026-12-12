/* Quilt tools: the whole-quilt dialogs (add a border, add sashing, resize, and Repeat as a block, which lays the selected
 * pieces across the quilt as linked blocks). They ask the questions, read the typed answers and hand the change to
 * Q.quiltEdits. */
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

  const refusalLine = (text, pieceIds = null) => ({ text, isRefusal: true, pieceIds });
  const plainLine = (text) => ({ text, isRefusal: false, pieceIds: null });
  const sizeText = (w, h) => Q.cutPlan.formatInches(w) + ' × ' + Q.cutPlan.formatInches(h);

  function piecesGapText(state) {
    const box = state.pieces.length ? Q.borders.piecesBox(state) : null;
    const q = state.quilt;
    if (!box || (box.w >= q.width - GAP_SLACK && box.h >= q.height - GAP_SLACK)) return '';
    return ` The pieces cover only ${sizeText(box.w, box.h)} of the quilt: the border goes round the quilt's edge, not round the pieces.`;
  }

  // The cut is Q.cutPlan.cutSize, the rule the cutting guide cuts the border's strips by, so the line and the guide agree.
  function borderLine(state, raw) {
    const width = parseInches(raw);
    if (width === null) return refusalLine(TYPE_A_SIZE);
    const change = Q.borders.addBorder(state, { width, fabricId: null }, lineUid);
    if (!change.ok) return refusalLine(change.message, change.pieceIds);
    const { cutSize, formatInches } = Q.cutPlan;
    const cut = cutSize(width, Q.cutPlan.settings(state.quilt).seam);
    const { width: newWidth, height: newHeight } = Q.layout.quiltSize(change.tree.layout);
    return plainLine(`Cut strips ${formatInches(cut)} wide. The quilt becomes ${sizeText(newWidth, newHeight)}.` + piecesGapText(state));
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
    return plainLine(`The quilt becomes ${sizeText(p.width, p.height)}.` + rulerText(p) + templates);
  }

  // The sashing dialog's typed answers, read for addSashing; a count or width that cannot be read is null.
  const sashingAnswers = (form) => ({
    cols: parseCount(form.cols), rows: parseCount(form.rows), width: parseInches(form.width),
    cornerstones: form.cornerstones === true, fabricId: form.fabricId || null, cornerFabricId: form.cornerFabricId || null,
  });

  // How Add sashing divides the quilt (Q.borders.sashingCells): "2 blocks across, 3 down, each 12″ × 12″".
  const blocksText = ({ across, down, w, h }) => `${across} ${across === 1 ? 'block' : 'blocks'} across, ${down} down, each ${sizeText(w, h)}`;

  // The cut is Q.cutPlan.cutSize, as for a border's strips, so the line and the guide agree. The counts are typed on
  // loose pieces and the grid's on a grid, whatever the boxes hold. Of the refusals, only the crossing kind depends on
  // how the quilt is divided, so it alone is put after the division. Apply's count of the pieces the view would hold
  // runs here too, so the line never promises a size Apply refuses. A grid that spreads inside the quilt leaves its
  // size alone, and the line then says nothing of it.
  function sashingLine(state, form) {
    const answers = sashingAnswers(form);
    if (Q.borders.asksForCounts(state) && (answers.cols === null || answers.rows === null)) return refusalLine(TYPE_BLOCK_COUNTS);
    if (answers.width === null) return refusalLine(TYPE_A_SIZE);
    const change = Q.borders.addSashing(state, answers, lineUid);
    const blocks = () => blocksText(Q.borders.sashingCells(state, answers));
    if (!change.ok) return refusalLine(change.kind === Q.borders.CROSSING ? `${blocks()}: ${change.message}` : change.message, change.pieceIds);
    const tooMany = Q.quiltEdits.countRefusal(Q.layout.view(change.tree, state.shapes), state);
    if (tooMany) return refusalLine(tooMany);
    const cut = Q.cutPlan.cutSize(answers.width, Q.cutPlan.settings(state.quilt).seam);
    const { width, height } = Q.layout.quiltSize(change.tree.layout);
    const isResized = width !== state.quilt.width || height !== state.quilt.height;
    const quilt = isResized ? ` The quilt becomes ${sizeText(width, height)}.` : '';
    return plainLine(`${blocks()}. Cut sashing ${Q.cutPlan.formatInches(cut)} wide.${quilt}`);
  }

  // The Repeat dialog's answers, read for Q.blocks.repeat: a count that cannot be read is null, the name as typed, the
  // setting and layout as chosen, and the plain blocks' and setting triangles' fabrics null for Choose later.
  const repeatAnswers = (form) => ({
    name: form.name, across: Q.cutPlan.readNumber(form.across), down: Q.cutPlan.readNumber(form.down),
    setting: form.setting, layout: form.layout, plainFabricId: form.plainFabricId || null, triangleFabricId: form.triangleFabricId || null,
  });

  // Pieces covering this many square inches less than their block's rectangle leave gaps between the blocks.
  const GAP_AREA = 0.01;

  // The square inches the given pieces cover, as the quilt checks count it; a piece the library cannot draw covers none.
  function coveredArea(state, pieceIds) {
    const given = new Set(pieceIds);
    const items = Q.quiltChecks.readable({ ...state, pieces: state.pieces.filter((piece) => given.has(piece.id)) });
    return items.reduce((sum, it) => sum + Q.geo.polygonArea(it.shape.points) * it.scale * it.scale, 0);
  }

  // "1 block", "5 blocks", "1 plain block", "4 plain blocks".
  const countText = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`;

  // Only On point lays setting triangles, and it always lays the four corners.
  const isSetOnPoint = (change) => change.cornerCount > 0;

  // The placed blocks and their size, set as `set` says when it says anything: "1 block, 9″ × 9″", "12 blocks set on
  // point, each 6″ × 6″".
  const placedText = (placedCount, block, set = '') =>
    (placedCount === 1 ? `1 block${set}, ${block}` : `${placedCount} blocks${set}, each ${block}`);

  // What Repeat lays: the placed blocks, with the plain blocks between them or the setting triangles round them when
  // there are any, each count in its own number. A 1 × 1 on point has no side triangle, so no side count.
  function laidText(change, block) {
    const { placedCount, plainCount, sideCount, cornerCount } = change;
    if (isSetOnPoint(change)) {
      const sides = sideCount ? `${sideCount} side and ` : '';
      return `${placedText(placedCount, block, ' set on point')}, with ${sides}${cornerCount} corner setting triangles.`;
    }
    if (plainCount) return `${countText(placedCount, 'block')} and ${countText(plainCount, 'plain block')}, each ${block}.`;
    return `${placedText(placedCount, block)}.`;
  }

  // On point the quilt's sides are a whole number of block diagonals, never on the ruler, so its size is "about" once
  // for both: "about 25½″ × 25½″".
  const aboutSizeText = (w, h) => `about ${Q.cutPlan.formatEighths(w)}″ × ${Q.cutPlan.formatEighths(h)}″`;

  // The line is worked out from the change Repeat would make: its new definition is the last of its tree's blocks, and
  // its new grid the last of the centre's, the first copy holding the pieces that make the block. It refuses, in Apply's
  // words, a change that would make more pieces than a quilt can hold, which only the view of its tree counts.
  function repeatLine(state, pieceIds, form) {
    const change = Q.blocks.repeat(state, pieceIds, repeatAnswers(form), lineUid);
    if (!change.ok) return refusalLine(change.message);
    const tooMany = Q.quiltEdits.countRefusal(Q.layout.view(change.tree, state.shapes), state);
    if (tooMany) return refusalLine(tooMany);
    const { blocks, layout } = change.tree, { grids } = layout.centre;
    const definition = blocks[blocks.length - 1], blockIds = Object.values(grids[grids.length - 1].cells[0].ids);
    const { width, height } = Q.layout.quiltSize(layout);
    const block = sizeText(definition.width, definition.height);
    const laid = laidText(change, block);
    const isResized = width !== state.quilt.width || height !== state.quilt.height;
    const size = isSetOnPoint(change) ? aboutSizeText(width, height) : sizeText(width, height);
    const quilt = ` The quilt ${isResized ? 'becomes' : 'stays'} ${size}.`;
    const hasGaps = definition.width * definition.height - coveredArea(state, blockIds) > GAP_AREA;
    const gaps = hasGaps ? ` These pieces do not fill their ${block} rectangle, so the blocks will have gaps between them.` : '';
    return plainLine(laid + quilt + gaps);
  }

  const borderText = (state, raw) => borderLine(state, raw).text;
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
  const el = (id) => document.getElementById(id);
  const part = (tool, name) => el(`${tool}-${name}`);

  function fillFabricChoices(list, fabrics) {
    list.replaceChildren(new Option('Choose later', ''), ...fabrics.map((f) => new Option(f.name, f.id)));
  }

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

  // On point has one arrangement of its own, with setting triangles and no layout to choose (design call D3-13): it
  // shows the setting triangles' fabric and the on-point hint in place of Layout and the straight grid's hint. The plain
  // block fabric list shows only while the layout shown is Alternate with plain blocks.
  function showRepeatChoices() {
    const isOnPoint = el('repeat-setting').value === 'onPoint';
    el('repeat-layout-field').hidden = isOnPoint;
    el('repeat-plain-field').hidden = isOnPoint || el('repeat-layout').value !== 'alternate';
    el('repeat-triangle-field').hidden = !isOnPoint;
    el('repeat-grid-hint').hidden = isOnPoint;
    el('repeat-on-point-hint').hidden = !isOnPoint;
  }

  // Each dialog: what it starts with, its live line and the change it applies, all read from its boxes. start is given
  // the quilt and the options open was given; only Repeat reads them.
  const TOOLS = {
    border: {
      start(state) {
        el('border-width').value = '3';
        fillFabricChoices(el('border-fabric'), state.fabrics);
      },
      line: (state) => borderLine(state, el('border-width').value),
      change: (state) => Q.borders.addBorder(state,
        { width: parseInches(el('border-width').value), fabricId: el('border-fabric').value || null }, Q.store.uid),
    },
    // On loose pieces the counts start empty, for the quilter to type. On a grid the sashing goes between its own blocks,
    // so its counts are shown in the line, not as boxes to type in.
    sashing: {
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
      },
      line: (state) => sashingLine(state, sashingForm()),
      change: (state) => Q.borders.addSashing(state, sashingAnswers(sashingForm()), Q.store.uid),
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
      start(state, { pieceIds }) {
        ui.repeatIds = pieceIds;
        el('repeat-across').value = '';
        el('repeat-down').value = '';
        el('repeat-name').value = Q.blocks.nextBlockName(state);
        el('repeat-setting').value = 'straight';
        el('repeat-layout').value = 'straight';
        fillFabricChoices(el('repeat-plain-fabric'), state.fabrics);
        fillFabricChoices(el('repeat-triangle-fabric'), state.fabrics);
        showRepeatChoices();
      },
      line: (state) => repeatLine(state, ui.repeatIds, repeatForm()),
      change: (state) => Q.blocks.repeat(state, ui.repeatIds, repeatAnswers(repeatForm()), Q.store.uid),
    },
  };

  // Set by init: the app's follow-ups and the open dialog's state.
  let ui = null;

  // A refusal turns the refusal colour, and marks the dialog's boxes invalid, only once the quilter has typed in this opening.
  function showLine(line) {
    const lineBox = part(ui.tool, 'line'), show = part(ui.tool, 'show');
    const showsRefusal = line.isRefusal && ui.typed;
    lineBox.textContent = line.text;
    lineBox.classList.toggle('refused', showsRefusal);
    for (const box of part(ui.tool, 'dialog').querySelectorAll(BOX)) {
      if (showsRefusal) box.setAttribute('aria-invalid', 'true');
      else box.removeAttribute('aria-invalid');
    }
    part(ui.tool, 'go').disabled = line.isRefusal;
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

  function apply() {
    if (refreshLine().isRefusal) return;
    const tool = ui.tool, change = TOOLS[tool].change(Q.store.state);
    const result = Q.quiltEdits.applyChange(change);
    if (result.applied) {
      part(tool, 'dialog').close();
      if (Q.ui) Q.ui.toast(doneText(tool, change));
      ui.afterChange(change, ui.opener);
    } else if (result.reason === 'locked') {
      if (Q.editor) Q.editor.layoutLocked();
    } else {
      showLine(refusalLine(result.message, change.pieceIds));
    }
  }

  // options: what the tool needs beyond the quilt; Repeat's is { pieceIds }, the pieces to repeat. Every tool is a layout
  // edit, so none opens while the layout is locked.
  function open(tool, options) {
    if (Q.store.state.locked) return;
    const dialog = part(tool, 'dialog');
    ui.tool = tool;
    ui.typed = false;
    ui.opener = document.activeElement;
    TOOLS[tool].start(Q.store.state, options);
    refreshLine();
    dialog.showModal();
    // The first box shown: Add sashing on a grid hides its counts.
    const box = [...dialog.querySelectorAll(BOX)].find((input) => !input.closest('[hidden]'));
    box.focus();
    box.select();
  }

  function bindDialog(tool) {
    const dialog = part(tool, 'dialog'), show = part(tool, 'show');
    const isBox = (target) => target.matches(BOX);
    dialog.addEventListener('input', (e) => isBox(e.target) && onTyping());
    dialog.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || !isBox(e.target)) return;
      e.preventDefault();
      apply();
    });
    // Repeat's selection is let go with its dialog: the next opening is given its own.
    dialog.addEventListener('close', () => {
      clearTimeout(ui.timer);
      ui.repeatIds = null;
    });
    part(tool, 'go').addEventListener('click', apply);
    if (show) {
      show.addEventListener('click', () => {
        dialog.close();
        ui.select(ui.pieceIds);
      });
    }
  }

  // Ticking Cornerstones is not typing: it works the line out again at once, and a refusal it brings keeps the plain
  // colour until a box has been typed in.
  function bindCornerstones() {
    el('sashing-cornerstones').addEventListener('change', () => {
      showCornerFabric();
      refreshLine();
    });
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
    ui = { select, afterChange, tool: null, typed: false, timer: 0, pieceIds: null, repeatIds: null, opener: null };
    for (const tool of Object.keys(TOOLS)) bindDialog(tool);
    bindCornerstones();
    bindRepeatLists();
  }

  Q.quiltTools = { parseInches, parseCount, borderText, resizeText, sashingText, repeatText, doneText, open, init };
})((window.Q = window.Q || {}));
