/* Square-grid Tumbling Cubes, checked as both library blocks and repeated quilts. */
(function () {
  'use strict';

  const { stateOf, fromFile, toFile } = Q.blockLibrary;
  const sewing = { triangles: 'sew', triangleSquares: 'twoAtATime' };
  const guideOf = (state) => Q.cuttingPage.build({ ...state, quilt: { ...state.quilt, sewing } });

  test('Tumbling Cubes: two intact 12″ blocks round-trip without changing the open quilt', () => {
    const before = Q.store.exportProjectFile(), entries = Q.squareCubes.blocks();
    assert.deepEqual(entries.map((e) => [e.slug, e.name, e.width, e.height, e.clipboard.pieces.length]), [
      ['tumbling-hst', 'Tumbling Cubes · HST', 12, 12, 60],
      ['tumbling-squares', 'Tumbling Cubes · all squares', 12, 12, 144],
    ]);
    for (const entry of entries) {
      const state = stateOf(entry);
      assert.ok(Q.blocks.isIntact(state.blocks[0], state.pieces));
      assert.deepEqual(Q.quiltChecks.coverage(state, 12, 12), { minimumGap: 0, hasOverlap: false, uncertain: false });
      assert.deepEqual(fromFile(toFile(entry))[0].clipboard, entry.clipboard);
    }
    assert.equal(Q.store.exportProjectFile(), before);
  });

  test('Tumbling Cubes: both designs show light tops and staggered denim and navy faces', () => {
    // Sample each inch above its centre so no probe falls on a diagonal seam.
    const triangles = ['NNDD', 'NCCD', 'CCCC', 'DCCN', 'DDNN', 'DDNN',
      'DDNN', 'CDNC', 'CCCC', 'CNDC', 'NNDD', 'NNDD'];
    const squares = ['NNNDDD', 'NNCCDD', 'NCCCCD', 'CCCCCC', 'DCCCCN', 'DDCCNN',
      'DDDNNN', 'CDDNNC', 'CCDNCC', 'CCCCCC', 'CCNDCC', 'CNNDDC'];
    for (const entry of Q.squareCubes.blocks()) {
      const tile = entry.slug === 'tumbling-hst' ? triangles : squares;
      const state = stateOf(entry), patches = Q.quiltChecks.readable(state);
      const letters = new Map(state.fabrics.map((f) => [f.id, f.name[0]]));
      tile.forEach((expected, y) => {
        let row = '';
        for (let x = 0; x < 12; x++) {
          const hit = patches.find(({ points }) => Q.geo.pointInPolygon([x + 0.5, y + 0.25], points));
          row += letters.get(hit?.piece.fabricId);
        }
        assert.equal(row, expected.repeat(12 / expected.length), entry.name + ' row ' + (y + 1));
      });
    }
  });

  test('Tumbling Cubes: Sew first makes 24 HST units from paired squares alongside 12 solid squares', () => {
    const [hst, squares] = Q.squareCubes.blocks().map((entry) => guideOf(stateOf(entry)));
    assert.deepEqual(hst.sewing.groups.map((g) => [g.fabrics.map((f) => f.name), g.way, g.needed, g.sewings, g.trimTo]), [
      [['Cream', 'Denim'], 'twoAtATime', 12, 6, [2.5, 2.5]],
      [['Cream', 'Navy'], 'twoAtATime', 12, 6, [2.5, 2.5]],
    ]);
    const cuts = (guide) => guide.fabrics.flatMap((f) => f.rows.map((r) => [f.name, r.count, r.recipe.cutW, r.recipe.cutH]));
    assert.deepEqual(cuts(hst), [
      ['Cream', 12, 2.875, 2.875],
      ['Denim', 6, 2.875, 2.875], ['Denim', 6, 2.5, 2.5],
      ['Navy', 6, 2.875, 2.875], ['Navy', 6, 2.5, 2.5],
    ]);
    assert.deepEqual(squares.sewing.groups, []);
    assert.deepEqual(cuts(squares), [['Cream', 72, 1.5, 1.5], ['Denim', 36, 1.5, 1.5], ['Navy', 36, 1.5, 1.5]]);
  });

  test('Tumbling Cubes: a 3 × 3 repeat fits edge to edge with yardage for all nine linked blocks', () => {
    for (const entry of Q.squareCubes.blocks()) {
      const hst = entry.slug === 'tumbling-hst';
      const quilt = Q.squareCubes.example(entry), guide = Q.cuttingPage.build(quilt);
      assert.equal(guide.sewing.groups.length, hst ? 2 : 0);
      assert.deepEqual(fromFile(Q.store.exportProjectFile(quilt))[0].clipboard, entry.clipboard);
      assert.deepEqual([quilt.quilt.width, quilt.quilt.height, Q.blocks.placedBlocks(quilt).size], [36, 36, 9]);
      assert.deepEqual(guide.checks.filter((c) => c.kind === 'edgeFit' || c.level === 'warn'), []);
      assert.deepEqual(guide.fabrics.map((f) => [f.name, f.rows.flatMap((row) => row.pieceIds).length, f.amount.unit, f.buy.toBuy]), [
        ['Cream', hst ? 216 : 648, 'yd', hst ? 7 / 8 : 5 / 4],
        ['Denim', hst ? 162 : 324, 'yd', hst ? 3 / 4 : 5 / 8],
        ['Navy', hst ? 162 : 324, 'yd', hst ? 3 / 4 : 5 / 8],
      ]);
    }
  });
})();
