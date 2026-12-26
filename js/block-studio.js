/* Drafts stay separate from the open quilt until saving a library copy or
 * explicitly updating a linked design. No separate project format is needed. */
(function (Q) {
  'use strict';
  const { html } = Q.markup;
  const $ = (key) => document.getElementById('draft-' + key);
  const F = Q.cutPlan.formatInches;
  const types = { square: 'Square', hst: 'Half-square triangle', qst: 'Hourglass' };

  function open() {
    const state = Q.store.state, fabrics = state.fabrics;
    if (!fabrics.length) {
      document.getElementById('bl-status').textContent = 'Add a fabric to your quilt before designing a block.';
      return;
    }
    const linked = new Set(state.pieces.map((piece) => piece.block?.id));
    const names = Q.blockMath.blockNames(state.blocks);
    const sources = state.blocks.filter((d) => linked.has(d.id))
      .map((d) => ({ d, draft: Q.blockDraft.read(d, state.shapes) })).filter((s) => s.draft);
    const board = $('board'), status = $('status'), save = $('apply'), count = $('count');
    const one = $('first'), two = $('second'), dialog = $('dialog');
    const swatches = html`${fabrics.map((f) => html`<option value="${f.id}">${f.name}</option>`)}`;
    one.innerHTML = two.innerHTML = swatches;
    one.selectedIndex = 0;
    two.selectedIndex = Math.min(1, fabrics.length - 1);
    $('source').innerHTML = html`<option value="">New square block</option>
      ${sources.map(({ d }, i) => html`<option value="${i}">${names.get(d.id)} · ${F(d.width)}</option>`)}`;
    $('sym').value = 'none';
    $('turn').value = '0';
    $('type').value = 'square';
    let cells, across, history, source, focus;
    const unit = () => ({ type: $('type').value, primary: one.value, secondary: two.value, rotation: Number($('turn').value) });
    const size = () => Q.quiltTools.parseInches($('size').value);
    const action = () => $('action').value === 'replace';
    const draft = () => ({ name: $('name').value.trim(), size: size(), across, cells, fabrics });
    function message(line, error = false) {
      status.textContent = line;
      status.classList.toggle('plan-error', error);
    }
    function render() {
      $('undo').disabled = !history.length;
      $('action-label').hidden = !source || state.locked;
      save.textContent = action() ? 'Update linked blocks' : 'Save to My blocks';
      save.disabled = true;
      const side = size(), seam = Q.cutPlan.settings(state.quilt).seam;
      if (!side || !Q.blockDraft.divisions(side).includes(across)) {
        $('scale').textContent = 'Choose a size that divides into eighths of an inch.';
        return message('Check the finished side and unit count.', true);
      }
      $('scale').textContent = F(side / across) + ' units · ' + F(Q.measurements.unfinished(side / across, seam)) + ' before joining with ' + F(seam) + ' seams.';
      try {
        const preview = Q.blockDraft.entry(draft());
        const buttons = cells.map((u, i) => {
          const desc = 'Row ' + (Math.floor(i / across) + 1) + ', column ' + (i % across + 1) + ' · ' + types[u.type] + ' · ' +
            fabrics.find((f) => f.id === u.primary)?.name + (u.type === 'square' ? '' : ' and ' +
              fabrics.find((f) => f.id === u.secondary)?.name + ' · ' + u.rotation + '°');
          return html`<button type="button" class="plan-cell" data-cell="${i}" aria-label="${desc}" title="${desc}"
            tabindex="${focus === i ? 0 : -1}" style="left:${100 * (i % across) / across}%;top:${100 * Math.floor(i / across) / across}%;width:${100 / across}%;height:${100 / across}%"></button>`;
        });
        board.innerHTML = html`<div class="plan-image" style="--ratio:1">${Q.blockPicker.picture(preview, 'draft-picture')}${buttons}</div>`;
        if (action() && !source.copies.ok) return message(source.copies.message, true);
        if (action() && !Q.mixedGrids.sameSize(source.d, preview))
          return message('Keep the original size to update linked copies, or save a variation.', true);
        save.disabled = false;
        message(action() ? 'This changes ' + Q.editCore.countText(source.copies.targets.length, 'linked block') + ' in this quilt.' :
          F(side) + ' finished · ' + F(Q.measurements.unfinished(side, seam)) + ' unfinished · ' + Q.editCore.countText(preview.clipboard.pieces.length, 'piece'));
      } catch (err) { message(err.message, true); }
    }
    function resize(n) {
      const valid = Q.blockDraft.divisions(size());
      count.innerHTML = html`${valid.map((v) => html`<option value="${v}">${v} × ${v}</option>`)}`;
      if (valid.includes(n)) count.value = n;
      else count.value = '';
      render();
    }
    function begin() {
      source = sources[$('source').value];
      if (source) source.copies = Q.gridEdits.linkedCopies(state, source.d.id);
      $('name').value = source?.d.name || 'My block';
      $('size').value = source?.draft.size || 12;
      $('action').value = 'save';
      across = source?.draft.across || 3;
      focus = 0;
      cells = source?.draft.cells || Array(across * across).fill({ ...unit(), type: 'square' });
      history = [];
      Q.layoutDialog.arrows(board, across);
      resize(across);
    }
    function paint(i) {
      const u = unit();
      if (u.type !== 'square' && u.primary === u.secondary) return message('Choose two different fabrics for triangles.', true);
      history.push(cells);
      if (history.length > 100) history.shift();
      cells = i === null ? cells.map(() => u) : Q.blockDraft.paint(cells, across, i, u, $('sym').value);
      render();
    }
    board.onclick = (event) => {
      const target = event.target.closest('[data-cell]');
      if (!target) return;
      focus = Number(target.dataset.cell);
      paint(focus);
      board.querySelector('[data-cell="' + focus + '"]')?.focus({ preventScroll: true });
    };
    $('fill').onclick = () => paint(null);
    $('undo').onclick = () => { if (history.length) { cells = history.pop(); render(); } };
    $('swap').onclick = () => { [one.value, two.value] = [two.value, one.value]; };
    $('source').onchange = begin;
    $('action').onchange = $('name').oninput = render;
    $('size').oninput = () => resize(across);
    count.onchange = () => {
      across = Number(count.value);
      history = [];
      focus = 0;
      cells = Array(across * across).fill({ ...unit(), type: 'square' });
      Q.layoutDialog.arrows(board, across);
      render();
    };
    const controls = dialog.querySelector('.modal-body');
    controls.inert = false;
    // The same dialog can reopen before a previous IndexedDB request settles.
    save.onclick = async function submit() {
      const current = () => dialog.open && save.onclick === submit;
      if (!current() || save.disabled) return;
      save.disabled = true;
      try {
        if (action()) {
          const change = Q.blockDraft.updateLinked(state, source.d.id, draft(), Q.store.uid);
          if (change.unchanged) throw new Error('Paint a different arrangement before updating.');
          const result = Q.quiltEdits.applyChange(change);
          if (!result.applied) throw new Error(result.message || 'Unlock the layout first.');
          dialog.close();
          document.getElementById('block-library').close();
          Q.editor.clearSelection();
          Q.ui.toast('Linked blocks updated');
        } else {
          const next = Q.blockDraft.entry(draft());
          controls.inert = true;
          message('Saving block…');
          const id = await Q.savedBlocks.add(next.name, Q.blockLibrary.toFile(next));
          if (!current()) return;
          dialog.close();
          await Q.blockPicker.saved(id);
        }
      } catch (err) {
        if (!current()) return;
        controls.inert = false;
        save.disabled = false;
        message(err.message, true);
      }
    };
    begin();
    dialog.showModal();
  }
  function init() {
    document.getElementById('bl-draft').onclick = open;
    Q.store.onDesignChange(() => {
      if ($('dialog').open) $('dialog').close();
    });
  }
  Q.blockStudio = { init };
})((globalThis.Q = globalThis.Q || {}));
