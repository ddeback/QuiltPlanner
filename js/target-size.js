/* Solve for the framing of whole finished blocks. Only the outer plain
 * border is adjustable. Inner borders and block sizes remain fixed. */

import { blockMath } from './block-math.js';
import { blocks } from './blocks.js';
import { borders as bordersApi } from './borders.js';
import { cutPlan } from './cut-plan.js';
import { editCore } from './edit-core.js';
import { geo } from './geometry.js';
import { gridEdits } from './grid-edits.js';
import { layout } from './layout.js';
import { mixedGrids } from './mixed-grids.js';
import { productionCuts } from './production-cuts.js';
import { recordChecks } from './record-checks.js';

const { CANVAS_SIDE, MAX_NEW_PIECES, fillsCentre, prepare, changeWith, unchangedChange } = editCore;
const { MAX_BLOCKS } = blockMath;
const fits = (n) => Number.isFinite(n) && n >= CANVAS_SIDE.min && n <= CANVAS_SIDE.max;
const isCount = (n) => Number.isInteger(n) && n >= 1 && n <= MAX_BLOCKS;
const stripWidth = (n) => n >= 0.5 && n <= 24 && Number.isInteger(n * 8);
const close = (a, b) => Math.abs(a - b) < 1e-9;
const span = (n, size, gap) => geo.round(n * size + (n - 1) * gap);
const refused = (message) => ({ ok: false, message });

function source(state) {
  state = mixedGrids.combine(state) || state;
  const { centre, borders } = state.layout, [grid] = centre.grids;
  if (centre.pieces.length || centre.grids.length !== 1 || !gridEdits.editable(grid) ||
      grid.cells.some((c) => !c.copy && !c.plain) || borders.some((b) => b.pattern)) return null;
  const block = state.blocks.find((b) => b.id === grid.block), gap = grid.sashing?.width || 0;
  if (!block || !fillsCentre(centre, grid, {
    w: span(grid.across, block.width, gap), h: span(grid.down, block.height, gap),
  })) return null;
  return { state, grid, block, gap, outer: borders.at(-1), inside: borders.slice(0, -1) };
}

// Keep the same slots as Change blocks. In particular, mixed designs can
// contribute very different numbers of patches. A running total by row and
// column gives the cost of each retained rectangle without laying a copy.
function capacity({ state, grid, block, inside, outer }) {
  const kept = Array.from({ length: grid.down + 1 }, () => new Uint32Array(grid.across + 1));
  for (let y = 1; y <= grid.down; y++) {
    let row = 0;
    for (let x = 1; x <= grid.across; x++) {
      const cell = grid.cells[(y - 1) * grid.across + x - 1];
      row += cell.plain ? 1 : Object.keys(cell.ids).length;
      kept[y][x] = kept[y - 1][x] + row;
    }
  }
  const strips = (x, y) => (x - 1) * y + (y - 1) * (grid.sashing?.cornerstones ? 2 * x - 1 : 1);
  return ({ across, down, gap, width }) => {
    const x = Math.min(across, grid.across), y = Math.min(down, grid.down);
    const count = across * down, retained = x * y;
    const plain = grid.arrangement === 'alternate' ? Math.floor(count / 2) - Math.floor(retained / 2) : 0;
    const extra = (count - retained - plain) * block.parts.length + plain;
    const sash = gap ? strips(across, down) : 0;
    const added = extra + sash - (gap && grid.sashing ? strips(x, y) : 0) + (width && !outer ? 4 : 0);
    const size = kept[y][x] + extra + sash + 4 * (inside.length + (width ? 1 : 0));
    return added <= MAX_NEW_PIECES && !editCore.pieceCountRefusal(size, state);
  };
}

// Solve each axis independently. The frame rounds once for every existing
// layer, just as it does when laying the strips in the editor.
function axis(current, target, gap, key, keepBlocks) {
  const original = key === 'width' ? current.grid.across : current.grid.down;
  const answers = [], limit = keepBlocks ? original : MAX_BLOCKS;
  for (let n = keepBlocks ? original : 1; n <= limit; n++) {
    const inner = n === original && gap === current.gap ? current.state.layout.centre[key] : span(n, current.block[key], gap);
    const length = layout.quiltSize({ centre: { width: inner, height: inner }, borders: current.inside })[key];
    if (length > target + 1e-9) break;
    const width = Math.round((target - length) * 4) / 8;
    if ((width === 0 || stripWidth(width)) && close(length + 2 * width, target)) answers.push({ n, width });
  }
  return answers;
}

function ranked(current, { width: targetWidth, height: targetHeight, keepBlocks = true }) {
  const { grid, outer } = current;
  const allowed = capacity(current), results = [];
  // Prioritise familiar strips, then include every width the sash editor accepts on the ruler.
  const eighths = Array.from({ length: 24 * 8 - 3 }, (_, i) => (i + 4) / 8);
  const gaps = [...new Set([current.gap, 0, 2, 1.5, 1, 2.5, 3, 0.5, 3.5, 4, ...eighths])];
  const rank = new Map(gaps.map((gap, i) => [gap, i]));
  for (const gap of gaps) {
    const cols = axis(current, targetWidth, gap, 'width', keepBlocks);
    const rows = axis(current, targetHeight, gap, 'height', keepBlocks);
    for (const { n: across, width } of cols) for (const { n: down, width: endWidth } of rows) {
      if ((width === 0) !== (endWidth === 0) || (gap && across === 1 && down === 1)) continue;
      const retained = Math.min(across, grid.across) * Math.min(down, grid.down);
      const spec = {
        across, down, gap, width, endWidth, targetWidth, targetHeight,
        added: across * down - retained, removed: grid.across * grid.down - retained,
        butted: Boolean(outer?.mitred && width !== endWidth),
      };
      if (allowed(spec)) results.push(spec);
    }
  }
  // Lead with the fewest changes to sewn work. When the counts are
  // unlocked, also show one count change among the first few choices.
  const changes = (s) => s.added + s.removed;
  results.sort((a, b) => changes(a) - changes(b) || a.removed - b.removed ||
    rank.get(a.gap) - rank.get(b.gap) || Math.abs(a.width - a.endWidth) - Math.abs(b.width - b.endWidth));
  const first = results.findIndex(changes);
  if (first > 3) results.splice(3, 0, results.splice(first, 1)[0]);
  return results;
}

// A uniform top can be sewn directly from rounded cuts. Removing the last
// border can change whether trim targets apply. Ask the same calculation
// as the guide before promising an exact fit or changing a sewn block.
function sizeProblem(project) {
  if (project.layout.borders.length) return '';
  const { asCut } = productionCuts.analyze(project);
  if (!asCut) return '';
  const F = cutPlan.formatTarget;
  return 'No exact fit. The listed cuts finish at ' + F(asCut.width) + ' × ' + F(asCut.height) +
    '. Check the sewn block size in the cutting guide before choosing a new layout.';
}

function find(state, target) {
  const current = source(state);
  if (!current || !fits(target.width) || !fits(target.height)) return { choices: [] };
  const problem = sizeProblem(current.state);
  if (problem) return { choices: [], message: problem };

  const choices = [];
  let message;
  for (const spec of ranked(current, target)) {
    if (!spec.width && !current.inside.length) {
      const candidate = propose(current, spec, {}, recordChecks.uid);
      if (!candidate.ok) {
        message ??= candidate.message;
        continue;
      }
    }
    choices.push(spec);
    if (choices.length === 24) break;
  }
  return { choices, message: choices.length ? undefined : message };
}

const options = (state, target) => find(state, target).choices;

function change(state, spec, fabrics, uid) {
  const current = source(state);
  if (!current) return refused('Use a complete linked grid filling the centre, with plain borders.');
  const problem = sizeProblem(current.state);
  return problem ? refused(problem) : propose(current, spec, fabrics, uid);
}

// Shrink existing strips before expanding the grid and widen them last.
// Even a quilt near the canvas limit can trade a wide border for more
// blocks. Every stage is a detached preview and only the final tree commits.
function propose(current, spec, { borderFabricId, sashFabricId } = {}, uid) {
  const { state, grid, outer } = current;
  const { across, down, gap, width, endWidth = width, targetWidth, targetHeight } = spec || {};
  if (!isCount(across) || !isCount(down) || (gap && across === 1 && down === 1) ||
      !(gap === 0 || gap === current.gap || stripWidth(gap)) ||
      !((width === 0 && endWidth === 0) || (stripWidth(width) && stripWidth(endWidth))))
    return refused('Choose a size option with valid block counts, sashing and border widths.');
  const retained = Math.min(across, grid.across) * Math.min(down, grid.down);
  if ((spec.added !== undefined && spec.added !== across * down - retained) ||
      (spec.removed !== undefined && spec.removed !== grid.across * grid.down - retained))
    return refused('The grid has changed. Choose a new size option.');
  if (!capacity(current)(spec)) return refused('That layout needs too many patches. Choose fewer blocks.');

  const steps = [], quilt = {}, added = [], notes = [];
  const fabricId = borderFabricId === outer?.fabric ? undefined : borderFabricId;
  const sash = { width: gap, fabricId: sashFabricId === grid.sashing?.fabric ? undefined : sashFabricId };
  const border = { width, endWidth, fabricId, mitred: Boolean(outer?.mitred && width === endWidth) };
  const last = current.inside.length;
  if (outer && !width) steps.push((s) => bordersApi.removeBorder(s, last));
  else if (outer) {
    const end = outer.endWidth ?? outer.width;
    if (width < outer.width || endWidth < end) steps.push((s) => bordersApi.changeBorder(s, last, {
      width: Math.min(outer.width, width), endWidth: Math.min(end, endWidth), mitred: border.mitred,
    }));
  }
  if (grid.sashing && gap < current.gap) steps.push((s) => gap
    ? bordersApi.changeSashing(s, grid.id, sash, uid) : bordersApi.removeSashing(s, grid.id));
  if (across !== grid.across || down !== grid.down)
    steps.push((s) => blocks.changeBlocks(s, grid.id, { across, down, layout: grid.arrangement }, uid));
  if (gap && gap >= current.gap) steps.push((s) => grid.sashing
    ? bordersApi.changeSashing(s, grid.id, sash, uid) : bordersApi.addSashing(s, sash, uid));
  if (width) steps.push((s) => outer ? bordersApi.changeBorder(s, last, border) : bordersApi.addBorder(s, border, uid));

  let next = current.state;
  for (const step of steps) {
    const edit = step(next);
    if (!edit.ok) return edit;
    if (edit.unchanged) continue;
    const result = prepare(next, edit);
    if (!result.ok) return result;
    next = result.project;
    Object.assign(quilt, edit.quilt);
    added.push(...edit.added);
    if (edit.line) notes.push(edit.line);
  }
  if ((targetWidth !== undefined && !close(next.quilt.width, targetWidth)) ||
      (targetHeight !== undefined && !close(next.quilt.height, targetHeight)))
    return refused('The grid has changed. Choose a new size option.');
  if (next === state) return unchangedChange(state);
  const problem = sizeProblem(next);
  if (problem) return refused(problem);
  return changeWith(state, { tree: editCore.treeOf(next), added, quilt, line: notes.join(' ') });
}

export const targetSize = { grid: (state) => source(state)?.grid || null, find, options, change };
