"""The cutting guide's Triangles list, driven as a quilter would: offered when the quilt has triangles cut from squares,
absent when it has none, a choice that is written, kept through a reload and through a sample laid again, and put back
once the last triangle is gone.

Lays Churn Dash (triangles cut from squares) and Nine Patch (squares only) on the default library and works the guide's
Triangles list. With Sew first chosen, Churn Dash's triangles are listed as squares for triangle squares, two at a time,
with a Sew first section on screen and on paper, which Sew first in a sewn row's detail leads to on screen, by mouse or
keyboard; a sewn row's tick outlasts a switch to cut first and back; and Tips explains the words sewing first uses. Its
Triangle squares list shows only while sewing first holds triangle squares, and Eight at a time and One at a time each
re-read the rows and the section. Its Flying geese list shows for Sawtooth Star, not for Churn Dash, and Stitch and flip
lists the geese as rectangles. Sew first, trim to size cuts Churn Dash's squares larger, to trim, and a quilt saved with
it opens with the list reading it. A goose selected, the side panel says what it is sewn from, and with nothing selected
its amounts are sewing first's."""

from sections.controls import LOCKED_IS, close_guide
from sections.guide_buy import GUIDE_SETTLED
from sections.sample import BY_FILE, CHURN_DASH, NINE_PATCH, empty_quilt, lay

NAME = "guide_sew"
PHONE = False

BINDING_LIST = "#cg-binding-fabric"
CUT, SEW, TRIM = "cut", "sew", "sewAndTrim"
TWO, FOUR, EIGHT, ONE = "twoAtATime", "fourAtATime", "eightAtATime", "oneAtATime"
FLIP = "stitchAndFlip"
# Each sewing list, by the kind of the quilt's sewing choice it writes: its selector, and its default, which the quilt
# does not hold.
TRIANGLES, SQUARES, GEESE = "triangles", "triangleSquares", "flyingGeese"
LISTS = {
    TRIANGLES: ("#cg-triangles", CUT),
    SQUARES: ("#cg-triangle-squares", TWO),
    GEESE: ("#cg-flying-geese", FOUR),
}
# A list (its selector the arg) as the quilter meets it: its label, its options, its value, the list in the setting before
# it, and the choice the quilt holds.
FACTS = """(selector) => { const list = document.querySelector(selector), before = list.closest('.cg-setting').previousElementSibling;
  const listBefore = before && before.querySelector('select');
  return { label: list.labels[0].querySelector('span').textContent, value: list.value,
    options: [...list.options].map((o) => [o.value, o.textContent]),
    after: listBefore ? '#' + listBefore.id : null,
    saved: Q.store.state.quilt.sewing || null }; }"""
NO_SEWING = "() => !Object.prototype.hasOwnProperty.call(Q.store.state.quilt, 'sewing')"
LIST_HIDDEN = "(selector) => document.querySelector(selector).closest('.cg-setting').hidden"
LIST_SHOWN = "(selector) => !document.querySelector(selector).closest('.cg-setting').hidden"
# Every sewing list the page has, as a quilter's choice reaches it: a change of its value (a script's, so a list hidden for
# this quilt is reached too) must write the quilt's choice of its kind; with the list put back to its default by hand, the
# redraw must show the quilt's choice on it; and the quilt's choice put back to the default must be shown by it after the
# redraw. A list the handler or the redraw does not know is the slip this finds.
SEWING_LISTS_TIED = """async () => { const redrawn = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
  const rules = Q.cutPlan.sewingRules, lists = [...document.querySelectorAll('#cutting-settings select[data-sewing]')], found = [];
  for (const list of lists) {
    const kind = list.dataset.sewing, [byDefault, ...others] = rules[kind] || [];
    const value = others.find((v) => [...list.options].some((o) => o.value === v));
    list.value = value;
    list.dispatchEvent(new Event('change', { bubbles: true }));
    const written = (Q.store.state.quilt.sewing || {})[kind] === value;
    list.value = byDefault;
    Q.store.setGuideState({ sewing: { [kind]: value } });
    await redrawn();
    const shown = list.value === value;
    Q.store.setGuideState({ sewing: null });
    await redrawn();
    found.push({ kind, value, written, shown, back: list.value === byDefault });
  }
  return found; }"""
FOCUS_ON_PAGE = "() => document.activeElement === document.querySelector('#cutting-page')"

# Sew first, triangle squares two at a time (D1.3).
CREAM_SEWN_ROW = "18 squares, cut 4⅞″, for 36 triangle squares with B Navy (finish 4″)"
SAME_AMOUNTS = "The fabric amounts are the same as cutting the triangles first."
# The guide as the quilter reads it, on screen (#cutting-page) or on paper (#print-area): each row's main text, each
# fabric's NEEDED, and the Sew first section's first line, how many steps it has and whether it follows the fabric sections.
GUIDE_READ = """(where) => { const page = document.querySelector(where), text = (el) => el.textContent.replace(/\\s+/g, ' ').trim();
  const section = page.querySelector('.cg-sew'), fabrics = [...page.querySelectorAll('.cg-fabric')];
  return { mains: [...page.querySelectorAll('.cg-main')].map(text),
    needed: [...page.querySelectorAll('.cg-table tr')].filter((r) => r.cells[0] && r.cells[0].querySelector('.cg-letter')).map((r) => text(r.cells[2])),
    section: section && { lead: text(section.querySelector(':scope > p')), steps: section.querySelectorAll('.cg-sew-group li').length,
      afterFabrics: fabrics.length > 0 && !!(fabrics[fabrics.length - 1].compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING) } }; }"""
SECTION_SHOWN = "() => !!document.querySelector('#cutting-page .cg-sew')"
SEWN_TICK_KEY = """() => { const box = [...document.querySelectorAll('#cutting-page input.cg-tick')].find((b) => b.dataset.row.includes('|sewn|triangleSquares|'));
  return box ? box.dataset.row : null; }"""
TICK_SHOWN = """(key) => { const box = [...document.querySelectorAll('#cutting-page input.cg-tick')].find((b) => b.dataset.row === key);
  return !!box && box.checked; }"""
TICK_SAVED = "([key, count]) => (Q.store.state.quilt.cutDone || {})[key] === count"
# Tips' quilting words: whether triangle square is one, what it means, and what spare means.
TIPS_WORDS = """() => { const dts = [...document.querySelectorAll('#help-dialog dl.words dt')];
  const meaning = (term) => { const dt = dts.find((d) => d.textContent.trim() === term); return dt ? dt.nextElementSibling.textContent : null; };
  return { terms: dts.map((dt) => dt.textContent.trim()), square: meaning('triangle square'), spare: meaning('spare') }; }"""
HELP_OPEN = "() => document.querySelector('#help-dialog').open"
HELP_CLOSED = "() => !document.querySelector('#help-dialog').open"


# Sew first in a sewn row's detail, on screen a button known by its row's key (data-see); and whether the section's
# heading has the focus and shows in the dialog's view (the point at its middle is the heading's, not hidden by the
# dialog's scroll).
SEE_SEW_FIRST = "#cutting-page .cg-detail [data-see]"
SEE_KEYS = "(selector) => [...document.querySelectorAll(selector)].map((el) => el.dataset.see)"
SEW_HEADING_SEEN = """() => { const h = document.querySelector('#cutting-page .cg-sew h2');
  if (!h) return { focused: false, inView: false };
  const r = h.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return { focused: document.activeElement === h, inView: !!hit && h.contains(hit) }; }"""
HEADING_FOCUSED = "() => { const h = document.querySelector('#cutting-page .cg-sew h2'); return !!h && document.activeElement === h; }"
# The row key of the Sew first button that has the focus, or None.
FOCUSED_SEE = "() => (document.activeElement.dataset ? document.activeElement.dataset.see || null : null)"
# What paper holds of Sew first: its links and buttons in the rows, and whether a row still says see Sew first.
PRINTED_SEE = """() => { const area = document.querySelector('#print-area');
  return { controls: area.querySelectorAll('.cg-rows a, .cg-rows button').length,
    says: [...area.querySelectorAll('.cg-detail')].some((d) => d.textContent.includes('see Sew first')) }; }"""


# Eight at a time (D1.6).
OHIO_STAR = BY_FILE["ohio-star"]
CREAM_EIGHT_ROW = "5 squares, cut 9¾″, for 40 triangle squares with B Navy, 4 spare (finish 4″)"
EIGHT_STEP = "Cut the square in half across and down, then on both lines, and press open: 8 triangle squares, each 4½″ with its seam allowance."
# The Sew first section's step texts and closing line, as the quilter reads them.
SECTION_WORDS = """() => { const text = (el) => el.textContent.replace(/\\s+/g, ' ').trim(), group = document.querySelector('#cutting-page .cg-sew-group');
  return group && { heading: text(group.querySelector('h3')), steps: [...group.querySelectorAll('li')].map(text), closing: text(group.querySelector('p')) }; }"""


# Stitch and flip (D1.5).
SAWTOOTH_STAR = BY_FILE["sawtooth-star"]
CREAM_FOUR_ROW = "9 squares, cut 7¼″, for 36 flying geese with side triangles of B Navy (finish 6″ × 3″)"
CREAM_FLIP_ROW = "36 rectangles, cut 6½″ × 3½″, for 36 flying geese with side triangles of B Navy (finish 6″ × 3″)"
ROW_SHOWN = "(row) => [...document.querySelectorAll('#cutting-page .cg-main')].some((el) => el.textContent.replace(/\\s+/g, ' ').trim() === row)"


# Trim to size (D1.7).
CREAM_TRIM_ROW = "18 squares, cut 5″, for 36 triangle squares with B Navy (trim to 4½″, finish 4″)"
# The words the list shows for its value: its selected option's, or None when no option holds the value.
LIST_SHOWS = "(selector) => { const option = document.querySelector(selector).selectedOptions[0]; return option ? option.textContent : null; }"


# The side panel sewn first (D1.8).
GOOSE_LINE = "Sewn first: a 6½″ × 3½″ rectangle of Cream with two 3½″ squares of Navy makes 1 flying goose. The flying goose finishes 6″ × 3″ once the ¼″ seams are sewn."
FLIP_AMOUNTS = [["Cream", "1⅛ yd"], ["Navy", "1¼ yd"]]
# Selects the first goose the guide's own search finds, as a tap on it would; false when there is none.
SELECT_A_GOOSE = """() => { const st = Q.store.state, found = Q.cutPlan.sewnSets(st, Q.cutPlan.settings(st.quilt)).geese;
  if (!found.length) return false;
  Q.editor.setSelection([found[0].goose]);
  return true; }"""
CUT_LINE_IS = "(line) => { const shown = document.querySelector('#inspector .insp-cut'); return !!shown && shown.textContent === line; }"
CUT_LINE = "() => { const shown = document.querySelector('#inspector .insp-cut'); return shown && shown.textContent; }"
# The side panel's Fabric needed list, as [name, amount] for each fabric; and whether it reads amounts, a list of those.
AMOUNTS = """() => [...document.querySelectorAll('#inspector ul.usage li')].map((li) => [li.querySelector('span').textContent, li.querySelector('b').textContent])"""
AMOUNTS_ARE = """(amounts) => { const shown = [...document.querySelectorAll('#inspector ul.usage li')]
  .map((li) => [li.querySelector('span').textContent, li.querySelector('b').textContent]);
  return JSON.stringify(shown) === JSON.stringify(amounts); }"""


# One at a time (after D3c).
CREAM_ONE_ROW = "36 squares, cut 4½″, for 36 triangle squares with B Navy (finish 4″)"
ONE_WORDS = {
    "heading": "36 triangle squares from A Cream and B Navy, one at a time (finish 4″)",
    "steps": ["Put each A Cream 4½″ square on a B Navy 4½″ square, right sides together.",
              "Draw a line from corner to corner on the back of the lighter square, and sew on the line.",
              "Cut through both squares ¼″ from the seam, on either side, and throw away the two triangles you cut off. "
              "Press the top square open over the seam: 1 triangle square, 4½″ with its seam allowance."],
    "closing": "36 pairs make 36 triangle squares.",
}
ONE_LEAD = "Sewing first changes these amounts: A Cream 1¼ yd (1 yd cutting first), B Navy 1 yd (¾ yd cutting first)."
ONE_SHOWN = "() => { const h = document.querySelector('#cutting-page .cg-sew-group h3'); return !!h && h.textContent.includes('one at a time'); }"


def open_guide(run):
    run.click("#btn-cutting")
    run.wait_until(GUIDE_SETTLED)


def list_facts(run, kind):
    return run.js(FACTS, LISTS[kind][0])


def shown(run, kind):
    return run.page.locator(LISTS[kind][0]).is_visible()


def choose(run, kind, value):
    """Chooses the option on the list of that kind as a quilter does, and waits until the quilt holds the choice that
    gives: none at the list's default."""
    selector, by_default = LISTS[kind]
    run.page.locator(selector).select_option(value)
    run.wait_until("([kind, value, byDefault]) => (Q.store.state.quilt.sewing || {})[kind] === (value === byDefault ? undefined : value)",
                   arg=[kind, value, by_default])


def close_and_empty(run):
    close_guide(run)
    empty_quilt(run)


def triangles_list_offered(run):
    """Churn Dash cuts triangles from squares: the list is there after the binding fabric, reads Cut from squares and
    offers it, Sew first and Sew first, trim to size."""
    open_guide(run)
    facts = list_facts(run, TRIANGLES)
    run.check("guide_sew: the Triangles list shows for Churn Dash after the Binding fabric list, reading Cut from squares, "
              "with Cut from squares, Sew first and Sew first, trim to size to choose",
              shown(run, TRIANGLES) and facts["label"] == "Triangles" and facts["after"] == BINDING_LIST and facts["value"] == CUT
              and facts["options"] == [[CUT, "Cut from squares"], [SEW, "Sew first"], [TRIM, "Sew first, trim to size"]]
              and facts["saved"] is None, facts=facts)


def sewing_lists_are_tied(run):
    """Each list in the settings is bound to the handler and brought up to date by the redraw, whatever the kind it names."""
    found = run.js(SEWING_LISTS_TIED)
    run.check("guide_sew: every sewing list in the settings writes its choice when changed and shows the quilt's choice when redrawn",
              found and all(f["value"] and f["written"] and f["shown"] and f["back"] for f in found), found=found)


def choosing_writes_the_choice(run):
    """Sew first is written while the layout is locked; Cut from squares keeps the choice of another kind, which comes
    back with Sew first."""
    close_guide(run)
    run.click("#btn-lock")
    run.wait_until(LOCKED_IS, arg=True)
    try:
        run.js("() => Q.store.setGuideState({ sewing: { flyingGeese: 'stitchAndFlip' } })")
        open_guide(run)
        choose(run, TRIANGLES, SEW)
        sewn = list_facts(run, TRIANGLES)
        choose(run, TRIANGLES, CUT)
        cut = list_facts(run, TRIANGLES)
        choose(run, TRIANGLES, SEW)
        again = list_facts(run, TRIANGLES)
    finally:
        close_guide(run)
        run.click("#btn-lock")
        run.wait_until(LOCKED_IS, arg=False)
    run.check("guide_sew: choosing Sew first writes it while the layout is locked; Cut from squares removes it and keeps the "
              "choice of another kind, which Sew first brings back",
              sewn["value"] == SEW and sewn["saved"] == {"triangles": SEW, "flyingGeese": "stitchAndFlip"}
              and cut["value"] == CUT and cut["saved"] == {"flyingGeese": "stitchAndFlip"}
              and again["value"] == SEW and again["saved"] == {"triangles": SEW, "flyingGeese": "stitchAndFlip"},
              sewn=sewn, cut=cut, again=again)


def sewing_choice_survives_reload(run):
    """The saved quilt opens with the choice: the list reads Sew first, the other kind's choice is still held."""
    saved = run.js("() => Q.store.saveNow()")
    run.page.close()
    run.open_app()
    open_guide(run)
    facts = list_facts(run, TRIANGLES)
    run.check("guide_sew: the Triangles choice survives a reload",
              saved["ok"] and shown(run, TRIANGLES) and facts["value"] == SEW and facts["saved"] == {"triangles": SEW, "flyingGeese": "stitchAndFlip"},
              saved=saved, facts=facts)


def triangles_list_hidden_without_triangles(run):
    """Nine Patch has squares only, and no choice of sewing is held: there is no Triangles list to see."""
    run.js("() => Q.store.setGuideState({ sewing: null })")
    close_and_empty(run)
    lay(run, NINE_PATCH)
    open_guide(run)
    facts = list_facts(run, TRIANGLES)
    run.check("guide_sew: the Triangles list is hidden for Nine Patch, which has no triangle", not shown(run, TRIANGLES) and facts["value"] == CUT, facts=facts)


def sample_keeps_sewing_choice(run):
    """Sew first chosen on Churn Dash, the quilt emptied by select all and Delete (New quilt would remove the choice) and
    Churn Dash laid again: the guide opens with the list reading Sew first, the quilt holding the same choice."""
    close_and_empty(run)
    lay(run, CHURN_DASH)
    open_guide(run)
    choose(run, TRIANGLES, SEW)
    close_and_empty(run)
    lay(run, CHURN_DASH)
    open_guide(run)
    facts = list_facts(run, TRIANGLES)
    run.check("guide_sew: a sample laid again after select all and Delete keeps the Sew first choice, and the list reads it",
              shown(run, TRIANGLES) and facts["value"] == SEW and facts["saved"] == {"triangles": SEW}, facts=facts)


def list_stays_to_put_it_back(run):
    """With the last triangle gone the list still shows while Sew first is chosen, and goes when Cut from squares is; the
    focus it had moves to the page, not to nowhere."""
    close_and_empty(run)
    open_guide(run)
    before = list_facts(run, TRIANGLES)
    visible = shown(run, TRIANGLES)
    run.page.locator(LISTS[TRIANGLES][0]).focus()
    choose(run, TRIANGLES, CUT)
    run.wait_until(LIST_HIDDEN, arg=LISTS[TRIANGLES][0])
    run.check("guide_sew: with no triangle left the list stays while Sew first is chosen, and Cut from squares puts it back, "
              "hides it and leaves the focus on the page",
              visible and before["value"] == SEW and not shown(run, TRIANGLES) and run.js(NO_SEWING) and run.js(FOCUS_ON_PAGE),
              before=before, focus=run.js("() => document.activeElement.id || document.activeElement.tagName"))
    close_guide(run)


def sew_first_lists_pairs(run):
    """Churn Dash with Sew first chosen: the Cream triangles are listed as squares for triangle squares with Navy, the
    Sew first section follows the fabric sections with its four steps and says the amounts are the same, and NEEDED is
    as it was cutting first."""
    lay(run, CHURN_DASH)
    open_guide(run)
    before = run.js(GUIDE_READ, "#cutting-page")
    choose(run, TRIANGLES, SEW)
    run.wait_until(SECTION_SHOWN)
    after = run.js(GUIDE_READ, "#cutting-page")
    section = after["section"] or {}
    run.check("guide_sew: with Sew first chosen Churn Dash lists 18 Cream squares for 36 triangle squares with B Navy, the Sew first "
              "section follows the fabric sections with 4 steps and says the amounts are the same, and NEEDED is unchanged",
              CREAM_SEWN_ROW in after["mains"] and before["section"] is None and section.get("steps") == 4 and section.get("afterFabrics")
              and section.get("lead") == SAME_AMOUNTS and after["needed"] == before["needed"] and len(after["needed"]) == 2,
              before=before, after=after)


def sew_first_link(run):
    """Sew first in a sewn row's detail, clicked: the guide is the same page, not reloaded or drawn again, at the same
    address, and the section's heading shows with the focus on it. On paper the words are plain, with nothing to press."""
    name = "guide_sew: Sew first in a sewn row's detail brings the Sew first section into view with the focus on its heading, without drawing the guide again"
    if not run.wait_until("(selector) => !!document.querySelector(selector)", arg=SEE_SEW_FIRST):
        run.check(name, False, reason="no Sew first button in a sewn row's detail")
    else:
        section, address = run.page.locator("#cutting-page .cg-sew").element_handle(), run.js("() => location.href")
        before = run.js(SEW_HEADING_SEEN)
        run.click(SEE_SEW_FIRST)
        moved = run.wait_until(HEADING_FOCUSED)
        after = run.js(SEW_HEADING_SEEN)
        same = section.evaluate("(el) => el.isConnected") and run.js("() => location.href") == address
        run.check(name, not before["inView"] and moved and after["focused"] and after["inView"] and same, before=before, after=after, same=same)
    try:
        run.js("() => window.dispatchEvent(new Event('beforeprint'))")
        printed = run.js(PRINTED_SEE)
    finally:
        run.js("() => window.dispatchEvent(new Event('afterprint'))")
    run.check("guide_sew: on paper a sewn row still says see Sew first, as plain words with nothing to press",
              printed["says"] and printed["controls"] == 0, printed=printed)


def sew_first_by_keyboard(run):
    """From the first sewn row's tick box, Tab reaches the row's Sew first, and Enter, then Space from the tick box
    again, brings the section into view with the focus on its heading. The first sewn row lies far enough above the
    section that the heading is out of view before each press."""
    name = "guide_sew: Tab from a sewn row's tick box reaches its Sew first, and Enter or Space puts the focus on the section's heading, in view"
    keys = run.js(SEE_KEYS, SEE_SEW_FIRST) if run.wait_until("(selector) => !!document.querySelector(selector)", arg=SEE_SEW_FIRST) else []
    if not keys:
        run.check(name, False, reason="no Sew first button")
        return
    found = []
    for key, press in [(keys[0], "Enter"), (keys[0], "Space")]:
        run.page.locator(f'#cutting-page input.cg-tick[data-row="{key}"]').focus()
        before = run.js(SEW_HEADING_SEEN)
        run.page.keyboard.press("Tab")
        reached = run.js(FOCUSED_SEE) == key
        run.page.keyboard.press(press)
        moved = run.wait_until(HEADING_FOCUSED)
        found.append({"key": key, "press": press, "before": before, "reached": reached, "moved": moved, "after": run.js(SEW_HEADING_SEEN)})
    run.check(name, all(not f["before"]["inView"] and f["reached"] and f["moved"] and f["after"]["focused"] and f["after"]["inView"] for f in found),
              found=found)


def sew_first_focus_survives_redraw(run):
    """The second sewn row's Sew first has the focus when the guide is drawn again: the focus comes back to that row's
    Sew first, not the first row's."""
    name = "guide_sew: a redraw puts the focus back on the same row's Sew first"
    keys = run.js(SEE_KEYS, SEE_SEW_FIRST)
    if len(keys) < 2:
        run.check(name, False, reason="fewer than two Sew first buttons", keys=keys)
        return
    run.page.locator(f'#cutting-page .cg-detail [data-see="{keys[1]}"]').focus()
    section = run.page.locator("#cutting-page .cg-sew").element_handle()
    run.js("() => Q.store.setGuideState({ cutDone: Q.store.state.quilt.cutDone || {} })")
    redrawn = run.wait_until("(el) => !el.isConnected", arg=section)
    focused = run.js(FOCUSED_SEE)
    run.check(name, redrawn and focused == keys[1], redrawn=redrawn, focused=focused, keys=keys[:2])


def sew_first_prints(run):
    """On paper the guide holds the Sew first section after the fabric sections, as on screen."""
    try:
        run.js("() => window.dispatchEvent(new Event('beforeprint'))")
        printed = run.js(GUIDE_READ, "#print-area")
    finally:
        run.js("() => window.dispatchEvent(new Event('afterprint'))")
    section = printed["section"] or {}
    run.check("guide_sew: the printed guide holds the Sew first section, after the fabric sections, with its 4 steps",
              CREAM_SEWN_ROW in printed["mains"] and section.get("steps") == 4 and section.get("afterFabrics") and section.get("lead") == SAME_AMOUNTS,
              printed=printed)


def tick_survives_switch(run):
    """A sewn row ticked, Cut from squares chosen and then Sew first again: the sewn row is ticked."""
    name = "guide_sew: a ticked sewn row is still ticked after Cut from squares and Sew first again"
    key = run.js(SEWN_TICK_KEY)
    if key is None:
        run.check(name, False, reason="no sewn row on the page")
    else:
        run.click(f'#cutting-page input.cg-tick[data-row="{key}"]')
        saved = run.wait_until(TICK_SAVED, arg=[key, 18])
        choose(run, TRIANGLES, CUT)
        gone = run.wait_until("() => !document.querySelector('#cutting-page .cg-sew')")
        choose(run, TRIANGLES, SEW)
        back = run.wait_until(TICK_SHOWN, arg=key)
        run.check(name, saved and gone and back, key=key, saved=saved, gone=gone, back=back)
    close_guide(run)


def tips_lists_the_new_words(run):
    """Tips explains triangle square, one at a time among its ways, and spare covers what sewing first makes."""
    run.click("#btn-help")
    run.wait_until(HELP_OPEN)
    words = run.js(TIPS_WORDS)
    run.page.keyboard.press("Escape")
    run.wait_until(HELP_CLOSED)
    run.check("guide_sew: Tips' quilting words hold triangle square, which sewing first makes one from two squares too, and spare names "
              "triangle squares",
              "triangle square" in words["terms"] and "one from two squares" in (words["square"] or "")
              and "triangle squares" in (words["spare"] or ""), words=words)


def triangle_squares_list(run):
    """Churn Dash under Sew first holds triangle squares: the Triangle squares list shows after Triangles, reading Two at a
    time, with Two, Four (bias edges), Eight and One at a time to choose, in that order. Under Cut from squares it is
    gone, and Ohio Star, which holds no triangle square, has none under Sew first."""
    open_guide(run)
    facts = list_facts(run, SQUARES)
    visible = shown(run, SQUARES)
    choose(run, TRIANGLES, CUT)
    run.wait_until(LIST_HIDDEN, arg=LISTS[SQUARES][0])
    under_cut = shown(run, SQUARES)
    choose(run, TRIANGLES, SEW)
    run.wait_until(LIST_SHOWN, arg=LISTS[SQUARES][0])
    close_guide(run)
    run.check("guide_sew: the Triangle squares list shows for Churn Dash under Sew first after the Triangles list, reading Two at a "
              "time with Two, Four (bias edges), Eight and One at a time to choose, in that order, and is hidden under Cut from squares",
              visible and facts["label"] == "Triangle squares" and facts["after"] == LISTS[TRIANGLES][0] and facts["value"] == TWO
              and facts["options"] == [[TWO, "Two at a time"], [FOUR, "Four at a time (bias edges)"], [EIGHT, "Eight at a time"], [ONE, "One at a time"]] and facts["saved"] == {"triangles": SEW}
              and not under_cut, facts=facts, visible=visible, under_cut=under_cut)
    empty_quilt(run)
    lay(run, OHIO_STAR)
    open_guide(run)
    ohio = list_facts(run, SQUARES)
    ohio_shown = shown(run, SQUARES)
    close_guide(run)
    run.check("guide_sew: the Triangle squares list is hidden for Ohio Star under Sew first, which holds no triangle square",
              not ohio_shown and ohio["saved"] == {"triangles": SEW}, ohio=ohio, shown=ohio_shown)


def eight_at_a_time_reaches_the_guide(run):
    """Eight at a time chosen for Churn Dash: the choice is written, the Cream row reads 5 squares 9¾″ for 40 triangle
    squares with 4 spare, the section's steps and closing line are eight at a time's, and the amounts are as before. Cut
    from squares keeps the choice, and Sew first brings it back on the list."""
    empty_quilt(run)
    lay(run, CHURN_DASH)
    open_guide(run)
    before = run.js(GUIDE_READ, "#cutting-page")
    choose(run, SQUARES, EIGHT)
    run.wait_until("() => !!document.querySelector('#cutting-page .cg-sew') && document.querySelector('#cutting-page .cg-sew-group h3').textContent.includes('eight at a time')")
    after = run.js(GUIDE_READ, "#cutting-page")
    words = run.js(SECTION_WORDS)
    written = list_facts(run, SQUARES)
    section = after["section"] or {}
    run.check("guide_sew: Eight at a time is written, lists 5 Cream squares 9¾″ for 40 triangle squares with 4 spare, gives the section's eight at a "
              "time steps and closing line, and leaves NEEDED and the amounts sentence as they were",
              written["saved"] == {"triangles": SEW, "triangleSquares": EIGHT} and written["value"] == EIGHT and CREAM_EIGHT_ROW in after["mains"]
              and CREAM_SEWN_ROW not in after["mains"] and words["heading"].endswith("eight at a time (finish 4″)") and words["steps"][3] == EIGHT_STEP
              and len(words["steps"]) == 4 and words["closing"] == "5 pairs make 40 triangle squares; 4 are spare."
              and section.get("lead") == SAME_AMOUNTS and after["needed"] == before["needed"],
              written=written, words=words, after=after)
    choose(run, TRIANGLES, CUT)
    run.wait_until("() => !document.querySelector('#cutting-page .cg-sew')")
    kept = run.js("() => Q.store.state.quilt.sewing || null")
    choose(run, TRIANGLES, SEW)
    run.wait_until("() => !!document.querySelector('#cutting-page .cg-sew')")
    back = list_facts(run, SQUARES)
    close_guide(run)
    run.check("guide_sew: Cut from squares keeps the Eight at a time choice, and Sew first brings it back on the Triangle squares list",
              kept == {"triangleSquares": EIGHT} and back["value"] == EIGHT and back["saved"] == {"triangles": SEW, "triangleSquares": EIGHT},
              kept=kept, back=back)


def flying_geese_list(run):
    """Sawtooth Star under Sew first holds flying geese: the Flying geese list shows after the Triangle squares setting,
    reading Four at a time, with Four at a time and Stitch and flip to choose. Stitch and flip lists the Cream geese as
    rectangles. Churn Dash, which holds no flying goose, has the list hidden."""
    empty_quilt(run)
    lay(run, SAWTOOTH_STAR)
    open_guide(run)
    facts = list_facts(run, GEESE)
    visible = shown(run, GEESE)
    before = run.js(GUIDE_READ, "#cutting-page")
    choose(run, GEESE, FLIP)
    flipped = run.wait_until(ROW_SHOWN, arg=CREAM_FLIP_ROW)
    after = run.js(GUIDE_READ, "#cutting-page")
    written = list_facts(run, GEESE)
    close_guide(run)
    run.check("guide_sew: the Flying geese list shows for Sawtooth Star under Sew first after the Triangle squares setting, reading Four at "
              "a time with Four at a time and Stitch and flip to choose, and Stitch and flip lists 36 Cream rectangles 6½″ × 3½″",
              visible and facts["label"] == "Flying geese" and facts["after"] == LISTS[SQUARES][0] and facts["value"] == FOUR
              and facts["options"] == [[FOUR, "Four at a time"], [FLIP, "Stitch and flip"]] and CREAM_FOUR_ROW in before["mains"]
              and flipped and CREAM_FLIP_ROW in after["mains"] and CREAM_FOUR_ROW not in after["mains"]
              and written["value"] == FLIP and written["saved"] == {"triangles": SEW, "triangleSquares": EIGHT, "flyingGeese": FLIP},
              facts=facts, visible=visible, before=before["mains"], after=after["mains"], written=written)
    empty_quilt(run)
    lay(run, CHURN_DASH)
    open_guide(run)
    churn = list_facts(run, GEESE)
    churn_shown = shown(run, GEESE)
    close_guide(run)
    run.check("guide_sew: the Flying geese list is hidden for Churn Dash under Sew first, which holds no flying goose",
              not churn_shown and churn["saved"] == {"triangles": SEW, "triangleSquares": EIGHT, "flyingGeese": FLIP}, churn=churn, shown=churn_shown)


def trim_to_size_option(run):
    """Sew first, trim to size chosen on Churn Dash (triangle squares two at a time): the choice is written and the Cream
    row reads cut 5″ and trim to 4½″."""
    name = "guide_sew: Sew first, trim to size is written and lists 18 Cream squares cut 5″ to trim to 4½″"
    open_guide(run)
    choose(run, SQUARES, TWO)
    offered = TRIM in [value for value, _ in list_facts(run, TRIANGLES)["options"]]
    if not offered:
        close_guide(run)
        run.check(name, False, reason="the Triangles list has no Sew first, trim to size", facts=list_facts(run, TRIANGLES))
        return
    choose(run, TRIANGLES, TRIM)
    listed = run.wait_until(ROW_SHOWN, arg=CREAM_TRIM_ROW)
    written = list_facts(run, TRIANGLES)
    mains = run.js(GUIDE_READ, "#cutting-page")["mains"]
    close_guide(run)
    run.check(name, listed and written["value"] == TRIM and written["saved"] == {"triangles": TRIM, "flyingGeese": FLIP}
              and CREAM_SEWN_ROW not in mains, written=written, mains=mains)


def saved_trim_shows_on_list(run):
    """A quilt saved with Sew first, trim to size opens with the Triangles list showing it (not a blank list), and its
    rows cut to trim."""
    run.js("() => Q.store.setGuideState({ sewing: { triangles: 'sewAndTrim' } })")
    saved = run.js("() => Q.store.saveNow()")
    run.page.close()
    run.open_app()
    open_guide(run)
    reopened = list_facts(run, TRIANGLES)
    shows = run.js(LIST_SHOWS, LISTS[TRIANGLES][0])
    row = run.js(ROW_SHOWN, CREAM_TRIM_ROW)
    close_guide(run)
    run.check("guide_sew: a quilt saved with Sew first, trim to size opens with the Triangles list showing it, and its rows",
              saved["ok"] and reopened["value"] == TRIM and shows == "Sew first, trim to size" and row,
              saved=saved, reopened=reopened, shows=shows, row=row)


def side_panel_reads_sewn_line(run):
    """Sawtooth Star sewn first, its geese stitch and flip: a selected goose's side panel line says it is sewn from a
    rectangle of Cream and two squares of Navy, and with nothing selected the panel's amounts are sewing first's."""
    empty_quilt(run)
    lay(run, SAWTOOTH_STAR)
    run.js("() => Q.store.setGuideState({ sewing: { triangles: 'sew', flyingGeese: 'stitchAndFlip' } })")
    selected = run.js(SELECT_A_GOOSE)
    read = run.wait_until(CUT_LINE_IS, arg=GOOSE_LINE)
    line = run.js(CUT_LINE)
    run.js("() => Q.editor.setSelection([])")
    summed = run.wait_until(AMOUNTS_ARE, arg=FLIP_AMOUNTS)
    amounts = run.js(AMOUNTS)
    run.check("guide_sew: a goose of Sawtooth Star selected under stitch and flip reads its sewn line in the side panel, and with "
              "nothing selected the panel's amounts are Cream 1⅛ yd and Navy 1¼ yd",
              selected and read and line == GOOSE_LINE and summed and amounts == FLIP_AMOUNTS,
              selected=selected, line=line, amounts=amounts)


def one_at_a_time_reaches_the_guide(run):
    """One at a time chosen for Churn Dash from the Triangle squares list: the choice is written, the Cream row reads 36
    squares 4½″ for 36 triangle squares, the section's steps and closing line are one at a time's, and its first line
    says which amounts change."""
    name = ("guide_sew: One at a time is written, lists 36 Cream squares 4½″ for 36 triangle squares, gives the section's one at a time "
            "steps and closing line, and says Cream and Navy take more")
    empty_quilt(run)
    lay(run, CHURN_DASH)
    open_guide(run)
    offered = [value for value, _ in list_facts(run, SQUARES)["options"]]
    if ONE not in offered:
        close_guide(run)
        run.check(name, False, reason="the Triangle squares list has no One at a time", offered=offered)
        return
    choose(run, SQUARES, ONE)
    run.wait_until(ONE_SHOWN)
    after = run.js(GUIDE_READ, "#cutting-page")
    words = run.js(SECTION_WORDS)
    written = list_facts(run, SQUARES)
    close_guide(run)
    run.check(name, written["saved"] == {"triangles": SEW, "triangleSquares": ONE, "flyingGeese": FLIP} and written["value"] == ONE
              and CREAM_ONE_ROW in after["mains"] and CREAM_SEWN_ROW not in after["mains"] and words == ONE_WORDS
              and (after["section"] or {}).get("lead") == ONE_LEAD, written=written, words=words, after=after)


def run(run):
    run.open_app()
    lay(run, CHURN_DASH)
    triangles_list_offered(run)
    sewing_lists_are_tied(run)
    choosing_writes_the_choice(run)
    sewing_choice_survives_reload(run)
    triangles_list_hidden_without_triangles(run)
    sample_keeps_sewing_choice(run)
    list_stays_to_put_it_back(run)
    sew_first_lists_pairs(run)
    sew_first_link(run)
    sew_first_by_keyboard(run)
    sew_first_focus_survives_redraw(run)
    sew_first_prints(run)
    tick_survives_switch(run)
    tips_lists_the_new_words(run)
    triangle_squares_list(run)
    eight_at_a_time_reaches_the_guide(run)
    flying_geese_list(run)
    trim_to_size_option(run)
    saved_trim_shows_on_list(run)
    side_panel_reads_sewn_line(run)
    one_at_a_time_reaches_the_guide(run)
