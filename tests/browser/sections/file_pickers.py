"""Hold real chooser events apart from file reads and project replacement."""

import base64
import json

from common import BOOTED
from page_state import CAN_UNDO, CLEAR_TOAST, CONFIRM_GONE, FINISH_READ, NAME_IS, SET_SELECTION
from sections.fabric import LOOKS, PHOTO, start_fabric
from sections.files_and_storage import hold_open, quilt_file

NAME = "file_pickers"


def choose(run, button):
    with run.page.expect_file_chooser() as picker:
        run.click(button)
    return picker.value


def photo(run, name):
    return {"name": name + ".png", "mimeType": "image/png", "buffer": base64.b64decode(run.js(PHOTO))}


def drop_photo(run, name):
    run.js("""([name, png]) => {
      const dataTransfer = new DataTransfer();
      const bytes = Uint8Array.from(atob(png), ch => ch.charCodeAt(0));
      dataTransfer.items.add(new File([bytes], name + '.png', { type: 'image/png' }));
      document.querySelector('[data-side-pane=fabrics]').dispatchEvent(new DragEvent('drop', { dataTransfer }));
    }""", [name, run.js(PHOTO)])


def reload_project(run):
    result = run.js("() => Q.store.flushPending()")
    run.page.reload()
    run.page.wait_for_function(BOOTED)
    return result["ok"]


def later_open(run):
    run.open_app()
    for action in ("cancel", "select"):
        start_fabric(run, ["f2"])
        hold_open(run, quilt_file("First").encode(), "text")
        picker = choose(run, "#btn-open")
        run.js(FINISH_READ, False)
        run.check(f"Open: first file cannot publish while waiting to {action} the second",
                  run.js(NAME_IS, "Fabric check") and run.js("() => [...Q.editor.selection]") == ["f2"] and not run.toast())
        if action == "cancel":
            run.page.dispatch_event("#open-input", "cancel")
            expected = "Fabric check"
        else:
            picker.set_files({"name": "second.quilt", "mimeType": "application/json", "buffer": quilt_file("Second").encode()})
            expected = "Second"
            run.wait_until(NAME_IS, arg=expected)
        run.check(f"Open: {action} survives reload", reload_project(run) and run.js(NAME_IS, expected))

    old = choose(run, "#btn-open")
    picker = choose(run, "#btn-open")
    old.element.evaluate("input => input.dispatchEvent(new Event('cancel'))")
    run.js("() => Q.store.rename('Changed while choosing')")
    picker.set_files({"name": "first.quilt", "mimeType": "application/json", "buffer": quilt_file("First").encode()})
    run.page.click("dialog[open] [value=no]")
    run.wait_until(CONFIRM_GONE)
    run.check("Open: late cancel cannot retire a newer picker or hide edits since launch", run.js(NAME_IS, "Changed while choosing") and run.js(CAN_UNDO))


def photo_after_open(run):
    run.open_app()
    run.click("[data-side-tab=fabrics]")
    start_fabric(run, ["f2"])
    hold_open(run, quilt_file("Incoming").encode(), "text")
    picker = choose(run, "#btn-upload-fabric")
    run.js(FINISH_READ, False)
    run.wait_until(NAME_IS, arg="Incoming")
    run.js(CLEAR_TOAST)
    before = run.js("() => Q.store.exportProjectFile()")
    run.js("""() => {
      window.decodes = 0;
      const decode = HTMLImageElement.prototype.decode;
      HTMLImageElement.prototype.decode = function () { ++window.decodes; return decode.call(this); };
    }""")
    picker.set_files(photo(run, "Outgoing"))
    run.check("Photos: project replacement rejects the original picker before decoding",
              run.js("() => window.decodes") == 0 and not run.js(CAN_UNDO) and not run.toast())
    run.check("Photos: no old photo saved in the new quilt",
              reload_project(run) and run.js("() => Q.store.exportProjectFile()") == before)


def same_project(run):
    run.open_app()
    run.click("[data-side-tab=fabrics]")
    _, original = start_fabric(run, ["f2"])
    picker = choose(run, "#btn-upload-fabric")
    run.js(SET_SELECTION, ["f3"])
    file = photo(run, "Blue")
    picker.set_files(file)
    run.wait_until("() => Q.store.state.fabrics.length === 4")
    run.check("Photos: choosing a file uses the launch selection, never a later one", run.js(LOOKS) == original)
    choose(run, "#btn-upload-fabric").set_files(file)
    run.wait_until("() => Q.store.state.fabrics.length === 5")
    run.page.set_input_files("#fabric-input", file)
    run.wait_until("() => Q.store.state.fabrics.length === 6")
    drop_photo(run, "Drop")
    run.wait_until("() => Q.store.state.fabrics.length === 7")
    run.check("Photos: same-file reselection, direct input and drop all reach the same quilt",
              run.js("() => Q.store.state.fabrics.slice(3).map(f => f.name)") == ["Blue", "Blue", "Blue", "Drop"]
              and run.js("() => Q.store.state.pieces.find(p => p.id === 'f3').fabricId === Q.store.state.fabrics.at(-1).id"))


def pattern_lifetime(run):
    page = run.open_app()
    file = photo(run, "Pattern")
    run.js("""() => {
      window.released = [];
      const release = URL.revokeObjectURL;
      URL.revokeObjectURL = url => { released.push(url); release.call(URL, url); };
    }""")
    empty = """() => {
      const d = document.querySelector('#import-dialog'), get = sel => d.querySelector(sel);
      return d.open && get('#import-go').disabled && get('#import-work').hidden &&
        !get('#import-summary').textContent && get('#import-cell').value === '3' &&
        get('#import-tri').checked && get('[name=import-mode]:checked').value === 'replace' &&
        !get('#import-preview > *, #import-svg > *, #import-palette > *');
    }"""
    image = "() => document.querySelector('#import-svg image')?.getAttribute('href')"
    hold_open(run, quilt_file("Declined").encode(), "text")
    run.click("#btn-import")
    page.set_input_files("#import-input", file)
    page.wait_for_selector("#import-preview > *", state="attached")
    installed = run.js(image)
    page.fill("#import-cell", "6.75")
    page.uncheck("#import-tri")
    page.check("[name=import-mode][value=add]")
    run.js(FINISH_READ, False)
    page.click("dialog[open] [value=no]")
    run.wait_until(CONFIRM_GONE)
    run.check("Import: declined Open retains the editable pattern", run.js(image) == installed
              and page.input_value("#import-cell") == "6.75" and not page.is_checked("#import-tri"))
    page.click("#import-dialog [data-close]")
    hold_open(run, quilt_file("Incoming").encode(), "text")
    run.click("#btn-import")
    run.check("Import: same project retains the image across close", run.js(image) == installed)
    picker = choose(run, "#import-change")
    run.js(FINISH_READ, False)
    page.click("dialog[open] [value=yes]")
    run.wait_until(NAME_IS, arg="Incoming")
    run.click("#btn-import")
    picker.set_files(file)
    run.check("Import: accepted Open clears the pattern and rejects an old chooser",
              run.js(empty) and run.js("url => released.filter(v => v === url).length", installed) == 1)

    page.set_input_files("#import-input", file)
    page.wait_for_selector("#import-preview > *", state="attached")
    current = run.js(image)
    run.js("""() => {
      const Native = window.Image;
      window.Image = function() {
        const img = new Native();
        Object.defineProperty(img, 'onload', {set(done) { window.late = {img, done}; }});
        return img;
      };
      window.restoreImage = () => { window.Image = Native; };
    }""")
    page.set_input_files("#import-input", file)
    pending = run.js("""async () => {
      restoreImage();
      await late.img.decode();
      Q.store.newProject(true);
      return late.img.src;
    }""")
    run.click("#btn-import")
    run.js("() => late.done()")
    run.check("Import: New retires both URLs exactly once and a delayed decode cannot restore the image",
              run.js(empty) and run.js("urls => urls.every(url => released.filter(v => v === url).length === 1)",
                                       [current, pending]))


def snap_steps(run):
    page = run.open_app()
    data = json.loads(quilt_file("Precise snap"))
    selected = """() => {
      const select = document.querySelector('#q-snap');
      return [+select.value, select.selectedOptions[0].textContent,
              Q.store.state.quilt.snapStep, JSON.parse(Q.store.exportProjectFile()).quilt.snapStep];
    }"""
    where = "() => Q.store.state.layout.centre.pieces[0].x"
    for step, label in [(1, "1″"), (0.5, "½″"), (0.25, "¼″"), (0.125, "⅛″"),
                        (1 / 16, "1/16″"), (1 / 64, "1/64″"), (0.123456, "0.123456″")]:
        data["quilt"]["snapStep"] = step
        run.js("text => Q.store.importProjectFile(text)", json.dumps(data))
        before, start = run.js(selected), run.js(where)
        page.focus("#stage .quilt-canvas")
        page.keyboard.press("Control+a")
        for _ in range(3):
            page.keyboard.press("ArrowRight")
        moved = run.js(where)
        expected = [step, label, step, step]
        saved = reload_project(run)
        run.check(f"Snap: {label} survives three arrow steps and reload without display rounding",
                  saved and before == expected and run.js(selected) == expected
                  and abs(moved - start - 3 * step) < 1e-12 and run.js(where) == moved,
                  initial=before, moved=moved, reopened=run.js(selected))
    run.reach("#q-snap")
    page.select_option("#q-snap", "0.25")
    run.check("Snap: explicitly choosing a preset retires the file-specific option",
              run.js(selected) == [0.25, "¼″", 0.25, 0.25] and page.locator("#q-snap option").count() == 4)


def run(run):
    run.isolated_groups(later_open, photo_after_open, same_project, pattern_lifetime, snap_steps)
