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
const inches = (v) => String(Math.round(v * 1e4) / 1e4 + 0);
const strokeData = (points) => 'M' + points.map(([x, y]) => inches(x) + ' ' + inches(y)).join(' L');
const pathData = (points) => strokeData(points) + ' Z';

function templateCaptionHtml(entry, part) {
  const lines = part ? entry.caption.slice(part.start, part.end) : entry.caption;
  if (part?.start) lines.unshift(`Template ${part.number}, continued`);
  if (part?.more) lines.push(`Template ${part.number} continues on the next page.`);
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
  const cutD = entry.cutPath || pathData(entry.cuttingLine);
  const sewD = entry.sewPath || pathData(entry.outline);
  return box +
    `<svg class="tpl-shape" width="${w}in" height="${h}in" viewBox="0 0 ${w} ${h}">` +
    `<path class="tpl-cut" d="${cutD}"/><path class="tpl-sew" d="${sewD}"/>${notchPathHtml(entry.notches)}${grainPathHtml(entry.grain)}</svg>` +
    caption + '</div>';
}

// On every page: the 1″ test square, and the words that say which page it is and how to print, measure and cut. Each
// line is markup.
function templateHeadHtml(state, seam, page, pages, hasDirectional = false) {
  const lines = [`<b>${esc(state.name)}</b>: templates, page ${page} of ${pages}`,
    'Print with Scale and Margins at Default, not Fit to printable area.',
    'Measure the square before you cut: it must be 1″ on each side.',
    'Solid line: cut. Dashed line: sew. The ' + esc(F(seam)) + ' seam allowance is included.',
    'For English paper piecing, cut the papers on the dashed line.',
    hasDirectional
      ? 'Arrow: straight grain (single-headed arrow points to the top of a directional print).'
      : 'Arrow: the straight grain, along the selvedge or straight across it.'];
  return `<header class="tpl-head">` +
    `<svg class="tpl-square" width="1in" height="1in" viewBox="0 0 1 1"><rect width="1" height="1"/><text x="0.5" y="0.5">1″</text></svg>` +
    `<p class="tpl-lines">${lines.map((line) => `<span>${line}</span>`).join('')}</p></header>`;
}

// The print markup of the quilt's templates, one <section class="tpl-page"> a page; '' when none prints.
function templatesHtml(guide, state) {
  const list = templates(guide, state), pages = templatePages(list);
  const hasDirectional = list.some((entry) => !entry.why && entry.directional);
  const byKey = new Map(list.map((entry) => [entry.key, entry]));
  return pages.map((spots, i) => `<section class="tpl-page">${templateHeadHtml(state, guide.settings.seam, i + 1, pages.length, hasDirectional)}` +
    `<div class="tpl-body">${spots.map((spot) => templateBoxHtml(byKey.get(spot.key), spot)).join('')}</div></section>`).join('');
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
