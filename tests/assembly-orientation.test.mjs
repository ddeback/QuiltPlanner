// Read the same charts a quilter sees, including the cuts, physical positions
// and turns. A diagram alone can't prove that the sewing directions agree.
import assert from 'node:assert/strict';
import test from 'node:test';
import { assemblyViews } from '../js/assembly-views.js';
import { blockDraft } from '../js/block-draft.js';
import { blockLibrary } from '../js/block-library.js';
import { blocks } from '../js/blocks.js';
import { borders } from '../js/borders.js';
import { cuttingPage } from '../js/cutting-page.js';
import { draftUnits } from '../js/draft-units.js';
import { editCore } from '../js/edit-core.js';
import { featureBlock } from '../js/feature-block.js';
import { gridEdits } from '../js/grid-edits.js';
import { layout } from '../js/layout.js';
import { production } from '../js/production.js';
import { projectFiles } from '../js/project-files.js';
import { quiltEdits } from '../js/quilt-edits.js';
import { recordChecks } from '../js/record-checks.js';
import { resizeDesign } from '../js/resize-design.js';
import { sampleQuiltFiles } from '../js/sample-quilt-files.js';

const samples = blockLibrary.samples(sampleQuiltFiles);
const entry = slug => samples.find(e => e.slug === slug);
const sample = slug => blockLibrary.stateOf(entry(slug));
const grid = state => state.layout.centre.grids[0];
const file = state => JSON.parse(projectFiles.exportProjectFile(state));
const accent = { id: 'accent', name: 'Accent', color: '#6a4f99', kind: 'color' };
const birds = { id: 'birds', name: 'Birds', kind: 'image', widthIn: 1, imgW: 1, imgH: 1,
  directional: true, dataUrl: 'data:image/png;base64,AAAA' };
let seq = 0;
const uid = prefix => prefix + '_chart_' + ++seq;
function open(data) {
  const { opened, repairs } = projectFiles.readProjectFile(data);
  assert.ok(!recordChecks.wasRepaired(repairs));
  const view = layout.view(opened.tree, opened.shapes);
  return { ...opened, ...opened.tree, ...view, quilt: { ...opened.quilt, width: view.width, height: view.height } };
}
function apply(state, edit) {
  assert.ok(edit.ok, edit.message);
  return editCore.preview(state, edit);
}
const repeat = (state, across, down = 1) => apply(state, blocks.changeBlocks(state, grid(state).id, { across, down }, uid));
const save = state => blockLibrary.fromSelection(state, state.order, 'Feature');
function frame(state, across) {
  const base = repeat(sample('nine-patch'), across, 2);
  return apply(base, featureBlock.change(base, {
    index: 0, across, down: 2, inset: 1, frameFabricId: base.fabrics[0].id, entry: save(state),
  }, uid));
}
function render(state, guide = production.build(state)) {
  const html = assemblyViews.html(state, guide);
  const charts = [...html.matchAll(/<section class="as-(?:unit-plan|compound)">([\s\S]*?)<\/section>/g)].map(m => m[1]);
  const refs = new Map();
  for (const fabric of guide.fabrics) fabric.rows.forEach((row, i) => {
    for (const id of row.pieceIds) refs.set(id, fabric.letter + (i + 1));
  });
  return { charts, refs, html };
}

const packetViews = (state, guide) => [false, true].map(print => cuttingPage.guideHtml(guide, state, () => '', { print }));

function onPoint(across, down = 2, size = 4.5) {
  const block = sample('nine-patch');
  const data = file(size === block.quilt.width ? block : apply(block, resizeDesign.resize(block, size)));
  data.fabrics.push(birds);
  const state = open(data);
  return apply(state, blocks.changeBlocks(state, grid(state).id, {
    across, down, setting: 'onPoint', triangleFabricId: state.fabrics[0].id,
  }, uid));
}

// In the directional template, the fabric axes are fixed. Only the long
// edge of a side triangle faces out. Both short edges of a corner face out.
function outsideEdges({ outline, grain }, side) {
  assert.equal(grain.angle, 0);
  const edges = outline.map(([x, y], i) => {
    const [u, v] = outline[(i + 1) % outline.length];
    const components = [Math.abs(u - x), Math.abs(v - y)];
    return { length: Math.hypot(...components), components, bias: Math.min(...components) > 1e-8 };
  }).sort((a, b) => b.length - a.length);
  assert.equal(edges.length, 3);
  return side ? edges.slice(0, 1) : edges.slice(1);
}

function grainWarnings(page) {
  const checks = page.match(/<section class="cg-checks">([\s\S]*?)<\/section>/)?.[1] || '';
  assert.match(checks, /CHECK BEFORE YOU CUT/);
  return [...checks.matchAll(/<li class="cg-check warn">([\s\S]*?)<\/li>/g)].map(m => m[1]).join(' ');
}

test('setting triangles keep the chosen print and flag only exterior edges cut on the bias', async t => {
  const base = onPoint(2), slots = Object.entries(grid(base).triangles.own);
  assert.equal(slots.length, 8);
  for (const [slot, { id }] of slots) {
    const placed = apply(base, quiltEdits.assignFabric(base, [id], birds.id));
    const [kind, position] = slot.split(':');
    for (const angle of [0, 45, 90, 135]) await t.test(slot + ' at ' + angle + '°', () => {
      const state = open(file(apply(placed, quiltEdits.setFill(placed, [id], { rotation: angle }))));
      const guide = production.build(state);
      const fabric = guide.fabrics.find(f => f.fabricId === birds.id);
      const [{ recipe }] = fabric.rows;
      assert.deepEqual(fabric.rows[0].pieceIds, [id]);
      assert.equal(fabric.letter, 'C');
      assert.equal(guide.sewnSize.status, 'verified');
      const conflict = angle % 90 !== 0;
      for (const edge of outsideEdges(recipe.drawing, kind === 'side')) {
        assert.equal(edge.bias, conflict);
        const length = kind === 'side' ? 4.5 * Math.SQRT2 : 4.5 / Math.SQRT2;
        assert.ok(Math.abs(edge.length - length) < 1e-8);
      }
      if (slot === 'side:top:0' && angle <= 45)
        assert.deepEqual([recipe.cutW, recipe.cutH], conflict ? [5.375, 5.375] : [7.625, 3.875]);
      const pages = packetViews(state, guide);
      assert.equal(grid(file(state)).triangles.own[slot].fill?.rotation ?? 0, angle);
      const warnings = guide.checks.filter(c => c.kind === 'settingGrain');
      assert.deepEqual(warnings.map(c => [c.level, c.pieceIds, c.fabricIds]), conflict ? [['warn', [id], [birds.id]]] : []);
      assert.equal(fabric.warn, conflict);
      for (const page of pages) {
        const warning = grainWarnings(page);
        if (!conflict) {
          assert.equal(warning, '');
          assert.match(page, /straight grain on the outside/);
          continue;
        }
        assert.doesNotMatch(page, /keep the straight grain on the outside/i);
        assert.match(warning, /\bC1\b/);
        assert.match(warning, new RegExp('\\b' + position.replace(/[A-Z]/g, '[ -]$&') + '\\b', 'i'));
        assert.match(warning, /bias/i);
        assert.match(warning, /Print angle/i);
      }
    });
  }
});

test('a detached setting triangle still warns from its physical outside edge after reopening', () => {
  for (const slot of ['side:top:0', 'corner:bottomLeft']) {
    const base = onPoint(2), { id } = grid(base).triangles.own[slot];
    const placed = apply(base, quiltEdits.assignFabric(base, [id], birds.id));
    for (const rotation of [45, 90]) {
      const turned = apply(placed, quiltEdits.setFill(placed, [id], { rotation }));
      const state = open(file(apply(turned, blocks.unlinkGrid(turned, grid(turned).id, uid))));
      const guide = production.build(state);
      assert.equal(guide.sewnSize.status, 'verified');
      const warnings = guide.checks.filter(c => c.kind === 'settingGrain');
      assert.deepEqual(warnings.flatMap(c => c.pieceIds), rotation === 45 ? [id] : []);
      for (const page of packetViews(state, guide)) {
        assert.equal(page.includes('keep the straight grain on the outside'), rotation === 90);
        assert.equal(grainWarnings(page).includes('C1'), rotation === 45);
      }
    }
  }
});

test('saving and repeating a detached on-point centre flags only the outside setting cuts', () => {
  const base = onPoint(2), { id } = grid(base).triangles.own['side:top:0'];
  const placed = apply(base, quiltEdits.assignFabric(base, [id], birds.id));
  const turned = apply(placed, quiltEdits.setFill(placed, [id], { rotation: 45 }));
  const loose = open(file(apply(turned, blocks.unlinkGrid(turned, grid(turned).id, uid))));
  const saved = open(file(blockLibrary.stateOf(save(loose))));
  for (const state of [saved, open(file(repeat(saved, 2, 2)))]) {
    const guide = production.build(state), { refs } = render(state, guide);
    const outside = state.pieces.filter(p => state.fabrics.find(f => f.id === p.fabricId)?.directional && p.y < 2);
    assert.equal(outside.length, grid(state).across);
    const warnings = guide.checks.filter(c => c.kind === 'settingGrain');
    assert.deepEqual(warnings.flatMap(c => c.pieceIds).sort(), outside.map(p => p.id).sort());
    for (const page of packetViews(state, guide)) {
      assert.doesNotMatch(page, /keep the straight grain on the outside/i);
      assert.ok(grainWarnings(page).includes(refs.get(outside[0].id)));
    }
  }
});

test('one fabric can have two conflicting setting cuts beside a straight-grain cut', () => {
  const base = onPoint(3);
  const ids = ['side:top:0', 'side:top:1', 'corner:bottomLeft'].map(slot => grid(base).triangles.own[slot].id);
  let state = apply(base, quiltEdits.assignFabric(base, ids, birds.id));
  state = apply(state, quiltEdits.setFill(state, [ids[1]], { rotation: 30 }));
  state = open(file(apply(state, quiltEdits.setFill(state, [ids[2]], { rotation: 45 }))));
  const guide = production.build(state), { refs } = render(state, guide);
  const warnings = guide.checks.filter(c => c.kind === 'settingGrain');
  assert.deepEqual(warnings.flatMap(c => c.pieceIds).sort(), ids.slice(1).sort());
  for (const page of packetViews(state, guide)) {
    const warning = grainWarnings(page);
    assert.deepEqual(new Set(warning.match(/\bC\d+\b/g)), new Set(ids.slice(1).map(id => refs.get(id))));
    assert.match(warning, /bottom[ -]left/i);
    assert.match(warning, /top\b[^.]*\b2\b/i);
  }
});

function printedPatch(base, id, rotation) {
  const placed = apply(base, quiltEdits.assignFabric(base, [id], birds.id));
  return apply(placed, quiltEdits.setFill(placed, [id], { rotation }));
}

const unlink = state => open(file(apply(state, blocks.unlinkGrid(state, grid(state).id, uid))));
const mirrorCell = (state, index) => apply(state, quiltEdits.flip(state, Object.values(grid(state).cells[index].ids), 'h'));

// Only the printed triangles in the top row reach the perimeter. Mirroring
// the second corner against the first leaves one exposed leg on each.
function checkCorners(state, leg, rotation, locations, guide = production.build(state)) {
  const { refs } = render(state, guide);
  assert.equal(guide.sewnSize.status, 'verified');
  const { rows } = guide.fabrics.find(f => f.fabricId === birds.id);
  const patches = state.pieces.filter(p => p.fabricId === birds.id);
  const top = patches.filter(p => Math.abs(p.y - leg / 2) < 0.0001).sort((a, b) => a.x - b.x);
  assert.equal(top.length, locations.length);
  const bias = rotation === 45;
  for (const patch of patches) {
    assert.equal(patch.fill.rotation, rotation);
    const { recipe } = rows.find(row => row.pieceIds.includes(patch.id));
    for (const edge of outsideEdges(recipe.drawing, false)) {
      assert.ok(Math.abs(edge.length - leg) < 1e-8);
      assert.equal(edge.bias, bias);
      if (bias) for (const d of edge.components) assert.ok(Math.abs(d - leg / Math.SQRT2) < 1e-8);
    }
  }
  const warnings = guide.checks.filter(c => c.kind === 'settingGrain');
  assert.deepEqual(warnings.flatMap(c => c.pieceIds).sort(), bias ? top.map(p => p.id).sort() : []);
  for (const page of packetViews(state, guide)) {
    const warning = grainWarnings(page);
    assert.equal(page.includes('keep the straight grain on the outside'), !bias);
    if (!bias) {
      assert.doesNotMatch(warning, /setting triangles/i);
      continue;
    }
    assert.match(warning, /bias/i);
    assert.match(page, /flagged print angles/i);
    for (const [i, [ref, location]] of locations.entries()) {
      assert.equal(refs.get(top[i].id), ref);
      assert.match(warning, new RegExp('\\b' + ref + ' · ' + location.source, 'i'));
    }
  }
}

for (const rotation of [45, 90]) {
  test('Irish Chain keeps both top-edge cuts after resizing and mirroring at ' + rotation + '°', () => {
    const data = structuredClone(sampleQuiltFiles.files['irish-chain-on-point']);
    data.fabrics.push(birds);
    const source = printedPatch(open(data), 'piece-0239', rotation);
    const small = apply(source, resizeDesign.resize(source, 18));
    const pair = apply(small, blocks.repeat(small, small.order, { across: 2, down: 1 }, uid));
    // The legs run 15″–18″ and 18″–21″. Identify each cut by the midpoint of its exposed leg.
    checkCorners(open(file(mirrorCell(pair, 1))), 3, rotation, [
      ['C2', /top edge, 16½″ from the left/], ['C1', /top edge, 19½″ from the left/],
    ]);
  });

  test('saved Nine Patch names each exposed corner and skips the interior copies at ' + rotation + '°', async t => {
    const base = onPoint(1, 1), { id } = grid(base).triangles.own['corner:topRight'];
    const loose = unlink(printedPatch(base, id, rotation));
    const saved = open(file(blockLibrary.stateOf(save(loose))));
    const leg = 4.5 / Math.SQRT2;
    await t.test('one shared cut with a single exposed leg at one location and two at the other', () => {
      checkCorners(open(file(repeat(saved, 2))), leg, rotation, [
        ['C1', /top edge, 4\.773″ from the left/], ['C1', /(?:top right|right top)/],
      ]);
    });
    await t.test('two mirrored cuts with a single leg each', () => {
      const repeated = mirrorCell(mirrorCell(repeat(saved, 2, 2), 1), 3);
      const state = open(file(repeated));
      assert.equal(state.pieces.filter(p => p.fabricId === birds.id).length, 4);
      checkCorners(state, leg, rotation, [
        ['C2', /top edge, 4\.773″ from the left/], ['C1', /top edge, 7\.955″ from the left/],
      ]);
    });
  });
}

// The left quarter of this hourglass is an equivalent 4″ half-square
// turned 135°. On point, it can pair with the upper-left setting triangle.
function mixedHourglass() {
  const w = 4 * Math.SQRT2, tree = layout.emptyTree(w, w);
  const parts = [['half', 0, w / 2, 135], ['quarter', w / 2, w / 4, 0],
    ['quarter', 3 * w / 4, w / 2, 90], ['quarter', w / 2, 3 * w / 4, 180]];
  tree.layout.centre.pieces = parts.map(([shapeId, x, y, rotation], i) => ({
    id: 'p' + i, shapeId, x, y, rotation, flipX: 1, flipY: 1, scale: 1, fill: {}, fabricId: accent.id,
  }));
  tree.order = tree.layout.centre.pieces.map(p => p.id);
  const shapes = [{ id: 'half', type: 'hst', name: 'Half square', params: { size: 4 } },
    { id: 'quarter', type: 'qst', name: 'Quarter square', params: { size: w } }];
  const state = open({ ...tree, app: 'quilt-designer', version: 3, name: 'Hourglass', locked: false,
    quilt: recordChecks.defaultQuilt(), fabrics: [birds, accent], shapes });
  return apply(state, blocks.repeat(state, state.order, {
    across: 1, down: 1, setting: 'onPoint', triangleFabricId: accent.id,
  }, uid));
}

test('a setting triangle paired with an hourglass half still owns both outside legs', async t => {
  const base = mixedHourglass(), { id } = grid(base).triangles.own['corner:topLeft'];
  for (const rotation of [45, 90]) {
    const linked = open(file(printedPatch(base, id, rotation)));
    for (const [phase, state] of [['linked', linked], ['unlinked and reopened', unlink(linked)]]) {
      await t.test(phase + ' at ' + rotation + '°', () => {
        const guide = production.build(state), [{ recipe, pieceIds }] = guide.fabrics[0].rows;
        assert.deepEqual(guide.sewnSize.measured, { w: 8, h: 8 });
        assert.deepEqual(pieceIds, [id]);
        if (rotation === 45) assert.deepEqual([recipe.cutW, recipe.cutH], [3.5, 6.875]);
        checkCorners(state, 4, rotation, [['A1', /(?:top left|left top)/]], guide);
      });
    }
  }
});

test('an ordinary Pinwheel half on the perimeter is not a setting triangle', () => {
  const data = file(sample('pinwheel'));
  data.fabrics.push(birds);
  const linked = printedPatch(open(data), data.order[0], 45);
  for (const state of [linked, unlink(linked)]) {
    const guide = production.build(state);
    assert.equal(guide.sewnSize.status, 'verified');
    assert.ok(!guide.checks.some(c => c.kind === 'settingGrain'));
    for (const page of packetViews(state, guide)) assert.doesNotMatch(page, /setting triangles/i);
  }
});

function printedSide(size, rotation) {
  const base = onPoint(2, 1, size), { id } = grid(base).triangles.own['side:top:0'];
  return open(file(printedPatch(base, id, rotation)));
}

for (const rotation of [37, 323]) {
  test('manual C1 directions preserve a ' + rotation + '° print with the fabric upright', () => {
    const state = printedSide(12, rotation), guide = production.build(state);
    const fabric = guide.fabrics.find(f => f.fabricId === birds.id), [{ recipe }] = fabric.rows;
    assert.equal(fabric.letter, 'C');
    assert.equal(guide.templateWhys.get(recipe.key), 'tooBig');
    assert.equal(cuttingPage.templatesHtml(guide, state), '');
    assert.deepEqual([recipe.cutW, recipe.cutH], [14.625, 12.75]);
    // The unturned 12√2″ sewing line alone exceeds the width of the blank.
    // With the print up, the two directions slope oppositely in paper coordinates.
    const radians = -rotation * Math.PI / 180;
    const dx = 12 * Math.SQRT2 * Math.cos(radians), dy = 12 * Math.SQRT2 * Math.sin(radians);
    for (const page of packetViews(state, guide)) {
      assert.match(page, /class="cg-ref">C1<\/b>/);
      const items = [...page.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)].map(m => m[1].replace(/<[^>]*>/g, ' '));
      const instruction = items.find(line => /\bC1\b/.test(line) && /mark each point/.test(line));
      assert.ok(instruction, 'C1 needs oriented sewing coordinates');
      const points = [...instruction.matchAll(/\(([\d.]+)″, ([\d.]+)″\)/g)].map(([, x, y]) => [+x, +y]);
      assert.match(instruction, /print upright/i);
      assert.equal(points.length, 3);
      const [[x, y], [u, v], [a, b]] = points;
      assert.ok(Math.hypot(u - x - dx, v - y - dy) < 0.00015);
      assert.ok(Math.hypot(a - x - (dx - dy) / 2, b - y - (dx + dy) / 2) < 0.00015);
    }
  });
}

test('a small 37° side triangle still has a full-size template and print arrow', () => {
  const state = printedSide(3, 37), guide = production.build(state);
  const pattern = cuttingPage.templatesHtml(guide, state);
  assert.match(pattern, /class="tpl-sew"/);
  assert.match(pattern, /class="tpl-grain"/);
  assert.match(pattern, /Directional print: arrow points up/);
  for (const page of packetViews(state, guide)) assert.doesNotMatch(page, /too big for one page|mark each point/);
});

function sashed(across, cornerstones, seamAllowance, methods) {
  let state = repeat(sample('nine-patch'), across, 3);
  const [sash, border] = state.fabrics;
  state = apply(state, borders.addSashing(state, {
    cols: across, rows: 3, width: 2, cornerstones, fabricId: sash.id, cornerFabricId: cornerstones ? sash.id : null,
  }, uid));
  for (const mitred of methods)
    state = apply(state, borders.addBorder(state, { width: 3, mitred, fabricId: border.id }, uid));
  const data = file(state);
  Object.assign(data.quilt, { seamAllowance, fabricWidth: 40 });
  return open(data);
}

function purchaseLegends(state, guide) {
  return packetViews(state, guide).map(page => {
    const legends = [...page.matchAll(/<p class="cg-legend">([\s\S]*?)<\/p>/g)].map(m => m[1]);
    assert.ok(legends.length);
    return legends.join(' ');
  });
}

test('joined sashing does not change the corner method in the buying notes', async t => {
  for (const cornerstones of [false, true]) for (const across of [3, 4]) {
    for (const mitred of [false, true]) for (const seam of [0.125, 0.25, 0.375, 0.5]) {
      const label = [across + ' across', cornerstones ? 'cornerstones' : 'continuous', mitred ? 'mitred' : 'butted', seam].join(' · ');
      await t.test(label, () => {
        const state = sashed(across, cornerstones, seam, [mitred]), guide = production.build(state);
        const [sash, border] = guide.fabrics;
        const joined = fabric => fabric.rows.filter(r => r.join).map(({ recipe: r }) => [r.cutW, r.cutH]);
        const width = 12 * across + 2 * (across - 1);
        assert.deepEqual(joined(sash), cornerstones ? [] : [[width + 2 * seam, 2 + 2 * seam]]);
        // A mitre needs the outer length plus 3″. Butted sides stop at
        // the centre height (40″) and both ends span the attached sides.
        const lengths = mitred ? [width + 6 + 3, 46 + 3] : [width + 6 + 2 * seam, 40 + 2 * seam];
        assert.deepEqual(joined(border), [...new Set(lengths)].map(length => [length, 3 + 2 * seam]));
        assert.deepEqual(guide.sewnSize.measured, { w: width + 6, h: 46 });
        for (const legend of purchaseLegends(state, guide)) {
          if (mitred) assert.doesNotMatch(legend, /butted corners|to mitre the corners instead/i);
          else assert.match(legend, /butted corners/i);
        }
      });
    }
  }
});

test('joined sashing without a border has no corner advice', () => {
  const state = sashed(4, false, 0.25, []), guide = production.build(state);
  assert.ok(guide.fabrics[0].rows[0].join);
  for (const legend of purchaseLegends(state, guide)) assert.doesNotMatch(legend, /butted|mitre/i);
});

test('the buying note names only the butted layer and its cuts when both borders use one fabric', () => {
  for (const methods of [[true, false], [false, true]]) {
    const state = sashed(4, false, 0.25, methods), guide = production.build(state);
    const { refs } = render(state, guide), index = methods.indexOf(false);
    const layer = state.layout.borders[index];
    const cuts = new Set(Object.values(layer.own).map(({ id }) => refs.get(id)));
    assert.equal(cuts.size, 2);
    for (const legend of purchaseLegends(state, guide)) {
      assert.doesNotMatch(legend, /If a joined strip is a border/i);
      const note = legend.split('.').find(line => /butted corners/i.test(line));
      assert.ok(note, legend);
      assert.deepEqual(note.match(/Border \d+/g), ['Border ' + (index + 1)]);
      assert.deepEqual(new Set(note.match(/\b[A-Z]\d+\b/g)), cuts);
    }
  }
});

test('a left-to-right flip of a 90° Card Trick puts C1 on the left of the framed block', () => {
  const start = sample('card-trick');
  const feature = frame(apply(start, quiltEdits.rotate(start, start.order, 90)), 3);
  const state = open(file(apply(feature, quiltEdits.flip(feature, feature.order, 'h'))));
  const { charts, refs, html } = render(state), [chart] = charts;
  const { ids } = grid(state).cells[0];
  assert.equal(charts.length, 1);
  assert.match(chart, /Hourglass · C1 at top, .*D1 at bottom/);
  assert.match(chart, /Mirror this chart from top to bottom.*Turn the inner block 90° clockwise/s);
  assert.match(html, /Section A · Feature \(mirror left to right\)/);
  for (const [part, ref, x] of [['p21', 'C1', 16.1667], ['p23', 'D1', 19.8333]]) {
    const patch = state.pieces.find(p => p.id === ids[part]);
    assert.deepEqual([refs.get(patch.id), patch.x, patch.y], [ref, x, 12]);
  }
});

// Work in offsets from the centre with the y axis pointing down the page.
function turn(x, y, degrees) {
  for (let i = 0; i < degrees; i += 90) [x, y] = [-y, x];
  return [x, y];
}
function checkPosition(chart, label, [x, y], actual, cx, cy) {
  const mirror = chart.match(/Mirror this chart from (left to right|top to bottom)/)?.[1];
  if (mirror === 'left to right') x = -x;
  if (mirror === 'top to bottom') y = -y;
  const inner = Number(chart.match(/Turn the inner block (\d+)° clockwise/)?.[1] || 0);
  const outer = Number(label.match(/turn (\d+)° clockwise/)?.[1] || 0);
  const [dx, dy] = turn(x, y, inner + outer);
  assert.ok(Math.abs(actual.x - cx - dx) < 0.0001 && Math.abs(actual.y - cy - dy) < 0.0001,
    actual.id + ' in ' + label + ' should land at ' + actual.x + ', ' + actual.y);
}
const copies = [
  [{ rotation: 0, flipX: 1, flipY: 1 }, 'upright'],
  [{ rotation: 90, flipX: -1, flipY: 1 }, 'mirror left to right, then turn 90° clockwise'],
  [{ rotation: 180, flipX: 1, flipY: -1 }, 'mirror top to bottom, then turn 180° clockwise'],
  [{ rotation: 270, flipX: 1, flipY: 1 }, 'turn 270° clockwise'],
];
function chartFor(charts, label) {
  const matches = charts.filter(c => c.match(/copies marked ([^.·]+)/)?.[1].trim().split(' or ').includes(label));
  assert.equal(matches.length, 1, label);
  return matches[0];
}

function focal(rotation) {
  const cells = [{ type: 'square', primary: birds.id, rotation }];
  return blockLibrary.stateOf(blockDraft.entry({ name: 'Focal', size: 12, across: 1, cells, fabrics: [birds] }));
}

test('single-patch rows and framed features give the final print angle and physical cut without a picture', () => {
  for (const angle of [0, 90, 180, 270]) {
    const block = focal(angle);
    for (const [start, framed] of [[repeat(block, 2, 2), false], [frame(block, 2), true]]) {
      const state = open(file(start)), guide = production.build(state);
      const { charts, refs, html } = render(state, guide);
      assert.equal(guide.sewnSize.status, 'verified');
      assert.equal(charts.length, 0, 'a single patch has no internal seams');
      const fabric = state.fabrics.find(f => f.directional);
      const patch = state.pieces.find(p => p.fabricId === fabric.id);
      const detail = refs.get(patch.id) + ' · print ' + angle + '° clockwise from upright in the completed quilt';
      assert.ok(assemblyViews.html(state).includes(detail));
      assert.doesNotMatch(html, /<image [^>]*href=/);
      if (framed) {
        assert.match(html, /inner patch at 22½″ × 22½″ unfinished/);
        assert.ok(html.split('frame strips')[0].includes(detail));
      } else {
        assert.equal(html.split('2 × Focal (' + detail + ')').length - 1, 2);
      }
      for (const print of [true, false]) {
        const page = cuttingPage.guideHtml(guide, state, () => '', { print });
        assert.ok(page.includes(html));
      }
    }
  }
});

test('a turned print on a saved one-patch frame uses the copy mirror and turn exactly once', () => {
  const block = focal(90);
  const tilted = apply(block, quiltEdits.setFill(block, block.order, { rotation: 30 }));
  const data = file(repeat(blockLibrary.stateOf(save(frame(tilted, 2))), copies.length));
  copies.forEach(([pose], i) => { grid(data).cells[i].copy = pose; });
  const state = open(data), { refs, html } = render(state);
  const core = state.blocks[0].construction.core.partIds[0];
  const patch = html.split('frame strips')[0];
  // A single mirror reverses the patch's 90° turn, leaving its 30° print offset intact.
  for (const [i, angle] of [120, 30, 120, 30].entries()) {
    const label = copies[i][1];
    const ref = refs.get(grid(state).cells[i].ids[core]);
    const line = chartFor(patch.split('<br>'), label);
    assert.ok(line.includes(ref + ' · print ' + angle + '° clockwise from upright'), label);
    if (i) assert.ok(html.includes('Feature (' + label + ')'));
  }
});

test('framed compound and draft copies group by chart mirror and agree with all four final turns', () => {
  for (const slug of ['card-trick', 'nine-patch']) {
    const source = sample(slug);
    const repeated = repeat(blockLibrary.stateOf(save(frame(source, 2))), copies.length);
    for (const rotation of [0, 90, 180, 270]) for (const flipX of [1, -1]) {
      // Supply each legal saved core pose, including the 180° turn that the
      // editor usually leaves on the placement. Keep the frame strips fixed.
      const data = file(repeated), [block] = data.blocks, { core } = block.construction;
      Object.assign(core, { rotation, flipX });
      for (const part of block.parts.filter(p => core.partIds.includes(p.id))) {
        const [x, y] = turn((part.x - 12) * flipX, part.y - 12, rotation);
        Object.assign(part, { x: 12 + x, y: 12 + y, flipX, rotation: (360 + flipX * part.rotation + rotation) % 360 });
      }
      copies.forEach(([pose], i) => { grid(data).cells[i].copy = pose; });
      const state = open(data), { charts, refs, html } = render(state);
      assert.equal(charts.length, 3);
      for (const [i, { ids }] of grid(state).cells.entries()) {
        const label = copies[i][1], chart = chartFor(charts, label);
        if (i) assert.ok(html.includes('Feature (' + label + ')'));
        const compound = slug === 'card-trick';
        const patch = state.pieces.find(p => p.id === ids[compound ? 'p21' : 'p1']);
        if (compound) assert.ok(chart.includes('Hourglass · ' + refs.get(patch.id) + ' at top'));
        else assert.ok(chart.includes('aria-label="' + refs.get(patch.id) + ' · '));
        const side = 22 / 3;
        checkPosition(chart, label, compound ? [0, -side / 4] : [-side, -side], patch, i * 24 + 12, 12);
      }
    }
  }
});

function patchCentre(path, row) {
  const vertices = path.slice(1, -1).split('L').map(p => p.split(' ').map(Number));
  // A 48-point chart cell represents one 4-inch unit. Patch coordinates in
  // the project denote the centre of the bounds, including for triangles.
  const centre = k => {
    const values = vertices.map(p => p[k]);
    return (Math.max(...values) + Math.min(...values)) / 24;
  };
  return [centre(0) - 6, centre(1) + row * 4 - 6];
}

test('every Ohio Star quarter keeps its actual cut and chart position in both linked copies', () => {
  const data = file(repeat(sample('ohio-star'), 2));
  data.fabrics.push(accent);
  grid(data).cells[1].copy = copies[1][0];
  data.blocks[0].parts.reverse();
  const start = open(data);
  const units = start.blocks[0].construction.units;
  const quarters = units.filter(u => u.type === 'qst').flatMap(u => u.partIds);
  assert.equal(quarters.length, 16);
  for (const part of quarters) {
    const id = grid(start).cells[0].ids[part];
    const state = open(file(apply(start, quiltEdits.assignFabric(start, [id], accent.id))));
    assert.equal(draftUnits.read(state.blocks[0], state.shapes), null);
    for (const triangles of ['cut', 'sew', 'sewAndTrim']) {
      state.quilt.sewing = { triangles };
      const guide = production.build(state), { charts, refs } = render(state, guide);
      assert.equal(guide.sewnSize.status, 'verified');
      assert.deepEqual(guide.sewing.groups.map(g => [g.set, g.needed]), triangles === 'cut' ? [] :
        [['hourglasses', 6], ['threeFabricHourglasses', 2]]);
      assert.equal(charts.length, 2);
      for (const [i, { ids }] of grid(state).cells.entries()) {
        const label = copies[i][1], chart = chartFor(charts, label);
        const legend = new Map([...chart.matchAll(/(\d+) = ([A-Z]\d+)/g)].map(([, n, ref]) => [n, ref]));
        const rows = [...chart.matchAll(/<svg class="as-unit-strip"[^>]*>([\s\S]*?)<\/svg>/g)];
        assert.equal(rows.length, 3);
        for (const [r, [, row]] of rows.entries()) {
          const patches = [...row.matchAll(/<path fill="([^"]+)" d="([^"]+)"\/>\s*<text [^>]+>(\d+)<\/text>/g)];
          const order = units.slice(r * 3, r * 3 + 3).flatMap(u => u.partIds);
          assert.equal(patches.length, order.length);
          for (const [p, [, color, path, symbol]] of patches.entries()) {
            const piece = state.pieces.find(s => s.id === ids[order[p]]);
            assert.equal(legend.get(symbol), refs.get(piece.id));
            assert.equal(color, state.fabrics.find(f => f.id === piece.fabricId).color);
            checkPosition(chart, label, patchCentre(path, r), piece, i * 12 + 6, 6);
          }
        }
      }
    }
  }
});

test('one Ohio Star switches to individual cut labels when all four hourglasses need three fabrics', () => {
  const data = file(sample('ohio-star'));
  data.fabrics.push(accent);
  const start = open(data), { ids } = grid(start).cells[0];
  assert.match(render(start).charts[0], /A at top and bottom, B on both sides/);
  const quarters = [ids.p6, ids.p7, ids.p8, ids.p9];
  const state = open(file(apply(start, quiltEdits.assignFabric(start, quarters, accent.id))));
  state.quilt.sewing = { triangles: 'sew' };
  const guide = production.build(state), { charts, refs } = render(state, guide);
  assert.deepEqual(guide.sewing.groups.map(g => [g.set, g.needed]), [['threeFabricHourglasses', 4]]);
  assert.equal(charts.length, 1);
  assert.match(charts[0], /Sew first.*hourglasses two at a time/);
  const ref = part => refs.get(ids[part]);
  assert.ok(charts[0].includes(ref('p6') + ' at top, ' + ref('p18') + ' at right, ' +
    ref('p10') + ' at bottom, ' + ref('p14') + ' at left'));
});

test('oversized stock leaves the placement chart with a warning only on the affected block', () => {
  const base = repeat(sample('nine-patch'), 2);
  const mixed = apply(base, gridEdits.checkerboard(base, grid(base).id, entry('ohio-star'), entry('nine-patch'), uid));
  // Each 57-inch block has 19-inch units. The 19½-inch squares fit but
  // the Ohio Star's 20¼-inch parent squares for loose triangles do not.
  const state = apply(mixed, resizeDesign.resize(mixed, 114));
  state.quilt.fabricWidth = 20;
  const { charts } = render(state);
  assert.equal(charts.length, 2);
  const star = charts.find(chart => chart.includes('Ohio Star'));
  assert.doesNotMatch(charts.find(chart => chart.includes('Nine Patch')), /oversized/);
  assert.match(star, /class="as-note">Use this chart for placement only/);
  assert.equal((star.match(/as-unit-strip/g) || []).length, 3);
  assert.match(star, /57½″ × 19½″ unfinished/);
  assert.doesNotMatch(star, /sew the rows/);
});

test('unresolved draft geometry or missing cuts give an explicit warning instead of a partial chart', () => {
  for (const damage of ['geometry', 'cut']) {
    const state = open(file(sample('ohio-star'))), guide = production.build(state);
    if (damage === 'geometry') state.blocks[0].construction.units[1].partIds.reverse();
    else guide.fabrics[0].rows[0].pieceIds = [];
    const { charts, html } = render(state, guide);
    assert.equal(charts.length, 0);
    assert.match(html, /<p class="as-note">[^<]*Ohio Star/);
  }
});
