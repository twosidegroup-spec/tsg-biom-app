/* TSG Biom — v102 regression: the two holes the Chairman's
   2026-11-30 10:39 wallet-entry failure exposed.

   HOLE 1 — a dead profile push never self-healed: his local
   TSG-BIO-2841 bank existed, the server still held the 25 Nov
   tombstone (v1, already adopted locally), the outbox was
   empty, and nothing re-queued the push. The engine now
   reconciles after every pull (reconcileProfiles): a local
   profile whose server state is missing, tombstoned at an
   already-adopted version, or live-but-unversioned here is
   re-queued through noteProfile. Guards pinned below: a
   queued item is never duplicated, a pending purge wins, a
   block is never overridden, and a NEWER tombstone (a fresh
   cross-device delete, owned by applyTombstone/B7) is never
   resurrected.

   HOLE 2 — failed wallet-entry verifies left no server trace:
   the entry failure sheet attributed a spoof only to a
   signed-in session (none exists at entry), rode scored
   denials anonymously, and noted nothing at all for the
   judged failures that carry no diagnosis (spoof, liveness,
   no-usable-palm). The entry context now carries its target
   (entryFor) and every judged entry failure notes ONE
   attributed record; the stage rides the result string (the
   frozen record schema has no reason field). Money contexts
   set no entryFor and keep their exact pre-v102 records. */
'use strict';
const fs = require('fs');
const path = require('path');
const B = require(path.join(__dirname, '..', 'biometrics.js'));
const appSrc = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (extra ? ' — ' + extra : '')); }
}
function sliceBetween(src, a, b) {
  const i = src.indexOf(a); const j = src.indexOf(b, i);
  return i === -1 || j === -1 ? '' : src.slice(i, j);
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
function jsonRes(status, body) {
  return { status: status, json: function () { return Promise.resolve(body || {}); }, headers: { get: function () { return null; } } };
}

(async function () {

  /* ---------------- HOLE 1: engine behaviour ---------------- */
  const engineSrc = appSrc.slice(appSrc.indexOf('/* SYNC-ENGINE-BEGIN'), appSrc.indexOf('/* SYNC-ENGINE-END */'));
  check('H1 ENGINE the sync engine block is extractable from app.js', engineSrc.indexOf('function createBiomSync') !== -1);
  const createBiomSync = new Function(engineSrc + '\nreturn createBiomSync;')();
  const PERSON = { id: 'TSG-BIO-2841', name: 'Sajid', palmProfile: { v: 4, format: 'packed96', hand: 'left', codes: ['QUJD', 'REVG'], neural: { v: 1, dim: 256, model: 'palmnet-r3-ep12', embeddings: ['R0hJ'] } } };

  function makeWorld(opts) {
    opts = opts || {};
    const store = { outbox: [], versions: opts.versionsSeed || {}, tombstones: {}, blockedIds: {} };
    const prefs = { on: true, endpoint: 'http://api.test', deviceKey: 'bootstrap-key', deviceId: 'dev-1', deviceSecret: 'secret-1', label: 'Chairman phone' };
    let seq = 0;
    const server = { profile: opts.serverProfile, posts: [] };
    const fetchFn = function (url, o) {
      const body = JSON.parse(o.body || '{}');
      if (url.indexOf('/api/profiles?summary=1') !== -1) {
        const row = { biomId: PERSON.id, version: server.profile.version, deleted: !!server.profile.deleted };
        if (server.profile.blocked) row.blocked = true;
        return Promise.resolve(jsonRes(200, { profiles: [row] }));
      }
      server.posts.push({ biomId: body.biomId, reenrol: body.reenrol === true, baseVersion: body.baseVersion });
      if (server.profile.deleted) {
        if (body.reenrol === true && body.baseVersion === server.profile.version) {
          server.profile = { deleted: false, version: server.profile.version + 1 };
          return Promise.resolve(jsonRes(200, { version: server.profile.version }));
        }
        return Promise.resolve(jsonRes(409, { error: 'version conflict', currentVersion: server.profile.version, deleted: true }));
      }
      if (typeof body.baseVersion === 'number' && body.baseVersion < server.profile.version) {
        return Promise.resolve(jsonRes(409, { error: 'version conflict', currentVersion: server.profile.version }));
      }
      server.profile = { deleted: false, version: (body.baseVersion || 0) + 1 };
      return Promise.resolve(jsonRes(200, { version: server.profile.version }));
    };
    const engine = createBiomSync({
      B: B, modelId: 'palmnet-r3-ep12', appVersion: 'test',
      getPrefs: function () { return prefs; },
      loadOutbox: function () { return Promise.resolve(store.outbox); },
      saveOutbox: function (items) { store.outbox = items; return Promise.resolve(); },
      loadVersions: function () { return Promise.resolve(JSON.parse(JSON.stringify(store.versions))); },
      saveVersions: function (v) { store.versions = v; },
      loadTombstones: function () { return Promise.resolve(JSON.parse(JSON.stringify(store.tombstones))); },
      saveTombstones: function (m) { store.tombstones = m; },
      loadBlockedIds: function () { return Promise.resolve(JSON.parse(JSON.stringify(store.blockedIds))); },
      saveBlockedIds: function (m) { store.blockedIds = m; },
      loadPerson: function (id) { return Promise.resolve(id === PERSON.id ? PERSON : null); },
      applyTombstone: function () { return Promise.resolve(); },
      loadLocalPeople: function () { return Promise.resolve([PERSON]); },
      purgePending: function () { return !!opts.purgePending; },
      fetchFn: fetchFn,
      now: function () { return 1796010000000; },
      uuid: function () { return 'uuid-v102'; },
      onStatus: function () {},
      getSeq: function () { return seq; },
      setSeq: function (n) { seq = n; },
      saveCredential: function () {},
      signRequest: function (secret, deviceId, s) { return Promise.resolve('sig' + s); }
    });
    return { engine, store, server };
  }
  async function boot(w) {
    await w.engine.revive();
    await w.engine.pull();
    await sleep(250);
    await w.engine.flush();
    await sleep(100);
  }

  // His exact state: tombstone v1, version adopted, outbox empty.
  const his = makeWorld({ serverProfile: { deleted: true, version: 1 }, versionsSeed: { 'TSG-BIO-2841': 1 } });
  await boot(his);
  check('H1 HEAL an adopted tombstone with a surviving local bank is revived on boot (reenrol lands, version advances, queue drains)',
    his.server.profile.deleted === false && his.server.profile.version === 2 &&
    his.server.posts.length === 1 && his.server.posts[0].reenrol === true && his.server.posts[0].baseVersion === 1 &&
    his.store.outbox.length === 0 && his.store.versions['TSG-BIO-2841'] === 2,
    JSON.stringify({ profile: his.server.profile, posts: his.server.posts, outbox: his.store.outbox.length, versions: his.store.versions }));

  // Idempotent: a second boot over the healed state pushes nothing.
  const again = makeWorld({ serverProfile: his.server.profile, versionsSeed: his.store.versions });
  await boot(again);
  check('H1 HEAL idempotent — a second boot over the healed state queues no push',
    again.server.posts.length === 0 && again.store.outbox.length === 0,
    JSON.stringify(again.server.posts));

  // Guard (a): a pending purge wins.
  const purging = makeWorld({ serverProfile: { deleted: true, version: 1 }, versionsSeed: { 'TSG-BIO-2841': 1 }, purgePending: true });
  await boot(purging);
  check('H1 GUARD a pending Reset/purge for the ID is never undone by the heal',
    purging.server.posts.length === 0 && purging.server.profile.deleted === true,
    JSON.stringify(purging.server.posts));

  // Guard (b): a blocked live profile is never overridden.
  const blockedW = makeWorld({ serverProfile: { deleted: false, version: 5, blocked: true }, versionsSeed: {} });
  await boot(blockedW);
  check('H1 GUARD a blocked profile is never re-queued by the heal',
    blockedW.server.posts.length === 0, JSON.stringify(blockedW.server.posts));

  // Guard: a NEWER tombstone is a fresh cross-device delete — B7 owns it, no resurrection.
  const newer = makeWorld({ serverProfile: { deleted: true, version: 3 }, versionsSeed: { 'TSG-BIO-2841': 1 } });
  await boot(newer);
  check('H1 GUARD a tombstone newer than the known version is never resurrected',
    newer.server.posts.length === 0 && newer.server.profile.deleted === true,
    JSON.stringify(newer.server.posts));

  // Live row, no local version: the push fires and converges.
  const live = makeWorld({ serverProfile: { deleted: false, version: 3 }, versionsSeed: {} });
  await boot(live);
  check('H1 HEAL a live row this device holds no version for is pushed and converges',
    live.server.posts.length >= 1 && live.server.profile.deleted === false && live.store.versions['TSG-BIO-2841'] === live.server.profile.version,
    JSON.stringify({ posts: live.server.posts, profile: live.server.profile, versions: live.store.versions }));

  /* ---------------- HOLE 2: source pins ---------------- */
  const entrySrc = sliceBetween(appSrc, 'function openEntryScan', 'var balanceHidden');
  check('H2 ENTRY the entry scan context names its target (entryFor)',
    entrySrc.indexOf('entryFor: { id: person.id, name: person.name }') !== -1);
  check('H2 ENTRY the unreadable-bank refusal records its verdict, attributed, exactly once (entryNoted)',
    entrySrc.indexOf("result: 'Denied — Palm Bank Unreadable'") !== -1 &&
    entrySrc.indexOf('entryNoted: true') !== -1 &&
    entrySrc.indexOf('if (!auth.verified) { walletScanFailed(out); return; }') !== -1);

  const failedSrc = sliceBetween(appSrc, 'function walletScanFailed(out)', '/* v53 OWNER RECOVERY');
  check('H2 FAIL the spoof attribution falls back to the entry target when no session exists (v111 named pin change: the Denied branch is additionally guarded by !qualityNoted — a quality refusal notes its own record first; the fallback and the one-record rule are unchanged)',
    failedSrc.indexOf('var meSpoof = walletSessionPerson() || entryFor;') !== -1 &&
    failedSrc.indexOf('var spoofAttributed = false;') !== -1 &&
    failedSrc.indexOf('if (!qualityNoted && !spoofAttributed && ctx && ctx.syncKind && out && out.diag)') !== -1);
  check('H2 FAIL the scored Denied names the entry target; money contexts keep the anonymous shape and the plain result',
    failedSrc.indexOf("profileName: entryFor ? entryFor.name : ''") !== -1 &&
    failedSrc.indexOf("biomId: entryFor ? entryFor.id : ''") !== -1 &&
    failedSrc.indexOf("result: entryFor ? entryResult : 'Denied'") !== -1);
  check('H2 FAIL the no-diagnosis judged failures note an attributed record whose result carries the stage',
    failedSrc.indexOf("entryStage = 'Liveness Not Confirmed'") !== -1 &&
    failedSrc.indexOf("entryStage = 'No Usable Palm'") !== -1 &&
    failedSrc.indexOf("entryStage = 'Scanner Not Ready'") !== -1 &&
    failedSrc.indexOf("result: 'Denied — ' + entryStage") !== -1 &&
    failedSrc.indexOf('!out.diag') !== -1);
  check('H2 FAIL an already-noted outcome is never recorded twice',
    failedSrc.indexOf('var entryAlreadyNoted = !!(out && out.entryNoted);') !== -1 &&
    failedSrc.indexOf('if (!entryAlreadyNoted && ctx && ctx.syncKind') !== -1);

  /* ---------------- wiring pins ---------------- */
  check('WIRING the engine gets its reconciliation deps (local people + pending-purge registry)',
    appSrc.indexOf("loadLocalPeople: function () { return DB.all('people'); }") !== -1 &&
    appSrc.indexOf('purgePending: function (biomId) { return PendingDeletes.has(biomId); }') !== -1);
  check('WIRING reconciliation lives at the pull tail, behind the optional dep',
    appSrc.indexOf('await reconcileProfiles(rowById, freshTombstones);') !== -1 &&
    appSrc.indexOf('if (!deps.loadLocalPeople) return Promise.resolve(0);') !== -1);

  console.log(fail === 0 ? 'ALL V102 SELF-HEAL TESTS PASSED (' + pass + ')' : fail + ' V102 TEST(S) FAILED, ' + pass + ' passed');
  process.exit(fail === 0 ? 0 : 1);
})().catch(function (e) { console.log('FAIL v102 suite crashed: ' + (e && e.stack || e)); process.exit(1); });
