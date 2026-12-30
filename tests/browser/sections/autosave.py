"""Immediate reloads of the real editor. Never flush between a pending edit and navigation."""

import json

from common import BOOTED
from sections.fabric import PHOTO
from sections.files_and_storage import (
    FAIL_FIRST_OPEN, IMPORT_AND_SAVE, NO_PICTURE, OPEN_DATABASE, READ_AUTOSAVE, REPO, quilt_file,
)

NAME = "autosave"
TITLE = "#project-name"
CHECKPOINT = "quilt-designer.pending-project"


def reload_editor(page):
    # In the fault cases the user can choose to leave despite a warning.
    def leave(dialog):
        assert dialog.type == "beforeunload"
        dialog.accept()

    page.on("dialog", leave)
    try:
        page.reload()
    finally:
        page.remove_listener("dialog", leave)
    page.wait_for_function(BOOTED)


def resize(run, width):
    field = run.page.locator(run.reach("#q-w"))
    field.fill(str(width))
    field.press("Tab")


def resize_on_reload(run):
    page = run.open_app()
    for path, border_width in [("examples/Mixed-sampler-48.quilt", 8), ("samples/sawtooth-star.quilt", 0)]:
        page.evaluate(IMPORT_AND_SAVE, (REPO / path).read_text())
        saved = page.evaluate(READ_AUTOSAVE)
        for width, rename in [(50, False), (60, True)]:
            resize(run, width)
            name = "Blue top" if rename else saved["project"]["name"]
            if rename:
                page.fill(TITLE, name)
            reload_editor(page)
            status = page.evaluate("() => Q.store.flushPending()")
            actual = page.evaluate(READ_AUTOSAVE)
            saved["project"]["layout"]["centre"]["width"] = width - border_width
            saved["project"]["name"] = name
            run.check(f"autosave: {path} keeps {width} inches and its title across immediate reload",
                      status == {"ok": True} and page.locator(TITLE).input_value() == name
                      and page.evaluate("() => Q.store.state.quilt.width") == width
                      and actual["project"] == saved["project"] and actual["fabrics"] == saved["fabrics"],
                      centre=actual["project"]["layout"]["centre"]["width"], saved_name=actual["project"]["name"])


def rename_on_reload(run):
    page = run.open_app()
    page.evaluate(IMPORT_AND_SAVE, (REPO / "examples/Mixed-sampler-48.quilt").read_text())
    saved = page.evaluate(READ_AUTOSAVE)
    title = page.locator(TITLE)
    for action, typed, expected in [
        ("Tab", "After reset", "After reset"),
        ("Enter", "  Sampler · blue  ", "Sampler · blue"),
        ("focused", "Unfinished name", "Unfinished name"),
        ("focused blank", "   ", "Untitled quilt"),
    ]:
        title.fill(typed)
        if action in ("Tab", "Enter"):
            title.press(action)
        reload_editor(page)
        shown = title.input_value()
        # This flush is in the new document. Check storage as well as the field
        # so form restoration alone cannot make the test pass.
        status = page.evaluate("() => Q.store.flushPending()")
        actual = page.evaluate(READ_AUTOSAVE)
        reload_editor(page)
        run.check(f"autosave: {action} rename survives immediate reload and a second open",
                  shown == title.input_value() == expected and status == {"ok": True}
                  and actual["project"] == {**saved["project"], "name": expected}
                  and actual["fabrics"] == saved["fabrics"] and page.evaluate(READ_AUTOSAVE) == actual,
                  shown=shown, stored=actual["project"]["name"], status=status)


def stale_tab(run):
    first = run.open_app()
    first.evaluate(IMPORT_AND_SAVE, quilt_file("First"))
    first.evaluate(STOP_WRITES)
    resize(run, 24)
    second = run.open_app()
    first.fill(TITLE, "Do not apply to the new revision")
    second.evaluate(IMPORT_AND_SAVE, quilt_file("Second"))
    latest = second.evaluate(READ_AUTOSAVE)
    reload_editor(first)
    first.evaluate("() => Q.store.flushPending()")
    run.check("autosave: a resize and focused name cannot overwrite another tab's replacement on reload",
              first.locator(TITLE).input_value() == "Second" and first.evaluate(READ_AUTOSAVE) == latest
              and first.evaluate("() => Q.store.state.quilt.width") == 12)


def rename_history(run):
    page = run.open_app()
    page.evaluate(IMPORT_AND_SAVE, quilt_file("  Keep spaces  "))
    before = page.evaluate(READ_AUTOSAVE)
    page.focus(TITLE)
    reload_editor(page)
    run.check("autosave: focus without an edit preserves the original name and revision",
              page.evaluate(READ_AUTOSAVE) == before)
    title = page.locator(TITLE)
    title.fill("")
    title.press_sequentially("Blue stars")
    title.press("Enter")
    undo = page.evaluate("""() => {
      Q.store.undo();
      return [Q.store.state.name, Q.store.canUndo(), Q.store.canRedo()];
    }""")
    reload_editor(page)
    run.check("autosave: one undo removes the whole rename even if reload interrupts saving",
              undo == ["  Keep spaces  ", False, True] and title.input_value() == undo[0], undo=undo)
    page.evaluate("""() => {
      Q.store.rename('First');
      Q.store.rename('Latest');
      Q.store.undo();
      Q.store.redo();
    }""")
    reload_editor(page)
    run.check("autosave: rapid renames and redo preserve the final name", title.input_value() == "Latest")
    page.evaluate(IMPORT_AND_SAVE, quilt_file("  Keep spaces  "))
    before = page.evaluate(READ_AUTOSAVE)
    for key in ("End", "x", "Backspace", "Enter"):
        title.press(key)
    reload_editor(page)
    page.evaluate("() => Q.store.flushPending()")
    run.check("autosave: typing then deleting the edit preserves surrounding spaces and revision",
              title.input_value() == "  Keep spaces  " and page.evaluate(READ_AUTOSAVE) == before)


# Prevent a write completing in the outgoing page. This also tests that the
# recovery path works without relying on the browser's navigation speed.
STOP_WRITES = """() => {
  const transaction = IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction = function (names, mode, ...args) {
    if (mode === 'readwrite') throw new DOMException('Save interrupted', 'AbortError');
    return transaction.call(this, names, mode, ...args);
  };
}"""


def interrupted_recovery(run):
    page = run.open_app()
    page.evaluate(IMPORT_AND_SAVE, quilt_file("Original"))
    original = page.evaluate(READ_AUTOSAVE)
    page.evaluate(STOP_WRITES)
    resize(run, 25)
    page.fill(TITLE, "Wide quilt")
    # The first reload can read the checkpoint but cannot commit it. Deny
    # another tab-storage write so a premature removal cannot be hidden.
    with page.add_init_script("(" + STOP_WRITES + ")();"):
        reload_editor(page)
        blocked = page.evaluate("() => Q.store.flushPending()")
        run.check("autosave: failed recovery keeps the complete edit pending and the saved quilt intact",
                  blocked.get("pending") and not blocked["ok"] and page.evaluate(READ_AUTOSAVE) == original
                  and page.locator(TITLE).input_value() == "Wide quilt"
                  and page.evaluate("key => !!sessionStorage.getItem(key)", CHECKPOINT)
                  and page.evaluate("() => Q.store.state.quilt.width") == 25, status=blocked)
        page.evaluate("""() => {
          Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); };
        }""")
    reload_editor(page)
    status = page.evaluate("() => Q.store.flushPending()")
    recovered = page.evaluate(READ_AUTOSAVE)
    retired = page.evaluate("key => sessionStorage.getItem(key) === null", CHECKPOINT)
    reload_editor(page)
    page.evaluate("() => Q.store.flushPending()")
    original["project"]["name"] = "Wide quilt"
    original["project"]["layout"]["centre"]["width"] = 25
    run.check("autosave: only a committed recovery retires the pending design and title",
              retired and status == {"ok": True} and recovered["project"] == original["project"]
              and recovered["revision"] != original["revision"] and page.evaluate(READ_AUTOSAVE) == recovered
              and recovered["fabrics"] == original["fabrics"], status=status)
    # The current task cannot yield to the IDB completion until a newer
    # checkpoint is in place, as could happen after a back/forward restore.
    intact = page.evaluate("""async key => {
      Q.store.rename('Older edit');
      window.dispatchEvent(new PageTransitionEvent('pagehide', {persisted: true}));
      const draft = JSON.parse(sessionStorage.getItem(key));
      if (!draft) return false;
      const newer = JSON.stringify({...draft, id: 'newer', project: {...draft.project, name: 'Newer edit'}});
      sessionStorage.setItem(key, newer);
      const status = await Q.store.flushPending();
      return status.ok && !status.pending && sessionStorage.getItem(key) === newer;
    }""", CHECKPOINT)
    run.check("autosave: a delayed commit cannot retire a newer checkpoint", intact)


def failed_startup(run):
    page = run.open_app()
    page.evaluate(IMPORT_AND_SAVE, quilt_file("Saved"))
    saved = page.evaluate(READ_AUTOSAVE)
    page.evaluate(STOP_WRITES)
    page.fill(TITLE, "First draft")
    page.press(TITLE, "Enter")
    with page.add_init_script(FAIL_FIRST_OPEN):
        reload_editor(page)
        failure = page.evaluate("() => Q.store.saveStatus()")
        untouched = page.evaluate(READ_AUTOSAVE) == saved
    reload_editor(page)
    status = page.evaluate("() => Q.store.flushPending()")
    recovered = page.evaluate(READ_AUTOSAVE)
    run.check("autosave: a failed startup read leaves the pending edit available to the next reload",
              failure.get("reason") == "unavailable" and untouched and status == {"ok": True}
              and page.locator(TITLE).input_value() == "First draft"
              and recovered["project"] == {**saved["project"], "name": "First draft"}
              and recovered["fabrics"] == saved["fabrics"], failure=failure, status=status)


def invalid_checkpoints(run):
    page = run.open_app()
    page.evaluate(IMPORT_AND_SAVE, quilt_file("Saved"))
    saved = page.evaluate(READ_AUTOSAVE)
    candidate = {**saved["project"], "name": "Damaged"}
    for case, project in [
        ("malformed JSON", None),
        ("unreadable project", {**candidate, "layout": None}),
        ("missing fabric", {**candidate, "fabricOrder": ["missing"]}),
        ("missing fabric order", {k: v for k, v in candidate.items() if k != "fabricOrder"}),
        ("duplicate fabric order", {**candidate, "fabricOrder": candidate["fabricOrder"] * 2}),
        ("repaired shape", {**candidate, "shapes": candidate["shapes"] + [
            {"id": "broken", "name": "Broken", "type": "custom", "points": [[0, 0], [1, 1]]},
        ]}),
    ]:
        raw = "{" if project is None else json.dumps({
            "id": "invalid", "revisions": [saved["revision"]], "project": project,
        })
        page.evaluate("([key, raw]) => sessionStorage.setItem(key, raw)", [CHECKPOINT, raw])
        reload_editor(page)
        status = page.evaluate("() => Q.store.flushPending()")
        run.check(f"autosave: a matching checkpoint with {case} cannot replace a valid save",
                  status == {"ok": True} and page.locator(TITLE).input_value() == "Saved"
                  and page.evaluate(READ_AUTOSAVE) == saved, status=status)


def recovery_unavailable(run):
    page = run.open_app()
    page.evaluate(IMPORT_AND_SAVE, quilt_file("Saved"))
    page.evaluate(STOP_WRITES)
    resize(run, 25)
    # Simulate the browser asking whether to leave, with the user choosing
    # to stay. No reliance on the browser's native dialog policy.
    for error in ("SecurityError", "QuotaExceededError"):
        warned = page.evaluate("""error => {
          const original = Storage.prototype.setItem;
          Storage.prototype.setItem = () => { throw new DOMException('Unavailable', error); };
          try {
            return !window.dispatchEvent(new Event('beforeunload', {cancelable: true}));
          } finally {
            Storage.prototype.setItem = original;
          }
        }""", error)
        run.check(f"autosave: warn before leaving after tab storage {error}", warned)
    photo = {**NO_PICTURE, "id": "new-photo", "dataUrl": "data:image/png;base64," + run.js(PHOTO)}
    page.evaluate("photo => { Q.store.addFabric(photo); return Q.store.flushPending(); }", photo)
    warned = page.evaluate("() => !window.dispatchEvent(new Event('beforeunload', {cancelable: true}))")
    tab_data = page.evaluate("() => JSON.stringify(sessionStorage)")
    with page.expect_download() as download:
        page.locator(".save-banner").get_by_role("button", name="Save quilt file").click()
    quilt = json.loads(download.value.path().read_text())
    run.check("autosave: an unsaved photo warns before exit and downloads intact with the latest design",
              warned and "data:image" not in tab_data and quilt["version"] == 3
              and quilt["layout"]["centre"]["width"] == 25 and quilt["fabrics"][-1] == photo)


def aborted_palette(run):
    page = run.open_app()
    page.evaluate("() => Q.store.flushPending()")
    saved = page.evaluate(READ_AUTOSAVE)
    # Throw inside the real transaction, after the project and first fabric
    # have been queued. A fresh reader must still see the original snapshot.
    result = page.evaluate("""async () => {
      const put = IDBObjectStore.prototype.put;
      let project = false, rows = 0;
      IDBObjectStore.prototype.put = function (value, key) {
        if (this.name === 'kv' && key === 'project') project = true;
        if (this.name === 'fabrics' && ++rows === 2) throw new DOMException('Full', 'QuotaExceededError');
        return put.apply(this, arguments);
      };
      try {
        Q.store.addFabric({name: 'Pink', kind: 'color', color: '#ffaacc'}, {commit: false});
        Q.store.addFabric({name: 'Violet', kind: 'color', color: '#bb00bb'});
        const status = await Q.store.flushPending();
        return {status, project, rows};
      } finally {
        IDBObjectStore.prototype.put = put;
      }
    }""")
    untouched = page.evaluate(READ_AUTOSAVE) == saved
    retried = page.evaluate("() => Q.store.flushPending()")
    latest = page.evaluate(READ_AUTOSAVE)
    ids = latest["project"]["fabricOrder"]
    run.check("autosave: an aborted palette write rolls back both stores and retries all changed rows",
              result["project"] and result["rows"] == 2 and result["status"].get("reason") == "quota"
              and result["status"].get("pending") and untouched and retried == {"ok": True}
              and len(ids) == len(saved["fabrics"]) + 2 and sorted(ids) == [f["id"] for f in latest["fabrics"]],
              result=result, retried=retried)


def database_lost_during_decode(run):
    page = run.open_app()
    page.evaluate("""() => {
      Q.store.addFabric({name: 'Unique teal', kind: 'color', color: '#008080'});
      return Q.store.flushPending();
    }""")
    original = page.evaluate(READ_AUTOSAVE)
    with page.add_init_script("""{
      const decode = HTMLImageElement.prototype.decode;
      HTMLImageElement.prototype.decode = function () {
        HTMLImageElement.prototype.decode = decode;
        return new Promise(resolve => { window.resumeDecode = resolve; }).then(() => decode.call(this));
      };
    }"""):
        page.reload()
        page.wait_for_function("() => !!window.resumeDecode")
        page.evaluate("""() => new Promise((resolve, reject) => {
          const request = indexedDB.deleteDatabase('quilt-designer');
          request.onsuccess = () => resolve();
          request.onerror = () => reject(request.error);
        })""")
        page.evaluate("() => window.resumeDecode()")
        page.wait_for_function(BOOTED)
    page.fill(TITLE, "Recovered")
    page.press(TITLE, "Enter")
    status = page.evaluate("() => Q.store.flushPending()")
    saved = page.evaluate(READ_AUTOSAVE)
    reload_editor(page)
    ids = page.evaluate("() => Q.store.state.fabrics.map(f => f.id)")
    run.check("autosave: losing the database during decoding restores every listed fabric on save and reopen",
              status == {"ok": True} and page.evaluate("() => Q.store.saveStatus()") == status
              and saved["project"] == {**original["project"], "name": "Recovered"}
              and saved["fabrics"] == original["fabrics"] and len(ids) == 14
              and ids == saved["project"]["fabricOrder"] and sorted(ids) == [f["id"] for f in saved["fabrics"]],
              status=status, listed=len(saved["project"]["fabricOrder"]), stored=len(saved["fabrics"]), reopened=len(ids))


def undo_sample(run):
    page = run.open_app()
    page.evaluate("() => Q.store.flushPending()")
    saved = page.evaluate(READ_AUTOSAVE)
    page.evaluate(STOP_WRITES)
    page.click("#btn-sample")
    page.press('#sample-dialog [data-sample="pinwheel"]', "Enter")
    page.wait_for_function("() => Q.store.state.pieces.length === 128")
    page.evaluate("() => Q.store.flushPending()")
    page.click("#btn-undo")
    page.wait_for_function("() => Q.store.state.pieces.length === 0")
    page.fill(TITLE, "Name after undo")
    page.press(TITLE, "Enter")
    reload_editor(page)
    status = page.evaluate("() => Q.store.flushPending()")
    recovered = page.evaluate(READ_AUTOSAVE)
    run.check("autosave: Undo of an interrupted sample restores the saved blank quilt's recovery scope",
              status == {"ok": True} and page.locator(TITLE).input_value() == "Name after undo"
              and recovered["project"] == {**saved["project"], "name": "Name after undo"}
              and recovered["fabrics"] == saved["fabrics"], status=status)


def interrupted_saves(run):
    page = run.open_app()
    fabric = {**NO_PICTURE, "dataUrl": "data:image/png;base64," + run.js(PHOTO)}
    page.evaluate(IMPORT_AND_SAVE, quilt_file("Original", fabric=fabric))
    page.evaluate(STOP_WRITES)
    page.fill(TITLE, "Rename with photo")
    # A second reload while the first one is still validating the photo
    # must not lose the name or apply it twice.
    with page.add_init_script("""HTMLImageElement.prototype.decode = () => {
      window.decoding = true;
      return new Promise(() => {});
    };"""):
        page.reload()
        page.wait_for_function("() => window.decoding")
    reload_editor(page)
    page.evaluate("() => Q.store.flushPending()")
    saved = page.evaluate(READ_AUTOSAVE)
    run.check("autosave: a second reload during photo decoding preserves the pending name and photo",
              saved["project"]["name"] == "Rename with photo" and saved["fabrics"] == [fabric])
    page.evaluate(STOP_WRITES)
    page.evaluate("text => Q.store.importProjectFile(text)", quilt_file("Another quilt"))
    page.fill(TITLE, "Never apply to original")
    reload_editor(page)
    page.evaluate("() => Q.store.flushPending()")
    run.check("autosave: an interrupted Open cannot attach the incoming name to the previous quilt",
              page.evaluate(READ_AUTOSAVE) == saved)


def discard_stale_names(run):
    page = run.open_app()
    page.evaluate("() => Q.store.flushPending()")
    original = page.evaluate(READ_AUTOSAVE)
    page.evaluate(STOP_WRITES)
    # A page restored from the browser's back/forward cache can leave twice.
    page.evaluate("""() => {
      Q.store.rename('Discarded');
      window.dispatchEvent(new PageTransitionEvent('pagehide', {persisted: true}));
      Q.store.undo();
    }""")
    reload_editor(page)
    page.evaluate("() => Q.store.flushPending()")
    run.check("autosave: undo retires a pending name from a previous exit",
              page.evaluate(READ_AUTOSAVE) == original)
    page.evaluate(STOP_WRITES)
    page.click("#btn-sample")
    page.click('#sample-dialog [data-sample="pinwheel"]')
    page.wait_for_function("() => Q.store.state.pieces.length === 128")
    reload_editor(page)
    page.evaluate("() => Q.store.flushPending()")
    run.check("autosave: an interrupted sample placement cannot rename the blank quilt",
              page.evaluate(READ_AUTOSAVE) == original)
    page.evaluate("() => { Q.store.rename('Pinwheel'); return Q.store.flushPending(); }")
    named = page.evaluate(READ_AUTOSAVE)
    page.evaluate(STOP_WRITES)
    page.click("#btn-sample")
    page.press('#sample-dialog [data-sample="pinwheel"]', "Enter")
    page.wait_for_function("() => Q.store.state.pieces.length === 128")
    page.fill(TITLE, "New Pinwheel")
    reload_editor(page)
    page.evaluate("() => Q.store.flushPending()")
    run.check("autosave: an interrupted sample with the same title still starts a different design",
              page.evaluate(READ_AUTOSAVE) == named and page.evaluate("() => Q.store.state.pieces.length") == 0)
    page.evaluate(STOP_WRITES)
    page.evaluate("() => Q.store.newProject(true)")
    page.fill(TITLE, "New blank")
    reload_editor(page)
    page.evaluate("() => Q.store.flushPending()")
    run.check("autosave: an interrupted New cannot apply the new title to the saved design",
              page.evaluate(READ_AUTOSAVE) == named)


def unsupported_save(run):
    page = run.open_app()
    page.evaluate(IMPORT_AND_SAVE, quilt_file("Protected"))
    page.evaluate("async () => {" + OPEN_DATABASE + """
      const db = await openDatabase(), t = db.transaction('kv', 'readwrite');
      const kv = t.objectStore('kv'), get = kv.get('project');
      get.onsuccess = () => kv.put({...get.result, version: 99}, 'project');
      await finished(t);
      db.close();
    }""")
    before = page.evaluate(READ_AUTOSAVE)
    reload_editor(page)
    banner = page.locator(".save-banner")
    run.check("autosave: an unsupported browser save explains how to resume without a reload loop",
              "Format 3" in banner.inner_text() and "reload" not in banner.inner_text().lower()
              and not banner.get_by_text("Save quilt file").count())
    with page.expect_file_chooser() as picker:
        banner.get_by_role("button", name="Open file").click()
    picker.value.set_files(str(REPO / "samples/pinwheel.quilt"))
    page.click("dialog[open] [value=no]")
    page.fill(TITLE, "Edit while held")
    reload_editor(page)
    run.check("autosave: cancelling Open and editing while held keeps the protected record",
              page.evaluate(READ_AUTOSAVE) == before and page.locator(TITLE).input_value() == "Untitled quilt")
    banner.get_by_role("button", name="New quilt").click()
    page.click("dialog[open] [value=yes]")
    banner.wait_for(state="hidden")
    page.fill(TITLE, "After reset")
    page.press(TITLE, "Tab")
    reload_editor(page)
    run.check("autosave: New asks before replacing and immediately renaming the blank quilt",
              not banner.is_visible() and page.locator(TITLE).input_value() == "After reset")


def run(run):
    run.isolated_groups(resize_on_reload, rename_on_reload, stale_tab, rename_history, interrupted_recovery,
                        failed_startup, invalid_checkpoints, recovery_unavailable, aborted_palette,
                        database_lost_during_decode, undo_sample, interrupted_saves, discard_stale_names, unsupported_save)
