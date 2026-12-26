/* The inexpensive cut and fit result is shared by resize, inspector and production.
 * Only stock planning needs to allocate entire fabric widths and include binding. */
(function (Q) {
  'use strict';

  function analyze(state, settings = Q.cutPlan.settings(state.quilt), choice = Q.cutPlan.sewingOf(state.quilt)) {
    const cut = Q.cutPlan.rows(state, settings, choice);
    const { checks, asCut } = Q.edgeFit.analyze(state, settings, cut);
    const measured = asCut && { w: asCut.width, h: asCut.height };
    return { settings, choice, cut, checks, asCut, measured };
  }

  function stock(state, settings, choice) {
    const result = analyze(state, settings, choice);
    const planned = planFabrics(state, result.settings, result.cut.rows, result.measured);
    return { ...result, planned };
  }

  // Each fabric's rows are planned together in the unit it is bought in (no fabric: by the yard). Q.cutPlan.rows keeps
  // a fabric's rows together, so its order stands. The binding then joins the fabric chosen for it (withBinding).
  function planFabrics(state, settings, rows, measured) {
    const fabrics = new Map(state.fabrics.map((f) => [f.id, f]));
    const groups = Q.yardage.planGroups(rows, settings, fabrics);
    return withBinding(groups, state, settings, fabrics, measured).flat();
  }

  // The planned rows, one group per fabric, with the binding as the last row of the fabric chosen for it, planned in the
  // unit that fabric is counted in now: its rows' unit when it has pieces (a precut fabric fallen back to the yard takes a
  // yard row), else the unit it is bought in. A fabric used for nothing else comes after the quilt's own fabrics and
  // before "No fabric yet", so no other fabric's letter moves. No binding row when the fabric is gone, when Make is over
  // 1 (finishing is left out), when no other row was planned, or in squares too short for a binding strip.
  function withBinding(groups, state, settings, fabrics, measured) {
    const fabricId = state.quilt.bindingFabricId;
    if (!fabrics.has(fabricId) || settings.copies > 1 || !groups.length) return groups;
    const own = groups.findIndex((rows) => rows[0].fabricId === fabricId);
    const unit = own >= 0 ? groups[own][0].unit : Q.yardage.unitFor(fabrics.get(fabricId));
    const grain = Q.cutPlan.bindingGrainOf(state.quilt);
    const row = Q.yardage.bindingRow(measured || Q.yardage.quiltBox(state), settings, fabricId, unit, grain);
    if (!row) return groups;
    if (own >= 0) return groups.map((rows, i) => (i === own ? [...rows, row] : rows));
    const noFabric = groups.findIndex((rows) => rows[0].fabricId === null);
    const at = noFabric >= 0 ? noFabric : groups.length;
    return [...groups.slice(0, at), [row], ...groups.slice(at)];
  }

  Q.productionCuts = { analyze, stock };
})((globalThis.Q = globalThis.Q || {}));
