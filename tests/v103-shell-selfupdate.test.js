/* TSG Biom — v103 regression: the frozen-shell escape, the
   purge readback retirement, and build visibility.

   THE FREEZE (the Chairman's phone, 2026-11-30): three
   consecutive pushes (v100, v101, v102) never reached his
   phone. Server readouts across four boots showed the same
   signature — device-registry writes and the TSG-BIO-2842
   purge re-firing, but never a v102 self-heal emit and never
   a v102 entry-failure record — because the phone was still
   running a pre-v102 shell. The mechanism, with file
   evidence: sw.js was byte-identical across all three pushes
   (it appeared in none of their path lists; its mtime in the
   tree is 2026-11-28), so the browser's service-worker update
   check never found a new worker. Its cache name was frozen
   at 'tsg-biom-shell-v95', so activate never purged anything.
   index.html stamps its shell assets '?b=v95', which that
   worker reads as its OWN immutable build and serves
   cache-first, racing only a background refresh against a
   3.5 s abort — a race a 765 KB app.js on a weak link keeps
   losing. And the document/app coherence check compared the
   meta stamp 'v95' against APP_DATA_VERSION 'v95': every
   build self-certifies as the same build, so no layer could
   even see the freeze. vercel.json was NOT the cause (it
   serves /sw.js with max-age=0, must-revalidate, and the app
   registers with updateViaCache 'none').

   THE ESCAPE (this suite's pins):
   1. sw.js carries a per-release BUILD stamp and derives its
      cache name from it. New bytes -> the browser installs a
      new worker on the next open -> it precaches the fresh
      shell, skips waiting, deletes the old shell caches on
      activate and claims the page; the ?b=v95 asset stamps no
      longer match the worker's build, so the cache-first trap
      disengages and the shell rides network-first again. The
      old app.js's own controllerchange delivery completes
      the hand-over with its one guarded reload.
   2. app.js probes build.txt on idle after the first screen:
      on a stamp mismatch it performs exactly one hard refresh
      for that served stamp (attempt persisted first, shell
      caches only — IndexedDB never touched), deferred while
      a scan / money / enrol / topup flow is busy and delivered
      at the flow's settle point or the next boot.
   3. APP_DATA_VERSION stays 'v95' (data migration is keyed
      to it); the sync wiring now stamps records with
      BUILD_STAMP, which the API whitelists as appVersion —
      a server readout can finally name a phone's build.

   PURGE READBACK: the 2842 purge EXECUTED server-side at
   05:15, 05:20, 10:38 and 11:13 (admin-log entries with
   removed counts; the handler returns 200 only after
   execution) yet the phone's item fired again every boot —
   retirement depended on that one 200 response being
   processed, and the sender kept no evidence of its own
   attempts. The sender now persists attempts + lastHttpStatus
   per item, and the sync pull's tail reconciles: an item
   whose ID the fetched summary proves absent (and which no
   local bank holds) retires from the server's own state.
   A genuinely failed purge (ID still on the server) is
   untouched and keeps retrying. Behaviour proven below.

   Everything is automatic and silent (the Chairman's law,
   2026-11-30 11:22): no update UI, no prompt, no customer
   step anywhere in this round. */
'use strict';
const fs = require('fs');
const path = require('path');
const B = require(path.join(__dirname, '..', 'biometrics.js'));
const root = path.join(__dirname, '..');
const appSrc = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const swSrc = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const htmlSrc = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const buildTxt = fs.readFileSync(path.join(root, 'build.txt'), 'utf8');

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
function jsonRes(status, body) {
  return { status: status, json: function () { return Promise.resolve(body || {}); }, headers: { get: function () { return null; } } };
}

(async function () {

  /* ---------------- the release stamp, in three places ---------------- */
  const swBuild = (swSrc.match(/const BUILD = '(v[0-9]+)';/) || [])[1] || null;
  const appBuild = (appSrc.match(/var BUILD_STAMP = '(v[0-9]+)';/) || [])[1] || null;
  check('STAMP sw.js carries a per-release BUILD stamp', !!swBuild, String(swBuild));
  check('STAMP app.js BUILD_STAMP equals the sw.js BUILD and build.txt (the three move together)',
    !!appBuild && appBuild === swBuild && buildTxt.trim() === swBuild,
    'sw=' + swBuild + ' app=' + appBuild + ' txt=' + buildTxt.trim());
  check('STAMP the release stamp has moved off the frozen data version',
    swBuild !== 'v95' && swBuild !== null);
  check('STAMP the cache name carries the release stamp (a new release starts an empty cache)',
    swSrc.indexOf("const CACHE = 'tsg-biom-shell-" + swBuild + "';") !== -1 &&
    swSrc.indexOf('tsg-biom-shell-v95') === -1);
  check('STAMP APP_DATA_VERSION stays v95 (data migration is keyed to it) and the meta pair is untouched',
    (appSrc.match(/APP_DATA_VERSION = '(v[0-9]+)'/) || [])[1] === 'v95' &&
    htmlSrc.indexOf('<meta name="biom-build" content="v95">') !== -1);

  /* ---------------- the SW-level escape ---------------- */
  check('SW the new worker skips waiting and claims the page on activate',
    swSrc.indexOf('self.skipWaiting()') !== -1 && swSrc.indexOf('self.clients.claim()') !== -1);
  check('SW activate deletes every cache that is not the current build\'s',
    swSrc.indexOf('keys.filter((k) => k !== CACHE)') !== -1 || swSrc.indexOf('k !== CACHE') !== -1);
  check('SW build.txt is network-only (the freshness probe can never be answered by a cache)',
    swSrc.indexOf("url.pathname.endsWith('/build.txt')") !== -1);
  check('SW the document still rides timed network-first (a frozen shell cannot persist through it)',
    swSrc.indexOf('SHELL_NET_TIMEOUT_MS') !== -1 && swSrc.indexOf('timedShellFetch') !== -1);

  /* ---------------- build visibility ---------------- */
  check('VISIBILITY the sync wiring stamps records with the real release stamp',
    appSrc.indexOf('appVersion: BUILD_STAMP') !== -1 &&
    appSrc.indexOf('appVersion: APP_DATA_VERSION') === -1);

  /* ---------------- the app.js probe: safety pins ---------------- */
  const probeSrc = sliceBetween(appSrc, 'Shell self-update probe (v103)', "if ('serviceWorker' in navigator)");
  check('PROBE the probe block is present and extractable', probeSrc.length > 500);
  check('PROBE the probe reads build.txt cache-busted and no-store, bounded by the shared timeout helper',
    probeSrc.indexOf("fetchWithTimeout('build.txt?_sb=' + Date.now(), { cache: 'no-store' }, 8000)") !== -1);
  check('PROBE the attempt for a served stamp is persisted before the refresh fires (never loops)',
    probeSrc.indexOf("localStorage.getItem('biomShellRefresh:' + served)") !== -1 &&
    probeSrc.indexOf("localStorage.setItem('biomShellRefresh:' + servedStamp, String(Date.now()))") !== -1 &&
    probeSrc.indexOf('if (attempted) return false;') !== -1);
  check('PROBE the refresh deletes ONLY shell caches (tsg-biom-shell- prefix) and never touches IndexedDB',
    probeSrc.indexOf("k.indexOf('tsg-biom-shell-') === 0") !== -1 &&
    probeSrc.indexOf('indexedDB') === -1 && probeSrc.indexOf('DB.clearAll') === -1 && probeSrc.indexOf('DB.') === -1);
  check('PROBE a busy flow defers the refresh to the settle delivery or the next boot',
    probeSrc.indexOf('function shellRefreshBlocked()') !== -1 &&
    probeSrc.indexOf('if (shellRefreshBlocked()) { shellRefreshPending = served; return false; }') !== -1 &&
    appSrc.indexOf('if (shellRefreshPending && !shellRefreshBlocked()) fireShellRefresh(shellRefreshPending);') !== -1);
  check('PROBE the refresh spends the shared boot-reload guard (no stacked second reload for one upgrade)',
    probeSrc.indexOf('bootReloadSpent(newestBuild(servedStamp, bootReloadKey))') !== -1);
  check('PROBE the check is scheduled from the first-screen drop, on idle time (boot never waits on it)',
    appSrc.indexOf('scheduleShellSelfCheck(); // v103') !== -1 &&
    probeSrc.indexOf('requestIdleCallback') !== -1);

  /* ---------------- PendingDeletes: behaviour ---------------- */
  const pdEndMarker = 'lastBlocked: function () { return pendingDeletesLastBlocked.slice(); } };';
  const pdSlice = sliceBetween(appSrc, 'var PENDING_DELETES_KEY', pdEndMarker) + pdEndMarker;
  check('PURGE the PendingDeletes module is extractable for the harness', pdSlice.indexOf('function pendingDeleteSend') !== -1 && pdSlice.indexOf('function pendingDeletesReconcile') !== -1);
  function makePurgeWorld(mode) {
    const backing = {};
    const localStorageStub = {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(backing, k) ? backing[k] : null; },
      setItem: function (k, v) { backing[k] = String(v); },
      removeItem: function (k) { delete backing[k]; }
    };
    const server = { posts: 0, executed: 0, profileGone: false };
    const fetchStub = function () {
      server.posts++;
      if (mode === 'ok') { server.executed++; server.profileGone = true; return Promise.resolve({ status: 200, json: function () { return Promise.resolve({ ok: true, existed: true }); } }); }
      if (mode === 'lost') { server.executed++; server.profileGone = true; return Promise.reject(new Error('response lost after execution')); }
      return Promise.resolve({ status: 500, json: function () { return Promise.resolve({ error: 'server error' }); } });
    };
    /* v108: pendingDeletesFlush now runs inside the app's
       cross-context write lock — the factory gains it as an
       environment dep (a pass-through here; the lock itself is
       the wiring's, proven in the v108 suite + rig).
       v113: purge sends allocate from the SHARED biomSyncSeq
       counter and stamp x-app-version — the factory gains
       syncPrefSet (backed by the same mutable prefs map the
       getter reads, so the shared counter really moves) and
       BUILD_STAMP as environment deps. */
    const prefsBacking = { biomSyncEndpoint: 'http://api.test', biomSyncDeviceId: 'dev-rig', biomSyncDeviceSecret: 'secret-rig', biomSyncSeq: '7' };
    const factory = new Function('localStorage', 'syncPrefGet', 'syncPrefSet', 'BUILD_STAMP', 'SYNC_DEFAULT_ENDPOINT', 'SYNC_BOOTSTRAP_KEY', 'biomSignRequest', 'fetchWithTimeout', 'biomSyncWriteLock',
      pdSlice + '\nreturn PendingDeletes;');
    const PD = factory(
      localStorageStub,
      function (k) { return Object.prototype.hasOwnProperty.call(prefsBacking, k) ? prefsBacking[k] : null; },
      function (k, v) { prefsBacking[k] = String(v); },
      'v113',
      'http://api.test', 'bootstrap-rig',
      function () { return Promise.resolve('sig'); },
      fetchStub,
      function (fn) { return Promise.resolve().then(fn); }
    );
    const read = function () {
      const raw = localStorageStub.getItem('biomPendingDeletesV1');
      return raw ? JSON.parse(raw) : null;
    };
    return { PD, server, read };
  }

  // S1: a processed 200 retires the item; later boots fire nothing.
  {
    const w = makePurgeWorld('ok');
    w.PD.add(['TSG-BIO-2842'], { 'TSG-BIO-2842': 1 });
    await w.PD.flush();
    const afterFirst = w.read();
    await w.PD.flush();
    check('PURGE S1 a processed 200 retires the item and later boots fire nothing for the ID',
      w.server.posts === 1 && (afterFirst === null || afterFirst.items.length === 0),
      'posts=' + w.server.posts + ' rec=' + JSON.stringify(afterFirst));
  }
  // S2: the Chairman's case — executed server-side, response lost; the readback retires it with no second POST.
  {
    const w = makePurgeWorld('lost');
    w.PD.add(['TSG-BIO-2842'], { 'TSG-BIO-2842': 1 });
    await w.PD.flush();
    const kept = w.read();
    const item = kept && kept.items[0];
    const retired = await w.PD.reconcile({}, {});
    await w.PD.flush();
    check('PURGE S2 a lost 200 keeps the item that boot, stamped with its attempt (attempts=1, no status seen)',
      !!item && item.attempts === 1 && item.lastHttpStatus === undefined && w.server.executed === 1,
      JSON.stringify(item));
    check('PURGE S2 the pull readback retires it from the server\'s own state — total purge POSTs stay 1',
      retired === 1 && w.server.posts === 1 && (w.read() === null || w.read().items.length === 0),
      'retired=' + retired + ' posts=' + w.server.posts);
  }
  // S3: a genuinely failed purge (500, ID still on the server) is NOT retired and keeps retrying.
  {
    const w = makePurgeWorld('fail');
    w.PD.add(['TSG-BIO-2842'], { 'TSG-BIO-2842': 1 });
    await w.PD.flush();
    const retired = await w.PD.reconcile({ 'TSG-BIO-2842': { biomId: 'TSG-BIO-2842', version: 2, deleted: false } }, {});
    await w.PD.flush();
    check('PURGE S3 a failed purge whose ID still stands on the server is kept and re-sent',
      retired === 0 && w.server.posts === 2 && !!w.read() && w.read().items.length === 1,
      'retired=' + retired + ' posts=' + w.server.posts);
  }
  // S4: a live local bank under the ID blocks readback retirement.
  {
    const w = makePurgeWorld('lost');
    w.PD.add(['TSG-BIO-2842'], { 'TSG-BIO-2842': 1 });
    await w.PD.flush();
    const retired = await w.PD.reconcile({}, { 'TSG-BIO-2842': true });
    check('PURGE S4 a bank this device still holds locally is never retired by the readback',
      retired === 0 && !!w.read() && w.read().items.length === 1, 'retired=' + retired);
  }
  // S5: an item never yet sent is not retired by the readback.
  {
    const w = makePurgeWorld('ok');
    w.PD.add(['TSG-BIO-2842'], { 'TSG-BIO-2842': 1 });
    const retired = await w.PD.reconcile({}, {});
    check('PURGE S5 an item whose purge was never dispatched keeps its flush (no premature retirement)',
      retired === 0 && !!w.read() && w.read().items.length === 1, 'retired=' + retired);
  }

  /* ---------------- the engine fires the readback at the pull tail ---------------- */
  check('PURGE WIRING the pull tail invokes the optional purgeReconcile dep with the summary',
    appSrc.indexOf('if (deps.purgeReconcile) { try { await deps.purgeReconcile(rowById); } catch (e) {} }') !== -1 &&
    appSrc.indexOf('purgeReconcile: function (rowById)') !== -1 &&
    appSrc.indexOf('PendingDeletes.reconcile(rowById, local)') !== -1);
  {
    const engineSrc = appSrc.slice(appSrc.indexOf('/* SYNC-ENGINE-BEGIN'), appSrc.indexOf('/* SYNC-ENGINE-END */'));
    const createBiomSync = new Function(engineSrc + '\nreturn createBiomSync;')();
    const PERSON = { id: 'TSG-BIO-2841', name: 'Sajid', palmProfile: { v: 4, format: 'packed96', hand: 'left', codes: ['QUJD'], neural: { v: 1, dim: 256, model: 'palmnet-r3-ep12', embeddings: ['R0hJ'] } } };
    const seen = [];
    const engine = createBiomSync({
      B: B, modelId: 'palmnet-r3-ep12', appVersion: 'test',
      getPrefs: function () { return { on: true, endpoint: 'http://api.test', deviceKey: 'bootstrap-key', deviceId: 'dev-1', deviceSecret: 'secret-1', label: 'Chairman phone' }; },
      loadOutbox: function () { return Promise.resolve([]); },
      saveOutbox: function () { return Promise.resolve(); },
      loadVersions: function () { return Promise.resolve({ 'TSG-BIO-2841': 3 }); },
      saveVersions: function () {},
      loadTombstones: function () { return Promise.resolve({}); },
      saveTombstones: function () {},
      loadBlockedIds: function () { return Promise.resolve({}); },
      saveBlockedIds: function () {},
      loadPerson: function () { return Promise.resolve(PERSON); },
      applyTombstone: function () { return Promise.resolve(); },
      loadLocalPeople: function () { return Promise.resolve([PERSON]); },
      purgePending: function () { return false; },
      purgeReconcile: function (rowById) { seen.push(Object.keys(rowById || {})); return Promise.resolve(0); },
      fetchFn: function (url) {
        if (url.indexOf('/api/profiles?summary=1') !== -1) return Promise.resolve(jsonRes(200, { profiles: [{ biomId: 'TSG-BIO-2841', version: 3, deleted: false }] }));
        return Promise.resolve(jsonRes(200, {}));
      },
      now: function () { return 1796010000000; },
      uuid: function () { return 'uuid-v103'; },
      onStatus: function () {},
      getSeq: function () { return 0; },
      setSeq: function () {},
      saveCredential: function () {},
      signRequest: function () { return Promise.resolve('sig'); }
    });
    await engine.revive();
    await engine.pull();
    await sleep(50);
    check('PURGE ENGINE a successful pull hands its summary to the purge readback exactly once',
      seen.length === 1 && seen[0].indexOf('TSG-BIO-2841') !== -1, JSON.stringify(seen));
  }

  console.log(fail === 0 ? 'ALL V103 SHELL SELF-UPDATE TESTS PASSED (' + pass + ')' : fail + ' V103 TEST(S) FAILED, ' + pass + ' passed');
  process.exit(fail === 0 ? 0 : 1);
})().catch(function (e) { console.log('FAIL v103 suite crashed: ' + (e && e.stack || e)); process.exit(1); });
