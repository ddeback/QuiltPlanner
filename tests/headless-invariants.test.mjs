import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import { fileURLToPath } from 'node:url';
import { APP_MODULES, DOMAIN_MODULES, CUTTING_PAGE_MODULES, EDITOR_MODULES } from '../scripts/module-manifest.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
execFileSync(process.execPath, [path.join(repoRoot, 'scripts/sync-modules.mjs'), '--check'], { stdio: 'inherit' });

// The recovery script loads only the entry point. Imports at every depth need
// the page's release stamp, including on a site mounted in a subdirectory.
const html = (file) => fs.readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
const app = html(path.join(repoRoot, 'index.html'));
const maps = [...app.matchAll(/<script\b[^>]*\stype=["']importmap["'][^>]*>([\s\S]*?)<\/script>/gi)];
const entries = [...app.matchAll(/<script\b[^>]*\stype=["']module["'][^>]*>([\s\S]*?)<\/script>/gi)];
assert.equal(maps.length, 1, 'The application needs a single import map');
assert.equal(entries.length, 1);
assert.doesNotMatch(app, /<script\b[^>]*\ssrc=/i);
assert.deepEqual([...entries[0][1].matchAll(/import\(['"]([^'"]+)['"]\)/g)].map(m => m[1]), ['./js/app.js']);
assert.ok(maps[0].index < entries[0].index, 'Install the import map before loading the application');
assert.deepEqual(JSON.parse(maps[0][1]).imports,
  Object.fromEntries(APP_MODULES.map((name) => [`./js/${name}.js`, `./js/${name}.js?v=dev`])));

// The store and geometry read their test options during module evaluation.
// The classic test files use document.currentScript.dataset.suite and must
// wait for the module fixture to install its test-only namespace.
const testPage = html(path.join(__dirname, 'index.html'));
const bridges = [...testPage.matchAll(/<script\b[^>]*\stype=["']module["'][^>]*>([\s\S]*?)<\/script>/gi)];
assert.equal(bridges.length, 1, 'Load a single module fixture in tests/index.html');
const [bridge] = bridges;
assert.match(bridge[1], /from\s+["']\.\/module-fixtures\.js["']/);
for (const option of ['QUILT_GEOMETRY_OPTIONS', 'QUILT_STORE_OPTIONS']) {
  const pos = testPage.indexOf('window.' + option + ' = ');
  assert.ok(pos >= 0 && pos < bridge.index, option);
}
const listed = [];
for (const script of testPage.matchAll(/<script\b[^>]*>/gi)) {
  const tag = script[0];
  const src = tag.match(/\ssrc\s*=\s*["']([^"']+)["']/i)?.[1];
  if (!src) continue;
  assert.ok(script.index > bridge.index && /\sdefer\b/i.test(tag) && !/\sasync\b/i.test(tag),
    `${src} must be deferred until the module fixture has run`);
  if (!src.endsWith('.test.js')) continue;
  assert.doesNotMatch(tag, /\stype=["']module["']/, `${src} needs document.currentScript`);
  assert.match(tag, /\sdata-suite\s*=\s*["'][a-z-]+["']/, `Missing suite for ${src}`);
  listed.push(src);
}
assert.deepEqual(listed.sort(), fs.readdirSync(__dirname).filter((f) => f.endsWith('.test.js')).sort(),
  'Register every test file in exactly one suite in tests/index.html');

// Only results determine pass/fail, including when the clock is frozen or recording is off.
const harness = fs.readFileSync(path.join(__dirname, 'harness.js'), 'utf8');
for (const [search, step] of [['', 60000], ['', 0], ['?timing=skip', 60000]]) {
  let run, clock = 0;
  const window = { location: { search }, addEventListener(type, fn) { if (type === 'load') run = fn; } };
  const document = {
    currentScript: { dataset: { suite: 'probe' } },
    createElement: () => ({}), getElementById: () => ({ append() {} }),
  };
  runInNewContext(harness, { window, document, URLSearchParams, performance: { now: () => (clock += step) } });
  window.test.timed('correct', () => window.assert.equal(window.test.measure('sum', () => 2 + 2), 4));
  window.test.timed('wrong', () => window.assert.equal(2 + 2, 5));
  await run();
  const { passed, failed, measurements, failures } = window.__QUILT_TESTS__;
  assert.equal(passed, 1);
  assert.equal(failed, 1);
  assert.match(failures[0], /FAIL wrong/);
  if (search) assert.equal(measurements.length, 0);
  else assert.equal(measurements.find(m => m.label === 'sum').ms, step || null);
}

const EXPECTED_CUTTING_PAGE_EXPORTS = [
  'acceptOnHand',
  'acceptSetting',
  'bindingOptions',
  'build',
  'buyText',
  'clearTicksQuestion',
  'cutDoneAfter',
  'cutLine',
  'guideHtml',
  'neededTextByFabric',
  'onHandAfter',
  'outlineSvg',
  'pictureHtml',
  'rowKey',
  'rowText',
  'settingOptionsHtml',
  'stripLine',
  'stripSvg',
  'templatePages',
  'templates',
  'templatesHtml',
];

const EXPECTED_EDITOR_FUNCTIONS = [
  'addPiece',
  'applyFabric',
  'cancelDrag',
  'clearSelection',
  'copySelected',
  'cutSelected',
  'deleteSelected',
  'drawPieces',
  'duplicateSelected',
  'fit',
  'flipSelected',
  'frameSelection',
  'init',
  'isDragging',
  'isTyping',
  'layoutLocked',
  'nudge',
  'paste',
  'reorder',
  'rotateSelected',
  'selectAll',
  'selectedPieces',
  'selectionBounds',
  'setFill',
  'setPosition',
  'setRotation',
  'setScale',
  'setSelection',
  'setValueView',
  'valueView',
  'zoomAt',
  'zoomIn',
  'zoomOut',
];

function extractSwCoreEntries(swSource) {
  const match = swSource.match(/^const CORE = \[([\s\S]*?)^\];/m);
  assert.ok(match, 'sw.js must define const CORE = [...]');
  return [...match[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
}

function validateManifestIcons(manifest, coreSet, existsOnDisk) {
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length > 0, 'manifest.webmanifest must list icons');
  const purposes = new Set();
  for (const icon of manifest.icons) {
    assert.equal(typeof icon.src, 'string', 'icon.src must be a string');
    assert.ok(icon.src.length > 0, 'icon.src must be non-empty');
    assert.equal(typeof icon.purpose, 'string', `icon ${icon.src} must declare purpose`);
    assert.equal(
      /\s/.test(icon.purpose.trim()),
      false,
      `icon ${icon.src} must not combine purposes ("${icon.purpose}"); use separate "any" and "maskable" entries`
    );
    purposes.add(icon.purpose);
    assert.equal(existsOnDisk(icon.src), true, `manifest icon ${icon.src} must exist on disk`);
    assert.equal(coreSet.has(icon.src), true, `manifest icon ${icon.src} must be listed in sw.js CORE`);
  }
  assert.equal(purposes.has('any'), true, 'manifest.webmanifest must include an "any" icon entry');
  assert.equal(purposes.has('maskable'), true, 'manifest.webmanifest must include a "maskable" icon entry');
}

// Start in plain Node. No namespace, browser shims or ordered script loader
// should be needed to import the store before load() or newProject().
function checkGlobals() {
  for (const key of ['window', 'document', 'Q']) {
    assert.equal(key in globalThis, false, `Modules must run without globalThis.${key}`);
  }
}
checkGlobals();
const { store } = await import('../js/store.js');
for (const initial of [store.state.quilt, store.state.layout.centre]) {
  assert.equal(initial.width, 36, 'initial width must be 36 before load/newProject');
  assert.equal(initial.height, 36, 'initial height must be 36 before load/newProject');
}

const headless = [...DOMAIN_MODULES, ...CUTTING_PAGE_MODULES, ...EDITOR_MODULES];
await Promise.all(headless.map((name) => import(`../js/${name}.js`)));
checkGlobals();

// Manifest icon split ("any" vs "maskable"), disk existence and offline cache coverage.
const manifestPath = path.join(repoRoot, 'manifest.webmanifest');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const swCore = new Set(extractSwCoreEntries(fs.readFileSync(path.join(repoRoot, 'sw.js'), 'utf8')));
const existsOnDisk = (rel) => {
  const full = path.resolve(repoRoot, rel);
  return full.startsWith(repoRoot + path.sep) && fs.existsSync(full) && fs.statSync(full).isFile();
};
validateManifestIcons(manifest, swCore, existsOnDisk);

// Negative self-checks on manifest validator so a combined purpose or missing CORE entry is guaranteed to fail
assert.throws(
  () => validateManifestIcons({ icons: [{ src: 'icons/icon-192.png', purpose: 'any maskable' }] }, swCore, existsOnDisk),
  /must not combine purposes/
);
assert.throws(
  () => validateManifestIcons(manifest, new Set(), existsOnDisk),
  /must be listed in sw\.js CORE/
);

// Published examples must match the files downloaded directly from the library.
const { blockLayouts } = await import('../js/block-layouts.js');
const { blockLibrary } = await import('../js/block-library.js');
const { sampleQuiltFiles } = await import('../js/sample-quilt-files.js');
const { squareCubes } = await import('../js/square-cubes.js');
function checkExample(filename, state) {
  const expected = fs.readFileSync(path.join(repoRoot, 'examples', filename), 'utf8');
  assert.deepEqual(JSON.parse(store.exportProjectFile(state)), JSON.parse(expected), filename);
}
const sampler = blockLayouts.sampler(blockLibrary.samples(sampleQuiltFiles), sampleQuiltFiles).state;
checkExample('Mixed-sampler.quilt', sampler);
assert.deepEqual(blockLayouts.samplerFrames.map(frame => frame.side), [44, 48]);
for (const frame of blockLayouts.samplerFrames)
  checkExample('Mixed-sampler-' + frame.side + '.quilt', blockLayouts.framedSampler(sampler, frame, sampleQuiltFiles));
checkExample('Tumbling-HST.quilt', squareCubes.example(squareCubes.blocks()[0]));

// sync-samples checks the picker sources. Include every other shipped
// project here, even the starting quilts excluded from capture comparisons.
const { recordChecks } = await import('../js/record-checks.js');
for (const folder of ['examples', 'tests/gate/fixtures']) {
  const dir = path.join(repoRoot, folder);
  for (const file of fs.readdirSync(dir, { recursive: true })) {
    if (!file.endsWith('.quilt')) continue;
    const source = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    const { opened, repairs } = store.readProjectFile(structuredClone(source));
    assert.ok(!recordChecks.wasRepaired(repairs), file);
    assert.deepEqual(JSON.parse(store.exportProjectFile({ ...opened, ...opened.tree })), source, file);
  }
}

// The public guide entry points must still share the calculation module.
const { cuttingPage } = await import('../js/cutting-page.js');
const { production } = await import('../js/production.js');
for (const name of ['build', 'rowKey', 'neededTextByFabric']) {
  assert.equal(cuttingPage[name], production[name], `cuttingPage.${name} must come from production`);
}
assert.equal(EXPECTED_CUTTING_PAGE_EXPORTS.length, 21);
assert.deepEqual(Object.keys(cuttingPage).sort(), EXPECTED_CUTTING_PAGE_EXPORTS);
for (const fnName of EXPECTED_CUTTING_PAGE_EXPORTS) {
  assert.equal(typeof cuttingPage[fnName], 'function', `cuttingPage.${fnName} must be a function`);
}

const { editorStage } = await import('../js/editor-stage.js');
const { editor } = await import('../js/editor.js');
assert.equal(typeof editorStage.createStage, 'function', 'editorStage.createStage must be exported');
assert.ok(editor && typeof editor === 'object', 'editor must be exported');
assert.ok(editor.selection instanceof Set, 'editor.selection must be a Set');
assert.equal(typeof editor.multiSelect, 'boolean');
assert.deepEqual(Object.keys(editor.view).sort(), ['scale', 'x', 'y']);
for (const fnName of EXPECTED_EDITOR_FUNCTIONS) {
  assert.equal(typeof editor[fnName], 'function', `editor.${fnName} must be a function`);
}

const { geo } = await import('../js/geometry.js');
for (const helper of ['dot', 'cross', 'cross3', 'dist', 'unit']) {
  assert.equal(typeof geo[helper], 'function', `geo.${helper} must be a function`);
}
assert.equal(geo.dot([3, 4], [2, -1]), 2);
assert.equal(geo.cross([1, 0], [0, 1]), 1);
assert.equal(geo.cross3([1, 1], [3, 1], [1, 4]), 6);
assert.equal(geo.dist([1, 2], [4, 6]), 5);
assert.deepEqual(Array.from(geo.unit([3, 4])), [0.6, 0.8]);
assert.deepEqual(Array.from(geo.unit([0, 0])), [0, 0]);

const { cutPlan } = await import('../js/cut-plan.js');
const { quiltChecks } = await import('../js/quilt-checks.js');
const { yardage } = await import('../js/yardage.js');
for (const fn of ['arcFromBulge', 'shapeBulgeWire', 'transformBulgeWire', 'bulgeWireBounds', 'signedBulgeArea', 'tessellateBulgeWire', 'offsetBulgeWire']) {
  assert.equal(typeof geo[fn], 'function', `geo.${fn} must be exported in pure Node`);
}
assert.equal(typeof yardage.biasSquareYield, 'function');
assert.equal(typeof yardage.biasBinding, 'function');
assert.equal(typeof quiltChecks.advisories, 'function');
assert.equal(cutPlan.maxAngleDrift, 0.015);

console.log(
  `headless invariants OK: ${headless.length} native modules, startup 36x36, release map, manifest/sw.js icons, ` +
  '21 cuttingPage exports, shared production functions, editor and geometry helpers'
);
