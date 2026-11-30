/* TSG Biom — v107 regression (Chairman's field case, 2026-11-30):
   TSG-BIO-2841's profile STILL did not land under v106 — the
   v106 laptop session produced exactly one signed write (a
   scored verify, deviceKind 'desktop') and no profile POST was
   ever attempted. The v107 variant rig (real app in real
   Chromium against the real API, browser stores seeded per
   variant — ~/workspace/tsg-biom-team/profile-lag-v107/)
   enumerated the vault-record space and proved the seal is the
   single point of failure, in THREE shapes v106 did not cover:

   - V4: the record carries a CryptoKey OBJECT of the wrong
     algorithm/usages and no raw material. Pre-v107 init
     declared Vault.ready on the object's mere presence
     (vaultApplyRecord: ready = !!key), so every derivation
     rejected and every profile emit died at the seal gate —
     while scans, which never seal, flowed. Field signature
     reproduced exactly.
   - V5: same wrong object WITH the raw bytes beside it.
     Pre-v107 the F1 re-import ran only when NO key object
     existed, so the dead object vetoed the working raw
     material in the same record.
   - V6: NO record at all. The first-run mint imported the
     fresh HKDF key extractable=true, which WebCrypto forbids
     ("KDF keys must set extractable=false" — captured verbatim
     in the rig), so the mint rejected on every boot and a
     record-less device could never create a vault.

   The v107 fix validates keys BY USE, not by shape:
   - vaultKeyUsable() probe-derives before any key is trusted;
   - when raw material (exactly 32 bytes) exists, init ALWAYS
     re-imports from it — a stored object never vetoes it;
   - a stored object with no raw beside it is probe-validated;
     an unusable one routes to the same bounded F2 repair as a
     missing key (fresh vault only when no bank is sealed under
     the lost key; fail-closed otherwise — a sealed bank keeps
     the vault closed and the recovery sheet is the path);
   - the first-run mint imports non-extractable (nothing ever
     exports the key object; the recovery sheet is produced
     from the held raw bytes);
   - Vault.encryptProfileCore distrusts a key whose seal
     rejects at use time and revalidates ONCE (Vault.revalidate)
     before conceding null — fail-closed throughout: a
     plaintext core is never returned.
   Stamps: BUILD_STAMP / sw BUILD / CACHE / build.txt = v107;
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
const appSrc = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const swSrc = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
const buildTxt = fs.readFileSync(path.join(__dirname, '..', 'build.txt'), 'utf8').trim();

/* ---------- source pins ---------- */
function sourcePins() {
  console.log('--- v107 source pins ---');
  check('no extractable HKDF vault import remains anywhere (the V6 mint bug)',
    appSrc.indexOf('vaultImportKey(rawNew, true)') === -1 && appSrc.indexOf('vaultImportKey(rawBytes, true)') === -1);
  check('the first-run mint imports non-extractable',
    appSrc.indexOf('return B.vaultImportKey(rawNew, false).then(function (key) {\n          var fresh = { kid: kid, cryptoKey: key, raw: rawNew') !== -1);
  check('the probe validator exists and init uses it',
    appSrc.indexOf('function vaultKeyUsable(key)') !== -1 && appSrc.indexOf('vaultKeyUsable(rec.cryptoKey)') !== -1);
  check('raw material is always re-imported when present (no key-object veto)',
    appSrc.indexOf('if (rawBytes && rawBytes.length === 32) {') !== -1 &&
    appSrc.indexOf('rawBytes.length === 32 && !rec.cryptoKey') === -1);
  check('the seal site revalidates once on a use-time rejection',
    appSrc.indexOf('Vault.revalidate = function ()') !== -1 &&
    appSrc.indexOf('Vault.ready = false; Vault.key = null; Vault._deriveCache = {};') !== -1);
  check("app.js BUILD_STAMP is 'v110'", appSrc.indexOf("var BUILD_STAMP = 'v110';") !== -1);
  check("sw.js BUILD is 'v108' and CACHE is 'tsg-biom-shell-v110'",
    swSrc.indexOf("const BUILD = 'v110';") !== -1 && swSrc.indexOf("const CACHE = 'tsg-biom-shell-v110';") !== -1);
  check("build.txt serves 'v110'", buildTxt === 'v110');
  check("APP_DATA_VERSION stays 'v95' (the v103 law)", appSrc.indexOf("APP_DATA_VERSION = 'v95'") !== -1);
}

/* ---------- the Vault, extracted real code, fake IDB ---------- */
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
const PLAIN_PERSON = { id: 'TSG-BIO-2841', palmProfile: { codes: ['QUJD'], neural: { embeddings: ['R0hJ'] } } };
function sealedPerson(kid) {
  return { id: 'TSG-BIO-2841', palmProfile: { codes: ['enc.v1.' + kid + '.QUJDRA=='], neural: { embeddings: [] } } };
}
async function wrongKey() {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function sealWorks(v, label) {
  const sealed = await v.Vault.encryptProfileCore({ biomId: 'TSG-BIO-2841', edccCodes: ['QUJD'], neuralEmbeddings: [] });
  check(label + ': the vault seals a profile core (enc v1)',
    !!sealed && sealed.enc === 'v1' && String(sealed.edccCodes[0]).indexOf('enc.v1.') === 0);
}

async function vaultCases() {
  console.log('--- v107 Vault key trust (extracted real code) ---');
  const raw = B.vaultGenerateRaw();
  const kid = await B.vaultKeyId(raw);

  // V6: no record at all → the mint must create a working vault
  {
    const holder = { rec: null };
    const v = loadVault(holder, [PLAIN_PERSON]);
    const ok = await v.Vault.init();
    check('V6 a record-less device mints a working vault at first init (extractable-mint bug fixed)',
      ok === true && v.Vault.ready === true && !!holder.rec && !!holder.rec.kid);
    await sealWorks(v, 'V6');
  }
  // V4: wrong key object, no raw, plaintext bank → probe rejects it, repair mints fresh
  {
    const holder = { rec: { key: 'main', kid: kid, cryptoKey: await wrongKey(), raw: null, wrapped: null, pendingAck: false, createdTs: 1795632112001 } };
    const v = loadVault(holder, [PLAIN_PERSON]);
    const ok = await v.Vault.init();
    check('V4 a present-but-unusable key object is NOT trusted: repair mints a fresh vault',
      ok === true && v.Vault.ready === true && v.Vault.kid !== kid);
    await sealWorks(v, 'V4');
  }
  // V4 fail-closed twin: wrong key object, no raw, SEALED bank → no mint, recovery-sheet territory
  {
    const holder = { rec: { key: 'main', kid: kid, cryptoKey: await wrongKey(), raw: null, wrapped: null, pendingAck: false, createdTs: 1795632112001 } };
    const v = loadVault(holder, [sealedPerson(kid)]);
    const ok = await v.Vault.init();
    check('V4-sealed an unusable key over a sealed bank stays fail-closed (no fresh mint)',
      ok === false && v.Vault.ready === false);
    const sealed = await v.Vault.encryptProfileCore({ biomId: 'TSG-BIO-2841', edccCodes: ['QUJD'], neuralEmbeddings: [] });
    check('V4-sealed the seal still resolves null, never a plaintext core', sealed === null);
  }
  // V5: wrong key object WITH the raw bytes → the raw wins, same kid, seal works
  {
    const holder = { rec: { key: 'main', kid: kid, cryptoKey: await wrongKey(), raw: raw, wrapped: null, pendingAck: true, createdTs: 1795632112001 } };
    const v = loadVault(holder, [PLAIN_PERSON]);
    const ok = await v.Vault.init();
    check('V5 raw material overrides a present-but-unusable key object (same kid kept)',
      ok === true && v.Vault.ready === true && v.Vault.kid === kid);
    await sealWorks(v, 'V5');
  }
  // completeSetup shape: stored HKDF key object, no raw → probe passes, no regression
  {
    const key = await B.vaultImportKey(raw, false);
    const holder = { rec: { key: 'main', kid: kid, cryptoKey: key, raw: null, wrapped: '{"v":1}', pendingAck: false, createdTs: 1795632112001 } };
    const v = loadVault(holder, []);
    const ok = await v.Vault.init();
    check('a healthy stored HKDF key (completed-setup shape) still opens on the probe',
      ok === true && v.Vault.ready === true && v.Vault.kid === kid);
    await sealWorks(v, 'healthy');
  }
  // F1 regression: raw bytes, null key → re-import readies the vault
  {
    const holder = { rec: { key: 'main', kid: kid, cryptoKey: null, raw: raw, wrapped: null, pendingAck: true, createdTs: 1795632112001 } };
    const v = loadVault(holder, []);
    const ok = await v.Vault.init();
    check('F1 regression: raw bytes with a null key still re-import and ready the vault',
      ok === true && v.Vault.ready === true && v.Vault.kid === kid);
  }
  // F2 regression: corrupt raw, plaintext bank → fresh mint
  {
    const holder = { rec: { key: 'main', kid: kid, cryptoKey: null, raw: new Uint8Array([1, 2, 3]), wrapped: null, pendingAck: true, createdTs: 1795632112001 } };
    const v = loadVault(holder, [PLAIN_PERSON]);
    const ok = await v.Vault.init();
    check('F2 regression: a dead record over plaintext banks still self-repairs',
      ok === true && v.Vault.ready === true && v.Vault.kid !== kid);
  }
  // Use-time revalidation: a key that degrades AFTER a healthy init is distrusted and replaced
  {
    const key = await B.vaultImportKey(raw, false);
    const holder = { rec: { key: 'main', kid: kid, cryptoKey: key, raw: raw, wrapped: null, pendingAck: true, createdTs: 1795632112001 } };
    const v = loadVault(holder, [PLAIN_PERSON]);
    const ok = await v.Vault.init();
    check('revalidation setup: healthy init', ok === true && v.Vault.ready === true);
    v.Vault.key = await wrongKey(); // the in-memory key degrades; the stored record is intact
    v.Vault._deriveCache = {};
    const sealed = await v.Vault.encryptProfileCore({ biomId: 'TSG-BIO-2841', edccCodes: ['QUJD'], neuralEmbeddings: [] });
    check('a seal rejected at use time revalidates once and seals on the revived vault',
      !!sealed && sealed.enc === 'v1' && v.Vault.ready === true);
  }
}

(async function () {
  sourcePins();
  await vaultCases();
  console.log('\nv107-vault-key-trust: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(function (e) { console.error('SUITE ERROR', e); process.exit(1); });
