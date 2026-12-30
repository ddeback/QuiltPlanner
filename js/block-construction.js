/* Construction records reference part IDs. Source geometry and fabric
 * remain on the definition. A grid draft specifies the row order. Other
 * blocks can have compound units interspersed with individual patches. */
import { orientation } from './orientation.js';
import { compoundJoins } from './compound-joins.js';
import { blockMath } from './block-math.js';
import { definitionUnits as groups } from './unit-geometry.js';
import { draftUnits } from './draft-units.js';
import { geo } from './geometry.js';

const partCount = Object.freeze({ hst: 2, qst: 4, geese: 3, split: 3, patch: 1 });

// Only the operation creating a new definition can assign a construction
// order from geometry. Opening a freeform block never makes it a draft.
function create(block, shapes) {
  const library = shapes instanceof Map ? shapes : new Map(shapes.map(s => [s.id, s]));
  if (block.construction) return checked(block, library);
  const draft = draftUnits.withConstruction(block, library);
  if (draft.construction) return draft;
  const byPart = new Map();
  for (const { type, pieceIds } of groups(block.parts, library)) {
    const unit = { type, partIds: pieceIds };
    for (const id of pieceIds) byPart.set(id, unit);
  }
  if (!byPart.size) return block;
  const units = new Set(block.parts.map(({ id }) => byPart.get(id) ?? { type: 'patch', partIds: [id] }));
  const construction = { units: [...units] };
  const rows = compoundJoins.rows(block, library, construction.units);
  if (rows) construction.rows = rows;
  return { ...block, construction };
}

function valid(block, shapes) {
  const plan = block.construction;
  if (!geo.isPlainObject(plan)) return false;
  if (Object.hasOwn(plan, 'core')) {
    const frame = blockMath.frameOf(block, shapes);
    if (!frame) return false;
    const { core } = frame;
    // All layers belong to the same frame. Its optional inner plan is
    // an ordinary draft or compound, never another frame.
    return !Object.hasOwn(core, 'construction') || (!core.construction?.core && valid(core, shapes));
  }
  if (Object.hasOwn(plan, 'across')) return draftUnits.validConstruction(block, shapes);
  if (Object.keys(plan).some(k => k !== 'units' && k !== 'rows') || !Array.isArray(plan.units) ||
      !plan.units.length || plan.units.length > block.parts.length) return false;
  const membership = new Map(), ids = new Set(block.parts.map(p => p.id));
  let compounds = 0;
  for (const unit of plan.units) {
    if (!geo.isPlainObject(unit) || Object.keys(unit).length !== 2 || typeof unit.type !== 'string' ||
        !Object.hasOwn(partCount, unit.type) || !Array.isArray(unit.partIds) ||
        unit.partIds.length !== partCount[unit.type]) return false;
    if (unit.type !== 'patch') compounds++;
    for (const id of unit.partIds) {
      if (!ids.delete(id)) return false;
      membership.set(id, unit);
    }
  }
  if (ids.size || !compounds) return false;
  if (Object.hasOwn(plan, 'rows') && !compoundJoins.valid(block, shapes)) return false;
  const found = groups(block.parts, shapes, membership);
  return found.length === compounds && found.every(({ type, pieceIds }) => membership.get(pieceIds[0]).type === type);
}

function checked(block, shapes) {
  if (!Object.hasOwn(block, 'construction') || valid(block, shapes)) return block;
  const { construction, ...freeform } = block;
  return freeform;
}

// A reflection reverses clockwise order in an hourglass. Keep the same
// first triangle and the same four IDs. Never infer new membership when
// moving a part, or repair an invalid plan supplied by a file or a paste.
function afterReflection(block, previous, shapes) {
  const { construction } = block, { core } = construction;
  const plan = core ? core.construction : construction;
  if (!plan?.across) return null;
  const { hand } = orientation;
  const before = new Map(previous.parts.map(p => [p.id, hand(p)]));
  const reflected = new Set(block.parts.filter(p => hand(p) === -before.get(p.id)).map(p => p.id));
  if (reflected.size < 4) return null;
  const units = plan.units.map(unit => {
    if (unit.type !== 'qst' || !unit.partIds.every(id => reflected.has(id))) return unit;
    const [first, ...rest] = unit.partIds;
    return { ...unit, partIds: [first, ...rest.reverse()] };
  });
  const draft = { ...plan, units };
  const next = { ...block, construction: core ? { ...construction, core: { ...core, construction: draft } } : draft };
  return valid(next, shapes) ? next : null;
}

export const blockConstruction = { create, checked, valid, afterReflection };
