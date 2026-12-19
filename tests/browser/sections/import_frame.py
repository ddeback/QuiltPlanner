"""Section import_frame: a lost touch on the Import pattern frame puts the frame back instead of leaving it half moved.

The Import pattern dialog with the checkerboard picture, in a browser context with touch. The touch goes through CDP
Input.dispatchTouchEvent (Fingers), as the touch section sends it; a touchCancel becomes a pointercancel. The mouse is
Playwright's. The frame's width is read from the frame's own `width` attribute (image pixels), which is what the dialog
draws. A check called a guard pins what the dialog does today.
"""
from sections.canvas import LOG_EVENTS
from sections.gestures import LOG_POINTER, MIDDLE, POINTER_MOVED_TO, POINTER_UPS_ABOVE
from sections.shapes import IMPORT_LINE, open_import_with_picture
from sections.touch import Fingers

NAME = "import_frame"
PHONE = False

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


def lift_mouse(run):
    ups = run.js("() => checkPointer.ups")
    run.page.mouse.up()
    run.wait_until(POINTER_UPS_ABOVE, arg=ups)


def touch_cancel(run, fingers, width, line):
    start = handle_point(run)
    fingers.put_down(start)
    fingers.slide(start, [(-10, 0), (-20, 0)])
    moved = run.js(FRAME_WIDTH)
    if moved == width:
        raise AssertionError("touch_cancel: the frame did not change, so the drag never started")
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
    lift_mouse(run)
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
    lift_mouse(run)


def move_with_no_button(run, width):
    start, _ = press_handle(run, -20)
    run.js(MOVE_WITH_NO_BUTTON, [start[0] - 60, start[1]])
    run.check("import frame: a move with no button down ends a frame drag without resizing the frame",
              run.js(FRAME_WIDTH) == width, width=width, after=run.js(FRAME_WIDTH))
    lift_mouse(run)


def press_elsewhere(run, width):
    start, _ = press_handle(run, -20)
    run.js(PRESS_ON_PICTURE, [start[0] - 80, start[1] - 80])
    mouse_to(run, [start[0] - 40, start[1]])
    run.check("import frame: a press that lands on the picture ends the frame drag an earlier pointer left",
              run.js(FRAME_WIDTH) == width, width=width, after=run.js(FRAME_WIDTH))
    lift_mouse(run)


def run(run):
    context = run.new_context(has_touch=True)
    run.open_app(context)
    fingers = Fingers(run, context.new_cdp_session(run.page))
    line = open_import_with_picture(run)
    run.js(LOG_POINTER)
    run.js(LOG_EVENTS)
    width = run.js(FRAME_WIDTH)
    start = touch_cancel(run, fingers, width, line)
    mouse_after_cancel(run, start, width)
    guard_mouse_drag(run)
    guard_touch_drag(run, fingers)
    width = run.js(FRAME_WIDTH)
    lost_capture(run, width)
    move_with_no_button(run, width)
    press_elsewhere(run, width)
