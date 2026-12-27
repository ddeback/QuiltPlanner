/* A straight grid can hold different linked designs of the same finished size
 * and one larger design spanning a rectangle of cells.
 * Its block supplies the cell size and default design. Only copies of another
 * design need a cell.block. The original shapes, part ids and poses stay intact. */

import { blockMath } from './block-math.js';
import { geo } from './geometry.js';
import { laying } from './laying.js';
import { layout as layoutApi } from './layout.js';

const mixed = (grid) => grid.cells.some((cell) => cell.block);
const near = (a, b) => Math.abs(a - b) <= 0.00011;
// Equivalent fractions and decimals scale together. Compare the unrounded
// sides proportionally, retaining the old minimum tolerance below one inch.
// Saved positions still have to match exactly in memberAt.
const sameSide = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, a, b);
const sameSize = (a, b) => a && b && sameSide(a.width, b.width) && sameSide(a.height, b.height);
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

// Reject edits that would leave an ordinary member detached on reopen.
// A spanning feature is checked against its full rectangle in validSpan.
function validMembers(grids, blocks) {
  const byId = new Map(blocks.map((b) => [b.id, b]));
  return grids.every((grid) => {
    const size = byId.get(grid.block);
    return grid.cells.every((cell, i) =>
      !cell.block || i === grid.span?.index || sameSize(size, byId.get(cell.block)));
  });
}

// The parent always names the original cell size, even if every remaining
// copy is a member. A stale span must never hide another block or strip.
function validSpan(grid, blocks) {
  if (!grid.span) return true;
  if (!laying.spanFits(grid) || !['straight', 'turned'].includes(grid.arrangement) ||
      grid.cells.length !== grid.across * grid.down || grid.triangles || (grid.sashing && !grid.sashing.cornerstones)) return false;
  const anchor = grid.cells[grid.span.index], size = blockMath.definitionById(blocks, grid.block);
  const feature = blockMath.definitionById(blocks, anchor?.block);
  if (!size?.parts.length || !feature?.parts.length || !anchor.copy ||
      blockMath.coveringTurn(grid.arrangement, feature, anchor.copy.rotation) === null) return false;
  const { w, h } = laying.spanSize(grid, size.width, size.height);
  if (!sameSize(feature, { width: w, height: h })) return false;
  if (grid.cells.some((c, i) => laying.coveredBySpan(grid, i) && Object.keys(c).length)) return false;
  if (!grid.sashing) return true;
  const slots = laying.sashing(grid, size.width, size.height), { own } = grid.sashing;
  return geo.isPlainObject(own) && slots.length === Object.keys(own).length &&
    slots.every(({ key }) => geo.isIdentifier(own[key]?.id));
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
    for (const p of layoutApi.placesOf(g, size)) {
      const x = Math.round((p.left - left) / size.width), y = Math.round((p.top - top) / size.height);
      const key = y + ':' + x;
      if (!near(left + x * size.width, p.left) || !near(top + y * size.height, p.top) || slots.has(key)) return null;
      const { block = g.block, copy, ids } = g.cells[p.index];
      slots.set(key, { block, copy, ids });
      across = Math.max(across, x + 1);
      down = Math.max(down, y + 1);
    }
  }
  if (slots.size !== across * down || Math.max(across, down) > blockMath.MAX_BLOCKS) return null;
  const cells = Array.from({ length: slots.size }, (_, i) => slots.get(Math.floor(i / across) + ':' + i % across));
  const grid = withCells({ id: grids[0].id, left, top, block: grids[0].block, across, down, arrangement: 'straight',
    plainFabric: null, triangles: null, sashing: null }, cells);
  if (storedCount([grid]) > layoutApi.MAX_GRIDS) return null;
  const layout = withGrids(state.layout, [grid]), blocks = definitionsInUse(state.blocks, [grid]);
  const view = layoutApi.view({ ...state, blocks, layout }, layoutApi.libraryOf(state.shapes));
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
    const places = layoutApi.placesOf(g, blockMath.definitionById(blocks, g.block));
    const cells = g.cells.map((cell, i) => {
      if (!cell.block) return cell;
      const { left, top } = places[i];
      let id = memberId(g.id, i);
      if (!geo.isIdentifier(id) || names.has(id)) {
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

// A saved hint may only point to a separate one-cell grid exactly at
// this empty position. Never consume a member twice, even across parents.
function memberAt(parent, key, child, place, claimed, taken) {
  if (!place || String(place.index) !== key || Object.keys(parent.cells[key]).length) return false;
  if (!child || child === parent || claimed.has(child.id) || taken.has(child.id)) return false;
  if (child.id !== memberId(parent.id, key) && !serialMember.test(child.id)) return false;
  return child.arrangement === 'straight' && !child.sashing && child.cells.length === 1 &&
    child.cells[0].copy && place.left === child.left && place.top === child.top;
}

// Only restore a feature after its neighbours have claimed their cells.
// A rejected span leaves its child as an independent grid.
function restoreFeature(grid, span, child, blocks) {
  const { index } = span;
  grid.cells[index] = { ...child.cells[0], block: child.block };
  if (!validSpan({ ...grid, span }, blocks)) {
    grid.cells[index] = {};
    return false;
  }
  grid.span = span;
  return true;
}

function restoreMembers(grid, size, members, span, context) {
  const { nodes, byId, claimed, blocks } = context;
  const places = layoutApi.placesOf(grid, size), cells = grid.cells.slice(), taken = new Set();
  let feature;
  for (const [key, id] of Object.entries(members)) {
    if (!Object.hasOwn(places, key)) continue;
    const child = nodes.get(id);
    if (!memberAt(grid, key, child, places[key], claimed, taken)) continue;
    if (!sameSize(size, byId.get(child.block))) {
      if (span?.index === places[key].index) feature = child;
      continue;
    }
    cells[key] = child.block === grid.block ? child.cells[0] : { ...child.cells[0], block: child.block };
    taken.add(id);
  }
  const restored = { ...grid, cells };
  if (feature && restoreFeature(restored, span, feature, blocks)) taken.add(feature.id);
  if (!taken.size) return;
  for (const id of taken) claimed.set(id, null);
  claimed.set(grid.id, restored);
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
  const nodes = new Map(grids.map((g) => [g.id, g]));
  const byId = new Map(tree.blocks.map((d) => [d.id, d]));
  // A claimed parent becomes its combined grid. Its children disappear
  // from the top level only after the parent has accepted them.
  const claimed = new Map();
  const context = { nodes, byId, claimed, blocks: tree.blocks };
  for (const original of originals) {
    const members = explicit ? original.members : recovered.get(original.id);
    if (!geo.isPlainObject(members) || claimed.has(original.id)) continue;
    const grid = nodes.get(original.id), size = byId.get(grid.block);
    if (!size || grid.arrangement === 'onPoint' || grid.triangles) continue;
    restoreMembers(grid, size, members, explicit ? original.span : undefined, context);
  }
  const restored = grids.map((g) => claimed.has(g.id) ? claimed.get(g.id) : g).filter(Boolean);
  return { ...tree, layout: withGrids(tree.layout, restored) };
}

export const mixedGrids = { combine, definitionsInUse, withCells, mixed, sameSize, storedCount, stored, restore, validMembers, validSpan };
