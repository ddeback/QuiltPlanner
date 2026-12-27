/* A single, reversible preview for layout tools. The dialog holds a change,
 * not a second editable project. Cancel discards it and Apply commits once. */

import { blockPicker } from './block-picker.js';
import { cuttingPage } from './cutting-page.js';
import { edgeFit } from './edge-fit.js';
import { editCore } from './edit-core.js';
import { editor } from './editor.js';
import { guideMaterials } from './guide-materials.js';
import { markup } from './markup.js';
import { quiltEdits } from './quilt-edits.js';
import { store } from './store.js';

const { html } = markup;
const $ = (id) => document.getElementById(id);
function picture(state, buttons = '') {
  const { width, height } = state.quilt;
  return html`<div class="plan-image" style="--ratio:${width / height}">
      ${blockPicker.picture({ width, height, state }, 'plan-view')}${buttons}</div>`;
}

function compare(state) {
  const before = guideMaterials.requirements(cuttingPage.build(state));
  return (next) => {
    const guide = cuttingPage.build(next), after = guideMaterials.requirements(guide);
    const warning = guide.sewnSize.note || (edgeFit.sizing(guide.checks) &&
      'Cuts round to the ruler. Check the measured size in the cutting guide before sewing.');
    const rows = [...new Set([...before.keys(), ...after.keys()])].map((id) => {
      const a = before.get(id), b = after.get(id);
      return a?.[1] !== b?.[1] && html`<tr><th scope="row">${(b || a)[0]}</th><td>${a?.[1] || '—'}</td><td>${b?.[1] || '—'}</td></tr>`;
    }).filter(Boolean);
    return html`${picture(next)}
        ${warning && html`<p class="plan-error">${warning}</p>`}
        ${rows.length ? html`<table class="plan-amounts"><thead><tr><th>Fabric needed</th><th>Now</th><th>Proposed</th></tr></thead>
          <tbody>${rows}</tbody></table>` : html`<p class="hint">Fabric amounts stay the same.</p>`}`;
  };
}

function fabricField(state, id, label, selected) {
  return html`<label class="field"><span>${label}</span><select id="${id}">
      ${state.fabrics.map((f) => html`<option value="${f.id}" ${selected === f.id && html`selected`}>${f.name}</option>`)}</select></label>`;
}

let afterChange;
function init(options) {
  afterChange = options.afterChange;
  const dialog = $('layout-dialog');
  store.onDesignChange(() => {
    if (dialog.open) dialog.close();
  });
}

// Inspector tools return to the quilt. The block library supplies its own
// completion to close the parent dialog as well.
function open(title, controls, action, done = afterChange) {
  const dialog = $('layout-dialog'), opener = document.activeElement;
  $('plan-title').textContent = title;
  $('plan-controls').innerHTML = controls;
  const apply = $('plan-apply'), message = $('plan-status'), view = $('plan-view');
  apply.textContent = action;
  let pending;
  function set(change, line, error = false) {
    pending = change?.ok && !change.unchanged ? change : null;
    apply.disabled = !pending;
    message.textContent = change?.message || line || '';
    message.classList.toggle('plan-error', error || change?.ok === false);
  }
  set(null);
  apply.onclick = function commit() {
    if (!dialog.open || apply.onclick !== commit || !pending) return;
    const result = quiltEdits.applyChange(pending);
    if (!result.applied) return set(null, result.message || 'Unlock the layout to continue.', true);
    dialog.close();
    editor.clearSelection();
    done?.(pending, opener);
  };
  dialog.onclose = () => {
    if (dialog.open) return;
    view.replaceChildren();
    view.onclick = view.onkeydown = apply.onclick = dialog.onclose = null;
    $('plan-controls').replaceChildren();
  };
  dialog.showModal();
  return { set, view, dialog };
}

// The three size and construction tools compare the same prepared project
// with the original. Arrange blocks draws interactive cells instead.
function openComparison(state, title, controls, action) {
  const { set, view, dialog } = open(title, controls, action);
  const render = compare(state);
  function unavailable(message) {
    view.replaceChildren();
    set(null, message, true);
  }
  function preview(change, describe) {
    const prepared = editCore.prepare(state, change);
    if (!prepared.ok) {
      view.innerHTML = picture(state);
      return set(prepared);
    }
    view.innerHTML = render(prepared.project);
    set(change, describe(prepared.project));
  }
  return { dialog, preview, unavailable };
}

// Arrow keys move through a grid without dozens of Tab stops.
function arrows(container, across) {
  container.onkeydown = (e) => {
    const i = Number(e.target.dataset.cell), col = i % across;
    const delta = { ArrowLeft: col && -1, ArrowRight: col < across - 1 && 1, ArrowUp: -across, ArrowDown: across }[e.key];
    if (delta == null || !Number.isInteger(i)) return;
    e.preventDefault();
    const next = container.querySelector('[data-cell="' + (i + delta) + '"]');
    if (next) {
      e.target.tabIndex = -1;
      next.tabIndex = 0;
      next.focus();
    }
  };
}
export const layoutDialog = { init, open, openComparison, picture, arrows, fabricField };
