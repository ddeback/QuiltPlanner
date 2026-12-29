/* Assembly for one quilt top. The layout supplies the sewing order. Finished
 * dimensions grow by one seam allowance on each raw edge, once per unit. */

import { blockMath } from './block-math.js';
import { borderAssembly } from './border-assembly.js';
import { cutAllocation } from './cut-allocation.js';
import { cutPlan } from './cut-plan.js';
import { edgeFit } from './edge-fit.js';
import { geo } from './geometry.js';
import { guideFields } from './guide-fields.js';
import { laying } from './laying.js';
import { layout as layoutApi } from './layout.js';
import { measurements } from './measurements.js';
import { mixedGrids } from './mixed-grids.js';
import { productionCuts } from './production-cuts.js';
import { quiltChecks } from './quilt-checks.js';
import { sectionAssembly } from './section-assembly.js';

const edges = Object.freeze(['left', 'right', 'top', 'bottom']);
const { size } = measurements;

// A linked definition can have holes or overlapping patches. Check each
// design once in its own frame, before treating its copies as rectangles.
function fillsBlock(definition, shapes) {
  const { minimumGap, hasOverlap, outside, uncertain } = quiltChecks.blockCoverage(definition, shapes);
  return minimumGap <= cutPlan.tolerance && !hasOverlap && !outside && !uncertain;
}

// Two flips are a half turn for the outline, but not for the print.
// Keep those rows distinct when the cutter needs a directional placement.
function pose({ copy, ids }, fabricAt) {
  const turn = geo.normAngle(copy.rotation);
  const x = copy.flipX === -1, y = copy.flipY === -1;
  if (x && y && Object.values(ids).some(id => fabricAt(id)?.directional))
    return { mirror: 'both axes', turn };
  if (x && y) return { mirror: '', turn: (turn + 180) % 360 };
  return { mirror: x ? 'left to right' : y ? 'top to bottom' : '', turn };
}

// Frame and compound instructions use the same words as the quilt rows.
function poseText({ mirror, turn }) {
  return [mirror && 'mirror ' + mirror, turn && 'turn ' + turn + '° clockwise'].filter(Boolean).join(', then ');
}

// Uniform cuts are counted in whole repeats. For a mix of pressed units
// the fit check must establish the same scale on every unit first.
// A frame is pieced in the definition's axes before turning the block.
function centreMeasure(centre, { asCut, measured, status, layers }, seam) {
  if (layers || status !== 'mismatched' || !measured) return (w, h) => size(w, h, seam);
  const width = (w) => asCut ? Math.round(w * asCut.across / centre.width) * (asCut.width / asCut.across) : w * measured.w / centre.width;
  const height = (h) => asCut ? Math.round(h * asCut.down / centre.height) * (asCut.height / asCut.down) : h * measured.h / centre.height;
  return (w, h, turned) => turned ? size(height(w), width(h), seam) : size(width(w), height(h), seam);
}

const incomplete = Object.freeze({ note: 'Check for missing, unlinked or overlapping pieces. A row plan needs complete rectangular blocks throughout the centre.' });

function rowLayout(state) {
  const { centre } = state.layout, [grid] = centre.grids;
  if (!grid) return { note: 'The centre has no linked rows. Check the layout and piece the centre before adding borders.' };
  if (centre.grids.length !== 1 || centre.pieces.length || grid.arrangement === 'pieced')
    return { note: 'The centre includes separate grids or loose pieces. Check their placement by eye before joining rows.' };
  if (grid.arrangement === 'onPoint') {
    // Construction remains known even if an interior seam misses.
    const note = grid.triangles ? 'These blocks are on point. Check the diagonal rows before sewing.' :
      'These blocks are on point. Check the diagonal rows and how you will fill the edges before sewing.';
    return { note, ...(grid.triangles && { angled: { triangles: true } }) };
  }

  const { across, down } = grid;
  const definitions = new Map(state.blocks.map((d) => [d.id, d]));
  const base = definitions.get(grid.block);
  if (!base || grid.cells.length !== across * down || !mixedGrids.validSpan(grid, state.blocks)) return incomplete;
  return { centre, grid, definitions, base, slots: layoutApi.gridSlots(grid, base) };
}

function blockItem({ blockId, box, ids, index }, plan) {
  const { definitions, grid, counts, shapes, turned, names } = plan;
  const block = definitions.get(blockId), cell = grid.cells[index];
  if (!block || !cell?.copy || !mixedGrids.sameSize(block, { width: box.w, height: box.h })) return null;
  if (ids.length !== block.parts.length || block.parts.some(part => !cell.ids?.[part.id])) return null;
  if (!counts.has(blockId) && !fillsBlock(block, shapes)) return null;
  const turn = blockMath.coveringTurn(grid.arrangement, block, cell.copy.rotation);
  if (turn === null) return null;
  if (turn % 180) turned.add(blockId);
  const orientation = pose(cell, plan.fabricAt);
  if (block.construction?.layers) {
    if (!plan.copies.has(blockId)) plan.copies.set(blockId, []);
    plan.copies.get(blockId).push({ ids: cell.ids, ...orientation });
  }
  // A single patch needs no piecing chart. Keep its final print direction
  // alongside the cell pose so the row can identify the cut without a picture.
  const patch = ids.length === 1 && plan.placement(ids[0]);
  return { kind: 'block', name: names.get(blockId), ...orientation, ...patch };
}

function slotItem(slot, plan) {
  const { kind, role, fabricId } = slot;
  if (kind === 'block') return blockItem(slot, plan);
  let name = plan.fabric(fabricId);
  if (kind === 'plain') name = 'Plain block in ' + name;
  else if (kind === 'strip' && role === 'upright') plan.bands.uprights++;
  else if (kind === 'strip' && role === 'across') plan.bands.strips++;
  else if (kind === 'cornerstone') plan.bands.cornerstones++;
  else return null;
  return { kind, fabricId, name, id: slot.id, ...plan.placement(slot.id) };
}

function countBlock(counts, slot, item) {
  if (slot.kind !== 'plain' && slot.kind !== 'block') return;
  // IDs are nonempty and cannot contain a colon. Reserve the empty suffix
  // for unassigned plain cells, distinct from the valid fabric id "null".
  const key = slot.kind === 'plain' ? 'plain:' + (slot.fabricId ?? '') : slot.blockId;
  if (!counts.has(key)) counts.set(key, { name: item.name, count: 0, mirrored: 0 });
  const count = counts.get(key);
  count.count++;
  if (item.mirror) count.mirrored++;
}

// Consume every visible centre patch exactly once, for rows and sections alike.
function centreItems(state, layout, fabric, names, fabrics) {
  const patches = state.pieces.filter(p => p.origin?.kind !== 'border');
  const remaining = new Set(patches.map(p => p.id));
  if (remaining.size !== patches.length) return incomplete;
  const items = [], counts = new Map(), turned = new Set(), copies = new Map();
  const cuts = cutAllocation.cutsForPieces(fabrics, remaining, { includeRecipe: false });
  let placed;
  function patchAt(id) {
    placed ??= guideFields.placedPieces(state);
    return placed.get(id);
  }
  function placement(id) {
    const patch = patchAt(id);
    return cutAllocation.placement(patch.piece, patch.fabric, cuts.get(id));
  }
  const bands = { uprights: 0, strips: 0, cornerstones: 0 };
  const plan = { ...layout, fabric, names, shapes: state.shapes, counts, turned, bands, copies, placement,
    fabricAt: id => patchAt(id)?.fabric };
  const bounds = { w: 0, h: 0 };
  for (const slot of layout.slots) {
    const { ids, box: { left, top, w, h } } = slot;
    if (!ids.length || !ids.every(id => remaining.delete(id))) return incomplete;
    const item = slotItem(slot, plan);
    if (!item) return incomplete;
    bounds.w = Math.max(bounds.w, left + w);
    bounds.h = Math.max(bounds.h, top + h);
    items.push({ left, top, w, h, ids, ...item });
    countBlock(counts, slot, item);
  }
  if (remaining.size) return incomplete;
  if (!layoutApi.fillsCentre(layout.centre, layout.grid, bounds))
    return { note: 'These blocks leave space or extend beyond the centre. Check the layout before joining rows.' };
  return { items, counts, turned, bands, copies, placement, cuts };
}

function framedBlocks(state, definitions, { counts, turned, copies, placement }, sectionSize, fabric) {
  // A saved feature keeps its frame when used as an ordinary block. Measure
  // each design once after verifying its coverage and every linked copy.
  const framed = new Map(), shapes = new Map(state.shapes.map(s => [s.id, s]));
  for (const [id, cells] of copies) {
    const definition = definitions.get(id);
    const measure = (w, h) => sectionSize(w, h, turned.has(id));
    const frame = sectionAssembly.frameOf(shapes, definition, measure, fabric, cells, placement);
    if (frame) framed.set(id, { ...counts.get(id), frame });
  }
  return framed;
}

function blockRows(state, fabric, measure, names, fabrics) {
  const layout = rowLayout(state);
  if (layout.note) return layout;
  const content = centreItems(state, layout, fabric, names, fabrics);
  if (content.note) return content;
  const { grid, base, slots, definitions } = layout;
  const { items, bands } = content;
  const block = measure(base.width, base.height);
  const sectionSize = (w, h, turn) => measure(geo.round(w), geo.round(h), turn);
  const framed = framedBlocks(state, definitions, content, sectionSize, fabric);
  if (grid.span) {
    const anchor = slots.find((slot) => slot.kind === 'block' && slot.index === grid.span.index);
    if (!anchor) return incomplete;
    const frame = framed.get(anchor.blockId)?.frame || null;
    framed.delete(anchor.blockId); // The feature has its own illustrated step.
    const sections = sectionAssembly.build(state, anchor, items, { measure: sectionSize, frame, block, bands });
    return sections ? { sections, framed } : incomplete;
  }

  return straightRows(layout, content, measure, block, framed);
}

function straightRows({ centre, grid, base }, { items, counts, bands, cuts }, measure, block, framed) {
  const { across, down, sashing } = grid;
  const { width, height } = base, gap = sashing?.width || 0;
  // Read rows from the same physical boxes as the diagrams. Keep the
  // unrounded placements even when the as-cut measurements change.
  const lines = sectionAssembly.rowsOf({ left: 0, top: 0, width: centre.width, height: centre.height }, items, measure);
  if (!lines) return incomplete;
  const rows = [], diagrams = [], continuous = new Map();
  let blockRow = 0, band = 0;
  for (const line of lines) {
    const frames = line.items.filter((item) => item.kind === 'block' || item.kind === 'plain')
      .map(({ left, w }) => ({ left, w }));
    const label = frames.length ? 'Row ' + (++blockRow) : 'Sashing ' + (++band);
    if (!frames.length && line.items.length === 1) continuous.set(line.items[0].ids[0], label);
    rows.push({ label, items: line.items.map(({ ids, left, top, w, h, ...item }) => item) });
    diagrams.push({ top: line.top, height: line.items[0].h, units: line.items.map((item) => item.ids), frames });
  }
  if (continuous.size) bands.joins = sashingJoins(continuous, cuts);
  return { framed, grid: {
    across, down, block, row: measure(centre.width, height),
    counts: [...counts.values()], rows, drawing: { width, gap, diagrams },
    sashing: sashing && { width: measure(gap, height).width, band: measure(centre.width, gap), ...bands },
  } };
}

// Keep one instruction per distinct joined cut, naming the affected rows
// when different prints or precuts are used between block rows.
function sashingJoins(continuous, cuts) {
  const joins = new Map();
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
    const label = onPage.has(id) ? guideFields.fabricWords(onPage.get(id)) : name + ' (#' + (i + 1) + ')';
    return [id, label];
  }));
  return (id) => labels.get(id) || guideFields.NO_FABRIC_NAME;
}

function build(state, guide, perimeter) {
  const layout = state.layout;
  if (!layout) return null;
  const settings = guide?.settings || cutPlan.settings(state.quilt), { seam } = settings;
  const result = guide || productionCuts.stock(state, settings);
  const { sewnSize } = result;
  const checkpointOnly = !layout.centre.grids.length && !layout.borders.length;
  if (checkpointOnly && !sewnSize.angled) return null;
  const fabric = fabricLabels(state.fabrics, guide);
  const combined = layout.centre.grids.length > 1 && mixedGrids.combine(state);
  // A temporary join can prune unused defaults. Keep the original design
  // numbers so duplicate names still agree with the cutting list.
  const names = blockMath.blockNames(state.blocks);
  const measure = centreMeasure(layout.centre, sewnSize, seam);
  const stock = guide || { settings, fabrics: [{ rows: result.planned }] };
  const { grid = null, sections, framed, note = '', angled = sewnSize.angled } = !layout.centre.grids.length && sewnSize.angled
    ? {} : blockRows(combined || state, fabric, measure, names, stock.fabrics);
  const sizing = sewnSize.mismatch || edgeFit.sizing(result.checks);
  const centre = measure(layout.centre.width, layout.centre.height);
  const grain = perimeter ?? cutAllocation.perimeterGrain(state, stock.fabrics, angled);
  const cuts = cutAllocation.borderCuts(layout, stock);
  const placements = borderAssembly.placements(state, cuts);
  const sizes = laying.borderSizes({ centre, borders: layout.borders });
  let inner = centre;
  const borders = layout.borders.map((border, i) => {
    const pressed = sewnSize.layers?.[i];
    const { width, height } = pressed?.outer || sizes[i + 1];
    const outer = size(width, height, seam);
    if (border.pattern) {
      const layer = borderAssembly.build(state, i, inner, outer, { size, seam, cuts, fabric, placements: placements[i] });
      inner = outer;
      return layer;
    }
    const sides = edges.map(side => placements[i].find(p => p.side === side));
    const fabricIds = sides.map((slot) => slot.fabricId);
    const layer = { number: i + 1, width: pressed?.width ?? border.width,
      ...(border.endWidth ? { endWidth: pressed?.endWidth ?? border.endWidth } : {}), mitred: !!border.mitred, diagonalJoin: !!border.diagonalJoin,
      inner, outer, placements: sides, fabricIds, sides: fabricIds.map(fabric), cuts: sides.map((slot) => cuts.get(slot.id)) };
    inner = outer;
    return layer;
  });
  const changedSize = sewnSize.status === 'mismatched' && sewnSize.measured;
  return { seam, sewnSize, centre, grid, borders, note, ...grain, ...(angled && { angled }), ...(checkpointOnly && { checkpointOnly }),
    ...(changedSize && { asCut: true }), ...(sections && { sections }),
    ...(framed?.size && { frames: [...framed.values()] }), ...(sizing ? { sizing } : {}) };
}

export const assemblyPlan = { build, edges, pose, poseText, centreMeasure };
