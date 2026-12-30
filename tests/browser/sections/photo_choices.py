"""A photo may join the library after its intended assignment has been superseded."""

from page_state import FINISH_READ, HOLD_READ, SET_SELECTION
from sections.blocks import LAY_NINE
from sections.fabric import RED, WHITE, click_fabric, start_fabric
from sections.file_pickers import choose, drop_photo, photo, reload_project

NAME = "photo_choices"
ON_F2 = "() => Q.store.fabricById(Q.store.state.pieces.find(p => p.id === 'f2').fabricId)?.name"
LIBRARY = "() => Q.store.state.fabrics.map(f => f.name)"


def hold_photo(run, name):
    run.js(HOLD_READ, "decode")
    run.page.set_input_files("#fabric-input", photo(run, name))


def release(run, name):
    run.js(FINISH_READ, False)
    run.wait_until("(name) => Q.store.state.fabrics.some(f => f.name === name)", arg=name)


def assignments(run):
    run.open_app()
    run.click("[data-side-tab=fabrics]")
    for index, expected in ((RED, "Red"), (WHITE, "White")):
        start_fabric(run, ["f2"])
        hold_photo(run, "Late")
        click_fabric(run, index)
        release(run, "Late")
        run.check(f"Photos: a later explicit choice of {expected} wins",
                  run.js(ON_F2) == expected and run.js(LIBRARY)[-1] == "Late")

    start_fabric(run, ["f2"])
    hold_photo(run, "First")
    drop_photo(run, "Second")
    run.wait_until("() => Q.store.state.fabrics.at(-1).name === 'Second'")
    release(run, "First")
    run.check("Photos: the latest drop wins and both photos persist",
              run.js(ON_F2) == "Second" and reload_project(run) and run.js(ON_F2) == "Second"
              and run.js(LIBRARY)[-2:] == ["Second", "First"])

    start_fabric(run, ["f2"])
    hold_photo(run, "Earlier")
    run.js("() => { window.finishEarlier = window.finishRead; }")
    hold_photo(run, "Later")
    run.js("() => window.finishEarlier(false)")
    run.wait_until("() => Q.store.state.fabrics.at(-1).name === 'Earlier'")
    before = run.js(ON_F2)
    release(run, "Later")
    run.check("Photos: the first decoder cannot paint while a newer one is pending",
              before == "White" and run.js(ON_F2) == "Later")

    start_fabric(run, ["f2"])
    hold_photo(run, "Roundtrip")
    run.js(SET_SELECTION, ["f3"])
    run.js(SET_SELECTION, ["f2"])
    release(run, "Roundtrip")
    run.check("Photos: returning to the original selection does not revive a request",
              run.js(ON_F2) == "White" and run.js("() => [...Q.editor.selection]") == ["f2"])

    start_fabric(run, ["f2"])
    hold_photo(run, "Moved")
    run.js("() => { Q.editor.nudge(1, 0); Q.editor.nudge(-1, 0); }")
    release(run, "Moved")
    run.check("Photos: moving a patch away and back retires its assignment", run.js(ON_F2) == "White")

    start_fabric(run, ["f2"])
    run.js("() => { Q.store.rename('Only the name changed'); Q.store.undo(); }")
    hold_photo(run, "BeforeRedo")
    run.click("#btn-redo")
    release(run, "BeforeRedo")
    run.check("Photos: Redo retires the request even when the selected piece is unchanged",
              run.js(ON_F2) == "White" and run.js("() => Q.store.state.name") == "Only the name changed")

    start_fabric(run, ["f2"])
    hold_photo(run, "DuringAdd")
    run.js("""() => {
      const stop = Q.store.subscribe(reason => {
        if (reason !== 'fabrics') return;
        stop();
        Q.editor.applyFabric('red');
      });
    }""")
    release(run, "DuringAdd")
    run.check("Photos: a choice made while adding to the library wins", run.js(ON_F2) == "Red")

    start_fabric(run, ["f2"])
    hold_photo(run, "Kept")
    run.js("() => { Q.store.rename('Other change'); Q.editor.applyFabric('red', ['f3']); }")
    run.page.set_input_files("#fabric-input", [photo(run, "Batch1"), photo(run, "Batch2")])
    run.wait_until("() => Q.store.state.fabrics.at(-1).name === 'Batch2'")
    release(run, "Kept")
    run.check("Photos: unrelated paint, renamed quilt and multi-file addition preserve a live assignment",
              run.js(ON_F2) == "Kept" and run.js(LIBRARY)[-3:] == ["Batch1", "Batch2", "Kept"])

    start_fabric(run, ["f2"])
    hold_photo(run, "Early")
    run.click("[data-side-tab=fabrics]")
    picker = choose(run, "#btn-upload-fabric")
    release(run, "Early")
    picker.set_files(photo(run, "Last"))
    run.wait_until("() => Q.store.state.fabrics.at(-1).name === 'Last'")
    run.check("Photos: earlier completion during the chooser cannot block a later choice", run.js(ON_F2) == "Last")


# Two linked Nine Patches, four Cream squares apiece and one yard of Cream on hand.
REPEAT = """() => {
  const s = Q.store.state;
  Q.quiltEdits.applyChange(Q.blocks.repeat(s, s.order, { across: 2, down: 1 }, Q.store.uid));
  Q.store.setGuideState({ onHand: { cream: { amount: 1, unit: 'yard' } } });
  Q.editor.setSelection(['n2']);
}"""
PURCHASES = """() => {
  const s = Q.store.state;
  return { cream: s.pieces.filter(p => p.fabricId === 'cream').length,
    linked: s.pieces.filter(p => p.block).length,
    buy: Object.fromEntries(Q.production.build(s).fabrics.map(f => [f.name, f.buy.toBuy])) };
}"""


def linked(run):
    run.open_app()
    run.click("[data-side-tab=fabrics]")
    run.js(LAY_NINE)
    run.js(REPEAT)
    original = run.js(PURCHASES)
    click_fabric(run, 0)
    painted = run.js(PURCHASES)
    hold_photo(run, "Delayed")
    run.click("#btn-undo")
    restored = run.js(PURCHASES)
    run.check("Photos: Undo restores two linked Cream squares and keeps the selected ID",
              original["cream"] == 8 and original["linked"] == 18 and original["buy"]["Cream"] == 0
              and painted["cream"] == 6 and restored == original and run.js("() => [...Q.editor.selection]") == ["n2"])
    release(run, "Delayed")
    after = run.js(PURCHASES)
    saved = reload_project(run)
    reopened = run.js(PURCHASES)
    run.check("Photos: a late addition after Undo leaves eight Cream squares and no Delayed purchase through reload",
              saved and after == original == reopened and run.js(LIBRARY)[-1] == "Delayed",
              original=original, after=after, reopened=reopened)

    run.js(SET_SELECTION, ["n2"])
    hold_photo(run, "Peer")
    run.js("""() => {
      const other = Q.store.state.pieces.find(p => p.origin.cell === 1 && p.fabricId === 'cream');
      Q.editor.applyFabric('cream', [other.id]);
    }""")
    release(run, "Peer")
    run.check("Photos: choosing the existing fabric on the linked copy cancels assignment",
              run.js(PURCHASES) == original)

    hold_photo(run, "Detached")
    run.js("""() => {
      const s = Q.store.state, copy = s.pieces.filter(p => p.origin.cell === 1).map(p => p.id);
      Q.quiltEdits.applyChange(Q.blocks.unlink(s, copy));
    }""")
    release(run, "Detached")
    changed = run.js(PURCHASES)
    run.check("Photos: unlinking the other copy changes the set of targeted patches",
              changed["linked"] == 9 and changed["cream"] == 8 and "Detached" not in changed["buy"], changed=changed)


def changed_shapes(run):
    page = run.open_app()
    run.js(LAY_NINE)
    run.js(REPEAT)
    run.click("[data-side-tab=shapes]")
    hold_photo(run, "Resized")
    item = page.locator('#shape-library [data-shape-id="sq3"]')
    item.hover()
    item.locator('[data-act="edit"]').click()
    page.locator("#param-form input").first.fill("2.5")
    run.click("#shape-save")
    release(run, "Resized")
    changed = run.js(PURCHASES)
    run.check("Photos: resizing the referenced shape under its existing ID retires both linked targets",
              run.js("() => Q.store.shapeById('sq3').params.size === 2.5 && Q.editor.selection.has('n2')")
              and changed["linked"] == 18 and changed["cream"] == 8 and "Resized" not in changed["buy"]
              and reload_project(run) and run.js(PURCHASES) == changed and "Resized" in run.js(LIBRARY),
              changed=changed)

    start_fabric(run, ["f2"])
    hold_photo(run, "Renamed")
    run.js("""() => {
      const s = Q.store.state, edits = Q.quiltEdits;
      edits.applyChange(edits.replaceShape(s, 'sq3', { ...Q.store.shapeById('sq3'), name: 'Renamed square' }));
      edits.applyChange(edits.addShape(s, { ...Q.geo.typedShape('square', { size: 5 }), name: 'Other' }, Q.store.uid));
    }""")
    release(run, "Renamed")
    run.check("Photos: renaming the target shape and adding an unrelated shape permit the requested paint",
              run.js("() => Q.store.shapeById('sq3').name === 'Renamed square' && Q.store.state.shapes.length === 2")
              and run.js(ON_F2) == "Renamed")


def quilt_colours(run):
    page = run.open_app()
    hold_photo(run, "Swatch")
    run.click("#q-bg")
    page.fill(".colour-dialog .cp-hex input", "#123456")
    release(run, "Swatch")
    page.click(".colour-dialog [value=ok]")
    page.locator(".colour-dialog").wait_for(state="detached")
    run.check("Colours: a photo arriving during a background choice keeps both edits",
              run.js("() => Q.store.state.quilt.background") == "#123456" and run.js(LIBRARY)[-1] == "Swatch")

    run.click("#q-seam-color")
    page.fill(".colour-dialog .cp-hex input", "#445566")
    run.js("() => Q.store.setViewSettings({ seamColor: '#abcdef' })")
    page.click(".colour-dialog [value=ok]")
    page.locator(".colour-dialog").wait_for(state="detached")
    run.check("Colours: a concurrent seam colour edit is kept and the conflict explained",
              run.js("() => Q.store.state.quilt.seamColor") == "#abcdef"
              and "Seam colour changed while you were choosing" in run.toast(), toast=run.toast())

    run.click("#q-bg")
    page.fill(".colour-dialog .cp-hex input", "#345678")
    # Replace with an identical file between pressing Use colour and
    # delivery of the close event. Even the original background matches.
    run.js("""() => {
      const file = Q.store.exportProjectFile();
      document.querySelector('.colour-dialog [value=ok]').click();
      Q.store.importProjectFile(file);
    }""")
    page.locator(".colour-dialog").wait_for(state="detached")
    run.check("Colours: an old confirmation cannot edit an identically coloured replacement project",
              run.js("() => Q.store.state.quilt.background === '#123456' && !Q.store.canUndo()"))


def run(run):
    run.isolated_groups(quilt_colours, assignments, linked, changed_shapes)
