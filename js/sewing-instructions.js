/* Printable sewing directions for the selected cutting method. A guide
 * supplies all the quantities and settings. The page adds navigation. */

import { cutPlan } from './cut-plan.js';
import { guideFields } from './guide-fields.js';
import { markup } from './markup.js';

const { esc } = markup;
const { F, fabricWords, andList, plural } = guideFields;

const geeseText = (n) => plural(n, 'flying goose', 'flying geese');

const hourglassText = (n) => plural(n, 'hourglass square');

// Fabrics named together: one by its letter and name, several by their letters alone (A, B and C).
const fabricsWords = (fabrics) => (fabrics.length === 1 ? fabricWords(fabrics[0]) : andList(fabrics.map((f) => f.letter)));

// "each with" when several bases have the same sewn on, "with" for one.
const withOn = (bases) => (bases > 1 ? 'each with ' : 'with ');

// The size a sewn square or goose is trimmed to: one side for a square, both for a rectangle.
const targets = (lengths) => lengths.map(cutPlan.formatTarget).join(' × ');
const trimmedSize = ([w, h = w]) => targets(w === h ? [w] : [w, h]);

// The article goes by how the words start when said: a fabric by its letter (an A Cream, a B Navy, an F Multi), a size
// by its number (an 8½″ square, an 11″ square, a 10½″ square, a 110″ strip).
const withArticle = (words) => (/^([AEFHILMNORSX]|8|1[18](?!\d))/.test(words) ? 'an ' : 'a ') + words;

// How many sewings make how many, and how many of those are spare: "2 pairs make 4 triangle squares; 1 is spare."
function madeText(g, sewing, made, madeMany = made + 's') {
  return plural(g.sewings, sewing) + (g.sewings === 1 ? ' makes ' : ' make ') + madeAndSpare(g, made, madeMany);
}

// What a block's sewings make, and how many of those are spare: "4 triangle squares; 1 is spare."
function madeAndSpare(g, made, madeMany = made + 's') {
  const spare = g.spare ? '; ' + g.spare + (g.spare === 1 ? ' is' : ' are') + ' spare' : '';
  return plural(g.made, made, madeMany) + spare + '.';
}

// The heading, and the first step, that the kinds sewn from a pair of squares share (triangle squares, each way, and
// hourglass squares): what is made, from which two fabrics, which way; and the pair of squares each sewing starts from.
const pairOfSquaresHeading = (g, made, way) => plural(g.needed, made) + ' from ' + fabricWords(g.fabrics[0]) + ' and ' +
  fabricWords(g.fabrics[1]) + ', ' + way + ' (finish ' + targets(g.finished) + ')';
function pairOfSquaresStep(g) {
  const square = F(g.parts.square.cutW) + ' square';
  return 'Put each ' + fabricWords(g.fabrics[0]) + ' ' + square + ' on ' + withArticle(fabricWords(g.fabrics[1])) + ' ' + square + ', right sides together.';
}

// How the words after a count of made things name them: "it" for one, "each" for more.
const itOrEach = (count) => (count === 1 ? 'it' : 'each');

// Rounding a parent square up to the ruler can leave extra fabric after
// pressing, even without the optional extra margin for trimming. Only
// the one-at-a-time method starts with the exact unfinished square.
function pressedOpenText(g, count, made, placing) {
  const size = trimmedSize(g.trimTo);
  if (g.trimmed) return count + ' ' + made + '. Trim ' + itOrEach(count) + ' to ' + size + ', ' + placing + '.';
  if (count === 1) return '1 ' + made + ', ' + size + ' with its seam allowance.';
  return count + ' ' + made + '. Square up each unit to ' + size + ', ' + placing + '.';
}

// Where the ruler goes to trim a triangle square, an hourglass square and a flying goose.
const TRIANGLE_SQUARE_PLACING = 'with the ruler\'s 45° line on the seam';
const fromEachSide = (g) => cutPlan.formatTarget(g.centre) + ' from each side';
const hourglassPlacing = (g) => 'the seams crossing at the centre, ' + fromEachSide(g);
const goosePlacing = (g, seam) => 'keeping the point ' + F(seam) + ' below the top edge, at the middle (' + fromEachSide(g) + ')';

// The last step of an hourglass of two fabrics or three: two triangle squares sewn across their seam and cut apart.
const hourglassLastStep = (g, seam) => 'Draw a line from corner to corner across the seam, sew ' + F(seam) +
  ' from it on both sides, cut on the line and press open: ' + pressedOpenText(g, 2, 'hourglass squares', hourglassPlacing(g));

// A flying geese block's heading: how many, the goose's fabric with the sides', which way.
const geeseHeading = (g, way) => geeseText(g.needed) + ', ' + fabricWords(g.fabrics[0]) + ' with side triangles of ' + fabricWords(g.fabrics[1]) +
  ', ' + way + ' (finish ' + targets(g.finished) + ')';

// A part's cut as the steps name it: "3½″ square", "6½″ × 3½″ rectangle".
const cutWords = (part) => (part.cutW === part.cutH ? F(part.cutW) + ' square' : F(part.cutW) + ' × ' + F(part.cutH) + ' rectangle');

// Position corners against the prepared piece, never the rounded blank.
function prepareParts(parts) {
  return Object.values(parts).filter((part) => part.trimTo).map((part) =>
    'Trim each ' + cutWords(part) + ' to ' + trimmedSize(part.trimTo) + ' before placing the corners.');
}

function preparedWords(part) {
  if (!part.trimTo) return cutWords(part);
  const [w, h] = part.trimTo;
  return trimmedSize(part.trimTo) + (w === h ? ' square' : ' rectangle');
}

// The step stitch and flip repeats after each seam.
const flipStep = (seam) => 'Trim away the corner, leaving ' + F(seam) + ' past the seam, and press the triangle open.';

// The corners after the first, each trimmed and pressed before the next is sewn: on a square in a square the corner
// squares overlap, and a seam run through a flap not yet pressed sews it down.
function otherCornersSteps(corners) {
  if (corners === 1) return [];
  if (corners === 2) return ['Do the same on its other corner.'];
  return ['Do the same on its other ' + (corners - 1) + ' corners, one at a time.'];
}

// A rectangular base can start from a square blank.
function baseShape({ parts: { base } }) {
  const [w, h] = base.trimTo || [base.cutW, base.cutH];
  return w === h ? 'square' : 'rectangle';
}

// Each kind and way's block: its heading, its starting quantities and its numbered steps, from the group (build's
// sewing.groups) and the seam allowance.
const SEW_STEPS = {
  triangleSquares: {
    twoAtATime: {
      heading: (g) => pairOfSquaresHeading(g, 'triangle square', 'two at a time'),
      steps: (g, seam) => [
        pairOfSquaresStep(g),
        'Draw a line from corner to corner on the back of the lighter square.',
        'Sew ' + F(seam) + ' from the line on both sides.',
        'Cut on the line and press open: ' + pressedOpenText(g, 2, 'triangle squares', TRIANGLE_SQUARE_PLACING),
      ],
      quantities: (g) => madeText(g, 'pair', 'triangle square'),
    },
    fourAtATime: {
      heading: (g) => pairOfSquaresHeading(g, 'triangle square', 'four at a time'),
      steps: (g, seam) => [
        pairOfSquaresStep(g),
        'Sew ' + F(seam) + ' inside all four edges of each pair.',
        'Keep the layers together and cut from corner to corner along both diagonals. Open the four triangle squares.',
        'All outside edges are on the bias. Press gently without stretching. Check the direction of any print.',
        'Square up each unit to ' + trimmedSize(g.trimTo) + ', ' + TRIANGLE_SQUARE_PLACING + '.',
      ],
      quantities: (g) => madeText(g, 'pair', 'triangle square'),
    },
    eightAtATime: {
      heading: (g) => pairOfSquaresHeading(g, 'triangle square', 'eight at a time'),
      steps: (g, seam) => [
        pairOfSquaresStep(g),
        'Draw both lines from corner to corner on the back of the lighter square.',
        'Sew ' + F(seam) + ' from both lines on both sides.',
        'Cut the square in half across and down, then on both lines, and press open: ' + pressedOpenText(g, 8, 'triangle squares', TRIANGLE_SQUARE_PLACING),
      ],
      quantities: (g) => madeText(g, 'pair', 'triangle square'),
    },
    // Sewn on the line, as stitch and flip is, but its own words: two squares of one size have no single corner to trim,
    // so step 3 cuts through both on one side of the seam (either works) and presses the top square open over it.
    oneAtATime: {
      heading: (g) => pairOfSquaresHeading(g, 'triangle square', 'one at a time'),
      steps: (g, seam) => [
        pairOfSquaresStep(g),
        'Draw a line from corner to corner on the back of the lighter square, and sew on the line.',
        'Cut through both squares ' + F(seam) + ' from the seam, on either side, and throw away the two triangles you cut off. Press the top square open over the seam: ' +
          pressedOpenText(g, 1, 'triangle square', TRIANGLE_SQUARE_PLACING),
      ],
      quantities: (g) => madeText(g, 'pair', 'triangle square'),
    },
  },
  hourglasses: {
    twoAtATime: {
      heading: (g) => pairOfSquaresHeading(g, 'hourglass square', 'two at a time'),
      steps: (g, seam) => {
        const [a, b] = g.fabrics.map(fabricWords);
        return [
          pairOfSquaresStep(g),
          'Draw a line from corner to corner on the back of the lighter square, sew ' + F(seam) + ' from the line on both sides, cut on the line and press open: 2 triangle squares.',
          'Put two of them right sides together, ' + a + ' on ' + b + ', the seams nested.',
          hourglassLastStep(g, seam),
        ];
      },
      quantities: (g) => madeText(g, 'pair', 'hourglass square'),
    },
  },
  threeFabricHourglasses: {
    // The group's fabrics: the shared one (a), then the other two. Each sewing is two pairs, a with b and a with c. The
    // seams nest only when both triangle squares are pressed away from a (or both towards it), so step 2 says which.
    twoAtATime: {
      heading: (g) => hourglassText(g.needed) + ' from ' + andList(g.fabrics.map(fabricWords)) + ', two at a time (finish ' + targets(g.finished) + ')',
      steps: (g, seam) => {
        const [a, b, c] = g.fabrics.map(fabricWords), square = F(g.parts.shared.cutW) + ' square';
        return [
          'Put ' + withArticle(a + ' ' + square) + ' on each ' + b + ' ' + square + ' and on each ' + c + ' ' + square + ', right sides together.',
          'Draw a line from corner to corner on the back of the lighter square, sew ' + F(seam) + ' from the line on both sides, cut on the line, ' +
            'open each triangle square and press its seam towards ' + b + ' or ' + c + ', never ' + a + ': 2 triangle squares from each pair.',
          'Put a triangle square of ' + a + ' and ' + c + ' on one of ' + a + ' and ' + b + ', right sides together, its ' + a + ' on the ' + b + ', the seams nested.',
          hourglassLastStep(g, seam),
        ];
      },
      quantities: (g) => {
        const [a, b, c] = g.fabrics.map(fabricWords);
        return plural(2 * g.sewings, 'pair') + ', ' + g.sewings + ' of ' + a + ' with ' + b + ' and ' + g.sewings + ' of ' + a + ' with ' + c +
          ', make ' + madeAndSpare(g, 'hourglass square');
      },
    },
  },
  geese: {
    fourAtATime: {
      heading: (g) => geeseHeading(g, 'four at a time'),
      steps: (g, seam) => {
        const [goose, side] = g.fabrics.map(fabricWords), large = F(g.parts.goose.cutW) + ' square', small = F(g.parts.side.cutW) + ' square';
        return [
          'Put two ' + side + ' ' + small + 's on ' + withArticle(goose) + ' ' + large + ', right sides together, in opposite corners; they overlap in the middle.',
          'Draw a line from corner to corner across both small squares, sew ' + F(seam) + ' from the line on both sides, and cut on the line.',
          'Press the small triangles open. Put ' + withArticle(side) + ' ' + small + ' on the corner of each large triangle, right sides together.',
          'Draw a line on it from the corner of the large triangle to the point between the two small triangles, sew ' + F(seam) +
            ' from the line on both sides, cut on the line and press open: ' + pressedOpenText(g, 4, 'flying geese', goosePlacing(g, seam)),
        ];
      },
      quantities: (g) => madeText(g, 'large square', 'flying goose', 'flying geese'),
    },
    stitchAndFlip: {
      heading: (g) => geeseHeading(g, 'stitch and flip'),
      steps: (g, seam) => {
        const [goose, side] = g.fabrics.map(fabricWords), rectangle = preparedWords(g.parts.goose);
        return [
          'Draw a line from corner to corner on the back of each ' + side + ' ' + preparedWords(g.parts.side) + '.',
          'Put one on the left end of ' + withArticle(goose) + ' ' + rectangle + ', right sides together, the line running from the bottom left corner up to the top edge. Sew on the line.',
          flipStep(seam),
          'Do the same with a second square on the right end, its line running from the bottom right corner up to the top edge, so the two lines cross ' +
            F(seam) + ' below the top edge, at the middle: 1 flying goose, ' + trimmedSize(g.parts.goose.trimTo || [g.parts.goose.cutW, g.parts.goose.cutH]) + ' with its seam allowance.',
        ];
      },
      quantities: (g) => madeText(g, 'rectangle', 'flying goose', 'flying geese'),
    },
  },
  corners: {
    // The heading names the bases' fabrics after the group's first, its corners'; the steps name none of them.
    stitchAndFlip: {
      heading: (g) => plural(g.needed, baseShape(g)) + ' of ' + fabricsWords(g.fabrics.slice(1)) + (g.needed > 1 ? ', ' : ' ') + withOn(g.needed) +
        plural(g.parts.corner.count, 'corner') + ' of ' + fabricWords(g.fabrics[0]) + ', stitch and flip (finish ' + targets(g.finished) + ')',
      steps: (g, seam) => [
        'Draw a line from corner to corner on the back of each ' + fabricWords(g.fabrics[0]) + ' ' + preparedWords(g.parts.corner) + '.',
        'Put one on a corner of ' + withArticle(preparedWords(g.parts.base)) + ', right sides together, the line across the corner, and sew on the line.',
        flipStep(seam),
        ...otherCornersSteps(g.parts.corner.count),
      ],
      quantities: (g) => plural(g.sewings, baseShape(g)) + (g.sewings === 1 ? ' takes ' : ' take ') + plural(g.sewings * g.parts.corner.count, 'corner square') + '.',
    },
  },
};

// The section's first line: whether sewing first changes the amounts, and which; or that nothing is sewn first.
function sewFirstLead(sewing) {
  if (!sewing.groups.length) return 'Nothing in this quilt is sewn first.';
  if (!sewing.changed.length) return 'The fabric amounts are the same as cutting the triangles first.';
  return 'Sewing first changes these amounts: ' +
    sewing.changed.map((c) => {
      const amounts = [];
      if (c.neededSewn) amounts.push(c.neededSewn + ' (' + c.neededCutFirst + ' cutting first)');
      if (c.buySewn) amounts.push('buy ' + c.buySewn + ' (' + c.buyCutFirst + ' cutting first)');
      return fabricWords(c) + ' ' + amounts.join(', ');
    }).join(', ') + '.';
}

// Why a triangle is still cut from a square, in the order they are said, with the words for one and for many.
const STILL_CUT_REASONS = [
  ['meetNone', 'has no partner to sew first with', 'have no partner to sew first with'],
  ['noFabric', 'has no fabric yet', 'have no fabric yet'],
  ['toTrim', 'is a triangle to trim', 'are triangles to trim'],
];

// How many triangles are still cut from squares, and why; '' when none is. A row may hold triangles sewn first and
// triangles still cut, so the line names no row.
function stillCutText(stillCut) {
  const reasons = STILL_CUT_REASONS.filter(([reason]) => stillCut[reason] > 0);
  const total = reasons.reduce((n, [reason]) => n + stillCut[reason], 0);
  if (total === 0) return '';
  if (total === 1) return '1 triangle is still cut from a square: it ' + reasons[0][1] + '.';
  if (reasons.length === 1) return total + ' triangles are still cut from squares: they ' + reasons[0][2] + '.';
  return total + ' triangles are still cut from squares: ' +
    reasons.map(([reason, one, many]) => stillCut[reason] + ' ' + (stillCut[reason] === 1 ? one : many)).join(', ') + '.';
}

function sewGroupHtml(g, seam) {
  const words = SEW_STEPS[g.set][g.way];
  const steps = [...prepareParts(g.parts), ...words.steps(g, seam)];
  return `
        <div class="cg-sew-group">
          <h3>${esc(words.heading(g))}</h3>
          <p>${esc(words.quantities(g))}</p>
          <ol>${steps.map((step) => `<li>${esc(step)}</li>`).join('')}</ol>
        </div>`;
}

function html({ sewing, settings }) {
  if (cutPlan.isCuttingFirst(sewing.choice) || !sewing.offered) return '';
  const still = stillCutText(sewing.stillCut);
  return `<p>${esc(sewFirstLead(sewing))}</p>${still ? `
        <p>${esc(still)}</p>` : ''}${sewing.groups.map((g) => sewGroupHtml(g, settings.seam)).join('')}`;
}

// Keep terminology identical in row labels, method comparisons and the inspector.
export const sewingInstructions = {
  html,
  words: { geeseText, hourglassText, fabricsWords, withOn, trimmedSize, withArticle, cutWords, prepareParts, preparedWords, baseShape, itOrEach },
};
