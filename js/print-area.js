/* One print surface for pictures, guides, charts and actual-size templates.
 * Browser Print fires beforeprint synchronously. An explicit print button
 * may already have prepared its page, including decoded images. */
(function (Q) {
  'use strict';

  const kinds = ['picture-print', 'cutting-guide', 'templates'];
  let area, pageStyle, release;

  function clear() {
    area.replaceChildren();
    area.classList.remove(...kinds);
    pageStyle.textContent = '';
    release?.();
    release = null;
  }

  function show(kind, content, { landscape = false, cleanup } = {}) {
    clear();
    area.classList.add(kind);
    pageStyle.textContent = `@page { size: ${landscape ? 'landscape' : 'portrait'}; margin: 12mm; }`;
    if (content instanceof Node) area.append(content);
    else area.innerHTML = content;
    release = cleanup;
    return area;
  }

  function init(prepare) {
    area = document.getElementById('print-area');
    pageStyle = document.getElementById('print-page-style');
    window.addEventListener('beforeprint', () => {
      if (!area.hasChildNodes()) prepare();
    });
    window.addEventListener('afterprint', clear);
  }

  Q.printArea = { init, show, clear };
})((globalThis.Q = globalThis.Q || {}));
