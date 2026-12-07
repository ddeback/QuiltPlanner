/* Cutting plan: the numbers behind the cutting guide. Pure functions of the quilt state; no DOM, no store.
 * All lengths are in inches. */
(function (Q) {
  'use strict';

  const EPS = 1e-6;
  const EIGHTHS = ['', '⅛', '¼', '⅜', '½', '⅝', '¾', '⅞'];

  const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const oneOf = (v, allowed, def) => (isNumber(v) && allowed.includes(v) ? v : def);
  const clamped = (v, lo, hi, def) => (isNumber(v) ? clamp(v, lo, hi) : def);

  // The values each quilt field may hold, keyed by field. settings repairs file values into them; the guide's
  // setting boxes refuse typed values outside them.
  const SETTING_RANGES = {
    seamAllowance: { choices: [0.125, 0.25, 0.375, 0.5] },
    fabricWidth: { min: 20, max: 120 },
    wastePercent: { min: 0, max: 50 },
    backingOverage: { min: 0, max: 12 },
    bindingStripWidth: { choices: [2.25, 2.5] },
    copies: { min: 1, max: 200, whole: true },
  };

  // Values read from a project file are repaired here; values the quilter types are refused before they get this far.
  function settings(quilt) {
    const q = quilt || {}, R = SETTING_RANGES;
    return {
      seam: oneOf(q.seamAllowance, R.seamAllowance.choices, 0.25),
      width: clamped(q.fabricWidth, R.fabricWidth.min, R.fabricWidth.max, 40),
      waste: clamped(q.wastePercent, R.wastePercent.min, R.wastePercent.max, 10),
      backingExtra: clamped(q.backingOverage, R.backingOverage.min, R.backingOverage.max, 4),
      bindingStrip: oneOf(q.bindingStripWidth, R.bindingStripWidth.choices, 2.5),
      copies: isNumber(q.copies) ? clamp(Math.floor(q.copies), R.copies.min, R.copies.max) : 1,
    };
  }

  // Adding 0 turns -0 into 0, so a negative rounding never prints as "-0".
  const roundUp = (x, step) => Math.ceil(x / step - EPS) * step + 0;

  function snapEighth(x) {
    let m = Math.round(x * 8) / 8;
    if (m === 0) m = x < 0 ? -0.125 : 0.125;
    return Math.abs(x - m) <= 0.005 + 1e-9 ? m : x;
  }

  // n eighths as a ruler reading: 31 -> '3⅞', 4 -> '½', 0 -> '0'.
  function eighthsText(n) {
    const whole = Math.floor(n / 8), part = EIGHTHS[n % 8];
    return whole || !part ? String(whole) + part : part;
  }

  function formatInches(x) {
    const n = Math.round(x * 8);
    if (Math.abs(x - n / 8) <= EPS) return eighthsText(n) + '″';
    return 'about ' + eighthsText(Math.max(1, n)) + '″';
  }

  const formatYards = (x) => eighthsText(Math.round(x * 8)) + ' yd';

  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= 0.001;

  function cleanOutline(points) {
    if (!Array.isArray(points)) return null;
    const kept = [];
    for (const p of points) {
      if (!Array.isArray(p) || !isNumber(p[0]) || !isNumber(p[1])) return null;
      if (!kept.length || !near(p, kept[kept.length - 1])) kept.push([p[0], p[1]]);
    }
    if (kept.length > 1 && near(kept[0], kept[kept.length - 1])) kept.pop();
    if (kept.length < 3 || Q.geo.polygonArea(kept) < EPS) return null;
    return kept;
  }

  function perStrip(recipe, W, lengthAlongStrip) {
    if (recipe.kind === 'strip') return Math.max(0, Math.floor((W - recipe.lead) / recipe.advance + EPS));
    return Math.floor(W / lengthAlongStrip + EPS);
  }

  // ---------------------------------------------------------------- outline measurements
  const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const unit = (x, y) => { const len = Math.hypot(x, y); return [x / len, y / len]; };
  const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1];

  // Positive when the points run anticlockwise (with y pointing up).
  function signedArea(pts) {
    let a = 0;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
    return a / 2;
  }

  // The directions of the edges arriving at and leaving vertex i.
  function edgesAt(pts, i) {
    const n = pts.length, prev = pts[(i + n - 1) % n], p = pts[i], next = pts[(i + 1) % n];
    return [unit(p[0] - prev[0], p[1] - prev[1]), unit(next[0] - p[0], next[1] - p[1])];
  }

  function turnDegrees(pts, i) {
    const [d1, d2] = edgesAt(pts, i);
    return (Math.atan2(cross(d1, d2), dot(d1, d2)) * 180) / Math.PI;
  }

  // An outline must not come out short: a cut that is bigger than the exact size by more than 1/16″ is called odd.
  const ODD_MARGIN = 0.0625;
  const overCut = (cut, exact) => cut - exact > ODD_MARGIN + EPS;

  // ---------------------------------------------------------------- squares and rectangles
  // a and b are the finished sides, already scaled and snapped.
  function rectRecipe(shape, a, b, seam) {
    const big = Math.max(a, b), small = Math.min(a, b), square = big - small <= 0.001;
    const exactW = big + 2 * seam, exactH = small + 2 * seam;
    const cutW = roundUp(exactW, 0.125), cutH = roundUp(exactH, 0.125);
    const finished = square ? [big] : [big, small];
    return {
      kind: 'rect', key: 'rect|' + cutW + '|' + cutH + '|' + finished.join('x'),
      shapeType: shape.type, name: square ? 'square' : 'rectangle', finished, measures: [],
      cutW, cutH, exactW, exactH, piecesPerCut: 1, odd: overCut(cutW, exactW) || overCut(cutH, exactH), chiral: false,
    };
  }

  // Four corners, each within 0.5° of a right angle, turning the same way, with opposite sides equal.
  function drawnRectRecipe(shape, pts, seam) {
    if (pts.length !== 4) return null;
    const turns = pts.map((_, i) => turnDegrees(pts, i));
    if (turns.some((t) => Math.abs(Math.abs(t) - 90) > 0.5 || Math.sign(t) !== Math.sign(turns[0]))) return null;
    const sides = pts.map((p, i) => dist(p, pts[(i + 1) % 4]));
    if (Math.abs(sides[0] - sides[2]) > 0.002 || Math.abs(sides[1] - sides[3]) > 0.002) return null;
    return rectRecipe(shape, snapEighth(sides[0]), snapEighth(sides[1]), seam);
  }

  // ---------------------------------------------------------------- triangles cut from squares
  const onEighths = (x) => Math.abs(x * 8 - Math.round(x * 8)) <= EPS;

  // Half-square triangles: a square of side a + (2 + √2)·seam, cut once on the diagonal.
  // Quarter-square triangles: a square of side c + 2(1 + √2)·seam, cut twice. a and c are snapped finished sizes.
  const SQUARE_CUTS = {
    once: { extra: 2 + Math.SQRT2, piecesPerCut: 2 },
    twice: { extra: 2 * (1 + Math.SQRT2), piecesPerCut: 4 },
  };

  function squareCutRecipe(shape, a, diagonal, seam) {
    const exact = a + SQUARE_CUTS[diagonal].extra * seam, cut = roundUp(exact, 0.125);
    // The published cuts (3⅞″ for a 3″ triangle) are on the ruler; only an off-grid finished size is called odd.
    return {
      kind: 'square-cut', key: 'sq|' + diagonal + '|' + cut + '|' + a, shapeType: shape.type, name: 'triangle',
      finished: [a], measures: [], cutW: cut, cutH: cut, exactW: exact, exactH: exact,
      piecesPerCut: SQUARE_CUTS[diagonal].piecesPerCut, odd: !onEighths(a) && overCut(cut, exact), diagonal, chiral: false,
    };
  }

  // ---------------------------------------------------------------- angled strips
  // A strip is cut cutH high; each slice starts lead along the strip and the next one advance further on.
  // Only the angles a ruler carries are cut this way: within 0.5° of 30°, 45° or 60°, and then exactly that angle.
  const RULER_ANGLES = [30, 45, 60];
  const DEG = Math.PI / 180;
  const rulerAngle = (deg) => RULER_ANGLES.find((a) => Math.abs(deg - a) <= 0.5);

  function stripRecipe(shape, cut) {
    const cutW = cut.lead + cut.advance;
    return {
      kind: 'strip', key: cut.key, shapeType: shape.type, name: cut.name, finished: cut.finished, measures: [],
      cutW, cutH: cut.cutH, exactW: cutW, exactH: cut.exactH, piecesPerCut: 1,
      odd: overCut(cut.cutH, cut.exactH) || overCut(cut.spacing, cut.exactSpacing),
      lead: cut.lead, advance: cut.advance, spacing: cut.spacing, exactSpacing: cut.exactSpacing, angle: cut.angle, chiral: cut.chiral,
    };
  }

  // a: the snapped side. Triangles alternate point up and point down along the strip.
  function equilateralRecipe(shape, a, seam) {
    const exactH = (a * Math.sqrt(3)) / 2 + 3 * seam, cutH = roundUp(exactH, 0.125), step = cutH / Math.sqrt(3);
    return stripRecipe(shape, {
      key: 'strip|eq|' + cutH + '|' + a, name: 'triangle', finished: [a], angle: 60,
      cutH, exactH, spacing: cutH, exactSpacing: exactH, lead: step, advance: step, chiral: false,
    });
  }

  // w and h: the scaled diagonals. Equal diagonals make a square on point.
  function diamondRecipe(shape, w, h, seam) {
    const L = snapEighth(Math.hypot(w, h) / 2);
    if (Math.abs(w - h) <= 0.001) return rectRecipe(shape, L, L, seam);
    const angle = rulerAngle((2 * Math.atan(Math.min(w, h) / Math.max(w, h))) / DEG);
    if (!angle) return null;
    const sin = Math.sin(angle * DEG), exactH = snapEighth(L * sin) + 2 * seam, cutH = roundUp(exactH, 0.125);
    return stripRecipe(shape, {
      key: 'strip|dia|' + cutH + '|' + angle + '|' + L, name: 'diamond', finished: [L], angle,
      cutH, exactH, spacing: cutH, exactSpacing: exactH, lead: (cutH * Math.cos(angle * DEG)) / sin, advance: cutH / sin, chiral: false,
    });
  }

  // w, h and slant: scaled, not yet snapped. The angle and the rhombus test use them as they are,
  // since snapping first would turn a true rhombus such as 2.1213 / 1.5 / 1.5 into a lopsided one.
  function parallelogramRecipe(shape, rawW, rawH, rawSlant, seam) {
    const raw = Math.atan2(rawH, rawSlant), angle = rulerAngle(raw / DEG);
    if (!angle) return null;
    const rhombus = Math.abs(rawW - rawH / Math.sin(raw)) <= 0.002;
    const w = snapEighth(rawW), h = snapEighth(rawH), sin = Math.sin(angle * DEG);
    const exactH = h + 2 * seam, cutH = roundUp(exactH, 0.125);
    const exactSpacing = snapEighth(w * sin) + 2 * seam, spacing = roundUp(exactSpacing, 0.125);
    return stripRecipe(shape, {
      key: 'strip|par|' + cutH + '|' + spacing + '|' + angle + '|' + w + 'x' + h, name: 'parallelogram', finished: [w, h], angle,
      cutH, exactH, spacing, exactSpacing, lead: (cutH * Math.cos(angle * DEG)) / sin, advance: spacing / sin, chiral: !rhombus,
    });
  }

  // Shape types with a cut of their own, from the params the shape is drawn with. Null falls through to the outline.
  const TYPED_RECIPES = {
    square: (shape, p, scale, seam) => rectRecipe(shape, snapEighth(p.size * scale), snapEighth(p.size * scale), seam),
    rectangle: (shape, p, scale, seam) => rectRecipe(shape, snapEighth(p.w * scale), snapEighth(p.h * scale), seam),
    hst: (shape, p, scale, seam) => squareCutRecipe(shape, snapEighth(p.size * scale), 'once', seam),
    qst: (shape, p, scale, seam) => squareCutRecipe(shape, snapEighth(p.size * scale), 'twice', seam),
    rightTriangle: (shape, p, scale, seam) =>
      (Math.abs(p.w * scale - p.h * scale) <= 0.001 ? squareCutRecipe(shape, snapEighth(p.w * scale), 'once', seam) : null),
    isoTriangle: (shape, p, scale, seam) =>
      (Math.abs(p.w * scale - 2 * p.h * scale) <= 0.001 ? squareCutRecipe(shape, snapEighth(p.w * scale), 'twice', seam) : null),
    equilateral: (shape, p, scale, seam) => equilateralRecipe(shape, snapEighth(p.size * scale), seam),
    diamond: (shape, p, scale, seam) => diamondRecipe(shape, p.w * scale, p.h * scale, seam),
    parallelogram: (shape, p, scale, seam) => parallelogramRecipe(shape, p.w * scale, p.h * scale, p.slant * scale, seam),
  };

  // The repaired params, but only when they really draw this outline (an edited outline is not its type any more).
  function typedParams(shape) {
    const params = Q.geo.shapeParams(shape.type, shape.params);
    if (!params) return null;
    const built = Q.geo.buildShape(shape.type, params);
    const same = built.length === shape.points.length && built.every((p, i) => near(p, shape.points[i]));
    return same ? params : null;
  }

  // ---------------------------------------------------------------- templates
  // Where the cutting line passes each convex corner: the mitre point, or two points across a blunted tip.
  // Reflex corners lie inside the box grown by one seam, so they are skipped.
  function seamCorners(pts, seam) {
    const sgn = Math.sign(signedArea(pts)), out = [];
    pts.forEach((p, i) => {
      const [d1, d2] = edgesAt(pts, i), turn = cross(d1, d2);
      if (turn * sgn < 0 || (turn === 0 && dot(d1, d2) >= 0)) return;
      const n1 = [sgn * d1[1], -sgn * d1[0]], n2 = [sgn * d2[1], -sgn * d2[0]];
      const k = 1 + dot(n1, n2), sx = n1[0] + n2[0], sy = n1[1] + n2[1];
      if (k >= 0.03) {
        out.push([p[0] + (seam * sx) / k, p[1] + (seam * sy) / k]);
        return;
      }
      // A point sharper than about 14° would put the mitre far out; the quilter trims it blunt instead.
      const len = Math.hypot(sx, sy), t = len < 1e-12 ? d1 : [sx / len, sy / len], u = [-t[1], t[0]];
      out.push([p[0] + seam * (t[0] + u[0]), p[1] + seam * (t[1] + u[1])], [p[0] + seam * (t[0] - u[0]), p[1] + seam * (t[1] - u[1])]);
    });
    return out;
  }

  // Each vertex as [length of the edge leaving it, turn there in degrees], walked anticlockwise.
  function outlineWalk(pts) {
    const ccw = signedArea(pts) > 0 ? pts : pts.slice().reverse();
    return ccw.map((p, i) => [dist(p, ccw[(i + 1) % ccw.length]), turnDegrees(ccw, i)]);
  }

  // Adding 0 keeps -0 from printing as "-0.000".
  const fixed = (v, digits) => (Math.round(v * 10 ** digits) / 10 ** digits + 0).toFixed(digits);

  function smallestRotation(walk) {
    const items = walk.map(([len, turn]) => fixed(len, 3) + ',' + fixed(turn, 2));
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
        ok = Math.abs(x[0] - y[0]) <= 0.002 && Math.abs(x[1] - y[1]) <= 0.5;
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
    return Q.geo.SHAPE_TYPES[type].params.map((prm) => [
      prm.label.toLowerCase(),
      prm.integer ? Math.max(3, Math.round(drawn[prm.key])) : snapEighth(drawn[prm.key] * scale),
      !!prm.integer,
    ]);
  }

  // pts: the clean outline, scaled.
  function templateRecipe(shape, pts, params, scale, seam) {
    const b = Q.geo.bounds(pts);
    const box = Q.geo.bounds(seamCorners(pts, seam).concat([[b.minX - seam, b.minY - seam], [b.maxX + seam, b.maxY + seam]]));
    const exactW = snapEighth(Math.max(box.w, box.h)), exactH = snapEighth(Math.min(box.w, box.h));
    const walk = outlineWalk(pts), mirrorWalk = outlineWalk(pts.map(([x, y]) => [-x, y]));
    const S = smallestRotation(walk), Sm = smallestRotation(mirrorWalk);
    const chiral = !sameWalkRotated(walk, mirrorWalk);
    return {
      kind: 'template', key: 'tpl|' + (S < Sm ? S : Sm), shapeType: shape.type, name: shape.name,
      finished: [snapEighth(Math.max(b.w, b.h)), snapEighth(Math.min(b.w, b.h))],
      measures: templateMeasures(shape.type, params, scale),
      cutW: roundUp(exactW, 0.125), cutH: roundUp(exactH, 0.125), exactW, exactH, piecesPerCut: 1, odd: false,
      chiral, ownReversed: chiral && S > Sm,
    };
  }

  // ---------------------------------------------------------------- recipes and rows
  function recipeFor(shape, scale, seam) {
    const clean = cleanOutline(shape.points);
    if (!clean) return null;
    const params = typedParams(shape);
    const typed = params && TYPED_RECIPES[shape.type];
    const recipe = typed ? typed(shape, params, scale, seam) : null;
    if (recipe) return recipe;
    const pts = clean.map(([x, y]) => [x * scale, y * scale]);
    return drawnRectRecipe(shape, pts, seam) || templateRecipe(shape, pts, params, scale, seam);
  }

  const pieceScale = (piece) => (isNumber(piece.scale) && piece.scale > 0 ? piece.scale : 1);
  const flipOf = (v) => (isNumber(v) ? v : 1);
  const isFlipped = (piece) => flipOf(piece.flipX) * flipOf(piece.flipY) < 0;
  // Which hand of its cut a piece is: always false for a cut that is its own mirror image. Two pieces of one
  // recipe key with different hands are mirror images of each other.
  const pieceHand = (piece, recipe) => recipe.chiral && (recipe.kind === 'template' && recipe.ownReversed) !== isFlipped(piece);

  // Whether the piece is cut reversed, and the recipe its row describes. The first piece of a key (in any fabric)
  // sets the plain hand, so a quilt with one hand never says reversed; a reversed row describes that piece's
  // cut, the one the quilter turns over. plainHands: recipe key -> { hand, recipe }.
  function handedness(piece, recipe, plainHands) {
    if (!recipe.chiral) return { reversed: false, recipe };
    const hand = pieceHand(piece, recipe);
    if (!plainHands.has(recipe.key)) plainHands.set(recipe.key, { hand, recipe });
    const plain = plainHands.get(recipe.key);
    return hand === plain.hand ? { reversed: false, recipe } : { reversed: true, recipe: plain.recipe };
  }

  function rows(state, settings) {
    const shapes = new Map(state.shapes.map((s) => [s.id, s]));
    const fabricOrder = new Map(state.fabrics.map((f, i) => [f.id, i]));
    const recipes = new Map(), groups = new Map(), plainHands = new Map(), missing = [];
    for (const piece of state.pieces) {
      const shape = shapes.get(piece.shapeId);
      const scale = pieceScale(piece), memo = piece.shapeId + '|' + scale;
      if (shape && !recipes.has(memo)) recipes.set(memo, recipeFor(shape, scale, settings.seam));
      const recipe = shape ? recipes.get(memo) : null;
      if (!recipe) {
        missing.push(piece.id);
        continue;
      }
      const fabricId = fabricOrder.has(piece.fabricId) ? piece.fabricId : null;
      const { reversed, recipe: rowRecipe } = handedness(piece, recipe, plainHands);
      const groupKey = (fabricId === null ? '-' : '+' + fabricId) + '\n' + recipe.key + '\n' + reversed;
      let row = groups.get(groupKey);
      if (!row) {
        row = { fabricId, count: 0, pieceIds: [], reversed, recipe: rowRecipe, flags: { template: rowRecipe.kind === 'template', odd: rowRecipe.odd } };
        groups.set(groupKey, row);
      }
      row.pieceIds.push(piece.id);
    }
    const list = [...groups.values()];
    for (const row of list) row.count = row.pieceIds.length * settings.copies;
    const order = (row) => (row.fabricId === null ? state.fabrics.length : fabricOrder.get(row.fabricId));
    const byKey = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
    list.sort((a, b) => order(a) - order(b) || b.recipe.cutW - a.recipe.cutW || b.recipe.cutH - a.recipe.cutH ||
      byKey(a.recipe.key, b.recipe.key) || a.reversed - b.reversed);
    return { rows: list, missing };
  }

  Q.cutPlan = {
    settings, settingRanges: SETTING_RANGES, tolerance: EPS, roundUp, snapEighth, formatInches, formatYards, cleanOutline,
    perStrip, recipeFor, overCut, oddMargin: ODD_MARGIN, pieceScale, isFlipped, pieceHand, rows,
  };
})((window.Q = window.Q || {}));
