"""Canvas redraws and overlays during moves, rotations and history changes."""

import math
from canvas_driver import (DRAWN, LOG_POINTER, MARQUEE_SHOWN, MOVED_BY, MOVES, SELECTION, SNAP_PROJECT, VIEW,
                           client_at, drag_sq1_partway, drawn_elsewhere, drawn_now, move_through, piece_middle,
                           press_at, press_key, press_rotate_handle, release, start_canvas, start_fixture,
                           turn_through)
from page_state import CAN_UNDO, NOTHING_FOCUSED, PIECE_COUNT_IS, SET_SELECTION
from sections.editing import PIECES, PLACES, START_IDS
from sections.fabric import RED, click_fabric, start_fabric
from sections.shapes import open_shapes_project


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
              and gap < 1e-3 and run.js(CAN_UNDO),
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
    run.js(SET_SELECTION, [])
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
    run.js(SET_SELECTION, [])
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
    run.js(SET_SELECTION, ["ghost"])
    alone = {**run.js(SELECTION_DRAWN), "errors": run.record["console"][seen:]}
    seen = len(run.record["console"])
    run.js(SET_SELECTION, ["ghost", "sq0"])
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
              and not run.js(CAN_UNDO) and not run.record["console"][seen:],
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


def check_rendering(run):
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
