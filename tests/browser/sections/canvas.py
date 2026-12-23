"""Section canvas: interrupted drags, move/rotate gestures, print-scale slider, and touch-cancel safety."""

import math
from sections.fabric import LOOKS, SLIDE, check_looks, lock, start_fabric
from sections.editing import PIECE_COUNT_IS, PIECES, check_one_undo, press
from sections.shapes import LOCKED_IS, open_shapes_project
from sections.editing import PLACES, check_transformed, set_box
from sections.fabric import RED, click_fabric, start_fabric
from sections.editing import NEW_PIECES, PIECE_COUNT_IS, PIECES, START_IDS, press
from sections.shapes import open_shapes_project
from sections.editing import PLACES

NAME = "canvas"
PHONE = False


# ============================================================ gestures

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


# ============================================================ canvas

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
PANNING = "() => document.querySelector('#stage').classList.contains('panning')"
CAN_PAN = "() => document.querySelector('#stage').classList.contains('can-pan')"
MARQUEE_SHOWN = "() => !!document.querySelector('.overlay .marquee')"

# Escape held down: the key's auto-repeat, which Playwright's keyboard does not send.
ESCAPE_REPEAT = """() => document.querySelector('.quilt-canvas')
  .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', repeat: true, bubbles: true }))"""

# The mouse pointer, as the page knows it, for events dispatched to the canvas in its name.
MOUSE_POINTER = {"pointerId": 1, "pointerType": "mouse", "isPrimary": True}

# Three moves of a drag, past the 3 px (mouse) and 6 px (touch) drag thresholds.
MOVES = [(20, 10), (40, 20), (60, 30)]

# The project reopened with one more piece, ghost, whose shape the library does not hold, so the canvas draws nothing
# for it. The reopen leaves no undo step.
GHOST_ADDED = """() => { const data = JSON.parse(Q.store.exportProjectFile());
  data.layout.centre.pieces.push({ id: 'ghost', shapeId: 'gone', x: 30, y: 30, rotation: 0, flipX: 1, flipY: 1, scale: 1,
    fabricId: 'white', fill: {} });
  data.order.push('ghost');
  Q.store.importProjectFile(JSON.stringify(data)); }"""
GHOST_IS_IN = "() => Q.store.state.pieces.some((p) => p.id === 'ghost') && !Q.store.canUndo()"
# The project (with ghost in it) reopened with only sq0 and ghost, so sq0 is the one piece the canvas draws, snapping to
# a 0.5″ grid (the snap that measures the moving outline). The reopen leaves no undo step.
ONLY_SQ0_AND_GHOST = """() => { const data = JSON.parse(Q.store.exportProjectFile());
  const kept = (id) => id === 'sq0' || id === 'ghost';
  data.layout.centre.pieces = data.layout.centre.pieces.filter((p) => kept(p.id));
  data.order = data.order.filter(kept);
  Object.assign(data.quilt, { snapPieces: false, snapGrid: true, snapStep: 0.5 });
  Q.store.importProjectFile(JSON.stringify(data)); }"""
ONLY_SQ0_AND_GHOST_ARE_IN = "() => Q.store.state.pieces.length === 2 && !Q.store.canUndo()"
SELECTION_DRAWN = """() => { const h = document.querySelector('#inspector .insp-head h3');
  return { boxes: document.querySelectorAll('.overlay .sel-box').length,
    outlines: document.querySelectorAll('.overlay .sel-halo, .overlay .sel-outline').length, heading: h && h.textContent }; }"""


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

# A 12″ quilt of four 6″ blocks b0..b3 (b0 and b1 on top), snapping off, then given a 3″ border through the app's own
# change: an 18″ quilt, the blocks 3″ in, a strip on each side (the left and right ones turned 90°). Fitted to the stage.
BORDER_PROJECT = """() => {
  const square = { id: 'six', name: 'Square 6', type: 'square', params: { size: 6 }, points: Q.geo.buildShape('square', { size: 6 }) };
  const piece = (id, x, y) => ({ id, shapeId: 'six', x, y, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: 'white', fill: {} });
  Q.store.importProjectFile(JSON.stringify({ app: 'quilt-designer', version: 2, name: 'Border check',
    quilt: { gridSize: 1, snapGrid: false, snapPieces: false }, shapes: [square],
    fabrics: [{ id: 'white', name: 'White', kind: 'color', color: '#ffffff' }], blocks: [],
    layout: { centre: { width: 12, height: 12, pieces: [piece('b0', 3, 3), piece('b1', 9, 3), piece('b2', 3, 9), piece('b3', 9, 9)], grids: [] }, borders: [] },
    order: ['b0', 'b1', 'b2', 'b3'] }));
  const result = Q.quiltEdits.applyChange(Q.borders.addBorder(Q.store.state, { width: 3, fabricId: null }, Q.store.uid));
  if (!result.applied) throw new Error('BORDER_PROJECT: the border was not applied');
  Q.editor.fit();
  return Q.store.state.pieces.length;
}"""
PIECES_DRAWN = "(n) => document.querySelectorAll('#stage .piece').length === n"
NOTHING_FOCUSED = "() => { document.activeElement && document.activeElement.blur(); document.querySelector('#toast').textContent = ''; }"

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

# While installed, window.movePiecesCalls counts the calls to Q.quiltEdits.movePieces made through the export (moveBy
# calls it inside the module, so a release adds none).
COUNT_MOVE_PIECES = """() => { window.movePiecesCalls = 0; window.movePiecesOriginal = Q.quiltEdits.movePieces;
  Q.quiltEdits.movePieces = (...args) => { window.movePiecesCalls += 1; return window.movePiecesOriginal(...args); }; }"""
STOP_COUNTING_MOVES = "() => { Q.quiltEdits.movePieces = window.movePiecesOriginal; }"
MOVE_PIECES_CALLS = "() => window.movePiecesCalls"

# Each selection outline's client rect beside the client rect of the drawn piece it outlines (the selected pieces, in
# quilt order), as [left, top, right, bottom].
OUTLINES_AND_PIECES = """() => { const rect = (n) => { const r = n.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
  const ids = Q.store.state.pieces.filter((p) => Q.editor.selection.has(p.id)).map((p) => p.id);
  return { outlines: [...document.querySelectorAll('.overlay .sel-outline')].map(rect),
    pieces: ids.map((id) => rect(document.querySelector(`.piece[data-id="${id}"]`))) }; }"""
# A piece's transform as the canvas draws it, and as its place in the quilt gives it, each as [a, b, c, d, e, f].
# The selection box's client rect, and the union of the drawn selected pieces' client rects, as [left, top, right, bottom].
SEL_BOX_AND_PIECES = """() => { const rect = (n) => { const r = n.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
  const box = document.querySelector('.overlay .sel-box');
  const rects = [...Q.editor.selection].map((id) => rect(document.querySelector(`.piece[data-id="${id}"]`)));
  return { box: box && rect(box), pieces: rects.length ? [Math.min(...rects.map((r) => r[0])), Math.min(...rects.map((r) => r[1])),
    Math.max(...rects.map((r) => r[2])), Math.max(...rects.map((r) => r[3]))] : null }; }"""
# The selection box stands this many screen pixels off the selection on every side (SEL_BOX_PAD_PX in js/editor.js).
SEL_BOX_PAD_PX = 4
MATRICES_OF = """(id) => { const p = Q.store.state.pieces.find((q) => q.id === id);
  return { drawn: document.querySelector(`.piece[data-id="${id}"]`).getAttribute('transform').slice(7, -1).split(' ').map(Number),
    quilt: Q.geo.pieceMatrix(p, Q.store.shapeById(p.shapeId)) }; }"""
SCALE_IS_NOT = "(scale) => Q.editor.view.scale !== scale"
# The quilt reopened with no pieces, so the sample button is enabled; the sample's piece count.
EMPTY_QUILT = """() => Q.store.importProjectFile(JSON.stringify({ app: 'quilt-designer', version: 2, name: 'Empty', quilt: {
  gridSize: 1, snapGrid: false, snapPieces: false }, shapes: [], fabrics: [], blocks: [],
  layout: { centre: { width: 12, height: 12, pieces: [], grids: [] }, borders: [] }, order: [] }))"""
SAMPLE_PIECES = 377
# The overlay's first child, kept as window.overlayFirst; whether the overlay still has it as its first child.
KEEP_OVERLAY_FIRST = "() => { window.overlayFirst = document.querySelector('.overlay').firstElementChild; return !!overlayFirst; }"
OVERLAY_FIRST_IS_KEPT = "() => document.querySelector('.overlay').firstElementChild === window.overlayFirst"
VIEW_MOVED_FROM = "([x, y]) => Q.editor.view.x !== x || Q.editor.view.y !== y"
# How far the rotate handle's circle (its middle) stands above the selection box's top edge, in screen pixels.
HANDLE_ABOVE_BOX = """() => { const box = document.querySelector('.overlay .sel-box').getBoundingClientRect(),
  knob = document.querySelector('.overlay .rot-handle circle:not(.rot-hit)').getBoundingClientRect();
  return box.top - (knob.top + knob.bottom) / 2; }"""

# The pieces whose drawn transform is more than 1e-6 off the one their place in the quilt gives, the selection outlines
# drawn, and the move drag's outline groups left in the overlay.
DRAWN_AS_STORED = """() => { const off = Q.store.state.pieces.filter((p) => {
    const drawn = document.querySelector(`.piece[data-id="${p.id}"]`).getAttribute('transform').slice(7, -1).split(' ').map(Number);
    const stored = Q.M.toSvg(Q.geo.pieceMatrix(p, Q.store.shapeById(p.shapeId))).slice(7, -1).split(' ').map(Number);
    return drawn.some((v, i) => Math.abs(v - stored[i]) > 1e-6); }).map((p) => p.id);
  return { off, outlines: document.querySelectorAll('.overlay .sel-outline').length,
    moveGroups: document.querySelectorAll('.overlay .sel-move').length }; }"""
# What the canvas draws now, then what a full redraw of the quilt's pieces (Q.editor.drawPieces) draws: each piece's
# id, transform, fill and stroke, the print patterns and the quilt's background. The full redraw stays drawn.
AS_FULL_REDRAW = """() => { const look = () => ({
    pieces: [...document.querySelectorAll('#stage .piece')].map((g) => { const path = g.querySelector('path');
      return [g.dataset.id, g.getAttribute('transform'), path.getAttribute('fill'), path.getAttribute('stroke')]; }),
    patterns: document.querySelector('.quilt-canvas defs').innerHTML,
    background: document.querySelector('.quilt-bg').getAttribute('fill') });
  const now = look();
  Q.editor.drawPieces(Q.store.state.pieces);
  return { now, full: look() }; }"""
# Notes every piece element the canvas holds now, in window.markedPieces.
MARK_PIECES = "() => { window.markedPieces = [...document.querySelectorAll('#stage .piece')]; return markedPieces.length; }"
MARKED_STILL_IN = "() => markedPieces.filter((g) => g.isConnected).length"
# From now on window.outlinesBuilt counts the selection outlines added to the overlay; OUTLINES_BUILT reads it once the
# next frame comes, and stops counting.
COUNT_OUTLINES_BUILT = """() => { window.outlinesBuilt = 0;
  const count = (records) => { for (const r of records) for (const n of r.addedNodes) if (n.nodeType === 1)
    outlinesBuilt += n.classList.contains('sel-outline') + n.querySelectorAll('.sel-outline').length; };
  window.outlineWatch = new MutationObserver(count);
  outlineWatch.observe(document.querySelector('.overlay'), { childList: true, subtree: true });
  window.stopCountingOutlines = () => { count(outlineWatch.takeRecords()); outlineWatch.disconnect(); return outlinesBuilt; }; }"""
OUTLINES_BUILT = "() => new Promise((done) => requestAnimationFrame(() => done(stopCountingOutlines())))"
FABRIC_OF = "(id) => Q.store.state.pieces.find((p) => p.id === id).fabricId"
FABRIC_IS = "([id, fabricId]) => Q.store.state.pieces.find((p) => p.id === id).fabricId === fabricId"
# The fabric dialog's Save on an existing solid: Q.store.updateFabric changes the fabric in place.
RECOLOUR = "([id, color]) => Q.store.updateFabric(id, { color })"
# The Seams box cleared as a quilter clears it, and a background colour set as the quilt panel's colour button sets it
# (in place, then one commit).
CLEAR_SEAMS = """() => { const box = document.querySelector('#q-seams');
  box.checked = false;
  box.dispatchEvent(new Event('change', { bubbles: true })); }"""
SET_BACKGROUND = "(colour) => { Object.assign(Q.store.state.quilt, { background: colour }); Q.store.commit('quilt'); }"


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
    run.js("(ids) => Q.editor.setSelection(ids)", selection)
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


def release_button(run, button):
    ups = run.js("() => checkPointer.ups")
    run.page.mouse.up(button=button)
    run.wait_until(POINTER_UPS_ABOVE, arg=ups)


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
    release_button(run, "right")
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


def canvas_move_makes_no_pieces(run):
    """D11: the moved pieces are drawn at their stored place, offset, so a move drag makes no moved copies per move."""
    _, places = start_canvas(run, [])
    expected = run.js(MOVED_BY, [["sq1"], 60, 30])
    run.js(COUNT_MOVE_PIECES)
    try:
        drag_sq1_partway(run)
        calls = run.js(MOVE_PIECES_CALLS)
        drawn = drawn_now(run)["elsewhere"]
        release(run)
    finally:
        run.js(STOP_COUNTING_MOVES)
    after, moved = run.js(PIECES), run.js(PLACES)
    run.js("() => Q.store.undo()")
    undone, back = run.js(PIECES), run.js(PLACES)
    run.check("canvas: a move drag makes no preview pieces",
              calls == 0 and list(drawn) == ["sq1"] and moved["at"] == {**places["at"], **expected} and after["canUndo"]
              and back["at"] == places["at"] and not undone["canUndo"],
              movePieces_calls_before_release=calls, drawn_away=list(drawn), sq1=moved["at"]["sq1"],
              expected=expected["sq1"], canUndo=after["canUndo"],
              after_one_undo={"back": back["at"] == places["at"], "canUndo": undone["canUndo"]})


def outlines_on_pieces(run):
    """The selection outlines and the drawn pieces they outline, and whether each outline's client rect is within
    0.5 px of its piece's."""
    rects = run.js(OUTLINES_AND_PIECES)
    pairs = list(zip(rects["outlines"], rects["pieces"]))
    on = bool(pairs) and len(rects["outlines"]) == len(rects["pieces"]) and all(
        abs(a - b) <= 0.5 for outline, piece in pairs for a, b in zip(outline, piece))
    return {"on": on, **rects}


def box_round_pieces(run):
    """The selection box and the drawn selected pieces, and whether the box's client rect is within 0.5 px of their
    union widened by the box's pad."""
    rects = run.js(SEL_BOX_AND_PIECES)
    box, union = rects["box"], rects["pieces"]
    padded = union and [union[0] - SEL_BOX_PAD_PX, union[1] - SEL_BOX_PAD_PX, union[2] + SEL_BOX_PAD_PX,
                        union[3] + SEL_BOX_PAD_PX]
    on = bool(box and padded) and all(abs(a - b) <= 0.5 for a, b in zip(box, padded))
    return {"on": on, "box": box, "pieces_padded": padded}


def canvas_zoom_mid_move(run):
    """Guard (Review Focus 2): a wheel zoom redraws the whole overlay partway through a move drag; the outlines stay on
    the pieces, and the release lands where the pieces were last drawn."""
    start_canvas(run, [])
    origin = piece_middle(run, "sq1")
    press_at(run, origin)
    move_through(run, origin, [(20, 10), (40, 20)])
    box_moved = box_round_pieces(run)
    scale = run.js("() => Q.editor.view.scale")
    run.page.mouse.wheel(0, -100)
    run.wait_until(SCALE_IS_NOT, arg=scale)
    zoomed = {**outlines_on_pieces(run), "box": box_round_pieces(run)}
    move_through(run, origin, [(60, 30)])
    moved = {**outlines_on_pieces(run), "box": box_round_pieces(run)}
    last_drawn = run.js(MATRICES_OF, "sq1")["drawn"]
    release(run)
    landed = run.js(MATRICES_OF, "sq1")["quilt"]
    gap = max(abs(a - b) for a, b in zip(last_drawn, landed))
    run.check("canvas: a wheel zoom during a move drag keeps the outlines on the pieces",
              zoomed["on"] and moved["on"] and box_moved["on"] and zoomed["box"]["on"] and moved["box"]["on"]
              and gap < 1e-3 and run.js("() => Q.store.canUndo()"),
              scale=[scale, run.js("() => Q.editor.view.scale")], box_after_plain_move=box_moved, after_zoom=zoomed,
              after_next_move=moved, last_drawn=last_drawn, landed=landed, gap=gap)


def full_redraw_differs(run):
    """Where what the canvas draws now differs from a full redraw of the quilt's pieces, by part (empty when they
    agree), and the pieces as drawn now. The full redraw stays drawn."""
    looks = run.js(AS_FULL_REDRAW)
    now, full = looks["now"], looks["full"]
    differs = {part: [now[part], full[part]] for part in ("patterns", "background") if now[part] != full[part]}
    rows = [[a, b] for a, b in zip(now["pieces"], full["pieces"]) if a != b]
    if rows or len(now["pieces"]) != len(full["pieces"]):
        differs["pieces"] = rows
    return differs, {row[0]: row[1:] for row in now["pieces"]}


def drag_sq1(run):
    """Presses sq1, makes three moves (MOVES) and lets go."""
    drag_sq1_partway(run)
    release(run)


def canvas_release_keeps_pieces(run):
    """Task 11 (fix B): a move's release redraws the moved pieces' transforms, not every piece element."""
    _, places = start_canvas(run, [])
    drag_sq1_partway(run)
    marked = run.js(MARK_PIECES)
    release(run)
    kept, drawn, after = run.js(MARKED_STILL_IN), run.js(DRAWN_AS_STORED), run.js(PIECES)
    run.js("() => Q.store.undo()")
    undone, back = run.js(PIECES), run.js(PLACES)
    run.check("canvas: a move's release keeps the piece elements",
              marked == len(START_IDS) and kept == marked and not drawn["off"] and drawn["moveGroups"] == 0
              and after["canUndo"] and back["at"] == places["at"] and not undone["canUndo"],
              marked=marked, still_in=kept, drawn=drawn, canUndo=after["canUndo"],
              after_one_undo={"back": back["at"] == places["at"], "canUndo": undone["canUndo"]})


def canvas_release_builds_overlay_once(run):
    """Task 11 (fix A): the change's own notice draws the overlay, so the release does not build it again."""
    start_canvas(run, [])
    drag_sq1_partway(run)
    run.js(COUNT_OUTLINES_BUILT)
    release(run)
    built, drawn = run.js(OUTLINES_BUILT), run.js(DRAWN_AS_STORED)
    run.check("canvas: a move's release builds the overlay once",
              built == 1 and drawn["outlines"] == 1 and not drawn["off"] and drawn["moveGroups"] == 0,
              outlines_built=built, drawn=drawn)


KEYED_SVG_PATCHING_CHECK = """() => {
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
  const sq = { id: 'sq3', name: 'Square 3', type: 'square', params: { size: 3 }, points: Q.geo.buildShape('square', { size: 3 }) };
  const f1 = { id: 'f_solid1', name: 'Navy', kind: 'color', color: '#22344f' };
  const f2 = { id: 'f_solid2', name: 'Rust', kind: 'color', color: '#b46b43' };
  const f3 = { id: 'f_print', name: 'Print', kind: 'image', widthIn: 4, dataUrl: PNG, imgW: 1, imgH: 1 };
  const piece = (id, x, fabricId) => ({ id, shapeId: 'sq3', x, y: 4, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId, fill: {} });
  Q.store.importProjectFile(JSON.stringify({
    app: 'quilt-designer', version: 2, name: 'Keyed SVG Test', quilt: {},
    shapes: [sq], fabrics: [f1, f2, f3], blocks: [],
    layout: { centre: { width: 24, height: 12, pieces: [piece('p1', 4, 'f_print'), piece('p2', 10, 'f_solid1'), piece('p3', 16, 'f_solid2')], grids: [] }, borders: [] },
    order: ['p1', 'p2', 'p3'],
  }));
  const gOf = (id) => document.querySelector(`.pieces .piece[data-id="${id}"]`);
  const g1 = gOf('p1'), g2 = gOf('p2'), g3 = gOf('p3');
  const pat = document.querySelector('#pf-p1');
  const img = pat && pat.querySelector('image');
  const wBefore = pat && +pat.getAttribute('width');
  const kept = () => gOf('p1') === g1 && gOf('p2') === g2 && gOf('p3') === g3
    && document.querySelector('#pf-p1') === pat && pat.querySelector('image') === img;

  // 1. Recolor p2 (non-move drawPieces)
  Q.quiltEdits.applyChange(Q.quiltEdits.assignFabric(Q.store.state, ['p2'], 'f_solid2'));
  const afterRecolor = kept() && g2.querySelector('path').getAttribute('fill') === '#b46b43';

  // 2. Reorder p1 to front
  Q.quiltEdits.applyChange(Q.quiltEdits.reorder(Q.store.state, ['p1'], 'front'));
  const orderIds = [...document.querySelectorAll('.pieces .piece')].map((el) => el.dataset.id);
  const afterReorder = kept() && JSON.stringify(orderIds) === JSON.stringify(['p2', 'p3', 'p1']);

  // 3. Print zoom on p1 updates pattern width in place
  Q.quiltEdits.applyChange(Q.quiltEdits.setFill(Q.store.state, ['p1'], { zoom: 2 }));
  const afterZoom = kept() && +pat.getAttribute('width') === wBefore * 2;

  // 4. Value view toggles #value-grey filter on the same <image> node
  Q.editor.setValueView(true);
  const afterGreyOn = kept() && img.getAttribute('filter') === 'url(#value-grey)';
  Q.editor.setValueView(false);
  const afterGreyOff = kept() && img.getAttribute('filter') === null;

  // 5. Deleting p2 and switching p1 to solid removes departed <g> and <pattern> while keeping surviving <g>s
  Q.quiltEdits.applyChange(Q.quiltEdits.removePieces(Q.store.state, ['p2']));
  Q.quiltEdits.applyChange(Q.quiltEdits.assignFabric(Q.store.state, ['p1'], 'f_solid1'));
  const afterCleanup = !g2.isConnected && !document.querySelector('#pf-p1')
    && gOf('p1') === g1 && gOf('p3') === g3 && g1.isConnected && g3.isConnected;

  return { afterRecolor, afterReorder, afterZoom, afterGreyOn, afterGreyOff, afterCleanup };
}"""


def canvas_keyed_svg_patching_reuses_nodes(run):
    """R7: non-move edits patch <g class="piece"> and <pattern id="pf-..."> in place and clean up departed nodes."""
    res = run.js(KEYED_SVG_PATCHING_CHECK)
    run.check("canvas: non-move edits patch SVG piece and pattern nodes in place and remove departed ones",
              all(res.values()), **res)


def canvas_move_undo_redo_drawn(run):
    """Guard (task 11): after a two-piece move, its undo and its redo, each piece is drawn where the quilt has it."""
    start_canvas(run, ["sq0", "sq1"])
    seen = len(run.record["console"])
    drag_sq1(run)
    moved = run.js(DRAWN_AS_STORED)
    run.js("() => Q.store.undo()")
    undone = run.js(DRAWN_AS_STORED)
    run.js("() => Q.store.redo()")
    redone, errors = run.js(DRAWN_AS_STORED), run.record["console"][seen:]
    steps = {"moved": moved, "undone": undone, "redone": redone}
    run.check("canvas: after a move, undo and redo, every piece is drawn where it is stored",
              all(not s["off"] and s["outlines"] == 2 and s["moveGroups"] == 0 for s in steps.values()) and not errors,
              **steps, errors=errors)


def canvas_fabric_then_move(run):
    """Guard (task 11): a fabric given to a piece and then recoloured in place (the fabric dialog's Save) is drawn on
    after the piece is moved, and after that move is undone, as a full redraw draws it."""
    start_fabric(run, ["f2"])
    run.js(LOG_POINTER)
    run.click("[data-side-tab=fabrics]")
    click_fabric(run, RED)
    run.wait_until(FABRIC_IS, arg=["f2", "red"])
    run.click("[data-side-tab=shapes]")
    run.close_sheet()
    run.js(RECOLOUR, ["red", "#1a5276"])
    origin = piece_middle(run, "f2")
    press_at(run, origin)
    move_through(run, origin, MOVES)
    release(run)
    moved, now = full_redraw_differs(run)
    run.js("() => Q.store.undo()")
    undone, back = full_redraw_differs(run)
    run.check("canvas: a fabric change then a move keeps the new fabric",
              not moved and not undone and now["f2"][1] == back["f2"][1] == "#1a5276" and run.js(FABRIC_OF, "f2") == "red",
              after_move=moved, after_undo=undone, f2_fill=[now["f2"][1], back["f2"][1]])


def changed_then_moved(run, change, arg=None):
    """Makes `change`, then a move of sq1 straight after it, so no other redraw comes between. Returns where the canvas
    then differs from a full redraw, sq1's stroke and the background as drawn before that full redraw. The selection
    is cleared first (no redraw of the pieces): the quilt panel, which holds the Seams box, shows only then."""
    run.js("(ids) => Q.editor.setSelection(ids)", [])
    run.js(change, arg)
    drag_sq1(run)
    background = run.js("() => document.querySelector('.quilt-bg').getAttribute('fill')")
    differs, now = full_redraw_differs(run)
    return {"differs": differs, "sq1_stroke": now["sq1"][2], "background": background}


def canvas_look_then_move(run):
    """Guard (task 11): a new background, then a move; seams cleared, then a move: each drawn as a full redraw draws it.
    Each look field is the last change before its own move."""
    start_canvas(run, [])
    background = changed_then_moved(run, SET_BACKGROUND, "#d6eaf8")
    seams = changed_then_moved(run, CLEAR_SEAMS)
    run.check("canvas: a seam or background change then a move draws the new look",
              not background["differs"] and background["background"] == "#d6eaf8"
              and not seams["differs"] and seams["sq1_stroke"] == "none",
              background_then_move=background, seams_then_move=seams)


def canvas_drag_back_to_start(run):
    """Guard (task 11): a move drag brought back onto its start, snapping on, changes nothing, so no notice redraws:
    the release draws the pieces where the quilt has them and builds the overlay once itself."""
    open_shapes_project(run)
    run.js(LOG_POINTER)
    run.js("(ids) => Q.editor.setSelection(ids)", [])
    start, places = run.js(PIECES), run.js(PLACES)
    snapping = run.js("() => [Q.store.state.quilt.snapGrid, Q.store.state.quilt.snapPieces]")
    origin = piece_middle(run, "sq1")
    press_at(run, origin)
    move_through(run, origin, MOVES + [(0, 0)])
    run.js(COUNT_OUTLINES_BUILT)
    release(run)
    built, drawn, after, now = run.js(OUTLINES_BUILT), run.js(DRAWN_AS_STORED), run.js(PIECES), run.js(PLACES)
    elsewhere = drawn_elsewhere(run.js(DRAWN))
    run.check("canvas: a drag back to its start is drawn where it is stored",
              snapping == [True, True] and now["at"] == places["at"] and after["snapshot"] == start["snapshot"]
              and not after["canUndo"] and built == 1 and drawn["moveGroups"] == 0 and not drawn["off"] and not elsewhere,
              snapping=snapping, unmoved=now["at"] == places["at"], canUndo=after["canUndo"], outlines_built=built,
              drawn=drawn, elsewhere=elsewhere)


def canvas_rotate_after_move(run):
    """Guard (task 11): a quarter turn of a piece just moved is drawn where the quilt has it."""
    start_canvas(run, [])
    drag_sq1(run)
    centre, radius = press_rotate_handle(run)
    turn_through(run, centre, radius, [30, 60, 90])
    release(run)
    drawn, rotation = run.js(DRAWN_AS_STORED), run.js(PLACES)["at"]["sq1"][2]
    differs, _ = full_redraw_differs(run)
    run.check("canvas: a rotate after a move is drawn where it is stored",
              rotation == 90 and not drawn["off"] and drawn["outlines"] == 1 and not differs,
              rotation=rotation, drawn=drawn, differs=differs)


def canvas_pan_keeps_outline(run):
    """Review 3, row 1: the sample quilt with every piece selected. A pan changes nothing in the outline, so the overlay
    keeps the nodes it has; a zoom changes the box's padding and the handle's reach, so the overlay is drawn again."""
    run.js(EMPTY_QUILT)
    run.wait_until(PIECE_COUNT_IS, arg=0)
    run.click("#btn-sample")
    # Chosen from script: a pointer choice holds back presses for half a second, and this check is about the canvas.
    run.js("""() => document.querySelector('#sample-dialog .sample-card[data-sample="tumbling-blocks"]').click()""")
    run.wait_until(PIECE_COUNT_IS, arg=SAMPLE_PIECES)
    run.js("() => Q.editor.selectAll()")
    run.js(NOTHING_FOCUSED)
    run.page.mouse.move(*client_at(run, [17, 18]))
    kept, before = run.js(KEEP_OVERLAY_FIRST), run.js(VIEW)
    run.page.mouse.wheel(30, 20)
    run.wait_until(VIEW_MOVED_FROM, arg=[before["x"], before["y"]])
    panned, same_node = run.js(VIEW), run.js(OVERLAY_FIRST_IS_KEPT)
    run.check("canvas: a pan keeps the selection outline's nodes",
              kept and panned["scale"] == before["scale"] and (panned["x"], panned["y"]) != (before["x"], before["y"])
              and same_node,
              outline_drawn=kept, view_before=before, view_after_pan=panned, first_node_kept=same_node)
    reach_before, scale = run.js(HANDLE_ABOVE_BOX), panned["scale"]
    run.page.mouse.wheel(0, -120)
    run.wait_until(SCALE_IS_NOT, arg=scale)
    reach_after = run.js(HANDLE_ABOVE_BOX)
    run.check("canvas: after a zoom the rotate handle stands as far from the selection box as before",
              abs(reach_after - reach_before) <= 1, scale=[scale, run.js(VIEW)["scale"]], handle_above_box_before=reach_before,
              handle_above_box_after=reach_after)


def canvas_ghost_piece(run):
    """Review A finding 5 (D6). Today the first setSelection throws, which ends the section; so this check runs last."""
    start_canvas(run, [])
    run.js(GHOST_ADDED)
    run.wait_until(GHOST_IS_IN)
    seen = len(run.record["console"])
    run.js("(ids) => Q.editor.setSelection(ids)", ["ghost"])
    alone = {**run.js(SELECTION_DRAWN), "errors": run.record["console"][seen:]}
    seen = len(run.record["console"])
    run.js("(ids) => Q.editor.setSelection(ids)", ["ghost", "sq0"])
    with_sq0 = {**run.js(SELECTION_DRAWN), "errors": run.record["console"][seen:]}
    seen = len(run.record["console"])
    origin = piece_middle(run, "sq0")
    press_at(run, origin)
    move_through(run, origin, [(20, 10), (40, 20)])
    release(run)
    dragged = run.record["console"][seen:]
    run.check("canvas: a piece whose shape is missing can be selected and dragged",
              not alone["errors"] and alone["boxes"] == 0 and alone["heading"] == "Piece"
              and not with_sq0["errors"] and with_sq0["boxes"] == 1 and with_sq0["outlines"] == 2 and not dragged,
              ghost_alone=alone, ghost_and_sq0=with_sq0, drag_errors=dragged)


def canvas_move_of_only_a_shapeless_piece_does_not_start(run):
    """Task 6 (F3). Ctrl+A, then a Shift-press on the one drawn piece takes it out of the selection, so a drag would
    move only ghost, which has no outline to snap. Today it saves ghost at NaN, NaN."""
    start_canvas(run, [])
    run.js(GHOST_ADDED)
    run.wait_until(GHOST_IS_IN)
    run.js(ONLY_SQ0_AND_GHOST)
    run.wait_until(ONLY_SQ0_AND_GHOST_ARE_IN)
    before = run.js(PLACES)
    press_key(run, "Control+a")
    seen = len(run.record["console"])
    origin = piece_middle(run, "sq0")
    run.page.keyboard.down("Shift")
    press_at(run, origin)
    pressed = run.js(SELECTION)
    move_through(run, origin, MOVES)
    release(run)
    run.page.keyboard.up("Shift")
    after = run.js(PLACES)
    ghost = after["at"]["ghost"]
    run.check("canvas: a drag that would move only a piece without a shape does not start",
              pressed == ["ghost"] and after["at"] == before["at"] and all(math.isfinite(v) for v in ghost[:2])
              and not run.js("() => Q.store.canUndo()") and not run.record["console"][seen:],
              selection_after_press=pressed, before=before["at"], after=after["at"],
              console=run.record["console"][seen:])


def canvas_r12_coalesce_and_overlay_reuse(run):
    """R12: queued pointermove flushes synchronously on pointerup, outdated-drag abort drops stale queuedMove, and
    .marquee / .snap-dot SVG overlay nodes are reused in place."""
    start_canvas(run, [])
    ox, oy = piece_middle(run, "sq1")
    before_x = run.js("() => Q.store.state.pieces.find((p) => p.id === 'sq1').x")
    # Real press establishes active pointer capture; synthetic same-frame moves + pointerup test flushQueuedMove.
    press_at(run, (ox, oy))
    burst = run.js("""([ox, oy, bx]) => {
      const svg = document.querySelector('.quilt-canvas');
      const fire = (type, x, y, buttons) => svg.dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', button: 0, buttons,
        clientX: x, clientY: y,
      }));
      fire('pointermove', ox + 30, oy, 1);
      fire('pointermove', ox + 60, oy, 1);
      fire('pointermove', ox + 120, oy, 1);
      fire('pointerup', ox + 120, oy, 0);
      const after = Q.store.state.pieces.find((p) => p.id === 'sq1');
      return { dx: after.x - bx, scale: Q.editor.view.scale };
    }""", [ox, oy, before_x])
    run.page.mouse.up()
    expected_dx = 120 / burst["scale"]
    run.check("canvas (R12): synchronous pointerup flushes coalesced final pointermove",
              abs(burst["dx"] - expected_dx) <= 0.05, burst=burst, expected_dx=expected_dx)

    # Stale queuedMove after outdated-drag abort (store undo mid-drag) must not move a new drag started in the same frame.
    ox1, oy1 = piece_middle(run, "sq1")
    s0x, s0y = run.js("() => { const p = Q.store.state.pieces.find((q) => q.id === 'sq0'); return [p.x, p.y]; }")
    s0cx, s0cy = piece_middle(run, "sq0")
    press_at(run, (ox1, oy1))
    run.js("""([ox, oy]) => {
      const svg = document.querySelector('.quilt-canvas');
      const fire = (x, y) => svg.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1,
        clientX: x, clientY: y,
      }));
      // 1st move runs leading-edge and arms moveRaf; 2nd queues a large move while moveRaf is pending; undo outdates drag.
      fire(ox + 20, oy);
      fire(ox + 220, oy + 120);
      Q.store.undo();
    }""", [ox1, oy1])
    run.page.mouse.up()
    press_at(run, (s0cx, s0cy))
    run.js("() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))")
    release(run)
    stale = run.js("""([x0, y0]) => {
      const p = Q.store.state.pieces.find((q) => q.id === 'sq0');
      return { movedX: p.x - x0, movedY: p.y - y0 };
    }""", [s0x, s0y])
    run.check("canvas (R12): outdated-drag abort clears queuedMove before a new drag",
              abs(stale["movedX"]) < 0.01 and abs(stale["movedY"]) < 0.01, stale=stale)

    # Marquee SVG overlay reuse across moves that leave selection unchanged.
    mx, my = run.js("() => { const r = document.querySelector('.quilt-canvas').getBoundingClientRect(); return [r.left + 8, r.top + 8]; }")
    press_at(run, (mx, my))
    run.page.mouse.move(mx + 20, my + 20)
    run.wait_until(MARQUEE_SHOWN)
    run.js("() => { window.__r12Marquee = document.querySelector('.overlay .marquee'); }")
    run.page.mouse.move(mx + 35, my + 30)
    marquee_reused = run.js("() => { const m = document.querySelector('.overlay .marquee'); const ok = !!(m && m === window.__r12Marquee && m.isConnected); delete window.__r12Marquee; return ok; }")
    release(run)

    # Snap-dot SVG overlay reuse across consecutive snapped moves (using SNAP_PROJECT where sq0 snaps to static).
    start_fixture(run, SNAP_PROJECT, [])
    px, py = piece_middle(run, "g12-2")
    tx, ty = client_at(run, [13.5, 2.5])
    press_at(run, (px, py))
    run.page.mouse.move(tx, ty)
    run.wait_until("() => !!document.querySelector('.overlay .snap-dot')")
    run.js("() => { window.__r12Dot = document.querySelector('.overlay .snap-dot'); }")
    run.page.mouse.move(tx + 2, ty + 1)
    run.js("() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))")
    snap_reused = run.js("() => { const d = document.querySelector('.overlay .snap-dot'); const ok = !!(d && d === window.__r12Dot && d.isConnected); delete window.__r12Dot; return ok; }")
    release(run)
    run.check("canvas (R12): .marquee and .snap-dot overlay nodes are reused in place",
              marquee_reused and snap_reused, marquee_reused=marquee_reused, snap_dot_reused=snap_reused)

    # stageRect invalidation after viewport resize: pointer-to-world stays accurate on subsequent drag.
    start_canvas(run, [])
    orig_vp = run.page.viewport_size
    try:
        run.page.set_viewport_size({"width": max(800, orig_vp["width"] - 160), "height": max(600, orig_vp["height"] - 120)})
        run.js("() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))")
        rx, ry = piece_middle(run, "sq1")
        bx = run.js("() => Q.store.state.pieces.find((p) => p.id === 'sq1').x")
        scale = run.js("() => Q.editor.view.scale")
        press_at(run, (rx, ry))
        run.page.mouse.move(rx + 60, ry)
        run.js("() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))")
        release(run)
        ax = run.js("() => Q.store.state.pieces.find((p) => p.id === 'sq1').x")
    finally:
        run.page.set_viewport_size(orig_vp)
        run.js("() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))")
    run.check("canvas (R12): viewport resize invalidates cached stageRect so drag coordinates stay accurate",
              abs((ax - bx) - 60 / scale) <= 0.05, moved=ax - bx, expected=60 / scale)


def run_canvas(run):
    run.open_app()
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
    canvas_big_group_snaps_every_corner(run)
    canvas_alt_drags_unsnapped(run)
    canvas_grid_snap_unchanged(run)
    canvas_move_makes_no_pieces(run)
    canvas_zoom_mid_move(run)
    canvas_release_keeps_pieces(run)
    canvas_release_builds_overlay_once(run)
    canvas_keyed_svg_patching_reuses_nodes(run)
    canvas_r12_coalesce_and_overlay_reuse(run)
    canvas_move_undo_redo_drawn(run)
    canvas_fabric_then_move(run)
    canvas_look_then_move(run)
    canvas_rotate_after_move(run)
    canvas_drag_back_to_start(run)
    canvas_pan_keeps_outline(run)
    canvas_ghost_piece(run)
    canvas_move_of_only_a_shapeless_piece_does_not_start(run)


# ============================================================ touch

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


def run_touch(run):
    context = run.new_context(has_touch=True)
    run.open_app(context)
    fingers = Fingers(run, context.new_cdp_session(run.page))
    touch_cancel(run, fingers)
    touch_second_finger(run, fingers)
    touch_blur(run, fingers)
    touch_blur_forgets_lost_finger(run, fingers)


def run(run):
    run_gestures(run)
    run.context = run.new_context()
    run_canvas(run)
    run.context = run.new_context()
    run_touch(run)
