"""Section guide_output: cutting guide strip pictures, printable full-size templates, and row ticks."""

from common import pdf_page_count, pdf_paths, pixels
from guide import BINDING_LIST, GUIDE_CLOSED, GUIDE_OPEN, TICK_SAVED, close_guide, open_guide
from page_state import LOCKED_IS, NAME_IS
from sections.editing import press
from sections.guide_buy import BOX, FABRIC_ID, open_guide as read_guide, saved, settle, slow_press
from sections.guide_sew import CUT, SEW, TRIANGLES, choose
from sections.sample import CHURN_DASH, TUMBLING, added_notice, empty_quilt, lay

NAME = "guide_output"
PHONE = False


# ============================================================ guide_strips

STRIP = "svg.cg-strip"
NAVY_SOURCE = "Use the B1 strip"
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


def dark_pixels(png, box):
    """The marks in box (x, y, w, h, in the picture's px) of a screenshot, one px in from its edges."""
    width, height, at = pixels(png)
    x0, y0 = max(0, int(box["x"]) + 1), max(0, int(box["y"]) + 1)
    x1, y1 = min(width, int(box["x"] + box["w"]) - 1), min(height, int(box["y"] + box["h"]) - 1)
    return sum(1 for y in range(y0, y1) for x in range(x0, x1) if sum(at(x, y)) < DARK)


def rows_show_their_strip(run):
    open_guide(run, if_needed=True)
    page = run.js(ROWS)
    rows, items = page["rows"], page["items"]
    want = [0 if r["joined"] else 1 for r in rows]
    navy = [i for i in items if i["fabric"] == "Navy" and "rectangle" in i["main"]]
    run.check("guide_strips: every row but the joined ones shows its strip, after its detail, and Churn Dash's navy "
              "rectangles say where their cuts come from",
              len(items) == len(rows) > 0 and any(r["joined"] for r in rows) and [i["pictures"] for i in items] == want
              and all(i["last"] == "cg-strip-figure" for i, w in zip(items, want) if w)
              and not any(r["binding"] or r["template"] or r["strips"] == 0 for r in rows) and len(navy) == 1 and NAVY_SOURCE in navy[0]["detail"],
              pictures=[i["pictures"] for i in items], want=want, navy=navy, rows=rows)


def picture_scale(run):
    open_guide(run, if_needed=True)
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
    open_guide(run, if_needed=True)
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
    open_guide(run, if_needed=True)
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
    open_guide(run, if_needed=True)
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
    open_guide(run, if_needed=True)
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
    open_guide(run, if_needed=True)
    rows = run.js(ANGLED)
    diamonds = [r for r in rows if r["kind"] == "strip" and r["name"] == "diamond"]
    run.check("guide_strips: Tumbling Blocks' diamond row draws its angled cut lines",
              diamonds and all(r["cutPath"] for r in diamonds), rows=rows)
    close_guide(run)


def run_guide_strips(run):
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


# ============================================================ guide_templates

BUTTON = "#cutting-templates"
# The quilt file a quilter opens, built from its shapes' types and params; pieces is a list of [shapeId, x, y, fabricId],
# x and y the piece's box centre.
LOAD_QUILT = """({ name, shapes, pieces }) => {
  const loose = pieces.map(([shapeId, x, y, fabricId], i) => ({ id: 'p' + i, shapeId, x, y, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId, fill: {} }));
  Q.store.importProjectFile(JSON.stringify({ app: 'quilt-designer', version: 3, name, quilt: { gridSize: 1 }, shapes,
    fabrics: [{ id: 'cream', name: 'Cream', kind: 'color', color: '#f4ecd8' }, { id: 'navy', name: 'Navy', kind: 'color', color: '#1f2a44' }],
    blocks: [], layout: { centre: { width: 36, height: 36, pieces: loose, grids: [] }, borders: [] }, order: loose.map((p) => p.id) })); }"""
HEXAGON_QUILT = {"name": "Hexagon check", "shapes": [{"id": "hex", "name": "Hexagon", "type": "hexagon", "params": {"side": 2}}],
                 "pieces": [["hex", 3, 3, "cream"], ["hex", 8, 3, "cream"], ["hex", 3, 8, "navy"]]}
SQUARES_QUILT = {"name": "Squares check", "shapes": [{"id": "sq", "name": "Square", "type": "square", "params": {"size": 3}}],
                 "pieces": [["sq", 2, 2, "cream"], ["sq", 6, 2, "navy"]]}
TRIANGLES_QUILT = {"name": "Gauge check", "shapes": [{"id": "tri", "name": "Triangle", "type": "equilateral", "params": {"size": 7}}],
                   "pieces": [["tri", 5, 5, "cream"], ["tri", 15, 5, "navy"]]}
# The starting library's five template shapes, one piece of each: two pages of templates (design §5's packing).
FIVE_SHAPES_QUILT = {"name": "Five shapes check", "shapes": [
    {"id": "hex", "name": "Hexagon", "type": "hexagon", "params": {"side": 2}},
    {"id": "oct", "name": "Octagon", "type": "octagon", "params": {"side": 1.25}},
    {"id": "qc", "name": "Quarter circle", "type": "quarterCircle", "params": {"r": 3}},
    {"id": "dp", "name": "Drunkard's path", "type": "drunkardsPath", "params": {"size": 3, "r": 2}},
    {"id": "qd", "name": "Quarter diamond", "type": "quarterDiamond", "params": {"side": 2}}],
    "pieces": [["hex", 4, 4, "cream"], ["oct", 10, 4, "cream"], ["qc", 16, 4, "navy"], ["dp", 22, 4, "navy"], ["qd", 28, 4, "cream"]]}
# The widest hexagon that prints: its cutting line is 7.2499″ wide, all but the page's 7.25″, so its right edge lies against
# the page's (before the page clipped beyond its box, 0.014 pt of its 0.36 pt half line printed there).
WIDE_QUILT = {"name": "Wide hexagon check", "shapes": [{"id": "wide", "name": "Hexagon", "type": "hexagon", "params": {"side": 3.3363}}],
              "pieces": [["wide", 8, 8, "cream"]]}

# window.print counts its calls instead of opening the print dialog.
STUB_PRINT = "() => { window.printCalls = 0; window.print = () => { window.printCalls += 1; }; }"
PRINTED = "(n) => window.printCalls === n"
# The print area: its kind of print (the guide's classes it holds) and whether it is empty.
AREA = """() => { const area = document.querySelector('#print-area');
  return { kinds: ['cutting-guide', 'templates'].filter((k) => area.classList.contains(k)), empty: area.innerHTML === '' }; }"""
# Print templates and Print: whether Print templates shows, both buttons' boxes and the middle of the settings above the page.
BUTTONS = """() => { const box = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top }; };
  const templates = document.querySelector('#cutting-templates'), print = document.querySelector('#cutting-print');
  const settings = document.querySelector('#cutting-settings').getBoundingClientRect();
  return { hidden: templates.hidden, templates: box(templates), print: box(print), middle: (settings.left + settings.right) / 2 }; }"""

# In points: the test square's side, and the cutting line of a hexagon of side 2 at the ¼″ seam allowance (4.5774″ × 3.9641″).
SQUARE_PT = (72.0, 72.0)
HEXAGON_CUT_PT = (329.57, 285.42)
# Tumbling Blocks' quarter diamond of side 2: its cutting line (2.9151″ × 1.683″) and its grain arrow at 0°, 0.6″ long with
# heads 0.06″ to each side (0.12″ × 0.6″).
QUARTER_DIAMOND_CUT_PT = (209.89, 121.18)
QUARTER_DIAMOND_ARROW_PT = (8.64, 43.2)
# Strip widths at a ¼″ seam, with ½″ end marks. Tumbling Blocks uses a half diamond
# (1 + ¼ + ½/√3), a diamond (√3 + ½) and an equilateral triangle (√3 + ¾).
TUMBLING_GAUGES_PT = [(110.78, 36), (160.71, 36), (178.71, 36)]
TRIANGLE_GAUGE_PT = (490.48, 36)  # 7 × √3 / 2 + ¾ inches
PT_TOLERANCE = 0.1
STROKES = {"S", "s", "B", "B*", "b", "b*"}
# A template's lines are 0.01″ wide and centred on their paths, so a cutting line prints whole when the clip it is painted
# in holds its box grown by half a line, 0.36 pt, on every side (within 0.01 pt).
HALF_LINE_PT = 0.36
CLIP_TOLERANCE = 0.01
# The templates' cutting lines, each [w, h] in points: what the PDF's cutting lines are looked for by.
CUTTING_LINES_PT = """() => { const st = Q.store.state;
  return Q.cuttingPage.templates(Q.cuttingPage.build(st), st).filter((t) => !t.why).map((t) => [t.w * 72, t.h * 72]); }"""

# Under print media: each page's size in CSS px (7.25in × 9.75in), each template that does not lie inside its page's
# body, and each line of words (head or caption) that does not fit its width.
FIT = """() => { const inside = (a, b) => a.left >= b.left - 0.5 && a.right <= b.right + 0.5 && a.top >= b.top - 0.5 && a.bottom <= b.bottom + 0.5;
  const pages = [...document.querySelectorAll('#print-area .tpl-page')];
  return { pages: pages.map((p) => { const r = p.getBoundingClientRect(); return [Math.round(r.width * 100) / 100, Math.round(r.height * 100) / 100]; }),
    templates: document.querySelectorAll('#print-area .tpl').length,
    outside: [...document.querySelectorAll('#print-area .tpl')].filter((t) => !inside(t.getBoundingClientRect(), t.closest('.tpl-body').getBoundingClientRect()))
      .map((t) => t.textContent),
    cutOff: [...document.querySelectorAll('#print-area .tpl-lines span, #print-area .tpl-caption span')].filter((s) => s.scrollWidth > s.clientWidth)
      .map((s) => s.textContent) }; }"""
PAGE_PX = [696, 936]

# The caption lines of the templates in the print area.
CAPTIONS = "() => [...document.querySelectorAll('#print-area .tpl-caption span')].map((s) => s.textContent)"
QUARTER_DIAMOND_CAPTION = ["Quarter diamond (diamond side 2″)", "Cut 2 in A", "Turned over: 2 in A"]

# Tips' meaning of cut with a template.
TEMPLATE_WORD = """() => { const dt = [...document.querySelectorAll('#help-dialog dt')].find((d) => d.textContent.trim() === 'cut with a template');
  return dt ? dt.nextElementSibling.textContent : null; }"""


def load(run, quilt):
    run.js(LOAD_QUILT, quilt)
    run.wait_until(NAME_IS, arg=quilt["name"])


def is_stroke_of(path, size):
    return path["op"] in STROKES and abs(path["w_pt"] - size[0]) <= PT_TOLERANCE and abs(path["h_pt"] - size[1]) <= PT_TOLERANCE


def stroked(paths, size):
    return any(is_stroke_of(p, size) for p in paths)


def room_round(path):
    """How far the clip a path is painted in lies outside the path's box, in points: [left, bottom, right, top]; None for
    no clip."""
    clip, box = path["clip"], path["box"]
    return None if clip is None else [round(box[0] - clip[0], 3), round(box[1] - clip[1], 3), round(clip[2] - box[2], 3), round(clip[3] - box[3], 3)]


def cutting_lines_whole(paths, sizes):
    """Whether a stroked cutting line of each of sizes is painted, and every one prints whole; with the room round each
    (room_round), for the check's report."""
    lines = [p for p in paths if any(is_stroke_of(p, size) for size in sizes)]
    rooms = [room_round(p) for p in lines]
    found = all(stroked(lines, size) for size in sizes)
    whole = all(room is None or min(room) >= HALF_LINE_PT - CLIP_TOLERANCE for room in rooms)
    return found and whole, rooms


def print_templates(run):
    clicks = run.js("() => window.printCalls") + 1
    run.page.click(BUTTON)
    run.wait_until(PRINTED, arg=clicks)


def print_templates_shows_for_a_template(run):
    """Shown for the hexagon quilt, just before Print at the right of the settings; hidden after a quilt of squares only
    is loaded."""
    open_guide(run)
    hexagons = run.js(BUTTONS)
    close_guide(run)
    load(run, SQUARES_QUILT)
    open_guide(run)
    squares = run.js(BUTTONS)
    close_guide(run)
    t, p = hexagons["templates"], hexagons["print"]
    run.check("guide_templates: Print templates shows for the hexagon quilt, just before Print on its row, and is hidden "
              "for a quilt of squares only",
              not hexagons["hidden"] and abs(t["top"] - p["top"]) <= 1 and 0 <= p["left"] - t["right"] <= 20
              and squares["hidden"], hexagons=hexagons, squares=squares)
    if run.phone_layout:
        # The phone layout's buttons are wider, so Print templates reaches into the left half; phones are out of scope.
        print("SKIP guide_templates: Print templates sits in the right half of the settings (a desktop layout claim)")
    else:
        run.check("guide_templates: Print templates sits in the right half of the settings",
                  t["left"] > hexagons["middle"], hexagons=hexagons)


def hexagon_prints_true_size(run):
    """For Letter, then A4: Print templates, then the PDF: one page holding the 1″ square and the hexagon's cutting line at
    their true sizes, the cutting line printed whole, the top and left edges of its box at the body's corner included;
    after it, the print area is empty."""
    for paper in ("Letter", "A4"):
        print_templates(run)
        pdf = run.page.pdf(format=paper)
        pages, paths = pdf_page_count(pdf), pdf_paths(pdf)
        painted = [p for page in paths for p in page]
        after = run.js(AREA)
        run.check(f"guide_templates: on {paper} the templates print on 1 page, with a 72 pt test square and the hexagon's "
                  "cutting line 329.57 × 285.42 pt, and the print area is empty afterwards",
                  pages == 1 and len(paths) == 1 and stroked(painted, SQUARE_PT) and stroked(painted, HEXAGON_CUT_PT)
                  and after == {"kinds": [], "empty": True},
                  pages=pages, streams=len(paths), stroked=[p for p in painted if p["op"] in STROKES], after=after)
        whole, rooms = cutting_lines_whole(painted, [HEXAGON_CUT_PT])
        run.check(f"guide_templates: on {paper} the hexagon's cutting line prints whole, its 0.01″ line unclipped on every side",
                  whole, rooms=rooms)


def fit_under_print(run):
    """Print templates, then FIT's answer under print media. Media emulation is then switched off, so a later PDF prints
    with print media again."""
    print_templates(run)
    try:
        run.page.emulate_media(media="print")
        return run.js(FIT)
    finally:
        run.page.emulate_media(media="null")
        run.js("() => window.dispatchEvent(new Event('afterprint'))")


def fills_pages(fit, pages, templates):
    """Whether the templates fill that many pages, each 7.25in × 9.75in, every template in its page's body and every line
    of words whole."""
    return (len(fit["pages"]) == pages and all(page == PAGE_PX for page in fit["pages"]) and fit["templates"] == templates
            and not fit["outside"] and not fit["cutOff"])


def hexagon_fits_its_page(run):
    fit = fit_under_print(run)
    run.check("guide_templates: under print media the hexagon quilt's template fills 1 page of 696 × 936 px, inside its body, "
              "and no line of words is cut off", fills_pages(fit, 1, 1), fit=fit)


def ctrl_p_prints_the_guide(run):
    """Ctrl+P with the guide open still prints the guide."""
    try:
        run.js("() => window.dispatchEvent(new Event('beforeprint'))")
        during = run.js(AREA)
    finally:
        run.js("() => window.dispatchEvent(new Event('afterprint'))")
    run.check("guide_templates: Ctrl+P with the guide open prints the guide",
              during == {"kinds": ["cutting-guide"], "empty": False}, during=during)


def tips_names_print_templates(run):
    meaning = run.js(TEMPLATE_WORD)
    run.check("guide_templates: Tips says Print templates prints a template at full size",
              meaning is not None and "Print templates prints it at full size" in meaning, meaning=meaning)


def tumbling_blocks_prints_its_quarter_diamond(run):
    """Tumbling Blocks, laid from the picker: Print templates captions its quarter diamond with the pieces cut face up and
    turned over, and the Letter PDF holds its cutting line and its grain arrow at true size beside the 1″ square."""
    run.open_app(run.new_context())
    run.js(STUB_PRINT)
    lay(run, TUMBLING)
    open_guide(run)
    run.page.click(BUTTON)
    run.wait_until(PRINTED, arg=1)
    captions = run.js(CAPTIONS)
    pages = pdf_paths(run.page.pdf(format="Letter"))
    painted = pages[0]
    run.check("guide_templates: Tumbling Blocks prints its quarter diamond, 2 in A cut face up and 2 turned over, with its "
              "cutting line 209.89 × 121.18 pt, its grain arrow 8.64 × 43.2 pt and the 72 pt test square",
              all(line in captions for line in QUARTER_DIAMOND_CAPTION) and stroked(painted, QUARTER_DIAMOND_CUT_PT)
              and stroked(painted, QUARTER_DIAMOND_ARROW_PT) and stroked(painted, SQUARE_PT),
              captions=captions, stroked=[p for p in painted if p["op"] in STROKES])
    whole, rooms = cutting_lines_whole(painted, [QUARTER_DIAMOND_CUT_PT])
    run.check("guide_templates: Tumbling Blocks' cutting line prints whole", whole, rooms=rooms)
    gauges = pages[1] if len(pages) == 2 else []
    whole, rooms = cutting_lines_whole(gauges, TUMBLING_GAUGES_PT)
    run.check("guide_templates: Tumbling Blocks prints its three strip gauges whole on a separate calibrated sheet",
              whole and stroked(gauges, SQUARE_PT) and "For diamonds · A2, B1 and C1" in captions,
              pages=len(pages), captions=captions, rooms=rooms, gauges=[p for p in gauges if p["op"] in STROKES])
    close_guide(run)


def open_quilt(run, quilt):
    """A new page with window.print stubbed, the quilt loaded and the guide open."""
    run.open_app(run.new_context())
    run.js(STUB_PRINT)
    load(run, quilt)
    open_guide(run)


def strip_gauge_without_templates(run):
    """Both fabrics use the same setting on the ruler. Neither needs a cutting template."""
    open_quilt(run, TRIANGLES_QUILT)
    fit = fit_under_print(run)
    run.check("guide_templates: two triangle fabrics share one strip gauge with readable instructions",
              fills_pages(fit, 1, 1), fit=fit)
    for paper in ("Letter", "A4"):
        print_templates(run)
        pages = pdf_paths(run.page.pdf(format=paper))
        whole, rooms = cutting_lines_whole(pages[0], [TRIANGLE_GAUGE_PT])
        run.check(f"guide_templates: on {paper} the strip gauge measures 490.48 pt between marks beside the 72 pt test square",
                  len(pages) == 1 and whole and stroked(pages[0], SQUARE_PT),
                  rooms=rooms, stroked=[p for p in pages[0] if p["op"] in STROKES])
    close_guide(run)


def five_shapes_fit_two_pages(run):
    """The starting library's five template shapes: two pages, every template in its body and every caption whole (a
    second page, a shelf of two boxes, a 3″ box round a narrower drawing); on Letter every cutting line prints whole."""
    open_quilt(run, FIVE_SHAPES_QUILT)
    fit = fit_under_print(run)
    run.check("guide_templates (guard): under print media the five shapes' 5 templates fill 2 pages, each 696 × 936 px, every "
              "template in its page's body and no line of words cut off", fills_pages(fit, 2, 5), fit=fit)
    sizes = run.js(CUTTING_LINES_PT)
    print_templates(run)
    pdf = run.page.pdf(format="Letter")
    whole, rooms = cutting_lines_whole([p for page in pdf_paths(pdf) for p in page], sizes)
    run.check("guide_templates: the five shapes' 5 cutting lines print whole on 2 pages of Letter",
              len(sizes) == 5 and pdf_page_count(pdf) == 2 and whole, sizes=sizes, pages=pdf_page_count(pdf), rooms=rooms)
    close_guide(run)


def wide_template_prints_its_right_edge(run):
    """On A4, the narrower paper, a cutting line 7.2499″ wide prints whole, its right edge against the page's."""
    open_quilt(run, WIDE_QUILT)
    sizes = run.js(CUTTING_LINES_PT)
    print_templates(run)
    pdf = run.page.pdf(format="A4")
    whole, rooms = cutting_lines_whole([p for page in pdf_paths(pdf) for p in page], sizes)
    run.check("guide_templates: on A4 a cutting line 7.2499″ wide prints whole on 1 page, its right edge against the page's",
              len(sizes) == 1 and pdf_page_count(pdf) == 1 and whole, sizes=sizes, pages=pdf_page_count(pdf), rooms=rooms)
    close_guide(run)


def curved_stage_paths_and_template_notches(run):
    """Curved pieces (quarterCircle, drunkardsPath) render on the stage with SVG <path> arc commands (A), and their
    printed templates include .tpl-notch registration ticks and SVG arc cutting lines."""
    open_quilt(run, FIVE_SHAPES_QUILT)
    stage = run.js("""() => {
      const read = (id) => {
        const el = document.querySelector(`g.piece[data-id="${id}"] > path`);
        return el ? el.getAttribute('d') || '' : null;
      };
      return { qc: read('p2'), dp: read('p3') };
    }""")
    print_templates(run)
    tpl = run.js("""() => ({
      notches: [...document.querySelectorAll('#print-area svg.tpl-shape path.tpl-notch')].map((p) => p.getAttribute('d') || '').filter(Boolean),
      arcCuts: [...document.querySelectorAll('#print-area svg.tpl-shape path.tpl-cut')].map((p) => p.getAttribute('d') || '').filter((d) => /A/.test(d)),
    })""")
    close_guide(run)
    run.check("guide_templates: curved pieces render as SVG arc paths on stage and print .tpl-notch ticks and arc cutting lines",
              stage["qc"] is not None and "A" in stage["qc"]
              and stage["dp"] is not None and "A" in stage["dp"]
              and len(tpl["notches"]) >= 2 and len(tpl["arcCuts"]) >= 2,
              stage=stage, tpl=tpl)


def piecing_advisories_show_selects_pieces(run):
    """Tumbling Blocks triggers PIECING & PRESSING NOTES advisories; clicking [Show] closes the guide and selects those
    pieces on the canvas."""
    run.open_app(run.new_context())
    lay(run, TUMBLING)
    open_guide(run)
    info = run.js("""() => {
      const sec = document.querySelector('#cutting-page section.cg-checks.cg-advisories');
      const h2 = sec ? sec.querySelector('h2') : null;
      const btns = sec ? [...sec.querySelectorAll('button[data-advisory]')] : [];
      return { heading: h2 ? h2.textContent.trim() : null, count: btns.length };
    }""")
    clicked = False
    selected = 0
    if info["count"] > 0:
        run.page.click('#cutting-page button[data-advisory="0"]')
        clicked = run.wait_until(GUIDE_CLOSED)
        selected = run.js("() => Q.editor.selection.size")
    run.check("guide_templates: PIECING & PRESSING NOTES renders advisories and [Show] selects their pieces",
              info["heading"] == "PIECING & PRESSING NOTES" and info["count"] >= 1 and clicked and selected > 0,
              info=info, clicked=clicked, selected=selected)


def run_guide_templates(run):
    run.open_app()
    run.js(STUB_PRINT)
    load(run, HEXAGON_QUILT)
    print_templates_shows_for_a_template(run)
    load(run, HEXAGON_QUILT)
    open_guide(run)
    # The fit check emulates print media and puts it back; the PDFs after it show it is back.
    hexagon_fits_its_page(run)
    hexagon_prints_true_size(run)
    ctrl_p_prints_the_guide(run)
    close_guide(run)
    tips_names_print_templates(run)
    tumbling_blocks_prints_its_quarter_diamond(run)
    strip_gauge_without_templates(run)
    five_shapes_fit_two_pages(run)
    wide_template_prints_its_right_edge(run)
    curved_stage_paths_and_template_notches(run)
    piecing_advisories_show_selects_pieces(run)


# ============================================================ guide_ticks

TICK = "#cutting-page input.cg-tick"
CONFIRM = "dialog.modal-sm[open]"
CLEAR_TICKS = '#cutting-page [data-action="clear-ticks"]'
# The page's ticks as the quilter sees them, read after a frame and a task (a store notice redraws on the next frame):
# each tick box (its row key, whether it is ticked and has the focus, its row's detail), the progress line, whether
# Clear ticks shows, what has the focus, the ticks the quilt holds, and the first HAVE box's text.
TICKS = """async () => { await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
  const el = document.activeElement, line = document.querySelector('#cutting-page .cg-progress'), have = document.querySelector('#cutting-page [data-have]');
  return { boxes: [...document.querySelectorAll('#cutting-page input.cg-tick')].map((b) => ({ row: b.dataset.row, checked: b.checked,
      focused: b === el, detail: b.closest('li').querySelector('.cg-detail').textContent })),
    progress: line ? line.querySelector('p').textContent : null, clear: !!document.querySelector('#cutting-page [data-action="clear-ticks"]'),
    focus: { row: el.dataset.row || null, page: el.id === 'cutting-page' },
    cutDone: Q.store.state.quilt.cutDone || {}, have: have ? have.value : null }; }"""
TICK_GONE = "(key) => !Object.prototype.hasOwnProperty.call(Q.store.state.quilt.cutDone || {}, key)"
NO_TICKS = "() => !Object.prototype.hasOwnProperty.call(Q.store.state.quilt, 'cutDone')"
CONFIRM_TEXT = "() => document.querySelector('dialog.modal-sm[open] .confirm-text').textContent"
CONFIRM_CLOSED = "() => !document.querySelector('dialog.modal-sm[open]')"
# The printed rows' tick boxes (their text), the printed progress line, and whether paper has any box or button.
PRINTED_TICKS = """() => { const area = document.querySelector('#print-area'), line = area.querySelector('.cg-progress p');
  return { ticks: [...area.querySelectorAll('.cg-rows li')].map((li) => li.firstElementChild.className + ':' + li.firstElementChild.textContent),
    progress: line ? line.textContent : null, controls: area.querySelectorAll('input, button').length }; }"""
CUT_COUNT = "(key) => Q.cuttingPage.build(Q.store.state).fabrics.flatMap((f) => f.rows).find((r) => r.key === key).tick.count"


def ticks(run):
    return run.js(TICKS)


def fresh_guide(run):
    """No ticks and nothing on hand, and the guide open and done opening."""
    if run.js(GUIDE_OPEN):
        close_guide(run)
    run.js("() => Q.store.setGuideState({ cutDone: null, onHand: null })")
    open_guide(run)
    return ticks(run)


def tick_by_click(run, n):
    """Clicks the nth tick box and waits until its tick is saved; returns its row key."""
    key = ticks(run)["boxes"][n]["row"]
    run.page.locator(TICK).nth(n).click()
    run.wait_until(TICK_SAVED, arg=[key, run.js(CUT_COUNT, key)])
    return key


def rows_cut(done, rows):
    return f"{done} of {rows} {'row' if rows == 1 else 'rows'} cut"


def tick_a_row(run):
    before = fresh_guide(run)
    tick_by_click(run, 0)
    after = ticks(run)
    n = len(after["boxes"])
    run.check("guide_ticks: a click ticks a row, the progress line counts it and Clear ticks shows",
              n > 1 and before["progress"] == rows_cut(0, n) and not before["clear"] and after["boxes"][0]["checked"]
              and not any(b["checked"] for b in after["boxes"][1:]) and after["progress"] == rows_cut(1, n) and after["clear"],
              before={"progress": before["progress"], "clear": before["clear"]}, after=after)


def space_ticks_and_keeps_focus(run):
    """Space on a tick box ticks its row; the redraw keeps the focus on it, so Space again unticks it."""
    key = fresh_guide(run)["boxes"][1]["row"]
    run.page.locator(TICK).nth(1).focus()
    press(run, "Space")
    run.wait_until(TICK_SAVED, arg=[key, run.js(CUT_COUNT, key)])
    ticked = ticks(run)
    press(run, "Space")
    run.wait_until(TICK_GONE, arg=key)
    unticked = ticks(run)
    run.check("guide_ticks: Space twice on one tick box ticks and unticks its row, the box keeping the focus",
              ticked["boxes"][1]["checked"] and ticked["boxes"][1]["focused"] and not unticked["boxes"][1]["checked"]
              and unticked["boxes"][1]["focused"] and unticked["cutDone"] == {}, ticked=ticked, unticked=unticked)


def type_then_click_a_tick_box(run):
    """Typing in a HAVE box, then a 120 ms press on the second row's tick box: the amount is saved, the row is ticked and
    its box has the focus."""
    guide = fresh_guide(run)
    fabric = run.js("() => document.querySelector('#cutting-page [data-have]').dataset.have")
    key = guide["boxes"][1]["row"]
    run.page.locator(BOX).nth(0).click()
    run.page.keyboard.type("2")
    slow_press(run, TICK, 1)
    both = saved(run, fabric, 2) and run.wait_until(TICK_SAVED, arg=[key, run.js(CUT_COUNT, key)])
    settle(run)
    after = ticks(run)
    run.check("guide_ticks: typing an amount, then a 120 ms press on a tick box, saves the amount and the tick, and the box keeps the focus",
              both and after["have"] == "2" and after["boxes"][1]["checked"] and after["boxes"][1]["focused"], after=after)


def ticks_survive_reload(run):
    fresh_guide(run)
    first, second = tick_by_click(run, 0), tick_by_click(run, 1)
    before = ticks(run)
    stored = run.save_and_reopen()
    read_guide(run)
    after = ticks(run)
    run.check("guide_ticks: ticks survive a reload",
              stored["ok"] and [b["checked"] for b in after["boxes"]] == [b["checked"] for b in before["boxes"]]
              and after["boxes"][0]["checked"] and after["boxes"][1]["checked"] and set(after["cutDone"]) == {first, second},
              before=before["cutDone"], after=after)


def make(run, copies):
    run.page.locator("#cg-copies").fill(str(copies))
    press(run, "Tab")
    run.wait_until("(copies) => Q.store.state.quilt.copies === copies", arg=copies)
    settle(run)


def changed_count_unticks(run):
    """Make 2 doubles every count: a ticked row shows unticked with what its count was, and Make 1 ticks it again."""
    fresh_guide(run)
    key = tick_by_click(run, 0)
    count = run.js(CUT_COUNT, key)
    make(run, 2)
    doubled = ticks(run)
    make(run, 1)
    back = ticks(run)
    row = lambda guide: next((b for b in guide["boxes"] if b["row"] == key), None)
    run.check("guide_ticks: a ticked row whose count changes shows unticked, says what it was, and is ticked again when the count comes back",
              row(doubled) is not None and not row(doubled)["checked"] and row(doubled)["detail"].endswith(f"(count changed: was {count})")
              and doubled["clear"] and doubled["cutDone"] == {key: count} and row(back)["checked"] and "count changed" not in row(back)["detail"],
              doubled=doubled, back=back, count=count)


def clear_ticks_asks_first(run):
    fresh_guide(run)
    keys = [tick_by_click(run, 0), tick_by_click(run, 1)]
    run.page.click(CLEAR_TICKS)
    run.wait_until(f"() => !!document.querySelector('{CONFIRM}')")
    question = run.js(CONFIRM_TEXT)
    run.page.click(CONFIRM + " [value=no]")
    run.wait_until(CONFIRM_CLOSED)
    kept = ticks(run)
    run.page.click(CLEAR_TICKS)
    run.wait_until(f"() => !!document.querySelector('{CONFIRM}')")
    run.page.click(CONFIRM + " [value=yes]")
    run.wait_until(NO_TICKS)
    cleared = ticks(run)
    run.check("guide_ticks: Clear ticks asks first; Cancel keeps the ticks, OK clears them and the first tick box has the focus",
              question == "Clear 2 saved ticks in this guide?" and set(kept["cutDone"]) == set(keys)
              and kept["boxes"][0]["checked"] and cleared["cutDone"] == {} and not any(b["checked"] for b in cleared["boxes"])
              and not cleared["clear"] and cleared["boxes"][0]["focused"],
              question=question, kept=kept, cleared=cleared)


def clear_ticks_keeps_other_methods(run):
    """Tick one triangle row each way, clear only the cut-first row, then reopen and switch back to Sew first."""
    def unique_row(guide, other):
        other_keys = {box["row"] for box in other["boxes"]}
        return next(i for i, box in enumerate(guide["boxes"]) if box["row"] not in other_keys)

    cut = fresh_guide(run)
    choose(run, TRIANGLES, SEW)
    sewn = ticks(run)
    kept = tick_by_click(run, unique_row(sewn, cut))
    count = run.js(CUT_COUNT, kept)
    choose(run, TRIANGLES, CUT)
    removed = tick_by_click(run, unique_row(cut, sewn))
    run.page.click(CLEAR_TICKS)
    run.wait_until(f"() => !!document.querySelector('{CONFIRM}')")
    question = run.js(CONFIRM_TEXT)
    run.page.click(CONFIRM + " [value=yes]")
    run.wait_until(TICK_GONE, arg=removed)
    cleared = ticks(run)
    stored = run.save_and_reopen()
    open_guide(run)
    reopened = ticks(run)
    choose(run, TRIANGLES, SEW)
    back = ticks(run)
    run.check("guide_ticks: Clear ticks preserves the other method's row through reload and switching back",
              question == "Clear 1 of 2 saved ticks in this guide? Rows outside this guide keep their ticks."
              and stored["ok"] and cleared["cutDone"] == reopened["cutDone"] == back["cutDone"] == {kept: count}
              and not cleared["clear"] and not reopened["clear"] and reopened["progress"] == rows_cut(0, len(cut["boxes"]))
              and [box["row"] for box in back["boxes"] if box["checked"]] == [kept] and back["clear"],
              question=question, cleared=cleared, reopened=reopened, back=back)
    choose(run, TRIANGLES, CUT)


def tick_while_locked(run):
    if run.js(GUIDE_OPEN):
        close_guide(run)
    run.click("#btn-lock")
    run.wait_until(LOCKED_IS, arg=True)
    try:
        fresh_guide(run)
        tick_by_click(run, 0)
        after = ticks(run)
    finally:
        close_guide(run)
        run.click("#btn-lock")
        run.wait_until(LOCKED_IS, arg=False)
    run.check("guide_ticks: a row can be ticked while the layout is locked", after["boxes"][0]["checked"] and len(after["cutDone"]) == 1, after=after)


def ticks_in_the_print_area(run):
    fresh_guide(run)
    tick_by_click(run, 0)
    n = len(ticks(run)["boxes"])
    try:
        run.js("() => window.dispatchEvent(new Event('beforeprint'))")
        printed = run.js(PRINTED_TICKS)
    finally:
        run.js("() => window.dispatchEvent(new Event('afterprint'))")
    run.check("guide_ticks: on paper a ticked row prints ✓ in its box, the others an empty box, with the count and no controls",
              printed["ticks"] == ["cg-tick:✓"] + ["cg-tick:"] * (n - 1) and printed["progress"] == rows_cut(1, n) and printed["controls"] == 0,
              printed=printed)


def sample_clears_ticks_and_binding(run):
    """A ticked row and a binding fabric chosen; the quilt emptied and the same sample laid again: no row is ticked, the
    list reads Not chosen, the amount on hand is still there, and the sample's next-step notice shows."""
    fresh_guide(run)
    fabric = run.js("() => document.querySelector('#cutting-page [data-have]').dataset.have")
    run.page.locator(BOX).nth(0).click()
    run.page.keyboard.type("3")
    press(run, "Tab")
    saved(run, fabric, 3)
    tick_by_click(run, 0)
    navy = run.js(FABRIC_ID, "Navy")
    run.page.locator(BINDING_LIST).select_option(navy)
    run.wait_until("(id) => Q.store.state.quilt.bindingFabricId === id", arg=navy)
    close_guide(run)
    empty_quilt(run)
    lay(run, CHURN_DASH)
    notice = run.notice()
    quilt = run.js("() => { const q = Q.store.state.quilt; return { cutDone: 'cutDone' in q, binding: 'bindingFabricId' in q, onHand: q.onHand || {} }; }")
    read_guide(run)
    after = ticks(run)
    listed = run.js(f"() => document.querySelector('{BINDING_LIST}').value")
    run.check("guide_ticks: a sample laid again after select all and Delete starts with no ticks and no binding fabric, "
              "keeps the amount on hand and shows its next-step notice",
              not quilt["cutDone"] and not quilt["binding"] and quilt["onHand"].get(fabric) == {"amount": 3, "unit": "yard"}
              and after["boxes"] and not any(b["checked"] for b in after["boxes"]) and listed == "" and after["have"] == "3"
              and notice == added_notice(CHURN_DASH),
              quilt=quilt, after=after, listed=listed, notice=notice)
    close_guide(run)


def run_guide_ticks(run):
    run.open_app()
    lay(run, CHURN_DASH)
    tick_a_row(run)
    space_ticks_and_keeps_focus(run)
    type_then_click_a_tick_box(run)
    ticks_survive_reload(run)
    changed_count_unticks(run)
    clear_ticks_asks_first(run)
    clear_ticks_keeps_other_methods(run)
    tick_while_locked(run)
    ticks_in_the_print_area(run)
    sample_clears_ticks_and_binding(run)


def run(run):
    run.isolated_groups(run_guide_strips, run_guide_templates, run_guide_ticks)
