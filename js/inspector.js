/* Side-panel Quilt and Piece inspector, Block/Grid/Border contextual sections, and catch-up render scheduler.
 * Extracted from js/app.js to isolate side-panel rendering and bindings from toolbar and library wiring. */

import { arrangeBlocks } from './arrange-blocks.js';
import { blockPicker } from './block-picker.js';
import { blocks } from './blocks.js';
import { borderDialog } from './border-dialog.js';
import { colourPicker } from './colour-picker.js';
import { cutPlan } from './cut-plan.js';
import { cuttingPage } from './cutting-page.js';
import { editCore } from './edit-core.js';
import { editor } from './editor.js';
import { featureBlock } from './feature-block.js';
import { featureDialog } from './feature-dialog.js';
import { geo } from './geometry.js';
import { layout } from './layout.js';
import { markup } from './markup.js';
import { mixedGrids } from './mixed-grids.js';
import { quiltEdits } from './quilt-edits.js';
import { quiltTools } from './quilt-tools.js';
import { storageStatus } from './storage-status.js';
import { store } from './store.js';
import { targetDialog } from './target-dialog.js';
import { targetSize } from './target-size.js';
import { ui } from './ui.js';

const { $, $$, fmt, icon, safeHex } = ui;
const { html, raw } = markup;
const S = () => store.state;

let release = 'dev';
let onToggleLock = null;
let onSetSideTab = null;
let onRenderFabrics = null;

function field(label, inner, cls = '') {
  return html`<label class="field ${cls}"><span>${label}</span>${inner}</label>`;
}
function num(id, value, attrs = {}) {
  return html`<div class="input-unit"><input type="number" id="${id}" value="${value}"${attrs.min != null && html` min="${attrs.min}"`}${attrs.max != null && html` max="${attrs.max}"`}${attrs.step != null && html` step="${attrs.step}"`}><em>in</em></div>`;
}

// A typed number or name applies on its box's change, which the browser sends while the focus is already leaving the
// box for the next press or Tab. A rebuild inside that change would take away the control being pressed or tabbed to,
// so the side panel and the fabric list wait for catchUp instead.
let inspectorStale = false;
let fabricsStale = false;
let typedFieldChanging = false; // a side-panel number box's or the quilt name's change is being dispatched
let panelProject, fields;
let pressing = false; // from pointerdown or mousedown to pointerup, pointercancel or mouseup
function catchUp() {
  if (typedFieldChanging || pressing) return;
  if (fabricsStale && onRenderFabrics) onRenderFabrics();
  // The panel waits while the focus is in it: the Tab after a typed number lands on the next control there.
  if (inspectorStale && !$('#inspector').contains(document.activeElement)) renderInspector();
}

function initCatchUp() {
  const typedField = (el) => el.matches('#inspector input[type=number], #project-name');
  document.addEventListener('change', (e) => {
    if (typedField(e.target)) typedFieldChanging = true;
  }, true);
  document.addEventListener('change', () => {
    if (!typedFieldChanging) return;
    typedFieldChanging = false;
    setTimeout(catchUp);
  });
  // A touch sends its mousedown, and so the box's change, after its pointerup: the mouse events bound a press too.
  const pressEnded = () => {
    pressing = false;
    setTimeout(catchUp);
  };
  const pressStarted = () => {
    pressing = true;
  };
  for (const type of ['pointerdown', 'mousedown']) window.addEventListener(type, pressStarted, true);
  for (const type of ['pointerup', 'pointercancel', 'mouseup']) window.addEventListener(type, pressEnded, true);
  window.addEventListener('blur', pressEnded); // a release outside the window never arrives
  $('#inspector').addEventListener('focusout', () => setTimeout(catchUp));
}

function renderInspector() {
  const box = $('#inspector');
  const project = store.projectGeneration();
  if (panelProject === project && (typedFieldChanging ||
      (box.contains(document.activeElement) && document.activeElement.matches('input[type=number]')))) {
    // Don't rebuild under the user's cursor while they're typing, nor under the press or Tab that applied it.
    inspectorStale = true;
    return;
  }
  // Retire the outgoing controls before replacing them, including a
  // focused number or a print slider whose change has not yet arrived.
  fields?.abort();
  fields = new AbortController();
  panelProject = project;
  inspectorStale = false;
  // Repeated keyboard edits should stay on the same control after a redraw.
  // Limit this to repeatable actions. Contextual buttons have their own
  // fallback when the edit removes the section (refocusNoteSection).
  const focused = document.activeElement;
  const repeatId = box.contains(focused) && focused.matches('input[type=range], input[type=checkbox], select, [data-rot]') ? focused.id : '';
  const sel = editor.selectedPieces();
  box.innerHTML = sel.length ? selectionHtml(sel) : quiltHtml();
  for (const b of $$('[data-unlock]', box)) b.addEventListener('click', () => onToggleLock && onToggleLock());
  bindChangeButtons(box);
  (sel.length ? bindSelection : bindQuilt)(sel);
  if (repeatId) document.getElementById(repeatId)?.focus({ preventScroll: true });
  refocusNoteSection(focused);
}

// A file can specify finer increments than the inspector presets. Keep the
// selected numeric value intact until the quilter explicitly chooses a preset.
function snapOptions(step) {
  const options = [[1, '1″'], [0.5, '½″'], [0.25, '¼″'], [0.125, '⅛″']];
  if (!options.some(([v]) => v === step)) {
    const unit = [16, 32, 64].find(d => step * d === 1);
    options.push([step, unit ? `1/${unit}″` : `${step}″`]);
  }
  return options.map(([v, label]) =>
    html`<option value="${v}"${step === v && raw(' selected')}>${label}</option>`);
}

function quiltHtml() {
  const q = S().quilt;
  const usageRows = [...cuttingPage.neededTextByFabric(S())]
    .map(([id, buy]) => {
      const f = id && store.fabricById(id);
      const sw = f ? html`<i class="mini-swatch" style="${ui.swatchStyle(f)}"></i>` : html`<i class="mini-swatch empty"></i>`;
      return html`<li>${sw}<span>${f ? f.name : 'No fabric yet'}</span><b>${buy}</b></li>`;
    });
  // The amounts are multiplied by the copies, a setting that lives only in the cutting guide.
  const copies = cutPlan.settings(q).copies;
  const usageNote = (copies > 1 ? `for ${copies} copies; ` : '') + 'estimates; see the cutting guide';
  const snapOpts = snapOptions(q.snapStep);
  const side = quiltEdits.canvasSide, sideAttrs = { min: side.min, max: side.max, step: 0.5 };
  // The heading takes the focus when a Change dialog's Remove or Unlink takes away the button that opened it.
  return html`
      <div class="insp-head"><h3 tabindex="-1">Quilt</h3><p>${S().pieces.length} piece${S().pieces.length === 1 ? '' : 's'}</p></div>
      ${S().locked ? lockedNote() : editor.clipboardSize() ? html`<section class="insp-section">
        <button class="btn block" id="q-paste">${icon('copy')}Paste ${editCore.countText(editor.clipboardSize(), 'piece')}</button>
      </section>` : ''}
      <section class="insp-section">
        <h4>Finished size</h4>
        <div class="row gap">${field('Width', num('q-w', fmt(q.width), sideAttrs))}${field('Height', num('q-h', fmt(q.height), sideAttrs))}</div>
        <div class="presets">
          ${[['Baby', 36, 52], ['Throw', 50, 65], ['Twin', 70, 90], ['Queen', 90, 108], ['Mini', 24, 24]]
          .map(([n, w, h]) => html`<button class="chip" data-size="${w}x${h}">${n}</button>`)}
        </div>
      </section>
      ${wholeQuiltHtml(quiltTools.changeList(S()))}
      <section class="insp-section">
        <h4>Appearance</h4>
        <div class="row gap">
          ${field('Background', colourButton('q-bg', q.background))}
          ${field('Seam colour', colourButton('q-seam-color', q.seamColor))}
        </div>
        <label class="check"><input type="checkbox" id="q-seams"${q.seams && raw(' checked')}> Show seam lines</label>
      </section>
      <section class="insp-section">
        <h4>Grid &amp; snapping</h4>
        <div class="row gap">
          ${field('Grid size', num('q-grid', fmt(q.gridSize), { min: 0.25, step: 0.25 }))}
          ${field('Snap every', html`<select id="q-snap">${snapOpts}</select>`)}
        </div>
        <label class="check"><input type="checkbox" id="q-snap-grid"${q.snapGrid && raw(' checked')}> Snap to grid</label>
        <label class="check"><input type="checkbox" id="q-snap-pieces"${q.snapPieces && raw(' checked')}> Snap corners to other pieces</label>
      </section>
      ${usageRows.length ? html`<section class="insp-section"><h4>Fabric needed <small>(${usageNote})</small></h4><ul class="usage">${usageRows}</ul></section>` : ''}
      <section class="insp-section" hidden><h4>Storage</h4><p class="storage-line" id="storage-line"></p></section>
      <section class="insp-section"><p class="release-line">Version ${release}</p></section>`;
}

const colourButton = (id, c) => {
  const safe = safeHex(c);
  return html`<button type="button" class="colour-btn" id="${id}"><i style="background:${safe}"></i><span>${safe}</span></button>`;
};

// The Quilt panel's Whole quilt section: the Change of each node the quilt holds (quiltTools.changeList), then the
// tools that add to the layout. Change also opens while the layout is locked, to change fabrics; the other tools hide
// then, as Rotate does, and a locked quilt with nothing to change shows no section.
function wholeQuiltHtml(changes) {
  const { locked } = S();
  if (locked && !changes.length) return '';
  const joined = !locked && mixedGrids.combine(S());
  const join = joined ? html`<button class="btn block" id="q-join">Join as one block grid</button>
        <p class="hint">Keep designs linked. You can add sashing now or later.</p>` : '';
  const list = changes.length
    ? html`<ul class="change-list">${changes.map((change) => html`<li>${changeRowHtml(change, `q-${change.tool}-${change.node}`)}</li>`)}</ul>`
    : '';
  const design = joined || S();
  const tools = locked ? '' : html`
        ${arrangeBlocks.gridsOf(S()).length > 0 && html`<button class="btn block" id="q-arrange">Arrange blocks</button>`}
        <button class="btn block" id="q-border" data-tool="border">Add a border</button>
        ${S().fabrics.length >= 2 && html`<button class="btn block" id="q-pieced">Piece a border</button>`}
        <button class="btn block" id="q-sashing" data-tool="sashing">Add sashing</button>
        ${featureBlock.grid(design) && html`<button class="btn block" id="q-feature">Add a feature block</button>`}
        ${targetSize.grid(design) && html`<button class="btn block" id="q-target">Find a finished size</button>`}
        <button class="btn block" id="q-resize" data-tool="resize">Resize the quilt</button>`;
  return html`<section class="insp-section whole-quilt-section">
        <h4>Whole quilt</h4>
        ${join}${list}${tools}
      </section>`;
}

// A node's Change as a row: what the node is, and the button that opens its dialog (design §9.3). The button is
// described by the name, which alone tells two grids' Change blocks… apart, and carries the node its dialog opens on.
// Its id stays the node's across the panel's rebuilds, so the focus can come back to it (refocusNoteSection).
function changeRowHtml(change, id) {
  const { tool, node, name, label } = change;
  return html`<div class="change-row">
        <span class="change-name" id="${id}-name">${name}</span>
        <button class="btn sm" id="${id}" data-change="${tool}" data-node="${node}" aria-describedby="${id}-name">${label}</button>
      </div>`;
}

// Each Change button opens its node's dialog, while the layout is locked too.
function bindChangeButtons(box) {
  for (const b of $$('[data-change]', box)) b.addEventListener('click', () => {
    const { change, node } = b.dataset;
    if (change === 'changePiecedBorder') borderDialog.open(layout.borderIndexOf(node));
    else quiltTools.open(change, { node });
  });
}

function bindQuilt() {
  $('#q-pieced')?.addEventListener('click', () => borderDialog.open());
  $('#q-feature')?.addEventListener('click', featureDialog.open);
  $('#q-target')?.addEventListener('click', targetDialog.open);
  $('#q-arrange')?.addEventListener('click', () => arrangeBlocks.open());
  $('#q-paste')?.addEventListener('click', editor.paste);
  $('#q-join')?.addEventListener('click', () => {
    const joined = mixedGrids.combine(S());
    if (!joined) return;
    const change = editCore.changeWith(S(), { tree: editCore.treeOf(joined) });
    const result = quiltEdits.applyChange(change);
    if (result.reason === 'locked') editor.layoutLocked();
    else ui.toast(result.applied ? 'Joined the blocks in one grid' : result.message);
  });
  storageStatus.fillStorageLine($('#storage-line'));
  const q = () => S().quilt;
  const set = store.setViewSettings;
  const onNum = (id, key, min) =>
    $('#' + id).addEventListener('change', (e) => {
      const v = +e.target.value;
      if (v >= min) set({ [key]: v });
      else e.target.value = q()[key];
    }, { signal: fields.signal });
  // The canvas size is layout: it goes through the apply step, which refuses it while the layout is locked.
  // A size typed or picked is the whole quilt's, borders and all (canvasSize gives the centre what the borders leave).
  // canvasSize refuses a side outside the quilt's range, or one the borders leave no centre in, with the message the
  // quilter sees.
  const setCanvasSize = (size) => {
    const result = quiltEdits.applyChange(quiltEdits.canvasSize(S(), size));
    if (result.reason === 'locked') editor.layoutLocked();
    else if (!result.applied) ui.toast(result.message);
    return result.applied;
  };
  // An emptied box reads as 0, which canvasSize refuses like any other side out of range.
  const onSize = (id, key) =>
    $('#' + id).addEventListener('change', (e) => {
      if (!setCanvasSize({ [key]: +e.target.value })) e.target.value = q()[key];
    }, { signal: fields.signal });
  onSize('q-w', 'width');
  onSize('q-h', 'height');
  onNum('q-grid', 'gridSize', 0.25);
  $('#q-snap').addEventListener('change', (e) => set({ snapStep: +e.target.value }));
  const pickInto = (id, key, title) =>
    $('#' + id).addEventListener('click', async () => {
      const project = store.projectGeneration(), original = q()[key];
      const c = await colourPicker.pick(original, title);
      if (!c || project !== store.projectGeneration()) return;
      if (q()[key] !== original) {
        ui.toast(`${title} changed while you were choosing. Choose again to replace it.`);
        return;
      }
      set({ [key]: c });
    });
  pickInto('q-bg', 'background', 'Background colour');
  pickInto('q-seam-color', 'seamColor', 'Seam colour');
  $('#q-seams').addEventListener('change', (e) => set({ seams: e.target.checked }));
  $('#q-snap-grid').addEventListener('change', (e) => set({ snapGrid: e.target.checked }));
  $('#q-snap-pieces').addEventListener('change', (e) => set({ snapPieces: e.target.checked }));
  for (const b of $$('[data-size]')) {
    b.addEventListener('click', () => {
      const [w, h] = b.dataset.size.split('x').map(Number);
      if (setCanvasSize({ width: w, height: h })) editor.fit();
    });
  }
  // The tools that add to the layout are absent while it is locked.
  for (const b of $$('[data-tool]', $('#inspector'))) b.addEventListener('click', () => quiltTools.open(b.dataset.tool));
}

// The selection's Left, Top, Size (a percent) and Angle unrounded; NaN where a box shows "mixed" or has no box.
function exactSelectionValues(sel = editor.selectedPieces(), bounds = editor.selectionBounds(sel)) {
  // Resizing there and back can leave a scale such as 0.9999999999999999, so pieces compare by the percent shown.
  const percents = new Set(sel.map((p) => Math.round(geo.pieceScale(p) * 100)));
  return {
    left: bounds ? bounds.minX : NaN,
    top: bounds ? bounds.minY : NaN,
    scale: percents.size === 1 ? geo.pieceScale(sel[0]) * 100 : NaN,
    angle: sel.length === 1 ? sel[0].rotation || 0 : NaN,
  };
}

// What the Size, Left, Top and Angle boxes show for the selection; '' where a box shows "mixed" or has no box. The
// template fills the boxes from this, and an emptied box is put back from it, so the two cannot disagree.
function shownSelectionValues(sel = editor.selectedPieces(), bounds = editor.selectionBounds(sel)) {
  const exact = exactSelectionValues(sel, bounds);
  const shown = (value, format) => (Number.isNaN(value) ? '' : format(value));
  return {
    left: shown(exact.left, fmt),
    top: shown(exact.top, fmt),
    scale: shown(exact.scale, Math.round),
    angle: shown(exact.angle, fmt),
  };
}

// The places after the point in a number as typed; an exponent form (1e2) counts none.
const placesTyped = (text) => (/e/i.test(text) ? 0 : (text.split('.')[1] || '').length);
// True when the typed text is the value, written to the places typed: 3.125 for an edge at 3.1249618.
const readsAs = (text, value) => Number.isFinite(value) && +value.toFixed(Math.min(placesTyped(text), 20)) === +text;

function selectionFabricHtml(sel) {
  const first = sel[0], id = first.fabricId || '';
  const mixed = sel.some((piece) => (piece.fabricId || '') !== id);
  const fabric = !mixed && store.fabricById(id);
  if (!fabric) return html`<button class="btn block dashed" id="s-pick-fabric">${icon('fabric')}${
        mixed ? 'Mixed fabrics — choose one' : 'Choose a fabric'
      }</button>`;
  const fill = first.fill || {};
  return html`<div class="current-fabric"><i class="swatch" style="${ui.swatchStyle(fabric)}"></i>
          <div><strong>${fabric.name}</strong><span>${fabric.kind === 'color' ? fabric.color : 'Print'}${fabric.directional ? ' · directional' : ''}</span></div>
          <button class="icon-btn xs" id="s-same-fabric" data-tip="Select every piece in this fabric" aria-label="Select every piece in this fabric">${icon('select')}</button>
          <button class="icon-btn xs" id="s-clear-fabric" data-tip="Remove fabric" aria-label="Remove fabric">${icon('x')}</button></div>${fabric.kind === 'image' && html`
          <label class="slider"><span>Print scale</span><output>${Math.round((fill.zoom || 1) * 100)}%</output><input type="range" id="s-zoom" min="0.25" max="4" step="0.05" value="${fill.zoom || 1}"></label>
          <label class="slider"><span>Print angle</span><output>${fill.rotation || 0}°</output><input type="range" id="s-frot" min="0" max="359" step="1" value="${fill.rotation || 0}"></label>
          <label class="slider"><span>Shift across</span><output>${fmt(fill.offsetX || 0)}″</output><input type="range" id="s-fx" min="-12" max="12" step="0.05" value="${fill.offsetX || 0}"></label>
          <label class="slider"><span>Shift down</span><output>${fmt(fill.offsetY || 0)}″</output><input type="range" id="s-fy" min="-12" max="12" step="0.05" value="${fill.offsetY || 0}"></label>
          <button class="link-btn" id="s-reset-fill">Reset print placement</button>`}`;
}

function selectionHtml(sel) {
  const single = sel.length === 1 ? sel[0] : null;
  const shape = single && store.shapeById(single.shapeId);
  // Null when no selected piece has a shape to draw; such a selection has no size or place to show.
  const b = editor.selectionBounds(sel);
  const shown = shownSelectionValues(sel, b);
  const cut = cuttingPage.cutLine(S(), sel);

  return html`
      <div class="insp-head">
        <h3 tabindex="-1">${single ? (shape ? shape.name : 'Piece') : `${sel.length} pieces`}</h3>
        ${b ? html`<p>${fmt(b.w)}″ × ${fmt(b.h)}″</p>` : ''}
        ${cut ? html`<p class="insp-cut">${cut}</p>` : ''}
      </div>
      <section class="insp-section"><h4>Fabric</h4>${selectionFabricHtml(sel)}</section>
      <section class="insp-section">
        <button class="btn block sm" id="s-save-block">${icon('blocks')}Save as block</button>
        <button class="btn block sm" id="s-copy">${icon('copy')}Copy to another quilt</button>
      </section>
      ${blockSectionHtml(blockNote(sel))}
      ${gridSectionHtml(gridNote(sel))}
      ${borderSectionHtml(borderNote(sel))}
      ${S().locked ? lockedNote() : html`<section class="insp-section">
        <h4>Rotate</h4>
        <div class="btn-row">
          <button class="btn sm" id="s-ccw90" data-rot="-90" data-tip="Rotate 90° anticlockwise (Shift+R)" aria-label="Rotate 90° anticlockwise (Shift+R)">${icon('rot-ccw')}90°</button>
          <button class="btn sm" id="s-ccw45" data-rot="-45" aria-label="Rotate 45° anticlockwise">${icon('rot-ccw')}45°</button>
          <button class="btn sm" id="s-cw45" data-rot="45" aria-label="Rotate 45° clockwise">${icon('rot-cw')}45°</button>
          <button class="btn sm" id="s-cw90" data-rot="90" data-tip="Rotate 90° clockwise (R)" aria-label="Rotate 90° clockwise (R)">${icon('rot-cw')}90°</button>
        </div>
        ${single ? field('Angle', html`<div class="input-unit"><input type="number" id="s-angle" value="${shown.angle}" step="1"><em>°</em></div>`, 'inline') : ''}
      </section>
      <section class="insp-section">
        <h4>Mirror</h4>
        <div class="btn-row two">
          <button class="btn sm" data-flip="h" data-tip="Mirror left ↔ right (H)">${icon('flip-h')}Horizontal</button>
          <button class="btn sm" data-flip="v" data-tip="Mirror top ↕ bottom (V)">${icon('flip-v')}Vertical</button>
        </div>
      </section>
      <section class="insp-section">
        <h4>Size &amp; position</h4>
        <div class="row gap">
          ${field('Size', html`<div class="input-unit"><input type="number" id="s-scale" value="${shown.scale}" min="5" step="5" placeholder="mixed"><em>%</em></div>`)}
          ${b ? field('Left', num('s-x', shown.left, { step: 0.25 })) : ''}
          ${b ? field('Top', num('s-y', shown.top, { step: 0.25 })) : ''}
        </div>
      </section>
      <section class="insp-section">
        <div class="btn-row two">
          <button class="btn sm" id="s-dup" data-tip="Duplicate alongside (Ctrl+D)">${icon('copy')}Duplicate</button>
          <button class="btn sm danger-ghost" id="s-del" data-tip="Delete (Del)">${icon('trash')}Delete</button>
          <button class="btn sm" id="s-front">${icon('front')}To front</button>
          <button class="btn sm" id="s-back">${icon('back')}To back</button>
        </div>
      </section>`}`;
}

function lockedNote() {
  return html`<section class="insp-section locked-note">
        <p>${icon('lock')}<span>The layout is locked, so pieces can't be moved by accident. You can still choose fabrics.</span></p>
        <button class="btn sm block" data-unlock>${icon('unlock')}Unlock layout</button>
      </section>`;
}

// ---------------------------------------------------------------- the side panel's Block section
// What the selection holds of linked blocks, and the buttons that act on them (design section 1.9). Repeat as a block
// and Unlink are layout edits, hidden while the layout is locked as Rotate is; the Select buttons only select. Unlink
// alone changes the quilt as it is pressed (Repeat opens its dialog first), so the focus is never sent to it.
const REPEAT_LINE = 'Repeat these pieces across the quilt as linked blocks: a change to a piece in one block changes it in all.';
const MIXED_LINE = 'This selection holds linked blocks and other pieces. Unlink frees the blocks, whose pieces stay in their grid: Repeat as a block takes only loose pieces.';
// The mixed line, unless the selection holds a whole grid: Unlink unlinks that grid whole, freed blocks and all
// (quiltEdits.unlinkPieces), so the line says so, in the Grid section's words for a whole grid.
function mixedLine(sel) {
  const gridCount = quiltEdits.wholeGridIds(S(), sel.map((piece) => piece.id)).size;
  if (!gridCount) return MIXED_LINE;
  return gridCount === 1
    ? 'The whole grid is selected: Unlink makes all it lays plain pieces.'
    : `${gridCount} whole grids are selected: Unlink makes all they lay plain pieces.`;
}
const REPEAT_BUTTON = { id: 's-repeat', label: 'Repeat as a block', isLayoutEdit: true };
const UNLINK_BUTTON = { id: 's-unlink', label: 'Unlink', isLayoutEdit: true, editsWhenPressed: true };
const selectAllButton = (definition, placedCount) =>
  ({ id: 's-select-all-blocks', label: `Select all ${placedCount}`, data: { definition: definition.id } });
const selectItsBlockButton = (block) =>
  ({ id: 's-select-its-block', label: 'Select its block', data: { definition: block.definition.id, placed: block.placedId } });

// The placed blocks the selection touches, split into those it holds whole and those it holds in part, and how many
// selected pieces are in none. placedCountOf(definition) is how many placed blocks the definition has.
function linkedSelection(sel) {
  const byDefinition = new Map(); // definition id -> placed id -> placed block
  for (const block of blocks.placedBlocks(S()).values()) {
    if (!byDefinition.has(block.definition.id)) byDefinition.set(block.definition.id, new Map());
    byDefinition.get(block.definition.id).set(block.placedId, block);
  }
  const selectedCount = new Map(); // placed block -> how many of its pieces are selected
  let slots = 0, independent = 0;
  for (const piece of sel) {
    const link = piece.block, placed = link && byDefinition.get(link.id);
    const block = placed && placed.get(link.placed);
    if (block) selectedCount.set(block, (selectedCount.get(block) || 0) + 1);
    else if (piece.origin.kind === 'loose' || isCellsOwnPiece(piece)) independent++;
    else slots++;
  }
  const whole = [], partial = [];
  for (const [block, count] of selectedCount) {
    if (count === block.pieces.length) whole.push(block);
    else partial.push({ block, count });
  }
  return {
    whole, partial, slots, independent,
    placedCountOf: (definition) => byDefinition.get(definition.id).size,
  };
}

function wholeBlocksNote(definition, count, placedCount) {
  const name = definition.name;
  if (placedCount === 1) return { line: `${name} · its only linked block.`, buttons: [UNLINK_BUTTON] };
  return {
    line: `${name} · ${count} of ${placedCount} linked blocks. A fabric chosen here changes in all ${placedCount}.`,
    buttons: count < placedCount ? [selectAllButton(definition, placedCount), UNLINK_BUTTON] : [UNLINK_BUTTON],
  };
}

function partOfBlockNote(block, count, placedCount) {
  const pieces = count === 1 ? 'One piece' : `${count} pieces`, them = count === 1 ? 'it' : 'them', name = block.definition.name;
  const line = placedCount === 1
    ? `${pieces} of ${name}, its only linked block.`
    : `${pieces} of ${name}, linked in ${placedCount} blocks. A change to ${them} here (fabric, move, turn, mirror, size or delete) changes ${them} in all ${placedCount}.`;
  return { line, buttons: [selectItsBlockButton(block)] };
}

// Unlink acts on whole placed blocks only, so a selection holding none is offered no button.
const piecesOfBlocksNote = (count) => ({
  line: count === 1 ? 'Pieces of 1 linked block. Select the whole block to unlink it.' : `Pieces of ${count} linked blocks. Select a whole block to unlink it.`,
  buttons: [],
});

// The Block section's { line, buttons }, or null when it has nothing to say. Only a selection holding a linked piece
// asks for the placed blocks, so a quilt of plain pieces redraws its panel as it did before linked blocks. Repeat is
// offered by its own rule, and only while it can apply: the layout unlocked.
function blockNote(sel) {
  const linked = sel.some((piece) => piece.block) ? linkedSelection(sel) : null;
  if (!linked || (!linked.whole.length && !linked.partial.length)) {
    return !S().locked && blocks.hasRepeatablePiece(S(), sel) ? { line: REPEAT_LINE, buttons: [REPEAT_BUTTON] } : null;
  }
  const { whole, partial, slots, independent, placedCountOf } = linked;
  if (whole.length) {
    const { definition } = whole[0];
    const isOneDefinitionOnly = !partial.length && !independent && whole.every((block) => block.definition === definition);
    return isOneDefinitionOnly ? wholeBlocksNote(definition, whole.length, placedCountOf(definition)) : { line: mixedLine(sel), buttons: [UNLINK_BUTTON] };
  }
  if (partial.length === 1 && !independent) {
    const { block, count } = partial[0];
    const note = partOfBlockNote(block, count, placedCountOf(block.definition));
    if (slots) note.line += slots === 1
      ? ' One other selected piece is outside this block.'
      : ` ${slots} other selected pieces are outside this block.`;
    return note;
  }
  return piecesOfBlocksNote(partial.length);
}

// A side panel section of a line and buttons, its class names from `kind` ('block', 'grid' or 'border'), led by the
// Change of what laid the selection when the note has one; none without a note, and no line when the note has none.
function noteSectionHtml(note, kind, heading) {
  if (!note) return '';
  const buttons = S().locked ? note.buttons.filter((button) => !button.isLayoutEdit) : note.buttons;
  const dataAttrs = (data = {}) => Object.entries(data)
    .filter(([key]) => /^[a-z0-9-]+$/i.test(key))
    .map(([key, value]) => html` data-${raw(key)}="${value}"`);
  const buttonHtml = (button) => html`<button class="btn sm" id="${button.id}"${button.editsWhenPressed && raw(' data-edits-when-pressed')}${dataAttrs(button.data)}>${button.label}</button>`;
  return html`<section class="insp-section ${kind}-section">
        <h4 tabindex="-1">${heading}</h4>
        ${note.change ? changeRowHtml(note.change, 's-change') : ''}
        ${note.line ? html`<p class="${kind}-line">${note.line}</p>` : ''}
        ${buttons.length ? html`<div class="${kind}-actions">${buttons.map(buttonHtml)}</div>` : ''}
      </section>`;
}
const blockSectionHtml = (note) => noteSectionHtml(note, 'block', 'Block');
const gridSectionHtml = (note) => noteSectionHtml(note, 'grid', 'Grid');
const borderSectionHtml = (note) => noteSectionHtml(note, 'border', 'Border');

// ---------------------------------------------------------------- the side panel's Grid section
// A piece a grid lays moves only with its whole grid (design §9.1), so a selection touching a grid offers Select the
// whole grid, which only selects; one holding every piece of the grids it touches says so. The section is led by what
// laid the selection, with its Change (design §9.3), when the selection is of one node's pieces.
const selectGridButton = (count) => ({ id: 's-select-grid', label: count === 1 ? 'Select the whole grid' : `Select the ${count} whole grids` });

// The grids the selection holds pieces of, by id, in the centre's order.
function gridsTouched(sel) {
  const nodes = new Set(sel.map((piece) => piece.origin.node));
  return S().layout.centre.grids.filter((grid) => nodes.has(grid.id)).map((grid) => grid.id);
}

// A cell's own piece (a block freed by Unlink, a drawn piece the sashing went round) moves on its own (design §9.1), and
// some of one linked block's pieces move in every block, as the Block section says; so only a selection holding a
// piece that stays with its grid is told to select the grid to move it.
const isCellsOwnPiece = (piece) => piece.origin.kind === 'cell';
// True when the pieces are parts of one copy but not all of it, which a drag moves as an edit of its definition's parts
// (quiltEdits.moveRefusal); a whole copy stays in its grid, and parts of two copies are refused.
function isPartOfOneBlock(pieces) {
  const { node, cell } = pieces[0].origin;
  const isOfThatCopy = (piece) => piece.origin.kind === 'part' && piece.origin.node === node && piece.origin.cell === cell;
  return pieces.every(isOfThatCopy) && S().pieces.filter(isOfThatCopy).length > pieces.length;
}
// What a drag does to the selection's pieces in the grids it touches, `inGrids`; null when they move only with their grid.
function dragText(sel, inGrids) {
  if (inGrids.every(isCellsOwnPiece)) return sel.length === 1 ? 'it on its own' : 'them on their own';
  if (isPartOfOneBlock(inGrids)) return inGrids.length === 1 ? 'this piece in every block' : 'these pieces in every block';
  return null;
}
function partOfGridsLine(sel, touched) {
  const touchedIds = new Set(touched), drags = dragText(sel, sel.filter((piece) => touchedIds.has(piece.origin.node)));
  if (!drags) return 'Laid in a grid. Select the whole grid to move it.';
  const isOneGrid = touched.length === 1;
  const where = isOneGrid ? 'In a grid.' : `In ${touched.length} grids.`;
  const toMoveGrids = isOneGrid ? 'move the grid, select the whole grid.' : 'move the grids, select the whole grids.';
  if (S().locked) return `${where} To ${toMoveGrids}`;
  return `${where} A drag moves ${drags}; to ${toMoveGrids}`;
}

// The Grid section's { line, buttons, change }, or null when the selection holds no piece a grid lays.
function gridNote(sel) {
  const touched = gridsTouched(sel);
  if (!touched.length) return null;
  const ids = sel.map((piece) => piece.id), change = quiltTools.selectionChange(S(), ids), whole = quiltEdits.wholeGridIds(S(), ids);
  const actions = arrangeBlocks.gridsOf(S()).some((g) => touched.includes(g.id))
    ? [{ id: 's-arrange', label: 'Arrange blocks', isLayoutEdit: true }] : [];
  if (touched.some((id) => !whole.has(id))) return { line: partOfGridsLine(sel, touched), buttons: [...actions, selectGridButton(touched.length)], change };
  const drags = S().locked ? '' : touched.length === 1 ? ' A drag moves it, with all it lays.' : ' A drag moves them, with all they lay.';
  return { line: (touched.length === 1 ? 'The whole grid is selected.' : `${touched.length} whole grids are selected.`) + drags, buttons: actions, change };
}

// ---------------------------------------------------------------- the side panel's Border section
// A border's strips stay where it lays them (design §9.4), so a selection holding one is led to its border's Change:
// here when the selection is that border's strips alone, else in the Quilt panel, which lists every border's
// (quiltEdits.BORDERS_REACHED).

// The Border section's { line, buttons, change }, or null when the selection holds no border strip.
function borderNote(sel) {
  if (!sel.some((piece) => piece.origin.kind === 'border')) return null;
  const change = quiltTools.selectionChange(S(), sel.map((piece) => piece.id));
  return change ? { line: '', buttons: [], change } : { line: quiltEdits.BORDERS_REACHED, buttons: [] };
}

// The Block, Grid and Border sections' buttons, and the Change buttons, rebuild the side panel (Unlink and the Select
// buttons at once, Repeat and Change once applied), which takes the pressed button off the page. So a keyboard user
// carries on where they were, the focus goes to the button with its id in the new panel, else to the first of the
// section's own buttons, else to the section's heading; never to a button that changes the quilt as it is pressed,
// which the next Enter would press. A panel left without the section (a block freed by Unlink stays in its grid, which Repeat does not
// take; Remove sashing takes the Quilt panel's Change sashing… away) takes the focus at its own heading.
function refocusNoteSection(pressed) {
  const pressedIn = pressed && !pressed.isConnected && pressed.closest('.block-section, .grid-section, .border-section, .whole-quilt-section');
  if (!pressedIn) return;
  const isFocusable = (button) => !button.hasAttribute('data-edits-when-pressed');
  const again = $$('#inspector button').find((button) => button.id === pressed.id && isFocusable(button));
  const kind = ['block', 'grid', 'border'].find((name) => pressedIn.classList.contains(`${name}-section`));
  const section = kind && $(`#inspector .${kind}-section`);
  const own = section ? $$(`.${kind}-actions button`, section).filter(isFocusable) : [];
  const target = again || own[0] || (section && $('h4', section)) || $('#inspector .insp-head h3');
  if (target) target.focus({ preventScroll: true });
}

// The ids of the linked pieces whose link passes the test, in drawing order.
const linkedPieceIds = (isWanted) => S().pieces.filter((piece) => piece.block && isWanted(piece.block)).map((piece) => piece.id);

// A layout edit: the apply step refuses it while the layout is locked, as it does the canvas size. A whole grid among
// the ids is unlinked whole, all it lays becoming loose pieces (quiltEdits.unlinkPieces). It says what it did as
// Change's Unlink… does.
function unlinkBlocks(ids) {
  const change = quiltEdits.unlinkPieces(S(), ids, store.uid), result = quiltEdits.applyChange(change);
  if (result.applied) ui.toast(quiltTools.doneText('unlink', change));
  else if (result.reason === 'locked') editor.layoutLocked();
  else ui.toast(result.message);
}

function bindSelection(sel) {
  for (const b of $$('[data-rot]')) b.addEventListener('click', () => editor.rotateSelected(+b.dataset.rot));
  for (const b of $$('[data-flip]')) b.addEventListener('click', () => editor.flipSelected(b.dataset.flip));
  const on = (id, ev, fn) => {
    const n = $('#' + id);
    if (n) n.addEventListener(ev, fn, { signal: fields.signal });
  };
  // An emptied box has no number to apply, and 0 would move or turn the piece: it makes no edit. After any other
  // number the box keeps the typed text only when it reads as the selection's value. A number the quilt refused, one
  // that changed nothing, and one brought into range (405° is 45°) all show the selection's own value: none of them
  // is followed by a redraw that would correct the box.
  const onBox = (id, key, apply) =>
    on(id, 'change', (e) => {
      const typed = e.target.value;
      if (typed !== '') apply(+typed);
      if (typed === '' || !readsAs(typed, exactSelectionValues()[key])) e.target.value = shownSelectionValues()[key];
    });
  onBox('s-angle', 'angle', editor.setRotation);
  onBox('s-scale', 'scale', (percent) => percent > 0 && editor.setScale(percent / 100));
  // The inspector accepts canvas marks. Round only the typed destination.
  // The distance from the stored edge to that mark may need more precision.
  onBox('s-x', 'left', left => editor.setPosition(geo.round(left), null));
  onBox('s-y', 'top', top => editor.setPosition(null, geo.round(top)));
  on('s-save-block', 'click', () => blockPicker.saveSelection([...editor.selection]));
  on('s-copy', 'click', () => {
    if (editor.copySelected()) ui.toast('Copied. Open the other quilt in this tab and choose Paste in the Quilt panel.');
  });
  on('s-dup', 'click', editor.duplicateSelected);
  on('s-del', 'click', editor.deleteSelected);
  on('s-front', 'click', () => editor.reorder('front'));
  on('s-back', 'click', () => editor.reorder('back'));
  on('s-pick-fabric', 'click', () => onSetSideTab && onSetSideTab('fabrics'));
  on('s-clear-fabric', 'click', () => editor.applyFabric(null));
  on('s-same-fabric', 'click', () => {
    const id = sel[0].fabricId;
    editor.setSelection(S().pieces.filter((p) => p.fabricId === id).map((p) => p.id));
    onSetSideTab && onSetSideTab('fabrics');
    ui.toast('Now click a fabric to swap it in everywhere');
  });
  on('s-reset-fill', 'click', () => editor.setFill({ zoom: 1, rotation: 0, offsetX: 0, offsetY: 0 }));

  const ids = sel.map((p) => p.id);
  on('s-repeat', 'click', () => quiltTools.open('repeat', { pieceIds: ids }));
  on('s-unlink', 'click', () => unlinkBlocks(ids));
  on('s-select-all-blocks', 'click', (e) => {
    const { definition } = e.currentTarget.dataset;
    editor.setSelection(linkedPieceIds((link) => link.id === definition));
  });
  on('s-select-its-block', 'click', (e) => {
    const { definition, placed } = e.currentTarget.dataset;
    editor.setSelection(linkedPieceIds((link) => link.id === definition && link.placed === placed));
  });
  on('s-arrange', 'click', () => arrangeBlocks.open(null, sel[0]));
  on('s-select-grid', 'click', () => {
    const grids = new Set(gridsTouched(sel));
    editor.setSelection(ids.concat(S().pieces.filter((piece) => grids.has(piece.origin.node) && !editor.selection.has(piece.id)).map((piece) => piece.id)));
  });

  // The panel owns the temporary picture. Discard it if the selection
  // changes or a different project opens before the slider is released.
  let previewing = false;
  fields.signal.addEventListener('abort', () => {
    if (previewing) editor.drawPieces(S().pieces);
  }, { once: true });
  const slider = (id, key, label) => {
    on(id, 'input', ({ target }) => {
      const v = +target.value;
      target.previousElementSibling.textContent = label(v);
      const change = quiltEdits.setFill(S(), ids, { [key]: v });
      if (!change.ok) return;
      previewing = true;
      editor.drawPieces(layout.view(change.tree, layout.libraryOf(S().shapes)).pieces);
    });
    on(id, 'change', ({ target }) => {
      previewing = false;
      if (!editor.setFill({ [key]: +target.value }, ids)) editor.drawPieces(S().pieces);
    });
  };
  slider('s-zoom', 'zoom', (v) => Math.round(v * 100) + '%');
  slider('s-frot', 'rotation', (v) => v + '°');
  slider('s-fx', 'offsetX', (v) => fmt(v) + '″');
  slider('s-fy', 'offsetY', (v) => fmt(v) + '″');
}

function init({ release: rel = 'dev', toggleLock, setSideTab, renderFabricLibrary } = {}) {
  release = rel;
  onToggleLock = toggleLock || null;
  onSetSideTab = setSideTab || null;
  onRenderFabrics = renderFabricLibrary || null;
  initCatchUp();
}

export const inspector = {
  init,
  render: renderInspector,
  refocusNoteSection,
  isTypedFieldChanging: () => typedFieldChanging,
  setFabricsStale: (stale) => {
    fabricsStale = Boolean(stale);
  },
};
