#!/usr/bin/env node
// Ask Node to link the same static imports the browser will use. Linking checks
// named imports and re-exports without evaluating the app or touching a DOM.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { APP_MODULES, DOMAIN_MODULES, CUTTING_PAGE_MODULES } from './module-manifest.mjs';

// The calculation for a project snapshot must work without the active editor,
// saved projects, sample data, or the modules that render its results.
const forbiddenInProduction = new Set([
  ...APP_MODULES.filter((name) => !DOMAIN_MODULES.includes(name) && !CUTTING_PAGE_MODULES.includes(name)),
  'store', 'project-persistence', 'reload-checkpoint', 'project-history', 'saved-blocks', 'fabric-assets',
  'samples', 'sample-quilt-files', 'sample-quilts',
  'markup', 'allocation-views', 'assembly-views', 'draft-assembly', 'sewing-instructions',
  'cutting-svg', 'cutting-templates', 'cutting-views', 'cutting-page', 'cutting-charts',
].map((name) => `./${name}.js`));

export function tarjanScc(nodes, edgesByNode) {
  let index = 0;
  const indices = new Map();
  const lowlink = new Map();
  const onStack = new Set();
  const stack = [];
  const sccs = [];

  function strongConnect(v) {
    indices.set(v, index);
    lowlink.set(v, index);
    index += 1;
    stack.push(v);
    onStack.add(v);

    for (const w of edgesByNode.get(v) || []) {
      if (!indices.has(w)) {
        strongConnect(w);
        lowlink.set(v, Math.min(lowlink.get(v), lowlink.get(w)));
      } else if (onStack.has(w)) {
        lowlink.set(v, Math.min(lowlink.get(v), indices.get(w)));
      }
    }

    if (lowlink.get(v) === indices.get(v)) {
      const comp = [];
      while (true) {
        const w = stack.pop();
        onStack.delete(w);
        comp.push(w);
        if (w === v) break;
      }
      sccs.push(comp);
    }
  }

  for (const node of nodes) {
    if (!indices.has(node)) strongConnect(node);
  }
  return sccs;
}

function checkBoundary(edges, entry, forbidden, name) {
  const seen = new Set();
  function visit(file, chain) {
    if (seen.has(file)) return;
    if (forbidden.has(file)) {
      throw new Error(`Forbidden ${name} dependency: ` + [...chain, file].join(' -> '));
    }
    seen.add(file);
    for (const next of edges.get(file)) visit(next, [...chain, file]);
  }
  visit(entry, []);
  return seen.size;
}

async function checkGraph(sources) {
  const modules = new Map();
  const edges = new Map();
  for (const [file, source] of sources) {
    modules.set(file, new vm.SourceTextModule(source, { identifier: file }));
    edges.set(file, new Set());
  }

  const app = modules.get('./app.js');
  if (!app) throw new Error('Missing entry point js/app.js');
  // Only local, relative paths work in both Node and the Pages import map.
  // A query string in the source would create a second instance of the module.
  await app.link((specifier, from) => {
    if (!modules.has(specifier)) throw new Error(`${from.identifier}: missing or non-local import ${specifier}`);
    edges.get(from.identifier).add(specifier);
    return modules.get(specifier);
  });

  const unreachable = [...modules.values()].filter((m) => m.status === 'unlinked');
  if (unreachable.length) {
    throw new Error('Unreachable from js/app.js: ' + unreachable.map((m) => m.identifier).join(', '));
  }
  const cycles = tarjanScc(modules.keys(), edges)
    .filter((group) => group.length > 1 || edges.get(group[0]).has(group[0]));
  if (cycles.length) throw new Error('Cyclic dependencies: ' + cycles.map((c) => c.sort().join(', ')).join(' | '));

  // The browser test bridge re-exports the named APIs in a single namespace.
  const providers = new Map();
  for (const [file, mod] of modules) {
    for (const name of Object.getOwnPropertyNames(mod.namespace)) {
      if (name === 'default') throw new Error(`${file}: use a named export`);
      if (providers.has(name)) throw new Error(`Duplicate export ${name} in ${providers.get(name)} and ${file}`);
      providers.set(name, file);
    }
  }
  if (!modules.has('./production.js')) throw new Error('Missing js/production.js');
  const production = checkBoundary(edges, './production.js', forbiddenInProduction, 'production');
  // Detached readers may depend on file validation. Drawing or opening a
  // block for inspection must never import the user's active project.
  const active = new Set(['./store.js', './project-persistence.js', './reload-checkpoint.js', './fabric-assets.js']);
  const editing = new Set([...active, './block-draft.js', './grid-edits.js', './edit-core.js', './block-library.js']);
  for (const reader of ['./draft-units.js', './cutting-page.js', './block-library.js']) {
    if (modules.has(reader)) checkBoundary(edges, reader, reader === './block-library.js' ? active : editing, 'reader');
  }
  return { modules: modules.size, production };
}

async function selfTest() {
  const sample = (dependency, extra = {}) => checkGraph(Object.entries({
    './app.js': "import { plan } from './production.js'; throw new Error('must never execute');",
    './production.js': "import './leaf.js'; export const plan = 1;",
    './leaf.js': dependency,
    ...extra,
  }));

  const clean = await sample(
    "/* import './fake.js' */ const url = 'https://example.org'; export { x as api } from './base.js';",
    { './base.js': 'export const x = 1;' }
  );
  assert.deepEqual(clean, { modules: 4, production: 3 });
  await assert.rejects(sample("import './production.js'"), /Cyclic dependencies/);
  await assert.rejects(sample("import './leaf.js'"), /Cyclic dependencies/);
  await assert.rejects(sample("import './missing.js'"), /missing or non-local/);
  await assert.rejects(sample("import './leaf.js?v=dev'"), /missing or non-local/);
  await assert.rejects(sample("import { absent } from './base.js'", { './base.js': '' }), /absent/);
  await assert.rejects(sample('export const plan = 1;'), /Duplicate export/);
  await assert.rejects(sample('', { './unused.js': '' }), /Unreachable/);
  for (const [reader, dependency] of [['draft-units', 'edit-core'], ['block-library', 'store'], ['cutting-page', 'block-draft']]) {
    await assert.rejects(sample('', {
      './app.js': `import './production.js'; import './${reader}.js';`,
      [`./${reader}.js`]: "import './bridge.js';",
      './bridge.js': `import './${dependency}.js';`,
      [`./${dependency}.js`]: '',
    }), /Forbidden reader dependency/);
  }
  for (const file of ['markup', 'cutting-svg', 'store', 'project-persistence', 'fabric-assets', 'samples', 'sample-quilt-files', 'ui']) {
    await assert.rejects(sample(`import './${file}.js'`, { [`./${file}.js`]: '' }), /Forbidden production dependency/);
  }
}

async function main(args) {
  if (args.length === 1 && args[0] === '--self-test') {
    await selfTest();
    console.log('check-module-dag self-test OK');
    return;
  }
  if (args.length) throw new Error('Usage: node scripts/check-module-dag.mjs [--self-test]');
  const dir = new URL('../js/', import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith('.js')).sort();
  const sources = files.map((file) => ['./' + file, readFileSync(new URL(file, dir), 'utf8')]);
  const { modules, production } = await checkGraph(sources);
  console.log(`module DAG OK: ${modules} modules, 0 cycles, ${production} modules in the production calculation`);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    // Node 22 exposes its module linker behind a flag. Enable it only for
    // this check, keeping the app, other tests and CLI on regular Node.
    if (vm.SourceTextModule) {
      await main(process.argv.slice(2));
    } else {
      const result = spawnSync(process.execPath, [
        '--experimental-vm-modules', '--disable-warning=ExperimentalWarning', ...process.argv.slice(1),
      ], { stdio: 'inherit' });
      if (result.error) throw result.error;
      process.exitCode = result.status ?? 1;
    }
  } catch (error) {
    console.error('module-dag FAIL:', error.message);
    process.exitCode = 1;
  }
}
