"""Section change_layout: the Change sashing, Change blocks and Change border dialogs (design §9.3, tasks 2.2b and 3.2 of
the format 2 plan).

Each check lays the Nine Patch of the blocks section (nine 3″ squares), repeats it with Repeat and, when it says so, adds
sashing or borders, then opens a Change dialog as a quilter does (task 2.3): from the Quilt panel's list with nothing
selected, from the side panel's Change button, or by Add sashing on a grid that has sashing. The toasts are counted in
window.toastsSeen, as the grids section counts them.
"""
from playwright.sync_api import Error as PlaywrightError

from sections.blocks import ADD_LOOSE, LAY_NINE, PIECE_COUNT_IS, SHORT_WAIT
from sections.grids import KIND_IDS, SASH, SECTION_LINE_IS, lay_grid

NAME = "change_layout"
PHONE = False

NINE_IDS = [f"n{i}" for i in range(1, 10)]
LOCKED_LINE = "The layout is locked: only fabrics can change"

# Counts the toasts shown from here on in window.toastsSeen, as the grids section does.
COUNT_TOASTS = """() => { if (!window.toastsSeen) { const toast = Q.ui.toast; window.toastsSeen = [];
    Q.ui.toast = (...args) => { window.toastsSeen.push(args[0]); return toast(...args); }; }
  window.toastsSeen.length = 0; }"""
# The nine squares alone repeated with Repeat's answers, so a piece added beside them stays loose.
REPEAT_NINE_IDS = """([ids, answers]) =>
  Q.quiltEdits.applyChange(Q.blocks.repeat(Q.store.state, ids, { name: 'Block 1', ...answers }, Q.store.uid)).applied"""
# A loose 3″ square, id `over`, with its top left corner at (19, 1): beside a grid two blocks wide, under a third column.
ADD_OVER = """() => { ADD_LOOSE
  const over = { id: 'over', shapeId: 'sq3', x: 20.5, y: 2.5, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: 'navy', fill: {} };
  return Q.quiltEdits.applyChange(addLoose(Q.store.state, [over], {})).applied; }""".replace("ADD_LOOSE", ADD_LOOSE)
# A loose 3″ square, id `corner`, in the centre's frame at (-3, -3) to (0, 0): on the top left corner of a 3″ border.
ADD_ON_BORDER = """() => { ADD_LOOSE
  const corner = { id: 'corner', shapeId: 'sq3', x: -1.5, y: -1.5, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: 'navy', fill: {} };
  return Q.quiltEdits.applyChange(addLoose(Q.store.state, [corner], {})).applied; }""".replace("ADD_LOOSE", ADD_LOOSE)
GIVE_FABRIC = "([ids, fabricId]) => Q.quiltEdits.applyChange(Q.quiltEdits.assignFabric(Q.store.state, ids, fabricId)).applied"
DELETE = "(ids) => Q.quiltEdits.applyChange(Q.quiltEdits.removePieces(Q.store.state, ids)).applied"
SELECT = "(ids) => Q.editor.setSelection(ids)"
# The Quilt panel's Change button for the quilt's one grid.
QUILT_PANEL_CHANGE = '#inspector .whole-quilt-section .change-row button[data-change="{}"]'
# The Quilt panel's Change button for this node (a grid id or border:<i>).
QUILT_PANEL_NODE_CHANGE = '#inspector .whole-quilt-section .change-row button[data-node="{}"]'
# The name the Quilt panel shows on the row of the Change button for a node, or null.
QUILT_PANEL_ROW_NAME = """(node) => {
  const button = document.querySelector(`#inspector .whole-quilt-section .change-row button[data-node="${node}"]`);
  const name = button && button.closest('.change-row').querySelector('.change-name');
  return name ? name.textContent : null;
}"""
SIDE_PANEL_CHANGE = "#inspector .grid-section .change-row button"
BORDER_SIDE_PANEL_CHANGE = "#inspector .border-section .change-row button"
# Borders of these widths in Cream round the quilt, innermost first, each its own undo step.
ADD_BORDERS = """(widths) => widths.every((width) =>
  Q.quiltEdits.applyChange(Q.borders.addBorder(Q.store.state, { width, fabricId: 'cream' }, Q.store.uid)).applied)"""
# Each border's width and fabric, innermost first.
BORDERS = "() => Q.store.state.layout.borders.map((border) => ({ width: border.width, fabric: border.fabric }))"
# The ids of border `i`'s strips.
STRIP_IDS = "(i) => Q.store.state.pieces.filter((p) => p.origin.node === 'border:' + i).map((p) => p.id)"
# The side panel's Border section's Change row as [name, button label], or null.
BORDER_ROW = """() => { const row = document.querySelector('#inspector .border-section .change-row');
  return row ? [row.querySelector('.change-name').textContent, row.querySelector('button').textContent] : null; }"""
QUILT_HEADING_FOCUSED = """() => { const h = document.querySelector('#inspector .insp-head h3');
  return document.activeElement === h && h.textContent === 'Quilt'; }"""
OPEN_REPEAT = "(ids) => Q.quiltTools.open('repeat', { pieceIds: ids })"
SET_LOCKED = "(isLocked) => Q.store.setLocked(isLocked)"

# The quilt's tree as text, its size, its first grid's counts and sashing, and the toasts seen.
NOW = """() => { const s = Q.store.state, [grid] = s.layout.centre.grids;
  return { tree: JSON.stringify({ blocks: s.blocks, layout: s.layout, order: s.order }), size: [s.quilt.width, s.quilt.height],
    grids: s.layout.centre.grids.length, counts: grid ? [grid.across, grid.down] : null,
    sashing: grid && grid.sashing ? { width: grid.sashing.width, fabric: grid.sashing.fabric } : null,
    toasts: [...window.toastsSeen], selection: [...Q.editor.selection].sort(), pieces: s.pieces.length }; }"""
# What a dialog shows: its title, its Apply button's words and state, its line and how it is styled, the controls that can
# be used (enabled and not hidden), Show, the focused control, and whether a control is hidden.
DIALOG = """(name) => { const d = document.querySelector(`#${name}-dialog`), line = document.querySelector(`#${name}-line`);
  const go = document.querySelector(`#${name}-go`), show = document.querySelector(`#${name}-show`);
  const isShown = (e) => !!e && !e.closest('[hidden]');
  return { open: d.open, title: d.querySelector('h2').textContent, go: go.textContent.trim(), goDisabled: go.disabled,
    line: line.textContent, refused: line.classList.contains('refused'), invalid: d.querySelectorAll('[aria-invalid]').length,
    usable: [...d.querySelectorAll('.modal-body input, .modal-body select, .modal-body button')].filter((c) => !c.disabled && isShown(c)).map((c) => c.id),
    show: isShown(show), focus: document.activeElement ? document.activeElement.id : '' }; }"""
IS_SHOWN = "(selector) => { const e = document.querySelector(selector); return !!e && !e.closest('[hidden]'); }"
LIST = "(id) => { const list = document.querySelector('#' + id); return { value: list.value, text: list.selectedOptions[0] ? list.selectedOptions[0].text : '' }; }"
LINE_IS = "([name, text]) => document.querySelector(`#${name}-line`).textContent === text"
LINE_IS_NOT = "([name, text]) => document.querySelector(`#${name}-line`).textContent !== text"
DIALOG_IS_OPEN = "(name) => document.querySelector(`#${name}-dialog`).open"
DIALOG_IS_CLOSED = "(name) => !document.querySelector(`#${name}-dialog`).open"
CONFIRMS = "() => [...document.querySelectorAll('dialog[open] .confirm-text')].map((p) => p.textContent)"
CONFIRM_SHOWN = "() => !!document.querySelector('dialog[open] .confirm-text')"
CONFIRM_GONE = "() => !document.querySelector('dialog .confirm-text')"
TREE_IS = "(tree) => JSON.stringify({ blocks: Q.store.state.blocks, layout: Q.store.state.layout, order: Q.store.state.order }) === tree"
GRID_COUNT_IS = "(n) => Q.store.state.layout.centre.grids.length === n"
COUNTS_ARE = "(counts) => JSON.stringify([Q.store.state.layout.centre.grids[0].across, Q.store.state.layout.centre.grids[0].down]) === JSON.stringify(counts)"


def attempt(run, check):
    """Runs one check; an error the page raises fails that check and the next ones still run. A dialog it left open is
    closed, and the layout unlocked, so the next check starts clear."""
    try:
        check(run)
    except PlaywrightError as exc:
        run.check(f"change_layout: {check.__name__} raised", False, error=str(exc).splitlines()[0])
    run.js("""() => { for (const d of document.querySelectorAll('dialog[open]')) d.close(); Q.store.setLocked(false); }""")


def sashed_nine(run, sashing=None, repeat=None):
    """The nine squares repeated 3 × 3 (with Repeat's `repeat` answers) and sashed 2″ (with Add sashing's `sashing`
    answers), the toasts counted from then on. Returns whether both applied."""
    laid = lay_grid(run, {"across": 3, "down": 3, **(repeat or {})}) > 0 and run.js(SASH, sashing or {})
    run.js(COUNT_TOASTS)
    return laid


def open_dialog(run, tool, name):
    """Opens a Change dialog from the Quilt panel's list, with nothing selected."""
    run.js(SELECT, [])
    run.click(QUILT_PANEL_CHANGE.format(tool), timeout=SHORT_WAIT)
    return run.wait_until(DIALOG_IS_OPEN, arg=name)


def type_into(run, box, text, name, line):
    """Types `text` over what the box holds; returns whether the dialog's line then reads `line`."""
    run.page.fill(box, text)
    return run.wait_until(LINE_IS, arg=[name, line])


def undo(run, tree):
    run.click("#btn-undo")
    return run.wait_until(TREE_IS, arg=tree)


def no_change_waits_with_no_refusal_colour(run):
    laid = sashed_nine(run)
    before = run.js(NOW)
    opened = open_dialog(run, "changeSashing", "sashing")
    first = run.js(DIALOG, "sashing")
    run.page.keyboard.press("Enter")
    after_enter = run.js(NOW)
    still_open = run.js(DIALOG_IS_OPEN, "sashing")
    refused = type_into(run, "#sashing-width", "30", "sashing", "Sashing width: ½″ to 24″")
    refusal = run.js(DIALOG, "sashing")
    back = type_into(run, "#sashing-width", "2", "sashing", "No change yet")
    quiet = run.js(DIALOG, "sashing")
    run.check("change_layout: Change sashing opens titled for changing on \"No change yet\": Apply and Enter wait, with no "
              "refusal colour and no box marked invalid",
              laid and opened and first["title"] == "Change sashing" and first["go"] == "Apply" and first["line"] == "No change yet"
              and first["goDisabled"] and not first["refused"] and first["invalid"] == 0 and first["focus"] == "sashing-width"
              and still_open and after_enter["tree"] == before["tree"] and after_enter["toasts"] == [],
              first=first, toasts=after_enter["toasts"])
    run.check("change_layout: the live line runs the model's refusal, then reads \"No change yet\" again without the refusal "
              "colour once the width is typed back",
              refused and refusal["refused"] and refusal["invalid"] > 0 and refusal["goDisabled"]
              and back and not quiet["refused"] and quiet["invalid"] == 0 and quiet["goDisabled"], refusal=refusal, quiet=quiet)


def change_sashing_to_one_inch_and_back_then_undo(run):
    """The plan's visible check: Change sashing to 1″ and back, each Apply one undo step and one toast."""
    laid = sashed_nine(run)
    start = run.js(NOW)
    open_dialog(run, "changeSashing", "sashing")
    said = type_into(run, "#sashing-width", "1", "sashing", "Cut sashing 1½″ wide. The quilt becomes 29″ × 29″.")
    run.page.click("#sashing-go", timeout=SHORT_WAIT)
    closed = run.wait_until(DIALOG_IS_CLOSED, arg="sashing")
    narrow = run.js(NOW)
    open_dialog(run, "changeSashing", "sashing")
    shown_width = run.page.input_value("#sashing-width")
    said_back = type_into(run, "#sashing-width", "2", "sashing", "Cut sashing 2½″ wide. The quilt becomes 31″ × 31″.")
    run.page.keyboard.press("Enter")
    run.wait_until(DIALOG_IS_CLOSED, arg="sashing")
    wide = run.js(NOW)
    run.check("change_layout: Change sashing to 1″ and back to 2″, by Apply then Enter, sizes the quilt 29″ then 31″, one toast each",
              laid and said and closed and narrow["sashing"] == {"width": 1, "fabric": None} and narrow["size"] == [29, 29]
              and shown_width == "1″" and said_back and wide["size"] == [31, 31] and wide["sashing"]["width"] == 2
              and wide["toasts"] == ["Sashing changed — Ctrl+Z to undo"] * 2,
              narrow=narrow["sashing"], sizes=[narrow["size"], wide["size"]], shown_width=shown_width, toasts=wide["toasts"])
    first_undo = undo(run, narrow["tree"])
    second_undo = undo(run, start["tree"])
    run.check("change_layout: each Change sashing was one undo step", first_undo and second_undo)


def change_blocks_to_four_by_four_then_undo(run):
    laid = sashed_nine(run)
    start = run.js(NOW)
    opened = open_dialog(run, "changeBlocks", "repeat")
    first = run.js(DIALOG, "repeat")
    counts = [run.page.input_value("#repeat-across"), run.page.input_value("#repeat-down")]
    run.page.fill("#repeat-across", "4")
    said = type_into(run, "#repeat-down", "4", "repeat", "16 blocks, each 9″ × 9″. The quilt becomes 42″ × 42″.")
    run.page.click("#repeat-go", timeout=SHORT_WAIT)
    closed = run.wait_until(DIALOG_IS_CLOSED, arg="repeat")
    grown = run.wait_until(COUNTS_ARE, arg=[4, 4])
    after = run.js(NOW)
    run.check("change_layout: Change blocks opens titled for changing with the grid's counts, and 4 × 4 lays 16 blocks and "
              "their sashing in a 42″ quilt with one toast",
              laid and opened and first["title"] == "Change blocks" and first["go"] == "Apply" and first["line"] == "No change yet"
              and first["goDisabled"] and first["focus"] == "repeat-across" and counts == ["3", "3"] and said and closed and grown
              and after["counts"] == [4, 4] and after["size"] == [42, 42] and after["toasts"] == ["Blocks changed — Ctrl+Z to undo"],
              first=first, counts=counts, after={k: after[k] for k in ("counts", "size", "toasts", "pieces")})
    run.check("change_layout: Change blocks was one undo step", undo(run, start["tree"]))


def change_blocks_hides_the_makers_words_and_show_selects(run):
    run.js(LAY_NINE)
    run.wait_until(PIECE_COUNT_IS, arg=9)
    run.js(ADD_OVER)
    laid = run.wait_until(PIECE_COUNT_IS, arg=10) and run.js(REPEAT_NINE_IDS, [NINE_IDS, {"across": 2, "down": 2}])
    run.js(COUNT_TOASTS)
    open_dialog(run, "changeBlocks", "repeat")
    hidden = {name: not run.js(IS_SHOWN, sel) for name, sel in
              [("name", "#repeat-name"), ("grid hint", "#repeat-grid-hint"), ("on-point hint", "#repeat-on-point-hint")]}
    run.page.fill("#repeat-across", "3")
    said = run.wait_until("(start) => document.querySelector('#repeat-line').textContent.startsWith(start)",
                          arg="1 piece over the blocks stays where it is. 6 blocks, each 9″ × 9″.")
    showing = run.js(DIALOG, "repeat")["show"]
    run.page.click("#repeat-show", timeout=SHORT_WAIT)
    closed = run.wait_until(DIALOG_IS_CLOSED, arg="repeat")
    selected = run.wait_until("(ids) => JSON.stringify([...Q.editor.selection]) === JSON.stringify(ids)", arg=["over"])
    run.check("change_layout: Change blocks hides the block name and the laid-to-its-right hint, and Show selects the loose "
              "piece the line counts",
              laid and hidden == {"name": True, "grid hint": True, "on-point hint": True} and said and showing and closed and selected,
              hidden=hidden, line=run.js("() => document.querySelector('#repeat-line').textContent"), selection=run.js(NOW)["selection"])
    open_dialog(run, "changeBlocks", "repeat")
    run.page.select_option("#repeat-setting", "onPoint")
    on_point = {"grid hint": run.js(IS_SHOWN, "#repeat-grid-hint"), "on-point hint": run.js(IS_SHOWN, "#repeat-on-point-hint")}
    run.page.select_option("#repeat-setting", "straight")
    straight_grid_hint = run.js(IS_SHOWN, "#repeat-grid-hint")
    run.page.keyboard.press("Escape")
    run.wait_until(DIALOG_IS_CLOSED, arg="repeat")
    run.js(OPEN_REPEAT, ["over"])
    run.wait_until(DIALOG_IS_OPEN, arg="repeat")
    repeat = run.js(DIALOG, "repeat")
    maker = {"name": run.js(IS_SHOWN, "#repeat-name"), "grid hint": run.js(IS_SHOWN, "#repeat-grid-hint"),
             "unlink": run.js(IS_SHOWN, "#repeat-unlink")}
    run.page.keyboard.press("Escape")
    run.check("change_layout: On point shows its hint as Repeat does and Straight keeps the laid-to-its-right hint hidden; "
              "Repeat as a block then opens with its own title, button, name and hint, and no Unlink",
              on_point == {"grid hint": False, "on-point hint": True} and not straight_grid_hint
              and repeat["title"] == "Repeat as a block" and repeat["go"] == "Repeat"
              and maker == {"name": True, "grid hint": True, "unlink": False},
              on_point=on_point, straight_grid_hint=straight_grid_hint, repeat=repeat, maker=maker)


def fabric_lists_open_on_mixed_and_deleted(run):
    laid = sashed_nine(run, {"fabricId": "cream"}, {"layout": "alternate", "plainFabricId": "cream"})
    strip, plain = run.js(KIND_IDS, "strip")[0], run.js(KIND_IDS, "plain")[0]
    own = run.js(GIVE_FABRIC, [[strip, plain], "navy"])
    open_dialog(run, "changeSashing", "sashing")
    sashing = run.js(LIST, "sashing-fabric")
    sashing_line = run.js(DIALOG, "sashing")["line"]
    run.page.keyboard.press("Escape")
    open_dialog(run, "changeBlocks", "repeat")
    plain_list = run.js(LIST, "repeat-plain-fabric")
    blocks_line = run.js(DIALOG, "repeat")["line"]
    run.page.keyboard.press("Escape")
    run.check("change_layout: when some strips or plain blocks have their own fabric, the list opens on \"Mixed fabrics: keep "
              "them\" and the line reads \"No change yet\"",
              laid and own and sashing == {"value": "mixed", "text": "Mixed fabrics: keep them"} and sashing_line == "No change yet"
              and plain_list == {"value": "mixed", "text": "Mixed fabrics: keep them"} and blocks_line == "No change yet",
              sashing=sashing, plain=plain_list, lines=[sashing_line, blocks_line])
    on_point = lay_grid(run, {"across": 3, "down": 3, "setting": "onPoint"}) > 0
    deleted = run.js(DELETE, run.js(KIND_IDS, "triangle"))
    run.js(COUNT_TOASTS)
    open_dialog(run, "changeBlocks", "repeat")
    triangles = run.js(LIST, "repeat-triangle-fabric")
    line = run.js(DIALOG, "repeat")["line"]
    run.page.select_option("#repeat-triangle-fabric", "")
    relaid = run.wait_until(LINE_IS_NOT, arg=["repeat", "No change yet"])
    run.page.keyboard.press("Escape")
    run.check("change_layout: on point with its setting triangles deleted, the list opens on \"Deleted: leave them off\" and "
              "reads \"No change yet\"; Choose later lays them again",
              on_point and deleted and triangles == {"value": "off", "text": "Deleted: leave them off"} and line == "No change yet"
              and relaid, triangles=triangles, line=line)


def locked_opens_with_only_the_fabric_lists(run):
    laid = sashed_nine(run, {"cornerstones": True})
    run.js(SET_LOCKED, True)
    opened = open_dialog(run, "changeSashing", "sashing")
    locked = run.js(DIALOG, "sashing")
    run.page.select_option("#sashing-fabric", "navy")
    said = run.wait_until(LINE_IS, arg=["sashing", "Cut sashing 2½″ wide."])
    ready = not run.js(DIALOG, "sashing")["goDisabled"]
    run.page.click("#sashing-go", timeout=SHORT_WAIT)
    closed = run.wait_until(DIALOG_IS_CLOSED, arg="sashing")
    after = run.js(NOW)
    run.check("change_layout: while the layout is locked Change sashing opens with only its fabric lists usable, says so, "
              "focuses the first list, and a fabric chosen applies",
              laid and opened and locked["usable"] == ["sashing-fabric", "sashing-corner-fabric"] and locked["line"] == LOCKED_LINE
              and locked["goDisabled"] and not locked["refused"] and locked["focus"] == "sashing-fabric" and said and ready and closed
              and after["sashing"] == {"width": 2, "fabric": "navy"} and after["toasts"] == ["Sashing changed — Ctrl+Z to undo"],
              locked=locked, after={k: after[k] for k in ("sashing", "toasts")})
    run.js(SET_LOCKED, False)


def unlink_asks_first_then_applies_in_one_step(run):
    laid = sashed_nine(run)
    start = run.js(NOW)
    open_dialog(run, "changeSashing", "sashing")
    run.page.click("#sashing-unlink", timeout=SHORT_WAIT)
    asked = run.wait_until(CONFIRM_SHOWN)
    question = run.js(CONFIRMS)
    run.page.click("dialog[open] [value=no]")
    run.wait_until(CONFIRM_GONE)
    kept = run.js(NOW)["tree"] == start["tree"] and run.js(DIALOG_IS_OPEN, "sashing")
    run.page.click("#sashing-unlink", timeout=SHORT_WAIT)
    run.wait_until(CONFIRM_SHOWN)
    run.page.click("dialog[open] [value=yes]")
    freed = run.wait_until(GRID_COUNT_IS, arg=0)
    closed = run.wait_until(DIALOG_IS_CLOSED, arg="sashing")
    after = run.js(NOW)
    run.check("change_layout: Unlink… in Change sashing asks once, naming what it takes; Cancel keeps the quilt and the dialog; "
              "Unlink frees every piece in one undo step",
              laid and asked and question == ["9 linked blocks and the sashing become plain pieces. Unlink?"] and kept and freed
              and closed and after["pieces"] == start["pieces"] and after["toasts"] == ["Unlinked — Ctrl+Z to undo"] and undo(run, start["tree"]),
              question=question, kept=kept, after={k: after[k] for k in ("grids", "pieces", "toasts")})
    open_dialog(run, "changeBlocks", "repeat")
    run.page.click("#repeat-unlink", timeout=SHORT_WAIT)
    run.wait_until(CONFIRM_SHOWN)
    blocks_question = run.js(CONFIRMS)
    run.page.click("dialog[open] [value=no]")
    run.wait_until(CONFIRM_GONE)
    run.page.keyboard.press("Escape")
    run.check("change_layout: Unlink… in Change blocks asks the same question, once",
              blocks_question == ["9 linked blocks and the sashing become plain pieces. Unlink?"], question=blocks_question)


def remove_sashing_applies_at_once(run):
    laid = sashed_nine(run)
    start = run.js(NOW)
    open_dialog(run, "changeSashing", "sashing")
    run.page.click("#sashing-remove", timeout=SHORT_WAIT)
    closed = run.wait_until(DIALOG_IS_CLOSED, arg="sashing")
    gone = run.wait_until(PIECE_COUNT_IS, arg=81)
    after = run.js(NOW)
    focused = run.wait_until(QUILT_HEADING_FOCUSED)
    run.check("change_layout: Remove sashing applies at once: the gaps close, the quilt is 27″, one toast, one undo step",
              laid and closed and gone and after["sashing"] is None and after["grids"] == 1 and after["size"] == [27, 27]
              and after["toasts"] == ["Sashing removed — Ctrl+Z to undo"] and undo(run, start["tree"]),
              after={k: after[k] for k in ("sashing", "size", "toasts")})
    run.check("change_layout: Remove sashing takes away the Quilt panel's Change sashing… that opened it, and the focus goes to "
              "the Quilt panel's heading", focused, focused_id=run.js("() => document.activeElement.id || document.activeElement.tagName"))


def a_dialog_closed_as_another_opens_leaves_it_alone(run):
    """A dialog's close event comes a moment after it closes: here, once Change sashing has opened in the same task."""
    laid = sashed_nine(run)
    open_dialog(run, "changeBlocks", "repeat")
    run.js("""() => { document.querySelector('#repeat-dialog').close();
      Q.quiltTools.open('changeSashing', { node: Q.store.state.layout.centre.grids[0].id }); }""")
    run.wait_until(DIALOG_IS_OPEN, arg="sashing")
    run.page.click("#sashing-remove", timeout=SHORT_WAIT)
    removed = run.wait_until(DIALOG_IS_CLOSED, arg="sashing")
    after = run.js(NOW)
    run.check("change_layout: Change blocks closed just as Change sashing opens leaves Change sashing its grid: Remove sashing works",
              laid and removed and after["sashing"] is None and after["toasts"] == ["Sashing removed — Ctrl+Z to undo"],
              line=run.js("() => document.querySelector('#sashing-line').textContent"), after={k: after[k] for k in ("sashing", "toasts")})


def a_pieced_grid_has_no_unlink(run):
    run.js(LAY_NINE)
    run.wait_until(PIECE_COUNT_IS, arg=9)
    pieced = run.js(SASH, {"width": 1}) and run.js("() => Q.store.state.layout.centre.grids[0].arrangement === 'pieced'")
    open_dialog(run, "changeSashing", "sashing")
    shown = {"remove": run.js(IS_SHOWN, "#sashing-remove"), "unlink": run.js(IS_SHOWN, "#sashing-unlink")}
    run.page.keyboard.press("Escape")
    run.check("change_layout: Change sashing on a grid of drawn pieces offers Remove sashing and no Unlink",
              pieced and shown == {"remove": True, "unlink": False}, shown=shown)


def add_sashing_on_a_sashed_grid_opens_change_sashing(run):
    laid = sashed_nine(run)
    run.js(SELECT, [])
    run.click("#q-sashing", timeout=SHORT_WAIT)
    opened = run.wait_until(DIALOG_IS_OPEN, arg="sashing")
    dialog = run.js(DIALOG, "sashing")
    width = run.page.input_value("#sashing-width")
    run.page.keyboard.press("Escape")
    run.check("change_layout: Add sashing on a grid with sashing opens Change sashing on it, filled in",
              laid and opened and dialog["title"] == "Change sashing" and dialog["go"] == "Apply" and dialog["line"] == "No change yet"
              and width == "2″", dialog=dialog, width=width)


def locked_side_panel_change_blocks_opens_with_only_its_fabric_lists(run):
    laid = lay_grid(run, {"across": 3, "down": 3, "layout": "alternate", "plainFabricId": "cream"}) == 49
    run.js(COUNT_TOASTS)
    run.js(SET_LOCKED, True)
    part = run.js(KIND_IDS, "part")[0]
    run.js(SELECT, [part])
    run.click(SIDE_PANEL_CHANGE, timeout=SHORT_WAIT)
    opened = run.wait_until(DIALOG_IS_OPEN, arg="repeat")
    locked = run.js(DIALOG, "repeat")
    run.page.keyboard.press("Escape")
    run.check("change_layout: while the layout is locked a block's Change blocks… opens with only its fabric lists usable: "
              "\"The layout is locked: only fabrics can change\"",
              laid and opened and locked["title"] == "Change blocks" and locked["usable"] == ["repeat-plain-fabric"]
              and locked["line"] == LOCKED_LINE and locked["goDisabled"] and locked["focus"] == "repeat-plain-fabric", locked=locked)
    run.js(SET_LOCKED, False)


def border_added_then_changed_in_width_and_fabric_and_undone_step_by_step(run):
    """The plan's visible check for Change border (task 3.2): add a border, change its width from the Quilt panel and its
    fabric from the side panel, then undo each, one step at a time."""
    laid = lay_grid(run, {"across": 3, "down": 3}) > 0
    run.js(COUNT_TOASTS)
    start = run.js(NOW)
    run.js(SELECT, [])
    run.click("#q-border", timeout=SHORT_WAIT)
    run.wait_until(DIALOG_IS_OPEN, arg="border")
    adding = run.js(DIALOG, "border")
    run.page.select_option("#border-fabric", "cream")
    said = type_into(run, "#border-width", "2", "border", "Cut strips 2½″ wide. The quilt becomes 31″ × 31″.")
    run.page.click("#border-go", timeout=SHORT_WAIT)
    run.wait_until(DIALOG_IS_CLOSED, arg="border")
    added = {**run.js(NOW), "borders": run.js(BORDERS)}
    opened = open_dialog(run, "changeBorder", "border")
    changing = run.js(DIALOG, "border")
    shown = [run.page.input_value("#border-width"), run.js(LIST, "border-fabric")]
    said_wider = type_into(run, "#border-width", "3", "border", "Cut strips 3½″ wide. The quilt becomes 33″ × 33″.")
    run.page.click("#border-go", timeout=SHORT_WAIT)
    run.wait_until(DIALOG_IS_CLOSED, arg="border")
    wider = {**run.js(NOW), "borders": run.js(BORDERS)}
    run.check("change_layout: Add border says \"Add a border\" and has no Remove or Unlink; Change border… in the Quilt panel "
              "opens it titled for changing, filled in, and a 3″ width makes the quilt 33″",
              laid and adding["title"] == "Add a border" and adding["go"] == "Add border"
              and adding["usable"] == ["border-width", "border-fabric", "border-mitred", "border-diagonal-join"] and said and added["borders"] == [{"width": 2, "fabric": "cream"}]
              and added["size"] == [31, 31] and opened and changing["title"] == "Change border" and changing["go"] == "Apply"
              and changing["line"] == "No change yet" and changing["goDisabled"] and not changing["refused"]
              and changing["usable"] == ["border-width", "border-fabric", "border-mitred", "border-diagonal-join", "border-remove", "border-unlink"]
              and changing["focus"] == "border-width" and shown == ["2″", {"value": "cream", "text": "Cream"}] and said_wider
              and wider["borders"] == [{"width": 3, "fabric": "cream"}] and wider["size"] == [33, 33],
              adding=adding, changing=changing, shown=shown, added={k: added[k] for k in ("borders", "size")},
              wider={k: wider[k] for k in ("borders", "size")})
    run.js(SELECT, run.js(STRIP_IDS, 0)[:1])
    row = run.js(BORDER_ROW)
    run.click(BORDER_SIDE_PANEL_CHANGE, timeout=SHORT_WAIT)
    reopened = run.wait_until(DIALOG_IS_OPEN, arg="border")
    run.page.select_option("#border-fabric", "navy")
    said_fabric = run.wait_until(LINE_IS, arg=["border", "Cut strips 3½″ wide."])
    run.page.click("#border-go", timeout=SHORT_WAIT)
    run.wait_until(DIALOG_IS_CLOSED, arg="border")
    navy = {**run.js(NOW), "borders": run.js(BORDERS)}
    run.check("change_layout: a border strip's side panel names \"Border\" with Change border…, which changes the fabric "
              "alone; one toast for each step",
              row == ["Border", "Change border…"] and reopened and said_fabric and navy["borders"] == [{"width": 3, "fabric": "navy"}]
              and navy["size"] == [33, 33]
              and navy["toasts"] == ["Border added — Ctrl+Z to undo"] + ["Border changed — Ctrl+Z to undo"] * 2,
              row=row, navy={k: navy[k] for k in ("borders", "size", "toasts")})
    steps = [undo(run, wider["tree"]), undo(run, added["tree"]), undo(run, start["tree"])]
    run.check("change_layout: undo takes back the fabric, then the width, then the border, one step each", all(steps), steps=steps)


def remove_this_border_and_unlink_a_border(run):
    laid = lay_grid(run, {"across": 3, "down": 3}) > 0 and run.js(ADD_BORDERS, [2, 1])
    run.js(COUNT_TOASTS)
    start = run.js(NOW)
    open_dialog(run, "changeBorder", "border")
    run.page.click("#border-unlink", timeout=SHORT_WAIT)
    run.wait_until(CONFIRM_SHOWN)
    inner_question = run.js(CONFIRMS)
    run.page.click("dialog[open] [value=no]")
    run.wait_until(CONFIRM_GONE)
    kept = run.js(NOW)["tree"] == start["tree"] and run.js(DIALOG_IS_OPEN, "border")
    run.page.keyboard.press("Escape")
    run.js(SELECT, [])
    run.click('[id="q-changeBorder-border:1"]', timeout=SHORT_WAIT)
    run.wait_until(DIALOG_IS_OPEN, arg="border")
    run.page.click("#border-unlink", timeout=SHORT_WAIT)
    run.wait_until(CONFIRM_SHOWN)
    outer_question = run.js(CONFIRMS)
    run.page.click("dialog[open] [value=yes]")
    closed = run.wait_until(DIALOG_IS_CLOSED, arg="border")
    unlinked = {**run.js(NOW), "borders": run.js(BORDERS)}
    run.check("change_layout: Unlink… in Change border asks, naming the borders it takes; Cancel keeps the quilt; Unlink frees "
              "both borders' strips in one undo step, the quilt its size",
              laid and inner_question == ["The inner border becomes plain pieces. Unlink?"] and kept
              and outer_question == ["Borders 1 and 2 become plain pieces. Unlink?"] and closed and unlinked["borders"] == []
              and unlinked["pieces"] == start["pieces"] and unlinked["size"] == start["size"]
              and unlinked["toasts"] == ["Unlinked — Ctrl+Z to undo"] and undo(run, start["tree"]),
              questions=[inner_question, outer_question], kept=kept, unlinked={k: unlinked[k] for k in ("borders", "pieces", "size", "toasts")})
    run.js(COUNT_TOASTS)
    open_dialog(run, "changeBorder", "border")
    run.page.click("#border-remove", timeout=SHORT_WAIT)
    removed_closed = run.wait_until(DIALOG_IS_CLOSED, arg="border")
    removed = {**run.js(NOW), "borders": run.js(BORDERS)}
    run.check("change_layout: Remove this border applies at once: the inner border goes, the quilt is 29″, one toast, one undo step",
              removed_closed and removed["borders"] == [{"width": 1, "fabric": "cream"}] and removed["size"] == [29, 29]
              and removed["toasts"] == ["Border removed — Ctrl+Z to undo"] and undo(run, start["tree"]),
              removed={k: removed[k] for k in ("borders", "size", "toasts")})


def remove_this_border_says_a_piece_on_it_now_reaches_outside(run):
    """The milestone 3 review, M4: a loose piece keeps its place in the centre, so one on the border Remove takes lies
    outside the quilt after it, and the toast says so in the quilt check's words."""
    laid = lay_grid(run, {"across": 3, "down": 3}) > 0 and run.js(ADD_BORDERS, [3]) and run.js(ADD_ON_BORDER)
    run.js(COUNT_TOASTS)
    start = run.js(NOW)
    open_dialog(run, "changeBorder", "border")
    run.page.click("#border-remove", timeout=SHORT_WAIT)
    closed = run.wait_until(DIALOG_IS_CLOSED, arg="border")
    removed = run.js(NOW)
    run.check("change_layout: Remove this border with a loose piece lying on it says the piece now reaches outside the quilt",
              laid and closed and removed["size"] == [27, 27]
              and removed["toasts"] == ["Border removed. 1 piece now reaches outside the quilt — Ctrl+Z to undo"]
              and undo(run, start["tree"]),
              removed={k: removed[k] for k in ("size", "toasts")})


def locked_change_border_opens_with_only_its_fabric_list(run):
    laid = lay_grid(run, {"across": 3, "down": 3}) > 0 and run.js(ADD_BORDERS, [2])
    run.js(COUNT_TOASTS)
    run.js(SET_LOCKED, True)
    opened = open_dialog(run, "changeBorder", "border")
    locked = run.js(DIALOG, "border")
    run.page.select_option("#border-fabric", "navy")
    said = run.wait_until(LINE_IS, arg=["border", "Cut strips 2½″ wide."])
    run.page.click("#border-go", timeout=SHORT_WAIT)
    closed = run.wait_until(DIALOG_IS_CLOSED, arg="border")
    after = {**run.js(NOW), "borders": run.js(BORDERS)}
    run.check("change_layout: while the layout is locked Change border opens with only its fabric list usable, says so, and a "
              "fabric chosen applies",
              laid and opened and locked["usable"] == ["border-fabric"] and locked["line"] == LOCKED_LINE and locked["goDisabled"]
              and locked["focus"] == "border-fabric" and said and closed and after["borders"] == [{"width": 2, "fabric": "navy"}]
              and after["toasts"] == ["Border changed — Ctrl+Z to undo"],
              locked=locked, after={k: after[k] for k in ("borders", "toasts")})
    run.js(SET_LOCKED, False)


def change_button_opens_its_own_border(run):
    """Review Focus 3 and 4 of the borders cleanup: on a sashed quilt in three borders, the middle border's Change button
    in the Quilt panel opens that border, never a neighbour; while the layout is locked it and a grid's Change blocks…
    still open, with only their fabric lists, and apply."""
    laid = sashed_nine(run, repeat={"layout": "alternate", "plainFabricId": "cream"}) and run.js(ADD_BORDERS, [1, 2, 3])
    run.js(COUNT_TOASTS)
    run.js(SELECT, [])
    middle = QUILT_PANEL_NODE_CHANGE.format("border:1")
    row_name = run.js(QUILT_PANEL_ROW_NAME, "border:1")
    run.click(middle, timeout=SHORT_WAIT)
    opened = run.wait_until(DIALOG_IS_OPEN, arg="border")
    width = run.page.input_value("#border-width")
    run.page.keyboard.press("Escape")
    run.wait_until(DIALOG_IS_CLOSED, arg="border")
    run.js(SET_LOCKED, True)
    run.click(middle, timeout=SHORT_WAIT)
    locked_opened = run.wait_until(DIALOG_IS_OPEN, arg="border")
    locked_border = run.js(DIALOG, "border")
    run.page.select_option("#border-fabric", "navy")
    run.wait_until(LINE_IS, arg=["border", "Cut strips 2½″ wide."])
    run.page.click("#border-go", timeout=SHORT_WAIT)
    border_applied = run.wait_until(DIALOG_IS_CLOSED, arg="border")
    borders = run.js(BORDERS)
    run.click(QUILT_PANEL_CHANGE.format("changeBlocks"), timeout=SHORT_WAIT)
    blocks_opened = run.wait_until(DIALOG_IS_OPEN, arg="repeat")
    locked_blocks = run.js(DIALOG, "repeat")
    run.page.select_option("#repeat-plain-fabric", "navy")
    run.wait_until("() => !document.querySelector('#repeat-go').disabled")
    run.page.click("#repeat-go", timeout=SHORT_WAIT)
    blocks_applied = run.wait_until(DIALOG_IS_CLOSED, arg="repeat")
    plain_fabric = run.js("() => Q.store.state.layout.centre.grids[0].plainFabric")
    toasts = run.js(NOW)["toasts"]
    run.check("change_layout: change_button_opens_its_own_border: the middle of three borders' Change border… opens on its "
              "own 2″ width; while the layout is locked it and the grid's Change blocks… open with only their fabric lists and apply",
              laid and row_name == "Border 2 of 3, from the inside" and opened and width == "2″" and locked_opened and locked_border["usable"] == ["border-fabric"]
              and border_applied and borders == [{"width": 1, "fabric": "cream"}, {"width": 2, "fabric": "navy"}, {"width": 3, "fabric": "cream"}]
              and blocks_opened and locked_blocks["title"] == "Change blocks" and locked_blocks["usable"] == ["repeat-plain-fabric"]
              and blocks_applied and plain_fabric == "navy"
              and toasts == ["Border changed — Ctrl+Z to undo", "Blocks changed — Ctrl+Z to undo"],
              row_name=row_name, width=width, locked_border=locked_border, borders=borders, locked_blocks=locked_blocks, plain_fabric=plain_fabric, toasts=toasts)
    run.js(SET_LOCKED, False)


def border_section_line_for_strips_of_two_borders(run):
    """The borders cleanup (C2) pins the Border section's line, in its v0.7.2 words, for a selection of two borders'
    strips, which no one Change changes, before its wording moves."""
    laid = lay_grid(run, {"across": 3, "down": 3}) > 0 and run.js(ADD_BORDERS, [2, 1])
    run.js(SELECT, run.js(STRIP_IDS, 0)[:1] + run.js(STRIP_IDS, 1)[:1])
    line = "These strips stay where their borders lay them: to change a border, click Change border in the Quilt panel."
    said = run.wait_until(SECTION_LINE_IS, arg=["border", line])
    row = run.js(BORDER_ROW)
    run.check("change_layout: strips of two borders selected, the Border section says \"" + line + "\" and offers no Change",
              laid and said and row is None, row=row)
    run.js(SELECT, [])


def mitred_border_added_reopened_and_toggled_back(run):
    """Exercises #border-mitred in Add border and Change border: adding a 45° mitred border, reopening Change border
    to confirm #border-mitred stays checked, toggling back to straight/butted corners, and undoing each step."""
    border_meta = """() => {
      const s = Q.store.state, [border] = s.layout.borders;
      const shapes = new Map(s.shapes.map((sh) => [sh.id, sh]));
      const strips = s.pieces.filter((p) => p.origin.node === 'border:0').map((p) => {
        const sh = shapes.get(p.shapeId);
        return sh ? { type: sh.type, name: sh.name } : null;
      });
      return {
        border: border ? { width: border.width, fabric: border.fabric, hasMitred: Object.prototype.hasOwnProperty.call(border, 'mitred'), mitred: border.mitred } : null,
        strips,
      };
    }"""
    laid = lay_grid(run, {"across": 3, "down": 3}) > 0
    run.js(COUNT_TOASTS)
    start = run.js(NOW)
    run.js(SELECT, [])
    run.click("#q-border", timeout=SHORT_WAIT)
    run.wait_until(DIALOG_IS_OPEN, arg="border")
    started_unchecked = not run.page.is_checked("#border-mitred")
    butted_hint = run.js("() => document.querySelector('#border-hint').textContent")
    run.page.select_option("#border-fabric", "cream")
    run.page.fill("#border-width", "2")
    run.page.check("#border-mitred")
    mitred_hint = run.js("() => document.querySelector('#border-hint').textContent")
    said_mitred = run.wait_until(LINE_IS, arg=["border", "Cut mitred strips 2½″ wide. The quilt becomes 31″ × 31″."])
    run.page.click("#border-go", timeout=SHORT_WAIT)
    run.wait_until(DIALOG_IS_CLOSED, arg="border")
    mitred = {**run.js(NOW), **run.js(border_meta)}

    # Inspector cut line & Cutting Guide UI on a mitred border, plus locked-layout fabric-only edit + Undo.
    run.js(SELECT, run.js(STRIP_IDS, 0)[:1])
    inspector_cut = run.js("() => { const n = document.querySelector('#inspector .insp-cut'); return n ? n.textContent : ''; }")
    run.click("#btn-cutting", timeout=SHORT_WAIT)
    guide_opened = run.wait_until("() => document.querySelector('#cutting-dialog').open")
    guide_text = run.js("() => document.querySelector('#cutting-dialog .cutting-body').textContent")
    run.page.click("#cutting-dialog .modal-head [data-close]", timeout=SHORT_WAIT)
    run.wait_until("() => !document.querySelector('#cutting-dialog').open")

    run.js(SET_LOCKED, True)
    locked_opened = open_dialog(run, "changeBorder", "border")
    locked_dialog = run.js(DIALOG, "border")
    run.page.select_option("#border-fabric", "navy")
    locked_line = run.wait_until(LINE_IS, arg=["border", "Cut mitred strips 2½″ wide."])
    run.page.click("#border-go", timeout=SHORT_WAIT)
    run.wait_until(DIALOG_IS_CLOSED, arg="border")
    locked_after = {**run.js(NOW), **run.js(border_meta)}
    locked_undone = undo(run, mitred["tree"])
    run.js(SET_LOCKED, False)
    run.js(COUNT_TOASTS)

    opened = open_dialog(run, "changeBorder", "border")
    reopened_dialog = run.js(DIALOG, "border")
    reopened_checked = run.page.is_checked("#border-mitred")
    run.page.uncheck("#border-mitred")
    reverted_hint = run.js("() => document.querySelector('#border-hint').textContent")
    said_straight = run.wait_until(LINE_IS, arg=["border", "Cut strips 2½″ wide."])
    run.page.click("#border-go", timeout=SHORT_WAIT)
    run.wait_until(DIALOG_IS_CLOSED, arg="border")
    straight = {**run.js(NOW), **run.js(border_meta)}
    run.check("change_layout: #border-mitred toggles dialog hint, shows mitred cut line in inspector & cutting guide, allows locked fabric-only edit + Undo, and toggles back to butted rectangles",
              laid and started_unchecked and "The corners are butted" in butted_hint and "mitred at 45°" in mitred_hint
              and said_mitred and mitred["size"] == [31, 31]
              and mitred["border"] == {"width": 2, "fabric": "cream", "hasMitred": True, "mitred": True}
              and len(mitred["strips"]) == 4 and all(s and s["type"] == "trapezoid" and s["name"].startswith("Mitred border") for s in mitred["strips"])
              and "45° mitred corners" in inspector_cut
              and guide_opened and "includes extra length to mitre the 45° corners" in guide_text
              and locked_opened and locked_dialog["usable"] == ["border-fabric"] and locked_line
              and locked_after["border"] == {"width": 2, "fabric": "navy", "hasMitred": True, "mitred": True}
              and locked_undone
              and opened and reopened_dialog["line"] == "No change yet" and reopened_dialog["goDisabled"] and reopened_checked
              and "The corners are butted" in reverted_hint
              and said_straight and straight["size"] == [31, 31]
              and straight["border"] == {"width": 2, "fabric": "cream", "hasMitred": False, "mitred": None}
              and len(straight["strips"]) == 4 and all(s and s["type"] == "rectangle" for s in straight["strips"])
              and straight["toasts"] == ["Border changed — Ctrl+Z to undo"],
              started_unchecked=started_unchecked, butted_hint=butted_hint, mitred_hint=mitred_hint,
              said_mitred=said_mitred, mitred={k: mitred[k] for k in ("size", "border", "strips")},
              inspector_cut=inspector_cut, guide_opened=guide_opened,
              locked_dialog=locked_dialog, locked_after=locked_after["border"], locked_undone=locked_undone,
              reopened_dialog=reopened_dialog, reopened_checked=reopened_checked, said_straight=said_straight,
              straight={k: straight[k] for k in ("size", "border", "strips", "toasts")})
    steps = [undo(run, mitred["tree"]), undo(run, start["tree"])]
    run.check("change_layout: undo takes back the mitred-to-butted change, then the mitred border, one step each", all(steps), steps=steps)


def diagonal_join_border_added_reopened_and_toggled_back(run):
    """Exercises #border-diagonal-join in Add border and Change border: adding a mitred + 45° diagonal-joined border on a
    wide quilt that needs strip joins, verifying Cutting Guide join wording, layout lock guard, reopening Change border,
    toggling off diagonal joins, and undoing each step."""
    border_meta = """() => {
      const [border] = Q.store.state.layout.borders;
      return border ? {
        width: border.width,
        fabric: border.fabric,
        hasMitred: Object.prototype.hasOwnProperty.call(border, 'mitred'),
        mitred: border.mitred,
        hasDiagonalJoin: Object.prototype.hasOwnProperty.call(border, 'diagonalJoin'),
        diagonalJoin: border.diagonalJoin,
      } : null;
    }"""
    laid = lay_grid(run, {"across": 5, "down": 5}) > 0
    run.js(COUNT_TOASTS)
    start = run.js(NOW)
    run.js(SELECT, [])
    run.click("#q-border", timeout=SHORT_WAIT)
    run.wait_until(DIALOG_IS_OPEN, arg="border")
    started_unchecked = not run.page.is_checked("#border-diagonal-join")
    run.page.select_option("#border-fabric", "cream")
    run.page.fill("#border-width", "2")
    run.page.check("#border-mitred")
    run.page.check("#border-diagonal-join")
    run.page.click("#border-go", timeout=SHORT_WAIT)
    run.wait_until(DIALOG_IS_CLOSED, arg="border")
    diag = {**run.js(NOW), "border": run.js(border_meta)}

    run.click("#btn-cutting", timeout=SHORT_WAIT)
    guide_opened = run.wait_until("() => document.querySelector('#cutting-dialog').open")
    diag_guide_text = run.js("() => document.querySelector('#cutting-dialog .cutting-body').textContent")
    run.page.click("#cutting-dialog .modal-head [data-close]", timeout=SHORT_WAIT)
    run.wait_until("() => !document.querySelector('#cutting-dialog').open")

    run.js(SET_LOCKED, True)
    locked_opened = open_dialog(run, "changeBorder", "border")
    locked_dialog = run.js(DIALOG, "border")
    run.page.click("#border-dialog .modal-head [data-close]", timeout=SHORT_WAIT)
    run.wait_until(DIALOG_IS_CLOSED, arg="border")
    run.js(SET_LOCKED, False)

    opened = open_dialog(run, "changeBorder", "border")
    reopened_mitred = run.page.is_checked("#border-mitred")
    reopened_diag = run.page.is_checked("#border-diagonal-join")
    run.page.uncheck("#border-diagonal-join")
    run.page.click("#border-go", timeout=SHORT_WAIT)
    run.wait_until(DIALOG_IS_CLOSED, arg="border")
    straight_join = {**run.js(NOW), "border": run.js(border_meta)}

    run.click("#btn-cutting", timeout=SHORT_WAIT)
    straight_guide_opened = run.wait_until("() => document.querySelector('#cutting-dialog').open")
    straight_guide_text = run.js("() => document.querySelector('#cutting-dialog .cutting-body').textContent")
    run.page.click("#cutting-dialog .modal-head [data-close]", timeout=SHORT_WAIT)
    run.wait_until("() => !document.querySelector('#cutting-dialog').open")

    has_diag_words = "with a diagonal seam" in diag_guide_text or "with diagonal seams" in diag_guide_text
    has_straight_words = "with a straight seam" in straight_guide_text or "with straight seams" in straight_guide_text
    run.check("change_layout: #border-diagonal-join persists when true, switches Cutting Guide join wording, respects layout lock, and omits when unchecked",
              laid and started_unchecked
              and diag["border"] == {"width": 2, "fabric": "cream", "hasMitred": True, "mitred": True, "hasDiagonalJoin": True, "diagonalJoin": True}
              and guide_opened and has_diag_words
              and locked_opened and locked_dialog["usable"] == ["border-fabric"]
              and opened and reopened_mitred and reopened_diag
              and straight_join["border"] == {"width": 2, "fabric": "cream", "hasMitred": True, "mitred": True, "hasDiagonalJoin": False, "diagonalJoin": None}
              and straight_guide_opened and has_straight_words,
              diag=diag["border"], has_diag_words=has_diag_words, locked_dialog=locked_dialog,
              reopened_mitred=reopened_mitred, reopened_diag=reopened_diag,
              straight_join=straight_join["border"], has_straight_words=has_straight_words)
    steps = [undo(run, diag["tree"]), undo(run, start["tree"])]
    run.check("change_layout: undo takes back the diagonal-join toggle, then the border, one step each", all(steps), steps=steps)


CHECKS = [
    no_change_waits_with_no_refusal_colour,
    change_sashing_to_one_inch_and_back_then_undo,
    change_blocks_to_four_by_four_then_undo,
    change_blocks_hides_the_makers_words_and_show_selects,
    fabric_lists_open_on_mixed_and_deleted,
    locked_opens_with_only_the_fabric_lists,
    unlink_asks_first_then_applies_in_one_step,
    remove_sashing_applies_at_once,
    a_dialog_closed_as_another_opens_leaves_it_alone,
    a_pieced_grid_has_no_unlink,
    add_sashing_on_a_sashed_grid_opens_change_sashing,
    locked_side_panel_change_blocks_opens_with_only_its_fabric_lists,
    border_added_then_changed_in_width_and_fabric_and_undone_step_by_step,
    remove_this_border_and_unlink_a_border,
    remove_this_border_says_a_piece_on_it_now_reaches_outside,
    locked_change_border_opens_with_only_its_fabric_list,
    change_button_opens_its_own_border,
    border_section_line_for_strips_of_two_borders,
    mitred_border_added_reopened_and_toggled_back,
    diagonal_join_border_added_reopened_and_toggled_back,
]


def run(run):
    run.open_app()
    for check in CHECKS:
        attempt(run, check)
