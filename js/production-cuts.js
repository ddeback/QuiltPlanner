/* The inexpensive cut and fit result is shared by resize, inspector and production.
 * Only stock planning needs to allocate entire fabric widths and include binding. */

import { cutPlan } from './cut-plan.js';
import { edgeFit } from './edge-fit.js';
import { layout } from './layout.js';
import { yardage } from './yardage.js';

function analyze(state, settings = cutPlan.settings(state.quilt), choice = cutPlan.sewingOf(state.quilt)) {
  // Cutting, fit, perimeter and fabric checks must see the same physical
  // positions, even when two nearby placements draw at the same mark.
  const physical = layout.placedGeometry(state), view = physical.view();
  const cut = cutPlan.rows(view, settings, choice);
  return { settings, choice, cut, physical, ...edgeFit.analyze(view, settings, cut) };
}

function stock(state, settings, choice) {
  const result = analyze(state, settings, choice);
  const planned = planFabrics(state, result.settings, result.cut.rows, result.sewnSize.measured);
  return { ...result, planned };
}

// Each fabric's rows are planned together in the unit it is bought in (no fabric: by the yard). cutPlan.rows keeps
// a fabric's rows together, so its order stands. The binding then joins the fabric chosen for it (withBinding).
function planFabrics(state, settings, rows, measured) {
  const fabrics = new Map(state.fabrics.map((f) => [f.id, f]));
  const groups = yardage.planGroups(rows, settings, fabrics);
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
  const unit = own >= 0 ? groups[own][0].unit : yardage.unitFor(fabrics.get(fabricId));
  const grain = cutPlan.bindingGrainOf(state.quilt);
  const row = yardage.bindingRow(measured || yardage.quiltBox(state), settings, fabricId, unit, grain);
  if (!row) return groups;
  if (own >= 0) return groups.map((rows, i) => (i === own ? [...rows, row] : rows));
  const noFabric = groups.findIndex((rows) => rows[0].fabricId === null);
  const at = noFabric >= 0 ? noFabric : groups.length;
  return [...groups.slice(0, at), [row], ...groups.slice(at)];
}

export const productionCuts = { analyze, stock };
