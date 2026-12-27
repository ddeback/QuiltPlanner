/* Structural undo and redo. The store installs a returned entry and rebuilds
 * its layout view. Cutting preferences and progress stay with the live quilt. */

import { layout } from './layout.js';
import { recordChecks } from './record-checks.js';
import { sameValue } from './record-values.js';

const { guideFieldsOf, withoutGuideFields, quiltFieldsOf } = recordChecks;
const LIMIT = 150;

const samePiecesAndLibraries = (a, b) =>
  sameValue(a.shapes, b.shapes) &&
  sameValue(a.fabrics, b.fabrics) &&
  sameValue(a.blocks, b.blocks) &&
  sameValue(a.layout, b.layout) &&
  sameValue(a.order, b.order);

const cloneShape = (shape) => ({
  ...shape,
  ...(shape.params ? { params: { ...shape.params } } : {}),
  ...(shape.points ? { points: shape.points.map(([x, y]) => [x, y]) } : {}),
});

// The lock protects positions, drawing order and referenced outlines. Fabric
// changes can rebuild a record with its fields in a different insertion order.
const FABRIC_FIELDS = new Set(['fabricId', 'fill', 'fabric', 'plainFabric', 'cornerFabric']);

function lockedLayout(entry) {
  if (entry.lockedLayout) return entry.lockedLayout;
  const used = new Set();
  function geometry(value) {
    if (Array.isArray(value)) return value.map(geometry);
    if (!value || typeof value !== 'object') return value;
    const record = Object.create(null);
    for (const [key, field] of Object.entries(value)) {
      if (FABRIC_FIELDS.has(key) || key === 'construction') continue;
      if (key === 'shapeId') used.add(field);
      // Cell ids and slot names are data. A part called "construction" or
      // "fabricId" must keep its physical patch id through lock checks.
      if (key === 'ids') record[key] = field;
      else if (key === 'own') record[key] = Object.fromEntries(
        Object.entries(field).map(([slot, patch]) => [slot, geometry(patch)]));
      else record[key] = geometry(field);
    }
    return record;
  }
  const blocks = geometry(entry.blocks), layout = geometry(entry.layout);
  const shapes = Object.fromEntries(entry.shapes.filter(s => used.has(s.id)).map(s => [s.id, s]));
  entry.lockedLayout = { blocks, layout, order: entry.order, shapes };
  return entry.lockedLayout;
}

function create(state) {
  const past = [], future = [];
  let lastEntry = null;
  let pieceOrLibraryEdits = 0;

  const fields = () => ({
    name: state.name,
    quilt: quiltFieldsOf(withoutGuideFields(state.quilt)),
    shapes: layout.libraryOf(state.shapes),
    fabrics: state.fabrics,
    blocks: state.blocks,
    layout: state.layout,
    order: state.order,
  });

  function captureEntry() {
    const entry = fields();
    entry.quilt = structuredClone(entry.quilt);
    entry.shapes = entry.shapes.map(cloneShape);
    // Shallow copies share immutable image strings. An older entry must
    // still refer to its own photo when an id gets reused after deletion.
    entry.fabrics = entry.fabrics.map((fabric) => ({ ...fabric }));
    return entry;
  }

  function snapshot() {
    const entry = fields();
    entry.fabrics = entry.fabrics.map(({ dataUrl, ...meta }) => meta);
    return JSON.stringify(entry);
  }

  function reset() {
    past.length = future.length = 0;
    lastEntry = captureEntry();
  }

  function record() {
    const next = captureEntry();
    if (lastEntry) {
      const piecesOrLibrariesChanged = !samePiecesAndLibraries(next, lastEntry);
      if (!piecesOrLibrariesChanged && next.name === lastEntry.name && sameValue(next.quilt, lastEntry.quilt)) return false;
      past.push(lastEntry);
      if (past.length > LIMIT) past.shift();
      future.length = 0;
      if (piecesOrLibrariesChanged) pieceOrLibraryEdits++;
    }
    lastEntry = next;
    return true;
  }

  function stepTo(from, to) {
    if (!from.length) return { applied: false, reason: 'empty' };
    const next = from[from.length - 1];
    if (state.locked && !sameValue(lockedLayout(next), lockedLayout(lastEntry))) return { applied: false, reason: 'locked' };
    const entry = {
      name: next.name,
      quilt: { ...structuredClone(next.quilt), ...guideFieldsOf(state.quilt) },
      shapes: next.shapes.map(cloneShape),
      fabrics: next.fabrics,
      blocks: next.blocks,
      layout: next.layout,
      order: next.order,
    };
    if (!samePiecesAndLibraries(next, lastEntry)) pieceOrLibraryEdits++;
    to.push(lastEntry);
    lastEntry = from.pop();
    return { applied: true, entry };
  }

  return {
    reset,
    record,
    undo: () => stepTo(past, future),
    redo: () => stepTo(future, past),
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
    pieceOrLibraryEdits: () => pieceOrLibraryEdits,
    snapshot,
  };
}

export const projectHistory = { create };
