"""Section storage_reconnect: saving recovers after the browser closes the database, the app lets another tab
upgrade it, and a tab of v0.7.1 left open when this version upgrades the database saves nothing over it.

CDP Storage.clearDataForOrigin clears a file:// page's IndexedDB as it does a web origin's (origin "file://"), so this
section uses the suite's normal file:// page. Every file:// page of one browser context shares that database, so the
v0.7.1 copy, unpacked from git into a temp folder, opens the same one.
"""

import atexit
import shutil
import subprocess
import tarfile
import tempfile
from io import BytesIO
from pathlib import Path

from common import BOOTED

NAME = "storage_reconnect"
PHONE = False

ORIGIN = "file://"

# Renames the quilt as the quilter would, then saves at once. Resolves with the save status.
RENAME_AND_SAVE = """async (name) => {
  Q.store.state.name = name;
  Q.store.commit('change');
  return Q.store.saveNow();
}"""

QUILT = """() => ({ name: Q.store.state.name, fabrics: Q.store.state.fabrics.map((f) => f.id),
  banner: document.querySelector('.save-banner').hidden ? '' : document.querySelector('.save-banner').textContent })"""

# What a later release would do from another tab: open the database at version 3. Resolves with the request's events,
# or notes that it was still waiting after 3 s (blocked by a connection that stayed open).
OPEN_VERSION_3 = """() => new Promise((done) => {
  const events = [];
  const req = indexedDB.open('quilt-designer', 3);
  req.onblocked = () => events.push('blocked');
  req.onsuccess = () => { events.push('success'); req.result.close(); done(events); };
  req.onerror = () => { events.push('error ' + req.error); done(events); };
  setTimeout(() => done(events.concat('still waiting after 3 s')), 3000);
})"""


def cleared_site_data(run):
    before = run.js(RENAME_AND_SAVE, "Before clearing")
    fabrics = run.js(QUILT)["fabrics"]
    cdp = run.context.new_cdp_session(run.page)
    cdp.send("Storage.clearDataForOrigin", {"origin": ORIGIN, "storageTypes": "indexeddb"})
    # The connection's close event follows the clear; the page offers nothing to wait on, so give it the review's 300 ms.
    run.page.wait_for_timeout(300)
    after = run.js(RENAME_AND_SAVE, "After clearing")
    shown = run.js(QUILT)
    run.page.reload()
    run.page.wait_for_function(BOOTED)
    reloaded = run.js(QUILT)
    run.check("storage_reconnect: a save after the site data is cleared succeeds, and the quilt and its fabrics reload",
              before == {"ok": True} and after == {"ok": True} and shown["banner"] == ""
              and reloaded["name"] == "After clearing" and reloaded["fabrics"] == fabrics,
              before=before, after=after, shown=shown, reloaded=reloaded, fabrics=fabrics)


def upgrade_from_another_tab(run):
    # Last, in its own context: once the database is at version 3, the app's own version-2 open fails there.
    context = run.new_context()
    run.open_app(context)
    run.js(RENAME_AND_SAVE, "Open in the old tab")
    other = context.new_page()
    other.goto((run.app_dir / "manifest.webmanifest").as_uri())
    events = other.evaluate(OPEN_VERSION_3)
    run.check("storage_reconnect: another tab's version-3 open is not blocked by the app", events == ["success"],
              events=events)


# The release before file format 2, whose tab can still be open when this version upgrades the database.
OLD_RELEASE = "3d425a1"
REPO = Path(__file__).resolve().parents[3]

# The saved record's version and name, read past the store at whatever version the database is.
READ_RECORD = """() => new Promise((done, fail) => {
  const req = indexedDB.open('quilt-designer');
  req.onerror = () => fail(req.error);
  req.onsuccess = () => {
    const t = req.result.transaction('kv', 'readonly'), got = t.objectStore('kv').get('project');
    t.oncomplete = () => { req.result.close(); done({ version: got.result.version ?? null, name: got.result.name }); };
  };
})"""


def old_release_copy():
    """The shipped files of OLD_RELEASE, unpacked from git into a new temp folder. Returns its index.html's URL."""
    archive = subprocess.run(["git", "-C", str(REPO), "archive", "--format=tar", OLD_RELEASE],
                             check=True, capture_output=True).stdout
    folder = Path(tempfile.mkdtemp(prefix="quilt-old-release-"))
    atexit.register(shutil.rmtree, folder, True)
    with tarfile.open(fileobj=BytesIO(archive)) as tar:
        tar.extractall(folder, filter="data")
    return (folder / "index.html").as_uri()


def old_tab_left_open(run):
    """A v0.7.1 tab saves a Format 1 record; this version opens the database at version 2, holds writes so it never
    overwrites the Format 1 record, and the old tab's next save fails cleanly on the upgraded database version."""
    context = run.new_context()
    old = run.open_app(context, old_release_copy())
    saved_old = old.evaluate(RENAME_AND_SAVE, "Saved by v0.7.1")
    before = old.evaluate(READ_RECORD)
    new = run.open_app(context)
    status = new.evaluate("() => Q.store.saveStatus()")
    new_shown = new.evaluate(QUILT)
    held_record = new.evaluate(READ_RECORD)
    failed = old.evaluate(RENAME_AND_SAVE, "Saved by v0.7.1 again")
    shown = old.evaluate(QUILT)
    after = new.evaluate(READ_RECORD)
    # Cancelling New quilt while unread keeps writesHeld and leaves the v0.7.1 record intact; confirming lifts writesHeld.
    new.click("#btn-new")
    new.wait_for_selector("dialog[open] [value=no]")
    new.click("dialog[open] [value=no]")
    new.wait_for_selector("dialog .confirm-text", state="detached")
    after_cancel_status = new.evaluate("() => Q.store.saveStatus()")
    after_cancel_record = new.evaluate(READ_RECORD)
    new.click("#btn-new")
    new.wait_for_selector("dialog[open] [value=yes]")
    new.click("dialog[open] [value=yes]")
    new.wait_for_selector("dialog .confirm-text", state="detached")
    new.evaluate("() => Q.store.saveNow()")
    after_confirm_status = new.evaluate("() => Q.store.saveStatus()")
    after_confirm_record = new.evaluate(READ_RECORD)
    run.check("storage_reconnect: a v0.7.1 record is held unread with a warning banner without overwriting, the old tab left open "
              "saves nothing, and New quilt asks before lifting the write hold",
              saved_old == {"ok": True} and before == {"version": None, "name": "Saved by v0.7.1"}
              and status.get("ok") is False and status.get("reason") == "unread"
              and new_shown["name"] == "Untitled quilt" and bool(new_shown["banner"])
              and held_record == before
              and failed.get("ok") is False and failed.get("reason") == "unavailable"
              and shown["banner"].startswith("This browser isn't letting the quilt save itself")
              and after == before
              and after_cancel_status.get("ok") is False and after_cancel_status.get("reason") == "unread"
              and after_cancel_record == before
              and after_confirm_status.get("ok") is True and after_confirm_record.get("version") == 2,
              saved_old=saved_old, before=before, status=status, new_shown=new_shown, held_record=held_record,
              failed=failed, shown=shown, after=after,
              after_cancel_status=after_cancel_status, after_cancel_record=after_cancel_record,
              after_confirm_status=after_confirm_status, after_confirm_record=after_confirm_record)


def run(run):
    run.open_app()
    cleared_site_data(run)
    old_tab_left_open(run)
    upgrade_from_another_tab(run)
