/* TSG BIOM v90 — THE LOYALTY TRANSFORMATION (the Chairman's
   order, 2026-11-28 10:13).

   His words, in substance: turn this into a full-fledged loyalty
   system that merchants use as their loyalty system. The customer
   app is for registering the palm and strengthening it (different
   angles, different light); the main scanning happens from the
   merchant account. Send Money is REMOVED — people send money in
   bKash itself, it is not needed here. Biom Pay stays. Declutter
   the buttons, make shapes and styles consistent, and stop
   showing technical writing to customers and merchants — plain
   words they understand; the technical talk stays on our side.

   This suite pins:
   - Send Money is GONE (no tile, no dialog, no flow wiring);
   - Palm Loyalty is a first-class wallet surface (tile + the
     account loyalty card it opens);
   - the quick-actions grid is the calm 3-column shape;
   - the plain-words loyalty explanation;
   - the v89 blocked card survives the transformation;
   - version coherence at v90.

   v96 RE-PINS (2026-11-29, the Chairman's order — the approved
   design wins): three checks re-pinned in place — the loyalty
   tile (the design's home has five actions and no tile;
   loyalty's first-class surfaces are the balance chip, the
   Profile card and the terminal) and the quick-actions grid
   (the customer home is the design's 5-across row; the base
   owner grid stays 3-column). Send Money stays REMOVED —
   that part of the v90 order is untouched by the design. */
/* FRESH-DESIGN RE-PIN (Chairman’s orders, 2026-11-29 — the fresh-design order of 09:59, the forget-every-previous-design order of 10:01 and the liquid-glass aesthetic correction of 10:03): design/structure pins in this suite that named a superseded design (Clear Trust, the v96 layout, the Omar polish) are re-pinned below to the fresh liquid-glass truth at the same or greater strength. Behaviour, security, money and sync checks are unchanged. */

'use strict';
const fs = require('fs');
const path = require('path');
const B = require('../biometrics.js');

let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log('  ok  ' + name + (detail ? '  [' + detail + ']' : '')); }
  else { fail++; console.log('FAIL  ' + name + (detail ? '  [' + detail + ']' : '')); }
}
const root = path.join(__dirname, '..');
const appSrc = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const swSrc = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const htmlSrc = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const cssSrc = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');

/* ---- Send Money is removed ------------------------------------ */
check('SEND no Send Money tile in the wallet home', htmlSrc.indexOf('id="wSendOpen"') === -1);
check('SEND no Send Money dialog in the page', htmlSrc.indexOf('id="walletSend"') === -1 && htmlSrc.indexOf('wSendAmount') === -1);
check('SEND no send flow wiring left in app.js',
  appSrc.indexOf('wSendOpen') === -1 && appSrc.indexOf('authoriseSend') === -1 &&
  appSrc.indexOf('renderSendConfirm') === -1 && appSrc.indexOf('sendDraft') === -1 &&
  appSrc.indexOf('setSendProgress') === -1);
check('SEND the sheet registry no longer lists a send sheet', appSrc.indexOf("id: 'walletSend'") === -1);
check('SEND Biom Pay and Add Money survive', htmlSrc.indexOf('id="wPayOpen"') !== -1 && htmlSrc.indexOf('id="wAddOpen"') !== -1);

/* ---- Loyalty is first-class ------------------------------------ */
/* v96 RE-PIN (2026-11-29, the Chairman's order — the approved
   design wins): the design's wallet home carries five actions
   and no loyalty tile; Palm Loyalty stays first-class on its
   remaining surfaces — the balance card's points chip, the
   Profile loyalty card (pinned immediately below, unchanged)
   and the merchant terminal's plain-words points line. */
check('LOYALTY the wallet home carries the balance-card points chip; the tile retired with the design\u2019s five actions (v96 re-pin)',
  htmlSrc.indexOf('id="wLoyaltyOpen"') === -1 && htmlSrc.indexOf('id="wHomePoints"') !== -1 &&
  htmlSrc.indexOf('Palm Loyalty') !== -1);
check('LOYALTY nothing wires a retired tile, and Profile — the loyalty card\u2019s home — is one tap away (avatar + Profile tab) (v96 re-pin)',
  appSrc.indexOf('wLoyaltyOpen') === -1 &&
  appSrc.indexOf("$('wHomeAvatar').addEventListener('click', function () { go('account'); })") !== -1 &&
  htmlSrc.indexOf('data-page="account"') !== -1);
check('LOYALTY the account loyalty card still renders from the ledger',
  htmlSrc.indexOf('id="acLoyaltyCard"') !== -1 && appSrc.indexOf('loyaltySectionHTML(me)') !== -1);
check('LOYALTY the explanation is plain words a customer understands',
  appSrc.indexOf('Every time a shop scans your palm, you earn points.') !== -1 &&
  appSrc.indexOf('the balance is counted from those records') === -1);
check('LOYALTY the terminal still tells the customer their points in plain words',
  appSrc.indexOf('points awarded — balance') !== -1);

/* ---- Declutter + consistency ------------------------------------ */
check('UI the quick-actions grid: 3 calm columns on every face — the owner\u2019s fresh structure has exactly three quick buttons (FRESH-DESIGN RE-PIN, Chairman\u2019s order 2026-11-29)',
  cssSrc.indexOf('.qa-grid{display:grid;grid-template-columns:repeat(3,1fr)') !== -1 &&
  cssSrc.indexOf('body.mode-customer.role-customer .qa-grid{grid-template-columns:repeat(5,1fr)}') === -1);
check('UI the Strengthen page speaks plainly (no burst/template jargon)',
  htmlSrc.indexOf('Take a few more photos of this palm') !== -1 &&
  htmlSrc.indexOf('burst capture') === -1);

/* ---- v89 blocked visibility survives ----------------------------- */
check('BLOCKED the wallet blocked card is still wired',
  htmlSrc.indexOf('id="wHomeBlocked"') !== -1 && appSrc.indexOf('blockedCardHTML(bInfo)') !== -1 &&
  appSrc.indexOf('but Add Money, Send Money, Biom Pay and palm scans are stopped') === -1);

/* ---- version coherence ------------------------------------------- */
check('VERSION app, shell, chain and stamps agree at v95 data / v118 shell (v118 named pin change: the shell carries the release stamp) (v116 named pin change: the shell carries the release stamp) (v114 named pin change: the shell carries the release stamp) (v111 named pin change: the shell carries the release stamp) (v113 named pin change: the shell carries the release stamp) (v110 named pin change: the shell carries the release stamp) (v109 named pin change: the shell carries the release stamp)',
  (appSrc.match(/APP_DATA_VERSION = '(v\d+)'/) || [])[1] === 'v95' &&
  swSrc.indexOf("CACHE = 'tsg-biom-shell-v118'") !== -1 &&
  htmlSrc.indexOf('<meta name="biom-build" content="v95">') !== -1 &&
  htmlSrc.indexOf('TSG Biom · App v95 · TwoSide Group') !== -1 &&
  B.BIOM_DATA_VERSIONS[B.BIOM_DATA_VERSIONS.length - 1] === 'v95' &&
  B.BIOM_DATA_VERSIONS.length === 59);

console.log('\n' + (fail === 0 ? 'ALL v90 LOYALTY-TRANSFORMATION TESTS PASSED (' + pass + ')' : fail + ' FAILURES, ' + pass + ' passed'));
if (fail) process.exit(1);
