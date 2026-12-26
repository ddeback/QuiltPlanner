/* Assembly for one quilt top. The layout supplies the sewing order. Finished
 * dimensions grow by one seam allowance on each raw edge, once per unit. */
(function (Q) {
  'use strict';

  const { html } = Q.markup;
  const F = Q.cutPlan.formatTarget;
  const edges = ['left', 'right', 'top', 'bottom'];
  const size = (width, height, seam) => ({
    width, height, unfinishedWidth: width + 2 * seam, unfinishedHeight: height + 2 * seam,
  });

  // A linked definition can have holes or overlapping patches. Check each
  // design once in its own frame, before treating its copies as rectangles.
  function fillsBlock(definition, shapes) {
    const { minimumGap, hasOverlap, outside, uncertain } = Q.quiltChecks.blockCoverage(definition, shapes);
    return minimumGap <= Q.cutPlan.tolerance && !hasOverlap && !outside && !uncertain;
  }

  // Flips are local to a block, before its clockwise turn. Two flips are a half turn.
  function pose(copy, turn) {
    const x = copy.flipX === -1, y = copy.flipY === -1;
    if (x && y) return { mirror: '', turn: (turn + 180) % 360 };
    return { mirror: x ? 'left to right' : y ? 'top to bottom' : '', turn };
  }

  function blockRows(state, fabric, seam, names) {
    const { centre } = state.layout, [grid] = centre.grids;
    if (!grid) return { note: 'The centre has no linked rows. Check the layout and piece the centre before adding borders.' };
    if (centre.grids.length !== 1 || centre.pieces.length || grid.arrangement === 'pieced')
      return { note: 'The centre includes separate grids or loose pieces. Check their placement by eye before joining rows.' };
    if (grid.arrangement === 'onPoint')
      return { note: 'These blocks are on point. Check the diagonal rows and how you will fill the edges before sewing.' };

    const { across, down, sashing } = grid;
    const definitions = new Map(state.blocks.map((d) => [d.id, d]));
    const base = definitions.get(grid.block);
    const incomplete = { note: 'Check for missing, unlinked or overlapping pieces. A row plan needs complete rectangular blocks throughout the centre.' };
    if (!base || grid.cells.length !== across * down || !Q.mixedGrids.validSpan(grid, state.blocks)) return incomplete;
    const { width, height } = base, gap = sashing?.width || 0;

    // Read each visible patch once, whether the centre is sewn in straight
    // rows or as sections. A gap, unlinked cell or duplicate id stops both.
    const slots = Q.layout.gridSlots(grid, base), items = [], counts = new Map();
    const patches = state.pieces.filter((p) => p.origin?.kind !== 'border');
    const remaining = new Set(patches.map((p) => p.id));
    if (remaining.size !== patches.length) return incomplete;
    const bands = { uprights: 0, strips: 0, cornerstones: 0 };
    const bounds = { w: 0, h: 0 };
    for (const { kind, ids, box, index, role, fabricId, blockId } of slots) {
      if (!ids.length || !ids.every((id) => remaining.delete(id))) return incomplete;
      let item, key;
      if (kind === 'strip' || kind === 'cornerstone') {
        if (role === 'upright') bands.uprights++;
        else if (role === 'across') bands.strips++;
        else if (role === 'cornerstone') bands.cornerstones++;
        else return incomplete;
        item = { kind, fabricId, name: fabric(fabricId) };
      } else if (kind === 'plain') {
        key = 'plain:' + fabricId;
        item = { kind, fabricId, name: 'Plain block in ' + fabric(fabricId) };
      } else if (kind === 'block') {
        const block = definitions.get(blockId), cell = grid.cells[index];
        if (!Q.mixedGrids.sameSize(block, { width: box.w, height: box.h }) ||
            ids.length !== block.parts.length || block.parts.some((part) => !cell.ids?.[part.id])) return incomplete;
        key = blockId;
        if (!counts.has(key) && !fillsBlock(block, state.shapes)) return incomplete;
        const turn = Q.blockMath.coveringTurn(grid.arrangement, block, cell.copy.rotation);
        if (turn === null) return incomplete;
        item = { kind, name: names.get(blockId), ...pose(cell.copy, turn) };
      } else return incomplete;
      const { left, top, w, h } = box;
      bounds.w = Math.max(bounds.w, left + w);
      bounds.h = Math.max(bounds.h, top + h);
      items.push({ left, top, w, h, ids, ...item });
      if (key === undefined) continue;
      if (!counts.has(key)) counts.set(key, { name: item.name, count: 0, mirrored: 0 });
      const count = counts.get(key);
      count.count++;
      if (item.mirror) count.mirrored++;
    }
    if (remaining.size) return incomplete;
    if (!Q.editCore.fillsCentre(centre, grid, bounds))
      return { note: 'These blocks leave space or extend beyond the centre. Check the layout before joining rows.' };
    const block = size(width, height, seam);
    // A saved feature keeps its frame when used as an ordinary block. Measure
    // each design once after verifying its coverage and every linked copy.
    const framed = new Map(), shapes = new Map(state.shapes.map(s => [s.id, s]));
    const measure = (w, h) => size(Q.geo.round(w), Q.geo.round(h), seam);
    for (const [id, count] of counts) {
      const definition = definitions.get(id);
      const frame = definition && Q.sectionAssembly.frameOf(shapes, definition, measure, fabric);
      if (frame) framed.set(id, { ...count, frame });
    }
    if (grid.span) {
      const anchor = slots.find((slot) => slot.kind === 'block' && slot.index === grid.span.index);
      if (!anchor) return incomplete;
      const frame = framed.get(anchor.blockId)?.frame || null;
      framed.delete(anchor.blockId); // The feature has its own illustrated step.
      const sections = Q.sectionAssembly.build(state, anchor, items, { seam, size, frame, block, bands });
      return sections ? { sections, framed } : incomplete;
    }

    // Read rows from the same physical boxes as the diagrams. Keep the
    // unrounded placements even when the as-cut measurements change.
    const lines = Q.sectionAssembly.rowsOf({ left: 0, top: 0, width: centre.width, height: centre.height },
      items, (w, h) => size(w, h, seam));
    if (!lines) return incomplete;
    const rows = [], diagrams = [], continuous = new Map();
    let blockRow = 0, band = 0;
    for (const line of lines) {
      const frames = line.items.filter((item) => item.kind === 'block' || item.kind === 'plain')
        .map(({ left, w }) => ({ left, w }));
      const label = frames.length ? 'Row ' + (++blockRow) : 'Sashing ' + (++band);
      if (!frames.length && line.items.length === 1) continuous.set(line.items[0].ids[0], label);
      rows.push({ label, items: line.items.map(({ ids, left, top, w, h, ...item }) => item) });
      diagrams.push({ top: line.top, height: line.size.height, units: line.items.map((item) => item.ids), frames });
    }
    return { continuous, framed, grid: {
      across, down, block, row: size(centre.width, height, seam),
      counts: [...counts.values()], rows, drawing: { width, gap, diagrams },
      sashing: sashing && { width: gap, band: size(centre.width, gap, seam), ...bands },
    } };
  }

  // Keep one instruction per distinct joined cut, naming the affected rows
  // when different prints or precuts are used between block rows.
  function sashingJoins(continuous, fabrics) {
    const cuts = Q.cutAllocation.cutsForPieces(fabrics, continuous), joins = new Map();
    for (const [id, label] of continuous) {
      const cut = cuts.get(id);
      if (!cut?.joinWidth) continue;
      if (!joins.has(cut)) joins.set(cut, { ...cut, labels: [] });
      joins.get(cut).labels.push(label);
    }
    return [...joins.values()];
  }

  // Duplicate names need the letters from this guide. A stand-alone plan
  // without a guide uses library numbers, as block names use design numbers.
  function fabricLabels(fabrics, guide) {
    const counts = new Map();
    for (const { name } of fabrics) counts.set(name, (counts.get(name) || 0) + 1);
    const onPage = new Map(guide?.fabrics.map((f) => [f.fabricId, f]));
    const labels = new Map(fabrics.map(({ id, name }, i) => {
      if (counts.get(name) === 1) return [id, name];
      const label = onPage.has(id) ? Q.cuttingSvg.fabricWords(onPage.get(id)) : name + ' (#' + (i + 1) + ')';
      return [id, label];
    }));
    return (id) => labels.get(id) || Q.cuttingSvg.NO_FABRIC_NAME;
  }

  function build(state, guide) {
    const layout = state.layout;
    if (!layout || (!layout.centre.grids.length && !layout.borders.length)) return null;
    const settings = guide?.settings || Q.cutPlan.settings(state.quilt), { seam } = settings;
    const fabric = fabricLabels(state.fabrics, guide);
    const combined = layout.centre.grids.length > 1 && Q.mixedGrids.combine(state);
    // A temporary join can prune unused defaults. Keep the original design
    // numbers so duplicate names still agree with the cutting list.
    const names = Q.blockMath.blockNames(state.blocks);
    const { grid = null, sections, continuous, framed, note = '' } = blockRows(combined || state, fabric, seam, names);
    const cut = guide ? null : Q.cutPlan.rows(state, settings, Q.cutPlan.sewingOf(state.quilt));
    const checks = guide ? guide.checks : Q.edgeFit.checks(state, settings, cut);
    if (continuous?.size) {
      const fabrics = guide ? guide.fabrics : Q.yardage.planGroups(cut.rows, settings, Q.cuttingSvg.fabricsById(state))
        .map((rows) => ({ rows }));
      grid.sashing.joins = sashingJoins(continuous, fabrics);
    }
    const sizing = Q.edgeFit.sizing(checks);
    const sewn = Q.edgeFit.asCut(checks);
    const centre = sewn ? size(sewn.width, sewn.height, seam) : size(layout.centre.width, layout.centre.height, seam);
    // A verified uniform repeat has whole patches in every block. Use the
    // finished repeat dimensions, then add two outer seam allowances once.
    if (grid && sewn) {
      const x = sewn.width / layout.centre.width, y = sewn.height / layout.centre.height;
      grid.block = size(grid.block.width * x, grid.block.height * y, seam);
      grid.row = size(sewn.width, grid.block.height, seam);
      if (grid.sashing) {
        grid.sashing.width *= x;
        grid.sashing.band = size(sewn.width, grid.sashing.band.height * y, seam);
      }
    }
    const cuts = Q.cutAllocation.borderCuts(layout, guide);
    const strips = layout.borders.map(() => new Map());
    for (const slot of Q.layout.borderSlots(layout)) {
      if (!layout.borders[slot.border].pattern) strips[slot.border].set(slot.side, slot);
    }
    const sizes = Q.laying.borderSizes({ centre, borders: layout.borders });
    let inner = centre;
    const borders = layout.borders.map((border, i) => {
      const { width, height } = sizes[i + 1];
      const outer = size(width, height, seam);
      if (border.pattern) {
        const layer = Q.borderAssembly.build(state, i, inner, outer, { size, seam, cuts, fabric });
        inner = outer;
        return layer;
      }
      const sides = edges.map((side) => strips[i].get(side));
      const fabricIds = sides.map((slot) => slot.fabricId);
      const layer = { number: i + 1, width: border.width, ...(border.endWidth ? { endWidth: border.endWidth } : {}), mitred: !!border.mitred, diagonalJoin: !!border.diagonalJoin,
        inner, outer, fabricIds, sides: fabricIds.map(fabric), cuts: sides.map((slot) => cuts.get(slot.id)) };
      inner = outer;
      return layer;
    });
    return { seam, centre, grid, borders, note, ...(sections && { sections }),
      ...(framed?.size && { frames: [...framed.values()] }), ...(sizing ? { sizing } : {}) };
  }

  const dimensions = (w, h) => F(w) + ' × ' + F(h);
  const unfinished = (s) => dimensions(s.unfinishedWidth, s.unfinishedHeight);
  const checkpoint = (s) => unfinished(s) + ' unfinished (' + dimensions(s.width, s.height) + ' finished)';

  function itemLabel(item) {
    if (item.kind === 'strip' || item.kind === 'cornerstone') return item.name + ' ' + item.kind;
    const steps = [];
    if (item.mirror) steps.push('mirror ' + item.mirror);
    if (item.turn) steps.push('turn ' + item.turn + '° clockwise');
    return item.name + (steps.length ? ' (' + steps.join(', then ') + ')' : '');
  }

  function rowText(items) {
    const runs = [];
    for (const item of items) {
      const label = itemLabel(item), last = runs[runs.length - 1];
      if (last && last.fabricId === item.fabricId && last.label === label) last.count++;
      else runs.push({ fabricId: item.fabricId, label, count: 1 });
    }
    return runs.map(({ label, count }) => count === 1 ? label : count + ' × ' + label).join(' → ');
  }

  // Read the placed patches, including their individual turns and mirrors.
  // Group paths by fill so a large repeat doesn't need a DOM node per patch.
  // Printed fabrics show through from the same picture as the fabric key.
  // The outlines and solid colours are independent of that image loading.
  function diagramRenderer(state, picture) {
    const placed = Q.cuttingSvg.placedPieces(state);
    const draw = (left, top, w, h, units, frames = []) => {
      const paths = new Map();
      for (const ids of units) for (const id of ids) {
        const { piece, shape, fabric } = placed.get(id);
        const fill = fabric?.kind === 'image' ? 'none' : fabric?.color || '#ded8cc';
        const wire = Q.geo.shapeBulgeWire(shape);
        const path = wire ? Q.geo.bulgeWireToSvgPath(Q.geo.transformBulgeWire(wire, Q.geo.pieceMatrix(piece, shape)))
          : Q.geo.polygonPath(Q.geo.pieceWorldPoints(piece, shape));
        if (!paths.has(fill)) paths.set(fill, []);
        paths.get(fill).push(path);
      }
      return html`<svg class="as-diagram" viewBox="${left} ${Q.geo.round(top)} ${w} ${h}" aria-hidden="true" focusable="false">
        ${paths.has('none') && html`<image width="${state.quilt.width}" height="${state.quilt.height}" preserveAspectRatio="none" ${picture && html`href="${picture}"`}/>`}
        ${[...paths].map(([fill, parts]) => html`<path fill="${fill}" d="${parts.join('')}"/>`)}
        ${frames}
      </svg>`;
    };
    return { placed, draw };
  }

  function diagramsHtml(state, grid, picture) {
    const { placed, draw } = diagramRenderer(state, picture);
    const { width, gap, diagrams } = grid.drawing;
    const left = Q.layout.toQuilt(state.layout.borders, 0), span = state.layout.centre.width;
    const insetTop = Q.layout.toQuilt(state.layout.borders, 0, 'y');
    const rows = diagrams.map(({ top, height, units, frames }) => {
      const y = insetTop + top;
      const outlines = frames.map((box) =>
        html`<rect x="${left + box.left}" y="${y}" width="${box.w}" height="${height}"/>`);
      return draw(left, y, span, height, units, outlines);
    });
    // A larger first block is a useful sewing key for repeated triangle
    // layouts only when every copy really does face the same way.
    const first = diagrams[0].units[0], count = grid.counts[0].count;
    const repeat = grid.counts.length === 1 && count > 1 && grid.rows.every((row) =>
      row.items.every((item) => !item.turn && !item.mirror)) && first.some((id) => placed.get(id).shape.type === 'hst');
    const detail = repeat && html`<figure class="as-detail">${draw(left, insetTop, width, diagrams[0].height, [first])}
      <figcaption><strong>One block · top edge up</strong><br>Match each diagonal and fabric position.
        Keep all ${count} blocks facing this way.</figcaption></figure>`;
    return { rows, detail, ratio: span / Math.max(diagrams[0].height, gap) };
  }

  function rowsHtml({ grid }, diagrams) {
    const { block, row, across, down, counts, rows, sashing: s } = grid;
    const list = counts.map((c) => c.count + ' × ' + c.name + (c.mirrored ? ' (' + c.mirrored + ' mirrored)' : ''));
    return html`<h3>Prepare the blocks · ${across} across × ${down} down</h3>
      <p>${list.join(' · ')}</p>
      <p class="as-check">Check each block at ${checkpoint(block)}.</p>
      ${counts.some((c) => c.mirrored) && html`<p>For mirrored blocks, reverse the patch layout with the fabric faces visible. Apply any turn after piecing.</p>`}
      ${diagrams.detail}
      <h3>Lay out the rows</h3>
      <p>Work from left to right. Match the diagrams with the fabric faces up.${across > 1 ? ' Sew each row together and press.' : ''}</p>
      ${s?.uprights > 0 && html`<p>Sew ${s.uprights} upright ${s.uprights === 1 ? 'strip' : 'strips'} between blocks, ${F(s.width)} wide when finished.</p>`}
      ${s?.cornerstones > 0 && html`<p>For the sashing rows, alternate ${s.strips} strips and ${s.cornerstones} ${s.cornerstones === 1 ? 'cornerstone' : 'cornerstones'} in total. Start and end each row with a strip.
        Press seams toward the sashing strips in both kinds of row so the seams nest. Pin each cornerstone intersection.</p>`}
      ${s?.strips > 0 && !s.cornerstones && html`<p>Use one continuous strip across the quilt between each pair of block rows.
        ${s.joins.map(({ labels, ref, width, joinWidth }) => html`
          ${labels.length < s.strips && html`<strong>${labels.join(', ')}${ref && ' · ' + ref}</strong> · `}
          The ${F(width)} length exceeds the ${F(joinWidth)} fabric width. Join pieces end to end as shown in the cutting list.`)}
        ${across > 1 && 'Mark the upright strip positions on both long edges and pin the rows to those marks.'}</p>`}
      <ul class="as-rows" style="--row-ratio:${diagrams.ratio}">${rows.map(({ label, items }, i) => html`<li>
        <span><strong>${label}</strong> · ${rowText(items)}</span>${diagrams.rows[i]}</li>`)}</ul>
      ${across > 1 && html`<p class="as-check">Block rows should measure ${unfinished(row)} unfinished.</p>`}
      ${s?.strips > 0 && html`<p class="as-check">Sashing rows should measure ${unfinished(s.band)} unfinished.</p>`}
      ${down > 1 && html`<p>Pin matching points, then sew the rows together from top to bottom. Press after each seam.</p>`}`;
  }

  // Use the actual cut sizes, including mitre tails and directional fabric
  // orientation. A pair may be split between two fabrics and two rows.
  function pairLabel(cuts, start) {
    const [a, b] = cuts.slice(start, start + 2);
    const pair = edges.slice(start, start + 2).join(' and ');
    const label = (cut, side) => cut.ref + ' · ' + side + ' · ' + dimensions(cut.width, cut.height);
    if (!a || !b) return pair[0].toUpperCase() + pair.slice(1);
    return a.ref === b.ref ? label(a, pair) + ' each' : label(a, edges[start]) + ' / ' + label(b, edges[start + 1]);
  }

  function borderHtml({ number, width, endWidth, mitred, diagonalJoin, inner, outer, fabricIds, sides, cuts }) {
    const oneFabric = fabricIds.every((id) => id === fabricIds[0]);
    return html`<div class="as-border">
      <h3>Border ${number} · ${F(width)}${endWidth && ' sides, ' + F(endWidth) + ' ends'} finished · ${mitred ? 'Mitred' : 'Butted'} corners${oneFabric && ' · ' + sides[0]}</h3>
      ${!oneFabric && html`<p>${['Left', 'Right', 'Top', 'Bottom'].map((side, i) => side + ' in ' + sides[i]).join(' · ')}</p>`}
      ${diagonalJoin && html`<p>Use diagonal joins where strips need piecing.</p>`}
      ${mitred ? html`<p><strong>${pairLabel(cuts, 0)}</strong><br><strong>${pairLabel(cuts, 2)}</strong></p>
        <p>Measure through the centre both ways. Centre the extra-long strips on all four edges. Start and end each seam one seam allowance from the raw corners. Match adjacent strips and sew the 45° mitres. Check that each corner lies flat before trimming.</p>`
        : html`<p><strong>1. ${pairLabel(cuts, 0)}</strong><br>Measure down the centre before trimming. Sew the left and right strips first.
          Check for ${dimensions(outer.unfinishedWidth, inner.unfinishedHeight)} unfinished.</p>
        <p><strong>2. ${pairLabel(cuts, 2)}</strong><br>With the sides attached, measure across the centre before trimming. Sew on the top and bottom strips.</p>`}
      <p class="as-check">After border ${number}, check for ${checkpoint(outer)}.</p>
    </div>`;
  }

  function planHtml(state, guide, picture = '') {
    const plan = build(state, guide);
    if (!plan) return '';
    const { seam, grid, sections, centre, note, borders, sizing } = plan;
    const draw = (sections || borders.some((b) => b.pattern)) && diagramRenderer(state, picture).draw;
    return String(html`<section class="as-plan">
      <h2>ASSEMBLY PLAN</h2>
      <p>For one quilt top with ${F(seam)} seams. Unfinished sizes include the seam allowance on each outer edge.</p>
      ${sizing && html`<p class="as-note"><strong>Check the size before cutting.</strong> ${sizing.text}
        ${sizing.asCut ? 'The checkpoints below use the listed cuts.' :
          'The measurements below are design targets. Test one block first. Trim excess only if the seam allowance and points will remain intact. If the block is too small, adjust the design before cutting more.'}</p>`}
      ${(grid || sections) && Q.draftAssembly.html(state, guide, seam)}
      ${plan.frames?.map(({ name, count, frame, mirrored }) => html`<section class="as-frame">
        <h3>Frame each block · ${count} × ${name}</h3>
        ${mirrored && html`<p>For mirrored copies, mirror the frame fabrics with the inner block.</p>`}
        ${Q.sectionAssembly.frameHtml(frame, unfinished)}
        <p>Turn the completed block as shown in the layout.</p>
      </section>`)}
      ${sections && Q.sectionAssembly.html(state, sections, { draw, rowText, unfinished })}
      ${grid && rowsHtml(plan, diagramsHtml(state, grid, picture))}
      ${note && html`<p class="as-note">${note}</p>`}
      ${(grid || sections || borders.length > 0) && html`<p class="as-check">Centre target · ${checkpoint(centre)}.</p>`}
      ${borders.length > 0 && html`<p>Add borders from the inside out. Match midpoints before sewing.</p>`}
      ${borders.map((layer) => layer.pattern ? Q.borderAssembly.html(layer, { draw, unfinished, checkpoint }) : borderHtml(layer))}
    </section>`);
  }

  Q.assemblyPlan = { build, html: planHtml };
})((globalThis.Q = globalThis.Q || {}));
