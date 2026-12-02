/* TSG BIOM v110 — PHONE SYNC: a refused profile emit must
   never starve the outbox (the Chairman's phone, 2026-11-30
   evening).

   Field facts (three read-only data-repo readouts): between
   22:07 and 22:17 the phone's credential signed SEVEN
   requests; every one produced only a registry commit
   (lastSeq 9 -> 16) and NO data commit. The 21:56 denied
   entry, the ~22:14 verified entry and the Strengthen topups
   never reached the server. The rig in
   tsg-biom-team/phone-sync-v110/repro.js (the REAL app in
   real Chromium against the REAL API, seeded with the
   phone's exact state) proved the mechanism end to end:

   - the outbox head was a FIRST-TIME profile emit for
     TSG-BIO-2841 from the phone (a divergent local copy,
     hand "left"; the server copy is v2, owner
     dev-a0b90a5fda909e2a, hand "right");
   - the API refuses it 403 {"error":"bank belongs to another
     device"} — the ownership check precedes the CAS check,
     so no 409 ever occurs, the item never becomes a re-emit,
     and the v108 F5 drop never applies;
   - the app's plain-403 branch applied the v99 latch and
     BROKE the FIFO flush, so every scan queued behind the
     emit never sent, while every revive (app open /
     foreground / online) retried the head item and burned
     exactly one signing sequence — the seven field burns;
   - the deadlock is circular: the v109 heal needs the
     phone's Banked topup scans on the server as ownership
     evidence, and those scans were hostages behind the emit.

   v110, proven here against the extracted engine:
   (a) an ownership-refused profile emit PARKS: it stays in
       the persisted outbox, the flush CONTINUES, and every
       scan behind it lands in the same flush;
   (b) a parked item costs ZERO further requests across
       flush() and revive() — the seq burn is dead;
   (c) the security contract is unchanged: the parked emit
       never lands (the server still refuses it), the
       ownership state is reported truthfully and never as a
       revocation, and the v108 F5 re-emit drop is untouched;
   (d) unpark triggers: a fresh noteProfile for the bank
       (dedupe replaces the parked item), tombstone knowledge
       (the item rides the re-enrol path), and settingsChanged
       (the v99 resolve-and-retry Save — exactly one fresh
       attempt, a fresh refusal re-parks);
   (e) a spoof outcome's aggregate now rides its scan record
       (app-side shaping in noteScan; the frozen engine
       record has no spoof field), strictly shaped, and a
       malformed aggregate is dropped without costing the
       record.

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
function tick(ms) { return new Promise(function (r) { setTimeout(r, ms || 40); }); }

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
const PERSON = { id: 'TSG-BIO-9', name: 'Rig Person', palmProfile: { v: 4, format: 'packed96', hand: 'left', codes: ['QUJD', 'REVG'], neural: { v: 1, dim: 256, model: 'palmnet-r3-ep12', embeddings: ['R0hJ'] } } };

function jsonRes(status, body, headers) {
  return {
    status: status,
    json: function () { return Promise.resolve(body || {}); },
    headers: { get: function (k) { return headers && headers[k] !== undefined ? headers[k] : null; } }
  };
}
function makeEngine(over) {
  over = over || {};
  const store = { outbox: over.outbox || [], versions: {}, tombstones: over.tombstones || {} };
  const prefs = Object.assign({ on: true, endpoint: 'http://api.test', deviceKey: '', label: 'Rig phone', deviceId: 'dev-phone00000001', deviceSecret: 'secret-phone' }, over.prefs || {});
  const rig = { seq: 0 };
  let n = 0;
  const deps = {
    B: B, modelId: 'palmnet-r3-ep12', appVersion: 'v110',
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
/* A fetchFn that refuses profile writes on ownership grounds
   and accepts scans, counting each class. */
function refusingFetch(counts, profileStatus) {
  return function (url, opts) {
    const body = opts && opts.body ? JSON.parse(opts.body) : {};
    if (String(url).indexOf('/api/profiles') !== -1) {
      counts.profile++;
      counts.profileBodies.push(body);
      if (profileStatus && profileStatus() === 201) return Promise.resolve(jsonRes(201, { ok: true, biomId: body.biomId, version: 3 }));
      return Promise.resolve(jsonRes(403, { error: 'bank belongs to another device' }));
    }
    if (String(url).indexOf('/api/scans') !== -1) {
      counts.scan++;
      counts.scanBodies.push(body);
      return Promise.resolve(jsonRes(201, { ok: true, id: body.id }));
    }
    return Promise.resolve(jsonRes(200, {}));
  };
}

async function engineTests() {
  /* (a)+(b) park + flow + zero burn */
  const counts = { profile: 0, scan: 0, profileBodies: [], scanBodies: [] };
  let m = makeEngine({ fetchFn: refusingFetch(counts) });
  m.engine.noteProfile(PERSON);
  m.engine.noteScan({ kind: 'verify', profileName: PERSON.name, biomId: PERSON.id, hand: 'left', edccScore: 0.11, palmnetScore: 0.41, result: 'Denied' });
  m.engine.noteScan({ kind: 'verify', profileName: PERSON.name, biomId: PERSON.id, hand: 'left', edccScore: 0.13, palmnetScore: 0.86, result: 'Verified' });
  m.engine.noteScan({ kind: 'topup', profileName: PERSON.name, biomId: PERSON.id, hand: 'left', result: 'Banked' });
  await tick(60);
  await m.engine.flush();
  await tick(30);
  check('PARK the refused profile emit was attempted exactly once', counts.profile === 1, 'profile POSTs=' + counts.profile);
  check('FLOW every scan queued behind the refused emit landed in the same flush', counts.scan === 3, 'scan POSTs=' + counts.scan);
  check('PARK the emit stays in the persisted outbox, parked — never dropped',
    m.store.outbox.length === 1 && m.store.outbox[0].type === 'profile' && m.store.outbox[0].parked === 'ownership',
    JSON.stringify(m.store.outbox.map(function (i) { return i.type + (i.parked ? ':' + i.parked : ''); })));
  check('STATE the ownership truth is reported, never as a revocation',
    m.engine.state().bankOwnedElsewhere === true && m.engine.state().revoked === false);
  check('STATE the status line names the held bank update and says records still sync',
    m.engine.statusText().indexOf('Bank update held') !== -1 && m.engine.statusText().indexOf('still sync') !== -1, m.engine.statusText());
  await m.engine.flush();
  await m.engine.revive();
  await m.engine.flush();
  await tick(30);
  check('ZERO BURN flush and revive make no further attempt on the parked item', counts.profile === 1 && counts.scan === 3,
    'profile=' + counts.profile + ' scan=' + counts.scan);
  check('ZERO BURN the parked item survives revives, still queued', m.engine.state().queued === 1);

  /* (d1) unpark on a fresh note — the emit is replaced, and
     lands once the server side is resolved */
  let resolved = false;
  const counts2 = { profile: 0, scan: 0, profileBodies: [], scanBodies: [] };
  m = makeEngine({ fetchFn: refusingFetch(counts2, function () { return resolved ? 201 : 403; }) });
  m.engine.noteProfile(PERSON);
  await tick(60);
  await m.engine.flush();
  check('UNPARK setup: the emit parked after one refusal', counts2.profile === 1 && m.store.outbox.length === 1 && !!m.store.outbox[0].parked);
  resolved = true;
  m.engine.noteProfile(PERSON); // a fresh bank change re-notes — dedupe replaces the parked item
  await tick(60);
  await m.engine.flush();
  await tick(30);
  check('UNPARK a fresh noteProfile replaces the parked item and the emit lands once ownership resolves',
    counts2.profile === 2 && m.engine.state().queued === 0, 'profile POSTs=' + counts2.profile);
  check('UNPARK the ownership state heals after the landed write', m.engine.state().bankOwnedElsewhere === false);

  /* (d2) unpark on settingsChanged — exactly one fresh attempt */
  const counts3 = { profile: 0, scan: 0, profileBodies: [], scanBodies: [] };
  m = makeEngine({ fetchFn: refusingFetch(counts3) });
  m.engine.noteProfile(PERSON);
  await tick(60);
  await m.engine.flush();
  m.engine.settingsChanged();
  await tick(20);
  await m.engine.flush();
  await tick(20);
  await m.engine.flush();
  check('UNPARK a settings Save retries a parked emit exactly once; a fresh refusal re-parks it',
    counts3.profile === 2 && m.engine.state().queued === 1 && m.engine.state().bankOwnedElsewhere === true,
    'profile POSTs=' + counts3.profile);

  /* (d3) unpark on tombstone knowledge — a parked emit whose
     bank is known-tombstoned rides the re-enrol path */
  const core = B.syncProfileRecord(PERSON, 1796037400000);
  const counts4 = { profile: 0, scan: 0, profileBodies: [], scanBodies: [] };
  m = makeEngine({
    outbox: [{ type: 'profile', record: core, parked: 'ownership', notedUnder: 'dev-phone00000001' }],
    tombstones: { 'TSG-BIO-9': { deletedTs: 1796037300000 } },
    fetchFn: refusingFetch(counts4, function () { return 201; })
  });
  await m.engine.flush();
  await tick(30);
  check('UNPARK tombstone knowledge un-parks the emit and it sends with reenrol:true',
    counts4.profile >= 1 && counts4.profileBodies[0].reenrol === true && m.engine.state().queued === 0,
    JSON.stringify(counts4.profileBodies[0] || {}).slice(0, 140));

  /* (c) the v108 F5 re-emit drop is untouched: a re-emit
     refused on ownership grounds is dropped, never parked,
     and the flush continues */
  const counts5 = { profile: 0, scan: 0, profileBodies: [], scanBodies: [] };
  m = makeEngine({
    outbox: [
      { type: 'profile', record: core, reemit: true, notedUnder: 'dev-phone00000001' },
      { type: 'scan', record: { id: 'scan-after-reemit', ts: 1796037400000, deviceLabel: 'Rig phone', modelId: 'palmnet-r3-ep12', appVersion: 'v110', kind: 'verify', profileName: PERSON.name, biomId: PERSON.id, hand: 'left', edccScore: 0.2, palmnetScore: 0.7, result: 'Verified' } }
    ],
    fetchFn: refusingFetch(counts5)
  });
  await m.engine.flush();
  await tick(30);
  check('F5 a refused re-emit is dropped (not parked) and the scan behind it still lands',
    counts5.profile === 1 && counts5.scan === 1 && m.engine.state().queued === 0,
    'profile=' + counts5.profile + ' scan=' + counts5.scan + ' queued=' + m.engine.state().queued);

  /* (e) the spoof aggregate rides its scan record, shaped */
  const counts6 = { profile: 0, scan: 0, profileBodies: [], scanBodies: [] };
  m = makeEngine({ fetchFn: refusingFetch(counts6) });
  m.engine.noteScan({ kind: 'verify', profileName: PERSON.name, biomId: PERSON.id, hand: 'left', result: 'Spoof / Screen Replay Detected',
    spoof: { score: 0.87342, reasons: ['screen glare pattern', 'y'.repeat(200), 42, ''], framesChecked: 12.7, framesFlagged: 9, lightTag: 'bright', evil: 'drop-me' } });
  m.engine.noteScan({ kind: 'verify', profileName: PERSON.name, biomId: PERSON.id, hand: 'left', result: 'Spoof / Screen Replay Detected',
    spoof: { score: 2, reasons: [] } });
  m.engine.noteScan({ kind: 'verify', profileName: PERSON.name, biomId: PERSON.id, hand: 'left', edccScore: 0.13, palmnetScore: 0.86, result: 'Verified' });
  await tick(60);
  await m.engine.flush();
  await tick(30);
  const sp = counts6.scanBodies[0] && counts6.scanBodies[0].spoof;
  check('SPOOF a well-formed aggregate rides the record, shaped (score 4dp, reasons capped, counters floored, no foreign keys)',
    !!sp && sp.score === 0.8734 && sp.reasons.length === 2 && sp.reasons[1].length === 80 &&
    sp.framesChecked === 12 && sp.framesFlagged === 9 && sp.lightTag === 'bright' && !('evil' in sp),
    JSON.stringify(sp || {}).slice(0, 200));
  check('SPOOF a malformed aggregate is dropped and the record still lands',
    counts6.scan === 3 && counts6.scanBodies[1] && !('spoof' in counts6.scanBodies[1]), 'scan POSTs=' + counts6.scan);
  check('SPOOF a non-spoof record carries no spoof field (byte-shape unchanged)',
    counts6.scanBodies[2] && !('spoof' in counts6.scanBodies[2]));
}

engineTests().then(function () {
  console.log('\nv110-phone-sync (app): ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}).catch(function (e) { console.error('SUITE ERROR', e); process.exit(1); });
