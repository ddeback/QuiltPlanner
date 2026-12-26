/* Library placement and the nine-block sampler. Build the example with the same
 * linker a quilter uses for one block. No example project lives in the store. */
(function (Q) {
  'use strict';

  const samplerRows = [
    ['churn-dash', 'sawtooth-star', 'ohio-star'],
    ['log-cabin', 'card-trick', 'hunters-star'],
    ['ohio-star', 'nine-patch', 'churn-dash'],
  ];

  function sampler(samples) {
    const bySlug = new Map(samples.map((entry) => [entry.slug, entry]));
    const size = 12, side = 3 * size;
    let serial = 0;
    const uid = (prefix) => prefix + '_sampler_' + (++serial);
    const name = 'Mixed block sampler';
    let state = {
      ...Q.layout.emptyTree(side, side), name, locked: false,
      quilt: { ...Q.recordChecks.defaultQuilt(), width: side, height: side },
      shapes: [], fabrics: [], pieces: [],
    };
    const rows = samplerRows.map((row, y) => row.map((slug, x) => {
      const entry = bySlug.get(slug);
      if (!entry || entry.width !== size || entry.height !== size)
        throw new Error('The sampler needs a 12″ block from ' + slug + '.');
      const change = Q.quiltEdits.paste(state, entry.clipboard, { corner: [x * size, y * size] }, uid);
      if (!change.ok) throw new Error(change.message);
      const view = Q.layout.view(change.tree, state.shapes.concat(change.shapes));
      state = { ...state, ...change.tree, pieces: view.pieces, shapes: view.shapes, fabrics: state.fabrics.concat(change.fabrics) };
      return entry.name;
    }));
    const clipboard = Q.quiltEdits.clipboardOf(state, state.order);
    return { name, width: side, height: side, state, clipboard, rows, slug: 'mixed-sampler' };
  }

  // Both versions use the same cuts and normal layout operations as the editor.
  // Their files start at the default sewing settings, independently of the open quilt.
  function framedSampler(base, withSashing) {
    let serial = 0, state = base;
    const uid = (prefix) => prefix + '_frame_' + (++serial);
    const fabric = (name) => base.fabrics.find((f) => f.name === name).id;
    function apply(change) {
      if (!change.ok) throw new Error(change.message);
      const { pieces, shapes, width, height } = Q.layout.view(change.tree, state.shapes);
      state = { ...state, ...change.tree, shapes, pieces, quilt: { ...state.quilt, ...change.quilt, width, height } };
    }
    if (withSashing) {
      apply(Q.borders.addSashing(state, { width: 2, cornerstones: true, fabricId: fabric('Cream'), cornerFabricId: fabric('Mustard') }, uid));
    } else state = Q.mixedGrids.combine(state);
    apply(Q.borders.addBorder(state, { width: 4, fabricId: fabric('Navy') }, uid));
    return { ...state, name: base.name + ' ' + state.quilt.width + 'in' };
  }

  // Look for an empty rectangle, from left to right in each row. Skip occupied
  // spans up to the next bottom edge. The preview still checks the actual
  // polygons, and its controls let the quilter override this suggestion.
  function nextSpace(state, width, height) {
    const { centre, borders } = state.layout;
    const x = Q.layout.toQuilt(borders, 0), y = Q.layout.toQuilt(borders, 0, 'y');
    const boxes = Q.quiltChecks.readable(state).map((item) => item.box);
    // Even the empty edges of a linked design belong to its cell.
    for (const { box } of Q.quiltEdits.blockFrames(state)) boxes.push(box);
    boxes.sort((a, b) => a.minX - b.minX);
    if (!boxes.length) return [0, 0];
    const eps = 0.0001, right = x + centre.width, bottom = y + centre.height;
    for (let top = y; top + height <= bottom + eps;) {
      let left = x, next = Infinity;
      for (const box of boxes) {
        if (box.minX >= left + width - eps) break;
        if (box.maxX <= left + eps || box.maxY <= top + eps || box.minY >= top + height - eps) continue;
        left = box.maxX;
        next = Math.min(next, box.maxY);
        if (left + width > right + eps) break;
      }
      if (left + width <= right + eps) return [Q.geo.round(left - x), Q.geo.round(top - y)];
      top = next;
    }
    return [centre.width, 0];
  }

  Q.blockLayouts = { sampler, framedSampler, nextSpace };
})((globalThis.Q = globalThis.Q || {}));
