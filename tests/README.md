# QuiltPlanner checks

Run from the repository root. `bash tests/check.sh` runs the static and production checks with Node 22, Python 3, PyYAML and Bash. Add one or more group names to run only those groups. A repeated group runs once.

| Group | What it checks |
| --- | --- |
| `static` | JavaScript syntax, native module linking and dependency checks, the test inventory, saved examples, project conversion, offline cache and release stamp |
| `production` | Every sample and example quilt, seven sampler edits, linked Sawtooth Star and linked Pinwheel at 100%, 125% and 150% with ⅛″, ¼″, ⅜″ and ½″ seams using all three triangle modes |
| `modules` | Functional tests in Chromium over local HTTP. Install `playwright-core` and set `CHROME_PATH` if necessary. |
| `ui` | Full application workflows at desktop and phone widths. Install Python Playwright and its Chromium browser. Set `PYTHON` to the interpreter in your environment. |
| `all` | All four groups |

## Add an application module

Use a named export and a relative import such as `import { layout } from './layout.js'`.
Register the module by purpose in [the manifest](../scripts/module-manifest.mjs). Run
`node scripts/sync-modules.mjs` and commit the generated changes to `index.html`, `sw.js`
and `tests/module-fixtures.js`. The classic browser test files get a test-only namespace.
The UI runner adds the equivalent exports only to its temporary interactive copy. The offline
suite stages a second copy with the [Pages helper](../scripts/stamp-release.mjs) and checks
real module URLs without injecting the test namespace. It tests a rejected update containing
a stale script, recovery and offline startup. Running that suite requires Node on the path.

Run `npm ci` then `npm run check:types` for the typed JavaScript measurements.
Run `node scripts/check-module-dag.mjs` to catch missing imports, cycles and accidental
dependencies on browser state or rendering in the production calculation.

Run `node scripts/sync-modules.mjs --check` to detect missing files or stale generated lists without writing anything. The static suite also checks module linking, offline coverage, test registration and release stamping independently.

## Check the sample picker and legacy files

Edit the ordered cards and block repeats in `samples/index.json` and the matching `.quilt` files in `samples/`. Set `block` to `null` for a design without a rectangular repeat. The rows in `samples/sampler.json` define the sampler layout. Its fabric roles specify the source quilt and fabrics for sashing, cornerstones and the border.

Run `node scripts/sync-samples.mjs` to regenerate `js/sample-quilt-files.js`. It builds every library block and reopens both framed sampler downloads (44″ and 48″) before writing the bundle. The source quilts stay unchanged. Run `node scripts/sync-samples.mjs --check` for the same read-only comparison Pages uses. Run `node tests/sync-samples.test.mjs` to exercise failures on temporary copies, including missing, reordered and changed samples.

The standalone Format 1 converter has no application dependency. When a shared cutting setting, binding choice, stock unit or progress rule changes, run `node tests/upgrade-v1-quilt.test.mjs`. The suite compares the converter with the current Format 2 reader and runs a copy of the converter outside the checkout.

## Reproduce a cutting list

```sh
node tests/sample-production.test.mjs --csv /tmp/quilt-guides.csv
node tests/sample-production.test.mjs --focus --csv /tmp/reference-quilts.csv
```

The full run checks 936 cases across 26 designs. Use `--focus` for the 180 cases that compare the preview with the applied and reopened project. These cover the 48″, 60″ and 72″ sampler, the 36″, 45″ and 54″ Sawtooth Star and the 40″, 50″ and 60″ Pinwheel.

The Star and Pinwheel each run as loose patches and as linked library blocks. The cuts and purchases must agree, with three assembly rows for the linked Star and four for the linked Pinwheel. The check reconstructs unfinished block and row widths from the exact cut or trim measurements. It also checks four flying geese per Star in sew-first modes and 32 starting squares per fabric for the Pinwheel’s 64 half-square triangle units.

The test starts with placed patch outlines. It checks that every edge meets its neighbors or the perimeter exactly once, including T joints and borders. It checks cut dimensions, strip ends and joins, starting squares and yield, separate purchase rounding for each fabric, backing options, binding, and batting. For linked blocks it compares the assembly plan with the positions of blocks, sashing, cornerstones and borders. Loose sample quilts use the patch checks and have no linked assembly rows. A correct result is a mathematical check. Make a test block before cutting a whole quilt.

## Narrow a failure

```sh
node scripts/run-browser-tests.mjs 'tests/index.html?suite=geometry,cutting&timing=skip'
python3 tests/browser/run.py design cutting --width 1280
python3 tests/browser/run.py mixed_grid block_library --width 390
```

The module suites are `geometry`, `design`, `cutting`, `editor`, and `storage`. Each test file appears once in `tests/index.html`. Put shared setup in the fixture scripts and use `test.each(name, rows, fn)` for repeated scenarios. Give each row its own `label` so all cases run and failures are identifiable. An unknown suite, empty case table, duplicate test name, or script load error fails the run.

The Python UI runner serves the app from a subdirectory on loopback HTTP, as on GitHub Pages. It accepts `design`, `editor`, `cutting`, `interface`, `storage` and individual sections. Overlapping selections run once. Use `all` for automatic phone exclusions. The storage tests need Git history for `3d425a1` (database version 1) and `70b398f` (version 2). Both upgrades must preserve saved work while preventing a stale tab from overwriting it.

The existing unfiltered `node scripts/run-browser-tests.mjs tests/index.html` includes timing benchmarks. The legacy Python page driver in `tests/run.sh` is also available. For historical project comparisons see [the fixture guide](gate/README.md). The optional local release helper test still requires the maintainer’s release script.
