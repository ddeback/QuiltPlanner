"""Run the browser test page in headless Chromium, in real time, and report the result.

Usage: run-page.py <file-url of tests/index.html>

Prints one PASS/FAIL line per test, then one "CONSOLE <type>: <text>" line per console error (with
its url:line) or uncaught page error, then the page's "RESULT: ..." line. Exits 0 only on "RESULT: PASS" with no
CONSOLE lines. Dev tooling only: nothing here ships with the app.

The page cannot read files, so this runner hands it quilt.v2.schema.json, parsed, as window.QUILT_SCHEMA before any of
the page's scripts run (tests/schema.test.js reads it). The file is read from the folder above tests/; when it is
missing nothing is set. The page opened by hand, without this runner, shows that one test failing by design.

It hands the page the gate's fixtures the same way, as window.GATE_FIXTURES: every quilt v0.7.0 saved in
tests/gate/fixtures, and the three 44″ sample quilts v0.7.1 shipped in tests/gate/fixtures/v1-samples (not its other folders),
parsed, by name as { saved }, and for each of GATE_REPEATS also the start quilt
and Repeat's answers, as { start, answers, saved }. tests/blocks.test.js checks that format 2's Repeat lays the same
pieces. The sashed fixture's file was saved after Repeat and then Add sashing; tests/borders.test.js checks format 2's
Add sashing against it. tests/v1-upgrade.test.js opens every saved quilt through the upgrade.
"""
import json
import sys
from pathlib import Path

from playwright.sync_api import TimeoutError as PlaywrightTimeoutError
from playwright.sync_api import sync_playwright

RESULT_TIMEOUT_MS = 60_000
SCHEMA_FILE = Path(__file__).resolve().parent.parent / "quilt.v2.schema.json"
GATE_FIXTURES = Path(__file__).resolve().parent / "gate" / "fixtures"
V1_SAMPLES = GATE_FIXTURES / "v1-samples"
GATE_REPEATS = ("straight", "turned", "alternate", "onpoint", "sashed")
RESULT_SHOWN = "/^RESULT: (PASS|FAIL)/.test(document.getElementById('summary').textContent)"


def where(location):
    """A console message's source as url:line, the line counted from 1 as editors do (Playwright counts from 0)."""
    return f"{location['url']}:{location['lineNumber'] + 1}"


def schema_init_script():
    """JavaScript that sets window.QUILT_SCHEMA from the schema file, or None when the file is missing."""
    if not SCHEMA_FILE.is_file():
        return None
    return f"window.QUILT_SCHEMA = {json.dumps(json.loads(SCHEMA_FILE.read_text(encoding='utf-8')))};"


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def gate_init_script():
    """JavaScript that sets window.GATE_FIXTURES from the gate's fixtures, or None when a Repeat fixture's file is missing."""
    files = {path.stem: {"saved": read_json(path)} for path in sorted([*GATE_FIXTURES.glob("*.quilt"), *V1_SAMPLES.glob("*.quilt")])}
    for name in GATE_REPEATS:
        paths = {"start": GATE_FIXTURES / "start" / f"{name}.quilt", "answers": GATE_FIXTURES / "start" / f"{name}.answers.json",
                 "saved": GATE_FIXTURES / f"{name}.quilt"}
        if not all(path.is_file() for path in paths.values()):
            return None
        files[name] = {key: read_json(path) for key, path in paths.items()}
    return f"window.GATE_FIXTURES = {json.dumps(files)};"


def run(page_url):
    problems = []
    with sync_playwright() as p:
        # An empty user data dir gives a fresh temporary profile for every run.
        context = p.chromium.launch_persistent_context("", args=["--allow-file-access-from-files"])
        try:
            page = context.new_page()

            def on_console(message):
                if message.type == "error":
                    problems.append(("error", f"{message.text} ({where(message.location)})"))

            page.on("console", on_console)
            page.on("pageerror", lambda e: problems.append(("pageerror", str(e))))
            for script in (schema_init_script(), gate_init_script()):
                if script:
                    page.add_init_script(script=script)
            page.goto(page_url)
            try:
                page.wait_for_function(RESULT_SHOWN, timeout=RESULT_TIMEOUT_MS)
            except PlaywrightTimeoutError:
                print(f"run-page.py: no result marker in the page after {RESULT_TIMEOUT_MS} ms", file=sys.stderr)
                summary = ""
            else:
                summary = page.locator("#summary").text_content()
            lines = page.locator("#results li").all_text_contents()
        finally:
            context.close()
    for line in lines:
        print(line)
    for kind, text in problems:
        print(f"CONSOLE {kind}: {text}")
    if summary:
        print(summary)
    return 0 if summary.startswith("RESULT: PASS") and not problems else 1


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("usage: run-page.py <file-url>")
    sys.exit(run(sys.argv[1]))
