// Independent cutting checks using the same Format 3 boundary as a downloaded quilt.
import assert from 'node:assert/strict';
import test from 'node:test';
import { templatePlan } from '../js/template-plan.js';
import { geo } from '../js/geometry.js';
import { guideFields } from '../js/guide-fields.js';
import { yardage } from '../js/yardage.js';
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

function design(shapes, pieces, fabric = {}, settings = {}, [width, height] = [30, 30]) {
  const tree = layout.emptyTree(width, height);
  tree.layout.centre.pieces = pieces.map((part, i) => ({
    id: 'p' + i, shapeId: 's' + i, x: 6 + 9 * i, y: 6, rotation: 0, flipX: 1, flipY: 1,
    scale: 1, fabricId: 'cloth', fill: {}, ...part,
  }));
  tree.order = tree.layout.centre.pieces.map(p => p.id);
  return read({ app: 'quilt-designer', version: 3, name: 'Cut check', locked: false, ...tree,
    quilt: { ...recordChecks.defaultQuilt(), ...settings },
    fabrics: Array.isArray(fabric) ? fabric : [{ id: 'cloth', name: 'Blue', kind: 'color', color: '#345678', ...fabric }],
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

// A rotated print makes even a square use a template. Calculate the actual
// sewing width first, then the number of panels with 4″ extra on each side.
function templateField(cols, rows, pitch, height, shape, scale, displacement = 0) {
  const print = { id: 'cloth', name: 'Stripe', kind: 'image', directional: true,
    widthIn: 1, imgW: 1, imgH: 1, dataUrl: 'data:image/png;base64,AAAA' };
  const pieces = Array.from({ length: cols * rows }, (_, i) => ({
    shapeId: 's0', scale, x: (i % cols + 0.5) * pitch + (i === cols + 1 ? displacement : 0),
    y: (Math.floor(i / cols) + 0.5) * height, fill: { rotation: 45 },
  }));
  return production.build(design([shape], pieces, [print], {}, [cols * pitch, rows * height]));
}

test('equivalent template scales agree on sewn length and backing across the 40″ threshold', () => {
  for (const side of [4, 4.00008]) for (const scale of [1, 2, 10]) {
    const square = { type: 'square', params: { size: side / scale } };
    const plan = templateField(8, 8, side, side, square, scale);
    assert.equal(plan.fabrics[0].rows[0].recipe.kind, 'template');
    assert.equal(plan.sewnSize.status, 'verified');
    for (const edge of Object.values(plan.sewnSize.edges))
      assert.ok(Math.abs(edge.unfinished - (8 * side + 0.5)) < 1e-9);
    const { panels, yards } = plan.finishing.backing.standard;
    assert.deepEqual([panels, yards], side === 4 ? [1, 1.25] : [2, 2.25]);
    assert.notEqual(templateField(8, 8, side, side, square, scale, 0.125).sewnSize.status, 'verified');
  }
});

test('scale cannot round forty 3.96″ templates up to a gapless 160″ row', () => {
  const shape = { type: 'rectangle', params: { w: 0.00396, h: 0.003 } };
  const plan = templateField(40, 1, 4, 3, shape, 1000);
  assert.equal(plan.fabrics[0].rows[0].recipe.kind, 'template');
  assert.notEqual(plan.sewnSize.status, 'verified');
  assert.equal(plan.sewnSize.measured, undefined);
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

test('half-hexagon strip and long edge reconstruct the four sewn edges and usable strip capacity', () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' vs ' + b);
  for (const side of [2.25, 2.75, 3.25]) for (const seamAllowance of [0.125, 0.25, 0.375, 0.5]) {
    const guide = production.build(design([{ type: 'halfHexagon', params: { side } }], [{}], {}, { seamAllowance }));
    const [row] = guide.fabrics[0].rows;
    const { trimStrip, cutH, spacing } = row.recipe;
    const rise = (trimStrip ?? cutH) - 2 * seamAllowance;
    const base = spacing - 2 * seamAllowance * Math.sqrt(3);
    near(base, 2 * side);
    near(base - 2 * rise / Math.sqrt(3), side);
    near(rise / Math.sin(Math.PI / 3), side);
    const lead = (trimStrip ?? cutH) / Math.sqrt(3);
    const needed = n => lead + n * (spacing - lead);
    assert.ok(needed(row.perStrip) <= 40 && needed(row.perStrip + 1) > 40);
    assert.equal(cutH, Math.ceil(trimStrip * 8) / 8);
    const gauges = templatePlan.stripGauges(guide);
    const gauge = label => gauges.find(g => g.caption[0].endsWith(label));
    assert.equal(gauge('strip width').w, geo.round(trimStrip));
    assert.equal(gauge('long edge')?.w, spacing <= 7 ? geo.round(spacing) : undefined);
  }
});

test('typed and drawn half shapes share the placed length, trim and saved cut at any source scale', () => {
  for (const side of [2.923, 3.44567]) for (const type of ['halfDiamond', 'halfHexagon']) {
    const triangle = type === 'halfDiamond';
    const rise = side * (triangle ? 1 : Math.sqrt(3)) / 2;
    const base = side * (triangle ? Math.sqrt(3) : 2);
    const pts = triangle ? [[0, 0], [base, 0], [base / 2, rise]] : [[side / 2, 0], [1.5 * side, 0], [base, rise], [0, rise]];
    const exact = rise + (triangle ? 0.25 * (1 + 2 / Math.sqrt(3)) : 0.5);
    let marked;
    for (const scale of [1, 250, 1000]) {
      const shapes = [
        { type, params: { side: side / scale } },
        { type: 'custom', points: pts.map(p => p.map(v => v / scale)) },
        triangle ? { type: 'isoTriangle', params: { w: base / scale, h: rise / scale } }
          : { type: 'trapezoid', params: { top: side / scale, bottom: base / scale, h: rise / scale } },
      ];
      const cuts = rows(design(shapes, [{ scale }, { scale, flipX: -1 }, { scale, rotation: 90 }], {}, { cutDone: marked }));
      assert.equal(cuts.length, 1, type + ' × ' + scale);
      const [{ recipe, count, tick, key }] = cuts;
      assert.equal(count, 3);
      assert.equal(recipe.kind, 'strip');
      assert.ok(Math.abs(recipe.finished[0] - side) < 1e-9);
      assert.ok(Math.abs(recipe.trimStrip - exact) < 1e-9);
      assert.equal(recipe.cutH, Math.ceil(8 * exact) / 8);
      if (marked) assert.equal(tick.ticked, true);
      else marked = { [key]: count };
    }
  }
});

test('an unequal side or wrong base ratio in placed inches cannot borrow a half-shape strip or its tick', () => {
  const rise = 1.5 * Math.sqrt(3);
  const cases = [
    ['halfDiamond', [[0, 0], [2 * rise, 0], [rise + 0.004, 1.5]]],
    ['halfHexagon', [[1.504, 0], [4.504, 0], [6, rise], [0, rise]]],
    ['halfHexagon', [[2, 0], [5, 0], [7, 2 * Math.sqrt(3)], [0, 2 * Math.sqrt(3)]]],
  ];
  for (const [type, points] of cases) {
    const half = { type, params: { side: 3 } };
    const [original] = rows(design([half], [{}]));
    for (const scale of [1, 250, 1000]) {
      const other = { type: 'custom', points: points.map(p => p.map(v => v / scale)) };
      const cuts = rows(design([half, other], [{}, { scale }], {}, { cutDone: { [original.key]: 1 } }));
      assert.equal(cuts.length, 2);
      const template = cuts.find(c => c.recipe.kind === 'template');
      assert.equal(template.count, 1);
      assert.equal(template.tick.ticked, false);
      assert.equal(cuts.find(c => c.recipe.kind === 'strip').tick.ticked, true);
    }
  }
});

test('template stock includes the full offset of typed edges before drawing precision is applied', () => {
  for (const scale of [1, 1000]) for (const directional of [false, true]) {
    const side = 1.4434;
    const [hex] = rows(design([{ type: 'hexagon', params: { side: side / scale } }], [{ scale }], { directional }));
    const acrossFlats = side * Math.sqrt(3) + 0.5;
    assert.ok(Math.abs(hex.recipe.exactH - acrossFlats) < 1e-9);
    assert.equal(hex.recipe.cutH, 3.125);

    const length = 1.0879;
    const [quarter] = rows(design([{ type: 'quarterDiamond', params: { side: length / scale } }], [{ scale }], { directional }));
    // Left edge moves one seam. The acute tip moves seam × cot(15°).
    const width = length * Math.sqrt(3) / 2 + 0.25 * (1 + 1 / Math.tan(Math.PI / 12));
    assert.ok(Math.abs(quarter.recipe.exactW - width) < 1e-9);
    assert.equal(quarter.recipe.cutW, 2.25);
  }
});

test('readability, backing and print space use the placed design dimensions', () => {
  const shape = { type: 'rectangle', params: { w: 0.00004, h: 0.004 } };
  const state = design([shape], [{ scale: 1000, x: 30 }], { directional: true });
  const plan = production.build(state);
  assert.equal(plan.checks.some(c => c.kind === 'missingShape'), false);
  assert.deepEqual(plan.fabrics[0].rows[0].recipe.finished, [0.04, 4]);
  assert.deepEqual(yardage.quiltBox(state), { w: 30.02, h: 30 });
  const points = guideFields.pieceOutlineInPrint(state.pieces[0], state.shapes[0], state.fabrics[0]);
  assert.equal(geo.bounds(points).w, 0.04);
});

test('analytic arcs at different source scales agree on a charm fit, notches and saved progress', () => {
  for (const directional of [false, true]) for (const d of [4.5, 4.50001]) {
    const circle = scale => ({ type: 'circle', params: { d: d / scale } });
    const cloth = { directional, boughtAs: 'charm' };
    const [single] = rows(design([circle(1)], [{}], cloth));
    const cuts = rows(design([circle(1), circle(1000)], [{}, { scale: 1000 }], cloth, { cutDone: { [single.key]: 2 } }));
    assert.equal(cuts.length, 1);
    const [cut] = cuts;
    assert.equal(cut.count, 2);
    assert.equal(cut.tick.ticked, true);
    assert.equal(cut.recipe.drawing.notches.length, 4);
    assert.ok(Math.abs(cut.recipe.exactW - (d + 0.5)) < 1e-9);
    assert.equal(cut.recipe.cutW, d > 4.5 ? 5.125 : 5);
    assert.equal(!!cut.unitMiss, d > 4.5);
  }
});

test('diagonal and side-defined rhombuses agree across a stock boundary at any source scale', () => {
  for (const scale of [1, 250, 1000]) {
    const side = 2.025 / scale;
    const shapes = [
      { type: 'diamond', params: { w: side, h: Math.sqrt(3) * side } },
      { type: 'angleDiamond', params: { side, angle: 60 } },
    ];
    const cuts = rows(design(shapes, [{ scale }, { scale }]));
    assert.equal(cuts.length, 1);
    assert.equal(cuts[0].recipe.cutH, 2.375);
    assert.ok(Math.abs(cuts[0].recipe.exactH - (2.025 * Math.sqrt(3) / 2 + 0.5)) < 1e-12);
  }
});

test('a rounded diagonal stays distinct when magnification changes the required strip', () => {
  const shapes = [
    { type: 'diamond', params: { w: 0.00202, h: 0.00350 } },
    { type: 'angleDiamond', params: { side: 0.002021, angle: 60 } },
  ];
  const cuts = rows(design(shapes, [{ scale: 1000 }, { scale: 1000 }]));
  assert.equal(cuts.length, 2);
  assert.deepEqual(cuts.map(r => r.recipe.cutH).sort(), [2.25, 2.375]);
});
