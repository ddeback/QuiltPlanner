"""Shared browser checks for quilt state, selection, notifications and dialogs."""

# Quilt and selection
CAN_UNDO = "() => Q.store.canUndo()"
NOTHING_TO_UNDO = "() => !Q.store.canUndo()"
LOCKED_IS = "(locked) => Q.store.state.locked === locked"
SET_LOCKED = "(isLocked) => Q.store.setLocked(isLocked)"
SNAPSHOT = "() => Q.store.snapshot()"
NAME_IS = "(name) => Q.store.state.name === name"
PIECE_COUNT_IS = "(n) => Q.store.state.pieces.length === n"
GRID_COUNT_IS = "(n) => Q.store.state.layout.centre.grids.length === n"
SELECTION_SIZE_IS = "(n) => Q.editor.selection.size === n"
SET_SELECTION = "(ids) => Q.editor.setSelection(ids)"

# Hold exactly one Open or photo read until the test changes the project or selection.
HOLD_READ = """(method) => {
  const target = method === 'text' ? File.prototype : HTMLImageElement.prototype;
  const read = target[method];
  target[method] = function () {
    target[method] = read;
    return new Promise((resolve, reject) => {
      window.finishRead = async (fail) => fail ? reject(new Error('Old read failed')) : resolve(await read.call(this));
    });
  };
}"""
FINISH_READ = "(fail) => window.finishRead(fail)"

# Canvas and focus
CANVAS = "#stage .quilt-canvas"
CANVAS_FOCUSED = f"() => document.activeElement === document.querySelector('{CANVAS}')"
CAN_PAN = "() => document.querySelector('#stage').classList.contains('can-pan')"
FOCUSED_ID = "() => document.activeElement && document.activeElement.id"
NOTHING_FOCUSED = "() => { document.activeElement && document.activeElement.blur(); document.querySelector('#toast').textContent = ''; }"
TWO_FRAMES = "() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))"

# Notifications
TOAST_IS = "(text) => document.querySelector('#toast').textContent === text"
CLEAR_TOAST = "() => { document.querySelector('#toast').textContent = ''; }"
NOTICE_SAYS = "(text) => { const t = document.querySelector('#notice-text'); return !!t && t.textContent.includes(text); }"
NOTICE_AND_QUILT = """() => ({ noticeBottom: document.querySelector('#notice').getBoundingClientRect().bottom,
  quiltTop: document.querySelector('#stage .quilt-bg').getBoundingClientRect().top })"""

# Dialogs
HELP_OPEN = "() => document.querySelector('#help-dialog').open"
HELP_CLOSED = "() => !document.querySelector('#help-dialog').open"
SHAPE_DIALOG_OPEN = "() => document.querySelector('#shape-dialog').open"
SHAPE_DIALOG_CLOSED = "() => !document.querySelector('#shape-dialog').open"
CONFIRM_OPEN = "() => !!document.querySelector('dialog.modal-sm[open]')"
CONFIRM_GONE = "() => !document.querySelector('dialog .confirm-text')"
