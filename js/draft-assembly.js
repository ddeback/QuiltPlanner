/* Show the units inside each readable linked block once. Fabric letters and
 * sewing methods come from this cutting guide, including its loose triangles. */

import { blockMath } from './block-math.js';
import { cutPlan } from './cut-plan.js';
import { draftUnits } from './draft-units.js';
import { geo } from './geometry.js';
import { cellOf } from './grid-cells.js';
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
    const patches = draftUnits.patches(cell);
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

// A uniform square quilt may be sewn at the listed cuts. Other blocks
// need each unit's finished or pressed measurement to support the target.
// Keep the row chart when a snapped cut cannot verify that measurement.
function checkpoints({ size, across }, recipes, seam, asCut) {
  if (asCut) {
    const unit = asCut.cutW;
    return { unit, block: measurements.unfinished(measurements.finished(unit, seam) * across, seam) };
  }
  const side = size / across, unit = measurements.unfinished(side, seam);
  const agrees = (r) => r.finished?.length === 1 && measurements.sameSide(r.finished[0], side) &&
    (r.sewn?.trimTo ?? r.trimTo ?? []).every((length) => measurements.sameSide(length, unit));
  return recipes.every(agrees) ? { unit, block: measurements.unfinished(size, seam) } : null;
}

function instructions({ cells }, recipes, sizes) {
  const count = (type) => cells.filter((c) => c.type === type).length;
  const squares = count('square'), halves = count('hst'), quarters = count('qst');
  const units = [squares && plural(squares, 'square'), halves && plural(halves, 'half-square triangle unit'),
    quarters && plural(quarters, 'hourglass', 'hourglasses')].filter(Boolean);
  const hst = recipes.find((r) => r.sewn?.set === 'triangleSquares');
  const qst = recipes.find((r) => r.sewn?.set === 'hourglasses');
  const way = hst && cutPlan.sewingOptions('triangleSquares').find((o) => o.value === hst.sewn.way);
  const batches = [way && 'half-square triangles ' + way.label.toLowerCase(), qst && 'hourglasses two at a time'].filter(Boolean);
  const raw = sizes?.unit;
  const check = recipes.some((r) => r.sewn?.trimmed || r.trim) ? 'Trim each unit to' : 'Check each unit measures';
  return html`<p>For each block, set aside ${guideFields.andList(units)}.
      ${batches.length > 0 && html`Follow <strong>Sew first</strong> to make ${guideFields.andList(batches)}.`}
      ${recipes.some((r) => r.diagonal === 'once') && 'Join pairs of loose half-square triangles along their long edges.'}
      ${recipes.some((r) => r.diagonal === 'twice') && 'For each hourglass cut from squares, sew two pairs of quarter-square triangles along their short edges. Join the halves, matching the centre seams.'}</p>
      <p>${!sizes ? 'Make a test block and check the unit sizes against the cutting list before joining.' :
        halves || quarters ? html`Press the pieced units flat. ${check} <strong>${F(raw)} square</strong>.
        ${halves > 0 && 'Align the ruler’s 45° line with the diagonal of each triangle square.'}
        ${quarters > 0 && html`Keep the hourglass seams crossing ${F(raw / 2)} from each edge.`}`
      : html`Check each square at ${F(raw)} before joining.`}
        Lay out each row from left to right. Sew the units right sides together.</p>`;
}

// A saved turn can belong to the core alone. Apply it before the first
// strip and keep the placement of the finished block a separate step.
function poseWords(pose) {
  if (!pose) return '';
  const { rotation, flipX, flipY } = pose;
  const turn = (rotation + (flipX === -1 && flipY === -1 ? 180 : 0)) % 360;
  const mirror = flipX === flipY ? '' : flipX === -1 ? 'left to right' : 'top to bottom';
  return [
    mirror && 'Mirror this chart from ' + mirror + ' before piecing.',
    turn && 'Turn the inner block ' + turn + '° clockwise before adding the frame strips.',
  ].filter(Boolean).join(' ');
}

function blockHtml(block, palette) {
  const { name, count, draft, recipes, mirrored, sizes } = block;
  const { across, cells } = draft;
  const used = new Set(cells.flatMap((c) => [c.primary, c.secondary]));
  const fabrics = [...palette.values()].filter((f) => used.has(f.fabricId));
  const rows = Array.from({ length: across }, (_, i) => {
    const row = cells.slice(i * across, (i + 1) * across);
    return html`<li><span><strong>Row ${i + 1}</strong><br>Press ${i % 2 ? 'left ←' : 'right →'}</span>
        ${diagram(row, palette)}</li>`;
  });
  return html`<section class="as-unit-plan">
      <h3>Piece ${name} · ${plural(count, block.core ? 'inner block' : 'block')}</h3>
      ${instructions(draft, recipes, sizes)}
      ${block.pose && html`<p>${block.pose}</p>`}
      ${mirrored && html`<p>For mirrored copies, reflect the entire chart, including each diagonal, as shown in the quilt rows. Turn the block after piecing.</p>`}
      <p>${fabrics.map(fabricWords).join(' · ')}</p>
      <ol class="as-unit-rows${across > 6 && ' as-unit-wide'}" style="--units:${across}">${rows}</ol>
      <p>${sizes && html`Check each row at ${F(sizes.block)} × ${F(sizes.unit)} unfinished.`}
        Nest the opposing seams, pin and sew the rows from top to bottom. Press the row seams open.
        ${sizes && html`Check for <strong>${F(sizes.block)} square unfinished</strong>.`}</p>
    </section>`;
}

function placements(state) {
  const copies = new Map();
  for (const grid of state.layout.centre.grids) for (const raw of grid.cells) {
    const cell = cellOf(raw);
    if (cell?.kind !== 'linked') continue;
    if (!copies.has(cell.block)) copies.set(cell.block, []);
    copies.get(cell.block).push(cell);
  }
  return copies;
}

function plans(state, guide, seam) {
  const names = blockMath.blockNames(state.blocks);
  const definitions = new Map(state.blocks.map(b => [b.id, b]));
  const blocks = [];
  for (const [id, copies] of placements(state)) {
    const definition = definitions.get(id), core = definition?.construction?.core;
    const inner = core ? blockMath.frameOf(definition, state.shapes)?.core : definition;
    const decoded = draftUnits.decode(inner, state.shapes);
    if (!decoded || decoded.draft.across < 2) continue;
    blocks.push({
      name: names.get(id), count: copies.length, core, pose: poseWords(core), draft: decoded.draft,
      mirrored: copies.some(({ copy }) => copy.flipX !== copy.flipY),
      pieceIds: decoded.ordered.map(part => copies[0].ids[part.id]),
    });
  }
  if (!blocks.length) return '';
  const fabrics = new Map(state.fabrics.map((f) => [f.id, f]));
  const key = guide?.fabrics || state.fabrics.map(({ id, name }, i) =>
    ({ fabricId: id, name, letter: guideFields.letterFor(i) }));
  const palette = new Map(key.map((f) => [f.fabricId, { ...f, color: fabrics.get(f.fabricId)?.color || '#ded8cc' }]));
  const result = guide || productionCuts.analyze(state);
  const rows = guide ? guide.fabrics.flatMap((f) => f.rows) : result.cut.rows;
  const recipes = new Map();
  for (const row of rows) for (const id of row.pieceIds) recipes.set(id, row.recipe);
  return blocks.map((block) => {
    const used = block.pieceIds.map((id) => recipes.get(id));
    if (used.some((r) => !r) || block.draft.cells.some((c) =>
      !palette.has(c.primary) || (c.secondary && !palette.has(c.secondary)))) return '';
    const sizes = checkpoints(block.draft, used, seam, result.asCut);
    return blockHtml({ ...block, recipes: used, sizes }, palette);
  });
}

export const draftAssembly = { html: plans, poseWords, placements };
