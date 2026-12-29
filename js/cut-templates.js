/* Template cutting lines, patch allowances and keys for grouping mirrored or direction-sensitive cuts. */

import { blockMath } from './block-math.js';
import { cutMeasures } from './cut-measures.js';
import { fabricStock } from './fabric-stock.js';
import { geo, M } from './geometry.js';
import { measurements } from './measurements.js';

const { dist } = geo;
const { turnDegrees, flipSign, isFlipped, fillRotationFor } = cutMeasures;

// A template's exact arcs, in the same frame as its polygon. Passing a directional
// fabric puts the print upright. Otherwise the template can turn with the patch.
function templateWire(piece, shape, fabric = null) {
  const wire = geo.shapeBulgeWire(shape);
  if (!wire) return null;
  const scale = geo.pieceScale(piece);
  if (!fabric) return geo.transformBulgeWire(wire, M.scale(isFlipped(piece) ? -scale : scale, scale));
  const b = geo.shapeBounds(geo.designShape(shape)), cx = b.minX + b.w / 2, cy = b.minY + b.h / 2;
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

function patchSize({ cutting, box }, seam) {
  // Where the seam overlaps itself, allow for the furthest a mitred point can reach.
  const grown = cutting ? 0 : 2 * geo.OFFSET_MITRE_LIMIT * seam;
  // The full-size cutting line must fit the stock. Round up only when choosing the blank.
  return { w: box.w + grown, h: box.h + grown };
}

const edgeAngle = (a, b) => (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;

// Each vertex as [length of the edge leaving it, turn there in degrees], walked anticlockwise.
// Once grain is known, also record each edge's bearing with the arrow upright.
function outlineWalk(pts, grain = null) {
  const ccw = geo.signedArea(pts) > 0 ? pts : pts.slice().reverse();
  return ccw.map((p, i) => {
    const q = ccw[(i + 1) % ccw.length], step = [dist(p, q), turnDegrees(ccw, i)];
    if (grain !== null) step.push(roundNinety(edgeAngle(p, q) + grain));
    return step;
  });
}

// The drawing key must distinguish sewing lines even when two templates
// share a rounded blank. Reuse the same arithmetic precision as straight cuts.
const coordinate = measurements.keySide;

// Compare two candidate starts on the circular walk. A mismatch after k
// equal steps rules out the losing start and its next k offsets, since
// shifting both starts by any of those offsets gives the same mismatch.
function smallestRotation(items) {
  const n = items.length;
  if (!n) return null;
  // Include the separator when one step prefixes another ("0,10;" < "0,1;").
  // Every rotation has equal string length, so a final separator preserves the order.
  const steps = items.map(item => item + ';');
  let a = 0, b = 1, matched = 0;
  while (a < n && b < n && matched < n) {
    const left = steps[(a + matched) % n], right = steps[(b + matched) % n];
    if (left === right) {
      matched++;
      continue;
    }
    if (left > right) {
      a += matched + 1;
      if (a === b) a++;
    } else {
      b += matched + 1;
      if (b === a) b++;
    }
    matched = 0;
  }
  const first = Math.min(a, b);
  return items.slice(first).concat(items.slice(0, first)).join(';');
}

// A face-up match allows only arithmetic noise in lengths and turns.
// The ruler tolerance for recognizing a shape can hide a real slant.
function sameWalkRotated(a, b) {
  if (a.length !== b.length) return false;
  const n = a.length;
  for (let r = 0; r < n; r++) {
    let ok = true;
    for (let i = 0; i < n && ok; i++) {
      const x = a[i], y = b[(i + r) % n];
      ok = Math.abs(x[0] - y[0]) <= 1e-9 && Math.abs(x[1] - y[1]) <= 1e-9;
    }
    if (ok) return true;
  }
  return false;
}

function sameDrawing(a, b) {
  const walk = outlineWalk(a);
  const matches = pts => sameWalkRotated(walk, outlineWalk(pts));
  return matches(b) || matches(b.map(([x, y]) => [-x, y]));
}

// A free template may turn or flip. Congruent outlines can have different
// bounding boxes in different frames. If a rounded drawing key spans two
// stock sizes, check congruence before sharing the same paper template.
function drawingGroup(recipe, drawings) {
  const { key, cutW, cutH } = recipe;
  const options = drawings.get(key) || [];
  const match = options.find(({ first }) => (first.cutW === cutW && first.cutH === cutH) ||
    (!recipe.directional && sameDrawing(recipe.lines.outline, first.lines.outline)));
  if (match) return match;
  const group = { first: recipe, entries: [] };
  options.push(group);
  drawings.set(key, options);
  return group;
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
      prm.integer ? drawn[prm.key] : drawn[prm.key] * scale,
      !!prm.integer,
    ];
  });
}

const walkKey = walk => smallestRotation(walk.map(step => step.map(coordinate).join(',')));

// A free template can turn over, with the plain and reversed hands counted separately.
function outlineKey(pts, shape) {
  const walk = outlineWalk(pts), mirrorWalk = outlineWalk(pts.map(([x, y]) => [-x, y]));
  const S = walkKey(walk), Sm = walkKey(mirrorWalk);
  // Rounding a regular polygon's vertices for the canvas can break its
  // symmetry. Test typed shapes before that rounding, and drawings as placed.
  const source = shape.params && geo.designShape(shape).points;
  const chiral = source
    ? !sameWalkRotated(outlineWalk(source), outlineWalk(source.map(([x, y]) => [-x, y])))
    : !sameWalkRotated(walk, mirrorWalk);
  return { key: 'tpl|' + (S < Sm ? S : Sm), chiral, ownReversed: chiral && S > Sm };
}

// A print fixes both axes, so the actual vertex positions distinguish the cuts.
function printOutlineKey(pts, box) {
  const ccw = geo.signedArea(pts) > 0 ? pts : pts.slice().reverse();
  const items = ccw.map(([x, y]) => coordinate(x - box.minX) + ',' + coordinate(y - box.minY));
  return { key: 'tpl|dir|' + smallestRotation(items), chiral: false, ownReversed: false };
}

// The polygon walk alone cannot distinguish an arc from straight chords
// drawn through its samples. Free curves arrive in their unturned source
// frame and directional curves arrive print-up. A reversed traversal moves
// each outgoing arc to the preceding vertex and reverses its sweep.
function boundaryKey({ sewWire, cutBulge, box }) {
  if (!sewWire) return '';
  const point = ([x, y]) => [coordinate(x - box.minX), coordinate(y - box.minY)].join(',');
  function segments(wire) {
    const reversed = geo.signedBulgeArea(wire) < 0;
    const steps = wire.map(({ p, bulge }, i) => {
      const sweep = reversed ? -wire.at(i - 1).bulge : bulge;
      return point(p) + ',' + coordinate(sweep);
    });
    return smallestRotation(reversed ? steps.reverse() : steps);
  }
  const sewing = '|arc|' + segments(sewWire);
  if (!cutBulge) return sewing + '|polygon-offset';
  const notches = cutBulge.notches.map(pair => pair.map(point).join(':')).sort();
  return sewing + '|' + segments(cutBulge.wire) + '|' + notches.join(';');
}

// pts is the scaled outline, already in print coordinates for directional fabric.
function templateRecipe(shape, pts, params, scale, seam, print = null) {
  const wire = print ? templateWire(print.piece, shape, print.fabric) : templateWire({ scale }, shape);
  const lines = { outline: pts, sewWire: wire, ...templateLines(pts, seam, wire) };
  const box = geo.bounds(pts), patch = patchSize(lines, seam);
  const { key, chiral, ownReversed } = print ? printOutlineKey(pts, box) : outlineKey(pts, shape);
  const sides = ({ w, h }) => print ? [w, h] : [Math.max(w, h), Math.min(w, h)];
  const [exactW, exactH] = sides(patch);
  return {
    kind: 'template', key: key + boundaryKey(lines), lines, shapeType: shape.type, name: shape.name,
    finished: sides(box),
    measures: templateMeasures(shape.type, params, scale),
    ...measurements.stockSize(exactW, exactH), piecesPerCut: 1, odd: false,
    chiral, ownReversed, ...(print ? { directional: true } : {}),
  };
}

// The grain arrow is at most 2″ long, else 0.6 of the shorter side of the outline's box; its heads reach 0.08″ back
// from each tip and 0.06″ to each side.
const LONGEST_ARROW = 2;
const ARROW_SHARE = 0.6;
const ARROW_HEAD_BACK = 0.08;
const ARROW_HEAD_ASIDE = 0.06;
// Two pieces' arrows agree within this many degrees, measured round the 90° circle.
const SAME_GRAIN = 0.5;
// The outline fit lays every corner within this share of the drawn outline's longer box side.
const FIT_SHARE = 0.001;
const QUARTER_TURNS = [0, 90, 180, 270];

// A piece's template as the quilter sees it: its shape's clean outline at its scale, mirrored when it is flipped, with no
// turn (or upright in print space for a directional fabric). outline is the sewing line and cuttingLine that moved out by
// the seam allowance, both shifted so the cutting line's box (w × h) starts at 0, 0. Where the seam allowance overlaps
// itself there is no cutting line: cuttingLine is null and the outline sits at its own box.
function templateDrawing({ outline, sewWire, cutting, cutBulge, box }, mirrored) {
  const fromCorner = ([x, y]) => [mirrored ? box.maxX - x : x - box.minX, y - box.minY];
  const shiftWire = (w) => w.map(({ p, bulge }) => ({ p: fromCorner(p), bulge: mirrored ? -bulge : bulge }));
  return {
    outline: outline.map(fromCorner),
    cuttingLine: cutting ? cutting.points.map(fromCorner) : null,
    ...(cutBulge ? {
      sewWire: shiftWire(sewWire),
      cutWire: shiftWire(cutBulge.wire),
      notches: cutBulge.notches.map(([a, b]) => [fromCorner(a), fromCorner(b)]),
    } : {}),
    w: box.w,
    h: box.h,
    flats: cutBulge ? cutBulge.flats : (cutting ? cutting.flats : 0),
  };
}

// Rotate the actual cutting line until the arrow is upright. A withheld
// template still needs stock for the sewing outline on grain, plus the
// same provisional mitre allowance used for an unturned drawing.
function onGrain({ outline, cuttingLine, cutWire, grain }, seam) {
  const turn = M.rotate(grain.angle);
  const box = cutWire ? geo.bulgeWireBounds(geo.transformBulgeWire(cutWire, turn))
    : geo.bounds((cuttingLine || outline).map(p => M.apply(turn, p)));
  const { w, h } = patchSize({ cutting: cuttingLine, box }, seam);
  return measurements.stockSize(Math.max(w, h), Math.min(w, h));
}

// Progress follows the grain relative to the outline, even if another piece
// supplies the paper drawing. Read both hands in the outline key's hand,
// reflecting the arrow with the paper. An achiral template stays face up.
function grainKey({ outline, grain }, turnedOver) {
  if (grain.none) return grain.none;
  return turnedOver ? walkKey(outlineWalk(outline.map(([x, y]) => [-x, y]), -grain.angle))
    : walkKey(outlineWalk(outline, grain.angle));
}

// Letter and A4 share this printable width and maximum cutting height.
// Reserve space for the heading, caption and continuation notice.
const PAGE_WIDTH = 7.25;
const TALLEST_TEMPLATE = 7.5;
const fitsPage = ({ w, h }) => w <= PAGE_WIDTH && h <= TALLEST_TEMPLATE;

// Minimize stock first. If only one drawing fits the page, use it.
// Otherwise keep the stable reference hand and grain frame.
function preferredFrame(a, b) {
  const diff = a.recipe.cutW - b.recipe.cutW || a.recipe.cutH - b.recipe.cutH ||
    Number(fitsPage(b.recipe.lines.box)) - Number(fitsPage(a.recipe.lines.box)) ||
    a.piece.id.length - b.piece.id.length;
  return diff < 0 || (!diff && a.piece.id < b.piece.id) ? a : b;
}

// Without a shared grain, one printed frame can serve every fabric if
// it fits all their stocks. Otherwise choose once per stock type (there
// are only four precuts and yardage), sharing matching frames as usual.
function freeFrames(entries, unitOf, settings) {
  const units = [...new Set(entries.map(unitOf))];
  const fits = ({ recipe }, unit) => fabricStock.fitsTemplate(recipe, settings, unit);
  const common = entries.filter(entry => units.every(unit => fits(entry, unit)));
  if (common.length) return [[common.reduce(preferredFrame).recipe, entries]];
  const frames = new Map(), groups = new Map();
  for (const unit of units) {
    const choices = entries.filter(entry => fits(entry, unit));
    // Retain the source recipe even when its piece uses a different frame.
    frames.set(unit, (choices.length ? choices : entries).reduce(preferredFrame).recipe);
  }
  for (const entry of entries) {
    const frame = frames.get(unitOf(entry));
    if (!groups.has(frame)) groups.set(frame, []);
    groups.get(frame).push(entry);
  }
  return groups;
}

// The first piece sets the plain hand even when another outline supplies
// the paper frame. Reflect the frame to match the first actual cut.
function mirrorFrame({ piece, recipe }, frame) {
  return !frame.directional && isFlipped(piece) !== (recipe.ownReversed !== frame.ownReversed);
}

function applyDrawing(entries, recipe, mirrored, drawing, seam) {
  const { lines, ...base } = recipe;
  const stock = drawing.grain.angle ? onGrain(drawing, seam) : null;
  const plan = { ...base, ...stock, drawing };
  plan.key += '|stock|' + plan.cutW + 'x' + plan.cutH;
  if (!recipe.directional) plan.grainKey = grainKey(drawing, recipe.chiral && mirrored !== recipe.ownReversed);
  // Preserve each source's hand so cutPlan can count the turned-over pieces.
  for (const entry of entries) {
    entry.recipe = entry.recipe.ownReversed === plan.ownReversed ? plan : { ...plan, ownReversed: entry.recipe.ownReversed };
  }
}

// A shared arrow fixes the stock axes, even if turning the drawing freely
// would fit a smaller precut. A directional template is already print-up.
function planDrawing(entries, turnOf, unitOf, settings) {
  const drawn = entries.reduce(preferredFrame), { recipe } = drawn;
  const mirrored = mirrorFrame(entries[0], recipe);
  const drawing = templateDrawing(recipe.lines, mirrored);
  const angle = recipe.directional ? 0 : sharedGrainAngle(drawn, entries, turnOf, mirrored);
  drawing.grain = angle === null ? { none: 'angles' }
    : grainArrow(drawing.outline, angle, recipe.directional) || { none: 'room' };
  if (recipe.directional || !drawing.grain.none || entries.every(e => e.recipe === recipe)) {
    return applyDrawing(entries, recipe, mirrored, drawing, settings.seam);
  }
  for (const [frame, group] of freeFrames(entries, unitOf, settings)) {
    const flip = mirrorFrame(group[0], frame);
    const paper = templateDrawing(frame.lines, flip);
    paper.grain = drawing.grain;
    applyDrawing(group, frame, flip, paper, settings.seam);
  }
}

// Group before choosing grain, once per recipe and once per quilt or selection.
function planStock(entries, state, settings) {
  const drawings = new Map(), byRecipe = new Map();
  for (const entry of entries) {
    const { recipe } = entry;
    if (!byRecipe.has(recipe)) byRecipe.set(recipe, drawingGroup(recipe, drawings));
    byRecipe.get(recipe).entries.push(entry);
  }
  const turnOf = blockMath.blockTurnOf(state);
  const units = new Map(state.fabrics.map(f => [f.id, fabricStock.unitFor(f)]));
  const unitOf = entry => units.get(entry.piece.fabricId) || 'yd';
  for (const options of drawings.values()) {
    for (const { entries } of options) planDrawing(entries, turnOf, unitOf, settings);
  }
}

// The angle every piece cut with the template shares: the drawn piece's, when each piece's lies within SAME_GRAIN of it
// round the 90° circle; else null. Null too when a piece's shape cannot be laid on the drawn shape, and when an achiral
// shape's pieces come in both hands but its mirror line is not at a multiple of 45° to its up–down: its other hand, cut
// face up, is the outline turned by other than a quarter turn, so no one arrow lies on the grain of both.
function sharedGrainAngle(drawn, entries, turnOf, drawnFlipped) {
  const { chiral } = drawn.recipe;
  const poses = drawnShapePoses(drawn, entries, turnOf);
  if (!poses) return null;
  const angleOf = (pose) => grainAngle(pose, chiral, drawnFlipped);
  const angle = angleOf(poseOf(drawn.piece, AS_DRAWN, turnOf(drawn.piece)));
  if (!poses.every((pose) => apartRoundNinety(angleOf(pose), angle) <= SAME_GRAIN)) return null;
  if (!chiral && inBothHands(poses) && !hasSquareMirrorLine(drawn)) return null;
  return angle;
}

// Degrees brought into 0 up to 90: the straight grain runs either way, along the selvedge or across it.
const roundNinety = (deg) => geo.normAngle(deg) % 90;
// How far apart two angles lie round the 90° circle: 89.8 and 0.1 are 0.3 apart.
const apartRoundNinety = (a, b) => {
  const apart = roundNinety(a - b);
  return Math.min(apart, 90 - apart);
};
const inBothHands = (poses) => new Set(poses.map((pose) => pose.flipX * pose.flipY < 0)).size > 1;

// The angle from the template's up–down to the quilt's for a piece of the drawn shape in pose { rotation, flipX, flipY }.
// A chiral template takes the quilt's up–down (0, 1) into the piece's shape frame, undoing M.rotate and the flips, and
// mirrors it only when the drawn piece is flipped: a reversed piece is cut with the template turned over, which carries
// the arrow with it. An achiral template is never turned over, so its arrow follows the piece's turn alone.
function grainAngle(pose, chiral, drawnFlipped) {
  if (!chiral) return roundNinety(pose.rotation);
  const turn = (pose.rotation * Math.PI) / 180;
  const across = Math.sin(turn) / pose.flipX, down = Math.cos(turn) / pose.flipY;
  return roundNinety((Math.atan2(drawnFlipped ? -across : across, down) * 180) / Math.PI);
}

// The fit of a piece of the drawn shape itself: no turn, no mirror.
const AS_DRAWN = { alpha: 0, mirrored: false };

// Each of pieces ({ piece, recipe }) read as a piece of the drawn shape, by the fit of its shape's outline (outlineFit,
// once a shape), in its placed block's frame: [{ rotation, flipX, flipY }]; null
// when a shape has no fit, a key shared by rounding alone.
function drawnShapePoses(drawn, pieces, turnOf) {
  const drawnOutline = drawn.recipe.lines.outline;
  const fits = new Map([[drawn.recipe, AS_DRAWN]]);
  const poses = [];
  for (const { piece, recipe } of pieces) {
    if (!fits.has(recipe)) fits.set(recipe, outlineFit(drawnOutline, recipe.lines.outline));
    const fit = fits.get(recipe);
    if (!fit) return null;
    poses.push(poseOf(piece, fit, turnOf(piece)));
  }
  return poses;
}

// A piece read as a piece of the drawn shape, whose outline its own shape's is after the fit: turned flipX · flipY · α
// more (a flip turns the other way), and turned over again across when the fit mirrors. turn, its placed block's,
// is taken off its rotation; its flips are read as they are, since a placed block's mirror is already in them and a
// template's other hand is counted from the piece's own (design call D3-21).
function poseOf(piece, fit, turn = 0) {
  const flipX = cutMeasures.flipSign(piece.flipX), flipY = cutMeasures.flipSign(piece.flipY);
  return { rotation: geo.normAngle((piece.rotation || 0) - turn + flipX * flipY * fit.alpha), flipX: fit.mirrored ? -flipX : flipX, flipY };
}

// The rigid map that lays the drawn outline on another (each clean, at its piece's scale): { alpha, mirrored }, a
// clockwise turn alpha (the sense of a piece's rotation, 0 up to 360) after a left-to-right mirror when mirrored. Face up
// wins over mirrored, then the smallest turn. Null when none lays every corner within FIT_SHARE of the drawn outline's
// longer box side.
function outlineFit(drawnOutline, otherOutline) {
  if (drawnOutline.length !== otherOutline.length) return null;
  const box = geo.bounds(drawnOutline), near = FIT_SHARE * Math.max(box.w, box.h);
  for (const mirrored of [false, true]) {
    const from = mirrored ? drawnOutline.map(([x, y]) => [-x, y]) : drawnOutline;
    let best = Infinity;
    for (const direction of [1, -1]) {
      for (let start = 0; start < otherOutline.length; start++) {
        const turn = turnOnto(from, otherOutline, start, direction, near);
        if (turn === 0) return { alpha: 0, mirrored };
        if (turn !== null) best = Math.min(best, turn);
      }
    }
    if (best < Infinity) return { alpha: best, mirrored };
  }
  return null;
}

// Align the first edges, then walk the target from this corner in either
// direction. Stop as soon as any corner lands outside the fit tolerance.
function turnOnto(from, onto, start, direction, near) {
  const n = onto.length, first = onto[start], next = onto[(start + direction + n) % n];
  const turn = edgeAngle(first, next) - edgeAngle(from[0], from[1]);
  const dx = first[0] - from[0][0], dy = first[1] - from[0][1];
  for (let i = 0; i < n; i++) {
    const [x, y] = geo.rotateAround(from[i], from[0], turn);
    const target = onto[(start + direction * i + n) % n];
    if (Math.hypot(x + dx - target[0], y + dy - target[1]) > near) return null;
  }
  return geo.normAngle(turn);
}

// Whether the shape's outline mirrored left to right is the outline turned a quarter turn or none: its mirror line lies at
// a multiple of 45° to its up–down. Read at scale 1, since the outlines are compared within 0.001″ and a large piece
// would miss that by rounding alone.
function hasSquareMirrorLine({ piece, recipe }) {
  const scale = geo.pieceScale(piece);
  const clean = recipe.lines.outline.map(([x, y]) => [x / scale, y / scale]), outline = geo.normalize(clean);
  const mirrored = clean.map(([x, y]) => [-x, y]);
  return QUARTER_TURNS.some((turn) =>
    geo.sameOutlineFromAnyCorner(geo.normalize(mirrored.map((point) => geo.rotateAround(point, [0, 0], turn))), outline));
}

// The arrow at angle through the outline's area centroid, else its box's centre, whichever first lies inside it; as long
// as LONGEST_ARROW or ARROW_SHARE of the box's shorter side, halved once when a tip or a head end falls outside the
// sewing line. { angle, at, length }, or null when no centre lies inside, or neither length fits.
function grainArrow(outline, angle, directional = false) {
  const box = geo.bounds(outline), inside = (point) => geo.pointInPolygon(point, outline);
  const at = [areaCentroid(outline), [box.minX + box.w / 2, box.minY + box.h / 2]].find(inside);
  if (!at) return null;
  const longest = Math.min(LONGEST_ARROW, ARROW_SHARE * Math.min(box.w, box.h));
  const length = [longest, longest / 2].find((len) => arrowStrokes({ angle, at, length: len, directional }).flat().every(inside));
  if (length === undefined) return null;
  return directional ? { angle, at, length, directional: true } : { angle, at, length };
}

function areaCentroid(points) {
  const area = geo.signedArea(points);
  let x = 0, y = 0;
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length], cross = p[0] * q[1] - q[0] * p[1];
    x += (p[0] + q[0]) * cross;
    y += (p[1] + q[1]) * cross;
  });
  return [x / (6 * area), y / (6 * area)];
}

// The arrow's strokes, each a list of points: the shaft from tip to tip, through at along (sin angle, cos angle), and at
// each tip its head, ARROW_HEAD_BACK back from it and ARROW_HEAD_ASIDE to each side.
function arrowStrokes({ angle, at, length, directional = false }) {
  const turn = (angle * Math.PI) / 180, along = [Math.sin(turn), Math.cos(turn)], aside = [along[1], -along[0]];
  const step = (point, ahead, side) => [point[0] + along[0] * ahead + aside[0] * side, point[1] + along[1] * ahead + aside[1] * side];
  const tips = [1, -1].map((way) => step(at, (way * length) / 2, 0));
  const heads = tips.map((tip, i) => {
    const back = (i ? 1 : -1) * ARROW_HEAD_BACK;
    return [step(tip, back, ARROW_HEAD_ASIDE), tip, step(tip, back, -ARROW_HEAD_ASIDE)];
  });
  return directional ? [tips, heads[1]] : [tips, ...heads];
}

export const cutTemplates = { PAGE_WIDTH, fitsPage, templateRecipe, templateWire, planStock, arrowStrokes };
