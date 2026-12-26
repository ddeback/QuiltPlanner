"""Keyboard selection, announced control states and touch targets between layout breakpoints."""

from pathlib import Path

from guide import close_guide, open_guide
from page_state import CANVAS, CANVAS_FOCUSED
from sections.grids import COPY_IDS, lay_grid

NAME = "access"
SAMPLES = Path(__file__).resolve().parents[3] / "samples"
SELECTION = "() => [...Q.editor.selection]"


def patch_selection(run):
    page = run.open_app()
    page.set_input_files("#open-input", SAMPLES / "patchwork-squares.quilt")
    run.expect(page.locator(".piece")).to_have_count(80)
    canvas = page.get_by_role("group", name="Quilt canvas")
    picker = page.get_by_role("dialog", name="Select patches and blocks")
    press = page.keyboard.press
    canvas.press("Enter")
    patches = picker.get_by_role("checkbox")
    run.expect(patches).to_have_count(80)
    first = picker.get_by_role("checkbox", name="Patch 1 · Square 4.5″ · Cream · 2.25″ across, 2.25″ down")
    run.expect(first).to_be_focused()
    press("Space")
    press("Enter")
    run.check("access: select one patch from 80 by keyboard and return to the canvas",
              run.js(SELECTION) == ["piece-0001"] and run.js(CANVAS_FOCUSED))
    press("Enter")
    press("ArrowDown")
    press("ArrowDown")
    run.expect(patches.nth(2)).to_be_focused()
    press("Space")
    press("Enter")
    run.check("access: add a nonadjacent patch to the current selection",
              run.js(SELECTION) == ["piece-0001", "piece-0003"])
    press("Enter")
    press("End")
    press("Space")
    press("Escape")
    run.check("access: cancel leaves the selection and design untouched",
              run.js(SELECTION) == ["piece-0001", "piece-0003"] and run.js(CANVAS_FOCUSED)
              and not run.js("() => Q.store.canUndo()"))
    press("Control+a")
    before = run.js("() => Q.store.snapshot()")
    page.focus("#btn-grid" if run.phone_layout else "#btn-help")
    for key in ["r", "h", "v", "l", "b", "ArrowRight", "Delete", "Backspace"]:
        press(key)
    run.check("access: canvas character shortcuts and nudges stay off other controls",
              len(run.js(SELECTION)) == 80 and run.js("() => Q.store.snapshot()") == before
              and not run.js("() => Q.editor.valueView() || Q.store.state.locked || Q.store.canUndo()"))
    open_guide(run)
    for fabric in ("A Cream", "B Navy"):
        name = fabric + ". 40 squares, cut 5″ (finish 4½″)"
        run.expect(page.get_by_role("checkbox", name=name, exact=True)).to_have_count(1)
    run.check("access: two matching cuts have unique names with fabric and letter",
              page.locator("#cutting-page input.cg-tick").count() == 2)
    close_guide(run)


def block_selection(run):
    page = run.open_app()
    lay_grid(run, {"across": 2, "down": 1, "name": "Nine Patch"})
    block = run.js(COPY_IDS, 0)
    press = page.keyboard.press
    page.press(CANVAS, "Enter")
    group = page.get_by_role("checkbox", name="Block 1 · Nine Patch", exact=True)
    run.expect(group).to_be_focused()
    press("Space")
    run.expect(page.locator("#piece-count")).to_have_text("9 selected")
    run.expect(page.locator("#piece-count")).to_be_visible()
    press("Enter")
    run.check("access: a placed block selects all nine patches in that copy only",
              len(block) == 9 and set(run.js(SELECTION)) == set(block))
    press("Enter")
    press("Space")
    press("ArrowDown")
    press("Space")
    run.expect(group).to_be_checked(indeterminate=True)
    press("Enter")
    run.check("access: a single patch of a linked block can be selected",
              run.js(SELECTION) == block[:1] and run.js(CANVAS_FOCUSED))


def control_states(run):
    page = run.open_app()
    for button in ("Show grid", "Snap to grid & pieces (hold Alt to ignore)"):
        for state in [True, False]:
            target = page.get_by_role("button", name=button, pressed=state)
            target.focus()
            target.press("Space")
            run.expect(page.get_by_role("button", name=button, pressed=not state)).to_be_focused()
    run.check("access: grid and snapping report both pressed states after Space",
              run.js("() => Q.store.state.quilt.showGrid && Q.store.state.quilt.snapPieces"))
    run.reach("#q-seams")
    for field, key, following in [("q-seams", "Tab", "q-grid"), ("q-snap-grid", "Tab", "q-snap-pieces"),
                                  ("q-snap-pieces", "Shift+Tab", "q-snap-grid")]:
        box = page.locator("#" + field)
        checked = box.is_checked()
        box.press("Space")
        run.expect(box).to_be_focused()
        page.keyboard.press(key)
        run.check(f"access: {field} changes in place and keeps the tab sequence",
                  box.is_checked() != checked and page.locator("#" + following).evaluate("el => el === document.activeElement"))
    run.expect(page.get_by_role("button", name="Snap to grid & pieces (hold Alt to ignore)", pressed=False)).to_have_count(1)
    run.close_sheet()
    page.press("#btn-export", "Enter")
    group = page.get_by_role("radiogroup", name="File format")
    group.get_by_role("radio", name="PNG").focus()
    for fmt, key in [("PNG", ""), ("JPEG", "ArrowRight"), ("PDF", "ArrowRight"), ("PNG", "ArrowRight")]:
        if key:
            page.keyboard.press(key)
        run.expect(group.get_by_role("radio", name=fmt, checked=True)).to_be_focused()
        run.expect(group.get_by_role("radio", checked=True)).to_have_count(1)
        run.expect(page.locator("#export-page-field")).to_be_visible(visible=fmt == "PDF")
    run.check("access: export is one keyboard radio group with PDF settings only for PDF", group.is_visible())


def toolbar_targets(run):
    page = run.open_app(run.new_context(has_touch=True, is_mobile=True))
    for width in (761, 768, 812, 838):
        page.set_viewport_size({"width": width, "height": 1024 if width == 768 else 375})
        targets = run.js("""() => {
          const stage = document.querySelector('.stage-wrap').getBoundingClientRect();
          return [...document.querySelectorAll('.float-bar .icon-btn')].map(el => {
            const r = el.getBoundingClientRect();
            return { id: el.id, fits: r.width >= 32 && r.height >= 32 && r.left >= stage.left && r.right <= stage.right
              && r.top >= stage.top && r.bottom <= stage.bottom,
              hit: el.contains(document.elementFromPoint(r.left + r.width/2, r.top + r.height/2)) };
          });
        }""")
        before = run.js("() => Q.editor.view.scale")
        page.tap("#btn-zoom-out")
        page.tap("#btn-lock")
        run.check(f"access: tablet toolbar fits and centre taps activate both ends at {width}px",
                  len(targets) == 7 and all(t["fits"] and t["hit"] for t in targets)
                  and run.js("() => Q.editor.view.scale") < before
                  and run.js("() => Q.store.state.locked"), targets=targets)
        page.tap("#btn-lock")


def run(run):
    run.isolated_groups(patch_selection, block_selection, control_states)
    if not run.phone_layout:
        toolbar_targets(run)
