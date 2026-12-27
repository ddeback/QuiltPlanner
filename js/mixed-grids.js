/* A straight grid can hold different linked designs of the same finished size
 * and one larger design spanning a rectangle of cells.
 * The default defines spacing. Every occupied cell owns its placement. */

import { blockMath } from './block-math.js';
import { geo } from './geometry.js';
import { cellOf } from './grid-cells.js';
import { laying } from './laying.js';
import { layout as layoutApi } from './layout.js';
import { measurements } from './measurements.js';
import { recordChecks } from './record-checks.js';

const mixed = grid => grid.cells.some(cell => cell.block && cell.block !== grid.block);

// A feature spans several cells and cannot set their individual size.
function survivingBase(grid, survives) {
  if (survives(grid.block)) return grid.block;
  return grid.cells.find((c, i) => c.copy && i !== grid.span?.index && survives(c.block))?.block;
}
const near = (a, b) => Math.abs(a - b) <= 0.00011;
const { sameSide } = measurements;
const sameSize = (a, b) => a && b && sameSide(a.width, b.width) && sameSide(a.height, b.height);
const withGrids = (layout, grids) => ({ ...layout, centre: { ...layout.centre, grids } });

// The default supplies the cell size even when only other designs are
// visible. Keep the library order and unchanged references.
function definitionsInUse(blocks, grids) {
  const named = new Set(grids.map((grid) => grid.block));
  for (const grid of grids) for (const cell of grid.cells) if (cell.block) named.add(cell.block);
  const kept = blocks.filter((block) => named.has(block.id));
  return kept.length === blocks.length ? blocks : kept;
}

// Cell edits and joins both store the most frequent design as the default.
// Keep the old default on ties.
function withCells(grid, cells) {
  const counts = new Map([[grid.block, 0]]);
  for (const cell of cells) {
    if (!cell.copy) continue;
    const id = cell.block;
    counts.set(id, (counts.get(id) || 0) + 1);
  }
  let block = grid.block;
  for (const [id, count] of counts) if (count > counts.get(block)) block = id;
  const hasPlain = cells.some((c) => c.plain);
  const arrangement = grid.arrangement === 'alternate' && (!hasPlain || cells.some(c => c.block && c.block !== block))
    ? 'straight' : grid.arrangement;
  return { ...grid, block, cells, arrangement, plainFabric: hasPlain ? grid.plainFabric : null };
}

// Compare against each instance's own definition. Two dimensions can be
// equal within measurement tolerance but straddle the square threshold.
function validPose(arrangement, definition, copy) {
  return Boolean(definition && copy && Number.isFinite(copy.rotation) &&
    (copy.flipX === 1 || copy.flipX === -1) && (copy.flipY === 1 || copy.flipY === -1) &&
    blockMath.coveringTurn(arrangement, definition, copy.rotation) !== null);
}

function fitsSetting(grid, base) {
  if (grid.arrangement === 'pieced') return grid.block === undefined;
  if (!base?.parts.length) return false;
  if (grid.arrangement === blockMath.ON_POINT || grid.arrangement === 'turned') return blockMath.isSquareBlock(base);
  return blockMath.LAYOUTS.includes(grid.arrangement);
}

// New copies can still be waiting for ids on a layout change. Use the
// same setting and pose checks here as for a completed grid below.
function validTurns(grids, blocks) {
  const byId = new Map(blocks.map((b) => [b.id, b]));
  return grids.every((grid) => fitsSetting(grid, byId.get(grid.block)) &&
    grid.cells.every((cell) => cell && (!cell.copy || validPose(grid.arrangement, byId.get(cell.block), cell.copy))));
}

const availableGridId = (id, used) => recordChecks.isOwnId(id) && id !== layoutApi.CENTRE && !used.has(id);
const usesCells = grid => Array.isArray(grid.cells) && !Object.hasOwn(grid, 'members');

function validGridFrame(grid) {
  return geo.isCoordinate(grid.left) && geo.isCoordinate(grid.top) &&
    blockMath.isBlockCount(grid.across) && blockMath.isBlockCount(grid.down);
}

// A copy must bind precisely the parts of its own definition, once each.
// The span anchor's dimensions are measured against its rectangle in validSpan.
function validMembers(grids, blocks) {
  const gridIds = new Set();
  const byId = new Map(blocks.map((b) => [b.id, b])), used = new Set();
  function claim(id) {
    if (!recordChecks.isOwnId(id) || used.has(id)) return false;
    used.add(id);
    return true;
  }
  return grids.every((grid) => {
    if (!availableGridId(grid.id, gridIds) || !usesCells(grid)) return false;
    gridIds.add(grid.id);
    const size = byId.get(grid.block);
    if (!fitsSetting(grid, size) || !validGridFrame(grid) ||
        grid.cells.length !== layoutApi.placesCount(grid.across, grid.down, grid.arrangement)) return false;
    return grid.cells.every((raw, i) => {
      const cell = cellOf(raw);
      if (!cell) return false;
      switch (cell.kind) {
        case 'empty': return true;
        case 'plain': return grid.arrangement !== blockMath.ON_POINT && claim(cell.plain.id);
        case 'independent': return cell.pieces.every((piece) => claim(piece?.id));
        case 'linked': {
          const definition = byId.get(cell.block);
          if (!definition?.parts.length || !validPose(grid.arrangement, definition, cell.copy) ||
              (i !== grid.span?.index && !sameSize(size, definition))) return false;
          return Object.keys(cell.ids).length === definition.parts.length &&
            definition.parts.every(({ id }) => Object.hasOwn(cell.ids, id) && claim(cell.ids[id]));
        }
      }
    });
  });
}

// The parent always names the original cell size, even if every remaining
// copy is a member. A stale span must never hide another block or strip.
function validSpan(grid, blocks) {
  if (!Object.hasOwn(grid, 'span')) return true;
  if (!laying.spanFits(grid) || !['straight', 'turned'].includes(grid.arrangement) ||
      grid.cells.length !== grid.across * grid.down || grid.triangles || (grid.sashing && !grid.sashing.cornerstones)) return false;
  const anchor = grid.cells[grid.span.index], size = blockMath.definitionById(blocks, grid.block);
  const feature = blockMath.definitionById(blocks, anchor?.block);
  if (!size?.parts.length || !feature?.parts.length || !validPose(grid.arrangement, feature, anchor.copy)) return false;
  const { w, h } = laying.spanSize(grid, size.width, size.height);
  if (!sameSize(feature, { width: w, height: h })) return false;
  if (grid.cells.some((c, i) => laying.coveredBySpan(grid, i) && cellOf(c)?.kind !== 'empty')) return false;
  return layoutApi.validGridSlots(grid, size);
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
      const { block, copy, ids } = g.cells[p.index];
      slots.set(key, { kind: 'linked', block, copy, ids });
      across = Math.max(across, x + 1);
      down = Math.max(down, y + 1);
    }
  }
  if (slots.size !== across * down || Math.max(across, down) > blockMath.MAX_BLOCKS) return null;
  const cells = Array.from({ length: slots.size }, (_, i) => slots.get(Math.floor(i / across) + ':' + i % across));
  const grid = withCells({ id: grids[0].id, left, top, block: grids[0].block, across, down, arrangement: 'straight',
    plainFabric: null, triangles: null, sashing: null }, cells);
  if (!validMembers([grid], state.blocks)) return null;
  const layout = withGrids(state.layout, [grid]), blocks = definitionsInUse(state.blocks, [grid]);
  const view = layoutApi.view({ ...state, blocks, layout }, layoutApi.libraryOf(state.shapes));
  return { ...state, blocks, layout, pieces: view.pieces, shapes: view.shapes };
}

export const mixedGrids = { survivingBase, cellOf, combine, definitionsInUse, withCells, mixed, sameSize, availableGridId, usesCells, validGridFrame, validMembers, validPose, validSpan, validTurns };
