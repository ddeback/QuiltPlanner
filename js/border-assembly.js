/* Piece the four runs separately. The two sides stop at the centre's ends.
 * Add the corner squares to the top and bottom runs before joining those. */

import { borderPattern } from './border-pattern.js';
import { cutAllocation } from './cut-allocation.js';
import { cutPlan } from './cut-plan.js';
import { geo } from './geometry.js';
import { layout } from './layout.js';

// Compare like patches with each run laid left to right, outside edge away
// from the quilter. A half-turn changes a print even when its cut is identical.
function runChanges(state, index, cuts) {
  const fabrics = new Map(state.fabrics.map((f) => [f.id, f]));
  const groups = new Map();
  for (const slot of layout.borderSlots(state.layout)) {
    if (slot.border !== index || !slot.side) continue;
    const { key, role, entry, pose, fabricId, id, side } = slot;
    const [, unit, part] = key.split(':');
    const cloth = fabrics.get(fabricId), ref = cuts.get(id)?.ref;
    const rotation = cloth?.directional && entry
      ? geo.normAngle(pose.rotation + cutPlan.fillRotationFor(entry, cloth) - borderPattern.edgeTurn[side]) : null;
    const group = role + ':' + part;
    if (!groups.has(group)) groups.set(group, new Map());
    const choices = groups.get(group), variant = fabricId + ':' + ref + ':' + rotation;
    if (!choices.has(variant)) choices.set(variant, { role, part: Number(part), ref, rotation, places: [] });
    choices.get(variant).places.push({ side, unit: Number(unit) + 1 });
  }
  // Spell out only the exceptions, even for hundreds of identical keys.
  const changes = [];
  for (const choices of groups.values()) {
    if (choices.size === 1) continue;
    // Solid recolouring already follows the drawing. Print changes require
    // a cue even when the guide has no photograph of the fabric.
    if (![...choices.values()].some((choice) => choice.rotation != null)) continue;
    const [usual, ...others] = [...choices.values()].sort((a, b) => b.places.length - a.places.length);
    changes.push({ usual, others });
  }
  return changes;
}

function build(state, index, inner, outer, { seam, size, cuts, fabric }) {
  const { borders } = state.layout, { width, pattern } = borders[index];
  const layer = { number: index + 1, pattern, width, inner, outer };
  const fit = borderPattern.describe(inner.width, inner.height, width, pattern);
  if (!fit.ok) return { ...layer, note: fit.message };

  // Use the actual fabric of each placed patch, including individual
  // overrides. References can be shared with cuts for the centre.
  const uses = cutAllocation.patternUses(state.layout);
  const groups = { primary: new Map(), secondary: new Map(), corner: new Map() };
  const ids = [];
  let sewn = false, loose = false;
  for (const { id, fabricId } of state.pieces) {
    const use = uses.get(id);
    if (use?.number !== layer.number) continue;
    ids.push(id);
    const byFabric = groups[use.role], cut = cuts.get(id);
    if (!byFabric.has(fabricId)) byFabric.set(fabricId, {
      role: use.role, label: use.label, fabricId, name: fabric(fabricId), count: 0, refs: new Set(),
    });
    const group = byFabric.get(fabricId);
    group.count++;
    if (!cut) continue;
    group.refs.add(cut.ref);
    if (use.role === 'corner') continue;
    if (cut.sewn) sewn = true;
    else loose = true;
  }
  if (ids.length !== fit.count)
    return { ...layer, note: 'Check the missing border patches before joining the sides.' };
  // Each role follows the pattern around all four edges. Equal totals
  // alone can hide a swapped pair or a change on just one side.
  const [main] = groups.primary.keys(), [contrast] = groups.secondary.keys();
  const changes = runChanges(state, index, cuts);
  const twoFabricRepeat = !changes.length && groups.primary.size === 1 && groups.secondary.size === 1 &&
    main != null && contrast != null && main !== contrast;
  const outside = borders.slice(index + 1);
  const { across, down, pitch } = fit;
  return {
    ...layer, across, down, units: 2 * (across + down), sewn, loose, twoFabricRepeat,
    ...(changes.length && { changes }),
    groups: Object.values(groups).flatMap((group) => [...group.values()].map((g) => ({ ...g, refs: [...g.refs] }))),
    unit: size(pitch, width, seam), side: size(width, inner.height, seam),
    afterSides: size(outer.width, inner.height, seam), end: size(inner.width, width, seam),
    fullEnd: size(outer.width, width, seam),
    drawing: { ids, left: layout.toQuilt(outside, 0), top: layout.toQuilt(outside, 0, 'y') },
  };
}

export const borderAssembly = { build };
