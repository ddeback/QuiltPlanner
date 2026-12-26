/* Structural undo and redo. The store installs a returned entry and rebuilds
 * its layout view. Cutting preferences and progress stay with the live quilt. */
(function (Q) {
  'use strict';

  const { guideFieldsOf, withoutGuideFields, quiltFieldsOf } = Q.recordChecks;
  const LIMIT = 150;
  const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

  function sameValue(a, b) {
    if (a === b || (Number.isNaN(a) && Number.isNaN(b))) return true;
    if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
    if (Array.isArray(a)) {
      return Array.isArray(b) && a.length === b.length && a.every((v, i) => sameValue(v, b[i]));
    }
    if (Array.isArray(b)) return false;
    const ka = Object.keys(a).filter((k) => a[k] !== undefined);
    const kb = Object.keys(b).filter((k) => b[k] !== undefined);
    return ka.length === kb.length && ka.every((k) => hasOwn(b, k) && sameValue(a[k], b[k]));
  }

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

  // The lock allows changing fabrics and unused shapes. Include only the
  // outlines referenced by the tree, and compute the key on first locked use.
  const FABRIC_FIELDS = new Set(['fabricId', 'fill', 'fabric', 'plainFabric', 'cornerFabric']);

  function layoutKeyOf(entry) {
    if (entry.layoutKey === null) {
      const usedIds = new Set();
      const tree = JSON.stringify({ blocks: entry.blocks, layout: entry.layout, order: entry.order }, (key, value) => {
        if (FABRIC_FIELDS.has(key)) return undefined;
        if (key === 'shapeId') usedIds.add(value);
        return value;
      });
      const library = new Map(entry.shapes.map((s) => [s.id, s]));
      entry.layoutKey = JSON.stringify({ tree, shapes: [...usedIds].map((id) => [id, library.get(id) ?? null]) });
    }
    return entry.layoutKey;
  }

  function create(state) {
    const past = [], future = [];
    let lastEntry = null;
    let pieceOrLibraryEdits = 0;

    const fields = () => ({
      name: state.name,
      quilt: quiltFieldsOf(withoutGuideFields(state.quilt)),
      shapes: Q.layout.libraryOf(state.shapes),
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
      entry.layoutKey = null;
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
      if (state.locked && layoutKeyOf(next) !== layoutKeyOf(lastEntry)) return { applied: false, reason: 'locked' };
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

  Q.projectHistory = { create, sameValue };
})((globalThis.Q = globalThis.Q || {}));
