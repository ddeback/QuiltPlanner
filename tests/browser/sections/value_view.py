"""Section value_view: the black-and-white view. The float bar's button, the key B and the pill turn it on and off; the
canvas then draws each fabric as its grey, with no line between touching pieces, while the selection, the dialogs, the
cutting guide and export keep their colour.

The quilt, laid by script on the default library (which holds sample prints) with Red and Green put first: a red and a
green 3″ square touching, two touching squares of one solid from the library, and one square in a sample print.

Clicks on a control the phone layout hides go through run.click, so on a phone they reach it as a quilter does (the More
menu, the Fabrics sheet); a sheet is closed again before the canvas is read, so it covers no pixel read there.
"""
from playwright.sync_api import Error as PlaywrightError

from common import BOOTED, pixels

NAME = "value_view"
PHONE = False

WHY = "Black & white: if the pattern fades, the fabrics are too close in value"
PILL_NAME = "Turn off black & white view"
RED_GREY = 54  # round(0.2126 × 255)
SELECT = (47, 111, 237)  # --select, the selection outline's colour
SHORT_WAIT = 3000  # ms a click waits for its control: a missing one fails its check, not the run's patience

LAY_QUILT = """() => {
  const sq = { id: 'sq3', name: 'Square 3', type: 'square', params: { size: 3 }, points: Q.geo.buildShape('square', { size: 3 }) };
  const library = Q.store.state.fabrics.map((f) => ({ ...f }));
  const solid = library.find((f) => f.kind === 'color'), print = library.find((f) => f.kind === 'image');
  const fabrics = [{ id: 'red', name: 'Red', kind: 'color', color: '#ff0000' },
    { id: 'green', name: 'Green', kind: 'color', color: '#00a000' }, ...library];
  const piece = (id, x, y, fabricId) => ({ id, shapeId: 'sq3', x, y, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId, fill: {} });
  const pieces = [piece('red', 1.5, 1.5, 'red'), piece('green', 4.5, 1.5, 'green'),
    piece('same1', 1.5, 7.5, solid.id), piece('same2', 4.5, 7.5, solid.id), piece('print', 1.5, 13.5, print.id)];
  Q.store.importProjectFile(JSON.stringify({ app: 'quilt-designer', version: 2, name: 'Value check',
    quilt: { background: '#ffffff' }, shapes: [sq], fabrics, blocks: [],
    layout: { centre: { width: 12, height: 18, pieces, grids: [] }, borders: [] }, order: pieces.map((p) => p.id) }));
}"""
LAID = "() => document.querySelectorAll('#stage .piece').length === 5"

VIEW = """() => { const btn = document.querySelector('#btn-value'), pill = document.querySelector('#value-pill');
  return { on: Q.editor.valueView ? Q.editor.valueView() : null, cls: document.body.classList.contains('value-view'),
    pressed: btn && btn.getAttribute('aria-pressed'), pill: pill ? !pill.hidden : null }; }"""
ON = {"on": True, "cls": True, "pressed": "true", "pill": True}
OFF = {"on": False, "cls": False, "pressed": "false", "pill": False}
SET_VIEW = "(on) => Q.editor.setValueView(on)"
IS_ON = "() => Q.editor.valueView()"

CLEAR_TOAST = "() => { document.querySelector('#toast').textContent = ''; }"
CANVAS = "#stage .quilt-canvas"
FOCUSED_ID = "() => document.activeElement.id || document.activeElement.tagName"
CANVAS_FOCUSED = f"() => document.activeElement === document.querySelector('{CANVAS}')"
BOX = """(sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; }"""
PIECE = "#stage .piece[data-id=\"{}\"]"
FABRIC_TILE = "#fabric-library .fabric-item:nth-child({})"  # Red is first, Green second
PIECE_FABRIC = "(id) => Q.store.state.pieces.find((p) => p.id === id).fabricId"
PIECE_X = "(id) => Q.store.state.pieces.find((p) => p.id === id).x"

# A keydown the app's shortcuts read, dispatched where a held key or a typed one lands.
KEY_ON = """([sel, init]) => document.querySelector(sel).dispatchEvent(new KeyboardEvent('keydown',
  { key: 'b', code: 'KeyB', bubbles: true, cancelable: true, ...init }))"""
# Whether the last B keydown reached the window with its default prevented.
WATCH_B = """() => { window.lastBPrevented = null;
  if (!window.watchingB) window.addEventListener('keydown', (e) => { if (e.code === 'KeyB') window.lastBPrevented = e.defaultPrevented; });
  window.watchingB = true; }"""

# The red square's middle on a picture the export draws at 10 px per inch, as the PNG and the PDF are drawn.
EXPORTED_RED = """async () => { const c = await Q.exporter.renderCanvas({ dpi: 10 });
  return [...c.getContext('2d').getImageData(15, 15, 1, 1).data.slice(0, 3)]; }"""
GUIDE_RED_SWATCH = "#cutting-page .mini-swatch[style*='#ff0000']"
PRINTED_SWATCH_FILTER = """() => { const s = document.querySelector('#print-area .mini-swatch');
  return s ? getComputedStyle(s).filter : null; }"""
TWO_FRAMES = "() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))"


def attempt(run, check):
    """Runs one check; an error the page raises (a missing function, say), or a control it cannot find (a box read as
    None), fails that check and the next ones still run."""
    try:
        check(run)
    except (PlaywrightError, TypeError) as exc:
        run.check(f"value_view: {check.__name__} raised", False, error=str(exc).splitlines()[0])


def view(run):
    return run.js(VIEW)


def turn_on(run):
    run.js(SET_VIEW, True)


def pointer_away(run):
    """Off the canvas and the library, so no hover lifts what a check reads."""
    run.page.mouse.move(5, 5)
    run.js(TWO_FRAMES)


def box(run, sel):
    return run.js(BOX, sel)


def middle(b):
    return b["left"] + b["width"] / 2, b["top"] + b["height"] / 2


def shot(run, x, y, w, h):
    """A picture of the page's rectangle x, y, w, h (CSS px). Returns at(px, py), read in page coordinates."""
    _, _, at = pixels(run.page.screenshot(clip={"x": x, "y": y, "width": w, "height": h}))
    return lambda px, py: at(int(px) - int(x), int(py) - int(y))


def pixel(run, x, y):
    return shot(run, int(x), int(y), 1, 1)(int(x), int(y))


def near(a, b, tolerance):
    return all(abs(p - q) <= tolerance for p, q in zip(a, b))


def is_grey(c, tolerance=3):
    return max(c) - min(c) <= tolerance


def is_select_colour(c):
    return near(c, SELECT, 12)


# ---------------------------------------------------------------- turning it on and off

def off_at_load(run):
    shown = run.js("""() => ({ cls: document.body.classList.contains('value-view'),
      pressed: !!document.querySelector('#btn-value[aria-pressed=true]'), pill: !!document.querySelector('#value-pill:not([hidden])') })""")
    run.check("value_view: off when the page loads (guard)", not any(shown.values()), shown=shown)


def first_turn_on_says_why(run):
    run.js(CLEAR_TOAST)
    run.page.click("#btn-value", timeout=SHORT_WAIT)
    first = run.toast()
    run.page.click("#btn-value", timeout=SHORT_WAIT)
    run.js(CLEAR_TOAST)
    run.page.click("#btn-value", timeout=SHORT_WAIT)
    second = run.toast()
    run.page.click("#btn-value", timeout=SHORT_WAIT)
    run.check("value_view: the first turn on says why in the toast, the second says nothing",
              first == WHY and second == "", first=first, second=second)


def button_and_key_toggle(run):
    run.page.click("#btn-value", timeout=SHORT_WAIT)
    clicked = view(run)
    run.page.keyboard.press("b")
    pressed = view(run)
    run.check("value_view: the button turns it on and B turns it off: the class, aria-pressed and the pill follow",
              clicked == ON and pressed == OFF, clicked=clicked, pressed=pressed)


def script_turn_on_updates_controls(run):
    turn_on(run)
    on = view(run)
    run.js(SET_VIEW, False)
    off = view(run)
    run.check("value_view: Q.editor.setValueView turns it on and off, and the class, the button and the pill follow",
              on == ON and off == OFF, on=on, off=off)


def repeat_ignored(run):
    turn_on(run)
    run.js(KEY_ON, [".quilt-canvas", {"repeat": True}])
    on = run.js(IS_ON)
    run.check("value_view: B held down (a repeat) leaves the view as it is", on is True, on=on)


def ignored_while_typing_or_in_a_dialog(run):
    turn_on(run)
    run.js(KEY_ON, ["#project-name", {}])
    typing = run.js(IS_ON)
    run.click("#btn-help")
    run.page.keyboard.press("b")
    in_dialog = run.js(IS_ON)
    run.page.keyboard.press("Escape")
    run.check("value_view: B typed in the quilt name or pressed in an open dialog leaves the view on",
              typing is True and in_dialog is True, typing=typing, in_dialog=in_dialog)


def ctrl_b_left_alone(run):
    turn_on(run)
    run.js(WATCH_B)
    seen = {}
    for keys in ("Control+b", "Meta+b"):
        run.page.keyboard.press(keys)
        seen[keys] = {"on": run.js(IS_ON), "prevented": run.js("() => window.lastBPrevented")}
    run.check("value_view: Ctrl+B and Cmd+B leave the view on and the key's default alone",
              all(s == {"on": True, "prevented": False} for s in seen.values()), seen=seen)


def ignored_during_a_drag(run):
    turn_on(run)
    pointer_away(run)
    x, y = middle(box(run, PIECE.format("red")))
    run.page.mouse.move(x, y)
    run.page.mouse.down()
    run.page.mouse.move(x + 20, y + 10, steps=3)
    run.page.keyboard.press("b")
    during = run.js(IS_ON)
    run.page.keyboard.press("Escape")  # ends the drag without moving the piece
    run.page.mouse.up()
    run.js("() => Q.editor.clearSelection()")
    run.check("value_view: B pressed while a piece is being dragged leaves the view on", during is True, during=during)


# ---------------------------------------------------------------- what the view draws in grey

def canvas_is_grey(run):
    turn_on(run)
    pointer_away(run)
    c = pixel(run, *middle(box(run, PIECE.format("red"))))
    run.check(f"value_view: the red square draws as its grey, {RED_GREY} ± 3 on all three channels",
              near(c, (RED_GREY,) * 3, 3), pixel=c)


def swatch_matches_canvas(run):
    turn_on(run)
    run.click("[data-side-tab=fabrics]")
    pointer_away(run)
    tile = pixel(run, *middle(box(run, FABRIC_TILE.format(1) + " .swatch")))
    run.close_sheet()
    canvas = pixel(run, *middle(box(run, PIECE.format("red"))))
    run.check("value_view: the red fabric's tile in the library is the canvas's grey, within 3",
              near(tile, canvas, 3) and is_grey(tile), tile=tile, canvas=canvas)


def print_fabric_is_grey(run):
    turn_on(run)
    pointer_away(run)
    b = box(run, PIECE.format("print"))
    at = shot(run, int(b["left"]), int(b["top"]), int(b["width"]), int(b["height"]))
    samples = [at(b["left"] + b["width"] * fx, b["top"] + b["height"] * fy) for fx in (0.25, 0.5, 0.75) for fy in (0.25, 0.5, 0.75)]
    run.check("value_view: a piece in a sample print draws grey (R, G and B within 3 of each other)",
              all(is_grey(c) for c in samples), samples=samples)


def selection_keeps_its_colour(run):
    turn_on(run)
    run.js("() => Q.editor.setSelection(['red'])")
    pointer_away(run)
    outline = box(run, "#stage .sel-outline")
    c = pixel(run, outline["left"], outline["top"] + outline["height"] / 2) if outline else None
    run.js("() => Q.editor.clearSelection()")
    run.check("value_view: the selection outline keeps its colour", c is not None and is_select_colour(c), pixel=c, select=SELECT)


def no_line_between_pieces_of_one_fabric(run):
    turn_on(run)
    pointer_away(run)
    left, right = box(run, PIECE.format("same1")), box(run, PIECE.format("same2"))
    y = left["top"] + left["height"] / 2
    edge = right["left"]
    at = shot(run, int(edge) - 4, int(y), 9, 1)
    fill = pixel(run, *middle(left))
    across = [at(edge + d, y) for d in (-2, -1, 0, 1, 2)]
    run.check("value_view: no line shows where two pieces of one fabric touch (the pixels across within 6 of the fill)",
              all(near(c, fill, 6) for c in across), fill=fill, across=across)


def ring_keeps_its_colour(run):
    turn_on(run)
    run.js("() => Q.editor.setSelection(['red'])")
    run.reach("#fabric-library")  # on a phone, the Fabrics sheet
    pointer_away(run)
    s = box(run, FABRIC_TILE.format(1) + " .swatch")
    left, top = int(s["left"]) - 6, int(s["top"]) - 6
    w, h = int(s["width"]) + 12, int(s["height"]) + 12
    at = shot(run, left, top, w, h)
    ring = [at(x, y) for x in range(left, left + w) for y in range(top, top + h) if is_select_colour(at(x, y))]
    active = run.js("() => !!document.querySelector('#fabric-library .fabric-item.active')")
    run.js("() => Q.editor.clearSelection()")
    run.close_sheet()
    run.check("value_view: the selected fabric's ring keeps its colour (seen in a clip 6 px larger than the swatch)",
              active and len(ring) > 20, active=active, ring_pixels=len(ring))


# ---------------------------------------------------------------- what keeps its colour

def guide_swatches_keep_colour(run):
    turn_on(run)
    run.click("#btn-cutting")
    # Open, and done opening: a pixel read mid-animation is not the colour yet (on a phone it is seen part faded).
    run.wait_until("() => { const d = document.querySelector('#cutting-dialog'); return d.open && d.getAnimations({ subtree: true }).length === 0; }")
    pointer_away(run)
    b = box(run, GUIDE_RED_SWATCH)
    on_screen = pixel(run, *middle(b)) if b else None
    run.js("() => window.dispatchEvent(new Event('beforeprint'))")
    run.page.emulate_media(media="print")
    printed = run.js(PRINTED_SWATCH_FILTER)
    run.page.emulate_media(media="null")
    run.js("() => window.dispatchEvent(new Event('afterprint'))")
    run.page.keyboard.press("Escape")
    run.check("value_view: the cutting guide's swatches keep their colour on screen and on paper",
              on_screen is not None and near(on_screen, (255, 0, 0), 3) and printed == "none",
              on_screen=on_screen, printed_filter=printed)


def fabric_dialog_keeps_colour(run):
    turn_on(run)
    run.click("[data-side-tab=fabrics]")
    tile = FABRIC_TILE.format(1)
    run.page.hover(tile)
    run.page.click(tile + " .edit")
    # Open, and done fading in: a pixel read mid-fade is not the colour yet.
    run.wait_until("() => { const d = document.querySelector('#fabric-dialog'); return d.open && d.getAnimations({ subtree: true }).length === 0; }")
    pointer_away(run)
    c = pixel(run, *middle(box(run, "#fabric-preview")))
    run.page.keyboard.press("Escape")
    run.close_sheet()
    run.check("value_view: the fabric dialog's preview keeps its colour", near(c, (255, 0, 0), 3), pixel=c)


def apply_a_fabric_stays_grey(run):
    turn_on(run)
    run.click("[data-side-tab=fabrics]")
    run.js("() => Q.editor.setSelection(['green'])")
    run.page.click(FABRIC_TILE.format(1))
    applied = run.js(PIECE_FABRIC, "green")
    run.js("() => Q.editor.clearSelection()")
    run.close_sheet()
    pointer_away(run)
    c = pixel(run, *middle(box(run, PIECE.format("green"))))
    run.js("() => Q.store.undo()")
    after_undo = run.js(IS_ON)
    run.check("value_view: a fabric applied while the view is on draws grey, and undo leaves the view on",
              applied == "red" and near(c, (RED_GREY,) * 3, 3) and after_undo is True,
              applied=applied, pixel=c, on_after_undo=after_undo)


def drag_still_moves_a_piece(run):
    turn_on(run)
    pointer_away(run)
    before = run.js(PIECE_X, "print")
    x, y = middle(box(run, PIECE.format("print")))
    step = box(run, PIECE.format("print"))["width"]  # 3″ on screen
    run.page.mouse.move(x, y)
    run.page.mouse.down()
    run.page.mouse.move(x + step, y, steps=6)
    run.page.mouse.up()
    after = run.js(PIECE_X, "print")
    pointer_away(run)
    c = pixel(run, *middle(box(run, PIECE.format("print"))))
    run.js("() => Q.store.undo()")
    run.check("value_view: a drag with the view on moves the piece, and it still draws grey",
              after - before > 2 and is_grey(c), before=before, after=after, pixel=c)


def export_keeps_colour(run):
    # A guard: export draws from the store, never from the canvas. setValueView is called only where it exists, so
    # the guard reads the export before the view was built too.
    run.js("() => Q.editor.setValueView && Q.editor.setValueView(true)")
    c = run.js(EXPORTED_RED)
    run.check("value_view: export draws the red square red with the view on (guard)", near(c, (255, 0, 0), 3), pixel=c)


# ---------------------------------------------------------------- the pill

def pill_turns_it_off(run):
    turn_on(run)
    named = run.page.get_by_role("button", name=PILL_NAME, exact=True).count()
    run.page.click("#value-pill", timeout=SHORT_WAIT)
    after = view(run)
    run.check(f"value_view: the pill, named {PILL_NAME}, turns the view off", named == 1 and after == OFF,
              named=named, after=after)


def pill_pressed_from_the_keyboard_gives_the_focus_to_the_canvas(run):
    """The pill hides itself when pressed; a focus on it goes to the canvas, not to the page."""
    turn_on(run)
    run.page.focus(CANVAS)
    run.page.keyboard.press("Tab")
    reached = run.js(FOCUSED_ID)
    run.page.keyboard.press("Space")
    after, focused = view(run), run.js(CANVAS_FOCUSED)
    run.check("value_view: Tab from the canvas to the pill and Space turn the view off, and the focus goes to the canvas",
              reached == "value-pill" and after == OFF and focused, reached=reached, after=after,
              focus=run.js(FOCUSED_ID))


def pill_fits_a_narrow_stage(run):
    run.page.set_viewport_size({"width": 900, "height": 800})
    turn_on(run)
    run.js(TWO_FRAMES)
    pill, stage = box(run, "#value-pill"), box(run, ".stage-wrap")
    run.js(SET_VIEW, False)
    run.page.set_viewport_size(run.viewport)
    run.check("value_view: at a window 900 px wide the pill fits inside the canvas",
              pill is not None and pill["width"] > 0 and pill["left"] >= stage["left"] and pill["right"] <= stage["right"],
              pill=pill, stage=stage)


def reload_turns_it_off(run):
    turn_on(run)
    run.page.reload()
    run.page.wait_for_function(BOOTED)
    after = view(run)
    run.check("value_view: a reload turns the view off", after == OFF, after=after)


CHECKS = [
    first_turn_on_says_why,
    button_and_key_toggle,
    script_turn_on_updates_controls,
    repeat_ignored,
    ignored_while_typing_or_in_a_dialog,
    ctrl_b_left_alone,
    ignored_during_a_drag,
    canvas_is_grey,
    swatch_matches_canvas,
    print_fabric_is_grey,
    selection_keeps_its_colour,
    no_line_between_pieces_of_one_fabric,
    ring_keeps_its_colour,
    guide_swatches_keep_colour,
    fabric_dialog_keeps_colour,
    apply_a_fabric_stays_grey,
    drag_still_moves_a_piece,
    export_keeps_colour,
    pill_turns_it_off,
    pill_pressed_from_the_keyboard_gives_the_focus_to_the_canvas,
    pill_fits_a_narrow_stage,
    reload_turns_it_off,
]


def run(run):
    run.open_app()
    off_at_load(run)
    attempt(run, CHECKS[0])  # on the freshly opened app, before anything else turns the view on
    run.js(LAY_QUILT)
    run.wait_until(LAID)
    for check in CHECKS[1:]:
        attempt(run, check)
