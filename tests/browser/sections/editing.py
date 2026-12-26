"""Section editing: adding/duplicating/copying/pasting/cutting/deleting pieces, transforms, ordering, and lock."""

from sections.shapes import LOCK_TOAST, NOTHING_TO_UNDO, TOAST_IS, LOCKED_IS, open_shapes_project
from sections.shapes import LOCK_TOAST, LOCKED_IS, TOAST_IS, open_shapes_project

NAME = "editing"
PHONE = False


# ============================================================ pieces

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
    run.wait_until(PIECE_COUNT_IS, arg=6)
    after = run.js(PIECES)
    restored = run.js("""() => { const p = Q.store.state.pieces.at(-1), s = Q.store.shapeById(p.shapeId);
        return s && s.type === 'hst' && s.params.size === 3 && Q.editor.selection.has(p.id); }""")
    run.check("pieces: Ctrl+V restores the copied triangle with its deleted shape",
              before["count"] == 5 and after["count"] == 6 and restored,
              before=before["count"], after=after["count"], selection=after["selection"])
    run.click("#btn-undo")
    run.wait_until(PIECE_COUNT_IS, arg=5)
    run.check("pieces: one undo removes both restored shape and patch", run.js(PIECES)["snapshot"] == before["snapshot"])


def pieces_paste_another_quilt(run):
    start_pieces(run, ["sq0", "sq1"])
    run.click("#s-copy")
    open_shapes_project(run)
    before = run.js(PIECES)
    run.click("#q-paste")
    run.click("#paste-presets [data-place=start]")
    warning = run.page.locator("#paste-warning").text_content()
    run.check("pieces: the preview flags the two squares it would cover", "overlaps 2 existing pieces" in warning, warning=warning)
    run.page.fill("#paste-left", "400")
    run.check("pieces: a placement past the quilt size limit is disabled", run.page.locator("#paste-apply").is_disabled())
    press(run, "Escape")
    run.check("pieces: cancelling a cross-quilt paste changes nothing", run.js(PIECES) == before)
    press(run, "Control+v")
    run.page.fill("#paste-left", "36 1/2")
    run.click("#paste-apply")
    check_added(run, "pieces: Paste uses the preview's fractional offset", before,
                [["sq3", 38, 1.5, "white"], ["sq3", 41, 1.5, "white"]])
    run.check("pieces: the canvas takes in the copied squares", run.js("() => Q.store.state.quilt.width") == 42.5)
    check_one_undo(run, "pieces: one undo restores the old canvas and pieces", before)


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


def run_pieces(run):
    run.open_app()
    pieces_add(run)
    pieces_duplicate(run)
    pieces_copy_paste(run)
    pieces_paste_another_quilt(run)
    pieces_paste_gone_shape(run)
    pieces_cut(run)
    pieces_delete(run)
    pieces_delete_nothing_selected(run)
    pieces_locked(run)


# ============================================================ transforms

# Each piece as [x, y, rotation, flipX, flipY, scale], by id, and the pieces' order.
PLACES = """() => ({ at: Object.fromEntries(Q.store.state.pieces.map((p) => [p.id, [p.x, p.y, p.rotation, p.flipX, p.flipY, p.scale]])),
  order: Q.store.state.pieces.map((p) => p.id) })"""
SOMETHING_TO_UNDO = "() => Q.store.canUndo()"


def start_transforms(run, selection):
    open_shapes_project(run, with_tilted=True)
    run.js("(ids) => Q.editor.setSelection(ids)", selection)
    run.js("() => { document.activeElement && document.activeElement.blur(); document.querySelector('#toast').textContent = ''; }")
    return run.js(PIECES), run.js(PLACES)


def set_box(run, box, value):
    """Types into a panel box and leaves it, as a quilter does: the box's change event fires on leaving."""
    run.reach(f"#inspector {box}")
    field = run.page.locator(f"#inspector {box}")
    field.fill(str(value))
    field.blur()


def check_transformed(run, name, start, places, changed=None, order=None):
    """The pieces in `changed` are at their [x, y, rotation, flipX, flipY, scale], the others as they started, in
    `order` when given; the selection stays, nothing toasts, and one undo gives back the start."""
    run.wait_until(SOMETHING_TO_UNDO)
    after, now, toast = run.js(PIECES), run.js(PLACES), run.toast()
    want = {**places["at"], **(changed or {})}
    run.check(name, now["at"] == want and now["order"] == (order or places["order"]) and after["selection"] == start["selection"]
              and toast == "" and after["canUndo"],
              changed={i: now["at"][i] for i in (changed or {})}, order=now["order"], toast=toast, selection=after["selection"])
    check_one_undo(run, name + "; one undo takes it back", start)


def transforms_rotate(run):
    start, places = start_transforms(run, ["sq0", "sq1"])
    press(run, "r")
    check_transformed(run, "transforms: the R key turns the group 90° about the middle of its box", start, places,
                      {"sq0": [3, 0, 90, 1, 1, 1], "sq1": [3, 3, 90, 1, 1, 1]})
    start, places = start_transforms(run, ["h0", "h1"])
    press(run, "Shift+R")
    check_transformed(run, "transforms: Shift+R turns the group 90° the other way", start, places,
                      {"h0": [3, 6, 270, 1, 1, 1], "h1": [3, 3, 270, 1, 1, 1]})
    start, places = start_transforms(run, ["sq0", "sq1"])
    run.click("#inspector [data-rot='45']")
    check_transformed(run, "transforms: the 45° button turns the group, its places rounded to 4 places", start, places,
                      {"sq0": [1.9393, 0.4393, 45, 1, 1, 1], "sq1": [4.0607, 2.5607, 45, 1, 1, 1]})


def transforms_flip(run):
    start, places = start_transforms(run, ["h0", "h1"])
    run.click("#inspector [data-flip=h]")
    check_transformed(run, "transforms: the Horizontal mirror button mirrors the group left to right", start, places,
                      {"h0": [4.5, 4.5, 0, -1, 1, 1], "h1": [1.5, 4.5, 0, -1, 1, 1]})
    start, places = start_transforms(run, ["t45"])
    run.click("#inspector [data-flip=v]")
    check_transformed(run, "transforms: the Vertical mirror button mirrors a tilted triangle and keeps its box's corner", start, places,
                      {"t45": [20, 17.8787, 315, 1, -1, 1]})


def transforms_boxes(run):
    start, places = start_transforms(run, ["h1"])
    set_box(run, "#s-angle", 370)
    check_transformed(run, "transforms: the angle box sets the angle, 370 as 10", start, places, {"h1": [4.5, 4.5, 10, 1, 1, 1]})
    start, places = start_transforms(run, ["sq2", "sq3"])
    set_box(run, "#s-scale", 150)
    check_transformed(run, "transforms: the size box sets each piece's scale", start, places,
                      {"sq2": [7.5, 1.5, 0, 1, 1, 1.5], "sq3": [10.5, 1.5, 0, 1, 1, 1.5]})
    start, places = start_transforms(run, ["t45"])
    set_box(run, "#s-x", 10)
    check_transformed(run, "transforms: the Left box moves the box's left edge there", start, places, {"t45": [12.1213, 20, 45, 1, 1, 1]})
    start, places = start_transforms(run, ["h0", "r0"])
    set_box(run, "#s-y", 20)
    check_transformed(run, "transforms: the Top box moves the group's top edge there", start, places,
                      {"h0": [1.5, 21.5, 0, 1, 1, 1], "r0": [3, 24.5, 0, 1, 1, 1]})


def transforms_nudge(run):
    start, places = start_transforms(run, ["sq2"])
    press(run, "ArrowRight")
    check_transformed(run, "transforms: an arrow key nudges by the snap step (0.5″)", start, places, {"sq2": [8, 1.5, 0, 1, 1, 1]})
    start, places = start_transforms(run, ["sq2", "t45"])
    press(run, "Shift+ArrowDown")
    check_transformed(run, "transforms: Shift+arrow nudges by 1″", start, places,
                      {"sq2": [7.5, 2.5, 0, 1, 1, 1], "t45": [20, 21, 45, 1, 1, 1]})


def transforms_order(run):
    start, places = start_transforms(run, ["sq0"])
    run.click("#inspector #s-front")
    check_transformed(run, "transforms: To front puts the selection last in the quilt", start, places,
                      order=["sq1", "sq2", "sq3", "h0", "h1", "r0", "t45", "sq0"])
    start, places = start_transforms(run, ["r0", "h1"])
    run.click("#inspector #s-back")
    check_transformed(run, "transforms: To back puts the selection first, in its own order", start, places,
                      order=["h1", "r0", "sq0", "sq1", "sq2", "sq3", "h0", "t45"])


PANEL_CONTROLS = ["[data-rot]", "[data-flip]", "#s-angle", "#s-scale", "#s-x", "#s-y", "#s-front", "#s-back"]


def transforms_locked(run):
    start, _ = start_transforms(run, ["sq0", "sq1"])
    run.click("#btn-lock")
    run.wait_until(LOCKED_IS, arg=True)
    shown = run.js("(controls) => controls.filter((c) => document.querySelector('#inspector ' + c))", PANEL_CONTROLS)
    note = run.js("() => !!document.querySelector('#inspector .locked-note')")
    run.check("locked: the panel shows the locked note and none of the turn, mirror, size, place or order controls",
              note and shown == [], shown=shown, note=note)
    # The panel's controls call these editor functions; while locked they are hidden, so the calls stand in for them.
    attempts = [
        ("the R key", lambda: press(run, "r")),
        ("Shift+R", lambda: press(run, "Shift+R")),
        ("the H key", lambda: press(run, "h")),
        ("the V key", lambda: press(run, "v")),
        ("an arrow key", lambda: press(run, "ArrowRight")),
        ("rotateSelected (the turn buttons)", lambda: run.js("() => Q.editor.rotateSelected(45)")),
        ("flipSelected (the mirror buttons)", lambda: run.js("() => Q.editor.flipSelected('v')")),
        ("setRotation (the angle box)", lambda: run.js("() => Q.editor.setRotation(30)")),
        ("setScale (the size box)", lambda: run.js("() => Q.editor.setScale(2)")),
        ("setPosition (the Left and Top boxes)", lambda: run.js("() => Q.editor.setPosition(10, 10)")),
        ("reorder front (To front)", lambda: run.js("() => Q.editor.reorder('front')")),
        ("reorder back (To back)", lambda: run.js("() => Q.editor.reorder('back')")),
    ]
    for what, attempt in attempts:
        run.js("() => { document.querySelector('#toast').textContent = ''; }")
        attempt()
        run.wait_until(TOAST_IS, arg=LOCK_TOAST)
        after, toast = run.js(PIECES), run.toast()
        run.check(f"locked: {what} is refused with the lock toast and the quilt unchanged",
                  toast == LOCK_TOAST and after["snapshot"] == start["snapshot"] and not after["canUndo"]
                  and after["selection"] == ["sq0", "sq1"], toast=toast, selection=after["selection"])
    run.click("#btn-lock")
    run.wait_until(LOCKED_IS, arg=False)


def transforms_set_rotation_nothing_selected(run):
    start, _ = start_transforms(run, [])
    run.js(LOG_NOTICES)
    run.js("() => Q.editor.setRotation(45)")
    run.wait_until(TOAST_IS, arg="")
    after, toast, notices = run.js(PIECES), run.toast(), run.js("() => window.checkNotices")
    run.check("transforms: set rotation with nothing selected, unlocked, shows no toast, sends no notice and makes no undo step",
              toast == "" and notices == [] and after["snapshot"] == start["snapshot"] and not after["canUndo"],
              toast=toast, notices=notices)
    run.click("#btn-lock")
    run.wait_until(LOCKED_IS, arg=True)
    run.js("() => { document.querySelector('#toast').textContent = ''; }")
    run.js("() => Q.editor.setRotation(45)")
    run.wait_until(TOAST_IS, arg=LOCK_TOAST)
    after, toast = run.js(PIECES), run.toast()
    run.check("locked: set rotation with nothing selected shows the lock toast and changes nothing",
              toast == LOCK_TOAST and after["snapshot"] == start["snapshot"] and not after["canUndo"], toast=toast)
    run.click("#btn-lock")
    run.wait_until(LOCKED_IS, arg=False)


def run_transforms(run):
    run.open_app()
    transforms_rotate(run)
    transforms_flip(run)
    transforms_boxes(run)
    transforms_nudge(run)
    transforms_order(run)
    transforms_locked(run)
    transforms_set_rotation_nothing_selected(run)


def run(run):
    run_pieces(run)
    run.context = run.new_context()
    run_transforms(run)
