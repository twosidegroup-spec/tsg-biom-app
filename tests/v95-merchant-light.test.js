/* TSG BIOM v95 — MERCHANT TERMINAL, LIGHTEST (the Chairman's
   word, 2026-11-28, on the live v94 build): the merchant
   desktop terminal is "not good at all" — fix it completely,
   and make nothing too dark: the lightest version, light mode.

   NAMED PIN CHANGE (Clear Trust rebuild, 2026-11-29): the
   merchant terminal block this suite pinned survives the
   Clear Trust rebuild intact in substance — the terminal is
   still the lightest surface in the app: the page sits on
   the calm field, the terminal is one solid white card with
   white inputs, and on desktop the card is the two-column
   point-of-sale layout (controls 380px left, scan stage
   right). What changed is only the material name: light
   GLASS became solid Clear Trust white, and the aurora field
   became the flat #F6F9FA field. The checks below pin the
   block's real current rules. The owner face's terminal, the
   camera surfaces and every scan rule are untouched, exactly
   as before.

   OMAR RE-PIN (2026-11-29, the Chairman's Omar order): the
   block slice below is now bounded at the Omar craft layer,
   which is appended after this block in styles.css — the
   check's scope is the merchant block itself, whose rules are
   unchanged; the craft layer's own white-on-brand rules
   (selected chips, the bell badge) are not merchant rules. */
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
const at = cssSrc.indexOf('---- Merchant terminal');
const omarAt = cssSrc.indexOf('---- Omar craft layer');
const ml = at === -1 ? '' : cssSrc.slice(at, omarAt > at ? omarAt : undefined);
const M = 'body.mode-customer.role-merchant #page-terminal';

check('ML the merchant terminal block exists in styles.css', at !== -1);
check('ML the navy slab stays retired: the terminal sits on the app field and its card is one frosted liquid-glass card (FRESH-DESIGN RE-PIN, Chairman\u2019s liquid-glass order 2026-11-29 — still the lightest surface in the app)',
  ml.indexOf(M + ' .card{') !== -1 &&
  ml.indexOf('background:var(--glass)') !== -1 &&
  ml.indexOf('border:1px solid var(--rim);color:var(--text)') !== -1 &&
  cssSrc.indexOf('--bg:#dcefff') !== -1);
check('ML the terminal card is frosted glass with the rim light, and the inputs stay light (white-glass fields, ink text) (FRESH-DESIGN RE-PIN, Chairman\u2019s order 2026-11-29)',
  ml.indexOf('box-shadow:var(--shadow),var(--rim-shadow)') !== -1 &&
  cssSrc.indexOf('input,select,textarea{width:100%;background:rgba(255,255,255,.65)') !== -1);
check('ML headings and labels are ink and muted (no white-on-navy text rules anywhere in the block)',
  ml.indexOf(M + ' .check{color:var(--text)}') !== -1 &&
  ml.indexOf('color:#b9cdf2') === -1 && ml.indexOf('color:#fff') === -1);
check('ML desktop: the card is a two-column point-of-sale layout (controls 380px, scan stage rest)',
  ml.indexOf('grid-template-columns:380px 1fr') !== -1 &&
  ml.indexOf('.card>.camwrap') !== -1 &&
  ml.indexOf('#termResult{grid-column:2}') !== -1);
check('ML the block is scoped to the merchant face only (owner terminal untouched)',
  ml.indexOf('body.mode-owner') === -1 && ml.split('role-merchant').length > 8);
check('ML scan surfaces stay solid (no camera styling in the merchant block)',
  !/camwrap\{|video\{|scanpill\{/.test(ml));
check('VERSION app, shell, meta stamp, user-visible line and chain agree at v95 data / v118 shell (v118 named pin change: the shell carries the release stamp) (v116 named pin change: the shell carries the release stamp) (v114 named pin change: the shell carries the release stamp) (v111 named pin change: the shell carries the release stamp) (v113 named pin change: the shell carries the release stamp) (v110 named pin change: the shell carries the release stamp) (v109 named pin change: the shell carries the release stamp)',
  (appSrc.match(/APP_DATA_VERSION = '(v\d+)'/) || [])[1] === 'v95' &&
  swSrc.indexOf("CACHE = 'tsg-biom-shell-v118'") !== -1 &&
  htmlSrc.indexOf('<meta name="biom-build" content="v95">') !== -1 &&
  htmlSrc.indexOf('TSG Biom · App v95 · TwoSide Group') !== -1 &&
  B.BIOM_DATA_VERSIONS[B.BIOM_DATA_VERSIONS.length - 1] === 'v95');
check('CHAIN the migration chain has 59 links and the v95 step is a pure adoption',
  B.BIOM_DATA_VERSIONS.length === 59 &&
  (function () {
    const mig = B.migrateBiomData({ people: [], logs: [], transactions: [], meta: [] }, 'v94', 'v95');
    return mig.appliedSteps.indexOf('v95') !== -1 && mig.changed === false;
  })());

console.log('\nv95-merchant-light: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
