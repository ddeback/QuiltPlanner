import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { DOMAIN_MODULES, CUTTING_PAGE_MODULES, EDITOR_MODULES, TEST_MODULES } from '../scripts/module-manifest.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
execFileSync(process.execPath, [path.join(repoRoot, 'scripts/sync-modules.mjs'), '--check'], { stdio: 'inherit' });

// A new test file should never silently sit outside the runnable suite.
const testPage = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const listed = [...testPage.matchAll(/<script src="([^"]+\.test\.js)" data-suite="[a-z-]+"><\/script>/g)].map((m) => m[1]);
assert.deepEqual(listed.sort(), fs.readdirSync(__dirname).filter((f) => f.endsWith('.test.js')).sort(),
  'Register every test file in exactly one suite in tests/index.html');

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

function loadIntoContext(ctx, name) {
  const rel = `js/${name}.js`;
  const src = fs.readFileSync(path.join(repoRoot, rel), 'utf8');
  vm.runInContext(src, ctx, { filename: rel });
}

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

// Verify the actual test page preserves the application order, and that
// test instrumentation is installed before any code could open the real store.
const app = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');
const modules = Array.from(app.matchAll(/<script src="js\/([\w-]+)\.js/g), m => m[1]);
const tested = Array.from(testPage.matchAll(/<script src="\.\.\/js\/([\w-]+)\.js/g), m => m[1]);
assert.deepEqual(tested, TEST_MODULES);
assert.deepEqual(tested, modules.filter((name) => tested.includes(name)));
for (const option of ['QUILT_GEOMETRY_OPTIONS', 'QUILT_STORE_OPTIONS']) {
  const pos = testPage.indexOf('window.' + option + ' = ');
  assert.ok(pos >= 0 && pos < testPage.indexOf('<script src="../js/'), option);
}
const ctx = vm.createContext({ console, structuredClone, setTimeout, clearTimeout });
assert.equal(vm.runInContext('typeof window', ctx), 'undefined');
assert.equal(vm.runInContext('typeof document', ctx), 'undefined');

for (const name of DOMAIN_MODULES) {
  loadIntoContext(ctx, name);
  if (name === 'store') {
    // 2. Startup dimensions invariant: immediately after js/store.js loads (BEFORE load() or newProject()),
    //    quilt.width and quilt.height must be initialized to 36 (guards against startup NaN viewBox regression).
    assert.equal(ctx.Q.store.state.quilt.width, 36, 'initial store.state.quilt.width must be 36 before load/newProject');
    assert.equal(ctx.Q.store.state.quilt.height, 36, 'initial store.state.quilt.height must be 36 before load/newProject');
    assert.equal(ctx.Q.store.state.layout.centre.width, 36, 'initial layout.centre.width must be 36');
    assert.equal(ctx.Q.store.state.layout.centre.height, 36, 'initial layout.centre.height must be 36');
  }
}
assert.equal(vm.runInContext('typeof window', ctx), 'undefined', 'domain modules must not define global window');

// 3. manifest.webmanifest icon split ("any" vs "maskable"), disk existence, and sw.js CORE parity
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
const { blockLayouts, blockLibrary, squareCubes, store } = ctx.Q;
function checkExample(filename, state) {
  const expected = fs.readFileSync(path.join(repoRoot, 'examples', filename), 'utf8');
  assert.deepEqual(JSON.parse(store.exportProjectFile(state)), JSON.parse(expected), filename);
}
const sampler = blockLayouts.sampler(blockLibrary.samples()).state;
checkExample('Mixed-sampler.quilt', sampler);
checkExample('Mixed-sampler-44.quilt', blockLayouts.framedSampler(sampler, false));
checkExample('Mixed-sampler-48.quilt', blockLayouts.framedSampler(sampler, true));
checkExample('Tumbling-HST.quilt', squareCubes.example(squareCubes.blocks()[0]));

// 4. Q.cuttingPage 21 exports, Q.editor static source / exports, and Q.geo vector helpers
for (const name of CUTTING_PAGE_MODULES) {
  loadIntoContext(ctx, name);
}
assert.equal(EXPECTED_CUTTING_PAGE_EXPORTS.length, 21);
assert.deepEqual(Object.keys(ctx.Q.cuttingPage).sort(), EXPECTED_CUTTING_PAGE_EXPORTS);
for (const fnName of EXPECTED_CUTTING_PAGE_EXPORTS) {
  assert.equal(typeof ctx.Q.cuttingPage[fnName], 'function', `Q.cuttingPage.${fnName} must be a function`);
}

for (const name of EDITOR_MODULES) {
  loadIntoContext(ctx, name);
}
assert.equal(typeof ctx.Q.editorStage.createStage, 'function', 'Q.editorStage.createStage must be exported');
assert.ok(ctx.Q.editor && typeof ctx.Q.editor === 'object', 'Q.editor must be exported');
assert.equal(vm.runInContext('Q.editor.selection instanceof Set', ctx), true, 'Q.editor.selection must be a Set');
assert.equal(typeof ctx.Q.editor.multiSelect, 'boolean');
assert.deepEqual(Object.keys(ctx.Q.editor.view).sort(), ['scale', 'x', 'y']);
for (const fnName of EXPECTED_EDITOR_FUNCTIONS) {
  assert.equal(typeof ctx.Q.editor[fnName], 'function', `Q.editor.${fnName} must be a function`);
}

for (const helper of ['dot', 'cross', 'cross3', 'dist', 'unit']) {
  assert.equal(typeof ctx.Q.geo[helper], 'function', `Q.geo.${helper} must be a function`);
}
assert.equal(ctx.Q.geo.dot([3, 4], [2, -1]), 2);
assert.equal(ctx.Q.geo.cross([1, 0], [0, 1]), 1);
assert.equal(ctx.Q.geo.cross3([1, 1], [3, 1], [1, 4]), 6);
assert.equal(ctx.Q.geo.dist([1, 2], [4, 6]), 5);
assert.deepEqual(Array.from(ctx.Q.geo.unit([3, 4])), [0.6, 0.8]);
assert.deepEqual(Array.from(ctx.Q.geo.unit([0, 0])), [0, 0]);

console.log(
  `headless invariants OK: ${DOMAIN_MODULES.length} domain modules + ${CUTTING_PAGE_MODULES.length} cutting-page + ${EDITOR_MODULES.length} editor modules, startup 36x36, manifest/sw.js icons, 21 Q.cuttingPage exports, Q.geo vector helpers`
);

// 5. P4 pure-Node geometry, bias-binding, and advisory exports
for (const fn of ['arcFromBulge', 'shapeBulgeWire', 'transformBulgeWire', 'bulgeWireBounds', 'signedBulgeArea', 'tessellateBulgeWire', 'offsetBulgeWire']) {
  assert.equal(typeof ctx.Q.geo[fn], 'function', `Q.geo.${fn} must be exported in pure Node`);
}
assert.equal(typeof ctx.Q.yardage.biasSquareYield, 'function');
assert.equal(typeof ctx.Q.yardage.biasBinding, 'function');
assert.equal(typeof ctx.Q.quiltChecks.advisories, 'function');
assert.equal(ctx.Q.cutPlan.maxAngleDrift, 0.015);
