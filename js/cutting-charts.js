/* Printable cutting references. Only the finished size ranges and technique notes
 * live here. The guide supplies all starting sizes, yields and trim targets. */

import { blockMath } from './block-math.js';
import { cutPlan } from './cut-plan.js';
import { guideFields } from './guide-fields.js';
import { laying } from './laying.js';
import { layout } from './layout.js';
import { markup } from './markup.js';

const { html } = markup;
const { F, sizes, plural } = guideFields;
const units = {
  triangleSquares: 'Half-square triangles (HST)',
  geese: 'Flying geese',
  hourglasses: 'Hourglass squares (QST)',
  setting: 'On-point setting triangles',
};
const range = (first, last, step) => Array.from({ length: (last - first) / step + 1 }, (_, i) => first + i * step);
const notes = {
  twoAtATime: ['Sew on both sides of one diagonal. Cut along the diagonal and press open.', 'half-square-triangle.html'],
  fourAtATime: ['Sew around all four edges, then cut both diagonals. Press gently to avoid stretching the bias edges.', 'support-files/cuttingchart-hst-technique-3-chart-1.pdf'],
  eightAtATime: ['Sew on both sides of both diagonals. Cut halfway across and down, then on the diagonals.', 'support-files/half-square-triangle-t4-8.pdf'],
  oneAtATime: ['Sew on the diagonal. Trim beyond the stitching, leaving the seam allowance, then press open.', 'half-square-triangles.html'],
  hourglasses: ['Make two half-square triangles. Nest the seams with opposite fabrics together. Sew on both sides of the other diagonal and cut between the seams. Measure the center from each edge when trimming.', 'support-files/qst-rotary-cutting-chart-t1.pdf'],
};

function methods(unit) {
  if (unit === 'triangleSquares') return cutPlan.sewingOptions('triangleSquares');
  if (unit === 'geese') return cutPlan.sewingOptions('flyingGeese');
  return [];
}

// Mark sizes, never fabric quantities. The same sets can be previewed when
// the quilt is still set to cut loose triangles.
function quiltSizes(state) {
  const sets = cutPlan.sewnSets(layout.placedGeometry(state).view(), cutPlan.settings(state.quilt));
  const widths = (groups) => new Set(groups.map((group) => group.finished[0]));
  const setting = new Set();
  for (const grid of state.layout.centre.grids) {
    if (grid.arrangement !== blockMath.ON_POINT || !grid.triangles) continue;
    const block = blockMath.definitionById(state.blocks, grid.block);
    if (block) setting.add(block.width);
  }
  return {
    triangleSquares: widths(sets.triangleSquares), geese: widths(sets.geese),
    hourglasses: widths([...sets.hourglasses, ...sets.threeFabricHourglasses]), setting,
  };
}

function squares(unit, way, seam) {
  const hourglass = unit === 'hourglasses';
  const [tip, source] = notes[hourglass ? unit : way];
  const cut = (side, trim) => cutPlan.sewnCut({ set: unit, way, seam, finished: [side], trim });
  const batch = 'Cut one square from each of two fabrics to make ' + plural(cut(1, false).made, 'unit') + '. ';
  const extra = hourglass ? 'For three fabrics, cut two squares of the shared fabric and one of each other fabric to make four units. ' : '';
  return {
    batch: batch + extra + 'Choose standard or oversized squares. Pair right sides together. After pressing, square up to the unfinished size.',
    tip, source,
    allowance: hourglass ? '' : {
      oneAtATime: 'The oversized cut adds Quilt Designer’s trimming allowance.',
      twoAtATime: 'The guide allows 1″ over finished size for oversized squares. Baird allows more.',
      eightAtATime: 'For trimming, the guide starts ¼″ smaller than Baird’s first oversized option.',
    }[way],
    headers: ['Finished', 'Standard square', 'Oversized square', 'Unfinished', ...(hourglass ? ['Center'] : [])],
    widths: range(1, hourglass ? 12 : 8, 0.5),
    row(side) {
      const standard = cut(side, false), large = cut(side, true);
      const cells = [side, standard.parts.square.cutW, large.parts.square.cutW, standard.trimTo[0]];
      if (hourglass) cells.push(standard.centre);
      return cells.map(F);
    },
  };
}

function geese(way, seam, trim) {
  const cut = (width) => cutPlan.sewnCut({ set: 'geese', way, seam, finished: [width, width / 2], trim });
  const { made, parts, trimmed } = cut(1);
  const flip = way === 'stitchAndFlip';
  const goose = flip ? 'rectangle' : 'square';
  return {
    batch: 'Cut one goose ' + goose + ' and ' + plural(parts.side.count, 'sky square') + ' to make ' +
      plural(made, 'goose', 'geese') + '. Sizes show width × height.',
    tip: (flip ? 'Stitch and flip one sky square at each end.' : 'Pair two sky squares with opposite corners first. Sew on both sides of the diagonal and cut between the seams. Repeat with one sky square on each half.') +
      ' Keep the point centered, ' + F(seam) + ' below the top edge.' + (trimmed ? ' Trim to the unfinished size.' : ''),
    allowance: trimmed ? 'For trimming, the guide uses sky squares ¼″ smaller than Baird’s.' : '',
    source: 'support-files/' + (flip ? 'flying-geese-2-connector-corners.pdf' :
      trimmed ? 'flying-geese-4-at-a-time.pdf' : 'flying-geese-3-no-waste.pdf'),
    mode: flip ? '' : trimmed ? 'Oversized' : 'Standard',
    headers: ['Finished', 'Goose ' + goose, 'Sky square', 'Unfinished'],
    widths: [...range(1, 10, 0.5), ...(flip ? range(11, 14, 1) : [])],
    row(width) {
      const { parts: { goose, side }, trimTo } = cut(width);
      const start = [goose.cutW, goose.cutH];
      return [sizes([width, width / 2]), flip ? sizes(start) : F(goose.cutW), F(side.cutW), sizes(trimTo || start)];
    },
  };
}

function settingTriangles(seam) {
  const { CORNER_TRIANGLE, SIDE_TRIANGLE, settingTriangleSizes } = blockMath;
  const square = (kind, size) => cutPlan.recipeFor(laying.layoutShape(kind.type, { size }), 1, seam, true);
  return {
    batch: 'Measure the finished block along one side. Cut each corner square once diagonally for 2 triangles. Cut each side square on both diagonals for 4.',
    tip: 'These cuts put straight grain on the outside. For templates or sewn batches, check the guide for bias edges. Square up the top, leaving the seam allowance beyond the points.',
    source: 'setting-triangles.html',
    allowance: 'Use these guide cuts for your quilt. The reference rounds setting squares differently.',
    headers: ['Finished block', 'Corner square', 'Side square'],
    widths: [...range(1.5, 7, 0.5), ...range(8, 20, 1)],
    row(width) {
      const { corner, side } = settingTriangleSizes(width);
      return [width, square(CORNER_TRIANGLE, corner).cutW, square(SIDE_TRIANGLE, side).cutW].map(F);
    },
  };
}

function chartHtml({ unit, method, seam, oversize, matches = new Set() }) {
  const option = methods(unit).find((m) => m.value === method);
  const chart = unit === 'setting' ? settingTriangles(seam) : unit === 'geese' ? geese(method, seam, oversize) :
    squares(unit, unit === 'hourglasses' ? 'twoAtATime' : method, seam);
  const title = [units[unit], option && option.label, chart.mode, F(seam) + ' seam'].filter(Boolean).join(' · ');
  const url = 'https://www.generations-quilt-patterns.com/' + chart.source;
  const rows = chart.widths.map((width) => {
    const [finished, ...cuts] = chart.row(width);
    const match = matches.has(width);
    return html`<tr class="${match ? 'chart-match' : ''}"><th scope="row">${finished}${match ? html`<sup>*</sup>` : ''}</th>${cuts.map((v) => html`<td>${v}</td>`)}</tr>`;
  });
  return String(html`<article class="cut-chart">
      <h3 aria-live="polite">${title}</h3>
      <p>${chart.batch}</p>
      <p>${chart.tip}</p>
      ${chart.widths.some((w) => matches.has(w)) ? html`<p class="chart-key">* Finished size found in this quilt</p>` : ''}
      <table aria-label="${title}">
        <thead><tr>${chart.headers.map((h) => html`<th scope="col">${h}</th>`)}</tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <p class="chart-source">${seam !== 0.25 ? 'Quilt Designer calculated these cuts for the selected seam.' : chart.allowance || 'Cut sizes include the guide’s seam allowance.'}
        <a href="${url}" target="_blank" rel="noopener noreferrer">¼″ seam reference · Julie Baird${url.endsWith('.pdf') ? ' (PDF)' : ''}</a></p>
    </article>`);
}

export const cuttingCharts = { units, methods, quiltSizes, chartHtml };
