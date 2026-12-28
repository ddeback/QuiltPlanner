/* Drafts stay separate from the open quilt until saving a library copy or
 * explicitly updating a linked design. No separate project format is needed. */

import { blockDraft } from './block-draft.js';
import { blockLibrary } from './block-library.js';
import { blockMath } from './block-math.js';
import { blockPicker } from './block-picker.js';
import { cutPlan } from './cut-plan.js';
import { editCore } from './edit-core.js';
import { editor } from './editor.js';
import { gridEdits } from './grid-edits.js';
import { layoutDialog } from './layout-dialog.js';
import { markup } from './markup.js';
import { measurements } from './measurements.js';
import { mixedGrids } from './mixed-grids.js';
import { quiltEdits } from './quilt-edits.js';
import { quiltTools } from './quilt-tools.js';
import { savedBlocks } from './saved-blocks.js';
import { store } from './store.js';
import { ui } from './ui.js';

const { html } = markup;
const $ = (key) => document.getElementById('draft-' + key);
const F = cutPlan.formatTarget;
const types = { square: 'Square', hst: 'Half-square triangle', qst: 'Hourglass' };

let disposeDraft;
function open() {
  const dialog = $('dialog');
  if (dialog.open) return;
  // Native close is queued. Retire a previous draft before reusing its DOM.
  disposeDraft?.();
  const state = store.state;
  if (!state.fabrics.length) {
    document.getElementById('bl-status').textContent = 'Add a fabric to your quilt before designing a block.';
    return;
  }
  const linked = new Set(state.pieces.map((piece) => piece.block?.id));
  const names = blockMath.blockNames(state.blocks);
  const sources = state.blocks.filter((d) => linked.has(d.id))
    .map((d) => ({ d, draft: blockDraft.read(d, state.shapes) })).filter((s) => s.draft);
  const board = $('board'), status = $('status'), save = $('apply'), count = $('count');
  const one = $('first'), two = $('second');
  const controller = new AbortController();
  const on = (node, event, handler) => node.addEventListener(event, handler, { signal: controller.signal });
  const current = () => dialog.open && !controller.signal.aborted;
  function refreshFabrics(first, second) {
    const { fabrics } = state;
    one.innerHTML = two.innerHTML = html`${fabrics.map((f) => html`<option value="${f.id}">${f.name}</option>`)}`;
    if (store.fabricById(first)) one.value = first;
    if (store.fabricById(second)) two.value = second;
    else two.selectedIndex = Math.min(1, fabrics.length - 1);
  }
  refreshFabrics();
  $('source').innerHTML = html`<option value="">New square block</option>
      ${sources.map(({ d }, i) => html`<option value="${i}">${names.get(d.id)} · ${F(d.width)}</option>`)}`;
  $('sym').value = 'none';
  $('turn').value = '0';
  $('type').value = 'square';
  let cells, across, history, source, focus;
  const unit = () => ({ type: $('type').value, primary: one.value, secondary: two.value, rotation: Number($('turn').value) });
  const size = () => quiltTools.parseInches($('size').value);
  const action = () => $('action').value === 'replace';
  const draft = () => ({ name: $('name').value.trim(), size: size(), across, cells, fabrics: state.fabrics });
  function checkSource() {
    // A later edit can keep the id while replacing the original definition.
    if (!state.blocks.includes(source.d)) throw new Error('The linked block changed. Save a variation instead.');
  }
  function message(line, error = false) {
    status.textContent = line;
    status.classList.toggle('plan-error', error);
  }
  function render() {
    $('undo').disabled = !history.length;
    $('action-label').hidden = !source || state.locked;
    save.textContent = action() ? 'Update linked blocks' : 'Save to My blocks';
    save.disabled = true;
    const side = size(), seam = cutPlan.settings(state.quilt).seam;
    if (!side || !blockDraft.divisions(side, source?.draft).includes(across)) {
      $('scale').textContent = 'Choose a size that divides into eighths of an inch.';
      return message('Check the finished side and unit count.', true);
    }
    $('scale').textContent = F(side / across) + ' units · ' + F(measurements.unfinished(side / across, seam)) + ' before joining with ' + F(seam) + ' seams.';
    try {
      const { fabrics } = state;
      const preview = blockDraft.entry(draft(), source?.draft);
      const buttons = cells.map((u, i) => {
        const desc = 'Row ' + (Math.floor(i / across) + 1) + ', column ' + (i % across + 1) + ' · ' + types[u.type] + ' · ' +
          fabrics.find((f) => f.id === u.primary)?.name + (u.type === 'square' ? '' : ' and ' +
            fabrics.find((f) => f.id === u.secondary)?.name + ' · ' + u.rotation + '°');
        return html`<button type="button" class="plan-cell" data-cell="${i}" aria-label="${desc}" title="${desc}"
            tabindex="${focus === i ? 0 : -1}" style="left:${100 * (i % across) / across}%;top:${100 * Math.floor(i / across) / across}%;width:${100 / across}%;height:${100 / across}%"></button>`;
      });
      board.innerHTML = html`<div class="plan-image" style="--ratio:1">${blockPicker.picture(preview, 'draft-picture')}${buttons}</div>`;
      if (action()) checkSource();
      if (action() && !source.copies.ok) return message(source.copies.message, true);
      if (action() && !mixedGrids.sameSize(source.d, preview))
        return message('Keep the original size to update linked copies, or save a variation.', true);
      save.disabled = false;
      message(action() ? 'This changes ' + editCore.countText(source.copies.targets.length, 'linked block') + ' in this quilt.' :
        F(side) + ' finished · ' + F(measurements.unfinished(side, seam)) + ' unfinished · ' + editCore.countText(preview.clipboard.pieces.length, 'piece'));
    } catch (err) { message(err.message, true); }
  }
  function resize(n) {
    const valid = blockDraft.divisions(size(), source?.draft);
    count.innerHTML = html`${valid.map((v) => html`<option value="${v}">${v} × ${v}</option>`)}`;
    if (valid.includes(n)) count.value = n;
    else count.value = '';
    render();
  }
  function begin() {
    source = sources[$('source').value];
    if (source) source.copies = gridEdits.linkedCopies(state, source.d.id);
    $('name').value = source?.d.name || 'My block';
    $('size').value = source?.draft.size || 12;
    $('action').value = 'save';
    across = source?.draft.across || 3;
    focus = 0;
    cells = source?.draft.cells || Array(across * across).fill({ ...unit(), type: 'square' });
    history = [];
    layoutDialog.arrows(board, across);
    resize(across);
  }
  function paint(i) {
    const u = unit();
    if (u.type !== 'square' && u.primary === u.secondary) return message('Choose two different fabrics for triangles.', true);
    history.push(cells);
    if (history.length > 100) history.shift();
    cells = i === null ? cells.map(() => u) : blockDraft.paint(cells, across, i, u, $('sym').value);
    render();
  }
  on(board, 'click', (event) => {
    const target = event.target.closest('[data-cell]');
    if (!target) return;
    focus = Number(target.dataset.cell);
    paint(focus);
    board.querySelector('[data-cell="' + focus + '"]')?.focus({ preventScroll: true });
  });
  on($('fill'), 'click', () => paint(null));
  on($('undo'), 'click', () => { if (history.length) { cells = history.pop(); render(); } });
  on($('swap'), 'click', () => { [one.value, two.value] = [two.value, one.value]; });
  on($('source'), 'change', begin);
  on($('action'), 'change', render);
  on($('name'), 'input', render);
  on($('size'), 'input', () => resize(across));
  on(count, 'change', () => {
    across = Number(count.value);
    history = [];
    focus = 0;
    cells = Array(across * across).fill({ ...unit(), type: 'square' });
    layoutDialog.arrows(board, across);
    render();
  });
  const controls = dialog.querySelector('.modal-body');
  controls.inert = false;
  async function submit() {
    if (!current() || save.disabled) return;
    save.disabled = true;
    controls.inert = true;
    try {
      if (action()) {
        checkSource();
        const change = blockDraft.updateLinked(state, source.d.id, draft(), store.uid);
        if (change.unchanged) throw new Error('Paint a different arrangement before updating.');
        const result = quiltEdits.applyChange(change);
        if (!result.applied) throw new Error(result.message || 'Unlock the layout first.');
        dialog.close();
        document.getElementById('block-library').close();
        editor.clearSelection();
        ui.toast('Linked blocks updated');
      } else {
        const next = blockDraft.entry(draft(), source?.draft);
        const parent = blockPicker.startRequest();
        message('Saving block…');
        const id = await savedBlocks.add(next.name, blockLibrary.toFile(next));
        if (!current()) return;
        dialog.close();
        await blockPicker.saved(parent, id, next.name);
      }
    } catch (err) {
      if (!current()) return;
      controls.inert = false;
      save.disabled = false;
      message(err.message, true);
    }
  }
  on(save, 'click', submit);
  // An upload can finish while this draft or its save is in progress. The
  // painted cells and their history reference fabrics by id, not by position.
  const stop = store.onDesignChange((reason) => {
    if (!current() || reason === 'load') return;
    refreshFabrics(one.value, two.value);
    if (controls.inert) return;
    if (source) source.copies = gridEdits.linkedCopies(state, source.d.id);
    if (state.locked) $('action').value = 'save';
    const onBoard = board.contains(document.activeElement);
    if (onBoard) focus = Number(document.activeElement.dataset.cell);
    render();
    if (onBoard) board.querySelector('[data-cell="' + focus + '"]')?.focus({ preventScroll: true });
  });
  function dispose() {
    if (dialog.open || controller.signal.aborted) return;
    controller.abort();
    stop();
    board.onkeydown = null; // layoutDialog.arrows
    for (const node of [board, one, two, count, $('source'), $('scale'), status]) node.replaceChildren();
    $('name').value = $('size').value = '';
    sources.length = 0;
    cells = history = source = null;
    disposeDraft = null;
  }
  disposeDraft = dispose;
  on(dialog, 'close', dispose);
  begin();
  dialog.showModal();
}
function init() {
  document.getElementById('bl-draft').onclick = open;
}
export const blockStudio = { init };
