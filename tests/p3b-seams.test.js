/* P3b — P8 (a)-class seam removals: S9.1, S6.1, S7.2, S1.2, S2.4.
   Each check pins the removal against the real app.js / index.html /
   styles.css; the two behavioural extractions (shellRefreshBlocked,
   makeScanIndicators) run the actual shipped function bodies with
   stubbed DOM surfaces. */
'use strict';
const fs = require('fs');
const path = require('path');
const appSrc = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const htmlSrc = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const cssSrc = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');

let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log('  ok  ' + name + (detail ? '  [' + detail + ']' : '')); }
  else { fail++; console.log('FAIL  ' + name + (detail ? '  [' + detail + ']' : '')); }
}
function sliceFn(src, startNeedle, endNeedle) {
  const a = src.indexOf(startNeedle), b = src.indexOf(endNeedle, a);
  return a !== -1 && b > a ? src.slice(a, b) : '';
}

/* ---------- S9.1: shell refresh held for open money sheets / chat draft ---------- */
const blockedFnSrc = sliceFn(appSrc, 'function shellRefreshBlocked()', 'function scheduleShellSelfCheck()');
check('S9.1 shellRefreshBlocked is extractable', blockedFnSrc.indexOf('walletAdd') !== -1);
function makeBlocked(rig) {
  const els = {
    walletAdd: { classList: { contains: function (c) { return c === 'hidden' ? !rig.addOpen : false; } } },
    walletPay: { classList: { contains: function (c) { return c === 'hidden' ? !rig.payOpen : false; } } },
    chatInput: { value: rig.chat || '' }
  };
  const $ = function (id) { return els[id] || null; };
  const documentStub = { querySelector: function () { return null; } };
  const fn = new Function('$', 'document', 'swFlowBusy',
    blockedFnSrc + '\nreturn shellRefreshBlocked;')($, documentStub, function () { return false; });
  return fn();
}
check('S9.1 open Add Money sheet holds the refresh', makeBlocked({ addOpen: true }) === true);
check('S9.1 open Biom Pay sheet holds the refresh', makeBlocked({ payOpen: true }) === true);
check('S9.1 non-empty chat input holds the refresh', makeBlocked({ chat: 'hello' }) === true);
check('S9.1 whitespace-only chat input does not hold it', makeBlocked({ chat: '   ' }) === false);
check('S9.1 nothing open and no draft lets the refresh through', makeBlocked({}) === false);

/* ---------- S1.2: consent Continue button can explain itself ---------- */
check('S1.2 the Continue button is not disabled in the markup',
  htmlSrc.indexOf('id="enrollDetailsNext" disabled') === -1 && htmlSrc.indexOf('id="enrollDetailsNext">') !== -1);
check('S1.2 no code re-disables the button from the consent box',
  appSrc.indexOf("enrollDetailsNext').disabled") === -1);
check('S1.2 the handler explanation still exists and fires on click',
  appSrc.indexOf("Please tick the consent box first") !== -1 &&
  appSrc.indexOf("$('enrollDetailsNext').addEventListener('click'") !== -1);

/* ---------- S6.1: blocked tiles disabled in renderWalletHome ---------- */
const homeSrc = sliceFn(appSrc, 'function renderWalletHome(me)', 'function showActivityDetail');
check('S6.1 renderWalletHome computes the block once for card and tiles',
  homeSrc.indexOf('var bInfo = blockedInfoFor(me.id);') !== -1);
check('S6.1 all three tiles are disabled from the blocked state',
  homeSrc.indexOf("'wAddOpen', 'wStrengthenOpen', 'wPayOpen'") !== -1 &&
  homeSrc.indexOf('tile.disabled = !!bInfo') !== -1);
check('S6.1 disabled tiles carry a visible disabled style (existing glass identity, opacity only)',
  cssSrc.indexOf('.qa-tile:disabled{opacity:.45;cursor:default}') !== -1);

/* ---------- S7.2: Light indicator reads the palm ROI ---------- */
check('S7.2 both stream loops publish the ROI palmMean on the frame info',
  (appSrc.match(/palmMean: r\.quality/g) || []).length === 2);
const indSrc = sliceFn(appSrc, 'function makeScanIndicators(prefix)', 'var balanceFlashPending');
check('S7.2 makeScanIndicators is extractable', indSrc.indexOf('QUALITY_PALM_DARK') !== -1);
function lightOf(info) {
  const seen = {};
  const setScanInd = function (id, state, text) { seen[id] = { _t: text, _s: state }; };
  const factory = new Function('setScanInd', 'QUALITY_PALM_DARK', indSrc + '\nreturn makeScanIndicators;')(setScanInd, 40);
  const ind = factory('x');
  ind.update(info, null);
  return seen['xIndLight'] ? seen['xIndLight']._t : null;
}
check('S7.2 backlit frame (bright surround 200, palm ROI 28) reads Too dark',
  lightOf({ hasHand: true, frameComplete: true, meanLuma: 200, palmMean: 28, glareFrac: 0 }) === 'Too dark');
check('S7.2 palm ROI 66 reads Good light even if the whole frame is dim',
  lightOf({ hasHand: true, frameComplete: true, meanLuma: 30, palmMean: 66, glareFrac: 0 }) === 'Good light');
check('S7.2 frames with no ROI reading fall back to whole-frame luma',
  lightOf({ hasHand: true, frameComplete: true, meanLuma: 30, palmMean: null, glareFrac: 0 }) === 'Too dark');

/* ---------- S2.4: picker first paint waits (bounded) for the blocked set ---------- */
const rwSrc = sliceFn(appSrc, 'function renderWallet()', '/* v96 PALM SCAN TO ENTER');
check('S2.4 renderWallet holds the picker paint behind ensureBlockedIds',
  rwSrc.indexOf('Sync.ensureBlockedIds()') !== -1 &&
  (rwSrc.match(/renderWalletProfiles\(people\)/g) || []).length === 1 &&
  rwSrc.indexOf('catch (e) { renderWalletProfiles(people); }') !== -1);
check('S2.4 the wait is bounded at 1.5 s',
  rwSrc.indexOf('setTimeout(res, 1500)') !== -1 && rwSrc.indexOf('Promise.race') !== -1);
check('S2.4 the paint still lands once the race settles (locked view only)',
  rwSrc.indexOf("renderWalletProfiles(walletPeopleCache)") !== -1);

console.log(fail === 0 ? 'ALL P3B SEAM CHECKS PASSED (' + pass + ')' : fail + ' FAILURE(S)');
process.exit(fail === 0 ? 0 : 1);
