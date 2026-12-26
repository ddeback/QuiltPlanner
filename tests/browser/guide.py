"""Cutting guide controls shared by the editor, guide and print checks."""

GUIDE_OPEN = "() => document.querySelector('#cutting-dialog').open"
GUIDE_CLOSED = "() => !document.querySelector('#cutting-dialog').open"
GUIDE_SETTLED = """() => { const d = document.querySelector('#cutting-dialog'); return d.open && d.getAnimations({ subtree: true }).length === 0; }"""
# Compare the instruction independently of its optional cutting reference.
# guide_packet and mixed_grid check the references in the displayed rows.
ROW_WORDS = r"""el => {
  const main = el.cloneNode(true);
  main.querySelector('.cg-ref')?.remove();
  return main.textContent.replace(/\s+/g, ' ').trim();
}"""
BINDING_LIST = "#cg-binding-fabric"
TICK_SAVED = "([key, count]) => (Q.store.state.quilt.cutDone || {})[key] === count"


def open_guide(run, *, if_needed=False):
    """Wait until the opening animation settles before reading the guide or measuring its contents."""
    run.open_dialog_button("#btn-cutting", GUIDE_SETTLED, already_open_js=GUIDE_OPEN if if_needed else None)


def close_guide(run, **options):
    run.page.click("#cutting-dialog .modal-head [data-close]", **options)
    run.wait_until(GUIDE_CLOSED)
