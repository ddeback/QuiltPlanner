"""Section blocks: linked blocks as a quilter meets them: Repeat as a block, the side panel's Block section, Unlink, the
layout lock, the repair notice on open, undo and a reload.

Each task's checks sit under its own # D3a-n comment. The checks run in order on one page, each from where the one
before left the quilt. Clicks on side-panel controls go through run.click, which on a phone opens the sheet first, and
each check that leaves a sheet open closes it with run.close_sheet()."""

import json

from playwright.sync_api import Error as PlaywrightError

from common import BOOTED
from sections.canvas import client_at
from sections.controls import GUIDE_OPEN, close_guide
from sections.fabric import PIECE_MIDDLE, click_fabric, drop_fabric
from sections.gestures import (DRAWN, LOG_POINTER, drawn_elsewhere, move_through, piece_middle, press_at,
                               press_rotate_handle, release, turn_through)

NAME = "blocks"

# How long a click waits for a control before it fails the check, in ms.
SHORT_WAIT = 3000
CANVAS = "#stage .quilt-canvas"

# The change that adds `pieces` to the quilt's centre as loose pieces, drawn last, with the change's other `fields`:
# the tree a change carries (format 2). Pasted into the page scripts below that lay pieces.
ADD_LOOSE = """const addLoose = (s, pieces, fields) => Q.quiltEdits.changeWith(s, { ...fields, tree: { blocks: s.blocks,
    layout: { ...s.layout, centre: { ...s.layout.centre, pieces: s.layout.centre.pieces.concat(pieces) } },
    order: s.order.concat(pieces.map((p) => p.id)) } });"""

# A new quilt holding nine 3″ squares n1…n9 as a Nine Patch from (0, 0): Navy on n1, n3, n5, n7 and n9, Cream on the
# rest. Set through Q.quiltEdits.applyChange as one change, so one undo takes them away.
LAY_NINE = """() => { Q.store.newProject(false); ADD_LOOSE
  const sq3 = { id: 'sq3', name: 'Square 3', type: 'square', params: { size: 3 }, points: Q.geo.buildShape('square', { size: 3 }) };
  const fabrics = [{ id: 'navy', name: 'Navy', kind: 'color', color: '#22344f' }, { id: 'cream', name: 'Cream', kind: 'color', color: '#f3ead8' }];
  const pieces = Array.from({ length: 9 }, (_, i) => ({ id: 'n' + (i + 1), shapeId: 'sq3', x: 1.5 + 3 * (i % 3),
    y: 1.5 + 3 * Math.floor(i / 3), rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: i % 2 ? 'cream' : 'navy', fill: {} }));
  return Q.quiltEdits.applyChange(addLoose(Q.store.state, pieces, { shapes: [sq3], fabrics })).applied; }""".replace("ADD_LOOSE", ADD_LOOSE)
# A plain 3″ square, id plain, added with its top left corner at (30, 30).
ADD_PLAIN_SQUARE = """() => { ADD_LOOSE
  const plain = { id: 'plain', shapeId: 'sq3', x: 31.5, y: 31.5, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: 'navy', fill: {} };
  return Q.quiltEdits.applyChange(addLoose(Q.store.state, [plain], {})).applied; }""".replace("ADD_LOOSE", ADD_LOOSE)

PIECE_COUNT_IS = "(n) => Q.store.state.pieces.length === n"
SELECTION_SIZE_IS = "(n) => Q.editor.selection.size === n"
SELECT = "(ids) => Q.editor.setSelection(ids)"
# The ids of placed block `placed`'s pieces, or of its part `part` alone when given. Placed block b<n> is the copy in
# the n-th cell of the quilt's one grid, as v0.7's placed ids b1, b2… named the blocks Repeat laid.
IDS_OF = """([placed, part]) => { const cell = Number(placed.slice(1)) - 1;
  return Q.store.state.pieces.filter((p) => p.block && p.origin.cell === cell && (!part || p.block.part === part)).map((p) => p.id); }"""
# What the quilt holds: its pieces, how many are linked, its size and its definitions' names.
QUILT = """() => { const s = Q.store.state; return { pieces: s.pieces.length, linked: s.pieces.filter((p) => p.block).length,
  size: [s.quilt.width, s.quilt.height], hasBlocks: s.blocks.length > 0, blocks: s.blocks.map((d) => d.name) }; }"""
NONE_LINKED = "(ids) => !Q.store.state.pieces.some((p) => ids.includes(p.id) && p.block)"

# The side panel's Block section: its line and the buttons it shows; null when there is none.
BLOCK_SECTION = """() => { const s = document.querySelector('#inspector .block-section');
  return s && { line: s.querySelector('.block-line').textContent, buttons: [...s.querySelectorAll('button')].map((b) => b.textContent.trim()) }; }"""
BLOCK_LINE_IS = """(line) => { const p = document.querySelector('#inspector .block-section .block-line');
  return !!p && p.textContent === line; }"""
BLOCK_LINE_STARTS = """(start) => { const p = document.querySelector('#inspector .block-section .block-line');
  return !!p && p.textContent.startsWith(start); }"""
LOCK_NOTE_SHOWN = "() => !!document.querySelector('#inspector .locked-note')"

DIALOG_OPEN = "() => document.querySelector('#repeat-dialog').open"
DIALOG_CLOSED = "() => !document.querySelector('#repeat-dialog').open"
LINE_IS = "(line) => document.querySelector('#repeat-line').textContent === line"
TOAST_IS = "(text) => document.querySelector('#toast').textContent === text"
NOTICE_SAYS = "(text) => { const t = document.querySelector('#notice-text'); return !!t && t.textContent.includes(text); }"

REPEAT_LINE = "Repeat these pieces across the quilt as linked blocks: a change to a piece in one block changes it in all."
TWELVE_LINE = "12 blocks, each 9″ × 9″. The quilt becomes 27″ × 36″."


def attempt(run, check):
    """Runs one check; an error the page raises (a control that is not there, say) fails that check and the next ones
    still run."""
    try:
        check(run)
    except PlaywrightError as exc:
        run.check(f"blocks: {check.__name__} raised", False, error=str(exc).splitlines()[0])


def block_section(run):
    return run.js(BLOCK_SECTION)


def select(run, ids):
    run.js(SELECT, ids)
    run.wait_until(SELECTION_SIZE_IS, arg=len(ids))


def ids_of(run, placed, part=None):
    return run.js(IDS_OF, [placed, part])


def lay_nine_selected(run):
    """A new quilt of the nine squares, selected with Ctrl+A on the canvas."""
    run.js(LAY_NINE)
    run.wait_until(PIECE_COUNT_IS, arg=9)
    run.page.focus(CANVAS)
    run.page.keyboard.press("Control+a")
    run.wait_until(SELECTION_SIZE_IS, arg=9)


def type_counts(run, across, down):
    """Types the counts into the open Repeat dialog: the first box has the focus, the second is clicked."""
    run.page.keyboard.type(across)
    run.page.click("#repeat-down")
    run.page.keyboard.type(down)


def repeat_selection(run, across, down, line, pieces):
    """Repeat as a block from the side panel, with the counts typed; Repeat is clicked once the live line reads `line`.
    Returns whether the line read it."""
    run.click("#s-repeat", timeout=SHORT_WAIT)
    run.wait_until(DIALOG_OPEN)
    type_counts(run, across, down)
    shown = run.wait_until(LINE_IS, arg=line)
    run.page.click("#repeat-go", timeout=SHORT_WAIT)
    run.wait_until(PIECE_COUNT_IS, arg=pieces)
    return shown


# D3a-4

def repeat_nine_patch_fills_the_quilt(run):
    lay_nine_selected(run)
    offered = run.wait_until(BLOCK_LINE_STARTS, arg="Repeat these pieces across")
    section = block_section(run)
    run.check("blocks: nine plain pieces selected offer Repeat as a block",
              offered and section == {"line": REPEAT_LINE, "buttons": ["Repeat as a block"]}, section=section)
    shown = repeat_selection(run, "3", "4", TWELVE_LINE, 108)
    toast = run.wait_until(TOAST_IS, arg="Repeated as 12 linked blocks — Ctrl+Z to undo")
    quilt = run.js(QUILT)
    run.check("blocks: Repeat 3 across and 4 down lays 12 linked blocks, 108 pieces, in a 27″ × 36″ quilt",
              shown and toast and quilt == {"pieces": 108, "linked": 108, "size": [27, 36], "hasBlocks": True, "blocks": ["Block 1"]},
              line=run.js("() => document.querySelector('#repeat-line').textContent"), toast=run.toast(), quilt=quilt,
              closed=run.js(DIALOG_CLOSED))


def block_section_for_a_whole_block(run):
    select(run, ids_of(run, "b5"))
    one = "Block 1 · 1 of 12 linked blocks. A fabric chosen here changes in all 12."
    shown = run.wait_until(BLOCK_LINE_IS, arg=one)
    before = block_section(run)
    run.click("#s-select-all-blocks", timeout=SHORT_WAIT)
    all_selected = run.wait_until(SELECTION_SIZE_IS, arg=108)
    after = block_section(run)
    run.check("blocks: a whole block reads 1 of 12; Select all 12 selects 108 pieces and is then hidden",
              shown and before == {"line": one, "buttons": ["Select all 12", "Unlink"]} and all_selected
              and after == {"line": "Block 1 · 12 of 12 linked blocks. A fabric chosen here changes in all 12.", "buttons": ["Unlink"]},
              before=before, after=after)
    run.close_sheet()


def block_section_for_pieces_of_many_blocks(run):
    select(run, ["n2"])
    piece = "One piece of Block 1, linked in 12 blocks. A change to it here (fabric, move, turn, mirror, size or delete) changes it in all 12."
    one_piece = run.wait_until(BLOCK_LINE_IS, arg=piece)
    single = block_section(run)
    run.click("#s-same-fabric", timeout=SHORT_WAIT)
    creams = run.wait_until(SELECTION_SIZE_IS, arg=48)
    many = block_section(run)
    run.check("blocks: every Cream piece, of 12 blocks and no whole one, reads Pieces of 12 linked blocks with no button",
              one_piece and single == {"line": piece, "buttons": ["Select its block"]} and creams
              and many == {"line": "Pieces of 12 linked blocks. Select a whole block to unlink it.", "buttons": []},
              single=single, many=many)
    run.close_sheet()


def block_section_for_two_pieces_of_one_block(run):
    select(run, ids_of(run, "b5", "p1") + ids_of(run, "b5", "p2"))
    line = ("2 pieces of Block 1, linked in 12 blocks. A change to them here (fabric, move, turn, mirror, size or delete) "
            "changes them in all 12.")
    shown = run.wait_until(BLOCK_LINE_IS, arg=line)
    section = block_section(run)
    run.check("blocks: two pieces of one block of 12 read 2 pieces of Block 1, changed in all 12, with Select its block",
              shown and section == {"line": line, "buttons": ["Select its block"]}, section=section)
    run.close_sheet()


def block_section_for_part_of_a_block_with_a_plain_piece(run):
    run.js(ADD_PLAIN_SQUARE)
    run.wait_until(PIECE_COUNT_IS, arg=109)
    select(run, ["n1", "plain"])
    line = "Pieces of 1 linked block. Select the whole block to unlink it."
    shown = run.wait_until(BLOCK_LINE_IS, arg=line)
    section = block_section(run)
    run.check("blocks: part of one block with a plain piece reads Pieces of 1 linked block with no button",
              shown and section == {"line": line, "buttons": []}, section=section)


# The kinds of the given pieces' origins, in drawing order.
KINDS_OF = "(ids) => Q.store.state.pieces.filter((p) => ids.includes(p.id)).map((p) => p.origin.kind)"
NO_BLOCK_SECTION = "() => !document.querySelector('#inspector .block-section')"


# Format 2 (design §9.2): a freed block's pieces stay in its grid's cell, and Repeat takes only loose pieces, so the
# side panel offers nothing for them.
def unlink_frees_a_block(run):
    b1 = ids_of(run, "b1")
    select(run, b1)
    run.wait_until(BLOCK_LINE_STARTS, arg="Block 1 · 1 of 12 linked blocks.")
    run.click("#s-unlink", timeout=SHORT_WAIT)
    freed = run.wait_until(NONE_LINKED, arg=b1)
    gone = run.wait_until(NO_BLOCK_SECTION)
    kinds, quilt = run.js(KINDS_OF, b1), run.js(QUILT)
    run.check("blocks: Unlink frees b1's pieces into its cell, the other 11 blocks stay linked, and the panel has no Block section",
              len(b1) == 9 and freed and gone and kinds == ["cell"] * 9 and quilt["linked"] == 99,
              b1=b1, kinds=kinds, quilt=quilt)
    run.close_sheet()


def block_buttons_hidden_while_locked(run):
    run.js("() => Q.store.setLocked(true)")
    select(run, ids_of(run, "b5"))
    whole = "Block 1 · 1 of 11 linked blocks. A fabric chosen here changes in all 11."
    shown = run.wait_until(BLOCK_LINE_IS, arg=whole) and run.js(LOCK_NOTE_SHOWN)
    block = block_section(run)
    select(run, ids_of(run, "b5", "p1"))
    piece = "One piece of Block 1, linked in 11 blocks. A change to it here (fabric, move, turn, mirror, size or delete) changes it in all 11."
    part_shown = run.wait_until(BLOCK_LINE_IS, arg=piece)
    part = block_section(run)
    select(run, ["n1"])
    plain_drawn = run.wait_until(LOCK_NOTE_SHOWN)
    plain = block_section(run)
    run.js("() => Q.store.setLocked(false)")
    run.check("blocks: while the layout is locked Unlink is hidden, Select all 11 and Select its block stay, and a plain piece has no Block section",
              shown and block == {"line": whole, "buttons": ["Select all 11"]}
              and part_shown and part == {"line": piece, "buttons": ["Select its block"]}
              and plain_drawn and plain is None, block=block, part=part, plain=plain)


# The loose square block_section_for_part_of_a_block_with_a_plain_piece added: Repeat takes only loose pieces, and b1's
# pieces stay in their cell once unlinked (design §9.2).
def repeat_dialog_takes_the_counts_first(run):
    select(run, ["plain"])
    run.wait_until(BLOCK_LINE_IS, arg=REPEAT_LINE)
    named = run.js("() => Q.blocks.nextBlockName(Q.store.state)")
    run.click("#s-repeat", timeout=SHORT_WAIT)
    run.wait_until(DIALOG_OPEN)
    run.page.keyboard.type("3")
    boxes = {"across": run.page.input_value("#repeat-across"), "down": run.page.input_value("#repeat-down"),
             "name": run.page.input_value("#repeat-name")}
    run.check("blocks: the Repeat dialog's first typed 3 goes into Blocks across, and Block name keeps the next name",
              boxes == {"across": "3", "down": "", "name": named} and named == "Block 2", boxes=boxes, named=named)
    run.page.keyboard.press("Escape")
    run.wait_until(DIALOG_CLOSED)
    run.close_sheet()


def probe_file_a_with_a_duplicate():
    """File A of the D3 format probe (make_fixtures.py): a Nine Patch blk_9p laid 3 across and 4 down as placed blocks
    b1…b12, 27″ × 36″, pieces pc_<b>_p<k>; plus a 109th piece, a copy of pc_1_p5 at (7.5, 4.5) with the same link, as an
    older version's Duplicate leaves it."""
    parts = [{"id": f"p{k + 1}", "shapeId": "shp_sq3", "x": 1.5 + 3 * (k % 3), "y": 1.5 + 3 * (k // 3), "rotation": 0,
              "flipX": 1, "flipY": 1, "scale": 1,
              "fabricId": "fab_navy" if f"p{k + 1}" in ("p1", "p3", "p5", "p7", "p9") else "fab_cream", "fill": {}}
             for k in range(9)]
    cells = [{"copy": {"rotation": 0, "flipX": 1, "flipY": 1},
              "ids": {part["id"]: f"pc_{b}_{part['id']}" for part in parts}} for b in range(1, 13)]
    order = [cell["ids"][part["id"]] for cell in cells for part in parts]
    bad_part = {"id": "p_bad", "shapeId": "shp_gone", "x": 1.5, "y": 1.5, "rotation": 0, "flipX": 1, "flipY": 1,
                "scale": 1, "fabricId": "fab_navy", "fill": {}}
    return json.dumps({
        "app": "quilt-designer", "version": 2, "name": "A quilt.blocks", "quilt": {}, "locked": False,
        "shapes": [{"id": "shp_sq3", "name": "Square 3", "type": "square", "params": {"size": 3}}],
        "fabrics": [{"id": "fab_navy", "name": "Navy", "kind": "color", "color": "#22344f"},
                    {"id": "fab_cream", "name": "Cream", "kind": "color", "color": "#f3ead8"}],
        "blocks": [{"id": "blk_9p", "name": "Nine Patch", "width": 9, "height": 9, "parts": parts + [bad_part]}],
        "layout": {"centre": {"width": 27, "height": 36, "pieces": [],
                              "grids": [{"id": "grd_1", "left": 0, "top": 0, "block": "blk_9p",
                                         "arrangement": "straight", "across": 3, "down": 4, "cells": cells,
                                         "plainFabric": None, "triangles": None, "sashing": None}]},
                   "borders": []},
        "order": order}, indent=1)


def repair_notice_names_unlinked_pieces(run):
    run.page.set_input_files("#open-input", files=[{"name": "A quilt.blocks.quilt", "mimeType": "application/json",
                                                    "buffer": probe_file_a_with_a_duplicate().encode()}])
    shown = run.wait_until(NOTICE_SAYS, arg="Opened with repairs:")
    notice, quilt = run.notice(), run.js(QUILT)
    run.check("blocks: opening a Format 2 file with a damaged block part says Opened with repairs: 1 piece removed from Nine Patch",
              shown and notice == "Opened with repairs: 1 piece removed from Nine Patch"
              and quilt["pieces"] == 108 and quilt["linked"] == 108, notice=notice, quilt=quilt)


def undo_repeat(run):
    lay_nine_selected(run)
    repeat_selection(run, "3", "4", TWELVE_LINE, 108)
    run.page.focus(CANVAS)
    run.page.keyboard.press("Control+z")
    undone = run.wait_until(PIECE_COUNT_IS, arg=9)
    quilt = run.js(QUILT)
    run.check("blocks: Ctrl+Z after Repeat gives back the nine pieces and no blocks",
              undone and quilt == {"pieces": 9, "linked": 0, "size": [36, 36], "hasBlocks": False, "blocks": []}, quilt=quilt)


def blocks_survive_reload(run):
    lay_nine_selected(run)
    repeat_selection(run, "3", "4", TWELVE_LINE, 108)
    saved = run.js("() => Q.store.saveNow()")
    run.page.reload()
    run.page.wait_for_function(BOOTED)
    quilt = run.js(QUILT)
    run.check("blocks: a saved quilt with linked blocks reloads with 108 linked pieces and its one definition",
              saved["ok"] and quilt == {"pieces": 108, "linked": 108, "size": [27, 36], "hasBlocks": True, "blocks": ["Block 1"]},
              saved=saved, quilt=quilt)


# D3a-4 fix

FOCUSED_ID = "() => document.activeElement.id"
HEAD_IS = "(text) => { const h = document.querySelector('#inspector .insp-head h3'); return !!h && h.textContent === text; }"
# A file whose one piece f1 is cut from a shape of three points in a line: the open keeps it with no repair, but its
# outline cannot be read, so Repeat would lay nothing from it.
FLAT_FILE = json.dumps({
    "app": "quilt-designer", "version": 2, "name": "Flat", "quilt": {}, "locked": False,
    "shapes": [{"id": "flat", "name": "Flat", "type": "custom", "params": None, "points": [[0, 0], [3, 0], [6, 0]]}],
    "fabrics": [], "blocks": [],
    "layout": {"centre": {"width": 12, "height": 12, "grids": [],
                          "pieces": [{"id": "f1", "shapeId": "flat", "x": 3, "y": 0, "rotation": 0, "flipX": 1, "flipY": 1,
                                      "scale": 1, "fabricId": None, "fill": {}}]}, "borders": []},
    "order": ["f1"]})


FOCUS_ON_HEAD = "() => document.activeElement === document.querySelector('#inspector .insp-head h3')"


def unlink_takes_the_focus_to_the_panel_heading(run):
    """Unlink rebuilds the side panel, which then has no Block section; the focus goes to the panel's heading."""
    select(run, ids_of(run, "b2"))
    run.wait_until(BLOCK_LINE_STARTS, arg="Block 1 · 1 of 12 linked blocks.")
    run.click("#s-unlink", timeout=SHORT_WAIT)
    gone = run.wait_until(NO_BLOCK_SECTION)
    on_head, focused = run.js(FOCUS_ON_HEAD), run.js(FOCUSED_ID)
    run.check("blocks: after Unlink the panel has no Block section and the focus is on its heading",
              gone and on_head, focused=focused)
    run.close_sheet()


def flat_shape_offers_no_repeat(run):
    seen = len(run.record["console"])
    run.page.set_input_files("#open-input", files=[{"name": "Flat.quilt", "mimeType": "application/json",
                                                    "buffer": FLAT_FILE.encode()}])
    opened = run.wait_until(PIECE_COUNT_IS, arg=1)
    select(run, ["f1"])
    drawn = run.wait_until(HEAD_IS, arg="Flat")
    shown = run.js("() => ({ section: !!document.querySelector('#inspector .block-section'), repeat: !!document.querySelector('#s-repeat') })")
    run.check("blocks: a piece whose outline cannot be read is offered no Repeat, with no console message",
              opened and drawn and shown == {"section": False, "repeat": False} and len(run.record["console"]) == seen,
              shown=shown, console=run.record["console"][seen:])


# D3a-6

# LAY_NINE's nine squares repeated 3 across and 4 down as Block 1, as the Repeat dialog lays them: b1 is n1…n9, b2…b12
# are new, the quilt 27″ × 36″. Snapping is then turned off in place, as the Quilt panel turns it off, so a drag moves
# by the pointer's distance exactly. Nothing is selected or focused, no toast shows, and the quilt is fitted to the
# stage. Returns the piece count.
REPEAT_TWELVE = """() => { const ids = Q.store.state.pieces.map((p) => p.id);
  const change = Q.blocks.repeat(Q.store.state, ids, { name: 'Block 1', across: 3, down: 4 }, Q.store.uid);
  if (!Q.quiltEdits.applyChange(change).applied) return 0;
  Object.assign(Q.store.state.quilt, { snapGrid: false, snapPieces: false });
  Q.editor.setSelection([]);
  Q.editor.fit();
  if (document.activeElement) document.activeElement.blur();
  document.querySelector('#toast').textContent = '';
  return Q.store.state.pieces.length; }"""
SELECTION = "() => [...Q.editor.selection].sort()"
PART_IDS = "(part) => Q.store.state.pieces.filter((p) => p.block && p.block.part === part).map((p) => p.id)"
SCALE = "() => Q.editor.view.scale"
LOCK = "(locked) => Q.store.setLocked(locked)"
# The client rect, as [left, top, right, bottom], where the canvas draws the quilt rectangle [x0, y0, x1, y1] (inches).
CLIENT_RECT = """([x0, y0, x1, y1]) => { const r = document.querySelector('#stage').getBoundingClientRect(), v = Q.editor.view;
  return [r.left + (x0 - v.x) * v.scale, r.top + (y0 - v.y) * v.scale, r.left + (x1 - v.x) * v.scale, r.top + (y1 - v.y) * v.scale]; }"""
# The dashed block outlines the overlay draws, as client rects; how many of them sit in the move drag's group; and the
# selection box's client rect.
OUTLINES = """() => { const rect = (n) => { const r = n.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
  const box = document.querySelector('.overlay .sel-box');
  return { outlines: [...document.querySelectorAll('.overlay .block-outline')].map(rect),
    moving: document.querySelectorAll('.overlay .sel-move .block-outline').length, box: box && rect(box) }; }"""
# Each piece's fabric, by id.
FABRICS = "() => Object.fromEntries(Q.store.state.pieces.map((p) => [p.id, p.fabricId]))"
FABRIC_COUNT_IS = "([fabric, n]) => Q.store.state.pieces.filter((p) => p.fabricId === fabric).length === n"
# [x, y] of each given piece, by id.
PLACES_OF = "(ids) => Object.fromEntries(Q.store.state.pieces.filter((p) => ids.includes(p.id)).map((p) => [p.id, [p.x, p.y]]))"
# True when every given piece lies (dx, dy) inches from its place in `places` (PLACES_OF's answer), to within 0.01″.
FOLLOWED_BY = """([ids, places, dx, dy]) => { const now = Q.store.state.pieces.filter((p) => ids.includes(p.id));
  return now.length === ids.length && now.every((p) => Math.abs(p.x - places[p.id][0] - dx) <= 0.01 && Math.abs(p.y - places[p.id][1] - dy) <= 0.01); }"""
# The pieces as the quilt holds them, to tell whether a drag changed anything.
PIECES_NOW = "() => JSON.stringify(Q.store.state.pieces)"
# Each placed block's id and whether it is intact, in drawing order.
INTACT = """() => [...Q.blocks.placedBlocks(Q.store.state).values()]
  .map((b) => [b.placedId, Q.blocks.isIntact(b.definition, b.pieces)])"""
OUTSIDE_ITS_BLOCK = "Pieces of a linked block stay inside its 9″ × 9″ rectangle"
BLOCKS_STAY = "Blocks stay in their grid: to move one on its own, click Unlink"
WHOLE_LINE = "Block 1 · 1 of 12 linked blocks. A fabric chosen here changes in all 12."
ONE_PIECE_LINE = "One piece of Block 1, linked in 12 blocks. A change to it here (fabric, move, turn, mirror, size or delete) changes it in all 12."
# Where LAY_NINE's Cream sits in the fabric library, which also holds a new quilt's own fabrics (one of them named Cream).
CREAM_INDEX = "() => Q.store.state.fabrics.findIndex((f) => f.id === 'cream')"


def twelve_blocks(run):
    """A new quilt of twelve linked Nine Patch blocks (REPEAT_TWELVE). Returns whether it holds 108 pieces."""
    run.js(LAY_NINE)
    run.wait_until(PIECE_COUNT_IS, arg=9)
    run.js(LOG_POINTER)
    return run.js(REPEAT_TWELVE) == 108


def part_ids(run, part):
    """The ids of part `part`'s pieces in every placed block."""
    return run.js(PART_IDS, part)


def click_cream(run):
    """Clicks LAY_NINE's Cream in the fabric library, on its side tab, then shows the shapes again."""
    run.click("[data-side-tab=fabrics]")
    click_fabric(run, run.js(CREAM_INDEX))
    run.click("[data-side-tab=shapes]")


def piece_of(run, placed, part):
    return ids_of(run, placed, part)[0]


def click_piece(run, piece_id, shift=False):
    """A mouse click in the middle of the piece, with Shift held when asked; waits until the page has seen the release."""
    point = piece_middle(run, piece_id)
    if shift:
        run.page.keyboard.down("Shift")
    try:
        press_at(run, point)
        release(run)
    finally:
        if shift:
            run.page.keyboard.up("Shift")


def selection(run):
    return run.js(SELECTION)


def second_click(run, piece_id):
    """Clicks the piece twice without moving. Returns the selection after each click."""
    click_piece(run, piece_id)
    first = selection(run)
    click_piece(run, piece_id)
    return first, selection(run)


def drag_piece(run, piece_id, offsets):
    """Presses the middle of the piece and moves through `offsets` (screen pixels), the button held. Returns the press point."""
    origin = piece_middle(run, piece_id)
    press_at(run, origin)
    move_through(run, origin, offsets)
    return origin


def near(a, b, tolerance=1):
    """Two client rects (or points) within `tolerance` screen pixels of each other, side by side."""
    return a is not None and b is not None and len(a) == len(b) and all(abs(x - y) <= tolerance for x, y in zip(a, b))


def shifted(rect, dx, dy):
    return [rect[0] + dx, rect[1] + dy, rect[2] + dx, rect[3] + dy]


def click_selects_the_whole_block(run):
    laid = twelve_blocks(run)
    b5 = sorted(ids_of(run, "b5"))
    click_piece(run, piece_of(run, "b5", "p1"))
    now = selection(run)
    run.check("blocks: a click on a piece of a linked block selects the whole block, 9 pieces",
              laid and len(b5) == 9 and now == b5, selection=now, block=b5)


def second_click_selects_one_piece(run):
    laid = twelve_blocks(run)
    piece = piece_of(run, "b5", "p1")
    first, second = second_click(run, piece)
    run.check("blocks: a second click on a piece of the selected block selects that one piece",
              laid and len(first) == 9 and second == [piece], first=first, second=second)


def second_click_selects_one_piece_while_locked(run):
    laid = twelve_blocks(run)
    piece, p1 = piece_of(run, "b7", "p1"), sorted(part_ids(run, "p1"))
    run.js(LOCK, True)
    try:
        first, second = second_click(run, piece)
        before = run.js(FABRICS)
        click_cream(run)
        creamed = run.wait_until(FABRIC_COUNT_IS, arg=["cream", 60])
        after = run.js(FABRICS)
    finally:
        run.js(LOCK, False)
    changed = sorted(i for i in after if after[i] != before[i])
    run.check("blocks: while the layout is locked a second click selects one piece, and Cream then changes that part in all 12 blocks",
              laid and len(first) == 9 and second == [piece] and creamed and changed == p1,
              first=first, second=second, changed=changed)
    run.close_sheet()


def click_in_a_larger_selection_keeps_it(run):
    laid = twelve_blocks(run)
    run.page.focus(CANVAS)
    run.page.keyboard.press("Control+a")
    everything = run.wait_until(SELECTION_SIZE_IS, arg=108)
    click_piece(run, piece_of(run, "b3", "p5"))
    now = selection(run)
    run.check("blocks: a click on a piece of b3 inside Ctrl+A's selection keeps all 108 selected",
              laid and everything and len(now) == 108, selected=len(now))


def shift_click_adds_a_whole_block(run):
    laid = twelve_blocks(run)
    click_piece(run, piece_of(run, "b1", "p1"))
    first = selection(run)
    click_piece(run, piece_of(run, "b2", "p1"), shift=True)
    now = selection(run)
    run.check("blocks: a Shift click on a piece of another block adds that whole block: 18 pieces",
              laid and len(first) == 9 and now == sorted(ids_of(run, "b1") + ids_of(run, "b2")),
              first=len(first), selected=len(now))


def marquee_takes_whole_blocks(run):
    laid = twelve_blocks(run)
    origin, end = client_at(run, [-1, -1]), client_at(run, [1, 1])
    press_at(run, origin)
    move_through(run, origin, [((end[0] - origin[0]) / 2, (end[1] - origin[1]) / 2), (end[0] - origin[0], end[1] - origin[1])])
    release(run)
    now = selection(run)
    run.check("blocks: a box over one corner of b1 selects the whole of b1, 9 pieces",
              laid and now == sorted(ids_of(run, "b1")), selection=now)


def dragging_one_piece_out_of_its_block_is_drawn_back(run):
    """Rewritten in D3b-2: one piece dragged inside its block is followed in every block, so the refusal shown is the
    one for a piece dragged past its block's edge (b1's right-hand column, an inch to the right)."""
    laid = twelve_blocks(run)
    piece = piece_of(run, "b1", "p3")
    first, second = second_click(run, piece)
    before, inch = run.js(PIECES_NOW), run.js(SCALE)
    drag_piece(run, piece, [(inch / 3, 0), (2 * inch / 3, 0), (inch, 0)])
    release(run)
    toast = run.wait_until(TOAST_IS, arg=OUTSIDE_ITS_BLOCK)
    unchanged, elsewhere = run.js(PIECES_NOW) == before, drawn_elsewhere(run.js(DRAWN))
    run.check("blocks: dragging one piece of a linked block past its block's edge is refused with its toast and the piece is drawn back",
              laid and len(first) == 9 and second == [piece] and toast and unchanged and elsewhere == {},
              first=len(first), second=second, toast=run.toast(), unchanged=unchanged, elsewhere=elsewhere)


def dragging_a_block_is_refused(run):
    """Rewritten in format 2 (design section 14): a linked block stays in its grid's cell, so dragging it whole is refused
    with the toast that names Unlink, and it is drawn back."""
    laid = twelve_blocks(run)
    b5 = ids_of(run, "b5")
    click_piece(run, b5[0])
    whole = sorted(selection(run)) == sorted(b5)
    before = run.js(PIECES_NOW)
    drag_piece(run, b5[0], [(20, 10), (40, 20), (60, 30)])
    release(run)
    toast = run.wait_until(TOAST_IS, arg=BLOCKS_STAY)
    unchanged, elsewhere, intact = run.js(PIECES_NOW) == before, drawn_elsewhere(run.js(DRAWN)), run.js(INTACT)
    run.check("blocks: dragging a whole linked block is refused with the toast that names Unlink, and it is drawn back",
              laid and whole and toast and unchanged and elsewhere == {} and len(intact) == 12 and all(ok for _, ok in intact),
              toast=run.toast(), unchanged=unchanged, elsewhere=elsewhere, intact=intact)


def block_outline_drawn_while_selected(run):
    """Rewritten in format 2 (design §9.1): a drag on a whole block of a larger grid pans the quilt, so the outline moves
    on screen with the block, drawn where it lies, not in the move drag's group."""
    laid = twelve_blocks(run)
    piece = piece_of(run, "b1", "p5")
    click_piece(run, piece)
    block = run.js(CLIENT_RECT, [0, 0, 9, 9])
    still = run.js(OUTLINES)
    drag_piece(run, piece, [(20, 10), (40, 20)])
    moving = run.js(OUTLINES)
    release(run)
    run.check("blocks: a selected block's dashed outline lies on its rectangle, and stays on it while a drag on the block pans the quilt",
              laid and len(still["outlines"]) == 1 and near(still["outlines"][0], block)
              and len(moving["outlines"]) == 1 and moving["moving"] == 0 and near(moving["outlines"][0], shifted(block, 40, 20)),
              block=block, still=still, moving=moving)


# REPEAT_TWELVE with the Nine Patch repeated once: a 1 × 1 grid, whose block a drag moves (design §9.1).
REPEAT_ONE = REPEAT_TWELVE.replace("across: 3, down: 4", "across: 1, down: 1")


def block_outline_moves_with_a_one_by_one_grid(run):
    """The task 1.7 review, M6: the outline in the move drag's group, as a drag on a 1 × 1 grid's block moves it."""
    run.js(LAY_NINE)
    run.wait_until(PIECE_COUNT_IS, arg=9)
    run.js(LOG_POINTER)
    laid = run.js(REPEAT_ONE) == 9
    piece = piece_of(run, "b1", "p5")
    click_piece(run, piece)
    block = run.js(CLIENT_RECT, [0, 0, 9, 9])
    still = run.js(OUTLINES)
    drag_piece(run, piece, [(20, 10), (40, 20)])
    moving = run.js(OUTLINES)
    release(run)
    run.check("blocks: the dashed outline of a 1 × 1 grid's block moves with it in a drag, in the drag's group",
              laid and len(still["outlines"]) == 1 and near(still["outlines"][0], block)
              and len(moving["outlines"]) == 1 and moving["moving"] == 1 and near(moving["outlines"][0], shifted(block, 40, 20)),
              block=block, still=still, moving=moving)


def block_outline_stays_while_one_piece_is_dragged(run):
    """Rewritten in D3b-2: on release the move is made in every block, where D3a refused it."""
    laid = twelve_blocks(run)
    piece, p5 = piece_of(run, "b1", "p5"), part_ids(run, "p5")
    first, second = second_click(run, piece)
    block, before, inch = run.js(CLIENT_RECT, [0, 0, 9, 9]), run.js(OUTLINES), run.js(SCALE)
    places = run.js(PLACES_OF, p5)
    drag_piece(run, piece, [(inch / 3, 0), (2 * inch / 3, 0), (inch, 0)])
    moving = run.js(OUTLINES)
    release(run)
    followed = run.wait_until(FOLLOWED_BY, arg=[p5, places, 1, 0])
    elsewhere, intact = drawn_elsewhere(run.js(DRAWN)), run.js(INTACT)
    run.check("blocks: while one piece of a block is dragged its block's outline stays put and the selection box moves, "
              "and on release the piece moves in all 12 blocks",
              laid and len(first) == 9 and second == [piece] and len(before["outlines"]) == 1 and near(before["outlines"][0], block)
              and len(moving["outlines"]) == 1 and moving["moving"] == 0 and near(moving["outlines"][0], block)
              and near(moving["box"], shifted(before["box"], inch, 0)) and followed and elsewhere == {}
              and len(intact) == 12 and all(ok for _, ok in intact),
              block=block, before=before, moving=moving, inch=inch, places=run.js(PLACES_OF, p5), elsewhere=elsewhere)


def plain_pieces_select_as_before(run):
    """Guard: a plain piece is selected alone, a second click keeps it, and a Shift click adds one piece."""
    run.js(LAY_NINE)
    run.wait_until(PIECE_COUNT_IS, arg=9)
    run.js(LOG_POINTER)
    run.js("() => { Q.editor.setSelection([]); Q.editor.fit(); }")
    first, second = second_click(run, "n5")
    click_piece(run, "n1", shift=True)
    shift = selection(run)
    run.check("blocks: plain pieces select as before: one piece per click, a second click keeps it, Shift adds one",
              first == ["n5"] and second == ["n5"] and shift == ["n1", "n5"], first=first, second=second, shift=shift)


# D3a-5

def fabric_follows_the_part(run):
    laid = twelve_blocks(run)
    piece, p1 = piece_of(run, "b7", "p1"), sorted(part_ids(run, "p1"))
    click_piece(run, piece)
    whole = run.wait_until(BLOCK_LINE_IS, arg=WHOLE_LINE)
    click_piece(run, piece)
    one = run.wait_until(BLOCK_LINE_IS, arg=ONE_PIECE_LINE)
    before = run.js(FABRICS)
    click_cream(run)
    creamed = run.wait_until(FABRIC_COUNT_IS, arg=["cream", 60])
    after = run.js(FABRICS)
    changed = sorted(i for i in after if after[i] != before[i])
    run.check("blocks: a click, a second click and Cream change that piece in all 12 blocks",
              laid and whole and one and creamed and changed == p1 and all(after[i] == "cream" for i in p1),
              section=block_section(run), changed=changed)
    run.close_sheet()


def fabric_dropped_on_a_block_piece_follows(run):
    """Guard: a fabric dropped on an unselected piece of a linked block changes that part in every block."""
    if run.phone_layout:
        # Dragging a fabric onto the canvas is the desktop layout's gesture; phones are out of scope, and the click
        # path (a click, a second click, then the fabric) is checked at every width.
        print("SKIP blocks: Cream dropped on a piece of b7 changes that piece in all 12 blocks (a desktop gesture)")
        return
    laid = twelve_blocks(run)
    piece, p1 = piece_of(run, "b7", "p1"), sorted(part_ids(run, "p1"))
    before = run.js(FABRICS)
    drop_fabric(run, run.js(CREAM_INDEX), run.js(PIECE_MIDDLE, piece))
    creamed = run.wait_until(FABRIC_COUNT_IS, arg=["cream", 60])
    after = run.js(FABRICS)
    changed = sorted(i for i in after if after[i] != before[i])
    run.check("blocks: Cream dropped on a piece of b7 changes that piece in all 12 blocks",
              laid and creamed and changed == p1 and all(after[i] == "cream" for i in p1), changed=changed)


# D3a fix wave

# The element with the focus: its tag, id and text.
FOCUSED = """() => { const a = document.activeElement;
  return { tag: a.tagName, id: a.id, text: a.textContent.trim() }; }"""
# The client rect, as [left, top, right, bottom], round the given pieces as the canvas draws them.
PIECES_RECT = """(ids) => { const rects = ids.map((id) => document.querySelector(`.piece[data-id="${id}"]`).getBoundingClientRect());
  return [Math.min(...rects.map((r) => r.left)), Math.min(...rects.map((r) => r.top)),
    Math.max(...rects.map((r) => r.right)), Math.max(...rects.map((r) => r.bottom))]; }"""
# A new quilt holding a 1 × 1 grid of a 3″ block whose definition has only part p1, laid as piece kept, while its one
# copy also names p9 as piece lost: no open or edit leaves such a cell, so it is set through Q.quiltEdits.applyChange,
# which runs no repair.
LAY_LOST_PART = """() => { Q.store.newProject(false); const s = Q.store.state;
  const sq3 = { id: 'sq3', name: 'Square 3', type: 'square', params: { size: 3 }, points: Q.geo.buildShape('square', { size: 3 }) };
  const definition = { id: 'blk_lost', name: 'Lost', width: 3, height: 3,
    parts: [{ id: 'p1', shapeId: 'sq3', x: 1.5, y: 1.5, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: null }] };
  const grid = { id: 'grd_lost', left: 0, top: 0, block: 'blk_lost', arrangement: 'straight', across: 1, down: 1,
    cells: [{ copy: { rotation: 0, flipX: 1, flipY: 1 }, ids: { p1: 'kept', p9: 'lost' } }], plainFabric: null, triangles: null, sashing: null };
  const tree = { blocks: [definition], layout: { ...s.layout, centre: { ...s.layout.centre, grids: [grid] } }, order: ['kept', 'lost'] };
  return Q.quiltEdits.applyChange(Q.quiltEdits.changeWith(s, { shapes: [sq3], tree })).applied; }"""


def select_buttons_keep_the_focus_off_unlink(run):
    """The Select buttons rebuild the side panel and take their own button away; the focus goes to the section's other
    Select button, else to its heading, never to Unlink, which a second Enter would press."""
    laid = twelve_blocks(run)
    select(run, [piece_of(run, "b5", "p1")])
    run.wait_until(BLOCK_LINE_IS, arg=ONE_PIECE_LINE)
    run.click("#s-select-its-block", timeout=SHORT_WAIT)
    whole = run.wait_until(BLOCK_LINE_IS, arg=WHOLE_LINE)
    after_its_block = run.js(FOCUSED)
    run.click("#s-select-all-blocks", timeout=SHORT_WAIT)
    everything = run.wait_until(SELECTION_SIZE_IS, arg=108)
    after_all = run.js(FOCUSED)
    run.check("blocks: after Select its block the focus is on Select all 12, and after Select all 12 on the Block heading, not Unlink",
              laid and whole and everything and after_its_block["id"] == "s-select-all-blocks"
              and after_all == {"tag": "H4", "id": "", "text": "Block"},
              after_its_block=after_its_block, after_all=after_all)
    run.close_sheet()


def block_outline_turns_with_its_block(run):
    """Guard: mid-turn on the rotate handle a whole block's dashed outline turns with its pieces; Escape puts it back."""
    laid = twelve_blocks(run)
    b5 = ids_of(run, "b5")
    click_piece(run, b5[0])
    whole = sorted(selection(run)) == sorted(b5)
    before = run.js(PIECES_NOW)
    centre, radius = press_rotate_handle(run)
    turn_through(run, centre, radius, [15, 30, 45])
    turning, pieces = run.js(OUTLINES), run.js(PIECES_RECT, b5)
    run.page.keyboard.press("Escape")
    release(run)
    unchanged = run.js(PIECES_NOW) == before
    run.check("blocks: a whole block turned 45° on the rotate handle carries its outline round with its pieces",
              laid and whole and len(turning["outlines"]) == 1 and near(turning["outlines"][0], pieces, 2) and unchanged,
              outlines=turning["outlines"], pieces=pieces, unchanged=unchanged)


def block_with_a_lost_part_draws_no_outline(run):
    """Rewritten in format 2: a copy lays its definition's parts, so a cell naming a part the definition lacks lays
    nothing for it. Selecting the block draws its one piece and one block outline, with no console message."""
    seen = len(run.record["console"])
    laid = run.js(LAY_LOST_PART)
    ids = run.js("() => Q.store.state.pieces.map((p) => p.id)")
    select(run, ["kept"])
    drawn = run.js(OUTLINES)
    run.check("blocks: a copy naming a part its definition lacks lays only the parts it has, with no console message",
              laid and ids == ["kept"] and drawn["box"] is not None and len(drawn["outlines"]) == 1
              and len(run.record["console"]) == seen, ids=ids, drawn=drawn, console=run.record["console"][seen:])


# D3b-1

LAYOUT = "#repeat-layout"
PLAIN_FABRIC = "#repeat-plain-fabric"
PLAIN_FABRIC_SHOWN = "() => { const f = document.querySelector('#repeat-plain-field'); return !!f && !f.hidden && f.offsetParent !== null; }"
PLAIN_FABRIC_HIDDEN = "() => { const f = document.querySelector('#repeat-plain-field'); return !!f && f.hidden && f.offsetParent === null; }"
# The Layout list's options as [value, text], and the one chosen.
LAYOUT_OPTIONS = """() => { const list = document.querySelector('#repeat-layout');
  return list && { options: [...list.options].map((o) => [o.value, o.textContent]), chosen: list.value }; }"""
# Each placed block's turn, read from its first part's piece, by placed id b<n> (IDS_OF's names).
TURNS = """() => Object.fromEntries([...Q.blocks.placedBlocks(Q.store.state).values()].map(({ definition, pieces }) =>
  ['b' + (pieces[0].origin.cell + 1), Math.round(Q.blocks.placementOf(definition, definition.parts[0], pieces[0]).rotation)]))"""
# The plain pieces' fabrics, in drawing order.
PLAIN_FABRICS = "() => Q.store.state.pieces.filter((p) => !p.block).map((p) => p.fabricId)"
FOUR_LINE = "4 blocks, each 9″ × 9″. The quilt becomes 18″ × 18″."
TWO_AND_TWO_LINE = "2 blocks and 2 plain blocks, each 9″ × 9″. The quilt becomes 18″ × 18″."


def open_repeat_on_nine(run):
    """A new quilt of the nine squares, all selected, with the Repeat dialog open on them. A dialog a failed check left
    open is closed first, so that failure is not counted again here."""
    if run.js(DIALOG_OPEN):
        run.page.keyboard.press("Escape")
        run.wait_until(DIALOG_CLOSED)
    lay_nine_selected(run)
    run.wait_until(BLOCK_LINE_IS, arg=REPEAT_LINE)
    run.click("#s-repeat", timeout=SHORT_WAIT)
    return run.wait_until(DIALOG_OPEN)


def choose(run, selector, value):
    run.page.locator(selector).select_option(value)


def repeat_turned_layout(run):
    opened = open_repeat_on_nine(run)
    type_counts(run, "2", "2")
    straight = run.wait_until(LINE_IS, arg=FOUR_LINE)
    # Choosing a list fires change, not input: each line below is drawn with no key pressed.
    choose(run, LAYOUT, "alternate")
    alternate = run.wait_until(LINE_IS, arg=TWO_AND_TWO_LINE)
    choose(run, LAYOUT, "turned")
    turned = run.wait_until(LINE_IS, arg=FOUR_LINE)
    run.page.click("#repeat-go", timeout=SHORT_WAIT)
    laid = run.wait_until(PIECE_COUNT_IS, arg=36)
    turns = run.js(TURNS)
    run.check("blocks: Turned (pinwheel) redraws the live line without typing and lays 4 blocks turned 0°, 90°, 270° and 180°",
              opened and straight and alternate and turned and laid and turns == {"b1": 0, "b2": 90, "b3": 270, "b4": 180},
              line=run.js("() => document.querySelector('#repeat-line').textContent"), turns=turns, quilt=run.js(QUILT))
    run.close_sheet()


def plain_block_fabric_shown_for_alternate(run):
    opened = open_repeat_on_nine(run)
    hidden_at_first = run.wait_until(PLAIN_FABRIC_HIDDEN)
    # Typed while the focus is still in Blocks across: a key pressed on a focused list would choose in it.
    type_counts(run, "3", "3")
    choose(run, LAYOUT, "alternate")
    shown = run.wait_until(PLAIN_FABRIC_SHOWN)
    choices = run.js(f"() => [...document.querySelector('{PLAIN_FABRIC}').options].map((o) => o.textContent)")
    choose(run, LAYOUT, "straight")
    hidden = run.wait_until(PLAIN_FABRIC_HIDDEN)
    run.check("blocks: Plain block fabric shows for Alternate with plain blocks, Choose later first, and hides for Straight",
              opened and hidden_at_first and shown and hidden and choices[:1] == ["Choose later"] and "Cream" in choices,
              choices=choices)
    choose(run, LAYOUT, "alternate")
    choose(run, PLAIN_FABRIC, "cream")
    lined = run.wait_until(LINE_IS, arg="5 blocks and 4 plain blocks, each 9″ × 9″. The quilt becomes 27″ × 27″.")
    run.page.click("#repeat-go", timeout=SHORT_WAIT)
    laid = run.wait_until(PIECE_COUNT_IS, arg=49)
    fabrics, quilt = run.js(PLAIN_FABRICS), run.js(QUILT)
    run.check("blocks: Alternate 3 by 3 lays 5 linked blocks and 4 plain blocks in the fabric chosen",
              lined and laid and fabrics == ["cream"] * 4 and quilt["linked"] == 45 and quilt["size"] == [27, 27],
              fabrics=fabrics, quilt=quilt)
    run.close_sheet()


def repeat_layouts_offered(run):
    opened = open_repeat_on_nine(run)
    layouts = run.js(LAYOUT_OPTIONS)
    run.check("blocks: the Layout list offers Straight, Turned (pinwheel) and Alternate with plain blocks, Straight chosen",
              opened and layouts == {"options": [["straight", "Straight"], ["turned", "Turned (pinwheel)"],
                                                 ["alternate", "Alternate with plain blocks"]], "chosen": "straight"},
              layouts=layouts)
    run.page.keyboard.press("Escape")
    run.wait_until(DIALOG_CLOSED)
    run.close_sheet()


# D3b-2

# The ids of the pieces turned from 0°, sorted.
TURNED_IDS = "() => Q.store.state.pieces.filter((p) => p.rotation !== 0).map((p) => p.id).sort()"
ALL_TURNED_TO = "([ids, deg]) => Q.store.state.pieces.filter((p) => ids.includes(p.id)).every((p) => p.rotation === deg)"


def second_click_then_turn_follows(run):
    laid = twelve_blocks(run)
    piece, p5 = piece_of(run, "b5", "p5"), sorted(part_ids(run, "p5"))
    first, second = second_click(run, piece)
    run.click("#inspector [data-rot='45']", timeout=SHORT_WAIT)
    turned = run.wait_until(ALL_TURNED_TO, arg=[p5, 45])
    now, intact = run.js(TURNED_IDS), run.js(INTACT)
    run.check("blocks: a second click on a square and Rotate 45° in the side panel turn that square in all 12 blocks",
              laid and len(first) == 9 and second == [piece] and turned and now == p5
              and len(intact) == 12 and all(ok for _, ok in intact),
              second=second, turned=now, intact=intact)
    run.close_sheet()


# D3b-3

SASHING_OPEN = "() => document.querySelector('#sashing-dialog').open"
SASHING_CLOSED = "() => !document.querySelector('#sashing-dialog').open"
# The Sashing dialog's counts as they stand, its live line, and whether Add sashing can be pressed.
SASHING_BOXES = """() => ({ cols: document.querySelector('#sashing-cols').value, rows: document.querySelector('#sashing-rows').value,
  line: document.querySelector('#sashing-line').textContent, go: !document.querySelector('#sashing-go').disabled })"""
# A new quilt holding one plain 3″ square, set through Q.quiltEdits.applyChange as LAY_NINE sets its squares.
NEW_QUILT_WITH_A_SQUARE = """() => { Q.store.newProject(false); ADD_LOOSE
  const sq3 = { id: 'sq3', name: 'Square 3', type: 'square', params: { size: 3 }, points: Q.geo.buildShape('square', { size: 3 }) };
  const square = { id: 'plain', shapeId: 'sq3', x: 1.5, y: 1.5, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: null, fill: {} };
  return Q.quiltEdits.applyChange(addLoose(Q.store.state, [square], { shapes: [sq3] })).applied; }""".replace("ADD_LOOSE", ADD_LOOSE)


def sashing_boxes(run):
    """Opens Add sashing from the Quilt panel, with nothing selected, and reads its boxes; then closes it."""
    select(run, [])
    run.click("#q-sashing", timeout=SHORT_WAIT)
    opened = run.wait_until(SASHING_OPEN)
    boxes = run.js(SASHING_BOXES)
    run.page.keyboard.press("Escape")
    run.wait_until(SASHING_CLOSED)
    run.close_sheet()
    return opened, boxes


def sashing_starts_at_the_blocks_counts(run):
    loaded = twelve_blocks(run)
    opened, boxes = sashing_boxes(run)
    run.check("blocks: Add sashing on a 3 by 4 Nine Patch of linked blocks starts with 3 blocks across and 4 down",
              loaded and opened and boxes["cols"] == "3" and boxes["rows"] == "4" and boxes["go"], boxes=boxes, quilt=run.js(QUILT))
    # Guard: a quilt that is no grid of linked blocks starts with the boxes empty, as before.
    laid = run.js(NEW_QUILT_WITH_A_SQUARE)
    plain = run.wait_until(PIECE_COUNT_IS, arg=1)
    opened, boxes = sashing_boxes(run)
    run.check("blocks: Add sashing after New quilt and a plain square starts with the counts empty",
              laid and plain and opened and boxes["cols"] == "" and boxes["rows"] == "", boxes=boxes)


# D3c-2

SETTING = "#repeat-setting"
TRIANGLE_FABRIC = "#repeat-triangle-fabric"
# A new quilt holding a 6″ Nine Patch of nine 2″ squares n1…n9 from (0, 0), with no fabric yet, set as LAY_NINE sets its
# squares. The new quilt's own library holds one Teal.
LAY_SIX = """() => { Q.store.newProject(false); ADD_LOOSE
  const sq2 = { id: 'sq2', name: 'Square 2', type: 'square', params: { size: 2 }, points: Q.geo.buildShape('square', { size: 2 }) };
  const pieces = Array.from({ length: 9 }, (_, i) => ({ id: 'n' + (i + 1), shapeId: 'sq2', x: 1 + 2 * (i % 3),
    y: 1 + 2 * Math.floor(i / 3), rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: null, fill: {} }));
  return Q.quiltEdits.applyChange(addLoose(Q.store.state, pieces, { shapes: [sq2] })).applied; }""".replace("ADD_LOOSE", ADD_LOOSE)
TEAL_ID = "() => Q.store.state.fabrics.find((f) => f.name === 'Teal').id"
# What the Repeat dialog shows: whether each of its optional parts is on screen, the hint's text, and the choices of the
# Setting and Setting triangle fabric lists.
REPEAT_CHOICES = """() => { const at = (id) => document.getElementById(id);
  const shown = (id) => !!at(id) && !at(id).hidden && at(id).offsetParent !== null;
  const choices = (id) => (at(id) ? [...at(id).options].map((o) => [o.value, o.textContent]) : null);
  return { layout: shown('repeat-layout-field'), plain: shown('repeat-plain-field'), triangle: shown('repeat-triangle-field'),
    gridHint: shown('repeat-grid-hint'), hint: shown('repeat-on-point-hint'), hintText: at('repeat-on-point-hint') ? at('repeat-on-point-hint').textContent : null,
    settings: choices('repeat-setting'), triangleFabrics: choices('repeat-triangle-fabric') }; }"""
# The cutting guide's Teal rows, each its rowText(row).main and whether the open guide lists a row with those words.
TEAL_ROWS = """() => { const s = Q.store.state, teal = s.fabrics.find((f) => f.name === 'Teal').id, g = Q.cuttingPage.build(s);
  const listed = [...document.querySelectorAll('#cutting-page .cg-main')].map((m) => m.textContent);
  const fabric = g.fabrics.find((f) => f.fabricId === teal);
  return (fabric ? fabric.rows : []).map((row) => { const main = Q.cuttingPage.rowText(row, g.settings).main;
    return { main, listed: listed.some((text) => text.includes(main)) }; }); }"""
SIX_STRAIGHT_LINE = "9 blocks, each 6″ × 6″. The quilt becomes 18″ × 18″."
ON_POINT_LINE = ("13 blocks set on point, each 6″ × 6″, with 8 side and 4 corner setting triangles. "
                 "The quilt becomes about 25½″ × 25½″.")
ON_POINT_HINT = ("Set on point, the blocks are turned so their corners point up, down and to the sides, with setting "
                 "triangles round the edge. The quilt's sides are not whole inches, so the blocks snap to each other's "
                 "corners rather than to the grid. The guide cuts most setting triangles a little large: trim them "
                 "after sewing.")
# The two setting-triangle rows of a 6″ block set on point 3 by 3 (design section 1.8; tests/cutting-guide.test.js).
SETTING_TRIANGLE_ROWS = [
    "8 triangles from 2 squares 10″ (finish about 8½″ on the long side) — cut large and trim after sewing: "
    "the exact square is about 9¾″",
    "4 triangles from 2 squares 5¼″ (finish about 4¼″ on the short sides) — cut large and trim after sewing: "
    "the exact square is about 5⅛″",
]


def on_point_three_by_three(run):
    if run.js(DIALOG_OPEN):
        run.page.keyboard.press("Escape")
        run.wait_until(DIALOG_CLOSED)
    run.js(LAY_SIX)
    run.wait_until(PIECE_COUNT_IS, arg=9)
    run.page.focus(CANVAS)
    run.page.keyboard.press("Control+a")
    run.wait_until(SELECTION_SIZE_IS, arg=9)
    run.wait_until(BLOCK_LINE_IS, arg=REPEAT_LINE)
    run.click("#s-repeat", timeout=SHORT_WAIT)
    opened = run.wait_until(DIALOG_OPEN)
    straight_at_first = run.js(REPEAT_CHOICES)
    type_counts(run, "3", "3")
    straight = run.wait_until(LINE_IS, arg=SIX_STRAIGHT_LINE)
    # Choosing a list fires change, not input: the line, the hint and the fabric list come with no key pressed.
    choose(run, SETTING, "onPoint")
    lined = run.wait_until(LINE_IS, arg=ON_POINT_LINE)
    on_point = run.js(REPEAT_CHOICES)
    teal, triangle_fabrics = run.js(TEAL_ID), on_point["triangleFabrics"] or []
    run.check("blocks: Setting On point redraws the live line without typing, shows Setting triangle fabric (Choose later "
              "first) and the on-point hint, and hides Layout, Plain block fabric and the straight grid's hint",
              opened and straight and lined
              and straight_at_first["settings"] == [["straight", "Straight"], ["onPoint", "On point"]]
              and straight_at_first["layout"] and not straight_at_first["triangle"] and not straight_at_first["hint"]
              and straight_at_first["gridHint"]
              and not on_point["layout"] and not on_point["plain"] and on_point["triangle"] and on_point["hint"]
              and not on_point["gridHint"]
              and on_point["hintText"] == ON_POINT_HINT
              and triangle_fabrics[:1] == [["", "Choose later"]] and [teal, "Teal"] in triangle_fabrics,
              line=run.js("() => document.querySelector('#repeat-line').textContent"), at_first=straight_at_first, on_point=on_point)
    choose(run, TRIANGLE_FABRIC, teal)
    run.page.click("#repeat-go", timeout=SHORT_WAIT)
    laid = run.wait_until(PIECE_COUNT_IS, arg=129)
    run.click("#btn-cutting", timeout=SHORT_WAIT)
    guide = run.wait_until(GUIDE_OPEN)
    rows = run.js(TEAL_ROWS)
    run.check("blocks: Repeat on point 3 by 3 in Teal lays 129 pieces, and the guide cuts the setting triangles from "
              "squares 10″ and 5¼″, to trim after sewing",
              laid and guide and [row["main"] for row in rows] == SETTING_TRIANGLE_ROWS and all(row["listed"] for row in rows),
              rows=rows, quilt=run.js(QUILT))
    if guide:
        close_guide(run)
    run.close_sheet()


CHECKS = [
    repeat_nine_patch_fills_the_quilt,
    block_section_for_a_whole_block,
    block_section_for_pieces_of_many_blocks,
    block_section_for_two_pieces_of_one_block,
    block_section_for_part_of_a_block_with_a_plain_piece,
    unlink_frees_a_block,
    block_buttons_hidden_while_locked,
    repeat_dialog_takes_the_counts_first,
    repair_notice_names_unlinked_pieces,
    undo_repeat,
    blocks_survive_reload,
    unlink_takes_the_focus_to_the_panel_heading,
    flat_shape_offers_no_repeat,
    click_selects_the_whole_block,
    second_click_selects_one_piece,
    second_click_selects_one_piece_while_locked,
    click_in_a_larger_selection_keeps_it,
    shift_click_adds_a_whole_block,
    marquee_takes_whole_blocks,
    dragging_one_piece_out_of_its_block_is_drawn_back,
    dragging_a_block_is_refused,
    block_outline_drawn_while_selected,
    block_outline_moves_with_a_one_by_one_grid,
    block_outline_stays_while_one_piece_is_dragged,
    plain_pieces_select_as_before,
    fabric_follows_the_part,
    fabric_dropped_on_a_block_piece_follows,
    select_buttons_keep_the_focus_off_unlink,
    block_outline_turns_with_its_block,
    block_with_a_lost_part_draws_no_outline,
    repeat_turned_layout,
    plain_block_fabric_shown_for_alternate,
    repeat_layouts_offered,
    second_click_then_turn_follows,
    sashing_starts_at_the_blocks_counts,
    on_point_three_by_three,
]


def run(run):
    run.open_app()
    for check in CHECKS:
        attempt(run, check)
