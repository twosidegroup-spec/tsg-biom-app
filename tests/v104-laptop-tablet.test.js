/* TSG Biom — v104 regression: laptop / tablet usability
   (the Chairman's order, 2026-11-30 12:39: "check that this
   system can be used by a laptop or tablet. Like those who
   have big screens but no back camera. I want for everyone
   reliable seamless smooth zero friction zero lag" — sharpened
   12:41: the primary case is the CUSTOMER'S OWN laptop; the
   whole journey — register, enter, pay — must run from that
   device, at small, medium and large sizes alike).

   THE AUDIT (code read end to end + the rig's recorded
   getUserMedia calls, before anything changed):
   - Every scan surface (enrol palm step, wallet entry /
     Add Money / Biom Pay scan card, Strengthen top-up,
     merchant terminal) starts through the ONE Cam.start in
     app.js, and every surface's default facing is 'user' —
     the palm flow is a front-camera flow by design, and no
     surface hard-requested the back camera. Already right.
   - BUT a cold start asked that facing as a bare string —
     an EXACT requirement (the v17 ladder order). The rig's
     recording of the pre-v104 build shows every cold start
     issuing facingMode:"user" in exact form. On a phone that
     costs a failed round trip on multi-lens devices; on a
     laptop/tablet — one camera, commonly reporting NO facing
     at all — the exact form is the one request that can fail
     outright, on the first screen of the journey.
   - Resolution was already webcam-shaped: 640x480 IDEALS
     (a 720p webcam meets or downscales to them; ideals never
     overconstrain), no fps demand. Unchanged.
   - Mirroring was already correct for front cameras: the
     preview mirror is a DISPLAY-ONLY CSS class applied at
     attach from the attached track's reported facing, and
     from the requested facing when the track reports none
     (the desktop-webcam case — the rig's fake front camera
     reports no facing and the preview still mirrored).
     Captures always read the raw frame, and the hand
     computation reads the live track's facing (null when
     unreported, the designed v50 behaviour). Unchanged —
     no analysis frame is touched by this round.
   - Layout: the desktop shell (>=1024) and the phone sheet
     (<=640) were composed, but the 641-1023 band inherited
     the base sheet — main ran to 1180px, so tablet-portrait
     and small-laptop windows stretched every customer screen
     edge to edge (rig screenshots, before set). The band now
     takes the same centred shell as the desktop.

   THE FIXES PINNED HERE:
   1. The constraint ladder asks the facing as a PREFERENCE
      first on EVERY start (cold included), the exact form
      second, then any camera. A single-camera device opens
      first-try; nothing about the rungs themselves changed.
   2. styles.css carries the medium band (641-1023): customer
      column 640, enrol column 680, merchant column 860.
   3. The release stamp moved to v104 in the three places
      that must move together (sw.js BUILD + CACHE, app.js
      BUILD_STAMP, build.txt); APP_DATA_VERSION stays 'v95'.

   Rig proof (headless Chromium, fake front-facing camera —
   the file-fed device stands in for a laptop webcam and,
   like one, reports no facingMode): the full customer
   journey at 1440x900 — enrol banked, entry scan opened the
   wallet, Add Money scan added BDT 500 — plus renders at
   390 / 768 / 834 / 1024 / 1280 / 1440 before and after.
   Artefacts: ~/workspace/tsg-biom-team/laptop-tablet-v104/. */
'use strict';
const fs = require('fs');
const path = require('path');
const B = require(path.join(__dirname, '..', 'biometrics.js'));
const root = path.join(__dirname, '..');
const appSrc = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const swSrc = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const cssSrc = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
const buildTxt = fs.readFileSync(path.join(root, 'build.txt'), 'utf8');

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (extra ? ' — ' + extra : '')); }
}

/* ---------------- 1. the release stamp ---------------- */
{
  const swBuild = (swSrc.match(/const BUILD = '(v[0-9]+)';/) || [])[1] || null;
  const appBuild = (appSrc.match(/var BUILD_STAMP = '(v[0-9]+)';/) || [])[1] || null;
  check('STAMP this release is v118 in sw.js, app.js and build.txt (the three move together) (v118 named pin change) (v116 named pin change)',
    swBuild === 'v118' && appBuild === 'v118' && buildTxt.trim() === 'v118',
    'sw=' + swBuild + ' app=' + appBuild + ' txt=' + buildTxt.trim());
  check('STAMP the cache name carries v109', swSrc.indexOf("const CACHE = 'tsg-biom-shell-v118';") !== -1);
  check('STAMP APP_DATA_VERSION stays v95 (migrations key on it)',
    appSrc.indexOf("var APP_DATA_VERSION = 'v95';") !== -1 || /APP_DATA_VERSION = 'v95'/.test(appSrc));
}

/* ---------------- 2. every surface defaults to the front camera ---------------- */
check('SURFACES every camera view defaults to the front (user) camera — no surface hard-asks for a back camera a laptop does not have',
  appSrc.indexOf("enrollPalm: 'user', termPalm: 'user', walletOpen: 'user', walletAct: 'user', topup: 'user'") !== -1);
check('SURFACES the one video getUserMedia path is Cam.start (plus the audio-only voice-note call)',
  (appSrc.match(/navigator\.mediaDevices\.getUserMedia\(\{ video/g) || []).length === 1 &&
  (appSrc.match(/getUserMedia\(\{ audio: true \}\)/g) || []).length === 1);

/* ---------------- 3. the ladder, functionally (extracted Cam) ---------------- */
const camSrc = appSrc.slice(appSrc.indexOf('var Cam = {'), appSrc.indexOf('function cameraErrorHTML'));
check('EXTRACT the Cam object was extracted whole', camSrc.indexOf('start: function') !== -1 && camSrc.length > 4000);
function makeTrack(facing) {
  return { facing: facing, stops: 0,
    stop: function () { this.stops++; },
    getSettings: function () { return facing ? { facingMode: facing } : {}; },
    getCapabilities: function () { return {}; },
    applyConstraints: function () { return Promise.resolve(); } };
}
function makeStream(facing) {
  const t = makeTrack(facing);
  return { track: t, getTracks: function () { return [t]; }, getVideoTracks: function () { return [t]; } };
}
function makeVideo() {
  const v = { srcObject: null, mirrorCalls: [], play: function () { return Promise.resolve(); } };
  v.classList = { toggle: function (cls, on) { if (cls === 'mirror') v.mirrorCalls.push(on); } };
  return v;
}
function overconstrained() { const e = new Error('overconstrained'); e.name = 'OverconstrainedError'; return e; }
function makeCam(gumImpl) {
  const calls = [];
  const nav = { mediaDevices: { getUserMedia: function (c) { calls.push(c); return gumImpl(c, calls.length); } } };
  const timeoutDecl = (appSrc.match(/var CAM_START_TIMEOUT_MS = \d+;/) || [''])[0];
  const factory = new Function('navigator', 'B', timeoutDecl + '\n' + camSrc + '\nreturn Cam;');
  return { Cam: factory(nav, B), calls: calls };
}

async function ladderChecks() {
  /* THE LAPTOP: one camera, no reported facing, and the exact
     facing form is REFUSED (OverconstrainedError) — the device
     class the Chairman named. The start must land on the FIRST
     call, in preference form. */
  {
    const sCam = makeStream(undefined); // track reports no facing, like a webcam
    const { Cam, calls } = makeCam(function (c) {
      const fm = c.video.facingMode;
      if (typeof fm === 'string' || (fm && fm.exact)) return Promise.reject(overconstrained());
      return Promise.resolve(sCam);
    });
    const video = makeVideo();
    const out = await Cam.start(video, 'user', 'enrollPalm');
    check('LAPTOP a device that refuses the exact facing opens on the FIRST call, in preference form',
      out === sCam && calls.length === 1 && typeof calls[0].video.facingMode === 'object' && calls[0].video.facingMode.ideal === 'user',
      'calls=' + calls.length + ' first=' + JSON.stringify(calls[0] && calls[0].video.facingMode));
    check('LAPTOP the preview mirrors for the front camera even when the track reports no facing (the webcam case)',
      video.mirrorCalls.length >= 1 && video.mirrorCalls[video.mirrorCalls.length - 1] === true);
    check('CONSTRAINTS the request stays webcam-shaped: 640x480 ideals, no exact size, no fps demand',
      calls[0].video.width.ideal === 640 && calls[0].video.height.ideal === 480 &&
      calls[0].video.width.exact === undefined && calls[0].video.height.exact === undefined &&
      calls[0].video.frameRate === undefined);
  }
  /* THE PHONE (unchanged fast path): the preference is honoured
     immediately — one call, same as a switch paid before v104. */
  {
    const sUser = makeStream('user');
    const { Cam, calls } = makeCam(function () { return Promise.resolve(sUser); });
    const video = makeVideo();
    const out = await Cam.start(video, 'user', 'walletAct');
    check('PHONE a device that honours the preference opens in one call',
      out === sUser && calls.length === 1 && calls[0].video.facingMode.ideal === 'user');
    check('PHONE the mirror follows the attached front track', video.mirrorCalls[video.mirrorCalls.length - 1] === true);
  }
  /* BACK chosen on a front-only device (the laptop user taps
     "Back camera" they do not have): the preference lands on
     the camera that exists — a working camera beats an error
     screen — and the mirror follows the track that attached. */
  {
    const sFront = makeStream('user');
    const { Cam, calls } = makeCam(function () { return Promise.resolve(sFront); });
    const video = makeVideo();
    const out = await Cam.start(video, 'environment', 'terminal');
    check('FALLBACK Back chosen on a front-only device lands on the camera that exists, no error',
      out === sFront && calls.length === 1);
    check('FALLBACK the mirror follows the attached track, not the toggle (front track -> mirrored)',
      video.mirrorCalls[video.mirrorCalls.length - 1] === true);
  }
  /* THE FULL LADDER still exists: preference refused, exact
     refused -> any camera at all (third call, no facing key). */
  {
    const sAny = makeStream('environment');
    const { Cam, calls } = makeCam(function (c, n) {
      if (n < 3) return Promise.reject(overconstrained());
      return Promise.resolve(sAny);
    });
    const video = makeVideo();
    const out = await Cam.start(video, 'user', 'topup');
    check('LADDER preference, then exact, then any camera — the three rungs survive the reorder',
      out === sAny && calls.length === 3 && calls[2].video.facingMode === undefined,
      'calls=' + calls.length);
    check('LADDER rung two is the exact form of the same facing',
      calls[1].video.facingMode === 'user', JSON.stringify(calls[1] && calls[1].video.facingMode));
  }
}

/* ---------------- 4. the medium band ---------------- */
{
  const i = cssSrc.indexOf('@media (min-width:641px) and (max-width:1023px)');
  check('LAYOUT the medium band (641-1023) exists in styles.css', i !== -1);
  const band = i === -1 ? '' : cssSrc.slice(i, cssSrc.indexOf('@media', i + 10));
  check('LAYOUT the customer face takes the centred 640 column in the medium band (no edge-to-edge stretch on tablets)',
    band.indexOf('body.mode-customer:not(.role-none) main{margin:0 auto;max-width:640px}') !== -1);
  check('LAYOUT the enrol form takes its 680 column in the medium band',
    band.indexOf('#page-enrol .enroll-main{max-width:680px;margin:0 auto}') !== -1);
  check('LAYOUT the merchant face takes a centred 860 column in the medium band',
    band.indexOf('body.mode-customer.role-merchant main{max-width:860px}') !== -1);
  check('LAYOUT the wallet page-title block is hidden in the medium band (the card greeting is the head, as on phone and desktop)',
    band.indexOf('#page-wallet>h1,#page-wallet>.sub{display:none}') !== -1);
}

ladderChecks().then(function () {
  console.log(fail === 0 ? 'ALL v104 LAPTOP-TABLET TESTS PASSED (' + pass + ')' : fail + ' FAILURES, ' + pass + ' passed');
  process.exit(fail === 0 ? 0 : 1);
}).catch(function (e) {
  console.log('FAIL  harness error: ' + (e && e.stack ? e.stack : e));
  process.exit(1);
});
