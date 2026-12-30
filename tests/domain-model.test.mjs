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
import { cuttingPage } from '../js/cutting-page.js';
import { draftAssembly } from '../js/draft-assembly.js';
import { editCore } from '../js/edit-core.js';
import { edgeFit } from '../js/edge-fit.js';
import { featureBlock } from '../js/feature-block.js';
import { gridEdits } from '../js/grid-edits.js';
import { layout } from '../js/layout.js';
import { piecedBorders } from '../js/pieced-borders.js';
import { production } from '../js/production.js';
import { productionCuts } from '../js/production-cuts.js';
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
function sampler(side = 48) {
  const base = blockLayouts.sampler(samples, sampleQuiltFiles).state;
  return blockLayouts.framedSampler(base, blockLayouts.samplerFrames.find(frame => frame.side === side), sampleQuiltFiles);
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

test('a detached piano key saved as a drawing still exceeds a 5-inch charm and needs half a yard', () => {
  const block = blockLibrary.stateOf(samples.find(s => s.slug === 'patchwork-squares'));
  const centre = apply(block, resizeDesign.resize(block, 36));
  centre.fabrics.push({ id: 'blue', name: 'Blue', kind: 'color', color: '#2277aa', boughtAs: 'charm' });
  centre.quilt.onHand = { blue: { unit: 'charm', amount: 32 } };
  const accentId = centre.fabrics[0].id;
  const keys = apply(centre, piecedBorders.change(centre, { width: 4.5, style: 'keys', direction: 'clockwise',
    replace: false, fabricId: 'blue', accentId, cornerId: accentId }, nextId));
  const resized = reopen(apply(keys, resizeDesign.resize(keys, 45.04)));
  const loose = reopen(apply(resized, borders.unlinkBorder(resized, 0, nextId)));
  const key = loose.pieces.find(p => p.fabricId === 'blue');
  const { name, points } = loose.shapes.find(s => s.id === key.shapeId);
  const drawn = reopen(apply(loose, quiltEdits.replaceShape(loose, key.shapeId, { name, type: 'custom', params: null, points })));
  for (const state of [loose, drawn]) {
    const guide = production.build(state), blue = guide.fabrics.find(f => f.fabricId === 'blue');
    assert.equal(guide.sewnSize.status, 'verified');
    assert.deepEqual(blue.rows.map(row => row.count), [32]);
    const { cutW, cutH, trimTo } = blue.rows[0].recipe;
    assert.deepEqual([cutW, cutH], [5.125, 2.875]);
    assert.ok(Math.abs(trimTo[0] - 5.004) < 1e-12 && Math.abs(trimTo[1] - 2.752) < 1e-12);
    // Seven per strip, so five strips use 14⅜ inches before waste.
    assert.deepEqual([blue.amount.unit, blue.amount.usedInches, blue.buy.toBuy], ['yd', 14.375, 0.5]);
  }
});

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

test('both readers distinguish an unsupported format from a damaged Format 3 record', () => {
  const start = sampler();
  const unsupported = error => error instanceof projectFiles.UnsupportedFormat && Boolean(error.message);
  assert.throws(() => projectFiles.readProjectFile({ ...fileOf(start), version: 99 }), unsupported);
  const record = { ...projectFiles.storageRecord(start), version: 99 };
  assert.throws(() => projectFiles.storedState(record, start.fabrics), unsupported);
});

test('a damaged placement must not turn into a plausible but incomplete quilt in either reader', () => {
  const start = sampler(), source = fileOf(start);
  const cell = p => grid(p).cells[0];
  const mutations = {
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

function nineAt37(arrangement) {
  const nine = blockLibrary.stateOf(samples.find(e => e.slug === 'nine-patch'));
  const options = arrangement === 'onPoint' ? { setting: arrangement } : { layout: arrangement };
  let state = apply(nine, blocks.changeBlocks(nine, grid(nine).id, { across: 3, down: 2, ...options }, nextId));
  if (arrangement !== 'straight') {
    const copy = Object.values(grid(state).cells[4].ids);
    state = apply(state, quiltEdits.flip(state, copy, 'h'));
  }
  return reopen(apply(state, resizeDesign.resize(state, 37)));
}

test('turning a linked square in any copy keeps its centre, draft and piecing chart through resize', () => {
  for (const arrangement of ['straight', 'turned', 'onPoint']) {
    const start = nineAt37(arrangement), [block] = start.blocks, [corner] = block.parts;
    if (arrangement === 'straight') assert.deepEqual([corner.x, corner.y], [37 / 18, 37 / 18]);
    for (const { copy, ids } of grid(start).cells) {
      const id = ids[corner.id], rotation = copy.flipX === copy.flipY ? 90 : 270;
      const turned = reopen(apply(start, quiltEdits.rotate(start, [id], 90)));
      assert.deepEqual(turned.blocks[0].parts[0], { ...corner, rotation });
      const larger = reopen(apply(turned, resizeDesign.resize(turned, 50)));
      for (const state of [turned, larger]) {
        assert.deepEqual(state.blocks[0].construction, block.construction);
        assert.ok(blockDraft.read(state.blocks[0], state.shapes));
        assert.match(String(draftAssembly.html(state, production.build(state), 0.25)), /9 squares/);
      }
    }
  }
});

test('turning or mirroring a complete Ohio Star quarter-square unit keeps the chart across copies', () => {
  const star = blockLibrary.stateOf(samples.find(e => e.slug === 'ohio-star'));
  const repeated = apply(star, blocks.changeBlocks(star, grid(star).id, { across: 3, down: 2 }, nextId));
  const start = reopen(apply(repeated, resizeDesign.resize(repeated, 35)));
  const { construction } = start.blocks[0], unit = construction.units[1];
  assert.equal(unit.partIds.length, 4);
  for (const cell of grid(start).cells) {
    const ids = unit.partIds.map(id => cell.ids[id]);
    for (const turn of [-90, 90, 180, 'h', 'v']) {
      const edit = typeof turn === 'string' ? quiltEdits.flip : quiltEdits.rotate;
      const next = reopen(apply(start, edit(start, ids, turn)));
      const expected = structuredClone(construction);
      if (typeof turn === 'string') {
        const [top, right, bottom, left] = unit.partIds;
        expected.units[1].partIds = [top, left, bottom, right];
      }
      assert.deepEqual(next.blocks[0].construction, expected);
      assert.match(String(draftAssembly.html(next, production.build(next), 0.25)), /Ohio Star/);
      const resized = reopen(apply(next, resizeDesign.resize(next, 50)));
      assert.deepEqual(resized.blocks[0].construction, expected);
    }
  }
});

function detachedStar(width) {
  const star = blockLibrary.stateOf(samples.find(s => s.slug === 'ohio-star'));
  const pair = apply(star, blocks.changeBlocks(star, grid(star).id, { across: 2, down: 1 }, nextId));
  const resized = width === pair.quilt.width ? pair : apply(pair, resizeDesign.resize(pair, width));
  const ids = Object.values(grid(resized).cells[1].ids);
  return { ids, state: reopen(apply(resized, quiltEdits.unlinkPieces(resized, ids, nextId))) };
}

test('a detached Ohio Star keeps its draft and fits the grid after a turn, Undo, Redo and enlargement', () => {
  const { ids, state } = detachedStar(15.75);
  assert.equal(ids.length, 21);
  const check = (current, side) => {
    const entry = blockLibrary.fromSelection(current, ids);
    const [saved] = blockLibrary.fromFile(blockLibrary.toFile(entry));
    assert.deepEqual([saved.width, saved.height], [side, side]);
    const draft = blockDraft.read(saved.clipboard.blocks[0], saved.clipboard.shapes);
    assert.equal(draft.across, 3);
    assert.equal(draft.cells.filter(c => c.type === 'qst').length, 4);
    const placed = reopen(apply(current, gridEdits.place(current, grid(current).id, 0, saved, nextId)));
    for (const quilt of [current, placed]) assert.equal(production.build(quilt).sewnSize.status, 'verified');
  };
  check(state, 7.875);
  const history = projectHistory.create(state);
  history.reset();
  const before = fileOf(state);
  Object.assign(state, apply(state, quiltEdits.rotate(state, ids, 90)));
  assert.ok(history.record());
  const after = fileOf(state);
  for (const [step, file] of [[history.undo, before], [history.redo, after]]) {
    const { applied, entry } = step();
    assert.ok(applied);
    Object.assign(state, entry, layout.view(entry, entry.shapes));
    assert.deepEqual(fileOf(state), file);
    check(reopen(state), 7.875);
  }
  check(reopen(apply(state, resizeDesign.resize(state, 96))), 48);
});

test('inverse turns and reflections preserve every detached patch and the enlarged sewing plan', () => {
  for (const width of [15.75, 24]) {
    const { ids, state } = detachedStar(width);
    const patches = state => grid(state).cells[1].pieces;
    const enlarged = state => requirements(reopen(apply(state, resizeDesign.resize(state, 96))), 0.25, 'sewAndTrim');
    const expected = enlarged(state);
    assert.equal(expected.status, 'verified');
    for (const op of [90, 'h', 'v']) {
      let current = state;
      const edit = op === 90 ? quiltEdits.rotate : quiltEdits.flip;
      for (let i = 0; i < (op === 90 ? 4 : 2); i++) current = reopen(apply(current, edit(current, ids, op)));
      assert.deepEqual(patches(current), patches(state));
      assert.deepEqual(enlarged(current), expected);
    }
  }
});

test('dragging a detached group out and back preserves its source units through reopen', () => {
  const { ids, state } = detachedStar(15.75);
  const moved = reopen(apply(state, quiltEdits.moveBy(state, ids, -1, 0)));
  const back = reopen(apply(moved, quiltEdits.moveBy(moved, ids, 1, 0)));
  assert.deepEqual(grid(back).cells[1].pieces, grid(state).cells[1].pieces);
  const saved = blockLibrary.fromSelection(back, ids);
  assert.equal(blockDraft.read(saved.clipboard.blocks[0], saved.clipboard.shapes).across, 3);
  assert.ok(gridEdits.place(back, grid(back).id, 0, saved, nextId).ok);
});

test('a genuinely oversize detached block still fails grid placement', () => {
  const { ids, state } = detachedStar(15.75);
  const edge = grid(state).cells[1].pieces.find(p => p.x === 6.5625);
  const wider = reopen(apply(state, quiltEdits.moveBy(state, [edge.id], 0.00005, 0, { exact: true })));
  const saved = blockLibrary.fromSelection(wider, ids);
  assert.equal(saved.width, 7.87505);
  const placement = gridEdits.place(wider, grid(wider).id, 0, saved, nextId);
  assert.equal(placement.ok, false);
  assert.match(placement.message, /to fit this grid/);
});

test('linked flips keep the centre and a real displacement follows the copy axes', () => {
  const diagonal = 0.125 / Math.SQRT2;
  for (const [arrangement, index, right, dx, dy] of [
    ['straight', 2, 0.0001, 0.0001, 0],
    ['turned', 1, 0.125, 0, -0.125],
    ['onPoint', 0, 0.125, diagonal, -diagonal],
    ['onPoint', 4, 0.125, -diagonal, diagonal],
  ]) {
    const start = nineAt37(arrangement), centre = start.blocks[0].parts[4];
    const id = grid(start).cells[index].ids[centre.id];
    const flipped = reopen(apply(start, quiltEdits.flip(start, [id], 'h')));
    const mirror = flipped.blocks[0].parts[4];
    assert.deepEqual([mirror.x, mirror.y, mirror.flipX], [centre.x, centre.y, -1]);
    assert.ok(blockDraft.read(flipped.blocks[0], flipped.shapes));
    const moved = reopen(apply(start, quiltEdits.moveBy(start, [id], right, 0)));
    const part = moved.blocks[0].parts[4];
    assert.ok(Math.abs(part.x - (centre.x + dx)) < 1e-12);
    assert.ok(Math.abs(part.y - (centre.y + dy)) < 1e-12);
    assert.equal(moved.blocks[0].construction, undefined);
  }
});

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
function snowball({ adjacent = true, shift = 0, leg = 2.5, tip = leg } = {}) {
  const width = adjacent ? 20 : 10;
  const far = 10 - leg;
  const tree = layout.emptyTree(width, 10);
  const { quilt, fabrics } = blockLibrary.stateOf(samples.find(b => b.slug === 'nine-patch'));
  const shapes = [
    { id: 'snow', name: 'Snowball', type: 'custom', params: null,
      points: [[tip,0],[far,0],[10,leg],[10,far],[far,10],[leg,10],[0,far],[0,leg]] },
    ...[leg, 10].map((size, i) => ({ id: 'h' + i, name: 'Half ' + i, type: 'hst', params: { size },
      points: geo.buildShape('hst', { size }) })),
  ];
  function patch(shapeId, x, y, rotation, cloth = 1) {
    const id = nextId('patch');
    tree.order.push(id);
    tree.layout.centre.pieces.push({ id, shapeId, x, y, rotation, flipX: 1, flipY: 1, scale: 1, fabricId: fabrics[cloth].id, fill: {} });
  }
  patch('snow', 5, 5, 0, 0);
  [[shift,0],[far,0],[far,far],[0,far]].forEach(([x,y], i) => patch('h0', x + leg / 2, y + leg / 2, i * 90));
  if (adjacent) {
    patch('h1', 15, 5, 0, 0);
    patch('h1', 15, 5, 180);
  }
  return reopen({ ...tree, name: 'Snowball', locked: false, fabrics, ...layout.view(tree, shapes),
    quilt: { ...quilt, width, height: 10, sewing: { triangles: 'sew' }, copies: adjacent ? 8 : 1 } });
}

test('an oversized custom Snowball supplies all eight sewing-line corners for hand drafting', () => {
  const state = snowball({ adjacent: false });
  state.quilt.sewing = { triangles: 'cut' };
  const guide = production.build(state);
  const pattern = guide.checks.find(c => c.kind === 'template');
  assert.equal(guide.sewnSize.status, 'verified');
  assert.match(pattern.text, /mark each point/);
  assert.equal(pattern.text.split(' → ').length, 8);
  assert.match(pattern.text, /Add the stated seam allowance/);
});

test('a nearby Snowball corner can suggest a batch but cannot certify a seam or an exact size', () => {
  const target = { width: 24, height: 24 };
  const border = { across: 2, down: 2, width: 2, gap: 0 };
  for (const shift of [0, 0.01, 0.03]) {
    const raw = snowball({ adjacent: false, shift });
    const linked = apply(raw, blocks.repeat(raw, raw.order, { name: 'Snow', across: 2, down: 2 }, nextId));
    for (const triangles of ['cut', 'sew', 'sewAndTrim']) {
      const state = reopen({ ...linked, quilt: { ...linked.quilt, sewing: { triangles } } });
      const { sewnSize, sewing } = production.build(state);
      const label = triangles + ' offset ' + shift;
      if (triangles !== 'cut') assert.equal(sewing.groups.find(g => g.set === 'corners').needed, 4, label);
      assert.equal(sewnSize.status, shift ? 'unmeasured' : 'verified', label);
      assert.deepEqual(sewnSize.measured, shift ? undefined : { w: 20, h: 20 }, label);
      const { choices } = targetSize.find(state, target);
      assert.equal(choices.some(c => c.width === 2 && c.gap === 0), !shift, label);
      if (shift) assert.deepEqual(choices, [], label);
      assert.equal(targetSize.change(state, border, {}, nextId).ok, !shift, label);
    }
  }
});

test('both Snowball seam endpoints and the cut corner legs must fit even when the outside edges line up', () => {
  for (const [change, expected] of [
    [{ tip: 2.5001 }, 'verified'],    // Drawing precision.
    [{ tip: 2.502 }, 'unmeasured'],   // Only one end of the base diagonal moves.
    [{ leg: 2.504 }, 'unmeasured'],   // Both drawings agree, but the cut snaps to 2½″.
  ]) {
    const state = snowball({ adjacent: false, ...change });
    for (const triangles of ['cut', 'sew', 'sewAndTrim']) {
      const { sewnSize } = productionCuts.analyze(state, undefined, { triangles });
      assert.equal(sewnSize.status, expected, triangles + ' ' + JSON.stringify(change));
    }
  }
});

test('a thin template must meet the whole panel seam before its box can supply a finished size', () => {
  const { quilt, fabrics } = blockLibrary.stateOf(samples.find(s => s.slug === 'nine-patch'));
  for (const short of [0, 1 / 16, 1 / 8]) {
    const tree = layout.emptyTree(36, 12.5);
    const shapes = [];
    function patch(type, params, y) {
      const id = nextId('patch'), shapeId = nextId('shape');
      shapes.push({ id: shapeId, name: type, type, params, points: geo.buildShape(type, params) });
      tree.order.push(id);
      tree.layout.centre.pieces.push({ id, shapeId, x: 18, y, rotation: 0,
        flipX: 1, flipY: 1, scale: 1, fabricId: fabrics[0].id, fill: {} });
    }
    patch('rectangle', { w: 36, h: 12 }, 6);
    patch('trapezoid', { top: 36 - short, bottom: 36, h: 0.5 }, 12.25);
    const state = reopen({ ...tree, name: 'Band', locked: false, fabrics, ...layout.view(tree, shapes),
      quilt: { ...quilt, width: 36, height: 12.5 } });
    const { sewnSize } = production.build(state);
    assert.equal(sewnSize.status, short ? 'unmeasured' : 'verified');
    assert.deepEqual(sewnSize.measured, short ? undefined : { w: 36, h: 12.5 });
    assert.equal(sewnSize.edges.bottom.status, short ? 'unmeasured' : 'verified');
  }
});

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

test('adding, changing and removing sashing preserves exact repeats and restores border progress', () => {
  const original = sampler(44);
  const state = apply(original, resizeDesign.resize(original, 32));
  const borderIds = new Set(Object.values(state.layout.borders[0].own).map(slot => slot.id));
  const strips = project => production.build(project).fabrics.flatMap(f => f.rows)
    .filter(row => row.pieceIds.some(id => borderIds.has(id)));
  const rows = strips(state);
  assert.equal(rows.length, 2);
  const cutDone = Object.fromEntries(rows.map(row => [row.key, row.tick.count]));
  const saved = reopen({ ...state, quilt: { ...state.quilt, cutDone } });
  function check(project, repeats) {
    // Three 12″ cells scale by 32/44. The two intervening gaps grow independently.
    const span = 36 * 32 / 44 + 2 * (grid(project).sashing?.width || 0);
    assert.ok(Math.abs(project.layout.centre.width - span) < 1e-12);
    assert.ok(Math.abs(project.layout.centre.height - span) < 1e-12);
    const spec = { width: 4, style: 'sawtooth' };
    const fit = piecedBorders.change(project, spec, nextId);
    assert.ok(fit.ok, fit.message);
    assert.deepEqual([fit.across, fit.down], [repeats, repeats]);
    for (const delta of [-1 / 64, 1 / 64]) {
      const centre = { ...project.layout.centre, width: span + delta };
      const shifted = reopen({ ...project, layout: { ...project.layout, centre } });
      const refused = piecedBorders.change(shifted, spec, nextId);
      assert.equal(refused.ok, false);
      assert.match(refused.message, /left over/);
    }
  }
  for (const cornerstones of [false, true]) {
    const added = reopen(apply(saved, borders.addSashing(saved, { width: 2, cornerstones }, nextId)));
    check(added, 9);
    assert.ok(strips(added).every(row => !row.tick.ticked));
    const changed = reopen(apply(added, borders.changeSashing(added, grid(added).id, { width: 4 }, nextId)));
    check(changed, 10);
    const removed = reopen(apply(changed, borders.removeSashing(changed, grid(changed).id)));
    check(removed, 8);
    assert.deepEqual(strips(removed).map(row => [row.key, row.tick.ticked]), rows.map(row => [row.key, true]));
  }
});

test('snaps remove subtraction noise but keep fractional motion to a patch or grid', () => {
  const quilt = { width: 52, height: 52, snapPieces: true, snapGrid: true, snapStep: 0.5 };
  const movingPts = [[47 + 2 / 7, 1 / 3]];
  const bounds = geo.bounds(movingPts);
  const targets = geo.snapTargets([[48 + 2 / 7, 1]]);
  const corner = quiltEdits.snapMove(quilt, { movingPts, bounds, targets }, 0.98, 0.68, 0.15);
  assert.equal(corner.exact, true);
  assert.equal(corner.dx, 1);
  assert.ok(Math.abs(corner.dy - 2 / 3) < 1e-13);
  const step = quiltEdits.snapMove(quilt, { movingPts, bounds, targets }, 0.71, 0.12, 0.15);
  assert.equal(step.exact, true);
  assert.ok(Math.abs(step.dx - 5 / 7) < 1e-13);
  assert.ok(Math.abs(step.dy - 1 / 6) < 1e-13);
});

function onPointNinePatch() {
  const nine = blockLibrary.stateOf(samples.find(s => s.slug === 'nine-patch'));
  const repeated = apply(nine, blocks.changeBlocks(nine, grid(nine).id,
    { across: 3, down: 3, setting: 'onPoint', triangleFabricId: nine.fabrics[0].id }, nextId));
  const sized = apply(repeated, resizeDesign.resize(repeated, 52));
  return reopen({ ...sized, quilt: { ...sized.quilt, fabricWidth: 60, backingOverage: 4 } });
}

// A 52″ top with two 4″ margins fits exactly across the bolt. A real
// displacement on both axes needs two lengths rounded up to the next ⅛″.
function checkBacking(state, excess) {
  const { finishing, sewnSize } = production.build(reopen(state));
  const { panels, panelLength, yards } = finishing.backing.standard;
  assert.deepEqual([panels, panelLength, yards, finishing.batting.size.name],
    excess ? [2, 60.125, 3.5, 'Twin'] : [1, 60, 1.75, 'Throw']);
  if (!excess) {
    assert.equal(sewnSize.status, 'verified');
    assert.deepEqual(sewnSize.measured, { w: 52, h: 52 });
  }
}

test('typing Left and Top uses the exact 26/3″ corner of the on-point grid', () => {
  const start = onPointNinePatch();
  const off = apply(start, quiltEdits.moveBy(start, start.order, -1, -1, { exact: true }));
  const left = apply(off, quiltEdits.moveTo(off, off.order, 0, null));
  assert.deepEqual([grid(left).left, grid(left).top], [0, -1]);
  const returned = apply(left, quiltEdits.moveTo(left, left.order, null, 0));
  const nudged = apply(off, quiltEdits.moveBy(off, off.order, 1, 1, { exact: true }));
  assert.deepEqual(fileOf(returned), fileOf(start));
  assert.deepEqual(fileOf(returned), fileOf(nudged));
  checkBacking(returned, false);
  const placed = apply(off, quiltEdits.moveTo(off, off.order, 0.00004, 0.00004));
  assert.deepEqual([grid(placed).left, grid(placed).top], [0.00004, 0.00004]);
  checkBacking(placed, true);
});

test('pasting linked and detached on-point blocks grows the centre only for real excess', () => {
  const linked = onPointNinePatch();
  const loose = apply(linked, blocks.unlinkGrid(linked, grid(linked).id, nextId));
  const blank = { ...linked, ...layout.emptyTree(52, 52), shapes: [], pieces: [], fabrics: [] };
  for (const source of [linked, loose]) {
    const local = apply(source, quiltEdits.paste(source, source.pieces, { corner: [0, 0] }, nextId));
    assert.deepEqual(layout.productionSize(local), { width: 52, height: 52 });
    const clip = quiltEdits.clipboardOf(source, source.order);
    for (const offset of [0, 0.00004]) {
      const pasted = apply(blank, quiltEdits.paste(blank, clip, { corner: [offset, offset] }, nextId));
      assert.equal(pasted.pieces.length, source.pieces.length);
      assert.equal(pasted.blocks.length, source.blocks.length);
      assert.deepEqual(layout.productionSize(pasted), { width: 52 + offset, height: 52 + offset });
      checkBacking(pasted, offset > 0);
    }
  }
});

test('an incomplete top keeps a real overhang smaller than a canvas mark', () => {
  const linked = onPointNinePatch();
  const loose = apply(linked, blocks.unlinkGrid(linked, grid(linked).id, nextId));
  const topLeft = linked.pieces.find(p => p.origin.slot === 'corner:topLeft').id;
  const open = apply(loose, quiltEdits.removePieces(loose, [loose.order[0]]));
  for (const offset of [0, 0.00004]) {
    const placed = reopen(apply(open, quiltEdits.moveBy(open, open.order, offset, offset, { exact: true })));
    const { finishing, sewnSize } = production.build(placed);
    assert.equal(sewnSize.status, 'unmeasured');
    assert.deepEqual(finishing.box, { w: 52 + offset, h: 52 + offset });
    assert.equal(finishing.backing.standard.panels, offset ? 2 : 1);
    // A proposed X belongs to the preview. Its unchanged Y still belongs
    // to the source. The top-left setting triangle has two 26/3″ legs.
    const corner = placed.pieces.find(p => p.id === topLeft);
    const proposal = { ...corner, x: 13 / 3 + 1 / 32 };
    const box = layout.placedGeometry(placed, [proposal]).bounds();
    assert.ok(Math.abs(box.minX - 1 / 32) < 1e-12);
    assert.ok(Math.abs(box.minY - offset) < 1e-12);
  }
});

test('restoring a typed finished size restores panel count, progress and exact border repeats', () => {
  const original = sampler(44);
  for (const side of [28, 32]) {
    const resized = apply(original, resizeDesign.resize(original, side));
    const ids = new Set(Object.values(resized.layout.borders[0].own).map(slot => slot.id));
    const borderRows = guide => guide.fabrics.flatMap(f => f.rows).filter(r => r.pieceIds.some(id => ids.has(id)));
    const quilt = { ...resized.quilt, fabricWidth: side + 8, backingOverage: 4 };
    const before = production.build({ ...resized, quilt });
    const cutDone = Object.fromEntries(borderRows(before).map(r => [r.key, r.tick.count]));
    let state = reopen({ ...resized, quilt: { ...quilt, cutDone } });
    for (const key of ['width', 'height']) {
      for (const value of [side + 0.5, side]) state = apply(state, quiltEdits.canvasSize(state, { [key]: value }));
    }
    state = reopen(state);
    const guide = production.build(state), { backing, batting } = guide.finishing;
    assert.equal(guide.sewnSize.status, 'verified');
    assert.deepEqual(guide.sewnSize.measured, { w: side, h: side });
    assert.equal(backing.standard.panels, 1);
    assert.equal(backing.standard.yards, Math.ceil((side + 8) / 9) / 4);
    assert.deepEqual([batting.w, batting.h], [side + 8, side + 8]);
    assert.deepEqual(borderRows(guide).map(r => [r.key, r.tick.ticked]), borderRows(before).map(r => [r.key, true]));
    const spec = { width: 4, style: 'sawtooth' };
    const fit = piecedBorders.change(state, spec, nextId);
    assert.ok(fit.ok, fit.message);
    assert.deepEqual([fit.across, fit.down], [side / 4, side / 4]);
    for (const delta of [-1 / 64, 1 / 64]) {
      const shifted = apply(state, quiltEdits.canvasSize(state, { width: side + delta }));
      assert.equal(piecedBorders.change(shifted, spec, nextId).ok, false);
    }
  }
});

test('backing at a panel boundary follows the same precise top before and after unlinking', () => {
  const original = sampler(44);
  for (const [width, sash] of [[28, 2], [31.99996, 0], [32, 0], [32.00004, 0]]) {
    const resized = apply(original, resizeDesign.resize(original, width));
    const linked = sash ? apply(resized, borders.addSashing(resized, { width: sash }, nextId)) : resized;
    const loose = apply(linked, borders.unlinkBorder(linked, 0, nextId));
    const span = width + 2 * sash;
    for (const project of [linked, loose]) {
      const state = reopen({ ...project, quilt: { ...project.quilt, fabricWidth: 40, backingOverage: 4 } });
      const { sewnSize, finishing } = production.build(state);
      assert.equal(sewnSize.status, 'verified');
      assert.deepEqual(sewnSize.measured, { w: span, h: span });
      assert.equal(state.quilt.width, 32);
      // With two 4″ margins, 32″ fits on one 40″ panel. Any real excess needs two.
      const panel = span > 32 ? 40.125 : 40;
      assert.deepEqual([finishing.batting.w, finishing.batting.h], [panel, panel]);
      const { panels, panelLength, yards } = finishing.backing.standard;
      assert.deepEqual([panels, panelLength, yards], span > 32 ? [2, panel, 2.25] : [1, panel, 1.25]);
    }
  }
});

test('an unverified top still needs backing for its full span and the available bolt width', () => {
  const original = sampler(44);
  // Remove one patch so the backing estimate uses the canvas.
  const open = apply(original, quiltEdits.removePieces(original, [original.order[0]]));
  for (const [width, fabricWidth, need, panels] of [
    [32 + 1e-14, 40, 40, 1], [32 + 1e-8, 40, 40.125, 2],
    [32, 40 - 1e-14, 40, 1], [32, 39.99999, 40, 2],
  ]) {
    const resized = apply(open, resizeDesign.resize(open, width));
    const state = reopen({ ...resized, quilt: { ...resized.quilt, fabricWidth, backingOverage: 4 } });
    const { sewnSize, finishing } = production.build(state);
    assert.equal(sewnSize.status, 'unmeasured');
    assert.equal(finishing.backing.needW, need);
    assert.equal(finishing.backing.standard.panels, panels);
  }
});

test('an exact target can differ from the displayed size at the last decimal', () => {
  const single = blockLibrary.stateOf(samples.find(s => s.slug === 'nine-patch'));
  const scaled = reopen(apply(single, resizeDesign.resize(single, 12.00004)));
  const [choice] = targetSize.options(scaled, { width: 14.00004, height: 14.00004 });
  assert.equal(choice?.width, 1);
  assert.deepEqual(targetSize.options(scaled, { width: 14, height: 14 }), []);
  assert.equal(targetSize.change(scaled, { ...choice, targetWidth: 14 }, {}, nextId).ok, false);
});

const band = (state, width, endWidth = width) =>
  apply(state, borders.addBorder(state, { width, endWidth, fabricId: state.fabrics[0].id }, nextId));

function looseSample(slug) {
  const { opened } = projectFiles.readProjectFile(structuredClone(sampleQuiltFiles.files[slug]));
  return reopen({ ...opened, ...opened.tree, ...layout.view(opened.tree, opened.shapes) });
}

for (const [slug, width, height] of [
  ['irish-chain-on-point', 30 * Math.SQRT2, 30 * Math.SQRT2],
  ['tumbling-blocks', 20 * Math.sqrt(3), 36],
]) {
  test(slug + ' checks all four pressed edges and carries them through two borders', () => {
    const sample = looseSample(slug);
    const guide = production.build(sample);
    for (const print of [false, true]) {
      const page = cuttingPage.guideHtml(guide, sample, () => '', { print });
      assert.match(page, /Centre target/);
      assert.match(page, /Match the seam intersections/);
      assert.doesNotMatch(page, /CUTS BY BLOCK AND FABRIC/);
      if (slug === 'irish-chain-on-point') assert.match(page, /straight grain on the outside/);
      else {
        assert.match(page, /trim each strip to 2\.2321″/);
        for (const ref of ['A2', 'B1', 'C1']) assert.ok(page.includes(ref));
      }
    }
    const top = production.build(reopen(band(band(sample, 2), 1.5)));
    assert.equal(top.sewnSize.status, 'verified');
    for (const [edge, size] of Object.entries({ top: width, bottom: width, left: height, right: height })) {
      const run = top.sewnSize.edges[edge];
      assert.equal(run.status, 'verified');
      assert.ok(Math.abs(run.unfinished - (size + 0.5)) < 0.0001);
    }
    assert.ok(Math.abs(top.sewnSize.measured.w - (width + 7)) < 0.0001);
    assert.ok(Math.abs(top.sewnSize.measured.h - (height + 7)) < 0.0001);
    assert.equal(top.assembly.borders.length, 2);
    assert.equal(top.assembly.centre.unfinishedWidth, top.sewnSize.edges.top.unfinished);
  });

  test(slug + ' refuses a hole, a duplicate and a shifted interior seam with an intact perimeter', () => {
    const sample = looseSample(slug);
    const { pieces } = sample;
    const mid = pieces.find(p => Math.abs(p.x - width / 2) < 4 && Math.abs(p.y - height / 2) < 4);
    assert.ok(mid);
    for (const patches of [
      pieces.filter(p => p !== mid),
      [...pieces, { ...mid, id: nextId('extra') }],
      pieces.map(p => p === mid ? { ...p, y: p.y + 1 / 64 } : p),
    ]) {
      const { sewnSize } = productionCuts.analyze({ ...sample, pieces: patches });
      assert.equal(sewnSize.status, 'unmeasured');
      assert.equal(sewnSize.measured, undefined);
    }
  });
}

test('on-point trim targets survive near-ruler sizes, unlinking, files and autosave', () => {
  const slug = 'irish-chain-on-point';
  const start = blockLibrary.stateOf(samples.find(s => s.slug === slug));
  const linked = apply(start, blocks.changeBlocks(start, grid(start).id,
    { across: 3, down: 3, setting: 'onPoint', triangleFabricId: start.fabrics[0].id }, nextId));
  for (const src of [looseSample(slug), linked, apply(linked, blocks.unlinkGrid(linked, grid(linked).id, nextId))]) {
    for (const width of [45, 48.01, 96]) {
      const resized = reopen(apply(src, resizeDesign.resize(src, width)));
      const { sewnSize, cut } = productionCuts.analyze(resized);
      assert.equal(sewnSize.status, 'verified', String(width));
      assert.equal(sewnSize.measured.w, width);
      const settings = cut.rows.filter(r => r.recipe.kind === 'square-cut');
      assert.equal(settings.length, 2);
      for (const { recipe } of settings) {
        const target = width / (recipe.diagonal === 'once' ? 6 : 3);
        assert.ok(Math.abs(recipe.finished[0] - target) < 0.0002);
      }
    }
  }
});

test('matching the midpoint cannot hide a gap at the end of a diagonal seam', () => {
  // The lower left corner is shared. The upper right tips separate by
  // 2√2 × d while each outer side stays close to the intended perimeter.
  for (const [d, expected] of [[0.0001, 'verified'], [0.0003, 'unmeasured']]) {
    const shapes = [
      { id: 'a', type: 'custom', points: [[0, d], [4 - d, 0], [0, 4 + d]] },
      { id: 'b', type: 'custom', points: [[4, 4 - d], [4 + d, 0], [0, 4 - d]] },
    ];
    const pieces = shapes.map(({ id }, i) => {
      const centre = 2 + (i ? d : -d) / 2;
      return { id, shapeId: id, x: centre, y: centre, scale: 1, rotation: 0, flipX: 1, flipY: 1 };
    });
    const state = { quilt: { width: 4, height: 4 }, pieces, shapes, fabrics: [] };
    assert.equal(productionCuts.analyze(state).sewnSize.status, expected);
  }
});

test('diamond verification needs the printed trim width on both perpendicular axes', () => {
  const sample = looseSample('tumbling-blocks');
  const { cut, settings } = productionCuts.analyze(sample);
  const row = cut.rows.find(r => r.recipe.name === 'diamond');
  const original = row.recipe;
  assert.equal(original.cutH, 2.25);
  assert.ok(Math.abs(original.trimStrip - (Math.sqrt(3) + 0.5)) < 1e-9);
  const tick = production.rowKey(row, settings);
  for (const change of [{ trimStrip: undefined }, { trimStrip: original.trimStrip + 0.0007 },
    { spacing: 2.125 }, { cutH: 2.125 }]) {
    row.recipe = { ...original, ...change };
    if ('trimStrip' in change) assert.notEqual(production.rowKey(row, settings), tick);
    assert.equal(edgeFit.analyze(sample, settings, cut).sewnSize.status, 'unmeasured');
  }
});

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

const print = { id: 'fabricPrint', name: 'Stripe', kind: 'image', imgW: 1, imgH: 1, widthIn: 6, directional: true,
  dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=' };

test('edit and file boundaries require string tags even for a one-element array', () => {
  const state = blockLibrary.stateOf(samples.find(s => s.slug === 'nine-patch'));
  const square = state.shapes.find(s => s.type === 'square');
  const before = fileOf(state);
  const shape = { ...square, type: ['square'] };
  assert.equal(geo.isBuiltInType(shape.type), false);
  assert.equal(editCore.prepare(state, quiltEdits.replaceShape(state, square.id, shape)).ok, false);
  const fabric = { ...print, kind: ['image'] };
  assert.equal(editCore.prepare(state, editCore.changeWith(state, { fabrics: [fabric] })).ok, false);
  assert.throws(() => recordChecks.editedFabric(print, { kind: ['image'] }), TypeError);
  const file = fileOf(state);
  file.fabrics.push(fabric);
  const { opened, repairs } = projectFiles.readProjectFile(file);
  assert.equal(repairs.picturesLost, 1);
  assert.equal(opened.fabrics.at(-1).kind, 'color');
  assert.deepEqual(fileOf(state), before);
});

test('sending a congruent template to the back preserves precuts, printed stock and progress', () => {
  const { quilt, fabrics } = blockLibrary.stateOf(samples.find(s => s.slug === 'nine-patch'));
  const shapes = [
    [[0, 0], [2.5, 0], [0, 1.875]],
    [[1.125, 0], [3.125, 1.5], [0, 1.5]],
  ].map((points, i) => ({ id: 's' + i, name: 'Triangle', type: 'custom', params: null, points }));
  // The long side of these congruent triangles runs along different axes.
  // With half-inch seams, only the first drawing fits a 5″ square. At
  // 82%, the second drawing also fits the 2½″ strip, but no frame fits both.
  for (const [scale, unit, blanks] of [
    [1, 'yd', [[4.5, 3.375], [4.5, 3.375]]],
    [0.82, 'jellyRoll', [[4.125, 3.125], [5.125, 2.5]]],
  ]) {
    const tree = layout.emptyTree(5.625, 1.875);
    tree.layout.centre.pieces = shapes.map(({ id }, i) => ({
      id: 'p' + i, shapeId: id, x: i ? 4.0625 : 1.25, y: i ? 1.125 : 0.9375, rotation: 0,
      flipX: 1, flipY: 1, scale, fabricId: fabrics[unit === 'yd' ? i : 1 - i].id, fill: {},
    }));
    tree.order = ['p0', 'p1'];
    const state = reopen({ ...tree, name: 'Triangles', locked: false, ...layout.view(tree, shapes),
      fabrics: [{ ...fabrics[0], boughtAs: 'charm' }, { ...fabrics[1], ...(unit === 'yd' ? {} : { boughtAs: unit }) }],
      quilt: { ...quilt, width: 5.625, height: 1.875, seamAllowance: 0.5,
        onHand: { [fabrics[0].id]: { unit: 'charm', amount: 1 } } } });
    const guide = production.build(state), [row] = guide.fabrics[0].rows;
    state.quilt.cutDone = cuttingPage.cutDoneAfter(state, guide, { key: row.key, count: 1 }).cutDone;
    const moved = reopen(apply(state, quiltEdits.reorder(state, ['p1'], 'back')));
    assert.deepEqual(moved.order, ['p1', 'p0']);
    for (const project of [state, moved]) {
      const plan = production.build(project), [a, b] = plan.fabrics;
      assert.deepEqual([a.amount.unit, a.amount.value, a.buy.toBuy, b.amount.unit], ['charm', 1, 0, unit]);
      assert.equal(a.rows[0].key, row.key);
      assert.ok(a.rows[0].tick.ticked);
      const templates = cuttingPage.templates(plan);
      assert.equal(templates.length, unit === 'yd' ? 1 : 2);
      for (const [i, { rows: [{ recipe }] }] of plan.fabrics.entries()) {
        assert.deepEqual([recipe.cutW, recipe.cutH], blanks[i]);
        const t = templates.find(t => t.key === recipe.key);
        assert.equal(t.grain.none, 'angles');
        assert.ok(Math.max(t.w, t.h) <= recipe.cutW && Math.min(t.w, t.h) <= recipe.cutH);
      }
    }
  }
});

test('scaled Pinwheel templates give the same sewing line on paper and when drafted by hand', () => {
  const base = blockLibrary.stateOf(samples.find(s => s.slug === 'pinwheel'));
  const row = apply(base, blocks.changeBlocks(base, grid(base).id, { across: 13, down: 1 }, nextId));
  row.fabrics = row.fabrics.map(({ id, name }) => ({ ...print, id, name }));
  for (const [width, why] of [[169.125, 'tooBig'], [143.125, '']]) {
    const state = reopen(apply(row, resizeDesign.resize(row, width)));
    const guide = production.build(state), [template] = cuttingPage.templates(guide);
    const leg = width / 26, target = leg.toFixed(4) + '″';
    assert.equal(guide.sewnSize.status, 'verified');
    assert.equal(template.why, why);
    assert.equal(template.size, 'size ' + target);
    assert.ok(Math.abs(template.outline[1][0] - template.outline[0][0] - leg) < 1e-9);
    for (const page of pictureFreeGuide(state).pages) {
      assert.ok(page.includes('size ' + target));
      assert.ok(page.includes('Check each unit measures ' + (leg + 0.5).toFixed(4) + '″ square'));
      if (why) assert.ok(page.includes('(size 6.5048″), too big for one page. From the top left of the paper, mark each point (right, down) at full size'));
    }
    const html = cuttingPage.templatesHtml(guide, state);
    if (why) assert.equal(html, '');
    else assert.ok(html.includes('class="tpl-sew" d="M0.25 0.25 L5.7548 0.25 L0.25 5.7548 Z"'));
  }
  // A rotated custom triangle cannot be reconstructed from its box.
  const large = apply(row, resizeDesign.resize(row, 169.125)), [shape] = large.shapes;
  const custom = apply(large, quiltEdits.replaceShape(large, shape.id,
    { name: 'Triangle', type: 'custom', params: null, points: shape.points }));
  const rotated = reopen(apply(custom, quiltEdits.setFill(custom, custom.order, { rotation: 27 })));
  for (const page of pictureFreeGuide(rotated).pages) {
    assert.ok(page.includes('(right, down) at full size (0.3362″, 3.4499″) → (6.1321″, 0.4968″) → (3.2894″, 9.2457″)'));
    assert.ok(page.includes('Add the stated seam allowance outside each edge. Keep the print upright'));
  }
});

test('a small slant still needs one face-up and one turned-over template cut after resizing', () => {
  const { quilt, fabrics } = blockLibrary.stateOf(samples.find(s => s.slug === 'nine-patch'));
  for (const slant of [0.125, 0.15]) {
    const params = { w: 25, h: 30, slant }, width = 2 * (25 + slant);
    const shapes = [{ id: 'p', name: 'Slant', type: 'parallelogram', params, points: geo.buildShape('parallelogram', params) }];
    const tree = layout.emptyTree(width, 30);
    for (const [i, flipX] of [1, -1].entries()) {
      const id = nextId('patch');
      tree.order.push(id);
      tree.layout.centre.pieces.push({ id, shapeId: 'p', x: width * (0.25 + i / 2), y: 15, rotation: 0,
        flipX, flipY: 1, scale: 1, fabricId: fabrics[0].id, fill: {} });
    }
    const base = reopen({ ...tree, name: 'Pair', locked: false, fabrics, ...layout.view(tree, shapes),
      quilt: { ...quilt, width, height: 30 } });
    const state = reopen(apply(base, resizeDesign.resize(base, width / 5)));
    const guide = production.build(state), [template] = cuttingPage.templates(guide);
    assert.deepEqual(template.plain, [{ letter: 'A', count: 1 }]);
    assert.deepEqual(template.turned, template.plain);
    const html = cuttingPage.templatesHtml(guide, state);
    assert.ok(html.includes('Turned over: 1 in A'));
    const [top, , , bottom] = html.match(/class="tpl-sew" d="([^"]+)"/)[1].match(/[ML][\d.]+/g).map(x => Number(x.slice(1)));
    assert.ok(Math.abs(top - bottom - slant / 5) < 1e-9);
  }
});

test('linked Nine Patch checks the whole seam when every small join is within tolerance', () => {
  const base = blockLibrary.stateOf(samples.find(s => s.slug === 'nine-patch'));
  for (const across of [true, false]) {
    let state = { ...base, fabrics: [...base.fabrics, print] };
    const outer = state.pieces.filter(p => (across ? p.y : p.x) !== 6).map(p => p.id);
    state = apply(state, quiltEdits.assignFabric(state, outer, print.id));
    state = apply(state, quiltEdits.setFill(state, outer, { rotation: 45 }));
    state = apply(state, resizeDesign.resize(state, 1.5));
    state = apply(state, blocks.changeBlocks(state, grid(state).id,
      { across: across ? 100 : 1, down: across ? 1 : 100 }, nextId));
    assert.equal(production.build(state).sewnSize.status, 'verified');
    // The templates grow by 1/2400″ per patch. The middle squares still finish at ½″.
    const changed = reopen(apply(state, resizeDesign.resize(state, across ? 150.125 : 1.50125)));
    const { sewnSize } = production.build(changed);
    assert.equal(sewnSize.status, 'mismatched');
    assert.equal(sewnSize.measured, undefined);
    assert.match(sewnSize.mismatch.text, /150⅝″ unfinished.*150½″.*⅛″ difference/);
    assert.equal(sewnSize.mismatch.pieceIds.length, 600);
    assert.equal(targetSize.find(changed, changed.quilt).choices.length, 0);
  }
});

test('a drift must stay within one continuous seam even if offsets later cancel', () => {
  const shape = { id: 's', type: 'square', params: { size: 1 }, points: [[0, 0], [1, 0], [1, 1], [0, 1]] };
  function edges(gap, reversed) {
    const pieces = [];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
      const exact = reversed && i >= 2 ? j === 1 : j === 0;
      const side = 1.0004;
      pieces.push({ id: 'p' + i + j, shapeId: shape.id, scale: side, rotation: 0, flipX: 1, flipY: 1,
        x: (i + 0.5) * side + i * gap, y: (j + 0.5) * side, exactCut: exact });
    }
    const state = { quilt: { width: 4.0016 + 3 * gap, height: 2.0008 }, shapes: [shape], pieces, fabrics: [] };
    return productionCuts.analyze(state).sewnSize;
  }
  assert.equal(edges(0, true).mismatch.kind, 'edgeFit');
  assert.equal(edges(0.125, false).status, 'unmeasured');
});

test('a 45° rhombus buys and trims the same strips regardless of how it was drawn', () => {
  const sample = structuredClone(sampleQuiltFiles.files['patchwork-squares']);
  sample.quilt.fabricWidth = 41;
  const piece = sample.layout.centre.pieces[0], side = 4, rise = 2.8284;
  for (const type of ['angleDiamond', 'parallelogram']) {
    const params = type === 'angleDiamond' ? { side, angle: 45 } : { w: side, h: rise, slant: rise };
    sample.shapes = [{ id: piece.shapeId, name: 'Diamond', type, params },
      { id: 'corner', name: 'Corners', type: 'hst', params: { size: rise } }];
    const pieces = [];
    for (let row = 0; row < 2; row++) {
      const y = (row + 0.5) * rise;
      for (let i = 0; i < 8; i++) pieces.push({ ...piece, id: 'd' + row + i, x: rise / 2 + (i + 0.5) * side, y,
        rotation: type === 'angleDiamond' ? 67.5 : 0 });
      for (let k = 0; k < 2; k++) pieces.push({ ...piece, id: 'h' + row + k, x: rise / 2 + 32 * k, y,
        rotation: k * 180, shapeId: 'corner', fabricId: sample.fabrics[1].id });
    }
    sample.layout.centre = { width: 32 + rise, height: rise * 2, grids: [], pieces };
    sample.order = pieces.map(p => p.id);
    const { opened, repairs } = projectFiles.readProjectFile(sample);
    assert.ok(!recordChecks.wasRepaired(repairs));
    const state = reopen({ ...opened, ...opened.tree, ...layout.view(opened.tree, opened.shapes) });
    const guide = production.build(state), [fabric] = guide.fabrics, [row] = fabric.rows;
    assert.equal(guide.sewnSize.status, 'verified');
    assert.deepEqual([row.count, row.perStrip, row.strips, row.stripHeight, fabric.amount.value], [16, 8, 2, 3.375, 0.25]);
    const trim = side / Math.SQRT2 + 0.5;
    assert.ok(Math.abs(row.recipe.trimStrip - trim) < 1e-9);
    assert.equal(row.recipe.spacing, row.recipe.trimStrip);
    for (const page of pictureFreeGuide(state).pages) assert.match(page, /trim each strip to 3\.3284″.*cut slices 3\.3284″/);
  }
});

function pictureFreeGuide(state) {
  const guide = production.build(state), refs = new Map();
  for (const { letter, rows } of guide.fabrics) for (const [index, row] of rows.entries()) {
    for (const id of row.pieceIds) refs.set(id, letter + (index + 1));
  }
  const pages = [false, true].map(print => cuttingPage.guideHtml(guide, state, () => '', { print, picture: '' })
    .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '));
  return { pages, refs };
}

test('sashing directions identify one reversed print in each run on screen and paper', () => {
  const base = sampler(), state = { ...base, fabrics: [...base.fabrics, print] };
  const { own } = grid(state).sashing;
  const all = apply(state, quiltEdits.assignFabric(state, Object.values(own).map(p => p.id), print.id));
  const reversed = ['u:r0:c1', 'a:r0:c1', 'k:r0:c0'].map(key => own[key].id);
  const edited = reopen(apply(all, quiltEdits.setFill(all, reversed, { rotation: 180 })));
  const { pages, refs } = pictureFreeGuide(edited);
  const label = (key, angle) => {
    const kind = key.startsWith('k') ? 'cornerstone' : 'strip';
    return 'Stripe ' + kind + ' (' + refs.get(own[key].id) + ' · print ' + angle + '° clockwise from upright)';
  };
  for (const page of pages) {
    assert.ok(page.includes([label('u:r0:c0', 90), 'Sawtooth Star', label('u:r0:c1', 270)].join(' → ')));
    assert.ok(page.includes([label('a:r0:c0', 0), label('k:r0:c0', 180), label('a:r0:c1', 180),
      label('k:r0:c1', 0), label('a:r0:c2', 0)].join(' → ')));
  }
});

test('nested frames use the actual cuts and final print angles of each turned and mirrored copy', () => {
  const nine = samples.find(s => s.slug === 'nine-patch'), base = repeat(nine, 2);
  const start = { ...base, fabrics: [...base.fabrics, print] };
  const frame = entry => apply(start, featureBlock.change(start, {
    index: 0, across: 2, down: 2, entry, inset: 1, frameFabricId: print.id,
  }, nextId));
  const save = s => blockLibrary.fromFile(blockLibrary.toFile(blockLibrary.fromSelection(s, s.order, 'Framed')))[0];
  const first = frame(nine), left = grid(first).cells[0].ids.frame_left;
  const reversed = apply(first, quiltEdits.setFill(first, [left], { rotation: 180 }));
  const feature = reopen(frame(save(reversed)));
  const copies = repeat(save(feature), 2), ids = Object.values(grid(copies).cells[2].ids);
  const mirror = apply(copies, quiltEdits.flip(copies, ids, 'h'));
  const single = apply(mirror, quiltEdits.rotate(mirror, ids, 90));
  const other = Object.values(grid(single).cells[1].ids);
  const horizontal = apply(single, quiltEdits.flip(single, other, 'h'));
  const both = apply(horizontal, quiltEdits.flip(horizontal, other, 'v'));
  const turned = reopen(apply(both, quiltEdits.rotate(both, other, 180)));
  for (const state of [feature, turned]) {
    const { pages, refs } = pictureFreeGuide(state), { cells } = grid(state);
    const [inner, outer] = state.blocks.find(b => b.id === cells[0].block).construction.layers;
    function sides(cell, layer, left, right) {
      const ref = side => refs.get(cell.ids[layer[side]]);
      return 'Left · ' + ref('left') + ' · print ' + left + '° clockwise from upright / Right · ' +
        ref('right') + ' · print ' + right + '° clockwise from upright';
    }
    for (const page of pages) {
      assert.ok(page.includes(sides(cells[0], inner, 270, 90)));
      assert.ok(page.includes(sides(cells[0], outer, 90, 90)));
      if (state === turned) {
        const double = 'mirror both axes, then turn 180° clockwise';
        assert.ok(page.includes('For copies marked upright · ' + sides(cells[0], inner, 270, 90)));
        assert.ok(page.includes('For copies marked ' + double + ' · ' + sides(cells[1], inner, 90, 270)));
        assert.ok(page.includes('Framed → Framed (' + double + ')'));
        const pose = 'mirror left to right, then turn 90° clockwise · ';
        assert.ok(page.includes(pose + sides(cells[2], inner, 180, 0)));
        assert.ok(page.includes(pose + sides(cells[2], outer, 0, 0)));
      }
    }
  }
});

test('a fixed mitre template must fit the pressed inner top even when a cut-to-fit strip would work', () => {
  const src = blockLibrary.stateOf(samples.find(s => s.slug === 'nine-patch'));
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
  for (const damage of [{ across: 0 }, { down: 101 }, { down: undefined }, { left: -100001 }, { top: 'bad' }, { span: null }]) {
    const mutate = s => { Object.assign(grid(s), damage); return s; };
    const bad = mutate(structuredClone(editCore.treeOf(src)));
    assert.equal(editCore.prepare(src, editCore.changeWith(src, { tree: bad })).ok, false);
    assert.throws(() => projectFiles.readProjectFile(mutate(fileOf(src))));
    assert.throws(() => projectFiles.storedState(mutate(structuredClone(projectFiles.storageRecord(src))), src.fabrics));
  }
});

test('generated slots and linked patches reject print changes that a reader would discard', () => {
  const base = blockLibrary.stateOf(samples.find(s => s.slug === 'nine-patch'));
  const alternate = apply(base, blocks.changeBlocks(base, grid(base).id, { across: 2, down: 1, layout: 'alternate' }, nextId));
  const framed = sampler();
  for (const [state, id] of [[alternate, grid(alternate).cells[1].plain.id], [alternate, Object.values(grid(alternate).cells[0].ids)[0]],
    [framed, grid(framed).sashing.own['u:r0:c0'].id], [framed, framed.layout.borders[0].own.left.id]]) {
    const fill = zoom => quiltEdits.setFill(state, [id], { zoom });
    assert.equal(editCore.prepare(state, fill(-1)).ok, false, id);
    const edited = reopen(apply(state, fill(1.25)));
    assert.equal(edited.pieces.find(p => p.id === id).fill.zoom, 1.25);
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


test('all 150 undo slots share unchanged libraries including custom vertices', () => {
  const s = reopen(sampler());
  const points = Array.from({length: 1000}, (_, i) => {
    const angle = i * Math.PI / 500;
    return [1 + Math.cos(angle), 1 + Math.sin(angle)];
  });
  const outline = { id: 'curve', type: 'custom', name: 'Curve', points, params: null };
  const shapes = [...layout.libraryOf(s.shapes), outline];
  s.shapes = layout.view(s, shapes).shapes;
  const history = projectHistory.create(s);
  history.reset();
  for (let i = 0; i < 150; i++) {
    s.quilt.showGrid = !s.quilt.showGrid;
    assert.ok(history.record());
  }
  assert.equal(history.pieceOrLibraryEdits(), 0);
  assert.throws(() => { points[0][0] = 0; }, TypeError);
  for (let i = 0; i < 150; i++) {
    const { entry } = history.undo();
    assert.equal(entry.shapes, shapes);
    assert.equal(entry.shapes.at(-1).points, points);
    assert.equal(entry.fabrics, s.fabrics);
  }
  assert.equal(history.canUndo(), false);
  assert.equal(history.redo().entry.shapes, shapes);
});

test('screen and print use one fabric index and a shared scale across fabric sections', () => {
  function measure(count, print) {
    const s = blockLibrary.stateOf(samples.find(entry => entry.slug === 'nine-patch'));
    const shape = s.shapes.find(shape => shape.type === 'square');
    const fabrics = Array.from({length: count}, (_, i) => ({ ...s.fabrics[0], id: 'cloth' + i, name: 'Cloth ' + i }));
    const centre = s.layout.centre;
    const loose = fabrics.map(({ id }, i) => ({ id: 'patch' + i, shapeId: shape.id, fabricId: id, rotation: 0,
      x: i * 4 + 2, y: 2, scale: 1, flipX: 1, flipY: 1 }));
    const state = reopen({ ...s, blocks: [], fabrics, order: loose.map(p => p.id),
      layout: { centre: { ...centre, width: count * 4, height: 4, grids: [], pieces: loose }, borders: [] } });
    const guide = production.build(state);
    let ids = 0, widths = 0;
    for (const cloth of state.fabrics) {
      const id = cloth.id;
      Object.defineProperty(cloth, 'id', { get() { ids++; return id; } });
    }
    for (const f of guide.fabrics) for (const row of f.rows) {
      const width = row.width;
      Object.defineProperty(row, 'width', { get() { widths++; return width; } });
    }
    const html = cuttingPage.guideHtml(guide, state, f => 'color:' + f.color, { print });
    assert.equal(html.match(/class="cg-fabric"/g).length, count);
    assert.equal(html.match(/class="mini-swatch"/g).length, count * 2);
    return [ids / count, widths / count];
  }
  for (const print of [false, true]) assert.deepEqual(measure(10, print), measure(20, print));
});

test('saving the identical outline of a tilted square preserves all 117 trims and both purchases', () => {
  const base = blockLibrary.stateOf(samples.find(s => s.slug === 'nine-patch'));
  const gridState = apply(base, blocks.changeBlocks(base, grid(base).id,
    { across: 3, down: 3, setting: 'onPoint', triangleFabricId: base.fabrics[0].id }, nextId));
  const typed = reopen(apply(gridState, resizeDesign.resize(gridState, 31.875)));
  const square = typed.shapes.find(s => s.type === 'square');
  const drawn = reopen(apply(typed, quiltEdits.replaceShape(typed, square.id,
    { type: 'custom', name: square.name, params: null, points: square.points })));
  for (const state of [typed, drawn]) {
    const guide = production.build(state);
    assert.equal(guide.sewnSize.status, 'verified');
    assert.deepEqual(guide.fabrics.map(f => f.buy.toBuy), [0.875, 0.625]);
    const rows = guide.fabrics.flatMap(f => f.rows).filter(r => r.recipe.kind === 'rect');
    assert.deepEqual(rows.map(r => r.count), [52, 65]);
    for (const { recipe } of rows) {
      assert.equal(recipe.cutW, 3.125);
      assert.equal(geo.round(recipe.trimTo[0]), 3.0043);
    }
  }
});

test('detaching before resizing keeps five matching half-square triangles in one batch', () => {
  const fabrics = ['a', 'b'].map(id => ({ id, name: id, color: '#007777', kind: 'color', boughtAs: 'layerCake' }));
  const state = blockLibrary.stateOf(blockDraft.entry({ name: 'Blue HST', size: 7, across: 1,
    cells: [{ type: 'hst', rotation: 0, primary: 'a', secondary: 'b' }], fabrics }));
  state.quilt = { ...state.quilt, sewing: { triangles: 'sew', triangleSquares: 'eightAtATime' },
    onHand: { b: { amount: 1, unit: 'layerCake' } } };
  const linked = apply(state, piecedBorders.change(state,
    { style: 'sawtooth', width: 7, fabricId: 'a', accentId: 'b', cornerId: 'a' }, nextId));
  for (const source of [linked, apply(linked, borders.unlinkBorder(linked, 0, nextId))]) {
    const guide = production.build(reopen(apply(source, resizeDesign.resize(source, 10.875))));
    assert.equal(guide.sewnSize.status, 'verified');
    assert.deepEqual(guide.sewing.groups.map(g => [g.needed, g.made, g.spare]), [[5, 8, 3]]);
    assert.deepEqual(guide.fabrics.map(f => [f.amount.value, f.buy.toBuy]), [[2, 2], [1, 0]]);
  }
});

test('saved progress follows a precise trim target across 48 blocks and a file round trip', () => {
  const base = repeat(samples.find(s => s.slug === 'nine-patch'), 2);
  const small = reopen(apply(base, resizeDesign.resize(base, 4)));
  const net = apply(small, blocks.changeBlocks(small, grid(small).id, { across: 48, down: 3 }, nextId));
  const framed = apply(net, borders.addBorder(net, { width: 1, fabricId: net.fabrics[1].id }, nextId));
  const sized = reopen(apply(framed, resizeDesign.resize(framed, 78)));
  const guide = production.build(sized), row = guide.fabrics[0].rows[0];
  assert.equal(row.tick.count, 576);
  const { cutDone } = cuttingPage.cutDoneAfter(sized, guide, { key: row.key, count: row.tick.count });
  const saved = reopen({ ...sized, quilt: { ...sized.quilt, cutDone } });
  assert.ok(production.build(saved).fabrics[0].rows[0].tick.ticked);
  const next = production.build(reopen(apply(saved, resizeDesign.resize(saved, 78.125)))).fabrics[0].rows[0];
  assert.equal(row.recipe.cutW, next.recipe.cutW);
  assert.deepEqual([row, next].map(r => geo.round(r.recipe.trimTo[0])), [1.0306, 1.0315]);
  assert.equal(next.tick.saved, null);
});
