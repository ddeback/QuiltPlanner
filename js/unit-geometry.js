/* Triangle relationships in placed geometry. A batch may supply a looser
 * matching policy and a stock key. A block definition needs neither. */
import { geo } from './geometry.js';
import { measurements } from './measurements.js';

const { dist, cross } = geo;
const { EIGHTH_INCH, SAME_LENGTH, JOIN_TOLERANCE, sameJoin } = measurements;

export function boxCorner([x, y], box) {
  const side = sameJoin(x, box.minX) ? 'left' : sameJoin(x, box.maxX) ? 'right' : '';
  const end = sameJoin(y, box.minY) ? 'upper' : sameJoin(y, box.maxY) ? 'lower' : '';
  return side && end && end + ' ' + side;
}

// Both endpoints must be on the same side of the sewing rectangle.
export function boxEdge(edge, box) {
  const on = (axis, position) => edge.every(p => sameJoin(p[axis], position));
  return on(1, box.minY) ? 'top' : on(1, box.maxY) ? 'bottom' :
    on(0, box.minX) ? 'left' : on(0, box.maxX) ? 'right' : null;
}

export function rectangleCorners(points, box) {
  if (points.length !== 4) return false;
  const corners = new Set(points.map(point => boxCorner(point, box)));
  return corners.size === 4 && !corners.has('');
}

// The same sewing line may be cut from a square or with a print template.
// Keep its size separate from the stock and from eligibility for batch sewing.
export function triangleProfile(type, p, scale, fixed) {
  if (type === 'rightTriangle' && Math.abs(p.w - p.h) * scale > SAME_LENGTH) return null;
  if (type === 'isoTriangle' && Math.abs(p.w - 2 * p.h) * scale > SAME_LENGTH) return null;
  const diagonal = type === 'hst' || type === 'rightTriangle' ? 'once' : 'twice';
  return { diagonal, side: measurements.scaledSide(p.size ?? p.w, scale, fixed) };
}

export const triangleTypes = ['hst', 'qst', 'rightTriangle', 'isoTriangle'];
// Two points this close are one point: a quilter's hand placement lands within it, and a triangle ⅛″ off does not.
const REACH = 1 / 16;
// Points are filed on a grid of this step, so a point within REACH of another lies in its cell or a neighbour.
const FILING_STEP = EIGHTH_INCH;
const ROUND_THE_TURN = 4;

const midpoint = (edge) => [(edge[0][0] + edge[1][0]) / 2, (edge[0][1] + edge[1][1]) / 2];
const meets = (a, b, reach = REACH) => dist(a, b) <= reach;
// Both ends must meet, whichever way the two outlines traverse the seam.
const edgeGap = ([a, b], [c, d]) => Math.min(
  Math.max(dist(a, c), dist(b, d)), Math.max(dist(a, d), dist(b, c)));
const sameEdge = (e, f, reach) => edgeGap(e, f) <= reach;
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
export function placedTriangle(piece, recipe, pts, fabricId) {
  const edges = edgesOf(pts), longest = [0, 1, 2].reduce((best, i) => (dist(...edges[i]) > dist(...edges[best]) ? i : best), 0);
  return { piece, recipe, fabricId, pts, long: edges[longest], corner: pts[(longest + 2) % 3], short: [edges[(longest + 1) % 3], edges[(longest + 2) % 3]] };
}

// A stitch-and-flip base comes first in its sewing set. Each clipped
// edge needs exactly one triangle on the outside, meeting it at both
// ends. Every other edge must run along a side of the finished rectangle.
export function joinedCorners([base, ...triangles], box, { count, leg }) {
  if (triangles.length !== count || count > 4) return false;
  const outside = edge => boxEdge(edge, box);
  const seams = edgesOf(base).filter(edge => !outside(edge));
  if (seams.length !== triangles.length || !geo.isSimplePolygon(base)) return false;
  const inward = Math.sign(geo.signedArea(base));
  const used = new Set(), corners = new Set();
  for (const points of triangles) {
    if (points.length !== 3) return false;
    const { corner, short, long } = placedTriangle(null, null, points, null);
    const at = boxCorner(corner, box);
    if (!at || corners.has(at) || !short.every(edge => outside(edge) && sameJoin(dist(...edge), leg))) return false;
    const matches = seams.filter(edge => sameEdge(edge, long, JOIN_TOLERANCE));
    if (matches.length !== 1 || used.has(matches[0]) || sideOf(matches[0], corner) * inward >= 0) return false;
    used.add(matches[0]);
    corners.add(at);
  }
  return true;
}

// The triangle's point that is not on edge, one of its own.
const pointOff = (triangle, edge) => triangle.pts.find((p) => p !== edge[0] && p !== edge[1]);

// Two triangles that share a short edge, each on its own side of it, or null.
const shareShortEdge = (t, u, reach) => t.short.some((e) => u.short.some((f) =>
  sameEdge(e, f, reach) && onOppositeSides(e, pointOff(t, e), pointOff(u, f))));

// Four triangles round one point, in order of the angle from it to each one's long-edge midpoint, when each shares a
// short edge with the next and the fourth with the first; else null. The angle, not a test of quadrants: an upright
// hourglass has its long-edge midpoints on the axes, where a sign meets ±1e-16 noise.
function roundThePoint(four, point, reach) {
  const angle = (t) => { const m = midpoint(t.long); return Math.atan2(m[1] - point[1], m[0] - point[0]); };
  const turn = four.slice().sort((a, b) => angle(a) - angle(b));
  return turn.every((t, i) => shareShortEdge(t, turn[(i + 1) % turn.length], reach)) ? turn : null;
}

// Joining edges depends on geometry. Sew-first batches additionally require
// assigned fabrics, with groups ordered by their library positions.
function triangleSearch(triangles, unitByPiece, batching = false) {
  const taken = new Set();
  // A hand-placed set may suggest a sewing method. Only coincident
  // seams support a measurement or validate a construction record.
  const reach = batching ? REACH : measurements.JOIN_TOLERANCE;
  // A batch requires the same stock recipe. Measuring a unit compares
  // its pressed sides, which may come from different shapes and scales.
  const sameSize = (a, b) => batching ? a.recipe.key === b.recipe.key :
    measurements.sameSide(a.recipe.finished[0], b.recipe.finished[0]);
  // Both searches respect a recorded seam. Unassigned patches can still
  // match each other by geometry. The finished sets share stock as usual.
  const sameUnit = (a, b) => unitByPiece?.get(a.piece.id) === unitByPiece?.get(b.piece.id);
  const isFree = (t) => !taken.has(t), available = (t) => isFree(t) && (!batching || t.fabricId !== null);
  const halves = triangles.filter((t) => t.recipe.diagonal === 'once');
  const byLongEdge = pointFile();
  halves.forEach((t) => byLongEdge.add(midpoint(t.long), t));
  // A measurement needs exactly one candidate. A batch may suggest the
  // closest seam, but a tie gives no reason to choose either triangle.
  function halfOn(source, edge, fits) {
    let best = null, first = Infinity, second = Infinity;
    for (const other of byLongEdge.around(midpoint(edge))) {
      if (!available(other) || !sameUnit(source, other) || !fits(other)) continue;
      const gap = edgeGap(edge, other.long);
      if (gap > reach) continue;
      if (!batching && best) return null;
      if (gap < first) {
        second = first;
        first = gap;
        best = other;
      } else second = Math.min(second, gap);
    }
    return second < Infinity && measurements.sameSide(first, second) ? null : best;
  }
  return {
    halves, quarters: triangles.filter((t) => t.recipe.diagonal === 'twice'), taken, isFree, available, halfOn,
    sameUnit, sameSize, reach,
    take: (list) => list.forEach((t) => taken.add(t)),
    // halfOn's triangle, on the side of edge away from point.
    halfAcross: (source, edge, point, fits) => halfOn(source, edge, (o) => fits(o) && onOppositeSides(edge, o.corner, point)),
  };
}

const pieceIdsOf = (triangles) => triangles.map((t) => t.piece.id);

function* quarterSquares(search) {
  const byCorner = pointFile(), choices = new Map();
  search.quarters.forEach((t) => byCorner.add(t.corner, t));
  for (const t of search.quarters) {
    if (!search.isFree(t)) continue;
    const four = byCorner.around(t.corner).filter((o) => search.isFree(o) && search.sameUnit(t, o) &&
      search.sameSize(o, t) && meets(o.corner, t.corner, search.reach));
    const turn = four.length === ROUND_THE_TURN ? roundThePoint(four, t.corner, search.reach) : null;
    if (turn) choices.set(t, turn);
  }
  // Two displaced quarters can each see a complete hourglass containing
  // the same other three. Require all four to agree on their neighbours.
  for (const turn of choices.values()) {
    if (!turn.every(t => choices.get(t)?.every(other => turn.includes(other)))) continue;
    for (const t of turn) choices.delete(t);
    yield turn;
  }
}

// Two quarter triangles sharing a short edge can fill the other half
// of a square. Their right angles meet at the half's diagonal midpoint.
function* splitSquares(search) {
  const byCorner = pointFile();
  for (const t of search.quarters) if (search.isFree(t)) byCorner.add(t.corner, t);
  for (const half of search.halves) {
    if (!search.isFree(half)) continue;
    const centre = midpoint(half.long);
    const pair = byCorner.around(centre).filter(q => search.sameUnit(q, half) && meets(q.corner, centre, search.reach) &&
      search.sameSize(q, half) &&
      onOppositeSides(half.long, midpoint(q.long), half.corner));
    if (pair.length !== 2 || !shareShortEdge(pair[0], pair[1], search.reach) || !pair.every(search.isFree)) continue;
    if (search.halfOn(half, half.long, o => search.sameSize(o, half)) !== half) continue;
    if (!half.long.every(p => pair.some(q => q.long.some(point => meets(point, p, search.reach))))) continue;
    yield [half, ...pair];
  }
}

function* halfSquares(search, accepts) {
  // Freeze the choices before yielding. Taking a pair must not promote
  // another triangle's second choice partway through the drawing order.
  const choices = new Map();
  for (const t of search.halves) {
    if (!search.available(t)) continue;
    const partner = search.halfAcross(t, t.long, t.corner, (o) => o !== t && search.sameSize(o, t) && accepts(t, o));
    if (partner) choices.set(t, partner);
  }
  for (const [t, partner] of choices) {
    if (choices.get(partner) !== t) continue;
    choices.delete(partner);
    yield [t, partner];
  }
}

// A goose shares its two short edges with the long edges of half-size
// triangles on the opposite sides. Fabric requirements apply only to batching.
function* flyingGeese(search) {
  for (const goose of search.quarters) {
    if (!search.available(goose)) continue;
    const w = goose.recipe.finished[0], h = w / 2;
    const fits = (o) => goose.recipe.templateSide && o.recipe.templateSide
      ? Math.abs(o.recipe.templateSide - goose.recipe.templateSide / 2) <= measurements.JOIN_TOLERANCE
      : Math.abs(o.recipe.finished[0] - h) <= SAME_LENGTH;
    const sides = goose.short.map((edge) => search.halfAcross(goose, edge, pointOff(goose, edge), fits));
    if (sides[0] && sides[1] && sides[0] !== sides[1]) yield { goose, sides, finished: [w, h] };
  }
}

// Resolve competing claims on wings and corners before consuming any of
// them. An ambiguous triangle cannot supply either of two overlapping sets.
function unshared(groups, trianglesOf) {
  const uses = new Map();
  for (const group of groups) {
    for (const t of trianglesOf(group)) uses.set(t, (uses.get(t) || 0) + 1);
  }
  return groups.filter(group => trianglesOf(group).every(t => uses.get(t) === 1));
}

// A larger template can be squared up with a ruler-cut partner. A
// smaller template cannot acquire the missing seam allowance by trimming.
function pressedSide(group) {
  if (group.every(t => t.recipe.templateSide)) return group[0].recipe.templateSide;
  if (group.some(({ recipe }) => recipe.templateSide && recipe.templateSide < recipe.finished[0] - measurements.JOIN_TOLERANCE)) return null;
  return group[0].recipe.finished[0];
}

// Each accepted group consumes its triangles once.
function* recognizedUnits(triangles, unitByPiece) {
  if (!triangles.length) return;
  const search = triangleSearch(triangles, unitByPiece);
  const squares = { hst: halfSquares(search, () => true), qst: quarterSquares(search), split: splitSquares(search) };
  for (const [type, groups] of Object.entries(squares)) {
    for (const group of groups) {
      search.take(group);
      const side = pressedSide(group);
      if (side) yield { type, pieceIds: pieceIdsOf(group), finished: [side, side] };
    }
  }
  for (const { goose, sides } of unshared([...flyingGeese(search)], group => group.sides)) {
    const group = [goose, ...sides];
    const w = pressedSide(group);
    if (w) yield { type: 'geese', pieceIds: pieceIdsOf(group), finished: [w, w / 2] };
  }
}

// A definition is measured directly in local coordinates. Keep the
// unsnapped lengths for constructing and checking sewing relationships.
export function definitionUnits(parts, shapes, membership) {
  const triangles = [];
  for (const piece of parts) {
    const shape = shapes.get(piece.shapeId);
    if (!shape?.params || !triangleTypes.includes(shape.type)) continue;
    const profile = triangleProfile(shape.type, shape.params, geo.pieceScale(piece), true);
    if (!profile) continue;
    const size = { diagonal: profile.diagonal, finished: [profile.side], templateSide: profile.side };
    triangles.push(placedTriangle(piece, size, geo.pieceWorldPoints(piece, shape), piece.fabricId));
  }
  return Array.from(recognizedUnits(triangles, membership));
}

export const unitGeometry = { REACH, meets, sideOf, edgesOf, triangleSearch, pieceIdsOf,
  quarterSquares, halfSquares, flyingGeese, unshared, recognizedUnits };
