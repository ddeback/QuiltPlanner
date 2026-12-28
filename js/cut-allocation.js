/* Follow the guide's cuts back to patches on the quilt. No second cut plan or per-block yardage rounding. */

import { blockMath } from './block-math.js';
import { cutMeasures } from './cut-measures.js';
import { cutPlan } from './cut-plan.js';
import { geo } from './geometry.js';
import { guideFields } from './guide-fields.js';
import { layout as layoutApi } from './layout.js';
import { measurements } from './measurements.js';
import { boxEdge, placedTriangle } from './unit-geometry.js';

const { isBindingRow, patches, join } = guideFields;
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
  for (const { border, role, id } of layoutApi.borderSlots(layout)) {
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
  for (const [blockId, name] of blockMath.blockNames(state.blocks || [])) {
    blocks.set(blockId, { kind: 'block', blockId, name });
  }
  const byPiece = new Map(patternUses(state.layout));
  const slots = layoutApi.slotsByPiece(state);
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
  function roleLabel(use) {
    if (use.kind !== 'border') return labels[use.kind] || 'Patchwork';
    if (state.layout.borders.length > 1) return use.name.replace('border', 'Border');
    return use.role ? 'Border ' + use.label : 'Border';
  }
  return guide.fabrics.map((fabric) => {
    const roles = new Set();
    for (const row of fabric.rows) {
      for (const id of row.pieceIds) roles.add(roleLabel(byPiece.get(id)));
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

// Identical cuts can point different ways. Read the print in the finished
// quilt, using the placed patch's turn and the fabric's own rotation.
function placement(piece, fabric, cut, rotation = piece.rotation || 0) {
  const print = fabric?.directional ? geo.normAngle(rotation + cutPlan.fillRotationFor(piece, fabric)) : null;
  return { ref: cut?.ref, print };
}

// A saved or unlinked centre has no setting slots. Recover the actual
// outside segments of right isosceles triangles on the angled centre.
// Repeating the centre may leave only one leg of a corner on the outside.
function settingLocation(piece, shape, box) {
  const points = cutMeasures.placedOutline(piece, shape);
  if (points.length !== 3) return;
  const { short, long } = placedTriangle(piece, null, points, piece.fabricId);
  const leg = geo.dist(...short[0]);
  if (!measurements.sameJoin(leg, geo.dist(...short[1])) ||
      !measurements.sameJoin(leg * Math.SQRT2, geo.dist(...long))) return;
  const sides = [long, ...short].map(edge => boxEdge(edge, box)).filter(Boolean);
  if (!sides.length) return;
  if (sides.length === 2) return sides.join(' ');
  const vertical = sides[0] === 'left' || sides[0] === 'right';
  const offset = vertical ? piece.y - box.minY : piece.x - box.minX;
  return sides[0] + ' edge, ' + cutPlan.formatTarget(offset) + ' from the ' + (vertical ? 'top' : 'left');
}

// Resolve roles against the original physical pieces. Pressing a pair
// into a rectangular unit changes the seams to check, never the grain.
function settingPositions(state, angled, materials) {
  const slots = layoutApi.slotsByPiece(state), positions = new Map();
  const { left, top, width, height } = layoutApi.centreFrame(state);
  const box = { minX: left, minY: top, maxX: left + width, maxY: top + height };
  let shapes;
  for (const piece of state.pieces) {
    if (!materials.get(piece.fabricId)?.directional) continue;
    const slot = slots.get(piece.id);
    if (slot?.kind === 'triangle') {
      const [, side, index] = slot.key.split(':');
      positions.set(piece.id, slot.role === 'corner' ? side.replace(/[A-Z]/g, c => ' ' + c.toLowerCase()) :
        side + ' ' + (Number(index) + 1));
    } else if (angled && slot?.kind !== 'border') {
      shapes ??= geo.designShapesById(state.shapes);
      const shape = shapes.get(piece.shapeId);
      if (!shape || (shape.type !== 'custom' && shape.points.length !== 3)) continue;
      const location = settingLocation(piece, shape, box);
      if (location) positions.set(piece.id, location);
    }
  }
  return positions;
}

function settingGrain(state, fabrics, sewnSize) {
  if (!sewnSize.angled && !state.layout.centre.grids.some(g => g.triangles)) return;
  const materials = guideFields.fabricsById(state);
  const positions = settingPositions(state, sewnSize.angled, materials);
  if (!positions.size) return;
  const cuts = cutsForPieces(fabrics, positions);
  const pieceIds = [], fabricIds = new Set(), labels = [];
  for (const piece of state.pieces) {
    const cut = cuts.get(piece.id);
    if (!cut) continue;
    const { ref, print } = placement(piece, materials.get(piece.fabricId), cut);
    if (print === null || print % 90 === 0) continue;
    pieceIds.push(piece.id);
    fabricIds.add(piece.fabricId);
    labels.push(join([ref, positions.get(piece.id)]));
  }
  if (!pieceIds.length) return;
  return { kind: 'settingGrain', level: 'warn', pieceIds, fabricIds: [...fabricIds],
    text: 'Before cutting, check the setting triangles at ' + guideFields.andList(labels) +
      '. The chosen print puts the outside edge on the bias. For straight grain, adjust Print angle to align the grain with the outside edge. Print the updated guide and templates before cutting.' };
}

function borderAdvice(recipe, layer, uprights, crosswise) {
  if (recipe.kind === 'template') return 'Cut the border shape from the blank with the template before sewing.';
  if (layer.mitred) return 'Keep the extra length for the mitres.';
  if (!crosswise.length) return 'Measure down the centre before trimming.';
  if (!uprights.length) return 'With the sides attached, measure across the centre before trimming.';
  return 'Measure through the centre before trimming each pair.';
}

// A single cutting row may supply several edges, or even other patches
// as well. Match the saved strip IDs rather than guessing from the sizes.
const edgePairs = [['left', 'right'], ['top', 'bottom']];
function borderUses(row, state) {
  if (!state.layout?.borders.length || !['rect', 'template'].includes(row.recipe?.kind)) return [];
  const uses = [], slots = layoutApi.slotsByPiece(state);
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
    const position = layer.mitred ? guideFields.andList([...uprights, ...crosswise]) + ' · mitred corners'
      : join([uprights.length && 'attach ' + uprights.join(' and ') + ' first', crosswise.length && 'attach ' + crosswise.join(' and ') + ' second']);
    uses.push({ number: index + 1, count, position, advice: borderAdvice(row.recipe, layer, uprights, crosswise) });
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
      const n = count * cutPlan.settings(state.quilt).copies;
      labels.push(patches(n) + ' for ' + use.name + '.');
    }
  }
  return labels.join(' ');
}

// Match by physical patch id. A lengthwise cut may be longer than the
// fabric is wide, and a precut can require joins on a much shorter run.
function cutsForPieces(fabrics, ids, templateWhys, printGrains) {
  const cuts = new Map();
  for (const fabric of fabrics) {
    fabric.rows.forEach((row, index) => {
      if (!row.pieceIds.length) return;
      const { cutW, cutH, trimTo } = row.recipe;
      const cut = { ref: fabric.letter && reference(fabric, index), width: cutW, height: cutH,
        ...(!row.asCut && trimTo && { trimTo }),
        ...(row.recipe.kind === 'template' && { template: {
          key: row.recipe.key, reversed: !!row.reversed, printed: templateWhys?.get(row.recipe.key) === '',
          grain: printGrains?.get(row.recipe.key),
        } }),
        ...(row.tooBig && { tooBig: true }),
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
  const slots = layoutApi.borderSlots(layout);
  const cuts = cutsForPieces(guide.fabrics, new Set(slots.map((slot) => slot.id)), guide.templateWhys, guide.printGrains);
  for (const { border, shape, pose, entry, id, box } of slots) {
    const cut = cuts.get(id);
    if (!cut || cut.tooBig || layout.borders[border].pattern) continue;
    if (cut.template) {
      // The same template can supply both sides. Its orientation and the
      // seam-line dimensions belong to this placement, not the shared blank.
      const line = geo.offsetOutline(geo.pieceWorldPoints(pose, shape), guide.settings.seam);
      const rotation = geo.normAngle(pose.rotation + (entry.fill?.rotation || 0));
      cuts.set(id, measurements.borderTemplate(cut, geo.bounds(line.points), box, rotation, shape.params.top));
    } else if (cut.trimTo) {
      const [width, height = width] = cut.trimTo;
      cuts.set(id, { ...cut, stock: { w: cut.width, h: cut.height }, width, height });
    }
  }
  return cuts;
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

export const cutAllocation = { build, requirements, reference, placement, settingGrain, borderLabel, borderCuts, cutsForPieces, patternUses };
