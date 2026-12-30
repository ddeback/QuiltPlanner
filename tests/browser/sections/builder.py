"""Section builder: Shape builder keyboard/drawing-board behaviour, size limits, and touch-cancel safety."""

from datetime import datetime, timedelta, timezone

from page_state import CLEAR_TOAST, SHAPE_DIALOG_CLOSED, SHAPE_DIALOG_OPEN, SNAPSHOT
from canvas_driver import LOG_EVENTS, LOG_POINTER, MIDDLE, open_touch_app
from sections.shapes import LIBRARY_HOLDS

NAME = "builder"
PHONE = False


# ============================================================ builder_safety

# The builder's drawing board is a square of the board's size, centred in #draw-svg; BOARD_POINT is the point at
# (fx, fy) of it, in whole client pixels.
BOARD_POINT = """([fx, fy]) => { const r = document.querySelector('#draw-svg .board').getBoundingClientRect();
  return [Math.round(r.left + r.width * fx), Math.round(r.top + r.height * fy)]; }"""

# The corners on the board, in order, as the board draws them; whether the outline is closed; whether the aim circle
# of a touch that has not lifted is on the board.
CORNERS = """() => [...document.querySelectorAll('#draw-svg .vertex')].map((c) => [+c.getAttribute('cx'), +c.getAttribute('cy')])"""
OUTLINE_CLOSED = "() => !!document.querySelector('#draw-svg .draw-shape')"
AIM_SHOWN = "() => !!document.querySelector('#draw-svg .draw-cursor')"
CORNER_COUNT_IS = "(n) => document.querySelectorAll('#draw-svg .vertex').length === n"

DRAWING_MODE_OPEN = """() => { const dlg = document.querySelector('#shape-dialog');
  return dlg.open && !dlg.querySelector('[data-pane=draw]').hidden; }"""
BUILDER_NOW = """() => { const dlg = document.querySelector('#shape-dialog');
  return { title: document.querySelector('#shape-dialog-title').textContent,
    tab: dlg.querySelector('[data-tab].active').dataset.tab }; }"""

# An L-shaped outline in a library of two shapes: the first has a type no shape type is called, the second is a
# free-drawn shape as the builder saves one.
L_SHAPE = [[0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4]]
LIBRARY_PROJECT = """(outline) => {
  const shape = (id, name, type) => ({ id, name, type, params: null, points: outline });
  Q.store.importProjectFile(JSON.stringify({ app: 'quilt-designer', version: 3, name: 'Builder safety', quilt: { gridSize: 1 },
    shapes: [shape('ctor', 'Constructor L', 'custom'), shape('drawn', 'Drawn L', 'custom')],
    fabrics: [{ id: 'white', name: 'White', kind: 'color', color: '#ffffff' }], blocks: [],
    layout: { centre: { width: 36, height: 36, pieces: [], grids: [] }, borders: [] }, order: [] }));
  Q.store.state.shapes[0].type = 'constructor';
  Q.store.emit('shapes');
}"""

DRAG = [(8, 8), (20, 20)]  # finger moves, in client pixels from where it went down


def open_drawing_board(run):
    run.click("#btn-new-shape")
    run.wait_until(SHAPE_DIALOG_OPEN)
    run.page.click("#shape-dialog [data-tab=draw]")
    run.wait_until(DRAWING_MODE_OPEN)


def close_builder(run):
    if run.js(SHAPE_DIALOG_OPEN):
        run.page.click("#shape-cancel")
        run.wait_until(SHAPE_DIALOG_CLOSED)


def click_corners(run, fractions):
    """A mouse click at each (fx, fy) of the board, waiting for the corner each one places."""
    for placed, fraction in enumerate(fractions, 1):
        run.page.mouse.click(*run.js(BOARD_POINT, fraction))
        run.wait_until(CORNER_COUNT_IS, arg=placed)


def cancelled_touch_adds_no_corner(run, fingers):
    before = run.js(CORNERS)
    fingers.put_down(run.js(BOARD_POINT, [0.5, 0.5]))
    fingers.cancel()
    after = run.js(CORNERS)
    run.check("builder_safety: a touch on the board that is cancelled adds no corner",
              before == [] and after == [], before=before, after=after)


def pause_gesture_clock(run):
    # A delayed driver must not turn the gap between pointerdown and
    # the first move into a long press. Advance only for intentional holds.
    now = datetime(2026, 1, 1, tzinfo=timezone.utc)
    run.page.clock.install(time=now)
    run.page.clock.pause_at(now + timedelta(hours=1))


def cancelled_corner_drag_puts_corner_back(run, fingers):
    before = run.js(CORNERS)
    origin = run.js(MIDDLE, '#draw-svg .vertex[data-i="1"]')
    fingers.put_down(origin)
    fingers.slide(origin, DRAG)
    moved = run.js(CORNERS)
    if moved == before:
        raise AssertionError("cancelled_corner_drag_puts_corner_back: the corner never moved, so the drag never started")
    fingers.cancel()
    after = run.js(CORNERS)
    run.check("builder_safety: a corner dragged by a touch that is cancelled goes back where the drag began",
              len(before) == 3 and after == before, before=before, moved=moved, after=after)


def cancelled_touch_slid_onto_first_corner_does_not_close(run, fingers):
    before = run.js(CORNERS)
    origin = run.js(BOARD_POINT, [0.8, 0.8])
    first = run.js(MIDDLE, '#draw-svg .vertex[data-i="0"]')
    fingers.put_down(origin)
    fingers.slide(origin, [(first[0] - origin[0], first[1] - origin[1])])
    if not run.js(AIM_SHOWN):
        raise AssertionError("cancelled_touch_slid_onto_first_corner_does_not_close: no aim circle, so the touch never began")
    fingers.cancel()
    after, closed = run.js(CORNERS), run.js(OUTLINE_CLOSED)
    run.check("builder_safety: a touch slid onto the first corner and then cancelled does not close the shape",
              after == before and not closed and not run.js(AIM_SHOWN), before=before, after=after, closed=closed)


def finish_and_adjust_triangle(run, fingers):
    before = run.js(CORNERS)
    origin = run.js(BOARD_POINT, [0.8, 0.8])
    first = run.js(MIDDLE, '#draw-svg .vertex[data-i="0"]')
    fingers.put_down(origin)
    fingers.slide(origin, [(first[0] - origin[0], first[1] - origin[1])])
    fingers.lift_all()
    run.check("builder_safety: lifting a touch aimed at the first corner closes the triangle without adding a corner",
              run.js(OUTLINE_CLOSED) and len(before) == 3 and run.js(CORNERS) == before and not run.js(AIM_SHOWN))

    midpoint = run.js(MIDDLE, '#draw-svg .midpoint[data-i="0"]')
    run.page.mouse.click(*midpoint)
    run.wait_until(CORNER_COUNT_IS, arg=4)
    fingers.put_down(midpoint)
    run.page.clock.run_for(600)
    run.wait_until(CORNER_COUNT_IS, arg=3)
    fingers.lift_all()
    after_press = run.js(CORNERS)
    run.page.mouse.click(*first, button="right")
    after_click = run.js(CORNERS)
    run.check("builder_safety: long press removes the extra corner and right-click keeps the last three",
              after_press == after_click == before and run.js(OUTLINE_CLOSED),
              before=before, after_press=after_press, after_click=after_click)


def unknown_type_opens_as_drawn_shape(run):
    run.js(LIBRARY_PROJECT, L_SHAPE)
    run.wait_until(LIBRARY_HOLDS, arg=2)
    run.library_button(0, "edit").click()
    opened = run.wait_until(DRAWING_MODE_OPEN)
    if not opened:
        run.check("builder_safety: a library shape of type 'constructor' opens with Edit, in drawing mode, with its outline",
                  False, opened=opened)
        return
    builder, corners = run.js(BUILDER_NOW), run.js(CORNERS)
    left, top = min(x for x, _ in corners), min(y for _, y in corners)
    outline = [[round(x - left, 4), round(y - top, 4)] for x, y in corners]  # the board puts a margin round the outline
    run.check("builder_safety: a library shape of type 'constructor' opens with Edit, in drawing mode, with its outline",
              builder == {"title": "Edit shape", "tab": "draw"} and outline == L_SHAPE and run.js(OUTLINE_CLOSED),
              builder=builder, outline=outline)
    close_builder(run)


def cancelled_midpoint_drag_adds_no_corner(run, fingers):
    run.library_button(1, "edit").click()
    run.wait_until(DRAWING_MODE_OPEN)
    before = run.js(CORNERS)
    origin = run.js(MIDDLE, '#draw-svg .midpoint[data-i="0"]')
    fingers.put_down(origin)
    fingers.slide(origin, DRAG)
    moved = run.js(CORNERS)
    if len(moved) != len(before) + 1:
        raise AssertionError("cancelled_midpoint_drag_adds_no_corner: no corner was made, so the press never started")
    fingers.cancel()
    after = run.js(CORNERS)
    run.check("builder_safety: a midpoint pressed and dragged by a touch that is cancelled adds no corner",
              len(before) == len(L_SHAPE) and after == before, before=before, moved=moved, after=after)
    close_builder(run)


def run_builder_safety(run):
    fingers = open_touch_app(run)
    run.js(LOG_POINTER)
    run.js(LOG_EVENTS)
    open_drawing_board(run)
    cancelled_touch_adds_no_corner(run, fingers)
    run.page.click("#draw-clear")  # the next checks start from an empty board, whatever the first one found
    run.wait_until(CORNER_COUNT_IS, arg=0)
    click_corners(run, [(0.3, 0.3), (0.7, 0.3), (0.5, 0.7)])
    pause_gesture_clock(run)
    cancelled_corner_drag_puts_corner_back(run, fingers)
    cancelled_touch_slid_onto_first_corner_does_not_close(run, fingers)
    finish_and_adjust_triangle(run, fingers)
    run.page.clock.resume()
    close_builder(run)
    unknown_type_opens_as_drawn_shape(run)
    cancelled_midpoint_drag_adds_no_corner(run, fingers)


def run_corner_gestures(run):
    fingers = open_touch_app(run)
    run.js(LOG_POINTER)
    run.js(LOG_EVENTS)
    open_drawing_board(run)
    run.page.select_option("#draw-snap", "0")
    click_corners(run, [(0.2, 0.2), (0.75, 0.2), (0.75, 0.75), (0.2, 0.75)])
    run.page.click("#draw-close")
    before = run.js(CORNERS)
    origin = run.js(MIDDLE, '#draw-svg .vertex[data-i="1"]')
    pause_gesture_clock(run)
    for finish in ("return", "cancel", "release"):
        fingers.put_down(origin)
        for step in range(1, 31):
            dx = min(step, 30 - step) if finish == "return" else step
            fingers.slide(origin, [(dx, 0)])
            run.page.clock.run_for(20)
        moved = run.js(CORNERS)
        if finish == "cancel":
            fingers.cancel()
        else:
            fingers.lift_all()
        after = run.js(CORNERS)
        expected = before if finish != "release" else moved
        travelled = len(moved) == 4 and (finish == "return" or moved[1][0] > before[1][0])
        run.check("builder: a slow corner drag survives " + finish,
                  travelled and after == expected, before=before, moved=moved, after=after)
        if len(after) != 4:
            return
    # Switching tabs must disarm the pending long press before the clock advances.
    fingers.put_down(run.js(MIDDLE, '#draw-svg .vertex[data-i="1"]'))
    run.page.click('#shape-dialog [data-tab=basic]')
    run.page.clock.run_for(600)
    fingers.lift_all()
    run.page.click('#shape-dialog [data-tab=draw]')
    run.check("builder: switching tabs cancels a pending corner deletion", run.js(CORNERS) == after)

    fingers.put_down(run.js(MIDDLE, '#draw-svg .vertex[data-i="1"]'))
    run.page.clock.run_for(600)
    fingers.lift_all()
    removed = run.js(CORNERS)
    run.check("builder: a stationary long press still deletes the touched corner",
              removed == after[:1] + after[2:], before=after, after=removed)

    fingers.put_down(run.js(MIDDLE, '#draw-svg .vertex[data-i="2"]'))
    run.page.click("#draw-clear")
    fingers.slide(origin, DRAG)
    fingers.lift_all()
    run.check("builder: clearing a held corner leaves an empty board and disables Save",
              run.js(CORNERS) == [] and not run.page.is_enabled("#shape-save"))


# ============================================================ builder_dialog

TOO_BIG = "That shape is too big."
SQUARE_4 = [[0, 0], [4, 0], [4, 4], [0, 4]]
# The L of builder_safety with every number doubled: 8″ across, so it opens on the 12″ board.
L_8 = [[0, 0], [8, 0], [8, 4], [4, 4], [4, 8], [0, 8]]
THREE_CORNERS = [(0.2, 0.2), (0.6, 0.2), (0.4, 0.6)]

# A library of a 4″ square at its sizes and a drawn 8″ L, with one piece of the square at (2, 2).
LIBRARY = """(drawnL) => {
  const square = { id: 'sq', name: 'Square 4', type: 'square', params: { size: 4 }, points: Q.geo.buildShape('square', { size: 4 }) };
  const drawn = { id: 'drawn', name: ' Drawn L ', type: 'custom', points: drawnL };
  const piece = { id: 'p0', shapeId: 'sq', x: 2, y: 2, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: 'white', fill: {} };
  Q.store.importProjectFile(JSON.stringify({ app: 'quilt-designer', version: 3, name: 'Builder dialog', quilt: { gridSize: 1 },
    shapes: [square, drawn], fabrics: [{ id: 'white', name: 'White', kind: 'color', color: '#ffffff' }], blocks: [],
    layout: { centre: { width: 36, height: 36, pieces: [piece], grids: [] }, borders: [] }, order: ['p0'] }));
}"""
SQ, DRAWN = 0, 1  # the library's order

FOCUSED = "() => { const a = document.activeElement; return a.id || (a.dataset && a.dataset.tab) || a.tagName; }"
BASIC_SHOWN = "() => !document.querySelector('#shape-dialog [data-pane=basic]').hidden"
BOARD_SIZE = "() => document.querySelector('#draw-board').value"
BASIC_TAB = """() => ({ dims: document.querySelector('#basic-dims').textContent, preview: !!document.querySelector('#basic-preview svg'),
  strip: document.querySelector('#basic-strip').textContent, name: document.querySelector('#shape-name').value,
  saveEnabled: !document.querySelector('#shape-save').disabled,
  refusal: { text: document.querySelector('#shape-refusal').textContent, hidden: document.querySelector('#shape-refusal').hidden } })"""
SHAPE_AND_PIECE = """() => { const s = Q.store.state, shape = s.shapes.find((x) => x.id === 'sq'), piece = s.pieces.find((x) => x.id === 'p0');
  return { type: shape.type, params: shape.params, points: shape.points, at: [piece.x, piece.y] }; }"""


def focus(run, selector):
    """Puts the keyboard focus on the control and returns what has it."""
    run.page.focus(selector)
    return run.js(FOCUSED)


def board_reading(run):
    """The corners less the board's top-left margin (as builder_safety reads them), whether the outline is closed, and
    the board size the list shows."""
    corners = run.js(CORNERS)
    if corners:
        left, top = min(x for x, _ in corners), min(y for _, y in corners)
        corners = [[round(x - left, 4), round(y - top, 4)] for x, y in corners]
    return {"corners": corners, "closed": run.js(OUTLINE_CLOSED), "board": run.js(BOARD_SIZE)}


def edit(run, index):
    run.library_button(index, "edit").click()
    run.wait_until(SHAPE_DIALOG_OPEN)


def console_count(run):
    return len(run.record["console"])


def new_drawing_with_three_corners(run):
    open_drawing_board(run)
    click_corners(run, THREE_CORNERS)


# ------------------------------------------------------------ finding 1: Enter on a control in drawing mode

def enter_on_save(run):
    before = run.js(SNAPSHOT)
    run.js(CLEAR_TOAST)
    edit(run, DRAWN)
    run.wait_until(DRAWING_MODE_OPEN)
    focused = focus(run, "#shape-save")
    run.page.keyboard.press("Enter")
    closed = run.wait_until(SHAPE_DIALOG_CLOSED)
    toast = run.toast()
    run.check("builder_dialog: Enter on Save changes saves a drawn shape and closes the dialog",
              focused == "shape-save" and closed and toast == "Shape updated", focused=focused, closed=closed, toast=toast)
    run.check("builder_dialog: saving an untouched drawing preserves the original name and omitted params without an undo step",
              run.js(SNAPSHOT) == before and not run.js("() => Q.store.canUndo()"))
    close_builder(run)


def enter_on_cancel(run):
    before = run.js(SNAPSHOT)
    edit(run, DRAWN)
    run.wait_until(DRAWING_MODE_OPEN)
    focused = focus(run, "#shape-cancel")
    run.page.keyboard.press("Enter")
    closed = run.wait_until(SHAPE_DIALOG_CLOSED)
    same = run.js(SNAPSHOT) == before
    run.check("builder_dialog: Enter on Cancel closes the dialog and changes nothing",
              focused == "shape-cancel" and closed and same, focused=focused, closed=closed, same=same)
    close_builder(run)


def enter_on_undo_point(run):
    new_drawing_with_three_corners(run)
    focused = focus(run, "#draw-undo")
    run.page.keyboard.press("Enter")
    after = board_reading(run)
    run.check("builder_dialog: Enter on Undo point takes one corner off and does not finish the shape",
              focused == "draw-undo" and len(after["corners"]) == 2 and not after["closed"], focused=focused, after=after)
    close_builder(run)


def enter_on_basic_tab(run):
    new_drawing_with_three_corners(run)
    focused = focus(run, "#shape-dialog [data-tab=basic]")
    run.page.keyboard.press("Enter")
    basic_shown = run.js(BASIC_SHOWN)
    run.page.click("#shape-dialog [data-tab=draw]")
    run.wait_until(DRAWING_MODE_OPEN)
    after = board_reading(run)
    run.check("builder_dialog: Enter on the Basic shape tab opens that tab",
              focused == "basic" and basic_shown and len(after["corners"]) == 3 and not after["closed"],
              focused=focused, basic_shown=basic_shown, after=after)
    close_builder(run)


def enter_on_board_and_backspace_on_button(run):
    """Guard: Enter on the board finishes the shape, and Backspace keeps undoing a corner with a button focused."""
    new_drawing_with_three_corners(run)
    focus(run, "#draw-svg")
    run.page.keyboard.press("Enter")
    finished = board_reading(run)
    focused = focus(run, "#draw-undo")
    run.page.keyboard.press("Backspace")
    reopened = board_reading(run)
    run.page.keyboard.press("Backspace")
    undone = board_reading(run)
    run.check("builder_dialog: Enter on the board finishes the shape, and Backspace on a button takes a corner off",
              finished["closed"] and len(finished["corners"]) == 3 and focused == "draw-undo"
              and len(reopened["corners"]) == 3 and not reopened["closed"] and len(undone["corners"]) == 2 and not undone["closed"],
              finished=finished, focused=focused, reopened=reopened, undone=undone)
    close_builder(run)


def enter_on_board_list(run):
    new_drawing_with_three_corners(run)
    focused = focus(run, "#draw-board")
    run.page.keyboard.press("Enter")
    after = board_reading(run)
    run.page.keyboard.press("Escape")  # Enter opened the list; one Escape closes the list, not the dialog
    still_open = run.js(SHAPE_DIALOG_OPEN)
    run.check("builder_dialog: Enter on the Board list does not finish the shape",
              focused == "draw-board" and len(after["corners"]) == 3 and not after["closed"] and still_open,
              focused=focused, after=after, still_open=still_open)
    close_builder(run)


def enter_straight_after_edit_stays_in_drawing_mode(run):
    """Edit on a drawn shape opens on the Draw tab; Enter at once, with no focus set here, must not leave it."""
    edit(run, DRAWN)
    run.wait_until(DRAWING_MODE_OPEN)
    focused = run.js(FOCUSED)
    before = board_reading(run)
    run.page.keyboard.press("Enter")
    still_drawing = run.js(DRAWING_MODE_OPEN)
    after = board_reading(run)
    run.check("builder_dialog: Enter straight after Edit on a drawn shape stays in drawing mode",
              focused == "draw-svg" and still_drawing and after["closed"] and after == before,
              focused=focused, still_drawing=still_drawing, before=before, after=after)
    close_builder(run)


# ------------------------------------------------------------ finding 3: the drawing board of a built-in shape

def undo_during_corner_drag(run):
    edit(run, SQ)
    run.page.click("#shape-dialog [data-tab=draw]")
    before = run.js(CORNERS)
    mouse = run.page.mouse
    mouse.move(*run.js(MIDDLE, '#draw-svg .vertex[data-i="3"]'))
    mouse.down()
    run.js("""() => {
      for (const type of ['pointermove', 'pointerup', 'pointercancel'])
        document.querySelector('#draw-svg').dispatchEvent(new PointerEvent(type, { pointerId: 99 }));
    }""")
    untouched = run.js(CORNERS)
    mouse.move(*run.js(BOARD_POINT, [0.35, 0.7]))
    moved = run.js(CORNERS)
    run.page.keyboard.press("Control+z")
    cancelled = run.js(CORNERS)
    run.page.keyboard.press("Control+z")
    run.page.keyboard.press("Control+z")
    mouse.move(*run.js(BOARD_POINT, [0.4, 0.65]))
    mouse.up()
    if run.page.is_enabled("#draw-close"):
        run.page.click("#draw-close")
    triangle = board_reading(run)
    run.check("builder: only the owning pointer drags, and Undo cancels it before removing corners",
              untouched == before == cancelled and moved[:3] == before[:3] and moved[3] != before[3]
              and triangle == {"corners": SQUARE_4[:3], "closed": True, "board": "6"}
              and run.page.is_enabled("#shape-save"), before=before, moved=moved, cancelled=cancelled, triangle=triangle)
    close_builder(run)


def built_in_board_shows_its_outline(run):
    edit(run, DRAWN)  # leaves the 8″ L on the 12″ board, as any earlier visit would
    run.wait_until(DRAWING_MODE_OPEN)
    close_builder(run)
    edit(run, SQ)
    opened_on_basic = run.js(BASIC_SHOWN)
    run.page.click("#shape-dialog [data-tab=draw]")
    run.wait_until(DRAWING_MODE_OPEN)
    board = board_reading(run)
    run.check("builder_dialog: a built-in shape's drawing board shows its own outline",
              opened_on_basic and board == {"corners": SQUARE_4, "closed": True, "board": "6"},
              opened_on_basic=opened_on_basic, board=board)


def built_in_saved_from_board_keeps_its_outline(run):
    run.js(CLEAR_TOAST)
    run.page.click("#shape-save")
    closed = run.wait_until(SHAPE_DIALOG_CLOSED)
    saved, toast = run.js(SHAPE_AND_PIECE), run.toast()
    run.check("builder_dialog: saving a built-in shape from the drawing board keeps its outline",
              closed and toast == "Shape updated" and saved == {"type": "custom", "params": None, "points": SQUARE_4, "at": [2, 2]},
              closed=closed, toast=toast, saved=saved)
    close_builder(run)


def new_shape_board_is_empty(run):
    """Guard: a new shape starts with an empty board."""
    open_drawing_board(run)
    board = board_reading(run)
    run.check("builder_dialog: a new shape starts with an empty board",
              board == {"corners": [], "closed": False, "board": "12"}, board=board)
    close_builder(run)


# ------------------------------------------------------------ finding 9: a size too big to draw

def size_box(run):
    return run.page.locator("#param-form input").first


def too_big_says_so(run):
    run.click("#btn-new-shape")
    run.wait_until(SHAPE_DIALOG_OPEN)
    run.page.click('#type-grid [data-type="square"]')
    seen = {}
    for size in ["1e308", "1e100", "200000"]:
        before = console_count(run)
        size_box(run).fill(size)
        seen[size] = {**run.js(BASIC_TAB), "console": console_count(run) - before}
    run.page.click("#shape-save")  # enabled at 200000: Save refuses, as today
    refused = {"open": run.js(SHAPE_DIALOG_OPEN), **run.js(BASIC_TAB)["refusal"]}
    shows_line = all(s["dims"] == TOO_BIG and not s["preview"] and s["console"] == 0 for s in seen.values())
    run.check("builder_dialog: a size too big to draw says so, with no preview",
              shows_line and not seen["1e308"]["saveEnabled"] and seen["200000"]["saveEnabled"]
              and refused == {"open": True, "text": TOO_BIG, "hidden": False}, seen=seen, refused=refused)


def back_in_range(run):
    """Guard: a size back in range brings the preview and Save back."""
    size_box(run).fill("3")
    tab = run.js(BASIC_TAB)
    run.check("builder_dialog: a size back in range brings the preview and Save back",
              tab["dims"] == "3″ wide × 3″ tall" and tab["preview"] and tab["saveEnabled"] and tab["refusal"]["hidden"], tab=tab)


def too_big_has_no_strip_line(run):
    run.page.click('#type-grid [data-type="equilateral"]')  # a square's strip line is always empty
    at_default = run.js(BASIC_TAB)["strip"]
    seen = {}
    for size in ["200000", "1e308"]:
        size_box(run).fill(size)
        tab = run.js(BASIC_TAB)
        seen[size] = {"strip": tab["strip"], "dims": tab["dims"]}
    run.check("builder_dialog: a size too big to draw shows no strip line",
              at_default != "" and all(s == {"strip": "", "dims": TOO_BIG} for s in seen.values()), at_default=at_default, seen=seen)


def too_big_name_is_type_alone(run):
    run.page.click('#type-grid [data-type="square"]')
    size_box(run).fill("1e308")
    typed = run.js(BASIC_TAB)["name"]  # renamed by renderBasic itself, before any tab is switched
    run.page.click("#shape-dialog [data-tab=draw]")
    run.page.click("#shape-dialog [data-tab=basic]")
    too_big = run.js(BASIC_TAB)["name"]
    size_box(run).fill("3")
    back = run.js(BASIC_TAB)["name"]
    run.check("builder_dialog: the name of a shape too big to draw is its type alone",
              typed == "Square" and too_big == "Square" and back == "Square 3×3", typed=typed, too_big=too_big, back=back)
    close_builder(run)


def run_builder_dialog(run):
    run.open_app()
    run.js(LIBRARY, L_8)
    run.wait_until(LIBRARY_HOLDS, arg=2)
    enter_on_save(run)
    enter_on_cancel(run)
    enter_on_undo_point(run)
    enter_on_basic_tab(run)
    enter_on_board_and_backspace_on_button(run)
    enter_on_board_list(run)
    enter_straight_after_edit_stays_in_drawing_mode(run)
    undo_during_corner_drag(run)
    built_in_board_shows_its_outline(run)
    built_in_saved_from_board_keeps_its_outline(run)
    new_shape_board_is_empty(run)
    too_big_says_so(run)
    back_in_range(run)
    too_big_has_no_strip_line(run)
    too_big_name_is_type_alone(run)


def run(run):
    run.isolated_groups(run_builder_safety, run_builder_dialog, run_corner_gestures)
