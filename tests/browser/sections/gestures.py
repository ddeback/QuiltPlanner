"""Section gestures: move and rotate-handle drags, keys pressed partway through one, and the print scale slider.

SHAPES_PROJECT with snapping off, so a drag moves the pieces by exactly the pointer's distance. Every drag is made
with the mouse, as a quilter makes it: pressed, moved in steps, released. Distances are in screen pixels.
"""
import math

from sections.fabric import LOOKS, SLIDE, check_looks, lock, start_fabric
from sections.pieces import PIECE_COUNT_IS, PIECES, check_one_undo, press
from sections.shapes import LOCKED_IS, open_shapes_project
from sections.transforms import PLACES, check_transformed, set_box

NAME = "gestures"
PHONE = False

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
TURNED = """([ids, deg]) => { const change = Q.quiltEdits.rotate(Q.store.state, ids, deg);
  return Object.fromEntries(Q.layout.view(change.tree, Q.store.state.shapes).pieces.filter((p) => ids.includes(p.id))
    .map((p) => [p.id, [p.x, p.y, p.rotation, p.flipX, p.flipY, p.scale]])); }"""


def start_gestures(run, selection):
    open_shapes_project(run)
    run.js(SNAPPING_OFF)
    run.wait_until(SNAPPING_IS_OFF)
    run.js(LOG_POINTER)
    run.js("(ids) => Q.editor.setSelection(ids)", selection)
    run.js("() => { document.activeElement && document.activeElement.blur(); document.querySelector('#toast').textContent = ''; }")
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


def release(run):
    """Lets go of the button and waits until the page has seen it."""
    ups = run.js("() => checkPointer.ups")
    run.page.mouse.up()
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


def gestures_move(run):
    start, places = start_gestures(run, [])
    expected = run.js(MOVED_BY, [["sq0"], 60, 30])
    drawn_before = run.js(DRAWN)
    origin = piece_middle(run, "sq0")
    press_at(run, origin)
    move_through(run, origin, [(20, 10), (40, 20), (60, 30)])
    mid, drawn = run.js(PIECES), run.js(DRAWN)
    run.check("gestures: partway through a move drag the quilt is unchanged, while the piece is drawn moved",
              mid["snapshot"] == start["snapshot"] and drawn["sq0"]["drawn"] != drawn_before["sq0"]["drawn"],
              quilt_unchanged=mid["snapshot"] == start["snapshot"], drawn_before=drawn_before["sq0"]["drawn"], drawn=drawn["sq0"]["drawn"])
    release(run)
    check_transformed(run, "gestures: on release (snapping off) the piece has moved by the drag's distance, as moveBy gives",
                      {**start, "selection": ["sq0"]}, places, expected)


def gestures_undo_mid_drag(run):
    """Review B: today the moves after the Ctrl+Z draw the piece where the quilt no longer has it. sq3 is the
    rightmost piece, so after its first drag nothing is drawn over it."""
    start, _ = start_gestures(run, [])
    origin = piece_middle(run, "sq3")
    press_at(run, origin)
    move_through(run, origin, [(30, 0), (60, 0)])
    release(run)  # the undo step Ctrl+Z takes back below
    moved = piece_middle(run, "sq3")
    press_at(run, moved)
    move_through(run, moved, [(10, 20), (20, 40), (30, 60)])
    press(run, "Control+z")
    move_through(run, moved, [(40, 80), (50, 100), (60, 120)])
    release(run)
    after, drawn = run.js(PIECES), run.js(DRAWN)
    run.check("gestures: Ctrl+Z partway through a drag takes back the last move; the moves after it and the release apply "
              "nothing, and the piece is drawn where the quilt has it",
              after["snapshot"] == start["snapshot"] and not after["canUndo"] and not drawn_elsewhere(drawn),
              quilt_as_at_start=after["snapshot"] == start["snapshot"], canUndo=after["canUndo"], elsewhere=drawn_elsewhere(drawn))


def gestures_no_step(run):
    start, _ = start_gestures(run, ["sq2"])
    press_at(run, piece_middle(run, "sq2"))
    release(run)
    after = run.js(PIECES)
    run.check("gestures: a click on a selected piece without moving makes no undo step",
              after["snapshot"] == start["snapshot"] and not after["canUndo"] and after["selection"] == ["sq2"],
              canUndo=after["canUndo"], selection=after["selection"])
    centre, radius = press_rotate_handle(run)
    turn_through(run, centre, radius, [45, 90, 45, 0])
    release(run)
    after, drawn = run.js(PIECES), run.js(DRAWN)
    run.check("gestures: a rotate-handle drag that ends back at 0° makes no undo step",
              after["snapshot"] == start["snapshot"] and not after["canUndo"] and not drawn_elsewhere(drawn),
              canUndo=after["canUndo"], elsewhere=drawn_elsewhere(drawn))


def gestures_lock_mid_drag(run):
    start, _ = start_gestures(run, [])
    origin = piece_middle(run, "sq1")
    press_at(run, origin)
    move_through(run, origin, [(20, 10), (40, 20), (60, 30)])
    press(run, "l")
    release(run)
    run.wait_until(LOCKED_IS, arg=True)
    after, drawn = run.js(PIECES), run.js(DRAWN)
    locked = run.js("() => Q.store.state.locked")
    run.check("locked: L partway through a drag locks the layout, and the release moves nothing",
              locked and after["snapshot"] == start["snapshot"] and not after["canUndo"] and not drawn_elsewhere(drawn),
              locked=locked, quilt_as_at_start=after["snapshot"] == start["snapshot"], canUndo=after["canUndo"],
              elsewhere=drawn_elsewhere(drawn))
    run.click("#btn-lock")
    run.wait_until(LOCKED_IS, arg=False)


def gestures_delete_mid_rotate(run):
    start, places = start_gestures(run, ["sq0", "sq1"])
    seen = len(run.record["console"])
    centre, radius = press_rotate_handle(run)
    turn_through(run, centre, radius, [15, 30, 45])
    press(run, "Delete")
    turn_through(run, centre, radius, [60, 75, 90])
    release(run)
    run.wait_until(PIECE_COUNT_IS, arg=start["count"] - 2)
    after, now, errors = run.js(PIECES), run.js(PLACES), run.record["console"][seen:]
    left = {i: at for i, at in places["at"].items() if i not in ("sq0", "sq1")}
    run.check("gestures: Delete partway through a rotate-handle drag takes the pieces off; the moves after it and the release "
              "turn nothing and raise no error",
              not errors and now["at"] == left and after["canUndo"], errors=errors, pieces=now["at"], canUndo=after["canUndo"])
    check_one_undo(run, "gestures: one undo brings the deleted pieces back, unturned", start)


def gestures_quarter_turn(run):
    start, places = start_gestures(run, ["h0", "h1"])
    expected = run.js(TURNED, [["h0", "h1"], 90])
    centre, radius = press_rotate_handle(run)
    turn_through(run, centre, radius, [30, 60, 90])
    release(run)
    check_transformed(run, "gestures: the rotate handle dragged a quarter turn turns the group to rotation 90, as rotate gives",
                      start, places, expected)


# The project reopened with sq2 stored at -90°, as a file can hold it: the store keeps a finite angle as given.
SQ2_AT_MINUS_90 = """() => { const data = JSON.parse(Q.store.exportProjectFile());
  data.layout.centre.pieces.find((p) => p.id === 'sq2').rotation = -90; Q.store.importProjectFile(JSON.stringify(data)); }"""
SQ2_IS_AT_MINUS_90 = "() => Q.store.state.pieces.find((p) => p.id === 'sq2').rotation === -90"


def gestures_angle_label(run):
    """A rotate-handle drag held at 0° labels one piece with its own angle, brought into 0 up to 360."""
    start_gestures(run, [])
    run.js(SQ2_AT_MINUS_90)
    run.wait_until(SQ2_IS_AT_MINUS_90)
    run.js("(ids) => Q.editor.setSelection(ids)", ["sq2"])
    start = run.js(PIECES)
    centre, radius = press_rotate_handle(run)
    turn_through(run, centre, radius, [3])  # under 7.5°, so the drag snaps to 0°
    label = run.js("() => { const t = document.querySelector('.angle-label'); return t && t.textContent; }")
    release(run)
    after = run.js(PIECES)
    run.check("gestures: a rotate-handle drag held at 0° on one piece stored at -90° labels it 270°, and applies nothing",
              label == "270°" and after["snapshot"] == start["snapshot"] and not after["canUndo"], label=label,
              canUndo=after["canUndo"])


# The print slider moved and held: one input event, no change event. Letting go fires the change event.
SLIDE_HELD = """([slider, value]) => { const s = document.querySelector('#inspector ' + slider);
  s.value = value;
  s.dispatchEvent(new Event('input', { bubbles: true })); }"""
LET_GO = """(slider) => document.querySelector('#inspector ' + slider).dispatchEvent(new Event('change', { bubbles: true }))"""

# The width the canvas draws a piece's print at: the fabric's 6″ times the print scale.
PRINT_WIDTH = """(id) => document.querySelector(`#pf-${id}`).getAttribute('width')"""
PRINT_REDRAWN = """([id, before]) => document.querySelector(`#pf-${id}`).getAttribute('width') !== before"""
SLIDER_LABEL = """(slider) => document.querySelector('#inspector ' + slider).previousElementSibling.textContent"""

# FABRIC_PROJECT's f0 with its print scale set to 150%: the print, its placement otherwise as it was.
F0_AT_150 = {"f0": ["print", {"zoom": 1.5, "rotation": 30, "offsetX": 1, "offsetY": -1}]}


def gestures_print_slider(run):
    start, looks = start_fabric(run, ["f0"])
    width_before = run.js(PRINT_WIDTH, "f0")
    run.js(SLIDE_HELD, ["#s-zoom", 1.5])
    run.wait_until(PRINT_REDRAWN, arg=["f0", width_before])
    held, width, label = run.js(PIECES), run.js(PRINT_WIDTH, "f0"), run.js(SLIDER_LABEL, "#s-zoom")
    run.check("gestures: the print scale slider moved and held leaves the quilt as it was, and redraws the print at the new scale",
              held["snapshot"] == start["snapshot"] and not held["canUndo"] and [width_before, width, label] == ["12", "9", "150%"],
              quilt_unchanged=held["snapshot"] == start["snapshot"], stored=run.js(LOOKS)["f0"], canUndo=held["canUndo"],
              width=[width_before, width], label=label)
    run.js(LET_GO, "#s-zoom")
    check_looks(run, "gestures: letting go of the print scale slider applies the scale it shows", start, looks, F0_AT_150)


def gestures_print_slider_locked(run):
    start, looks = start_fabric(run, ["f0"])
    lock(run)
    run.js(SLIDE, ["#s-zoom", 1.5])
    check_looks(run, "locked: the print scale slider still applies", start, looks, F0_AT_150, locked=True)
    lock(run)  # unlocks


def gestures_print_slider_after_no_change(run):
    """Typing 360 in the angle box of a piece at 0° changes nothing, so no notice rebuilds the panel: the print
    sliders bound before it must still change the quilt."""
    start, looks = start_fabric(run, ["f0"])
    set_box(run, "#s-angle", 360)
    run.js(SLIDE, ["#s-zoom", 1.5])
    check_looks(run, "gestures: after 360 is typed in the angle box of a piece at 0°, the print scale slider still applies",
                start, looks, F0_AT_150)


def run(run):
    run.open_app()
    gestures_move(run)
    gestures_undo_mid_drag(run)
    gestures_no_step(run)
    gestures_lock_mid_drag(run)
    gestures_delete_mid_rotate(run)
    gestures_quarter_turn(run)
    gestures_angle_label(run)
    gestures_print_slider(run)
    gestures_print_slider_locked(run)
    gestures_print_slider_after_no_change(run)
