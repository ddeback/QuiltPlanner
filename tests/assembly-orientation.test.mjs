// Read the same charts a quilter sees, including the cuts, physical positions
// and turns. A diagram alone can't prove that the sewing directions agree.
import assert from 'node:assert/strict';
import test from 'node:test';
import { assemblyViews } from '../js/assembly-views.js';
import { blockDraft } from '../js/block-draft.js';
import { blockLibrary } from '../js/block-library.js';
import { blocks } from '../js/blocks.js';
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
