/* P7 RELIABILITY — regression test for the staged delta in this
   folder (app.patched.js). Two defects, both proven first by the
   P7 chaos rig (rig/chaos.js, scenario S2) against the v113
   snapshot:

   D1. DEFERRED ITEMS VANISH FROM MID-FLUSH PERSISTS. runFlush
       rotates parked items and blocked-deferred tombstones out
       of `queue` into run-local lists and re-queues them only
       at the end of the run — but persist() snapshots `queue`
       alone, and the flush persists after every landed item.
       Any snapshot taken mid-flush therefore omits the deferred
       items; an app kill in that window loses them from the
       persisted outbox permanently. For a parked profile emit
       that breaks the v110 promise ("never dropped, stays in
       the persisted outbox"); for a deferred tombstone it
       silently un-completes a Delete All wipe.
   D2. OUTBOX SAVE FAILURES ARE SILENT. persist() swallowed a
       saveOutbox rejection whole: the in-memory queue and the
       persisted queue could diverge (quota, IDB abort) with no
       surface anywhere — the owner state() still reported the
       in-memory queue as truth.

   Run against the unpatched snapshot app.js this suite FAILS
   D1 and D2; run against app.patched.js it passes:
     node p7-reliability.test.js [path-to-app.js]
   Default target: the patched copy beside this file. */
'use strict';
const fs = require('fs');
const path = require('path');

/* P3b (2026-12-01): paths adapted for the in-tree copy — the
   engine under test is this repo's app.js, the codec is this
   repo's biometrics.js, and the canonical signer comes from
   the sibling API repo when present, else the P7 snapshot. */
const B = require(path.join(__dirname, '..', 'biometrics.js'));
const apiCand = [path.join(__dirname, '..', '..', 'tsg-biom-api', 'lib', 'canonical.js'),
  path.join(__dirname, '..', '..', 'tsg-biom-team', 'upgrade-programme-2026-12-01', 'p7-reliability', 'snapshot', 'tsg-biom-api', 'lib', 'canonical.js')].filter(function (p) { return fs.existsSync(p); })[0];
const apiCanonical = require(apiCand);
const target = process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, '..', 'app.js');
const appSrc = fs.readFileSync(target, 'utf8');
console.log('target: ' + target);

let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log('  ok  ' + name + (detail ? '  [' + detail + ']' : '')); }
  else { fail++; console.log('FAIL  ' + name + (detail ? '  [' + detail + ']' : '')); }
}
function tick(ms) { return new Promise(function (r) { setTimeout(r, ms || 40); }); }

const engineSrc = appSrc.slice(appSrc.indexOf('/* SYNC-ENGINE-BEGIN'), appSrc.indexOf('/* SYNC-ENGINE-END */'));
check('ENGINE the sync engine block is extractable', engineSrc.indexOf('function createBiomSync') !== -1);
const createBiomSync = new Function(engineSrc + '\nreturn createBiomSync;')();

function jsonRes(status, body, headers) {
  return {
    status: status,
    json: function () { return Promise.resolve(body || {}); },
    headers: { get: function (k) { const h = {}; Object.keys(headers || {}).forEach(function (key) { h[key.toLowerCase()] = headers[key]; }); return h[k.toLowerCase()] !== undefined ? h[k.toLowerCase()] : null; } }
  };
}
function makeEngine(over) {
  over = over || {};
  const store = { outbox: over.outbox || [], versions: {}, tombstones: {}, snapshots: [] };
  const prefs = Object.assign({ on: true, endpoint: 'http://api.test', deviceKey: '', label: 'Rig phone', deviceId: 'dev-phone00000001', deviceSecret: 'secret-phone' }, over.prefs || {});
  const rig = { seq: over.seq || 0 };
  let n = 0;
  const deps = {
    B: B, modelId: 'palmnet-r3-ep12', appVersion: 'v113',
    getPrefs: function () { return prefs; },
    loadOutbox: function () { return Promise.resolve(JSON.parse(JSON.stringify(store.outbox))); },
    saveOutbox: over.saveOutbox || function (items) { store.snapshots.push(JSON.parse(JSON.stringify(items))); store.outbox = items; return Promise.resolve(); },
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
function profileItem() {
  return { type: 'profile', record: { biomId: 'TSG-BIO-9', name: 'Rig Person', hand: 'left', edccCodes: ['QUJD'], neuralEmbeddings: ['R0hJ'], neuralModel: 'palmnet-r3-ep12', updatedTs: 1796083200000, enc: 'v1' }, notedUnder: 'dev-phone00000001' };
}

(async function () {
  /* ---------- D1: the kill window ---------- */
  {
    /* The scan's fetch never answers: the flush is frozen
       mid-run, exactly where a kill would find it. The LAST
       persisted snapshot is what a reboot would load. */
    const m = makeEngine({
      outbox: [profileItem(), scanItem('s-kill-window')],
      fetchFn: function (url) {
        if (url.indexOf('/api/profiles') !== -1) return Promise.resolve(jsonRes(403, { error: 'bank belongs to another device' }));
        return new Promise(function () {}); // the scan POST never returns — the app is killed here
      }
    });
    m.engine.flush();
    await tick(150);
    const last = m.store.snapshots[m.store.snapshots.length - 1] || [];
    const kinds = last.map(function (i) { return i.type + (i.parked ? ':parked' : ''); });
    check('D1 the mid-flush persisted snapshot still holds the parked profile emit', kinds.indexOf('profile:parked') !== -1, 'last snapshot=' + JSON.stringify(kinds));
    check('D1 the mid-flush persisted snapshot still holds the in-flight scan', kinds.indexOf('scan') !== -1, 'last snapshot=' + JSON.stringify(kinds));
    const badSnap = m.store.snapshots.filter(function (s) { return !s.some(function (i) { return i.type === 'profile'; }); });
    check('D1 NO snapshot written during the flush omits the profile item', badSnap.length === 0, badSnap.length + ' omitting snapshot(s) of ' + m.store.snapshots.length);
  }

  /* ---------- D1b: a completed flush still converges exactly once ---------- */
  {
    const m = makeEngine({
      outbox: [profileItem(), scanItem('s-after-park')],
      fetchFn: function (url) {
        if (url.indexOf('/api/profiles') !== -1) return Promise.resolve(jsonRes(403, { error: 'bank belongs to another device' }));
        return Promise.resolve(jsonRes(201, { ok: true }));
      }
    });
    await m.engine.flush(); await tick(30);
    const last = m.store.snapshots[m.store.snapshots.length - 1] || [];
    check('D1b after a full flush the outbox holds the parked emit exactly once (no duplication from the fix)',
      last.length === 1 && last[0].type === 'profile' && last[0].parked === 'ownership', JSON.stringify(last.map(function (i) { return i.type; })));
    check('D1b state() counts the parked emit as queued truth', m.engine.state().queued === 1, 'queued=' + m.engine.state().queued);
  }

  /* ---------- D2: a failed local save is surfaced, not swallowed ---------- */
  {
    const m = makeEngine({
      outbox: [scanItem('s-persist-fail')],
      saveOutbox: function () { return Promise.reject(new Error('QuotaExceededError')); },
      fetchFn: function () { return Promise.resolve(jsonRes(201, { ok: true })); }
    });
    await m.engine.flush(); await tick(30);
    const st = m.engine.state();
    check('D2 state() names the local save failure (persistError)', typeof st.persistError === 'string' && st.persistError.length > 0, 'persistError=' + JSON.stringify(st.persistError));
    check('D2 statusText() carries the save failure to the owner surface', /local storage write failed/.test(m.engine.statusText()), m.engine.statusText().slice(-90));
  }

  console.log(fail === 0 ? 'ALL P7 REGRESSION CHECKS PASSED (' + pass + ')' : 'P7 REGRESSION: ' + fail + ' FAILURE(S), ' + pass + ' passed');
  process.exit(fail === 0 ? 0 : 1);
})().catch(function (e) { console.error('P7 REGRESSION ERROR', e); process.exit(2); });
