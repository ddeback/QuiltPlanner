/* Piece the four runs separately. The two sides stop at the centre's ends.
 * Add the corner squares to the top and bottom runs before joining those. */
(function (Q) {
  'use strict';

  function build(state, index, inner, outer, { seam, size, cuts, fabric }) {
    const { borders } = state.layout, { width, pattern } = borders[index];
    const layer = { number: index + 1, pattern, width, inner, outer };
    const fit = Q.borderPattern.describe(inner.width, inner.height, width, pattern);
    if (!fit.ok) return { ...layer, note: fit.message };

    // Use the actual fabric of each placed patch, including individual
    // overrides. References can be shared with cuts for the centre.
    const uses = Q.cutAllocation.patternUses(state.layout);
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
      if (cut) {
        group.refs.add(cut.ref);
        if (use.role !== 'corner') {
          if (cut.sewn) sewn = true;
          else loose = true;
        }
      }
    }
    if (ids.length !== fit.count)
      return { ...layer, note: 'Check the missing border patches before joining the sides.' };
    // Each role follows the pattern around all four edges. Equal totals
    // alone can hide a swapped pair or a change on just one side.
    const [main] = groups.primary.keys(), [contrast] = groups.secondary.keys();
    const twoFabricRepeat = groups.primary.size === 1 && groups.secondary.size === 1 &&
      main != null && contrast != null && main !== contrast;
    const outside = borders.slice(index + 1);
    const { across, down, pitch } = fit;
    return {
      ...layer, across, down, units: 2 * (across + down), sewn, loose, twoFabricRepeat,
      groups: Object.values(groups).flatMap((group) => [...group.values()].map((g) => ({ ...g, refs: [...g.refs] }))),
      unit: size(pitch, width, seam), side: size(width, inner.height, seam),
      afterSides: size(outer.width, inner.height, seam), end: size(inner.width, width, seam),
      fullEnd: size(outer.width, width, seam),
      drawing: { ids, left: Q.layout.toQuilt(outside, 0), top: Q.layout.toQuilt(outside, 0, 'y') },
    };
  }

  Q.borderAssembly = { build };
})((globalThis.Q = globalThis.Q || {}));
