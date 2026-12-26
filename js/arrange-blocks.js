/* Direct cell editing, including library blocks brought in from another file. */

import { blockLibrary } from './block-library.js';
import { blockMath } from './block-math.js';
import { cutPlan } from './cut-plan.js';
import { editCore } from './edit-core.js';
import { gridEdits } from './grid-edits.js';
import { layout } from './layout.js';
import { layoutDialog } from './layout-dialog.js';
import { markup } from './markup.js';
import { mixedGrids } from './mixed-grids.js';
import { sampleQuiltFiles } from './sample-quilt-files.js';
import { squareCubes } from './square-cubes.js';
import { store } from './store.js';

const { html } = markup;
const F = cutPlan.formatInches;
const $ = (id) => document.getElementById(id);
const edits = gridEdits;
const gridsOf = (s) => s.layout.centre.grids.filter(edits.editable);

function open(entry, origin, done) {
  const base = store.state, state = mixedGrids.combine(base) || base;
  const grids = gridsOf(state);
  if (!grids.length || state.locked) return;
  const names = blockMath.blockNames(state.blocks);
  const originPiece = origin && state.pieces.find((p) => p.id === origin.id);
  const start = originPiece?.origin;
  const controls = html`
      <label class="field" ${grids.length < 2 && html`hidden`}><span>Grid</span>
        <select id="arr-grid">${grids.map((g, i) => html`<option value="${i}">${i + 1}. ${names.get(g.block)} · ${g.across} × ${g.down}</option>`)}</select>
      </label>
      <label class="field"><span>Action</span>
        <select id="arr-mode"><option value="swap">Move or swap</option><option value="place">Place or replace</option>
          <option value="fill">Fill empty spaces</option><option value="pair">Two-block checkerboard</option></select>
      </label>
      <label class="field" hidden><span>Block design</span><select id="arr-first"></select></label>
      <label class="field" hidden><span>Alternate design</span><select id="arr-second"></select></label>
      <p id="arr-size" class="hint"></p>
      <p class="hint">Select a space or use the arrow keys and Enter. Each design stays linked.</p>
      <button class="link-btn" id="arr-reset">Reset preview</button>`;
  const { set, view } = layoutDialog.open('Arrange blocks', controls, 'Apply layout', done);
  const mode = $('arr-mode'), gridChoice = $('arr-grid'), first = $('arr-first'), second = $('arr-second');
  const library = [...blockLibrary.samples(sampleQuiltFiles), ...squareCubes.blocks()];
  let grid, options, from, focus, to;
  const definition = (s, id) => s.blocks.find((d) => d.id === id);
  const size = (g) => definition(state, g.block);
  const label = (i) => 'Row ' + (1 + Math.floor(i / grid.across)) + ', column ' + (1 + i % grid.across);
  function draw(next) {
    const g = next.layout.centre.grids.find((x) => x.id === grid.id);
    const { width, height } = next.quilt;
    const buttons = layout.placesInQuilt(next.layout, g, definition(next, g.block)).map((p) => {
      const cell = g.cells[p.index];
      const name = cell.copy ? definition(next, cell.block || g.block).name :
        cell.plain ? 'Plain block' : cell.pieces ? 'Unlinked pieces' : 'Empty';
      const description = label(p.index) + ' · ' + name;
      return html`<button type="button" class="plan-cell" data-cell="${p.index}" aria-label="${description}" title="${description}"
          aria-pressed="${p.index === from || p.index === to}" tabindex="${p.index === focus ? 0 : -1}"
          style="left:${100 * p.left / width}%;top:${100 * p.top / height}%;width:${100 * p.w / width}%;height:${100 * p.h / height}%"></button>`;
    });
    view.innerHTML = layoutDialog.picture(next, buttons);
  }
  function update() {
    const a = options[first.value], b = options[second.value], op = mode.value;
    first.parentElement.hidden = op === 'swap';
    second.parentElement.hidden = op !== 'pair';
    let change, line;
    if (op === 'swap') {
      if (from == null) line = 'Select the first block to move.';
      else if (to == null) line = label(from) + ' selected. Choose its destination.';
      else {
        change = edits.swap(state, grid.id, from, to);
        line = label(from) + ' and ' + label(to).toLowerCase() + ' exchanged.';
      }
    } else if (!a) line = 'Choose a block of the same finished size from the library.';
    else if (op === 'place') {
      if (to == null) line = 'Choose where to place ' + first.selectedOptions[0].text + '.';
      else {
        change = edits.place(state, grid.id, to, a, store.uid);
        line = label(to) + ' will use ' + first.selectedOptions[0].text + '.';
      }
    } else if (op === 'fill') {
      change = edits.fillEmpty(state, grid.id, a, store.uid);
      line = 'Fill empty spaces. Existing blocks stay in place.';
    } else {
      change = edits.checkerboard(state, grid.id, a, b, store.uid);
      line = 'Replace the entire grid with alternating designs.';
    }
    const prepared = change && editCore.prepare(state, change);
    draw(prepared?.ok ? prepared.project : state);
    if (prepared && !prepared.ok) return set(prepared);
    set(change, change?.unchanged ? 'No change yet.' : line);
  }
  function reset() { from = to = null; update(); }
  function choose() {
    grid = grids[gridChoice.selectedIndex];
    const d = size(grid), matches = (b) => mixedGrids.sameSize(d, b);
    const dims = F(d.width) + ' × ' + F(d.height);
    $('arr-size').textContent = dims + ' finished blocks · ' + grid.across + ' across × ' + grid.down + ' down' +
      (state !== base ? '. Applying joins the touching blocks into one grid.' : '');
    options = [];
    function group(label, list) {
      return list.length ? html`<optgroup label="${label}">${list.map((item) => {
        const index = options.push(item.clipboard ? item : item.id) - 1;
        return html`<option value="${index}">${item.clipboard ? item.name : names.get(item.id)}</option>`;
      })}</optgroup>` : '';
    }
    first.innerHTML = html`${group('Selected block', entry ? [entry] : [])}
        ${group('In this quilt', state.blocks.filter(matches))}${group('Sample blocks', library.filter(matches))}`;
    second.innerHTML = first.innerHTML;
    if (options.length > 1) second.selectedIndex = 1;
    focus = start?.node === grid.id && start.cell != null ? start.cell : 0;
    layoutDialog.arrows(view, grid.across);
    reset();
  }
  gridChoice.selectedIndex = Math.max(0, grids.findIndex((g) => entry ? mixedGrids.sameSize(size(g), entry) : g.id === start?.node));
  mode.value = entry ? 'place' : 'swap';
  gridChoice.onchange = choose;
  mode.onchange = first.onchange = second.onchange = $('arr-reset').onclick = reset;
  view.onclick = (e) => {
    const cell = e.target.closest('[data-cell]');
    if (!cell) return;
    focus = Number(cell.dataset.cell);
    if (mode.value === 'swap') {
      if (from == null || to != null) { from = focus; to = null; }
      else if (focus === from) from = null;
      else to = focus;
    } else if (mode.value === 'place') to = focus;
    update();
    view.querySelector('[data-cell="' + focus + '"]')?.focus({ preventScroll: true });
  };
  choose();
}

export const arrangeBlocks = { open, gridsOf };
