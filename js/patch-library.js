/* Library reconciliation for imported patches. Work with detached records until
 * the caller publishes the whole change. Matching by colour alone is only for
 * samples and sampled colours, never a copied fabric with a purchasing unit. */

import { blockMath } from './block-math.js';
import { editCore } from './edit-core.js';
import { layout } from './layout.js';
import { measurements } from './measurements.js';
import { recordChecks } from './record-checks.js';
import { sameValue } from './record-values.js';

// The caller supplies its own colour test (exact sample hex or a Lab distance).
function solids(fabrics, uid) {
  const known = fabrics.slice(), made = [];
  function findOrMake(matches, nameOf, color) {
    const match = known.find((f) => f.kind === 'color' && matches(f.color));
    if (match) return match;
    const taken = new Set(known.map((f) => f.name)), base = nameOf();
    let name = base;
    for (let n = 2; taken.has(name); n++) name = base + ' ' + n;
    const fabric = { id: editCore.freshRecordId('fab', known, uid), name, kind: 'color', color };
    known.push(fabric);
    made.push(fabric);
    return fabric;
  }
  return { findOrMake, made };
}

const sameRecord = (a, b) => sameValue(a, { ...b, id: a.id });

// Project only the interchangeable Format 3 spellings for comparison. Keep
// each original record for insertion, including its name, stock and outline.
function fabricForMatch(fabric) {
  const fields = recordChecks.withoutDefaultUnit(fabric);
  return fields.kind === 'color' ? { ...fields, color: recordChecks.colourKey(fields.color) } : fields;
}

// A rename changes the library record, but leaves the cutting geometry
// of a patch in place. Preserve the type even for identical sampled points.
function shapeGeometry({ id, name, ...shape }) {
  if (shape.type === 'custom' && shape.params === undefined) shape.params = null;
  return shape;
}

const sameFabric = (a, b) => sameRecord(fabricForMatch(a), fabricForMatch(b));
const sameShape = (a, b) => a.name === b.name && sameValue(shapeGeometry(a), shapeGeometry(b));

// Only the fields scaled by blockMath.scaledDefinitions can accumulate
// resize noise. Keep part ids, drawing order, print placement, cutting
// policy and construction exact, even when the local block id differs.
const { sameCalculated } = measurements;
function samePart({ x, y, scale, ...a }, { x: u, y: v, scale: factor, ...b }) {
  return sameCalculated(x, u) && sameCalculated(y, v) && sameCalculated(scale, factor) && sameValue(a, b);
}

function sameBlock({ width, height, parts, ...a }, { width: w, height: h, parts: other, ...b }) {
  return sameCalculated(width, w) && sameCalculated(height, h) && parts.length === other.length &&
    sameRecord(a, b) && parts.every((part, i) => samePart(part, other[i]));
}

// A record's local id isn't its identity across projects. Prefer the original
// id on a tie so duplicate, deliberately separate swatches stay separate.
function resolveRecords(source, destination, prefix, uid, matches) {
  const known = new Map(destination.map((entry) => [entry.id, entry])), ids = new Map(), made = [];
  // Reserve exact id matches first. Two identical prints can represent two
  // independent stocks, and two identical definitions can be edited separately.
  for (const record of source) {
    const candidate = known.get(record.id);
    if (candidate && matches(candidate, record)) {
      ids.set(record.id, record.id);
      known.delete(record.id);
    }
  }
  for (const record of source) {
    if (ids.has(record.id)) continue;
    const target = destination.find((other) => known.has(other.id) && matches(other, record));
    if (target) {
      known.delete(target.id);
      ids.set(record.id, target.id);
    } else {
      const id = editCore.freshRecordId(prefix, destination.concat(made), uid);
      made.push({ ...structuredClone(record), id });
      ids.set(record.id, id);
    }
  }
  return { ids, made };
}

// One snapshot per referenced record, even when hundreds of pieces share a
// print. Only complete placements keep a link. A partial selection is loose.
function capture(state, selected, groups) {
  const linked = new Set(groups.flatMap((g) => g.pieces));
  const blockIds = new Set(groups.map((g) => g.definition.id));
  const shapeIds = new Set(), fabricIds = new Set();
  const pieces = selected.map((piece) => {
    const { block, ...copy } = piece;
    if (linked.has(piece)) copy.block = block;
    const outline = editCore.layoutOutline(state, piece.shapeId);
    if (outline) copy.outline = outline;
    else shapeIds.add(piece.shapeId);
    if (piece.fabricId != null) fabricIds.add(piece.fabricId);
    return copy;
  });
  return structuredClone({
    pieces,
    shapes: layout.libraryOf(state.shapes).filter((s) => shapeIds.has(s.id)),
    fabrics: state.fabrics.filter((f) => fabricIds.has(f.id)),
    blocks: state.blocks.filter((b) => blockIds.has(b.id)),
  });
}

// A missing source record must never silently bind to a destination record
// with a coincidentally equal id. Check parts as well as the visible patches.
function missing(source) {
  const shapes = new Set(source.shapes.map((s) => s.id)), fabrics = new Set(source.fabrics.map((f) => f.id));
  const blocks = new Set(source.blocks.map((b) => b.id));
  for (const p of [...source.pieces, ...source.blocks.flatMap((b) => b.parts)]) {
    if (!p.outline && !shapes.has(p.shapeId)) return 'shape ' + (p.shapeId || 'for a patch');
    if (p.fabricId != null && !fabrics.has(p.fabricId)) return 'fabric ' + p.fabricId;
    if (p.block && !blocks.has(p.block.id)) return 'block ' + p.block.id;
  }
  return null;
}

function resolveShapes(state, source, uid) {
  return resolveRecords(source.shapes, layout.libraryOf(state.shapes), 'shp', uid, sameShape);
}

function resolve(state, source, uid) {
  const absent = missing(source);
  if (absent) return { ok: false, message: 'Cannot paste. The copied selection is missing a ' + absent + '.' };
  const shapes = resolveShapes(state, source, uid);
  const fabrics = resolveRecords(source.fabrics, state.fabrics, 'fab', uid, sameFabric);
  const remap = (p) => ({
    ...p, shapeId: p.outline ? p.shapeId : shapes.ids.get(p.shapeId),
    fabricId: p.fabricId == null ? null : fabrics.ids.get(p.fabricId),
  });
  const definitions = source.blocks.map((b) => ({ ...b, parts: b.parts.map(remap) }));
  const blocks = resolveRecords(definitions, state.blocks, 'blk', uid, sameBlock);
  if (state.blocks.length + blocks.made.length > blockMath.LIMITS.definitions)
    return { ok: false, message: 'There is no room for another block definition in this quilt.' };
  const pieces = source.pieces.map((p) => {
    const copy = remap(p);
    if (p.block) copy.block = { ...p.block, id: blocks.ids.get(p.block.id) };
    return copy;
  });
  return { ok: true, pieces, shapes: shapes.made, fabrics: fabrics.made, blocks: blocks.made };
}

export const patchLibrary = { capture, missing, resolve, resolveShapes, sameRecord, sameFabric, shapeGeometry, solids };
