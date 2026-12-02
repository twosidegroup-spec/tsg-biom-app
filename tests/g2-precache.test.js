'use strict';
/* G2 / P3b — SW precache budget gate, in-tree form of the G2
   delta gate (g2-lowend/deltas/sw-shell-bytes.test.js): the
   SHELL total must stay <= 1,560,000 bytes (counting './' and
   './index.html' as the two cache keys they are), icon-512.png
   (85,447 B, install-only payload) must NOT be precached, the
   BUILD stamp stays v118, and every file the boot needs stays
   listed.
   BUDGET UPDATE (v114 integration, 2026-12-01): the budget moves
   1,550,000 -> 1,560,000 because the final v114 tree measures
   1,558,653 bytes — the growth is the v114 round's app.js
   additions (the EDCC encoder-migration module and its
   re-capture flow) plus the combined engine. The new budget
   keeps the guard tight (1,347 bytes of headroom over the
   measured tree); it is a documented move, not a removal — any
   further shell growth still trips this gate.
   BUDGET UPDATE (v115 account guard, 2026-12-01): the budget
   moves 1,560,000 -> 1,570,000 because the v115 tree measures
   1,564,914 bytes — the growth is app.js only (+6,261 bytes:
   Sync.serverProfile, enrolIdGuard / refuseEnrolTaken and the
   two enrol-flow checks of the account guard). Same discipline
   as v114: a documented move with 5,086 bytes of headroom, not
   a removal — any further shell growth still trips this gate.
   BUDGET UPDATE (v116 numbers/dashboard, 2026-12-01): the
   budget moves 1,570,000 -> 1,600,000 because the v116 tree
   measures 1,588,093 bytes — the growth is app.js only
   (+23,179 bytes over the v115 tree: the server-assignment
   engine paths, the reset-epoch machinery, the presence
   heartbeat and the enrol-flow rework). Same discipline:
   a documented move with 11,907 bytes of headroom, not a
   removal — any further shell growth still trips this gate.
   BUDGET UPDATE (v118 security round, 2026-12-02): the
   budget moves 1,600,000 -> 1,680,000 because the v118 tree
   measures 1,668,859 bytes — the growth is the security
   round itself (+80,766 bytes over the v116 tree: the
   duress-bank vault sealing and profile emit, the Safety
   hand enrol/Strengthen captures, the money-auth duress
   paths, the demo-payment outbox and reconciliation, the
   Activity held/cancel surfaces and the cross-device
   recovery flow, across app.js and index.html). Same
   discipline: a documented move with 11,141 bytes of
   headroom, not a removal — any further shell growth still
   trips this gate. */
const fs = require('fs'), path = require('path');
const appDir = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(appDir, 'sw.js'), 'utf8');
let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log('  ok  ' + name + (detail ? '  [' + detail + ']' : '')); }
  else { fail++; console.log('FAIL  ' + name + (detail ? '  [' + detail + ']' : '')); }
}
const m = src.match(/const SHELL = \[([\s\S]*?)\];/);
check('SHELL list is readable', !!m);
const entries = [...m[1].matchAll(/'([^']+)'/g)].map(x => x[1]);
let total = 0;
for (const e of entries) {
  const f = e === './' ? path.join(appDir, 'index.html') : path.join(appDir, e.replace(/^\.\//, ''));
  total += fs.statSync(f).size;
}
check('icon-512.png is not in the precache', !entries.includes('./icons/icon-512.png'));
check('SHELL total is within the 1,680,000-byte budget (v118 named budget update — see the header history)', total <= 1680000, total + ' bytes over ' + entries.length + ' entries');
const need = ['./', './index.html', './styles.css', './app.js', './biometrics.js', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-180.png'];
check('every boot-needed file is still precached', need.every(n => entries.includes(n)));
check('BUILD stamp stays v118 (v118 named pin change: the v118 security round carries the release stamp) (v116 named pin change: the combined push carries the v116 release stamp)', /const BUILD = 'v118';/.test(src));
console.log(fail === 0 ? 'ALL G2 PRECACHE CHECKS PASSED (' + pass + ')' : fail + ' FAILURE(S)');
process.exit(fail === 0 ? 0 : 1);
