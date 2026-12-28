"""Hold real chooser events apart from file reads and project replacement."""

import base64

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


def run(run):
    run.isolated_groups(later_open, photo_after_open, same_project)
