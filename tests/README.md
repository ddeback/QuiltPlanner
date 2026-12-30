# QuiltPlanner checks

Run from the repository root. `bash tests/check.sh` runs the static and production checks with Node 22, Python 3, PyYAML and Bash. Add one or more group names to run only those groups. A repeated group runs once.

| Group | What it checks |
| --- | --- |
| `static` | JavaScript syntax, native module linking and dependency checks, the test inventory, example downloads, project round trips, offline cache and release stamp |
| `production` | Every sample and example quilt, seven sampler edits, linked Sawtooth Star and linked Pinwheel at 100%, 125% and 150% with ⅛″, ¼″, ⅜″ and ½″ seams using all three triangle modes |
| `modules` | Strict checks for measurement, grid, draft and storage contracts plus functional tests in Chromium over local HTTP. Run `npm ci` and set `CHROME_PATH` if necessary. |
| `ui` | Full application workflows at desktop and phone widths. Install Python Playwright, its Chromium browser and `pdftotext` (from `poppler-utils`) for checking printed instructions. Set `PYTHON` to the interpreter in your environment. `BROWSER_JOBS` sets workers per viewport and defaults to one. |
| `all` | All four groups |

The [test workflow](../.github/workflows/test.yml) calls this same entry point for both jobs. The first runs `bash tests/check.sh static production modules`, including the production matrix. The other runs `bash tests/check.sh ui`. Both commands run locally without hosted CI.

## What can block a merge

Prioritize correct cutting, assembly, yardage, saved work, block reuse and architecture boundaries. A measured duration alone cannot fail a test or block a merge. If a quilter cannot complete an action, reproduce that behavior and describe its effect. A runner watchdog that expires without observing the outcome leaves that check unverified. Rerun it in isolation and investigate the missing outcome.

The offline checks hold the network response until the editor is usable. They verify service worker delivery and matching versions of the page, application and cutting recipes. The service worker’s own fallback delay is application behavior. No test needs to infer a cache hit from how many seconds elapsed.

## Timing history

Both browser runners append measurements to the ignored file `tests/scratch/timings.jsonl`. Each line identifies the run, browser version and available Git revision. The UI records viewport width and job count as well. CI also prints the measurements to the job log. If the history cannot be written, the test results still stand.

Use `test.timed(name, fn)` for a measured synchronous case and `test.measure(label, fn)` to record an operation inside it. Assert the returned result. A clock that cannot resolve a duration records `null`. The optional `timing=skip` query disables measurement and keeps all assertions.

For drift, compare repeated observations of the same operation, browser, machine, workload and concurrency. Investigate a consistent change separately. Before proposing an enforceable limit, document the task, representative quilts and devices, measured user impact and evidence for the proposed threshold.

## Add an application module

Use a named export and a relative import such as `import { layout } from './layout.js'`.
Register the module by purpose in [the manifest](../scripts/module-manifest.mjs). Run
`node scripts/sync-modules.mjs` and commit the generated changes to `index.html`, `sw.js`
and `tests/module-fixtures.js`. The classic browser test files get a test-only namespace.
The UI runner adds the equivalent exports only to its temporary interactive copy. The offline
suite stages a second copy with the [Pages helper](../scripts/stamp-release.mjs) and checks
real module URLs without injecting the test namespace. It tests a rejected update containing
a stale script, recovery and offline startup. Running that suite requires Node on the path.

Run `npm ci` then `npm run check:types` for the typed measurements, grid cells, draft units, save coordinator and reload checkpoint. The [storage type tests](persistence-contracts.ts) check the file producer against the save contract and keep an unread revision out of comparisons.
The draft reader, assembly renderer and detached block library must load without the active store. Run `node scripts/check-module-dag.mjs` to catch missing imports, cycles and accidental
dependencies on browser state or rendering in the production calculation.

Run `node scripts/sync-modules.mjs --check` to detect missing files or stale generated lists without writing anything. The static suite also checks module linking, offline coverage, test registration and release stamping independently.

## Check the sample picker and project model

Edit the ordered cards and block repeats in `samples/index.json` and the matching `.quilt` files in `samples/`. Set `block` to `null` for a design without a rectangular repeat. The rows in `samples/sampler.json` define the sampler layout. Its fabric roles specify the source quilt and fabrics for sashing, cornerstones and the border.

Run `node scripts/sync-samples.mjs` to regenerate `js/sample-quilt-files.js`. It builds every library block and reopens both framed sampler downloads (44″ and 48″) before writing the bundle. The source quilts stay unchanged. Run `node scripts/sync-samples.mjs --check` for the same read-only comparison Pages uses. Run `node tests/sync-samples.test.mjs` to exercise failures on temporary copies, including missing, reordered and changed samples.

The static checks compare the four example quilts with the library downloads and verify that every example and capture fixture, including Repeat starting quilts, opens and saves unchanged.

Run `node tests/domain-model.test.mjs` to check repeated edits of the same quilt, file and browser persistence, a 1,024-instance mixed grid and damaged inputs. Run `node tests/assembly-orientation.test.mjs` to compare assembly directions with the placements of rotated, mirrored and recoloured blocks. Run `node tests/angled-coverage.test.mjs` for rotated sewing units, border styles, shifted or missing seams and curved patch contacts. The arc tests cover reopened placements, quarter-circle seams and mirrored Drunkard’s Path cutouts on both sides of the 0.01″ threshold. Run `node tests/physical-cuts.test.mjs` for scale, curved templates, strip capacity, half hexagons and exact stock thresholds. The production group runs all four before checking the sample quilts. Files, autosaves and My blocks use Format 3 only.

## Reproduce a cutting list

```sh
node tests/sample-production.test.mjs --csv /tmp/quilt-guides.csv
node tests/sample-production.test.mjs --focus --csv /tmp/reference-quilts.csv
node tests/sample-production.test.mjs --focus --stock 20 25 --csv /tmp/narrow-quilts.csv
```

The full run checks 936 cases across 26 designs. Use `--focus` for the 180 cases that compare the preview with the applied and reopened project. These cover the 48″, 60″ and 72″ sampler, the 36″, 45″ and 54″ Sawtooth Star and the 40″, 50″ and 60″ Pinwheel.

With `--focus`, the optional `--stock` arguments give usable fabric width in inches and waste percentage. The default is 40″ and 10%. For the other reference runs use `20 25`, `36 0` or `42 15`. The independent checks use those values for strip capacity, top fabric, binding and backing.

The Star and Pinwheel each run as loose patches and as linked library blocks. The cuts and purchases must agree, with three assembly rows for the linked Star and four for the linked Pinwheel. The check reconstructs unfinished block and row widths from the exact cut or trim measurements. It also checks four flying geese per Star in sew-first modes and 32 starting squares per fabric for the Pinwheel’s 64 half-square triangle units.

The test starts with placed patch outlines. It checks that every edge meets its neighbors or the perimeter exactly once, including T joints and borders. It checks cut dimensions, strip ends and joins, starting squares and yield, separate purchase rounding for each fabric, backing options, binding, and batting. For linked blocks it compares the assembly plan with the positions of blocks, sashing, cornerstones and borders. Loose sample quilts use the patch checks and have no linked assembly rows. A correct result is a mathematical check. Make a test block before cutting a whole quilt.

## Find a regression test

The cutting suite groups buying, progress, strip pictures, sewing methods, template printing and linked layouts in separate files. [Guide fixtures](guide-fixtures.js) share projects and dialog setup. The storage suite splits history, guide changes, file handling, edits, recovery and service workers from the IndexedDB tests in [store.test.js](store.test.js). Register each file once in [index.html](index.html).

The browser canvas section runs the interruption, gesture and rendering cases with the [shared driver](browser/canvas_driver.py). The [access checks](browser/sections/access.py) cover keyboard navigation and tablet controls. The [printed packet checks](browser/sections/printed_instructions.py) inspect actual PDF text and calibration marks.

## Narrow a failure

```sh
node scripts/run-browser-tests.mjs 'tests/index.html?suite=geometry,cutting&timing=skip'
python3 tests/browser/run.py design cutting --width 1280
python3 tests/browser/run.py mixed_grid block_library --width 390
```

The module suites are `geometry`, `design`, `cutting`, `editor`, and `storage`. Each test file appears once in `tests/index.html`. Put shared setup in the fixture scripts and use `test.each(name, rows, fn)` for repeated scenarios. Give each row its own `label` so all cases run and failures are identifiable. An unknown suite, empty case table, duplicate test name, or script load error fails the run.

The Python UI runner serves the app from a subdirectory on loopback HTTP, as on GitHub Pages. It accepts `design`, `editor`, `cutting`, `interface`, `storage` and individual sections. Overlapping selections run once. Use `all` for automatic phone exclusions. The storage tests need Git history for `3d425a1` (database version 1) and `70b398f` (version 2). Both upgrades must preserve saved work while preventing a stale tab from overwriting it.

The legacy Python page driver in `tests/run.sh` is also available. For historical project comparisons see [the fixture guide](gate/README.md). The optional local release helper test still requires the maintainer’s release script.
