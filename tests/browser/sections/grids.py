"""Section grids: a grid's pieces in the side panel and under the pointer (design §9.1, task 1.7 of the format 2 plan), the
Change the side panel offers for what laid them (design §9.3, task 2.3), and the Border section's line for strips of more
than one border, which have no one Change (§9.4).

Each check lays the Nine Patch of the blocks section (nine 3″ squares) and repeats it with Repeat, snapping off, the
quilt fitted to the stage and nothing selected. The toasts the editor and the panel show are counted in
window.toastsSeen, so a toast shown twice is seen twice.
"""
from playwright.sync_api import Error as PlaywrightError

from sections.blocks import (ADD_PLAIN_SQUARE, BLOCKS_STAY, DIALOG_CLOSED, DIALOG_OPEN, LAY_NINE, LINE_IS, PIECE_COUNT_IS,
                             SELECTION_SIZE_IS, SHORT_WAIT, TOAST_IS, select, type_counts)
from sections.canvas import LOG_POINTER, MOVED_BY, move_through, piece_middle, press_at, release

NAME = "grids"
PHONE = False

BLOCKS_LAY = "Plain blocks and setting triangles stay where the blocks lay them: to change them, click Change blocks"
MIXED_LINE = ("This selection holds linked blocks and other pieces. Unlink frees the blocks, whose pieces stay in their grid: "
              "Repeat as a block takes only loose pieces.")
# The Block section's line for a selection holding a whole grid and other pieces: Unlink unlinks that grid whole.
WHOLE_GRID_LINE = "The whole grid is selected: Unlink makes all it lays plain pieces."
FREED_PIECES_STAY = "Pieces freed by Unlink stay in their grid: to repeat them, click Change blocks in the Quilt panel, then Unlink"
# The Grid section's line for pieces that move only with their grid, for a cell's own pieces, which move on their own,
# and for part of one linked block, which moves in every block.
LAID_LINE = "Laid in a grid. Select the whole grid to move it."
OWN_PIECE_LINE = "In a grid. A drag moves it on its own; to move the grid, select the whole grid."
OWN_PIECES_LINE = "In a grid. A drag moves them on their own; to move the grid, select the whole grid."
PART_LINE = "In a grid. A drag moves this piece in every block; to move the grid, select the whole grid."
PARTS_LINE = "In a grid. A drag moves these pieces in every block; to move the grid, select the whole grid."
LOCKED_PART_LINE = "In a grid. To move the grid, select the whole grid."
# The Border section's line for strips of more than one border, which have no one Change.
BORDERS_REACHED = "These strips stay where their borders lay them: to change a border, click Change border in the Quilt panel."
UNLINKED = "Unlinked — Ctrl+Z to undo"

# The nine squares repeated with these answers (Q.blocks.repeat's), applied as one change; then snapping off, nothing
# selected or focused, no toast, the quilt fitted, and the toasts counted from here. Returns the piece count, 0 when
# Repeat refused.
REPEAT_NINE = """(answers) => { const ids = Q.store.state.pieces.map((p) => p.id);
  const change = Q.blocks.repeat(Q.store.state, ids, { name: 'Block 1', ...answers }, Q.store.uid);
  if (!Q.quiltEdits.applyChange(change).applied) return 0;
  Object.assign(Q.store.state.quilt, { snapGrid: false, snapPieces: false });
  Q.editor.setSelection([]);
  Q.editor.fit();
  if (document.activeElement) document.activeElement.blur();
  document.querySelector('#toast').textContent = '';
  if (!window.toastsSeen) {
    const toast = Q.ui.toast;
    window.toastsSeen = [];
    Q.ui.toast = (...args) => { window.toastsSeen.push(args[0]); return toast(...args); };
  }
  window.toastsSeen.length = 0;
  return Q.store.state.pieces.length; }"""
# The quilt's tree as text, the view's corner, the toasts seen and the selection.
NOW = """() => { const s = Q.store.state;
  return { tree: JSON.stringify({ blocks: s.blocks, layout: s.layout, order: s.order }), view: [Q.editor.view.x, Q.editor.view.y],
    toasts: [...window.toastsSeen], selection: [...Q.editor.selection].sort(), pieces: s.pieces.length,
    grids: s.layout.centre.grids.map((g) => [g.left, g.top]), kinds: [...new Set(s.pieces.map((p) => p.origin.kind))].sort() }; }"""
# The ids of the pieces the grid lays in cell `cell` as a copy's parts, in drawing order.
COPY_IDS = "(cell) => Q.store.state.pieces.filter((p) => p.origin.kind === 'part' && p.origin.cell === cell).map((p) => p.id)"
# The ids of the pieces of one kind ('plain', 'cell', 'loose'…), in drawing order.
KIND_IDS = "(kind) => Q.store.state.pieces.filter((p) => p.origin.kind === kind).map((p) => p.id)"
ALL_IDS = "() => Q.store.state.pieces.map((p) => p.id)"
# [x, y, rotation, flipX, flipY, scale] of the given pieces, by id, as the quilt has them now.
PLACED = """(ids) => Object.fromEntries(Q.store.state.pieces.filter((p) => ids.includes(p.id))
  .map((p) => [p.id, [p.x, p.y, p.rotation, p.flipX, p.flipY, p.scale]]))"""
# A side panel section's line, the labels of its action buttons, and its Change row as [name, button label] (null when it
# has none), by its kind ('block' or 'grid'); null when the panel has no such section.
SECTION = """(kind) => { const s = document.querySelector(`#inspector .${kind}-section`); if (!s) return null;
  const row = s.querySelector('.change-row');
  return { line: s.querySelector(`.${kind}-line`).textContent, buttons: [...s.querySelectorAll(`.${kind}-actions button`)].map((b) => b.textContent.trim()),
    change: row && [row.querySelector('.change-name').textContent, row.querySelector('button').textContent.trim()] }; }"""
# The side panel's Change row, [name, button label], or null when it shows none.
CHANGE_ROW = """() => { const row = document.querySelector('#inspector .grid-section .change-row');
  return row && [row.querySelector('.change-name').textContent, row.querySelector('button').textContent.trim()]; }"""
CHANGE_ROW_IS = "(want) => JSON.stringify((" + CHANGE_ROW + ")()) === JSON.stringify(want)"
SECTION_LINE_IS = """([kind, line]) => { const p = document.querySelector(`#inspector .${kind}-section .${kind}-line`);
  return !!p && p.textContent === line; }"""
# Which of the panel's transform controls are shown.
CONTROLS = """() => ({ rotate: document.querySelectorAll('#inspector [data-rot]').length, mirror: document.querySelectorAll('#inspector [data-flip]').length,
  size: !!document.querySelector('#s-scale'), position: !!document.querySelector('#s-x') && !!document.querySelector('#s-y'),
  remove: !!document.querySelector('#s-del') })"""
TOASTS_ARE = "(n) => window.toastsSeen.length === n"
GRID_HEADING_FOCUSED = "() => document.activeElement === document.querySelector('#inspector .grid-section h4')"
GRID_COUNT_IS = "(n) => Q.store.state.layout.centre.grids.length === n"
# True once every one of the given pieces is a cell's own piece, as Unlink leaves a freed block's.
ALL_IN_CELLS = "(ids) => Q.store.state.pieces.filter((p) => ids.includes(p.id)).every((p) => p.origin.kind === 'cell')"
MOVES = "(ids) => Q.quiltEdits.moveBy(Q.store.state, ids, 1, 0).ok"
GRIDS_ARE_NOT = "(places) => JSON.stringify(Q.store.state.layout.centre.grids.map((g) => [g.left, g.top])) !== JSON.stringify(places)"


def attempt(run, check):
    """Runs one check; an error the page raises fails that check and the next ones still run."""
    try:
        check(run)
    except PlaywrightError as exc:
        run.check(f"grids: {check.__name__} raised", False, error=str(exc).splitlines()[0])


def lay_grid(run, answers):
    """The nine squares repeated with `answers`. Returns the quilt's piece count, 0 when Repeat refused."""
    run.js(LAY_NINE)
    run.wait_until(PIECE_COUNT_IS, arg=9)
    run.js(LOG_POINTER)
    return run.js(REPEAT_NINE, answers)


def drag(run, piece_id, offsets):
    origin = piece_middle(run, piece_id)
    press_at(run, origin)
    move_through(run, origin, offsets)
    release(run)


def drag_on_a_whole_block_pans(run):
    laid = lay_grid(run, {"across": 3, "down": 3}) == 81
    block = run.js(COPY_IDS, 4)
    select(run, block)
    before = run.js(NOW)
    drag(run, block[0], [(10, 5), (30, 15), (60, 30)])
    after = run.js(NOW)
    run.check("grids: a drag on a whole block of a 3 × 3 grid pans the view, the block stays and the refusal shows once",
              laid and after["tree"] == before["tree"] and after["view"] != before["view"] and after["toasts"] == [BLOCKS_STAY]
              and after["selection"] == sorted(block), toasts=after["toasts"], view=[before["view"], after["view"]],
              unchanged=after["tree"] == before["tree"])


def drag_on_a_one_by_one_grid_moves_it(run):
    laid = lay_grid(run, {"across": 1, "down": 1}) == 9
    ids = run.js(ALL_IDS)
    select(run, ids)
    expected = run.js(MOVED_BY, [ids, 60, 30])
    drag(run, ids[0], [(20, 10), (40, 20), (60, 30)])
    moved = run.wait_until(GRIDS_ARE_NOT, arg=[[0, 0]])
    after = run.js(NOW)
    run.check("grids: a drag on the block of a 1 × 1 grid moves the grid, as moveBy gives, with no toast",
              laid and moved and run.js(PLACED, ids) == expected and after["toasts"] == [] and after["kinds"] == ["part"],
              grids=after["grids"], toasts=after["toasts"], placed=run.js(PLACED, ids), expected=expected)


def laid_pieces_keep_their_controls_and_refuse(run):
    laid = lay_grid(run, {"across": 3, "down": 3, "layout": "alternate"}) == 49
    plain = run.js(KIND_IDS, "plain")
    select(run, plain[:1])
    controls = run.js(CONTROLS)
    before = run.js(NOW)
    run.click('#inspector [data-rot="90"]', timeout=SHORT_WAIT)
    turned = run.wait_until(TOASTS_ARE, arg=1)
    run.click("#s-del", timeout=SHORT_WAIT)
    deleted = run.wait_until(TOASTS_ARE, arg=2)
    after = run.js(NOW)
    run.check("grids: a plain block keeps Rotate, Mirror, Size, Position and Delete, and Rotate and Delete answer with the refusal",
              laid and len(plain) == 4 and controls == {"rotate": 4, "mirror": 2, "size": True, "position": True, "remove": True}
              and turned and deleted and after["toasts"] == [BLOCKS_LAY, BLOCKS_LAY] and after["tree"] == before["tree"],
              controls=controls, toasts=after["toasts"], unchanged=after["tree"] == before["tree"])


def select_the_whole_grid_then_unlink(run):
    laid = lay_grid(run, {"across": 3, "down": 3, "layout": "alternate"}) == 49
    plain = run.js(KIND_IDS, "plain")
    select(run, plain[:1])
    offered = run.wait_until(SECTION_LINE_IS, arg=["grid", LAID_LINE])
    partial = run.js(SECTION, "grid")
    run.click("#s-select-grid", timeout=SHORT_WAIT)
    everything = run.wait_until(SELECTION_SIZE_IS, arg=49)
    whole_line = "The whole grid is selected. A drag moves it, with all it lays."
    said = run.wait_until(SECTION_LINE_IS, arg=["grid", whole_line])
    focused = run.js(GRID_HEADING_FOCUSED)
    block = run.js(SECTION, "block")
    run.check("grids: a plain block's panel offers Select the whole grid, which selects all 49 pieces; the focus goes to the "
              "Grid heading and the Block section offers Unlink",
              laid and offered and partial == {"line": LAID_LINE, "buttons": ["Select the whole grid"],
                                               "change": ["Block 1: 5 linked blocks", "Change blocks…"]} and everything and said
              and focused and block is not None and block["buttons"] == ["Unlink"],
              partial=partial, block=block, focused=focused)
    run.click("#s-unlink", timeout=SHORT_WAIT)
    freed = run.wait_until(GRID_COUNT_IS, arg=0)
    after = run.js(NOW)
    moved = run.js("(id) => Q.quiltEdits.moveBy(Q.store.state, [id], 1, 0).ok", plain[0])
    run.click("#btn-undo")
    back = run.wait_until(GRID_COUNT_IS, arg=1)
    run.check("grids: Unlink on the whole grid makes every piece it lays loose, a former plain block then moves, and one undo "
              "brings the grid back", freed and after["kinds"] == ["loose"] and after["pieces"] == 49 and moved and back,
              kinds=after["kinds"], pieces=after["pieces"], moved=moved)


def select_all_then_delete_empties_the_quilt(run):
    count = lay_grid(run, {"across": 2, "down": 2, "setting": "onPoint"})
    run.page.focus("#stage .quilt-canvas")
    run.page.keyboard.press("Control+a")
    run.wait_until(SELECTION_SIZE_IS, arg=count)
    run.page.keyboard.press("Delete")
    empty = run.wait_until(PIECE_COUNT_IS, arg=0)
    after = run.js(NOW)
    run.check("grids: Ctrl+A then Delete on blocks set on point empties the quilt, setting triangles and all",
              count > 45 and empty and after["grids"] == [] and after["toasts"] == [], count=count, after=after["grids"])


def mixed_selection_line_and_freed_pieces_refused(run):
    laid = lay_grid(run, {"across": 3, "down": 4}) == 108
    run.js(ADD_PLAIN_SQUARE)
    run.wait_until(PIECE_COUNT_IS, arg=109)
    second = run.js(COPY_IDS, 1)
    select(run, second + ["plain"])
    said = run.wait_until(SECTION_LINE_IS, arg=["block", MIXED_LINE])
    mixed = run.js(SECTION, "block")
    run.click("#s-unlink", timeout=SHORT_WAIT)
    run.wait_until("(ids) => Q.store.state.pieces.filter((p) => ids.includes(p.id)).every((p) => p.origin.kind === 'cell')", arg=second)
    select(run, second + ["plain"])
    run.click("#s-repeat", timeout=SHORT_WAIT)
    run.wait_until(DIALOG_OPEN)
    type_counts(run, "2", "1")
    refused = run.wait_until(LINE_IS, arg=FREED_PIECES_STAY)
    line = run.js("() => document.querySelector('#repeat-line').textContent")
    run.page.keyboard.press("Escape")
    run.wait_until(DIALOG_CLOSED)
    run.check("grids: whole blocks with another piece read the mixed line with Unlink; after Unlink, Repeat refuses the freed "
              "pieces with words that name Change blocks and its Unlink",
              laid and said and mixed == {"line": MIXED_LINE, "buttons": ["Unlink"], "change": None} and refused, mixed=mixed, line=line)
    run.close_sheet()


def freed_pieces_say_they_move_on_their_own(run):
    """A block freed by Unlink keeps its place in the grid as a cell's own pieces, which a drag moves on their own (design
    §9.1), so the Grid section says so, with Select the whole grid; held after Unlink or selected again."""
    laid = lay_grid(run, {"across": 3, "down": 3}) == 81
    block = run.js(COPY_IDS, 4)
    select(run, block)
    run.click("#s-unlink", timeout=SHORT_WAIT)
    freed = run.wait_until("(ids) => Q.store.state.pieces.filter((p) => ids.includes(p.id)).every((p) => p.origin.kind === 'cell')", arg=block)
    run.wait_until(SECTION_LINE_IS, arg=["grid", OWN_PIECES_LINE])
    held = run.js(SECTION, "grid")
    select(run, block[:1])
    run.wait_until(SECTION_LINE_IS, arg=["grid", OWN_PIECE_LINE])
    one = run.js(SECTION, "grid")
    moves = run.js("(ids) => Q.quiltEdits.moveBy(Q.store.state, ids, 1, 0).ok", block[:1])
    run.check("grids: pieces freed by Unlink read that a drag moves them on their own, with Select the whole grid, and they move",
              laid and freed and held == {"line": OWN_PIECES_LINE, "buttons": ["Select the whole grid"], "change": None}
              and one == {"line": OWN_PIECE_LINE, "buttons": ["Select the whole grid"], "change": None} and moves,
              held=held, one=one, moves=moves)
    run.close_sheet()


def side_panel_unlink_says_unlinked(run):
    """The m4 review, M17: the side panel's Unlink says what it did, in the toast Change's Unlink… shows."""
    laid = lay_grid(run, {"across": 3, "down": 3}) == 81
    block = run.js(COPY_IDS, 4)
    select(run, block)
    run.click("#s-unlink", timeout=SHORT_WAIT)
    freed = run.wait_until(ALL_IN_CELLS, arg=block)
    said = run.wait_until(TOAST_IS, arg=UNLINKED)
    run.check("grids: the side panel's Unlink says \"Unlinked — Ctrl+Z to undo\"", laid and freed and said, toast=run.toast())
    run.close_sheet()


def whole_grid_with_a_freed_block_says_unlink_takes_it_all(run):
    """The m4 review, I4.1: Unlink unlinks a whole grid among the selection whole, its freed blocks too, so the Block
    section says so rather than that the blocks' pieces stay in their grid."""
    laid = lay_grid(run, {"across": 3, "down": 3}) == 81
    block = run.js(COPY_IDS, 4)
    select(run, block)
    run.click("#s-unlink", timeout=SHORT_WAIT)
    freed = run.wait_until(ALL_IN_CELLS, arg=block)
    select(run, run.js(ALL_IDS))
    said = run.wait_until(SECTION_LINE_IS, arg=["block", WHOLE_GRID_LINE])
    section = run.js(SECTION, "block")
    run.click("#s-unlink", timeout=SHORT_WAIT)
    unlinked = run.wait_until(GRID_COUNT_IS, arg=0)
    after = run.js(NOW)
    run.check("grids: a 3 × 3 grid with one block freed, all selected, reads that Unlink makes all it lays plain pieces, and "
              "Unlink leaves no grid and every piece loose",
              laid and freed and said and section == {"line": WHOLE_GRID_LINE, "buttons": ["Unlink"], "change": None}
              and unlinked and after["kinds"] == ["loose"] and after["pieces"] == 81,
              section=section, kinds=after["kinds"], grids=after["grids"])
    run.close_sheet()


def a_part_reads_that_a_drag_moves_it_in_every_block(run):
    """The m4 review, I4.3: part of one linked block moves, in every block, as the Block section says, and the Grid section
    agrees. Parts of two blocks, which a drag refuses, read that the whole grid moves."""
    laid = lay_grid(run, {"across": 3, "down": 3}) == 81
    block, next_block = run.js(COPY_IDS, 4), run.js(COPY_IDS, 5)
    select(run, block[:1])
    one_said = run.wait_until(SECTION_LINE_IS, arg=["grid", PART_LINE])
    one, one_block = run.js(SECTION, "grid"), run.js(SECTION, "block")
    one_moves = run.js(MOVES, block[:1])
    select(run, block[:2])
    two_said = run.wait_until(SECTION_LINE_IS, arg=["grid", PARTS_LINE])
    select(run, [block[0], next_block[0]])
    apart_said = run.wait_until(SECTION_LINE_IS, arg=["grid", LAID_LINE])
    apart_moves = run.js(MOVES, [block[0], next_block[0]])
    run.js("() => Q.store.setLocked(true)")
    select(run, block[:1])
    locked_said = run.wait_until(SECTION_LINE_IS, arg=["grid", LOCKED_PART_LINE])
    run.js("() => Q.store.setLocked(false)")
    run.check("grids: one part of a linked block reads that a drag moves it in every block, two read these pieces, and it "
              "moves; parts of two blocks read Laid in a grid and do not move; locked, the line only says to select the grid",
              laid and one_said and one == {"line": PART_LINE, "buttons": ["Select the whole grid"], "change": ["Block 1: 9 linked blocks", "Change blocks…"]}
              and one_block["line"].startswith("One piece of Block 1, linked in 9 blocks. A change to it here (fabric, move,")
              and one_moves and two_said and apart_said and not apart_moves and locked_said,
              one=one, block_line=one_block["line"], moves=[one_moves, apart_moves])
    run.close_sheet()


# Two borders, 2″ then 1″, round the quilt as two changes; the id of a strip of border i.
ADD_TWO_BORDERS = """() => [2, 1].every((width) =>
  Q.quiltEdits.applyChange(Q.borders.addBorder(Q.store.state, { width, fabricId: null }, Q.store.uid)).applied)"""
STRIP_OF = "(i) => Q.store.state.pieces.find((p) => p.origin.node === 'border:' + i).id"


def strips_of_two_borders_point_to_the_quilt_panel(run):
    """The m4 review, M16: strips of two borders have no one Change, so the Border section points to the Quilt panel in
    the words of the §9.4 refusals."""
    laid = lay_grid(run, {"across": 2, "down": 2}) == 36 and run.js(ADD_TWO_BORDERS)
    select(run, [run.js(STRIP_OF, 0), run.js(STRIP_OF, 1)])
    said = run.wait_until(SECTION_LINE_IS, arg=["border", BORDERS_REACHED])
    section = run.js(SECTION, "border")
    run.check("grids: strips of two borders read that a border changes with Change border in the Quilt panel",
              laid and said and section == {"line": BORDERS_REACHED, "buttons": [], "change": None}, section=section)
    run.close_sheet()


NOTICE_IS ="(text) => { const t = document.querySelector('#notice-text'); return !!t && t.textContent === text; }"


def duplicate_past_the_grid_limit_says_so(run):
    """The task 1.7 review, I2: 506 whole blocks duplicated into a quilt of one grid make 499 new 1 × 1 grids; the other
    7 are added as loose pieces, and a notice says so."""
    laid = lay_grid(run, {"across": 23, "down": 22}) == 4554
    run.page.focus("#stage .quilt-canvas")
    run.page.keyboard.press("Control+a")
    run.wait_until(SELECTION_SIZE_IS, arg=4554)
    run.page.keyboard.press("Control+d")
    doubled = run.wait_until(PIECE_COUNT_IS, arg=9108, timeout_ms=15000)
    said = run.wait_until(NOTICE_IS, arg="7 blocks were left unlinked: the most a quilt can hold is 500 grids")
    after = run.js(NOW)
    run.check("grids: duplicating 506 whole blocks into a quilt of one grid makes 499 grids, and a notice says 7 blocks were left unlinked",
              laid and doubled and said and len(after["grids"]) == 500,
              grids=len(after["grids"]), notice=run.js("() => document.querySelector('#notice-text').textContent"))
    run.js("() => Q.ui.closeNotice()")


# ------------------------------------------------------------ the side panel's Change (design §9.3, task 2.3)

# Add sashing over the quilt's one grid (or its loose pieces) as one change: 3 × 3, 2″ wide, with the answers given.
SASH = """(answers) => Q.quiltEdits.applyChange(Q.borders.addSashing(Q.store.state,
    { cols: 3, rows: 3, width: 2, cornerstones: false, fabricId: null, cornerFabricId: null, ...answers }, Q.store.uid)).applied"""
DIALOG_TITLE = "(name) => { const d = document.querySelector(`#${name}-dialog`); return d.open ? d.querySelector('h2').textContent : ''; }"


def change_row_of(run, ids, want, line=LAID_LINE):
    """Selects `ids` and returns the side panel's Change row once it reads `want` (or what it reads when it never does),
    after the Grid section's line reads `line`."""
    select(run, ids)
    run.wait_until(SECTION_LINE_IS, arg=["grid", line])
    run.wait_until(CHANGE_ROW_IS, arg=want)
    return run.js(CHANGE_ROW)


def opens_titled(run, name):
    """Clicks the side panel's Change button; returns the title of the dialog it opens, then closes it."""
    run.click("#inspector .change-row button", timeout=SHORT_WAIT)
    run.wait_until(DIALOG_TITLE, arg=name)
    title = run.js(DIALOG_TITLE, name)
    run.page.keyboard.press("Escape")
    run.wait_until(f"() => !document.querySelector('#{name}-dialog').open")
    return title


def strip_and_cornerstone_offer_change_sashing(run):
    laid = lay_grid(run, {"across": 3, "down": 3}) == 81 and run.js(SASH, {"cornerstones": True})
    strip = change_row_of(run, run.js(KIND_IDS, "strip")[:1], ["Sashing", "Change sashing…"])
    title = opens_titled(run, "sashing")
    cornerstone = change_row_of(run, run.js(KIND_IDS, "cornerstone")[:1], ["Sashing", "Change sashing…"])
    run.check("grids: a sashing strip or a cornerstone selected shows \"Sashing\" and \"Change sashing…\", which opens Change sashing",
              laid and strip == ["Sashing", "Change sashing…"] and cornerstone == strip and title == "Change sashing",
              strip=strip, cornerstone=cornerstone, title=title)
    run.close_sheet()


def part_plain_and_triangle_offer_change_blocks(run):
    laid = lay_grid(run, {"across": 3, "down": 3, "layout": "alternate"}) == 49
    part = change_row_of(run, run.js(COPY_IDS, 0)[:1], ["Block 1: 5 linked blocks", "Change blocks…"], PART_LINE)
    plain = change_row_of(run, run.js(KIND_IDS, "plain")[:1], ["Block 1: 5 linked blocks", "Change blocks…"])
    title = opens_titled(run, "repeat")
    on_point = lay_grid(run, {"across": 2, "down": 2, "setting": "onPoint"}) > 0
    triangle = change_row_of(run, run.js(KIND_IDS, "triangle")[:1], ["Setting triangles", "Change blocks…"])
    run.check("grids: a part, a plain block and a setting triangle show Change blocks with the grid's own count, which opens "
              "Change blocks",
              laid and on_point and part == ["Block 1: 5 linked blocks", "Change blocks…"] and plain == part
              and triangle == ["Setting triangles", "Change blocks…"] and title == "Change blocks",
              part=part, plain=plain, triangle=triangle, title=title)
    run.close_sheet()


def drawn_pieces_and_two_targets_offer_no_change(run):
    run.js(LAY_NINE)
    run.wait_until(PIECE_COUNT_IS, arg=9)
    pieced = run.js(SASH, {"width": 1}) and run.js("() => Q.store.state.layout.centre.grids[0].arrangement === 'pieced'")
    cell = change_row_of(run, run.js(KIND_IDS, "cell")[:1], None, OWN_PIECE_LINE)
    strip = change_row_of(run, run.js(KIND_IDS, "strip")[:1], ["Sashing", "Change sashing…"])
    run.check("grids: a cell piece of a grid of drawn pieces shows no Change, and its sashing strip shows Change sashing",
              pieced and cell is None and strip == ["Sashing", "Change sashing…"], cell=cell, strip=strip)
    laid = lay_grid(run, {"across": 3, "down": 3}) == 81 and run.js(SASH, {})
    run.js(ADD_PLAIN_SQUARE)
    run.wait_until(PIECE_COUNT_IS, arg=81 + 8 + 1)  # the blocks, 8 strips, the square
    strip_and_block = change_row_of(run, run.js(KIND_IDS, "strip")[:1] + run.js(COPY_IDS, 0)[:1], None)
    block_and_loose = change_row_of(run, run.js(COPY_IDS, 0)[:1] + ["plain"], None, PART_LINE)
    run.check("grids: a sashing strip with a block of the same grid, or a block with a loose piece, shows no Change",
              laid and strip_and_block is None and block_and_loose is None, strip_and_block=strip_and_block, block_and_loose=block_and_loose)
    run.close_sheet()


CHECKS = [
    drag_on_a_whole_block_pans,
    drag_on_a_one_by_one_grid_moves_it,
    laid_pieces_keep_their_controls_and_refuse,
    select_the_whole_grid_then_unlink,
    select_all_then_delete_empties_the_quilt,
    mixed_selection_line_and_freed_pieces_refused,
    freed_pieces_say_they_move_on_their_own,
    side_panel_unlink_says_unlinked,
    whole_grid_with_a_freed_block_says_unlink_takes_it_all,
    a_part_reads_that_a_drag_moves_it_in_every_block,
    strips_of_two_borders_point_to_the_quilt_panel,
    strip_and_cornerstone_offer_change_sashing,
    part_plain_and_triangle_offer_change_blocks,
    drawn_pieces_and_two_targets_offer_no_change,
    duplicate_past_the_grid_limit_says_so,
]


def run(run):
    run.open_app()
    for check in CHECKS:
        attempt(run, check)
