/* A pieced border is a single linked border with one slot per cut patch.
 * Its repeat is determined by the measurements inside that layer. */

import { borderPattern } from './border-pattern.js';
import { borders as bordersApi } from './borders.js';
import { editCore } from './edit-core.js';
import { laying } from './laying.js';
import { layout as layoutApi } from './layout.js';
import { sameValue } from './record-values.js';

function change(state, { width, style, direction = 'clockwise', fabricId, accentId, cornerId, replace = false }, uid) {
  const { borders } = state.layout;
  const old = replace && borders.at(-1);
  if (replace && !old) return { ok: false, message: 'There is no outer border to replace.' };

  // Previewing removal leaves the centre, drawing order and any inner
  // borders intact. The user applies the replacement as one edit.
  const removal = old && editCore.prepare(state, bordersApi.removeBorder(state, borders.length - 1));
  if (removal && !removal.ok) return removal;
  const inside = removal ? removal.project : state;
  const prepared = bordersApi.prepareBorder(inside, { width, fabricId }, old);
  if (!prepared.ok) return prepared;
  const { settings, quilt } = prepared;
  const pattern = { style, direction }, own = {};
  const unit = settings.width;
  const border = { ...settings, pattern, own };
  const layout = { ...inside.layout, borders: inside.layout.borders.concat(border) };
  const inner = laying.borderSizes(layout).at(-2);
  const args = [inner.width, inner.height, unit, pattern];
  const fit = borderPattern.describe(...args);
  if (!fit.ok) return fit;
  const message = editCore.pieceCountRefusal(inside.pieces.length + fit.count, state);
  if (message) return { ok: false, message };

  const fabric = {
    primary: settings.fabric,
    secondary: editCore.knownFabric(state, accentId),
    corner: editCore.knownFabric(state, cornerId),
  };
  // Turning or recolouring the same units keeps their selection, stacking
  // order and any print placement on patches that keep their fabric.
  const reuse = old && old.width === unit && old.pattern?.style === style;
  const added = [];
  for (const [key, { role }] of borderPattern.entries(...args)) {
    const id = reuse ? old.own[key].id : layoutApi.freshId(state, uid);
    if (!reuse) added.push(id);
    own[key] = role === 'primary' ? { id } : { id, fabricId: fabric[role] };
    if (reuse && old.own[key].fill && layoutApi.slotFabric(old, 'fabric', key) === fabric[role])
      own[key].fill = old.own[key].fill;
  }
  if (reuse && sameValue(old, border)) return { ...editCore.unchangedChange(state), ...fit };
  const order = reuse ? state.order : inside.order.concat(added);
  return editCore.changeWith(state, { ...fit, tree: { blocks: state.blocks, layout, order }, quilt, added });
}

export const piecedBorders = { valid: layoutApi.validBorders, change };
