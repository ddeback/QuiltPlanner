/* Fabric amounts: strips per row, yardage or precut pieces per fabric, backing, binding and batting.
 * Pure functions of cutting rows and settings; no DOM, no store. All lengths are in inches. */

import { cutPlan } from './cut-plan.js';
import { geo } from './geometry.js';
import { measurements } from './measurements.js';

const INCHES_PER_YARD = 36;
// Fabric for the patches and the binding is bought in eighths of a yard; backing in quarters (backingLengths).
const EIGHTH_YARD = 0.125;
// The least added to a fabric's length before rounding, for straightening the cut end; the waste percentage
// covers it where that comes to more (yardsFor). The binding adds it in full.
const SQUARING_INCHES = 2;
const EPS = cutPlan.tolerance;

// The units a fabric may be bought in besides the yard, each one piece of it at its usable size: a fat quarter
// squared and without selvage, a precut used whole. A strip may be pieced from several only where joins is true;
// the waste percentage is added only where waste is true. perPack is the pieces in one pack.
const UNITS = {
  fatQuarter: { width: 20, length: 17.5, joins: true, waste: true, perPack: 0 },
  charm: { width: 5, length: 5, joins: false, waste: false, perPack: 42 },
  layerCake: { width: 10, length: 10, joins: false, waste: false, perPack: 42 },
  jellyRoll: { width: 42, length: 2.5, joins: true, waste: false, perPack: 40 },
};

const precutOf = (unit) => (Object.prototype.hasOwnProperty.call(UNITS, unit) ? UNITS[unit] : null);

// A fabric is bought by the yard unless it names a unit this version knows.
const unitFor = (fabric) => (fabric && precutOf(fabric.boughtAs) ? fabric.boughtAs : 'yd');

// Charm and layer cake squares, which strips are cut across.
const isPrecutSquare = (unit) => unit === 'charm' || unit === 'layerCake';

// Cuts lie side by side across the width of fabric in strips stripHeight tall.
function stripLayout(recipe, cuts, W, stripHeight, lengthAlongStrip) {
  const perStrip = cutPlan.perStrip(recipe, W, lengthAlongStrip);
  const strips = Math.ceil(cuts / perStrip);
  return {
    stripHeight,
    perStrip,
    strips,
    lengthUsed: strips * stripHeight,
    usedWidth: strips === 1 ? cuts * lengthAlongStrip : null,
  };
}

const uprightWay = (recipe, cuts, W) => stripLayout(recipe, cuts, W, recipe.cutH, recipe.cutW);

const bothWays = (recipe, cuts, W) => [
  stripLayout(recipe, cuts, W, recipe.cutW, recipe.cutH),
  uprightWay(recipe, cuts, W),
];

// By the yard, the way using less length comes first, and a tie goes to the shorter strip.
const byLength = (a, b) => a.lengthUsed - b.lengthUsed || a.stripHeight - b.stripHeight;

// Both ways round are tried, by the yard's order.
function shorterLayout(recipe, cuts, W) {
  const [upright, flat] = bothWays(recipe, cuts, W);
  return byLength(upright, flat) < 0 ? upright : flat;
}

// For a precut `length` long: a strip taller than the precut is no candidate. The way needing fewer precuts wins;
// a tie goes to the strip exactly as tall as the precut (a jelly roll strip is cut across, never trimmed
// lengthwise), then to the yard's order. With no candidate the yard's way stands, and the row is too big.
// For a directional fabric, only the upright orientation is allowed (no 90° fallback).
function fewestPrecuts(length, directional = false) {
  if (directional) return uprightWay;
  const precuts = (way) => Math.ceil(way.strips / cutPlan.fitsAcross(length, way.stripHeight));
  const isFullHeight = (way) => Math.abs(way.stripHeight - length) <= EPS;
  const byPrecuts = (a, b) => precuts(a) - precuts(b) || Number(isFullHeight(b)) - Number(isFullHeight(a)) || byLength(a, b);
  return (recipe, cuts, W) => {
    const ways = bothWays(recipe, cuts, W).filter((way) => way.stripHeight <= length + EPS);
    return ways.length ? ways.sort(byPrecuts)[0] : shorterLayout(recipe, cuts, W);
  };
}

const fitsWidth = (x, W) => x <= W + EPS;

// Minimum clear margin past a 45° mitred border's corner triangle + safety tail before a join seam is allowed.
const MITRE_SEAM_CLEARANCE = 2;

// Shortening the middle pieces can keep both end joins outside the
// mitres. Distribute whole eighths across the middle without leaving any
// excess to trim from the two ends.
function middleCuts(total, pieces, end, loss, W) {
  const n = pieces - 2;
  if (n < 1) return null;
  const step = cutPlan.eighthInch;
  const increments = Math.round((total - 2 * end) / step);
  const short = Math.floor(increments / n) * step, longer = increments % n;
  if (short < loss + 1 - EPS || !fitsWidth(short + (longer ? step : 0), W)) return null;
  const middle = [{ count: n - longer, length: short }];
  if (longer) middle.push({ count: longer, length: short + step });
  return middle;
}

// A full strip can run right to a corner if the last piece is long
// enough. Otherwise try equal cuts, trimming half the excess at each
// end. For three or more rounded pieces this can leave the ends shorter
// than the mean. Reserve full clearance there and shorten the middle.
function joinPieces(total, pieces, W, loss, minimum, mitred) {
  if (mitred && !fitsWidth(minimum, W)) return null;
  const end = total - (pieces - 1) * W;
  const rounded = (x) => Math.min(W, cutPlan.roundUp(x, cutPlan.eighthInch));
  if (end >= minimum - EPS) return { fullStrips: pieces - 1, endPiece: rounded(end), pieces };
  const endPiece = rounded(total / pieces);
  const excess = pieces * endPiece - total;
  if (!mitred || endPiece - excess / 2 >= minimum - EPS) return { fullStrips: 0, endPiece, pieces };
  // A non-ruler fabric width can accumulate several extra eighths
  // across full strips. For measured cuts, count only whole eighths.
  const step = cutPlan.eighthInch;
  const stock = Math.floor(W / step + EPS) * step;
  const count = Math.max(pieces, Math.ceil((total - pieces * loss) / (stock - loss) - EPS));
  const middle = middleCuts(total + (count - pieces) * loss, count, minimum, loss, W);
  return middle && { fullStrips: 0, endPiece: minimum, pieces: count, middle };
}

function joinStrips(join, count, W) {
  const needed = (n, width) => Math.ceil(count * n / cutPlan.fitsAcross(W, width));
  if (join.middle) {
    return needed(2, join.endPiece) + join.middle.reduce((sum, m) => sum + needed(m.count, m.length), 0);
  }
  return count * join.fullStrips + needed(join.pieces - join.fullStrips, join.endPiece);
}

// Straight seams lose two allowances per join. Diagonal joins lose one
// strip width. Leave at least 1″ after that overlap for plain strips, or
// enough for a mitred corner and its tail at both ends.
function joinLayout(length, stripHeight, count, settings, options) {
  const mitred = Boolean(options?.mitred), diagonal = Boolean(options?.diagonal);
  const W = settings.width, loss = diagonal ? stripHeight : 2 * settings.seam;
  const usableAdvance = Math.max(cutPlan.eighthInch, W - loss);
  const pieces = Math.max(2, Math.ceil((length - loss) / usableAdvance - EPS));
  const total = length + (pieces - 1) * loss;
  const tail = Math.max(MITRE_SEAM_CLEARANCE, cutPlan.mitredBorderAllowance(settings.seam) / 2);
  const minimumEnd = (mitred ? stripHeight + tail : 1) + loss;
  const join = joinPieces(total, pieces, W, loss, minimumEnd, mitred);
  if (join && diagonal) join.diagonal = true;
  const strips = join ? joinStrips(join, count, W) : Math.ceil(length / W) * count;
  return { join, stripHeight, strips, lengthUsed: strips * stripHeight, ...(!join && { tooBig: true, minimumEnd }) };
}

// A square cut on the diagonal, before sewing (a triangle's) or after (a sewn square's), cannot be joined from strips.
const isCutOnTheDiagonal = (recipe) => recipe.kind === 'square-cut' || (!!recipe.sewn && recipe.sewn.cutAfter);

function isTooBig(recipe, W, directional = false) {
  if (recipe.kind === 'strip') return cutPlan.perStrip(recipe, W, recipe.cutW) < 1;
  if (isCutOnTheDiagonal(recipe)) return !fitsWidth(recipe.cutW, W);
  if (recipe.kind === 'template') return directional ? !fitsWidth(recipe.cutW, W) : (!fitsWidth(recipe.cutW, W) && !fitsWidth(recipe.cutH, W));
  if (recipe.diagonalJoin && !recipe.mitredBorder && !fitsWidth(recipe.cutW, W) && recipe.cutH >= W - 1 - EPS) return true;
  return false;
}

// pickWay(recipe, cuts, W) chooses between the two ways round of a cut that fits across W either way.
function layoutFor(recipe, cuts, count, settings, pickWay, directional = false) {
  const W = settings.width;
  if (isTooBig(recipe, W, directional)) {
    // Sized as its bounding rectangle so the amount stays finite; the fabric's amount is then marked "at least".
    const box = joinLayout(recipe.cutW, recipe.cutH, cuts, settings);
    return { ...box, join: null, perStrip: null, usedWidth: null, spare: null, tooBig: true };
  }
  if (recipe.kind === 'strip') {
    const angled = stripLayout(recipe, cuts, W, recipe.cutH, recipe.cutW);
    return { ...angled, usedWidth: null, spare: angled.strips * angled.perStrip - count, join: null, tooBig: false };
  }
  const fits = { spare: cuts * recipe.piecesPerCut - count, join: null, tooBig: false };
  if (fitsWidth(recipe.cutW, W)) return { ...pickWay(recipe, cuts, W), ...fits };
  // A template too wide (but not too long) is cut lengthwise: its long side runs down the strip.
  if (recipe.kind === 'template') return { ...stripLayout(recipe, cuts, W, recipe.cutW, recipe.cutH), ...fits };
  const joinOpts = { mitred: recipe.mitredBorder === true, diagonal: recipe.diagonalJoin === true };
  const joined = joinLayout(recipe.cutW, recipe.cutH, cuts, settings, joinOpts);
  if (joined.tooBig && !directional && fitsWidth(recipe.cutH, W)) {
    // Only a free print can turn down the bolt to avoid every join.
    return { ...stripLayout(recipe, cuts, W, recipe.cutW, recipe.cutH), ...fits, minimumEnd: joined.minimumEnd };
  }
  return { ...fits, ...joined, perStrip: null, usedWidth: null, spare: joined.tooBig ? null : fits.spare };
}

const fitsPrecut = (layout, precut) => layout.stripHeight <= precut.length + EPS && (precut.joins || !layout.join);

// A precut row is planned across the precut's width, never wider than the quilt's fabric width setting (a jelly
// roll strip is the width of its fabric). A too-big row keeps the figures of its layout.
function planRow(row, settings, unit = 'yd', options) {
  const recipe = row.recipe;
  const directional = Boolean((options && options.directional) || row.directional || (recipe && recipe.directional));
  const dirMark = directional ? { directional: true } : {};
  const cuts = recipe.kind === 'strip' ? row.count : Math.ceil(row.count / recipe.piecesPerCut);
  const precut = precutOf(unit);
  if (!precut) {
    return { ...row, ...dirMark, cuts, ...layoutFor(recipe, cuts, row.count, settings, directional ? uprightWay : shorterLayout, directional), unit: 'yd', width: settings.width, unitMiss: false };
  }
  const width = Math.min(precut.width, settings.width);
  const layout = layoutFor(recipe, cuts, row.count, { ...settings, width }, fewestPrecuts(precut.length, directional), directional);
  return { ...row, ...dirMark, cuts, ...layout, tooBig: layout.tooBig || !fitsPrecut(layout, precut), unit, width, unitMiss: false };
}

// When any row is too big for the precut, the whole fabric is planned by the yard, and the rows that did not fit say so.
function plannedInUnit(rows, settings, unit, options) {
  const planned = rows.map((r) => planRow(r, settings, unit, options));
  if (!precutOf(unit) || !planned.some((r) => r.tooBig)) return planned;
  return rows.map((r, i) => ({ ...planRow(r, settings, 'yd', options), unitMiss: planned[i].tooBig,
    ...(planned[i].minimumEnd && { missedEnd: planned[i].minimumEnd }) }));
}

// Strips are shared by the yard and in fat quarters; charm squares, layer cakes and jelly rolls keep their own packing.
const SHARING_UNITS = ['yd', 'fatQuarter'];

// One fabric's rows, planned in the unit it is bought in, or by the yard when it falls back, with their strips shared
// where the unit allows. A fabric's rows are always planned in one unit.
function planFabric(rows, settings, unit, options) {
  const planned = plannedInUnit(rows, settings, unit, options);
  return planned.length && SHARING_UNITS.includes(planned[0].unit) ? shareStrips(planned) : planned;
}

// Keep every fabric together in first-use order. A single cut that cannot
// fit a precut changes the unit for every other row of that fabric.
function rowsByFabric(rows) {
  const groups = new Map();
  for (const row of rows) {
    if (!groups.has(row.fabricId)) groups.set(row.fabricId, []);
    groups.get(row.fabricId).push(row);
  }
  return groups;
}

function planGroups(rows, settings, fabrics) {
  return [...rowsByFabric(rows)].map(([id, cuts]) => {
    const fabric = fabrics.get(id);
    return planFabric(cuts, settings, unitFor(fabric), { directional: Boolean(fabric?.directional) });
  });
}

// ---------------------------------------------------------------- strip sharing
// Only squares and rectangles, and squares cut into triangles, give or take; a joined row, a row too big and the
// binding never do.
const canShare = (row) => row.binding !== true && (row.recipe.kind === 'rect' || row.recipe.kind === 'square-cut') && !row.join && !row.tooBig;

// The noun a shared cut is counted by: a square cut into triangles is taken as its square. The guide words a taking
// row's cuts by it as well.
const cutName = (recipe) => (recipe.kind === 'square-cut' ? 'square' : recipe.name);

// A cut's side along its strip: the side that is not the strip's height. The guide's isWholePrecut reads it too.
const alongStrip = (row) => (Math.abs(row.stripHeight - row.recipe.cutH) <= EPS ? row.recipe.cutW : row.recipe.cutH);

// A row's own cuts, the ones in its own strips: all its cuts less any it took from another row's. The guide's strip
// picture draws them by this rule too.
const ownCuts = (row) => row.cuts - (row.takes ? row.takes.cuts : 0);
// How many of a row's own cuts its last strip holds; perStrip when it is full. Only for a row with strips.
const cutsInLastStrip = (row) => ownCuts(row) - (row.strips - 1) * row.perStrip;

// What is left of a row's strips past its own cuts: the width left on each full strip and how many full strips there
// are, and the width left on the last strip, 0 when that one is full too.
function stripsLeft(row) {
  const along = alongStrip(row), inLast = cutsInLastStrip(row), isLastFull = inLast === row.perStrip;
  return {
    fullW: row.width - row.perStrip * along,
    full: isLastFull ? row.strips : row.strips - 1,
    lastW: isLastFull ? 0 : row.width - inLast * along,
    height: row.stripHeight,
  };
}

// The cuts lying `along` × `across` that a piece of strip width × height holds.
const holds = (width, height, along, across) => cutPlan.fitsAcross(width, along) * cutPlan.fitsAcross(height, across);

// Up to `wanted` cuts lying along × across taken from what is left: from the last strip first, then from as few full
// strips as the rest needs.
function takeOneWay(left, wanted, along, across) {
  const lastHolds = left.lastW > 0 ? holds(left.lastW, left.height, along, across) : 0;
  const perFullEnd = left.full > 0 ? holds(left.fullW, left.height, along, across) : 0;
  const lastEnd = Math.min(wanted, lastHolds), rest = wanted - lastEnd;
  const fullEnds = perFullEnd ? Math.min(left.full, Math.ceil(rest / perFullEnd)) : 0;
  return { cutW: along, cutH: across, lastEnd, fullEnds, perFullEnd, cuts: lastEnd + Math.min(rest, fullEnds * perFullEnd), ends: (lastEnd ? 1 : 0) + fullEnds };
}

// At most three smaller rows cut from one giving row's strip tails, so rotary-cutter sub-cuts stay clear at the mat.
const MAX_TAKERS_PER_GIVER = 3;

// All give entries on a planned row, in the order they are cut left to right from what is left of its strips.
const givesOfRow = (row) => (row && row.gives ? [row.gives, ...(row.moreGives || [])] : []);

// What taker would take from `left` (by default what is left of giver's strips), or null when nothing fits. The cut
// may lie either way round (unless directional), one way for the whole take: the way that takes more cuts, then the
// one using fewer strips, then the way the taker's cuts lie in its own strips (along it, its strips' height across).
function takeFrom(giver, taker, left = stripsLeft(giver)) {
  if (!left || (left.lastW <= EPS && (left.full === 0 || left.fullW <= EPS))) return null;
  const along = alongStrip(taker);
  const own = takeOneWay(left, taker.cuts, along, taker.stripHeight);
  if (taker.directional) return own.cuts > 0 ? { ...own, left } : null;
  const turned = takeOneWay(left, taker.cuts, taker.stripHeight, along);
  const isTurnedBetter = turned.cuts > own.cuts || (turned.cuts === own.cuts && turned.ends < own.ends);
  const take = isTurnedBetter ? turned : own;
  return take.cuts > 0 ? { ...take, left } : null;
}

// What remains of `left` past `take`'s vertical columns of cuts, so another smaller row can cut from the remaining
// width to the right. When a partial take across multiple full strips leaves some full strips untouched, those
// untouched full strips carry on from `fullStart`.
function leftAfterTake(left, take) {
  const perCol = cutPlan.fitsAcross(left.height, take.cutH);
  if (perCol < 1) return null;
  const lastCols = take.lastEnd > 0 ? Math.ceil(take.lastEnd / perCol) : 0;
  const lastW = Math.max(0, left.lastW - lastCols * take.cutW);
  let full = left.full, fullW = left.fullW, fullStart = left.fullStart || 0;
  if (take.fullEnds > 0) {
    const fullCuts = take.cuts - take.lastEnd;
    const maxCols = cutPlan.fitsAcross(left.fullW, take.cutW);
    const tailCuts = fullCuts - (take.fullEnds - 1) * take.perFullEnd;
    const tailCols = Math.ceil(tailCuts / perCol);
    if (take.fullEnds === left.full && (left.full === 1 || tailCols === maxCols)) {
      fullW = Math.max(0, left.fullW - tailCols * take.cutW);
    } else {
      full = left.full - take.fullEnds;
      fullStart += take.fullEnds;
      if (full <= 0) fullW = 0;
    }
  }
  return lastW > EPS || (full > 0 && fullW > EPS) ? { fullW, full, lastW, height: left.height, fullStart } : null;
}

// The taker's strips once some of its cuts come from another row's: the rest in its own strips, the same way round as
// before (Call C-1), so a take that helps saves a whole strip.
function stripsAfterTaking(taker, taken) {
  const rest = taker.cuts - taken, strips = Math.ceil(rest / taker.perStrip);
  return { strips, lengthUsed: strips * taker.stripHeight, usedWidth: strips === 1 ? rest * alongStrip(taker) : null };
}

// What a giving row tells the guide about its take. trimTo: with one row of cuts across a taller strip, what is left is
// cut down to the cuts' height first; with two or more rows across nothing is trimmed.
function givesOf(take, takerAt, takerRecipe, takerDirectional) {
  const { left } = take, isOneRowAcross = cutPlan.fitsAcross(left.height, take.cutH) === 1;
  const fullStart = left.fullStart || 0;
  return {
    to: takerAt, name: cutName(takerRecipe), cutW: take.cutW, cutH: take.cutH, endW: left.fullW, endH: left.height,
    lastEnd: take.lastEnd, lastEndW: left.lastW, fullEnds: take.fullEnds, perFullEnd: take.perFullEnd, cuts: take.cuts,
    trimTo: isOneRowAcross && left.height - take.cutH > EPS ? take.cutH : null,
    ...(takerDirectional ? { directional: true } : {}),
    ...(fullStart > 0 && take.fullEnds > 0 ? { fullStart } : {}),
  };
}

// Whether two give records on the same giving row share at least one physical strip.
function givesShareStrip(a, b) {
  if (a.lastEnd > 0 && b.lastEnd > 0) return true;
  if (a.fullEnds > 0 && b.fullEnds > 0) {
    const aStart = a.fullStart || 0, bStart = b.fullStart || 0;
    return aStart < bStart + b.fullEnds && bStart < aStart + a.fullEnds;
  }
  return false;
}

// Taller strips give first; then rows with more cuts; then the planned order.
function givingOrder(rows) {
  return rows.map((_, i) => i).filter((i) => canShare(rows[i]))
    .sort((a, b) => rows[b].stripHeight - rows[a].stripHeight || rows[b].cuts - rows[a].cuts || a - b);
}

// One fabric's planned rows, all in one unit, with smaller cuts taken from what is left of larger rows' strips where
// that saves each taking row at least one strip (First-Fit Decreasing, up to MAX_TAKERS_PER_GIVER takers per giver).
// Single-taker givers carry `gives` alone; multi-taker givers carry `gives` for the first taker and `moreGives` for
// subsequent takers so existing 1-to-1 callers and golden snapshots stay unchanged.
function shareStrips(rows) {
  const shared = rows.map((row) => ({ ...row }));
  const order = givingOrder(shared);
  order.forEach((giverAt, place) => {
    if (shared[giverAt].strips === 0) return;
    let left = stripsLeft(shared[giverAt]);
    const given = [];
    for (const takerAt of order.slice(place + 1)) {
      if (!left || given.length >= MAX_TAKERS_PER_GIVER) break;
      const taker = shared[takerAt];
      if (taker.takes) continue;
      const take = takeFrom(shared[giverAt], taker, left);
      const after = take && stripsAfterTaking(taker, take.cuts);
      if (!after || after.lengthUsed >= taker.lengthUsed - EPS) continue;
      shared[takerAt] = { ...taker, ...after, takes: { from: giverAt, cuts: take.cuts, ends: take.ends } };
      given.push(givesOf(take, takerAt, taker.recipe, taker.directional));
      left = leftAfterTake(left, take);
    }
    if (given.length) {
      // A give that shares a physical strip with a later taker cannot tell the quilter to trim the whole strip tail
      // down to its height: doing so would cut away height the later taker still needs.
      for (let i = 0; i < given.length - 1; i++) {
        if (given[i].trimTo === null) continue;
        if (given.slice(i + 1).some((later) => givesShareStrip(given[i], later))) {
          given[i] = { ...given[i], trimTo: null };
        }
      }
      const [first, ...more] = given;
      shared[giverAt] = {
        ...shared[giverAt],
        usedWidth: null,
        gives: first,
        ...(more.length ? { moreGives: more } : {}),
      };
    }
  });
  return shared;
}

// ---------------------------------------------------------------- amounts
const yardsFor = (usedInches, settings) =>
  cutPlan.roundUp((usedInches + Math.max(usedInches * settings.waste / 100, SQUARING_INCHES)) / INCHES_PER_YARD, EIGHTH_YARD);

// Strips of equal height added up across rows, tallest first: [[stripHeight, strips], ...].
function stripsByHeight(rows) {
  const strips = new Map();
  for (const r of rows) strips.set(r.stripHeight, (strips.get(r.stripHeight) || 0) + r.strips);
  return [...strips].sort((a, b) => b[0] - a[0]);
}

// A strip must come from one continuous length. Find the greatest total that fits on the
// cloth on hand. Work in eighths of an inch, bounded by HAVE (at most 1,000 yards).
function splitStrips(rows, inches) {
  const step = cutPlan.eighthInch, limit = Math.floor(inches / step);
  const strips = stripsByHeight(rows).filter(([, count]) => count > 0);
  // Each reachable total records the last strip added and the run of that height. Process
  // each height only once. An earlier way to reach a total uses none of the current height.
  const last = new Uint32Array(limit + 1), run = new Uint32Array(limit + 1);
  for (const [height, count] of strips) {
    const ticks = height / step;
    if (!Number.isInteger(ticks) || ticks <= 0) continue;
    for (let total = ticks; total <= limit; total++) {
      const before = total - ticks;
      if (last[total] || (before && !last[before])) continue;
      const used = last[before] === ticks ? run[before] : 0;
      if (used >= count) continue;
      last[total] = ticks;
      run[total] = used + 1;
    }
    if (last[limit]) break;
  }
  let total = limit;
  while (total && !last[total]) total--;
  const stock = new Map();
  while (total) {
    const ticks = last[total];
    stock.set(ticks * step, run[total]);
    total -= ticks * run[total];
  }
  return strips.map(([height, count]) => {
    const onHand = stock.get(height) || 0;
    return { height, onHand, purchase: count - onHand };
  });
}

// Keep the total waste allowance and leave enough to square the new length. The allowance
// on the new length counts toward the total. HAVE is usable full-width fabric.
function yardPurchase(rows, settings, have, shortfall) {
  const split = splitStrips(rows, have * INCHES_PER_YARD);
  const remaining = split.reduce((sum, strip) => sum + strip.height * strip.purchase, 0);
  return { split, toBuy: Math.max(shortfall, remaining ? yardsFor(remaining, settings) : 0) };
}

// Puts up to `strips` strips `height` tall into a run of precuts with equal room left, in order: each precut
// takes all it holds before the next is used. Returns the runs of equal room they become and the strips left
// over. A strip taller than the room (a too-big row) takes a precut to itself.
function fillRun(run, height, strips) {
  const each = Math.max(1, cutPlan.fitsAcross(run.room, height));
  const roomAfter = (n) => Math.max(0, run.room - n * height);
  const full = Math.min(run.precuts, Math.floor(strips / each));
  let left = strips - full * each, untouched = run.precuts - full;
  const runs = full ? [{ room: roomAfter(each), precuts: full }] : [];
  if (left > 0 && untouched > 0) {
    runs.push({ room: roomAfter(left), precuts: 1 });
    left = 0;
    untouched -= 1;
  }
  if (untouched > 0) runs.push({ room: run.room, precuts: untouched });
  return { runs, left };
}

// Runs next to each other with the same room left become one.
function joinedRuns(runs) {
  const joined = [];
  for (const run of runs) {
    const last = joined[joined.length - 1];
    if (last && Math.abs(last.room - run.room) <= EPS) last.precuts += run.precuts;
    else joined.push({ ...run });
  }
  return joined;
}

// First-fit decreasing: each strip, tallest first, goes into the first precut opened that has room for it, or
// into a new one. Precuts are kept as runs of equal room left, in the order they were opened, and a run takes a
// whole group of equal strips at once: the inspector packs every fabric on each render, and a design made 200
// times over has hundreds of thousands of strips. The count is the same as strip by strip.
function packedPrecuts(rows, length) {
  let runs = [];
  for (const [height, strips] of stripsByHeight(rows)) {
    const next = [];
    let left = strips;
    for (const run of runs) {
      if (left === 0 || cutPlan.fitsAcross(run.room, height) === 0) {
        next.push(run);
        continue;
      }
      const filled = fillRun(run, height, left);
      next.push(...filled.runs);
      left = filled.left;
    }
    if (left > 0) {
      const opened = { room: length, precuts: Math.ceil(left / Math.max(1, cutPlan.fitsAcross(length, height))) };
      next.push(...fillRun(opened, height, left).runs);
    }
    runs = joinedRuns(next);
  }
  return runs.reduce((sum, run) => sum + run.precuts, 0);
}

// Whole precuts; a fat quarter also covers the strips' length plus the waste percentage. A strip taller than the
// precut counts as one precut's length there, since it takes a precut to itself. Nothing is added for
// straightening: the precut is used as it comes.
function precutsFor(rows, precut, settings) {
  const packed = packedPrecuts(rows, precut.length);
  if (!precut.waste) return packed;
  const inches = rows.reduce((sum, r) => sum + r.strips * Math.min(r.stripHeight, precut.length), 0);
  return Math.max(packed, cutPlan.roundUp((inches * (1 + settings.waste / 100)) / precut.length, 1));
}

// A group whose rows mix units (planFabric never makes one) is counted by the yard from its rows' lengths.
function amountFor(rows, settings) {
  const usedInches = rows.reduce((sum, r) => sum + r.lengthUsed, 0);
  const unit = rows[0].unit;
  const precut = rows.every((r) => r.unit === unit) ? precutOf(unit) : null;
  return {
    unit: precut ? unit : 'yd',
    value: precut ? precutsFor(rows, precut, settings) : yardsFor(usedInches, settings),
    usedInches,
    atLeast: rows.some((r) => r.tooBig),
  };
}

// Whether a charm or layer cake fabric's rows, each cut from squares of its own, would take more squares than the
// fabric is counted in: packedPrecuts fits all its strips into the squares together, tallest first, so shorter strips
// fill the room taller ones leave. Only the rows of pieces count: no binding is cut from squares. A row too big for
// its square (only a caller of fabricAmounts can hand one in) counts its strips, as packedPrecuts does.
function sharesPrecuts(rows, amount) {
  if (!isPrecutSquare(amount.unit)) return false;
  const length = UNITS[amount.unit].length;
  const ownSquares = rows.filter((r) => r.binding !== true)
    .reduce((sum, r) => sum + cutPlan.roundUp(r.strips / Math.max(1, cutPlan.fitsAcross(length, r.stripHeight)), 1), 0);
  return ownSquares > amount.value;
}

function fabricAmounts(plannedRows, settings) {
  return [...rowsByFabric(plannedRows)].map(([fabricId, rows]) => {
    const amount = amountFor(rows, settings);
    return { fabricId, rows, amount, sharesPrecuts: sharesPrecuts(rows, amount) };
  });
}

// ---------------------------------------------------------------- backing, binding, batting
// Wide backing fabric, 108″ on the bolt, less selvages.
const WIDE_BACKING_WIDTH = 106;
// Panels of backing sewn side by side overlap by a 1″ seam.
const BACKING_SEAM = 1;
// Binding: extra length for turning corners and joining the ends.
const BINDING_EXTRA = 12;
// The least backing left past the quilt on each side for a backing of one length fewer to be offered: with less
// there is too little to baste or load on a frame.
const FEWER_BACKING_MIN_EXTRA = 3;
// Packaged batting, smallest first. Makers' sizes differ a little, so these are typical figures.
const BATTING_SIZES = [
  { name: 'Crib', w: 45, h: 60 },
  { name: 'Throw', w: 60, h: 60 },
  { name: 'Twin', w: 72, h: 90 },
  { name: 'Full', w: 81, h: 96 },
  { name: 'Queen', w: 90, h: 108 },
  { name: 'King', w: 120, h: 120 },
];

// Rounding a patch centre can push an edge half a drawing step past the canvas.
// Check each edge independently so a real overhang on the opposite side survives.
const canvasEdge = (position, edge) => Math.abs(position - edge) <= measurements.POSITION_TOLERANCE ? edge : position;

// The canvas, grown to take in every piece that reaches past it; a piece with an unreadable shape is left out.
function quiltBox(state) {
  const shapes = new Map(state.shapes.map((s) => [s.id, s]));
  const { width, height } = state.quilt;
  const points = [[0, 0], [width, height]];
  for (const piece of state.pieces) {
    const shape = shapes.get(piece.shapeId);
    if (shape && cutPlan.cleanOutline(shape.points)) points.push(...geo.pieceWorldPoints(piece, shape));
  }
  const { minX, minY, maxX, maxY } = geo.bounds(points);
  return { w: canvasEdge(maxX, width) - canvasEdge(minX, 0), h: canvasEdge(maxY, height) - canvasEdge(minY, 0) };
}

const backingLengths = (panels, panelLength) => {
  const inches = panels * panelLength;
  return { panels, panelLength, inches, yards: cutPlan.roundUp(inches / INCHES_PER_YARD, 0.25) };
};

const backingOption = (side, panelLength, W) => backingLengths(cutPlan.spanCount(side, W, BACKING_SEAM), panelLength);

// An unseamed backing wins a tie on yards.
const byYards = (a, b) => a.yards - b.yards || a.panels - b.panels || a.inches - b.inches;

// Panels run either way.
function backingOptions(needW, needH, W) {
  return [backingOption(needW, needH, W), backingOption(needH, needW, W)].sort(byYards);
}

// One length fewer than backingOption needs, where the joined lengths still pass the quilt's own side by the
// minimum on each side. `side` is the need across the lengths, `quiltSide` the quilt's own measure there.
function fewerBackingOption(side, quiltSide, panelLength, W) {
  const panels = cutPlan.spanCount(side, W, BACKING_SEAM) - 1;
  if (panels < 1) return null;
  const spare = (panels * W - (panels - 1) * BACKING_SEAM - quiltSide) / 2;
  if (spare < FEWER_BACKING_MIN_EXTRA - EPS) return null;
  // Rounded down, so the figure shown is never more than the quilt really gets.
  const extraEachSide = Math.floor(spare / cutPlan.eighthInch + EPS) * cutPlan.eighthInch;
  return { ...backingLengths(panels, panelLength), extraEachSide };
}

// The cheapest way round, offered only when it is cheaper than the standard backing and has fewer lengths: turned
// the other way it can have as many, in shorter pieces, which is not "one length fewer".
function fewerBacking(box, needW, needH, W, standard) {
  const [best] = [fewerBackingOption(needW, box.w, needH, W), fewerBackingOption(needH, box.h, needW, W)]
    .filter(Boolean).sort(byYards);
  return best && best.panels < standard.panels && best.yards < standard.yards ? best : null;
}

// The smallest packaged size that covers the need with the batting either way up, as it is listed.
function battingSize(needW, needH) {
  const covers = (listed, w, h) => w <= listed.w + EPS && h <= listed.h + EPS;
  const size = BATTING_SIZES.find((listed) => covers(listed, needW, needH) || covers(listed, needH, needW));
  return size ? { ...size } : null;
}

// Exact usable continuous 45° bias strip length from one square of side `side` via the asymmetric 2-seam bias-tube method:
// Yield(S) = (floor((S - s) / (b·√2)) · (S - 3s) + 2s)·√2 - b.
function biasSquareYield(side, stripWidth, seam) {
  if (!(side > 3 * seam + EPS) || !(stripWidth > EPS)) return 0;
  const rows = Math.floor((side - seam) / (stripWidth * Math.SQRT2) + EPS);
  if (rows < 1) return 0;
  return Math.max(0, (rows * (side - 3 * seam) + 2 * seam) * Math.SQRT2 - stripWidth);
}

// Solves for the smallest ⅛″-snapped square side S <= maxSide (splitting into multiple equal bias tubes joined with 45°
// diagonal seams only when one maxSide square cannot cover the perimeter + BINDING_EXTRA).
function biasBinding(w, h, settings, maxSide = settings.width) {
  const W = settings.width, b = settings.bindingStrip, s = settings.seam, step = cutPlan.eighthInch;
  const need = 2 * (w + h) + BINDING_EXTRA;
  const cap = Math.floor(Math.min(W, maxSide) / step + EPS) * step;
  const minSide = cutPlan.roundUp(b * Math.SQRT2 + 3 * s, step);
  const maxOne = biasSquareYield(cap, b, s);
  if (cap < minSide - EPS || maxOne <= b + EPS) return null;
  const squares = maxOne >= need - EPS ? 1 : 1 + Math.ceil((need - maxOne) / (maxOne - b) - EPS);
  const totalYield = (side) => squares * biasSquareYield(side, b, s) - (squares - 1) * b;
  let lo = Math.round(minSide / step), hi = Math.round(cap / step);
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (totalYield(mid * step) >= need - EPS) hi = mid;
    else lo = mid + 1;
  }
  const squareSide = lo * step;
  const perStrip = Math.max(1, cutPlan.fitsAcross(W, squareSide));
  const strips = Math.ceil(squares / perStrip);
  const lengthUsed = strips * squareSide;
  const inches = lengthUsed + SQUARING_INCHES;
  return {
    grain: 'bias',
    squares,
    squareSide,
    perStrip,
    strips,
    stripWidth: b,
    need,
    yieldInches: geo.round(totalYield(squareSide)),
    lengthUsed,
    inches,
    yards: cutPlan.roundUp(inches / INCHES_PER_YARD, EIGHTH_YARD),
  };
}

function binding(w, h, settings, grain = 'straight') {
  if (grain === 'bias') {
    const bias = biasBinding(w, h, settings);
    if (bias) return bias;
  }
  const W = settings.width, stripWidth = settings.bindingStrip;
  const need = 2 * (w + h) + BINDING_EXTRA;
  const strips = cutPlan.spanCount(need, W, stripWidth);
  const inches = strips * stripWidth + SQUARING_INCHES;
  return { strips, stripWidth, inches, yards: cutPlan.roundUp(inches / INCHES_PER_YARD, EIGHTH_YARD) };
}

// Straight binding needs a joinable unit (yard, fat quarter, jelly roll); continuous 45° bias binding needs a wide cut
// square, which excludes 2½″ jelly roll strips as well as charm and layer-cake squares.
function holdsBinding(unit, grain = 'straight') {
  const precut = precutOf(unit);
  if (grain === 'bias') return !precut || unit === 'fatQuarter';
  return !precut || precut.joins;
}

// The binding as one more planned row of the fabric it is counted in, so that fabric's amount takes in its strips
// (or continuous bias-tube square(s)) and the waste is added once to the sum. null in a unit that cannot carry it.
function bindingRow(box, settings, fabricId, unit, grain = 'straight') {
  if (!holdsBinding(unit, grain)) return null;
  const precut = precutOf(unit);
  const width = precut ? Math.min(precut.width, settings.width) : settings.width;
  if (grain === 'bias') {
    const maxSide = precut ? Math.min(width, precut.length) : width;
    const b = biasBinding(box.w, box.h, { ...settings, width }, maxSide);
    if (!b) return null;
    return {
      fabricId, binding: true, bindingGrain: 'bias', squares: b.squares, squareSide: b.squareSide, bindingStrip: b.stripWidth,
      count: 1, pieceIds: [], reversed: false, recipe: null, flags: { template: false, odd: false },
      cuts: b.squares, strips: b.strips, stripHeight: b.squareSide, lengthUsed: b.lengthUsed,
      perStrip: b.perStrip, usedWidth: b.strips === 1 ? b.squares * b.squareSide : null, spare: 0,
      join: null, tooBig: false, unit, width, unitMiss: false,
    };
  }
  const { strips, stripWidth } = binding(box.w, box.h, { ...settings, width });
  return {
    fabricId, binding: true, count: 1, pieceIds: [], reversed: false, recipe: null, flags: { template: false, odd: false },
    cuts: strips, strips, stripHeight: stripWidth, lengthUsed: strips * stripWidth, perStrip: null, usedWidth: null, spare: 0,
    join: null, tooBig: false, unit, width, unitMiss: false,
  };
}

// Several copies may be finished differently, so the guide leaves finishing out for them.
function finishing(state, settings, measured) {
  if (settings.copies > 1) return null;
  const box = measured || quiltBox(state);
  const needW = cutPlan.roundUp(box.w + 2 * settings.backingExtra, cutPlan.eighthInch);
  const needH = cutPlan.roundUp(box.h + 2 * settings.backingExtra, cutPlan.eighthInch);
  const standard = backingOptions(needW, needH, settings.width)[0];
  const grain = cutPlan.bindingGrainOf(state.quilt);
  return {
    box,
    backing: {
      needW,
      needH,
      standard,
      wide: backingOptions(needW, needH, WIDE_BACKING_WIDTH)[0],
      fewer: fewerBacking(box, needW, needH, settings.width, standard),
    },
    binding: binding(box.w, box.h, settings, grain),
    batting: { w: needW, h: needH, size: battingSize(needW, needH) },
  };
}

export const yardage = { units: UNITS, unitFor, isPrecutSquare, joinLayout, planRow, planFabric, rowsByFabric, planGroups, shareStrips, givesOfRow, maxTakersPerGiver: MAX_TAKERS_PER_GIVER, cutName, alongStrip, ownCuts, cutsInLastStrip, fabricAmounts, yardPurchase, quiltBox, backingOptions, biasSquareYield, biasBinding, binding, holdsBinding, bindingRow, finishing, squaringInches: SQUARING_INCHES };
