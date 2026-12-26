/* Show the units inside each readable linked block once. Fabric letters and
 * sewing methods come from this cutting guide, including its loose triangles. */

import { blockDraft } from './block-draft.js';
import { blockMath } from './block-math.js';
import { cutPlan } from './cut-plan.js';
import { geo } from './geometry.js';
import { guideFields } from './guide-fields.js';
import { markup } from './markup.js';
import { measurements } from './measurements.js';
import { productionCuts } from './production-cuts.js';

const { html } = markup;
const { formatTarget: F } = cutPlan;
const { plural, fabricWords } = guideFields;
const side = 48;
const shapes = Object.fromEntries(['square', 'hst', 'qst'].map((type) =>
  [type, { points: geo.buildShape(type, { size: side }) }]));

// The same poses draw the draft and the final row. The letters stay upright
// and identify prints and similar colours even on a black-and-white copy.
function diagram(cells, palette) {
  const labels = [];
  const units = cells.map((cell, i) => {
    const patches = blockDraft.patches(cell);
    const words = patches.slice(0, 2).map((p) => {
      const corner = ['upper left', 'upper right', 'lower right', 'lower left'][p.rotation / 90];
      const position = p.type === 'hst' ? ' at ' + corner : p.type === 'qst'
        ? (p.rotation % 180 ? ' on both sides' : ' at top and bottom') : '';
      return palette.get(p.fabricId).letter + position;
    });
    labels.push(words.join(', '));
    return patches.map((patch) => {
      const fabric = palette.get(patch.fabricId);
      const piece = { x: (i + patch.x) * side, y: patch.y * side, rotation: patch.rotation };
      const points = geo.pieceWorldPoints(piece, shapes[patch.type]);
      const centre = (k) => Math.round(points.reduce((sum, p) => sum + p[k], 0) / points.length);
      const font = fabric.letter.length > 1 ? 9 : patch.type === 'qst' ? 13 : 16;
      return html`<path fill="${fabric.color}" d="${geo.polygonPath(points)}"/>
          <text x="${centre(0)}" y="${centre(1)}" font-size="${font}">${fabric.letter}</text>`;
    });
  });
  return html`<svg class="as-unit-strip" viewBox="0 0 ${cells.length * side} ${side}" role="img"
      aria-label="${labels.join(' · ')}">${units}</svg>`;
}

function instructions(draft, recipes, seam) {
  const { cells, size, across } = draft;
  const count = (type) => cells.filter((c) => c.type === type).length;
  const squares = count('square'), halves = count('hst'), quarters = count('qst');
  const units = [squares && plural(squares, 'square'), halves && plural(halves, 'half-square triangle unit'),
    quarters && plural(quarters, 'hourglass', 'hourglasses')].filter(Boolean);
  const hst = recipes.find((r) => r.sewn?.set === 'triangleSquares');
  const qst = recipes.find((r) => r.sewn?.set === 'hourglasses');
  const way = hst && cutPlan.sewingOptions('triangleSquares').find((o) => o.value === hst.sewn.way);
  const batches = [way && 'half-square triangles ' + way.label.toLowerCase(), qst && 'hourglasses two at a time'].filter(Boolean);
  const pieced = hst || qst;
  const raw = pieced ? pieced.sewn.trimTo[0] : measurements.unfinished(size / across, seam);
  const check = pieced?.sewn.trimmed ? 'Trim each unit to' : 'Check each unit measures';
  return html`<p>For each block, set aside ${guideFields.andList(units)}.
      ${batches.length > 0 && html`Follow <strong>Sew first</strong> to make ${guideFields.andList(batches)}.`}
      ${recipes.some((r) => r.diagonal === 'once') && 'Join pairs of loose half-square triangles along their long edges.'}
      ${recipes.some((r) => r.diagonal === 'twice') && 'For each hourglass cut from squares, sew two pairs of quarter-square triangles along their short edges. Join the halves, matching the centre seams.'}</p>
      <p>${halves || quarters ? html`Press the pieced units flat. ${check} <strong>${F(raw)} square</strong>.
        ${halves > 0 && 'Align the ruler’s 45° line with the diagonal of each triangle square.'}
        ${quarters > 0 && html`Keep the hourglass seams crossing ${F(raw / 2)} from each edge.`}`
      : html`Check each square at ${F(raw)} before joining.`}
        Lay out each row from left to right. Sew the units right sides together.</p>`;
}

function blockHtml(block, palette, seam) {
  const { name, count, draft, recipes, mirrored } = block;
  const { across, size, cells } = draft;
  const used = new Set(cells.flatMap((c) => [c.primary, c.secondary]));
  const fabrics = [...palette.values()].filter((f) => used.has(f.fabricId));
  const rows = Array.from({ length: across }, (_, i) => {
    const row = cells.slice(i * across, (i + 1) * across);
    return html`<li><span><strong>Row ${i + 1}</strong><br>Press ${i % 2 ? 'left ←' : 'right →'}</span>
        ${diagram(row, palette)}</li>`;
  });
  return html`<section class="as-unit-plan">
      <h3>Piece ${name} · ${plural(count, 'block')}</h3>
      ${instructions(draft, recipes, seam)}
      ${mirrored && html`<p>For mirrored copies, reflect the entire chart, including each diagonal, as shown in the quilt rows. Turn the block after piecing.</p>`}
      <p>${fabrics.map(fabricWords).join(' · ')}</p>
      <ol class="as-unit-rows${across > 6 && ' as-unit-wide'}" style="--units:${across}">${rows}</ol>
      <p>Check each row at ${F(measurements.unfinished(size, seam))} × ${F(measurements.unfinished(size / across, seam))} unfinished.
        Nest the opposing seams, pin and sew the rows from top to bottom. Press the row seams open.
        Check for <strong>${F(measurements.unfinished(size, seam))} square unfinished</strong>.</p>
    </section>`;
}

function plans(state, guide, seam) {
  const names = blockMath.blockNames(state.blocks);
  const blocks = new Map();
  for (const grid of state.layout.centre.grids) for (const cell of grid.cells) {
    if (!cell.copy) continue;
    const id = cell.block || grid.block;
    if (!blocks.has(id)) blocks.set(id, { name: names.get(id), count: 0, ids: Object.values(cell.ids), mirrored: false });
    const block = blocks.get(id);
    block.count++;
    if (cell.copy.flipX !== cell.copy.flipY) block.mirrored = true;
  }
  for (const definition of state.blocks) {
    const block = blocks.get(definition.id);
    if (!block) continue;
    const draft = blockDraft.read(definition, state.shapes);
    if (!draft || draft.across < 2) blocks.delete(definition.id);
    else block.draft = draft;
  }
  if (!blocks.size) return '';
  const fabrics = new Map(state.fabrics.map((f) => [f.id, f]));
  const key = guide?.fabrics || state.fabrics.map(({ id, name }, i) =>
    ({ fabricId: id, name, letter: guideFields.letterFor(i) }));
  const palette = new Map(key.map((f) => [f.fabricId, { ...f, color: fabrics.get(f.fabricId)?.color || '#ded8cc' }]));
  const rows = guide ? guide.fabrics.flatMap((f) => f.rows)
    : productionCuts.analyze(state).cut.rows;
  const recipes = new Map();
  for (const row of rows) for (const id of row.pieceIds) recipes.set(id, row.recipe);
  return [...blocks.values()].map((block) => {
    const used = block.ids.map((id) => recipes.get(id));
    if (used.some((r) => !r) || block.draft.cells.some((c) =>
      !palette.has(c.primary) || (c.secondary && !palette.has(c.secondary)))) return '';
    return blockHtml({ ...block, recipes: used }, palette, seam);
  });
}

export const draftAssembly = { html: plans };
