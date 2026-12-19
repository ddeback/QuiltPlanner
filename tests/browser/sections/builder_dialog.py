"""Section builder_dialog: the Shape builder's keyboard in drawing mode, its drawing board on Edit of a library shape,
and its Basic shape tab at a size too big to draw.

In drawing mode, Enter on a focused button or list is that control's own (it presses the button, or opens the list);
Enter anywhere else finishes the shape, and Backspace takes a corner off wherever the focus is. Edit on a built-in
shape fills the drawing board with that shape's own outline, never an earlier drawing. A size whose outline passes the
100,000″ reach limit says That shape is too big. in the size line, with no preview, no strip line and no size in the
suggested name.

A plain context, without touch. Each visit to the dialog ends with close_builder (it does nothing when the dialog is
shut), so a red check cannot block the next visit.
"""
from sections.builder_safety import (
    CORNERS,
    DIALOG_OPEN,
    DRAWING_MODE_OPEN,
    OUTLINE_CLOSED,
    click_corners,
    close_builder,
    open_drawing_board,
)
from sections.shapes import LIBRARY_HOLDS, SHAPE_DIALOG_CLOSED

NAME = "builder_dialog"
PHONE = False

TOO_BIG = "That shape is too big."
SQUARE_4 = [[0, 0], [4, 0], [4, 4], [0, 4]]
# The L of builder_safety with every number doubled: 8″ across, so it opens on the 12″ board.
L_8 = [[0, 0], [8, 0], [8, 4], [4, 4], [4, 8], [0, 8]]
THREE_CORNERS = [(0.2, 0.2), (0.6, 0.2), (0.4, 0.6)]

# A library of a 4″ square at its sizes and a drawn 8″ L, with one piece of the square at (2, 2).
LIBRARY = """(drawnL) => {
  const square = { id: 'sq', name: 'Square 4', type: 'square', params: { size: 4 }, points: Q.geo.buildShape('square', { size: 4 }) };
  const drawn = { id: 'drawn', name: 'Drawn L', type: 'custom', params: null, points: drawnL };
  const piece = { id: 'p0', shapeId: 'sq', x: 2, y: 2, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: 'white', fill: {} };
  Q.store.importProjectFile(JSON.stringify({ app: 'quilt-designer', version: 2, name: 'Builder dialog', quilt: { gridSize: 1 },
    shapes: [square, drawn], fabrics: [{ id: 'white', name: 'White', kind: 'color', color: '#ffffff' }], blocks: [],
    layout: { centre: { width: 36, height: 36, pieces: [piece], grids: [] }, borders: [] }, order: ['p0'] }));
}"""
SQ, DRAWN = 0, 1  # the library's order

FOCUSED = "() => { const a = document.activeElement; return a.id || (a.dataset && a.dataset.tab) || a.tagName; }"
BASIC_SHOWN = "() => !document.querySelector('#shape-dialog [data-pane=basic]').hidden"
BOARD_SIZE = "() => document.querySelector('#draw-board').value"
CLEAR_TOAST = "() => { document.querySelector('#toast').textContent = ''; }"
SNAPSHOT = "() => Q.store.snapshot()"
BASIC_TAB = """() => ({ dims: document.querySelector('#basic-dims').textContent, preview: !!document.querySelector('#basic-preview svg'),
  strip: document.querySelector('#basic-strip').textContent, name: document.querySelector('#shape-name').value,
  saveEnabled: !document.querySelector('#shape-save').disabled,
  refusal: { text: document.querySelector('#shape-refusal').textContent, hidden: document.querySelector('#shape-refusal').hidden } })"""
SHAPE_AND_PIECE = """() => { const s = Q.store.state, shape = s.shapes.find((x) => x.id === 'sq'), piece = s.pieces.find((x) => x.id === 'p0');
  return { type: shape.type, params: shape.params, points: shape.points, at: [piece.x, piece.y] }; }"""


def focus(run, selector):
    """Puts the keyboard focus on the control and returns what has it."""
    run.page.focus(selector)
    return run.js(FOCUSED)


def board_reading(run):
    """The corners less the board's top-left margin (as builder_safety reads them), whether the outline is closed, and
    the board size the list shows."""
    corners = run.js(CORNERS)
    if corners:
        left, top = min(x for x, _ in corners), min(y for _, y in corners)
        corners = [[round(x - left, 4), round(y - top, 4)] for x, y in corners]
    return {"corners": corners, "closed": run.js(OUTLINE_CLOSED), "board": run.js(BOARD_SIZE)}


def edit(run, index):
    run.library_button(index, "edit").click()
    run.wait_until(DIALOG_OPEN)


def console_count(run):
    return len(run.record["console"])


def new_drawing_with_three_corners(run):
    open_drawing_board(run)
    click_corners(run, THREE_CORNERS)


# ------------------------------------------------------------ finding 1: Enter on a control in drawing mode

def enter_on_save(run):
    run.js(CLEAR_TOAST)
    edit(run, DRAWN)
    run.wait_until(DRAWING_MODE_OPEN)
    focused = focus(run, "#shape-save")
    run.page.keyboard.press("Enter")
    closed = run.wait_until(SHAPE_DIALOG_CLOSED)
    toast = run.toast()
    run.check("builder_dialog: Enter on Save changes saves a drawn shape and closes the dialog",
              focused == "shape-save" and closed and toast == "Shape updated", focused=focused, closed=closed, toast=toast)
    close_builder(run)


def enter_on_cancel(run):
    before = run.js(SNAPSHOT)
    edit(run, DRAWN)
    run.wait_until(DRAWING_MODE_OPEN)
    focused = focus(run, "#shape-cancel")
    run.page.keyboard.press("Enter")
    closed = run.wait_until(SHAPE_DIALOG_CLOSED)
    same = run.js(SNAPSHOT) == before
    run.check("builder_dialog: Enter on Cancel closes the dialog and changes nothing",
              focused == "shape-cancel" and closed and same, focused=focused, closed=closed, same=same)
    close_builder(run)


def enter_on_undo_point(run):
    new_drawing_with_three_corners(run)
    focused = focus(run, "#draw-undo")
    run.page.keyboard.press("Enter")
    after = board_reading(run)
    run.check("builder_dialog: Enter on Undo point takes one corner off and does not finish the shape",
              focused == "draw-undo" and len(after["corners"]) == 2 and not after["closed"], focused=focused, after=after)
    close_builder(run)


def enter_on_basic_tab(run):
    new_drawing_with_three_corners(run)
    focused = focus(run, "#shape-dialog [data-tab=basic]")
    run.page.keyboard.press("Enter")
    basic_shown = run.js(BASIC_SHOWN)
    run.page.click("#shape-dialog [data-tab=draw]")
    run.wait_until(DRAWING_MODE_OPEN)
    after = board_reading(run)
    run.check("builder_dialog: Enter on the Basic shape tab opens that tab",
              focused == "basic" and basic_shown and len(after["corners"]) == 3 and not after["closed"],
              focused=focused, basic_shown=basic_shown, after=after)
    close_builder(run)


def enter_on_board_and_backspace_on_button(run):
    """Guard: Enter on the board finishes the shape, and Backspace keeps undoing a corner with a button focused."""
    new_drawing_with_three_corners(run)
    focus(run, "#draw-svg")
    run.page.keyboard.press("Enter")
    finished = board_reading(run)
    focused = focus(run, "#draw-undo")
    run.page.keyboard.press("Backspace")
    reopened = board_reading(run)
    run.page.keyboard.press("Backspace")
    undone = board_reading(run)
    run.check("builder_dialog: Enter on the board finishes the shape, and Backspace on a button takes a corner off",
              finished["closed"] and len(finished["corners"]) == 3 and focused == "draw-undo"
              and len(reopened["corners"]) == 3 and not reopened["closed"] and len(undone["corners"]) == 2 and not undone["closed"],
              finished=finished, focused=focused, reopened=reopened, undone=undone)
    close_builder(run)


def enter_on_board_list(run):
    new_drawing_with_three_corners(run)
    focused = focus(run, "#draw-board")
    run.page.keyboard.press("Enter")
    after = board_reading(run)
    run.page.keyboard.press("Escape")  # Enter opened the list; one Escape closes the list, not the dialog
    still_open = run.js(DIALOG_OPEN)
    run.check("builder_dialog: Enter on the Board list does not finish the shape",
              focused == "draw-board" and len(after["corners"]) == 3 and not after["closed"] and still_open,
              focused=focused, after=after, still_open=still_open)
    close_builder(run)


def enter_straight_after_edit_stays_in_drawing_mode(run):
    """Edit on a drawn shape opens on the Draw tab; Enter at once, with no focus set here, must not leave it."""
    edit(run, DRAWN)
    run.wait_until(DRAWING_MODE_OPEN)
    focused = run.js(FOCUSED)
    before = board_reading(run)
    run.page.keyboard.press("Enter")
    still_drawing = run.js(DRAWING_MODE_OPEN)
    after = board_reading(run)
    run.check("builder_dialog: Enter straight after Edit on a drawn shape stays in drawing mode",
              focused == "draw-svg" and still_drawing and after["closed"] and after == before,
              focused=focused, still_drawing=still_drawing, before=before, after=after)
    close_builder(run)


# ------------------------------------------------------------ finding 3: the drawing board of a built-in shape

def built_in_board_shows_its_outline(run):
    edit(run, DRAWN)  # leaves the 8″ L on the 12″ board, as any earlier visit would
    run.wait_until(DRAWING_MODE_OPEN)
    close_builder(run)
    edit(run, SQ)
    opened_on_basic = run.js(BASIC_SHOWN)
    run.page.click("#shape-dialog [data-tab=draw]")
    run.wait_until(DRAWING_MODE_OPEN)
    board = board_reading(run)
    run.check("builder_dialog: a built-in shape's drawing board shows its own outline",
              opened_on_basic and board == {"corners": SQUARE_4, "closed": True, "board": "6"},
              opened_on_basic=opened_on_basic, board=board)


def built_in_saved_from_board_keeps_its_outline(run):
    run.js(CLEAR_TOAST)
    run.page.click("#shape-save")
    closed = run.wait_until(SHAPE_DIALOG_CLOSED)
    saved, toast = run.js(SHAPE_AND_PIECE), run.toast()
    run.check("builder_dialog: saving a built-in shape from the drawing board keeps its outline",
              closed and toast == "Shape updated" and saved == {"type": "custom", "params": None, "points": SQUARE_4, "at": [2, 2]},
              closed=closed, toast=toast, saved=saved)
    close_builder(run)


def new_shape_board_is_empty(run):
    """Guard: a new shape starts with an empty board."""
    open_drawing_board(run)
    board = board_reading(run)
    run.check("builder_dialog: a new shape starts with an empty board",
              board == {"corners": [], "closed": False, "board": "12"}, board=board)
    close_builder(run)


# ------------------------------------------------------------ finding 9: a size too big to draw

def size_box(run):
    return run.page.locator("#param-form input").first


def too_big_says_so(run):
    run.click("#btn-new-shape")
    run.wait_until(DIALOG_OPEN)
    run.page.click('#type-grid [data-type="square"]')
    seen = {}
    for size in ["1e308", "1e100", "200000"]:
        before = console_count(run)
        size_box(run).fill(size)
        seen[size] = {**run.js(BASIC_TAB), "console": console_count(run) - before}
    run.page.click("#shape-save")  # enabled at 200000: Save refuses, as today
    refused = {"open": run.js(DIALOG_OPEN), **run.js(BASIC_TAB)["refusal"]}
    shows_line = all(s["dims"] == TOO_BIG and not s["preview"] and s["console"] == 0 for s in seen.values())
    run.check("builder_dialog: a size too big to draw says so, with no preview",
              shows_line and not seen["1e308"]["saveEnabled"] and seen["200000"]["saveEnabled"]
              and refused == {"open": True, "text": TOO_BIG, "hidden": False}, seen=seen, refused=refused)


def back_in_range(run):
    """Guard: a size back in range brings the preview and Save back."""
    size_box(run).fill("3")
    tab = run.js(BASIC_TAB)
    run.check("builder_dialog: a size back in range brings the preview and Save back",
              tab["dims"] == "3″ wide × 3″ tall" and tab["preview"] and tab["saveEnabled"] and tab["refusal"]["hidden"], tab=tab)


def too_big_has_no_strip_line(run):
    run.page.click('#type-grid [data-type="equilateral"]')  # a square's strip line is always empty
    at_default = run.js(BASIC_TAB)["strip"]
    seen = {}
    for size in ["200000", "1e308"]:
        size_box(run).fill(size)
        tab = run.js(BASIC_TAB)
        seen[size] = {"strip": tab["strip"], "dims": tab["dims"]}
    run.check("builder_dialog: a size too big to draw shows no strip line",
              at_default != "" and all(s == {"strip": "", "dims": TOO_BIG} for s in seen.values()), at_default=at_default, seen=seen)


def too_big_name_is_type_alone(run):
    run.page.click('#type-grid [data-type="square"]')
    size_box(run).fill("1e308")
    typed = run.js(BASIC_TAB)["name"]  # renamed by renderBasic itself, before any tab is switched
    run.page.click("#shape-dialog [data-tab=draw]")
    run.page.click("#shape-dialog [data-tab=basic]")
    too_big = run.js(BASIC_TAB)["name"]
    size_box(run).fill("3")
    back = run.js(BASIC_TAB)["name"]
    run.check("builder_dialog: the name of a shape too big to draw is its type alone",
              typed == "Square" and too_big == "Square" and back == "Square 3×3", typed=typed, too_big=too_big, back=back)
    close_builder(run)


def run(run):
    run.open_app()
    run.js(LIBRARY, L_8)
    run.wait_until(LIBRARY_HOLDS, arg=2)
    enter_on_save(run)
    enter_on_cancel(run)
    enter_on_undo_point(run)
    enter_on_basic_tab(run)
    enter_on_board_and_backspace_on_button(run)
    enter_on_board_list(run)
    enter_straight_after_edit_stays_in_drawing_mode(run)
    built_in_board_shows_its_outline(run)
    built_in_saved_from_board_keeps_its_outline(run)
    new_shape_board_is_empty(run)
    too_big_says_so(run)
    back_in_range(run)
    too_big_has_no_strip_line(run)
    too_big_name_is_type_alone(run)
