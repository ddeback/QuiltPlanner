# Compare quilt captures

Run from the repository root with Python 3, Playwright and headless Chromium.
Set `CHROME_PATH` to the installed browser executable if needed. For the regular
production and browser checks see [QuiltPlanner checks](../README.md).

## Capture current samples and fixtures

```sh
work=$(mktemp -d)
mkdir "$work/base"
git archive HEAD | tar -x -C "$work/base"
python3 tests/gate/capture.py --app "$work/base" --out "$work/old" --fixtures "$work/base/tests/gate/fixtures"
python3 tests/gate/capture.py --app . --out "$work/new" --fixtures tests/gate/fixtures
python3 tests/gate/compare.py "$work/old" "$work/new" --diff
```

Use the same browser, samples and fixtures on both sides when checking parity.
Each capture uses the samples in its own `--app` folder. The example compares
HEAD with the working tree, including uncommitted changes. Omit `--fixtures`
on both runs to compare samples alone. Each output folder must be new or empty.

The current app opens 13 samples and 22 Format 3 fixtures, giving 315 matrix
points. `fixtures/start/` holds the starting quilts and Repeat answers and is
excluded. The 44″ Churn Dash, Ohio Star and Sawtooth Star fixtures include the
original borders. Their 36″ picker counterparts contain the centres alone.
Each build must use fixtures in its own project format. Check for changed
sample and fixture content when comparing builds across a format change.

`capture.py` serves a temporary copy of the app over loopback HTTP. It reuses the
browser suite’s startup check and exposes the modules as `window.Q` only in the
temporary interactive copy. Classic releases already provide that namespace.
Chromium uses a fresh context and the `gate` database. Any console message or
page error fails the capture, including during the second after the last call
when a delayed save can run.

## Captured output

`capture.js` opens each quilt through `Q.store.importProjectFile`. Each
`samples/<slug>/` or `fixtures/<name>/` folder holds

- `canvas.sha256` with the SHA-256 of the RGBA pixel bytes from `getImageData`
  on `Q.exporter.renderCanvas({ dpi: 20 })` before changing any settings.
- `pieces.json` listing pieces in drawing order with the fields shared across
  formats (`id`, `shapeId`, `x`, `y`, `rotation`, `flipX`, `flipY`, `scale`,
  `fabricId` and `fill`). This catches changes that the canvas may hide.
- A folder for each point below with `build.json`, the printed `guide.html`,
  `templates.html` and `yardage.json`. Maps in `build.json` are saved as entries
  sorted by key. Each point reopens the quilt and sets the seam and sewing choices.

| Point | Seam | Sewing (triangles, triangleSquares, flyingGeese) |
|---|---|---|
| `defaults` | 0.25 | cut, twoAtATime, fourAtATime |
| `seam-0.125`, `seam-0.375`, `seam-0.5` | as named | as `defaults` |
| `tri-sew`, `tri-sewAndTrim` | 0.25 | sew or sewAndTrim, twoAtATime, fourAtATime |
| `sew-hst8`, `sew-hst1` | 0.25 | sew, eightAtATime or oneAtATime, fourAtATime |
| `sew-geese-flip` | 0.25 | sew, twoAtATime, stitchAndFlip |

`compare.py OLD NEW [--expect FILE] [--diff]` prints each differing file (`differs`, `only in OLD`, `only in NEW`) and
ends with `N differences`. It pretty-prints JSON and breaks HTML at every
`><`. `--diff` prints a unified diff of each differing file in that form.

An expect file names each expected difference and the change it allows, one per line. It accepts `#` comments.

```text
fixtures/turned30/*/templates.html contains-only:class="tpl-grain"|No grain arrow
```

Paths are relative to the capture. The patterns `*`, `?` and `[...]` match inside one path segment only. A differing file is
expected when an expect line names it and every line removed or added matches (Python `re.search`) the regex of one of
the expect lines that name it. A difference that matches no line, a changed line no regex allows, and an expect line
that matches no differing file (`expected but unchanged`) each fail the run.

## Historical Format 1 captures

For v0.7.1 (`3d425a1`), use its eight samples and the three archived Format 1
samples. The root of `tests/gate/fixtures` holds Format 3 files that v0.7.1
cannot read. The original base capture and timing quilts are local artifacts.

```sh
legacy=$(mktemp -d)
mkdir "$legacy/app"
git archive 3d425a1 | tar -x -C "$legacy/app"
git archive 1563efb tests/gate/fixtures/v1-samples | tar -x -C "$legacy"
python3 tests/gate/capture.py --app "$legacy/app" --fixtures "$legacy/tests/gate/fixtures/v1-samples" --out "$legacy/capture"
```

### Recreate the historical fixtures

Use the app archive above and the Format 1 fixture helper from `1563efb`.
The current helper generates Format 3 projects. Keep this output separate from
the checked-in fixtures.

```sh
git archive 1563efb tests/cutting-fixtures.js | tar -x -C "$legacy/app"
python3 tests/gate/capture.py --make-fixtures --app "$legacy/app" --fixtures "$legacy/fixtures"
python3 tests/gate/capture.py --app "$legacy/app" --fixtures "$legacy/fixtures" --out "$legacy/full"
```

`v070_fixtures.js` makes 12 Repeat quilts and seven `fx-*` quilts. The runner
also copies the three original block samples and writes the historical timing
quilts to `tests/gate/timing/`. IDs are random, so make a new baseline after
regenerating. The generator refuses to replace either nonempty output folder
unless `--force` is given. That option empties both folders first.

### Historical timing diagnostics

After generating the timing quilts, run

```sh
python3 tests/gate/capture.py --timing --app "$legacy/app" --label 3d425a1 --out "$legacy/timing.json"
```

The file records the Git revision and dirty state for a checkout or the supplied
label for an archive. An existing file is replaced only with `--force`. For each
quilt the runner measures opening the file and moving the first piece alternately
¼″ right and left, including the editor redraw. It makes five warm-up moves
before measuring three rounds of 20 moves. The report includes each measured
move, round medians, their median (`medianOfMediansMs`) and their spread
(`spreadMs`, largest less smallest).

Compare the recorded medians and spread for drift on the same machine and browser.
The linked quilts move the same part of every placed block (900 pieces in `repeat-30x30`, 6,400 in `linked-57600`).
The file records the user agent and `navigator.hardwareConcurrency`. Durations are diagnostic only.
[Current review policy and measurement history](../README.md#timing-history).
