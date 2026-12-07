/* Fabric amounts: strips per row, yardage per fabric, backing, binding and batting.
 * Pure functions of cutting rows and settings; no DOM, no store. All lengths are in inches. */
(function (Q) {
  'use strict';

  const INCHES_PER_YARD = 36;
  // Added to every fabric's length before rounding, for straightening the cut end.
  const SQUARING_INCHES = 2;
  const EPS = Q.cutPlan.tolerance;

  // Cuts lie side by side across the width of fabric in strips stripHeight tall.
  function stripLayout(recipe, cuts, W, stripHeight, lengthAlongStrip) {
    const perStrip = Q.cutPlan.perStrip(recipe, W, lengthAlongStrip);
    const strips = Math.ceil(cuts / perStrip);
    return {
      stripHeight,
      perStrip,
      strips,
      lengthUsed: strips * stripHeight,
      usedWidth: strips === 1 ? cuts * lengthAlongStrip : null,
    };
  }

  // Both ways round are tried; the one using less length wins, and a tie goes to the shorter strip.
  function shorterLayout(recipe, cuts, W) {
    const flat = stripLayout(recipe, cuts, W, recipe.cutH, recipe.cutW);
    const upright = stripLayout(recipe, cuts, W, recipe.cutW, recipe.cutH);
    if (upright.lengthUsed !== flat.lengthUsed) return upright.lengthUsed < flat.lengthUsed ? upright : flat;
    return upright.stripHeight < flat.stripHeight ? upright : flat;
  }

  const fitsWidth = (x, W) => x <= W + EPS;
  const fitsAcross = (W, length) => Math.floor(W / length + EPS);

  // A cut longer than the width of fabric is pieced from strips sewn end to end; each join uses up two seam allowances.
  // An end piece that would finish under 1″ is avoided by making all the pieces equal.
  function joinLayout(length, stripHeight, count, settings) {
    const W = settings.width, loss = 2 * settings.seam;
    const joins = Math.max(1, Math.ceil((length - loss) / (W - loss) - EPS) - 1);
    const end = length + joins * loss - joins * W;
    let join, strips;
    if (end >= 1 + loss) {
      join = { fullStrips: joins, endPiece: Math.min(W, Q.cutPlan.roundUp(end, 0.125)), pieces: joins + 1 };
      strips = count * joins + Math.ceil(count / fitsAcross(W, join.endPiece));
    } else {
      const pieces = joins + 1;
      join = { fullStrips: 0, endPiece: Q.cutPlan.roundUp((length + joins * loss) / pieces, 0.125), pieces };
      strips = Math.ceil(count * pieces / fitsAcross(W, join.endPiece));
    }
    return { join, stripHeight, strips, lengthUsed: strips * stripHeight };
  }

  function isTooBig(recipe, W) {
    if (recipe.kind === 'strip') return Q.cutPlan.perStrip(recipe, W, recipe.cutW) < 1;
    if (recipe.kind === 'square-cut') return !fitsWidth(recipe.cutW, W);
    if (recipe.kind === 'template') return !fitsWidth(recipe.cutW, W) && !fitsWidth(recipe.cutH, W);
    return false;
  }

  function layoutFor(recipe, cuts, count, settings) {
    const W = settings.width;
    if (isTooBig(recipe, W)) {
      // Sized as its bounding rectangle so the amount stays finite; the fabric's amount is then marked "at least".
      const box = joinLayout(recipe.cutW, recipe.cutH, cuts, settings);
      return { ...box, join: null, perStrip: null, usedWidth: null, spare: null, tooBig: true };
    }
    if (recipe.kind === 'strip') {
      const angled = stripLayout(recipe, cuts, W, recipe.cutH, recipe.cutW);
      return { ...angled, usedWidth: null, spare: angled.strips * angled.perStrip - count, join: null, tooBig: false };
    }
    const fits = { spare: cuts * recipe.piecesPerCut - count, join: null, tooBig: false };
    if (fitsWidth(recipe.cutW, W)) return { ...shorterLayout(recipe, cuts, W), ...fits };
    // A template too wide (but not too long) is cut lengthwise: its long side runs down the strip.
    if (recipe.kind === 'template') return { ...stripLayout(recipe, cuts, W, recipe.cutW, recipe.cutH), ...fits };
    return { ...joinLayout(recipe.cutW, recipe.cutH, cuts, settings), perStrip: null, usedWidth: null, spare: fits.spare, tooBig: false };
  }

  function planRow(row, settings) {
    const recipe = row.recipe;
    const cuts = recipe.kind === 'strip' ? row.count : Math.ceil(row.count / recipe.piecesPerCut);
    return { ...row, cuts, ...layoutFor(recipe, cuts, row.count, settings) };
  }

  function amountFor(rows, settings) {
    const usedInches = rows.reduce((sum, r) => sum + r.lengthUsed, 0);
    const withWaste = usedInches * (1 + settings.waste / 100) + SQUARING_INCHES;
    return {
      unit: 'yd',
      value: Q.cutPlan.roundUp(withWaste / INCHES_PER_YARD, 0.125),
      usedInches,
      atLeast: rows.some((r) => r.tooBig),
    };
  }

  // Rows arrive grouped by fabric (Q.cutPlan.rows sorts them), so consecutive rows of one fabric make one entry.
  function fabricAmounts(plannedRows, settings) {
    const groups = [];
    for (const r of plannedRows) {
      const last = groups[groups.length - 1];
      if (last && last.fabricId === r.fabricId) last.rows.push(r);
      else groups.push({ fabricId: r.fabricId, rows: [r] });
    }
    return groups.map((g) => ({ ...g, amount: amountFor(g.rows, settings) }));
  }

  // ---------------------------------------------------------------- backing, binding, batting
  // Wide backing fabric, 108″ on the bolt, less selvages.
  const WIDE_BACKING_WIDTH = 106;
  // Panels of backing sewn side by side overlap by a 1″ seam.
  const BACKING_SEAM = 1;
  // Binding: extra length for turning corners and joining the ends.
  const BINDING_EXTRA = 12;

  // The canvas, grown to take in every piece that reaches past it; a piece with an unreadable shape is left out.
  function quiltBox(state) {
    const shapes = new Map(state.shapes.map((s) => [s.id, s]));
    const points = [[0, 0], [state.quilt.width, state.quilt.height]];
    for (const piece of state.pieces) {
      const shape = shapes.get(piece.shapeId);
      if (shape && Q.cutPlan.cleanOutline(shape.points)) points.push(...Q.geo.pieceWorldPoints(piece, shape));
    }
    const b = Q.geo.bounds(points);
    return { w: b.w, h: b.h };
  }

  function backingOption(side, panelLength, W) {
    const panels = Math.max(1, Math.ceil((side - BACKING_SEAM) / (W - BACKING_SEAM) - EPS));
    const inches = panels * panelLength;
    return { panels, panelLength, inches, yards: Q.cutPlan.roundUp(inches / INCHES_PER_YARD, 0.25) };
  }

  // Panels run either way; an unseamed backing wins a tie on yards.
  function backingOptions(needW, needH, W) {
    return [backingOption(needW, needH, W), backingOption(needH, needW, W)]
      .sort((a, b) => a.yards - b.yards || a.panels - b.panels || a.inches - b.inches);
  }

  function binding(w, h, settings) {
    const W = settings.width, stripWidth = settings.bindingStrip;
    const need = 2 * (w + h) + BINDING_EXTRA;
    const strips = Math.max(1, Math.ceil((need - stripWidth) / (W - stripWidth) - EPS));
    const inches = strips * stripWidth + SQUARING_INCHES;
    return { strips, stripWidth, inches, yards: Q.cutPlan.roundUp(inches / INCHES_PER_YARD, 0.125) };
  }

  // Several copies may be finished differently, so the guide leaves finishing out for them.
  function finishing(state, settings) {
    if (settings.copies > 1) return null;
    const box = quiltBox(state);
    const needW = Q.cutPlan.roundUp(box.w + 2 * settings.backingExtra, 0.125);
    const needH = Q.cutPlan.roundUp(box.h + 2 * settings.backingExtra, 0.125);
    return {
      box,
      backing: {
        needW,
        needH,
        standard: backingOptions(needW, needH, settings.width)[0],
        wide: backingOptions(needW, needH, WIDE_BACKING_WIDTH)[0],
      },
      binding: binding(box.w, box.h, settings),
      batting: { w: needW, h: needH },
    };
  }

  Q.yardage = { planRow, fabricAmounts, quiltBox, backingOptions, binding, finishing, squaringInches: SQUARING_INCHES };
})((window.Q = window.Q || {}));
