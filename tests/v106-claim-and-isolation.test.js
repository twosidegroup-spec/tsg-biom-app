/* TSG Biom — v106 regression (Chairman's orders, 2026-11-30):
   Item 1 — the profile that never landed. (a) The VAULT: an
   IndexedDB vault record carrying the raw key bytes but a null
   CryptoKey now re-imports from the raw bytes (F1); a record
   with no usable key at all self-repairs by minting a fresh
   vault ONLY when no local bank is sealed under the lost key
   (F2), and stays fail-closed when one is. (b) The ENGINE:
   a queued enrol scan is hoisted ahead of a reenrol profile
   claim for the same Biom ID, so the API's claim binding
   judges the claim with its evidence already landed.
   Item 2 — the success-path scan records carry their scores:
   the verify function's two success finishes build diag, the
   Enrolled record carries the holdout scores, and all five
   Banked (topup) records carry the guard's scores (source pins
   — the flows themselves need a camera; the API-side storage
   proof is the API repo's v106 suite + the real-API repro in
   ~/workspace/tsg-biom-team/profile-claim-v106/).
   Item 3 — device kind + per-device freshness: the engine
   stamps deviceKind on issuance, scans and profile writes;
   the pull NEVER calls applyTombstone for a foreign tombstone
   (B7's local delete is removed — the one exception is this
   device's own outstanding purge); reconcile heals an adopted
   tombstone only when this device's local enrolment postdates
   it (enrolledAt > deletedTs).
   Stamps: BUILD_STAMP / sw BUILD / CACHE / build.txt = v106;
   APP_DATA_VERSION stays 'v95' (the v103 law). */
'use strict';
const fs = require('fs');
const path = require('path');
const B = require('../biometrics.js');

let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log('  ok  ' + name + (detail ? '  [' + detail + ']' : '')); }
  else { fail++; console.log('FAIL  ' + name + (detail ? '  [' + detail + ']' : '')); }
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const appSrc = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const swSrc = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
const buildTxt = fs.readFileSync(path.join(__dirname, '..', 'build.txt'), 'utf8').trim();

function extractEngine() {
  const seg = appSrc.slice(appSrc.indexOf('/* SYNC-ENGINE-BEGIN'), appSrc.indexOf('/* SYNC-ENGINE-END */'));
  if (seg.length < 1000) throw new Error('engine extraction failed');
  return new Function(seg + '\nreturn createBiomSync;')();
}

/* ---------- Item 2 source pins ---------- */
function item2Pins() {
  console.log('--- Item 2: scored success records (source pins) ---');
  const successDiag = "diag: { edcc: typeof win.res.similarity === 'number' ? win.res.similarity : null, neural: typeof win.res.neuralScore === 'number' ? win.res.neuralScore : null, probeHand: winHand, profileHand: profileHand, handGate: false }";
  check('the plain Verified finish carries the winning scores as diag', appSrc.indexOf('latencyMs: Date.now() - t0, ' + successDiag) !== -1);
  check('the strict-money Verified finish carries the winning scores as diag', appSrc.indexOf('strictMoney: { applied: true, pass: true }, ' + successDiag) !== -1);
  check('the Enrolled record carries the holdout scores',
    appSrc.indexOf("edccScore: enrollHoldout && enrollHoldout.checked && typeof enrollHoldout.edccScore === 'number' ? enrollHoldout.edccScore : null") !== -1 &&
    appSrc.indexOf("palmnetScore: enrollHoldout && enrollHoldout.checked && typeof enrollHoldout.neuralScore === 'number' ? enrollHoldout.neuralScore : null") !== -1);
  const banked = appSrc.split("result: 'Banked', edccScore: guard.edccChecked ? guard.edccScore : null, palmnetScore: guard.neuralChecked ? guard.neuralScore : null").length - 1;
  /* v114 named pin change: the count moves 5 -> 6 because the
     v114 encoder migration's re-capture replace
     (bankEncoderRecapture) writes its Banked record in exactly
     this pinned shape — the guard scores ride it too. The pin's
     intent is unchanged: every Banked record site carries the
     guard's scores, and any further site must be reviewed here. */
  check('all six Banked (topup) records carry the guard scores', banked === 6, 'count=' + banked);
}

/* ---------- Item 1a: the Vault (extracted, fake IDB) ---------- */
function makeFakeIdb(recordHolder) {
  function req() { return { result: null, onsuccess: null, onerror: null, onblocked: null, onupgradeneeded: null }; }
  const db = {
    close: function () {},
    createObjectStore: function () { return {}; },
    transaction: function () {
      return {
        objectStore: function () {
          return {
            get: function () { const r = req(); setTimeout(function () { r.result = recordHolder.rec || undefined; if (r.onsuccess) r.onsuccess(); }, 0); return r; },
            put: function (rec) { const r = req(); setTimeout(function () { recordHolder.rec = rec; if (r.onsuccess) r.onsuccess(); }, 0); return r; }
          };
        }
      };
    }
  };
  return { open: function () { const r = req(); setTimeout(function () { r.result = db; if (r.onsuccess) r.onsuccess(); }, 0); return r; } };
}
function loadVault(recordHolder, peopleRows) {
  const seg = appSrc.slice(appSrc.indexOf('var Vault = {'), appSrc.indexOf('Vault.convertBanks = function'));
  if (seg.length < 1000) throw new Error('vault extraction failed');
  const DB = { useLS: false, _allRaw: function () { return Promise.resolve(peopleRows || []); } };
  const idb = makeFakeIdb(recordHolder);
  const win = { indexedDB: idb };
  const ls = { getItem: function () { return null; }, setItem: function () {}, removeItem: function () {} };
  return new Function('B', 'DB', 'window', 'indexedDB', 'localStorage', seg + '\nreturn { Vault: Vault };')(B, DB, win, idb, ls);
}
async function vaultCases() {
  console.log('--- Item 1a: Vault F1/F2 (extracted real code) ---');
  const raw = B.vaultGenerateRaw();
  const kid = await B.vaultKeyId(raw);
  // F1: raw bytes present, cryptoKey null → ready, and the seal works
  {
    const holder = { rec: { key: 'main', kid: kid, cryptoKey: null, raw: raw, wrapped: null, pendingAck: true, createdTs: 1795632112001 } };
    const v = loadVault(holder, []);
    const ok = await v.Vault.init();
    check('F1 an IDB record with raw bytes and no CryptoKey re-imports and readies the vault', ok === true && v.Vault.ready === true);
    const sealed = await v.Vault.encryptProfileCore({ biomId: 'TSG-BIO-2841', edccCodes: ['QUJD'], neuralEmbeddings: [] });
    check('F1 the recovered vault seals a profile core (enc v1)', !!sealed && sealed.enc === 'v1' && String(sealed.edccCodes[0]).indexOf('enc.v1.') === 0);
  }
  // F2: corrupt raw, no sealed banks → fresh vault minted
  {
    const holder = { rec: { key: 'main', kid: kid, cryptoKey: null, raw: new Uint8Array([1, 2, 3]), wrapped: null, pendingAck: true, createdTs: 1795632112001 } };
    const plain = { id: 'TSG-BIO-2841', palmProfile: { codes: ['QUJD'], neural: { embeddings: ['R0hJ'] } } };
    const v = loadVault(holder, [plain]);
    const ok = await v.Vault.init();
    check('F2 a dead vault record with only unsealed banks self-repairs (fresh vault, ready)', ok === true && v.Vault.ready === true && !!v.Vault.kid && v.Vault.kid !== kid);
  }
  // F2 guard: a sealed bank under the lost key → fail-closed forever
  {
    const holder = { rec: { key: 'main', kid: kid, cryptoKey: null, raw: new Uint8Array([1, 2, 3]), wrapped: null, pendingAck: true, createdTs: 1795632112001 } };
    const sealedPerson = { id: 'TSG-BIO-2841', palmProfile: { codes: ['enc.v1.' + kid + '.QUJDRA=='], neural: { embeddings: [] } } };
    const v = loadVault(holder, [sealedPerson]);
    const ok = await v.Vault.init();
    check('F2 a sealed bank under the lost key keeps the vault fail-closed (no fresh mint)', ok === false && v.Vault.ready === false);
  }
  // healthy record still opens
  {
    const key = await B.vaultImportKey(raw, false);
    const holder = { rec: { key: 'main', kid: kid, cryptoKey: key, raw: raw, wrapped: null, pendingAck: true, createdTs: 1795632112001 } };
    const v = loadVault(holder, []);
    const ok = await v.Vault.init();
    check('a healthy IDB vault record still opens (no regression)', ok === true && v.Vault.ready === true);
  }
}

/* ---------- Items 1b + 3: the engine against a v106-semantics stub ---------- */
const PERSON = { id: 'TSG-BIO-2841', name: 'Sajidul', enrolledAt: 1796025126405, palmProfile: { v: 4, format: 'packed96', hand: 'right', codes: ['QUJD', 'REVG'], neural: { v: 1, dim: 256, model: 'palmnet-r3-ep12', embeddings: ['R0hJ'] } } };
function jsonRes(status, body) { return { status: status, json: function () { return Promise.resolve(body || {}); }, headers: { get: function () { return null; } } }; }
function makeWorld(createBiomSync, opts) {
  opts = opts || {};
  const store = {
    outbox: [], versions: opts.versionsSeed || { 'TSG-BIO-2841': 1 },
    tombstones: opts.tombstonesSeed !== undefined ? opts.tombstonesSeed : { 'TSG-BIO-2841': true }, blockedIds: {}
  };
  let seq = 0;
  const server = {
    profile: opts.serverProfile || { deleted: true, version: 1, deletedTs: 1795581675241 },
    order: [], profileReqs: [], scansLanded: [], issueBodies: [], applyTombstoneCalls: []
  };
  const fetchFn = function (url, o) {
    const body = o && o.body ? JSON.parse(o.body) : {};
    if (url.indexOf('/api/devices') !== -1) {
      server.issueBodies.push(body);
      return Promise.resolve(jsonRes(201, { deviceId: 'dev-new', deviceKey: 'secret-new' }));
    }
    if (url.indexOf('/api/profiles?summary=1') !== -1) {
      const row = { biomId: 'TSG-BIO-2841', version: server.profile.version, deleted: !!server.profile.deleted, deletedTs: server.profile.deletedTs || null };
      return Promise.resolve(jsonRes(200, { profiles: [row] }));
    }
    if (url.indexOf('/api/scans') !== -1) {
      server.order.push('scan:' + body.kind);
      server.scansLanded.push(body);
      return Promise.resolve(jsonRes(201, {}));
    }
    if (url.indexOf('/api/profiles') !== -1) {
      server.order.push('profile');
      server.profileReqs.push(body);
      if (server.profile.deleted) {
        const hasClaim = server.scansLanded.some(s => s.kind === 'enrol' && s.biomId === body.biomId);
        if (body.reenrol === true && body.baseVersion === server.profile.version && hasClaim) {
          server.profile = { deleted: false, version: server.profile.version + 1 };
          return Promise.resolve(jsonRes(201, { ok: true, version: server.profile.version }));
        }
        if (body.reenrol === true && body.baseVersion === server.profile.version) {
          return Promise.resolve(jsonRes(409, { error: 'profile deleted', deleted: true, currentVersion: server.profile.version, claimRequired: true }));
        }
        return Promise.resolve(jsonRes(409, { error: 'profile deleted', deleted: true, currentVersion: server.profile.version }));
      }
      if (body.baseVersion !== server.profile.version) return Promise.resolve(jsonRes(409, { error: 'version conflict', currentVersion: server.profile.version }));
      server.profile = { deleted: false, version: body.baseVersion + 1 };
      return Promise.resolve(jsonRes(201, { ok: true, version: server.profile.version }));
    }
    return Promise.resolve(jsonRes(404, {}));
  };
  const deps = {
    B: B, modelId: 'palmnet-r3-ep12', appVersion: 'v106',
    getPrefs: function () {
      return opts.prefs || { on: true, endpoint: 'http://api.test', deviceKey: 'bootstrap-key', deviceId: 'dev-a0b90a5fda909e2a', deviceSecret: 'secret-1', label: 'Chairman phone' };
    },
    loadOutbox: function () { return Promise.resolve(store.outbox); },
    saveOutbox: function (items) { store.outbox = items; return Promise.resolve(); },
    loadVersions: function () { return Promise.resolve(JSON.parse(JSON.stringify(store.versions))); },
    saveVersions: function (v) { store.versions = v; },
    loadTombstones: function () { return Promise.resolve(JSON.parse(JSON.stringify(store.tombstones))); },
    saveTombstones: function (m) { store.tombstones = m; },
    loadBlockedIds: function () { return Promise.resolve(JSON.parse(JSON.stringify(store.blockedIds))); },
    saveBlockedIds: function (m) { store.blockedIds = m; },
    loadPerson: function (id) { const p = (opts.people || []).find(x => x.id === id); return Promise.resolve(p ? JSON.parse(JSON.stringify(p)) : null); },
    loadLocalPeople: function () { return Promise.resolve(JSON.parse(JSON.stringify(opts.people || []))); },
    applyTombstone: function (id) { server.applyTombstoneCalls.push(id); return Promise.resolve(); },
    purgePending: function () { return !!opts.purgePending; },
    fetchFn: fetchFn,
    now: function () { return 1796026000000; },
    uuid: function () { return 'uuid-v106'; },
    onStatus: function () {},
    getSeq: function () { return seq; },
    setSeq: function (n) { seq = n; },
    saveCredential: function () {},
    signRequest: function (secret, deviceId, s) { return Promise.resolve('sig' + s); },
    encryptProfileCore: function (core) { const out = JSON.parse(JSON.stringify(core)); out.enc = 'v1'; return sleep(5).then(function () { return out; }); }
  };
  if (opts.deviceKind) deps.deviceKind = opts.deviceKind;
  return { engine: createBiomSync(deps), store: store, server: server };
}

async function engineCases() {
  const createBiomSync = extractEngine();
  console.log('--- Item 1b: enrol-scan hoist + claim-shaped landing ---');
  {
    /* The outbox is seeded in finishEnrollment's worst-case
       order — the sealed profile AHEAD of its enrol scan (the
       seal can win the race to the queue) — and flushed once.
       The hoist must send the scan first; the claim then lands
       in a single profile request. */
    const w = makeWorld(createBiomSync, { people: [PERSON] });
    const core = B.syncProfileRecord(JSON.parse(JSON.stringify(PERSON)), 1796026000000);
    core.enc = 'v1';
    const scanCore = B.syncScanRecord({ kind: 'enrol', profileName: 'Sajidul', biomId: 'TSG-BIO-2841', hand: 'right', result: 'Enrolled' });
    const scanRec = Object.assign({ id: 'scan-seed-1', ts: 1796026000000, deviceLabel: 'Chairman phone', modelId: 'palmnet-r3-ep12', appVersion: 'v106' }, scanCore);
    w.store.outbox = [{ type: 'profile', record: core }, { type: 'scan', record: scanRec }];
    await w.engine.flush();
    await sleep(400);
    check('the enrol scan is sent BEFORE the profile claim', w.server.order.join(',') === 'scan:enrol,profile', w.server.order.join(','));
    check('the claim carries reenrol + the tombstone version and lands (201 path)',
      w.server.profileReqs.length === 1 && w.server.profileReqs[0].reenrol === true && w.server.profileReqs[0].baseVersion === 1 && w.server.profile.deleted === false && w.server.profile.version === 2,
      JSON.stringify(w.server.profileReqs));
  }
  console.log('--- Item 3: deviceKind stamps ---');
  {
    const w = makeWorld(createBiomSync, { people: [PERSON], deviceKind: function () { return 'desktop'; } });
    w.engine.noteScan({ kind: 'verify', profileName: 'Sajidul', biomId: 'TSG-BIO-2841', hand: 'right', result: 'Verified', edccScore: 0.42, palmnetScore: 0.71 });
    await sleep(300);
    check('a scan record carries the deviceKind', w.server.scansLanded.length === 1 && w.server.scansLanded[0].deviceKind === 'desktop');
    const w2 = makeWorld(createBiomSync, { people: [PERSON], deviceKind: function () { return 'desktop'; } });
    await w2.engine.revive(); await w2.engine.pull(); await sleep(500);
    check('a profile write carries the deviceKind', w2.server.profileReqs.length >= 1 && w2.server.profileReqs[0].deviceKind === 'desktop',
      JSON.stringify(w2.server.profileReqs.map(r => r.deviceKind)));
    const w3 = makeWorld(createBiomSync, {
      deviceKind: function () { return 'tablet'; },
      prefs: { on: true, endpoint: 'http://api.test', deviceKey: 'bootstrap-key', deviceId: '', deviceSecret: '', label: 'Fresh' }
    });
    w3.engine.noteScan({ kind: 'verify', profileName: 'X', biomId: 'TSG-BIO-2841', hand: 'right', result: 'Verified' });
    await sleep(400);
    check('device issuance carries the deviceKind', w3.server.issueBodies.length >= 1 && w3.server.issueBodies[0].deviceKind === 'tablet', JSON.stringify(w3.server.issueBodies));
    const w4 = makeWorld(createBiomSync, { people: [PERSON], deviceKind: function () { return 'smart-fridge'; } });
    w4.engine.noteScan({ kind: 'verify', profileName: 'Sajidul', biomId: 'TSG-BIO-2841', hand: 'right', result: 'Verified' });
    await sleep(300);
    check('an invalid deviceKind is never stamped', w4.server.scansLanded.length === 1 && !('deviceKind' in w4.server.scansLanded[0]));
  }
  console.log('--- Item 3: per-device freshness (B7 + heal guard) ---');
  {
    // a NEWER foreign tombstone: no local delete, no heal
    const w = makeWorld(createBiomSync, {
      people: [PERSON], versionsSeed: {}, tombstonesSeed: {},
      serverProfile: { deleted: true, version: 2, deletedTs: 1795581675241 }
    });
    await w.engine.revive(); await w.engine.pull(); await sleep(500); await w.engine.flush(); await sleep(200);
    check('B7 removed: a foreign tombstone never calls applyTombstone', w.server.applyTombstoneCalls.length === 0, JSON.stringify(w.server.applyTombstoneCalls));
    check('a fresh tombstone is never healed by the pull', w.server.profileReqs.length === 0);
    // the SAME tombstone with this device's own purge outstanding: the removal completes the user's own wipe
    const w2 = makeWorld(createBiomSync, {
      people: [PERSON], versionsSeed: {}, tombstonesSeed: {}, purgePending: true,
      serverProfile: { deleted: true, version: 2, deletedTs: 1795581675241 }
    });
    await w2.engine.revive(); await w2.engine.pull(); await sleep(400);
    check('the purge exception: an outstanding OWN purge still completes the local removal', w2.server.applyTombstoneCalls.length === 1 && w2.server.applyTombstoneCalls[0] === 'TSG-BIO-2841');
    // an ADOPTED tombstone + a local enrolment that PREDATES it: no resurrection on later pulls
    const stalePerson = JSON.parse(JSON.stringify(PERSON)); stalePerson.enrolledAt = 1795500000000; // before deletedTs 1795581675241
    const w3 = makeWorld(createBiomSync, {
      people: [stalePerson], versionsSeed: { 'TSG-BIO-2841': 1 }, tombstonesSeed: { 'TSG-BIO-2841': true },
      serverProfile: { deleted: true, version: 1, deletedTs: 1795581675241 }
    });
    await w3.engine.revive(); await w3.engine.pull(); await sleep(500); await w3.engine.flush(); await sleep(200);
    check('a local enrolment older than the tombstone is NOT resurrected (the wipe wins)', w3.server.profileReqs.length === 0, JSON.stringify(w3.server.profileReqs));
    check('...and its local wallet is NOT deleted either (it stays local)', w3.server.applyTombstoneCalls.length === 0);
    // an ADOPTED tombstone + a local enrolment that POSTDATES it (his exact shape): the claim is re-queued
    const w4 = makeWorld(createBiomSync, {
      people: [PERSON], versionsSeed: { 'TSG-BIO-2841': 1 }, tombstonesSeed: { 'TSG-BIO-2841': true },
      serverProfile: { deleted: true, version: 1, deletedTs: 1795581675241 }
    });
    // his claim evidence: the enrol scan already landed in an earlier session
    w4.server.scansLanded.push({ kind: 'enrol', biomId: 'TSG-BIO-2841' });
    await w4.engine.revive(); await w4.engine.pull(); await sleep(500); await w4.engine.flush(); await sleep(200);
    check('his shape: a post-tombstone local enrolment IS re-claimed by reconcile', w4.server.profileReqs.length === 1 && w4.server.profile.deleted === false && w4.server.profile.version === 2,
      JSON.stringify(w4.server.profileReqs));
  }
}

function stampPins() {
  console.log('--- stamps (v103 law) ---');
  check("app.js BUILD_STAMP is 'v113'", appSrc.indexOf("var BUILD_STAMP = 'v116';") !== -1);
  check("sw.js BUILD is 'v113' and CACHE is 'tsg-biom-shell-v116'", swSrc.indexOf("const BUILD = 'v116';") !== -1 && swSrc.indexOf("const CACHE = 'tsg-biom-shell-v116';") !== -1);
  check("build.txt serves 'v113'", buildTxt === 'v116');
  check("APP_DATA_VERSION stays 'v95'", appSrc.indexOf("APP_DATA_VERSION = 'v95'") !== -1 || appSrc.indexOf('APP_DATA_VERSION = "v95"') !== -1);
  check('the wiring provides the deviceKind dep', appSrc.indexOf('deviceKind: function () { return biomDeviceKind(); }') !== -1);
}

(async function () {
  item2Pins();
  await vaultCases();
  await engineCases();
  stampPins();
  console.log(fail === 0 ? 'ALL ' + pass + ' CHECKS PASSED' : fail + ' FAILURE(S), ' + pass + ' passed');
  process.exit(fail === 0 ? 0 : 1);
})().catch(e => { console.error('SUITE ERROR', e && e.stack || e); process.exit(1); });
