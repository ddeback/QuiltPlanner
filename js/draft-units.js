// @ts-check
/* Construction records the sewing order, independently of drawing order.
 * Geometry, fabrics, print placement and size always come from the parts. */

import { geo } from './geometry.js';
import { measurements } from './measurements.js';

/** @typedef {'square'|'hst'|'qst'} UnitType */
/** @typedef {{type:UnitType, partIds:string[]}} ConstructionUnit */
/** @typedef {{across:number, units:ConstructionUnit[]}} BlockConstruction */
/** @typedef {{flipX?:number, flipY?:number, fill?:object}} PrintPlacement */
/** @typedef {PrintPlacement & {id:string, shapeId:string, x:number, y:number, scale?:number, rotation?:number, fabricId:string|null, exactCut?:true}} BlockPart */
/** @typedef {{id:string, name:string, width:number, height:number, parts:BlockPart[], construction?:BlockConstruction}} BlockDefinition */
/** @typedef {{id:string, type:string, params:{size?:number, w?:number, h?:number}|null}} Shape */
/** @typedef {Shape[]|Map<string, Shape>} Shapes */
/** @typedef {{part:BlockPart, type:UnitType, length:number, rotation:number}} Pose */
/** @typedef {{type:UnitType, rotation:number, primary:string, secondary:string|null, placements?:PrintPlacement[], exactCuts?:boolean[]}} DraftUnit */
/** @typedef {{size:number, across:number, cells:DraftUnit[]}} Draft */

const MAX_ACROSS = 12;
const { POSITION_TOLERANCE, EPS } = measurements;
const turns = [0, 90, 180, 270];
const offsets = { square: [0], hst: [0, 180], qst: turns };
const types = Object.keys(offsets);
const { min, max } = measurements.CANVAS_SIDE;

// New grids start on ruler marks. A resized block can still be edited at
// its current grid and size, without rounding its units to fit the ruler.
/** @param {number} size @param {Draft} [existing] */
function divisions(size, existing) {
  if (!Number.isFinite(size) || size < min || size > max) return [];
  const counts = [];
  for (let n = 1; n <= MAX_ACROSS; n++) {
    const ticks = 8 * size / n;
    if (Math.abs(ticks - Math.round(ticks)) < 1e-9 ||
        (existing?.size === size && existing.across === n)) counts.push(n);
  }
  return counts;
}

// Patch bounding-box centres in a 1 × 1 cell. The QST shape's size is its
// long edge, so its centre is a quarter of the way in from that edge.
const quarterCentres = [[0.5, 0.25], [0.75, 0.5], [0.5, 0.75], [0.25, 0.5]];
/** @param {UnitType} type @param {number} rotation */
function positions(type, rotation) {
  return offsets[type].map((offset) => {
    const turn = (rotation + offset) % 360;
    const [x, y] = type === 'qst' ? quarterCentres[turn / 90] : [0.5, 0.5];
    return { type, x, y, rotation: turn };
  });
}

/** @param {DraftUnit} unit */
function patches({ type, rotation, primary, secondary }) {
  return positions(type, rotation).map((patch, i) => ({ ...patch, fabricId: i % 2 ? secondary : primary }));
}

// A reflected triangle can occupy the same space as a rotated one. Keep
// the original flips and print placement when reopening a grid for editing.
/** @param {UnitType} type @param {PrintPlacement} part */
function flipTurn(type, { flipX, flipY }) {
  if (type === 'square') return 0;
  if (type === 'qst') return flipY === -1 ? 180 : 0;
  if (flipX === -1) return flipY === -1 ? 180 : 90;
  return flipY === -1 ? 270 : 0;
}

/** @param {string} type @returns {type is UnitType} */
const isUnitType = (type) => types.includes(type);

/** @param {BlockPart} part @param {Shape|undefined} shape @returns {Pose|null} */
function pose(part, shape) {
  if (!shape?.params || !Number.isFinite(part.x) || !Number.isFinite(part.y)) return null;
  const rectangle = shape.type === 'rectangle' && shape.params.w === shape.params.h;
  const type = rectangle ? 'square' : shape.type;
  const { rotation = 0, flipX = 1, flipY = 1, scale = 1 } = part;
  const side = rectangle ? shape.params.w : shape.params.size;
  if (!isUnitType(type) || !side || !Number.isFinite(side) || side <= 0 || !Number.isFinite(scale) || scale <= 0 ||
      ![1, -1].includes(flipX) || ![1, -1].includes(flipY) || !Number.isFinite(rotation) || rotation % 90 !== 0) return null;
  const length = side * scale;
  return { part, type, length, rotation: geo.normAngle(rotation + flipTurn(type, part)) };
}

// Only creating a new block from loose patches needs grouping.
// The first patch in drawing order supplies the primary fabric. The rest
// follow clockwise. The same geometry checks apply to these proposed IDs
// as to an authored grid.
/** @param {Map<string, Pose>} poses @param {number} size @returns {BlockConstruction|null} */
function infer(poses, size) {
  const first = poses.values().next().value;
  if (!first) return null;
  const across = Math.round(size / first.length);
  // These patches already exist and may have been resized between ruler
  // marks. Verify the complete geometry below, as for a saved draft.
  if (size < min || size > max || across < 1 || across > MAX_ACROSS) return null;
  const side = size / across;
  /** @type {Pose[][]} */
  const groups = Array.from({ length: across ** 2 }, () => []);
  for (const p of poses.values()) {
    const col = Math.floor(p.part.x / side), row = Math.floor(p.part.y / side);
    if (col < 0 || col >= across || row < 0 || row >= across) return null;
    groups[row * across + col].push(p);
  }
  const units = [];
  for (const group of groups) {
    if (!group.length || group.length > 4) return null;
    const { type, rotation } = group[0];
    group.sort((a, b) => (a.rotation - rotation + 360) % 360 - (b.rotation - rotation + 360) % 360);
    units.push({ type, partIds: group.map((p) => p.part.id) });
  }
  return { across, units };
}

// An odd number of eighths puts two quarter centres between four-place
// marks. A canvas selection can have either neighbouring mark. On enlargement
// also accept that exact source mark scaled with its patch.
/** @param {number} actual @param {number} ideal @param {number} scale */
function matchesPosition(actual, ideal, scale = 1) {
  if (Math.abs(actual - ideal) <= POSITION_TOLERANCE) return true;
  if (scale <= 1) return false;
  const source = geo.round(actual / scale);
  return measurements.sameSide(source * scale, actual) && Math.abs(source - ideal / scale) <= POSITION_TOLERANCE;
}

// A unit consumes its own part IDs once. Validate its geometry without
// consulting the palette. Removing a fabric need not break a seam.
/** @param {ConstructionUnit} record @param {number} index @param {number} across @param {number} side
 * @param {Map<string, Pose>} remaining */
function groupOf(record, index, across, side, remaining) {
  if (!geo.isPlainObject(record) || Object.keys(record).length !== 2) return null;
  const { type, partIds } = record;
  if (!types.includes(type) || !Array.isArray(partIds) || partIds.length !== offsets[type].length) return null;
  const first = remaining.get(partIds[0]);
  if (!first) return null;
  const col = index % across, row = Math.floor(index / across), group = [];
  for (const [i, expected] of positions(type, first.rotation).entries()) {
    const found = remaining.get(partIds[i]);
    if (!found || found.type !== type || found.rotation !== expected.rotation || Math.abs(found.length - side) > EPS) return null;
    const { part } = found, scale = type === 'qst' ? part.scale : 1;
    if (!matchesPosition(part.x, (col + expected.x) * side, scale) ||
        !matchesPosition(part.y, (row + expected.y) * side, scale)) return null;
    remaining.delete(part.id);
    group.push(found);
  }
  return group;
}

// Block Studio edits two-colour units. An editable hourglass needs equal
// fabrics on opposite edges. The assembly guide can use the full group.
/** @param {Pose[]} group @returns {DraftUnit|null} */
function readUnit(group) {
  const [{ type, rotation }] = group;
  const primary = group[0].part.fabricId, secondary = group[1]?.part.fabricId ?? null;
  if (!primary || (type !== 'square' && (!secondary || primary === secondary))) return null;
  if (group.some(({ part }, i) => part.fabricId !== (i % 2 ? secondary : primary))) return null;
  /** @type {DraftUnit} */
  const unit = { type, rotation, primary, secondary };
  if (group.some(({ part }) => part.exactCut))
    unit.exactCuts = group.map(({ part }) => part.exactCut === true);
  const placements = group.map(({ part: { flipX = 1, flipY = 1, fill = {} } }) => ({ flipX, flipY, fill }));
  if (placements.some((p) => !geo.isPlainObject(p.fill))) return null;
  if (placements.some((p) => p.flipX !== 1 || p.flipY !== 1 || Object.keys(p.fill).length))
    unit.placements = structuredClone(placements);
  return unit;
}

/** @param {BlockDefinition} definition @param {Shapes} shapes */
function resolve(definition, shapes) {
  if (!Array.isArray(definition?.parts) || !definition.parts.length || definition.parts.length > 4 * MAX_ACROSS ** 2 ||
      !Number.isFinite(definition.width) || definition.width <= 0 || !Number.isFinite(definition.height) ||
      Math.abs(definition.width - definition.height) > 1e-9) return null;
  const byId = Array.isArray(shapes) ? new Map(shapes.map((s) => [s.id, s])) : shapes;
  if (!(byId instanceof Map)) return null;
  const size = definition.width;
  /** @type {Map<string, Pose>} */
  const remaining = new Map();
  for (const part of definition.parts) {
    if (!geo.isIdentifier(part?.id) || geo.isPrototypeName(part.id) || remaining.has(part.id)) return null;
    const p = pose(part, byId.get(part.shapeId));
    if (!p) return null;
    remaining.set(part.id, p);
  }
  // Never silently replace a bad reference by a nearby patch.
  const construction = Object.hasOwn(definition, 'construction') ? definition.construction : infer(remaining, size);
  if (!construction || !geo.isPlainObject(construction) || Object.keys(construction).length !== 2) return null;
  const { across, units } = construction;
  if (!Number.isInteger(across) || across < 1 || across > MAX_ACROSS ||
      !Array.isArray(units) || units.length !== across ** 2) return null;
  const groups = [];
  for (const [i, record] of units.entries()) {
    const group = groupOf(record, i, across, size / across, remaining);
    if (!group) return null;
    groups.push(group);
  }
  return remaining.size ? null : { construction, groups };
}

// A definition without authored units is freeform. Reading or printing
// never tries to discover units from the current drawing.
/** @param {BlockDefinition} definition @param {Shapes} shapes */
const resolveRecorded = (definition, shapes) => definition?.construction ? resolve(definition, shapes) : null;

/** @param {BlockDefinition} definition @param {Shapes} shapes */
function decode(definition, shapes) {
  const resolved = resolveRecorded(definition, shapes);
  if (!resolved) return null;
  const { construction, groups } = resolved, cells = [];
  for (const group of groups) {
    const unit = readUnit(group);
    if (!unit) return null;
    cells.push(unit);
  }
  const ordered = groups.flatMap((group) => group.map(({ part }) => part));
  return { draft: { size: definition.width, across: construction.across, cells }, ordered, construction };
}

/** @param {BlockDefinition} definition @param {Shapes} shapes @returns {Draft|null} */
const read = (definition, shapes) => decode(definition, shapes)?.draft || null;
/** @param {BlockDefinition} definition @param {Shapes} shapes */
const validConstruction = (definition, shapes) => Boolean(resolveRecorded(definition, shapes));

// Repair just the optional relationship. The definition and its placements
// remain usable even when a patch edit makes a grid no longer sewable.
/** @param {BlockDefinition} definition @param {Shapes} shapes @returns {BlockDefinition} */
function withConstruction(definition, shapes) {
  const decoded = resolve(definition, shapes);
  if (Object.hasOwn(definition, 'construction')) {
    if (decoded) return definition;
    const { construction, ...freeform } = definition;
    return freeform;
  }
  return decoded ? { ...definition, construction: decoded.construction } : definition;
}

export const draftUnits = { MAX_ACROSS, turns, types, divisions, patches, flipTurn, matchesPosition, resolveRecorded, decode, read, validConstruction, withConstruction };
