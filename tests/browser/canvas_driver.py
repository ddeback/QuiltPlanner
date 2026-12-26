"""Shared pointer, touch, canvas-coordinate and project helpers for browser tests."""

import math
from page_state import NOTHING_FOCUSED, SET_SELECTION
from sections.editing import PIECES, PLACES, press
from sections.shapes import open_shapes_project


# The project reopened with snap to grid and snap to pieces off, so its undo history starts empty.
SNAPPING_OFF = """() => { const data = JSON.parse(Q.store.exportProjectFile());
  data.quilt.snapGrid = false; data.quilt.snapPieces = false; Q.store.importProjectFile(JSON.stringify(data)); }"""
SNAPPING_IS_OFF = "() => !Q.store.state.quilt.snapGrid && !Q.store.state.quilt.snapPieces && !Q.store.canUndo()"
# From now on the page notes where the pointer last moved and how many times it was released, in window.checkPointer.
# One listener per page; the editor's own handlers are untouched.
LOG_POINTER = """() => { if (window.checkPointer) return;
  window.checkPointer = { x: null, y: null, ups: 0 };
  addEventListener('pointermove', (e) => { checkPointer.x = e.clientX; checkPointer.y = e.clientY; }, true);
  addEventListener('pointerup', () => { checkPointer.ups += 1; }, true); }"""
POINTER_MOVED_TO = """([x, y]) => Math.abs(checkPointer.x - x) < 1 && Math.abs(checkPointer.y - y) < 1"""
POINTER_UPS_ABOVE = "(n) => checkPointer.ups > n"
# The middle of an element on screen, in whole client pixels.
MIDDLE = """(selector) => { const r = document.querySelector(selector).getBoundingClientRect();
  return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)]; }"""
# Each piece's transform as the canvas draws it, and as its place in the quilt gives it, by id.
DRAWN = """() => Object.fromEntries(Q.store.state.pieces.map((p) => [p.id, {
  drawn: document.querySelector(`.piece[data-id="${p.id}"]`).getAttribute('transform'),
  quilt: Q.M.toSvg(Q.geo.pieceMatrix(p, Q.store.shapeById(p.shapeId))) }]))"""
# [x, y, rotation, flipX, flipY, scale] of the given pieces in the view of the tree Q.quiltEdits.moveBy or rotate makes
# of the quilt as it is. moveBy takes screen pixels here, turned into inches at the view's scale.
MOVED_BY = """([ids, dx, dy]) => { const s = Q.editor.view.scale, change = Q.quiltEdits.moveBy(Q.store.state, ids, dx / s, dy / s);
  return Object.fromEntries(Q.layout.view(change.tree, Q.store.state.shapes).pieces.filter((p) => ids.includes(p.id))
    .map((p) => [p.id, [p.x, p.y, p.rotation, p.flipX, p.flipY, p.scale]])); }"""


def start_gestures(run, selection):
    open_shapes_project(run)
    run.js(SNAPPING_OFF)
    run.wait_until(SNAPPING_IS_OFF)
    run.js(LOG_POINTER)
    run.js(SET_SELECTION, selection)
    run.js(NOTHING_FOCUSED)
    return run.js(PIECES), run.js(PLACES)


def piece_middle(run, piece_id):
    return run.js(MIDDLE, f'.piece[data-id="{piece_id}"]')


def press_at(run, point):
    run.page.mouse.move(*point)
    run.page.mouse.down()


def move_through(run, origin, offsets):
    """One pointer move to origin + each (dx, dy) in turn, the button held; waits until the page has seen the last."""
    for dx, dy in offsets:
        run.page.mouse.move(origin[0] + dx, origin[1] + dy)
    run.wait_until(POINTER_MOVED_TO, arg=[origin[0] + dx, origin[1] + dy])


def release(run, button="left"):
    """Lets go of the button and waits until the page has seen it."""
    ups = run.js("() => checkPointer.ups")
    run.page.mouse.up(button=button)
    run.wait_until(POINTER_UPS_ABOVE, arg=ups)


def press_rotate_handle(run):
    """Presses the rotate handle, which sits straight above the middle of the selection's box; returns that middle and
    the handle's distance from it, for turn_through."""
    centre, handle = run.js(MIDDLE, ".sel-box"), run.js(MIDDLE, ".rot-handle .rot-hit")
    press_at(run, handle)
    return centre, centre[1] - handle[1]


def turn_through(run, centre, radius, angles):
    """One pointer move to each angle in turn, in degrees clockwise from straight above the centre."""
    move_through(run, centre, [(radius * math.sin(math.radians(a)), -radius * math.cos(math.radians(a))) for a in angles])


def drawn_elsewhere(drawn):
    """The pieces the canvas draws somewhere other than where the quilt has them."""
    return {i: d for i, d in drawn.items() if d["drawn"] != d["quilt"]}
# The width the canvas draws a piece's print at: the fabric's 6″ times the print scale.
PRINT_WIDTH = """(id) => document.querySelector(`#pf-${id}`).getAttribute('width')"""
PRINT_REDRAWN = """([id, before]) => document.querySelector(`#pf-${id}`).getAttribute('width') !== before"""
# From now on the page counts, by type, the pointer and key events window sees, in window.checkEvents. One listener
# per type and page, in the capture phase; the page reads a count in a later task, once that event's dispatch is over.
LOG_EVENTS = """() => { if (window.checkEvents) return;
  window.checkEvents = {};
  for (const type of ['pointerdown', 'pointercancel', 'keydown'])
    addEventListener(type, () => { checkEvents[type] = (checkEvents[type] || 0) + 1; }, true); }"""
EVENTS_SEEN = "(type) => checkEvents[type] || 0"
EVENTS_SEEN_REACH = "([type, n]) => (checkEvents[type] || 0) >= n"
# The window losing focus (Alt-Tab). Blur on window does not bubble, so only the window's own listeners get it.
BLUR_WINDOW = "() => window.dispatchEvent(new FocusEvent('blur'))"
# The client point, in whole pixels, where the canvas draws a quilt point (inches).
CLIENT_AT = """([x, y]) => { const r = document.querySelector('#stage').getBoundingClientRect(), v = Q.editor.view;
  return [Math.round(r.left + (x - v.x) * v.scale), Math.round(r.top + (y - v.y) * v.scale)]; }"""
# A quilt point inside the quilt that no piece of SHAPES_PROJECT covers (its pieces lie within 12″ × 9″).
EMPTY = [24, 24]
VIEW = "() => ({ ...Q.editor.view })"
SELECTION = "() => [...Q.editor.selection]"
MARQUEE_SHOWN = "() => !!document.querySelector('.overlay .marquee')"
# Three moves of a drag, past the 3 px (mouse) and 6 px (touch) drag thresholds.
MOVES = [(20, 10), (40, 20), (60, 30)]
# A 24″ quilt, snapping to pieces only: a 11 × 11 block of 1″ squares g{c}-{r} (c, r from 2 to 12, centred at c + 0.5,
# r + 0.5), a square `static` at (14.5, 1.5) and a strip `strip`, 20″ × 1″, at (12, 20.5). Returns the piece count.
SNAP_PROJECT = """() => {
  const shape = (id, name, type, params) => ({ id, name, type, params, points: Q.geo.buildShape(type, params) });
  const shapes = [shape('one', 'Square 1', 'square', { size: 1 }), shape('long', 'Strip 20×1', 'rectangle', { w: 20, h: 1 })];
  const piece = (id, shapeId, x, y) => ({ id, shapeId, x, y, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: 'white', fill: {} });
  const pieces = [];
  for (let c = 2; c <= 12; c++) for (let r = 2; r <= 12; r++) pieces.push(piece(`g${c}-${r}`, 'one', c + 0.5, r + 0.5));
  pieces.push(piece('static', 'one', 14.5, 1.5), piece('strip', 'long', 12, 20.5));
  Q.store.importProjectFile(JSON.stringify({ app: 'quilt-designer', version: 2, name: 'Snap check',
    quilt: { gridSize: 1, snapGrid: false, snapPieces: true }, shapes,
    fabrics: [{ id: 'white', name: 'White', kind: 'color', color: '#ffffff' }], blocks: [],
    layout: { centre: { width: 24, height: 24, pieces, grids: [] }, borders: [] }, order: pieces.map((p) => p.id) }));
  return pieces.length;
}"""
PIECES_DRAWN = "(n) => document.querySelectorAll('#stage .piece').length === n"


def start_canvas(run, selection):
    """As start_gestures (SHAPES_PROJECT, snapping off, the pointer log, `selection`), plus the event counts after_seen
    reads. Returns the pieces (PIECES) and their places (PLACES) at the start."""
    begun = start_gestures(run, selection)
    run.js(LOG_EVENTS)
    return begun


def start_fixture(run, project, selection):
    """Opens `project` (SNAP_PROJECT or BORDER_PROJECT) and leaves what start_canvas leaves: the pointer and event logs on,
    `selection`, nothing focused, an empty toast."""
    run.wait_until(PIECES_DRAWN, arg=run.js(project))
    run.js(LOG_POINTER)
    run.js(LOG_EVENTS)
    run.js(SET_SELECTION, selection)
    run.js(NOTHING_FOCUSED)


def after_seen(run, event_type, act, count=1):
    """Does `act`, then waits until the page has seen `count` more events of `event_type`."""
    seen = run.js(EVENTS_SEEN, event_type)
    act()
    run.wait_until(EVENTS_SEEN_REACH, arg=[event_type, seen + count])


def press_key(run, keys):
    """Presses `keys` (Playwright key names joined by +) and waits until the page has seen each keydown."""
    after_seen(run, "keydown", lambda: press(run, keys), count=keys.count("+") + 1)


def blur_window(run):
    run.js(BLUR_WINDOW)


def client_at(run, point):
    return run.js(CLIENT_AT, point)


def drawn_now(run):
    """What the canvas shows right now: the pieces drawn away from their quilt places, and the selection."""
    return {"elsewhere": drawn_elsewhere(run.js(DRAWN)), "selection": run.js(SELECTION)}


def check_put_back(run, name, places, interrupted, selection=None):
    """`interrupted` is drawn_now() read just after a drag was interrupted: no piece was drawn away from the quilt then,
    and the selection was `selection` when one is given. Now that the gesture is over, no piece has moved from `places`
    and there is no undo step."""
    after, now = run.js(PIECES), run.js(PLACES)
    moved = {i: now["at"].get(i) for i, at in places["at"].items() if now["at"].get(i) != at}
    run.check(name, not interrupted["elsewhere"] and (selection is None or interrupted["selection"] == selection)
              and not moved and not after["canUndo"], interrupted=interrupted, moved=moved, canUndo=after["canUndo"])


def drag_sq1_partway(run):
    """Presses sq1 and makes three moves, the button held. Returns where the press was. Raises unless the drag has
    drawn a piece away, so a check after it cannot pass on a drag that never started."""
    origin = piece_middle(run, "sq1")
    press_at(run, origin)
    move_through(run, origin, MOVES)
    if not drawn_now(run)["elsewhere"]:
        raise AssertionError("drag_sq1_partway: no piece drawn away, so the drag never started")
    return origin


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


def open_touch_app(run):
    """Open a touch-capable page and attach its gesture driver."""
    context = run.new_context(has_touch=True)
    run.open_app(context)
    return Fingers(run, context.new_cdp_session(run.page))
