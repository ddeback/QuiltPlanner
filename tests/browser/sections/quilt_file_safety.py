"""Section quilt_file_safety: a crafted .quilt file whose colours and ids carry markup opens without running it, and
markup that gets past the open-time checks is escaped where the canvas and the inspector write it. A file or a stored
quilt whose shapes or fabrics cannot be drawn opens repaired, says so in a notice that stays, and starts again after a reload. A piece
placed far off opens put back at 0, and the notice says so. A saved quilt from before the new starting shapes starts with
the ones it lacks added, once, and the notice says how many."""

import json

from playwright.sync_api import TimeoutError as PlaywrightTimeoutError

from common import BOOTED

NAME = "quilt_file_safety"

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
  const file = { app: 'quilt-designer', version: 2, name: 'Crafted', quilt: { background, seamColor: seamColour, seams: true },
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
  s.fabrics[0].color = fabricColour;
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
    """The text of a Format 2 .quilt file: one shape (plus an optional broken drawn shape when points != SQUARE), one fabric and one piece."""
    shapes = [{"id": "sq", "name": "Square", "type": "square", "params": {"size": 3}}]
    if points != SQUARE:
        shapes.append({"id": "bad_drawn", "name": "Broken", "type": "custom", "params": None, "points": points})
    piece = {"id": "p1", "shapeId": "sq", "x": 1.5, "y": 1.5, "rotation": 0, "flipX": 1, "flipY": 1, "scale": 1,
             "fabricId": fabric["id"], "fill": {}}
    return json.dumps({"app": "quilt-designer", "version": 2, "name": name, "quilt": {}, "locked": False,
                       "shapes": shapes, "fabrics": [fabric], "blocks": [],
                       "layout": {"centre": {"width": 12, "height": 12, "pieces": [piece], "grids": []}, "borders": []},
                       "order": ["p1"]})


# Clears the toast so the next message is the one that follows the Open, not the last one left in it.
CLEAR_TOAST = "() => { document.querySelector('#toast').textContent = ''; }"
# A plain Open says so in a toast; one that repaired says so in the notice.
SAYS = """(text) => ['#toast', '#notice-text'].some((sel) => { const el = document.querySelector(sel);
  return !!el && el.textContent.includes(text); })"""


def open_file(run, text, said):
    """Opens a .quilt file with the Open button's file input, as a quilter does, waits until the toast or the notice
    says `said`, and returns what each says."""
    run.js(CLEAR_TOAST)
    run.page.set_input_files("#open-input", files=[{"name": "file.quilt", "mimeType": "application/json",
                                                    "buffer": text.encode()}])
    run.wait_until(SAYS, arg=said)
    return {"toast": run.toast(), "notice": run.notice()}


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


# Opens the app's database beside the app's own connection, at the version it is at, to write or read the stored quilt
# past the store.
OPEN_DATABASE = """const openDatabase = () => new Promise((ok, fail) => {
    const req = indexedDB.open('quilt-designer');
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
  t.objectStore('kv').put({ version: 2, name: 'Damaged', quilt: {}, locked: false, fabricOrder: ['c1'],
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
    "app": "quilt-designer", "version": 2, "quilt": {}, "locked": False,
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


# A v2 file (task 1.5) whose block Nine Patch has a part on a shape the file does not hold, whose one border has no
# width, and whose grid names a block the file does not hold, with two plain blocks in it. Its loose piece p_a stays.
V2_PIECE = {"shapeId": "sq", "x": 1.5, "y": 1.5, "rotation": 0, "flipX": 1, "flipY": 1, "scale": 1, "fabricId": "c1",
            "fill": {}}
V2_REPAIRED_FILE = json.dumps({
    "app": "quilt-designer", "version": 2, "name": "Repaired", "quilt": {}, "locked": False,
    "shapes": [{"id": "sq", "name": "Square", "type": "square", "params": {"size": 3}}], "fabrics": [COLOUR_FABRIC],
    "blocks": [{"id": "blk_9p", "name": "Nine Patch", "width": 3, "height": 3,
                "parts": [{**V2_PIECE, "id": "p1"}, {**V2_PIECE, "id": "p2", "shapeId": "gone"}]}],
    "layout": {"centre": {"width": 12, "height": 12, "pieces": [{**V2_PIECE, "id": "p_a"}],
                          "grids": [{"id": "grd_1", "left": 0, "top": 0, "block": "blk_gone", "arrangement": "straight",
                                     "across": 2, "down": 1, "cells": [{"plain": {"id": "pl1"}}, {"plain": {"id": "pl2"}}],
                                     "plainFabric": None, "triangles": None, "sashing": None}]},
               "borders": [{"width": 0, "fabric": None, "own": {}}]},
    "order": ["p_a"]})


def v2_repairs_said(run):
    """The notice names what an open of a v2 file repaired, block by block (task 1.4's words, first shown here)."""
    said = open_file(run, V2_REPAIRED_FILE, REPAIRED)
    opened = run.js(LIBRARY)
    expected = f"{REPAIRED}: 1 piece removed from Nine Patch, 1 border removed, Block grid removed (2 blocks)"
    run.check("quilt_file_safety: a v2 file opened with a part, a border and a grid removed names each in the notice",
              said == {"toast": "", "notice": expected} and opened["name"] == "Repaired"
              and opened["pieces"] == [["p_a", "sq", "c1"]] and opened["drawn"] == 1,
              said=said, opened=opened)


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
  t.objectStore('kv').put({ version: 2, name: 'Old library', quilt: {}, locked: false, fabricOrder: ['c1'],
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
TWO_FRAMES = "() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))"
# The notice's bottom edge and the quilt's top edge, in page pixels.
NOTICE_AND_QUILT = """() => ({ noticeBottom: document.querySelector('#notice').getBoundingClientRect().bottom,
  quiltTop: document.querySelector('#stage .quilt-bg').getBoundingClientRect().top })"""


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


def format_1_file_refused(run):
    """Opening a Format 1 .quilt file through #open-input refuses it with FORMAT_1_FILE toast and leaves the open quilt untouched."""
    open_file(run, quilt_file("Keep Me"), "Opened")
    before = run.js(LIBRARY)
    v1_text = json.dumps({
        "app": "quilt-designer", "name": "Old Format 1",
        "quilt": {"width": 24, "height": 24, "gridSize": 1},
        "shapes": [{"id": "sq", "name": "Square", "type": "square", "params": {"size": 3}, "points": SQUARE}],
        "fabrics": [COLOUR_FABRIC],
        "pieces": [{"id": "p1", "shapeId": "sq", "x": 1.5, "y": 1.5, "rotation": 0, "flipX": 1, "flipY": 1, "scale": 1, "fabricId": "c1", "fill": {}}],
    })
    expected = run.js("() => Q.store.FORMAT_1_FILE")
    refused = open_file(run, v1_text, expected)
    after = run.js(LIBRARY)
    run.check("quilt_file_safety: opening a Format 1 .quilt file via #open-input shows FORMAT_1_FILE toast and preserves the open quilt",
              bool(expected) and refused["toast"] == expected and refused["notice"] == "" and after == before,
              expected=expected, refused=refused, before=before, after=after)


def run(run):
    run.open_app()
    safe_colours(run)
    unreadable_id(run)
    far_piece_put_back(run)
    v2_repairs_said(run)
    repaired_library(run)
    format_1_file_refused(run)
    repaired_at_start_up(run)
    named_5_saves_untitled(run)
    old_library_topped_up(run)
    one_new_shape(run)
    repaired_and_topped_up(run)
    start_up_notice_leaves_the_quilt_below_it(run)
    escaped_where_written(run)
