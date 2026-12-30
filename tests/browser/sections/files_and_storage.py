"""Section files_and_storage: .quilt open/repair safety, Import pattern frame drags, and IndexedDB reconnect/upgrade."""

import json
import subprocess
import tarfile
from io import BytesIO
from pathlib import Path
from urllib.parse import urljoin

from playwright.sync_api import TimeoutError as PlaywrightTimeoutError

from common import BOOTED
from page_state import CLEAR_TOAST, CONFIRM_GONE, FINISH_READ, HOLD_READ, NOTICE_AND_QUILT, TWO_FRAMES
from sections.block_library import FILE, open_library
from canvas_driver import LOG_EVENTS, LOG_POINTER, MIDDLE, POINTER_MOVED_TO, open_touch_app, release
from sections.fabric import PHOTO, open_fabric_edit
from sections.shapes import IMPORT_LINE, open_import_with_picture

NAME = "files_and_storage"
PHONE = False


# ============================================================ quilt_file_safety

UNREADABLE = "This file holds a piece, shape or fabric that cannot be read."

# Each payload sets window.__ran when its markup runs; a drawn <img src="x"> is markup that reached the page.
RUN = 'window.__ran=1'
FABRIC_COLOUR = f'red"><img src=x onerror="{RUN}">'
SEAM_COLOUR = f'#000" onload="{RUN}"><img src=x onerror="{RUN}">'
BACKGROUND = '#fff" onload="x'
PIECE_ID = f'p"><img src=x onerror="{RUN}">'

# Opens a project through the store, as the Open button does, with the given colours and first piece id, after
# clearing window.__ran. Returns the error message when the store refuses it, else null.
OPEN_CRAFTED = """([fabricColour, seamColour, background, pieceId]) => {
  const shape = { id: 'sq', name: 'Square', type: 'square', params: { size: 3 }, points: Q.geo.buildShape('square', { size: 3 }) };
  const piece = (id, x, fabricId) => ({ id, shapeId: 'sq', x, y: 1.5, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId, fill: {} });
  const file = { app: 'quilt-designer', version: 3, name: 'Crafted', quilt: { background, seamColor: seamColour, seams: true },
    shapes: [{ id: 'sq', name: 'Square', type: 'square', params: { size: 3 } }],
    fabrics: [{ id: 'evil', name: 'Evil', kind: 'color', color: fabricColour }], blocks: [],
    layout: { centre: { width: 12, height: 12, pieces: [piece(pieceId, 1.5, 'evil'), piece('p2', 4.5, 'evil')], grids: [] }, borders: [] },
    order: [pieceId, 'p2'] };
  delete window.__ran;
  try {
    Q.store.importProjectFile(JSON.stringify(file));
    return null;
  } catch (err) {
    return err.message;
  }
}"""

LOOK = """() => ({ ran: window.__ran === 1, imgs: document.querySelectorAll('img[src="x"]').length,
  pieces: document.querySelectorAll('#stage .piece').length, name: Q.store.state.name,
  fills: [...document.querySelectorAll('#stage .piece path')].map((p) => p.getAttribute('fill')),
  stroke: (document.querySelector('#stage .piece path') || { getAttribute: () => null }).getAttribute('stroke') })"""

# Writes the payloads straight into the open quilt, past the open-time checks, so only the escape where each value is
# written into markup keeps it from running; then redraws the canvas and the inspector, which shows the seam colour.
PLANT = """([fabricColour, seamColour, pieceId]) => {
  const s = Q.store.state;
  delete window.__ran;
  Object.assign(s.quilt, { seamColor: seamColour, seams: true });
  // Published fabrics are frozen. Replace the record so the renderer
  // actually receives the test value even with an indexed library.
  s.fabrics = s.fabrics.with(0, { ...s.fabrics[0], color: fabricColour });
  s.pieces[0].id = pieceId;
  Q.editor.setSelection([]);
  Q.store.emit('quilt');
  return document.querySelector('#q-seam-color span').textContent === '#bdbdbd';
}"""
# Selecting the piece redraws the inspector with its fabric's colour.
SELECT = """([pieceId, fabricColour]) => {
  Q.editor.setSelection([pieceId]);
  return document.querySelector('#inspector .current-fabric span').textContent === fabricColour;
}"""
# A drawn <img src=x> has failed to load, and so fired its onerror, once it is complete: the error event fires in the
# same task that marks it broken. With none drawn there is nothing left to run.
IMAGES_SETTLED = """() => [...document.querySelectorAll('img[src="x"]')]
  .every((img) => !(img instanceof HTMLImageElement) || img.complete)"""
# Markup that ran can break the piece's own element, so each part may be missing.
DRAWN = """(pieceId) => { const piece = document.querySelector('#stage .piece'), path = piece && piece.querySelector('path');
  return { pieceId: !!piece && piece.dataset.id === pieceId, stroke: path && path.getAttribute('stroke') }; }"""


def safe_colours(run):
    refused = run.js(OPEN_CRAFTED, [FABRIC_COLOUR, SEAM_COLOUR, BACKGROUND, "p1"])
    run.page.wait_for_timeout(300)  # the store draws as it opens; an injected <img src=x> fails to load and fires onerror within this
    look = run.js(LOOK)
    run.check("quilt_file_safety: colours carrying markup open repaired, drawn, and run nothing",
              refused is None and not look["ran"] and look["imgs"] == 0 and look["pieces"] == 2
              and look["fills"] == ["#bdbdbd", "#bdbdbd"] and look["stroke"] == "#2b2b2b",
              refused=refused, look=look)


def unreadable_id(run):
    refused = run.js(OPEN_CRAFTED, ["#123456", "#2b2b2b", "#ffffff", PIECE_ID])
    run.page.wait_for_timeout(300)
    look = run.js(LOOK)
    run.check("quilt_file_safety: a piece id carrying markup is refused, runs nothing, and leaves the open quilt",
              refused == UNREADABLE and not look["ran"] and look["imgs"] == 0 and look["pieces"] == 2
              and look["name"] == "Crafted",
              refused=refused, look=look)


SQUARE = [[0, 0], [3, 0], [3, 3], [0, 3]]
COLOUR_FABRIC = {"id": "c1", "name": "Plain", "kind": "color", "color": "#123456"}
NO_PICTURE = {"id": "c1", "name": "No picture", "kind": "image", "widthIn": 8, "imgW": 1, "imgH": 1}


def quilt_file(name, points=SQUARE, fabric=COLOUR_FABRIC):
    """Make a single square patch, optionally adding a damaged drawn shape."""
    shapes = [{"id": "sq", "name": "Square", "type": "square", "params": {"size": 3}}]
    if points != SQUARE:
        shapes.append({"id": "bad_drawn", "name": "Broken", "type": "custom", "params": None, "points": points})
    piece = {"id": "p1", "shapeId": "sq", "x": 1.5, "y": 1.5, "rotation": 0, "flipX": 1, "flipY": 1, "scale": 1,
             "fabricId": fabric["id"], "fill": {}}
    return json.dumps({"app": "quilt-designer", "version": 3, "name": name, "quilt": {}, "locked": False,
                       "shapes": shapes, "fabrics": [fabric], "blocks": [],
                       "layout": {"centre": {"width": 12, "height": 12, "pieces": [piece], "grids": []}, "borders": []},
                       "order": ["p1"]})


# A refusal can toast without changing the project. A repair notice can
# match the previous quilt's notice until the new file finishes decoding.
SAYS = """([text, previous]) => document.querySelector('#toast').textContent.includes(text)
    || (Q.store.projectGeneration() !== previous && document.querySelector('#notice-text')?.textContent.includes(text))"""


def open_file(run, text, said):
    """Opens a .quilt file with the Open button's file input, as a quilter does, waits until the toast or the notice
    says `said`, and returns what each says."""
    run.js(CLEAR_TOAST)
    previous = run.js("() => Q.store.projectGeneration()")
    run.page.set_input_files("#open-input", files=[{"name": "file.quilt", "mimeType": "application/json",
                                                    "buffer": text.encode()}])
    run.wait_until(SAYS, arg=[said, previous])
    return {"toast": run.toast(), "notice": run.notice()}


def superseded_file_reads(run):
    """Hold a read until a later Open or New has taken effect. No clock or large file needed."""
    def hold_read():
        run.js(HOLD_READ, "text")
        run.page.set_input_files("#open-input", {"name": "first.quilt", "mimeType": "application/json",
                                                  "buffer": quilt_file("First").encode()})

    hold_read()
    open_file(run, quilt_file("Second"), "Opened")
    run.page.fill("#project-name", "Edited second quilt")
    run.page.keyboard.press("Enter")
    before = run.js("() => Q.store.exportProjectFile()")
    run.js(FINISH_READ, False)
    run.js(TWO_FRAMES)
    run.check("files: finishing an older Open preserves the newer quilt, its edits and undo",
              run.js("() => Q.store.exportProjectFile()") == before and run.js("() => Q.store.canUndo()")
              and run.toast() == "Opened “Second”")
    run.js("() => Q.store.undo()")
    run.check("files: the newer project survives undo and reopening", run.save_and_reopen()["ok"]
              and run.js("() => Q.store.state.name") == "Second")

    hold_read()
    run.page.dispatch_event("#open-input", "cancel")
    run.js(FINISH_READ, False)
    run.js(TWO_FRAMES)
    run.check("files: cancelling a new picker supersedes an unfinished Open",
              run.js("() => Q.store.state.name") == "Second")

    hold_read()
    run.js("() => Q.store.newProject(true)")
    run.js(CLEAR_TOAST)
    run.js(FINISH_READ, True)
    run.js(TWO_FRAMES)
    run.check("files: a superseded error stays out of the new quilt", not run.toast() and not run.state()["pieces"])


def hold_open(run, incoming, method):
    run.js("() => { delete window.finishRead; }")
    run.js(HOLD_READ, method)
    run.page.set_input_files("#open-input", {"name": "incoming.quilt", "mimeType": "application/json", "buffer": incoming})
    run.page.wait_for_function("() => !!window.finishRead")


def edits_during_open(run):
    page = run.page
    photo = {**NO_PICTURE, "dataUrl": "data:image/png;base64," + run.js(PHOTO)}
    incoming = quilt_file("Incoming", fabric=photo).encode()
    prompt = page.locator("dialog[open] .confirm-text")

    def keep_edit(label, history):
        before = run.js(FILE)
        saved = run.js("() => Q.store.flushPending()")
        run.js(FINISH_READ, False)
        prompt.wait_for()
        cancel = page.locator("dialog[open] [value=no]")
        focused = cancel.evaluate("button => button === document.activeElement")
        cancel.click()
        run.wait_until(CONFIRM_GONE)
        run.check(f"files: cancelling Open keeps the saved {label} and history",
                  saved["ok"] and focused and run.js(FILE) == before
                  and run.js("() => [Q.store.canUndo(), Q.store.canRedo()]") == history)

    open_file(run, quilt_file("Original"), "Opened")
    hold_open(run, incoming, "decode")
    page.fill("#project-name", "My work")
    page.keyboard.press("Enter")
    keep_edit("rename", [True, False])
    hold_open(run, incoming, "text")
    run.click("#btn-undo")
    keep_edit("Undo", [False, True])
    hold_open(run, incoming, "text")
    run.js("() => Q.store.setGuideState({cutDone: {'c1|binding|2.5|0.25': 1}})")
    keep_edit("cutting progress", [False, True])
    before = run.js(FILE)
    page.reload()
    page.wait_for_function(BOOTED)
    run.check("files: the retained quilt and progress survive reload",
              run.js(FILE) == before and json.loads(before)["quilt"]["cutDone"] == {"c1|binding|2.5|0.25": 1})

    hold_open(run, incoming, "text")
    run.js("() => Q.store.setCuttingSettings({seamAllowance: 0.375})")
    run.js(FINISH_READ, False)
    prompt.wait_for()
    run.js("() => Q.store.setGuideState({cutDone: {'c1|binding|2.5|0.25': 2}})")
    current = run.js(FILE)
    page.click("dialog[open] [value=yes]")
    run.wait_until(CONFIRM_GONE)
    run.check("files: the replacement decision only covers changes made before the question",
              run.js(FILE) == current and "quilt changed again" in run.toast())

    hold_open(run, incoming, "text")
    run.js("() => Q.store.setCuttingSettings({seamAllowance: 0.5})")
    run.js(FINISH_READ, False)
    prompt.wait_for()
    page.click("dialog[open] [value=yes]")
    page.wait_for_function("() => Q.store.state.name === 'Incoming'")
    run.check("files: explicitly accepting Open after a preference change replaces the quilt",
              not run.js("() => Q.store.canUndo()") and run.save_and_reopen()["ok"]
              and run.js("() => Q.store.state.name") == "Incoming")


def pending_fields_during_open(run):
    """Finish the read while the outgoing edit still has focus. Both files use the same fabric ID."""
    photo = {**NO_PICTURE, "dataUrl": "data:image/png;base64," + run.js(PHOTO)}
    incoming = json.loads(quilt_file("Incoming", fabric=photo))
    incoming["layout"]["centre"]["width"] = 49
    values = """() => { const { name, quilt } = Q.store.state;
      return [name, quilt.width, Q.cutPlan.settings(quilt).copies, quilt.onHand?.c1?.amount || 0]; }"""
    cases = [("#q-w", "width", "22", [22, 1, 0]),
             ("#cg-copies", "Make", "7", [12, 7, 0]),
             ("[data-have=c1]", "on hand", "7", [12, 1, 7])]
    for selector, label, value, retained in cases:
        for accept in (False, True):
            page = run.page
            run.js("text => Q.store.importProjectFile(text)", quilt_file("Outgoing"))
            hold_open(run, json.dumps(incoming).encode(), "decode")
            if selector != "#q-w":
                page.click("#btn-cutting")
            page.fill(selector, value)
            run.js("() => { window.previousField = document.activeElement; }")
            run.js(FINISH_READ, False)
            page.locator("dialog[open] .confirm-text").wait_for()
            committed = run.js(values)
            page.click("dialog[open] [value=yes]" if accept else "dialog[open] [value=no]")
            run.wait_until(CONFIRM_GONE)
            page.keyboard.press("Tab")
            if accept:
                run.js("""() => { previousField.value = '27';
                  previousField.dispatchEvent(new Event('change', { bubbles: true })); }""")
            expected = ["Incoming", 49, 1, 0] if accept else ["Outgoing", *retained]
            actual = run.js(values)
            undo = run.js("() => Q.store.canUndo()")
            if not accept and selector == "#q-w":
                history = run.js("""() => {
                  const { store } = Q;
                  return [store.undo().applied, store.state.quilt.width, store.redo().applied, store.state.quilt.width];
                }""")
                run.check("files: cancelling Open leaves the completed width as one undoable edit",
                          history == [True, 12, True, 22], history=history)
            saved = run.save_and_reopen()
            action = "accept" if accept else "cancel"
            run.check(f"files: {action} Open with unfinished {label} keeps the correct project through Tab and reload",
                      committed == ["Outgoing", *retained] and actual == expected and undo == (not accept and selector == "#q-w")
                      and saved["ok"] and run.js(values) == expected, actual=actual, committed=committed)


def held_new(run):
    open_file(run, quilt_file("Saved work"), "Opened")
    before = run.js(FILE)
    run.save_and_reopen()
    page = run.page
    page.focus("#btn-new")
    page.keyboard.down("Enter")
    cancel = page.locator("dialog[open] [value=no]")
    cancel.wait_for()
    page.keyboard.down("Enter")
    page.keyboard.up("Enter")
    run.check("files: holding Enter on New leaves the confirmation open on Cancel",
              cancel.is_visible() and cancel.evaluate("button => button === document.activeElement") and run.js(FILE) == before)
    page.keyboard.press("Enter")
    run.wait_until(CONFIRM_GONE)
    run.check("files: a fresh Enter on Cancel preserves the autosave",
              run.save_and_reopen()["ok"] and run.js(FILE) == before)
    page = run.page
    page.locator("#btn-new").press("Enter")
    page.keyboard.press("Tab")
    page.keyboard.press("Enter")
    run.wait_until(CONFIRM_GONE)
    run.check("files: a deliberate keyboard choice of Start new persists a blank quilt",
              run.save_and_reopen()["ok"] and not run.state()["pieces"] and not run.js("() => Q.store.canUndo()"))


REPAIRED = "Opened with repairs"
LIBRARY = """() => { const s = Q.store.state; return { name: s.name,
  pieces: s.pieces.map((p) => [p.id, p.shapeId, p.fabricId]), shapes: s.shapes.map((sh) => [sh.id, sh.points]),
  fabrics: s.fabrics.map((f) => ({ ...f })), drawn: document.querySelectorAll('#stage .piece').length }; }"""


def repaired_library(run):
    kept = open_file(run, quilt_file("Kept"), "Opened")
    garbled = open_file(run, quilt_file("Garbled", points=[[0, 0], [1, 1]]), REPAIRED)
    after_garbled = run.js(LIBRARY)
    unpictured = open_file(run, quilt_file("Unpictured", fabric=NO_PICTURE), REPAIRED)
    after_unpictured = run.js(LIBRARY)
    run.js("() => Q.store.saveNow()")
    run.page.reload()
    booted = run.wait_until(BOOTED, 10000)
    reloaded = run.js(LIBRARY) if booted else None
    start_notice = run.notice() if booted else None
    grey = {"id": "c1", "name": "No picture", "kind": "color", "color": "#bdbdbd"}
    run.check("quilt_file_safety: a file with a garbled drawn outline opens with the bad shape removed, one with a picture fabric "
              "that has no picture opens with it grey, each says so in the notice, a plain one in a toast, and the app "
              "starts with it after a reload",
              kept == {"toast": "Opened “Kept”", "notice": ""}
              and garbled == {"toast": "", "notice": f"{REPAIRED}: 1 shape removed"}
              and after_garbled["name"] == "Garbled" and after_garbled["shapes"] == [["sq", SQUARE]]
              and after_garbled["drawn"] == 1
              and unpictured == {"toast": "", "notice": f"{REPAIRED}: 1 picture missing (now grey)"}
              and after_unpictured["fabrics"] == [grey] and after_unpictured["pieces"] == [["p1", "sq", "c1"]]
              and after_unpictured["drawn"] == 1 and reloaded == after_unpictured and start_notice == "",
              kept=kept, garbled=garbled, after_garbled=after_garbled, unpictured=unpictured,
              after_unpictured=after_unpictured, booted=booted, reloaded=reloaded, start_notice=start_notice)


# One inch inside the first Navy square, away from seams and the edges of the print tile.
NINE_PATCH_PIXEL = """async () => {
  const canvas = await Q.exporter.renderCanvas({ dpi: 10 });
  return [...canvas.getContext('2d').getImageData(10, 10, 1, 1).data];
}"""


def damaged_picture(run):
    project = json.loads((REPO / "samples" / "nine-patch.quilt").read_text())
    navy = next(f for f in project["fabrics"] if f["id"] == "fabric-navy")
    del navy["color"]
    navy.update(kind="image", imgW=30, imgH=20, widthIn=6, dataUrl="data:image/png;base64," + run.js(PHOTO))
    opened = open_file(run, json.dumps(project), "Opened")
    pixel = run.js(NINE_PATCH_PIXEL)
    run.check("files: a valid Nine Patch print opens without repairs and exports its blue pixels",
              not opened["notice"] and pixel == [21, 67, 96, 255], opened=opened, pixel=pixel)

    # Let a newer Open finish while the first file is still decoding.
    run.js("() => { delete window.finishRead; }")
    run.js(HOLD_READ, "decode")
    run.page.set_input_files("#open-input", {"name": "late.quilt", "mimeType": "application/json",
                                             "buffer": json.dumps(project).encode()})
    run.wait_until("() => !!window.finishRead")
    open_file(run, quilt_file("Newer quilt"), "Newer quilt")
    newer = run.js(FILE)
    run.js(FINISH_READ, False)
    run.js(TWO_FRAMES)
    run.check("files: a late image decode cannot publish a superseded project",
              run.js(FILE) == newer and run.toast() == "Opened “Newer quilt”")

    # Fail one valid decode, then recover it from the same bytes in the editor.
    run.js("""() => {
      const proto = HTMLImageElement.prototype, decode = proto.decode;
      proto.decode = async function () {
        proto.decode = decode;
        throw new DOMException('Blocked', 'EncodingError');
      };
    }""")
    placeholder = open_file(run, json.dumps(project), "Opened with 1 photo")
    first_fill = """() => document.querySelector('#stage .pieces .piece path').getAttribute('fill')"""
    grey = run.js(first_fill)
    saved = run.js(FILE)
    run.click("[data-side-tab=fabrics]")
    open_fabric_edit(run, 1)
    run.click("#fabric-retry")
    run.wait_until("() => document.querySelector('#fabric-unavailable').hidden")
    run.page.keyboard.press("Escape")
    run.check("files: a blocked photo shows grey and retry restores the blue patch without editing the file",
              "Edit the fabric to retry" in placeholder["notice"] and grey == "#bdbdbd"
              and json.loads(saved)["fabrics"] == project["fabrics"] and run.js(FILE) == saved
              and not run.js("() => Q.store.canUndo()") and run.js(first_fill).startswith("url(")
              and run.js(NINE_PATCH_PIXEL) == pixel, placeholder=placeholder, grey=grey)

    # Valid base64 and PNG signature, but no image beyond the eight-byte header.
    navy["dataUrl"] = "data:image/png;base64,iVBORw0KGgo="
    broken = json.dumps(project)
    before = run.js(FILE)
    open_library(run)
    run.page.set_input_files("#bl-file", {"name": "broken.quilt", "mimeType": "application/json",
                                          "buffer": broken.encode()})
    run.wait_until("() => document.querySelector('#bl-status.error, #block-library[data-source=import]')")
    status = run.page.inner_text("#bl-status")
    run.check("files: library import refuses a truncated PNG and preserves the open quilt",
              "photo is unavailable" in status and run.js(FILE) == before
              and run.page.get_attribute("#block-library", "data-source") == "samples", status=status)
    run.page.keyboard.press("Escape")

    unavailable = open_file(run, broken, "Opened with 1 photo")
    fabric = run.js("() => Q.store.state.fabrics.find(f => f.id === 'fabric-navy')")
    error = run.js("""async () => {
      try { await Q.exporter.renderCanvas({ dpi: 10 }); } catch (e) { return e.message; }
    }""")
    run.check("files: Open preserves the truncated PNG and avoids exporting a misleading grey patch",
              fabric == navy and run.js(first_fill) == "#bdbdbd" and "Navy” is unavailable" in (error or ""),
              unavailable=unavailable, fabric=fabric, error=error)


def inaccessible_photo(run):
    page = run.page
    photo = {**NO_PICTURE, "dataUrl": "data:image/png;base64,YWJj"}
    open_file(run, quilt_file("Photograph", fabric=photo), "Opened with 1 photo")
    page.wait_for_function("() => Q.store.state.name === 'Photograph' && Q.store.pictureUnavailable('c1')")
    before = run.js(FILE)
    run.js("() => Q.editor.selectAll()")
    run.click("#s-save-block")
    page.fill("#bl-title", "Photograph")
    run.click("#bl-save")
    page.locator("#bl-status.error").wait_for()
    error = page.inner_text("#bl-status")
    run.check("files: My blocks refuses a selection with an unavailable photo before writing it",
              "photo is unavailable" in error and page.is_enabled("#bl-save")
              and run.js("() => Q.savedBlocks.list()") == [] and run.js(FILE) == before, error=error)

    # Simulate a row committed by an older build, using the picker’s exact file.
    with page.expect_download() as original:
        run.click("#bl-download")
    text = original.value.path().read_text()
    page.keyboard.press("Escape")
    run.js("async text => {" + OPEN_DATABASE + """
      const db = await openDatabase('quilt-designer-blocks');
      const t = db.transaction('blocks', 'readwrite');
      t.objectStore('blocks').add({name: 'Photograph', text});
      await finished(t);
      db.close();
    }""", text)
    open_library(run)
    run.click("#bl-saved")
    page.locator("#block-library[data-source=saved] .bl-card").filter(has_text="Photograph").click()
    with page.expect_download() as recovered:
        run.click("#bl-download")
    run.check("files: an unreadable saved block offers its intact file and cannot be placed",
              recovered.value.path().read_text() == text and not page.is_visible("#bl-place")
              and not page.is_visible("#bl-arrange") and run.js("async () => (await Q.blockPicker.savedEntries()).entries.length") == 0)
    run.click("#bl-remove")
    run.click("dialog[open] [value=yes]")
    page.locator("#bl-cards .bl-card").wait_for(state="detached")
    run.check("files: an unreadable block can be removed without changing the quilt",
              run.js("() => Q.savedBlocks.list()") == [] and run.js(FILE) == before)
    page.keyboard.press("Escape")


# Read or write stored records directly, leaving the database version unchanged.
OPEN_DATABASE = """const openDatabase = (name = 'quilt-designer') => new Promise((ok, fail) => {
    const req = indexedDB.open(name);
    req.onsuccess = () => ok(req.result);
    req.onerror = () => fail(req.error);
  });
  const finished = (t) => new Promise((ok, fail) => { t.oncomplete = ok; t.onabort = () => fail(t.error); });"""
# Replaces the stored quilt with one holding a square whose outline is null, a drawn shape with no outline (a piece of
# each) and a picture fabric with no picture, as an older release or a damaged disk might leave it. It is at the current
# starting level, so the start-up repairs it and adds no shapes.
STORE_DAMAGED = "async () => {" + OPEN_DATABASE + """
  await Q.store.saveNow();
  const db = await openDatabase();
  const t = db.transaction(['kv', 'fabrics'], 'readwrite');
  const piece = (id, shapeId, x) => ({ id, shapeId, x, y: 1.5, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: 'c1', fill: {} });
  t.objectStore('kv').put({ version: 3, name: 'Damaged', quilt: {}, locked: false, fabricOrder: ['c1'],
    shapes: [{ id: 'sq', name: 'Square', type: 'square', params: { size: 3 } },
      { id: 'drawn', name: 'Drawn', type: 'custom', params: null, points: null }],
    blocks: [], layout: { centre: { width: 12, height: 12, pieces: [piece('p1', 'sq', 1.5), piece('p2', 'drawn', 4.5)], grids: [] }, borders: [] },
    order: ['p1', 'p2'], starterLevel: 1 }, 'project');
  t.objectStore('fabrics').clear();
  t.objectStore('fabrics').put({ id: 'c1', name: 'No picture', kind: 'image', widthIn: 8, imgW: 1, imgH: 1 });
  await finished(t);
  db.close();
}"""
# The stored shapes, each as [id, type, sizes, whether it holds points], and the fabric records, read past the store.
READ_STORED = "async () => {" + OPEN_DATABASE + """
  const db = await openDatabase();
  const t = db.transaction(['kv', 'fabrics'], 'readonly');
  const project = t.objectStore('kv').get('project'), fabrics = t.objectStore('fabrics').getAll();
  await finished(t);
  db.close();
  return { shapes: project.result.shapes.map((sh) => [sh.id, sh.type, sh.params, 'points' in sh]), fabrics: fabrics.result };
}"""


def repaired_at_start_up(run):
    run.js(STORE_DAMAGED)
    run.page.reload()
    booted = run.wait_until(BOOTED, 10000)
    started = run.js(LIBRARY) if booted else None
    start_notice = run.notice() if booted else None
    written = run.js(READ_STORED) if booted else None
    run.page.reload()
    rebooted = run.wait_until(BOOTED, 10000)
    restarted = run.js(LIBRARY) if rebooted else None
    restart_notice = run.notice() if rebooted else None
    grey = {"id": "c1", "name": "No picture", "kind": "color", "color": "#bdbdbd"}
    run.check("quilt_file_safety: a stored quilt with a shape that has no outline and a picture fabric with no picture "
              "starts repaired with a notice, is written back, and starts again with no notice",
              booted and started["name"] == "Damaged" and started["shapes"] == [["sq", SQUARE]]
              and started["fabrics"] == [grey] and started["pieces"] == [["p1", "sq", "c1"], ["p2", "drawn", "c1"]]
              and started["drawn"] == 1
              and start_notice == f"{REPAIRED}: 1 shape removed, 1 picture missing (now grey)"
              and written == {"shapes": [["sq", "square", {"size": 3}, False]], "fabrics": [grey]}
              and rebooted and restarted == started and restart_notice == "",
              booted=booted, started=started, start_notice=start_notice, written=written, rebooted=rebooted,
              restarted=restarted, restart_notice=restart_notice)


FAR_PIECE_FILE = json.dumps({
    "app": "quilt-designer", "version": 3, "quilt": {}, "locked": False,
    "shapes": [{"id": "s1", "name": "sq", "type": "custom", "params": None, "points": [[0, 0], [1, 0], [1, 1], [0, 1]]}],
    "fabrics": [], "blocks": [],
    "layout": {"centre": {"width": 36, "height": 36, "grids": [],
                          "pieces": [{"id": "p1", "shapeId": "s1", "x": 0, "y": 0}, {"id": "p2", "shapeId": "s1", "x": 3, "y": 3},
                                     {"id": "p3", "shapeId": "s1", "x": 1e17, "y": 0}]}, "borders": []},
    "order": ["p1", "p2", "p3"]})
OPEN_THROUGH_STORE = """(text) => { Q.store.importProjectFile(text);
  return { x: Q.store.state.pieces.find((p) => p.id === 'p3').x, putBack: Q.store.lastRepairs().piecesPutBack }; }"""


def far_piece_put_back(run):
    opened = run.js(OPEN_THROUGH_STORE, FAR_PIECE_FILE)
    run.check("quilt_file_safety: a piece placed past 100,000″ opens at 0 and is counted",
              opened == {"x": 0, "putBack": 1}, opened=opened)
    said = open_file(run, FAR_PIECE_FILE, REPAIRED)
    run.check("quilt_file_safety: opening it says the piece was put back, in the notice",
              said == {"toast": "", "notice": f"{REPAIRED}: 1 piece put back"}, said=said)


NAME_BOX = "() => document.querySelector('#project-name').value"


def named_5_saves_untitled(run):
    run.js("(text) => Q.store.importProjectFile(text)", quilt_file(5))
    shown = run.js(NAME_BOX)
    target = run.reach("#btn-save")
    try:
        with run.page.expect_download(timeout=5000) as download:
            run.page.click(target)
        suggested = download.value.suggested_filename
    except PlaywrightTimeoutError:
        suggested = None
    run.check("quilt_file_safety: a quilt file named 5 saves as Untitled quilt",
              shown == "Untitled quilt" and suggested == "Untitled quilt.quilt",
              name_box=shown, suggested=suggested)


NEW_FIVE = ["45° diamond", "30° diamond", "Half diamond", "Quarter diamond", "Half hexagon"]
# The twelve starting shapes as v0.3.0 stored them, as [name, type, sizes]: the store tests' OLD_LIBRARY.
OLD_LIBRARY = [
    ["Square", "square", {"size": 3}],
    ["Rectangle", "rectangle", {"w": 6, "h": 3}],
    ["Half-square triangle", "hst", {"size": 3}],
    ["Quarter-square triangle", "qst", {"size": 6}],
    ["Flying geese", "isoTriangle", {"w": 6, "h": 3}],
    ["Equilateral triangle", "equilateral", {"size": 4}],
    ["60° diamond", "diamond", {"w": 2, "h": 3.4641}],
    ["Hexagon", "hexagon", {"side": 2}],
    ["Parallelogram", "parallelogram", {"w": 4, "h": 2, "slant": 2}],
    ["Quarter circle", "quarterCircle", {"r": 3}],
    ["Drunkard's path", "drunkardsPath", {"size": 3, "r": 2}],
    ["Octagon", "octagon", {"side": 1.25}],
]
OLD_NAMES = [name for name, _, _ in OLD_LIBRARY]
# Every new outline but the half hexagon's, as [type, sizes].
FOUR_NEW_OUTLINES = [["angleDiamond", {"side": 2, "angle": 45}], ["angleDiamond", {"side": 2, "angle": 30}],
                     ["halfDiamond", {"side": 2}], ["quarterDiamond", {"side": 2}]]

# Replaces the stored quilt with one from before the starting levels, with no level: the old library (its Square with
# no outline when squareLost), then a drawn shape for each [type, sizes] in drawn with the outline Q.geo.buildShape
# gives, and a piece of the Square in a solid fabric.
STORE_OLD = "async ({ library, drawn, squareLost }) => {" + OPEN_DATABASE + """
  await Q.store.saveNow();
  const db = await openDatabase();
  const t = db.transaction(['kv', 'fabrics'], 'readwrite');
  const built = ([type, params]) => Q.geo.buildShape(type, params);
  const old = library.map(([name, type, params], i) => ({ id: 'old' + (i + 1), name, type, params }));
  const extra = squareLost ? [{ id: 'broken_drawn', name: 'Broken', type: 'custom', params: null, points: null }] : [];
  const own = drawn.map((outline, i) => ({ id: 'own' + (i + 1), name: 'Drawn ' + (i + 1), type: 'custom', params: null, points: built(outline) }));
  const piece = { id: 'p1', shapeId: 'old1', x: 1.5, y: 1.5, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: 'c1', fill: {} };
  t.objectStore('kv').put({ version: 3, name: 'Old library', quilt: {}, locked: false, fabricOrder: ['c1'],
    shapes: [...old, ...extra, ...own], blocks: [],
    layout: { centre: { width: 12, height: 12, pieces: [piece], grids: [] }, borders: [] }, order: ['p1'] }, 'project');
  t.objectStore('fabrics').clear();
  t.objectStore('fabrics').put({ id: 'c1', name: 'Plain', kind: 'color', color: '#123456' });
  await finished(t);
  db.close();
}"""
# The shape names the library shows.
LIBRARY_NAMES = "() => [...document.querySelectorAll('#shape-library .shape-item .meta strong')].map((name) => name.textContent)"
# The stored quilt's starting level and shape names, read past the store.
READ_STORED_LEVEL = "async () => {" + OPEN_DATABASE + """
  const db = await openDatabase();
  const t = db.transaction('kv', 'readonly');
  const project = t.objectStore('kv').get('project');
  await finished(t);
  db.close();
  return { starterLevel: project.result.starterLevel, names: project.result.shapes.map((sh) => sh.name) };
}"""


def start_up(run):
    """Reloads the app and returns what it starts with: the notice, the shape names in the library and the stored
    record's level and names, read before anything reloads again (a reload would abort the start-up's write). None when
    the app does not boot."""
    run.page.reload()
    if not run.wait_until(BOOTED, 10000):
        return None
    return {"notice": run.notice(), "names": run.js(LIBRARY_NAMES), "stored": run.js(READ_STORED_LEVEL)}


def old_library_topped_up(run):
    run.js(STORE_OLD, {"library": OLD_LIBRARY, "drawn": [], "squareLost": False})
    started = start_up(run)
    restarted = start_up(run)
    names = OLD_NAMES + NEW_FIVE
    run.check("quilt_file_safety: a saved quilt from before the new starting shapes starts with them added and says so, "
              "once",
              started == {"notice": "5 new shapes added to your library", "names": names,
                          "stored": {"starterLevel": 1, "names": names}}
              and restarted is not None and restarted["names"] == names and restarted["notice"] == "",
              started=started, restarted=restarted)


def one_new_shape(run):
    run.js(STORE_OLD, {"library": OLD_LIBRARY, "drawn": FOUR_NEW_OUTLINES, "squareLost": False})
    started = start_up(run)
    run.check("quilt_file_safety: one new shape is said in the singular",
              started is not None and started["notice"] == "1 new shape added to your library"
              and len(started["names"]) == 17 and started["names"][-1] == "Half hexagon",
              started=started)


def repaired_and_topped_up(run):
    run.js(STORE_OLD, {"library": OLD_LIBRARY, "drawn": [], "squareLost": True})
    started = start_up(run)
    run.check("quilt_file_safety: a start-up that repairs and adds says both",
              started is not None
              and started["notice"] == f"{REPAIRED}: 1 shape removed. 5 new shapes added to your library",
              started=started)


# Holds every resize observer's calls until releaseResizes(), so the editor's first sight of its stage's size comes after
# the start-up notice has shown: the order a start-up meets when the saved quilt loads before the first layout.
HOLD_RESIZES = """{ const held = [], Native = window.ResizeObserver;
  let holding = true;
  window.ResizeObserver = class extends Native {
    constructor(callback) { super((entries, observer) => (holding ? held.push(() => callback(entries, observer)) : callback(entries, observer))); }
  };
  window.releaseResizes = () => { holding = false; for (const call of held.splice(0)) call(); }; }"""
STARTED_WITH_NOTICE = """() => !!document.querySelector('.save-banner')
  && document.querySelector('#notice-text').textContent.includes('added to your library')"""


def start_up_notice_leaves_the_quilt_below_it(run):
    """The start-up notice's fit below it stands when the editor's first sight of the stage's size comes after it."""
    run.js(STORE_OLD, {"library": OLD_LIBRARY, "drawn": [], "squareLost": False})
    with run.page.add_init_script(HOLD_RESIZES):
        run.page.reload()
        shown = run.wait_until(STARTED_WITH_NOTICE, 10000)
        run.js("() => window.releaseResizes()")
        run.js(TWO_FRAMES)
        places = run.js(NOTICE_AND_QUILT)
    booted = run.wait_until(BOOTED)
    run.check("quilt_file_safety: after a start-up that says so in a notice, the quilt's top edge is below the notice",
              shown and booted and places["quiltTop"] >= places["noticeBottom"], **places)


def escaped_where_written(run):
    """Run last: it leaves hostile values in the open quilt."""
    seam_shown = run.js(PLANT, [FABRIC_COLOUR, SEAM_COLOUR, PIECE_ID])
    fabric_shown = run.js(SELECT, [PIECE_ID, FABRIC_COLOUR])
    run.reach("#inspector")  # at phone width the inspector is a sheet: open it as a quilter would
    run.wait_until(IMAGES_SETTLED)
    look, drawn = run.js(LOOK), run.js(DRAWN, PIECE_ID)
    run.check("quilt_file_safety: colours and a piece id that get past the open checks are escaped on the canvas and in "
              "the inspector (with non-hex seam colour button sanitized to #bdbdbd)", seam_shown and fabric_shown and drawn["pieceId"] and drawn["stroke"] == SEAM_COLOUR
              and not look["ran"] and look["imgs"] == 0, seam_shown=seam_shown, fabric_shown=fabric_shown,
              drawn=drawn, look=look)
    run.close_sheet()


def unsupported_files_refused(run):
    """No unsupported version should replace an open project or its autosave."""
    open_file(run, quilt_file("Keep Me"), "Opened")
    run.js("() => Q.store.flushPending()")
    before = run.js(FILE)
    stored = run.js(READ_AUTOSAVE)
    old = {"app": "quilt-designer", "version": 1, "name": "Old Format 1", "quilt": {}, "pieces": [], "shapes": [], "fabrics": []}
    expected = run.js("() => Q.store.UNSUPPORTED_FILE")
    for version in (1, 2, 4):
        data = old if version == 1 else {**json.loads(quilt_file("Other quilt")), "version": version}
        refused = open_file(run, json.dumps(data), expected)
        run.check(f"quilt_file_safety: Format {version} is refused and preserves the current file and autosave",
                  expected == "This app opens only Format 3 quilt files."
                  and refused == {"toast": expected, "notice": ""} and run.js(FILE) == before
                  and run.js(READ_AUTOSAVE) == stored, refused=refused)


def damaged_layouts_refused(run):
    """Break one relationship at a time, keeping the original file and both browser stores intact."""
    open_file(run, quilt_file("Keep this quilt"), "Opened")
    run.js("() => Q.store.flushPending()")
    before, stored = run.js(FILE), run.js(READ_AUTOSAVE)
    sampler = (REPO / "examples" / "Mixed-sampler-48.quilt").read_text()

    def refused(label, project, message):
        result = open_file(run, json.dumps(project), message)
        run.js("() => Q.store.flushPending()")
        run.check(f"quilt_file_safety: {label} prevents Open and preserves the current quilt and autosave",
                  result == {"toast": message, "notice": ""} and run.js(FILE) == before
                  and run.js(READ_AUTOSAVE) == stored, result=result)

    project = json.loads(sampler)
    project["layout"]["centre"]["grids"][0]["block"] = "missing"
    refused("a missing grid definition", project,
            "Opening this quilt would remove a block or its parts. Check the definitions and shapes.")

    project = json.loads(sampler)
    project["blocks"][0]["construction"]["units"][0]["partIds"][0] = "missing"
    refused("an unknown part in a sewing unit", project,
            "This quilt has a sewing unit that does not match its block parts.")

    project = json.loads(sampler)
    project["layout"]["borders"][0]["width"] = 0
    refused("a zero-width border", project, "Opening this quilt would remove a border. Check its width.")

    project = json.loads(sampler)
    project["layout"]["centre"]["grids"][0]["sashing"]["width"] = 0
    refused("zero-width sashing", project,
            "Opening this quilt would change its grid layout, sashing or setting triangles.")

    order_error = "The drawing order must identify each patch exactly once."
    project = json.loads(sampler)
    project["order"].pop()
    refused("a missing patch in the drawing order", project, order_error)
    project = json.loads(sampler)
    project["order"][0] = project["order"][1]
    refused("a repeated patch in the drawing order", project, order_error)


def saved_grid_occupants(run):
    """Store one of each occupant and interleave their drawing order."""
    data = json.loads(quilt_file("Four cells"))
    centre = data["layout"]["centre"]
    piece = centre["pieces"].pop()
    data["blocks"] = [{"id": "square", "name": "Square", "width": 3, "height": 3,
                       "parts": [{**piece, "id": "part"}]}]
    cells = [
        {"kind": "linked", "block": "square", "copy": {"rotation": 90, "flipX": -1, "flipY": 1}, "ids": {"part": "patch"}},
        {"kind": "plain", "plain": {"id": "plain"}},
        {"kind": "independent", "pieces": [piece]},
        {"kind": "empty"},
    ]
    centre["grids"] = [{"id": "row", "block": "square", "left": 0, "top": 0, "across": 4, "down": 1,
                        "arrangement": "straight", "cells": cells, "plainFabric": "c1", "sashing": None, "triangles": None}]
    data["order"] = ["plain", "p1", "patch"]
    opened = open_file(run, json.dumps(data), "Opened")
    saved = run.save_and_reopen()
    record = run.js(READ_AUTOSAVE)
    exported = json.loads(run.js(FILE))
    actual = run.js("""() => {
      const [grid] = Q.store.state.layout.centre.grids;
      return grid.cells;
    }""")
    run.check("files: one Format 3 grid keeps all four cell kinds in the editor, database and exported file",
              saved["ok"] and not opened["notice"] and record["revision"] and record["database"] == 3
              and record["project"]["version"] == exported["version"] == 3
              and record["project"]["layout"] == exported["layout"] == data["layout"]
              and record["project"]["order"] == exported["order"] == data["order"] and actual == cells,
              cells=actual, version=exported["version"])


def run_quilt_file_safety(run):
    run.open_app()
    safe_colours(run)
    unreadable_id(run)
    far_piece_put_back(run)
    superseded_file_reads(run)
    edits_during_open(run)
    pending_fields_during_open(run)
    held_new(run)
    repaired_library(run)
    unsupported_files_refused(run)
    damaged_layouts_refused(run)
    saved_grid_occupants(run)
    damaged_picture(run)
    inaccessible_photo(run)
    repaired_at_start_up(run)
    named_5_saves_untitled(run)
    old_library_topped_up(run)
    one_new_shape(run)
    repaired_and_topped_up(run)
    start_up_notice_leaves_the_quilt_below_it(run)
    escaped_where_written(run)


# ============================================================ import_frame

HANDLE = ".import-handle[data-h=br]"
FRAME_WIDTH = "() => +document.querySelector('.import-frame').getAttribute('width')"
FRAME_WIDTH_IS = "(w) => +document.querySelector('.import-frame').getAttribute('width') === w"
SUMMARY_IS = "(text) => document.querySelector('#import-summary').textContent === text"
SUMMARY_SAYS_PIECES = "() => /pieces/.test(document.querySelector('#import-summary').textContent)"
BLANK_SUMMARY = "() => { document.querySelector('#import-summary').textContent = ''; }"

# The mouse's pointer capture is let go, as the browser does when it takes the pointer away; the browser then sends
# lostpointercapture before the next pointer event.
RELEASE_CAPTURE = """() => { const svg = document.querySelector('#import-svg');
  for (let id = 0; id < 20; id++) if (svg.hasPointerCapture(id)) svg.releasePointerCapture(id); }"""

# A pointermove with no button down, and a pointerdown on the picture (which is no handle), sent to the dialog's picture.
MOVE_WITH_NO_BUTTON = """([x, y]) => document.querySelector('#import-svg').dispatchEvent(new PointerEvent('pointermove',
  { pointerId: 1, pointerType: 'mouse', buttons: 0, clientX: x, clientY: y, bubbles: true }))"""
PRESS_ON_PICTURE = """([x, y]) => document.querySelector('#import-svg image').dispatchEvent(new PointerEvent('pointerdown',
  { pointerId: 2, pointerType: 'touch', buttons: 1, clientX: x, clientY: y, bubbles: true }))"""


def handle_point(run):
    """A client point on the handle's visible half: the corner handle sits on the picture's corner, and a touch at its
    very middle lands on the padding outside the picture, where the browser scrolls instead."""
    run.page.locator(HANDLE).scroll_into_view_if_needed()
    x, y = run.js(MIDDLE, HANDLE)
    return [x - 3, y - 3]


def mouse_to(run, point, steps=4):
    """The mouse moves to `point` and the page has seen it there."""
    run.page.mouse.move(point[0], point[1], steps=steps)
    run.wait_until(POINTER_MOVED_TO, arg=list(point))


def press_handle(run, dx):
    """The mouse presses the corner handle and moves `dx` pixels, button still down. Returns the handle's start and the
    width the frame has then; raises when the drag moved nothing, so a check after it cannot pass on a drag that never
    started."""
    before = run.js(FRAME_WIDTH)
    start = handle_point(run)
    mouse_to(run, start)
    run.page.mouse.down()
    mouse_to(run, [start[0] + dx, start[1]])
    moved = run.js(FRAME_WIDTH)
    if moved == before:
        raise AssertionError("press_handle: the frame did not change, so the drag never started")
    return start, moved


def frame_touch_cancel(run, fingers, width, line):
    start = handle_point(run)
    fingers.put_down(start)
    fingers.slide(start, [(-10, 0), (-20, 0)])
    moved = run.js(FRAME_WIDTH)
    if moved == width:
        raise AssertionError("frame_touch_cancel: the frame did not change, so the drag never started")
    fingers.cancel()
    run.wait_until(FRAME_WIDTH_IS, arg=width)
    run.check("import frame: a lost touch partway through a frame drag puts the frame back",
              run.js(FRAME_WIDTH) == width and run.js(IMPORT_LINE) == line, width=width, moved=moved,
              after=run.js(FRAME_WIDTH), line=run.js(IMPORT_LINE))
    return start


def mouse_after_cancel(run, start, width):
    mouse_to(run, [start[0] - 60, start[1] - 40], steps=6)
    mouse_to(run, [start[0] - 120, start[1] + 30], steps=6)
    run.check("import frame: a mouse moved over the picture with no button down does not resize the frame",
              run.js(FRAME_WIDTH) == width, width=width, after=run.js(FRAME_WIDTH))


def guard_mouse_drag(run):
    """Guard: a mouse drag of the handle, released, keeps the new width, and the import is analysed again for it."""
    start, moved = press_handle(run, -20)
    run.js(BLANK_SUMMARY)
    release(run)
    ready = run.wait_until(SUMMARY_SAYS_PIECES)
    line = run.js(IMPORT_LINE)
    run.check("import frame: a mouse drag of the handle, released, keeps the new width and the summary line updates",
              ready and run.js(FRAME_WIDTH) == moved and "pieces" in line["summary"] and not line["disabled"],
              moved=moved, after=run.js(FRAME_WIDTH), line=line)
    return start


def guard_touch_drag(run, fingers):
    """Guard: a one-finger drag of the handle, lifted, keeps the new width (pointerup, then lostpointercapture, must not
    put the frame back), and the import is analysed again for it."""
    before = run.js(FRAME_WIDTH)
    start = handle_point(run)
    fingers.put_down(start)
    fingers.slide(start, [(-10, 0), (-20, 0)])
    moved = run.js(FRAME_WIDTH)
    if moved == before:
        raise AssertionError("guard_touch_drag: the frame did not change, so the drag never started")
    run.js(BLANK_SUMMARY)
    fingers.lift_all()
    ready = run.wait_until(SUMMARY_SAYS_PIECES)
    line = run.js(IMPORT_LINE)
    run.check("import frame: a one-finger touch drag of the handle, lifted, keeps the new width and the summary line updates",
              ready and run.js(FRAME_WIDTH) == moved and moved != before and "pieces" in line["summary"]
              and not line["disabled"], before=before, moved=moved, after=run.js(FRAME_WIDTH), line=line)


def lost_capture(run, width):
    start, _ = press_handle(run, -20)
    run.js(RELEASE_CAPTURE)
    mouse_to(run, [start[0] - 40, start[1]])  # the pointer event the browser sends lostpointercapture before
    run.check("import frame: a pointer the browser lets go of partway through a frame drag puts the frame back",
              run.js(FRAME_WIDTH) == width, width=width, after=run.js(FRAME_WIDTH))
    release(run)


def move_with_no_button(run, width):
    start, _ = press_handle(run, -20)
    run.js(MOVE_WITH_NO_BUTTON, [start[0] - 60, start[1]])
    run.check("import frame: a move with no button down ends a frame drag without resizing the frame",
              run.js(FRAME_WIDTH) == width, width=width, after=run.js(FRAME_WIDTH))
    release(run)


def press_elsewhere(run, width):
    start, _ = press_handle(run, -20)
    run.js(PRESS_ON_PICTURE, [start[0] - 80, start[1] - 80])
    mouse_to(run, [start[0] - 40, start[1]])
    run.check("import frame: a press that lands on the picture ends the frame drag an earlier pointer left",
              run.js(FRAME_WIDTH) == width, width=width, after=run.js(FRAME_WIDTH))
    release(run)


def run_import_frame(run):
    fingers = open_touch_app(run)
    run.click("#btn-import")
    run.page.set_input_files("#import-input", {"name": "broken.png", "mimeType": "image/png", "buffer": b"broken"})
    run.page.wait_for_selector("#import-dialog #toast.show")
    run.check("import frame: an unreadable photo reports its error inside the open dialog",
              "Couldn't read that image" in run.toast() and run.page.is_disabled("#import-go"))
    run.page.keyboard.press("Escape")
    run.page.wait_for_selector("body > #toast", state="attached")
    line = open_import_with_picture(run)
    run.js(LOG_POINTER)
    run.js(LOG_EVENTS)
    width = run.js(FRAME_WIDTH)
    start = frame_touch_cancel(run, fingers, width, line)
    mouse_after_cancel(run, start, width)
    guard_mouse_drag(run)
    guard_touch_drag(run, fingers)
    width = run.js(FRAME_WIDTH)
    lost_capture(run, width)
    move_with_no_button(run, width)
    press_elsewhere(run, width)


# ============================================================ storage_reconnect

# Renames the quilt as the quilter would, then saves at once. Resolves with the save status.
RENAME_AND_SAVE = """async (name) => {
  Q.store.state.name = name;
  Q.store.commit('change');
  return Q.store.saveNow();
}"""

QUILT = """() => ({ name: Q.store.state.name, fabrics: Q.store.state.fabrics.map((f) => f.id),
  banner: document.querySelector('.save-banner').hidden ? '' : document.querySelector('.save-banner').textContent })"""

# What a later release would do from another tab: open the database at version 4. Resolves with the request's events,
# or notes that it was still waiting after 3 s (blocked by a connection that stayed open).
OPEN_VERSION_4 = """() => new Promise((done) => {
  const events = [];
  const req = indexedDB.open('quilt-designer', 4);
  req.onblocked = () => events.push('blocked');
  req.onsuccess = () => { events.push('success'); req.result.close(); done(events); };
  req.onerror = () => { events.push('error ' + req.error); done(events); };
  setTimeout(() => done(events.concat('still waiting after 3 s')), 3000);
})"""


# Observe the same native connection the app uses. Clearing storage can
# finish in the browser before the tab receives its connection-close event.
OBSERVE_CLOSE = """{
  window.QUILT_STORE_OPTIONS = { indexedDB: { open(...args) {
    const request = indexedDB.open(...args);
    request.addEventListener('success', () => {
      request.result.addEventListener('close', () => { window.databaseClosed = true; });
    });
    return request;
  } } };
}"""


def cleared_site_data(run):
    with run.page.add_init_script(OBSERVE_CLOSE):
        run.page.reload()
        run.page.wait_for_function(BOOTED)
    before = run.js(RENAME_AND_SAVE, "Before clearing")
    fabrics = run.js(QUILT)["fabrics"]
    cdp = run.context.new_cdp_session(run.page)
    cdp.send("Storage.clearDataForOrigin", {"origin": run.js("() => location.origin"), "storageTypes": "indexeddb"})
    run.page.wait_for_function("() => window.databaseClosed")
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
    # Last, in its own context. The app's version-3 open will fail here after the upgrade.
    context = run.new_context()
    run.open_app(context)
    run.js(RENAME_AND_SAVE, "Open in the old tab")
    other = context.new_page()
    other.goto(urljoin(run.app_url, "manifest.webmanifest"))
    events = other.evaluate(OPEN_VERSION_4)
    run.check("storage_reconnect: another tab's version-4 open is not blocked by the app", events == ["success"],
              events=events)
    if events == ["success"]:
        failed = run.js(RENAME_AND_SAVE, "Changed after upgrade")
        record = other.evaluate(READ_RECORD)
        run.check("storage_reconnect: the version-3 tab cannot save over a later database",
                  failed.get("reason") == "unavailable" and record["name"] == "Open in the old tab",
                  failed=failed, record=record)


FORMAT_ONE_RELEASE = "3d425a1"  # v0.7.1, database version 1
PRE_REVISION_RELEASE = "70b398f"  # v0.7.8, database version 2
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


def old_release_copy(run, release):
    """Serve a historical release on the app's origin so the two tabs share browser storage."""
    archive = subprocess.run(["git", "-C", str(REPO), "archive", "--format=tar", release],
                             check=True, capture_output=True).stdout
    folder = run.app_dir.parent / f"old-{release}"
    folder.mkdir()
    with tarfile.open(fileobj=BytesIO(archive)) as tar:
        tar.extractall(folder, filter="data")
    return urljoin(run.app_url, f"../{folder.name}/index.html")


def old_tab_left_open(run):
    """Upgrading the database from 1 to 3 keeps a v0.7.1 record unread until the user confirms its replacement."""
    context = run.new_context()
    old = run.open_app(context, old_release_copy(run, FORMAT_ONE_RELEASE))
    saved_old = old.evaluate(RENAME_AND_SAVE, "Saved by v0.7.1")
    before = old.evaluate(READ_RECORD)
    new = run.open_app(context)
    status = new.evaluate("() => Q.store.saveStatus()")
    new_shown = new.evaluate(QUILT)
    held_record = new.evaluate(READ_RECORD)
    failed = old.evaluate(RENAME_AND_SAVE, "Saved by v0.7.1 again")
    shown = old.evaluate(QUILT)
    after = new.evaluate(READ_RECORD)
    # Cancelling New quilt leaves the v0.7.1 record intact. Confirming lifts the write hold.
    new.locator(".save-banner").get_by_role("button", name="New quilt").click()
    new.wait_for_selector("dialog[open] [value=no]")
    new.click("dialog[open] [value=no]")
    new.wait_for_selector("dialog .confirm-text", state="detached")
    after_cancel_status = new.evaluate("() => Q.store.saveStatus()")
    after_cancel_record = new.evaluate(READ_RECORD)
    run.click("#btn-new")
    new.wait_for_selector("dialog[open] [value=yes]")
    new.click("dialog[open] [value=yes]")
    new.wait_for_selector("dialog .confirm-text", state="detached")
    new.evaluate("() => Q.store.saveNow()")
    after_confirm_status = new.evaluate("() => Q.store.saveStatus()")
    after_confirm_record = new.evaluate(READ_RECORD)
    run.check("storage_reconnect: a v0.7.1 record is held unread with a warning banner without overwriting, the old tab left open "
              "saves nothing, and New quilt asks before lifting the write hold",
              saved_old == {"ok": True} and before == {"version": None, "name": "Saved by v0.7.1"}
              and status.get("ok") is False and status.get("reason") == "unsupported"
              and new_shown["name"] == "Untitled quilt" and bool(new_shown["banner"])
              and held_record == before
              and failed.get("ok") is False and failed.get("reason") == "unavailable"
              and shown["banner"].startswith("This browser isn't letting the quilt save itself")
              and after == before
              and after_cancel_status.get("ok") is False and after_cancel_status.get("reason") == "unsupported"
              and after_cancel_record == before
              and after_confirm_status.get("ok") is True and after_confirm_record.get("version") == 3,
              saved_old=saved_old, before=before, status=status, new_shown=new_shown, held_record=held_record,
              failed=failed, shown=shown, after=after,
              after_cancel_status=after_cancel_status, after_cancel_record=after_cancel_record,
              after_confirm_status=after_confirm_status, after_confirm_record=after_confirm_record)


IMPORT_AND_SAVE = """async (text) => {
  Q.store.importProjectFile(text);
  return Q.store.saveNow();
}"""

# Read both stores in the same transaction so a stale palette write is visible even if the quilt name is correct.
READ_AUTOSAVE = "async () => {" + OPEN_DATABASE + """
  const db = await openDatabase(), t = db.transaction(['kv', 'fabrics'], 'readonly');
  const kv = t.objectStore('kv'), project = kv.get('project'), revision = kv.get('revision');
  const fabrics = t.objectStore('fabrics').getAll();
  await finished(t);
  db.close();
  return { database: db.version, project: project.result, revision: revision.result ?? null, fabrics: fabrics.result };
}"""


def upgrade_without_revision(run, old_url):
    """The last release without revision checks saved Format 2 quilts in database version 2."""
    context = run.new_context()
    old = run.open_app(context, old_url)

    # Only the archived app receives Format 2 files.
    def historical_file(name):
        return json.dumps({**json.loads(quilt_file(name)), "version": 2})

    saved = old.evaluate(IMPORT_AND_SAVE, historical_file("Saved by v0.7.8"))
    before = old.evaluate(READ_AUTOSAVE)
    # An extra connection ignores versionchange. The real app connection closes as usual.
    old.evaluate("async () => {" + OPEN_DATABASE + "window.blocker = await openDatabase(); }")
    new = run.open_app(context)
    blocked = new.evaluate("() => Q.store.saveStatus()")
    banner = new.evaluate(QUILT)["banner"]
    old.evaluate("() => window.blocker.close()")
    # Once the blocker closes the pending upgrade could run late. Neither New nor Open may resume writes.
    created = new.evaluate("async () => { Q.store.newProject(false); return Q.store.saveNow(); }")
    opened = new.evaluate(IMPORT_AND_SAVE, quilt_file("Only in memory"))
    held = old.evaluate(READ_AUTOSAVE)
    run.check("storage_reconnect: a blocked upgrade explains recovery and keeps New and Open in memory until reload",
              saved == {"ok": True} and before["database"] == 2 and before["project"]["version"] == 2 and before["revision"] is None
              and blocked.get("reason") == "blocked" and "other Quilt Designer tabs" in banner and "reload" in banner
              and created == opened == blocked and held == before,
              blocked=blocked, banner=banner, created=created, opened=opened, database=held["database"])

    # Reconnect the old tab so the retry also has to close an active version-2 writer.
    old.evaluate(RENAME_AND_SAVE, "Ready to upgrade")
    latest = old.evaluate(READ_AUTOSAVE)
    new.reload()
    new.wait_for_function(BOOTED)
    upgraded = new.evaluate(READ_AUTOSAVE)
    shown = new.evaluate(QUILT)
    unread = new.evaluate("() => Q.store.saveStatus()")
    held = new.evaluate(RENAME_AND_SAVE, "Only in memory")
    run.check("storage_reconnect: upgrading IndexedDB preserves the older project without opening or rewriting it",
              upgraded == {**latest, "database": 3} and upgraded["project"]["version"] == 2
              and shown["name"] == "Untitled quilt" and "Format 3" in shown["banner"] and "Reload" not in shown["banner"]
              and unread.get("reason") == "unsupported" and held == unread and new.evaluate(READ_AUTOSAVE) == upgraded
              and upgraded["fabrics"] == [COLOUR_FABRIC] and upgraded["project"]["order"] == ["p1"],
              shown=shown, upgraded=upgraded, status=unread, held=held)

    fabric = {**COLOUR_FABRIC, "id": "new", "color": "#abcdef"}
    replacement = {"name": "new.quilt", "mimeType": "application/json", "buffer": quilt_file("New tab", fabric=fabric).encode()}
    with new.expect_file_chooser() as chooser:
        new.locator(".save-banner").get_by_role("button", name="Open file").click()
    chooser.value.set_files(replacement)
    new.click("dialog[open] [value=no]")
    new.wait_for_function(CONFIRM_GONE)
    run.check("storage_reconnect: canceling Open leaves the unreadable record and palette protected",
              new.evaluate("() => Q.store.saveStatus()") == unread and new.evaluate(READ_AUTOSAVE) == upgraded)
    new.set_input_files("#open-input", replacement)
    new.click("dialog[open] [value=yes]")
    new.wait_for_function("() => Q.store.state.name === 'New tab'")
    saved = new.evaluate("() => Q.store.flushPending()")
    current = new.evaluate(READ_AUTOSAVE)
    failed = old.evaluate(IMPORT_AND_SAVE, historical_file("Stale tab"))
    after = new.evaluate(READ_AUTOSAVE)
    run.check("storage_reconnect: the v0.7.8 tab can export its changes but cannot overwrite either store",
              saved == {"ok": True} and current["revision"] and current["database"] == 3
              and current["project"]["version"] == 3 and current["project"]["name"] == "New tab"
              and current["fabrics"] == [fabric] and failed.get("reason") == "unavailable" and after == current
              and old.locator(".save-banner button").is_visible()
              and old.evaluate("() => JSON.parse(Q.store.exportProjectFile()).name") == "Stale tab",
              saved=saved, failed=failed, after=after)


# Fail only startup. The next open reaches the real database, whose pre-upgrade
# project and palette have no revision token to distinguish them from first use.
FAIL_FIRST_OPEN = """{
  let first = true;
  window.QUILT_STORE_OPTIONS = { indexedDB: { open(...args) {
    if (first) {
      first = false;
      throw new DOMException('Temporary failure', 'UnknownError');
    }
    return indexedDB.open(...args);
  } } };
}"""


def failed_startup_upgrade(run, old_url, action):
    context = run.new_context()
    old = run.open_app(context, old_url)
    original = json.dumps({**json.loads(quilt_file("Existing project")), "version": 2})
    old.evaluate(IMPORT_AND_SAVE, original)
    before = old.evaluate(READ_AUTOSAVE)
    old.close()

    def interrupted_tab():
        page = context.new_page()
        page.add_init_script(FAIL_FIRST_OPEN)
        page.goto(run.app_url)
        page.wait_for_function(BOOTED)
        return page

    def ask(page):
        if action == "New":
            page.click("#btn-new")
        else:
            page.set_input_files("#open-input", str(REPO / "samples" / "nine-patch.quilt"))
        page.wait_for_function("() => document.querySelector('.confirm-text') || Q.store.state.pieces.length")
        return page.evaluate("() => document.querySelector('.confirm-text')?.textContent || ''")

    label = f"storage_reconnect: {action} after a failed startup"
    page = interrupted_tab()
    warning = ask(page)
    if warning:
        page.click("dialog[open] [value=no]")
        page.wait_for_function(CONFIRM_GONE)
    held = page.evaluate(RENAME_AND_SAVE, "Unsaved edit") if warning else page.evaluate("() => Q.store.flushPending()")
    after = page.evaluate(READ_AUTOSAVE)
    run.check(label + " warns before replacement and preserves both stores on cancel",
              before["database"] == 2 and before["revision"] is None and before["project"]["order"] == ["p1"]
              and "saved quilt" in warning and "fabrics" in warning and not held["ok"] and after == before,
              warning=warning, held=held, project=after["project"]["name"],
              pieces=len(after["project"]["order"]), fabrics=len(after["fabrics"]))
    if not warning:
        return

    # Both tabs decide to replace the same unversioned record. A successful
    # confirmation in one must invalidate the prompt still open in the other.
    other = interrupted_tab()
    prompts = [ask(page), ask(other)]
    run.check(label + " keeps the warning until confirmed", prompts == [warning, warning])
    if not all(prompts):
        return
    page.click("dialog[open] [value=yes]")
    page.wait_for_function("() => Q.store.state.name !== 'Unsaved edit'")
    saved = page.evaluate("() => Q.store.flushPending()")
    current = page.evaluate(READ_AUTOSAVE)
    run.check(label + " can replace the project and palette on confirmation",
              saved == {"ok": True} and current["revision"] and current["project"]["version"] == 3
              and len(current["project"]["order"]) == (0 if action == "New" else 60)
              and sorted(current["project"]["fabricOrder"]) == sorted(f["id"] for f in current["fabrics"])
              and current["fabrics"] != before["fabrics"], saved=saved)
    generation = other.evaluate("() => Q.store.projectGeneration()")
    other.click("dialog[open] [value=yes]")
    other.wait_for_function("(start) => Q.store.projectGeneration() !== start", arg=generation)
    stale = other.evaluate("() => Q.store.flushPending()")
    run.check(label + " cannot overwrite the other tab's later save",
              stale.get("reason") == "conflict" and other.evaluate(READ_AUTOSAVE) == current, stale=stale)


# Hold the first connection to an existing database until the test
# has tried to name the quilt. The original IDB request still reads real data.
HOLD_STARTUP = """{
  window.QUILT_STORE_OPTIONS = { indexedDB: { open(...args) {
    const request = {};
    window.resumeStartup = () => {
      const actual = indexedDB.open(...args);
      actual.onsuccess = () => { request.result = actual.result; request.onsuccess(); };
      actual.onerror = () => { request.error = actual.error; request.onerror(); };
    };
    return request;
  } } };
}"""


def delayed_startup(run):
    sampler = (REPO / "examples" / "Mixed-sampler-48.quilt").read_text()
    run.js(IMPORT_AND_SAVE, sampler)
    # Before revision tracking, a stored quilt and a brand new DB had the same missing token.
    run.js("async () => {" + OPEN_DATABASE + """
      const db = await openDatabase(), t = db.transaction('kv', 'readwrite');
      t.objectStore('kv').delete('revision');
      await finished(t);
      db.close();
    }""")
    with run.page.add_init_script(HOLD_STARTUP):
        run.page.reload()
        run.page.wait_for_function("() => !!window.resumeStartup")
        run.js("() => document.querySelector('#project-name').focus()")
        run.page.keyboard.type("Early name edit")
        run.page.keyboard.press("Enter")
        run.js("() => window.resumeStartup()")
        run.page.wait_for_function(BOOTED)
    loaded = run.js("() => [Q.store.state.pieces.length, Q.store.state.fabrics.length]")
    run.page.fill("#project-name", "Ready to edit")
    run.page.keyboard.press("Enter")
    saved = run.save_and_reopen()
    run.check("storage_reconnect: a cold start protects the saved sampler until it can be edited",
              loaded == [179, 4] and saved["ok"] and run.js("() => Q.store.state.name") == "Ready to edit"
              and run.js("() => Q.store.state.pieces.length") == 179, loaded=loaded, saved=saved["ok"])


def run_storage_reconnect(run):
    run.open_app()
    delayed_startup(run)
    cleared_site_data(run)
    old_tab_left_open(run)
    old_url = old_release_copy(run, PRE_REVISION_RELEASE)
    upgrade_without_revision(run, old_url)
    for action in ("New", "Open"):
        failed_startup_upgrade(run, old_url, action)
    upgrade_from_another_tab(run)


def run(run):
    run.isolated_groups(run_quilt_file_safety, run_import_frame, run_storage_reconnect)
