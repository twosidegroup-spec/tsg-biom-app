/* TSG BIOM v108 — DEVICE IDENTITY STABILITY (the Chairman's
   question, 2026-11-30 17:21: "I made the account on the
   laptop, opened the updated link, entered the same wallet —
   why does the backend show a different profile?").

   Diagnosis (data repo + shipped v107 code): in his v107
   laptop session the profile POST's server-side handling held
   ~22 s (GitHub-backed storage: three commits). The API
   consumes a device sequence when a request ARRIVES; the app
   commits its local counter when the RESPONSE returns. Two
   live contexts of the app on the one laptop (the tab open
   since 15:42 and the fresh tab from the link, or the two
   page generations around the in-session self-update reload)
   share ONE localStorage sequence counter — a signed request
   from the second context inside that window desynced the
   counter, and the pre-v108 recovery for a desync was a FRESH
   CREDENTIAL, full stop. It fired twice (17:16:42, 17:17:04).
   The two scans, captured under the laptop credential, sat in
   the shared outbox across both replacements and were
   delivered under the final credential — the API stamps
   writerDeviceId at delivery, so the switch was silent.

   v108, proven here against the extracted engine:
   (a) a desync heals by ADOPTING the server's sequence from
       GET /api/devices/me under the SAME credential — no
       re-registration, the item lands, identity unchanged;
   (b) only a credential the server no longer knows (me 401)
       re-registers, and that issuance carries reason
       'seq-desync' + supersedesDeviceId;
   (c) a first registration carries reason 'no-credential';
   (d) scan records are stamped capturedUnderDeviceId at note
       time, so capture identity survives any later delivery;
   (e) a 409-born revival re-emit refused on ownership grounds
       is dropped WITHOUT latching (its revival already
       happened under another credential — the field session's
       17:17:39 + 17:19:39 stuck retries), and the flush
       continues to later items;
   (f) a first-time profile write's ownership 403 keeps the
       v99 latch's protective contract (flag set, never called
       a revocation, item kept queued, no retry storm) —
       v110 re-pins the mechanism: the item PARKS instead of
       head-blocking the flush (see the v110 suite);
   (g) the flush runs inside the wiring's cross-context write
       lock when one is provided, and works without it.

   All numbers here are RIG numbers; the phone is the verdict. */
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
function deepEq(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function tick(ms) { return new Promise(function (r) { setTimeout(r, ms || 30); }); }

const appSrc = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const swSrc = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');

check('VERSION app, shell and chain agree at v95 data / v118 shell (v118 named pin change: the shell carries the release stamp) (v116 named pin change: the shell carries the release stamp)',
  (appSrc.match(/APP_DATA_VERSION = '(v\d+)'/) || [])[1] === 'v95' &&
  (appSrc.match(/BUILD_STAMP = '(v\d+)'/) || [])[1] === 'v118' &&
  swSrc.indexOf('tsg-biom-shell-v118') !== -1 &&
  B.BIOM_DATA_VERSIONS[B.BIOM_DATA_VERSIONS.length - 1] === 'v95');

const engineSrc = appSrc.slice(appSrc.indexOf('/* SYNC-ENGINE-BEGIN'), appSrc.indexOf('/* SYNC-ENGINE-END */'));
check('ENGINE the sync engine block is extractable from app.js', engineSrc.indexOf('function createBiomSync') !== -1);
const createBiomSync = new Function(engineSrc + '\nreturn createBiomSync;')();
const PERSON = { id: 'TSG-BIO-9', name: 'Rig Person', palmProfile: { v: 4, format: 'packed96', hand: 'right', codes: ['QUJD', 'REVG'], neural: { v: 1, dim: 256, model: 'palmnet-r3-ep12', embeddings: ['R0hJ'] } } };

function jsonRes(status, body, headers) {
  return {
    status: status,
    json: function () { return Promise.resolve(body || {}); },
    headers: { get: function (k) { return headers && headers[k] !== undefined ? headers[k] : null; } }
  };
}
function makeEngine(over) {
  over = over || {};
  const store = { outbox: [], versions: {}, tombstones: {} };
  const prefs = Object.assign({ on: true, endpoint: 'http://api.test', deviceKey: 'shared-key-1', label: 'Rig phone' }, over.prefs || {});
  const rig = { seq: 0, conflicts: [], tombstoned: [], lockCalls: 0 };
  let n = 0;
  const deps = {
    B: B, modelId: 'palmnet-r3-ep12', appVersion: 'v108',
    getPrefs: function () { return prefs; },
    loadOutbox: function () { return Promise.resolve(store.outbox); },
    saveOutbox: function (items) { store.outbox = items; return Promise.resolve(); },
    fetchFn: over.fetchFn,
    now: function () { return 1796037400000; },
    uuid: function () { return 'uuid-' + (++n); },
    onStatus: function () {},
    loadVersions: function () { return Promise.resolve(JSON.parse(JSON.stringify(store.versions))); },
    saveVersions: function (v) { store.versions = v; },
    loadTombstones: function () { return Promise.resolve(JSON.parse(JSON.stringify(store.tombstones))); },
    saveTombstones: function (m) { store.tombstones = m; },
    loadPerson: over.loadPerson || null,
    getSeq: function () { return rig.seq; },
    setSeq: function (s) { rig.seq = s; },
    saveCredential: function (id, secret) { prefs.deviceId = id; prefs.deviceSecret = secret; },
    signRequest: function (secret, deviceId, seq, method, p, body) {
      return Promise.resolve(apiCanonical.signRequest(secret, deviceId, seq, method, p, body));
    },
    applyTombstone: function () { return Promise.resolve(); },
    onProfileConflict: function (biomId, body) { rig.conflicts.push({ biomId: biomId, body: body }); }
  };
  if (over.withLock) {
    deps.withWriteLock = function (fn) { rig.lockCalls++; return Promise.resolve().then(fn); };
  }
  return { engine: createBiomSync(deps), store: store, prefs: prefs, rig: rig };
}

async function engineTests() {
  /* (a) desync → adoption under the SAME credential */
  const callsA = [];
  let stageA = 0;
  let m = makeEngine({
    prefs: { deviceId: 'dev-laptop000001', deviceSecret: 'secret-lap', deviceKey: 'shared-key-1' },
    fetchFn: function (url, opts) {
      callsA.push({ url: url, body: opts && opts.body ? JSON.parse(opts.body) : null, headers: opts && opts.headers });
      if (url.endsWith('/api/devices/me')) return Promise.resolve(jsonRes(200, { ok: true, deviceId: 'dev-laptop000001', revoked: false, lastSeq: 4 }));
      if (url.endsWith('/api/devices')) return Promise.resolve(jsonRes(201, { deviceId: 'dev-shouldnotexist', deviceKey: 'x' }));
      stageA++;
      if (stageA === 1) return Promise.resolve(jsonRes(401, { error: 'request sequence out of step', code: 'SEQ_DESYNC' }));
      return Promise.resolve(jsonRes(201, { ok: true }));
    }
  });
  m.engine.noteScan({ kind: 'verify', profileName: 'Rig Person', biomId: 'TSG-BIO-9', hand: 'right', edccScore: 0.14, palmnetScore: 0.86, result: 'Verified' });
  await tick();
  await m.engine.flush();
  check('ADOPT a desync heals by adoption — me-read between the two scan attempts, NO re-registration',
    deepEq(callsA.map(function (c) { return c.url.split('/api/')[1]; }), ['scans', 'devices/me', 'scans']),
    callsA.map(function (c) { return c.url.split('/api/')[1]; }).join(','));
  check('ADOPT the credential is UNCHANGED and the item landed',
    m.prefs.deviceId === 'dev-laptop000001' && m.engine.state().queued === 0);
  check('ADOPT the retry signed the adopted sequence + 1 (5) and committed it',
    callsA[2].headers['x-device-seq'] === '5' && m.rig.seq === 5, 'seq header ' + (callsA[2].headers || {})['x-device-seq']);
  check('ADOPT no desync latch remains', m.engine.state().seqDesync === false);

  /* (b) desync + /me 401 (true loss) → reissue WITH provenance */
  const callsB = [];
  let stageB = 0;
  m = makeEngine({
    prefs: { deviceId: 'dev-lost00000001', deviceSecret: 'secret-lost', deviceKey: 'shared-key-1' },
    fetchFn: function (url, opts) {
      callsB.push({ url: url, body: opts && opts.body ? JSON.parse(opts.body) : null, headers: opts && opts.headers });
      if (url.endsWith('/api/devices/me')) return Promise.resolve(jsonRes(401, { error: 'unauthorised' }));
      if (url.endsWith('/api/devices')) return Promise.resolve(jsonRes(201, { deviceId: 'dev-fresh0000001', deviceKey: 'secret-fresh' }));
      stageB++;
      if (stageB === 1) return Promise.resolve(jsonRes(401, { error: 'request sequence out of step', code: 'SEQ_DESYNC' }));
      return Promise.resolve(jsonRes(201, { ok: true }));
    }
  });
  m.engine.noteScan({ kind: 'verify', result: 'Verified' });
  await tick();
  await m.engine.flush();
  const issueB = callsB.filter(function (c) { return c.url.endsWith('/api/devices'); })[0];
  check('REISSUE a credential the server no longer knows re-registers, and the item lands',
    !!issueB && m.prefs.deviceId === 'dev-fresh0000001' && m.engine.state().queued === 0,
    callsB.map(function (c) { return c.url.split('/api/')[1]; }).join(','));
  check("REISSUE the issuance records reason 'seq-desync' and the superseded credential",
    !!issueB && issueB.body.reason === 'seq-desync' && issueB.body.supersedesDeviceId === 'dev-lost00000001',
    issueB ? JSON.stringify(issueB.body) : 'no issuance');
  check('REISSUE the fresh credential restarts the sequence at 1', m.rig.seq === 1);

  /* (c) first registration carries reason 'no-credential', no supersedes */
  const callsC = [];
  m = makeEngine({
    fetchFn: function (url, opts) {
      callsC.push({ url: url, body: opts && opts.body ? JSON.parse(opts.body) : null });
      if (url.endsWith('/api/devices')) return Promise.resolve(jsonRes(201, { deviceId: 'dev-first0000001', deviceKey: 'secret-first' }));
      return Promise.resolve(jsonRes(201, { ok: true }));
    }
  });
  m.engine.noteScan({ kind: 'verify', result: 'Verified' });
  await tick();
  await m.engine.flush();
  const issueC = callsC.filter(function (c) { return c.url.endsWith('/api/devices'); })[0];
  check("FIRST a first registration carries reason 'no-credential' and no supersedes link",
    !!issueC && issueC.body.reason === 'no-credential' && !('supersedesDeviceId' in issueC.body),
    issueC ? JSON.stringify(issueC.body) : 'no issuance');

  /* (d) capture stamp at note time */
  const callsD = [];
  m = makeEngine({
    prefs: { deviceId: 'dev-laptop000001', deviceSecret: 'secret-lap', deviceKey: '' },
    fetchFn: function (url, opts) {
      callsD.push({ url: url, body: opts && opts.body ? JSON.parse(opts.body) : null });
      return Promise.resolve(jsonRes(201, { ok: true, version: 1 }));
    }
  });
  m.engine.noteScan({ kind: 'verify', profileName: 'Rig Person', biomId: 'TSG-BIO-9', result: 'Verified' });
  await tick();
  await m.engine.flush();
  const scanD = callsD.filter(function (c) { return c.url.endsWith('/api/scans'); })[0];
  check('CAPTURE the posted scan carries capturedUnderDeviceId from note time',
    !!scanD && scanD.body.capturedUnderDeviceId === 'dev-laptop000001',
    scanD ? String(scanD.body.capturedUnderDeviceId) : 'no scan post');

  /* (e) the stuck re-emit: 409-born, then ownership-refused → dropped, no latch, flush continues */
  const callsE = [];
  let profilePostsE = 0;
  m = makeEngine({
    prefs: { deviceId: 'dev-laptop000001', deviceSecret: 'secret-lap', deviceKey: '' },
    loadPerson: function () { return Promise.resolve(PERSON); },
    fetchFn: function (url, opts) {
      callsE.push(url.split('/api/')[1]);
      if (url.endsWith('/api/profiles')) {
        profilePostsE++;
        if (profilePostsE === 1) return Promise.resolve(jsonRes(409, { error: 'profile deleted', deleted: true, currentVersion: 2, claimRequired: true }));
        return Promise.resolve(jsonRes(403, { error: 'bank belongs to another device' }));
      }
      return Promise.resolve(jsonRes(201, { ok: true }));
    }
  });
  m.engine.noteProfile(PERSON);
  m.engine.noteScan({ kind: 'verify', profileName: 'Rig Person', biomId: 'TSG-BIO-9', result: 'Verified' });
  await tick();
  await m.engine.flush();
  await tick(60);
  await m.engine.flush();
  check('REEMIT the re-emitted profile was attempted once more and then dropped (2 profile posts total)',
    profilePostsE === 2, 'profile posts ' + profilePostsE);
  check('REEMIT the ownership refusal of a re-emit does NOT latch bankOwnedElsewhere',
    m.engine.state().bankOwnedElsewhere === false, m.engine.statusText());
  check('REEMIT the queue drains fully — the scan behind the re-emit landed too',
    m.engine.state().queued === 0 && callsE.indexOf('scans') !== -1, callsE.join(','));

  /* (f) a first-time profile ownership 403: the v99 latch's
     protective contract, v110 mechanism (park, not head-block) */
  let ownCallsF = 0;
  m = makeEngine({
    prefs: { deviceId: 'dev-laptop000001', deviceSecret: 'secret-lap', deviceKey: '' },
    fetchFn: function () { ownCallsF++; return Promise.resolve(jsonRes(403, { error: 'bank belongs to another device' })); }
  });
  m.engine.noteProfile(PERSON);
  await tick();
  await m.engine.flush();
  await m.engine.flush();
  check('LATCH (v110 park) a first-time profile ownership 403 sets the ownership state, item queued, no retry storm',
    m.engine.state().bankOwnedElsewhere === true && ownCallsF === 1 && m.engine.state().queued === 1);

  /* (g) the write lock is used when provided */
  m = makeEngine({
    withLock: true,
    prefs: { deviceId: 'dev-laptop000001', deviceSecret: 'secret-lap', deviceKey: '' },
    fetchFn: function () { return Promise.resolve(jsonRes(201, { ok: true })); }
  });
  m.engine.noteScan({ kind: 'verify', result: 'Verified' });
  await tick();
  await m.engine.flush();
  check('LOCK the flush runs inside withWriteLock when the wiring provides it',
    m.rig.lockCalls >= 1 && m.engine.state().queued === 0, 'lock calls ' + m.rig.lockCalls);
}

engineTests().then(function () {
  console.log('\nv108-device-identity (app): ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}).catch(function (e) { console.error('SUITE ERROR', e); process.exit(1); });
