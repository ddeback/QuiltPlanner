"""Exercise the preview and commit boundary with the saved 48-inch sampler."""
import base64
import json
from pathlib import Path

from page_state import CONFIRM_GONE, FINISH_READ, HOLD_READ, NAME_IS, SET_SELECTION
from sections.block_library import FILE, LAYOUT, open_library
from sections.builder import CORNERS, click_corners, open_drawing_board
from sections.fabric import FABRIC_PROJECT, PHOTO

NAME = "plan"
REPO = Path(__file__).resolve().parents[3]
SAMPLER = (REPO / "examples/Mixed-sampler-48.quilt").read_text(encoding="utf-8")
PINWHEEL = REPO / "samples/pinwheel.quilt"


def delayed_open(run):
    page = run.open_app()
    run.js("s => Q.store.importProjectFile(s)", SAMPLER)
    run.js(HOLD_READ, "text")
    page.set_input_files("#open-input", PINWHEEL)
    run.click("#q-target")
    page.fill("#target-height", "52")
    run.check("plan: the sampler has an applicable 48 × 52 preview during the read",
              "48″ × 52″" in page.inner_text("#plan-status") and page.is_enabled("#plan-apply"))
    run.js(FINISH_READ, False)
    run.wait_until(NAME_IS, arg="Pinwheel")
    run.check("plan: opening Pinwheel dismisses the sampler preview", not page.is_visible("#plan-apply"))
    # Try the old button even if it is hidden, then flush the autosave before reopening.
    page.eval_on_selector("#plan-apply", "button => button.click()")
    expected = json.loads(PINWHEEL.read_text(encoding="utf-8"))
    run.check("plan: the old Apply cannot change Pinwheel", json.loads(run.js(FILE)) == expected)
    saved = run.save_and_reopen()
    page = run.page
    state = run.state()
    run.check("plan: Pinwheel reopens with all 128 pieces, fabrics and dimensions intact",
              saved["ok"] and state["pieces"] == 128 and state["quilt"] == [40, 40]
              and json.loads(run.js(FILE)) == expected, state=state)

    # A confirmation above the border dialog can also outlive the project.
    run.js("s => Q.store.importProjectFile(s)", SAMPLER)
    run.js("() => Q.quiltTools.open('changeBorder', {node: 'border:0'})")
    run.click("#border-unlink")
    page.locator("dialog[open] [value=yes]").wait_for()
    run.js("s => Q.store.importProjectFile(s)", PINWHEEL.read_text(encoding="utf-8"))
    run.check("plan: opening a quilt cancels the old border tool and Unlink question",
              not page.locator("dialog[open]").count() and json.loads(run.js(FILE)) == expected)


# Hold the real library writes until the next draft opens. Wait for all submitted
# writes so a repeated Save cannot hide behind the first completion.
HOLD_BLOCK_SAVE = """() => {
  const add = Q.savedBlocks.add, writes = [];
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  Q.savedBlocks.add = (...args) => {
    const write = gate.then(fail => {
      if (fail) throw new Error('First write failed');
      return add(...args);
    });
    writes.push(write);
    return write;
  };
  window.finishBlockSave = async fail => {
    Q.savedBlocks.add = add;
    release(fail);
    return (await Promise.allSettled(writes)).map(write => write.status);
  };
}"""


def block_save_receipts(run):
    page = run.open_app()
    open_library(run)
    rows = "async () => (await Q.savedBlocks.list()).map(row => row.name)"
    run.click("#bl-draft")
    page.fill("#draft-name", "First")
    # A successful request can still roll back. Abort the actual transaction.
    run.js("""() => {
      const add = IDBObjectStore.prototype.add;
      IDBObjectStore.prototype.add = function (...args) {
        const request = add.apply(this, args);
        if (this.name === 'blocks') {
          IDBObjectStore.prototype.add = add;
          request.onsuccess = () => this.transaction.abort();
        }
        return request;
      };
    }""")
    run.click("#draft-apply")
    page.locator("#draft-status.plan-error").wait_for()
    run.check("plan: transaction abort leaves the draft editable without a receipt",
              page.input_value("#draft-name") == "First" and page.is_enabled("#draft-apply")
              and not page.inner_text("#bl-status") and run.js(rows) == [])

    for name, submit, expected in [("First", "#draft-apply", ["First"]), ("Churn Dash", "#bl-save", ["First", "Churn Dash"])]:
        if submit == "#bl-save":
            run.click("#bl-samples")
            run.click("[data-block=churn-dash]")
        run.js("""() => {
          const list = Q.savedBlocks.list;
          Q.savedBlocks.list = async () => {
            Q.savedBlocks.list = list;
            throw new Error('List failed');
          };
        }""")
        run.click(submit)
        retry = page.locator("#bl-status button")
        retry.wait_for()
        notice = page.inner_text("#bl-status")
        run.check(f"plan: {name} has a receipt even if the first refresh fails",
                  f"Saved “{name}”" in notice and "refresh" in notice and run.js(rows) == expected
                  and not page.is_visible("#draft-dialog") and not page.is_visible("#bl-save"), notice=notice)
        retry.click()
        page.locator("#bl-cards [aria-pressed=true]").wait_for()
        run.check(f"plan: retrying the list selects {name} without another Add",
                  page.inner_text("#bl-cards [aria-pressed=true] strong") == name and run.js(rows) == expected)

    run.click("#bl-draft")
    page.fill("#draft-name", "Later")
    run.js(HOLD_BLOCK_SAVE)
    run.click("#draft-apply")
    # Invalidate just the parent while the child is still waiting for commit.
    run.js("""() => {
      document.querySelector('#block-library').close();
      document.querySelector('#btn-blocks').click();
    }""")
    run.js("() => window.finishBlockSave(false)")
    run.check("plan: a committed draft does not notify a reopened parent",
              page.is_visible("#block-library[data-source=samples]") and not page.inner_text("#bl-status")
              and run.js(rows) == ["First", "Churn Dash", "Later"])


def delayed_picker_saves(run):
    page = run.open_app()
    run.js(FABRIC_PROJECT)
    run.js("""() => {
      const add = Q.savedBlocks.add;
      window.pickerWrites = [];
      Q.savedBlocks.add = (name, text) => {
        let release;
        const gate = new Promise(resolve => { release = resolve; });
        const write = gate.then(fail => {
          if (fail) throw new Error('Write failed');
          return add(name, text);
        });
        pickerWrites.push({ name, finish(fail) {
          release(fail);
          return Promise.allSettled([write]);
        } });
        return write;
      };
    }""")

    def submit(piece, title):
        run.js(SET_SELECTION, [piece])
        run.click("#s-save-block")
        run.check(f"plan: new selection for {title!r} starts enabled",
                  page.is_enabled("#bl-title") and page.is_enabled("#bl-save"))
        page.fill("#bl-title", title)
        run.click("#bl-save")
        page.focus("#bl-title")
        page.keyboard.type("!")
        page.dispatch_event("#bl-save", "click")
        run.check(f"plan: the submitted title {title!r} is frozen",
                  page.input_value("#bl-title") == title and page.is_disabled("#bl-title")
                  and page.is_disabled("#bl-save") and page.get_attribute("#block-library", "data-draft"))

    submit("f2", "First")
    page.keyboard.press("Escape")
    submit("f3", "Second")
    run.js("() => pickerWrites[0].finish(false)")
    run.check("plan: the old receipt and cleanup cannot unlock a second submission",
              page.input_value("#bl-title") == "Second" and page.is_disabled("#bl-title")
              and page.is_disabled("#bl-save") and not page.inner_text("#bl-status"))
    run.js("() => pickerWrites[1].finish(false)")
    page.locator("#bl-cards [aria-pressed=true]").wait_for()
    run.check("plan: both titles commit once and only the current receipt is shown",
              run.js("async () => (await Q.savedBlocks.list()).map(row => row.name)") == ["First", "Second"]
              and "Saved “Second”" in page.inner_text("#bl-status")
              and not page.get_attribute("#block-library", "data-draft"))
    page.keyboard.press("Escape")
    submit("f2", "Third")
    page.keyboard.press("Escape")
    submit("f3", "  Fourth  ")
    run.js("() => pickerWrites[2].finish(true)")
    run.check("plan: the old failure cannot affect the current draft",
              page.is_disabled("#bl-save") and not page.inner_text("#bl-status"))
    run.js("() => pickerWrites[3].finish(true)")
    page.locator("#bl-status.error").wait_for()
    run.check("plan: a failed write restores the exact draft and its controls",
              page.input_value("#bl-title") == "  Fourth  " and page.is_enabled("#bl-title")
              and page.is_enabled("#bl-save") and page.get_attribute("#block-library", "data-draft")
              and run.js("() => pickerWrites.map(w => w.name)") == ["First", "Second", "Third", "Fourth"])


def delayed_draft_saves(run):
    page = run.open_app()
    open_library(run)
    for fail, outcome in [(True, "rejected"), (False, "fulfilled")]:
        run.click("#bl-draft")
        page.fill("#draft-name", "First")
        run.js(HOLD_BLOCK_SAVE)
        run.click("#draft-apply")
        # An input event used to render the preview again and re-enable Save.
        page.focus("#draft-name")
        page.keyboard.type("!")
        disabled = page.is_disabled("#draft-apply")
        page.eval_on_selector("#draft-apply", "button => button.click()")
        page.keyboard.press("Escape")
        run.click("#bl-draft")
        page.fill("#draft-name", "Second")
        status = page.inner_text("#draft-status")
        writes = run.js("fail => window.finishBlockSave(fail)", fail)
        run.check(f"plan: only one save of First is submitted ({outcome})",
                  disabled and writes == [outcome], writes=writes)
        visible = page.is_visible("#draft-dialog")
        run.check(f"plan: a late {outcome} save leaves Second open with its own status",
                  visible and page.input_value("#draft-name") == "Second"
                  and page.inner_text("#draft-status") == status and page.is_enabled("#draft-apply"))
        if visible:
            page.fill("#draft-name", "Second edited")
            run.check(f"plan: Second remains editable after the first save is {outcome}",
                      page.input_value("#draft-name") == "Second edited" and page.is_enabled("#draft-apply"))
            page.keyboard.press("Escape")
    run.check("plan: the library contains only the completed First draft",
              run.js("async () => (await Q.savedBlocks.list()).map(row => row.name)") == ["First"])


def draft_during_reads(run):
    page = run.open_app()
    run.js("s => Q.store.importProjectFile(s)", SAMPLER)
    run.js(HOLD_READ, "decode")
    image = base64.b64decode(run.js(PHOTO))
    page.set_input_files("#fabric-input", [{"name": name + ".png", "mimeType": "image/png", "buffer": image}
                                           for name in ("Late", "Last")])
    page.wait_for_function("() => !!window.finishRead")
    open_library(run)
    run.click("#bl-draft")
    page.fill("#draft-name", "In progress")
    page.select_option("#draft-first", label="Mustard")
    page.select_option("#draft-second", label="Navy")
    page.select_option("#draft-type", "hst")
    first = page.locator("#draft-board [data-cell='0']")
    first.click()
    cell = first.get_attribute("aria-label")
    page.keyboard.press("ArrowRight")
    palette = [page.input_value(field) for field in ("#draft-first", "#draft-second")]
    run.js(FINISH_READ, False)
    page.wait_for_function("() => Q.store.state.fabrics.at(-1).name === 'Last'")
    run.check("plan: two completed uploads preserve the draft, selected fabrics and undo",
              page.is_visible("#draft-dialog") and page.input_value("#draft-name") == "In progress"
              and "Half-square triangle" in cell and first.get_attribute("aria-label") == cell
              and [page.input_value(field) for field in ("#draft-first", "#draft-second")] == palette
              and page.is_enabled("#draft-undo") and run.js("() => document.activeElement.dataset.cell") == "1")
    run.click("#draft-undo")
    run.check("plan: draft undo still restores the original square", "Square" in first.get_attribute("aria-label"))
    page.select_option("#draft-first", label="Last")
    first.click()
    run.click("#draft-apply")
    page.locator("#block-library[data-source=saved] .bl-card").wait_for()
    run.check("plan: the saved draft can use a newly uploaded fabric",
              run.js("""async () => {
                const [row] = await Q.savedBlocks.list(), data = JSON.parse(row.text);
                const last = data.fabrics.find(f => f.name === 'Last');
                return row.name === 'In progress' && data.blocks[0].parts.some(p => p.fabricId === last?.id);
              }"""))
    page.keyboard.press("Escape")

    run.js(HOLD_READ, "text")
    page.set_input_files("#open-input", PINWHEEL)
    open_library(run)
    run.click("#bl-draft")
    page.select_option("#draft-source", label="Ohio Star · 12″")
    page.fill("#draft-name", "Variation")
    page.select_option("#draft-action", "replace")
    run.js(FINISH_READ, False)
    prompt = page.locator("dialog[open] .confirm-text")
    prompt.wait_for()
    run.check("plan: Open asks before discarding a draft", "discard the block draft" in prompt.inner_text())
    page.click("dialog[open] [value=no]")
    run.wait_until(CONFIRM_GONE)
    run.js("() => Q.quiltEdits.applyChange(Q.resizeDesign.resize(Q.store.state, 60))")
    run.check("plan: the draft survives cancellation and cannot overwrite a changed source with the same id",
              page.is_visible("#draft-dialog") and page.input_value("#draft-name") == "Variation"
              and page.is_disabled("#draft-apply") and "linked block changed" in page.inner_text("#draft-status"))
    page.select_option("#draft-action", "save")
    run.check("plan: a changed source still allows saving a variation", page.is_enabled("#draft-apply"))


def picker_drafts_during_open(run):
    page = run.open_app()
    expected = json.loads(PINWHEEL.read_text(encoding="utf-8"))
    for draft, value, approve in [("block name", "  Family block  ", False), ("block name", "Keep it", True),
                                  ("colour choice", "#12", False), ("colour choice", "#123456", False),
                                  ("colour choice", "#123456", True), ("colour choice", None, False)]:
        block = draft == "block name"
        field = "#bl-title" if block else ".colour-dialog .cp-hex input"
        selection = ["f2"] if block else []
        run.js(FABRIC_PROJECT)
        run.js(SET_SELECTION, selection)
        original = run.js(FILE)
        run.js(HOLD_READ, "text")
        page.set_input_files("#open-input", PINWHEEL)
        run.click("#s-save-block" if block else "#q-bg")
        initial = page.input_value(field)
        page.fill(field, "Edited" if block else "#abcdef")
        page.fill(field, initial)
        run.check(f"plan: reverting {draft} clears its marker ({value}, {approve})",
                  not page.locator("dialog[open][data-draft]").count())
        if value:
            page.fill(field, value)
        run.js(FINISH_READ, False)
        if value:
            prompt = page.locator("dialog[open] .confirm-text")
            prompt.wait_for()
            run.check(f"plan: delayed Open names the {draft} ({value}, {approve})",
                      "discard the " + draft in prompt.inner_text())
            run.click("dialog[open] [value=yes]" if approve else "dialog[open] [value=no]")
            run.wait_until(CONFIRM_GONE)
        if value and not approve:
            run.check(f"plan: Cancel preserves {draft} {value!r} and the original selection",
                      page.is_visible(field) and page.input_value(field) == value and run.js(FILE) == original
                      and run.js("() => [...Q.editor.selection]") == selection)
            page.keyboard.press("Escape")
        else:
            run.wait_until(NAME_IS, arg="Pinwheel")
            page.locator(".colour-dialog").wait_for(state="detached")
            run.check(f"plan: Open replaces the {draft} ({value}) without applying it",
                      not page.locator("dialog[open]").count() and json.loads(run.js(FILE)) == expected)
        run.close_sheet()


def dialog_cleanup(run):
    page = run.open_app()
    run.js("s => Q.store.importProjectFile(s)", SAMPLER)
    open_library(run)
    counts = run.js("""async () => {
      const $ = id => document.getElementById(id);
      const close = dialog => new Promise(resolve => {
        dialog.addEventListener('close', () => resolve(), { once: true });
        dialog.close();
      });
      const subscribe = Q.store.onDesignChange;
      let active = 0, studio = 0, guide = 0, printed = 0;
      Q.store.onDesignChange = fn => {
        const stop = subscribe(fn);
        active++;
        return () => { active--; stop(); };
      };
      const draft = $('draft-dialog'), cuts = $('cutting-dialog');
      const print = window.print;
      try {
        for (let i = 0; i < 20; i++) {
          $('bl-draft').click();
          if (i === 0) {
            $('draft-fill').click();
            const oldClose = close(draft);
            $('bl-draft').click();
            await oldClose;
          }
          const live = $('draft-board').querySelector('[data-cell]');
          const subscribed = active === 1;
          live?.click();
          const painted = !$('draft-undo').disabled;
          $('draft-undo').click();
          const restored = $('draft-undo').disabled;
          await close(draft);
          $('draft-fill').click();
          if (live && subscribed && painted && restored && active === 0 && !$('draft-board').onkeydown &&
              !document.querySelector('#draft-board *, #draft-count option, #draft-source option, #draft-first option, #draft-second option')) studio++;
        }
        await close($('block-library'));
        window.print = () => {
          if ($('print-area').querySelector('.cg-page')) printed++;
          window.dispatchEvent(new Event('afterprint'));
        };
        for (let i = 0; i < 20; i++) {
          $('btn-cutting').click();
          if (i === 0) {
            $('cutting-page').querySelector('[data-section="assembly"]').open = true;
            const oldClose = close(cuts);
            $('btn-cutting').click();
            await oldClose;
            await Q.cuttingGuide.print();
          }
          const live = $('cutting-page').querySelector('[data-section="assembly"][open]') &&
            $('cutting-page').querySelector('[data-row]') && $('cg-binding-fabric').options.length;
          await close(cuts);
          if (live && $('cg-jumps').hidden && !$('cg-jumps').querySelector('span').textContent &&
              !document.querySelector('#cutting-page *, #cg-binding-fabric option, #cg-methods div *, #print-area *')) guide++;
        }
        return { studio, guide, printed };
      } finally {
        window.print = print;
        Q.store.onDesignChange = subscribe;
      }
    }""")
    run.check("plan: twenty Studio sessions release their listeners, sources and boards",
              counts["studio"] == 20, counts=counts)
    run.check("plan: twenty guides release their pages and a same-task reopen can print",
              counts["guide"] == 20 and counts["printed"] == 1, counts=counts)
    run.js("s => Q.store.importProjectFile(s)", PINWHEEL.read_text(encoding="utf-8"))
    run.check("plan: replacing the sampler leaves no retired guide or draft",
              not page.locator("#cutting-page *, #draft-board *, #draft-source option").count())


def drawing_during_open(run):
    page = run.open_app()
    original = run.js(FILE)
    run.js(HOLD_READ, "text")
    page.set_input_files("#open-input", PINWHEEL)
    open_drawing_board(run)
    click_corners(run, [(0.2, 0.2), (0.8, 0.3), (0.7, 0.7), (0.4, 0.8)])
    run.click("#draw-close")
    page.fill("#shape-name", "My unique kite")
    corners = run.js(CORNERS)
    run.js(FINISH_READ, False)
    prompt = page.locator("dialog[open] .confirm-text")
    prompt.wait_for()
    run.check("plan: delayed Open identifies the unsaved shape", "discard the shape draft" in prompt.inner_text())
    page.click("dialog[open] [value=no]")
    run.wait_until(CONFIRM_GONE)
    run.check("plan: cancelling keeps the project, shape name and all four editable corners",
              run.js(FILE) == original and page.is_visible("#shape-dialog") and page.is_enabled("#shape-save")
              and page.input_value("#shape-name") == "My unique kite" and run.js(CORNERS) == corners and len(corners) == 4)


def preview_purchase(run):
    page = run.open_app()
    run.js("""() => {
      const entry = Q.blockLibrary.samples(Q.sampleQuiltFiles).find(b => b.slug === 'nine-patch');
      const block = Q.blockLibrary.stateOf(entry), fabricId = block.fabrics[0].id;
      const grid = block.layout.centre.grids[0];
      let n = 0;
      const id = prefix => prefix + ++n;
      const centre = Q.editCore.preview(block, Q.blocks.changeBlocks(block, grid.id, { across: 3, down: 3 }, id));
      const state = Q.editCore.preview(centre, Q.borders.addBorder(centre, { width: 1.875, fabricId }, id));
      state.quilt.onHand = { [fabricId]: { unit: 'yard', amount: 1 } };
      Q.store.importProjectFile(Q.projectFiles.exportProjectFile(state));
    }""")
    run.click("#q-target")
    page.fill("#target-width", "40.5")
    page.fill("#target-height", "40.5")
    rows = page.locator(".plan-amounts tbody tr").all_inner_texts()
    run.check("plan: Cream still needs 1⅛ yd but the new strips require buying ¼ yd instead of ⅛ yd",
              [r.split() for r in rows] == [["Cream", "·", "to", "buy", "⅛", "yd", "¼", "yd"]], rows=rows)


def plan_tools(run):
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
    run.check("plan: an impossible fit disables Apply and removes proposed fabric amounts",
              page.is_disabled("#plan-apply") and not page.locator(".plan-amounts").count())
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
    page.fill("#feature-inset", "1/0″")
    run.check("plan: invalid frame width clears proposals and prevents committing the previous preview",
              page.is_disabled("#plan-apply") and not page.locator(".plan-amounts").count()
              and not page.inner_text("#feature-details") and "frame width" in page.inner_text("#plan-status"))
    page.fill("#feature-inset", "1/2″")
    run.check("plan: a marked half inch previews a frame without editing the quilt",
              page.is_enabled("#plan-apply") and "Frame each side ½″" in page.inner_text("#feature-details")
              and run.js(FILE) == original)
    page.fill("#feature-inset", "0″")
    run.check("plan: zero removes the extra frame", page.is_enabled("#plan-apply")
              and "Frame each side" not in page.inner_text("#feature-details"))
    page.select_option("#feature-row", label="3")
    run.check("plan: a feature cannot overhang the grid", page.is_disabled("#plan-apply"))
    page.select_option("#feature-row", label="1")
    run.click("#plan-apply")
    run.close_sheet()
    run.check("plan: feature and five other blocks remain linked", run.js(LAYOUT)[2:] == [6, True])
    run.check("plan: assembly has a map and lettered sections",
              run.js("""() => {
                  const s = Q.store.state, html = Q.assemblyViews.html(s, Q.cuttingPage.build(s));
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
              page.is_disabled("#plan-apply") and "1″ left over" in page.inner_text("#plan-status")
              and not page.locator(".plan-amounts").count() and not page.inner_text("#pieced-counts"))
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
                  const s = Q.store.state, html = Q.assemblyViews.html(s, Q.cuttingPage.build(s));
                  return html.includes('as-pieced-border') && html.includes('48½″') &&
                    s.layout.borders[0].pattern.direction === 'counterclockwise';
              }"""))
    patterned = run.js(FILE)
    run.click('#inspector [data-change="changePiecedBorder"]')
    run.check("plan: Whole quilt opens the existing pieced border without changing its direction",
              page.inner_text("#plan-title") == "Change pieced border"
              and page.input_value("#pieced-direction") == "counterclockwise"
              and page.is_disabled("#plan-apply"))
    page.keyboard.press("Escape")
    run.close_sheet()
    corner = run.js("() => Q.store.state.layout.borders[0].own.topLeft.id")
    run.js(SET_SELECTION, [corner])
    run.click('#inspector .border-section [data-change="changePiecedBorder"]')
    page.select_option("#pieced-style", "keys")
    run.check("plan: selecting a corner opens the same editor and previews a replacement",
              page.is_enabled("#plan-apply") and "20 repeats" in page.inner_text("#pieced-counts")
              and run.js(FILE) == patterned)
    run.click("#plan-apply")
    run.close_sheet()
    run.check("plan: the selected layer uses the new pattern",
              run.js("() => Q.store.state.layout.borders[0].pattern.style") == "keys")
    run.click("#btn-undo")
    run.check("plan: undo an edited pattern with all its original patches", run.js(FILE) == patterned)
    run.check("plan: a pieced border permits a feature but cannot be resized by Find a finished size",
              page.locator("#q-target").count() == 0 and page.locator("#q-feature").count() == 1)
    run.click("#q-feature")
    run.click("#plan-apply")
    run.close_sheet()
    run.check("plan: assembly retains the sawteeth and the new feature together",
              run.js("""() => {
                  const s = Q.store.state, html = Q.assemblyViews.html(s, Q.cuttingPage.build(s));
                  return html.includes('as-section-map') && html.includes('as-pieced-border') &&
                    html.includes('26½″') && html.includes('48½″');
              }"""))
    run.click("#btn-undo")
    run.check("plan: undoing the feature keeps every sawtooth", run.js(FILE) == patterned)
    run.click("#btn-undo")
    run.check("plan: one undo returns to the plain border", run.js(FILE) == original)


def run(run):
    run.isolated_groups(plan_tools, delayed_open, block_save_receipts, delayed_picker_saves, delayed_draft_saves, draft_during_reads,
                        picker_drafts_during_open, dialog_cleanup, drawing_during_open, preview_purchase)
