"""Section fabric: giving pieces a fabric by click, Enter, the panel and drag and drop; new fabrics; the lock; the phone.

Four 3″ squares in a row, f0 to f3. f0 and f1 are in the print: f0 with its print placed, f1 from an old file with
no placement at all. f2 and f3 are in White, with an empty placement. The library: White, Red, the print.
"""

import base64

from common import SHEET_SETTLED
from guide import GUIDE_CLOSED
from page_state import (CAN_UNDO, CLEAR_TOAST, FINISH_READ, HOLD_READ, LOCKED_IS, NOTHING_FOCUSED,
                        SELECTION_SIZE_IS, SET_SELECTION, TOAST_IS, TWO_FRAMES)
from sections.editing import PIECES, check_one_undo, press
from sections.shapes import CLOSE_HANDLED, IS_SHOWN, NOTE_CLOSE

NAME = "fabric"

PHONE = {"width": 390, "height": 844}

FABRIC_PROJECT = """(widthIn) => {
  const c = document.createElement('canvas');
  c.width = 40;
  c.height = 40;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#7b241c';
  ctx.fillRect(0, 0, 40, 40);
  ctx.fillStyle = '#f9e79f';
  ctx.fillRect(0, 0, 20, 20);
  ctx.fillRect(20, 20, 20, 20);
  const print = { id: 'print', name: 'Print', kind: 'image', widthIn: widthIn ?? 6, dataUrl: c.toDataURL('image/png'), imgW: 40, imgH: 40 };
  const sq = { id: 'sq3', name: 'Square 3', type: 'square', params: { size: 3 }, points: Q.geo.buildShape('square', { size: 3 }) };
  const piece = (id, i, fabricId, more) => ({ id, shapeId: 'sq3', x: 1.5 + 3 * i, y: 1.5, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId, ...more });
  const pieces = [piece('f0', 0, 'print', { fill: { zoom: 2, rotation: 30, offsetX: 1, offsetY: -1 } }), piece('f1', 1, 'print'),
    piece('f2', 2, 'white', { fill: {} }), piece('f3', 3, 'white', { fill: {} })];
  const fabrics = [{ id: 'white', name: widthIn === 0.125 ? 'Wh\\nite' : 'White', kind: 'color', color: '#FFFFFF' }, { id: 'red', name: 'Red', kind: 'color', color: '#c0392b' }, print];
  Q.store.importProjectFile(JSON.stringify({ app: 'quilt-designer', version: 3, name: 'Fabric check', quilt: { gridSize: 1 },
    shapes: [sq], fabrics, blocks: [],
    layout: { centre: { width: 36, height: 36, pieces, grids: [] }, borders: [] }, order: pieces.map((p) => p.id) }));
}"""

# FABRIC_PROJECT just opened: its 4 pieces drawn, its 3 fabrics listed, no undo step yet.
FABRIC_OPENED = """() => document.querySelectorAll('#stage .piece').length === 4
  && document.querySelectorAll('#fabric-library .fabric-item').length === 3 && !Q.store.canUndo()"""

WHITE, RED, PRINT = 0, 1, 2  # the library fabrics' places
SELECT_TOAST = "Select one or more pieces first, then click a fabric"
SELECT_TOAST_ENTER = "Select one or more pieces first"
DROP_TOAST = "Drop the fabric onto a piece"
RESET = {"zoom": 1, "rotation": 0, "offsetX": 0, "offsetY": 0}

# Each piece's [fabricId, fill] by id; a piece with no fill at all shows 'no fill'.
LOOKS = """() => Object.fromEntries(Q.store.state.pieces.map((p) => [p.id, [p.fabricId, 'fill' in p ? p.fill : 'no fill']]))"""

# Each [id, zoom] given is a piece whose print scale is that zoom (a piece with none counts as 1).
ZOOMS_ARE = """(want) => want.every(([id, zoom]) => { const p = Q.store.state.pieces.find((q) => q.id === id);
  return ((p.fill && p.fill.zoom) || 1) === zoom; })"""
SNAPSHOT_IS = "(snap) => Q.store.snapshot() === snap"

# The client point of a quilt point, and of a piece's middle.
CLIENT_POINT = """([x, y]) => { const r = document.querySelector('#stage').getBoundingClientRect(), v = Q.editor.view;
  return [r.left + (x - v.x) * v.scale, r.top + (y - v.y) * v.scale]; }"""
PIECE_MIDDLE = """(id) => { const p = Q.store.state.pieces.find((q) => q.id === id); return [p.x, p.y]; }"""

# A 30 × 20 px photo, as the base64 body of a PNG.
PHOTO = """() => { const c = document.createElement('canvas');
  c.width = 30;
  c.height = 20;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#154360';
  ctx.fillRect(0, 0, 30, 20);
  ctx.fillStyle = '#d5f5e3';
  ctx.fillRect(0, 0, 15, 10);
  return c.toDataURL('image/png').split(',')[1]; }"""

# The page is `width` px wide and laid out for it (the tab bar shows only in the phone layout).
LAID_OUT_AT = """([width, phone]) => innerWidth === width
  && (getComputedStyle(document.querySelector('.mobile-nav')).display !== 'none') === phone"""


def start_fabric(run, selection):
    run.js(FABRIC_PROJECT)
    run.wait_until(FABRIC_OPENED)
    run.js(SET_SELECTION, selection)
    run.js(NOTHING_FOCUSED)
    return run.js(PIECES), run.js(LOOKS)


def zooms(looks, ids):
    """[id, zoom] for each id, from `looks` (a piece with no print scale counts as 1)."""
    return [[i, looks[i][1].get("zoom", 1) if isinstance(looks[i][1], dict) else 1] for i in ids]


# The actions below only act; each check waits for the change it reads before reading it.

def fabric_item(run, index):
    run.reach("#fabric-library")
    return run.page.locator("#fabric-library .fabric-item").nth(index)


def click_fabric(run, index):
    fabric_item(run, index).locator(".swatch").click()


def enter_on_fabric(run, index):
    fabric_item(run, index).focus()
    press(run, "Enter")


def click_inspector(run, button):
    run.click(f"#inspector {button}")


def drop_fabric(run, index, at):
    """Drags library fabric `index` onto the canvas and drops it at quilt point `at`."""
    transfer = run.page.evaluate_handle("new DataTransfer()")
    fabric_item(run, index).dispatch_event("dragstart", {"dataTransfer": transfer})
    x, y = run.js(CLIENT_POINT, at)
    run.page.locator("#stage").dispatch_event("drop", {"dataTransfer": transfer, "clientX": x, "clientY": y})


def lock(run):
    """Clicks the lock button, which locks or unlocks the layout, and clears the toast."""
    was_locked = run.js("() => Q.store.state.locked")
    run.click("#btn-lock")
    run.wait_until(LOCKED_IS, arg=not was_locked)
    run.js(CLEAR_TOAST)


def check_looks(run, name, start, looks, changed, locked=False):
    """The pieces in `changed` have their [fabricId, fill] and the others are as they started; the selection stays,
    nothing toasts, the layout is (or is not) locked, and one undo gives back the start."""
    run.wait_until(CAN_UNDO)
    after, now, toast = run.js(PIECES), run.js(LOOKS), run.toast()
    is_locked = run.js("() => Q.store.state.locked")
    run.check(name, now == {**looks, **changed} and after["selection"] == start["selection"] and toast == "" and after["canUndo"]
              and is_locked == locked, changed={i: now[i] for i in changed}, toast=toast, selection=after["selection"], locked=is_locked)
    check_one_undo(run, name + "; one undo takes it back", start)


def check_refused(run, name, start, toast, locked=False):
    """The toast is `toast`, the layout is (or is not) locked, and the quilt, the selection and the undo list are as
    they started."""
    run.wait_until(TOAST_IS, arg=toast)
    after, shown, is_locked = run.js(PIECES), run.toast(), run.js("() => Q.store.state.locked")
    run.check(name, shown == toast and after["snapshot"] == start["snapshot"] and after["selection"] == start["selection"]
              and not after["canUndo"] and is_locked == locked, toast=shown, selection=after["selection"], canUndo=after["canUndo"],
              locked=is_locked)


# The fabric added last is called `name` and is on f2 and f3.
ADDED_TO_F2_F3 = """(name) => { const s = Q.store.state, f = s.fabrics[s.fabrics.length - 1];
  return f.name === name && ['f2', 'f3'].every((id) => s.pieces.find((p) => p.id === id).fabricId === f.id); }"""
F2_F3_IN_WHITE = """() => ['f2', 'f3'].every((id) => Q.store.state.pieces.find((p) => p.id === id).fabricId === 'white')"""


def check_two_undo_steps(run, name, start, looks, added_name):
    """Adding a fabric with pieces selected: the new fabric is added and given to them; the first undo takes it off
    the pieces, the second takes it out of the library."""
    run.wait_until(ADDED_TO_F2_F3, arg=added_name)
    now, fabrics = run.js(LOOKS), run.js("() => Q.store.state.fabrics.map((f) => [f.id, f.name])")
    added = fabrics[-1][0] if len(fabrics) == 4 and fabrics[-1][1] == added_name else None
    want = {**looks, "f2": [added, {}], "f3": [added, {}]}
    run.check(name, added is not None and now == want and run.js(PIECES)["selection"] == ["f2", "f3"],
              fabrics=[f[1] for f in fabrics], changed={i: now[i] for i in ("f2", "f3")})
    run.click("#btn-undo")
    run.wait_until(F2_F3_IN_WHITE)
    first = run.js(LOOKS), run.js("() => Q.store.state.fabrics.map((f) => f.name)"), run.js(CAN_UNDO)
    run.check(name + "; the first undo takes the fabric off the pieces and leaves it in the library",
              first[0] == looks and first[1] == ["White", "Red", "Print", added_name] and first[2], looks=first[0], fabrics=first[1])
    check_one_undo(run, name + "; the second undo takes it out of the library", start)


def fabric_click(run):
    start, looks = start_fabric(run, ["f2", "f3"])
    click_fabric(run, RED)
    check_looks(run, "fabric: clicking a fabric gives the selected pieces that fabric", start, looks,
                {"f2": ["red", {}], "f3": ["red", {}]})
    start, looks = start_fabric(run, ["f0"])
    enter_on_fabric(run, RED)
    check_looks(run, "fabric: Enter on a fabric gives the selected piece that fabric and keeps its print placement", start, looks,
                {"f0": ["red", {"zoom": 2, "rotation": 30, "offsetX": 1, "offsetY": -1}]})
    start, looks = start_fabric(run, ["f2"])
    fabric_item(run, RED).focus()
    press(run, "Space")
    check_looks(run, "fabric: Space applies a focused fabric without panning the canvas", start, looks, {"f2": ["red", {}]})
    start, _ = start_fabric(run, [])
    click_fabric(run, RED)
    check_refused(run, "fabric: clicking a fabric with nothing selected shows today's toast and changes nothing", start, SELECT_TOAST)
    start, _ = start_fabric(run, [])
    enter_on_fabric(run, RED)
    check_refused(run, "fabric: Enter on a fabric with nothing selected shows today's toast and changes nothing", start,
                  SELECT_TOAST_ENTER)


def fabric_panel(run):
    start, looks = start_fabric(run, ["f2", "f3"])
    click_inspector(run, "#s-clear-fabric")
    check_looks(run, "fabric: Remove fabric takes the fabric off the selected pieces", start, looks,
                {"f2": [None, {}], "f3": [None, {}]})
    start, looks = start_fabric(run, ["f0", "f1"])
    click_inspector(run, "#s-reset-fill")
    check_looks(run, "fabric: Reset print placement sets scale 100%, angle 0 and no shift, a piece with none included", start, looks,
                {"f0": ["print", RESET], "f1": ["print", RESET]})


def fabric_drop(run):
    start, looks = start_fabric(run, ["f2", "f3"])
    drop_fabric(run, RED, run.js(PIECE_MIDDLE, "f3"))
    check_looks(run, "fabric: a fabric dropped on a selected piece goes on every selected piece", start, looks,
                {"f2": ["red", {}], "f3": ["red", {}]})
    start, looks = start_fabric(run, ["f2"])
    drop_fabric(run, RED, run.js(PIECE_MIDDLE, "f1"))
    check_looks(run, "fabric: a fabric dropped on a piece that is not selected goes on that piece alone", start, looks,
                {"f1": ["red", "no fill"]})
    start, _ = start_fabric(run, ["f2"])
    drop_fabric(run, RED, [30, 30])
    check_refused(run, "fabric: a fabric dropped off every piece shows today's toast and changes nothing", start, DROP_TOAST)


def fabric_added_to_selection(run):
    start, looks = start_fabric(run, ["f2", "f3"])
    run.click("#btn-add-solid")
    run.page.fill("#fabric-name", "Green")
    run.click("#fabric-save")
    check_two_undo_steps(run, "fabric: a new solid saved with pieces selected goes on them", start, looks, "Green")
    start, looks = start_fabric(run, ["f2", "f3"])
    photo = base64.b64decode(run.js(PHOTO))
    run.page.set_input_files("#fabric-input", files=[{"name": "Blue_print.png", "mimeType": "image/png", "buffer": photo}])
    check_two_undo_steps(run, "fabric: one photo added with pieces selected goes on them", start, looks, "Blue print")


def delayed_photos(run):
    """Release the upload's decode after the selection or the whole project has changed."""
    def hold_photo():
        run.js(HOLD_READ, "decode")
        run.page.set_input_files("#fabric-input", {"name": "Late.png", "mimeType": "image/png",
                                                    "buffer": base64.b64decode(run.js(PHOTO))})

    _, original = start_fabric(run, ["f2"])
    hold_photo()
    run.js(SET_SELECTION, ["f3"])
    run.js(FINISH_READ, False)
    run.js(TWO_FRAMES)
    run.check("fabric: a late photo stays in the library without recolouring a changed selection",
              run.js(LOOKS) == original and run.js("() => Q.store.state.fabrics.at(-1).name") == "Late"
              and run.js("() => [...Q.editor.selection]") == ["f3"])
    hold_photo()
    count = run.js("() => Q.store.state.fabrics.length")
    run.js(CLEAR_TOAST)
    run.page.set_input_files("#open-input", {"name": "bad.quilt", "mimeType": "application/json", "buffer": b"{"})
    run.page.wait_for_selector("#toast.show")
    run.js(FINISH_READ, False)
    run.js(TWO_FRAMES)
    run.check("fabric: a rejected quilt file leaves the upload in the current project",
              run.js("() => Q.store.state.fabrics.length") == count + 1)
    for fail in (False, True):
        hold_photo()
        # Reopen a project with exactly the same piece IDs and selection.
        start_fabric(run, ["f3"])
        before = run.js("() => Q.store.exportProjectFile()")
        run.js(FINISH_READ, fail)
        run.js(TWO_FRAMES)
        outcome = "decode error" if fail else "photo"
        run.check(f"fabric: a late {outcome} cannot affect a different quilt with the same IDs",
                  run.js("() => Q.store.exportProjectFile()") == before and not run.js(CAN_UNDO) and not run.toast())


# Moves a print slider in the panel and lets go, as a quilter does: one input event, then one change event.
SLIDE = """([slider, value]) => { const s = document.querySelector('#inspector ' + slider);
  s.value = value;
  s.dispatchEvent(new Event('input', { bubbles: true }));
  s.dispatchEvent(new Event('change', { bubbles: true })); }"""


def check_slider_still_works(run, name, looks):
    """With f0 and f1 selected and in the print, from `looks`: the print scale slider set to 150% gives both zoom
    1.5 and leaves the rest, and one undo gives `looks` back."""
    run.js(SLIDE, ["#s-zoom", 1.5])
    run.wait_until(ZOOMS_ARE, arg=[["f0", 1.5], ["f1", 1.5]])
    now = run.js(LOOKS)
    zoomed = {i: ["print", {**(looks[i][1] if isinstance(looks[i][1], dict) else {}), "zoom": 1.5}] for i in ("f0", "f1")}
    run.check(name, now == {**looks, **zoomed}, changed={i: now[i] for i in ("f0", "f1")})
    run.js("() => Q.store.undo()")
    run.wait_until(ZOOMS_ARE, arg=zooms(looks, ("f0", "f1")))
    back = run.js(LOOKS)
    run.check(name + "; one undo takes the slide back", back == looks, looks={i: back[i] for i in ("f0", "f1")})


def fabric_no_change(run):
    """A fabric click or Reset print placement that changes nothing sends no notice, so the panel is not rebuilt: the
    print sliders bound before it must still change the quilt."""
    start, looks = start_fabric(run, ["f0", "f1"])
    click_fabric(run, PRINT)
    run.wait_until(TOAST_IS, arg="")
    after, toast = run.js(PIECES), run.toast()
    run.check("fabric: clicking the fabric the selected pieces already have changes nothing and makes no undo step",
              after["snapshot"] == start["snapshot"] and not after["canUndo"] and toast == "", canUndo=after["canUndo"], toast=toast)
    check_slider_still_works(run, "fabric: after that click, the print scale slider still changes the selected pieces", looks)
    start, _ = start_fabric(run, ["f0", "f1"])
    click_inspector(run, "#s-reset-fill")
    run.wait_until(ZOOMS_ARE, arg=[["f0", 1], ["f1", 1]])
    reset = run.js(LOOKS)
    click_inspector(run, "#s-reset-fill")
    check_slider_still_works(run, "fabric: after Reset print placement twice, the print scale slider still changes the selected pieces",
                             reset)
    run.js("() => Q.store.undo()")
    run.wait_until(SNAPSHOT_IS, arg=start["snapshot"])
    back = run.js(PIECES)
    run.check("fabric: Reset print placement twice makes one undo step", back["snapshot"] == start["snapshot"] and not back["canUndo"],
              canUndo=back["canUndo"])


def fabric_locked(run):
    attempts = [
        ("clicking a fabric", ["f2", "f3"], lambda: click_fabric(run, RED), {"f2": ["red", {}], "f3": ["red", {}]}),
        ("Remove fabric", ["f2", "f3"], lambda: click_inspector(run, "#s-clear-fabric"), {"f2": [None, {}], "f3": [None, {}]}),
        ("Reset print placement", ["f0", "f1"], lambda: click_inspector(run, "#s-reset-fill"),
         {"f0": ["print", RESET], "f1": ["print", RESET]}),
        ("dropping a fabric on a piece", ["f2"], lambda: drop_fabric(run, RED, run.js(PIECE_MIDDLE, "f0")),
         {"f0": ["red", {"zoom": 2, "rotation": 30, "offsetX": 1, "offsetY": -1}]}),
    ]
    for what, selection, attempt, changed in attempts:
        start, looks = start_fabric(run, selection)
        lock(run)
        attempt()
        check_looks(run, f"locked: {what} still applies", start, looks, changed, locked=True)
        lock(run)  # unlocks
    start, _ = start_fabric(run, [])
    lock(run)
    click_fabric(run, RED)
    check_refused(run, "locked: clicking a fabric with nothing selected shows the select toast, not the lock toast", start, SELECT_TOAST,
                  locked=True)
    lock(run)


UNDO_LOCKED_TOAST = "The layout is locked — unlock it to undo a layout change"
REDO_LOCKED_TOAST = "The layout is locked — unlock it to redo a layout change"
F2_FABRIC_IS = "(fabricId) => Q.store.state.pieces.find((p) => p.id === 'f2').fabricId === fabricId"


def fabric_locked_undo(run):
    """Locked, Ctrl+Z goes back through a fabric change, then stops at a move with the lock toast."""
    start, _ = start_fabric(run, ["f2"])
    run.js("() => Q.quiltEdits.applyChange(Q.quiltEdits.moveBy(Q.store.state, ['f2'], 0, 6))")
    lock(run)
    click_fabric(run, RED)
    run.wait_until(F2_FABRIC_IS, arg="red")
    press(run, "Control+z")
    back = run.wait_until(F2_FABRIC_IS, arg="white")
    moved = run.js(PIECES)
    press(run, "Control+z")
    toasted = run.wait_until(TOAST_IS, arg=UNDO_LOCKED_TOAST)
    after = run.js(PIECES)
    undo_enabled = run.js("() => !document.querySelector('#btn-undo').disabled")
    run.check("locked: Ctrl+Z gives back the fabric, then shows the lock toast and leaves the moved piece where it is",
              back and toasted and after["snapshot"] == moved["snapshot"] and after["canUndo"] and undo_enabled,
              toast=run.toast(), canUndo=after["canUndo"], undo_enabled=undo_enabled)
    lock(run)  # unlocks
    press(run, "Control+z")
    unmoved = run.wait_until(SNAPSHOT_IS, arg=start["snapshot"])
    lock(run)
    press(run, "Control+Shift+z")
    redo_toasted = run.wait_until(TOAST_IS, arg=REDO_LOCKED_TOAST)
    after = run.js(PIECES)
    redo_enabled = run.js("() => !document.querySelector('#btn-redo').disabled")
    run.check("locked: Ctrl+Shift+Z that would move the piece again shows the redo lock toast and changes nothing",
              unmoved and redo_toasted and after["snapshot"] == start["snapshot"] and redo_enabled,
              toast=run.toast(), redo_enabled=redo_enabled)
    lock(run)  # unlocks


# Where the focus is: the fabric tile holding it (its index, or -1), what in the tile has it ('tile' or 'edit'), and
# whether that control shows.
FABRIC_FOCUS = """() => { const isShown = """ + IS_SHOWN + """, a = document.activeElement;
  const tile = a.closest('#fabric-library .fabric-item'), tiles = [...document.querySelectorAll('#fabric-library .fabric-item')];
  return { index: tiles.indexOf(tile), on: tile === a ? 'tile' : (a.classList.contains('edit') ? 'edit' : a.tagName),
    shown: isShown(a) }; }"""
# Whether the Edit button of the fabric tile at this index shows.
FABRIC_EDIT_SHOWN = """(index) => (""" + IS_SHOWN + """)(document.querySelectorAll('#fabric-library .fabric-item .edit')[index])"""
FABRIC_DIALOG_OPEN = "(open) => document.querySelector('#fabric-dialog').open === open"


def fabric_by_keyboard(run):
    """A fabric tile's Edit button by Tab and Enter, and the focus through a redraw of the library."""
    start, looks = start_fabric(run, ["f2", "f3"])
    fabric_item(run, RED).focus()
    press(run, "Tab")
    on_edit = run.js(FABRIC_FOCUS)
    press(run, "Enter")
    opened = run.wait_until(FABRIC_DIALOG_OPEN, arg=True)
    now, after = run.js(LOOKS), run.js(PIECES)
    run.check("fabric: Tab from a fabric reaches its Edit button, and Enter opens Edit fabric without applying the fabric",
              on_edit == {"index": RED, "on": "edit", "shown": True} and opened and now == looks and not after["canUndo"],
              on_edit=on_edit, changed={i: now[i] for i in now if now[i] != looks[i]}, canUndo=after["canUndo"])
    run.js(NOTE_CLOSE, "#fabric-dialog")
    press(run, "Escape")
    run.wait_until(CLOSE_HANDLED)
    back = run.wait_until("(index) => document.querySelectorAll('#fabric-library .fabric-item')[index].contains(document.activeElement)",
                          arg=RED)
    run.check("fabric: closing Edit fabric opened from a fabric's Edit puts the focus back in that fabric", back,
              focus=run.js(FABRIC_FOCUS))

    fabric_item(run, RED).focus()
    press(run, "Control+a")
    selected = run.wait_until(SELECTION_SIZE_IS, arg=4)
    focus = run.js(FABRIC_FOCUS)
    run.check("fabric: Ctrl+A with a fabric focused selects every piece and keeps the focus on that fabric",
              selected and focus == {"index": RED, "on": "tile", "shown": True}, focus=focus)


def fabric_clicked_shows_no_edit(run):
    """A fabric clicked with the mouse keeps the focus, but its Edit button hides once the pointer leaves."""
    start_fabric(run, ["f2"])
    click_fabric(run, RED)
    applied = run.wait_until(F2_FABRIC_IS, arg="red")
    run.page.mouse.move(5, 5)
    focus, edit_shown = run.js(FABRIC_FOCUS), run.js(FABRIC_EDIT_SHOWN, RED)
    run.check("fabric: after a mouse click on a fabric and the pointer moved away, its Edit button does not show",
              applied and focus["index"] == RED and not edit_shown, focus=focus, edit_shown=edit_shown)


DIRECTIONAL_PROJECT = """() => {
  const rect = { id: 'r63', name: 'Rect 6x3', type: 'rectangle', params: { w: 6, h: 3 }, points: Q.geo.buildShape('rectangle', { w: 6, h: 3 }) };
  const pieces = Array.from({ length: 33 }, (_, i) => ({
    id: 'p' + i, shapeId: 'r63', x: 3 + (i % 6) * 6, y: 1.5 + Math.floor(i / 6) * 3,
    rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: 'stripe', fill: {},
  }));
  const fabrics = [{ id: 'stripe', name: 'Stripe', kind: 'color', color: '#2b4c7e' }];
  Q.store.importProjectFile(JSON.stringify({ app: 'quilt-designer', version: 3, name: 'Directional check',
    quilt: { gridSize: 1 }, shapes: [rect], fabrics, blocks: [],
    layout: { centre: { width: 42, height: 24, pieces, grids: [] }, borders: [] }, order: pieces.map((p) => p.id) }));
}"""

XSS_PAYLOAD = "<img src=x onerror=window.__xss=1>"
XSS_PROJECT = """(payload) => {
  const sq = { id: 'sqx', name: payload, type: 'square', params: { size: 3 }, points: Q.geo.buildShape('square', { size: 3 }) };
  const fabrics = [{ id: 'fabx', name: payload, kind: 'color', color: '#336699' }];
  const pieces = [{ id: 'px', shapeId: 'sqx', x: 1.5, y: 1.5, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: 'fabx', fill: {} }];
  Q.store.importProjectFile(JSON.stringify({ app: 'quilt-designer', version: 3, name: payload,
    quilt: { gridSize: 1 }, shapes: [sq], fabrics, blocks: [],
    layout: { centre: { width: 24, height: 24, pieces, grids: [] }, borders: [] }, order: ['px'] }));
}"""


def open_fabric_edit(run, index):
    item = fabric_item(run, index)
    item.hover()
    item.locator(".edit").click()
    run.wait_until(FABRIC_DIALOG_OPEN, arg=True)


def guide_summary(run):
    run.click("#btn-cutting")
    run.wait_until("() => document.querySelector('#cutting-dialog').open && !!document.querySelector('#cutting-page .cg-fabric')")
    data = run.js("""() => {
      const page = document.querySelector('#cutting-page');
      const sec = page.querySelector('.cg-fabric');
      const needed = page.querySelector('.cg-table tr:nth-child(2) td:nth-child(3)');
      const detail = sec.querySelector('.cg-detail');
      const dir = sec.querySelector('.cg-dir');
      const built = Q.cuttingPage.build(Q.store.state);
      return {
        needed: needed ? needed.textContent.trim() : '',
        detail: detail ? detail.textContent.trim() : '',
        dir: dir ? dir.textContent.trim() : null,
        lengthUsed: built.fabrics[0].rows[0].lengthUsed,
      };
    }""")
    press(run, "Escape")
    run.wait_until(GUIDE_CLOSED)
    run.close_sheet()
    return data


def fabric_print_width(run):
    """An imported ⅛″ tile can be kept, even though a new repeat starts at ¼″."""
    run.js(FABRIC_PROJECT, 0.125)
    run.wait_until(FABRIC_OPENED)
    run.close_sheet()

    def save():
        run.page.click("#fabric-save")
        run.wait_until(FABRIC_DIALOG_OPEN, arg=False)

    def print_state():
        return run.js("""() => {
          const f = Q.store.fabricById('print'), p = Q.store.state.pieces.find(p => p.id === 'f1');
          const exported = JSON.parse(Q.store.exportProjectFile()).fabrics.find(f => f.id === 'print');
          return [f.name, f.boughtAs, f.widthIn, Q.geo.fabricTile(p, f).w, exported.widthIn];
        }""")

    def preview_width():
        return run.js("() => parseFloat(document.querySelector('#fabric-preview').style.backgroundSize) * 12 / 100")

    open_fabric_edit(run, WHITE)
    save()
    run.check("fabric: untouched Save keeps the solid's original hex spelling",
              not run.js(CAN_UNDO) and run.js("() => Q.store.fabricById('white').color") == "#FFFFFF")
    run.check("fabric: untouched Save keeps line breaks hidden by a single-line text box",
              run.js("() => Q.store.fabricById('white').name") == "Wh\nite")
    open_fabric_edit(run, PRINT)
    preview = preview_width()
    save()
    run.check("fabric: untouched Save and the 12-inch preview keep a fine print",
              abs(preview - 0.125) < 1e-5 and not run.js(CAN_UNDO) and print_state() == ["Print", None] + [0.125] * 3)

    open_fabric_edit(run, PRINT)
    run.page.fill("#fabric-name", "Fine Stripe")
    save()
    renamed = ["Fine Stripe", None] + [0.125] * 3
    run.check("fabric: a rename preserves print scale in the canvas and file", print_state() == renamed)
    open_fabric_edit(run, PRINT)
    run.page.select_option("#fabric-bought-as", "fatQuarter")
    save()
    stocked = ["Fine Stripe", "fatQuarter"] + [0.125] * 3
    run.check("fabric: stock, Undo and Redo keep the exact imported repeat",
              print_state() == stocked and run.js("() => Q.store.undo().applied") and print_state() == renamed
              and run.js("() => Q.store.redo().applied") and print_state() == stocked)
    saved = run.save_and_reopen()
    run.check("fabric: IndexedDB restores the imported repeat", saved["ok"] and print_state() == stocked)

    run.click("[data-side-tab=fabrics]")
    open_fabric_edit(run, PRINT)
    run.page.fill("#fabric-name", "New scale")
    for text in ("", "0", "0.2"):
        run.page.fill("#fabric-width", text)
        run.page.click("#fabric-save")
        refused = run.js("""() => {
          const width = document.querySelector('#fabric-width');
          return document.querySelector('#fabric-dialog').open && document.activeElement === width && !!width.validationMessage;
        }""")
        run.check(f"fabric: invalid print width {text!r} keeps the draft open without committing any fields",
                  refused and print_state() == stocked and not run.js(CAN_UNDO))
    run.page.fill("#fabric-width", "0.5")
    preview = preview_width()
    save()
    run.check("fabric: correcting the width updates preview, tile and file together",
              abs(preview - 0.5) < 1e-5 and print_state() == ["New scale", "fatQuarter"] + [0.5] * 3)
    run.close_sheet()


def fabric_directional(run):
    """Toggling #fabric-directional persists across export/import, updates cutting guide yardage, and untouched save creates no undo."""
    run.js(DIRECTIONAL_PROJECT)
    run.wait_until("() => Q.store.state.pieces.length === 33 && !Q.store.canUndo()")
    run.close_sheet()

    # Untouched save records zero undo step
    open_fabric_edit(run, 0)
    run.page.click("#fabric-save")
    run.wait_until(FABRIC_DIALOG_OPEN, arg=False)
    run.check("fabric directional: saving an untouched fabric records no undo step",
              not run.js(CAN_UNDO), canUndo=run.js(CAN_UNDO))

    before = guide_summary(run)
    # Toggle directional ON
    open_fabric_edit(run, 0)
    has_box = run.js("() => !!document.querySelector('#fabric-directional')")
    run.check("fabric directional: #fabric-directional checkbox exists in #fabric-dialog", has_box)
    if not has_box:
        press(run, "Escape")
        run.wait_until(FABRIC_DIALOG_OPEN, arg=False)
        run.close_sheet()
        return
    run.page.check("#fabric-directional")
    run.page.click("#fabric-save")
    run.wait_until(FABRIC_DIALOG_OPEN, arg=False)

    badge = run.js("() => { const el = document.querySelector('#fabric-library .fabric-item .fabric-dir'); return el ? el.textContent.trim() : null; }")
    exported = run.js("() => Q.store.exportProjectFile()")
    run.js("(text) => Q.store.importProjectFile(text)", exported)
    run.wait_until("() => Q.store.state.pieces.length === 33 && !Q.store.canUndo()")
    persisted = run.js("() => Q.store.state.fabrics[0].directional === true")
    after = guide_summary(run)
    run.check("fabric directional: persists across export/import, shows badge, and locks cutting guide strips upright",
              persisted and badge == "directional"
              and before["needed"] == "⅝ yd" and "3 strips" in before["detail"] and before["lengthUsed"] == 19.5 and before["dir"] is None
              and after["needed"] == "¾ yd" and "6 strips" in after["detail"] and "3½″" in after["detail"]
              and after["lengthUsed"] == 21 and after["dir"] == "Directional",
              persisted=persisted, badge=badge, before=before, after=after)

    # Toggle directional OFF removes property cleanly
    open_fabric_edit(run, 0)
    run.page.uncheck("#fabric-directional")
    run.page.click("#fabric-save")
    run.wait_until(FABRIC_DIALOG_OPEN, arg=False)
    cleared = run.js("() => !('directional' in Q.store.state.fabrics[0])")
    run.check("fabric directional: unchecking removes directional property cleanly", cleared)
    run.close_sheet()


def fabric_xss_smoke(run):
    """Naming a shape, fabric and quilt with an HTML payload renders literal text everywhere without executing JS."""
    try:
        run.js("() => { delete window.__xss; }")
        run.js(XSS_PROJECT, XSS_PAYLOAD)
        run.wait_until("() => Q.store.state.pieces.length === 1")
        run.js("() => Q.editor.setSelection(['px'])")
        run.reach("#inspector .current-fabric")
        insp_text = run.js("() => [document.querySelector('#inspector h3').textContent, document.querySelector('#inspector .current-fabric strong').textContent]")
        run.close_sheet()
        run.reach("#fabric-library")
        fab_text = run.js("() => document.querySelector('#fabric-library .fabric-item span').textContent")
        run.close_sheet()
        run.click("[data-side-tab=shapes]")
        shape_text = run.js("() => document.querySelector('#shape-library .shape-item strong').textContent")
        # Open delete confirmDialog and verify payload stays text
        run.library_button(0, "delete").click()
        run.wait_until("() => !!document.querySelector('dialog.modal-sm[open] .confirm-text')")
        confirm_text = run.js("() => document.querySelector('dialog.modal-sm[open] .confirm-text').textContent")
        press(run, "Escape")
        run.wait_until("() => !document.querySelector('dialog.modal-sm[open]')")
        run.close_sheet()
        # Open cutting guide and check no injected img[src="x"]
        run.click("#btn-cutting")
        run.wait_until("() => document.querySelector('#cutting-dialog').open && !!document.querySelector('#cutting-page .cg-fabric')")
        guide_xss = run.js("""() => ({
          injected: document.querySelectorAll('#cutting-dialog img[src="x"]').length,
          name: document.querySelector('#cutting-page .cg-fabric .cg-name').textContent,
          xss: typeof window.__xss,
        })""")
        press(run, "Escape")
        run.wait_until(GUIDE_CLOSED)
        run.check("fabric xss: HTML payload in shape, fabric and quilt names renders as literal text with no execution",
                  insp_text == [XSS_PAYLOAD, XSS_PAYLOAD] and fab_text == XSS_PAYLOAD and shape_text == XSS_PAYLOAD
                  and XSS_PAYLOAD in confirm_text and guide_xss["injected"] == 0
                  and guide_xss["name"] == XSS_PAYLOAD and guide_xss["xss"] == "undefined",
                  insp_text=insp_text, fab_text=fab_text, shape_text=shape_text, confirm_text=confirm_text, guide_xss=guide_xss)
    finally:
        run.js("""() => {
          delete window.__xss;
          for (const d of document.querySelectorAll('dialog[open]')) d.close();
        }""")
        run.close_sheet()


def fabric_phone(run):
    """On a phone the fabric library is a bottom sheet opened from the tab bar; tapping a fabric is the same click."""
    run.page.set_viewport_size(PHONE)
    run.wait_until(LAID_OUT_AT, arg=[PHONE["width"], True])
    start, looks = start_fabric(run, ["f2", "f3"])
    run.close_sheet()  # a sheet an earlier step opened at phone width
    run.page.click(".mobile-nav [data-sheet=fabrics]")
    run.wait_until(SHEET_SETTLED, arg="fabrics")
    sheet = run.js("() => [document.body.dataset.sheet, getComputedStyle(document.querySelector('.mobile-nav')).display]")
    run.check("phone: the tab bar opens the fabrics sheet", sheet[0] == "fabrics" and sheet[1] != "none", sheet=sheet)
    click_fabric(run, RED)
    check_looks(run, "phone: tapping a fabric in the fabrics sheet gives the selected pieces that fabric", start, looks,
                {"f2": ["red", {}], "f3": ["red", {}]})
    run.page.set_viewport_size(run.viewport)
    run.wait_until(LAID_OUT_AT, arg=[run.viewport["width"], run.phone_layout])


def run(run):
    run.open_app()
    run.click("[data-side-tab=fabrics]")
    fabric_click(run)
    fabric_panel(run)
    fabric_drop(run)
    fabric_added_to_selection(run)
    delayed_photos(run)
    fabric_no_change(run)
    fabric_locked(run)
    fabric_locked_undo(run)
    fabric_by_keyboard(run)
    fabric_clicked_shows_no_edit(run)
    fabric_print_width(run)
    fabric_directional(run)
    fabric_xss_smoke(run)
    fabric_phone(run)
