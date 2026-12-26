"""Join the sampler and compare the quilt in the editor with each sampler download."""

from common import BOOTED
from guide import close_guide
from sections.block_library import FILE, LAYOUT, open_library, place

NAME = "mixed_grid"

# Pasting assigns fresh ids. Compare each patch by its actual outline, design and fabric instead.
DRAWING = """file => {
  let state = Q.store.state;
  if (file) {
    const { opened } = Q.store.readProjectFile(JSON.parse(file));
    state = { ...opened.tree, ...Q.layout.view(opened.tree, opened.shapes), fabrics: opened.fabrics };
  }
  const names = new Map(state.blocks.map(b => [b.id, b.name])), fabrics = new Map(state.fabrics.map(f => [f.id, f.name]));
  return Q.quiltChecks.readable(state).map(({ piece: p, points }) =>
    JSON.stringify([names.get(p.block?.id) || p.origin.kind, fabrics.get(p.fabricId), points])).sort();
}"""
GRIDS = "() => Q.store.state.layout.centre.grids.length"


def run(run):
    page = run.open_app()
    blank = run.js(FILE)
    open_library(run)
    run.click("[data-block=mixed-sampler]")
    run.check("mixed_grid: sampler downloads list the border and sashing for each finished size",
              page.locator("#bl-framed button").all_text_contents() == [
                  "Download 44″ · 4″ border · no sashing",
                  "Download 48″ · 4″ border · 2″ sashing and cornerstones",
              ])
    samples = {}
    for side, button in [(36, "#bl-download"), (44, "#bl-44"), (48, "#bl-48")]:
        with page.expect_download() as download:
            run.click(button)
        samples[side] = run.js(DRAWING, download.value.path().read_text(encoding="utf-8"))
    run.check("mixed_grid: all three files open with the expected patches and leave the editor alone",
              [len(samples[n]) for n in (36, 44, 48)] == [159, 163, 179] and run.js(FILE) == blank)

    place(run, 0)
    run.js("() => Q.editor.setSelection([])")
    page.locator("#q-join").wait_for(state="attached")
    before = run.js(FILE)
    run.click("#q-join")
    run.check("mixed_grid: joining nine blocks keeps all 36-inch sampler patches in place",
              run.js(GRIDS) == 1 and run.js(LAYOUT) == [159, 7, 9, True] and run.js(DRAWING) == samples[36])
    run.close_sheet()
    run.click("#btn-undo")
    run.check("mixed_grid: undo restores the nine separate grids", run.js(GRIDS) == 9 and run.js(FILE) == before)

    run.js("() => Q.editor.setSelection([])")
    page.locator("#q-sashing").wait_for(state="attached")
    run.click("#q-sashing")
    page.fill("#sashing-width", "2")
    page.select_option("#sashing-fabric", label="Cream")
    page.check("#sashing-cornerstones")
    page.select_option("#sashing-corner-fabric", label="Mustard")
    run.click("#sashing-go")
    run.check("mixed_grid: adding sashing joins adjacent grids automatically and makes a 40-inch centre",
              run.js(GRIDS) == 1 and run.state()["quilt"] == [40, 40] and run.js(LAYOUT) == [175, 7, 9, True])

    run.click("#q-border")
    page.fill("#border-width", "4")
    page.select_option("#border-fabric", label="Navy")
    run.click("#border-go")
    run.close_sheet()
    run.check("mixed_grid: all 179 patches match the 48-inch download",
              run.state()["quilt"] == [48, 48] and run.js(DRAWING) == samples[48])

    run.click("#btn-cutting")
    assembly = page.locator("#cutting-page details.cg-layout[data-section=assembly]")
    assembly.locator("summary").click()
    plan = assembly.inner_text()
    allocation = page.locator("#cutting-page details.cg-layout[data-section=allocation]")
    allocation.locator("summary").click()
    cuts = allocation.inner_text()
    refs = page.locator("#cutting-page .cg-main .cg-ref").all_text_contents()
    destinations = [line.split(" · ")[0] for line in allocation.locator("th[scope=row]").all_text_contents()]
    # The existing palette determines letter order. Check every row against
    # its own fabric, including a paste where Navy may be D instead of B.
    row_counts = page.locator("#cutting-page .cg-fabric").evaluate_all(
        """sections => Object.fromEntries(sections.map(s => [s.querySelector('.cg-name').textContent,
          s.querySelectorAll('.cg-ref').length]))""")
    run.check("mixed_grid: the requirements fit the guide and every cut label has a matching destination",
              refs == destinations and len(set(refs)) == 30
              and row_counts == {"Cream": 11, "Navy": 13, "Terracotta": 3, "Mustard": 3}
              and page.locator("#cutting-page .cg-subtotal strong").inner_text() == "3½ yd"
              and page.locator("#cutting-page").evaluate("el => el.scrollWidth <= el.clientWidth + 1"))
    run.check("mixed_grid: the guide matches row layouts, checkpoints and patch destinations",
              assembly.locator(".as-rows li").count() == 5
              and all(word in plan for word in ["Card Trick", "Mustard cornerstone", "40½″ × 2½″", "48½″ × 48½″"])
              and all(word in cuts for word in ["179 patches", "for sashing", "for cornerstones", "for border 1"]))
    close_guide(run)

    run.click("#q-sashing")
    run.click("#sashing-remove")
    run.check("mixed_grid: removing sashing keeps the border and matches the 44-inch download",
              run.state()["quilt"] == [44, 44] and run.js(LAYOUT) == [163, 7, 9, True] and run.js(DRAWING) == samples[44])
    run.close_sheet()
    run.click("#btn-undo")
    run.check("mixed_grid: one undo restores the cornerstones and all four border strips", run.js(DRAWING) == samples[48])
    run.js("() => Q.store.saveNow()")
    page.reload()
    page.wait_for_function(BOOTED)
    run.check("mixed_grid: the complete 48-inch sampler reloads as one editable grid with all nine blocks intact",
              run.js(GRIDS) == 1 and run.js(LAYOUT) == [179, 7, 9, True] and run.js(DRAWING) == samples[48])
