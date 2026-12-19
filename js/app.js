/* UI wiring: libraries, inspector, toolbar, dialogs and keyboard shortcuts. */
(function (Q) {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const { store, editor } = Q;
  const { html, raw } = Q.markup;
  const S = () => store.state;
  const fmt = (v) => +(+v).toFixed(2);
  const icon = (name) => html`<svg><use href="#i-${name}"/></svg>`;
  // The deploy writes the release into the page; a copy opened from disk, or an older cached page, counts as "dev".
  const releaseTag = $('meta[name="release"]');
  const release = releaseTag ? releaseTag.content : 'dev';

  // ---------------------------------------------------------------- small UI helpers
  let toastTimer;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  }

  // A notice stays at the top of the canvas until the quilter dismisses it or presses one of its actions, another
  // notice replaces it, or another quilt opens. One shown with untilEdit also closes at the first edit of the pieces,
  // shapes or fabrics, which the store counts, and at any undo or redo; a rename, the grid, snapping, the lock, the
  // selection and the guide's settings leave it showing.
  let editsAtNotice = null; // the store's count of piece and library edits when an untilEdit notice showed, or null
  const focusCanvas = () => $('#stage .quilt-canvas').focus({ preventScroll: true });

  // A pill hides itself when pressed; a focus on it goes to the canvas, as a closing notice's does.
  function showPill(pill, shown) {
    if (!shown && document.activeElement === pill) focusCanvas();
    pill.hidden = !shown;
  }

  function notice(text, actions = [], { untilEdit = false } = {}) {
    const box = $('#notice');
    removeNoticeActions();
    $('#notice-text').textContent = text;
    const close = $('#notice-close');
    for (const action of actions) close.before(noticeAction(action));
    editsAtNotice = untilEdit ? store.pieceOrLibraryEdits() : null;
    box.classList.remove('empty');
  }

  // The canvas takes the focus before the action runs, so a dialog the action opens gives it back to the canvas.
  function noticeAction({ label, run }) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn sm';
    b.textContent = label;
    b.addEventListener('click', () => {
      dismissNotice();
      run();
    });
    return b;
  }

  function dismissNotice() {
    focusCanvas();
    closeNotice();
  }

  // A notice can close or be replaced under the focus (an undo pressed on one of its buttons, another quilt opening):
  // a focus on a button that goes, or that the empty notice hides, moves to the canvas, not to the page.
  function removeNoticeActions() {
    const actions = $$('#notice .btn');
    if (actions.includes(document.activeElement)) focusCanvas();
    for (const b of actions) b.remove();
  }

  function closeNotice() {
    if (document.activeElement === $('#notice-close')) focusCanvas();
    removeNoticeActions();
    $('#notice').classList.add('empty');
    $('#notice-text').textContent = '';
    editsAtNotice = null;
  }

  function initNotice() {
    $('#notice-close').addEventListener('click', dismissNotice);
    store.subscribe((reason) => {
      const edited = editsAtNotice !== null && (reason === 'history' || store.pieceOrLibraryEdits() !== editsAtNotice);
      if (reason === 'load' || edited) closeNotice();
    });
  }

  // What an open repaired, as the notice says it, or '' when it repaired nothing. A count said block by block lists
  // one entry a block name under its key plus 'Named' (Q.layoutChecks), the name null when it has none to show; a count
  // without its list is said whole.
  function repairNotice(repairs) {
    const amount = (n, one, many) => `${n} ${n === 1 ? one : many}`;
    const count = (n, one, many) => n && amount(n, one, many);
    const byBlock = (key, say, whole) => (repairs[key + 'Named'] ? repairs[key + 'Named'].map(say) : [whole]);
    const gridRemoved = ({ name, grids, blocks }) => {
      const what = `${name || 'Block'} ${grids === 1 ? 'grid' : 'grids'} removed`;
      return `${grids === 1 ? '' : `${grids} `}${what}${blocks ? ` (${amount(blocks, 'block', 'blocks')})` : ''}`;
    };
    const parts = [
      count(repairs.shapesRebuilt, 'shape rebuilt', 'shapes rebuilt'),
      count(repairs.shapesRemoved, 'shape removed', 'shapes removed'),
      count(repairs.picturesLost, 'picture missing (now grey)', 'pictures missing (now grey)'),
      count(repairs.fabricsRemoved, 'fabric removed', 'fabrics removed'),
      count(repairs.sidesReduced, 'quilt side reduced to 1,000″', 'quilt sides reduced to 1,000″'),
      count(repairs.piecesPutBack, 'piece put back', 'pieces put back'),
      count(repairs.blockPiecesUnlinked, 'piece unlinked from its block', 'pieces unlinked from their blocks'),
      ...byBlock('blockPiecesRemoved', ({ name, pieces }) => `${amount(pieces, 'piece', 'pieces')} removed from ${name || 'a block'}`,
        count(repairs.blockPiecesRemoved, 'piece removed from a block', 'pieces removed from blocks')),
      count(repairs.bordersRemoved, 'border removed', 'borders removed'),
      ...byBlock('blockGridsRemoved', gridRemoved, count(repairs.blockGridsRemoved, 'block grid removed', 'block grids removed')),
      count(repairs.blocksRemoved, 'block removed', 'blocks removed'),
      count(repairs.blocksFreed, 'linked block is now ordinary pieces', 'linked blocks are now ordinary pieces'),
    ].filter(Boolean);
    return parts.length ? `Opened with repairs: ${parts.join(', ')}` : '';
  }

  // The starting shapes an open added to the library, as the notice says it, or '' when it added none.
  const shapesAddedNotice = (count) => (count ? `${count} new ${count === 1 ? 'shape' : 'shapes'} added to your library` : '');

  // A notice about what opening a quilt did. The open fits the quilt to the whole stage; this fits it again below the
  // notice.
  function noticeAfterOpen(text) {
    notice(text);
    fitBelowNotes();
  }

  let confirmSeq = 0;
  function confirmDialog(message, okLabel = 'OK', danger = false) {
    return new Promise((resolve) => {
      const msgId = `confirm-msg-${++confirmSeq}`;
      const label = String(okLabel ?? '').trim();
      const d = document.createElement('dialog');
      d.className = 'modal modal-sm';
      d.setAttribute('aria-label', label && label !== 'OK' ? label : 'Confirm');
      d.setAttribute('aria-describedby', msgId);
      d.innerHTML = html`<div class="modal-body"><p class="confirm-text" id="${msgId}">${message}</p></div>
        <footer class="modal-foot"><span class="spacer"></span><button class="btn" value="no">Cancel</button>
        <button class="btn ${danger ? 'danger' : 'primary'}" value="yes">${okLabel}</button></footer>`;
      document.body.append(d);
      d.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (b) d.close(b.value);
      });
      d.addEventListener('close', () => {
        resolve(d.returnValue === 'yes');
        d.remove();
      });
      d.showModal();
      d.querySelector('[value=yes]').focus();
    });
  }

  Q.ui = { toast, notice, closeNotice, confirm: confirmDialog };

  // Tooltips from data-tip: on mouse hover, and on keyboard focus. A control's name comes from its aria-label or its own text, never from the tooltip.
  function initTooltips() {
    const tip = document.createElement('div');
    tip.className = 'tooltip';
    tip.setAttribute('role', 'tooltip');
    document.body.append(tip);
    let timer;
    let anchor = null; // the control the tooltip is shown for, or about to be
    const show = (t) => {
      if (!t.isConnected) return hide();
      tip.textContent = t.dataset.tip;
      const r = t.getBoundingClientRect();
      tip.classList.add('show');
      const tw = tip.offsetWidth;
      const above = r.top > window.innerHeight - 80;
      tip.style.left = Math.max(8, Math.min(window.innerWidth - tw - 8, r.left + r.width / 2 - tw / 2)) + 'px';
      tip.style.top = (above ? r.top - tip.offsetHeight - 8 : r.bottom + 8) + 'px';
    };
    const hide = () => {
      clearTimeout(timer);
      anchor = null;
      tip.classList.remove('show');
    };
    document.addEventListener('pointerover', (e) => {
      if (e.pointerType !== 'mouse') return; // no hover tooltips for touch
      const t = e.target.closest('[data-tip]');
      if (!t) return hide();
      clearTimeout(timer);
      anchor = t;
      timer = setTimeout(() => show(t), 350);
    });
    document.addEventListener('focusin', (e) => {
      const t = e.target.closest('[data-tip]');
      if (!t || !t.matches(':focus-visible')) return;
      clearTimeout(timer);
      anchor = t;
      show(t);
    });
    document.addEventListener('focusout', hide);
    document.addEventListener('pointerdown', hide);
    // Escape must still reach the app's own handlers (clear the selection, close a sheet), so it is not stopped here.
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') hide();
    });
    // A re-render can remove the control under the tooltip without any pointer or focus event.
    new MutationObserver(() => {
      if (anchor && !anchor.isConnected) hide();
    }).observe(document.body, { childList: true, subtree: true });
  }

  // ---------------------------------------------------------------- shape and fabric libraries
  // Where the focus is in a library: the place of the row or tile that holds it (-1 when the focus is elsewhere), and
  // whether it shows as keyboard focus, which shows the row's buttons too.
  function libraryFocus(lib) {
    const index = [...lib.children].findIndex((item) => item.contains(document.activeElement));
    return { index, isVisible: index >= 0 && document.activeElement.matches(':focus-visible') };
  }

  // A library redrawn under the focus gives it back by place: to the row or tile now at that index, else the last one
  // (a Remove of the last), else the library's own add button when it is empty. It shows as keyboard focus only if it
  // did, so a row clicked with the mouse does not keep its buttons showing.
  function refocusLibrary(lib, { index, isVisible }, addButton) {
    if (index < 0) return;
    const items = lib.children;
    (items[Math.min(index, items.length - 1)] || addButton).focus({ preventScroll: true, focusVisible: isVisible });
  }

  // The focus is nowhere a quilter can use: on the page itself, or still on a control of a dialog that has closed (the
  // browser moves it off only at the next redraw).
  function isFocusLost() {
    const focused = document.activeElement;
    return !focused || focused === document.body || !!focused.closest('dialog:not([open])');
  }

  // A dialog opened from a library row's or tile's button cannot give the focus back to it on closing: the button shows
  // only while its row has the focus or the pointer. Taken before the dialog opens, this gives a focus that closing left
  // nowhere back to the library by place.
  function libraryFocusKeeper(lib, addButton) {
    const focus = libraryFocus(lib);
    return () => {
      if (isFocusLost()) refocusLibrary(lib, focus, addButton);
    };
  }

  const shapeLibraryFocusKeeper = () => libraryFocusKeeper($('#shape-library'), $('#btn-new-shape'));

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
    const focus = libraryFocus(lib);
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
    refocusLibrary(lib, focus, $('#btn-new-shape'));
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
    if ((await confirmDialog(msg, 'Remove', true)) && Q.quiltEdits.applyChange(Q.quiltEdits.removeShape(S(), shape.id)).applied) {
      toast('Shape removed — Ctrl+Z to undo');
    }
    giveFocusBack();
  }

  // ---------------------------------------------------------------- fabric library
  function swatchStyle(f) {
    if (f.kind === 'color') return `background:${f.color}`;
    const a = store.fabricAsset(f);
    // Show the swatch at roughly real scale: a 64px tile ≈ 3 inches of fabric.
    const px = Math.max(12, Math.min(160, (f.widthIn || 6) * (64 / 3)));
    return `background-image:url(${a.url});background-size:${px}px auto`;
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
      if (!editor.applyFabric(f.id)) toast('Select one or more pieces first, then click a fabric');
    });
    lib.addEventListener('keydown', (e) => {
      if (!(e.target instanceof Element)) return;
      const item = e.target.closest('.fabric-item');
      if (item && e.target === item && e.key === 'Enter') {
        const f = fabricOfItem(item);
        if (f) editor.applyFabric(f.id) || toast('Select one or more pieces first');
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
    if (typedFieldChanging) {
      fabricsStale = true;
      return;
    }
    fabricsStale = false;
    const lib = $('#fabric-library');
    const selFabrics = new Set(editor.selectedPieces().map((p) => p.fabricId));
    const focus = libraryFocus(lib);
    lib.innerHTML = '';
    for (const f of S().fabrics) {
      const item = document.createElement('div');
      item.className = 'fabric-item' + (selFabrics.has(f.id) ? ' active' : '');
      item.setAttribute('data-fabric-id', f.id);
      item.draggable = true;
      item.tabIndex = 0;
      item.title = f.name;
      item.innerHTML = html`<div class="swatch" style="${swatchStyle(f)}"></div><span>${f.name}</span>${f.directional && html`<small class="fabric-dir">directional</small>`}<button class="icon-btn xs edit" data-tip="Edit fabric" aria-label="Edit fabric">${icon('pencil')}</button>`;
      lib.append(item);
    }
    refocusLibrary(lib, focus, $('#btn-add-solid'));
  }

  function loadImageFile(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const max = 1600;
        const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * s));
        c.height = Math.max(1, Math.round(img.naturalHeight * s));
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        resolve({ dataUrl: c.toDataURL('image/jpeg', 0.88), imgW: c.width, imgH: c.height });
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error(`Couldn't read ${file.name}`));
      };
      img.src = url;
    });
  }

  async function addFabricFiles(files) {
    const images = [...files].filter((f) => f.type.startsWith('image/'));
    if (!images.length) return;
    let added = 0;
    for (const file of images) {
      try {
        const data = await loadImageFile(file);
        const name = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Fabric';
        const f = store.addFabric({ name, kind: 'image', widthIn: 8, ...data });
        added++;
        if (editor.selection.size && images.length === 1) editor.applyFabric(f.id);
      } catch (err) {
        toast(err.message);
      }
    }
    if (added) toast(`${added} fabric${added > 1 ? 's' : ''} added — click ✎ to set the print scale`);
  }

  // ---------------------------------------------------------------- fabric dialog
  let fabricEditing = null;
  let fabricPicker = null;
  let giveFabricFocusBack = () => {};
  function openFabricDialog(f) {
    fabricEditing = f || null;
    giveFabricFocusBack = libraryFocusKeeper($('#fabric-library'), $('#btn-add-solid'));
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
      if (await confirmDialog(msg, 'Delete', true)) Q.quiltEdits.applyChange(Q.quiltEdits.removeFabric(S(), f.id));
      giveFabricFocusBack();
    });
  }

  // ---------------------------------------------------------------- inspector
  function field(label, inner, cls = '') {
    return html`<label class="field ${cls}"><span>${label}</span>${inner}</label>`;
  }
  function num(id, value, attrs = {}) {
    return html`<div class="input-unit"><input type="number" id="${id}" value="${value}"${attrs.min != null && html` min="${attrs.min}"`}${attrs.max != null && html` max="${attrs.max}"`}${attrs.step != null && html` step="${attrs.step}"`}><em>in</em></div>`;
  }

  // A typed number or name applies on its box's change, which the browser sends while the focus is already leaving the
  // box for the next press or Tab. A rebuild inside that change would take away the control being pressed or tabbed to,
  // so the side panel and the fabric list wait for catchUp instead.
  let inspectorStale = false;
  let fabricsStale = false;
  let typedFieldChanging = false; // a side-panel number box's or the quilt name's change is being dispatched
  let pressing = false; // from pointerdown or mousedown to pointerup, pointercancel or mouseup
  function catchUp() {
    if (typedFieldChanging || pressing) return;
    if (fabricsStale) renderFabricLibrary();
    // The panel waits while the focus is in it: the Tab after a typed number lands on the next control there.
    if (inspectorStale && !$('#inspector').contains(document.activeElement)) renderInspector();
  }

  function initCatchUp() {
    const typedField = (el) => el.matches('#inspector input[type=number], #project-name');
    document.addEventListener('change', (e) => {
      if (typedField(e.target)) typedFieldChanging = true;
    }, true);
    document.addEventListener('change', () => {
      if (!typedFieldChanging) return;
      typedFieldChanging = false;
      setTimeout(catchUp);
    });
    // A touch sends its mousedown, and so the box's change, after its pointerup: the mouse events bound a press too.
    const pressEnded = () => {
      pressing = false;
      setTimeout(catchUp);
    };
    const pressStarted = () => {
      pressing = true;
    };
    for (const type of ['pointerdown', 'mousedown']) window.addEventListener(type, pressStarted, true);
    for (const type of ['pointerup', 'pointercancel', 'mouseup']) window.addEventListener(type, pressEnded, true);
    window.addEventListener('blur', pressEnded); // a release outside the window never arrives
    $('#inspector').addEventListener('focusout', () => setTimeout(catchUp));
  }

  function renderInspector() {
    const box = $('#inspector');
    if (typedFieldChanging || (box.contains(document.activeElement) && document.activeElement.matches('input[type=number]'))) {
      // Don't rebuild under the user's cursor while they're typing, nor under the press or Tab that applied it.
      inspectorStale = true;
      return;
    }
    inspectorStale = false;
    // A slider's arrow key applies at once and rebuilds the panel; the slider must keep the keyboard for the next one.
    const focused = document.activeElement;
    const sliderId = box.contains(focused) && focused.matches('input[type=range]') ? focused.id : '';
    const sel = editor.selectedPieces();
    box.innerHTML = sel.length ? selectionHtml(sel) : quiltHtml();
    for (const b of $$('[data-unlock]', box)) b.addEventListener('click', toggleLock);
    bindChangeButtons(box);
    (sel.length ? bindSelection : bindQuilt)(sel);
    const slider = sliderId && document.getElementById(sliderId);
    if (slider) slider.focus({ preventScroll: true });
    refocusNoteSection(focused);
  }

  function quiltHtml() {
    const q = S().quilt;
    const usageRows = [...Q.cuttingPage.neededTextByFabric(S())]
      .map(([id, buy]) => {
        const f = id && store.fabricById(id);
        const sw = f ? html`<i class="mini-swatch" style="${swatchStyle(f)}"></i>` : html`<i class="mini-swatch empty"></i>`;
        return html`<li>${sw}<span>${f ? f.name : 'No fabric yet'}</span><b>${buy}</b></li>`;
      });
    // The amounts are multiplied by the copies, a setting that lives only in the cutting guide.
    const copies = Q.cutPlan.settings(q).copies;
    const usageNote = (copies > 1 ? `for ${copies} copies; ` : '') + 'estimates; see the cutting guide';
    const snapOpts = [[1, '1″'], [0.5, '½″'], [0.25, '¼″'], [0.125, '⅛″']]
      .map(([v, l]) => html`<option value="${v}"${q.snapStep === v && raw(' selected')}>${l}</option>`);
    const side = Q.quiltEdits.canvasSide, sideAttrs = { min: side.min, max: side.max, step: 0.5 };
    // The heading takes the focus when a Change dialog's Remove or Unlink takes away the button that opened it.
    return html`
      <div class="insp-head"><h3 tabindex="-1">Quilt</h3><p>${S().pieces.length} piece${S().pieces.length === 1 ? '' : 's'}</p></div>
      ${S().locked ? lockedNote() : ''}
      <section class="insp-section">
        <h4>Finished size</h4>
        <div class="row gap">${field('Width', num('q-w', fmt(q.width), sideAttrs))}${field('Height', num('q-h', fmt(q.height), sideAttrs))}</div>
        <div class="presets">
          ${[['Baby', 36, 52], ['Throw', 50, 65], ['Twin', 70, 90], ['Queen', 90, 108], ['Mini', 24, 24]]
            .map(([n, w, h]) => html`<button class="chip" data-size="${w}x${h}">${n}</button>`)}
        </div>
      </section>
      ${wholeQuiltHtml(Q.quiltTools.changeList(S()))}
      <section class="insp-section">
        <h4>Appearance</h4>
        <div class="row gap">
          ${field('Background', colourButton('q-bg', q.background))}
          ${field('Seam colour', colourButton('q-seam-color', q.seamColor))}
        </div>
        <label class="check"><input type="checkbox" id="q-seams"${q.seams && raw(' checked')}> Show seam lines</label>
      </section>
      <section class="insp-section">
        <h4>Grid &amp; snapping</h4>
        <div class="row gap">
          ${field('Grid size', num('q-grid', fmt(q.gridSize), { min: 0.25, step: 0.25 }))}
          ${field('Snap every', html`<select id="q-snap">${snapOpts}</select>`)}
        </div>
        <label class="check"><input type="checkbox" id="q-snap-grid"${q.snapGrid && raw(' checked')}> Snap to grid</label>
        <label class="check"><input type="checkbox" id="q-snap-pieces"${q.snapPieces && raw(' checked')}> Snap corners to other pieces</label>
      </section>
      ${usageRows.length ? html`<section class="insp-section"><h4>Fabric needed <small>(${usageNote})</small></h4><ul class="usage">${usageRows}</ul></section>` : ''}
      <section class="insp-section" hidden><h4>Storage</h4><p class="storage-line" id="storage-line"></p></section>
      <section class="insp-section"><p class="release-line">Version ${release}</p></section>`;
  }

  const colourButton = (id, c) =>
    html`<button type="button" class="colour-btn" id="${id}"><i style="background:${c}"></i><span>${c}</span></button>`;

  // The Quilt panel's Whole quilt section: the Change of each node the quilt holds (Q.quiltTools.changeList), then the
  // tools that add to the layout. Change also opens while the layout is locked, to change fabrics; the other tools hide
  // then, as Rotate does, and a locked quilt with nothing to change shows no section.
  function wholeQuiltHtml(changes) {
    const { locked } = S();
    if (locked && !changes.length) return '';
    const list = changes.length
      ? html`<ul class="change-list">${changes.map((change) => html`<li>${changeRowHtml(change, `q-${change.tool}-${change.node}`)}</li>`)}</ul>`
      : '';
    const tools = locked ? '' : html`
        <button class="btn block" id="q-border" data-tool="border">Add a border</button>
        <button class="btn block" id="q-sashing" data-tool="sashing">Add sashing</button>
        <button class="btn block" id="q-resize" data-tool="resize">Resize the quilt</button>`;
    return html`<section class="insp-section whole-quilt-section">
        <h4>Whole quilt</h4>
        ${list}${tools}
      </section>`;
  }

  // A node's Change as a row: what the node is, and the button that opens its dialog (design §9.3). The button is
  // described by the name, which alone tells two grids' Change blocks… apart, and carries the node its dialog opens on.
  // Its id stays the node's across the panel's rebuilds, so the focus can come back to it (refocusNoteSection).
  function changeRowHtml(change, id) {
    const { tool, node, name, label } = change;
    return html`<div class="change-row">
        <span class="change-name" id="${id}-name">${name}</span>
        <button class="btn sm" id="${id}" data-change="${tool}" data-node="${node}" aria-describedby="${id}-name">${label}</button>
      </div>`;
  }

  // Each Change button opens its node's dialog, while the layout is locked too.
  function bindChangeButtons(box) {
    for (const b of $$('[data-change]', box)) b.addEventListener('click', () => Q.quiltTools.open(b.dataset.change, { node: b.dataset.node }));
  }

  function bindQuilt() {
    Q.storageStatus.fillStorageLine($('#storage-line'));
    const q = () => S().quilt;
    const set = (changes) => {
      Object.assign(q(), changes);
      store.commit('quilt');
    };
    const onNum = (id, key, min) =>
      $('#' + id).addEventListener('change', (e) => {
        const v = +e.target.value;
        if (v >= min) set({ [key]: v });
        else e.target.value = q()[key];
      });
    // The canvas size is layout: it goes through the apply step, which refuses it while the layout is locked.
    // A size typed or picked is the whole quilt's, borders and all (canvasSize gives the centre what the borders leave).
    // canvasSize refuses a side outside the quilt's range, or one the borders leave no centre in, with the message the
    // quilter sees.
    const setCanvasSize = (size) => {
      const result = Q.quiltEdits.applyChange(Q.quiltEdits.canvasSize(S(), size));
      if (result.reason === 'locked') editor.layoutLocked();
      else if (!result.applied) toast(result.message);
      return result.applied;
    };
    // An emptied box reads as 0, which canvasSize refuses like any other side out of range.
    const onSize = (id, key) =>
      $('#' + id).addEventListener('change', (e) => {
        if (!setCanvasSize({ [key]: +e.target.value })) e.target.value = q()[key];
      });
    onSize('q-w', 'width');
    onSize('q-h', 'height');
    onNum('q-grid', 'gridSize', 0.25);
    $('#q-snap').addEventListener('change', (e) => set({ snapStep: +e.target.value }));
    const pickInto = (id, key, title) =>
      $('#' + id).addEventListener('click', async () => {
        const c = await Q.colourPicker.pick(q()[key], title);
        if (c) set({ [key]: c });
      });
    pickInto('q-bg', 'background', 'Background colour');
    pickInto('q-seam-color', 'seamColor', 'Seam colour');
    $('#q-seams').addEventListener('change', (e) => set({ seams: e.target.checked }));
    $('#q-snap-grid').addEventListener('change', (e) => set({ snapGrid: e.target.checked }));
    $('#q-snap-pieces').addEventListener('change', (e) => set({ snapPieces: e.target.checked }));
    for (const b of $$('[data-size]')) {
      b.addEventListener('click', () => {
        const [w, h] = b.dataset.size.split('x').map(Number);
        if (setCanvasSize({ width: w, height: h })) editor.fit();
      });
    }
    // The tools that add to the layout are absent while it is locked.
    for (const b of $$('[data-tool]', $('#inspector'))) b.addEventListener('click', () => Q.quiltTools.open(b.dataset.tool));
  }

  // The selection's Left, Top, Size (a percent) and Angle unrounded; NaN where a box shows "mixed" or has no box.
  function exactSelectionValues(sel = editor.selectedPieces(), bounds = editor.selectionBounds(sel)) {
    // Resizing there and back can leave a scale such as 0.9999999999999999, so pieces compare by the percent shown.
    const percents = new Set(sel.map((p) => Math.round(Q.geo.pieceScale(p) * 100)));
    return {
      left: bounds ? bounds.minX : NaN,
      top: bounds ? bounds.minY : NaN,
      scale: percents.size === 1 ? Q.geo.pieceScale(sel[0]) * 100 : NaN,
      angle: sel.length === 1 ? sel[0].rotation || 0 : NaN,
    };
  }

  // What the Size, Left, Top and Angle boxes show for the selection; '' where a box shows "mixed" or has no box. The
  // template fills the boxes from this, and an emptied box is put back from it, so the two cannot disagree.
  function shownSelectionValues(sel = editor.selectedPieces(), bounds = editor.selectionBounds(sel)) {
    const exact = exactSelectionValues(sel, bounds);
    const shown = (value, format) => (Number.isNaN(value) ? '' : format(value));
    return {
      left: shown(exact.left, fmt),
      top: shown(exact.top, fmt),
      scale: shown(exact.scale, Math.round),
      angle: shown(exact.angle, fmt),
    };
  }

  // The places after the point in a number as typed; an exponent form (1e2) counts none.
  const placesTyped = (text) => (/e/i.test(text) ? 0 : (text.split('.')[1] || '').length);
  // True when the typed text is the value, written to the places typed: 3.125 for an edge at 3.1249618.
  const readsAs = (text, value) => Number.isFinite(value) && +value.toFixed(Math.min(placesTyped(text), 20)) === +text;

  function selectionHtml(sel) {
    const single = sel.length === 1 ? sel[0] : null;
    const shape = single && store.shapeById(single.shapeId);
    // Null when no selected piece has a shape to draw; such a selection has no size or place to show.
    const b = editor.selectionBounds(sel);
    const fabricIds = new Set(sel.map((p) => p.fabricId || ''));
    const fabric = fabricIds.size === 1 && store.fabricById([...fabricIds][0]);
    const fill = (single || sel[0]).fill || {};
    const shown = shownSelectionValues(sel, b);
    const cut = Q.cuttingPage.cutLine(S(), sel);

    const fabricBlock = fabric
      ? html`<div class="current-fabric"><i class="swatch" style="${swatchStyle(fabric)}"></i>
          <div><strong>${fabric.name}</strong><span>${fabric.kind === 'color' ? fabric.color : 'Print'}${fabric.directional ? ' · directional' : ''}</span></div>
          <button class="icon-btn xs" id="s-same-fabric" data-tip="Select every piece in this fabric" aria-label="Select every piece in this fabric">${icon('select')}</button>
          <button class="icon-btn xs" id="s-clear-fabric" data-tip="Remove fabric" aria-label="Remove fabric">${icon('x')}</button></div>${fabric.kind === 'image' && html`
          <label class="slider"><span>Print scale</span><output>${Math.round((fill.zoom || 1) * 100)}%</output><input type="range" id="s-zoom" min="0.25" max="4" step="0.05" value="${fill.zoom || 1}"></label>
          <label class="slider"><span>Print angle</span><output>${fill.rotation || 0}°</output><input type="range" id="s-frot" min="0" max="359" step="1" value="${fill.rotation || 0}"></label>
          <label class="slider"><span>Shift across</span><output>${fmt(fill.offsetX || 0)}″</output><input type="range" id="s-fx" min="-12" max="12" step="0.05" value="${fill.offsetX || 0}"></label>
          <label class="slider"><span>Shift down</span><output>${fmt(fill.offsetY || 0)}″</output><input type="range" id="s-fy" min="-12" max="12" step="0.05" value="${fill.offsetY || 0}"></label>
          <button class="link-btn" id="s-reset-fill">Reset print placement</button>`}`
      : html`<button class="btn block dashed" id="s-pick-fabric">${icon('fabric')}${
          fabricIds.size > 1 ? 'Mixed fabrics — choose one' : 'Choose a fabric'
        }</button>`;

    return html`
      <div class="insp-head">
        <h3 tabindex="-1">${single ? (shape ? shape.name : 'Piece') : `${sel.length} pieces`}</h3>
        ${b ? html`<p>${fmt(b.w)}″ × ${fmt(b.h)}″</p>` : ''}
        ${cut ? html`<p class="insp-cut">${cut}</p>` : ''}
      </div>
      <section class="insp-section"><h4>Fabric</h4>${fabricBlock}</section>
      ${blockSectionHtml(blockNote(sel))}
      ${gridSectionHtml(gridNote(sel))}
      ${borderSectionHtml(borderNote(sel))}
      ${S().locked ? lockedNote() : html`<section class="insp-section">
        <h4>Rotate</h4>
        <div class="btn-row">
          <button class="btn sm" data-rot="-90" data-tip="Rotate 90° anticlockwise (Shift+R)" aria-label="Rotate 90° anticlockwise (Shift+R)">${icon('rot-ccw')}90°</button>
          <button class="btn sm" data-rot="-45" aria-label="Rotate 45° anticlockwise">${icon('rot-ccw')}45°</button>
          <button class="btn sm" data-rot="45" aria-label="Rotate 45° clockwise">${icon('rot-cw')}45°</button>
          <button class="btn sm" data-rot="90" data-tip="Rotate 90° clockwise (R)" aria-label="Rotate 90° clockwise (R)">${icon('rot-cw')}90°</button>
        </div>
        ${single ? field('Angle', html`<div class="input-unit"><input type="number" id="s-angle" value="${shown.angle}" step="1"><em>°</em></div>`, 'inline') : ''}
      </section>
      <section class="insp-section">
        <h4>Mirror</h4>
        <div class="btn-row two">
          <button class="btn sm" data-flip="h" data-tip="Mirror left ↔ right (H)">${icon('flip-h')}Horizontal</button>
          <button class="btn sm" data-flip="v" data-tip="Mirror top ↕ bottom (V)">${icon('flip-v')}Vertical</button>
        </div>
      </section>
      <section class="insp-section">
        <h4>Size &amp; position</h4>
        <div class="row gap">
          ${field('Size', html`<div class="input-unit"><input type="number" id="s-scale" value="${shown.scale}" min="5" step="5" placeholder="mixed"><em>%</em></div>`)}
          ${b ? field('Left', num('s-x', shown.left, { step: 0.25 })) : ''}
          ${b ? field('Top', num('s-y', shown.top, { step: 0.25 })) : ''}
        </div>
      </section>
      <section class="insp-section">
        <div class="btn-row two">
          <button class="btn sm" id="s-dup" data-tip="Duplicate alongside (Ctrl+D)">${icon('copy')}Duplicate</button>
          <button class="btn sm danger-ghost" id="s-del" data-tip="Delete (Del)">${icon('trash')}Delete</button>
          <button class="btn sm" id="s-front">${icon('front')}To front</button>
          <button class="btn sm" id="s-back">${icon('back')}To back</button>
        </div>
      </section>`}`;
  }

  function lockedNote() {
    return html`<section class="insp-section locked-note">
        <p>${icon('lock')}<span>The layout is locked, so pieces can't be moved by accident. You can still choose fabrics.</span></p>
        <button class="btn sm block" data-unlock>${icon('unlock')}Unlock layout</button>
      </section>`;
  }

  // ---------------------------------------------------------------- the side panel's Block section
  // What the selection holds of linked blocks, and the buttons that act on them (design section 1.9). Repeat as a block
  // and Unlink are layout edits, hidden while the layout is locked as Rotate is; the Select buttons only select. Unlink
  // alone changes the quilt as it is pressed (Repeat opens its dialog first), so the focus is never sent to it.
  const REPEAT_LINE = 'Repeat these pieces across the quilt as linked blocks: a change to a piece in one block changes it in all.';
  const MIXED_LINE = 'This selection holds linked blocks and other pieces. Unlink frees the blocks, whose pieces stay in their grid: Repeat as a block takes only loose pieces.';
  // The mixed line, unless the selection holds a whole grid: Unlink unlinks that grid whole, freed blocks and all
  // (Q.quiltEdits.unlinkPieces), so the line says so, in the Grid section's words for a whole grid.
  function mixedLine(sel) {
    const gridCount = Q.quiltEdits.wholeGridIds(S(), sel.map((piece) => piece.id)).size;
    if (!gridCount) return MIXED_LINE;
    return gridCount === 1
      ? 'The whole grid is selected: Unlink makes all it lays plain pieces.'
      : `${gridCount} whole grids are selected: Unlink makes all they lay plain pieces.`;
  }
  const REPEAT_BUTTON = { id: 's-repeat', label: 'Repeat as a block', isLayoutEdit: true };
  const UNLINK_BUTTON = { id: 's-unlink', label: 'Unlink', isLayoutEdit: true, editsWhenPressed: true };
  const selectAllButton = (definition, placedCount) =>
    ({ id: 's-select-all-blocks', label: `Select all ${placedCount}`, data: { definition: definition.id } });
  const selectItsBlockButton = (block) =>
    ({ id: 's-select-its-block', label: 'Select its block', data: { definition: block.definition.id, placed: block.placedId } });

  // The placed blocks the selection touches, split into those it holds whole and those it holds in part, and how many
  // selected pieces are in none. placedCountOf(definition) is how many placed blocks the definition has.
  function linkedSelection(sel) {
    const byDefinition = new Map(); // definition id -> placed id -> placed block
    for (const block of Q.blocks.placedBlocks(S()).values()) {
      if (!byDefinition.has(block.definition.id)) byDefinition.set(block.definition.id, new Map());
      byDefinition.get(block.definition.id).set(block.placedId, block);
    }
    const selectedCount = new Map(); // placed block -> how many of its pieces are selected
    let plain = 0;
    for (const piece of sel) {
      const link = piece.block, placed = link && byDefinition.get(link.id);
      const block = placed && placed.get(link.placed);
      if (block) selectedCount.set(block, (selectedCount.get(block) || 0) + 1);
      // A grid's plain blocks, setting triangles and sashing go with its blocks, as the Grid section says; a border's strips
      // with their border.
      else if (!LAID_KINDS.has(piece.origin.kind)) plain++;
    }
    const touched = [...selectedCount.keys()];
    return {
      whole: touched.filter((block) => selectedCount.get(block) === block.pieces.length),
      partial: touched.filter((block) => selectedCount.get(block) < block.pieces.length),
      plain,
      placedCountOf: (definition) => byDefinition.get(definition.id).size,
    };
  }

  function wholeBlocksNote(definition, count, placedCount) {
    const name = definition.name;
    if (placedCount === 1) return { line: `${name} · its only linked block.`, buttons: [UNLINK_BUTTON] };
    return {
      line: `${name} · ${count} of ${placedCount} linked blocks. A fabric chosen here changes in all ${placedCount}.`,
      buttons: count < placedCount ? [selectAllButton(definition, placedCount), UNLINK_BUTTON] : [UNLINK_BUTTON],
    };
  }

  function partOfBlockNote(block, count, placedCount) {
    const pieces = count === 1 ? 'One piece' : `${count} pieces`, them = count === 1 ? 'it' : 'them', name = block.definition.name;
    const line = placedCount === 1
      ? `${pieces} of ${name}, its only linked block.`
      : `${pieces} of ${name}, linked in ${placedCount} blocks. A change to ${them} here (fabric, move, turn, mirror, size or delete) changes ${them} in all ${placedCount}.`;
    return { line, buttons: [selectItsBlockButton(block)] };
  }

  // Unlink acts on whole placed blocks only, so a selection holding none is offered no button.
  const piecesOfBlocksNote = (count) => ({
    line: count === 1 ? 'Pieces of 1 linked block. Select the whole block to unlink it.' : `Pieces of ${count} linked blocks. Select a whole block to unlink it.`,
    buttons: [],
  });

  // The Block section's { line, buttons }, or null when it has nothing to say. Only a selection holding a linked piece
  // asks for the placed blocks, so a quilt of plain pieces redraws its panel as it did before linked blocks. Repeat is
  // offered by its own rule, and only while it can apply: the layout unlocked.
  function blockNote(sel) {
    const linked = sel.some((piece) => piece.block) ? linkedSelection(sel) : null;
    if (!linked || (!linked.whole.length && !linked.partial.length)) {
      return !S().locked && Q.blocks.hasRepeatablePiece(S(), sel) ? { line: REPEAT_LINE, buttons: [REPEAT_BUTTON] } : null;
    }
    const { whole, partial, plain, placedCountOf } = linked;
    if (whole.length) {
      const { definition } = whole[0];
      const isOneDefinitionOnly = !partial.length && !plain && whole.every((block) => block.definition === definition);
      return isOneDefinitionOnly ? wholeBlocksNote(definition, whole.length, placedCountOf(definition)) : { line: mixedLine(sel), buttons: [UNLINK_BUTTON] };
    }
    if (partial.length === 1 && !plain) return partOfBlockNote(partial[0], sel.length, placedCountOf(partial[0].definition));
    return piecesOfBlocksNote(partial.length);
  }

  // A side panel section of a line and buttons, its class names from `kind` ('block', 'grid' or 'border'), led by the
  // Change of what laid the selection when the note has one; none without a note, and no line when the note has none.
  function noteSectionHtml(note, kind, heading) {
    if (!note) return '';
    const buttons = S().locked ? note.buttons.filter((button) => !button.isLayoutEdit) : note.buttons;
    const dataAttrs = (data = {}) => Object.entries(data)
      .filter(([key]) => /^[a-z0-9-]+$/i.test(key))
      .map(([key, value]) => html` data-${raw(key)}="${value}"`);
    const buttonHtml = (button) => html`<button class="btn sm" id="${button.id}"${button.editsWhenPressed && raw(' data-edits-when-pressed')}${dataAttrs(button.data)}>${button.label}</button>`;
    return html`<section class="insp-section ${kind}-section">
        <h4 tabindex="-1">${heading}</h4>
        ${note.change ? changeRowHtml(note.change, 's-change') : ''}
        ${note.line ? html`<p class="${kind}-line">${note.line}</p>` : ''}
        ${buttons.length ? html`<div class="${kind}-actions">${buttons.map(buttonHtml)}</div>` : ''}
      </section>`;
  }
  const blockSectionHtml = (note) => noteSectionHtml(note, 'block', 'Block');
  const gridSectionHtml = (note) => noteSectionHtml(note, 'grid', 'Grid');
  const borderSectionHtml = (note) => noteSectionHtml(note, 'border', 'Border');

  // ---------------------------------------------------------------- the side panel's Grid section
  // A piece a grid lays moves only with its whole grid (design §9.1), so a selection touching a grid offers Select the
  // whole grid, which only selects; one holding every piece of the grids it touches says so. The section is led by what
  // laid the selection, with its Change (design §9.3), when the selection is of one node's pieces.
  const LAID_KINDS = new Set(['plain', 'triangle', 'strip', 'cornerstone', 'border']);
  const selectGridButton = (count) => ({ id: 's-select-grid', label: count === 1 ? 'Select the whole grid' : `Select the ${count} whole grids` });

  // The grids the selection holds pieces of, by id, in the centre's order.
  function gridsTouched(sel) {
    const nodes = new Set(sel.map((piece) => piece.origin.node));
    return S().layout.centre.grids.filter((grid) => nodes.has(grid.id)).map((grid) => grid.id);
  }

  // A cell's own piece (a block freed by Unlink, a drawn piece the sashing went round) moves on its own (design §9.1), and
  // some of one linked block's pieces move in every block, as the Block section says; so only a selection holding a
  // piece that stays with its grid is told to select the grid to move it.
  const isCellsOwnPiece = (piece) => piece.origin.kind === 'cell';
  // True when the pieces are parts of one copy but not all of it, which a drag moves as an edit of its definition's parts
  // (Q.quiltEdits.moveRefusal); a whole copy stays in its grid, and parts of two copies are refused.
  function isPartOfOneBlock(pieces) {
    const { node, cell } = pieces[0].origin;
    const isOfThatCopy = (piece) => piece.origin.kind === 'part' && piece.origin.node === node && piece.origin.cell === cell;
    return pieces.every(isOfThatCopy) && S().pieces.filter(isOfThatCopy).length > pieces.length;
  }
  // What a drag does to the selection's pieces in the grids it touches, `inGrids`; null when they move only with their grid.
  function dragText(sel, inGrids) {
    if (inGrids.every(isCellsOwnPiece)) return sel.length === 1 ? 'it on its own' : 'them on their own';
    if (isPartOfOneBlock(inGrids)) return inGrids.length === 1 ? 'this piece in every block' : 'these pieces in every block';
    return null;
  }
  function partOfGridsLine(sel, touched) {
    const touchedIds = new Set(touched), drags = dragText(sel, sel.filter((piece) => touchedIds.has(piece.origin.node)));
    if (!drags) return 'Laid in a grid. Select the whole grid to move it.';
    const isOneGrid = touched.length === 1;
    const where = isOneGrid ? 'In a grid.' : `In ${touched.length} grids.`;
    const toMoveGrids = isOneGrid ? 'move the grid, select the whole grid.' : 'move the grids, select the whole grids.';
    if (S().locked) return `${where} To ${toMoveGrids}`;
    return `${where} A drag moves ${drags}; to ${toMoveGrids}`;
  }

  // The Grid section's { line, buttons, change }, or null when the selection holds no piece a grid lays.
  function gridNote(sel) {
    const touched = gridsTouched(sel);
    if (!touched.length) return null;
    const ids = sel.map((piece) => piece.id), change = Q.quiltTools.selectionChange(S(), ids), whole = Q.quiltEdits.wholeGridIds(S(), ids);
    if (touched.some((id) => !whole.has(id))) return { line: partOfGridsLine(sel, touched), buttons: [selectGridButton(touched.length)], change };
    const drags = S().locked ? '' : touched.length === 1 ? ' A drag moves it, with all it lays.' : ' A drag moves them, with all they lay.';
    return { line: (touched.length === 1 ? 'The whole grid is selected.' : `${touched.length} whole grids are selected.`) + drags, buttons: [], change };
  }

  // ---------------------------------------------------------------- the side panel's Border section
  // A border's strips stay where it lays them (design §9.4), so a selection holding one is led to its border's Change:
  // here when the selection is that border's strips alone, else in the Quilt panel, which lists every border's
  // (Q.quiltEdits.BORDERS_REACHED).

  // The Border section's { line, buttons, change }, or null when the selection holds no border strip.
  function borderNote(sel) {
    if (!sel.some((piece) => piece.origin.kind === 'border')) return null;
    const change = Q.quiltTools.selectionChange(S(), sel.map((piece) => piece.id));
    return change ? { line: '', buttons: [], change } : { line: Q.quiltEdits.BORDERS_REACHED, buttons: [] };
  }

  // The Block, Grid and Border sections' buttons, and the Change buttons, rebuild the side panel (Unlink and the Select
  // buttons at once, Repeat and Change once applied), which takes the pressed button off the page. So a keyboard user
  // carries on where they were, the focus goes to the button with its id in the new panel, else to the first of the
  // section's own buttons, else to the section's heading; never to a button that changes the quilt as it is pressed,
  // which the next Enter would press. A panel left without the section (a block freed by Unlink stays in its grid, which Repeat does not
  // take; Remove sashing takes the Quilt panel's Change sashing… away) takes the focus at its own heading.
  function refocusNoteSection(pressed) {
    const pressedIn = pressed && !pressed.isConnected && pressed.closest('.block-section, .grid-section, .border-section, .whole-quilt-section');
    if (!pressedIn) return;
    const isFocusable = (button) => !button.hasAttribute('data-edits-when-pressed');
    const again = $$('#inspector button').find((button) => button.id === pressed.id && isFocusable(button));
    const kind = ['block', 'grid', 'border'].find((name) => pressedIn.classList.contains(`${name}-section`));
    const section = kind && $(`#inspector .${kind}-section`);
    const own = section ? $$(`.${kind}-actions button`, section).filter(isFocusable) : [];
    const target = again || own[0] || (section && $('h4', section)) || $('#inspector .insp-head h3');
    if (target) target.focus({ preventScroll: true });
  }

  // The ids of the linked pieces whose link passes the test, in drawing order.
  const linkedPieceIds = (isWanted) => S().pieces.filter((piece) => piece.block && isWanted(piece.block)).map((piece) => piece.id);

  // A layout edit: the apply step refuses it while the layout is locked, as it does the canvas size. A whole grid among
  // the ids is unlinked whole, all it lays becoming loose pieces (Q.quiltEdits.unlinkPieces). It says what it did as
  // Change's Unlink… does.
  function unlinkBlocks(ids) {
    const change = Q.quiltEdits.unlinkPieces(S(), ids, Q.store.uid), result = Q.quiltEdits.applyChange(change);
    if (result.applied) toast(Q.quiltTools.doneText('unlink', change));
    else if (result.reason === 'locked') editor.layoutLocked();
    else toast(result.message);
  }

  function bindSelection(sel) {
    for (const b of $$('[data-rot]')) b.addEventListener('click', () => editor.rotateSelected(+b.dataset.rot));
    for (const b of $$('[data-flip]')) b.addEventListener('click', () => editor.flipSelected(b.dataset.flip));
    const on = (id, ev, fn) => {
      const n = $('#' + id);
      if (n) n.addEventListener(ev, fn);
    };
    // An emptied box has no number to apply, and 0 would move or turn the piece: it makes no edit. After any other
    // number the box keeps the typed text only when it reads as the selection's value. A number the quilt refused, one
    // that changed nothing, and one brought into range (405° is 45°) all show the selection's own value: none of them
    // is followed by a redraw that would correct the box.
    const onBox = (id, key, apply) =>
      on(id, 'change', (e) => {
        const typed = e.target.value;
        if (typed !== '') apply(+typed);
        if (typed === '' || !readsAs(typed, exactSelectionValues()[key])) e.target.value = shownSelectionValues()[key];
      });
    onBox('s-angle', 'angle', editor.setRotation);
    onBox('s-scale', 'scale', (percent) => percent > 0 && editor.setScale(percent / 100));
    onBox('s-x', 'left', (left) => editor.setPosition(left, null));
    onBox('s-y', 'top', (top) => editor.setPosition(null, top));
    on('s-dup', 'click', editor.duplicateSelected);
    on('s-del', 'click', editor.deleteSelected);
    on('s-front', 'click', () => editor.reorder('front'));
    on('s-back', 'click', () => editor.reorder('back'));
    on('s-pick-fabric', 'click', () => setSideTab('fabrics'));
    on('s-clear-fabric', 'click', () => editor.applyFabric(null));
    on('s-same-fabric', 'click', () => {
      const id = sel[0].fabricId;
      editor.setSelection(S().pieces.filter((p) => p.fabricId === id).map((p) => p.id));
      setSideTab('fabrics');
      toast('Now click a fabric to swap it in everywhere');
    });
    on('s-reset-fill', 'click', () => editor.setFill({ zoom: 1, rotation: 0, offsetX: 0, offsetY: 0 }));

    const ids = sel.map((p) => p.id);
    on('s-repeat', 'click', () => Q.quiltTools.open('repeat', { pieceIds: ids }));
    on('s-unlink', 'click', () => unlinkBlocks(ids));
    on('s-select-all-blocks', 'click', (e) => {
      const { definition } = e.currentTarget.dataset;
      editor.setSelection(linkedPieceIds((link) => link.id === definition));
    });
    on('s-select-its-block', 'click', (e) => {
      const { definition, placed } = e.currentTarget.dataset;
      editor.setSelection(linkedPieceIds((link) => link.id === definition && link.placed === placed));
    });
    on('s-select-grid', 'click', () => {
      const grids = new Set(gridsTouched(sel));
      editor.setSelection(ids.concat(S().pieces.filter((piece) => grids.has(piece.origin.node) && !editor.selection.has(piece.id)).map((piece) => piece.id)));
    });

    // Sliders preview live and apply (one undo step) on release.
    const slider = (id, key, label) => {
      const input = $('#' + id);
      if (!input) return;
      const out = input.previousElementSibling;
      input.addEventListener('input', () => {
        const v = +input.value;
        out.textContent = label(v);
        const change = Q.quiltEdits.setFill(S(), ids, { [key]: v });
        if (change.ok) editor.drawPieces(Q.layout.view(change.tree, Q.layout.libraryOf(S().shapes)).pieces);
      });
      input.addEventListener('change', () => editor.setFill({ [key]: +input.value }, ids));
    };
    slider('s-zoom', 'zoom', (v) => Math.round(v * 100) + '%');
    slider('s-frot', 'rotation', (v) => v + '°');
    slider('s-fx', 'offsetX', (v) => fmt(v) + '″');
    slider('s-fy', 'offsetY', (v) => fmt(v) + '″');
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
    for (const b of $$('.mobile-nav [data-sheet]')) b.classList.toggle('active', b.dataset.sheet === name);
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
        toast(editor.multiSelect ? 'Tap pieces to add or remove them from the selection' : 'Selecting one piece at a time');
        updateSelBar();
      },
      more: () => openSheet('inspector'),
    };
    for (const b of $$('[data-sel]')) b.addEventListener('click', () => actions[b.dataset.sel]());

    // Overflow menu (narrow screens)
    const menu = $('#more-menu');
    $('#btn-more').addEventListener('click', (e) => {
      e.stopPropagation();
      menu.hidden = !menu.hidden;
    });
    for (const b of $$('[data-proxy]', menu)) {
      b.addEventListener('click', () => {
        menu.hidden = true;
        $('#' + b.dataset.proxy).click();
      });
    }
    document.addEventListener('pointerdown', (e) => {
      if (!menu.hidden && !e.target.closest('#more-menu, #btn-more')) menu.hidden = true;
    });
    narrow.addEventListener('change', () => {
      if (!narrow.matches) openSheet('');
      editor.fit();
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
        toast('Export ready');
      } catch (err) {
        console.error(err);
        toast('Export failed: ' + err.message);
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
    if (store.undo().reason === 'locked') toast('The layout is locked — unlock it to undo a layout change');
  }

  function redoStep() {
    if (store.redo().reason === 'locked') toast('The layout is locked — unlock it to redo a layout change');
  }

  // ---------------------------------------------------------------- toolbar & files
  function initToolbar() {
    $('#btn-undo').addEventListener('click', undoStep);
    $('#btn-redo').addEventListener('click', redoStep);
    $('#btn-new').addEventListener('click', async () => {
      // A saved quilt that could not be read left the default libraries in memory, so a new quilt replaces its own too.
      const question =
        store.saveStatus().reason === 'unread'
          ? "Your saved quilt couldn't be read. Starting a new quilt saves over it, with its shapes and fabrics. To try reading it again, reload the page instead."
          : 'Start a new quilt? The current design will be cleared (your shape and fabric libraries are kept). Save a file first if you want to keep it.';
      const ok = await confirmDialog(question, 'Start new');
      if (ok) store.newProject(true);
    });
    $('#btn-save').addEventListener('click', () => {
      const blob = new Blob([store.exportProjectFile()], { type: 'application/json' });
      Q.exporter.download(blob, `${Q.exporter.safeFilename(S().name)}.quilt`);
      toast('Quilt file saved to your downloads');
    });
    $('#btn-open').addEventListener('click', () => $('#open-input').click());
    $('#open-input').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      // Opening a file lifts the store's hold on writes, so it saves over a saved quilt that could not be read.
      if (store.saveStatus().reason === 'unread') {
        const ok = await confirmDialog(
          "Your saved quilt couldn't be read. Opening a file saves over it, with its shapes and fabrics. To try reading it again, reload the page instead.",
          'Open file'
        );
        if (!ok) return;
      }
      try {
        store.importProjectFile(await file.text());
        const repaired = repairNotice(store.lastRepairs());
        if (repaired) noticeAfterOpen(repaired);
        else toast(`Opened “${S().name}”`);
      } catch (err) {
        toast(err.message || 'Could not open that file');
      }
    });
    $('#btn-print').addEventListener('click', async () => {
      if (!S().pieces.length) return toast('Add some pieces first');
      try {
        await Q.exporter.print({ dpi: 150, seams: S().quilt.seams });
      } catch (err) {
        toast('Print failed: ' + err.message);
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
      S().name = name.value.trim() || 'Untitled quilt';
      store.commit('name');
    });
    name.addEventListener('keydown', (e) => e.key === 'Enter' && name.blur());

    $('#btn-zoom-in').addEventListener('click', editor.zoomIn);
    $('#btn-zoom-out').addEventListener('click', editor.zoomOut);
    $('#btn-fit').addEventListener('click', fitBelowNotes);
    $('#zoom-readout').addEventListener('click', fitBelowNotes);
    $('#btn-grid').addEventListener('click', () => {
      S().quilt.showGrid = !S().quilt.showGrid;
      store.commit('quilt');
    });
    $('#btn-snap').addEventListener('click', () => {
      const q = S().quilt;
      const on = !(q.snapGrid || q.snapPieces);
      q.snapGrid = q.snapPieces = on;
      store.commit('quilt');
      toast(on ? 'Snapping on' : 'Snapping off');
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
    toast(locked ? 'Layout locked — pieces stay put, but you can still choose fabrics' : 'Layout unlocked');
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
    showPill($('#locked-pill'), locked);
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
    showPill($('#value-pill'), on);
    // The swatches of the side panel and the fabric library turn grey by CSS.
    document.body.classList.toggle('value-view', on);
    if (on && !valueViewExplained) {
      valueViewExplained = true;
      toast('Black & white: if the pattern fades, the fabrics are too close in value');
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
    if (reason === 'save-status') return; // the save banner and the storage line follow it (storage-status.js)
    if (reason === 'load' || reason === 'history' || reason === 'shapes') renderShapeLibrary();
    if (reason !== 'selection') {
      $('#project-name').value = S().name;
      const q = S().quilt;
      $('#btn-grid').classList.toggle('on', q.showGrid);
      $('#btn-snap').classList.toggle('on', q.snapGrid || q.snapPieces);
    }
    renderLock();
    renderFabricLibrary();
    renderInspector();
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
    refocusNoteSection(opener);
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
    initTooltips();
    initShapeLibrary();
    initFabricLibrary();
    editor.init($('#stage'));
    Q.builder.init();
    Q.patternImport.init();
    initFabricDialog();
    initExport();
    Q.cuttingGuide.init({ select: selectFromGuide, swatchStyle });
    Q.quiltTools.init({ select: selectFromGuide, afterChange: afterQuiltChange });
    Q.samplePicker.init({ afterLaid: afterSampleLaid, nextSteps: sampleNextSteps });
    initToolbar();
    initKeyboard();
    initMobile();
    store.subscribe(refresh);
    initCatchUp();
    initNotice();
    await store.load();
    Q.storageStatus.init({ save: () => $('#btn-save').click(), container: $('.stage-notes') });
    // One notice holds both: a later notice would replace the first. Shown after the load, whose 'load' closes notices,
    // and after the save banner, so the quilt is fitted below both.
    const started = [repairNotice(store.lastRepairs()), shapesAddedNotice(store.lastShapesAdded())].filter(Boolean).join('. ');
    if (started) noticeAfterOpen(started);
    refresh('load');
  }

  boot();
})((globalThis.Q = globalThis.Q || {}));
