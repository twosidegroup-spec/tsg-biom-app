/* TSG BIOM v114 — EDCC ENCODER MIGRATION.

   The v114 EDCC encoder's codes cannot be matched against banks
   written by the previous encoder (old bank vs new probe ~0.26,
   under the frozen 0.32 bar). Pre-v114 banks carry no encoder
   stamp. Proven here, mirroring the v55 neural-recovery suite's
   shape (behavioural extraction + source pins):

   (a) LEGACY ENTRY: a profile whose packed bank has no current
       encoder stamp is legacy. Its entry tap starts NO scan —
       zero match attempts against the legacy bank, no scan card,
       no session — and routes to the re-capture (the existing
       Strengthen capture in 'encoder' mode). The picker card
       says a re-scan is needed.
   (b) CURRENT ENTRY: a bank stamped with the running encoder
       version takes the normal Palm Scan to Enter path — the
       scan card opens, no re-capture is routed.
   (c) IMPOSTOR SAFETY: the re-capture replace decision refuses
       every CHECKED mismatch (hand gate; a neural leg that ran
       and failed — the impostor case, proven with the real
       guard on real fixtures). It allows the replace only on a
       guard pass or on the EDCC-leg-alone failure that a
       previous-encoder bank produces by construction. In the
       app, the replace writes only after the capture completes
       the enrol-quality path (B.selectPalmprintBurstCodes must
       yield its templates), and a refusal falls through to the
       unchanged guard-refusal path, which banks nothing.
   (d) STAMPS: enrolment, the legacy re-bank, re-registration
       and the re-capture replace all write
       encoderVersion = ENCODER_VERSION; a Strengthen merge
       only PRESERVES an existing stamp (merged codes still
       include the old templates). The stamp rides the profile
       object through the vault's seal/unseal clone, so it is
       stored with the profile and carried by every
       DB.put -> Sync.noteProfile emit of it.
   (e) SERVER PATH (source): the re-capture replace and every
       other stamped write go through DB.put('people', ...) +
       Sync.noteProfile(...) — the same emit as every bank
       write — so a server-pulled profile object carrying the
       stamp is judged by the identical predicate on arrival.
       (v114 integration: the additive encoderVersion field has
       since landed in B.syncProfileRecord and in the API
       whitelist; the travelling chain itself is proven in
       tests/v114-encoder-sync.test.js.)

   All numbers here are RIG numbers; the phone is the verdict. */
'use strict';
const fs = require('fs');
const path = require('path');
const B = require('../biometrics.js');

let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log('  ok  ' + name + (detail ? '  [' + detail + ']' : '')); }
  else { fail++; console.log('FAIL  ' + name + (detail ? '  [' + detail + ']' : '')); }
}
function info(msg) { console.log('  ..  ' + msg); }

const appSrc = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

function sliceBetween(src, startMarker, endMarker) {
  const a = src.indexOf(startMarker);
  if (a === -1) return '';
  const b = src.indexOf(endMarker, a + startMarker.length);
  return b === -1 ? src.slice(a) : src.slice(a, b);
}

/* ---------------- the migration module, extracted ------------- */
const modStart = appSrc.indexOf('/* ================= v114: EDCC ENCODER MIGRATION =================');
const modEnd = appSrc.indexOf('/* ================= end v114 encoder migration module ================= */');
check('MODULE the v114 encoder migration block is present', modStart !== -1 && modEnd > modStart);
const modSrc = appSrc.slice(modStart, modEnd);
const M = new Function(modSrc +
  '\nreturn { ENCODER_VERSION: ENCODER_VERSION, ENCODER_RESCAN_MSG: ENCODER_RESCAN_MSG, encoderBankLegacy: encoderBankLegacy, encoderStampProfile: encoderStampProfile, encoderRecaptureDecision: encoderRecaptureDecision };')();

check('MODULE the encoder version is the v114 stamp', M.ENCODER_VERSION === 'edcc-v114');
check('MODULE the one user message is plain and short — no engine words, no numbers',
  typeof M.ENCODER_RESCAN_MSG === 'string' && M.ENCODER_RESCAN_MSG.length <= 110 &&
  !/EDCC|encoder|template|0\.\d|threshold/i.test(M.ENCODER_RESCAN_MSG),
  M.ENCODER_RESCAN_MSG);

/* ---------------- the legacy predicate ------------------------ */
const bankLegacy = { v: 4, format: 'packed96', codes: ['QUJD'] };
const bankCurrent = { v: 4, format: 'packed96', codes: ['QUJD'], encoderVersion: 'edcc-v114' };
const bankOtherStamp = { v: 4, format: 'packed96', codes: ['QUJD'], encoderVersion: 'edcc-v999' };
check('PREDICATE an unstamped packed bank is legacy (pre-v114 banks carry no stamp)',
  M.encoderBankLegacy(bankLegacy) === true);
check('PREDICATE a bank stamped by another encoder version is legacy',
  M.encoderBankLegacy(bankOtherStamp) === true);
check('PREDICATE a bank stamped with the running version is NOT legacy',
  M.encoderBankLegacy(bankCurrent) === false);
check('PREDICATE no bank / no codes / missing profile is not legacy (nothing to migrate)',
  M.encoderBankLegacy(null) === false && M.encoderBankLegacy({}) === false &&
  M.encoderBankLegacy({ v: 4, format: 'packed96', codes: [] }) === false &&
  M.encoderBankLegacy({ v: 3, legacyCodes: ['QUJD'] }) === false);
check('PREDICATE stamping a bank makes it current, and returns the same object',
  (function () { const p = { codes: ['QUJD'] }; return M.encoderStampProfile(p) === p && M.encoderBankLegacy(p) === false; })());

/* ---------------- fixtures (v55 family) ----------------------- */
function lcg(seed) { let s = seed; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; }
const S = B.PALMPRINT_ROI_SIZE;
function roiImage(creases, seed, size, noiseAmp) {
  const rnd = lcg(seed); const noise = [];
  for (let i = 0; i < size * size; i++) noise.push((rnd() - 0.5) * noiseAmp);
  const g = new Array(size * size); const k = 128 / size;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const px = x * k, py = y * k;
    let v = 172 + Math.sin(px * 0.045 + 1.7) * 9 + Math.cos(py * 0.06 + 0.4) * 7;
    for (const c of creases) {
      if (c.vert) { const lx = c.a * py + c.b + Math.sin(py * c.f + c.p) * c.amp; const d = Math.abs(px - lx); if (d < 3) v -= (3 - d) * 30; }
      else { const ly = c.a * px + c.b + Math.sin(px * c.f + c.p) * c.amp; const d = Math.abs(py - ly); if (d < 3) v -= (3 - d) * 30; }
    }
    g[y * size + x] = Math.max(0, Math.min(255, Math.round(v + noise[y * size + x])));
  }
  return g;
}
const PALM_A = [{ a: 0.22, b: 26, f: 0.05, p: 1, amp: 3 }, { a: -0.35, b: 92, f: 0.04, p: 3, amp: 4 }, { a: 0.04, b: 62, f: 0.06, p: 5, amp: 3 }, { a: 0.55, b: 18, f: 0.05, p: 2, amp: 3, vert: true }];
const PALM_B = [{ a: -0.05, b: 38, f: 0.04, p: 2, amp: 5 }, { a: 0.18, b: 55, f: 0.07, p: 1, amp: 3 }, { a: -0.5, b: 118, f: 0.05, p: 4, amp: 4 }, { a: 0.85, b: 4, f: 0.04, p: 3, amp: 4, vert: true }];
function framesFor(creases, seed0) {
  const frames = [];
  for (let i = 0; i < 9; i++) {
    const roi = roiImage(creases, seed0 + i * 13, S, 10);
    frames.push({ openness: 2.0, code: B.palmprintEncode(roi, S, S), codeM: null, roi: roi, sharpness: 400 + i * 10, poseTag: null, poseDesc: null });
  }
  return frames;
}
function probesFor(creases, seed0) {
  return B.palmprintPackedCandidates(framesFor(creases, seed0)).list.map(function (c) { return c.words; });
}
function unit(v) { const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0)); return v.map((x) => x / n); }
function embFrom(seed, base, mix) {
  const rnd = lcg(seed); const v = [];
  for (let i = 0; i < 256; i++) { const r = rnd() * 2 - 1; v.push(base ? base[i] * mix + r * (1 - mix) : r); }
  return unit(v);
}
const embA = embFrom(11, null, 0);
const embB = embFrom(13, null, 0);
const burstA = B.selectPalmprintBurstCodes(framesFor(PALM_A, 5000));
const candA = probesFor(PALM_A, 9000);
const candB = probesFor(PALM_B, 9500);
check('FIXTURE enrolment bursts bank (precondition)', !!burstA);

/* A legacy bank holding palm A: EDCC templates, current-model
   neural embeddings, and NO encoder stamp. */
const legacyBankA = { v: 4, format: 'packed96', codes: burstA.codes, neural: B.palmnetBankFromEmbeddings([embA]) };
check('FIXTURE the legacy fixture bank is legacy by the predicate', M.encoderBankLegacy(legacyBankA) === true);

/* ---------------- (a)+(b): entry behaviour, extracted --------- */
/* openEntryScan + openEncoderRecapture, run with stubbed doors:
   showWalletScan counts scan-card opens (a match attempt can
   only happen inside its run callback, which the harness never
   invokes for the legacy profile — and for the legacy profile
   the card is never even opened), openTopup counts re-capture
   routings, streamVerifyPalm counts matcher runs. */
const entrySrc = sliceBetween(appSrc, 'function openEncoderRecapture', '/* v52: the balance card');
check('ENTRY the entry functions are extractable', entrySrc.indexOf('function openEntryScan') !== -1);
function makeEntry(people) {
  const calls = { scanCard: 0, recapture: [], verify: 0, noted: 0 };
  const walletPeopleCache = people;
  const factory = new Function('walletPeopleCache', 'encoderBankLegacy', 'showWalletScan', 'openTopup', 'streamVerifyPalm', 'Sync',
    entrySrc + '\nreturn { openEntryScan: openEntryScan };');
  const api = factory(
    walletPeopleCache,
    M.encoderBankLegacy,
    function () { calls.scanCard++; },
    function (id, mode) { calls.recapture.push(id + ':' + mode); },
    function () { calls.verify++; return Promise.resolve({}); },
    { noteScan: function () { calls.noted++; } }
  );
  return { api: api, calls: calls };
}
const personLegacy = { id: 'TSG-BIO-1', name: 'Legacy', palmProfile: legacyBankA };
const personCurrent = { id: 'TSG-BIO-2', name: 'Current', palmProfile: { v: 4, format: 'packed96', codes: burstA.codes, encoderVersion: M.ENCODER_VERSION } };
(function () {
  const e = makeEntry([personLegacy, personCurrent]);
  e.api.openEntryScan('TSG-BIO-1');
  check('(a) LEGACY entry routes to the re-capture and opens NO scan card — zero match attempts against the legacy bank',
    e.calls.recapture.length === 1 && e.calls.recapture[0] === 'TSG-BIO-1:encoder' &&
    e.calls.scanCard === 0 && e.calls.verify === 0 && e.calls.noted === 0,
    JSON.stringify(e.calls));
  e.api.openEntryScan('TSG-BIO-2');
  check('(b) CURRENT entry opens the normal entry scan and routes NO re-capture',
    e.calls.scanCard === 1 && e.calls.recapture.length === 1,
    JSON.stringify(e.calls));
})();
check('(a) ENTRY the encoder gate sits before the scan card in openEntryScan (source)',
  entrySrc.indexOf('if (encoderBankLegacy(person.palmProfile)) { openEncoderRecapture(personId); return; }') !== -1 &&
  entrySrc.indexOf('encoderBankLegacy(person.palmProfile)') < entrySrc.indexOf('showWalletScan({'));
check('(a) PICKER a legacy card says a re-scan is needed; the blocked view-only line is untouched',
  appSrc.indexOf("'Palm re-scan needed — tap to re-scan your palm'") !== -1 &&
  appSrc.indexOf("'Blocked — tap to view your wallet (view only)'") !== -1 &&
  sliceBetween(appSrc, 'function renderWalletProfiles', 'function openWalletDirect').indexOf('encoderBankLegacy(p.palmProfile)') !== -1);

/* ---------------- (c): the replace decision ------------------- */
/* The impostor: palm B presented to palm A's legacy bank. The
   real guard checks BOTH legs and fails both — a checked
   mismatch, so the decision must be 'refuse'. */
const gImpostor = B.bankingGuardCheck(legacyBankA, { edccProbes: candB, neuralEmbeddings: [embB] });
check('(c) FIXTURE the impostor guard run is a checked failure on both legs',
  gImpostor.status === 'fail' && gImpostor.edccChecked === true && gImpostor.neuralChecked === true,
  JSON.stringify({ s: gImpostor.status, e: gImpostor.edccChecked, n: gImpostor.neuralChecked }));
check('(c) an impostor capture can NOT replace the bank (checked neural mismatch => refuse)',
  M.encoderRecaptureDecision(gImpostor) === 'refuse');
check('(c) a hand-gate refusal can NOT replace the bank',
  M.encoderRecaptureDecision({ status: 'fail', handGate: true, edccChecked: false, neuralChecked: false }) === 'refuse');
check('(c) an uncheckable guard can NOT replace the bank (no evidence, no overwrite)',
  M.encoderRecaptureDecision({ status: 'uncheckable', handGate: false, edccChecked: false, neuralChecked: false }) === 'refuse' &&
  M.encoderRecaptureDecision(null) === 'refuse');
check('(c) the owner case the migration exists for: EDCC leg alone checked and failed (previous-encoder bank, no neural bank) => replace allowed',
  M.encoderRecaptureDecision({ status: 'fail', handGate: false, edccChecked: true, neuralChecked: false }) === 'replace');
check('(c) a guard pass (either leg) => replace allowed',
  M.encoderRecaptureDecision({ status: 'pass', handGate: false, edccChecked: true, neuralChecked: true }) === 'replace' &&
  (function () {
    const g = B.bankingGuardCheck(legacyBankA, { edccProbes: candA, neuralEmbeddings: [embA] });
    return g.status === 'pass' && M.encoderRecaptureDecision(g) === 'replace';
  })());
const topupSrc = sliceBetween(appSrc, 'function runTopupCapture()', '/* ---------------- v53 owner re-registration');
check('(c) APP the replace branch requires the launch flag, this profile, a still-legacy bank AND the decision (source)',
  topupSrc.indexOf("encoderRecapturePersonId && encoderRecapturePersonId === person.id && encoderBankLegacy(person.palmProfile) && encoderRecaptureDecision(guard) === 'replace'") !== -1 &&
  topupSrc.indexOf('return bankEncoderRecapture(person, res, good, captureHand, guard, captureMs);') !== -1 &&
  topupSrc.indexOf('encoderRecaptureDecision(guard)') < topupSrc.indexOf("if (guard.status === 'fail')"));
const bankRecapSrc = sliceBetween(appSrc, 'function bankEncoderRecapture', 'function bankReRegistration');
check('(c) APP the replace banks only through the enrol-quality selection — no selection, no write (source)',
  bankRecapSrc.indexOf('var sel = B.selectPalmprintBurstCodes(res.results);') !== -1 &&
  bankRecapSrc.indexOf('if (!sel)') !== -1 &&
  bankRecapSrc.indexOf('if (!sel)') < bankRecapSrc.indexOf("DB.put('people', updated)") &&
  bankRecapSrc.indexOf('codes: sel.codes') !== -1 &&
  bankRecapSrc.indexOf('mergePalmprintProfileCodes') === -1);
check('(c) APP the replace REPLACES the codes and stamps the new bank (source)',
  bankRecapSrc.indexOf('encoderVersion: ENCODER_VERSION') !== -1 &&
  bankRecapSrc.indexOf('Object.assign({}, person, { palmProfile: profile })') !== -1);

/* ---------------- the grant (source, v55 pattern) ------------- */
const openTopupSrc = sliceBetween(appSrc, 'function openTopup', 'function startTopupCamera');
check('GRANT the encoder grant fires only for an encoder launch on a still-legacy bank',
  openTopupSrc.indexOf("var encoderGrant = mode === 'encoder' && encoderBankLegacy(person.palmProfile);") !== -1 &&
  openTopupSrc.indexOf("if (encoderGrant) { recoveryPersonId = personId; recoveryVia = 'encoder'; encoderRecapturePersonId = personId; }") !== -1);
check('GRANT every ordinary launch clears the flag first (no leakage into Strengthen / Neural captures)',
  openTopupSrc.indexOf('encoderRecapturePersonId = null;') !== -1 &&
  openTopupSrc.indexOf('encoderRecapturePersonId = null;') < openTopupSrc.indexOf('var encoderGrant'));
check('GRANT the one message is shown on the re-capture page, and only under the grant',
  openTopupSrc.indexOf("if (encoderGrant) $('topMsg').innerHTML = '<div class=\"notice\">' + ENCODER_RESCAN_MSG + '</div>';") !== -1 &&
  (appSrc.match(/ENCODER_RESCAN_MSG/g) || []).length === 2); // exactly two occurrences in the app: the definition and this one show site — the message is shown in one place only

/* ---------------- (d): stamps on every bank write ------------- */
check('(d) STAMP enrolment writes the stamp on the new bank',
  appSrc.indexOf('enroll.palm = { v: 4, format: B.PALMPRINT_FORMAT, codes: sel.codes, hand: capHand, encoderVersion: ENCODER_VERSION }') !== -1);
check('(d) STAMP the legacy-format re-bank writes the stamp (fresh codes)',
  appSrc.indexOf('var reProfile = { v: 4, format: B.PALMPRINT_FORMAT, codes: merged.codes, hand: captureHand, encoderVersion: ENCODER_VERSION }') !== -1);
check('(d) STAMP re-registration writes the stamp (fresh codes)',
  appSrc.indexOf('var profile = { v: 4, format: B.PALMPRINT_FORMAT, codes: codes, hand: hand, encoderVersion: ENCODER_VERSION }') !== -1);
check('(d) STAMP a Strengthen merge only PRESERVES an existing stamp — it never earns one',
  appSrc.indexOf('if (person.palmProfile.encoderVersion) profile.encoderVersion = person.palmProfile.encoderVersion;') !== -1 &&
  sliceBetween(appSrc, 'var profile = { v: 4, format: B.PALMPRINT_FORMAT, codes: merged.codes };', 'var updated = Object.assign({}, person, { palmProfile: profile });').indexOf('encoderVersion: ENCODER_VERSION') === -1);
check('(d) STAMP the neural-only top-up never stamps (it does not rewrite EDCC codes)',
  (function () {
    const s = sliceBetween(appSrc, "if (topupMode === 'neural') {", 'var merged = B.mergePalmprintProfileCodes');
    return s.length > 500 && s.indexOf('encoderVersion') === -1;
  })());

/* The stamp survives the vault load boundary: bankDecryptPerson
   clones the profile key-by-key, so a stamped profile comes back
   stamped (and an unstamped one comes back unstamped — legacy
   detection survives storage exactly as written). */
B.bankDecryptPerson({ id: 'TSG-BIO-7', palmProfile: { v: 4, format: 'packed96', codes: ['QUJD'], encoderVersion: 'edcc-v114' } }, function () { return Promise.resolve(null); })
  .then(function (r1) {
    check('(d) STORE the stamp rides the vault unseal clone — a stamped bank loads as current',
      r1.person.palmProfile.encoderVersion === 'edcc-v114' && M.encoderBankLegacy(r1.person.palmProfile) === false);
    return B.bankDecryptPerson({ id: 'TSG-BIO-8', palmProfile: { v: 4, format: 'packed96', codes: ['QUJD'] } }, function () { return Promise.resolve(null); });
  })
  .then(function (r2) {
    check('(d) STORE an unstamped bank loads unstamped — legacy detection survives storage',
      r2.person.palmProfile.encoderVersion === undefined && M.encoderBankLegacy(r2.person.palmProfile) === true);

    /* ---------------- (e): the server path -------------------- */
    check('(e) SERVER the replace writes through the same DB.put + Sync.noteProfile emit as every bank write',
      bankRecapSrc.indexOf("DB.put('people', updated)") !== -1 && bankRecapSrc.indexOf('Sync.noteProfile(updated)') !== -1);
    check('(e) SERVER a pulled profile is judged by the same predicate — the stamp is a field on palmProfile itself (source: the predicate reads profile.encoderVersion, nothing device-local)',
      modSrc.indexOf('profile.encoderVersion !== ENCODER_VERSION') !== -1 &&
      modSrc.indexOf('localStorage.getItem') === -1);

    info('rig only: extracted entry/decision behaviour on synthetic fixtures + source pins. The phone verdict — a real pre-v114 wallet prompting once, re-scanning, and opening normally after — is the real-world proof, and it has not been claimed here.');
    console.log(fail === 0 ? 'ALL v114 ENCODER-MIGRATION TESTS PASSED (' + pass + ')' : fail + ' FAILURES, ' + pass + ' passed');
    process.exit(fail === 0 ? 0 : 1);
  })
  .catch(function (e) {
    console.log('FAIL  harness threw: ' + (e && e.message ? e.message : e));
    console.log('1 FAILURES (harness), ' + pass + ' passed');
    process.exit(1);
  });
