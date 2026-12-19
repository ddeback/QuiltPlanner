"""The cutting guide's ticks, driven as a quilter would: ticking rows by click and by Space, through a HAVE box's save,
a reload, a changed count and the layout lock; Clear ticks; ticks on paper; and a sample laid again starting unticked.

Lays Churn Dash (Cream is A, Navy B) on the default library and works the guide's tick boxes."""

from sections.controls import GUIDE_OPEN, LOCKED_IS, close_guide
from sections.guide_buy import BOX, GUIDE_SETTLED, LIST, FABRIC_ID, open_guide, saved, settle, slow_press
from sections.pieces import press
from sections.sample import CHURN_DASH, added_notice, empty_quilt, lay

NAME = "guide_ticks"
PHONE = False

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
TICK_SAVED = "([key, count]) => (Q.store.state.quilt.cutDone || {})[key] === count"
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
    run.click("#btn-cutting")
    run.wait_until(GUIDE_SETTLED)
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
    stored = run.js("() => Q.store.saveNow()")
    run.page.close()
    run.open_app()
    open_guide(run)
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
              question == "Clear the ticks on 2 rows? This cannot be undone." and set(kept["cutDone"]) == set(keys)
              and kept["boxes"][0]["checked"] and cleared["cutDone"] == {} and not any(b["checked"] for b in cleared["boxes"])
              and not cleared["clear"] and cleared["boxes"][0]["focused"],
              question=question, kept=kept, cleared=cleared)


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
    run.page.locator(LIST).select_option(navy)
    run.wait_until("(id) => Q.store.state.quilt.bindingFabricId === id", arg=navy)
    close_guide(run)
    empty_quilt(run)
    lay(run, CHURN_DASH)
    notice = run.notice()
    quilt = run.js("() => { const q = Q.store.state.quilt; return { cutDone: 'cutDone' in q, binding: 'bindingFabricId' in q, onHand: q.onHand || {} }; }")
    open_guide(run)
    after = ticks(run)
    listed = run.js(f"() => document.querySelector('{LIST}').value")
    run.check("guide_ticks: a sample laid again after select all and Delete starts with no ticks and no binding fabric, "
              "keeps the amount on hand and shows its next-step notice",
              not quilt["cutDone"] and not quilt["binding"] and quilt["onHand"].get(fabric) == {"amount": 3, "unit": "yard"}
              and after["boxes"] and not any(b["checked"] for b in after["boxes"]) and listed == "" and after["have"] == "3"
              and notice == added_notice(CHURN_DASH),
              quilt=quilt, after=after, listed=listed, notice=notice)
    close_guide(run)


def run(run):
    run.open_app()
    lay(run, CHURN_DASH)
    tick_a_row(run)
    space_ticks_and_keeps_focus(run)
    type_then_click_a_tick_box(run)
    ticks_survive_reload(run)
    changed_count_unticks(run)
    clear_ticks_asks_first(run)
    tick_while_locked(run)
    ticks_in_the_print_area(run)
    sample_clears_ticks_and_binding(run)
