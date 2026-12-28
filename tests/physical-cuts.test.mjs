// Independent cutting checks using the same Format 3 boundary as a downloaded quilt.
import assert from 'node:assert/strict';
import test from 'node:test';
import { geo } from '../js/geometry.js';
import { layout } from '../js/layout.js';
import { production } from '../js/production.js';
import { projectFiles } from '../js/project-files.js';
import { recordChecks } from '../js/record-checks.js';

function read(file) {
  const { opened, repairs } = projectFiles.readProjectFile(JSON.parse(JSON.stringify(file)));
  assert.equal(recordChecks.wasRepaired(repairs), false);
  const view = layout.view(opened.tree, opened.shapes);
  return { ...opened, ...opened.tree, ...view, quilt: { ...opened.quilt, width: view.width, height: view.height } };
}

function design(shapes, pieces, fabric = {}, settings = {}) {
  const tree = layout.emptyTree(30, 30);
  tree.layout.centre.pieces = pieces.map((part, i) => ({
    id: 'p' + i, shapeId: 's' + i, x: 6 + 9 * i, y: 6, rotation: 0, flipX: 1, flipY: 1,
    scale: 1, fabricId: 'cloth', fill: {}, ...part,
  }));
  tree.order = tree.layout.centre.pieces.map(p => p.id);
  return read({ app: 'quilt-designer', version: 3, name: 'Cut check', locked: false, ...tree,
    quilt: { ...recordChecks.defaultQuilt(), ...settings },
    fabrics: [{ id: 'cloth', name: 'Blue', kind: 'color', color: '#345678', ...fabric }],
    shapes: shapes.map((shape, i) => ({ id: 's' + i, name: shape.type, ...shape })) });
}
const rows = state => production.build(state).fabrics.flatMap(f => f.rows);

test('cleanup measures distances and area in placed inches, including shared outlines at different scales', () => {
  const points = [[0,0],[5,0],[5,5],[2,5],[2,4],[0,4]];
  for (const directional of [false, true]) for (const scale of [1, 1000]) {
    const custom = { type: 'custom', points: points.map(p => p.map(x => x / scale)) };
    const [step] = rows(design([custom], [{ scale }], { directional }));
    assert.equal(step.recipe.drawing.outline.length, 6);
    assert.equal(Math.abs(geo.polygonArea(step.recipe.drawing.outline)), 23);
    const rect = { type: 'rectangle', params: { w: 4 / scale, h: 1 / scale } };
    const [blank] = rows(design([rect], [{ scale }], { directional }));
    assert.deepEqual([blank.recipe.cutW, blank.recipe.cutH], [4.5, 1.5]);
    if (scale === 1) continue;
    for (const sizes of [[1, scale], [scale, 1]]) {
      const s = design([rect], sizes.map(n => ({ shapeId: 's0', scale: n })), { directional });
      const missing = production.build(s).checks.find(c => c.kind === 'missingShape');
      assert.deepEqual(missing.pieceIds, ['p' + sizes.indexOf(1)]);
      assert.equal(rows(s)[0].count, 1);
    }
  }
});
