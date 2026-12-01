'use strict';
/* G2 / P3b — SW precache budget gate, in-tree form of the G2
   delta gate (g2-lowend/deltas/sw-shell-bytes.test.js): the
   SHELL total must stay <= 1,550,000 bytes (counting './' and
   './index.html' as the two cache keys they are), icon-512.png
   (85,447 B, install-only payload) must NOT be precached, the
   BUILD stamp stays v113, and every file the boot needs stays
   listed. */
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
check('SHELL total is within the 1,550,000-byte budget', total <= 1550000, total + ' bytes over ' + entries.length + ' entries');
const need = ['./', './index.html', './styles.css', './app.js', './biometrics.js', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-180.png'];
check('every boot-needed file is still precached', need.every(n => entries.includes(n)));
check('BUILD stamp stays v113', /const BUILD = 'v113';/.test(src));
console.log(fail === 0 ? 'ALL G2 PRECACHE CHECKS PASSED (' + pass + ')' : fail + ' FAILURE(S)');
process.exit(fail === 0 ? 0 : 1);
