/* TSG BIOM v109 — THREE-VIEW CAPTURE, UNAUTHORIZED-PALM
   WORDING, AND THE ORDER-3 DECISION (the Chairman's orders,
   2026-11-30 18:29-18:31).

   Order 1: the guided capture session's fourth step, "Guided
   view", is REMOVED — it rendered the identical surface to the
   Straight step (proven by the before/ render rig: the step-4
   screenshot is the Straight surface again). The session is
   now exactly Straight -> Tilt Left -> Tilt Right, with the
   Chairman's label capitalisation, and every count (coverage
   card, step label, dots, Add Angles coverage) derives from
   GUIDED_STEPS.length, so the surfaces agree at 3 forever.

   Order 2: on the customer wallet card (entry + Add Money +
   Biom Pay authorisations, all rendered by walletScanFailed),
   a palm that did not match now headlines exactly "Palm didn't
   match — unauthorized palm." Other-cause outcomes (strict
   money rule, spoof/liveness, unreadable palm, detector or
   camera failure) keep their own words, and the merchant
   terminal's BLOCKED line is untouched.

   Order 3: NO code change in v109, pinned here so the standing
   behaviour cannot drift silently. The v99 fast-reject exits
   (both streams: coded >= 10, best EDCC < 0.20, best PalmNet
   < 0.40, verdict still rendered by finalOut) remain exactly
   as shipped. The measurement round behind this decision is
   in ~/workspace/tsg-biom-team/guided-view-v109/RESULTS.md:
   the rig's designated impostor video (personB) does not
   produce a nomatch against the rig bank at all — it wins
   frames on PalmNet (0.649 vs the genuine video's 0.978) and
   its outcome is decided by liveness — so no honest rig
   reject-latency exists to justify lowering the evidence
   floor, and the field breakdown (10 coded frames at the
   device's per-frame cost + the already-concurrent verdict
   tail) names frame accumulation, not the tail, as the cost.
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

const appSrc = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const swSrc = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
const idxSrc = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const buildTxt = fs.readFileSync(path.join(__dirname, '..', 'build.txt'), 'utf8').trim();

/* ---- VERSION ---- */
check('VERSION app, shell and chain agree at v95 data / v118 shell (v118 named pin change: the shell carries the release stamp) (v116 named pin change: the shell carries the release stamp)',
  (appSrc.match(/APP_DATA_VERSION = '(v\d+)'/) || [])[1] === 'v95' &&
  (appSrc.match(/BUILD_STAMP = '(v\d+)'/) || [])[1] === 'v118' &&
  swSrc.indexOf("const BUILD = 'v118';") !== -1 &&
  swSrc.indexOf("const CACHE = 'tsg-biom-shell-v118';") !== -1 &&
  buildTxt === 'v118' &&
  B.BIOM_DATA_VERSIONS[B.BIOM_DATA_VERSIONS.length - 1] === 'v95');

/* ---- ORDER 1: the three-step sequence ---- */
const stepsBlock = (appSrc.match(/var GUIDED_STEPS = \[([\s\S]*?)\];/) || [])[1] || '';
const stepIds = Array.from(stepsBlock.matchAll(/\{ id: '([^']+)'/g)).map(function (m) { return m[1]; });
const stepNames = Array.from(stepsBlock.matchAll(/name: '([^']+)'/g)).map(function (m) { return m[1]; });
check('ORDER1 GUIDED_STEPS has exactly three steps', stepIds.length === 3, stepIds.join(','));
check('ORDER1 step ids in order: straight, tilt-left, tilt-right',
  JSON.stringify(stepIds) === JSON.stringify(['straight', 'tilt-left', 'tilt-right']));
check("ORDER1 step labels in order with the Chairman's capitalisation: Straight, Tilt Left, Tilt Right",
  JSON.stringify(stepNames) === JSON.stringify(['Straight', 'Tilt Left', 'Tilt Right']));
check("ORDER1 no step carries the removed 'guided' id anywhere in app.js",
  appSrc.indexOf("id: 'guided'") === -1 && appSrc.indexOf('id: "guided"') === -1);
check('ORDER1 counts derive from GUIDED_STEPS.length (coverage card, step label, Add Angles)',
  appSrc.indexOf("n + ' of ' + GUIDED_STEPS.length") !== -1 &&
  appSrc.indexOf("'Step ' + (guided.stepIdx + 1) + ' of ' + GUIDED_STEPS.length") !== -1 &&
  appSrc.indexOf("covN + ' of ' + GUIDED_STEPS.length") !== -1);
check('ORDER1 completion toast is the three-view text',
  appSrc.indexOf("toast('All three views captured — palm coverage 3 of 3.');") !== -1);

const tileIds = Array.from(idxSrc.matchAll(/data-cov-step="([^"]+)"/g)).map(function (m) { return m[1]; });
check('ORDER1 coverage card renders exactly three tiles', tileIds.length === 3, tileIds.join(','));
check('ORDER1 coverage tiles are straight / tilt-left / tilt-right, no guided tile',
  JSON.stringify(tileIds) === JSON.stringify(['straight', 'tilt-left', 'tilt-right']) &&
  idxSrc.indexOf('data-cov-step="guided"') === -1);
check('ORDER1 static placeholders already read 3 (covCount "0 of 3", step label "Step 1 of 3")',
  idxSrc.indexOf('id="covCount">0 of 3<') !== -1 &&
  idxSrc.indexOf('id="guidedStepLabel">Step 1 of 3<') !== -1);
const dotsLine = (idxSrc.match(/id="guidedDots"[^>]*>([\s\S]*?)<\/span>/) || [])[1] || '';
check('ORDER1 the step dots are three', (dotsLine.match(/<i/g) || []).length === 3);

/* ---- ORDER 2: unauthorized-palm wording ---- */
const wsf = appSrc.slice(appSrc.indexOf('function walletScanFailed(out) {'), appSrc.indexOf('function walletScanFailed(out) {') + 4200);
check('ORDER2 the exact headline is assigned in walletScanFailed',
  wsf.indexOf('failText109 = "Palm didn\'t match — unauthorized palm.";') !== -1);
check('ORDER2 the headline fires for nomatch and hand-gate causes',
  wsf.indexOf("cause109 === 'nomatch'") !== -1 && wsf.indexOf("cause109 === 'hand-gate'") !== -1);
check("ORDER2 the headline fires for the identify stream's no-match fail text",
  wsf.indexOf("failText109.indexOf('This palm did not match') === 0") !== -1);
check('ORDER2 the headline fires when the outcome carries no fail text at all',
  wsf.indexOf('(!failText109 && !out)') !== -1);
check('ORDER2 other-cause outcomes keep the previous fallback wording',
  wsf.indexOf("'The scan did not verify. Nothing was authorised.'") !== -1);
check("ORDER2 the merchant terminal's BLOCKED line is unchanged (Chairman's 2026-11-27 ruling)",
  appSrc.indexOf("var BLOCKED_TERMINAL_LINE = 'Palm scanning failed — your palm scanning is blocked.';") !== -1);

/* ---- ORDER 3: standing fast-reject behaviour, unchanged ---- */
check('ORDER3 verify-stream fast-reject exit stands at coded >= 10 with the 0.20 / 0.40 ceilings',
  appSrc.indexOf('coded >= 10 && matchState.best !== null && matchState.best < 0.20') !== -1 &&
  appSrc.indexOf('bestNeural !== null && bestNeural < 0.40') !== -1);
check('ORDER3 identify-stream fast-reject exit stands at coded >= 10 with the 0.20 / 0.40 ceilings',
  appSrc.indexOf('if (!win && !fieldExhaustiveOn() && coded >= 10) {') !== -1 &&
  appSrc.indexOf('st.best < 0.20') !== -1 &&
  appSrc.indexOf('neuralBestAny !== null && neuralBestAny < 0.40') !== -1);
check('ORDER3 exactly two coded-frame fast-exit floors exist and both are 10 (no lower floor was introduced)',
  (appSrc.match(/coded >= 10/g) || []).length === 2 &&
  !/coded >= [0-9]/.test(appSrc.replace(/coded >= 10/g, '')));
check('ORDER3 both fast exits still end through finalOut (the canonical collected-set judgement)',
  (appSrc.match(/return finalOut\(false\);/g) || []).length >= 2);

console.log(fail === 0 ? 'ALL ' + pass + ' CHECKS PASSED' : fail + ' OF ' + (pass + fail) + ' CHECKS FAILED');
process.exit(fail === 0 ? 0 : 1);
