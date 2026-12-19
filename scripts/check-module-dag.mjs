#!/usr/bin/env node
/* Static architectural gate for QuiltPlanner's classic <script> (`globalThis.Q`) module graph:
 *   1. Parses every `js/*.js` module's `Q.<ns>` exports and `Q.<ns>` references (both direct `Q.foo` and
 *      destructured `const { foo } = Q`).
 *   2. Runs Tarjan's Strongly Connected Components algorithm and requires 0 non-trivial SCCs and 0 self-cycles.
 *   3. Verifies `index.html` loads all `js/*.js` modules in strict topological order (0 forward or missing `Q.*` refs)
 *      with `?v=dev` cache-busting stamps.
 *   4. Verifies `tests/index.html` loads its `../js/*.js` subset in strict topological order (0 forward or missing `Q.*` refs).
 *
 * Run `node scripts/check-module-dag.mjs` in CI, or `node scripts/check-module-dag.mjs --self-test` to verify
 * cycle and forward-reference detection against synthetic fixtures.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const REGEX_BEFORE_KEYWORDS = new Set([
  'return', 'typeof', 'case', 'in', 'of', 'throw', 'delete', 'void',
  'yield', 'await', 'new', 'else', 'do', 'instanceof', 'export', 'default', 'extends',
]);
const COND_KEYWORDS = new Set(['if', 'while', 'for', 'with']);

const isIdentStart = (ch) => /[A-Za-z_$]/.test(ch);
const isIdentPart = (ch) => /[A-Za-z0-9_$]/.test(ch);
const isDigit = (ch) => ch >= '0' && ch <= '9';
const isSpace = (ch) =>
  ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n' || ch === '\f' || ch === '\v' || ch === '\u00a0';

function stripCommentsAndStrings(source) {
  // Single-pass JS scanner: strips // and /* */ comments, '...' and "..." strings, regex literals (distinguishing
  // regex vs division `/` and handling [...] character classes), and template literal text chunks while recursively
  // preserving `${...}` expression contents so Q.* refs inside interpolations stay visible.
  const len = source.length;
  let i = 0;
  const out = [];

  function scanCode(stopAtBrace) {
    let expectRegex = true;
    let prevWasDot = false;
    let prevWasCondKeyword = false;
    let braceDepth = 0;
    const parenIsCond = [];

    while (i < len) {
      const ch = source[i];
      const next = i + 1 < len ? source[i + 1] : '';

      if (isSpace(ch)) {
        out.push(ch);
        i += 1;
        continue;
      }

      // Single-line comment
      if (ch === '/' && next === '/') {
        i += 2;
        while (i < len && source[i] !== '\n' && source[i] !== '\r' && source[i] !== '\u2028' && source[i] !== '\u2029') {
          i += 1;
        }
        out.push(' ');
        continue;
      }

      // Block comment
      if (ch === '/' && next === '*') {
        i += 2;
        while (i < len && !(source[i] === '*' && i + 1 < len && source[i + 1] === '/')) {
          i += 1;
        }
        if (i < len) i += 2;
        out.push(' ');
        continue;
      }

      // Single- or double-quoted string literal
      if (ch === "'" || ch === '"') {
        const quote = ch;
        i += 1;
        while (i < len && source[i] !== quote) {
          if (source[i] === '\\' && i + 1 < len) i += 2;
          else i += 1;
        }
        if (i < len) i += 1;
        out.push(quote, quote);
        expectRegex = false;
        prevWasDot = false;
        prevWasCondKeyword = false;
        continue;
      }

      // Template literal (preserve ${...} expressions recursively)
      if (ch === '`') {
        i += 1;
        out.push(' ""');
        while (i < len && source[i] !== '`') {
          if (source[i] === '\\' && i + 1 < len) {
            i += 2;
          } else if (source[i] === '$' && i + 1 < len && source[i + 1] === '{') {
            i += 2;
            out.push(' (');
            scanCode(true);
            out.push(') ""');
          } else {
            i += 1;
          }
        }
        if (i < len) i += 1;
        expectRegex = false;
        prevWasDot = false;
        prevWasCondKeyword = false;
        continue;
      }

      // Regex literal vs division operator
      if (ch === '/') {
        if (expectRegex) {
          i += 1;
          let inClass = false;
          while (i < len) {
            const c = source[i];
            if (c === '\\' && i + 1 < len) {
              i += 2;
              continue;
            }
            if (c === '[') {
              inClass = true;
              i += 1;
              continue;
            }
            if (c === ']' && inClass) {
              inClass = false;
              i += 1;
              continue;
            }
            if (c === '/' && !inClass) {
              i += 1;
              break;
            }
            if (c === '\n' || c === '\r') break;
            i += 1;
          }
          while (i < len && /[A-Za-z]/.test(source[i])) i += 1;
          out.push(' /_/');
          expectRegex = false;
          prevWasDot = false;
          prevWasCondKeyword = false;
          continue;
        }
        out.push('/');
        i += 1;
        if (i < len && source[i] === '=') {
          out.push('=');
          i += 1;
        }
        expectRegex = true;
        prevWasDot = false;
        prevWasCondKeyword = false;
        continue;
      }

      // Identifiers & keywords
      if (isIdentStart(ch)) {
        const start = i;
        i += 1;
        while (i < len && isIdentPart(source[i])) i += 1;
        const word = source.slice(start, i);
        out.push(word);
        if (!prevWasDot && REGEX_BEFORE_KEYWORDS.has(word)) {
          expectRegex = true;
          prevWasCondKeyword = false;
        } else if (!prevWasDot && COND_KEYWORDS.has(word)) {
          expectRegex = false;
          prevWasCondKeyword = true;
        } else {
          expectRegex = false;
          prevWasCondKeyword = false;
        }
        prevWasDot = false;
        continue;
      }

      // Numeric literals (including .5)
      if (isDigit(ch) || (ch === '.' && isDigit(next))) {
        const start = i;
        if (ch === '0' && (next === 'x' || next === 'X' || next === 'b' || next === 'B' || next === 'o' || next === 'O')) {
          i += 2;
          while (i < len && /[0-9A-Fa-f_]/.test(source[i])) i += 1;
        } else {
          while (i < len && (isDigit(source[i]) || source[i] === '_')) i += 1;
          if (i < len && source[i] === '.') {
            i += 1;
            while (i < len && (isDigit(source[i]) || source[i] === '_')) i += 1;
          }
          if (i < len && (source[i] === 'e' || source[i] === 'E')) {
            i += 1;
            if (i < len && (source[i] === '+' || source[i] === '-')) i += 1;
            while (i < len && (isDigit(source[i]) || source[i] === '_')) i += 1;
          }
        }
        if (i < len && source[i] === 'n') i += 1;
        out.push(source.slice(start, i));
        expectRegex = false;
        prevWasDot = false;
        prevWasCondKeyword = false;
        continue;
      }

      // Braces (tracks nested blocks inside template ${...} expressions)
      if (ch === '{') {
        braceDepth += 1;
        out.push(ch);
        i += 1;
        expectRegex = true;
        prevWasDot = false;
        prevWasCondKeyword = false;
        continue;
      }
      if (ch === '}') {
        if (stopAtBrace && braceDepth === 0) {
          i += 1;
          return;
        }
        if (braceDepth > 0) braceDepth -= 1;
        out.push(ch);
        i += 1;
        expectRegex = true;
        prevWasDot = false;
        prevWasCondKeyword = false;
        continue;
      }

      // Parentheses (track if/while/for/with condition parens so `if (cond) /re/` scans as regex)
      if (ch === '(') {
        parenIsCond.push(prevWasCondKeyword);
        out.push(ch);
        i += 1;
        expectRegex = true;
        prevWasDot = false;
        prevWasCondKeyword = false;
        continue;
      }
      if (ch === ')') {
        const isCond = parenIsCond.pop() || false;
        out.push(ch);
        i += 1;
        expectRegex = isCond;
        prevWasDot = false;
        prevWasCondKeyword = false;
        continue;
      }

      if (ch === '[') {
        out.push(ch);
        i += 1;
        expectRegex = true;
        prevWasDot = false;
        prevWasCondKeyword = false;
        continue;
      }
      if (ch === ']') {
        out.push(ch);
        i += 1;
        expectRegex = false;
        prevWasDot = false;
        prevWasCondKeyword = false;
        continue;
      }

      if ((ch === '+' && next === '+') || (ch === '-' && next === '-')) {
        out.push(ch, next);
        i += 2;
        expectRegex = false;
        prevWasDot = false;
        prevWasCondKeyword = false;
        continue;
      }

      if (ch === '.') {
        if (next === '.' && i + 2 < len && source[i + 2] === '.') {
          out.push('...');
          i += 3;
          expectRegex = true;
          prevWasDot = false;
        } else {
          out.push('.');
          i += 1;
          expectRegex = false;
          prevWasDot = true;
        }
        prevWasCondKeyword = false;
        continue;
      }

      if (ch === '?' && next === '.' && !(i + 2 < len && isDigit(source[i + 2]))) {
        out.push('?.');
        i += 2;
        expectRegex = true;
        prevWasDot = true;
        prevWasCondKeyword = false;
        continue;
      }

      out.push(ch);
      i += 1;
      expectRegex = true;
      prevWasDot = false;
      prevWasCondKeyword = false;
    }
  }

  scanCode(false);
  return out.join('');
}

export function parseModuleSource(relPath, source) {
  const clean = stripCommentsAndStrings(source);
  const exportsSet = new Set();

  for (const m of clean.matchAll(/(?<![.$A-Za-z0-9_])Q\.([A-Za-z0-9_]+)\s*=(?!=)/g)) {
    exportsSet.add(m[1]);
  }
  for (const m of clean.matchAll(/(?<![.$A-Za-z0-9_])(?:window|globalThis)\.Q\.([A-Za-z0-9_]+)\s*=(?!=)/g)) {
    exportsSet.add(m[1]);
  }
  for (const m of clean.matchAll(/\((?:globalThis|window)\.Q\s*=\s*(?:globalThis|window)\.Q\s*\|\|\s*\{\}\)\.([A-Za-z0-9_]+)\s*=(?!=)/g)) {
    exportsSet.add(m[1]);
  }

  const refsSet = new Set();
  for (const m of clean.matchAll(/(?<![.$A-Za-z0-9_])Q\.([A-Za-z0-9_]+)\b/g)) {
    refsSet.add(m[1]);
  }
  for (const m of clean.matchAll(/(?<![.$A-Za-z0-9_])(?:window|globalThis)\.Q\.([A-Za-z0-9_]+)\b/g)) {
    refsSet.add(m[1]);
  }
  for (const m of clean.matchAll(/\b(?:const|let|var)\s*\{([^}]+)\}\s*=\s*(?:(?:window|globalThis)\.)?Q(?!\s*\.)\b/g)) {
    for (const part of m[1].split(',')) {
      const name = part.split(':')[0].split('=')[0].trim();
      if (/^[A-Za-z0-9_]+$/.test(name)) refsSet.add(name);
    }
  }
  for (const own of exportsSet) refsSet.delete(own);

  return { file: relPath, exports: [...exportsSet].sort(), refs: [...refsSet].sort() };
}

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

export function extractHtmlScripts(htmlText, prefix) {
  const cleanHtml = htmlText.replace(/<!--[\s\S]*?-->/g, '');
  const scripts = [];
  const re = /<script\s+[^>]*src="([^"]+)"[^>]*><\/script>/gi;
  for (const m of cleanHtml.matchAll(re)) {
    const rawSrc = m[1];
    const [cleanPath, query = ''] = rawSrc.split('?');
    if (cleanPath.startsWith(prefix)) {
      scripts.push({ rawSrc, file: cleanPath.slice(prefix.length) ? `js/${cleanPath.slice(prefix.length)}` : cleanPath, query });
    }
  }
  return scripts;
}

export function auditModuleGraph({ modules, indexHtml, testIndexHtml }) {
  const problems = [];
  const byFile = new Map(modules.map((m) => [m.file, m]));
  const providerOf = new Map();

  for (const mod of modules) {
    for (const exp of mod.exports) {
      if (providerOf.has(exp)) {
        problems.push(`Duplicate Q.${exp} export in ${providerOf.get(exp)} and ${mod.file}`);
      } else {
        providerOf.set(exp, mod.file);
      }
    }
  }

  const edges = new Map();
  for (const mod of modules) {
    const deps = new Set();
    for (const ref of mod.refs) {
      const provider = providerOf.get(ref);
      if (!provider) {
        problems.push(`${mod.file} references unknown namespace Q.${ref}`);
      } else if (provider !== mod.file) {
        deps.add(provider);
      }
    }
    edges.set(mod.file, [...deps].sort());
  }

  const nodes = modules.map((m) => m.file).sort();
  const sccs = tarjanScc(nodes, edges);
  const cycles = sccs.filter((comp) => comp.length > 1);
  for (const comp of cycles) {
    problems.push(`Cyclic dependency SCC (${comp.length} modules): ${comp.sort().join(' <-> ')}`);
  }

  function checkLoadOrder(label, entries, { requireAllModules = false, requireDevQuery = false } = {}) {
    const loadedNamespaces = new Set();
    const seenFiles = new Set();
    for (const { rawSrc, file, query } of entries) {
      if (!byFile.has(file)) {
        problems.push(`${label}: script tag points to missing module ${file}`);
        continue;
      }
      if (seenFiles.has(file)) {
        problems.push(`${label}: duplicate script tag for ${file}`);
      }
      seenFiles.add(file);
      if (requireDevQuery && query !== 'v=dev') {
        problems.push(`${label}: ${rawSrc} is missing '?v=dev' release-stamp query`);
      }
      const mod = byFile.get(file);
      for (const ref of mod.refs) {
        if (!loadedNamespaces.has(ref)) {
          const provider = providerOf.get(ref) || 'unknown';
          problems.push(`${label}: forward/missing load-order reference in ${file} -> Q.${ref} (provided by ${provider})`);
        }
      }
      for (const exp of mod.exports) loadedNamespaces.add(exp);
    }
    if (requireAllModules) {
      for (const file of nodes) {
        if (!seenFiles.has(file)) problems.push(`${label}: js module ${file} is not loaded`);
      }
    }
  }

  if (indexHtml !== undefined) {
    const appEntries = extractHtmlScripts(indexHtml, 'js/');
    checkLoadOrder('index.html', appEntries, { requireAllModules: true, requireDevQuery: true });
  }
  if (testIndexHtml !== undefined) {
    const testEntries = extractHtmlScripts(testIndexHtml, '../js/');
    checkLoadOrder('tests/index.html', testEntries, { requireAllModules: false, requireDevQuery: false });
  }

  // Compute longest path depth (layer index 0..N) in DAG when acyclic
  const depth = new Map();
  if (cycles.length === 0) {
    const visitDepth = (node) => {
      if (depth.has(node)) return depth.get(node);
      let d = 0;
      for (const dep of edges.get(node) || []) d = Math.max(d, 1 + visitDepth(dep));
      depth.set(node, d);
      return d;
    };
    for (const n of nodes) visitDepth(n);
  }

  return { ok: problems.length === 0, problems, moduleCount: modules.length, cycleCount: cycles.length, edges, depth };
}

function runSelfTest() {
  // 1. Detects 2-node cycle
  const cyclic = auditModuleGraph({
    modules: [
      parseModuleSource('js/a.js', 'Q.a = { f: () => Q.b.g() };'),
      parseModuleSource('js/b.js', 'Q.b = { g: () => Q.a.f() };'),
    ],
  });
  assert.equal(cyclic.ok, false);
  assert.equal(cyclic.cycleCount, 1);

  // 2. Detects forward script load-order reference even when graph is a DAG
  const forwardRef = auditModuleGraph({
    modules: [
      parseModuleSource('js/low.js', 'Q.low = { x: 1 };'),
      parseModuleSource('js/high.js', 'const { low } = Q; Q.high = { y: () => low.x };'),
    ],
    indexHtml: '<script src="js/high.js?v=dev"></script><script src="js/low.js?v=dev"></script>',
  });
  assert.equal(forwardRef.ok, false);
  assert.ok(forwardRef.problems.some((p) => p.includes('forward/missing load-order reference')));

  // 3. Passes valid topological DAG
  const clean = auditModuleGraph({
    modules: [
      parseModuleSource('js/low.js', 'Q.low = { x: 1 };'),
      parseModuleSource('js/high.js', 'const { low } = Q; Q.high = { y: () => low.x };'),
    ],
    indexHtml: '<script src="js/low.js?v=dev"></script><script src="js/high.js?v=dev"></script>',
  });
  assert.equal(clean.ok, true);

  // 4. URL string containing '//' must not truncate line or blind subsequent Q.* refs / cycles
  const urlStringMod = parseModuleSource(
    'js/svg.js',
    "const NS = 'http://www.w3.org/2000/svg'; Q.svg = { f: () => Q.geo.bounds([]) };"
  );
  assert.deepEqual(urlStringMod.exports, ['svg']);
  assert.deepEqual(urlStringMod.refs, ['geo']);

  const urlCycle = auditModuleGraph({
    modules: [
      parseModuleSource('js/a.js', "const NS = 'http://www.w3.org/2000/svg'; Q.a = { f: () => Q.b.g() };"),
      parseModuleSource('js/b.js', "Q.b = { g: () => Q.a.f() };"),
    ],
  });
  assert.equal(urlCycle.ok, false);
  assert.equal(urlCycle.cycleCount, 1);

  // 5. Apostrophes inside double-quoted strings and template strings must not blind subsequent Q.* refs
  const apostropheMod = parseModuleSource(
    'js/msg.js',
    'const a = "can\'t"; const b = `don\'t`; Q.msg = { f: () => Q.ui.toast(a + b) };'
  );
  assert.deepEqual(apostropheMod.exports, ['msg']);
  assert.deepEqual(apostropheMod.refs, ['ui']);

  // 6. Regex literals containing quotes, character classes, and after keywords must not blind subsequent Q.* refs
  const regexMod = parseModuleSource(
    'js/rx.js',
    [
      'const UNIT = /(?:″|"|\'|in)$/;',
      'const CHARCLASS = /[/"\']+/g;',
      'function check(s, n) { const r = n / 2 / 3; return /\'/.test(s) ? Q.cutPlan.readNumber(s) : r; }',
      'if (UNIT) /"/.test("x");',
      'Q.rx = { check, m: () => Q.borders.addBorder() };',
    ].join('\n')
  );
  assert.deepEqual(regexMod.exports, ['rx']);
  assert.deepEqual(regexMod.refs, ['borders', 'cutPlan']);

  // 7. Template literal interpolations (including nested braces & nested templates) must extract Q.* refs
  const templateMod = parseModuleSource(
    'js/tpl.js',
    'const out = `val=${Q.low.x} nested=${({ k: `can\'t ${Q.mid.y}` }).k} ignored=Q.fake`; Q.tpl = { out };'
  );
  assert.deepEqual(templateMod.exports, ['tpl']);
  assert.deepEqual(templateMod.refs, ['low', 'mid']);

  // 8. Object property other.Q.fake must NOT extract fake, while window.Q / globalThis.Q still work
  const anchorMod = parseModuleSource(
    'js/anchor.js',
    [
      'const v = other.Q.fake + $Q.nope + fooQ.nope;',
      'other.Q.notExport = 1;',
      'const ok = window.Q.low.x + globalThis.Q.mid.y;',
      '(globalThis.Q = globalThis.Q || {}).anchor = { v, ok };',
      'window.Q.anchorExtra = 1;',
    ].join('\n')
  );
  assert.deepEqual(anchorMod.exports, ['anchor', 'anchorExtra']);
  assert.deepEqual(anchorMod.refs, ['low', 'mid']);

  // 9. Commented-out <script> tags inside HTML comments must be ignored by extractHtmlScripts
  const scripts = extractHtmlScripts(
    '<!-- <script src="js/fake.js?v=dev"></script> --><script src="js/real.js?v=dev"></script>',
    'js/'
  );
  assert.deepEqual(
    scripts.map((s) => s.file),
    ['js/real.js']
  );
}

function main(argv) {
  if (argv.includes('--self-test')) {
    runSelfTest();
    process.stdout.write('check-module-dag self-test OK\n');
    return 0;
  }
  const jsDir = path.join(ROOT, 'js');
  const files = fs.readdirSync(jsDir).filter((f) => f.endsWith('.js')).sort();
  const modules = files.map((f) => parseModuleSource(`js/${f}`, fs.readFileSync(path.join(jsDir, f), 'utf8')));
  const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const testIndexHtml = fs.readFileSync(path.join(ROOT, 'tests', 'index.html'), 'utf8');
  const result = auditModuleGraph({ modules, indexHtml, testIndexHtml });
  if (!result.ok) {
    for (const p of result.problems) process.stderr.write(`module-dag FAIL: ${p}\n`);
    return 1;
  }
  const maxDepth = Math.max(0, ...result.depth.values());
  process.stdout.write(
    `module DAG OK: ${result.moduleCount} modules, 0 cycles, 0 forward references (max DAG depth ${maxDepth})\n`
  );
  return 0;
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isDirectRun) {
  process.exitCode = main(process.argv.slice(2));
}
