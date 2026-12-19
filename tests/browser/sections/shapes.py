"""Section shapes: deleting and editing a library shape, the Shape builder's and the import's refusals of a size the canvas
cannot hold, the picture import's 400″ refusal, and the lock."""
import base64

NAME = "shapes"
PHONE = False

LOCK_TOAST = "The layout is locked — use the lock button to unlock it"

# withTilted (the transforms section) adds t45: a half-square triangle turned 45°, centred at (20, 20).
SHAPES_PROJECT = """(withTilted) => {
  const g = Q.geo;
  const shape = (id, name, type, params) => ({ id, name, type, params, points: g.buildShape(type, params) });
  const shapes = [shape('sq3', 'Square 3', 'square', { size: 3 }), shape('hst3', 'HST 3', 'hst', { size: 3 }),
    shape('rect', 'Rectangle 6×3', 'rectangle', { w: 6, h: 3 })];
  const piece = (id, shapeId, x, y) => ({ id, shapeId, x, y, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: 'white', fill: {} });
  const pieces = [0, 1, 2, 3].map((i) => piece('sq' + i, 'sq3', 1.5 + 3 * i, 1.5))
    .concat([piece('h0', 'hst3', 1.5, 4.5), piece('h1', 'hst3', 4.5, 4.5), piece('r0', 'rect', 3, 7.5)]);
  if (withTilted) pieces.push({ ...piece('t45', 'hst3', 20, 20), rotation: 45 });
  Q.store.importProjectFile(JSON.stringify({ app: 'quilt-designer', version: 2, name: 'Shapes check', quilt: { gridSize: 1 },
    shapes, fabrics: [{ id: 'white', name: 'White', kind: 'color', color: '#ffffff' }], blocks: [],
    layout: { centre: { width: 36, height: 36, pieces, grids: [] }, borders: [] }, order: pieces.map((p) => p.id) }));
  return { shapes: shapes.length, pieces: pieces.length };
}"""

# The canvas draws `pieces` pieces and the library lists `shapes` shapes, with no undo step yet: a project just opened.
OPENED = """([pieces, shapes]) => document.querySelectorAll('#stage .piece').length === pieces
  && document.querySelectorAll('#shape-library .shape-item').length === shapes && !Q.store.canUndo()"""

TOAST_IS = "(text) => document.querySelector('#toast').textContent === text"
LIBRARY_HOLDS = "(n) => document.querySelectorAll('#shape-library .shape-item').length === n"
NOTHING_TO_UNDO = "() => !Q.store.canUndo()"
SHAPE_DIALOG_CLOSED = "() => !document.querySelector('#shape-dialog').open"
LOCKED_IS = "(locked) => Q.store.state.locked === locked"

# An 8 × 6 checkerboard of dark and light blocks, 40 px each, as a PNG data URL.
PICTURE = """() => {
  const dark = ['#1b2631', '#7b241c', '#154360'], light = ['#f9e79f', '#d5f5e3', '#fadbd8'];
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 240;
  const ctx = c.getContext('2d');
  for (let r = 0; r < 6; r++) for (let col = 0; col < 8; col++) {
    ctx.fillStyle = ((col + r) % 2 ? light : dark)[(col + 2 * r) % 3];
    ctx.fillRect(col * 40, r * 40, 40, 40);
  }
  return c.toDataURL('image/png');
}"""

IMPORT_LINE = """() => ({ summary: document.querySelector('#import-summary').textContent,
  disabled: document.querySelector('#import-go').disabled, button: document.querySelector('#import-go').textContent,
  open: document.querySelector('#import-dialog').open, cols: +document.querySelector('#import-cols').value,
  rows: +document.querySelector('#import-rows').value })"""

# The import summary counts what the import will make (not a refusal), and Import is enabled.
IMPORT_READY = """() => /pieces/.test(document.querySelector('#import-summary').textContent)
  && !document.querySelector('#import-go').disabled"""
IMPORT_SAYS = "(text) => document.querySelector('#import-summary').textContent === text"

# The Shape builder's refusal line: its text and whether it shows, or null when the page has no such line.
SHAPE_REFUSAL = """() => { const n = document.querySelector('#shape-refusal'); return n && { text: n.textContent, hidden: n.hidden }; }"""
SHAPE_REFUSAL_IS_HIDDEN = "() => { const n = document.querySelector('#shape-refusal'); return !!n && n.hidden; }"
SHAPE_DIALOG_OPEN = "() => document.querySelector('#shape-dialog').open"
TOO_BIG = "That shape is too big."
TOO_FAR = "That would put a piece too far from the canvas."


def open_shapes_project(run, with_tilted=False):
    """Opens SHAPES_PROJECT (with t45 when asked) and waits until it is drawn."""
    opened = run.js(SHAPES_PROJECT, with_tilted)
    run.wait_until(OPENED, arg=[opened["pieces"], opened["shapes"]])


def shapes_delete(run):
    open_shapes_project(run)
    run.library_button(0, "delete").click()
    confirm = run.page.locator("dialog.modal-sm[open]")
    confirm.wait_for()
    question = confirm.locator(".confirm-text").text_content()
    confirm.locator("button[value=yes]").click()
    run.wait_until(LIBRARY_HOLDS, arg=2)
    after, toast = run.state(), run.toast()
    run.check("shapes: delete a shape in use asks first, takes its 4 pieces, and toasts",
              after["shapes"] == ["hst3", "rect"] and after["pieces"] == 3 and after["libraryItems"] == 2 and after["canUndo"]
              and "4 pieces using it" in question and toast == "Shape removed — Ctrl+Z to undo",
              question=question, toast=toast, after=after)
    run.click("#btn-undo")
    run.wait_until(LIBRARY_HOLDS, arg=3)
    undone = run.state()
    run.check("shapes: undo brings the shape back in its place with its pieces, in one step",
              undone["shapes"] == ["sq3", "hst3", "rect"] and undone["pieces"] == 7 and undone["libraryItems"] == 3
              and not undone["canUndo"], undone=undone)


def shapes_edit(run):
    open_shapes_project(run)
    run.library_button(0, "edit").click()
    run.page.wait_for_selector("#shape-dialog[open]")
    title = run.page.text_content("#shape-dialog-title")
    run.page.locator("#param-form input").first.fill("4")
    run.click("#shape-save")
    run.wait_until(SHAPE_DIALOG_CLOSED)
    after, toast = run.state(), run.toast()
    shown = run.js("() => document.querySelector('#shape-library .shape-item .meta').textContent")
    dialog_open = run.js("() => document.querySelector('#shape-dialog').open")
    run.check("shapes: editing a shape keeps its id and place, and pieces cut from it stay",
              title == "Edit shape" and not dialog_open and toast == "Shape updated" and after["shapes"] == ["sq3", "hst3", "rect"]
              and after["sizes"][0] == 4 and after["pieces"] == 7 and "4″ × 4″" in shown and after["canUndo"],
              title=title, toast=toast, after=after, library=shown)
    run.click("#btn-undo")
    run.wait_until(NOTHING_TO_UNDO)
    undone = run.state()
    run.check("shapes: undo gives the shape its old size, in one step",
              undone["shapes"] == ["sq3", "hst3", "rect"] and undone["sizes"][0] == 3 and not undone["canUndo"], undone=undone)


# A stored 150-sided polygon: its outline has 100 corners, which is all the shape builder draws.
POLYGON_PROJECT = """() => {
  const shape = { id: 'poly', name: 'Polygon', type: 'polygon', params: { sides: 100, side: 2 } };
  const piece = { id: 'p0', shapeId: 'poly', x: 3, y: 3, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: 'white', fill: {} };
  Q.store.importProjectFile(JSON.stringify({ app: 'quilt-designer', version: 2, name: 'Polygon check', quilt: { gridSize: 1 },
    shapes: [shape], fabrics: [{ id: 'white', name: 'White', kind: 'color', color: '#ffffff' }], blocks: [],
    layout: { centre: { width: 36, height: 36, pieces: [piece], grids: [] }, borders: [] }, order: ['p0'] }));
  Q.store.state.shapes[0].params = { sides: 150, side: 2 };
}"""
SHAPE_PARAMS = "() => Q.store.state.shapes.find((s) => s.id === 'poly').params"


def shapes_edit_count_limit(run):
    run.js(POLYGON_PROJECT)
    run.wait_until(OPENED, arg=[1, 1])
    run.library_button(0, "edit").click()
    run.page.wait_for_selector("#shape-dialog[open]")
    shown = run.page.locator("#param-form input").first.input_value()
    run.page.locator("#param-form input").nth(1).fill("3")
    run.click("#shape-save")
    run.wait_until(SHAPE_DIALOG_CLOSED)
    saved = run.js(SHAPE_PARAMS)
    run.check("shapes: a stored 150-sided polygon opens showing 100 sides, and saves with 100",
              shown == "100" and saved == {"sides": 100, "side": 3}, shown=shown, saved=saved)


def shapes_builder_refusal(run):
    """A square of Size 200000 is refused when saved: the dialog stays open with the line saying why, the library is
    as it was, and changing the Size takes the line away."""
    open_shapes_project(run)
    before = run.state()
    run.click("#btn-new-shape")
    run.page.wait_for_selector("#shape-dialog[open]")
    run.page.click('#type-grid [data-type="square"]')
    run.page.locator("#param-form input").first.fill("200000")
    run.click("#shape-save")
    refusal, after, dialog_open = run.js(SHAPE_REFUSAL), run.state(), run.js(SHAPE_DIALOG_OPEN)
    run.check("shapes: a square of Size 200000 is refused with the reason, the dialog stays open and the library is as it was",
              dialog_open and refusal == {"text": TOO_BIG, "hidden": False} and after == before,
              dialog_open=dialog_open, refusal=refusal, before=before, after=after)
    run.page.locator("#param-form input").first.fill("3")
    run.wait_until(SHAPE_REFUSAL_IS_HIDDEN)
    refusal = run.js(SHAPE_REFUSAL)
    run.check("shapes: changing the Size takes the refusal line away", refusal is not None and refusal["hidden"], refusal=refusal)

    run.page.locator("#param-form input").first.fill("200000")
    run.click("#shape-save")
    shown = run.js(SHAPE_REFUSAL)
    run.click("#shape-cancel")
    run.wait_until(SHAPE_DIALOG_CLOSED)
    run.click("#btn-new-shape")
    run.page.wait_for_selector("#shape-dialog[open]")
    reopened = run.js(SHAPE_REFUSAL)
    run.check("shapes: opening the dialog again shows no refusal line",
              shown == {"text": TOO_BIG, "hidden": False} and reopened is not None and reopened["hidden"], shown=shown, reopened=reopened)
    run.click("#shape-cancel")
    run.wait_until(SHAPE_DIALOG_CLOSED)


def open_import_with_picture(run):
    run.click("#btn-import")
    run.page.wait_for_selector("#import-dialog[open]")
    png = base64.b64decode(run.js(PICTURE).split(",", 1)[1])
    run.page.set_input_files("#import-input", files=[{"name": "blocks.png", "mimeType": "image/png", "buffer": png}])
    run.page.wait_for_function("() => /pieces/.test(document.querySelector('#import-summary').textContent)")
    return run.js(IMPORT_LINE)


def set_cell(run, inches):
    """Types an in-range cell size and waits for the summary the import re-runs to (60 ms after typing)."""
    run.page.fill("#import-cell", str(inches))
    run.wait_until(IMPORT_READY)
    return run.js(IMPORT_LINE)


def import_refused(run):
    open_shapes_project(run)
    before = run.state()
    first = open_import_with_picture(run)
    cols, rows = first["cols"], first["rows"]
    big = -(-401 // cols)  # the smallest whole cell size that makes the quilt wider than 400″
    refusal = "This picture would make a quilt wider than 400″. Use a smaller cell size."
    run.record["picture"] = {"cols": cols, "rows": rows, "first_line": first, "big_cell": big}

    # The click lands while the run for the new cell size is still waiting (60 ms): the click runs it first.
    at_click = run.js("""(big) => { const cell = document.querySelector('#import-cell'), go = document.querySelector('#import-go');
        cell.value = String(big); cell.dispatchEvent(new Event('input', { bubbles: true }));
        const enabled = !go.disabled; go.click(); return { enabledAtClick: enabled }; }""", big)
    # Kept pause: the check is that the refusal outlasts the 60 ms re-run the typing scheduled, so time must pass.
    run.page.wait_for_timeout(300)
    line, after = run.js(IMPORT_LINE), run.state()
    run.check("import: a cell size typed and clicked at once is refused, and the refusal is still there 300 ms later",
              at_click["enabledAtClick"] and line["summary"] == refusal and line["disabled"] and line["open"]
              and after["fabrics"] == before["fabrics"] and not after["canUndo"] and after["pieces"] == before["pieces"],
              at_click=at_click, line=line, after=after)

    ok_line = set_cell(run, 3)
    run.check("import: back in range, the summary returns and Import is enabled",
              "pieces" in ok_line["summary"] and not ok_line["disabled"], line=ok_line)

    run.page.fill("#import-cell", str(big))
    run.click("#import-go", force=True)  # as a quilter would click it, enabled or not
    # Kept pause: as above, the refusal must outlast the 60 ms re-run the typing scheduled.
    run.page.wait_for_timeout(300)
    line, after = run.js(IMPORT_LINE), run.state()
    run.check("import: typing a size over 400″ then clicking Import leaves the refusal shown and Import disabled",
              line["summary"] == refusal and line["disabled"] and line["open"] and after["fabrics"] == before["fabrics"]
              and not after["canUndo"], line=line, after=after)

    run.page.check("input[name=import-mode][value=add]")
    run.wait_until(IMPORT_READY)
    add_line = run.js(IMPORT_LINE)
    run.page.check("input[name=import-mode][value=replace]")
    run.wait_until(IMPORT_SAYS, arg=refusal)
    back_line = run.js(IMPORT_LINE)
    run.check("import: add mode clears the refusal; replace brings it back",
              "pieces" in add_line["summary"] and not add_line["disabled"] and back_line["summary"] == refusal and back_line["disabled"],
              add=add_line, replace=back_line)


def import_applied(run):
    snap = run.js("() => Q.store.snapshot()")
    line = set_cell(run, 3)
    cols, rows = line["cols"], line["rows"]
    count = int(line["button"].split()[1])
    run.click("#import-go")
    run.page.wait_for_function("() => !document.querySelector('#import-dialog').open")
    run.wait_until("() => document.querySelector('#toast').textContent.startsWith('Imported ')")
    after, toast = run.state(), run.toast()
    run.check("import: at 3″ the import is applied: the quilt is the grid's size, the dialog closes and it toasts",
              after["quilt"] == [cols * 3, rows * 3] and after["pieces"] == count and after["canUndo"]
              and toast.startswith(f"Imported {count} pieces in "), line=line, toast=toast, after=after)
    run.click("#btn-undo")
    run.wait_until(NOTHING_TO_UNDO)
    undone = run.state()
    same = run.js("(snap) => Q.store.snapshot() === snap", snap)
    run.check("import: one undo takes back the pieces, the size and the new fabrics",
              same and not undone["canUndo"], undone=undone)


def import_cell_too_far(run):
    """Guard: the import already shows the refusal of the quilt edits. In Add to quilt mode a cell size of 3e38 would put
    every piece out of reach; the summary line says so and no piece is added."""
    open_shapes_project(run)
    before = run.state()
    open_import_with_picture(run)
    run.page.check("input[name=import-mode][value=add]")
    run.page.fill("#import-cell", "3e38")
    run.click("#import-go")
    run.wait_until(IMPORT_SAYS, arg=TOO_FAR)
    line, after = run.js(IMPORT_LINE), run.state()
    run.check("import: a cell size of 3e38 in add mode says the piece would be too far from the canvas and adds nothing",
              line["summary"] == TOO_FAR and line["open"] and after["pieces"] == before["pieces"] and after["fabrics"] == before["fabrics"]
              and not after["canUndo"], line=line, before=before, after=after)
    run.page.click("#import-dialog [data-close]")
    run.wait_until("() => !document.querySelector('#import-dialog').open")


def locked(run):
    open_shapes_project(run)
    run.click("#btn-lock")
    run.wait_until(LOCKED_IS, arg=True)
    run.click("#btn-import")
    run.wait_until(TOAST_IS, arg=LOCK_TOAST)
    import_open, toast = run.js("() => document.querySelector('#import-dialog').open"), run.toast()
    run.check("locked: the import button refuses with the lock toast", not import_open and toast == LOCK_TOAST,
              import_open=import_open, toast=toast)

    run.js("() => { document.querySelector('#toast').textContent = ''; }")
    run.library_button(0, "edit").click()
    run.wait_until(TOAST_IS, arg=LOCK_TOAST)
    builder_open, toast = run.js("() => document.querySelector('#shape-dialog').open"), run.toast()
    run.check("locked: the library's Edit refuses with the lock toast", not builder_open and toast == LOCK_TOAST,
              builder_open=builder_open, toast=toast)

    run.js("() => { document.querySelector('#toast').textContent = ''; }")
    run.library_button(0, "delete").click()
    run.wait_until(TOAST_IS, arg=LOCK_TOAST)
    asked, toast, after = run.js("() => !!document.querySelector('dialog.modal-sm[open]')"), run.toast(), run.state()
    run.check("locked: the library's Delete refuses with the lock toast", not asked and toast == LOCK_TOAST and after["shapes"] == ["sq3", "hst3", "rect"],
              asked=asked, toast=toast, after=after)

    run.click("#btn-new-shape")
    run.page.wait_for_selector("#shape-dialog[open]")
    name = run.page.input_value("#shape-name")
    run.click("#shape-save")
    run.wait_until(SHAPE_DIALOG_CLOSED)
    after, toast = run.state(), run.toast()
    run.check("locked: New shape still adds a shape", len(after["shapes"]) == 4 and after["libraryItems"] == 4
              and toast == f"“{name}” added to your library" and after["canUndo"], shape_name=name, toast=toast, after=after)
    run.click("#btn-lock")
    run.wait_until(LOCKED_IS, arg=False)


# Where the focus is: the library row holding it (its index, or -1), what in the row has it ('row' or its data-act),
# whether that control shows, and the focused element's id.
# Whether an element shows: laid out, and neither it nor a box round it fully transparent.
IS_SHOWN = """(el) => { if (!el.getClientRects().length) return false;
  for (let box = el; box; box = box.parentElement) if (getComputedStyle(box).opacity === '0') return false;
  return true; }"""
SHAPE_FOCUS = """() => { const isShown = """ + IS_SHOWN + """, a = document.activeElement;
  const row = a.closest('#shape-library .shape-item'), rows = [...document.querySelectorAll('#shape-library .shape-item')];
  return { index: rows.indexOf(row), on: row === a ? 'row' : (a.dataset.act || null), shown: isShown(a), id: a.id }; }"""
# Whether the Edit and Remove buttons of the library row at this index show.
ROW_BUTTONS_SHOWN = """(index) => { const isShown = """ + IS_SHOWN + """;
  return [...document.querySelectorAll('#shape-library .shape-item')[index].querySelectorAll('[data-act]')].map(isShown); }"""
FOCUS_IN_ROW = """(index) => document.querySelectorAll('#shape-library .shape-item')[index].contains(document.activeElement)"""
SHAPE_FOCUS_IS = """(want) => { const a = document.activeElement, rows = [...document.querySelectorAll('#shape-library .shape-item')];
  return want === 'new' ? a.id === 'btn-new-shape' : rows.indexOf(a) === want; }"""
CONFIRM_OPEN = "() => !!document.querySelector('dialog.modal-sm[open]')"
# The browser sends a dialog's close event a moment after the dialog closes, and the app gives the focus back on it:
# NOTE_CLOSE (given the dialog's selector) before closing, then wait for CLOSE_HANDLED.
NOTE_CLOSE = """(selector) => { window.closeHandled = false;
  document.querySelector(selector).addEventListener('close', () => setTimeout(() => (window.closeHandled = true)), { once: true }); }"""
CLOSE_HANDLED = "() => window.closeHandled === true"


def remove_by_keyboard(run, index):
    """Tabs from library row `index` to its Remove button, presses Enter, then Enter again on the question's Remove.
    Returns where the focus was when Enter was first pressed (SHAPE_FOCUS)."""
    run.page.locator("#shape-library .shape-item").nth(index).focus()
    run.page.keyboard.press("Tab")
    run.page.keyboard.press("Tab")
    on_remove = run.js(SHAPE_FOCUS)
    run.page.keyboard.press("Enter")
    run.wait_until(CONFIRM_OPEN)
    run.page.keyboard.press("Enter")
    return on_remove


def library_by_keyboard(run):
    open_shapes_project(run)
    run.reach("#shape-library")
    run.page.locator("#shape-library .shape-item").nth(0).focus()
    run.page.keyboard.press("Tab")
    on_edit = run.js(SHAPE_FOCUS)
    run.page.keyboard.press("Enter")
    opened = run.wait_until("() => document.querySelector('#shape-dialog').open")
    after = run.state()
    run.check("shapes: Tab from a library row reaches its Edit button, and Enter opens the builder without adding a piece",
              on_edit == {"index": 0, "on": "edit", "shown": True, "id": ""} and opened and after["pieces"] == 7
              and not after["canUndo"], on_edit=on_edit, after=after)
    run.js(NOTE_CLOSE, "#shape-dialog")
    run.page.keyboard.press("Escape")
    run.wait_until(CLOSE_HANDLED)
    back = run.wait_until(FOCUS_IN_ROW, arg=0)
    run.check("shapes: closing the builder opened from a row's Edit puts the focus back in that row", back,
              focus=run.js(SHAPE_FOCUS))

    on_remove = remove_by_keyboard(run, 1)
    removed = run.wait_until(LIBRARY_HOLDS, arg=2)
    took_its_place = run.wait_until(SHAPE_FOCUS_IS, arg=1)
    remove_by_keyboard(run, 1)
    last = run.wait_until(LIBRARY_HOLDS, arg=1) and run.wait_until(SHAPE_FOCUS_IS, arg=0)
    remove_by_keyboard(run, 0)
    empty = run.wait_until(LIBRARY_HOLDS, arg=0) and run.wait_until(SHAPE_FOCUS_IS, arg="new")
    run.check("shapes: Remove by keyboard keeps the focus in the library: on the row that took its place, the last row, "
              "then New shape when the library is empty",
              on_remove == {"index": 1, "on": "delete", "shown": True, "id": ""} and removed and took_its_place and last and empty,
              on_remove=on_remove, focus=run.js(SHAPE_FOCUS), after=run.state())


def clicked_row_shows_no_buttons(run):
    """A shape row clicked with the mouse keeps the focus, but its Edit and Remove hide once the pointer leaves. The
    focus starts off the library, as for a quilter using only the mouse: a row the keyboard left focused stays so."""
    open_shapes_project(run)
    run.js("() => document.activeElement && document.activeElement.blur()")
    run.reach("#shape-library")
    run.page.locator("#shape-library .shape-item .meta").nth(0).click()
    added = run.wait_until("() => Q.store.state.pieces.length === 8")
    run.page.mouse.move(5, 5)
    focus, buttons = run.js(SHAPE_FOCUS), run.js(ROW_BUTTONS_SHOWN, 0)
    run.check("shapes: after a mouse click on a library row and the pointer moved away, its Edit and Remove do not show",
              added and focus["index"] == 0 and buttons == [False, False], focus=focus, buttons=buttons)


def run(run):
    run.open_app()
    shapes_delete(run)
    shapes_edit(run)
    shapes_edit_count_limit(run)
    shapes_builder_refusal(run)
    import_refused(run)
    import_applied(run)
    import_cell_too_far(run)
    locked(run)
    library_by_keyboard(run)
    clicked_row_shows_no_buttons(run)
