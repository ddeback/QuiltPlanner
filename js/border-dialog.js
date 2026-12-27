/* Fit repeats around the actual inside rectangle and show the full guide's
 * change in fabric quantities before swapping out any existing strips. */

import { borderPattern } from './border-pattern.js';
import { borders as bordersApi } from './borders.js';
import { cutPlan } from './cut-plan.js';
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

function open(index) {
  const state = store.state;
  const { borders } = state.layout, editing = index != null;
  const at = index ?? borders.length - 1, layer = borders[at];
  if (editing ? !layer?.pattern : state.locked) return;
  const inner = laying.borderSizes(state.layout)[at];
  const roles = {}, mixed = new Set();
  if (layer?.pattern) {
    for (const [key, { role }] of borderPattern.entries(inner.width, inner.height, layer.width, layer.pattern)) {
      const fabric = layout.slotFabric(layer, 'fabric', key);
      if (!Object.hasOwn(roles, role)) roles[role] = fabric;
      if (roles[role] !== fabric) mixed.add(role);
    }
  }
  const primary = roles.primary ?? layer?.fabric ?? state.fabrics[0]?.id;
  const accent = roles.secondary ?? state.fabrics.find((f) => f.id !== primary)?.id;
  const corner = roles.corner ?? state.fabrics.find((f) => ![primary, accent].includes(f.id))?.id ?? primary;
  const controls = html`
      ${editing && !state.locked && html`<label class="field"><span>Border ${at + 1} from the inside</span><select id="pieced-action">
        <option value="edit">Edit pattern</option><option value="remove">Remove this border</option>
        <option value="unlink">Unlink this border${at > 0 && ' and all borders inside it'}</option></select></label>`}
      ${!editing && layer && html`<label class="field"><span>Position</span><select id="pieced-placement">
        <option value="replace">Replace outer border</option><option value="add">Add outside all borders</option></select></label>`}
      <p class="hint" id="pieced-inner"></p>
      <div id="pieced-fields">
      <label class="field"><span>Pattern</span><select id="pieced-style">
        ${Object.entries(styles).map(([id, label]) => html`<option value="${id}">${label}</option>`)}
      </select></label>
      <label class="field"><span>Finished border width (in)</span><input id="pieced-width" value="${layer?.width || 4}" autocomplete="off"></label>
      <label class="field"><span>Direction</span><select id="pieced-direction">
        <option value="clockwise">Clockwise</option><option value="counterclockwise">Counterclockwise</option></select></label>
      <div class="plan-pair">${fabricField(state, 'pieced-main', 'Main fabric', primary)}
        ${fabricField(state, 'pieced-accent', 'Contrast', accent)}</div>
      ${fabricField(state, 'pieced-corner', 'Corner squares', corner)}</div>
      <p id="pieced-counts" class="hint"></p>`;
  const { preview, unavailable } = layoutDialog.openComparison(state, editing ? 'Change pieced border' : 'Piece a border', controls, 'Apply border');
  if (layer?.pattern) {
    $('style').value = layer.pattern.style;
    $('direction').value = layer.pattern.direction;
  }
  if (state.locked) for (const field of ['style', 'width', 'direction']) $(field).disabled = true;
  for (const [field, role] of [['main', 'primary'], ['accent', 'secondary'], ['corner', 'corner']]) {
    const select = $(field);
    select.add(new Option('Choose later', ''), 0);
    if (roles[role] === null) select.value = '';
    if (mixed.has(role)) select.add(new Option('Keep mixed fabrics', 'mixed:', true, true), 0);
  }
  function show() {
    const action = $('action')?.value || 'edit';
    $('counts').textContent = '';
    $('fields').hidden = action !== 'edit';
    if (action !== 'edit') {
      const remove = action === 'remove';
      const change = remove ? bordersApi.removeBorder(state, at) : bordersApi.unlinkBorder(state, at, store.uid);
      $('inner').textContent = remove ? 'Remove all pieces of border ' + (at + 1) + '.' : change.line;
      return preview(change, next => F(next.quilt.width) + ' × ' + F(next.quilt.height) + ' finished.');
    }
    const replace = editing || $('placement')?.value === 'replace';
    const size = replace ? inner : state.quilt;
    const fabric = id => $(id).value === 'mixed:' ? undefined : $(id).value || null;
    const options = {
      style: $('style').value, direction: $('direction').value, width: quiltTools.parseInches($('width').value),
      fabricId: fabric('main'), accentId: fabric('accent'), cornerId: fabric('corner'), replace, index,
    };
    $('inner').textContent = 'Inside this border · ' + F(size.width) + ' × ' + F(size.height) +
      (state.locked ? '. Unlock the layout to change the pattern.' :
        replace ? '. A different pattern or width replaces the pieces in this layer.' : '.');
    if ((!replace || layer?.pattern?.style !== options.style || layer?.pattern?.direction !== options.direction ||
        layer?.width !== options.width) && [options.fabricId, options.accentId, options.cornerId].includes(undefined))
      return unavailable('Choose fabrics for the new pattern before replacing individually coloured patches.');
    const change = piecedBorders.change(state, options, store.uid);
    preview(change, (next) => {
      $('counts').textContent = `${change.across} repeats on each end and ${change.down} on each side, plus four corner squares.` +
        (options.style === 'diamond' ? ' Make a test unit and trim evenly around the points.' : '');
      return `${change.count} border pieces · ${F(next.quilt.width)} × ${F(next.quilt.height)} finished.`;
    });
  }
  for (const id of ['action', 'placement', 'style', 'direction', 'main', 'accent', 'corner']) {
    if ($(id)) $(id).onchange = show;
  }
  $('width').oninput = show;
  show();
}

export const borderDialog = { open };
