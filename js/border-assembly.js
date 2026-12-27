/* Every cut belongs to a physical slot. Keep the pose and the top of the
 * print in quilt axes, even for squares and strips sharing a cutting row. */

import { borderPattern } from './border-pattern.js';
import { cutAllocation } from './cut-allocation.js';
import { cutPlan } from './cut-plan.js';
import { geo } from './geometry.js';
import { layout } from './layout.js';

function placements(state, cuts) {
  const fabrics = new Map(state.fabrics.map(f => [f.id, f]));
  const layers = state.layout.borders.map(() => []);
  for (const { border, id, key, role, side, pose, entry, fabricId } of layout.borderSlots(state.layout)) {
    const cloth = fabrics.get(fabricId), rotation = pose.rotation;
    const print = cloth?.directional ? geo.normAngle(rotation + cutPlan.fillRotationFor(entry, cloth)) : null;
    const patch = { id, key, fabricId, ref: cuts.get(id)?.ref, rotation, print };
    if (role && side) {
      const [, unit, part] = key.split(':');
      layers[border].push({ ...patch, role, side, unit: Number(unit) + 1, part: Number(part) + 1 });
    } else layers[border].push(role ? { ...patch, role } : { ...patch, side });
  }
  return layers;
}

// Number a run left to right with its outside edge up. Describe each
// position in a repeat once, then list any different placements, including
// a change of fabric, cut or print that doesn't change the outline.
function runsOf(placements) {
  const groups = new Map();
  for (const { role, side, unit, part, rotation, print, fabricId, ref } of placements) {
    if (!side) continue;
    const turn = borderPattern.edgeTurn[side];
    const angle = print == null ? null : geo.normAngle(print - turn);
    const group = role + ':' + part;
    if (!groups.has(group)) groups.set(group, new Map());
    const choices = groups.get(group), variant = fabricId + ':' + ref + ':' + angle;
    if (!choices.has(variant)) choices.set(variant, {
      role, part, ref, rotation: geo.normAngle(rotation - turn), print: angle, places: [],
    });
    choices.get(variant).places.push({ side, unit });
  }
  return [...groups.values()].map(choices => {
    const [usual, ...others] = [...choices.values()].sort((a, b) => b.places.length - a.places.length);
    return { usual, others };
  });
}

function build(state, index, inner, outer, { seam, size, cuts, fabric, placements }) {
  const { borders } = state.layout, { width, pattern } = borders[index];
  const layer = { number: index + 1, pattern, width, inner, outer, placements };
  const fit = borderPattern.describe(inner.width, inner.height, width, pattern);
  if (!fit.ok) return { ...layer, note: fit.message };

  const uses = cutAllocation.patternUses(state.layout);
  const groups = { primary: new Map(), secondary: new Map(), corner: new Map() };
  const ids = [];
  let sewn = false, loose = false;
  for (const { id, fabricId, role, ref } of placements) {
    const cut = cuts.get(id);
    if (!cut) continue;
    if (cut.tooBig) return { ...layer, note: 'Resolve the oversized cut in the cutting list before sewing this border.' };
    ids.push(id);
    const byFabric = groups[role];
    if (!byFabric.has(fabricId)) byFabric.set(fabricId, {
      role, label: uses.get(id).label, fabricId, name: fabric(fabricId), count: 0, refs: new Set(),
    });
    const group = byFabric.get(fabricId);
    group.count++;
    if (ref) group.refs.add(ref);
    if (role === 'corner') continue;
    if (cut.sewn) sewn = true;
    else loose = true;
  }
  if (ids.length !== fit.count)
    return { ...layer, note: 'Check the missing border patches before joining the sides.' };
  const [main] = groups.primary.keys(), [contrast] = groups.secondary.keys();
  const runs = runsOf(placements);
  const twoFabricRepeat = runs.every(run => !run.others.length) && groups.primary.size === 1 && groups.secondary.size === 1 &&
    main != null && contrast != null && main !== contrast;
  const outside = borders.slice(index + 1);
  const { across, down, pitch } = fit;
  return {
    ...layer, across, down, units: 2 * (across + down), sewn, loose, twoFabricRepeat, runs,
    groups: Object.values(groups).flatMap((group) => [...group.values()].map((g) => ({ ...g, refs: [...g.refs] }))),
    unit: size(pitch, width, seam), side: size(width, inner.height, seam),
    afterSides: size(outer.width, inner.height, seam), end: size(inner.width, width, seam),
    fullEnd: size(outer.width, width, seam),
    drawing: { ids, left: layout.toQuilt(outside, 0), top: layout.toQuilt(outside, 0, 'y') },
  };
}

export const borderAssembly = { build, placements };
