/* Q.markup (js/markup.js): the one HTML escape for values written into markup. */
(function () {
  'use strict';

  test('markup: esc escapes the five HTML characters', () => {
    assert.equal(Q.markup.esc('<a href="x">&\'</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;');
  });

  test('markup: esc writes a number or null as its text', () => {
    assert.deepEqual([Q.markup.esc(1.5), Q.markup.esc(null)], ['1.5', 'null']);
  });

  test('markup: html escapes interpolated strings and renders 0, true, NaN, Infinity and Symbols', () => {
    const { html } = Q.markup;
    assert.equal(String(html`<p>${'<script>"\'&</script>'}</p>`), '<p>&lt;script&gt;&quot;&#39;&amp;&lt;/script&gt;</p>');
    assert.equal(String(html`<span>${0}</span>`), '<span>0</span>');
    assert.equal(String(html`<span>${true}|${NaN}|${Infinity}|${Symbol('x')}</span>`), '<span>true|NaN|Infinity|Symbol(x)</span>');
  });

  test('markup: html elides null, undefined and false', () => {
    const { html } = Q.markup;
    assert.equal(String(html`<div>${null}${undefined}${false}${false && html`<b>no</b>`}</div>`), '<div></div>');
    assert.equal(String(html`<div>${true && html`<b>yes</b>`}</div>`), '<div><b>yes</b></div>');
  });

  test('markup: html flattens arrays of escaped values and nested html fragments without double-escaping', () => {
    const { html } = Q.markup;
    const items = ['<a>', 'b & c'];
    assert.equal(
      String(html`<ul>${items.map((x) => html`<li>${x}</li>`)}</ul>`),
      '<ul><li>&lt;a&gt;</li><li>b &amp; c</li></ul>'
    );
    assert.equal(
      String(html`<div>${[['<a>', [html`<i>${'<b'}</i>`]]]}</div>`),
      '<div>&lt;a&gt;<i>&lt;b</i></div>'
    );
  });

  test('markup: raw preserves trusted markup, handles null/undefined/0, is idempotent, and rejects forged objects', () => {
    const { html, raw } = Q.markup;
    assert.equal(String(html`<div>${raw('<b>ok</b>')}</div>`), '<div><b>ok</b></div>');
    assert.equal(String(html`<div>${raw(null)}|${raw(undefined)}|${raw(0)}</div>`), '<div>||0</div>');
    const r = raw('<em>hi</em>');
    assert.equal(raw(r), r);
    assert.equal(String(html`<div>${{ value: '<img src=x onerror=1>' }}</div>`), '<div>[object Object]</div>');
  });

  test('markup: html throws TypeError if called as a plain function', () => {
    let err = null;
    try {
      Q.markup.html('<p>plain</p>');
    } catch (e) {
      err = e;
    }
    assert.ok(err instanceof TypeError, 'expected TypeError');
  });

  test('markup: html assigns cleanly to HTMLElement.innerHTML and SVGElement.innerHTML', () => {
    const { html } = Q.markup;
    const div = document.createElement('div');
    div.innerHTML = html`<span data-x="${'"quote"'}">${'<tag>'}</span>`;
    assert.equal(div.firstElementChild.dataset.x, '"quote"');
    assert.equal(div.firstElementChild.textContent, '<tag>');

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.innerHTML = html`<path d="M0 0 L1 1" fill="${'#ff0000'}"/>`;
    assert.equal(svg.firstElementChild.tagName, 'path');
    assert.equal(svg.firstElementChild.getAttribute('fill'), '#ff0000');
  });
})();
