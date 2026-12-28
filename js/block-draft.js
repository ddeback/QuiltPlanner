/* Author unit membership with the parts. A draft already knows its exact
 * size and sewing order, even when the canvas rounds a triangle centre. */

import { blockLibrary } from './block-library.js';
import { blockMath } from './block-math.js';
import { cutPlan } from './cut-plan.js';
import { draftUnits } from './draft-units.js';
import { geo } from './geometry.js';
import { gridEdits } from './grid-edits.js';
import { measurements } from './measurements.js';
import { recordChecks } from './record-checks.js';
import { sameValue } from './record-values.js';

const { MAX_ACROSS, turns, types, divisions, patches, flipTurn, matchesPosition, decode, read } = draftUnits;
const { min, max } = measurements.CANVAS_SIDE;

// A half-square triangle's right angle starts at the upper left. An
// hourglass's first triangle has its long edge at the top. Reflect that
// reference corner or edge, then reverse the sense of the original turn.
function paint(cells, across, index, unit, symmetry = 'none') {
  if (!Number.isInteger(across) || across < 1 || across > MAX_ACROSS || cells.length !== across * across ||
      !Number.isInteger(index) || index < 0 || index >= cells.length) throw new Error('Choose a cell in the draft.');
  const result = cells.slice(), row = Math.floor(index / across), col = index % across;
  const otherRow = across - 1 - row, otherCol = across - 1 - col;
  const horizontal = col !== otherCol && (symmetry === 'horizontal' || symmetry === 'four');
  const vertical = row !== otherRow && (symmetry === 'vertical' || symmetry === 'four');
  const corner = unit?.type === 'hst' ? 90 : 0, rotation = unit?.rotation ?? 0;
  function place(r, c, turn) {
    result[r * across + c] = unit ? { ...unit, rotation: geo.normAngle(turn) } : null;
  }
  place(row, col, rotation);
  if (horizontal) place(row, otherCol, corner - rotation);
  if (vertical) place(otherRow, col, corner + 180 - rotation);
  if (horizontal && vertical) place(otherRow, otherCol, rotation + 180);
  return result;
}

// The brush supplies colours and a turn. Match each patch to its recorded
// member in the cell. Turns keep the cutting policy, but a print only
// stays on the same fabric in the same pose.
function reconcile(unit, original = unit) {
  const sameType = original.type === unit.type;
  const previous = original.placements && sameType && original.rotation === unit.rotation ? patches(original) : [];
  const parts = patches(unit).map(({ x, y, rotation, fabricId }, i) => {
    const placement = previous[i]?.fabricId === fabricId ? original.placements?.[i] : null;
    const { flipX = 1, flipY = 1, fill = {} } = placement || {};
    // A replacement must still span an exact cell.
    const exact = sameType ? original.exactCuts?.[i] : original.exactCuts?.some(Boolean);
    return { x, y, rotation: geo.normAngle(rotation - flipTurn(unit.type, { flipX, flipY })),
      flipX, flipY, fabricId, fill, ...(exact ? { exactCut: true } : {}) };
  });
  return { sameType, parts };
}

// Only turning an hourglass can move a patch within its unit. Keep stored
// coordinates when they just differ by file rounding, and keep the original
// shape, scale and any omitted optional fill.
function revisePart(old, { x, y, rotation, flipX, flipY, fabricId, fill }) {
  const next = { ...old, rotation, flipX, flipY, fabricId };
  if (old.fill || Object.keys(fill).length) next.fill = fill;
  if (!matchesPosition(old.x, x, old.scale) || !matchesPosition(old.y, y, old.scale)) {
    next.x = x;
    next.y = y;
  }
  return sameValue(old, next) ? old : next;
}

function checkUnit(unit, palette) {
  if (!unit || !types.includes(unit.type)) throw new Error('Fill every cell with a square, HST or hourglass.');
  const { type, primary, secondary, rotation } = unit;
  if (!turns.includes(rotation)) throw new Error('Turn each unit in 90° steps.');
  if (!palette.has(primary)) throw new Error('Choose a fabric for every unit.');
  if (type !== 'square' && (!palette.has(secondary) || primary === secondary))
    throw new Error('Choose two different fabrics for an HST or hourglass.');
}

function build({ name, size, across, cells, fabrics }, existing, members) {
  if (typeof name !== 'string' || !blockMath.isBlockName(name.trim()))
    throw new Error('Give the block a name of 1 to ' + blockMath.LIMITS.nameLength + ' characters.');
  if (!Number.isFinite(size) || size < min || size > max)
    throw new Error('Choose a finished size from ' + min + '″ to ' + max + '″.');
  if (!divisions(size, existing).includes(across))
    throw new Error('Choose a grid with units that fall on ⅛″ ruler marks.');
  if (!Array.isArray(cells) || cells.length !== across * across) throw new Error('Fill the whole grid before saving.');
  const palette = new Set(Array.isArray(fabrics) ? fabrics.map((f) => f.id).filter(recordChecks.isOwnId) : []);
  const parts = [], units = [], shapes = new Map(), side = size / across;
  // Reserve every existing local id, including those in later units.
  const reserved = new Set(members?.flat().map((p) => p.id)), replacements = [];
  let serial = 1;
  function nextId() {
    while (reserved.has('p' + serial)) serial++;
    return 'p' + serial++;
  }
  // Shape vertices are rounded to drawing precision. If that moves a
  // triangle's midpoint, scale a 1″ template so later enlargements keep
  // the four hourglass tips together.
  const shapeSide = geo.round(side / 2) === side / 2 ? side : 1;
  function shapeFor(type) {
    if (!shapes.has(type)) {
      const params = { size: shapeSide }, label = geo.SHAPE_TYPES[type].label;
      shapes.set(type, { id: 'draft_' + type, type, params, points: geo.buildShape(type, params),
        name: label + ' ' + cutPlan.formatTarget(shapeSide) });
    }
    return shapes.get(type).id;
  }
  const sameGrid = existing?.across === across;
  for (const [index, unit] of cells.entries()) {
    checkUnit(unit, palette);
    const { type } = unit;
    const row = Math.floor(index / across), col = index % across, partIds = [];
    const plan = reconcile(unit, sameGrid ? existing.cells?.[index] : undefined);
    const group = sameGrid ? members?.[index] : null;
    for (const [i, patch] of plan.parts.entries()) {
      const old = plan.sameType && group?.[i];
      const pose = { ...patch, x: (col + patch.x) * side, y: (row + patch.y) * side };
      const part = old ? revisePart(old, pose) :
        { ...pose, id: nextId(), shapeId: shapeFor(type), scale: side / shapeSide };
      partIds.push(part.id);
      parts.push(part);
    }
    units.push({ type, partIds });
    if (group && !plan.sameType) replacements.push({ before: group.map((p) => p.id), after: partIds });
  }
  // With different divisions the whole block is the only common footprint.
  if (members && !sameGrid) replacements.push({ before: [...reserved], after: parts.map((p) => p.id) });
  const definition = { id: 'blk_library', name: name.trim(), width: size, height: size, parts, construction: { across, units } };
  return { definition, shapes: [...shapes.values()], fabrics, replacements };
}

const entry = (input, existing) => blockLibrary.fromDefinition(build(input, existing));

function updateLinked(state, blockId, input, uid) {
  const copies = gridEdits.linkedCopies(state, blockId);
  if (!copies.ok) return copies;
  const source = blockMath.definitionById(state.blocks, blockId);
  const decoded = decode(source, state.shapes);
  if (!decoded) return { ok: false, message: 'Choose an editable linked block.' };
  const { draft: before, members } = decoded;
  if (input.size !== before.size) return { ok: false, message: 'Keep the original size to update linked copies, or save a variation.' };
  const draft = build({ ...input, fabrics: state.fabrics }, before, members);
  return gridEdits.rebuildLinked(state, source, copies.targets, draft, uid);
}

export const blockDraft = { divisions, paint, patches, entry, read, updateLinked };
