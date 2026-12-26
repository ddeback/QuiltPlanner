# QuiltPlanner checks

Run from the repository root. `bash tests/check.sh` runs the static and production checks with Node 22, Python 3, PyYAML and Bash. Add one or more group names to run only those groups. A repeated group runs once.

| Group | What it checks |
| --- | --- |
| `static` | JavaScript syntax, dependency order, the test inventory, saved examples, project conversion, offline cache and release stamp |
| `production` | Every sample and example quilt, plus seven edited layouts and a linked Sawtooth Star, at 100%, 125% and 150% with ⅛″, ¼″, ⅜″ and ½″ seams using all three triangle modes |
| `modules` | Functional tests in Chromium over local HTTP. Install `playwright-core` and set `CHROME_PATH` if necessary. |
| `ui` | Full application workflows at desktop and phone widths. Install Python Playwright and its Chromium browser. Set `PYTHON` to the interpreter in your environment. |
| `all` | All four groups |

## Add an application module

Register each new file in [the ordered module list](../scripts/module-manifest.mjs) after its dependencies. The group determines which tests load it. Run `node scripts/sync-modules.mjs` and commit the updated script lists in `index.html`, `tests/index.html` and `sw.js`. Node checks import the list directly. GitHub Pages continues to serve ordinary script tags.

Run `node scripts/sync-modules.mjs --check` to detect missing files or stale generated lists without writing anything. The static suite also checks dependency order, offline coverage, test registration and release stamping independently.

## Check the sample picker and legacy files

Edit the ordered cards in `samples/index.json` and the matching `.quilt` files in `samples/`. Run `node scripts/sync-samples.mjs` to regenerate `js/sample-quilt-files.js`. The command reads source quilts without changing them. Run `node scripts/sync-samples.mjs --check` for the same read-only comparison Pages uses. Run `node tests/sync-samples.test.mjs` to exercise failures on temporary copies, including missing, reordered and changed samples.

The standalone Format 1 converter has no application dependency. When a shared cutting setting, binding choice, stock unit or progress rule changes, run `node tests/upgrade-v1-quilt.test.mjs`. The suite compares the converter with the current Format 2 reader and runs a copy of the converter outside the checkout.

## Reproduce a cutting list

```sh
node tests/sample-production.test.mjs --csv /tmp/quilt-guides.csv
node tests/sample-production.test.mjs --focus --csv /tmp/sampler-and-star.csv
```

The focused check covers the 48″, 60″ and 72″ sampler and the 36″, 45″ and 54″ Sawtooth Star. It repeats the Star with nine linked blocks so the assembly rows can be checked alongside the original loose pieces. Each of the 108 cases compares the preview with the applied and reopened project. The check counts the expected flying geese in sew-first modes and reconstructs the unfinished Star width from the cut or trim measurements.

The test starts with placed patch outlines. It checks that every edge meets its neighbors or the perimeter exactly once, including T joints and borders. It checks cut dimensions, strip ends and joins, starting squares and yield, separate purchase rounding for each fabric, backing options, binding, and batting. For linked blocks it compares the assembly plan with the positions of blocks, sashing, cornerstones and borders. Loose sample quilts use the patch checks and have no linked assembly rows. A correct result is a mathematical check. Make a test block before cutting a whole quilt.

## Narrow a failure

```sh
node scripts/run-browser-tests.mjs 'tests/index.html?suite=geometry,cutting&timing=skip'
python3 tests/browser/run.py design cutting --width 1280
python3 tests/browser/run.py mixed_grid block_library --width 390
```

The module suites are `geometry`, `design`, `cutting`, `editor`, and `storage`. Each test file appears once in `tests/index.html`. Put shared setup in the fixture scripts and use `test.each(name, rows, fn)` for repeated scenarios. Give each row its own `label` so all cases run and failures are identifiable. An unknown suite, empty case table, duplicate test name, or script load error fails the run.

The Python UI runner serves the app from a subdirectory on loopback HTTP, as on GitHub Pages. It accepts `design`, `editor`, `cutting`, `interface`, `storage` and individual sections. Overlapping selections run once. Use `all` for automatic phone exclusions. This runner needs Git history for the older project format.

The existing unfiltered `node scripts/run-browser-tests.mjs tests/index.html` includes timing benchmarks. The legacy Python page driver in `tests/run.sh` is also available. For historical project comparisons see [the fixture guide](gate/README.md). The optional local release helper test still requires the maintainer’s release script.
