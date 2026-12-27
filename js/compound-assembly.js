/* Read only recorded joins. Each placement supplies its own physical cut
 * references. Share a chart only when those references and prints agree. */
import { assemblyPlan } from './assembly-plan.js';
import { blockMath } from './block-math.js';
import { compoundJoins } from './compound-joins.js';
import { cutAllocation } from './cut-allocation.js';
import { cutPlan } from './cut-plan.js';
import { draftAssembly } from './draft-assembly.js';
import { geo } from './geometry.js';
import { guideFields } from './guide-fields.js';
import { markup } from './markup.js';
import { measurements } from './measurements.js';
import { production } from './production.js';

const { html } = markup;
const F = cutPlan.formatTarget;
const points = { top: 'down', right: 'left', bottom: 'up', left: 'right' };

function dimensions({ width, height }, measure) {
  const size = measure(width, height);
  return F(size.unfinishedWidth) + ' × ' + F(size.unfinishedHeight);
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
      const { fabric, piece } = patch;
      let text = cut.ref;
      if (fabric.directional) {
        const angle = geo.normAngle((piece.rotation || 0) + cutPlan.fillRotationFor(piece, fabric));
        text += ' (print ' + angle + '°)';
      }
      labels.set(part.id, { text, sewn: cut.sewn });
    }
    const { turn, mirror } = assemblyPlan.pose(copy, copy.rotation);
    const turned = Math.round((turn + (pose?.rotation || 0)) / 90) % 2;
    const measure = (w, h) => centreMeasure(w, h, turned);
    const key = dimensions(core, measure) + '|' + [...labels.values()].map(l => l.text).join('|');
    const label = [mirror && 'mirror ' + mirror, turn && 'turn ' + turn + '° clockwise'].filter(Boolean).join(', then ');
    if (!groups.has(key)) groups.set(key, { labels, measure, count: 0, poses: new Set(), mirrored: false });
    const group = groups.get(key);
    group.count++;
    group.poses.add(label || 'upright');
    if (mirror) group.mirrored = true;
  }
  return [...groups.values()];
}

// Describe the two halves by the right angles at their outside corners,
// and the quarters by the edges their long sides form. This works even
// when the two wings (or all four quarters) have different cuts.
function unitText(unit, labels, methods) {
  const { members, type } = unit;
  const label = m => labels.get(m.id).text;
  const at = m => label(m) + ' at ' + (m.corner || m.edge);
  const halves = members.filter(m => m.corner), quarters = members.filter(m => m.edge);
  const sewn = labels.get(unit.id).sewn;
  methods.add(sewn ? 'sewn' : type);
  const batch = sewn ? ' from Sew first' : '';
  if (type === 'patch')
    return label(members[0]) + (measurements.sameSide(unit.width, unit.height) ? ' square' : ' rectangle');
  if (type === 'hst') return 'Half-square triangle' + batch + ' · ' + halves.map(at).join(', ');
  if (type === 'geese') {
    const [goose] = quarters;
    return 'Flying goose' + batch + ' · ' + label(goose) + ' pointing ' + points[goose.edge] +
      ', wings ' + halves.map(at).join(' and ');
  }
  if (type === 'split')
    return 'Split square · quarters ' + quarters.map(at).join(' and ') + ', half ' + at(halves[0]);
  return 'Hourglass' + batch + ' · ' + quarters.map(at).join(', ');
}

function methodsHtml(methods) {
  return html`<p>${methods.has('sewn') && 'Use the pressed units from Sew first where indicated. '}
      ${methods.has('hst') && 'For each loose half-square pair, sew the long edges together. '}
      ${methods.has('geese') && 'For each loose goose, sew the long edge of one wing to each short edge of the large triangle. Press after each wing and leave a seam allowance beyond the point. '}
      ${methods.has('split') && 'For each split square, sew the two quarters together along their shared short edge. Press, then join that pair to the half along the diagonal. '}
      ${methods.has('qst') && 'For each loose hourglass, join top to right and bottom to left along the short edges. Join the halves on the diagonal, matching the centre seams.'}</p>`;
}

function rowHtml(row, index, { measure, labels, methods }) {
  function unit(item) {
    return unitText(item, labels, methods) + ' · ' + dimensions(item, measure);
  }
  function column(item) {
    if (!item.items) return unit(item);
    return 'Sew top to bottom · ' + item.items.map(unit).join(' above ') +
      '. Check the stack at ' + dimensions(item, measure);
  }
  const widths = [];
  let width = 0;
  for (const item of row.items) {
    width += item.width;
    widths.push(F(measure(width, row.height).unfinishedWidth));
  }
  return html`<div class="as-compound-row">
      <p><strong>Row ${index + 1} · ${dimensions(row, measure)} unfinished</strong></p>
      <ol>${row.items.map(item => html`<li>${column(item)}</li>`)}</ol>
      ${widths.length > 1 && html`<p>Sew left to right. Press ${index % 2 ? 'left' : 'right'}.
        ${widths.length > 2 && html`Widths after each seam · ${widths.slice(1).join(' → ')}.`}</p>`}
    </div>`;
}

function chartHtml(top, group, { name, count, pose, measured, directional }) {
  const { labels, measure, mirrored, poses } = group, methods = new Set();
  const rows = top.items.map((row, i) => rowHtml(row, i, { measure, labels, methods }));
  let height = top.items[0].height;
  const checks = top.items.slice(1).map((row, i) => {
    height += row.height;
    return html`<li>Sew row ${i + 2} below ${i ? 'the joined rows' : 'row 1'}.
      Check for <strong>${dimensions({ width: top.width, height }, measure)} unfinished</strong>.</li>`;
  });
  const placement = draftAssembly.poseWords(pose);
  return html`<section class="as-compound">
      <h3>Piece ${name} · ${guideFields.plural(group.count, pose ? 'inner block' : 'block')}</h3>
      ${count > 1 && html`<p>Use these cuts for copies marked ${[...poses].join(' or ')}.</p>`}
      ${!measured && html`<p class="as-note">These sizes are design targets. Measure a test block before cutting more.</p>`}
      <p>Match the cutting list references with the fabric faces up. Sizes are unfinished, width × height.
        ${directional && 'Print angles run clockwise from upright in the completed quilt. '}
        ${placement}
        ${mirrored && 'For mirrored copies, reverse the layout and each diagonal along the axis given in the quilt rows before sewing. Turn after piecing.'}</p>
      ${methodsHtml(methods)}
      <p>Sew right sides together. Press and check each unit before joining the row.</p>
      ${rows}
      ${checks.length > 0 && html`<p>Match the intersections, pin and join the rows from top to bottom. Press the seams open.</p>
        <ol>${checks}</ol>`}
    </section>`;
}

function plans(state, guide, seam) {
  const names = blockMath.blockNames(state.blocks);
  const definitions = new Map(state.blocks.map(b => [b.id, b]));
  const shapes = new Map(state.shapes.map(s => [s.id, s]));
  let placed, cuts;
  const sections = [];
  for (const [id, cells] of draftAssembly.placements(state)) {
    const definition = definitions.get(id), name = names.get(id);
    const pose = definition.construction?.core;
    const core = pose ? blockMath.frameOf(definition, shapes)?.core : definition;
    if (core?.construction?.across || core?.parts.length === 1) continue;
    const top = core?.construction?.rows && compoundJoins.resolve(core, shapes);
    if (!top) {
      sections.push(html`<p class="as-note">${name}${pose && ' inner block'} has no recorded row joins.
        Plan the patch orientations and sewing order before joining this block.</p>`);
      continue;
    }
    if (!placed) {
      guide ||= production.build(state);
      placed = guideFields.placedPieces(state);
      cuts = cutAllocation.cutsForPieces(guide.fabrics, placed);
    }
    const measure = assemblyPlan.centreMeasure(state.layout.centre, guide.sewnSize, seam);
    const groups = charts(core, cells, placed, cuts, measure, pose);
    if (!groups) {
      sections.push(html`<p class="as-note">Check missing or oversized cuts for ${name} before piecing.
        The cutting list cannot supply every unit in the row plan.</p>`);
      continue;
    }
    const { measured } = guide.sewnSize;
    const directional = core.parts.some(part => placed.get(cells[0].ids[part.id]).fabric.directional);
    for (const group of groups)
      sections.push(chartHtml(top, group, { name, count: groups.length, pose, measured, directional }));
  }
  return sections;
}

export const compoundAssembly = { html: plans };
