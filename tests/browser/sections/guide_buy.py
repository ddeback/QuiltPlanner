"""The cutting guide's buying aids, driven as a quilter would: the binding counted in a fabric the quilter chooses, the
HAVE boxes with BUY and To buy, and a page that survives its own redraw.

Lays Churn Dash (Cream is A, Navy B) on the default library and works the guide's Binding fabric list, then its HAVE boxes."""

from common import pdf_text
from guide import BINDING_LIST, GUIDE_CLOSED, GUIDE_OPEN, GUIDE_SETTLED, ROW_WORDS, close_guide
from sections.editing import press
from sections.sample import CHURN_DASH, lay

NAME = "guide_buy"
PHONE = False

NOT_ON_THE_BIAS = "cut straight across the fabric, not on the bias"

# The guide as the quilter reads it: the fabric table's lines (letter and name, NEEDED), the fabric sections' binding
# rows, the supplies table's Binding line (its note, the four cells after it and its boxes) and the Binding fabric list
# (its value, whether its setting shows, its options). The page is one print table, so a line is a row whose first cell
# starts with the letter, or with the word Binding. A store notice redraws the page on the next frame, so it is read
# after a frame and a task.
GUIDE = """async () => { await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
  const page = document.querySelector('#cutting-page'), text = (el) => el.textContent.replace(/\\s+/g, ' ').trim();
  const rows = [...page.querySelectorAll('tr')].filter((r) => r.cells.length);
  const fabricLines = rows.filter((r) => r.cells[0].firstElementChild && r.cells[0].firstElementChild.classList.contains('cg-letter'));
  const line = rows.find((r) => r.cells[0].firstChild && r.cells[0].firstChild.nodeValue === 'Binding');
  const list = document.querySelector('#cg-binding-fabric');
  return {
    fabrics: fabricLines.map((r) => ({ name: text(r.cells[0]), needed: text(r.cells[2]) })),
    bindingRows: [...page.querySelectorAll('.cg-rows .cg-main')].map(""" + ROW_WORDS + """).filter((t) => t.startsWith('Binding:')),
    line: line ? { note: text(line.querySelector('.cg-note')), cells: [...line.cells].slice(1).map(text), boxes: line.querySelectorAll('.cg-box').length } : null,
    list: list ? { value: list.value, shown: !list.closest('.cg-setting').hidden,
      options: [...list.options].map((o) => ({ value: o.value, label: o.textContent, disabled: o.disabled })) } : null }; }"""

FABRIC_ID = "(name) => (Q.store.state.fabrics.find((f) => f.name === name) || {}).id || null"
BOUGHT_AS = "([name, unit]) => (Q.store.state.fabrics.find((f) => f.name === name) || {}).boughtAs === unit"
FABRIC_GONE = "(name) => !Q.store.state.fabrics.some((f) => f.name === name)"
FABRIC_BACK = "(name) => Q.store.state.fabrics.some((f) => f.name === name)"
SAVED_CHOICE = "() => Q.store.state.quilt.bindingFabricId"
FABRIC_DIALOG_OPEN = "() => document.querySelector('#fabric-dialog').open"
FABRIC_DIALOG_CLOSED = "() => !document.querySelector('#fabric-dialog').open"
CONFIRM = "dialog.modal-sm[open] [value=yes]"
# The list's chosen option, whether the list still has the focus, and the choice the quilt holds.
SELECTED = """() => { const list = document.querySelector('#cg-binding-fabric'), o = list.options[list.selectedIndex];
  return { value: o.value, label: o.textContent, index: list.selectedIndex, focused: document.activeElement === list,
    saved: Q.store.state.quilt.bindingFabricId || '' }; }"""
LIST_SETTLED = "() => document.querySelector('#cg-binding-fabric').value === (Q.store.state.quilt.bindingFabricId || '')"
EIGHTHS = {"⅛": 1, "¼": 2, "⅜": 3, "½": 4, "⅝": 5, "¾": 6, "⅞": 7}

# Marks every option of the list and the page drawn now, focuses the list, and redraws the open guide through a setting
# the quilter can change (waste), waiting out the redraw (a frame, then a task); then reads whether the page was drawn
# again and the same option elements are still there and still focused, with the same value.
REDRAW_IN_PLACE = """async () => { const list = document.querySelector('#cg-binding-fabric'), value = list.value;
  const redrawn = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
  const drawn = document.querySelector('#cutting-page .cg-page');
  [...list.options].forEach((o, i) => { o.dataset.mark = String(i); });
  list.focus();
  const waste = Q.store.state.quilt.wastePercent;
  Q.store.setCuttingSettings({ wastePercent: waste + 5 });
  await redrawn();
  const facts = { pageRedrawn: document.querySelector('#cutting-page .cg-page') !== drawn, focused: document.activeElement === list,
    value: list.value === value, sameOptions: [...list.options].every((o, i) => o.dataset.mark === String(i)) };
  Q.store.setCuttingSettings({ wastePercent: waste });
  await redrawn();
  [...list.options].forEach((o) => { delete o.dataset.mark; });
  return facts; }"""


def open_guide(run):
    run.click("#btn-cutting")
    run.wait_until(GUIDE_OPEN)
    return run.js(GUIDE)


def choose(run, value):
    run.page.locator(BINDING_LIST).select_option(value)
    run.wait_until("(value) => (Q.store.state.quilt.bindingFabricId || '') === value", arg=value)
    return run.js(GUIDE)


def yards(needed):
    """The guide's yard amount ("1⅜ yd") as a number of yards."""
    number = needed.removesuffix(" yd")
    whole = number.rstrip("".join(EIGHTHS))
    return (int(whole) if whole else 0) + sum(EIGHTHS[c] for c in number[len(whole):]) / 8


def option(guide, value):
    return next((o for o in guide["list"]["options"] if o["value"] == value), None)


def edit_fabric(run, name):
    """Opens the fabric's Edit from its tile in the Fabrics tab, as a quilter does."""
    run.click("[data-side-tab=fabrics]")
    tile = f'#fabric-library .fabric-item[title="{name}"]'
    run.page.hover(tile)  # the Edit button shows on hover
    run.page.click(tile + " .edit")
    run.wait_until(FABRIC_DIALOG_OPEN)


def close_fabrics(run):
    """Closes the Fabrics sheet a phone opened for the fabric's Edit, so the canvas and the toolbar are in reach again."""
    run.close_sheet()


def counted_in(letter_and_name):
    return {"note": "counted in " + letter_and_name + "; " + NOT_ON_THE_BIAS, "cells": ["", "", "", ""], "boxes": 0}


def todays_line(line):
    """The Binding line as it is with no fabric chosen: its strips, its two amounts and its two boxes."""
    return (line is not None and line["note"].endswith(" 2½″; " + NOT_ON_THE_BIAS + ". Add 2″ for squaring, then round up in ⅛ yd steps.") and " strip" in line["note"]
            and all(line["cells"][:2]) and line["boxes"] == 2)


def choose_binding_fabric(run):
    """Choosing Navy counts the binding in Navy: its NEEDED grows, its section gains the binding row, and the Binding line
    says where it is counted, with nothing to fill in."""
    lay(run, CHURN_DASH)
    before = open_guide(run)
    run.check("guide_buy: the guide's settings offer a Binding fabric list, Not chosen at first",
              before["list"] is not None and before["list"]["value"] == "" and before["list"]["shown"], list=before["list"])
    if before["list"] is None:
        raise AssertionError(f"{BINDING_LIST} is not in the guide")
    navy = run.js(FABRIC_ID, "Navy")
    after = choose(run, navy)
    needed = lambda guide: next((f["needed"] for f in guide["fabrics"] if f["name"] == "B Navy"), None)
    run.check("guide_buy: choosing Navy grows its NEEDED and the Binding line says it is counted in B Navy",
              yards(needed(after)) > yards(needed(before)) and after["line"] == counted_in("B Navy") and todays_line(before["line"])
              and len(after["bindingRows"]) == 1 and after["bindingRows"][0].startswith("Binding: ")
              and "× width of fabric, joined into one length with diagonal seams" in after["bindingRows"][0],
              before={"needed": needed(before), "line": before["line"]},
              after={"needed": needed(after), "line": after["line"], "bindingRows": after["bindingRows"]})


def list_keeps_focus_through_a_redraw(run):
    facts = run.js(REDRAW_IN_PLACE)
    run.check("guide_buy: a redraw of the guide keeps the list's options, value and focus",
              facts["pageRedrawn"] and facts["focused"] and facts["value"] and facts["sameOptions"], facts=facts)


def arrows_reach_every_fabric(run):
    """Arrow keys choose as they go (a closed list sends change at each press); since choosing moves no option, ArrowDown
    from Not chosen reaches every fabric in turn, in list order, and the list keeps the focus."""
    choose(run, "")
    values = [o["value"] for o in run.js(GUIDE)["list"]["options"] if not o["disabled"]][1:]
    run.page.focus(BINDING_LIST)
    seen = []
    for _ in values:
        press(run, "ArrowDown")
        run.wait_until(LIST_SETTLED)
        seen.append(run.js(SELECTED))
    run.check("guide_buy: ArrowDown from Not chosen chooses every fabric once, in list order, keeping the focus",
              [s["value"] for s in seen] == values and all(s["saved"] == s["value"] and s["focused"] for s in seen),
              expected=values, seen=seen)
    choose(run, run.js(FABRIC_ID, "Navy"))


def make_two_hides_the_list(run):
    copies = run.page.locator("#cg-copies")
    copies.fill("2")
    press(run, "Tab")
    run.wait_until("() => Q.store.state.quilt.copies === 2")
    two = run.js(GUIDE)
    copies.fill("1")
    press(run, "Tab")
    run.wait_until("() => Q.store.state.quilt.copies === 1")
    one = run.js(GUIDE)
    run.check("guide_buy: Make 2 hides the Binding fabric setting, and Make 1 shows it again with the choice",
              not two["list"]["shown"] and one["list"]["shown"] and one["list"]["value"] == run.js(FABRIC_ID, "Navy"),
              two=two["list"], one=one["list"])


def charm_square_fabric_is_disabled(run):
    """A fabric bought as charm squares is listed with why it cannot be chosen."""
    close_guide(run)
    edit_fabric(run, "Charcoal")
    run.page.locator("#fabric-bought-as").select_option("charm")
    run.click("#fabric-save")
    run.wait_until(FABRIC_DIALOG_CLOSED)
    run.wait_until(BOUGHT_AS, arg=["Charcoal", "charm"])
    close_fabrics(run)
    guide = open_guide(run)
    charcoal = option(guide, run.js(FABRIC_ID, "Charcoal"))
    run.check("guide_buy: a fabric bought as charm squares is listed but cannot be chosen",
              charcoal == {"value": run.js(FABRIC_ID, "Charcoal"), "label": "Charcoal (charm squares: too short)", "disabled": True},
              option=charcoal)


def choosing_an_unused_fabric_moves_no_letter(run):
    """Teal, used for nothing else, is lettered after the quilt's fabrics: Navy keeps B and Teal takes C. In the list
    Teal keeps its library place and only its label changes."""
    teal = run.js(FABRIC_ID, "Teal")
    before = [o["label"] for o in run.js(GUIDE)["list"]["options"]]
    guide = choose(run, teal)
    names = [f["name"] for f in guide["fabrics"]]
    labels = [o["label"] for o in guide["list"]["options"]]
    expected = ["C Teal" if label == "Teal" else label for label in before]
    run.check("guide_buy: choosing Teal, used for nothing else, moves no letter and no option: Navy still B Navy, "
              "Teal C Teal in its library place",
              names == ["A Cream", "B Navy", "C Teal"] and labels == expected and "B Navy" in labels and "Teal" in before
              and guide["list"]["value"] == teal and guide["line"] == counted_in("C Teal"),
              names=names, before=before, labels=labels, line=guide["line"])


def binding_choice_survives_reload(run):
    teal = run.js(FABRIC_ID, "Teal")
    saved = run.save_and_reopen()
    guide = open_guide(run)
    run.check("guide_buy: the binding fabric chosen survives a reload",
              saved["ok"] and run.js(SAVED_CHOICE) == teal and guide["list"]["value"] == teal
              and guide["line"] == counted_in("C Teal"), saved=saved, list=guide["list"], line=guide["line"])


def delete_the_fabric_then_undo(run):
    """Deleting the chosen fabric leaves Not chosen and today's Binding line; undo brings the fabric and the choice back."""
    teal = run.js(FABRIC_ID, "Teal")
    close_guide(run)
    edit_fabric(run, "Teal")
    run.click("#fabric-delete")
    run.page.click(CONFIRM)
    run.wait_until(FABRIC_GONE, arg="Teal")
    close_fabrics(run)
    gone = open_guide(run)
    run.check("guide_buy: with the chosen fabric deleted the list reads Not chosen and the Binding line is as today",
              gone["list"]["value"] == "" and option(gone, teal) is None and todays_line(gone["line"])
              and not gone["bindingRows"], list=gone["list"], line=gone["line"])
    close_guide(run)
    press(run, "Control+z")
    run.wait_until(FABRIC_BACK, arg="Teal")
    back = open_guide(run)
    run.check("guide_buy: undo brings the fabric back, chosen again",
              back["list"]["value"] == teal and back["line"] == counted_in("C Teal"), list=back["list"], line=back["line"])
    close_guide(run)


# ---------------------------------------------------------------- on hand and to buy (B2)
# The HAVE boxes are Cream (A), Navy (B) and Teal (C, chosen for the binding above), all by the yard.

BOX = "#cutting-page [data-have]"
YARDS_REFUSAL = "On hand: a number such as 1½ or 0.75, up to 1000"
IN_FULL = "A fabric with nothing under HAVE is counted in full."
# Each HAVE box (its fabric id, its text, whether it has the focus), what has the focus, the refusal line, and the
# amounts the quilt holds.
BOXES = """() => { const el = document.activeElement, line = document.querySelector('#cg-have-msg');
  return { boxes: [...document.querySelectorAll('#cutting-page [data-have]')].map((b) => ({ id: b.dataset.have, value: b.value,
      focused: b === el, invalid: b.getAttribute('aria-invalid') })),
    focus: { have: el.dataset.have || null, check: el.dataset.check || null, id: el.id || null },
    message: line ? line.textContent : null, onHand: Q.store.state.quilt.onHand || {} }; }"""
SETTLED = "async () => { await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0))); }"
TWO_FRAMES = "async () => { for (let i = 0; i < 2; i++) await new Promise((resolve) => requestAnimationFrame(resolve)); }"
# The middle of the nth control matching the selector in the guide, scrolled into view, for a press of the mouse.
MIDDLE_OF = """([selector, n]) => { const el = document.querySelectorAll(selector)[n]; el.scrollIntoView({ block: 'center' });
  const r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }"""
SAVED_AMOUNT = "([id, amount]) => { const e = (Q.store.state.quilt.onHand || {})[id]; return !!e && e.amount === amount; }"
TO_BUY = """() => [...document.querySelectorAll('#cutting-page .cg-buy p, #cutting-page .cg-buy li')].map((el) => el.textContent.trim())"""
# The printed fabric rows: letter and name, HAVE and BUY.
PRINTED_ROWS = """() => [...document.querySelectorAll('#print-area .cg-table tr')].filter((r) => r.cells[0] && r.cells[0].querySelector('.cg-letter'))
  .map((r) => [0, 3, 4].map((i) => r.cells[i].textContent.replace(/\\s+/g, ' ').trim()))"""


def settle(run):
    """Waits out a redraw the last change asked for: a frame, then a task."""
    run.js(SETTLED)


def fresh_guide(run):
    """No amounts on hand, and the guide open and done opening."""
    if run.js(GUIDE_OPEN):
        close_guide(run)
    run.js("() => Q.store.setGuideState({ onHand: null })")
    open_guide(run)
    run.wait_until(GUIDE_SETTLED)
    return run.js(BOXES)


def type_into(run, n, text):
    """Clicks the nth HAVE box and types text after what it holds."""
    run.page.locator(BOX).nth(n).click()
    run.page.keyboard.type(text)


def saved(run, fabric_id, amount):
    return run.wait_until(SAVED_AMOUNT, arg=[fabric_id, amount])


def slow_press(run, selector, n):
    """A press of 120 ms on the nth control matching selector, as a quilter's click can be."""
    run.page.mouse.move(*run.js(MIDDLE_OF, [selector, n]))
    run.page.mouse.down()
    run.page.wait_for_timeout(120)
    run.page.mouse.up()


def tab_between_boxes_keeps_focus(run):
    """Tab selects the whole text of the box it reaches; the redraw puts that selection back, so typing replaces it."""
    ids = [b["id"] for b in fresh_guide(run)["boxes"]]
    type_into(run, 1, "3")
    press(run, "Tab")
    saved(run, ids[1], 3)
    settle(run)
    type_into(run, 0, "1")
    press(run, "Tab")
    saved(run, ids[0], 1)
    settle(run)
    run.page.keyboard.type("2")
    after = run.js(BOXES)
    first, second = after["boxes"][0], after["boxes"][1]
    run.check("guide_buy: Tab from a HAVE box saves it, and the next box keeps the focus and its selection through the redraw",
              first["value"] == "1" and second["focused"] and second["value"] == "2", after=after)


def right_press_does_not_hold_redraws(run):
    """A right-button press can never become a click, and a context menu may take its release: it holds no redraw, so an
    amount typed and Tabbed meanwhile shows its BUY at once."""
    ids = [b["id"] for b in fresh_guide(run)["boxes"]]
    run.page.mouse.move(*run.js(MIDDLE_OF, [BOX, 0]))
    run.page.mouse.down(button="right")
    try:
        run.js("() => document.querySelector('#cutting-page [data-have]').focus()")
        run.page.keyboard.type("6")
        press(run, "Tab")
        saved(run, ids[0], 6)
        run.js(TWO_FRAMES)
        settle(run)
        buy = run.js("""() => ({ shown: document.querySelector('#cutting-page [data-have]').closest('tr').cells[4].textContent.trim(),
          due: Q.cuttingPage.build(Q.store.state).fabrics[0].buy.text })""")
    finally:
        run.page.mouse.up(button="right")
    run.check("guide_buy: a right-button press held down holds no redraw: an amount typed meanwhile shows its BUY",
              buy["due"] != "" and buy["shown"] == buy["due"], buy=buy)


def press_on_a_settings_list_does_not_hold_redraws(run):
    """A press on a list in the guide's settings opens its popup, which takes the release; closed with Escape, the page
    never hears the press end. Only the page is rebuilt, so such a press holds no redraw: an amount typed and Tabbed
    meanwhile shows its BUY at once. The press is held down here, the state Escape leaves."""
    ids = [b["id"] for b in fresh_guide(run)["boxes"]]
    chosen = run.js(SAVED_CHOICE)
    run.page.mouse.move(*run.js(MIDDLE_OF, [BINDING_LIST, 0]))
    run.page.mouse.down()
    try:
        run.js("() => document.querySelector('#cutting-page [data-have]').focus()")
        run.page.keyboard.type("6")
        press(run, "Tab")
        saved(run, ids[0], 6)
        run.js(TWO_FRAMES)
        settle(run)
        buy = run.js("""() => ({ shown: document.querySelector('#cutting-page [data-have]').closest('tr').cells[4].textContent.trim(),
          due: Q.cuttingPage.build(Q.store.state).fabrics[0].buy.text })""")
    finally:
        run.page.mouse.up()
    run.check("guide_buy: a press held on the Binding fabric list holds no redraw: an amount typed meanwhile shows its BUY",
              buy["due"] != "" and buy["shown"] == buy["due"] and run.js(SAVED_CHOICE) == chosen, buy=buy)


def make_a_check(run):
    """Takes the fabric off one piece, so the guide has a check with a Show button (1 piece has no fabric)."""
    if run.js(GUIDE_OPEN):
        close_guide(run)
    run.js("() => { Q.store.state.pieces[0].fabricId = null; Q.store.commit('change'); }")
    return run.js("() => [Q.store.state.pieces[0].id]")


def shift_tab_to_show_keeps_focus(run):
    """The checks come before the table, so Shift+Tab from the first HAVE box reaches a Show button."""
    ids = [b["id"] for b in fresh_guide(run)["boxes"]]
    type_into(run, 0, "2")
    for _ in range(5):
        press(run, "Shift+Tab")
        if run.js(BOXES)["focus"]["check"] is not None:
            break
    saved(run, ids[0], 2)
    run.js(TWO_FRAMES)
    after = run.js(BOXES)
    run.check("guide_buy: Shift+Tab from a HAVE box to a Show button saves the box, and Show keeps the focus through the redraw",
              after["focus"]["check"] is not None and after["onHand"].get(ids[0]) == {"amount": 2, "unit": "yard"}, after=after)


def type_then_click_the_next_box(run):
    """A slow click on the next box saves the first; the redraw waits for the click, so the next box has the focus."""
    ids = [b["id"] for b in fresh_guide(run)["boxes"]]
    type_into(run, 0, "4")
    slow_press(run, BOX, 1)
    run.page.keyboard.type("5")
    typed = run.js(BOXES)
    press(run, "Tab")
    both = saved(run, ids[0], 4) and saved(run, ids[1], 5)
    run.check("guide_buy: typing, then a 120 ms click on the next box, saves both amounts, and the next box takes the typing",
              both and typed["boxes"][1]["focused"] and typed["boxes"][1]["value"] == "5", typed=typed, onHand=run.js(BOXES)["onHand"])


def type_then_press_show(run, piece_ids):
    """A slow press on Show straight after typing: the amount is saved, the guide closes and the pieces are selected."""
    ids = [b["id"] for b in fresh_guide(run)["boxes"]]
    type_into(run, 0, "6")
    slow_press(run, "#cutting-page [data-check]", 0)
    closed = run.wait_until(GUIDE_CLOSED)
    selection = run.js("() => [...Q.editor.selection]")
    run.check("guide_buy: typing an amount, then a 120 ms press on Show, saves it, closes the guide and selects the pieces",
              closed and run.js(SAVED_AMOUNT, [ids[0], 6]) and sorted(selection) == sorted(piece_ids),
              selection=selection, expected=piece_ids, onHand=run.js(BOXES)["onHand"])


def enter_shows_the_amount_as_written(run):
    ids = [b["id"] for b in fresh_guide(run)["boxes"]]
    type_into(run, 0, "1 1/2")
    press(run, "Enter")
    saved(run, ids[0], 1.5)
    settle(run)
    after = run.js(BOXES)
    run.check("guide_buy: 1 1/2 and Enter shows 1½ in the box, which keeps the focus",
              after["boxes"][0]["value"] == "1½" and after["boxes"][0]["focused"], after=after)


def typing_survives_the_picture(run):
    """The guide opened and its first box typed in, in one script turn: the picture arrives into its own place."""
    if run.js(GUIDE_OPEN):
        close_guide(run)
    run.js("() => Q.store.setGuideState({ onHand: null })")
    run.js("""() => { document.querySelector('#btn-cutting').click(); const box = document.querySelector('#cutting-page [data-have]');
      box.focus(); window.typedBox = box; }""")
    run.page.keyboard.type("7")
    pictured = run.wait_until("() => !!document.querySelector('#cutting-page .cg-picture-slot img')")
    after = run.js("() => ({ same: document.activeElement === window.typedBox, value: window.typedBox.value })")
    run.js("() => { delete window.typedBox; }")
    run.check("guide_buy: a HAVE box typed in as the guide opens keeps the focus and its text when the picture arrives",
              pictured and after["same"] and after["value"] == "7", after=after)


def fraction_is_read(run):
    ids = [b["id"] for b in fresh_guide(run)["boxes"]]
    type_into(run, 0, "1 1/2")
    press(run, "Tab")
    saved(run, ids[0], 1.5)
    settle(run)
    after = run.js(BOXES)
    run.check("guide_buy: 1 1/2 and Tab is read as 1½ yd", after["boxes"][0]["value"] == "1½", after=after)


def refusal_is_said(run):
    """The line says why; a setting changed redraws the page and the line stays; an amount accepted clears it."""
    ids = [b["id"] for b in fresh_guide(run)["boxes"]]
    type_into(run, 0, "abc")
    press(run, "Tab")
    run.wait_until("(text) => document.querySelector('#cg-have-msg').textContent === text", arg=YARDS_REFUSAL)
    settle(run)
    refused = run.js(BOXES)
    waste = run.js("() => Q.store.state.quilt.wastePercent")
    run.page.locator("#cg-waste").fill(str(waste + 5))
    press(run, "Tab")
    run.wait_until("(waste) => Q.store.state.quilt.wastePercent === waste", arg=waste + 5)
    settle(run)
    redrawn = run.js(BOXES)
    type_into(run, 0, "1")
    press(run, "Tab")
    saved(run, ids[0], 1)
    settle(run)
    accepted = run.js(BOXES)
    run.check("guide_buy: a refused HAVE box says why, keeps saying it through a redraw, and an accepted amount clears it",
              refused["message"] == YARDS_REFUSAL and refused["boxes"][0]["invalid"] == "true" and refused["boxes"][0]["value"] == ""
              and redrawn["message"] == YARDS_REFUSAL and redrawn["boxes"][0]["invalid"] == "true"
              and accepted["message"] == "" and accepted["boxes"][0]["invalid"] is None,
              refused=refused, redrawn=redrawn, accepted=accepted)
    run.page.locator("#cg-waste").fill(str(waste))
    press(run, "Tab")
    run.wait_until("(waste) => Q.store.state.quilt.wastePercent === waste", arg=waste)


def on_hand_survives_reload(run):
    ids = [b["id"] for b in fresh_guide(run)["boxes"]]
    type_into(run, 0, "2")
    press(run, "Tab")
    saved(run, ids[0], 2)
    stored = run.save_and_reopen()
    open_guide(run)
    after = run.js(BOXES)
    run.check("guide_buy: an amount on hand survives a reload",
              stored["ok"] and after["boxes"][0]["value"] == "2" and after["onHand"].get(ids[0]) == {"amount": 2, "unit": "yard"}, after=after)


def to_buy_section(run):
    """Cream with nothing on hand is short by all it needs; Navy with plenty is left out, and its BUY says what is left over."""
    boxes = fresh_guide(run)["boxes"]
    type_into(run, 1, "100")
    press(run, "Tab")
    saved(run, boxes[1]["id"], 100)
    guide = run.js(GUIDE)
    lines = run.js(TO_BUY)
    cream = next(f["needed"] for f in guide["fabrics"] if f["name"].startswith("A Cream"))
    navy_buy = run.js("() => [...document.querySelectorAll('#cutting-page [data-have]')][1].closest('tr').cells[4].textContent.trim()")
    run.check("guide_buy: To buy counts a fabric with nothing under HAVE in full, leaves out one with enough, and lists the backing",
              lines[:1] == [IN_FULL] and "A Cream: " + cream in lines and not any(line.startswith("B Navy") for line in lines)
              and any(line.startswith("Backing: ") for line in lines) and navy_buy.startswith("enough, ") and navy_buy.endswith(" left over"),
              lines=lines, cream=cream, navy_buy=navy_buy)


def print_saves_a_focused_box(run):
    """Ctrl+P sends no change event: beforeprint saves the box being typed in, and the paper shows its amount."""
    ids = [b["id"] for b in fresh_guide(run)["boxes"]]
    type_into(run, 0, "3")
    try:
        printed = run.js("() => { window.dispatchEvent(new Event('beforeprint')); return (" + PRINTED_ROWS + ")(); }")
        settle(run)
        settled = run.js(PRINTED_ROWS)
    finally:
        run.js("() => window.dispatchEvent(new Event('afterprint'))")
    run.check("guide_buy: Ctrl+P saves a HAVE box being typed in, and prints its amount",
              run.js(SAVED_AMOUNT, [ids[0], 3]) and printed[:1] and printed[0][1] == "3 yd"
              and settled == printed, printed=printed, settled=settled)
    fresh_guide(run)
    type_into(run, 0, "3")
    text = " ".join(pdf_text(run.page.pdf(format="Letter")).split())
    run.check("guide_buy: a Letter PDF includes the focused amount against Cream",
              "A Cream 29⅛″ 1 yd 3 yd" in text and run.js(SAVED_AMOUNT, [ids[0], 3]), text=text)
    close_guide(run)


def binding_grain_switches_between_straight_and_bias(run):
    """#cg-binding-grain switches between straight crosswise WOF and 45° continuous bias tube, updating the supply table
    and omitting quilt.bindingGrain when switched back to straight."""
    if not run.js(GUIDE_OPEN):
        open_guide(run)
    initial = run.js("""() => {
      const sel = document.querySelector('#cg-binding-grain');
      return { value: sel ? sel.value : null, hasProp: Object.prototype.hasOwnProperty.call(Q.store.state.quilt, 'bindingGrain') };
    }""")
    run.page.select_option("#cg-binding-grain", "bias")
    saved_bias = run.wait_until("() => Q.store.state.quilt.bindingGrain === 'bias'")
    settle(run)
    bias_text = run.js("() => document.querySelector('#cutting-page').textContent")
    run.page.select_option("#cg-binding-grain", "straight")
    cleared = run.wait_until("() => !Object.prototype.hasOwnProperty.call(Q.store.state.quilt, 'bindingGrain')")
    settle(run)
    straight_text = run.js("() => document.querySelector('#cutting-page').textContent")
    run.check("guide_buy: #cg-binding-grain switches supply table to Binding (45° bias) and omits bindingGrain when straight",
              initial == {"value": "straight", "hasProp": False}
              and saved_bias and "Binding (45° bias)" in bias_text and "continuous 45° bias tube" in bias_text
              and cleared and "Binding (45° bias)" not in straight_text and "Binding" in straight_text,
              initial=initial, saved_bias=saved_bias, cleared=cleared)


def run(run):
    run.open_app()
    choose_binding_fabric(run)
    list_keeps_focus_through_a_redraw(run)
    arrows_reach_every_fabric(run)
    make_two_hides_the_list(run)
    charm_square_fabric_is_disabled(run)
    choosing_an_unused_fabric_moves_no_letter(run)
    binding_choice_survives_reload(run)
    delete_the_fabric_then_undo(run)
    tab_between_boxes_keeps_focus(run)
    enter_shows_the_amount_as_written(run)
    typing_survives_the_picture(run)
    fraction_is_read(run)
    refusal_is_said(run)
    on_hand_survives_reload(run)
    to_buy_section(run)
    print_saves_a_focused_box(run)
    right_press_does_not_hold_redraws(run)
    press_on_a_settings_list_does_not_hold_redraws(run)
    bare = make_a_check(run)
    shift_tab_to_show_keeps_focus(run)
    type_then_click_the_next_box(run)
    type_then_press_show(run, bare)
    binding_grain_switches_between_straight_and_bias(run)
