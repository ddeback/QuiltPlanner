"""Release PNG encoders in a different order from the Export dialogs that submitted them."""

import json
import struct

from page_state import CLEAR_TOAST, NAME_IS
from sections.files_and_storage import quilt_file

NAME = "export_sessions"

HOLD = """key => {
  const canvas = HTMLCanvasElement.prototype, encode = canvas.toBlob;
  window.encoders ??= {};
  canvas.toBlob = function (done, ...args) {
    canvas.toBlob = encode;
    window.encoders[key] = fail => new Promise(resolve => {
      delete window.encoders[key];
      const finish = blob => { done(blob); resolve(); };
      if (fail) finish(null);
      else encode.call(this, finish, ...args);
    });
  };
}"""
DIALOG = """() => {
  const button = document.querySelector('#export-go');
  return [document.querySelector('#export-dialog').open, button.disabled, button.classList.contains('busy')];
}"""


def start(run, key):
    run.js(HOLD, key)
    run.click("#export-go")
    run.wait_until("key => !!window.encoders[key]", arg=key)


def download(run, key):
    with run.page.expect_download() as completed:
        run.js("key => window.encoders[key](false)", key)
    file = completed.value
    data = file.path().read_bytes()
    return file.suggested_filename, struct.unpack(">II", data[16:24])


def run(run):
    page = run.open_app()
    first = quilt_file("First")
    second = json.loads(quilt_file("Second"))
    second["layout"]["centre"]["width"] = 16
    incoming = {"name": "second.quilt", "mimeType": "application/json", "buffer": json.dumps(second).encode()}
    for outcome in ("success", "failure"):
        run.js("text => Q.store.importProjectFile(text)", first)
        run.click("#btn-export")
        page.select_option("#export-dpi", "50")
        start(run, "first")
        page.keyboard.press("Escape")
        page.set_input_files("#open-input", incoming)
        run.wait_until(NAME_IS, arg="Second")
        run.click("#btn-export")
        run.js(CLEAR_TOAST)
        ready = run.js(DIALOG)
        run.check(f"Export: fresh controls before old {outcome}", ready == [True, False, False], dialog=ready)
        if ready[1]:
            return
        start(run, "second")
        if outcome == "success":
            file = download(run, "first")
            run.check("Export: the earlier download has its original name and dimensions",
                      file == ("First.png", (600, 600)), file=file)
        else:
            run.js("() => window.encoders.first(true)")
        busy = run.js(DIALOG)
        run.check(f"Export: stale {outcome} cannot close, notify or reset the new submission",
                  busy == [True, True, True] and not run.toast(), dialog=busy, toast=run.toast())
        file = download(run, "second")
        run.check(f"Export: current submission still completes after stale {outcome}",
                  file == ("Second.png", (800, 600)) and not run.js(DIALOG)[0] and run.toast() == "Export ready", file=file)

    run.click("#btn-export")
    start(run, "old")
    # The previous close event is queued until after this new opening.
    run.js("""() => {
      document.querySelector('#export-dialog').close();
      document.querySelector('#btn-export').click();
    }""")
    start(run, "new")
    file = download(run, "new")
    run.js(CLEAR_TOAST)
    run.js("() => window.encoders.old(true)")
    run.check("Export: a same-project reopening owns its completion even if the old failure arrives last",
              file == ("Second.png", (800, 600)) and not run.js(DIALOG)[0] and not run.toast(), file=file)
