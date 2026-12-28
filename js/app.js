/* Application orchestrator: shape & fabric libraries, dialogs, toolbar, keyboard shortcuts, and boot.
 * Shared UI primitives live in ui (js/ui.js) and the side-panel inspector in inspector (js/inspector.js). */

import { arrangeBlocks } from './arrange-blocks.js';
import { blockPicker } from './block-picker.js';
import { blockStudio } from './block-studio.js';
import { builder } from './builder.js';
import { colourPicker } from './colour-picker.js';
import { cuttingGuide } from './cutting-guide.js';
import { editCore } from './edit-core.js';
import { editor } from './editor.js';
import { exporter } from './export.js';
import { geo } from './geometry.js';
import { inspector } from './inspector.js';
import { layout } from './layout.js';
import { layoutDialog } from './layout-dialog.js';
import { markup } from './markup.js';
import { patternImport } from './pattern-import.js';
import { printArea } from './print-area.js';
import { quiltEdits } from './quilt-edits.js';
import { quiltTools } from './quilt-tools.js';
import { recordChecks } from './record-checks.js';
import { samplePicker } from './sample-picker.js';
import { storageStatus } from './storage-status.js';
import { store } from './store.js';
import { ui, swStatus } from './ui.js';
import { yardage } from './yardage.js';

const { html } = markup;
const S = () => store.state;
const { $, $$, fmt, icon } = ui;
const releaseTag = $('meta[name="release"]');
const release = releaseTag ? releaseTag.content : 'dev';

function noticeAfterOpen(text) {
  ui.notice(text);
  fitBelowNotes();
}

function openingNotes() {
  const count = S().fabrics.filter(f => store.pictureUnavailable(f.id)).length;
  const photos = count && `Opened with ${count} ${count === 1 ? 'photo' : 'photos'} shown in grey. Original data kept. Edit the fabric to retry.`;
  return [ui.repairNotice(store.lastRepairs()), ui.shapesAddedNotice(store.lastShapesAdded()), photos].filter(Boolean).join('. ');
}

const shapeLibraryFocusKeeper = () => ui.libraryFocusKeeper($('#shape-library'), $('#btn-new-shape'));

// ---------------------------------------------------------------- shape library
function initShapeLibrary() {
  const lib = $('#shape-library');
  const shapeOfItem = (item) => item && store.shapeById(item.dataset.shapeId);
  lib.addEventListener('click', (e) => {
    if (!(e.target instanceof Element)) return;
    const item = e.target.closest('.shape-item');
    const shape = shapeOfItem(item);
    if (!shape) return;
    const act = e.target.closest('[data-act]');
    if (act && editor.layoutLocked()) return;
    if (act && act.dataset.act === 'edit') return editShape(shape);
    if (act && act.dataset.act === 'delete') return deleteShape(shape);
    editor.addPiece(shape.id);
  });
  // A key on one of the row's buttons does only that button's job.
  lib.addEventListener('keydown', (e) => {
    if (!(e.target instanceof Element)) return;
    const item = e.target.closest('.shape-item');
    if (item && e.target === item && (e.key === 'Enter' || e.key === ' ')) {
      const shape = shapeOfItem(item);
      if (!shape) return;
      e.preventDefault();
      editor.addPiece(shape.id);
    }
  });
  lib.addEventListener('dragstart', (e) => {
    if (!(e.target instanceof Element)) return;
    const item = e.target.closest('.shape-item');
    if (!item || !item.dataset.shapeId) return;
    e.dataTransfer.setData('application/x-quilt-shape', item.dataset.shapeId);
    e.dataTransfer.effectAllowed = 'copy';
  });
}

function renderShapeLibrary() {
  const lib = $('#shape-library');
  const focus = ui.libraryFocus(lib);
  lib.innerHTML = '';
  // The library only: a layout shape is made by the layout that lays it, so it is neither added nor edited here.
  for (const shape of layout.libraryOf(S().shapes)) {
    const b = geo.bounds(shape.points);
    const item = document.createElement('div');
    item.className = 'shape-item';
    item.setAttribute('data-shape-id', shape.id);
    item.draggable = true;
    item.tabIndex = 0;
    item.title = `Add ${shape.name}`;
    item.append(builder.thumb(shape.points, 48));
    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.innerHTML = html`<strong>${shape.name}</strong><span>${fmt(b.w)}″ × ${fmt(b.h)}″</span>`;
    item.append(meta);
    const actions = document.createElement('div');
    actions.className = 'item-actions';
    actions.innerHTML = html`<button class="icon-btn xs" data-act="edit" data-tip="Edit shape" aria-label="Edit shape">${icon('pencil')}</button><button class="icon-btn xs" data-act="delete" data-tip="Remove from library" aria-label="Remove from library">${icon('trash')}</button>`;
    item.append(actions);
    lib.append(item);
  }
  ui.refocusLibrary(lib, focus, $('#btn-new-shape'));
}

function editShape(shape) {
  $('#shape-dialog').addEventListener('close', shapeLibraryFocusKeeper(), { once: true });
  builder.open(shape);
}

// Preview and commit the same edit. The writer checks its revision again
// after confirmation in case the project changed while the dialog was open.
async function confirmRemoval(change, question, button) {
  const preview = editCore.prepare(S(), change);
  if (!preview.ok) {
    ui.toast(preview.message);
    return false;
  }
  if (!await ui.confirm(question, button, true)) return false;
  const result = quiltEdits.applyChange(change);
  if (!result.applied) ui.toast(result.message || 'The layout is locked. Unlock it before removing this item.');
  return result.applied;
}

// The confirmation counts every piece that goes: those cut from the shape, and all a linked block's grid lays when the
// block is left with no piece.
async function deleteShape(shape) {
  const giveFocusBack = shapeLibraryFocusKeeper();
  const change = quiltEdits.removeShape(S(), shape.id), used = change.removedCount;
  const msg = used
    ? `Remove “${shape.name}” from the library? ${used} piece${used > 1 ? 's' : ''} using it will also be removed from the quilt.`
    : `Remove “${shape.name}” from the library?`;
  if (await confirmRemoval(change, msg, 'Remove')) ui.toast('Shape removed — Ctrl+Z to undo');
  giveFocusBack();
}


function initFabricLibrary() {
  const lib = $('#fabric-library');
  const fabricOfItem = (item) => item && store.fabricById(item.dataset.fabricId);
  lib.addEventListener('click', (e) => {
    if (!(e.target instanceof Element)) return;
    const item = e.target.closest('.fabric-item');
    const f = fabricOfItem(item);
    if (!f) return;
    if (e.target.closest('.edit')) return openFabricDialog(f);
    if (!editor.applyFabric(f.id)) ui.toast('Select one or more pieces first, then click a fabric');
  });
  lib.addEventListener('keydown', (e) => {
    if (!(e.target instanceof Element)) return;
    const item = e.target.closest('.fabric-item');
    if (item && e.target === item && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      const f = fabricOfItem(item);
      if (f) editor.applyFabric(f.id) || ui.toast('Select one or more pieces first');
    }
  });
  lib.addEventListener('dragstart', (e) => {
    if (!(e.target instanceof Element)) return;
    const item = e.target.closest('.fabric-item');
    if (!item || !item.dataset.fabricId) return;
    e.dataTransfer.setData('application/x-quilt-fabric', item.dataset.fabricId);
    e.dataTransfer.effectAllowed = 'copy';
  });
}

function renderFabricLibrary() {
  if (inspector.isTypedFieldChanging()) {
    inspector.setFabricsStale(true);
    return;
  }
  inspector.setFabricsStale(false);
  const lib = $('#fabric-library');
  const selFabrics = new Set(editor.selectedPieces().map((p) => p.fabricId));
  const focus = ui.libraryFocus(lib);
  lib.innerHTML = '';
  for (const f of S().fabrics) {
    const item = document.createElement('div');
    item.className = 'fabric-item' + (selFabrics.has(f.id) ? ' active' : '');
    item.setAttribute('data-fabric-id', f.id);
    item.draggable = true;
    item.tabIndex = 0;
    item.title = f.name;
    item.innerHTML = html`<div class="swatch" style="${ui.swatchStyle(f)}"></div><span>${f.name}</span>
      ${store.pictureUnavailable(f.id) && html`<small class="fabric-dir">Photo unavailable</small>`}
      ${f.directional && html`<small class="fabric-dir">directional</small>`}
      <button class="icon-btn xs edit" data-tip="Edit fabric" aria-label="Edit fabric">${icon('pencil')}</button>`;
    lib.append(item);
  }
  ui.refocusLibrary(lib, focus, $('#btn-add-solid'));
}

async function loadImageFile(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const s = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * s));
    c.height = Math.max(1, Math.round(img.naturalHeight * s));
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return { dataUrl: c.toDataURL('image/jpeg', 0.88), imgW: c.width, imgH: c.height };
  } catch {
    throw new Error(`Couldn't read ${file.name}`);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function beginFabricUpload() {
  const project = store.projectGeneration();
  return { current: () => project === store.projectGeneration(), assignment: editor.beginPhotoAssignment() };
}

async function addFabricFiles(files, { current, assignment }) {
  const images = [...files].filter((f) => f.type.startsWith('image/'));
  try {
    if (images.length === 1) assignment?.choose();
    await addPhotos(images, current, assignment);
  } finally {
    assignment?.finish();
  }
}

async function addPhotos(images, current, assignment) {
  let added = 0;
  for (const file of images) {
    if (!current()) return;
    try {
      const data = await loadImageFile(file);
      if (!current()) return;
      const name = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Fabric';
      // Adding the photo is its own undo step and can notify other tools.
      const paint = assignment?.current();
      const f = store.addFabric({ name, kind: 'image', widthIn: 8, ...data });
      if (!current()) return;
      added++;
      if (paint) assignment.apply(f.id);
    } catch (err) {
      if (!current()) return;
      ui.toast(err.message);
    }
  }
  if (added && current()) ui.toast(`${added} fabric${added > 1 ? 's' : ''} added — click ✎ to set the print scale`);
}

// ---------------------------------------------------------------- fabric dialog
let fabricEditing = null, readFabricName;
let fabricPicker = null;
let giveFabricFocusBack = () => {};
function openFabricDialog(f) {
  fabricEditing = f || null;
  giveFabricFocusBack = ui.libraryFocusKeeper($('#fabric-library'), $('#btn-add-solid'));
  const d = $('#fabric-dialog');
  const isColor = !f || f.kind === 'color';
  $('#fabric-dialog-title').textContent = f ? 'Edit fabric' : 'New solid fabric';
  readFabricName = ui.editName($('#fabric-name'), f ? f.name : 'Solid', 'Fabric');
  fabricPicker.set(f && f.color ? f.color : '#7a9e9f');
  $('#fabric-width').value = f?.widthIn ?? 8;
  $('#fabric-color-field').hidden = !isColor;
  $('#fabric-width-field').hidden = isColor;
  $('#fabric-width-hint').hidden = isColor;
  // yardage calls by the yard 'yd'; the list, like a saved fabric, calls it 'yard'.
  const unit = yardage.unitFor(f);
  $('#fabric-bought-as').value = unit === 'yd' ? 'yard' : unit;
  $('#fabric-directional').checked = Boolean(f && f.directional);
  updatePackHint();
  $('#fabric-delete').hidden = !f;
  $('#fabric-retry').disabled = false;
  $('#fabric-unavailable p').textContent = 'The photo is unavailable. The quilt still contains the original.';
  updateFabricPreview();
  d.showModal();
}

// The hint explains the guide's pack line, so it shows only for the units that line covers (perPack above 0).
function updatePackHint() {
  const precut = yardage.units[$('#fabric-bought-as').value];
  $('#fabric-pack-hint').hidden = !(precut && precut.perPack > 0);
}

// The frozen fabric captured at open can have a finer repeat than the
// dialog allows for a new measurement. Accept an exact numeric round trip.
function photoWidth(fabric) {
  const input = $('#fabric-width'), width = input.valueAsNumber;
  if (width === fabric.widthIn) return fabric.widthIn;
  return Number.isFinite(width) && width >= Number(input.min) ? width : null;
}

function updateFabricPreview() {
  const f = fabricEditing;
  const box = $('#fabric-preview');
  $('#fabric-unavailable').hidden = !f || !store.pictureUnavailable(f.id);
  if (!f || f.kind === 'color') {
    box.style.cssText = `background:${fabricPicker.get()}`;
  } else {
    const a = store.fabricAsset(f);
    if (!a) {
      box.style.cssText = 'background:#bdbdbd';
      return;
    }
    const w = photoWidth(f) ?? f.widthIn;
    // Preview box represents 12 inches of fabric.
    box.style.cssText = `background-image:url(${a.url});background-size:${(w / 12) * 100}% auto`;
  }
}

function initFabricDialog() {
  const d = $('#fabric-dialog');
  d.addEventListener('close', () => giveFabricFocusBack());
  fabricPicker = colourPicker.mount($('#fabric-colour-picker'), '#7a9e9f', updateFabricPreview);
  $('#fabric-width').addEventListener('input', updateFabricPreview);
  const retry = $('#fabric-retry');
  retry.addEventListener('click', async () => {
    const fabric = fabricEditing;
    retry.disabled = true;
    await store.retryPicture(fabric.id);
    if (!d.open || fabricEditing !== fabric) return;
    retry.disabled = false;
    updateFabricPreview();
    if (store.pictureUnavailable(fabric.id))
      $('#fabric-unavailable p').textContent = 'Still unable to show the photo. The original remains in the quilt.';
    else $('#fabric-name').focus();
  });
  $('#fabric-bought-as').addEventListener('change', updatePackHint);
  $('#fabric-save').addEventListener('click', () => {
    const name = readFabricName();
    const boughtAs = $('#fabric-bought-as').value;
    const directional = $('#fabric-directional').checked;
    if (fabricEditing) {
      const changes = {};
      if (name !== fabricEditing.name) changes.name = name;
      if (fabricEditing.kind === 'color') {
        const color = fabricPicker.get();
        if (color !== recordChecks.colourKey(fabricEditing.color)) changes.color = color;
      } else {
        const width = photoWidth(fabricEditing);
        if (width === null) {
          $('#fabric-width').reportValidity();
          return;
        }
        if (width !== fabricEditing.widthIn) changes.widthIn = width;
      }
      // Leave unknown units intact when the list shows their yardage fallback.
      if (boughtAs !== 'yard' || yardage.unitFor(fabricEditing) !== 'yd') changes.boughtAs = boughtAs;
      if (directional) changes.directional = true;
      else if (fabricEditing.directional) changes.directional = undefined;
      store.updateFabric(fabricEditing.id, changes);
    } else {
      const f = store.addFabric({ name, kind: 'color', color: fabricPicker.get(), boughtAs, directional });
      if (editor.selection.size) editor.applyFabric(f.id);
    }
    d.close();
  });
  $('#fabric-delete').addEventListener('click', async () => {
    const f = fabricEditing;
    const used = S().pieces.filter((p) => p.fabricId === f.id).length;
    d.close();
    const msg = used ? `Delete “${f.name}”? ${used} piece${used > 1 ? 's' : ''} will lose this fabric.` : `Delete “${f.name}”?`;
    await confirmRemoval(quiltEdits.removeFabric(S(), f.id), msg, 'Delete');
    giveFabricFocusBack();
  });
}


// ---------------------------------------------------------------- side tabs
function setSideTab(name, fromSheet) {
  for (const b of $$('[data-side-tab]')) {
    const active = b.dataset.sideTab === name;
    b.classList.toggle('active', active);
    b.setAttribute('aria-selected', String(active));
    b.tabIndex = active ? 0 : -1;
  }
  for (const p of $$('[data-side-pane]')) p.hidden = p.dataset.sidePane !== name;
  if (!fromSheet && narrow.matches && document.body.dataset.sheet !== name) openSheet(name);
}

// ---------------------------------------------------------------- phone layout
// On narrow screens the side panels become bottom sheets opened from a tab bar.
const narrow = matchMedia('(max-width: 760px)');

function openSheet(name) {
  const current = document.body.dataset.sheet || '';
  if (name === current) name = '';
  document.body.dataset.sheet = name;
  if (name === 'shapes' || name === 'fabrics') setSideTab(name, true);
  for (const b of $$('.mobile-nav [data-sheet]')) {
    const active = b.dataset.sheet === name;
    b.classList.toggle('active', active);
    b.setAttribute('aria-expanded', String(active));
  }
  updateSelBar();
}

function updateSelBar() {
  const has = editor.selection.size > 0;
  $('#sel-bar').hidden = !has || !!document.body.dataset.sheet;
  showToggle($('[data-sel=multi]'), editor.multiSelect);
  $('#nav-inspector-label').textContent = has ? 'Piece' : 'Quilt';
}

function initMobile() {
  for (const b of $$('.mobile-nav [data-sheet]')) b.addEventListener('click', () => openSheet(b.dataset.sheet));
  const actions = {
    'rot-ccw': () => editor.rotateSelected(-90),
    'rot-cw': () => editor.rotateSelected(90),
    'flip-h': () => editor.flipSelected('h'),
    'flip-v': () => editor.flipSelected('v'),
    dup: () => editor.duplicateSelected(),
    del: () => editor.deleteSelected(),
    multi: () => {
      editor.multiSelect = !editor.multiSelect;
      ui.toast(editor.multiSelect ? 'Tap pieces to add or remove them from the selection' : 'Selecting one piece at a time');
      updateSelBar();
    },
    more: () => openSheet('inspector'),
  };
  for (const b of $$('[data-sel]')) b.addEventListener('click', () => actions[b.dataset.sel]());

  initMoreMenu();
  narrow.addEventListener('change', () => {
    if (!narrow.matches) openSheet('');
    editor.fit();
  });
}

function initMoreMenu() {
  const menu = $('#more-menu');
  const moreBtn = $('#btn-more');
  const items = $$('[data-proxy]', menu);
  const open = (index = 0) => {
    menu.hidden = false;
    moreBtn.setAttribute('aria-expanded', 'true');
    items[index].focus();
  };
  const close = (restoreFocus = false) => {
    menu.hidden = true;
    moreBtn.setAttribute('aria-expanded', 'false');
    if (restoreFocus) moreBtn.focus();
  };
  moreBtn.addEventListener('click', () => menu.hidden ? open() : close(true));
  moreBtn.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    open(e.key === 'ArrowUp' ? items.length - 1 : 0);
  });
  // The menu owns its keystrokes. In particular arrows, Delete and Escape
  // must never reach the quilt shortcuts while choosing a command.
  menu.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Tab') return close(true);
    const i = items.indexOf(e.target);
    const last = items.length - 1;
    let next;
    if (e.key === 'Escape') close(true);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = last;
    else if (e.key === 'ArrowDown') next = i === last ? 0 : i + 1;
    else if (e.key === 'ArrowUp') next = i === 0 ? last : i - 1;
    else return;
    e.preventDefault();
    if (next !== undefined) items[next].focus();
  });
  for (const b of items) {
    b.tabIndex = -1;
    b.addEventListener('click', () => {
      close(true);
      $('#' + b.dataset.proxy).click();
    });
  }
  document.addEventListener('pointerdown', (e) => {
    if (!menu.hidden && !e.target.closest('#more-menu, #btn-more')) close();
  });
  narrow.addEventListener('change', () => {
    if (!menu.hidden) {
      close();
      $('#stage .quilt-canvas').focus({ preventScroll: true });
    }
  });
}

// ---------------------------------------------------------------- export dialog
function initExport() {
  const d = $('#export-dialog'), btn = $('#export-go');
  const sessions = ui.latestRequest();
  function setBusy(busy) {
    btn.disabled = busy;
    btn.classList.toggle('busy', busy);
  }
  const selectedFormat = () => $('#export-format input:checked').value;
  const update = () => {
    const format = selectedFormat();
    $('#export-page-field').hidden = format !== 'pdf';
    $('#export-caption-field').hidden = format !== 'pdf';
    const q = S().quilt;
    const want = +$('#export-dpi').value;
    const dpi = Math.min(want, exporter.maxDpi(q));
    const px = `${Math.round(q.width * dpi)} × ${Math.round(q.height * dpi)} px`;
    $('#export-size').textContent =
      (format === 'pdf' ? `Quilt image ${px}, fitted to one page.` : `Image size ${px}.`) +
      (dpi < want ? ` (Reduced from ${want} px/in — this quilt is large.)` : '');
  };
  $('#export-format').addEventListener('change', update);
  $('#export-dpi').addEventListener('change', update);
  btn.addEventListener('click', async () => {
    if (!d.open || btn.disabled) return;
    // The exporter owns the submitted snapshot. Only this opening may
    // change the dialog or announce that download.
    const session = sessions.current(), project = store.projectGeneration();
    const current = () => session() && d.open && project === store.projectGeneration();
    setBusy(true);
    const format = selectedFormat();
    const opts = {
      format,
      dpi: +$('#export-dpi').value,
      seams: $('#export-seams').checked,
      pageSize: $('#export-page').value,
      caption: $('#export-caption').checked,
    };
    try {
      if (format === 'pdf') await exporter.exportPdf(opts);
      else await exporter.exportImage(opts);
    } catch (err) {
      if (!current()) return;
      console.error(err);
      ui.toast('Export failed: ' + err.message);
      return;
    } finally {
      if (current()) setBusy(false);
    }
    if (!current()) return;
    d.close();
    ui.toast('Export ready');
  });
  d.addEventListener('close', () => {
    if (!d.open) sessions.cancel(); // A queued close can follow a new opening.
  });
  $('#btn-export').addEventListener('click', () => {
    sessions.start();
    setBusy(false);
    update();
    d.showModal();
  });
}

// ---------------------------------------------------------------- undo and redo
// A step that would change a locked layout is refused by the store; the buttons stay enabled and the toast says why.
function undoStep() {
  if (store.undo().reason === 'locked') ui.toast('The layout is locked — unlock it to undo a layout change');
}

function redoStep() {
  if (store.redo().reason === 'locked') ui.toast('The layout is locked — unlock it to redo a layout change');
}

// ---------------------------------------------------------------- toolbar & files
// A chooser owns its input until delivery. Even if another launch overlaps it,
// a late change or cancel must still carry the first launch's request.
function bindFilePicker(button, input, begin, receive) {
  const pending = new WeakMap();
  function bind(field) {
    field.addEventListener('click', () => pending.set(field, begin()));
    function deliver(files) {
      // Direct file input can also arrive without an earlier click.
      const request = pending.get(field) ?? begin();
      pending.delete(field);
      field.value = ''; // allow the same file again
      receive(files, request);
    }
    field.addEventListener('change', () => deliver([...field.files]));
    field.addEventListener('cancel', () => deliver([]));
  }
  bind(input);
  button.addEventListener('click', () => {
    if (pending.has(input)) {
      const next = input.cloneNode();
      input.replaceWith(next);
      input = next;
      bind(input);
    }
    input.click();
  });
}

function initToolbar() {
  const opens = ui.latestRequest();
  store.subscribe((reason) => {
    if (reason === 'load') {
      opens.cancel();
      // A file can finish opening underneath a tool or its confirmation.
      // Dismiss the old project's dialogs before accepting another action.
      for (const dialog of $$('dialog[open]').reverse()) dialog.close('no');
    }
  });
  $('#btn-undo').addEventListener('click', undoStep);
  $('#btn-redo').addEventListener('click', redoStep);
  $('#btn-new').addEventListener('click', async () => {
    const question = storageStatus.replacementWarning(store.saveStatus(), 'Starting a new quilt') ||
      'Start a new quilt? The current design will be cleared (your shape and fabric libraries are kept). Save a file first if you want to keep it.';
    const ok = await ui.confirm(question, 'Start new', true);
    if (ok) store.newProject(true);
  });
  $('#btn-save').addEventListener('click', () => {
    exporter.downloadQuilt({ name: S().name, text: store.exportProjectFile() });
    ui.toast('Quilt file saved to your downloads');
  });
  const beginOpen = () => ({ current: opens.start(), started: store.editGeneration() });
  bindFilePicker($('#btn-open'), $('#open-input'), beginOpen, async ([file], { current, started }) => {
    if (!current()) return;
    if (!file) return opens.cancel();
    const warning = storageStatus.replacementWarning(store.saveStatus(), 'Opening a file');
    if (warning) {
      const ok = await ui.confirm(warning, 'Open file', true);
      if (!ok || !current()) return;
    }
    try {
      const finishEditing = () => {
        const input = document.activeElement;
        if (input === name || input.matches('#inspector input')) input.blur();
        else cuttingGuide.finishEditing();
      };
      const approveReplacement = (changed) => {
        const draft = $('dialog[open][data-draft]')?.dataset.draft;
        if (!changed && !draft) return true;
        const warning = changed ? 'The quilt changed while the file was opening. ' : '';
        const discard = draft ? ' and discard the ' + draft : '';
        return ui.confirm(warning + `Replace this quilt${discard} with “${file.name}”? This cannot be undone.`, 'Open file', true);
      };
      if (!await store.openBrowserFile(file, current, approveReplacement, finishEditing, started)) return;
      const notes = openingNotes();
      if (notes) noticeAfterOpen(notes);
      else ui.toast(`Opened “${S().name}”`);
    } catch (err) {
      if (!current()) return;
      ui.toast(err.message || 'Could not open that file');
    }
  });
  $('#btn-print').addEventListener('click', async () => {
    if (!S().pieces.length) return ui.toast('Add some pieces first');
    try {
      await exporter.print({ dpi: 150, seams: S().quilt.seams });
    } catch (err) {
      ui.toast('Print failed: ' + err.message);
    }
  });
  $('#btn-help').addEventListener('click', () => {
    const tips = $('#help-dialog');
    tips.showModal();
    // A closed dialog keeps its scroll, and the cutting guide's button leaves Tips scrolled to the quilting words.
    tips.querySelector('.modal-body').scrollTop = 0;
  });
  $('#btn-lock').addEventListener('click', toggleLock);
  $('#locked-pill').addEventListener('click', toggleLock);
  $('#btn-value').addEventListener('click', toggleValueView);
  $('#value-pill').addEventListener('click', toggleValueView);
  editor.onValueViewChange = followValueView;

  const name = $('#project-name');
  let nameProject = store.projectGeneration();
  name.addEventListener('focus', () => { nameProject = store.projectGeneration(); });
  name.addEventListener('change', () => {
    if (nameProject === store.projectGeneration()) store.rename(name.value);
  });
  name.addEventListener('keydown', (e) => e.key === 'Enter' && name.blur());

  $('#btn-zoom-in').addEventListener('click', editor.zoomIn);
  $('#btn-zoom-out').addEventListener('click', editor.zoomOut);
  $('#btn-fit').addEventListener('click', fitBelowNotes);
  $('#zoom-readout').addEventListener('click', fitBelowNotes);
  $('#btn-grid').addEventListener('click', () => {
    store.setViewSettings({ showGrid: !S().quilt.showGrid });
  });
  $('#btn-snap').addEventListener('click', () => {
    const q = S().quilt;
    const on = !(q.snapGrid || q.snapPieces);
    store.setViewSettings({ snapGrid: on, snapPieces: on });
    ui.toast(on ? 'Snapping on' : 'Snapping off');
  });
  editor.onViewChange = (v) => {
    $('#zoom-readout').textContent = Math.round((v.scale / 96) * 100) + '%';
  };

  for (const b of $$('[data-side-tab]')) b.addEventListener('click', () => setSideTab(b.dataset.sideTab));
  const tablist = $('.segmented.tabs[role="tablist"]');
  tablist.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const tabs = $$('[role="tab"]', tablist);
    const cur = tabs.indexOf(document.activeElement);
    if (cur < 0) return;
    let next = -1;
    if (e.key === 'ArrowRight') next = (cur + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') next = (cur - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = tabs.length - 1;
    if (next < 0) return;
    e.preventDefault();
    e.stopPropagation();
    setSideTab(tabs[next].dataset.sideTab);
    tabs[next].focus();
  });
  $('#btn-new-shape').addEventListener('click', () => builder.open());
  bindFilePicker($('#btn-upload-fabric'), $('#fabric-input'), beginFabricUpload, addFabricFiles);
  $('#btn-add-solid').addEventListener('click', () => openFabricDialog(null));

  const pane = $('[data-side-pane="fabrics"]');
  pane.addEventListener('dragover', (e) => {
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault();
      pane.classList.add('drop-target');
    }
  });
  pane.addEventListener('dragleave', () => pane.classList.remove('drop-target'));
  pane.addEventListener('drop', (e) => {
    pane.classList.remove('drop-target');
    if (e.dataTransfer.files.length) {
      e.preventDefault();
      addFabricFiles(e.dataTransfer.files, beginFabricUpload());
    }
  });

  for (const d of $$('dialog')) {
    d.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]') || e.target === d) d.close();
    });
  }
}

function toggleLock() {
  const locked = !S().locked;
  store.setLocked(locked);
  ui.toast(locked ? 'Layout locked — pieces stay put, but you can still choose fabrics' : 'Layout unlocked');
}

function showToggle(button, on) {
  button.classList.toggle('on', on);
  button.setAttribute('aria-pressed', on);
}

function renderLock() {
  const locked = !!S().locked;
  const btn = $('#btn-lock');
  showToggle(btn, locked);
  // The tooltip says what a click does, but the name stays 'Lock the layout (L)': a toggle keeps one name and
  // aria-pressed says the state.
  btn.dataset.tip = locked ? 'Unlock the layout (L)' : "Lock the layout so pieces can't be moved (L)";
  $('use', btn).setAttribute('href', locked ? '#i-lock' : '#i-unlock');
  ui.showPill($('#locked-pill'), locked);
  document.body.classList.toggle('locked', locked);
}

// The black-and-white view's state is the editor's; the controls follow it, whichever way it was turned.
function toggleValueView() {
  editor.setValueView(!editor.valueView());
}

let valueViewExplained = false; // the first turn on since the page loaded says what to look for
function followValueView(on) {
  showToggle($('#btn-value'), on);
  ui.showPill($('#value-pill'), on);
  // The swatches of the side panel and the fabric library turn grey by CSS.
  document.body.classList.toggle('value-view', on);
  if (on && !valueViewExplained) {
    valueViewExplained = true;
    ui.toast('Black & white: if the pattern fades, the fabrics are too close in value');
  }
}

// ---------------------------------------------------------------- keyboard
function initKeyboard() {
  // Browser modifiers work throughout the editor. Unmodified characters
  // belong to the focused canvas, never a toolbar or inspector control.
  const commands = new Map([
    ['z', e => e.shiftKey ? redoStep() : undoStep()], ['y', () => redoStep()],
    ['d', () => editor.duplicateSelected()], ['c', () => editor.copySelected()],
    ['x', () => editor.cutSelected()], ['v', () => editor.paste()],
    ['a', () => editor.selectAll()], ['s', () => $('#btn-save').click()],
    ['p', () => $('#btn-print').click()],
  ]);
  const once = action => e => { if (!e.repeat && !editor.isDragging()) action(); };
  const nudge = (dx, dy) => e => {
    const step = e.shiftKey ? 1 : S().quilt.snapStep || 0.25;
    editor.nudge(dx * step, dy * step);
  };
  const canvas = new Map([
    ['enter', once(() => editor.pickPieces())], ['b', once(toggleValueView)], ['l', () => toggleLock()],
    ['r', e => editor.rotateSelected(e.shiftKey ? -90 : 90)],
    ['h', () => editor.flipSelected('h')], ['v', () => editor.flipSelected('v')],
    ['+', () => editor.zoomIn()], ['=', () => editor.zoomIn()],
    ['-', () => editor.zoomOut()], ['_', () => editor.zoomOut()], ['0', () => fitBelowNotes()],
    ['arrowleft', nudge(-1, 0)], ['arrowright', nudge(1, 0)],
    ['arrowup', nudge(0, -1)], ['arrowdown', nudge(0, 1)],
  ]);

  function shortcut(e) {
    const key = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) return commands.get(key);
    // Holding Escape after cancelling a drag must preserve its selection.
    if (key === 'escape') return () => {
      if (!editor.cancelDrag() && !e.repeat) editor.clearSelection();
    };
    if ((key === 'delete' || key === 'backspace') && e.target.closest?.('#stage, #inspector'))
      return () => editor.deleteSelected();
    if (e.target === $('#stage .quilt-canvas')) return canvas.get(key);
  }

  window.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.altKey || editor.isTyping(e) || document.querySelector('dialog[open]')) return;
    const action = shortcut(e);
    if (!action) return;
    e.preventDefault();
    action(e);
  });
}

// ---------------------------------------------------------------- boot
function refresh(reason) {
  // The storage banner and the cutting guide handle these notices directly.
  if (reason === 'save-status' || reason === 'cut-progress') return;
  if (reason === 'load' || reason === 'history' || reason === 'shapes') renderShapeLibrary();
  if (reason !== 'selection') {
    const name = $('#project-name');
    if (reason === 'load' && name === document.activeElement) name.blur();
    if (name !== document.activeElement || reason === 'name') name.value = S().name;
    const q = S().quilt;
    showToggle($('#btn-grid'), q.showGrid);
    showToggle($('#btn-snap'), q.snapGrid || q.snapPieces);
  }
  renderLock();
  renderFabricLibrary();
  if (reason === 'fabrics' && $('#fabric-dialog').open) updateFabricPreview();
  inspector.render();
  $('#btn-undo').disabled = !store.canUndo();
  $('#btn-redo').disabled = !store.canRedo();
  $('#empty-hint').classList.toggle('hidden', S().pieces.length > 0);
  $('#btn-sample').disabled = S().pieces.length > 0;
  updateSelBar();
}

// Show in the cutting guide: select the pieces that are still on the canvas and bring them into view.
function selectFromGuide(ids) {
  const want = new Set(ids), shapes = new Set(S().shapes.map((sh) => sh.id));
  const found = S().pieces.filter((p) => want.has(p.id) && shapes.has(p.shapeId)).map((p) => p.id);
  openSheet('');
  editor.setSelection(found);
  editor.frameSelection();
}

// After a border, sashing, resize, Repeat or a Change: show the whole quilt. The new pieces are not selected, so the
// side panel keeps what it showed: the quilt and its tools, or after Repeat the first placed block. opener: the control
// that opened the dialog, which has gone with the panel's rebuild (Repeat's, in the Block section; a Change button).
function afterQuiltChange(change, opener) {
  openSheet('');
  editor.fit();
  if (narrow.matches) $('#stage .quilt-canvas').focus({ preventScroll: true });
  else inspector.refocusNoteSection(opener);
}

// The gap kept between the stage's notes (save banner, pills, notice) and the quilt fitted under them.
const NOTES_GAP = 8;

// Screen pixels from the stage's top to the bottom of the notes, and the gap; none while the notes show nothing.
function notesClearance() {
  const notes = $('.stage-notes').getBoundingClientRect();
  if (!notes.height) return 0;
  return notes.bottom - $('#stage').getBoundingClientRect().top + NOTES_GAP;
}

// Shows the whole quilt below what the notes show, so no notice, pill or banner covers it: the Fit button, the zoom
// readout and the 0 key, a laid sample under the notice that gives the next step, and an opened quilt under the notice
// about the open.
function fitBelowNotes() {
  editor.fit({ top: notesClearance() });
}

function afterSampleLaid() {
  openSheet('');
  fitBelowNotes();
}

// What a quilter does next to make a sample quilt their own, as the notice offers it: the Fabrics tab (the Fabrics
// sheet on a phone), as a click on it does, and the cutting guide, as a click on its button does.
const sampleNextSteps = [
  { label: 'Fabrics', run: () => setSideTab('fabrics') },
  { label: 'Cutting guide', run: () => $('#btn-cutting').click() },
];


export async function boot() {
  // Until IndexedDB returns, the empty startup state has no known revision.
  // Keep the editor subscribed for its first fit, but defer user input.
  document.body.inert = true;
  ui.initTooltips();
  initShapeLibrary();
  initFabricLibrary();
  editor.init($('#stage'));
  builder.init();
  patternImport.init();
  initFabricDialog();
  initExport();
  cuttingGuide.init({ select: selectFromGuide, swatchStyle: ui.swatchStyle });
  printArea.init(() => {
    if (!cuttingGuide.preparePrint()) exporter.preparePicture();
  });
  quiltTools.init({ select: selectFromGuide, afterChange: afterQuiltChange });
  layoutDialog.init({ afterChange: afterQuiltChange });
  samplePicker.init({ afterLaid: afterSampleLaid, nextSteps: sampleNextSteps });
  blockPicker.init({ arrange: arrangeBlocks.open, afterPlace: () => openSheet('') });
  blockStudio.init();
  initMobile();
  store.subscribe(refresh);
  inspector.init({ release, toggleLock, setSideTab, renderFabricLibrary });
  ui.initNotice();
  swStatus.init();
  await store.load();
  // Browsers can freeze a hidden app before a debounced write fires.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) void store.flushPending();
  });
  window.addEventListener('pagehide', () => { void store.flushPending(); });
  initToolbar();
  initKeyboard();
  document.body.inert = false;
  storageStatus.init({ save: () => $('#btn-save').click(), container: $('.stage-notes') });
  const started = openingNotes();
  if (started) noticeAfterOpen(started);
  refresh('load');
}
