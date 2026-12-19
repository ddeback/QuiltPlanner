"""The browser suite: checks the app in headless Chromium, one section per module in sections/.

usage: tests/.venv/bin/python tests/browser/run.py [SECTION ...|all] [--width PX] [--app DIR]

Copies the shipped files (index.html, manifest.webmanifest, sw.js, css, js, icons) from --app (default: the checkout
holding this file) into a fresh temp folder, then runs each section with its own browser context. Prints one PASS/FAIL
line per check, a CONSOLE line per console error, warning or page error, and a WAIT line per timed-out wait; writes
out/<section>-<time>.json beside this file. Exits 0 only when every check passes, no section raised, no wait timed out,
no page logged an error or warning the section did not expect, and every console line it expected came.
"""
import argparse
import datetime
import importlib
import json
import os
import pathlib
import pkgutil
import shutil
import sys
import tempfile

from playwright.sync_api import Error as PlaywrightError, sync_playwright

from common import PHONE_MAX_WIDTH, Run, viewport_for

HERE = pathlib.Path(__file__).resolve().parent
REPO = HERE.parents[1]
OUT = HERE / "out"
SHIPPED = ["index.html", "manifest.webmanifest", "sw.js", "css", "js", "icons"]


def find_sections():
    """Every module in sections/, by its NAME, in name order."""
    modules = [importlib.import_module(f"sections.{m.name}") for m in pkgutil.iter_modules([str(HERE / "sections")])]
    return dict(sorted((m.NAME, m) for m in modules))


def copy_app(source, into):
    for name in SHIPPED:
        src = source / name
        (shutil.copytree if src.is_dir() else shutil.copy2)(src, into / name)
    return into


def run_section(browser, section, app_dir, viewport):
    record = {"section": section.NAME, "app": app_dir.as_uri(), "viewport": viewport, "console": [], "checks": {},
              "timed_out_waits": []}
    run = Run(browser, app_dir, viewport, record)
    try:
        section.run(run)
    except Exception as exc:  # the record must carry what failed; the other sections still run
        record["failed"] = f"{type(exc).__name__}: {exc}"
        if run.page and not run.page.is_closed():
            run.page.screenshot(path=str(OUT / f"{section.NAME}-failure.png"))
        print(f"FAIL {section.NAME}: {record['failed']}")
    finally:
        run.close()
    return record


def is_failed(record):
    # A timed-out wait fails the section even when its checks pass: the state they compared against was not ready.
    return ("failed" in record or record["console"] or record["timed_out_waits"] or record.get("unmet_console")
            or not all(c["pass"] for c in record["checks"].values()))


def launch_chromium(p):
    """Launches local Playwright Chromium first, honoring CHROME_PATH and falling back to installed Chrome."""
    launch_args = ["--allow-file-access-from-files"]
    if os.environ.get("CHROME_PATH"):
        return p.chromium.launch(executable_path=os.environ["CHROME_PATH"], args=launch_args)
    try:
        return p.chromium.launch(args=launch_args)
    except PlaywrightError:
        return p.chromium.launch(channel="chrome", args=launch_args)


def main():
    sections = find_sections()
    parser = argparse.ArgumentParser(description="Runs the browser suite against a copy of the app.")
    parser.add_argument("sections", nargs="*", metavar="SECTION",
                        help=f"one or more of: {', '.join(sections)}; or all (the default)")
    parser.add_argument("--width", type=int, default=1280, help="viewport width in px (default 1280; 390 for a phone)")
    parser.add_argument("--app", type=pathlib.Path, default=REPO, help="folder to copy the shipped files from")
    args = parser.parse_args()
    unknown = [s for s in args.sections if s not in sections and s != "all"]
    if unknown:
        parser.error(f"unknown section {', '.join(unknown)}; choose from {', '.join(sections)} or all")
    explicit = bool(args.sections) and "all" not in args.sections
    names = list(dict.fromkeys(args.sections)) if explicit else list(sections)
    skipped_phone = []
    if not explicit and args.width <= PHONE_MAX_WIDTH:
        skipped_phone = [n for n in names if not getattr(sections[n], "PHONE", True)]
        names = [n for n in names if getattr(sections[n], "PHONE", True)]
    viewport = viewport_for(args.width)

    OUT.mkdir(exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as p:
        app_dir = copy_app(args.app.resolve(), pathlib.Path(tmp))
        browser = launch_chromium(p)
        try:
            records = [run_section(browser, sections[n], app_dir, viewport) for n in names]
        finally:
            browser.close()

    for record in records:
        path = OUT / f"{record['section']}-{stamp}.json"
        path.write_text(json.dumps({"run": stamp, "from": str(args.app.resolve()), **record}, indent=1, ensure_ascii=False),
                        encoding="utf-8")
    checks = [c for r in records for c in r["checks"].values()]
    failed = [r["section"] for r in records if is_failed(r)]
    skipped_note = f"; skipped {len(skipped_phone)} single-width sections" if skipped_phone else ""
    print(f"checks: {sum(c['pass'] for c in checks)} passed, {sum(not c['pass'] for c in checks)} failed; "
          f"console: {sum(len(r['console']) for r in records)} messages; "
          f"timed-out waits: {sum(len(r['timed_out_waits']) for r in records)}; width {args.width}{skipped_note}; "
          f"wrote {OUT}/<section>-{stamp}.json")
    print("RESULT: " + (f"FAIL {', '.join(failed)}" if failed else "PASS"))
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
