/* Ruler tolerances, outline measurements and print orientation shared by cutting recipes. Lengths are in inches. */
(function (Q) {
  'use strict';

  const EPS = 1e-6;
  // The ruler's smallest mark: cut sizes round up to it.
  const EIGHTH_INCH = 0.125;
  // How far a measurement may sit from the nearest eighth and still be read as that eighth.
  const SNAP_REACH = 0.005;
  // Two lengths this close are the same length.
  const SAME_LENGTH = 0.001;
  // Two measured sides of an outline this close are the same side.
  const SAME_SIDE = 0.002;
  // Degrees an outline's angle may sit off a right angle or a ruler angle, bounded by MAX_ANGLE_DRIFT physical skew.
  const ANGLE_SLACK = 0.5;
  // Maximum perpendicular vertex drift (in inches) allowed when snapping an off-angle outline edge onto a rotary cut.
  const MAX_ANGLE_DRIFT = 0.015;

  // Adding 0 turns -0 into 0, so a negative rounding never prints as "-0".
  const roundUp = (x, step) => Math.ceil(x / step - EPS) * step + 0;

  // Whether x lands on a whole number of steps.
  const isMultiple = (x, step) => Math.abs(x / step - Math.round(x / step)) <= EPS;

  function snapEighth(x) {
    let m = Math.round(x * 8) / 8;
    if (m === 0) m = x < 0 ? -EIGHTH_INCH : EIGHTH_INCH;
    return Math.abs(x - m) <= SNAP_REACH + 1e-9 ? m : x;
  }

  // Cut size: the finished side read to the ruler, plus the seam allowance on both sides, rounded up to the next ⅛″.
  // Rectangles and the border dialog's line both use it, so the dialog cannot announce a cut the guide does not list.
  const cutSize = (finished, seam) => roundUp(snapEighth(finished) + 2 * seam, EIGHTH_INCH);

  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= SAME_LENGTH;

  function cleanOutline(points) {
    if (!Array.isArray(points)) return null;
    const kept = [];
    for (const p of points) {
      if (!Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) return null;
      if (!kept.length || !near(p, kept[kept.length - 1])) kept.push([p[0], p[1]]);
    }
    if (kept.length > 1 && near(kept[0], kept[kept.length - 1])) kept.pop();
    if (kept.length < 3 || Q.geo.polygonArea(kept) < EPS) return null;
    return kept;
  }

  // ---------------------------------------------------------------- outline measurements
  const { cross, dot } = Q.geo;

  // The directions of the edges arriving at and leaving vertex i.
  function edgesAt(pts, i) {
    const n = pts.length, prev = pts[(i + n - 1) % n], p = pts[i], next = pts[(i + 1) % n];
    return [Q.geo.unit([p[0] - prev[0], p[1] - prev[1]]), Q.geo.unit([next[0] - p[0], next[1] - p[1]])];
  }

  function turnDegrees(pts, i) {
    const [d1, d2] = edgesAt(pts, i);
    return (Math.atan2(cross(d1, d2), dot(d1, d2)) * 180) / Math.PI;
  }

  // An outline must not come out short: a cut that is bigger than the exact size by more than 1/16″ is called odd.
  const ODD_MARGIN = 0.0625;
  const overCut = (cut, exact) => cut - exact > ODD_MARGIN + EPS;

  function withinAngleAndDrift(deg, want, span) {
    const diff = Math.abs(deg - want);
    if (diff > ANGLE_SLACK + EPS) return false;
    return !(span > 0) || span * Math.sin((diff * Math.PI) / 180) <= MAX_ANGLE_DRIFT + EPS;
  }

  // The sign of a flip, -1 or 1, by the rule the store cleans a flip with (js/store.js repairPiece): below 0 is -1, else 1.
  const flipSign = (flip) => (flip < 0 ? -1 : 1);
  const isFlipped = (piece) => flipSign(piece.flipX) * flipSign(piece.flipY) < 0;

  // Only print (image) fabrics carry visible print placement; solid directional fabrics ignore stale piece.fill.
  const fillRotationFor = (piece, fabric) =>
    (fabric && fabric.kind === 'image' && piece.fill && Number.isFinite(piece.fill.rotation) ? Q.geo.normAngle(piece.fill.rotation) : 0);

  Q.cutMeasures = {
    EPS, EIGHTH_INCH, SAME_LENGTH, SAME_SIDE, ANGLE_SLACK, MAX_ANGLE_DRIFT, ODD_MARGIN,
    roundUp, isMultiple, snapEighth, cutSize, overCut, cleanOutline, turnDegrees, withinAngleAndDrift,
    flipSign, isFlipped, fillRotationFor,
  };
})((globalThis.Q = globalThis.Q || {}));
