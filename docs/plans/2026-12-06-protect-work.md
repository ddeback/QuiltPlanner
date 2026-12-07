# Plan: protect people's work (improvements 1, 2, 4)

Branch `dev-tooling`, after the browser test page (improvement 16) is in. Everything stays browser-only. Every change starts with a failing test in `tests/*.test.js`, run with `tests/run.sh`.

## Shared contract (set before coding)

`js/store.js` owns persistence state; the UI only reads it.

- `Q.store.saveStatus()` returns `{ ok: true }` or `{ ok: false, reason, message }`, where reason is `'unavailable'` (IndexedDB missing or blocked, e.g. some private modes), `'quota'` (`QuotaExceededError`) or `'error'` (anything else). `message` is the browser's error text.
- When the status changes, the store emits `'save-status'` through the existing `subscribe`/`emit`. A later successful save sets it back to `{ ok: true }` and emits again.
- Tests must never touch the real autosave database. Before `store.js` loads, a page may set `window.QUILT_STORE_OPTIONS = { dbName, indexedDB }`. The app sets neither, so it keeps `'quilt-designer'` and `window.indexedDB`.

## Lanes (parallel: different files)

### Lane D: `js/store.js` (items 1 and 4) + `tests/store.test.js`
1. **Save failures are never silent.** `tx()` reports failures, including a transaction `abort` (that's how `QuotaExceededError` arrives, and only `onerror` is handled today) and `db()` returning nothing. Each save updates `saveStatus` per the contract.
4. **Fabric changes are undoable.** `addFabric`, `updateFabric`, `removeFabric` and `moveFabric` each make one undo step. Snapshots keep fabric metadata but not image data (`dataUrl`): images stay in an in-memory map for the session, so undoing a delete brings the photo back. `restore()` rebuilds `state.fabrics`, writes back to IndexedDB fabrics that return or change, deletes ones that disappear, and releases object URLs of removed fabrics. A pattern import (several `addFabric` calls plus pieces) stays one undo step. Loading a file or a new quilt still resets history.

### Lane E: new `js/storage-status.js` (items 1 UI and 2)
- **Banner** while `saveStatus().ok` is false: a plain-language reason and a *Save quilt file* button (the same action as `#btn-save`). It hides again when saving recovers.
- **Keep the data:** call `navigator.storage.persist()` once, the first time an image fabric is in the library after the user has added one (not at boot). Remember that it has asked (localStorage) so it doesn't nag. Skip quietly where the API is missing.
- **Storage line** in the Quilt inspector: usage from `navigator.storage.estimate()` and whether storage is kept (`persisted()`), e.g. "Saved in this browser · 14 MB · kept safe" or "· may be cleared by the browser".
- Wire-up: `<script>` tag in `index.html` (after store.js, before app.js), `CORE` in `sw.js`, an init call in `app.js` boot, the README project layout. Pure logic (byte formatting, when to ask) gets tests with `navigator.storage` stubbed.

## Done when
All five checks in `CLAUDE.md` pass, each new test was seen failing first, and a manual pass in a real browser shows the banner (forced by a failing stub), the storage line, and undo/redo of add, edit, reorder and delete fabric with the photo restored.
