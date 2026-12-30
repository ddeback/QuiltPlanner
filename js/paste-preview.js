/* Cross-quilt placement. Display the candidate tree and commit that very
 * change on Paste. No temporary writes, including while editing the offsets. */

import { blockLayouts } from './block-layouts.js';
import { cutPlan } from './cut-plan.js';
import { editCore } from './edit-core.js';
import { geo } from './geometry.js';
import { layout } from './layout.js';
import { markup } from './markup.js';
import { quiltChecks } from './quilt-checks.js';
import { quiltEdits } from './quilt-edits.js';
import { store } from './store.js';

function picture(svg, view, added) {
  const { width, height } = view.quilt, pad = Math.max(width, height) / 24;
  svg.setAttribute('viewBox', [-pad, -pad, width + pad * 2, height + pad * 2].join(' '));
  // Show placement only. No image assets are opened or registered by a preview.
  const paths = [[], []];
  for (const { piece, points } of quiltChecks.readable(view))
    paths[added.has(piece.id) ? 1 : 0].push(geo.polygonPath(points));
  const { html } = markup;
  svg.innerHTML = html`<rect width="${width}" height="${height}" fill="white" stroke="#99938c" vector-effect="non-scaling-stroke"/>
      ${paths.map((list, i) => html`<g fill="${i ? '#ad444a' : '#d8d3ca'}" stroke="${i ? '#64232b' : '#99938c'}">
        ${list.map((d) => html`<path d="${d}" stroke-width="0.7" vector-effect="non-scaling-stroke"/>`)}
      </g>`)}`;
}

let dispose = null;

function open(clipboard, apply, entry = null) {
  // A dialog queues its close event. Escape followed immediately by Paste
  // can reopen it before that event arrives. Retire the old proposal now.
  if (dispose) dispose();
  const $ = (id) => document.getElementById(id);
  const dialog = $('paste-dialog'), left = $('paste-left'), top = $('paste-top'), submit = $('paste-apply');
  const svg = $('paste-picture'), size = $('paste-size'), warning = $('paste-warning');
  const state = store.state, centre = state.layout.centre;
  const count = editCore.countText, inches = cutPlan.formatInches;
  const spot = entry && blockLayouts.nextSpace(state, entry.width, entry.height);
  dialog.querySelector('[data-place=space]').hidden = !spot;
  $('paste-title').textContent = entry ? 'Place in quilt' : 'Paste into quilt';
  submit.textContent = entry ? 'Add to quilt' : 'Paste';
  let candidate = null;
  const names = entry ? [entry.name] : clipboard.blocks.map((b) => b.name);
  $('paste-summary').textContent = (names.length ? names.join(', ') + ' · ' : '') + count(clipboard.pieces.length, 'piece');

  function draw() {
    const corner = [left, top].map((input) => cutPlan.readNumber(input.value));
    const plan = corner.every((v) => v !== null && v >= 0 && v <= editCore.CANVAS_SIDE.max)
      ? quiltEdits.paste(state, clipboard, { corner }, store.uid)
      : { ok: false, message: 'Enter each distance in inches, starting at zero.' };
    const prepared = editCore.prepare(state, plan);
    candidate = prepared.ok ? plan : null;
    submit.disabled = !candidate;
    if (!candidate) {
      svg.replaceChildren();
      size.textContent = '';
      warning.textContent = prepared.message;
      return;
    }
    const view = layout.placedGeometry(prepared.project).view();
    const added = new Set(plan.added), hits = quiltChecks.overlapWith(view, (p) => added.has(p.id));
    picture(svg, view, added);
    const facts = ['Quilt ' + inches(view.quilt.width) + ' × ' + inches(view.quilt.height)];
    const grids = view.layout.centre.grids.length - centre.grids.length;
    if (grids) facts.push(count(grids, 'linked block'));
    if (plan.fabrics.length) facts.push(count(plan.fabrics.length, 'new fabric'));
    if (plan.shapes.length) facts.push(count(plan.shapes.length, 'new shape'));
    size.textContent = facts.join(' · ');
    const notes = [];
    if (hits.pieceIds.length) notes.push('This placement overlaps ' + count(hits.pieceIds.length, 'existing piece') + '. Move it or paste as an overlay.');
    if (hits.unreadableIds.length) notes.push('Some outlines could not be checked for overlap.');
    warning.textContent = notes.join(' ');
  }

  function place(where) {
    left.value = where === 'space' ? spot[0] : where === 'right' ? centre.width : 0;
    top.value = where === 'space' ? spot[1] : where === 'below' ? centre.height : 0;
    draw();
  }

  const listeners = new AbortController(), options = { signal: listeners.signal };
  for (const input of [left, top]) input.addEventListener('input', draw, options);
  for (const button of dialog.querySelectorAll('[data-place]'))
    button.addEventListener('click', () => place(button.dataset.place), options);
  // A different edit invalidates the proposed tree, even if the selection is unchanged.
  const stop = store.onDesignChange(() => dialog.close());
  dispose = () => {
    listeners.abort();
    stop();
    svg.replaceChildren();
    dispose = null;
  };
  dialog.addEventListener('close', () => {
    if (!dialog.open) dispose();
  }, options);
  submit.addEventListener('click', () => {
    if (!dialog.open || !candidate) return;
    dialog.close();
    apply(candidate);
  }, options);
  place(spot ? 'space' : state.pieces.length ? 'right' : 'start');
  dialog.showModal();
}

export const pastePreview = { open };
