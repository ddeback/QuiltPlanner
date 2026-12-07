/* Quilt edits: applies a whole-quilt change (border, sashing, resize, canvas size) to the store.
 * Checks the layout lock, makes one undo step and sends the redraw notice; never toasts or touches the selection. */
(function (Q) {
  'use strict';

  // The canvas, and so the quilt, runs from 1″ to 400″ each way. Q.borders and Q.resizeDesign refuse by this range too.
  const CANVAS_SIDE = { min: 1, max: 400 };

  // A change equal to the quilt as it is makes no undo step: Q.store.commit skips an unchanged snapshot.
  function applyChange(change) {
    const state = Q.store.state;
    if (state.locked) return { applied: false, reason: 'locked' };
    if (!change.ok) return { applied: false, reason: 'refused', message: change.message };
    Object.assign(state.quilt, change.quilt);
    const addsShapes = change.shapes.length > 0;
    if (addsShapes) state.shapes = state.shapes.concat(change.shapes);
    // Assigned, never emptied and refilled: a canvas-size change hands back the same array.
    state.pieces = change.pieces;
    // The library redraws on 'shapes', as after deleting a shape.
    Q.store.commit(addsShapes ? 'shapes' : 'quilt');
    return { applied: true };
  }

  const isSide = (side) => Number.isFinite(side) && side >= CANVAS_SIDE.min && side <= CANVAS_SIDE.max;

  // A side that is not given stays as it is, so it is not checked: an old file's 500″ height still lets the width change.
  function sideRefusal(label, side) {
    if (side === undefined || isSide(side)) return null;
    return { ok: false, message: `${label}: ${CANVAS_SIDE.min}″ to ${CANVAS_SIDE.max}″` };
  }

  // Pure: the canvas alone changes size; pieces stay where they are. A side it is given outside CANVAS_SIDE is
  // refused, the width checked first, as { ok: false, message }.
  function canvasSize(state, { width, height }) {
    const refusal = sideRefusal('Width', width) || sideRefusal('Height', height);
    if (refusal) return refusal;
    const q = state.quilt;
    return {
      ok: true,
      quilt: {
        width: width === undefined ? q.width : Q.geo.round(width),
        height: height === undefined ? q.height : Q.geo.round(height),
      },
      shapes: [],
      pieces: state.pieces,
      added: [],
    };
  }

  Q.quiltEdits = { applyChange, canvasSize, canvasSide: CANVAS_SIDE };
})((window.Q = window.Q || {}));
