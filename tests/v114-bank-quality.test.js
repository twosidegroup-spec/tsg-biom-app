/* TSG BIOM G1 — BANK QUALITY (advisory only), 2026-12-01.
   Capture-time bank quality scoring: per-angle quality from
   signals already computed (v111 raw-ROI light/contrast,
   sharpness, openness), per-angle EDCC consistency against the
   rest of the bank (and, on Strengthen, against the stored
   bank), weak-angle flagging, a local-only record, and a
   re-capture prompt inside the existing Strengthen flow.
   NEUTRALITY is the point of this suite: the module advises
   capture and judges nothing — no verify/identify/money path
   reads it, no bar moves, the engine stays frozen. */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log('  ok  ' + name + (detail ? '  [' + detail + ']' : '')); }
  else { fail++; console.log('FAIL  ' + name + (detail ? '  [' + detail + ']' : '')); }
}

const appSrc = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const B = require(path.join(__dirname, '..', 'biometrics.js'));

/* RELEASE-STAMP UPDATE (v114 integration, 2026-12-01): G1 staged
   at v113 and pinned the stamps there; the v114 release stamp
   (BUILD_STAMP 'v114') supersedes that staging pin. */
check('VERSION stamps at v118 (G1 staged at v113; the v116 release stamp supersedes) (v118 named pin change) (v116 named pin change)',
  (appSrc.match(/BUILD_STAMP = '(v\d+)'/) || [])[1] === 'v118');
/* COMBINED-ENGINE ADOPTION UPDATE (v114 round, 2026-12-01): the
   frozen reference moves from the pre-v114 engine (666256b7...)
   to the v114 combined engine — the L1 hull-scoped glare delta +
   the P4 EDCC encoder/matcher delta, proven with no battery
   regression in the round's ENGINE-RESULTS — plus the additive
   encoderVersion field in syncProfileRecord (the engine's
   algorithm is unchanged by that field; the round's spot
   batteries re-proved the final file bit-identical in behaviour
   to the proven combined engine). G1's own neutrality is
   untouched: this module still reads the engine and judges
   nothing. */
check('ENGINE FROZEN biometrics.js byte-identical to the v114 combined engine',
  crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname, '..', 'biometrics.js'))).digest('hex') ===
  '002eb24cf0ee799f1ca713b8744394128fa48a91951a2f4190773f1633976a89');

/* ---------- the G1 module, extracted and driven ---------- */
const blockStart = appSrc.indexOf('/* ================= G1: bank-quality scoring');
const blockEnd = appSrc.indexOf('/* ================= end G1 bank-quality module ================= */');
check('MODULE the G1 block is present', blockStart !== -1 && blockEnd > blockStart);
const blockSrc = appSrc.slice(blockStart, blockEnd);
const store = {};
const localStorageStub = {
  getItem: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
  setItem: function (k, v) { store[k] = String(v); }
};
const M = new Function('B', 'localStorage', 'QUALITY_PALM_DARK', 'QUALITY_PALM_FLAT',
  blockSrc + '\nreturn { bankqFrameScore: bankqFrameScore, bankqAssess: bankqAssess, bankqForBurst: bankqForBurst, bankqSave: bankqSave, bankqLoad: bankqLoad, BANKQ_WEAK_LINE: BANKQ_WEAK_LINE, BANKQ_WEAK_SCORE: BANKQ_WEAK_SCORE };'
)(B, localStorageStub, 40, 7);

/* ---------- frame scoring ---------- */
const bright = { quality: { palmMean: 160, palmStd: 22 }, sharpness: 420, openness: 2.2 };
const dark = { quality: { palmMean: 42, palmStd: 8 }, sharpness: 60, openness: 1.6 };
check('SCORE a bright, sharp, open frame scores high', M.bankqFrameScore(bright) > 0.8, String(M.bankqFrameScore(bright)));
check('SCORE a dim, soft, barely-open frame scores low', M.bankqFrameScore(dark) < M.BANKQ_WEAK_SCORE, String(M.bankqFrameScore(dark)));
check('SCORE a frame with no signals scores null, never zero', M.bankqFrameScore({}) === null && M.bankqFrameScore(null) === null);
check('SCORE a partial-signal frame is scored on what it has',
  typeof M.bankqFrameScore({ sharpness: 300 }) === 'number');

/* ---------- weak-angle assessment (pure) ---------- */
const healthy = M.bankqAssess([
  { score: 0.9, simRest: 0.55, simBank: 0.5 },
  { score: 0.85, simRest: 0.52, simBank: 0.48 },
  { score: 0.88, simRest: 0.58, simBank: 0.51 }
]);
check('ASSESS a consistent, well-captured set has no weak angle', healthy.anyWeak === false);
const lowQ = M.bankqAssess([
  { score: 0.9, simRest: 0.55 }, { score: 0.2, simRest: 0.53 }, { score: 0.87, simRest: 0.56 }
]);
check('ASSESS a low-quality angle is flagged, the others are not',
  lowQ.anyWeak === true && lowQ.weak.length === 1 && lowQ.weak[0] === 1 && lowQ.angles[1].reasons.indexOf('low capture quality') !== -1);
const alien = M.bankqAssess([
  { score: 0.9, simRest: 0.55 }, { score: 0.9, simRest: 0.12 }, { score: 0.88, simRest: 0.57 }
]);
check('ASSESS an angle under the EDCC bar against its own bank is flagged',
  alien.weak.length === 1 && alien.weak[0] === 1);
const lowBank = M.bankqAssess([{ score: 0.9, simRest: 0.5, simBank: 0.2 }]);
check('ASSESS an angle scoring low against the stored bank is flagged (Strengthen signal)',
  lowBank.anyWeak === true);
check('ASSESS empty / missing input is a clean no-op',
  M.bankqAssess([]).anyWeak === false && M.bankqAssess(null).anyWeak === false);

/* ---------- burst integration on the real engine ---------- */
const S = B.PALMPRINT_ROI_SIZE;
function lcg(seed) { let s = seed; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; }
function roiImage(creases, seed) {
  const rnd = lcg(seed), k = 128 / S, g = new Array(S * S), noise = [];
  for (let i = 0; i < S * S; i++) noise.push((rnd() - 0.5) * 12);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const px = x * k, py = y * k;
    let v = 172 + Math.sin(px * 0.045 + 1.7) * 9 + Math.cos(py * 0.06 + 0.4) * 7;
    for (const c of creases) {
      if (c.vert) { const lx = c.a * py + c.b + Math.sin(py * c.f + c.p) * c.amp; const d = Math.abs(px - lx); if (d < 3) v -= (3 - d) * 30; }
      else { const ly = c.a * px + c.b + Math.sin(px * c.f + c.p) * c.amp; const d = Math.abs(py - ly); if (d < 3) v -= (3 - d) * 30; }
    }
    g[y * S + x] = Math.max(0, Math.min(255, Math.round(v + noise[y * S + x])));
  }
  return g;
}
const PALM_A = [{ a: 0.22, b: 26, f: 0.05, p: 1, amp: 3 }, { a: -0.35, b: 92, f: 0.04, p: 3, amp: 4 }, { a: 0.04, b: 62, f: 0.06, p: 5, amp: 3 }, { a: 0.55, b: 18, f: 0.05, p: 2, amp: 3, vert: true }];
const PALM_B = [{ a: 0.48, b: 12, f: 0.06, p: 4, amp: 4 }, { a: -0.12, b: 78, f: 0.05, p: 0, amp: 3 }, { a: 0.30, b: 44, f: 0.04, p: 2, amp: 5 }, { a: 0.30, b: 40, f: 0.06, p: 1, amp: 3, vert: true }];
function burstFrames(creases, seed0) {
  const frames = [];
  for (let i = 0; i < 9; i++) {
    const roi = roiImage(creases, seed0 + i);
    frames.push({ index: i, openness: 2.0, roi: roi, code: B.palmprintEncode(roi, S, S), sharpness: 200 + i * 10, quality: { palmMean: 150, palmStd: 20 } });
  }
  return frames;
}
const framesA = burstFrames(PALM_A, 1000);
const selA = B.selectPalmprintBurstCodes(framesA);
check('BURST fixture enrolment banks (precondition)', !!selA);
const goodBank = M.bankqForBurst(selA, framesA, null);
check('BURST a consistent genuine burst flags no weak angle',
  !!goodBank && goodBank.anyWeak === false && goodBank.angles.length === 3,
  goodBank ? JSON.stringify(goodBank.angles.map(a => a.simRest)) : 'null');
check('BURST every angle carries a real consistency score against the rest',
  !!goodBank && goodBank.angles.every(a => typeof a.simRest === 'number' && a.simRest >= B.PALMPRINT_THRESHOLD));
/* one alien angle among genuine picks: rebuild a sel whose third
   template is a different palm's, keeping the genuine frames */
const framesMix = burstFrames(PALM_A, 2000);
const alienRoi = roiImage(PALM_B, 777);
framesMix[8] = { index: 8, openness: 2.0, roi: alienRoi, code: B.palmprintEncode(alienRoi, S, S), sharpness: 280, quality: { palmMean: 150, palmStd: 20 } };
const selMix = { codes: [selA.codes[0], selA.codes[1], B.palmprintPackedToBase64(B.palmprintPackCode(B.palmprintEncode(alienRoi, S, S)))], picks: [0, 4, 8] };
const mixBank = M.bankqForBurst(selMix, framesMix, null);
check('BURST an alien angle inside the bank is flagged weak by consistency',
  !!mixBank && mixBank.angles[2].weak === true && mixBank.angles[0].weak === false,
  mixBank ? JSON.stringify(mixBank.angles.map(a => a.simRest)) : 'null');
const vsBank = M.bankqForBurst(selA, framesA, { v: 4, format: B.PALMPRINT_FORMAT, codes: selA.codes });
check('BURST Strengthen scoring against the same stored bank is not weak',
  !!vsBank && vsBank.anyWeak === false && vsBank.angles.every(a => typeof a.simBank === 'number'));

/* ---------- the local-only record ---------- */
M.bankqSave('TSG-BIO-9999', goodBank);
check('STORE the record round-trips locally by Biom ID',
  JSON.stringify(M.bankqLoad('TSG-BIO-9999')) === JSON.stringify(goodBank));
check('STORE an unknown ID reads null', M.bankqLoad('TSG-BIO-0000') === null);

/* ---------- wiring + neutrality ---------- */
check('WIRING enrolment records the assessment with the new profile',
  appSrc.indexOf('if (enrolBankQuality) { person.bankQuality = enrolBankQuality; bankqSave(person.id, enrolBankQuality); }') !== -1 &&
  appSrc.indexOf('enrolBankQuality = bankqForBurst(sel, res.results, null);') !== -1);
check('WIRING Strengthen assesses against the stored bank and prompts inside the existing flow',
  appSrc.indexOf('var captureBankQ = bankqForBurst(B.selectPalmprintBurstCodes(res.results), res.results, person.palmProfile);') !== -1 &&
  appSrc.indexOf("id=\"topWeakRecapture\"") !== -1 &&
  appSrc.indexOf('if (captureBankQ) updated.bankQuality = captureBankQ;') !== -1);
check('WIRING the prompt re-runs the existing capture, no new screen or route',
  appSrc.indexOf("wb.addEventListener('click', function () { runTopupCapture(); })") !== -1);
const judgement = appSrc.slice(appSrc.indexOf('function streamVerifyPalm'), appSrc.indexOf('function streamIdentifyPalm')) +
  appSrc.slice(appSrc.indexOf('function streamIdentifyPalm'), appSrc.indexOf('function streamEnrolPalm'));
check('NEUTRALITY no judgement stream reads bank quality',
  judgement.indexOf('bankq') === -1 && judgement.indexOf('bankQuality') === -1);
check('NEUTRALITY the G1 module itself contains no verdict machinery',
  blockSrc.indexOf('verified') === -1 && blockSrc.indexOf('moneyMargin') === -1 && blockSrc.indexOf('createMoneyScanGate') === -1);
check('NEUTRALITY the frozen bars are untouched in the module (read, never written)',
  blockSrc.indexOf('PALMPRINT_THRESHOLD =') === -1 && blockSrc.indexOf('PALMNET_THRESHOLD') === -1);

console.log('v114-bank-quality: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
