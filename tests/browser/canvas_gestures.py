"""Pointer and touch gestures, transformations and fabric sliders."""

from canvas_driver import (DRAWN, EMPTY, MOVED_BY, MOVES, PRINT_REDRAWN, PRINT_WIDTH, VIEW, blur_window,
                           check_put_back, client_at, drawn_elsewhere, drawn_now, move_through, open_touch_app,
                           piece_middle, press_at, press_rotate_handle, release, start_canvas, start_gestures,
                           turn_through)
from page_state import LOCKED_IS, PIECE_COUNT_IS, SET_SELECTION
from sections.editing import PIECES, PLACES, check_one_undo, check_transformed, press, set_box
from sections.fabric import LOOKS, SLIDE, check_looks, lock, start_fabric


TURNED = """([ids, deg]) => { const change = Q.quiltEdits.rotate(Q.store.state, ids, deg);
  return Object.fromEntries(Q.layout.view(change.tree, Q.store.state.shapes).pieces.filter((p) => ids.includes(p.id))
    .map((p) => [p.id, [p.x, p.y, p.rotation, p.flipX, p.flipY, p.scale]])); }"""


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
    run.js(SET_SELECTION, ["sq2"])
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


def run_gestures(run):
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
# A finger put down at client (x, y) whose lift is lost: a touch pointerdown on the canvas for pointer 99, which no
# device has, so the canvas's setPointerCapture is stubbed for that one event (it throws for an unknown pointer).
LOST_FINGER_DOWN = """([x, y]) => { const svg = document.querySelector('.quilt-canvas');
  svg.setPointerCapture = () => {};
  try {
    svg.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 99, pointerType: 'touch', button: 0, clientX: x, clientY: y,
      bubbles: true }));
  } finally { delete svg.setPointerCapture; } }"""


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


def touch_pinch(run, fingers):
    start_canvas(run, ["sq1"])
    before = run.js(VIEW)
    fixed = client_at(run, [14, 16])
    moving = [fixed[0] + 60, fixed[1]]
    fingers.put_down(fixed)
    fingers.put_down(moving)
    fingers.slide(moving, [(30, 0), (60, 0)])
    fingers.lift_all()
    after, still = run.js(VIEW), client_at(run, [14, 16])
    run.check("touch: doubling the distance between fingers doubles zoom about the stationary finger",
              abs(after["scale"] / before["scale"] - 2) < 0.001 and abs(still[0] - fixed[0]) <= 1
              and abs(still[1] - fixed[1]) <= 1 and drawn_now(run)["selection"] == ["sq1"],
              before=before, after=after, fixed=fixed, still=still)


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


def run_touch(run):
    fingers = open_touch_app(run)
    touch_cancel(run, fingers)
    touch_second_finger(run, fingers)
    touch_pinch(run, fingers)
    touch_blur(run, fingers)
    touch_blur_forgets_lost_finger(run, fingers)
