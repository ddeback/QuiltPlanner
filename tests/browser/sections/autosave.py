"""Immediate reloads of the real editor. Never flush between a rename and navigation."""

from common import BOOTED
from sections.fabric import PHOTO
from sections.files_and_storage import IMPORT_AND_SAVE, NO_PICTURE, OPEN_DATABASE, READ_AUTOSAVE, REPO, quilt_file

NAME = "autosave"
TITLE = "#project-name"


def reload_editor(page):
    page.reload()
    page.wait_for_function(BOOTED)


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
    second = run.open_app()
    first.fill(TITLE, "Do not apply to the new revision")
    second.evaluate(IMPORT_AND_SAVE, quilt_file("Second"))
    latest = second.evaluate(READ_AUTOSAVE)
    reload_editor(first)
    first.evaluate("() => Q.store.flushPending()")
    run.check("autosave: a focused name cannot overwrite another tab's replacement on reload",
              first.locator(TITLE).input_value() == "Second" and first.evaluate(READ_AUTOSAVE) == latest)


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


# Prevent a write completing in the outgoing page. This also tests that the
# recovery path works without relying on the browser's navigation speed.
STOP_WRITES = """() => {
  const transaction = IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction = function (names, mode, ...args) {
    if (mode === 'readwrite') throw new DOMException('Save interrupted', 'AbortError');
    return transaction.call(this, names, mode, ...args);
  };
}"""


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
    run.isolated_groups(rename_on_reload, stale_tab, rename_history, interrupted_saves, discard_stale_names, unsupported_save)
