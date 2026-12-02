/* TSG BIOM P3c — CAMERA FOCUS PASS (2026-12-01).

   Audit findings this round answers (all measured, see
   tsg-biom-team/upgrade-programme-2026-12-01/p3c-focus/):
   - Capture hints already requested continuous focus/exposure
     (v48) and continuous white balance (v111), capability-gated.
     What was missing: any AF re-trigger when the lens was still
     hunting, any focus settling before analysed frames were
     MATCHED, and any sharpness floor in the v111 quality gate —
     frame selection already preferred sharp frames (the frozen
     engine's live/burst selectors sort by sharpness), so a
     hopelessly blurred but well-lit capture fell through to a
     false nomatch or a spoof verdict instead of an honest
     quality refusal.
   - Sharpness calibration (ROI Laplacian variance, the exact
     pixels and measure the matchers read): every genuine rig
     frame at clean / L1-L7 / BL / BL2 reads >= 110; one pixel of
     Gaussian blur on the ROI collapses it to <= 53 median. The
     floor is 100 — the frozen engine's own enrolment blur bar
     (PALMPRINT_QUALITY_BLUR_MIN) on the same measure.

   P3c adds, app-side only (engine frozen, bars frozen):
   (a) QUALITY_PALM_SHARP joins the v111 floors inside
       frameFullyJudgeable; the tracker counts light- and
       sharp-judgeable frames separately and proves the blur
       case (blurOnly) so it gets its own honest refusal copy
       (QUALITY_BLUR_MSG — NEW COPY, flagged in the report) and
       its own record result ('Denied — Too Blurred').
   (b) A bounded focus settle in both judgement streams: an
       open frame is held from matching only while every open
       frame so far measured soft, at most 3 open frames or
       350 ms; the first sharp frame is matched at once (no
       delay on a sharp capture), no frame is ever added to the
       existing MAXF/deadline budget, and held frames still feed
       every tracker. One Cam.refocus() nudge (capability-gated
       single-shot AF re-trigger, continuous re-asked after) is
       issued on the first held frame.
   All gains here are RIG-proven for the gate maths and
   PHONE-VERDICT-ONLY for the camera hints, as in v111. */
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
const engineSrc = fs.readFileSync(path.join(__dirname, '..', 'biometrics.js'));
/* COMBINED-ENGINE ADOPTION UPDATE (v114 round, 2026-12-01): the
   frozen reference moves from the pre-v114 build (666256b7...) to
   the v114 combined engine (002eb24c...) — see ENGINE-RESULTS in
   the v114 round. P3c's own claim is untouched: it never edited
   the engine. */
const FROZEN = '002eb24cf0ee799f1ca713b8744394128fa48a91951a2f4190773f1633976a89';
check('ENGINE FROZEN biometrics.js byte-identical to the v114 combined engine',
  crypto.createHash('sha256').update(engineSrc).digest('hex') === FROZEN);
/* RELEASE-STAMP UPDATE (v114 integration, 2026-12-01): P3c staged
   at v113 and pinned the stamp there; the v114 release stamp
   supersedes that staging pin. */
check('STAMPS at v118 (P3c staged at v113; the v116 release stamp supersedes) (v118 named pin change) (v116 named pin change)',
  (appSrc.match(/BUILD_STAMP = '(v\d+)'/) || [])[1] === 'v118');

/* ---------- the v111+P3c module, extracted and driven ---------- */
const blockStart = appSrc.indexOf('/* ================= v111: low-light capture conditioning');
const blockEnd = appSrc.indexOf('/* One streamed frame, analysed');
check('MODULE the capture-quality block is present ahead of the analysis funnel', blockStart !== -1 && blockEnd > blockStart);
const blockSrc = appSrc.slice(blockStart, blockEnd);
// A faithful laplacianVariance stand-in (same maths as the engine's).
function lapVar(gray, w, h) {
  const vals = []; let mean = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x; const lap = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - w] - gray[i + w];
    vals.push(lap); mean += lap;
  }
  mean /= vals.length; let v = 0;
  vals.forEach(function (x) { v += (x - mean) * (x - mean); });
  return v / vals.length;
}
const Bstub = { PALM_LIVE_OPEN_MIN: 1.55, PALMPRINT_THRESHOLD: 0.32, laplacianVariance: lapVar };
const M = new Function('B', 'document', blockSrc +
  '\nreturn { roiQualityOf: roiQualityOf, frameJudgeable: frameJudgeable, frameSharpJudgeable: frameSharpJudgeable, frameFullyJudgeable: frameFullyJudgeable, makeQualityTracker: makeQualityTracker, qualitySummaryOf: qualitySummaryOf, makeFocusSettle: makeFocusSettle, QUALITY_PALM_SHARP: QUALITY_PALM_SHARP, QUALITY_BLUR_MSG: QUALITY_BLUR_MSG, QUALITY_FAIL_MSG: QUALITY_FAIL_MSG, FOCUS_SOFT_SHARP: FOCUS_SOFT_SHARP, FOCUS_SETTLE_MAX_FRAMES: FOCUS_SETTLE_MAX_FRAMES, FOCUS_SETTLE_MAX_MS: FOCUS_SETTLE_MAX_MS };'
)(Bstub, undefined);

check('FLOOR the sharpness floor is 100 — the engine enrolment blur bar on the same measure', M.QUALITY_PALM_SHARP === 100);

(function () {
  // A textured ROI (sharp) vs its blurred twin, through roiQualityOf itself.
  const sharp = [], soft = [];
  for (let y = 0; y < 96; y++) for (let x = 0; x < 96; x++) sharp.push(120 + ((x * 37 + y * 91) % 60) - 30 + ((x % 2) ? 18 : -18));
  for (let y = 0; y < 96; y++) for (let x = 0; x < 96; x++) soft.push(120); // flat = hopeless
  const qs = M.roiQualityOf(sharp), qf = M.roiQualityOf(soft);
  check('MEASURE roiQualityOf now reports palmSharp from the ROI Laplacian', typeof qs.palmSharp === 'number' && qs.palmSharp > 100, 'sharp ' + qs.palmSharp);
  check('MEASURE a flat ROI reads palmSharp 0 and is not sharp-judgeable', qf.palmSharp === 0 && M.frameSharpJudgeable(qf) === false);
  check('JUDGE light floors alone are unchanged (v111 semantics kept in frameJudgeable)',
    M.frameJudgeable({ palmMean: 40, palmStd: 7 }) === true && M.frameJudgeable({ palmMean: 39, palmStd: 9 }) === false);
  check('JUDGE a frame with NO sharpness reading stays judgeable on light alone (absent evidence refuses nothing)',
    M.frameFullyJudgeable({ palmMean: 90, palmStd: 12 }) === true && M.frameFullyJudgeable({ palmMean: 90, palmStd: 12, palmSharp: null }) === true);
  check('JUDGE a lit, contrasty but blurred frame is NOT fully judgeable',
    M.frameFullyJudgeable({ palmMean: 90, palmStd: 12, palmSharp: 42 }) === false &&
    M.frameFullyJudgeable({ palmMean: 90, palmStd: 12, palmSharp: 100 }) === true);
})();

(function () {
  const lit = { openness: 1.9, quality: { palmMean: 95, palmStd: 14, palmSharp: 420 } };
  const litSoft = { openness: 1.9, quality: { palmMean: 95, palmStd: 14, palmSharp: 25 } };
  const dark = { openness: 1.9, quality: { palmMean: 26, palmStd: 5, palmSharp: 900 } };
  let t = M.makeQualityTracker();
  for (let i = 0; i < 4; i++) t.note(litSoft);
  check('GATE four lit-but-blurred open frames fire the quality gate', t.fires() === true);
  check('GATE the blur case is proven as blurOnly (light judgeable, sharpness never)', t.state().blurOnly === true && t.state().lightJudgeable === 4 && t.state().sharpJudgeable === 0);
  check('GATE the summary carries the best sharpness seen', M.qualitySummaryOf(t.state()).bestPalmSharp === 25);
  t = M.makeQualityTracker();
  for (let i = 0; i < 4; i++) t.note(dark);
  check('GATE four dark frames fire as before and are NOT mislabelled blur', t.fires() === true && t.state().blurOnly === false);
  t = M.makeQualityTracker();
  t.note(litSoft); t.note(litSoft); t.note(litSoft); t.note(lit);
  check('GATE one sharp judgeable frame stops the gate — a judgeable capture keeps its verdict', t.fires() === false);
  t = M.makeQualityTracker();
  for (let i = 0; i < 6; i++) t.note(lit);
  check('GATE sharp lit captures never fire', t.fires() === false && t.state().judgeable === 6);
})();

check('COPY the blur refusal says what happened and what to do — and never claims darkness, a match verdict or a spoof',
  M.QUALITY_BLUR_MSG.indexOf('Too blurred to judge this scan') === 0 &&
  M.QUALITY_BLUR_MSG.indexOf('no verdict was taken') !== -1 &&
  M.QUALITY_BLUR_MSG.indexOf('Nothing was verified') !== -1 &&
  M.QUALITY_BLUR_MSG.indexOf('dark') === -1 && M.QUALITY_BLUR_MSG.indexOf('Spoof') === -1 && M.QUALITY_BLUR_MSG.indexOf('did not match') === -1);

/* ---------- focus settle ---------- */
(function () {
  const soft = { openness: 1.9, sharpness: 40 }, sharp = { openness: 1.9, sharpness: 800 }, fist = { openness: 0.4, sharpness: 10 };
  let st = M.makeFocusSettle(1000);
  check('SETTLE a sharp first frame is matched at once — zero delay on a sharp capture', st.hold(sharp, 1000) === false);
  st = M.makeFocusSettle(1000);
  check('SETTLE soft opening frames are held, bounded at 3 open frames',
    st.hold(soft, 1000) === true && st.hold(soft, 1050) === true && st.hold(soft, 1100) === false);
  st = M.makeFocusSettle(1000);
  check('SETTLE the window also ends on the 350 ms bound, whichever comes first',
    st.hold(soft, 1000) === true && st.hold(soft, 1400) === false);
  st = M.makeFocusSettle(1000);
  check('SETTLE a sharp frame arriving mid-window ends it and is itself matched',
    st.hold(soft, 1000) === true && st.hold(sharp, 1060) === false && st.hold(soft, 1120) === false);
  st = M.makeFocusSettle(1000);
  check('SETTLE non-open frames never consume the window', st.hold(fist, 1000) === false && st.hold(soft, 1010) === true);
  check('SETTLE bounds are the shipped constants (3 frames / 350 ms / soft line 150)',
    M.FOCUS_SETTLE_MAX_FRAMES === 3 && M.FOCUS_SETTLE_MAX_MS === 350 && M.FOCUS_SOFT_SHARP === 150);
})();

/* ---------- wiring pins ---------- */
function sliceBetween(src, a, b) { const i = src.indexOf(a); const j = src.indexOf(b, i); return (i === -1 || j === -1) ? '' : src.slice(i, j); }
const verifySrc = sliceBetween(appSrc, 'function streamVerifyPalm', '/* Wallet identification');
const identifySrc = sliceBetween(appSrc, 'function streamIdentifyPalm', 'var palmScanBusy');
check('WIRE both judgement streams run the settle and hold soft frames from matching only',
  verifySrc.indexOf('var focusSettle = makeFocusSettle(Date.now());') !== -1 &&
  identifySrc.indexOf('var focusSettle = makeFocusSettle(Date.now());') !== -1 &&
  verifySrc.indexOf('if (sane && r.roi && r.frameComplete && !focusHold)') !== -1 &&
  identifySrc.indexOf('if (sane && r.roi && r.frameComplete && !focusHold)') !== -1 &&
  (appSrc.match(/Cam\.refocus\(\)/g) || []).length === 2);
check('WIRE the settle adds no frames: MAXF and the deadline are untouched in both streams',
  verifySrc.indexOf('var MAXF = 24, deadline = t0 + B.SCAN_TIME_BUDGET_MS;') !== -1 &&
  identifySrc.indexOf('var MAXF = 24, deadline = t0 + B.SCAN_TIME_BUDGET_MS;') !== -1);
check('WIRE both streams route a blurOnly gate firing to the blur refusal and flag it on the outcome',
  verifySrc.indexOf('qs.blurOnly ? QUALITY_BLUR_MSG : QUALITY_FAIL_MSG') !== -1 &&
  identifySrc.indexOf('qs.blurOnly ? QUALITY_BLUR_MSG : QUALITY_FAIL_MSG') !== -1 &&
  identifySrc.indexOf("'Denied — Too Blurred'") !== -1);
check('WIRE Cam.refocus is capability-gated single-shot with continuous re-asked, failures swallowed',
  appSrc.indexOf("caps.focusMode.indexOf('single-shot') === -1) return Promise.resolve();") !== -1 &&
  appSrc.indexOf("focusMode: 'single-shot'") !== -1 && appSrc.indexOf("focusMode: 'continuous'") !== -1);
check('WIRE the v48/v111 continuous hints are still requested first (focus, exposure, white balance)',
  appSrc.indexOf("adv.focusMode = 'continuous'") !== -1 && appSrc.indexOf("adv.exposureMode = 'continuous'") !== -1 && appSrc.indexOf("adv.whiteBalanceMode = 'continuous'") !== -1);
check('WIRE guidance: a blur refusal is coached as focus, checked before the poor-light cause',
  appSrc.indexOf("if (out.blurRefusal) return 'too-blurred';") !== -1 &&
  appSrc.indexOf("if (out.blurRefusal) return 'too-blurred';") < appSrc.indexOf("if (out.qualityRefusal) return 'poor-light';") &&
  appSrc.indexOf("'too-blurred':") !== -1);
check('WIRE the wire shape carries bestPalmSharp only when present and in range',
  appSrc.indexOf('out.bestPalmSharp = Math.round(q.bestPalmSharp * 10) / 10;') !== -1);

/* ---------- measured curve: gate behaviour over the v111 rig ----------
   Recomputed from the rig's per-frame measure files: ROI sharpness
   (Laplacian variance of each frame's 96x96 ROI) against the new
   floor, alongside the v111 light floors and outcomes. The genuine
   sets must keep every judgeable frame they had under v111 (the
   sharpness leg must not steal one), and the blurred-ROI battery
   must read unjudgeable throughout. */
(function () {
  const measureDir = path.join(__dirname, '..', '..', 'tsg-biom-team', 'low-light-v111', 'measure');
  const curvePath = path.join(measureDir, 'curve.json');
  if (!fs.existsSync(curvePath)) { check('CURVE the rig curve file exists', false, curvePath); return; }
  const rows = JSON.parse(fs.readFileSync(curvePath, 'utf8'));
  function roiLap(roi) { return lapVar(roi, 96, 96); }
  function framesOf(name) {
    const f = path.join(measureDir, name + '-raw.json');
    if (!fs.existsSync(f)) return null;
    return JSON.parse(fs.readFileSync(f, 'utf8')).filter(function (x) { return x.roiB64; })
      .map(function (x) { return Array.from(Buffer.from(x.roiB64, 'base64')).slice(0, 9216); });
  }
  function boxBlur(a, r) {
    let src = a.slice();
    for (let p = 0; p < 2; p++) {
      const out = new Array(9216);
      for (let y = 0; y < 96; y++) for (let x = 0; x < 96; x++) {
        let sum = 0, c = 0;
        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
          const xx = Math.min(95, Math.max(0, x + dx)), yy = Math.min(95, Math.max(0, y + dy));
          sum += src[yy * 96 + xx]; c++;
        }
        out[y * 96 + x] = Math.round(sum / c);
      }
      src = out;
    }
    return src;
  }
  let minGenuine = Infinity, sets = 0;
  ['personA-clean', 'personA-L1', 'personA-L2', 'personA-L3', 'personA-L4', 'personA-L5', 'personA-BL', 'personA-BL2',
   'personB-clean', 'personB-L1', 'personB-L2', 'personB-L3', 'personB-L4', 'personB-L5', 'personB-BL'].forEach(function (n) {
    const fr = framesOf(n); if (!fr) return; sets++;
    fr.forEach(function (roi) { const v = roiLap(roi); if (v < minGenuine) minGenuine = v; });
  });
  check('CURVE every genuine rig frame at every level clears the sharpness floor (no genuine frame stolen)',
    sets >= 15 && minGenuine >= M.QUALITY_PALM_SHARP, 'min genuine ROI sharpness ' + (isFinite(minGenuine) ? minGenuine.toFixed(1) : 'n/a') + ' over ' + sets + ' sets');
  const cleanA = framesOf('personA-clean') || [];
  const blurred = cleanA.map(function (roi) { return boxBlur(roi, 1); });
  const maxBlurred = blurred.reduce(function (m, roi) { return Math.max(m, roiLap(roi)); }, 0);
  check('CURVE a blurred genuine capture reads unjudgeable on sharpness throughout (it would meet the blur refusal, not a nomatch)',
    blurred.length > 0 && maxBlurred < M.QUALITY_PALM_SHARP, 'max blurred ROI sharpness ' + maxBlurred.toFixed(1));
  const by = function (n, m) { return rows.find(function (r) { return r.name === n && r.mode === m; }); };
  let genuineOk = true;
  ['personA-clean', 'personA-L1', 'personA-L2', 'personA-L3', 'personA-L4', 'personA-L5', 'personA-BL', 'personA-BL2'].forEach(function (n) {
    ['raw', 'cond'].forEach(function (m) { const r = by(n, m); if (!r || r.setVerified !== true) genuineOk = false; });
  });
  check('CURVE low-light outcomes do not regress: genuine sets still verify at every level the v111 gate left judgeable', genuineOk);
  let replayOk = true;
  ['personS-clean', 'personS-L2', 'personS-L3', 'personS-BL'].forEach(function (n) {
    ['raw', 'cond'].forEach(function (m) { const r = by(n, m); if (!r || r.tracker.spoof !== true) replayOk = false; });
  });
  check('CURVE replay/print assets stay convicted at every level (the sharpness leg never rescues a replay)', replayOk);
  const bRaw = by('personB-clean', 'raw'), bCond = by('personB-clean', 'cond');
  check('CURVE impostor neutrality is untouched by this round (no matcher or bar moved; conditioning deltas remain the v111 ones)',
    !!bRaw && !!bCond && Math.abs(bCond.bestEdcc - bRaw.bestEdcc) <= 0.03 && Math.abs(bCond.bestNeural - bRaw.bestNeural) <= 0.03);
})();

console.log(fail === 0 ? 'ALL P3C FOCUS TESTS PASSED (' + pass + ')' : fail + ' P3C TEST(S) FAILED, ' + pass + ' passed');
process.exit(fail === 0 ? 0 : 1);
