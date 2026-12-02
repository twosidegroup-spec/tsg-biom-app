/* TSG Biom app — v118 suite (ANTI-ROBBERY SECURITY ROUND;
   the Chairman's order, 2026-12-02; CONTRACT
   tsg-biom-team/v118-security-system/CONTRACT.md §4).

   Proven here, against the extracted sync engine, the
   extracted vault seal transforms and source pins (rig
   numbers — the phone is the verdict):
   STAMPS — v118 across app.js / build.txt / sw.js, data
     version still v95, the frozen engine byte-identical.
   EMIT — the profile core gains duressEdccCodes /
     duressNeuralEmbeddings only when a duress bank exists,
     and the limits mirror { perTx, daily } (number-or-null)
     whenever the person carries a limits object; a person
     with neither emits neither.
   SEAL — the duress bank seals and unseals through the same
     vault machinery as the main bank (same derived key, same
     envelope); encryptProfileCore seals the core's duress
     lists in the same pass and stamps enc.
   PAYMENTS — Sync.notePayment queues a 'payment' item the
     flush POSTs to /api/payments/demo under the local
     transaction's own id; a landed view reconciles through
     onPaymentState; a 422 LIMIT_* refusal drops the item and
     fires onPaymentRefused (no retry); cancelPayment and
     claimProfile are direct signed POSTs; fetchBanks reads
     the recovery download; a pull's payStates reach
     onPayStates.
   SCANS — noteScan carries duress:true only when told;
     noteScanTracked resolves the LANDED record's id (the
     claim's evidence) and null when the item is refused.
   WIRING — the Safety-hand enrol step, the Strengthen
     section, both money-auth duress paths (genuine first,
     Safety-hand second; entry is NOT a duress surface), the
     Activity Held chip + Cancel, and the recovery flow's
     order (fetchBanks → identify → noteScan → claim →
     store) plus the owner-approval reenrol wiring.
   Run: node tests/v118-security.test.js */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const B = require('../biometrics.js');

let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log('  ok  ' + name + (detail ? '  [' + detail + ']' : '')); }
  else { fail++; console.log('FAIL  ' + name + (detail ? '  [' + detail + ']' : '')); }
}
function tick(ms) { return new Promise(function (r) { setTimeout(r, ms || 40); }); }
function clone(o) { return JSON.parse(JSON.stringify(o)); }

const appDir = path.join(__dirname, '..');
const appSrc = fs.readFileSync(path.join(appDir, 'app.js'), 'utf8');
const htmlSrc = fs.readFileSync(path.join(appDir, 'index.html'), 'utf8');
const swSrc = fs.readFileSync(path.join(appDir, 'sw.js'), 'utf8');
const buildTxt = fs.readFileSync(path.join(appDir, 'build.txt'), 'utf8').trim();

/* ---------------- stamps + frozen engine ---------------- */
check('STAMPS v118 across app.js, build.txt and sw.js (BUILD + CACHE + ASSET_CACHE), data version still v95',
  (appSrc.match(/BUILD_STAMP = '(v\d+)'/) || [])[1] === 'v118' &&
  (appSrc.match(/APP_DATA_VERSION = '(v\d+)'/) || [])[1] === 'v95' &&
  buildTxt === 'v118' &&
  swSrc.indexOf("const BUILD = 'v118';") !== -1 &&
  swSrc.indexOf("const CACHE = 'tsg-biom-shell-v118';") !== -1 &&
  swSrc.indexOf("const ASSET_CACHE = 'tsg-biom-assets-v118';") !== -1);
check('ENGINE FROZEN biometrics.js is byte-identical to the frozen engine (sha256)',
  crypto.createHash('sha256').update(fs.readFileSync(path.join(appDir, 'biometrics.js'))).digest('hex') === '002eb24cf0ee799f1ca713b8744394128fa48a91951a2f4190773f1633976a89');
check('CONSTANTS the shared hold contract is mirrored in the app (threshold + window, commented as shared)',
  appSrc.indexOf('var HOLD_THRESHOLD_BDT = 10000;') !== -1 &&
  appSrc.indexOf('var HOLD_WINDOW_MS = 7200000;') !== -1);

/* ---------------- pay-state helpers (behaviour) ---------------- */
const payStateSrc = appSrc.slice(appSrc.indexOf('var HOLD_THRESHOLD_BDT'), appSrc.indexOf('/* ---------------- Data migration'));
const payStateFns = new Function(payStateSrc + '\nreturn { payStateAtCreation: payStateAtCreation, payHeldReasonAtCreation: payHeldReasonAtCreation };')();
check('PAYSTATE a Safety-hand authorisation creates the payment held, reason duress',
  payStateFns.payStateAtCreation(true, 50) === 'held' && payStateFns.payHeldReasonAtCreation(true, 50) === 'duress');
check('PAYSTATE an amount at the shared threshold creates the payment held, reason amount',
  payStateFns.payStateAtCreation(false, 10000) === 'held' && payStateFns.payHeldReasonAtCreation(false, 10000) === 'amount');
check('PAYSTATE an ordinary amount settles at creation, no reason',
  payStateFns.payStateAtCreation(false, 9999) === 'settled' && payStateFns.payHeldReasonAtCreation(false, 9999) === null);

/* ---------------- sync engine rig ---------------- */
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
    limits: { perTx: 5000, daily: null },
    palmProfile: {
      hand: 'right',
      codes: ['Q0VERUY=', 'Q0VERUY=', 'Q0VERUY='],
      neural: { embeddings: ['RU1CRUQ=', 'RU1CRUQ='], model: 'palmnet-r3-ep12' }
    }
  }, extra || {});
}
function makeEngine(over) {
  over = over || {};
  const store = { outbox: [], versions: {}, tombstones: {}, epoch: 0 };
  const prefs = { on: true, endpoint: 'http://api.test', deviceKey: '', label: 'Rig phone', deviceId: 'dev-rig000000001', deviceSecret: 'secret-rig' };
  const seen = { payStates: [], refused: [], pulledPayStates: [] };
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
    loadVersions: function () { return Promise.resolve(clone(store.versions)); },
    saveVersions: function (v) { store.versions = v; },
    loadTombstones: function () { return Promise.resolve(clone(store.tombstones)); },
    saveTombstones: function (t) { store.tombstones = t; },
    loadPerson: null,
    getSeq: function () { return over.rig.seq; },
    setSeq: function (s) { over.rig.seq = s; },
    saveCredential: function (id, secret) { prefs.deviceId = id; prefs.deviceSecret = secret; },
    signRequest: function () { return Promise.resolve('sig-rig'); },
    encryptProfileCore: function (core) { return Promise.resolve(core); },
    applyTombstone: function () { return Promise.resolve(); },
    onProfileConflict: function () {},
    onPaymentState: function (view) { seen.payStates.push(view); },
    onPaymentRefused: function (record, body) { seen.refused.push({ record: record, body: body }); },
    onPayStates: function (biomId, states) { seen.pulledPayStates.push({ biomId: biomId, states: states }); },
    loadEpoch: function () { return Promise.resolve(store.epoch); },
    saveEpoch: function (v) { store.epoch = v; },
    hasLocalData: function () { return true; },
    onEpochReset: function () {},
    onAssigned: function () {}
  };
  return { engine: createBiomSync(deps), store: store, prefs: prefs, seen: seen };
}
function rig(fetchFn) { const r = { seq: 0 }; return { m: makeEngine({ fetchFn: fetchFn, rig: r }), rig: r }; }

async function emitTests() {
  const sent = [];
  const { m } = rig(function (url, opts) {
    sent.push({ url: url, body: opts && opts.body ? JSON.parse(opts.body) : null });
    return Promise.resolve(jsonRes(201, { version: 3 }));
  });
  const withDuress = bankPerson('TSGB1', { duressBank: { edccCodes: ['RFVSRVNT'], neuralEmbeddings: ['RFVSRVNT'] } });
  m.engine.noteProfile(withDuress);
  await m.engine.flush(); await tick();
  const post = sent.find(function (s) { return s.url === 'http://api.test/api/profiles'; });
  check('EMIT a duress bank rides the profile core as duressEdccCodes / duressNeuralEmbeddings',
    !!post && JSON.stringify(post.body.duressEdccCodes) === '["RFVSRVNT"]' && JSON.stringify(post.body.duressNeuralEmbeddings) === '["RFVSRVNT"]');
  check('EMIT the limits mirror rides as { perTx, daily } with number-or-null per field',
    !!post && post.body.limits && post.body.limits.perTx === 5000 && post.body.limits.daily === null);

  const sent2 = [];
  const r2 = rig(function (url, opts) {
    sent2.push({ url: url, body: opts && opts.body ? JSON.parse(opts.body) : null });
    return Promise.resolve(jsonRes(201, { version: 1 }));
  });
  r2.m.engine.noteProfile(bankPerson('TSGB2'));
  await r2.m.engine.flush(); await tick();
  const post2 = sent2.find(function (s) { return s.url === 'http://api.test/api/profiles'; });
  check('EMIT no duress bank -> no duress fields on the core (additive discipline)',
    !!post2 && !('duressEdccCodes' in post2.body) && !('duressNeuralEmbeddings' in post2.body) && !!post2.body.limits);

  const sent3 = [];
  const r3 = rig(function (url, opts) {
    sent3.push({ url: url, body: opts && opts.body ? JSON.parse(opts.body) : null });
    return Promise.resolve(jsonRes(201, { version: 1 }));
  });
  const bare = bankPerson('TSGB3'); delete bare.limits;
  r3.m.engine.noteProfile(bare);
  await r3.m.engine.flush(); await tick();
  const post3 = sent3.find(function (s) { return s.url === 'http://api.test/api/profiles'; });
  check('EMIT a person with neither duress bank nor limits emits neither field',
    !!post3 && !('duressEdccCodes' in post3.body) && !('limits' in post3.body));
}

async function paymentTests() {
  /* landed payment -> onPaymentState reconciliation */
  const sent = [];
  const { m } = rig(function (url, opts) {
    sent.push({ url: url, body: opts && opts.body ? JSON.parse(opts.body) : null });
    if (url === 'http://api.test/api/payments/demo') return Promise.resolve(jsonRes(201, { ok: true, payment: { id: 'BIOM-PAY-1001', biomId: 'TSGB1', amount: 250, state: 'held', heldReason: 'duress' } }));
    return Promise.resolve(jsonRes(201, { version: 1 }));
  });
  check('PAYMENT notePayment accepts a well-formed payment', m.engine.notePayment({ id: 'BIOM-PAY-1001', biomId: 'TSGB1', amount: 250, store: 'Rig Store', duress: true, ts: 1796115000000 }) === true);
  check('PAYMENT notePayment refuses a malformed payment (no id / non-positive amount)',
    m.engine.notePayment({ biomId: 'TSGB1', amount: 250 }) === false && m.engine.notePayment({ id: 'X', biomId: 'TSGB1', amount: 0 }) === false);
  await m.engine.flush(); await tick();
  const payPost = sent.find(function (s) { return s.url === 'http://api.test/api/payments/demo'; });
  check('PAYMENT the flush POSTs the payment under the local transaction id, with the duress flag',
    !!payPost && payPost.body.id === 'BIOM-PAY-1001' && payPost.body.biomId === 'TSGB1' && payPost.body.amount === 250 && payPost.body.duress === true);
  check('PAYMENT a landed view reconciles through onPaymentState and the outbox drains',
    m.seen.payStates.length === 1 && m.seen.payStates[0].state === 'held' && m.seen.payStates[0].heldReason === 'duress' && m.store.outbox.length === 0);

  /* 422 at landing -> refused, dropped, no retry */
  const sent2 = [];
  const r2 = rig(function (url, opts) {
    sent2.push({ url: url, body: opts && opts.body ? JSON.parse(opts.body) : null });
    if (url === 'http://api.test/api/payments/demo') return Promise.resolve(jsonRes(422, { error: 'payment exceeds the per-transaction limit', code: 'LIMIT_PER_TX', limit: 1000 }));
    return Promise.resolve(jsonRes(201, { version: 1 }));
  });
  r2.m.engine.notePayment({ id: 'BIOM-PAY-1002', biomId: 'TSGB1', amount: 5000, store: 'Rig Store', duress: false, ts: 1796115000000 });
  await r2.m.engine.flush(); await tick();
  check('PAYMENT a 422 LIMIT_* landing fires onPaymentRefused with the record and drops the item (no retry storm)',
    r2.m.seen.refused.length === 1 && r2.m.seen.refused[0].record.id === 'BIOM-PAY-1002' && r2.m.seen.refused[0].body.code === 'LIMIT_PER_TX' && r2.m.store.outbox.length === 0 &&
    sent2.filter(function (s) { return s.url === 'http://api.test/api/payments/demo'; }).length === 1);

  /* cancel + claim + banks */
  const sent3 = [];
  const r3 = rig(function (url, opts) {
    sent3.push({ url: url, body: opts && opts.body ? JSON.parse(opts.body) : null, method: opts && opts.method });
    if (url === 'http://api.test/api/payments/demo/cancel') return Promise.resolve(jsonRes(200, { ok: true, payment: { id: 'BIOM-PAY-1001', state: 'cancelled', cancelledBy: 'customer' } }));
    if (url === 'http://api.test/api/profiles/claim') return Promise.resolve(jsonRes(201, { ok: true, biomId: 'TSGB7', version: 9, resetEpoch: 0 }));
    if (url === 'http://api.test/api/profiles/banks') return Promise.resolve(jsonRes(200, { ok: true, count: 1, profiles: [{ biomId: 'TSGB7', edccCodes: ['QUJD'] }] }));
    return Promise.resolve(jsonRes(201, { version: 1 }));
  });
  const cancelRes = await r3.m.engine.cancelPayment('BIOM-PAY-1001');
  const cancelPost = sent3.find(function (s) { return s.url === 'http://api.test/api/payments/demo/cancel'; });
  check('PAYMENT cancelPayment POSTs the id to /api/payments/demo/cancel and reconciles the returned view',
    !!cancelPost && cancelPost.body.id === 'BIOM-PAY-1001' && !!cancelRes && cancelRes.status === 200 &&
    r3.m.seen.payStates.length === 1 && r3.m.seen.payStates[0].state === 'cancelled');
  const claimRes = await r3.m.engine.claimProfile('TSGB7', 'scan-uuid-1', 'left');
  const claimPost = sent3.find(function (s) { return s.url === 'http://api.test/api/profiles/claim'; });
  check('RECOVERY claimProfile POSTs { biomId, scanId, hand } and seeds the versions map from the claim',
    !!claimPost && claimPost.body.biomId === 'TSGB7' && claimPost.body.scanId === 'scan-uuid-1' && claimPost.body.hand === 'left' &&
    !!claimRes && claimRes.body.ok === true && r3.m.store.versions['TSGB7'] === 9);
  const banks = await r3.m.engine.fetchBanks();
  check('RECOVERY fetchBanks GETs /api/profiles/banks and resolves the parsed body',
    !!banks && banks.ok === true && Array.isArray(banks.profiles) && banks.profiles[0].biomId === 'TSGB7');

  /* pull payStates */
  const r4 = rig(function (url, opts) {
    if (url.indexOf('/api/profiles?summary=1') !== -1) {
      return Promise.resolve(jsonRes(200, { ok: true, profiles: [{ biomId: 'TSGB1', version: 1, payStates: [{ id: 'BIOM-PAY-1001', state: 'cancelled' }] }] }));
    }
    return Promise.resolve(jsonRes(200, { ok: true, profiles: [] }));
  });
  r4.m.store.versions['TSGB1'] = 1;
  await r4.m.engine.pull(); await tick();
  check('PAYMENT a pull row\'s payStates reach onPayStates by profile (admin cancel / lazy settle)',
    r4.m.seen.pulledPayStates.length === 1 && r4.m.seen.pulledPayStates[0].biomId === 'TSGB1' &&
    r4.m.seen.pulledPayStates[0].states[0].id === 'BIOM-PAY-1001' && r4.m.seen.pulledPayStates[0].states[0].state === 'cancelled');
}

async function scanTests() {
  const sent = [];
  const { m } = rig(function (url, opts) {
    sent.push({ url: url, body: opts && opts.body ? JSON.parse(opts.body) : null });
    return Promise.resolve(jsonRes(201, {}));
  });
  const landedId = await m.engine.noteScanTracked({ kind: 'identify', profileName: 'Rig Person', biomId: 'TSGB7', hand: 'left', edccScore: 0.5, palmnetScore: null, result: 'Verified' });
  const scanPost = sent.find(function (s) { return s.url === 'http://api.test/api/scans'; });
  check('SCAN noteScanTracked resolves the LANDED record id — the id the claim evidence names',
    typeof landedId === 'string' && !!scanPost && scanPost.body.id === landedId && scanPost.body.kind === 'identify');
  m.engine.noteScan({ kind: 'money-auth', profileName: 'Rig Person', biomId: 'TSGB1', hand: 'left', edccScore: 0.5, palmnetScore: 0.7, result: 'Verified', duress: true });
  m.engine.noteScan({ kind: 'money-auth', profileName: 'Rig Person', biomId: 'TSGB1', hand: 'right', edccScore: 0.5, palmnetScore: 0.7, result: 'Verified' });
  await m.engine.flush(); await tick();
  const moneyPosts = sent.filter(function (s) { return s.url === 'http://api.test/api/scans' && s.body.kind === 'money-auth'; });
  check('SCAN a duress money-auth carries duress:true on its record; an ordinary one carries no duress field',
    moneyPosts.length === 2 && moneyPosts[0].body.duress === true && !('duress' in moneyPosts[1].body));

  /* A merits refusal that drops the item (the blocked-403
     branch): the waiter settles as not landed at once. A
     retry-ladder answer (5xx / plain 400) instead settles
     through noteScanTracked's two-minute backstop — the
     shipped retry discipline is not overridden for recovery. */
  const r2 = rig(function () { return Promise.resolve(jsonRes(403, { error: 'account blocked', blocked: true, biomId: 'TSGB7' })); });
  const refusedId = await r2.m.engine.noteScanTracked({ kind: 'identify', profileName: 'Rig Person', biomId: 'TSGB7', hand: 'left', edccScore: 0.5, palmnetScore: null, result: 'Verified' });
  check('SCAN noteScanTracked resolves null when the server refuses the record (the claim cannot proceed)',
    refusedId === null);
}


/* ---------------- vault duress sealing (behaviour) ---------------- */
function sliceBetween(src, a, b) {
  const i = src.indexOf(a);
  if (i === -1) return '';
  const j = src.indexOf(b, i + a.length);
  return j === -1 ? src.slice(i) : src.slice(i, j);
}
async function sealTests() {
  const seg = sliceBetween(appSrc, 'function duressRefsOf', '/* The v61 conversion sweep');
  check('SEAL the duress vault transforms are extractable from app.js',
    seg.indexOf('function sealDuressBank') !== -1 && seg.indexOf('function unsealDuressBank') !== -1 && seg.indexOf('Vault.encryptProfileCore = function (core) {') !== -1);
  const testKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const VaultStub = { ready: true, kid: 'kid-test', ensureReady: function () { return Promise.resolve(true); }, revalidate: function () { return Promise.resolve(false); } };
  const fns = new Function('Vault', 'B', 'vaultDerive',
    seg + '\nreturn { sealDuressBank: sealDuressBank, unsealDuressBank: unsealDuressBank, vaultEncryptRow: vaultEncryptRow, vaultDecryptRows: vaultDecryptRows, encryptProfileCore: Vault.encryptProfileCore };')(VaultStub, B, function () { return Promise.resolve(testKey); });

  const person = { id: 'TSGB1', duressBank: { edccCodes: ['RFVSRVNTQQ=='], neuralEmbeddings: ['RFVSRVNTQg=='] } };
  const sealed = await fns.sealDuressBank(clone(person));
  check('SEAL sealDuressBank seals every duress string in the shared envelope',
    sealed.duressBank.edccCodes.every(function (s) { return B.bankEncIsSealed(s); }) &&
    sealed.duressBank.neuralEmbeddings.every(function (s) { return B.bankEncIsSealed(s); }));
  const opened = await fns.unsealDuressBank(sealed);
  check('SEAL unsealDuressBank round-trips the duress bank byte-for-byte',
    JSON.stringify(opened.duressBank) === JSON.stringify(person.duressBank));

  const rowPerson = { id: 'TSGB1', name: 'Rig Person', palmProfile: { v: 4, format: B.PALMPRINT_FORMAT, codes: ['Q0VERUY='], hand: 'right' }, duressBank: { edccCodes: ['RFVSRVNTQQ=='], neuralEmbeddings: [] } };
  const stored = await fns.vaultEncryptRow(clone(rowPerson));
  check('SEAL the DB write funnel seals the duress bank with the main bank (same pass)',
    stored.duressBank.edccCodes.every(function (s) { return B.bankEncIsSealed(s); }) &&
    stored.palmProfile.codes.every(function (s) { return B.bankEncIsSealed(s); }));
  const loaded = await fns.vaultDecryptRows([stored]);
  check('SEAL the DB read funnel restores the duress bank with the main bank',
    loaded[0].duressBank.edccCodes[0] === 'RFVSRVNTQQ==' && loaded[0].palmProfile.codes[0] === 'Q0VERUY=');

  const core = { biomId: 'TSGB1', edccCodes: ['Q0VERUY='], neuralEmbeddings: [], duressEdccCodes: ['RFVSRVNTQQ=='], duressNeuralEmbeddings: ['RFVSRVNTQg=='] };
  const sealedCore = await fns.encryptProfileCore(clone(core));
  check('SEAL encryptProfileCore seals the core duress lists in the same pass and stamps enc',
    !!sealedCore && sealedCore.enc === 'v1' &&
    sealedCore.duressEdccCodes.every(function (s) { return B.bankEncIsSealed(s); }) &&
    sealedCore.duressNeuralEmbeddings.every(function (s) { return B.bankEncIsSealed(s); }) &&
    sealedCore.edccCodes.every(function (s) { return B.bankEncIsSealed(s); }));
  const plainCore = await fns.encryptProfileCore({ biomId: 'TSGB1', edccCodes: ['Q0VERUY='], neuralEmbeddings: [] });
  check('SEAL a core without duress lists seals exactly as before (no duress keys invented)',
    !!plainCore && !('duressEdccCodes' in plainCore) && plainCore.edccCodes.every(function (s) { return B.bankEncIsSealed(s); }));
}

/* ---------------- wiring (source pins) ---------------- */
function wiringChecks() {
  /* enrol Safety-hand step */
  check('ENROL the Safety-hand step exists in the enrol flow (own card, optional, skippable)',
    htmlSrc.indexOf('id="enroll-safety"') !== -1 && htmlSrc.indexOf('Safety hand (optional)') !== -1 &&
    htmlSrc.indexOf('id="safetySkip"') !== -1 && htmlSrc.indexOf('id="safetyScan"') !== -1);
  const finSeg = sliceBetween(appSrc, 'function finishEnrollment(fromStep)', 'function mintEnrolledPerson(fail)');
  check('ENROL the offer stands between banking and minting (finishEnrollment shows the step before any mint)',
    finSeg.indexOf('showEnrollSafetyStep()') !== -1 && finSeg.indexOf('showEnrollSafetyStep()') < finSeg.indexOf('mintEnrolledPerson(fail)'));
  const mintSeg = sliceBetween(appSrc, 'function mintEnrolledPerson(fail)', 'function completeEnrolment(person, fail)');
  check('ENROL a captured Safety hand rides the new person as duressBank',
    mintSeg.indexOf('if (enrollDuress.bank) person.duressBank = enrollDuress.bank;') !== -1);
  const safetySeg = sliceBetween(appSrc, 'function runSafetyCapture()', 'function finishEnrollAfterSafety') || sliceBetween(appSrc, 'function runSafetyCapture()', "$('safetyStart')");
  check('ENROL the Safety capture refuses the main hand itself, with a plain retry line',
    safetySeg.indexOf('capHand === mainHand') !== -1 && safetySeg.indexOf('same hand as your main palm') !== -1);

  /* Strengthen Safety-hand section */
  check('STRENGTHEN the Safety-hand section exists on the Strengthen surface (state + enrol/replace/remove)',
    htmlSrc.indexOf('id="safetyCard"') !== -1 && htmlSrc.indexOf('id="safetyState"') !== -1 &&
    htmlSrc.indexOf('id="safetyEnrolBtn"') !== -1 && htmlSrc.indexOf('id="safetyRemoveBtn"') !== -1 &&
    appSrc.indexOf('function renderSafetySection(person)') !== -1 &&
    appSrc.indexOf('function runSafetyTopupCapture()') !== -1 &&
    appSrc.indexOf('function removeSafetyHand()') !== -1);
  const removeSeg = sliceBetween(appSrc, 'function removeSafetyHand()', 'function runTopupCapture()');
  check('STRENGTHEN removing sets duressBank null and re-emits the profile',
    removeSeg.indexOf('person.duressBank = null;') !== -1 && removeSeg.indexOf('Sync.noteProfile(person);') !== -1);

  /* money-auth duress paths */
  const paySeg = sliceBetween(appSrc, "$('wPayScan').addEventListener('click'", '/* ---------------- v71 bKash sandbox payment flow');
  check('WALLET PAY the verify runs genuine-first, then the Safety-hand bank on a judged non-verify',
    paySeg.indexOf('var runPayVerify = function (target, isDuress)') !== -1 &&
    paySeg.indexOf('personWithDuressTarget(fresh)') !== -1 &&
    paySeg.indexOf('duressRetryable(out)') !== -1 &&
    paySeg.indexOf('return runPayVerify(fresh, false);') !== -1);
  check('WALLET PAY a Safety-hand pass notes duress on the scan record and creates the payment held + noted',
    paySeg.indexOf('result: \'Verified\', duress: payDuress') !== -1 &&
    paySeg.indexOf('tx.payState = payStateAtCreation(payDuress, amount);') !== -1 &&
    paySeg.indexOf("DB.put('transactions', tx)") !== -1 &&
    paySeg.indexOf('Sync.notePayment({ id: tx.id') > paySeg.indexOf("DB.put('transactions', tx)"));
  const termSeg = sliceBetween(appSrc, 'function runTermScan()', "$('termScan').addEventListener('click', runTermScan);");
  check('TERMINAL PAY the terminal verify mirrors the wallet shape (genuine first, Safety-hand second, duress stamped on the outcome)',
    termSeg.indexOf('var runTermAttempt = function (target, isDuress)') !== -1 &&
    termSeg.indexOf('if (isDuress && verifiedNow) out.duress = true;') !== -1 &&
    termSeg.indexOf('duress: out.duress === true') !== -1 &&
    termSeg.indexOf('Sync.notePayment({ id: tx.id') > termSeg.indexOf("DB.put('transactions', tx)"));
  check('ENTRY the duress target is built at exactly the two money-auth sites — entry is NOT a duress surface',
    (appSrc.match(/= personWithDuressTarget\(/g) || []).length === 2);

  /* Activity */
  const histSeg = sliceBetween(appSrc, 'function renderHistList()', 'function showHistDetail(e)');
  check('ACTIVITY a held payment wears the Held chip (one badge, every hold reason)',
    histSeg.indexOf("e.payState === 'held'") !== -1 && histSeg.indexOf('<span class="badge warn">Held</span>') !== -1);
  const detailSeg = sliceBetween(appSrc, 'function showHistDetail(e)', "document.querySelectorAll('[data-hfilter]')");
  check('ACTIVITY the held detail offers Cancel through Sync.cancelPayment, shows the amount-hold release time, and never renders the hold reason',
    detailSeg.indexOf('id="histCancelPay"') !== -1 && detailSeg.indexOf('Sync.cancelPayment(e.payId)') !== -1 &&
    detailSeg.indexOf("e.heldReason === 'amount' && e.releaseAt") !== -1 &&
    detailSeg.indexOf('duress') === -1);
  check('COPY the word duress never appears in the customer-facing markup',
    htmlSrc.toLowerCase().indexOf('duress') === -1 && htmlSrc.indexOf('Safety hand') !== -1);

  /* recovery */
  check('RECOVERY the entry screen gains the quiet recovery button and the pre-entry recovery card',
    htmlSrc.indexOf('id="wRecoverOpen"') !== -1 && htmlSrc.indexOf('Recover an account on this device') !== -1 &&
    htmlSrc.indexOf('id="walletRecover"') !== -1 && htmlSrc.indexOf('Account recovered on this device.') !== -1);
  const identifySeg = sliceBetween(appSrc, 'function runRecoveryIdentify()', 'function completeRecoveryClaim(out, person)');
  check('RECOVERY step 2 fetches banks and identifies against the openable rows, storing nothing',
    identifySeg.indexOf('Sync.fetchBanks()') !== -1 && identifySeg.indexOf('streamIdentifyPalm($(\'recoverVideo\')') !== -1 &&
    identifySeg.indexOf("DB.put('people'") === -1);
  const claimSeg = sliceBetween(appSrc, 'function completeRecoveryClaim(out, person)', 'function runRecoveryOwnerScan()');
  check('RECOVERY the claim order is noteScan (tracked) -> claim -> store ONLY the matched person',
    claimSeg.indexOf('Sync.noteScanTracked({ kind: \'identify\'') !== -1 &&
    claimSeg.indexOf('Sync.claimProfile(person.id, scanId, hand)') > claimSeg.indexOf('Sync.noteScanTracked') &&
    claimSeg.indexOf("DB.put('people', person)") > claimSeg.indexOf('Sync.claimProfile'));
  check('RECOVERY the no-match line and the owner-approval refusal line read exactly as contracted',
    appSrc.indexOf('No account on this device matches that palm.') !== -1 &&
    appSrc.indexOf('The owner has not approved this recovery yet.') !== -1);
  const ownerSeg = sliceBetween(appSrc, 'function runRecoveryOwnerScan()', 'function pollRecoveryEmit(biomId, tries)');
  check('RECOVERY owner approval: live-summary check, fresh bank, reenrolNext consumed by the first emit',
    ownerSeg.indexOf('Sync.serverProfile(biomId)') !== -1 &&
    ownerSeg.indexOf('reenrolNext: true') !== -1 &&
    ownerSeg.indexOf('Sync.noteProfile(person);') !== -1 &&
    ownerSeg.indexOf('person.reenrolNext = false;') > ownerSeg.indexOf('Sync.noteProfile(person);'));
  const noteProfileSeg = sliceBetween(appSrc, 'function noteProfile(person, mark)', 'function noteAssignment(person)');
  check('RECOVERY the engine carries reenrolNext from the person flag into the emit (flush stamps reenrol:true)',
    appSrc.indexOf('if (person && person.reenrolNext === true)') !== -1 &&
    appSrc.indexOf('if (item.type === \'profile\' && (tombstonedIds[item.record.biomId] || item.reenrolNext)) bodyObj.reenrol = true;') !== -1);
}

(async function () {
  await emitTests();
  await paymentTests();
  await scanTests();
  await sealTests();
  wiringChecks();
  console.log(fail === 0 ? 'ALL v118 SECURITY TESTS PASSED (' + pass + ')' : fail + ' FAILURES, ' + pass + ' passed');
  process.exit(fail === 0 ? 0 : 1);
})().catch(function (e) {
  console.log('FAIL v118 suite crashed: ' + (e && e.stack || e));
  process.exit(1);
});
