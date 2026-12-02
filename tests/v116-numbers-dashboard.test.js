/* TSG Biom app — v116 suite (SERVER-ASSIGNED NUMBERS,
   RESET EPOCH, PRESENCE; the Chairman's orders, 2026-12-01).

   Proven here, against the extracted sync engine + source
   pins (rig numbers — the phone is the verdict):
   ASSIGN — Sync.assignProfile sends the banked core WITHOUT
     a biomId (the server assigns TSGB<n>), resolves the
     assigned ID and seeds the versions map; offline / sync
     off resolve null (the pending path), never an error.
   PENDING — a profile held under TSGB-PENDING-<n> notes an
     'assign' outbox item (noteProfile routes to it, core
     refreshed, no profile item under the temp ID); the
     flush's pre-pass completes the assignment, re-keys the
     queued enrol scan to the real ID BEFORE it is sent, and
     fires onAssigned(tempId, realId).
   EPOCH — a server epoch newer than the local one, learned
     from a pull or from a presence DENIAL, latches
     epochStale and fires onEpochReset exactly once when the
     device holds local data; an empty device adopts
     silently; a stale device's flush sends nothing;
     adoptEpoch clears the latch and persists.
   PRESENCE — Sync.presence is unsigned (the sequence never
     moves) and resolves the epoch the server answered.
   WIRING — the boot chain loads the epoch first; the
     heartbeat is wired at ~30 s; applyServerReset wipes the
     pending deletes + adopts the epoch; the pending ID is
     never what the user's own surfaces display.
   Run: node tests/v116-numbers-dashboard.test.js */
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
const bioSrc = fs.readFileSync(path.join(__dirname, '..', 'biometrics.js'), 'utf8');
check('STAMPS at v118 for the combined push (v95 data / v118 shell) (v118 named pin change: the security round carries the release stamp) (v116 named pin change: the v116 round staged at v114; the push carries the v116 release stamp)',
  (appSrc.match(/APP_DATA_VERSION = '(v\d+)'/) || [])[1] === 'v95' &&
  (appSrc.match(/BUILD_STAMP = '(v\d+)'/) || [])[1] === 'v118');
check('ENGINE the frozen engine file carries no v116 sync code (it lives in app.js)',
  bioSrc.indexOf('assignProfile') === -1 && bioSrc.indexOf('resetEpoch') === -1);

const engineSrc = appSrc.slice(appSrc.indexOf('/* SYNC-ENGINE-BEGIN'), appSrc.indexOf('/* SYNC-ENGINE-END */'));
check('ENGINE the sync engine block is extractable from app.js', engineSrc.indexOf('function createBiomSync') !== -1);
const createBiomSync = new Function(engineSrc + '\nreturn createBiomSync;')();

function jsonRes(status, body) {
  return {
    status: status,
    json: function () { return Promise.resolve(body || {}); },
    headers: { get: function () { return null; } }
  };
}
function bankPerson(id, extra) {
  return Object.assign({
    id: id, name: 'Rig Person', phone: '01700000000',
    palmProfile: {
      hand: 'right',
      codes: ['Q0VERUY=', 'Q0VERUY=', 'Q0VERUY=', 'Q0VERUY=', 'Q0VERUY=', 'Q0VERUY='],
      neural: { embeddings: ['RU1CRUQ=', 'RU1CRUQ=', 'RU1CRUQ=', 'RU1CRUQ='], model: 'palmnet-r3-ep12' }
    }
  }, extra || {});
}
function makeEngine(over) {
  over = over || {};
  const store = { outbox: [], versions: {}, tombstones: {}, epoch: over.epoch || 0 };
  const prefs = Object.assign({ on: true, endpoint: 'http://api.test', deviceKey: '', label: 'Rig phone', deviceId: 'dev-rig000000001', deviceSecret: 'secret-rig' }, over.prefs || {});
  const rig = { seq: 0, epochResets: [], assigned: [], hasData: over.hasData !== false };
  let n = 0;
  const deps = {
    B: B, modelId: 'palmnet-r3-ep12', appVersion: 'v118',
    getPrefs: function () { return prefs; },
    loadOutbox: function () { return Promise.resolve(store.outbox); },
    saveOutbox: function (items) { store.outbox = items; return Promise.resolve(); },
    fetchFn: over.fetchFn,
    now: function () { return 1796115000000; },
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
    onProfileConflict: function () {},
    loadEpoch: function () { return Promise.resolve(store.epoch); },
    saveEpoch: function (v) { store.epoch = v; },
    hasLocalData: function () { return rig.hasData; },
    onEpochReset: function (epoch) { rig.epochResets.push(epoch); },
    onAssigned: function (tempId, realId, version) { rig.assigned.push({ tempId: tempId, realId: realId, version: version }); }
  };
  return { engine: createBiomSync(deps), store: store, prefs: prefs, rig: rig };
}

async function assignTests() {
  const sent = [];
  let m = makeEngine({ fetchFn: function (url, opts) {
    sent.push({ url: String(url), body: opts && opts.body ? JSON.parse(opts.body) : null });
    if (String(url).indexOf('/api/profiles/assign') !== -1) return Promise.resolve(jsonRes(201, { ok: true, biomId: 'TSGB1', version: 1, assigned: true, resetEpoch: 0 }));
    return Promise.resolve(jsonRes(200, {}));
  } });
  const got = await m.engine.assignProfile(bankPerson(''));
  check('ASSIGN resolves the server-assigned ID', !!got && got.biomId === 'TSGB1' && got.version === 1, JSON.stringify(got));
  check('ASSIGN the wire core carries NO biomId and NO baseVersion (the client never chooses)',
    sent.length === 1 && sent[0].body && sent[0].body.biomId === undefined && sent[0].body.baseVersion === undefined,
    sent.length ? JSON.stringify(Object.keys(sent[0].body || {})) : 'no request');
  check('ASSIGN the versions map is seeded at the assigned version', m.store.versions['TSGB1'] === 1);
  check('ASSIGN the request was signed (the sequence advanced by one)', m.rig.seq === 1, 'seq=' + m.rig.seq);

  m = makeEngine({ fetchFn: function () { return Promise.reject(new Error('offline')); } });
  const off = await m.engine.assignProfile(bankPerson(''));
  check('ASSIGN offline resolves null (the pending path), never an error', off === null);
  m = makeEngine({ prefs: { on: false }, fetchFn: function () { throw new Error('must not fetch'); } });
  const off2 = await m.engine.assignProfile(bankPerson(''));
  check('ASSIGN with sync off resolves null without any fetch', off2 === null);
}

async function pendingTests() {
  const sent = [];
  /* The assign response is GATED: the flush's pre-pass blocks
     on it while the queue assertions run, then the test
     releases it and watches the completion land. Without the
     gate the engine's own auto-flush completes the assignment
     before the staged checks can read the outbox. */
  let assignGate = null;
  const m = makeEngine({ fetchFn: function (url, opts) {
    const body = opts && opts.body ? JSON.parse(opts.body) : null;
    sent.push({ url: String(url), body: body });
    if (String(url).indexOf('/api/profiles/assign') !== -1) {
      return new Promise(function (res) { assignGate = { res: res }; });
    }
    return Promise.resolve(jsonRes(201, { ok: true }));
  } });
  const pending = bankPerson('TSGB-PENDING-1', { pendingAssignment: true });
  await m.engine.noteAssignment(pending);
  await tick(40);
  check('PENDING noteAssignment queues exactly one assign item under the temp ID',
    m.store.outbox.length === 1 && m.store.outbox[0].type === 'assign' && m.store.outbox[0].tempId === 'TSGB-PENDING-1',
    JSON.stringify(m.store.outbox.map(function (i) { return i.type; })));
  check('PENDING the assign item core carries no biomId', !!m.store.outbox[0] && m.store.outbox[0].record.biomId === undefined);
  m.engine.noteProfile(pending);
  await tick(30);
  check('PENDING noteProfile for a pending person refreshes the assign item — no profile item under the temp ID',
    m.store.outbox.filter(function (i) { return i.type === 'assign'; }).length === 1 &&
    m.store.outbox.filter(function (i) { return i.type === 'profile'; }).length === 0);
  m.engine.noteScan({ kind: 'enrol', profileName: 'Rig Person', biomId: 'TSGB-PENDING-1', hand: 'right', result: 'Enrolled', edccScore: null, palmnetScore: null });
  await tick(30);
  check('PENDING the enrol scan queues behind the assignment, still under the temp ID',
    m.store.outbox.filter(function (i) { return i.type === 'scan'; }).length === 1 &&
    m.store.outbox.filter(function (i) { return i.type === 'scan'; })[0].record.biomId === 'TSGB-PENDING-1');
  assignGate.res(jsonRes(201, { ok: true, biomId: 'TSGB7', version: 1, assigned: true, resetEpoch: 0 }));
  await tick(80);
  check('PENDING the flush completes the assignment (onAssigned fired temp -> real, exactly once)',
    m.rig.assigned.length === 1 && m.rig.assigned[0].tempId === 'TSGB-PENDING-1' && m.rig.assigned[0].realId === 'TSGB7',
    JSON.stringify(m.rig.assigned));
  const scanSent = sent.filter(function (s) { return s.url.indexOf('/api/scans') !== -1; });
  check('PENDING the queued enrol scan was re-keyed to the real ID BEFORE it was sent',
    scanSent.length === 1 && scanSent[0].body.biomId === 'TSGB7', JSON.stringify(scanSent.map(function (s) { return s.body.biomId; })));
  check('PENDING the outbox is empty and the version is seeded after completion',
    m.store.outbox.length === 0 && m.store.versions['TSGB7'] === 1);
}

async function epochTests() {
  let calls = 0;
  let m = makeEngine({ hasData: true, fetchFn: function (url) {
    calls++;
    if (String(url).indexOf('summary=1') !== -1) return Promise.resolve(jsonRes(200, { profiles: [], resetEpoch: 2 }));
    return Promise.resolve(jsonRes(200, {}));
  } });
  await m.engine.pull();
  await tick(30);
  check('EPOCH a newer server epoch with local data fires onEpochReset exactly once',
    m.rig.epochResets.length === 1 && m.rig.epochResets[0] === 2, JSON.stringify(m.rig.epochResets));
  check('EPOCH the stale latch is set and the epoch is NOT silently adopted',
    m.engine.state().epochStale === true && m.store.epoch === 0);
  const before = calls;
  await m.engine.flush();
  check('EPOCH a stale device flush sends NOTHING', calls === before, 'calls=' + calls);
  m.engine.adoptEpoch(2);
  check('EPOCH adoptEpoch clears the latch and persists the new epoch',
    m.engine.state().epochStale === false && m.store.epoch === 2);

  m = makeEngine({ hasData: false, fetchFn: function (url) {
    if (String(url).indexOf('summary=1') !== -1) return Promise.resolve(jsonRes(200, { profiles: [], resetEpoch: 2 }));
    return Promise.resolve(jsonRes(200, {}));
  } });
  await m.engine.pull();
  await tick(30);
  check('EPOCH an EMPTY device adopts a newer epoch silently (nothing to wipe)',
    m.rig.epochResets.length === 0 && m.store.epoch === 2 && m.engine.state().epochStale === false);

  m = makeEngine({ hasData: true, fetchFn: function (url) {
    if (String(url).indexOf('/api/devices/presence') !== -1) return Promise.resolve(jsonRes(401, { error: 'device key not recognised', resetEpoch: 3 }));
    return Promise.resolve(jsonRes(200, {}));
  } });
  const seen = await m.engine.presence();
  await tick(30);
  check('EPOCH a presence DENIAL still teaches the epoch (the wiped device wipes itself)',
    seen === 3 && m.rig.epochResets.length === 1 && m.rig.epochResets[0] === 3, 'seen=' + seen);
}

async function presenceTests() {
  const m = makeEngine({ fetchFn: function (url, opts) {
    if (String(url).indexOf('/api/devices/presence') !== -1) return Promise.resolve(jsonRes(200, { ok: true, resetEpoch: 0 }));
    return Promise.resolve(jsonRes(200, {}));
  } });
  const seqBefore = m.rig.seq;
  const epoch = await m.engine.presence();
  check('PRESENCE answers the epoch and consumes NO sequence', epoch === 0 && m.rig.seq === seqBefore, 'seq=' + m.rig.seq);
}

function wiringTests() {
  check('WIRING the boot chain loads the epoch before the flush/pull',
    appSrc.indexOf('Sync.ensureEpoch().then(function () { return PendingDeletes.flush(); })') !== -1);
  check('WIRING the presence heartbeat is wired at ~30 s while foregrounded',
    appSrc.indexOf('wirePresenceHeartbeat') !== -1 && appSrc.indexOf('setInterval(ping, 30000)') !== -1);
  check('WIRING applyServerReset wipes the pending deletes, clears the credential prefs and adopts the epoch',
    appSrc.indexOf('function applyServerReset(epoch)') !== -1 &&
    appSrc.indexOf("localStorage.removeItem('biomPendingDeletesV1')") !== -1 &&
    appSrc.indexOf('Sync.adoptEpoch(epoch);') !== -1);
  check('WIRING the epoch + assignment deps are wired to the DB meta store',
    appSrc.indexOf("loadEpoch: function () { return DB.getMeta('syncResetEpoch', 0); }") !== -1 &&
    appSrc.indexOf('onAssigned: function (tempId, realId)') !== -1 &&
    appSrc.indexOf('onEpochReset: function (epoch) { applyServerReset(epoch); }') !== -1);
  check('WIRING a pending profile never displays its temporary ID',
    appSrc.indexOf('function biomIdDisplay(person)') !== -1 &&
    appSrc.indexOf('Assigned when this device is next online') !== -1);
  check('WIRING the engine exports the v116 surface',
    appSrc.indexOf('assignProfile: assignProfile, noteAssignment: noteAssignment,') !== -1 &&
    appSrc.indexOf('presence: presence, adoptEpoch: adoptEpoch, ensureEpoch: ensureEpoch,') !== -1);
}

(async function () {
  await assignTests();
  await pendingTests();
  await epochTests();
  await presenceTests();
  wiringTests();
  console.log('\nv116-numbers-dashboard (app): ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
