/* Shared UI primitives (toasts, notices, confirmations, tooltips, swatches, focus helpers)
 * and Service Worker update readiness telemetry (swStatus).
 * Extracted from js/app.js so dialogs and canvas controllers have zero circular dependency on app.js. */

import { markup } from './markup.js';
import { store } from './store.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const { html } = markup;

const fmt = (v) => +(+v).toFixed(2);
const icon = (name) => html`<svg><use href="#i-${name}"/></svg>`;

function svgElement(tag, attrs, parent) {
  const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(n);
  return n;
}

// A single-choice file or library view may have several reads in flight.
// Capture a check for the current choice before awaiting a read or confirmation.
function latestRequest() {
  let generation = 0;
  function current() {
    const id = generation;
    return () => generation === id;
  }
  function cancel() { generation++; }
  function start() { cancel(); return current(); }
  return { start, current, cancel };
}

// A chooser owns its input until delivery. Even if another launch overlaps it,
// a late change or cancel must still carry the first launch's request.
function bindFilePicker(buttons, input, begin, receive) {
  const pending = new WeakMap();
  function bind(field) {
    field.addEventListener('click', () => pending.set(field, begin()));
    function deliver(files) {
      // Direct file input can also arrive without an earlier click.
      const request = pending.get(field) ?? begin();
      pending.delete(field);
      field.value = ''; // allow the same file again
      receive(files, request);
    }
    field.addEventListener('change', () => deliver([...field.files]));
    field.addEventListener('cancel', () => deliver([]));
  }
  bind(input);
  function launch() {
    if (pending.has(input)) {
      const next = input.cloneNode();
      input.replaceWith(next);
      input = next;
      bind(input);
    }
    input.click();
  }
  for (const button of buttons) button.addEventListener('click', launch);
}

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  if (!t) return;
  // A modal dialog is above the entire document. Keep the live region
  // inside it while open so both the message and its announcement reach it.
  const dialog = document.activeElement?.closest('dialog[open]') || $('dialog[open]');
  const parent = dialog || document.body;
  if (t.parentElement !== parent) {
    parent.append(t);
    dialog?.addEventListener('close', () => {
      if (t.parentElement === dialog) document.body.append(t);
    }, { once: true });
  }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

let editsAtNotice = null;
const focusCanvas = () => {
  const canvas = $('#stage .quilt-canvas');
  if (canvas) canvas.focus({ preventScroll: true });
};

function showPill(pill, shown) {
  if (!shown && document.activeElement === pill) focusCanvas();
  pill.hidden = !shown;
}

function notice(text, actions = [], { untilEdit = false } = {}) {
  const box = $('#notice');
  if (!box) return;
  removeNoticeActions();
  const label = $('#notice-text');
  if (label) label.textContent = text;
  const close = $('#notice-close');
  if (close) {
    for (const action of actions) close.before(noticeAction(action));
  }
  editsAtNotice = untilEdit ? store.pieceOrLibraryEdits() : null;
  box.classList.remove('empty');
}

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
  ui.closeNotice();
}

function removeNoticeActions() {
  const actions = $$('#notice .btn');
  if (actions.includes(document.activeElement)) focusCanvas();
  for (const b of actions) b.remove();
}

function closeNotice() {
  const close = $('#notice-close');
  if (close && document.activeElement === close) focusCanvas();
  removeNoticeActions();
  const box = $('#notice');
  if (box) box.classList.add('empty');
  const label = $('#notice-text');
  if (label) label.textContent = '';
  editsAtNotice = null;
}

function initNotice() {
  $('#notice-close').addEventListener('click', dismissNotice);
  store.subscribe((reason) => {
    const edited = editsAtNotice !== null && (reason === 'history' || store.pieceOrLibraryEdits() !== editsAtNotice);
    if (reason === 'load' || edited) ui.closeNotice();
  });
}

function repairNotice(repairs) {
  const amount = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const count = (n, one, many) => n && amount(n, one, many);
  const parts = [
    count(repairs.shapesRebuilt, 'shape rebuilt', 'shapes rebuilt'),
    count(repairs.shapesRemoved, 'shape removed', 'shapes removed'),
    count(repairs.picturesLost, 'picture missing (now grey)', 'pictures missing (now grey)'),
    count(repairs.fabricsRemoved, 'fabric removed', 'fabrics removed'),
    count(repairs.sidesReduced, 'quilt side reduced to 1,000″', 'quilt sides reduced to 1,000″'),
    count(repairs.piecesPutBack, 'piece put back', 'pieces put back'),
  ].filter(Boolean);
  return parts.length ? `Opened with repairs: ${parts.join(', ')}` : '';
}

const shapesAddedNotice = (count) => (count ? `${count} new ${count === 1 ? 'shape' : 'shapes'} added to your library` : '');

let confirmSeq = 0;
function confirmDialog(message, okLabel = 'OK', danger = false) {
  return new Promise((resolve) => {
    // The close event is queued, so even a Yes click may finish after Open.
    const layout = store.state.layout;
    const msgId = `confirm-msg-${++confirmSeq}`;
    const label = String(okLabel ?? '').trim();
    const d = document.createElement('dialog');
    d.className = 'modal modal-sm';
    d.setAttribute('aria-label', label && label !== 'OK' ? label : 'Confirm');
    d.setAttribute('aria-describedby', msgId);
    d.innerHTML = html`<div class="modal-body"><p class="confirm-text" id="${msgId}">${message}</p></div>
        <footer class="modal-foot"><span class="spacer"></span><button class="btn" value="no" autofocus>Cancel</button>
        <button class="btn ${danger ? 'danger' : 'primary'}" value="yes">${okLabel}</button></footer>`;
    document.body.append(d);
    // A held key can follow focus from the opener into the dialog.
    d.addEventListener('keydown', (e) => {
      if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault();
    });
    d.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b) d.close(b.value);
    });
    d.addEventListener('close', () => {
      resolve(d.returnValue === 'yes' && layout === store.state.layout);
      d.remove();
    });
    d.showModal();
  });
}

function initTooltips() {
  const tip = document.createElement('div');
  tip.className = 'tooltip';
  tip.setAttribute('role', 'tooltip');
  document.body.append(tip);
  let timer;
  let anchor = null;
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
    if (e.pointerType !== 'mouse') return;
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
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hide();
  });
  new MutationObserver(() => {
    if (anchor && !anchor.isConnected) hide();
  }).observe(document.body, { childList: true, subtree: true });
}

const HEX_COLOUR = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const safeHex = (c) => (typeof c === 'string' && HEX_COLOUR.test(c) ? c : '#bdbdbd');

// A single-line input removes line breaks on assignment. Preserve the
// original library identity until the displayed name actually changes.
function editName(field, initial, fallback) {
  field.value = initial;
  const displayed = field.value;
  return () => field.value === displayed && initial ? initial : field.value.trim() || fallback;
}

function swatchStyle(f) {
  if (f.kind === 'color') return `background:${safeHex(f.color)}`;
  const a = store.fabricAsset(f);
  if (!a) return 'background:#bdbdbd';
  const px = Math.max(12, Math.min(160, (f.widthIn || 6) * (64 / 3)));
  return `background-image:url(${a.url});background-size:${px}px auto`;
}

function libraryFocus(lib) {
  const index = [...lib.children].findIndex((item) => item.contains(document.activeElement));
  return { index, isVisible: index >= 0 && document.activeElement.matches(':focus-visible') };
}

function refocusLibrary(lib, { index, isVisible }, addButton) {
  if (index < 0) return;
  const items = lib.children;
  (items[Math.min(index, items.length - 1)] || addButton).focus({ preventScroll: true, focusVisible: isVisible });
}

function isFocusLost() {
  const focused = document.activeElement;
  return !focused || focused === document.body || !!focused.closest('dialog:not([open])');
}

function libraryFocusKeeper(lib, addButton) {
  const focus = libraryFocus(lib);
  return () => {
    if (isFocusLost()) refocusLibrary(lib, focus, addButton);
  };
}

// ---------------------------------------------------------------- Service Worker telemetry & update toast (R18b)
const UPDATE_READY_TOAST = 'Update ready — reload for the newest version';
const swState = { state: 'idle', controlled: false, updateReady: false, error: null };
const swStatus = () => ({ ...swState });
const observedSw = new WeakMap();
const observedRegs = new WeakSet();
const trackedWorkers = new WeakSet();
const loadPendingSw = new WeakSet();

function resetSwState(state = 'idle', controlled = false) {
  Object.assign(swState, { state, controlled, updateReady: false, error: null });
}

function ensureSwContext(sw, onToast) {
  let ctx = observedSw.get(sw);
  if (!ctx) {
    ctx = {
      hadController: Boolean(sw.controller),
      onToast,
      markUpdateReady() {
        swState.state = 'update-ready';
        swState.controlled = Boolean(sw.controller) || ctx.hadController;
        if (!swState.updateReady) {
          swState.updateReady = true;
          if (typeof ctx.onToast === 'function') ctx.onToast(UPDATE_READY_TOAST);
        }
      },
    };
    observedSw.set(sw, ctx);
    if (typeof sw.addEventListener === 'function') {
      sw.addEventListener('controllerchange', () => {
        const wasControlled = ctx.hadController;
        ctx.hadController = true;
        swState.controlled = true;
        if (wasControlled) ctx.markUpdateReady();
        else if (swState.state !== 'update-ready') swState.state = 'ready';
      });
    }
  } else {
    ctx.onToast = onToast;
  }
  return ctx;
}

function registerServiceWorker(sw, ctx) {
  if (swState.state === 'idle') swState.state = 'registering';
  return Promise.resolve()
    .then(() => sw.register('sw.js'))
    .then((reg) => {
      if (!reg) return swStatus();
      const track = (worker) => {
        if (!worker || typeof worker.addEventListener !== 'function' || trackedWorkers.has(worker)) return;
        trackedWorkers.add(worker);
        let reachedInstalled = worker.state === 'installed' || worker.state === 'activated';
        worker.addEventListener('statechange', () => {
          if (worker.state === 'installed') {
            reachedInstalled = true;
            if (ctx.hadController) ctx.markUpdateReady();
          } else if (worker.state === 'activated') {
            reachedInstalled = true;
            if (!ctx.hadController && swState.state !== 'update-ready') swState.state = 'ready';
          } else if (worker.state === 'redundant' && !reachedInstalled && swState.state !== 'update-ready') {
            swState.state = 'redundant';
            swState.error = 'Service worker install became redundant';
          }
        });
      };
      if (reg.waiting && ctx.hadController) {
        ctx.markUpdateReady();
      }
      if (reg.installing) track(reg.installing);
      if (typeof reg.addEventListener === 'function' && !observedRegs.has(reg)) {
        observedRegs.add(reg);
        reg.addEventListener('updatefound', () => track(reg.installing));
      }
      if (swState.state === 'registering') swState.state = 'ready';
      return swStatus();
    })
    .catch((err) => {
      Object.assign(swState, {
        state: 'failed',
        controlled: Boolean(sw.controller),
        error: (err && err.message) || String(err),
      });
      return swStatus();
    });
}

function observeServiceWorker(
  sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : null,
  protocol = typeof location !== 'undefined' ? location.protocol : 'file:',
  onToast = toast
) {
  if (!sw || protocol === 'file:') {
    resetSwState('unsupported', false);
    return Promise.resolve(swStatus());
  }
  const isNew = !observedSw.has(sw);
  const ctx = ensureSwContext(sw, onToast);
  if (isNew) resetSwState('registering', ctx.hadController);
  return registerServiceWorker(sw, ctx);
}

function initServiceWorker(options) {
  if (options && typeof options === 'object') {
    return observeServiceWorker(options.sw || null, options.protocol || 'https:', options.onToast);
  }
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return observeServiceWorker(null, 'file:');
  }
  const protocol = typeof location !== 'undefined' ? location.protocol : 'file:';
  if (protocol === 'file:') return observeServiceWorker(navigator.serviceWorker, protocol);
  const sw = navigator.serviceWorker;
  const isNew = !observedSw.has(sw);
  const ctx = ensureSwContext(sw, toast);
  if (isNew) resetSwState('idle', ctx.hadController);
  if (typeof document !== 'undefined' && document.readyState === 'complete') {
    return registerServiceWorker(sw, ctx);
  }
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function' && !loadPendingSw.has(sw)) {
    loadPendingSw.add(sw);
    window.addEventListener(
      'load',
      () => {
        loadPendingSw.delete(sw);
        registerServiceWorker(sw, ctx);
      },
      { once: true }
    );
  }
  return Promise.resolve(swStatus());
}

export const ui = {
  $, $$, fmt, icon, svgElement, safeHex, latestRequest, bindFilePicker,
  toast,
  showPill,
  notice,
  closeNotice,
  initNotice,
  repairNotice,
  shapesAddedNotice,
  confirm: confirmDialog,
  initTooltips,
  editName,
  swatchStyle,
  libraryFocus,
  refocusLibrary,
  libraryFocusKeeper,
};

const swStatusApi = {
  UPDATE_READY_TOAST,
  get: swStatus,
  observe: observeServiceWorker,
  init: initServiceWorker,
  reset: () => {
    resetSwState('idle', false);
    return swStatus();
  },
};

export { swStatusApi as swStatus };
