/* TSG BIOM v114 — EDCC ENCODER STAMP, CROSS-DEVICE ROUND TRIP.

   The migration suite (v114-encoder-migration) proves the stamp
   on-device: it lives on palmProfile, rides the vault clone, and
   is judged by encoderBankLegacy wherever a profile object is
   read. This suite proves the remaining leg the migration report
   flagged: the stamp TRAVELS. The sync record builder
   (B.syncProfileRecord, biometrics.js) carries it additively —
   only when the bank carries a non-empty stamp, so pre-v114
   emits stay byte-identical — and the API whitelist
   (lib/records.js shapeProfile) accepts a well-formed stamp the
   same additive way, so a profile written on one device reads
   back stamped on another, and an unstamped (legacy) profile
   still reads legacy after the same round trip.

   Chain proven here, with the real modules on both sides:
     person -> B.syncProfileRecord -> wire body (+ enc:'v1',
     as the sealed emit carries) -> API shapeProfile -> stored
     record -> receiving-device palmProfile -> encoderBankLegacy.

   All numbers here are RIG numbers; the phone is the verdict.
   Run: node tests/v114-encoder-sync.test.js */
'use strict';
const fs = require('fs');
const path = require('path');
const B = require('../biometrics.js');

/* The API shaping module: live-tree layout first
   (~/workspace/tsg-biom-api beside tsg-biom-app), then the
   v114-round copy layout (api/ beside app/). */
let shapeProfile = null;
try { shapeProfile = require('../../tsg-biom-api/lib/records.js').shapeProfile; }
catch (e1) {
  try { shapeProfile = require('../../api/lib/records.js').shapeProfile; }
  catch (e2) { shapeProfile = null; }
}

let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log('  ok  ' + name + (detail ? '  [' + detail + ']' : '')); }
  else { fail++; console.log('FAIL  ' + name + (detail ? '  [' + detail + ']' : '')); }
}

/* ---------------- the legacy predicate, extracted ------------- */
const appSrc = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const modStart = appSrc.indexOf('/* ================= v114: EDCC ENCODER MIGRATION =================');
const modEnd = appSrc.indexOf('/* ================= end v114 encoder migration module ================= */');
const modSrc = appSrc.slice(modStart, modEnd);
const M = new Function(modSrc +
  '\nreturn { ENCODER_VERSION: ENCODER_VERSION, encoderBankLegacy: encoderBankLegacy };')();

check('SETUP the API shapeProfile module is reachable from the app tree', typeof shapeProfile === 'function');

/* ---------------- (1) the app emit ---------------------------- */
const TS = 1796100000000;
const personStamped = { id: 'TSG-BIO-101', name: 'Stamped', palmProfile: { v: 4, format: 'packed96', codes: ['QUJD', 'REVG'], hand: 'right', encoderVersion: 'edcc-v114' } };
const personLegacy = { id: 'TSG-BIO-102', name: 'Legacy', palmProfile: { v: 4, format: 'packed96', codes: ['QUJD', 'REVG'], hand: 'right' } };
const personEmptyStamp = { id: 'TSG-BIO-103', name: 'Empty', palmProfile: { v: 4, format: 'packed96', codes: ['QUJD'], hand: 'left', encoderVersion: '' } };

const recStamped = B.syncProfileRecord(personStamped, TS);
check('EMIT a stamped bank emits encoderVersion with the running stamp',
  !!recStamped && recStamped.encoderVersion === 'edcc-v114' && recStamped.encoderVersion === M.ENCODER_VERSION);
check('EMIT the rest of the record is untouched (biomId, codes, hand ride as before)',
  !!recStamped && recStamped.biomId === 'TSG-BIO-101' && recStamped.hand === 'right' &&
  Array.isArray(recStamped.edccCodes) && recStamped.edccCodes.length === 2);

const recLegacy = B.syncProfileRecord(personLegacy, TS);
check('EMIT an unstamped (pre-v114) bank emits NO encoderVersion key — the legacy emit shape is unchanged',
  !!recLegacy && !('encoderVersion' in recLegacy));

const recEmpty = B.syncProfileRecord(personEmptyStamp, TS);
check('EMIT an empty-string stamp does not ride',
  !!recEmpty && !('encoderVersion' in recEmpty));

/* ---------------- (2) the API whitelist ----------------------- */
/* The wire body is the emit record plus enc:'v1', which the
   sealed emit (bankEncryptProfileCore) stamps when every
   template string sealed — the API requires it for any record
   carrying templates. */
function wire(rec) { return Object.assign({}, rec, { enc: 'v1' }); }

const shapedStamped = shapeProfile(wire(recStamped));
check('API a well-formed stamp survives shapeProfile onto the stored record',
  !shapedStamped.error && shapedStamped.record.encoderVersion === 'edcc-v114',
  shapedStamped.error || '');

const shapedLegacy = shapeProfile(wire(recLegacy));
check('API an unstamped emit shapes to a record with NO encoderVersion key (legacy stays legacy)',
  !shapedLegacy.error && !('encoderVersion' in shapedLegacy.record));

const shapedBogus = shapeProfile(Object.assign(wire(recStamped), { encoderVersion: 'bogus' }));
check('API a malformed stamp is dropped, never stored, and the record still shapes',
  !shapedBogus.error && !('encoderVersion' in shapedBogus.record));

/* ---------------- (3) the receiving device judges ------------- */
/* A receiving device holds the pulled record's bank as a
   palmProfile ({ codes, encoderVersion }); the same pure
   predicate judges it. */
function pulledProfile(record) {
  const p = { v: 4, format: 'packed96', codes: record.edccCodes.slice(), hand: record.hand };
  if ('encoderVersion' in record) p.encoderVersion = record.encoderVersion;
  return p;
}
check('ROUND TRIP stamped profile: app -> API -> app reads CURRENT (not legacy)',
  M.encoderBankLegacy(pulledProfile(shapedStamped.record)) === false);
check('ROUND TRIP unstamped profile: app -> API -> app still reads LEGACY',
  M.encoderBankLegacy(pulledProfile(shapedLegacy.record)) === true);

console.log(fail === 0 ? 'ALL ' + pass + ' CHECKS PASSED' : fail + ' FAILURE(S) of ' + (pass + fail));
process.exit(fail === 0 ? 0 : 1);
