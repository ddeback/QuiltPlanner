/* Follow the guide's cuts back to patches on the quilt. No second cut plan or per-block yardage rounding. */

import { blockMath } from './block-math.js';
import { cutMeasures } from './cut-measures.js';
import { cutPlan } from './cut-plan.js';
import { cutTriangles } from './cut-triangles.js';
import { geo } from './geometry.js';
import { guideFields } from './guide-fields.js';
import { layout as layoutApi } from './layout.js';
import { measurements } from './measurements.js';
import { boxEdge, placedTriangle } from './unit-geometry.js';
import { unitMembership } from './unit-membership.js';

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

// Ignore only zero turns on the circular sewing line. A drawn midpoint
// can even be the first vertex. Never simplify the actual cutting pattern.
function triangleSides(points) {
  const corners = points.length === 3 ? points :
    points.filter((_, i) => !measurements.sameSide(cutMeasures.turnDegrees(points, i), 0));
  if (corners.length !== 3) return;
  const { short, long } = placedTriangle(null, null, corners, null);
  const leg = geo.dist(...short[0]);
  if (measurements.sameJoin(leg, geo.dist(...short[1])) &&
      measurements.sameJoin(leg * Math.SQRT2, geo.dist(...long))) return { short, long };
}

// Work from the original patch even if two halves have since been pressed
// into a square. Repeating a centre may leave just one leg on the outside.
function outsideTriangle(piece, shape, box) {
  if (!shape || (shape.type !== 'custom' && shape.points.length !== 3) || geo.shapeBulgeWire(shape)) return;
  const triangle = triangleSides(cutMeasures.placedOutline(piece, shape));
  if (!triangle) return;
  const { long, short } = triangle;
  const edges = [long, ...short].filter(edge => boxEdge(edge, box));
  if (!edges.length) return;
  if (edges.length === 2) return { side: 'short', location: edges.map(edge => boxEdge(edge, box)).join(' ') };
  const [edge] = edges, name = boxEdge(edge, box);
  const vertical = name === 'left' || name === 'right', axis = vertical ? 1 : 0;
  const offset = (edge[0][axis] + edge[1][axis]) / 2 - (vertical ? box.minY : box.minX);
  const location = name + ' edge, ' + cutPlan.formatTarget(offset) + ' from the ' + (vertical ? 'top' : 'left');
  return { side: edge === long ? 'long' : 'short', location };
}

function settingLabel(slot) {
  const [, side, index] = slot.key.split(':');
  return slot.role === 'corner' ? side.replace(/[A-Z]/g, c => ' ' + c.toLowerCase()) :
    side + ' ' + (Number(index) + 1);
}

// The print is already in quilt axes. A plain template's arrow is in
// paper axes. The long side and the two perpendicular legs are distinct
// in either hand, even when the same cut supplies many rotated copies.
function edgeGrain(cut, side, print) {
  if (!cut) return 'unknown';
  if (print !== null) return print % 90 === 0 ? 'straight' : 'bias';
  const { recipe } = cut;
  if (recipe.kind !== 'template') {
    const straight = cutTriangles.straightEdge(recipe);
    if (!straight) return 'unknown';
    return side === straight ? 'straight' : 'bias';
  }
  const { outline, grain } = recipe.drawing;
  const sides = triangleSides(outline);
  if (!sides || !Number.isFinite(grain?.angle)) return 'unknown';
  const [a, b] = side === 'long' ? sides.long : sides.short[0];
  const [dx, dy] = geo.rotateAround([b[0] - a[0], b[1] - a[1]], [0, 0], grain.angle);
  return measurements.sameSide(Math.min(Math.abs(dx), Math.abs(dy)), 0) ? 'straight' : 'bias';
}

function grainCheck(members) {
  const { kind, print, grain, inner } = members[0];
  const edge = inner ? 'centre edge' : 'outside edge';
  // A repeated sewing batch can supply dozens of identical block edges.
  // Keep individual locations for settings and for print adjustments.
  const labels = kind === 'edgeGrain' && print === null && grain === 'bias' && members.every(m => m.ref)
    ? [...new Set(members.map(m => m.ref))] : members.map(m => join([m.ref, m.location]));
  const subject = members.every(m => m.setting) ? 'setting triangles' : 'outer triangles';
  let text = inner ? 'Check the centre before adding borders. Measure from its own edges. ' : '';
  text += 'Check the ' + subject + ' at ' + guideFields.andList(labels) + '. ';
  if (grain === 'unknown') text += 'Confirm the grain along the ' + edge + ' on a test piece before cutting the rest.';
  else if (print !== null) {
    text += (kind === 'edgeGrain' ? 'This print leaves the ' : 'The chosen print puts the ') + edge + ' on the bias.';
    text += ' For straight grain, adjust Print angle to align the grain with the ' + edge + '. Print the updated guide and templates before cutting.';
  } else {
    text += 'These cuts put the ' + edge + 's on the bias. Support the edges as you sew and press gently without stretching.';
  }
  return { kind, level: 'warn', text, pieceIds: members.map(m => m.piece.id),
    fabricIds: [...new Set(members.map(m => m.piece.fabricId))] };
}

function grainAdvice(members) {
  const bias = members.filter(m => m.grain === 'bias');
  if (bias.length) {
    const print = bias.some(m => m.print !== null) ? 'Check the flagged print angles before cutting. ' : '';
    return print + 'Support the flagged bias edges as you sew and press gently without stretching.';
  }
  if (members.some(m => m.grain === 'unknown')) return 'Check the grain on the flagged edges before cutting.';
  if (!members.some(m => m.kind === 'settingGrain')) return '';
  const subject = members.every(m => m.setting) ? 'setting triangles' : 'the outer triangles';
  return 'For ' + subject + ', keep the straight grain on the outside and centre each bias edge on its block.';
}

// A recorded block unit keeps its role even beside an angled block. For
// detached centres retain the physical warning without naming a lost role.
function perimeterGrain(state, fabrics, angled) {
  const slots = layoutApi.slotsByPiece(state), materials = guideFields.fabricsById(state);
  const { left, top, width, height } = layoutApi.centreFrame(state);
  // The centre must be handled as a unit before adding borders. Only
  // the last border can contribute an exposed edge of the completed top.
  const centre = { minX: left, minY: top, maxX: left + width, maxY: top + height };
  const outer = (state.layout?.borders?.length || 0) - 1;
  const size = layoutApi.productionSize(state);
  const topBox = { minX: 0, minY: 0, maxX: size.width, maxY: size.height };
  const shapes = geo.designShapesById(state.shapes), positions = new Map();
  for (const piece of state.pieces) {
    const slot = slots.get(piece.id);
    const border = slot?.kind === 'border';
    if (border && slot.border !== outer) continue;
    const outside = outsideTriangle(piece, shapes.get(piece.shapeId), border ? topBox : centre);
    if (outside) positions.set(piece.id, { piece, slot, inner: !border && outer >= 0, ...outside });
  }
  if (!positions.size) return { grainChecks: [] };
  const cuts = cutsForPieces(fabrics, positions), recorded = angled && unitMembership(state);
  const groups = new Map(), members = [];
  for (const [id, { piece, slot, side, location, inner }] of positions) {
    const setting = slot?.kind === 'triangle';
    const kind = setting || (angled && slot?.kind !== 'border' && !recorded.get(id)?.unit) ? 'settingGrain' : 'edgeGrain';
    const cut = cuts.get(id), { ref, print } = placement(piece, materials.get(piece.fabricId), cut);
    const grain = edgeGrain(cut, side, print);
    const member = { piece, kind, setting, ref, print, grain, inner, location: setting ? settingLabel(slot) : location };
    members.push(member);
    if (grain === 'straight') continue;
    const key = [kind, grain, print !== null, inner].join('|');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(member);
  }
  return { grainChecks: [...groups.values()].map(grainCheck), grainAdvice: grainAdvice(members) };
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
function cutsForPieces(fabrics, ids, { templateWhys, printGrains, includeRecipe = true } = {}) {
  const cuts = new Map();
  for (const fabric of fabrics) {
    fabric.rows.forEach((row, index) => {
      if (!row.pieceIds.length) return;
      const { cutW, cutH, trimTo } = row.recipe;
      const cut = { ref: fabric.letter && reference(fabric, index), width: cutW, height: cutH,
        ...(includeRecipe && { recipe: row.recipe }),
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
  const cuts = cutsForPieces(guide.fabrics, new Set(slots.map((slot) => slot.id)), {
    templateWhys: guide.templateWhys, printGrains: guide.printGrains, includeRecipe: false,
  });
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

export const cutAllocation = { build, requirements, reference, placement, perimeterGrain, borderLabel, borderCuts, cutsForPieces, patternUses };
