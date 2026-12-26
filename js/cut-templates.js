/* Template cutting lines, patch allowances and keys for grouping mirrored or direction-sensitive cuts. */
(function (Q) {
  'use strict';

  const { dist } = Q.geo;
  const {
    EIGHTH_INCH, SAME_SIDE, ANGLE_SLACK, roundUp, snapEighth, turnDegrees, flipSign, isFlipped, fillRotationFor,
  } = Q.cutMeasures;

  // A template's exact arcs, in the same frame as its polygon. Passing a directional
  // fabric puts the print upright. Otherwise the template can turn with the patch.
  function templateWire(piece, shape, fabric = null) {
    const wire = Q.geo.shapeBulgeWire(shape);
    if (!wire) return null;
    const scale = Q.geo.pieceScale(piece);
    if (!fabric) return Q.geo.transformBulgeWire(wire, Q.M.scale(isFlipped(piece) ? -scale : scale, scale));
    const b = Q.geo.shapeBounds(shape), cx = b.minX + b.w / 2, cy = b.minY + b.h / 2;
    const matrix = Q.M.chain(Q.M.rotate(-fillRotationFor(piece, fabric)),
      Q.M.scale(flipSign(piece.flipX) * scale, flipSign(piece.flipY) * scale), Q.M.translate(-cx, -cy));
    return Q.geo.transformBulgeWire(wire, matrix);
  }

  // Sizing and printing must use the same cutting line. Keep the polygon as a
  // fallback for a curve whose offset cannot be constructed and for overlap checks.
  function templateLines(outline, seam, sewWire) {
    const cutting = Q.geo.offsetOutline(outline, seam);
    const cutBulge = sewWire && cutting ? Q.geo.offsetBulgeWire(sewWire, seam) : null;
    const box = cutBulge ? Q.geo.bulgeWireBounds(cutBulge.wire) : Q.geo.bounds(cutting ? cutting.points : outline);
    return { cutting, cutBulge, box };
  }

  function patchSize(pts, seam, wire) {
    const { cutting, cutBulge, box } = templateLines(pts, seam, wire);
    // Where the seam overlaps itself, allow for the furthest a mitred point can reach.
    const grown = cutting ? 0 : 2 * Q.geo.OFFSET_MITRE_LIMIT * seam;
    // A true arc can extend just past a ruler mark. Never snap that overhang away.
    const measure = (side) => cutBulge ? side : snapEighth(side + grown);
    return { w: measure(box.w), h: measure(box.h) };
  }

  // Each vertex as [length of the edge leaving it, turn there in degrees], walked anticlockwise.
  function outlineWalk(pts) {
    const ccw = Q.geo.signedArea(pts) > 0 ? pts : pts.slice().reverse();
    return ccw.map((p, i) => [dist(p, ccw[(i + 1) % ccw.length]), turnDegrees(ccw, i)]);
  }

  // Adding 0 keeps -0 from printing as "-0.000".
  const fixed = (v, digits) => (Math.round(v * 10 ** digits) / 10 ** digits + 0).toFixed(digits);

  // Changing which vertex comes first cannot change the cut.
  function smallestRotation(items) {
    let best = null;
    for (let i = 0; i < items.length; i++) {
      const s = items.slice(i).concat(items.slice(0, i)).join(';');
      if (best === null || s < best) best = s;
    }
    return best;
  }

  function sameWalkRotated(a, b) {
    if (a.length !== b.length) return false;
    const n = a.length;
    for (let r = 0; r < n; r++) {
      let ok = true;
      for (let i = 0; i < n && ok; i++) {
        const x = a[i], y = b[(i + r) % n];
        ok = Math.abs(x[0] - y[0]) <= SAME_SIDE && Math.abs(x[1] - y[1]) <= ANGLE_SLACK;
      }
      if (ok) return true;
    }
    return false;
  }

  // Some builds clamp a param; the template shows the value the shape is really drawn with.
  const DRAWN_PARAMS = {
    drunkardsPath: (p) => ({ ...p, r: Math.min(p.r, p.size) }),
  };

  function templateMeasures(type, params, scale) {
    if (!params) return [];
    const drawn = DRAWN_PARAMS[type] ? DRAWN_PARAMS[type](params) : params;
    return Q.geo.SHAPE_TYPES[type].params.map((prm) => {
      if (prm.unit === 'deg') return [prm.label.toLowerCase(), drawn[prm.key], false, 'deg'];
      return [
        prm.label.toLowerCase(),
        prm.integer ? Math.max(3, Math.round(drawn[prm.key])) : snapEighth(drawn[prm.key] * scale),
        !!prm.integer,
      ];
    });
  }

  // A free template can turn over, with the plain and reversed hands counted separately.
  function outlineKey(pts) {
    const keyOf = (walk) => smallestRotation(walk.map(([len, turn]) => fixed(len, 3) + ',' + fixed(turn, 2)));
    const walk = outlineWalk(pts), mirrorWalk = outlineWalk(pts.map(([x, y]) => [-x, y]));
    const S = keyOf(walk), Sm = keyOf(mirrorWalk);
    const chiral = !sameWalkRotated(walk, mirrorWalk);
    return { key: 'tpl|' + (S < Sm ? S : Sm), chiral, ownReversed: chiral && S > Sm };
  }

  // A print fixes both axes, so the actual vertex positions distinguish the cuts.
  function printOutlineKey(pts, box) {
    const ccw = Q.geo.signedArea(pts) > 0 ? pts : pts.slice().reverse();
    const items = ccw.map(([x, y]) => fixed(x - box.minX, 3) + ',' + fixed(y - box.minY, 3));
    return { key: 'tpl|dir|' + smallestRotation(items), chiral: false, ownReversed: false };
  }

  // pts is the scaled outline, already in print coordinates for directional fabric.
  function templateRecipe(shape, pts, params, scale, seam, print = null) {
    const wire = print ? templateWire(print.piece, shape, print.fabric) : templateWire({ scale }, shape);
    const box = Q.geo.bounds(pts), patch = patchSize(pts, seam, wire);
    const { key, chiral, ownReversed } = print ? printOutlineKey(pts, box) : outlineKey(pts);
    const sides = ({ w, h }) => print ? [w, h] : [Math.max(w, h), Math.min(w, h)];
    const [exactW, exactH] = sides(patch);
    return {
      kind: 'template', key, shapeType: shape.type, name: shape.name,
      finished: sides(box).map(snapEighth),
      measures: templateMeasures(shape.type, params, scale),
      cutW: roundUp(exactW, EIGHTH_INCH), cutH: roundUp(exactH, EIGHTH_INCH), exactW, exactH, piecesPerCut: 1, odd: false,
      chiral, ownReversed, ...(print ? { directional: true } : {}),
    };
  }

  Q.cutTemplates = { templateRecipe, templateWire, templateLines };
})((globalThis.Q = globalThis.Q || {}));
