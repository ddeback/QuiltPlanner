/* Offline support. A page load and an unstamped file try the network first, so updates show up
 * straight away, and fall back to this release's cached copy when there's no connection or the
 * network is too slow. A file stamped with this release comes from the cache; one stamped with
 * another release only ever comes from the network, so a page never runs another release's files.
 * A copy served straight from source has release 'dev' and every file stamped '?v=dev': there
 * everything tries the network first, and each answer becomes the offline copy. */
const CACHE = 'quilt-planner-dev'; // the deploy workflow stamps the release here
const CACHE_PREFIX = 'quilt-planner-';
// The deploy writes the same release into the cache name and into every '?v=' stamp in index.html.
const RELEASE = CACHE.slice(CACHE_PREFIX.length);
// A network answer slower than this gives way to the cached copy, when there is one.
const NETWORK_TIMEOUT_MS = 4000;
const CORE = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/styles.css',
  'js/markup.js',
  'js/shape-labels.js',
  'js/geometry.js',
  'js/samples.js',
  'js/sample-quilt-files.js',
  'js/colour-picker.js',
  'js/cut-plan.js',
  'js/border-pattern.js',
  'js/edge-fit.js',
  'js/yardage.js',
  'js/quilt-checks.js',
  'js/record-checks.js',
  'js/block-math.js',
  'js/laying.js',
  'js/layout.js',
  'js/mixed-grids.js',
  'js/layout-checks.js',
  'js/store.js',
  'js/storage-status.js',
  'js/export.js',
  'js/edit-core.js',
  'js/patch-library.js',
  'js/blocks.js',
  'js/borders.js',
  'js/pieced-borders.js',
  'js/resize-design.js',
  'js/quilt-edits.js',
  'js/sample-quilts.js',
  'js/block-library.js',
  'js/block-layouts.js',
  'js/square-cubes.js',
  'js/saved-blocks.js',
  'js/grid-edits.js',
  'js/block-draft.js',
  'js/target-size.js',
  'js/feature-block.js',
  'js/cutting-svg.js',
  'js/cutting-templates.js',
  'js/assembly-plan.js',
  'js/cut-allocation.js',
  'js/border-assembly.js',
  'js/draft-assembly.js',
  'js/section-assembly.js',
  'js/cutting-views.js',
  'js/cutting-page.js',
  'js/cutting-charts.js',
  'js/ui.js',
  'js/paste-preview.js',
  'js/editor-stage.js',
  'js/editor.js',
  'js/builder.js',
  'js/pattern-import.js',
  'js/cutting-guide.js',
  'js/quilt-tools.js',
  'js/sample-picker.js',
  'js/block-picker.js',
  'js/layout-dialog.js',
  'js/arrange-blocks.js',
  'js/block-studio.js',
  'js/target-dialog.js',
  'js/feature-dialog.js',
  'js/border-dialog.js',
  'js/inspector.js',
  'js/app.js',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  // 'reload' skips the browser's HTTP cache, which GitHub Pages lets keep files for 10 minutes:
  // a new release must not cache the previous release's files.
  const fresh = CORE.map((url) => new Request(url, { cache: 'reload' }));
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(fresh).then(() => refuseAnotherReleasesPage(c)))
      .then(() => self.skipWaiting())
  );
});

// A deploy still spreading can hand a new worker the previous release's page. Installed, that page
// would be every offline load, and this worker refuses its '?v=' files. So the install fails instead,
// leaving no half-right cache under this release's name: the worker in control stays in control, and
// the browser tries the install again at a later visit.
function refuseAnotherReleasesPage(cache) {
  if (RELEASE === 'dev') return undefined;
  const pages = ['./', 'index.html'].map((url) => cache.match(url).then((res) => res.text()));
  return Promise.all(pages).then((texts) => {
    if (texts.every(isThisReleasesPage)) return undefined;
    return caches.delete(CACHE).then(() => {
      throw new Error(`the page cached for ${RELEASE} is another release's`);
    });
  });
}

// At least one '?v=' stamp, and every one this release's.
function isThisReleasesPage(html) {
  const stamps = html.match(/\?v=[^"'&#\s>]*/g) || [];
  return stamps.length > 0 && stamps.every((stamp) => stamp === `?v=${RELEASE}`);
}

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      // Only this app's old caches: on GitHub Pages one origin holds all of an account's project sites.
      .then((keys) => keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE))
      .then((old) => Promise.all(old.map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (RELEASE === 'dev') {
    respondForSourceCopy(e);
    return;
  }
  const stamp = new URL(req.url).searchParams.get('v');
  if (stamp === RELEASE) e.respondWith(cacheFirst(req));
  else if (stamp !== null) e.respondWith(fromNetwork(req).catch(() => Response.error()));
  else e.respondWith(networkOrCached(req, fromNetwork(req)));
});

// A stamped release's cache is filled at install only, so it never holds another release's page or
// scripts. A copy served from source keeps one cache name for ever, so only runtime copies keep it
// current.
function respondForSourceCopy(e) {
  const network = fromNetwork(e.request);
  e.waitUntil(network.then((res) => storeCopy(e.request, res), () => undefined)); // offline: nothing to store
  e.respondWith(networkOrCached(e.request, network));
}

// 'no-cache' revalidates with the server rather than trusting the browser's HTTP cache.
function fromNetwork(req) {
  return fetch(req, { cache: 'no-cache' });
}

function storeCopy(req, res) {
  if (!res.ok) return undefined;
  const copy = res.clone();
  return caches.open(CACHE).then((c) => c.put(req, copy));
}

// This release's files, fetched at install: the cache answers first.
function cacheFirst(req) {
  return ownCopy(req)
    .catch(() => undefined) // an unreadable cache must not keep an online page from its files
    .then((hit) => hit || fromNetwork(req))
    .catch(() => Response.error());
}

// Looks only in this release's cache: the exact URL first (a source copy's latest runtime copy),
// then the installed file without its '?v=' stamp. Only a page load falls back to index.html; a
// missing file gets no page in its place. caches.match, unlike caches.open, never makes the cache
// again once the next release's activate has deleted it.
function ownCopy(req) {
  const own = { cacheName: CACHE };
  return caches
    .match(req, own)
    .then((hit) => hit || caches.match(req, { ...own, ignoreSearch: true }))
    .then((hit) => hit || (req.mode === 'navigate' ? caches.match('index.html', own) : undefined));
}

// The network's answer, or this release's cached copy when the network fails or takes longer than
// NETWORK_TIMEOUT_MS. With no cached copy a slow request keeps waiting for the network.
function networkOrCached(req, network) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      ownCopy(req).then((hit) => hit && resolve(hit), () => undefined);
    }, NETWORK_TIMEOUT_MS);
    network.then(
      (res) => {
        clearTimeout(timer);
        resolve(res);
      },
      () => {
        clearTimeout(timer);
        ownCopy(req).then(
          (hit) => resolve(hit || Response.error()),
          () => resolve(Response.error())
        );
      }
    );
  });
}
