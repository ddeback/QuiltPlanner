/* Piece outlines, strip bands and precuts drawn to scale. */

import { cutPlan } from './cut-plan.js';
import { geo } from './geometry.js';
import { guideFields } from './guide-fields.js';
import { yardage } from './yardage.js';

const { cutsInLastStrip } = yardage;
const { EPS, isPrecutSquare, isBindingRow, isTemplateRow, isFlipped, stripLean,
  placedPieces, pieceOutlineInPrint, bandsOf } = guideFields;

// ---------------------------------------------------------------- outline picture
const svgNumber = (v) => String(Math.round(v * 1000) / 1000 + 0);
// Room round an outline picture, as a share of its longer side.
const OUTLINE_PADDING = 0.06;

// The outline as the quilter sees it; mirrored draws the other hand, with the viewBox moved onto the mirrored x range.
// Optional `wire` renders exact SVG circular arcs ('A') instead of polygonal chord segments.
function outlineSvg(points, mirrored, wire = null) {
  const b = wire ? geo.bulgeWireBounds(wire) : geo.bounds(points), pad = Math.max(b.w, b.h) * OUTLINE_PADDING;
  const left = (mirrored ? -b.maxX : b.minX) - pad;
  const box = [left, b.minY - pad, b.w + 2 * pad, b.h + 2 * pad].map(svgNumber).join(' ');
  const d = wire ? geo.bulgeWireToSvgPath(wire, 3) : 'M' + points.map(([x, y]) => svgNumber(x) + ' ' + svgNumber(y)).join(' L') + ' Z';
  const path = `<path d="${d}"/>`;
  return `<svg class="cg-outline" viewBox="${box}" aria-hidden="true">${mirrored ? `<g transform="scale(-1 1)">${path}</g>` : path}</svg>`;
}

// Each template row's outline is drawn from its first piece's own shape; directional rows draw in upright print space.
function outlineFinder(state, fabrics) {
  const placed = placedPieces(state, fabrics);
  return (row) => {
    if (!isTemplateRow(row)) return '';
    const { piece, shape, fabric } = placed.get(row.pieceIds[0]);
    if (row.directional) {
      const points = pieceOutlineInPrint(piece, shape, fabric);
      return points ? outlineSvg(points, false, cutPlan.templateWire(piece, shape, fabric)) : '';
    }
    const scale = geo.pieceScale(piece);
    const clean = shape && cutPlan.cleanOutline(geo.designShape(shape).points, scale);
    if (!clean) return '';
    const points = clean.map(([x, y]) => [x * scale, y * scale]);
    return outlineSvg(points, isFlipped(piece), cutPlan.templateWire({ scale }, shape));
  };
}

// ---------------------------------------------------------------- strip picture
// A row's strip drawn to scale, in inches: its own cuts, cuts reserved for later rows, what is trimmed and what is left
// over. The row's text carries every number, so the picture has none and a screen reader skips it. Only plain SVG
// shapes, fills and strokes: an id-based paint would resolve to the hidden dialog's copy when the guide prints, and a
// CSS background is dropped with background graphics off (Call C-7).

// The room between a full strip and the last strip drawn below it.
const BAND_GAP = 1;
// Cap strip pictures at 400″ tall so degenerate directional strips cannot blow up the SVG viewBox.
const MAX_STRIP_PICTURE_HEIGHT = 400;

// A template has its outline; a joined row, a row too big and the binding have no strip of cuts to show; a row that
// took all its cuts from saved ends has no strip of its own.
const hasStripPicture = (row) => !isBindingRow(row) && row.recipe.kind !== 'template' && !row.join && !row.tooBig && row.strips > 0 &&
  row.stripHeight <= MAX_STRIP_PICTURE_HEIGHT;

// The widest band the guide draws: every picture is drawn at one scale, its band's width a share of this one's.
function widestBand(guide) {
  let width = 0;
  for (const fabric of guide.fabrics) {
    for (const row of fabric.rows) if (hasStripPicture(row)) width = Math.max(width, row.width);
  }
  return width;
}

const point = (x, y) => svgNumber(x) + ' ' + svgNumber(y);
const rectSvg = (cls, x, y, w, h) => `<rect class="${cls}" x="${svgNumber(x)}" y="${svgNumber(y)}" width="${svgNumber(w)}" height="${svgNumber(h)}"/>`;
const pathLine = ([x1, y1], [x2, y2]) => 'M' + point(x1, y1) + ' L' + point(x2, y2);

// An angled strip's n cuts are n + 1 lines, line k running from the strip's foot at k × advance to its top lead further
// on. Where the pieces alternate, every other line runs from the top instead, so the cuts zigzag; a parallelogram whose
// words say it leans left leans each line the other way (stripLean). Returns the path and where the last line ends.
function angledCutsSvg(row, n, y) {
  const r = row.recipe, foot = y + (r.trimStrip ?? row.stripHeight), isLeaningLeft = stripLean(row) === 'left', lines = [];
  for (let k = 0; k <= n; k++) {
    const x = k * r.advance, isBackward = (r.alternates && k % 2 === 1) !== isLeaningLeft;
    lines.push(isBackward ? pathLine([x, y], [x + r.lead, foot]) : pathLine([x, foot], [x + r.lead, y]));
  }
  return { svg: `<path class="cg-cut" d="${lines.join(' ')}"/>`, end: n * r.advance + r.lead };
}

// A square cut into triangles shows the diagonals it is cut on.
function diagonalsSvg(x, y, side, diagonal) {
  const lines = [pathLine([x, y + side], [x + side, y])];
  if (diagonal === 'twice') lines.push(pathLine([x, y], [x + side, y + side]));
  return `<path class="cg-diag" d="${lines.join(' ')}"/>`;
}

// A square or rectangle's n cuts side by side from the strip's start, each `along` wide. Returns them and where the
// last one ends.
function squareCutsSvg(row, n, y) {
  const r = row.recipe, along = yardage.alongStrip(row), parts = [];
  for (let k = 0; k < n; k++) {
    parts.push(rectSvg('cg-cut', k * along, y, along, row.stripHeight));
    if (r.kind === 'square-cut') parts.push(diagonalsSvg(k * along, y, along, r.diagonal));
  }
  return { svg: parts.join(''), end: n * along };
}

const ownCutsSvg = (row, n, y) => (row.recipe.kind === 'strip' ? angledCutsSvg : squareCutsSvg)(row, n, y);

// One give segment's cuts on a band, in columns from `from`: each column holds as many as fit across the strip from
// top down. When another give segment follows to the right, `trimWidth` trims only this segment's columns; for the
// last (or sole) segment on the band, `trimWidth` reaches `row.width` as single-taker strips do.
function givenSegmentSvg(row, g, given, from, y, isLastSegment) {
  const perColumn = cutPlan.fitsAcross(g.endH, g.cutH), bottom = g.trimTo === null ? row.stripHeight : g.trimTo;
  const parts = [], left = [];
  const end = from + Math.ceil(given / perColumn) * g.cutW;
  const trimEnd = isLastSegment ? row.width : end;
  for (let column = 0; column * perColumn < given; column++) {
    const x = from + column * g.cutW, inColumn = Math.min(perColumn, given - column * perColumn);
    for (let k = 0; k < inColumn; k++) {
      const top = y + k * g.cutH;
      parts.push(rectSvg('cg-give', x, top, g.cutW, g.cutH));
      // A solid dot reads even on monochrome copies without background fills.
      const radius = Math.min(0.27, g.cutW / 5, g.cutH / 5);
      parts.push(`<circle class="cg-reserved" cx="${svgNumber(x + g.cutW / 2)}" cy="${svgNumber(top + g.cutH / 2)}" r="${svgNumber(radius)}"/>`);
    }
    if (bottom - inColumn * g.cutH > EPS) left.push({ x, y: y + inColumn * g.cutH, w: g.cutW, h: bottom - inColumn * g.cutH });
  }
  if (g.trimTo !== null && trimEnd - from > EPS) {
    parts.push(rectSvg('cg-trim', from, y + g.trimTo, trimEnd - from, row.stripHeight - g.trimTo));
  }
  return { svg: parts.join(''), left, end, bottom };
}

// One strip at y: its outline, its own cuts and each give segment left to right. left: the rectangles left over.
function bandSvg(row, band, y) {
  const own = ownCutsSvg(row, band.own, y);
  const left = [], svgs = [];
  let end = own.end, bottom = row.recipe.trimStrip ?? row.stripHeight;
  if (row.recipe.trimStrip) svgs.push(rectSvg('cg-trim', 0, y + bottom, row.width, row.stripHeight - bottom));
  (band.segments || []).forEach((seg, idx, list) => {
    const start = Math.max(end, seg.from);
    if (start - end > EPS) left.push({ x: end, y, w: start - end, h: row.stripHeight });
    const drawn = givenSegmentSvg(row, seg.g, seg.given, start, y, idx === list.length - 1);
    svgs.push(drawn.svg);
    left.push(...drawn.left);
    end = drawn.end;
    bottom = drawn.bottom;
  });
  if (row.width - end > EPS) left.push({ x: end, y, w: row.width - end, h: bottom });
  return { svg: rectSvg('cg-band', 0, y, row.width, row.stripHeight) + own.svg + svgs.join(''), left };
}

// One line x − y = c, at 45° running down to the right, across rectangle x, y, w, h: from where it enters to where it
// leaves; null when it only touches a corner or misses.
function hatchLine({ x, y, w, h }, c) {
  const from = Math.max(x, c + y), to = Math.min(x + w, c + y + h);
  return to - from > EPS ? pathLine([from, from - c], [to, to - c]) : null;
}

// The lines that mark one rectangle left over, one at every whole c, 1″ apart along the strip (or wider when the
// rectangle's span exceeds MAX_HATCH_LINES, bounding loop work and SVG size); a rectangle too small to hold one gets a
// line through its centre. They run down to the right, so they cross a half-square triangle's diagonal and a plain
// angled strip's cuts, which run up to the right, rather than read as more of them.
const MAX_HATCH_LINES = 500;

function hatchLines(rect) {
  const lines = [], span = rect.w + rect.h;
  if (!Number.isFinite(span) || span <= 0) return lines;
  const step = span > MAX_HATCH_LINES ? span / MAX_HATCH_LINES : 1;
  const end = rect.x + rect.w - rect.y;
  for (let c = Math.ceil(rect.x - rect.y - rect.h); c <= end; c += step) {
    const crossing = hatchLine(rect, c);
    if (crossing) lines.push(crossing);
  }
  if (lines.length) return lines;
  const centre = hatchLine(rect, rect.x + rect.w / 2 - (rect.y + rect.h / 2));
  return centre ? [centre] : [];
}

// What is left over, as one path of lines at 45° every 1″. '' when nothing is left.
function leftOverSvg(rects) {
  const lines = rects.flatMap(hatchLines);
  return lines.length ? `<path class="cg-left" d="${lines.join(' ')}"/>` : '';
}

// Draw each different strip once. The multiplier sits next to its band.
function bandsDrawing(row) {
  const bands = bandsOf(row), pitch = row.stripHeight + BAND_GAP;
  const svg = bands.map((band, i) => {
    const drawn = bandSvg(row, band, i * pitch);
    return drawn.svg + leftOverSvg(drawn.left);
  }).join('');
  return { svg, height: bands.length * pitch - BAND_GAP, repeats: bands.map((band) => band.repeat) };
}

// A precut square can supply several strips. Show the final square separately
// when either the number of strips or the number of cuts on a strip changes.
function precutSquareDrawing(row) {
  const side = row.width, perSquare = cutPlan.fitsAcross(side, row.stripHeight);
  const last = cutsInLastStrip(row), squares = Math.ceil(row.strips / perSquare);
  const lastStrips = row.strips - (squares - 1) * perSquare;
  const partial = lastStrips < perSquare || last < row.perStrip;
  const repeats = partial && squares > 1 ? [squares - 1, 1] : [squares];
  const svg = repeats.map((_, i) => {
    const final = i === repeats.length - 1, shown = final ? lastStrips : perSquare;
    const y = i * (side + BAND_GAP);
    const strips = Array.from({ length: shown }, (_, k) => {
      const own = final && k === shown - 1 ? last : row.perStrip;
      return bandSvg(row, { own, segments: [] }, y + k * row.stripHeight);
    });
    const below = shown * row.stripHeight, left = strips.flatMap((s) => s.left);
    if (side - below > EPS) left.push({ x: 0, y: y + below, w: side, h: side - below });
    return rectSvg('cg-band', 0, y, side, side) + strips.map((s) => s.svg).join('') + leftOverSvg(left);
  }).join('');
  return { svg, repeats, height: repeats.length * (side + BAND_GAP) - BAND_GAP };
}

// The row's strip picture, null for a row with none. widest: widestBand of the guide, so every picture shares one scale:
// --inches sizes it at most 12 px (3 mm on paper) to the inch, --share keeps it to its band's share of the row.
function stripPicture(row, widest) {
  if (!hasStripPicture(row)) return null;
  // When two sizes come from the same squares, only the strip count is
  // independent. A multiplier on a whole square would overstate the supply.
  const wholeSquares = isPrecutSquare(row.unit) && !row.sharesPrecuts;
  const drawing = wholeSquares ? precutSquareDrawing(row) : bandsDrawing(row), w = svgNumber(row.width);
  const svg = `<svg class="cg-strip" viewBox="0 0 ${w} ${svgNumber(drawing.height)}" aria-hidden="true" focusable="false" style="--inches: ${w}; --share: ${
    svgNumber(row.width / widest)}">${drawing.svg}</svg>`;
  return { svg, repeats: drawing.repeats };
}

const stripSvg = (row, widest) => stripPicture(row, widest)?.svg || '';

export const cuttingSvg = { outlineSvg, outlineFinder, widestBand, stripPicture, stripSvg };
