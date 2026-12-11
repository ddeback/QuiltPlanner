/* Resize design: works out the change that scales the whole quilt to a new width, and the preview of the sizes it makes.
 * Pure functions of the quilt state; no DOM, no store. All lengths are in inches. */
(function (Q) {
  'use strict';

  // A typed width that matches the current one to this ratio is no resize at all.
  const SAME_WIDTH = 1e-9;

  // Q.quiltEdits keeps the side range and loads after this file, so the range is read when a resize is worked out.
  function isSide(v) {
    const { min, max } = Q.quiltEdits.canvasSide;
    return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
  }
  function sideRange() {
    const { min, max } = Q.quiltEdits.canvasSide;
    return min + '″ to ' + max + '″';
  }
  const refusal = (message) => ({ ok: false, message });

  // Position and size scale together; rotation, flips, fabric, shape and print placement stay as they are.
  function resizedPiece(piece, factor) {
    return {
      ...piece,
      x: Q.geo.round(piece.x * factor),
      y: Q.geo.round(piece.y * factor),
      scale: Q.geo.pieceScale(piece) * factor,
    };
  }

  const sizeText = (width, height) => Q.cutPlan.formatInches(width) + ' × ' + Q.cutPlan.formatInches(height);

  // The first definition over the side the repair on open keeps a linked block to, or undefined: the open would drop it
  // and unlink its pieces.
  function tooBigDefinition(definitions) {
    const side = Q.blocks.LIMITS.side;
    return definitions.find((definition) => definition.width > side || definition.height > side);
  }

  // Every piece, and every linked block's definition with them, so placed blocks stay linked.
  function resize(state, newWidth) {
    if (!isSide(newWidth)) return refusal('New width: ' + sideRange());
    const factor = newWidth / state.quilt.width;
    if (Math.abs(factor - 1) <= SAME_WIDTH) return refusal('The quilt is already that wide');
    const height = Q.geo.round(state.quilt.height * factor);
    if (!isSide(height)) return refusal('That would make the quilt ' + sizeText(newWidth, height) + ': each side must be ' + sideRange());
    const blocks = state.quilt.blocks && Q.blocks.scaledDefinitions(state.quilt.blocks, factor);
    const tooBig = blocks && tooBigDefinition(blocks);
    if (tooBig) {
      return refusal('That would make a linked block ' + sizeText(tooBig.width, tooBig.height) + ': the limit is ' +
        Q.blocks.LIMITS.side + '″ each way');
    }
    return {
      ok: true,
      quilt: { width: Q.geo.round(newWidth), height, ...(blocks ? { blocks } : {}) },
      shapes: [],
      pieces: state.pieces.map((piece) => resizedPiece(piece, factor)),
      added: [],
    };
  }

  const isOnRuler = (x) => Q.cutPlan.isMultiple(x, Q.cutPlan.eighthInch);

  // The rows of the resized quilt, cut at the quilt's own settings.
  function resizedRows(state, change) {
    const resized = { ...state, quilt: { ...state.quilt, ...change.quilt }, pieces: change.pieces };
    return Q.cutPlan.rows(resized, Q.cutPlan.settings(state.quilt)).rows;
  }

  // One cut counts once, however many fabrics it comes in.
  function distinctCuts(rows) {
    const byKey = new Map();
    for (const row of rows) if (!row.flags.template) byKey.set(row.recipe.key, row.recipe);
    return [...byKey.values()];
  }

  function preview(state, newWidth) {
    const change = resize(state, newWidth);
    if (!change.ok) return change;
    const rows = resizedRows(state, change), cuts = distinctCuts(rows);
    return {
      ok: true,
      width: change.quilt.width,
      height: change.quilt.height,
      factor: newWidth / state.quilt.width,
      sizes: cuts.length,
      offRuler: cuts.filter((recipe) => !recipe.finished.every(isOnRuler)).length,
      templates: rows.some((row) => row.flags.template),
    };
  }

  Q.resizeDesign = { resize, preview };
})((window.Q = window.Q || {}));
