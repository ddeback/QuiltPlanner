/* Q.exporter pure helpers (js/export.js). Rendering needs the store, so it is not tested here. */
(function () {
  'use strict';

  const { safeFilename, maxDpi } = Q.exporter;

  test('safeFilename keeps an ordinary name', () => {
    assert.equal(safeFilename('My Quilt'), 'My Quilt');
    assert.equal(safeFilename('Log cabin (v2) – blue'), 'Log cabin (v2) – blue');
  });

  test('safeFilename removes characters Windows and macOS forbid', () => {
    assert.equal(safeFilename('a/b\\c:d*e?f"g<h>i|j'), 'abcdefghij');
  });

  test('safeFilename trims surrounding spaces', () => {
    assert.equal(safeFilename('  spaced  '), 'spaced');
    assert.equal(safeFilename('a / b'), 'a  b');
  });

  test('safeFilename falls back to "quilt" for empty or all-forbidden names', () => {
    assert.equal(safeFilename(''), 'quilt');
    assert.equal(safeFilename(null), 'quilt');
    assert.equal(safeFilename(undefined), 'quilt');
    assert.equal(safeFilename('///'), 'quilt');
    assert.equal(safeFilename('   '), 'quilt');
  });

  test('maxDpi keeps the canvas under the side and pixel limits', () => {
    // 60 × 80 in: 12000 / 80 = 150 by side, √(100e6 / 4800) ≈ 144.3 by area.
    assert.equal(maxDpi({ width: 60, height: 80 }), 144);
    // 10 × 100 in: 12000 / 100 = 120 by side, √(100e6 / 1000) ≈ 316 by area.
    assert.equal(maxDpi({ width: 10, height: 100 }), 120);
  });
})();
