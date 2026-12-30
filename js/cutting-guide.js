/* Cutting guide: the dialog, its settings boxes, the HAVE boxes' and the tick boxes' saving, Clear ticks, the page's
 * redraws, the quilt picture and printing. The page itself is built by js/cutting-page.js. */

import { cutPlan } from './cut-plan.js';
import { cuttingCharts } from './cutting-charts.js';
import { cuttingPage } from './cutting-page.js';
import { cuttingViews } from './cutting-views.js';
import { exporter } from './export.js';
import { markup } from './markup.js';
import { printArea } from './print-area.js';
import { sameValue } from './record-values.js';
import { store } from './store.js';
import { templatePlan } from './template-plan.js';
import { ui as uiApi } from './ui.js';

const settingField = (field) => cutPlan.settingFields.find((f) => f.field === field);

// ---------------------------------------------------------------- picture
// Pixels along the picture's longer side: small enough that a queen-size quilt stays a light image.
const PICTURE_MAX_PIXELS = 1200;
// Never under the 10 dpi renderCanvas allows, so a very large quilt's picture is longer than that.
const pictureDpi = (w, h) => Math.max(10, Math.min(100, Math.floor(PICTURE_MAX_PIXELS / Math.max(w, h))));

// A blob URL keeps the picture's bytes out of the page HTML, which every re-render writes again.
// toBlob passes null when it cannot make the image, for example on a canvas too big for the browser.
function pictureUrl(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob((blob) => {
    if (blob) resolve(URL.createObjectURL(blob));
    else reject(new Error('the quilt picture could not be encoded'));
  }, 'image/png'));
}

// '' means no picture, so there is nothing to release.
function releasePicture(url) {
  if (url) URL.revokeObjectURL(url);
}

async function renderPicture(state) {
  const q = state.quilt;
  const canvas = await exporter.renderCanvas({ dpi: pictureDpi(q.width, q.height), seams: q.seams });
  return pictureUrl(canvas);
}

// The picture, or '' when it cannot be drawn; the quilter hears of a failure only while its opening is current.
function drawPicture(state, isCurrent) {
  return renderPicture(state).catch((err) => {
    console.error(err);
    if (isCurrent()) uiApi.toast('The quilt picture could not be drawn; the guide will print without it');
    return '';
  });
}

// ---------------------------------------------------------------- dialog
let ui = null;
const sameProject = () => ui.project === store.projectGeneration();

// Store notices that change nothing on the page.
const shouldRerender = (reason) => reason !== 'save-status' && reason !== 'selection';

const reportError = (err) => {
  console.error(err);
  uiApi.toast('The cutting guide could not be built: ' + err.message);
};

const printPageHtml = (picture) => {
  const state = store.state;
  return cuttingPage.guideHtml(cuttingPage.build(state), state, ui.swatchStyle, { print: true, picture });
};

// The setting boxes sit outside the page, so a notice shows them at once, rebuilding nothing: a box being typed in
// keeps its text, the others show the setting in use.
function showSettings(settings) {
  for (const input of ui.settingInputs) {
    if (input !== document.activeElement) input.value = String(settings[settingField(input.dataset.setting).key]);
  }
}

// The binding fabric list is brought up to date in place: only an option whose place, label or disabled state has
// changed is rewritten, so the list keeps its value and the focus while the guide redraws, and its letters never go
// stale. It shows the saved choice, even one that cannot be chosen now (its label says why); a choice whose fabric is
// gone shows Not chosen. With Make over 1 there is no binding to count, so the setting is hidden.
function showBindingList(state, guide) {
  const list = ui.bindingList;
  if (!list) return; // the test page's mock dialog has none
  const options = cuttingPage.bindingOptions(state, guide);
  options.forEach((option, i) => writeOption(list, i, option));
  while (list.options.length > options.length) list.options[list.options.length - 1].remove();
  const saved = state.quilt.bindingFabricId;
  const value = options.some((o) => o.value === saved) ? saved : '';
  if (list.value !== value) list.value = value;
  list.closest('.cg-setting').hidden = guide.settings.copies > 1;
}

function writeOption(list, index, { value, label, disabled }) {
  const option = list.options[index] || list.appendChild(document.createElement('option'));
  if (option.getAttribute('value') !== value) option.value = value;
  if (option.textContent !== label) option.textContent = label;
  if (option.disabled !== disabled) option.disabled = disabled;
}

function showBindingGrain(state, guide) {
  const list = ui.bindingGrainList;
  if (!list) return;
  const grain = cutPlan.bindingGrainOf(state.quilt);
  if (list.value !== grain) list.value = grain;
  list.closest('.cg-setting').hidden = guide.settings.copies > 1;
}

function onBindingFabricChange() {
  store.setGuideState({ bindingFabricId: ui.bindingList.value });
}

function onBindingGrainChange() {
  store.setGuideState({ bindingGrain: ui.bindingGrainList.value });
}

// The sewing lists, each by the kind it makes the choice of (the list's data-sewing, a key of cutPlan.sewingRules) and
// when its setting is shown, from the guide as it is drawn now. The kind is the one name a list is found, bound and
// brought up to date by. The Triangles list shows when the quilt has a triangle to sew first, and also while its choice
// is not cut first (the default), so it can be put back after the last triangle is gone. A list of a kind of set shows
// while the quilt is sewn first and holds sets of that kind, so it never asks about what the quilt has none of.
const isSewnFirst = (guide) => !cutPlan.isCuttingFirst(guide.sewing.choice);
const holdsSewnSets = (guide, set) => isSewnFirst(guide) && guide.sewing.groups.some((g) => g.set === set);
const SEWING_LISTS = [
  { kind: 'triangles', isShown: (guide) => guide.sewing.offered || isSewnFirst(guide) },
  { kind: 'triangleSquares', isShown: (guide) => holdsSewnSets(guide, 'triangleSquares') },
  { kind: 'flyingGeese', isShown: (guide) => holdsSewnSets(guide, 'geese') },
];

// Each sewing list is brought up to date in place, as the binding fabric list is: it sits outside the page the redraw
// rebuilds, so it keeps its focus. It shows the saved choice of its kind, and its setting is
// hidden when the guide has nothing to ask it about; a list that has the focus as it is hidden hands it to the page,
// where a hidden control would leave it on nothing.
function showSewingLists(guide) {
  for (const { kind, list, isShown } of ui.sewingLists) {
    const choice = guide.sewing.choice[kind];
    if (list.value !== choice) list.value = choice;
    const hidden = !isShown(guide);
    if (hidden && list === document.activeElement) focusInPage();
    list.closest('.cg-setting').hidden = hidden;
  }
  if (ui.methods) {
    const html = guide.sewing.offered ? cuttingViews.methodComparisonHtml(guide) : '';
    ui.methods.hidden = !html;
    ui.methods.querySelector('div').innerHTML = html;
  }
}

// A sewing list's new value joins the choices the quilt holds; the store drops those at their default.
function onSewingChange(e) {
  const list = e.currentTarget;
  store.setGuideState({ sewing: { ...cutPlan.sewingOf(store.state.quilt), [list.dataset.sewing]: list.value } });
}

// Show Print templates for a printable template or strip gauge, without building drawings on every tick.
// It sits outside the page, so it keeps the focus, as the lists do; a button that has the focus as it is hidden hands
// it to the page.
function showTemplatesButton(guide) {
  const button = ui.templatesBtn;
  if (!button) return; // the test page's mock dialog has none until its helper adds it
  const hidden = ![...guide.templateWhys.values()].some((why) => !why) &&
    !guide.fabrics.some((fabric) => fabric.rows.some(templatePlan.hasStripGauge));
  if (hidden && button === document.activeElement) focusInPage();
  button.hidden = hidden;
}

// Keep jump controls outside the rebuilt page. The destinations also identify
// where to restore keyboard focus after a stock edit or a change of method.
function showJumps(guide) {
  if (!ui.jumps) return;
  const { seam, width, waste } = guide.settings;
  const inches = cutPlan.formatInches;
  ui.toggle.querySelector('small').textContent = inches(seam) + ' seam · ' + inches(width) + ' wide · ' + waste + '% extra';
  ui.jumps.hidden = !guide.fabrics.length;
  if (ui.jumps.hidden) return;
  ui.jumps.querySelector('[data-jump="cut"] span').textContent = guide.ticks.ticked + '/' + guide.ticks.rows;
  const assembly = ui.page.querySelector('[data-section="assembly"] > summary');
  const destinations = {
    shop: ui.page.querySelector('.cg-buy h2'),
    cut: ui.page.querySelector('.cg-progress p'),
    assemble: assembly || ui.page.querySelector('.cg-sew h2'),
  };
  for (const [name, target] of Object.entries(destinations)) {
    const button = ui.jumps.querySelector('[data-jump="' + name + '"]');
    button.hidden = !target;
    if (!target) continue;
    if (name === 'assemble') button.textContent = assembly ? 'Assemble' : 'Sew first';
    target.dataset.destination = name;
    if (target !== assembly) target.tabIndex = -1;
  }
}

// Scroll only the sheet. scrollIntoView can also move the outer viewport,
// hiding the dialog header and jumps on a full-screen phone.
function scrollSheetTo(target) {
  const sheet = ui.page.closest('.cutting-body');
  if (!sheet) return target.scrollIntoView({ block: 'start' });
  sheet.scrollTop += target.getBoundingClientRect().top - sheet.getBoundingClientRect().top - 14;
}

function jumpToSection(event) {
  const button = event.target.closest('[data-jump]');
  if (!button) return;
  const name = button.dataset.jump;
  if (name === 'top') {
    ui.dialog.querySelector('.cutting-body').scrollTop = 0;
    focusInPage(ui.toggle);
    return;
  }
  const target = ui.page.querySelector('[data-destination="' + name + '"]');
  if (!target) return;
  if (target.matches('summary')) target.parentElement.open = true;
  focusInPage(target);
  scrollSheetTo(target);
}

function expandedSections() {
  return new Set(Array.from(ui.page.querySelectorAll('.cg-layout[open]'), (el) => el.dataset.section));
}

// Draws the page, and brings the binding fabric and sewing lists and Print templates up to date with it, from the quilt
// as it is now. Returns false, after telling the quilter, when the guide could not be built.
function drawPage(expanded = expandedSections()) {
  try {
    const state = store.state;
    ui.guide = cuttingPage.build(state);
    ui.page.innerHTML = cuttingPage.guideHtml(ui.guide, state, ui.swatchStyle, {
      picture: ui.picture, refusal: ui.refusal, canUndoClear: canUndoClear(),
    });
    ui.pageRevision = store.revisionOf(state);
    for (const el of ui.page.querySelectorAll('.cg-layout')) el.open = expanded.has(el.dataset.section);
    showBindingList(state, ui.guide);
    showBindingGrain(state, ui.guide);
    showSewingLists(ui.guide);
    showTemplatesButton(ui.guide);
    showJumps(ui.guide);
    return true;
  } catch (err) {
    reportError(err);
    return false;
  }
}

// A queued close event may arrive after the next guide has already opened.
function disposeGuide() {
  if (ui.dialog.open) return;
  ui.opening++;
  ui.pictures.cancel();
  cancelGuidePrint();
  dropRedraws();
  dropPicture();
  if (ui.guide) ui.expanded = expandedSections();
  ui.guide = ui.picturePending = ui.lastClear = null;
  ui.refusal = ui.handledBox = null;
  ui.focusFirstTick = false;
  ui.page.replaceChildren();
  ui.bindingList?.replaceChildren();
  if (ui.methods) {
    ui.methods.hidden = true;
    ui.methods.open = false;
    ui.methods.querySelector('div').replaceChildren();
  }
  if (ui.jumps) {
    ui.jumps.hidden = true;
    ui.jumps.querySelector('[data-jump="cut"] span').replaceChildren();
    ui.toggle.querySelector('small').replaceChildren();
  }
}

function openGuide() {
  if (ui.dialog.open) return;
  if (ui.guide) disposeGuide();
  const expanded = sameProject() ? ui.expanded : new Set();
  ui.project = store.projectGeneration();
  clearSettingMessages(ui.settingInputs);
  showSettings(cutPlan.settings(store.state.quilt));
  if (!drawPage(expanded)) return disposeGuide();
  ui.toggle?.setAttribute('aria-expanded', 'false');
  ui.dialog.showModal();
  if (ui.jumps) ui.dialog.querySelector('.cutting-body').scrollTop = 0;
  startPicture();
}

// ---------------------------------------------------------------- redraws
// A store notice redraws the page on the next frame, never at once. In Chromium a box left by Tab or by a click sends
// change after the focus has left it and before the next control has it, and a press that begins on a control the
// redraw then removes never becomes a click. Only the page is rebuilt, so while a press on the page is under way
// (pointerdown in #cutting-page to pointerup or pointercancel) the redraw waits until one task after the press ends,
// so that its click has run. Asks made while a redraw is waiting are that redraw; asks made during one become one more
// after it.
function askRedraw() {
  const r = ui.redraws;
  if (r.drawing) {
    r.again = true;
    return;
  }
  if (r.waiting) return;
  r.waiting = true;
  if (!r.pressing) r.frame = requestAnimationFrame(redrawWaiting);
}

function redrawWaiting() {
  const r = ui.redraws;
  r.frame = 0;
  r.task = 0;
  if (!r.waiting || r.pressing || !ui.dialog.open) return;
  r.waiting = false;
  r.drawing = true;
  try {
    redraw();
  } finally {
    r.drawing = false;
  }
  if (r.again) {
    r.again = false;
    askRedraw();
  }
}

// Bound on the page alone: only a primary-button press there can lose its click to a redraw. A right-button press
// opens a context menu, and a press on a settings list opens its popup; either may take the release, and a popup
// closed with Escape sends none, so neither may hold the redraws. The settings sit outside the page, and a redraw
// never removes them.
function startPress(e) {
  if (e.button !== 0) return;
  const r = ui.redraws;
  r.pressing = true;
  cancelAnimationFrame(r.frame);
  r.frame = 0;
}

// Also run on the window's blur and on a context menu, so a press whose end the page never sees cannot hold the redraws.
function endPress() {
  const r = ui.redraws;
  if (!r.pressing) return;
  r.pressing = false;
  if (r.waiting && !r.task) r.task = setTimeout(redrawWaiting, 0);
}

// When the guide closes, a waiting redraw is dropped and a press under way no longer holds the next.
function dropRedraws() {
  const r = ui.redraws;
  cancelAnimationFrame(r.frame);
  clearTimeout(r.task);
  Object.assign(r, { waiting: false, drawing: false, again: false, pressing: false, frame: 0, task: 0 });
}

// The data attributes a control in the page is known by, from one drawing of the page to the next: a HAVE box's
// data-have, a tick box's data-row, a Show button's data-check, Clear ticks' data-action, a Sew first button's data-see.
const CONTROL_KEYS = ['have', 'row', 'check', 'advisory', 'action', 'see', 'destination'];
const CONTROLS = CONTROL_KEYS.map((key) => '[data-' + key + ']').join(', ');

// The control in the page that has the focus, as a redraw puts it back: its data attributes and, for a HAVE box, its
// text and selection. null when the focus is not inside the page.
function focusedControl() {
  const el = document.activeElement;
  if (!el || el === ui.page || !ui.page.contains(el)) return null;
  const keys = Object.fromEntries(CONTROL_KEYS.map((key) => [key, el.dataset[key]]));
  const box = el.dataset.have === undefined ? null : { value: el.value, start: el.selectionStart, end: el.selectionEnd, direction: el.selectionDirection };
  return { keys, box };
}

// Draws the page again and puts the focus back on the control that had it, found by comparing data attributes, never
// by a selector built from a key; after Clear ticks, on the first tick box. When that control is gone, on the page
// itself, never the body. Neither scrolls.
function redraw() {
  const focused = focusedControl(), handled = ui.handledBox, toFirstTick = ui.focusFirstTick;
  ui.handledBox = null;
  ui.focusFirstTick = false;
  if (!drawPage()) return;
  if (toFirstTick) {
    focusInPage(ui.page.querySelector('[data-row]'));
    return;
  }
  if (!focused) return;
  const control = [...ui.page.querySelectorAll(CONTROLS)].find((el) => CONTROL_KEYS.every((key) => el.dataset[key] === focused.keys[key]));
  focusInPage(control);
  if (control && focused.box) putBackBox(control, focused.box, focused.keys.have === handled);
}

// control: a control in the page, or none, which leaves the focus on the page itself.
function focusInPage(control) {
  (control || ui.page).focus({ preventScroll: true });
}

// A HAVE box gets back its text and its selection: Tab selects the whole text of the box it reaches, and a caret alone
// would make the next key add to it. A text its own handler has just saved is not put back, so the box
// shows the page's text (1½ after 1 1/2), with the caret at its end.
function putBackBox(box, typed, handled) {
  if (handled) {
    box.setSelectionRange(box.value.length, box.value.length);
    return;
  }
  box.value = typed.value;
  box.setSelectionRange(typed.start, typed.end, typed.direction);
}

// The guide as the quilt is now, for a handler to act on. ui.guide is the page as last drawn, which stays a frame old
// while a redraw waits, and longer while a press holds it.
const guideNow = () => cuttingPage.build(store.state);

// ---------------------------------------------------------------- HAVE boxes
const haveMessageLine = () => ui.page.querySelector('.cg-have-msg');

// A HAVE box's amount is saved, in the unit the guide counts its fabric in now, or refused with why, and nothing is
// drawn here: the store's notice asks for the redraw, which shows the amount as the guide writes it. A refusal changes
// nothing in the store, so nothing is redrawn: the box goes back to the page's text, the saved amount, and its line
// keeps saying why through later redraws, until an amount is accepted or the guide is opened again.
function saveHaveBox(box) {
  const fabric = guideNow().fabrics.find((f) => f.fabricId === box.dataset.have);
  if (!fabric) return;
  const typed = cuttingPage.acceptOnHand(box.value, fabric.amount.unit);
  const change = typed.ok ? cuttingPage.onHandAfter(store.state, { fabricId: fabric.fabricId, unit: fabric.amount.unit, amount: typed.amount }) : typed;
  if (!change.ok) {
    refuseHaveBox(box, change.message);
    return;
  }
  // Removing a focused input during redraw can send change after beforeprint
  // already saved it. A second cutting notice would discard the print packet.
  const unchanged = sameValue(change.onHand, store.state.quilt.onHand || {});
  if (unchanged && ui.redraws.drawing) return;
  ui.handledBox = box.dataset.have;
  ui.refusal = null;
  const line = haveMessageLine();
  if (line) line.textContent = '';
  if (unchanged) askRedraw(); // Show the canonical fraction and clear any prior refusal.
  else store.setGuideState({ onHand: change.onHand });
}

// The line already on the page says why, so a screen reader announces it; the box is marked as refused and shows the
// page's text again.
function refuseHaveBox(box, message) {
  ui.refusal = { fabricId: box.dataset.have, message };
  box.value = box.defaultValue;
  box.setAttribute('aria-invalid', 'true');
  box.setAttribute('aria-describedby', haveMessageLine().id);
  haveMessageLine().textContent = message;
}

function onPageChange(e) {
  if (e.target.dataset.have !== undefined) saveHaveBox(e.target);
  else if (e.target.dataset.row !== undefined) saveTick(e.target);
}

// ---------------------------------------------------------------- ticks
// A tick saves the count its row has now, from the quilt as it is now (a redraw may still be waiting), and nothing is
// drawn here: the store's notice asks for the redraw, which keeps the focus on the box. A row gone since the page was
// drawn saves nothing, and the redraw shows the quilt as it is. A tick past the format's limit is refused and said.
function saveTick(box) {
  const guide = guideNow();
  const row = guide.fabrics.flatMap((f) => f.rows).find((r) => r.key === box.dataset.row);
  if (!row) {
    askRedraw();
    return;
  }
  const change = cuttingPage.cutDoneAfter(store.state, guide, { key: row.key, count: box.checked ? row.tick.count : null });
  if (!change.ok) {
    box.checked = false;
    uiApi.toast(change.message);
    return;
  }
  ui.lastClear = null;
  store.setGuideState({ cutDone: change.cutDone });
}

// Count and clear against the same guide, even when a redraw is waiting. A prompt from a previous opening or
// an older set of ticks cannot clear a newer one.
async function clearTicks() {
  const guide = guideNow(), { quilt } = store.state, before = quilt.cutDone, opening = ui.opening;
  if (!guide.ticks.matched) return;
  const ok = await uiApi.confirm(cuttingPage.clearTicksQuestion(guide), 'Clear ticks', true);
  if (!ok || !ui.dialog.open || ui.opening !== opening || store.state.quilt !== quilt || quilt.cutDone !== before) return;
  const { cutDone } = cuttingPage.cutDoneAfter(store.state, guide, { clearVisible: true });
  ui.focusFirstTick = true;
  store.setGuideState({ cutDone });
  ui.lastClear = { quilt, before, after: quilt.cutDone };
}

// Guide changes stay outside layout history. Restore the exact counts and saved order only until the next tick edit.
function canUndoClear() {
  const last = ui.lastClear, { quilt } = store.state;
  return last && quilt === last.quilt && quilt.cutDone === last.after;
}

function undoClear() {
  if (!canUndoClear()) return;
  const cutDone = ui.lastClear.before;
  ui.lastClear = null;
  ui.focusFirstTick = true;
  store.setGuideState({ cutDone });
}

// Ctrl+P and Print send no change event: a HAVE box still being typed in, whose text is not the page's, is saved first.
function saveFocusedHaveBox() {
  const box = document.activeElement;
  if (box && ui.page.contains(box) && box.dataset.have !== undefined && box.value !== box.defaultValue) saveHaveBox(box);
}

// ---------------------------------------------------------------- picture on the page
// Guide settings and ticks can reuse a design picture. A later design
// revision must replace every instance, including SVG assembly diagrams.
function dropPicture() {
  if (ui.picture) {
    const slot = ui.page.querySelector('.cg-picture-slot');
    if (slot) {
      slot.replaceChildren();
      slot.hidden = true;
    }
    for (const layer of ui.page.querySelectorAll('.as-diagram image')) layer.removeAttribute('href');
    releasePicture(ui.picture);
  }
  ui.picture = '';
}

function startPicture() {
  const requested = ui.pictures.start(), revision = store.revisionOf(store.state);
  const current = () => ui.dialog.open && requested() && sameProject() &&
    revision === store.revisionOf(store.state);
  dropPicture();
  ui.pictureRevision = revision;
  ui.printBtn.disabled = true;
  ui.picturePending = drawPicture(store.state, current)
    .then((url) => {
      if (!current()) {
        releasePicture(url);
        return '';
      }
      ui.picture = url;
      ui.printBtn.disabled = false;
      if (url && ui.pageRevision === revision) showPicture();
      return url;
    });
}

// The picture goes into its own place, from the guide as it is now, and the rest of the page is left as it is, so a box
// being typed in keeps its focus and its text. A quilt with no pieces has no place for it.
function showPicture() {
  const place = ui.page.querySelector('.cg-picture-slot');
  if (!place) return;
  const image = document.createElement('img');
  image.src = ui.picture;
  image.alt = 'Picture of the quilt';
  place.replaceChildren(image);
  place.hidden = false;
  for (const layer of ui.page.querySelectorAll('.as-diagram image')) layer.setAttribute('href', ui.picture);
}

function cancelGuidePrint() {
  ui.prints.cancel();
  if (ui.packet) printArea.clear();
}

function showPacket(picture) {
  const area = printArea.show('cutting-guide', printPageHtml(picture), { cleanup: () => { ui.packet = null; } });
  // The same print area is reused between jobs. Track this particular
  // content so clearing or replacing it retires its pending decode.
  ui.packet = { area, outdated: false };
  return ui.packet;
}

async function print() {
  saveFocusedBoxes();
  const request = ui.prints.start();
  const current = () => request() && sameProject() && ui.dialog.open;
  // A delayed upload or guide edit can land while the printer is waiting
  // for decoded images. Retry with the current page when that happens.
  while (current()) {
    const pending = ui.picturePending;
    const picture = await pending;
    if (!current()) return;
    if (pending !== ui.picturePending) continue;
    const packet = showPacket(picture);
    const images = packet.area.querySelectorAll('img, .as-diagram image');
    await Promise.all([...images].map((img) => img.decode?.().catch(() => {})));
    // Only a store edit requests a rebuild. Another print or afterprint
    // retires the packet without asking for a second print dialog.
    if (packet.outdated) continue;
    if (current() && ui.packet === packet) window.print();
    return;
  }
}

// The templates are built from the quilt as it is now. When none prints (the quilt has changed since the button showed)
// nothing is printed, rather than an empty page.
async function printTemplates() {
  cancelGuidePrint();
  saveFocusedBoxes();
  const state = store.state;
  const html = cuttingPage.templatesHtml(cuttingPage.build(state), state);
  if (!html) return;
  printArea.show('templates', html);
  window.print();
}

// A chart can also open from Tips with no guide behind it.
function preparePrint() {
  if (!ui.chartDialog?.open && !ui.dialog.open) return false;
  try {
    if (ui.chartDialog?.open) printArea.show('cutting-guide', ui.chartPage.innerHTML);
    else {
      saveFocusedBoxes();
      showPacket(ui.picture);
    }
  } catch (err) {
    reportError(err);
  }
  return true;
}

// The message sits beside the box's label, not inside it, so it is not read as part of the box's name.
const settingMessage = (input) => input.closest('.cg-setting').querySelector('.cg-setting-msg');

// Checks one box's typed value and updates the messages: a refusal says why beside its box, and an accepted
// value clears every message, so only current refusals show. Returns acceptSetting's result.
function checkSettingBox(inputs, input) {
  const result = cuttingPage.acceptSetting(input.dataset.setting, input.value);
  if (result.ok) {
    clearSettingMessages(inputs);
  } else {
    settingMessage(input).textContent = result.message;
    input.setAttribute('aria-invalid', 'true');
  }
  return result;
}

const settingInUse = (field) => String(cutPlan.settings(store.state.quilt)[settingField(field).key]);

// A refused value leaves the setting as it was.
function saveSettingBox(input) {
  const field = input.dataset.setting;
  const result = checkSettingBox(ui.settingInputs, input);
  if (result.ok) store.setCuttingSettings({ [field]: result.value });
  input.value = settingInUse(field);
}

function onSettingChange(e) {
  if (e.target.dataset.setting) saveSettingBox(e.target);
}

// Ctrl+P fires no change event, so a box still being typed in is saved here before the guide is built for printing.
function saveFocusedSetting() {
  const input = document.activeElement;
  if (ui.settingInputs.includes(input) && input.value !== settingInUse(input.dataset.setting)) saveSettingBox(input);
}

function saveFocusedBoxes() {
  if (!sameProject()) return;
  saveFocusedSetting();
  saveFocusedHaveBox();
}

// Normally blur sends change. A redraw can restore typed HAVE text on a
// fresh input whose browser has no pending change event of its own.
function finishEditing() {
  const box = document.activeElement;
  if (!ui.dialog.open || !sameProject() || !ui.dialog.contains(box)) return;
  if (box.matches('input[data-setting], input[data-have]')) {
    box.blur();
    if (box.dataset.have !== undefined && box.value !== box.defaultValue &&
        ui.handledBox !== box.dataset.have) saveHaveBox(box);
  }
}

function clearSettingMessages(inputs) {
  for (const input of inputs) {
    input.removeAttribute('aria-invalid');
    settingMessage(input).textContent = '';
  }
}

// A check's or advisory's Show closes the guide and selects its pieces.
function showCheck(btn) {
  const check = ui.guide.checks[Number(btn.dataset.check)];
  if (!check) return;
  ui.dialog.close();
  ui.select(check.pieceIds);
}

function showAdvisory(btn) {
  const adv = (ui.guide.advisories || [])[Number(btn.dataset.advisory)];
  if (!adv) return;
  ui.dialog.close();
  ui.select(adv.pieceIds);
}

// Sew first in a sewn row's detail brings its section to the top of the view and puts the focus on the section's
// heading, so the keyboard carries on from there. The page is not drawn again.
function showSewFirst() {
  const section = ui.page.querySelector('.cg-sew');
  if (!section) return;
  scrollSheetTo(section);
  section.querySelector('h2').focus({ preventScroll: true });
}

function onPageClick(e) {
  const show = e.target.closest('[data-check]');
  const adv = !show && e.target.closest('[data-advisory]');
  if (show) showCheck(show);
  else if (adv) showAdvisory(adv);
  else if (e.target.closest('[data-see]')) showSewFirst();
  else if (e.target.closest('[data-action="clear-ticks"]')) clearTicks().catch(reportError);
  else if (e.target.closest('[data-action="undo-clear"]')) undoClear();
}

// Opens Tips over the guide with its Quilting words at the top of the view. Escape closes Tips alone.
function showQuiltingWords() {
  document.getElementById('help-dialog').showModal();
  document.getElementById('help-words').scrollIntoView({ block: 'start' });
}

// Charts start with the quilt's choices. Edits stay in this dialog, outside the
// settings form and the guide's cutting rows, and never write to the store.
function initCharts($) {
  const unit = $('chart-unit'), method = $('chart-method'), seam = $('chart-seam'), oversize = $('chart-oversize');
  const { units, methods, quiltSizes, chartHtml } = cuttingCharts;
  unit.replaceChildren(...Object.entries(units).map(([value, label]) => new Option(label, value)));
  seam.innerHTML = cuttingPage.settingOptionsHtml('seamAllowance');
  let matches;

  function draw() {
    oversize.closest('label').hidden = unit.value !== 'geese' || method.value !== 'fourAtATime';
    ui.chartPage.innerHTML = chartHtml({
      unit: unit.value, method: method.value, seam: Number(seam.value),
      oversize: oversize.checked, matches: matches[unit.value],
    });
  }

  function chooseUnit() {
    const options = methods(unit.value);
    method.closest('label').hidden = !options.length;
    method.replaceChildren(...options.map(({ value, label }) => new Option(label, value)));
    if (options.length) {
      const choice = cutPlan.sewingOf(store.state.quilt);
      method.value = unit.value === 'geese' ? choice.flyingGeese : choice.triangleSquares;
    }
    draw();
  }

  function openChart(requestedUnit) {
    cancelGuidePrint();
    const state = store.state;
    matches = quiltSizes(state);
    unit.value = requestedUnit || Object.keys(units).find((key) => matches[key].size) || 'triangleSquares';
    seam.value = String(cutPlan.settings(state.quilt).seam);
    oversize.checked = cutPlan.sewingOf(state.quilt).triangles === 'sewAndTrim';
    chooseUnit();
    ui.chartDialog.showModal();
    ui.chartDialog.querySelector('.modal-body').scrollTop = 0;
  }

  $('cg-charts').addEventListener('click', () => openChart());
  const { html } = markup;
  const shortcuts = $('help-charts');
  shortcuts.innerHTML = html`${Object.entries(units).map(([key, label]) => html`
      <button class="btn" data-chart-unit="${key}" aria-haspopup="dialog" aria-controls="chart-dialog">
        <svg aria-hidden="true"><use href="#i-chart-${key}"/></svg>${label}
      </button>`)}`;
  for (const button of shortcuts.querySelectorAll('[data-chart-unit]'))
    button.addEventListener('click', () => openChart(button.dataset.chartUnit));
  unit.addEventListener('change', chooseUnit);
  for (const input of [method, seam, oversize]) input.addEventListener('change', draw);
  $('chart-print').addEventListener('click', () => {
    preparePrint();
    window.print();
  });
}

// The sewing lists the page has, each found by its kind: the test page's mock dialog has none.
function sewingListsOf() {
  return SEWING_LISTS.flatMap(({ kind, isShown }) => {
    const list = document.querySelector('#cutting-settings select[data-sewing="' + kind + '"]');
    if (!list) return [];
    list.replaceChildren(...cutPlan.sewingOptions(kind).map(({ value, label }) => new Option(label, value)));
    return [{ kind, list, isShown }];
  });
}

function init({ select, swatchStyle }) {
  const $ = (id) => document.getElementById(id);
  ui = {
    select, swatchStyle,
    dialog: $('cutting-dialog'), page: $('cutting-page'), printBtn: $('cutting-print'), templatesBtn: $('cutting-templates'),
    settingInputs: [...document.querySelectorAll('#cutting-settings [data-setting]')],
    bindingList: $('cg-binding-fabric'),
    bindingGrainList: $('cg-binding-grain'),
    sewingLists: sewingListsOf(), methods: $('cg-methods'),
    jumps: $('cg-jumps'), toggle: $('cg-settings-toggle'),
    chartDialog: $('chart-dialog'), chartPage: $('chart-page'),
    guide: null, picture: '', picturePending: null, opening: 0, expanded: new Set(),
    project: store.projectGeneration(), pictures: uiApi.latestRequest(), prints: uiApi.latestRequest(), packet: null,
    // The HAVE box refused last ({ fabricId, message }), and the one whose text its handler has just saved; whether the
    // next redraw puts the focus on the first tick box (after Clear ticks).
    refusal: null, handledBox: null, focusFirstTick: false, lastClear: null,
    redraws: { waiting: false, drawing: false, again: false, pressing: false, frame: 0, task: 0 },
  };
  for (const list of document.querySelectorAll('#cutting-settings select[data-setting]')) list.innerHTML = cuttingPage.settingOptionsHtml(list.dataset.setting);
  $('btn-cutting').addEventListener('click', openGuide);
  if (ui.chartDialog) initCharts($);
  // Closing an old dialog can itself commit a field. Its controls still
  // belong to the outgoing project even when a fabric ID is reused.
  ui.dialog.addEventListener('change', e => {
    if (!sameProject()) e.stopPropagation();
  }, true);
  ui.dialog.addEventListener('close', disposeGuide);
  ui.printBtn.addEventListener('click', () => print().catch(reportError));
  // The test page's mock dialog has none until its helper adds it.
  if (ui.templatesBtn) ui.templatesBtn.addEventListener('click', () => printTemplates().catch(reportError));
  $('cutting-settings').addEventListener('change', onSettingChange);
  ui.jumps?.addEventListener('click', jumpToSection);
  ui.toggle?.addEventListener('click', () => {
    ui.toggle.setAttribute('aria-expanded', String(ui.toggle.getAttribute('aria-expanded') !== 'true'));
  });
  // A field focused on desktop stays available if the window narrows.
  $('cg-fields')?.addEventListener('focusin', () => ui.toggle.setAttribute('aria-expanded', 'true'));
  if (ui.bindingList) ui.bindingList.addEventListener('change', onBindingFabricChange);
  if (ui.bindingGrainList) ui.bindingGrainList.addEventListener('change', onBindingGrainChange);
  for (const { list } of ui.sewingLists) list.addEventListener('change', onSewingChange);
  // The test page's mock dialog has no such button.
  const wordsBtn = $('cg-words');
  if (wordsBtn) wordsBtn.addEventListener('click', showQuiltingWords);
  ui.page.addEventListener('click', onPageClick);
  ui.page.addEventListener('change', onPageChange);
  ui.page.addEventListener('pointerdown', startPress);
  window.addEventListener('pointerup', endPress, true);
  window.addEventListener('pointercancel', endPress, true);
  window.addEventListener('blur', endPress);
  ui.dialog.addEventListener('contextmenu', endPress);
  store.subscribe((reason) => {
    if (!ui.dialog.open || !shouldRerender(reason)) return;
    if (ui.packet) {
      ui.packet.outdated = true;
      printArea.clear();
    }
    if (!sameProject()) return;
    // A previously unavailable fabric can also finish decoding without
    // an edit to the project records.
    if (reason === 'fabrics' || store.revisionOf(store.state) !== ui.pictureRevision) startPicture();
    if (reason !== 'cut-progress') showSettings(cutPlan.settings(store.state.quilt));
    askRedraw();
  });
}

export const cuttingGuide = { checkSettingBox, pictureDpi, pictureUrl, releasePicture, drawPicture, shouldRerender, preparePrint, finishEditing, print, printTemplates, init };
