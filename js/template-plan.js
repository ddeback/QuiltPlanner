/* Full-size template outlines, grain arrows, caption measurements and page packing.
 * Lengths are in inches. Curves retain their circular arcs as bulge wires. */

import { blockMath } from './block-math.js';
import { cutPlan } from './cut-plan.js';
import { geo } from './geometry.js';
import { guideFields } from './guide-fields.js';

const {
  NO_FABRIC_LETTER,
  EPS,
  F,
  templateSize,
  andList,
  isFlipped,
  isTemplateRow,
  placedPieces,
  pieceOutlineInPrint,
} = guideFields;

// A template's why it is not printed (templateDrawing's why), as the template check words it.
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
// The grain arrow is at most 2″ long, else 0.6 of the shorter side of the outline's box; its heads reach 0.08″ back
// from each tip and 0.06″ to each side.
const LONGEST_ARROW = 2;
const ARROW_SHARE = 0.6;
const ARROW_HEAD_BACK = 0.08;
const ARROW_HEAD_ASIDE = 0.06;
// Two pieces' arrows agree within this many degrees, measured round the 90° circle.
const SAME_GRAIN = 0.5;
// The outline fit lays every corner within this share of the drawn outline's longer box side.
const FIT_SHARE = 0.001;
const QUARTER_TURNS = [0, 90, 180, 270];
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

// The piece a template key is drawn from, with its shape: the first piece of its first row that is not reversed.
const drawnPiece = (keyRows, placed) => placed.get(drawnRow(keyRows).pieceIds[0]);

// Each template key's drawing, by key, from templateRows (templateRowsByKey's): { outline, cuttingLine, w, h, flats, why },
// as templateDrawing gives it.
function templateDrawings(templateRows, placed, seam) {
  return new Map([...templateRows].map(([key, keyRows]) => {
    const row = drawnRow(keyRows), { piece, shape, fabric } = placed.get(row.pieceIds[0]);
    return [key, templateDrawing(piece, shape, seam, Boolean(row.directional), fabric)];
  }));
}

// Border assembly uses the same direction cue as the page. A printable
// outline can still be too narrow for the single-headed print arrow.
const printGrain = (outline) => grainArrow(outline, 0, true) || { none: 'room' };

function printInfo(templateRows, state, seam) {
  const templateWhys = new Map(), printGrains = new Map();
  if (templateRows.size) {
    for (const [key, drawing] of templateDrawings(templateRows, placedPieces(state), seam)) {
      templateWhys.set(key, drawing.why);
      if (!drawing.why && templateRows.get(key).some((row) => row.directional))
        printGrains.set(key, printGrain(drawing.outline));
    }
  }
  return { templateWhys, printGrains };
}

const whysNotPrinted = (rows, state, seam) => printInfo(rows, state, seam).templateWhys;

// A piece's template as the quilter sees it: its shape's clean outline at its scale, mirrored when it is flipped, with no
// turn (or upright in print space for a directional fabric). outline is the sewing line and cuttingLine that moved out by
// the seam allowance, both shifted so the cutting line's box (w × h) starts at 0, 0. Where the seam allowance overlaps
// itself there is no cutting line: cuttingLine is null and the outline sits at its own box. why: '' when it prints, else
// 'overlaps' or 'tooBig'.
function templateDrawing(piece, shape, seam, directional = false, fabric = null) {
  const across = isFlipped(piece) ? -1 : 1;
  const outline = directional
    ? pieceOutlineInPrint(piece, shape, fabric)
    : scaledOutline(piece, shape).map(([x, y]) => [x * across, y]);
  const sewWire = cutPlan.templateWire(piece, shape, directional ? fabric : null);
  const { cutting, cutBulge, box } = cutPlan.templateLines(outline, seam, sewWire);
  const fromCorner = ([x, y]) => [x - box.minX, y - box.minY];
  const shiftWire = (w) => w.map(({ p, bulge }) => ({ p: fromCorner(p), bulge }));
  return {
    outline: outline.map(fromCorner),
    cuttingLine: cutting ? cutting.points.map(fromCorner) : null,
    ...(cutBulge ? {
      sewWire: shiftWire(sewWire),
      cutWire: shiftWire(cutBulge.wire),
      notches: cutBulge.notches.map(([a, b]) => [fromCorner(a), fromCorner(b)]),
    } : {}),
    w: box.w,
    h: box.h,
    flats: cutBulge ? cutBulge.flats : (cutting ? cutting.flats : 0),
    why: whyNotPrinted(cutting, box),
  };
}

// The piece's shape's clean outline at the piece's scale.
function scaledOutline(piece, shape) {
  const scale = geo.pieceScale(piece);
  return cutPlan.cleanOutline(shape.points).map(([x, y]) => [x * scale, y * scale]);
}

function whyNotPrinted(cutting, box) {
  if (!cutting) return 'overlaps';
  return box.w > PAGE_WIDTH || box.h > TALLEST_TEMPLATE ? 'tooBig' : '';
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
// as templateGrain gives it; captionLines counts the lines templateCaption gives.
function templates(guide, state) {
  const templateRows = templateRowsByKey(guide.fabrics.flatMap((f) => f.rows));
  if (!templateRows.size) return [];
  const seam = guide.settings.seam;
  const letters = new Map(guide.fabrics.map((f) => [f.fabricId, f.letter]));
  const placed = placedPieces(state), turnOf = blockMath.blockTurnOf(state);
  const drawings = templateDrawings(templateRows, placed, seam);
  return [...templateRows].map(([key, keyRows]) => {
    const recipe = drawnRow(keyRows).recipe, drawing = drawings.get(key);
    const entry = {
      key, name: recipe.name, size: templateSize(recipe), ...drawing,
      ...(recipe.directional ? { directional: true } : {}),
      plain: countsByLetter(keyRows.filter((row) => !row.reversed), letters),
      turned: countsByLetter(keyRows.filter((row) => row.reversed), letters),
      grain: guide.printGrains?.get(key) || templateGrain(keyRows, placed, drawing.outline, turnOf),
    };
    const caption = templateCaption(entry, seam);
    return { ...entry, caption, captionLines: caption.length };
  });
}

// ---- the grain arrow
// The arrow of the template drawn with outline (its sewing line, in drawing coordinates) for the pieces of keyRows:
// { angle, at, length }, the angle in degrees from the template's up–down, 0 up to 90; or { none: 'angles' } when no one
// arrow lies on the straight grain of every piece, or { none: 'room' } when it does not fit inside the sewing line.
// turnOf(piece) is the turn of the piece's placed block (blockMath.blockTurnOf): a linked piece is read in its block's
// own frame, since a block is sewn with its pieces' grain along its own sides, however it is set (design call D3-21).
function templateGrain(keyRows, placed, outline, turnOf) {
  if (keyRows.some((row) => row.directional)) return printGrain(outline);
  const angle = sharedGrainAngle(keyRows, placed, turnOf);
  if (angle === null) return { none: 'angles' };
  return grainArrow(outline, angle) || { none: 'room' };
}

// The angle every piece cut with the template shares: the drawn piece's, when each piece's lies within SAME_GRAIN of it
// round the 90° circle; else null. Null too when a piece's shape cannot be laid on the drawn shape, and when an achiral
// shape's pieces come in both hands but its mirror line is not at a multiple of 45° to its up–down: its other hand, cut
// face up, is the outline turned by other than a quarter turn, so no one arrow lies on the grain of both.
function sharedGrainAngle(keyRows, placed, turnOf) {
  const drawn = drawnPiece(keyRows, placed), chiral = drawnRow(keyRows).recipe.chiral;
  const poses = drawnShapePoses(drawn, keyRows.flatMap((row) => row.pieceIds).map((id) => placed.get(id)), turnOf);
  if (!poses) return null;
  const drawnFlipped = isFlipped(drawn.piece);
  const angleOf = (pose) => grainAngle(pose, chiral, drawnFlipped);
  const angle = angleOf(poseOf(drawn.piece, AS_DRAWN, turnOf(drawn.piece)));
  if (!poses.every((pose) => apartRoundNinety(angleOf(pose), angle) <= SAME_GRAIN)) return null;
  if (!chiral && inBothHands(poses) && !hasSquareMirrorLine(drawn.shape)) return null;
  return angle;
}

// Degrees brought into 0 up to 90: the straight grain runs either way, along the selvedge or across it.
const roundNinety = (deg) => geo.normAngle(deg) % 90;
// How far apart two angles lie round the 90° circle: 89.8 and 0.1 are 0.3 apart.
const apartRoundNinety = (a, b) => {
  const apart = roundNinety(a - b);
  return Math.min(apart, 90 - apart);
};
const inBothHands = (poses) => new Set(poses.map((pose) => pose.flipX * pose.flipY < 0)).size > 1;

// The angle from the template's up–down to the quilt's for a piece of the drawn shape in pose { rotation, flipX, flipY }.
// A chiral template takes the quilt's up–down (0, 1) into the piece's shape frame, undoing M.rotate and the flips, and
// mirrors it only when the drawn piece is flipped: a reversed piece is cut with the template turned over, which carries
// the arrow with it. An achiral template is never turned over, so its arrow follows the piece's turn alone.
function grainAngle(pose, chiral, drawnFlipped) {
  if (!chiral) return roundNinety(pose.rotation);
  const turn = (pose.rotation * Math.PI) / 180;
  const across = Math.sin(turn) / pose.flipX, down = Math.cos(turn) / pose.flipY;
  return roundNinety((Math.atan2(drawnFlipped ? -across : across, down) * 180) / Math.PI);
}

// The fit of a piece of the drawn shape itself: no turn, no mirror.
const AS_DRAWN = { alpha: 0, mirrored: false };

// Each of pieces ({ piece, shape }) read as a piece of the drawn shape, by the fit of its shape's outline (outlineFit,
// once a shape), in its placed block's frame (turnOf, as templateGrain takes it): [{ rotation, flipX, flipY }]; null
// when a shape has no fit, a key shared by rounding alone.
function drawnShapePoses(drawn, pieces, turnOf) {
  const drawnOutline = scaledOutline(drawn.piece, drawn.shape);
  const fits = new Map([[drawn.shape.id, AS_DRAWN]]);
  const poses = [];
  for (const { piece, shape } of pieces) {
    if (!fits.has(shape.id)) fits.set(shape.id, outlineFit(drawnOutline, scaledOutline(piece, shape)));
    const fit = fits.get(shape.id);
    if (!fit) return null;
    poses.push(poseOf(piece, fit, turnOf(piece)));
  }
  return poses;
}

// A piece read as a piece of the drawn shape, whose outline its own shape's is after the fit: turned flipX · flipY · α
// more (a flip turns the other way), and turned over again across when the fit mirrors. turn, its placed block's,
// is taken off its rotation; its flips are read as they are, since a placed block's mirror is already in them and a
// template's other hand is counted from the piece's own (design call D3-21).
function poseOf(piece, fit, turn = 0) {
  const flipX = cutPlan.flipSign(piece.flipX), flipY = cutPlan.flipSign(piece.flipY);
  return { rotation: geo.normAngle((piece.rotation || 0) - turn + flipX * flipY * fit.alpha), flipX: fit.mirrored ? -flipX : flipX, flipY };
}

// The rigid map that lays the drawn outline on another (each clean, at its piece's scale): { alpha, mirrored }, a
// clockwise turn alpha (the sense of a piece's rotation, 0 up to 360) after a left-to-right mirror when mirrored. Face up
// wins over mirrored, then the smallest turn. Null when none lays every corner within FIT_SHARE of the drawn outline's
// longer box side.
function outlineFit(drawnOutline, otherOutline) {
  if (drawnOutline.length !== otherOutline.length) return null;
  const box = geo.bounds(drawnOutline), near = FIT_SHARE * Math.max(box.w, box.h);
  for (const mirrored of [false, true]) {
    const from = mirrored ? drawnOutline.map(([x, y]) => [-x, y]) : drawnOutline;
    const turns = cornerWalks(otherOutline).map((onto) => turnOnto(from, onto, near)).filter((turn) => turn !== null);
    if (turns.length) return { alpha: Math.min(...turns), mirrored };
  }
  return null;
}

// The outline walked from each corner, each way round.
function cornerWalks(points) {
  const fromCorner = (list, start) => list.slice(start).concat(list.slice(0, start));
  const reversed = points.slice().reverse();
  return points.flatMap((_, start) => [fromCorner(points, start), fromCorner(reversed, start)]);
}

// The turn (0 up to 360) that, with a shift, carries from's first edge onto onto's and every corner of from onto onto's
// corner of the same place, each within near; null when a corner lands further.
function turnOnto(from, onto, near) {
  const edgeAngle = ([a, b]) => (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
  const turn = edgeAngle(onto) - edgeAngle(from);
  const shift = [onto[0][0] - from[0][0], onto[0][1] - from[0][1]];
  const lands = from.every((point, i) => {
    const [x, y] = geo.rotateAround(point, from[0], turn);
    return Math.hypot(x + shift[0] - onto[i][0], y + shift[1] - onto[i][1]) <= near;
  });
  return lands ? geo.normAngle(turn) : null;
}

// Whether the shape's outline mirrored left to right is the outline turned a quarter turn or none: its mirror line lies at
// a multiple of 45° to its up–down. Read at scale 1, since the outlines are compared within 0.001″ and a large piece
// would miss that by rounding alone.
function hasSquareMirrorLine(shape) {
  const clean = cutPlan.cleanOutline(shape.points), outline = geo.normalize(clean);
  const mirrored = clean.map(([x, y]) => [-x, y]);
  return QUARTER_TURNS.some((turn) =>
    geo.sameOutlineFromAnyCorner(geo.normalize(mirrored.map((point) => geo.rotateAround(point, [0, 0], turn))), outline));
}

// The arrow at angle through the outline's area centroid, else its box's centre, whichever first lies inside it; as long
// as LONGEST_ARROW or ARROW_SHARE of the box's shorter side, halved once when a tip or a head end falls outside the
// sewing line. { angle, at, length }, or null when no centre lies inside, or neither length fits.
function grainArrow(outline, angle, directional = false) {
  const box = geo.bounds(outline), inside = (point) => geo.pointInPolygon(point, outline);
  const at = [areaCentroid(outline), [box.minX + box.w / 2, box.minY + box.h / 2]].find(inside);
  if (!at) return null;
  const longest = Math.min(LONGEST_ARROW, ARROW_SHARE * Math.min(box.w, box.h));
  const length = [longest, longest / 2].find((len) => arrowStrokes({ angle, at, length: len, directional }).flat().every(inside));
  if (length === undefined) return null;
  return directional ? { angle, at, length, directional: true } : { angle, at, length };
}

function areaCentroid(points) {
  const area = geo.signedArea(points);
  let x = 0, y = 0;
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length], cross = p[0] * q[1] - q[0] * p[1];
    x += (p[0] + q[0]) * cross;
    y += (p[1] + q[1]) * cross;
  });
  return [x / (6 * area), y / (6 * area)];
}

// The arrow's strokes, each a list of points: the shaft from tip to tip, through at along (sin angle, cos angle), and at
// each tip its head, ARROW_HEAD_BACK back from it and ARROW_HEAD_ASIDE to each side.
function arrowStrokes({ angle, at, length, directional = false }) {
  const turn = (angle * Math.PI) / 180, along = [Math.sin(turn), Math.cos(turn)], aside = [along[1], -along[0]];
  const step = (point, ahead, side) => [point[0] + along[0] * ahead + aside[0] * side, point[1] + along[1] * ahead + aside[1] * side];
  const tips = [1, -1].map((way) => step(at, (way * length) / 2, 0));
  const heads = tips.map((tip, i) => {
    const back = (i ? 1 : -1) * ARROW_HEAD_BACK;
    return [step(tip, back, ARROW_HEAD_ASIDE), tip, step(tip, back, -ARROW_HEAD_ASIDE)];
  });
  return directional ? [tips, heads[1]] : [tips, ...heads];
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
const hasStripGauge = (row) => !row.tooBig && fitsStripGauge(row.recipe?.trimStrip);

// A single setting on the ruler serves all cuts with the same printed width.
// Name the shape as well as the row so a loose gauge can be identified at the cutting table.
function stripGauges(guide) {
  const widths = new Map();
  for (const fabric of guide.allocations.fabrics) {
    for (const { ref, source } of fabric.rows) {
      if (!hasStripGauge(source)) continue;
      const { recipe } = source;
      const w = geo.round(recipe.trimStrip);
      if (!widths.has(w)) widths.set(w, new Map());
      const shapes = widths.get(w);
      if (!shapes.has(recipe.name)) shapes.set(recipe.name, []);
      shapes.get(recipe.name).push(fabric.letter === NO_FABRIC_LETTER ? 'no fabric yet' : ref);
    }
  }
  return [...widths].map(([w, shapes]) => {
    const caption = [cutPlan.formatTarget(w) + ' strip width'];
    for (const [name, refs] of shapes) {
      caption.push(...listLines('For ' + name + 's · ', refs, boxWidth({ w })));
    }
    return { key: 'gauge|' + w, gauge: true, w, h: 0.5, caption, captionLines: caption.length };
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
  whysNotPrinted,
  printInfo,
  fitsStripGauge,
  hasStripGauge,
  stripGauges,
  templates,
  templatePages,
  templateCaption,
  boxWidth,
  arrowStrokes,
};
