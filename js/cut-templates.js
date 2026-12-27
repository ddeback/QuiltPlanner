/* Template cutting lines, patch allowances and keys for grouping mirrored or direction-sensitive cuts. */

import { cutMeasures } from './cut-measures.js';
import { geo, M } from './geometry.js';
import { measurements } from './measurements.js';

const { dist } = geo;
const {
  SAME_SIDE, ANGLE_SLACK, snapEighth, turnDegrees, flipSign, isFlipped, fillRotationFor,
} = cutMeasures;

// A template's exact arcs, in the same frame as its polygon. Passing a directional
// fabric puts the print upright. Otherwise the template can turn with the patch.
function templateWire(piece, shape, fabric = null) {
  const wire = geo.shapeBulgeWire(shape);
  if (!wire) return null;
  const scale = geo.pieceScale(piece);
  if (!fabric) return geo.transformBulgeWire(wire, M.scale(isFlipped(piece) ? -scale : scale, scale));
  const b = geo.shapeBounds(shape), cx = b.minX + b.w / 2, cy = b.minY + b.h / 2;
  const matrix = M.chain(M.rotate(-fillRotationFor(piece, fabric)),
    M.scale(flipSign(piece.flipX) * scale, flipSign(piece.flipY) * scale), M.translate(-cx, -cy));
  return geo.transformBulgeWire(wire, matrix);
}

// Sizing and printing must use the same cutting line. Keep the polygon as a
// fallback for a curve whose offset cannot be constructed and for overlap checks.
function templateLines(outline, seam, sewWire) {
  const cutting = geo.offsetOutline(outline, seam);
  const cutBulge = sewWire && cutting ? geo.offsetBulgeWire(sewWire, seam) : null;
  const box = cutBulge ? geo.bulgeWireBounds(cutBulge.wire) : geo.bounds(cutting ? cutting.points : outline);
  return { cutting, cutBulge, box };
}

function patchSize(pts, seam, wire) {
  const { cutting, box } = templateLines(pts, seam, wire);
  // Where the seam overlaps itself, allow for the furthest a mitred point can reach.
  const grown = cutting ? 0 : 2 * geo.OFFSET_MITRE_LIMIT * seam;
  // The full-size cutting line must fit the stock. Round up only when choosing the blank.
  return { w: box.w + grown, h: box.h + grown };
}

// Each vertex as [length of the edge leaving it, turn there in degrees], walked anticlockwise.
function outlineWalk(pts) {
  const ccw = geo.signedArea(pts) > 0 ? pts : pts.slice().reverse();
  return ccw.map((p, i) => [dist(p, ccw[(i + 1) % ccw.length]), turnDegrees(ccw, i)]);
}

// The drawing key must distinguish sewing lines even when two templates
// share a rounded blank. Reuse the same arithmetic precision as straight cuts.
const coordinate = cutMeasures.keySide;

// Changing which vertex comes first cannot change the cut.
function smallestRotation(items) {
  let best = null;
  for (let i = 0; i < items.length; i++) {
    const s = items.slice(i).concat(items.slice(0, i)).join(';');
    if (best === null || s < best) best = s;
  }
  return best;
}

function sameWalkRotated(a, b, lengthSlack = SAME_SIDE, turnSlack = ANGLE_SLACK) {
  if (a.length !== b.length) return false;
  const n = a.length;
  for (let r = 0; r < n; r++) {
    let ok = true;
    for (let i = 0; i < n && ok; i++) {
      const x = a[i], y = b[(i + r) % n];
      ok = Math.abs(x[0] - y[0]) <= lengthSlack && Math.abs(x[1] - y[1]) <= turnSlack;
    }
    if (ok) return true;
  }
  return false;
}

// Only arithmetic noise from turning or reflecting an identical outline
// is allowed here. The ruler tolerances used to recognise shapes are too wide.
function sameDrawing(a, b) {
  const walk = outlineWalk(a);
  const matches = pts => sameWalkRotated(walk, outlineWalk(pts), 1e-9, 1e-9);
  return matches(b) || matches(b.map(([x, y]) => [-x, y]));
}

// Group by the actual blank on either side of a ruler mark. Including
// stock even on a lone drawing also makes its progress key independent
// of whether another size happens to appear in the same guide.
function withStock(recipe, shape, scale, drawings) {
  const stock = recipe.cutW + 'x' + recipe.cutH;
  const key = recipe.key + '|stock|' + stock;
  if (recipe.directional) return { ...recipe, key };

  // A free template may turn or flip. Two congruent outlines can have
  // different bounding boxes when drawn in different frames. Only do
  // the precise comparison if the rounded outline matches across sizes.
  const options = drawings.get(recipe.key) || [];
  const points = () => cutMeasures.cleanOutline(shape.points).map(([x, y]) => [x * scale, y * scale]);
  const match = options.find(other => other.stock !== stock && sameDrawing(points(), other.points()));
  if (match) return { ...recipe, key: match.key };
  options.push({ key, stock, points });
  drawings.set(recipe.key, options);
  return { ...recipe, key };
}

// Some builds clamp a param; the template shows the value the shape is really drawn with.
const DRAWN_PARAMS = {
  drunkardsPath: (p) => ({ ...p, r: Math.min(p.r, p.size) }),
};

function templateMeasures(type, params, scale) {
  if (!params) return [];
  const drawn = DRAWN_PARAMS[type] ? DRAWN_PARAMS[type](params) : params;
  return geo.SHAPE_TYPES[type].params.map((prm) => {
    if (prm.unit === 'deg') return [prm.label.toLowerCase(), drawn[prm.key], false, 'deg'];
    return [
      prm.label.toLowerCase(),
      prm.integer ? Math.max(3, Math.round(drawn[prm.key])) : snapEighth(drawn[prm.key] * scale),
      !!prm.integer,
    ];
  });
}

// A free template can turn over, with the plain and reversed hands counted separately.
function outlineKey(pts) {
  const keyOf = (walk) => smallestRotation(walk.map(([len, turn]) => coordinate(len) + ',' + coordinate(turn)));
  const walk = outlineWalk(pts), mirrorWalk = outlineWalk(pts.map(([x, y]) => [-x, y]));
  const S = keyOf(walk), Sm = keyOf(mirrorWalk);
  const chiral = !sameWalkRotated(walk, mirrorWalk);
  return { key: 'tpl|' + (S < Sm ? S : Sm), chiral, ownReversed: chiral && S > Sm };
}

// A print fixes both axes, so the actual vertex positions distinguish the cuts.
function printOutlineKey(pts, box) {
  const ccw = geo.signedArea(pts) > 0 ? pts : pts.slice().reverse();
  const items = ccw.map(([x, y]) => coordinate(x - box.minX) + ',' + coordinate(y - box.minY));
  return { key: 'tpl|dir|' + smallestRotation(items), chiral: false, ownReversed: false };
}

// pts is the scaled outline, already in print coordinates for directional fabric.
function templateRecipe(shape, pts, params, scale, seam, print = null) {
  const wire = print ? templateWire(print.piece, shape, print.fabric) : templateWire({ scale }, shape);
  const box = geo.bounds(pts), patch = patchSize(pts, seam, wire);
  const { key, chiral, ownReversed } = print ? printOutlineKey(pts, box) : outlineKey(pts);
  const sides = ({ w, h }) => print ? [w, h] : [Math.max(w, h), Math.min(w, h)];
  const [exactW, exactH] = sides(patch);
  return {
    kind: 'template', key, shapeType: shape.type, name: shape.name,
    finished: sides(box).map(snapEighth),
    measures: templateMeasures(shape.type, params, scale),
    ...measurements.stockSize(exactW, exactH), piecesPerCut: 1, odd: false,
    chiral, ownReversed, ...(print ? { directional: true } : {}),
  };
}

export const cutTemplates = { templateRecipe, templateWire, templateLines, withStock };
