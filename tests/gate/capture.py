"""The format gate: captures what the app shows of a set of quilts, so a later tree can be compared with the base.

usage:
  capture.py --app DIR --out DIR [--fixtures DIR]     capture the gate quilts into --out
  capture.py --app DIR --fixtures DIR --make-fixtures [--force]
                                                       lay the gate's own quilts with the app in --app (v0.7.1)
  capture.py --app DIR --out FILE --timing [--label L] [--force]
                                                       time opens and moves of the timing quilts into FILE

Copies the shipped files of --app into a temp folder, with this checkout's tests/cutting-fixtures.js beside them,
and opens the copy's own index.html from file:// in a fresh Chromium profile whose store uses the database 'gate'.
Any console message or page error fails the run. See README.md beside this file. Dev tooling only.
"""
import argparse
import json
import pathlib
import shutil
import subprocess
import sys
import tempfile

from playwright.sync_api import sync_playwright

HERE = pathlib.Path(__file__).resolve().parent
TESTS = HERE.parent
sys.path.insert(0, str(TESTS / "browser"))
from common import BOOTED  # noqa: E402  (the browser suite's boot condition)
import run as browser_run  # noqa: E402  (the browser suite's copy of the shipped files)

CUTTING_FIXTURES = TESTS / "cutting-fixtures.js"
TIMING_DIR = HERE / "timing"
STORE_OPTIONS = "window.QUILT_STORE_OPTIONS = { dbName: 'gate' };"
V1_SAMPLES = ["churn-dash", "sawtooth-star", "ohio-star"]
START_DIR, V1_DIR = "start", "v1-samples"
POINT_FILES = {"build": "build.json", "guide": "guide.html", "templates": "templates.html", "yardage": "yardage.json"}
BOOT_TIMEOUT_MS = 30_000
CALL_TIMEOUT_MS = 600_000
# A little over the store's save delay (js/store.js, 400 ms), so a late save's console message is caught.
SETTLE_MS = 1_000


class ConsoleMessage(RuntimeError):
    """The page wrote to its console or threw: the gate's view of it cannot be trusted."""


class AppPage:
    """The app's own page, opened from a temp copy of --app, with the gate's scripts added."""

    def __init__(self, playwright, app_dir, scripts):
        self.problems = []
        # An empty user data dir gives a fresh temporary profile, as tests/run-page.py opens its page.
        self.context = playwright.chromium.launch_persistent_context("", args=["--allow-file-access-from-files"])
        self.context.set_default_timeout(CALL_TIMEOUT_MS)
        self.page = self.context.new_page()
        self.page.on("console", lambda m: self.problems.append(f"console {m.type}: {m.text}"))
        self.page.on("pageerror", lambda e: self.problems.append(f"pageerror: {e}"))
        self.page.add_init_script(script=STORE_OPTIONS)
        self.page.goto((app_dir / "index.html").as_uri())
        self.page.wait_for_function(BOOTED, timeout=BOOT_TIMEOUT_MS)
        for script in scripts:
            self.page.add_script_tag(path=script)
        self.check()

    def call(self, script, arg=None):
        result = self.page.evaluate(script, arg)
        self.check()
        return result

    def check(self):
        if self.problems:
            raise ConsoleMessage("; ".join(self.problems))

    def info(self):
        return self.page.evaluate("({ userAgent: navigator.userAgent, hardwareConcurrency: navigator.hardwareConcurrency })")

    def settle(self):
        """Waits out the store's delayed save, then fails on any console message that came after the last call."""
        self.page.wait_for_timeout(SETTLE_MS)
        self.check()

    def close(self):
        self.context.close()


def staged_app(app, into):
    """The shipped files of `app` and its samples, with tests/cutting-fixtures.js beside them, in `into`."""
    browser_run.copy_app(app, into)
    shutil.copytree(app / "samples", into / "samples")
    (into / "tests").mkdir()
    shutil.copy2(CUTTING_FIXTURES, into / "tests" / CUTTING_FIXTURES.name)
    return into


def gate_quilts(app, fixtures):
    """(name, path) of every gate quilt: the app's samples, then each fixture, its v1-samples included."""
    quilts = [(f"samples/{p.stem}", p) for p in sorted((app / "samples").glob("*.quilt"))]
    if fixtures:
        quilts += [(f"fixtures/{p.relative_to(fixtures).with_suffix('').as_posix()}", p)
                   for p in sorted(fixtures.rglob("*.quilt")) if START_DIR not in p.relative_to(fixtures).parts]
    return quilts


def write_text(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def capture(page, quilts, out):
    folders = 0
    for name, path in quilts:
        view = page.call("(text) => gate.captureQuilt(text)", path.read_text(encoding="utf-8"))
        write_text(out / name / "pieces.json", view["pieces"] + "\n")
        write_text(out / name / "canvas.sha256", view["canvas"] + "\n")
        for point in view["points"]:
            for key, filename in POINT_FILES.items():
                write_text(out / name / point["name"] / filename, point[key])
            folders += 1
        print(f"captured {name}")
    print(f"{folders} folders, {len(quilts)} hashes, {len(quilts)} pieces.json in {out}")


def make_fixtures(page, app, fixtures):
    for name in page.call("gateFixtures.gateNames"):
        made = page.call("(name) => gateFixtures.gate(name)", name)
        write_text(fixtures / f"{name}.quilt", made["quilt"])
        write_text(fixtures / START_DIR / f"{name}.quilt", made["start"])
        write_text(fixtures / START_DIR / f"{name}.answers.json", json.dumps(made["answers"], indent=1) + "\n")
        print(f"made {name}")
    for name in page.call("gateFixtures.fxNames"):
        write_text(fixtures / f"{name}.quilt", page.call("(name) => gateFixtures.fxQuilt(name)", name))
        print(f"made {name}")
    (fixtures / V1_DIR).mkdir(parents=True, exist_ok=True)
    for slug in V1_SAMPLES:
        shutil.copy2(app / "samples" / f"{slug}.quilt", fixtures / V1_DIR / f"{slug}.quilt")
    for name in page.call("gateFixtures.timingNames"):
        write_text(TIMING_DIR / f"{name}.quilt", page.call("(name) => gateFixtures.timingQuilt(name)", name))
        print(f"made timing/{name}")


def tree_of(app, label):
    """What was timed: the commit of --app when it is a git checkout's root, and whether it had uncommitted changes;
    else the label given."""
    def git(*args):
        return subprocess.run(["git", "-C", str(app), *args], capture_output=True, text=True)
    top = git("rev-parse", "--show-toplevel")
    if top.returncode == 0 and pathlib.Path(top.stdout.strip()).resolve() == app:
        return {"commit": git("rev-parse", "HEAD").stdout.strip(), "dirty": bool(git("status", "--porcelain").stdout.strip()),
                "label": label}
    if not label:
        sys.exit(f"capture.py: {app} is not a git checkout's root; name the tree with --label")
    return {"commit": None, "dirty": None, "label": label}


def time_quilts(page, app, tree, out):
    results = {}
    for path in sorted(TIMING_DIR.glob("*.quilt")):
        results[path.stem] = page.call("(text) => gate.timeQuilt(text)", path.read_text(encoding="utf-8"))
        r = results[path.stem]
        print(f"{path.stem}: open {r['openMs']:.1f} ms, move {r['movedId']} median of medians {r['medianOfMediansMs']:.2f} ms,"
              f" spread {r['spreadMs']:.2f} ms")
    write_text(out, json.dumps({"app": str(app), **tree, **page.info(), "quilts": results}, indent=1) + "\n")
    print(f"wrote {out}")


def parse_args():
    parser = argparse.ArgumentParser(description="Captures the format gate's view of the app.")
    parser.add_argument("--app", type=pathlib.Path, required=True, help="the app's folder (a checkout or git archive)")
    parser.add_argument("--out", type=pathlib.Path, help="capture folder, or with --timing the timing JSON file")
    parser.add_argument("--fixtures", type=pathlib.Path, help="the gate's own quilts (tests/gate/fixtures)")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--make-fixtures", action="store_true", help="lay the gate's own quilts into --fixtures")
    mode.add_argument("--timing", action="store_true", help="time the quilts in tests/gate/timing into --out")
    parser.add_argument("--label", help="with --timing: names the tree when --app is not a git checkout's root")
    parser.add_argument("--force", action="store_true", help="replace existing fixtures, timing quilts or timing file")
    args = parser.parse_args()
    if args.make_fixtures and not args.fixtures:
        parser.error("--make-fixtures needs --fixtures")
    if not args.make_fixtures and not args.out:
        parser.error("--out is required")
    return args


def is_filled(path):
    return path.is_file() or (path.is_dir() and any(path.iterdir()))


def refuse_overwrite(args):
    """A capture never writes into a filled folder. Fixtures, timing quilts and a timing file are replaced only with
    --force, which removes the old fixtures and timing quilts first so none is left over."""
    if args.make_fixtures:
        targets = [args.fixtures, TIMING_DIR]
    elif args.timing:
        targets = [args.out]
    else:
        if is_filled(args.out):
            sys.exit(f"capture.py: {args.out} is not empty; capture into a new folder")
        return
    filled = [t for t in targets if is_filled(t)]
    if filled and not args.force:
        sys.exit(f"capture.py: {', '.join(map(str, filled))} already exist; pass --force to replace them")
    for target in filled:
        if target.is_dir():
            shutil.rmtree(target)


def main():
    args = parse_args()
    app = args.app.resolve()
    refuse_overwrite(args)
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as playwright:
        staged = staged_app(app, pathlib.Path(tmp))
        scripts = [staged / "tests" / CUTTING_FIXTURES.name, HERE / "v070_fixtures.js"] if args.make_fixtures else [HERE / "capture.js"]
        page = AppPage(playwright, staged, scripts)
        try:
            if args.make_fixtures:
                make_fixtures(page, app, args.fixtures.resolve())
            elif args.timing:
                time_quilts(page, app, tree_of(app, args.label), args.out.resolve())
            else:
                capture(page, gate_quilts(app, args.fixtures and args.fixtures.resolve()), args.out.resolve())
            page.settle()
        finally:
            page.close()


if __name__ == "__main__":
    main()
