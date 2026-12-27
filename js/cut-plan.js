/* Cutting plan: the numbers behind the cutting guide. Pure functions of the quilt state; no DOM, no store.
 * All lengths are in inches. */

import { cutMeasures } from './cut-measures.js';
import { cutRecipes } from './cut-recipes.js';
import { cutTemplates } from './cut-templates.js';
import { cutTriangles } from './cut-triangles.js';
import { geo } from './geometry.js';
import { measurements } from './measurements.js';

const { dist, cross, dot } = geo;
const {
  EPS, EIGHTH_INCH, SAME_LENGTH, ANGLE_SLACK, MAX_ANGLE_DRIFT, ODD_MARGIN,
  roundUp, isMultiple, snapEighth, cutSize, overCut, cleanOutline, withinAngleAndDrift,
  flipSign, isFlipped, fillRotationFor,
} = cutMeasures;
const { SEWN_WAYS, sewnCut } = cutTriangles;
const { templateWire, templateLines } = cutTemplates;
const { recipeFor, directionalRecipeFor, outlineInPrint, MITRE_EXTRA, mitredBorderAllowance } = cutRecipes;

const EIGHTHS = ['', '⅛', '¼', '⅜', '½', '⅝', '¾', '⅞'];

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const oneOf = (v, allowed, def) => (Number.isFinite(v) && allowed.includes(v) ? v : def);

// The one table of cutting settings, in the guide's order: each quilt field, its name in settings(), its
// default and the values it may hold. settings repairs file values into the range; the guide's setting boxes
// refuse typed values outside it.
const SETTING_FIELDS = [
  { field: 'seamAllowance', key: 'seam', default: 0.25, choices: [0.125, 0.25, 0.375, 0.5] },
  { field: 'fabricWidth', key: 'width', default: 40, min: 20, max: 120 },
  { field: 'wastePercent', key: 'waste', default: 10, min: 0, max: 50 },
  { field: 'backingOverage', key: 'backingExtra', default: 4, min: 0, max: 12 },
  { field: 'bindingStripWidth', key: 'bindingStrip', default: 2.5, choices: [2.25, 2.5] },
  { field: 'copies', key: 'copies', default: 1, min: 1, max: 200, whole: true },
];

// Each row without its field, key and default is its range: { choices } or { min, max, whole? }.
const SETTING_RANGES = Object.fromEntries(SETTING_FIELDS.map(({ field, key, default: def, ...range }) => [field, range]));

const settingDefaults = () => Object.fromEntries(SETTING_FIELDS.map((f) => [f.field, f.default]));

function repairedSetting(f, v) {
  if (f.choices) return oneOf(v, f.choices, f.default);
  if (!Number.isFinite(v)) return f.default;
  return clamp(f.whole ? Math.floor(v) : v, f.min, f.max);
}

// Values read from a project file are repaired here; values the quilter types are refused before they get this far.
function settings(quilt) {
  const q = quilt || {};
  return Object.fromEntries(SETTING_FIELDS.map((f) => [f.key, repairedSetting(f, q[f.field])]));
}

// n eighths as a ruler reading: 31 -> '3⅞', 4 -> '½', 0 -> '0'.
function eighthsText(n) {
  const whole = Math.floor(n / 8), part = EIGHTHS[n % 8];
  return whole || !part ? String(whole) + part : part;
}

function formatInches(x) {
  const n = Math.round(x * 8);
  if (Math.abs(x - n / 8) <= EPS) return eighthsText(n) + '″';
  return 'about ' + eighthsText(Math.max(1, n)) + '″';
}

// A trim target or sewing checkpoint must not silently move to the next
// eighth. Preserve sixteenths, and show other dimensions at drawing precision.
function formatTarget(x) {
  if (isMultiple(x, EIGHTH_INCH)) return formatInches(x);
  if (!isMultiple(x, 1 / 16)) return geo.round(x) + '″';
  const n = Math.round(x * 16), whole = Math.floor(n / 16);
  return (whole ? whole + ' ' : '') + (n % 16) + '/16″';
}

// A number to the nearest eighth, as a ruler reads it: 1.375 -> '1⅜'.
const formatEighths = (x) => eighthsText(Math.round(x * 8));
const formatYards = (x) => formatEighths(x) + ' yd';

// The format's rules for the amounts on hand the cutting guide keeps (quilt.onHand): at most maxFabrics entries, an
// amount from 0 to maxAmount, in one of units, named as a fabric's boughtAs names them (the schema's BoughtAs).
const ON_HAND_RULES = Object.freeze({
  maxFabrics: 500, maxAmount: 1000, units: Object.freeze(['yard', 'fatQuarter', 'charm', 'layerCake', 'jellyRoll']),
});

// The format's rules for the rows the cutting guide keeps ticked as cut (quilt.cutDone): at most maxRows entries, each
// a row key of at most maxKeyLength characters holding keySeparator, with a count from 1 to maxCount.
const TICK_RULES = Object.freeze({ maxRows: 2000, maxKeyLength: 200, maxCount: 1000000, keySeparator: '|' });

// Reading a saved tick and accepting a new one must use the same limits.
function isTick(key, count) {
  const { maxKeyLength, keySeparator, maxCount } = TICK_RULES;
  return typeof key === 'string' && key.length <= maxKeyLength && key.includes(keySeparator) &&
    Number.isInteger(count) && count >= 1 && count <= maxCount;
}


const BINDING_GRAINS = Object.freeze(['straight', 'bias']);
const bindingGrainOf = (quilt) => (ownEntry(quilt, 'bindingGrain') === 'bias' ? 'bias' : 'straight');

// The entry an object holds as its own, else undefined: an inherited one, and a property of something that is no
// object, are not read.
const ownEntry = (object, key) => (object !== null && typeof object === 'object' && Object.prototype.hasOwnProperty.call(object, key) ? object[key] : undefined);

// How the quilt makes triangles: a value for every kind of SEWING_RULES. A kind the quilt does not hold, or holds as a
// value outside its list, reads as its default.
function sewingOf(quilt) {
  const saved = ownEntry(quilt, 'sewing');
  return Object.fromEntries(Object.entries(SEWING_RULES).map(([kind, values]) => {
    const choice = ownEntry(saved, kind);
    return [kind, values.includes(choice) ? choice : values[0]];
  }));
}

// Whether a sewing choice (sewingOf's) cuts every triangle from a square, whatever the kinds' choices.
const isCuttingFirst = (choice) => choice.triangles === SEWING_RULES.triangles[0];

// ---------------------------------------------------------------- typed numbers
// The forms the size boxes read: 2, 2.5, 2,5, .5, 3/4, 1 1/2, 1-1/2, 1½, ½. A fraction is a proper one.
const DECIMAL = /^(?:[0-9]+(?:[.,][0-9]*)?|[.,][0-9]+)$/;
const FRACTION = /^([0-9]+)\/([0-9]+)$/;
const WHOLE_AND_FRACTION = /^([0-9]+)[ -]([0-9]+)\/([0-9]+)$/;
const WHOLE_AND_GLYPH = /^(?:([0-9]+)[ -]?)?([⅛¼⅜½⅝¾⅞])$/;
const FRACTION_GLYPHS = { '⅛': 1 / 8, '¼': 1 / 4, '⅜': 3 / 8, '½': 1 / 2, '⅝': 5 / 8, '¾': 3 / 4, '⅞': 7 / 8 };

const properFraction = (top, bottom) => (+top >= 1 && +top < +bottom ? top / bottom : null);

// Each form is matched as a whole pattern, so Number() only ever sees digits and one point.
function numberOf(text) {
  if (DECIMAL.test(text)) return Number(text.replace(',', '.'));
  let m = FRACTION.exec(text);
  if (m) return properFraction(m[1], m[2]);
  m = WHOLE_AND_FRACTION.exec(text);
  if (m) {
    const fraction = properFraction(m[2], m[3]);
    return fraction === null ? null : Number(m[1]) + fraction;
  }
  m = WHOLE_AND_GLYPH.exec(text);
  if (m) return Number(m[1] || 0) + FRACTION_GLYPHS[m[2]];
  return null;
}

// The number typed in one of those forms, 0 included, else null. No unit is taken off: the box that reads it does
// that. Number() reads a long enough run of digits as Infinity, so the number must also be finite.
function readNumber(text) {
  const value = numberOf(String(text).trim());
  return Number.isFinite(value) ? value : null;
}

// Whole cuts of that length side by side across W.
const fitsAcross = (W, length) => Math.floor(W / length + EPS);

// Lengths of W, each overlapping the next by overlap (a seam), needed to span length; at least one.
const spanCount = (length, W, overlap) => Math.max(1, Math.ceil((length - overlap) / (W - overlap) - EPS));

function perStrip(recipe, W, lengthAlongStrip) {
  if (recipe.kind === 'strip') return Math.max(0, Math.floor((W - recipe.lead) / recipe.advance + EPS));
  return fitsAcross(W, lengthAlongStrip);
}

// Which hand of its cut a piece is: always false for a cut that is its own mirror image. Two pieces of one
// recipe key with different hands are mirror images of each other.
const pieceHand = (piece, recipe) => recipe.chiral && (recipe.kind === 'template' && recipe.ownReversed) !== isFlipped(piece);

// The hand the piece is cut in, whether that is the quilt's second hand (reversed), and the recipe its row describes.
// The first piece of a key (in any fabric) sets the plain hand, so a quilt with one hand never says reversed, even when
// every piece is mirrored; a reversed row describes that piece's cut, the one the quilter turns over.
// plainHands: recipe key -> { hand, recipe }.
function handedness(piece, recipe, plainHands) {
  const hand = pieceHand(piece, recipe);
  if (!recipe.chiral) return { hand, reversed: false, recipe };
  if (!plainHands.has(recipe.key)) plainHands.set(recipe.key, { hand, recipe });
  const plain = plainHands.get(recipe.key);
  return hand === plain.hand ? { hand, reversed: false, recipe } : { hand, reversed: true, recipe: plain.recipe };
}

// A piece's recipe, or null when its shape is gone or unreadable. Each shape and scale is worked out once, and
// only when a piece of it is asked for; the call goes through cutPlan so a test can count it.
function recipeLookup(state, seam, drawings) {
  const shapes = new Map(state.shapes.map((s) => [s.id, s]));
  const recipes = new Map();
  const fabrics = new Map(state.fabrics.filter((f) => f.directional).map((f) => [f.id, f]));
  return (piece) => {
    const shape = shapes.get(piece.shapeId);
    if (!shape) return null;
    const scale = geo.pieceScale(piece), fabric = fabrics.get(piece.fabricId);
    const fixed = piece.exactCut === true;
    let memo = piece.shapeId + '|' + scale + (fixed ? '|repeat' : '');
    if (fabric) {
      // Keep the same normalized angle as the recipe, including either side of a quarter-turn threshold.
      const fillRot = fillRotationFor(piece, fabric);
      memo = 'dir|' + memo + '|' + fillRot + '|' + flipSign(piece.flipX) + '|' + flipSign(piece.flipY) + '|' + fabric.kind;
    }
    if (recipes.has(memo)) return recipes.get(memo);
    const recipe = fabric
      ? directionalRecipeFor(shape, piece, fabric, seam, fixed)
      : cutPlan.recipeFor(shape, scale, seam, fixed);
    const grouped = drawings && recipe?.kind === 'template'
      ? cutTemplates.withStock(recipe, shape, scale, drawings) : recipe;
    recipes.set(memo, grouped);
    return grouped;
  };
}

// Each run groups its own drawings, including when only the selected
// patches are being checked in the inspector.
function recipesFor(state, seam, pieces, skip) {
  const lookup = recipeLookup(state, seam, new Map());
  const entries = [];
  for (const piece of pieces) {
    if (!skip?.has(piece.id)) entries.push({ piece, recipe: lookup(piece) });
  }
  return entries;
}

// Each fabric's place in the library, by id.
const fabricOrderOf = (state) => new Map(state.fabrics.map((f, i) => [f.id, i]));
// Fabric ids in library order, by their places (fabricOrderOf's).
const inLibraryOrder = (fabricOrder, fabricIds) => fabricIds.slice().sort((a, b) => fabricOrder.get(a) - fabricOrder.get(b));

// The guide's rows: { rows, missing }. sewing, a sewing choice (cutPlan.sewingOf's, or part of one), is optional; absent
// or cutting first, every piece is cut by its recipe. Sewing first, the pieces of the sets a way of sewing makes leave
// their rows for rows of squares sewn first (sewnRows), and the result also carries sewn: { sets, units, stillCut }.
function rows(state, settings, sewing) {
  const choice = sewingOf({ sewing });
  if (isCuttingFirst(choice)) {
    const cut = cutRows(state, settings, null);
    return { rows: sortedRows(state, cut.rows), missing: cut.missing };
  }
  const { rows: starts, pieceIds, sewn } = sewnRows(state, settings, choice);
  const cut = cutRows(state, settings, pieceIds);
  return { rows: sortedRows(state, [...cut.rows, ...starts]), missing: cut.missing, sewn };
}

// Each piece not in sewnPieceIds (a Set, or null for none) by its recipe: rows of one fabric, recipe key and hand,
// counted times Make, and the pieces with no recipe.
function cutRows(state, settings, sewnPieceIds) {
  const fabricOrder = fabricOrderOf(state);
  const groups = new Map(), plainHands = new Map(), missing = [];
  for (const { piece, recipe } of recipesFor(state, settings.seam, state.pieces, sewnPieceIds)) {
    if (!recipe) {
      missing.push(piece.id);
      continue;
    }
    const fabricId = fabricOrder.has(piece.fabricId) ? piece.fabricId : null;
    // A row's pieces share one recipe key and one of its hands, so its first piece gives the row's hand.
    const { hand, reversed, recipe: rowRecipe } = handedness(piece, recipe, plainHands);
    const groupKey = (fabricId === null ? '-' : '+' + fabricId) + '\n' + recipe.key + '\n' + reversed;
    let row = groups.get(groupKey);
    if (!row) {
      row = {
        fabricId, count: 0, pieceIds: [], hand, reversed, recipe: rowRecipe, flags: { template: rowRecipe.kind === 'template', odd: rowRecipe.odd },
        ...(rowRecipe.directional ? { directional: true } : {}),
      };
      groups.set(groupKey, row);
    }
    row.pieceIds.push(piece.id);
  }
  const list = [...groups.values()];
  for (const row of list) row.count = row.pieceIds.length * settings.copies;
  return { rows: list, missing };
}

// A fabric's rows together, in library order (no fabric last), each fabric's largest cut first.
function sortedRows(state, list) {
  const fabricOrder = fabricOrderOf(state);
  const order = (row) => (row.fabricId === null ? state.fabrics.length : fabricOrder.get(row.fabricId));
  const byKey = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  return list.sort((a, b) => order(a) - order(b) || b.recipe.cutW - a.recipe.cutW || b.recipe.cutH - a.recipe.cutH ||
    byKey(a.recipe.key, b.recipe.key) || a.reversed - b.reversed);
}

// ---------------------------------------------------------------- what is sewn first
// Sets of pieces a quilter can sew before cutting them apart, found from the drawing: triangle squares, hourglass
// squares (of two fabrics, or three), flying geese, and corners sewn on. A triangle here is a piece cut from a square
// on the diagonal, on the ruler (a triangle to trim is cut first, always).

// Two points this close are one point: a quilter's hand placement lands within it, and a triangle ⅛″ off does not.
const REACH = 1 / 16;
// Points are filed on a grid of this step, so a point within REACH of another lies in its cell or a neighbour.
const FILING_STEP = EIGHTH_INCH;
const ROUND_THE_TURN = 4;

const midpoint = (edge) => [(edge[0][0] + edge[1][0]) / 2, (edge[0][1] + edge[1][1]) / 2];
const meets = (a, b) => dist(a, b) <= REACH;
const sameEdge = (e, f) => (meets(e[0], f[0]) && meets(e[1], f[1])) || (meets(e[0], f[1]) && meets(e[1], f[0]));
// Positive when p lies left of the line along edge, negative when right, 0 on it.
const sideOf = (edge, p) => cross([edge[1][0] - edge[0][0], edge[1][1] - edge[0][1]], [p[0] - edge[0][0], p[1] - edge[0][1]]);
const onOppositeSides = (edge, p, q) => sideOf(edge, p) * sideOf(edge, q) < 0;
const edgesOf = (pts) => pts.map((p, i) => [p, pts[(i + 1) % pts.length]]);

// Items filed by a point; around(point) gives every item filed within REACH of it (and a few further).
function pointFile() {
  const cells = new Map();
  const cellOf = (point) => [Math.round(point[0] / FILING_STEP), Math.round(point[1] / FILING_STEP)];
  return {
    add(point, item) {
      const [i, j] = cellOf(point), key = i + ',' + j;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(item);
    },
    around(point) {
      const [i, j] = cellOf(point), found = [];
      for (let di = -1; di <= 1; di++) {
        for (let dj = -1; dj <= 1; dj++) {
          const items = cells.get(i + di + ',' + (j + dj));
          if (items) found.push(...items);
        }
      }
      return found;
    },
  };
}

// A triangle as placed: its long edge, its corner (the point opposite), its short edges and the fabric it is cut from
// (null when it has none in the library). pts are its three world points.
function placedTriangle(piece, recipe, pts, fabricId) {
  const edges = edgesOf(pts), longest = [0, 1, 2].reduce((best, i) => (dist(...edges[i]) > dist(...edges[best]) ? i : best), 0);
  return { piece, recipe, fabricId, pts, long: edges[longest], corner: pts[(longest + 2) % 3], short: [edges[(longest + 1) % 3], edges[(longest + 2) % 3]] };
}

// The triangle's point that is not on edge, one of its own.
const pointOff = (triangle, edge) => triangle.pts.find((p) => p !== edge[0] && p !== edge[1]);

// Two triangles that share a short edge, each on its own side of it, or null.
const shareShortEdge = (t, u) => t.short.some((e) => u.short.some((f) => sameEdge(e, f) && onOppositeSides(e, pointOff(t, e), pointOff(u, f))));

// Four triangles round one point, in order of the angle from it to each one's long-edge midpoint, when each shares a
// short edge with the next and the fourth with the first; else null. The angle, not a test of quadrants: an upright
// hourglass has its long-edge midpoints on the axes, where a sign meets ±1e-16 noise.
function roundThePoint(four, point) {
  const angle = (t) => { const m = midpoint(t.long); return Math.atan2(m[1] - point[1], m[0] - point[0]); };
  const turn = four.slice().sort((a, b) => angle(a) - angle(b));
  return turn.every((t, i) => shareShortEdge(t, turn[(i + 1) % turn.length])) ? turn : null;
}

// What four fabrics round a point make: A, B, A, B an hourglass; A, B, A, C a three-fabric hourglass, A shared; else null.
function hourglassFabrics(f) {
  if (f.some((id) => id === null)) return null;
  if (f[0] === f[2] && f[1] === f[3] && f[0] !== f[1]) return { pair: [f[0], f[1]] };
  for (const at of [0, 1]) {
    const shared = f[at], others = [f[at + 1], f[(at + 3) % 4]];
    if (f[at + 2] === shared && others[0] !== others[1] && !others.includes(shared)) return { shared, others };
  }
  return null;
}

// The rectangle a base and its corner triangles fill, as rectRecipe words a size, or null when they fill none: every
// corner of the rectangle a point of the base or a triangle's right angle, every point of the base on its sides, and
// the areas adding up. The rectangle is measured along a corner triangle's legs, so a quilt turned on point still fits.
function filledRectangle(base, corners) {
  const leg = corners[0].short[0], along = geo.unit([leg[1][0] - leg[0][0], leg[1][1] - leg[0][1]]), across = [-along[1], along[0]];
  const inFrame = (p) => [dot(p, along), dot(p, across)];
  const basePoints = base.pts.map(inFrame), rightAngles = corners.map((t) => inFrame(t.corner));
  const box = geo.bounds(basePoints.concat(rightAngles));
  const onX = (x) => Math.abs(x - box.minX) <= REACH || Math.abs(x - box.maxX) <= REACH;
  const onY = (y) => Math.abs(y - box.minY) <= REACH || Math.abs(y - box.maxY) <= REACH;
  const boxCorners = [[box.minX, box.minY], [box.maxX, box.minY], [box.maxX, box.maxY], [box.minX, box.maxY]];
  const area = geo.polygonArea(base.pts) + corners.reduce((sum, t) => sum + dist(...t.short[0]) ** 2 / 2, 0);
  const fills = rightAngles.every(([x, y]) => onX(x) && onY(y)) && basePoints.every(([x, y]) => onX(x) || onY(y)) &&
    boxCorners.every((c) => basePoints.some((p) => meets(p, c)) || rightAngles.some((p) => meets(p, c))) &&
    Math.abs(box.w * box.h - area) <= (box.w + box.h) * REACH;
  if (!fills) return null;
  const big = snapEighth(Math.max(box.w, box.h)), small = snapEighth(Math.min(box.w, box.h));
  return big - small <= SAME_LENGTH ? [big] : [big, small];
}

// The quilt's pieces as the search sees them: its triangles cut from squares, and the other pieces with a fabric in
// the library (bases a corner can be sewn on). Each with its world points and its fabric (null when none in the library).
function placedPieces(state, settings, fabricOrder) {
  const recipeOf = recipeLookup(state, settings.seam);
  const shapes = new Map(state.shapes.map((s) => [s.id, s]));
  const triangles = [], bases = [];
  for (const piece of state.pieces) {
    const recipe = recipeOf(piece);
    if (!recipe || recipe.directional) continue;
    const fabricId = fabricOrder.has(piece.fabricId) ? piece.fabricId : null;
    const pts = geo.pieceWorldPoints(piece, shapes.get(piece.shapeId));
    if (recipe.kind === 'square-cut') triangles.push(placedTriangle(piece, recipe, pts, fabricId));
    else if (fabricId !== null) bases.push({ piece, fabricId, pts });
  }
  return { triangles, bases };
}

// Joining edges depends on geometry. Sew-first batches additionally require
// assigned fabrics, with groups ordered by their library positions.
function triangleSearch(triangles, fabricOrder) {
  const taken = new Set();
  const isFree = (t) => !taken.has(t), available = (t) => isFree(t) && (!fabricOrder || t.fabricId !== null);
  const halves = triangles.filter((t) => t.recipe.diagonal === 'once');
  const byLongEdge = pointFile();
  halves.forEach((t) => byLongEdge.add(midpoint(t.long), t));
  // An available half-square triangle whose long edge is edge, and that fits accepts.
  function halfOn(edge, fits) {
    const nearby = byLongEdge.around(midpoint(edge));
    const matches = (o) => available(o) && sameEdge(o.long, edge) && fits(o);
    // A sewing batch takes the first free partner. A measured edge
    // requires a unique partner so overlapping patches cannot imply a fit.
    if (fabricOrder) return nearby.find(matches);
    const candidates = nearby.filter(matches);
    return candidates.length === 1 ? candidates[0] : null;
  }
  return {
    halves, quarters: triangles.filter((t) => t.recipe.diagonal === 'twice'), taken, isFree, available, halfOn,
    take: (list) => list.forEach((t) => taken.add(t)),
    inLibraryOrder: (fabricIds) => inLibraryOrder(fabricOrder, fabricIds),
    // halfOn's triangle, on the side of edge away from point.
    halfAcross: (edge, point, fits) => halfOn(edge, (o) => fits(o) && onOppositeSides(edge, o.corner, point)),
  };
}

const pieceIdsOf = (triangles) => triangles.map((t) => t.piece.id);

function* quarterSquares(search) {
  const byCorner = pointFile();
  search.quarters.forEach((t) => byCorner.add(t.corner, t));
  for (const t of search.quarters) {
    if (!search.isFree(t)) continue;
    const four = byCorner.around(t.corner).filter((o) => search.isFree(o) && o.recipe.key === t.recipe.key && meets(o.corner, t.corner));
    const turn = four.length === ROUND_THE_TURN ? roundThePoint(four, t.corner) : null;
    if (turn) yield turn;
  }
}

function* halfSquares(search, accepts) {
  for (const t of search.halves) {
    if (!search.available(t)) continue;
    const partner = search.halfAcross(t.long, t.corner, (o) => o !== t && o.recipe.key === t.recipe.key && accepts(t, o));
    if (partner) yield [t, partner];
  }
}

// A goose shares its two short edges with the long edges of half-size
// triangles on the opposite sides. Fabric requirements apply only to batching.
function* flyingGeese(search) {
  for (const goose of search.quarters) {
    if (!search.available(goose)) continue;
    const w = goose.recipe.finished[0], h = w / 2;
    const fits = (o) => Math.abs(o.recipe.finished[0] - h) <= SAME_LENGTH;
    const sides = goose.short.map((edge) => search.halfAcross(edge, pointOff(goose, edge), fits));
    if (sides[0] && sides[1] && sides[0] !== sides[1]) yield { goose, sides, finished: [w, h] };
  }
}

// The pressed size of a loose unit is independent of its fabrics. Only
// index triangles left in the cut list, including any that need trimming.
function* looseUnits(rows, pieces, shapes) {
  const triangles = [];
  for (const { recipe, pieceIds } of rows) {
    if (recipe.kind !== 'square-cut' || recipe.sewn) continue;
    for (const id of pieceIds) {
      const piece = pieces.get(id);
      const points = geo.pieceWorldPoints(piece, shapes.get(piece.shapeId));
      triangles.push(placedTriangle(piece, recipe, points, piece.fabricId));
    }
  }
  if (!triangles.length) return;
  const search = triangleSearch(triangles);
  for (const groups of [halfSquares(search, () => true), quarterSquares(search)]) {
    for (const group of groups) {
      search.take(group);
      const side = group[0].recipe.finished[0];
      yield { pieceIds: pieceIdsOf(group), finished: [side, side] };
    }
  }
  // Two overlapping geese can claim the same wing. Skip both instead of
  // resolving an ambiguous measurement by the order of the cut rows.
  const geese = [...flyingGeese(search)], uses = new Map();
  for (const { sides } of geese) for (const side of sides) uses.set(side, (uses.get(side) || 0) + 1);
  for (const { goose, sides, finished } of geese) {
    if (sides.every((side) => uses.get(side) === 1)) yield { pieceIds: pieceIdsOf([goose, ...sides]), finished };
  }
}

// 1. Hourglass squares: two fabrics alternating or three with the opposite two alike.
function hourglassSets(search) {
  const hourglasses = [], threeFabricHourglasses = [];
  for (const turn of quarterSquares(search)) {
    const fabrics = hourglassFabrics(turn.map((o) => o.fabricId));
    if (!fabrics) continue;
    const set = { pieceIds: pieceIdsOf(turn), finished: turn[0].recipe.finished.slice() };
    if (fabrics.pair) hourglasses.push({ ...set, fabricIds: search.inLibraryOrder(fabrics.pair) });
    else threeFabricHourglasses.push({ ...set, sharedFabricId: fabrics.shared, fabricIds: search.inLibraryOrder(fabrics.others) });
    search.take(turn);
  }
  return { hourglasses, threeFabricHourglasses };
}

// 2. Triangle squares: two half-square triangles of one recipe key and two fabrics on one long edge, each on its own
// side of it. The pieces are named in the order of their fabrics.
function triangleSquareSets(search) {
  const sets = [];
  for (const [t, partner] of halfSquares(search, (a, b) => a.fabricId !== b.fabricId)) {
    const pair = search.inLibraryOrder([t.fabricId, partner.fabricId]).map((id) => (id === t.fabricId ? t : partner));
    sets.push({ pieceIds: pieceIdsOf(pair), fabricIds: pair.map((o) => o.fabricId), finished: t.recipe.finished.slice() });
    search.take(pair);
  }
  return sets;
}

// 3. Flying geese: sew the wings in one fabric different from the goose.
function gooseSets(search) {
  const sets = [];
  for (const { goose, sides, finished } of flyingGeese(search)) {
    const sideFabricId = sides[0].fabricId;
    if (sides[1].fabricId !== sideFabricId || sideFabricId === goose.fabricId) continue;
    sets.push({ goose: goose.piece.id, sides: pieceIdsOf(sides), gooseFabricId: goose.fabricId, sideFabricId, finished });
    search.take([goose, ...sides]);
  }
  return sets;
}

// 4. Corners sewn on: a base with half-square triangles of one other fabric and one leg on its edges, outside it,
// the whole a rectangle with their right angles at its corners.
function cornerSets(search, bases) {
  const sets = [];
  for (const base of bases) {
    const inward = Math.sign(geo.signedArea(base.pts));
    // On the side of the edge away from the base's inside.
    const outside = (edge) => (o) => sideOf(edge, o.corner) * inward < 0;
    const corners = [...new Set(edgesOf(base.pts).map((edge) => search.halfOn(edge, outside(edge))).filter(Boolean))];
    if (!corners.length) continue;
    const { fabricId, recipe } = corners[0];
    const alike = corners.every((t) => t.fabricId === fabricId && Math.abs(t.recipe.finished[0] - recipe.finished[0]) <= SAME_LENGTH);
    const finished = alike && fabricId !== base.fabricId ? filledRectangle(base, corners) : null;
    if (!finished) continue;
    sets.push({
      base: base.piece.id, baseFabricId: base.fabricId, finished,
      corners: corners.map((t) => ({ pieceId: t.piece.id, fabricId: t.fabricId, leg: t.recipe.finished[0] })),
    });
    search.take(corners);
  }
  return sets;
}

// Every triangle in no set, under the first reason that applies: to trim, no fabric, or no partner to sew it with.
function stillCutOf(triangles, taken) {
  const stillCut = { meetNone: [], noFabric: [], toTrim: [] };
  for (const t of triangles) {
    if (taken.has(t)) continue;
    const reason = t.recipe.trim ? 'toTrim' : t.fabricId === null ? 'noFabric' : 'meetNone';
    stillCut[reason].push(t.piece.id);
  }
  return stillCut;
}

// The four passes in the design's order; each takes pieces for its sets, so no set takes a piece another has.
function findSewnSets(state, settings) {
  const fabricOrder = fabricOrderOf(state);
  const { triangles, bases } = placedPieces(state, settings, fabricOrder);
  const search = triangleSearch(triangles.filter((t) => !t.recipe.trim), fabricOrder);
  const { hourglasses, threeFabricHourglasses } = hourglassSets(search);
  const triangleSquares = triangleSquareSets(search);
  const geese = gooseSets(search);
  const corners = cornerSets(search, bases);
  return { triangleSquares, hourglasses, threeFabricHourglasses, geese, corners, stillCut: stillCutOf(triangles, search.taken) };
}

// A shape's radius: the largest distance from its box's middle to a point of it. A piece turns about that middle, its
// (x, y), so its points lie within its shape's radius times its scale of there, wherever the shape's points start.
function shapeRadius(shape) {
  const b = geo.shapeBounds(shape), middle = [b.w / 2, b.h / 2];
  return Math.max(...shape.points.map((p) => dist(p, middle)));
}

// The pieces near the selected ones (ids): every piece that could be in a set with one of them, or with a partner of
// theirs. r is the largest piece radius in the quilt: each shape a piece uses, at the largest scale a piece gives it,
// so the side panel stays quick on a big quilt with no radius worked out per piece.
function piecesNear(state, ids) {
  const shapes = new Map(state.shapes.map((s) => [s.id, s])), wanted = new Set(ids), boxes = [], largestScaleOf = new Map();
  for (const p of state.pieces) {
    const shape = shapes.get(p.shapeId);
    if (!shape) continue;
    const scale = geo.pieceScale(p);
    if (!(largestScaleOf.get(p.shapeId) >= scale)) largestScaleOf.set(p.shapeId, scale);
    if (wanted.has(p.id)) boxes.push(geo.bounds(geo.pieceWorldPoints(p, shape)));
  }
  if (!boxes.length) return [];
  let r = 0;
  for (const [shapeId, scale] of largestScaleOf) r = Math.max(r, shapeRadius(shapes.get(shapeId)) * scale);
  const reach = 2 * (2 * r + REACH);
  const box = geo.bounds(boxes.flatMap((b) => [[b.minX, b.minY], [b.maxX, b.maxY]]));
  return state.pieces.filter((p) => shapes.has(p.shapeId) &&
    p.x >= box.minX - reach && p.x <= box.maxX + reach && p.y >= box.minY - reach && p.y <= box.maxY + reach);
}

// What the finder keeps of the last quilt it was asked about: the side panel asks on every render, and checking the
// input costs far less than a search. Every edit makes new piece objects, except removing a fabric, which changes the
// fabric ids. The one piece of state this module keeps; callers never change what it returns. Each answer goes when the
// input changes, or when its choice or selection does: answer, the whole quilt's sets; gathered, those sets gathered
// under the last choice asked (gatheredSets); whole, how each of their pieces is sewn under the last choice asked;
// near, how the last selection asked is sewn, under its choice (sewnPieces).
let kept = null;
const sewingInput = (state, settings) => ({
  pieces: state.pieces.slice(), shapes: state.shapes,
  fabricIds: state.fabrics.map((f) => f.id),
  directionalFlags: state.fabrics.map((f) => Boolean(f.directional)),
  seam: settings.seam,
});
const isSameSewingInput = (input, state, settings) => input.shapes === state.shapes && input.seam === settings.seam &&
  input.pieces.length === state.pieces.length && input.fabricIds.length === state.fabrics.length &&
  input.fabricIds.every((id, i) => id === state.fabrics[i].id) &&
  input.directionalFlags.every((flag, i) => flag === Boolean(state.fabrics[i].directional)) &&
  input.pieces.every((p, i) => p === state.pieces[i]);

// What is kept for this input: the last one's, or nothing yet when the input is new.
function keptFor(state, settings) {
  if (!kept || !isSameSewingInput(kept.input, state, settings)) {
    kept = { input: sewingInput(state, settings), answer: null, gathered: null, whole: null, near: null };
  }
  return kept;
}

// What is kept for this input, with the whole quilt's sets found.
function keptSearch(state, settings) {
  const record = keptFor(state, settings);
  if (!record.answer) record.answer = findSewnSets(state, settings);
  return record;
}

// What can be sewn first: { triangleSquares, hourglasses, threeFabricHourglasses, geese, corners, stillCut }, fabric
// pairs named in library order. options.near: piece ids; the sets are then found only among the pieces near them,
// and that answer is not kept.
function sewnSets(state, settings, options) {
  if (options && options.near) return findSewnSets({ ...state, pieces: piecesNear(state, options.near) }, settings);
  return keptSearch(state, settings).answer;
}

// ---------------------------------------------------------------- rows sewn first
// How each kind of set is made: by the choice of the sewing list named, or always one way (D1-4).
const KIND_WAYS = {
  triangleSquares: { choice: 'triangleSquares' },
  hourglasses: { always: 'twoAtATime' },
  threeFabricHourglasses: { always: 'twoAtATime' },
  geese: { choice: 'flyingGeese' },
  corners: { always: 'stitchAndFlip' },
};

// Derive the menus and the saved-value rules from the same methods. The first option
// is the default and is omitted when writing a quilt. The format schema checks this order.
const menus = {
  triangles: { cut: 'Cut from squares', sew: 'Sew first', sewAndTrim: 'Sew first, trim to size' },
};
for (const [set, { choice }] of Object.entries(KIND_WAYS)) {
  if (choice) menus[choice] = Object.fromEntries(Object.entries(SEWN_WAYS[set]).map(([id, way]) => [id, way.label]));
}
const SEWING_RULES = Object.freeze(Object.fromEntries(Object.entries(menus).map(([kind, options]) =>
  [kind, Object.freeze(Object.keys(options))])));
const sewingOptions = (kind) => SEWING_RULES[kind].map((value) => ({ value, label: menus[kind][value] }));

// The way a kind of set is sewn under sewing (a whole choice, as sewingOf gives it), or null while SEWN_WAYS has no way
// for the kind, whose sets then stay in their cut-first rows. A chosen way with no entry yet reads as the kind's default.
function wayOf(kind, sewing) {
  const ways = ownEntry(SEWN_WAYS, kind), rule = ownEntry(KIND_WAYS, kind);
  if (!ways || !rule) return null;
  if (rule.always) return ownEntry(ways, rule.always) ? rule.always : null;
  const chosen = sewing[rule.choice], way = ownEntry(ways, chosen) ? chosen : SEWING_RULES[rule.choice][0];
  return ownEntry(ways, way) ? way : null;
}

// The fabrics of a set that a part is cut from, by the part's `of` (SEWN_WAYS): each fabric of a pair, the one fabric
// of its place in the set, or a three-fabric hourglass's shared fabric or each of its other two.
const PART_FABRICS = {
  each: (set) => set.fabricIds,
  shared: (set) => [set.sharedFabricId],
  others: (set) => set.fabricIds,
  goose: (set) => [set.gooseFabricId],
  side: (set) => [set.sideFabricId],
  base: (set) => [set.baseFabricId],
  corner: (set) => [set.corners[0].fabricId],
};

// Every piece of a set, whatever its kind: a pair's or an hourglass's, a goose and its sides, a base and its corners.
const piecesOfSet = (set) => set.pieceIds || (set.goose ? [set.goose, ...set.sides] : [set.base, ...set.corners.map((c) => c.pieceId)]);

// The fabrics the given parts of a set (or of several sets) are cut from, each once, in the parts' order. Asked once per
// set of the whole quilt when the side panel shows a big selection, so it builds no list on the way.
function fabricsOfParts(parts, sets) {
  const fabricIds = new Set();
  for (const set of sets) {
    for (const part of parts) for (const fabricId of PART_FABRICS[part.of](set)) fabricIds.add(fabricId);
  }
  return [...fabricIds];
}

// The found sets of each kind that has a way of sewing, gathered one tally per kind, way, finished size, the rest of
// the sizes the way reads from a set (cutArgsOf), and the fabrics of its parts not gathered. Within a tally, groups
// hold its sets by all their fabrics, with their pieces: one group unless a part is gathered. A tally's fabricIds: those
// its sets share, in the parts' order, then those of its gathered parts, in library order.
function gatheredSets(found, sewing, fabricOrder) {
  const tallies = new Map();
  for (const kind of Object.keys(SEWN_WAYS)) {
    const way = wayOf(kind, sewing);
    if (!way) continue;
    const entry = SEWN_WAYS[kind][way], parts = Object.values(entry.parts);
    const shared = parts.filter((part) => !part.gathered), gathered = parts.filter((part) => part.gathered);
    for (const set of found[kind]) {
      const cutArgs = entry.cutArgsOf ? entry.cutArgsOf(set) : {}, fabricIds = fabricsOfParts(shared, [set]);
      const key = [kind, way, set.finished.join('x'), ...fabricIds, entry.cutArgsOf ? JSON.stringify(cutArgs) : ''].join('\n');
      if (!tallies.has(key)) tallies.set(key, { set: kind, way, finished: set.finished.slice(), cutArgs, fabricIds, sets: [], groups: new Map() });
      const tally = tallies.get(key), own = gathered.length ? fabricsOfParts(gathered, [set]) : [], groupKey = own.join('\n');
      if (!tally.groups.has(groupKey)) tally.groups.set(groupKey, { fabricIds: [...fabricIds, ...own], sets: [] });
      tally.sets.push(set);
      tally.groups.get(groupKey).sets.push(set);
    }
  }
  return [...tallies.values()].map((tally) => {
    const groups = [...tally.groups.values()].map((group) => ({ ...group, pieceIds: group.sets.flatMap(piecesOfSet) }));
    const gatheredIds = [...new Set(groups.flatMap((group) => group.fabricIds.slice(tally.fabricIds.length)))];
    return { ...tally, fabricIds: [...tally.fabricIds, ...inLibraryOrder(fabricOrder, gatheredIds)], groups };
  });
}

// Sets sewn made at a time, Make multiplied first: how many are needed, the sewings that make them, what those make
// and what is made beyond the need (spare).
function sewingCounts(setCount, copies, made) {
  const needed = setCount * copies, sewings = Math.ceil(needed / made);
  return { needed, sewings, made: sewings * made, spare: sewings * made - needed };
}

// A tally's cuts, as sewnCut gives them under the seam allowance and the Triangles choice.
const tallyCut = ({ set, way, finished, cutArgs }, settings, sewing) =>
  sewnCut({ set, way, finished, seam: settings.seam, trim: sewing.triangles === 'sewAndTrim', ...cutArgs });

// Compare like quantities. The group's need already includes every copy. Use the
// same cuts and whole-batch counts as the selected plan, without changing the quilt.
function sewingAlternatives(group, settings, sewing) {
  const kind = KIND_WAYS[group.set].choice;
  if (!kind) return [];
  return sewingOptions(kind).map(({ value, label }) => {
    const cut = tallyCut({ ...group, way: value }, settings, sewing);
    return { value, label, selected: value === group.way, parts: cut.parts, ...sewingCounts(group.needed, 1, cut.made) };
  });
}

// One tally sewn, counted by sewingCounts. Each part as sewnCut cuts it, with its fabric (null when its sets' fabrics
// for it are more than one: a pair's each, or a gathered part's of several sets).
function sewnTally(gathered, settings, sewing) {
  const { set, way, finished, cutArgs, fabricIds, sets, groups } = gathered, cut = tallyCut(gathered, settings, sewing);
  const { needed, sewings, made, spare } = sewingCounts(sets.length, settings.copies, cut.made);
  const parts = Object.fromEntries(Object.entries(SEWN_WAYS[set][way].parts).map(([name, part]) => {
    const from = fabricsOfParts([part], groups.map((group) => group.sets[0]));
    return [name, { fabricId: from.length === 1 ? from[0] : null, ...cut.parts[name] }];
  }));
  return { set, way, finished, cutArgs, fabricIds, pieceIds: groups.flatMap((group) => group.pieceIds), needed, sewings, made, spare, parts,
    trimTo: cut.trimTo, trimmed: cut.trimmed, centre: cut.centre };
}

// A sewn part's recipe: a plain square or rectangle to yardage, its key naming the kind, way, part, cut and finished
// size, and for a part with something sewn on it, what is sewn on (so a base with other corners is another row).
function sewnRecipe(tally, name) {
  const part = SEWN_WAYS[tally.set][tally.way].parts[name], { cutW, cutH, trimTo } = tally.parts[name];
  const finished = part.finished ? part.finished(tally.cutArgs) : tally.finished, corners = part.corners ? part.corners(tally) : null;
  const sewnOn = corners ? [corners.count, corners.leg, corners.fabricId] : [];
  return {
    kind: 'rect', name: cutW === cutH ? 'square' : 'rectangle', key: ['sewn', tally.set, tally.way, name, cutW + 'x' + cutH, finished.join('x'), ...sewnOn].join('|'),
    cutW, cutH, piecesPerCut: 1, finished, odd: false, ...(trimTo && { trimTo }),
    sewn: { set: tally.set, way: tally.way, part: name, trimTo: tally.trimTo, trimmed: tally.trimmed, centre: tally.centre,
      cutAfter: SEWN_WAYS[tally.set][tally.way].cutAfter, corners },
  };
}

// The bases of a tally a row's pieces are sewn on, by shape: a set of one finished side is a square.
const basesOf = (tally, count) => (tally.finished.length === 1 ? { squares: count, rectangles: 0 } : { squares: 0, rectangles: count });

// The partners a part's fabric is sewn with, from its set's other fabrics in the set's order, by the part's `partners`
// (SEWN_WAYS): each other fabric apart, or the other two together, as a three-fabric hourglass's fabric is sewn (its
// shared fabric's row with the other two; another's with the shared fabric, then the remaining one, never re-sorted).
const PART_PARTNERS = {
  each: (others) => others.map((id) => [id]),
  together: (others) => [others],
};

// A partner's fabrics as its row names them: fabricId, and withFabricId when the partner is two fabrics.
const partnerFabrics = ([fabricId, withFabricId]) => (withFabricId === undefined ? { fabricId } : { fabricId, withFabricId });

// A partner told apart from another by its fabrics, in their order.
const partnerKey = (partner) => partner.fabricId + '\n' + (partner.withFabricId === undefined ? '' : partner.withFabricId);

// What one fabric's row of a tally's part is sewn with: each partner of the groups it serves (the tally's groups, as
// gatheredSets gives them), counted over the groups that share it, as { partner, pieceIds, bases } (bases only for a
// part sewn on bases). Sewings are counted per partner, so two kinds of set are never added together.
function rowPartners(tally, name, fabricId, { groups, settings, fabricOf }) {
  const way = SEWN_WAYS[tally.set][tally.way], part = way.parts[name], partnersOf = PART_PARTNERS[part.partners || 'each'];
  const served = new Map();
  for (const group of groups) {
    if (!PART_FABRICS[part.of](group.sets[0]).includes(fabricId)) continue;
    for (const partner of partnersOf(group.fabricIds.filter((id) => id !== fabricId)).map(partnerFabrics)) {
      const key = partnerKey(partner);
      if (!served.has(key)) served.set(key, { partner, groups: [] });
      served.get(key).groups.push(group);
    }
  }
  return [...served.values()].map(({ partner, groups: partnerGroups }) => {
    const counts = sewingCounts(partnerGroups.reduce((n, group) => n + group.sets.length, 0), settings.copies, way.made);
    const pieceIds = partnerGroups.length === 1 ? partnerGroups[0].pieceIds : partnerGroups.flatMap((group) => group.pieceIds);
    return {
      partner: { ...partner, squares: counts.sewings * tally.parts[name].count, made: counts.made, needed: counts.needed, spare: counts.spare },
      pieceIds: pieceIds.filter((id) => fabricOf.get(id) === fabricId),
      bases: part.onBases ? basesOf(tally, counts.needed) : null,
    };
  });
}

const PARTNER_COUNTS = ['squares', 'made', 'needed', 'spare'];

// rowPartners' entries with one per partner: a row of corners serves several blocks, and a base fabric can be in more
// than one (a square with four corners, another with one), so its counts, pieces and bases are summed.
function partnersByFabrics(partners) {
  const byFabrics = new Map();
  for (const { partner, pieceIds, bases } of partners) {
    const key = partnerKey(partner), kept = byFabrics.get(key);
    if (!kept) {
      byFabrics.set(key, { partner: { ...partner }, pieceIds, bases: bases && { ...bases } });
      continue;
    }
    for (const field of PARTNER_COUNTS) kept.partner[field] += partner[field];
    kept.pieceIds = kept.pieceIds.concat(pieceIds);
    if (bases) for (const shape of Object.keys(bases)) kept.bases[shape] += bases[shape];
  }
  return [...byFabrics.values()];
}

// A fabric's row of one part and cut, one entry per partner, listed by its fabric's place in the library, then its
// second fabric's; its pieces partner by partner, and its counts the partners' sums; a part sewn on bases (its partners
// carry bases) also says how many of each shape.
// row: { fabricId, recipe, partners: [rowPartners'] }.
function sewnRow({ fabricId, recipe, partners }, fabricOrder) {
  const place = (id) => (id === undefined ? -1 : fabricOrder.get(id));
  const sorted = partnersByFabrics(partners).sort((a, b) => place(a.partner.fabricId) - place(b.partner.fabricId) ||
    place(a.partner.withFabricId) - place(b.partner.withFabricId));
  const sum = (field) => sorted.reduce((n, p) => n + p.partner[field], 0);
  const sewn = { set: recipe.sewn.set, way: recipe.sewn.way, part: recipe.sewn.part, made: sum('made'), needed: sum('needed'), spare: sum('spare'), partners: sorted.map((p) => p.partner) };
  const bases = (shape) => sorted.reduce((n, p) => n + p.bases[shape], 0);
  return {
    fabricId, count: sum('squares'), pieceIds: sorted.flatMap((p) => p.pieceIds), hand: false, reversed: false, recipe, flags: { template: false, odd: false },
    sewn: sorted[0].bases ? { ...sewn, bases: { squares: bases('squares'), rectangles: bases('rectangles') } } : sewn,
  };
}

// The rows of the sets sewn first: each tally's parts cut from the fabrics their `of` names, one row per fabric, part
// and cut, each naming the fabrics it is sewn with. Also the tallies (sets), the triangles still cut and every piece sewn first.
function sewnRows(state, settings, sewing) {
  const found = sewnSets(state, settings);
  const fabricOrder = fabricOrderOf(state);
  const fabricOf = new Map(state.pieces.map((p) => [p.id, p.fabricId]));
  const rowsByKey = new Map(), units = [];
  const sets = wholeQuiltGathered(state, settings, sewing).map((gathered) => {
    const tally = sewnTally(gathered, settings, sewing);
    // Keep each unit on one quilt top, independent of copies and batch spares.
    // Stitch and flip keeps the base size. Other methods use the pressed target.
    const base = tally.parts.base || tally.parts.goose;
    for (const set of gathered.sets) units.push(measurements.sewnUnit(piecesOfSet(set), tally.trimTo, base));
    for (const [name, part] of Object.entries(SEWN_WAYS[tally.set][tally.way].parts)) {
      const recipe = sewnRecipe(tally, name);
      for (const fabricId of fabricsOfParts([part], gathered.groups.map((group) => group.sets[0]))) {
        const key = fabricId + '\n' + recipe.key;
        if (!rowsByKey.has(key)) rowsByKey.set(key, { fabricId, recipe, partners: [] });
        rowsByKey.get(key).partners.push(...rowPartners(tally, name, fabricId, { groups: gathered.groups, settings, fabricOf }));
      }
    }
    return tally;
  });
  const rows = [...rowsByKey.values()].map((row) => sewnRow(row, fabricOrder));
  return { rows, sewn: { sets, units, stillCut: found.stillCut }, pieceIds: new Set(sets.flatMap((tally) => tally.pieceIds)) };
}

// Past this share of a quilt's pieces, the side panel takes the whole quilt's sets (sewnSets' kept answer) rather than
// search near a selection: a near search over most of the quilt costs about what the whole search does and is kept for
// its own selection only, so each big selection would pay it, where the whole quilt is searched once per edit. Both
// give the selection the same sets.
const MOST_OF_THE_QUILT = 1 / 2;

// How each piece of the gathered tallies' sets that wanted accepts is sewn: a Map from its id to { set, way, finished,
// fabricIds, cut } (see sewnPieces).
function sewnAsByPiece(tallies, settings, sewing, wanted) {
  const byPiece = new Map();
  for (const tally of tallies) {
    const cut = tallyCut(tally, settings, sewing);
    for (const group of tally.groups) {
      const sewnAs = { set: tally.set, way: tally.way, finished: tally.finished, fabricIds: group.fabricIds, cut };
      for (const id of group.pieceIds) if (wanted(id)) byPiece.set(id, sewnAs);
    }
  }
  return byPiece;
}

const isSameSewing = (a, b) => Object.keys(SEWING_RULES).every((kind) => a[kind] === b[kind]);
// A kept answer that holds for sewing (a whole choice): one kept under the same choice.
const isKeptUnder = (entry, sewing) => entry !== null && isSameSewing(entry.sewing, sewing);
const isSameSelection = (a, b) => a.length === b.length && a.every((id, i) => id === b[i]);

// The whole quilt's sets gathered under sewing, kept with them under the last choice asked: the guide and the side
// panel's amounts ask with nothing changed at every render.
function wholeQuiltGathered(state, settings, sewing) {
  const record = keptSearch(state, settings);
  if (!isKeptUnder(record.gathered, sewing)) {
    record.gathered = { sewing: { ...sewing }, tallies: gatheredSets(record.answer, sewing, fabricOrderOf(state)) };
  }
  return record.gathered.tallies;
}

// sewnAsByPiece for every piece of the whole quilt, kept under the last choice asked: a big selection asks at every
// side panel render.
function wholeQuiltSewnAs(state, settings, sewing) {
  const tallies = wholeQuiltGathered(state, settings, sewing), record = keptFor(state, settings);
  if (!isKeptUnder(record.whole, sewing)) record.whole = { sewing: { ...sewing }, byPiece: sewnAsByPiece(tallies, settings, sewing, () => true) };
  return record.whole.byPiece;
}

// sewnAsByPiece for the selected pieces (ids) from a search among the pieces near them (near), or the whole quilt's
// when those are most of it. Only the sets holding a selected piece are gathered.
function selectionSewnAs(state, settings, sewing, ids, near) {
  if (near.length > state.pieces.length * MOST_OF_THE_QUILT) return wholeQuiltSewnAs(state, settings, sewing);
  const wanted = new Set(ids), isWanted = (id) => wanted.has(id), found = findSewnSets({ ...state, pieces: near }, settings);
  const held = Object.fromEntries(Object.keys(SEWN_WAYS).map((kind) => [kind, found[kind].filter((set) => piecesOfSet(set).some(isWanted))]));
  return sewnAsByPiece(gatheredSets(held, sewing, fabricOrderOf(state)), settings, sewing, isWanted);
}

// How the given pieces (ids) are sewn first under sewing (a whole choice, as sewingOf gives it): a Map from each one in
// a set to { set, way, finished, fabricIds, cut }, its fabrics by part as a Sew first block names them and its cut as
// sewnCut gives it; a piece in no set has no entry. The sets are those found among the pieces near the selection, or,
// when the selection or the pieces near it are most of the quilt, the whole quilt's, and then the Map is the whole
// quilt's, kept, and holds other pieces too. The sets holding a piece are gathered as the guide gathers them, so pieces
// whose sets are of one kind, way, size and fabrics map to one object. The answer is kept until the quilt, the choice
// or the selection changes, so a render with nothing edited looks it up. Callers never change what it returns.
function sewnPieces(state, settings, sewing, ids) {
  if (ids.length > state.pieces.length * MOST_OF_THE_QUILT) return wholeQuiltSewnAs(state, settings, sewing);
  const record = keptFor(state, settings);
  if (isKeptUnder(record.near, sewing) && isSameSelection(record.near.ids, ids)) return record.near.byPiece;
  const byPiece = selectionSewnAs(state, settings, sewing, ids, piecesNear(state, ids));
  record.near = { sewing: { ...sewing }, ids: ids.slice(), byPiece };
  return byPiece;
}

export const cutPlan = {
  settings, settingFields: SETTING_FIELDS, settingDefaults, settingRanges: SETTING_RANGES, tolerance: EPS, eighthInch: EIGHTH_INCH, roundUp, isMultiple, snapEighth, cutSize, formatInches, formatTarget, formatEighths, formatYards, readNumber, onHandRules: ON_HAND_RULES, tickRules: TICK_RULES, isTick, cleanOutline,
  mitreExtra: MITRE_EXTRA, mitredBorderAllowance, fitsAcross, spanCount, perStrip, recipeFor, recipeLookup, recipesFor, outlineInPrint, fillRotationFor, overCut, oddMargin: ODD_MARGIN, flipSign, isFlipped, pieceHand, rows,
  templateWire, templateLines,
  sewnSets, sewnCut, sewnPieces, piecesOfSet, looseUnits,
  angleSlack: ANGLE_SLACK, maxAngleDrift: MAX_ANGLE_DRIFT, withinAngleAndDrift,
  bindingGrains: BINDING_GRAINS, bindingGrainOf,
  sewingRules: SEWING_RULES, sewingOf, isCuttingFirst, sewingOptions, sewingAlternatives,
};
