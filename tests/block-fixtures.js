/* Always make fresh quilts. Several edit tests deliberately mutate their input. */
Object.assign(window.fx, {
  sampleBlocks: () => Q.blockLibrary.samples(Q.sampleQuiltFiles),
  sampler: () => Q.blockLayouts.sampler(fx.sampleBlocks(), Q.sampleQuiltFiles).state,
  framedSampler: (withSashing, base = fx.sampler()) => {
    const frame = Q.blockLayouts.samplerFrames.find(f => f.side === (withSashing ? 48 : 44));
    return Q.blockLayouts.framedSampler(base, frame, Q.sampleQuiltFiles);
  },
  cloth: (state, name) => state.fabrics.find((f) => f.name === name).id,
  applyBlockEdit(state, change) {
    assert.ok(change.ok, change.message);
    return { ...fx.applied(state, change), fabrics: state.fabrics.concat(change.fabrics || []) };
  },

  // A regular lattice with three fabric quantities. Avoid relying on an example
  // pattern when checking cumulative rounding across dozens of seams.
  patchwork(across) {
    const square = fx.shape('square', { size: 1 });
    const fabrics = ['A', 'B', 'C'].map((name) => fx.fabric(name));
    const repeat = [fabrics[0], fabrics[0], fabrics[1], fabrics[2]];
    const pieces = fx.many(144, (i) => fx.at(square, i % 12, Math.floor(i / 12),
      { fabricId: repeat[i % repeat.length].id }));
    const loose = fx.design(fx.state({ quilt: { width: 12, height: 12 }, shapes: [square], fabrics, pieces }));
    const block = Q.blockLibrary.fromSelection(loose, loose.order, 'Patchwork');
    const quilt = Q.blockLibrary.stateOf(block);
    return fx.applyBlockEdit(quilt, Q.blocks.changeBlocks(quilt, quilt.layout.centre.grids[0].id,
      { across, down: across }, Q.store.uid));
  },
});
