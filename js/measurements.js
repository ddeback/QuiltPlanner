// @ts-check
/* All lengths in inches. Positions use drawing precision. Ruler rounding is
 * for cuts only. A sewn unit has exactly two exposed allowances per axis. */

/** @typedef {{width:number, height:number, unfinishedWidth:number, unfinishedHeight:number}} UnitSize */
/** @typedef {{exactW:number, exactH:number, cutW:number, cutH:number, trimTo?:[number] | [number,number]}} RectangleCut */

/** @typedef {{key:string, reversed:boolean, printed:boolean}} TemplateCut */
/** @typedef {{w:number, h:number}} Extent */
/** @typedef {{ref:string|undefined, width:number, height:number, template:TemplateCut}} TemplateBlank */
/** @typedef {{ref:string|undefined, width:number, height:number, template:TemplateCut, stock:Extent, target:Extent, inner?:number, rotation:number}} BorderTemplate */

// For assembly, measure the raw cutting line and the sewing line in the
// quilt's axes. The blank is the bounding rectangle in the print's axes.
/** @param {TemplateBlank} cut @param {Extent} raw @param {Extent} target
 * @param {number} rotation @param {number|undefined} inner @returns {BorderTemplate} */
function borderTemplate(cut, raw, target, rotation, inner) {
  const { ref, template, width, height } = cut;
  return { ref, template, width: raw.w, height: raw.h, stock: { w: width, h: height },
    target: { w: target.w, h: target.h }, rotation, inner };
}

const CANVAS_SIDE = Object.freeze({ min: 1, max: 400 });
const EPS = 1e-6;
const EIGHTH_INCH = 0.125;
const SNAP_REACH = 0.005;
// One coordinate rounds to four places. Joined edges can combine several
// rounded placements. Neither allowance is for shrinking a stock purchase.
const POSITION_TOLERANCE = 0.00005 + EPS;
const JOIN_TOLERANCE = 0.0005;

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

// Stock must contain the exact blank. Only callers with a finished
// dimension decide whether to snap it or add seam allowances.
/** @param {number} exact */
const stockSide = (exact) => roundUp(exact, EIGHTH_INCH);

/** @param {number} length @param {number} seam @param {boolean} [exactCut] */
const cutSize = (length, seam, exactCut = false) => stockSide(unfinished(scaledSide(length, 1, exactCut), seam));

/** @param {number} exactW @param {number} exactH */
function stockSize(exactW, exactH) {
  return { exactW, exactH, cutW: stockSide(exactW), cutH: stockSide(exactH) };
}

/** The caller has selected the finished dimensions and grain. Never snap
 * these again. A square has one trim dimension, a rectangle has two.
 * @param {number} w @param {number} h @param {number} seam @param {boolean} square
 * @returns {RectangleCut} */
function rectangle(w, h, seam, square) {
  const dimensions = stockSize(unfinished(w, seam), unfinished(h, seam));
  const { cutW, cutH, exactW, exactH } = dimensions;
  if (cutW <= exactW + EPS && cutH <= exactH + EPS) return dimensions;
  return { ...dimensions, trimTo: square ? [Math.max(exactW, exactH)] : [exactW, exactH] };
}

// Keep both corner tails through the width trim. A quarter turn swaps
// the stock axes and the trim axes together.
/** @param {number} length @param {number} width @param {boolean} vertical @returns {RectangleCut} */
function mitredStrip(length, width, vertical) {
  const stock = vertical ? stockSize(width, length) : stockSize(length, width);
  const { cutW, cutH } = stock;
  if ((vertical ? cutW : cutH) <= width + EPS) return stock;
  return { ...stock, trimTo: vertical ? [width, cutH] : [cutW, width] };
}

/** @typedef {{pieceIds:string[], width:number, height:number}} SewnUnit */
/** @typedef {{cutW:number, cutH:number, trimTo?:[number,number]}} SewingBlank */

// Stitch and flip starts at the unfinished base size. Its pre-sewing trim
// is distinct from the pressed target of a pieced triangle unit.
/** @param {string[]} pieceIds @param {[number,number]|null} pressed
 * @param {SewingBlank|undefined} base @returns {SewnUnit} */
function sewnUnit(pieceIds, pressed, base) {
  const target = pressed || base?.trimTo || (base && [base.cutW, base.cutH]);
  if (!target) throw new Error('A sewn unit needs a pressed target or a base.');
  return { pieceIds, width: target[0], height: target[1] };
}

export const measurements = { sewnUnit, mitredStrip, borderTemplate, CANVAS_SIDE, EPS, POSITION_TOLERANCE, JOIN_TOLERANCE, stockSize, EIGHTH_INCH, roundUp, isMultiple, snapEighth, scaledSide, cutSize, unfinished, finished, size, rectangle };
