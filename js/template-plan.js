/* Full-size template outlines, grain arrows, caption measurements and page packing.
 * Lengths are in inches. Curves retain their circular arcs as bulge wires. */

import { cutTemplates } from './cut-templates.js';
import { cutPlan } from './cut-plan.js';
import { geo } from './geometry.js';
import { guideFields } from './guide-fields.js';

const {
  NO_FABRIC_LETTER,
  EPS,
  F,
  templateSize,
  andList,
  isTemplateRow,
} = guideFields;

// Reasons given in the template check when a drawing cannot be printed.
const NOT_PRINTED_REASONS = Object.freeze({
  tooBig: 'too big for one page',
  overlaps: 'its seam allowance overlaps itself',
});

// A page fits Letter and A4 inside the 12 mm print margins. These dimensions
// match the template pages in css/styles.css so the pattern stays full size.
const PAGE_WIDTH = 7.25;
const PAGE_HEIGHT = 9.75;
const HEAD_HEIGHT = 1.25;
// The templates' part of the page, under the head: 8.5″.
const BODY_HEIGHT = PAGE_HEIGHT - HEAD_HEIGHT;
// Leave room even under the tallest cutting line for a caption and a continuation notice.
const TALLEST_TEMPLATE = 7.5;
const TEMPLATE_GAP = 0.2;
// A box is at least this wide, so its caption lines fit at 8 pt; the drawing keeps its own width.
const NARROWEST_BOX = 3;
const CAPTION_PADDING = 0.08;
const TEXT_LINE = 0.16;
const NO_GRAIN_ARROW = {
  angles: 'No grain arrow: the pieces lie at different angles',
  room: 'No grain arrow: no room inside the sewing line',
};

// A template is drawn from its first row that is not reversed: the cut plan makes the first piece of a key its plain
// hand, so every key has one.
const drawnRow = (keyRows) => keyRows.find((row) => !row.reversed);

// The template rows by recipe key, in the order their keys first come.
function templateRowsByKey(rows) {
  const byKey = new Map();
  for (const row of rows.filter(isTemplateRow)) {
    if (byKey.has(row.recipe.key)) byKey.get(row.recipe.key).push(row);
    else byKey.set(row.recipe.key, [row]);
  }
  return byKey;
}

// The cut plan has already chosen the drawing and sized the blank on grain.
// Page limits apply to the paper orientation, not the rotated fabric blank.
function whyNotPrinted({ cuttingLine, w, h }) {
  if (!cuttingLine) return 'overlaps';
  return w > PAGE_WIDTH || h > TALLEST_TEMPLATE ? 'tooBig' : '';
}

// When no page fits, the quilter needs typed dimensions or explicit
// sewing-line coordinates. A bounding box alone cannot define a pattern.
// Include an eight-corner Snowball base. Beyond this, require a pattern
// instead of asking the quilter to recreate a complex outline from a list.
const MAX_MANUAL_CORNERS = 8;
// Typed dimensions omit the orientation of the outline on a print.
// Draft those pieces in the same fabric coordinates that sized the blank.
function manualMethod({ measures, directional, drawing }) {
  if (!drawing.cuttingLine) return 'pattern';
  if (measures.length && !directional) return 'dimensions';
  return drawing.sewWire || drawing.outline.length > MAX_MANUAL_CORNERS || drawing.flats
    ? 'pattern' : 'points';
}

function needsPattern(recipe) {
  return !!whyNotPrinted(recipe.drawing) && manualMethod(recipe) === 'pattern';
}

function printInfo(templateRows) {
  const templateWhys = new Map(), printGrains = new Map();
  for (const [key, rows] of templateRows) {
    const { drawing, directional } = drawnRow(rows).recipe;
    const why = whyNotPrinted(drawing);
    templateWhys.set(key, why);
    if (!why && directional) printGrains.set(key, drawing.grain);
  }
  return { templateWhys, printGrains };
}

// Each template's pieces by fabric letter, in the guide's fabric order, from rows of one template key.
function countsByLetter(keyRows, letters) {
  const counts = new Map();
  for (const row of keyRows) {
    const letter = letters.get(row.fabricId);
    counts.set(letter, (counts.get(letter) || 0) + row.count);
  }
  return [...counts].map(([letter, count]) => ({ letter, count }));
}

// One entry per template key among the guide's rows (guide: build(state)), in the order first met: { key, name, size,
// outline, cuttingLine, w, h, flats, why, plain, turned, grain, captionLines }. plain and turned count the pieces cut
// with the template face up and turned over, as [{ letter, count }]; a count includes Make copies. grain is the arrow,
// as the cutting plan gives it; captionLines counts the lines templateCaption gives.
function templates(guide) {
  const templateRows = templateRowsByKey(guide.fabrics.flatMap((f) => f.rows));
  if (!templateRows.size) return [];
  const seam = guide.settings.seam;
  const letters = new Map(guide.fabrics.map((f) => [f.fabricId, f.letter]));
  return [...templateRows].map(([key, keyRows]) => {
    const recipe = drawnRow(keyRows).recipe, { drawing } = recipe;
    const entry = {
      key, name: recipe.name, size: templateSize(recipe), ...drawing, why: whyNotPrinted(drawing),
      ...(recipe.directional ? { directional: true } : {}),
      plain: countsByLetter(keyRows.filter((row) => !row.reversed), letters),
      turned: countsByLetter(keyRows.filter((row) => row.reversed), letters),
    };
    const caption = templateCaption(entry, seam);
    return { ...entry, caption, captionLines: caption.length };
  });
}

// At 8pt the caption has 9 em per inch. Allow ¾ em per character including
// the prefix and separators. Keep each item whole and repeat the prefix.
function listLines(prefix, items, width) {
  const lines = [], budget = Math.floor(width * 12);
  let run = [];
  for (const item of items) {
    if (run.length && prefix.length + andList([...run, item]).length > budget) {
      lines.push(prefix + andList(run));
      run = [];
    }
    run.push(item);
  }
  if (run.length) lines.push(prefix + andList(run));
  return lines;
}

function countLines(prefix, counts, width) {
  const items = counts.map(({ letter, count }) => count + (letter === NO_FABRIC_LETTER ? ' with no fabric yet' : ' in ' + letter));
  return listLines(prefix, items, width);
}

// Allow up to 7″ between the end marks. A patch that does not fit across
// the fabric has no strip cutting instructions in the guide.
const fitsStripGauge = (width) => Number.isFinite(width) && width > 0 && width <= 7;
// Only cuts with a second, independent ruler measurement need another gauge.
const hasSliceGauge = r => (r?.name === 'parallelogram' || r?.name === 'half hexagon') && fitsStripGauge(r.spacing) &&
  !cutPlan.isMultiple(r.spacing, cutPlan.eighthInch);
const hasStripGauge = row => !row.tooBig && (fitsStripGauge(row.recipe?.trimStrip) || hasSliceGauge(row.recipe));

// A single setting on the ruler serves all cuts with the same printed width.
// Name the shape as well as the row so a loose gauge can be identified at the cutting table.
function stripGauges(guide) {
  const widths = new Map();
  function add(value, label, name, ref) {
    const w = geo.round(value), key = 'gauge|' + label + '|' + w;
    if (!widths.has(key)) widths.set(key, { key, w, label, shapes: new Map() });
    const { shapes } = widths.get(key);
    if (!shapes.has(name)) shapes.set(name, []);
    shapes.get(name).push(ref);
  }
  for (const fabric of guide.allocations.fabrics) {
    for (const { ref, source } of fabric.rows) {
      if (!hasStripGauge(source)) continue;
      const { recipe } = source, row = fabric.letter === NO_FABRIC_LETTER ? 'no fabric yet' : ref;
      if (fitsStripGauge(recipe.trimStrip)) add(recipe.trimStrip, 'strip width', recipe.name, row);
      if (hasSliceGauge(recipe)) add(recipe.spacing, recipe.name === 'half hexagon' ? 'long edge' : 'slice width', recipe.name, row);
    }
  }
  return [...widths.values()].map(({ key, w, label, shapes }) => {
    const caption = [cutPlan.formatTarget(w) + ' ' + label];
    for (const [name, refs] of shapes) {
      caption.push(...listLines('For ' + name + 's · ', refs, boxWidth({ w })));
    }
    return { key, gauge: true, w, h: 0.5, caption, captionLines: caption.length };
  });
}

// A custom name may be an unbroken string. Reserve extra space for wide
// capitals and non-Latin characters, and prefer a word boundary when possible.
function titleLines(name, size, width) {
  const lines = [];
  const limit = width * 9;
  const advance = (c) => /[il.,() ]/.test(c) ? 0.4 : /[a-z0-9]/.test(c) && !/[mw]/.test(c) ? 0.7 : 1.15;
  let line = '', em = 0;
  for (const word of [...String(name ?? 'Template').split(/\s+/), '(' + size + ')']) {
    const length = [...word].reduce((sum, c) => sum + advance(c), 0);
    if (line && em + 0.4 + length > limit) {
      lines.push(line);
      line = '';
      em = 0;
    }
    if (line) { line += ' '; em += 0.4; }
    for (const c of word) {
      if (em + advance(c) > limit) {
        lines.push(line);
        line = '';
        em = 0;
      }
      line += c;
      em += advance(c);
    }
  }
  return [...lines, line];
}

const flatsText = (flats, seam) => (flats === 1 ? 'Point cut flat: the sewing lines meet ' + F(seam) + ' in from it'
  : 'Points cut flat: the sewing lines meet ' + F(seam) + ' in from each');

// These exact lines are used for both packing and printing.
function templateCaption(entry, seam) {
  const width = boxWidth(entry);
  const lines = [
    ...titleLines(entry.name, entry.size, width),
    ...countLines('Cut ', entry.plain, width),
    ...countLines('Turned over: ', entry.turned, width),
  ];
  if (entry.flats) lines.push(flatsText(entry.flats, seam));
  if (entry.grain.none) lines.push(NO_GRAIN_ARROW[entry.grain.none]);
  if (entry.directional) lines.push(entry.grain.none ? 'Directional print: keep upright.' : 'Directional print: arrow points up.');
  return lines;
}

// A box holds a template's drawing and its caption under it.
const boxWidth = (entry) => Math.max(entry.w, NARROWEST_BOX);
const boxHeight = (entry) => entry.h + CAPTION_PADDING + TEXT_LINE * entry.captionLines;

// The pages of templates, as [[{ key, x, y }]] in inches from the top left of each page's body, for the entries (each
// { key, w, h, captionLines }) with no why. Boxes go first fit by decreasing height, ties in the entries' order: on the
// first shelf of any page that is at least as tall and has room across; else on a new shelf under the last shelf of
// the first page with room down; else on a new page. A shelf is as tall as its first box.
function templatePages(list) {
  const printable = list.filter((entry) => !entry.why);
  const boxes = printable
    .map((entry, order) => ({ key: entry.key, order, w: boxWidth(entry), h: boxHeight(entry) }))
    .sort((a, b) => b.h - a.h || a.order - b.order);
  const pages = [], continued = [];
  for (const box of boxes) {
    // An extensive fabric list can outgrow even an empty page. Keep the
    // drawing at full scale and its remaining instructions directly after it.
    if (box.h > BODY_HEIGHT + EPS) {
      continued.push(...continuedPages(printable[box.order], box.order + 1));
      continue;
    }
    if (!placeOnShelf(pages, box) && !placeOnNewShelf(pages, box)) pages.push(newPage(box));
  }
  return [...continued, ...pages.map((page) => page.spots)];
}

function continuedPages(entry, number) {
  const pages = [];
  let start = 0;
  while (start < entry.captionLines) {
    const height = BODY_HEIGHT - CAPTION_PADDING - (start ? TEXT_LINE : entry.h);
    const capacity = Math.floor(height / TEXT_LINE);
    if (capacity < 2) throw new RangeError('Template leaves no room for instructions');
    const more = start + capacity < entry.captionLines;
    const end = more ? start + capacity - 1 : entry.captionLines;
    pages.push([{ key: entry.key, x: 0, y: 0, part: { number, start, end, more } }]);
    start = end;
  }
  return pages;
}

// A shelf is { y, h, right }, right where its last box ends; a page { shelves, spots }.
function startShelf(page, box, y) {
  page.shelves.push({ y, h: box.h, right: box.w });
  page.spots.push({ key: box.key, x: 0, y });
}

function placeOnShelf(pages, box) {
  const fits = (shelf) => box.h <= shelf.h + EPS && shelf.right + TEMPLATE_GAP + box.w <= PAGE_WIDTH + EPS;
  for (const page of pages) {
    const shelf = page.shelves.find(fits);
    if (shelf) {
      page.spots.push({ key: box.key, x: shelf.right + TEMPLATE_GAP, y: shelf.y });
      shelf.right += TEMPLATE_GAP + box.w;
      return true;
    }
  }
  return false;
}

function placeOnNewShelf(pages, box) {
  for (const page of pages) {
    const last = page.shelves[page.shelves.length - 1], y = last.y + last.h + TEMPLATE_GAP;
    if (y + box.h <= BODY_HEIGHT + EPS) {
      startShelf(page, box, y);
      return true;
    }
  }
  return false;
}

function newPage(box) {
  const page = { shelves: [], spots: [] };
  startShelf(page, box, 0);
  return page;
}

export const templatePlan = {
  NOT_PRINTED_REASONS,
  drawnRow,
  templateRowsByKey,
  printInfo,
  manualMethod,
  needsPattern,
  fitsStripGauge,
  hasStripGauge,
  hasSliceGauge,
  stripGauges,
  templates,
  templatePages,
  templateCaption,
  boxWidth,
  arrowStrokes: cutTemplates.arrowStrokes,
};
