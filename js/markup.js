/* Markup: the one escape for a value written into HTML or SVG markup. Loads first and needs nothing else. */
(function (Q) {
  'use strict';

  const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

  // The value as text that markup reads back unchanged, in an element or a quoted attribute.
  const esc = (value) => String(value).replace(/[&<>"']/g, (c) => ENTITIES[c]);

  Q.markup = { esc };
})((window.Q = window.Q || {}));
