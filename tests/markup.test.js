/* Q.markup (js/markup.js): the one HTML escape for values written into markup. */
(function () {
  'use strict';

  test('markup: esc escapes the five HTML characters', () => {
    assert.equal(Q.markup.esc('<a href="x">&\'</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;');
  });

  test('markup: esc writes a number or null as its text', () => {
    assert.deepEqual([Q.markup.esc(1.5), Q.markup.esc(null)], ['1.5', 'null']);
  });
})();
