"""The cutting guide's Print templates, as a quilter meets it: shown when a template can be printed, the page it prints
measured in the PDF Chromium makes (one page, the 1″ test square 72 pt, the hexagon's cutting line at its true size, on
Letter and on A4), every template and line of words inside its page, every cutting line printed whole, Ctrl+P still
printing the guide, and Tips saying what Print templates does; Tumbling Blocks, laid from the picker, prints its quarter
diamond turned over too, with its grain arrow; the starting library's five template shapes fill two pages; and a
template as wide as the page prints its right edge whole.

Loads, through the store's quilt-file import, a quilt of three hexagons of side 2 (two in Cream, one in Navy), a quilt
of squares only, a quilt of the five shapes and a quilt of one hexagon 7.2499″ wide. Each print has window.print stubbed
to count its calls; page.pdf sends beforeprint and afterprint itself, so each PDF follows its own click and shows the
templates survive beforeprint."""

from common import pdf_page_count, pdf_paths
from sections.controls import close_guide
from sections.guide_buy import GUIDE_SETTLED
from sections.sample import TUMBLING, lay

NAME = "guide_templates"

BUTTON = "#cutting-templates"
# The quilt file a quilter opens, built from its shapes' types and params; pieces is a list of [shapeId, x, y, fabricId],
# x and y the piece's box centre.
LOAD_QUILT = """({ name, shapes, pieces }) => {
  const loose = pieces.map(([shapeId, x, y, fabricId], i) => ({ id: 'p' + i, shapeId, x, y, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId, fill: {} }));
  Q.store.importProjectFile(JSON.stringify({ app: 'quilt-designer', version: 2, name, quilt: { gridSize: 1 }, shapes,
    fabrics: [{ id: 'cream', name: 'Cream', kind: 'color', color: '#f4ecd8' }, { id: 'navy', name: 'Navy', kind: 'color', color: '#1f2a44' }],
    blocks: [], layout: { centre: { width: 36, height: 36, pieces: loose, grids: [] }, borders: [] }, order: loose.map((p) => p.id) })); }"""
HEXAGON_QUILT = {"name": "Hexagon check", "shapes": [{"id": "hex", "name": "Hexagon", "type": "hexagon", "params": {"side": 2}}],
                 "pieces": [["hex", 3, 3, "cream"], ["hex", 8, 3, "cream"], ["hex", 3, 8, "navy"]]}
SQUARES_QUILT = {"name": "Squares check", "shapes": [{"id": "sq", "name": "Square", "type": "square", "params": {"size": 3}}],
                 "pieces": [["sq", 2, 2, "cream"], ["sq", 6, 2, "navy"]]}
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
LOADED = "(name) => Q.store.state.name === name"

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
    run.wait_until(LOADED, arg=quilt["name"])


def open_guide(run):
    run.click("#btn-cutting")
    run.wait_until(GUIDE_SETTLED)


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
    painted = [p for page in pdf_paths(run.page.pdf(format="Letter")) for p in page]
    run.check("guide_templates: Tumbling Blocks prints its quarter diamond, 2 in A cut face up and 2 turned over, with its "
              "cutting line 209.89 × 121.18 pt, its grain arrow 8.64 × 43.2 pt and the 72 pt test square",
              all(line in captions for line in QUARTER_DIAMOND_CAPTION) and stroked(painted, QUARTER_DIAMOND_CUT_PT)
              and stroked(painted, QUARTER_DIAMOND_ARROW_PT) and stroked(painted, SQUARE_PT),
              captions=captions, stroked=[p for p in painted if p["op"] in STROKES])
    whole, rooms = cutting_lines_whole(painted, [QUARTER_DIAMOND_CUT_PT])
    run.check("guide_templates: Tumbling Blocks' cutting line prints whole", whole, rooms=rooms)
    close_guide(run)


def open_quilt(run, quilt):
    """A new page with window.print stubbed, the quilt loaded and the guide open."""
    run.open_app(run.new_context())
    run.js(STUB_PRINT)
    load(run, quilt)
    open_guide(run)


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


def run(run):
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
    five_shapes_fit_two_pages(run)
    wide_template_prints_its_right_edge(run)
