/* A straight grid can hold different linked designs of the same finished size
 * and one larger design spanning a rectangle of cells.
 * Its block supplies the cell size and default design. Only copies of another
 * design need a cell.block. The original shapes, part ids and poses stay intact. */
(function (Q) {
  'use strict';

  const mixed = (grid) => grid.cells.some((cell) => cell.block);
  const near = (a, b) => Math.abs(a - b) <= 0.00011;
  // Resize keeps unrounded definition sizes. Allow floating-point noise there
  // without relaxing the exact position check for a saved member.
  const sameSize = (a, b) => a && b && Math.abs(a.width - b.width) <= 1e-9 && Math.abs(a.height - b.height) <= 1e-9;
  const storedCount = (grids) => grids.reduce((n, g) => n + 1 + g.cells.filter((c) => c.block).length, 0);
  const withGrids = (layout, grids) => ({ ...layout, centre: { ...layout.centre, grids } });

  // A grid always names its default, even when only other designs are
  // visible. This rule applies both to live mixed grids and to their separate
  // one-design grids on disk. Keep the library order and unchanged references.
  function definitionsInUse(blocks, grids) {
    const named = new Set(grids.map((grid) => grid.block));
    for (const grid of grids) for (const cell of grid.cells) if (cell.block) named.add(cell.block);
    const kept = blocks.filter((block) => named.has(block.id));
    return kept.length === blocks.length ? blocks : kept;
  }

  // Cell edits and joins both store the most frequent design as the default.
  // Keep the old default on ties. Each other design costs a member grid on disk.
  function withCells(grid, cells) {
    const counts = new Map([[grid.block, 0]]);
    for (const cell of cells) {
      if (!cell.copy) continue;
      const id = cell.block || grid.block;
      counts.set(id, (counts.get(id) || 0) + 1);
    }
    let block = grid.block;
    for (const [id, count] of counts) if (count > counts.get(block)) block = id;
    const normalized = cells.map((cell) => {
      if (!cell.copy) return cell;
      const id = cell.block || grid.block;
      if (id === block) return cell.block ? { copy: cell.copy, ids: cell.ids } : cell;
      return cell.block ? cell : { ...cell, block: id };
    });
    const hasPlain = cells.some((c) => c.plain);
    const arrangement = grid.arrangement === 'alternate' && (!hasPlain || normalized.some((c) => c.block))
      ? 'straight' : grid.arrangement;
    return { ...grid, block, cells: normalized, arrangement, plainFabric: hasPlain ? grid.plainFabric : null };
  }

  // The parent always names the original cell size, even if every remaining
  // copy is a member. A stale span must never hide another block or strip.
  function validSpan(grid, blocks) {
    if (!grid.span) return true;
    if (!Q.laying.spanFits(grid) || !['straight', 'turned'].includes(grid.arrangement) ||
        grid.cells.length !== grid.across * grid.down || grid.triangles || (grid.sashing && !grid.sashing.cornerstones)) return false;
    const anchor = grid.cells[grid.span.index], size = blocks.find((b) => b.id === grid.block);
    const feature = blocks.find((b) => b.id === anchor?.block);
    if (!size?.parts.length || !feature?.parts.length || !anchor.copy ||
        Q.blockMath.coveringTurn(grid.arrangement, feature, anchor.copy.rotation) === null) return false;
    const { w, h } = Q.laying.spanSize(grid, size.width, size.height);
    if (!sameSize(feature, { width: w, height: h })) return false;
    if (grid.cells.some((c, i) => Q.laying.coveredBySpan(grid, i) && Object.keys(c).length)) return false;
    if (!grid.sashing) return true;
    const slots = Q.laying.sashing(grid, size.width, size.height), { own } = grid.sashing;
    return Q.geo.isPlainObject(own) && slots.length === Object.keys(own).length &&
      slots.every(({ key }) => Q.geo.isIdentifier(own[key]?.id));
  }

  // Only join a complete rectangle of aligned, adjacent copies. An empty
  // space, overlap or off-grid block must never be silently filled or moved.
  function combine(state) {
    const { centre } = state.layout, { grids } = centre;
    if (grids.length < 2) return null;
    const byId = new Map(state.blocks.map((d) => [d.id, d]));
    const size = byId.get(grids[0].block);
    if (!size || grids.some((g) => g.span || g.sashing || !['straight', 'turned'].includes(g.arrangement) ||
      !sameSize(size, byId.get(g.block)) || g.cells.some((c) => !c.copy))) return null;
    const left = Math.min(...grids.map((g) => g.left)), top = Math.min(...grids.map((g) => g.top));
    const slots = new Map();
    let across = 0, down = 0;
    for (const g of grids) {
      for (const p of Q.layout.placesOf(g, size)) {
        const x = Math.round((p.left - left) / size.width), y = Math.round((p.top - top) / size.height);
        const key = y + ':' + x;
        if (!near(left + x * size.width, p.left) || !near(top + y * size.height, p.top) || slots.has(key)) return null;
        const { block = g.block, copy, ids } = g.cells[p.index];
        slots.set(key, { block, copy, ids });
        across = Math.max(across, x + 1);
        down = Math.max(down, y + 1);
      }
    }
    if (slots.size !== across * down || Math.max(across, down) > Q.blockMath.MAX_BLOCKS) return null;
    const cells = Array.from({ length: slots.size }, (_, i) => slots.get(Math.floor(i / across) + ':' + i % across));
    const grid = withCells({ id: grids[0].id, left, top, block: grids[0].block, across, down, arrangement: 'straight',
      plainFabric: null, triangles: null, sashing: null }, cells);
    if (storedCount([grid]) > Q.layout.MAX_GRIDS) return null;
    const layout = withGrids(state.layout, [grid]), blocks = definitionsInUse(state.blocks, [grid]);
    const view = Q.layout.view({ ...state, blocks, layout }, Q.layout.libraryOf(state.shapes));
    return { ...state, blocks, layout, pieces: view.pieces, shapes: view.shapes };
  }

  // Older readers drop the members field on save, but preserve grid ids.
  // Record the original cell and parent in the id when it fits the v2 limit.
  const memberId = (parent, index) => 'grd_member_' + index + '_' + parent;
  const memberPattern = /^grd_member_(0|[1-9]\d*)_(.+)$/;
  const serialMember = /^grd_member_[1-9]\d*$/;

  // A v2 reader knows one definition per grid. Save the other copies as
  // ordinary 1 x 1 grids in their actual positions, leaving holes in the
  // parent. Older readers can still draw, cut and edit every linked design.
  // The optional members map lets this reader restore one editable grid.
  function stored({ layout, blocks }) {
    const { grids } = layout.centre;
    if (!grids.some(mixed)) return layout;
    const names = new Set(grids.map((g) => g.id));
    let serial = 0;
    return withGrids(layout, grids.flatMap((g) => {
      if (!mixed(g)) return [g];
      const members = {}, children = [];
      const places = Q.layout.placesOf(g, blocks.find((d) => d.id === g.block));
      const cells = g.cells.map((cell, i) => {
        if (!cell.block) return cell;
        const { left, top } = places[i];
        let id = memberId(g.id, i);
        if (!Q.geo.isIdentifier(id) || names.has(id)) {
          do { id = 'grd_member_' + (++serial); } while (names.has(id));
        }
        names.add(id);
        members[i] = id;
        children.push({ id, left, top, block: cell.block, arrangement: 'straight', across: 1, down: 1,
          cells: [{ copy: cell.copy, ids: cell.ids }], plainFabric: null, triangles: null, sashing: null });
        return {};
      });
      return [{ ...g, cells, members }, ...children];
    }));
  }

  // A legacy save loses every map. Never substitute guesses for an explicit
  // map, even a damaged or empty one. Unrelated one-cell grids can share a
  // position, so skip those locations when recovering from ids alone.
  function recoveredMembers(grids) {
    const members = new Map(), occupied = new Set(), ambiguous = new Set();
    const location = (g) => g.left + ',' + g.top;
    for (const g of grids) {
      if (g.cells.length !== 1 || !Object.keys(g.cells[0]).length) continue;
      const key = location(g);
      if (occupied.has(key)) ambiguous.add(key);
      occupied.add(key);
    }
    for (const g of grids) {
      const match = memberPattern.exec(g.id);
      if (!match || ambiguous.has(location(g))) continue;
      const [, index, parent] = match;
      if (!members.has(parent)) members.set(parent, {});
      members.get(parent)[index] = g.id;
    }
    return members;
  }

  // Only use the hints after the normal reader has validated the component
  // grids. If a member was moved, edited into another layout or removed, keep
  // the independent grids. A stale hint can never take away a patch.
  function restore(tree) {
    const originals = tree.layout.centre.grids;
    const explicit = originals.some((g) => 'members' in g);
    const recovered = explicit ? new Map() : recoveredMembers(originals);
    if (!explicit && !recovered.size && !originals.some((g) => g.span)) return tree;
    const grids = originals.map(({ members, span, ...grid }) => grid);
    const seen = new Set(), combined = new Map();
    const nodes = new Map(grids.map((g) => [g.id, g]));
    const byId = new Map(tree.blocks.map((d) => [d.id, d]));
    for (const original of originals) {
      const members = explicit ? original.members : recovered.get(original.id);
      if (!Q.geo.isPlainObject(members)) continue;
      const g = nodes.get(original.id), size = byId.get(g?.block);
      if (!size || g.arrangement === 'onPoint' || g.triangles || seen.has(g.id) || combined.has(g.id)) continue;
      const places = Q.layout.placesOf(g, size), cells = g.cells.slice(), taken = new Set();
      let feature;
      for (const [key, id] of Object.entries(members)) {
        const child = nodes.get(id), p = places[key];
        if (!Object.hasOwn(places, key) || !p || String(p.index) !== key || Object.keys(cells[key]).length || !child || child === g ||
          (id !== memberId(g.id, key) && !serialMember.test(id)) ||
          seen.has(id) || taken.has(id) || combined.has(id) || child.arrangement !== 'straight' ||
          child.sashing || child.cells.length !== 1 || !child.cells[0].copy ||
          p.left !== child.left || p.top !== child.top) continue;
        if (!sameSize(size, byId.get(child.block))) {
          if (explicit && original.span?.index === p.index) feature = child;
          continue;
        }
        cells[key] = child.block === g.block ? child.cells[0] : { ...child.cells[0], block: child.block };
        taken.add(id);
      }
      // Validate the feature last, after other members have claimed their
      // cells. An occupied covered cell invalidates the span, never the copy.
      const restored = { ...g, cells };
      if (feature) {
        const { index } = original.span;
        cells[index] = { ...feature.cells[0], block: feature.block };
        if (validSpan({ ...restored, span: original.span }, tree.blocks)) {
          restored.span = original.span;
          taken.add(feature.id);
        } else cells[index] = {};
      }
      if (taken.size) {
        for (const id of taken) seen.add(id);
        combined.set(g.id, restored);
      }
    }
    const restored = grids.filter((g) => !seen.has(g.id)).map((g) => combined.get(g.id) || g);
    return { ...tree, layout: withGrids(tree.layout, restored) };
  }

  Q.mixedGrids = { combine, definitionsInUse, withCells, mixed, sameSize, storedCount, stored, restore, validSpan };
})((globalThis.Q = globalThis.Q || {}));
