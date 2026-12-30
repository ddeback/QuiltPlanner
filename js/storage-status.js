/* Storage status: warn when autosave fails, ask the browser to keep the data, show storage use.
 * Everything stays in the browser; the store reports save failures through saveStatus(). */

import { store as storeApi } from './store.js';

const ASKED_KEY = 'quilt-designer.persist-asked';

function formatBytes(n) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let v = n, i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  const shown = i === 0 || v >= 10 ? Math.round(v) : +v.toFixed(1);
  return `${shown} ${units[i]}`;
}

function bannerText(status) {
  if (!status || status.ok) return '';
  if (status.reason === 'unavailable') {
    if (status.hold === 'replace') {
      return "Browser storage is unavailable. Your saved quilt couldn't be read. Reload the page to try again.";
    }
    return "This browser isn't letting the quilt save itself (private browsing can do this).";
  }
  if (status.reason === 'quota') return "This browser's storage is full, so your latest changes aren't saved.";
  if (status.reason === 'conflict') {
    return 'Another tab saved a different version. Autosave is paused here. Save a quilt file before reloading to see the saved version.';
  }
  if (status.reason === 'blocked') {
    return 'Another tab is blocking a storage update. Autosave is paused here. Save a quilt file before closing the other Quilt Designer tabs and reloading this page.';
  }
  if (status.reason === 'incomplete') {
    return `${status.message} Autosave is paused until you confirm New or Open.`;
  }
  if (status.reason === 'unsupported') {
    return 'Autosave paused. The quilt saved in this browser isn’t in Format 3. Start a new quilt or open a Format 3 file to replace it and resume saving.';
  }
  if (status.reason === 'unread') {
    return 'Autosave paused. The quilt saved in this browser couldn’t be opened. Reload to retry, or start a new quilt or open a file to replace it.';
  }
  return "Saving failed, so your latest changes aren't saved in this browser.";
}

const needsNewOrOpen = ({ reason }) => reason === 'unsupported' || reason === 'unread';

// Both actions can release a hold on browser writes. Warn before either
// replaces a saved quilt or the last surviving copy of its library.
function replacementWarning(status, action) {
  if (status.hold !== 'replace') return '';
  if (status.reason === 'incomplete') {
    return `${status.message} ${action} replaces the saved data in this browser. Save a quilt file first to keep the recovered work.`;
  }
  if (needsNewOrOpen(status)) {
    return `${action} will replace the quilt saved in this browser, including its shapes and fabrics. Any unsaved work on screen will also be lost. This cannot be undone.`;
  }
  return `Your saved quilt couldn't be read. ${action} can replace it, including its shapes and fabrics. Reload the page to try reading it again.`;
}

function renderBanner(el, status, onSave, recovery) {
  const text = bannerText(status);
  el.hidden = !text;
  el.replaceChildren();
  if (!text) return;
  const msg = document.createElement('span');
  msg.textContent = text;
  el.append(msg);
  function button(label, action, className = 'btn') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = className;
    btn.textContent = label;
    btn.onclick = action;
    return btn;
  }
  // Save can only download the visible canvas, never the unread browser record.
  if (needsNewOrOpen(status)) {
    if (!recovery) return;
    const actions = document.createElement('div');
    actions.className = 'save-actions';
    actions.append(button('New quilt', recovery.newQuilt), button('Open file', recovery.openFile));
    el.append(actions);
    return;
  }
  if (status.reason !== 'conflict' && status.reason !== 'blocked') msg.textContent += ' Save a quilt file to keep a copy.';
  el.append(button('Save quilt file', onSave, 'btn primary'));
}

// Ask once, the first time the user adds a photo fabric: that's when losing data starts to hurt.
// Fabrics already in the library when this starts (the sample prints) don't count.
function makePersistAsker({ storage, memory, initialFabrics }) {
  const known = new Set(initialFabrics.filter((f) => f.kind === 'image').map((f) => f.id));
  let pending = null;
  async function request() {
    try {
      if (await storage.persisted() || memory.getItem(ASKED_KEY)) return false;
      memory.setItem(ASKED_KEY, '1');
      await storage.persist();
      return true;
    } catch (e) {
      return false;
    }
  }
  return async function maybeAsk(fabrics) {
    let added = false;
    for (const f of fabrics) {
      if (f.kind === 'image' && !known.has(f.id)) {
        known.add(f.id);
        added = true;
      }
    }
    if (!added || !storage || typeof storage.persist !== 'function' || memory.getItem(ASKED_KEY)) return false;
    pending ??= request().finally(() => { pending = null; });
    return pending;
  };
}

async function storageLine(storage) {
  if (!storage || typeof storage.estimate !== 'function') return '';
  try {
    const [{ usage = 0 }, kept] = await Promise.all([
      storage.estimate(),
      typeof storage.persisted === 'function' ? storage.persisted() : false,
    ]);
    return `Saved in this browser · ${formatBytes(usage)} · ${kept ? 'kept safe' : 'may be cleared by the browser'}`;
  } catch (e) {
    return '';
  }
}

const saveStatusOf = (store) => (typeof store.saveStatus === 'function' ? store.saveStatus() : { ok: true });

// "Saved in this browser" is untrue while saving fails, so the line and its section go then. The status is
// asked again once the browser has measured, because a save can fail in the meantime.
async function fillStorageLine(el, storage = navigator.storage, store = storeApi) {
  if (!el) return;
  const isSaving = () => {
    const status = saveStatusOf(store);
    return status.ok && !status.pending;
  };
  const measuredLine = isSaving() ? await storageLine(storage) : '';
  const line = isSaving() ? measuredLine : '';
  el.textContent = line;
  (el.closest('.insp-section') || el).hidden = !line;
}

// localStorage can be missing or throw (some file:// and privacy settings); forgetting is harmless.
const safeMemory = {
  getItem(k) {
    try {
      return localStorage.getItem(k);
    } catch (e) {
      return null;
    }
  },
  setItem(k, v) {
    try {
      localStorage.setItem(k, v);
    } catch (e) {
      /* nothing to remember with */
    }
  },
};

// Call after the store has loaded, so the starting fabrics are known. The banner goes first in its container: a
// failed save outranks anything shown beside it.
function init({ save, recovery, container = document.body, store = storeApi, storage = navigator.storage, memory = safeMemory } = {}) {
  const banner = document.createElement('div');
  banner.className = 'save-banner';
  banner.setAttribute('role', 'alert');
  banner.hidden = true;
  container.prepend(banner);

  const status = () => saveStatusOf(store);
  let fabrics = store.state.fabrics;
  const maybeAsk = makePersistAsker({ storage, memory, initialFabrics: fabrics });
  renderBanner(banner, status(), save, recovery);
  store.onPending?.(() => fillStorageLine(document.getElementById('storage-line'), storage, store));
  store.subscribe((reason) => {
    if (reason === 'save-status') {
      renderBanner(banner, status(), save, recovery);
      // app.js does not redraw the quilt panel for this notice, so a storage line showing there is updated here.
      fillStorageLine(document.getElementById('storage-line'), storage, store);
    } else if (reason === 'fabrics' || reason === 'load' || fabrics !== store.state.fabrics) {
      // A paste can replace the library as part of a single quilt or shapes notice.
      fabrics = store.state.fabrics;
      maybeAsk(fabrics);
    }
  });
}

export const storageStatus = { init, formatBytes, bannerText, replacementWarning, renderBanner, makePersistAsker, storageLine, fillStorageLine };
