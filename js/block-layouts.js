/* Library placement and the nine-block sampler. Build the example with the same
 * linker a quilter uses for one block. No example project lives in the store. */
(function (Q) {
  'use strict';

  function sampler(samples) {
    const bySlug = new Map(samples.map((entry) => [entry.slug, entry]));
    const { rows: samplerRows } = Q.sampleQuiltFiles.sampler;
    const size = 12, side = samplerRows.length * size;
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
      state = Q.editCore.preview(state, change);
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
    // Paste remaps local ids. Match the source record using the same rule
    // so a renamed fabric still has its assigned role in the sampler.
    const roles = Q.sampleQuiltFiles.sampler.fabrics;
    function fabric(role) {
      const source = Q.sampleQuiltFiles.files[roles.source]?.fabrics.find(f => f.id === roles[role]);
      const match = source && base.fabrics.find(f => Q.patchLibrary.sameRecord(f, source));
      if (!match) throw new Error('Missing sampler ' + role + ' fabric from ' + roles.source + '.');
      return match.id;
    }
    function apply(change) {
      state = Q.editCore.preview(state, change);
    }
    if (withSashing) {
      apply(Q.borders.addSashing(state, { width: 2, cornerstones: true, fabricId: fabric('sashing'), cornerFabricId: fabric('cornerstones') }, uid));
    } else state = Q.mixedGrids.combine(state);
    apply(Q.borders.addBorder(state, { width: 4, fabricId: fabric('border') }, uid));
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
