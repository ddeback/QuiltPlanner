"""Section notice: a notice stays at the top of the canvas, in one column with the save banner and the pills, until it is
dismissed, one of its actions is pressed, another notice replaces it or another quilt opens; and Space presses a control
the keyboard reached, while a button a mouse click focused still leaves Space to pan the canvas.

Clicks on a control the phone layout hides go through run.click, so on a phone they reach it as a quilter does (the More
menu, a sheet)."""

import json

from playwright.sync_api import Error as PlaywrightError

from sections.quilt_file_safety import quilt_file

NAME = "notice"

REPAIRED = "Opened with repairs:"
CANVAS = "#stage .quilt-canvas"
ACTION = "#notice button.btn"

# A 24″ quilt holding two 6″ squares, opened through the store as the Open button does.
SQUARE = [[0, 0], [6, 0], [6, 6], [0, 6]]
QUILT = json.dumps({
    "app": "quilt-designer", "version": 1, "name": "Notice", "quilt": {"width": 24, "height": 24},
    "shapes": [{"id": "sq", "name": "Square", "type": "square", "params": {"size": 6}, "points": SQUARE}],
    "fabrics": [{"id": "c1", "name": "Plain", "kind": "color", "color": "#123456"}],
    "pieces": [{"id": f"p{i}", "shapeId": "sq", "x": x, "y": x, "rotation": 0, "flipX": 1, "flipY": 1, "scale": 1,
                "fabricId": "c1", "fill": {}} for i, x in ((1, 9), (2, 15))]})
OPEN_QUILT = "(text) => Q.store.importProjectFile(text)"

NOTICE_SAYS = "(text) => { const t = document.querySelector('#notice-text'); return !!t && t.textContent.includes(text); }"
CLEAR_TOAST = "() => { document.querySelector('#toast').textContent = ''; }"
TOAST_SAYS_SOMETHING = "() => document.querySelector('#toast').textContent !== ''"
TWO_FRAMES = "() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))"
CANVAS_FOCUSED = f"() => document.activeElement === document.querySelector('{CANVAS}')"
FOCUSED = """() => { const a = document.activeElement;
  return { id: a.id, tag: a.tagName, text: a.textContent.trim().slice(0, 40), inNotice: !!a.closest('#notice') }; }"""
CAN_PAN = "() => document.querySelector('#stage').classList.contains('can-pan')"
GRID = "() => Q.store.state.quilt.showGrid"
PIECES = "() => Q.store.state.pieces.length"
HELP_OPEN = "() => document.querySelector('#help-dialog').open"
HELP_CLOSED = "() => !document.querySelector('#help-dialog').open"
DIALOG_OPEN = "(sel) => document.querySelector(sel).open"
DIALOG_CLOSED = "(sel) => !document.querySelector(sel).open"
# The notice's bottom edge and the quilt's top edge, in page pixels.
NOTICE_AND_QUILT = """() => ({ noticeBottom: document.querySelector('#notice').getBoundingClientRect().bottom,
  quiltTop: document.querySelector('#stage .quilt-bg').getBoundingClientRect().top })"""
CONFIRM_OPEN = "() => !!document.querySelector('dialog.modal-sm[open]')"
# The confirm dialog is removed once its answer has been given to the code that asked.
CONFIRM_GONE = "() => !document.querySelector('dialog .confirm-text')"
NO_PIECES = "() => Q.store.state.pieces.length === 0"
LOCKED_IS = "(locked) => Q.store.state.locked === locked"

# Draws the save banner for a save status, as storage-status.js does: shown for a failed save, hidden when saving works.
BANNER_FOR = "(status) => Q.storageStatus.renderBanner(document.querySelector('.save-banner'), status, () => {})"
SAVE_FAILED = {"ok": False, "reason": "unavailable"}

# Where the live region sits: its role, and whether it and every ancestor are in the page's layout.
LIVE_REGION = """() => { const t = document.querySelector('#notice-text');
  if (!t) return null;
  let inLayout = true;
  for (let e = t; e; e = e.parentElement) if (e.hidden || getComputedStyle(e).display === 'none') inLayout = false;
  return { role: t.getAttribute('role'), inLayout }; }"""
# The empty column's height, and whether a tap 20 px below the stage's top, at its middle, reaches the canvas.
EMPTY_COLUMN = """() => { const s = document.querySelector('#stage').getBoundingClientRect(), col = document.querySelector('.stage-notes');
  const hit = document.elementFromPoint(s.left + s.width / 2, s.top + 20);
  return { height: col ? col.getBoundingClientRect().height : null, canvas: !!(hit && hit.closest('.quilt-canvas')) }; }"""
# The column's first child, and the top and bottom of the banner, the pills, the notice, the column and the float bar.
COLUMN = """() => { const box = (sel) => { const r = document.querySelector(sel).getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; };
  return { first: document.querySelector('.stage-notes').firstElementChild.className, banner: box('.save-banner'),
    pills: box('.stage-pills'), notice: box('#notice'), column: box('.stage-notes'), floatBar: box('.float-bar') }; }"""
# Where the view is and where every piece sits.
PLACES = "() => ({ view: { ...Q.editor.view }, pieces: Q.store.state.pieces.map((p) => [p.x, p.y]) })"
PIECE_MIDDLE = """() => { const r = document.querySelector('#stage .piece').getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2]; }"""


def attempt(run, check):
    """Runs one check; an error the page raises (a missing function, say) fails that check and the next ones still run."""
    try:
        check(run)
    except PlaywrightError as exc:
        run.check(f"notice: {check.__name__} raised", False, error=str(exc).splitlines()[0])


def show(run, text, labels=(), until_edit=False):
    """Shows a notice whose actions, one per label, add their label to window.pressed."""
    run.js("""([text, labels, untilEdit]) => { window.pressed = [];
      Q.ui.notice(text, labels.map((label) => ({ label, run() { pressed.push(label); } })), { untilEdit }); }""",
           [text, list(labels), until_edit])


def open_quilt(run):
    run.js(OPEN_QUILT, QUILT)


def two_frames(run):
    run.js(TWO_FRAMES)


def no_pill_or_banner(run):
    run.js("() => Q.store.setLocked(false)")
    run.js(BANNER_FOR, {"ok": True})


def nothing_shown(run):
    """No notice, no pill and no banner."""
    run.js("() => Q.ui.closeNotice()")
    no_pill_or_banner(run)


def open_file(run, text):
    run.page.set_input_files("#open-input", files=[{"name": "file.quilt", "mimeType": "application/json",
                                                    "buffer": text.encode()}])


# ---------------------------------------------------------------- the notice

def repair_notice_stays(run):
    run.js(CLEAR_TOAST)
    open_file(run, quilt_file("Garbled", points=[[0, 0], [1, 1]]))
    shown = run.wait_until(NOTICE_SAYS, arg=REPAIRED)
    run.page.wait_for_timeout(3500)
    notice, toast = run.notice(), run.toast()
    run.check("notice: a repair on Open is a notice that is still showing after 3.5 s, and not a toast",
              shown and notice.startswith(REPAIRED) and REPAIRED not in toast, notice=notice, toast=toast)


def repair_notice_leaves_the_quilt_below_it(run):
    """The quilt an Open fits to the stage is fitted again under the notice the Open then shows."""
    nothing_shown(run)
    open_file(run, quilt_file("Garbled", points=[[0, 0], [1, 1]]))
    shown = run.wait_until(NOTICE_SAYS, arg=REPAIRED)
    places = run.js(NOTICE_AND_QUILT)
    run.check("notice: after an Open that repaired, the quilt's top edge is below the notice",
              shown and places["quiltTop"] >= places["noticeBottom"], **places)
    run.js("() => Q.ui.closeNotice()")


def dismiss_moves_focus_to_canvas(run):
    show(run, "Dismiss me")
    run.page.click("#notice-close")
    two_frames(run)
    focused, notice = run.js(CANVAS_FOCUSED), run.notice()
    run.check("notice: × closes it and the focus goes to the canvas", focused and notice == "",
              canvas_focused=focused, notice=notice, focus=run.js(FOCUSED))


def replaced_by_next(run):
    show(run, "First", ["One"])
    show(run, "Second", ["Two"])
    labels = run.js(f"() => [...document.querySelectorAll('{ACTION}')].map((b) => b.textContent)")
    notice = run.notice()
    run.check("notice: a second notice replaces the first, its actions too", notice == "Second" and labels == ["Two"],
              notice=notice, labels=labels)
    run.js("() => Q.ui.closeNotice()")


def action_focuses_canvas_closes_then_runs(run):
    run.js(f"""() => {{ window.seen = [];
      Q.ui.notice('Act', [{{ label: 'Go', run() {{ seen.push({{
        canvas: document.activeElement === document.querySelector('{CANVAS}'),
        closed: document.querySelector('#notice').classList.contains('empty') }}); }} }}]); }}""")
    run.page.click(ACTION)
    seen = run.js("() => window.seen")
    run.check("notice: an action moves the focus to the canvas, closes the notice, then runs, once",
              seen == [{"canvas": True, "closed": True}], seen=seen)


def until_edit_closes_on_edit_and_on_undo(run):
    open_quilt(run)
    show(run, "Until an edit", until_edit=True)
    before = run.notice()
    run.js("() => Q.editor.addPiece(Q.store.state.shapes[0].id)")
    after_edit = run.notice()
    show(run, "Until an edit", until_edit=True)
    run.js("() => Q.store.undo()")
    after_undo = run.notice()
    run.check("notice: untilEdit closes it at an edit, and at an undo",
              before == "Until an edit" and after_edit == "" and after_undo == "",
              before=before, after_edit=after_edit, after_undo=after_undo)


def until_edit_closes_on_redo(run):
    """Guard: a redo puts new lists in the store, as an undo does."""
    open_quilt(run)
    run.js("() => { Q.editor.addPiece(Q.store.state.shapes[0].id); Q.store.undo(); }")
    show(run, "Until an edit", until_edit=True)
    before = run.notice()
    redone = run.js("() => Q.store.redo()")
    after_redo = run.notice()
    run.check("notice: untilEdit closes it at a redo", redone == {"applied": True} and before == "Until an edit" and after_redo == "",
              redone=redone, before=before, after_redo=after_redo)


def until_edit_closes_on_fabric_edit(run, what, prepare, edit):
    """The store edits the fabric library in place, so the list stays the same list through these edits."""
    open_quilt(run)
    run.js(prepare)
    show(run, "Until an edit", until_edit=True)
    before = run.notice()
    run.js(edit)
    after = run.notice()
    run.check(f"notice: untilEdit closes it at {what}", before == "Until an edit" and after == "",
              before=before, after=after)
    run.js("() => Q.ui.closeNotice()")


ADD_FABRIC = "() => Q.store.addFabric({ name: 'Added', kind: 'color', color: '#a1b2c3' })"


def until_edit_closes_on_adding_a_fabric(run):
    until_edit_closes_on_fabric_edit(run, "adding a fabric", "() => {}", ADD_FABRIC)


def until_edit_closes_on_editing_a_fabric(run):
    until_edit_closes_on_fabric_edit(run, "a fabric's new colour", "() => {}",
                                     "() => Q.store.updateFabric(Q.store.state.fabrics[0].id, { color: '#654321' })")


def until_edit_closes_on_reordering_fabrics(run):
    until_edit_closes_on_fabric_edit(run, "reordering the fabrics", ADD_FABRIC,
                                     "() => Q.store.moveFabric(Q.store.state.fabrics[1].id, 0)")


def tab_to_action(run, text):
    """Shows a notice with one action and Tabs to it from the canvas."""
    show(run, text, ["Act"])
    run.page.focus(CANVAS)
    run.page.keyboard.press("Tab")
    return run.js(FOCUSED)["inNotice"]


def load_under_the_focus_gives_it_to_the_canvas(run):
    """Guard: another quilt closes the notice under the focus, and the focus goes to the canvas, not to the page."""
    on_action = tab_to_action(run, "Closed under the focus")
    open_quilt(run)
    focused, notice = run.js(CANVAS_FOCUSED), run.notice()
    run.check("notice: closed by another quilt while its action has the focus, the focus goes to the canvas",
              on_action and focused and notice == "", on_action=on_action, focus=run.js(FOCUSED), notice=notice)


def replaced_under_the_focus_gives_it_to_the_canvas(run):
    on_action = tab_to_action(run, "Replaced under the focus")
    show(run, "The next one")
    focused, notice = run.js(CANVAS_FOCUSED), run.notice()
    run.check("notice: replaced while its action has the focus, the focus goes to the canvas",
              on_action and focused and notice == "The next one", on_action=on_action, focus=run.js(FOCUSED),
              notice=notice)
    run.js("() => Q.ui.closeNotice()")


def until_edit_stays_on_rename_grid_and_selection(run):
    open_quilt(run)
    show(run, "Stays", until_edit=True)
    run.page.fill("#project-name", "Renamed")
    run.page.press("#project-name", "Enter")
    run.page.click("#btn-grid")
    run.page.click("#btn-snap")
    run.js("() => { Q.store.setLocked(true); Q.store.setLocked(false); }")
    run.js("() => { Q.editor.setSelection([Q.store.state.pieces[0].id]); Q.editor.setSelection([]); }")
    run.js("""() => { const f = Q.cutPlan.settingFields[0].field; Q.store.setCuttingSettings({ [f]: Q.store.state.quilt[f] }); }""")
    notice, name = run.notice(), run.js("() => Q.store.state.name")
    run.check("notice: untilEdit leaves it showing through a rename, the grid, snapping, the lock, the selection and "
              "the guide's settings", notice == "Stays" and name == "Renamed", notice=notice, quilt_name=name)
    run.js("() => Q.ui.closeNotice()")


def escape_does_not_close_it(run):
    show(run, "Escape stays")
    run.page.focus(CANVAS)
    run.page.keyboard.press("Escape")
    notice = run.notice()
    run.check("notice: Escape does not close it", notice == "Escape stays", notice=notice)
    run.js("() => Q.ui.closeNotice()")


def new_quilt_closes_only_when_confirmed(run):
    open_quilt(run)
    show(run, "New quilt?")
    run.click("#btn-new")
    run.wait_until(CONFIRM_OPEN)
    run.page.click("dialog.modal-sm [value=no]")
    run.wait_until(CONFIRM_GONE)
    kept = run.notice()
    run.click("#btn-new")
    run.wait_until(CONFIRM_OPEN)
    run.page.click("dialog.modal-sm [value=yes]")
    run.wait_until(NO_PIECES)  # the new quilt has started
    closed = run.notice()
    run.check("notice: New quilt closes it only once confirmed", kept == "New quilt?" and closed == "",
              kept=kept, closed=closed)


def failed_open_keeps_it(run):
    show(run, "Still here")
    run.js(CLEAR_TOAST)
    open_file(run, "not a quilt file")
    said = run.wait_until(TOAST_SAYS_SOMETHING)
    notice = run.notice()
    run.check("notice: an Open that fails leaves it showing", said and notice == "Still here", notice=notice,
              toast=run.toast())
    run.js("() => Q.ui.closeNotice()")


def live_region_always_in_the_tree(run):
    show(run, "Live")
    showing = run.js(LIVE_REGION)
    run.js("() => Q.ui.closeNotice()")
    empty = run.js(LIVE_REGION)
    want = {"role": "status", "inLayout": True}
    run.check("notice: #notice-text is a status region in the page's layout, with a notice and without",
              showing == want and empty == want, showing=showing, empty=empty)


def empty_column_takes_no_space_and_no_taps(run):
    open_quilt(run)
    nothing_shown(run)
    empty = run.js(EMPTY_COLUMN)
    run.check("notice: with no notice, pill or banner the column has no height and a tap below the stage's top reaches "
              "the canvas", empty == {"height": 0, "canvas": True}, empty=empty)


def one_tab_from_canvas_reaches_it(run):
    nothing_shown(run)
    show(run, "Tab here", ["Act"])
    run.page.focus(CANVAS)
    run.page.keyboard.press("Tab")
    focused = run.js(FOCUSED)
    run.check("notice: one Tab from the canvas reaches the notice's first button",
              focused["inNotice"] and focused["text"] == "Act", focused=focused)
    run.js("() => Q.ui.closeNotice()")


def banner_pills_and_notice_together(run):
    run.js(BANNER_FOR, SAVE_FAILED)
    run.js("() => Q.store.setLocked(true)")
    show(run, "All three", ["Act"])
    col = run.js(COLUMN)
    banner, pills, notice = col["banner"], col["pills"], col["notice"]
    stacked = (banner["bottom"] > banner["top"] and pills["bottom"] > pills["top"] and notice["bottom"] > notice["top"]
               and banner["bottom"] <= pills["top"] and pills["bottom"] <= notice["top"])
    run.check("notice: the save banner comes first in the column, then the pills, then the notice, none over another",
              col["first"] == "save-banner" and stacked, column=col)
    column, bar = col["column"], col["floatBar"]
    apart = (column["bottom"] <= bar["top"] or bar["bottom"] <= column["top"]
             or column["right"] <= bar["left"] or bar["right"] <= column["left"])
    run.check("notice: the column with all three showing is clear of the float bar", apart, column=column, float_bar=bar)
    nothing_shown(run)


def locked_pill_still_toggles(run):
    """Guard: the pill in its new place still unlocks the layout."""
    run.js(BANNER_FOR, {"ok": True})
    run.js("() => Q.store.setLocked(true)")
    run.page.click("#locked-pill")
    unlocked = run.wait_until(LOCKED_IS, arg=False)
    hidden = run.js("() => document.querySelector('#locked-pill').hidden")
    run.check("notice: the locked pill still unlocks the layout", unlocked and hidden, hidden=hidden)


# ---------------------------------------------------------------- Space

def space_drag(run):
    """Holds Space and drags from the first piece's middle. Returns whether panning was armed, and the places before
    and after."""
    before = run.js(PLACES)
    x, y = run.js(PIECE_MIDDLE)
    run.page.mouse.move(x, y)
    run.page.keyboard.down("Space")
    try:
        can_pan = run.js(CAN_PAN)
        run.page.mouse.down()
        run.page.mouse.move(x + 60, y + 40, steps=6)
        run.page.mouse.up()
    finally:
        run.page.keyboard.up("Space")
    return can_pan, before, run.js(PLACES)


def space_on_the_canvas_still_pans(run):
    """Guard."""
    open_quilt(run)
    run.page.focus(CANVAS)
    can_pan, before, after = space_drag(run)
    run.check("notice: Space and a drag on the canvas still pan",
              can_pan and after["view"] != before["view"] and after["pieces"] == before["pieces"],
              can_pan=can_pan, before=before, after=after)


def space_after_a_mouse_click_still_pans(run):
    """Guard: a button a mouse click focused leaves Space to the canvas. Fit, as the phone layout hides Zoom in."""
    open_quilt(run)
    run.page.click("#btn-fit")
    can_pan, before, after = space_drag(run)
    run.check("notice: after a mouse click on Fit, Space and a drag pan and move no piece",
              can_pan and after["view"] != before["view"] and after["pieces"] == before["pieces"],
              can_pan=can_pan, before=before, after=after)


def space_after_click_then_alt_still_pans(run):
    """Guard: a lone modifier is no keyboard use (Alt+Tab away and back sends only Alt), so after a click Space pans."""
    run.page.click("#btn-grid")
    clicked = run.js(GRID)
    run.page.keyboard.press("Alt")
    run.page.keyboard.down("Space")
    can_pan = run.js(CAN_PAN)
    run.page.keyboard.up("Space")
    after = run.js(GRID)
    run.check("notice: after a mouse click on Show grid and a lone Alt, Space arms panning and does not toggle the grid",
              can_pan and after == clicked, can_pan=can_pan, clicked=clicked, after_space=after)


def space_after_click_then_key_still_pans(run, key):
    """A shortcut key moves no focus, so the button a mouse click focused still leaves Space to pan: two pieces added,
    Undo clicked once, then the key; a second undo would take a piece away."""
    open_quilt(run)
    run.js("() => { const id = Q.store.state.shapes[0].id; Q.editor.addPiece(id); Q.editor.addPiece(id); }")
    run.page.click("#btn-undo")
    run.page.keyboard.press(key)
    can_pan, before, after = space_drag(run)
    run.check(f"notice: after a mouse click on Undo and {key}, Space and a drag pan, and nothing more is undone",
              can_pan and after["view"] != before["view"] and after["pieces"] == before["pieces"],
              can_pan=can_pan, before=before, after=after)


def space_after_click_then_escape_still_pans(run):
    space_after_click_then_key_still_pans(run, "Escape")


def space_after_click_then_r_still_pans(run):
    space_after_click_then_key_still_pans(run, "r")


def space_after_clicking_grid_does_not_toggle_it(run):
    """Guard."""
    run.page.click("#btn-grid")
    clicked = run.js(GRID)
    run.page.keyboard.press("Space")
    pressed = run.js(GRID)
    run.check("notice: Space after a mouse click on Show grid does not toggle it", pressed == clicked,
              clicked=clicked, after_space=pressed)


def space_after_closing_a_dialog_with_the_mouse_still_pans(run):
    """The focus a dialog gives back to the button that opened it came from the mouse, so Space still pans."""
    open_quilt(run)
    run.click("#btn-help")
    run.wait_until(HELP_OPEN)
    run.page.click("#help-dialog [data-close]")
    run.wait_until(HELP_CLOSED)
    focus = run.js(FOCUSED)
    can_pan, before, after = space_drag(run)
    reopened = run.js(HELP_OPEN)
    run.check("notice: after Tips is opened and closed with the mouse, Space and a drag pan and Tips stays closed",
              can_pan and after["view"] != before["view"] and after["pieces"] == before["pieces"] and not reopened,
              focus=focus, can_pan=can_pan, reopened=reopened, before=before, after=after)
    if reopened:
        run.js("() => document.querySelector('#help-dialog').close()")


def space_after_escape_closes_a_mouse_opened_dialog_pans(run):
    """Escape moves no focus from control to control, so the focus the guide gives back to its button stays the
    mouse's."""
    open_quilt(run)
    run.click("#btn-cutting")
    opened = run.wait_until(DIALOG_OPEN, arg="#cutting-dialog")
    run.page.keyboard.press("Escape")
    closed = run.wait_until(DIALOG_CLOSED, arg="#cutting-dialog")
    focus = run.js(FOCUSED)
    can_pan, before, after = space_drag(run)
    reopened = run.js(DIALOG_OPEN, "#cutting-dialog")
    run.check("notice: after the cutting guide is opened with the mouse and closed with Escape, Space and a drag pan "
              "and the guide stays closed",
              opened and closed and can_pan and after["view"] != before["view"]
              and after["pieces"] == before["pieces"] and not reopened,
              focus=focus, can_pan=can_pan, reopened=reopened, before=before, after=after)
    if reopened:
        run.js("() => document.querySelector('#cutting-dialog').close()")


def space_presses_the_opener_a_dialog_gave_back_to_the_keyboard(run):
    """Guard: Tab reaches the button, so the focus Escape gives back to it is the keyboard's and Space presses it. Tips,
    or Export in the phone layout, where Tips sits in the More menu."""
    opener, dialog = ("#btn-export", "#export-dialog") if run.phone_layout else ("#btn-help", "#help-dialog")
    open_quilt(run)
    no_pill_or_banner(run)
    run.page.focus(opener)
    run.page.keyboard.press("Shift+Tab")
    run.page.keyboard.press("Tab")
    reached = run.js(FOCUSED)
    run.page.keyboard.press("Enter")
    opened = run.wait_until(DIALOG_OPEN, arg=dialog)
    run.page.keyboard.press("Escape")
    closed = run.wait_until(DIALOG_CLOSED, arg=dialog)
    run.page.keyboard.down("Space")
    can_pan = run.js(CAN_PAN)
    run.page.keyboard.up("Space")
    reopened = run.wait_until(DIALOG_OPEN, arg=dialog)
    run.check(f"notice: Tab to {opener}, Enter opens its dialog, Escape closes it, and Space opens it again",
              reached["id"] == opener[1:] and opened and closed and reopened and not can_pan,
              reached=reached, can_pan=can_pan)
    run.js("(sel) => document.querySelector(sel).close()", dialog)


def space_presses_a_button_tabbed_to_after_mouse_use(run):
    open_quilt(run)
    no_pill_or_banner(run)
    run.page.click("#btn-fit")
    run.page.keyboard.press("Tab")
    focus = run.js(FOCUSED)
    before = run.js(GRID)
    run.page.keyboard.down("Space")
    can_pan = run.js(CAN_PAN)
    run.page.keyboard.up("Space")
    after = run.js(GRID)
    run.check("notice: after a mouse click on Fit, Tab to Show grid and Space toggles the grid and does not arm panning",
              focus["id"] == "btn-grid" and after == (not before) and not can_pan, focus=focus, grid_before=before,
              grid_after=after, can_pan=can_pan)


def tab_to_grid(run):
    """Tabs from the canvas to Show grid."""
    run.page.focus(CANVAS)
    for _ in range(30):
        run.page.keyboard.press("Tab")
        if run.js("() => document.activeElement.id") == "btn-grid":
            break


def space_presses_a_button_reached_by_keyboard(run):
    open_quilt(run)  # another quilt closes any notice
    no_pill_or_banner(run)
    tab_to_grid(run)
    before = run.js(GRID)
    run.page.keyboard.down("Space")
    can_pan = run.js(CAN_PAN)
    run.page.keyboard.up("Space")
    after = run.js(GRID)
    run.check("notice: Space on Show grid reached with Tab toggles the grid and does not arm panning",
              after == (not before) and not can_pan, focus=run.js(FOCUSED), grid_before=before, grid_after=after,
              can_pan=can_pan)


def space_presses_the_notice_button(run):
    nothing_shown(run)
    show(run, "Press me", ["Go"])
    run.page.focus(CANVAS)
    run.page.keyboard.press("Tab")
    run.page.keyboard.down("Space")
    can_pan = run.js(CAN_PAN)
    run.page.keyboard.up("Space")
    pressed = run.js("() => window.pressed")
    run.check("notice: Space on the notice's button reached with Tab presses it", pressed == ["Go"] and not can_pan,
              pressed=pressed, can_pan=can_pan)


def space_after_clicking_a_keyboard_focused_button_pans(run):
    """A click on the button the keyboard had reached moves no focus, yet the mouse was used last, so Space pans."""
    open_quilt(run)
    no_pill_or_banner(run)
    tab_to_grid(run)
    focus = run.js(FOCUSED)
    before = run.js(GRID)
    run.page.click("#btn-grid")
    can_pan, places_before, places_after = space_drag(run)
    after = run.js(GRID)
    run.check("notice: Tab to Show grid, then a mouse click on it: Space and a drag pan, and the grid toggled once",
              focus["id"] == "btn-grid" and can_pan and places_after["view"] != places_before["view"]
              and places_after["pieces"] == places_before["pieces"] and after == (not before),
              focus=focus, grid_before=before, grid_after=after, can_pan=can_pan, before=places_before,
              after=places_after)


def space_on_a_shape_adds_it_without_panning(run):
    open_quilt(run)
    before = run.js(PIECES)
    run.reach("#shape-library")  # on a phone, the Shapes sheet
    run.page.focus("#shape-library .shape-item")
    run.page.keyboard.down("Space")
    can_pan = run.js(CAN_PAN)
    run.page.keyboard.up("Space")
    after = run.js(PIECES)
    run.close_sheet()
    run.check("notice: Space on a shape in the library adds it and does not arm panning",
              after == before + 1 and not can_pan, pieces_before=before, pieces_after=after, can_pan=can_pan)


CHECKS = [
    repair_notice_stays,
    repair_notice_leaves_the_quilt_below_it,
    dismiss_moves_focus_to_canvas,
    replaced_by_next,
    action_focuses_canvas_closes_then_runs,
    until_edit_closes_on_edit_and_on_undo,
    until_edit_closes_on_redo,
    until_edit_closes_on_adding_a_fabric,
    until_edit_closes_on_editing_a_fabric,
    until_edit_closes_on_reordering_fabrics,
    load_under_the_focus_gives_it_to_the_canvas,
    replaced_under_the_focus_gives_it_to_the_canvas,
    until_edit_stays_on_rename_grid_and_selection,
    escape_does_not_close_it,
    new_quilt_closes_only_when_confirmed,
    failed_open_keeps_it,
    live_region_always_in_the_tree,
    empty_column_takes_no_space_and_no_taps,
    one_tab_from_canvas_reaches_it,
    banner_pills_and_notice_together,
    locked_pill_still_toggles,
    space_on_the_canvas_still_pans,
    space_after_a_mouse_click_still_pans,
    space_after_click_then_alt_still_pans,
    space_after_click_then_escape_still_pans,
    space_after_click_then_r_still_pans,
    space_after_clicking_grid_does_not_toggle_it,
    space_after_closing_a_dialog_with_the_mouse_still_pans,
    space_after_escape_closes_a_mouse_opened_dialog_pans,
    space_presses_the_opener_a_dialog_gave_back_to_the_keyboard,
    space_presses_a_button_tabbed_to_after_mouse_use,
    space_presses_a_button_reached_by_keyboard,
    space_presses_the_notice_button,
    space_after_clicking_a_keyboard_focused_button_pans,
    space_on_a_shape_adds_it_without_panning,
]


def run(run):
    run.open_app()
    for check in CHECKS:
        attempt(run, check)
