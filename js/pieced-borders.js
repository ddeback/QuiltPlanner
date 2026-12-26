/* A pieced border is a single linked border with one slot per cut patch.
 * Its repeat is determined by the measurements inside that layer. */
(function (Q) {
  'use strict';

  // An edit inside a border can still give an exact fit but leave too many
  // or too few units on a particular side. Check each key before committing.
  function valid({ centre, borders }) {
    let size = centre;
    const seen = new Set();
    for (const b of borders) {
      if (Object.hasOwn(b, 'pattern')) {
        if (b.mitred || b.diagonalJoin || b.endWidth !== undefined || !Q.geo.isPlainObject(b.own)) return false;
        const args = [size.width, size.height, b.width, b.pattern];
        const fit = Q.borderPattern.describe(...args);
        if (!fit.ok || seen.size + fit.count > Q.layout.MAX_LAID_PIECES || fit.count !== Object.keys(b.own).length) return false;
        for (const [key] of Q.borderPattern.entries(...args)) {
          const id = b.own[key]?.id;
          if (!Object.hasOwn(b.own, key) || !Q.recordChecks.isOwnId(id) || seen.has(id)) return false;
          seen.add(id);
        }
      }
      size = Q.layout.quiltSize({ centre: size, borders: [b] });
    }
    return true;
  }

  function change(state, { width, style, direction = 'clockwise', fabricId, accentId, cornerId, replace = false }, uid) {
    const { borders } = state.layout;
    const old = replace && borders.at(-1);
    if (replace && !old) return { ok: false, message: 'There is no outer border to replace.' };

    // Previewing removal leaves the centre, drawing order and any inner
    // borders intact. The user applies the replacement as one edit.
    const inside = old ? Q.editCore.preview(state, Q.borders.removeBorder(state, borders.length - 1)) : state;
    const prepared = Q.borders.prepareBorder(inside, { width, fabricId });
    if (!prepared.ok) return prepared;
    const { settings, quilt } = prepared;
    const pattern = { style, direction };
    const args = [inside.quilt.width, inside.quilt.height, settings.width, pattern];
    const fit = Q.borderPattern.describe(...args);
    if (!fit.ok) return fit;
    const message = Q.editCore.pieceCountRefusal(inside.pieces.length + fit.count, state);
    if (message) return { ok: false, message };

    const fabric = {
      primary: settings.fabric,
      secondary: Q.editCore.knownFabric(state, accentId),
      corner: Q.editCore.knownFabric(state, cornerId),
    };
    // Turning or recolouring the same units keeps their selection, stacking
    // order and any print placement on patches that keep their fabric.
    const reuse = old && old.width === settings.width && old.pattern?.style === style;
    const own = {}, added = [];
    for (const [key, { role }] of Q.borderPattern.entries(...args)) {
      const id = reuse ? old.own[key].id : Q.layout.freshId(state, uid);
      if (!reuse) added.push(id);
      own[key] = role === 'primary' ? { id } : { id, fabricId: fabric[role] };
      if (reuse && old.own[key].fill && Q.layout.slotFabric(old, 'fabric', key) === fabric[role])
        own[key].fill = old.own[key].fill;
    }
    const border = { ...settings, pattern, own };
    if (reuse && Q.store.sameValue(old, border)) return { ...Q.editCore.unchangedChange(state), ...fit };
    const layout = { ...inside.layout, borders: inside.layout.borders.concat(border) };
    const order = reuse ? state.order : inside.order.concat(added);
    return Q.editCore.changeWith(state, { ...fit, tree: { blocks: state.blocks, layout, order }, quilt, added });
  }

  Q.piecedBorders = { valid, change };
})((globalThis.Q = globalThis.Q || {}));
