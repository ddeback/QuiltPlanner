/* Construction records reference part IDs. Source geometry and fabric
 * remain on the definition. A grid draft specifies the row order. Other
 * blocks can have compound units interspersed with individual patches. */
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

export const blockConstruction = { create, checked, valid };
