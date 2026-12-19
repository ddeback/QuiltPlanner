# The format gate

What the app shows of a fixed set of quilts, captured on the base (`3d425a1`, v0.7.1) and captured again on any later
tree, so a milestone can show that its change to the file format changes nothing a quilter sees, or exactly what it
should. Everything here is dev tooling, untracked like the rest of `tests/`. Run from the repository root with
`tests/.venv/bin/python` (Playwright 1.63.0; see `tests/run.sh` to make the venv again).

## Files

- `capture.py`: opens the app's own `index.html` from `file://` in a fresh Chromium profile, its store on the
  database `gate`, and drives it. Any console message or page error fails the run, one that comes in the second
  after the last call (the store's delayed save) included.
- `capture.js`: added to the page by `capture.py`; opens each quilt with `Q.store.importProjectFile` and captures it.
- `v070_fixtures.js`: lays the gate's own quilts with v0.7.1's tools (`--make-fixtures` only).
- `compare.py`: compares two captures file by file.
- `base-3d425a1/`: the base capture. `timing-3d425a1.json`: the base's timing.
- `fixtures/`: the gate's quilts; `fixtures/start/` each Repeat fixture before Repeat, with its Repeat answers;
  `fixtures/v1-samples/` the v1 Churn Dash, Sawtooth Star and Ohio Star. `timing/`: the timing quilts (always this
  folder, whatever `--fixtures` names).
- The 12 Repeat fixtures: `straight`, `turned`, `alternate`, `onpoint`, `sashed`, `sashed-moved`, `dragged`,
  `turned30`, `pasted`, `recoloured`, `overlap` (a copy of b9 pasted exactly over b5: two blocks claim one cell) and
  `rect90` (a 6″ × 4″ block, the kite and four 2″ squares, repeated 3 × 3, then b5 turned 90°: it no longer covers its
  cell). Then 7 `fx-*` quilts and the 3 `v1-samples`.

## Capture a tree and compare it with the base

```sh
tests/.venv/bin/python tests/gate/capture.py --app . --out /tmp/gate-new --fixtures tests/gate/fixtures
tests/.venv/bin/python tests/gate/compare.py tests/gate/base-3d425a1 /tmp/gate-new --expect expected.txt
```

`--app` is any folder holding the shipped files and `samples/`: `.` is the working tree, uncommitted edits included;
a commit is `git archive <commit> | tar -x -C DIR`. The page also gets this checkout's `tests/cutting-fixtures.js`
copied in beside it. `--out` must be a new or empty folder.

A capture holds, per quilt, `<quilt>/canvas.sha256` (SHA-256 of the RGBA pixel bytes, `getImageData`, of
`Q.exporter.renderCanvas({ dpi: 20 })` at the file's own values) and, per matrix point, `<quilt>/<point>/` with
`build.json`, `guide.html` (printed), `templates.html` and `yardage.json`. The quilts are `samples/<slug>` (the
`--app`'s eight samples) and `fixtures/<name>` (every `.quilt` under `--fixtures` except `start/`): 30 quilts, 270
point folders. Beside each `canvas.sha256` is `pieces.json`: the pieces in drawing order with only the fields every
format version keeps (§7.8: `id`, `shapeId`, `x`, `y`, `rotation`, `flipX`, `flipY`, `scale`, `fabricId`, `fill`; no
`origin`, no `block`), so a place or an order the canvas cannot see is still compared. In `build.json` a `Map` (such as
`templateWhys`) is written as its entries sorted by key. Each point opens the file again, then sets the seam allowance and the whole sewing choice:

| Point | Seam | Sewing (triangles, triangleSquares, flyingGeese) |
|---|---|---|
| `defaults` | 0.25 | cut, twoAtATime, fourAtATime |
| `seam-0.125`, `seam-0.375`, `seam-0.5` | as named | as `defaults` |
| `tri-sew`, `tri-sewAndTrim` | 0.25 | sew or sewAndTrim, twoAtATime, fourAtATime |
| `sew-hst8`, `sew-hst1` | 0.25 | sew, eightAtATime or oneAtATime, fourAtATime |
| `sew-geese-flip` | 0.25 | sew, twoAtATime, stitchAndFlip |

`compare.py OLD NEW [--expect FILE] [--diff]` prints each differing file (`differs`, `only in OLD`, `only in NEW`) and
ends with `N differences`. It reads each file as a line diff should show it: JSON pretty-printed, HTML broken at every
`><`. `--diff` prints a unified diff of each differing file in that form.

An expect file names each expected difference and the change it allows, one a line (`#` comments allowed):

```text
fixtures/turned30/*/templates.html contains-only:class="tpl-grain"|No grain arrow
```

The path is relative to the capture; `*`, `?` and `[...]` match inside one path segment only. A differing file is
expected when an expect line names it and every line removed or added matches (Python `re.search`) the regex of one of
the expect lines that name it. A difference that matches no line, a changed line no regex allows, and an expect line
that matches no differing file (`expected but unchanged`) each fail the run.

## Timing

```sh
tests/.venv/bin/python tests/gate/capture.py --timing --app . --out tests/gate/timing-<label>.json [--label L] [--force]
```

The file records the tree: `commit` and `dirty` from git when `--app` is a checkout's root (as `.` is), else the
`--label` given (`3d425a1` for the base, timed from a `git archive`). An existing file is replaced only with `--force`.

For each quilt in `timing/`: the time of `importProjectFile`, then moves of its first piece (one
`Q.quiltEdits.applyChange(Q.quiltEdits.moveBy(state, [id], ±0.25, 0))`, the sign alternating; the editor's redraw runs
inside it): 5 warm-up moves, then 3 rounds of 20. The file holds every move, each round's median, the median of the
three medians (`medianOfMediansMs`) and their spread (`spreadMs`, largest less smallest).

**The bar:** a later tree passes for a quilt when its `medianOfMediansMs` ≤ the base's `medianOfMediansMs` +
max(10% of the base's `medianOfMediansMs`, the base's `spreadMs`). In the linked quilts the first piece is a part, and the move follows to the same
part of every placed block (900 pieces in `repeat-30x30`, 6,400 in `linked-57600`). The file records the user agent and
`navigator.hardwareConcurrency`; compare timings only from the same machine.

## Make the fixtures again

Only on v0.7.1, whose files the upgrade reads:

```sh
git archive 3d425a1 | tar -x -C /tmp/v071
tests/.venv/bin/python tests/gate/capture.py --make-fixtures --app /tmp/v071 --fixtures tests/gate/fixtures --force
```

Without `--force` it refuses while `fixtures/` or `timing/` holds anything; with it, both are emptied first. The
quilts get new random ids, so the base capture must then be made again.

`tests/cutting-fixtures.js` gives every fabric the colour `#345678`, so before a quilt is opened and saved
`v070_fixtures.js` colours each fabric by name: Navy `#1f3a5f`, Cream `#f3ead3`, Teal `#2a8c8c`, One `#b5462f`, Two
`#e3c35a` (a fabric of any other name stops the run). The canvas hash then sees a fabric change.
