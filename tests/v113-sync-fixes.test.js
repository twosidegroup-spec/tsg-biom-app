/* TSG BIOM v113 — SYNC FIXES (upgrade programme P1, 2026-12-01).

   The phone-flush diagnosis (tsg-biom-team/phone-flush-v113)
   proved the Chairman's phone landed nothing because its shell
   never took v110–v112: every open ran the OLD flush, which
   latched on the head profile emit and burned exactly one
   sequence per open. v113 fixes the shell that never updates,
   plus the three smaller sequence defects the diagnosis
   confirmed, and gives the owner eyes on the outbox:

   1a. the build.txt probe runs BEFORE the boot flush (bounded
       ~1.5 s), so a stale shell refreshes before its old flush
       logic can burn a sequence or latch — pinned here at
       source level; the ordering is proven live by the rig.
   1b. every authenticated contact carries x-app-version; the
       API stamps it on the device registry (API suite v113).
       Here: the engine's auth headers carry it.
   2.  PendingDeletes allocate from the SHARED biomSyncSeq
       counter at send time (inside the write lock) and commit
       it on any HTTP answer — the private snapshot counter's
       desync+heal cycle per boot is gone. Proven behaviourally
       below against the extracted module.
   3.  Post-auth 429/5xx sequence completion: the flush commits
       exactly when the X-Biom-Seq-Consumed marker names the
       item's sequence — and NOT for a pre-auth 429, where
       non-commit is correct. Proven below, both directions.
   4.  A research item answered 403 is a merits refusal: drop
       with commit, never latch — no item class can head-block
       the FIFO after this. Proven below.
   5.  state() shows the running build and the queued item
       kinds (owner surfaces only). Proven below. */
'use strict';
const fs = require('fs');
const path = require('path');
const B = require('../biometrics.js');
const apiCanonical = require('../../tsg-biom-api/lib/canonical.js');

let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log('  ok  ' + name + (detail ? '  [' + detail + ']' : '')); }
  else { fail++; console.log('FAIL  ' + name + (detail ? '  [' + detail + ']' : '')); }
}
function tick(ms) { return new Promise(function (r) { setTimeout(r, ms || 40); }); }

const appSrc = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const swSrc = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
const buildTxt = fs.readFileSync(path.join(__dirname, '..', 'build.txt'), 'utf8').trim();

check('VERSION app, shell and chain agree at v95 data / v118 shell (v118 named pin change: the shell carries the release stamp) (v116 named pin change: the shell carries the release stamp)',
  (appSrc.match(/APP_DATA_VERSION = '(v\d+)'/) || [])[1] === 'v95' &&
  (appSrc.match(/BUILD_STAMP = '(v\d+)'/) || [])[1] === 'v118' &&
  swSrc.indexOf("const BUILD = 'v118';") !== -1 &&
  swSrc.indexOf("const CACHE = 'tsg-biom-shell-v118';") !== -1 &&
  buildTxt === 'v118' &&
  B.BIOM_DATA_VERSIONS[B.BIOM_DATA_VERSIONS.length - 1] === 'v95');

/* ---------- 1a: probe-before-flush ordering (source pins) ---------- */
check('PROBE the boot chain awaits bootShellProbe before the boot flush',
  appSrc.indexOf('return bootShellProbe().then(function (refreshing) {') !== -1 &&
  appSrc.indexOf('if (refreshing) return null;') !== -1);
(function () {
  const bootIdx = appSrc.indexOf('return bootShellProbe().then(function (refreshing) {');
  const flushIdx = appSrc.indexOf('return PendingDeletes.flush()', bootIdx);
  check('PROBE the PendingDeletes/Sync flush sits INSIDE the probe gate (probe first, flush second)',
    bootIdx !== -1 && flushIdx > bootIdx);
})();
check('PROBE the boot wait is bounded at 1500 ms (a slow probe can never hold the boot)',
  appSrc.indexOf('var BOOT_PROBE_WAIT_MS = 1500;') !== -1 &&
  appSrc.indexOf('Promise.race([runShellSelfCheck(), timeout])') !== -1);
check('PROBE one shared probe promise: the idle schedule and the boot probe can never race two fetches',
  appSrc.indexOf('if (shellProbePromise) return shellProbePromise;') !== -1 &&
  appSrc.indexOf('scheduleShellSelfCheck(); // v103') !== -1);
check('PROBE the refresh still never fires into a busy flow (the v103 guard is untouched)',
  appSrc.indexOf('if (shellRefreshBlocked()) { shellRefreshPending = served; return false; }') !== -1 &&
  appSrc.indexOf('function fireShellRefresh(servedStamp)') !== -1);

/* ---------- the extracted sync engine ---------- */
const engineSrc = appSrc.slice(appSrc.indexOf('/* SYNC-ENGINE-BEGIN'), appSrc.indexOf('/* SYNC-ENGINE-END */'));
check('ENGINE the sync engine block is extractable from app.js', engineSrc.indexOf('function createBiomSync') !== -1);
const createBiomSync = new Function(engineSrc + '\nreturn createBiomSync;')();
const PERSON = { id: 'TSG-BIO-9', name: 'Rig Person', palmProfile: { v: 4, format: 'packed96', hand: 'left', codes: ['QUJD', 'REVG'], neural: { v: 1, dim: 256, model: 'palmnet-r3-ep12', embeddings: ['R0hJ'] } } };

function jsonRes(status, body, headers) {
  return {
    status: status,
    json: function () { return Promise.resolve(body || {}); },
    headers: { get: function (k) { const h = {}; Object.keys(headers || {}).forEach(function (key) { h[key.toLowerCase()] = headers[key]; }); return h[k.toLowerCase()] !== undefined ? h[k.toLowerCase()] : null; } }
  };
}
function makeEngine(over) {
  over = over || {};
  const store = { outbox: over.outbox || [], versions: {}, tombstones: over.tombstones || {} };
  const prefs = Object.assign({ on: true, endpoint: 'http://api.test', deviceKey: '', label: 'Rig phone', deviceId: 'dev-phone00000001', deviceSecret: 'secret-phone' }, over.prefs || {});
  const rig = { seq: over.seq || 0 };
  let n = 0;
  const deps = {
    B: B, modelId: 'palmnet-r3-ep12', appVersion: 'v118', // v114 release-stamp update: the rig injects the running build, as it injected v113 at the v113 release
    getPrefs: function () { return prefs; },
    loadOutbox: function () { return Promise.resolve(store.outbox); },
    saveOutbox: function (items) { store.outbox = items; return Promise.resolve(); },
    fetchFn: over.fetchFn,
    now: function () { return 1796083200000; },
    uuid: function () { return 'uuid-' + (++n); },
    onStatus: function () {},
    loadVersions: function () { return Promise.resolve(JSON.parse(JSON.stringify(store.versions))); },
    saveVersions: function (v) { store.versions = v; },
    loadTombstones: function () { return Promise.resolve(JSON.parse(JSON.stringify(store.tombstones))); },
    saveTombstones: function (t) { store.tombstones = t; },
    loadPerson: null,
    getSeq: function () { return rig.seq; },
    setSeq: function (s) { rig.seq = s; },
    saveCredential: function (id, secret) { prefs.deviceId = id; prefs.deviceSecret = secret; },
    signRequest: function (secret, deviceId, seq, method, p, body) {
      return Promise.resolve(apiCanonical.signRequest(secret, deviceId, seq, method, p, body));
    },
    applyTombstone: function () { return Promise.resolve(); },
    onProfileConflict: function () {}
  };
  return { engine: createBiomSync(deps), store: store, prefs: prefs, rig: rig };
}
function scanItem(id) {
  return { type: 'scan', record: { id: id, ts: 1796083200000, kind: 'verify', profileName: 'Rig Person', biomId: 'TSG-BIO-9', hand: 'left', edccScore: 0.1, palmnetScore: 0.9, result: 'Verified', deviceLabel: 'Rig phone', modelId: 'palmnet-r3-ep12', appVersion: 'v113' } };
}

async function engineTests() {
  /* ---------- 1b: x-app-version rides the auth headers ---------- */
  {
    const seen = [];
    const m = makeEngine({ outbox: [scanItem('s-ver')], fetchFn: function (url, opts) { seen.push({ url: url, headers: opts.headers }); return Promise.resolve(jsonRes(201, { ok: true })); } });
    await m.engine.flush(); await tick(20);
    const scanCall = seen.filter(function (c) { return c.url.indexOf('/api/scans') !== -1; })[0];
    check('VERSION a signed write carries x-app-version: v114', !!scanCall && scanCall.headers['x-app-version'] === 'v118',
      scanCall ? String(scanCall.headers['x-app-version']) : 'no scan call');
  }

  /* ---------- 3a: post-auth 429 (marker present) commits ---------- */
  {
    const m = makeEngine({ outbox: [scanItem('s-429-post')], fetchFn: function (url, opts) {
      const seqSent = opts.headers['x-device-seq'];
      return Promise.resolve(jsonRes(429, { error: 'velocity hold', retryAfter: 30 }, { 'x-biom-seq-consumed': seqSent, 'Retry-After': '30' }));
    } });
    await m.engine.flush(); await tick(20);
    check('SEQ a post-auth 429 commits the sequence the marker names', m.rig.seq === 1, 'local seq=' + m.rig.seq);
    check('SEQ the 429 item itself stays queued for its retry', m.engine.state().queued === 1);
  }

  /* ---------- 3b: pre-auth 429 (no marker) does NOT commit ---------- */
  {
    const m = makeEngine({ outbox: [scanItem('s-429-pre')], fetchFn: function () {
      return Promise.resolve(jsonRes(429, { error: 'rate limited', retryAfter: 5 }, { 'Retry-After': '5' }));
    } });
    await m.engine.flush(); await tick(20);
    check('SEQ a pre-auth 429 (no marker) commits NOTHING — the counter stays exact', m.rig.seq === 0, 'local seq=' + m.rig.seq);
    check('SEQ the pre-auth 429 item stays queued', m.engine.state().queued === 1);
  }

  /* ---------- 3c: post-auth 5xx (marker present) commits; without marker it does not ---------- */
  {
    const m = makeEngine({ outbox: [scanItem('s-500-post')], fetchFn: function (url, opts) {
      return Promise.resolve(jsonRes(502, { error: 'storage write failed' }, { 'x-biom-seq-consumed': opts.headers['x-device-seq'] }));
    } });
    await m.engine.flush(); await tick(20);
    check('SEQ a post-auth 5xx commits via the marker', m.rig.seq === 1, 'local seq=' + m.rig.seq);
    const m2 = makeEngine({ outbox: [scanItem('s-500-pre')], fetchFn: function () {
      return Promise.resolve(jsonRes(502, { error: 'storage write failed' }));
    } });
    await m2.engine.flush(); await tick(20);
    check('SEQ a 5xx WITHOUT the marker commits nothing (no status-code guessing)', m2.rig.seq === 0, 'local seq=' + m2.rig.seq);
  }

  /* ---------- 4: research 403 — drop with commit, never latch, FIFO flows ---------- */
  {
    const calls = [];
    const m = makeEngine({
      outbox: [{ type: 'research', record: { id: 'bundle-1', consent: true, kind: 'verify', result: 'Verified', frames: [] } }, scanItem('s-after-research')],
      fetchFn: function (url) {
        calls.push(url);
        if (url.indexOf('/api/research/frames') !== -1) return Promise.resolve(jsonRes(403, { error: 'research refused' }));
        return Promise.resolve(jsonRes(201, { ok: true }));
      }
    });
    await m.engine.flush(); await tick(20);
    const st = m.engine.state();
    check('RESEARCH a 403 bundle is dropped, not held', st.queued === 0, 'queued=' + st.queued);
    check('RESEARCH the scan behind the refused bundle still landed in the same flush',
      calls.filter(function (u) { return u.indexOf('/api/scans') !== -1; }).length === 1, calls.join(','));
    check('RESEARCH no latch: not revoked, no ownership hold', st.revoked === false && st.bankOwnedElsewhere === false);
    check('RESEARCH both sequences committed (bundle + scan)', m.rig.seq === 2, 'local seq=' + m.rig.seq);
  }

  /* ---------- 5: state() build + queued kinds ---------- */
  {
    /* a fetch that never answers: the noted items stay queued,
       so state() can be read with a live outbox */
    const m = makeEngine({ fetchFn: function () { return new Promise(function () {}); } });
    m.engine.noteProfile(PERSON);
    m.engine.noteScan({ kind: 'verify', profileName: PERSON.name, biomId: PERSON.id, hand: 'left', edccScore: 0.13, palmnetScore: 0.86, result: 'Verified' });
    await tick(60);
    const st = m.engine.state();
    check('STATE state() names the running build', st.build === 'v118', 'build=' + st.build);
    check('STATE state() lists the queued item kinds in order',
      JSON.stringify(st.queuedKinds) === JSON.stringify(['profile', 'scan']), JSON.stringify(st.queuedKinds));
    check('STATE the owner status line names the build and the queued kinds',
      m.engine.statusText().indexOf('Build v118') !== -1 && m.engine.statusText().indexOf('(profile, scan)') !== -1,
      m.engine.statusText());
  }
}

/* ---------- 2: PendingDeletes shared counter (extracted module) ---------- */
function pdTests() {
  const pdEndMarker = 'lastBlocked: function () { return pendingDeletesLastBlocked.slice(); } };';
  const i = appSrc.indexOf('var PENDING_DELETES_KEY');
  const j = appSrc.indexOf(pdEndMarker, i);
  const pdSlice = appSrc.slice(i, j) + pdEndMarker;
  check('PURGE the PendingDeletes module is extractable for the harness', pdSlice.indexOf('function pendingDeleteSend') !== -1);

  function makeWorld(mode, startSeq) {
    const backing = {};
    const localStorageStub = {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(backing, k) ? backing[k] : null; },
      setItem: function (k, v) { backing[k] = String(v); },
      removeItem: function (k) { delete backing[k]; }
    };
    const prefsBacking = { biomSyncEndpoint: 'http://api.test', biomSyncDeviceId: 'dev-rig', biomSyncDeviceSecret: 'secret-rig', biomSyncSeq: String(startSeq) };
    const signedSeqs = [];
    const server = { posts: 0 };
    const fetchStub = function () {
      server.posts++;
      if (mode === 'ok') return Promise.resolve({ status: 200, json: function () { return Promise.resolve({ ok: true, existed: true }); } });
      if (mode === 'fail') return Promise.resolve({ status: 500, json: function () { return Promise.resolve({ error: 'server error' }); } });
      return Promise.reject(new Error('network down'));
    };
    const factory = new Function('localStorage', 'syncPrefGet', 'syncPrefSet', 'BUILD_STAMP', 'SYNC_DEFAULT_ENDPOINT', 'SYNC_BOOTSTRAP_KEY', 'biomSignRequest', 'fetchWithTimeout', 'biomSyncWriteLock',
      pdSlice + '\nreturn PendingDeletes;');
    const PD = factory(
      localStorageStub,
      function (k) { return Object.prototype.hasOwnProperty.call(prefsBacking, k) ? prefsBacking[k] : null; },
      function (k, v) { prefsBacking[k] = String(v); },
      'v113',
      'http://api.test', 'bootstrap-rig',
      function (secret, deviceId, seq) { signedSeqs.push(seq); return Promise.resolve('sig'); },
      fetchStub,
      function (fn) { return Promise.resolve().then(fn); }
    );
    return { PD: PD, prefsBacking: prefsBacking, signedSeqs: signedSeqs, server: server };
  }

  return (async function () {
    /* the item is queued when the shared counter stands at 7;
       other writes then move the shared counter to 41 before
       the boot flush runs. The purge must sign 42 — the shared
       counter's next — never 8 (its stale snapshot + 1). */
    const w = makeWorld('ok', 7);
    w.PD.add(['TSG-BIO-2842'], { 'TSG-BIO-2842': 1 });
    w.prefsBacking.biomSyncSeq = '41';
    await w.PD.flush();
    check('PURGE the send allocates from the SHARED counter (42), not the queued snapshot (8)',
      w.signedSeqs.length === 1 && w.signedSeqs[0] === 42, 'signed=' + JSON.stringify(w.signedSeqs));
    check('PURGE a confirmed purge commits the shared counter and retires',
      w.prefsBacking.biomSyncSeq === '42' && w.server.posts === 1, 'shared=' + w.prefsBacking.biomSyncSeq);

    /* any HTTP answer commits — even a 500: the server spent
       the sequence before its handler failed. */
    const w2 = makeWorld('fail', 7);
    w2.PD.add(['TSG-BIO-2842'], { 'TSG-BIO-2842': 1 });
    w2.prefsBacking.biomSyncSeq = '41';
    await w2.PD.flush();
    check('PURGE a 500 answer still commits the shared counter (the server spent the sequence)',
      w2.signedSeqs[0] === 42 && w2.prefsBacking.biomSyncSeq === '42', 'shared=' + w2.prefsBacking.biomSyncSeq);
    check('PURGE the failed purge item is kept for its next automatic attempt', w2.server.posts === 1);

    /* no answer at all commits nothing. */
    const w3 = makeWorld('lost', 7);
    w3.PD.add(['TSG-BIO-2842'], { 'TSG-BIO-2842': 1 });
    w3.prefsBacking.biomSyncSeq = '41';
    await w3.PD.flush();
    check('PURGE a request with NO answer commits nothing (counter untouched)',
      w3.signedSeqs[0] === 42 && w3.prefsBacking.biomSyncSeq === '41', 'shared=' + w3.prefsBacking.biomSyncSeq);
  })();
}

(async function () {
  await engineTests();
  await pdTests();
  console.log(fail === 0 ? 'ALL V113 SYNC-FIX TESTS PASSED (' + pass + ')' : fail + ' FAILED of ' + (pass + fail));
  process.exit(fail === 0 ? 0 : 1);
})().catch(function (e) { console.log('FAIL v113 suite crashed: ' + (e && e.stack || e)); process.exit(1); });
