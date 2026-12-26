/* Fit repeats around the actual inside rectangle and show the full guide's
 * change in fabric quantities before swapping out any existing strips. */

import { borderPattern } from './border-pattern.js';
import { cutPlan } from './cut-plan.js';
import { editCore } from './edit-core.js';
import { laying } from './laying.js';
import { layout } from './layout.js';
import { layoutDialog } from './layout-dialog.js';
import { markup } from './markup.js';
import { piecedBorders } from './pieced-borders.js';
import { quiltTools } from './quilt-tools.js';
import { store } from './store.js';

const { html } = markup, { fabricField } = layoutDialog;
const $ = (id) => document.getElementById('pieced-' + id);
const F = cutPlan.formatTarget;
const styles = {
  sawtooth: 'Sawtooth (half-square triangles)', geese: 'Flying geese', checkerboard: 'Checkerboard',
  keys: 'Piano keys', diamond: 'Square in a square',
};

function open() {
  const state = store.state;
  if (state.locked) return;
  const { borders } = state.layout, outer = borders.at(-1);
  const inner = laying.borderSizes(state.layout).at(-2);
  const roles = {};
  if (outer?.pattern) {
    for (const [key, { role }] of borderPattern.entries(inner.width, inner.height, outer.width, outer.pattern)) {
      roles[role] ??= layout.slotFabric(outer, 'fabric', key);
    }
  }
  const primary = roles.primary ?? outer?.fabric ?? state.fabrics[0]?.id;
  const accent = roles.secondary ?? state.fabrics.find((f) => f.id !== primary)?.id;
  const corner = roles.corner ?? state.fabrics.find((f) => ![primary, accent].includes(f.id))?.id ?? primary;
  const controls = html`
      ${outer && html`<label class="field"><span>Position</span><select id="pieced-placement">
        <option value="replace">Replace outer border</option><option value="add">Add outside all borders</option></select></label>`}
      <p class="hint" id="pieced-inner"></p>
      <label class="field"><span>Pattern</span><select id="pieced-style">
        ${Object.entries(styles).map(([id, label]) => html`<option value="${id}">${label}</option>`)}
      </select></label>
      <label class="field"><span>Finished border width (in)</span><input id="pieced-width" value="${outer?.width || 4}" autocomplete="off"></label>
      <label class="field"><span>Direction</span><select id="pieced-direction">
        <option value="clockwise">Clockwise</option><option value="counterclockwise">Counterclockwise</option></select></label>
      <div class="plan-pair">${fabricField(state, 'pieced-main', 'Main fabric', primary)}
        ${fabricField(state, 'pieced-accent', 'Contrast', accent)}</div>
      ${fabricField(state, 'pieced-corner', 'Corner squares', corner)}
      <p id="pieced-counts" class="hint"></p>`;
  const { set, view } = layoutDialog.open('Piece a border', controls, 'Apply border');
  const compare = layoutDialog.compare(state);
  if (outer?.pattern) {
    $('style').value = outer.pattern.style;
    $('direction').value = outer.pattern.direction;
  }
  function show() {
    const replace = $('placement')?.value === 'replace';
    const size = replace ? inner : state.quilt;
    const options = {
      style: $('style').value, direction: $('direction').value, width: quiltTools.parseInches($('width').value),
      fabricId: $('main').value, accentId: $('accent').value, cornerId: $('corner').value, replace,
    };
    $('inner').textContent = 'Inside this border · ' + F(size.width) + ' × ' + F(size.height) +
      (replace ? '. Replaces all outer pieces and their fabric choices.' : '.');
    $('counts').textContent = '';
    const change = piecedBorders.change(state, options, store.uid);
    if (!change.ok) {
      view.innerHTML = layoutDialog.picture(state);
      return set(change);
    }
    const prepared = editCore.prepare(state, change);
    if (!prepared.ok) {
      view.innerHTML = layoutDialog.picture(state);
      return set(prepared);
    }
    const next = prepared.project;
    view.innerHTML = compare(next);
    $('counts').textContent = `${change.across} repeats on each end and ${change.down} on each side, plus four corner squares.` +
      (options.style === 'diamond' ? ' Make a test unit and trim evenly around the points.' : '');
    set(change, `${change.count} border pieces · ${F(next.quilt.width)} × ${F(next.quilt.height)} finished.`);
  }
  for (const id of ['placement', 'style', 'direction', 'main', 'accent', 'corner']) {
    if ($(id)) $(id).onchange = show;
  }
  $('width').oninput = show;
  show();
}

export const borderDialog = { open };
