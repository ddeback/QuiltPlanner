"""Canvas interruptions, selection, snapping and test group registration."""

import json

from canvas_driver import (DRAWN, EMPTY, LOG_EVENTS, LOG_POINTER, MARQUEE_SHOWN, MIDDLE, MOVED_BY, PIECES_DRAWN,
                           SELECTION, SNAP_PROJECT, VIEW, after_seen,
                           blur_window, check_put_back, client_at, drag_sq1_partway, drawn_now, move_through,
                           piece_middle, press_at, press_key, press_rotate_handle, release, start_canvas,
                           start_fixture, turn_through)
from canvas_gestures import LOST_FINGER_DOWN, run_gestures, run_touch
from canvas_rendering import check_rendering
from page_state import CAN_PAN, CAN_UNDO, FINISH_READ, NAME_IS, PIECE_COUNT_IS, SET_SELECTION, TWO_FRAMES
from sections.block_library import FILE, open_library
from sections.editing import NEW_PIECES, PIECES, PLACES, START_IDS
from sections.files_and_storage import hold_open


NAME = "canvas"
PHONE = False
PANNING = "() => document.querySelector('#stage').classList.contains('panning')"
# Escape held down: the key's auto-repeat, which Playwright's keyboard does not send.
ESCAPE_REPEAT = """() => document.querySelector('.quilt-canvas')
  .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', repeat: true, bubbles: true }))"""
# The mouse pointer, as the page knows it, for events dispatched to the canvas in its name.
MOUSE_POINTER = {"pointerId": 1, "pointerType": "mouse", "isPrimary": True}
# A 12″ quilt of four 6″ blocks b0..b3 (b0 and b1 on top), snapping off, then given a 3″ border through the app's own
# change: an 18″ quilt, the blocks 3″ in, a strip on each side (the left and right ones turned 90°). Fitted to the stage.
BORDER_PROJECT = """() => {
  const square = { id: 'six', name: 'Square 6', type: 'square', params: { size: 6 }, points: Q.geo.buildShape('square', { size: 6 }) };
  const piece = (id, x, y) => ({ id, shapeId: 'six', x, y, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: 'white', fill: {} });
  Q.store.importProjectFile(JSON.stringify({ app: 'quilt-designer', version: 3, name: 'Border check',
    quilt: { gridSize: 1, snapGrid: false, snapPieces: false }, shapes: [square],
    fabrics: [{ id: 'white', name: 'White', kind: 'color', color: '#ffffff' }], blocks: [],
    layout: { centre: { width: 12, height: 12, pieces: [piece('b0', 3, 3), piece('b1', 9, 3), piece('b2', 3, 9), piece('b3', 9, 9)], grids: [] }, borders: [] },
    order: ['b0', 'b1', 'b2', 'b3'] }));
  const result = Q.quiltEdits.applyChange(Q.borders.addBorder(Q.store.state, { width: 3, fabricId: null }, Q.store.uid));
  if (!result.applied) throw new Error('BORDER_PROJECT: the border was not applied');
  Q.editor.fit();
  return Q.store.state.pieces.length;
}"""
# While installed, window.worldPointCalls counts the calls to Q.geo.pieceWorldPoints (the editor's one way to an outline).
COUNT_WORLD_POINTS = """() => { window.worldPointCalls = 0; window.worldPointsOriginal = Q.geo.pieceWorldPoints;
  Q.geo.pieceWorldPoints = (...args) => { window.worldPointCalls += 1; return window.worldPointsOriginal(...args); }; }"""
STOP_COUNTING = "() => { Q.geo.pieceWorldPoints = window.worldPointsOriginal; }"
WORLD_POINT_CALLS = "() => window.worldPointCalls"
# Where `static` is now, after a change that moves it 3″ right.
NUDGE_STATIC = """() => { const result = Q.quiltEdits.applyChange(Q.quiltEdits.moveBy(Q.store.state, ['static'], 3, 0));
  return { applied: result.applied, x: Q.store.state.pieces.find((p) => p.id === 'static').x }; }"""
STATIC_X = "() => Q.store.state.pieces.find((p) => p.id === 'static').x"
# SNAP_PROJECT's 121 squares: 484 corners, more than the 400 the editor at 62ccf22 kept for snapping, so it used every
# second one and left out the group's top-right corner (13, 2), whose nearest neighbour is static's corner (14, 2).
BIG_GROUP = [f"g{c}-{r}" for c in range(2, 13) for r in range(2, 13)]
# SNAP_PROJECT reopened snapping to a 0.5″ grid and not to pieces.
GRID_SNAP_PROJECT = f"""() => {{ const count = ({SNAP_PROJECT})();
  const data = JSON.parse(Q.store.exportProjectFile());
  Object.assign(data.quilt, {{ snapPieces: false, snapGrid: true, snapStep: 0.5 }});
  Q.store.importProjectFile(JSON.stringify(data));
  return count; }}"""
SNAP_DOT = """() => { const dot = document.querySelector('.overlay .snap-dot');
  return dot && [+dot.getAttribute('cx'), +dot.getAttribute('cy')]; }"""
PLACE_OF = "(id) => { const p = Q.store.state.pieces.find((q) => q.id === id); return [p.x, p.y]; }"
# Read the centres of the rendered rectangles in quilt inches, including any parent transforms.
DRAWN_CENTRES = """() => {
  const toQuilt = document.querySelector('.quilt-canvas').getScreenCTM().inverse();
  return Object.fromEntries([...document.querySelectorAll('#stage .piece')].map(node => {
    const r = node.getBoundingClientRect();
    const p = new DOMPoint(r.left + r.width / 2, r.top + r.height / 2).matrixTransform(toQuilt);
    return [node.dataset.id, [+p.x.toFixed(4), +p.y.toFixed(4)]];
  }));
}"""

# Two 12″ cells. Reopening gives each gesture a clean history.
BLOCK_PROJECT = """kind => {
  const { store, quiltEdits, blocks, gridEdits, blockLibrary, sampleQuiltFiles } = Q;
  const library = blockLibrary.samples(sampleQuiltFiles), entry = slug => library.find(e => e.slug === slug);
  const apply = change => {
    const result = quiltEdits.applyChange(change);
    if (!result.applied) throw new Error(result.message || result.reason);
  };
  store.importProjectFile(blockLibrary.toFile(entry('nine-patch')));
  const s = store.state, grid = s.layout.centre.grids[0].id;
  if (kind !== 'single') {
    apply(blocks.changeBlocks(s, grid, { across: 2, down: 1 }, store.uid));
    if (kind !== 'shared') apply(gridEdits.place(s, grid, 1, entry('log-cabin'), store.uid));
    if (kind === 'loose') apply(quiltEdits.unlinkPieces(s, s.order, store.uid));
    if (kind === 'mixed')
      apply(quiltEdits.unlinkPieces(s, s.pieces.filter(p => p.origin.cell === 0).map(p => p.id), store.uid));
  }
  store.importProjectFile(store.exportProjectFile());
  Q.editor.fit();
  return JSON.parse(store.exportProjectFile());
}"""
SAVE_AND_LOAD = """async () => {
  const saved = await Q.store.saveNow();
  await Q.store.load();
  return saved.ok;
}"""


def canvas_open_during_drag(run):
    page = run.open_app()
    outgoing, incoming = run.js(BLOCK_PROJECT, "single"), run.js(BLOCK_PROJECT, "linked")
    for quilt, colour, value in [(outgoing, "Red", "#ff0000"), (incoming, "Green", "#008000")]:
        quilt["name"] = colour
        next(f for f in quilt["fabrics"] if f["id"] == "fabric-cream").update(name=colour, color=value)
    target = incoming["order"][0]
    run.js("""() => {
      for (const type of ['dragstart', 'drop'])
        document.addEventListener(type, () => dragEvents.push([type, Q.store.state.name]));
    }""")
    for kind, selector in [("fabric", '[data-fabric-id="fabric-cream"]'), ("shape", '[data-shape-id="shape-square-4"]')]:
        run.js("data => Q.store.importProjectFile(JSON.stringify(data))", outgoing)
        run.click(f"#tab-{kind}s")
        hold_open(run, json.dumps(incoming).encode(), "text")
        for source in ("Red", "Green"):
            run.js("() => { window.dragEvents = []; }")
            x, y = run.js(MIDDLE, selector)
            press_at(run, [x, y])
            page.mouse.move(x + 80, y + 5, steps=4)
            if source == "Red":
                run.js(FINISH_READ, False)
                run.wait_until(NAME_IS, arg="Green")
            before, drawing = run.js(FILE), run.js(DRAWN)
            page.mouse.move(*piece_middle(run, target), steps=5)
            page.mouse.up()
            run.js(TWO_FRAMES)
            events, after = run.js("() => dragEvents"), run.js(FILE)
            dropped = events == [["dragstart", source], ["drop", "Green"]]
            if source == "Red":
                unchanged = after == before and run.js(DRAWN) == drawing and not run.js(SELECTION)
                clean = run.js("() => !Q.store.canUndo() && !Q.store.canRedo()")
                saved = run.js(SAVE_AND_LOAD) and run.js(FILE) == before
                run.check(f"canvas: Open retires an in-flight native {kind} drag despite reused IDs",
                          dropped and unchanged and clean and saved, events=events, unchanged=unchanged, clean=clean, saved=saved)
                # Exercise a fresh drag independently, even if the stale drop changed the project.
                run.js("text => Q.store.importProjectFile(text)", before)
            else:
                applied = (run.js("() => Q.store.state.pieces[0].fabricId") == "fabric-cream" if kind == "fabric"
                           else run.js(PIECE_COUNT_IS, 19))
                run.check(f"canvas: a new native {kind} drag after Open still applies",
                          dropped and applied and after != before and run.js(CAN_UNDO), events=events)

    outgoing["locked"] = True
    run.js("data => Q.store.importProjectFile(JSON.stringify(data))", outgoing)
    hold_open(run, json.dumps(incoming).encode(), "text")
    page.mouse.click(*piece_middle(run, target))
    press_at(run, piece_middle(run, target))
    started = run.js("() => Q.editor.isDragging() && Q.editor.selection.size === 9")
    run.js(FINISH_READ, False)
    run.wait_until(NAME_IS, arg="Green")
    ended = run.js("() => !Q.editor.isDragging()")
    page.mouse.up()
    run.check("canvas: Open retires a locked second press before it can select a reused patch ID",
              started and ended and not run.js(SELECTION) and not run.js(CAN_UNDO))

    run.js("data => Q.store.importProjectFile(JSON.stringify(data))", outgoing)
    hold_open(run, json.dumps(incoming).encode(), "text")
    press_at(run, client_at(run, [-0.25, -0.25]))
    page.mouse.move(*piece_middle(run, target))
    started = run.js(MARQUEE_SHOWN) and len(run.js(SELECTION)) == 9
    run.js(FINISH_READ, False)
    run.wait_until(NAME_IS, arg="Green")
    page.mouse.move(*piece_middle(run, target))
    page.mouse.up()
    run.check("canvas: Open retires the outgoing selection box and its pending moves",
              started and not run.js(SELECTION) and not run.js(MARQUEE_SHOWN))

    run.js(LOST_FINGER_DOWN, client_at(run, [5, 5]))
    run.js("data => Q.store.importProjectFile(JSON.stringify(data))", outgoing)
    press_at(run, client_at(run, [-0.25, -0.25]))
    page.mouse.move(*piece_middle(run, target))
    page.locator(".quilt-canvas").dispatch_event("pointerup", {"pointerType": "touch", "pointerId": 99})
    continued = run.js(MARQUEE_SHOWN)
    page.mouse.up()
    run.check("canvas: a finger lifted after Open cannot release the new selection box",
              continued and len(run.js(SELECTION)) == 9 and not run.js(MARQUEE_SHOWN))


def canvas_rotations(run):
    run.open_app()
    run.js(LOG_POINTER)
    for kind in ("linked", "mixed", "loose"):
        project = run.js(BLOCK_PROJECT, kind)
        run.js(SET_SELECTION, project["order"])
        original, before = run.js(FILE), run.js(DRAWN_CENTRES)
        # Linked copies stay in their own cell. Loose patches turn around the entire selection.
        expected = {}
        for patch, (x, y) in before.items():
            linked = kind == "linked" or (kind == "mixed" and x > 12)
            pivot = (6 if x < 12 else 18) if linked else 12
            expected[patch] = [2 * pivot - x, 12 - y]
        centre, radius = press_rotate_handle(run)
        turn_through(run, centre, radius, [90, 180])
        run.js(TWO_FRAMES)
        preview = run.js(DRAWN_CENTRES)
        pending = run.js(FILE) == original and not run.js(CAN_UNDO)
        release(run)
        released, edited = run.js(DRAWN_CENTRES), run.js(FILE)
        undone = run.js("() => Q.store.undo().applied") and run.js(FILE) == original and run.js(DRAWN_CENTRES) == before
        redone = run.js("() => Q.store.redo().applied") and run.js(FILE) == edited and run.js(DRAWN_CENTRES) == expected
        reopened = run.js(SAVE_AND_LOAD) and run.js(FILE) == edited and run.js(DRAWN_CENTRES) == expected
        run.check(f"canvas: {kind} half-turn previews all 18 centres through release, Undo, Redo and reload",
                  len(before) == 18 and pending and preview == released == expected and undone and redone and reopened,
                  mismatches=[i for i in expected if not preview[i] == released[i] == expected[i]],
                  pending=pending, undone=undone, redone=redone, reopened=reopened)

    shared = run.js(BLOCK_PROJECT, "shared")
    cells = shared["layout"]["centre"]["grids"][0]["cells"]
    run.js(SET_SELECTION, list(cells[0]["ids"].values()))
    original = run.js(DRAWN)
    centre, radius = press_rotate_handle(run)
    turn_through(run, centre, radius, [90, 45])
    run.js(TWO_FRAMES)
    refused = run.js(DRAWN)
    release(run)
    run.check("canvas: an invalid turn restores the original cell on preview and release",
              refused == original == run.js(DRAWN) and not run.js(CAN_UNDO) and "grid" in run.toast())

    centre, radius = press_rotate_handle(run)
    turn_through(run, centre, radius, [90])
    run.js(TWO_FRAMES)
    turning = run.js(DRAWN) != original
    run.js("() => Q.store.rename('Revised')")
    release(run)
    preserved = run.js(DRAWN) == original and run.js(NAME_IS, "Revised")
    run.check("canvas: a revision change retires the preview instead of rebuilding a turn on release",
              turning and preserved and run.js("() => Q.store.undo().applied && !Q.store.canUndo()"))

    first, second = [cell["ids"]["p5"] for cell in cells]
    run.js("data => Q.store.importProjectFile(JSON.stringify(data))", shared)
    run.js(SET_SELECTION, [first])
    original = run.js(DRAWN)
    for cancel in (True, False):
        centre, radius = press_rotate_handle(run)
        turn_through(run, centre, radius, [45])
        run.js(TWO_FRAMES)
        preview = drawn_now(run)
        if cancel:
            run.page.keyboard.press("Escape")
        release(run)
        result = run.js(DRAWN)
        matches = result == original if cancel else all(result[i]["drawn"] == d["drawn"] for i, d in preview["elsewhere"].items())
        action = "Escape" if cancel else "release"
        run.check(f"canvas: turning one linked centre previews both copies before {action}",
                  preview["selection"] == [first] and set(preview["elsewhere"]) == {first, second}
                  and matches and run.js(CAN_UNDO) != cancel, preview=preview)


def drag_one_inch_right(run, piece_id):
    origin, scale = piece_middle(run, piece_id), run.js(VIEW)["scale"]
    press_at(run, origin)
    move_through(run, origin, [(scale / 2, 0), (scale, 0)])
    run.js(TWO_FRAMES)
    return run.js(DRAWN_CENTRES)


def cancel_linked_drag(run, piece_id, selection, project):
    before = run.js(DRAWN_CENTRES)
    preview = drag_one_inch_right(run, piece_id)
    press_key(run, "Escape")
    cancelled = run.js(DRAWN_CENTRES)
    release(run)
    restored = run.js("() => JSON.parse(Q.store.exportProjectFile())") == project
    run.check(f"canvas: Escape restores both linked blocks after a drag with {len(selection)} selected",
              preview != before and cancelled == run.js(DRAWN_CENTRES) == before
              and set(run.js(SELECTION)) == set(selection) and restored,
              moved=[i for i in before if preview[i] != before[i]],
              still_away=[i for i in before if cancelled[i] != before[i]], restored=restored)
    return before, preview


def canvas_linked_drag(run):
    run.js(LOG_POINTER)
    run.js(LOG_EVENTS)
    open_library(run)
    for selector in ("[data-block=nine-patch]", "#bl-place", "#paste-apply"):
        run.click(selector)
    press_key(run, "Control+d")
    run.wait_until(PIECES_DRAWN, arg=18)
    project = run.js("() => JSON.parse(Q.store.exportProjectFile())")
    grids = project["layout"]["centre"]["grids"]
    first, second = [g["cells"][0]["ids"] for g in grids]
    original, duplicate = first["p5"], second["p5"]
    run.page.mouse.click(*piece_middle(run, duplicate))
    before, preview = cancel_linked_drag(run, duplicate, [duplicate], project)
    run.check("canvas: dragging the duplicate centre also previews the unselected original",
              before[original] == [6, 6] and before[duplicate] == [18, 6]
              and preview == {**before, original: [7, 6], duplicate: [19, 6]},
              original=preview[original], duplicate=preview[duplicate])

    run.page.keyboard.down("Shift")
    try:
        run.page.mouse.click(*piece_middle(run, original))
    finally:
        run.page.keyboard.up("Shift")
    selection = [duplicate, *first.values()]
    cancel_linked_drag(run, original, selection, project)
    # The whole first grid moves right. The edit to the second centre also
    # moves the shared part one inch along the first copy's local x axis.
    for turn, (dx, dy) in enumerate([(1, 0), (0, 1), (-1, 0), (0, -1)]):
        for flip in (1, -1):
            if turn or flip == -1:
                grids[0]["cells"][0]["copy"].update(rotation=90 * turn, flipX=flip)
                run.js("data => Q.store.importProjectFile(JSON.stringify(data))", project)
                run.js(SET_SELECTION, selection)
            selected = run.js(SELECTION)
            before = run.js(DRAWN_CENTRES)
            expected = {i: [x + (i in selection), y] for i, (x, y) in before.items()}
            expected[original] = [7 + flip * dx, 6 + flip * dy]
            preview = drag_one_inch_right(run, original)
            release(run)
            released = run.js(DRAWN_CENTRES)
            stored = {i: at[:2] for i, at in run.js(PLACES)["at"].items()}
            pose = f"{90 * turn}°" + (" mirrored" if flip == -1 else "")
            run.check(f"canvas: a whole Nine Patch plus a linked centre previews the release at {pose}",
                      set(selected) == set(selection) and len(selection) == 10 and len(before) == 18
                      and preview == released == stored == expected,
                      original=[before[original], preview[original], released[original], expected[original]],
                      mismatches=[i for i in expected if not preview[i] == released[i] == stored[i] == expected[i]])


def canvas_escape_move(run):
    _, places = start_canvas(run, [])
    origin = drag_sq1_partway(run)
    press_key(run, "Escape")
    interrupted = drawn_now(run)
    move_through(run, origin, [(80, 40), (100, 50)])
    release(run)
    check_put_back(run, "canvas: Escape partway through a move drag draws the piece back and applies nothing", places,
                   interrupted, ["sq1"])


def canvas_escape_rotate(run):
    _, places = start_canvas(run, ["sq0", "sq1"])
    seen = len(run.record["console"])
    centre, radius = press_rotate_handle(run)
    turn_through(run, centre, radius, [30, 60])
    press_key(run, "Escape")
    interrupted = drawn_now(run)
    turn_through(run, centre, radius, [30, 0])
    release(run)
    after, now, errors = run.js(PIECES), run.js(PLACES), run.record["console"][seen:]
    run.check("canvas: Escape partway through a rotate drag draws the pieces back; turning to 0° after it is quiet",
              not interrupted["elsewhere"] and now["at"] == places["at"] and not after["canUndo"] and not errors,
              interrupted=interrupted, turned={i: now["at"][i] for i in ("sq0", "sq1")}, canUndo=after["canUndo"],
              errors=errors)


def escape_box_onto_sq1(run):
    """Presses above the quilt, over sq1, and draws a box into sq1's middle, which takes in sq1 alone; presses Escape,
    then lets go. Returns the selection mid-box, after Escape and after the release."""
    end = piece_middle(run, "sq1")
    origin = [end[0] + 8, client_at(run, [0, 0])[1] - 12]
    dx, dy = end[0] - origin[0], end[1] - origin[1]
    press_at(run, origin)
    move_through(run, origin, [(dx / 2, dy / 2), (dx, dy)])
    boxed = run.js(SELECTION)
    press_key(run, "Escape")
    escaped = run.js(SELECTION)
    release(run)
    return [boxed, escaped, run.js(SELECTION)]


def canvas_escape_box(run):
    start_canvas(run, ["sq0"])
    plain = escape_box_onto_sq1(run)
    start_canvas(run, ["sq0"])
    run.page.keyboard.down("Shift")
    try:
        shifted = escape_box_onto_sq1(run)
    finally:
        run.page.keyboard.up("Shift")
    run.check("canvas: Escape partway through a box puts the selection back",
              plain == [["sq1"], ["sq0"], ["sq0"]] and shifted == [["sq0", "sq1"], ["sq0"], ["sq0"]],
              plain_box_escape_release=plain, shift_box_escape_release=shifted)


def canvas_escape_pan(run):
    start_canvas(run, [])
    origin = client_at(run, EMPTY)
    run.page.mouse.move(*origin)
    run.page.mouse.down(button="right")
    before = run.js(VIEW)
    move_through(run, origin, [(-20, -10), (-40, -20)])
    panned = run.js(VIEW)
    press_key(run, "Escape")
    escaped = run.js(VIEW)
    move_through(run, origin, [(-60, -30), (-80, -40)])
    after, panning = run.js(VIEW), run.js(PANNING)
    release(run, "right")
    run.check("canvas: Escape partway through a pan stops it", panned != before and after == escaped and not panning,
              before=before, panned=panned, escaped=escaped, after=after, panning=panning)


def canvas_escape_held(run):
    start_canvas(run, [])
    drag_sq1_partway(run)
    press_key(run, "Escape")
    run.js(ESCAPE_REPEAT)
    interrupted = drawn_now(run)
    release(run)
    after = run.js(PIECES)
    run.check("canvas: Escape held down partway through a move drag keeps the selection",
              interrupted["selection"] == ["sq1"] and not interrupted["elsewhere"] and not after["canUndo"],
              interrupted=interrupted, canUndo=after["canUndo"])


def canvas_escape_press_unmoved(run):
    """Guard (call 5): a press that has not moved yet counts as a drag, so Escape ends it and the release does nothing."""
    _, places = start_canvas(run, [])
    press_at(run, piece_middle(run, "sq1"))
    press_key(run, "Escape")
    escaped = drawn_now(run)
    release(run)
    released, now, pieces = drawn_now(run), run.js(PLACES), run.js(PIECES)
    run.check("canvas: Escape on a press that has not moved keeps the selection and the release does nothing",
              escaped == {"elsewhere": {}, "selection": ["sq1"]} and released == escaped and now["at"] == places["at"]
              and not pieces["canUndo"],
              escaped=escaped, released=released, unmoved=now["at"] == places["at"], canUndo=pieces["canUndo"])


def canvas_escape_box_unmoved(run):
    """Guard: Escape on a box press that has not moved puts back the selection the press cleared."""
    start_canvas(run, ["sq0"])
    press_at(run, client_at(run, EMPTY))
    pressed = run.js(SELECTION)
    press_key(run, "Escape")
    escaped = run.js(SELECTION)
    release(run)
    released = run.js(SELECTION)
    run.check("canvas: Escape on a box press that has not moved puts the selection back",
              escaped == ["sq0"] and released == ["sq0"], pressed=pressed, escaped=escaped, released=released)


def canvas_pointercancel(run):
    _, places = start_canvas(run, [])
    drag_sq1_partway(run)
    run.page.locator(".quilt-canvas").dispatch_event("pointercancel", MOUSE_POINTER)
    interrupted = drawn_now(run)
    release(run)
    check_put_back(run, "canvas: pointercancel partway through a move drag draws the piece back and applies nothing",
                   places, interrupted)


def canvas_blur_mouse_drag(run):
    """Guard (D3): a blur may come from Alt alone (Windows), so it leaves a mouse drag running."""
    _, places = start_canvas(run, [])
    expected = run.js(MOVED_BY, [["sq1"], 60, 30])
    origin = piece_middle(run, "sq1")
    press_at(run, origin)
    move_through(run, origin, [(20, 10), (40, 20)])
    blur_window(run)
    move_through(run, origin, [(60, 30)])
    release(run)
    after, moved = run.js(PIECES), run.js(PLACES)
    run.js("() => Q.store.undo()")
    undone, back = run.js(PIECES), run.js(PLACES)
    run.check("canvas: a window blur partway through a mouse move drag leaves it running",
              moved["at"] == {**places["at"], **expected} and after["canUndo"] and back["at"] == places["at"]
              and not undone["canUndo"],
              sq1=moved["at"]["sq1"], expected=expected["sq1"], canUndo=after["canUndo"],
              after_one_undo={"back": back["at"] == places["at"], "canUndo": undone["canUndo"]})


def canvas_button_up_elsewhere(run):
    _, places = start_canvas(run, [])
    origin = drag_sq1_partway(run)
    run.page.locator(".quilt-canvas").dispatch_event(
        "pointermove", {**MOUSE_POINTER, "buttons": 0, "clientX": origin[0] + 80, "clientY": origin[1] + 40})
    interrupted = drawn_now(run)
    move_through(run, origin, [(100, 50)])
    release(run)
    check_put_back(run, "canvas: a mouse drag whose button is up at the next move is cancelled", places, interrupted,
                   ["sq1"])


def canvas_blur_ends_space_pan(run):
    start_canvas(run, [])
    after_seen(run, "keydown", lambda: run.page.keyboard.down("Space"))
    try:
        can_pan_before = run.js(CAN_PAN)
        blur_window(run)
        can_pan = run.js(CAN_PAN)
        origin = client_at(run, EMPTY)
        before = run.js(VIEW)
        press_at(run, origin)
        move_through(run, origin, [(20, 15), (40, 30)])
        boxed = run.js(MARQUEE_SHOWN)
        release(run)
        after = run.js(VIEW)
    finally:
        run.page.keyboard.up("Space")
    run.check("canvas: a window blur ends Space-to-pan", can_pan_before and not can_pan and boxed and after == before,
              can_pan_before_blur=can_pan_before, can_pan_after_blur=can_pan, box_drawn=boxed, view_before=before,
              view_after=after)


def check_copy_mid_drag(run, name, keys):
    """Guard (D5): `keys` partway through a move drag of sq0 puts a copy of sq0 beside it, at (4.5, 1.5), and selects
    the copy, while sq0 is still drawn where the drag has it; the drag then goes on, and the release moves sq0 alone."""
    scale = run.js("() => Q.editor.view.scale")
    origin = piece_middle(run, "sq0")
    press_at(run, origin)
    move_through(run, origin, [(30, 0), (60, 0)])
    press_key(run, keys)
    run.wait_until(PIECE_COUNT_IS, arg=len(START_IDS) + 1)
    copies, selection, sq0 = run.js(NEW_PIECES, START_IDS), run.js(SELECTION), run.js(DRAWN)["sq0"]
    move_through(run, origin, [(90, 0)])
    release(run)
    after, now, kept = run.js(PIECES), run.js(PLACES), run.js(NEW_PIECES, START_IDS)
    want_x = round(1.5 + 90 / scale, 4)
    copy_at = [c["at"][1:3] for c in copies]
    run.check(name, copy_at == [[4.5, 1.5]] and selection == [copies[0]["id"]] and sq0["drawn"] != sq0["quilt"]
              and abs(now["at"]["sq0"][0] - want_x) < 1e-3 and [c["at"][1:3] for c in kept] == [[4.5, 1.5]]
              and after["canUndo"],
              scale=scale, copy_mid_drag=copy_at, selection_mid_drag=selection,
              sq0_drawn_away_mid_drag=sq0["drawn"] != sq0["quilt"], sq0_x=now["at"]["sq0"][0], want_x=want_x,
              copy_after=[c["at"][1:3] for c in kept], canUndo=after["canUndo"])


def canvas_duplicate_mid_drag(run):
    start_canvas(run, ["sq0"])
    check_copy_mid_drag(run, "canvas: Ctrl+D during a move drag", "Control+d")


def canvas_paste_mid_drag(run):
    start_canvas(run, ["sq0"])
    run.js("() => Q.editor.copySelected()")
    check_copy_mid_drag(run, "canvas: Ctrl+V during a move drag", "Control+v")


def draw_box_to(run, origin, end):
    """Presses at client point `origin` and moves to `end` in two steps, the button held."""
    dx, dy = end[0] - origin[0], end[1] - origin[1]
    press_at(run, origin)
    move_through(run, origin, [(dx / 2, dy / 2), (dx, dy)])


def boxed_selection(run, origin, end):
    """Draws a box from `origin` to `end`, reads the selection, lets go and reads it again. Returns [mid-box, released]."""
    draw_box_to(run, origin, end)
    mid = run.js(SELECTION)
    release(run)
    return [mid, run.js(SELECTION)]


def canvas_box_works_out_once(run):
    """D7: the outlines are worked out on the box's first move, then reused: pieceWorldPoints runs once per piece."""
    start_canvas(run, [])
    pieces = len(START_IDS)
    origin, steps = client_at(run, [20, 20]), [client_at(run, [w, w]) for w in (24, 28, 30)]
    run.js(COUNT_WORLD_POINTS)
    try:
        press_at(run, origin)
        after_press = run.js(WORLD_POINT_CALLS)
        move_through(run, origin, [(steps[0][0] - origin[0], steps[0][1] - origin[1])])
        after_first = run.js(WORLD_POINT_CALLS)
        move_through(run, origin, [(s[0] - origin[0], s[1] - origin[1]) for s in steps[1:]])
        after_third = run.js(WORLD_POINT_CALLS)
        selection = run.js(SELECTION)
        release(run)
    finally:
        run.js(STOP_COUNTING)
    run.check("canvas: a box drag works out each outline once",
              after_press == 0 and after_first == pieces and after_third == pieces and selection == [],
              pieces=pieces, after_press=after_press, after_first_move=after_first, after_third_move=after_third,
              selection=selection)


def canvas_box_from_above_a_border(run):
    """Guard (D7): a strip the box only crosses is not hit, so a box drawn in from outside a bordered quilt takes the
    blocks and leaves the border."""
    start_fixture(run, BORDER_PROJECT, [])
    origin = [client_at(run, [5, 0])[0], client_at(run, [0, 0])[1] - 10]
    boxed = boxed_selection(run, origin, client_at(run, [13, 5]))
    run.check("canvas: a box drawn in from above a bordered quilt selects the blocks, not the top border",
              boxed == [["b0", "b1"], ["b0", "b1"]], mid_box_and_released=boxed)


def canvas_box_from_beside_a_border(run):
    """Guard (D7): the same from the left, across a side border, which is a rectangle turned 90°."""
    start_fixture(run, BORDER_PROJECT, [])
    origin = [client_at(run, [0, 0])[0] - 10, client_at(run, [0, 5])[1]]
    boxed = boxed_selection(run, origin, client_at(run, [7, 13]))
    run.check("canvas: a box drawn in from the left of a bordered quilt selects the blocks, not the side border",
              boxed == [["b0", "b2"], ["b0", "b2"]], mid_box_and_released=boxed)


def canvas_box_across_a_strip(run):
    """Guard (D7): a box across the middle of a long strip, with no corner of the strip inside it, does not take it."""
    start_fixture(run, SNAP_PROJECT, [])
    boxed = boxed_selection(run, client_at(run, [10, 19]), client_at(run, [12, 23]))
    run.check("canvas: a box across the middle of a strip does not select it", boxed == [[], []], mid_box_and_released=boxed)


def canvas_box_shift_keeps_selection(run):
    """Guard: Shift keeps what was selected before the box."""
    start_fixture(run, SNAP_PROJECT, ["static"])
    run.page.keyboard.down("Shift")
    try:
        boxed = boxed_selection(run, client_at(run, [1.5, 1.5]), client_at(run, [2.5, 2.5]))
    finally:
        run.page.keyboard.up("Shift")
    run.check("canvas: Shift keeps the earlier selection", boxed == [["static", "g2-2"], ["static", "g2-2"]],
              mid_box_and_released=boxed)


def canvas_undo_other_piece(run):
    """Undo removes an unselected snap target or the initial selection of an active box."""
    one_square = """() => {
      const tree = Q.layout.emptyTree(16, 10);
      tree.layout.centre.pieces.push({id: 'a', shapeId: 'sq', x: 2, y: 4, rotation: 0,
        flipX: 1, flipY: 1, scale: 1, fabricId: 'white', fill: {}});
      Q.store.importProjectFile(JSON.stringify({...tree, order: ['a'], app: 'quilt-designer', version: 3,
        name: 'Undo during a drag', locked: false, quilt: {snapGrid: false, snapPieces: true},
        shapes: [{id: 'sq', type: 'square', params: {size: 2}, name: 'Square'}],
        fabrics: [{id: 'white', name: 'White', color: '#ffffff', kind: 'color'}]}));
      return 1;
    }"""

    def duplicate():
        start_fixture(run, one_square, ["a"])
        press_key(run, "Control+c")
        press_key(run, "Control+d")
        run.wait_until(PIECES_DRAWN, arg=2)

    duplicate()
    origin, target = piece_middle(run, "a"), client_at(run, [5.9, 4])
    draw_box_to(run, origin, target)
    run.wait_until("() => !!document.querySelector('.snap-dot')")
    press_key(run, "Control+z")
    move_through(run, target, [(1, 0)])
    release(run)
    result = run.js("""() => ({placed: Q.store.state.pieces.map(p => [p.x, p.y]),
        redo: Q.store.canRedo(), snapped: !!document.querySelector('.snap-dot')})""")
    run.check("canvas: Undo cancels a prepared loose drag and preserves Redo when its snap target disappears",
              result == {"placed": [[2, 4]], "redo": True, "snapped": False}, result=result)

    for extend, cancel in [(False, True), (True, False)]:
        duplicate()
        start, end = client_at(run, [10, 7]), client_at(run, [13, 8])
        if extend:
            run.page.keyboard.down("Shift")
        draw_box_to(run, start, end)
        if extend:
            run.page.keyboard.up("Shift")
        press_key(run, "Control+z")
        if cancel:
            press_key(run, "Escape")
        else:
            move_through(run, end, [(10, 5)])
        release(run)
        selection = run.js(SELECTION)
        press_key(run, "Control+c")
        clipboard = run.js("() => Q.editor.clipboardSize()")
        press_key(run, "Control+v")
        count = run.js("() => Q.store.state.pieces.length")
        run.check("canvas: a deleted ID stays out of the selection and Copy preserves the clipboard after " +
                  ("Escape" if cancel else "a Shift box"),
                  selection == [] and clipboard == 1 and count == 2, selection=selection, copied=clipboard, pasted=count)


def canvas_box_after_undo(run):
    """Guard (call 3): the box reads the quilt as it is after an undo, so a piece Ctrl+Z puts back under it is taken."""
    start_fixture(run, SNAP_PROJECT, [])
    nudged = run.js(NUDGE_STATIC)
    origin, first, second = client_at(run, [13.5, 0.5]), client_at(run, [15.5, 2.5]), client_at(run, [15.6, 2.6])
    press_at(run, origin)
    move_through(run, origin, [(first[0] - origin[0], first[1] - origin[1])])
    before_undo = run.js(SELECTION)
    press_key(run, "Control+z")
    back = run.js(STATIC_X)
    move_through(run, origin, [(second[0] - origin[0], second[1] - origin[1])])
    after_undo = run.js(SELECTION)
    release(run)
    run.check("canvas: Ctrl+Z during a box drag selects from the quilt after the undo",
              nudged == {"applied": True, "x": 17.5} and back == 14.5 and before_undo == [] and after_undo == ["static"]
              and run.js(SELECTION) == ["static"],
              nudged=nudged, static_x_after_undo=back, selection_before_undo=before_undo, selection_after_undo=after_undo)


def drag_big_group(run, project, inches, alt=False):
    """Selects BIG_GROUP in `project`, presses at (7.5, 7.5) and moves right by each of `inches` in turn, Alt held
    throughout when `alt`; reads the snap dot, lets go. Returns the dot mid-drag (None when none) and g12-2's place."""
    start_fixture(run, project, BIG_GROUP)
    origin, scale = client_at(run, [7.5, 7.5]), run.js("() => Q.editor.view.scale")
    if alt:
        run.page.keyboard.down("Alt")
    try:
        press_at(run, origin)
        move_through(run, origin, [(w * scale, 0) for w in inches])
        dot = run.js(SNAP_DOT)
        release(run)
    finally:
        if alt:
            run.page.keyboard.up("Alt")
    return dot, run.js(PLACE_OF, "g12-2")


def canvas_big_group_snaps_every_corner(run):
    """D8: every corner of the moved pieces snaps, so the group's top-right corner meets static's (14, 2)."""
    dot, place = drag_big_group(run, SNAP_PROJECT, [0.4, 0.8, 1.2])
    run.check("canvas: a big group snaps on every corner",
              dot is not None and abs(dot[0] - 14) < 1e-9 and abs(dot[1] - 2) < 1e-9 and place == [13.5, 2.5],
              dot_mid_drag=dot, g12_2=place)


def canvas_alt_drags_unsnapped(run):
    """Guard (Review Focus 3): Alt held, the group lands exactly where the pointer took it."""
    dot, place = drag_big_group(run, SNAP_PROJECT, [0.4, 0.8, 1.2], alt=True)
    run.check("canvas: Alt held drags the group unsnapped",
              dot is None and abs(place[0] - 13.7) < 1e-3 and abs(place[1] - 2.5) < 1e-3, dot_mid_drag=dot, g12_2=place)


def canvas_grid_snap_unchanged(run):
    """Guard: snapping to a 0.5″ grid and not to pieces, the group's top left lands on the grid point nearest it."""
    dot, place = drag_big_group(run, GRID_SNAP_PROJECT, [1.4])
    run.check("canvas: grid snapping is unchanged", dot is None and place == [14, 2.5], dot_mid_drag=dot, g12_2=place)


def canvas_snap_resized_grid(run):
    """The snapped Star touches the exact border corner. A drawing-step overrun adds a backing panel."""
    start_fixture(run, """() => {
      const {store, blockLibrary, editCore} = Q;
      const entry = blockLibrary.samples(Q.sampleQuiltFiles).find(b => b.slug === 'sawtooth-star');
      const star = blockLibrary.stateOf(entry);
      const framed = editCore.preview(star, Q.borders.addBorder(star, {width: 5, fabricId: star.fabrics[0].id}, store.uid));
      const s = editCore.preview(framed, Q.resizeDesign.resize(framed, 32));
      const ids = new Set(Object.values(s.layout.borders[0].own).map(slot => slot.id));
      const rows = Q.production.build(s).fabrics.flatMap(f => f.rows).filter(r => r.pieceIds.some(id => ids.has(id)));
      const cutDone = Object.fromEntries(rows.map(r => [r.key, r.tick.count]));
      store.importProjectFile(Q.projectFiles.exportProjectFile({...s, quilt: {...s.quilt, fabricWidth: 40,
        backingOverage: 4, snapPieces: true, cutDone}}));
      Q.editor.fit();
      return store.state.pieces.length;
    }""", [])
    run.js("() => Q.editor.setSelection(Q.store.state.pieces.filter(p => p.origin.kind !== 'border').map(p => p.id))")
    run.page.locator("svg.quilt-canvas").focus()
    press_key(run, "Shift+ArrowLeft")
    press_key(run, "Shift+ArrowUp")
    position = "() => { const g = Q.store.state.layout.centre.grids[0]; return [g.left, g.top]; }"
    moved = run.js(position)
    origin, scale = client_at(run, [15, 15]), run.js("() => Q.editor.view.scale")
    press_at(run, origin)
    move_through(run, origin, [(1.02 * scale, 1.02 * scale)])
    run.wait_until("() => !!document.querySelector('.snap-dot')")
    dot = run.js(SNAP_DOT)
    release(run)
    after = run.js("""() => {
      const {store} = Q;
      store.importProjectFile(store.exportProjectFile());
      const s = store.state, g = Q.production.build(s);
      const fit = Q.piecedBorders.change(s, {width: 4, style: 'sawtooth'}, store.uid);
      return [s.quilt.width, s.quilt.height, g.sewnSize.status, g.finishing.backing.standard.yards,
              g.ticks.matched, fit.ok && fit.across];
    }""")
    run.check("canvas: snapping a resized grid home preserves backing, completed cuts and repeat fit after reopen",
              moved == [-1, -1] and dot is not None and run.js(position) == [0, 0]
              and after == [32, 32, "verified", 1.25, 2, 8], moved=moved, dot=dot, after=after, position=run.js(position))


def canvas_snap_rotated_circle(run):
    """Grid snapping and backing must see the same arc extremum between sampled vertices."""
    start_fixture(run, """() => {
      const tree = Q.layout.emptyTree(52, 52);
      tree.layout.centre.pieces = [{id: 'disc', shapeId: 'round', x: 27, y: 27, rotation: 2,
        flipX: 1, flipY: 1, scale: 1, fabricId: 'cloth', fill: {}}];
      Q.store.importProjectFile(JSON.stringify({app: 'quilt-designer', version: 3, name: 'Arc', ...tree, order: ['disc'],
        quilt: {snapPieces: false, snapGrid: true, snapStep: 0.5, fabricWidth: 60, backingOverage: 4},
        shapes: [{id: 'round', type: 'circle', name: 'Circle', params: {d: 52}}],
        fabrics: [{id: 'cloth', name: 'Blue', kind: 'color', color: '#334455'}]}));
      Q.editor.fit();
      return 1;
    }""", ["disc"])
    origin, scale = client_at(run, [27, 27]), run.js("() => Q.editor.view.scale")
    press_at(run, origin)
    move_through(run, origin, [(-1.02 * scale, -1.02 * scale)])
    release(run)
    result = run.js("""() => {
      const s = Q.store.state, g = Q.production.build(s), [p] = s.layout.centre.pieces;
      return [p.x, p.y, g.finishing.backing.standard.yards, g.checks.some(c => c.kind === 'outside')];
    }""")
    run.check("canvas: a 52-inch circle snaps back to one panel regardless of its rotation",
              result == [26, 26, 1.75, False], result=result)


def run_canvas(run):
    run.open_app()
    canvas_linked_drag(run)
    canvas_escape_move(run)
    canvas_escape_rotate(run)
    canvas_escape_box(run)
    canvas_escape_pan(run)
    canvas_escape_held(run)
    canvas_escape_press_unmoved(run)
    canvas_escape_box_unmoved(run)
    canvas_pointercancel(run)
    canvas_blur_mouse_drag(run)
    canvas_button_up_elsewhere(run)
    canvas_blur_ends_space_pan(run)
    canvas_duplicate_mid_drag(run)
    canvas_paste_mid_drag(run)
    canvas_box_works_out_once(run)
    canvas_box_from_above_a_border(run)
    canvas_box_from_beside_a_border(run)
    canvas_box_across_a_strip(run)
    canvas_box_shift_keeps_selection(run)
    canvas_box_after_undo(run)
    canvas_undo_other_piece(run)
    canvas_big_group_snaps_every_corner(run)
    canvas_alt_drags_unsnapped(run)
    canvas_grid_snap_unchanged(run)
    canvas_snap_resized_grid(run)
    canvas_snap_rotated_circle(run)
    check_rendering(run)


def run(run):
    run.isolated_groups(run_gestures, run_canvas, run_touch, canvas_open_during_drag, canvas_rotations)
