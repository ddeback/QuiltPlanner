/* Rotary cuts and recipe selection for plain fabric and directional prints. */

import { cutMeasures } from './cut-measures.js';
import { cutTemplates } from './cut-templates.js';
import { cutTriangles } from './cut-triangles.js';
import { geo } from './geometry.js';
import { measurements } from './measurements.js';

const { dist } = geo;
const {
  EPS, EIGHTH_INCH, SAME_LENGTH, SAME_SIDE, ANGLE_SLACK,
  roundUp, overCut, cleanOutline, turnDegrees, withinAngleAndDrift,
  flipSign, isFlipped, fillRotationFor,
} = cutMeasures;
const { templateRecipe } = cutTemplates;

const rectangleKey = (kind, directional, diag, w, h, finished) =>
  kind + '|' + (directional ? 'dir|' : '') + (diag ? 'diag|' : '') + w + '|' + h + '|' + measurements.dimensionKey(finished);

// Plain fabric can turn so the longer side comes first. A print fixes the width and height.
function rectRecipe(shape, a, b, seam, directional = false) {
  const w = directional ? a : Math.max(a, b), h = directional ? b : Math.min(a, b);
  const { square, ...measured } = measurements.rectangle(w, h, seam);
  const { cutW, cutH, exactW, exactH } = measured;
  const finished = square ? [w] : [w, h];
  const diag = shape.diagonalJoin === true;
  return {
    kind: 'rect', key: rectangleKey('rect', directional, diag, cutW, cutH, finished),
    shapeType: shape.type, name: square ? 'square' : 'rectangle', finished, measures: [],
    ...measured, piecesPerCut: 1, odd: overCut(cutW, exactW) || overCut(cutH, exactH), chiral: false,
    ...(directional ? { directional: true } : {}),
    ...(diag ? { diagonalJoin: true } : {}),
  };
}

const edgeDegrees = ([a, b]) => Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;

// The same retained edge sets both placement precision and the ruler
// direction, regardless of the shape name or any repeated starting corner.
function prepareOutline(shape, scale) {
  const clean = cleanOutline(geo.designShape(shape).points, scale);
  return { clean, angle: clean?.length === 4 ? edgeDegrees(clean) : 0 };
}

function tiltedEdge(angle, piece = {}) {
  // Modulo a quarter turn, either single flip negates the local angle.
  const world = (piece.rotation || 0) + (isFlipped(piece) ? -angle : angle);
  return Math.abs(world - Math.round(world / 90) * 90) > EPS;
}

// Four corners, each within 0.5° and MAX_ANGLE_DRIFT physical skew of a right angle, turning the same way, with opposite sides equal.
function drawnRectRecipe(shape, pts, seam, fixed, directional = false) {
  if (pts.length !== 4) return null;
  const turns = pts.map((_, i) => turnDegrees(pts, i));
  const sides = pts.map((p, i) => dist(p, pts[(i + 1) % 4]));
  if (turns.some((t, i) => Math.sign(t) !== Math.sign(turns[0]) ||
    !withinAngleAndDrift(Math.abs(t), 90, Math.max(sides[(i + 3) % 4], sides[i])))) return null;
  if (Math.abs(sides[0] - sides[2]) > SAME_SIDE || Math.abs(sides[1] - sides[3]) > SAME_SIDE) return null;
  const dimensions = { w: sides[0], h: sides[1] }; // Already at placed size.
  if (!directional) return rectangleFromSides(shape, dimensions, 1, seam, fixed);
  // A drawn rectangle on a print can use a straight cut only along a print axis.
  const qt = quarterTurn(edgeDegrees(pts));
  return qt === null ? null : rectangleFromSides(shape, dimensions, 1, seam, fixed, qt);
}

// ---------------------------------------------------------------- angled strips
// A strip is cut cutH high; each slice starts lead along the strip and the next one advance further on.
// Snapping to a ruler angle must keep the far end of the scaled edge within tolerance.
// On a strip recipe angle is the ruler line of the cut, spacing the second ruler measure (a slice width, or the half
// hexagon's long side), finished the sizes the row prints.
const RULER_ANGLES = [30, 45, 60];
const DEG = Math.PI / 180;
const rulerAngle = (deg, span) => RULER_ANGLES.find((a) => withinAngleAndDrift(deg, a, span));

// Buy stock at cutH. The first cut crosses the strip after any trim.
// Parallel cuts advance by the perpendicular slice width projected onto
// the strip. Alternating cuts meet at a tip (triangles), or leave the
// short edge of a half hexagon between them.
function stripRecipe(shape, cut) {
  const { cutH, exactH, angle } = cut;
  const trim = cutH > exactH + EPS;
  const height = trim ? exactH : cutH;
  const spacing = cut.singleWidth ? height : cut.spacing;
  const exactSpacing = cut.singleWidth ? exactH : spacing;
  const lead = height / Math.tan(angle * DEG);
  const advance = cut.alternates ? (cut.singleWidth ? lead : spacing - lead) : spacing / Math.sin(angle * DEG);
  const cutW = lead + advance;
  // Key the actual ruler operations. Quantization belongs only in this key,
  // never in the geometry used for stock, capacity or the gauge.
  const dimensions = measurements.dimensionKey([cutH, height, spacing, ...cut.finished]);
  const key = ['strip', cut.name, angle, trim ? 'trim' : 'whole', dimensions].join('|');
  return {
    kind: 'strip', key, shapeType: shape.type, name: cut.name, finished: cut.finished, measures: [],
    cutW, cutH, exactW: cutW, exactH, piecesPerCut: 1,
    ...(height < cutH && { trimStrip: height }),
    ...(cut.onGrain && { onGrain: cut.onGrain }),
    odd: !cut.extraOnLongEdge && overCut(cutH, exactH),
    lead, advance, spacing, exactSpacing, angle, chiral: cut.chiral, alternates: !!cut.alternates,
  };
}

// Triangles alternate point up and point down along the strip.
function equilateralRecipe(shape, a, seam) {
  const exactH = (a * Math.sqrt(3)) / 2 + 3 * seam, cutH = roundUp(exactH, EIGHTH_INCH);
  return stripRecipe(shape, {
    name: 'triangle', finished: [a], angle: 60, singleWidth: true, onGrain: 'any',
    cutH, exactH, chiral: false, alternates: true,
  });
}

// side: scaled, not yet read to the ruler; angle: one of the ruler's. All three rhombus representations share this cut.
function sideDiamondRecipe(shape, side, angle, seam) {
  const L = side, sin = Math.sin(angle * DEG), exactH = measurements.unfinished(L * sin, seam), cutH = roundUp(exactH, EIGHTH_INCH);
  return stripRecipe(shape, {
    name: 'diamond', finished: [L], angle, singleWidth: true,
    cutH, exactH, chiral: false,
  });
}

// w and h: the diagonals as the shape stores them, not yet scaled. Equal diagonals once scaled make a square on point.
// Infer the actual side in placed inches. Pre-scaling ruler rounding can lose a whole stock increment.
function diamondRecipe(shape, { w, h }, scale, seam, fixed) {
  const scaledW = w * scale, scaledH = h * scale;
  if (Math.abs(scaledW - scaledH) <= SAME_LENGTH) {
    return rectangleFromSides(shape, { size: Math.hypot(w, h) / 2 }, scale, seam, fixed);
  }
  const side = Math.hypot(scaledW, scaledH) / 2;
  const angle = rulerAngle(2 * Math.atan(Math.min(w, h) / Math.max(w, h)) / DEG, side);
  return angle ? sideDiamondRecipe(shape, side, angle, seam) : null;
}

// w, h and slant: scaled, not yet snapped. The angle and the rhombus test use them as they are,
// since snapping first would turn a true rhombus such as 2.1213 / 1.5 / 1.5 into a lopsided one.
function parallelogramRecipe(shape, rawW, rawH, rawSlant, seam) {
  const slopedSide = Math.hypot(rawH, rawSlant);
  const angle = rulerAngle(Math.atan2(rawH, rawSlant) / DEG, slopedSide);
  if (!angle) return null;
  if (Math.abs(rawW - slopedSide) <= SAME_SIDE) return sideDiamondRecipe(shape, rawW, angle, seam);
  // Stock is bought in eighths. The perpendicular slice and pressed
  // height must give the original base and rise after sewing.
  const exactH = measurements.unfinished(rawH, seam), cutH = measurements.stockSide(exactH);
  const spacing = measurements.unfinished(rawW * Math.sin(angle * DEG), seam);
  const finished = [rawW, rawH];
  return stripRecipe(shape, {
    name: 'parallelogram', finished, angle, cutH, exactH, spacing, chiral: true,
  });
}

// ---------------------------------------------------------------- half diamonds and half hexagons, by outline
// Read both typed and drawn outlines in placed inches. A ruler tolerance
// applies to the finished patch, independent of how its vertices were stored.
const isAngle = (deg, want) => Math.abs(deg - want) <= ANGLE_SLACK;

// The inside angle at each corner, or null when the corners do not all turn the same way.
function insideAngles(pts) {
  const turns = pts.map((_, i) => turnDegrees(pts, i));
  return turns.every((t) => Math.sign(t) === Math.sign(turns[0])) ? turns.map((t) => 180 - Math.abs(t)) : null;
}

// Three corners: two of 30° and one wide corner with equal sides; the side is the equal sides' mean.
// Cut from a strip with alternating 30° cuts; trim excess from the long edge before slicing.
function halfDiamondRecipe(shape, pts, seam) {
  const angles = pts.length === 3 ? insideAngles(pts) : null;
  if (!angles) return null;
  const wide = angles.indexOf(Math.max(...angles)), [first, second] = [0, 1, 2].filter((i) => i !== wide);
  const sideA = dist(pts[wide], pts[first]), sideB = dist(pts[wide], pts[second]);
  if (!withinAngleAndDrift(angles[first], 30, sideA) || !withinAngleAndDrift(angles[second], 30, sideB)) return null;
  if (Math.abs(sideA - sideB) > SAME_SIDE) return null;
  // Only an approximate drawing needs its inferred side read to four places.
  // Never round the local vertices or an exact side before sizing stock.
  const mean = (sideA + sideB) / 2;
  const exact = measurements.sameSide(angles[first], 30) && measurements.sameSide(angles[second], 30);
  const a = exact ? measurements.calculated(mean) : geo.round(mean);
  const exactH = a / 2 + seam * (1 + 2 / Math.sqrt(3)), cutH = roundUp(exactH, EIGHTH_INCH);
  return stripRecipe(shape, {
    name: 'half diamond', finished: [a], angle: 30, singleWidth: true, onGrain: 'long',
    cutH, exactH, chiral: false, alternates: true, extraOnLongEdge: true,
  });
}

// Four corners: two neighbours of 60° and two of 120°; the slanted sides equal and the side between the 60° corners
// twice the side between the 120° corners. The side is the short parallel one.
function halfHexagonRecipe(shape, pts, seam) {
  const angles = pts.length === 4 ? insideAngles(pts) : null;
  if (!angles) return null;
  const first = [0, 1, 2, 3].find((i) => [60, 60, 120, 120].every((want, n) => isAngle(angles[(i + n) % 4], want)));
  if (first === undefined) return null;
  const at = (n) => pts[(first + n) % 4], long = dist(at(0), at(1)), short = dist(at(2), at(3));
  const slantA = dist(at(1), at(2)), slantB = dist(at(3), at(0)), maxSlant = Math.max(slantA, slantB);
  if (![60, 60, 120, 120].every((want, n) => withinAngleAndDrift(angles[(first + n) % 4], want, maxSlant))) return null;
  if (Math.abs(slantA - slantB) > SAME_SIDE || Math.abs(long - 2 * short) > 2 * SAME_SIDE) return null;
  // Offsetting the two 60° corners extends the base by seam·√3 per end.
  // Rounding either the working height or the base shortens the opposite flat.
  const a = measurements.calculated(short);
  const exactH = measurements.unfinished(a * Math.sqrt(3) / 2, seam);
  const spacing = 2 * a + 2 * seam * Math.sqrt(3);
  return stripRecipe(shape, {
    name: 'half hexagon', finished: [a, 2 * a], angle: 60,
    cutH: measurements.stockSide(exactH), exactH, spacing, chiral: false, alternates: true,
  });
}

function rectangleFromSides(shape, params, scale, seam, fixed, printTurn = null) {
  const side = (length) => measurements.scaledSide(length, scale, fixed);
  const w = side(params.size ?? params.w), h = side(params.size ?? params.h);
  const turn = printTurn !== null && printTurn % 2 === 1;
  return rectRecipe(shape, turn ? h : w, turn ? w : h, seam, printTurn !== null);
}

// Shape types with a cut of their own, from the params the shape is drawn with. Null falls through to the outline.
const TYPED_RECIPES = {
  square: rectangleFromSides,
  rectangle: rectangleFromSides,
  ...cutTriangles.typedRecipes,
  equilateral: (shape, p, scale, seam) => equilateralRecipe(shape, p.size * scale, seam),
  diamond: diamondRecipe,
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
  const inner = params.top * scale, outer = params.bottom * scale, width = params.h * scale;
  const length = outer + mitredBorderAllowance(seam), height = measurements.unfinished(width, seam);
  const stock = measurements.mitredStrip(length, height, vertical);
  const { cutW, cutH } = stock;
  const finished = vertical ? [width, outer] : [outer, width];
  const diag = shape.diagonalJoin === true;
  return {
    kind: 'rect', key: rectangleKey('mitre', directional, diag, cutW, cutH, finished),
    shapeType: shape.type, name: 'mitred border strip', mitredBorder: true, innerLength: inner,
    finished, measures: [], ...stock, piecesPerCut: 1,
    odd: overCut(vertical ? cutW : cutH, height), chiral: false,
    ...(diag ? { diagonalJoin: true } : {}),
    ...(directional ? { directional: true } : {}),
  };
}

function recipeFor(shape, scale, seam, fixed = false, outline = prepareOutline(shape, scale), tilted = tiltedEdge(outline.angle)) {
  const { clean } = outline;
  if (!clean) return null;
  // A typed shape's outline is always the one its sizes build (Format 3 builds it from them, §7.2), so they are its
  // measures; a drawn shape has none.
  const params = geo.shapeParams(shape.type, shape.params);
  if (shape.mitredBorder === true && shape.type === 'trapezoid' && params) return mitredBorderRecipe(shape, params, scale, seam);
  const typed = params && TYPED_RECIPES[shape.type];
  // Tilted rectangles need exact dimensions however they were authored.
  // Triangle parents have a separate policy for trimming after sewing.
  const exactRectangle = fixed || tilted;
  const squarePath = typed === rectangleFromSides || typed === diamondRecipe;
  const recipe = typed ? typed(shape, params, scale, seam, squarePath ? exactRectangle : fixed) : null;
  if (recipe) return recipe;
  const pts = clean.map(([x, y]) => [x * scale, y * scale]);
  return drawnRectRecipe(shape, pts, seam, exactRectangle) || halfDiamondRecipe(shape, pts, seam) || halfHexagonRecipe(shape, pts, seam) ||
    templateRecipe(shape, pts, params, scale, seam);
}

// ---------------------------------------------------------------- directional recipes
const QUARTER_COS_SIN = [[1, 0], [0, -1], [-1, 0], [0, 1]];

// The print is placed at this exact angle in assembly. Ruler forgiveness
// for recognizing a shape cannot also rotate a directional print.
function quarterTurn(deg) {
  const a = geo.normAngle(deg), q = Math.round(a / 90);
  return a === q * 90 ? q % 4 : null;
}

// Piece outline transformed into print space (fabric right-side up: +X across WOF, +Y down the bolt).
// Inverse of the linear part of geo.fabricMatrix: R(-fillRot) · S(flipX · scale, flipY · scale) · (p - centre).
function outlineInPrint(clean, scale, flipX, flipY, fillRot = 0) {
  const b = geo.bounds(clean), cx = b.minX + b.w / 2, cy = b.minY + b.h / 2;
  const a = geo.normAngle(fillRot || 0), q = quarterTurn(a);
  let c, s;
  if (q !== null) [c, s] = QUARTER_COS_SIN[q];
  else { const rad = (-a * Math.PI) / 180; c = Math.cos(rad); s = Math.sin(rad); }
  return clean.map(([px, py]) => {
    const sx = (px - cx) * flipX * scale, sy = (py - cy) * flipY * scale;
    return [c * sx - s * sy, s * sx + c * sy];
  });
}

function directionalRecipeFor(shape, piece, fabric, seam, fixed, { clean }) {
  const scale = geo.pieceScale(piece), fx = flipSign(piece.flipX), fy = flipSign(piece.flipY);
  if (!clean) return null;
  const fillRot = fillRotationFor(piece, fabric), qt = quarterTurn(fillRot);
  const params = geo.shapeParams(shape.type, shape.params);
  if (shape.mitredBorder === true && shape.type === 'trapezoid' && params && qt !== null) {
    return mitredBorderRecipe(shape, params, scale, seam, qt);
  }
  if (params && (shape.type === 'square' || shape.type === 'rectangle') && qt !== null) {
    return rectangleFromSides(shape, params, scale, seam, fixed, qt);
  }
  if (params && shape.type === 'parallelogram' && qt !== null && qt % 2 === 0) {
    const r = TYPED_RECIPES.parallelogram(shape, params, scale, seam);
    if (r) return { ...r, key: 'dir|' + r.key, chiral: true, directional: true };
  }
  const ptsInPrint = outlineInPrint(clean, scale, fx, fy, fillRot);
  return drawnRectRecipe(shape, ptsInPrint, seam, fixed, true) ||
    templateRecipe(shape, ptsInPrint, params, scale, seam, { piece, fabric });
}

export const cutRecipes = { prepareOutline, tiltedEdge, recipeFor, directionalRecipeFor, outlineInPrint, MITRE_EXTRA, mitredBorderAllowance };
