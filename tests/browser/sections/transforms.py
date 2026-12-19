"""Section transforms: turning, mirroring, sizing, placing, nudging and reordering the selection, and the lock.

SHAPES_PROJECT with t45, whose box runs from (17.8787, 17.8787) to (22.1213, 20). The expected places below are
today's editor's formulas worked by hand: a group turns about the middle of its box, a flip mirrors about it.
"""
from sections.pieces import LOG_NOTICES, PIECES, check_one_undo, press
from sections.shapes import LOCK_TOAST, LOCKED_IS, TOAST_IS, open_shapes_project

NAME = "transforms"
PHONE = False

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


def run(run):
    run.open_app()
    transforms_rotate(run)
    transforms_flip(run)
    transforms_boxes(run)
    transforms_nudge(run)
    transforms_order(run)
    transforms_locked(run)
    transforms_set_rotation_nothing_selected(run)
