/* Browse detached blocks, keep a copy in this browser or a .quilt file, and
 * hand placement to the same preview and one-step edit as a cross-quilt paste. */
(function (Q) {
  'use strict';

  const { html } = Q.markup, { countText } = Q.editCore;
  const $ = (id) => document.getElementById(id);
  const F = Q.cutPlan.formatInches;
  const dimensions = (entry) => F(entry.width) + ' × ' + F(entry.height);
  const pieces = (entry) => countText(entry.clipboard.pieces.length, 'piece');
  const stateOf = (entry) => entry.state || Q.blockLibrary.stateOf(entry);
  const narrow = () => window.matchMedia('(max-width: 760px)').matches;
  let dialog, source, items, selected, afterPlace, generation = 0;

  // The same fabric id can mean a different print in each file. Keep the
  // thumbnail's image and pattern names local, outside the editor asset cache.
  function picture(entry, prefix) {
    const state = stateOf(entry);
    const shapes = new Map(state.shapes.map((s) => [s.id, s]));
    const fabrics = new Map(state.fabrics.map((f, index) => [f.id, { ...f, key: prefix + '-f' + index }]));
    const defs = [];
    for (const f of fabrics.values()) {
      if (f.kind === 'image') defs.push(html`<image id="${f.key}" href="${f.dataUrl}" width="1" height="1" preserveAspectRatio="none"/>`);
    }
    const paths = state.pieces.map((p, i) => {
      const shape = shapes.get(p.shapeId), f = fabrics.get(p.fabricId);
      if (!shape?.points?.length) return '';
      let fill = f ? f.color : '#ded8cc';
      if (f?.kind === 'image') {
        const w = f.widthIn * (p.fill?.zoom || 1), h = w * f.imgH / f.imgW;
        const key = prefix + '-p' + i;
        defs.push(html`<pattern id="${key}" patternUnits="userSpaceOnUse" width="${w}" height="${h}"
          patternTransform="${Q.M.toSvg(Q.geo.fabricMatrix(p, shape))}"><use href="#${f.key}" transform="scale(${w} ${h})"/></pattern>`);
        fill = 'url(#' + key + ')';
      }
      const wire = Q.geo.shapeBulgeWire(shape);
      const d = wire ? Q.geo.bulgeWireToSvgPath(wire) : Q.geo.polygonPath(shape.points);
      return html`<path transform="${Q.M.toSvg(Q.geo.pieceMatrix(p, shape))}" d="${d}" fill="${fill}" vector-effect="non-scaling-stroke"/>`;
    });
    return html`<svg class="bl-picture" viewBox="0 0 ${entry.width} ${entry.height}" aria-hidden="true">
      <defs>${defs}</defs>${paths}</svg>`;
  }

  function card(entry, index) {
    return html`<button class="bl-card ${entry.rows ? 'bl-sampler' : ''}" data-index="${index}" data-block="${entry.slug || ''}" aria-pressed="false">
      ${picture(entry, 'bl-card-' + index)}
      <span>${entry.rows ? html`<small>${entry.rows.flat().length} blocks · ${entry.state.blocks.length} designs</small>` : ''}
        <strong>${entry.name}</strong>
        <span>${dimensions(entry)} · ${pieces(entry)}</span>
      </span>
    </button>`;
  }

  // One block or sampler at the open quilt's cutting settings. Do not multiply by
  // copies, add binding, or use the destination's on-hand stock here.
  function sewingInfo(entry) {
    const state = stateOf(entry), q = Q.store.state.quilt;
    const quilt = { ...q, width: entry.width, height: entry.height, copies: 1, bindingFabricId: '', onHand: {}, cutDone: {} };
    const preview = { ...state, quilt };
    const guide = Q.cuttingPage.build(preview);
    const { fabrics, settings } = guide;
    const { seam, width } = settings;
    const sizing = guide.checks.filter((c) => c.kind === 'sizeDrift' || c.kind === 'edgeFit');
    const download = Q.cutPlan.settings(state.quilt);
    const swatches = fabrics.map(({ fabricId, amount }) => {
      const f = state.fabrics.find((fabric) => fabric.id === fabricId);
      const swatch = f?.kind === 'image' ? html`<img alt="" class="mini-swatch" src="${f.dataUrl}">` :
        html`<i class="mini-swatch" style="background:${f?.color || '#ded8cc'}"></i>`;
      return html`<li>${swatch}<span>${f?.name || 'No fabric yet'}</span><b>${Q.cuttingViews.needed(amount)}</b></li>`;
    });
    const cuts = fabrics.map(({ name, rows }) => html`<h4>${name}</h4>
      <ul>${rows.map((r) => html`<li>${Q.cuttingPage.rowText(r, settings, sizing[0]).main}</li>`)}</ul>`);
    return html`<p>${dimensions(entry)} ${sizing.length ? 'design' : 'finished'} · ${pieces(entry)}</p>
      ${sizing.map((check) => html`<p class="bl-note">${check.text}</p>`)}
      <div class="bl-note">${note(entry, preview, guide)}</div>
      <h4>Fabric for ${entry.rows ? 'this top' : 'one block'}</h4>
      <ul class="usage">${swatches}</ul>
      <details class="bl-note bl-cuts"><summary>Cutting list</summary>${cuts}</details>
      <p class="hint">Open quilt · ${F(seam)} seam · ${F(width)} fabric width. Check the cutting guide for combined yardage after placing.</p>
      <p class="hint">${entry.rows ? 'Sampler downloads' : 'Downloads'} start with ${F(download.seam)} seams and ${F(download.width)} fabric width.</p>`;
  }

  function note(entry, preview, guide) {
    if (entry.rows) {
      const { grid, centre, seam, note } = Q.assemblyPlan.build(preview, guide);
      if (!grid) return note;
      return html`<details><summary>Assembly · ${grid.down} rows of ${F(grid.block.width)} blocks</summary>
        <ol>${grid.rows.map((row) => html`<li>${row.items.map((item) => item.name).join(' · ')}</li>`)}</ol>
        <p>Check each block at ${F(grid.block.unfinishedWidth)} unfinished. Sew the blocks and rows together with ${F(seam)} seams for a ${F(centre.unfinishedWidth)} unfinished top.</p>
      </details>`;
    }
    if (entry.slug === 'tumbling-hst') return 'Use plain squares and half-square triangles. Choose Sew first → Two at a time for the method in the 36″ example. Keep all blocks facing the same way.';
    return '';
  }

  function show(entry, focus = false) {
    selected = entry;
    const detail = $('bl-detail'), draft = source === 'selection', saved = source === 'saved';
    for (const b of $('bl-cards').children) b.setAttribute('aria-pressed', String(items[b.dataset.index] === entry));
    const info = $('bl-info');
    info.innerHTML = html`${picture(entry, 'bl-detail-picture')}
      <h3 id="bl-name" tabindex="-1">${entry.name}</h3>
      ${sewingInfo(entry)}`;
    $('bl-place').textContent = entry.rows ? 'Place sampler' : 'Place block';
    $('bl-place').hidden = draft;
    $('bl-arrange').hidden = draft || !!entry.rows || Q.store.state.locked ||
      !Q.store.state.layout.centre.grids.some(Q.gridEdits.editable);
    $('bl-place').disabled = Q.store.state.locked;
    $('bl-lock').hidden = draft || !Q.store.state.locked;
    $('bl-title').value = entry.name;
    $('bl-name-field').hidden = !draft;
    $('bl-save').hidden = saved || Boolean(entry.rows);
    $('bl-remove').hidden = !saved;
    const cube = entry.slug === 'tumbling-hst';
    $('bl-example').hidden = !cube;
    $('bl-framed').hidden = !entry.rows;
    $('bl-download').textContent = cube ? 'Download ' + F(entry.width) + ' block' : 'Download .quilt';
    detail.hidden = false;
    dialog.classList.toggle('bl-show-detail', focus || draft);
    detail.scrollTop = 0;
    if (draft) $('bl-title').select();
    else if (focus && narrow()) $('bl-name').focus({ preventScroll: true });
  }

  function status(text = '', error = false) {
    $('bl-status').textContent = text;
    $('bl-status').classList.toggle('error', error);
  }

  function browse(mode, entries, about, index = 0) {
    source = mode;
    dialog.dataset.source = mode;
    items = entries;
    selected = null;
    status();
    for (const tab of ['samples', 'saved']) {
      $('bl-' + tab).classList.toggle('active', mode === tab);
      $('bl-' + tab).setAttribute('aria-pressed', String(mode === tab));
    }
    $('bl-about').textContent = about;
    const cards = $('bl-cards');
    cards.innerHTML = mode === 'selection' ? '' : html`${entries.map(card)}`;
    cards.parentElement.scrollTop = 0;
    dialog.classList.remove('bl-show-detail');
    $('bl-detail').hidden = true;
    if (entries.length) show(entries[index]);
  }

  function samples() {
    generation++;
    const entries = Q.blockLibrary.samples();
    browse('samples', [Q.blockLayouts.sampler(entries), ...Q.squareCubes.blocks(), ...entries],
      'Select a design to see its cuts and fabric needs. Sizes are finished.');
  }

  async function savedEntries() {
    const rows = await Q.savedBlocks.list();
    const entries = [], failed = [];
    for (const row of rows.reverse()) {
      try {
        const [entry] = Q.blockLibrary.fromFile(row.text);
        entries.push({ ...entry, id: row.id });
      } catch { failed.push(row.name); }
    }
    return { entries, failed };
  }

  async function saved(focusId) {
    const request = ++generation;
    const { entries, failed } = await savedEntries();
    if (request !== generation) return;
    browse('saved', entries, entries.length ? 'Saved in this browser. Download a .quilt file to keep a backup.' :
      'Select the pieces of a block on the quilt and choose Save as block. You can also save a sample or import from a .quilt file.',
    Math.max(0, entries.findIndex((e) => e.id === focusId)));
    if (failed.length) status('Could not read saved blocks: ' + failed.join(', '), true);
  }

  async function importFile() {
    const input = $('bl-file'), file = input.files[0];
    input.value = '';
    if (!file) return;
    const request = ++generation;
    const text = await file.text();
    if (request !== generation) return;
    const entries = Q.blockLibrary.fromFile(text);
    const description = entries[0].fromLoose ? 'Loose pieces grouped into one block.' : 'One copy per linked design.';
    browse('import', entries, file.name + ' · ' + description + ' Your open quilt is unchanged.');
  }

  function snapshot() {
    const name = source === 'selection' ? $('bl-title').value.trim() : selected.name;
    const text = selected.rows ? Q.store.exportProjectFile(selected.state) : Q.blockLibrary.toFile({ ...selected, name });
    return { name, text };
  }

  async function save() {
    const { name, text } = snapshot();
    const request = ++generation;
    $('bl-save').disabled = true;
    try {
      const id = await Q.savedBlocks.add(name, text);
      if (request !== generation) return;
      await saved(id);
      if (dialog.open && selected?.id === id) status('Saved “' + name + '” in My blocks.');
    } finally { $('bl-save').disabled = false; }
  }

  async function remove() {
    const { id, name } = selected;
    if (await Q.ui.confirm('Remove “' + name + '” from My blocks? Blocks already in quilts will stay there.', 'Remove', true)) {
      const request = ++generation;
      await Q.savedBlocks.remove(id);
      if (request === generation) await saved();
    }
  }

  function place() {
    const entry = selected;
    if (!entry || Q.store.state.locked) return;
    Q.pastePreview.open(entry.clipboard, (change) => {
      dialog.close();
      afterPlace();
      const s = Q.store.state;
      if (entry.rows && !s.pieces.length && s.name === Q.recordChecks.UNTITLED) change.name = entry.name;
      Q.editor.placeSelection(change);
    }, entry);
  }

  function saveSelection(ids) {
    try {
      const entry = Q.blockLibrary.fromSelection(Q.store.state, ids);
      dialog.showModal();
      browse('selection', [entry], '');
    } catch (err) { Q.ui.toast(err.message); }
  }

  function init(options) {
    dialog = $('block-library');
    afterPlace = options.afterPlace;
    const action = (id, run, event = 'click') => $(id).addEventListener(event, async (e) => {
      try { await run(e); }
      catch (err) { status(err instanceof SyntaxError ? 'Choose a valid .quilt file.' : err.message, true); }
    });
    for (const id of ['btn-blocks', 'mobile-blocks']) action(id, () => {
      dialog.showModal();
      samples();
    });
    action('bl-samples', samples);
    action('bl-saved', () => saved());
    action('bl-import', () => $('bl-file').click());
    action('bl-file', importFile, 'change');
    action('bl-cards', (e) => {
      const button = e.target.closest('[data-index]');
      if (button) show(items[button.dataset.index], true);
    });
    action('bl-back', () => {
      dialog.classList.remove('bl-show-detail');
      $('bl-cards').querySelector('[aria-pressed=true]')?.focus();
    });
    action('bl-place', place);
    action('bl-arrange', () => options.arrange(selected, null, () => { dialog.close(); afterPlace(); Q.editor.fit(); }));
    action('bl-save', save);
    action('bl-remove', remove);
    function download({ name, text }) {
      Q.exporter.download(new Blob([text], { type: 'application/json' }), Q.exporter.safeFilename(name) + '.quilt');
    }
    action('bl-download', () => download(snapshot()));
    for (const size of [44, 48]) action('bl-' + size, () => {
      const state = Q.blockLayouts.framedSampler(selected.state, size === 48);
      download({ name: state.name, text: Q.store.exportProjectFile(state) });
    });
    action('bl-example', () => {
      const state = Q.squareCubes.example(selected);
      download({ name: state.name + ' 36in', text: Q.store.exportProjectFile(state) });
    });
    dialog.addEventListener('close', () => {
      if (dialog.open) return;
      generation++;
      selected = null;
      items = [];
      $('bl-cards').replaceChildren();
      $('bl-info').replaceChildren();
    });
  }

  Q.blockPicker = { init, saveSelection, picture, saved, savedEntries };
})((globalThis.Q = globalThis.Q || {}));
