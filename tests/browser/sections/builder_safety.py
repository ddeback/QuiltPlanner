"""Section builder_safety: a lost touch in the Shape builder changes nothing, and a library shape whose type is not a
built-in shape type opens with Edit as a free-drawn shape.

A browser context with touch. Fingers go through CDP Input.dispatchTouchEvent (the touch section's Fingers), and a lost
touch is a touchCancel, which Chromium turns into a pointercancel. Corners are put down with the mouse, which the
builder treats as a click. This section holds its own checks and only imports from the others: touch.py imports
canvas.py, which imports shapes.py, so none of them can import this one.
"""
from sections.canvas import LOG_EVENTS
from sections.gestures import LOG_POINTER, MIDDLE
from sections.shapes import LIBRARY_HOLDS, SHAPE_DIALOG_CLOSED
from sections.touch import Fingers

NAME = "builder_safety"
PHONE = False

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

DIALOG_OPEN = "() => document.querySelector('#shape-dialog').open"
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
  Q.store.importProjectFile(JSON.stringify({ app: 'quilt-designer', version: 2, name: 'Builder safety', quilt: { gridSize: 1 },
    shapes: [shape('ctor', 'Constructor L', 'custom'), shape('drawn', 'Drawn L', 'custom')],
    fabrics: [{ id: 'white', name: 'White', kind: 'color', color: '#ffffff' }], blocks: [],
    layout: { centre: { width: 36, height: 36, pieces: [], grids: [] }, borders: [] }, order: [] }));
  Q.store.state.shapes[0].type = 'constructor';
  Q.store.emit('shapes');
}"""

DRAG = [(8, 8), (20, 20)]  # finger moves, in client pixels from where it went down


def open_drawing_board(run):
    run.click("#btn-new-shape")
    run.wait_until(DIALOG_OPEN)
    run.page.click("#shape-dialog [data-tab=draw]")
    run.wait_until(DRAWING_MODE_OPEN)


def close_builder(run):
    if run.js(DIALOG_OPEN):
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


def run(run):
    context = run.new_context(has_touch=True)
    run.open_app(context)
    run.js(LOG_POINTER)
    run.js(LOG_EVENTS)
    fingers = Fingers(run, context.new_cdp_session(run.page))
    open_drawing_board(run)
    cancelled_touch_adds_no_corner(run, fingers)
    run.page.click("#draw-clear")  # the next checks start from an empty board, whatever the first one found
    run.wait_until(CORNER_COUNT_IS, arg=0)
    click_corners(run, [(0.3, 0.3), (0.7, 0.3), (0.5, 0.7)])
    cancelled_corner_drag_puts_corner_back(run, fingers)
    cancelled_touch_slid_onto_first_corner_does_not_close(run, fingers)
    close_builder(run)
    unknown_type_opens_as_drawn_shape(run)
    cancelled_midpoint_drag_adds_no_corner(run, fingers)
