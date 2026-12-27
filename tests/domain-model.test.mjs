import { borders } from '../js/borders.js';
import { targetSize } from '../js/target-size.js';
import { quiltTools } from '../js/quilt-tools.js';
// Stress the complete edit → file / autosave → production boundary with
// many operations on the *same* project, including the limits of a grid.
import assert from 'node:assert/strict';
import test from 'node:test';
import { geo } from '../js/geometry.js';
import { projectHistory } from '../js/project-history.js';
import { blockDraft } from '../js/block-draft.js';
import { blockLayouts } from '../js/block-layouts.js';
import { blockLibrary } from '../js/block-library.js';
import { blocks } from '../js/blocks.js';
import { editCore } from '../js/edit-core.js';
import { gridEdits } from '../js/grid-edits.js';
import { layout } from '../js/layout.js';
import { production } from '../js/production.js';
import { projectFiles } from '../js/project-files.js';
import { quiltEdits } from '../js/quilt-edits.js';
import { recordChecks } from '../js/record-checks.js';
import { resizeDesign } from '../js/resize-design.js';
import { sampleQuiltFiles } from '../js/sample-quilt-files.js';

const samples = blockLibrary.samples(sampleQuiltFiles);
const grid = project => project.layout.centre.grids[0];
let sequence = 0;
const nextId = prefix => prefix + '_stress_' + ++sequence;
const fileOf = project => JSON.parse(projectFiles.exportProjectFile(project));
function sampler() {
  const base = blockLayouts.sampler(samples, sampleQuiltFiles).state;
  return blockLayouts.framedSampler(base, blockLayouts.samplerFrames.find(frame => frame.side === 48), sampleQuiltFiles);
}
function apply(project, edit) {
  assert.ok(edit.ok, edit.message);
  return editCore.preview(project, edit);
}
function repeat(entry, n) {
  const state = blockLibrary.stateOf(entry);
  return apply(state, blocks.changeBlocks(state, grid(state).id, { across: n, down: n }, nextId));
}

function reopen(project) {
  const { opened, repairs } = projectFiles.readProjectFile(fileOf(project));
  assert.ok(!recordChecks.wasRepaired(repairs), 'an edit must reopen cleanly');
  const record = structuredClone(projectFiles.storageRecord(project));
  const saved = projectFiles.storedState(record, structuredClone(project.fabrics));
  assert.ok(!recordChecks.wasRepaired(saved.repairs), 'an autosave must reopen cleanly');
  assert.deepEqual(saved.opened.tree, opened.tree);
  assert.deepEqual(opened.tree.order, project.order);
  const { width, height, pieces, shapes } = layout.view(opened.tree, opened.shapes);
  assert.equal(new Set(pieces.map(p => p.id)).size, pieces.length);
  assert.deepEqual(pieces.map(p => p.id), project.order);
  return { ...opened.tree, name: opened.name, locked: opened.locked, fabrics: opened.fabrics,
    quilt: { ...opened.quilt, width, height }, shapes, pieces };
}

// Capture actual cut instructions, assembly order and purchases. Exclude
// rendering objects and storage IDs for the generated drawing templates.
function packet(project) {
  const { assembly, fabrics, sewnSize } = production.build(project);
  return {
    size: sewnSize.status,
    rows: assembly.grid?.rows,
    purchases: fabrics.map(f => [f.fabricId, f.buy.toBuy]),
    cuts: fabrics.map(f => f.rows.map(r => [r.recipe.key, r.count, r.pieceIds])),
  };
}

for (const name of ['48-inch sampler', 'sawtooth-star', 'pinwheel', 'card-trick']) {
  test(name + ' preserves geometry, patch identity and production through 35 repeated resizes', () => {
    const start = name === '48-inch sampler' ? sampler() : repeat(samples.find(s => s.slug === name), 3);
    const expected = packet(start);
    assert.ok(expected.rows?.length && expected.purchases.length && expected.cuts.length);
    const units = state => state.blocks.map(b => [b.id, b.construction]);
    const positions = state => state.pieces.map(p => [p.id, p.x, p.y, p.rotation, p.fabricId]);
    let current = start;
    for (let cycle = 0; cycle < 5; cycle++) {
      for (const width of [28, 36.125, 10.001, 90, 250, 24.25, start.quilt.width]) {
        current = reopen(apply(current, resizeDesign.resize(current, width)));
        assert.equal(current.quilt.width, width);
        assert.deepEqual(units(current), units(start));
      }
      assert.deepEqual(current.layout.borders, start.layout.borders);
      assert.deepEqual(positions(current), positions(start));
      assert.deepEqual(packet(current), expected);
    }
  });
}

test('1,024 linked instances remain one editable grid across a checkerboard fill and a swap', () => {
  const square = (name, color) => blockDraft.entry({ name, size: 12, across: 2,
    cells: Array.from({ length: 4 }, () => ({ type: 'square', rotation: 0, primary: 'cloth' })),
    fabrics: [{ name, id: 'cloth', kind: 'color', color }] });
  const dark = square('Indigo', '#001144'), light = square('Sand', '#ffcc99');
  const start = repeat(dark, 32);
  const mixed = apply(start, gridEdits.checkerboard(start, grid(start).id, dark, light, nextId));
  const current = reopen(mixed);
  assert.equal(current.layout.centre.grids.length, 1);
  assert.equal(current.pieces.length, 4096);
  assert.equal(current.blocks.length, 2);
  const cells = grid(fileOf(current)).cells;
  assert.equal(cells.length, 1024);
  for (const [i, cell] of cells.entries()) {
    assert.equal(cell.kind, 'linked');
    assert.equal(cell.block, cells[(i % 32 + Math.floor(i / 32)) % 2].block);
  }
  const swapped = reopen(apply(current, gridEdits.swap(current, grid(current).id, 0, 1)));
  assert.deepEqual(grid(fileOf(swapped)).cells.slice(0, 2), [cells[1], cells[0]]);
});

test('a damaged placement must not turn into a plausible but incomplete quilt in either reader', () => {
  const start = sampler(), source = fileOf(start);
  const cell = p => grid(p).cells[0];
  const mutations = {
    'unsupported format': p => { p.version = 2; },
    'missing shapes': p => { delete p.shapes; },
    'duplicate definition': p => p.blocks.push(structuredClone(p.blocks[0])),
    'invalid border': p => { p.layout.borders[0].width = -1; },
    'invalid sashing': p => { grid(p).sashing.width = 0; },
    'unknown setting': p => { grid(p).arrangement = 'invented'; },
    'missing centre': p => { delete p.layout.centre; },
    'missing grid list': p => { delete p.layout.centre.grids; },
    'missing borders': p => { delete p.layout.borders; },
    'missing definitions': p => { p.blocks = []; },
    'truncated order': p => p.order.pop(),
    'ambiguous order': p => { p.order[0] = p.order[1]; },
    'aliased border patch': p => { Object.values(p.layout.borders[0].own)[0].id = Object.values(cell(p).ids)[0]; },
    'missing drawing order': p => { delete p.order; },
    'empty independent cell': p => {
      const ids = new Set(Object.values(cell(p).ids));
      p.order = p.order.filter(id => !ids.has(id));
      grid(p).cells[0] = { kind: 'independent', pieces: [] };
    },
    'extra cell': p => grid(p).cells.push({ kind: 'empty' }),
    'truncated grid': p => grid(p).cells.pop(),
    'unknown kind': p => { cell(p).kind = 'future'; },
    'implicit reference': p => { delete cell(p).block; },
    'missing block': p => { cell(p).block = 'missing'; },
    'invalid default': p => { grid(p).block = 'missing'; },
    'conflicting occupancy': p => { cell(p).pieces = []; },
    'overlapping feature': p => { grid(p).span = { index: 0, across: 2, down: 2 }; },
    'invalid feature': p => { grid(p).span = { index: 99, across: 2, down: 2 }; },
    'invalid rotation': p => { cell(p).copy.rotation = 37; },
    'invalid mirror': p => { cell(p).copy.flipX = 0; },
    'missing patch': p => { delete cell(p).ids[Object.keys(cell(p).ids)[0]]; },
    'duplicate patch': p => { const ids = cell(p).ids, [a,b] = Object.keys(ids); ids[b] = ids[a]; },
    'stale unit': p => { p.blocks.find(b => b.construction).construction.units[0].partIds[0] = 'missing'; },
  };
  const refused = error => error.constructor === Error && Boolean(error.message);
  for (const [name, damage] of Object.entries(mutations)) {
    const external = structuredClone(source);
    const record = structuredClone(projectFiles.storageRecord(start));
    damage(external);
    damage(record);
    assert.throws(() => projectFiles.readProjectFile(external), refused, name + ' in a file');
    assert.throws(() => projectFiles.storedState(record, start.fabrics), refused, name + ' in autosave');
  }
  assert.deepEqual(fileOf(start), source);
});

test('a change cannot hide a patch by removing it from the drawing order or reusing its ID', () => {
  const start = sampler();
  for (const corrupt of [
    p => p.order.pop(),
    p => { p.order[0] = p.order[1]; },
    p => { Object.values(p.layout.borders[0].own)[0].id = Object.values(grid(p).cells[0].ids)[0]; },
  ]) {
    const tree = structuredClone({ blocks: start.blocks, layout: start.layout, order: start.order });
    corrupt(tree);
    const result = editCore.prepare(start, { ok: true, tree });
    assert.equal(result.ok, false);
    assert.match(result.message, /drawing order/);
  }
});

// Freeing a copy changes how its assembly is described. Identical finished
// shapes, quantities and stock requirements must survive that change.
function requirements(project, seam, triangles) {
  const quilt = { ...project.quilt, seamAllowance: seam, sewing: { triangles } };
  const guide = production.build({ ...project, quilt });
  return {
    status: guide.sewnSize.status,
    checks: guide.checks.map(c => c.kind),
    rows: guide.fabrics.map(f => [f.fabricId, f.buy.toBuy, f.rows.map(r => [r.recipe.key, r.count])]),
  };
}

for (const sample of samples) {
  test(sample.slug + ' has identical requirements after unlinking the middle of nine copies', () => {
    const start = repeat(sample, 3);
    const selection = Object.values(grid(start).cells[4].ids);
    const detached = reopen(apply(start, quiltEdits.unlinkPieces(start, selection, nextId)));
    assert.equal(grid(detached).cells[4].pieces.length, selection.length);
    const extracted = blockLibrary.fromSelection(detached, selection);
    const [saved] = blockLibrary.fromFile(blockLibrary.toFile(extracted));
    assert.deepEqual(saved.clipboard.blocks[0].construction, extracted.clipboard.blocks[0].construction);
    for (const width of [start.quilt.width, 28, 51.125, 83.75]) {
      const atWidth = project => width === project.quilt.width ? project :
        reopen(apply(project, resizeDesign.resize(project, width)));
      const linked = atWidth(start), independent = atWidth(detached);
      for (const seam of [0.125, 0.25, 0.375, 0.5]) for (const method of ['cut', 'sew', 'sewAndTrim']) {
        assert.deepEqual(requirements(independent, seam, method), requirements(linked, seam, method),
          width + '″ wide, ' + seam + '″ seams, ' + method);
      }
    }
  });
}

test('paint keeps precise source coordinates, including detached cells and locked Undo', () => {
  const entry = samples.find(e => e.slug === 'nine-patch');
  const linked = repeat(entry, 3), ids = Object.values(grid(linked).cells[4].ids);
  const independent = apply(linked, quiltEdits.unlinkPieces(linked, ids, nextId));
  const loose = apply(linked, blocks.unlinkGrid(linked, grid(linked).id, nextId));
  for (const start of [loose, independent]) {
    const current = reopen(apply(start, resizeDesign.resize(start, 40)));
    current.locked = true;
    const history = projectHistory.create(current);
    history.reset();
    const before = fileOf(current), id = ids[0], first = current.pieces.find(p => p.id === id);
    const fabric = current.fabrics.find(f => f.id !== first.fabricId);
    for (const edit of [
      () => quiltEdits.assignFabric(current, [id], fabric.id),
      () => quiltEdits.setFill(current, [id], { rotation: 90 }),
    ]) {
      const change = edit();
      Object.assign(current, apply(current, change));
      history.record();
      const saved = fileOf(current);
      assert.notDeepEqual(saved, before);
      function restore(step, expected) {
        const result = step();
        assert.ok(result.applied, result.reason);
        const view = layout.view(result.entry, result.entry.shapes);
        Object.assign(current, result.entry, view);
        assert.deepEqual(fileOf(current), expected);
      }
      restore(history.undo, before);
      restore(history.redo, saved);
      restore(history.undo, before);
    }
  }
});

// A separate HST pair gives the block a recorded compound unit. The five
// remaining patches still form a Snowball within their own placement.
function snowball() {
  const tree = layout.emptyTree(20, 10);
  const { quilt, fabrics } = blockLibrary.stateOf(samples.find(b => b.slug === 'nine-patch'));
  const shapes = [
    { id: 'snow', name: 'Snowball', type: 'custom', params: null,
      points: [[2.5,0],[7.5,0],[10,2.5],[10,7.5],[7.5,10],[2.5,10],[0,7.5],[0,2.5]] },
    ...[2.5, 10].map((size, i) => ({ id: 'h' + i, name: 'Half ' + i, type: 'hst', params: { size },
      points: geo.buildShape('hst', { size }) })),
  ];
  function patch(shapeId, x, y, rotation, cloth = 1) {
    const id = nextId('patch');
    tree.order.push(id);
    tree.layout.centre.pieces.push({ id, shapeId, x, y, rotation, flipX: 1, flipY: 1, scale: 1, fabricId: fabrics[cloth].id, fill: {} });
  }
  patch('snow', 5, 5, 0, 0);
  [[0,0],[7.5,0],[7.5,7.5],[0,7.5]].forEach(([x,y], i) => patch('h0', x + 1.25, y + 1.25, i * 90));
  patch('h1', 15, 5, 0, 0);
  patch('h1', 15, 5, 180);
  return reopen({ ...tree, name: 'Snowball and triangle square', locked: false, fabrics, ...layout.view(tree, shapes),
    quilt: { ...quilt, width: 20, height: 10, sewing: { triangles: 'sew' }, copies: 8 } });
}

test('Snowball corners and the adjacent HST keep the same production plan through Repeat and Unlink', () => {
  const raw = snowball();
  const linked = reopen(apply(raw, blocks.repeat(raw, raw.order, { name: 'Two units', across: 1, down: 1 }, nextId)));
  const loose = reopen(apply(linked, quiltEdits.unlinkPieces(linked, linked.order, nextId)));
  for (const width of [20, 30, 40]) {
    const scaled = [raw, linked, loose].map(p => width === 20 ? p : reopen(apply(p, resizeDesign.resize(p, width))));
    for (const seam of [0.125, 0.25, 0.375, 0.5]) for (const method of ['cut', 'sew', 'sewAndTrim']) {
      const [a,b,c] = scaled.map(p => requirements(p, seam, method));
      assert.deepEqual(a,b);
      assert.deepEqual(b,c);
    }
    const guide = production.build(scaled[1]);
    const corners = guide.sewing.groups.find(g => g.set === 'corners');
    assert.equal(corners.way, 'stitchAndFlip');
    assert.equal(corners.needed, 8);
    assert.equal(guide.sewnSize.status, 'verified');
    if (width === 20) assert.equal(guide.fabrics[0].buy.toBuy, 1.375);
  }
});

test('an alternating grid remains selectable after removing the only definition', () => {
  const nine = blockLibrary.stateOf(samples.find(s => s.slug === 'nine-patch'));
  const row = apply(nine, blocks.changeBlocks(nine, grid(nine).id, { across: 3, down: 3, layout: 'alternate' }, nextId));
  const loose = apply(row, quiltEdits.removeShape(row, nine.shapes[0].id));
  for (const state of [loose, reopen(loose)]) {
    assert.equal(state.order.length, 4);
    assert.equal(quiltTools.selectionChange(state, state.order.slice(0, 1)), null);
  }
});

test('deleting the base of an imported on-point grid retains the other links, ids and construction', () => {
  const shape = id => ({ id, name: id, type: 'square', params: { size: 3 } });
  const block = id => ({
    id, name: id, width: 3, height: 3,
    parts: [{ id: 'p', shapeId: 'shp_' + id, fabricId: null, x: 1.5, y: 1.5, rotation: 0, scale: 1, flipX: 1, flipY: 1 }],
    construction: { across: 1, units: [{ type: 'square', partIds: ['p'] }] },
  });
  const linked = (block, id) => ({
    kind: 'linked', block, copy: { rotation: 45, flipX: 1, flipY: 1 }, ids: { p: id },
  });
  const onPoint = {
    id: 'grid', left: 0, top: 0, block: 'A', arrangement: 'onPoint', across: 3, down: 1,
    cells: [linked('A', 'a'), linked('B', 'b1'), linked('B', 'b2')], plainFabric: null, sashing: null, triangles: null,
  };
  const file = {
    app: 'quilt-designer', version: 3, name: 'Two designs', locked: false, quilt: {},
    shapes: [shape('shp_A'), shape('shp_B')], fabrics: [], blocks: [block('A'), block('B')],
    layout: { centre: { width: 12.7279, height: 4.2426, pieces: [], grids: [onPoint] }, borders: [] },
    order: ['a', 'b1', 'b2'],
  };
  const { opened } = projectFiles.readProjectFile(file);
  const start = { ...opened, ...opened.tree, ...layout.view(opened.tree, opened.shapes) };
  Object.assign(start.quilt, { width: start.width, height: start.height });
  const after = apply(start, quiltEdits.removeShape(start, 'shp_A'));
  for (const state of [after, reopen(after)]) {
    assert.equal(grid(state).block, 'B');
    assert.deepEqual(grid(state).cells, [{ kind: 'empty' }, linked('B', 'b1'), linked('B', 'b2')]);
    assert.deepEqual(state.blocks, [start.blocks[1]]);
    assert.deepEqual(state.order, ['b1', 'b2']);
  }
});

test('a two-layer drawing rounds the outer dimension once', () => {
  const centre = { width: 12, height: 12 };
  assert.deepEqual(layout.quiltSize({ centre, borders: [{ width: 1.00002 }, { width: 1.00002 }] }),
    { width: 16.0001, height: 16.0001 });
});

const band = (state, width, endWidth = width) =>
  apply(state, borders.addBorder(state, { width, endWidth, fabricId: state.fabrics[0].id }, nextId));

test('plain borders use the pressed sides and ends for fit, assembly and backing', () => {
  const inner = repeat(samples.find(s => s.slug === 'nine-patch'), 2);
  const standard = production.build(band(inner, 4));
  assert.equal(standard.sewnSize.status, 'verified');
  assert.equal(standard.finishing.backing.standard.yards, 1.25);
  for (const [width, ends] of [[4.002, 4], [4, 4.002], [4.002, 4.002]]) {
    const quilt = reopen(band(inner, width, ends));
    const guide = production.build(quilt), { centre, borders } = guide.assembly;
    assert.equal(guide.sewnSize.status, 'mismatched');
    assert.deepEqual(guide.sewnSize.measured, { w: 32, h: 32 });
    assert.equal(centre.width, 24);
    assert.equal(borders[0].width, 4);
    assert.deepEqual(borders[0].outer, standard.assembly.borders[0].outer);
    assert.deepEqual(guide.finishing.backing.standard, standard.finishing.backing.standard);
    assert.deepEqual(targetSize.find(quilt, { width: 32, height: 32 }).choices, []);
    const twice = production.build(reopen(band(quilt, 1.5, 2)));
    assert.equal(twice.sewnSize.status, 'mismatched');
    assert.deepEqual(twice.sewnSize.measured, { w: 35, h: 36 });
    assert.equal(twice.assembly.borders[1].inner.width, 32);
    assert.equal(twice.assembly.borders[1].outer.height, 36);
  }
});

test('a loose square overlapping a border prevents certification of the finished size', () => {
  const src = band(blockLibrary.stateOf(samples.find(s => s.slug === 'nine-patch')), 4);
  const params = { size: 2 };
  const plus = apply(src, quiltEdits.addShape(src, { type: 'square', name: 'small', params,
    points: geo.buildShape('square', params) }, nextId));
  const placed = apply(plus, quiltEdits.addPiece(plus, plus.shapes.find(s => s.name === 'small').id, { corner: [1, 1] }, nextId));
  const over = apply(placed, quiltEdits.moveBy(placed, [placed.order.at(-1)], -4, -4));
  const guide = production.build(over);
  assert.ok(guide.checks.some(c => c.kind === 'overlap'));
  assert.equal(guide.sewnSize.status, 'unmeasured');
  assert.equal(guide.sewnSize.measured, undefined);
});

test('an ID retained under an incorrect generated key cannot pass edit, file or browser validation', () => {
  const start = sampler();
  for (const node of [s => grid(s).sashing, s => s.layout.borders[0]]) {
    const changeKey = s => {
      const { own } = node(s), [key] = Object.keys(own);
      own['not-a-slot'] = own[key];
      delete own[key];
      return s;
    };
    const tree = changeKey(structuredClone(editCore.treeOf(start)));
    assert.equal(editCore.prepare(start, editCore.changeWith(start, { tree })).ok, false);
    assert.throws(() => projectFiles.readProjectFile(changeKey(fileOf(start))), /border|placement/);
    const record = changeKey(structuredClone(projectFiles.storageRecord(start)));
    assert.throws(() => projectFiles.storedState(record, start.fabrics), /border|placement/);
    assert.equal(start.order.length, 179);
    assert.deepEqual(start.pieces.map(p => p.id), start.order);
  }
});

test('border fit checks accumulated strip errors against each outer checkpoint', () => {
  let state = blockLibrary.stateOf(samples.find(s => s.slug === 'nine-patch'));
  for (let count = 1; count <= 3; count++) {
    state = reopen(band(state, 1.0004));
    const guide = production.build(state), side = 12 + 2 * count;
    assert.equal(guide.sewnSize.status, 'mismatched');
    assert.deepEqual(guide.sewnSize.measured, { w: side, h: side });
    assert.equal(guide.assembly.borders.at(-1).outer.width, side);
  }
});

test('a fixed mitre template must fit the pressed inner top even when a cut-to-fit strip would work', () => {
  const src = blockLibrary.stateOf(samples.find(s => s.slug === 'nine-patch'));
  const print = { id: 'fabricPrint', name: 'Stripe', kind: 'image', imgW: 1, imgH: 1, widthIn: 6, directional: true,
    dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=' };
  const inner = band({ ...src, fabrics: [print, ...src.fabrics] }, 4.002);
  const outer = apply(inner, borders.addBorder(inner, { width: 2, mitred: true, fabricId: print.id }, nextId));
  assert.deepEqual(production.build(outer).sewnSize.measured, { w: 24, h: 24 });
  const top = outer.layout.borders[1].own.top.id;
  const turned = reopen(apply(outer, quiltEdits.setFill(outer, [top], { rotation: 45 })));
  const guide = production.build(turned);
  assert.equal(guide.sewnSize.status, 'mismatched');
  assert.equal(guide.sewnSize.measured, undefined);
  assert.match(guide.sewnSize.mismatch.text, /fixed sewing lines of border 2/);
  assert.ok(Math.abs(guide.assembly.borders[1].cuts[2].inner - 20.004) < 1e-9);
});

test('sew-first batching cannot certify an hourglass whose seams miss despite equal area', () => {
  const { quilt, fabrics } = blockLibrary.stateOf(samples.find(s => s.slug === 'nine-patch'));
  const params = { size: 10 };
  const shapes = [{ id: 'quarter', name: 'Quarter', type: 'qst', params, points: geo.buildShape('qst', params) }];
  for (const shift of [0, 0.02]) {
    const tree = layout.emptyTree(10, 10);
    for (const [i, [x, y]] of [[5, 2.5 + shift], [7.5, 5], [5, 7.5], [2.5, 5]].entries()) {
      const id = nextId('patch');
      tree.order.push(id);
      tree.layout.centre.pieces.push({ id, shapeId: 'quarter', x, y, rotation: 90 * i,
        flipX: 1, flipY: 1, scale: 1, fabricId: fabrics[i % 2].id, fill: {} });
    }
    for (const triangles of ['cut', 'sew', 'sewAndTrim']) {
      const state = reopen({ ...tree, name: 'Hourglass', locked: false, fabrics, ...layout.view(tree, shapes),
        quilt: { ...quilt, width: 10, height: 10, sewing: { triangles } } });
      const guide = production.build(state);
      assert.equal(guide.sewnSize.status, shift ? 'unmeasured' : 'verified', triangles + ' offset ' + shift);
      if (shift) assert.ok(guide.checks.some(c => c.kind === 'overlap'));
    }
  }
});

test('the grid frame must be valid before edit, file and autosave restoration', () => {
  const src = blockLibrary.stateOf(samples.find(s => s.slug === 'pinwheel'));
  for (const damage of [{ across: 0 }, { down: 101 }, { down: undefined }, { left: -100001 }, { top: 'bad' }]) {
    const mutate = s => { Object.assign(grid(s), damage); return s; };
    const bad = mutate(structuredClone(editCore.treeOf(src)));
    assert.equal(editCore.prepare(src, editCore.changeWith(src, { tree: bad })).ok, false);
    assert.throws(() => projectFiles.readProjectFile(mutate(fileOf(src))));
    assert.throws(() => projectFiles.storedState(mutate(structuredClone(projectFiles.storageRecord(src))), src.fabrics));
  }
});

test('local offsets cannot conceal unrepresentable independent pieces or loose patches', () => {
  const src = repeat(samples.find(s => s.slug === 'pinwheel'), 2);
  const independent = apply(src, quiltEdits.unlinkPieces(src, Object.values(grid(src).cells[1].ids), nextId));
  const loose = band(blockLibrary.stateOf(samples.find(s => s.slug === 'nine-patch')), 4);
  for (const project of [independent, loose]) {
    const tree = structuredClone(editCore.treeOf(project));
    const c = tree.layout.centre;
    const piece = project === independent ? grid(tree).cells[1].pieces[0] : { ...project.blocks[0].parts[0], id: nextId('loose') };
    piece.x = -100001;
    if (project === loose) {
      c.pieces.push(piece);
      tree.order.push(piece.id);
    }
    const result = editCore.prepare(project, editCore.changeWith(project, { tree }));
    assert.equal(result.ok, false);
    assert.match(result.message, /too far/);
  }
});

test('a new construction referring to an absent part cannot silently turn freeform during an edit', () => {
  const state = sampler(), tree = structuredClone(editCore.treeOf(state));
  tree.blocks.find(b => b.construction).construction.units[0].partIds[0] = 'missing';
  const result = editCore.prepare(state, editCore.changeWith(state, { tree }));
  assert.equal(result.ok, false);
  assert.match(result.message, /sewing unit/);
  reopen(state);
});
