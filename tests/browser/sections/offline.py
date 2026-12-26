"""Section offline: on a GitHub-Pages-like server the service worker caches one release whole, never gives a page of
one release a script of another, answers a missing file offline with no page in its place, serves a cached copy when
the network is slow, lays a sample quilt offline after one visit, and keeps an unstamped copy's offline files current.
It still answers online when its cache cannot be read, never makes a deleted cache again, and refuses to install another
release's page."""

import pathlib
import shutil
import tempfile
import time

import pages_server
from common import BOOTED

NAME = "offline"
PHONE = False

# Two deploys, stamped as .github/workflows/pages.yml stamps them from a commit's sha and date.
RELEASES = {"A": ("aaaa1111c0ffee00000000000000000000000000", "1 Dec 2026"),
            "B": ("bbbb2222c0ffee00000000000000000000000000", "7 Dec 2026")}

CONTROLLED = "() => !!navigator.serviceWorker.controller"
CHANGED = "() => window.__controllerChanged === true"
WHICH = """() => ({ html: document.querySelector('meta[name="release"]').content, script: window.__release })"""
PAGE_RELEASE = {f"{sha[:7]} · {date}": name for name, (sha, date) in RELEASES.items()}
FAILED_LOAD = "Failed to load resource: net::ERR_FAILED"
DEV_APP_JS_HOLDS = """async (marker) => {  // the worker's runtime copy of the stamped script, polled for up to 5 s
  for (let i = 0; i < 50; i++) {
    const hit = await caches.match('js/app.js?v=dev');
    if (hit && (await hit.text()).includes(marker)) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
}"""
# Appended to the sw.js served: once this worker is active, opening or searching Cache Storage fails, as in a damaged
# profile. The install, before activation, still works.
BREAK_CACHES = """
(() => {
  for (const name of ['open', 'match']) {
    const real = caches[name].bind(caches);
    caches[name] = (...args) =>
      self.registration.active ? Promise.reject(new Error('cache storage unreadable')) : real(...args);
  }
})();
"""
DELETE_THEN_FETCH = """async ({ cache, url }) => {
  await caches.delete(cache);
  const res = await fetch(url);
  return { status: res.status, caches: await caches.keys() };
}"""
# The state the newest worker settles in: 'activated', or 'redundant' when its install failed. register() joins the
# app's own registration, or tries the install again when that one failed.
INSTALL_OUTCOME = """async () => {
  const r = await navigator.serviceWorker.register('sw.js');
  const w = r.installing || r.waiting || r.active;
  const deadline = Date.now() + 15000;
  while (w.state !== 'activated' && w.state !== 'redundant' && Date.now() < deadline)
    await new Promise((later) => setTimeout(later, 100));
  return w.state;
}"""
FETCH_MISSING = """() => fetch('icons/missing.png').then(
  (res) => ({ status: res.status, type: res.headers.get('content-type') }),
  (err) => ({ error: String(err) }))"""


def stamp_release(app_dir, into, name):
    """Stamp a deploy and mark the code that runs in the entry point and a nested import."""
    sha, date = RELEASES[name]
    version, release = sha[:8], f"{sha[:7]} · {date}"
    shutil.copytree(app_dir, into)  # the copy run.py made, sw.js included
    index, sw, app = into / "index.html", into / "sw.js", into / "js" / "app.js"
    html = index.read_text(encoding="utf-8").replace("?v=dev", f"?v={version}")
    html = html.replace('name="release" content="dev"', f'name="release" content="{release}"', 1)
    index.write_text(html, encoding="utf-8")
    sw.write_text(sw.read_text(encoding="utf-8").replace("quilt-planner-dev", f"quilt-planner-{version}", 1),
                  encoding="utf-8")
    app.write_text(app.read_text(encoding="utf-8") + f"\nwindow.__release = '{name}';\n", encoding="utf-8")
    if 'type="module"' in html:
        with (into / "js" / "cut-recipes.js").open("a", encoding="utf-8") as script:
            script.write(f"\n(window.__recipes ??= []).push(['{name}', new URL(import.meta.url).searchParams.get('v')]);\n")
    # The deploy's own check that every stamp was written.
    if "?v=dev" in html or "quilt-planner-dev" in sw.read_text(encoding="utf-8") or f'content="{release}"' not in html:
        raise AssertionError(f"release {name} was not stamped")
    return into


def unstamped_copy(app_dir, into):
    """The source files as they are, served from a web address of one's own: no stamps, cache quilt-planner-dev."""
    shutil.copytree(app_dir, into)
    set_dev_marker(into, "dev")
    return into


def set_dev_marker(folder, marker):
    app = folder / "js" / "app.js"
    source = app.read_text(encoding="utf-8").split("\nwindow.__release = ")[0]
    app.write_text(source + f"\nwindow.__release = '{marker}';\n", encoding="utf-8")


def releases_seen(run):
    """The release of the open page (its release tag) and of the script that ran (its marker)."""
    seen = run.js(WHICH)
    return {"page": PAGE_RELEASE.get(seen["html"], seen["html"]), "script": seen["script"]}


def served(server, path):
    """Which release each network answer for `path` (query ignored) came from, in order, with its status."""
    return [f"{e['release']} {e['status']} {e['path']}" for e in server.entries if e["path"].split("?")[0] == path]


def no_mixed_releases(run, context, server):
    """A visit to A installs A's worker; B is deployed while A's files are still fresh in the HTTP cache, and B's
    worker installs. Offline, a new tab must get B's page and B's script."""
    page = run.open_app(context, server.url)
    run.wait_until(CONTROLLED)
    server.release = "B"
    run.js("""() => { window.__controllerChanged = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => { window.__controllerChanged = true; });
      return navigator.serviceWorker.getRegistration().then((r) => r.update()); }""")
    run.wait_until(CHANGED, 15000)  # B's worker installed, activated (old caches gone) and claimed this page
    sw_after = run.js("() => ({ status: Q.swStatus.get(), toast: document.querySelector('#toast').textContent, expected: Q.swStatus.UPDATE_READY_TOAST })")
    run.check("offline: a live release update sets Q.swStatus to update-ready without redundant error and shows the reload toast",
              sw_after["status"].get("state") == "update-ready"
              and sw_after["status"].get("updateReady") is True
              and sw_after["status"].get("error") is None
              and sw_after["toast"] == sw_after["expected"],
              sw_after=sw_after)
    page.close()
    context.set_offline(True)
    run.open_app(context, server.url)
    which = run.js(WHICH)
    run.check("offline: after an update, an offline tab runs the new release's page and script together",
              which == {"html": "bbbb222 · 7 Dec 2026", "script": "B"}, which=which,
              app_js_from_network=served(server, "/js/app.js"))
    if run.js("() => !!document.querySelector('script[type=module]')"):
        recipes = run.js("() => window.__recipes")
        run.check("offline: the nested cut recipes module runs once with the new release's stamp",
                  recipes == [["B", RELEASES["B"][0][:8]]], recipes=recipes)


def missing_file(run):
    # Offline, the worker answers a file it never cached with a network error, which Chromium logs.
    line = f"error: {FAILED_LOAD}"
    run.expect_console(line)
    with run.page.expect_console_message(lambda m: m.text == FAILED_LOAD):
        result = run.js(FETCH_MISSING)
    consumed_here = line not in run.expected_console
    run.check("offline: a missing file is not answered with the page",
              "html" not in (result.get("type") or "") and consumed_here, result=result, consumed_here=consumed_here)


def slow_network(run, context, server):
    context.set_offline(False)
    # Every answer 6 s late by design, so a load under 5 s can only come from a cache. On this reload the page comes
    # from the worker's cache after its 4 s timeout; its scripts, same URLs as before, come from the tab's memory cache.
    server.delay_ms = 6000
    try:
        started = time.monotonic()
        run.page.reload(wait_until="commit", timeout=60000)
        page_seconds = round(time.monotonic() - started, 2)
        # Uncached, the page and its 22 files arrive in 6 s waves, six at a time: allow for all of them.
        run.page.wait_for_function(BOOTED, timeout=60000)
        seconds = round(time.monotonic() - started, 2)
    finally:
        server.delay_ms = 0
    run.check("offline: a reload with a 6 s network loads the cached copy in under 5 s", seconds < 5, seconds=seconds,
              page_seconds=page_seconds)


def install_worker(run, server):
    """Visit once in a clean context and close the first tab after the worker takes control."""
    context = run.new_context(service_workers="allow")
    page = run.open_app(context, server.url)
    run.wait_until(CONTROLLED)
    page.close()
    return context


def fresh_install_offline(run, server):
    """Review focus 4: a single visit is enough for the app to open offline in a new tab."""
    context = install_worker(run, server)
    context.set_offline(True)
    run.open_app(context, server.url)
    which = run.js(WHICH)
    run.check("offline: after one visit the app opens offline in a new tab", which["script"] == "B", which=which)
    sample_quilt_offline(run)


def sample_quilt_offline(run):
    """With the network off, the sample quilt picker opens with its thirteen cards and lays one: its script and the
    samples' data came from the worker's cache."""
    name = "offline: with the network off, the sample quilt button opens the picker with thirteen cards and lays one"
    if not run.js("() => !!document.querySelector('#sample-dialog')"):
        run.check(name, False, dialog=None)
        return
    run.click("#btn-sample")
    run.wait_until("() => document.querySelector('#sample-dialog').open")
    cards = run.js("() => document.querySelectorAll('#sample-dialog .sample-card').length")
    run.page.click("#sample-dialog .sample-card")
    run.wait_until("() => Q.store.state.pieces.length > 0")
    laid = run.js("() => ({ pieces: Q.store.state.pieces.length, open: !!document.querySelector('dialog[open]') })")
    run.check(name, cards == 13 and laid["pieces"] > 0 and not laid["open"], cards=cards, laid=laid)


def context_under_a(run, server):
    """A context whose worker is A's, once B is deployed but before the browser has picked up B's worker."""
    server.release, server.worker_release = "A", None
    context = install_worker(run, server)
    server.release, server.worker_release = "B", "A"
    return context


def open_with_delays(run, context, server, path_delays):
    """Opens a new tab with the named paths held back; returns the releases it ran and the seconds it took to boot."""
    server.path_delays = path_delays
    try:
        started = time.monotonic()
        run.open_app(context, server.url)
        seconds = round(time.monotonic() - started, 2)
    finally:
        server.path_delays = {}
    return releases_seen(run), seconds


def slow_paths_under_old_worker(run, server):
    for path, release, label in [
        ("/js/app.js", "B", "offline: under the old worker, a new page whose script is slow runs its own release's script"),
        ("/", "A", "offline: under the old worker, a slow page gives the cached page with its own release's script"),
    ]:
        context = context_under_a(run, server)
        seen, seconds = open_with_delays(run, context, server, {path: 6000})
        run.check(label, seen == {"page": release, "script": release}, seen=seen, seconds=seconds)


def online_visit_then_offline(run, server):
    context = context_under_a(run, server)
    run.open_app(context, server.url).close()  # an online visit after B's deploy
    context.set_offline(True)
    run.open_app(context, server.url)
    seen = releases_seen(run)
    run.check("offline: after an online visit under the old worker, an offline tab runs one release",
              seen["page"] == seen["script"], seen=seen)


def fresh_tab_slow_network(run, server):
    server.release, server.worker_release = "B", None
    context = install_worker(run, server)
    server.delay_ms = 6000  # every answer 6 s late by design: a load under 5 s can only come from the worker's cache
    try:
        seen, seconds = open_with_delays(run, context, server, {})
    finally:
        server.delay_ms = 0
    run.check("offline: a fresh tab with a 6 s network loads the cached release in under 5 s",
              seconds < 5 and seen == {"page": "B", "script": "B"}, seen=seen, seconds=seconds)


def unstamped_copy_stays_current(run, server, dev_dir):
    """Served unstamped, the cache name never changes, so only the worker's runtime copies keep it current."""
    server.release, server.worker_release = "dev", None
    context = install_worker(run, server)
    set_dev_marker(dev_dir, "dev2")
    run.open_app(context, server.url)
    stored = run.js(DEV_APP_JS_HOLDS, "dev2")
    run.page.close()
    context.set_offline(True)
    run.open_app(context, server.url)
    seen = releases_seen(run)
    run.check("offline: an unstamped copy opens offline with the script last loaded online",
              seen == {"page": "dev", "script": "dev2"}, seen=seen, runtime_copy_stored=stored)


def boots(run, context, url):
    """Opens a new tab as open_app does, but returns whether the app booted instead of raising when it does not."""
    run.page = context.new_page()
    run.page.goto(url)
    return run.wait_until(BOOTED, 10000)


def unreadable_cache_online(run, server):
    """When Cache Storage fails under an active worker, a page online still gets its files from the network."""
    server.release, server.worker_release, server.worker_suffix = "B", None, BREAK_CACHES
    try:
        context = run.new_context(service_workers="allow")
        page = run.open_app(context, server.url)
        run.wait_until(CONTROLLED)
        page.close()
        booted = boots(run, context, server.url)
        seen = releases_seen(run)
        controlled = run.js(CONTROLLED)
        run.page.close()
    finally:
        server.worker_suffix = ""
    run.check("offline: when the worker cannot read its cache, an online page still boots from the network",
              booted and controlled and seen == {"page": "B", "script": "B"}, booted=booted, controlled=controlled,
              seen=seen)


def deleted_cache_stays_deleted(run, server):
    """A lookup still in flight after the next release's activate must not make the cache it deleted again."""
    server.release, server.worker_release = "B", None
    context = run.new_context(service_workers="allow")
    run.open_app(context, server.url)
    run.wait_until(CONTROLLED)
    version = RELEASES["B"][0][:8]
    cache = f"quilt-planner-{version}"
    result = run.js(DELETE_THEN_FETCH, {"cache": cache, "url": f"js/app.js?v={version}"})
    run.check("offline: a stamped file fetched after its cache is deleted does not make the cache again",
              result["status"] == 200 and cache not in result["caches"], result=result)


def refuses_other_releases_page(run, server):
    """While a deploy spreads, B's worker can be handed A's page. It must not install with it: offline, that page's
    files belong to another release. Once B is served, B installs and an offline tab runs B."""
    server.release, server.worker_release = "A", "B"
    context = run.new_context(service_workers="allow")
    run.open_app(context, server.url)
    refused = run.js(INSTALL_OUTCOME)
    controlled_after_refusal = run.js(CONTROLLED)
    run.page.close()
    server.release, server.worker_release = "B", None
    run.open_app(context, server.url)
    installed = run.js(INSTALL_OUTCOME)
    run.wait_until(CONTROLLED)
    run.page.close()
    context.set_offline(True)
    booted = boots(run, context, server.url)
    seen = releases_seen(run)
    run.check("offline: a new worker handed another release's page does not install, and installs with its own",
              refused == "redundant" and not controlled_after_refusal and installed == "activated" and booted
              and seen == {"page": "B", "script": "B"}, refused=refused,
              controlled_after_refusal=controlled_after_refusal, installed=installed, booted=booted, seen=seen)


def run(run):
    with tempfile.TemporaryDirectory() as tmp:
        releases = {name: stamp_release(run.app_dir, pathlib.Path(tmp) / name, name) for name in RELEASES}
        releases["dev"] = unstamped_copy(run.app_dir, pathlib.Path(tmp) / "dev")
        with pages_server.serve(releases) as server:
            print(f"server log: {server.log_path}")
            context = run.new_context(service_workers="allow")
            no_mixed_releases(run, context, server)
            missing_file(run)
            slow_network(run, context, server)
            fresh_install_offline(run, server)
            slow_paths_under_old_worker(run, server)
            online_visit_then_offline(run, server)
            fresh_tab_slow_network(run, server)
            unstamped_copy_stays_current(run, server, releases["dev"])
            unreadable_cache_online(run, server)
            deleted_cache_stays_deleted(run, server)
            refuses_other_releases_page(run, server)
