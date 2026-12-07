/* A tiny test runner for the browser test page (tests/index.html). Dev tooling only: the app never
 * loads this file.
 *
 * Test files call test(name, fn); fn may return a promise. Once the page has loaded, every test
 * runs in order, one line per test is rendered into #results, and #summary (and document.title)
 * gets the marker that tests/run.sh looks for: "RESULT: PASS <n>" or "RESULT: FAIL <failed>/<total>".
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

  function test(name, fn) {
    tests.push({ name, fn });
  }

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

  async function runAll() {
    const results = document.getElementById('results');
    let failed = 0;
    for (const message of pageErrors) test(`page loads cleanly`, () => fail(message));
    for (const t of tests) {
      let line;
      try {
        await t.fn();
        line = `PASS ${t.name}`;
      } catch (e) {
        failed++;
        const detail = e instanceof AssertionError ? e.message : `${e && e.name}: ${e && e.message}`;
        line = `FAIL ${t.name} — ${detail}`;
      }
      const li = document.createElement('li');
      li.className = line.startsWith('PASS') ? 'pass' : 'fail';
      li.textContent = line;
      results.append(li);
    }
    const marker = failed ? `RESULT: FAIL ${failed}/${tests.length}` : `RESULT: PASS ${tests.length}`;
    document.getElementById('summary').textContent = marker;
    document.title = marker;
  }

  window.test = test;
  window.assert = assert;
  window.addEventListener('load', runAll);
})();
