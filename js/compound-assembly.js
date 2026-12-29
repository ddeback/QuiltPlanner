/* Read only recorded joins. Each placement supplies its own physical cut
 * references. Share a chart only when those references and prints agree. */
import { blockMath } from './block-math.js';
import { compoundJoins } from './compound-joins.js';
import { cutPlan } from './cut-plan.js';
import { guideFields } from './guide-fields.js';
import { markup } from './markup.js';
import { measurements } from './measurements.js';

const { html } = markup;
const F = cutPlan.formatTarget;
const points = { top: 'down', right: 'left', bottom: 'up', left: 'right' };

function dimensions({ width, height }, measure) {
  const size = measure(width, height);
  return F(size.unfinishedWidth) + ' × ' + F(size.unfinishedHeight);
}

// Reflect the recorded order and the patches together. Resolving the joins
// in these axes also gives each triangle its new corner or edge. Turns
// happen later, after the rows have been pieced.
function mirrored(core, { flipX, flipY }) {
  const pose = { x: core.width / 2, y: core.height / 2, flipX, flipY };
  const parts = core.parts.map(part => ({ ...part, ...blockMath.placedPart(core, part, pose) }));
  const order = (items, flip) => flip === -1 ? items.slice().reverse() : items;
  const rows = order(core.construction.rows, flipY).map(row =>
    order(row, flipX).map(item => Array.isArray(item) ? order(item, flipY) : item));
  return { ...core, parts, construction: { ...core.construction, rows } };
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
  const { labels, measure, poses } = group, methods = new Set();
  const rows = top.items.map((row, i) => rowHtml(row, i, { measure, labels, methods }));
  let height = top.items[0].height;
  const checks = top.items.slice(1).map((row, i) => {
    height += row.height;
    return html`<li>Sew row ${i + 2} below ${i ? 'the joined rows' : 'row 1'}.
      Check for <strong>${dimensions({ width: top.width, height }, measure)} unfinished</strong>.</li>`;
  });
  return html`<section class="as-compound">
      <h3>Piece ${name} · ${guideFields.plural(group.count, pose ? 'inner block' : 'block')}</h3>
      ${count > 1 && html`<p>Use this chart for copies marked ${[...poses].join(' or ')}.</p>`}
      ${!measured && html`<p class="as-note">These sizes are design targets. Measure a test block before cutting more.</p>`}
      <p>Match the cutting list references with the fabric faces up. Sizes are unfinished, width × height.
        ${directional && 'Print angles run clockwise from upright in the completed quilt. '}
        ${group.pose}</p>
      ${methodsHtml(methods)}
      <p>Sew right sides together. Press and check each unit before joining the row.</p>
      ${rows}
      ${checks.length > 0 && html`<p>Match the intersections, pin and join the rows from top to bottom. Press the seams open.</p>
        <ol>${checks}</ol>`}
    </section>`;
}

function plans({ name, core, pose, groups, directional }, shapes, measured) {
  const missing = html`<p class="as-note">${name}${pose && ' inner block'} has no recorded row joins.
    Plan the patch orientations and sewing order before joining this block.</p>`;
  const upright = core?.construction?.rows && compoundJoins.resolve(core, shapes);
  if (!upright) return missing;
  if (!groups || groups.some(group => group.oversized))
    return html`<p class="as-note">Check missing or oversized cuts for ${name} before piecing.
      The cutting list cannot supply every unit in the row plan.</p>`;
  const joins = new Map([['', upright]]);
  for (const { chart } of groups) {
    if (joins.has(chart.mirror)) continue;
    const reflected = compoundJoins.resolve(mirrored(core, chart), shapes);
    if (!reflected) return missing;
    joins.set(chart.mirror, reflected);
  }
  const block = { name, count: groups.length, pose, measured, directional };
  return groups.map(group => chartHtml(joins.get(group.chart.mirror), group, block));
}

export const compoundAssembly = { html: plans };
