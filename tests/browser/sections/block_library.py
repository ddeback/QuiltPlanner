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


def run(run):
    page = run.open_app()
    blank = run.js(FILE)
    open_library(run)
    run.click("[data-block=mixed-sampler]")
    run.check("block library: the sampler shows four fabrics and three assembly rows",
              page.locator("#bl-info .usage li").count() == 4 and page.locator("#bl-info ol li").count() == 3)
    with page.expect_download() as download:
        run.click("#bl-download")
    sampler = download.value.path().read_bytes()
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
    for cube, count, cut in [("tumbling-squares", 1296, "1½″"), ("tumbling-hst", 540, "2⅞″")]:
        run.click(f"[data-block={cube}]")
        run.click(".bl-cuts summary")
        with page.expect_download() as download:
            run.click("#bl-example")
        project = json.loads(download.value.path().read_bytes())
        run.check(f"block library: {cube} shows the cut size and downloads a full quilt",
                  cut in page.inner_text(".bl-cuts") and len(project["order"]) == count
                  and project["layout"]["centre"]["width"] == project["layout"]["centre"]["height"] == 36 and run.js(FILE) == blank)
        if run.phone_layout:
            run.click("#bl-back")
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
