/* TSG BIOM v94 — DECLUTTER (the Chairman's word, 2026-11-28, on
   the v93 renders): the buttons are "clutter with fills", the
   header and the sidebar clutter each other on desktop, the
   installed app must not show the install header at all, and
   the Create your Biom wallet page gets a redesign.

   NAMED PIN CHANGE (Clear Trust rebuild, 2026-11-29): the
   approved Clear Trust app design (DESIGN-SPEC.md) superseded
   the v94 layer. Its declutter truths survive and are pinned
   below in their new form: buttons are flat (one solid fill,
   no gel, no glow — now true of the WHOLE sheet, not one
   layer), the desktop top bar is still transparent with its
   brand text aside, and the enrol step rail still connects.
   One ruling is REVERSED by the new design and recorded here
   openly: the installed app KEEPS its header — the header is
   now the app's own brand header (brand + notifications
   bell), pinned on every screen by the design, so removing
   it would remove the app's own chrome. The enrol redesign
   check now pins the Register Your Palm presentation.

   OMAR RE-PIN (2026-11-29, the Chairman's Omar order): two
   design-value pins now assert the Omar radius ladder — the
   quick-action tile at 16px and the enrol icon disc at 12px
   (the 12–14px small band). No other pin changed. */
/* FRESH-DESIGN RE-PIN (Chairman’s orders, 2026-11-29 — the fresh-design order of 09:59, the forget-every-previous-design order of 10:01 and the liquid-glass aesthetic correction of 10:03): the design checks in this suite pinned a superseded design and are re-pinned below to the fresh liquid-glass truth — light ice-blue liquid gradient field, frosted white panels at 10–25% opacity with heavy backdrop blur, a thin white light-rim brightest at the top-left, soft blue-grey shadows, circular icons, and SOLID camera surfaces. The version/chain checks are unchanged. */
/* REWORK RE-PIN (Chairman's order, 2026-11-29 12:04 — "remove the Install button, I don't need it"): the surviving header install route this suite pinned has been removed on his order, so the check below flips at the same strength — no installBtn in the HTML and no install binding in app.js. */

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
const at = cssSrc.indexOf('---- Fresh-design restorations');
const dc = at === -1 ? '' : cssSrc.slice(at);

check('DC the fresh-design layer exists in styles.css', at !== -1);
check('DC buttons are liquid glass: the primary carries the light ice-blue gradient and there is no glow halo anywhere (FRESH-DESIGN RE-PIN — the flat Deep Teal declutter material was superseded by the Chairman\u2019s liquid-glass correction, 2026-11-29)',
  cssSrc.indexOf('.btn.primary{background:linear-gradient(135deg,#57aae6,#2b7fc4)') !== -1 &&
  cssSrc.indexOf('drop-shadow') === -1);
check('DC the fresh layer carries the glass material honestly (backdrop blur + the rim light in its own rules, no glow)',
  dc.indexOf('backdrop-filter') !== -1 && dc.indexOf('var(--rim-shadow)') !== -1 && dc.indexOf('drop-shadow') === -1);
check('DC the tile icons are circular frosted discs (the recipe\u2019s circular icons, glow stays off)',
  cssSrc.indexOf('drop-shadow') === -1 &&
  cssSrc.indexOf('.qa-tile svg{width:58px;height:58px;padding:10px;box-sizing:border-box;border-radius:50%;') !== -1);
check('DC the active nav tab is the frosted ice tab (the fresh bar\u2019s own form — no capsule, no top tick)',
  cssSrc.indexOf('.nav button.active{color:var(--blue-dark);background:rgba(255,255,255,.55)}') !== -1 &&
  cssSrc.indexOf('.nav button.active{background:linear-gradient') === -1);
check('DC desktop: the top bar is the one glass app header in every face (brand kept, no second bar, no transparent override)',
  cssSrc.indexOf('.topbar{position:sticky;top:0;z-index:40;') !== -1 &&
  cssSrc.indexOf('body.mode-owner .topbar{background:transparent') === -1 &&
  htmlSrc.indexOf('id="brandLogo"') !== -1);
check('DC installed app: the header STAYS (reversed ruling, recorded in the header comment: the header is the app\u2019s own brand header — CSS keeps it in standalone and the JS standalone class no longer hides it)',
  cssSrc.indexOf('@media (display-mode:standalone)') !== -1 &&
  cssSrc.indexOf('body.standalone .topbar{display:none}') === -1 &&
  cssSrc.indexOf('.topbar{display:none}') === -1 &&
  appSrc.indexOf("classList.add('standalone')") !== -1 &&
  appSrc.indexOf("addEventListener('appinstalled', markStandalone)") !== -1);
check('DC the header install route is REMOVED (Chairman\u2019s order, 2026-11-29 12:04 — REWORK RE-PIN)',
  appSrc.indexOf("$('installBtn')") === -1 &&
  htmlSrc.indexOf('id="installBtn"') === -1);
check('DC enrol redesign: the page is Register Your Palm in the fresh presentation (title + tagline), and the desktop form is one centred column — no side panel (FRESH-DESIGN RE-PIN, Chairman\u2019s order 2026-11-29)',
  htmlSrc.indexOf('<h1>Register your palm</h1>') !== -1 &&
  htmlSrc.indexOf('Your palm. Your wallet. Your identity.') !== -1 &&
  cssSrc.indexOf('.enroll-side{display:none}') !== -1 &&
  cssSrc.indexOf('#page-enrol .enroll-main{max-width:680px;margin:0 auto}') !== -1);
check('DC enrol redesign: the step header is the reference UI\'s labelled segments (v100 re-pin, Chairman\'s layout ruling 2026-11-30 01:36 — replaces the v94 dot rail: one step header, bar + label per step, our flow order details → palm → done)',
  cssSrc.indexOf('.enrollsteps{display:flex;gap:6px;margin:12px 0 16px}') !== -1 &&
  cssSrc.indexOf('.estep i{display:block;height:4px') !== -1 &&
  htmlSrc.indexOf('1 · Your details') !== -1 && htmlSrc.indexOf('2 · Palm scan') !== -1 && htmlSrc.indexOf('3 · Done') !== -1 &&
  htmlSrc.indexOf('enrolldots') === -1);
check('DC scan surfaces stay solid (the fresh layer styles no camera surface — the palm guide is an outline overlay only — and the camera wrap itself carries no blur)',
  dc.indexOf('.camwrap{') === -1 &&
  (function () { const i = cssSrc.indexOf('.camwrap{'); const rule = i === -1 ? '' : cssSrc.slice(i, i + 220);
    return rule.indexOf('background:#0b1a26') !== -1 && rule.indexOf('backdrop-filter') === -1; })());
check('VERSION app, shell, meta stamp, user-visible line and chain agree at v95 data / v118 shell (v118 named pin change: the shell carries the release stamp) (v116 named pin change: the shell carries the release stamp) (v114 named pin change: the shell carries the release stamp) (v111 named pin change: the shell carries the release stamp) (v113 named pin change: the shell carries the release stamp) (v110 named pin change: the shell carries the release stamp) (v109 named pin change: the shell carries the release stamp)',
  (appSrc.match(/APP_DATA_VERSION = '(v\d+)'/) || [])[1] === 'v95' &&
  swSrc.indexOf("CACHE = 'tsg-biom-shell-v118'") !== -1 &&
  htmlSrc.indexOf('<meta name="biom-build" content="v95">') !== -1 &&
  htmlSrc.indexOf('TSG Biom · App v95 · TwoSide Group') !== -1 &&
  B.BIOM_DATA_VERSIONS[B.BIOM_DATA_VERSIONS.length - 1] === 'v95');
check('CHAIN the migration chain has 58 links and the v94 step is a pure adoption',
  B.BIOM_DATA_VERSIONS.length === 59 &&
  (function () {
    const mig = B.migrateBiomData({ people: [], logs: [], transactions: [], meta: [] }, 'v93', 'v94');
    return mig.appliedSteps.indexOf('v94') !== -1 && mig.changed === false;
  })());

console.log('\nv94-declutter: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
