/* Piece the four runs separately. The two sides stop at the centre's ends.
 * Add the corner squares to the top and bottom runs before joining those. */
(function (Q) {
  'use strict';

  const { html } = Q.markup;
  const { formatTarget: F } = Q.cutPlan;
  const styles = {
    sawtooth: ['Sawtooth', 'half-square triangle units'],
    geese: ['Flying geese', 'flying geese'],
    checkerboard: ['Checkerboard', 'pairs of squares'],
    keys: ['Piano keys', 'keys'],
    diamond: ['Square in a square', 'square-in-a-square units'],
  };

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

  function instructions({ pattern, sewn, loose, twoFabricRepeat }) {
    const reverse = pattern.direction === 'counterclockwise';
    const start = reverse ? 'contrast' : 'main';
    const method = sewn ? 'Use the matched sets in Sew first. ' : '';
    switch (pattern.style) {
      case 'sawtooth':
        return method + (loose ? 'Join loose triangles along the long edges. ' : '') +
          (twoFabricRepeat
            ? 'On the top edge, keep the main triangle at the upper ' + (reverse ? 'right' : 'left') + '. Turn the layout a quarter turn at each corner.'
            : 'On the top edge, run the diagonal seams from ' + (reverse ? 'upper left to lower right.' : 'upper right to lower left.'));
      case 'geese':
        return method + (loose ? 'Sew one wing to each short edge of the large triangle, pressing after each seam. ' : '') +
          'Aim the points ' + (reverse ? 'away from' : 'toward') + ' the quilt centre on every edge.';
      case 'checkerboard':
        if (!twoFabricRepeat) return 'Sew each outer square to the square directly inside it. Press adjacent pairs in opposite directions to nest the seams.';
        return 'Sew pairs of squares, one of each fabric. Start with the ' + start +
          ' square on the outside. Alternate the colours and press toward the main fabric to nest the seams.';
      case 'keys':
        if (!twoFabricRepeat) return 'Join the long edges of adjacent keys.';
        return 'Start with a ' + start + ' key. Alternate colours, joining the long edges of the keys.';
      case 'diamond':
        return method + (loose ? 'Centre a loose triangle on each side of the square. Sew opposite sides first, press, then add the other two. ' : '') +
          'Test one unit. Square up evenly, leaving a seam allowance beyond each point.';
    }
  }

  function borderHtml(layer, { draw, unfinished, checkpoint }) {
    const { number, width, pattern, note, units, groups, drawing, unit, side, end, afterSides, fullEnd, outer, across, down } = layer;
    if (note) return html`<p class="as-note">Border ${number} · ${note}</p>`;
    const [name, unitName] = styles[pattern.style];
    const layout = layer.twoFabricRepeat ? 'like the top one' : 'to match its own edge in the diagram';
    const counts = groups.map((g) => {
      const patches = g.role === 'corner' ? Q.cuttingSvg.plural(g.count, 'corner square')
        : Q.cuttingSvg.plural(g.count, g.label + ' patch', g.label + ' patches');
      return patches + ' in ' + g.name + (g.refs.length ? ' (' + g.refs.join(', ') + ')' : '');
    });
    return html`<div class="as-border as-pieced-border">
      <h3>Border ${number} · ${name} · ${F(width)} finished · ${pattern.direction}</h3>
      <figure class="as-detail">
        ${draw(drawing.left, drawing.top, outer.width, outer.height, [drawing.ids])}
        <figcaption><strong>Make ${units} ${unitName}.</strong> Set aside four corner squares.
          <p>${counts.join(' · ')}</p>
          ${instructions(layer)}
          <p>Check one unit along the top edge at <strong>${unfinished(unit)} unfinished</strong>.</p></figcaption>
      </figure>
      <p>Lay out each run ${layout}, with the outside edge away from you. Work left to right and press after each join.</p>
      <p><strong>1. Left and right · ${down} per side</strong><br>
        Check each side at ${unfinished(side)} unfinished. Sew both to the centre.
        Check for ${unfinished(afterSides)} unfinished.</p>
      <p><strong>2. Top and bottom · ${across} per end</strong><br>
        Check each run at ${unfinished(end)} unfinished. Add one corner square at each end as shown in the diagram.
        Check for ${unfinished(fullEnd)} unfinished. Match corner seams and sew to the quilt.</p>
      <p class="as-check">After border ${number}, check for ${checkpoint(outer)}.</p>
    </div>`;
  }

  Q.borderAssembly = { build, html: borderHtml };
})((globalThis.Q = globalThis.Q || {}));
