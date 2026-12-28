/* Browse detached blocks, keep a copy in this browser or a .quilt file, and
 * hand placement to the same preview and one-step edit as a cross-quilt paste. */

import { blockLayouts } from './block-layouts.js';
import { blockLibrary } from './block-library.js';
import { cutPlan } from './cut-plan.js';
import { cuttingPage } from './cutting-page.js';
import { edgeFit } from './edge-fit.js';
import { guideMaterials } from './guide-materials.js';
import { editCore } from './edit-core.js';
import { editor } from './editor.js';
import { exporter } from './export.js';
import { geo, M } from './geometry.js';
import { gridEdits } from './grid-edits.js';
import { markup } from './markup.js';
import { pastePreview } from './paste-preview.js';
import { recordChecks } from './record-checks.js';
import { sampleQuiltFiles } from './sample-quilt-files.js';
import { savedBlocks } from './saved-blocks.js';
import { squareCubes } from './square-cubes.js';
import { store } from './store.js';
import { ui } from './ui.js';

const { html } = markup, { countText } = editCore;
const $ = (id) => document.getElementById(id);
const F = cutPlan.formatInches;
const dimensions = (entry) => F(entry.width) + ' × ' + F(entry.height);
const pieces = (entry) => countText(entry.clipboard.pieces.length, 'piece');
const stateOf = (entry) => entry.state || blockLibrary.stateOf(entry);
const narrow = () => window.matchMedia('(max-width: 760px)').matches;
let dialog, source, items, selected, afterPlace;
const requests = ui.latestRequest();

// The same fabric id can mean a different print in each file. Keep the
// thumbnail's image and pattern names local, outside the editor asset cache.
function picture(entry, prefix) {
  const state = stateOf(entry);
  const shapes = new Map(state.shapes.map((s) => [s.id, s]));
  const fabrics = new Map(state.fabrics.map((f, index) => [f.id, { ...f, key: prefix + '-f' + index }]));
  const defs = [];
  for (const f of fabrics.values()) {
    if (f.kind === 'image') defs.push(html`<image id="${f.key}" href="${f.dataUrl}" width="1" height="1" preserveAspectRatio="none"/>`);
  }
  const paths = state.pieces.map((p, i) => {
    const shape = shapes.get(p.shapeId), f = fabrics.get(p.fabricId);
    if (!shape?.points?.length) return '';
    let fill = f ? f.color : '#ded8cc';
    if (f?.kind === 'image') {
      const { w, h } = geo.fabricTile(p, f);
      const key = prefix + '-p' + i;
      defs.push(html`<pattern id="${key}" patternUnits="userSpaceOnUse" width="${w}" height="${h}"
          patternTransform="${M.toSvg(geo.fabricMatrix(p, shape))}"><use href="#${f.key}" transform="scale(${w} ${h})"/></pattern>`);
      fill = 'url(#' + key + ')';
    }
    const wire = geo.shapeBulgeWire(shape);
    const d = wire ? geo.bulgeWireToSvgPath(wire) : geo.polygonPath(shape.points);
    return html`<path transform="${M.toSvg(geo.pieceMatrix(p, shape))}" d="${d}" fill="${fill}" vector-effect="non-scaling-stroke"/>`;
  });
  return html`<svg class="bl-picture" viewBox="0 0 ${entry.width} ${entry.height}" aria-hidden="true">
      <defs>${defs}</defs>${paths}</svg>`;
}

function card(entry, index) {
  return html`<button class="bl-card ${entry.rows ? 'bl-sampler' : ''}" data-index="${index}" data-block="${entry.slug || ''}" aria-pressed="false">
      ${!entry.unreadable && picture(entry, 'bl-card-' + index)}
      <span>${entry.rows ? html`<small>${entry.rows.flat().length} blocks · ${entry.state.blocks.length} designs</small>` : ''}
        <strong>${entry.name}</strong>
        <span>${entry.unreadable ? 'Unavailable' : dimensions(entry) + ' · ' + pieces(entry)}</span>
      </span>
    </button>`;
}

// One block or sampler at the open quilt's cutting settings. Do not multiply by
// copies, add binding, or use the destination's on-hand stock here.
function sewingInfo(entry) {
  const state = stateOf(entry), q = store.state.quilt;
  const quilt = { ...q, width: entry.width, height: entry.height, copies: 1, bindingFabricId: '', onHand: {}, cutDone: {} };
  const preview = { ...state, quilt };
  const guide = cuttingPage.build(preview);
  const { fabrics, settings, sewnSize } = guide;
  const { seam, width } = settings;
  const sizing = guide.checks.filter(edgeFit.isSizing);
  const download = cutPlan.settings(state.quilt);
  const swatches = fabrics.map(({ fabricId, amount }) => {
    const f = state.fabrics.find((fabric) => fabric.id === fabricId);
    const swatch = f?.kind === 'image' ? html`<img alt="" class="mini-swatch" src="${f.dataUrl}">` :
      html`<i class="mini-swatch" style="background:${f?.color || '#ded8cc'}"></i>`;
    return html`<li>${swatch}<span>${f?.name || 'No fabric yet'}</span><b>${guideMaterials.needed(amount)}</b></li>`;
  });
  const cuts = fabrics.map(({ name, rows }) => html`<h4>${name}</h4>
      <ul>${rows.map((r) => html`<li>${cuttingPage.rowText(r, settings).main}</li>`)}</ul>`);
  return html`<p>${dimensions(entry)} ${sewnSize.status === 'verified' ? 'finished' : 'design'} · ${pieces(entry)}</p>
      ${sewnSize.note && html`<p class="bl-note">${sewnSize.note}</p>`}
      ${sizing.map((check) => html`<p class="bl-note">${check.text}</p>`)}
      <div class="bl-note">${note(entry, preview, guide)}</div>
      <h4>Fabric for ${entry.rows ? 'this top' : 'one block'}</h4>
      <ul class="usage">${swatches}</ul>
      <details class="bl-note bl-cuts"><summary>Cutting list</summary>${cuts}</details>
      <p class="hint">Open quilt · ${F(seam)} seam · ${F(width)} fabric width. Check the cutting guide for combined yardage after placing.</p>
      <p class="hint">${entry.rows ? 'Sampler downloads' : 'Downloads'} start with ${F(download.seam)} seams and ${F(download.width)} fabric width.</p>`;
}

function note(entry, preview, guide) {
  if (entry.rows) {
    const { grid, centre, seam, note } = guide.assembly;
    if (!grid) return note;
    return html`<details><summary>Assembly · ${grid.down} rows of ${F(grid.block.width)} blocks</summary>
        <ol>${grid.rows.map((row) => html`<li>${row.items.map((item) => item.name).join(' · ')}</li>`)}</ol>
        <p>Check each block at ${F(grid.block.unfinishedWidth)} unfinished. Sew the blocks and rows together with ${F(seam)} seams for a ${F(centre.unfinishedWidth)} unfinished top.</p>
      </details>`;
  }
  return entry.example?.note || '';
}

function show(entry, focus = false) {
  selected = entry;
  const detail = $('bl-detail'), draft = source === 'selection', saved = source === 'saved';
  const canPlace = !draft && !entry.unreadable;
  for (const b of $('bl-cards').children) b.setAttribute('aria-pressed', String(items[b.dataset.index] === entry));
  const info = $('bl-info');
  info.innerHTML = html`${!entry.unreadable && picture(entry, 'bl-detail-picture')}
      <h3 id="bl-name" tabindex="-1">${entry.name}</h3>
      ${entry.unreadable
        ? html`<p>This block could not be read. Download the original file to try opening it separately or remove it from My blocks.</p>`
        : sewingInfo(entry)}`;
  $('bl-place').textContent = entry.rows ? 'Place sampler' : 'Place block';
  $('bl-place').hidden = !canPlace;
  $('bl-arrange').hidden = !canPlace || !!entry.rows || store.state.locked ||
    !store.state.layout.centre.grids.some(gridEdits.editable);
  $('bl-place').disabled = store.state.locked;
  $('bl-lock').hidden = !canPlace || !store.state.locked;
  $('bl-title').value = entry.name;
  $('bl-name-field').hidden = !draft;
  $('bl-save').hidden = saved || Boolean(entry.rows);
  $('bl-remove').hidden = !saved;
  $('bl-example').hidden = !entry.example;
  $('bl-example').textContent = entry.example?.label || '';
  $('bl-framed').hidden = !entry.rows;
  $('bl-download').textContent = entry.example ? 'Download ' + F(entry.width) + ' block' : 'Download .quilt';
  detail.hidden = false;
  dialog.classList.toggle('bl-show-detail', focus || draft);
  detail.scrollTop = 0;
  if (draft) $('bl-title').select();
  else if (focus && narrow()) $('bl-name').focus({ preventScroll: true });
}

function status(text = '', error = false) {
  $('bl-status').textContent = text;
  $('bl-status').classList.toggle('error', error);
}

function browse(mode, entries, about, index = 0) {
  source = mode;
  delete dialog.dataset.draft;
  dialog.dataset.source = mode;
  items = entries;
  selected = null;
  status();
  for (const tab of ['samples', 'saved']) {
    $('bl-' + tab).classList.toggle('active', mode === tab);
    $('bl-' + tab).setAttribute('aria-pressed', String(mode === tab));
  }
  $('bl-about').textContent = about;
  const cards = $('bl-cards');
  cards.innerHTML = mode === 'selection' ? '' : html`${entries.map(card)}`;
  cards.parentElement.scrollTop = 0;
  dialog.classList.remove('bl-show-detail');
  $('bl-detail').hidden = true;
  if (entries.length) show(entries[index]);
}

// Each dialog gets its own list. Only the library offers the entire sampler
// and puts the cube examples first. Grid and feature tools need single blocks.
function sampleBlocks({ withSampler = false } = {}) {
  const entries = blockLibrary.samples(sampleQuiltFiles);
  const cubes = squareCubes.blocks();
  return withSampler ? [blockLayouts.sampler(entries, sampleQuiltFiles), ...cubes, ...entries] : [...entries, ...cubes];
}

function samples() {
  retireRequest();
  browse('samples', sampleBlocks({ withSampler: true }),
    'Select a design to check its size, cuts and fabric needs.');
}

async function savedEntries() {
  const rows = await savedBlocks.list();
  const entries = [], failed = [];
  for (const row of rows.reverse()) {
    try {
      const [entry] = await savedBlocks.decode(row.text);
      entries.push({ ...entry, id: row.id, savedRow: row });
    } catch {
      // Keep recovery actions in the picker, away from feature/grid choices.
      failed.push({ name: row.name, id: row.id, savedRow: row, unreadable: true });
    }
  }
  return { entries, failed };
}

function setSaving(busy) {
  $('bl-title').disabled = busy;
  $('bl-save').disabled = busy;
}

// The controls are reused. A new choice takes ownership immediately, even
// if a write submitted from the previous view is still in progress.
function retireRequest() {
  requests.cancel();
  setSaving(false);
}

// A late error belongs to the same choice as a late result. A save or
// removal and its list refresh share one check until the view changes.
function startRequest() {
  retireRequest();
  const latest = requests.current();
  return () => dialog.open && latest();
}

async function choose(work) {
  const current = startRequest();
  try { await work(current); }
  catch (error) { if (current()) throw error; }
}

async function showSaved(current, { receipt, notice } = {}) {
  const { entries, failed } = await savedEntries();
  if (!current()) return;
  const cards = entries.concat(failed);
  browse('saved', cards, cards.length ? 'Saved in this browser. Download a .quilt file to keep a backup.' :
    'Select the pieces of a block on the quilt and choose Save as block. You can also save a sample or import from a .quilt file.',
  Math.max(0, cards.findIndex((e) => e.id === receipt?.id)));
  const warning = failed.length ? 'Select an unavailable block to download its original file or remove it.' : '';
  status([receipt?.message, notice, warning].filter(Boolean).join(' '), Boolean(notice || warning));
}

// Add has committed. Retire the form before the first read and keep the
// acknowledgement visible even if this or a subsequent refresh fails.
async function saved(current, id, name) {
  if (!current()) return;
  const receipt = { id, message: 'Saved “' + name + '” in My blocks.' };
  browse('saved', [], 'Loading My blocks…');
  status(receipt.message);
  try {
    await showSaved(current, { receipt });
  } catch {
    if (!current()) return;
    $('bl-about').textContent = '';
    status(receipt.message + ' Could not refresh the list. ', true);
    const retry = document.createElement('button');
    retry.className = 'link-btn';
    retry.textContent = 'Retry refresh';
    retry.onclick = () => choose((next) => saved(next, id, name));
    $('bl-status').append(retry);
  }
}

async function importFile(current, file) {
  if (!file || !current()) return;
  const text = await file.text();
  if (!current()) return;
  const entries = await savedBlocks.decode(text);
  if (!current()) return;
  const description = entries[0].fromLoose ? 'Loose pieces grouped into one block.' : 'One copy per linked design.';
  browse('import', entries, file.name + ' · ' + description + ' Your open quilt is unchanged.');
}

function snapshot() {
  if (selected.unreadable) return selected.savedRow;
  const name = source === 'selection' ? $('bl-title').value.trim() : selected.name;
  const text = selected.rows ? store.exportProjectFile(selected.state) : blockLibrary.toFile({ ...selected, name });
  return { name, text };
}

async function save(current) {
  const { name, text } = snapshot();
  setSaving(true);
  try {
    const id = await savedBlocks.add(name, text);
    await saved(current, id, name);
  } finally {
    if (current()) setSaving(false);
  }
}

async function remove(current) {
  const entry = selected;
  if (!entry?.savedRow) return;
  if (!await ui.confirm('Remove “' + entry.name + '” from My blocks? Blocks already in quilts will stay there.', 'Remove', true)) return;
  if (!dialog.open || !current() || selected !== entry) return;
  const removed = await savedBlocks.remove(entry.savedRow);
  if (current()) await showSaved(current, { notice: removed ? '' :
    'My blocks changed. Nothing was removed. The list has been refreshed.' });
}

function place() {
  const entry = selected;
  if (!entry || entry.unreadable || store.state.locked) return;
  pastePreview.open(entry.clipboard, (change) => {
    dialog.close();
    afterPlace();
    const s = store.state;
    if (entry.rows && !s.pieces.length && s.name === recordChecks.UNTITLED) change.name = entry.name;
    editor.placeSelection(change);
  }, entry);
}

function saveSelection(ids) {
  try {
    const entry = blockLibrary.fromSelection(store.state, ids);
    retireRequest();
    dialog.showModal();
    browse('selection', [entry], '');
  } catch (err) { ui.toast(err.message); }
}

function init(options) {
  dialog = $('block-library');
  afterPlace = options.afterPlace;
  const report = err => status(err instanceof SyntaxError ? 'Choose a valid .quilt file.' : err.message, true);
  const action = (id, run) => $(id).addEventListener('click', async (e) => {
    try { await run(e); }
    catch (err) { report(err); }
  });
  for (const id of ['btn-blocks', 'mobile-blocks']) action(id, () => {
    dialog.showModal();
    samples();
  });
  $('bl-title').addEventListener('input', () => {
    if (source === 'selection' && selected && $('bl-title').value !== selected.name) dialog.dataset.draft = 'block name';
    else delete dialog.dataset.draft;
  });
  action('bl-samples', samples);
  action('bl-saved', () => choose(showSaved));
  ui.bindFilePicker([$('bl-import')], $('bl-file'), startRequest, async ([file], current) => {
    try { await importFile(current, file); }
    catch (err) { if (current()) report(err); }
  });
  action('bl-cards', (e) => {
    const button = e.target.closest('[data-index]');
    if (button) {
      retireRequest();
      show(items[button.dataset.index], true);
    }
  });
  action('bl-back', () => {
    dialog.classList.remove('bl-show-detail');
    $('bl-cards').querySelector('[aria-pressed=true]')?.focus();
  });
  action('bl-place', place);
  action('bl-arrange', () => options.arrange(selected, null, () => { dialog.close(); afterPlace(); editor.fit(); }));
  action('bl-save', () => {
    if (dialog.open && selected && !$('bl-save').disabled) return choose(save);
  });
  action('bl-remove', () => choose(remove));
  action('bl-download', () => exporter.downloadQuilt(snapshot()));
  for (const frame of blockLayouts.samplerFrames) {
    const button = document.createElement('button');
    button.id = 'bl-' + frame.side;
    button.className = 'link-btn';
    const spacing = frame.sashing ? F(frame.sashing) + ' sashing and cornerstones' : 'no sashing';
    button.textContent = 'Download ' + F(frame.side) + ' · ' + F(frame.border) + ' border · ' + spacing;
    $('bl-framed').append(button);
    action(button.id, () => {
      const state = blockLayouts.framedSampler(selected.state, frame, sampleQuiltFiles);
      exporter.downloadQuilt({ name: state.name, text: store.exportProjectFile(state) });
    });
  }
  action('bl-example', () => {
    if (!selected?.example) return;
    const state = blockLibrary.repeatExample(selected);
    exporter.downloadQuilt({ name: selected.example.title, text: store.exportProjectFile(state) });
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    retireRequest();
    delete dialog.dataset.draft;
    selected = null;
    items = [];
    status();
    $('bl-cards').replaceChildren();
    $('bl-info').replaceChildren();
  });
}

export const blockPicker = { init, saveSelection, picture, sampleBlocks, startRequest, saved, savedEntries };
