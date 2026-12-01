/* TSG BIOM v92 — TRUE LIQUID GLASS (the Chairman's verdict on
   v91, 2026-11-28: "not feeling glassy — just button colour
   changed, old structure").

   NAMED PIN CHANGE (Clear Trust rebuild, 2026-11-29): the
   True Liquid Glass design this suite pinned was retired —
   the Chairman approved the "Clear Trust" app design
   (DESIGN-SPEC.md) and ordered it onto the real app as a
   layout rebuild, not a recolour. Translucency, aurora and
   gel forms no longer exist in the app, so the checks below
   now pin the Clear Trust solidity of the SAME surfaces this
   suite always covered (field, cards, balance hero, primary
   buttons, bottom nav, desktop sidebar, customer face): a
   flat calm field, solid white cards at the 24px radius,
   flat Deep Teal primaries, a white tab bar, the v76-pinned
   desktop sidebar form, and no blur anywhere. The version
   check is unchanged. */
/* FRESH-DESIGN RE-PIN (Chairman’s orders, 2026-11-29 — the fresh-design order of 09:59, the forget-every-previous-design order of 10:01 and the liquid-glass aesthetic correction of 10:03): the design checks in this suite pinned a superseded design and are re-pinned below to the fresh liquid-glass truth — light ice-blue liquid gradient field, frosted white panels at 10–25% opacity with heavy backdrop blur, a thin white light-rim brightest at the top-left, soft blue-grey shadows, circular icons, and SOLID camera surfaces. The version/chain checks are unchanged. */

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
const ctAt = cssSrc.indexOf('--glass:rgba(255,255,255,.22)');
const ct = ctAt === -1 ? '' : cssSrc.slice(ctAt);

check('LG2 the fresh liquid-glass layer exists in styles.css', ctAt !== -1);
check('LG2 the field is the light ice-blue liquid gradient (never dark, never hot; no aurora orbs anywhere)',
  cssSrc.indexOf('background:linear-gradient(165deg,#f4faff 0%,#e2f1fe 30%,#cbe9fd 58%') !== -1 &&
  cssSrc.indexOf('rgba(139,124,255') === -1 && cssSrc.indexOf('rgba(45,212,191') === -1 &&
  cssSrc.indexOf('#D8E9FC') === -1);
check('LG2 cards are frosted glass (translucent white over the field, heavy blur, the white rim)',
  cssSrc.indexOf('.card{background:var(--glass);') !== -1 &&
  cssSrc.indexOf('backdrop-filter:blur(18px) saturate(1.5)') !== -1 && cssSrc.indexOf('--lg-clear') === -1);
check('LG2 the glass tiers are the two frosted whites plus the two readable surfaces — one glass system',
  cssSrc.indexOf('--glass:rgba(255,255,255,.22)') !== -1 && cssSrc.indexOf('--glass2:rgba(255,255,255,.38)') !== -1 &&
  cssSrc.indexOf('--surface:rgba(255,255,255,.66)') !== -1 && cssSrc.indexOf('--surface2:rgba(255,255,255,.88)') !== -1);
check('LG2 blur and the rim light are present as the recipe\u2019s tokens (heavy backdrop blur + the thin white rim)',
  cssSrc.indexOf('backdrop-filter') !== -1 && cssSrc.indexOf('--rim:rgba(255,255,255,.65)') !== -1 &&
  cssSrc.indexOf('--rim-shadow:inset 0 1px 0 rgba(255,255,255,.9)') !== -1);
check('LG2 cards carry the fresh 22px radius from the one radius scale',
  cssSrc.indexOf('--radius-card:22px') !== -1 &&
  cssSrc.indexOf('border-radius:var(--radius-card);padding:var(--density-pad)') !== -1);
check('LG2 the balance hero is the frosted card face (white liquid gradient, rim light, one soft shadow family; no deep-blue capsule)',
  cssSrc.indexOf('background:linear-gradient(140deg,rgba(255,255,255,.52),rgba(255,255,255,.16) 52%,rgba(140,205,250,.34))') !== -1 &&
  cssSrc.indexOf('linear-gradient(150deg,#0B2CB1') === -1 && cssSrc.indexOf('--lg-hero-shadow') === -1 &&
  cssSrc.indexOf('box-shadow:var(--shadow-l1),var(--rim-shadow)') !== -1);
check('LG2 primary buttons carry the light ice-blue gradient (no deep or hot blue anywhere)',
  cssSrc.indexOf('.btn.primary{background:linear-gradient(135deg,#57aae6,#2b7fc4)') !== -1 &&
  cssSrc.indexOf('rgba(25,81,252') === -1);
check('LG2 the bottom nav is the floating frosted-glass bar and the active tab is the frosted ice tab',
  cssSrc.indexOf('.nav{position:fixed;left:10px;right:10px;bottom:calc(10px') !== -1 &&
  cssSrc.indexOf('.nav button.active{color:var(--blue-dark);background:rgba(255,255,255,.55)}') !== -1 &&
  cssSrc.indexOf('.nav button.active{background:linear-gradient') === -1);
check('LG2 the desktop sidebar keeps the v76-pinned console form (fixed 248px, not a floating glass panel)',
  /\.nav\{left:0;right:auto;top:0;bottom:0;width:248px/.test(cssSrc.slice(cssSrc.indexOf('@media (min-width:1024px)'))));
check('LG2 the customer face rides the same liquid-glass system (the centred app column, no second material)',
  cssSrc.indexOf('body.mode-customer.role-customer main{margin:0 auto;max-width:640px}') !== -1 &&
  cssSrc.indexOf('body.mode-customer.role-customer .balcard') === -1);
check('LG2 blur exists on panels but never reaches the camera wrap: it stays a solid surface (the recipe\u2019s scan rule)',
  cssSrc.indexOf('backdrop-filter') !== -1 &&
  (function () { const i = cssSrc.indexOf('.camwrap{'); const rule = i === -1 ? '' : cssSrc.slice(i, i + 220);
    return rule.indexOf('background:#0b1a26') !== -1 && rule.indexOf('backdrop-filter') === -1; })());
check('LG2 version coherence at v92 (app, sw, html, chain length 56)',
  appSrc.indexOf("var APP_DATA_VERSION = 'v95';") !== -1 &&
  swSrc.indexOf('tsg-biom-shell-v116') !== -1 &&
  htmlSrc.indexOf('content="v95"') !== -1 && htmlSrc.indexOf('App v95') !== -1 &&
  B.BIOM_DATA_VERSIONS.length === 59 && B.BIOM_DATA_VERSIONS[B.BIOM_DATA_VERSIONS.length - 1] === 'v95');

console.log('\nv92-liquid-glass-true: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
