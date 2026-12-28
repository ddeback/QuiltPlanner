// @ts-check
/* All lengths in inches. Source positions retain their precision. Ruler rounding is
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
const SAME_LENGTH = 0.001;
const EPS = 1e-6;
const EIGHTH_INCH = 0.125;

// Quantize only for physical identity, never for sizing or purchasing.
// Equivalent placements can differ by floating point noise after scaling.
/** @param {number} length */
const keySide = length => Number(length.toFixed(9));
/** @param {number[]} sides */
const dimensionKey = sides => sides.map(keySide).join('x');
const SNAP_REACH = 0.005;
// One coordinate rounds to four places. Joined edges can combine several
// rounded placements. Neither allowance is for shrinking a stock purchase.
const POSITION_TOLERANCE = 0.00005 + EPS;
const JOIN_TOLERANCE = 0.0005;

/** @param {number} a @param {number} b */
const sameJoin = (a, b) => Math.abs(a - b) <= JOIN_TOLERANCE;

/** The area error scales with perimeter when vertices are drawn on the canvas.
 * @param {Extent} box @param {number} area */
const fillsRectangle = ({ w, h }, area) => w > JOIN_TOLERANCE && h > JOIN_TOLERANCE &&
  Math.abs(w * h - area) <= JOIN_TOLERANCE * (w + h);

// Equality for calculated lengths. A design tolerance (e.g. a square
// block's allowed deviation) is a separate decision in inches.
/** @param {number} a @param {number} b */
const sameSide = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

/** Allow only floating-point noise from scaling. For subtraction the
 * original values can be much larger than the result.
 * @param {number} a @param {number} b @param {number} [magnitude] */
const sameCalculated = (a, b, magnitude = Math.max(Math.abs(a), Math.abs(b))) =>
  Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 16 * Number.EPSILON * magnitude;

/** Remove only arithmetic noise on returning to a half-step of the drawing grid.
 * @param {number} value @param {number} [magnitude] */
function calculated(value, magnitude = Math.abs(value)) {
  const mark = Math.round(value * 100000) / 100000 + 0;
  return sameCalculated(value, mark, magnitude) ? mark : value;
}

/** Scale source dimensions and local coordinates before rounding the view. */
class DesignScale {
  /** @param {number} factor */
  constructor(factor) {
    if (!(factor > 0 && Number.isFinite(factor))) throw new RangeError('Scale must be positive and finite.');
    this.factor = factor;
    Object.freeze(this);
  }

  /** @param {number} inches */
  apply(inches) {
    return calculated(inches * this.factor);
  }
}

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

/** The caller has selected the finished dimensions and grain. A single
 * dimension describes the cut only if both stock and trim are square.
 * @param {number} w @param {number} h @param {number} seam
 * @returns {RectangleCut & {square:boolean}} */
function rectangle(w, h, seam) {
  const dimensions = stockSize(unfinished(w, seam), unfinished(h, seam));
  const { cutW, cutH, exactW, exactH } = dimensions;
  const square = cutW === cutH && sameSide(w, h);
  if (cutW <= exactW + EPS && cutH <= exactH + EPS) return { ...dimensions, square };
  return { ...dimensions, square, trimTo: square ? [exactW] : [exactW, exactH] };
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

export const measurements = { keySide, dimensionKey, DesignScale, calculated, sameCalculated, SAME_LENGTH, sameSide, sewnUnit, mitredStrip, borderTemplate, CANVAS_SIDE, EPS, POSITION_TOLERANCE, JOIN_TOLERANCE, sameJoin, fillsRectangle, stockSide, stockSize, EIGHTH_INCH, roundUp, isMultiple, snapEighth, scaledSide, cutSize, unfinished, finished, size, rectangle };
