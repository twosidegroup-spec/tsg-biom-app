/* TSG BIOM v91 — LIQUID GLASS · BIOM BLUE (the Chairman's
   design direction, 2026-11-28: 14 reference images; the colour
   decision — Biom Blue over iridescent — was Muse's, made on
   his order and reported to him the same morning).

   NAMED PIN CHANGE (Clear Trust rebuild, 2026-11-29): the
   Liquid Glass design this suite pinned was retired the same
   day it shipped — the Chairman approved the "Clear Trust"
   app design (DESIGN-SPEC.md, decided with ChatGPT) and
   ordered it onto the real app, rejecting a palette-only
   reskin with "you went back to the old design". The glass
   material no longer exists in the app, so the design checks
   below now pin the Clear Trust material truth of the SAME
   shell surfaces this suite always covered (top bar, balance
   card, tiles, primary buttons, bottom nav, the field):
   solid white cards, Deep Teal primaries, no glass, no blur,
   no surface gradients anywhere. The version-coherence check
   is unchanged.

   OMAR RE-PIN (2026-11-29, the Chairman's Omar order): two
   design values in this suite now assert the Omar craft
   standard — quick-action glyphs are ~40px in 16px-radius Ice
   tiles (56px box, 9px padding), and primary CTAs are full
   pills (his radius ladder: 999px for every primary CTA),
   superseding the 12px primary form on primaries only;
   secondary buttons keep the row radius. */
/* FRESH-DESIGN RE-PIN (Chairman’s orders, 2026-11-29 — the fresh-design order of 09:59, the forget-every-previous-design order of 10:01 and the liquid-glass aesthetic correction of 10:03): the design checks in this suite pinned a superseded design and are re-pinned below to the fresh liquid-glass truth — light ice-blue liquid gradient field, frosted white panels at 10–25% opacity with heavy backdrop blur, a thin white light-rim brightest at the top-left, soft blue-grey shadows, circular icons, and SOLID camera surfaces. The version/chain checks are unchanged. */
/* REWORK RE-PIN (Chairman's verdict, 2026-11-29 12:04 — "the dark mode colours are not good; remove dark mode entirely for now"): the header theme toggle (topTheme) is gone with the dark theme, so the top-bar pin below asserts the header WITHOUT it — brand, settings gear and notifications bell, with topTheme asserted absent. No other pin in this suite changed. */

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

check('GLASS the fresh liquid-glass layer exists in styles.css (the glass tokens live in the ONE :root)', ctAt !== -1 && cssSrc.indexOf('--glass2:rgba(255,255,255,.38)') !== -1);
check('GLASS the ice-blue ramp tokens are defined in the ONE :root (the fresh hexes; v66 token rule)',
  cssSrc.indexOf('--blue:#2b7fc4') !== -1 && cssSrc.indexOf('--blue-600:#4aa3e0') !== -1 &&
  cssSrc.indexOf('--blue-100:#d3ecfd') !== -1 && cssSrc.indexOf('--blue-50:#e9f6ff') !== -1 &&
  (cssSrc.match(/:root\{/g) || []).length === 1);
check('GLASS the liquid-glass material is the system (glass tokens, backdrop blur on panels, the white light-rim; the Clear Trust teal is gone)',
  cssSrc.indexOf('--glass:rgba(255,255,255,.22)') !== -1 && cssSrc.indexOf('backdrop-filter:blur(18px)') !== -1 &&
  cssSrc.indexOf('--rim-shadow:inset 0 1px 0 rgba(255,255,255,.9)') !== -1 && cssSrc.indexOf('#126B78') === -1);
check('GLASS the balance card is the credit-card face (frosted glass, hero radius, the balance at the display token)',
  cssSrc.indexOf('.balcard{position:relative;overflow:hidden;border-radius:var(--radius-hero);') !== -1 &&
  cssSrc.indexOf('.balcard .balnum{font-size:var(--fs-display)') !== -1);
check('GLASS primary buttons carry the light ice-blue gradient at the fresh 16px radius (no pills — the Chairman said he never asked for them, 2026-11-29)',
  cssSrc.indexOf('.btn.primary{background:linear-gradient(135deg,#57aae6,#2b7fc4)') !== -1 &&
  cssSrc.indexOf('.btn{background:var(--surface);color:var(--text);border:1px solid var(--rim);border-radius:16px;') !== -1);
check('GLASS the bottom nav is the floating frosted-glass bar (inset from the screen edges, frosted active tab)',
  cssSrc.indexOf('.nav{position:fixed;left:10px;right:10px;bottom:calc(10px') !== -1 &&
  cssSrc.indexOf('.nav button.active{color:var(--blue-dark);background:rgba(255,255,255,.55)}') !== -1);
check('GLASS the top bar is the pinned glass app header (brand + settings gear — NO theme toggle: dark mode removed by the Chairman\u2019s order, 2026-11-29 12:04; NO notifications bell: the Notifications page was removed by the Chairman\u2019s order, 2026-11-30 05:28 — v101 RE-PIN)',
  cssSrc.indexOf('.topbar{position:sticky;top:0;z-index:40;') !== -1 &&
  htmlSrc.indexOf('id="topBell"') === -1 && htmlSrc.indexOf('id="inboxBadge"') === -1 &&
  htmlSrc.indexOf('id="topTheme"') === -1 && htmlSrc.indexOf('id="topSettings"') !== -1);
check('CLEAR the retired blue/iridescent glow colours appear nowhere (no aurora, no glow orbs, no board hexes)',
  cssSrc.indexOf('#1951FC') === -1 && cssSrc.indexOf('#3781FC') === -1 &&
  cssSrc.indexOf('#8B7CFF') === -1 && cssSrc.indexOf('#2DD4BF') === -1 &&
  cssSrc.indexOf('rgba(55,129,252') === -1);
check('GLASS blur never reaches a scan surface: the camera wrap is solid and carries no backdrop-filter (scan speed is sacred)',
  (function () { const i = cssSrc.indexOf('.camwrap{'); const rule = i === -1 ? '' : cssSrc.slice(i, i + 220);
    return rule.indexOf('background:#0b1a26') !== -1 && rule.indexOf('backdrop-filter') === -1; })());
check('GLASS text-contrast guard: cards are frosted glass carrying ink text, and the quick-action glyphs sit in circular glass discs',
  cssSrc.indexOf('.card{background:var(--glass);') !== -1 &&
  cssSrc.indexOf('.qa-tile svg{width:58px;height:58px;padding:10px;box-sizing:border-box;border-radius:50%;') !== -1);
check('VERSION app, shell, chain and stamps agree at v95 data / v118 shell (v118 named pin change: the shell carries the release stamp) (v116 named pin change: the shell carries the release stamp) (v114 named pin change: the shell carries the release stamp) (v111 named pin change: the shell carries the release stamp) (v113 named pin change: the shell carries the release stamp) (v110 named pin change: the shell carries the release stamp) (v109 named pin change: the shell carries the release stamp)',
  (appSrc.match(/APP_DATA_VERSION = '(v\d+)'/) || [])[1] === 'v95' &&
  swSrc.indexOf("CACHE = 'tsg-biom-shell-v118'") !== -1 &&
  htmlSrc.indexOf('<meta name="biom-build" content="v95">') !== -1 &&
  htmlSrc.indexOf('TSG Biom · App v95 · TwoSide Group') !== -1 &&
  B.BIOM_DATA_VERSIONS[B.BIOM_DATA_VERSIONS.length - 1] === 'v95' &&
  B.BIOM_DATA_VERSIONS.length === 59);

console.log('\n' + (fail === 0 ? 'ALL v91 TESTS PASSED (' + pass + ')' : fail + ' FAILURES, ' + pass + ' passed'));
if (fail) process.exit(1);
