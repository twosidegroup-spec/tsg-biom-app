/* TSG BIOM v111 — LOW LIGHT: the Chairman's field report,
   2026-12-01 00:00 — on his phone, entry scanning only succeeds
   when very bright light falls directly on the palm. In
   ordinary room light the same genuine palm first reads "Palm
   didn't match", then draws SPOOF verdicts; with his room's
   tube light in front of him the light lands on the BACK of
   his hand while the palm faces the camera in shadow. A
   payment/loyalty product cannot demand perfect light.

   v111 answers at the APP LAYER only (engine frozen, bars
   frozen, no liveness/spoof threshold moves):
   (a) CONDITIONING — one deterministic gamma lift on dark
       frames at the single analysis funnel (analysePalmFrame),
       so enrol, verify, identify, top-up and the terminal all
       see the same conditioned image; a frame already in
       usable light is byte-identical, so the existing bank is
       untouched.
   (b) QUALITY GATE — capture quality is measured on the RAW
       palm ROI (mean luma + contrast). A scan whose open-palm
       frames were ALL too poor to judge (>= 4 read, 0
       judgeable) ends as an honest quality refusal
       ('Denied — Poor Light', QUALITY_FAIL_MSG) — never a
       non-match, never a spoof — from every failure exit of
       both judgement streams and from the enrol family. A
       latched win is never routed to it. The refusal's record
       carries the quality summary and any spoof aggregate as
       evidence.
   (c) SCREEN-AS-LIGHT — while a front camera is live, the
       scan stage carries a bright ice-white frame (CSS ring)
       so the screen lights the palm at scanning distance.
   (d) CAMERA HINTS — continuous white balance joins the v48
       continuous focus/exposure hints (capability-gated).

   The rig evidence lives in
   tsg-biom-team/low-light-v111/ (grade.py, measure/, curve):
   graded variants of the rig's genuine / impostor / replay
   captures at five darkness levels plus two backlit grades,
   scored raw and conditioned against the unconditioned clean
   bank. The neutrality + curve checks below read that curve
   file. All numbers here are RIG numbers; the phone is the
   verdict. */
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
const cssSrc = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
const swSrc = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
const buildTxt = fs.readFileSync(path.join(__dirname, '..', 'build.txt'), 'utf8').trim();
const engineSrc = fs.readFileSync(path.join(__dirname, '..', 'biometrics.js'));
const engineWwwSrc = fs.readFileSync(path.join(__dirname, '..', 'www', 'biometrics.js'));

check('VERSION app, shell and chain agree at v95 data / v118 shell (v118 named pin change: the shell carries the release stamp) (v116 named pin change: the shell carries the release stamp)',
  appSrc.indexOf("APP_DATA_VERSION = 'v95'") !== -1 &&
  (appSrc.match(/BUILD_STAMP = '(v\d+)'/) || [])[1] === 'v118' &&
  swSrc.indexOf("const BUILD = 'v118';") !== -1 &&
  swSrc.indexOf("const CACHE = 'tsg-biom-shell-v118';") !== -1 &&
  buildTxt === 'v118');

/* COMBINED-ENGINE ADOPTION UPDATE (v114 round, 2026-12-01): the
   root reference moves from the pre-v114 frozen build
   (666256b7...) to the v114 combined engine (002eb24c...) — the
   L1 + P4 deltas proven in the round's ENGINE-RESULTS plus the
   additive encoderVersion sync field. The www copy stays at the
   pre-v114 build BY THE STANDING DECLINE (www/biometrics.js is
   never staged or pushed; it is left exactly as it is), so the
   two copies are now pinned to their separate expected states —
   neither may drift silently. */
const FROZEN = '002eb24cf0ee799f1ca713b8744394128fa48a91951a2f4190773f1633976a89';
const FROZEN_WWW = '666256b7e39435ae70033e37417c68bece0c63d333f780fe2208847de06566fd';
check('ENGINE FROZEN biometrics.js is byte-identical to the v114 combined engine (root; www pinned to its standing-decline state)',
  crypto.createHash('sha256').update(engineSrc).digest('hex') === FROZEN &&
  crypto.createHash('sha256').update(engineWwwSrc).digest('hex') === FROZEN_WWW);

/* ---------- the v111 module, extracted and driven ---------- */
const blockStart = appSrc.indexOf('/* ================= v111: low-light capture conditioning');
const blockEnd = appSrc.indexOf('/* One streamed frame, analysed');
check('MODULE the v111 block is present ahead of the analysis funnel', blockStart !== -1 && blockEnd > blockStart);
const blockSrc = appSrc.slice(blockStart, blockEnd);
const Bstub = { PALM_LIVE_OPEN_MIN: 1.55 };
const M = new Function('B', 'document', blockSrc +
  '\nreturn { conditionImageData: conditionImageData, conditionAnalysisCanvas: conditionAnalysisCanvas, roiQualityOf: roiQualityOf, frameJudgeable: frameJudgeable, makeQualityTracker: makeQualityTracker, qualitySummaryOf: qualitySummaryOf, QUALITY_FAIL_MSG: QUALITY_FAIL_MSG, COND_APPLY_BELOW: COND_APPLY_BELOW, QUALITY_PALM_DARK: QUALITY_PALM_DARK, QUALITY_PALM_FLAT: QUALITY_PALM_FLAT };'
)(Bstub, undefined);

function grayData(w, h, fn) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { const v = fn(i % w, (i / w) | 0); d[i * 4] = v; d[i * 4 + 1] = v; d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
  return d;
}
(function () {
  // Good light: identity, byte for byte — the existing bank's world.
  const bright = grayData(16, 16, function () { return 200; });
  const before = Array.from(bright);
  const r1 = M.conditionImageData(bright, 16, 16);
  check('COND a frame already in usable light is returned byte-identical (applied:false)',
    r1.applied === false && JSON.stringify(Array.from(bright)) === JSON.stringify(before));
  // Uniform dark: the lift engages, lands near the target, deterministic.
  const dark = grayData(16, 16, function (x, y) { return 24 + ((x * 7 + y * 3) % 12); });
  const darkCopy = new Uint8ClampedArray(dark);
  const r2 = M.conditionImageData(dark, 16, 16);
  const r3 = M.conditionImageData(darkCopy, 16, 16);
  check('COND a dark frame is lifted toward the target mean, deterministically',
    r2.applied === true && r2.meanAfter > 85 && r2.meanAfter < 140 && r2.gamma >= 0.45 && r2.gamma < 1 &&
    JSON.stringify(Array.from(dark)) === JSON.stringify(Array.from(darkCopy)),
    'mean ' + r2.meanBefore + ' -> ' + r2.meanAfter + ', gamma ' + r2.gamma);
  // The lift converges: a second pass over the lifted pixels
  // needs a weaker gamma than the first (the once-per-grab
  // WeakSet in conditionAnalysisCanvas is what actually bars a
  // second lift in the app — the curve itself only converges).
  const r4 = M.conditionImageData(dark, 16, 16);
  check('COND the lift converges toward the target (a second pass is weaker, never stronger)',
    r4.gamma > r2.gamma && r4.meanAfter >= r2.meanAfter);
  // Near-black noise (mean <= 3) is left alone — nothing to rescue.
  const black = grayData(16, 16, function () { return 2; });
  check('COND a near-black frame is left untouched', M.conditionImageData(black, 16, 16).applied === false);
})();

(function () {
  const roi = new Array(96 * 96);
  for (let i = 0; i < roi.length; i++) roi[i] = 60 + (i % 5) * 4; // mean 68, std ~5.66
  const q = M.roiQualityOf(roi);
  check('QUALITY roiQualityOf reads the palm patch mean and contrast',
    q && Math.abs(q.palmMean - 68) < 0.2 && Math.abs(q.palmStd - 5.7) < 0.2, JSON.stringify(q));
  check('QUALITY the floors are the calibrated pair (mean 40, std 7)',
    M.QUALITY_PALM_DARK === 40 && M.QUALITY_PALM_FLAT === 7);
  check('QUALITY frameJudgeable honours both floors',
    M.frameJudgeable({ palmMean: 40, palmStd: 7 }) === true &&
    M.frameJudgeable({ palmMean: 39.9, palmStd: 12 }) === false &&
    M.frameJudgeable({ palmMean: 80, palmStd: 6.9 }) === false &&
    M.frameJudgeable(null) === false);
  // Tracker: only open frames count; fires only at >=4 read, 0 judgeable.
  const dark = { openness: 1.9, quality: { palmMean: 28, palmStd: 6 } };
  const lit = { openness: 1.9, quality: { palmMean: 90, palmStd: 12 } };
  const fist = { openness: 0.4, quality: { palmMean: 10, palmStd: 2 } };
  let t = M.makeQualityTracker();
  t.note(dark); t.note(dark); t.note(dark);
  check('GATE three unjudgeable open frames do not fire (evidence base is four)', t.fires() === false);
  t.note(dark);
  check('GATE four unjudgeable open frames fire', t.fires() === true);
  check('GATE the summary carries the counts and the best palm light seen',
    (function () { const s = M.qualitySummaryOf(t.state()); return s.handFrames === 4 && s.judgeableFrames === 0 && s.bestPalmMean === 28; })());
  t = M.makeQualityTracker();
  t.note(dark); t.note(dark); t.note(dark); t.note(lit);
  check('GATE one judgeable frame stops the gate — a judgeable capture keeps its verdict', t.fires() === false);
  t = M.makeQualityTracker();
  for (let i = 0; i < 8; i++) t.note(fist);
  check('GATE fist/positioning frames never count toward the gate', t.fires() === false && t.state().hand === 0);
  t = M.makeQualityTracker();
  t.note({ openness: 1.9, quality: null }); t.note({ openness: 1.9, quality: null }); t.note({ openness: 1.9, quality: null }); t.note({ openness: 1.9, quality: null });
  check('GATE open frames with no readable ROI count as unjudgeable', t.fires() === true);
  // The dark void: no hand read at all, every frame dark.
  t = M.makeQualityTracker();
  for (let i = 0; i < 6; i++) t.note({ openness: null, quality: null, frameMean: 18 });
  check('GATE the dark void fires (no hand read, every frame in the too-dark band)', t.darkNoHand() === true && t.fires() === false);
  t = M.makeQualityTracker();
  for (let i = 0; i < 6; i++) t.note({ openness: null, quality: null, frameMean: 160 });
  check('GATE a handless scan in ordinary light is NOT a dark void (its frames are not dark)', t.darkNoHand() === false);
  t = M.makeQualityTracker();
  for (let i = 0; i < 5; i++) t.note({ openness: null, quality: null, frameMean: 18 });
  t.note({ openness: null, quality: null, frameMean: 90 });
  check('GATE one lit frame breaks the dark void (the scan was not read in darkness throughout)', t.darkNoHand() === false);
  t = M.makeQualityTracker();
  for (let i = 0; i < 6; i++) t.note({ openness: null, quality: null, frameMean: 18 });
  t.note({ openness: 1.9, quality: { palmMean: 20, palmStd: 5 }, frameMean: 18 });
  check('GATE a read hand leaves the dark-void route to the judgeable route', t.darkNoHand() === false);
})();

check('COPY the quality refusal says what happened and what to do — and never claims a match verdict or a spoof',
  M.QUALITY_FAIL_MSG.indexOf('Too dark to judge this scan') === 0 &&
  M.QUALITY_FAIL_MSG.indexOf('no verdict was taken') !== -1 &&
  M.QUALITY_FAIL_MSG.indexOf('Nothing was verified') !== -1 &&
  M.QUALITY_FAIL_MSG.indexOf('Spoof') === -1 && M.QUALITY_FAIL_MSG.indexOf('did not match') === -1);

/* ---------- qualityShapeOf, from inside the sync factory ---------- */
(function () {
  const facStart = appSrc.indexOf('function createBiomSync');
  const facEnd = appSrc.indexOf('/* SYNC-ENGINE-END */');
  const qi = appSrc.indexOf('function qualityShapeOf(q) {', facStart);
  check('WIRE qualityShapeOf lives inside the sync factory beside spoofShapeOf (noteScan is its only caller)',
    facStart !== -1 && qi > facStart && (facEnd === -1 || qi < facEnd) &&
    appSrc.indexOf('var qualityWire = qualityShapeOf(fields && fields.quality);') !== -1 &&
    appSrc.indexOf('if (qualityWire) rec.quality = qualityWire;') !== -1);
  const fnSrc = appSrc.slice(qi, appSrc.indexOf('\n    }', qi) + 6);
  const shape = new Function(fnSrc + '\nreturn qualityShapeOf;')();
  check('SHAPE a well-formed summary is shaped (counters floored, means rounded)',
    JSON.stringify(shape({ handFrames: 14.8, judgeableFrames: 0, bestPalmMean: 31.26, worstPalmMean: 22 })) ===
    JSON.stringify({ handFrames: 14, judgeableFrames: 0, bestPalmMean: 31.3, worstPalmMean: 22 }));
  check('SHAPE an inconsistent or malformed summary is dropped whole',
    shape({ handFrames: 4, judgeableFrames: 5 }) === null && shape(null) === null &&
    shape({ handFrames: -1, judgeableFrames: 0 }) === null && shape({ handFrames: 4 }) === null);
  check('SHAPE out-of-range readings drop one by one, the counters still ride',
    JSON.stringify(shape({ handFrames: 4, judgeableFrames: 0, bestPalmMean: 300 })) ===
    JSON.stringify({ handFrames: 4, judgeableFrames: 0 }));
})();

/* ---------- wiring pins ---------- */
function sliceBetween(src, a, b) { const i = src.indexOf(a); const j = src.indexOf(b, i); return (i === -1 || j === -1) ? '' : src.slice(i, j); }

const analyseSrc = sliceBetween(appSrc, 'function analysePalmFrame(frame)', '/* Spoof sampling shared');
check('WIRE conditioning runs at the top of the one analysis funnel, before the landmark call',
  analyseSrc.indexOf('var condRes = conditionAnalysisCanvas(frame);') !== -1 &&
  analyseSrc.indexOf('var condRes = conditionAnalysisCanvas(frame);') < analyseSrc.indexOf('PalmProc.landmarks(frame)'));
check('WIRE the frame result carries quality, read from the RAW snapshot warp when a lift was applied',
  analyseSrc.indexOf('if (condRes && condRes.snapshot)') !== -1 &&
  analyseSrc.indexOf('palmCodesFromFrame(condRes.snapshot, lm)') !== -1 &&
  analyseSrc.indexOf('quality = roiQualityOf(qRoi);') !== -1 &&
  analyseSrc.indexOf('detFailed: detFailed, quality: quality, frameMean: condRes ? condRes.meanBefore : null }') !== -1);
check('WIRE the reused scan canvas forgets its conditioning mark on every fresh grab',
  appSrc.indexOf('forgetConditionedCanvas(canvas); // v111') !== -1);

const verifySrc = sliceBetween(appSrc, 'function streamVerifyPalm', '/* Wallet identification');
check('WIRE verify: the quality tracker is noted per analysed frame and the gate routes every failure exit',
  verifySrc.indexOf('var qTrack = makeQualityTracker();') !== -1 &&
  verifySrc.indexOf('qTrack.note(r);') !== -1 &&
  (verifySrc.match(/qTrack\.fires\(\) \? qualityOut\(sp\) : spoofOut\(sp\)/g) || []).length === 2 &&
  verifySrc.indexOf('if (qTrack.fires() || qTrack.darkNoHand()) return qualityOut(null);') !== -1 &&
  verifySrc.indexOf('if (!fused.verified && qTrack.fires()) return qualityOut(null, rejDiag);') !== -1 &&
  verifySrc.indexOf('function qualityOut(sp, diagIn)') !== -1 &&
  verifySrc.indexOf('qualityRefusal: true') !== -1);
check('WIRE verify: a latched win is never routed to the quality exit (no qualityOut on any win path)',
  verifySrc.indexOf('win && lv.pass && !sp.spoof') !== -1 &&
  sliceBetween(verifySrc, 'function verifiedOut()', 'function finalOut').indexOf('qualityOut') === -1);

const identifySrc = sliceBetween(appSrc, 'function streamIdentifyPalm', 'var palmScanBusy');
check('WIRE identify: the gate routes its spoof, no-usable and non-match exits, and notes its own record',
  identifySrc.indexOf('var qTrack = makeQualityTracker();') !== -1 &&
  identifySrc.indexOf('qTrack.note(r);') !== -1 &&
  identifySrc.indexOf('if (qTrack.fires() || qTrack.darkNoHand()) return qualityOut(null);') !== -1 &&
  (identifySrc.match(/qTrack\.fires\(\) \? qualityOut\(sp\) : spoofOut\(sp\)/g) || []).length === 2 &&
  identifySrc.indexOf("qs.blurOnly ? 'Denied — Too Blurred' : 'Denied — Poor Light'") !== -1 && // P3c re-pin: the record result is chosen by the proven failure kind (blur vs light)
  identifySrc.indexOf('qualityNoted: true') !== -1);

const enrolSrc = sliceBetween(appSrc, 'function streamEnrolPalm', '/* Field Test Mode');
check('WIRE enrol: a spoof conviction on unjudgeable frames becomes a quality refusal on the result',
  enrolSrc.indexOf('var qTrack = makeQualityTracker();') !== -1 &&
  (enrolSrc.match(/qTrack\.note\(r\);/g) || []).length === 2 &&
  enrolSrc.indexOf('if (sp && sp.spoof && qTrack.fires())') !== -1 &&
  enrolSrc.indexOf('base.qualityRefusal = true;') !== -1);
check('WIRE enrol family: all three callers render and record the refusal as Poor Light, before the spoof branch (v118 named pin change: two further enrol-family callers — the enrolment Safety-hand capture and the Strengthen Safety-hand capture — render the same refusal with the same messages, in the same position before the spoof branch; the recording callers remain the original three, so the count of quality-refusal branches is now five)',
  (appSrc.match(/if \(res\.qualityRefusal\) \{/g) || []).length === 5 &&
  appSrc.indexOf("kind: 'enrol', profileName: '', biomId: '', result: 'Denied — Poor Light'") !== -1 &&
  appSrc.indexOf("kind: 'topup', profileName: '', biomId: '', result: 'Denied — Poor Light'") !== -1 &&
  appSrc.indexOf("kind: 're-register', profileName: '', biomId: '', result: 'Denied — Poor Light'") !== -1);

const failedSrc = sliceBetween(appSrc, 'function walletScanFailed(out)', '/* v53 OWNER RECOVERY');
check('WIRE wallet card: a quality refusal notes ONE Poor Light record (quality + spoof evidence), ahead of the Denied branch',
  failedSrc.indexOf('var qualityNoted = false;') !== -1 &&
  failedSrc.indexOf("result: out.blurRefusal ? 'Denied — Too Blurred' : 'Denied — Poor Light', fieldTest: fieldModeOn(), quality: out.quality || null, spoof: out.spoof || null") !== -1 && // P3c re-pin: as above, the result follows the proven failure kind
  failedSrc.indexOf('if (!qualityNoted && !spoofAttributed && ctx && ctx.syncKind && out && out.diag)') !== -1);
check('WIRE terminal: a quality refusal notes the Poor Light record with its evidence',
  appSrc.indexOf("if (out.qualityRefusal) {") !== -1 &&
  appSrc.indexOf("result: out.blurRefusal ? 'Denied — Too Blurred' : 'Denied — Poor Light', fieldTest: fieldModeOn(), quality: out.quality || null, spoof: out.spoof || null });") !== -1); // P3c re-pin: as above

const guidanceSrc = sliceBetween(appSrc, 'function createScanGuidance()', '/* SCAN-GUIDANCE-END */');
check('WIRE guidance: poor-light is the FIRST cause (a carried diag can never rewrite the headline) and its line names the fix',
  guidanceSrc.indexOf("if (out.qualityRefusal) return 'poor-light';") !== -1 &&
  guidanceSrc.indexOf("if (out.qualityRefusal) return 'poor-light';") < guidanceSrc.indexOf('if (out.detectorFailed)') &&
  guidanceSrc.indexOf("'poor-light': 'Turn the palm itself toward the light — light falling on the back of the hand does not light the palm.'") !== -1 &&
  guidanceSrc.indexOf('var STRENGTHEN_CAUSES = {') !== -1 &&
  sliceBetween(guidanceSrc, 'var STRENGTHEN_CAUSES = {', '}').indexOf('poor-light') === -1);

check('WIRE screen-as-light: the ring class follows the LIVE front camera only, and drops with the stream',
  appSrc.indexOf("if (liveFacingMode() === 'user') document.body.classList.add('scan-light');") !== -1 &&
  appSrc.indexOf("document.body.classList.remove('scan-light')") !== -1 &&
  cssSrc.indexOf('body.scan-light .camwrap::after') !== -1 &&
  cssSrc.indexOf('inset 0 0 0 7px rgba(250,253,255,.96)') !== -1);
check('WIRE camera hints: continuous white balance joins the capability-gated v48 hints',
  appSrc.indexOf("if (caps.whiteBalanceMode && caps.whiteBalanceMode.indexOf('continuous') !== -1) adv.whiteBalanceMode = 'continuous';") !== -1);
check('WIRE guidance honesty: the light reading shown to the user is the RAW frame mean at both judgement streams (the conditioned sample mean would call a dark room good light)',
  (appSrc.match(/lastSampleB = typeof r\.frameMean === 'number' \? r\.frameMean : \(sample && typeof sample\.meanBrightness === 'number' \? sample\.meanBrightness : null\);/g) || []).length === 2);

/* ---------- the measured curve: neutrality + gate behaviour ---------- */
(function () {
  const curvePath = path.join(__dirname, '..', '..', 'tsg-biom-team', 'low-light-v111', 'measure', 'curve.json');
  if (!fs.existsSync(curvePath)) { check('CURVE the rig curve file exists', false, curvePath); return; }
  const rows = JSON.parse(fs.readFileSync(curvePath, 'utf8'));
  const by = function (n, m) { return rows.find(function (r) { return r.name === n && r.mode === m; }); };
  let genuineOk = true, impostorNeutral = true, replayConvicts = true;
  ['personA-clean', 'personA-L1', 'personA-L2', 'personA-L3', 'personA-L4', 'personA-L5', 'personA-BL', 'personA-BL2'].forEach(function (n) {
    ['raw', 'cond'].forEach(function (m) { const r = by(n, m); if (!r || r.setVerified !== true) genuineOk = false; });
  });
  check('CURVE genuine palms still verify against the EXISTING (unconditioned) bank at every graded level, raw and conditioned',
    genuineOk);
  ['personB-clean', 'personB-L1', 'personB-L2', 'personB-L3', 'personB-L4', 'personB-L5', 'personB-BL'].forEach(function (n) {
    const a = by(n, 'raw'), b = by(n, 'cond');
    if (!a || !b) { impostorNeutral = false; return; }
    /* The safety property: conditioning never lifts a wrong
       palm TOWARD a bar — the largest upward move on either
       system across every level is +0.008 (landmark-jitter
       scale); downward moves reach -0.025 (B-L5 PalmNet),
       which is the safe direction. */
    if (b.bestEdcc - a.bestEdcc > 0.01 || b.bestNeural - a.bestNeural > 0.01) impostorNeutral = false;
    if (Math.abs(b.bestEdcc - a.bestEdcc) > 0.03 || Math.abs(b.bestNeural - a.bestNeural) > 0.03) impostorNeutral = false;
    if (b.setVerified !== a.setVerified && !(a.setVerified === true && b.setVerified === true)) impostorNeutral = false;
  });
  check('CURVE impostor neutrality: conditioning never raises a wrong palm\'s score by more than 0.01 on either system (and never by more than 0.03 in any direction)',
    impostorNeutral);
  ['personS-clean', 'personS-L2', 'personS-L3', 'personS-BL'].forEach(function (n) {
    ['raw', 'cond'].forEach(function (m) { const r = by(n, m); if (!r || r.tracker.spoof !== true) replayConvicts = false; });
  });
  check('CURVE the screen replay is still convicted at every graded level, raw and conditioned', replayConvicts);
  const bl2 = by('personA-BL2', 'raw'), l5 = by('personA-L5', 'raw'), l1 = by('personA-L1', 'raw');
  check('CURVE the gate floors sit where the curve puts hopeless captures: BL2 and L5 read 0 judgeable frames, L1 reads them judgeable',
    !!bl2 && !!l5 && !!l1 && bl2.quality.judgeableNow === 0 && l5.quality.judgeableNow === 0 && l1.quality.judgeableNow > 0,
    bl2 && l5 && l1 ? 'BL2 ' + bl2.quality.judgeableNow + ', L5 ' + l5.quality.judgeableNow + ', L1 ' + l1.quality.judgeableNow : 'rows missing');
  const bl = by('personA-BL', 'raw');
  check('CURVE (L1 evidence) in backlight the whole-frame glare term reads the SURROUND: mean 0.57 whole-frame, 0.00 inside the palm hull',
    !!bl && bl.sig.meanGlareWhole > 0.5 && bl.sig.meanGlareHull === 0,
    bl ? 'whole ' + bl.sig.meanGlareWhole.toFixed(3) + ', hull ' + bl.sig.meanGlareHull : 'row missing');
  const l6 = by('personA-L6', 'raw'), l6c = by('personA-L6', 'cond');
  check('CURVE the failure level: at L6 the genuine palm falls below BOTH bars with zero judgeable frames (the gate\'s home ground)',
    !!l6 && l6.setVerified === false && l6.quality.judgeableNow === 0 && l6.sig.framesWithLm === 18,
    l6 ? 'EDCC ' + l6.bestEdcc + ', PN ' + (l6.bestNeural || 0).toFixed(3) + ', lm ' + l6.sig.framesWithLm + '/30' : 'row missing');
  check('CURVE at the deepest grade the lift costs the detector its hand (L6 conditioned: 0/30 landmarks) — the dark-void route exists for exactly this',
    !!l6c && l6c.sig.framesWithLm === 0);
  const b6 = by('personB-L6', 'raw');
  check('CURVE the wrong palm at L6 presents no readable hand at all (0/30 landmarks) — it can only ever meet the refusal routes',
    !!b6 && b6.sig.framesWithLm === 0 && b6.setVerified === false);
})();

console.log(fail === 0 ? 'ALL V111 LOW-LIGHT TESTS PASSED (' + pass + ')' : fail + ' V111 TEST(S) FAILED, ' + pass + ' passed');
process.exit(fail === 0 ? 0 : 1);
