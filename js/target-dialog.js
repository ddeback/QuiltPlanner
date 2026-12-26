/* Width and length are finished targets. Counts may change only by opt-in. */

import { cutPlan } from './cut-plan.js';
import { editCore } from './edit-core.js';
import { layoutDialog } from './layout-dialog.js';
import { markup } from './markup.js';
import { quiltTools } from './quilt-tools.js';
import { store } from './store.js';
import { targetSize } from './target-size.js';

const { html } = markup;
const F = cutPlan.formatInches;
const $ = (id) => document.getElementById('target-' + id);

function description(p) {
  const border = !p.width ? 'no outer border' : p.width === p.endWidth ? F(p.width) + ' border' :
    F(p.width) + ' sides, ' + F(p.endWidth) + ' ends';
  return `${p.across} × ${p.down} · ${p.gap ? F(p.gap) + ' sash' : 'no sash'} · ${border}`;
}

function open() {
  const state = store.state, grid = targetSize.grid(state);
  if (!grid || state.locked) return;
  const { width, height } = state.quilt;
  const outer = state.layout.borders.at(-1);
  const field = (id, name, value) => html`<label class="field"><span>${name} (in)</span>
      <input id="target-${id}" value="${value}" autocomplete="off"></label>`;
  const controls = html`<div class="plan-pair">${field('width', 'Width', width)}${field('height', 'Length', height)}</div>
      <label class="check"><input type="checkbox" id="target-keep" checked> Keep all ${grid.cells.length} sewn blocks</label>
      <p class="hint">Block dimensions stay fixed. Only the outer border, sashing and optional row or column counts change.</p>
      <label class="field"><span>Layout options</span><select id="target-fit"></select></label>
      ${layoutDialog.fabricField(state, 'target-sash', 'New sashing')}
      ${layoutDialog.fabricField(state, 'target-border', 'New border')}
      <p class="hint" id="target-summary"></p>`;
  const { set, view } = layoutDialog.open('Find a finished size', controls, 'Apply size');
  const fit = $('fit'), sash = $('sash'), border = $('border');
  const compare = layoutDialog.compare(state);
  let choices, message;
  function show() {
    const p = choices[fit.selectedIndex];
    sash.parentElement.hidden = !p?.gap || !!grid.sashing;
    border.parentElement.hidden = !p?.width || !!outer;
    $('summary').textContent = '';
    view.replaceChildren();
    if (!p) return set(null, message || 'No exact fit. Try a different size or allow rows and columns to change.', true);
    const change = targetSize.change(state, p, {
      borderFabricId: outer ? undefined : border.value || null, sashFabricId: grid.sashing ? undefined : sash.value || null,
    }, store.uid);
    if (!change.ok) return set(change);
    const prepared = editCore.prepare(state, change);
    if (!prepared.ok) {
      view.innerHTML = layoutDialog.picture(state);
      return set(prepared);
    }
    const next = prepared.project;
    view.innerHTML = compare(next);
    $('summary').textContent = [description(p), p.removed && `Remove ${p.removed} blocks from the right or bottom.`,
      p.added && `Make ${p.added} more blocks.`, p.butted && 'Switch to butted corners.'].filter(Boolean).join(' ');
    set(change, change.unchanged ? 'This is your current layout.' :
      `Design target ${cutPlan.formatTarget(next.quilt.width)} × ${cutPlan.formatTarget(next.quilt.height)}. Measure a sewn block to confirm the fit.`);
  }
  function refresh() {
    const read = (name) => quiltTools.parseInches($(name).value);
    ({ choices, message } = targetSize.find(state, {
      width: read('width'), height: read('height'), keepBlocks: $('keep').checked,
    }));
    fit.innerHTML = html`${choices.map((p, i) => html`<option value="${i}">${description(p)}</option>`)}`;
    fit.disabled = !choices.length;
    show();
  }
  for (const id of ['width', 'height', 'keep']) $(id).oninput = refresh;
  for (const el of [fit, sash, border]) el.onchange = show;
  refresh();
}

export const targetDialog = { open };
