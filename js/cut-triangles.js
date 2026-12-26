/* Squares cut on the diagonal and starting sizes for sewing triangles in sets. */
(function (Q) {
  'use strict';

  const { EIGHTH_INCH, SAME_LENGTH, isMultiple, snapEighth, roundUp } = Q.cutMeasures;

  // ---------------------------------------------------------------- triangles cut from squares

  // Half-square triangles: a square of side a + (2 + √2)·seam, cut once on the diagonal.
  // Quarter-square triangles: a square of side c + 2(1 + √2)·seam, cut twice. a and c are snapped finished sizes.
  const SQUARE_CUTS = {
    once: { extra: 2 + Math.SQRT2, piecesPerCut: 2 },
    twice: { extra: 2 * (1 + Math.SQRT2), piecesPerCut: 4 },
  };

  // A finished size off the ruler (14.1421″ for an on-point setting triangle) has no exact cut, so patterns cut the
  // square a little large and trim after sewing; ¼″ is the step they use.
  const TRIM_STEP = 0.25;
  // The least a square cut large is made bigger than the exact one: under 1⁄16″ is too little to trim, and the guide
  // would say "cut large and trim" beside a cut equal to the exact size.
  const LEAST_TRIM = 0.0625;
  // The least each square sewn first and cut to trim to size (D1-5) has to trim: a rule of its own, since LEAST_TRIM
  // leaves no extra at all at some seams.
  const TRIM_MARGIN = 0.125;

  const squareSide = (side, diagonal, seam) => side + SQUARE_CUTS[diagonal].extra * seam;

  function squareCutRecipe(shape, a, diagonal, seam) {
    const exact = squareSide(a, diagonal, seam), trim = !isMultiple(a, EIGHTH_INCH);
    const cut = trim ? roundUp(exact + LEAST_TRIM, TRIM_STEP) : roundUp(exact, EIGHTH_INCH);
    // Never odd: on the ruler it is cut to the next ⅛″ (3⅞″ for a 3″ triangle), off the ruler it is cut large on purpose and trimmed.
    return {
      kind: 'square-cut', key: 'sq|' + diagonal + '|' + cut + '|' + a, shapeType: shape.type, name: 'triangle',
      finished: [a], measures: [], cutW: cut, cutH: cut, exactW: exact, exactH: exact,
      piecesPerCut: SQUARE_CUTS[diagonal].piecesPerCut, odd: false, trim, diagonal, chiral: false,
    };
  }

  const typedRecipes = {
    hst: (shape, p, scale, seam, fixed) => squareCutRecipe(shape, fixed ? p.size * scale : snapEighth(p.size * scale), 'once', seam),
    qst: (shape, p, scale, seam, fixed) => squareCutRecipe(shape, fixed ? p.size * scale : snapEighth(p.size * scale), 'twice', seam),
    rightTriangle: (shape, p, scale, seam) =>
      (Math.abs(p.w * scale - p.h * scale) <= SAME_LENGTH ? squareCutRecipe(shape, snapEighth(p.w * scale), 'once', seam) : null),
    isoTriangle: (shape, p, scale, seam) =>
      (Math.abs(p.w * scale - 2 * p.h * scale) <= SAME_LENGTH ? squareCutRecipe(shape, snapEighth(p.w * scale), 'twice', seam) : null),
  };

  // ---------------------------------------------------------------- sizes for sewing first
  // Each way of sewing a kind of set: made, what one sewing gives; cutAfter, whether the sewn squares are cut on the
  // diagonal after sewing; n, for a way whose sewn pieces are trimmed to size, how many TRIM_MARGINs its cut takes under
  // trim to size: the pieces its square is cut into along each side before any diagonal (2 for eight at a time, cut in
  // half across and down first; 1 for the rest, one at a time included); parts, each cut's
  // fabric of the set (of), pieces per sewing and fabric (count, or 'corners' for a corners set's own number) and exact
  // size before rounding (exact); trimTo and centre, functions or null.
  // Every function takes sewnCut's args. A new way is one more entry here; sewnCut reads them all alike.
  // Ways whose sets carry sizes of their own beyond the finished size add cutArgsOf(set), the rest of sewnCut's args read
  // from a set: sets of one tally share them. A part may add: gathered, when sets of one tally may differ in its fabric (one
  // Sew first block serves them all); finished(cutArgs), its row's finished size when not the set's; corners(tally), what
  // its row's pieces have sewn on (recipe.sewn.corners); onBases, when its row says the bases it is sewn on (sewn.bases);
  // partners, how its fabric's row names the set's other fabrics (PART_PARTNERS, 'each' when not given).
  const squareOf = (side) => [side, side];
  // A set's finished sides: one for a square, both for a rectangle.
  const sidesOf = (finished) => (finished.length === 1 ? squareOf(finished[0]) : finished);
  const finishedPlusSeams = ({ finished, seam }) => squareOf(Q.measurements.unfinished(finished[0], seam));
  const rectanglePlusSeams = ({ finished, seam }) => sidesOf(finished).map((side) => Q.measurements.unfinished(side, seam));
  // Halfway across the trimmed width: where an hourglass's seams cross, and where a goose's point lies.
  const halfTrimmedWidth = ({ finished, seam }) => (Q.measurements.unfinished(finished[0], seam)) / 2;
  // The side of the square cutting first cuts once on the diagonal for triangles whose short sides finish side, before
  // it is rounded: the square that makes two triangle squares, and a goose's side triangles' square.
  const onceCutSide = (side, seam) => squareSide(side, 'once', seam);
  // The square cutting first cuts twice on the diagonal for triangles whose long side finishes finished[0]: the square
  // that makes two hourglass squares (two sewings take √2 seam allowances each), and a goose's square.
  const twiceCutSquare = ({ finished, seam }) => squareOf(squareSide(finished[0], 'twice', seam));
  const SEWN_WAYS = {
    triangleSquares: {
      // Two squares, one of each fabric, sewn a seam allowance either side of a diagonal and cut apart on it.
      twoAtATime: {
        label: 'Two at a time',
        made: 2, cutAfter: true, n: 1,
        parts: { square: { of: 'each', count: 1, exact: ({ finished, seam }) => squareOf(onceCutSide(finished[0], seam)) } },
        trimTo: finishedPlusSeams, centre: null,
      },
      // Sew the perimeter, then cut both diagonals. The seam between the diagonal
      // cuts is the hypotenuse of the opened unit. Its outside edges are on the bias.
      fourAtATime: {
        label: 'Four at a time (bias edges)',
        made: 4, cutAfter: true,
        parts: { square: { of: 'each', count: 1, exact: ({ finished, seam }) =>
          squareOf(Math.SQRT2 * (Q.measurements.unfinished(finished[0], seam)) + 2 * seam) } },
        // Allow another ¼″ beyond the ruler cut for squaring the bias edges.
        trimCut: (exact) => roundUp(exact, EIGHTH_INCH) + 0.25,
        trimTo: finishedPlusSeams, centre: null,
      },
      // Two large squares, one of each fabric, sewn either side of both diagonals, cut in half across and down and then on
      // both diagonals: four two-at-a-time squares in one, each cut apart on its own diagonal. Its size is rounded as a
      // whole, so it can be an eighth less than twice the two-at-a-time cut. Cut in half both ways first, it takes two
      // margins to trim, one for each two-at-a-time square across it.
      eightAtATime: {
        label: 'Eight at a time',
        made: 8, cutAfter: true, n: 2,
        parts: { square: { of: 'each', count: 1, exact: ({ finished, seam }) => squareOf(2 * onceCutSide(finished[0], seam)) } },
        trimTo: finishedPlusSeams, centre: null,
      },
      // Two squares of the triangle square's size, one of each fabric, sewn on the diagonal as stitch and flip sews; both
      // are cut a seam allowance past the seam and the top one pressed open over it. Nothing is cut after sewing, but
      // under trim to size the squares are cut larger and the triangle square trimmed, as the source advises beginners.
      oneAtATime: {
        label: 'One at a time',
        made: 1, cutAfter: false, n: 1,
        parts: { square: { of: 'each', count: 1, exact: finishedPlusSeams } },
        trimTo: finishedPlusSeams, centre: null,
      },
    },
    hourglasses: {
      // Two squares sewn into two triangle squares, which are sewn together and cut apart again across the seam.
      twoAtATime: {
        made: 2, cutAfter: true, n: 1,
        parts: { square: { of: 'each', count: 1, exact: twiceCutSquare } },
        trimTo: finishedPlusSeams, centre: halfTrimmedWidth,
      },
    },
    threeFabricHourglasses: {
      // Two pairs, the shared fabric with each other one, sewn into triangle squares; one of each pair sewn together and
      // cut apart across the seam gives two hourglass squares alike, so there is no hand to count. Each fabric's row is
      // sewn with the other two together.
      twoAtATime: {
        made: 4, cutAfter: true, n: 1,
        parts: {
          shared: { of: 'shared', count: 2, partners: 'together', exact: twiceCutSquare },
          other: { of: 'others', count: 1, partners: 'together', exact: twiceCutSquare },
        },
        trimTo: finishedPlusSeams, centre: halfTrimmedWidth,
      },
    },
    geese: {
      // A large square of the goose's fabric with four small squares of the sides', sewn and cut on the diagonal twice:
      // the large square is the goose's square cut twice, each small one a side triangle's square cut once.
      fourAtATime: {
        label: 'Four at a time',
        made: 4, cutAfter: true, n: 1,
        parts: {
          goose: { of: 'goose', count: 1, exact: twiceCutSquare },
          side: { of: 'side', count: 4, exact: ({ finished, seam }) => squareOf(onceCutSide(finished[1], seam)) },
        },
        trimTo: rectanglePlusSeams, centre: halfTrimmedWidth,
      },
      // A rectangle of the goose's fabric with a square of the sides' sewn across each end on its diagonal, trimmed past
      // the seam and pressed open: cut to the goose's size, nothing cut after sewing.
      stitchAndFlip: {
        label: 'Stitch and flip',
        made: 1, cutAfter: false,
        parts: {
          goose: { of: 'goose', count: 1, exact: rectanglePlusSeams },
          side: { of: 'side', count: 2, exact: ({ finished, seam }) => squareOf(Q.measurements.unfinished(finished[1], seam)) },
        },
        trimTo: null, centre: null,
      },
    },
    corners: {
      // A square per corner, sewn across a corner of the base on its diagonal, trimmed past the seam and pressed open, one
      // corner at a time. The steps never depend on the base's fabric, so one tally gathers bases of every fabric.
      stitchAndFlip: {
        made: 1, cutAfter: false,
        cutArgsOf: (set) => ({ corners: set.corners.length, leg: set.corners[0].leg }),
        parts: {
          base: {
            of: 'base', count: 1, gathered: true, exact: rectanglePlusSeams,
            corners: (tally) => ({ count: tally.cutArgs.corners, leg: tally.cutArgs.leg, fabricId: tally.parts.corner.fabricId }),
          },
          corner: { of: 'corner', count: 'corners', onBases: true, exact: ({ leg, seam }) => squareOf(Q.measurements.unfinished(leg, seam)), finished: ({ leg }) => [leg] },
        },
        trimTo: null, centre: null,
      },
    },
  };

  // The cuts for sewing a set one way: { made, parts, trimTo, trimmed, centre }, each part { cutW, cutH, count }.
  // args: { set, way, finished, seam, trim, corners, leg }. A part is cut to the next ⅛″; with trim, a way with n cuts it
  // larger, to the next ¼″ past n margins. A method with its own trimCut supplies the oversize rule.
  // Stitch and flip and corners have no trimTo, so they are cut exact whatever trim says.
  function sewnCut(args) {
    const way = SEWN_WAYS[args.set] && SEWN_WAYS[args.set][args.way];
    if (!way) throw new Error('No way of sewing ' + args.set + ' called ' + args.way);
    const trimmed = Boolean(args.trim && way.trimTo);
    const cut = (exact) => {
      if (!trimmed) return roundUp(exact, EIGHTH_INCH);
      return way.trimCut ? way.trimCut(exact) : roundUp(exact + way.n * TRIM_MARGIN, TRIM_STEP);
    };
    const parts = Object.fromEntries(Object.entries(way.parts).map(([name, part]) => {
      const [w, h] = part.exact(args);
      return [name, { cutW: cut(w), cutH: cut(h), count: part.count === 'corners' ? args.corners : part.count }];
    }));
    return { made: way.made, parts, trimTo: way.trimTo ? way.trimTo(args) : null, trimmed, centre: way.centre ? way.centre(args) : null };
  }

  Q.cutTriangles = { typedRecipes, SEWN_WAYS, sewnCut };
})((globalThis.Q = globalThis.Q || {}));
