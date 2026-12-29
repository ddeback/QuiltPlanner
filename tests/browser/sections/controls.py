"""Section controls: every tooltip control has an accessible name, and the tooltip works from the keyboard.

Names are read the way a screen reader gets them: from Chromium's accessibility tree through CDP.
"""

from guide import GUIDE_CLOSED, GUIDE_OPEN, close_guide
from page_state import CAN_UNDO, CANVAS_FOCUSED, FOCUSED_ID, HELP_CLOSED, HELP_OPEN, LOCKED_IS, TOAST_IS
from sections.shapes import open_shapes_project, tile_scrolling

NAME = "controls"

# Every [data-tip] element in document order, in the order CDP's DOM.querySelectorAll returns them.
TIP_CONTROLS = """() => [...document.querySelectorAll('[data-tip]')].map((e) => ({
  key: e.id || e.dataset.act || e.dataset.rot || e.dataset.flip || e.className, tip: e.dataset.tip,
  visible: e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' }))"""

TOOLTIP = """() => { const t = document.querySelector('.tooltip');
  return { shown: t.classList.contains('show'), text: t.textContent, role: t.getAttribute('role') }; }"""
TOOLTIP_SAYS = "(text) => { const t = document.querySelector('.tooltip'); return t.classList.contains('show') && t.textContent === text; }"
TOOLTIP_HIDDEN = "() => !document.querySelector('.tooltip').classList.contains('show')"
SELECTED_FABRIC_SHOWN = "() => !!document.querySelector('#s-same-fabric')"
# The browser answers null when it cannot encode a canvas; the stub makes every picture fail that way.
PICTURES_FAIL = """() => { window.realToBlob = HTMLCanvasElement.prototype.toBlob;
  HTMLCanvasElement.prototype.toBlob = function (done) { done(null); }; }"""
PICTURES_WORK = "() => { HTMLCanvasElement.prototype.toBlob = window.realToBlob; }"

# The Border dialog speaks before the border exists, so it names the length by the quilt's side and the border's width.
BORDER_CORNERS = ("The corners are butted: each strip ends square against the next. To mitre them instead (a 45° seam at each corner), "
                  "cut every strip as long as its side of the quilt plus twice the border's width, plus 3″, and buy for that extra length.")
BORDER_DIALOG = """() => { const dialog = document.querySelector('#border-dialog'), hint = dialog.querySelector('.hint');
  return { open: dialog.open, hint: hint.textContent, shown: hint.getClientRects().length > 0 }; }"""
BORDER_CLOSED = "() => !document.querySelector('#border-dialog').open"

HANDBOOK = "https://github.com/ddeback/QuiltPlanner/wiki"
HANDBOOK_NAME = "Open the handbook"
# The link's attributes, and whether it is the dialog body's first link and comes before the shortcuts.
HANDBOOK_LINK = """() => { const body = document.querySelector('#help-dialog .modal-body');
  const a = body.querySelector('a'), list = body.querySelector('.shortcuts');
  if (!a) return null;
  const r = a.getBoundingClientRect();
  return { text: a.textContent.trim(), href: a.getAttribute('href'), target: a.getAttribute('target'), rel: a.getAttribute('rel') || '',
    beforeShortcuts: !!(list && (a.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING)),
    inView: r.width > 0 && r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth }; }"""
QUILT = "() => ({ url: location.href, pieces: Q.store.state.pieces.length })"

WORDS_HANDBOOK = HANDBOOK + "/Quilting-words"
WORDS_LINK_TEXT = "More in the handbook's Quilting words"
# The words Tips explains, in order. The page's own phrases from the cutting guide keep their lower case.
QUILTING_TERMS = [
    "Finished size", "Seam allowance", "Cut size", "Fabric width", "Strip", "Squaring", "Extra for waste", "Fat quarter",
    "Precut", "Charm pack", "Layer cake", "Jelly roll", "Backing", "Batting (wadding)", "Binding", "Butted corners",
    "Mitred corners", "Linked block", "On point", "Setting triangle", "cut with a template",
    "cut large and trim after sewing", "Strip width gauge", "reversed", "odd size", "spare", "joined",
    "what is left of a strip", "Sew first", "triangle square", "hourglass square", "flying goose", "stitch and flip",
    "trim to size", "Check before you cut", "Value"]
WORDS = """() => { const entries = [...document.querySelectorAll('#help-dialog dl.words > *')];
  const dts = entries.filter((e) => e.tagName === 'DT');
  const meaning = (term) => { const dt = dts.find((e) => e.textContent.trim() === term); return dt ? dt.nextElementSibling.textContent : null; };
  return { terms: dts.map((e) => e.textContent.trim()), cutSize: meaning('Cut size'),
    pieced: entries.filter((e) => /pieced/i.test(e.textContent)).length }; }"""
# Where the words sit in the dialog: after the touch tips, before the shortcuts, with the handbook's page linked between.
WORDS_LAYOUT = """(linkText) => { const body = document.querySelector('#help-dialog .modal-body');
  const after = (a, b) => !!(a && b && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING));
  const heading = body.querySelector('h3#help-words'), list = body.querySelector('dl.shortcuts.words');
  const link = [...body.querySelectorAll('a')].find((a) => a.textContent.trim() === linkText);
  const shortcuts = [...body.querySelectorAll('h3')].find((h) => h.textContent.trim() === 'Shortcuts');
  const keys = shortcuts && shortcuts.nextElementSibling;
  return { heading: heading && heading.textContent, link: link && { href: link.getAttribute('href'), target: link.getAttribute('target'),
      rel: link.getAttribute('rel') || '' },
    order: after(body.querySelector('.touch-tips'), heading) && after(heading, list) && after(list, link) && after(link, shortcuts),
    shortcutsList: !!(keys && keys.matches('dl.shortcuts:not(.words)') && keys.querySelector('kbd')) }; }"""
# Whether Tips is open over the guide (its box is what a point in its middle lands on), its heading Quilting words is in the
# body's view, and how far the body has scrolled.
TIPS_OVER_GUIDE = """() => { const tips = document.querySelector('#help-dialog'), body = tips.querySelector('.modal-body');
  const heading = tips.querySelector('#help-words');
  const t = tips.getBoundingClientRect(), b = body.getBoundingClientRect(), h = heading && heading.getBoundingClientRect();
  const topmost = document.elementFromPoint(t.left + t.width / 2, t.top + t.height / 2);
  return { tipsOpen: tips.open, guideOpen: document.querySelector('#cutting-dialog').open, onTop: !!(topmost && tips.contains(topmost)),
    inView: !!h && h.top >= b.top && h.bottom <= b.bottom, scrollTop: body.scrollTop }; }"""
OPENS_OVER_GUIDE = "controls: What the words mean opens Tips over the guide with Quilting words in view"
ESCAPE_BACK_TO_BUTTON = "controls: Escape closes Tips alone, the guide stays open and the focus is back on What the words mean"
OPENS_AT_THE_TOP = "controls: Tips opened with ? starts at its top, after the guide's button had scrolled it to Quilting words"
TIPS_SCROLL_TOP = "() => document.querySelector('#help-dialog .modal-body').scrollTop"
# The words button's display under print rules, and whether it exists at all.
WORDS_BUTTON_PRINTED = """() => { const b = document.querySelector('#cg-words');
  return b ? { printed: b.getClientRects().length > 0 } : null; }"""


def visible_names(run, cdp):
    """The accessible name Chromium gives each visible [data-tip] element: [{key, tip, name}]."""
    controls = run.js(TIP_CONTROLS)
    root = cdp.send("DOM.getDocument", {"depth": 0})["root"]["nodeId"]
    node_ids = cdp.send("DOM.querySelectorAll", {"nodeId": root, "selector": "[data-tip]"})["nodeIds"]
    named = []
    for control, node_id in zip(controls, node_ids):
        if not control["visible"]:
            continue
        nodes = cdp.send("Accessibility.getPartialAXTree", {"nodeId": node_id, "fetchRelatives": False})["nodes"]
        name = nodes[0].get("name", {}).get("value", "") if nodes else ""
        named.append({"key": control["key"], "tip": control["tip"], "name": name})
    return named


def names_of(run, cdp, selector):
    """The accessible name of each element matching `selector`, with its visible text and aria-pressed."""
    shown = run.js("""(sel) => [...document.querySelectorAll(sel)].map((e) => ({
      text: e.innerText.trim(), pressed: e.getAttribute('aria-pressed') }))""", selector)
    root = cdp.send("DOM.getDocument", {"depth": 0})["root"]["nodeId"]
    node_ids = cdp.send("DOM.querySelectorAll", {"nodeId": root, "selector": selector})["nodeIds"]
    for control, node_id in zip(shown, node_ids):
        nodes = cdp.send("Accessibility.getPartialAXTree", {"nodeId": node_id, "fetchRelatives": False})["nodes"]
        control["name"] = nodes[0].get("name", {}).get("value", "") if nodes else ""
    return shown


def controls_named(run, cdp):
    """Reads names with a piece selected (the inspector's fabric buttons), then hovering a library shape and a fabric,
    whose action buttons show only on hover. At phone width each panel is a sheet, opened as a quilter opens it."""
    run.js("() => Q.editor.setSelection(['sq0'])")
    run.wait_until(SELECTED_FABRIC_SHOWN)
    run.reach("#s-same-fabric")
    seen = visible_names(run, cdp)
    run.library_button(0, "edit")
    seen += [c for c in visible_names(run, cdp) if c["key"] in ("edit", "delete")]
    run.click("[data-side-tab=fabrics]")
    run.page.hover("#fabric-library .fabric-item >> nth=0")
    seen += [c for c in visible_names(run, cdp) if "edit" in c["key"].split()]
    run.click("[data-side-tab=shapes]")
    run.close_sheet()
    keys = {c["key"] for c in seen}
    unnamed = [c for c in seen if not c["name"].strip()]
    run.check("controls: every visible tooltip control has an accessible name (toolbar, zoom bar, inspector, libraries)",
              not unnamed and {"btn-undo", "s-same-fabric", "edit", "delete", "icon-btn xs edit"} <= keys,
              unnamed=unnamed, seen=seen)
    if run.phone_layout:
        # The phone layout hides the zoom readout (css/styles.css, max-width 760px), so this check has no control here.
        print("SKIP controls: the zoom readout keeps its visible text as its name (no #zoom-readout in the phone layout)")
    else:
        readout = next((c for c in seen if c["key"] == "zoom-readout"), None)
        run.check("controls: the zoom readout keeps its visible text as its name",
                  readout is not None and readout["name"] == run.js("() => document.querySelector('#zoom-readout').textContent"),
                  readout=readout)

    run.reach("#inspector [data-rot]")
    rotate = names_of(run, cdp, "#inspector [data-rot]")
    names = [r["name"] for r in rotate]
    run.check("controls: the four Rotate buttons have four different names, each holding its visible text",
              len(rotate) == 4 and len(set(names)) == 4 and all(r["text"] and r["text"] in r["name"] for r in rotate),
              rotate=rotate)

    run.close_sheet()
    run.page.set_viewport_size({"width": 900, "height": 800})
    try:
        cutting = names_of(run, cdp, "#btn-cutting")
    finally:
        run.page.set_viewport_size(run.viewport)
    run.check("controls: Cutting guide keeps its name at 900 px, where its label is hidden",
              [c["name"] for c in cutting] == ["Cutting guide"], cutting=cutting)

    before = names_of(run, cdp, "#btn-lock")
    run.click("#btn-lock")
    run.wait_until(LOCKED_IS, arg=True)
    locked = names_of(run, cdp, "#btn-lock")
    run.click("#btn-lock")
    run.wait_until(LOCKED_IS, arg=False)
    run.check("controls: the lock button keeps the name 'Lock the layout (L)' and aria-pressed carries its state",
              [b["name"] for b in before + locked] == ["Lock the layout (L)"] * 2
              and [b["pressed"] for b in before + locked] == ["false", "true"], before=before, locked=locked)


def keyboard_tooltip(run):
    """Tab to Undo shows its tooltip; Escape hides it and still reaches the app, which clears the selection."""
    # Keep the pointer off the Lock button left hovered by the previous check.
    run.page.mouse.move(0, 0)
    run.js("() => Q.editor.setSelection(['sq0'])")
    run.page.focus("#project-name")
    run.page.keyboard.press("Tab")
    focused = run.js(FOCUSED_ID)
    run.wait_until(TOOLTIP_SAYS, 2000, arg="Undo (Ctrl+Z)")
    shown = run.js(TOOLTIP)
    run.check("controls: tabbing to Undo shows its tooltip, which has role=tooltip",
              focused == "btn-undo" and shown["shown"] and shown["text"] == "Undo (Ctrl+Z)" and shown["role"] == "tooltip",
              focused=focused, tooltip=shown)
    run.page.keyboard.press("Escape")
    run.wait_until(TOOLTIP_HIDDEN, 2000)
    after = {"tooltip": run.js(TOOLTIP), "selection": run.js("() => Q.editor.selection.size"), "focused": run.js(FOCUSED_ID)}
    run.check("controls: Escape hides the keyboard tooltip and still reaches the app (the selection clears)",
              not after["tooltip"]["shown"] and after["selection"] == 0 and after["focused"] == "btn-undo", after=after)


def tooltip_leaves_with_its_control(run):
    """Review focus 3: a tooltip does not outlive its control (a library rebuild) or its focus (a dialog opening)."""
    run.page.mouse.move(0, 0)
    edit = run.library_button(0, "edit")  # at phone width this opens the Shapes sheet first
    edit.hover()
    hovered = run.wait_until(TOOLTIP_SAYS, 2000, arg="Edit shape")
    # Let the removal observer run, then inspect the old button before Chromium
    # can send a fresh pointerover to its replacement under the stationary mouse.
    after = edit.evaluate("""async button => {
        Q.store.undo();
        await Promise.resolve();
        return { removed: !button.isConnected, shown: document.querySelector('.tooltip').classList.contains('show') };
    }""")
    run.check("controls: a library rebuild hides the hovered Edit button's tooltip",
              hovered and after["removed"] and not after["shown"], after=after)

    run.close_sheet()
    if run.phone_layout:
        # The phone layout hides #btn-help (it moves to the More menu as a text item, with no tooltip), so this
        # keyboard-tooltip case has no control at this width.
        print("SKIP controls: help dialog hides Help's keyboard tooltip (no #btn-help in the phone layout)")
        return
    run.page.mouse.move(0, 0)
    run.page.focus("#btn-save")
    run.page.keyboard.press("Tab")
    shown = run.wait_until(TOOLTIP_SAYS, 2000, arg="Tips & shortcuts")
    run.page.keyboard.press("Enter")
    run.wait_until(HELP_OPEN)
    run.wait_until(TOOLTIP_HIDDEN, 2000)
    run.check("controls: opening the help dialog from Help hides Help's keyboard tooltip",
              shown and run.js(HELP_OPEN) and run.js(TOOLTIP_HIDDEN), tooltip=run.js(TOOLTIP))
    run.page.keyboard.press("Escape")
    run.wait_until(HELP_CLOSED)


def handbook_link(run):
    """Tips opens with a link to the handbook on the project wiki. Following it opens a new tab and leaves the quilt open.
    The wiki's address answers from a stub, so the suite never reaches GitHub."""
    run.context.route(HANDBOOK + "**", lambda route: route.fulfill(
        status=200, content_type="text/html", body="<!doctype html><title>Handbook</title>"))
    before = run.js(QUILT)
    run.click("#btn-help")  # at phone width: Tips in the More menu
    run.wait_until(HELP_OPEN)
    link = run.js(HANDBOOK_LINK)
    named = run.page.get_by_role("link", name=HANDBOOK_NAME).count() == 1
    run.check("controls: Tips opens with a link named 'Open the handbook' to the project wiki, in a new tab, above the shortcuts",
              named and link and link["href"] == HANDBOOK and link["target"] == "_blank" and "noopener" in link["rel"].split()
              and link["beforeShortcuts"] and link["inView"], link=link, named=named)
    if not (named and link):
        run.page.keyboard.press("Escape")
        run.wait_until(HELP_CLOSED)
        return
    with run.context.expect_page() as opened:
        run.page.get_by_role("link", name=HANDBOOK_NAME).click()
    tab = opened.value
    tab.wait_for_load_state()
    after = run.js(QUILT)
    run.check("controls: following the handbook link opens the wiki in a new tab and leaves the quilt open",
              tab.url.startswith(HANDBOOK) and tab is not run.page and after == before, tab=tab.url, before=before, after=after)
    tab.close()
    run.page.bring_to_front()
    run.page.keyboard.press("Escape")
    run.wait_until(HELP_CLOSED)


def help_charts_and_blocks(run):
    """Open each cutting table directly from Tips, without first opening the cutting guide."""
    before = run.js("() => Q.store.exportProjectFile()")
    run.click("#btn-help")
    run.wait_until(HELP_OPEN)
    steps = run.page.locator("#help-blocks ol li:visible").all_inner_texts()
    text = " ".join(" ".join(steps).split())
    run.check("controls: Tips explains copying a block, opening the other quilt in the same tab and pasting it",
              0 <= text.find("Copy to another quilt") < text.find("same tab") < text.find("Paste"), steps=steps)

    for unit, name in [("triangleSquares", "Half-square triangles"), ("geese", "Flying geese"),
                       ("hourglasses", "Hourglass squares"), ("setting", "On-point setting triangles")]:
        button = run.page.locator(f'#help-charts button[data-chart-unit="{unit}"]')
        button.click()
        table = run.page.get_by_role("table", name=name)
        run.check(f"controls: Tips opens the {name} table over Help with the guide closed",
                  run.js(HELP_OPEN) and run.js(GUIDE_CLOSED) and run.page.input_value("#chart-unit") == unit
                  and table.is_visible() and table.locator("tbody tr").count() > 1)
        run.page.select_option("#chart-seam", "0.375")
        try:
            run.js("() => window.dispatchEvent(new Event('beforeprint'))")
            matches = run.js("""() => document.querySelector('#chart-page table')
                .isEqualNode(document.querySelector('#print-area table'))""")
            run.check(f"controls: printing {name} from Tips uses the displayed cuts", matches)
        finally:
            run.js("() => window.dispatchEvent(new Event('afterprint'))")
        run.page.keyboard.press("Escape")
        run.wait_until("() => !document.querySelector('#chart-dialog').open")
        run.check(f"controls: Escape from {name} returns to its button in Tips",
                  run.js(HELP_OPEN) and button.evaluate("(b) => document.activeElement === b"))
    run.page.keyboard.press("Escape")
    run.wait_until(HELP_CLOSED)
    run.check("controls: browsing and changing seams in the reference tables leaves the quilt unchanged",
              run.js("() => Q.store.exportProjectFile()") == before)


def help_lists_quilting_words(run):
    """Tips explains the quilting words of QUILTING_TERMS after the touch tips and before the shortcuts, and links the
    handbook's page on them."""
    run.click("#btn-help")  # at phone width: Tips in the More menu
    run.wait_until(HELP_OPEN)
    words = run.js(WORDS)
    count = len(QUILTING_TERMS)
    run.check(f"controls: Tips lists the {count} quilting words in order, from Finished size to Value, with joined and not pieced, and Cut size names triangles",
              words["terms"] == QUILTING_TERMS and len(words["terms"]) == count and words["pieced"] == 0
              and "triangle" in (words["cutSize"] or "").lower(), terms=words["terms"], cutSize=words["cutSize"], pieced=words["pieced"])
    layout = run.js(WORDS_LAYOUT, WORDS_LINK_TEXT)
    link = layout["link"] or {}
    run.check("controls: Tips puts Quilting words after the touch tips, links the handbook's page in a new tab, then lists the shortcuts under Shortcuts",
              layout["heading"] == "Quilting words" and layout["order"] and link.get("href") == WORDS_HANDBOOK
              and link.get("target") == "_blank" and "noopener" in link.get("rel", "").split() and layout["shortcutsList"], layout=layout)
    run.page.keyboard.press("Escape")
    run.wait_until(HELP_CLOSED)


def guide_link_opens_words(run):
    """The cutting guide's What the words mean opens Tips over the guide at Quilting words; Escape closes Tips alone and
    returns to the button. The button is not printed."""
    run.click("#btn-cutting")
    run.wait_until(GUIDE_OPEN)
    printed = {}
    for media in ("print", "screen"):
        run.page.emulate_media(media=media)
        printed[media] = run.js(WORDS_BUTTON_PRINTED)
    run.page.emulate_media(media="null")
    run.check("controls: the cutting guide's What the words mean button shows on screen and is not printed",
              printed["screen"] is not None and printed["screen"]["printed"] and printed["print"] is not None and not printed["print"]["printed"],
              printed=printed)
    if printed["screen"] is None:  # no button: the checks below have nothing to press
        for name in (OPENS_OVER_GUIDE, ESCAPE_BACK_TO_BUTTON):
            run.check(name, False, reason="the cutting guide has no #cg-words button")
        close_guide(run)
        return
    run.page.click("#cg-words")
    run.wait_until(HELP_OPEN)
    opened = run.js(TIPS_OVER_GUIDE)
    run.check(OPENS_OVER_GUIDE,
              opened["tipsOpen"] and opened["guideOpen"] and opened["onTop"] and opened["inView"], opened=opened)
    run.page.keyboard.press("Escape")
    run.wait_until(HELP_CLOSED)
    after = run.js("() => ({ guideOpen: document.querySelector('#cutting-dialog').open, focused: document.activeElement.id })")
    run.check(ESCAPE_BACK_TO_BUTTON,
              after["guideOpen"] and after["focused"] == "cg-words", after=after)
    close_guide(run)


def help_opens_at_the_top(run):
    """Tips opened by the guide's button is scrolled to Quilting words; the ? button opens it again from the top."""
    run.click("#btn-cutting")
    run.wait_until(GUIDE_OPEN)
    if not run.js("() => !!document.querySelector('#cg-words')"):
        run.check(OPENS_AT_THE_TOP, False, reason="the cutting guide has no #cg-words button")
        close_guide(run)
        return
    run.page.click("#cg-words")
    run.wait_until(HELP_OPEN)
    scrolled = run.js(TIPS_SCROLL_TOP)
    run.page.keyboard.press("Escape")
    run.wait_until(HELP_CLOSED)
    close_guide(run)
    run.click("#btn-help")
    run.wait_until(HELP_OPEN)
    top = run.js(TIPS_SCROLL_TOP)
    run.check(OPENS_AT_THE_TOP,
              scrolled > 0 and top == 0, scrolledByGuideButton=scrolled, atQuestionMark=top)
    run.page.keyboard.press("Escape")
    run.wait_until(HELP_CLOSED)


def picture_print(run):
    result = run.js("""async () => {
        const area = document.getElementById('print-area'), print = window.print;
        const style = document.getElementById('print-page-style');
        const prepare = () => window.dispatchEvent(new Event('beforeprint'));
        const finish = () => window.dispatchEvent(new Event('afterprint'));
        const checks = [];
        try {
          prepare();
          checks.push(!!area.querySelector('canvas') && area.querySelector('h1')?.textContent === Q.store.state.name);
          finish();
          checks.push(!area.childElementCount && !style.textContent);
          window.print = prepare;
          await Q.exporter.print({ dpi: 15 });
          checks.push(!!area.querySelector('img')?.naturalWidth && !area.querySelector('canvas'));
          finish();
          checks.push(!area.childElementCount && !style.textContent);
          return checks;
        } finally {
          window.print = print;
          finish();
        }
    }""")
    run.check("controls: browser Print draws the quilt, the toolbar keeps its prepared picture and both clean up",
              result == [True] * 4, checks=result)


def print_says_when_the_picture_fails(run):
    """Review section 2: a Print whose picture cannot be made says so in a toast (it used to do nothing)."""
    run.js(PICTURES_FAIL)
    try:
        run.click("#btn-print")
        said = run.wait_until(TOAST_IS, 2000, arg="Print failed: The picture could not be made.")
    finally:
        run.js(PICTURES_WORK)
    run.check("controls: Print says so in a toast when the picture cannot be made", said, toast=run.toast())


def border_dialog_names_its_corners(run):
    """Add a border says how its corners are counted and how to mitre them, before the quilter has made the border."""
    run.click("#q-border")
    run.wait_until("() => document.querySelector('#border-dialog').open")
    dialog = run.js(BORDER_DIALOG)
    run.check("controls: the Border dialog says its corners are butted and how to mitre them, with the extra length to buy",
              dialog["open"] and dialog["shown"] and BORDER_CORNERS in dialog["hint"], dialog=dialog)
    run.page.keyboard.press("Escape")
    run.wait_until(BORDER_CLOSED)
    run.close_sheet()  # the Inspector sheet a phone opened to reach #q-border


TAB_STATE = """() => {
  const list = document.querySelector('.segmented.tabs[role="tablist"]');
  const tabs = [...document.querySelectorAll('[data-side-tab]')].map((b) => ({
    tab: b.dataset.sideTab, role: b.getAttribute('role'), id: b.id,
    selected: b.getAttribute('aria-selected'), controls: b.getAttribute('aria-controls'),
    tabIndex: b.tabIndex, active: b.classList.contains('active'),
    focused: document.activeElement === b,
  }));
  const panes = [...document.querySelectorAll('[data-side-pane]')].map((p) => ({
    pane: p.dataset.sidePane, id: p.id, role: p.getAttribute('role'),
    labelledby: p.getAttribute('aria-labelledby'), hidden: p.hidden,
  }));
  return { listLabel: list ? list.getAttribute('aria-label') : null, tabs, panes };
}"""


def tablist_aria_and_keys(run):
    """Sidebar library tabs expose ARIA tablist/tab/tabpanel semantics and roving Arrow/Home/End keys without nudging pieces."""
    try:
        run.js("() => Q.editor.setSelection(['sq0'])")
        before_pos = run.js("() => { const p = Q.store.state.pieces.find((q) => q.id === 'sq0'); return [p.x, p.y]; }")
        if not run.phone_layout:
            init = run.js(TAB_STATE)
            run.check("controls: sidebar tablist has ARIA roles, labels, controls and roving tabindex",
                      init["listLabel"] == "Library"
                      and [t["role"] for t in init["tabs"]] == ["tab", "tab"]
                      and [t["selected"] for t in init["tabs"]] == ["true", "false"]
                      and [t["tabIndex"] for t in init["tabs"]] == [0, -1]
                      and [t["controls"] for t in init["tabs"]] == ["pane-shapes", "pane-fabrics"]
                      and [p["role"] for p in init["panes"]] == ["tabpanel", "tabpanel"]
                      and [p["labelledby"] for p in init["panes"]] == ["tab-shapes", "tab-fabrics"],
                      state=init)
            run.click("[data-side-tab=fabrics]")
            clicked = run.js(TAB_STATE)
            run.page.focus("[data-side-tab=fabrics]")
            run.page.keyboard.press("ArrowLeft")
            left = run.js(TAB_STATE)
            run.page.keyboard.press("End")
            end = run.js(TAB_STATE)
            run.page.keyboard.press("Home")
            home = run.js(TAB_STATE)
            run.page.keyboard.press("ArrowRight")
            right = run.js(TAB_STATE)
            run.page.keyboard.press("Alt+ArrowLeft")
            after_alt = run.js(TAB_STATE)
            after_pos = run.js("() => { const p = Q.store.state.pieces.find((q) => q.id === 'sq0'); return [p.x, p.y]; }")
            run.check("controls: sidebar tabs support click and Arrow/Home/End roving focus without nudging or hijacking Alt+ArrowLeft",
                      [t["selected"] for t in clicked["tabs"]] == ["false", "true"]
                      and [t["tabIndex"] for t in clicked["tabs"]] == [-1, 0]
                      and [t["selected"] for t in left["tabs"]] == ["true", "false"] and left["tabs"][0]["focused"]
                      and [t["selected"] for t in end["tabs"]] == ["false", "true"] and end["tabs"][1]["focused"]
                      and [t["selected"] for t in home["tabs"]] == ["true", "false"] and home["tabs"][0]["focused"]
                      and [t["selected"] for t in right["tabs"]] == ["false", "true"] and right["tabs"][1]["focused"]
                      and [t["selected"] for t in after_alt["tabs"]] == ["false", "true"]
                      and after_pos == before_pos,
                      clicked=clicked["tabs"], left=left["tabs"], right=right["tabs"], after_alt=after_alt["tabs"],
                      before_pos=before_pos, after_pos=after_pos)
        else:
            run.click(".mobile-nav [data-sheet=fabrics]")
            fab_state = run.js(TAB_STATE)
            run.click(".mobile-nav [data-sheet=shapes]")
            shp_state = run.js(TAB_STATE)
            run.check("controls: phone sheet switches keep sidebar tab aria-selected and roving tabindex synced",
                      [t["selected"] for t in fab_state["tabs"]] == ["false", "true"]
                      and [t["tabIndex"] for t in fab_state["tabs"]] == [-1, 0]
                      and [t["selected"] for t in shp_state["tabs"]] == ["true", "false"]
                      and [t["tabIndex"] for t in shp_state["tabs"]] == [0, -1],
                      fab=fab_state["tabs"], shp=shp_state["tabs"])
    finally:
        run.js("() => Q.editor.setSelection([])")
        if not run.phone_layout:
            run.click("[data-side-tab=shapes]")
        run.close_sheet()


def more_menu_keys(run):
    """A short landscape screen needs scrolling. Menu navigation must not edit the quilt."""
    page = run.page
    press = page.keyboard.press
    current = "() => document.activeElement.dataset.proxy"
    closed = """() => document.querySelector('#more-menu').hidden
      && document.querySelector('#btn-more').getAttribute('aria-expanded') === 'false'"""
    quilt = "() => [Q.store.snapshot(), [...Q.editor.selection], Q.store.canUndo(), Q.store.canRedo()]"
    try:
        page.set_viewport_size({"width": 640, "height": 320})
        run.js("() => Q.editor.setSelection(['sq0'])")
        before = run.js(quilt)
        page.focus("#btn-more")
        press("Enter")
        first = run.js(current)
        press("ArrowDown")
        second = run.js(current)
        press("Delete")
        press("End")
        last = run.js(current)
        visible = run.js("""() => {
          const r = document.activeElement.getBoundingClientRect();
          return r.top >= 0 && r.bottom <= innerHeight && document.activeElement.contains(
            document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
        }""")
        press("ArrowDown")
        wrapped = run.js(current)
        press("Escape")
        run.check("controls: More owns navigation, Delete and Escape, with Tips reachable in landscape",
                  [first, second, last, wrapped] == ["btn-import", "btn-new", "btn-help", "btn-import"]
                  and visible and run.js(closed) and run.js(FOCUSED_ID) == "btn-more" and run.js(quilt) == before,
                  first=first, second=second, last=last, wrapped=wrapped, visible=visible)
        press("ArrowUp")
        press("Space")
        run.wait_until(HELP_OPEN)
        press("Escape")
        run.wait_until(HELP_CLOSED)
        run.check("controls: choosing Tips by keyboard returns to More after closing the dialog",
                  run.js(closed) and run.js(FOCUSED_ID) == "btn-more")
        press("Enter")
        press("Shift+Tab")
        run.check("controls: Shift+Tab leaves More for the previous toolbar control",
                  run.js(closed) and run.js(FOCUSED_ID) == "btn-export")
        page.click("#btn-more")
        page.set_viewport_size({"width": 960, "height": 800})
        run.check("controls: switching to desktop dismisses More and returns focus to the canvas",
                  run.wait_until(closed) and run.js(CANVAS_FOCUSED) and run.js(quilt) == before)
    finally:
        page.set_viewport_size(run.viewport)
        run.js("() => Q.editor.clearSelection()")


def dialog_ax_name(run, cdp, selector):
    root = cdp.send("DOM.getDocument", {"depth": 0})["root"]["nodeId"]
    node_id = cdp.send("DOM.querySelector", {"nodeId": root, "selector": selector})["nodeId"]
    if not node_id:
        return ""
    nodes = cdp.send("Accessibility.getPartialAXTree", {"nodeId": node_id, "fetchRelatives": False})["nodes"]
    return nodes[0].get("name", {}).get("value", "") if nodes else ""


def dialogs_accessible_names(run, cdp):
    """Every static <dialog> resolves a non-empty aria-labelledby heading, and opened static + dynamic dialogs have AXTree names."""
    static_dialogs = run.js("""() => [...document.querySelectorAll('body > dialog')].map((d) => {
      const ref = d.getAttribute('aria-labelledby');
      const heading = ref ? document.getElementById(ref) : null;
      return { id: d.id, ref, text: heading ? heading.textContent.trim() : '' };
    })""")
    bad_static = [d for d in static_dialogs if not d["ref"] or not d["text"]]
    ids = {d["id"] for d in static_dialogs}
    run.check("controls: every static dialog, including the layout and block designers, has a labelled heading",
              {"draft-dialog", "layout-dialog"}.issubset(ids) and not bad_static,
              count=len(static_dialogs), bad=bad_static)

    opened_names = {}
    try:
        run.js("() => Q.editor.setSelection([])")
        run.close_sheet()
        # Static dialogs: Export, Help, Fabric
        for key, trigger, sel in [
            ("export", "#btn-export", "#export-dialog[open]"),
            ("help", "#btn-help", "#help-dialog[open]"),
            ("fabric", "#btn-add-solid", "#fabric-dialog[open]"),
        ]:
            if key == "fabric" and not run.phone_layout:
                run.click("[data-side-tab=fabrics]")
            run.click(trigger)
            run.wait_until("(s) => !!document.querySelector(s)", arg=sel)
            opened_names[key] = dialog_ax_name(run, cdp, sel)
            run.page.keyboard.press("Escape")
            run.wait_until("(s) => !document.querySelector(s)", arg=sel)
            run.close_sheet()
        if not run.phone_layout:
            run.click("[data-side-tab=shapes]")

        # Dynamic confirmDialog (dismiss via Escape, never Enter!)
        run.click("#btn-new")
        run.wait_until("() => !!document.querySelector('dialog.modal-sm[open] .confirm-text')")
        opened_names["confirm"] = dialog_ax_name(run, cdp, "dialog.modal-sm[open]")
        confirm_desc = run.js("""() => {
          const d = document.querySelector('dialog.modal-sm[open]');
          const ref = d && d.getAttribute('aria-describedby');
          const p = ref ? document.getElementById(ref) : null;
          return p ? p.textContent.trim() : '';
        }""")
        run.page.keyboard.press("Escape")
        run.wait_until("() => !document.querySelector('dialog.modal-sm[open]')")

        # Dynamic Q.colourPicker.pick (requires empty selection)
        run.click("#q-bg")
        run.wait_until("() => !!document.querySelector('dialog.colour-dialog[open]')")
        opened_names["colour"] = dialog_ax_name(run, cdp, "dialog.colour-dialog[open]")
        run.page.keyboard.press("Escape")
        run.wait_until("() => !document.querySelector('dialog.colour-dialog[open]')")
        run.close_sheet()

        run.check("controls: opened static and dynamic dialogs expose non-empty accessible names in the AXTree",
                  all(bool(v.strip()) for v in opened_names.values()) and bool(confirm_desc),
                  opened_names=opened_names, confirm_desc=bool(confirm_desc))
    finally:
        run.js("() => { for (const d of document.querySelectorAll('dialog[open]')) d.close(); Q.editor.setSelection([]); }")
        run.close_sheet()


def tab_to(run, selector, limit=45):
    """Presses Tab from current focus up to `limit` times until `selector` is focused; returns style snapshot or None."""
    for _ in range(limit):
        hit = run.js("""(sel) => {
          const el = document.activeElement;
          if (!el || !el.matches(sel)) return null;
          const st = getComputedStyle(el);
          return {
            matches: el.matches(':focus-visible'),
            style: st.outlineStyle,
            width: st.outlineWidth,
            color: st.outlineColor,
          };
        }""", selector)
        if hit is not None:
            return hit
        run.page.keyboard.press("Tab")
    return None


def keyboard_focus_visible(run):
    """Real Tab navigation produces visible :focus-visible outlines on title input, buttons, tabs, and canvas."""
    try:
        run.close_sheet()
        # Enter keyboard focus modality at the start of the document: focus #project-name, Tab away, Shift+Tab back
        run.page.focus("#project-name")
        run.page.keyboard.press("Tab")
        run.page.keyboard.press("Shift+Tab")
        title = tab_to(run, "#project-name", 5)
        export_btn = tab_to(run, "#btn-export", 20)
        tab_btn = tab_to(run, '[role="tab"]', 20) if not run.phone_layout else {"skipped": True}
        canvas = tab_to(run, ".quilt-canvas", 45)
        has_ring = lambda r: bool(r and r.get("matches") and r.get("style") != "none" and r.get("width") != "0px")
        ok = (has_ring(title) and has_ring(export_btn) and has_ring(canvas)
              and (run.phone_layout or has_ring(tab_btn)))
        run.check("controls: Tab navigation shows :focus-visible outlines on title input, export button, tabs and canvas",
                  ok, title=title, export_btn=export_btn, tab_btn=tab_btn, canvas=canvas)
    finally:
        run.js("() => { document.activeElement && document.activeElement.blur(); }")
        run.close_sheet()


def run(run):
    run.open_app()
    open_shapes_project(run)
    run.js("() => Q.editor.addPiece('sq3')")  # an undo step, so Undo is enabled and in the tab order
    run.wait_until(CAN_UNDO)
    cdp = run.context.new_cdp_session(run.page)
    cdp.send("Accessibility.enable")
    controls_named(run, cdp)
    keyboard_tooltip(run)
    tooltip_leaves_with_its_control(run)
    handbook_link(run)
    help_charts_and_blocks(run)
    help_lists_quilting_words(run)
    guide_link_opens_words(run)
    help_opens_at_the_top(run)
    picture_print(run)
    print_says_when_the_picture_fails(run)
    border_dialog_names_its_corners(run)
    tablist_aria_and_keys(run)
    more_menu_keys(run)
    dialogs_accessible_names(run, cdp)
    keyboard_focus_visible(run)
    if run.phone_layout:
        tile_scrolling(run)
