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

test('analytic and straight templates never exchange stock, drawings or saved marks', () => {
  for (const d of [4.5, 4.49]) for (const directional of [false, true]) {
    const circle = { type: 'circle', params: { d } };
    const polygon = { type: 'custom', points: geo.buildShape('circle', circle.params) };
    const cloth = { directional, boughtAs: 'charm' };
    for (const order of [[circle, polygon], [polygon, circle]]) {
      const state = design(order, [{}, {}], cloth);
      const cuts = rows(state);
      assert.equal(cuts.length, 2);
      const arc = cuts.find(r => r.recipe.drawing.cutWire);
      const straight = cuts.find(r => !r.recipe.drawing.cutWire);
      assert.equal(arc.recipe.drawing.notches.length, 4);
      assert.equal(arc.recipe.cutW, 5);
      assert.equal(straight.recipe.cutW, d === 4.5 ? 5.125 : 5);
      assert.equal(!!straight.unitMiss, d === 4.5);
      assert.notEqual(arc.key, straight.key);
    }
    const source = design([circle], [{}], cloth);
    const marked = { [rows(source)[0].key]: 1 };
    for (const [shape, ticked] of [[circle, true], [polygon, false]]) {
      const s = design([shape], [{}], cloth, { cutDone: marked });
      assert.equal(rows(read(JSON.parse(projectFiles.exportProjectFile(s))))[0].tick.ticked, ticked);
    }
  }
});

test('equal-diagonal diamonds follow the same exact-cut and placement policy as squares', () => {
  const size = 6.37 / Math.SQRT2, params = { w: 6.37, h: 6.37 };
  const points = geo.buildShape('diamond', params);
  const shapes = [{ type: 'diamond', params }, { type: 'custom', points }, { type: 'square', params: { size } },
    { type: 'custom', points: [points[0], ...points] }];
  for (const seamAllowance of [0.125, 0.25, 0.375, 0.5]) for (const flipX of [-1, 1]) {
    for (const [rotation, exactCut] of [[0, true], [0, false], [45, true], [45, false]]) {
      const pieces = shapes.map((_, i) => ({ rotation: rotation + (i === 2 ? 45 : 0), flipX, exactCut }));
      const cuts = rows(design(shapes, pieces, { boughtAs: 'charm' }, { seamAllowance }));
      const target = (exactCut || !rotation ? size : 4.5) + 2 * seamAllowance;
      assert.equal(cuts.length, 1);
      const [cut] = cuts;
      assert.equal(cut.count, shapes.length);
      assert.ok(Math.abs(cut.recipe.exactW - target) < 1e-9);
      assert.equal(cut.recipe.cutW, Math.ceil(target * 8) / 8);
      assert.equal(!!cut.unitMiss, target > 5);
    }
  }
});

test('equivalent angled cuts pool before strip planning and progress assignment', () => {
  for (const type of ['equilateral', 'halfDiamond', 'halfHexagon', 'angleDiamond']) {
    const shape = side => ({ type, params: type === 'equilateral' ? { size: side } :
      type === 'angleDiamond' ? { angle: 60, side } : { side } });
    const pair = design([shape(3.3), shape(3.3)], [{}, {}]);
    const [original] = rows(pair);
    const shapes = [shape(3), shape(3.3)], parts = [{ scale: 1.1 }, {}];
    for (const reverse of [false, true]) {
      if (reverse) { shapes.reverse(); parts.reverse(); }
      const state = design(shapes, parts, {}, { cutDone: { [original.key]: 2 } });
      const [cloth] = production.build(state).fabrics;
      assert.equal(cloth.rows.length, 1, type);
      assert.equal(cloth.rows[0].tick.ticked, true);
      if (type === 'equilateral') {
        assert.equal(cloth.rows[0].perStrip, 18);
        assert.equal(cloth.rows[0].strips, 1);
        assert.equal(cloth.amount.value, 0.25);
      }
    }
    assert.equal(rows(design([shape(3.3), shape(3.31)], [{}, {}])).length, 2);
  }
});
