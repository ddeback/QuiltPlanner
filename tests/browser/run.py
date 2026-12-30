"""The browser suite: checks the app in headless Chromium, one section per module in sections/.

usage: tests/.venv/bin/python tests/browser/run.py [SECTION_OR_SUITE ...|all] [--width PX] [--app DIR]

Copies the shipped files (index.html, manifest.webmanifest, sw.js, css, js, icons) from --app (default: the checkout
holding this file) into a fresh temp folder. Serves it on loopback HTTP, with a fresh browser context per section. Prints one PASS/FAIL
line per check, a CONSOLE line per console error, warning or page error, and a WAIT line per timed-out wait; writes
out/<section>-<time>.json beside this file. Exits 0 only when every check passes, no section raised, no wait timed out,
no page logged an error or warning the section did not expect, and every console line it expected came.
"""
import argparse
import concurrent.futures
import contextlib
import datetime
import importlib
import io
import json
import os
import pathlib
import pkgutil
import shutil
import subprocess
import sys
import tempfile
import time

from playwright.sync_api import Error as PlaywrightError, sync_playwright

import pages_server
from common import PHONE_MAX_WIDTH, Run, viewport_for

HERE = pathlib.Path(__file__).resolve().parent
REPO = HERE.parents[1]
OUT = HERE / "out"
SHIPPED = ["index.html", "manifest.webmanifest", "sw.js", "css", "js", "icons"]

# Suites are shortcuts for explicit sections. Discovery still includes new
# sections in "all" even before a suite has been chosen for them.
SUITES = {
    "design": ("block_library", "blocks", "change_layout", "grids", "mixed_grid", "plan", "sample"),
    "editor": ("builder", "canvas", "editing", "fabric", "panel", "pattern_import", "photo_choices", "shapes"),
    "cutting": ("guide_buy", "guide_output", "guide_packet", "guide_sew", "printed_instructions"),
    "interface": ("access", "controls", "notice", "value_view"),
    "storage": ("autosave", "file_pickers", "files_and_storage", "export_sessions", "offline"),
}


def find_sections():
    """Every module in sections/, by its NAME, in name order."""
    modules = [importlib.import_module(f"sections.{m.name}") for m in pkgutil.iter_modules([str(HERE / "sections")])]
    return dict(sorted((m.NAME, m) for m in modules))


def select_sections(sections, requested, width):
    """Expand named suites once in request order. Only 'all' skips desktop-only sections on phones."""
    unknown = [s for s in requested if s not in sections and s not in SUITES and s != "all"]
    if unknown:
        raise ValueError(f"unknown section {', '.join(unknown)}. Choose from {', '.join(sections)}, {', '.join(SUITES)} or all")
    if requested and "all" not in requested:
        names = [name for item in requested for name in SUITES.get(item, (item,))]
        return list(dict.fromkeys(names)), []
    skipped = [n for n, module in sections.items() if width <= PHONE_MAX_WIDTH and not getattr(module, "PHONE", True)]
    return [name for name in sections if name not in skipped], skipped


def copy_app(source, into):
    for name in SHIPPED:
        src = source / name
        (shutil.copytree if src.is_dir() else shutil.copy2)(src, into / name)
    return into


def expose_test_modules(app):
    """Expose the app objects only in the interactive test copy."""
    imports, fields = [], []
    for i, module in enumerate(sorted(app.parent.glob("*.js"))):
        if module == app:
            continue
        imports.append(f'import * as testModule{i} from "./{module.name}";')
        fields.append(f"...testModule{i}")
    with app.open("a", encoding="utf-8") as script:
        script.write("\n" + "\n".join(imports) + "\nwindow.Q ??= { " + ", ".join(fields) + " };\n")


def prepare_interactive(app_dir):
    """Install the test namespace in a staged module app. Classic releases already provide window.Q."""
    if '<script type="module"' in (app_dir / "index.html").read_text(encoding="utf-8"):
        expose_test_modules(app_dir / "js" / "app.js")


def run_section(browser, section, app_dir, viewport, app_url):
    record = {"section": section.NAME, "app": app_url, "viewport": viewport, "console": [], "checks": {},
              "timed_out_waits": []}
    run = Run(browser, app_dir, viewport, record, app_url)
    started = time.monotonic()
    try:
        section.run(run)
    except Exception as exc:  # the record must carry what failed; the other sections still run
        record["failed"] = f"{type(exc).__name__}: {exc}"
        if run.page and not run.page.is_closed():
            run.page.screenshot(path=str(OUT / f"{section.NAME}-failure.png"))
        print(f"FAIL {section.NAME}: {record['failed']}")
    finally:
        record["elapsed_ms"] = round((time.monotonic() - started) * 1000, 1)
        record["browser"] = browser.version
        run.close()
    return record


def is_failed(record):
    # A timed-out wait fails the section even when its checks pass: the state they compared against was not ready.
    return ("failed" in record or record["console"] or record["timed_out_waits"] or record.get("unmet_console")
            or not all(c["pass"] for c in record["checks"].values()))


def launch_chromium(p):
    """Launches local Playwright Chromium first, honoring CHROME_PATH and falling back to installed Chrome."""
    if os.environ.get("CHROME_PATH"):
        return p.chromium.launch(executable_path=os.environ["CHROME_PATH"])
    try:
        return p.chromium.launch()
    except PlaywrightError:
        return p.chromium.launch(channel="chrome")


def clean_out_dir():
    """Remove stale outputs from previous runs so tests/browser/out/ stays small."""
    OUT.mkdir(exist_ok=True)
    for pattern in ("*.json", "*-failure.png", "*.png", "pages-server-*.jsonl"):
        for old in OUT.glob(pattern):
            old.unlink(missing_ok=True)


def run_section_worker(section_name, app_dir_str, viewport, app_url):
    """Run one section in a worker process, returning its record and captured stdout."""
    sections = find_sections()
    section = sections[section_name]
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf), sync_playwright() as p:
        browser = launch_chromium(p)
        try:
            record = run_section(browser, section, pathlib.Path(app_dir_str), viewport, app_url)
        finally:
            browser.close()
    return record, buf.getvalue()


def record_timings(app, records, width, jobs):
    measurements = []
    for record in records:
        section = record["section"]
        measurements.append({"suite": section, "name": "section", "ms": record["elapsed_ms"]})
        for name, check in record["checks"].items():
            for field, label in (("seconds", "boot"), ("page_seconds", "navigation commit")):
                if field in check:
                    measurements.append({"suite": section, "name": name, "label": label,
                                         "ms": round(check[field] * 1000, 1)})
    result = {"runner": "ui", "browser": records[0]["browser"], "width": width, "jobs": jobs,
              "measurements": measurements}
    try:
        subprocess.run(["node", str(HERE.parent / "timings.mjs"), str(app.resolve())],
                       input=json.dumps(result), text=True, check=True)
    except (OSError, subprocess.CalledProcessError) as exc:
        print(f"Timing history unavailable: {exc}", file=sys.stderr)


def main():
    sections = find_sections()
    suite_help = "\n".join(f"  {name:<11} {' '.join(members)}" for name, members in SUITES.items())
    parser = argparse.ArgumentParser(description="Runs the browser suite against a copy of the app.",
                                     formatter_class=argparse.RawDescriptionHelpFormatter,
                                     epilog="Suites and their sections\n" + suite_help)
    parser.add_argument("sections", nargs="*", metavar="SECTION_OR_SUITE",
                        help="combine suites and sections in any order. The default 'all' skips desktop-only sections on phones.")
    parser.add_argument("--width", type=int, default=1280, help="viewport width in px (default 1280; 390 for a phone)")
    parser.add_argument("--app", type=pathlib.Path, default=REPO, help="folder to copy the shipped files from")
    parser.add_argument("--jobs", type=int, default=1,
                        help="parallel worker processes (default: 1 for reliable timing; pass e.g. 2-4 to parallelize)")
    args = parser.parse_args()
    try:
        names, skipped_phone = select_sections(sections, args.sections, args.width)
    except ValueError as exc:
        parser.error(str(exc))
    viewport = viewport_for(args.width)
    jobs = max(1, args.jobs)

    clean_out_dir()
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    # Serve a subdirectory like GitHub Pages. The storage upgrade test can
    # open the old release on this origin without sharing a browser profile.
    with tempfile.TemporaryDirectory() as tmp, pages_server.serve({"current": tmp}) as server:
        # Keep an untouched site for upgrade and offline checks. Only the
        # interactive test copy needs the shared test namespace.
        app_dir = pathlib.Path(tmp) / "shipped"
        app_dir.mkdir()
        copy_app(args.app.resolve(), app_dir)
        interactive = shutil.copytree(app_dir, pathlib.Path(tmp) / "app")
        prepare_interactive(interactive)
        app_url = server.url + "app/index.html"
        if jobs <= 1 or len(names) <= 1:
            with sync_playwright() as p:
                browser = launch_chromium(p)
                try:
                    records = [run_section(browser, sections[n], app_dir, viewport, app_url) for n in names]
                finally:
                    browser.close()
        else:
            records_by_name = {}
            with concurrent.futures.ProcessPoolExecutor(max_workers=jobs) as pool:
                futures = {pool.submit(run_section_worker, n, str(app_dir), viewport, app_url): n for n in names}
                for fut in concurrent.futures.as_completed(futures):
                    n = futures[fut]
                    record, output = fut.result()
                    if output:
                        print(output, end="" if output.endswith("\n") else "\n", flush=True)
                    records_by_name[n] = record
            records = [records_by_name[n] for n in names]

    for record in records:
        path = OUT / f"{record['section']}-{stamp}.json"
        path.write_text(json.dumps({"run": stamp, "from": str(args.app.resolve()), **record}, indent=1, ensure_ascii=False),
                        encoding="utf-8")
    if records:
        record_timings(args.app, records, args.width, jobs)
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
