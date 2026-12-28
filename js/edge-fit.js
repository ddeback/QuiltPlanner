/* Compare adjoining straight edges at their unfinished sizes, after the cuts have
 * been rounded. The resize preview and the cutting guide use the same calculation. */

import { angledFit } from './angled-fit.js';
import { borderFit } from './border-fit.js';
import { cutPlan } from './cut-plan.js';
import { geo } from './geometry.js';
import { layout } from './layout.js';
import { measurements } from './measurements.js';
import { templatePlan } from './template-plan.js';
import { definitionUnits, joinedCorners, rectangleCorners } from './unit-geometry.js';
import { unitMembership } from './unit-membership.js';

// Drawn outlines can combine several rounded coordinates on a seam.
const NEAR = measurements.JOIN_TOLERANCE;
const near = measurements.sameJoin;
// A detached file carries dimensions on its layout, before any view is installed.
const quiltSize = state => state.layout?.centre && state.layout.borders ? layout.quiltSize(state.layout) : state.quilt;

function oriented(box, width, height = width) {
  return (box.w > box.h) !== (width > height) ? { width: height, height: width } : { width, height };
}

// A unit occupies its finished box on the drawing. Its edges for sewing come
// from the cut or trim target, oriented as placed, regardless of strip direction.
function unitsOf(state, settings, cut, pieces) {
  const shapes = new Map(state.shapes.map((shape) => [shape.id, shape])), rectangles = new Map();
  const units = [], turned = [], remaining = [], unplaced = new Set(pieces.keys());
  const slots = layout.slotsByPiece(state), cornerBases = new Map();
  function add(ids, width, height, trimTo) {
    // The legs of a half-square triangle or the long edge of a quarter
    // triangle give the axes of the pressed unit, even on point. For
    // stitch-and-flip use a corner triangle, not the clipped base.
    const corners = cornerBases.get(ids[0]);
    const turn = ids.length > 1 ? (pieces.get(ids[corners ? 1 : 0]).rotation || 0) % 90 : 0;
    const outlines = ids.map((id) => {
      const piece = pieces.get(id);
      let shape = shapes.get(piece.shapeId);
      // A rotary-cut square or rectangle uses its typed sides. Enlarging the
      // rounded drawing would magnify errors at every seam of a detached border.
      // Templates (no supplied width) still follow their printed outlines.
      if (ids.length === 1 && width !== undefined && (shape.type === 'square' || shape.type === 'rectangle')) {
        if (!rectangles.has(shape)) rectangles.set(shape, geo.designShape(shape));
        shape = rectangles.get(shape);
      }
      const points = geo.pieceWorldPoints(piece, shape);
      return turn ? points.map(p => geo.rotateAround(p, [0, 0], -turn)) : points;
    });
    const box = geo.bounds(outlines.flat());
    // An area sum can hide a short edge on a thin template, or a gap
    // compensated by an overlap in a stitch-and-flip unit.
    if (ids.length === 1 && !rectangleCorners(outlines[0], box)) return;
    if (corners && !joinedCorners(outlines, box, corners)) return;
    const area = outlines.reduce((sum, points) => sum + Math.abs(geo.signedArea(points)), 0);
    if (!measurements.fillsRectangle(box, area)) return;
    // A rectangular template follows its sewing line at full size. Its
    // stock dimensions are in the print's axes and include extra fabric.
    if (width === undefined) {
      width = measurements.unfinished(box.w, settings.seam);
      height = measurements.unfinished(box.h, settings.seam);
    }
    const slot = slots.get(ids[0]);
    const sash = ids.length === 1 && slot?.kind === 'strip';
    const trim = trimTo && oriented(box, ...trimTo);
    const unit = { box, ids, ...oriented(box, width, height), sash, slot, trim, turn };
    (turn ? turned : units).push(unit);
    for (const id of ids) unplaced.delete(id);
  }
  for (const { recipe, pieceIds } of cut.rows) {
    if (recipe.sewn?.corners) {
      for (const id of pieceIds) cornerBases.set(id, recipe.sewn.corners);
    }
    if (recipe.kind === 'template') {
      for (const id of pieceIds) if (shapes.get(pieces.get(id).shapeId).points.length === 4) add([id]);
    }
    if (recipe.kind !== 'rect' || recipe.mitredBorder || recipe.sewn) continue;
    for (const id of pieceIds) add([id], recipe.cutW, recipe.cutH, recipe.trimTo);
  }
  for (const { pieceIds, finished: [w, h] } of cutPlan.looseUnits(cut.rows, pieces, shapes, unitMembership(state))) {
    add(pieceIds, measurements.unfinished(w, settings.seam), measurements.unfinished(h, settings.seam));
  }
  for (const { pieceIds, width, height } of cut.sewn?.units || []) {
    // A nearby partner may suggest a batch. Certification also needs the
    // actual diagonal seams to meet. Areas can conceal offsetting gaps.
    if (!cornerBases.has(pieceIds[0])) {
      const parts = pieceIds.map(id => pieces.get(id));
      if (!definitionUnits(parts, shapes).some(unit => unit.pieceIds.length === parts.length)) continue;
    }
    add(pieceIds, width, height);
  }
  if (unplaced.size) for (const { recipe, pieceIds } of cut.rows) for (const id of pieceIds) {
    if (unplaced.has(id)) remaining.push({ piece: pieces.get(id), recipe, slot: slots.get(id) });
  }
  return { units, turned, remaining, shapes };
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

// At each shared endpoint, keep the difference between the sewn distances
// from the start. The largest discrepancy between any two endpoints is the
// range of those differences. This includes adjacent joins and catches drift
// that cancels later. Slice the affected edges only once per continuous run.
function compareRun(a, b, i, j, seam, consider) {
  let low = { i, j, left: 0, right: 0, drift: 0 }, high = low;
  let left = 0, right = 0;
  const continues = (edges, k) => k < edges.length && near(edges[k - 1].end, edges[k].start);
  let matched;
  do {
    const endA = a[i].end, endB = b[j].end;
    matched = near(endA, endB);
    const takeA = matched || endA < endB, takeB = matched || endB < endA;
    if (takeA) left += measurements.finished(a[i++].length, seam);
    if (takeB) right += measurements.finished(b[j++].length, seam);
    if (matched) {
      const drift = left - right;
      if (drift < low.drift) low = { i, j, left, right, drift };
      if (drift > high.drift) high = { i, j, left, right, drift };
    }
    if ((takeA && !continues(a, i)) || (takeB && !continues(b, j))) break;
  } while (!matched || near(a[i].start, b[j].start));
  if (!near(low.drift, high.drift)) {
    const [start, end] = low.i < high.i ? [low, high] : [high, low];
    consider({ length: measurements.unfinished(end.left - start.left, seam), edges: a.slice(start.i, end.i) },
      { length: measurements.unfinished(end.right - start.right, seam), edges: b.slice(start.j, end.j) });
  }
  return { i, j, matched };
}

// Only start a comparison at a shared endpoint. Gaps and ambiguous overlaps
// interrupt a run even when the next pair of edges begins at the same point.
function compareRuns(a, b, seam, consider) {
  let i = 0, j = 0, complete = true;
  while (i < a.length && j < b.length) {
    if (!near(a[i].start, b[j].start)) {
      complete = false;
      if (a[i].start < b[j].start) i++;
      else j++;
      continue;
    }
    const run = compareRun(a, b, i, j, seam, consider);
    i = run.i;
    j = run.j;
    if (!run.matched) complete = false;
  }
  return complete && i === a.length && j === b.length;
}

// A complete seam has exactly one edge on each side at every point.
// Straight units include allowances. Projected edges are already finished.
function compareLines(edges, seam, required, consider) {
  edges.sort((x, y) => x.at - y.at);
  let complete = true;
  for (let i = 0; i < edges.length;) {
    const at = edges[i].at, before = [], after = [];
    while (i < edges.length && near(at, edges[i].at)) {
      const edge = edges[i++];
      if (edge.farAt !== undefined && !near(at, edge.farAt)) complete = false;
      (edge.before ? before : after).push(edge);
    }
    const inside = required(at);
    if (!before.length || !after.length) {
      if (inside) complete = false;
      continue;
    }
    const left = unambiguousEdges(before), right = unambiguousEdges(after);
    const matched = compareRuns(left, right, seam, (a, b) => consider(a, b, at));
    if (inside && (!matched || left.length !== before.length || right.length !== after.length)) complete = false;
  }
  return complete;
}

// Keep one concrete example per direction, preferring the greatest difference.
// Sorting both sets of edges bounds the work even on a large repeated grid.
function worstFit(units, seam, across, from, to) {
  const edges = [];
  for (const unit of units) {
    const { minX, minY, maxX, maxY } = unit.box;
    const span = across ? { start: minX, end: maxX, length: unit.width } : { start: minY, end: maxY, length: unit.height };
    edges.push({ ...span, unit, at: across ? minY : minX, before: false },
      { ...span, unit, at: across ? maxY : maxX, before: true });
  }
  let worst = null;
  const inside = at => at > from + NEAR && at < to - NEAR;
  const complete = compareLines(edges, seam, inside, (a, b, at) => {
    const difference = Math.abs(a.length - b.length);
    if (worst && difference <= worst.difference) return;
    const [long, short] = a.length > b.length ? [a, b] : [b, a];
    worst = { across, at, long, short, difference };
  });
  return { worst, complete };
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
  if (!edges.length) return null;
  edges.sort((a, b) => a.start - b.start);
  let cursor = start, sewn = 2 * seam;
  for (const edge of edges) {
    if (!near(cursor, edge.start)) return null;
    cursor = edge.end;
    sewn += measurements.finished(edge.length, seam);
  }
  const target = measurements.unfinished(span, seam);
  if (!near(cursor, start + span)) return null;
  // An isolated rectangle can still require a pre-sewing trim. Keep
  // the local warning instead of extrapolating a changed quilt size.
  if (edges.length === 1 && edges[0].unit.ids.length === 1 && !near(sewn, target)) return null;
  return { across, far, sewn, target, edges, matches: near(sewn, target) };
}

// Only extrapolate to the entire quilt when every position is occupied
// exactly once by the same size rectangular cut. Other layouts get the
// measured edge and a caution, never a guessed finished size.
function uniformCuts(state, units, seam) {
  // An exact repeat keeps its trim even when reused as an entire grid.
  if (units.length !== state.pieces.length || !units.length || state.layout?.borders?.length ||
      state.pieces.some((p) => p.exactCut)) return null;
  const { width, height } = quiltSize(state);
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

function centreFrame(state) {
  const borders = state.layout?.borders || [];
  const left = layout.toQuilt(borders, 0), top = layout.toQuilt(borders, 0, 'y');
  const { width, height } = state.layout?.centre || state.quilt;
  return { left, top, width, height };
}

function centreRuns(state, units, seam) {
  const { left, top, width, height } = centreFrame(state);
  const centre = units.filter((u) => u.slot?.kind !== 'border');
  const runs = {
    top: outsideRun(centre, true, top, false, left, width, seam),
    bottom: outsideRun(centre, true, top + height, true, left, width, seam),
    left: outsideRun(centre, false, left, false, top, height, seam),
    right: outsideRun(centre, false, left + width, true, top, height, seam),
  };
  return { centre, runs, left, top, width, height };
}

// A centre or a between-corners border run becomes a rectangle only
// after every interior seam and the full perimeter have been matched.
function pressedFrame(frame, { units, remaining, slot }, shapes, seam) {
  const projected = angledFit.projectFrame(frame, units, remaining, shapes, seam);
  if (!projected) return;
  let mismatch = false;
  for (const edges of projected.lines) {
    if (!compareLines(edges, 0, () => true, () => { mismatch = true; }) || mismatch) return;
  }
  const ids = units.flatMap(u => u.ids).concat(remaining.map(({ piece }) => piece.id));
  const block = { box: projected.box, ids,
    width: measurements.unfinished(frame.width, seam), height: measurements.unfinished(frame.height, seam) };
  if (slot) block.slot = slot;
  else block.angled = { triangles: remaining.some(r => r.recipe.kind === 'square-cut') };
  return block;
}

// Only project the frames with angled or otherwise unaccounted cuts.
// A failed projection keeps the ordinary rectangles for drift diagnostics,
// never the local bounding boxes of turned units.
function withProjectedFrames(state, units, { turned, remaining, shapes }, seam) {
  if (!turned.length && !remaining.length) return units;
  const centre = centreFrame(state);
  const borders = state.layout?.borders?.length ? borderFit.runFrames(state.layout) : [];
  const frameOf = slot => slot?.kind === 'border' ? borders[slot.border]?.[slot.side] : centre;
  const groups = new Map();
  function group(slot) {
    const frame = frameOf(slot);
    if (!frame) return; // Corner squares, plain strips and mitres stay independent.
    if (!groups.has(frame)) groups.set(frame, { units: [], remaining: [], slot: frame === centre ? null : slot });
    return groups.get(frame);
  }
  for (const unit of turned) group(unit.slot)?.units.push(unit);
  for (const patch of remaining) group(patch.slot)?.remaining.push(patch);
  if (!groups.size) return units;
  const result = [];
  for (const unit of units) {
    const scope = groups.get(frameOf(unit.slot));
    if (scope) scope.units.push(unit);
    else result.push(unit);
  }
  for (const [frame, scope] of groups) {
    const block = pressedFrame(frame, scope, shapes, seam);
    if (block) result.push(block);
    else for (const unit of scope.units) if (!unit.turn) result.push(unit);
  }
  return result;
}

function sizeDrift(state, { centre, runs }, pieces, seam, afterTrim) {
  const changed = r => r && !r.matches;
  const row = [runs.top, runs.bottom].find(changed);
  const column = [runs.left, runs.right].find(changed);
  if (!row && !column) return { warning: partialSizeCheck(centre, pieces, seam) };
  const spans = [row, column].filter(Boolean);
  const pieceIds = [...new Set(spans.flatMap((r) => r.edges.flatMap((e) => e.unit.ids)))];
  const fabricIds = [...new Set(pieceIds.map((id) => pieces.get(id).fabricId))];
  const asCut = afterTrim ? null : uniformCuts(state, centre, seam);
  const describe = (r) => {
    const side = r.across ? (r.far ? 'bottom' : 'top') : (r.far ? 'right' : 'left');
    return 'The ' + side + ' edge' + (state.layout?.borders?.length ? ' of the centre' : '') +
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
    if (result && !result.matches) issues.push({ side, ...result });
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
  const frame = centreRuns(state, units, settings.seam);
  const { left, top, width, height } = frame;
  const { worst: horizontal, complete: rows } = worstFit(units, settings.seam, true, top, top + height);
  const { worst: vertical, complete: columns } = worstFit(units, settings.seam, false, left, left + width);
  const evidence = { runs: frame.runs, complete: rows && columns, angled: frame.centre[0]?.angled };
  const repeated = horizontal && vertical && near(horizontal.long.length, vertical.long.length) && near(horizontal.short.length, vertical.short.length);
  const mismatches = [horizontal, repeated ? null : vertical].filter(Boolean).map((fit) => check(fit, pieces, afterTrim));
  // When adjoining runs disagree, resolve those first. There is no
  // consistent sewn dimension to report for the complete top yet.
  const border = borderDrift(units, pieces, settings.seam, afterTrim);
  if (border) mismatches.unshift(border);
  if (mismatches.length) return { ...evidence, checks: mismatches, mismatch: mismatches[0], border };
  const { asCut, warning, mismatch } = sizeDrift(state, frame, pieces, settings.seam, afterTrim);
  return { ...evidence, asCut, mismatch, checks: warning ? [warning] : [] };
}

// Account for every physical patch once. A gap inside a complete perimeter,
// a duplicate or an unsupported unit cannot certify the proposed size.
function coversPieces(state, units, { width, height }) {
  const borders = state.layout?.borders || [];
  const x = layout.bordersWidth(borders), y = layout.bordersWidth(borders, 'y');
  const remaining = new Set(state.pieces.map(p => p.id));
  if (remaining.size !== state.pieces.length) return false;
  for (const { ids, box, slot } of units) {
    if (slot?.kind !== 'border' && (box.minX < x - NEAR || box.minY < y - NEAR ||
        box.maxX > width - x + NEAR || box.maxY > height - y + NEAR)) return false;
    if (box.minX < -NEAR || box.minY < -NEAR || box.maxX > width + NEAR || box.maxY > height + NEAR)
      return false;
    for (const id of ids) if (!remaining.delete(id)) return false;
  }
  // Mitres have no rectangular unit. Their pressed widths are checked separately.
  if (!remaining.size) return true;
  const slots = layout.slotsByPiece(state);
  for (const id of remaining) {
    const slot = slots.get(id);
    if (slot?.kind !== 'border' || !state.layout.borders[slot.border].mitred) return false;
  }
  return true;
}

// A changed size is safe to carry into every assembly checkpoint only
// if opposing runs agree and every cut supports the same change of scale.
function pressedSize({ width, height }, runs, units, seam) {
  if (!near(runs.top.sewn, runs.bottom.sewn) || !near(runs.left.sewn, runs.right.sewn)) return;
  const w = measurements.finished(runs.top.sewn, seam), h = measurements.finished(runs.left.sewn, seam);
  for (const unit of units) {
    if (!near(measurements.finished(unit.width, seam), unit.box.w * w / width) ||
        !near(measurements.finished(unit.height, seam), unit.box.h * h / height)) return;
  }
  return { w, h };
}

// A verified top matches the design after trimming. Keep its status and
// centre spans together even when only part of the layout is measurable.
function sewnResult(state, seam, units, result, rows, pieces) {
  const { checks, runs, complete } = result;
  const border = borderFit.measure(state, rows, seam, units, pieces);
  const mismatch = result.mismatch || border.mismatch;
  if (!result.mismatch && mismatch) checks.push(mismatch);
  const edges = Object.fromEntries(Object.entries(runs).map(([side, run]) => [side, run ?
    { status: run.matches ? 'verified' : 'mismatched', unfinished: run.sewn, target: run.target } :
    { status: 'unmeasured' }]));
  const size = quiltSize(state);
  const missingPattern = rows.some(({ recipe }) => recipe.kind === 'template' && templatePlan.needsPattern(recipe));
  const resolved = !missingPattern && !border.incomplete && complete && Object.values(runs).every(Boolean) && coversPieces(state, units, size);
  const status = mismatch ? 'mismatched' : resolved ? 'verified' : 'unmeasured';
  let measured;
  const asCut = missingPattern ? undefined : result.asCut;
  if (asCut) measured = { w: asCut.width, h: asCut.height };
  else if (resolved && !result.mismatch && border.layers) {
    const { width: w, height: h } = border.layers.at(-1).outer;
    measured = { w, h };
  }
  else if (status === 'verified') measured = { w: size.width, h: size.height };
  else if (resolved && mismatch?.kind === 'sizeDrift' && !state.layout?.borders?.length)
    measured = pressedSize(size, runs, units, seam);
  const sewnSize = { status, edges, measured, asCut, mismatch };
  if (resolved && result.angled) sewnSize.angled = result.angled;
  if (measured && border.layers) sewnSize.layers = border.layers;
  if (status === 'unmeasured') sewnSize.note = missingPattern
    ? 'Obtain a full-size pattern and check the sewing line before cutting. The finished size cannot be verified.'
    : 'The cutting list cannot verify every sewn edge. Check the layout and measure a test block first.';
  return { checks, sewnSize, measured, asCut, mismatch };
}

// Keep the guide's pre-trim examples. Only the final pressed measurements
// can certify a fit after following the cutting list.
// A verified as-cut grid uses its stock whole and has no trim step.
function analyze(state, settings, cut) {
  const pieces = new Map(state.pieces.map((p) => [p.id, p]));
  const geometry = unitsOf(state, settings, cut, pieces), { units } = geometry;
  const finish = (pressed, result) => sewnResult(state, settings.seam, pressed, result, cut.rows, pieces);
  const hasTrim = units.some(u => u.trim);
  const combine = list => withProjectedFrames(state, list, geometry, settings.seam);
  const raw = hasTrim ? units : combine(units);
  const before = measureRuns(state, settings, raw, pieces);
  if (before.asCut || !hasTrim) return finish(raw, before);
  const trimmed = combine(units.map((u) => u.trim ? { ...u, ...u.trim, trim: null } : u));
  const after = measureRuns(state, settings, trimmed, pieces, true);
  // Keep a separate pieced-border trim reminder when a centre join
  // still disagrees. The reminder carries the between-corners target.
  if (!after.mismatch) after.checks = before.checks;
  else if (before.border && !after.border) after.checks.unshift(before.border);
  return finish(trimmed, after);
}

const checks = (state, settings, cut) => analyze(state, settings, cut).checks;
const isSizing = (check) => check.kind === 'sizeDrift' || check.kind === 'edgeFit';
const sizing = (checks) => checks.find(isSizing);
export const edgeFit = { analyze, checks, isSizing, sizing };
