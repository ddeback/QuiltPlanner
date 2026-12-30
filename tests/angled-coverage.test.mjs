// A 10″ Pinwheel spans 10√2 on point. A 3″ square-in-a-square repeat
// consists of a square with a 3″ diagonal and four 1½″ triangles.
import assert from 'node:assert/strict';
import test from 'node:test';
import { assemblyViews } from '../js/assembly-views.js';
import { blockLibrary } from '../js/block-library.js';
import { blocks } from '../js/blocks.js';
import { borders } from '../js/borders.js';
import { borderPattern } from '../js/border-pattern.js';
import { edgeFit } from '../js/edge-fit.js';
import { editCore } from '../js/edit-core.js';
import { geo } from '../js/geometry.js';
import { layout } from '../js/layout.js';
import { piecedBorders } from '../js/pieced-borders.js';
import { production } from '../js/production.js';
import { productionCuts } from '../js/production-cuts.js';
import { projectFiles } from '../js/project-files.js';
import { quiltChecks } from '../js/quilt-checks.js';
import { quiltEdits } from '../js/quilt-edits.js';
import { recordChecks } from '../js/record-checks.js';
import { resizeDesign } from '../js/resize-design.js';
import { targetSize } from '../js/target-size.js';
import { sampleQuiltFiles } from '../js/sample-quilt-files.js';

const samples = blockLibrary.samples(sampleQuiltFiles);
const sample = slug => blockLibrary.stateOf(samples.find(s => s.slug === slug));
const gridId = state => state.layout.centre.grids[0].id;
let sequence = 0;
const nextId = prefix => prefix + '_angle_' + ++sequence;
function apply(state, edit) {
  assert.ok(edit.ok, edit.message);
  return reopen(editCore.preview(state, edit));
}
function reopen(next) {
  const { opened, repairs } = projectFiles.readProjectFile(JSON.parse(projectFiles.exportProjectFile(next)));
  assert.ok(!recordChecks.wasRepaired(repairs));
  const view = layout.view(opened.tree, opened.shapes);
  return { ...opened, ...opened.tree, ...view, quilt: { ...opened.quilt, width: view.width, height: view.height } };
}
function repeat(slug, onPoint = false) {
  const state = sample(slug);
  const options = onPoint ? { setting: 'onPoint', triangleFabricId: state.fabrics[0].id } : {};
  return apply(state, blocks.changeBlocks(state, gridId(state), { across: 3, down: 3, ...options }, nextId));
}
const mode = (state, triangles) => ({ ...state, quilt: { ...state.quilt, sewing: { triangles } } });
const pinwheelSpan = 30 * Math.SQRT2;
const pinwheel = repeat('pinwheel', true);
const detachedGrid = apply(pinwheel, blocks.unlinkGrid(pinwheel, gridId(pinwheel), nextId));
function addDiamonds(state, width) {
  const [main, accent] = state.fabrics;
  return apply(state, piecedBorders.change(state, { style: 'diamond', width,
    fabricId: main.id, accentId: accent.id, cornerId: main.id }, nextId));
}
const diamond = addDiamonds(sample('nine-patch'), 3);
const detachedBorder = apply(diamond, borders.unlinkBorder(diamond, 0, nextId));
const methods = ['cut', 'sew', 'sewAndTrim'];

function checkEdges({ sewnSize }, side, centre = side) {
  assert.equal(sewnSize.status, 'verified');
  assert.deepEqual(sewnSize.measured, { w: side, h: side });
  for (const edge of ['top', 'right', 'bottom', 'left']) {
    assert.equal(sewnSize.edges[edge].status, 'verified');
    assert.equal(sewnSize.edges[edge].unfinished, centre + 0.5);
  }
}
function checkSettingDirections(html) {
  assert.match(html, /straight grain on the outside/);
  assert.match(html, /centre each bias edge on its block/);
  assert.match(html, /square up the centre, leaving ¼″ beyond the outer points/);
}
for (const method of methods) {
  for (const [link, project] of [['linked', pinwheel], ['detached', detachedGrid]]) {
    test(link + ' on-point Pinwheel retains pressed size and setting directions in ' + method, () => {
      const state = mode(project, method), guide = production.build(state);
      assert.equal(state.pieces.length, 13 * 8 + 8 + 4);
      checkEdges(guide, pinwheelSpan);
      const html = assemblyViews.html(state, guide);
      checkSettingDirections(html);
      assert.match(html, /Centre target · 42\.9264″ × 42\.9264″ unfinished/);
      assert.deepEqual(guide.fabrics.map(f => f.buy.toBuy), [1.5, 1]);
    });
  }
  for (const [link, project] of [['linked', diamond], ['detached', detachedBorder]]) {
    test(link + ' square-in-a-square border checks all four sides in ' + method, () => {
      const state = mode(project, method), guide = production.build(state);
      assert.equal(state.pieces.length, 9 + 16 * 5 + 4);
      checkEdges(guide, 12 + 2 * 3, project === diamond ? 12 : 18);
      assert.deepEqual(guide.fabrics.map(f => f.buy.toBuy), [0.375, 0.375]);
      if (project === diamond) {
        assert.deepEqual(guide.sewnSize.layers, [{ width: 3, endWidth: 3, outer: { width: 18, height: 18 } }]);
        assert.equal(guide.assembly.borders[0].outer.unfinishedWidth, 18.5);
        assert.match(assemblyViews.html(state, guide), /Make 16 square-in-a-square units/);
      }
    });
  }
}

test('an angled centre and a pieced border contribute separately inside unequal plain borders', () => {
  // Four repeats per side. The rounded panel label cannot set the strip lengths.
  const width = pinwheelSpan / 4, band = pinwheelSpan + 2 * width;
  const inner = addDiamonds(pinwheel, width);
  const outer = apply(inner, borders.addBorder(inner, { width: 2, endWidth: 1.5, fabricId: inner.fabrics[0].id }, nextId));
  for (const method of methods) for (const seamAllowance of [0.125, 0.25, 0.375, 0.5]) {
    const state = mode(outer, method);
    const { sewnSize } = productionCuts.analyze({ ...state, quilt: { ...state.quilt, seamAllowance } });
    assert.equal(sewnSize.status, 'verified', method + ' ' + seamAllowance);
    assert.equal(sewnSize.edges.top.unfinished, pinwheelSpan + 2 * seamAllowance);
    assert.deepEqual(sewnSize.layers.map(layer => layer.outer), [
      { width: band, height: band }, { width: band + 4, height: band + 3 },
    ]);
    assert.deepEqual(sewnSize.measured, { w: band + 4, h: band + 3 });
  }
});

test('every selectable border has cutting, assembly and a size check in both directions', () => {
  const expected = {
    sawtooth: /Join loose triangles/, geese: /Sew one wing/, checkerboard: /Sew pairs of squares/,
    keys: /Alternate colours, joining the long edges/, diamond: /Centre a loose triangle/,
  };
  assert.deepEqual(Object.keys(borderPattern.labels).sort(), Object.keys(expected).sort());
  const centre = sample('nine-patch'), [main, accent] = centre.fabrics;
  for (const [style, { name, unitName }] of Object.entries(borderPattern.labels)) {
    for (const direction of ['clockwise', 'counterclockwise']) {
      const state = apply(centre, piecedBorders.change(centre, { style, direction, width: 3,
        fabricId: main.id, accentId: accent.id, cornerId: main.id }, nextId));
      const guide = production.build(mode(state, 'cut')), html = assemblyViews.html(state, guide);
      checkEdges(guide, 18, 12);
      assert.ok(html.includes('Border 1 · ' + name) && html.includes(unitName) && html.includes(direction));
      assert.match(html, expected[style]);
    }
  }
});

function shifted(state, selected) {
  assert.ok(selected.length);
  return { ...state, pieces: state.pieces.map(p => selected.includes(p) ? { ...p, x: p.x + 1 / 64 } : p) };
}
function uncertified({ sewnSize }) {
  assert.notEqual(sewnSize.status, 'verified');
  assert.equal(sewnSize.measured, undefined);
}

test('a displaced half or a displaced whole pressed square breaks the interior seam', () => {
  for (const project of [pinwheel, detachedGrid]) {
    const half = project.pieces.find(p => p.x > 16 && p.x < 24 && p.y > 16 && p.y < 24);
    const pair = project.pieces.filter(p => p.x === half.x && p.y === half.y);
    assert.equal(pair.length, 2);
    for (const patches of [[half], pair]) for (const method of methods) {
      const state = mode(shifted(project, patches), method);
      const result = productionCuts.analyze(state);
      if (method !== 'cut') assert.equal(result.cut.sewn.units.length, 52, 'within batch reach');
      uncertified(result);
    }
  }
});

test('an unmeasured on-point grid still identifies its setting triangles', () => {
  const middle = pinwheel.pieces.find(p => p.x > 16 && p.x < 24 && p.y > 16 && p.y < 24);
  const state = mode(shifted(pinwheel, [middle]), 'sew');
  const guide = production.build(state);
  uncertified(guide);
  const html = assemblyViews.html(state, guide);
  checkSettingDirections(html);
  assert.match(html, /Centre design target/);
});

test('a rotated pair must match its pressed target in both directions', () => {
  const state = mode(pinwheel, 'sew');
  for (const dimension of ['width', 'height']) {
    const { cut, settings } = productionCuts.analyze(state);
    assert.equal(cut.sewn.units[0][dimension], 5.5);
    cut.sewn.units[0][dimension] -= 1 / 64;
    uncertified(edgeFit.analyze(state, settings, cut));
  }
});

test('a diamond trimmed too small cannot fill the side even with the right corner squares', () => {
  for (const state of [diamond, detachedBorder]) {
    const { settings, cut } = productionCuts.analyze(state);
    const squares = cut.rows.find(row => row.pieceIds.length === 16);
    const target = 3 / Math.SQRT2 + 0.5;
    assert.ok(Math.abs(squares.recipe.trimTo[0] - target) < 1e-9);
    squares.recipe = { ...squares.recipe, trimTo: [target - 1 / 64] };
    uncertified(edgeFit.analyze(state, settings, cut));
  }
});

test('a border needs its diagonal joins, continuous runs and corner placement', () => {
  for (const project of [diamond, detachedBorder]) {
    const repeat = project.pieces.filter(p => p.y < 3 && p.x > 6 && p.x < 9);
    const centre = repeat.find(p => p.x === 7.5);
    const corner = project.pieces.find(p => p.x === 1.5 && p.y === 1.5);
    assert.equal(repeat.length, 5);
    assert.ok(centre && corner);
    for (const patches of [[centre], repeat, [corner]]) for (const method of methods)
      uncertified(productionCuts.analyze(mode(shifted(project, patches), method)));
  }
});

test('a matching cut for an undersized corner still leaves a hole in the band', () => {
  const pieces = diamond.pieces.map(p => p.x === 1.5 && p.y === 1.5 ? { ...p, scale: 1 - 1 / 64 } : p);
  for (const method of methods) uncertified(productionCuts.analyze(mode({ ...diamond, pieces }, method)));
});

test('snapped wings cannot certify a 30.035″ Sawtooth Star grid with unsnapped geese', () => {
  const start = repeat('sawtooth-star');
  const star = apply(start, resizeDesign.resize(start, 30.035));
  const detached = apply(star, blocks.unlinkGrid(star, gridId(star), nextId));
  for (const project of [star, detached]) for (const method of methods) {
    const result = productionCuts.analyze(mode(project, method));
    const source = count => result.cut.rows.find(row => row.pieceIds.length === count).recipe.finished[0];
    assert.equal(source(72), 2.5);
    assert.ok(Math.abs(source(9) - 30.035 / 6) < 1e-9);
    uncertified(result);
  }
});

test('a parallelogram panel needs both the strip height and precise perpendicular spacing', () => {
  const { fabrics, quilt } = sample('nine-patch');
  const shapes = [['parallelogram', { w: 4, h: 2, slant: 2 }], ['hst', { size: 2 }]].map(([type, params]) =>
    ({ id: type, name: type, type, params, points: geo.buildShape(type, params) }));
  const tree = layout.emptyTree(34, 12);
  for (let y = 1; y < 12; y += 2) for (let i = 0; i < 10; i++) {
    const end = i === 0 || i === 9, id = nextId('patch');
    tree.order.push(id);
    tree.layout.centre.pieces.push({ id, shapeId: end ? 'hst' : 'parallelogram',
      x: end ? (i ? 33 : 1) : 4 * i - 1, y, rotation: i === 9 ? 180 : 0, flipX: 1, flipY: 1, scale: 1,
      fabricId: fabrics[Number(end)].id, fill: {} });
  }
  const state = { ...tree, ...layout.view(tree, shapes), fabrics,
    quilt: { ...quilt, width: 34, height: 12, fabricWidth: 40.5 } };
  for (const seamAllowance of [0.125, 0.25, 0.375, 0.5]) {
    state.quilt.seamAllowance = seamAllowance;
    const { cut, settings, sewnSize } = productionCuts.analyze(state);
    assert.equal(sewnSize.status, 'verified');
    assert.deepEqual(sewnSize.measured, { w: 34, h: 12 });
    const row = cut.rows.find(r => r.recipe.name === 'parallelogram');
    assert.equal(row.count, 48);
    assert.ok(Math.abs(row.recipe.spacing - (2 * Math.SQRT2 + 2 * seamAllowance)) < 1e-9);
    row.recipe = { ...row.recipe, spacing: 2.875 + 2 * seamAllowance };
    uncertified(edgeFit.analyze(state, settings, cut));
  }
});

test('a repeated drawing handle does not change sewing edges, cut stock or target choices', () => {
  const { quilt, fabrics: [fabric] } = sample('nine-patch');
  const print = { ...fabric, kind: 'image', imgW: 1, imgH: 1, widthIn: 1, directional: true,
    dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=' };
  const square = [[0, 0], [4, 0], [4, 4], [0, 4]];
  for (const points of [[...square, square[0]], [square[0], square[1], square[2], square[2], square[3]]]) {
    for (const [cloth, rotation, scale] of [[fabric, 0, 1], [print, 45, 8]]) {
      const shapes = [{ id: 'draw', name: 'Drawn', type: 'custom', points: points.map(p => p.map(x => x / scale)) }];
      const tree = layout.emptyTree(4, 4);
      tree.layout.centre.pieces.push({ id: 'p', shapeId: 'draw', x: 2, y: 2, scale, flipX: 1, flipY: 1,
        rotation: 0, fabricId: cloth.id, fill: { rotation } });
      tree.order.push('p');
      const start = { name: 'Drawn', ...tree, ...layout.view(tree, shapes), fabrics: [cloth],
        quilt: { ...quilt, width: 4, height: 4, seamAllowance: 0.25 } };
      const linked = apply(start, blocks.repeat(start, tree.order, { across: 2, down: 2 }, nextId));
      for (const state of [linked, apply(linked, blocks.unlinkGrid(linked, gridId(linked), nextId))]) {
        const guide = production.build(state);
        const [row] = guide.fabrics[0].rows;
        assert.equal(row.count, 4);
        const stock = rotation ? 6.375 : 4.5; // 4.5√2 on the bias, rounded up to the next eighth
        assert.deepEqual([row.recipe.cutW, row.recipe.cutH], [stock, stock]);
        checkEdges(guide, 8);
        uncertified(productionCuts.analyze(shifted(state, [state.pieces[0]])));
      }
      assert.equal(targetSize.find(linked, { width: 10, height: 10 }).choices.length, 5);
    }
  }
});

function circleProject(d, other, pose, rotation = 0, width = d) {
  const tree = layout.emptyTree(width, d);
  const shapes = [{ id: 'disc', name: 'Circle', type: 'circle', params: { d } }, { id: 'mate', name: 'Mate', ...other }];
  tree.order = ['disc', 'mate'];
  tree.layout.centre.pieces = tree.order.map(id => ({
    id, shapeId: id, x: d / 2, y: d / 2, rotation: 0, scale: 1, flipX: 1, flipY: 1, fill: {}, fabricId: 'cloth',
    ...(id === 'disc' ? { rotation } : pose),
  }));
  return reopen({ name: 'Medallion', ...tree, shapes, quilt: { ...recordChecks.defaultQuilt(), fabricWidth: 40 },
    fabrics: [{ id: 'cloth', name: 'Blue', kind: 'color', color: '#0000ff' }] });
}

test('a linked circle may extend exactly 0.01″ beyond the block after a turn, move or scale', () => {
  for (const [d, rotation] of [[52, 2], [32, 2.5], [40, 5]]) {
    const state = circleProject(d, { type: 'square', params: { size: 2 } }, { x: 1, y: 1 }, rotation);
    const linked = apply(state, blocks.repeat(state, state.order, { across: 1, down: 1 }, nextId));
    const move = amount => quiltEdits.moveTo(linked, ['disc'], -amount, -amount);
    const scale = amount => quiltEdits.setScale(linked, ['disc'], 1 + 2 * amount / d);
    for (const [edit, span] of [[move, d + 0.01], [scale, d + 0.02]]) {
      const refused = edit(0.016);
      assert.equal(refused.ok, false);
      assert.match(refused.message, /stay inside/);
      const accepted = apply(linked, edit(0.01));
      const { checks, finishing } = production.build(accepted);
      assert.ok(!checks.some(c => c.kind === 'outside'));
      assert.ok(Math.abs(finishing.box.w - span) < 1e-9, 'the warning tolerance never shrinks real backing');
    }
  }
});

test('a rotated duplicate circle keeps its warning and both blanks after reopening', () => {
  const copy = { type: 'circle', params: { d: 10 } };
  const state = circleProject(20, copy, { scale: 2, flipX: -1, rotation: 2 });
  const { checks, fabrics } = production.build(state);
  assert.deepEqual(checks.find(c => c.kind === 'duplicate')?.pieceIds, ['mate']);
  assert.ok(!checks.some(c => c.kind === 'overlap'));
  assert.equal(fabrics[0].warn, true);
  assert.equal(fabrics[0].amount.value, 1.375);
  const drawn = { type: 'custom', points: geo.buildShape('circle', { d: 20 }) };
  for (const project of [circleProject(20, copy, { scale: 2, x: 10.02 }), circleProject(20, drawn, {})]) {
    const kinds = production.build(project).checks.map(c => c.kind);
    assert.ok(kinds.includes('overlap') && !kinds.includes('duplicate'));
  }
});

test('the guide and placement preview agree on the true depth of contact with a turned circle', () => {
  for (const rotation of [0, 2.5, 47]) for (const depth of [-0.02, 0, 0.01, 0.0101, 1 / 32]) {
    const strip = { type: 'rectangle', params: { w: 6, h: 52 } };
    const disc = { type: 'circle', params: { d: 12 } };
    for (const [other, r] of [[strip, 3], [disc, 6]]) {
      const state = circleProject(52, other, { x: 52 + r - depth }, rotation, 65);
      const expected = depth > 0.01;
      assert.equal(production.build(state).checks.some(c => c.kind === 'overlap'), expected);
      const preview = layout.placedGeometry(state).view();
      assert.deepEqual(quiltChecks.overlapWith(preview, p => p.id === 'disc').pieceIds, expected ? ['mate'] : []);
    }
  }
});

test('a move just past the circle overlap threshold survives canvas rounding and reopening', () => {
  const strip = { type: 'rectangle', params: { w: 6, h: 52 } };
  const start = circleProject(52, strip, { x: 55 }, 2.5, 65);
  for (const depth of [0.009999, 0.01, 0.010001]) {
    const move = quiltEdits.moveTo(start, ['mate'], 52 - depth, null);
    assert.ok(move.ok, move.message);
    const moved = editCore.preview(start, move);
    for (const state of [moved, reopen(moved)]) {
      assert.equal(state.pieces[1].x, 54.99);
      assert.ok(Math.abs(state.layout.centre.pieces[1].x - (55 - depth)) < 1e-9);
      assert.equal(production.build(state).checks.some(c => c.kind === 'overlap'), depth > 0.01);
      const preview = layout.placedGeometry(state).view();
      assert.deepEqual(quiltChecks.overlapWith(preview, p => p.id === 'mate').pieceIds, depth > 0.01 ? ['disc'] : []);
    }
  }
});

test('circle overlap measures the narrowest width at a corner or along a bias strip', () => {
  const disc = { id: 'disc', type: 'circle', params: { d: 4 } };
  function overlaps(other, pose) {
    const pieces = [{ id: 'a', shapeId: 'mate', x: 100, y: 100, ...pose },
      { id: 'b', shapeId: 'disc', x: 100, y: 100, rotation: 2.5 }];
    const view = { shapes: [disc, { id: 'mate', ...other }], pieces };
    return quiltChecks.overlapWith(view, p => p.id === 'b').pieceIds.length > 0;
  }
  for (const depth of [0, 0.01, 0.010001, 1 / 32]) {
    // The nearest corner lies on the radius at 30°.
    const offset = 2 + 2 * Math.SQRT2 - depth;
    const pose = { x: 100 + offset * Math.sqrt(3) / 2, y: 100 + offset / 2, rotation: 75 };
    assert.equal(overlaps({ type: 'square', params: { size: 4 } }, pose), depth > 0.01);
    if (depth) assert.equal(overlaps({ type: 'rectangle', params: { w: 2, h: depth } }, { rotation: 45 }), depth > 0.01);
  }
  // Two thin arms reach 2″ into the circle. Their connector stays outside.
  // Over a diagonal just over 2″, the mean thickness is almost twice one arm.
  for (const thickness of [0.004, 0.008]) {
    const points = [[0, 0], [5, 0], [5, 0.08], [0, 0.08], [0, 0.08 - thickness],
      [4, 0.08 - thickness], [4, thickness], [0, thickness]];
    assert.equal(overlaps({ type: 'custom', points }, { x: 102.5 }), thickness === 0.008);
  }
});

test('contact with either side of a quarter arc is independent of the drawing chords', () => {
  const r = 52, bearing = 46.875 * Math.PI / 180;
  for (const radius of [4, 20]) for (const cutout of [false, true]) {
    const side = cutout ? 54 : r;
    const scale = radius === 4 ? 1000 : 1;
    const other = cutout ? { type: 'drunkardsPath', params: { size: side / scale, r: r / scale } }
      : { type: 'quarterCircle', params: { r: r / scale } };
    const start = circleProject(2 * radius, other, { x: side / 2, y: side / 2, scale }, 4.375, 80);
    for (const depth of [-0.02, 0, 0.01, 0.010001, 1 / 32]) {
      const distance = r + (cutout ? depth - radius : radius - depth);
      const left = distance * Math.cos(bearing) - radius, top = distance * Math.sin(bearing) - radius;
      const opened = apply(start, quiltEdits.moveTo(start, ['disc'], left, top));
      assert.equal(production.build(opened).checks.some(c => c.kind === 'overlap'), depth > 0.01);
      const preview = layout.placedGeometry(opened).view();
      assert.deepEqual(quiltChecks.overlapWith(preview, p => p.id === 'disc').pieceIds, depth > 0.01 ? ['mate'] : []);
      // Against the top edge the flat side limits the overlap.
      const edge = apply(start, quiltEdits.moveTo(start, ['disc'], (cutout ? 53 : 26) - radius, depth - 2 * radius));
      assert.equal(production.build(edge).checks.some(c => c.kind === 'overlap'), depth > 0.01);
    }
  }
});

test('a border and the guide agree about overhangs that have the same canvas mark', () => {
  const start = circleProject(52, { type: 'square', params: { size: 2 } }, { x: 1, y: 1 }, 2);
  for (const excess of [0.009999, 0.01, 0.010001]) {
    const measured = apply(start, quiltEdits.moveTo(start, ['disc'], -excess, null));
    const outside = excess > 0.01;
    const border = borders.addBorder(measured, { width: 2, fabricId: 'cloth' }, nextId);
    assert.equal(production.build(measured).checks.some(c => c.kind === 'outside'), outside);
    assert.equal(border.ok, !outside, String(excess));
    if (outside) assert.deepEqual(border.pieceIds, ['disc']);
    const framed = apply(start, borders.addBorder(start, { width: 2, fabricId: 'cloth' }, nextId));
    const inward = apply(framed, quiltEdits.moveTo(framed, ['disc'], 2 - excess, null));
    const remove = borders.removeBorder(inward, 0);
    assert.deepEqual(remove.pieceIds, outside ? ['disc'] : []);
  }
});
