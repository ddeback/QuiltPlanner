"""Section sample: the "Pick a sample quilt" button on an empty quilt opens the sample quilts picker, thirteen cards in a
dialog; choosing a card lays that sample in one undo step, and leaves the canvas under the hidden button alone.

The checks run in the order of a first visit, each one starting from the state the one before left: a fresh app, the
picker opened and closed, a double click (and at phone width a double tap, in a touch context of its own) on the
button, choosing Rail Fence, the canvas under the hidden button, the cutting guide, undo and redo, an earlier undo step,
double clicks on cards, a script's click straight after a choice, the keyboard, the notice that gives the next step (its
text, the quilt fitted below it and fitted there again by Fit and the 0 key, its Fabrics and Cutting guide buttons, and
its closing when a fabric is applied or the sample undone), every sample in turn, the quilter's own fabric and shape, a
quilt's own name, a reload; the locked layout last, in a context of its own so nothing stored is loaded. Clicks go
through run.click, so on a phone they reach the control as a quilter does.

After a pointer chooses a card the picker stops presses for 500 ms (the rest of a double click lands on the canvas the
closed dialog uncovered), so a step that presses again after choosing waits that out first (after_pointer_stop).

A laid sample shows a notice that stays, giving the next step (Fabrics, Cutting guide) until the pieces are edited; the
quilt is fitted below it, and so is every later fit the Fit button or the 0 key asks for while it shows.
"""

import base64
import pathlib
import time
from collections import namedtuple

from guide import GUIDE_OPEN, close_guide
from page_state import (CANVAS, LOCKED_IS, NAME_IS, NOTICE_AND_QUILT, PIECE_COUNT_IS, SHAPE_DIALOG_CLOSED,
                        SHAPE_DIALOG_OPEN, SNAPSHOT, TOAST_IS)
from canvas_driver import SELECTION, VIEW
from sections.controls import names_of
from sections.editing import click_library_shape, press
from sections.fabric import PHOTO
from sections.panel import type_into
from sections.shapes import LOCK_TOAST

NAME = "sample"

OUT = pathlib.Path(__file__).resolve().parents[1] / "out"  # the suite's own output folder (run.py writes there too)

BUTTON = "#btn-sample"
DIALOG = "#sample-dialog"
BUTTON_TEXT = "Pick a sample quilt"
DIALOG_NAME = "Sample quilts"
UNTITLED = "Untitled quilt"
POINTER_STOP_MS = 500
NOTICE_GAP = 8  # px kept clear between the notice's column and the quilt fitted under it

Sample = namedtuple("Sample", "file name line facts quilt pieces")
# The thirteen samples in list order, as samples/index.json gives them.
SAMPLES = [
    Sample("patchwork-squares", "Patchwork squares", "A good first quilt: squares only.",
           "36″ × 45″ · 80 pieces", [36, 45], 80),
    Sample("nine-patch", "Nine Patch", "Squares only: nine make a block.", "36″ × 48″ · 60 pieces", [36, 48], 60),
    Sample("rail-fence", "Rail Fence", "Strips only, and no seams to match between blocks.",
           "36″ × 48″ · 144 pieces", [36, 48], 144),
    Sample("log-cabin", "Log Cabin", "Strips sewn round a square: nothing to match.",
           "36″ × 48″ · 108 pieces", [36, 48], 108),
    Sample("half-log-cabin", "Half Log Cabin", "Turned half log cabins: strips build four nested squares.",
           "40″ × 40″ · 144 pieces", [40, 40], 144),
    Sample("pinwheel", "Pinwheel", "Triangles only: four half-square triangles spin into a pinwheel.",
           "40″ × 40″ · 128 pieces", [40, 40], 128),
    Sample("churn-dash", "Churn Dash", "Adds triangles: two triangles make a square.",
           "36″ × 36″ · 153 pieces", [36, 36], 153),
    Sample("sawtooth-star", "Sawtooth Star", "Adds flying geese: one big triangle with two small ones.",
           "36″ × 36″ · 153 pieces", [36, 36], 153),
    Sample("hunters-star", "Hunter's Star", "Two colours, turned blocks: squares and triangles form eight-point stars.",
           "48″ × 48″ · 384 pieces", [48, 48], 384),
    Sample("ohio-star", "Ohio Star", "Harder: four triangles meet in the middle of a square.",
           "36″ × 36″ · 189 pieces", [36, 36], 189),
    Sample("card-trick", "Card Trick", "Four overlapping cards: mixes half- and quarter-square triangles.",
           "48″ × 48″ · 384 pieces", [48, 48], 384),
    Sample("irish-chain-on-point", "Irish Chain On Point", "Blocks turned on point, with setting triangles along the edges.",
           "about 42⅜″ × about 42⅜″ · 241 pieces", [42.4264, 42.4264], 241),
    Sample("tumbling-blocks", "Tumbling Blocks", "Hard, not a first quilt: three seams meet at a point.",
           "about 34⅝″ × 36″ · 377 pieces", [34.641, 36], 377),
]
BY_FILE = {s.file: s for s in SAMPLES}
PATCHWORK, NINE_PATCH, RAIL_FENCE = BY_FILE["patchwork-squares"], BY_FILE["nine-patch"], BY_FILE["rail-fence"]
LOG_CABIN, CHURN_DASH, TUMBLING = BY_FILE["log-cabin"], BY_FILE["churn-dash"], BY_FILE["tumbling-blocks"]

RAIL_FENCE_ROW = "48 rectangles, cut 6½″ × 2½″"
RUST_ROW = "120 diamonds (60°), finish 2″ on each side"
HALF_DIAMOND_ROW = "18 half diamonds (from a 60° diamond), finish 2″ on the short sides"
STRIP_TRIMS = ("trim each strip to 2.2321″", "trim each strip to 1.5387″", "trim each strip to 2.4821″")
TEMPLATE_LINE = "4 pieces need a template (Quarter diamond): print it at full size with Print templates"

DIALOG_OPEN = "() => !!document.querySelector('#sample-dialog[open]')"
# Open, and its opening animation (css/styles.css, .modal[open]) over, so it is measured and pictured at its full size.
DIALOG_SETTLED = """() => { const d = document.querySelector('#sample-dialog');
  return d.open && d.getAnimations().length === 0; }"""
NO_DIALOG_OPEN = "() => !document.querySelector('dialog[open]')"
FABRIC_COUNT_IS = "(n) => Q.store.state.fabrics.length === n"
OPEN_SHEET = "() => document.body.dataset.sheet || ''"
# New quilt confirmed: an empty quilt with no undo step and no dialog left open.
NEW_QUILT_OPENED = """() => Q.store.state.pieces.length === 0 && !Q.store.canUndo()
  && !document.querySelector('dialog[open]')"""
FOCUS_ON_FIRST_CARD = "() => document.activeElement === document.querySelector('#sample-dialog .sample-card')"
FOCUS_ON_BUTTON = "() => document.activeElement === document.querySelector('#btn-sample')"
LIBRARY_IDS = """() => ({ fabrics: Q.store.state.fabrics.map((f) => f.id), shapes: Q.store.state.shapes.map((s) => s.id),
  fabricItems: document.querySelectorAll('#fabric-library .fabric-item').length,
  shapeItems: document.querySelectorAll('#shape-library .shape-item').length })"""

# The button as a quilter meets it: what it says, whether it is enabled, whether it is the last thing in the hint, and
# whether a press at its middle reaches it (nothing covers it: not the bottom bar of a phone, not the canvas).
BUTTON_FACTS = """() => { const b = document.querySelector('#btn-sample'), hint = document.querySelector('#empty-hint');
  if (!b) return null;
  const r = b.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return { text: b.textContent.trim(), disabled: b.disabled, last: hint.lastElementChild === b,
    reached: hit === b, hintHidden: hint.classList.contains('hidden') }; }"""
BUTTON_MIDDLE = """() => { const r = document.querySelector('#btn-sample').getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2]; }"""

# A script's focus() on the button, which must leave the focus where it was.
FOCUS_ATTEMPT = """() => { const b = document.querySelector('#btn-sample'), was = document.activeElement;
  b.focus();
  return { disabled: b.disabled, stayed: document.activeElement === was && was !== b }; }"""
ON_CANVAS = "() => document.activeElement === document.querySelector('#stage .quilt-canvas')"

# The open picker: its list, each card's file, texts and picture, where the focus is, and how the cards are laid out.
PICKER = """() => { const d = document.querySelector('#sample-dialog');
  if (!d) return null;
  const list = d.querySelector('#sample-cards'), cards = [...d.querySelectorAll('.sample-card')];
  const text = (card, part) => { const el = card.querySelector(part); return el ? el.textContent : null; };
  return { open: d.open, list: list ? list.tagName : null,
    items: list ? [...list.children].filter((li) => li.tagName === 'LI' && li.querySelector('button.sample-card')).length : 0,
    cards: cards.map((c) => { const svg = c.querySelector('.sample-picture svg');
      return { file: c.dataset.sample, name: text(c, '.sample-name'), facts: text(c, '.sample-facts'), line: text(c, '.sample-line'),
        hidden: svg && svg.getAttribute('aria-hidden'), width: svg ? Math.round(svg.getBoundingClientRect().width) : 0,
        polygons: svg ? svg.querySelectorAll('polygon').length : 0 }; }),
    focusFirst: !!cards.length && document.activeElement === cards[0],
    columns: new Set(cards.map((c) => Math.round(c.getBoundingClientRect().left))).size,
    width: Math.round(d.getBoundingClientRect().width) }; }"""

# The first six cards wholly inside the picker's body, as it shows without scrolling.
SIX_CARDS_SHOWN = """() => { const body = document.querySelector('#sample-dialog .modal-body'), b = body.getBoundingClientRect();
  const cards = [...body.querySelectorAll('.sample-card')];
  const inside = (r) => r.top >= b.top && r.bottom <= b.bottom && r.left >= b.left && r.right <= b.right;
  return { columns: new Set(cards.map((c) => Math.round(c.getBoundingClientRect().left))).size,
    inside: cards.slice(0, 6).filter((c) => inside(c.getBoundingClientRect())).length,
    scrollTop: body.scrollTop, body: [Math.round(b.width), Math.round(b.height)] }; }"""

# The whole quilt is inside the stage, centred across, and below the notes column (with a gap under it) with the same room
# above and below in the stage's height under the column.
FITTED = """(gap) => { const v = Q.editor.view, stage = document.querySelector('#stage'), q = Q.store.state.quilt;
  const under = document.querySelector('.stage-notes').getBoundingClientRect().bottom
    - stage.getBoundingClientRect().top + gap;
  const left = -v.x * v.scale, right = (q.width - v.x) * v.scale, top = -v.y * v.scale, bottom = (q.height - v.y) * v.scale;
  return left >= 0 && top >= under && right <= stage.clientWidth && bottom <= stage.clientHeight
    && Math.abs(left - (stage.clientWidth - right)) < 1 && Math.abs((top - under) - (stage.clientHeight - bottom)) < 1; }"""


# Whether the notice is clear of the float bar, and each of its buttons, whether a press at its middle reaches it.
NOTICE_FACTS = """() => { const rect = (el) => el.getBoundingClientRect();
  const notice = rect(document.querySelector('#notice')), bar = rect(document.querySelector('.float-bar'));
  const buttons = [...document.querySelectorAll('#notice button')].map((b) => { const r = rect(b);
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { name: b.textContent.trim() || b.getAttribute('aria-label'), reached: b.contains(hit) }; });
  return { apart: notice.bottom <= bar.top || bar.bottom <= notice.top || notice.right <= bar.left || bar.right <= notice.left,
    buttons }; }"""

# Whether the Fabrics pane is in view: showing, and (where the side panels are bottom sheets) in the open sheet.
FABRICS_IN_VIEW = """() => { const pane = document.querySelector('[data-side-pane=fabrics]');
  return { pane: !pane.hidden, tab: document.querySelector('[data-side-tab=fabrics]').classList.contains('active'),
    sheetsOnly: matchMedia('(max-width: 760px)').matches, sheet: document.body.dataset.sheet || '' }; }"""

# fit() as the sample picker's afterLaid calls it, and as the Fit button's click does: the view after each call, as JSON.
FIT_OPTIONS = """() => { const views = {}, fit = (name, ...args) => { Q.editor.fit(...args); views[name] = Q.editor.view; };
  fit('plain'); fit('clear', { top: 100 }); fit('event', new MouseEvent('click')); fit('string', { top: '100' });
  fit('noRoom', { top: 5000 }); fit('plainAgain');
  const quiltTop = (v) => -v.y * v.scale, quiltBottom = (v) => (Q.store.state.quilt.height - v.y) * v.scale;
  const stage = document.querySelector('#stage');
  return { views, clearTop: quiltTop(views.clear), clearBottom: quiltBottom(views.clear), stageHeight: stage.clientHeight }; }"""

# A pointer's click (detail 1) on the notice's first button.
POINTER_CLICK_ON_FIRST_ACTION = """() => { const b = document.querySelector('#notice button.btn');
  if (!b) throw new Error('No action on the sample notice');
  return b.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })); }"""

# Where the hidden button sits, and whether the canvas (inside #stage) is what a press there reaches.
UNDER_BUTTON = """() => { const r = document.querySelector('#btn-sample').getBoundingClientRect();
  const point = [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)];
  const hit = document.elementFromPoint(...point);
  return { point, inStage: !!(hit && hit.closest('#stage')) }; }"""

# What the open cutting guide says: its warning marks (a check, or a ⚠ beside a fabric) and its text on one line.
GUIDE = """() => { const page = document.querySelector('#cutting-page');
  return { warnChecks: page.querySelectorAll('.cg-check.warn').length, warnMarks: page.querySelectorAll('.cg-warn').length,
    infoChecks: page.querySelectorAll('.cg-check:not(.warn)').length, text: page.textContent.replace(/\\s+/g, ' ') }; }"""

# The toast as a quilter sees it: its text, and whether it is showing (it takes no pointer, so it is read by its class).
TOAST = """() => { const t = document.querySelector('#toast'); return { text: t.textContent, shown: t.classList.contains('show') }; }"""

# Inside the stop on presses: a pointer's click (detail 1) on Zoom out, then a script's .click() (detail 0, as the
# Ctrl+S and Ctrl+P shortcuts press their buttons) on Zoom in, read back by the view's scale. Zoom makes no undo step.
CLICKS_IN_STOP = """() => { const scale = () => Q.editor.view.scale, before = scale();
  const pointerClick = new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 });
  document.querySelector('#btn-zoom-out').dispatchEvent(pointerClick);
  const afterPointer = scale();
  document.querySelector('#btn-zoom-in').click();
  return { before, afterPointer, afterScript: scale() }; }"""


def card(sample):
    return f'{DIALOG} .sample-card[data-sample="{sample.file}"]'


def added_notice(sample):
    return f"{sample.name} added. To make it yours, select a piece, then choose a fabric in Fabrics."


def counts(state):
    return {"pieces": state["pieces"], "fabrics": state["fabrics"], "shapes": len(state["shapes"]),
            "quilt": state["quilt"]}


def after_pointer_stop(run):
    """Waits out the picker's stop on presses after a pointer chose a card."""
    run.page.wait_for_timeout(POINTER_STOP_MS + 100)


def open_picker(run):
    run.click(BUTTON)
    run.wait_until(DIALOG_OPEN)


def click_card(run, sample):
    """Clicks the sample's card in the open picker and waits until the quilt holds its pieces."""
    run.page.click(card(sample))
    run.wait_until(PIECE_COUNT_IS, arg=sample.pieces)


def lay(run, sample):
    """Opens the picker, chooses the sample, and waits out the stop on presses that follows."""
    open_picker(run)
    click_card(run, sample)
    after_pointer_stop(run)


def undo(run):
    """Ctrl+Z, and waits until the quilt has no pieces."""
    press(run, "Control+z")
    run.wait_until(PIECE_COUNT_IS, arg=0)


def empty_quilt(run):
    """Select all and Delete from the canvas, and waits until the quilt has no pieces."""
    run.page.focus(CANVAS)
    press(run, "Control+a")
    press(run, "Delete")
    run.wait_until(PIECE_COUNT_IS, arg=0)


def new_quilt(run):
    """New quilt, confirmed, as a quilter starts one (at phone width through the More menu)."""
    run.click("#btn-new")
    run.page.click("dialog.modal-sm[open] [value=yes]")
    run.wait_until(NEW_QUILT_OPENED)


def guide_facts(run):
    """Opens the cutting guide, reads it, and closes it."""
    run.click("#btn-cutting")
    run.page.wait_for_selector("#cutting-dialog[open]")
    guide = run.js(GUIDE)
    close_guide(run)
    return guide


def show_shapes(run):
    """The Shapes tab, which later steps use, and no sheet over the canvas."""
    run.click("[data-side-tab=shapes]")
    run.close_sheet()


def press_next_step(run, name):
    """Presses the notice's button of that name with the pointer, as a quilter does. Without such a button it presses
    nothing, and the check that follows fails."""
    button = run.page.locator("#notice").get_by_role("button", name=name, exact=True)
    if button.count() == 1:
        button.click()


def accessible_cards(cdp):
    """Each card's accessible name and description, as Chromium's accessibility tree gives them."""
    root = cdp.send("DOM.getDocument", {"depth": 0})["root"]["nodeId"]
    node_ids = cdp.send("DOM.querySelectorAll", {"nodeId": root, "selector": f"{DIALOG} .sample-card"})["nodeIds"]
    found = []
    for node_id in node_ids:
        nodes = cdp.send("Accessibility.getPartialAXTree", {"nodeId": node_id, "fetchRelatives": False})["nodes"]
        node = nodes[0] if nodes else {}
        found.append({"name": node.get("name", {}).get("value", ""),
                      "description": node.get("description", {}).get("value", "")})
    return found


# ------------------------------------------------------------ a fresh app and the picker

def fresh_app(run):
    """Opens the app on an empty quilt and checks what it offers. Returns how it started: its counts, snapshot and view."""
    run.open_app()
    facts = run.js(BUTTON_FACTS)
    run.check("sample: an empty quilt offers a button, enabled and reachable, last in the hint, saying “Pick a sample quilt”",
              facts is not None and facts["text"] == BUTTON_TEXT and not facts["disabled"] and facts["last"]
              and facts["reached"] and not facts["hintHidden"], facts=facts)
    if facts is None:
        raise AssertionError(f"{BUTTON} is not on the page")
    return {"counts": counts(run.state()), "snapshot": run.js(SNAPSHOT), "view": run.js(VIEW)}


def picker_opens(run):
    """A click opens the picker: its name, its thirteen cards in order, their pictures, names and descriptions, the focus
    on the first card and the columns. Leaves a screenshot of it in the suite's output folder, then closes it."""
    run.click(BUTTON)
    if not run.js(f"() => !!document.querySelector('{DIALOG}')"):
        run.check("sample: a click opens the sample quilts picker", False, dialog=None)
        raise AssertionError(f"{DIALOG} is not on the page")
    run.wait_until(DIALOG_SETTLED)
    picker = run.js(PICKER)
    cdp = run.context.new_cdp_session(run.page)
    cdp.send("Accessibility.enable")
    dialog_name = [d["name"] for d in names_of(run, cdp, DIALOG)]
    named = accessible_cards(cdp)
    want = [{"file": s.file, "name": s.name, "facts": s.facts, "line": s.line} for s in SAMPLES]
    got = [{k: c[k] for k in ("file", "name", "facts", "line")} for c in picker["cards"]]
    pictures = [{"file": c["file"], "hidden": c["hidden"], "width": c["width"], "polygons": c["polygons"]}
                for c in picker["cards"]]
    run.check("sample: a click opens the picker “Sample quilts”, a list of the thirteen samples in order with their names, "
              "facts and lines, the focus on the first",
              picker["open"] and dialog_name == [DIALOG_NAME] and picker["list"] == "OL" and picker["items"] == len(SAMPLES)
              and got == want and picker["focusFirst"], dialog_name=dialog_name, picker=picker)
    run.check("sample: each card's picture is hidden from screen readers, wider than 60 px, one polygon per piece",
              len(pictures) == len(SAMPLES) and all(p["hidden"] == "true" and p["width"] > 60 for p in pictures)
              and [p["polygons"] for p in pictures] == [s.pieces for s in SAMPLES], pictures=pictures)
    run.check("sample: a card's name is the sample's name, and its description its facts and its line",
              named == [{"name": s.name, "description": f"{s.facts} {s.line}"} for s in SAMPLES], named=named)
    columns, width = (1, run.viewport["width"]) if run.phone_layout else (2, 720)
    run.check(f"sample: at {run.viewport['width']} px the picker is {width} px wide, its cards in {columns} "
              f"column{'s' if columns > 1 else ''}",
              picker["columns"] == columns and picker["width"] == width, columns=picker["columns"], width=picker["width"])
    OUT.mkdir(exist_ok=True)
    run.page.screenshot(path=str(OUT / f"sample-dialog-{run.viewport['width']}.png"))
    run.page.click(f"{DIALOG} [data-close]")
    run.wait_until(NO_DIALOG_OPEN)


def short_phone(run):
    """On a 390 × 760 phone, in a context of its own, the picker shows six cards in one column without scrolling."""
    main = run.page
    run.open_app(run.new_context(viewport={"width": 390, "height": 760}))
    open_picker(run)
    run.wait_until(DIALOG_SETTLED)
    shown = run.js(SIX_CARDS_SHOWN)
    run.check("sample: on a 390 × 760 phone the picker shows six cards, in one column, without scrolling",
              shown["columns"] == 1 and shown["inside"] == 6 and shown["scrollTop"] == 0, shown=shown)
    run.page.close()
    run.page = main


# ------------------------------------------------------------ a double click on the button, and choosing a card

def double_click_button(run):
    """The second click of a double click on the button lands on the picker it opened, and chooses nothing."""
    run.click(BUTTON, click_count=2)
    run.wait_until(DIALOG_OPEN)
    run.page.wait_for_timeout(300)  # a chosen sample would arrive within the double click, not after it
    opened, pieces = run.js(DIALOG_OPEN), run.state()["pieces"]
    run.check("sample: a double click on the button opens the picker and lays nothing",
              opened and pieces == 0, opened=opened, pieces=pieces)


def double_tap_button(run):
    """At phone width, in a touch context of its own: a double tap on the button opens the picker and lays nothing,
    and a later tap on a card still chooses."""
    main = run.page
    run.open_app(run.new_context(has_touch=True))
    middle = run.js(BUTTON_MIDDLE)
    # Supply real touch events with a known double-tap interval. Two separate
    # driver calls can otherwise arrive as two deliberate single taps.
    cdp = run.page.context.new_cdp_session(run.page)
    start = time.time() - 0.2
    run.js("() => { window.tapCounts = []; document.addEventListener('click', e => window.tapCounts.push(e.detail), true); }")
    try:
        for offset in (0, 0.12):
            point = {"x": middle[0], "y": middle[1], "id": 0}
            cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [point], "timestamp": start + offset})
            cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": [], "timestamp": start + offset + 0.03})
    finally:
        cdp.detach()
    counts = run.js("() => window.tapCounts")
    run.check("sample: Chromium registered a double tap", counts == [1, 2], counts=counts)
    run.wait_until(DIALOG_OPEN)
    run.page.wait_for_timeout(300)
    opened, pieces = run.js(DIALOG_OPEN), run.state()["pieces"]
    run.page.tap(card(RAIL_FENCE))
    run.wait_until(PIECE_COUNT_IS, arg=RAIL_FENCE.pieces)
    laid = run.state()["pieces"]
    run.check("sample: a double tap on the button opens the picker and lays nothing; a later tap on a card chooses",
              opened and pieces == 0 and laid == RAIL_FENCE.pieces, opened=opened, pieces=pieces, laid=laid)
    run.page.close()
    run.page = main


def choose_rail_fence(run, start):
    """A click on Rail Fence in the picker the double click left open. Returns the counts after it."""
    click_card(run, RAIL_FENCE)
    state, selection, toast = run.state(), run.js(SELECTION), run.js(TOAST)
    closed, on_canvas, name = run.js(NO_DIALOG_OPEN), run.js(ON_CANVAS), run.js("() => Q.store.state.name")
    notice = run.notice()
    run.check("sample: a later click on Rail Fence closes the picker and lays 144 pieces on a 36 × 48 quilt named "
              "Rail Fence, selects nothing, focuses the canvas and shows the next step as a notice, not a toast",
              closed and state["pieces"] == RAIL_FENCE.pieces and state["quilt"] == RAIL_FENCE.quilt and not selection
              and on_canvas and name == RAIL_FENCE.name and notice == added_notice(RAIL_FENCE)
              and RAIL_FENCE.name not in toast["text"] and state["canUndo"], closed=closed, state=counts(state),
              selection=selection, on_canvas=on_canvas, quilt_name=name, notice=notice, toast=toast)
    facts, attempt = run.js(BUTTON_FACTS), run.js(FOCUS_ATTEMPT)
    run.check("sample: the hint hides, and its button is disabled and cannot take the focus",
              facts["hintHidden"] and facts["disabled"] and attempt["disabled"] and attempt["stayed"],
              facts=facts, attempt=attempt)
    view, fitted = run.js(VIEW), run.js(FITTED, NOTICE_GAP)
    run.check("sample: the quilt is fitted to the screen, centred across and below the notice with the same room above "
              "and below", view != start["view"] and fitted, view=view, before=start["view"], fitted=fitted)
    after_pointer_stop(run)
    return counts(state)


# ------------------------------------------------------------ what the hidden button leaves alone

def canvas_under_button(run):
    under = run.js(UNDER_BUTTON)
    run.check("sample: where the hidden button sits, a press reaches the canvas", under["inStage"], under=under)
    run.page.mouse.click(*under["point"])
    run.wait_until("() => Q.editor.selection.size === 1")
    selection = run.js(SELECTION)
    run.check("sample: a click there selects a piece", len(selection) == 1, selection=selection)
    run.js("() => Q.editor.setSelection([])")


def cutting_guide(run):
    guide = guide_facts(run)
    run.check("sample: the cutting guide opens with no warning and Rail Fence's real sizes",
              guide["warnChecks"] == 0 and guide["warnMarks"] == 0 and RAIL_FENCE_ROW in guide["text"],
              warn_checks=guide["warnChecks"], warn_marks=guide["warnMarks"], info_checks=guide["infoChecks"],
              text=guide["text"][:600])


def fit_keeps_the_top_clear(run):
    """On the laid Rail Fence: fit({ top }) keeps that many pixels clear, and ignores what is not a room."""
    fit = run.js(FIT_OPTIONS)
    views, kept = fit["views"], fit["clearTop"] - 100
    run.check("sample: fit({ top: 100 }) keeps 100 px clear above the quilt and leaves the same room above and below it",
              views["clear"] != views["plain"] and kept > 0 and abs(kept - (fit["stageHeight"] - fit["clearBottom"])) < 1,
              fit=fit)
    run.check("sample: fit ignores a top that is not a number (a click's event, a string) and one that leaves no room",
              views["event"] == views["plain"] and views["string"] == views["plain"]
              and views["noRoom"] == views["plain"], views=views)


# ------------------------------------------------------------ undo and redo

def undo_and_redo(run, start):
    run.page.focus(CANVAS)
    undo(run)
    state, name = run.state(), run.js("() => Q.store.state.name")
    same = run.js(SNAPSHOT) == start["snapshot"]
    facts = run.js(BUTTON_FACTS)
    run.check("sample: Ctrl+Z takes it all back (pieces, size, fabrics, shapes, the name) and the button comes back",
              counts(state) == start["counts"] and same and name == UNTITLED and not facts["disabled"]
              and not facts["hintHidden"], state=counts(state), start=start["counts"], snapshot_same=same, quilt_name=name,
              facts=facts)
    press(run, "Control+y")
    run.wait_until(PIECE_COUNT_IS, arg=RAIL_FENCE.pieces)
    state, facts, name = run.state(), run.js(BUTTON_FACTS), run.js("() => Q.store.state.name")
    run.check("sample: Ctrl+Y brings Rail Fence back: its 144 pieces, its size and its name",
              state["pieces"] == RAIL_FENCE.pieces and state["quilt"] == RAIL_FENCE.quilt and name == RAIL_FENCE.name
              and facts["disabled"], state=counts(state), quilt_name=name, facts=facts)


def earlier_step_survives(run):
    """A piece added and deleted, then a sample laid: two Ctrl+Z bring the piece back."""
    undo(run)
    click_library_shape(run, 0)
    run.wait_until(PIECE_COUNT_IS, arg=1)
    run.close_sheet()
    empty_quilt(run)
    lay(run, PATCHWORK)
    undo(run)
    press(run, "Control+z")
    run.wait_until(PIECE_COUNT_IS, arg=1)
    pieces = run.state()["pieces"]
    run.check("sample: an earlier undo step survives laying a sample (two Ctrl+Z bring back a deleted piece)",
              pieces == 1, pieces=pieces)
    empty_quilt(run)


# ------------------------------------------------------------ double clicks on cards, and the keyboard

def double_click_card(run, sample):
    open_picker(run)
    run.page.dblclick(card(sample))
    run.wait_until(PIECE_COUNT_IS, arg=sample.pieces)
    after_pointer_stop(run)  # longer than a second quilt, a selection or a sheet would take to arrive
    pieces, selection, sheet, notice = run.state()["pieces"], run.js(SELECTION), run.js(OPEN_SHEET), run.notice()
    undo(run)
    after = run.state()["pieces"]
    run.check(f"sample: a double click on {sample.name} lays one quilt, selects nothing, opens no sheet, leaves its "
              "notice showing, and one Ctrl+Z takes it away",
              pieces == sample.pieces and not selection and sheet == "" and notice == added_notice(sample)
              and after == 0, pieces=pieces, selection=selection, sheet=sheet, notice=notice, after_undo=after)


def probe_during_choice(run, probe):
    """Run the second press in the same browser event, after the real card handler.
    A round trip through the driver may outlast the 500 ms double-click guard.
    """
    open_picker(run)
    run.js("""() => {
      document.getElementById('sample-cards').addEventListener('click', () => {
        window.choiceProbe = (""" + probe + """)();
      }, { once: true });
    }""")
    click_card(run, PATCHWORK)
    return run.js("() => { const result = window.choiceProbe; delete window.choiceProbe; return result; }")


def script_click_after_choice(run):
    """Straight after a mouse chooses a card, a script's click still presses its button; a pointer's is still stopped."""
    clicks = probe_during_choice(run, CLICKS_IN_STOP)
    run.check("sample: straight after a mouse choice, a click with detail 0 (a shortcut's or a script's) presses its "
              "button, and a pointer's click is still stopped",
              clicks["afterPointer"] == clicks["before"] and clicks["afterScript"] > clicks["before"], clicks=clicks)
    after_pointer_stop(run)
    undo(run)


def stray_press_on_notice(run):
    """Straight after a mouse chooses a card, a pointer's click on the notice's first button is stopped (the second
    press of a double click must not land on it); once the stop is over the same click presses it."""
    allowed = probe_during_choice(run, POINTER_CLICK_ON_FIRST_ACTION)
    stopped = {"notice": run.notice(), "fabrics": run.js(FABRICS_IN_VIEW)}
    after_pointer_stop(run)
    run.js(POINTER_CLICK_ON_FIRST_ACTION)
    pressed = {"notice": run.notice(), "fabrics": run.js(FABRICS_IN_VIEW)}
    run.check("sample: straight after a mouse choice a pointer's click on the notice's Fabrics button is stopped, and "
              "after the stop it presses the button",
              allowed is False and stopped["notice"] == added_notice(PATCHWORK) and not stopped["fabrics"]["tab"]
              and pressed["notice"] == "" and pressed["fabrics"]["tab"], stopped=stopped, pressed=pressed)
    show_shapes(run)
    undo(run)


def from_keyboard(run):
    run.page.focus(BUTTON)
    press(run, "Enter")
    run.wait_until(DIALOG_OPEN)
    opened, on_first = run.js(DIALOG_OPEN), run.js(FOCUS_ON_FIRST_CARD)
    run.check("sample: Enter on the focused button opens the picker with the focus on the first card",
              opened and on_first, opened=opened, on_first=on_first)
    press(run, "Escape")
    run.wait_until(NO_DIALOG_OPEN)
    on_button = run.js(FOCUS_ON_BUTTON)
    run.check("sample: Escape closes the picker and the focus is back on the button", on_button, on_button=on_button)

    # Held down, Enter repeats: the repeat arrives on the first card the opening focused.
    run.page.focus(BUTTON)
    run.page.keyboard.down("Enter")
    run.page.keyboard.down("Enter")
    run.page.keyboard.up("Enter")
    run.wait_until(DIALOG_OPEN)
    run.page.wait_for_timeout(300)
    opened, on_first, pieces = run.js(DIALOG_OPEN), run.js(FOCUS_ON_FIRST_CARD), run.state()["pieces"]
    run.check("sample: a held Enter on the button opens the picker and chooses nothing",
              opened and on_first and pieces == 0, opened=opened, on_first=on_first, pieces=pieces)

    press(run, "Enter")
    run.wait_until(PIECE_COUNT_IS, arg=PATCHWORK.pieces)
    closed, on_canvas = run.js(NO_DIALOG_OPEN), run.js(ON_CANVAS)
    run.check("sample: Enter on a card lays its sample and the focus goes to the canvas",
              closed and on_canvas and run.state()["pieces"] == PATCHWORK.pieces, closed=closed, on_canvas=on_canvas)
    undo(run)

    run.page.focus(BUTTON)
    press(run, "Enter")
    run.wait_until(DIALOG_OPEN)
    press(run, "Tab")
    press(run, "Space")
    run.wait_until(PIECE_COUNT_IS, arg=NINE_PATCH.pieces)
    closed, on_canvas = run.js(NO_DIALOG_OPEN), run.js(ON_CANVAS)
    run.check("sample: Space on a card (Tab to the second) lays its sample",
              closed and on_canvas and run.state()["pieces"] == NINE_PATCH.pieces, closed=closed, on_canvas=on_canvas)
    undo(run)


# ------------------------------------------------------------ the notice that gives the next step

def laid_shows_next_step(run):
    """Nine Patch laid on an empty quilt: the notice gives the next step, and no toast says so."""
    lay(run, NINE_PATCH)
    notice, toast = run.notice(), run.js(TOAST)
    run.check("sample: laying Nine Patch shows the notice “Nine Patch added. To make it yours, select a piece, then "
              "choose a fabric in Fabrics.” and no toast says so",
              notice == added_notice(NINE_PATCH) and NINE_PATCH.name not in toast["text"], notice=notice, toast=toast)


def fit_leaves_room_for_the_notice(run):
    edges, notice = run.js(NOTICE_AND_QUILT), run.notice()
    run.check("sample: the quilt's top edge on screen is below the notice's bottom edge",
              notice != "" and edges["quiltTop"] > edges["noticeBottom"], edges=edges, notice=notice)


def fit_and_0_keep_below_the_notice(run):
    """With the notice up, Fit and the 0 key fit the quilt below it as the laid sample was, each after a zoom in."""
    fitted = {}
    for name, refit in (("Fit", lambda: run.click("#btn-fit")), ("0", lambda: run.page.keyboard.press("0"))):
        run.js("() => Q.editor.zoomIn()")
        run.page.focus(CANVAS)
        refit()
        edges = run.js(NOTICE_AND_QUILT)
        fitted[name] = {"below": edges["quiltTop"] > edges["noticeBottom"], "centred": run.js(FITTED, NOTICE_GAP),
                        "edges": edges}
    notice = run.notice()
    run.check("sample: with the notice up, Fit and the 0 key put the quilt's top edge below the notice's bottom edge, "
              "centred in the room under it",
              notice == added_notice(NINE_PATCH) and all(f["below"] and f["centred"] for f in fitted.values()),
              fitted=fitted, notice=notice)


def next_step_clear_of_float_bar(run):
    facts = run.js(NOTICE_FACTS)
    names = [b["name"] for b in facts["buttons"]]
    run.check("sample: the notice has Fabrics, Cutting guide and Dismiss, each reached by a press at its middle, and is "
              "clear of the float bar",
              names == ["Fabrics", "Cutting guide", "Dismiss"] and all(b["reached"] for b in facts["buttons"])
              and facts["apart"], facts=facts)


def next_step_fabrics(run):
    press_next_step(run, "Fabrics")
    shown, notice = run.js(FABRICS_IN_VIEW), run.notice()
    run.check("sample: Fabrics in the notice shows the Fabrics pane (the Fabrics sheet where the panels are sheets) and "
              "closes the notice",
              shown["pane"] and shown["tab"] and (not shown["sheetsOnly"] or shown["sheet"] == "fabrics")
              and notice == "", shown=shown, notice=notice)
    show_shapes(run)
    undo(run)


def next_step_guide(run):
    lay(run, NINE_PATCH)
    press_next_step(run, "Cutting guide")
    opened = run.wait_until(GUIDE_OPEN)
    notice = run.notice()
    run.check("sample: Cutting guide in the notice opens the cutting guide and closes the notice",
              opened and notice == "", opened=opened, notice=notice)
    if opened:
        close_guide(run)
    undo(run)


def closes_when_a_fabric_is_applied(run):
    lay(run, NINE_PATCH)
    run.click("[data-side-tab=fabrics]")
    piece = run.js("() => { const id = Q.store.state.pieces[0].id; Q.editor.setSelection([id]); "
                   "return { id, fabric: Q.store.state.pieces[0].fabricId }; }")
    kept = run.notice()
    run.click("#fabric-library .fabric-item:not(.active)")
    run.wait_until("({ id, fabric }) => Q.store.state.pieces.find((p) => p.id === id).fabricId !== fabric", arg=piece)
    notice = run.notice()
    run.check("sample: the notice stays through opening Fabrics and selecting a piece, and closes when a fabric is applied",
              kept == added_notice(NINE_PATCH) and notice == "", kept=kept, notice=notice)
    show_shapes(run)
    empty_quilt(run)


def closes_on_undo(run):
    lay(run, NINE_PATCH)
    shown = run.notice()
    undo(run)
    notice = run.notice()
    run.check("sample: Ctrl+Z takes the sample away (0 pieces) and closes the notice",
              shown == added_notice(NINE_PATCH) and run.state()["pieces"] == 0 and notice == "", shown=shown, notice=notice)


def next_step(run):
    laid_shows_next_step(run)
    fit_leaves_room_for_the_notice(run)
    fit_and_0_keep_below_the_notice(run)
    next_step_clear_of_float_bar(run)
    next_step_fabrics(run)
    next_step_guide(run)
    closes_when_a_fabric_is_applied(run)
    closes_on_undo(run)


# ------------------------------------------------------------ every sample, twice; the quilter's own library and name

def every_sample(run):
    laid, guide = [], None
    for sample in SAMPLES:
        new_quilt(run)
        lay(run, sample)
        state = run.state()
        laid.append({"file": sample.file, "pieces": state["pieces"], "quilt": state["quilt"]})
        if sample is TUMBLING:
            guide = guide_facts(run)
    run.check("sample: every sample in turn lays its pieces on its size",
              laid == [{"file": s.file, "pieces": s.pieces, "quilt": s.quilt} for s in SAMPLES], laid=laid)
    run.check("sample: Tumbling Blocks' cutting guide opens with no warning, the real sizes, its half diamonds cut from"
              " strips and its template note",
              guide["warnChecks"] == 0 and guide["warnMarks"] == 0 and RUST_ROW in guide["text"]
              and HALF_DIAMOND_ROW in guide["text"] and TEMPLATE_LINE in guide["text"]
              and all(trim in guide["text"] for trim in STRIP_TRIMS) and "Centre target" in guide["text"],
              warn_checks=guide["warnChecks"], warn_marks=guide["warnMarks"],
              info_checks=guide["infoChecks"], text=guide["text"][:600])

    library = {k: v for k, v in counts(run.state()).items() if k in ("fabrics", "shapes")}
    again = []
    for sample in SAMPLES:
        new_quilt(run)
        lay(run, sample)
        state = counts(run.state())
        again.append({"file": sample.file, "fabrics": state["fabrics"], "shapes": state["shapes"]})
    run.check("sample: a second pass over the thirteen adds no fabric and no shape",
              all(a["fabrics"] == library["fabrics"] and a["shapes"] == library["shapes"] for a in again),
              library=library, again=again)

    empty_quilt(run)
    lay(run, TUMBLING)
    state = counts(run.state())
    run.check("sample: laying one again after select all and delete adds no fabric and no shape",
              state["fabrics"] == library["fabrics"] and state["shapes"] == library["shapes"], state=state,
              library=library)


def own_library(run):
    """A photo fabric and a shape the quilter adds before choosing stay in the library after."""
    new_quilt(run)
    fabrics = run.state()["fabrics"]
    photo = base64.b64decode(run.js(PHOTO))
    run.page.set_input_files("#fabric-input", files=[{"name": "My_print.png", "mimeType": "image/png", "buffer": photo}])
    run.wait_until(FABRIC_COUNT_IS, arg=fabrics + 1)
    run.click("#btn-new-shape")
    run.wait_until(SHAPE_DIALOG_OPEN)
    run.click("#shape-save")
    run.wait_until(SHAPE_DIALOG_CLOSED)
    run.close_sheet()
    own = run.js(LIBRARY_IDS)
    lay(run, LOG_CABIN)
    after = run.js(LIBRARY_IDS)
    mine = {"fabric": own["fabrics"][-1], "shape": own["shapes"][-1]}
    run.check("sample: the quilter's own photo fabric and shape, added before choosing, are in the library after",
              set(own["fabrics"]) <= set(after["fabrics"]) and set(own["shapes"]) <= set(after["shapes"])
              and after["fabricItems"] == len(after["fabrics"]) and after["shapeItems"] == len(after["shapes"]),
              mine=mine, before=own, after=after)


def kept_name(run):
    """A quilt renamed Mine and emptied keeps its name when a sample is laid."""
    type_into(run, "#project-name", "Mine")
    press(run, "Enter")
    run.wait_until(NAME_IS, arg="Mine")
    empty_quilt(run)
    lay(run, CHURN_DASH)
    name = run.js("() => Q.store.state.name")
    run.check("sample: a quilt renamed Mine and emptied keeps the name Mine", name == "Mine", quilt_name=name)


# ------------------------------------------------------------ a reload

def reload_app(run):
    saved = run.save_and_reopen()
    state, facts = run.state(), run.js(BUTTON_FACTS)
    run.check("sample: after a reload the pieces are there, the hint is hidden and the button is disabled",
              saved["ok"] and state["pieces"] == CHURN_DASH.pieces and state["quilt"] == CHURN_DASH.quilt
              and facts["hintHidden"] and facts["disabled"], saved=saved, state=counts(state), facts=facts)


# ------------------------------------------------------------ a locked layout

def locked(run):
    run.open_app(run.new_context())
    start = counts(run.state())
    run.click("#btn-lock")
    run.wait_until(LOCKED_IS, arg=True)
    run.click(BUTTON)
    run.wait_until(TOAST_IS, arg=LOCK_TOAST)
    state, facts, closed = run.state(), run.js(BUTTON_FACTS), run.js(NO_DIALOG_OPEN)
    run.check("sample: with the layout locked the click opens no picker, adds nothing and gives the lock toast",
              closed and counts(state) == start and not facts["disabled"] and not facts["hintHidden"],
              closed=closed, state=counts(state), start=start, facts=facts)
    run.click("#btn-lock")
    run.wait_until(LOCKED_IS, arg=False)
    lay(run, PATCHWORK)
    run.check("sample: after unlocking, the picker opens and lays a quilt", run.state()["pieces"] == PATCHWORK.pieces,
              state=counts(run.state()))


def run(run):
    start = fresh_app(run)
    picker_opens(run)
    if run.phone_layout:
        short_phone(run)
        double_tap_button(run)
    double_click_button(run)
    choose_rail_fence(run, start)
    canvas_under_button(run)
    cutting_guide(run)
    fit_keeps_the_top_clear(run)
    undo_and_redo(run, start)
    earlier_step_survives(run)
    double_click_card(run, PATCHWORK)
    double_click_card(run, TUMBLING)
    script_click_after_choice(run)
    stray_press_on_notice(run)
    from_keyboard(run)
    next_step(run)
    every_sample(run)
    own_library(run)
    kept_name(run)
    reload_app(run)
    locked(run)
