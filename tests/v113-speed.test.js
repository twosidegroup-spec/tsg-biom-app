/* TSG BIOM v113 — P3: SPEED PASS + ZERO-LAG / ZERO-PIXELATION
   (upgrade programme 2026-12-01, task P3; staged on the v113
   tree, stamps stay at v113).

   What P3 measured first (headless-Chromium rig driving the
   real app, fake camera; full numbers in
   ~/workspace/tsg-biom-team/upgrade-programme-2026-12-01/p3-speed/P3-RESULTS.md):

   - The per-frame scan cost is dominated by MediaPipe landmark
     inference; the EDCC packed match itself is sub-millisecond
     and the probe encode is the matcher's only real cost, and
     it already runs in the match worker, pipelined behind the
     next frame's analysis (v37) with the PalmNet embed in its
     own worker (v47) and the verdict tail speculated at latch
     time (v84). No scheduling change was left that does not
     touch a verdict.
   - The cold path's cost is the detector runtime: ~24.5 MB of
     base64 parts fetched on EVERY load (the service worker
     deliberately never caches /vendor or /models), then the
     WASM/graph initialise inside the first landmarks send.
     The chunked base64 decoder was re-benchmarked and is NOT
     a cost (8 MB file: ~41 ms total, worst task ~7 ms) — its
     slice size is unchanged.
   - analysePalmFrame's remaining main-thread readbacks are
     each load-bearing (conditioning mean, texture/sharpness,
     ROI warp, spoof sample) and calibrated (v111); none could
     be removed or approximated without changing what a frame
     is judged on.

   The ONE code change P3 lands is the last unguarded canvas
   backing-store realloc in the per-frame path: spoofSample
   assigned spoofScratch.width/height unconditionally on every
   analysed frame, while every sibling scratch (analysis,
   capture, measures, ROI) has carried the v77 size-guard since
   v77. Assigning canvas.width clears and reallocates the
   backing store even when the value is unchanged. The guard
   is behaviour-identical: the same dimensions are computed,
   the same draw and read follow; the store is only reallocated
   when the size actually changes (first frame, or a stream
   whose aspect changes).

   The zero-pixelation audit's one substantive fix — raising
   the camera request from 640x480 toward 1280x960 so the
   preview (object-fit: cover into a ~0.93-aspect stage, i.e.
   only ~446 of the 640 source columns are displayed, upscaled
   ~2.4x on a DPR-3 phone) renders crisp — is NOT applied: the
   rig's fake camera is fixed at 640x480, so the real-device
   decode/composite cost of a 4x-pixel stream cannot be
   measured here, and an unmeasured change is never traded
   against the 1.5 s bar. It is staged as a flagged trade-off
   in the P3 report. The pins below hold the line: capture and
   analysis resolutions are exactly the v113 values until that
   measurement exists.

   Frozen, untouched: biometrics.js (SHA-256 pinned by the
   v111 suite), EDCC 0.32 / PalmNet 0.5895, the strict money
   rule, every gate and threshold. */
'use strict';
const fs = require('fs');
const path = require('path');
const B = require('../biometrics.js');

const appSrc = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const swSrc = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
const buildTxt = fs.readFileSync(path.join(__dirname, '..', 'build.txt'), 'utf8').trim();

let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log('  ok  ' + name); }
  else { fail++; console.log('  FAIL ' + name + (detail ? ' — ' + detail : '')); }
}

/* ---------- stamps: P3 does not move the release ---------- */
check('VERSION stamps at v118 (app BUILD_STAMP, sw BUILD + CACHE, build.txt) (v113 staged at v113; the v116 release stamp supersedes) (v118 named pin change) (v116 named pin change)',
  appSrc.indexOf("var BUILD_STAMP = 'v118';") !== -1 &&
  swSrc.indexOf("const BUILD = 'v118';") !== -1 &&
  swSrc.indexOf("const CACHE = 'tsg-biom-shell-v118';") !== -1 &&
  buildTxt === 'v118');

/* ---------- frozen bars ---------- */
check('FREEZE the shipped bars are untouched (EDCC 0.32 / PalmNet 0.5895)',
  B.PALMPRINT_THRESHOLD === 0.32 && B.PALMNET_THRESHOLD === 0.5895,
  'EDCC=' + B.PALMPRINT_THRESHOLD + ' PalmNet=' + B.PALMNET_THRESHOLD);

/* ---------- the spoof scratch size-guard ---------- */
(function () {
  const i = appSrc.indexOf('function spoofSample(frame, lm)');
  const seg = i === -1 ? '' : appSrc.slice(i, i + 1400);
  check('LAG spoofSample is present and extractable', i !== -1 && seg.indexOf('screenSpoofCheck') !== -1);
  check('LAG the spoof scratch assigns its size only on change (the v77 discipline, now on every scratch)',
    seg.indexOf('if (spoofScratch.width !== w) spoofScratch.width = w;') !== -1 &&
    seg.indexOf('if (spoofScratch.height !== h) spoofScratch.height = h;') !== -1 &&
    seg.indexOf('spoofScratch.width = w; spoofScratch.height = h;') === -1);
  check('LAG the spoof sample itself is unchanged (160-wide sample, hull-scoped check, mean brightness carried)',
    seg.indexOf('var w = 160, h = Math.max(48, Math.round(160 * frame.height / frame.width));') !== -1 &&
    seg.indexOf('B.screenSpoofCheck(gray, w, h, region)') !== -1 &&
    seg.indexOf('chk.meanBrightness = sum / (w * h);') !== -1);
})();

/* ---------- resolution discipline: measured values hold ---- */
check('PIXEL the analysis cap stays at the fixture-measured 320 (v44)',
  appSrc.indexOf('var ANALYSIS_MAX = 320;') !== -1);
check('PIXEL the grab cap stays at 640 (analysis never reads the negotiated stream at full size)',
  appSrc.indexOf('var scale = Math.min(1, 640 / Math.max(w, h));') !== -1);
check('PIXEL the camera request stays at the 640x480 ideal — the 1280 preview trade-off is flagged, not applied (unmeasurable on the 640x480 fake camera)',
  appSrc.indexOf('var v = { width: { ideal: 640 }, height: { ideal: 480 } };') !== -1);

/* ---------- the pipeline warm-up shape is unchanged -------- */
check('SPEED the scan paths still warm through the one Pipeline (no second warm-up route added)',
  appSrc.indexOf('var Pipeline = {') !== -1 &&
  appSrc.indexOf('enterScanView: function ()') !== -1 &&
  appSrc.indexOf('whenWarm: function ()') !== -1);

console.log(fail === 0
  ? 'v113-speed: ALL ' + pass + ' CHECKS PASSED'
  : 'v113-speed: ' + fail + ' FAILURE(S) of ' + (pass + fail));
process.exit(fail === 0 ? 0 : 1);
