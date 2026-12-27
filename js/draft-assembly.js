/* Share a chart when the cuts and print directions agree. Fabric letters and
 * sewing methods come from this cutting guide, including its loose triangles. */

import { assemblyPlan } from './assembly-plan.js';
import { blockMath } from './block-math.js';
import { cutAllocation } from './cut-allocation.js';
import { cutPlan } from './cut-plan.js';
import { draftUnits } from './draft-units.js';
import { geo } from './geometry.js';
import { cellOf } from './grid-cells.js';
import { guideFields } from './guide-fields.js';
import { markup } from './markup.js';
import { measurements } from './measurements.js';
import { production } from './production.js';

const { html } = markup;
const { formatTarget: F } = cutPlan;
const { plural, fabricWords } = guideFields;
const side = 48;
const shapes = Object.fromEntries(['square', 'hst', 'qst'].map((type) =>
  [type, { points: geo.buildShape(type, { size: side }) }]));

// Keep the symbols short enough for the smallest quarter triangles. Number
// each distinct cut and direction in sewing order, independent of draw order.
function chartKey(cells, units, labels) {
  const key = new Map();
  const marked = cells.map((cell, i) => {
    const marks = units[i].partIds.map(id => {
      const { text } = labels.get(id);
      if (!key.has(text)) key.set(text, String(key.size + 1));
      return { text, symbol: key.get(text) };
    });
    return { ...cell, marks };
  });
  return { cells: marked, legend: Array.from(key, ([text, mark]) => mark + ' = ' + text).join(' · ') };
}

// Opposite quarters can share a fabric but need different print angles.
function position({ type, rotation }, marked) {
  if (type === 'hst') return ' at ' + ['upper left', 'upper right', 'lower right', 'lower left'][rotation / 90];
  if (type !== 'qst') return '';
  if (marked) return ' at ' + ['top', 'right', 'bottom', 'left'][rotation / 90];
  return rotation % 180 ? ' on both sides' : ' at top and bottom';
}

function diagram(cells, palette) {
  const labels = [];
  const units = cells.map((cell, i) => {
    const patches = draftUnits.patches(cell);
    const words = (cell.marks ? patches : patches.slice(0, 2)).map((p, j) =>
      (cell.marks?.[j].text || palette.get(p.fabricId).letter) + position(p, cell.marks));
    labels.push(words.join(', '));
    return patches.map((patch, j) => {
      const fabric = palette.get(patch.fabricId);
      const symbol = cell.marks?.[j].symbol || fabric.letter;
      const piece = { x: (i + patch.x) * side, y: patch.y * side, rotation: patch.rotation };
      const points = geo.pieceWorldPoints(piece, shapes[patch.type]);
      const centre = (k) => Math.round(points.reduce((sum, p) => sum + p[k], 0) / points.length);
      const font = symbol.length > 1 ? 9 : patch.type === 'qst' ? 13 : 16;
      return html`<path fill="${fabric.color}" d="${geo.polygonPath(points)}"/>
          <text x="${centre(0)}" y="${centre(1)}" font-size="${font}">${symbol}</text>`;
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
  const { across } = draft;
  const { cells, legend } = block.labels ? chartKey(draft.cells, block.construction.units, block.labels) : draft;
  const used = new Set(cells.flatMap((c) => [c.primary, c.secondary]));
  const fabrics = [...palette.values()].filter((f) => used.has(f.fabricId));
  const rows = Array.from({ length: across }, (_, i) => {
    const row = cells.slice(i * across, (i + 1) * across);
    return html`<li><span><strong>Row ${i + 1}</strong><br>Press ${i % 2 ? 'left ←' : 'right →'}</span>
        ${diagram(row, palette)}</li>`;
  });
  return html`<section class="as-unit-plan">
      <h3>Piece ${name} · ${plural(count, block.core ? 'inner block' : 'block')}</h3>
      ${legend && html`<p>Use these cuts for copies marked ${[...block.poses].join(' or ')}.</p>`}
      ${instructions(draft, recipes, sizes)}
      ${block.pose && html`<p>${block.pose}</p>`}
      ${mirrored && html`<p>For mirrored copies, reflect the entire chart, including each diagonal, as shown in the quilt rows. Turn the block after piecing.</p>`}
      <p>${fabrics.map(fabricWords).join(' · ')}</p>
      ${legend && html`<p>Match each number to its cutting list reference before piecing.
        Print angles run clockwise from upright in the completed quilt.<br>${legend}</p>`}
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

// A marked print and its cutting template can differ between two mirrored
// copies. Report its final direction in quilt axes, after any frame or turn.
function charts(core, cells, placed, cuts, centreMeasure, pose) {
  const groups = new Map();
  for (const { ids, copy } of cells) {
    const labels = new Map();
    for (const part of core.parts) {
      const id = ids[part.id], cut = cuts.get(id), patch = placed.get(id);
      if (!cut?.ref || cut.tooBig || !patch?.fabric || patch.fabric.id !== part.fabricId) return null;
      const { ref, print } = cutAllocation.placement(patch.piece, patch.fabric, cut);
      const text = print == null ? ref : ref + ' (print ' + print + '°)';
      labels.set(part.id, { text, sewn: cut.sewn });
    }
    const { turn, mirror } = assemblyPlan.pose({ copy, ids }, id => placed.get(id)?.fabric);
    const turned = Math.round((turn + (pose?.rotation || 0)) / 90) % 2;
    const measure = (w, h) => centreMeasure(w, h, turned);
    const size = measure(core.width, core.height);
    const key = [F(size.unfinishedWidth), F(size.unfinishedHeight), ...[...labels.values()].map(l => l.text)].join('|');
    const label = assemblyPlan.poseText({ mirror, turn });
    if (!groups.has(key)) groups.set(key, { ids, labels, measure, count: 0, poses: new Set(), mirrored: false });
    const group = groups.get(key);
    group.count++;
    group.poses.add(label || 'upright');
    if (mirror) group.mirrored = true;
  }
  return [...groups.values()];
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
    blocks.push({ name: names.get(id), copies, core, inner, ...decoded });
  }
  if (!blocks.length) return '';
  guide ||= production.build(state);
  const fabrics = guideFields.fabricsById(state);
  const palette = new Map(guide.fabrics.map((f) => [f.fabricId, { ...f, color: fabrics.get(f.fabricId)?.color || '#ded8cc' }]));
  const recipes = new Map();
  for (const f of guide.fabrics) for (const row of f.rows) for (const id of row.pieceIds) recipes.set(id, row.recipe);
  let placed, cuts;
  return blocks.map(({ name, copies, core, inner, draft, ordered, construction }) => {
    const directional = ordered.some(part => fabrics.get(part.fabricId)?.directional);
    if (directional && !placed) {
      placed = guideFields.placedPieces(state);
      cuts = cutAllocation.cutsForPieces(guide.fabrics, placed);
    }
    const groups = directional
      ? charts(inner, copies, placed, cuts, assemblyPlan.centreMeasure(state.layout.centre, guide.sewnSize, seam), core)
      : [{ ids: copies[0].ids, count: copies.length, mirrored: copies.some(({ copy }) => copy.flipX !== copy.flipY) }];
    if (!groups) return html`<p class="as-note">Check missing or oversized cuts for ${name} before piecing.
        The cutting list cannot supply every unit in the row plan.</p>`;
    return groups.map(group => {
      const used = ordered.map(part => recipes.get(group.ids[part.id]));
      if (used.some(r => !r) || ordered.some(part => !palette.has(part.fabricId))) return '';
      const sizes = checkpoints(draft, used, seam, guide.asCut);
      return blockHtml({ name, core, pose: poseWords(core), draft, construction, recipes: used, sizes, ...group }, palette);
    });
  });
}

export const draftAssembly = { html: plans, poseWords, placements, charts };
