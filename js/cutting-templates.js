/* Full-size print markup for the template pages. */

import { geo } from './geometry.js';
import { guideFields } from './guide-fields.js';
import { markup } from './markup.js';
import { templatePlan } from './template-plan.js';

const { esc } = markup;
const { F } = guideFields;
const {
  NOT_PRINTED_REASONS,
  drawnRow,
  templateRowsByKey,
  whysNotPrinted,
  stripGauges,
  templatePages,
  boxWidth,
  arrowStrokes,
} = templatePlan;

// Public guide entries expose exact circular paths for curved templates.
function templates(guide, state) {
  return templatePlan.templates(guide, state).map((entry) => {
    if (!entry.cutWire) return entry;
    const { sewWire, cutWire, ...drawing } = entry;
    return {
      ...drawing,
      sewPath: geo.bulgeWireToSvgPath(sewWire, 4),
      cutPath: geo.bulgeWireToSvgPath(cutWire, 4),
    };
  });
}

// Inches to 4 places (0.0001″), as the template's SVG and its box's place give them; adding 0 keeps -0 from printing.
const inches = (v) => String(geo.round(v) + 0);
const strokeData = (points) => 'M' + points.map(([x, y]) => inches(x) + ' ' + inches(y)).join(' L');
const pathData = (points) => strokeData(points) + ' Z';

function templateCaptionHtml(entry, part) {
  const lines = part ? entry.caption.slice(part.start, part.end) : entry.caption;
  if (part) {
    const label = entry.gauge ? entry.caption[0] : `Template ${part.number}`;
    if (part.start) lines.unshift(label + ', continued');
    if (part.more) lines.push(label + ' continues on the next page.');
  }
  return `<p class="tpl-caption">${lines.map((line) => `<span>${esc(line)}</span>`).join('')}</p>`;
}

const grainPathHtml = (grain) => (grain.none ? '' : `<path class="tpl-grain" d="${arrowStrokes(grain).map(strokeData).join(' ')}"/>`);
const notchPathHtml = (notches) =>
  (notches && notches.length ? `<path class="tpl-notch" d="${notches.map(strokeData).join(' ')}"/>` : '');

function templateBoxHtml(entry, spot) {
  const box = `<div class="tpl" style="left:${inches(spot.x)}in;top:${inches(spot.y)}in;width:${inches(boxWidth(entry))}in">`;
  const caption = templateCaptionHtml(entry, spot.part);
  if (spot.part?.start) return box + caption + '</div>';
  const w = inches(entry.w), h = inches(entry.h);
  if (entry.gauge) {
    // Only the distance between the two end marks sets the ruler.
    const d = `M0 0 V${h} M0 ${inches(entry.h / 2)} H${w} M${w} 0 V${h}`;
    return box + `<svg class="tpl-gauge" width="${w}in" height="${h}in" viewBox="0 0 ${w} ${h}"><path d="${d}"/></svg>` + caption + '</div>';
  }
  const cutD = entry.cutPath || pathData(entry.cuttingLine);
  const sewD = entry.sewPath || pathData(entry.outline);
  return box +
    `<svg class="tpl-shape" width="${w}in" height="${h}in" viewBox="0 0 ${w} ${h}">` +
    `<path class="tpl-cut" d="${cutD}"/><path class="tpl-sew" d="${sewD}"/>${notchPathHtml(entry.notches)}${grainPathHtml(entry.grain)}</svg>` +
    caption + '</div>';
}

function templateInstructions(seam, hasDirectional) {
  return [
    'Solid line: cut. Dashed line: sew. The ' + esc(F(seam)) + ' seam allowance is included.',
    'For English paper piecing, cut the papers on the dashed line.',
    hasDirectional
      ? 'Arrow: straight grain (single-headed arrow points to the top of a directional print).'
      : 'Arrow: the straight grain, along the selvedge or straight across it.'];
}

const GAUGE_INSTRUCTIONS = [
  'Line up the cutting edge of your ruler with one end mark.',
  'Place tape on the ruler with its edge at the other mark.',
  'Align the tape with the fabric edge and trim the strip before cutting shapes.',
];

// Every page has the 1″ test square. Keep ruler settings on their own sheets
// so the cutting and sewing instructions only appear beside actual templates.
function templateHeadHtml(state, page, pages, kind, instructions) {
  const lines = [`<b>${esc(state.name)}</b>: ${kind}, page ${page} of ${pages}`,
    'Print with Scale and Margins at Default, not Fit to printable area.',
    'Measure the square before you cut: it must be 1″ on each side.',
    ...instructions];
  return `<header class="tpl-head">` +
    `<svg class="tpl-square" width="1in" height="1in" viewBox="0 0 1 1"><rect width="1" height="1"/><text x="0.5" y="0.5">1″</text></svg>` +
    `<p class="tpl-lines">${lines.map((line) => `<span>${line}</span>`).join('')}</p></header>`;
}

// The print markup of the quilt's templates, one <section class="tpl-page"> a page; '' when none prints.
function templatesHtml(guide, state) {
  const list = templates(guide, state), gauges = stripGauges(guide);
  const pieces = templatePages(list), pages = [...pieces, ...templatePages(gauges)];
  const hasDirectional = list.some((entry) => !entry.why && entry.directional);
  const byKey = new Map([...list, ...gauges].map((entry) => [entry.key, entry]));
  return pages.map((spots, i) => {
    const header = i < pieces.length
      ? templateHeadHtml(state, i + 1, pages.length, 'templates', templateInstructions(guide.settings.seam, hasDirectional))
      : templateHeadHtml(state, i + 1, pages.length, 'strip width gauges', GAUGE_INSTRUCTIONS);
    const body = spots.map((spot) => templateBoxHtml(byKey.get(spot.key), spot)).join('');
    return `<section class="tpl-page">${header}<div class="tpl-body">${body}</div></section>`;
  }).join('');
}

export const cuttingTemplates = {
  NOT_PRINTED_REASONS,
  drawnRow,
  templateRowsByKey,
  whysNotPrinted,
  templates,
  templatePages,
  templatesHtml,
};
