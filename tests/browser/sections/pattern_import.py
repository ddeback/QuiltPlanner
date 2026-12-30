"""Pattern import should commit the visible grid and colours in the final frame."""

import base64
from datetime import datetime, timedelta, timezone

from common import pixels
from page_state import SNAPSHOT
from sections.files_and_storage import FRAME_WIDTH, RELEASE_CAPTURE, handle_point
from sections.shapes import IMPORT_LINE, IMPORT_READY

NAME = "pattern_import"

PREVIEW = """() => [...document.querySelectorAll('#import-preview path')].map(p => p.getAttribute('fill'))"""
ASSIGNMENTS = "() => Q.store.state.pieces.map(p => Q.store.fabricById(p.fabricId).color)"


def open_pattern(run, colours):
    page = run.open_app()
    run.click("#btn-import")
    png = run.js("""colours => {
      const c = document.createElement('canvas');
      c.width = 128 * colours.length;
      c.height = 128;
      const ctx = c.getContext('2d');
      colours.forEach((colour, i) => {
        ctx.fillStyle = colour;
        ctx.fillRect(128 * i, 0, 128, 128);
      });
      return c.toDataURL().split(',')[1];
    }""", colours)
    page.set_input_files("#import-input", {"name": "pattern.png", "mimeType": "image/png",
                                           "buffer": base64.b64decode(png)})
    page.wait_for_function(IMPORT_READY)
    page.uncheck("#import-split")
    page.uncheck("#import-tri")
    return page


def grid_inputs(run, mode):
    page = open_pattern(run, ["#000000"])
    before = run.js(SNAPSHOT)
    page.check(f"input[name=import-mode][value={mode}]")
    initial = {"cols": "4", "rows": "3", "cell": "2"}
    for field, value in initial.items():
        page.fill("#import-" + field, value)
    page.wait_for_function("() => document.querySelector('#import-summary').textContent.includes('8″ × 6″')")
    for field in initial:
        values = ["", "0", "0.125"] if field == "cell" else ["", "0", "1.5", "121"]
        for value in values:
            page.fill("#import-" + field, value)
            # Even a click dispatched past the disabled control must revalidate.
            page.dispatch_event("#import-go", "click")
            line = run.js(IMPORT_LINE)
            run.check(f"import {mode}: {field} set to {value or 'blank'} invalidates the preview and leaves the quilt intact",
                      line["disabled"] and line["open"] and line["summary"].startswith("Enter ")
                      and not run.js(PREVIEW) and run.js(SNAPSHOT) == before, line=line)
            page.fill("#import-" + field, initial[field])
            page.wait_for_function(IMPORT_READY)

    # Both endpoints must be usable. Change the last box and submit in
    # the same event loop turn, before the scheduled preview can run.
    for cols, rows in [(1, 120), (120, 1)]:
        page.fill("#import-cols", str(cols))
        page.fill("#import-rows", str(rows))
        expected = f"{2 * cols}″ × {2 * rows}″"
        page.wait_for_function("s => document.querySelector('#import-summary').textContent.includes(s)", arg=expected)
        run.check(f"import {mode}: {cols} × {rows} grid is accepted", len(run.js(PREVIEW)) == 120)
    page.fill("#import-cols", "4")
    page.fill("#import-rows", "4")
    page.wait_for_function("() => document.querySelectorAll('#import-preview path').length === 16")
    run.js("""() => {
      const cell = document.querySelector('#import-cell');
      cell.value = '0.25';
      cell.dispatchEvent(new Event('input'));
      document.querySelector('#import-go').click();
    }""")
    state = run.state()
    run.check(f"import {mode}: a last-keystroke ¼″ cell commits sixteen ¼″ squares",
              not run.js(IMPORT_LINE)["open"] and state["pieces"] == 16
              and state["quilt"] == ([1, 1] if mode == "replace" else [36, 36])
              and run.js("() => Q.store.state.pieces.every(p => Q.store.shapeById(p.shapeId).params.size === 0.25)"),
              state=state)


def cancelled_crop(run, when):
    page = open_pattern(run, ["red", "blue"])
    page.fill("#import-cols", "1")
    page.fill("#import-rows", "1")
    page.wait_for_function("() => document.querySelectorAll('#import-preview path').length === 1")
    start = handle_point(run)
    width = page.locator(".import-frame").bounding_box()["width"]
    page.mouse.move(*start)
    now = datetime(2026, 1, 1, tzinfo=timezone.utc)
    page.clock.install(time=now)
    page.clock.pause_at(now + timedelta(hours=1))
    run.js("""() => {
      const slider = document.querySelector('#import-detail');
      slider.value = 40;
      slider.dispatchEvent(new Event('input'));
    }""")
    if when == "before":
        page.clock.run_for(100)
    page.mouse.down()
    page.mouse.move(start[0] - width * 0.52, start[1])
    moved = run.js(FRAME_WIDTH)
    if when == "during":
        page.clock.run_for(100)
    page.dispatch_event("#import-go", "click")
    held = run.js(IMPORT_LINE)
    run.js(RELEASE_CAPTURE)
    page.mouse.move(start[0] - 25, start[1])
    page.mouse.up()
    page.clock.run_for(100)
    page.clock.resume()
    restored, preview = run.js(FRAME_WIDTH), run.js(PREVIEW)
    page.click("#import-go")
    committed = run.js(ASSIGNMENTS)
    run.check(f"import: preview due {when} a cancelled drag retains both halves of the source",
              moved < 128 and held["disabled"] and held["open"] and restored == 256
              and preview == committed == ["#800080"], moved=moved, held=held, restored=restored,
              preview=preview, committed=committed)


def transparent_pattern(run):
    # Black at alpha 128 over white leaves 255 - 128 = 127 on each channel.
    page = open_pattern(run, ["black", "#00000080", "transparent"])
    detected = run.js(IMPORT_LINE)["cols"]
    page.fill("#import-cols", "3")
    page.fill("#import-rows", "1")
    page.wait_for_function("() => document.querySelectorAll('#import-preview path').length === 3")
    width, height, at = pixels(page.locator(".import-frame").screenshot())
    visible = [at(width * fraction / 6, height / 2) for fraction in [1, 3, 5]]
    preview = run.js(PREVIEW)
    page.click("#import-go")
    committed = run.js(ASSIGNMENTS)
    rows = run.js("""() => Q.production.build(Q.store.state).fabrics.map(f =>
        [Q.store.fabricById(f.fabricId).color, f.rows.map(r => r.pieceIds.length)]).sort()""")
    expected = ["#000000", "#7f7f7f", "#ffffff"]
    run.check("import: grid detection and displayed source distinguish three black opacities on white",
              detected == 3 and visible == [(0, 0, 0), (127, 127, 127), (255, 255, 255)],
              detected=detected, visible=visible)
    run.check("import: transparent and partially transparent cells retain their colours and individual cutting rows",
              preview == committed == expected and rows == [[colour, [1]] for colour in expected],
              preview=preview, committed=committed, rows=rows)


def run(run):
    run.isolated_groups(transparent_pattern, lambda r: grid_inputs(r, "replace"), lambda r: grid_inputs(r, "add"),
                        lambda r: cancelled_crop(r, "before"), lambda r: cancelled_crop(r, "during"),
                        lambda r: cancelled_crop(r, "after"))
