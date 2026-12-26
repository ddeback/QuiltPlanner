// @ts-check
/* All lengths in inches. Positions use drawing precision. Ruler rounding is
 * for cuts only. A sewn unit has exactly two exposed allowances per axis. */
(function (/** @type {{measurements?: object}} */ Q) {
  'use strict';

  /** @typedef {{width:number, height:number, unfinishedWidth:number, unfinishedHeight:number}} UnitSize */
  /** @typedef {{exactW:number, exactH:number, cutW:number, cutH:number, trimTo?:[number] | [number,number]}} RectangleCut */

  const EPS = 1e-6;
  const EIGHTH_INCH = 0.125;
  const SNAP_REACH = 0.005;

  /** @param {number} length @param {number} seam */
  const unfinished = (length, seam) => length + 2 * seam;
  /** @param {number} length @param {number} seam */
  const finished = (length, seam) => length - 2 * seam;

  /** @param {number} width @param {number} height @param {number} seam @returns {UnitSize} */
  function size(width, height, seam) {
    return { width, height, unfinishedWidth: unfinished(width, seam), unfinishedHeight: unfinished(height, seam) };
  }

  /** @param {number} x @param {number} step */
  const roundUp = (x, step) => Math.ceil(x / step - EPS) * step + 0;
  /** @param {number} x @param {number} step */
  const isMultiple = (x, step) => Math.abs(x / step - Math.round(x / step)) <= EPS;

  /** @param {number} x */
  function snapEighth(x) {
    let m = Math.round(x * 8) / 8;
    if (m === 0) m = x < 0 ? -EIGHTH_INCH : EIGHTH_INCH;
    return Math.abs(x - m) <= SNAP_REACH + 1e-9 ? m : x;
  }

  /** @param {number} length @param {number} scale @param {boolean} exactCut */
  function scaledSide(length, scale, exactCut) {
    const placed = length * scale;
    return exactCut ? placed : snapEighth(placed);
  }

  /** @param {number} length @param {number} seam */
  const cutSize = (length, seam) => roundUp(unfinished(snapEighth(length), seam), EIGHTH_INCH);

  /** The caller has selected the finished dimensions and grain. Never snap
   * these again. A square has one trim dimension, a rectangle has two.
   * @param {number} w @param {number} h @param {number} seam @param {boolean} square
   * @returns {RectangleCut} */
  function rectangle(w, h, seam, square) {
    const exactW = unfinished(w, seam), exactH = unfinished(h, seam);
    const cutW = roundUp(exactW, EIGHTH_INCH), cutH = roundUp(exactH, EIGHTH_INCH);
    const dimensions = { exactW, exactH, cutW, cutH };
    if (cutW <= exactW + EPS && cutH <= exactH + EPS) return dimensions;
    return { ...dimensions, trimTo: square ? [Math.max(exactW, exactH)] : [exactW, exactH] };
  }

  Q.measurements = { EPS, EIGHTH_INCH, roundUp, isMultiple, snapEighth, scaledSide, cutSize, unfinished, finished, size, rectangle };
})((globalThis.Q = globalThis.Q || {}));
