/* TSG BIOM v112 — UNSLOP AUDIT (the Chairman's order, 2026-12-01:
   run the "Unslop Anything" skill — github.com/erkamyaman/
   unslop-anything, 32 detector rules — over the app's design and
   fix the genuine slop). Full audit: tsg-biom-team/unslop-audit/
   RESULTS.md. The detector fired 36 hits; verified in context,
   exactly ONE rule was a genuine, fixable defect class, plus one
   manual finding. Everything the tool flagged in the liquid-glass
   identity itself (glass, glow shadows, the card-face tracked
   label, the entry heading) is Class B — the Chairman's design
   law wins; those are NOT changed here and are listed for his
   ruling in the audit report.

   v112 changes (markup only — no flow, logic, style or copy
   changes):
   A1 LABEL ASSOCIATION — 30 visible <label> elements sat next to
      their input/select/textarea without wrapping it or naming
      it with `for`, so the control had NO programmatic name
      (a screen reader announces nothing; the detector's
      placeholder-label rule fired 23 times on the inputs that
      carry placeholders — the same defect existed on 8 selects
      it could not see). Each label now carries for="<id>",
      matching the four labels that already did. The one control
      with no label element at all (the registry search box)
      gained an aria-label mirroring its placeholder. Zero visual
      change: labels were already visible and already styled.
   A2 BIOM PAY TILE GLYPH — the dashboard's Biom Pay quick tile
      repeated the Strengthen tile's palm glyph exactly, so two
      different actions shared one icon. The tile now carries the
      app's own wallet glyph (the same vector the "Biom Pay
      wallet" settings row uses) — one icon family, stroke style
      and medallion untouched. Itemised separately in the audit
      report so the Chairman can reject just this item. */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log('  ok  ' + name + (detail ? '  [' + detail + ']' : '')); }
  else { fail++; console.log('FAIL  ' + name + (detail ? '  [' + detail + ']' : '')); }
}

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const appSrc = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const swSrc = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const buildTxt = fs.readFileSync(path.join(root, 'build.txt'), 'utf8').trim();
const engineSrc = fs.readFileSync(path.join(root, 'biometrics.js'));

/* ---------- stamps ---------- */
check('VERSION app, shell and chain agree at v95 data / v118 shell (v118 named pin change: the shell carries the release stamp) (v116 named pin change: the shell carries the release stamp) (v114 named pin change: the shell carries the release stamp)',
  appSrc.indexOf("var APP_DATA_VERSION = 'v95';") !== -1 || appSrc.indexOf("APP_DATA_VERSION = 'v95'") !== -1);
check('STAMP this release is v118 in sw.js, app.js and build.txt (the three move together) (v118 named pin change) (v116 named pin change)',
  swSrc.indexOf("const BUILD = 'v118';") !== -1 &&
  swSrc.indexOf("const CACHE = 'tsg-biom-shell-v118';") !== -1 &&
  appSrc.indexOf("var BUILD_STAMP = 'v118';") !== -1 &&
  buildTxt === 'v118');

/* ---------- engine frozen ---------- */
/* COMBINED-ENGINE ADOPTION UPDATE (v114 round, 2026-12-01): the
   frozen reference moves from the pre-v114 build (666256b7...) to
   the v114 combined engine (002eb24c...) — see ENGINE-RESULTS in
   the v114 round. The v112 audit's own claim is untouched: it
   never edited the engine. */
check('ENGINE biometrics.js SHA-256 is the v114 combined engine',
  crypto.createHash('sha256').update(engineSrc).digest('hex') ===
  '002eb24cf0ee799f1ca713b8744394128fa48a91951a2f4190773f1633976a89');

/* ---------- A1: every id'd control has a programmatic name ---------- */
const controlIds = [];
{
  const re = /<(?:input|select|textarea)\b[^>]*\bid="([^"]+)"/g;
  let m;
  while ((m = re.exec(html)) !== null) controlIds.push(m[1]);
}
check('A1 sweep found the app controls', controlIds.length >= 40, controlIds.length + ' controls');

const labelFors = new Set();
{
  const re = /<label\b[^>]*\bfor="([^"]+)"/g;
  let m;
  while ((m = re.exec(html)) !== null) labelFors.add(m[1]);
}
/* controls wrapped inside a <label>...</label> span */
const wrapped = new Set();
{
  const re = /<label\b[^>]*>([\s\S]*?)<\/label>/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    const inner = /<(?:input|select|textarea)\b[^>]*\bid="([^"]+)"/.exec(m[1]);
    if (inner) wrapped.add(inner[1]);
  }
}
const ariaNamed = new Set();
{
  const re = /<(?:input|select|textarea)\b[^>]*\bid="([^"]+)"[^>]*\baria-label="[^"]+"/g;
  let m;
  while ((m = re.exec(html)) !== null) ariaNamed.add(m[1]);
}
/* Deliberately excluded from the accessibility tree: the hidden
   chat file input is aria-hidden and is operated through its
   labelled attach button — it must stay unnamed AND hidden. */
const ariaExcluded = new Set();
{
  const re = /<(?:input|select|textarea)\b[^>]*\bid="([^"]+)"[^>]*\baria-hidden="true"/g;
  let m;
  while ((m = re.exec(html)) !== null) ariaExcluded.add(m[1]);
}
check('A1 the hidden chat file input stays aria-hidden behind its labelled button',
  ariaExcluded.has('chatImgFile') && html.indexOf('id="chatImgBtn"') !== -1 &&
  /id="chatImgBtn"[^>]*aria-label="Send an image"/.test(html));
const unnamed = controlIds.filter((id) => !labelFors.has(id) && !wrapped.has(id) && !ariaNamed.has(id) && !ariaExcluded.has(id));
check('A1 every control is named (label for=, wrapping label, or aria-label)',
  unnamed.length === 0, unnamed.length ? 'unnamed: ' + unnamed.join(', ') : 'all ' + controlIds.length + ' named');

for (const id of ['wAddAmount', 'wPayAmount', 'wPayStore', 'pfType', 'pfLabel',
  'vaultPass1', 'vaultPass2', 'vaultAckInput', 'vaultShowPass', 'vaultImportCode',
  'vaultImportPass', 'syncEndpoint', 'syncDeviceId', 'syncDeviceSecret', 'syncLabel',
  'wipeConfirmInput', 'enName', 'enPhone', 'enType', 'enStore', 'enWalletProvider',
  'enWalletNumber', 'enLimitPerTx', 'enLimitDaily', 'termSearch', 'termPerson',
  'termStore', 'termAmount', 'fieldAttemptTag', 'topReregInput']) {
  check('A1 label for="' + id + '"', labelFors.has(id));
}
check('A1 registry search carries its aria-label',
  html.indexOf('id="registrySearch" placeholder="Search by name, Biom ID or phone" aria-label="Search by name, Biom ID or phone"') !== -1);

/* ---------- A2: the three quick tiles carry three distinct glyphs ---------- */
function tileSvg(id) {
  const m = new RegExp('<button class="qa-tile" id="' + id + '"><svg[^>]*>([\\s\\S]*?)</svg>').exec(html);
  return m ? m[1] : null;
}
const addSvg = tileSvg('wAddOpen');
const strSvg = tileSvg('wStrengthenOpen');
const paySvg = tileSvg('wPayOpen');
check('A2 all three quick tiles found', !!(addSvg && strSvg && paySvg));
check('A2 the three tile glyphs are pairwise distinct',
  addSvg !== strSvg && strSvg !== paySvg && addSvg !== paySvg);
check('A2 Biom Pay tile carries the wallet glyph (same vector as the Biom Pay wallet row)',
  !!paySvg && paySvg.indexOf('<rect x="3" y="6" width="18" height="13" rx="2.5"/>') !== -1 &&
  html.indexOf('<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10.5h18"/><circle cx="16.6" cy="15" r="1.1"/>') !== -1);
check('A2 Strengthen tile keeps the palm glyph', !!strSvg && strSvg.indexOf('M7 11.8V6.2') !== -1);
check('A2 Add Money tile keeps the plus-in-circle glyph', !!addSvg && addSvg.indexOf('<circle cx="12" cy="12" r="8.6"/>') !== -1);

console.log(fail === 0 ? 'ALL V112 UNSLOP TESTS PASSED (' + pass + ')' : fail + ' V112 TEST(S) FAILED, ' + pass + ' passed');
process.exit(fail === 0 ? 0 : 1);
