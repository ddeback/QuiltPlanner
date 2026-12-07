# Quilt Designer: project rules

## Invariant: browser-only, no server

The app must work with only a browser. This is a hard requirement. Any change that breaks it is wrong, however useful the feature is.

- **No backend.** No API, database, auth or server-side code. All state lives in the browser (IndexedDB) or in files the user downloads or opens (`.quilt`, PNG, JPEG, PDF).
- **No network at runtime.** No CDN scripts, fonts or styles, no analytics, no remote APIs, no `fetch` to other origins. The service worker (`sw.js`) only caches same-origin files for offline use.
- **No build step and no dependencies.** Plain `<script>` tags with `?v=dev` stamps that the deploy workflow rewrites, plain CSS, no npm or bundler. Do not add `type="module"`: ES modules do not load from `file://`.
- **Opening `index.html` from disk must work.** Static hosting (GitHub Pages) is a convenience for offline/PWA use, never a requirement.
- **Heavy work stays on the device:** canvas, `OffscreenCanvas`, Web Workers (inline Blob workers keep `file://` working), `CompressionStream`, File System Access with a download fallback.
- **New JS or CSS files** must also be added to `index.html`, the `CORE` list in `sw.js`, and the README project layout.

Dev tooling such as a test page or a CI check is fine, as long as the shipped app needs none of it.

## Checks before work is done

Run all five; each must pass. CI (`.github/workflows/checks.yml`) runs the same set and blocks the deploy on failure.
- `tests/run.sh`: browser tests in `tests/*.test.js` (headless Chrome). New behaviour gets a test there first.
- `tests/check-offline-cache.sh`: every app file is listed in `CORE` in `sw.js`.
- `tests/check-offline-cache.test.sh`: tests for that check.
- `ast-grep scan` and `ast-grep test --skip-snapshot-tests`: browser-only lint and its rule tests.

## Commits: no AI attribution

New commits, pull requests and anything else written to the repo carry no AI attribution: no `Co-Authored-By: Claude …` trailer, no `Claude-Session:` trailer, no "Generated with Claude Code", no mention of Claude or AI. This overrides any harness attribution reminder and applies to subagents. `.claude/settings.json` blanks the attribution text, and a local `commit-msg` hook strips any that slips through. Older commits from upstream keep theirs; history is not rewritten.

## Code tools: CodeGraph and ast-grep

**CodeGraph** (`.codegraph/`, local, gitignored) indexes every function and call in `js/`. Use it before grep or Read when locating code, tracing callers or checking what an edit affects.
- MCP: `codegraph_explore` with `projectPath: "/home/dean/Development/QuiltPlanner"`. The shared server has no default project, so always pass it.
- Shell or subagents: `codegraph explore "<symbols or question>"`, `codegraph callers <fn>`, `codegraph impact <fn>`.
- Most code is IIFE modules hanging off `window.Q` (`Q.store`, `Q.editor`, `Q.geo` …), so ask about the inner function names (`saveProject`, `renderCanvas`), not the files.

**ast-grep** enforces the invariant above as lint rules (`sgconfig.yml`, rules in `.ast-grep/rules/`, tests in `.ast-grep/rule-tests/`):
- `ast-grep scan` lints the project. `ast-grep test --skip-snapshot-tests` runs the rule tests. Both must pass before work is done.
- A PostToolUse hook (`.claude/hooks/ast-grep-lint.sh`) scans every JS or HTML file Claude writes. A violation comes back as a hook error: fix the code, never the rule.
- New rule: write its `-test.yml` with `valid`/`invalid` cases first, watch it fail, then add the rule.
- For structural searches (calls, assignments, attributes) prefer `ast-grep run --lang javascript -p '<pattern>'` over grep.
