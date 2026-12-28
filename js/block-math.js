/* Pure block geometry, placement math, and block definition helpers.
 * Extracted from js/blocks.js so laying, layout, layoutChecks, and cuttingTemplates
 * never form cycles with block-editing controllers. All lengths are in inches. */

import { measurements } from './measurements.js';
import { geo } from './geometry.js';

const LIMITS = Object.freeze({ definitions: 500, parts: 5000, side: 1000, nameLength: 60 });
const NEAR = 0.01;
const NEAR_ANGLE = 0.01;
const NEAR_SCALE = 0.001;
const MAX_BLOCKS = 100;
const isBlockCount = (n) => Number.isInteger(n) && n >= 1 && n <= MAX_BLOCKS;
const LAYOUT_PREFIX = 'lay:';

const PART_KIND = 'part', LOOSE_KIND = 'loose', CELL_KIND = 'cell';
const STRAIGHT = 'straight';
const LAYOUTS = [STRAIGHT, 'turned', 'alternate'];
const PINWHEEL_TURNS = [[0, 90], [270, 180]];
const ON_POINT = 'onPoint';
const ON_POINT_TURN = 45;
const SIDE_TRIANGLE = { type: 'qst', word: 'Side setting triangle' };
const CORNER_TRIANGLE = { type: 'hst', word: 'Corner setting triangle' };

const flipOf = (value) => value || 1;
const angleOf = (piece) => piece.rotation || 0;
const isLoose = (piece) => piece.origin.kind === LOOSE_KIND;
const isSquare = (box) => Math.abs(box.w - box.h) <= NEAR + Number.EPSILON * Math.max(1, box.w, box.h) * 2;
const isSquareBlock = (definition) => isSquare({ w: definition.width, h: definition.height });
const isNameShortEnough = (name) => name.length <= 2 * LIMITS.nameLength && Array.from(name).length <= LIMITS.nameLength;
const isBlockName = (name) => typeof name === 'string' && isNameShortEnough(name) && /\S/.test(name);

// Different designs can share a name after import. Keep their numbers the
// same across the cutting list and assembly plan, regardless of placement.
function blockNames(blocks = []) {
  const counts = new Map();
  for (const { name } of blocks) counts.set(name, (counts.get(name) || 0) + 1);
  const next = new Map();
  return new Map(blocks.map(({ id, name }, i) => {
    if (counts.get(name) === 1) return [id, name];
    let number = Math.max(i + 1, next.get(name) || 1);
    while (counts.has(name + ' (#' + number + ')')) number++;
    next.set(name, number + 1);
    return [id, name + ' (#' + number + ')'];
  }));
}

function definitionFrom(pieces, box, { id, name }) {
  // A turned outline can put a corner a few ulps past the origin. Keep
  // genuine fractional positions, including those between drawing marks.
  const magnitude = Math.max(Math.abs(box.minX), Math.abs(box.minY), box.w, box.h);
  const length = value => measurements.calculated(value, magnitude);
  const left = length(box.minX), top = length(box.minY);
  const parts = pieces.map((piece, i) => ({
    id: 'p' + (i + 1),
    ...(piece.exactCut ? { exactCut: true } : {}),
    shapeId: piece.shapeId,
    x: length(piece.x - left),
    y: length(piece.y - top),
    rotation: angleOf(piece),
    flipX: flipOf(piece.flipX),
    flipY: flipOf(piece.flipY),
    scale: geo.pieceScale(piece),
    fabricId: piece.fabricId ?? null,
    ...(piece.fill ? { fill: piece.fill } : {}),
  }));
  return { id, name, width: length(box.w), height: length(box.h), parts };
}

function partOffset(definition, part, { rotation, flipX, flipY }) {
  const dx = (part.x - definition.width / 2) * flipOf(flipX);
  const dy = (part.y - definition.height / 2) * flipOf(flipY);
  return geo.rotateAround([dx, dy], [0, 0], rotation);
}

// Transform at design precision. An upright copy can translate its parts
// directly, without subtracting and adding back the same half-width.
function placedPart(definition, part, placement) {
  const flipX = flipOf(placement.flipX), flipY = flipOf(placement.flipY);
  const rotation = placement.rotation || 0;
  const [ox, oy] = partOffset(definition, part, { rotation, flipX, flipY });
  return {
    shapeId: part.shapeId,
    ...(part.exactCut ? { exactCut: true } : {}),
    x: measurements.calculated(!rotation && flipX === 1 ? placement.x - definition.width / 2 + part.x : placement.x + ox),
    y: measurements.calculated(!rotation && flipY === 1 ? placement.y - definition.height / 2 + part.y : placement.y + oy),
    rotation: geo.normAngle(flipX * flipY * angleOf(part) + rotation),
    flipX: flipOf(part.flipX) * flipX,
    flipY: flipOf(part.flipY) * flipY,
    scale: geo.pieceScale(part),
  };
}

function lay(definition, part, placement) {
  const piece = placedPart(definition, part, placement);
  piece.x = geo.round(piece.x);
  piece.y = geo.round(piece.y);
  return piece;
}

function placementOf(definition, part, piece) {
  const flipX = flipOf(part.flipX) * flipOf(piece.flipX);
  const flipY = flipOf(part.flipY) * flipOf(piece.flipY);
  const rotation = geo.normAngle(angleOf(piece) - flipX * flipY * angleOf(part));
  const [ox, oy] = partOffset(definition, part, { rotation, flipX, flipY });
  return { x: piece.x - ox, y: piece.y - oy, rotation, flipX, flipY };
}

function areAnglesNear(a, b) {
  const apart = Math.abs(a - b) % 360;
  return Math.min(apart, 360 - apart) <= NEAR_ANGLE;
}

const liesAs = (piece, laid) =>
  Math.abs(piece.x - laid.x) <= NEAR &&
  Math.abs(piece.y - laid.y) <= NEAR &&
  areAnglesNear(angleOf(piece), laid.rotation) &&
  flipOf(piece.flipX) === laid.flipX &&
  flipOf(piece.flipY) === laid.flipY &&
  Math.abs(geo.pieceScale(piece) - laid.scale) <= NEAR_SCALE;

const definitionsOf = (holder) => holder.blocks || [];
// Only a local ID links copies. Detached designs are matched by patch-library.
const definitionById = (blocks, id) => blocks.find((block) => block.id === id);
const groupKey = (link) => link.id + '|' + link.placed;
const partIndex = (definition) => new Map(definition.parts.map((part, i) => [part.id, i]));
const partsById = (definition) => new Map(definition.parts.map((part) => [part.id, part]));

// The inner block keeps its part IDs through each fitting. A quarter turn
// baked into a rectangular feature changes strip roles and the order of
// the two pairs, without changing any unit's members or drawing order.
const frameSides = ['top', 'right', 'bottom', 'left'];

function framedConstruction(block, pose, outer) {
  const { rotation, flipX, flipY } = pose;
  const turn = rotation / 90;
  const previous = block.construction;
  const core = previous?.core || {
    rotation: 0, flipX: 1, flipY: 1, partIds: block.parts.map(p => p.id),
    ...(previous && { construction: previous }),
  };
  const layers = (previous?.layers || []).map(layer => {
    const both = layer.left && layer.top;
    const next = { endsFirst: both && turn % 2 ? !layer.endsFirst : layer.endsFirst };
    frameSides.forEach((side, i) => {
      if (!layer[side]) return;
      const flip = i % 2 ? flipX : flipY;
      const placed = frameSides[(i + turn + (flip === -1 ? 2 : 0)) % 4];
      next[placed] = layer[side];
    });
    return next;
  });
  layers.push(outer);
  return {
    core: { ...core, rotation: geo.normAngle(rotation + flipX * flipY * core.rotation),
      flipX: flipX * core.flipX, flipY: flipY * core.flipY },
    layers,
  };
}

// Ordinary frames span the full width at the ends. A turned inner frame
// can instead span the full height at the sides. Use these same boxes
// when making a frame and when checking that the strips still fit.
function frameStrips({ width, height }, { x, y }, endsFirst = false) {
  const strips = [];
  if (x) {
    const h = endsFirst ? height : height - 2 * y;
    strips.push({ side: 'left', x: x / 2, y: height / 2, w: x, h },
      { side: 'right', x: width - x / 2, y: height / 2, w: x, h });
  }
  if (y) {
    const w = endsFirst ? width - 2 * x : width;
    strips.push({ side: 'top', x: width / 2, y: y / 2, w, h: y },
      { side: 'bottom', x: width / 2, y: height - y / 2, w, h: y });
  }
  return strips;
}

// Work inward from the outside edge, consuming each named strip once.
// Use the typed dimensions. The display outline rounds to drawing marks,
// which can move a seam when a saved block is enlarged.
function resolveLayer(layer, remaining, shapes, bounds) {
  if (!geo.isPlainObject(layer) || typeof layer.endsFirst !== 'boolean') return null;
  const parts = {}, sizes = {};
  for (const [side, id] of Object.entries(layer)) {
    if (side === 'endsFirst') continue;
    const part = remaining.get(id), shape = shapes.get(part?.shapeId);
    if (!frameSides.includes(side) || !part || !shape?.params ||
        !['rectangle', 'square'].includes(shape.type) || angleOf(part) % 90) return null;
    const { size, w = size, h = size } = shape.params;
    const scale = geo.pieceScale(part);
    const [width, height] = angleOf(part) % 180 ? [h, w] : [w, h];
    sizes[side] = { w: width * scale, h: height * scale };
    parts[side] = part;
    remaining.delete(id);
  }
  const { left, top, width, height } = bounds;
  const x = sizes.left?.w || 0, y = sizes.top?.h || 0;
  if ((!x && !y) || x * 2 >= width || y * 2 >= height || (layer.endsFirst && (!x || !y))) return null;
  const strips = frameStrips(bounds, { x, y }, layer.endsFirst);
  if (strips.length !== Object.keys(parts).length) return null;
  for (const strip of strips) {
    const part = parts[strip.side], size = sizes[strip.side];
    if (!part || !measurements.sameSide(size.w, strip.w) || !measurements.sameSide(size.h, strip.h) ||
        !measurements.sameSide(part.x, left + strip.x) || !measurements.sameSide(part.y, top + strip.y)) return null;
  }
  const inside = { left: left + x, top: top + y, width: width - 2 * x, height: height - 2 * y };
  return { parts, inside, width, height, x, y, endsFirst: layer.endsFirst,
    sideHeight: sizes.left?.h, endWidth: sizes.top?.w };
}

// The core is an independent snapshot in the fitted definition. Its local
// axes undo the stored pose, so a draft or compound plan can be read and
// verified by the same code as an ordinary block. A cell's ids map covers
// both core and strips. No definition, scale or fabric is stored twice.
function frameOf(definition, shapes) {
  const plan = definition.construction;
  if (!geo.isPlainObject(plan) || Object.keys(plan).length !== 2 || !geo.isPlainObject(plan.core) ||
      !Array.isArray(plan.layers) || !plan.layers.length || plan.layers.length * 2 >= definition.parts.length) return null;
  const { core } = plan, { rotation, flipX, flipY, partIds } = core;
  if (![0, 90, 180, 270].includes(rotation) || ![1, -1].includes(flipX) || ![1, -1].includes(flipY) ||
      !Array.isArray(partIds) || !partIds.length || Object.keys(core).some(key =>
        !['rotation', 'flipX', 'flipY', 'partIds', 'construction'].includes(key))) return null;
  const remaining = partsById(definition), layers = [];
  if (remaining.size !== definition.parts.length) return null;
  const library = shapes instanceof Map ? shapes : new Map(shapes.map(s => [s.id, s]));
  let bounds = { left: 0, top: 0, width: definition.width, height: definition.height };
  for (let i = plan.layers.length - 1; i >= 0; i--) {
    const layer = resolveLayer(plan.layers[i], remaining, library, bounds);
    if (!layer) return null;
    bounds = layer.inside;
    layers.push(layer);
  }
  if (partIds.length !== remaining.size) return null;
  const width = rotation % 180 ? bounds.height : bounds.width;
  const height = rotation % 180 ? bounds.width : bounds.height;
  const inverse = { x: width / 2, y: height / 2, rotation: -flipX * flipY * rotation, flipX, flipY };
  const parts = [];
  for (const id of partIds) {
    const part = remaining.get(id);
    if (!part) return null;
    parts.push({ ...part, ...placedPart(definition, part, inverse) });
    remaining.delete(id);
  }
  const inner = { id: definition.id, name: definition.name, width, height, parts };
  if (Object.hasOwn(core, 'construction')) inner.construction = core.construction;
  return { core: inner, layers: layers.reverse() };
}

function partsOfEachPiece(definition, pieces) {
  if (pieces.length !== definition.parts.length) return null;
  const index = partIndex(definition), taken = new Set(), partOfPiece = [];
  for (const piece of pieces) {
    const link = piece.block;
    const i = link && link.id === definition.id ? index.get(link.part) : undefined;
    const part = definition.parts[i];
    if (!part || taken.has(i) || piece.shapeId !== part.shapeId) return null;
    taken.add(i);
    partOfPiece.push(part);
  }
  return partOfPiece;
}

function isIntact(definition, pieces) {
  const partOfPiece = partsOfEachPiece(definition, pieces);
  if (!partOfPiece || !partOfPiece.length) return false;
  const first = definition.parts[0];
  const placement = placementOf(definition, first, pieces[partOfPiece.indexOf(first)]);
  return pieces.every((piece, i) => liesAs(piece, lay(definition, partOfPiece[i], placement)));
}

function inPartOrder(members, index) {
  const n = members.length;
  if (n <= 1) return members.slice();
  const fallback = index.size;
  let sorted = true, prev = index.get(members[0].block.part);
  if (prev === undefined) prev = fallback;
  for (let i = 1; i < n; i++) {
    let rank = index.get(members[i].block.part);
    if (rank === undefined) rank = fallback;
    if (rank < prev) { sorted = false; break; }
    prev = rank;
  }
  if (sorted) return members;
  return members.slice().sort((a, b) => {
    const ra = index.get(a.block.part), rb = index.get(b.block.part);
    return (ra === undefined ? fallback : ra) - (rb === undefined ? fallback : rb);
  });
}

function placedBlocks(state) {
  const definitions = new Map(definitionsOf(state).map((d) => [d.id, d]));
  const groups = new Map();
  for (const piece of state.pieces) {
    const link = piece.block;
    const definition = link && definitions.get(link.id);
    if (!definition) continue;
    const key = groupKey(link), group = groups.get(key);
    if (group) group.members.push(piece);
    else groups.set(key, { definition, placedId: link.placed, members: [piece] });
  }
  const indexes = new Map(), found = new Map();
  for (const [key, { definition, placedId, members }] of groups) {
    if (!indexes.has(definition)) indexes.set(definition, partIndex(definition));
    found.set(key, { definition, placedId, pieces: inPartOrder(members, indexes.get(definition)) });
  }
  return found;
}

// A detached design can carry part links without a layout. Infer each
// placement once from its first known part, keeping the original order.
function turnsFromLinks(state) {
  const turns = new Map(), definitions = definitionsOf(state);
  if (!definitions.length || !Array.isArray(state.pieces)) return turns;
  const byDef = new Map(definitions.map((d) => [d.id, { definition: d, parts: partsById(d) }]));
  for (const p of state.pieces) {
    const link = p.block;
    if (!link) continue;
    const entry = byDef.get(link.id), part = entry?.parts.get(link.part);
    if (!part) continue;
    const key = groupKey(link);
    if (!turns.has(key)) turns.set(key, placementOf(entry.definition, part, p).rotation);
  }
  return turns;
}

function blockTurnOf(state) {
  const rawGrids = state?.layout?.centre?.grids;
  if (Array.isArray(rawGrids)) {
    let grids;
    return (piece) => {
      const origin = piece?.origin;
      if (origin?.kind !== PART_KIND) return 0;
      grids ??= new Map(rawGrids.map((grid) => [grid.id, grid]));
      const copy = grids.get(origin.node)?.cells[origin.cell]?.copy;
      return copy ? copy.rotation : 0;
    };
  }
  let turns;
  return (piece) => {
    if (!piece?.block) return 0;
    turns ??= turnsFromLinks(state);
    return turns.get(groupKey(piece.block)) || 0;
  };
}

// Finished measures for the edge pieces, shared by layout and the cutting chart.
function settingTriangleSizes(blockWidth) {
  const side = blockWidth * Math.SQRT2;
  return { side, corner: side / 2 };
}

function onPointLaying(box, { across, down }) {
  const sizes = settingTriangleSizes(box.w);
  const d = sizes.side, width = across * d, height = down * d, inset = d / 4;
  const block = (x, y) => ({ placement: { x, y, rotation: ON_POINT_TURN, flipX: 1, flipY: 1 } });
  const cells = [];
  for (let row = 0; row < down; row++) {
    for (let i = 0; i < across; i++) cells.push(block((i + 0.5) * d, (row + 0.5) * d));
    if (row + 1 < down) for (let i = 1; i < across; i++) cells.push(block(i * d, (row + 1) * d));
  }
  const side = (x, y, rotation) => ({ kind: SIDE_TRIANGLE, size: d, x, y, rotation });
  const corner = (x, y, rotation) => ({ kind: CORNER_TRIANGLE, size: sizes.corner, x, y, rotation });
  const along = (count, at) => Array.from({ length: count - 1 }, (_, k) => at((k + 1) * d));
  const triangles = [
    ...along(across, (x) => side(x, inset, 0)),
    ...along(down, (y) => side(width - inset, y, 90)),
    ...along(across, (x) => side(x, height - inset, 180)),
    ...along(down, (y) => side(inset, y, 270)),
    corner(inset, inset, 0), corner(width - inset, inset, 90), corner(width - inset, height - inset, 180), corner(inset, height - inset, 270),
  ];
  return { width: measurements.calculated(width), height: measurements.calculated(height), cells, triangles };
}

function coveringTurns(arrangement, definition) {
  if (arrangement === ON_POINT) return isSquareBlock(definition) ? [45, 135, 225, 315] : [];
  return isSquareBlock(definition) ? [0, 90, 180, 270] : [0, 180];
}

function coveringTurn(arrangement, definition, rotation) {
  const turn = coveringTurns(arrangement, definition).find((wanted) => areAnglesNear(rotation, wanted));
  return turn === undefined ? null : turn;
}

function coveringGrid(definition, rotation) {
  for (const arrangement of [STRAIGHT, ON_POINT]) {
    const turn = coveringTurn(arrangement, definition, rotation);
    if (turn !== null) return { arrangement, rotation: turn };
  }
  return null;
}

const hasNewPose = (after, before) =>
  after.shapeId !== before.shapeId || after.x !== before.x || after.y !== before.y ||
  geo.normAngle(angleOf(after)) !== geo.normAngle(angleOf(before)) ||
  flipOf(after.flipX) !== flipOf(before.flipX) || flipOf(after.flipY) !== flipOf(before.flipY) ||
  geo.pieceScale(after) !== geo.pieceScale(before);

// Only the displacement between canvas marks belongs to the edit. Undo
// the copy's turn and flips on that vector, leaving the precise local
// centre intact when a patch turns or flips in place.
function partFromPiece(definition, part, piece, placement) {
  const { rotation, flipX, flipY } = placement;
  const fx = flipOf(flipX), fy = flipOf(flipY);
  const before = lay(definition, part, placement);
  const move = [piece.x - before.x, piece.y - before.y];
  const [dx, dy] = geo.rotateAround(move, [0, 0], -rotation);
  const magnitude = Math.max(Math.abs(piece.x) + Math.abs(before.x), Math.abs(piece.y) + Math.abs(before.y));
  const next = {
    ...part,
    shapeId: piece.shapeId,
    x: part.x + fx * measurements.calculated(dx, magnitude),
    y: part.y + fy * measurements.calculated(dy, magnitude),
    rotation: geo.normAngle(fx * fy * (angleOf(piece) - rotation)),
    flipX: flipOf(piece.flipX) * fx,
    flipY: flipOf(piece.flipY) * fy,
    scale: geo.pieceScale(piece),
  };
  return next;
}

function isInsideBlock(definition, part, shapes) {
  const shape = shapes instanceof Map ? shapes.get(part.shapeId) : shapes.find((s) => s.id === part.shapeId);
  if (!shape) return true;
  const box = geo.bounds(geo.pieceWorldPoints(part, shape));
  return box.minX >= -NEAR && box.minY >= -NEAR && box.maxX <= definition.width + NEAR && box.maxY <= definition.height + NEAR;
}

function withoutShapeParts(blocks, shapeId) {
  const isOfShape = (part) => part.shapeId === shapeId;
  const holdsShape = (definition) => definition.parts.some(isOfShape);
  if (!(blocks || []).some(holdsShape)) return blocks;
  return blocks
    .map((definition) => (holdsShape(definition) ? { ...definition, parts: definition.parts.filter((part) => !isOfShape(part)) } : definition))
    .filter((definition) => definition.parts.length);
}

function scaledDefinitions(blocks, factor) {
  const scale = new measurements.DesignScale(factor);
  return blocks.map((definition) => ({
    ...definition,
    width: scale.apply(definition.width),
    height: scale.apply(definition.height),
    parts: definition.parts.map((part) => ({ ...part, x: scale.apply(part.x), y: scale.apply(part.y), scale: scale.apply(part.scale) })),
  }));
}

export const blockMath = {
  LIMITS,
  NEAR,
  NEAR_ANGLE,
  MAX_BLOCKS,
  isBlockCount,
  LAYOUT_PREFIX,
  PART_KIND,
  LOOSE_KIND,
  CELL_KIND,
  STRAIGHT,
  LAYOUTS,
  PINWHEEL_TURNS,
  ON_POINT,
  ON_POINT_TURN,
  SIDE_TRIANGLE,
  CORNER_TRIANGLE,
  isLoose,
  isSquare,
  isSquareBlock,
  isNameShortEnough,
  isBlockName,
  blockNames,
  framedConstruction,
  frameOf,
  frameStrips,
  areAnglesNear,
  definitionsOf,
  definitionById,
  definitionFrom,
  placedPart,
  lay,
  placementOf,
  isIntact,
  placedBlocks,
  blockTurnOf,
  settingTriangleSizes,
  onPointLaying,
  coveringTurn,
  coveringGrid,
  hasNewPose,
  partFromPiece,
  isInsideBlock,
  withoutShapeParts,
  scaledDefinitions,
};
