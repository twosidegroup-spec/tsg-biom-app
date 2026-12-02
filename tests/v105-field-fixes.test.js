/* TSG Biom — v105 regression: the three field defects from
   the Chairman's live test of v104 (2026-11-30 ~13:52–13:55).

   ITEM 1 — THE PROFILE THAT NEVER LANDED. His phone ran the
   v104 enrolment for TSG-BIO-2841 (Enrolled, 13017 ms) and a
   top-up (Banked) 23 s later; both scan records reached the
   server, the profile NEVER did — 2841 stayed the 25 Nov
   tombstone. The data-repo commit pattern proved no profile
   POST was ever attempted. The mechanism, in app.js: the
   profile emit passes through a fail-closed async SEAL
   (Sync.noteProfile) whose queue push lived only inside the
   seal's .then — a null or rejected seal silently ate the
   emit, and the stated recovery ("the next bank change
   re-emits") never comes for a fresh enrolment in-session.
   The seal resolves null whenever Vault.ready is false, and
   Vault.init runs exactly once at boot with no retry: one
   bad boot ate EVERY profile emit while scans flowed. This
   was the upstream gate behind the v100/v101/v102/v104
   recurrences — each round repaired a downstream path that
   itself routes through this gate.
   THE FIX: an unsealable emit is held as a PENDING EMIT
   (the unsealed core in memory only — never persisted,
   queued or sent; fail-closed unchanged), retried at flush
   start AND flush end and on the backoff timer, and the
   Vault gets ONE bounded re-init attempt (ensureReady)
   before the seal concedes null. Harness proof on his exact
   state (tombstone v1 adopted locally): seal ready → profile
   lands with the scan; seal down at enrol, recovering before
   the top-up → lands at the top-up; recovering only after,
   via an unrelated flush or the backoff timer alone or
   MID-FLUSH during the enrol scan's own flush → lands in
   that same cycle, alive at v2; seal never recovering → 0
   POSTs (fail-closed holds). The v102 guards still hold
   (newer cross-device tombstone never resurrected,
   purge-pending wins, blocked skipped).
   Artefacts: ~/workspace/tsg-biom-team/profile-lag-v105/.

   ITEM 2 — THE 13-SECOND FIRST SCAN. The enrol durationMs
   EXCLUDES the warm gate (the timer starts after whenWarm
   resolves), so the 13017 ms was stream time on a pipeline
   whose deep warm had at best just settled — and a FAILED
   warm was a dead end: Pipeline.start() is a no-op once
   started, and only a capture attempt ever retried it, so a
   parts fetch lost to a weak link during the details dwell
   guaranteed the first capture died on the gate. THE FIX:
   mounting a scan view (enterScanView — enrol view, palm
   step, picker, sheets, terminal) retries a failed warm, so
   the retry runs during the dwell the surface itself
   provides. The details-step warm itself already started at
   the enrol view mount (v98/v104) — the rig proves the
   parts move during the details step and the capture-time
   delta between the unwarmed and dwell-warmed cold paths.
   Artefacts: ~/workspace/tsg-biom-team/cold-scan-v105/.

   ITEM 3 — THE LAPTOP SHEETS. Three stacked causes, all
   proven in the rig at his window sizes: (a) the centred
   fixed-sheet treatment existed only at >=1024 — in the
   medium band the sheets were in-flow glass cards and the
   backdrop an unpositioned in-flow div (the full-screen
   frost), with no scroll lock anywhere (the stray page
   scrollbar); (b) the page-entry animation's fill mode
   (`both`) left a computed transform on every active
   section FOREVER, making the section the containing block
   and stacking context for its fixed descendants — the
   "centred" sheets centred on the section (top cropped
   under the topbar) and their z-index 90/91 lost to the
   body-level backdrop's 80, so the veil painted OVER the
   sheet; (c) the scan sheet's camera wrap (4/4.3 at 560px
   wide ≈ 600px tall) pushed its controls below the fold.
   THE FIX: the fill is dropped (the `to` state equals the
   base style — visually free), one sheet treatment from
   641px up (light-dim veil .28/2px — weight only, palette
   untouched — centred card, 92vh cap, internal scroll,
   page scroll-locked while a sheet is open), and the scan
   sheet's camera block height-capped at >=641 so Front/
   Back, Flash, status and actions are visible without
   scrolling. Phone widths (<=640) are untouched.
   Artefacts: ~/workspace/tsg-biom-team/cold-scan-v105/. */
'use strict';
const fs = require('fs');
const path = require('path');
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
    appSrc.indexOf("var APP_DATA_VERSION = 'v95';") !== -1);
}

/* ---------------- 2. Item 1: pending profile emits ---------------- */
check('EMIT the pending-emit hold exists (memory-only, per biomId) (v108 named pin change: the emit mark threads through pend/push)',
  appSrc.indexOf('var pendingProfileEmits = {};') !== -1 &&
  appSrc.indexOf('function pendProfileEmit(core, seq, mark)') !== -1);
check('EMIT an unsealable emit pends instead of vanishing (null seal, null result, rejection and throw all route to pendProfileEmit)',
  (appSrc.match(/pendProfileEmit\(core, seq, mark\)/g) || []).length >= 4 &&
  appSrc.indexOf('function attemptProfileEmit(core, seq, sealing, hasSealDep, mark)') !== -1);
check('EMIT pending emits retry at flush start AND flush end (the same-flush-window landing)',
  (appSrc.match(/retryPendingProfileEmits\(\)/g) || []).length >= 3 &&
  appSrc.indexOf('function retryPendingProfileEmits()') !== -1 &&
  (appSrc.match(/await retryPendingProfileEmits\(\);/g) || []).length >= 2);
check('EMIT a landed emit clears its pending entry, and only a SEALED record is ever queued',
  appSrc.indexOf('delete pendingProfileEmits[sealedCore.biomId];') !== -1 &&
  appSrc.indexOf('function pushProfileCore(sealedCore, seq, mark)') !== -1 &&
  appSrc.indexOf('sealing = deps.encryptProfileCore(core)') !== -1);
check('EMIT the flush loop stays awake while an emit is pending (flush-end re-arm and the catch both count pending emits; v110 named pin change: the catch counts UNPARKED work — a queue holding only parked items must not spin the ladder)',
  (appSrc.match(/Object\.keys\(pendingProfileEmits\)/g) || []).length >= 3 &&
  appSrc.indexOf('(anyUnparkedWork() || Object.keys(pendingProfileEmits).length)') !== -1);
check('EMIT the Vault gets one bounded re-init before the seal concedes null (ensureReady)',
  appSrc.indexOf('Vault.ensureReady = function () {') !== -1 &&
  appSrc.indexOf('Vault._ensureReadyTried') !== -1 &&
  appSrc.indexOf('Vault.encryptProfileCore = function (core) {') !== -1 &&
  appSrc.indexOf("typeof Vault.ensureReady === 'function'") !== -1 &&
  appSrc.indexOf('return ensure.then(function (ok)') !== -1);

/* ---------------- 3. Item 2: failed-warm retry at scan-view mount ---------------- */
{
  const i = appSrc.indexOf('enterScanView: function ()');
  const body = i === -1 ? '' : appSrc.slice(i, i + 1100);
  check('WARM mounting a scan view retries a FAILED warm (the dead end is gone)',
    body.indexOf("palmWarmState === 'failed'") !== -1 && body.indexOf('this.retryWarm()') !== -1);
}
check('WARM the details-to-palm transition kicks through enterScanView (retry included), not bare start',
  appSrc.indexOf('try { Pipeline.enterScanView(); } catch (e) {}') !== -1);

/* ---------------- 4. Item 3: sheets ---------------- */
check('SHEETS the page entry animation carries NO fill mode (no permanent transform on active sections)',
  cssSrc.indexOf('section.page.active{display:block;animation:pagein var(--dur-page) var(--ease-emph)}') !== -1 &&
  cssSrc.indexOf('animation:pagein var(--dur-page) var(--ease-emph) both') === -1);
{
  const i = cssSrc.indexOf('@media (min-width:641px){');
  const block = i === -1 ? '' : cssSrc.slice(i, i + 1600);
  check('SHEETS one sheet treatment from 641px up exists (medium band included)',
    i !== -1 && block.indexOf('#walletAdd:not(.hidden)') !== -1 && block.indexOf('#walletScanCard:not(.hidden)') !== -1);
  check('SHEETS the page behind is scroll-locked while a sheet is open (>=641)',
    block.indexOf('body.sheet-open{overflow:hidden}') !== -1);
  check('SHEETS the scan sheet camera block is height-capped at >=641 (controls visible without scrolling)',
    block.indexOf('#walletScanCard .camwrap{aspect-ratio:auto;height:min(44vh,400px)}') !== -1);
}
check('SHEETS the veil is the light dim at every >=641 width (weight only — the heavy .42/3px frost is gone)',
  cssSrc.indexOf('background:rgba(16,46,72,.28)') !== -1 &&
  cssSrc.indexOf('rgba(16,46,72,.42)') === -1 &&
  cssSrc.indexOf('backdrop-filter:blur(2px)') !== -1);
check('SHEETS phone composition untouched: the base backdrop rules stand and no <=640 sheet geometry was added',
  cssSrc.indexOf('.sheet-backdrop{display:none}') !== -1 &&
  cssSrc.indexOf('body.sheet-open .sheet-backdrop{display:block}') !== -1 &&
  !/@media \(max-width:640px\)\{[^}]*walletAdd/.test(cssSrc));

console.log('v105-field-fixes: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
