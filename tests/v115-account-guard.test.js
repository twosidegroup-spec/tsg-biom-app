/* TSG BIOM v115 — ACCOUNT GUARD (app side): one Biom ID = one
   account = one palm (the Chairman's ruling, 2026-12-01).

   The door this closes is in the ENROL flow: finishEnrollment
   mints the Biom ID from a LOCAL counter (DB.nextSeq('biomSeq',
   2841)) that starts at 2841 on every device, and nothing in
   the flow ever asked the server whether that ID already
   exists. A fresh registration on the Chairman's phone
   therefore re-minted TSG-BIO-2841 — held server-side by his
   laptop's RIGHT-hand account — under his LEFT palm, and the
   emit eventually replaced the server copy.

   v115 app side, proven here against the extracted sync engine
   plus source pins on the wiring:
   - Sync.serverProfile(biomId): a read-only summary lookup —
     a LIVE row resolves { exists:true, hand, ownerDeviceId,
     version }; a tombstone or an absent ID resolves
     { exists:false }; sync inactive / no credential / network
     failure / a refusal resolves null (no server knowledge —
     the caller proceeds, the API guards are the backstop, and
     offline enrolment is never blocked by a check that could
     not run). It mutates no engine state.
   - The enrol wiring asks BEFORE anything is created: at the
     details step (before the palm step opens) and again in
     finishEnrollment with the captured hand known. A taken ID
     routes to Palm Scan to Enter (go('wallet')) with ONE plain
     message, and mintEnrolledPerson is never reached.
   - The frozen engine (biometrics.js) is untouched.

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
const bioSrc = fs.readFileSync(path.join(__dirname, '..', 'biometrics.js'), 'utf8');

check('STAMPS at v118 for the combined push (v95 data / v118 shell) (v118 named pin change: the security round carries the release stamp) (v116 named pin change: the v115 round staged at v114; the push carries the v116 release stamp)',
  (appSrc.match(/APP_DATA_VERSION = '(v\d+)'/) || [])[1] === 'v95' &&
  (appSrc.match(/BUILD_STAMP = '(v\d+)'/) || [])[1] === 'v118');
check('ENGINE the frozen engine file carries no v115 enrol-guard code (the guard lives in app.js)',
  bioSrc.indexOf('serverProfile') === -1 && bioSrc.indexOf('enrolIdGuard') === -1);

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
function makeEngine(over) {
  over = over || {};
  const store = { outbox: [], versions: {}, tombstones: {} };
  const prefs = Object.assign({ on: true, endpoint: 'http://api.test', deviceKey: '', label: 'Rig phone', deviceId: 'dev-phone00000001', deviceSecret: 'secret-phone' }, over.prefs || {});
  const rig = { seq: 0 };
  let n = 0;
  const deps = {
    B: B, modelId: 'palmnet-r3-ep12', appVersion: 'v115',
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
function summaryFetch(rows, counter) {
  return function (url, opts) {
    if (counter) counter.calls++;
    if (String(url).indexOf('summary=1') !== -1 && (!opts || !opts.method || opts.method === 'GET')) {
      return Promise.resolve(jsonRes(200, { profiles: rows }));
    }
    return Promise.resolve(jsonRes(200, {}));
  };
}

async function engineTests() {
  const LIVE = [{ biomId: 'TSG-BIO-2841', hand: 'right', version: 4, deleted: false, ownerDeviceId: 'dev-laptop0000001' }];
  let m = makeEngine({ fetchFn: summaryFetch(LIVE) });
  let row = await m.engine.serverProfile('TSG-BIO-2841');
  check('LOOKUP a LIVE server row resolves exists:true with its hand, owner and version',
    !!row && row.exists === true && row.hand === 'right' && row.ownerDeviceId === 'dev-laptop0000001' && row.version === 4,
    JSON.stringify(row));
  row = await m.engine.serverProfile('TSG-BIO-9999');
  check('LOOKUP an absent ID resolves exists:false', !!row && row.exists === false, JSON.stringify(row));

  m = makeEngine({ fetchFn: summaryFetch([{ biomId: 'TSG-BIO-2841', hand: null, version: 6, deleted: true, ownerDeviceId: 'dev-laptop0000001' }]) });
  row = await m.engine.serverProfile('TSG-BIO-2841');
  check('LOOKUP a TOMBSTONE row resolves exists:false (re-enrolment stays possible)',
    !!row && row.exists === false && row.deleted === true, JSON.stringify(row));

  const counter = { calls: 0 };
  m = makeEngine({ fetchFn: summaryFetch(LIVE, counter) });
  const stateBefore = JSON.stringify(m.engine.state());
  row = await m.engine.serverProfile('TSG-BIO-2841');
  check('LOOKUP is read-only: one GET, engine state byte-identical afterwards',
    counter.calls === 1 && JSON.stringify(m.engine.state()) === stateBefore && !!row && row.exists === true);

  m = makeEngine({ fetchFn: function () { return Promise.reject(new Error('offline')); } });
  row = await m.engine.serverProfile('TSG-BIO-2841');
  check('LOOKUP a network failure resolves null (no server knowledge — enrolment proceeds, API is the backstop)', row === null);

  m = makeEngine({ fetchFn: function () { return Promise.resolve(jsonRes(403, { error: 'device revoked' })); } });
  row = await m.engine.serverProfile('TSG-BIO-2841');
  check('LOOKUP a refusal resolves null and latches NOTHING (state stays un-revoked)',
    row === null && m.engine.state().revoked === false && m.engine.state().bankOwnedElsewhere === false);

  m = makeEngine({ prefs: { on: false }, fetchFn: summaryFetch(LIVE) });
  row = await m.engine.serverProfile('TSG-BIO-2841');
  check('LOOKUP sync off resolves null without any fetch', row === null);

  m = makeEngine({ prefs: { deviceId: '', deviceSecret: '', deviceKey: '' }, fetchFn: summaryFetch(LIVE) });
  row = await m.engine.serverProfile('TSG-BIO-2841');
  check('LOOKUP no credential and no bootstrap key resolves null', row === null);
}

function wiringTests() {
  /* v116 RE-PINS (server-assigned numbers, 2026-12-01): the
     seven v115 WIRING checks that asserted the enrol guard's
     shape are replaced below. The guard's whole premise — the
     app predicts the ID a LOCAL counter is about to mint and
     checks it with the server — is removed by v116: the app
     mints NOTHING (the server assigns TSGB<n> at banking), so
     there is no candidate ID to check and the guard's call
     sites are gone BY DESIGN, not by accident. The protection
     moved to where it cannot be bypassed: the API's hand and
     create guards (still proven by the API v115 suite) plus
     server-side assignment itself (the API v116 suite).
     Sync.serverProfile is UNCHANGED — its ENGINE checks above
     stand exactly as written in v115. These checks pin the
     new shape so the retirement can never silently regress
     back into a local mint. */
  check('WIRING v116: enrolment mints NOTHING locally (no biomSeq mint, no enrolIdGuard, no local TSG-BIO- candidate)',
    appSrc.indexOf("DB.nextSeq('biomSeq', 2841).then") === -1 &&
    appSrc.indexOf("id: 'TSG-BIO-' + seq") === -1 &&
    appSrc.indexOf('function enrolIdGuard') === -1 &&
    appSrc.indexOf('enrolIdGuard(') === -1);
  check('WIRING v116: the number is requested from the server at the banking step',
    appSrc.indexOf('Sync.assignProfile(person)') !== -1 &&
    appSrc.indexOf('function mintEnrolledPerson(fail)') !== -1);
  check('WIRING v116: an unassigned enrolment completes under a temporary pending ID — never an invented account number',
    appSrc.indexOf("person.id = 'TSGB-PENDING-' + n;") !== -1 &&
    appSrc.indexOf('person.pendingAssignment = true;') !== -1 &&
    appSrc.indexOf("DB.nextSeq('biomPendingSeq', 1)") !== -1);
  check('WIRING v116: finishEnrollment goes straight to the mint step (no pre-mint guard verdict)',
    appSrc.indexOf('function finishEnrollment(fromStep)') !== -1 &&
    appSrc.indexOf('mintEnrolledPerson(fail);') !== -1 &&
    appSrc.indexOf('refuseEnrolTaken') === -1);
  check('WIRING v116: the details step proceeds to the palm step without a server pre-check',
    appSrc.indexOf('proceedToPalmStep(name, provider, wallet);') !== -1);
  check('WIRING the engine exports serverProfile beside pull',
    appSrc.indexOf('serverProfile: serverProfile,') !== -1);
}

(async function () {
  await engineTests();
  await tick(20);
  wiringTests();
  console.log('\nv115-account-guard (app): ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
