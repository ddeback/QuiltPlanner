/* A pieced border is a single linked border with one slot per cut patch.
 * Its repeat is determined by the measurements inside that layer. */

import { borderPattern } from './border-pattern.js';
import { borders as bordersApi } from './borders.js';
import { editCore } from './edit-core.js';
import { laying } from './laying.js';
import { layout as layoutApi } from './layout.js';
import { sameValue } from './record-values.js';

// Keeping a mixed role also keeps each patch’s prior default. Changing
// the layer fabric must not recolour the exceptions it used to supply.
function patchEntry(old, key, id, fabricId, role, keep, primary) {
  if (keep) {
    const previous = old.own[key];
    if (primary === old.fabric || Object.hasOwn(previous, 'fabricId')) return previous;
    return { ...previous, fabricId: old.fabric };
  }
  const entry = role === 'primary' ? { id } : { id, fabricId };
  if (old?.own[key].fill && layoutApi.slotFabric(old, 'fabric', key) === fabricId)
    entry.fill = old.own[key].fill;
  return entry;
}

function change(state, { width, style, direction = 'clockwise', fabricId, accentId, cornerId, replace = false, index }, uid) {
  const { borders } = state.layout;
  const at = index ?? (replace ? borders.length - 1 : borders.length);
  const old = borders[at];
  if (index != null && (!Number.isInteger(index) || !old?.pattern))
    return { ok: false, message: 'Choose an existing pieced border.' };
  if (replace && !old) return { ok: false, message: 'There is no outer border to replace.' };

  // Removing an inner layer first would invalidate the next repeat, even
  // when the proposed replacement fits. Check the final layout as one edit.
  const pattern = { style, direction };
  const prepared = bordersApi.prepareBorder(state, { width, fabricId: fabricId === undefined ? old?.fabric : fabricId },
    { replacing: old, pattern });
  if (!prepared.ok) return prepared;
  const { settings, quilt } = prepared;
  const own = {};
  const unit = settings.width;
  const border = { ...settings, own };
  const layout = { ...state.layout, borders: borders.slice() };
  layout.borders[at] = border;
  const inner = laying.borderSizes(layout)[at];
  const args = [inner.width, inner.height, unit, pattern];
  const fit = borderPattern.describe(...args);
  if (!fit.ok) return fit;
  const replaced = new Set(Object.values(old?.own || {}).map(p => p.id));
  const message = editCore.pieceCountRefusal(state.pieces.length - replaced.size + fit.count, state);
  if (message) return { ok: false, message };

  const fabric = {
    primary: settings.fabric,
    secondary: editCore.knownFabric(state, accentId),
    corner: editCore.knownFabric(state, cornerId),
  };
  // Turning or recolouring the same units keeps their selection, stacking
  // order and any print placement on patches that keep their fabric.
  const reuse = old && old.width === unit && old.pattern?.style === style;
  const sameLayout = reuse && old.pattern.direction === direction;
  const given = { primary: fabricId, secondary: accentId, corner: cornerId };
  const added = [];
  for (const [key, { role }] of borderPattern.entries(...args)) {
    const id = reuse ? old.own[key].id : layoutApi.freshId(state, uid);
    if (!reuse) added.push(id);
    own[key] = patchEntry(reuse ? old : null, key, id, fabric[role], role,
      sameLayout && given[role] === undefined, settings.fabric);
  }
  if (!layoutApi.validBorders(layout))
    return { ok: false, message: 'This width would break an outer pieced border. Keep the width or change that outer border first.' };
  if (reuse && sameValue(old, border)) return { ...editCore.unchangedChange(state), ...fit };
  const order = reuse ? state.order : state.order.filter(id => !replaced.has(id)).concat(added);
  return editCore.changeWith(state, { ...fit, tree: { blocks: state.blocks, layout, order }, added,
    ...(sameLayout ? { layout: false } : { quilt }) });
}

export const piecedBorders = { valid: layoutApi.validBorders, change };
