/* P5D Finding 4 / P3b — strict recovery-sheet validation in
   Vault.importSheet (app side; the frozen biometrics.js decoder
   is untouched). The strict block is extracted VERBATIM from
   app.js and exercised with the real encoder: a genuine sheet
   passes the gate (the frozen decoder is reached), a sheet with
   a stray character is refused before the decoder, and a sheet
   whose final character is pad-bit tampered is refused too. */
'use strict';
const fs = require('fs');
const path = require('path');
const B = require(path.join(__dirname, '..', 'biometrics.js'));
const appSrc = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log('  ok  ' + name + (detail ? '  [' + detail + ']' : '')); }
  else { fail++; console.log('FAIL  ' + name + (detail ? '  [' + detail + ']' : '')); }
}

/* Extract the exact strict-validation lines from Vault.importSheet. */
const start = appSrc.indexOf('var strictClean =');
const end = appSrc.indexOf('var raw = B.vaultRecoveryDecode(codeText);');
check('strict block present in Vault.importSheet', start !== -1 && end > start);
const block = appSrc.slice(start, end);
/* gate(codeText) -> true when the strict block lets the sheet through
   to the frozen decoder, false when it returns the refusal. */
const gate = new Function('codeText',
  'var Promise = { resolve: function (v) { return v; } };\n' +
  'var inner = function (codeText) {\n' + block + '\n};\n' +
  'var r = inner(codeText);\n' +
  'return !(r && r.ok === false);');

function rawKey(seed) {
  const out = new Uint8Array(32);
  let s = seed;
  for (let i = 0; i < 32; i++) { s = (s * 1103515245 + 12345) % 2147483648; out[i] = (s >>> 8) & 0xff; }
  return out;
}

let allGenuine = true, finals = {};
for (let k = 1; k <= 200; k++) {
  const sheet = B.vaultRecoveryEncode(rawKey(k * 7919));
  const clean = sheet.replace(/ /g, '');
  finals[clean.charAt(51)] = true;
  if (!gate(sheet)) allGenuine = false;
  /* The grouped, dashed and lower-case typings of the same sheet pass too. */
  if (!gate(clean.toLowerCase())) allGenuine = false;
  if (!gate(clean.replace(/(.{4})/g, '$1-').replace(/-$/, ''))) allGenuine = false;
}
check('200 genuine sheets (grouped / plain / lower-case / dashed) all pass the gate', allGenuine);
check('encoder final character is only ever A or Q', Object.keys(finals).sort().join(',') === 'A,Q', Object.keys(finals).join(','));

/* Stray character: the frozen decoder would silently drop it and
   decode the SAME key — the strict gate must refuse it. */
const sheet = B.vaultRecoveryEncode(rawKey(424242));
const stray = sheet.slice(0, 10) + '!' + sheet.slice(10);
check('frozen decoder alone would accept the stray-character sheet (defect shape)',
  !!B.vaultRecoveryDecode(stray));
check('stray-character sheet is refused by the strict gate', gate(stray) === false);
check('sheet with a digit outside 2-7 is refused', gate(sheet.slice(0, 5) + '8' + sheet.slice(6)) === false);
check('short sheet is refused', gate(sheet.slice(0, 40)) === false);
check('non-string input is refused', gate(null) === false && gate(42) === false);

/* Pad-bit tampering: flip the final A/Q to a neighbour whose low
   four bits are non-zero — same decoded key under the frozen
   decoder, refused by the gate. */
const cleanSheet = sheet.replace(/ /g, '');
const last = cleanSheet.charAt(51);
const tamperedLast = last === 'A' ? 'B' : 'R';
const tampered = cleanSheet.slice(0, 51) + tamperedLast;
const decOrig = B.vaultRecoveryDecode(cleanSheet), decTamp = B.vaultRecoveryDecode(tampered);
check('frozen decoder alone decodes the pad-bit-tampered sheet to the same key (defect shape)',
  !!decOrig && !!decTamp && Buffer.from(decOrig).equals(Buffer.from(decTamp)));
check('pad-bit-tampered sheet is refused by the strict gate', gate(tampered) === false);

console.log(fail === 0 ? 'ALL P5D SHEET CHECKS PASSED (' + pass + ')' : fail + ' FAILURE(S)');
process.exit(fail === 0 ? 0 : 1);
