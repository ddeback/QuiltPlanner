/* HTML escaping and auto-escaping tagged templates for markup strings. */
(function (Q) {
  'use strict';

  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);

  const RAW = Symbol('Q.markup.raw');
  const isRaw = (val) => val !== null && typeof val === 'object' && Object.prototype.hasOwnProperty.call(val, RAW) && val[RAW] === true;

  function raw(str) {
    if (isRaw(str)) return str;
    const value = String(str ?? '');
    return Object.freeze({ [RAW]: true, value, toString() { return value; } });
  }

  function formatValue(val) {
    if (val === null || val === undefined || val === false) return '';
    if (isRaw(val)) return val.value;
    if (Array.isArray(val)) return val.map(formatValue).join('');
    return esc(val);
  }

  function html(strings, ...values) {
    if (!Array.isArray(strings)) throw new TypeError('Q.markup.html must be used as a tagged template');
    let out = strings[0];
    for (let i = 0; i < values.length; i++) {
      out += formatValue(values[i]) + strings[i + 1];
    }
    return raw(out);
  }

  Q.markup = { esc, raw, html };
})((globalThis.Q = globalThis.Q || {}));
