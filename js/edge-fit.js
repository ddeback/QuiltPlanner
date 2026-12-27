/* Compare adjoining straight edges at their unfinished sizes, after the cuts have
 * been rounded. The resize preview and the cutting guide use the same calculation. */

import { cutPlan } from './cut-plan.js';
import { geo } from './geometry.js';
import { layout } from './layout.js';
import { measurements } from './measurements.js';

// Positions are stored to four decimal places. A scaled block and the patches
// inside it can each have gone through that rounding independently.
const NEAR = measurements.JOIN_TOLERANCE;
const near = (a, b) => Math.abs(a - b) <= NEAR;

function oriented(box, width, height = width) {
  return (box.w > box.h) !== (width > height) ? { width: height, height: width } : { width, height };
}

// A unit occupies its finished box on the drawing. Its edges for sewing come
// from the cut or trim target, oriented as placed, regardless of strip direction.
function unitsOf(state, settings, cut, pieces) {
  const shapes = new Map(state.shapes.map((shape) => [shape.id, shape]));
  const units = [], slots = layout.slotsByPiece(state);
  function add(ids, width, height, trimTo) {
    const outlines = ids.map((id) => {
      const piece = pieces.get(id);
      return geo.pieceWorldPoints(piece, shapes.get(piece.shapeId));
    });
    const box = geo.bounds(outlines.flat());
    const area = outlines.reduce((sum, points) => sum + Math.abs(geo.signedArea(points)), 0);
    // A rotated diamond or a partly filled box has no such straight seam.
    if (box.w <= NEAR || box.h <= NEAR || Math.abs(area - box.w * box.h) > NEAR * (box.w + box.h)) return;
    const slot = slots.get(ids[0]);
    const sash = ids.length === 1 && slot?.kind === 'strip';
    const trim = trimTo && oriented(box, ...trimTo);
    units.push({ box, ids, ...oriented(box, width, height), sash, slot, trim });
  }
  for (const { recipe, pieceIds } of cut.rows) {
    if (recipe.kind !== 'rect' || recipe.mitredBorder || recipe.sewn) continue;
    for (const id of pieceIds) add([id], recipe.cutW, recipe.cutH, recipe.trimTo);
  }
  for (const { pieceIds, finished: [w, h] } of cutPlan.looseUnits(cut.rows, pieces, shapes)) {
    add(pieceIds, measurements.unfinished(w, settings.seam), measurements.unfinished(h, settings.seam));
  }
  for (const { pieceIds, width, height } of cut.sewn?.units || []) add(pieceIds, width, height);
  return units;
}

// Skip each overlapping group on this side of the seam. A long edge may
// contain several shorter ones. Keep separate blocks on the same line.
function unambiguousEdges(edges) {
  edges.sort((x, y) => x.start - y.start);
  const clear = [];
  for (let i = 0; i < edges.length;) {
    const first = i;
    let end = edges[i++].end;
    while (i < edges.length && edges[i].start < end - NEAR) end = Math.max(end, edges[i++].end);
    if (i === first + 1) clear.push(edges[first]);
  }
  return clear;
}

// Work along a single seam. Compare from one common endpoint to the next.
// Never bridge a gap, count two overlapping edges, or compare a partial edge.
function compareRuns(a, b, seam, consider) {
  let i = 0, j = 0;
  while (i < a.length && j < b.length) {
    if (!near(a[i].start, b[j].start)) {
      if (a[i].start < b[j].start) i++;
      else j++;
      continue;
    }
    const first = i, second = j;
    let left = a[i].length, right = b[j].length;
    while (!near(a[i].end, b[j].end)) {
      if (a[i].end < b[j].end) {
        if (!a[i + 1] || !near(a[i].end, a[i + 1].start)) break;
        left += measurements.finished(a[++i].length, seam);
      } else {
        if (!b[j + 1] || !near(b[j].end, b[j + 1].start)) break;
        right += measurements.finished(b[++j].length, seam);
      }
    }
    if (near(a[i].end, b[j].end) && !near(left, right)) {
      consider({ length: left, edges: a.slice(first, i + 1) }, { length: right, edges: b.slice(second, j + 1) });
    }
    i++;
    j++;
  }
}

// Keep one concrete example per direction, preferring the greatest difference.
// Sorting both sets of edges bounds the work even on a large repeated grid.
function worstFit(units, seam, across) {
  const edges = [];
  for (const unit of units) {
    const { minX, minY, maxX, maxY } = unit.box;
    const span = across ? { start: minX, end: maxX, length: unit.width } : { start: minY, end: maxY, length: unit.height };
    edges.push({ ...span, unit, at: across ? minY : minX, before: false },
      { ...span, unit, at: across ? maxY : maxX, before: true });
  }
  edges.sort((x, y) => x.at - y.at);
  let worst = null;
  for (let i = 0; i < edges.length;) {
    const at = edges[i].at, before = [], after = [];
    while (i < edges.length && near(at, edges[i].at)) {
      const edge = edges[i++];
      (edge.before ? before : after).push(edge);
    }
    if (!before.length || !after.length) continue;
    compareRuns(unambiguousEdges(before), unambiguousEdges(after), seam, (a, b) => {
      const difference = Math.abs(a.length - b.length);
      if (worst && difference <= worst.difference) return;
      const [long, short] = a.length > b.length ? [a, b] : [b, a];
      worst = { across, at, long, short, difference };
    });
  }
  return worst;
}

function check({ across, at, long, short, difference }, pieces, afterTrim) {
  const F = cutPlan.formatTarget;
  const name = ({ edges }) => {
    if (edges.length > 1) return edges.length + '-piece ' + (across ? 'row' : 'column');
    const { unit } = edges[0];
    if (unit.sash) return 'sashing strip';
    if (unit.ids.length > 1) return 'sewn unit';
    return unit.width === unit.height ? 'square' : 'rectangle';
  };
  const where = F(cutPlan.snapEighth(at)) + ' from the ' + (across ? 'top' : 'left');
  const edges = long.edges.concat(short.edges);
  const pieceIds = edges.flatMap(({ unit }) => unit.ids);
  const fabricIds = [...new Set(pieceIds.map((id) => pieces.get(id).fabricId))];
  const advice = edges.some(({ unit }) => unit.sash)
    ? ' Measure the sewn ' + (across ? 'row' : 'column') + ' before cutting sashing to length.'
    : ' Check the sewn edges before joining them.';
  const trim = edges.some(({ unit }) => unit.trim);
  const text = (trim ? 'Before trimming, at ' : afterTrim ? 'After trimming, at ' : 'At ') + where + ', the ' + name(long) + ' measures ' +
    F(long.length) + ' unfinished and the adjoining ' + name(short) + ' measures ' + F(short.length) +
    ' (' + F(difference) + ' difference).' + (trim ? ' Follow the trim targets in the cutting list before sewing.' : '') + advice;
  return { kind: 'edgeFit', level: 'warn', text, pieceIds, fabricIds };
}

// Matching neighbours can *both* be too long. Measure a whole outside
// run against its own design span. A gap, overlap or unrecognised edge
// makes that measurement unsafe. The two outside allowances stay.
function outsideRun(units, across, at, far, start, span, seam) {
  const edges = [];
  for (const unit of units) {
    const { minX, maxX, minY, maxY } = unit.box;
    const position = across ? (far ? maxY : minY) : (far ? maxX : minX);
    if (!near(position, at)) continue;
    edges.push({ start: across ? minX : minY, end: across ? maxX : maxY,
      length: across ? unit.width : unit.height, unit });
  }
  if (!edges.length || (edges.length === 1 && edges[0].unit.ids.length === 1)) return null;
  edges.sort((a, b) => a.start - b.start);
  let cursor = start, sewn = 2 * seam;
  for (const edge of edges) {
    if (!near(cursor, edge.start)) return null;
    cursor = edge.end;
    sewn += measurements.finished(edge.length, seam);
  }
  const target = measurements.unfinished(span, seam);
  if (!near(cursor, start + span) || near(sewn, target)) return null;
  return { across, far, sewn, target, edges };
}

// Only extrapolate to the entire quilt when every position is occupied
// exactly once by the same size rectangular cut. Other layouts get the
// measured edge and a caution, never a guessed finished size.
function uniformCuts(state, units, seam) {
  // An exact repeat keeps its trim even when reused as an entire grid.
  if (units.length !== state.pieces.length || !units.length || state.layout?.borders?.length ||
      state.pieces.some((p) => p.exactCut)) return null;
  const { width, height } = state.quilt;
  const { width: cutW, height: cutH, box } = units[0];
  const across = Math.round(width / box.w), down = Math.round(height / box.h);
  if (across * down !== units.length) return null;
  const w = width / across, h = height / down, seen = new Set();
  for (const u of units) {
    const x = Math.round(u.box.minX / w), y = Math.round(u.box.minY / h);
    if (u.ids.length !== 1 || u.width !== cutW || u.height !== cutH || x < 0 || x >= across || y < 0 || y >= down ||
        !near(u.box.w, w) || !near(u.box.h, h) || !near(u.box.minX, x * w) || !near(u.box.minY, y * h)) return null;
    seen.add(y * across + x);
  }
  if (seen.size !== units.length) return null;
  return { width: across * (measurements.finished(cutW, seam)), height: down * (measurements.finished(cutH, seam)), across, down, cutW, cutH };
}

const exact = cutPlan.formatTarget;

// Triangles can interrupt every straight run. Check individual rectangles
// without extrapolating a sewn size across the missing parts of the edge.
function partialSizeCheck(units, pieces, seam) {
  const short = [], oversize = [];
  for (const u of units) {
    if (u.ids.length !== 1) continue;
    const [id] = u.ids, dw = measurements.finished(u.width, seam) - u.box.w, dh = measurements.finished(u.height, seam) - u.box.h;
    if (dw < -NEAR || dh < -NEAR) short.push(id);
    else if ((dw > NEAR || dh > NEAR) && pieces.get(id).origin?.kind === 'part') oversize.push(id);
  }
  if (!short.length && !oversize.length) return null;
  const pieceIds = short.concat(oversize);
  const fabricIds = [...new Set(pieceIds.map((id) => pieces.get(id).fabricId))];
  const text = (short.length ? 'Some patches round down to a smaller size than drawn. Check the sewn size before repeating them. ' : '') +
    (oversize.length ? 'Some block patches round up to the next ruler mark. Check the trim targets in the cutting list. ' : '') +
    'Make one block and measure it before cutting the rest or joining the sashing.';
  return { kind: 'sizeDrift', level: 'warn', text, pieceIds, fabricIds };
}

function sizeDrift(state, units, pieces, seam, afterTrim) {
  const borders = state.layout?.borders || [];
  const left = layout.toQuilt(borders, 0), top = layout.toQuilt(borders, 0, 'y');
  const { width, height } = state.layout?.centre || state.quilt;
  const centre = borders.length ? units.filter((u) => u.slot?.kind !== 'border') : units;
  const row = outsideRun(centre, true, top, false, left, width, seam) ||
    outsideRun(centre, true, top + height, true, left, width, seam);
  const column = outsideRun(centre, false, left, false, top, height, seam) ||
    outsideRun(centre, false, left + width, true, top, height, seam);
  if (!row && !column) return { warning: partialSizeCheck(centre, pieces, seam) };
  const spans = [row, column].filter(Boolean);
  const pieceIds = [...new Set(spans.flatMap((r) => r.edges.flatMap((e) => e.unit.ids)))];
  const fabricIds = [...new Set(pieceIds.map((id) => pieces.get(id).fabricId))];
  const asCut = afterTrim ? null : uniformCuts(state, units, seam);
  const describe = (r) => {
    const side = r.across ? (r.far ? 'bottom' : 'top') : (r.far ? 'right' : 'left');
    return 'The ' + side + ' edge' + (borders.length ? ' of the centre' : '') +
      (r.edges.length === 1 ? ' measures ' : ' joins ' + r.edges.length + ' pieces to measure ') + exact(r.sewn) + ' unfinished (target ' + exact(r.target) + ').';
  };
  const advice = asCut
    ? 'With these cuts the quilt finishes at ' + exact(asCut.width) + ' × ' + exact(asCut.height) +
      '. To change that size, resize the design and check the new cutting list before buying fabric.'
    : 'Make a test block and check the sewn edges before cutting the remaining pieces. Resize if the cuts do not fit.';
  const trim = !asCut && spans.some((r) => r.edges.some(({ unit }) => unit.trim));
  const text = (trim ? 'Before trimming, the edges differ from the design. ' : 'Rounded cuts change the sewn size. ') +
    spans.map(describe).join(' ') + ' ' +
    (trim ? 'Follow the trim targets in the cutting list before sewing.' : advice);
  const warning = { kind: 'sizeDrift', level: 'warn', text, pieceIds, fabricIds };
  return { asCut, warning, mismatch: warning };
}

// A border can meet unassembled triangles. Even without a measurable
// neighbour, each complete run must fit between its two corner squares.
function borderDrift(units, pieces, seam, afterTrim) {
  const runs = new Map();
  for (const unit of units) {
    const { slot } = unit;
    if (slot?.kind !== 'border' || !slot.role || !slot.side) continue;
    const { side } = slot, key = slot.border + ':' + side;
    if (!runs.has(key)) runs.set(key, { side, items: [] });
    runs.get(key).items.push(unit);
  }
  const issues = [];
  for (const { side, items } of runs.values()) {
    const across = side === 'top' || side === 'bottom', far = side === 'bottom' || side === 'right';
    const values = (key) => items.map((u) => u.box[key]);
    const start = Math.min(...values(across ? 'minX' : 'minY'));
    const end = Math.max(...values(across ? 'maxX' : 'maxY'));
    const edge = (far ? Math.max : Math.min)(...values((far ? 'max' : 'min') + (across ? 'Y' : 'X')));
    const result = outsideRun(items, across, edge, far, start, end - start, seam);
    if (result) issues.push({ side, ...result });
  }
  if (!issues.length) return null;
  const pieceIds = [...new Set(issues.flatMap((r) => r.edges.flatMap((e) => e.unit.ids)))];
  const fabricIds = [...new Set(pieceIds.map((id) => pieces.get(id).fabricId))];
  const short = issues.find((run) => run.sewn < run.target);
  const { side, sewn, target } = short || issues[0];
  const timing = afterTrim ? 'After trimming, the ' : 'Before trimming, the ';
  const text = timing + side + ' border run measures ' + exact(sewn) +
    ' unfinished between the corners. The target is ' + exact(target) + (short
      ? '. These cuts are too short. Resize the border to a ruler-friendly repeat before cutting.'
      : afterTrim ? '. Check the repeat size before cutting the border.'
      : '. Trim each patch to the cutting list target before joining the border.');
  return { kind: 'sizeDrift', level: 'warn', text, pieceIds, fabricIds };
}

function measureRuns(state, settings, units, pieces, afterTrim = false) {
  const horizontal = worstFit(units, settings.seam, true), vertical = worstFit(units, settings.seam, false);
  const repeated = horizontal && vertical && near(horizontal.long.length, vertical.long.length) && near(horizontal.short.length, vertical.short.length);
  const mismatches = [horizontal, repeated ? null : vertical].filter(Boolean).map((fit) => check(fit, pieces, afterTrim));
  // When adjoining runs disagree, resolve those first. There is no
  // consistent sewn dimension to report for the complete top yet.
  const border = borderDrift(units, pieces, settings.seam, afterTrim);
  if (border) mismatches.unshift(border);
  if (mismatches.length) return { checks: mismatches, mismatch: mismatches[0], border };
  const { asCut, warning, mismatch } = sizeDrift(state, units, pieces, settings.seam, afterTrim);
  return { asCut, mismatch, checks: warning ? [warning] : [] };
}

// A mitre has no rectangular seam to compare. Its long edge deliberately
// includes tails, but the pressed width must still match the drawn band.
function mitreMismatch(state, rows, seam) {
  for (const { recipe, pieceIds, fabricId } of rows) {
    if (!recipe.mitredBorder) continue;
    const raw = Math.min(...(recipe.trimTo || [recipe.cutW, recipe.cutH]));
    const width = measurements.finished(raw, seam);
    const slot = layout.slotsByPiece(state).get(pieceIds[0]);
    const expected = state.layout?.borders[slot?.border]?.width;
    if (expected === undefined || near(width, expected)) continue;
    const text = 'The mitred border would finish ' + exact(width) + ' wide. The target is ' + exact(expected) +
      '. Check the strip width before sewing.';
    return { kind: 'sizeDrift', level: 'warn', text, pieceIds, fabricIds: [fabricId] };
  }
}

// A single compound unit that fills the entire top also provides both
// dimensions directly. No extrapolation across unmeasured pieces.
function compoundSize(state, units, seam) {
  if (units.length !== 1) return;
  const [{ ids, box, width, height }] = units;
  if (ids.length < 2 || ids.length !== state.pieces.length || !near(box.minX, 0) || !near(box.minY, 0) ||
      !near(box.w, state.quilt.width) || !near(box.h, state.quilt.height)) return;
  return { w: measurements.finished(width, seam), h: measurements.finished(height, seam) };
}

// Keep the guide's pre-trim examples, but only reject an exact fit for a
// measurable difference that remains after following the cutting list.
// A verified as-cut grid uses its stock whole and has no trim step.
function analyze(state, settings, cut) {
  const pieces = new Map(state.pieces.map((p) => [p.id, p]));
  const units = unitsOf(state, settings, cut, pieces);
  const mitre = mitreMismatch(state, cut.rows, settings.seam);
  if (mitre) return { checks: [mitre], mismatch: mitre };
  const before = measureRuns(state, settings, units, pieces);
  if (before.asCut || !units.some((u) => u.trim)) {
    return { ...before, compound: compoundSize(state, units, settings.seam) };
  }
  const trimmed = units.map((u) => u.trim ? { ...u, ...u.trim, trim: null } : u);
  const after = measureRuns(state, settings, trimmed, pieces, true);
  if (!after.mismatch) return { checks: before.checks };
  // Keep a separate pieced-border trim reminder when a centre join
  // still disagrees. The reminder carries the between-corners target.
  if (before.border && !after.border) after.checks.unshift(before.border);
  return after;
}

const checks = (state, settings, cut) => analyze(state, settings, cut).checks;
const isSizing = (check) => check.kind === 'sizeDrift' || check.kind === 'edgeFit';
const sizing = (checks) => checks.find(isSizing);
export const edgeFit = { analyze, checks, isSizing, sizing };
