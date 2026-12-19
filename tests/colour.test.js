/* Q.colourPicker colour maths (js/colour-picker.js): hex ↔ HSL and hex normalising. */
(function () {
  'use strict';

  const { hexToHsl, hslToHex, normaliseHex } = Q.colourPicker;

  test('hexToHsl on primaries, white, black and grey', () => {
    assert.deepEqual(hexToHsl('#ff0000'), [0, 100, 50]);
    assert.deepEqual(hexToHsl('#00ff00'), [120, 100, 50]);
    assert.deepEqual(hexToHsl('#0000ff'), [240, 100, 50]);
    assert.deepEqual(hexToHsl('#ffffff'), [0, 0, 100]);
    assert.deepEqual(hexToHsl('#000000'), [0, 0, 0]);
    assert.deepEqual(hexToHsl('#808080'), [0, 0, 50]);
  });

  test('hexToHsl accepts upper-case hex', () => {
    assert.deepEqual(hexToHsl('#FF00FF'), [300, 100, 50]);
  });

  test('hslToHex on primaries and neutrals', () => {
    assert.equal(hslToHex(0, 100, 50), '#ff0000');
    assert.equal(hslToHex(120, 100, 50), '#00ff00');
    assert.equal(hslToHex(240, 100, 50), '#0000ff');
    assert.equal(hslToHex(60, 100, 50), '#ffff00');
    assert.equal(hslToHex(0, 0, 100), '#ffffff');
    assert.equal(hslToHex(200, 0, 0), '#000000');
  });

  test('hex → HSL → hex round-trips exactly for pure and neutral colours', () => {
    for (const hex of ['#ff0000', '#00ff00', '#0000ff', '#ffff00', '#00ffff', '#ff00ff', '#ffffff', '#000000']) {
      assert.equal(hslToHex(...hexToHsl(hex)), hex, hex);
    }
  });

  // HSL is rounded to whole numbers, so an arbitrary colour may come back a few steps off.
  test('hex → HSL → hex round-trips within 3 per channel for arbitrary colours', () => {
    const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    for (const hex of ['#7a9e9f', '#22344f', '#f3ead8', '#c0392b', '#1e8449', '#8f8a83']) {
      const back = rgb(hslToHex(...hexToHsl(hex)));
      rgb(hex).forEach((v, i) => assert.near(back[i], v, 3, `${hex} channel ${i}`));
    }
  });

  test('HSL → hex → HSL round-trips within 1 step', () => {
    for (const hsl of [[212, 55, 52], [22, 55, 72], [325, 50, 32], [110, 55, 88]]) {
      const back = hexToHsl(hslToHex(...hsl));
      hsl.forEach((v, i) => assert.near(back[i], v, 1, `${hsl} part ${i}`));
    }
  });

  test('normaliseHex accepts 6- and 3-digit hex, with or without #', () => {
    assert.equal(normaliseHex('#a1b2c3'), '#a1b2c3');
    assert.equal(normaliseHex('a1b2c3'), '#a1b2c3');
    assert.equal(normaliseHex('#abc'), '#aabbcc');
    assert.equal(normaliseHex('abc'), '#aabbcc');
  });

  test('normaliseHex lower-cases and trims', () => {
    assert.equal(normaliseHex('  #A1B2C3 '), '#a1b2c3');
    assert.equal(normaliseHex('ABC'), '#aabbcc');
  });

  test('normaliseHex returns null for anything else', () => {
    for (const bad of ['', '#', '#abcd', '#abcde', '#abcdefg', 'xyz', '#ggg', 'red', null, undefined]) {
      assert.equal(normaliseHex(bad), null, String(bad));
    }
  });
})();
