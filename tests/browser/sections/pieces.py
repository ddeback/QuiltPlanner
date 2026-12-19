"""Section pieces: adding, duplicating, copying, pasting, cutting and deleting pieces, each one undo step, and the lock.

SHAPES_PROJECT boxes: sq0..sq3 at (0..12, 0..3), h0 and h1 at (0..6, 3..6), r0 (6″ × 3″) at (0..6, 6..9).
The quilt's grid size is 1 and its snap step the default 0.5.
"""
from sections.shapes import LOCK_TOAST, NOTHING_TO_UNDO, TOAST_IS, LOCKED_IS, open_shapes_project

NAME = "pieces"
PHONE = False

START_IDS = ["sq0", "sq1", "sq2", "sq3", "h0", "h1", "r0"]

PIECES = """() => ({ count: Q.store.state.pieces.length, canUndo: Q.store.canUndo(), selection: [...Q.editor.selection],
  snapshot: Q.store.snapshot() })"""
PIECE_COUNT_IS = "(n) => Q.store.state.pieces.length === n"
SHAPE_COUNT_IS = "(n) => Q.store.state.shapes.length === n"

# The pieces the project did not start with, in quilt order, as [shapeId, x, y, fabricId].
NEW_PIECES = """(startIds) => Q.store.state.pieces.filter((p) => !startIds.includes(p.id))
  .map((p) => ({ id: p.id, at: [p.shapeId, p.x, p.y, p.fabricId] }))"""

# Where today's editor puts a w × h group with nothing selected: its corner on the grid, nearest the middle of the view.
VIEW_MIDDLE = """([w, h]) => { const v = Q.editor.view, stage = document.querySelector('#stage'), g = Q.store.state.quilt.gridSize || 1;
  const centre = (corner, side) => Q.geo.round(Math.round((corner - side / 2) / g) * g + side / 2);
  return [centre(v.x + stage.clientWidth / 2 / v.scale, w), centre(v.y + stage.clientHeight / 2 / v.scale, h)]; }"""

# Where today's editor puts a w × h shape dropped at client point (cx, cy): centred there, its corner on the snap step.
DROP_POINT = """([cx, cy, w, h]) => { const r = document.querySelector('#stage').getBoundingClientRect(), v = Q.editor.view;
  const step = Q.store.state.quilt.snapStep || 0.25, snap = (c, side) => Q.geo.round(Math.round((c - side / 2) / step) * step + side / 2);
  return [snap(v.x + (cx - r.left) / v.scale, w), snap(v.y + (cy - r.top) / v.scale, h)]; }"""

# From now on, every store notice is listed in window.checkNotices. One listener per page, emptied on each call.
LOG_NOTICES = """() => { if (!window.checkNotices) { window.checkNotices = []; Q.store.subscribe((r) => window.checkNotices.push(r)); }
  window.checkNotices.length = 0; }"""


def start_pieces(run, selection):
    open_shapes_project(run)
    run.js("(ids) => Q.editor.setSelection(ids)", selection)
    run.js("() => { document.activeElement && document.activeElement.blur(); document.querySelector('#toast').textContent = ''; }")
    return run.js(PIECES)


# The actions below only act; each check waits for the change it reads before reading it.

def press(run, keys):
    run.page.keyboard.press(keys)


def click_library_shape(run, index):
    run.reach("#shape-library")
    run.page.locator("#shape-library .shape-item .meta").nth(index).click()


def drop_library_shape(run, index, dx, dy):
    """Drags library shape `index` onto the canvas, dropping it (dx, dy) px from the canvas's corner; returns the client point."""
    transfer = run.page.evaluate_handle("new DataTransfer()")
    run.page.locator("#shape-library .shape-item").nth(index).dispatch_event("dragstart", {"dataTransfer": transfer})
    left, top = run.js("() => { const r = document.querySelector('#stage').getBoundingClientRect(); return [r.left, r.top]; }")
    point = [left + dx, top + dy]
    run.page.locator("#stage").dispatch_event("drop", {"dataTransfer": transfer, "clientX": point[0], "clientY": point[1]})
    return point


def check_added(run, name, start, expected):
    """The pieces added are `expected` ([shapeId, x, y, fabricId] each, in order) and exactly they are selected."""
    run.wait_until(PIECE_COUNT_IS, arg=start["count"] + len(expected))
    after, new = run.js(PIECES), run.js(NEW_PIECES, START_IDS)
    run.check(name, after["count"] == start["count"] + len(expected) and [p["at"] for p in new] == expected
              and sorted(after["selection"]) == sorted(p["id"] for p in new) and after["canUndo"],
              expected=expected, added=new, count=after["count"], selection=after["selection"])


def check_removed(run, name, start, removed):
    run.wait_until(PIECE_COUNT_IS, arg=start["count"] - len(removed))
    after = run.js(PIECES)
    left = run.js("() => Q.store.state.pieces.map((p) => p.id)")
    run.check(name, after["count"] == start["count"] - len(removed) and left == [i for i in START_IDS if i not in removed]
              and after["selection"] == [] and after["canUndo"], count=after["count"], pieces=left, selection=after["selection"])


def check_one_undo(run, name, start):
    run.click("#btn-undo")
    run.wait_until(NOTHING_TO_UNDO)
    back = run.js(PIECES)
    run.check(name, back["snapshot"] == start["snapshot"] and not back["canUndo"], count=back["count"], selection=back["selection"])


def pieces_add(run):
    start = start_pieces(run, ["sq3"])
    click_library_shape(run, 0)
    check_added(run, "pieces: clicking a library shape adds it after the selection and selects it", start, [["sq3", 13.5, 1.5, None]])
    check_one_undo(run, "pieces: one undo takes the added shape back", start)

    start = start_pieces(run, [])
    middle = run.js(VIEW_MIDDLE, [3, 3])
    click_library_shape(run, 0)
    check_added(run, "pieces: a library shape with nothing selected goes to the middle of the view, on the grid", start,
                [["sq3", *middle, None]])
    check_one_undo(run, "pieces: one undo takes that shape back", start)

    start = start_pieces(run, ["sq0"])
    point = drop_library_shape(run, 2, 237, 151)
    at = run.js(DROP_POINT, [*point, 6, 3])
    check_added(run, "pieces: a shape dropped on the canvas is centred on the drop, its corner on the snap step, and selected", start,
                [["rect", *at, None]])
    check_one_undo(run, "pieces: one undo takes the dropped shape back", start)


def pieces_duplicate(run):
    start = start_pieces(run, ["h0", "h1"])
    press(run, "Control+d")
    check_added(run, "pieces: Ctrl+D puts copies after the selection and selects the copies", start,
                [["hst3", 7.5, 4.5, "white"], ["hst3", 10.5, 4.5, "white"]])
    check_one_undo(run, "pieces: one undo takes the copies back", start)


def pieces_copy_paste(run):
    start = start_pieces(run, ["r0"])
    press(run, "Control+c")
    press(run, "Control+v")
    check_added(run, "pieces: Ctrl+C then Ctrl+V pastes a copy after the selection and selects it", start, [["rect", 9, 7.5, "white"]])
    check_one_undo(run, "pieces: one undo takes the pasted copy back", start)

    run.js("() => Q.editor.setSelection([])")
    middle = run.js(VIEW_MIDDLE, [6, 3])
    press(run, "Control+v")
    check_added(run, "pieces: Ctrl+V with nothing selected pastes in the middle of the view, on the grid", start,
                [["rect", *middle, "white"]])
    check_one_undo(run, "pieces: one undo takes that copy back", start)


def pieces_paste_gone_shape(run):
    start_pieces(run, ["h0"])
    press(run, "Control+c")
    run.library_button(1, "delete").click()
    run.page.locator("dialog.modal-sm[open] button[value=yes]").click()
    run.wait_until(SHAPE_COUNT_IS, arg=2)
    before = run.js(PIECES)
    press(run, "Control+v")
    run.wait_until(PIECE_COUNT_IS, arg=5)
    after = run.js(PIECES)
    run.check("pieces: Ctrl+V after the copied piece's shape was deleted adds nothing",
              before["count"] == 5 and after["snapshot"] == before["snapshot"] and after["selection"] == before["selection"],
              before=before["count"], after=after["count"], selection=after["selection"])


def pieces_cut(run):
    start = start_pieces(run, ["sq1"])
    press(run, "Control+x")
    check_removed(run, "pieces: Ctrl+X takes the selection off the quilt and selects nothing", start, ["sq1"])
    check_one_undo(run, "pieces: one undo brings the cut piece back", start)
    run.js("() => Q.editor.setSelection([])")
    press(run, "Control+v")
    check_added(run, "pieces: Ctrl+V after the cut pastes the cut piece", start, [["sq3", *run.js(VIEW_MIDDLE, [3, 3]), "white"]])


def pieces_delete(run):
    start = start_pieces(run, ["sq0", "sq2"])
    press(run, "Delete")
    check_removed(run, "pieces: the Delete key takes the selection off the quilt and selects nothing", start, ["sq0", "sq2"])
    check_one_undo(run, "pieces: one undo brings the deleted pieces back", start)


def pieces_delete_nothing_selected(run):
    """Task 2 review: today the key press does nothing, so the quilt panel keeps its focus (Add a border here)."""
    start = start_pieces(run, [])
    run.reach("#q-border")
    run.js("() => document.querySelector('#q-border').focus()")
    run.js(LOG_NOTICES)
    press(run, "Delete")
    run.wait_until("() => document.activeElement.id === 'q-border'")
    after, notices = run.js(PIECES), run.js("() => window.checkNotices")
    focus = run.js("() => document.activeElement.id")
    run.check("pieces: the Delete key with nothing selected sends no 'selection' notice, keeps the panel's focus and makes no undo step",
              "selection" not in notices and focus == "q-border" and after["snapshot"] == start["snapshot"] and not after["canUndo"],
              notices=notices, focus=focus, canUndo=after["canUndo"])


def pieces_locked(run):
    start = start_pieces(run, ["sq3"])
    press(run, "Control+c")  # copying changes nothing, so the lock allows it
    run.click("#btn-lock")
    run.wait_until(LOCKED_IS, arg=True)
    attempts = [
        ("clicking a library shape", lambda: click_library_shape(run, 0)),
        ("dropping a shape on the canvas", lambda: drop_library_shape(run, 0, 237, 151)),
        ("Ctrl+D", lambda: press(run, "Control+d")),
        ("Ctrl+V", lambda: press(run, "Control+v")),
        ("Ctrl+X", lambda: press(run, "Control+x")),
        ("the Delete key", lambda: press(run, "Delete")),
    ]
    for what, attempt in attempts:
        run.js("() => { document.querySelector('#toast').textContent = ''; }")
        attempt()
        run.wait_until(TOAST_IS, arg=LOCK_TOAST)
        after, toast = run.js(PIECES), run.toast()
        run.check(f"locked: {what} is refused with the lock toast and the quilt unchanged",
                  toast == LOCK_TOAST and after["snapshot"] == start["snapshot"] and after["count"] == 7
                  and not after["canUndo"] and after["selection"] == ["sq3"], toast=toast, count=after["count"], selection=after["selection"])
    run.click("#btn-lock")
    run.wait_until(LOCKED_IS, arg=False)


def run(run):
    run.open_app()
    pieces_add(run)
    pieces_duplicate(run)
    pieces_copy_paste(run)
    pieces_paste_gone_shape(run)
    pieces_cut(run)
    pieces_delete(run)
    pieces_delete_nothing_selected(run)
    pieces_locked(run)
