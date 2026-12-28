"""Use the library on desktop or phone, importing the same sampler the picker downloads."""
import json

from common import BOOTED

NAME = "block_library"
FILE = "() => Q.store.exportProjectFile()"
LAYOUT = """() => {
  const s = Q.store.state, placed = Q.blocks.placedBlocks(s);
  return [s.pieces.length, s.blocks.length, placed.size, [...placed.values()].every(b => Q.blocks.isIntact(b.definition, b.pieces))];
}"""


def open_library(run):
    run.click("#mobile-blocks" if run.phone_layout else "#btn-blocks")
    run.page.locator("#block-library[open] [data-block=mixed-sampler]").wait_for()


def place(run, left):
    run.click("#bl-place")
    page = run.page
    page.locator("#paste-dialog[open]").wait_for()
    corner = [page.input_value("#paste-left"), page.input_value("#paste-top")]
    warning = page.inner_text("#paste-warning")
    run.check(f"block library: the next free space starts {left} inches from the left",
              corner == [str(left), "0"] and not warning, corner=corner, warning=warning)
    run.click("#paste-apply")


def paste_validation(run):
    page = run.page
    run.js("""() => {
      const entry = Q.blockLibrary.samples(Q.sampleQuiltFiles).find(b => b.slug === 'nine-patch');
      const s = Q.blockLibrary.stateOf(entry);
      const border = Q.piecedBorders.change(s, {style: 'sawtooth', width: 2, fabricId: s.fabrics[0].id,
        accentId: s.fabrics[1].id, cornerId: s.fabrics[0].id}, Q.store.uid);
      Q.store.importProjectFile(Q.store.exportProjectFile(Q.editCore.preview(s, border)));
    }""")
    before = run.js(FILE)
    open_library(run)
    run.click("[data-block=nine-patch]")
    run.click("#bl-place")
    run.click("[data-place=right]")
    run.check("block library: Paste refuses to break the sawtooth border before submission",
              page.input_value("#paste-left") == "12" and page.input_value("#paste-top") == "0"
              and page.is_disabled("#paste-apply") and not page.locator("#paste-picture path").count()
              and "pieced border would no longer fit" in page.inner_text("#paste-warning")
              and run.js(FILE) == before and run.state()["pieces"] == 61 and not run.js("() => Q.store.canUndo()"))
    run.click("[data-place=start]")
    run.check("block library: moving the paste inside the border restores the preview",
              page.is_enabled("#paste-apply") and page.locator("#paste-picture path").count() == 70
              and "overlaps" in page.inner_text("#paste-warning") and run.js(FILE) == before)
    run.click("#paste-apply")
    run.check("block library: the prepared overlay matches Apply and one Undo restores the border",
              run.state()["pieces"] == 70 and run.js("() => Q.store.undo().applied") and run.js(FILE) == before)


def preview_patches(run, name, width, height, shape, positions):
    pieces = [{"id": f"p{i}", "shapeId": "unit", "fabricId": "blue", "rotation": turn,
               "x": x, "y": y, "scale": 1, "flipX": 1, "flipY": 1, "fill": {}}
              for i, (x, y, turn) in enumerate(positions)]
    project = {"app": "quilt-designer", "version": 3, "name": name, "quilt": {}, "locked": False,
               "shapes": [{"id": "unit", "name": shape["type"], **shape}],
               "fabrics": [{"id": "blue", "name": "Blue", "kind": "color", "color": "#0000ff"}], "blocks": [],
               "layout": {"centre": {"width": width, "height": height, "pieces": pieces, "grids": []}, "borders": []},
               "order": [p["id"] for p in pieces]}
    run.page.set_input_files("#bl-file", {"name": name + ".quilt", "mimeType": "application/json",
                                          "buffer": json.dumps(project).encode()})
    run.click("#block-library[data-source=import] .bl-card")
    run.click(".bl-cuts summary")
    return run.page.inner_text("#bl-info")


def rounded_block(run):
    """Two 2 1/16-inch squares per side finish at 4 1/4 inches after rounding the cuts."""
    side = 2.0625
    detail = preview_patches(run, "Tiles", 2 * side, 2 * side, {"type": "square", "params": {"size": side}},
                             [((i % 2 + 0.5) * side, (i // 2 + 0.5) * side, 0) for i in range(4)])
    run.check("block library: the drawn block and its finished size from rounded cuts are distinguished",
              all(part in detail for part in ["4⅛″ × 4⅛″ design", "4¼″ × 4¼″", "5″ unfinished", "cut 2⅞″"]), detail=detail)
    run.page.keyboard.press("Escape")


def unmeasured_block(run):
    """The two template triangles fill the box, but their sewn size is unknown."""
    open_library(run)
    detail = preview_patches(run, "Diagonal", 4, 3, {"type": "rightTriangle", "params": {"w": 4, "h": 3}},
                             [(2, 1.5, turn) for turn in (0, 180)])
    run.check("block library: unmeasured triangles show design size and the guide warning",
              "4″ × 3″ design" in detail and "cannot verify every sewn edge" in detail, detail=detail)
    run.page.keyboard.press("Escape")


def saved_read_errors(run):
    # Deliver the rejection after switching tabs, then while My blocks is still the latest choice.
    result = run.js("""async () => {
      const list = Q.savedBlocks.list, status = document.querySelector('#bl-status');
      const rejectRead = async switchTabs => {
        let fail;
        Q.savedBlocks.list = () => new Promise((_, reject) => { fail = reject; });
        document.querySelector('#bl-saved').click();
        if (switchTabs) document.querySelector('#bl-samples').click();
        fail(new Error('Storage unavailable'));
        await new Promise(requestAnimationFrame);
        return status.textContent;
      };
      try { return [await rejectRead(true), await rejectRead(false)]; }
      finally {
        Q.savedBlocks.list = list;
        document.querySelector('#bl-samples').click();
      }
    }""")
    run.check("block library: only a current My blocks read can report its error",
              result == ["", "Storage unavailable"], messages=result)


def run(run):
    page = run.open_app()
    run.js("() => Q.store.setCuttingSettings({ seamAllowance: 0.375, fabricWidth: 42 })")
    blank = run.js(FILE)
    open_library(run)
    saved_read_errors(run)
    run.click("[data-block=mixed-sampler]")
    run.check("block library: the sampler shows four fabrics and three assembly rows",
              page.locator("#bl-info .usage li").count() == 4 and page.locator("#bl-info ol li").count() == 3)
    run.click("#bl-info .bl-note details summary")
    run.click(".bl-cuts summary")
    assembly = page.inner_text("#bl-info .bl-note details")
    run.check("block library: the sampler preview uses the open quilt's seams for cuts and assembly",
              all(part in assembly for part in ["12¾″ unfinished", "⅜″ seams", "36¾″ unfinished top"])
              and "cut 4¾″ (finish 4″)" in page.inner_text(".bl-cuts")
              and "⅜″ seam · 42″ fabric width" in page.inner_text("#bl-info"), assembly=assembly)
    with page.expect_download() as download:
        run.click("#bl-download")
    sampler = download.value.path().read_bytes()
    project = json.loads(sampler)
    settings = project["quilt"]
    run.check("block library: the downloaded sampler retains the stated default settings",
              project["version"] == 3 and settings["seamAllowance"] == 0.25 and settings["fabricWidth"] == 40
              and "Sampler downloads start with ¼″ seams and 40″ fabric width" in page.inner_text("#bl-info"))
    run.click("#bl-place")
    page.keyboard.press("Escape")
    run.check("block library: cancelling the sampler preview returns to the design with the quilt unchanged",
              page.locator("#bl-place").is_visible() and run.js(FILE) == blank)
    place(run, 0)
    run.check("block library: placing the sampler lays nine intact blocks from seven designs",
              run.js(LAYOUT) == [159, 7, 9, True])
    run.click("#btn-undo")
    run.check("block library: one undo restores the original file", run.js(FILE) == blank)

    open_library(run)
    run.click("[data-block=tumbling-hst]")
    run.click(".bl-cuts summary")
    with page.expect_download() as download:
        run.click("#bl-example")
    project = json.loads(download.value.path().read_bytes())
    run.check("block library: HST cuts use the open quilt's seam and the full example uses the stated defaults",
              project["version"] == 3 and "3⅜″" in page.inner_text(".bl-cuts") and len(project["order"]) == 540
              and "Downloads start with ¼″ seams and 40″ fabric width" in page.inner_text("#bl-info")
              and project["quilt"]["seamAllowance"] == 0.25 and project["quilt"]["fabricWidth"] == 40
              and project["layout"]["centre"]["width"] == project["layout"]["centre"]["height"] == 36 and run.js(FILE) == blank)
    if run.phone_layout:
        run.click("#bl-back")
    rounded_block(run)
    unmeasured_block(run)
    run.js("() => Q.store.setCuttingSettings({ seamAllowance: 0.25, fabricWidth: 40 })")
    blank = run.js(FILE)
    open_library(run)
    run.click("[data-block=churn-dash]")
    run.click("#bl-place")
    run.click("#paste-apply")
    first = run.js(FILE)
    run.check("block library: the selected Churn Dash is a complete block", run.js(LAYOUT) == [17, 1, 1, True])
    run.click("#s-save-block")
    name = "My <Churn> & Dash"
    page.fill("#bl-title", name)
    run.click("#bl-save")
    page.locator("#block-library[data-source=saved] .bl-card").wait_for()
    run.check("block library: saving a named copy leaves the placed block alone",
              page.inner_text(".bl-card strong") == name and run.js(FILE) == first)
    page.keyboard.press("Escape")
    run.close_sheet()
    run.js("() => Q.store.saveNow()")
    page.reload()
    run.wait_until(BOOTED)
    open_library(run)
    run.click("#bl-saved")
    page.locator("#block-library[data-source=saved] .bl-card").filter(has_text=name).click()
    place(run, 12)
    run.check("block library: the saved copy can be reused after reload", run.js(LAYOUT) == [34, 2, 2, True])

    before = run.js(FILE)
    open_library(run)
    page.set_input_files("#bl-file", {"name": "broken.quilt", "mimeType": "application/json", "buffer": b'{"x":'})
    page.locator("#bl-status.error").wait_for()
    run.check("block library: a broken file leaves the open quilt intact", run.js(FILE) == before)
    with page.expect_file_chooser() as retired:
        run.click("#bl-import")
    page.keyboard.press("Escape")
    open_library(run)
    page.evaluate("() => { window.blockReads = 0; const text = File.prototype.text; "
                  "File.prototype.text = function () { blockReads++; return text.call(this); }; }")
    retired.value.set_files({"name": "old.quilt", "mimeType": "application/json", "buffer": sampler})
    run.check("block library: a chooser from a closed session cannot replace a new selection",
              run.js("() => blockReads") == 0 and page.get_attribute("#block-library", "data-source") == "samples")
    with page.expect_file_chooser() as chooser:
        run.click("#bl-import")
    chooser.value.set_files({"name": "sampler.quilt", "mimeType": "application/json", "buffer": sampler})
    cards = page.locator("#block-library[data-source=import] .bl-card")
    cards.first.wait_for()
    run.check("block library: importing the downloaded sampler offers seven designs without opening the file",
              cards.count() == 7 and run.js(FILE) == before)
    cards.filter(has_text="Ohio Star").click()
    place(run, 24)
    run.check("block library: only the chosen Ohio Star is added", run.js(LAYOUT) == [55, 3, 3, True])
    run.click("#btn-undo")
    run.check("block library: one undo removes just the imported block", run.js(FILE) == before)
    paste_validation(run)
