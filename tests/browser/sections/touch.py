"""Section touch: one-finger move drags interrupted by touchCancel, a second finger and a window blur, and a blur that
forgets a finger whose lift never arrived.

SHAPES_PROJECT with snapping off, as the canvas section opens it, in a browser context with touch. Fingers go through
CDP Input.dispatchTouchEvent, which Chromium turns into real touch pointer events (touchCancel into pointercancel).
A check called a guard pins what the app does today. The lost-finger check runs last: where a blur does not forget
that finger, it stays down in the editor for the rest of the page.
"""
from sections.canvas import (EMPTY, MOVES, VIEW, after_seen, blur_window, check_put_back, client_at, drawn_now,
                             start_canvas)
from sections.gestures import POINTER_MOVED_TO, POINTER_UPS_ABOVE, piece_middle

NAME = "touch"
PHONE = False

# A finger put down at client (x, y) whose lift is lost: a touch pointerdown on the canvas for pointer 99, which no
# device has, so the canvas's setPointerCapture is stubbed for that one event (it throws for an unknown pointer).
LOST_FINGER_DOWN = """([x, y]) => { const svg = document.querySelector('.quilt-canvas');
  svg.setPointerCapture = () => {};
  try {
    svg.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 99, pointerType: 'touch', button: 0, clientX: x, clientY: y,
      bubbles: true }));
  } finally { delete svg.setPointerCapture; } }"""


class Fingers:
    """The fingers on the touch screen, by CDP touch id. Each action waits until the page has seen what it sent."""

    def __init__(self, run, cdp):
        self.run = run
        self.cdp = cdp
        self.at = {}  # touch id -> [x, y]

    def _send(self, kind):
        # touchStart and touchMove carry every finger still down; touchEnd and touchCancel carry none (CDP's rule).
        down = kind in ("touchStart", "touchMove")
        points = [{"x": x, "y": y, "id": i} for i, (x, y) in self.at.items()] if down else []
        self.cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": points})

    def put_down(self, point):
        """One more finger, at `point`."""
        self.at[len(self.at)] = list(point)
        after_seen(self.run, "pointerdown", lambda: self._send("touchStart"))

    def slide(self, origin, offsets):
        """The last finger put down moves to origin + each (dx, dy) in turn."""
        finger = max(self.at)
        for dx, dy in offsets:
            self.at[finger] = [origin[0] + dx, origin[1] + dy]
            self._send("touchMove")
        self.run.wait_until(POINTER_MOVED_TO, arg=self.at[finger])

    def lift_all(self):
        ups, lifted = self.run.js("() => checkPointer.ups"), len(self.at)
        self.at.clear()
        self._send("touchEnd")
        self.run.wait_until(POINTER_UPS_ABOVE, arg=ups + lifted - 1)

    def cancel(self):
        cancelled = len(self.at)
        self.at.clear()
        after_seen(self.run, "pointercancel", lambda: self._send("touchCancel"), count=cancelled)


def slide_sq1_partway(fingers):
    """One finger on sq1, three moves. Raises unless the drag has drawn a piece away, so a check after it cannot pass on
    a drag that never started."""
    origin = piece_middle(fingers.run, "sq1")
    fingers.put_down(origin)
    fingers.slide(origin, MOVES)
    if not drawn_now(fingers.run)["elsewhere"]:
        raise AssertionError("slide_sq1_partway: no piece drawn away, so the drag never started")


def touch_cancel(run, fingers):
    _, places = start_canvas(run, [])
    slide_sq1_partway(fingers)
    fingers.cancel()
    interrupted = drawn_now(run)
    check_put_back(run, "touch: touchCancel partway through a move drag draws the piece back and applies nothing",
                   places, interrupted)


def touch_second_finger(run, fingers):
    """Guard: the editor's second-finger cancel, which D4 routes through cancelDrag."""
    _, places = start_canvas(run, [])
    slide_sq1_partway(fingers)
    fingers.put_down(client_at(run, EMPTY))
    interrupted = drawn_now(run)
    fingers.lift_all()
    check_put_back(run, "touch: a second finger partway through a move drag draws the piece back and applies nothing",
                   places, interrupted)


def touch_blur(run, fingers):
    _, places = start_canvas(run, [])
    slide_sq1_partway(fingers)
    blur_window(run)
    interrupted = drawn_now(run)
    fingers.lift_all()
    check_put_back(run, "touch: a window blur partway through a one-finger move drag draws the piece back and applies nothing",
                   places, interrupted)


def touch_blur_forgets_lost_finger(run, fingers):
    start_canvas(run, [])
    run.js(LOST_FINGER_DOWN, client_at(run, [26, 20]))
    blur_window(run)
    origin = client_at(run, [20, 26])
    before = run.js(VIEW)
    fingers.put_down(origin)
    fingers.slide(origin, [(30, 20), (60, 40)])
    after = run.js(VIEW)
    fingers.lift_all()
    run.check("touch: a window blur forgets fingers whose lift never arrived",
              (after["x"], after["y"]) != (before["x"], before["y"]) and after["scale"] == before["scale"],
              view_before=before, view_after=after)


def run(run):
    context = run.new_context(has_touch=True)
    run.open_app(context)
    fingers = Fingers(run, context.new_cdp_session(run.page))
    touch_cancel(run, fingers)
    touch_second_finger(run, fingers)
    touch_blur(run, fingers)
    touch_blur_forgets_lost_finger(run, fingers)
