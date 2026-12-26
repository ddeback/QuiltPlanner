/* A single, reversible preview for layout tools. The dialog holds a change,
 * not a second editable project. Cancel discards it and Apply commits once. */
(function (Q) {
  'use strict';

  const { html } = Q.markup;
  const $ = (id) => document.getElementById(id);
  function picture(state, buttons = '') {
    const { width, height } = state.quilt;
    return html`<div class="plan-image" style="--ratio:${width / height}">
      ${Q.blockPicker.picture({ width, height, state }, 'plan-view')}${buttons}</div>`;
  }

  function compare(state) {
    const before = Q.guideMaterials.requirements(Q.cuttingPage.build(state));
    return (next, buttons) => {
      const guide = Q.cuttingPage.build(next), after = Q.guideMaterials.requirements(guide);
      const rows = [...new Set([...before.keys(), ...after.keys()])].map((id) => {
        const a = before.get(id), b = after.get(id);
        return a?.[1] !== b?.[1] && html`<tr><th scope="row">${(b || a)[0]}</th><td>${a?.[1] || '—'}</td><td>${b?.[1] || '—'}</td></tr>`;
      }).filter(Boolean);
      return html`${picture(next, buttons)}
        ${Q.edgeFit.sizing(guide.checks) && html`<p class="plan-error">Cuts round to the ruler. Check the measured size in the cutting guide before sewing.</p>`}
        ${rows.length ? html`<table class="plan-amounts"><thead><tr><th>Fabric needed</th><th>Now</th><th>Proposed</th></tr></thead>
          <tbody>${rows}</tbody></table>` : html`<p class="hint">Fabric amounts stay the same.</p>`}`;
    };
  }

  function fabricField(state, id, label, selected) {
    return html`<label class="field"><span>${label}</span><select id="${id}">
      ${state.fabrics.map((f) => html`<option value="${f.id}" ${selected === f.id && html`selected`}>${f.name}</option>`)}</select></label>`;
  }

  let afterChange;
  function init(options) {
    afterChange = options.afterChange;
    const dialog = $('layout-dialog');
    Q.store.onDesignChange(() => {
      if (dialog.open) dialog.close();
    });
  }

  // Inspector tools return to the quilt. The block library supplies its own
  // completion to close the parent dialog as well.
  function open(title, controls, action, done = afterChange) {
    const dialog = $('layout-dialog'), opener = document.activeElement;
    $('plan-title').textContent = title;
    $('plan-controls').innerHTML = controls;
    const apply = $('plan-apply'), message = $('plan-status'), view = $('plan-view');
    apply.textContent = action;
    let pending;
    function set(change, line, error = false) {
      pending = change?.ok && !change.unchanged ? change : null;
      apply.disabled = !pending;
      message.textContent = change?.message || line || '';
      message.classList.toggle('plan-error', error || change?.ok === false);
    }
    set(null);
    apply.onclick = function commit() {
      if (!dialog.open || apply.onclick !== commit || !pending) return;
      const result = Q.quiltEdits.applyChange(pending);
      if (!result.applied) return set(null, result.message || 'Unlock the layout to continue.', true);
      dialog.close();
      Q.editor.clearSelection();
      done?.(pending, opener);
    };
    dialog.onclose = () => {
      if (dialog.open) return;
      view.replaceChildren();
      view.onclick = view.onkeydown = apply.onclick = dialog.onclose = null;
      $('plan-controls').replaceChildren();
    };
    dialog.showModal();
    return { set, view, dialog };
  }

  // Arrow keys move through a grid without dozens of Tab stops.
  function arrows(container, across) {
    container.onkeydown = (e) => {
      const i = Number(e.target.dataset.cell), col = i % across;
      const delta = { ArrowLeft: col && -1, ArrowRight: col < across - 1 && 1, ArrowUp: -across, ArrowDown: across }[e.key];
      if (delta == null || !Number.isInteger(i)) return;
      e.preventDefault();
      const next = container.querySelector('[data-cell="' + (i + delta) + '"]');
      if (next) {
        e.target.tabIndex = -1;
        next.tabIndex = 0;
        next.focus();
      }
    };
  }
  Q.layoutDialog = { init, open, picture, arrows, compare, fabricField };
})((globalThis.Q = globalThis.Q || {}));
