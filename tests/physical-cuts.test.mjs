// Independent cutting checks using the same Format 3 boundary as a downloaded quilt.
import assert from 'node:assert/strict';
import test from 'node:test';
import { blocks } from '../js/blocks.js';
import { cutPlan } from '../js/cut-plan.js';
import { cuttingCharts } from '../js/cutting-charts.js';
import { cuttingPage } from '../js/cutting-page.js';
import { edgeFit } from '../js/edge-fit.js';
import { productionCuts } from '../js/production-cuts.js';
import { editCore } from '../js/edit-core.js';
import { fabricStock } from '../js/fabric-stock.js';
import { templatePlan } from '../js/template-plan.js';
import { geo } from '../js/geometry.js';
import { guideFields } from '../js/guide-fields.js';
import { yardage } from '../js/yardage.js';
import { layout } from '../js/layout.js';
import { production } from '../js/production.js';
import { projectFiles } from '../js/project-files.js';
import { recordChecks } from '../js/record-checks.js';
import { targetSize } from '../js/target-size.js';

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

test('plain oversized templates give the turn that makes the listed blank fit', () => {
  const typed = { type: 'trapezoid', params: { top: 4, bottom: 10, h: 3 } };
  const drawn = { type: 'custom', points: [[3, 0], [7, 0], [10, 3], [0, 3]] };
  for (const shape of [typed, drawn]) for (const flipX of [1, -1]) {
    const state = design([shape], [{ rotation: 45, flipX }], { boughtAs: 'layerCake' });
    const guide = production.build(state), [fabric] = guide.fabrics, [row] = fabric.rows;
    const upright = 10 + 2 * 0.25 * (1 + Math.SQRT2);
    assert.ok(upright > 10 && upright / Math.SQRT2 < 8);
    assert.deepEqual([row.recipe.cutW, row.recipe.cutH], [8, 8]);
    assert.deepEqual([fabric.amount.unit, fabric.amount.value], ['layerCake', 1]);
    for (const print of [false, true]) {
      const packet = cuttingPage.guideHtml(guide, state, () => '', { print });
      assert.match(packet, /A1 · [^<]*Turn the paper 45° clockwise to align with the grain/);
    }
  }
  const upright = production.build(design([typed], [{}]));
  assert.doesNotMatch(upright.checks.find(c => c.kind === 'template').text, /Turn the paper/);
});

test('a half-hexagon strip fills a rectangular panel only at its actual trim height and base spacing', () => {
  const rise = Math.sqrt(3);
  const parts = [{ x: 2, y: rise / 2 }, { x: 0.5, y: rise / 2, flipY: -1 },
    { x: 3.5, y: rise / 2, flipX: -1, flipY: -1, shapeId: 's1' }];
  for (const seamAllowance of [0.125, 0.25, 0.375, 0.5]) {
    const shapes = [{ type: 'halfHexagon', params: { side: 2 } }, { type: 'rightTriangle', params: { w: 1, h: rise } }];
    const state = design(shapes, parts, {}, { seamAllowance }, [4, rise]);
    const { cut, settings, sewnSize } = productionCuts.analyze(state);
    assert.equal(sewnSize.status, 'verified');
    assert.deepEqual(sewnSize.measured, { w: 4, h: rise });
    const row = cut.rows.find(r => r.recipe.kind === 'strip');
    const original = row.recipe;
    for (const bad of [{ spacing: original.spacing - 1 / 64 }, { trimStrip: original.trimStrip - 1 / 64 }]) {
      row.recipe = { ...original, ...bad };
      assert.notEqual(edgeFit.analyze(state, settings, cut).sewnSize.status, 'verified');
    }
    const shifted = parts.map((p, i) => i === 1 ? { ...p, x: p.x + 1 / 64 } : p);
    const gap = design(shapes, shifted, {}, { seamAllowance }, [4, rise]);
    assert.notEqual(production.build(gap).sewnSize.status, 'verified');
  }
});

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

const printed = { id: 'cloth', name: 'Stripe', kind: 'image', directional: true,
  widthIn: 1, imgW: 1, imgH: 1, dataUrl: 'data:image/png;base64,AAAA' };

// A rotated print makes even a square use a template. Calculate the actual
// sewing width first, then the number of panels with 4″ extra on each side.
function templateField(cols, rows, pitch, height, shape, scale, displacement = 0) {
  const pieces = Array.from({ length: cols * rows }, (_, i) => ({
    shapeId: 's0', scale, x: (i % cols + 0.5) * pitch + (i === cols + 1 ? displacement : 0),
    y: (Math.floor(i / cols) + 0.5) * height, fill: { rotation: 45 },
  }));
  return production.build(design([shape], pieces, [printed], {}, [cols * pitch, rows * height]));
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

const seams = [0.125, 0.25, 0.375, 0.5];
const charmOffsets = [-0.006, -0.004, 0, 0.004, 0.006];

// A hexagon at 15° touches all four sides of its cell. Opposite gaps
// are copies of the same corner turned 180°. The six-sided polygon
// starts 90° earlier, so at 345° its vertices shift by two full steps.
function hexPanel(edge, across, types, reverse, flips, cutDone, rotations) {
  const half = edge / 2, side = half / Math.cos(Math.PI / 12);
  const large = half + side * Math.sin(Math.PI / 12), small = edge - large;
  const inset = half - side / Math.SQRT2;
  const shapes = [
    { type: 'hexagon', params: { side } }, { type: 'polygon', params: { sides: 6, side } },
    { type: 'custom', points: [[0, small], [small, small], [small, 0]] },
    { type: 'custom', points: [[0, 0], [inset, large - inset], [large, large], [0, large]] },
  ];
  const pieces = [];
  for (let i = 0; i < 2 * across; i++) {
    const x = (i % across) * edge, y = Math.floor(i / across) * edge, type = types[i % types.length];
    pieces.push({ id: 'hex' + (reverse ? 2 * across - i - 1 : i), shapeId: 's' + type,
      x: x + half, y: y + half, rotation: rotations ? rotations[i % rotations.length] : type ? 345 : 15, flipX: flips[i % flips.length] });
    for (const sign of [1, -1]) {
      const corner = { fabricId: 'green', rotation: sign === 1 ? 0 : 180 };
      pieces.push({ ...corner, shapeId: 's2', x: x + half + sign * large / 2, y: y + half + sign * large / 2 },
        { ...corner, shapeId: 's3', x: x + half - sign * small / 2, y: y + half + sign * small / 2 });
    }
  }
  const fabrics = ['cloth', 'green'].map(id => ({ id, name: id, kind: 'color', color: '#345678' }));
  if (rotations) fabrics[0].boughtAs = 'charm';
  return design(shapes, pieces, fabrics, { cutDone }, [edge * across, 2 * edge]);
}

test('a shared hexagon keeps its physical grain, stock and tick whichever drawing fits the page', () => {
  for (const [edge, across, blank, yards] of [[4.5, 4, 5.125, 0.375], [6.5, 3, 7.125, 0.5]]) {
    // The seam moves each vertex out by seam / cos(30°). On grain the
    // cutting line spans the same distance along and across the bolt.
    const span = edge + 2 * 0.25 * Math.cos(Math.PI / 12) / Math.cos(Math.PI / 6);
    const count = 2 * across;
    assert.equal(Math.floor(40 / blank), count - 1);
    let cutDone;
    for (const types of [[0], [1], [0, 1]]) for (const reverse of [false, true]) for (const flips of [[1], [-1], [1, -1]]) {
      const label = JSON.stringify({ edge, types, reverse, flips });
      const state = hexPanel(edge, across, types, reverse, flips, cutDone);
      const guide = production.build(state), { rows, amount } = guide.fabrics[0];
      assert.equal(guide.sewnSize.status, 'verified', label);
      assert.equal(rows.length, 1, label);
      const [row] = rows, { drawing, exactW, exactH, cutW, cutH } = row.recipe;
      assert.equal(drawing.grain.angle, drawing.w > drawing.h ? 15 : 75, label);
      if (edge === 6.5 && types.includes(1)) assert.ok(drawing.w < 7.25 && drawing.h > 7.25 && drawing.h < 7.5, label);
      checkLength(exactW, span, label);
      checkLength(exactH, span, label);
      assert.deepEqual([row.count, cutW, cutH, row.strips, amount.value], [count, blank, blank, 2, yards], label);
      if (cutDone) assert.equal(row.tick.ticked, true, label);
      else cutDone = { [row.key]: count };
    }
  }
});

test('a shared arrow at the charm boundary is independent of which piece supplies the paper', () => {
  const edge = 5 - 0.5 * Math.cos(Math.PI / 12) / Math.cos(Math.PI / 6);
  for (const angles of [[15, 75.001], [15, 15.001], [15, 15.4, 14.6]]) {
    for (let i = 0; i < angles.length; i++) {
      const turns = angles.slice(i).concat(angles.slice(0, i));
      const state = hexPanel(edge, 4, [0], false, [1], undefined, turns);
      const guide = production.build(state), { rows, amount } = guide.fabrics[0];
      const { drawing, cutW, cutH } = rows[0].recipe;
      if (angles.length === 2) assert.equal(guide.sewnSize.status, 'verified');
      assert.equal(drawing.grain.angle % 30, 15, String(turns));
      assert.deepEqual([cutW, cutH, amount.unit, amount.value], [5, 5, 'charm', 8]);
    }
  }
});

test('only a true rotational symmetry can align the same template in two poses', () => {
  const h = Math.sqrt(3);
  for (const drift of [0, 0.001]) {
    const shape = { type: 'custom', points: [[0, h], [1, 0], [3, 0], [4 + drift, h], [3, 2 * h], [1, 2 * h]] };
    const [row] = rows(design([shape], [{ rotation: 17 }, { shapeId: 's0', rotation: 77 }]));
    assert.equal(row.count, 2);
    if (drift) assert.deepEqual(row.recipe.drawing.grain, { none: 'angles' });
    else assert.equal(row.recipe.drawing.grain.angle, 17);
  }
});

// Two wedges fill a rectangle. In the mixed pair swap only the piece IDs,
// which break ties when choosing the drawing for the shared template.
const wedgePairs = [
  { types: ['typed', 'typed'] }, { types: ['drawn', 'drawn'] },
  { types: ['typed', 'drawn'] }, { types: ['typed', 'drawn'], ids: ['b', 'a'] },
];
function wedges(w, h, { types, ids = ['a', 'b'] }, seamAllowance = 0.25, shift = 0) {
  const shapes = [
    { id: 'typed', type: 'rightTriangle', params: { w, h } },
    { id: 'drawn', type: 'custom', points: [[0, 0], [w, h], [0, h]] },
  ];
  const pieces = types.map((shapeId, i) => ({
    id: ids[i], shapeId, x: w / 2 + i * shift, y: h / 2, rotation: i * 180,
  }));
  return design(shapes, pieces, { boughtAs: 'layerCake' }, { seamAllowance }, [w, h]);
}

test('oversized clipped wedges need a pattern whichever piece supplies the shared drawing', () => {
  const angle = Math.PI / 12;
  for (const seam of seams) for (const pair of wedgePairs) {
    const w = 10 - 2.5 * seam, h = w * Math.tan(angle);
    const state = wedges(w, h, pair, seam), guide = production.build(state);
    const { rows, amount } = guide.fabrics[0], [{ recipe }] = rows;
    const label = JSON.stringify({ seam, pair });
    // Intersect the flat one seam beyond the tip with the offset hypotenuse.
    // An uncut mitre would not fit even along the diagonal of the blank.
    const clipped = w + seam * (1 + (Math.cos(angle) + Math.sin(angle / 2)) / Math.cos(angle / 2));
    const height = h + seam * (1 + 1 / Math.tan((Math.PI / 2 - angle) / 2));
    const pointed = w + seam * (1 + 1 / Math.tan(angle / 2));
    assert.equal(rows.length, 1, label);
    assert.equal(recipe.drawing.flats, 1, label);
    checkLength(recipe.drawing.w, clipped, label);
    assert.deepEqual([recipe.cutW, recipe.cutH], [Math.ceil(clipped * 8) / 8, Math.ceil(height * 8) / 8], label);
    assert.ok(pointed > Math.hypot(recipe.cutW, recipe.cutH), label);
    assert.deepEqual([amount.unit, amount.value], ['layerCake', 1], label);
    assert.equal(cuttingPage.templatesHtml(guide, state), '', label);
    assert.equal(guide.sewnSize.status, 'unmeasured', label);
    assert.equal(guide.sewnSize.measured, undefined, label);
    assert.equal(guide.checks.find(c => c.kind === 'template').level, 'warn', label);
    for (const print of [false, true]) {
      const packet = cuttingPage.guideHtml(guide, state, () => '', { print });
      assert.match(packet, /cut the point flat.*full-size pattern before cutting/, label);
      assert.doesNotMatch(packet, /draw it yourself|mark each point/i, label);
    }
  }
});

test('a shared clipped wedge uses the available portrait drawing regardless of piece IDs', () => {
  const w = 6.875, h = w * Math.tan(Math.PI / 12);
  const shapes = [
    { type: 'rightTriangle', params: { w, h } },
    { type: 'custom', points: [[h, 0], [0, w], [0, 0]] },
  ];
  for (const ids of [['a', 'b'], ['b', 'a']]) {
    const pieces = ids.map((id, i) => ({ id, x: w / 2, y: h / 2, rotation: i * 90 }));
    const state = design(shapes, pieces, { boughtAs: 'layerCake' }, {}, [w, h]);
    const guide = production.build(state), { rows } = guide.fabrics[0];
    assert.equal(rows.length, 1);
    const { cutW, cutH, drawing } = rows[0].recipe;
    assert.deepEqual([cutW, cutH], [7.5, 2.5]);
    assert.equal(guide.sewnSize.status, 'verified');
    assert.ok(drawing.w < 7.25 && drawing.h > 7.25 && drawing.h < 7.5);
    assert.match(cuttingPage.templatesHtml(guide, state), /Point cut flat/);
    const edit = blocks.repeat(state, state.order, { across: 2, down: 2 }, recordChecks.uid);
    const linked = read(JSON.parse(projectFiles.exportProjectFile(editCore.preview(state, edit))));
    assert.ok(targetSize.find(linked, { width: 2 * w + 4, height: 2 * h + 4 }).choices.length);
  }
});

test('linked clipped wedges cannot promise an exact target without a pattern', () => {
  for (const pair of wedgePairs) {
    const one = wedges(9.375, 2.512, pair);
    const edit = blocks.repeat(one, one.order, { across: 2, down: 2 }, recordChecks.uid);
    assert.ok(edit.ok, edit.message);
    const linked = read(JSON.parse(projectFiles.exportProjectFile(editCore.preview(one, edit))));
    const result = targetSize.find(linked, { width: 22.75, height: 9.024 });
    assert.equal(result.choices.length, 0);
    assert.match(result.message, /full-size pattern/);
  }
});

test('printable flats and oversized pointed wedges still verify when the seams meet', () => {
  for (const pair of wedgePairs) for (const [w, angle, flats] of [[4, 15, 1], [9.375, 30, 0]]) {
    const h = w * Math.tan(angle * Math.PI / 180);
    const state = wedges(w, h, pair), guide = production.build(state);
    const { recipe } = guide.fabrics[0].rows[0];
    assert.equal(recipe.drawing.flats, flats);
    assert.equal(guide.sewnSize.status, 'verified');
    if (flats) assert.match(cuttingPage.templatesHtml(guide, state), /Point cut flat/);
    else assert.match(guide.checks.find(c => c.kind === 'template').text, /draw it yourself|mark each point/i);
    assert.equal(production.build(wedges(w, h, pair, 0.25, 1 / 16)).sewnSize.status, 'unmeasured');
  }
});

test('a typed curve can be drawn from dimensions unless its cutting line clips a tip', () => {
  for (const [type, params, flats] of [
    ['circle', { d: 9 }, 0], ['drunkardsPath', { size: 9, r: 8 }, 0], ['drunkardsPath', { size: 9, r: 9 }, 2],
  ]) {
    const guide = production.build(design([{ type, params }], [{}]));
    const { recipe } = guide.fabrics[0].rows[0];
    assert.equal(recipe.drawing.flats, flats);
    assert.equal(guide.templateWhys.get(recipe.key), 'tooBig');
    const check = guide.checks.find(c => c.kind === 'template');
    assert.match(check.text, flats ? /cut each point flat.*full-size pattern/ : /draw it yourself/);
  }
});

// A zigzag boundary from the top to the bottom of a 6″ × 4″ quilt.
// The optional second fabric fills the space to the right of that seam.
function zigzag(boundary, seamAllowance, pair) {
  const left = Math.min(...boundary.map(p => p[0])), width = Math.max(...boundary.map(p => p[0]));
  const shapes = [{ type: 'custom', points: [...boundary, [0, 4], [0, 0]] }];
  const pieces = [{ x: width / 2, y: 2 }];
  const fabrics = [{ id: 'cloth', name: 'Blue', kind: 'color', color: '#345678', boughtAs: 'charm' }];
  if (pair) {
    shapes.push({ type: 'custom', points: [...boundary.map(([x, y]) => [x - left, y]), [6 - left, 4], [6 - left, 0]] });
    pieces.push({ x: (6 + left) / 2, y: 2, fabricId: 'second' });
    fabrics.push({ id: 'second', name: 'Red', kind: 'color', color: '#bb4444' });
  }
  return design(shapes, pieces, fabrics, { seamAllowance }, [pair ? 6 : width, 4]);
}

test('a clipped tip keeps its allowance in the printed SVG and rules out a 5″ charm', () => {
  // The last projection is long enough to retain the short return edge.
  for (const [dx, y, z, seam, pair, blank, corners] of [
    [0.375, 1.875, 1, 0.25, false, 5.5, 6], [0.35, 1.3062, 0.7, 0.25, true, 5.5, 6],
    [0.625, 3.25, 2.5, 0.5, false, 5.75, 6], [0.375, 1.3995, 0.75, 0.25, true, 5.5, 7],
  ]) {
    const x = 5 - 2 * seam;
    const state = zigzag([[x, 0], [x + dx, y], [x, z], [x, 4]], seam, pair);
    const guide = production.build(state);
    const { rows: [{ recipe, unitMiss }], amount } = guide.fabrics[0];
    assert.equal(recipe.drawing.flats, 1);
    assert.equal(recipe.drawing.cuttingLine.length, corners);
    assert.deepEqual([recipe.cutW, recipe.cutH], [blank, 4 + 2 * seam]);
    assert.deepEqual([unitMiss, amount.unit, amount.value], [true, 'yd', 0.25]);
    assert.deepEqual(guide.checks.find(c => c.kind === 'unitMiss' && c.level === 'warn').pieceIds, ['p0']);
    assert.equal(guide.sewnSize.status, pair ? 'verified' : 'unmeasured');

    const html = cuttingPage.templatesHtml(guide, state);
    const right = kind => {
      const path = html.match(new RegExp('class="tpl-' + kind + '" d="([^"]+)"'))[1];
      return Math.max(...Array.from(path.matchAll(/[ML]([-.0-9]+) /g), m => Number(m[1])));
    };
    const cut = right('cut'), sew = right('sew');
    assert.equal(sew, 5 - seam + dx);
    assert.ok(cut >= sew + seam && cut <= blank);
    assert.ok(Math.abs(cut - recipe.exactW) <= 0.00005);
    assert.ok(html.includes('viewBox="0 0 ' + cut + ' ' + recipe.cutH + '"'));
  }
});

test('changing the first point or winding of a joined patch preserves the template, blank and purchase', () => {
  const rise = 0.25 / Math.sqrt(3), step = 0.25 * (2 - Math.sqrt(3));
  // On the first patch the 30° and −15° sides retain their mitre. Meet
  // their offset lines, then include the ¼″ at the opposite side.
  const a = Math.PI / 6, b = Math.PI / 12;
  const tip = 4.25 + 0.25 * (1 / Math.cos(a) + 1 / Math.cos(b)) / (Math.tan(a) + Math.tan(b));
  const notch = [[3.5, 0], [3.5, 0.25], [3, 0.25], [3.25, 0.5], [3.25, 4]];
  for (const [boundary, seam, width, height] of [
    [[[4, 0], [4.25, rise], [4, rise + step], [4.25, rise + 2 * step], [4.25, 4]], 0.25, tip + 0.25, 4.5],
    [[[4, 0], [4.25, rise], [4, rise], [4.5, rise + 2 * step], [4.5, 4]], 0.25, 5, 4.5],
    // These returns used to lose their safe cutting line in one direction.
    [notch, 0.25, 4.5, 4], [notch, 0.5, 5, 4.5],
    [[[4, 0], [4, 0.0625], [3.875, 0.0625], [3.9375, 0.125], [3.9375, 4]], 0.125, 4.25, 4.25],
  ]) {
    const file = JSON.parse(projectFiles.exportProjectFile(zigzag(boundary, seam, true)));
    const points = file.shapes[0].points;
    for (let i = 0; i < points.length; i++) for (const reverse of [false, true]) {
      const walk = points.slice(i).concat(points.slice(0, i));
      file.shapes[0].points = reverse ? walk.reverse() : walk;
      const state = read(file), guide = production.build(state);
      const { rows: [{ recipe, unitMiss }], amount } = guide.fabrics[0];
      const label = JSON.stringify({ boundary, seam, i, reverse });
      assert.equal(guide.sewnSize.status, 'verified', label);
      assert.equal(cuttingPage.templatesHtml(guide, state).match(/class="tpl-cut"/g).length, 2, label);
      checkLength(recipe.exactW, width, label);
      checkLength(recipe.exactH, height, label);
      assert.deepEqual([recipe.cutW, recipe.cutH], [Math.ceil(width * 8) / 8, height], label);
      assert.deepEqual([unitMiss, amount.unit, amount.value], width > 5 ? [true, 'yd', 0.25] : [false, 'charm', 1], label);
    }
  }
});

test('an offset that clips the seam between corners is withheld even when all four outside spans fit', () => {
  // At ½″ the diagonal passes only 0.3232″ from the sewing corner at (4, ⅜).
  const boundary = [[3.375, 0], [3.5, 0.125], [3.25, 0.125], [3, 0.375], [4, 0.375], [4, 4]];
  for (const seam of [0.25, 0.5]) {
    const state = zigzag(boundary, seam, true), guide = production.build(state);
    const { rows: [{ recipe }], amount } = guide.fabrics[0];
    const safe = seam === 0.25;
    assert.equal(!!recipe.drawing.cuttingLine, safe);
    assert.equal(amount.unit, safe ? 'charm' : 'yd');
    assert.equal(guide.sewnSize.status, safe ? 'verified' : 'unmeasured');
    const html = cuttingPage.templatesHtml(guide, state);
    assert.equal(html.match(/class="tpl-cut"/g).length, safe ? 2 : 1);
    if (!safe) {
      assert.equal(guide.sewnSize.measured, undefined);
      assert.match(guide.checks.find(c => c.kind === 'template' && c.level === 'warn').text, /Obtain a full-size pattern/);
    }
  }
});

test('provisional stock for a withheld template includes its sewing outline on grain', () => {
  // The same notch at quarter scale on a 4″ square.
  const points = [[3.84375, 0], [3.875, 0.03125], [3.8125, 0.03125], [3.75, 0.09375], [4, 0.09375], [4, 4], [0, 4], [0, 0]];
  for (const rotation of [0, 45]) {
    const state = design([{ type: 'custom', points }], [{ rotation }], { boughtAs: 'charm' }, { seamAllowance: 0.125 });
    const guide = production.build(state), { rows: [{ recipe }], amount } = guide.fabrics[0];
    assert.equal(recipe.drawing.cuttingLine, null);
    assert.equal(cuttingPage.templatesHtml(guide, state), '');
    // On point, the 4″ square's full diagonal exceeds the charm before adding any allowance.
    assert.equal(amount.unit, rotation ? 'yd' : 'charm');
    if (rotation) assert.ok(recipe.cutW >= 4 * Math.SQRT2 + 0.25);
  }
});

function checkLength(actual, expected, label) {
  assert.ok(Math.abs(actual - expected) < 1e-9, label + ': ' + actual + ' vs ' + expected);
}

// One square per charm. For oversize blanks count whole 40″ strips, add
// 10% waste and buy in 4½″ increments (eighths of a yard).
function checkCharmStock(guide, count, target, label) {
  const { rows, amount, buy } = guide.fabrics[0];
  assert.equal(rows.length, 1, label);
  const [{ recipe, unitMiss, pieceIds, count: actualCount }] = rows;
  const blank = Math.ceil(target * 8) / 8, miss = blank > 5;
  const strips = Math.ceil(count / Math.floor(40 / blank));
  const purchase = miss ? Math.ceil(strips * blank * 1.1 / 4.5) / 8 : count;
  assert.deepEqual([actualCount, pieceIds.length, recipe.cutW, recipe.cutH], [count, count, blank, blank], label);
  assert.deepEqual([amount.unit, amount.value, buy.toBuy], [miss ? 'yd' : 'charm', purchase, purchase], label);
  assert.equal(unitMiss, miss, label);
  const warnings = guide.checks.filter(c => c.kind === 'unitMiss' && c.level === 'warn');
  assert.deepEqual(warnings.map(c => c.pieceIds), miss ? [pieceIds] : [], label);
  const raw = recipe.kind === 'template' ? [recipe.exactW, recipe.exactH] : recipe.trimTo || [recipe.cutW, recipe.cutH];
  checkLength(raw[0], target, label);
  checkLength(raw[1] ?? raw[0], target, label);
  return recipe;
}

test('equivalent squares use the same charm, blank and trim by placed edge across the snap threshold', () => {
  for (const seamAllowance of seams) for (const offset of charmOffsets) for (const scale of [1, 2, 10]) {
    const side = (5 - 2 * seamAllowance + offset) / scale, d = side * Math.SQRT2;
    const shapes = [
      { type: 'square', params: { size: side } },
      { type: 'polygon', params: { sides: 4, side } },
      { type: 'diamond', params: { w: d, h: d } },
      { type: 'kite', params: { w: d, h: d, cross: d / 2 } },
      { type: 'custom', points: [[d / 2, 0], [d, d / 2], [d / 2, d], [0, d / 2]] },
    ];
    for (const turn of [0, 45, 90, 135]) for (const flipX of [1, -1]) for (const exactCut of [false, true]) {
      // The typed square starts flat. All four other outlines start on point.
      const pieces = shapes.map(({ type }) => ({
        rotation: turn + (type === 'square' ? 45 : 0), scale, flipX, ...(exactCut && { exactCut }),
      }));
      const guide = production.build(design(shapes, pieces, { boughtAs: 'charm' }, { seamAllowance }, [48, 12]));
      const snaps = !exactCut && turn % 90 === 45 && Math.abs(offset) <= 0.005;
      const target = snaps ? 5 : 5 + offset;
      const label = JSON.stringify({ seamAllowance, offset, scale, turn, flipX, exactCut });
      const recipe = checkCharmStock(guide, shapes.length, target, label);
      assert.equal(recipe.kind, 'rect', label);
      checkLength(recipe.exactW, target, label);
      checkLength(recipe.exactH, target, label);
    }
  }
});

test('reusing a polygon in two orientations keeps the on-point cut separate from the snapped cut', () => {
  const shape = { type: 'polygon', params: { sides: 4, side: 4.504 } };
  const pieces = [
    { id: 'point', shapeId: 's0' },
    { id: 'flat', shapeId: 's0', rotation: 45 },
    { id: 'exact', shapeId: 's0', rotation: 45, exactCut: true },
  ];
  for (const order of [pieces, pieces.slice().reverse()]) {
    const cuts = rows(design([shape], order, { boughtAs: 'charm' }));
    assert.equal(cuts.length, 2);
    assert.deepEqual(cuts.find(r => r.recipe.cutW === 5).pieceIds, ['flat']);
    assert.deepEqual(cuts.find(r => r.recipe.cutW === 5.125).pieceIds.slice().sort(), ['exact', 'point']);
  }
});

function* layerOrders(ids) {
  if (!ids.length) yield [];
  for (const id of ids) {
    for (const rest of layerOrders(ids.filter(other => other !== id))) yield [id, ...rest];
  }
}

function halfSquareFile(parts) {
  const fabrics = ['A', 'B', 'C'].map(id => ({ id, name: id, kind: 'color', color: '#345678' }));
  const pieces = parts.map(([id, fabricId, x, rotation]) => ({ id, fabricId, x, y: 10, rotation, shapeId: 's0' }));
  const state = design([{ type: 'hst', params: { size: 20 } }], pieces, fabrics, {}, [40, 20]);
  return JSON.parse(projectFiles.exportProjectFile(state));
}

test('all 120 layer orders keep the two exact seams, warning and purchases with a nearby extra half', () => {
  const file = halfSquareFile([['a', 'A', 10, 0], ['b', 'B', 10, 180], ['c', 'C', 10 + 1 / 32, 180],
    ['d', 'A', 30, 0], ['e', 'B', 30, 180]]);
  let orders = 0;
  for (const order of layerOrders(file.order)) {
    orders++;
    for (const triangles of ['cut', 'sew', 'sewAndTrim']) {
      const state = read({ ...file, order, quilt: { ...file.quilt, sewing: { triangles } } });
      const guide = production.build(state), label = triangles + ' ' + order.join('');
      assert.equal(guide.sewnSize.status, 'unmeasured', label);
      assert.deepEqual(guide.checks.map(c => c.kind), ['overlap', 'coverageUnknown'], label);
      assert.deepEqual(guide.fabrics.map(f => [f.fabricId, f.amount.value, f.buy.toBuy]),
        [['A', 0.75, 0.75], ['B', 0.75, 0.75], ['C', 0.75, 0.75]], label);
      assert.deepEqual(guide.sewing.groups.map(g => g.needed), triangles === 'cut' ? [] : [2], label);
      if (triangles === 'cut') continue;
      const { units, stillCut } = productionCuts.analyze(state).cut.sewn;
      assert.deepEqual(units.map(u => u.pieceIds.join('')).sort(), ['ab', 'de'], label);
      assert.deepEqual(stillCut.meetNone, ['c'], label);
    }
  }
  assert.equal(orders, 120);
});

test('sewing needs reciprocal unique choices before any half leaves the search', () => {
  const a = ['a', 'A', 10, 0], b = ['b', 'B', 10, 180];
  for (const [parts, expected] of [
    [[a, b, ['c', 'C', 10, 180]], []],
    [[a, ['b', 'B', 10 - 1 / 32, 180], ['c', 'C', 10 + 1 / 32, 180]], []],
    // C and D each prefer an exact pair's member. Removing A and B first would invent a second seam.
    [[a, b, ['c', 'C', 10 - 1 / 64, 180], ['d', 'A', 10 + 1 / 64, 0]], ['ab']],
    // The same-fabric candidates cannot displace the eligible partner in either direction.
    [[a, b, ['c', 'B', 10, 0]], ['ab']],
  ]) {
    const file = halfSquareFile(parts);
    for (const order of layerOrders(file.order)) {
      const state = read({ ...file, order });
      const { cut } = productionCuts.analyze(state, undefined, { triangles: 'sew' });
      assert.deepEqual(cut.sewn.units.map(unit => unit.pieceIds.join('')), expected, order.join(''));
    }
  }
});

test('hand placement can suggest a batch without certifying the seam', () => {
  const file = halfSquareFile([['a', 'A', 10, 0], ['b', 'B', 10 + 1 / 32, 180], ['d', 'A', 30, 0], ['e', 'B', 30, 180]]);
  for (const triangles of ['cut', 'sew', 'sewAndTrim']) {
    const { cut, sewnSize } = productionCuts.analyze(read({ ...file, quilt: { ...file.quilt, sewing: { triangles } } }));
    assert.equal(cut.sewn?.units.length ?? 0, triangles === 'cut' ? 0 : 2);
    assert.equal(sewnSize.status, 'unmeasured');
    assert.equal(sewnSize.measured, undefined);
  }
});

test('the inspector and chart preserve a tie hidden by the displayed centres', () => {
  const file = halfSquareFile([['a', 'A', 10, 0], ['b', 'B', 10 - 1 / 32, 180], ['c', 'C', 10 + 1 / 32, 180]]);
  const state = read({ ...file, quilt: { ...file.quilt, sewing: { triangles: 'sew' } } });
  assert.deepEqual(state.pieces.map(p => p.x), [10, 9.9688, 10.0313]);
  assert.deepEqual(production.build(state).sewing.groups, []);
  assert.deepEqual([...cuttingCharts.quiltSizes(state).triangleSquares], []);
  assert.match(cuttingPage.cutLine(state, [state.pieces[0]]), /^Cut .*once on the diagonal/);
});

test('two geese, clipped bases or hourglasses claiming the same triangles stay loose in either order', () => {
  const fabrics = ['A', 'B', 'C'].map(id => ({ id, name: id, kind: 'color', color: '#345678' }));
  const part = (fabricId, x, y, rotation, shapeId = 's0') => ({ fabricId, x, y, rotation, shapeId });
  const wing = (x, y, rotation) => part('B', x, y, rotation, 's1');
  for (const [shapes, first, second, others] of [
    [[{ type: 'isoTriangle', params: { w: 6, h: 3 } }, { type: 'hst', params: { size: 3 } }],
      part('A', 3, 1.5, 180), part('C', 3, 1.5, 180), [wing(1.5, 1.5, 270), wing(4.5, 1.5, 180)]],
    [[{ type: 'custom', points: [[0, 0], [10, 0], [10, 7.5], [7.5, 10], [0, 10]] }, { type: 'hst', params: { size: 2.5 } }],
      part('A', 5, 5, 0), part('C', 5, 5, 0), [wing(8.75, 8.75, 180)]],
    // Both top quarters meet the other three within 1/16″, but are 3/32″ apart.
    [[{ type: 'qst', params: { size: 4 } }], part('A', 5 - 3 / 64, 4, 0), part('C', 5 + 3 / 64, 4, 0),
      [part('B', 4, 5, 270), part('B', 6, 5, 90), part('A', 5, 6, 180)]],
  ]) {
    for (const pair of [[first, second], [second, first]]) {
      const quilt = design(shapes, [...pair, ...others], fabrics, { sewing: { triangles: 'sew' } }, [10, 10]);
      assert.deepEqual(productionCuts.analyze(quilt).cut.sewn.units, [], shapes[0].type);
    }
  }
});

function snowballState(width, count, seamAllowance, triangles, {
  reverse = false, exactBase = true, exactCorners = false, height = width,
} = {}) {
  const leg = 1.25;
  const shapes = [
    { type: 'custom', points: [[leg, 0], [width - leg, 0], [width, leg], [width, height - leg],
      [width - leg, height], [leg, height], [0, height - leg], [0, leg]] },
    { type: 'hst', params: { size: leg } },
  ];
  const pieces = [];
  for (let i = 0; i < count; i++) {
    pieces.push({ shapeId: 's0', x: (i + 0.5) * width, y: height / 2, ...(exactBase && { exactCut: true }) });
    for (const flipX of [1, -1]) for (const flipY of [1, -1]) {
      pieces.push({ shapeId: 's1', fabricId: 'corner', flipX, flipY, ...(exactCorners && { exactCut: true }),
        x: i * width + (flipX === 1 ? leg / 2 : width - leg / 2), y: flipY === 1 ? leg / 2 : height - leg / 2 });
    }
  }
  const fabrics = [
    { id: 'cloth', name: 'Blue', kind: 'color', color: '#345678', boughtAs: 'charm' },
    { id: 'corner', name: 'Red', kind: 'color', color: '#bb4444' },
  ];
  const settings = { seamAllowance, sewing: { triangles } };
  return design(shapes, reverse ? pieces.reverse() : pieces, fabrics, settings, [count * width, height]);
}

const snowballRow = (...args) => production.build(snowballState(...args));

test('a sewn Snowball on point keeps its five charms across unlinking and respects template grain when cut first', () => {
  let next = 0;
  const uid = prefix => prefix + '_' + ++next;
  const changed = (state, edit) => {
    assert.ok(edit.ok, edit.message);
    return read(JSON.parse(projectFiles.exportProjectFile(editCore.preview(state, edit))));
  };
  for (const method of ['cut', 'sew', 'sewAndTrim']) {
    const one = snowballState(4.5, 1, 0.25, method);
    const linked = changed(one, blocks.repeat(one, one.order, {
      setting: 'onPoint', across: 2, down: 2, triangleFabricId: 'corner',
    }, uid));
    const loose = changed(linked, blocks.unlinkGrid(linked, linked.layout.centre.grids[0].id, uid));
    for (const state of [linked, loose]) {
      const guide = production.build(state);
      if (method === 'cut' && state === loose) {
        // A free template takes its grain from the quilt. Rotating this
        // clipped octagon by 45° projects the two 1¼″ corners off each end.
        const [{ recipe }] = guide.fabrics[0].rows;
        assert.equal(recipe.drawing.grain.angle, 45);
        checkLength(recipe.exactW, (4.5 - 1.25) * Math.SQRT2 + 0.5, method);
        assert.equal(recipe.cutW, 5.125);
      } else checkCharmStock(guide, 5, 5, method);
      assert.equal(guide.sewnSize.status, 'verified');
    }
  }
});

test('exact Snowball bases retain the unfinished size and purchase in either order and all three methods', () => {
  for (const seam of seams) for (const offset of charmOffsets) for (const reverse of [false, true]) {
    for (const triangles of ['cut', 'sew', 'sewAndTrim']) {
      const side = 5 - 2 * seam + offset, count = 3;
      const guide = snowballRow(side, count, seam, triangles, { reverse });
      const label = JSON.stringify({ seam, offset, reverse, triangles });
      const recipe = checkCharmStock(guide, count, side + 2 * seam, label);
      if (triangles === 'cut') assert.equal(recipe.kind, 'template', label);
      else {
        assert.equal(recipe.sewn?.part, 'base', label);
        assert.equal(recipe.sewn.corners.count, 4, label);
        assert.equal(recipe.sewn.trimmed, false, label); // Trim the blank before attaching corners.
        assert.equal(guide.fabrics[1].rows[0].count, 4 * count, label);
      }
      assert.equal(guide.sewnSize.status, 'verified', label);
      checkLength(guide.sewnSize.edges.top.unfinished, count * side + 2 * seam, label);
      checkLength(guide.sewnSize.edges.left.unfinished, side + 2 * seam, label);
      assert.equal(guide.checks.some(c => c.kind === 'sizeDrift'), false, label);
    }
  }
});

test('a repeated Snowball uses the clipped base dimensions even between canvas marks', () => {
  // The side at 4.49999″ still fits a charm. Different absolute positions
  // can round the right angles above or below their actual sewing lines.
  for (const side of [4.49999, 4.504, 4.50404, 4.506]) for (const triangles of ['cut', 'sew', 'sewAndTrim']) {
    const guide = snowballRow(side, 20, 0.25, triangles, { exactCorners: true });
    checkCharmStock(guide, 20, side + 0.5, triangles);
    assert.equal(guide.sewnSize.status, 'verified');
    checkLength(guide.sewnSize.edges.top.unfinished, 20 * side + 0.5, triangles);
  }
});

test('a twenty-block Snowball row still warns for rounded bases when only the corners are exact', () => {
  for (const triangles of ['sew', 'sewAndTrim']) {
    const rounded = snowballRow(4.504, 20, 0.25, triangles, { exactBase: false, exactCorners: true });
    checkCharmStock(rounded, 20, 5, triangles);
    assert.equal(rounded.sewnSize.status, 'mismatched');
    assert.ok(rounded.checks.some(c => c.kind === 'sizeDrift' && c.level === 'warn'));
    checkLength(rounded.sewnSize.edges.top.unfinished, 90.5, triangles);
    checkLength(rounded.sewnSize.edges.top.target, 90.58, triangles);
  }
});

test('a rectangular Snowball base keeps both trim dimensions on opposite sides of a ruler mark', () => {
  for (const triangles of ['sew', 'sewAndTrim']) {
    const guide = snowballRow(4.504, 1, 0.25, triangles, { height: 4.496 });
    const { recipe } = guide.fabrics[0].rows[0];
    assert.deepEqual([recipe.cutW, recipe.cutH], [5.125, 5]);
    checkLength(recipe.trimTo[0], 5.004, triangles);
    checkLength(recipe.trimTo[1], 4.996, triangles);
    assert.equal(guide.sewnSize.status, 'verified');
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

test('a rotated circle keeps its diameter for the outside warning, backing and batting', () => {
  for (const excess of [-1 / 32, 0, 1 / 64, 0.02, 0.020001, 1 / 32]) for (const rotation of [0, 2, 12, 45, 90]) {
    const d = 52 + excess, shape = { type: 'circle', params: { d } };
    const state = design([shape], [{ x: 26, y: 26, rotation }], {}, { fabricWidth: 60 }, [52, 52]);
    const guide = production.build(state), { box, backing, batting } = guide.finishing;
    const label = JSON.stringify({ excess, rotation });
    assert.equal(guide.sewnSize.status, 'unmeasured', label);
    // The warning allows 0.01″ per side. A smaller overhang can still require
    // another panel when 4″ margins bring the canvas to exactly one bolt width.
    assert.equal(guide.checks.some(c => c.kind === 'outside'), excess / 2 > 0.01, label);
    checkLength(box.w, Math.max(52, d), label);
    checkLength(box.h, Math.max(52, d), label);
    const { panels, panelLength, yards } = backing.standard;
    assert.deepEqual([panels, panelLength, yards], excess > 0 ? [2, 60.125, 3.5] : [1, 60, 1.75], label);
    assert.deepEqual([batting.w, batting.h, batting.size.name], excess > 0 ? [60.125, 60.125, 'Twin'] : [60, 60, 'Throw'], label);
  }
});

test('only the arc between vertices adds a fifth binding strip to the rotated patch', () => {
  // Four 60″ strips minus three 2½″ joins give 232½″, exactly enough for
  // the 55⅛″ canvas plus 12″. The rotated polygon fits, the circle extends past it.
  const side = 55.125, d = side + 1 / 32;
  const circle = { type: 'circle', params: { d } };
  const polygon = { type: 'custom', points: geo.buildShape('circle', { d }) };
  for (const [shape, strips] of [[circle, 5], [polygon, 4]]) {
    const state = design([shape], [{ x: side / 2, y: side / 2, rotation: 2 }], {},
      { fabricWidth: 60, bindingFabricId: 'cloth' }, [side, side]);
    const guide = production.build(state);
    assert.equal(guide.finishing.binding.strips, strips);
    assert.equal(guide.fabrics[0].rows.find(r => r.binding).strips, strips);
    assert.equal(guide.checks.some(c => c.kind === 'outside'), shape === circle);
  }
});

test('a reflected quarter circle reaches its radius only along the axis swept by the arc', () => {
  // Place the sector centre at (2, 0). The vertical radius falls halfway
  // between two display vertices. Reflect the whole layout on either axis.
  const r = 52 + 1 / 64, turn = 1.875, a = turn * Math.PI / 180;
  const x = 2 + r * (Math.cos(a) - Math.sin(a)) / 2, y = r * (Math.cos(a) + Math.sin(a)) / 2;
  for (const scale of [1, 1000]) for (const flipX of [-1, 1]) for (const flipY of [-1, 1]) {
    const sector = { type: 'quarterCircle', params: { r: r / scale } };
    const piece = { x: flipX > 0 ? x : 60 - x, y: flipY > 0 ? y : 52 - y, rotation: turn * flipX * flipY, flipX, flipY, scale };
    const state = design([sector], [piece], {}, {}, [60, 52]), guide = production.build(state);
    const { box, batting } = guide.finishing;
    assert.equal(box.w, 60);
    // The stored centre fixes the radius even when the canvas rounds its position.
    checkLength(box.h, r, JSON.stringify(piece));
    assert.equal(batting.h, 60.125);
    assert.deepEqual(guide.checks.find(c => c.kind === 'outside')?.pieceIds, ['p0']);
  }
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

// One millionth of an inch on the entire span, even for several cuts or joins.
const stockShortfalls = [0, 0.99e-6, 1e-6, 1.01e-6, 1e-5];

test('two 20″ blanks agree with a single 40″ width check and the yardage purchased', () => {
  assert.equal(cutPlan.fitsAcross(40, 40.0000001), 1);
  for (const short of stockShortfalls) {
    const fabricWidth = 40 - short, fits = short <= 1e-6;
    const state = design([{ type: 'square', params: { size: 19.5 } }],
      [{ x: 9.75, y: 9.75 }, { shapeId: 's0', x: 29.25, y: 9.75 }], {}, { fabricWidth }, [39, 19.5]);
    const { rows: [row], amount, buy } = production.build(state).fabrics[0];
    assert.equal(fabricStock.fitsWidth(40, fabricWidth), fits);
    assert.deepEqual([row.perStrip, row.strips, amount.usedInches, buy.toBuy],
      fits ? [2, 1, 20, 0.625] : [1, 2, 40, 1.25], String(short));
  }
});

test('a 30° diamond strip pays the angled lead once and fits every slice before purchase', () => {
  const side = 10.3812, height = side / 2 + 0.5;
  // tan(30°) = 1/√3 and sin(30°) = ½.
  const span = height * (Math.sqrt(3) + 3 * 2);
  for (const short of [...stockShortfalls, span - 44]) {
    const state = design([{ type: 'angleDiamond', params: { side, angle: 30 } }],
      [5, 12, 19].map(x => ({ x, y: 11, shapeId: 's0' })), {}, { fabricWidth: span - short }, [24, 22]);
    const guide = production.build(state), { rows: [row], amount, buy } = guide.fabrics[0];
    assert.equal(guide.sewnSize.status, 'unmeasured');
    checkLength(row.recipe.lead + 3 * row.recipe.advance, span, 'three slices');
    assert.deepEqual([row.perStrip, row.strips, amount.usedInches, buy.toBuy],
      short <= 1e-6 ? [3, 1, 5.75, 0.25] : [2, 2, 11.5, 0.375], String(short));
  }
});

test('two joined strips must cover the cut after losing the seam, with tolerance applied once', () => {
  for (const short of [...stockShortfalls, 2e-5]) {
    const fabricWidth = 40 - short / 2;
    const state = design([{ type: 'rectangle', params: { w: 79, h: 4 } }],
      [{ x: 39.5, y: 2 }], {}, { fabricWidth }, [79, 4]);
    const { rows: [row], amount, buy } = production.build(state).fabrics[0];
    const { fullStrips, endPiece, pieces } = row.join;
    const joined = fullStrips * fabricWidth + (pieces - fullStrips) * endPiece - (pieces - 1) * 0.5;
    assert.ok(joined + 1e-6 >= 79.5, String(joined));
    assert.deepEqual([pieces, row.strips, amount.usedInches, buy.toBuy],
      short <= 1e-6 ? [2, 2, 9, 0.375] : [3, 3, 13.5, 0.5], String(short));
    assert.equal(cutPlan.spanCount(79.5, fabricWidth, 0.5), pieces);
    assert.equal(yardage.joinLayout(75.5, 4.5, 1, { width: fabricWidth, seam: 0.25 }, { diagonal: true }).join.pieces, pieces);
  }
});

test('the middle of a mitred strip uses the same width threshold as its ends', () => {
  // Two 20¼″ ends and a 20⅛″ middle, less two 9⅛″ diagonal joins, give 42⅜″.
  for (const short of stockShortfalls) {
    const stock = { width: 20.25 - short, seam: 0.25 };
    const { join, tooBig, strips } = yardage.joinLayout(42.375, 9.125, 1, stock, { mitred: true, diagonal: true });
    if (short > 1e-6) assert.deepEqual([join, tooBig], [null, true]);
    else assert.deepEqual([join.endPiece, join.middle, strips], [20.25, [{ count: 1, length: 20.125 }], 3]);
  }
});

test('precut packing checks the total across and down each 5″ charm in inches', () => {
  const settings = cutPlan.settings();
  for (const short of stockShortfalls) {
    const side = (5 + short) / 2;
    const recipe = { kind: 'rect', cutW: side, cutH: side, piecesPerCut: 1 };
    const rows = yardage.planFabric([{ recipe, fabricId: 'cloth', count: 4 }], settings, 'charm');
    const [{ amount }] = yardage.fabricAmounts(rows, settings);
    assert.deepEqual([rows[0].perStrip, rows[0].strips, amount.unit, amount.value],
      short <= 1e-6 ? [2, 2, 'charm', 1] : [1, 4, 'charm', 4], String(short));
  }
});

test('stock on hand, purchases and bias strips use the same inch threshold', () => {
  for (const short of stockShortfalls) {
    const fits = short <= 1e-6;
    assert.equal(yardage.yardsDown((36 - short) / 36), fits ? 1 : 0.875);
    assert.equal(yardage.yardsUp((36 + short) / 36), fits ? 1 : 1.125);
    const side = 0.25 + 6 * 2.5 * Math.SQRT2 - short;
    const rows = fits ? 6 : 5;
    checkLength(yardage.biasSquareYield(side, 2.5, 0.25),
      (rows * (side - 0.75) + 0.5) * Math.SQRT2 - 2.5, 'bias rows');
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

test('repeating one shape at different scales checks readability per piece, in either order', () => {
  const tiny = { type: 'custom', points: [[0, 0], [0.005, 0], [0.005, 0.005], [0, 0.005]] };
  const pieces = [{ x: 2.5, y: 2.5, scale: 1000 }, { x: 20, y: 2.5, scale: 0.05 }];
  for (const order of [pieces, [...pieces].reverse()]) {
    const state = design([tiny], order.map(p => ({ ...p, shapeId: 's0' })));
    let serial = 0;
    const repeat = blocks.repeat(state, state.order, { across: 2, down: 1 }, key => key + serial++);
    assert.ok(repeat.ok, repeat.message);
    const [block] = repeat.tree.blocks;
    assert.deepEqual([block.width, block.height, block.parts.length], [5, 5, 1]);
    assert.equal(repeat.tree.layout.centre.width, 10);
  }
});

test('the sewing tolerance and backing panel boundary use stored centres on either side of the same mark', () => {
  for (const size of [22, 52]) for (const excess of [0.000499, 0.000501]) {
    const pos = size / 2 + excess;
    const state = design([{ type: 'square', params: { size } }], [{ x: pos, y: pos }],
      {}, { fabricWidth: size + 8 }, [size, size]);
    const guide = production.build(state), within = excess < 0.0005;
    assert.equal(guide.sewnSize.status, within ? 'verified' : 'unmeasured');
    assert.equal(guide.finishing.backing.standard.panels, within ? 1 : 2);
    assert.equal(productionCuts.analyze(state).sewnSize.status, guide.sewnSize.status);
  }
});

test('the physical triangle controls the grain warning even when entered with four vertices', () => {
  const solid = { id: 'corners', name: 'Plain', kind: 'color', color: '#abcdef' };
  for (const top of [0, 0.0008, 2]) {
    const bottom = 4 + top;
    const wedge = top ? { type: 'trapezoid', params: { top, bottom, h: 2 } }
      : { type: 'kite', params: { w: bottom, cross: 2, h: 2 } };
    const state = design([wedge, { type: 'hst', params: { size: 2 } }], [
      { x: bottom / 2, y: 1, fill: { rotation: 45 } },
      { shapeId: 's1', x: 1, y: 1, fabricId: solid.id },
      { shapeId: 's1', x: bottom - 1, y: 1, fabricId: solid.id, flipX: -1 },
    ], [printed, solid], {}, [bottom, 2]);
    const guide = production.build(state);
    const warnings = guide.checks.filter(c => c.kind === 'edgeGrain' || c.kind === 'settingGrain');
    assert.deepEqual(warnings.flatMap(c => c.pieceIds), top === 2 ? [] : ['p0']);
  }
});
