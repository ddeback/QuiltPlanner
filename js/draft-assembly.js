/* Share a chart when the cuts and print directions agree. Fabric letters and
 * sewing methods come from this cutting guide, including its loose triangles. */

import { assemblyPlan } from './assembly-plan.js';
import { blockMath } from './block-math.js';
import { compoundAssembly } from './compound-assembly.js';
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

// A fabric letter alone can identify a plain draft unit. Use individual
// references for distinct cuts of the same shape and for asymmetric quarters.
function needsKey(groups, labels) {
  const references = new Map();
  for (const group of groups) {
    for (const [i, { part, type }] of group.entries()) {
      const key = type + ':' + part.fabricId;
      const { text } = labels.get(part.id);
      if (references.has(key) && references.get(key) !== text) return true;
      if (i >= 2 && labels.get(group[i - 2].part.id).text !== text) return true;
      references.set(key, text);
    }
  }
  return false;
}

// Keep symbols short enough for the smallest quarter triangles. Number
// each distinct cut and direction in sewing order, independent of draw order.
function chartKey(groups, labels, marked) {
  const key = new Map();
  const cells = groups.map(patches => {
    const marks = marked ? patches.map(({ part }) => {
      const { text } = labels.get(part.id);
      if (!key.has(text)) key.set(text, String(key.size + 1));
      return { text, symbol: key.get(text) };
    }) : null;
    // A loose unit can contain ruler cuts, templates or both. Only a
    // physical assignment to Sew first replaces the recorded patch joins.
    const loose = patches.every(({ part }) => !labels.get(part.id).sewn);
    return { type: patches[0].type, patches, marks, loose };
  });
  return { cells, legend: Array.from(key, ([text, mark]) => mark + ' = ' + text).join(' · ') };
}

// Opposite quarters can share a fabric but need different print angles.
function position({ type, rotation }, marked) {
  if (type === 'hst') return ' at ' + ['upper left', 'upper right', 'lower right', 'lower left'][rotation / 90];
  if (type !== 'qst') return '';
  if (marked) return ' at ' + ['top', 'right', 'bottom', 'left'][rotation / 90];
  return rotation % 180 ? ' on both sides' : ' at top and bottom';
}

function diagram(cells, palette, shapes, scale, row) {
  const labels = [];
  const units = cells.map(({ patches, marks }) => {
    const words = (marks ? patches : patches.slice(0, 2)).map((p, j) =>
      (marks?.[j].text || palette.get(p.part.fabricId).letter) + position(p, marks));
    labels.push(words.join(', '));
    return patches.map(({ part, type }, j) => {
      const fabric = palette.get(part.fabricId);
      const symbol = marks?.[j].symbol || fabric.letter;
      const points = geo.pieceWorldPoints(part, shapes.get(part.shapeId))
        .map(([x, y]) => [x * scale, y * scale - row * side]);
      const centre = (k) => Math.round(points.reduce((sum, p) => sum + p[k], 0) / points.length);
      const font = symbol.length > 1 ? 9 : type === 'qst' ? 13 : 16;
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
function checkpoints({ size, across }, recipes, seam, { asCut, status }) {
  if (asCut) {
    const unit = asCut.cutW;
    return { unit, block: measurements.unfinished(measurements.finished(unit, seam) * across, seam) };
  }
  const side = size / across, unit = measurements.unfinished(side, seam);
  const agrees = (r) => {
    // A template's finished box is in the print's axes. Use the recorded
    // unit side only when the sewn-size check verified its sewing lines.
    if (r.kind === 'template') return status === 'verified';
    return r.finished?.length === 1 && measurements.sameSide(r.finished[0], side) &&
      (r.sewn?.trimTo ?? r.trimTo ?? []).every((length) => measurements.sameSide(length, unit));
  };
  return recipes.every(agrees) ? { unit, block: measurements.unfinished(size, seam) } : null;
}

function instructions({ cells }, recipes, sizes) {
  const count = (type) => cells.filter((c) => c.type === type).length;
  const loose = (type) => cells.some(c => c.type === type && c.loose);
  const squares = count('square'), halves = count('hst'), quarters = count('qst');
  const units = [squares && plural(squares, 'square'), halves && plural(halves, 'half-square triangle unit'),
    quarters && plural(quarters, 'hourglass', 'hourglasses')].filter(Boolean);
  const hst = recipes.find((r) => r.sewn?.set === 'triangleSquares');
  const qst = recipes.some((r) => ['hourglasses', 'threeFabricHourglasses'].includes(r.sewn?.set));
  const way = hst && cutPlan.sewingOptions('triangleSquares').find((o) => o.value === hst.sewn.way);
  const batches = [way && 'half-square triangles ' + way.label.toLowerCase(), qst && 'hourglasses two at a time'].filter(Boolean);
  const raw = sizes?.unit;
  const check = recipes.some((r) => r.sewn?.trimmed || r.trim) ? 'Trim each unit to' : 'Check each unit measures';
  return html`<p>For each block, set aside ${guideFields.andList(units)}.
      ${batches.length > 0 && html`Follow <strong>Sew first</strong> to make ${guideFields.andList(batches)}.`}
      ${loose('hst') && 'Join pairs of loose half-square triangles along their long edges.'}
      ${loose('qst') && 'For each loose hourglass, sew two pairs of quarter-square triangles along their short edges. Join the halves, matching the centre seams.'}</p>
      <p>${!sizes ? 'Make a test block and check the unit sizes against the cutting list before joining.' :
        halves || quarters ? html`Press the pieced units flat. ${check} <strong>${F(raw)} square</strong>.
        ${halves > 0 && 'Align the ruler’s 45° line with the diagonal of each triangle square.'}
        ${quarters > 0 && html`Keep the hourglass seams crossing ${F(raw / 2)} from each edge.`}`
      : html`Check each square at ${F(raw)} before joining.`}
        Lay out each row from left to right. Sew the units right sides together.</p>`;
}

// Move the placement mirror ahead of the saved core turn. A quarter turn
// swaps its axes. Combine with the saved flips before describing the chart,
// leaving the final placement turn on the completed block in the quilt rows.
function chartPose(cell, core, fabricAt) {
  const placement = assemblyPlan.pose(cell, fabricAt);
  const { rotation = 0, flipX = 1, flipY = 1 } = core || {};
  // A non-directional double mirror already became a placement half turn.
  const x = placement.mirror ? cell.copy.flipX : 1;
  const y = placement.mirror ? cell.copy.flipY : 1;
  const copy = { rotation, flipX: flipX * (rotation % 180 ? y : x), flipY: flipY * (rotation % 180 ? x : y) };
  const chart = assemblyPlan.pose({ copy, ids: cell.ids }, fabricAt);
  // A second pair of flips can also collapse to an inner half turn.
  if (chart.mirror) Object.assign(chart, { flipX: copy.flipX, flipY: copy.flipY });
  return { placement, chart };
}

function poseWords({ mirror, turn }, placement, rows) {
  const axis = mirror === 'both axes' ? 'left to right and top to bottom' : mirror;
  const instruction = rows ? 'This chart is already mirrored from ' + axis + '. Follow the rows and diagonals as shown.' :
    'Mirror this chart from ' + axis + ' before piecing, including each diagonal.';
  return [
    axis ? instruction : placement.mirror && 'Piece this chart as drawn.',
    turn && 'Turn the inner block ' + turn + '° clockwise before adding the frame strips.',
    placement.mirror && !(axis && rows) && 'These steps include the mirror marked in the layout. Do not mirror the pieced block again.',
  ].filter(Boolean).join(' ');
}

function blockHtml(block, palette, shapes) {
  const { name, count, draft, recipes, sizes, legend, directional } = block;
  const { across, cells, size } = draft;
  const used = new Set(cells.flatMap(c => c.patches.map(p => p.part.fabricId)));
  const fabrics = [...palette.values()].filter((f) => used.has(f.fabricId));
  const rows = Array.from({ length: across }, (_, i) => {
    const row = cells.slice(i * across, (i + 1) * across);
    return html`<li><span><strong>Row ${i + 1}</strong><br>Press ${i % 2 ? 'left ←' : 'right →'}</span>
        ${diagram(row, palette, shapes, side * across / size, i)}</li>`;
  });
  return html`<section class="as-unit-plan">
      <h3>Piece ${name} · ${plural(count, block.framed ? 'inner block' : 'block')}</h3>
      ${block.multiple && html`<p>Use this chart for copies marked ${[...block.poses].join(' or ')}.</p>`}
      ${block.pose && html`<p>${block.pose}</p>`}
      ${block.oversized ? html`<p class="as-note">Use this chart for placement only.
        Resolve the oversized cuts for ${name} in the cutting list before piecing.</p>` : instructions(draft, recipes, sizes)}
      <p>${fabrics.map(fabricWords).join(' · ')}</p>
      ${legend && html`<p>Match each number to its cutting list reference before piecing.
        ${directional && 'Print angles run clockwise from upright in the completed quilt.'}<br>${legend}</p>`}
      <ol class="as-unit-rows${across > 6 && ' as-unit-wide'}" style="--units:${across}">${rows}</ol>
      <p>${sizes && html`Check each row at ${F(sizes.block)} × ${F(sizes.unit)} unfinished.`}
        ${!block.oversized && 'Nest the opposing seams, pin and sew the rows from top to bottom. Press the row seams open.'}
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
  const fabricAt = id => placed.get(id)?.fabric;
  for (const cell of cells) {
    const { ids } = cell;
    const labels = new Map();
    let oversized = false;
    for (const part of core.parts) {
      const id = ids[part.id], cut = cuts.get(id), patch = placed.get(id);
      if (!cut?.ref || !patch?.fabric || patch.fabric.id !== part.fabricId) return null;
      if (cut.tooBig) oversized = true;
      const { ref, print } = cutAllocation.placement(patch.piece, patch.fabric, cut);
      const text = print == null ? ref : ref + ' (print ' + print + '°)';
      labels.set(part.id, { text, sewn: cut.sewn });
    }
    const { placement, chart } = chartPose(cell, pose, fabricAt);
    const turned = Math.round((placement.turn + chart.turn) / 90) % 2;
    const measure = (w, h) => centreMeasure(w, h, turned);
    const size = measure(core.width, core.height);
    const key = [chart.mirror, chart.turn, F(size.unfinishedWidth), F(size.unfinishedHeight),
      ...[...labels.values()].map(l => l.text)].join('|');
    if (!groups.has(key)) groups.set(key, { ids, labels, measure, oversized, chart,
      count: 0, poses: new Set(), pose: poseWords(chart, placement, core.construction.rows) });
    const group = groups.get(key);
    group.count++;
    group.poses.add(assemblyPlan.poseText(placement) || 'upright');
  }
  return [...groups.values()];
}

function unitPlans({ name, core, pose, groups, directional }, { shapes, cuts, palette, seam, sewnSize }) {
  const resolved = draftUnits.resolveRecorded(core, shapes);
  if (!resolved) return html`<p class="as-note">Cannot chart ${name}. Check the recorded units and their patch positions before piecing.</p>`;
  if (!groups) return html`<p class="as-note">Check missing cuts or fabric assignments for ${name} before piecing.
    The cutting list cannot supply every unit in the row plan.</p>`;
  const units = resolved.groups;
  const multiple = groups.length > 1;
  return groups.map(plan => {
    const marked = multiple || directional || needsKey(units, plan.labels);
    const { cells, legend } = chartKey(units, plan.labels, marked);
    const draft = { cells, size: core.width, across: resolved.construction.across };
    const recipes = core.parts.map(part => cuts.get(plan.ids[part.id]).recipe);
    const sizes = checkpoints(draft, recipes, seam, sewnSize);
    return blockHtml({ name, framed: Boolean(pose), draft, legend, directional, multiple, recipes, sizes, ...plan }, palette, shapes);
  });
}

// Both kinds of chart read the same placements, frame transforms and physical cuts.
// Keep the packet order stable: gridded units first, then recorded compound joins.
function plans(state, guide, seam) {
  const placedBlocks = placements(state);
  if (!placedBlocks.size) return '';
  const names = blockMath.blockNames(state.blocks);
  const definitions = new Map(state.blocks.map(b => [b.id, b]));
  const shapes = new Map(state.shapes.map(s => [s.id, s]));
  guide ||= production.build(state);
  const fabrics = guideFields.fabricsById(state);
  const palette = new Map(guide.fabrics.map(f => [f.fabricId, { ...f, color: fabrics.get(f.fabricId)?.color || '#ded8cc' }]));
  const placed = guideFields.placedPieces(state);
  const cuts = cutAllocation.cutsForPieces(guide.fabrics, placed);
  const measure = assemblyPlan.centreMeasure(state.layout.centre, guide.sewnSize, seam);
  const units = [], compounds = [];
  for (const [id, copies] of placedBlocks) {
    const definition = definitions.get(id), pose = definition.construction?.core;
    const core = pose ? blockMath.frameOf(definition, shapes)?.core : definition;
    if (core?.parts.length === 1) continue;
    const directional = core?.parts.some(part => fabrics.get(part.fabricId)?.directional);
    const groups = core?.construction && charts(core, copies, placed, cuts, measure, pose);
    const block = { name: names.get(id), core, pose, directional, groups };
    if (core?.construction?.across)
      units.push(unitPlans(block, { shapes, cuts, palette, seam, sewnSize: guide.sewnSize }));
    else compounds.push(compoundAssembly.html(block, shapes, guide.sewnSize.measured));
  }
  return [...units, ...compounds];
}

export const draftAssembly = { html: plans };
