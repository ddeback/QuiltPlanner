/* Quilt tools: the whole-quilt dialogs (add a border, add sashing, resize). They ask the questions,
 * read the typed sizes and hand the change to Q.quiltEdits. */
(function (Q) {
  'use strict';

  // ---------------------------------------------------------------- typed sizes

  const TYPE_A_SIZE = 'Type a size such as 2.5 or 2 1/2';
  const TYPE_BLOCK_COUNTS = 'Type how many blocks the quilt has across and down';
  const FRACTION_GLYPHS = { '⅛': 1 / 8, '¼': 1 / 4, '⅜': 3 / 8, '½': 1 / 2, '⅝': 5 / 8, '¾': 3 / 4, '⅞': 7 / 8 };
  // iOS smart punctuation can turn a typed " into ” or “ (not checked on a device).
  const UNIT = /(?:″|"|”|“|in)$/;
  const DECIMAL = /^(?:[0-9]+(?:[.,][0-9]*)?|[.,][0-9]+)$/;
  const FRACTION = /^([0-9]+)\/([0-9]+)$/;
  const WHOLE_AND_FRACTION = /^([0-9]+)[ -]([0-9]+)\/([0-9]+)$/;
  const WHOLE_AND_GLYPH = /^(?:([0-9]+)[ -]?)?([⅛¼⅜½⅝¾⅞])$/;
  const COUNT = /^[0-9]+$/;

  const properFraction = (top, bottom) => (+top >= 1 && +top < +bottom ? top / bottom : null);

  // Each form is matched as a whole pattern, so Number() only ever sees digits and one point.
  function inchesOf(text) {
    if (DECIMAL.test(text)) return Number(text.replace(',', '.'));
    let m = FRACTION.exec(text);
    if (m) return properFraction(m[1], m[2]);
    m = WHOLE_AND_FRACTION.exec(text);
    if (m) {
      const fraction = properFraction(m[2], m[3]);
      return fraction === null ? null : Number(m[1]) + fraction;
    }
    m = WHOLE_AND_GLYPH.exec(text);
    if (m) return Number(m[1] || 0) + FRACTION_GLYPHS[m[2]];
    return null;
  }

  // Number() reads a long enough run of digits as Infinity, so a size or count must also be finite.
  function parseInches(raw) {
    const value = inchesOf(String(raw).trim().replace(UNIT, '').trim());
    return Number.isFinite(value) && value > 0 ? value : null;
  }

  function parseCount(raw) {
    const text = String(raw).trim();
    const count = COUNT.test(text) ? Number(text) : null;
    return Number.isFinite(count) && count >= 1 ? count : null;
  }

  // ---------------------------------------------------------------- the dialogs' live lines

  // A pieces box this much smaller than the canvas leaves a gap the border would not close.
  const GAP_SLACK = 0.01;
  // addBorder and addSashing need ids for the pieces they work out; a line only reads the sizes.
  const lineUid = (prefix) => prefix;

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
    return plainLine(`Cut strips ${formatInches(cut)} wide. The quilt becomes ${sizeText(change.quilt.width, change.quilt.height)}.` + piecesGapText(state));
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

  // How the counts divide the quilt: "2 blocks across, 3 down, each 12″ × 12″".
  const blocksText = (quilt, cols, rows) =>
    `${cols} ${cols === 1 ? 'block' : 'blocks'} across, ${rows} down, each ${sizeText(quilt.width / cols, quilt.height / rows)}`;

  // The refusal for pieces across a block edge is the one that depends on how the quilt is divided. A refusal in the
  // Change contract carries no kind, so this one is told by its wording.
  const crossesBlockEdge = (message) => message.endsWith(' a block edge');

  // The cut is Q.cutPlan.cutSize, as for a border's strips, so the line and the guide agree.
  function sashingLine(state, form) {
    const answers = sashingAnswers(form);
    const { cols, rows, width } = answers;
    if (cols === null || rows === null) return refusalLine(TYPE_BLOCK_COUNTS);
    if (width === null) return refusalLine(TYPE_A_SIZE);
    const change = Q.borders.addSashing(state, answers, lineUid);
    const blocks = blocksText(state.quilt, cols, rows);
    if (!change.ok) {
      const message = crossesBlockEdge(change.message) ? `${blocks}: ${change.message}` : change.message;
      return refusalLine(message, change.pieceIds);
    }
    const cut = Q.cutPlan.cutSize(width, Q.cutPlan.settings(state.quilt).seam);
    return plainLine(`${blocks}. Cut sashing ${Q.cutPlan.formatInches(cut)} wide. The quilt becomes ${sizeText(change.quilt.width, change.quilt.height)}.`);
  }

  const borderText = (state, raw) => borderLine(state, raw).text;
  const resizeText = (state, raw) => resizeLine(state, raw).text;
  const sashingText = (state, form) => sashingLine(state, form).text;

  const DONE = { border: 'Border added', resize: 'Quilt resized', sashing: 'Sashing added' };

  // A change that lowers "Snap every" says so: a setting the quilter chose has moved, and one undo puts both back.
  function doneText(tool, change) {
    const step = change.quilt.snapStep;
    if (step === undefined) return `${DONE[tool]} — Ctrl+Z to undo`;
    return `${DONE[tool]}. "Snap every" is now ${Q.cutPlan.formatInches(step)} so pieces stay on the grid — Ctrl+Z undoes both`;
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

  // Each dialog: what it starts with, its live line and the change it applies, all read from its boxes.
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
    sashing: {
      start(state) {
        el('sashing-cols').value = '';
        el('sashing-rows').value = '';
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
      ui.afterChange(change);
    } else if (result.reason === 'locked') {
      if (Q.editor) Q.editor.layoutLocked();
    } else {
      showLine(refusalLine(result.message, change.pieceIds));
    }
  }

  function open(tool) {
    if (Q.store.state.locked) return;
    const dialog = part(tool, 'dialog');
    ui.tool = tool;
    ui.typed = false;
    TOOLS[tool].start(Q.store.state);
    refreshLine();
    dialog.showModal();
    const box = dialog.querySelector(BOX);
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
    dialog.addEventListener('close', () => clearTimeout(ui.timer));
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

  // select(pieceIds) shows pieces as the cutting guide's Show does; afterChange(change) follows an applied change.
  function init({ select, afterChange }) {
    ui = { select, afterChange, tool: null, typed: false, timer: 0, pieceIds: null };
    for (const tool of Object.keys(TOOLS)) bindDialog(tool);
    bindCornerstones();
  }

  Q.quiltTools = { parseInches, parseCount, borderText, resizeText, sashingText, doneText, open, init };
})((window.Q = window.Q || {}));
