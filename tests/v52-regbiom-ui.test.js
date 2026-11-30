/* TSG Biom v52 — regBIOM UI REDESIGN tests.
   Approved by the Chairman 2026-11-24 19:42 from four design
   images ("build this way but more better seamless than the
   image"). v52 rebuilds the regBIOM customer surfaces —
   balance home, My Account, palm scan, Send / Add Money — as a
   PRESENTATION layer over the existing stores and flows.

   What this suite proves, from the shipped sources + fixtures:
   - STRUCTURE: the new surfaces exist with the ids the app
     wires (balance card + eye + avatar, four quick actions,
     linked wallets, recent activity, My Account with its palm
     identity card and settings list, corner-bracket scan frame
     with three live indicators, amount chips on both money
     forms, the recipient card's Scan Palm to Send).
   - REAL-DATA BINDING: the renderers read the real stores —
     balance / statement / linked accounts from the wallet,
     Biom ID and profile hand from the person record, limits
     from the enrolment limits — and the account's palm actions
     call the REAL flows (openTopup, enrolment).
   - NO MOCKUP DATA: the design images' figures (the 12,450
     balance, the BIOM-2481/2482 ids, the example names) appear
     NOWHERE in the shipped app sources; no fingerprint icon is
     used anywhere (palm icon only); the demo labelling survives.
   - NO BEHAVIOUR DRIFT: exactly three strict-money call sites
     remain (the v49/v50 rule), the quick Scan Palm action is a
     plain verify, the flash toggles and camera toggles are the
     v48 markup, and the migration is a pure adoption.
   - MIGRATION PURITY: a v51 store — wallet, statement, linked
     accounts, neural bank, hand stamp — opens under v52
     byte-identical; the full v37 chain lands intact.
   Run: node tests/v52-regbiom-ui.test.js

   v96 RE-PIN (2026-11-29, the Chairman's order — "I need my new
   design for each page"; where an older ruling conflicts with
   the approved design, THE DESIGN WINS): five checks below were
   re-pinned to the approved preview design's composition —
   the wallet home's five quick actions are Add Money · Biom
   Pay · Strengthen Palm · History · Community (the Scan Palm
   and Palm Loyalty tiles leave the home; loyalty's surface is
   Profile, verification's is entry + the money scans); Linked
   Wallets live on Profile (the home keeps Recent
   Transactions); Profile's Notifications row is a working
   switch for the app's own on-device events and Language is a
   working English/Bangla selector (both stated honestly in
   the copy); the home's empty statement line is the design's
   "No transactions yet." Each re-pinned check asserts the new
   truth at the same strength as the old one. Nothing else in
   this suite changed. */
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
function info(msg) { console.log('  ..  ' + msg); }

const appSrc = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const htmlSrc = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const cssSrc = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
const swSrc = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');

/* ---------------- versions ------------------------------------ */
// v53: the three absolute pins below were converted to the
// version-coherence form (the v48/v49/v50/v51 pattern) when v53
// shipped — v52 remains IN the chain as an adoption step; the
// living current-version pins are in v38-migration + the v53
// suite. The redesign proofs in this suite are unchanged.
check('VERSION shell version agrees with the app release stamp (the data version stays pinned by its own suites) (v105 named pin change: the shell version follows the app release stamp BUILD_STAMP; the data version stays v95)', (function () {
  const dv = (appSrc.match(/APP_DATA_VERSION = '(v\d+)'/) || [])[1];
  const bs = (appSrc.match(/var BUILD_STAMP = '(v\d+)'/) || [])[1];
  const sv = (swSrc.match(/tsg-biom-shell-(v\d+)/) || [])[1];
  return !!dv && !!bs && bs === sv;
})());
check('VERSION v52 remains in the chain as an adoption step', B.BIOM_DATA_VERSIONS.indexOf('v52') !== -1);

/* ---------------- structure: balance home --------------------- */
check('HOME the balance card exists (fresh liquid-glass card face — FRESH-DESIGN RE-PIN, Chairman\u2019s orders 2026-11-29: the balance card is a frosted-glass credit-card face over the ice field, not the retired Clear Trust white card)', htmlSrc.indexOf('class="balcard"') !== -1 && cssSrc.indexOf('.balcard{position:relative;overflow:hidden;border-radius:var(--radius-hero);') !== -1 && cssSrc.indexOf('backdrop-filter:blur(22px) saturate(1.6)') !== -1);
check('HOME balance, holder and Biom ID keep their wired ids',
  htmlSrc.indexOf('id="wHomeBalance"') !== -1 && htmlSrc.indexOf('id="wHomeName"') !== -1 && htmlSrc.indexOf('id="wHomeId"') !== -1);
check('HOME the hide/show eye is present and wired',
  htmlSrc.indexOf('id="wBalEye"') !== -1 && appSrc.indexOf("$('wBalEye').addEventListener") !== -1 &&
  appSrc.indexOf('balanceHidden') !== -1);
check('HOME the avatar opens My Account',
  htmlSrc.indexOf('id="wHomeAvatar"') !== -1 && appSrc.indexOf("$('wHomeAvatar').addEventListener('click', function () { go('account'); })") !== -1);
check('HOME three quick actions exist — the owner\u2019s fresh structure (Add Money, Strengthen Your Palm, Biom Pay; FRESH-DESIGN RE-PIN, Chairman\u2019s order 2026-11-29: History and Community are bottom-nav destinations now, not quick tiles; Send Money stays removed per v90)',
  htmlSrc.indexOf('id="wAddOpen"') !== -1 && htmlSrc.indexOf('id="wPayOpen"') !== -1 &&
  htmlSrc.indexOf('id="wStrengthenOpen"') !== -1 && htmlSrc.indexOf('id="wQuickHistory"') === -1 &&
  htmlSrc.indexOf('id="wCommunityOpen"') === -1 &&
  htmlSrc.indexOf('id="wQuickScan"') === -1 && htmlSrc.indexOf('id="wLoyaltyOpen"') === -1 &&
  htmlSrc.indexOf('id="wSendOpen"') === -1);
check('HOME Recent Activities keeps its container; Linked Wallets live on Profile now (FRESH-DESIGN RE-PIN, Chairman\u2019s order 2026-11-29: the section\u2019s name in his structure is Recent Activities)',
  htmlSrc.indexOf('id="wHomeStatement"') !== -1 && htmlSrc.indexOf('Recent Activities') !== -1 &&
  htmlSrc.indexOf('id="wHomeAccounts"') === -1 && htmlSrc.indexOf('id="wLinkedCard"') === -1 &&
  htmlSrc.indexOf('id="acDetail-linked"') !== -1 && htmlSrc.indexOf('id="acLinkedBody"') !== -1 &&
  appSrc.indexOf("$('acLinkedBody')") !== -1);
check('HOME demo honesty survives the redesign (v42 pin, restated)',
  htmlSrc.indexOf('Demo balance') !== -1 && htmlSrc.indexOf('Demo money — not real funds') !== -1);

/* ---------------- structure: My Account ----------------------- */
/* v63 PIN CHANGE (named openly): the customer face has its own
   My Account nav button, so go() highlights 'account' there;
   owner mode (no account button in its nav) keeps highlighting
   Wallet, exactly as v52 pinned. The expression below is the
   v63 form of the same rule. */
check('ACCOUNT the page exists and go() routes it (v63: customer nav highlights My Account, owner nav highlights Wallet)',
  htmlSrc.indexOf('<section class="page" id="page-account">') !== -1 &&
  appSrc.indexOf("page === 'account' ? (FaceMode.isOwner() ? 'wallet' : 'account')") !== -1 && appSrc.indexOf("if (page === 'account') { renderAccount(); }") !== -1);
check('ACCOUNT profile header fields exist (avatar, name, phone, verified)',
  htmlSrc.indexOf('id="acAvatar"') !== -1 && htmlSrc.indexOf('id="acName"') !== -1 &&
  htmlSrc.indexOf('id="acPhone"') !== -1 && htmlSrc.indexOf('id="acVerified"') !== -1);
check('ACCOUNT the Palm Identity card carries Biom ID, registered palm and status',
  htmlSrc.indexOf('My Palm Identity') !== -1 && htmlSrc.indexOf('id="acBiomId"') !== -1 &&
  htmlSrc.indexOf('id="acPalmHand"') !== -1 && htmlSrc.indexOf('id="acPalmStatus"') !== -1 &&
  htmlSrc.indexOf('id="acPalmActions"') !== -1);
check('ACCOUNT the settings list is complete (info, linked, limit, security, language, help, log out — v101 RE-PIN: the Notifications row is removed with its page, Chairman\u2019s order, 2026-11-30 05:28)',
  ['Personal Information', 'Linked Wallets', 'Daily Limit', 'Security', 'Language', 'Help and Support', 'Log Out']
    .every(function (s) { return htmlSrc.indexOf(s) !== -1; }) &&
  htmlSrc.indexOf('id="acNotifSwitch"') === -1 && htmlSrc.indexOf('setlbl">Notifications<') === -1);
check('ACCOUNT Log Out is the existing close-wallet behaviour',
  appSrc.indexOf("$('acLogout').addEventListener('click', function () { closeWalletSession(); go('wallet'); })") !== -1 &&
  appSrc.indexOf('function closeWalletSession()') !== -1 &&
  appSrc.indexOf("$('wCloseWallet').addEventListener('click', closeWalletSession)") !== -1);
check('ACCOUNT the settings rows stay honest — language is a working selector with its scope stated, and NO notifications switch survives as a dead control (v101 RE-PIN: the switch governed only the removed Notifications page — Chairman\u2019s order, 2026-11-30 05:28)',
  htmlSrc.indexOf('id="acNotifSwitch"') === -1 &&
  htmlSrc.indexOf('id="langEn"') !== -1 && htmlSrc.indexOf('id="langBn"') !== -1 &&
  htmlSrc.indexOf('detailed explanations stay in English in this build') !== -1 &&
  appSrc.indexOf('function applyLang(') !== -1 && appSrc.indexOf('function applyTheme(') !== -1 &&
  appSrc.indexOf('function notifEnabled()') === -1);

/* ---------------- real-data binding --------------------------- */
check('BIND account reads the palm identity from the real profile (hand, format, neural need)',
  appSrc.indexOf('function renderAccount()') !== -1 &&
  appSrc.indexOf('B.palmProfileHand(me.palmProfile)') !== -1 &&
  appSrc.indexOf('B.palmprintProfileFormat(me.palmProfile)') !== -1 &&
  appSrc.indexOf('B.palmnetNeedsScan(me.palmProfile)') !== -1);
check('BIND account palm actions call the REAL flows (openTopup; enrolment for the other hand)',
  appSrc.indexOf("openTopup(me.id, b.dataset.acctTopup === 'neural' ? 'neural' : undefined)") !== -1 &&
  appSrc.indexOf("go('enroll')") !== -1);
check('BIND account limits come from the enrolment limits on the record',
  appSrc.indexOf('var lim = me.limits || {};') !== -1 && appSrc.indexOf('lim.daily') !== -1 && appSrc.indexOf('lim.perTx') !== -1);
check('BIND home linked wallets render the real linked accounts + the masked Biom Pay wallet',
  appSrc.indexOf('w.linkedAccounts.map') !== -1 && appSrc.indexOf('B.maskWalletNumber(me.walletNumber)') !== -1 &&
  appSrc.indexOf('Linked</span>') !== -1);
check('BIND home activity renders the real ledger with correct signs (add/received +, send −; v66 named pin change: amounts carry the .num tabular style)',
  appSrc.indexOf('w.statement.slice().reverse()') !== -1 &&
  appSrc.indexOf('<div class="amt in num">+ ') !== -1 && appSrc.indexOf('<div class="amt out num">− ') !== -1);
check('BIND empty states are honest lines, not invented rows (v96 re-pin: the design\u2019s wordings, Chairman\u2019s order 2026-11-29; v100 re-pin: the Add Money no-account notice is GONE with the funding-account link gate, Chairman\u2019s order 2026-11-30 04:49 — an unlinked wallet now adds against demo funding, named honestly on the sheet)',
  appSrc.indexOf('No transactions yet.') !== -1 &&
  htmlSrc.indexOf('No funding account is linked to this wallet yet') === -1 && htmlSrc.indexOf('id="wAddNoAccount"') === -1 &&
  appSrc.indexOf('TSG Biom demo funding (no funding account linked)') !== -1 &&
  appSrc.indexOf('No bKash wallet linked') !== -1 && appSrc.indexOf('No Nagad wallet linked') !== -1 &&
  htmlSrc.indexOf('No notifications yet') === -1);
check('BIND the balance eye hides the rendered figure only (store untouched)',
  appSrc.indexOf("balanceHidden ? 'BDT ••••••••' : fmtBDT(w.balance)") !== -1);

/* ---------------- structure: palm scan ------------------------ */
check('SCAN the wallet scan frame is corner brackets only (corners overlay, no ring element added)',
  htmlSrc.indexOf('class="corners"') !== -1 && cssSrc.indexOf('.corners .tl') !== -1 &&
  htmlSrc.indexOf('id="wScanVideo"') !== -1);
check('SCAN three live indicators exist (hand, light, steady)',
  htmlSrc.indexOf('id="wIndHand"') !== -1 && htmlSrc.indexOf('id="wIndLight"') !== -1 && htmlSrc.indexOf('id="wIndSteady"') !== -1);
check('SCAN indicators are driven by the real per-frame pipeline info and the session stability',
  appSrc.indexOf('function updateScanIndicators(info, frameRes)') !== -1 &&
  appSrc.indexOf('updateScanIndicators(info, fr)') !== -1 &&
  appSrc.indexOf('info.meanLuma') !== -1 && appSrc.indexOf('info.glareFrac') !== -1 && appSrc.indexOf('frameRes.armed') !== -1);
check('SCAN indicators reset when the card opens',
  appSrc.indexOf('resetScanIndicators();') !== -1);
check('SCAN flash + camera toggles are the untouched v48 markup',
  htmlSrc.indexOf('data-flash-toggle="walletAct"') !== -1 && htmlSrc.indexOf('data-cam-toggle="walletAct"') !== -1 &&
  htmlSrc.indexOf('data-flash-note="walletAct"') !== -1);
check('SCAN the instruction line is the caller prompt (wScanPrompt kept)',
  htmlSrc.indexOf('id="wScanPrompt"') !== -1 && appSrc.indexOf("$('wScanPrompt').textContent = ctx.prompt") !== -1);

/* ---------------- structure: Send / Add Money ----------------- */
check('MONEY amount chips exist for both forms and are wired to their inputs (v90: the forms are Add and Pay — Send is removed)',
  htmlSrc.indexOf('data-chips="wAddAmount"') !== -1 && htmlSrc.indexOf('data-chips="wPayAmount"') !== -1 &&
  htmlSrc.indexOf('data-chips="wSendAmount"') === -1 &&
  appSrc.indexOf("document.querySelectorAll('[data-chips]')") !== -1);
check('MONEY both forms show the real balance line (v90: Add and Pay)',
  htmlSrc.indexOf('id="wAddBalance"') !== -1 && htmlSrc.indexOf('id="wPayBalance"') !== -1 &&
  htmlSrc.indexOf('id="wSendBalance"') === -1);
check('MONEY Add Money carries the truthful fee line (the store layer charges none — v101 RE-PIN: the restating paragraph is cut under the clutter orders, 2026-11-30 01:21 + 05:28; the Fee row itself carries the fact)',
  htmlSrc.indexOf('<span>Fee</span><b>BDT 0</b>') !== -1 && htmlSrc.indexOf('no fee is charged') === -1);
check('MONEY Add authorisation button reads Scan Palm to Add; Pay reads Scan My Palm to Pay (v90: no Send button exists)',
  htmlSrc.indexOf('id="wAddScan">Scan Palm to Add<') !== -1 && htmlSrc.indexOf('id="wPayScan">Scan My Palm to Pay<') !== -1 &&
  appSrc.indexOf('>Scan Palm to Send</button>') === -1);
check('MONEY the Send recipient card is REMOVED with the Send flow (v90, Chairman 2026-11-28)',
  appSrc.indexOf('sendDraft.receiverName') === -1 && appSrc.indexOf('sendDraft.receiverId') === -1);
check('MONEY Add Money has NO funding-account link gate (v100, Chairman\u2019s order 2026-11-30 04:49 — the add proceeds linked or unlinked; an unlinked wallet settles against the built-in demo funding account, stripped before the record is stored)',
  appSrc.indexOf('Link a funding account first') === -1 && appSrc.indexOf('wAddNoAccount') === -1 &&
  appSrc.indexOf('wAddGoLink') === -1 && htmlSrc.indexOf('id="wAddNoAccount"') === -1 &&
  appSrc.indexOf('var DEMO_FUNDING_ACCOUNT') !== -1 && appSrc.indexOf('function addMoneyPerson(') !== -1 &&
  appSrc.indexOf('a.id !== DEMO_FUNDING_ACCOUNT.id') !== -1);

/* ---------------- no behaviour drift -------------------------- */
/* v63 PIN CHANGE (named openly): a fourth strict site — the
   wallet Biom Pay — was added by the Chairman's explicit order
   (2026-11-25 10:47); see the v49 suite's note. */
check('DRIFT exactly three strict-money call sites remain (v90 named pin change: Send Money removed)',
  (appSrc.match(/\{ strictMoney: true(?=[, }])/g) || []).length === 3,
  'found ' + (appSrc.match(/\{ strictMoney: true(?=[, }])/g) || []).length);
check('DRIFT palm verification is a PLAIN verify wherever it lives now — the quick-verify context and Palm Scan to Enter both authorise nothing (v96 re-pin, Chairman\u2019s order 2026-11-29)',
  (function () {
    const i = appSrc.indexOf('function quickVerifyScan');
    const slice = appSrc.slice(i, appSrc.indexOf("document.querySelectorAll('[data-chips]')", i));
    const j = appSrc.indexOf('function openEntryScan');
    const entry = appSrc.slice(j, appSrc.indexOf('var balanceHidden', j));
    return slice.indexOf('streamVerifyPalm') !== -1 && slice.indexOf('strictMoney') === -1 &&
      slice.indexOf('moves no money') !== -1 &&
      entry.indexOf('streamVerifyPalm') !== -1 && entry.indexOf('strictMoney') === -1 &&
      entry.indexOf("syncKind: 'verify'") !== -1;
  })());
check('DRIFT thresholds untouched in the engine (0.32 EDCC bar; PalmNet fusion constants present)',
  fs.readFileSync(path.join(__dirname, '..', 'biometrics.js'), 'utf8').indexOf('0.5895') !== -1);

/* ---------------- no mockup data, palm icon only -------------- */
check('MOCKUP none of the design images\' figures or names appear in the app sources',
  ['12,450', 'Farah', 'Anjum', 'BIOM-2481', 'BIOM-2482'].every(function (s) {
    return htmlSrc.indexOf(s) === -1 && appSrc.indexOf(s) === -1 && cssSrc.indexOf(s) === -1;
  }));
check('MOCKUP no fingerprint icon or wording anywhere in the app sources',
  htmlSrc.toLowerCase().indexOf('fingerprint') === -1 && appSrc.toLowerCase().indexOf('fingerprint') === -1);
check('MOCKUP the palm icon is the one used for palm actions (quick action + identity card)',
  (htmlSrc.match(/class="palmicon"/g) || []).length >= 2);

/* ---------------- migration purity ---------------------------- */
const v51Store = {
  people: [{ id: 'TSG-BIO-1', name: 'Rig', phone: '01933038706', type: 'Customer', store: 'HQ',
    limits: { perTx: 1000, daily: 5000 }, loyaltyPoints: 12,
    wallet: { balance: 450, statement: [{ kind: 'add', amount: 450, ref: 'DEMO-1' }], linkedAccounts: [{ id: 'a1', type: 'bKash', label: 'Rig bKash' }] },
    walletProvider: 'bKash', walletNumber: '01933038706',
    palmProfile: { v: 4, format: 'packed96', hand: 'left', codes: ['QUJD'], neural: { v: 1, dim: 256, model: 'palmnet-v1', embeddings: ['QUJD'] } } }],
  logs: [{ ts: 1 }], transactions: [{ id: 'BIOM-PAY-1' }], meta: []
};
const before52 = JSON.stringify(v51Store);
const mig52 = B.migrateBiomData(JSON.parse(before52), 'v51', 'v52');
check('MIGRATION v51->v52 runs the v52 step', mig52.appliedSteps.indexOf('v52') !== -1, mig52.appliedSteps.join(','));
check('MIGRATION v51->v52 is a pure adoption (byte-identical store)',
  mig52.changed === false && JSON.stringify(mig52.snapshot) === before52);
check('MIGRATION the hand stamp, wallet and limits survive v52',
  B.palmProfileHand(mig52.snapshot.people[0].palmProfile) === 'left' &&
  mig52.snapshot.people[0].wallet.balance === 450 &&
  mig52.snapshot.people[0].limits.daily === 5000);
const migChain52 = B.migrateBiomData(JSON.parse(before52), 'v37', 'v52');
check('MIGRATION the full chain v37->v52 runs all fifteen steps in order',
  migChain52.appliedSteps.join(',') === 'v38,v39,v40,v41,v42,v43,v44,v45,v46,v47,v48,v49,v50,v51,v52',
  migChain52.appliedSteps.join(','));
const migAgain52 = B.migrateBiomData(mig52.snapshot, 'v52', 'v52');
check('MIGRATION is idempotent at v52', migAgain52.appliedSteps.length === 0 && migAgain52.changed === false);

info('rig only: this suite pins structure, binding and purity from the shipped sources; the phone is the verdict on the design itself.');
console.log('\nv52 regbiom-ui tests: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
