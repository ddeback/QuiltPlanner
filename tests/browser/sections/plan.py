"""Exercise the preview and commit boundary with the saved 48-inch sampler."""
from pathlib import Path
from sections.block_library import FILE, LAYOUT, open_library

NAME = "plan"
SAMPLER = (Path(__file__).resolve().parents[3] / "examples/Mixed-sampler-48.quilt").read_text(encoding="utf-8")


def run(run):
    page = run.open_app()
    run.js("s => Q.store.importProjectFile(s)", SAMPLER)
    page.locator("#q-arrange").wait_for(state="attached")
    original = run.js(FILE)
    run.check("plan: a missing shape in a legacy project leaves the other patches visible",
              run.js("""() => {
                  const s = Q.store.state;
                  const entry = {width: 48, height: 48, state: {...s, pieces: [...s.pieces, {shapeId: null}]}};
                  return String(Q.blockPicker.picture(entry, 'incomplete')).split('<path ').length === 180;
              }"""))
    open_library(run)
    run.click("#bl-draft")
    page.select_option("#draft-source", label="Ohio Star · 12″")
    page.select_option("#draft-action", "replace")
    run.click("#draft-apply")
    run.check("plan: an untouched Ohio Star keeps the original definition and placement IDs",
              "Paint a different arrangement" in page.inner_text("#draft-status") and run.js(FILE) == original)
    page.select_option("#draft-first", label="Mustard")
    run.click("#draft-board [data-cell='0']")
    run.click("#draft-apply")
    run.check("plan: one fabric edit affects both linked stars without replacing their patch IDs",
              run.js(LAYOUT) == [179, 7, 9, True] and run.js("""raw => {
                const s = Q.store.state, before = JSON.parse(raw);
                const id = before.blocks.find(b => b.name === 'Ohio Star').id;
                const fabric = s.fabrics.find(f => f.name === 'Mustard').id;
                return s.pieces.filter(p => p.block?.id === id && p.fabricId === fabric).length === 2 &&
                  JSON.stringify(s.order) === JSON.stringify(before.order);
              }""", original))
    run.click("#btn-undo")
    run.check("plan: one undo restores the exact linked sampler", run.js(FILE) == original)
    run.click("#q-arrange")
    first = page.locator("#plan-view [data-cell='0']")
    first.press("Enter")
    first.press("ArrowRight")
    page.keyboard.press("Enter")
    run.check("plan: arrow keys and Enter exchange two cells in preview only",
              "Sawtooth Star" in first.get_attribute("aria-label") and run.js(FILE) == original)
    run.click("#plan-apply")
    run.check("plan: apply reveals the quilt and returns focus to the tool or canvas",
              run.js("() => !document.body.dataset.sheet && document.activeElement.matches('.quilt-canvas, #q-arrange')"))
    run.close_sheet()
    run.check("plan: apply preserves the sampler and all nine links",
              run.js(LAYOUT) == [179, 7, 9, True] and run.js(FILE) != original)
    run.click("#btn-undo")
    run.check("plan: undo restores the entire file", run.js(FILE) == original)
    open_library(run)
    run.click("[data-block=ohio-star]")
    run.click("#bl-arrange")
    first.click()
    run.check("plan: replacing from the library previews the chosen design", "Ohio Star" in first.get_attribute("aria-label"))
    page.select_option("#arr-mode", "pair")
    page.select_option("#arr-second", label="Log Cabin")
    run.click("#plan-apply")
    run.check("plan: applying an alternating pair makes two linked designs",
              run.js(LAYOUT)[1:] == [2, 9, True] and run.state()["quilt"] == [48, 48])
    run.click("#btn-undo")
    open_library(run)
    run.click("#bl-draft")
    page.fill("#draft-name", "Four corners")
    page.select_option("#draft-first", label="Navy")
    run.click("#draft-fill")
    page.select_option("#draft-second", label="Cream")
    page.select_option("#draft-type", "hst")
    page.select_option("#draft-sym", "four")
    run.click("#draft-board [data-cell='0']")
    run.check("plan: four-way paint makes four triangle squares and five plain squares",
              "13 pieces" in page.inner_text("#draft-status"))
    run.click("#draft-apply")
    page.locator("#block-library[data-source=saved] [data-index='0']").wait_for()
    run.check("plan: a new design goes into My blocks without changing the quilt", run.js(FILE) == original)
    run.click("#bl-cards [data-index='0']")
    run.click("#bl-arrange")
    first.click()
    run.click("#plan-apply")
    run.close_sheet()
    open_library(run)
    run.click("#bl-draft")
    page.select_option("#draft-source", label="Four corners · 12″")
    page.select_option("#draft-type", "qst")
    page.select_option("#draft-first", label="Navy")
    page.select_option("#draft-second", label="Cream")
    run.click("#draft-board [data-cell='4']")
    page.select_option("#draft-action", "replace")
    before = run.state()["pieces"]
    run.click("#draft-apply")
    run.check("plan: replacing a plain centre with an hourglass adds three patches",
              run.state()["pieces"] == before + 3)
    run.click("#btn-undo")
    run.click("#btn-undo")

    run.click("#q-target")
    fit = page.locator("#target-fit")
    run.check("plan: keep all nine blocks and find both ways to make a 48-inch top",
              page.is_checked("#target-keep") and "2″ sash · 4″ border" in fit.inner_text()
              and "no sash · 6″ border" in fit.inner_text())
    page.fill("#target-height", "52")
    fit.select_option(label="3 × 3 · no sash · 6″ sides, 8″ ends")
    run.check("plan: changing width and length previews the material differences only",
              page.locator(".plan-amounts tbody tr").count() > 1 and run.js(FILE) == original)
    page.fill("#target-height", "3")
    run.check("plan: an impossible fit disables Apply", page.is_disabled("#plan-apply"))
    page.fill("#target-height", "52")
    fit.select_option(label="3 × 3 · 2″ sash · 4″ sides, 6″ ends")
    run.click("#plan-apply")
    run.close_sheet()
    run.check("plan: different end and side widths keep the same links",
              run.state()["quilt"] == [48, 52] and run.js(LAYOUT) == [179, 7, 9, True])
    run.click("#btn-undo")
    run.check("plan: undo sizing restores the original file", run.js(FILE) == original)

    run.click("#q-feature")
    run.check("plan: identify displaced blocks before a 26-inch pinwheel replaces them",
              "26″ × 26″" in page.inner_text("#plan-status") and "Card Trick" in page.inner_text("#feature-details")
              and run.js(FILE) == original)
    page.select_option("#feature-row", label="3")
    run.check("plan: a feature cannot overhang the grid", page.is_disabled("#plan-apply"))
    page.select_option("#feature-row", label="1")
    run.click("#plan-apply")
    run.close_sheet()
    run.check("plan: feature and five other blocks remain linked", run.js(LAYOUT)[2:] == [6, True])
    run.check("plan: assembly has a map and lettered sections",
              run.js("""() => {
                  const s = Q.store.state, html = Q.assemblyPlan.html(s, Q.cuttingPage.build(s));
                  return html.includes('as-section-map') && html.includes('26½″') && html.includes('48½″');
              }"""))
    run.click("#btn-undo")
    run.check("plan: undo a feature including its sashing", run.js(FILE) == original)

    run.click("#q-pieced")
    page.select_option("#pieced-main", label="Navy")
    page.select_option("#pieced-accent", label="Cream")
    page.select_option("#pieced-corner", label="Mustard")
    run.check("plan: 40 sawteeth and four corner squares replace all four strips in preview",
              "84 border pieces" in page.inner_text("#plan-status")
              and "10 repeats" in page.inner_text("#pieced-counts") and run.js(FILE) == original)
    page.fill("#pieced-width", "3")
    run.check("plan: explain the one-inch shortfall and prevent partial units",
              page.is_disabled("#plan-apply") and "1″ left over" in page.inner_text("#plan-status"))
    page.fill("#pieced-width", "4")
    for style in ["geese", "checkerboard", "keys", "diamond", "sawtooth"]:
        page.select_option("#pieced-style", style)
        run.check(f"plan: {style} fits this centre", page.is_enabled("#plan-apply")
                  and "48″ × 48″" in page.inner_text("#plan-status"))
    page.select_option("#pieced-direction", "counterclockwise")
    run.click("#plan-apply")
    run.close_sheet()
    run.check("plan: the guide includes one pieced border and all nine linked blocks",
              run.js(LAYOUT) == [259, 7, 9, True] and run.js("""() => {
                  const s = Q.store.state, html = Q.assemblyPlan.html(s, Q.cuttingPage.build(s));
                  return html.includes('as-pieced-border') && html.includes('48½″') &&
                    s.layout.borders[0].pattern.direction === 'counterclockwise';
              }"""))
    run.click("#btn-undo")
    run.check("plan: one undo returns to the plain border", run.js(FILE) == original)
