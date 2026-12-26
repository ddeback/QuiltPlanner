import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cutPlan } from '../js/cut-plan.js';
import { layout } from '../js/layout.js';
import { layoutChecks } from '../js/layout-checks.js';
import { recordChecks } from '../js/record-checks.js';
import * as upgrader from '../scripts/upgrade-v1-quilt.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const scriptPath = path.join(repoRoot, 'scripts/upgrade-v1-quilt.mjs');
const v1SamplesDir = path.join(repoRoot, 'tests/gate/fixtures/v1-samples');
const gateFixturesDir = path.join(repoRoot, 'tests/gate/fixtures');
const v2Schema = JSON.parse(fs.readFileSync(path.join(repoRoot, 'quilt.v2.schema.json'), 'utf8'));

const { isV1Quilt, upgradeV1Object, upgradeV1Json, NO_V1_REPAIRS } = upgrader;

const VALID_PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

function runCliProc(args, options = {}) {
  return spawnSync(process.execPath, [scriptPath, ...args], {
    encoding: 'utf8',
    ...options,
  });
}

function makeMinimalV1(overrides = {}) {
  return {
    app: 'quilt-designer',
    version: 1,
    name: 'Test quilt',
    quilt: { width: 12, height: 12 },
    shapes: [{ id: 'shp_sq', name: 'Square', type: 'square', params: { size: 3 }, points: [[0, 0], [3, 0], [3, 3], [0, 3]] }],
    fabrics: [{ id: 'fab_a', name: 'Navy', kind: 'color', color: '#22344f' }],
    pieces: [{ id: 'pc_1', shapeId: 'shp_sq', fabricId: 'fab_a', x: 1.5, y: 1.5, rotation: 0, flipX: 1, flipY: 1, scale: 1, fill: {} }],
    locked: false,
    ...overrides,
  };
}

// 1. Export surface check: dead matchingParams export is dropped
assert.equal(typeof isV1Quilt, 'function');
assert.equal(typeof upgradeV1Object, 'function');
assert.equal(typeof upgradeV1Json, 'function');
assert.equal(Object.isFrozen(NO_V1_REPAIRS), true);
assert.equal('matchingParams' in upgrader, false, 'dead matchingParams export must not be exposed');

// The store reads its options when the module is evaluated. Conversion tests
// exercise the current reader without connecting to a saved project database.
globalThis.QUILT_STORE_OPTIONS = { indexedDB: null };
const { store } = await import('../js/store.js');

function viewUpgraded(v2) {
  const file = structuredClone(v2);
  const read = layoutChecks.readTree(file, file.shapes, { ...recordChecks.NO_REPAIRS });
  if (!read.ok) throw read.error;
  return layout.view(read.tree, read.shapes);
}

function loadThroughStore(v2) {
  store.importProjectFile(JSON.stringify(v2, null, 1) + '\n');
  return {
    repairs: store.lastRepairs(),
    noRepairs: store.NO_REPAIRS,
    exported: JSON.parse(store.exportProjectFile()),
  };
}

// Basic structural validation against quilt.v2.schema.json constraints
function assertMatchesV2SchemaBasics(doc, label) {
  const allowedTop = new Set(Object.keys(v2Schema.properties));
  for (const req of v2Schema.required) {
    assert.equal(hasOwn(doc, req), true, `${label}: missing required top-level field '${req}'`);
  }
  for (const key of Object.keys(doc)) {
    assert.equal(allowedTop.has(key), true, `${label}: unexpected top-level field '${key}'`);
  }
  assert.equal(doc.app, v2Schema.properties.app.const, `${label}: app const`);
  assert.equal(doc.version, v2Schema.properties.version.const, `${label}: version const`);
  assert.equal(typeof doc.name === 'string' && doc.name.trim().length > 0, true, `${label}: non-blank name`);

  const idRe = new RegExp(v2Schema.$defs.Identifier.pattern);
  const protoNames = new Set(['__proto__', 'constructor', 'prototype']);
  const dataUrlRe = new RegExp(v2Schema.$defs.ImageFabric.properties.dataUrl.pattern);
  const hexRe = new RegExp(v2Schema.$defs.HexColour.pattern);

  // QuiltSettings checks
  for (const forbidden of ['width', 'height', 'blocks', '__proto__', 'constructor', 'prototype']) {
    assert.equal(hasOwn(doc.quilt, forbidden), false, `${label}: quilt must not contain '${forbidden}'`);
  }
  if (hasOwn(doc.quilt, 'bindingFabricId')) {
    assert.equal(idRe.test(doc.quilt.bindingFabricId) && !protoNames.has(doc.quilt.bindingFabricId), true, `${label}: bindingFabricId`);
  }
  if (hasOwn(doc.quilt, 'onHand')) {
    const units = new Set(v2Schema.$defs.QuiltSettings.properties.onHand.additionalProperties.properties.unit.enum);
    const { minimum, maximum } = v2Schema.$defs.QuiltSettings.properties.onHand.additionalProperties.properties.amount;
    for (const [k, entry] of Object.entries(doc.quilt.onHand)) {
      assert.equal(idRe.test(k) && !protoNames.has(k), true, `${label}: onHand key '${k}'`);
      assert.deepEqual(Object.keys(entry).sort(), ['amount', 'unit'], `${label}: onHand entry keys`);
      assert.equal(units.has(entry.unit), true, `${label}: onHand unit '${entry.unit}'`);
      assert.equal(typeof entry.amount === 'number' && entry.amount >= minimum && entry.amount <= maximum, true, `${label}: onHand amount range`);
      if (entry.unit !== 'yard') assert.equal(Number.isInteger(entry.amount), true, `${label}: non-yard onHand must be integer`);
    }
  }
  if (hasOwn(doc.quilt, 'cutDone')) {
    const pipeRe = new RegExp(v2Schema.$defs.QuiltSettings.properties.cutDone.propertyNames.pattern);
    for (const [k, count] of Object.entries(doc.quilt.cutDone)) {
      assert.equal(k.length <= 200 && pipeRe.test(k), true, `${label}: cutDone key '${k}' must contain '|'`);
      assert.equal(Number.isInteger(count) && count >= 1 && count <= 1000000, true, `${label}: cutDone count`);
    }
  }

  // Fabrics checks
  const colorFields = new Set(Object.keys(v2Schema.$defs.ColorFabric.properties));
  const imageFields = new Set(Object.keys(v2Schema.$defs.ImageFabric.properties));
  const seenFabrics = new Set();
  for (const f of doc.fabrics) {
    assert.equal(idRe.test(f.id) && !protoNames.has(f.id) && !seenFabrics.has(f.id), true, `${label}: unique fabric id '${f.id}'`);
    seenFabrics.add(f.id);
    assert.equal(hasOwn(f, 'pack'), false, `${label}: disallowed 'pack' field on fabric '${f.id}'`);
    if (f.kind === 'color') {
      for (const k of Object.keys(f)) assert.equal(colorFields.has(k), true, `${label}: unexpected color fabric field '${k}'`);
      assert.equal(hexRe.test(f.color), true, `${label}: hex color on fabric '${f.id}'`);
    } else if (f.kind === 'image') {
      for (const k of Object.keys(f)) assert.equal(imageFields.has(k), true, `${label}: unexpected image fabric field '${k}'`);
      assert.equal(dataUrlRe.test(f.dataUrl), true, `${label}: image dataUrl pattern on '${f.id}'`);
      assert.equal(Number.isFinite(f.widthIn) && f.widthIn > 0, true, `${label}: positive widthIn`);
    } else {
      assert.fail(`${label}: unknown fabric kind '${f.kind}'`);
    }
    if (hasOwn(f, 'boughtAs')) assert.equal(typeof f.boughtAs, 'string', `${label}: boughtAs must be string`);
    if (hasOwn(f, 'directional')) assert.equal(f.directional, true, `${label}: directional`);
  }

  // Shapes checks
  const seenShapes = new Set();
  for (const s of doc.shapes) {
    assert.equal(idRe.test(s.id) && !protoNames.has(s.id) && !seenShapes.has(s.id), true, `${label}: unique shape id '${s.id}'`);
    seenShapes.add(s.id);
    if (s.type === 'custom') {
      assert.equal(s.params, null, `${label}: custom shape params null`);
      assert.equal(Array.isArray(s.points) && s.points.length >= 3 && s.points.length <= 1000, true, `${label}: custom shape points`);
    } else {
      assert.equal(hasOwn(s, 'points'), false, `${label}: built-in shape omits points`);
      assert.equal(typeof s.params === 'object' && s.params !== null, true, `${label}: built-in shape params`);
    }
  }

  // Blocks, layout, order checks
  assert.equal(Array.isArray(doc.blocks), true, `${label}: blocks array`);
  assert.equal(typeof doc.layout === 'object' && doc.layout !== null, true, `${label}: layout object`);
  assert.equal(Array.isArray(doc.layout.borders), true, `${label}: layout.borders array`);
  assert.equal(typeof doc.layout.centre.width === 'number' && doc.layout.centre.width > 0 && doc.layout.centre.width <= 1000, true, `${label}: centre.width`);
  assert.equal(typeof doc.layout.centre.height === 'number' && doc.layout.centre.height > 0 && doc.layout.centre.height <= 1000, true, `${label}: centre.height`);
  assert.equal(Array.isArray(doc.layout.centre.pieces), true, `${label}: centre.pieces`);
  assert.equal(Array.isArray(doc.layout.centre.grids), true, `${label}: centre.grids`);
  assert.equal(Array.isArray(doc.order), true, `${label}: order array`);
  assert.equal(new Set(doc.order).size, doc.order.length, `${label}: unique ids in order`);
  for (const oid of doc.order) assert.equal(idRe.test(oid) && !protoNames.has(oid), true, `${label}: order id '${oid}'`);
}

// 2. Legacy v1 sample files upgrade bit-for-bit identically, match schema basics, and load cleanly through the store
for (const slug of ['churn-dash', 'ohio-star', 'sawtooth-star']) {
  const v1Raw = JSON.parse(fs.readFileSync(path.join(v1SamplesDir, `${slug}.quilt`), 'utf8'));
  assert.equal(isV1Quilt(v1Raw), true, `${slug} is Format 1`);
  const { file: upgraded, repairs } = upgradeV1Object(v1Raw);
  assert.deepEqual(repairs, { ...NO_V1_REPAIRS }, `${slug} upgrades with 0 repairs`);
  assert.equal(upgraded.version, 2);
  assert.equal(isV1Quilt(upgraded), false);
  assert.equal('width' in upgraded.quilt, false);
  assert.equal('height' in upgraded.quilt, false);

  const activeFixture = JSON.parse(fs.readFileSync(path.join(gateFixturesDir, `${slug}.quilt`), 'utf8'));
  assert.deepEqual(upgraded, activeFixture, `${slug}: matches Format 2 gate fixture`);
  assertMatchesV2SchemaBasics(upgraded, slug);

  const seen = viewUpgraded(upgraded);
  assert.deepEqual([seen.width, seen.height], [v1Raw.quilt.width, v1Raw.quilt.height], `${slug}: dimensions preserved`);
  assert.deepEqual(JSON.parse(JSON.stringify(seen.pieces.map(({ origin, ...piece }) => piece))), v1Raw.pieces, `${slug}: visual pieces match v1 bit-for-bit`);

  const loaded = loadThroughStore(upgraded);
  assert.deepEqual(loaded.repairs, loaded.noRepairs, `${slug}: store opens upgraded file with 0 repairs`);
  assert.deepEqual(loaded.exported, upgraded, `${slug}: store re-exports upgraded file identically`);
}

// 3. Linked-block Format 1 upgrade and repair cases
function makeV1LinkedNinePatch() {
  const parts = Array.from({ length: 9 }, (_, i) => ({
    id: 'p' + (i + 1), shapeId: 'shp_sq3', x: 1.5 + 3 * (i % 3), y: 1.5 + 3 * Math.floor(i / 3),
    rotation: 0, flipX: 1, flipY: 1, scale: 1,
  }));
  const pieces = [];
  for (let b = 1; b <= 12; b++) {
    const col = (b - 1) % 3, row = Math.floor((b - 1) / 3);
    for (const part of parts) {
      pieces.push({
        id: `pc_${b}_${part.id}`, shapeId: 'shp_sq3',
        fabricId: ['p1', 'p3', 'p5', 'p7', 'p9'].includes(part.id) ? 'fab_navy' : 'fab_cream',
        x: part.x + 9 * col, y: part.y + 9 * row, rotation: 0, flipX: 1, flipY: 1, scale: 1, fill: {},
        block: { id: 'blk_9p', placed: 'b' + b, part: part.id },
      });
    }
  }
  return {
    app: 'quilt-designer', version: 1, name: 'A quilt.blocks',
    quilt: { width: 27, height: 36, blocks: [{ id: 'blk_9p', name: 'Nine Patch', width: 9, height: 9, parts }] },
    shapes: [{ id: 'shp_sq3', name: 'Square 3', type: 'square', params: { size: 3 }, points: [[0, 0], [3, 0], [3, 3], [0, 3]] }],
    fabrics: [
      { id: 'fab_navy', name: 'Navy', kind: 'color', color: '#22344f' },
      { id: 'fab_cream', name: 'Cream', kind: 'color', color: '#f3ead8' },
    ],
    pieces, locked: false,
  };
}

{
  // Clean 3x4 linked grid
  const { file: quilt, repairs } = upgradeV1Object(makeV1LinkedNinePatch());
  assert.deepEqual(repairs, { ...NO_V1_REPAIRS });
  assert.equal(quilt.blocks.length, 1);
  assert.equal(quilt.layout.centre.grids.length, 1);
  assert.equal(quilt.layout.centre.pieces.length, 0);
  assert.equal(quilt.layout.centre.grids[0].cells.length, 12);
}

{
  // D3-3: placed block b3 differs in fabric/fill -> freed to 9 loose pieces with blocksFreed: 1
  const v1 = makeV1LinkedNinePatch();
  v1.pieces = v1.pieces.map((p) => (p.id === 'pc_3_p1' ? { ...p, fabricId: 'fab_cream', fill: { rotation: 30 } } : p));
  const { file: quilt, repairs } = upgradeV1Object(v1);
  assert.deepEqual(repairs, { ...NO_V1_REPAIRS, blocksFreed: 1 });
  assert.equal(quilt.layout.centre.pieces.length, 9);
  const freed = quilt.layout.centre.pieces.find((p) => p.id === 'pc_3_p1');
  assert.deepEqual([freed.fabricId, freed.fill, 'block' in freed], ['fab_cream', { rotation: 30 }, false]);
}

{
  // Duplicate linked piece -> unlinked with blockPiecesUnlinked: 1
  const v1 = makeV1LinkedNinePatch();
  v1.pieces.push({ ...v1.pieces[4], id: 'pc_ya2f0ifxqob', x: 7.5 });
  const { file: quilt, repairs } = upgradeV1Object(v1);
  assert.deepEqual(repairs, { ...NO_V1_REPAIRS, blockPiecesUnlinked: 1 });
  assert.equal(quilt.layout.centre.pieces.length, 1);
  assert.equal(quilt.layout.centre.pieces[0].id, 'pc_ya2f0ifxqob');
}

{
  // Thin definition (0.00001") -> every linked piece unlinked as loose pieces
  const v1 = makeV1LinkedNinePatch();
  v1.quilt.blocks[0].width = 0.00001;
  v1.quilt.blocks[0].height = 0.00001;
  const { file: quilt, repairs } = upgradeV1Object(v1);
  assert.deepEqual(repairs, { ...NO_V1_REPAIRS, blockPiecesUnlinked: 108 });
  assert.deepEqual([quilt.blocks, quilt.layout.centre.grids, quilt.layout.centre.pieces.length], [[], [], 108]);
}

{
  // Sashing strip holding an unknown field ('note') is not adopted into grid.sashing, then stored clean
  const v1 = makeV1LinkedNinePatch();
  for (const pc of v1.pieces) {
    const b = Number(pc.block.placed.slice(1)) - 1;
    pc.x += (b % 3) * 2;
    pc.y += Math.floor(b / 3) * 2;
  }
  v1.quilt.width = 31;
  v1.quilt.height = 42;
  v1.shapes.push(
    { id: 'shp_u', name: 'Sashing 9×2', type: 'rectangle', params: { w: 9, h: 2 }, points: [[0, 0], [9, 0], [9, 2], [0, 2]] },
    { id: 'shp_h', name: 'Sashing 31×2', type: 'rectangle', params: { w: 31, h: 2 }, points: [[0, 0], [31, 0], [31, 2], [0, 2]] },
  );
  const strips = [];
  for (let r = 0; r < 4; r++) {
    for (const [c, x] of [[0, 10], [1, 21]]) {
      strips.push({ id: `su_${r}_${c}`, shapeId: 'shp_u', x, y: r * 11 + 4.5, rotation: 90, flipX: 1, flipY: 1, scale: 1, fabricId: 'fab_cream', fill: {} });
    }
  }
  for (const [r, y] of [[0, 10], [1, 21], [2, 32]]) {
    strips.push({ id: `sh_${r}`, shapeId: 'shp_h', x: 15.5, y, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: 'fab_cream', fill: {} });
  }
  const cleanSashed = upgradeV1Object({ ...v1, pieces: [...v1.pieces, ...strips] }).file;
  assert.equal(Boolean(cleanSashed.layout.centre.grids[0].sashing), true, 'clean sashing strips adopted');
  assert.equal(cleanSashed.layout.centre.pieces.length, 0);

  const markedStrips = structuredClone(strips);
  markedStrips[0].note = 'mine';
  const markedSashed = upgradeV1Object({ ...v1, pieces: [...v1.pieces, ...markedStrips] }).file;
  assert.equal(markedSashed.layout.centre.grids[0].sashing, null, 'marked sashing strip prevents sashing adoption');
  assert.equal(markedSashed.layout.centre.pieces.length, strips.length);
  assert.equal(markedSashed.layout.centre.pieces.some((pc) => 'note' in pc), false, 'unknown field dropped on stored loose piece');
}

const failures = [];
let passedCases = 0;
function runCase(name, fn) {
  try {
    fn();
    passedCases += 1;
  } catch (err) {
    failures.push({ name, message: err && err.message ? err.message : String(err) });
  }
}

// 4. Fabric boughtAs / pack parity & guide state (onHand, cutDone) parity
runCase('boughtAs/pack fabric fields & onHand/cutDone parity', () => {
  const v1 = makeMinimalV1({
    quilt: {
      width: 12,
      height: 12,
      bindingFabricId: 'fab_color',
      onHand: {
        fab_zero_yd: { amount: 0, unit: 'yard' },
        fab_zero_fq: { amount: 0, unit: 'fatQuarter' },
        fab_max: { amount: 1000, unit: 'yard' },
        fab_over: { amount: 1001, unit: 'yard' },
        fab_neg: { amount: -1, unit: 'yard' },
        fab_frac_fq: { amount: 1.5, unit: 'fatQuarter' },
        fab_frac_yd: { amount: 1.5, unit: 'yard' },
      },
      cutDone: {
        'fab_color|sq3': 2,
        'no_pipe_key': 3,
        'fab_color|zero': 0,
        'fab_color|too_big': 1000001,
      },
      sewing: { triangles: 'sew', triangleSquares: 'twoAtATime', flyingGeese: 'stitchAndFlip' },
    },
    fabrics: [
      { id: 'fab_color', name: 'Solid', kind: 'color', color: '#22344f', boughtAs: 'fatQuarter', pack: 'charm', directional: true },
      { id: 'fab_color_bad_ba', name: 'BadBoughtAs', kind: 'color', color: '#abc', boughtAs: 42, directional: false },
      { id: 'fab_img', name: 'Print', kind: 'image', dataUrl: VALID_PNG_DATA_URL, imgW: 1, imgH: 1, widthIn: 8, boughtAs: 'layerCake', directional: true },
      { id: 'fab_img_bad_ba', name: 'PrintBad', kind: 'image', dataUrl: VALID_PNG_DATA_URL, imgW: 1, imgH: 1, widthIn: 6, boughtAs: null },
      { id: 'fab_unknown_ba', name: 'Future', kind: 'color', color: '#112233', boughtAs: 'futurePack' },
    ],
    pieces: [{ id: 'pc_1', shapeId: 'shp_sq', fabricId: 'fab_color', x: 1.5, y: 1.5, rotation: 0, flipX: 1, flipY: 1, scale: 1, fill: {} }],
  });

  const { file: upgraded, repairs } = upgradeV1Object(v1);
  assert.deepEqual(repairs, { ...NO_V1_REPAIRS });

  const byId = new Map(upgraded.fabrics.map((f) => [f.id, f]));
  assert.equal(byId.get('fab_color').boughtAs, 'fatQuarter', 'solid fabric preserves boughtAs');
  assert.equal(hasOwn(byId.get('fab_color'), 'pack'), false, 'solid fabric strips stray pack field');
  assert.equal(byId.get('fab_color').directional, true);
  assert.equal(hasOwn(byId.get('fab_color_bad_ba'), 'boughtAs'), false, 'non-string boughtAs stripped on solid fabric');
  assert.equal(hasOwn(byId.get('fab_color_bad_ba'), 'directional'), false, 'false directional stripped');
  assert.equal(byId.get('fab_color_bad_ba').color, '#aabbcc', '3-digit hex expanded to 6-digit');
  assert.equal(byId.get('fab_img').boughtAs, 'layerCake', 'image fabric preserves boughtAs');
  assert.equal(byId.get('fab_img').directional, true);
  assert.equal(hasOwn(byId.get('fab_img_bad_ba'), 'boughtAs'), false, 'non-string boughtAs stripped on image fabric');
  assert.equal(byId.get('fab_unknown_ba').boughtAs, 'futurePack', 'unknown string boughtAs preserved per schema');

  assert.deepEqual(upgraded.quilt.onHand, {
    fab_zero_yd: { amount: 0, unit: 'yard' },
    fab_zero_fq: { amount: 0, unit: 'fatQuarter' },
    fab_max: { amount: 1000, unit: 'yard' },
    fab_frac_yd: { amount: 1.5, unit: 'yard' },
  }, 'onHand keeps 0..1000 and drops >1000 / negative / non-integer non-yard');

  assert.deepEqual(upgraded.quilt.cutDone, { 'fab_color|sq3': 2 }, 'cutDone requires pipe separator and valid count');
  assert.deepEqual(upgraded.quilt.sewing, { triangles: 'sew', flyingGeese: 'stitchAndFlip' });
  assertMatchesV2SchemaBasics(upgraded, 'rich-v1');

  const loaded = loadThroughStore(upgraded);
  assert.deepEqual(loaded.repairs, loaded.noRepairs, 'rich upgraded v1 opens in the store with 0 repairs');
  assert.deepEqual(loaded.exported, upgraded, 'rich upgraded v1 round-trips identically through the store');
});

// 5. Prototype-name hardening (__proto__, constructor, prototype)
runCase('prototype-name hardening on quilt, fill, and IDs', () => {
  const rawJson = `{
    "app": "quilt-designer",
    "version": 1,
    "name": "Proto test",
    "quilt": {
      "width": 12,
      "height": 12,
      "__proto__": { "polluted": true },
      "constructor": "evil",
      "prototype": "evil",
      "customOk": "kept",
      "bindingFabricId": "__proto__",
      "onHand": { "__proto__": { "amount": 1, "unit": "yard" }, "constructor": { "amount": 1, "unit": "yard" } },
      "cutDone": { "__proto__": 1 }
    },
    "shapes": [{ "id": "shp_sq", "name": "Square", "type": "square", "params": { "size": 3 }, "points": [[0, 0], [3, 0], [3, 3], [0, 3]] }],
    "fabrics": [{ "id": "fab_a", "name": "Navy", "kind": "color", "color": "#22344f" }],
    "pieces": [{
      "id": "pc_1",
      "shapeId": "shp_sq",
      "fabricId": "fab_a",
      "x": 1.5,
      "y": 1.5,
      "rotation": 0,
      "flipX": 1,
      "flipY": 1,
      "scale": 1,
      "fill": { "__proto__": { "polluted": true }, "constructor": 1, "prototype": 2, "rotation": 45, "customFill": "ok" }
    }],
    "locked": false
  }`;
  const { file: upgraded } = upgradeV1Json(rawJson);
  for (const protoKey of ['__proto__', 'constructor', 'prototype']) {
    assert.equal(hasOwn(upgraded.quilt, protoKey), false, `quilt strips own '${protoKey}'`);
    assert.equal(hasOwn(upgraded.layout.centre.pieces[0].fill, protoKey), false, `fill strips own '${protoKey}'`);
  }
  assert.equal(Object.getPrototypeOf(upgraded.quilt), Object.prototype);
  assert.equal(Object.getPrototypeOf(upgraded.layout.centre.pieces[0].fill), Object.prototype);
  assert.equal(upgraded.quilt.customOk, 'kept', 'non-prototype custom quilt field preserved');
  assert.equal(upgraded.layout.centre.pieces[0].fill.rotation, 45);
  assert.equal(upgraded.layout.centre.pieces[0].fill.customFill, 'ok');
  assert.equal(hasOwn(upgraded.quilt, 'bindingFabricId'), false, 'prototype-name bindingFabricId dropped');
  assert.equal(hasOwn(upgraded.quilt, 'onHand'), false, 'prototype-only onHand dropped');
  assert.equal(hasOwn(upgraded.quilt, 'cutDone'), false, 'prototype-only cutDone dropped');

  for (const badId of ['__proto__', 'constructor', 'prototype']) {
    const v1Bind = makeMinimalV1({ quilt: { width: 12, height: 12, bindingFabricId: badId } });
    assert.equal(hasOwn(upgradeV1Object(v1Bind).file.quilt, 'bindingFabricId'), false, `bindingFabricId '${badId}' dropped`);

    assert.throws(
      () => upgradeV1Object(makeMinimalV1({ pieces: [{ id: badId, shapeId: 'shp_sq', fabricId: 'fab_a', x: 1, y: 1, rotation: 0, flipX: 1, flipY: 1, scale: 1 }] })),
      /cannot be read/i,
      `piece.id '${badId}' rejected`
    );
    assert.throws(
      () => upgradeV1Object(makeMinimalV1({ pieces: [{ id: 'pc_1', shapeId: badId, fabricId: 'fab_a', x: 1, y: 1, rotation: 0, flipX: 1, flipY: 1, scale: 1 }] })),
      /cannot be read/i,
      `piece.shapeId '${badId}' rejected`
    );
    assert.throws(
      () => upgradeV1Object(makeMinimalV1({ pieces: [{ id: 'pc_1', shapeId: 'shp_sq', fabricId: badId, x: 1, y: 1, rotation: 0, flipX: 1, flipY: 1, scale: 1 }] })),
      /cannot be read/i,
      `piece.fabricId '${badId}' rejected`
    );
    assert.throws(
      () => upgradeV1Object(makeMinimalV1({ shapes: [{ id: badId, name: 'Bad', type: 'square', params: { size: 3 }, points: [[0, 0], [3, 0], [3, 3], [0, 3]] }] })),
      /cannot be read/i,
      `shape.id '${badId}' rejected`
    );
    assert.throws(
      () => upgradeV1Object(makeMinimalV1({ fabrics: [{ id: badId, name: 'Bad', kind: 'color', color: '#112233' }] })),
      /cannot be read/i,
      `fabric.id '${badId}' rejected`
    );
  }
});

// 6. Future version refusal & valid v2 passthrough
runCase('future version refused even with allowV2: true', () => {
  const validV2 = upgradeV1Object(makeMinimalV1()).file;
  const pass = upgradeV1Object(validV2, { allowV2: true });
  assert.equal(pass.alreadyV2, true, 'allowV2 passes valid v2 through with alreadyV2: true');
  assert.deepEqual(pass.repairs, { ...NO_V1_REPAIRS });
  assert.deepEqual(pass.file, validV2);

  for (const futureVersion of [3, 999, '3']) {
    const future = { ...validV2, version: futureVersion };
    assert.throws(
      () => upgradeV1Object(future, { allowV2: true }),
      /format|version/i,
      `version ${futureVersion} refused even with allowV2: true`
    );
    assert.throws(
      () => upgradeV1Json(JSON.stringify(future), { allowV2: true }),
      /format|version/i,
      `upgradeV1Json refuses version ${futureVersion} even with allowV2: true`
    );
  }
});

// 7. Base64 padding parity in parsedRasterDataUrl
runCase('base64 padding parity rejects AA= and malformed data URLs', () => {
  for (const [label, badUrl] of [
    ['invalid 3-char padded AA=', 'data:image/png;base64,AA='],
    ['invalid 2-char padded A=', 'data:image/png;base64,A='],
    ['invalid 1-char A', 'data:image/png;base64,A'],
    ['invalid 3-char A==', 'data:image/png;base64,A=='],
    ['whitespace newline inside base64', 'data:image/png;base64,AA==\n'],
  ]) {
    const v1 = makeMinimalV1({
      fabrics: [{ id: 'fab_a', name: 'BadImg', kind: 'image', dataUrl: badUrl, imgW: 1, imgH: 1, widthIn: 6 }],
    });
    const { file: upgraded, repairs } = upgradeV1Object(v1);
    assert.equal(repairs.picturesLost, 1, `${label}: picturesLost incremented`);
    assert.deepEqual(upgraded.fabrics[0], { id: 'fab_a', name: 'BadImg', kind: 'color', color: '#bdbdbd' }, `${label}: replaced with grey fallback`);
  }

  const upperMime = VALID_PNG_DATA_URL.replace('image/png', 'IMAGE/PNG');
  const { file: okUpgraded, repairs: okRepairs } = upgradeV1Object(makeMinimalV1({
    fabrics: [{ id: 'fab_a', name: 'GoodImg', kind: 'image', dataUrl: upperMime, imgW: 1, imgH: 1, widthIn: 6 }],
  }));
  assert.equal(okRepairs.picturesLost, 0);
  assert.equal(okUpgraded.fabrics[0].kind, 'image');
  assert.equal(okUpgraded.fabrics[0].dataUrl, VALID_PNG_DATA_URL);
});

// 8. Runtime parity with js/geometry.js and js/record-checks.js
// Compare two independent paths from the same untrusted values. Reopening
// only the converted file would miss fields the converter silently dropped.
const damagedPrint = {
  id: 'fab_a', name: 'Print', kind: 'image', dataUrl: 'data:image/png;base64,AA=', imgW: 1, imgH: 1, widthIn: 8,
  boughtAs: 'fatQuarter', directional: true, color: '#112233', pack: 'charm',
};
const greyPrint = { id: 'fab_a', name: 'Print', kind: 'color', color: '#bdbdbd' };
const greyDirectionalPrint = { ...greyPrint, boughtAs: 'fatQuarter', directional: true };
runCase('runtime parity: damaged pictures keep valid purchase and cutting settings', () => {
  assert.deepEqual(recordChecks.repairFabric(damagedPrint), greyDirectionalPrint);
  for (const [label, changes, expected] of [
    ['bad padding', {}, greyDirectionalPrint],
    ['invalid dimensions', { dataUrl: VALID_PNG_DATA_URL, imgW: -1 }, greyDirectionalPrint],
    ['unknown fabric kind', { kind: 'plaid' }, greyDirectionalPrint],
    ['future purchase unit', { dataUrl: 'data:,', boughtAs: 'futurePack', directional: false }, { ...greyPrint, boughtAs: 'futurePack' }],
    ['invalid settings', { boughtAs: 42, directional: 'true' }, greyPrint],
  ]) {
    const raw = { ...damagedPrint, ...changes };
    const { file, repairs } = upgradeV1Object(makeMinimalV1({ fabrics: [{ ...raw }] }));
    assert.deepEqual(repairs, { ...NO_V1_REPAIRS, picturesLost: 1 }, label);
    assert.deepEqual(file.fabrics, [expected], label);
    assertMatchesV2SchemaBasics(file, label);
    const current = store.readProjectFile({ ...file, fabrics: [raw] });
    assert.deepEqual(current.repairs, { ...store.NO_REPAIRS, picturesLost: 1 }, label);
    assert.deepEqual(current.opened.fabrics, [expected], label);
    const reopened = store.readProjectFile(file);
    assert.deepEqual(reopened.repairs, store.NO_REPAIRS, label);
    assert.deepEqual(reopened.opened.fabrics, [expected], label);
  }
});

function compareQuiltFields(changes, label) {
  const input = makeMinimalV1();
  Object.assign(input.quilt, changes);
  const { file } = upgradeV1Object(input);
  const { exported } = loadThroughStore({ ...file, quilt: changes });
  assert.deepEqual(file.quilt, exported.quilt, label);
}

const { settingFields, sewingRules, onHandRules, tickRules } = cutPlan;
for (const { field, choices, min, max } of settingFields) {
  runCase('runtime parity: ' + field, () => {
    const values = choices || [min - 1, min, min + 0.75, max, max + 1];
    for (const value of [...values, String(values[1]), -1, null, false, 'invalid'])
      compareQuiltFields({ [field]: value }, field + ' = ' + JSON.stringify(value));
  });
}

runCase('runtime parity: triangle choices and binding', () => {
  for (const [kind, choices] of Object.entries(sewingRules)) {
    for (const choice of [...choices, 'unknown'])
      compareQuiltFields({ sewing: { [kind]: choice } }, kind + ' = ' + choice);
  }
  for (const bindingGrain of ['bias', 'straight', 'diagonal', 1, null])
    compareQuiltFields({ bindingFabricId: 'fab_a', bindingGrain }, 'binding grain ' + bindingGrain);
});

runCase('runtime parity: on-hand units, amount limits and cutting progress keys', () => {
  const { maxAmount, units, maxFabrics } = onHandRules;
  const { maxKeyLength, keySeparator, maxCount, maxRows } = tickRules;
  const onHand = {};
  for (const unit of [...units, 'unknown']) {
    for (const amount of [0, 0.25, maxAmount, maxAmount + 1, '1'])
      onHand['f' + Object.keys(onHand).length] = { amount, unit, extra: 'discard' };
  }
  const key = keySeparator + 'a'.repeat(maxKeyLength - 1);
  const cutDone = { [key]: maxCount, [key + 'b']: 1, 'a|b': maxCount + 1, 'a|c': 0, 'a|d': 1.5, noSeparator: 2 };
  compareQuiltFields({ onHand, cutDone }, 'stock and checkmark validation');
  const entries = (limit, prefix, value) => Object.fromEntries(Array.from({ length: limit + 1 }, (_, i) => [prefix + i, value]));
  compareQuiltFields({ onHand: entries(maxFabrics, 'f', { amount: 1, unit: 'yard' }),
    cutDone: entries(maxRows, 'a' + keySeparator, 1) }, 'stock and checkmark limits');
});

runCase('runtime parity: shapeParams and isOutline', () => {
  const v1Shapes = makeMinimalV1({
    shapes: [
      { id: 'shp_px', name: 'PxRect', type: 'rectangle', params: { w: '3px', h: 2 }, points: null },
      { id: 'shp_neg', name: 'Neg', type: 'square', params: { size: -2 }, points: null },
      { id: 'shp_choice', name: 'BadAngle', type: 'angleDiamond', params: { side: 2, angle: 99 }, points: null },
      { id: 'shp_px_pts', name: 'PxWith3Pts', type: 'rectangle', params: { w: '3px', h: 2 }, points: [[0, 0], [3, 0], [3, 2], [0, 2]] },
      { id: 'shp_degen', name: 'ZeroArea', type: 'custom', params: null, points: [[0, 0], [1, 0], [2, 0]] },
    ],
    pieces: [],
  });
  const { file: upgradedShapes, repairs: shapeRepairs } = upgradeV1Object(v1Shapes);
  assert.equal(shapeRepairs.shapesRebuilt, 3, 'rebuildable built-in shapes with invalid params substitute defaults');
  assert.equal(shapeRepairs.shapesRemoved, 0, 'degenerate custom outline and rebuildable built-ins are NOT dropped');
  const sById = new Map(upgradedShapes.shapes.map((s) => [s.id, s]));
  assert.deepEqual(sById.get('shp_px').params, { w: 6, h: 2 }, 'shapeParams rejects "3px" and substitutes default w: 6');
  assert.deepEqual(sById.get('shp_neg').params, { size: 3 }, 'shapeParams substitutes default 3 on negative size');
  assert.deepEqual(sById.get('shp_choice').params, { side: 2, angle: 60 }, 'listedChoice substitutes default 60');
  assert.equal(sById.get('shp_px_pts').type, 'custom', '3x2 points with invalid "3px" param preserved as custom outline');
  assert.deepEqual(sById.get('shp_px_pts').points, [[0, 0], [3, 0], [3, 2], [0, 2]]);
  assert.equal(sById.get('shp_degen').type, 'custom', 'zero-area custom outline kept so Check before you cut can flag it');
  assert.deepEqual(sById.get('shp_degen').points, [[0, 0], [1, 0], [2, 0]]);
});

runCase('runtime parity: normAngle thousandths and no -0', () => {
  const v1Angle = makeV1LinkedNinePatch();
  v1Angle.pieces = v1Angle.pieces.map((p) => (p.block.placed === 'b1' ? { ...p, rotation: 0.0104 } : p));
  const angleRes = upgradeV1Object(v1Angle);
  assert.deepEqual(angleRes.repairs, { ...NO_V1_REPAIRS }, '0.0104 deg rounds to 0.01 deg (thousandths) and stays intact in grid');
  assert.equal(angleRes.file.layout.centre.grids.length, 1);
  assert.equal(angleRes.file.layout.centre.pieces.length, 0);

  const v1MinusZero = makeV1LinkedNinePatch();
  v1MinusZero.pieces = v1MinusZero.pieces.map((p) => (p.block.placed === 'b1' ? { ...p, rotation: -0 } : p));
  const mzRes = upgradeV1Object(v1MinusZero);
  assert.deepEqual(mzRes.repairs, { ...NO_V1_REPAIRS });
  assert.equal(Object.is(mzRes.file.layout.centre.grids[0].cells[0].copy.rotation, -0), false, 'rotation never -0');
});

runCase('runtime parity: libraryEntries counts non-object and non-array removals', () => {
  const v1NonObj = makeMinimalV1({
    shapes: [null, 42, 'bad', { id: 'shp_sq', name: 'Square', type: 'square', params: { size: 3 }, points: [[0, 0], [3, 0], [3, 3], [0, 3]] }],
    fabrics: ['bad', null, { id: 'fab_a', name: 'Navy', kind: 'color', color: '#22344f' }],
  });
  const nonObjRes = upgradeV1Object(v1NonObj);
  assert.equal(nonObjRes.repairs.shapesRemoved, 3, 'non-object shape entries counted in shapesRemoved');
  assert.equal(nonObjRes.repairs.fabricsRemoved, 2, 'non-object fabric entries counted in fabricsRemoved');

  const v1NotArr = makeMinimalV1({ shapes: 'not-an-array', fabrics: 123, pieces: [] });
  const notArrRes = upgradeV1Object(v1NotArr);
  assert.equal(notArrRes.repairs.shapesRemoved, 1, 'non-array shapes increments shapesRemoved');
  assert.equal(notArrRes.repairs.fabricsRemoved, 1, 'non-array fabrics increments fabricsRemoved');
});

// 9. CLI modes, strict flags, atomic rollback, symlink safety, bounded reads, and error handling
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'quiltplanner-v1-cli-'));
try {
  runCase('the converter works from a standalone copy with no application modules', () => {
    const standalone = path.join(tmpDir, 'upgrade.mjs');
    fs.copyFileSync(scriptPath, standalone);
    const input = makeMinimalV1({ fabrics: [damagedPrint] });
    input.quilt.bindingGrain = 'bias';
    const text = execFileSync(process.execPath, [standalone, '--stdin'], {
      cwd: tmpDir, input: JSON.stringify(input), encoding: 'utf8', stdio: 'pipe',
    });
    const converted = JSON.parse(text);
    assert.deepEqual(converted, upgradeV1Object(input).file);
    assert.deepEqual(converted.fabrics, [greyDirectionalPrint]);
  });
  const sampleIn = path.join(v1SamplesDir, 'churn-dash.quilt');
  const outPath = path.join(tmpDir, 'out.quilt');
  execFileSync(process.execPath, [scriptPath, sampleIn, outPath], { stdio: 'pipe' });
  const cliOut = JSON.parse(fs.readFileSync(outPath, 'utf8'));
  assert.equal(cliOut.version, 2);

  runCase('CLI --help, -h, single-arg stdout, and --stdin', () => {
    for (const flag of ['--help', '-h']) {
      const res = runCliProc([flag]);
      assert.equal(res.status, 0, `${flag} exits 0`);
      assert.match(res.stdout, /Usage:/);
    }

    const singleIn = path.join(tmpDir, 'single.quilt');
    fs.copyFileSync(sampleIn, singleIn);
    const before = fs.readFileSync(singleIn, 'utf8');
    const res = runCliProc([singleIn]);
    assert.equal(res.status, 0, 'single-arg <in> exits 0');
    assert.deepEqual(JSON.parse(res.stdout), cliOut);
    assert.equal(fs.readFileSync(singleIn, 'utf8'), before, 'single-arg <in> does not modify input');

    const stdinOut = execFileSync(process.execPath, [scriptPath, '--stdin'], {
      input: fs.readFileSync(sampleIn, 'utf8'),
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    assert.deepEqual(JSON.parse(stdinOut), cliOut);
  });

  runCase('CLI rejects conflicting --stdin, unknown flags (no --dry-run file), and supports --', () => {
    for (const badArgs of [['--stdin', '--in-place'], ['--stdin', sampleIn], ['--in-place', '--stdin', sampleIn]]) {
      const res = runCliProc(badArgs, { input: fs.readFileSync(sampleIn, 'utf8') });
      assert.equal(res.status, 1, `${badArgs.join(' ')} exits 1`);
      assert.match(res.stderr, /--stdin/);
    }

    const copyIn = path.join(tmpDir, 'old.quilt');
    fs.copyFileSync(sampleIn, copyIn);
    const dryRunRes = runCliProc([copyIn, '--dry-run'], { cwd: tmpDir });
    assert.equal(dryRunRes.status, 1, 'old.quilt --dry-run exits 1');
    assert.match(dryRunRes.stderr, /unknown option|--dry-run/i);
    assert.equal(fs.existsSync(path.join(tmpDir, '--dry-run')), false, 'must NOT create --dry-run file');

    const badShort = runCliProc(['-z', copyIn], { cwd: tmpDir });
    assert.equal(badShort.status, 1, 'unknown short flag exits 1');
    assert.match(badShort.stderr, /unknown option|-z/i);

    const dashIn = path.join(tmpDir, '-dashed.quilt');
    fs.copyFileSync(sampleIn, dashIn);
    const dashRes = runCliProc(['--', '-dashed.quilt'], { cwd: tmpDir });
    assert.equal(dashRes.status, 0, '`-- -dashed.quilt` succeeds');
    assert.deepEqual(JSON.parse(dashRes.stdout), cliOut);
  });

  runCase('CLI multi-file --in-place skips rewriting already-v2 file (mtime & bytes preserved)', () => {
    const f1 = path.join(tmpDir, 'multi1.quilt');
    const f2 = path.join(tmpDir, 'multi2.quilt');
    const alreadyV2Path = path.join(tmpDir, 'already-v2.quilt');
    fs.copyFileSync(sampleIn, f1);
    fs.copyFileSync(path.join(v1SamplesDir, 'ohio-star.quilt'), f2);
    const customV2Raw = JSON.stringify(cliOut, null, 2) + '\n';
    fs.writeFileSync(alreadyV2Path, customV2Raw, 'utf8');
    const past = new Date('2020-01-01T00:00:00Z');
    fs.utimesSync(alreadyV2Path, past, past);
    const mtimeBefore = fs.statSync(alreadyV2Path).mtimeMs;

    const res = runCliProc(['-i', f1, f2, alreadyV2Path]);
    assert.equal(res.status, 0, 'multi-file -i exits 0');
    assert.deepEqual(JSON.parse(fs.readFileSync(f1, 'utf8')), cliOut);
    assert.equal(JSON.parse(fs.readFileSync(f2, 'utf8')).version, 2);
    assert.equal(fs.readFileSync(alreadyV2Path, 'utf8'), customV2Raw, 'already-v2 file bytes untouched');
    assert.equal(fs.statSync(alreadyV2Path).mtimeMs, mtimeBefore, 'already-v2 file mtime untouched');
  });

  runCase('CLI multi-file --in-place atomic rollback on invalid 2nd file', () => {
    const fGood = path.join(tmpDir, 'atomic-good.quilt');
    const fBad = path.join(tmpDir, 'atomic-bad.quilt');
    fs.copyFileSync(sampleIn, fGood);
    const goodBefore = fs.readFileSync(fGood, 'utf8');
    fs.writeFileSync(fBad, '{not valid json', 'utf8');

    const res = runCliProc(['--in-place', fGood, fBad]);
    assert.notEqual(res.status, 0, 'multi-file --in-place fails when 2nd file is invalid');
    assert.equal(fs.readFileSync(fGood, 'utf8'), goodBefore, '1st file left untouched on 2nd file failure');
  });

  runCase('CLI symlink and non-regular file safety', () => {
    const victimOut = path.join(tmpDir, 'victim-out.txt');
    const symOut = path.join(tmpDir, 'sym-out.quilt');
    fs.writeFileSync(victimOut, 'DO NOT TOUCH OUT', 'utf8');
    fs.symlinkSync(victimOut, symOut);

    const outRes = runCliProc([sampleIn, symOut]);
    assert.notEqual(outRes.status, 0, 'symlink outputPath refused');
    assert.match(outRes.stderr, /symbolic link|symlink/i);
    assert.equal(fs.readFileSync(victimOut, 'utf8'), 'DO NOT TOUCH OUT', 'symlink output target untouched');

    const victimInPlace = path.join(tmpDir, 'victim-inplace.quilt');
    const symInPlace = path.join(tmpDir, 'sym-inplace.quilt');
    fs.copyFileSync(sampleIn, victimInPlace);
    const victimBefore = fs.readFileSync(victimInPlace, 'utf8');
    fs.symlinkSync(victimInPlace, symInPlace);

    const ipRes = runCliProc(['--in-place', symInPlace]);
    assert.notEqual(ipRes.status, 0, 'symlink --in-place refused');
    assert.match(ipRes.stderr, /symbolic link|symlink/i);
    assert.equal(fs.lstatSync(symInPlace).isSymbolicLink(), true, 'symlink itself preserved');
    assert.equal(fs.readFileSync(victimInPlace, 'utf8'), victimBefore, 'symlink --in-place target untouched');

    const inRes = runCliProc([symInPlace]);
    assert.notEqual(inRes.status, 0, 'symlink input refused');
    assert.match(inRes.stderr, /symbolic link|symlink/i);

    const dirTarget = path.join(tmpDir, 'subdir');
    fs.mkdirSync(dirTarget);
    assert.notEqual(runCliProc([dirTarget]).status, 0, 'directory input refused');
    assert.notEqual(runCliProc([sampleIn, dirTarget]).status, 0, 'directory outputPath refused');
  });

  runCase('CLI refuses future v3, corrupt JSON, missing file, and oversized >64 MiB file', () => {
    const v3Path = path.join(tmpDir, 'future-v3.quilt');
    const v3Text = JSON.stringify({ ...cliOut, version: 3 });
    fs.writeFileSync(v3Path, v3Text, 'utf8');

    assert.notEqual(runCliProc([v3Path]).status, 0, 'CLI refuses v3 positional');
    assert.notEqual(runCliProc(['--in-place', v3Path]).status, 0, 'CLI refuses v3 --in-place');
    assert.equal(fs.readFileSync(v3Path, 'utf8'), v3Text, 'v3 file untouched');
    assert.notEqual(runCliProc(['--stdin'], { input: v3Text }).status, 0, 'CLI refuses v3 --stdin');

    const corruptPath = path.join(tmpDir, 'corrupt.quilt');
    fs.writeFileSync(corruptPath, '{bad json', 'utf8');
    const corruptRes = runCliProc([corruptPath]);
    assert.notEqual(corruptRes.status, 0, 'corrupt JSON exits non-zero');
    assert.ok(corruptRes.stderr.length > 0);

    const missingRes = runCliProc([path.join(tmpDir, 'does-not-exist.quilt')]);
    assert.notEqual(missingRes.status, 0, 'missing file exits non-zero');
    assert.ok(missingRes.stderr.length > 0);

    const hugePath = path.join(tmpDir, 'huge.quilt');
    fs.writeFileSync(hugePath, '', 'utf8');
    fs.truncateSync(hugePath, 64 * 1024 * 1024 + 1);
    const hugeRes = runCliProc([hugePath]);
    assert.notEqual(hugeRes.status, 0, 'oversized file (>64 MiB) refused');
    assert.match(hugeRes.stderr, /maximum size|exceeds/i);
  });

  // Refuses already-upgraded Format 2 input by default in upgradeV1Json
  runCase('upgradeV1Json refuses Format 2 by default', () => {
    let failedAsExpected = false;
    try {
      upgradeV1Json(JSON.stringify(cliOut));
    } catch (err) {
      failedAsExpected = /already format 2/i.test(err.message);
    }
    assert.equal(failedAsExpected, true, 'Format 2 input is refused cleanly');
  });
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

if (failures.length) {
  console.error(`upgrade-v1-quilt tests FAILED (${failures.length} failed, ${passedCases} passed):`);
  for (const f of failures) console.error(`  FAIL: ${f.name}\n    ${f.message}`);
  process.exit(1);
}

console.log(`upgrade-v1-quilt tests OK (${passedCases} cases): v1 samples, schema & store checks, runtime parity, prototype hardening, and CLI safety passed`);
