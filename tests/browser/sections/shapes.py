"""Section shapes: library shape editing/deletion, Shape builder and import refusals, lock, and angled-diamond shapes."""

import base64

from page_state import (CLEAR_TOAST, CONFIRM_OPEN, LOCKED_IS, NOTHING_TO_UNDO, PIECE_COUNT_IS, SHAPE_DIALOG_CLOSED,
                        SHAPE_DIALOG_OPEN, SNAPSHOT, TOAST_IS)

NAME = "shapes"
PHONE = False


# ============================================================ shapes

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
  Q.store.importProjectFile(JSON.stringify({ app: 'quilt-designer', version: 3, name: 'Shapes check', quilt: { gridSize: 1 },
    shapes, fabrics: [{ id: 'white', name: 'White', kind: 'color', color: '#ffffff' }], blocks: [],
    layout: { centre: { width: 36, height: 36, pieces, grids: [] }, borders: [] }, order: pieces.map((p) => p.id) }));
  return { shapes: shapes.length, pieces: pieces.length };
}"""

# The canvas draws `pieces` pieces and the library lists `shapes` shapes, with no undo step yet: a project just opened.
OPENED = """([pieces, shapes]) => document.querySelectorAll('#stage .piece').length === pieces
  && document.querySelectorAll('#shape-library .shape-item').length === shapes && !Q.store.canUndo()"""

LIBRARY_HOLDS = "(n) => document.querySelectorAll('#shape-library .shape-item').length === n"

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
TOO_BIG = "That shape is too big."
TOO_FAR = "That would put a piece too far from the canvas."


def open_shapes_project(run, with_tilted=False):
    """Opens SHAPES_PROJECT (with t45 when asked) and waits until it is drawn."""
    opened = run.js(SHAPES_PROJECT, with_tilted)
    run.wait_until(OPENED, arg=[opened["pieces"], opened["shapes"]])


def feature_shape_removal(run):
    """A shape used by a spanning block cannot be removed independently."""
    shapes = [{"id": name, "type": "square", "name": name, "params": {"size": size}}
              for name, size in (("base", 3), ("feature", 2))]
    run.js(LOAD_LIBRARY, {"shapes": shapes, "pieces": [{**placed("feature"), "rotation": 0}]})
    run.js("() => { window.featureEntry = Q.blockLibrary.fromSelection(Q.store.state, ['p0'], 'Feature'); }")
    run.js(LOAD_LIBRARY, {"shapes": shapes, "pieces": [{**placed("base"), "rotation": 0}]})
    ready = run.js("""() => {
      const {store, blocks, quiltEdits, featureBlock} = Q;
      const entry = window.featureEntry;
      delete window.featureEntry;
      return quiltEdits.applyChange(blocks.repeat(store.state, ['p0'], {across: 3, down: 2}, store.uid)).applied &&
        quiltEdits.applyChange(featureBlock.change(store.state, {index: 0, across: 2, down: 2, entry}, store.uid)).applied;
    }""")
    run.wait_until(PIECE_COUNT_IS, arg=3)
    before = run.js("() => Q.store.exportProjectFile()")
    for i in range(2):
        run.js(CLEAR_TOAST)
        run.library_button(i, "delete").click()
        toast = run.wait_until(TOAST_IS, arg="That change would break a feature block. Unlink the grid first.")
        run.check(f"shapes: removing {shapes[i]['name']} from a feature grid explains the refusal before confirmation",
                  ready and toast and not run.js(CONFIRM_OPEN) and run.js("() => Q.store.exportProjectFile()") == before)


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
    dialog_open = run.js(SHAPE_DIALOG_OPEN)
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
  Q.store.importProjectFile(JSON.stringify({ app: 'quilt-designer', version: 3, name: 'Polygon check', quilt: { gridSize: 1 },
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


def replacement_picture(run):
    # Hold real decodes until we explicitly deliver their callbacks out of order.
    result = run.js("""async (data) => {
      const file = new File([await (await fetch(data)).blob()], 'pattern.png', {type: 'image/png'});
      const NativeImage = window.Image, pending = [], revoked = [];
      const release = URL.revokeObjectURL;
      URL.revokeObjectURL = url => { revoked.push(url); release.call(URL, url); };
      window.Image = function() {
        const img = new NativeImage();
        Object.defineProperty(img, 'onload', {set(done) { pending.push({img, done}); }});
        return img;
      };
      async function choose() {
        const files = new DataTransfer(), input = document.querySelector('#import-input');
        files.items.add(file);
        input.files = files.files;
        input.dispatchEvent(new Event('change'));
        const job = pending.at(-1);
        await job.img.decode();
        return job;
      }
      try {
        const first = await choose();
        const disabled = document.querySelector('#import-go').disabled;
        const next = await choose();
        next.done();
        first.done();
        const url = document.querySelector('#import-svg image').getAttribute('href');
        return {disabled, latest: url === next.img.src, released: revoked.includes(first.img.src),
                kept: !revoked.includes(next.img.src)};
      } finally { window.Image = NativeImage; URL.revokeObjectURL = release; }
    }""", run.js(PICTURE))
    run.wait_until(IMPORT_READY)
    run.check("import: replacement disables the old result and only the latest picture survives a delayed load",
              all(result.values()), result=result)


def import_refused(run):
    open_shapes_project(run)
    before = run.state()
    first = open_import_with_picture(run)
    replacement_picture(run)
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
    snap = run.js(SNAPSHOT)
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

    run.js(CLEAR_TOAST)
    run.library_button(0, "edit").click()
    run.wait_until(TOAST_IS, arg=LOCK_TOAST)
    builder_open, toast = run.js(SHAPE_DIALOG_OPEN), run.toast()
    run.check("locked: the library's Edit refuses with the lock toast", not builder_open and toast == LOCK_TOAST,
              builder_open=builder_open, toast=toast)

    run.js(CLEAR_TOAST)
    run.library_button(0, "delete").click()
    run.wait_until(TOAST_IS, arg=LOCK_TOAST)
    asked, toast, after = run.js(CONFIRM_OPEN), run.toast(), run.state()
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
# The browser sends a dialog's close event a moment after the dialog closes, and the app gives the focus back on it:
# NOTE_CLOSE (given the dialog's selector) before closing, then wait for CLOSE_HANDLED.
NOTE_CLOSE = """(selector) => { window.closeHandled = false;
  document.querySelector(selector).addEventListener('close', () => setTimeout(() => (window.closeHandled = true)), { once: true }); }"""
CLOSE_HANDLED = "() => window.closeHandled === true"


def remove_by_keyboard(run, index):
    """Open Remove from the keyboard and explicitly move from Cancel to Remove.
    Returns where the focus was when Enter was first pressed (SHAPE_FOCUS)."""
    run.page.locator("#shape-library .shape-item").nth(index).focus()
    run.page.keyboard.press("Tab")
    run.page.keyboard.press("Tab")
    on_remove = run.js(SHAPE_FOCUS)
    run.page.keyboard.press("Enter")
    run.wait_until(CONFIRM_OPEN)
    run.wait_until("""() => document.activeElement.matches('dialog.modal-sm[open] button[value="no"]')""")
    run.page.keyboard.press("Tab")
    run.wait_until("""() => document.activeElement.matches('dialog.modal-sm[open] button[value="yes"]')""")
    run.page.keyboard.press("Enter")
    return on_remove


def library_by_keyboard(run):
    open_shapes_project(run)
    run.reach("#shape-library")
    run.page.locator("#shape-library .shape-item").nth(0).focus()
    run.page.keyboard.press("Tab")
    on_edit = run.js(SHAPE_FOCUS)
    run.page.keyboard.press("Enter")
    opened = run.wait_until(SHAPE_DIALOG_OPEN)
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


def run_shapes(run):
    run.open_app()
    shapes_delete(run)
    feature_shape_removal(run)
    shapes_edit(run)
    shapes_edit_count_limit(run)
    shapes_builder_refusal(run)
    import_refused(run)
    import_applied(run)
    import_cell_too_far(run)
    locked(run)
    library_by_keyboard(run)
    clicked_row_shows_no_buttons(run)


# ============================================================ angled_shapes

TILE_COUNT = 22
NBSP = "\u00a0"
# Open, and its opening animation (css/styles.css, .modal[open]) over, so a width is read at the dialog's full size.
DIALOG_SETTLED = """() => { const d = document.querySelector('#shape-dialog');
  return d.open && d.getAnimations().length === 0; }"""

# Each tile: its type, the text it shows and its title.
TILES = """() => [...document.querySelectorAll('#type-grid .type-btn')].map((b) =>
  ({ type: b.dataset.type, text: b.querySelector('span').textContent, title: b.title }))"""

# The widest run of a tile's text that cannot break across lines (a space or a hyphen is where a line may break), and
# the tile's clientWidth. A probe span, out of the flow, measures each run in the tile's own font.
TILE_ROOM = """() => [...document.querySelectorAll('#type-grid .type-btn')].map((b) => {
  const span = b.querySelector('span'), probe = document.createElement('span');
  probe.style.cssText = 'position: absolute; visibility: hidden; white-space: nowrap';
  span.append(probe);
  const widest = Math.max(...span.textContent.split(/(?<=[ -])/).map((run) => {
    probe.textContent = run.trim();
    return probe.getBoundingClientRect().width;
  }));
  probe.remove();
  return { type: b.dataset.type, widest, room: b.clientWidth };
})"""

# The size fields: what each draws, the unit written after it, its options and the option showing.
PARAM_FORM = """() => [...document.querySelectorAll('#param-form label.field')].map((f) => {
  const select = f.querySelector('select'), input = f.querySelector('input'), unit = f.querySelector('em');
  return { label: f.querySelector('span').textContent, control: select ? 'select' : input && input.type,
    unit: unit && unit.textContent, value: input && input.value,
    options: select ? [...select.options].map((o) => [o.textContent, o.value]) : null,
    shows: select && select.selectedOptions[0] ? select.selectedOptions[0].textContent : null,
    selected: select && select.value };
})"""
DIALOG_FACTS = """() => ({ title: document.querySelector('#shape-dialog-title').textContent,
  tab: document.querySelector('#shape-dialog [data-tab].active').dataset.tab,
  basicShown: !document.querySelector('#shape-dialog [data-pane="basic"]').hidden,
  tile: (document.querySelector('#type-grid .type-btn.active') || {}).dataset?.type })"""
BASIC_DIMS = "() => document.querySelector('#basic-dims').textContent"
SHAPE_NAME = "() => document.querySelector('#shape-name').value"
LAST_SHAPE = """() => { const s = Q.store.state.shapes.at(-1);
  return { type: s.type, params: s.params, angleType: typeof (s.params || {}).angle }; }"""

# The active tile's box and the picker's visible box, the scroll offsets, and each tile's own box. A tile "inside" has
# its whole box within the visible box.
PICKER = """() => {
  const grid = document.querySelector('#type-grid'), g = grid.getBoundingClientRect();
  const inside = (r) => r.left >= g.left - 0.5 && r.right <= g.right + 0.5 && r.top >= g.top - 0.5 && r.bottom <= g.bottom + 0.5;
  const tiles = [...grid.querySelectorAll('.type-btn')].map((b) => {
    const r = b.getBoundingClientRect();
    return { type: b.dataset.type, active: b.classList.contains('active'), inside: inside(r), x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  return { tiles, scrollLeft: grid.scrollLeft, scrollTop: grid.scrollTop,
    activeInside: tiles.some((t) => t.active && t.inside), grid: [g.left, g.top, g.right, g.bottom] };
}"""
ACTIVE_TILE_IS = "(type) => document.querySelector('#type-grid .type-btn.active').dataset.type === type"
SCROLL_PICKER_BACK = "() => { const g = document.querySelector('#type-grid'); g.scrollLeft = 0; g.scrollTop = 0; }"

# A quilt file holding one star: the tile Edit opens on is far along the picker's row at phone width.
STAR_PROJECT = """() => {
  const params = { points: 5, outer: 3, inner: 1.3 };
  const star = { id: 'star', name: 'Star', type: 'star', params, points: Q.geo.buildShape('star', params) };
  const piece = { id: 'p0', shapeId: 'star', x: 4, y: 4, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: 'white', fill: {} };
  Q.store.importProjectFile(JSON.stringify({ app: 'quilt-designer', version: 3, name: 'Star check', quilt: { gridSize: 1 },
    shapes: [star], fabrics: [{ id: 'white', name: 'White', kind: 'color', color: '#ffffff' }], blocks: [],
    layout: { centre: { width: 36, height: 36, pieces: [piece], grids: [] }, borders: [] }, order: ['p0'] }));
}"""

ANGLE_OPTIONS = [["30°", "30"], ["45°", "45"], ["60°", "60"]]

# The strip line under the size boxes: its element (null when the page has none) with its text, height, kind, place in the
# side panel and whether it is a live region; and what each size box and choice points at.
STRIP_LINE = """() => { const n = document.querySelector('#basic-strip');
  return n && { text: n.textContent, height: n.getBoundingClientRect().height, tag: n.tagName, className: n.className,
    last: n.parentElement.lastElementChild === n, after: n.previousElementSibling && n.previousElementSibling.id,
    inSide: n.parentElement.classList.contains('basic-side'),
    live: n.hasAttribute('aria-live') || n.hasAttribute('role') }; }"""
FIRST_BOX_TOP = "() => document.querySelector('#param-form input, #param-form select').getBoundingClientRect().top"
DESCRIBED_BY = """() => [...document.querySelectorAll('#param-form input, #param-form select')]
  .map((c) => c.getAttribute('aria-describedby'))"""
SET_FONT = """(value) => { const s = document.documentElement.style, prev = s.getPropertyValue('--font');
  if (value) s.setProperty('--font', value); else s.removeProperty('--font');
  return prev; }"""
STRIP_SIDE_3 = "2⅝″ strip · trim to 2.6213″ (¼″ seams)"
STRIP_SIDE_2 = "2″ strip · trim to 1.9142″ (¼″ seams)"
HALF_HEXAGON_ROW = "1 half hexagon (60°), finish 2″ on the short sides, 4″ on the long side"
SCALE_ALL_PIECES = """() => { const edits = Q.quiltEdits;
  const result = edits.applyChange(edits.setScale(Q.store.state, Q.store.state.pieces.map((p) => p.id), 1.25));
  return { applied: result.applied, scales: [...new Set(Q.store.state.pieces.map((p) => p.scale))] }; }"""
LIBRARY_INDEX_OF = "(name) => Q.store.state.shapes.findIndex((s) => s.name === name)"
# The Basic shape tab as a quilter sees it: the active tiles, whether the preview holds a drawing, and the size line.
BASIC_TAB = """() => ({ active: [...document.querySelectorAll('#type-grid .type-btn.active')].map((b) => b.dataset.type),
  drawing: !!document.querySelector('#basic-preview svg path'), dims: document.querySelector('#basic-dims').textContent })"""

# A quilt file; a shape given no points is built from its type and sizes, as the dialog would draw it.
LOAD_LIBRARY = """({ shapes, pieces }) => {
  const built = shapes.map((s) => (s.points ? s : { ...s, points: Q.geo.buildShape(s.type, s.params) }));
  Q.store.importProjectFile(JSON.stringify({ app: 'quilt-designer', version: 3, name: 'As drawn check', quilt: { gridSize: 1 },
    shapes: built, fabrics: [{ id: 'white', name: 'White', kind: 'color', color: '#ffffff' }], blocks: [],
    layout: { centre: { width: 36, height: 36, pieces, grids: [] }, borders: [] }, order: pieces.map((p) => p.id) })); }"""

# A drawn L.
L_OUTLINE = [[0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4]]
DRAWN_L = {"id": "drawn", "name": "Drawn L", "type": "custom", "params": None, "points": L_OUTLINE}


def open_new_shape(run):
    run.click("#btn-new-shape")
    run.page.wait_for_selector("#shape-dialog[open]")
    run.wait_until(DIALOG_SETTLED)


def close_dialog(run):
    run.click("#shape-cancel")
    run.wait_until(SHAPE_DIALOG_CLOSED)


def choose_tile(run, type_):
    run.page.click(f'#type-grid [data-type="{type_}"]')


def set_angle(run, degrees):
    """Picks the angle in the Angle choice; False (and nothing done) when the dialog draws no such choice."""
    select = run.page.locator("#param-form select")
    if select.count() == 0:
        return False
    select.select_option(str(degrees))
    return True


def set_side(run, text):
    run.page.locator("#param-form input").first.fill(text)


# ------------------------------------------------------------ the tiles

def tiles(run):
    open_new_shape(run)
    shown = run.js(TILES)
    by_type = {t["type"]: t["text"].replace(NBSP, " ") for t in shown}
    texts = list(by_type.values())
    wanted = ["Diamond (W × H)", "Diamond (side, angle)", "Half diamond", "Quarter diamond", "Half hexagon"]
    run.check("tiles: the picker holds 22 tiles, the diamond set by width and height reads Diamond (W × H) and the four "
              "new shapes have theirs",
              len(shown) == TILE_COUNT and all(w in texts for w in wanted) and by_type.get("diamond") == "Diamond (W × H)"
              and by_type.get("angleDiamond") == "Diamond (side, angle)", count=len(shown), texts=texts)

    raw = {t["type"]: t["text"] for t in shown}
    expected_raw = {"diamond": f"Diamond (W{NBSP}×{NBSP}H)", "angleDiamond": f"Diamond (side,{NBSP}angle)",
                    "drunkardsPath": f"Drunkard's path (L{NBSP}piece)"}
    run.check("tiles: each space inside a bracket is a no-break space and the one before it is not; a title has plain "
              "spaces only",
              all(raw.get(k) == v for k, v in expected_raw.items())
              and all(t["title"] == t["text"].replace(NBSP, " ") and NBSP not in t["title"] for t in shown),
              raw={k: raw.get(k) for k in expected_raw}, titles=[t["title"] for t in shown])

    room = run.js(TILE_ROOM)
    too_wide = [r for r in room if r["widest"] > r["room"]]
    run.check("tiles (guard): no tile's widest unbreakable run is wider than the tile", len(room) == TILE_COUNT and not too_wide,
              too_wide=too_wide, widest=max(r["widest"] for r in room), room=min(r["room"] for r in room))
    close_dialog(run)


# ------------------------------------------------------------ the angle choice

def angle_diamond(run):
    open_new_shape(run)
    choose_tile(run, "angleDiamond")
    form = run.js(PARAM_FORM)
    side, angle = (form + [{}, {}])[:2]
    run.check("angle: Diamond (side, angle) draws a number box for Side and a choice of 30°, 45° and 60° showing 60°, "
              "with no unit after it",
              side.get("label") == "Side" and side.get("control") == "number" and side.get("unit") == "in"
              and angle.get("label") == "Angle" and angle.get("control") == "select" and angle.get("unit") is None
              and angle.get("options") == ANGLE_OPTIONS and angle.get("shows") == "60°" and len(form) == 2, form=form)
    default_name = run.js(SHAPE_NAME)

    chose = set_angle(run, 45)
    set_side(run, "3")
    dims, suggested = run.js(BASIC_DIMS), run.js(SHAPE_NAME)
    run.check("angle: 45° and Side 3 draw 2.3″ wide × 5.54″ tall and are named 45° diamond, 3″ sides",
              chose and dims == "2.3″ wide × 5.54″ tall" and suggested == "45° diamond, 3″ sides", chose=chose, dims=dims,
              suggested=suggested, default_name=default_name)

    run.click("#shape-save")
    run.wait_until(SHAPE_DIALOG_CLOSED)
    stored = run.js(LAST_SHAPE)
    run.check("angle: Add to library stores the type, the side and the angle as a number",
              stored["type"] == "angleDiamond" and stored["params"] == {"side": 3, "angle": 45} and stored["angleType"] == "number",
              stored=stored)

    run.library_button(run.state()["libraryItems"] - 1, "edit").click()
    run.page.wait_for_selector("#shape-dialog[open]")
    run.wait_until(DIALOG_SETTLED)
    facts, form = run.js(DIALOG_FACTS), run.js(PARAM_FORM)
    side, angle = (form + [{}, {}])[:2]
    run.check("angle: Edit on it opens Basic shape on the diamond with Side 3 and 45° showing",
              facts == {"title": "Edit shape", "tab": "basic", "basicShown": True, "tile": "angleDiamond"}
              and side.get("value") == "3" and angle.get("shows") == "45°" and angle.get("selected") == "45",
              facts=facts, form=form)
    close_dialog(run)


# ------------------------------------------------------------ the names

def suggested_name(run, type_, side=None, degrees=None):
    """The name the dialog suggests once the type, and a side and an angle when given, are chosen."""
    choose_tile(run, type_)
    if side is not None:
        set_side(run, side)
    if degrees is not None:
        set_angle(run, degrees)
    return run.js(SHAPE_NAME)


def names(run):
    open_new_shape(run)
    sides = {t: suggested_name(run, t) for t in ("halfDiamond", "quarterDiamond", "halfHexagon")}
    typed_zero = suggested_name(run, "halfDiamond", side="0")
    run.check("names: Half diamond 2″, Quarter diamond 2″ and Half hexagon 2″, and a side typed as 0 is named by the 2″ drawn",
              sides == {"halfDiamond": "Half diamond 2″", "quarterDiamond": "Quarter diamond 2″", "halfHexagon": "Half hexagon 2″"}
              and typed_zero == "Half diamond 2″", sides=sides, typed_zero=typed_zero)

    default = suggested_name(run, "angleDiamond")
    on_ruler = suggested_name(run, "angleDiamond", side="2.125", degrees=45)
    off_ruler = suggested_name(run, "angleDiamond", side="2.3", degrees=60)
    run.check("names: 60° diamond, 2″ sides; 45° diamond, 2⅛″ sides at Side 2.125 (on the ruler); 60° diamond, 2.3″ sides at Side 2.3",
              (default, on_ruler, off_ruler) == ("60° diamond, 2″ sides", "45° diamond, 2⅛″ sides", "60° diamond, 2.3″ sides"),
              default=default, on_ruler=on_ruler, off_ruler=off_ruler)

    diamond = suggested_name(run, "diamond")
    run.check("names (guard): a new Diamond (W × H) is still named Diamond 3×5", diamond == "Diamond 3×5", diamond=diamond)
    close_dialog(run)


# ------------------------------------------------------------ the strip line

def strip_text(reading):
    """The strip line's words in a reading, or None when the page has no such element."""
    return reading["strip"] and reading["strip"]["text"]


def dialog_reading(run):
    """The strip line, the first size box's top, the size line and the suggested name, as the dialog shows them now."""
    return {"strip": run.js(STRIP_LINE), "top": run.js(FIRST_BOX_TOP), "dims": run.js(BASIC_DIMS), "name": run.js(SHAPE_NAME)}


def strip_line(run):
    open_new_shape(run)
    choose_tile(run, "angleDiamond")
    set_angle(run, 45)
    set_side(run, "3")
    side_3 = dialog_reading(run)
    described_diamond = run.js(DESCRIBED_BY)
    set_side(run, "2")
    side_2 = dialog_reading(run)
    choose_tile(run, "square")
    square = dialog_reading(run)
    described_square = run.js(DESCRIBED_BY)

    run.check("strip line: Diamond (side, angle) at 45° and Side 3 reads 2⅝″ strip · trim to 2.6213″ (¼″ seams); Side 2 reads "
              "the corresponding trim target for 2″ strips",
              strip_text(side_3) == STRIP_SIDE_3 and strip_text(side_2) == STRIP_SIDE_2,
              side_3=strip_text(side_3), side_2=strip_text(side_2))
    run.check("strip line: a Square has none", strip_text(square) == "", square=strip_text(square))
    line = side_3["strip"] or {}
    run.check("strip line: it is a plain div after the size boxes, the last thing in the side panel, and not a live region",
              (line.get("tag"), line.get("className"), line.get("after"), line.get("last"), line.get("inSide"), line.get("live"))
              == ("DIV", "basic-dims basic-strip", "param-form", True, True, False), line=line)
    heights = [r["strip"] and r["strip"]["height"] for r in (square, side_3)]
    run.check("strip line: an empty line is as tall as a line holding the one-line text",
              None not in heights and heights[0] > 0 and abs(heights[0] - heights[1]) < 0.5, heights=heights)
    tops = [square["top"], side_3["top"], side_2["top"]]
    run.check("strip line (guard): the first size box stays put as the line comes and goes (Square, Side 3, Side 2)",
              len(set(tops)) == 1, tops=tops)
    run.check("strip line: each size box and the Angle choice points at it with aria-describedby",
              described_diamond == ["basic-strip", "basic-strip"] and described_square == ["basic-strip"],
              diamond=described_diamond, square=described_square)

    prev_font = run.js(SET_FONT, '"DejaVu Sans", sans-serif')
    try:
        dejavu_empty = run.js(STRIP_LINE)
        choose_tile(run, "angleDiamond")
        set_angle(run, 45)
        set_side(run, "3")
        dejavu_side_3 = run.js(STRIP_LINE)
    finally:
        run.js(SET_FONT, prev_font)
    dejavu_heights = [r and r["height"] for r in (dejavu_empty, dejavu_side_3)]
    run.check("strip line (guard): empty and one-line heights match under DejaVu Sans",
              None not in dejavu_heights and dejavu_heights[0] > 0
              and (dejavu_empty or {}).get("text") == "" and (dejavu_side_3 or {}).get("text") == STRIP_SIDE_3
              and abs(dejavu_heights[0] - dejavu_heights[1]) < 0.5,
              heights=dejavu_heights, text=dejavu_side_3 and dejavu_side_3["text"])

    choose_tile(run, "angleDiamond")
    set_angle(run, 45)
    set_side(run, "2")
    baseline = dialog_reading(run)
    box = run.page.locator("#param-form input").first
    box.fill("")
    emptied = dialog_reading(run)
    box.press_sequentially("0")
    zero = dialog_reading(run)
    box.press_sequentially("e")
    typed_e = dialog_reading(run)
    value = box.input_value()
    readings = [emptied, zero, typed_e]
    words = [(r["dims"], strip_text(r), r["name"]) for r in readings]
    run.check("strip line: the Side box emptied, then 0, then e typed (the box holds '') reads as for Side 2, with no NaN anywhere",
              value == "" and strip_text(baseline) == STRIP_SIDE_2
              and all(w == (baseline["dims"], STRIP_SIDE_2, baseline["name"]) for w in words)
              and not any("NaN" in str(part) for w in words for part in w),
              value=value, baseline=(baseline["dims"], strip_text(baseline), baseline["name"]), words=words)

    set_side(run, "200000")
    run.click("#shape-save")
    refusal, dialog_open = run.js(SHAPE_REFUSAL), run.js(SHAPE_DIALOG_OPEN)
    run.check("strip line (guard): a Side of 200000 is refused as too big and the dialog stays open",
              dialog_open and refusal == {"text": TOO_BIG, "hidden": False}, dialog_open=dialog_open, refusal=refusal)
    close_dialog(run)


# ------------------------------------------------------------ the picker's row

def tile_to_tap(picker):
    """A tile other than the active one that lies whole inside the picker's visible box, the nearest after it in the
    picker's order (else before it): a tap on it needs no scrolling to reach."""
    tiles_ = picker["tiles"]
    active = next(i for i, t in enumerate(tiles_) if t["active"])
    near = sorted((i for i, t in enumerate(tiles_) if i != active and t["inside"]), key=lambda i: (i < active, abs(i - active)))
    return tiles_[near[0]]


def tile_scrolling(run):
    """Edit on a star; a tap; the Basic tab again after the row was scrolled back. A tap is a mouse click at the tile's
    centre, so the browser does no scrolling of its own to reach it."""
    run.open_app(run.new_context())
    run.js(STAR_PROJECT)
    run.wait_until(OPENED, arg=[1, 1])
    run.library_button(0, "edit").click()
    run.page.wait_for_selector("#shape-dialog[open]")
    run.wait_until(DIALOG_SETTLED)
    picker = run.js(PICKER)
    active = [t["type"] for t in picker["tiles"] if t["active"]]
    run.check("picker: Edit on a star opens with the star's tile whole inside the picker's visible box",
              active == ["star"] and picker["activeInside"], active=active, grid=picker["grid"],
              scroll=[picker["scrollLeft"], picker["scrollTop"]], tile=[t for t in picker["tiles"] if t["active"]])

    target = tile_to_tap(picker)
    run.page.mouse.click(target["x"], target["y"])
    run.wait_until(ACTIVE_TILE_IS, arg=target["type"])
    after = run.js(PICKER)
    run.check("picker (guard): a tap on another tile picks it and leaves the picker's scroll as it was",
              [after["scrollLeft"], after["scrollTop"]] == [picker["scrollLeft"], picker["scrollTop"]],
              tapped=target["type"], before=[picker["scrollLeft"], picker["scrollTop"]],
              after=[after["scrollLeft"], after["scrollTop"]])
    close_dialog(run)

    open_new_shape(run)
    choose_tile(run, "star")
    run.js(SCROLL_PICKER_BACK)
    run.page.click('#shape-dialog [data-tab="draw"]')
    run.page.click('#shape-dialog [data-tab="basic"]')
    back = run.js(PICKER)
    run.check("picker: the Basic shape tab shown again brings the star's tile into view",
              back["activeInside"], scroll=[back["scrollLeft"], back["scrollTop"]], grid=back["grid"],
              tile=[t for t in back["tiles"] if t["active"]])
    close_dialog(run)


# ------------------------------------------------------------ Edit on a library shape

def placed(shape_id):
    return {"id": "p0", "shapeId": shape_id, "x": 4, "y": 4, "rotation": 20, "flipX": 1, "flipY": 1, "scale": 1,
            "fabricId": "white", "fill": {}}


def edit_shape(run, index):
    run.library_button(index, "edit").click()
    run.page.wait_for_selector("#shape-dialog[open]")
    run.wait_until(DIALOG_SETTLED)


def tumbling_blocks_edit(run):
    """Tumbling Blocks laid from the picker, then Edit on its diamond: its line at 100%, and none once every piece is 125%."""
    run.open_app(run.new_context())
    from sections.sample import TUMBLING, lay
    lay(run, TUMBLING)
    index = run.js(LIBRARY_INDEX_OF, "60° diamond")
    edit_shape(run, index)
    at_full_size = {"facts": run.js(DIALOG_FACTS), "strip": run.js(STRIP_LINE)}
    close_dialog(run)
    run.check("strip line: Edit on Tumbling Blocks' 60° diamond opens Basic shape and reads 2¼″ strip · trim to 2.2321″ (¼″ seams)",
              index >= 0 and at_full_size["facts"]["title"] == "Edit shape" and at_full_size["facts"]["tab"] == "basic"
              and (at_full_size["strip"] or {}).get("text") == "2¼″ strip · trim to 2.2321″ (¼″ seams)",
              index=index, opened=at_full_size)

    resized = run.js(SCALE_ALL_PIECES)
    edit_shape(run, index)
    after = run.js(STRIP_LINE)
    close_dialog(run)
    run.check("strip line: with every piece resized to 125% the same Edit shows an empty line",
              resized == {"applied": True, "scales": [1.25]} and after is not None and after["text"] == "",
              resized=resized, strip=after)


def half_hexagon_in_guide(run):
    """A half hexagon made in the dialog and placed is in the cutting guide with its two finished sides."""
    run.open_app(run.new_context())
    open_new_shape(run)
    choose_tile(run, "halfHexagon")
    run.click("#shape-save")
    run.wait_until(SHAPE_DIALOG_CLOSED)
    from sections.editing import click_library_shape
    click_library_shape(run, run.state()["libraryItems"] - 1)
    run.wait_until(PIECE_COUNT_IS, arg=1)
    run.close_sheet()
    from sections.sample import guide_facts
    guide = guide_facts(run)
    run.check("strip line (guard): a half hexagon made in the dialog and placed is in the cutting guide as " + HALF_HEXAGON_ROW,
              HALF_HEXAGON_ROW in guide["text"], text=guide["text"][:600])


def drawn_library_after_new_shape(run, pieces):
    """A library of one drawn L (and `pieces`) and a visit to New shape on Diamond (side, angle), cancelled: the last
    visit leaves the Basic tab on that diamond. A context of its own: a visit before this one would be the last visit."""
    run.open_app(run.new_context())
    run.js(LOAD_LIBRARY, {"shapes": [DRAWN_L], "pieces": pieces})
    run.wait_until(OPENED, arg=[len(pieces), 1])
    open_new_shape(run)
    choose_tile(run, "angleDiamond")
    close_dialog(run)


def strip_line_of_drawn_basic_tab(run):
    """Edit on the drawn L, then Basic shape: the strip line the quilter reads, then the dialog closed."""
    edit_shape(run, 0)
    run.page.click('#shape-dialog [data-tab="basic"]')
    strip = run.js(STRIP_LINE)
    close_dialog(run)
    return strip


def drawn_edit_follows_the_seam(run):
    drawn_library_after_new_shape(run, [])
    run.js("() => Q.store.setCuttingSettings({ seamAllowance: 0.5 })")
    strip = strip_line_of_drawn_basic_tab(run)
    run.check("strip line: Edit on a drawn shape then Basic shape reads the line for this visit's ½″ seam, not the last visit's",
              (strip or {}).get("text") == "2¾″ strip · trim to 2.7321″ (½″ seams)", strip=strip)


def drawn_edit_follows_the_pieces(run):
    drawn_library_after_new_shape(run, [{**placed("drawn"), "scale": 1.25}])
    strip = strip_line_of_drawn_basic_tab(run)
    run.check("strip line: Edit on a drawn shape with a piece at 125% then Basic shape shows an empty line, not the last visit's",
              strip is not None and strip["text"] == "", strip=strip)


def exact_custom_edit(run):
    side = 4.00504
    points = [[0, 0], [side, 0], [side, side], [0, side]]
    shape = {**DRAWN_L, "points": points}
    run.js(LOAD_LIBRARY, {"shapes": [shape], "pieces": [{**placed("drawn"), "rotation": 0}]})
    run.wait_until(OPENED, arg=[1, 1])
    edit_shape(run, 0)
    run.page.fill("#shape-name", "New name")
    run.click("#shape-save")
    run.wait_until(SHAPE_DIALOG_CLOSED)
    result = run.js("""() => {
      Q.store.importProjectFile(Q.store.exportProjectFile());
      const { name, points } = Q.store.state.shapes[0];
      const { cutW, trimTo } = Q.production.build(Q.store.state).fabrics[0].rows[0].recipe;
      return { name, points, cutW, trimTo };
    }""")
    run.check("renaming a custom square preserves its exact vertices and cutting policy after reopening",
              result == {"name": "New name", "points": points, "cutW": 4.625, "trimTo": [4.50504]}, result=result)

    edit_shape(run, 0)
    run.click("#draw-undo")  # open the polygon
    run.click("#draw-undo")  # remove the last vertex
    run.click("#draw-close")
    run.click("#shape-save")
    run.wait_until(SHAPE_DIALOG_CLOSED)
    run.check("an actual redraw still replaces the original outline",
              run.js("() => Q.store.state.shapes[0].points.length") == 3)


def drawn_edit_first_opening(run):
    """The first opening after a page load is Edit on a drawn shape: Basic shape then shows the Square at its default."""
    run.open_app(run.new_context())
    run.js(LOAD_LIBRARY, {"shapes": [DRAWN_L], "pieces": []})
    run.wait_until(OPENED, arg=[0, 1])
    edit_shape(run, 0)
    run.page.click('#shape-dialog [data-tab="basic"]')
    form, basic = run.js(PARAM_FORM), run.js(BASIC_TAB)
    close_dialog(run)
    run.check("strip line: Edit on a drawn shape as the first opening, then Basic shape, shows the Square tile with Size 3, its "
              "drawing and its size line",
              basic["active"] == ["square"] and [f["value"] for f in form] == ["3"] and basic["drawing"]
              and basic["dims"] == "3″ wide × 3″ tall", form=form, basic=basic)


def default_diamond_edit(run):
    """The library a first visit starts with, in a context of its own: Edit on its 60° diamond."""
    run.open_app(run.new_context())
    index = run.js(LIBRARY_INDEX_OF, "60° diamond")
    edit_shape(run, index)
    facts, form, strip = run.js(DIALOG_FACTS), run.js(PARAM_FORM), run.js(STRIP_LINE)
    close_dialog(run)
    side, angle = (form + [{}, {}])[:2]
    run.check("default library: Edit on the 60° diamond opens Basic shape with Side 2 and 60°, and the strip line reads "
              "2¼″ strip · trim to 2.2321″ (¼″ seams)",
              index >= 0 and facts["title"] == "Edit shape" and facts["tab"] == "basic" and facts["tile"] == "angleDiamond"
              and len(form) == 2 and side.get("label") == "Side" and side.get("value") == "2" and angle.get("selected") == "60"
              and (strip or {}).get("text") == "2¼″ strip · trim to 2.2321″ (¼″ seams)",
              index=index, facts=facts, form=form, strip=strip)


def run_angled_shapes(run):
    run.open_app()
    tiles(run)
    angle_diamond(run)
    names(run)
    strip_line(run)
    tile_scrolling(run)
    tumbling_blocks_edit(run)
    half_hexagon_in_guide(run)
    drawn_edit_follows_the_seam(run)
    drawn_edit_follows_the_pieces(run)
    drawn_edit_first_opening(run)
    exact_custom_edit(run)
    default_diamond_edit(run)


def run(run):
    run.isolated_groups(run_shapes, run_angled_shapes)
