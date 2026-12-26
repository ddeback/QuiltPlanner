/* Application orchestrator: shape & fabric libraries, dialogs, toolbar, keyboard shortcuts, and boot.
 * Shared UI primitives live in Q.ui (js/ui.js) and the side-panel inspector in Q.inspector (js/inspector.js). */
(function (Q) {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const { store, editor } = Q;
  const { html } = Q.markup;
  const S = () => store.state;
  const fmt = (v) => +(+v).toFixed(2);
  const icon = (name) => html`<svg><use href="#i-${name}"/></svg>`;
  const releaseTag = $('meta[name="release"]');
  const release = releaseTag ? releaseTag.content : 'dev';

  function noticeAfterOpen(text) {
    Q.ui.notice(text);
    fitBelowNotes();
  }

  const shapeLibraryFocusKeeper = () => Q.ui.libraryFocusKeeper($('#shape-library'), $('#btn-new-shape'));

  // ---------------------------------------------------------------- shape library
  function initShapeLibrary() {
    const lib = $('#shape-library');
    const shapeOfItem = (item) => item && store.shapeById(item.dataset.shapeId);
    lib.addEventListener('click', (e) => {
      if (!(e.target instanceof Element)) return;
      const item = e.target.closest('.shape-item');
      const shape = shapeOfItem(item);
      if (!shape) return;
      const act = e.target.closest('[data-act]');
      if (act && editor.layoutLocked()) return;
      if (act && act.dataset.act === 'edit') return editShape(shape);
      if (act && act.dataset.act === 'delete') return deleteShape(shape);
      editor.addPiece(shape.id);
    });
    // A key on one of the row's buttons does only that button's job.
    lib.addEventListener('keydown', (e) => {
      if (!(e.target instanceof Element)) return;
      const item = e.target.closest('.shape-item');
      if (item && e.target === item && (e.key === 'Enter' || e.key === ' ')) {
        const shape = shapeOfItem(item);
        if (!shape) return;
        e.preventDefault();
        editor.addPiece(shape.id);
      }
    });
    lib.addEventListener('dragstart', (e) => {
      if (!(e.target instanceof Element)) return;
      const item = e.target.closest('.shape-item');
      if (!item || !item.dataset.shapeId) return;
      e.dataTransfer.setData('application/x-quilt-shape', item.dataset.shapeId);
      e.dataTransfer.effectAllowed = 'copy';
    });
  }

  function renderShapeLibrary() {
    const lib = $('#shape-library');
    const focus = Q.ui.libraryFocus(lib);
    lib.innerHTML = '';
    // The library only: a layout shape is made by the layout that lays it, so it is neither added nor edited here.
    for (const shape of Q.layout.libraryOf(S().shapes)) {
      const b = Q.geo.bounds(shape.points);
      const item = document.createElement('div');
      item.className = 'shape-item';
      item.setAttribute('data-shape-id', shape.id);
      item.draggable = true;
      item.tabIndex = 0;
      item.title = `Add ${shape.name}`;
      item.append(Q.builder.thumb(shape.points, 48));
      const meta = document.createElement('div');
      meta.className = 'meta';
      meta.innerHTML = html`<strong>${shape.name}</strong><span>${fmt(b.w)}″ × ${fmt(b.h)}″</span>`;
      item.append(meta);
      const actions = document.createElement('div');
      actions.className = 'item-actions';
      actions.innerHTML = html`<button class="icon-btn xs" data-act="edit" data-tip="Edit shape" aria-label="Edit shape">${icon('pencil')}</button><button class="icon-btn xs" data-act="delete" data-tip="Remove from library" aria-label="Remove from library">${icon('trash')}</button>`;
      item.append(actions);
      lib.append(item);
    }
    Q.ui.refocusLibrary(lib, focus, $('#btn-new-shape'));
  }

  function editShape(shape) {
    $('#shape-dialog').addEventListener('close', shapeLibraryFocusKeeper(), { once: true });
    Q.builder.open(shape);
  }

  // The confirmation counts every piece that goes: those cut from the shape, and all a linked block's grid lays when the
  // block is left with no piece.
  async function deleteShape(shape) {
    const giveFocusBack = shapeLibraryFocusKeeper();
    const used = Q.quiltEdits.removeShape(S(), shape.id).removedCount;
    const msg = used
      ? `Remove “${shape.name}” from the library? ${used} piece${used > 1 ? 's' : ''} using it will also be removed from the quilt.`
      : `Remove “${shape.name}” from the library?`;
    if ((await Q.ui.confirm(msg, 'Remove', true)) && Q.quiltEdits.applyChange(Q.quiltEdits.removeShape(S(), shape.id)).applied) {
      Q.ui.toast('Shape removed — Ctrl+Z to undo');
    }
    giveFocusBack();
  }


  function initFabricLibrary() {
    const lib = $('#fabric-library');
    const fabricOfItem = (item) => item && store.fabricById(item.dataset.fabricId);
    lib.addEventListener('click', (e) => {
      if (!(e.target instanceof Element)) return;
      const item = e.target.closest('.fabric-item');
      const f = fabricOfItem(item);
      if (!f) return;
      if (e.target.closest('.edit')) return openFabricDialog(f);
      if (!editor.applyFabric(f.id)) Q.ui.toast('Select one or more pieces first, then click a fabric');
    });
    lib.addEventListener('keydown', (e) => {
      if (!(e.target instanceof Element)) return;
      const item = e.target.closest('.fabric-item');
      if (item && e.target === item && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        const f = fabricOfItem(item);
        if (f) editor.applyFabric(f.id) || Q.ui.toast('Select one or more pieces first');
      }
    });
    lib.addEventListener('dragstart', (e) => {
      if (!(e.target instanceof Element)) return;
      const item = e.target.closest('.fabric-item');
      if (!item || !item.dataset.fabricId) return;
      e.dataTransfer.setData('application/x-quilt-fabric', item.dataset.fabricId);
      e.dataTransfer.effectAllowed = 'copy';
    });
  }

  function renderFabricLibrary() {
    if (Q.inspector.isTypedFieldChanging()) {
      Q.inspector.setFabricsStale(true);
      return;
    }
    Q.inspector.setFabricsStale(false);
    const lib = $('#fabric-library');
    const selFabrics = new Set(editor.selectedPieces().map((p) => p.fabricId));
    const focus = Q.ui.libraryFocus(lib);
    lib.innerHTML = '';
    for (const f of S().fabrics) {
      const item = document.createElement('div');
      item.className = 'fabric-item' + (selFabrics.has(f.id) ? ' active' : '');
      item.setAttribute('data-fabric-id', f.id);
      item.draggable = true;
      item.tabIndex = 0;
      item.title = f.name;
      item.innerHTML = html`<div class="swatch" style="${Q.ui.swatchStyle(f)}"></div><span>${f.name}</span>${f.directional && html`<small class="fabric-dir">directional</small>`}<button class="icon-btn xs edit" data-tip="Edit fabric" aria-label="Edit fabric">${icon('pencil')}</button>`;
      lib.append(item);
    }
    Q.ui.refocusLibrary(lib, focus, $('#btn-add-solid'));
  }

  // The store reuses its state object, and two quilts can share piece IDs.
  // Cancel a photo only when the quilt changes. A rejected Open request
  // supersedes previous Open requests but leaves the current quilt in place.
  let projectGeneration = 0;

  async function loadImageFile(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const s = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * s));
      c.height = Math.max(1, Math.round(img.naturalHeight * s));
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      return { dataUrl: c.toDataURL('image/jpeg', 0.88), imgW: c.width, imgH: c.height };
    } catch {
      throw new Error(`Couldn't read ${file.name}`);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function addFabricFiles(files) {
    const images = [...files].filter((f) => f.type.startsWith('image/'));
    if (!images.length) return;
    const request = projectGeneration;
    const selected = images.length === 1 ? [...editor.selection] : [];
    let added = 0;
    for (const file of images) {
      try {
        const data = await loadImageFile(file);
        if (request !== projectGeneration) return;
        const name = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Fabric';
        const f = store.addFabric({ name, kind: 'image', widthIn: 8, ...data });
        added++;
        if (selected.length && selected.length === editor.selection.size && selected.every((id) => editor.selection.has(id))) {
          editor.applyFabric(f.id, selected);
        }
      } catch (err) {
        if (request !== projectGeneration) return;
        Q.ui.toast(err.message);
      }
    }
    if (added) Q.ui.toast(`${added} fabric${added > 1 ? 's' : ''} added — click ✎ to set the print scale`);
  }

  // ---------------------------------------------------------------- fabric dialog
  let fabricEditing = null;
  let fabricPicker = null;
  let giveFabricFocusBack = () => {};
  function openFabricDialog(f) {
    fabricEditing = f || null;
    giveFabricFocusBack = Q.ui.libraryFocusKeeper($('#fabric-library'), $('#btn-add-solid'));
    const d = $('#fabric-dialog');
    const isColor = !f || f.kind === 'color';
    $('#fabric-dialog-title').textContent = f ? 'Edit fabric' : 'New solid fabric';
    $('#fabric-name').value = f ? f.name : 'Solid';
    fabricPicker.set(f && f.color ? f.color : '#7a9e9f');
    $('#fabric-width').value = f && f.widthIn ? f.widthIn : 8;
    $('#fabric-color-field').hidden = !isColor;
    $('#fabric-width-field').hidden = isColor;
    $('#fabric-width-hint').hidden = isColor;
    // Q.yardage calls by the yard 'yd'; the list, like a saved fabric, calls it 'yard'.
    const unit = Q.yardage.unitFor(f);
    $('#fabric-bought-as').value = unit === 'yd' ? 'yard' : unit;
    $('#fabric-directional').checked = Boolean(f && f.directional);
    updatePackHint();
    $('#fabric-delete').hidden = !f;
    updateFabricPreview();
    d.showModal();
  }

  // The hint explains the guide's pack line, so it shows only for the units that line covers (perPack above 0).
  function updatePackHint() {
    const precut = Q.yardage.units[$('#fabric-bought-as').value];
    $('#fabric-pack-hint').hidden = !(precut && precut.perPack > 0);
  }

  function updateFabricPreview() {
    const f = fabricEditing;
    const box = $('#fabric-preview');
    if (!f || f.kind === 'color') {
      box.style.cssText = `background:${fabricPicker.get()}`;
    } else {
      const a = store.fabricAsset(f);
      if (!a) {
        box.style.cssText = 'background:#bdbdbd';
        return;
      }
      const w = Math.max(0.25, +$('#fabric-width').value || 8);
      // Preview box represents 12 inches of fabric.
      box.style.cssText = `background-image:url(${a.url});background-size:${(w / 12) * 100}% auto`;
    }
  }

  function initFabricDialog() {
    const d = $('#fabric-dialog');
    d.addEventListener('close', () => giveFabricFocusBack());
    fabricPicker = Q.colourPicker.mount($('#fabric-colour-picker'), '#7a9e9f', updateFabricPreview);
    $('#fabric-width').addEventListener('input', updateFabricPreview);
    $('#fabric-bought-as').addEventListener('change', updatePackHint);
    $('#fabric-save').addEventListener('click', () => {
      const name = $('#fabric-name').value.trim() || 'Fabric';
      const boughtAs = $('#fabric-bought-as').value;
      const directional = $('#fabric-directional').checked;
      if (fabricEditing) {
        const changes = { name };
        if (fabricEditing.kind === 'color') changes.color = fabricPicker.get();
        else changes.widthIn = Math.max(0.25, +$('#fabric-width').value || 8);
        // 'yard' is written only where the fabric names a unit this version knows: an untouched fabric then saves
        // unchanged (no undo step), and a boughtAs from a newer version stays.
        if (boughtAs !== 'yard' || Q.yardage.unitFor(fabricEditing) !== 'yd') changes.boughtAs = boughtAs;
        if (directional) changes.directional = true;
        else if (fabricEditing.directional) changes.directional = undefined;
        store.updateFabric(fabricEditing.id, changes);
      } else {
        const fabric = { name, kind: 'color', color: fabricPicker.get() };
        if (boughtAs !== 'yard') fabric.boughtAs = boughtAs;
        if (directional) fabric.directional = true;
        const f = store.addFabric(fabric);
        if (editor.selection.size) editor.applyFabric(f.id);
      }
      d.close();
    });
    $('#fabric-delete').addEventListener('click', async () => {
      const f = fabricEditing;
      const used = S().pieces.filter((p) => p.fabricId === f.id).length;
      d.close();
      const msg = used ? `Delete “${f.name}”? ${used} piece${used > 1 ? 's' : ''} will lose this fabric.` : `Delete “${f.name}”?`;
      if (await Q.ui.confirm(msg, 'Delete', true)) Q.quiltEdits.applyChange(Q.quiltEdits.removeFabric(S(), f.id));
      giveFabricFocusBack();
    });
  }


  // ---------------------------------------------------------------- side tabs
  function setSideTab(name, fromSheet) {
    for (const b of $$('[data-side-tab]')) {
      const active = b.dataset.sideTab === name;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', String(active));
      b.tabIndex = active ? 0 : -1;
    }
    for (const p of $$('[data-side-pane]')) p.hidden = p.dataset.sidePane !== name;
    if (!fromSheet && narrow.matches && document.body.dataset.sheet !== name) openSheet(name);
  }

  // ---------------------------------------------------------------- phone layout
  // On narrow screens the side panels become bottom sheets opened from a tab bar.
  const narrow = matchMedia('(max-width: 760px)');

  function openSheet(name) {
    const current = document.body.dataset.sheet || '';
    if (name === current) name = '';
    document.body.dataset.sheet = name;
    if (name === 'shapes' || name === 'fabrics') setSideTab(name, true);
    for (const b of $$('.mobile-nav [data-sheet]')) {
      const active = b.dataset.sheet === name;
      b.classList.toggle('active', active);
      b.setAttribute('aria-expanded', String(active));
    }
    updateSelBar();
  }

  function updateSelBar() {
    const has = editor.selection.size > 0;
    $('#sel-bar').hidden = !has || !!document.body.dataset.sheet;
    $('[data-sel=multi]').classList.toggle('on', editor.multiSelect);
    $('#nav-inspector-label').textContent = has ? 'Piece' : 'Quilt';
  }

  function initMobile() {
    for (const b of $$('.mobile-nav [data-sheet]')) b.addEventListener('click', () => openSheet(b.dataset.sheet));
    const actions = {
      'rot-ccw': () => editor.rotateSelected(-90),
      'rot-cw': () => editor.rotateSelected(90),
      'flip-h': () => editor.flipSelected('h'),
      'flip-v': () => editor.flipSelected('v'),
      dup: () => editor.duplicateSelected(),
      del: () => editor.deleteSelected(),
      multi: () => {
        editor.multiSelect = !editor.multiSelect;
        Q.ui.toast(editor.multiSelect ? 'Tap pieces to add or remove them from the selection' : 'Selecting one piece at a time');
        updateSelBar();
      },
      more: () => openSheet('inspector'),
    };
    for (const b of $$('[data-sel]')) b.addEventListener('click', () => actions[b.dataset.sel]());

    initMoreMenu();
    narrow.addEventListener('change', () => {
      if (!narrow.matches) openSheet('');
      editor.fit();
    });
  }

  function initMoreMenu() {
    const menu = $('#more-menu');
    const moreBtn = $('#btn-more');
    const items = $$('[data-proxy]', menu);
    const open = (index = 0) => {
      menu.hidden = false;
      moreBtn.setAttribute('aria-expanded', 'true');
      items[index].focus();
    };
    const close = (restoreFocus = false) => {
      menu.hidden = true;
      moreBtn.setAttribute('aria-expanded', 'false');
      if (restoreFocus) moreBtn.focus();
    };
    moreBtn.addEventListener('click', () => menu.hidden ? open() : close(true));
    moreBtn.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      open(e.key === 'ArrowUp' ? items.length - 1 : 0);
    });
    // The menu owns its keystrokes. In particular arrows, Delete and Escape
    // must never reach the quilt shortcuts while choosing a command.
    menu.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Tab') return close(true);
      const i = items.indexOf(e.target);
      const last = items.length - 1;
      let next;
      if (e.key === 'Escape') close(true);
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = last;
      else if (e.key === 'ArrowDown') next = i === last ? 0 : i + 1;
      else if (e.key === 'ArrowUp') next = i === 0 ? last : i - 1;
      else return;
      e.preventDefault();
      if (next !== undefined) items[next].focus();
    });
    for (const b of items) {
      b.tabIndex = -1;
      b.addEventListener('click', () => {
        close(true);
        $('#' + b.dataset.proxy).click();
      });
    }
    document.addEventListener('pointerdown', (e) => {
      if (!menu.hidden && !e.target.closest('#more-menu, #btn-more')) close();
    });
    narrow.addEventListener('change', () => {
      if (!menu.hidden) {
        close();
        $('#stage .quilt-canvas').focus({ preventScroll: true });
      }
    });
  }

  // ---------------------------------------------------------------- export dialog
  function initExport() {
    const d = $('#export-dialog');
    let format = 'png';
    const update = () => {
      for (const b of $$('#export-format [data-format]')) b.classList.toggle('active', b.dataset.format === format);
      $('#export-page-field').hidden = format !== 'pdf';
      $('#export-caption-field').hidden = format !== 'pdf';
      const q = S().quilt;
      const want = +$('#export-dpi').value;
      const dpi = Math.min(want, Q.exporter.maxDpi(q));
      const px = `${Math.round(q.width * dpi)} × ${Math.round(q.height * dpi)} px`;
      $('#export-size').textContent =
        (format === 'pdf' ? `Quilt image ${px}, fitted to one page.` : `Image size ${px}.`) +
        (dpi < want ? ` (Reduced from ${want} px/in — this quilt is large.)` : '');
    };
    for (const b of $$('#export-format [data-format]')) {
      b.addEventListener('click', () => {
        format = b.dataset.format;
        update();
      });
    }
    $('#export-dpi').addEventListener('change', update);
    $('#export-go').addEventListener('click', async () => {
      const btn = $('#export-go');
      btn.disabled = true;
      btn.classList.add('busy');
      const opts = {
        format,
        dpi: +$('#export-dpi').value,
        seams: $('#export-seams').checked,
        pageSize: $('#export-page').value,
        caption: $('#export-caption').checked,
      };
      try {
        if (format === 'pdf') await Q.exporter.exportPdf(opts);
        else await Q.exporter.exportImage(opts);
        d.close();
        Q.ui.toast('Export ready');
      } catch (err) {
        console.error(err);
        Q.ui.toast('Export failed: ' + err.message);
      } finally {
        btn.disabled = false;
        btn.classList.remove('busy');
      }
    });
    $('#btn-export').addEventListener('click', () => {
      update();
      d.showModal();
    });
  }

  // ---------------------------------------------------------------- undo and redo
  // A step that would change a locked layout is refused by the store; the buttons stay enabled and the toast says why.
  function undoStep() {
    if (store.undo().reason === 'locked') Q.ui.toast('The layout is locked — unlock it to undo a layout change');
  }

  function redoStep() {
    if (store.redo().reason === 'locked') Q.ui.toast('The layout is locked — unlock it to redo a layout change');
  }

  // ---------------------------------------------------------------- toolbar & files
  function initToolbar() {
    let fileGeneration = 0;
    store.subscribe((reason) => {
      if (reason === 'load') {
        projectGeneration++;
        fileGeneration++;
        // A file can finish opening underneath a tool or its confirmation.
        // Dismiss the old project's dialogs before accepting another action.
        for (const dialog of $$('dialog[open]').reverse()) dialog.close('no');
      }
    });
    $('#btn-undo').addEventListener('click', undoStep);
    $('#btn-redo').addEventListener('click', redoStep);
    $('#btn-new').addEventListener('click', async () => {
      // A saved quilt that could not be read left the default libraries in memory, so a new quilt replaces its own too.
      const question =
        store.saveStatus().reason === 'unread'
          ? "Your saved quilt couldn't be read. Starting a new quilt saves over it, with its shapes and fabrics. To try reading it again, reload the page instead."
          : 'Start a new quilt? The current design will be cleared (your shape and fabric libraries are kept). Save a file first if you want to keep it.';
      const ok = await Q.ui.confirm(question, 'Start new');
      if (ok) store.newProject(true);
    });
    $('#btn-save').addEventListener('click', () => {
      const blob = new Blob([store.exportProjectFile()], { type: 'application/json' });
      Q.exporter.download(blob, `${Q.exporter.safeFilename(S().name)}.quilt`);
      Q.ui.toast('Quilt file saved to your downloads');
    });
    $('#btn-open').addEventListener('click', () => $('#open-input').click());
    $('#open-input').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      const request = ++fileGeneration;
      // Opening a file lifts the store's hold on writes, so it saves over a saved quilt that could not be read.
      if (store.saveStatus().reason === 'unread') {
        const ok = await Q.ui.confirm(
          "Your saved quilt couldn't be read. Opening a file saves over it, with its shapes and fabrics. To try reading it again, reload the page instead.",
          'Open file'
        );
        if (!ok || request !== fileGeneration) return;
      }
      try {
        const text = await file.text();
        if (request !== fileGeneration) return;
        store.importProjectFile(text);
        const repaired = Q.ui.repairNotice(store.lastRepairs());
        if (repaired) noticeAfterOpen(repaired);
        else Q.ui.toast(`Opened “${S().name}”`);
      } catch (err) {
        if (request !== fileGeneration) return;
        Q.ui.toast(err.message || 'Could not open that file');
      }
    });
    $('#btn-print').addEventListener('click', async () => {
      if (!S().pieces.length) return Q.ui.toast('Add some pieces first');
      try {
        await Q.exporter.print({ dpi: 150, seams: S().quilt.seams });
      } catch (err) {
        Q.ui.toast('Print failed: ' + err.message);
      }
    });
    $('#btn-help').addEventListener('click', () => {
      const tips = $('#help-dialog');
      tips.showModal();
      // A closed dialog keeps its scroll, and the cutting guide's button leaves Tips scrolled to the quilting words.
      tips.querySelector('.modal-body').scrollTop = 0;
    });
    $('#btn-lock').addEventListener('click', toggleLock);
    $('#locked-pill').addEventListener('click', toggleLock);
    $('#btn-value').addEventListener('click', toggleValueView);
    $('#value-pill').addEventListener('click', toggleValueView);
    editor.onValueViewChange = followValueView;

    const name = $('#project-name');
    name.addEventListener('change', () => {
      store.rename(name.value);
    });
    name.addEventListener('keydown', (e) => e.key === 'Enter' && name.blur());

    $('#btn-zoom-in').addEventListener('click', editor.zoomIn);
    $('#btn-zoom-out').addEventListener('click', editor.zoomOut);
    $('#btn-fit').addEventListener('click', fitBelowNotes);
    $('#zoom-readout').addEventListener('click', fitBelowNotes);
    $('#btn-grid').addEventListener('click', () => {
      store.setViewSettings({ showGrid: !S().quilt.showGrid });
    });
    $('#btn-snap').addEventListener('click', () => {
      const q = S().quilt;
      const on = !(q.snapGrid || q.snapPieces);
      store.setViewSettings({ snapGrid: on, snapPieces: on });
      Q.ui.toast(on ? 'Snapping on' : 'Snapping off');
    });
    editor.onViewChange = (v) => {
      $('#zoom-readout').textContent = Math.round((v.scale / 96) * 100) + '%';
    };

    for (const b of $$('[data-side-tab]')) b.addEventListener('click', () => setSideTab(b.dataset.sideTab));
    const tablist = $('.segmented.tabs[role="tablist"]');
    tablist.addEventListener('keydown', (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const tabs = $$('[role="tab"]', tablist);
      const cur = tabs.indexOf(document.activeElement);
      if (cur < 0) return;
      let next = -1;
      if (e.key === 'ArrowRight') next = (cur + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') next = (cur - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = tabs.length - 1;
      if (next < 0) return;
      e.preventDefault();
      e.stopPropagation();
      setSideTab(tabs[next].dataset.sideTab);
      tabs[next].focus();
    });
    $('#btn-new-shape').addEventListener('click', () => Q.builder.open());
    $('#btn-upload-fabric').addEventListener('click', () => $('#fabric-input').click());
    $('#fabric-input').addEventListener('change', (e) => {
      addFabricFiles(e.target.files);
      e.target.value = '';
    });
    $('#btn-add-solid').addEventListener('click', () => openFabricDialog(null));

    const pane = $('[data-side-pane="fabrics"]');
    pane.addEventListener('dragover', (e) => {
      if (e.dataTransfer.types.includes('Files')) {
        e.preventDefault();
        pane.classList.add('drop-target');
      }
    });
    pane.addEventListener('dragleave', () => pane.classList.remove('drop-target'));
    pane.addEventListener('drop', (e) => {
      pane.classList.remove('drop-target');
      if (e.dataTransfer.files.length) {
        e.preventDefault();
        addFabricFiles(e.dataTransfer.files);
      }
    });

    for (const d of $$('dialog')) {
      d.addEventListener('click', (e) => {
        if (e.target.closest('[data-close]') || e.target === d) d.close();
      });
    }
  }

  function toggleLock() {
    const locked = !S().locked;
    store.setLocked(locked);
    Q.ui.toast(locked ? 'Layout locked — pieces stay put, but you can still choose fabrics' : 'Layout unlocked');
  }

  function renderLock() {
    const locked = !!S().locked;
    const btn = $('#btn-lock');
    btn.classList.toggle('on', locked);
    btn.setAttribute('aria-pressed', locked);
    // The tooltip says what a click does, but the name stays 'Lock the layout (L)': a toggle keeps one name and
    // aria-pressed says the state.
    btn.dataset.tip = locked ? 'Unlock the layout (L)' : "Lock the layout so pieces can't be moved (L)";
    $('use', btn).setAttribute('href', locked ? '#i-lock' : '#i-unlock');
    Q.ui.showPill($('#locked-pill'), locked);
    document.body.classList.toggle('locked', locked);
  }

  // The black-and-white view's state is the editor's; the controls follow it, whichever way it was turned.
  function toggleValueView() {
    editor.setValueView(!editor.valueView());
  }

  let valueViewExplained = false; // the first turn on since the page loaded says what to look for
  function followValueView(on) {
    const btn = $('#btn-value');
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-pressed', on);
    Q.ui.showPill($('#value-pill'), on);
    // The swatches of the side panel and the fabric library turn grey by CSS.
    document.body.classList.toggle('value-view', on);
    if (on && !valueViewExplained) {
      valueViewExplained = true;
      Q.ui.toast('Black & white: if the pattern fades, the fabrics are too close in value');
    }
  }

  // ---------------------------------------------------------------- keyboard
  function initKeyboard() {
    window.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.altKey || editor.isTyping(e) || document.querySelector('dialog[open]')) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      const q = S().quilt;
      let handled = true;
      if (mod && k === 'z' && !e.shiftKey) undoStep();
      else if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) redoStep();
      else if (mod && k === 'd') editor.duplicateSelected();
      else if (mod && k === 'c') editor.copySelected();
      else if (mod && k === 'x') editor.cutSelected();
      else if (mod && k === 'v') editor.paste();
      else if (mod && k === 'a') editor.selectAll();
      else if (mod && k === 's') $('#btn-save').click();
      else if (mod && k === 'p') $('#btn-print').click();
      else if (mod) handled = false;
      else if (k === 'delete' || k === 'backspace') editor.deleteSelected();
      // Held down, Escape repeats: the repeat must not clear the selection the first press kept by ending a drag.
      else if (k === 'escape') { if (!editor.cancelDrag() && !e.repeat) editor.clearSelection(); }
      else if (k === 'l') toggleLock();
      // Held down, B would flicker the view on and off; and the view never changes under a drag.
      else if (k === 'b') { if (!e.repeat && !editor.isDragging()) toggleValueView(); }
      else if (k === 'r') editor.rotateSelected(e.shiftKey ? -90 : 90);
      else if (k === 'h') editor.flipSelected('h');
      else if (k === 'v') editor.flipSelected('v');
      else if (k === '+' || k === '=') editor.zoomIn();
      else if (k === '-' || k === '_') editor.zoomOut();
      else if (k === '0') fitBelowNotes();
      else if (k.startsWith('arrow')) {
        const step = e.shiftKey ? 1 : q.snapStep || 0.25;
        const d = { arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, -step], arrowdown: [0, step] }[k];
        editor.nudge(...d);
      } else handled = false;
      if (handled) e.preventDefault();
    });
  }

  // ---------------------------------------------------------------- boot
  function refresh(reason) {
    // The storage banner and the cutting guide handle these notices directly.
    if (reason === 'save-status' || reason === 'cut-progress') return;
    if (reason === 'load' || reason === 'history' || reason === 'shapes') renderShapeLibrary();
    if (reason !== 'selection') {
      $('#project-name').value = S().name;
      const q = S().quilt;
      $('#btn-grid').classList.toggle('on', q.showGrid);
      $('#btn-snap').classList.toggle('on', q.snapGrid || q.snapPieces);
    }
    renderLock();
    renderFabricLibrary();
    Q.inspector.render();
    $('#btn-undo').disabled = !store.canUndo();
    $('#btn-redo').disabled = !store.canRedo();
    $('#empty-hint').classList.toggle('hidden', S().pieces.length > 0);
    $('#btn-sample').disabled = S().pieces.length > 0;
    updateSelBar();
  }

  // Show in the cutting guide: select the pieces that are still on the canvas and bring them into view.
  function selectFromGuide(ids) {
    const want = new Set(ids), shapes = new Set(S().shapes.map((sh) => sh.id));
    const found = S().pieces.filter((p) => want.has(p.id) && shapes.has(p.shapeId)).map((p) => p.id);
    openSheet('');
    editor.setSelection(found);
    editor.frameSelection();
  }

  // After a border, sashing, resize, Repeat or a Change: show the whole quilt. The new pieces are not selected, so the
  // side panel keeps what it showed: the quilt and its tools, or after Repeat the first placed block. opener: the control
  // that opened the dialog, which has gone with the panel's rebuild (Repeat's, in the Block section; a Change button).
  function afterQuiltChange(change, opener) {
    openSheet('');
    editor.fit();
    if (narrow.matches) $('#stage .quilt-canvas').focus({ preventScroll: true });
    else Q.inspector.refocusNoteSection(opener);
  }

  // The gap kept between the stage's notes (save banner, pills, notice) and the quilt fitted under them.
  const NOTES_GAP = 8;

  // Screen pixels from the stage's top to the bottom of the notes, and the gap; none while the notes show nothing.
  function notesClearance() {
    const notes = $('.stage-notes').getBoundingClientRect();
    if (!notes.height) return 0;
    return notes.bottom - $('#stage').getBoundingClientRect().top + NOTES_GAP;
  }

  // Shows the whole quilt below what the notes show, so no notice, pill or banner covers it: the Fit button, the zoom
  // readout and the 0 key, a laid sample under the notice that gives the next step, and an opened quilt under the notice
  // about the open.
  function fitBelowNotes() {
    editor.fit({ top: notesClearance() });
  }

  function afterSampleLaid() {
    openSheet('');
    fitBelowNotes();
  }

  // What a quilter does next to make a sample quilt their own, as the notice offers it: the Fabrics tab (the Fabrics
  // sheet on a phone), as a click on it does, and the cutting guide, as a click on its button does.
  const sampleNextSteps = [
    { label: 'Fabrics', run: () => setSideTab('fabrics') },
    { label: 'Cutting guide', run: () => $('#btn-cutting').click() },
  ];


  async function boot() {
    // Until IndexedDB returns, the empty startup state has no known revision.
    // Keep the editor subscribed for its first fit, but defer user input.
    document.body.inert = true;
    Q.ui.initTooltips();
    initShapeLibrary();
    initFabricLibrary();
    editor.init($('#stage'));
    Q.builder.init();
    Q.patternImport.init();
    initFabricDialog();
    initExport();
    Q.cuttingGuide.init({ select: selectFromGuide, swatchStyle: Q.ui.swatchStyle });
    Q.printArea.init(() => {
      if (!Q.cuttingGuide.preparePrint()) Q.exporter.preparePicture();
    });
    Q.quiltTools.init({ select: selectFromGuide, afterChange: afterQuiltChange });
    Q.layoutDialog.init({ afterChange: afterQuiltChange });
    Q.samplePicker.init({ afterLaid: afterSampleLaid, nextSteps: sampleNextSteps });
    Q.blockPicker.init({ arrange: Q.arrangeBlocks.open, afterPlace: () => openSheet('') });
    Q.blockStudio.init();
    initMobile();
    store.subscribe(refresh);
    Q.inspector.init({ release, toggleLock, setSideTab, renderFabricLibrary });
    Q.ui.initNotice();
    Q.swStatus.init();
    await store.load();
    // Browsers can freeze a hidden app before a debounced write fires.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void store.flushPending();
    });
    window.addEventListener('pagehide', () => { void store.flushPending(); });
    initToolbar();
    initKeyboard();
    document.body.inert = false;
    Q.storageStatus.init({ save: () => $('#btn-save').click(), container: $('.stage-notes') });
    const started = [Q.ui.repairNotice(store.lastRepairs()), Q.ui.shapesAddedNotice(store.lastShapesAdded())].filter(Boolean).join('. ');
    if (started) noticeAfterOpen(started);
    refresh('load');
  }

  boot();
})((globalThis.Q = globalThis.Q || {}));
