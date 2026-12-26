/* Follow the guide's cuts back to patches on the quilt. No second cut plan or per-block yardage rounding. */
(function (Q) {
  'use strict';

  const { html: markup } = Q.markup;
  const { F, plural, sizes, yards, unitCount, cutSizeText, isBindingRow } = Q.cuttingSvg;
  const uses = {
    loose: 'loose pieces', cell: 'unlinked blocks', strip: 'sashing', cornerstone: 'cornerstones',
    plain: 'plain blocks', triangle: 'setting triangles', border: 'borders',
  };

  // A mixed grid can hold several definitions. The placed patch carries the actual link.
  function destinations(state) {
    const blocks = new Map(), other = new Map();
    for (const [blockId, name] of Q.blockMath.blockNames(state.blocks || [])) {
      blocks.set(blockId, { kind: 'block', blockId, name });
    }
    const byPiece = new Map();
    for (const piece of state.pieces) {
      const link = piece.block && blocks.get(piece.block.id);
      if (link) {
        byPiece.set(piece.id, link);
        continue;
      }
      const kind = piece.origin?.kind || 'loose';
      const border = kind === 'border' ? Q.layout.borderIndexOf(piece.origin.node) : -1;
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
          if (use.kind === 'border') roles.add(state.layout.borders.length > 1 ? use.name.replace('border', 'Border') : 'Border');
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
        return { ref: ref(i), source: row, count: row.pieceIds.length * copies, allocations: allocations(counts), takes };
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
      : join(line.allocations.map((a) => a.count + ' for ' + a.name));
    const detail = notes(line, joinText);
    return markup`<tr><th scope="row">${line.ref} · ${cut(row)}</th>
      <td>${destination}${detail && markup` <small>${detail}</small>`}</td></tr>`;
  }

  function fabricHtml(f, joinText) {
    const label = f.name === f.letter || String(f.name).startsWith(f.letter + ' ') ? f.name : f.letter + ' ' + f.name;
    return markup`<section class="ca-fabric"><h3>${label} · ${patches(f.count)}</h3>
      <p class="ca-total">${supply(f)}</p>
      <table class="ca-table" aria-label="${label}"><tbody>
        <tr><th scope="col">Cut</th><th scope="col">Where it goes</th></tr>
        ${f.rows.map((line) => rowHtml(line, joinText))}</tbody></table></section>`;
  }

  function html(state, guide, joinText) {
    if (!guide.fabrics.length) return '';
    const { count, copies, fabrics, groups } = build(state, guide);
    const spares = groups.filter((g) => g.spare).map((g) =>
      plural(g.spare, ...units[g.set]) + ' finishing at ' + sizes(g.finished) + ' (' + g.fabrics.map((f) => f.letter).join(' + ') + ')');
    return String(markup`<div class="ca-section">
      <p class="ca-intro">${patches(count)}${copies > 1 && ' for ' + copies + ' copies'} in cutting guide order.
        The right column counts patches in the quilt. Shared cuts are included once.</p>
      ${fabrics.map((f) => fabricHtml(f, joinText))}
      ${spares.length > 0 && markup`<p class="ca-total">Spare units from sewing first · ${join(spares)}</p>`}
    </div>`);
  }

  Q.cutAllocation = { build, html, requirements, reference };
})((globalThis.Q = globalThis.Q || {}));
