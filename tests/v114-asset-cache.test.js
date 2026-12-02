/* TSG Biom — v114: service-worker caching of the pinned scan
   assets (upgrade programme 2026-12-01, task C; staged on the
   v113 tree; the v114 integration has since applied the v114
   release stamp, and this design versions itself off BUILD).

   THE CHANGE (sw.js only): vendor/ and models/ requests are
   CACHE-FIRST in a dedicated cache, ASSET_CACHE =
   'tsg-biom-assets-' + BUILD, instead of the v64/v68
   network-only rule. First fetch populates the cache with the
   response bytes as served; later loads are answered from the
   cache with zero network transfer (~30 MB of pinned parts per
   load — see caching/CACHING-RESULTS.md for the measurements).

   WHY IT IS SAFE (the integrity rationale, and what the TAMPER
   section below proves): the service worker is not the trust
   boundary and never was. The bytes are verified AFTER arrival,
   from wherever they arrived, on every load:
   - MediaPipe: MpRuntime in app.js pins each file's byte length
     and SHA-256 in code (MP_EXPECTED_FILES, app.js:5061-5067),
     checks the parts manifest against those pins before any
     part is fetched (app.js:5168-5172), reassembles each file
     from its base64 parts and re-verifies length + SHA-256
     before a Blob URL exists (assembleFile, app.js:5189-5205;
     the length throw at :5198, the hash throw at :5200). Any
     mismatch resolves the runtime to its honest "not ready"
     path — the detector does not run on unverified bytes.
   - PalmNet: the same discipline — program SHA-256 vs the code
     pin (app.js:6022-6023), weights length vs manifest AND pin
     (app.js:6034-6035), weights SHA-256 vs the pin
     (app.js:6037), pins themselves at app.js:5891-5892.
   A tampered CACHE entry therefore fails exactly the check a
   tampered NETWORK response fails. The TAMPER section runs the
   real pinned parts from disk through the runtime's own
   extracted decoder + SHA-256 function and the same
   length/hash comparisons, and shows altered bytes rejected.

   UNTOUCHED, pinned below: the shell keeps its exact v113
   strategy (timed network-first document, own-build cache-first
   stamped assets, per-build shell cache, self-update law);
   build.txt stays network-only; non-GET and cross-origin
   requests are never intercepted; API/data requests never enter
   the asset cache. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const appSrc = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const swSrc = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (extra ? ' — ' + extra : '')); }
}
function sliceBetween(src, a, b) {
  const i = src.indexOf(a); const j = src.indexOf(b, i);
  return i === -1 || j === -1 ? '' : src.slice(i, j);
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

(async function () {

  /* ---------------- source pins: the namespace ---------------- */
  const swBuild = (swSrc.match(/const BUILD = '(v[0-9]+)';/) || [])[1] || null;
  /* RELEASE-STAMP UPDATE (v114 integration, 2026-12-01): written
     when the copy still carried v113; the stamp has been applied. */
  check('BUILD the copy carries the v118 stamp (v118 named pin change: the security round re-stamps) (v116 named pin change: the combined push re-stamps the v114 integration stamp)',
    swBuild === 'v118', String(swBuild));
  check('ASSET the asset cache is a dedicated namespace tied to BUILD (a bump re-names it)',
    swSrc.indexOf("const ASSET_CACHE = 'tsg-biom-assets-" + swBuild + "';") !== -1 &&
    swSrc.indexOf("const CACHE = 'tsg-biom-shell-" + swBuild + "';") !== -1);
  check('ASSET the asset namespace is NOT under the shell prefix (the app.js probe deletes shell-prefixed caches only; the g2 gate budgets the shell alone)',
    'tsg-biom-assets-v118'.indexOf('tsg-biom-shell-') !== 0);
  check('ASSET activate keeps exactly the current shell + asset caches and deletes every other (BUILD-orphaned asset caches are cleaned)',
    swSrc.indexOf('k !== CACHE && k !== ASSET_CACHE') !== -1 &&
    swSrc.indexOf('caches.delete(k)') !== -1);
  check('ASSET the rationale is commented in sw.js (assembly hash-verification is what makes cache-first safe)',
    swSrc.indexOf('MpRuntime verifies every assembled file') !== -1 &&
    swSrc.indexOf('rejected at assembly exactly like a tampered') !== -1);

  /* ---------------- source pins: routing shape ---------------- */
  const assetIdx = swSrc.indexOf("url.pathname.indexOf('/models/') !== -1 || url.pathname.indexOf('/vendor/') !== -1");
  const navIdx = swSrc.indexOf("const isNav = event.request.mode === 'navigate';");
  check('ROUTE the vendor/models branch exists and runs before the shell branch',
    assetIdx !== -1 && navIdx !== -1 && assetIdx < navIdx);
  check('ROUTE the asset branch is cache-first in ASSET_CACHE (match first, fetch on miss, put on OK)',
    (function () {
      const seg = sliceBetween(swSrc, "if (url.pathname.indexOf('/models/') !== -1", "url.pathname.endsWith('/build.txt')");
      return seg.indexOf('caches.open(ASSET_CACHE)') !== -1 &&
        seg.indexOf('cache.match(event.request)') !== -1 &&
        seg.indexOf('if (hit) return hit;') !== -1 &&
        seg.indexOf('cache.put(event.request, copy)') !== -1 &&
        seg.indexOf('res.ok') !== -1;
    })());
  check('ROUTE the method and cross-origin guards still run before any caching (API/data requests untouched)',
    swSrc.indexOf("if (event.request.method !== 'GET') return;") !== -1 &&
    swSrc.indexOf("if (url.origin !== self.location.origin) return;") !== -1 &&
    swSrc.indexOf("if (event.request.method !== 'GET') return;") < assetIdx &&
    swSrc.indexOf("if (url.origin !== self.location.origin) return;") < assetIdx);
  check('ROUTE build.txt stays network-only (the v103 freshness probe can never be answered by a cache)',
    swSrc.indexOf("url.pathname.endsWith('/build.txt')") !== -1);

  /* ---------------- source pins: the shell strategy is the v113 one, unchanged ---------------- */
  check('SHELL the shell cache name, timeout and timed network-first fetch are unchanged',
    swSrc.indexOf("const CACHE = 'tsg-biom-shell-v118';") !== -1 &&
    swSrc.indexOf('const SHELL_NET_TIMEOUT_MS = 3500;') !== -1 &&
    swSrc.indexOf('function timedShellFetch(request)') !== -1 &&
    swSrc.indexOf('function shellFallback(request, isNav)') !== -1 &&
    swSrc.indexOf('function shellTypeOk(url, res)') !== -1);
  check('SHELL the SHELL precache list is unchanged (no asset path smuggled into the shell)',
    (function () {
      const m = swSrc.match(/const SHELL = \[([\s\S]*?)\];/);
      if (!m) return false;
      const entries = [...m[1].matchAll(/'([^']+)'/g)].map(x => x[1]);
      return entries.length === 8 && entries.every(e => e.indexOf('vendor') === -1 && e.indexOf('models') === -1);
    })());

  /* ---------------- behaviour: run the real sw.js ---------------- */
  function FakeResponse(body, ct, ok) {
    this.bodyText = body;
    this.ok = ok !== false;
    this.status = this.ok ? 200 : 404;
    this.headers = { get: function (n) { return String(n).toLowerCase() === 'content-type' ? (ct || null) : null; } };
  }
  FakeResponse.prototype.clone = function () { return new FakeResponse(this.bodyText, this.headers.get('content-type'), this.ok); };

  function makeWorld() {
    const stores = new Map(); // cache name -> Map(key -> FakeResponse)
    function keyOf(req, ignoreSearch) {
      let u = typeof req === 'string' ? req : req.url;
      if (ignoreSearch) u = u.split('?')[0];
      return u;
    }
    function openCache(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name);
      return Promise.resolve({
        match: function (req, opts) { return Promise.resolve(store.get(keyOf(req, !!(opts && opts.ignoreSearch)))); },
        put: function (req, res) { store.set(keyOf(req, false), res); return Promise.resolve(); }
      });
    }
    const world = {
      stores: stores,
      fetchCalls: [],
      network: function () { return Promise.resolve(new FakeResponse('NET', 'text/plain')); },
      listeners: {}
    };
    const selfStub = {
      location: { href: 'https://app.test/', origin: 'https://app.test' },
      addEventListener: function (name, fn) { world.listeners[name] = fn; },
      skipWaiting: function () { return Promise.resolve(); },
      clients: { claim: function () { return Promise.resolve(); } }
    };
    const sandbox = {
      self: selfStub,
      caches: {
        open: openCache,
        keys: function () { return Promise.resolve([...stores.keys()]); },
        delete: function (name) { return Promise.resolve(stores.delete(name)); }
      },
      fetch: function (req) {
        const url = typeof req === 'string' ? new URL(req, selfStub.location.href).href : req.url;
        world.fetchCalls.push(url);
        return world.network(url);
      },
      URL: URL, AbortController: AbortController,
      setTimeout: setTimeout, clearTimeout: clearTimeout, Promise: Promise, console: console
    };
    vm.runInNewContext(swSrc, sandbox, { filename: 'sw.js' });
    world.fire = function (name, request) {
      const ev = {
        request: request,
        _p: null, _w: null,
        respondWith: function (p) { this._p = Promise.resolve(p); },
        waitUntil: function (p) { this._w = Promise.resolve(p); }
      };
      world.listeners[name](ev);
      return ev;
    };
    world.get = function (url, mode) {
      return world.fire('fetch', { url: url, method: 'GET', mode: mode || 'cors' });
    };
    return world;
  }
  function ctFor(url) {
    if (url.endsWith('.js')) return 'text/javascript';
    if (url.endsWith('.css')) return 'text/css';
    if (url.endsWith('.webmanifest')) return 'application/json';
    if (url.endsWith('.png')) return 'image/png';
    return 'text/html';
  }

  /* (a) vendor + models are cache-first in the asset namespace */
  {
    const w = makeWorld();
    w.network = function (url) { return Promise.resolve(new FakeResponse('BYTES:' + url, ctFor(url))); };
    const inst = w.fire('install', null); await inst._w;
    const partUrl = 'https://app.test/vendor/mediapipe-hands-0.4.1675469240/parts/hands.binarypb.b64.part00';
    const r1 = await w.get(partUrl)._p;
    check('BEHAVIOUR (a) a vendor part is fetched from the network on first load and served',
      !!r1 && r1.bodyText === 'BYTES:' + partUrl && w.fetchCalls.filter(u => u === partUrl).length === 1);
    check('BEHAVIOUR (a) the part lands in the ASSET cache and NOT in the shell cache',
      w.stores.has('tsg-biom-assets-v118') && w.stores.get('tsg-biom-assets-v118').has(partUrl) &&
      !(w.stores.get('tsg-biom-shell-v118') || new Map()).has(partUrl));
    w.network = function () { return Promise.reject(new Error('network down')); };
    const r2 = await w.get(partUrl)._p;
    check('BEHAVIOUR (a) a repeat load of the part is answered from the asset cache with the network DOWN (0 bytes re-fetched)',
      !!r2 && r2.bodyText === 'BYTES:' + partUrl && w.fetchCalls.filter(u => u === partUrl).length === 1);
    const modelUrl = 'https://app.test/models/palmnet/weights.b64.part00';
    w.network = function (url) { return Promise.resolve(new FakeResponse('BYTES:' + url, 'text/plain')); };
    const m1 = await w.get(modelUrl)._p;
    w.network = function () { return Promise.reject(new Error('network down')); };
    const m2 = await w.get(modelUrl)._p;
    check('BEHAVIOUR (a) a models/ part is likewise populated once, then cache-first',
      !!m1 && !!m2 && m2.bodyText === 'BYTES:' + modelUrl &&
      w.fetchCalls.filter(u => u === modelUrl).length === 1 &&
      w.stores.get('tsg-biom-assets-v118').has(modelUrl));
    const missUrl = 'https://app.test/models/palmnet/weights.b64.part99';
    w.network = function () { return Promise.resolve(new FakeResponse('nope', 'text/plain', false)); };
    const n1 = await w.get(missUrl)._p;
    const n2 = await w.get(missUrl)._p;
    check('BEHAVIOUR (a) a non-OK asset response is passed through and never cached (the next load retries the network)',
      !!n1 && n1.ok === false && w.fetchCalls.filter(u => u === missUrl).length === 2 &&
      !w.stores.get('tsg-biom-assets-v118').has(missUrl));
  }

  /* (b) the shell keeps its v113 strategy; probes/APIs untouched */
  {
    const w = makeWorld();
    w.network = function (url) { return Promise.resolve(new FakeResponse('INSTALL:' + url, ctFor(url))); };
    const inst = w.fire('install', null); await inst._w;
    w.network = function (url) { return Promise.resolve(new FakeResponse('FRESH:' + url, ctFor(url))); };
    const appJs = await w.get('https://app.test/app.js?b=v118')._p;
    check('BEHAVIOUR (b) an own-build stamped shell asset is still cache-first from the SHELL cache (v75 rule intact)',
      !!appJs && appJs.bodyText.indexOf('INSTALL:') === 0, appJs && appJs.bodyText);
    await sleep(20); // let the v75 background refresh land; it must not change the answer already given
    const nav = await w.get('https://app.test/', 'navigate')._p;
    check('BEHAVIOUR (b) the document still rides network-first (the fresh network body wins over the cached shell)',
      !!nav && nav.bodyText.indexOf('FRESH:') === 0, nav && nav.bodyText);
    const probe = w.get('https://app.test/build.txt');
    check('BEHAVIOUR (b) build.txt is never intercepted (no respondWith — the freshness probe reaches the network)',
      probe._p === null);
    const api = w.get('https://tsg-biom-api.vercel.app/api/profiles?summary=1');
    check('BEHAVIOUR (b) a cross-origin API request is never intercepted',
      api._p === null);
    const post = w.fire('fetch', { url: 'https://app.test/vendor/mediapipe-hands-0.4.1675469240/parts/x', method: 'POST', mode: 'cors' });
    check('BEHAVIOUR (b) a non-GET request to an asset path is never intercepted',
      post._p === null);
  }

  /* (c) BUILD-namespacing + activate cleanup, behaviourally */
  {
    const w = makeWorld();
    for (const name of ['tsg-biom-shell-v118', 'tsg-biom-assets-v118', 'tsg-biom-shell-v100', 'tsg-biom-assets-v100', 'some-other-cache']) {
      await w.stores.set(name, new Map());
    }
    const act = w.fire('activate', null); await act._w;
    const keys = [...w.stores.keys()].sort();
    check('BEHAVIOUR (c) activate deletes the orphaned v100 shell AND asset caches (and any other), keeping exactly this build\'s two',
      JSON.stringify(keys) === JSON.stringify(['tsg-biom-assets-v118', 'tsg-biom-shell-v118']),
      JSON.stringify(keys));
  }

  /* ---------------- (d) TAMPER: the assembly check rejects altered bytes ----------------
     The functions below are EXTRACTED from app.js, not rewritten:
     the chunked base64 decoder and the SHA-256 hex function are
     sliced out of the app source and run as-is. The comparison
     steps replicate MpRuntime.assembleFile (app.js:5197-5201)
     line for line — same length throw, same hash throw — because
     assembleFile itself is welded to fetch/Blob URLs; this is
     the strongest level the suite style allows, and the checks
     it exercises (decoder, digest, pins, comparisons) are the
     runtime's own. */
  const mpPinsStart = appSrc.indexOf('var MP_EXPECTED_FILES = [') + 'var MP_EXPECTED_FILES = ['.length;
  const mpPinsSrc = appSrc.slice(mpPinsStart, appSrc.indexOf('];', mpPinsStart));
  const MP_EXPECTED_FILES = new Function('return [' + mpPinsSrc + '];')();
  const mpFnsSrc = sliceBetween(appSrc, 'var MP_B64_TABLE = null;', 'var MpRuntime = {');
  const mpFns = new Function('crypto', 'setTimeout', mpFnsSrc +
    '\nreturn { dec: mpB64ToBytesChunked, sha: mpSha256Hex };')(globalThis.crypto, setTimeout);
  check('TAMPER the pinned MediaPipe set extracts from app.js (5 files, app.js:5061-5067)',
    Array.isArray(MP_EXPECTED_FILES) && MP_EXPECTED_FILES.length === 5 &&
    MP_EXPECTED_FILES.every(f => /^[0-9a-f]{64}$/.test(f.sha256) && f.bytes > 0));
  check('TAMPER the runtime decoder + SHA-256 function extract from app.js (mpB64ToBytesChunked / mpSha256Hex)',
    mpFnsSrc.indexOf('function mpB64ToBytesChunked') !== -1 && mpFnsSrc.indexOf('function mpSha256Hex') !== -1 &&
    typeof mpFns.dec === 'function' && typeof mpFns.sha === 'function');

  function verifyAssembledMp(exp, bytes) {
    /* app.js:5198 and app.js:5200, verbatim in effect. */
    if (bytes.length !== exp.bytes) throw new Error('detector file size mismatch (' + exp.name + ': ' + bytes.length + ' != ' + exp.bytes + ')');
    return mpFns.sha(bytes).then(function (hex) {
      if (hex !== exp.sha256) throw new Error('detector file hash mismatch (' + exp.name + ')');
      return hex;
    });
  }
  const partsDir = path.join(root, 'vendor', 'mediapipe-hands-0.4.1675469240', 'parts');
  const mpMan = JSON.parse(fs.readFileSync(path.join(partsDir, 'manifest.json'), 'utf8'));
  const binExp = MP_EXPECTED_FILES.find(f => f.name === 'hands.binarypb');
  const binMan = mpMan.files.find(f => f.name === 'hands.binarypb');
  const binText = binMan.parts.map(p => fs.readFileSync(path.join(partsDir, p), 'utf8')).join('').replace(/\s+/g, '');
  {
    const good = await mpFns.dec(binText);
    let okHex = null, okErr = null;
    try { okHex = await verifyAssembledMp(binExp, good); } catch (e) { okErr = e; }
    check('TAMPER positive control: the real pinned part assembles and PASSES the runtime verification',
      !!okHex && okHex === binExp.sha256 && !okErr, okErr && okErr.message);
    /* Tamper 1: one flipped base64 character — exactly what a
       corrupted or swapped cache entry would hand assembly. */
    const flipped = (binText.charAt(0) === 'A' ? 'B' : 'A') + binText.slice(1);
    const badBytes = await mpFns.dec(flipped);
    let t1 = null;
    try { await verifyAssembledMp(binExp, badBytes); } catch (e) { t1 = e; }
    check('TAMPER a cached part with ONE altered character is rejected at assembly (hash mismatch, same length)',
      badBytes.length === binExp.bytes && !!t1 && t1.message === 'detector file hash mismatch (hands.binarypb)',
      t1 && t1.message);
    /* Tamper 2: one flipped byte after decode. */
    const bad2 = Uint8Array.from(good); bad2[10] = bad2[10] ^ 0xff;
    let t2 = null;
    try { await verifyAssembledMp(binExp, bad2); } catch (e) { t2 = e; }
    check('TAMPER a cached part with ONE altered byte is rejected at assembly (hash mismatch)',
      !!t2 && t2.message === 'detector file hash mismatch (hands.binarypb)', t2 && t2.message);
    /* Tamper 3: a truncated cached part fails the length pin first. */
    const trunc = await mpFns.dec(binText.slice(0, binText.length - 4));
    let t3 = null;
    try { await verifyAssembledMp(binExp, trunc); } catch (e) { t3 = e; }
    check('TAMPER a truncated cached part is rejected at assembly (size mismatch, app.js:5198)',
      !!t3 && t3.message.indexOf('detector file size mismatch (hands.binarypb') === 0, t3 && t3.message);
  }
  /* PalmNet side: the weights pin (app.js:5891-5892) and the
     fetchModelContainer comparisons (length app.js:6034-6035,
     hash app.js:6037), run over the real model parts. */
  {
    const pnSha = (appSrc.match(/PALMNET_EXPECTED_SHA256 = '([0-9a-f]{64})'/) || [])[1];
    const pnBytes = parseInt((appSrc.match(/PALMNET_EXPECTED_BYTES = ([0-9]+)/) || [])[1], 10);
    const modelDir = path.join(root, 'models', 'palmnet');
    const man = JSON.parse(fs.readFileSync(path.join(modelDir, 'manifest.json'), 'utf8'));
    const b64 = man.parts.map(p => fs.readFileSync(path.join(modelDir, p), 'utf8')).join('');
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const hex = await mpFns.sha(bytes);
    check('TAMPER positive control: the real PalmNet weights pass the pin check (length + SHA-256, app.js:6034-6037)',
      bytes.length === pnBytes && bytes.length === man.weightsBytes && hex === pnSha && hex === man.weightsSha256);
    const bad = Uint8Array.from(bytes); bad[12345] = bad[12345] ^ 0xff;
    const badHex = await mpFns.sha(bad);
    check('TAMPER PalmNet weights with ONE altered byte fail the pinned SHA-256 (the app.js:6037 check throws "model hash mismatch")',
      bad.length === pnBytes && badHex !== pnSha);
  }

  console.log(fail === 0 ? 'ALL V114 ASSET-CACHE TESTS PASSED (' + pass + ')' : fail + ' V114 TEST(S) FAILED, ' + pass + ' passed');
  process.exit(fail === 0 ? 0 : 1);
})().catch(function (e) { console.log('FAIL v114 suite crashed: ' + (e && e.stack || e)); process.exit(1); });
