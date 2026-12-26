/* A tiny test runner for the browser test page (tests/index.html). Dev tooling only: the app never
 * loads this file.
 *
 * Test files call test(name, fn); fn may return a promise. test.timed(name, fn) marks a synchronous
 * speed test: those run first, in real time like the rest (see runAll). Once the page has loaded, every
 * test runs, one line per test is rendered into #results, and #summary (and document.title)
 * gets the marker that tests/run-page.py waits for: "RESULT: PASS <n>" or "RESULT: FAIL <failed>/<total>".
 * A test file that fails to load or throws at its top level counts as a failed test. */
(function () {
  'use strict';

  const tests = [];

  // A test file that fails to load or throws at its top level would otherwise just drop its tests.
  const pageErrors = [];
  window.addEventListener(
    'error',
    (e) => {
      const src = e.target && e.target.src;
      pageErrors.push(src ? `could not load ${src}` : `${e.message} (${e.filename}:${e.lineno})`);
    },
    true
  );

  const params = new URLSearchParams(window.location.search);
  const selected = new Set(params.getAll('suite').flatMap((s) => s.split(',')));
  const suites = new Set();
  const registered = new Set();

  function register(name, fn, isTimed) {
    const suite = document.currentScript.dataset.suite;
    if (!suite) throw new Error('Missing suite for ' + name);
    suites.add(suite);
    if (selected.size && !selected.has(suite)) return;
    const key = suite + ' / ' + name;
    if (registered.has(key)) throw new Error('Duplicate test name ' + key);
    registered.add(key);
    if (!isTimed || params.get('timing') !== 'skip') tests.push({ name, fn, suite, isTimed });
  }

  function test(name, fn) {
    register(name, fn, false);
  }

  // Register cases separately so one failure never masks the remaining rows.
  test.each = (name, rows, fn) => {
    if (!rows.length) throw new Error('Empty cases for ' + name);
    for (const row of rows) {
      if (!row.label) throw new Error('Missing case label for ' + name);
      test(name + ' / ' + row.label, () => fn(row));
    }
  };

  // A speed test: fn must be synchronous; its PASS line shows how long it took.
  test.timed = (name, fn) => register(name, fn, true);

  class AssertionError extends Error {}

  function fail(message, note) {
    throw new AssertionError(note ? `${note}: ${message}` : message);
  }

  const show = (v) => {
    try {
      return JSON.stringify(v);
    } catch (e) {
      return String(v);
    }
  };

  function isDeepEqual(a, b) {
    if (Object.is(a, b)) return true;
    if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    const ka = Object.keys(a), kb = Object.keys(b);
    if (ka.length !== kb.length) return false;
    return ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && isDeepEqual(a[k], b[k]));
  }

  const assert = {
    ok(value, note) {
      if (!value) fail(`expected a truthy value, got ${show(value)}`, note);
    },
    equal(actual, expected, note) {
      if (!Object.is(actual, expected)) fail(`expected ${show(expected)}, got ${show(actual)}`, note);
    },
    near(actual, expected, eps = 1e-9, note) {
      if (!(Math.abs(actual - expected) <= eps)) fail(`expected ${expected} ± ${eps}, got ${actual}`, note);
    },
    deepEqual(actual, expected, note) {
      if (!isDeepEqual(actual, expected)) fail(`expected ${show(expected)}, got ${show(actual)}`, note);
    },
    // Two lists of [x, y] points (or two flat number arrays) equal to within eps.
    pointsNear(actual, expected, eps = 1e-9, note) {
      const flat = (pts) => pts.flat();
      const a = flat(actual), e = flat(expected);
      if (a.length !== e.length) fail(`expected ${e.length} numbers, got ${a.length}: ${show(actual)}`, note);
      a.forEach((v, i) => {
        if (!(Math.abs(v - e[i]) <= eps)) fail(`index ${i}: expected ${show(expected)}, got ${show(actual)}`, note);
      });
    },
  };

  const failLine = (t, e) =>
    `FAIL ${t.name} — ${e instanceof AssertionError ? e.message : `${e && e.name}: ${e && e.message}`}`;

  async function runUntimed(t) {
    try {
      await t.fn();
      return `PASS ${t.name}`;
    } catch (e) {
      return failLine(t, e);
    }
  }

  // Reads of the clock spent waiting for it to move 1 ms. A count, not a deadline, so a stopped clock
  // cannot hang the page; a running clock moves 1 ms within a small fraction of these reads.
  const CLOCK_PROBE_READS = 5e6;

  function isClockRunning() {
    const start = performance.now();
    for (let i = 0; i < CLOCK_PROBE_READS; i++) if (performance.now() - start >= 1) return true;
    return false;
  }

  function runTimed(t) {
    if (!isClockRunning()) return `FAIL ${t.name} — clock frozen: timing not measured`;
    const start = performance.now();
    try {
      if (typeof t.fn()?.then === 'function') return `FAIL ${t.name} — a timed test must be synchronous`;
      return `PASS ${t.name} (${(performance.now() - start).toFixed(1)} ms)`;
    } catch (e) {
      return failLine(t, e);
    }
  }

  async function runAll() {
    const results = document.getElementById('results');
    const failures = [];
    let failed = 0;
    for (const suite of selected) if (!suites.has(suite)) pageErrors.push('Unknown or empty suite ' + suite);
    if (!tests.length) pageErrors.push('No test cases selected');
    for (const message of pageErrors) tests.push({ name: 'page loads cleanly', suite: 'runner', fn: () => fail(message) });
    const counts = {};
    // Timed tests run first, with no await between them: no test has yet left IndexedDB work running
    // to slow their clock. So the results list them first.
    const timedFirst = [...tests.filter((t) => t.isTimed), ...tests.filter((t) => !t.isTimed)];
    for (const t of timedFirst) {
      const count = counts[t.suite] ??= { passed: 0, failed: 0 };
      const line = t.isTimed ? runTimed(t) : await runUntimed(t);
      if (line.startsWith('FAIL')) {
        failed++;
        failures.push(t.suite + ' / ' + line);
        count.failed++;
      } else count.passed++;
      const li = document.createElement('li');
      li.className = line.startsWith('PASS') ? 'pass' : 'fail';
      li.textContent = line;
      results.append(li);
    }
    document.getElementById('suites').textContent = Object.entries(counts)
      .map(([suite, c]) => suite + ' · ' + c.passed + ' passed, ' + c.failed + ' failed').join('\n');
    const marker = failed ? `RESULT: FAIL ${failed}/${tests.length}` : `RESULT: PASS ${tests.length}`;
    document.getElementById('summary').textContent = marker;
    document.title = marker;
    window.__QUILT_TESTS__ = {
      done: true,
      suites: counts,
      passed: tests.length - failed,
      failed,
      failures,
    };
  }

  window.__QUILT_TESTS__ = { done: false, passed: 0, failed: 0, failures: [] };
  window.test = test;
  window.assert = assert;
  window.addEventListener('load', runAll);
})();
