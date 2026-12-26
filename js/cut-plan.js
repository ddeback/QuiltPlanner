/* Cutting plan: the numbers behind the cutting guide. Pure functions of the quilt state; no DOM, no store.
 * All lengths are in inches. */
(function (Q) {
  'use strict';

  const EPS = 1e-6;
  // The ruler's smallest mark: cut sizes round up to it.
  const EIGHTH_INCH = 0.125;
  // How far a measurement may sit from the nearest eighth and still be read as that eighth.
  const SNAP_REACH = 0.005;
  // Two lengths this close are the same length.
  const SAME_LENGTH = 0.001;
  // Two measured sides of an outline this close are the same side.
  const SAME_SIDE = 0.002;
  // Degrees an outline's angle may sit off a right angle or a ruler angle, bounded by MAX_ANGLE_DRIFT physical skew.
  const ANGLE_SLACK = 0.5;
  // Maximum perpendicular vertex drift (in inches) allowed when snapping an off-angle outline edge onto a rotary cut.
  const MAX_ANGLE_DRIFT = 0.015;
  const EIGHTHS = ['', '⅛', '¼', '⅜', '½', '⅝', '¾', '⅞'];

  const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const oneOf = (v, allowed, def) => (isNumber(v) && allowed.includes(v) ? v : def);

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
    if (!isNumber(v)) return f.default;
    return clamp(f.whole ? Math.floor(v) : v, f.min, f.max);
  }

  // Values read from a project file are repaired here; values the quilter types are refused before they get this far.
  function settings(quilt) {
    const q = quilt || {};
    return Object.fromEntries(SETTING_FIELDS.map((f) => [f.key, repairedSetting(f, q[f.field])]));
  }

  // Adding 0 turns -0 into 0, so a negative rounding never prints as "-0".
  const roundUp = (x, step) => Math.ceil(x / step - EPS) * step + 0;

  // Whether x lands on a whole number of steps.
  const isMultiple = (x, step) => Math.abs(x / step - Math.round(x / step)) <= EPS;

  function snapEighth(x) {
    let m = Math.round(x * 8) / 8;
    if (m === 0) m = x < 0 ? -EIGHTH_INCH : EIGHTH_INCH;
    return Math.abs(x - m) <= SNAP_REACH + 1e-9 ? m : x;
  }

  // Shapes store lengths to 4 places: a size worked out from stored lengths is rounded to 4 places to give back the stored size.
  const round4 = (x) => Math.round(x * 1e4) / 1e4;

  // Cut size: the finished side read to the ruler, plus the seam allowance on both sides, rounded up to the next ⅛″.
  // Rectangles and the border dialog's line both use it, so the dialog cannot announce a cut the guide does not list.
  const cutSize = (finished, seam) => roundUp(snapEighth(finished) + 2 * seam, EIGHTH_INCH);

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
    if (!isMultiple(x, 1 / 16)) return Q.geo.round(x) + '″';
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

  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= SAME_LENGTH;

  function cleanOutline(points) {
    if (!Array.isArray(points)) return null;
    const kept = [];
    for (const p of points) {
      if (!Array.isArray(p) || !isNumber(p[0]) || !isNumber(p[1])) return null;
      if (!kept.length || !near(p, kept[kept.length - 1])) kept.push([p[0], p[1]]);
    }
    if (kept.length > 1 && near(kept[0], kept[kept.length - 1])) kept.pop();
    if (kept.length < 3 || Q.geo.polygonArea(kept) < EPS) return null;
    return kept;
  }

  // Whole cuts of that length side by side across W.
  const fitsAcross = (W, length) => Math.floor(W / length + EPS);

  // Lengths of W, each overlapping the next by overlap (a seam), needed to span length; at least one.
  const spanCount = (length, W, overlap) => Math.max(1, Math.ceil((length - overlap) / (W - overlap) - EPS));

  function perStrip(recipe, W, lengthAlongStrip) {
    if (recipe.kind === 'strip') return Math.max(0, Math.floor((W - recipe.lead) / recipe.advance + EPS));
    return fitsAcross(W, lengthAlongStrip);
  }

  // ---------------------------------------------------------------- outline measurements
  const { dist, cross, dot } = Q.geo;
  const unit = (x, y) => Q.geo.unit([x, y]);

  // The directions of the edges arriving at and leaving vertex i.
  function edgesAt(pts, i) {
    const n = pts.length, prev = pts[(i + n - 1) % n], p = pts[i], next = pts[(i + 1) % n];
    return [unit(p[0] - prev[0], p[1] - prev[1]), unit(next[0] - p[0], next[1] - p[1])];
  }

  function turnDegrees(pts, i) {
    const [d1, d2] = edgesAt(pts, i);
    return (Math.atan2(cross(d1, d2), dot(d1, d2)) * 180) / Math.PI;
  }

  // An outline must not come out short: a cut that is bigger than the exact size by more than 1/16″ is called odd.
  const ODD_MARGIN = 0.0625;
  const overCut = (cut, exact) => cut - exact > ODD_MARGIN + EPS;

  // ---------------------------------------------------------------- squares and rectangles
  // a and b are the finished sides, already scaled and snapped.
  function withinAngleAndDrift(deg, want, span) {
    const diff = Math.abs(deg - want);
    if (diff > ANGLE_SLACK + EPS) return false;
    return !(span > 0) || span * Math.sin((diff * Math.PI) / 180) <= MAX_ANGLE_DRIFT + EPS;
  }

  function rectRecipe(shape, a, b, seam) {
    const big = Math.max(a, b), small = Math.min(a, b), square = big - small <= SAME_LENGTH;
    const exactW = big + 2 * seam, exactH = small + 2 * seam;
    const cutW = cutSize(big, seam), cutH = cutSize(small, seam);
    const finished = square ? [big] : [big, small];
    const diag = shape && shape.diagonalJoin === true;
    return {
      kind: 'rect', key: 'rect|' + (diag ? 'diag|' : '') + cutW + '|' + cutH + '|' + finished.join('x'),
      shapeType: shape.type, name: square ? 'square' : 'rectangle', finished, measures: [],
      cutW, cutH, exactW, exactH, piecesPerCut: 1, odd: overCut(cutW, exactW) || overCut(cutH, exactH), chiral: false,
      ...(diag ? { diagonalJoin: true } : {}),
    };
  }

  // Four corners, each within 0.5° and MAX_ANGLE_DRIFT physical skew of a right angle, turning the same way, with opposite sides equal.
  function drawnRectRecipe(shape, pts, seam) {
    if (pts.length !== 4) return null;
    const turns = pts.map((_, i) => turnDegrees(pts, i));
    const sides = pts.map((p, i) => dist(p, pts[(i + 1) % 4]));
    if (turns.some((t, i) => Math.sign(t) !== Math.sign(turns[0]) ||
      !withinAngleAndDrift(Math.abs(t), 90, Math.max(sides[(i + 3) % 4], sides[i])))) return null;
    if (Math.abs(sides[0] - sides[2]) > SAME_SIDE || Math.abs(sides[1] - sides[3]) > SAME_SIDE) return null;
    return rectRecipe(shape, snapEighth(sides[0]), snapEighth(sides[1]), seam);
  }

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

  function squareCutRecipe(shape, a, diagonal, seam) {
    const exact = a + SQUARE_CUTS[diagonal].extra * seam, trim = !isMultiple(a, EIGHTH_INCH);
    const cut = trim ? roundUp(exact + LEAST_TRIM, TRIM_STEP) : roundUp(exact, EIGHTH_INCH);
    // Never odd: on the ruler it is cut to the next ⅛″ (3⅞″ for a 3″ triangle), off the ruler it is cut large on purpose and trimmed.
    return {
      kind: 'square-cut', key: 'sq|' + diagonal + '|' + cut + '|' + a, shapeType: shape.type, name: 'triangle',
      finished: [a], measures: [], cutW: cut, cutH: cut, exactW: exact, exactH: exact,
      piecesPerCut: SQUARE_CUTS[diagonal].piecesPerCut, odd: false, trim, diagonal, chiral: false,
    };
  }

  // ---------------------------------------------------------------- angled strips
  // A strip is cut cutH high; each slice starts lead along the strip and the next one advance further on.
  // Only the angles a ruler carries are cut this way: within 0.5° of 30°, 45° or 60°, and then exactly that angle.
  // On a strip recipe angle is the ruler line of the cut, spacing the second ruler measure (a slice width, or the half
  // hexagon's long side), finished the sizes the row prints.
  const RULER_ANGLES = [30, 45, 60];
  const DEG = Math.PI / 180;
  const rulerAngle = (deg) => RULER_ANGLES.find((a) => Math.abs(deg - a) <= ANGLE_SLACK);

  // extraOnLongEdge: the strip's extra height lies on the long edge only, so the sewn piece stays exact and the cut is
  // never an odd size; cutLarge says the strip is cut more than 1⁄16″ over, which the guide tells the quilter.
  // alternates: the pieces lie one way up, then the other, along the strip, so every other cut runs the other way (the
  // guide's strip picture zigzags them); otherwise the cuts are parallel.
  function stripRecipe(shape, cut) {
    const cutW = cut.lead + cut.advance, extraOnLongEdge = !!cut.extraOnLongEdge;
    return {
      kind: 'strip', key: cut.key, shapeType: shape.type, name: cut.name, finished: cut.finished, measures: [],
      cutW, cutH: cut.cutH, exactW: cutW, exactH: cut.exactH, piecesPerCut: 1,
      odd: !extraOnLongEdge && (overCut(cut.cutH, cut.exactH) || overCut(cut.spacing, cut.exactSpacing)),
      cutLarge: extraOnLongEdge && overCut(cut.cutH, cut.exactH),
      lead: cut.lead, advance: cut.advance, spacing: cut.spacing, exactSpacing: cut.exactSpacing, angle: cut.angle, chiral: cut.chiral,
      alternates: !!cut.alternates,
    };
  }

  // a: the snapped side. Triangles alternate point up and point down along the strip.
  function equilateralRecipe(shape, a, seam) {
    const exactH = (a * Math.sqrt(3)) / 2 + 3 * seam, cutH = roundUp(exactH, EIGHTH_INCH), step = cutH / Math.sqrt(3);
    return stripRecipe(shape, {
      key: 'strip|eq|' + cutH + '|' + a, name: 'triangle', finished: [a], angle: 60,
      cutH, exactH, spacing: cutH, exactSpacing: exactH, lead: step, advance: step, chiral: false, alternates: true,
    });
  }

  // side: scaled, not yet read to the ruler; angle: one of the ruler's. The cut both diamond types share.
  function sideDiamondRecipe(shape, side, angle, seam) {
    const L = snapEighth(side), sin = Math.sin(angle * DEG), exactH = snapEighth(L * sin) + 2 * seam, cutH = roundUp(exactH, EIGHTH_INCH);
    return stripRecipe(shape, {
      key: 'strip|dia|' + cutH + '|' + angle + '|' + L, name: 'diamond', finished: [L], angle,
      cutH, exactH, spacing: cutH, exactSpacing: exactH, lead: (cutH * Math.cos(angle * DEG)) / sin, advance: cutH / sin, chiral: false,
    });
  }

  // w and h: the diagonals as the shape stores them, not yet scaled. Equal diagonals once scaled make a square on point.
  // The side is read to 4 places before the scale, as a diamond by side and angle stores it, so the two types of one
  // size and fabric share a row at every scale.
  function diamondRecipe(shape, w, h, scale, seam) {
    const scaledW = w * scale, scaledH = h * scale;
    if (Math.abs(scaledW - scaledH) <= SAME_LENGTH) {
      const L = snapEighth(Math.hypot(scaledW, scaledH) / 2);
      return rectRecipe(shape, L, L, seam);
    }
    const angle = rulerAngle((2 * Math.atan(Math.min(scaledW, scaledH) / Math.max(scaledW, scaledH))) / DEG);
    return angle ? sideDiamondRecipe(shape, round4(Math.hypot(w, h) / 2) * scale, angle, seam) : null;
  }

  // w, h and slant: scaled, not yet snapped. The angle and the rhombus test use them as they are,
  // since snapping first would turn a true rhombus such as 2.1213 / 1.5 / 1.5 into a lopsided one.
  function parallelogramRecipe(shape, rawW, rawH, rawSlant, seam) {
    const raw = Math.atan2(rawH, rawSlant), angle = rulerAngle(raw / DEG);
    if (!angle) return null;
    const rhombus = Math.abs(rawW - rawH / Math.sin(raw)) <= SAME_SIDE;
    const w = snapEighth(rawW), h = snapEighth(rawH), sin = Math.sin(angle * DEG);
    const exactH = h + 2 * seam, cutH = roundUp(exactH, EIGHTH_INCH);
    const exactSpacing = snapEighth(w * sin) + 2 * seam, spacing = roundUp(exactSpacing, EIGHTH_INCH);
    return stripRecipe(shape, {
      key: 'strip|par|' + cutH + '|' + spacing + '|' + angle + '|' + w + 'x' + h, name: 'parallelogram', finished: [w, h], angle,
      cutH, exactH, spacing, exactSpacing, lead: (cutH * Math.cos(angle * DEG)) / sin, advance: spacing / sin, chiral: !rhombus,
    });
  }

  // ---------------------------------------------------------------- half diamonds and half hexagons, by outline
  // They are read from the outline, whatever type drew it. The outline is the shape's clean one, before the piece's
  // scale: resizing a piece must not turn its strip row into a template row.
  // The side as the shape stores it (4 places), then scaled and read to the ruler.
  const scaledSide = (side, scale) => snapEighth(round4(side) * scale);
  const isAngle = (deg, want) => Math.abs(deg - want) <= ANGLE_SLACK;

  // The inside angle at each corner, or null when the corners do not all turn the same way.
  function insideAngles(pts) {
    const turns = pts.map((_, i) => turnDegrees(pts, i));
    return turns.every((t) => Math.sign(t) === Math.sign(turns[0])) ? turns.map((t) => 180 - Math.abs(t)) : null;
  }

  // Three corners: two of 30° and one wide corner with equal sides; the side is the equal sides' mean.
  // Cut from a strip with alternating 30° cuts; the strip's extra height lies on the long edge.
  function halfDiamondRecipe(shape, clean, scale, seam) {
    const angles = clean.length === 3 ? insideAngles(clean) : null;
    if (!angles) return null;
    const wide = angles.indexOf(Math.max(...angles)), [first, second] = [0, 1, 2].filter((i) => i !== wide);
    const sideA = dist(clean[wide], clean[first]), sideB = dist(clean[wide], clean[second]);
    if (!withinAngleAndDrift(angles[first], 30, sideA * scale) || !withinAngleAndDrift(angles[second], 30, sideB * scale)) return null;
    if (Math.abs(sideA - sideB) > SAME_SIDE) return null;
    const a = scaledSide((sideA + sideB) / 2, scale), exactH = a / 2 + seam * (1 + 2 / Math.sqrt(3)), cutH = roundUp(exactH, EIGHTH_INCH);
    return stripRecipe(shape, {
      key: 'strip|hdia|' + cutH + '|' + a, name: 'half diamond', finished: [a], angle: 30,
      cutH, exactH, spacing: cutH, exactSpacing: exactH, lead: cutH * Math.sqrt(3), advance: cutH * Math.sqrt(3), chiral: false, alternates: true, extraOnLongEdge: true,
    });
  }

  // Four corners: two neighbours of 60° and two of 120°; the slanted sides equal and the side between the 60° corners
  // twice the side between the 120° corners. The side is the short parallel one.
  function halfHexagonRecipe(shape, clean, scale, seam) {
    const angles = clean.length === 4 ? insideAngles(clean) : null;
    if (!angles) return null;
    const first = [0, 1, 2, 3].find((i) => [60, 60, 120, 120].every((want, n) => isAngle(angles[(i + n) % 4], want)));
    if (first === undefined) return null;
    const at = (n) => clean[(first + n) % 4], long = dist(at(0), at(1)), short = dist(at(2), at(3));
    const slantA = dist(at(1), at(2)), slantB = dist(at(3), at(0)), maxSlant = Math.max(slantA, slantB) * scale;
    if (![60, 60, 120, 120].every((want, n) => withinAngleAndDrift(angles[(first + n) % 4], want, maxSlant))) return null;
    if (Math.abs(slantA - slantB) > SAME_SIDE || Math.abs(long - 2 * short) > 2 * SAME_SIDE) return null;
    const a = scaledSide(short, scale), exactH = snapEighth((a * Math.sqrt(3)) / 2) + 2 * seam, cutH = roundUp(exactH, EIGHTH_INCH);
    const exactSpacing = 2 * a + 2 * seam * Math.sqrt(3), spacing = roundUp(exactSpacing, EIGHTH_INCH), lead = cutH / Math.sqrt(3);
    return stripRecipe(shape, {
      key: 'strip|hhex|' + cutH + '|' + spacing + '|' + a, name: 'half hexagon', finished: [a, 2 * a], angle: 60,
      cutH, exactH, spacing, exactSpacing, lead, advance: spacing - lead, chiral: false, alternates: true,
    });
  }

  // Shape types with a cut of their own, from the params the shape is drawn with. Null falls through to the outline.
  const TYPED_RECIPES = {
    square: (shape, p, scale, seam) => rectRecipe(shape, snapEighth(p.size * scale), snapEighth(p.size * scale), seam),
    rectangle: (shape, p, scale, seam) => rectRecipe(shape, snapEighth(p.w * scale), snapEighth(p.h * scale), seam),
    hst: (shape, p, scale, seam) => squareCutRecipe(shape, snapEighth(p.size * scale), 'once', seam),
    qst: (shape, p, scale, seam) => squareCutRecipe(shape, snapEighth(p.size * scale), 'twice', seam),
    rightTriangle: (shape, p, scale, seam) =>
      (Math.abs(p.w * scale - p.h * scale) <= SAME_LENGTH ? squareCutRecipe(shape, snapEighth(p.w * scale), 'once', seam) : null),
    isoTriangle: (shape, p, scale, seam) =>
      (Math.abs(p.w * scale - 2 * p.h * scale) <= SAME_LENGTH ? squareCutRecipe(shape, snapEighth(p.w * scale), 'twice', seam) : null),
    equilateral: (shape, p, scale, seam) => equilateralRecipe(shape, snapEighth(p.size * scale), seam),
    diamond: (shape, p, scale, seam) => diamondRecipe(shape, p.w, p.h, scale, seam),
    angleDiamond: (shape, p, scale, seam) => sideDiamondRecipe(shape, p.side * scale, p.angle, seam),
    parallelogram: (shape, p, scale, seam) => parallelogramRecipe(shape, p.w * scale, p.h * scale, p.slant * scale, seam),
  };

  // ---------------------------------------------------------------- templates
  // A template's exact arcs, in the same frame as its polygon. Passing a directional
  // fabric puts the print upright. Otherwise the template can turn with the patch.
  function templateWire(piece, shape, fabric = null) {
    const wire = Q.geo.shapeBulgeWire(shape);
    if (!wire) return null;
    const scale = Q.geo.pieceScale(piece);
    if (!fabric) return Q.geo.transformBulgeWire(wire, Q.M.scale(isFlipped(piece) ? -scale : scale, scale));
    const b = Q.geo.shapeBounds(shape), cx = b.minX + b.w / 2, cy = b.minY + b.h / 2;
    const matrix = Q.M.chain(Q.M.rotate(-fillRotationFor(piece, fabric)),
      Q.M.scale(flipSign(piece.flipX) * scale, flipSign(piece.flipY) * scale), Q.M.translate(-cx, -cy));
    return Q.geo.transformBulgeWire(wire, matrix);
  }

  // Sizing and printing must use the same cutting line. Keep the polygon as a
  // fallback for a curve whose offset cannot be constructed and for overlap checks.
  function templateLines(outline, seam, sewWire) {
    const cutting = Q.geo.offsetOutline(outline, seam);
    const cutBulge = sewWire && cutting ? Q.geo.offsetBulgeWire(sewWire, seam) : null;
    const box = cutBulge ? Q.geo.bulgeWireBounds(cutBulge.wire) : Q.geo.bounds(cutting ? cutting.points : outline);
    return { cutting, cutBulge, box };
  }

  function patchSize(pts, seam, wire) {
    const { cutting, cutBulge, box } = templateLines(pts, seam, wire);
    // Where the seam overlaps itself, allow for the furthest a mitred point can reach.
    const grown = cutting ? 0 : 2 * Q.geo.OFFSET_MITRE_LIMIT * seam;
    // A true arc can extend just past a ruler mark. Never snap that overhang away.
    const measure = (side) => cutBulge ? side : snapEighth(side + grown);
    return { w: measure(box.w), h: measure(box.h) };
  }

  // Each vertex as [length of the edge leaving it, turn there in degrees], walked anticlockwise.
  function outlineWalk(pts) {
    const ccw = Q.geo.signedArea(pts) > 0 ? pts : pts.slice().reverse();
    return ccw.map((p, i) => [dist(p, ccw[(i + 1) % ccw.length]), turnDegrees(ccw, i)]);
  }

  // Adding 0 keeps -0 from printing as "-0.000".
  const fixed = (v, digits) => (Math.round(v * 10 ** digits) / 10 ** digits + 0).toFixed(digits);

  function smallestRotation(walk) {
    const items = walk.map(([len, turn]) => fixed(len, 3) + ',' + fixed(turn, 2));
    let best = null;
    for (let i = 0; i < items.length; i++) {
      const s = items.slice(i).concat(items.slice(0, i)).join(';');
      if (best === null || s < best) best = s;
    }
    return best;
  }

  function sameWalkRotated(a, b) {
    if (a.length !== b.length) return false;
    const n = a.length;
    for (let r = 0; r < n; r++) {
      let ok = true;
      for (let i = 0; i < n && ok; i++) {
        const x = a[i], y = b[(i + r) % n];
        ok = Math.abs(x[0] - y[0]) <= SAME_SIDE && Math.abs(x[1] - y[1]) <= ANGLE_SLACK;
      }
      if (ok) return true;
    }
    return false;
  }

  // Some builds clamp a param; the template shows the value the shape is really drawn with.
  const DRAWN_PARAMS = {
    drunkardsPath: (p) => ({ ...p, r: Math.min(p.r, p.size) }),
  };

  function templateMeasures(type, params, scale) {
    if (!params) return [];
    const drawn = DRAWN_PARAMS[type] ? DRAWN_PARAMS[type](params) : params;
    return Q.geo.SHAPE_TYPES[type].params.map((prm) => {
      if (prm.unit === 'deg') return [prm.label.toLowerCase(), drawn[prm.key], false, 'deg'];
      return [
        prm.label.toLowerCase(),
        prm.integer ? Math.max(3, Math.round(drawn[prm.key])) : snapEighth(drawn[prm.key] * scale),
        !!prm.integer,
      ];
    });
  }

  // pts: the clean outline, scaled.
  function templateRecipe(shape, pts, params, scale, seam) {
    const b = Q.geo.bounds(pts), patch = patchSize(pts, seam, templateWire({ scale }, shape));
    const exactW = Math.max(patch.w, patch.h), exactH = Math.min(patch.w, patch.h);
    const walk = outlineWalk(pts), mirrorWalk = outlineWalk(pts.map(([x, y]) => [-x, y]));
    const S = smallestRotation(walk), Sm = smallestRotation(mirrorWalk);
    const chiral = !sameWalkRotated(walk, mirrorWalk);
    return {
      kind: 'template', key: 'tpl|' + (S < Sm ? S : Sm), shapeType: shape.type, name: shape.name,
      finished: [snapEighth(Math.max(b.w, b.h)), snapEighth(Math.min(b.w, b.h))],
      measures: templateMeasures(shape.type, params, scale),
      cutW: roundUp(exactW, EIGHTH_INCH), cutH: roundUp(exactH, EIGHTH_INCH), exactW, exactH, piecesPerCut: 1, odd: false,
      chiral, ownReversed: chiral && S > Sm,
    };
  }

  // ---------------------------------------------------------------- 45° mitred border strips
  // Rotary cutting allowance for 45° mitred border strips: inner + 2·borderWidth + 3″ (or 2(1 + √2)·seam when wider),
  // matching the border dialog's +3″ rule while leaving generic library trapezoids on templates.
  const MITRE_EXTRA = 3;

  function mitredBorderAllowance(seam) {
    return Math.max(MITRE_EXTRA, 2 * (1 + Math.SQRT2) * seam);
  }

  function mitredBorderRecipe(shape, params, scale, seam) {
    const inner = snapEighth(params.top * scale), outer = snapEighth(params.bottom * scale), width = snapEighth(params.h * scale);
    const exactW = outer + mitredBorderAllowance(seam), exactH = width + 2 * seam;
    const cutW = roundUp(exactW, EIGHTH_INCH), cutH = cutSize(width, seam);
    const finished = [outer, width];
    const diag = shape && shape.diagonalJoin === true;
    return {
      kind: 'rect', key: 'mitre|' + (diag ? 'diag|' : '') + cutW + '|' + cutH + '|' + finished.join('x'),
      shapeType: shape.type, name: 'mitred border strip', mitredBorder: true, innerLength: inner,
      finished, measures: [], cutW, cutH, exactW, exactH, piecesPerCut: 1,
      odd: overCut(cutW, exactW) || overCut(cutH, exactH), chiral: false,
      ...(diag ? { diagonalJoin: true } : {}),
    };
  }

  function directionalMitredBorderRecipe(shape, params, scale, qt, seam) {
    const base = mitredBorderRecipe(shape, params, scale, seam);
    const diagTag = base.diagonalJoin ? 'diag|' : '';
    if (qt % 2 === 0) {
      return { ...base, key: 'mitre|dir|' + diagTag + base.cutW + '|' + base.cutH + '|' + base.finished.join('x'), directional: true };
    }
    const finished = [base.finished[1], base.finished[0]];
    return {
      ...base,
      key: 'mitre|dir|' + diagTag + base.cutH + '|' + base.cutW + '|' + finished.join('x'),
      finished,
      cutW: base.cutH,
      cutH: base.cutW,
      exactW: base.exactH,
      exactH: base.exactW,
      directional: true,
    };
  }

  // ---------------------------------------------------------------- recipes and rows
  function recipeFor(shape, scale, seam) {
    const clean = cleanOutline(shape.points);
    if (!clean) return null;
    // A typed shape's outline is always the one its sizes build (format 2 builds it from them, §7.2), so they are its
    // measures; a drawn shape has none.
    const params = Q.geo.shapeParams(shape.type, shape.params);
    if (shape.mitredBorder === true && shape.type === 'trapezoid' && params) return mitredBorderRecipe(shape, params, scale, seam);
    const typed = params && TYPED_RECIPES[shape.type];
    const recipe = typed ? typed(shape, params, scale, seam) : null;
    if (recipe) return recipe;
    const pts = clean.map(([x, y]) => [x * scale, y * scale]);
    return drawnRectRecipe(shape, pts, seam) || halfDiamondRecipe(shape, clean, scale, seam) || halfHexagonRecipe(shape, clean, scale, seam) ||
      templateRecipe(shape, pts, params, scale, seam);
  }

  // The sign of a flip, -1 or 1, by the rule the store cleans a flip with (js/store.js repairPiece): below 0 is -1, else 1.
  const flipSign = (flip) => (flip < 0 ? -1 : 1);
  const isFlipped = (piece) => flipSign(piece.flipX) * flipSign(piece.flipY) < 0;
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

  // ---------------------------------------------------------------- directional recipes
  const QUARTER_COS_SIN = [[1, 0], [0, -1], [-1, 0], [0, 1]];

  // Which quarter turn (0, 1, 2, 3) deg sits within ANGLE_SLACK of (handling 360° wraparound), else null.
  function quarterTurn(deg) {
    const a = Q.geo.normAngle(deg), q = Math.round(a / 90);
    return Math.abs(a - q * 90) <= ANGLE_SLACK ? q % 4 : null;
  }

  // Only print (image) fabrics carry visible print placement; solid directional fabrics ignore stale piece.fill.
  const fillRotationFor = (piece, fabric) =>
    (fabric && fabric.kind === 'image' && piece.fill && Number.isFinite(piece.fill.rotation) ? Q.geo.normAngle(piece.fill.rotation) : 0);

  // Piece outline transformed into print space (fabric right-side up: +X across WOF, +Y down the bolt).
  // Inverse of the linear part of Q.geo.fabricMatrix: R(-fillRot) · S(flipX · scale, flipY · scale) · (p - centre).
  function outlineInPrint(clean, scale, flipX, flipY, fillRot = 0) {
    const b = Q.geo.bounds(clean), cx = b.minX + b.w / 2, cy = b.minY + b.h / 2;
    const a = Q.geo.normAngle(fillRot || 0), q = Math.round(a / 90);
    let c, s;
    if (Math.abs(a - q * 90) <= EPS) [c, s] = QUARTER_COS_SIN[q % 4];
    else { const rad = (-a * Math.PI) / 180; c = Math.cos(rad); s = Math.sin(rad); }
    return clean.map(([px, py]) => {
      const sx = (px - cx) * flipX * scale, sy = (py - cy) * flipY * scale;
      return [c * sx - s * sy, s * sx + c * sy];
    });
  }

  function directionalRectRecipe(shape, wPrint, hPrint, seam) {
    const square = Math.abs(wPrint - hPrint) <= SAME_LENGTH;
    const exactW = wPrint + 2 * seam, exactH = hPrint + 2 * seam;
    const cutW = cutSize(wPrint, seam), cutH = cutSize(hPrint, seam);
    const finished = square ? [Math.max(wPrint, hPrint)] : [wPrint, hPrint];
    const diag = shape && shape.diagonalJoin === true;
    return {
      kind: 'rect', key: 'rect|dir|' + (diag ? 'diag|' : '') + cutW + '|' + cutH + '|' + finished.join('x'),
      shapeType: shape.type, name: square ? 'square' : 'rectangle', finished, measures: [],
      cutW, cutH, exactW, exactH, piecesPerCut: 1, odd: overCut(cutW, exactW) || overCut(cutH, exactH), chiral: false,
      directional: true,
      ...(diag ? { diagonalJoin: true } : {}),
    };
  }

  function directionalDrawnRectRecipe(shape, ptsInPrint, seam) {
    if (ptsInPrint.length !== 4) return null;
    const turns = ptsInPrint.map((_, i) => turnDegrees(ptsInPrint, i));
    const sides = ptsInPrint.map((p, i) => dist(p, ptsInPrint[(i + 1) % 4]));
    if (turns.some((t, i) => Math.sign(t) !== Math.sign(turns[0]) ||
      !withinAngleAndDrift(Math.abs(t), 90, Math.max(sides[(i + 3) % 4], sides[i])))) return null;
    if (Math.abs(sides[0] - sides[2]) > SAME_SIDE || Math.abs(sides[1] - sides[3]) > SAME_SIDE) return null;
    const edgeDeg = (Math.atan2(ptsInPrint[1][1] - ptsInPrint[0][1], ptsInPrint[1][0] - ptsInPrint[0][0]) * 180) / Math.PI;
    const qt = quarterTurn(edgeDeg);
    if (qt === null) return null;
    const horizontal = qt % 2 === 0;
    const wPrint = snapEighth(horizontal ? sides[0] : sides[1]);
    const hPrint = snapEighth(horizontal ? sides[1] : sides[0]);
    return directionalRectRecipe(shape, wPrint, hPrint, seam);
  }

  function printOutlineKey(ptsInPrint) {
    const b = Q.geo.bounds(ptsInPrint);
    const ccw = Q.geo.signedArea(ptsInPrint) > 0 ? ptsInPrint : ptsInPrint.slice().reverse();
    const items = ccw.map(([x, y]) => fixed(x - b.minX, 3) + ',' + fixed(y - b.minY, 3));
    let best = null;
    for (let i = 0; i < items.length; i++) {
      const s = items.slice(i).concat(items.slice(0, i)).join(';');
      if (best === null || s < best) best = s;
    }
    return best;
  }

  function directionalTemplateRecipe(shape, ptsInPrint, params, scale, seam, wire) {
    const b = Q.geo.bounds(ptsInPrint), patch = patchSize(ptsInPrint, seam, wire);
    const exactW = patch.w, exactH = patch.h;
    return {
      kind: 'template', key: 'tpl|dir|' + printOutlineKey(ptsInPrint), shapeType: shape.type, name: shape.name,
      finished: [snapEighth(b.w), snapEighth(b.h)],
      measures: templateMeasures(shape.type, params, scale),
      cutW: roundUp(exactW, EIGHTH_INCH), cutH: roundUp(exactH, EIGHTH_INCH), exactW, exactH, piecesPerCut: 1, odd: false,
      chiral: false, ownReversed: false, directional: true,
    };
  }

  function directionalRecipeFor(shape, piece, fabric, seam) {
    const clean = cleanOutline(shape.points);
    if (!clean) return null;
    const scale = Q.geo.pieceScale(piece), fx = flipSign(piece.flipX), fy = flipSign(piece.flipY);
    const fillRot = fillRotationFor(piece, fabric), qt = quarterTurn(fillRot);
    const params = Q.geo.shapeParams(shape.type, shape.params);
    if (shape.mitredBorder === true && shape.type === 'trapezoid' && params && qt !== null) {
      return directionalMitredBorderRecipe(shape, params, scale, qt, seam);
    }
    if (params && (shape.type === 'square' || shape.type === 'rectangle') && qt !== null) {
      const rawW = shape.type === 'square' ? params.size * scale : params.w * scale;
      const rawH = shape.type === 'square' ? params.size * scale : params.h * scale;
      const wPrint = snapEighth(qt % 2 === 1 ? rawH : rawW), hPrint = snapEighth(qt % 2 === 1 ? rawW : rawH);
      return directionalRectRecipe(shape, wPrint, hPrint, seam);
    }
    if (params && shape.type === 'parallelogram' && qt !== null && qt % 2 === 0) {
      const r = parallelogramRecipe(shape, params.w * scale, params.h * scale, params.slant * scale, seam);
      if (r) return { ...r, key: 'dir|' + r.key, chiral: true, directional: true };
    }
    const ptsInPrint = outlineInPrint(clean, scale, fx, fy, fillRot);
    return directionalDrawnRectRecipe(shape, ptsInPrint, seam) ||
      directionalTemplateRecipe(shape, ptsInPrint, params, scale, seam, templateWire(piece, shape, fabric));
  }

  // A piece's recipe, or null when its shape is gone or unreadable. Each shape and scale is worked out once, and
  // only when a piece of it is asked for; the call goes through Q.cutPlan so a test can count it.
  function recipeLookup(state, seam) {
    const shapes = new Map(state.shapes.map((s) => [s.id, s]));
    const recipes = new Map();
    const hasDirectional = state.fabrics.some((f) => f.directional === true);
    if (!hasDirectional) {
      return (piece) => {
        const shape = shapes.get(piece.shapeId);
        if (!shape) return null;
        const scale = Q.geo.pieceScale(piece), memo = piece.shapeId + '|' + scale;
        if (!recipes.has(memo)) recipes.set(memo, Q.cutPlan.recipeFor(shape, scale, seam));
        return recipes.get(memo);
      };
    }
    const fabrics = new Map(state.fabrics.map((f) => [f.id, f]));
    return (piece) => {
      const shape = shapes.get(piece.shapeId);
      if (!shape) return null;
      const scale = Q.geo.pieceScale(piece);
      const fabric = piece.fabricId !== null && piece.fabricId !== undefined ? fabrics.get(piece.fabricId) : null;
      if (!fabric || !fabric.directional) {
        const memo = piece.shapeId + '|' + scale;
        if (!recipes.has(memo)) recipes.set(memo, Q.cutPlan.recipeFor(shape, scale, seam));
        return recipes.get(memo);
      }
      const fillRot = Math.round(fillRotationFor(piece, fabric) * 100) / 100;
      const memo = 'dir|' + piece.shapeId + '|' + scale + '|' + fillRot + '|' + flipSign(piece.flipX) + '|' + flipSign(piece.flipY) + '|' + fabric.kind;
      if (!recipes.has(memo)) recipes.set(memo, directionalRecipeFor(shape, piece, fabric, seam));
      return recipes.get(memo);
    };
  }

  // Each fabric's place in the library, by id.
  const fabricOrderOf = (state) => new Map(state.fabrics.map((f, i) => [f.id, i]));
  // Fabric ids in library order, by their places (fabricOrderOf's).
  const inLibraryOrder = (fabricOrder, fabricIds) => fabricIds.slice().sort((a, b) => fabricOrder.get(a) - fabricOrder.get(b));

  // The guide's rows: { rows, missing }. sewing, a sewing choice (Q.cutPlan.sewingOf's, or part of one), is optional; absent
  // or cutting first, every piece is cut by its recipe. Sewing first, the pieces of the sets a way of sewing makes leave
  // their rows for rows of squares sewn first (sewnRows), and the result also carries sewn: { sets, stillCut }.
  function rows(state, settings, sewing) {
    const choice = sewingOf({ sewing });
    if (isCuttingFirst(choice)) {
      const cut = cutRows(state, settings, null);
      return { rows: sortedRows(state, cut.rows), missing: cut.missing };
    }
    const sewn = sewnRows(state, settings, choice);
    const cut = cutRows(state, settings, sewn.pieceIds);
    return { rows: sortedRows(state, [...cut.rows, ...sewn.rows]), missing: cut.missing, sewn: { sets: sewn.sets, stillCut: sewn.stillCut } };
  }

  // Each piece not in sewnPieceIds (a Set, or null for none) by its recipe: rows of one fabric, recipe key and hand,
  // counted times Make, and the pieces with no recipe.
  function cutRows(state, settings, sewnPieceIds) {
    const fabricOrder = fabricOrderOf(state);
    const recipeOf = recipeLookup(state, settings.seam);
    const groups = new Map(), plainHands = new Map(), missing = [];
    for (const piece of state.pieces) {
      if (sewnPieceIds && sewnPieceIds.has(piece.id)) continue;
      const recipe = recipeOf(piece);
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
    const leg = corners[0].short[0], along = unit(leg[1][0] - leg[0][0], leg[1][1] - leg[0][1]), across = [-along[1], along[0]];
    const inFrame = (p) => [dot(p, along), dot(p, across)];
    const basePoints = base.pts.map(inFrame), rightAngles = corners.map((t) => inFrame(t.corner));
    const box = Q.geo.bounds(basePoints.concat(rightAngles));
    const onX = (x) => Math.abs(x - box.minX) <= REACH || Math.abs(x - box.maxX) <= REACH;
    const onY = (y) => Math.abs(y - box.minY) <= REACH || Math.abs(y - box.maxY) <= REACH;
    const boxCorners = [[box.minX, box.minY], [box.maxX, box.minY], [box.maxX, box.maxY], [box.minX, box.maxY]];
    const area = Q.geo.polygonArea(base.pts) + corners.reduce((sum, t) => sum + dist(...t.short[0]) ** 2 / 2, 0);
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
      const pts = Q.geo.pieceWorldPoints(piece, shapes.get(piece.shapeId));
      if (recipe.kind === 'square-cut') triangles.push(placedTriangle(piece, recipe, pts, fabricId));
      else if (fabricId !== null) bases.push({ piece, fabricId, pts });
    }
    return { triangles, bases };
  }

  // What the passes share: the triangles they may sew (none to trim), halves and quarters, the ones already taken, and
  // the half-square triangles filed by their long edges' midpoints.
  function sewingSearch(triangles, fabricOrder) {
    const sewable = triangles.filter((t) => !t.recipe.trim);
    const taken = new Set();
    const isFree = (t) => !taken.has(t), freeWithFabric = (t) => isFree(t) && t.fabricId !== null;
    const halves = sewable.filter((t) => t.recipe.diagonal === 'once');
    const byLongEdge = pointFile();
    halves.forEach((t) => byLongEdge.add(midpoint(t.long), t));
    // A free half-square triangle with a fabric whose long edge is edge, and that fits accepts.
    const halfOn = (edge, fits) => byLongEdge.around(midpoint(edge)).find((o) => freeWithFabric(o) && sameEdge(o.long, edge) && fits(o));
    return {
      halves, quarters: sewable.filter((t) => t.recipe.diagonal === 'twice'), taken, isFree, freeWithFabric, halfOn,
      take: (list) => list.forEach((t) => taken.add(t)),
      inLibraryOrder: (fabricIds) => inLibraryOrder(fabricOrder, fabricIds),
      // halfOn's triangle, on the side of edge away from point.
      halfAcross: (edge, point, fits) => halfOn(edge, (o) => fits(o) && onOppositeSides(edge, o.corner, point)),
    };
  }

  const pieceIdsOf = (triangles) => triangles.map((t) => t.piece.id);

  // 1. Hourglass squares: four quarter-square triangles of one recipe key round one point, of two fabrics alternating
  // or of three with the opposite two alike.
  function hourglassSets(search) {
    const hourglasses = [], threeFabricHourglasses = [];
    const byCorner = pointFile();
    search.quarters.forEach((t) => byCorner.add(t.corner, t));
    for (const t of search.quarters) {
      if (!search.isFree(t)) continue;
      const four = byCorner.around(t.corner).filter((o) => search.isFree(o) && o.recipe.key === t.recipe.key && meets(o.corner, t.corner));
      const turn = four.length === ROUND_THE_TURN ? roundThePoint(four, t.corner) : null;
      const fabrics = turn && hourglassFabrics(turn.map((o) => o.fabricId));
      if (!fabrics) continue;
      const set = { pieceIds: pieceIdsOf(turn), finished: t.recipe.finished.slice() };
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
    for (const t of search.halves) {
      if (!search.freeWithFabric(t)) continue;
      const partner = search.halfAcross(t.long, t.corner, (o) => o !== t && o.recipe.key === t.recipe.key && o.fabricId !== t.fabricId);
      if (!partner) continue;
      const pair = search.inLibraryOrder([t.fabricId, partner.fabricId]).map((id) => (id === t.fabricId ? t : partner));
      sets.push({ pieceIds: pieceIdsOf(pair), fabricIds: pair.map((o) => o.fabricId), finished: t.recipe.finished.slice() });
      search.take(pair);
    }
    return sets;
  }

  // 3. Flying geese: a quarter-square triangle (the goose) whose short edges are the long edges of two half-square
  // triangles half its size, beyond it, both in one fabric that is not the goose's.
  function gooseSets(search) {
    const sets = [];
    for (const goose of search.quarters) {
      if (!search.freeWithFabric(goose)) continue;
      const w = goose.recipe.finished[0], h = w / 2;
      const sides = goose.short.map((edge) => search.halfAcross(edge, pointOff(goose, edge), (o) => Math.abs(o.recipe.finished[0] - h) <= SAME_LENGTH));
      if (!sides[0] || !sides[1] || sides[0] === sides[1]) continue;
      const sideFabricId = sides[0].fabricId;
      if (sides[1].fabricId !== sideFabricId || sideFabricId === goose.fabricId) continue;
      sets.push({ goose: goose.piece.id, sides: pieceIdsOf(sides), gooseFabricId: goose.fabricId, sideFabricId, finished: [w, h] });
      search.take([goose, ...sides]);
    }
    return sets;
  }

  // 4. Corners sewn on: a base with half-square triangles of one other fabric and one leg on its edges, outside it,
  // the whole a rectangle with their right angles at its corners.
  function cornerSets(search, bases) {
    const sets = [];
    for (const base of bases) {
      const inward = Math.sign(Q.geo.signedArea(base.pts));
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
    const search = sewingSearch(triangles, fabricOrder);
    const { hourglasses, threeFabricHourglasses } = hourglassSets(search);
    const triangleSquares = triangleSquareSets(search);
    const geese = gooseSets(search);
    const corners = cornerSets(search, bases);
    return { triangleSquares, hourglasses, threeFabricHourglasses, geese, corners, stillCut: stillCutOf(triangles, search.taken) };
  }

  // A shape's radius: the largest distance from its box's middle to a point of it. A piece turns about that middle, its
  // (x, y), so its points lie within its shape's radius times its scale of there, wherever the shape's points start.
  function shapeRadius(shape) {
    const b = Q.geo.shapeBounds(shape), middle = [b.w / 2, b.h / 2];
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
      const scale = Q.geo.pieceScale(p);
      if (!(largestScaleOf.get(p.shapeId) >= scale)) largestScaleOf.set(p.shapeId, scale);
      if (wanted.has(p.id)) boxes.push(Q.geo.bounds(Q.geo.pieceWorldPoints(p, shape)));
    }
    if (!boxes.length) return [];
    let r = 0;
    for (const [shapeId, scale] of largestScaleOf) r = Math.max(r, shapeRadius(shapes.get(shapeId)) * scale);
    const reach = 2 * (2 * r + REACH);
    const box = Q.geo.bounds(boxes.flatMap((b) => [[b.minX, b.minY], [b.maxX, b.maxY]]));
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
  const finishedPlusSeams = ({ finished, seam }) => squareOf(finished[0] + 2 * seam);
  const rectanglePlusSeams = ({ finished, seam }) => sidesOf(finished).map((side) => side + 2 * seam);
  // Halfway across the trimmed width: where an hourglass's seams cross, and where a goose's point lies.
  const halfTrimmedWidth = ({ finished, seam }) => (finished[0] + 2 * seam) / 2;
  // The side of the square cutting first cuts once on the diagonal for triangles whose short sides finish side, before
  // it is rounded: the square that makes two triangle squares, and a goose's side triangles' square.
  const onceCutSide = (side, seam) => side + SQUARE_CUTS.once.extra * seam;
  // The square cutting first cuts twice on the diagonal for triangles whose long side finishes finished[0]: the square
  // that makes two hourglass squares (two sewings take √2 seam allowances each), and a goose's square.
  const twiceCutSquare = ({ finished, seam }) => squareOf(finished[0] + SQUARE_CUTS.twice.extra * seam);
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
          squareOf(Math.SQRT2 * (finished[0] + 2 * seam) + 2 * seam) } },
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
          side: { of: 'side', count: 2, exact: ({ finished, seam }) => squareOf(finished[1] + 2 * seam) },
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
          corner: { of: 'corner', count: 'corners', onBases: true, exact: ({ leg, seam }) => squareOf(leg + 2 * seam), finished: ({ leg }) => [leg] },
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

  // A sewn part's recipe: a plain square or rectangle to Q.yardage, its key naming the kind, way, part, cut and finished
  // size, and for a part with something sewn on it, what is sewn on (so a base with other corners is another row).
  function sewnRecipe(tally, name) {
    const part = SEWN_WAYS[tally.set][tally.way].parts[name], { cutW, cutH } = tally.parts[name];
    const finished = part.finished ? part.finished(tally.cutArgs) : tally.finished, corners = part.corners ? part.corners(tally) : null;
    const sewnOn = corners ? [corners.count, corners.leg, corners.fabricId] : [];
    return {
      kind: 'rect', name: cutW === cutH ? 'square' : 'rectangle', key: ['sewn', tally.set, tally.way, name, cutW + 'x' + cutH, finished.join('x'), ...sewnOn].join('|'),
      cutW, cutH, piecesPerCut: 1, finished, odd: false,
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
    const rowsByKey = new Map();
    const sets = wholeQuiltGathered(state, settings, sewing).map((gathered) => {
      const tally = sewnTally(gathered, settings, sewing);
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
    return { rows, sets, stillCut: found.stillCut, pieceIds: new Set(sets.flatMap((tally) => tally.pieceIds)) };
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

  Q.cutPlan = {
    settings, settingFields: SETTING_FIELDS, settingDefaults, settingRanges: SETTING_RANGES, tolerance: EPS, eighthInch: EIGHTH_INCH, roundUp, isMultiple, snapEighth, cutSize, formatInches, formatTarget, formatEighths, formatYards, readNumber, onHandRules: ON_HAND_RULES, tickRules: TICK_RULES, cleanOutline,
    mitreExtra: MITRE_EXTRA, mitredBorderAllowance, fitsAcross, spanCount, perStrip, recipeFor, recipeLookup, outlineInPrint, fillRotationFor, overCut, oddMargin: ODD_MARGIN, flipSign, isFlipped, pieceHand, rows,
    templateWire, templateLines,
    sewnSets, sewnCut, sewnPieces, piecesOfSet,
    angleSlack: ANGLE_SLACK, maxAngleDrift: MAX_ANGLE_DRIFT, withinAngleAndDrift,
    bindingGrains: BINDING_GRAINS, bindingGrainOf,
    sewingRules: SEWING_RULES, sewingOf, isCuttingFirst, sewingOptions, sewingAlternatives,
  };
})((globalThis.Q = globalThis.Q || {}));
