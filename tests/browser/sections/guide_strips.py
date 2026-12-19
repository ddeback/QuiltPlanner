"""The cutting guide's strip pictures, as a quilter sees them and prints them: each row's strip drawn under its text, at
one scale for the guide (12 px to the inch on screen, 4 mm on paper, never wider than the row), what is left over
marked with lines that print, the printed rows carrying the same pictures, and a row that takes kept with the row above
it on paper.

Lays Churn Dash (Cream is A, Navy B) on the default library, adds a 3″ Cream border by script (Churn Dash has none, and
its 42″ strips are the guide's joined rows) and opens the guide; Tumbling Blocks, in a context of its own, for the
angled strips."""

from common import pixels
from sections.controls import GUIDE_OPEN, close_guide
from sections.guide_buy import GUIDE_SETTLED, settle
from sections.pieces import press
from sections.sample import CHURN_DASH, TUMBLING, lay

NAME = "guide_strips"

STRIP = "svg.cg-strip"
FROM_THE_ROW_ABOVE = "what is left of 1 strip in the row above"
# On screen a 40″ band is 40 × 12 px.
BAND_40_WIDTH = "480px"
# Darker than this, summed over r, g and b, is a mark on paper (the print area is white).
DARK = 3 * 160
# A screenshot of a printed picture with its left over hidden, for comparing with one where it shows.
HIDE_LEFT_OVER = "#print-area .cg-strip .cg-left { visibility: hidden !important; }"

# A 3″ border in Cream, as the Add border dialog lays it: its top and bottom strips, 42″ long, are longer than the 40″ of
# usable fabric width and are joined.
ADD_BORDER = """() => { const cream = Q.store.state.fabrics.find((f) => f.name === 'Cream');
  return Q.quiltEdits.applyChange(Q.borders.addBorder(Q.store.state, { width: 3, fabricId: cream.id }, Q.store.uid)).applied; }"""

# Each guide row (whether it is joined, a binding row or a template, and its strips) beside each listed row on the page
# (its fabric's name, its pictures, the class of its last child, its main text and detail), in the guide's order.
ROWS = """() => { const rows = Q.cuttingPage.build(Q.store.state).fabrics.flatMap((f) => f.rows);
  const text = (el) => el.textContent.replace(/\\s+/g, ' ').trim();
  return { rows: rows.map((r) => ({ joined: !!r.join, binding: !!r.binding, template: !r.binding && r.recipe.kind === 'template', strips: r.strips })),
    items: [...document.querySelectorAll('#cutting-page .cg-rows li')].map((li) => ({ fabric: text(li.closest('.cg-fabric').querySelector('.cg-name')),
      pictures: li.querySelectorAll('svg.cg-strip').length,
      last: li.lastElementChild.getAttribute('class'), main: text(li.querySelector('.cg-main')), detail: text(li.querySelector('.cg-detail')) })) }; }"""
# The pictures in a part of the page: each one's band width (--inches), drawn width, computed width and its row's width;
# and whether the page or its dialog's body scrolls sideways.
SIZES = """(root) => { const page = document.querySelector('#cutting-page'), body = page.closest('.modal-body');
  return { pictures: [...document.querySelectorAll(root + ' svg.cg-strip')].map((svg) => ({ inches: svg.style.getPropertyValue('--inches').trim(),
      width: svg.getBoundingClientRect().width, computed: getComputedStyle(svg).width, row: svg.closest('li').getBoundingClientRect().width })),
    sideways: page.scrollWidth > page.clientWidth || body.scrollWidth > body.clientWidth }; }"""
COUNT = "(selector) => document.querySelectorAll(selector).length"
# The printed left over with the largest box: which picture it is in, and its box within that picture's.
LARGEST_LEFT_OVER = """() => { const svgs = [...document.querySelectorAll('#print-area svg.cg-strip')];
  let best = null;
  svgs.forEach((svg, n) => svg.querySelectorAll('.cg-left').forEach((path) => {
    const p = path.getBoundingClientRect(), s = svg.getBoundingClientRect(), area = p.width * p.height;
    if (!best || area > best.area) best = { n, area, x: p.left - s.left, y: p.top - s.top, w: p.width, h: p.height };
  }));
  return best; }"""
# Each printed row's page-break rule before it and whether it takes from the row above (the class that carries the rule).
BREAK_BEFORE = """() => [...document.querySelectorAll('#print-area .cg-rows li')].map((li) => ({
  takes: li.classList.contains('cg-takes'), breakBefore: getComputedStyle(li).breakBefore }))"""
# The guide rows' kinds and pictures, for the angled strips: each row's recipe name and kind, and whether its listed row
# holds a strip picture with a cut path.
ANGLED = """() => { const rows = Q.cuttingPage.build(Q.store.state).fabrics.flatMap((f) => f.rows), lis = document.querySelectorAll('#cutting-page .cg-rows li');
  return rows.map((r, i) => ({ name: r.binding ? 'binding' : r.recipe.name, kind: r.binding ? 'binding' : r.recipe.kind,
    cutPath: !!(lis[i] && lis[i].querySelector('svg.cg-strip path.cg-cut')) })); }"""


def open_guide(run):
    """The guide open and done opening, so a width is read at its full size (it opens at a 0.985 scale)."""
    if not run.js(GUIDE_OPEN):
        run.click("#btn-cutting")
    run.wait_until(GUIDE_SETTLED)


def dark_pixels(png, box):
    """The marks in box (x, y, w, h, in the picture's px) of a screenshot, one px in from its edges."""
    width, height, at = pixels(png)
    x0, y0 = max(0, int(box["x"]) + 1), max(0, int(box["y"]) + 1)
    x1, y1 = min(width, int(box["x"] + box["w"]) - 1), min(height, int(box["y"] + box["h"]) - 1)
    return sum(1 for y in range(y0, y1) for x in range(x0, x1) if sum(at(x, y)) < DARK)


def rows_show_their_strip(run):
    open_guide(run)
    page = run.js(ROWS)
    rows, items = page["rows"], page["items"]
    want = [0 if r["joined"] else 1 for r in rows]
    navy = [i for i in items if i["fabric"] == "Navy" and "rectangle" in i["main"]]
    run.check("guide_strips: every row but the joined ones shows its strip, after its detail, and Churn Dash's navy "
              "rectangles say where their cuts come from",
              len(items) == len(rows) > 0 and any(r["joined"] for r in rows) and [i["pictures"] for i in items] == want
              and all(i["last"] == "cg-strip" for i, w in zip(items, want) if w)
              and not any(r["binding"] or r["template"] or r["strips"] == 0 for r in rows) and len(navy) == 1 and FROM_THE_ROW_ABOVE in navy[0]["detail"],
              pictures=[i["pictures"] for i in items], want=want, navy=navy, rows=rows)


def picture_scale(run):
    open_guide(run)
    sizes = run.js(SIZES, "#cutting-page")
    pictures = sizes["pictures"]
    run.check("guide_strips: no picture is wider than its row and the guide does not scroll sideways",
              pictures and all(p["width"] <= p["row"] + 0.5 for p in pictures) and not sizes["sideways"], sizes=sizes)
    if run.phone_layout:
        print("SKIP guide_strips: a 40″ band is 480 px on screen (the phone layout's row is narrower, so the band takes the row)")
        return
    bands = [p for p in pictures if p["inches"] == "40"]
    run.check("guide_strips: on screen a 40″ band is 480 px wide (computed, before the dialog's opening scale)",
              bands and all(p["computed"] == BAND_40_WIDTH for p in bands), bands=bands)


def print_area_holds_the_pictures(run):
    open_guide(run)
    on_screen = run.js(COUNT, "#cutting-page " + STRIP)
    try:
        run.js("() => window.dispatchEvent(new Event('beforeprint'))")
        printed = run.js(COUNT, "#print-area " + STRIP)
    finally:
        run.js("() => window.dispatchEvent(new Event('afterprint'))")
    run.check("guide_strips: the printed guide holds as many strip pictures as the page",
              on_screen > 0 and printed == on_screen, on_screen=on_screen, printed=printed)


def leftover_marks_print(run):
    """With print media, the printed left over is marked: its box holds more dark pixels than the same box with the left
    over hidden."""
    name = "guide_strips: on paper what is left over is marked with lines that print"
    box, marks, hidden = None, 0, 0
    open_guide(run)
    try:
        run.js("() => window.dispatchEvent(new Event('beforeprint'))")
        run.page.emulate_media(media="print")
        box = run.js(LARGEST_LEFT_OVER)
        if box:
            picture = run.page.locator("#print-area " + STRIP).nth(box["n"])
            marks = dark_pixels(picture.screenshot(), box)
            hidden = dark_pixels(picture.screenshot(style=HIDE_LEFT_OVER), box)
    finally:
        run.page.emulate_media(media="null")
        run.js("() => window.dispatchEvent(new Event('afterprint'))")
    if box:
        run.check(name, marks - hidden >= 20, box=box, marks=marks, hidden=hidden)
    else:
        run.check(name, False, reason="no printed picture holds a left over")


def taking_row_stays_with_its_giver(run):
    """With print media, a row that takes from the row above does not start a page, and no other row is held to it."""
    open_guide(run)
    try:
        run.js("() => window.dispatchEvent(new Event('beforeprint'))")
        run.page.emulate_media(media="print")
        rows = run.js(BREAK_BEFORE)
    finally:
        run.page.emulate_media(media="null")
        run.js("() => window.dispatchEvent(new Event('afterprint'))")
    run.check("guide_strips: on paper a row that takes is kept with the row above it, and no other row is",
              any(r["takes"] for r in rows) and all(r["breakBefore"] == ("avoid" if r["takes"] else "auto") for r in rows), rows=rows)


def picture_fits_paper_at_120(run):
    """At 120″, the widest fabric width the guide takes, no printed picture is wider than its row."""
    open_guide(run)
    run.page.locator("#cg-width").fill("120")
    press(run, "Tab")
    run.wait_until("() => Q.store.state.quilt.fabricWidth === 120")
    settle(run)
    try:
        run.js("() => window.dispatchEvent(new Event('beforeprint'))")
        run.page.emulate_media(media="print")
        sizes = run.js(SIZES, "#print-area")
    finally:
        run.page.emulate_media(media="null")
        run.js("() => window.dispatchEvent(new Event('afterprint'))")
    pictures = sizes["pictures"]
    run.check("guide_strips: at a 120″ fabric width every printed picture fits its row",
              pictures and any(p["inches"] == "120" for p in pictures) and all(p["width"] <= p["row"] + 0.5 for p in pictures),
              pictures=pictures)


def tumbling_blocks_angled_strips_draw(run):
    """Tumbling Blocks' diamonds are cut from angled strips: the guide draws their cut lines, with no console message."""
    run.open_app(run.new_context())
    lay(run, TUMBLING)
    open_guide(run)
    rows = run.js(ANGLED)
    diamonds = [r for r in rows if r["kind"] == "strip" and r["name"] == "diamond"]
    run.check("guide_strips: Tumbling Blocks' diamond row draws its angled cut lines",
              diamonds and all(r["cutPath"] for r in diamonds), rows=rows)
    close_guide(run)


def run(run):
    run.open_app()
    lay(run, CHURN_DASH)
    run.check("guide_strips: a 3″ Cream border is added to Churn Dash", run.js(ADD_BORDER) is True)
    rows_show_their_strip(run)
    picture_scale(run)
    print_area_holds_the_pictures(run)
    leftover_marks_print(run)
    taking_row_stays_with_its_giver(run)
    picture_fits_paper_at_120(run)
    close_guide(run)
    tumbling_blocks_angled_strips_draw(run)
