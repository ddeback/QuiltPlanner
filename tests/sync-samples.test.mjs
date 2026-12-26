// Exercise the actual local and Pages command on an isolated copy. Never
// execute the contents of a damaged bundle.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { after, beforeEach, test } from 'node:test';

const repo = fileURLToPath(new URL('../', import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'quilt-samples-'));
const script = 'scripts/sync-samples.mjs', output = 'js/sample-quilt-files.js';
const index = 'samples/index.json', sample = 'samples/nine-patch.quilt';
const copy = (file) => cpSync(join(repo, file), join(root, file), { recursive: true });
const read = (file) => readFileSync(join(root, file), 'utf8');
const write = (file, text) => writeFileSync(join(root, file), text);
const remove = (file) => rmSync(join(root, file));
function edit(file, change) {
  const data = JSON.parse(read(file));
  change(data);
  write(file, JSON.stringify(data));
}

after(() => rmSync(root, { recursive: true, force: true }));
for (const file of ['js', script, 'package.json']) copy(file);
beforeEach(() => {
  rmSync(join(root, 'samples'), { recursive: true, force: true });
  copy('samples');
  copy(output);
});

function run(args, error) {
  const proc = spawnSync(process.execPath, [join(root, script), ...args], { encoding: 'utf8' });
  assert.equal(proc.status, error ? 1 : 0, proc.stderr);
  if (error) assert.match(proc.stderr, error);
}
const check = (error) => run(['--check'], error);
const generate = (error) => run([], error);

test('regenerate a missing module without reading it or changing the sample files', async () => {
  const original = read(output), source = read(sample);
  remove(output);
  check(/sample-quilt-files.js/);
  generate();
  assert.equal(read(output), original);
  assert.equal(read(sample), source);
  check();
  const { sampleQuiltFiles } = await import(pathToFileURL(join(root, output)));
  assert.deepEqual(sampleQuiltFiles.files['nine-patch'], JSON.parse(source));
  assert.deepEqual(sampleQuiltFiles.sampler, JSON.parse(read('samples/sampler.json')));
});

test('detect a reordered index and preserve its new order, card punctuation and escaped separators', () => {
  edit(index, (cards) => {
    cards.reverse();
    cards[0].line = 'one = two; three\u2028four\u2029five';
  });
  const original = read(output);
  check(/tumbling-blocks/);
  assert.equal(read(output), original);
  generate();
  const text = read(output);
  assert.ok(text.includes('one = two; three\\u2028four\\u2029five'));
  assert.ok(!/[\u2028\u2029]/.test(text) && !text.includes('guideNotes'));
  assert.ok(text.indexOf('tumbling-blocks') < text.indexOf('patchwork-squares'));
  check();
});

test('report a changed source by name and regenerate only the bundle', () => {
  edit(sample, (data) => { data.name = 'Nine Patch in Blue'; });
  check(/nine-patch.quilt/);
  generate();
  assert.ok(read(output).includes('Nine Patch in Blue'));
  check();
});

test('a renamed cornerstone fabric still builds and reopens both downloads', () => {
  edit('samples/card-trick.quilt', data => { data.fabrics.find(f => f.id === 'fabric-mustard').name = 'Maize'; });
  generate();
  assert.ok(read(output).includes('Maize'));
  check();
});

for (const [label, change, error] of [
  ['missing block metadata', () => edit(index, cards => { delete cards[1].block; }), /nine-patch/],
  ['wrong repeat', () => edit(index, cards => { cards[1].block.side = 11; }), /nine-patch/],
  ['missing sampler role', () => edit('samples/sampler.json', data => { delete data.fabrics.cornerstones; }), /cornerstones/],
  ['missing sampler entry', () => edit('samples/sampler.json', data => { data.rows[0][0] = 'missing'; }), /12″ block from missing/],
  ['missing', () => remove(sample), /nine-patch/],
  ['extra', () => write('samples/extra.quilt', read(sample)), /extra.quilt/],
  ['duplicate', () => edit(index, (list) => list.push(list[0])), /patchwork-squares.*twice/],
  ['invalid slug', () => edit(index, (list) => { list[0].file = '../escape'; }), /index.json/],
  ['bad JSON', () => write(sample, '{'), /nine-patch.quilt/],
  ['unexpected check', () => edit(index, (list) => { delete list.at(-1).guideNotes; }), /tumbling-blocks.*guideNotes/],
]) {
  test(label + ' sample input leaves the last good script intact', () => {
    const original = read(output);
    change();
    check(error);
    generate(error);
    assert.equal(read(output), original);
  });
}

for (const [label, change] of [
  ['locked', (q) => { q.locked = true; }],
  ['reversed drawing order', (q) => { q.order.reverse(); }],
  ['unused shape', (q) => { q.shapes.push({ ...q.shapes[0], id: 'unused' }); }],
  ['unused fabric', (q) => { q.fabrics.push({ ...q.fabrics[0], id: 'unused' }); }],
  ['unknown fabric', (q) => { q.layout.centre.pieces[0].fabricId = 'missing'; }],
  ['image fabric', (q) => { q.fabrics[0].kind = 'image'; }],
  ['missing fabric', (q) => { q.layout.centre.pieces[0].fabricId = null; }],
  ['missing shape', (q) => { q.layout.centre.pieces[0].shapeId = 'missing'; }],
  ['repaired dimensions', (q) => { q.layout.centre.width = 2000; }],
  ['coerced flip', (q) => { q.layout.centre.pieces[0].flipX = true; }],
  ['outside the top', (q) => { q.layout.centre.pieces[0].x = 100; }],
  ['border', (q) => { q.layout.borders.push({ width: 2, fabric: 'fabric-cream', own: {} }); }],
]) {
  test('refuse ' + label + ' before writing', () => {
    const original = read(output);
    edit(sample, change);
    generate(/nine-patch.quilt/);
    assert.equal(read(output), original);
  });
}

test('check exact bytes without executing or overwriting a hand-edited module', () => {
  const original = read(output);
  for (const text of [original.replace('"locked":false', '"locked":0'), original.replaceAll('\n', '\r\n'),
    original.trimEnd(), original + 'throw new Error("unexpected execution");\n']) {
    write(output, text);
    check(/sample-quilt-files.js .*Run node scripts\/sync-samples.mjs/);
    assert.equal(read(output), text);
  }
});
