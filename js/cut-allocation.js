/* Follow the guide's cuts back to patches on the quilt. No second cut plan or per-block yardage rounding. */
(function (Q) {
  'use strict';

  const { html: markup } = Q.markup;
  const { F, plural, sizes, yards, unitCount, cutSizeText, isBindingRow } = Q.cuttingSvg;
  const uses = {
    loose: 'loose pieces', cell: 'unlinked blocks', strip: 'sashing', cornerstone: 'cornerstones',
    plain: 'plain blocks', triangle: 'setting triangles', border: 'borders',
  };

  // Roles follow positions in a repeat. A quilter may use one fabric for
  // several roles, or recolour a single patch. Reuse the mapping across the
  // individual cutting lines, the requirements key and the assembly plan.
  const byLayout = new WeakMap();
  function patternUses(layout) {
    if (!layout?.borders.some((b) => b.pattern)) return null;
    if (byLayout.has(layout)) return byLayout.get(layout);
    const result = new Map(), groups = new Map();
    const labels = { primary: 'main', secondary: 'contrast', corner: 'corner squares' };
    for (const { border, role, id } of Q.layout.borderSlots(layout)) {
      if (!layout.borders[border].pattern) continue;
      const number = border + 1, label = labels[role], name = 'border ' + number + ' ' + label;
      if (!groups.has(name)) groups.set(name, { kind: 'border', number, role, label, name });
      result.set(id, groups.get(name));
    }
    byLayout.set(layout, result);
    return result;
  }

  // A mixed grid can hold several definitions. The placed patch carries the actual link.
  function destinations(state) {
    const blocks = new Map(), other = new Map();
    for (const [blockId, name] of Q.blockMath.blockNames(state.blocks || [])) {
      blocks.set(blockId, { kind: 'block', blockId, name });
    }
    const byPiece = new Map(patternUses(state.layout));
    const slots = Q.layout.slotsByPiece(state);
    for (const piece of state.pieces) {
      if (byPiece.has(piece.id)) continue;
      const slot = slots.get(piece.id);
      const link = blocks.get(slot?.blockId ?? piece.block?.id);
      if (link) {
        byPiece.set(piece.id, link);
        continue;
      }
      const kind = slot?.kind || piece.origin?.kind || 'loose';
      const border = slot?.border ?? -1;
      const name = border >= 0 ? 'border ' + (border + 1) : uses[kind] || uses.loose;
      if (!other.has(name)) other.set(name, { kind, name });
      byPiece.set(piece.id, other.get(name));
    }
    return byPiece;
  }

  // One line per fabric in the requirements key. The detailed allocations
  // below identify individual blocks. Here a shared fabric gets one amount
  // and a short list of jobs, even when it also supplies the binding.
  function requirements(state, guide) {
    const byPiece = destinations(state);
    const labels = { block: 'Blocks', cell: 'Blocks', plain: 'Plain blocks', loose: 'Patchwork',
      strip: 'Sashing', cornerstone: 'Cornerstones', triangle: 'Setting triangles' };
    return guide.fabrics.map((fabric) => {
      const roles = new Set();
      for (const row of fabric.rows) {
        for (const id of row.pieceIds) {
          const use = byPiece.get(id);
          if (use.kind === 'border') roles.add(state.layout.borders.length > 1 ? use.name.replace('border', 'Border')
            : use.role ? 'Border ' + use.label : 'Border');
          else roles.add(labels[use.kind] || 'Patchwork');
        }
      }
      const ordered = [...roles].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
      if (fabric.rows.some(isBindingRow)) ordered.push('Binding');
      if (fabric.directional) ordered.push('Directional');
      return { fabric, roles: ordered };
    });
  }

  const allocations = (counts) => Array.from(counts, ([use, count]) => ({ ...use, count }));
  const increment = (counts, use, n) => counts.set(use, (counts.get(use) || 0) + n);
  const total = (items) => items.reduce((sum, item) => sum + item.count, 0);

  const reference = (fabric, index) => fabric.letter + (index + 1);

  // A single cutting row may supply several edges, or even other patches
  // as well. Match the saved strip IDs rather than guessing from the sizes.
  const edgePairs = [['left', 'right'], ['top', 'bottom']];
  function borderUses(row, state) {
    if (!state.layout?.borders.length || row.recipe?.kind !== 'rect') return [];
    const uses = [], slots = Q.layout.slotsByPiece(state);
    const sides = new Map();
    for (const id of row.pieceIds) {
      const slot = slots.get(id);
      if (slot?.kind !== 'border' || state.layout.borders[slot.border].pattern) continue;
      if (!sides.has(slot.border)) sides.set(slot.border, new Set());
      sides.get(slot.border).add(slot.side);
    }
    state.layout.borders.forEach((layer, index) => {
      if (!sides.has(index)) return;
      const [uprights, crosswise] = edgePairs.map((pair) => pair.filter((side) => sides.get(index).has(side)));
      const count = uprights.length + crosswise.length;
      if (!count) return;
      const position = layer.mitred ? Q.cuttingSvg.andList([...uprights, ...crosswise]) + ' · mitred corners'
        : join([uprights.length && 'attach ' + uprights.join(' and ') + ' first', crosswise.length && 'attach ' + crosswise.join(' and ') + ' second']);
      const advice = layer.mitred ? 'Keep the extra length for the mitres.'
        : uprights.length && crosswise.length ? 'Measure through the centre before trimming each pair.'
        : crosswise.length ? 'With the sides attached, measure across the centre before trimming.'
        : 'Measure down the centre before trimming.';
      uses.push({ number: index + 1, count, position, advice });
    });
    return uses;
  }

  function borderLabel(row, state) {
    const labels = borderUses(row, state).map(({ number, count, position, advice }) => {
      const label = count === row.pieceIds.length ? 'Border ' : (count * row.count / row.pieceIds.length) + ' for border ';
      return label + number + ' · ' + position + '. ' + advice;
    });
    const pattern = patternUses(state.layout);
    if (pattern) {
      const counts = new Map();
      for (const id of row.pieceIds) if (pattern.has(id)) increment(counts, pattern.get(id), 1);
      for (const [use, count] of counts) {
        const n = count * Q.cutPlan.settings(state.quilt).copies;
        labels.push(patches(n) + ' for ' + use.name + '.');
      }
    }
    return labels.join(' ');
  }

  // Match by physical patch id. A lengthwise cut may be longer than the
  // fabric is wide, and a precut can require joins on a much shorter run.
  function cutsForPieces(fabrics, ids) {
    const cuts = new Map();
    for (const fabric of fabrics) {
      fabric.rows.forEach((row, index) => {
        if (!row.pieceIds.length) return;
        const cut = { ref: fabric.letter && reference(fabric, index), width: row.recipe.cutW, height: row.recipe.cutH,
          ...(row.join && { joinWidth: row.width }),
          ...(row.sewn && { sewn: row.sewn.set }) };
        for (const id of row.pieceIds) {
          if (ids.has(id)) cuts.set(id, cut);
        }
      });
    }
    return cuts;
  }

  function borderCuts(layout, guide) {
    if (!guide || !layout.borders.length) return new Map();
    return cutsForPieces(guide.fabrics, new Set(Q.layout.borderSlots(layout).map((slot) => slot.id)));
  }

  function build(state, guide) {
    const byPiece = destinations(state), { copies } = guide.settings;
    const fabrics = guide.fabrics.map((fabric) => {
      const byFabric = new Map();
      const ref = (i) => reference(fabric, i);
      const rows = fabric.rows.map((row, i) => {
        // Only pieceIds are one per patch. A parent square can yield several patches, and binding has none.
        const counts = new Map();
        for (const id of row.pieceIds) {
          const use = byPiece.get(id);
          increment(counts, use, copies);
          increment(byFabric, use, copies);
        }
        const takes = row.takes ? { from: ref(row.takes.from), cuts: row.takes.cuts } : null;
        const targets = allocations(counts);
        for (const use of borderUses(row, state)) {
          const target = targets.find((a) => a.kind === 'border' && a.name === 'border ' + use.number);
          target.position = use.position;
        }
        return { ref: ref(i), source: row, count: row.pieceIds.length * copies, allocations: targets, takes };
      });
      return { ...fabric, rows, allocations: allocations(byFabric), count: total(rows) };
    });
    // Each sewn group is shared by its partner fabrics. Its spare units belong to the group only.
    return { fabrics, count: total(fabrics), copies, groups: guide.sewing.groups };
  }

  const quantity = (n, unit) => unit === 'yd' ? yards(n) : unitCount(n, unit);
  const patches = (n) => plural(n, 'patch', 'patches');
  const join = (parts) => parts.filter(Boolean).join(' · ');

  function supply({ amount, have, buy, sharesPrecuts }) {
    const need = (amount.atLeast ? 'at least ' : '') + quantity(amount.value, amount.unit);
    return join([
      amount.unit === 'yd' && F(amount.usedInches) + ' in strips',
      'Need ' + need, sharesPrecuts && 'Shared precuts',
      have !== null && quantity(have, amount.unit) + ' on hand',
      have !== null && (buy.toBuy > 0 ? 'Buy ' : '') + buy.text,
    ]);
  }

  function cut(row) {
    if (isBindingRow(row)) return plural(row.cuts, row.bindingGrain === 'bias' ? 'square' : 'strip') + ' at ' + F(row.stripHeight);
    const r = row.recipe;
    if (r.kind === 'template') return patches(row.cuts) + ' by template (' + r.name + ')';
    if (r.kind === 'strip') return plural(row.cuts, r.name) + ' from ' + F(row.stripHeight) + ' strips';
    const name = Q.yardage.cutName(r);
    return plural(row.cuts, name) + ' at ' + cutSizeText(name, r.cutW, r.cutH, row.directional);
  }

  const units = {
    triangleSquares: ['triangle square'], hourglasses: ['hourglass', 'hourglasses'],
    threeFabricHourglasses: ['hourglass', 'hourglasses'], geese: ['flying goose', 'flying geese'], corners: ['corner unit'],
  };

  function partners(sewn) {
    return sewn.partners.map((p) => {
      const count = sewn.partners.length > 1 ? p.squares + ' ' : '';
      return count + 'with ' + [p.letter, p.withLetter].filter(Boolean).join(' + ');
    }).join(', ');
  }

  function notes({ source: row, takes }, joinText) {
    return join([
      row.tooBig && 'Too wide. Check before cutting.',
      row.join && (joinText ? joinText(row) : 'Joined'), row.reversed && 'Reversed',
      takes && takes.cuts + ' from ' + takes.from + ' strip ends',
      row.recipe?.kind === 'square-cut' && plural(row.count, 'triangle') + (row.spare ? ' + ' + row.spare + ' spare' : ''),
      row.sewn && 'Sew first ' + partners(row.sewn),
    ]);
  }

  function rowHtml(line, joinText) {
    const row = line.source;
    const destination = isBindingRow(row) ? (row.bindingGrain === 'bias' ? 'Bias binding' : 'Binding')
      : join(line.allocations.map((a) => join([a.count + ' for ' + a.name, a.position])));
    const detail = notes(line, joinText);
    return markup`<tr><th scope="row">${line.ref} · ${cut(row)}</th>
      <td>${destination}${detail && markup` <small>${detail}</small>`}</td></tr>`;
  }

  function fabricHtml(f, joinText) {
    const label = Q.cuttingSvg.fabricWords(f);
    return markup`<section class="ca-fabric"><h3>${label} · ${patches(f.count)}</h3>
      <p class="ca-total">${supply(f)}</p>
      <table class="ca-table" aria-label="${label}"><tbody>
        <tr><th scope="col">Cut</th><th scope="col">Where it goes</th></tr>
        ${f.rows.map((line) => rowHtml(line, joinText))}</tbody></table></section>`;
  }

  function html(state, guide, joinText) {
    if (!guide.fabrics.length) return '';
    const { count, copies, fabrics, groups } = guide.allocations || build(state, guide);
    const spares = groups.filter((g) => g.spare).map((g) =>
      plural(g.spare, ...units[g.set]) + ' finishing at ' + sizes(g.finished) + ' (' + g.fabrics.map((f) => f.letter).join(' + ') + ')');
    return String(markup`<div class="ca-section">
      <p class="ca-intro">${patches(count)}${copies > 1 && ' for ' + copies + ' copies'} in cutting guide order.
        The right column counts patches in the quilt. Shared cuts are included once.</p>
      ${fabrics.map((f) => fabricHtml(f, joinText))}
      ${spares.length > 0 && markup`<p class="ca-total">Spare units from sewing first · ${join(spares)}</p>`}
    </div>`);
  }

  Q.cutAllocation = { build, html, requirements, reference, borderLabel, borderCuts, cutsForPieces, patternUses };
})((globalThis.Q = globalThis.Q || {}));
