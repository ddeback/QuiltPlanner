# Plan: CI checks (improvement 17) and browser tests (improvement 16)

> Lane C (CI wiring) was dropped: only a deploy-time check was asked for, so the workflows stay as they were and the checks run locally.

Branch `dev-tooling`. Everything here is dev tooling: the shipped app (`index.html`, `css/`, `js/`, `icons/`, `sw.js`, manifest) stays browser-only and gains no dependency. `tests/` and `docs/` are never deployed (`pages.yml` copies only the app files).

## Lanes

Lanes A and B touch different files and run in parallel. Lane C (CI wiring) has one owner and runs after both.

### Lane A: offline-cache check (17)
Files: `tests/check-offline-cache.sh`, `tests/check-offline-cache.test.sh`.
- `check-offline-cache.sh [root]` (default: repo root) exits 1 and names the file when:
  - a local asset referenced by `index.html` (script src, stylesheet, manifest, icon and apple-touch-icon href, ignoring `?v=…`, `data:` and remote URLs) is missing from `CORE` in `sw.js`;
  - a file under `js/`, `css/` or `icons/` is missing from `CORE`;
  - a `CORE` entry points to a file that doesn't exist (`./` is allowed).
- TDD: the test script builds fixture roots in a temp dir (a good one, plus one per failure case), runs it red before the checker exists, then green. Also green on the real repo.

### Lane B: browser test page (16)
Files: `tests/index.html`, `tests/harness.js`, `tests/*.test.js`, `tests/run.sh`.
- `harness.js`: a tiny `test(name, fn)` / `assert.equal / near / deepEqual / ok` runner that renders results and ends with a marker line `RESULT: PASS n` or `RESULT: FAIL n/m` in `#summary`, plus `document.title`.
- `tests/index.html` loads the app scripts it needs via `../js/…` as plain `<script>` tags (no modules: they break file://), then the test files and the harness.
- Coverage to start: `Q.M` matrix maths, `Q.geo` (bounds, normalize, polygonArea, pointInPolygon, buildShape for each type, pieceMatrix/pieceWorldPoints), `Q.patternImport.detectGrid` on synthetic canvas images (known cols/rows, plain border trimmed), `colourName`, `Q.colourPicker` hex/HSL round-trips and `normaliseHex`, `Q.exporter.safeFilename`.
- `run.sh`: headless Chrome (`google-chrome`, `chromium` or `chromium-browser`) loads `tests/index.html` from file://, prints every test line and fails on `RESULT: FAIL` or a missing marker.
- TDD: first prove `run.sh` fails on a deliberately failing test. Characterisation tests of existing code pass at once, so flip each new assertion once to see it fail, then restore it.

### Lane C: CI wiring and docs (17, single owner)
- `.github/workflows/checks.yml` (`push`, `pull_request`, `workflow_call`): checkout; `pip install ast-grep-cli==0.51.2`; `ast-grep test --skip-snapshot-tests`; `ast-grep scan`; `tests/check-offline-cache.sh`; `tests/run.sh`.
- `pages.yml`: a `check` job calls `checks.yml`; `deploy` needs it, so a failing check blocks the deploy.
- README: a Development section (how to run the checks). CLAUDE.md: tests and checks must pass before work is done.

## Done when
`ast-grep test`, `ast-grep scan`, `tests/check-offline-cache.test.sh`, `tests/check-offline-cache.sh` and `tests/run.sh` all pass locally, with a red run seen for each new check, and the workflow YAML parses.
