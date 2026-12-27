/* One linked design replaces a rectangle of cells. The position refers to
 * the top left of that rectangle even when the feature needs a frame. */

import { blockPicker } from './block-picker.js';
import { cutPlan } from './cut-plan.js';
import { featureBlock } from './feature-block.js';
import { layoutDialog } from './layout-dialog.js';
import { markup } from './markup.js';
import { quiltTools } from './quilt-tools.js';
import { store } from './store.js';

const { html } = markup;
const $ = (id) => document.getElementById('feature-' + id);
const F = cutPlan.formatInches;

function field(id, name, count, value) {
  return html`<label class="field"><span>${name}</span><select id="feature-${id}">
      ${Array.from({ length: count }, (_, i) => html`<option ${i + 1 === value && html`selected`}>${i + 1}</option>`)}</select></label>`;
}

function open() {
  const state = store.state, grid = featureBlock.grid(state);
  if (!grid || state.locked) return;
  const designs = blockPicker.sampleBlocks();
  const group = (label, entries, offset = 0) => html`<optgroup label="${label}">${entries.map((b, i) =>
    html`<option value="${i + offset}">${b.name}</option>`)}</optgroup>`;
  const controls = html`<label class="field"><span>Design to enlarge</span>
      <select id="feature-design">${group('Sample blocks', designs)}</select></label>
      <div class="plan-pair">${field('row', 'Start row', grid.down, 1)}${field('column', 'Start column', grid.across, 1)}</div>
      <div class="plan-pair">${field('across', 'Spaces across', grid.across, 2)}${field('down', 'Spaces down', grid.down, 2)}</div>
      <label class="field"><span>Extra frame (in)</span><input id="feature-inset" value="0" autocomplete="off"></label>
      ${layoutDialog.fabricField(state, 'feature-fabric', 'Frame fabric', grid.sashing?.fabric)}
      <p class="hint">The new block fills the selected spaces and the sashing between them. A frame fills any extra width or length.</p>
      <p id="feature-details" class="hint"></p>`;
  const { preview, dialog } = layoutDialog.openComparison(state, 'Add a feature block', controls, 'Replace blocks');
  const pick = $('design');
  pick.value = String(Math.max(0, designs.findIndex((b) => b.featureDefault)));
  const number = (name) => Number($(name).value);
  function show() {
    const inset = $('inset').value.trim();
    const opts = {
      index: (number('row') - 1) * grid.across + number('column') - 1,
      across: number('across'), down: number('down'), entry: designs[pick.value],
      inset: quiltTools.parseInches(inset || '0', { allowZero: true }), frameFabricId: $('fabric').value || null,
    };
    const change = featureBlock.change(state, opts, store.uid);
    $('details').textContent = '';
    $('fabric').parentElement.hidden = !change.frame;
    preview(change, () => {
      const { width, height, frame, displaced } = change;
      $('details').textContent = 'Replaces ' + displaced.join(', ') + '.' +
        (frame ? ' Frame each side ' + F(frame.x) + ', top and bottom ' + F(frame.y) + '.' : '') +
        (grid.sashing && !grid.sashing.cornerstones ? ' Continuous strips become short strips and matching cornerstones.' : '');
      return `${F(width)} × ${F(height)} finished · ${displaced.length} blocks replaced.`;
    });
  }
  for (const name of ['design', 'row', 'column', 'across', 'down', 'fabric']) $(name).onchange = show;
  $('inset').oninput = show;
  show();
  blockPicker.savedEntries().then(({ entries }) => {
    if (!dialog.open || !pick.isConnected || !entries.length) return;
    pick.insertAdjacentHTML('beforeend', String(group('My blocks', entries, designs.length)));
    designs.push(...entries);
  }).catch(() => {
    if (pick.isConnected) pick.insertAdjacentHTML('beforeend', '<option disabled>Saved blocks unavailable</option>');
  });
}

export const featureDialog = { open };
