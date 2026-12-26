"""Section panel: the print sliders keep the keyboard (D9), every shortcut, Space-to-pan and Reset print placement still
work after a slider, Space on a slider in a modal dialog stays the dialog's, the import summary line is announced
(D12), a number or name typed in the side panel keeps the press or Tab that follows it (P1–P3), an emptied
Left, Top, Angle or Size box makes no edit, a Left or Size the quilt refuses says why and shows its old value, and a
selected piece's cut line says what it finishes, and the Quilt panel lists the quilt's Changes, also while the layout is
locked (design §9.3).

FABRIC_PROJECT (sections.fabric) with f0 selected: f0 is in the print, placed at zoom 2 and angle 30; f1 sits beside it.
"A mouse slide" presses the print scale slider in its middle, moves 20 px and lets go; "one arrow" is ArrowRight on the
focused print scale slider. A check called a guard pins what the app does today (Review Focus 1).
"""

from page_state import (CAN_PAN, CAN_UNDO, CLEAR_TOAST, FOCUSED_ID, NAME_IS, NOTHING_TO_UNDO, PIECE_COUNT_IS,
                        SET_LOCKED, SNAPSHOT)
from sections.canvas import (LOG_EVENTS, LOG_POINTER, MIDDLE, PRINT_REDRAWN, PRINT_WIDTH, SELECTION, VIEW,
                             after_seen, move_through, piece_middle, press_at, press_key, release)
from sections.fabric import RED, RESET, start_fabric
from sections.grids import SASH, lay_grid
from sections.shapes import TOO_FAR, open_import_with_picture

NAME = "panel"

ZOOM_SLIDER = "#inspector #s-zoom"
RESET_BUTTON = "#inspector #s-reset-fill"

# A piece as the quilt has it: its place across and its print placement.
PIECE = """(id) => { const p = Q.store.state.pieces.find((q) => q.id === id); return { x: p.x, fill: p.fill }; }"""
CHANGED_FROM = "(snap) => Q.store.snapshot() !== snap"
SLIDER_VALUE = "(selector) => +document.querySelector(selector).value"
NOTHING_SELECTED = "() => Q.editor.selection.size === 0"
F0_FILL_IS = """(want) => { const f = Q.store.state.pieces.find((p) => p.id === 'f0').fill || {};
  return Object.keys(want).every((k) => Math.abs(f[k] - want[k]) < 1e-9) && Object.keys(f).length === Object.keys(want).length; }"""
# Something other than the canvas (a bottom sheet) is on top of the piece's middle.
COVERED = """(id) => { const r = document.querySelector(`.piece[data-id="${id}"]`).getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return !(hit && hit.closest('#stage')); }"""
IMPORT_SUMMARY_ROLE = "() => document.querySelector('#import-summary').getAttribute('role')"

# From now on window.spacePrevented says whether the last Space keydown was default-prevented once every listener on
# window had run: this one is added after the app's, and listeners on one target and phase run in the order added.
LOG_SPACE_PREVENTED = """() => { if ('spacePrevented' in window) return;
  window.spacePrevented = null;
  addEventListener('keydown', (e) => { if (e.code === 'Space') spacePrevented = e.defaultPrevented; }); }"""
SPACE_PREVENTED = "() => window.spacePrevented"
IMPORT_CLOSED = "() => !document.querySelector('#import-dialog').open"
# The width a fresh render of the quilt as stored draws f0's print at.
FRESH_PRINT_WIDTH = """(id) => { Q.editor.drawPieces(Q.store.state.pieces);
  return document.querySelector(`#pf-${id}`).getAttribute('width'); }"""

F0_START_X = 1.5
F1_START_X = 4.5


def close(a, b):
    return a is not None and b is not None and abs(a - b) < 1e-9


def zoom_of(piece):
    return (piece["fill"] or {}).get("zoom", 1)


def start_panel(run):
    """FABRIC_PROJECT with f0 selected, the pointer and key logs on, and the panel in reach (its sheet, on a phone).
    Returns f0 (PIECE)."""
    start_fabric(run, ["f0"])
    run.js(LOG_POINTER)
    run.js(LOG_EVENTS)
    run.reach(ZOOM_SLIDER)
    return run.js(PIECE, "f0")


# The actions below only act; each check waits for the change it reads before reading it.

def key_changing_quilt(run, keys):
    """Presses `keys` and waits until the quilt has changed: an arrow either moves a slider or nudges the piece."""
    before = run.js(SNAPSHOT)
    press_key(run, keys)
    run.wait_until(CHANGED_FROM, arg=before)


def one_arrow(run):
    run.page.focus(ZOOM_SLIDER)
    key_changing_quilt(run, "ArrowRight")


def mouse_slide(run):
    """Presses the print scale slider in its middle, moves 20 px right and lets go; the slide applies on release.
    Raises unless it changed f0's print scale, so a check after it cannot pass on a slide that never happened."""
    run.page.locator(ZOOM_SLIDER).scroll_into_view_if_needed()
    origin = run.js(MIDDLE, ZOOM_SLIDER)
    before = run.js(SNAPSHOT)
    press_at(run, origin)
    move_through(run, origin, [(20, 0)])
    release(run)
    run.wait_until(CHANGED_FROM, arg=before)
    if close(zoom_of(run.js(PIECE, "f0")), 2):
        raise AssertionError("mouse_slide: f0's print scale is still 2, so the slide never applied")


def click_slowly(run, selector):
    """Presses the middle of `selector`, holds the button 120 ms, as a quilter's click does, and lets go."""
    run.page.locator(selector).scroll_into_view_if_needed()
    point = run.js(MIDDLE, selector)
    run.page.mouse.move(*point)
    run.page.mouse.down()
    run.page.wait_for_timeout(120)
    run.page.mouse.up()


AFTER_A_SLIDER = (("after a mouse slide", mouse_slide), ("after one arrow", one_arrow))


# ------------------------------------------------------------ D9: the slider keeps the keyboard

def panel_two_arrows(run):
    start_panel(run)
    run.page.focus(ZOOM_SLIDER)
    key_changing_quilt(run, "ArrowRight")
    key_changing_quilt(run, "ArrowRight")
    f0, focused = run.js(PIECE, "f0"), run.js(FOCUSED_ID)
    run.check("panel: two arrow presses on the print-scale slider change it twice and keep focus",
              focused == "s-zoom" and close(zoom_of(f0), 2.1) and close(f0["x"], F0_START_X),
              focused=focused, zoom=zoom_of(f0), x=f0["x"])


def panel_arrow_tab_arrow(run):
    start_panel(run)
    run.page.focus(ZOOM_SLIDER)
    key_changing_quilt(run, "ArrowRight")
    press_key(run, "Tab")
    key_changing_quilt(run, "ArrowRight")
    f0, focused = run.js(PIECE, "f0"), run.js(FOCUSED_ID)
    rotation = (f0["fill"] or {}).get("rotation")
    run.check("panel: arrow, Tab to the print-angle slider, arrow",
              focused == "s-frot" and close(zoom_of(f0), 2.05) and close(rotation, 31) and close(f0["x"], F0_START_X),
              focused=focused, zoom=zoom_of(f0), rotation=rotation, x=f0["x"])


def panel_slide_then_arrow(run):
    start_panel(run)
    mouse_slide(run)
    slid = zoom_of(run.js(PIECE, "f0"))
    key_changing_quilt(run, "ArrowRight")
    f0, focused = run.js(PIECE, "f0"), run.js(FOCUSED_ID)
    run.check("panel: a mouse slide on the print-scale slider, then an arrow, changes the slider",
              not close(zoom_of(f0), slid) and close(f0["x"], F0_START_X),
              zoom_after_slide=slid, zoom_after_arrow=zoom_of(f0), x=f0["x"], focused=focused)


# ------------------------------------------------------------ guards: everything else still reaches the app

def panel_reset_after_arrow(run):
    start_panel(run)
    one_arrow(run)
    click_slowly(run, RESET_BUTTON)
    run.wait_until(F0_FILL_IS, arg=RESET)
    fill = run.js(PIECE, "f0")["fill"]
    run.check("panel: a slider arrow, then a click on Reset print placement, resets it",
              fill is not None and set(fill) == set(RESET) and all(close(fill[k], v) for k, v in RESET.items()), fill=fill)


def panel_undo_after_slider(run):
    seen = {}
    for when, act in AFTER_A_SLIDER:
        start_panel(run)
        act(run)
        focused = run.js(FOCUSED_ID)
        press_key(run, "Control+z")
        run.wait_until(NOTHING_TO_UNDO)
        seen[when] = {"focused": focused, "zoom": zoom_of(run.js(PIECE, "f0")),
                      "slider": run.js(SLIDER_VALUE, ZOOM_SLIDER), "canUndo": not run.js(NOTHING_TO_UNDO)}
    run.check("panel: Ctrl+Z after a print slider undoes it, and the slider shows the old value",
              all(s["focused"] == "s-zoom" and close(s["zoom"], 2) and close(s["slider"], 2) and not s["canUndo"]
                  for s in seen.values()), **seen)


def panel_delete_after_slider(run):
    seen = {}
    for when, act in AFTER_A_SLIDER:
        start_panel(run)
        act(run)
        focused = run.js(FOCUSED_ID)
        press_key(run, "Delete")
        run.wait_until(PIECE_COUNT_IS, arg=3)
        seen[when] = {"focused": focused, "pieces": run.js("() => Q.store.state.pieces.length")}
    run.check("panel: Delete after a print slider deletes the selected piece",
              all(s["focused"] == "s-zoom" and s["pieces"] == 3 for s in seen.values()), **seen)


def panel_escape_after_slider(run):
    seen = {}
    for when, act in AFTER_A_SLIDER:
        start_panel(run)
        act(run)
        focused = run.js(FOCUSED_ID)
        press_key(run, "Escape")
        run.wait_until(NOTHING_SELECTED)
        seen[when] = {"focused": focused, "selection": run.js(SELECTION)}
    run.check("panel: Escape after a print slider clears the selection",
              all(s["focused"] == "s-zoom" and s["selection"] == [] for s in seen.values()), **seen)


def space_drag_on_f1(run):
    """Space down with the slider still focused, then a drag on f1 and Space up. Where the sheet covers f1 (a phone) it
    is closed after Space goes down: a closed sheet is hidden, and a hidden slider cannot hold the focus.
    Returns the focus as Space went down, whether the sheet was closed, and the view before and after the drag."""
    focused = run.js(FOCUSED_ID)
    after_seen(run, "keydown", lambda: run.page.keyboard.down("Space"))
    try:
        sheet_closed = run.js(COVERED, "f1")
        if sheet_closed:
            run.close_sheet()
        before = run.js(VIEW)
        origin = piece_middle(run, "f1")
        press_at(run, origin)
        move_through(run, origin, [(20, 10), (40, 20), (60, 30)])
        release(run)
    finally:
        run.page.keyboard.up("Space")
    return {"focused": focused, "sheet_closed": sheet_closed, "view_before": before, "view_after": run.js(VIEW)}


def panel_space_after_slider(run):
    seen = {}
    for when, act in AFTER_A_SLIDER:
        start_panel(run)
        act(run)
        seen[when] = {**space_drag_on_f1(run), "f1_x": run.js(PIECE, "f1")["x"]}
    run.check("panel: Space and a drag on a piece after a print slider pan and move nothing",
              all(s["focused"] == "s-zoom" and s["view_after"] != s["view_before"] and close(s["f1_x"], F1_START_X)
                  for s in seen.values()), **seen)


def panel_escape_mid_slide(run):
    """Guard. Escape while the print scale slider is held clears the selection, and the rebuilt panel takes the slider
    away mid-slide. Chrome then fires the slider's change, which applies the slide, so the canvas never keeps a print
    the quilt does not store. The check reads the canvas, not how it got there."""
    start_panel(run)
    stored = run.js(PRINT_WIDTH, "f0")
    run.page.locator(ZOOM_SLIDER).scroll_into_view_if_needed()
    origin = run.js(MIDDLE, ZOOM_SLIDER)
    press_at(run, origin)
    move_through(run, origin, [(20, 0)])
    run.wait_until(PRINT_REDRAWN, arg=["f0", stored])
    previewed = run.js(PRINT_WIDTH, "f0")
    press_key(run, "Escape")
    run.wait_until(NOTHING_SELECTED)
    release(run)
    selection, f0, drawn = run.js(SELECTION), run.js(PIECE, "f0"), run.js(PRINT_WIDTH, "f0")
    fresh = run.js(FRESH_PRINT_WIDTH, "f0")
    run.check("panel: Escape with a print slider held leaves the canvas showing the stored print",
              previewed != stored and selection == [] and drawn == fresh,
              width_stored_at_start=stored, width_mid_slide=previewed, width_after_release=drawn,
              width_fresh_render=fresh, selection=selection, zoom_stored_after=zoom_of(f0),
              canUndo=not run.js(NOTHING_TO_UNDO))


def panel_space_in_dialog(run):
    """A range input in a modal dialog (the import's Detail) is not a print slider: Space there is the dialog's."""
    run.js(LOG_EVENTS)
    run.js(LOG_SPACE_PREVENTED)
    open_import_with_picture(run)
    run.page.focus("#import-detail")
    focused = run.js(FOCUSED_ID)
    after_seen(run, "keydown", lambda: run.page.keyboard.down("Space"))
    can_pan, prevented = run.js(CAN_PAN), run.js(SPACE_PREVENTED)
    run.page.keyboard.up("Space")
    run.page.click("#import-dialog [data-close]")
    run.wait_until(IMPORT_CLOSED)
    run.check("panel: Space on a slider in an open dialog does not arm panning",
              focused == "import-detail" and not can_pan and prevented is False,
              focused=focused, can_pan=can_pan, default_prevented=prevented)


# ------------------------------------------------------------ P1–P3: a typed number or name keeps the next press or Tab
# A typed value applies on its box's change, which the browser sends while the focus is leaving the box. Each check
# types with the keyboard into a box it pressed, then presses (slowly) or tabs on. The quilt checks start from
# FABRIC_PROJECT with nothing selected: a 36 × 36 quilt, grid 1, snap every ½″, seams shown.

QUILT = """() => { const q = Q.store.state.quilt;
  return { width: q.width, height: q.height, gridSize: q.gridSize, snapStep: q.snapStep, seams: q.seams }; }"""
QUILT_HAS = "(want) => { const q = Q.store.state.quilt; return Object.keys(want).every((k) => q[k] === want[k]); }"
QUILT_NAME = "() => Q.store.state.name"
SNAP_STEP_IS_NOT = "(step) => Q.store.state.quilt.snapStep !== step"
F0_IS = """(want) => { const p = Q.store.state.pieces.find((q) => q.id === 'f0');
  return Object.keys(want).every((k) => p[k] === want[k]); }"""
PIECE_STATE = """(id) => { const p = Q.store.state.pieces.find((q) => q.id === id);
  return { x: p.x, rotation: p.rotation, fabricId: p.fabricId }; }"""
PIECE_TOTAL = "() => Q.store.state.pieces.length"
SCALES = "(ids) => ids.map((id) => Q.store.state.pieces.find((q) => q.id === id).scale)"
SET_SEAM_COLOUR = "(c) => { Q.store.state.quilt.seamColor = c; Q.store.commit('quilt'); }"
BOX_VALUE = "(selector) => document.querySelector(selector).value"
COLOUR_DIALOG_OPEN = "() => !!document.querySelector('dialog.colour-dialog[open]')"
COLOUR_DIALOG_SHUT = "() => !document.querySelector('dialog.colour-dialog[open]')"
BLUR = "() => document.activeElement && document.activeElement.blur()"
# A deferred rebuild of the panel runs on a timer after the event: one timer later it has had its chance to take the
# focus away, so a focus read after this one sees it.
TIMERS_RUN = "() => new Promise((done) => setTimeout(done, 50))"

BABY = '#inspector [data-size="36x52"]'
BABY_SIZE = {"width": 36, "height": 52}
FABRIC_RED = f"#fabric-library .fabric-item:nth-child({RED + 1}) .swatch"
F0_LEFT = 10  # typed into Left: f0 is a 3″ square, so its middle moves to 11.5


def start_quilt(run, reach):
    """FABRIC_PROJECT with nothing selected (the quilt panel), the key log on, and `reach` in reach. Returns QUILT."""
    start_fabric(run, [])
    run.js(LOG_EVENTS)
    run.reach(reach)
    return run.js(QUILT)


def type_into(run, selector, text, tap=False):
    """Presses the box (a tap when `tap`), selects what it holds and types `text`, as a quilter does. Leaves it focused."""
    (run.page.tap if tap else run.page.click)(selector)
    run.page.keyboard.press("Control+a")
    run.page.keyboard.type(text)


def tab_on(run):
    press_key(run, "Tab")
    run.js(TIMERS_RUN)
    return run.js(FOCUSED_ID)


def panel_tab_number_to_number(run):
    start_quilt(run, "#q-w")
    type_into(run, "#q-w", "40")
    first = tab_on(run)
    run.wait_until(QUILT_HAS, arg={"width": 40})
    run.page.keyboard.type("60")
    second = tab_on(run)
    run.wait_until(QUILT_HAS, arg={"height": 60})
    quilt = run.js(QUILT)
    run.check("panel: Tab from one number box to the next keeps focus",
              first == "q-h" and quilt["width"] == 40 and quilt["height"] == 60,
              focused_after_first_tab=first, focused_after_second_tab=second, quilt=quilt)


def repeat_keyboard_edits(run):
    start_quilt(run, "#q-snap")
    run.page.focus("#q-snap")
    for key in ["Home", "ArrowDown", "ArrowDown"]:
        run.page.keyboard.press(key)
    run.check("panel: successive snap changes keep the list focused",
              run.js(FOCUSED_ID) == "q-snap" and run.js(QUILT)["snapStep"] == 0.25)
    start_panel(run)
    turn = "() => Q.store.state.pieces.find(p => p.id === 'f0').rotation"
    before = run.js(turn)
    run.page.focus("#s-cw90")
    for _ in range(2):
        run.page.keyboard.press("Enter")
    run.check("panel: pressing Enter twice on Rotate turns the same piece twice",
              run.js(FOCUSED_ID) == "s-cw90" and run.js(turn) == (before + 180) % 360)


def panel_tab_number_to_list(run):
    start = start_quilt(run, "#q-grid")
    type_into(run, "#q-grid", "2")
    focused = tab_on(run)
    press_key(run, "ArrowDown")
    run.wait_until(SNAP_STEP_IS_NOT, arg=start["snapStep"])
    quilt = run.js(QUILT)
    run.check("panel: Tab from a number box to the list keeps focus",
              focused == "q-snap" and quilt["gridSize"] == 2 and quilt["snapStep"] != start["snapStep"],
              focused_after_tab=focused, snap_step_before=start["snapStep"], quilt=quilt)


def panel_preset_after_number(run):
    start_quilt(run, "#q-w")
    type_into(run, "#q-w", "40")
    click_slowly(run, BABY)
    run.wait_until(QUILT_HAS, arg=BABY_SIZE)
    quilt = run.js(QUILT)
    run.check("panel: a press on a preset right after typing lands",
              quilt["width"] == 36 and quilt["height"] == 52, quilt=quilt)


def panel_checkbox_after_number(run):
    start = start_quilt(run, "#q-w")
    type_into(run, "#q-w", "40")
    click_slowly(run, "#q-seams")
    run.wait_until(QUILT_HAS, arg={"width": 40, "seams": not start["seams"]})
    pressed = run.js(QUILT)
    press_key(run, "Control+z")
    run.wait_until(QUILT_HAS, arg={"seams": start["seams"]})
    undone = run.js(QUILT)
    run.check("panel: a press on a checkbox right after typing lands, and the shortcuts still work",
              pressed["width"] == 40 and pressed["seams"] != start["seams"]
              and undone["width"] == 40 and undone["seams"] == start["seams"],
              seams_before=start["seams"], after_press=pressed, after_ctrl_z=undone)


def panel_duplicate_after_place(run):
    start_fabric(run, ["f0"])
    run.js(LOG_EVENTS)
    run.reach("#s-x")
    type_into(run, "#s-x", str(F0_LEFT))
    click_slowly(run, "#s-dup")
    run.wait_until(PIECE_COUNT_IS, arg=5)
    f0, pieces = run.js(PIECE_STATE, "f0"), run.js(PIECE_TOTAL)
    run.check("panel: a press on Duplicate right after typing a place lands",
              close(f0["x"], F0_LEFT + 1.5) and pieces == 5, f0=f0, pieces=pieces)


def panel_list_after_number(run):
    start = start_quilt(run, "#q-grid")
    type_into(run, "#q-grid", "2")
    click_slowly(run, "#q-snap")
    run.js(TIMERS_RUN)
    focused = run.js(FOCUSED_ID)
    # The open list's popup takes these keys, so the page sees no keydown to wait for.
    run.page.keyboard.press("ArrowDown")
    run.page.keyboard.press("Enter")
    run.wait_until(SNAP_STEP_IS_NOT, arg=start["snapStep"])
    quilt = run.js(QUILT)
    run.check("panel: the list opens after typing and the keyboard picks from it",
              quilt["gridSize"] == 2 and quilt["snapStep"] != start["snapStep"],
              focused_after_press=focused, snap_step_before=start["snapStep"], quilt=quilt)


def panel_colour_after_number(run):
    start_quilt(run, "#q-w")
    type_into(run, "#q-w", "40")
    click_slowly(run, "#q-bg")
    opened = run.wait_until(COLOUR_DIALOG_OPEN)
    quilt = run.js(QUILT)
    if opened:
        press_key(run, "Escape")
        run.wait_until(COLOUR_DIALOG_SHUT)
    run.check("panel: a press on a colour button right after typing opens the picker",
              opened and quilt["width"] == 40, dialog_opened=opened, quilt=quilt)


def panel_fabric_after_angle(run):
    start_fabric(run, ["f0"])
    run.js(LOG_EVENTS)
    run.click('[data-side-tab="fabrics"]')
    run.reach("#s-angle")
    type_into(run, "#s-angle", "30")
    run.reach(FABRIC_RED)
    click_slowly(run, FABRIC_RED)
    run.wait_until(F0_IS, arg={"fabricId": "red", "rotation": 30})
    f0 = run.js(PIECE_STATE, "f0")
    run.check("panel: a press on a fabric right after typing lands",
              f0["fabricId"] == "red" and f0["rotation"] == 30, f0=f0)


def panel_preset_after_name(run):
    start_quilt(run, BABY)
    type_into(run, "#project-name", "Sampler")
    click_slowly(run, BABY)
    run.wait_until(QUILT_HAS, arg=BABY_SIZE)
    run.wait_until(NAME_IS, arg="Sampler")
    quilt, name = run.js(QUILT), run.js(QUILT_NAME)
    run.check("panel: a press on a preset right after typing the quilt's name lands",
              name == "Sampler" and quilt["width"] == 36 and quilt["height"] == 52, quilt_name=name, quilt=quilt)


def panel_tap_preset_after_number(run):
    """In a touch context: a tap sends its mouse events after its pointerup."""
    run.open_app(run.new_context(has_touch=True))
    start_quilt(run, "#q-w")
    type_into(run, "#q-w", "40", tap=True)
    run.page.tap(BABY)
    run.wait_until(QUILT_HAS, arg=BABY_SIZE)
    quilt = run.js(QUILT)
    run.check("panel: a tap on a preset right after typing lands",
              quilt["width"] == 36 and quilt["height"] == 52, quilt=quilt)


def panel_half_typed_number_kept(run):
    """Guard. A rebuild from elsewhere while a number box has focus leaves the box as the quilter is typing it."""
    start_quilt(run, "#q-w")
    type_into(run, "#q-w", "4")
    run.js(SET_SEAM_COLOUR, "#123456")
    run.js(TIMERS_RUN)
    value, focused = run.js(BOX_VALUE, "#q-w"), run.js(FOCUSED_ID)
    run.js(BLUR)  # applies the 4 now, before the next check opens its own quilt
    run.check("panel: a half-typed number survives a change from elsewhere",
              value == "4" and focused == "q-w", value=value, focused=focused)


def panel_enter_then_tab(run):
    """Guard. Enter applies the number with the box still focused; Tab then moves on."""
    start_quilt(run, "#q-w")
    type_into(run, "#q-w", "42")
    press_key(run, "Enter")
    run.wait_until(QUILT_HAS, arg={"width": 42})
    focused = tab_on(run)
    quilt = run.js(QUILT)
    run.check("panel: Enter then Tab still moves on", focused == "q-h" and quilt["width"] == 42,
              focused=focused, quilt=quilt)


# ------------------------------------------------------------ an emptied box makes no edit
# An emptied Left, Top or Angle box has no number to apply: it must not read as 0, which would move or turn the piece.

# f0 as the quilt has it, in the places the boxes show.
F0_AT = """() => { const p = Q.store.state.pieces.find((q) => q.id === 'f0'); return { x: p.x, y: p.y, rotation: p.rotation, scale: p.scale }; }"""
TURN_AND_PLACE_F0 = "() => { Q.editor.setRotation(30); Q.editor.setPosition(3, 4); }"
BOXES_SHOW = "(want) => Object.entries(want).every(([selector, value]) => document.querySelector(selector).value === value)"
# f1 at 150% beside f0 at 100%, both selected: the Size box shows "mixed".
SIZE_MIXED = """() => { Q.editor.setSelection(['f1']); Q.editor.setScale(1.5); Q.editor.setSelection(['f0', 'f1']); }"""
# A change event on a box whose value is empty, as the browser sends it when an emptied box is committed.
COMMIT_BOX = "(selector) => document.querySelector(selector).dispatchEvent(new Event('change', { bubbles: true }))"

F0_BOXES = {"#s-x": "3", "#s-y": "4", "#s-angle": "30", "#s-scale": "100"}


def turned_and_placed_f0(run):
    """FABRIC_PROJECT with f0 selected, turned to 30° and placed at Left 3, Top 4, its boxes showing that. Returns the snapshot."""
    start_fabric(run, ["f0"])
    run.js(LOG_EVENTS)
    run.js(TURN_AND_PLACE_F0)
    run.reach("#s-x")
    run.wait_until(BOXES_SHOW, arg=F0_BOXES)
    return run.js(SNAPSHOT)


def panel_emptied_box_makes_no_edit(run, label, selector):
    snapshot = turned_and_placed_f0(run)
    f0_before = run.js(F0_AT)
    run.page.click(selector)
    run.page.keyboard.press("Control+a")
    run.page.keyboard.press("Backspace")
    tab_on(run)
    f0, shown, changed = run.js(F0_AT), run.js(BOX_VALUE, selector), run.js(CHANGED_FROM, snapshot)
    run.check(f"panel: an emptied {label} box makes no edit and shows its old value",
              not changed and f0 == f0_before and shown == F0_BOXES[selector],
              quilt_changed=changed, f0_before=f0_before, f0_after=f0, box_shown=shown, box_before=F0_BOXES[selector])


def panel_emptied_size_box_mixed(run):
    """Guard. With two sizes selected the Size box is empty ("mixed"); committing it empty changes neither piece."""
    start_fabric(run, [])
    run.js(LOG_EVENTS)
    run.js(SIZE_MIXED)
    run.reach("#s-scale")
    run.wait_until(BOXES_SHOW, arg={"#s-scale": ""})
    snapshot = run.js(SNAPSHOT)
    scales_before = run.js(SCALES, ["f0", "f1"])
    run.page.focus("#s-scale")
    run.js(COMMIT_BOX, "#s-scale")
    run.js(TIMERS_RUN)
    scales, shown, changed = run.js(SCALES, ["f0", "f1"]), run.js(BOX_VALUE, "#s-scale"), run.js(CHANGED_FROM, snapshot)
    run.check("panel: an empty Size box committed over mixed sizes changes neither piece",
              not changed and scales == scales_before == [1, 1.5] and shown == "",
              quilt_changed=changed, scales_before=scales_before, scales_after=scales, box_shown=shown)


# ------------------------------------------------------------ a refused number says why

SIZE_RANGE = "Size: 5% to 100,000%"


def panel_refused_number_says_why(run, label, selector, typed, message):
    """f0 at Left 3 and Size 100; `typed` in the box and committed with Tab is refused: the quilt, the undo steps and
    the piece stay as they were, the toast says why and the box shows the old value."""
    snapshot = turned_and_placed_f0(run)
    run.reach(selector)
    f0_before, could_undo = run.js(F0_AT), run.js(CAN_UNDO)
    run.js(CLEAR_TOAST)
    type_into(run, selector, typed)
    tab_on(run)
    f0, shown, toast = run.js(F0_AT), run.js(BOX_VALUE, selector), run.toast()
    changed, can_undo = run.js(CHANGED_FROM, snapshot), run.js(CAN_UNDO)
    run.check(f"panel: {typed} typed in {label} is refused with a message and the box shows its old value",
              not changed and f0 == f0_before and shown == F0_BOXES[selector] and toast == message and can_undo == could_undo,
              quilt_changed=changed, f0_before=f0_before, f0_after=f0, box_shown=shown, box_before=F0_BOXES[selector],
              toast=toast, can_undo_before=could_undo, can_undo_after=can_undo)


def panel_zero_size_makes_no_edit(run):
    """Guard. A Size of 0 is no size: it makes no edit and shows no message, and the box shows its old value."""
    snapshot = turned_and_placed_f0(run)
    run.reach("#s-scale")
    f0_before = run.js(F0_AT)
    run.js(CLEAR_TOAST)
    type_into(run, "#s-scale", "0")
    tab_on(run)
    f0, shown, toast, changed = run.js(F0_AT), run.js(BOX_VALUE, "#s-scale"), run.toast(), run.js(CHANGED_FROM, snapshot)
    run.check("panel: 0 typed in Size makes no edit, shows no message and the box shows its old value",
              not changed and f0 == f0_before and shown == F0_BOXES["#s-scale"] and toast == "",
              quilt_changed=changed, f0_before=f0_before, f0_after=f0, box_shown=shown, box_before=F0_BOXES["#s-scale"],
              toast=toast)


UNDO_ONCE = "() => { Q.store.undo(); return Q.store.snapshot(); }"


def panel_huge_angle(run):
    snapshot = turned_and_placed_f0(run)
    run.reach("#s-angle")
    run.js(CLEAR_TOAST)
    type_into(run, "#s-angle", "1e308")
    tab_on(run)
    f0, toast = run.js(F0_AT), run.toast()
    undone = run.js(UNDO_ONCE)
    run.check("panel: 1e308 typed in Angle turns the piece to 296",
              f0["rotation"] == 296 and toast == "" and undone == snapshot,
              f0_after=f0, toast=toast, one_undo_back_to_start=undone == snapshot)


# ------------------------------------------------------------ a typed number that changes nothing shows the piece's value

SELECTION_LEFT = "() => Q.editor.selectionBounds().minX"


def plain_f0(run):
    """FABRIC_PROJECT with f0 selected and not turned, its Left and Top boxes showing 0. Returns the snapshot."""
    start_fabric(run, ["f0"])
    run.reach("#s-x")
    run.wait_until(BOXES_SHOW, arg={"#s-x": "0", "#s-y": "0"})
    return run.js(SNAPSHOT)


def typed_and_tabbed(run, selector, typed):
    """`typed` in the box and committed with Tab, the toast cleared first. Returns what the box shows and the toast."""
    run.reach(selector)
    run.js(CLEAR_TOAST)
    type_into(run, selector, typed)
    tab_on(run)
    return run.js(BOX_VALUE, selector), run.toast()


def panel_angle_that_changes_nothing(run, typed):
    snapshot = turned_and_placed_f0(run)
    shown, toast = typed_and_tabbed(run, "#s-angle", typed)
    changed = run.js(CHANGED_FROM, snapshot)
    name = (f"panel: {typed} typed in Angle on a piece at 30° changes nothing and the box shows 30" if typed == "390"
            else f"panel: {typed} typed in Angle on a piece at 30° shows 30")
    run.check(name, not changed and toast == "" and shown == "30", quilt_changed=changed, toast=toast, box_shown=shown)


def panel_angle_brought_into_range(run):
    turned_and_placed_f0(run)
    shown, _ = typed_and_tabbed(run, "#s-angle", "405")
    f0 = run.js(F0_AT)
    run.check("panel: 405 typed in Angle turns the piece to 45° and the box shows 45",
              f0["rotation"] == 45 and shown == "45", f0_after=f0, box_shown=shown)


def panel_place_too_close_to_move(run):
    snapshot = plain_f0(run)
    seen = {}
    for label, selector in (("left", "#s-x"), ("top", "#s-y")):
        shown, toast = typed_and_tabbed(run, selector, "0.00004")
        seen[label] = {"quilt_changed": run.js(CHANGED_FROM, snapshot), "box_shown": shown, "toast": toast}
    run.check("panel: a Left and a Top too close to the piece's own to move it change nothing and show its value",
              all(not s["quilt_changed"] and s["box_shown"] == "0" for s in seen.values()), **seen)


def panel_huge_angle_shown(run):
    turned_and_placed_f0(run)
    shown, _ = typed_and_tabbed(run, "#s-angle", "1e308")
    f0 = run.js(F0_AT)
    run.check("panel: 1e308 typed in Angle shows 296", shown == "296", f0_after=f0, box_shown=shown)


def panel_eighth_in_left(run):
    """Guard. An eighth the piece takes stays in the box as typed."""
    plain_f0(run)
    shown, _ = typed_and_tabbed(run, "#s-x", "3.125")
    left = run.js(SELECTION_LEFT)
    run.check("panel: an eighth typed in Left moves the piece there and stays as typed",
              left == 3.125 and shown == "3.125", left_edge=left, box_shown=shown)


def panel_eighth_in_left_turned(run):
    """Guard. On a piece at 30° the left edge after a move is 7.125 to the three places typed, not exactly."""
    turned_and_placed_f0(run)
    f0_before = run.js(F0_AT)
    shown, _ = typed_and_tabbed(run, "#s-x", "7.125")
    f0, left = run.js(F0_AT), run.js(SELECTION_LEFT)
    run.check("panel: an eighth typed in Left on a turned piece stays as typed",
              f0 != f0_before and shown == "7.125", f0_before=f0_before, f0_after=f0, left_edge=left, box_shown=shown)


# ------------------------------------------------------------ D12

def panel_import_announced(run):
    role = run.js(IMPORT_SUMMARY_ROLE)
    run.check("panel: the import line is announced", role == "status", role=role)


# ------------------------------------------------------------ the cut line says what a piece finishes

# Q.sampleQuilts.changeFrom refuses a quilt with pieces, so a new quilt first (the libraries stay); then the Patchwork
# squares sample, laid as the picker lays it, and one of its pieces selected.
LAY_PATCHWORK_SQUARES = """() => {
  Q.store.newProject(true);
  const sample = Q.sampleQuiltFiles.files['patchwork-squares'];
  const result = Q.quiltEdits.applyChange(Q.sampleQuilts.changeFrom(Q.store.state, sample, Q.store.uid));
  if (result.applied) Q.editor.setSelection([Q.store.state.pieces[0].id]);
  return result.applied; }"""
CUT_LINE = "() => { const line = document.querySelector('#inspector .insp-cut'); return line && line.textContent; }"
PATCHWORK_CUT_LINE = "Cut 5″ square. It finishes 4½″ once the ¼″ seams are sewn."  # the sample's squares finish 4½″


def cut_line_names_the_finished_size(run):
    laid = run.js(LAY_PATCHWORK_SQUARES)
    run.wait_until(CUT_LINE)
    line = run.js(CUT_LINE)
    run.check("panel: a selected square's cut line says what it finishes",
              laid and line == PATCHWORK_CUT_LINE, laid=laid, cut_line=line)


# ------------------------------------------------------------ the Quilt panel's Change list (design §9.3, task 2.3)

# The Quilt panel's Whole quilt section: its Change rows as [name, button label], and its other buttons' labels; null
# when the panel shows no such section.
WHOLE_QUILT = """() => { const s = document.querySelector('#inspector .whole-quilt-section'); if (!s) return null;
  return { changes: [...s.querySelectorAll('.change-row')].map((row) => [row.querySelector('.change-name').textContent,
      row.querySelector('button').textContent.trim()]),
    others: [...s.querySelectorAll('button')].filter((b) => !b.closest('.change-row')).map((b) => b.textContent.trim()) }; }"""
CHANGES_LISTED = "(n) => { const s = document.querySelector('#inspector .whole-quilt-section'); return !!s && s.querySelectorAll('.change-row').length === n; }"
LOCK_NOTE_IS = "(shown) => !!document.querySelector('#inspector .locked-note') === shown"
QUILT_HEADING = "() => { const h = document.querySelector('#inspector .insp-head h3'); return [h.textContent, h.getAttribute('tabindex')]; }"
BORDER_AND_SASHING = ["Add a border", "Piece a border", "Add sashing"]
LOOSE_TOOLS = [*BORDER_AND_SASHING, "Resize the quilt"]
GRID_TOOLS = ["Arrange blocks", *BORDER_AND_SASHING, "Add a feature block", "Find a finished size", "Resize the quilt"]
SASHED_CHANGES = [["Sashing", "Change sashing…"], ["Block 1: 9 linked blocks", "Change blocks…"]]


def quilt_panel_lists_the_changes(run):
    laid = lay_grid(run, {"across": 3, "down": 3}) == 81 and run.js(SASH, {})
    listed = run.wait_until(CHANGES_LISTED, arg=2)
    unlocked, heading = run.js(WHOLE_QUILT), run.js(QUILT_HEADING)
    run.js(SET_LOCKED, True)
    run.wait_until(LOCK_NOTE_IS, arg=True)
    locked = run.js(WHOLE_QUILT)
    run.js(SET_LOCKED, False)
    run.wait_until(LOCK_NOTE_IS, arg=False)
    run.check("panel: the linked grid lists placement, border, sashing, feature, size and resize tools. "
              "Locking leaves both Change actions available and the heading can take focus",
              laid and listed and unlocked == {"changes": SASHED_CHANGES, "others": GRID_TOOLS}
              and locked == {"changes": SASHED_CHANGES, "others": []} and heading == ["Quilt", "-1"],
              unlocked=unlocked, locked=locked, heading=heading)


def quilt_panel_of_loose_pieces_locked_has_no_whole_quilt_section(run):
    run.js("""() => { Q.store.newProject(false); Q.store.setLocked(true); }""")
    run.wait_until(LOCK_NOTE_IS, arg=True)
    locked = run.js(WHOLE_QUILT)
    run.js(SET_LOCKED, False)
    run.wait_until(LOCK_NOTE_IS, arg=False)
    unlocked = run.js(WHOLE_QUILT)
    run.check("panel: a blank quilt hides Whole quilt when locked and shows border, sashing and resize tools once unlocked",
              locked is None and unlocked == {"changes": [], "others": LOOSE_TOOLS}, locked=locked, unlocked=unlocked)


def run(run):
    run.open_app()
    panel_two_arrows(run)
    panel_arrow_tab_arrow(run)
    panel_slide_then_arrow(run)
    panel_reset_after_arrow(run)
    panel_undo_after_slider(run)
    panel_delete_after_slider(run)
    panel_escape_after_slider(run)
    panel_escape_mid_slide(run)
    panel_space_after_slider(run)
    panel_tab_number_to_number(run)
    panel_tab_number_to_list(run)
    repeat_keyboard_edits(run)
    panel_preset_after_number(run)
    panel_checkbox_after_number(run)
    panel_duplicate_after_place(run)
    panel_list_after_number(run)
    panel_colour_after_number(run)
    panel_fabric_after_angle(run)
    panel_preset_after_name(run)
    panel_half_typed_number_kept(run)
    panel_enter_then_tab(run)
    for label, selector in (("Left", "#s-x"), ("Top", "#s-y"), ("Angle", "#s-angle"), ("Size", "#s-scale")):
        panel_emptied_box_makes_no_edit(run, label, selector)
    panel_emptied_size_box_mixed(run)
    panel_refused_number_says_why(run, "Left", "#s-x", "3e38", TOO_FAR)
    panel_refused_number_says_why(run, "Size", "#s-scale", "0.001", SIZE_RANGE)
    panel_zero_size_makes_no_edit(run)
    panel_huge_angle(run)
    panel_angle_that_changes_nothing(run, "390")
    panel_angle_brought_into_range(run)
    panel_place_too_close_to_move(run)
    panel_angle_that_changes_nothing(run, "30.0000001")
    panel_huge_angle_shown(run)
    panel_eighth_in_left(run)
    panel_eighth_in_left_turned(run)
    panel_space_in_dialog(run)
    panel_import_announced(run)
    cut_line_names_the_finished_size(run)
    quilt_panel_lists_the_changes(run)
    quilt_panel_of_loose_pieces_locked_has_no_whole_quilt_section(run)
    panel_tap_preset_after_number(run)  # last: it moves the run to a touch context
