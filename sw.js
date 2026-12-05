/* TSG Biom service worker - caches the app shell, and (v114)
   the pinned scan assets in a separate BUILD-named cache.
   The vendored runtimes (vendor/) and the biometric model (models/)
   were, up to v113, intentionally NOT cached here: they loaded from
   this origin over the network on every load so the bytes the app
   verifies are always the bytes currently served. v114 reverses
   that for these paths ONLY, on the strength of the integrity
   check that already runs AFTER the bytes arrive, wherever they
   arrived from: MpRuntime in app.js reassembles every MediaPipe
   file from its parts and verifies byte length AND SHA-256
   against pins held in code before any Blob URL exists
   (app.js MP_EXPECTED_FILES / assembleFile), and the PalmNet
   loader does the same for the model program and weights
   (fetchModelContainer + the worker loader). A cached copy that
   was tampered with, truncated or swapped therefore fails the
   same hash check a tampered NETWORK copy would fail, and the
   runtime resolves to its honest "not ready" path — the cache
   can only ever serve bytes the assembly check then accepts or
   rejects, exactly as the network could. What caching changes
   is only WHERE the pre-verification bytes come from: ~30 MB of
   pinned parts no longer re-cross a slow link on every load.
   The asset cache is named by BUILD (below), so a release bump
   orphans it and activate deletes it with the old shell caches;
   a new release's assets are fetched fresh and re-verified at
   assembly like any other bytes. The shell strategy below is
   untouched: shell files keep their exact v113 behaviour.

   v71 (Order 1 — the old-design flash): the shell strategy is
   NETWORK-FIRST. v69 and earlier used stale-while-revalidate,
   which paints the PREVIOUS version's shell for the whole first
   session after an update and only shows the new design on the
   next load — the Chairman watched exactly that on 2026-11-26.
   Now, whenever the network answers, the shell that paints is
   the shell the server currently serves; the cache is only the
   offline fallback, and it is only ever read from THIS version's
   cache, so two versions can never mix in one paint. Shell
   fetches bypass the HTTP cache (cache:'no-cache') so a stale
   intermediary copy cannot recreate the old paint one layer
   down, and a non-OK network answer falls back to the cache
   instead of painting a host error page. */
/* v103 (shell self-update — the frozen-shell escape): BUILD is
   the RELEASE stamp. It is deliberately NOT the data version:
   APP_DATA_VERSION stays 'v95' because stored-data migration
   is keyed to it, and freezing every stamp at 'v95' is exactly
   what froze the Chairman's phone — sw.js stayed byte-identical
   across the v100, v101 and v102 pushes (it was in none of
   their path lists), so the browser never saw a worker update;
   the cache kept the v95 name, so activate never purged it;
   and index.html's ?b=v95 asset stamps always matched this
   worker's own build, so app.js was served cache-first behind
   a 3.5 s background refresh that a 765 KB file on a weak link
   keeps losing. Every release MUST move BUILD (and with it
   this file's bytes and the cache name): the new worker then
   installs on the customer's next open, precaches the fresh
   shell, skips waiting, deletes every older shell cache on
   activate and claims the page — fully automatic, no customer
   action, no update UI (the Chairman's standing law,
   2026-11-30 11:22). BUILD must equal app.js's BUILD_STAMP
   and build.txt; tests/v103-shell-selfupdate.test.js pins
   the three together. */
const BUILD = 'v128';
/* Spelled out (not concatenated) so the full cache name stays
   greppable in this file; the v103 suite pins
   CACHE === 'tsg-biom-shell-' + BUILD. */
const CACHE = 'tsg-biom-shell-v128';
/* v114: the dedicated scan-asset cache, in its OWN namespace —
   deliberately NOT under the 'tsg-biom-shell-' prefix, so the
   app.js shell self-update probe (which deletes shell-prefixed
   caches only) never wipes it mid-session, and the shell budget
   gate (g2-precache) keeps measuring the shell alone. Spelled
   out like CACHE so the full name stays greppable; it is tied
   to BUILD by construction, so when the coordinator stamps a
   new BUILD this name moves with it and activate (below)
   deletes the orphaned previous asset cache. */
const ASSET_CACHE = 'tsg-biom-assets-v128';
/* v75 (flash fix): the network leg of network-first is TIMED.
   v71–v74 raced nothing: on a stalled connection (a phone on a
   weak signal at the moment of opening) the fetch could hang
   indefinitely, the document or app.js never arrived, and the
   boot splash — whose only removal code lives in app.js — stayed
   up forever: the Chairman's stuck-splash report. A shell fetch
   now gets SHELL_NET_TIMEOUT_MS; past it, the current cache
   answers instead, so the shell always arrives from SOMEWHERE
   within the bound and the app can boot. */
const SHELL_NET_TIMEOUT_MS = 3500;
const SHELL = [
  './',
  './index.html',
  './machinery.html',
  './engine.html',
  './realwire.js',
  './styles.css',
  './app.js',
  './biometrics.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-180.png'
];

function shellKey(url) {
  /* The cache key for a shell URL, search stripped: the bKash
     return lands on the app URL carrying ?paymentID=...&status=...
     and must never be stored (or looked up) under its query URL. */
  return url.origin + url.pathname;
}
function isShellUrl(url) {
  const path = url.pathname;
  return SHELL.some(function (entry) {
    const p = new URL(entry, self.location.href).pathname;
    return p === path || (entry === './' && (path === '/' || path.endsWith('/')));
  });
}

self.addEventListener('install', (event) => {
  /* v73 micro-fix (combined re-review, S1-F5 residual): install
     used to bulk-add the whole SHELL list UNCHECKED — a captive portal
     answering 200 with an HTML page at install time could be
     stored under a shell key even though the fetch handler
     type-checks. Install now fetches each shell file itself
     and applies the SAME shellTypeOk check before cache.put.
     A file that fails the check (or fails to load at all) is
     simply not cached at install — the fetch handler's
     network-first path will get it later — and one bad file
     never fails the whole install: each file is skipped and
     install continues, then activates as before. */
  event.waitUntil(
    caches.open(CACHE).then((cache) => Promise.all(SHELL.map((entry) => {
      const url = new URL(entry, self.location.href);
      return fetch(entry, { cache: 'no-cache' }).then((res) => {
        if (res && res.ok && shellTypeOk(url, res)) return cache.put(shellKey(url), res.clone());
        return null;
      }).catch(() => {});
    }))).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  /* v103: every cache that is not the current build's is
     deleted. v114: "the current build's" is now TWO caches —
     the shell cache and the BUILD-named asset cache; every
     older shell OR asset cache (orphaned by a BUILD bump) is
     deleted here exactly as before. */
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== ASSET_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function shellTypeOk(url, res) {
  /* v73 (Seat 1 F5): only cache a shell response whose content
     type matches its class — a captive portal or host fallback
     answering 200 with an HTML page for ./app.js must not
     poison the offline shell. A missing content type is
     refused too: the real shell files are always served typed. */
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  const path = url.pathname;
  if (path.endsWith('.js')) return ct.indexOf('javascript') !== -1 || ct.indexOf('ecmascript') !== -1;
  if (path.endsWith('.css')) return ct.indexOf('text/css') !== -1;
  if (path.endsWith('.json') || path.endsWith('.webmanifest')) return ct.indexOf('json') !== -1;
  if (path.endsWith('.png')) return ct.indexOf('image/png') !== -1;
  return ct.indexOf('text/html') !== -1; // './' and './index.html' navigations
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET') return;
  if (url.origin !== self.location.origin) return; // cross-origin: network only
  // v64 (Seat 2 M-3) / v68: same-origin model and vendor paths
  // were network-only — the bytes the app assembles and
  // hash-verifies were always the bytes currently served.
  // v114: these paths are now CACHE-FIRST, but only ever in the
  // dedicated BUILD-named ASSET_CACHE — never matched from, or
  // written to, the shell cache — and the reversal is safe for
  // exactly one reason: the bytes are not trusted on arrival
  // from ANY source. MpRuntime verifies every assembled file's
  // byte length and SHA-256 against code pins before use
  // (app.js assembleFile), and the PalmNet loader verifies the
  // program and weights the same way, so a tampered cached
  // response is rejected at assembly exactly like a tampered
  // network response; the detector/model simply does not run.
  // First fetch populates the cache with the response bytes as
  // served (verification happens later, at assembly, on every
  // load — cached bytes are re-verified every time they are
  // assembled, not trusted because they were cached). Only OK
  // responses are stored. A cache miss with a failed network
  // leg propagates the failure, as the network-only rule did.
  if (url.pathname.indexOf('/models/') !== -1 || url.pathname.indexOf('/vendor/') !== -1) {
    event.respondWith(
      caches.open(ASSET_CACHE).then((cache) => cache.match(event.request)).then((hit) => {
        if (hit) return hit;
        return fetch(event.request).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(ASSET_CACHE).then((cache) => cache.put(event.request, copy)).catch(() => {});
          }
          return res;
        });
      })
    );
    return;
  }
  // v103: build.txt is the app shell's freshness probe — it
  // must always reach the network, never a cache, or the probe
  // would compare the running build against a stale stamp.
  if (url.pathname.endsWith('/build.txt')) return;

  const isNav = event.request.mode === 'navigate';
  if (isNav || isShellUrl(url)) {
    /* v75 (Seat 3 re-review): a shell asset stamped with THIS
       worker's own build (?b=v75 under the v75 worker) is
       cache-first. Builds are immutable per stamp, so the cached
       copy is by construction the right bytes; a background
       network refresh keeps the cache honest. This kills the
       serial-stall chain the instrumented gate measured — under
       network-first, a stalled network made the document and
       each parser-blocking asset wait out the full 3.5 s timeout
       IN SERIES (~14 s before app.js could even parse, so no
       splash bound anchored in app.js could ever fire). With
       cache-first assets, app.js parses within ~a second of the
       document on any repeat load, stalled network or not, and
       the 6 s watchdog is a real bound. Assets stamped with a
       NEWER build (a newer document under this older worker —
       the transition case) and unstamped requests keep the
       network-first path below, and the document always does:
       it is the coherence anchor. */
    const stampedBuild = (url.search.match(/[?&]b=(v[0-9]+)/) || [])[1] || null;
    const ownBuild = (CACHE.match(/tsg-biom-shell-(v[0-9]+)/) || [])[1] || null;
    if (!isNav && stampedBuild && ownBuild && stampedBuild === ownBuild) {
      event.respondWith(
        caches.open(CACHE).then((cache) => cache.match(shellKey(url), { ignoreSearch: true })).then((hit) => {
          const refresh = timedShellFetch(event.request).then((res) => {
            if (res && res.ok && shellTypeOk(url, res)) {
              const copy = res.clone();
              caches.open(CACHE).then((cache) => cache.put(shellKey(url), copy)).catch(() => {});
            }
            return res;
          }).catch(() => null);
          return hit || refresh;
        })
      );
      return;
    }
    /* v71: network-first for the document and every shell file.
       v75: the network leg is timed (SHELL_NET_TIMEOUT_MS) — a
       stalled fetch falls back to this version's cache instead
       of hanging the boot. */
    event.respondWith(
      timedShellFetch(event.request).then((res) => {
        if (res && res.ok) {
          if ((isShellUrl(url) || isNav) && shellTypeOk(url, res)) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(shellKey(url), copy)).catch(() => {});
          }
          return res;
        }
        return shellFallback(event.request, isNav);
      }).catch(() => shellFallback(event.request, isNav))
    );
    return;
  }

  /* Anything else same-origin (outside the shell list): the
     previous stale-while-revalidate behaviour, but scoped to
     this version's cache only. */
  event.respondWith(
    caches.open(CACHE).then((cache) => cache.match(event.request)).then((hit) => {
      const network = fetch(event.request).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copy)).catch(() => {});
        }
        return res;
      }).catch(() => hit);
      return hit || network;
    })
  );
});

function timedShellFetch(request) {
  /* fetch with cache:'no-cache' (the v71 rule) raced against
     SHELL_NET_TIMEOUT_MS. The abort keeps a stalled socket from
     lingering; engines without AbortController simply let the
     late answer land unused. */
  return new Promise(function (resolve, reject) {
    var done = false;
    var ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var timer = setTimeout(function () {
      if (done) return; done = true;
      if (ctl) { try { ctl.abort(); } catch (e) {} }
      reject(new Error('shell fetch timed out'));
    }, SHELL_NET_TIMEOUT_MS);
    var init = { cache: 'no-cache' };
    if (ctl) init.signal = ctl.signal;
    fetch(request, init).then(function (res) {
      if (done) return; done = true; clearTimeout(timer); resolve(res);
    }).catch(function (err) {
      if (done) return; done = true; clearTimeout(timer); reject(err);
    });
  });
}

function shellFallback(request, isNav) {
  /* v75 (Seat 1, review finding 3): never answer a request
     stamped with a NEWER build than this worker's own from this
     cache. The cached copy belongs to this build; serving it to
     a newer document would mix shells — app.js would be caught
     by the coherence check, but styles and biometrics have no
     such check. The network leg has already failed or timed
     out, so the stamped request fails instead; the next load
     self-heals. Same-build and older stamps are served as
     before (an older document converges via its own coherence
     reload). */
  var stamped = /[?&]b=(v[0-9]+)/.exec(new URL(request.url).search || '');
  var own = /tsg-biom-shell-(v[0-9]+)/.exec(CACHE);
  if (stamped && own && parseInt(stamped[1].slice(1), 10) > parseInt(own[1].slice(1), 10)) {
    return Promise.resolve(undefined);
  }
  return caches.open(CACHE).then((cache) =>
    cache.match(shellKey(new URL(request.url)), { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      if (isNav) return cache.match(shellKey(new URL('./index.html', self.location.href)), { ignoreSearch: true });
      return hit;
    })
  );
}
