"""Section offline: on a GitHub-Pages-like server the service worker caches one release whole, never gives a page of
one release a script of another, answers a missing file offline with no page in its place, serves a cached copy when
the network is slow, lays a sample quilt offline after one visit, and keeps an unstamped copy's offline files current.
It still answers online when its cache cannot be read, never makes a deleted cache again, and refuses to install another
release's page."""

import base64
import hashlib
import pathlib
import shutil
import subprocess
import tempfile
import time

import pages_server


NAME = "offline"
PHONE = False

# Keep the displayed version independent of the commit used for caching.
REPO = pathlib.Path(__file__).resolve().parents[3]
VERSION = (REPO / 'VERSION').read_text().strip()
RELEASES = {"A": ("aaaa1111", f"{VERSION} · 1 Dec 2026"),
            "B": ("bbbb2222", f"{VERSION} · 7 Dec 2026")}

BOOTED = "() => !document.body.inert && !!document.querySelector('.save-banner')"


def open_release(run, context, url):
    return run.open_app(context, url, ready=BOOTED)


CONTROLLED = "() => !!navigator.serviceWorker.controller"
WHICH = """() => {
  const imports = name => performance.getEntriesByType('resource')
    .map(r => new URL(r.name)).filter(url => url.pathname.endsWith('/js/' + name + '.js'))
    .map(url => url.searchParams.get('v'));
  return { html: document.querySelector('meta[name="release"]').content,
           script: window.__release ?? imports('app')[0], recipes: imports('cut-recipes') };
}"""
PAGE_RELEASE = {label: name for name, (_, label) in RELEASES.items()}
SCRIPT_RELEASE = {stamp: name for name, (stamp, _) in RELEASES.items()}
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
INSTALL_OUTCOME = """async (update) => {
  const r = update ? await navigator.serviceWorker.ready : await navigator.serviceWorker.register('sw.js');
  if (update) await r.update();
  const w = r.installing || r.waiting || (!update && r.active);
  if (!w) return 'no update';
  const deadline = Date.now() + 15000;
  while (w.state !== 'activated' && w.state !== 'redundant' && Date.now() < deadline)
    await new Promise((later) => setTimeout(later, 100));
  return w.state;
}"""
FETCH_MISSING = """() => fetch('icons/missing.png').then(
  (res) => ({ status: res.status, type: res.headers.get('content-type') }),
  (err) => ({ error: String(err) }))"""


def stamp_release(app_dir, into, name):
    """Use the actual deploy helper on uninstrumented application files."""
    stamp, label = RELEASES[name]
    shutil.copytree(app_dir, into)
    subprocess.run(["node", str(REPO / "scripts/stamp-release.mjs"), str(into), stamp, label], check=True)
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
    """Compare the visible version and date to the module URL requested by the browser."""
    seen = run.js(WHICH)
    return {"page": PAGE_RELEASE.get(seen["html"], seen["html"]), "script": SCRIPT_RELEASE.get(seen["script"], seen["script"])}


def served(server, path):
    """Which release each network answer for `path` (query ignored) came from, in order, with its status."""
    return [f"{e['release']} {e['status']} {e['path']}" for e in server.entries if e["path"].split("?")[0] == path]


def active_controller(run, previous=None):
    """Require a completed install before switching releases or going offline.

    A late first claim is not an upgrade. Stop the scenario if the prerequisite
    fails instead of running the next release's checks against the old cache.
    """
    return run.page.wait_for_function("""(previous) => {
        const worker = navigator.serviceWorker.controller;
        return worker && worker !== previous && worker.state === 'activated' && worker;
    }""", arg=previous)


def no_mixed_releases(run, context, server):
    """A visit to A installs A's worker; B is deployed while A's files are still fresh in the HTTP cache, and B's
    worker installs. Offline, a new tab must get B's page and B's script."""
    page = open_release(run, context, server.url)
    first = active_controller(run)
    server.release = "B"
    run.js("async () => { const registration = await navigator.serviceWorker.ready; await registration.update(); }")
    active_controller(run, previous=first)
    sw_after = run.js("""async () => {
        const {swStatus} = await import('./js/ui.js');
        return {status: swStatus.get(), toast: document.querySelector('#toast').textContent,
                expected: swStatus.UPDATE_READY_TOAST};
    }""")
    run.check("offline: a live release update signals update-ready without redundant error and shows the reload toast",
              sw_after["status"].get("state") == "update-ready"
              and sw_after["status"].get("updateReady") is True
              and sw_after["status"].get("error") is None
              and sw_after["toast"] == sw_after["expected"],
              sw_after=sw_after)
    page.close()
    context.set_offline(True)
    open_release(run, context, server.url)
    which = run.js(WHICH)
    stamp, label = RELEASES["B"]
    run.check("offline: the unmodified app boots without the test namespace after an offline upgrade",
              which["html"] == label and which["script"] == stamp and run.js("() => !window.Q"),
              which=which, app_js_from_network=served(server, "/js/app.js"))
    run.check("offline: the nested cut recipes module loads once with the new release's stamp",
              which["recipes"] == [stamp], recipes=which["recipes"])


def missing_file(run):
    # Offline, the worker answers a file it never cached with a network error, which Chromium logs.
    line = f"error: {FAILED_LOAD}"
    run.expect_console(line)
    with run.page.expect_console_message(lambda m: m.text == FAILED_LOAD):
        result = run.js(FETCH_MISSING)
    consumed_here = line not in run.expected_console
    run.check("offline: a missing file is not answered with the page",
              "html" not in (result.get("type") or "") and consumed_here, result=result, consumed_here=consumed_here)


def cached_boot(run, context, server, *, fresh_tab):
    """The worker must boot the cached release while network responses are still pending."""
    context.set_offline(False)
    mode = "fresh tab" if fresh_tab else "reload"
    with server.hold_responses():
        started = time.monotonic()
        if fresh_tab:
            run.page = context.new_page()
            response = run.page.goto(server.url, wait_until="commit")
        else:
            response = run.page.reload(wait_until="commit")
        page_seconds = round(time.monotonic() - started, 3)
        run.page.wait_for_function(BOOTED)
        seconds = round(time.monotonic() - started, 3)
        seen = releases_seen(run)
        recipes = run.js(WHICH)["recipes"]
    run.check(f"offline: {mode} boots the cached release while the network is pending",
              response.from_service_worker and seen == {"page": "B", "script": "B"} and recipes == [RELEASES["B"][0]],
              seen=seen, recipes=recipes, from_worker=response.from_service_worker,
              seconds=seconds, page_seconds=page_seconds)


def install_worker(run, server):
    """Visit once in a clean context and close the first tab after the worker takes control."""
    context = run.new_context(service_workers="allow")
    page = open_release(run, context, server.url)
    active_controller(run)
    page.close()
    return context


def fresh_install_offline(run, server):
    """Review focus 4: a single visit is enough for the app to open offline in a new tab."""
    context = install_worker(run, server)
    context.set_offline(True)
    open_release(run, context, server.url)
    which = run.js(WHICH)
    run.check("offline: after one visit the app opens offline in a new tab", which["script"] == RELEASES["B"][0], which=which)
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
    run.wait_until("() => !!document.querySelector('#stage .piece')")
    laid = run.js("() => ({ pieces: document.querySelectorAll('#stage .piece').length, open: !!document.querySelector('dialog[open]') })")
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
        open_release(run, context, server.url)
        seconds = round(time.monotonic() - started, 2)
    finally:
        server.path_delays = {}
    return releases_seen(run), seconds


def slow_paths_under_old_worker(run, server):
    context = context_under_a(run, server)
    seen, seconds = open_with_delays(run, context, server, {"/js/app.js": 6000})
    run.check("offline: under the old worker, a new page whose script is slow runs its own release's script",
              seen == {"page": "B", "script": "B"}, seen=seen, seconds=seconds)

    context = context_under_a(run, server)
    with server.hold_responses("/"):
        seen, seconds = open_with_delays(run, context, server, {})
    run.check("offline: under the old worker, a pending page gives the cached page with its own release's script",
              seen == {"page": "A", "script": "A"}, seen=seen, seconds=seconds)


def online_visit_then_offline(run, server):
    context = context_under_a(run, server)
    open_release(run, context, server.url).close()  # an online visit after B's deploy
    context.set_offline(True)
    open_release(run, context, server.url)
    seen = releases_seen(run)
    run.check("offline: after an online visit under the old worker, an offline tab runs one release",
              seen["page"] == seen["script"], seen=seen)


def fresh_tab_slow_network(run, server):
    server.release, server.worker_release = "B", None
    context = install_worker(run, server)
    cached_boot(run, context, server, fresh_tab=True)


def unstamped_copy_stays_current(run, server, dev_dir):
    """Served unstamped, the cache name never changes, so only the worker's runtime copies keep it current."""
    server.release, server.worker_release = "dev", None
    context = install_worker(run, server)
    set_dev_marker(dev_dir, "dev2")
    open_release(run, context, server.url)
    stored = run.js(DEV_APP_JS_HOLDS, "dev2")
    run.page.close()
    context.set_offline(True)
    open_release(run, context, server.url)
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
        page = open_release(run, context, server.url)
        active_controller(run)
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
    open_release(run, context, server.url)
    active_controller(run)
    version = RELEASES["B"][0]
    cache = f"quilt-planner-{version}"
    result = run.js(DELETE_THEN_FETCH, {"cache": cache, "url": f"js/app.js?v={version}"})
    run.check("offline: a stamped file fetched after its cache is deleted does not make the cache again",
              result["status"] == 200 and cache not in result["caches"], result=result)


def refuses_other_releases_page(run, server):
    """While a deploy spreads, B's worker can be handed A's page. It must not install with it: offline, that page's
    files belong to another release. Once B is served, B installs and an offline tab runs B."""
    server.release, server.worker_release = "A", "B"
    context = run.new_context(service_workers="allow")
    open_release(run, context, server.url)
    refused = run.js(INSTALL_OUTCOME)
    controlled_after_refusal = run.js(CONTROLLED)
    run.page.close()
    server.release, server.worker_release = "B", None
    open_release(run, context, server.url)
    installed = run.js(INSTALL_OUTCOME)
    active_controller(run)
    run.page.close()
    context.set_offline(True)
    booted = boots(run, context, server.url)
    seen = releases_seen(run)
    run.check("offline: a new worker handed another release's page does not install, and installs with its own",
              refused == "redundant" and not controlled_after_refusal and installed == "activated" and booted
              and seen == {"page": "B", "script": "B"}, refused=refused,
              controlled_after_refusal=controlled_after_refusal, installed=installed, booted=booted, seen=seen)


def refuses_stale_script(run, server):
    """One stale HTTP 200 must leave the working release available through a clean retry."""
    server.release, server.worker_release = "A", None
    context = run.new_context(service_workers="allow")
    open_release(run, context, server.url)
    active_controller(run)
    server.release = "stale"
    # Deliver the bad response last, so aborting the batch needn't cancel other requests.
    path = "/js/cut-recipes.js"
    server.path_delays = {path: 250}
    try:
        refused = run.js(INSTALL_OUTCOME, True)
    finally:
        server.path_delays = {}
    caches = run.js("() => caches.keys()")
    # A still controls B's page and passes the foreign stamp through to
    # the network. The stale recipe exports everything B expects.
    server.worker_release = "A"
    run.expect_console(f"error: {FAILED_LOAD}")
    page = run.open_app(context, server.url, ready="() => document.querySelector('#startup-failure').open")
    retry = page.get_by_role("button", name="Retry", exact=True)
    run.expect(retry).to_be_focused()
    page.keyboard.press("Escape")
    run.check("offline: B refuses a valid but stale cutting module before it executes under A's worker",
              retry.is_visible() and run.js(CONTROLLED) and run.js(WHICH)["html"] == RELEASES["B"][1]
              and run.js("() => document.body.inert && !window.staleRecipe && !document.querySelector('.save-banner')"))
    context.set_offline(True)
    retry.click()
    page.wait_for_function(BOOTED)
    seen = releases_seen(run)
    answers = served(server, path)
    run.check("offline: a stale module with HTTP 200 rejects the update and keeps A working offline",
              f"stale 200 {path}?v={RELEASES['B'][0]}" in answers and refused == "redundant"
              and caches == ["quilt-planner-" + RELEASES["A"][0]] and seen == {"page": "A", "script": "A"},
              refused=refused, answers=answers, caches=caches, seen=seen)
    context.set_offline(False)
    server.release, server.worker_release = "B", None
    installed = run.js(INSTALL_OUTCOME, True)
    context.set_offline(True)
    open_release(run, context, server.url)
    seen = releases_seen(run)
    run.check("offline: a clean retry installs B and reopens offline",
              installed == "activated" and seen == {"page": "B", "script": "B"}, installed=installed, seen=seen)


def refuses_incomplete_page(run, server):
    """A failed release must offer recovery even before its own worker runs."""
    for release, path, status in [("missing", "js/shape-labels.js", 404), ("style", "css/styles.css", 200)]:
        context = context_under_a(run, server)
        server.release = release
        url = f"{path}?v={RELEASES['B'][0]}"
        if release == "style":
            data = (server.release_dirs[release] / path).read_bytes()
            digest = base64.b64encode(hashlib.sha384(data).digest()).decode()
            run.expect_console("error: Failed to find a valid digest in the 'integrity' attribute for resource "
                               f"'{server.url}{url}' with computed SHA-384 integrity '{digest}'. "
                               "The resource has been blocked.")
        else:
            run.expect_console(f"error: {FAILED_LOAD}")
        page = run.open_app(context, server.url, ready="() => document.querySelector('#startup-failure').open")
        answers = served(server, "/" + path)
        retry = page.get_by_role("button", name="Retry", exact=True)
        run.check(f"offline: {path} returning {status} from an incomplete release leaves Retry available",
                  f"{release} {status} /{url}" in answers and retry.is_visible()
                  and run.js("() => document.body.inert && !document.querySelector('.save-banner')"), answers=answers)
        server.release = "B"
        retry.click()
        page.wait_for_function(BOOTED)
        run.check(f"offline: Retry with complete {path} loads B under A's worker",
                  releases_seen(run) == {"page": "B", "script": "B"}
                  and run.js(WHICH)["recipes"] == [RELEASES["B"][0]])
        page.close()
    server.worker_release = None


def rejected_boot(run, server):
    """A rejected boot promise uses the same recovery as a failed import."""
    server.release = "dev"
    context = run.new_context(service_workers="allow")
    context.route("**/js/app.js?*", lambda route: route.fulfill(
        content_type="text/javascript", body="export async function boot() { throw Error('failed boot'); }"))
    page = run.open_app(context, server.url, ready="() => document.querySelector('#startup-failure').open")
    context.unroute("**/js/app.js?*")
    page.get_by_role("button", name="Retry", exact=True).click()
    page.wait_for_function(BOOTED)
    run.check("offline: retry after a rejected boot starts the complete app", run.js(BOOTED))


def run(run):
    with tempfile.TemporaryDirectory() as tmp:
        releases = {name: stamp_release(run.app_dir, pathlib.Path(tmp) / name, name) for name in RELEASES}
        releases["dev"] = unstamped_copy(run.app_dir, pathlib.Path(tmp) / "dev")
        # Simulate individual responses during deployment. Preserve the
        # recipe's exports, so linking alone cannot detect the stale bytes.
        for copy in ["stale", "missing", "style"]:
            releases[copy] = shutil.copytree(releases["B"], pathlib.Path(tmp) / copy)
        with (releases["stale"] / "js" / "cut-recipes.js").open("a") as recipe:
            recipe.write("\nwindow.staleRecipe = true;\n")
        (releases["missing"] / "js" / "shape-labels.js").unlink()
        (releases["style"] / "css" / "styles.css").write_text("body { color: green }")
        with pages_server.serve(releases) as server:
            print(f"server log: {server.log_path}")
            context = run.new_context(service_workers="allow")
            no_mixed_releases(run, context, server)
            missing_file(run)
            cached_boot(run, context, server, fresh_tab=False)
            fresh_install_offline(run, server)
            slow_paths_under_old_worker(run, server)
            online_visit_then_offline(run, server)
            fresh_tab_slow_network(run, server)
            unstamped_copy_stays_current(run, server, releases["dev"])
            unreadable_cache_online(run, server)
            deleted_cache_stays_deleted(run, server)
            refuses_other_releases_page(run, server)
            refuses_stale_script(run, server)
            refuses_incomplete_page(run, server)
            rejected_boot(run, server)
