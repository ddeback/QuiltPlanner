/* Follow the guide's cuts back to patches on the quilt. No second cut plan or per-block yardage rounding. */
(function (Q) {
  'use strict';

  const { isBindingRow, patches, join } = Q.guideFields;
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
      const position = layer.mitred ? Q.guideFields.andList([...uprights, ...crosswise]) + ' · mitred corners'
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

  Q.cutAllocation = { build, requirements, reference, borderLabel, borderCuts, cutsForPieces, patternUses };
})((globalThis.Q = globalThis.Q || {}));
