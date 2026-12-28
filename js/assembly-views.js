/* Render the assembly plan for the on-screen guide and the printed packet. */

import { assemblyPlan } from './assembly-plan.js';
import { cutPlan } from './cut-plan.js';
import { compoundAssembly } from './compound-assembly.js';
import { draftAssembly } from './draft-assembly.js';
import { geo } from './geometry.js';
import { guideFields } from './guide-fields.js';
import { layout as layoutApi } from './layout.js';
import { markup } from './markup.js';
import { production } from './production.js';

const { html } = markup;
const { placedPieces, plural } = guideFields;
const { edges, poseText } = assemblyPlan;
const F = cutPlan.formatTarget;
const dimensions = (w, h) => F(w) + ' × ' + F(h);
const unfinished = (s) => dimensions(s.unfinishedWidth, s.unfinishedHeight);
const checkpoint = (s) => unfinished(s) + ' unfinished (' + dimensions(s.width, s.height) + ' finished)';

function itemLabel(item) {
  const label = item.kind === 'strip' || item.kind === 'cornerstone' ? item.name + ' ' + item.kind : item.name;
  const detail = item.kind === 'block' ? [poseText(item), patchText(item)].filter(Boolean).join(' · ') : cutText(item);
  return label + (detail ? ' (' + detail + ')' : '');
}

function rowText(items) {
  const runs = [];
  for (const item of items) {
    const label = itemLabel(item), last = runs[runs.length - 1];
    if (last && last.fabricId === item.fabricId && last.label === label) last.count++;
    else runs.push({ fabricId: item.fabricId, label, count: 1 });
  }
  return runs.map(({ label, count }) => count === 1 ? label : count + ' × ' + label).join(' → ');
}

// Read the placed patches, including their individual turns and mirrors.
// Group paths by fill so a large repeat doesn't need a DOM node per patch.
// Printed fabrics show through from the same picture as the fabric key.
// The outlines and solid colours are independent of that image loading.
function diagramRenderer(state, picture) {
  const placed = placedPieces(state);
  const draw = (left, top, w, h, units, frames = []) => {
    const paths = new Map();
    for (const ids of units) for (const id of ids) {
      const { piece, shape, fabric } = placed.get(id);
      const fill = fabric?.kind === 'image' ? 'none' : fabric?.color || '#ded8cc';
      const wire = geo.shapeBulgeWire(shape);
      const path = wire ? geo.bulgeWireToSvgPath(geo.transformBulgeWire(wire, geo.pieceMatrix(piece, shape)))
        : geo.polygonPath(geo.pieceWorldPoints(piece, shape));
      if (!paths.has(fill)) paths.set(fill, []);
      paths.get(fill).push(path);
    }
    return html`<svg class="as-diagram" viewBox="${left} ${geo.round(top)} ${w} ${h}" aria-hidden="true" focusable="false">
        ${paths.has('none') && html`<image width="${state.quilt.width}" height="${state.quilt.height}" preserveAspectRatio="none" ${picture && html`href="${picture}"`}/>`}
        ${[...paths].map(([fill, parts]) => html`<path fill="${fill}" d="${parts.join('')}"/>`)}
        ${frames}
      </svg>`;
  };
  return { placed, draw };
}

function diagramsHtml(state, grid, { placed, draw }) {
  const { width, gap, diagrams } = grid.drawing;
  const left = layoutApi.toQuilt(state.layout.borders, 0), span = state.layout.centre.width;
  const insetTop = layoutApi.toQuilt(state.layout.borders, 0, 'y');
  const rows = diagrams.map(({ top, height, units, frames }) => {
    const y = insetTop + top;
    const outlines = frames.map((box) =>
      html`<rect x="${left + box.left}" y="${y}" width="${box.w}" height="${height}"/>`);
    return draw(left, y, span, height, units, outlines);
  });
  // A larger first block is a useful sewing key for repeated triangle
  // layouts only when every copy really does face the same way.
  const first = diagrams[0].units[0], count = grid.counts[0].count;
  const repeat = grid.counts.length === 1 && count > 1 && grid.rows.every((row) =>
    row.items.every((item) => !item.turn && !item.mirror)) && first.some((id) => placed.get(id).shape.type === 'hst');
  const detail = repeat && html`<figure class="as-detail">${draw(left, insetTop, width, diagrams[0].height, [first])}
      <figcaption><strong>One block · top edge up</strong><br>Match each diagonal and fabric position.
        Keep all ${count} blocks facing this way.</figcaption></figure>`;
  return { rows, detail, ratio: span / Math.max(diagrams[0].height, gap) };
}

function rowsHtml(grid, diagrams) {
  const { block, row, across, down, counts, rows, sashing: s } = grid;
  const list = counts.map((c) => c.count + ' × ' + c.name + (c.mirrored ? ' (' + c.mirrored + ' mirrored)' : ''));
  return html`<h3>Prepare the blocks · ${across} across × ${down} down</h3>
      <p>${list.join(' · ')}</p>
      <p class="as-check">Check each block at ${checkpoint(block)}.</p>
      ${counts.some((c) => c.mirrored) && html`<p>Keep the fabric faces visible. Each block chart accounts for its marked mirror. Apply any row turn after piecing.</p>`}
      ${diagrams.detail}
      <h3>Lay out the rows</h3>
      <p>Work from left to right. Match the diagrams with the fabric faces up.${across > 1 ? ' Sew each row together and press.' : ''}</p>
      ${s?.uprights > 0 && html`<p>Sew ${plural(s.uprights, 'upright strip')} between blocks, ${F(s.width)} wide when finished.</p>`}
      ${s?.cornerstones > 0 && html`<p>For the sashing rows, alternate ${s.strips} strips and ${plural(s.cornerstones, 'cornerstone')} in total. Start and end each row with a strip.
        Press seams toward the sashing strips in both kinds of row so the seams nest. Pin each cornerstone intersection.</p>`}
      ${s?.strips > 0 && !s.cornerstones && html`<p>Use one continuous strip across the quilt between each pair of block rows.
        ${s.joins.map(({ labels, ref, width, joinWidth }) => html`
          ${labels.length < s.strips && html`<strong>${labels.join(', ')}${ref && ' · ' + ref}</strong> · `}
          The ${F(width)} length exceeds the ${F(joinWidth)} fabric width. Join pieces end to end as shown in the cutting list.`)}
        ${across > 1 && 'Mark the upright strip positions on both long edges and pin the rows to those marks.'}</p>`}
      <ul class="as-rows" style="--row-ratio:${diagrams.ratio}">${rows.map(({ label, items }, i) => html`<li>
        <span><strong>${label}</strong> · ${rowText(items)}</span>${diagrams.rows[i]}</li>`)}</ul>
      ${across > 1 && html`<p class="as-check">Block rows should measure ${unfinished(row)} unfinished.</p>`}
      ${s?.strips > 0 && html`<p class="as-check">Sashing rows should measure ${unfinished(s.band)} unfinished.</p>`}
      ${down > 1 && html`<p>Pin matching points, then sew the rows together from top to bottom. Press after each seam.</p>`}`;
}

function mapHtml({ width, height }, parts) {
  const colors = ['#d6e6e2', '#f2dfbd', '#cddaed', '#ead3cb', '#e4dced'];
  return html`<svg class="as-section-map" viewBox="0 0 ${width} ${height}" aria-hidden="true" focusable="false">
      ${parts.map(({ drawing: p, letter }, i) => html`<rect x="${p.left}" y="${p.top}" width="${p.width}" height="${p.height}" fill="${colors[i]}"/>
        <text x="${p.left + p.width / 2}" y="${p.top + p.height / 2}"
          font-size="${Math.min(p.width / 2, p.height / 2, Math.max(width, height) / 9)}">${letter}</text>`)}
    </svg>`;
}

function frameHtml(frame) {
  const marked = (groups, poses) => groups.length > 1 &&
    html`For copies marked ${poses.map(p => poseText(p) || 'upright').join(' or ')} · `;
  const frameStep = (pair, edges) => pair && html`<p>Sew the ${edges.join(' and ')} frame strips
      (${pair.names[0] === pair.names[1] ? pair.names[0] : pair.names.join(' and ')}, ${unfinished(pair.strip)} each).
      ${pair.placements.map(({ strips, poses }) => strips.some(s => s.ref || s.print != null) && html`<br>
        ${marked(pair.placements, poses)}
        ${strips.map((strip, i) => placementText({ key: edges[i], ...strip })).join(' / ')}.`)}
      Check for ${unfinished(pair.after)} unfinished.</p>`;
  const layers = [...(frame.inner || []), frame];
  const placements = layers.flatMap(layer => [layer.sides, layer.ends].flatMap(pair => pair ? pair.placements : []));
  const directional = placements.some(p => p.strips.some(s => s.print != null));
  const mirrored = placements.some(p => p.poses.some(pose => pose.mirror));
  const core = frame.corePlacements;
  return html`<p>${core ? 'Check the inner patch at' : 'Piece the inner block to'} ${unfinished(layers[0].core)} unfinished.
      ${core?.map(({ patch, poses }) => html`<br>${marked(core, poses)}${patchText(patch)}.`)}</p>
      ${mirrored && html`<p>For mirrored copies, reverse the strip positions along the axis marked in the layout before sewing.</p>`}
      ${directional && html`<p>Strip positions refer to the upright block before mirroring or turning.
        Measure print angles clockwise from the top edge of the completed quilt.</p>`}
      ${layers.map((layer) => {
        const sides = frameStep(layer.sides, ['left', 'right']), ends = frameStep(layer.ends, ['top', 'bottom']);
        return layer.endsFirst ? [ends, sides] : [sides, ends];
      })}`;
}

function sectionHtml(state, sections, draw) {
  const { centre, borders } = state.layout;
  const { parts, joins, frame, block, strips, cornerstones } = sections;
  function article(part) {
    const { left, top, width, height } = part.drawing;
    const x = layoutApi.toQuilt(borders, left), y = layoutApi.toQuilt(borders, top, 'y');
    const units = part.rows.flatMap((row) => row.items.map((item) => item.ids));
    const feature = part.position === 'feature';
    return html`<article class="as-section">
        <h3>Section ${part.letter} · ${feature ? rowText(part.rows[0].items) : part.position} · ${unfinished(part)} unfinished</h3>
        <div class="as-section-work" style="--section-ratio:${width / height}">
          ${draw(x, y, width, height, units)}
          <div>${feature && frame && frameHtml(frame)}
          ${!feature && part.rows.map((row, i) => html`<p><strong>Row ${i + 1}</strong> · ${rowText(row.items)}.
            Check for ${unfinished(row.size)}.
            ${row.widths.length > 1 && html`Widths after each seam · ${row.widths.map(F).join(' → ')}.`}
            ${i > 0 && html`After joining row ${i + 1}, check for ${unfinished(row.joined)}.`}</p>`)}
          </div>
        </div>
      </article>`;
  }
  return html`<section class="as-sections">
      <h3>Assemble the centre in sections</h3>
      <div class="as-section-key">${mapHtml(centre, parts)}
        <div><p>Start with the feature in A. The diagrams show each section with the top edge up. All checks are unfinished sizes.</p>
        ${parts.length > 1 && html`<p>Check the smaller blocks at ${unfinished(block)}. Sew each row left to right, then join rows from top to bottom.</p>`}
        ${strips > 0 && html`<p>Use ${plural(strips, 'sashing strip')} and ${plural(cornerstones, 'cornerstone')}.
          Press toward the strips so the seams nest.</p>`}</div>
      </div>
      ${parts.map(article)}
      ${joins.length > 0 && html`<h3>Join the sections</h3>
        <p>Start with A. Pin matching seams, sew and press after each addition.</p>
        <ol>${joins.map((j) => html`<li>Sew ${j.letter} to the ${j.position} edge. Check for <strong>${unfinished(j.size)}</strong> unfinished.</li>`)}</ol>`}
    </section>`;
}

// Use the actual cut sizes, including mitre tails and directional fabric
// orientation. A pair may be split between two fabrics and two rows.
function borderCutLabel(cut, side) {
  let method = cut.stock ? 'trim to ' : '';
  if (cut.template) method = cut.inner ? 'template trapezoid, raw span ' : 'template rectangle, raw ';
  return (cut.ref ? cut.ref + ' · ' : '') + side + ' · ' + method + dimensions(cut.width, cut.height);
}

function pairLabel(cuts, start) {
  const [a, b] = cuts.slice(start, start + 2);
  const pair = edges.slice(start, start + 2).join(' and ');
  if (!a || !b) return pair[0].toUpperCase() + pair.slice(1);
  if (a.ref && a.ref === b.ref && a.width === b.width && a.height === b.height) return borderCutLabel(a, pair) + ' each';
  return borderCutLabel(a, edges[start]) + ' / ' + borderCutLabel(b, edges[start + 1]);
}

function prepareTemplate(cut, side, seam) {
  const { ref, stock, target, inner, rotation, template } = cut;
  const outline = inner ? 'an isosceles trapezoid with ' + F(inner) + ' inner edge, ' +
    F(Math.max(target.w, target.h)) + ' outer edge and ' + F(Math.min(target.w, target.h)) + ' depth'
    : 'a ' + dimensions(target.w, target.h) + ' rectangle';
  const cue = template.grain && !template.grain.none ? 'Align the print arrow with the top of the fabric.'
    : 'Keep the printed page upright so the motif points toward the top of the page.';
  const prepare = template.printed ? 'Use the full-size template. ' + cue
    : 'For the sewing line, draw ' + outline + ' in its quilt position. Add ' + F(seam) +
      ' on every edge for the cutting line. Mark the print direction ' + rotation + '° clockwise from upright.';
  return html`<p><strong>${ref && ref + ' · '}${side} template</strong> · ${dimensions(stock.w, stock.h)} blank.
    ${prepare} ${template.reversed && 'Turn the template over.'}
    Align the template with the print facing up and cut on the outer line.
    ${template.printed && 'In the quilt, the print runs ' + rotation + '° clockwise from upright.'}
    ${inner && 'Match the short edge to the centre.'}</p>`;
}

function mitreAlignment(templates) {
  if (!templates) return 'Centre the extra-long strips on all four edges.';
  const match = 'Match the seam markings on each template piece.';
  return templates < edges.length ? match + ' Centre the extra-long strips on the remaining edges.' : match;
}

function cutText({ ref, print }) {
  return [ref, print != null && 'print ' + print + '° clockwise from upright'].filter(Boolean).join(' · ');
}

function patchText(patch) {
  return cutText(patch) + (patch.print != null ? ' in the completed quilt' : '');
}

const locations = { topLeft: 'Top left', topRight: 'Top right', bottomLeft: 'Bottom left', bottomRight: 'Bottom right' };
function placementText({ key, ref, print }) {
  const place = locations[key] || key[0].toUpperCase() + key.slice(1);
  return [place, cutText({ ref, print })].filter(Boolean).join(' · ');
}

function borderHtml({ number, width, endWidth, mitred, diagonalJoin, inner, outer, fabricIds, sides, cuts, placements }, seam) {
  if (cuts.some((c) => c?.tooBig))
    return html`<p class="as-note">Border ${number} · Resolve the fabric width or join in the cutting list before sewing this border.</p>`;
  const templateCount = cuts.filter((c) => c?.template).length;
  const oneFabric = fabricIds.every((id) => id === fabricIds[0]);
  return html`<div class="as-border">
      <h3>Border ${number} · ${F(width)}${endWidth && ' sides, ' + F(endWidth) + ' ends'} finished · ${mitred ? 'Mitred' : 'Butted'} corners${oneFabric && ' · ' + sides[0]}</h3>
      ${!oneFabric && html`<p>${edges.map((side, i) => side[0].toUpperCase() + side.slice(1) + ' in ' + sides[i]).join(' · ')}</p>`}
      ${placements.some(p => p.print != null) && html`<p>With the quilt top edge up,
        orient the strips before trimming. ${placements.filter(p => p.print != null).map(placementText).join(' / ')}.</p>`}
      ${diagonalJoin && templateCount < edges.length && html`<p>Use diagonal joins where strips need piecing.</p>`}
      ${cuts.map((cut, i) => cut?.template && prepareTemplate(cut, edges[i], seam))}
      ${mitred ? html`<p><strong>${pairLabel(cuts, 0)}</strong><br><strong>${pairLabel(cuts, 2)}</strong></p>
        <p>Measure through the centre both ways. ${mitreAlignment(templateCount)} Start and end each seam one seam allowance from the raw corners. Match adjacent strips and sew the 45° mitres. Check that each corner lies flat before trimming.</p>`
      : html`<p><strong>1. ${pairLabel(cuts, 0)}</strong><br>Measure down the centre before trimming. Sew the left and right strips first.
          Check for ${dimensions(outer.unfinishedWidth, inner.unfinishedHeight)} unfinished.</p>
        <p><strong>2. ${pairLabel(cuts, 2)}</strong><br>With the sides attached, measure across the centre before trimming. Sew on the top and bottom strips.</p>`}
      <p class="as-check">After border ${number}, check for ${checkpoint(outer)}.</p>
    </div>`;
}

const borderStyles = {
  sawtooth: ['Sawtooth', 'half-square triangle units'],
  geese: ['Flying geese', 'flying geese'],
  checkerboard: ['Checkerboard', 'pairs of squares'],
  keys: ['Piano keys', 'keys'],
  diamond: ['Square in a square', 'square-in-a-square units'],
};

function borderInstructions({ pattern, sewn, loose, twoFabricRepeat }) {
  const reverse = pattern.direction === 'counterclockwise';
  const start = reverse ? 'contrast' : 'main';
  const method = sewn ? 'Use the matched sets in Sew first. ' : '';
  switch (pattern.style) {
    case 'sawtooth':
      return method + (loose ? 'Join loose triangles along the long edges. ' : '') +
        (twoFabricRepeat
          ? 'On the top edge, keep the main triangle at the upper ' + (reverse ? 'right' : 'left') + '. Turn the layout a quarter turn at each corner.'
          : 'On the top edge, run the diagonal seams from ' + (reverse ? 'upper left to lower right.' : 'upper right to lower left.'));
    case 'geese':
      return method + (loose ? 'Sew one wing to each short edge of the large triangle, pressing after each seam. ' : '') +
        'Aim the points ' + (reverse ? 'away from' : 'toward') + ' the quilt centre on every edge.';
    case 'checkerboard':
      if (!twoFabricRepeat) return 'Sew each outer square to the square directly inside it. Press adjacent pairs in opposite directions to nest the seams.';
      return 'Sew pairs of squares, one of each fabric. Start with the ' + start +
        ' square on the outside. Alternate the colours and press toward the main fabric to nest the seams.';
    case 'keys':
      if (!twoFabricRepeat) return 'Join the long edges of adjacent keys.';
      return 'Start with a ' + start + ' key. Alternate colours, joining the long edges of the keys.';
    case 'diamond':
      return method + (loose ? 'Centre a loose triangle on each side of the square. Sew opposite sides first, press, then add the other two. ' : '') +
        'Test one unit. Square up evenly, leaving a seam allowance beyond each point.';
  }
}

function printDirection(rotation) {
  if (rotation == null) return '';
  const directions = { 0: 'toward the outside edge', 90: 'to the right', 180: 'toward the quilt centre', 270: 'to the left' };
  const toward = directions[rotation] || rotation + '° clockwise from the outside edge';
  return ' Point the top of the print ' + toward + '.';
}

function repeatPosition({ rotation, places, part }, style) {
  const parity = places[0].unit % 2 ? 'Odd' : 'Even';
  if (style === 'keys') return parity + ' keys';
  if (style === 'checkerboard') return parity + ' pairs, ' + (part === 1 ? 'outside' : 'inside') + ' square';
  if (style === 'geese' && part === 1) return 'Large triangle';
  if (style === 'diamond' && part === 1) return 'Centre square';
  return ['Upper left', 'Upper right', 'Lower right', 'Lower left'][rotation / 90] + ' triangle';
}

function runHtml({ usual, others }, style) {
  const role = usual.role === 'primary' ? 'main' : 'contrast';
  const unit = style === 'keys' ? 'key' : 'unit';
  const cue = ({ ref, print }) => html`${ref && ' · ' + ref}.${printDirection(print)}`;
  return html`<p><strong>${repeatPosition(usual, style)}</strong> · ${others.map((other) => {
    const where = other.places.map(({ side, unit: n }) => side[0].toUpperCase() + side.slice(1) + ' edge, ' + unit + ' ' + n);
    return html`${where.join(' / ')}${cue(other)} `;
  })}${others.length > 0 && 'Other '}${role} ${style === 'keys' ? 'keys' : 'patches'}${cue(usual)}</p>`;
}

function piecedBorderHtml(layer, draw) {
  const { number, width, pattern, note, units, groups, drawing, unit, side, end, afterSides, fullEnd, outer, across, down } = layer;
  if (note) return html`<p class="as-note">Border ${number} · ${note}</p>`;
  const [name, unitName] = borderStyles[pattern.style];
  const layout = layer.twoFabricRepeat ? 'like the top one' : 'to match its own edge in the diagram';
  const counts = groups.map((g) => {
    const patches = g.role === 'corner' ? plural(g.count, 'corner square')
      : plural(g.count, g.label + ' patch', g.label + ' patches');
    return patches + ' in ' + g.name + (g.refs.length ? ' (' + g.refs.join(', ') + ')' : '');
  });
  return html`<div class="as-border as-pieced-border">
      <h3>Border ${number} · ${name} · ${F(width)} finished · ${pattern.direction}</h3>
      <figure class="as-detail">
        ${draw(drawing.left, drawing.top, outer.width, outer.height, [drawing.ids])}
        <figcaption><strong>Make ${units} ${unitName}.</strong> Set aside four corner squares.
          <p>${counts.join(' · ')}</p>
          ${borderInstructions(layer)}
          <p>Check one unit along the top edge at <strong>${unfinished(unit)} unfinished</strong>.</p></figcaption>
      </figure>
      <p>Lay out each run ${layout}, with the outside edge away from you. Number units left to right on each run.
        Start at the top left for the top, top right for the right, bottom right for the bottom and bottom left for the left. Press after each join.</p>
      ${layer.runs.map(run => runHtml(run, pattern.style))}
      <p><strong>1. Left and right · ${down} per side</strong><br>
        Check each side at ${unfinished(side)} unfinished. Sew both to the centre.
        Check for ${unfinished(afterSides)} unfinished.</p>
      <p><strong>2. Top and bottom · ${across} per end</strong><br>
        Check each run at ${unfinished(end)} unfinished. With the quilt top edge up, attach these corner squares.
        ${layer.placements.filter(p => p.role === 'corner').map(placementText).join(' / ')}.
        Check for ${unfinished(fullEnd)} unfinished. Match corner seams and sew to the quilt.</p>
      <p class="as-check">After border ${number}, check for ${checkpoint(outer)}.</p>
    </div>`;
}

function planHtml(state, guide, picture = '') {
  if (!guide && (state.layout?.centre.grids.length || state.layout?.borders.length)) guide = production.build(state);
  const plan = guide && 'assembly' in guide ? guide.assembly : assemblyPlan.build(state, guide);
  if (!plan) return '';
  const { seam, grid, sections, centre, note, borders, sizing } = plan;
  const hasCentre = grid || sections, hasBorders = borders.length > 0;
  const renderer = (hasCentre || borders.some((b) => b.pattern)) && diagramRenderer(state, picture);
  return String(html`<section class="as-plan${plan.checkpointOnly ? ' as-checkpoint' : ''}">
      <h2>ASSEMBLY PLAN</h2>
      <p>For one quilt top with ${F(seam)} seams. Unfinished sizes include the seam allowance on each outer edge.</p>
      ${sizing && html`<p class="as-note"><strong>Check the size before cutting.</strong> ${sizing.text}
        ${plan.asCut ? 'The checkpoints below use the listed cuts.' :
        'The measurements below are design targets. Test one block first. Trim excess only if the seam allowance and points will remain intact. If the block is too small, adjust the design before cutting more.'}</p>`}
      ${hasCentre && draftAssembly.html(state, guide, seam)}
      ${hasCentre && compoundAssembly.html(state, guide, seam)}
      ${plan.frames?.map(({ name, count, frame }) => html`<section class="as-frame">
        <h3>Frame each block · ${count} × ${name}</h3>
        ${frameHtml(frame)}
        <p>Turn the completed block as shown in the layout.</p>
      </section>`)}
      ${sections && sectionHtml(state, sections, renderer.draw)}
      ${grid && rowsHtml(grid, diagramsHtml(state, grid, renderer))}
      ${note && html`<p class="as-note">${note}</p>`}
      ${plan.sewnSize.angled && html`<p>Follow the trim targets in the cutting list. Match the seam intersections.
        ${plan.sewnSize.angled.triangles && 'For setting triangles, keep the straight grain on the outside and centre each bias edge on its block.'}
        After sewing, square up the centre, leaving ${F(seam)} beyond the outer points.</p>`}
      ${(hasCentre || hasBorders || plan.sewnSize.angled) && html`<p class="as-check">Centre target · ${checkpoint(centre)}.</p>`}
      ${hasBorders && html`<p>Add borders from the inside out. Match midpoints before sewing.</p>`}
      ${borders.map((layer) => layer.pattern ? piecedBorderHtml(layer, renderer.draw) : borderHtml(layer, seam))}
    </section>`);
}

export const assemblyViews = { html: planHtml };
