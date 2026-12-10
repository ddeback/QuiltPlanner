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
  // Degrees an outline's angle may sit off a right angle or a ruler angle.
  const ANGLE_SLACK = 0.5;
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
  const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const unit = (x, y) => { const len = Math.hypot(x, y); return [x / len, y / len]; };
  const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1];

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
  function rectRecipe(shape, a, b, seam) {
    const big = Math.max(a, b), small = Math.min(a, b), square = big - small <= SAME_LENGTH;
    const exactW = big + 2 * seam, exactH = small + 2 * seam;
    const cutW = cutSize(big, seam), cutH = cutSize(small, seam);
    const finished = square ? [big] : [big, small];
    return {
      kind: 'rect', key: 'rect|' + cutW + '|' + cutH + '|' + finished.join('x'),
      shapeType: shape.type, name: square ? 'square' : 'rectangle', finished, measures: [],
      cutW, cutH, exactW, exactH, piecesPerCut: 1, odd: overCut(cutW, exactW) || overCut(cutH, exactH), chiral: false,
    };
  }

  // Four corners, each within 0.5° of a right angle, turning the same way, with opposite sides equal.
  function drawnRectRecipe(shape, pts, seam) {
    if (pts.length !== 4) return null;
    const turns = pts.map((_, i) => turnDegrees(pts, i));
    if (turns.some((t) => Math.abs(Math.abs(t) - 90) > ANGLE_SLACK || Math.sign(t) !== Math.sign(turns[0]))) return null;
    const sides = pts.map((p, i) => dist(p, pts[(i + 1) % 4]));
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
    if (!isAngle(angles[first], 30) || !isAngle(angles[second], 30)) return null;
    const sideA = dist(clean[wide], clean[first]), sideB = dist(clean[wide], clean[second]);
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
    if (Math.abs(dist(at(1), at(2)) - dist(at(3), at(0))) > SAME_SIDE || Math.abs(long - 2 * short) > 2 * SAME_SIDE) return null;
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
  // Where the cutting line passes each convex corner: the mitre point, or two points across a blunted tip.
  // Reflex corners lie inside the box grown by one seam, so they are skipped.
  function seamCorners(pts, seam) {
    const sgn = Math.sign(Q.geo.signedArea(pts)), out = [];
    pts.forEach((p, i) => {
      const [d1, d2] = edgesAt(pts, i), turn = cross(d1, d2);
      if (turn * sgn < 0 || (turn === 0 && dot(d1, d2) >= 0)) return;
      const n1 = [sgn * d1[1], -sgn * d1[0]], n2 = [sgn * d2[1], -sgn * d2[0]];
      const k = 1 + dot(n1, n2), sx = n1[0] + n2[0], sy = n1[1] + n2[1];
      if (k >= 0.03) {
        out.push([p[0] + (seam * sx) / k, p[1] + (seam * sy) / k]);
        return;
      }
      // A point sharper than about 14° would put the mitre far out; the quilter trims it blunt instead.
      const len = Math.hypot(sx, sy), t = len < 1e-12 ? d1 : [sx / len, sy / len], u = [-t[1], t[0]];
      out.push([p[0] + seam * (t[0] + u[0]), p[1] + seam * (t[1] + u[1])], [p[0] + seam * (t[0] - u[0]), p[1] + seam * (t[1] - u[1])]);
    });
    return out;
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
    return Q.geo.SHAPE_TYPES[type].params.map((prm) => [
      prm.label.toLowerCase(),
      prm.integer ? Math.max(3, Math.round(drawn[prm.key])) : snapEighth(drawn[prm.key] * scale),
      !!prm.integer,
    ]);
  }

  // pts: the clean outline, scaled.
  function templateRecipe(shape, pts, params, scale, seam) {
    const b = Q.geo.bounds(pts);
    const box = Q.geo.bounds(seamCorners(pts, seam).concat([[b.minX - seam, b.minY - seam], [b.maxX + seam, b.maxY + seam]]));
    const exactW = snapEighth(Math.max(box.w, box.h)), exactH = snapEighth(Math.min(box.w, box.h));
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

  // ---------------------------------------------------------------- recipes and rows
  function recipeFor(shape, scale, seam) {
    const clean = cleanOutline(shape.points);
    if (!clean) return null;
    const params = Q.geo.matchingParams(shape);
    const typed = params && TYPED_RECIPES[shape.type];
    const recipe = typed ? typed(shape, params, scale, seam) : null;
    if (recipe) return recipe;
    const pts = clean.map(([x, y]) => [x * scale, y * scale]);
    return drawnRectRecipe(shape, pts, seam) || halfDiamondRecipe(shape, clean, scale, seam) || halfHexagonRecipe(shape, clean, scale, seam) ||
      templateRecipe(shape, pts, params, scale, seam);
  }

  const flipOf = (v) => (isNumber(v) ? v : 1);
  const isFlipped = (piece) => flipOf(piece.flipX) * flipOf(piece.flipY) < 0;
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
  // only when a piece of it is asked for; the call goes through Q.cutPlan so a test can count it.
  function recipeLookup(state, seam) {
    const shapes = new Map(state.shapes.map((s) => [s.id, s]));
    const recipes = new Map();
    return (piece) => {
      const shape = shapes.get(piece.shapeId);
      if (!shape) return null;
      const scale = Q.geo.pieceScale(piece), memo = piece.shapeId + '|' + scale;
      if (!recipes.has(memo)) recipes.set(memo, Q.cutPlan.recipeFor(shape, scale, seam));
      return recipes.get(memo);
    };
  }

  function rows(state, settings) {
    const fabricOrder = new Map(state.fabrics.map((f, i) => [f.id, i]));
    const recipeOf = recipeLookup(state, settings.seam);
    const groups = new Map(), plainHands = new Map(), missing = [];
    for (const piece of state.pieces) {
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
        row = { fabricId, count: 0, pieceIds: [], hand, reversed, recipe: rowRecipe, flags: { template: rowRecipe.kind === 'template', odd: rowRecipe.odd } };
        groups.set(groupKey, row);
      }
      row.pieceIds.push(piece.id);
    }
    const list = [...groups.values()];
    for (const row of list) row.count = row.pieceIds.length * settings.copies;
    const order = (row) => (row.fabricId === null ? state.fabrics.length : fabricOrder.get(row.fabricId));
    const byKey = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
    list.sort((a, b) => order(a) - order(b) || b.recipe.cutW - a.recipe.cutW || b.recipe.cutH - a.recipe.cutH ||
      byKey(a.recipe.key, b.recipe.key) || a.reversed - b.reversed);
    return { rows: list, missing };
  }

  Q.cutPlan = {
    settings, settingFields: SETTING_FIELDS, settingDefaults, settingRanges: SETTING_RANGES, tolerance: EPS, eighthInch: EIGHTH_INCH, roundUp, isMultiple, snapEighth, cutSize, formatInches, formatEighths, formatYards, readNumber, onHandRules: ON_HAND_RULES, tickRules: TICK_RULES, cleanOutline,
    fitsAcross, spanCount, perStrip, recipeFor, recipeLookup, overCut, oddMargin: ODD_MARGIN, isFlipped, pieceHand, rows,
  };
})((window.Q = window.Q || {}));
