/* A draft unit is one square, half-square pair or hourglass. The block
 * designer and assembly renderer read the same poses from a saved definition. */

import { geo } from './geometry.js';
import { measurements } from './measurements.js';

const MAX_ACROSS = 12;
// Half a unit in the fourth decimal place, allowing for float error.
const { POSITION_TOLERANCE } = measurements;
const turns = [0, 90, 180, 270];
const types = ['square', 'hst', 'qst'];
const { min, max } = measurements.CANVAS_SIDE;

function divisions(size) {
  if (!Number.isFinite(size) || size < min || size > max) return [];
  const counts = [];
  for (let n = 1; n <= MAX_ACROSS; n++) {
    const ticks = 8 * size / n;
    if (Math.abs(ticks - Math.round(ticks)) < 1e-9) counts.push(n);
  }
  return counts;
}

// Patch bounding-box centres in a 1 × 1 cell. The QST shape's size is its
// long edge, so its centre is a quarter of the way in from that edge.
const quarterCentres = [[0.5, 0.25], [0.75, 0.5], [0.5, 0.75], [0.25, 0.5]];
function patches({ type, rotation, primary, secondary }) {
  if (type === 'square') return [{ type, x: 0.5, y: 0.5, rotation, fabricId: primary }];
  const offsets = type === 'hst' ? [0, 180] : turns;
  return offsets.map((offset, i) => {
    const turn = (rotation + offset) % 360;
    const [x, y] = type === 'hst' ? [0.5, 0.5] : quarterCentres[turn / 90];
    return { type, x, y, rotation: turn, fabricId: i % 2 ? secondary : primary };
  });
}

// A reflected triangle can occupy the same space as a rotated one. Keep
// the original flips and print placement when reopening a grid for editing.
function flipTurn(type, { flipX, flipY }) {
  if (type === 'square') return 0;
  if (type === 'qst') return flipY === -1 ? 180 : 0;
  if (flipX === -1) return flipY === -1 ? 180 : 90;
  return flipY === -1 ? 270 : 0;
}

// Read the visible geometry, independent of part ids, drawing order between
// units or library shape names. A complete unit uses every expected pose
// once. For an hourglass the two pairs must each use opposite edges.
function readUnit(group, side, ordered) {
  const [first] = group;
  if (!first) return null;
  const { type, rotation } = first, primary = first.part.fabricId;
  const other = type === 'hst' ? 180 : 90;
  const secondary = type === 'square' ? null : group.find((p) => p.rotation === (rotation + other) % 360)?.part.fabricId;
  if (type !== 'square' && (!secondary || primary === secondary)) return null;
  const unit = { type, rotation, primary, secondary }, expected = patches(unit);
  if (group.length !== expected.length) return null;
  const placements = [];
  for (const patch of expected) {
    const found = group.find((p) => p.type === type && p.rotation === patch.rotation);
    // A quarter of an odd number of eighths lies exactly halfway between
    // the two four-place positions the linked definition can store.
    if (!found || found.part.fabricId !== patch.fabricId ||
        Math.abs(found.x - patch.x) * side > POSITION_TOLERANCE || Math.abs(found.y - patch.y) * side > POSITION_TOLERANCE) return null;
    const { flipX = 1, flipY = 1, fill = {} } = found.part;
    ordered.push(found.part);
    placements.push({ flipX, flipY, fill });
  }
  if (placements.some((p) => p.flipX !== 1 || p.flipY !== 1 || Object.keys(p.fill).length))
    unit.placements = structuredClone(placements);
  return unit;
}

function decode(definition, shapes) {
  if (!definition?.parts?.length || definition.parts.length > 4 * MAX_ACROSS ** 2 || !Array.isArray(shapes) ||
      !Number.isFinite(definition.width) || !Number.isFinite(definition.height) ||
      Math.abs(definition.width - definition.height) > 1e-9)
    return null;
  const size = geo.round(definition.width), byId = new Map(shapes.map((s) => [s.id, s]));
  let across, side, groups;
  for (const part of definition.parts) {
    const shape = byId.get(part.shapeId);
    if (!shape?.params || !part.fabricId) return null;
    const rectangle = shape.type === 'rectangle' && shape.params.w === shape.params.h;
    const type = rectangle ? 'square' : shape.type;
    if (!types.includes(type)) return null;
    const length = (rectangle ? shape.params.w : shape.params.size) * geo.pieceScale(part);
    if (!groups) {
      across = Math.round(size / length);
      if (!divisions(size).includes(across)) return null;
      side = size / across;
      groups = Array.from({ length: across * across }, () => []);
    }
    const rotation = geo.normAngle((part.rotation ?? 0) + flipTurn(type, part));
    const x = part.x / side, y = part.y / side;
    if (!turns.includes(rotation) || !Number.isFinite(length) || Math.abs(length - side) > 1e-6 ||
        !(x >= 0 && x < across && y >= 0 && y < across)) return null;
    const col = Math.floor(x), row = Math.floor(y);
    groups[row * across + col].push({ type, rotation, x: x - col, y: y - row, part });
  }
  const ordered = [], cells = groups.map((group) => readUnit(group, side, ordered));
  return cells.every(Boolean) ? { draft: { size, across, cells }, ordered } : null;
}

const read = (definition, shapes) => decode(definition, shapes)?.draft || null;

export const draftUnits = { MAX_ACROSS, turns, types, divisions, patches, flipTurn, decode, read };
