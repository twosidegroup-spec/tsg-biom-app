/* TSG BIOM v66 — DESIGN OVERHAUL (House System v2; the Chairman's
   order, 2026-11-25 ~22:47; team record:
   ~/workspace/tsg-biom-team/V66-DESIGN-RESEARCH-2026-11-25.md §B/§C).

   v66 is presentation only: one blue token system replaces the
   teal/blue split, the shell adapts per form (bottom tab bar
   <1024px, 248px sidebar >=1024px), wallet home gains a two-pane
   desktop composition, Activity becomes list–detail on desktop,
   the money flows present as centred sheets on desktop, enrolment
   splits on desktop, and the owner face runs at compact density.
   No flow, step order, bar, model pin, guard, strict-money site,
   encryption, signing or honest copy changes.

   This suite pins those properties against the shipped files.

   NAMED PIN CHANGE (Clear Trust rebuild, 2026-11-29): five
   token pins below (ramp, neutrals, radius scale, elevation,
   primary-button form) now assert the Chairman's approved
   Clear Trust design (DESIGN-SPEC.md), which superseded the
   House blue system. Every shell, wallet, sheet, enrol and
   behaviour pin in this suite is unchanged.

   v96 RE-PIN (2026-11-29, the Chairman's order — the approved
   design wins): one check re-pinned in place — the desktop
   wallet home. The owner face keeps this suite's two-pane
   grid; the customer face is the design's centred app column,
   and the linked-wallets card it placed in the grid now lives
   on Profile. No other pin in this suite changed.

   OMAR RE-PIN (2026-11-29, the Chairman's Omar order — bring
   the app to Omar Mohamed's measured craft standard): three
   design-value pins now assert the Omar values — the Display
   size is 36px (his hero money figure, ~34–36px extra-bold),
   the resting shadow is his barely-there black shadow (~8%
   black, no colour tint), and the motion tokens are his
   220–280ms band (240/280). Ramp, neutrals, radius scale,
   button form and every behaviour pin are unchanged. */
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
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const appSrc = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
const swSrc = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const vercel = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));

/* ---------- token singularity (House System v2, §B.1) ------------- */
check('TOKENS exactly one :root block carries the whole token system',
  (css.match(/:root\s*\{/g) || []).length === 1, 'roots=' + (css.match(/:root\s*\{/g) || []).length);
check('TOKENS the teal family is deleted (no --teal token, no teal hexes, no teal-tinted shadows)',
  css.indexOf('--teal') === -1 && css.indexOf('#075e55') === -1 && css.indexOf('#054a43') === -1 &&
  css.indexOf('#0b7a6e') === -1 && css.indexOf('rgba(6,60,54') === -1 && css.indexOf('rgba(7,94,85') === -1);
check('TOKENS the ramp is the fresh ice-blue ramp (950..600, primary #2b7fc4, mid #4aa3e0 — FRESH-DESIGN RE-PIN, Chairman\u2019s orders 2026-11-29: light ice-blue only, never dark, never hot; the token NAMES are unchanged)',
  css.indexOf('--blue-950:#0a2c42') !== -1 && css.indexOf('--blue-900:#0d3a56') !== -1 &&
  css.indexOf('--blue-800:#124a6e') !== -1 && css.indexOf('--blue-600:#4aa3e0') !== -1 &&
  css.indexOf('--blue:#2b7fc4') !== -1 && css.indexOf('--blue-dark:#1d6cb0') !== -1);
check('TOKENS neutrals are the fresh liquid-glass neutrals (ice field #dcefff, frosted surface rgba(255,255,255,.66), ink #10384f — FRESH-DESIGN RE-PIN, Chairman\u2019s orders 2026-11-29)',
  css.indexOf('--bg:#dcefff') !== -1 && css.indexOf('--surface:rgba(255,255,255,.66)') !== -1 && css.indexOf('--text:#10384f') !== -1);
check('TOKENS --muted keeps the v64 AA discipline (dashboard ink-soft #43536e, >=4.5:1 on --bg)',
  css.indexOf('--muted:#43536e') !== -1);
check('TOKENS the type scale is present (Display 36/32 — Omar hero figure, re-pinned 2026-11-29; Title 24/20, Heading 17/15, Body 15/14, Caption 12.5, Micro 11.5)',
  ['--fs-display:36px', '--fs-display-sm:32px', '--fs-title:24px', '--fs-title-sm:20px',
   '--fs-heading:17px', '--fs-heading-sm:15px', '--fs-body:15px', '--fs-body-compact:14px',
   '--fs-caption:12.5px', '--fs-micro:11.5px'].every(function (t) { return css.indexOf(t) !== -1; }));
check('TOKENS the numeric style is tabular with tight tracking, applied to balances and amounts',
  css.indexOf('.num{font-variant-numeric:tabular-nums;letter-spacing:-.01em}') !== -1 &&
  css.indexOf('.balcard .balnum') !== -1 && css.indexOf('.amt') !== -1);
check('TOKENS spacing is the 4pt scale and radius is the fresh liquid-glass scale (14 row / 16 compact / 22 card / 28 hero; the pill token survives for dots and badges only — FRESH-DESIGN RE-PIN, Chairman\u2019s orders 2026-11-29: pills were never his instruction)',
  ['--sp-1:4px', '--sp-2:8px', '--sp-3:12px', '--sp-4:16px', '--sp-6:24px', '--sp-8:32px', '--sp-12:48px',
   '--radius-row:14px', '--radius-card-compact:16px', '--radius-card:22px', '--radius-hero:28px', '--radius-pill:999px']
    .every(function (t) { return css.indexOf(t) !== -1; }));
check('TOKENS elevation is the liquid-glass family: soft blue-grey shadows plus the white light-rim (FRESH-DESIGN RE-PIN, Chairman\u2019s aesthetic correction 2026-11-29 — his recipe: soft blue-grey shadows, thin white rim brightest top-left; L1 hero only; L2 sheets/drawers)',
  css.indexOf('--shadow:0 10px 26px rgba(31,78,121,.10)') !== -1 && css.indexOf('--shadow-l1:') !== -1 && css.indexOf('--shadow-l2:') !== -1 &&
  css.indexOf('--rim-shadow:inset 0 1px 0 rgba(255,255,255,.9)') !== -1 &&
  css.indexOf('.balcard{position:relative;overflow:hidden;border-radius:var(--radius-hero);') !== -1 &&
  css.indexOf('box-shadow:var(--shadow-l1),var(--rim-shadow)') !== -1);
check('TOKENS primary money buttons carry the light ice-blue gradient at the fresh 16px button radius; secondary buttons are frosted glass at the same radius (FRESH-DESIGN RE-PIN, Chairman\u2019s orders 2026-11-29 — no pills: he never asked for them)',
  css.indexOf('.btn.primary{background:linear-gradient(135deg,#57aae6,#2b7fc4)') !== -1 && css.indexOf('.btn{background:var(--surface);color:var(--text);border:1px solid var(--rim);border-radius:16px;') !== -1);
check('TOKENS motion tokens carry the Omar craft rhythm (240/280ms in his 220–280ms band — re-pinned 2026-11-29; the standard ease is unchanged from v64)',
  css.indexOf('--dur-state:240ms') !== -1 && css.indexOf('--dur-page:280ms') !== -1 && css.indexOf('--ease-std:cubic-bezier(0.2,0,0,1)') !== -1);

/* ---------- density modes ------------------------------------------ */
check('DENSITY comfortable is the default and compact is a token-density switch (owner face)',
  css.indexOf('--density-pad:20px') !== -1 && css.indexOf('--density-row:56px') !== -1 &&
  css.indexOf('body[data-density="compact"]{--density-pad:14px;--density-row:44px') !== -1 &&
  css.indexOf('.card{padding:var(--density-pad)}') !== -1);
check('DENSITY applyFaceChrome publishes the density of the active face',
  appSrc.indexOf("document.body.dataset.density = owner ? 'compact' : 'comfortable'") !== -1);

/* ---------- adaptive shell (§B.2/§B.3) ------------------------------ */
check('SHELL the nav keeps its v63 contract (same #mainNav, buttons, data-page targets)',
  html.indexOf('<nav class="nav" id="mainNav">') !== -1 &&
  ['wallet', 'activity', 'account', 'dashboard', 'enroll', 'terminal', 'registry', 'more']
    .every(function (p) { return html.indexOf('data-page="' + p + '"') !== -1; }));
check('SHELL below 1024px the nav is the floating frosted-glass tab bar (the base .nav rule — FRESH-DESIGN RE-PIN, Chairman\u2019s aesthetic correction 2026-11-29: his recipe\u2019s floating glass bar, inset from the screen edges)',
  /\.nav\{position:fixed;left:10px;right:10px;bottom:calc\(10px/.test(css) &&
  css.indexOf('.nav button.active{color:var(--blue-dark);background:rgba(255,255,255,.55)}') !== -1);
check('SHELL at >=1024px the same nav re-forms as a fixed 248px left sidebar',
  css.indexOf('@media (min-width:1024px)') !== -1 &&
  /\.nav\{left:0;right:auto;top:0;bottom:0;width:248px/.test(css) &&
  css.indexOf('main{margin-left:248px') !== -1);
check('SHELL the sidebar carries a brand block and the owner group pins to its foot in owner mode only',
  css.indexOf('.nav::before{content:"TSG BIOM"') !== -1 &&
  css.indexOf('body.mode-owner .nav button[data-page="dashboard"]{margin-top:auto}') !== -1);
check('SHELL owner destinations reach the sidebar through the existing v63 gating (no new routes)',
  appSrc.indexOf("b.classList.toggle('hidden', !show)") !== -1 &&
  appSrc.indexOf("document.querySelectorAll('#mainNav button')") !== -1);

/* ---------- wallet home + activity (§B.2) ---------------------------- */
check('WALLET desktop wallet home: the owner face keeps the two-pane grid; the customer face is the design\u2019s centred app column (v96 re-pin, Chairman\u2019s order 2026-11-29 — the DOM changed with the design: the linked-wallets card moved to Profile)',
  css.indexOf('#walletHome{display:grid;grid-template-columns:5fr 7fr') !== -1 &&
  css.indexOf('#wActivityCard{grid-column:2}') !== -1 &&
  css.indexOf('body.mode-customer.role-customer #walletHome{display:block}') !== -1 &&
  css.indexOf('body.mode-customer.role-customer main{margin:0 auto;max-width:640px}') !== -1 &&
  html.indexOf('id="wLinkedCard"') === -1 && html.indexOf('id="wActivityCard"') !== -1);
check('ACTIVITY the inspector panel exists in the wallet page and is filled from the real ledger entry',
  html.indexOf('id="activityInspector"') !== -1 && html.indexOf('id="activityDetailBody"') !== -1 &&
  appSrc.indexOf('function showActivityDetail(e, me)') !== -1 &&
  appSrc.indexOf('data-act-idx') !== -1 && appSrc.indexOf('<b>Settlement:</b>') !== -1 &&
  appSrc.indexOf('<b>Biom ID:</b>') !== -1 && appSrc.indexOf('<b>Device:</b>') !== -1);
check('ACTIVITY the inspector is desktop-only (mobile keeps the v63 behaviour)',
  appSrc.indexOf("window.matchMedia('(min-width: 1024px)').matches") !== -1);

/* ---------- money flows as desktop sheets (§B.2) ---------------------- */
check('SHEETS a real backdrop element exists and is shown only while a flow is open on the wallet page (v77 mechanism change: body.sheet-open class maintained in app.js replaces the v66 body:has() selectors — same visual rule, no per-mutation style re-test)',
  html.indexOf('id="sheetBackdrop"') !== -1 && html.indexOf('class="sheet-backdrop"') !== -1 &&
  css.indexOf('body.sheet-open .sheet-backdrop') !== -1 &&
  css.indexOf('body:has(#page-wallet.active #walletAdd') === -1 &&
  appSrc.indexOf("classList.toggle('sheet-open'") !== -1 &&
  appSrc.indexOf("'walletAdd'") !== -1 && appSrc.indexOf("'walletSend'") === -1 && appSrc.indexOf("'walletPay'") !== -1);
check('SHEETS Send / Add Money / Biom Pay present as centred 480px modal sheets at >=1024px only',
  css.indexOf('#walletAdd:not(.hidden),#walletSend:not(.hidden),#walletPay:not(.hidden)') !== -1 &&
  css.indexOf('width:min(480px,94vw)') !== -1 && css.indexOf('box-shadow:var(--shadow-l2)') !== -1 &&
  (function () { const i = css.indexOf('#walletAdd:not(.hidden)'); return i > css.indexOf('@media (min-width:1024px)'); })());
check('SHEETS the scan step inside a sheet keeps the full guidance treatment (scan card sheets too)',
  css.indexOf('#walletScanCard:not(.hidden)') !== -1 && html.indexOf('id="wIndHand"') !== -1 &&
  html.indexOf('id="wScanPillText"') !== -1);

/* ---------- enrolment split screen (§B.2) ----------------------------- */
check('ENROL the desktop form is one centred column — the fresh design drops the split screen (FRESH-DESIGN RE-PIN, Chairman\u2019s order 2026-11-29; the how-it-works aside stays in the DOM, unshown)',
  html.indexOf('class="enroll-split"') !== -1 && html.indexOf('class="enroll-side"') !== -1 &&
  html.indexOf('class="enroll-main"') !== -1 && css.indexOf('.enroll-split{display:block}') !== -1 &&
  css.indexOf('.enroll-side{display:none}') !== -1 && css.indexOf('#page-enrol .enroll-main{max-width:680px;margin:0 auto}') !== -1);
check('ENROL the side panel lines are the v64 layered copy, verbatim',
  /* v98 PIN CHANGE (named openly): the Chairman ordered the
     positioning instruction lines off the camera step
     (2026-11-29 23:50 — the same sentence family he ordered
     out of the camera block). The two lines ("Whole palm in
     the frame…" / "Hold steady, then tap Scan Palm…") are
     gone from both the sidebar and the palm-step scanprep;
     the Good light line — the one preparation fact that
     decides most scans — remains in both places, and the
     nothing-to-line-up fact survives once, in the collapsed
     how-it-works explanation. */
  (html.match(/Face a light so your palm is clearly lit/g) || []).length === 2 &&
  (html.match(/Whole palm in the frame/g) || []).length === 0 &&
  (html.match(/Hold steady, then tap Scan Palm/g) || []).length === 0 &&
  (html.match(/nothing to line up/g) || []).length === 1);

/* ---------- owner face (§B.3) ------------------------------------------ */
check('DESK the Desk becomes a console home on desktop (KPI strip over log/actions columns)',
  css.indexOf('#page-dashboard.active{display:grid;grid-template-columns:7fr 5fr') !== -1 &&
  css.indexOf('#page-dashboard>.statsstrip{grid-column:1/-1') !== -1 &&
  css.indexOf('#page-dashboard>.desk-actions{grid-column:2') !== -1);
check('REGISTRY the desktop list–detail pattern is present (row click opens the detail panel) (v77 mechanism change: .detail-open class maintained in app.js replaces the :has() selector)',
  html.indexOf('id="registryDetail"') !== -1 && html.indexOf('id="registryDetailBody"') !== -1 &&
  appSrc.indexOf('function showRegistryDetail(p)') !== -1 &&
  css.indexOf('#page-registry.active.detail-open') !== -1 &&
  css.indexOf('#page-registry.active:has(') === -1 &&
  appSrc.indexOf("classList.toggle('detail-open'") !== -1);
check('REGISTRY grant/revoke in the panel routes through the existing row toggle (behaviour unchanged)',
  appSrc.indexOf("document.querySelector('[data-owner-toggle=\"' + id + '\"]')") !== -1 &&
  html.indexOf('id="registryDetailOwnerBtn"') !== -1);

/* ---------- skeletons per form (F-11) ----------------------------------- */
check('SKELETONS row-shaped skeletons exist for desktop alongside the mobile card skeletons',
  css.indexOf('.skelrow{height:44px') !== -1 && css.indexOf('.skelcard{height:56px') !== -1 &&
  html.indexOf('id="walletProfilesSkeleton"') !== -1);

/* ---------- version + migration (§D.5 / item 9) -------------------------- */
check('VERSION app, shell, user-visible line and chain agree at v95 data / v118 shell (v118 named pin change: the shell carries the release stamp) (v116 named pin change: the shell carries the release stamp) (v114 named pin change: the shell carries the release stamp) (v111 named pin change: the shell carries the release stamp) (v113 named pin change: the shell carries the release stamp) (v110 named pin change: the shell carries the release stamp) (v109 named pin change: the shell carries the release stamp) (v95 named pin change: merchant terminal lightest)',
  (appSrc.match(/APP_DATA_VERSION = '(v\d+)'/) || [])[1] === 'v95' &&
  swSrc.indexOf("CACHE = 'tsg-biom-shell-v118'") !== -1 &&
  html.indexOf('TSG Biom · App v95 · TwoSide Group') !== -1 &&
  B.BIOM_DATA_VERSIONS[B.BIOM_DATA_VERSIONS.length - 1] === 'v95');
check('MIGRATION the v66 step is a pure adoption: a v65 store opens byte-identical',
  (function () {
    const store = {
      people: [{ id: 'TSG-BIO-1', name: 'Rig', phone: '01933038706', type: 'Customer', store: 'HQ',
        loyaltyPoints: 12, wallet: { balance: 450, statement: [{ kind: 'add', amount: 450, ref: 'DEMO-1' }], linkedAccounts: [] },
        palmProfile: { v: 4, format: 'packed96', hand: 'left', codes: ['QUJD'] } }],
      logs: [{ ts: 1 }], transactions: [{ id: 'BIOM-PAY-1' }], meta: []
    };
    const before = JSON.stringify(store);
    const mig = B.migrateBiomData(JSON.parse(before), 'v65', 'v66');
    return mig.appliedSteps.indexOf('v66') !== -1 && mig.changed === false && JSON.stringify(mig.snapshot) === before;
  })());

/* ---------- vercel.json headers (item 11) -------------------------------- */
check('VERCEL the existing manifest + service-worker rules survive',
  vercel.headers.some(function (h) { return h.source === '/manifest.webmanifest'; }) &&
  vercel.headers.some(function (h) { return h.source === '/sw.js'; }));
check('VERCEL the global security headers are added for /(.*)',
  (function () {
    const g = vercel.headers.find(function (h) { return h.source === '/(.*)'; });
    if (!g) return false;
    const map = {};
    g.headers.forEach(function (h) { map[h.key] = h.value; });
    return map['X-Frame-Options'] === 'DENY' && map['Referrer-Policy'] === 'no-referrer' &&
      map['Permissions-Policy'] === 'camera=(self), microphone=(), geolocation=()';
  })());

console.log(fail === 0 ? 'ALL V66 DESIGN TESTS PASSED (' + pass + ')' : fail + ' FAILURES, ' + pass + ' passed');
process.exit(fail === 0 ? 0 : 1);
