// Read the same charts a quilter sees, including the cuts, physical positions
// and turns. A diagram alone can't prove that the sewing directions agree.
import assert from 'node:assert/strict';
import test from 'node:test';
import { assemblyViews } from '../js/assembly-views.js';
import { blockDraft } from '../js/block-draft.js';
import { blockLibrary } from '../js/block-library.js';
import { blockMath } from '../js/block-math.js';
import { orientation } from '../js/orientation.js';
import { blocks } from '../js/blocks.js';
import { borders } from '../js/borders.js';
import { cutAllocation } from '../js/cut-allocation.js';
import { cutPlan } from '../js/cut-plan.js';
import { cuttingPage } from '../js/cutting-page.js';
import { draftUnits } from '../js/draft-units.js';
import { editCore } from '../js/edit-core.js';
import { featureBlock } from '../js/feature-block.js';
import { gridEdits } from '../js/grid-edits.js';
import { layout } from '../js/layout.js';
import { piecedBorders } from '../js/pieced-borders.js';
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

function splitEdge(state, id, kink = 0) {
  const { shapeId } = state.pieces.find(p => p.id === id);
  const { name, points: [a, b, c] } = state.shapes.find(s => s.id === shapeId);
  const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + kink];
  // Start at the extra point so the outside run crosses the end of the list.
  const shape = { name, type: 'custom', points: [mid, b, c, a], params: null };
  return open(file(apply(state, quiltEdits.replaceShape(state, shapeId, shape))));
}

const transferred = s => blockLibrary.stateOf(blockLibrary.fromFile(blockLibrary.toFile(save(s)))[0]);

test('a midpoint keeps the full outside run and its grain through transfer, reflection and rotation', () => {
  const source = onPoint(2), base = apply(source, resizeDesign.resize(source, 16));
  for (const slot of ['side:top:0', 'corner:topLeft']) for (const rotation of [45, 90]) {
    const { id } = grid(base).triangles.own[slot];
    const loose = splitEdge(unlink(printedPatch(base, id, rotation)), id);
    const mirror = mirrorCell(transferred(loose), 0);
    const turned = open(file(apply(mirror, quiltEdits.rotate(mirror, mirror.order, 90))));
    for (const state of [loose, turned]) {
      const guide = production.build(state), bias = rotation === 45;
      const [{ recipe, pieceIds }] = guide.fabrics.find(f => f.fabricId === birds.id).rows;
      assert.equal(guide.sewnSize.status, 'verified');
      const [mid, b, , a] = recipe.drawing.outline;
      // An 8″ side or a 4″ corner leg spans both fabric axes on the bias.
      const length = slot.startsWith('side') ? 8 : 4;
      const projection = a.map((v, i) => Math.abs(b[i] - v));
      assert.ok(Math.abs(Math.hypot(...projection) - length) < 1e-8);
      assert.ok(mid.every((v, i) => Math.abs(v - (a[i] + b[i]) / 2) < 1e-8));
      assert.ok(Math.abs(Math.min(...projection) - (bias ? length / Math.SQRT2 : 0)) < 1e-8);
      if (bias && length === 8) assert.deepEqual([recipe.cutW, recipe.cutH], [6.625, 6.625]);
      const warnings = guide.checks.filter(c => c.kind === 'settingGrain');
      assert.deepEqual(warnings.flatMap(c => c.pieceIds), bias ? pieceIds : []);
      for (const page of packetViews(state, guide)) {
        assert.equal(page.includes('keep the straight grain on the outside'), !bias);
        assert.equal(grainWarnings(page).includes('C1'), bias);
        if (bias) assert.match(grainWarnings(page), /bias/i);
      }
    }
  }
});

test('a real kink on a corner leg cannot be collapsed to infer a setting triangle', () => {
  const base = onPoint(2), { id } = grid(base).triangles.own['corner:topLeft'];
  const state = splitEdge(unlink(printedPatch(base, id, 45)), id, 1 / 8);
  // Force the angled context even though the gap could prevent size verification.
  const { grainChecks } = cutAllocation.perimeterGrain(state, production.build(state).fabrics, true);
  assert.ok(!grainChecks.some(c => c.pieceIds.includes(id)));
});

test('a plain template with no grain arrow cannot establish straight outside grain', () => {
  const base = onPoint(4, 4), { id } = grid(base).triangles.own['side:top:0'];
  const tiny = apply(base, resizeDesign.resize(base, 1));
  const state = splitEdge(unlink(tiny), id), guide = production.build(state);
  const row = guide.fabrics.flatMap(f => f.rows).find(r => r.pieceIds.includes(id));
  assert.equal(row.recipe.drawing.grain.none, 'room');
  assert.equal(guide.sewnSize.status, 'verified');
  for (const page of packetViews(state, guide)) {
    assert.doesNotMatch(page, /keep the straight grain on the outside/);
    assert.match(grainWarnings(page), /grain.*test piece/i);
    assert.doesNotMatch(grainWarnings(page), /on the bias/i);
  }
});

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

function looseHourglass(allHalves, leg) {
  const w = leg * Math.SQRT2, tree = layout.emptyTree(w, w);
  const parts = allHalves
    ? [['half', 0, w / 2, 135], ['half', w / 2, 0, 225], ['half', w, w / 2, 315], ['half', w / 2, w, 45]]
    : [['half', 0, w / 2, 135], ['quarter', w / 2, w / 4, 0],
      ['quarter', 3 * w / 4, w / 2, 90], ['quarter', w / 2, 3 * w / 4, 180]];
  tree.layout.centre.pieces = parts.map(([shapeId, x, y, rotation], i) => ({
    id: 'p' + i, shapeId, x, y, rotation, flipX: 1, flipY: 1, scale: 1, fill: {}, fabricId: accent.id,
  }));
  tree.order = tree.layout.centre.pieces.map(p => p.id);
  const shapes = [{ id: 'half', type: 'hst', name: 'Half square', params: { size: leg } },
    { id: 'quarter', type: 'qst', name: 'Quarter square', params: { size: w } }];
  const cream = { id: 'cream', name: 'Cream', kind: 'color', color: '#fcefce' };
  return open({ ...tree, app: 'quilt-designer', version: 3, name: 'Hourglass', locked: false,
    quilt: recordChecks.defaultQuilt(), fabrics: [birds, accent, cream], shapes });
}

// The left quarter of this hourglass is an equivalent 4″ half-square
// turned 135°. On point, it can pair with the upper-left setting triangle.
function hourglass(allHalves = false) {
  const state = looseHourglass(allHalves, 4);
  return apply(state, blocks.repeat(state, state.order, {
    across: 1, down: 1, setting: 'onPoint', triangleFabricId: allHalves ? 'cream' : accent.id,
  }, uid));
}

test('a setting triangle paired with an hourglass half still owns both outside legs', async t => {
  const base = hourglass(), { id } = grid(base).triangles.own['corner:topLeft'];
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

function sewing(state, triangleSquares, triangles = 'sew') {
  const quilt = { ...state.quilt, sewing: { triangles, triangleSquares } };
  return open(file({ ...state, quilt }));
}

test('freeform blocks keep their long edges free until the blocks are joined', () => {
  for (const leg of [3, 5, 6.125]) {
    const halves = looseHourglass(true, leg);
    const loose = apply(halves, quiltEdits.assignFabric(halves, ['p0', 'p1'], 'cream'));
    for (const [across, down] of [[1, 1], [2, 1], [1, 2], [2, 2], [3, 2]]) {
      const linked = apply(loose, blocks.repeat(loose, loose.order, { across, down }, uid));
      const count = across * down;
      // Only neighbouring blocks share hypotenuses. Unlinking frees one
      // pair at each horizontal or vertical boundary in the former grid.
      const boundaries = across * (down - 1) + down * (across - 1);
      for (const mode of ['cut', 'sew', 'sewAndTrim']) {
        const state = sewing(linked, 'twoAtATime', mode), guide = production.build(state);
        assert.equal(state.blocks[0].construction, undefined);
        assert.equal(guide.assembly.grid.counts[0].count, count);
        assert.equal(guide.sewnSize.status, 'verified');
        assert.ok(guide.checks.some(c => c.kind === 'settingGrain'));
        assert.deepEqual(guide.sewing.groups, []);
        // Selecting the first block's right and bottom halves uses a local search.
        assert.deepEqual(cutPlan.sewnSets(state, guide.settings, { near: ['p2', 'p3'] }).triangleSquares, []);
        const rows = guide.fabrics.flatMap(f => f.rows);
        assert.deepEqual(rows.map(row => row.cuts), [count, count]);
        assert.deepEqual(rows.flatMap(row => row.pieceIds).sort(), state.order.slice().sort());
        const detached = production.build(unlink(state));
        assert.ok(!detached.assembly?.grid);
        assert.equal(detached.sewnSize.status, 'verified');
        const pairs = mode === 'cut' ? 0 : boundaries;
        assert.deepEqual(detached.sewing.groups.map(g => [g.set, g.needed]), pairs ? [['triangleSquares', pairs]] : []);
      }
    }
  }
});

test('a freeform Pinwheel can still batch all four pairs within each copy', () => {
  const data = file(sample('pinwheel'));
  const { units } = data.blocks[0].construction;
  delete data.blocks[0].construction;
  const state = sewing(repeat(open(data), 2), 'twoAtATime'), guide = production.build(state);
  const expected = grid(state).cells.flatMap(cell => units.map(u => u.partIds.map(part => cell.ids[part]).sort()));
  const pairs = cutPlan.sewnSets(state, guide.settings).triangleSquares;
  assert.deepEqual(pairs.map(p => p.pieceIds.slice().sort()).sort(), expected.sort());
  assert.deepEqual(guide.sewing.groups.map(g => [g.set, g.needed]), [['triangleSquares', 8]]);
});

test('only four-at-a-time half-square corners put their eight plain outside legs on the bias', () => {
  const single = hourglass(true);
  // The wider plan also uses the four-at-a-time geese method for the two straight side triangles.
  const pair = apply(single, blocks.changeBlocks(single, grid(single).id, {
    across: 2, down: 1, setting: 'onPoint', triangleFabricId: 'cream',
  }, uid));
  for (const base of [single, pair]) {
    const corners = Object.entries(grid(base).triangles.own).filter(([k]) => k.startsWith('corner:')).map(([, x]) => x.id);
    assert.equal(corners.length, 4);
    for (const way of ['oneAtATime', 'twoAtATime', 'fourAtATime', 'eightAtATime']) {
      const state = sewing(base, way), guide = production.build(state), bias = way === 'fourAtATime';
      const fabric = guide.fabrics.find(f => f.fabricId === 'cream');
      const row = fabric.rows.find(r => r.pieceIds.includes(corners[0]));
      assert.equal(guide.sewnSize.status, 'verified');
      assert.equal(row.recipe.sewn.way, way);
      assert.deepEqual(row.pieceIds.slice().sort(), corners.slice().sort());
      // Sew inside a square of side 4½√2 + ½, then cut both diagonals.
      if (bias) assert.deepEqual([row.cuts, row.recipe.cutW, row.recipe.cutH], [1, 6.875, 6.875]);
      const warnings = guide.checks.filter(c => c.kind === 'settingGrain');
      assert.deepEqual(warnings.flatMap(c => c.pieceIds).sort(), bias ? corners.slice().sort() : []);
      assert.equal(fabric.warn, bias);
      const { refs, html } = render(state, guide);
      for (const page of packetViews(state, guide)) {
        assert.equal(page.includes('keep the straight grain on the outside'), !bias);
        if (!bias) continue;
        assert.match(page, /All outside edges are on the bias/);
        assert.match(html, /bias.*stretch/i);
        const warning = grainWarnings(page);
        assert.doesNotMatch(warning, /Print angle/i);
        for (const location of ['top left', 'top right', 'bottom left', 'bottom right'])
          assert.ok(warning.includes(refs.get(corners[0]) + ' · ' + location));
      }
    }
  }
});

test('a four-at-a-time batch inside an on-point Pinwheel leaves its setting cuts straight', () => {
  const pinwheel = sample('pinwheel');
  const base = apply(pinwheel, blocks.changeBlocks(pinwheel, grid(pinwheel).id, {
    across: 1, down: 1, setting: 'onPoint', triangleFabricId: pinwheel.fabrics[0].id,
  }, uid));
  const state = sewing(base, 'fourAtATime', 'sewAndTrim'), guide = production.build(state);
  assert.ok(guide.sewing.groups.some(g => g.set === 'triangleSquares' && g.way === 'fourAtATime'));
  assert.ok(!guide.checks.some(c => c.kind === 'settingGrain'));
  for (const page of packetViews(state, guide)) assert.match(page, /keep the straight grain on the outside/);
});

test('a directional corner and three four-at-a-time corners each get their own grain advice', () => {
  const base = hourglass(true), slots = grid(base).triangles.own;
  const id = slots['corner:topLeft'].id;
  const state = sewing(printedPatch(base, id, 45), 'fourAtATime', 'sewAndTrim');
  const guide = production.build(state);
  const warnings = guide.checks.filter(c => c.kind === 'settingGrain');
  assert.equal(warnings.length, 2);
  const printed = warnings.find(c => c.pieceIds.includes(id));
  const plain = warnings.find(c => !c.pieceIds.includes(id));
  assert.deepEqual(printed.pieceIds, [id]);
  assert.deepEqual(printed.fabricIds, [birds.id]);
  assert.match(printed.text, /Print angle/i);
  assert.deepEqual(plain.pieceIds.slice().sort(), Object.values(slots).map(s => s.id).filter(x => x !== id).sort());
  assert.deepEqual(plain.fabricIds, ['cream']);
  assert.doesNotMatch(plain.text, /Print angle/i);
  for (const page of packetViews(state, guide)) {
    assert.doesNotMatch(page, /keep the straight grain on the outside/);
    assert.match(page, /flagged print angles.*bias edges/s);
  }
});

function checkPrintEdge(state, id, bias, location) {
  const guide = production.build(state);
  const fabric = guide.fabrics.find(f => f.fabricId === birds.id);
  const index = fabric.rows.findIndex(row => row.pieceIds.includes(id));
  assert.ok(index >= 0);
  const ref = fabric.letter + (index + 1);
  assert.equal(guide.sewnSize.status, 'verified');
  const warnings = guide.checks.filter(c => c.kind === 'edgeGrain' || c.kind === 'settingGrain');
  assert.deepEqual(warnings.map(c => [c.level, c.pieceIds, c.fabricIds]), bias ? [['warn', [id], [birds.id]]] : []);
  assert.equal(fabric.warn, bias);
  for (const page of packetViews(state, guide)) {
    const warning = grainWarnings(page);
    assert.equal(warning.includes(ref + ' · ' + location), bias);
    assert.equal(/outside edge on the bias/i.test(warning), bias);
  }
}

test('a Pinwheel keeps its print warning and cut reference after unlinking the last grid', () => {
  const data = file(sample('pinwheel'));
  data.fabrics.push(birds);
  const base = open(data), [id] = data.order;
  for (const mode of ['cut', 'sew', 'sewAndTrim']) for (const angle of [0, 30, 45, 90, 135, 225, 270]) {
    const linked = sewing(printedPatch(base, id, angle), 'twoAtATime', mode);
    for (const state of [linked, unlink(linked)]) {
      checkPrintEdge(state, id, angle % 90 !== 0, 'top edge, 2½″ from the left');
    }
  }
});

function borderCentre() {
  const cells = [{ type: 'square', primary: accent.id, rotation: 0 }];
  const data = file(blockLibrary.stateOf(blockDraft.entry({ name: 'Square', size: 8, across: 1, cells, fabrics: [accent] })));
  data.fabrics.push(birds);
  return open(data);
}

function printBorder(state, style, direction = 'clockwise') {
  return apply(state, piecedBorders.change(state, {
    style, direction, width: 4, fabricId: birds.id, accentId: accent.id, cornerId: accent.id,
  }, uid));
}

test('each linked or detached pieced border names the exposed print cut on all four sides', () => {
  // First exposed patch and its edge midpoint after the 4″ corner square.
  for (const [style, direction, part, offset] of [
    ['sawtooth', 'clockwise', 0, 6], ['sawtooth', 'counterclockwise', 0, 6],
    ['geese', 'clockwise', 0, 8], ['geese', 'counterclockwise', 1, 6],
    ['diamond', 'clockwise', 1, 5], ['diamond', 'counterclockwise', 1, 5],
  ]) {
    const base = printBorder(borderCentre(), style, direction);
    for (const side of ['top', 'right', 'bottom', 'left']) {
      const { id } = base.layout.borders[0].own[side + ':0:' + part];
      const start = side === 'top' || side === 'bottom' ? 'left' : 'top';
      const distance = side === 'top' || side === 'right' ? offset : 16 - offset;
      for (const angle of [45, 90]) {
        const linked = open(file(printedPatch(base, id, angle)));
        const loose = open(file(apply(linked, borders.unlinkBorder(linked, 0, uid))));
        for (const state of [linked, loose]) {
          checkPrintEdge(state, id, angle === 45, side + ' edge, ' + distance + '″ from the ' + start);
        }
      }
    }
  }
});

test('only the outer pieced border exposes its print edge on a two-layer quilt', () => {
  const inner = printBorder(borderCentre(), 'sawtooth');
  const covered = inner.layout.borders[0].own['top:0:0'].id;
  const outer = printBorder(printedPatch(inner, covered, 45), 'sawtooth');
  const exposed = outer.layout.borders[1].own['bottom:0:0'].id;
  const state = open(file(printedPatch(outer, exposed, 45)));
  checkPrintEdge(state, exposed, true, 'bottom edge, 18″ from the left');

  // Releasing only the inner border transfers its patches to the centre.
  // The two 45° cuts now need separate handling at different sewing steps.
  const partial = open(file(apply(state, borders.unlinkBorder(state, 0, uid))));
  const warnings = production.build(partial).checks.filter(c => c.kind === 'edgeGrain');
  assert.equal(warnings.length, 2);
  const warningFor = id => warnings.find(c => c.pieceIds.includes(id)).text;
  assert.match(warningFor(covered), /centre before adding borders.*top edge, 6″ from the left.*centre edge on the bias/i);
  assert.doesNotMatch(warningFor(covered), /outside edge/);
  assert.match(warningFor(exposed), /bottom edge, 18″ from the left.*outside edge on the bias/i);
  const free = open(file(apply(partial, borders.unlinkBorder(partial, 0, uid))));
  checkPrintEdge(free, exposed, true, 'bottom edge, 18″ from the left');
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

test('a recorded Pinwheel half has the same print bias with a straight or an on-point neighbor', () => {
  const data = file(sample('pinwheel'));
  data.fabrics.push(birds);
  const id = data.order[0], pair = repeat(open(data), 2);
  const right = unlink(onPoint(1, 1));
  const neighbor = save(apply(right, resizeDesign.resize(right, 10)));
  for (const rotation of [45, 90]) {
    const linked = open(file(printedPatch(pair, id, rotation)));
    const mixed = open(file(apply(linked, gridEdits.place(linked, grid(linked).id, 1, neighbor, uid))));
    for (const state of [linked, mixed]) {
      const guide = production.build(state);
      assert.equal(guide.sewnSize.status, 'verified');
      assert.ok(!guide.checks.some(c => c.kind === 'settingGrain' && c.pieceIds.includes(id)));
      const warnings = guide.checks.filter(c => c.kind === 'edgeGrain');
      assert.equal(warnings.some(c => c.pieceIds.includes(id)), rotation === 45);
      for (const page of packetViews(state, guide)) {
        assert.match(page, new RegExp('C1 \\(print ' + (90 + rotation) + '°\\)'));
        assert.doesNotMatch(page, /setting triangles/i);
        if (rotation === 45) assert.match(grainWarnings(page), /C1 · top edge, 2½″ from the left.*bias/i);
      }
    }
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
  assert.match(chart, /Hourglass · C1 at bottom, .*D1 at top/);
  assert.match(chart, /already mirrored from top to bottom.*Turn the inner block 90° clockwise/s);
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
        const side = 22 / 3;
        if (compound) {
          assert.doesNotMatch(chart, /Mirror this chart/);
          const [, ref, edge] = chart.match(/Hourglass · (\w+) at (top|bottom)/);
          assert.equal(ref, refs.get(patch.id));
          checkPosition(chart, label, [0, edge === 'top' ? -side / 4 : side / 4], patch, i * 24 + 12, 12);
        } else {
          assert.ok(chart.includes('aria-label="' + refs.get(patch.id) + ' · '));
          checkPosition(chart, label, [-side, -side], patch, i * 24 + 12, 12);
        }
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

// The first row has a 2″ triangle square, a 3″ rectangle and a 7″ rectangle.
// The next row has a vertical stack to the right of a 5″ rectangle.
function unequalRows() {
  const tree = layout.emptyTree(12, 12), shapes = [];
  const patches = [
    [0, 0, 2, 2, 0], [0, 0, 2, 2, 180], [2, 0, 3, 2], [5, 0, 7, 2],
    [0, 2, 5, 4], [5, 2, 7, 1], [5, 3, 7, 3], [0, 6, 12, 6],
  ];
  tree.layout.centre.pieces = patches.map(([left, top, w, h, angle], i) => {
    const shapeId = 's' + i, type = angle == null ? 'rectangle' : 'hst';
    shapes.push({ id: shapeId, name: shapeId, type, params: angle == null ? { w, h } : { size: w } });
    return { id: 'patch' + i, x: left + w / 2, y: top + h / 2, shapeId, rotation: angle ?? 0,
      flipX: 1, flipY: 1, scale: 1, fill: {}, fabricId: i % 2 ? accent.id : birds.id };
  });
  tree.order = tree.layout.centre.pieces.map(p => p.id);
  const state = open({ ...tree, app: 'quilt-designer', version: 3, name: 'Unequal', locked: false,
    quilt: recordChecks.defaultQuilt(), fabrics: [birds, accent], shapes });
  return apply(state, blocks.repeat(state, state.order, { across: 1, down: 1, name: 'Unequal' }, uid));
}

test('unequal compound rows give each seam check in the displayed order, including stacks and both mirrors', () => {
  const data = file(unequalRows());
  for (const rotation of [0, 90, 180, 270]) for (const flipX of [1, -1]) for (const flipY of [1, -1]) {
    grid(data).cells[0].copy = { rotation, flipX, flipY };
    const x = flipX === -1, y = flipY === -1;
    for (const seam of [0.125, 0.25, 0.375, 0.5]) {
      data.quilt.seamAllowance = seam;
      const state = open(data), before = file(state), guide = production.build(state);
      const { charts: [chart], refs } = render(state, guide), { ids } = grid(state).cells[0];
      const size = n => cutPlan.formatTarget(n + 2 * seam);
      const text = chart.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
      assert.equal(guide.sewnSize.status, 'verified');
      // Add the allowance to the two outer edges once. The first seam
      // joins 2 + 3 or 7 + 3 across and 2 + 4 or 6 + 4 down.
      assert.ok(text.includes('Widths after each seam · ' + size(x ? 10 : 5) + ' → ' + size(12)), text);
      assert.ok(text.includes('Sew row 2 below row 1. Check for ' + size(12) + ' × ' + size(y ? 10 : 6)), text);
      assert.ok(text.includes('Sew row 3 below the joined rows. Check for ' + size(12) + ' × ' + size(12)));
      assert.match(text, /join the rows from top to bottom/);
      assert.doesNotMatch(text, /Mirror this chart/);
      assert.equal(text.includes('already mirrored'), x || y);
      const rows = text.split(/Row \d · /).slice(1);
      assert.equal(rows.length, 3);
      const ref = n => refs.get(ids['p' + n]);
      const order = rows.map(r => r.match(/\b[A-Z]\d+\b/g));
      const top = x ? [4, 3, 1, 2] : [1, 2, 3, 4];
      const stack = y ? [7, 6] : [6, 7], middle = x ? [...stack, 5] : [5, ...stack];
      assert.deepEqual(order, (y ? [[8], middle, top] : [top, middle, [8]]).map(row => row.map(ref)));
      assert.match(rows[y ? 2 : 0], /Sew left to right\. Press right\./);
      assert.match(rows[1], /Sew top to bottom .* above .*Sew left to right\. Press left\./);
      const first = state.pieces.find(p => p.id === ids.p1);
      const corner = (y ? 'lower' : 'upper') + (x ? ' right' : ' left');
      assert.ok(text.includes(ref(1) + ' (print ' + first.rotation + '°) at ' + corner));
      for (const page of packetViews(state, guide)) assert.ok(page.includes(chart));
      assert.deepEqual(file(state), before);
    }
  }
});

test('a saved mirrored compound keeps its first seam checks inside a sashed feature', () => {
  const source = unequalRows();
  for (const [axis, width, height] of [['h', '10½″', '6½″'], ['v', '5½″', '10½″']]) {
    const mirrored = apply(source, quiltEdits.flip(source, source.order, axis));
    const base = sashed(3, axis === 'h', 0.25, []);
    const state = open(file(apply(base, featureBlock.change(base, {
      index: 0, across: 2, down: 2, inset: 7, frameFabricId: base.fabrics[0].id, entry: save(mirrored),
    }, uid))));
    const guide = production.build(state);
    assert.ok(guide.assembly.sections.cornerstones);
    for (const page of packetViews(state, guide)) {
      const chart = page.match(/<section class="as-compound">([\s\S]*?)<\/section>/)[1];
      const text = chart.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
      assert.ok(text.includes('Widths after each seam · ' + width + ' → 12½″'));
      assert.ok(text.includes('Sew row 2 below row 1. Check for 12½″ × ' + height));
    }
  }
});

// Independent vector multiplication checks order, handedness and the two
// stored flips, including when a double mirror has a distinct print angle.
test('placing, unplacing and charting a framed block preserve the same physical axes', () => {
  const placed = ({ rotation, flipX, flipY }, [x, y]) => {
    const t = rotation * Math.PI / 180;
    return [x * flipX * Math.cos(t) - y * flipY * Math.sin(t),
      x * flipX * Math.sin(t) + y * flipY * Math.cos(t)];
  };
  const poses = degrees => degrees.flatMap(rotation => [-1, 1].flatMap(flipX =>
    [-1, 1].map(flipY => ({ rotation, flipX, flipY }))));
  const samePoint = (a, b) => assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-10);
  const block = { width: 8, height: 6 };
  for (const copy of poses([0, 45, 90, 135, 180, 225, 270, 315])) {
    const placement = { ...copy, x: 12, y: 10 };
    for (const local of poses([0, 12.345, 90, 180, 270])) {
      const part = { ...local, x: 2.5, y: 1, scale: 1 };
      const patch = blockMath.placedPart(block, part, placement);
      samePoint([patch.x - 12, patch.y - 10], placed(copy, [-1.5, -2]));
      for (const v of [[1, 0], [0, 1]]) {
        const physical = placed(copy, placed(local, v));
        samePoint(placed(patch, v), physical);
        if (local.rotation % 90 === 0) {
          const chart = orientation.chartMirror(copy, local);
          samePoint(placed({ ...copy, flipX: 1, flipY: 1 }, placed(chart, v)), physical);
        }
      }
      const recovered = blockMath.placementOf(block, part, patch);
      samePoint([recovered.x, recovered.y], [12, 10]);
      assert.deepEqual([recovered.rotation, recovered.flipX, recovered.flipY], [copy.rotation, copy.flipX, copy.flipY]);
      const restored = blockMath.partFromPiece(block, part, blockMath.lay(block, part, placement), placement);
      assert.deepEqual([restored.rotation, restored.flipX, restored.flipY], [local.rotation, local.flipX, local.flipY]);
    }
  }
});

test('unequal triangle legs use their physical outside edge and allocated grain in both guides', () => {
  for (const w of [2.3094, 6.9282]) for (const flipX of [1, -1]) for (const rotation of [0, 180]) {
    const h = 4, tree = layout.emptyTree(h + w, h);
    const wedge = { x: h + w / 2, shapeId: 'wedge', flipX };
    const pieces = [{}, { rotation: 180 }, { ...wedge, rotation, fabricId: birds.id },
      { ...wedge, rotation: 180 - rotation }];
    tree.layout.centre.pieces = pieces.map((p, i) => ({ id: 'p' + i, shapeId: 'half', x: 2, y: 2, scale: 1,
      flipX: 1, flipY: 1, rotation: 0, fabricId: accent.id, fill: {}, ...p }));
    tree.order = tree.layout.centre.pieces.map(p => p.id);
    const shapes = [{ id: 'half', type: 'hst', name: 'Half square', params: { size: h } },
      { id: 'wedge', type: 'rightTriangle', name: 'Wedge', params: { w, h } }];
    const base = open({ ...tree, app: 'quilt-designer', version: 3, name: 'Printed wedge', locked: false,
      quilt: recordChecks.defaultQuilt(), fabrics: [accent, birds], shapes });
    for (const angle of [0, 45, 90, 135]) {
      const state = open(file(apply(base, quiltEdits.setFill(base, ['p2'], { rotation: angle }))));
      const guide = production.build(state);
      const theta = (angle + rotation) * Math.PI / 180;
      const bias = Math.min(Math.abs(w * Math.sin(theta)), Math.abs(w * Math.cos(theta))) > 1e-6;
      const warnings = guide.checks.filter(c => c.kind === 'edgeGrain' || c.kind === 'settingGrain');
      assert.equal(guide.sewnSize.status, 'verified');
      assert.deepEqual(warnings.flatMap(c => c.pieceIds), bias ? ['p2'] : []);
      assert.equal(guide.fabrics.find(f => f.fabricId === birds.id).warn, bias);
      for (const page of packetViews(state, guide)) {
        if (bias) {
          assert.match(grainWarnings(page), /B1 · .*on the bias/);
          assert.doesNotMatch(page, /keep the straight grain on the outside/);
        }
      }
    }
  }
});
