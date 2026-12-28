/* Project pressed edges onto their seam lines. A closed perimeter alone
 * cannot establish that the diagonal joins inside the frame also fit. */
import { geo } from './geometry.js';
import { measurements } from './measurements.js';

const { EPS, JOIN_TOLERANCE, sameJoin, finished } = measurements;
const rectangle = (w, h) => [w, w, h, h];
const byLength = (a, b) => a - b;

// The allowance is perpendicular to a seam. Check that the stock actually
// supplies the width used by the cutting directions, including both pairs
// of parallel sides of a diamond or parallelogram.
function stripSides(r, seam) {
  const width = r.trimStrip ?? r.cutH;
  if (width > r.cutH + EPS || !sameJoin(width, r.exactH)) return;
  if (r.name === 'diamond' || r.name === 'parallelogram') {
    if (!sameJoin(r.spacing, r.exactSpacing)) return;
    if (r.name === 'diamond' && !sameJoin(width, r.spacing)) return;
    const sine = Math.sin(r.angle * Math.PI / 180);
    return rectangle(finished(width, seam) / sine, finished(r.spacing, seam) / sine);
  }
  if (r.name === 'triangle') {
    const side = (width - 3 * seam) * 2 / Math.sqrt(3);
    return [side, side, side];
  }
  if (r.name === 'half diamond') {
    const side = 2 * (width - seam * (1 + 2 / Math.sqrt(3)));
    return [side, side, side * Math.sqrt(3)];
  }
}

// A squared-up setting triangle retains its sewing line. Its parent
// square and the stock for a full-size template must contain the cut.
function pressedSides(r, lengths, seam) {
  if (r.sewn || r.cutW + EPS < r.exactW || r.cutH + EPS < r.exactH) return;
  if (r.kind === 'template') return lengths;
  if (r.kind === 'strip') return stripSides(r, seam);
  if (r.kind === 'square-cut') {
    const leg = r.diagonal === 'once' ? r.finished[0] : r.finished[0] / Math.SQRT2;
    return [leg, leg, leg * Math.SQRT2];
  }
  if (r.kind === 'rect') {
    const [w, h = w] = r.trimTo || [r.cutW, r.cutH];
    return rectangle(finished(w, seam), finished(h, seam));
  }
}

// Use the common ruler directions rather than extending the small tilt
// of a four-decimal corner across the entire quilt. Off-axis edges must
// still lie on the same line at both endpoints within the join tolerance.
const axes = Array.from({ length: 12 }, (_, i) => [Math.cos(i * Math.PI / 12), Math.sin(i * Math.PI / 12)]);
function project(a, b) {
  const [x, y] = a, [u, v] = b;
  const direction = (Math.round(Math.atan2(v - y, u - x) * 12 / Math.PI) + 12) % 12;
  const [dx, dy] = axes[direction];
  const first = x * dx + y * dy, last = u * dx + v * dy;
  const from = y * dx - x * dy, to = v * dx - u * dy;
  if (!sameJoin(from, to) || sameJoin(first, last)) return;
  return { direction, at: Math.min(from, to), farAt: Math.max(from, to), before: first > last,
    start: Math.min(first, last), end: Math.max(first, last), length: geo.dist(a, b) };
}

// Match the cut's edge lengths to the outline independent of the starting
// corner, direction of the print, reflection or rotation of the patch.
function addOutline(lines, points, recipe, seam, outside = false) {
  // A full-size template can have one extra edge per clipped corner.
  // Project each of those edges for matching against the individual cuts.
  if (points.length < 3 || points.length > (recipe?.kind === 'template' ? 8 : 4)) return false;
  if (!geo.isSimplePolygon(points) || Math.abs(geo.signedArea(points)) < EPS) return false;
  const ring = (geo.signedArea(points) < 0) !== outside ? points.slice().reverse() : points;
  const edges = ring.map((point, i) => project(point, ring[(i + 1) % ring.length]));
  if (edges.some(e => !e)) return false;
  if (recipe) {
    edges.sort((a, b) => a.length - b.length);
    const sides = pressedSides(recipe, edges.map(e => e.length), seam)?.sort(byLength);
    if (sides?.length !== edges.length || !edges.every((e, i) => sameJoin(e.length, sides[i]))) return false;
    edges.forEach((edge, i) => { edge.length = sides[i]; });
  }
  for (const edge of edges) lines[edge.direction].push(edge);
  return true;
}

const corners = ({ minX, minY, maxX, maxY }) => [[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY]];

// After unlinking there is no setting slot. Recover the exterior edges
// from the same sewing lines that must close the frame. A side setting
// has its long edge outside, a corner setting has both legs outside.
function settingEdges(points, box) {
  const edges = points.map((a, i) => {
    const b = points[(i + 1) % 3];
    const on = (axis, value) => sameJoin(a[axis], value) && sameJoin(b[axis], value);
    const side = on(1, box.minY) ? 'top' : on(1, box.maxY) ? 'bottom' :
      on(0, box.minX) ? 'left' : on(0, box.maxX) ? 'right' : null;
    return { side, length: geo.dist(a, b) };
  }).sort((a, b) => a.length - b.length);
  const [a, b, c] = edges;
  if (!sameJoin(a.length, b.length) || !sameJoin(a.length * Math.SQRT2, c.length)) return;
  if (c.side) return [c.side];
  if (a.side && b.side) return [a.side, b.side];
}

function projectFrame(frame, units, remaining, shapes, seam) {
  const { left: minX, top: minY, width, height } = frame;
  const box = { minX, minY, maxX: minX + width, maxY: minY + height, w: width, h: height };
  const lines = axes.map(() => []);
  if (!addOutline(lines, corners(box), null, seam, true)) return;
  const inside = points => points.every(([x, y]) => x >= minX - JOIN_TOLERANCE && x <= box.maxX + JOIN_TOLERANCE &&
    y >= minY - JOIN_TOLERANCE && y <= box.maxY + JOIN_TOLERANCE);
  for (const u of units) {
    if (!sameJoin(finished(u.width, seam), u.box.w) || !sameJoin(finished(u.height, seam), u.box.h)) return;
    const rect = { kind: 'rect', cutW: u.width, cutH: u.height };
    // Check the pressed dimensions in the unit's own axes. Only its
    // four exposed sides participate in the joins with adjacent units.
    const outline = corners(u.box);
    const points = u.turn ? outline.map(p => geo.rotateAround(p, [0, 0], u.turn)) : outline;
    if (!inside(points) || !addOutline(lines, points, rect, seam)) return;
  }
  const detached = [];
  for (const { piece, recipe, slot } of remaining) {
    const shape = shapes.get(piece.shapeId);
    if (!shape || geo.shapeBulgeWire(shape)) return;
    const points = geo.pieceWorldPoints(piece, shape);
    if (!inside(points) || !addOutline(lines, points, recipe, seam)) return;
    if (slot?.kind !== 'triangle' && recipe.directional && points.length === 3) {
      const sides = settingEdges(points, box);
      if (sides) {
        const vertical = sides[0] === 'left' || sides[0] === 'right';
        const offset = vertical ? piece.y - minY : piece.x - minX;
        detached.push({ id: piece.id, sides, offset });
      }
    }
  }
  return { box, lines, detached };
}

export const angledFit = { projectFrame };
