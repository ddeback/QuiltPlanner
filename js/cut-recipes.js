/* Rotary cuts and recipe selection for plain fabric and directional prints. */
(function (Q) {
  'use strict';

  const { dist } = Q.geo;
  const {
    EPS, EIGHTH_INCH, SAME_LENGTH, SAME_SIDE, ANGLE_SLACK,
    roundUp, snapEighth, cutSize, overCut, cleanOutline, turnDegrees, withinAngleAndDrift,
    flipSign, fillRotationFor,
  } = Q.cutMeasures;
  const { templateRecipe } = Q.cutTemplates;

  const rectangleKey = (kind, directional, diag, w, h, finished) =>
    kind + '|' + (directional ? 'dir|' : '') + (diag ? 'diag|' : '') + w + '|' + h + '|' + finished.join('x');

  // Plain fabric can turn so the longer side comes first. A print fixes the width and height.
  function rectRecipe(shape, a, b, seam, directional = false) {
    const w = directional ? a : Math.max(a, b), h = directional ? b : Math.min(a, b);
    const square = Math.abs(w - h) <= SAME_LENGTH;
    const exactW = w + 2 * seam, exactH = h + 2 * seam;
    // The caller has already chosen the finished dimensions. Never snap
    // them a second time when rounding raw fabric up to the ruler.
    const cutW = roundUp(exactW, EIGHTH_INCH), cutH = roundUp(exactH, EIGHTH_INCH);
    const finished = square ? [Math.max(w, h)] : [w, h];
    // A patch can need trimming even when triangles interrupt every measurable edge.
    // Keep the unfinished target with the recipe, in the order the patch is cut.
    const needsTrim = cutW > exactW + EPS || cutH > exactH + EPS;
    const diag = shape.diagonalJoin === true;
    return {
      kind: 'rect', key: rectangleKey('rect', directional, diag, cutW, cutH, finished),
      shapeType: shape.type, name: square ? 'square' : 'rectangle', finished, measures: [],
      cutW, cutH, exactW, exactH, piecesPerCut: 1, odd: overCut(cutW, exactW) || overCut(cutH, exactH), chiral: false,
      ...(needsTrim ? { trimTo: square ? [Math.max(exactW, exactH)] : [exactW, exactH] } : {}),
      ...(directional ? { directional: true } : {}),
      ...(diag ? { diagonalJoin: true } : {}),
    };
  }

  // Four corners, each within 0.5° and MAX_ANGLE_DRIFT physical skew of a right angle, turning the same way, with opposite sides equal.
  function drawnRectRecipe(shape, pts, seam, directional = false) {
    if (pts.length !== 4) return null;
    const turns = pts.map((_, i) => turnDegrees(pts, i));
    const sides = pts.map((p, i) => dist(p, pts[(i + 1) % 4]));
    if (turns.some((t, i) => Math.sign(t) !== Math.sign(turns[0]) ||
      !withinAngleAndDrift(Math.abs(t), 90, Math.max(sides[(i + 3) % 4], sides[i])))) return null;
    if (Math.abs(sides[0] - sides[2]) > SAME_SIDE || Math.abs(sides[1] - sides[3]) > SAME_SIDE) return null;
    if (!directional) return rectRecipe(shape, snapEighth(sides[0]), snapEighth(sides[1]), seam);
    // A drawn rectangle on a print can use a straight cut only along a print axis.
    const edgeDeg = (Math.atan2(pts[1][1] - pts[0][1], pts[1][0] - pts[0][0]) * 180) / Math.PI;
    const qt = quarterTurn(edgeDeg);
    if (qt === null) return null;
    const horizontal = qt % 2 === 0;
    const wPrint = snapEighth(horizontal ? sides[0] : sides[1]);
    const hPrint = snapEighth(horizontal ? sides[1] : sides[0]);
    return rectRecipe(shape, wPrint, hPrint, seam, true);
  }

  // ---------------------------------------------------------------- angled strips
  // A strip is cut cutH high; each slice starts lead along the strip and the next one advance further on.
  // Snapping to a ruler angle must keep the far end of the scaled edge within tolerance.
  // On a strip recipe angle is the ruler line of the cut, spacing the second ruler measure (a slice width, or the half
  // hexagon's long side), finished the sizes the row prints.
  const RULER_ANGLES = [30, 45, 60];
  const DEG = Math.PI / 180;
  const rulerAngle = (deg, span) => RULER_ANGLES.find((a) => withinAngleAndDrift(deg, a, span));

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
    const side = Math.hypot(w, h) / 2;
    const angle = rulerAngle(2 * Math.atan(Math.min(w, h) / Math.max(w, h)) / DEG, side * scale);
    return angle ? sideDiamondRecipe(shape, Q.geo.round(side) * scale, angle, seam) : null;
  }

  // w, h and slant: scaled, not yet snapped. The angle and the rhombus test use them as they are,
  // since snapping first would turn a true rhombus such as 2.1213 / 1.5 / 1.5 into a lopsided one.
  function parallelogramRecipe(shape, rawW, rawH, rawSlant, seam) {
    const slopedSide = Math.hypot(rawH, rawSlant);
    const angle = rulerAngle(Math.atan2(rawH, rawSlant) / DEG, slopedSide);
    if (!angle) return null;
    const rhombus = Math.abs(rawW - slopedSide) <= SAME_SIDE;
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
  const scaledSide = (side, scale) => snapEighth(Q.geo.round(side) * scale);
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

  function typedRectangle(shape, params, scale, seam, fixed, printTurn = null) {
    const side = (length) => fixed ? length * scale : snapEighth(length * scale);
    const w = side(params.size ?? params.w), h = side(params.size ?? params.h);
    const turn = printTurn !== null && printTurn % 2 === 1;
    return rectRecipe(shape, turn ? h : w, turn ? w : h, seam, printTurn !== null);
  }

  // Shape types with a cut of their own, from the params the shape is drawn with. Null falls through to the outline.
  const TYPED_RECIPES = {
    square: typedRectangle,
    rectangle: typedRectangle,
    ...Q.cutTriangles.typedRecipes,
    equilateral: (shape, p, scale, seam) => equilateralRecipe(shape, snapEighth(p.size * scale), seam),
    diamond: (shape, p, scale, seam) => diamondRecipe(shape, p.w, p.h, scale, seam),
    angleDiamond: (shape, p, scale, seam) => sideDiamondRecipe(shape, p.side * scale, p.angle, seam),
    parallelogram: (shape, p, scale, seam) => parallelogramRecipe(shape, p.w * scale, p.h * scale, p.slant * scale, seam),
  };

  // ---------------------------------------------------------------- 45° mitred border strips
  // Rotary cutting allowance for 45° mitred border strips: inner + 2·borderWidth + 3″ (or 2(1 + √2)·seam when wider),
  // matching the border dialog's +3″ rule while leaving generic library trapezoids on templates.
  const MITRE_EXTRA = 3;

  function mitredBorderAllowance(seam) {
    return Math.max(MITRE_EXTRA, 2 * (1 + Math.SQRT2) * seam);
  }

  function mitredBorderRecipe(shape, params, scale, seam, printTurn = null) {
    const directional = printTurn !== null, vertical = directional && printTurn % 2 === 1;
    const inner = snapEighth(params.top * scale), outer = snapEighth(params.bottom * scale), width = snapEighth(params.h * scale);
    const length = outer + mitredBorderAllowance(seam), height = width + 2 * seam;
    const cutLength = roundUp(length, EIGHTH_INCH), cutHeight = cutSize(width, seam);
    const [exactW, exactH] = vertical ? [height, length] : [length, height];
    const [cutW, cutH] = vertical ? [cutHeight, cutLength] : [cutLength, cutHeight];
    const finished = vertical ? [width, outer] : [outer, width];
    const diag = shape.diagonalJoin === true;
    return {
      kind: 'rect', key: rectangleKey('mitre', directional, diag, cutW, cutH, finished),
      shapeType: shape.type, name: 'mitred border strip', mitredBorder: true, innerLength: inner,
      finished, measures: [], cutW, cutH, exactW, exactH, piecesPerCut: 1,
      odd: overCut(cutW, exactW) || overCut(cutH, exactH), chiral: false,
      ...(diag ? { diagonalJoin: true } : {}),
      ...(directional ? { directional: true } : {}),
    };
  }

  function recipeFor(shape, scale, seam, fixed = false) {
    const clean = cleanOutline(shape.points);
    if (!clean) return null;
    // A typed shape's outline is always the one its sizes build (format 2 builds it from them, §7.2), so they are its
    // measures; a drawn shape has none.
    const params = Q.geo.shapeParams(shape.type, shape.params);
    if (shape.mitredBorder === true && shape.type === 'trapezoid' && params) return mitredBorderRecipe(shape, params, scale, seam);
    const typed = params && TYPED_RECIPES[shape.type];
    const recipe = typed ? typed(shape, params, scale, seam, fixed) : null;
    if (recipe) return recipe;
    const pts = clean.map(([x, y]) => [x * scale, y * scale]);
    return drawnRectRecipe(shape, pts, seam) || halfDiamondRecipe(shape, clean, scale, seam) || halfHexagonRecipe(shape, clean, scale, seam) ||
      templateRecipe(shape, pts, params, scale, seam);
  }

  // ---------------------------------------------------------------- directional recipes
  const QUARTER_COS_SIN = [[1, 0], [0, -1], [-1, 0], [0, 1]];

  // Which quarter turn (0, 1, 2, 3) deg sits within ANGLE_SLACK of (handling 360° wraparound), else null.
  function quarterTurn(deg) {
    const a = Q.geo.normAngle(deg), q = Math.round(a / 90);
    return Math.abs(a - q * 90) <= ANGLE_SLACK ? q % 4 : null;
  }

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

  function directionalRecipeFor(shape, piece, fabric, seam, fixed = false) {
    const clean = cleanOutline(shape.points);
    if (!clean) return null;
    const scale = Q.geo.pieceScale(piece), fx = flipSign(piece.flipX), fy = flipSign(piece.flipY);
    const fillRot = fillRotationFor(piece, fabric), qt = quarterTurn(fillRot);
    const params = Q.geo.shapeParams(shape.type, shape.params);
    if (shape.mitredBorder === true && shape.type === 'trapezoid' && params && qt !== null) {
      return mitredBorderRecipe(shape, params, scale, seam, qt);
    }
    if (params && (shape.type === 'square' || shape.type === 'rectangle') && qt !== null) {
      return typedRectangle(shape, params, scale, seam, fixed, qt);
    }
    if (params && shape.type === 'parallelogram' && qt !== null && qt % 2 === 0) {
      const r = TYPED_RECIPES.parallelogram(shape, params, scale, seam);
      if (r) return { ...r, key: 'dir|' + r.key, chiral: true, directional: true };
    }
    const ptsInPrint = outlineInPrint(clean, scale, fx, fy, fillRot);
    return drawnRectRecipe(shape, ptsInPrint, seam, true) ||
      templateRecipe(shape, ptsInPrint, params, scale, seam, { piece, fabric });
  }

  Q.cutRecipes = { recipeFor, directionalRecipeFor, outlineInPrint, MITRE_EXTRA, mitredBorderAllowance };
})((globalThis.Q = globalThis.Q || {}));
