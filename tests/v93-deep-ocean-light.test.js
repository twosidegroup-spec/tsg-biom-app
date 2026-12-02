/* TSG BIOM v93 — DEEP OCEAN, LIGHT MODE (the Chairman's pick,
   2026-11-28: the Deep Ocean Glass board — "like this one, but
   light background. Light mode actually. Not dark.").

   NAMED PIN CHANGE (Clear Trust rebuild, 2026-11-29): the
   Deep Ocean glow design this suite pinned was retired —
   the Chairman approved the "Clear Trust" app design
   (DESIGN-SPEC.md: light mode only, no glow, no gradients,
   no glass) and ordered it onto the real app as a layout
   rebuild. The checks below now pin the Clear Trust truth of
   the SAME surfaces this suite always covered (the field,
   the balance hero, the tiles, the primary, the loyalty
   chip, the role hero, the scan surfaces): everything is
   light, flat and solid, and every glow form is absent.
   The version-coherence check is unchanged.

   OMAR RE-PIN (2026-11-29, the Chairman's Omar order): the
   quick-action tile radius pin below now asserts 16px — the
   Omar radius ladder (16–20px for tiles) with ~40px glyphs.
   No other pin in this suite changed. */
/* FRESH-DESIGN RE-PIN (Chairman’s orders, 2026-11-29 — the fresh-design order of 09:59, the forget-every-previous-design order of 10:01 and the liquid-glass aesthetic correction of 10:03): the design checks in this suite pinned a superseded design and are re-pinned below to the fresh liquid-glass truth — light ice-blue liquid gradient field, frosted white panels at 10–25% opacity with heavy backdrop blur, a thin white light-rim brightest at the top-left, soft blue-grey shadows, circular icons, and SOLID camera surfaces. The version/chain checks are unchanged. */
/* REWORK RE-PIN (Chairman's verdict, 2026-11-29 12:04 — "the design is still the same; change the composition"): the greetings screen was recomposed — the .rolehero welcome panel is retired for a centred welcome (brand mark in a glass disc, two frosted-glass choice tiles side by side). The check below pins that new composition at the same strength: frosted glass material, rim light, ink text, no panel, no solid slab, no glow. */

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

check('OC the fresh liquid-glass layer exists in styles.css', ctAt !== -1);
check('OC the field stays LIGHT (the ice-blue liquid gradient with frosted white cards, never a dark or navy field)',
  cssSrc.indexOf('background:linear-gradient(165deg,#f4faff 0%,#e2f1fe 30%,#cbe9fd 58%') !== -1 &&
  cssSrc.indexOf('--surface:rgba(255,255,255,.66)') !== -1 && cssSrc.indexOf('#EDF4FE') === -1);
check('OC there is no aurora at all (the v92/v93 orb colours appear nowhere in the sheet)',
  cssSrc.indexOf('rgba(55,129,252') === -1 && cssSrc.indexOf('rgba(139,124,255') === -1 &&
  cssSrc.indexOf('rgba(45,212,191') === -1);
check('OC the balance hero\u2019s light is the rim, not a glow (frosted card face, white light-rim, soft blue-grey shadow, no luminous aura)',
  cssSrc.indexOf('background:linear-gradient(140deg,rgba(255,255,255,.52),rgba(255,255,255,.16) 52%,rgba(140,205,250,.34))') !== -1 &&
  cssSrc.indexOf('rgba(147,197,253') === -1 && cssSrc.indexOf('0 0 44px') === -1 &&
  cssSrc.indexOf('box-shadow:var(--shadow-l1),var(--rim-shadow)') !== -1);
check('OC tiles carry no aura (circular frosted-glass icon discs from the fresh layer)',
  cssSrc.indexOf('.qa-tile svg{width:58px;height:58px;padding:10px;box-sizing:border-box;border-radius:50%;') !== -1 &&
  cssSrc.indexOf('0 0 26px') === -1);
check('OC tile icons do not glow (no drop-shadow anywhere in the sheet)',
  cssSrc.indexOf('drop-shadow') === -1);
check('OC the primary and the active nav tab carry no glow (ice-gradient primary; frosted active tab)',
  cssSrc.indexOf('.btn.primary{background:linear-gradient(135deg,#57aae6,#2b7fc4)') !== -1 &&
  cssSrc.indexOf('0 0 30px') === -1 && cssSrc.indexOf('0 0 22px') === -1 &&
  cssSrc.indexOf('.nav button.active{color:var(--blue-dark);background:rgba(255,255,255,.55)}') !== -1);
check('OC the loyalty chip is a frosted pill printed on the card face (white glass, rim edge, rim light only — no glow)',
  (function () { const i = cssSrc.indexOf('.balpoints{'); const rule = i === -1 ? '' : cssSrc.slice(i, i + 320);
    return rule.indexOf('background:rgba(255,255,255,.45);border:1px solid var(--rim)') !== -1 &&
      rule.indexOf('box-shadow:var(--rim-shadow)') !== -1 && rule.indexOf('rgba(94,234,212') === -1; })() &&
  cssSrc.indexOf('rgba(94,234,212') === -1);
check('OC the greetings screen is the centred glass welcome (brand mark in a glass disc, two frosted choice tiles, ink text — no hero panel, no solid brand slab, no glow) (REWORK RE-PIN, Chairman\u2019s order 2026-11-29 12:04: composition changed)',
  cssSrc.indexOf('.rolehero{') === -1 &&
  cssSrc.indexOf('.greetwrap{max-width:560px;margin:0 auto;text-align:center;') !== -1 &&
  cssSrc.indexOf('.greetmark{width:94px;height:94px;') !== -1 &&
  cssSrc.indexOf('box-shadow:var(--shadow-l1),var(--rim-shadow)') !== -1 &&
  cssSrc.indexOf('.choicetile{') !== -1 &&
  cssSrc.indexOf('background:var(--glass);-webkit-backdrop-filter:blur(18px) saturate(1.5);backdrop-filter:blur(18px) saturate(1.5);') !== -1 &&
  cssSrc.indexOf('0 0 44px') === -1);
check('OC scan surfaces stay solid (the camera wrap is a solid stage with no glass, no blur and no gradient of its own — the glass lives on panels only)',
  (function () { const i = cssSrc.indexOf('.camwrap{'); const rule = i === -1 ? '' : cssSrc.slice(i, i + 220);
    return rule.indexOf('background:#0b1a26') !== -1 && rule.indexOf('backdrop-filter') === -1 && rule.indexOf('gradient') === -1; })() &&
  cssSrc.indexOf('drop-shadow') === -1);
check('OC version coherence: app, shell, stamps and chain agree at v95 data / v118 shell (v118 named pin change: the shell carries the release stamp) (v116 named pin change: the shell carries the release stamp) (v114 named pin change: the shell carries the release stamp) (v111 named pin change: the shell carries the release stamp) (v113 named pin change: the shell carries the release stamp) (v110 named pin change: the shell carries the release stamp) (v109 named pin change: the shell carries the release stamp)',
  appSrc.indexOf("var APP_DATA_VERSION = 'v95';") !== -1 &&
  swSrc.indexOf("const CACHE = 'tsg-biom-shell-v118';") !== -1 &&
  htmlSrc.indexOf('content="v95"') !== -1 && htmlSrc.indexOf('App v95') !== -1 &&
  B.BIOM_DATA_VERSIONS[B.BIOM_DATA_VERSIONS.length - 1] === 'v95' &&
  B.BIOM_DATA_VERSIONS.length === 59);

console.log('\nv93-deep-ocean-light: ' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
