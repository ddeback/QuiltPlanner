/* Assembly for one quilt top. The layout supplies the sewing order. Finished
 * dimensions grow by one seam allowance on each raw edge, once per unit. */
(function (Q) {
  'use strict';

  const { html } = Q.markup;
  const F = Q.cutPlan.formatTarget;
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

  function blockRows(state, fabric, seam) {
    const { centre } = state.layout, [grid] = centre.grids;
    if (!grid) return { note: 'The centre has no linked rows. Check the layout and piece the centre before adding borders.' };
    if (centre.grids.length !== 1 || centre.pieces.length || grid.arrangement === 'pieced')
      return { note: 'The centre includes separate grids or loose pieces. Check their placement by eye before joining rows.' };
    if (grid.arrangement === 'onPoint')
      return { note: 'These blocks are on point. Check the diagonal rows and how you will fill the edges before sewing.' };

    const { across, down, sashing } = grid;
    const definitions = new Map(state.blocks.map((d) => [d.id, d]));
    const names = Q.blockMath.blockNames(state.blocks);
    const base = definitions.get(grid.block);
    const incomplete = { note: 'Check for missing, unlinked or overlapping pieces. A row plan needs complete rectangular blocks throughout the centre.' };
    if (!base || grid.cells.length !== across * down) return incomplete;
    const { width, height } = base, gap = sashing?.width || 0;
    if (!Q.editCore.fillsCentre(centre, grid, {
      w: across * width + (across - 1) * gap, h: down * height + (down - 1) * gap,
    })) return { note: 'These blocks leave space or extend beyond the centre. Check the layout before joining rows.' };

    const counts = new Map(), rows = [];
    // Every visible centre patch must belong to exactly one cell or sashing slot.
    const remaining = new Set(state.pieces.filter((p) => p.origin?.kind !== 'border').map((p) => p.id));
    const slot = (key, kind) => {
      const field = kind === 'cornerstone' ? 'cornerFabric' : 'fabric';
      const fabricId = Q.layout.slotFabric(sashing, field, key);
      return { kind, fabricId, name: fabric(fabricId) };
    };
    if (sashing && Q.laying.sashing(grid, width, height).some(({ key }) => !remaining.delete(sashing.own[key]?.id))) return incomplete;
    for (let r = 0; r < down; r++) {
      const items = [];
      for (let c = 0; c < across; c++) {
        const cell = grid.cells[r * across + c];
        let item, key;
        if (cell?.plain && remaining.delete(cell.plain.id)) {
          const id = Object.hasOwn(cell.plain, 'fabricId') ? cell.plain.fabricId : grid.plainFabric;
          key = 'plain:' + id;
          item = { kind: 'plain', fabricId: id, name: 'Plain block in ' + fabric(id) };
        } else if (cell?.copy) {
          const block = definitions.get(cell.block ?? grid.block);
          if (!Q.mixedGrids.sameSize(block, base) ||
              !block.parts.every((part) => remaining.delete(cell.ids?.[part.id]))) return incomplete;
          key = block.id;
          if (!counts.has(key) && !fillsBlock(block, state.shapes)) return incomplete;
          const turn = Q.blockMath.coveringTurn(grid.arrangement, block, cell.copy.rotation);
          if (turn === null) return incomplete;
          item = { kind: 'block', name: names.get(block.id), ...pose(cell.copy, turn) };
        } else return incomplete;
        if (!counts.has(key)) counts.set(key, { name: item.name, count: 0, mirrored: 0 });
        const count = counts.get(key);
        count.count++;
        if (item.mirror) count.mirrored++;
        if (sashing && c) items.push(slot(`u:r${r}:c${c - 1}`, 'strip'));
        items.push(item);
      }
      rows.push({ label: 'Row ' + (r + 1), items });
      if (!sashing || r + 1 === down) continue;
      const band = [];
      if (sashing.cornerstones) {
        for (let c = 0; c < across; c++) {
          if (c) band.push(slot(`k:r${r}:c${c - 1}`, 'cornerstone'));
          band.push(slot(`a:r${r}:c${c}`, 'strip'));
        }
      } else band.push(slot(`a:r${r}`, 'strip'));
      rows.push({ label: 'Sashing ' + (r + 1), items: band });
    }
    if (remaining.size) return incomplete;
    return { grid: {
      across, down, block: size(width, height, seam), row: size(centre.width, height, seam),
      counts: [...counts.values()], rows,
      sashing: sashing && {
        width: gap, uprights: (across - 1) * down, band: size(centre.width, gap, seam),
        strips: (down - 1) * (sashing.cornerstones ? across : 1),
        cornerstones: sashing.cornerstones ? (across - 1) * (down - 1) : 0,
      },
    } };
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
    const settings = Q.cutPlan.settings(state.quilt), { seam, width: fabricWidth } = settings;
    const fabric = fabricLabels(state.fabrics, guide);
    const combined = layout.centre.grids.length > 1 && Q.mixedGrids.combine(state);
    const { grid = null, note = '' } = blockRows(combined || state, fabric, seam);
    const checks = guide?.checks ?? Q.edgeFit.checks(state, settings,
      Q.cutPlan.rows(state, settings, Q.cutPlan.sewingOf(state.quilt)));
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
    let inner = centre;
    const borders = layout.borders.map((border, i) => {
      const { width, height } = Q.layout.quiltSize({ centre: inner, borders: [border] });
      const outer = size(width, height, seam);
      const fabricIds = ['left', 'right', 'top', 'bottom'].map((side) => Q.layout.slotFabric(border, 'fabric', side));
      const layer = { number: i + 1, width: border.width, mitred: !!border.mitred, diagonalJoin: !!border.diagonalJoin,
        inner, outer, fabricIds, sides: fabricIds.map(fabric) };
      inner = outer;
      return layer;
    });
    return { seam, fabricWidth, centre, grid, borders, note, ...(sizing ? { sizing } : {}) };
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

  function rowsHtml({ grid, fabricWidth, seam }) {
    const { block, row, across, down, counts, rows, sashing: s } = grid;
    const list = counts.map((c) => c.count + ' × ' + c.name + (c.mirrored ? ' (' + c.mirrored + ' mirrored)' : ''));
    const span = Q.cutPlan.cutSize(row.width, seam);
    return html`<h3>Prepare the blocks · ${across} across × ${down} down</h3>
      <p>${list.join(' · ')}</p>
      <p class="as-check">Check each block at ${checkpoint(block)}.</p>
      ${counts.some((c) => c.mirrored) && html`<p>For mirrored blocks, reverse the patch layout with the fabric faces visible. Apply any turn after piecing.</p>`}
      <h3>Lay out the rows</h3>
      <p>Read each line from left to right. Match the quilt picture before sewing.${across > 1 ? ' Sew each row together and press.' : ''}</p>
      ${s?.uprights > 0 && html`<p>Sew ${s.uprights} upright ${s.uprights === 1 ? 'strip' : 'strips'} between blocks, ${F(s.width)} wide when finished.</p>`}
      ${s?.cornerstones > 0 && html`<p>For the sashing rows, alternate ${s.strips} strips and ${s.cornerstones} ${s.cornerstones === 1 ? 'cornerstone' : 'cornerstones'} in total. Start and end each row with a strip.
        Press seams toward the sashing strips in both kinds of row so the seams nest. Pin each cornerstone intersection.</p>`}
      ${s?.strips > 0 && !s.cornerstones && html`<p>Use one continuous strip across the quilt between each pair of block rows.
        ${span > fabricWidth && html`The ${F(span)} length exceeds the ${F(fabricWidth)} fabric width. Join pieces end to end as shown in the cutting list.`}
        ${across > 1 && 'Mark the upright strip positions on both long edges and pin the rows to those marks.'}</p>`}
      <ul class="as-rows">${rows.map(({ label, items }) => html`<li><strong>${label}</strong> · ${rowText(items)}</li>`)}</ul>
      ${across > 1 && html`<p class="as-check">Block rows should measure ${unfinished(row)} unfinished.</p>`}
      ${s?.strips > 0 && html`<p class="as-check">Sashing rows should measure ${unfinished(s.band)} unfinished.</p>`}
      ${down > 1 && html`<p>Pin matching points, then sew the rows together from top to bottom. Press after each seam.</p>`}`;
  }

  function borderHtml({ number, width, mitred, diagonalJoin, inner, outer, fabricIds, sides }) {
    const fabrics = fabricIds.every((id) => id === fabricIds[0]) ? sides[0]
      : ['Left', 'Right', 'Top', 'Bottom'].map((side, i) => side + ' in ' + sides[i]).join(' · ');
    return html`<div class="as-border">
      <h3>Border ${number} · ${F(width)} finished · ${mitred ? 'Mitred' : 'Butted'} corners</h3>
      <p>${fabrics}</p>
      ${diagonalJoin && html`<p>Use diagonal joins where strips need piecing.</p>`}
      ${mitred ? html`<p>Centre the extra-long strips on all four edges. Start and end each seam one seam allowance from the raw corners. Match adjacent strips and sew the 45° mitres. Check that each corner lies flat before trimming.</p>`
        : html`<p>Sew the left and right strips first. Check for ${dimensions(outer.unfinishedWidth, inner.unfinishedHeight)} unfinished before sewing the top and bottom strips.</p>`}
      <p class="as-check">After border ${number}, check for ${checkpoint(outer)}.</p>
    </div>`;
  }

  function planHtml(state, guide) {
    const plan = build(state, guide);
    if (!plan) return '';
    const { seam, grid, centre, note, borders, sizing } = plan;
    return String(html`<section class="as-plan">
      <h2>ASSEMBLY PLAN</h2>
      <p>For one quilt top with ${F(seam)} seams. Unfinished measurements include the seam allowance on each outer edge. Use the cutting list for cut sizes.</p>
      ${sizing && html`<p class="as-note"><strong>Check the size before cutting.</strong> ${sizing.text}
        ${sizing.asCut ? 'The checkpoints below use the listed cuts.' :
          'The measurements below are design targets. Test one block first. Trim excess only if the seam allowance and points will remain intact. If the block is too small, adjust the design before cutting more.'}</p>`}
      ${grid ? rowsHtml(plan) : html`<p class="as-note">${note}</p>`}
      ${(grid || borders.length > 0) && html`<p class="as-check">Centre target · ${checkpoint(centre)}.</p>`}
      ${borders.length > 0 && html`<p>Measure through the centre before trimming each pair of borders. Match the ends and midpoints. Add the borders from the inside out.</p>`}
      ${borders.map(borderHtml)}
    </section>`);
  }

  Q.assemblyPlan = { build, html: planHtml };
})((globalThis.Q = globalThis.Q || {}));
