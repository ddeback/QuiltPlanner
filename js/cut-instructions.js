/* Cutting and sewing directions shared by the guide, allocation and inspector. */

import { cutPlan } from './cut-plan.js';
import { geo } from './geometry.js';
import { guideFields } from './guide-fields.js';
import { measurements } from './measurements.js';
import { productionCuts } from './production-cuts.js';
import { sewingInstructions } from './sewing-instructions.js';
import { yardage } from './yardage.js';

const { fabricWords, BINDING_GRAIN, UNIT_WORDS, isPrecutSquare, EPS, F, leansLeft, templateSize, plural, andList, sizes, offRuler, isBindingRow } = guideFields;
const { geeseText, hourglassText, fabricsWords, withOn, trimmedSize, withArticle, prepareParts, preparedWords, baseShape, itOrEach } = sewingInstructions.words;
const { isCuttingFirst } = cutPlan;

// ---------------------------------------------------------------- row text

// The finished size as the guide words it: after "finish" in a row and after "finishes" in the side panel's cut line.
// Not for a template: its row words its size by templateSize, and its cut line gives none.
function finishedText(r) {
  if (r.kind === 'rect' || r.name === 'parallelogram') return sizes(r.finished);
  if (r.kind === 'square-cut') return F(r.finished[0]) + (r.diagonal === 'once' ? ' on the short sides' : ' on the long side');
  if (r.name === 'half diamond') return F(r.finished[0]) + ' on the short sides';
  if (r.name === 'half hexagon') return F(r.finished[0]) + ' on the short sides, ' + F(r.finished[1]) + ' on the long side';
  return F(r.finished[0]) + ' on each side';
}

// Between a strip's name and its finished size. A half diamond exists at 60° only, so the 60° is words; its recipe
// angle is the ruler line it is cut along. A parallelogram's angle is in its cutting words only.
function stripAngleText(r) {
  if (r.name === 'parallelogram') return '';
  if (r.name === 'half diamond') return ' (from a 60° diamond)';
  return ' (' + r.angle + '°)';
}

// A square's cut is one size; a rectangle's both.
const rectCutText = (r) => (r.name === 'square' ? F(r.cutW) : F(r.cutW) + ' × ' + F(r.cutH));
const targetSizes = (lengths) => lengths.map(cutPlan.formatTarget).join(' × ');
const trimInstruction = (r, join) => (join ? 'join first, then ' : '') + 'trim to ' + targetSizes(r.trimTo) +
  (join ? ' before attaching' : ' before sewing') +
  (r.mitredBorder ? ', keeping the full length for the mitres' : '');

const asCutFinish = (r, seam) => sizes([r.cutW, r.cutH].slice(0, r.finished.length).map((v) => measurements.finished(v, seam)));

function cutText(row, settings) {
  const r = row.recipe;
  if (r.kind === 'rect') {
    const cut = plural(row.count, r.name) + ', cut ' + rectCutText(r);
    if (row.asCut) return cut + ' (finish ' + asCutFinish(r, settings.seam) + ')';
    if (r.trimTo) return cut + ', ' + trimInstruction(r, row.join) + ' (finish ' + targetSizes(r.finished) + ')';
    return cut + ' (finish ' + finishedText(r) + ')';
  }
  if (r.kind === 'square-cut') {
    return plural(row.count, 'triangle') + ' from ' + plural(row.cuts, 'square') + ' ' + F(r.cutW) + ' (finish ' + finishedText(r) + ')';
  }
  if (r.kind === 'strip') return plural(row.count, r.name) + stripAngleText(r) + ', finish ' + finishedText(r);
  return row.count + ' ' + r.name + ' ' + (row.count === 1 ? 'piece' : 'pieces') + ' (' + templateSize(r) + '): cut with a template';
}

// A partner of two fabrics' second fabric in the guide's sewing words.
const withFabricWords = (p) => fabricWords({ letter: p.withLetter, name: p.withName });

// The bases a row of corners is sewn on: "25 squares", "1 rectangle", "25 squares and 1 rectangle".
const basesText = (bases) => [[bases.squares, 'square'], [bases.rectangles, 'rectangle']].filter(([n]) => n > 0)
  .map(([n, shape]) => plural(n, shape)).join(' and ');

// The words of a part that makes sets with its partners, after its cut: how many of what it makes (madeWords), and
// each partner's words after its count (partner).
const makesWithPartners = (madeWords, partner) => ({
  use: (row) => ', for ' + madeWords(row.sewn.made) + partnersText(row.sewn, partner),
  finish: (r) => targetSizes(r.finished),
});

// What a sewn part's row says after its cut, by kind and part: what its squares are for (use, from the row) and its
// finished size (finish, from the recipe). A goose's square makes the geese; a side's square makes their side triangles,
// in the goose's fabric. A three-fabric hourglass's shared fabric is sewn with the other two; another of its fabrics with
// the shared fabric, on two sides, and the remaining one, so a fabric shared in one and not in another never reads the
// same. A base has its corners sewn on; a corner square is sewn on its bases and finishes as a triangle.
const SEWN_WORDS = {
  triangleSquares: { square: makesWithPartners((n) => plural(n, 'triangle square'), (p) => 'with ' + fabricWords(p)) },
  hourglasses: { square: makesWithPartners(hourglassText, (p) => 'with ' + fabricWords(p)) },
  threeFabricHourglasses: {
    shared: makesWithPartners(hourglassText, (p) => 'with ' + fabricWords(p) + ' and ' + withFabricWords(p)),
    other: makesWithPartners(hourglassText, (p) => 'with ' + fabricWords(p) + ' on two sides and ' + withFabricWords(p)),
  },
  geese: {
    goose: makesWithPartners(geeseText, (p) => 'with side triangles of ' + fabricWords(p)),
    side: makesWithPartners((n) => 'the side triangles of ' + geeseText(n), (p) => 'in ' + fabricWords(p)),
  },
  corners: {
    base: {
      use: (row) => ', ' + withOn(row.count) + plural(row.recipe.sewn.corners.count, 'corner') + ' of ' + fabricWords(row.sewn.partners[0]) + ' sewn on',
      finish: (r) => targetSizes(r.finished),
    },
    corner: {
      use: (row) => ', for the corners sewn on ' + basesText(row.sewn.bases) + ' of ' + fabricsWords(row.sewn.partners),
      finish: (r) => cutPlan.formatTarget(r.finished[0]) + ' on the short sides',
    },
  },
};

// A sewn row's words where a row's cut words stand: its squares or rectangles and their cut, what they are for, and the
// finished size, after what they are trimmed to when they are cut to trim to size, whatever the kind. A spare is said
// here, by partner when there are several; its detail never repeats it.
function sewnText(row) {
  const r = row.recipe, words = SEWN_WORDS[row.sewn.set][row.sewn.part];
  const trimTo = r.sewn.trimmed ? 'trim to ' + trimmedSize(r.sewn.trimTo) + ', ' : '';
  const prepare = r.trimTo ? ', trim to ' + trimmedSize(r.trimTo) + ' before placing the corners' : '';
  return plural(row.count, r.name) + ', cut ' + rectCutText(r) + prepare + words.use(row) + ' (' + trimTo + 'finish ' + words.finish(r) + ')';
}

function partnersText(s, partner) {
  if (s.partners.length === 1) return ' ' + partner(s.partners[0]) + (s.spare ? ', ' + s.spare + ' spare' : '');
  if (s.set === 'triangleSquares') {
    const pairs = s.partners.map((p) => plural(p.squares, 'square') + ' ' + partner(p) + ' for ' + p.made +
      (p.spare ? ' (' + p.spare + ' spare)' : ''));
    return '. Pair ' + andList(pairs);
  }
  return ': ' + s.partners.map((p) => p.made + ' ' + partner(p) + (p.spare ? ' (' + p.spare + ' spare)' : '')).join(', ');
}

function handText(row) {
  if (row.join) return ', joined';
  if (!row.reversed) return '';
  return row.recipe.kind === 'template' ? ', reversed: turn the template over' : ', reversed';
}

// The second ruler measure of the strips that have one: a parallelogram's slice width, a half hexagon's long side.
const SECOND_MEASURE = { parallelogram: 'slice width', 'half hexagon': 'long side' };

// Angled strips name the measure that is off the ruler; lead + advance is never printed.
function oddText(r) {
  if (!r.odd || r.trimTo) return '';
  if (r.kind === 'strip') {
    const second = SECOND_MEASURE[r.name], strip = offRuler(r.cutH, r.exactH), other = second && offRuler(r.spacing, r.exactSpacing);
    if (strip && other) return ' — odd size: the exact strip, ' + F(r.exactH) + ', and ' + second + ', ' + F(r.exactSpacing) + ', are not ruler sizes';
    if (other) return ' — odd size: the exact ' + second + ', ' + F(r.exactSpacing) + ', is not a ruler size';
    return ' — odd size: the exact strip, ' + F(r.exactH) + ', is not a ruler size';
  }
  const exact = r.name === 'square' ? F(r.exactW) : F(r.exactW) + ' × ' + F(r.exactH);
  return ' — odd size: the exact cut, ' + exact + ', is not a ruler size';
}

// A half diamond's strip is rounded up to the ruler: the extra lies on the long edge only, so the short sides finish exact.
function cutLargeText(r) {
  return r.cutLarge ? ' — cut a little large: match the wide corners; the extra is on the long edge' : '';
}

// A triangle off the ruler has no exact cut: its square is cut a little large and trimmed after sewing.
function trimText(r) {
  if (!r.trim) return '';
  return ' — cut large and trim after sewing: the exact square is ' + F(r.exactW);
}

// A single strip is as long as its cuts, read up to the ruler. A giving row has no used width: its one strip is cut
// whole, since another row's cuts come from what is left of it (Call C-6).
const isOneStrip = (row) => row.strips === 1 && row.usedWidth !== null;
const oneStripText = (row) => '1 strip ' + F(row.stripHeight) + ' × ' + F(cutPlan.roundUp(row.usedWidth, cutPlan.eighthInch));
const stripsText = (row, length) => plural(row.strips, 'strip') + ' ' + F(row.stripHeight) + ' × ' + length;

// Count only the pieces still needed from new strips. In particular, a square
// that supplies two or four triangles is still one cut at this stage.
function perStripText(row) {
  if (!row.perStrip || row.strips < 2) return '';
  const own = yardage.ownCuts(row), last = yardage.cutsInLastStrip(row);
  const partial = last < row.perStrip, full = partial ? row.strips - 1 : row.strips;
  const name = row.bindingGrain === 'bias' ? 'square' : row.recipe.kind === 'template' ? 'piece' : yardage.cutName(row.recipe);
  const tail = partial ? ' + last strip × ' + last : '';
  return '. ' + plural(full, 'strip') + ' × ' + row.perStrip + tail + ' = ' + plural(own, name);
}

// The cut is the whole precut: one to a strip, the strip as tall as the precut and the cut as wide as it. Only a
// square or rectangle, or a square cut into triangles, can be; a template never is.
function isWholePrecut(row, precut) {
  const r = row.recipe;
  if (r.kind !== 'rect' && r.kind !== 'square-cut') return false;
  return row.perStrip === 1 && Math.abs(row.stripHeight - precut.length) <= EPS && Math.abs(yardage.alongStrip(row) - precut.width) <= EPS;
}

// A whole precut can still need trimming or a diagonal cut.
function precutSquareText(row) {
  const words = UNIT_WORDS[row.unit], precut = yardage.units[row.unit];
  if (isWholePrecut(row, precut)) {
    const used = 'use ' + plural(row.strips, words.one, words.many);
    if (row.recipe.kind !== 'rect' || (row.recipe.trimTo && !row.asCut)) return used;
    return used + (row.strips === 1 ? ' as it is' : ' as they are');
  }
  const source = precutSourceText(row, precut, words);
  if (isOneStrip(row)) return oneStripText(row) + source;
  return stripsText(row, F(row.width) + source) + perStripText(row);
}

// The squares a row's strips come from, each giving the whole strips it holds; nothing when its fabric's rows share
// their squares, since its section then says how to cut them.
function precutSourceText(row, precut, words) {
  if (row.sharesPrecuts) return '';
  if (isOneStrip(row)) return ' (from ' + words.withArticle + ')';
  const perSquare = cutPlan.fitsAcross(precut.length, row.stripHeight);
  const full = Math.floor(row.strips / perSquare), last = row.strips % perSquare;
  if (!full) return ' (from ' + words.withArticle + ')';
  if (!last) return ' (' + plural(perSquare, 'strip') + ' from each ' + words.one + ')';
  return ' (' + plural(full, words.one, words.many) + ' × ' + perSquare + ' strips + ' + plural(last, 'strip') + ' from the last square)';
}

// A fat quarter's strips run along its long side.
function fatQuarterText(row) {
  const fatQuarter = UNIT_WORDS.fatQuarter.withArticle;
  if (isOneStrip(row)) return oneStripText(row) + ' (from ' + fatQuarter + ')';
  return stripsText(row, F(row.width) + ' (the long side of ' + fatQuarter + ')') + perStripText(row);
}

// By the yard, and from a jelly roll, whose strips are the width of their fabric.
function fabricWidthText(row) {
  if (isOneStrip(row)) return oneStripText(row);
  return stripsText(row, 'width of fabric') + perStripText(row);
}

function stripText(row) {
  if (row.unit === 'fatQuarter') return fatQuarterText(row);
  if (isPrecutSquare(row.unit)) return precutSquareText(row);
  return fabricWidthText(row);
}

// Pieces sewn end to end lose two seam allowances a join; pieces that join longer than the cut are trimmed. A full
// strip is as long as the width the row is planned at: a fat quarter's or a jelly roll strip's, not the fabric width setting.
function joinText(row, settings) {
  const j = row.join, cut = row.recipe.cutW, seams = j.pieces - 1;
  const loss = j.diagonal ? row.stripHeight : 2 * settings.seam;
  if (j.middle) {
    const middle = andList(j.middle.map((m) => plural(m.count, 'piece') + ' ' + F(m.length)));
    return 'for each strip, cut two ends ' + F(j.endPiece) + ' each and ' + middle + ' for the middle. ' +
      'Sew end to end with ' + (j.diagonal ? 'diagonal' : 'straight') + ' seams to make ' + F(cut);
  }
  const joined = j.fullStrips * row.width + (j.pieces - j.fullStrips) * j.endPiece - seams * loss;
  const pieces = j.fullStrips
    ? 'sew ' + plural(j.fullStrips, 'full strip') + ' and 1 piece ' + F(j.endPiece) + ' end to end'
    : 'cut ' + j.pieces + ' pieces ' + F(j.endPiece) + ' and sew them end to end';
  const seamKind = j.diagonal ? 'diagonal' : 'straight';
  const sewn = seams === 1 ? ' with a ' + seamKind + ' seam' : ' with ' + seamKind + ' seams';
  const trim = row.recipe.mitredBorder && !j.fullStrips ? ', then trim equally from both ends to ' : ', then trim to ';
  const ending = joined > cut + EPS ? trim + F(cut) : ', ' + F(cut) + ' long when joined';
  return 'for each piece, ' + pieces + sewn + ending;
}

// How a strip is cut into its pieces; '' for a strip the guide has no words for.
function angledText(row, settings) {
  const r = row.recipe;
  if (r.name === 'triangle') {
    // Blunt-tip triangle rulers are made for a ¼″ seam.
    const blunt = settings.seam === 0.25 ? ' With a blunt-tip 60° triangle ruler, cut the strip ¼″ narrower.' : '';
    return 'cut with the ' + r.angle + '° line of a straight ruler, turning the ruler after each cut.' + blunt;
  }
  if (r.name === 'half diamond') return 'cut with the ' + r.angle + '° line of a straight ruler (not the 60° line), turning the ruler after each cut';
  if (r.name === 'half hexagon') {
    return 'trim the strip end at ' + r.angle + '°; from the sharp point measure ' + F(r.spacing) + ' along that edge and cut at ' + r.angle
      + '° the other way; turn the strip around for the next one';
  }
  const slices = 'then cut slices ' + F(r.spacing) + ' wide, measured square to the angled edge';
  if (r.name === 'diamond') return 'trim the strip end at ' + r.angle + '°, ' + slices;
  if (r.name !== 'parallelogram') return '';
  const lean = leansLeft(row) ? 'leaning left ( \\ )' : 'leaning right ( / )';
  return 'open the strip flat, right side up, one layer; trim the end at ' + r.angle + '° ' + lean + ', ' + slices;
}

// ---------------------------------------------------------------- shared strips
const stripRange = (first, n) => n === 1 ? 'strip ' + first : 'strips ' + first + '–' + (first + n - 1);

// Only the receiving row tells the quilter to trim or cut a reserved end.
// Its dimensions are the remainder at that step, after any earlier recipient.
function takenText(row) {
  const t = row.takes, name = yardage.cutName(row.recipe);
  const size = row.directional && name === 'rectangle' ? ' ' + rectCutText(row.recipe) : '';
  const count = plural(t.cuts, name) + size;
  const side = t.trimTo === null ? '' : F(t.endH) + ' side to ' + F(t.trimTo);
  let text;
  if (t.ends === 1) {
    const { first, after, endW } = t.parts[0];
    const source = t.ref + (t.strips === 1 ? '' : ' strip ' + first);
    const use = after ? 'After ' + after + ', use ' : 'Use ';
    const cut = t.trimTo === null ? 'Cut ' : 'Trim the ' + side + ', then cut ';
    text = use + 'the ' + source + ' end (' + sizes([endW, t.endH]) + '). ' + cut + count;
  } else {
    const trim = t.trimTo === null ? '' : 'Trim each ' + side + '. ';
    const parts = t.parts.map(({ first, repeat, given, endW, after }) => {
      const from = repeat > 1 ? ' from each of ' : ' from ';
      return given + from + stripRange(first, repeat) + ' (' + F(endW) + ' wide' + (after ? ', after ' + after : '') + ')';
    });
    text = 'Use the ' + t.ref + ' strip ends. ' + trim + 'Cut ' + count + ' in all, ' + andList(parts);
  }
  if (row.strips) text += '. For the other ' + yardage.ownCuts(row) + ', use ' + stripText(row);
  return text;
}

function givingText(row) {
  const all = yardage.givesOfRow(row);
  if (row.strips === 1) return 'Reserve this end for ' + andList(all.map((g) => g.ref));
  const reservations = guideFields.bandsOf(row).filter((band) => band.segments.length);
  if (reservations.length === 1 && reservations[0].repeat === 1 && reservations[0].first === row.strips)
    return 'Reserve the last strip end for ' + andList(all.map((g) => g.ref));
  if (all.length === 1 && all[0].fullEnds + Number(all[0].lastEnd > 0) === row.strips)
    return 'Reserve ' + (row.strips === 2 ? 'both' : 'all ' + row.strips) + ' ends for ' + all[0].ref;
  return reservations.map(({ first, repeat, segments }) =>
    'Reserve the ' + (repeat > 1 ? 'ends' : 'end') + ' of ' + stripRange(first, repeat) + ' for ' +
    andList(segments.map((s) => s.g.ref))).join('. ');
}

// The Sew first section's heading, shared with the link in each sewn row.
const SEW_FIRST = 'Sew first';
const SEE_SEW_FIRST = 'see ' + SEW_FIRST;

// Where a sewn row's squares go: to Sew first, sewn there before or instead of being cut on the diagonal.
const sewnDetailText = (r) => (r.sewn.cutAfter ? 'sewn first, not cut on the diagonal: ' : 'sewn first: ') + SEE_SEW_FIRST;

// The parts in Call C-8's order: what the row takes, its own strips, its diagonal or sewn, angled, template and spare
// words, then what it gives.
function detailText(row, settings) {
  const r = row.recipe;
  if (row.tooBig && row.minimumEnd) return 'Allow at least ' + F(row.minimumEnd) +
    ' at both ends for the mitres. Choose wider fabric or change the join before cutting.';
  if (row.tooBig) return 'Too big for the fabric width: work this one out by hand. The amount allows ' + F(row.lengthUsed) + ' of length.';
  const parts = [row.takes ? takenText(row) : stripText(row)];
  if (row.join) parts.push(joinText(row, settings));
  if (row.minimumEnd) parts.push('cut lengthwise in one piece to keep joins clear of the mitres');
  if (r.mitredBorder) parts.push('includes extra length to mitre the 45° corners');
  if (r.kind === 'square-cut') {
    parts.push('cut each square ' + r.diagonal + ' on the diagonal');
    if (r.diagonal === 'once')
      parts.push('if making a square, press and square up to ' + cutPlan.formatTarget(measurements.unfinished(r.finished[0], settings.seam)));
  }
  if (r.sewn) parts.push(sewnDetailText(r));
  const cutting = r.kind === 'strip' ? angledText(row, settings) : '';
  if (cutting) parts.push(cutting);
  if (r.kind === 'template') parts.push('each patch fits ' + F(r.cutW) + ' × ' + F(r.cutH) + ' including the ' + F(settings.seam) + ' seam allowance');
  if (r.kind !== 'strip' && row.spare > 0) parts.push(row.spare + ' spare');
  const directions = parts.join('; ');
  if (row.gives) return directions + '. ' + givingText(row) + '.';
  return directions;
}

function rowText(row, settings) {
  if (isBindingRow(row)) return bindingText(row, settings);
  const r = row.recipe;
  return { main: (r.sewn ? sewnText(row) : cutText(row, settings)) + handText(row) + oddText(r) + cutLargeText(r) + trimText(r), detail: detailText(row, settings) };
}

const BIAS_BINDING_GRAIN = 'continuous 45° bias tube: bisect each square on the diagonal, offset by one strip width, sew into a tube and rotary-slice continuously';

function biasBindingRowText(row, settings) {
  const stripW = F(row.bindingStrip || (settings && settings.bindingStrip) || 2.5);
  const sqText = plural(row.squares, 'square') + ' ' + F(row.squareSide);
  const joined = row.squares > 1 ? ', tubes joined with diagonal seams' : '';
  const source = row.unit === 'fatQuarter'
    ? (row.perStrip > 1 ? stripText(row) : plural(row.squares, 'square') + ' (1 from each ' + UNIT_WORDS.fatQuarter.one + ')')
    : stripText(row);
  return {
    main: 'Binding (45° bias): ' + sqText + ' for ' + stripW + ' continuous bias strip' + joined,
    detail: source + '; ' + BIAS_BINDING_GRAIN,
  };
}

// The binding's strips in the guide's own words for its unit (× width of fabric; × 20″ from a fat quarter), or
// continuous 45° bias-tube square(s) when bias binding is chosen.
function bindingText(row, settings) {
  if (row.bindingGrain === 'bias') return biasBindingRowText(row, settings);
  const joined = row.strips > 1 ? ', joined into one length with diagonal seams (the seams are allowed for)' : '';
  return { main: 'Binding: ' + stripText(row) + joined, detail: BINDING_GRAIN };
}


// ---------------------------------------------------------------- inspector
// The cut every selected piece shares, or null when a piece has no readable shape or differs in cut or hand
// (hand tells the two hands of a chiral cut apart). Recipes come from cutPlan.recipeLookup, the lookup
// cutPlan.rows uses, so each shape and scale is worked out once.
function selectionCut(state, pieces, seam) {
  let first = null;
  for (const { piece, recipe } of cutPlan.recipesFor(state, seam, pieces)) {
    if (!recipe) return null;
    const hand = cutPlan.pieceHand(piece, recipe);
    if (!first) first = { recipe, hand };
    else if (recipe.key !== first.recipe.key || hand !== first.hand) return null;
  }
  return first;
}

// What to cut, the first sentence of the side panel's cut line.
function cutInstruction(r) {
  if (r.mitredBorder) return 'Cut ' + F(r.cutW) + ' × ' + F(r.cutH) + ' (includes extra length for 45° mitred corners).';
  if (r.kind === 'rect') return 'Cut ' + (r.name === 'square' ? F(r.cutW) + ' square' : F(r.cutW) + ' × ' + F(r.cutH)) + '.';
  if (r.kind === 'square-cut') return 'Cut ' + F(r.cutW) + ' square, ' + r.diagonal + ' on the diagonal: ' + plural(r.piecesPerCut, 'triangle') + '.';
  return 'Cut from a ' + F(r.cutH) + ' strip: see the cutting guide.';
}

// What the piece finishes, the rest of the line. An odd size, a strip cut a little large and a triangle cut large to be
// trimmed each say something else, since their cut is not the finished size plus its seams.
function finishInstruction(r, seam) {
  if (r.trimTo) return 'To match the design, ' + trimInstruction(r) + '.';
  const finished = finishedText(r), seams = F(seam) + ' seams';
  if (r.odd) return 'Odd size: it is drawn ' + finished + ' and finishes a little larger than drawn.';
  if (r.cutLarge) return 'Cut a little large: it finishes ' + finished + '; match the wide corners.';
  if (r.trim) return 'Cut large: each finishes ' + finished + '. After sewing, trim ' + F(seam) + ' outside the seam points.';
  if (r.kind === 'strip') return 'It finishes ' + finished + '; the strip includes the ' + seams + '.';
  if (r.mitredBorder) return 'It finishes ' + finished + ' once the ' + seams + ' and 45° corners are sewn.';
  return (r.kind === 'square-cut' ? 'Each' : 'It') + ' finishes ' + finished + ' once the ' + seams + ' are sewn.';
}

function cutLineText(r, seam) {
  if (r.kind === 'template') return 'Cut with a template: patch ' + F(r.cutW) + ' × ' + F(r.cutH) + ' with seam allowance';
  return cutInstruction(r) + ' ' + finishInstruction(r, seam);
}

// The shape dialog's line under the size boxes. It is worked out for a piece at 100%: a placed piece at another scale
// is cut as a different strip, so the line stays empty when one is placed rather than name the wrong strip. A scale
// within rounding of 1, such as Resize design leaves, still counts as 100%.
function stripLine(shape, state) {
  const seam = cutPlan.settings(state.quilt).seam, r = cutPlan.recipeFor(shape, 1, seam);
  if (!r || r.kind !== 'strip') return '';
  const isOtherScale = (piece) => Math.abs(geo.pieceScale(piece) - 1) > cutPlan.tolerance;
  if (shape.id && state.pieces.some((piece) => piece.shapeId === shape.id && isOtherScale(piece))) return '';
  return 'Cut from ' + F(r.cutH) + ' strips (' + F(seam) + ' seam allowance)' + (r.odd ? ' — an odd size: it finishes a little larger than drawn' : '');
}

// Numbers the side panel says in words when it names what is sewn: "one of Navy", "four 3⅞″ squares".
const NUMBER_WORDS = ['no', 'one', 'two', 'three', 'four'];
const numberWord = (n) => NUMBER_WORDS[n] || String(n);
// A part's cuts and their fabric: "a 4⅞″ square of Cream", "four 3⅞″ squares of Navy".
const cutsOf = (part, name) => (part.count === 1 ? withArticle(preparedWords(part)) : numberWord(part.count) + ' ' + preparedWords(part) + 's') + ' of ' + name;
// A part cut as the one named before it, by its count and fabric: "one of Navy".
const sameCutsOf = (part, name) => numberWord(part.count) + ' of ' + name;
// What one sewing makes, after what it starts from (count, that part's cuts): " makes 2 triangle squares".
const makesText = (count, made, one, many) => (count === 1 ? ' makes ' : ' make ') + plural(made, one, many);
// The corners a base has sewn on, after "sewn on": every corner of the rectangle, or how many.
const CORNERS_OF_A_RECTANGLE = 4;
const cornersOnText = (n) => (n === CORNERS_OF_A_RECTANGLE ? 'its corners' : numberWord(n) + (n === 1 ? ' corner' : ' corners'));

// The kinds sewn from a pair of squares, one of each fabric: what the pair makes.
const pairOfSquaresLine = (madeWord) => ({ parts: { square }, made }, [a, b]) => cutsOf(square, a) + ' with ' + sameCutsOf(square, b) + makesText(square.count, made, madeWord);

// What the finish sentence says finishes, from a kind's cut: what one sewing makes. Named, never "It" or "Each" alone,
// as the panel's header above gives the selected triangle's own size.
const eachMade = (made) => (cut) => (cut.made === 1 ? 'The ' : 'Each ') + made;

// Each kind's words in the side panel, from sewnCut's cut. makes(cut, names): what one sewing starts from and what it
// makes, after "Sewn first: ", with names the set's fabrics' names by part as cutPlan.sewnPieces gives their ids (a
// pair in library order; a three-fabric hourglass's shared fabric first; a goose's, then its sides'; a base's corners',
// then its own). finishing(cut): what finishes, the base for corners.
const SEWN_LINES = {
  triangleSquares: { makes: pairOfSquaresLine('triangle square'), finishing: eachMade('triangle square') },
  hourglasses: { makes: pairOfSquaresLine('hourglass square'), finishing: eachMade('hourglass square') },
  threeFabricHourglasses: {
    makes: ({ parts: { shared, other }, made }, [a, b, c]) => cutsOf(shared, a) + ' with ' + sameCutsOf(other, b) + ' and ' +
      sameCutsOf(other, c) + makesText(shared.count, made, 'hourglass square'),
    finishing: eachMade('hourglass square'),
  },
  geese: {
    makes: ({ parts: { goose, side }, made }, [a, b]) => cutsOf(goose, a) + ' with ' + cutsOf(side, b) + makesText(goose.count, made, 'flying goose', 'flying geese'),
    finishing: eachMade('flying goose'),
  },
  corners: {
    makes: ({ parts: { base, corner } }, [cornerName, baseName]) => cutsOf(base, baseName) + ' with ' + cutsOf(corner, cornerName) + ' sewn on ' + cornersOnText(corner.count),
    finishing: (cut) => 'The ' + baseShape(cut),
  },
};

// The side panel's line for pieces sewn first alike (sewnAs, one of cutPlan.sewnPieces' answers): what one sewing
// starts from and makes, what each (or the one) is trimmed to when cut to trim to size, and what finishes at what size. Names
// without letters, as the panel has no letters.
function sewnCutLine(sewnAs, state, seam) {
  const names = new Map(state.fabrics.map((f) => [f.id, f.name])), cut = sewnAs.cut, words = SEWN_LINES[sewnAs.set];
  const trim = cut.trimmed ? '; trim ' + itOrEach(cut.made) + ' to ' + trimmedSize(cut.trimTo) : '';
  const prepare = prepareParts(cut.parts).map((step) => step + ' ').join('');
  return 'Sewn first: ' + (prepare ? prepare + 'Use ' : '') + words.makes(cut, sewnAs.fabricIds.map((id) => names.get(id))) + trim + '. ' +
    words.finishing(cut) + ' finishes ' + targetSizes(sewnAs.finished) + ' once the ' + F(seam) + ' seams are sewn.';
}

// One line for the inspector. Sewing first, a selection whose pieces are all in sets sewn alike (one kind, way, cut and
// fabrics) says how they are sewn, and one that mixes them with other pieces, or with sets sewn otherwise, gets none.
// A selection with no piece sewn first, as cutting first, gets a line only when every piece is the same cut in the same hand.
function cutLine(state, pieces) {
  if (!pieces.length) return '';
  const settings = cutPlan.settings(state.quilt), sewing = cutPlan.sewingOf(state.quilt);
  const sewnAs = isCuttingFirst(sewing) ? null : cutPlan.sewnPieces(state, settings, sewing, pieces.map((p) => p.id));
  const answers = sewnAs ? pieces.map((p) => sewnAs.get(p.id)) : [];
  if (answers.some((answer) => answer !== undefined)) {
    return answers.every((answer) => answer === answers[0]) ? sewnCutLine(answers[0], state, settings.seam) : '';
  }
  const cut = selectionCut(state, pieces, settings.seam);
  if (!cut) return '';
  const r = cut.recipe;
  if (r.trimTo && state.pieces.length) {
    if (productionCuts.analyze(state, settings, sewing).asCut) {
      return cutInstruction(r) + ' Use as cut. It finishes ' + asCutFinish(r, settings.seam) + '.';
    }
  }
  return cutLineText(r, settings.seam);
}


export const cutInstructions = { rowText, cutLine, stripLine, joinText, SEW_FIRST, SEE_SEW_FIRST };
