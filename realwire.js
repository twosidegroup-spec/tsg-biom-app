/* =====================================================================
   v122 BRIDGE (realwire.js) — the wiring layer of the preview-as-base
   build. The preview file (index.html) is byte-identical apart from the
   seam that loads this script and the machinery frame; the real BIOM
   app runs UNMODIFIED inside #machineryFrame (machinery.html + app.js +
   biometrics.js, engine SHA 002eb24c…). This bridge drives the
   machinery through its own DOM and mirrors its real state into the
   preview screens. The bridge never invents data: every value it shows
   was read from the machinery's own DOM, the shared IndexedDB records,
   or the community server's own answers.

   FULL COMPLETION ROUND (2026-12-05) — every preview flow wired:
   1 Registration (real scan) -> Done (real Biom ID) -> Home (real
     wallet). [slice 1, 2026-12-04]
   2 Add Money + Biom Pay — the machinery's real scan-authorised flows,
     incl. limits, blocked refusals, v118 held payments. Add Money stays
     the DECLARED demo ledger (the machinery labels its funding source
     itself, incl. "TSG Biom demo funding" when nothing is linked).
   3 Activity — the real ledger (wallet statement + payment records),
     the preview's liquid filters over real kinds, held rows with their
     real release time and a working Cancel (drives the machinery's own
     Activity cancel).
   4 Community — the G10 chat-server contract (signed posts, feed,
     member count, reactions, blocked-palm gate). Support tab stays
     device-local BY DESIGN of the contract (no server thread exists);
     no reply is ever fabricated.
   5 Profile + Settings — real profile data mirrored from the
     machinery's Account render (hand, coverage, linked accounts,
     limits text, loyalty).
   6 Strengthen — the machinery's guided 3-view session (G6) driven
     through the preview's camera screens; coverage mirrored from the
     machinery's own count.
   7 Merchant — role + device merchant profile (the merchant's own
     typed store/bank/MFS details, persisted on-device), the REAL
     terminal (1:1 customer verify, strict money rule, G3 blocked
     verdict verbatim), Balance from the real BIOM-PAY records.
     Withdraw has no machinery flow — the button answers with a plain
     not-available toast, never a pretend success.
   8 Entry — returning-user scan-to-enter (G1) incl. the v114 encoder
     re-scan route (G2) and blocked view-only entry.

   DESIGN-ADDITION ROUND (2026-12-05) — the three surfaces the
   Chairman's design pass added to the preview, wired:
   G13 Settings "Wallet & limits" — the limits row mirrors the
     person's real per-profile limits (tighter wins over the BDT
     20,000 / 50,000 system defaults, as the machinery applies them);
     the Linked wallets sheet drives the machinery's real pay-wallet
     link panel (B.walletSetPayWallet -> DB.put + Sync.noteProfile,
     the emit the v119 link store binds from) from the user's own
     typed number; states mirror the real binding, number masked.
   G5 Safety hand — the Profile card drives the machinery's real
     topup-page Safety-hand enrolment (duressBank, vault-sealed,
     Sync-noted); the card state mirrors the stored record; the
     machinery's same-hand / liveness refusals surface verbatim.
   G7 Recovery — the Profile recovery sheet drives the machinery's
     real cross-device claim start (banks download -> local identify
     -> landed scan record -> server-verified claim); the Done
     screen appears only on the machinery's own recovery Done,
     carrying its line; refusals surface verbatim.
   9 Owner (G9) — no preview surface exists; the owner console stays
     the separate dashboard app. Named limit, RESULTS.md.

   Named bridge decisions (MAP.md): the machinery's optional research-
   consent gate is answered DECLINE (never grants); the enrolment
   Safety-hand offer is SKIPPED at registration (no preview surface —
   G5 blocker); the bridge never invents form data — it copies only
   the user's own typed values between the two UIs.

   v127 (2026-12-05, the Chairman's field verdict on v126: "scanning
   is fake, flashlight not working, camera says not started") —
   STREAM OWNERSHIP INVERTED. The v122–v126 bridge acquired the
   camera in the TOP frame and answered the machinery's getUserMedia
   with clones; the machinery's own camera session therefore never
   truly ran on a real device (its status could sit at "Camera not
   started." while the preview showed the top stream), and the torch
   lived on a track the machinery never owned, so the preview's
   flashlight button was a CSS glow over nothing. From v127 the
   machinery acquires and owns its OWN camera through its own
   unmodified getUserMedia, its own constraint ladder, its own
   Front/Back toggles and its own per-view flash — the old app's
   field-proven path, running as itself inside engine.html. The
   bridge only (a) primes the origin's camera permission on the
   user's real tap when it is not yet granted (acquire + release in
   the top frame, so the machinery's own request then succeeds),
   (b) presents the machinery's own video in the preview frames
   (captureStream of the machinery's video element — the user sees
   exactly what the engine sees; feed live ⟺ machinery video live),
   (c) drives the machinery's real controls on the user's taps —
   including its Front/Back toggles (the flip button) and its flash
   toggles (the flashlight button) — and (d) routes by the
   machinery's REAL device state: a device whose machinery already
   holds a wallet gets the entry flow (with its encoder re-scan
   route), never a registration drive against a wallet-state engine.

   v128 (2026-12-05, the Chairman's live-laptop verdict on v127:
   the encoder re-scan sits at "Step 1 of 3 — Straight" forever) —
   GUIDED-CAPTURE DRIVING. The machinery's top-up surface (encoder
   re-scan, Strengthen) runs a GUIDED three-view choreography: the
   first tap on its capture button only ARMS the current step
   (guidedStart — the button becomes "Capture — <view>"), and each
   step's capture needs its own tap (guidedCaptureStep). The
   v122–v127 bridge clicked the button exactly once, so no capture
   ever ran: the session idled to the bridge timeout with no
   verdict and no scan record. From v128 a guided driver walks the
   machinery through its own steps — arm, then per step wait for
   its Capture control to be enabled and tap it, advance as the
   machinery counts steps, and settle on the machinery's own
   completion or on its own per-step refusal (a refusal IS the
   settlement; it surfaces verbatim, never a timeout). While a
   guided session runs, the preview's status line carries the
   machinery's CURRENT step instruction (guidedStepLabel /
   guidedViewName / guidedInstr), never the frozen explainer text
   the top-up page opened with.
   ===================================================================== */
(function () {
  'use strict';

  /* ---------- preview number formatting, replicated exactly ----------
     (the preview's own fmtPaisa/fmtAmtIntStr algorithms, so values the
     bridge writes are formatted by the design's own rules) */
  function normDigits(s) {
    var d = (s == null ? '' : String(s)).replace(/\D/g, '');
    d = d.replace(/^0+/, '');
    return d === '' ? '0' : d;
  }
  function commaFmt(digits) {
    var d = normDigits(digits);
    return d.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  var COMPACT_SUFFIX = { 6: 'M', 9: 'B', 12: 'T', 15: 'Q', 18: 'Qi', 21: 'Sx', 24: 'Sp', 27: 'Oc', 30: 'No', 33: 'Dc', 36: 'UDc', 39: 'DDc', 42: 'TDc', 45: 'QaDc', 48: 'QiDc', 51: 'SxDc', 54: 'SpDc', 57: 'OcDc', 60: 'NoDc', 63: 'Vg', 66: 'UVg', 69: 'DVg', 72: 'TVg', 75: 'QaVg', 78: 'QiVg', 81: 'SxVg', 84: 'SpVg', 87: 'OcVg', 90: 'NoVg', 93: 'Tg', 96: 'UTg', 99: 'DTg' };
  function compactFromDigits(digits) {
    var d = normDigits(digits);
    if (d.length < 8) return commaFmt(d);
    var exp = Math.floor((d.length - 1) / 3) * 3;
    if (exp < 6) exp = 6;
    var suffix = COMPACT_SUFFIX[exp];
    if (!suffix) suffix = 'e' + exp;
    var intLen = d.length - exp;
    var intPart = d.slice(0, intLen);
    var fracDigit = parseInt(d.charAt(intLen) || '0', 10);
    var roundDigit = parseInt(d.charAt(intLen + 1) || '0', 10);
    if (roundDigit >= 5) fracDigit += 1;
    if (fracDigit >= 10) {
      fracDigit = 0;
      var bumped = (BigInt(intPart) + 1n).toString();
      if (bumped.length > intLen) {
        var newExp = exp + 3;
        var newSuffix = COMPACT_SUFFIX[newExp] || ('e' + newExp);
        return '1.0' + newSuffix;
      }
      intPart = bumped;
    }
    return intPart + '.' + fracDigit + suffix;
  }
  function fmtAmtIntStr(digits) { var d = normDigits(digits); return d.length >= 8 ? compactFromDigits(d) : commaFmt(d); }
  function fmtPaisaVal(paisaIn) {
    var paisa = paisaIn;
    var neg = paisa < 0n; if (neg) paisa = -paisa;
    var intPart = (paisa / 100n).toString();
    var rem = (paisa % 100n).toString().padStart(2, '0');
    var out = intPart.length >= 8 ? compactFromDigits(intPart) : commaFmt(intPart) + '.' + rem;
    return (neg ? '-' : '') + out;
  }
  function escHtml(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function previewMobileValid(value) {
    var v = String(value || '').trim().replace(/[\s()-]/g, '');
    if (v.charAt(0) === '+') v = v.slice(1);
    return /^\d{10,15}$/.test(v);
  }
  function stripTags(html) {
    var d = document.createElement('div');
    d.innerHTML = String(html || '');
    return (d.textContent || '').replace(/\s+/g, ' ').trim();
  }
  function fmtBdtNum(n) { // machinery fmtBDT amounts are whole taka in records
    return fmtAmtIntStr(String(Math.round(Number(n) || 0)));
  }

  /* ---------- machinery access ---------- */
  var frame = document.getElementById('machineryFrame');
  var MW = null, MD = null;
  function mEl(id) { return MD ? MD.getElementById(id) : null; }
  function mClick(id) { var el = mEl(id); if (el) { el.click(); return true; } return false; }
  function mVisible(el) {
    if (!el) return false;
    if (el.classList && el.classList.contains('hidden')) return false;
    return el.offsetParent !== null || el === MD.body;
  }
  function mPageActive(id) {
    var el = mEl(id);
    return !!el && el.classList.contains('active');
  }
  function mGo(page) {
    try { if (MW && MW.TSGApp && MW.TSGApp.go) { MW.TSGApp.go(page); return true; } } catch (e) {}
    return false;
  }
  function mSetVal(id, val) {
    var el = mEl(id);
    if (!el) return false;
    el.value = val;
    try { el.dispatchEvent(new MW.Event('input', { bubbles: true })); } catch (e) {}
    try { el.dispatchEvent(new MW.Event('change', { bubbles: true })); } catch (e) {}
    return true;
  }

  /* ---------- shared IndexedDB (same origin as the machinery) ----------
     Read-only from the bridge: the machinery owns every write. */
  var idbPromise = null;
  function idb() {
    if (idbPromise) return idbPromise;
    idbPromise = new Promise(function (resolve, reject) {
      var req;
      try { req = indexedDB.open('tsg-biom'); } catch (e) { reject(e); return; }
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
    return idbPromise;
  }
  function idbAll(store) {
    return idb().then(function (db) {
      return new Promise(function (resolve) {
        if (!db.objectStoreNames.contains(store)) { resolve([]); return; }
        var out = [];
        var tx = db.transaction(store, 'readonly');
        var os = tx.objectStore(store);
        var cur = os.openCursor();
        cur.onsuccess = function () {
          var c = cur.result;
          if (c) { out.push(c.value); c.continue(); } else resolve(out);
        };
        cur.onerror = function () { resolve(out); };
      });
    }).catch(function () { return []; });
  }
  function people() { return idbAll('people'); }
  /* Synchronous snapshot for click-time decisions — an async IDB read
     must never navigate AFTER the user has already moved on (the
     role-tap race: a late bridgeGoTo(1) once stomped the preview's
     own goTo(2)). Refreshed in the background. */
  var peopleCache = [];
  function refreshPeopleCache() {
    people().then(function (l) { peopleCache = l; }).catch(function () {});
  }
  function myPerson() {
    return people().then(function (list) {
      if (!list.length) return null;
      var id = (lastReal && lastReal.biomId) || '';
      var mine = list.find(function (p) { return p.id === id; });
      return mine || list[0];
    });
  }

  /* ---------- bridge state ---------- */
  var reg = null;        // registration drive state
  var lastReal = null;   // {paisa:BigInt, points:int, biomId} last mirrored wallet state
  var safetyActed = false;
  var scan = null;       // active scan session (see startScanSession)
  var flow = null;       // armed wired flow {kind, retry} — survives a
                         // failed scan session so the preview's own
                         // simulated scan can NEVER become reachable
                         // while a wired flow owns the camera screens

  /* ---------- preview navigation ----------
     The preview's goTo() is closure-private, so the bridge navigates by
     replicating its DOM effects exactly (screens, nav visibility, nav
     active states). A "screen sheriff" observer enforces the
     exactly-one-active-screen invariant afterwards: if the preview's
     own goTo later runs with a stale notion of the current screen and
     leaves two screens active, the sheriff keeps the most recently
     activated one and hides the rest. */
  var TAB_SCREENS = [0, 5, 6, 7];
  var MERCHANT_SCREENS = [15, 16];
  var lastActivated = {}; // screenIdx -> activation stamp (monotonic)
  var stampCounter = 0;
  function stampActivation(idx) { if (idx === idx) lastActivated[idx] = ++stampCounter; }
  function screenEl(idx) { return document.querySelector('[data-screen="' + idx + '"]'); }
  function activeScreenIdx() {
    var el = document.querySelector('.screen[data-screen].active');
    return el ? parseInt(el.getAttribute('data-screen'), 10) : -1;
  }
  function bridgeGoTo(idx) {
    document.querySelectorAll('.screen[data-screen]').forEach(function (s) {
      var n = parseInt(s.getAttribute('data-screen'), 10);
      if (n === idx) { s.classList.remove('hidden'); s.classList.add('active'); }
      else { s.classList.remove('active'); s.classList.add('hidden'); }
    });
    stampActivation(idx);
    var gn = document.getElementById('globalNav');
    if (gn) gn.classList.toggle('nav-hidden', TAB_SCREENS.indexOf(idx) < 0);
    var imn = document.getElementById('imNav');
    if (imn) imn.classList.toggle('nav-hidden', MERCHANT_SCREENS.indexOf(idx) < 0);
    document.querySelectorAll('[data-nav]').forEach(function (n) {
      n.classList.toggle('active', parseInt(n.getAttribute('data-nav'), 10) === idx);
    });
    document.querySelectorAll('[data-imnav]').forEach(function (n) {
      n.classList.toggle('active', parseInt(n.getAttribute('data-imnav'), 10) === idx);
    });
    if (idx === 3) {
      var onBtn = document.querySelector('[data-ccam="on"]');
      var cs = document.getElementById('camScreen');
      if (onBtn && cs && !cs.classList.contains('cam-live')) onBtn.click();
    }
  }
  /* Screen janitor: a RECORD-ONLY observer stamps each screen's
     activation order (mutation records arrive in write order, and
     goTo's last write to the incoming screen is its 'active' add, so
     the visible screen always carries the highest stamp). A slow
     janitor interval — never the observer itself — repairs the one
     genuinely broken state (two screens active at rest, possible
     when the preview's goTo runs with a stale current after a
     bridge navigation): it keeps the highest-stamped screen and
     hides the rest. It cannot misfire on normal navigation because
     at rest there is never more than one active screen. */
  function installSheriff() {
    if (!window.MutationObserver) return;
    // ONLY the app's own screens (numeric data-screen). The showcase's
    // second phone carries .screen elements with NO data-screen: before
    // this scoping, their activations stamped the NaN key (always the
    // newest stamp), so the janitor could hide the user's real screen
    // at rest and keep the showcase phone's camera screen instead.
    var screens = document.querySelectorAll('.screen[data-screen]');
    var obs = new MutationObserver(function (records) {
      records.forEach(function (r) {
        if (r.target.classList && r.target.classList.contains('active')) {
          stampActivation(parseInt(r.target.getAttribute('data-screen'), 10));
        }
      });
    });
    screens.forEach(function (s) { obs.observe(s, { attributes: true, attributeFilter: ['class'] }); });
    setInterval(function () {
      var act = [];
      screens.forEach(function (s) { if (s.classList.contains('active')) act.push(s); });
      if (act.length <= 1) return;
      var keep = act[0], keepT = -1;
      act.forEach(function (s) {
        var n = parseInt(s.getAttribute('data-screen'), 10);
        var t = lastActivated[n] || 0;
        if (t >= keepT) { keepT = t; keep = s; }
      });
      act.forEach(function (s) {
        if (s !== keep) { s.classList.remove('active'); s.classList.add('hidden'); }
      });
    }, 700);
  }

  /* ---------- preview toast (the preview's own #toast element) ---------- */
  var bridgeToastTimer = null;
  function bridgeToast(msg) {
    var toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('show');
    if (bridgeToastTimer) clearTimeout(bridgeToastTimer);
    bridgeToastTimer = setTimeout(function () { toast.classList.remove('show'); }, 2600);
  }

  /* ---------- the REAL feed inside a preview camera frame ----------
     Generalised from the slice-1 fix: while a bridge scan session is
     armed on a preview camera screen (consumer #camScreen or merchant
     #imCamScreen), a <video> the bridge places inside that screen's
     .cam-frame plays the machinery camera's stream (tier 1:
     captureStream() of the machinery video element; tier 2: the same
     MediaStream assigned directly; tier 3: the machinery iframe
     itself, transformed + clip-pathed so its real video element
     exactly covers the frame). Each tier is self-checked for actual
     frame flow and falls through to the next. The palm-guide art is
     visible in every non-live state and hidden the moment real frames
     flow (the Chairman's ball rule, 2026-12-04). */
  function makeFeedHost(screenEl) {
    if (!screenEl) return null;
    var frameEl = screenEl.querySelector('.cam-frame');
    if (!frameEl) return null;
    var v = document.createElement('video');
    v.className = 'v122-feed';
    v.setAttribute('autoplay', '');
    v.setAttribute('playsinline', '');
    v.muted = true;
    frameEl.appendChild(v);
    return {
      screenEl: screenEl, frameEl: frameEl, video: v,
      live: false, mode: null, srcStream: null, attachedEl: null,
      noFramesSince: 0, srcBadSince: 0, tryTier: 0, trySince: 0,
      savedFrameStyle: null, overlayVideoRect: null, srcId: null
    };
  }
  var feedStyleDone = false;
  function installFeedStyle() {
    if (feedStyleDone) return;
    feedStyleDone = true;
    var style = document.createElement('style');
    style.id = 'v122FeedStyle';
    style.textContent =
      '.cam-frame video.v122-feed{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:28px;z-index:2;display:none;background:#0b1a26}' +
      '.real-feed .cam-frame video.v122-feed{display:block}' +
      '.real-feed .cam-frame .palm-guide,.real-overlay .cam-frame .palm-guide{visibility:hidden}';
    document.head.appendChild(style);
  }
  var feedHosts = {};   // 'consumer' | 'merchant' -> host
  var feedTimer = null;
  var feedBinding = null; // {host:'consumer'|'merchant', srcId:'palmVideo'|...}
  function ensureFeedHost(hostName) {
    if (!feedHosts[hostName]) {
      feedHosts[hostName] = makeFeedHost(hostName === 'merchant'
        ? document.getElementById('imCamScreen')
        : document.getElementById('camScreen'));
    }
    return feedHosts[hostName];
  }
  function bindFeed(hostName, srcId) {
    installFeedStyle();
    ensureFeedHost(hostName);
    feedBinding = { host: hostName, srcId: srcId };
    if (!feedTimer) { feedTimer = setInterval(feedTick, 350); feedTick(); }
  }
  function unbindFeed() {
    feedBinding = null;
    Object.keys(feedHosts).forEach(function (k) { if (feedHosts[k]) clearFeedPresentation(feedHosts[k]); });
  }
  function feedTick() {
    if (feedBinding) tickBinding();
    reconcileSteady();
  }
  /* While the real feed is live on a camera screen, the steady line
     must carry the machinery's own words (or a bridge line) — never
     a leftover simulated caption the preview's timers wrote before
     the feed arrived. */
  function reconcileSteady() {
    var ch = feedHosts.consumer;
    if (ch && ch.live) {
      var el = document.getElementById('camSteady');
      if (el) {
        var txt = (el.textContent || '').trim();
        if (txt && SIM_CAPTIONS_CONSUMER.indexOf(txt) !== -1 && txt !== bridgeSteadyText) {
          var mt = '';
          ['palmMsg', 'palmStatus', 'wScanMsg', 'wScanStatus', 'topMsg', 'topStatus'].forEach(function (id) {
            var n = mEl(id);
            if (!mt && n && n.textContent.trim()) mt = n.textContent.trim();
          });
          previewSteady(mt || 'Camera live — hold your palm inside the frame.');
        }
      }
    }
    var mh = feedHosts.merchant;
    if (mh && mh.live) {
      var el2 = document.getElementById('imCamSteady');
      if (el2) {
        var txt2 = (el2.textContent || '').trim();
        if (txt2 && SIM_CAPTIONS_MERCHANT.indexOf(txt2) !== -1) {
          var ts = mEl('termStatus');
          el2.textContent = (ts && ts.textContent.trim()) || 'Camera live — the customer’s palm goes inside the frame.';
        }
      }
    }
  }
  function tickBinding() {
    var host = feedHosts[feedBinding.host];
    if (!host) return;
    if (!host.screenEl.classList.contains('active')) { clearFeedPresentation(host); return; }
    // the preview's own camera switch is Off: respect it, show no feed
    if (!host.screenEl.classList.contains('cam-live')) { clearFeedPresentation(host); return; }
    var pv = mEl(feedBinding.srcId);
    if (!pv) return;
    var src = pv.srcObject;
    var tracksLive = false;
    try { tracksLive = !!src && src.getVideoTracks().some(function (t) { return t.readyState === 'live'; }); } catch (e) {}
    var srcLive = tracksLive && pv.readyState >= 2 && pv.videoWidth > 0;
    if (!srcLive) {
      if (!host.srcBadSince) host.srcBadSince = Date.now();
      if (Date.now() - host.srcBadSince > 2500) {
        host.srcBadSince = 0;
        clearFeedPresentation(host);
      }
      return;
    }
    host.srcBadSince = 0;
    if (host.mode === 'overlay') { positionOverlay(host); host.live = true; return; }
    var v = host.video;
    if (!host.tryTier) {
      host.tryTier = (typeof pv.captureStream === 'function') ? 1 : 2;
      host.trySince = Date.now();
    }
    if (host.tryTier === 1) {
      if (host.attachedEl !== pv) applyFeedTier(host);
      else if (v.srcObject && streamEnded(v.srcObject)) { host.attachedEl = null; applyFeedTier(host); }
    } else if (host.tryTier === 2) {
      if (src && v.srcObject !== src &&
          (!v.srcObject || streamEnded(v.srcObject) || Date.now() - host.trySince > 2000)) {
        applyFeedTier(host);
      }
    }
    if (v.readyState >= 2 && v.videoWidth > 0) {
      if (!host.live && typeof reflectFlashSoon === 'function') reflectFlashSoon(feedBinding.host);
      host.live = true;
      host.noFramesSince = 0;
      host.screenEl.classList.add('real-feed');
      host.screenEl.classList.remove('real-overlay');
    } else {
      if (!host.noFramesSince) host.noFramesSince = Date.now();
      if (Date.now() - host.noFramesSince > 3000 && host.tryTier < 3) {
        host.tryTier++;
        host.trySince = Date.now();
        host.noFramesSince = 0;
        applyFeedTier(host);
      }
    }
  }
  function streamEnded(stream) {
    try {
      var t = stream.getVideoTracks();
      return t.length > 0 && t.every(function (x) { return x.readyState === 'ended'; });
    } catch (e) { return false; }
  }
  function applyFeedTier(host) {
    var pv = mEl(feedBinding ? feedBinding.srcId : '');
    var v = host.video;
    if (!pv || !v) return;
    exitOverlay(host);
    if (host.tryTier === 1) {
      host.mode = 'captureStream';
      host.attachedEl = pv;
      try { v.srcObject = pv.captureStream(); } catch (e) { host.mode = null; host.attachedEl = null; }
    } else if (host.tryTier === 2) {
      host.mode = 'direct';
      host.srcStream = pv.srcObject;
      try { v.srcObject = pv.srcObject; } catch (e) { host.mode = null; }
    } else {
      host.mode = 'overlay';
      enterOverlay(host);
      return;
    }
    if (v.srcObject) { var p = v.play(); if (p && p.catch) p.catch(function () {}); }
  }
  function enterOverlay(host) {
    var pv = mEl(feedBinding ? feedBinding.srcId : '');
    if (!pv || !frame) return;
    if (host.savedFrameStyle === null) host.savedFrameStyle = frame.getAttribute('style') || '';
    var r = pv.getBoundingClientRect();
    host.overlayVideoRect = { left: r.left, top: r.top, width: r.width, height: r.height };
    host.screenEl.classList.add('real-overlay');
    host.screenEl.classList.remove('real-feed');
    positionOverlay(host);
  }
  function positionOverlay(host) {
    if (host.mode !== 'overlay' || !host.overlayVideoRect) return;
    var fr = host.frameEl.getBoundingClientRect();
    var vr = host.overlayVideoRect;
    if (!vr.width || !fr.width) return;
    var s = Math.max(fr.width / vr.width, fr.height / vr.height);
    var tx = (fr.left + fr.width / 2) - s * (vr.left + vr.width / 2);
    var ty = (fr.top + fr.height / 2) - s * (vr.top + vr.height / 2);
    frame.style.opacity = '1';
    frame.style.zIndex = '90';
    frame.style.transformOrigin = '0 0';
    frame.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + s + ')';
    frame.style.clipPath = 'inset(' + fr.top + 'px ' + (window.innerWidth - fr.right) + 'px ' + (window.innerHeight - fr.bottom) + 'px ' + fr.left + 'px)';
  }
  function exitOverlay(host) {
    if (host.savedFrameStyle === null) return;
    frame.setAttribute('style', host.savedFrameStyle);
    host.savedFrameStyle = null;
    host.overlayVideoRect = null;
    if (host.mode === 'overlay') host.mode = null;
  }
  function clearFeedPresentation(host) {
    if (host.screenEl.classList.contains('real-feed')) host.screenEl.classList.remove('real-feed');
    if (host.screenEl.classList.contains('real-overlay')) host.screenEl.classList.remove('real-overlay');
    exitOverlay(host);
    if (host.video && host.video.srcObject) {
      try { host.video.pause(); } catch (e) {}
      host.video.srcObject = null;
    }
    host.live = false;
    host.mode = null;
    host.srcStream = null;
    host.attachedEl = null;
    host.noFramesSince = 0;
    host.srcBadSince = 0;
    host.tryTier = 0;
  }

  /* =====================================================================
     v127 — THE MACHINERY OWNS THE CAMERA
     The machinery (engine.html) acquires its camera through its own
     unmodified getUserMedia: its constraint ladder, capture tuning,
     per-view Front/Back toggles, per-view flash and Cam lifecycle
     run exactly as they do in the standalone old app — because it IS
     the old app, running as itself. The bridge's only camera jobs:
       1. PERMISSION PRIMER — on the user's real tap, when the
          origin's camera permission is not yet granted, the top
          frame acquires and immediately releases the camera once.
          The grant is per-origin, so the machinery's own request
          (fired from synthetic clicks inside the frame, with no
          user activation of its own) then succeeds instead of
          dying NotAllowedError. When the permission is already
          granted the primer never runs — the top frame makes no
          camera call at all.
       2. CONTROLS — the preview's flip and flashlight buttons click
          the machinery's OWN toggles for the active view; the
          preview's camera switch stops the machinery's camera
          through the machinery's own stop for that view.
     The preview's camera surfaces present the machinery's own video
     (the feed hosts above): feed live ⟺ machinery video live, so a
     live picture under a "Camera not started." status is impossible
     by construction.
     ===================================================================== */
  var primerState = 'unknown'; // 'unknown'|'priming'|'granted'|'denied'
  var primerPromise = null;
  function primeCameraPermission() {
    if (primerPromise) return primerPromise;
    if (primerState === 'granted' || primerState === 'denied') return Promise.resolve();
    var begin = function () {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { primerState = 'granted'; return Promise.resolve(); }
      primerState = 'priming';
      return navigator.mediaDevices.getUserMedia({ video: true, audio: false }).then(function (stream) {
        // the grant is the whole job — release the device at once
        // so the machinery's own acquisition is never contended
        stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} });
        primerState = 'granted';
      }, function () { primerState = 'denied'; });
    };
    if (navigator.permissions && navigator.permissions.query) {
      primerPromise = navigator.permissions.query({ name: 'camera' }).then(function (st) {
        if (st && st.state === 'granted') { primerState = 'granted'; return null; }
        if (st && st.state === 'denied') { primerState = 'denied'; return null; }
        return begin();
      }, function () { return begin(); });
    } else {
      primerPromise = begin();
    }
    return primerPromise;
  }
  function primerSettled() {
    if (!primerPromise) return Promise.resolve();
    return primerPromise.then(function () {}, function () {});
  }

  /* ---------- machinery camera state, read from its own DOM ----------
     The machinery's toggle groups (its own per-view Front/Back and
     Flash controls) are keyed by view; each group owns one video
     element. recoverVideo has no group in the machinery — its view
     carries no facing or flash toggles of its own, so bridge
     controls stand down honestly on that surface. */
  var VIDEO_GROUP = { palmVideo: 'enrollPalm', wScanVideo: 'walletAct', topVideo: 'topup', termVideo: 'terminal' };
  var GROUP_VIDEO = { enrollPalm: 'palmVideo', walletAct: 'wScanVideo', topup: 'topVideo', terminal: 'termVideo' };
  function groupForVideo(id) { return VIDEO_GROUP[id] || null; }
  function activeMachGroup(hostName) {
    if (hostName === 'merchant') return 'terminal';
    if (scan && !scan.settled) return groupForVideo(scan.machVideoId);
    if (feedBinding && feedBinding.host === 'consumer') return groupForVideo(feedBinding.srcId);
    return null;
  }
  function mGroupBtn(kind, group, val) {
    if (!MD || !group) return null;
    var sel = kind === 'cam'
      ? '[data-cam-toggle="' + group + '"] button[data-facing="' + val + '"]'
      : '[data-flash-toggle="' + group + '"] button[data-flash="' + val + '"]';
    return MD.querySelector(sel);
  }
  function mGroupOn(group, kind) {
    if (!MD || !group) return null;
    var sel = kind === 'cam'
      ? '[data-cam-toggle="' + group + '"] button.on'
      : '[data-flash-toggle="' + group + '"] button.on';
    var on = MD.querySelector(sel);
    if (!on) return null;
    return kind === 'cam' ? on.getAttribute('data-facing') : on.getAttribute('data-flash');
  }
  function machFacing(group) { return mGroupOn(group, 'cam'); }
  function machFlashPref(group) { var v = mGroupOn(group, 'flash'); return v === null ? null : v === 'on'; }
  function machFlashNote(group) {
    if (!MD || !group) return '';
    var n = MD.querySelector('[data-flash-note="' + group + '"]');
    return n ? (n.textContent || '').trim() : '';
  }
  function machVideoLive(videoId) {
    var v = mEl(videoId);
    if (!v || !v.srcObject) return false;
    try {
      return v.readyState >= 2 && v.videoWidth > 0 &&
        v.srcObject.getVideoTracks().some(function (t) { return t.readyState === 'live'; });
    } catch (e) { return false; }
  }
  function machTrack(videoId) {
    var v = mEl(videoId);
    try { return (v && v.srcObject && v.srcObject.getVideoTracks()[0]) || null; } catch (e) { return null; }
  }
  /* The machinery's own torch rule, read back from its state: the
     torch is lit only when the view's flash preference is On, the
     view's chosen camera is the back one, that camera is live, and
     its track reports a torch. The preview's lit glow is shown only
     when this is true — it is a reflection, never a claim. */
  function machTorchApplied(group) {
    if (!group || machFlashPref(group) !== true) return false;
    if (machFacing(group) !== 'environment') return false;
    var track = machTrack(GROUP_VIDEO[group]);
    if (!track || track.readyState !== 'live') return false;
    try { var caps = track.getCapabilities ? track.getCapabilities() : {}; return !!caps.torch; } catch (e) { return false; }
  }
  function machNote(hostName, text) {
    if (!text) return;
    if (hostName === 'merchant') {
      var st = document.getElementById('imCamSteady');
      if (st) st.textContent = text;
    } else {
      previewSteady(text);
    }
  }

  /* ---------- front / back flip — the machinery's own toggle ----------
     The button clicks the machinery's Front/Back toggle for the
     active view. The machinery records the choice on that view and,
     when its camera is live, restarts it on the new camera through
     Cam.start — its own ladder, its own mirror rule, its own flash
     re-application. The choice is the machinery's, kept per view
     for the session exactly as in the standalone app. */
  var FLIP_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M7.2 8.1a3.4 3.4 0 0 1 5.9-1.6l1 1.2"/>' +
    '<path d="M16.8 15.9a3.4 3.4 0 0 1-5.9 1.6l-1-1.2"/>' +
    '<path d="M14.6 3.9v3.8h-3.8"/>' +
    '<path d="M9.4 20.1v-3.8h3.8"/>' +
    '<circle cx="12" cy="12" r="0.6" fill="currentColor"/>' +
    '</svg>';
  function installFlipButtons() {
    [['camScreen', 'consumer'], ['imCamScreen', 'merchant']].forEach(function (pair) {
      var screen = document.getElementById(pair[0]);
      if (!screen) return;
      var frameEl = screen.querySelector('.cam-frame');
      if (!frameEl || frameEl.querySelector('.v126-flip')) return;
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'v126-flip';
      b.setAttribute('aria-label', 'Switch between the front and back camera');
      b.innerHTML = FLIP_SVG;
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        flipMachineryCamera(pair[1]);
      });
      frameEl.appendChild(b);
    });
  }
  function flipMachineryCamera(hostName) {
    var group = activeMachGroup(hostName);
    if (!group) {
      machNote(hostName, 'This view runs on the camera the scanner chose — it has no front/back switch of its own.');
      return;
    }
    var target = machFacing(group) === 'environment' ? 'user' : 'environment';
    var btn = mGroupBtn('cam', group, target);
    if (!btn) {
      machNote(hostName, 'This view has no front/back switch.');
      return;
    }
    btn.click();
    setTimeout(function () { reflectFlash(hostName, group); }, 900);
  }

  /* ---------- flashlight — the machinery's own flash toggle ----------
     The preview's flash buttons no longer toggle a CSS glow: they
     click the machinery's flash toggle for the active view. The
     machinery applies the torch constraint to its OWN live track
     (B.applyTorchToTrack) under its own rules — alight only on the
     back camera, honestly disabled with a note when the camera has
     no torch — and the bridge mirrors the outcome back: the
     button's pressed state is the machinery's preference, the lit
     glow appears only while the torch is actually applied, and the
     machinery's own note (e.g. why the torch cannot light here) is
     carried onto the preview's status line verbatim. */
  function reflectFlash(hostName, group) {
    if (group === undefined) group = activeMachGroup(hostName);
    var btn = document.getElementById(hostName === 'merchant' ? 'imFlashBtn' : 'flashBtn');
    var screen = document.getElementById(hostName === 'merchant' ? 'imCamScreen' : 'camScreen');
    if (btn) btn.setAttribute('aria-pressed', group && machFlashPref(group) ? 'true' : 'false');
    if (screen) screen.classList.toggle('lit', !!machTorchApplied(group));
  }
  function reflectFlashSoon(hostName) { setTimeout(function () { reflectFlash(hostName); }, 500); }
  function driveFlashToggle(hostName) {
    var group = activeMachGroup(hostName);
    if (!group) {
      machNote(hostName, 'The flashlight belongs to the scanner\u2019s own camera — this view has no flash of its own.');
      reflectFlash(hostName, null);
      return;
    }
    var btn = mGroupBtn('flash', group, machFlashPref(group) ? 'off' : 'on');
    if (!btn) {
      machNote(hostName, 'The flashlight is not available on this view.');
      return;
    }
    btn.click();
    setTimeout(function () {
      reflectFlash(hostName, group);
      var note = machFlashNote(group);
      if (note) machNote(hostName, note);
    }, 500);
  }

  /* ---------- camera switch-off — the machinery's own stop ----------
     Off means the machinery's camera actually stops, through the
     stop the machinery itself uses for that view (each session
     config carries its own stopCamera). The bridge session stands
     down with it; the flow stays armed, so switching back on (or
     tapping Scan) re-arms the real session through flow.retry —
     its open() re-enters the machinery view and startCamera starts
     the machinery's camera again. */
  function stopMachineryCamera() {
    if (scan && !scan.settled) {
      var s = scan;
      if (s.stopCamera) { try { s.stopCamera(); } catch (e) {} }
      endScanSession();
      stopDetectWatch();
      previewScanning(false);
      previewSteady('Camera off — nothing was scanned.');
    }
  }
  function stopMerchantCamera() {
    if (merchScan) settleMerchantScan('Camera off — nothing was scanned.');
    if (mPageActive('page-terminal')) mGo('wallet');
  }
  function honestCamLine() {
    if (scan && !scan.settled) {
      var blocked = false;
      (scan.machStatusIds || []).forEach(function (id) {
        var el = mEl(id);
        if (el && /camera blocked/i.test(el.textContent || '')) blocked = true;
      });
      if (blocked) return 'Camera blocked — allow camera access for this site, then tap Scan again.';
      return 'Starting the real scanner…';
    }
    return 'The camera is not live — nothing was scanned.';
  }

  /* ---------- caption guard ----------
     The preview's simulated camera writes its own captions into the
     steady lines on timers (850 ms after switch-on: "Palm in focus —
     hold steady." and friends, EN + BN). Those claims are only ever
     true of the simulation. Whenever the real feed is NOT live on
     that screen, any sim caption that lands is replaced with the
     honest camera state, so the demo text can never present as a
     real scanning state. Texts the bridge itself set (recorded in
     previewSteady / the merchant writers) and any state while real
     frames flow are left untouched. */
  var SIM_CAPTIONS_CONSUMER = [
    'Palm in focus — hold steady.', 'তালু ফোকাসে এসেছে — স্থির রাখুন।',
    'Focusing on your palm…', 'আপনার তালুতে ফোকাস করা হচ্ছে…',
    'Hold still — reading your palm…', 'স্থির থাকুন — আপনার তালু পড়া হচ্ছে…',
    'Keep it flat and steady.', 'তালুটা সমান ও স্থির রাখুন।'
  ];
  var SIM_CAPTIONS_MERCHANT = [
    'Palm in focus — tap Scan.', 'তালু ফোকাসে এসেছে — স্ক্যানে চাপ দিন।',
    'Focusing on the customer’s palm…', 'Focusing on the customer palm…',
    'গ্রাহকের তালুতে ফোকাস করা হচ্ছে…',
    'Hold still — reading the customer’s palm…', 'Hold still — reading the customer palm…',
    'স্থির থাকুন — গ্রাহকের তালু পড়া হচ্ছে…'
  ];
  var bridgeSteadyText = '';
  function installCaptionGuards() {
    var jobs = [
      { id: 'camSteady', host: 'consumer', caps: SIM_CAPTIONS_CONSUMER, busy: function () { return !!(scan && !scan.settled); }, line: honestCamLine },
      { id: 'imCamSteady', host: 'merchant', caps: SIM_CAPTIONS_MERCHANT, busy: function () { return !!merchScan; }, line: function () {
        var ts = mEl('termStatus');
        if (ts && /camera blocked/i.test(ts.textContent || '')) return 'Camera blocked — allow camera access for this site, then tap Scan again.';
        return 'The camera is not live — nothing was scanned.';
      } }
    ];
    jobs.forEach(function (job) {
      var el = document.getElementById(job.id);
      if (!el || !window.MutationObserver) return;
      var fixing = false;
      var check = function () {
        if (fixing) return;
        var host = feedHosts[job.host];
        if (host && host.live) return;              // real frames flow: captions are the machinery's
        if (job.busy()) return;                      // a real scan is running this surface
        var txt = (el.textContent || '').trim();
        if (!txt || job.caps.indexOf(txt) === -1) return;
        if (job.id === 'camSteady' && txt === bridgeSteadyText) return;
        fixing = true;
        el.textContent = job.line();
        fixing = false;
      };
      new MutationObserver(check).observe(el, { childList: true, characterData: true, subtree: true });
    });
  }

  /* =====================================================================
     v126 — DETECTION TIME
     When a scan completes, the machinery notes a scan record
     carrying its OWN measured durationMs (the sync outbox in the
     shared IndexedDB, meta store key 'syncOutbox'; refused scans
     are recorded too). The bridge watches the outbox for the length
     of each scan session: a record is this session's when its id
     was not in the outbox at session start or its ts falls inside
     the session. On settle (success OR refusal) the newest such
     record's durationMs is rendered as one added line — "Detected
     in X.XX s" — in the Done view and under the mirrored status
     line on the camera screens. The machinery's verdict text is
     never touched. If no record exists for a completion (a
     capture-stage failure the machinery stores nothing for, a
     timeout, a blocked camera), NO line is shown: a duration is
     never invented or estimated.
     v128 hardening: the machinery's Sync flush is immediate
     (scheduleFlush -> flush(), no debounce), so a record's
     residence in the persisted outbox can be shorter than any
     polling cadence — proven in the v128 rig, where one run's
     record rendered (7.14 s) and the next run's record (6,990 ms,
     seen on the wire) was flushed between polls and never
     rendered. The tracker therefore ALSO observes the records on
     the wire: a passthrough fetch hook on the machinery frame
     (same-origin; every request passes through byte-identical,
     only /api/scans POST bodies are read) collects each scan
     record the machinery posts, and the tracker merges both
     sources. Either way the duration comes from the machinery's
     own record — the bridge observes, it never invents.
     ===================================================================== */
  var wireScanRecords = [];
  var wireHookFrame = null;
  function collectWireScans(body) {
    try {
      var data = JSON.parse(body);
      var found = [];
      (function walk(o, depth) {
        if (!o || typeof o !== 'object' || depth > 4) return;
        if (typeof o.durationMs === 'number' && isFinite(o.durationMs) && o.durationMs >= 0 &&
            (typeof o.kind === 'string' || typeof o.id === 'string')) {
          found.push({ id: o.id || null, ts: typeof o.ts === 'number' ? o.ts : null, kind: o.kind || '', durationMs: o.durationMs });
        }
        Object.keys(o).forEach(function (k) { walk(o[k], depth + 1); });
      })(data, 0);
      found.forEach(function (r) { r.seenAt = Date.now(); wireScanRecords.push(r); });
      if (wireScanRecords.length > 40) wireScanRecords.splice(0, wireScanRecords.length - 40);
    } catch (e) {}
  }
  function hookWireScans() {
    /* MW is the machinery frame's window (set at bridge boot).
       The whole hook is defence-wrapped: an observer must never
       throw into the session machinery it observes. (First cut
       called a nonexistent frame() helper and the throw aborted
       scan-session setup — caught by the v128 hardening rig's
       pageerror capture; fixed here.) */
    try {
      var w = MW;
      if (!w || wireHookFrame === w) return;
      wireHookFrame = w;
      if (!w.fetch || w.__v128WireHooked) return;
      var origFetch = w.fetch;
      w.__v128WireHooked = true;
      w.fetch = function (input, init) {
        try {
          var url = typeof input === 'string' ? input : (input && input.url) || '';
          var method = (init && init.method) || (input && input.method) || 'GET';
          if (String(method).toUpperCase() === 'POST' && /\/api\/scans(\?|$)/.test(url)) {
            var body = init && init.body;
            if (typeof body === 'string') collectWireScans(body);
          }
        } catch (e) {}
        return origFetch.apply(this, arguments);
      };
    } catch (e) {}
  }
  function outboxScanRecords() {
    return idbAll('meta').then(function (rows) {
      var items = [];
      rows.forEach(function (r) { if (r && r.key === 'syncOutbox' && Array.isArray(r.value)) items = r.value; });
      var recs = [];
      items.forEach(function (it) {
        if (it && it.type === 'scan' && it.record && typeof it.record.durationMs === 'number' &&
            isFinite(it.record.durationMs) && it.record.durationMs >= 0) recs.push(it.record);
      });
      return recs;
    }).catch(function () { return []; });
  }
  var activeDetect = null;
  function pollDetect(tr) {
    if (tr.stopped) return;
    hookWireScans();
    outboxScanRecords().then(function (recs) {
      if (tr.stopped) return;
      if (!tr.knownIds) {
        tr.knownIds = {};
        recs.forEach(function (r) { if (r && r.id) tr.knownIds[r.id] = 1; });
      }
      recs.forEach(function (r) {
        var isNew = (r.id && !tr.knownIds[r.id]) || (typeof r.ts === 'number' && r.ts >= tr.since);
        if (isNew && (!tr.newest || (r.ts || 0) >= (tr.newest.ts || 0))) tr.newest = r;
      });
      wireScanRecords.forEach(function (r) {
        if (r.seenAt < tr.since) return;
        if (r.id && tr.knownIds && tr.knownIds[r.id] && typeof r.ts === 'number' && r.ts < tr.since) return;
        var key = r.ts || r.seenAt;
        if (!tr.newest || key >= (tr.newest.ts || tr.newest.seenAt || 0)) tr.newest = r;
      });
      if (tr.settled && tr.newest && !tr.rendered) renderDetectFor(tr);
      if (tr.settled && Date.now() > tr.settleDeadline) stopDetectWatch(tr);
    });
  }
  function startDetectWatch(since) {
    stopDetectWatch();
    clearDetectLines();
    hookWireScans();
    var tr = { since: since, knownIds: null, newest: null, settled: false, rendered: false, stopped: false, settleDeadline: 0, timer: null };
    activeDetect = tr;
    tr.timer = setInterval(function () { pollDetect(tr); }, 60);
    pollDetect(tr);
    return tr;
  }
  function stopDetectWatch(tr) {
    var t = tr || activeDetect;
    if (!t) return;
    t.stopped = true;
    if (t.timer) clearInterval(t.timer);
    if (activeDetect === t) activeDetect = null;
  }
  function settleDetectWatch(tr) {
    if (!tr || tr.stopped) return;
    tr.settled = true;
    tr.settleDeadline = Date.now() + 5000;
    if (tr.newest && !tr.rendered) renderDetectFor(tr);
    else pollDetect(tr);
  }
  function renderDetectFor(tr) {
    tr.rendered = true;
    renderDetectLine(tr.newest.durationMs);
    stopDetectWatch(tr);
  }
  function detectLineAfter(anchorId, lineId) {
    var line = document.getElementById(lineId);
    if (line) return line;
    var anchor = document.getElementById(anchorId);
    if (!anchor || !anchor.parentNode) return null;
    line = document.createElement('p');
    line.id = lineId;
    line.className = 'v126-detect';
    line.style.display = 'none';
    anchor.parentNode.insertBefore(line, anchor.nextSibling);
    return line;
  }
  function renderDetectLine(durationMs) {
    var txt = 'Detected in ' + (durationMs / 1000).toFixed(2) + ' s';
    [['camSteady', 'detectLineCam'], ['doneMsg', 'detectLineDone'], ['imCamSteady', 'detectLineMerch']].forEach(function (pair) {
      var line = detectLineAfter(pair[0], pair[1]);
      if (line) { line.textContent = txt; line.style.display = ''; }
    });
  }
  function clearDetectLines() {
    ['detectLineCam', 'detectLineDone', 'detectLineMerch'].forEach(function (id) {
      var line = document.getElementById(id);
      if (line) { line.textContent = ''; line.style.display = 'none'; }
    });
  }

  /* =====================================================================
     v128 — GUIDED-CAPTURE DRIVER (top-up surface: encoder re-scan,
     Strengthen). The machinery's capture button on page-topup is a
     two-stage control in 'angles' mode: tap 1 runs guidedStart
     (arms the current step; the button becomes "Capture — <view>"
     and the guided bar shows the step), and each later tap runs
     guidedCaptureStep (one burst for that view; the machinery's own
     poll then marks the view and advances, or leaves the step
     standing with its refusal in topMsg). The driver performs
     exactly those taps, in that order, waiting each time for the
     machinery's own readiness signal (its Capture control enabled).
     It never fabricates an outcome: completion is the machinery's
     guided reset after its final counted step; a step refusal is
     the machinery's verdict sitting on an unchanged step after its
     own poll has had its beat — and that refusal settles the bridge
     session with the machinery's words.
     hooks: { onComplete(msgText), onRefusal(text) }.
     opts.hold: arm the guided session but do not fire any step
     capture until releaseGuidedDrive() — used when the driver is
     started by a route change (entry's encoder stage) before the
     user's own Scan tap lands.
     ===================================================================== */
  function guidedBarActive() {
    var bar = mEl('guidedBar');
    return !!(bar && !bar.classList.contains('hidden'));
  }
  function guidedStepKey() {
    var l = mEl('guidedStepLabel'), n = mEl('guidedViewName'), c = mEl('topCapture');
    return ((l && l.textContent.trim()) || '') + '|' +
           ((n && n.textContent.trim()) || '') + '|' +
           ((c && c.textContent.trim()) || '');
  }
  /* The status line for a running guided session: the machinery's
     CURRENT step instruction, composed from its own guided bar.
     While a step's capture is streaming, the machinery speaks in
     real time on topStatus — that live guidance wins (return ''
     and let the ordinary mirror carry it). Before the arm and
     after settlement there is no guided line. */
  function guidedLineText() {
    if (!scan || scan.settled || !scan._guided) return '';
    var drv = scan._guided;
    if (drv.state === 'complete' || drv.state === 'refused' || drv.state === 'direct') return '';
    if (!mPageActive('page-topup') || !guidedBarActive()) return '';
    var step = (mEl('guidedStepLabel') || {}).textContent || '';
    var name = (mEl('guidedViewName') || {}).textContent || '';
    var instr = (mEl('guidedInstr') || {}).textContent || '';
    step = step.trim(); name = name.trim(); instr = instr.trim();
    if (!step || !name) return '';
    if (drv.state === 'capturing') {
      var st = mEl('topStatus');
      var stt = st ? st.textContent.trim() : '';
      if (stt && stt !== 'Camera is off.') return '';
    }
    return step + ' — ' + name + (instr ? ' — ' + instr : '');
  }
  function startGuidedDrive(hooks, opts) {
    if (!scan) return null;
    if (scan._guided) {
      scan._guided.hooks = hooks;
      if (opts && opts.hold) scan._guided.hold = true;
      return scan._guided;
    }
    var drv = {
      hooks: hooks, state: 'arming', hold: !!(opts && opts.hold),
      armClicks: 0, captures: 0, stepKey: '', stateAt: Date.now(),
      capStartedAt: 0, verdictHtml: '', verdictAt: 0, stopped: false, timer: null
    };
    scan._guided = drv;
    drv.timer = setInterval(function () { guidedTick(drv); }, 300);
    guidedTick(drv);
    return drv;
  }
  function releaseGuidedDrive() {
    if (scan && scan._guided) scan._guided.hold = false;
  }
  function stopGuidedDrive() {
    if (scan && scan._guided) {
      scan._guided.stopped = true;
      if (scan._guided.timer) clearInterval(scan._guided.timer);
      scan._guided = null;
    }
  }
  function guidedTick(drv) {
    var s = scan;
    if (!s || s.settled || s._guided !== drv || drv.stopped) { clearInterval(drv.timer); return; }
    if (s.mirrorStatus) { try { s.mirrorStatus(); } catch (e) {} }
    if (!mPageActive('page-topup')) return;
    var cap = mEl('topCapture');
    if (!cap) return;
    var capText = (cap.textContent || '').trim();
    var active = guidedBarActive();
    var msg = mEl('topMsg');
    var msgHtml = msg ? msg.innerHTML : '';
    var msgText = msg ? msg.textContent.trim() : '';

    if (drv.state === 'complete' || drv.state === 'refused' || drv.state === 'direct') { clearInterval(drv.timer); return; }

    /* Completion: at least one step capture ran, and the machinery
       has reset its guided session (bar hidden, button restored to
       "Run Guided Capture"). The final verdict sits in topMsg. */
    if (drv.captures > 0 && !active && capText === 'Run Guided Capture') {
      drv.state = 'complete';
      clearInterval(drv.timer);
      if (drv.hooks.onComplete) drv.hooks.onComplete(msgText);
      return;
    }

    if (drv.state === 'arming') {
      if (active) { drv.state = 'armed'; drv.stepKey = guidedStepKey(); return; }
      if (!cap.disabled && capText === 'Run Guided Capture') {
        drv.armClicks++;
        cap.click(); // guidedStart: arms the step, captures nothing
        drv.state = 'armingWait';
        drv.stateAt = Date.now();
      }
      return;
    }
    if (drv.state === 'armingWait') {
      if (active) { drv.state = 'armed'; drv.stepKey = guidedStepKey(); return; }
      /* The arm tap started a capture instead (button disabled by a
         running burst, no guided bar): this surface is in its
         direct single-burst mode (e.g. neural) — the flow's own
         watch owns settlement; the driver stands down. */
      if (cap.disabled) { drv.state = 'direct'; clearInterval(drv.timer); return; }
      if (Date.now() - drv.stateAt > 2500) {
        if (drv.armClicks >= 3) { drv.state = 'direct'; clearInterval(drv.timer); return; }
        drv.state = 'arming';
      }
      return;
    }
    if (drv.state === 'armed') {
      if (!active) { drv.state = 'arming'; return; }
      var key = guidedStepKey();
      if (key) drv.stepKey = key;
      if (!drv.hold && !cap.disabled && /^Capture/.test(capText)) {
        drv.captures++;
        drv.capStartedAt = Date.now();
        drv.verdictHtml = ''; drv.verdictAt = 0;
        cap.click(); // guidedCaptureStep: the machinery runs this step's burst
        drv.state = 'capturing';
      }
      return;
    }
    if (drv.state === 'capturing') {
      /* Step counted and advanced: a new step is armed. */
      if (active && guidedStepKey() !== drv.stepKey && /^Capture/.test(capText)) {
        drv.state = 'armed';
        return;
      }
      if (!active && capText === 'Run Guided Capture') return; // completion lands at the top of the next tick
      var st = mEl('topStatus');
      var stText = st ? st.textContent.trim() : '';
      if (stText === 'Capture stopped.') {
        drv.state = 'refused';
        clearInterval(drv.timer);
        if (drv.hooks.onRefusal) drv.hooks.onRefusal('Capture stopped.');
        return;
      }
      if (msgHtml) {
        if (drv.verdictHtml !== msgHtml) { drv.verdictHtml = msgHtml; drv.verdictAt = Date.now(); }
        else if (Date.now() - drv.verdictAt > 1400 && active && guidedStepKey() === drv.stepKey) {
          /* The machinery's own guided poll marks a counted step
             within ~400 ms of its verdict appearing (success class,
             or the "No new templates were added" notice) and
             advances or resets. A verdict still sitting on the SAME
             step after the grace window was not counted — it is
             this step's refusal, and it settles the session. */
          var counted = msg.querySelector('.success') || msgHtml.indexOf('No new templates were added') !== -1;
          if (!counted) {
            drv.state = 'refused';
            clearInterval(drv.timer);
            if (drv.hooks.onRefusal) drv.hooks.onRefusal(msgText);
            return;
          }
          /* Counted but not yet advanced: the machinery's poll is
             still landing it; the per-step cap below is the backstop. */
        }
      }
      if (Date.now() - drv.capStartedAt > 175000) {
        drv.state = 'refused';
        clearInterval(drv.timer);
        if (drv.hooks.onRefusal) drv.hooks.onRefusal(msgText || stText || 'The scanner took too long — try again.');
      }
      return;
    }
  }

  /* =====================================================================
     SCAN SESSION FRAMEWORK
     One bridge scan session = one real machinery scan surface driven
     through the preview's camera screens. The machinery owns the
     camera, the pipeline and the verdict; the bridge only clicks its
     buttons, mirrors its status text, and reads its outcomes.
     cfg: { kind, machVideoId, machStatusIds:[ids mirrored in order],
            previewStatusId, open(), startCamera(), runScan(),
            watch() -> null | {done:true, ok:true, data} | {done:true, ok:false, text},
            onSuccess(data), onFail(text), timeoutMs }
     ===================================================================== */
  function setDoneReal(title, msgHtml, btnLabel) {
    var t = document.getElementById('doneTitle');
    var m = document.getElementById('doneMsg');
    var b = document.getElementById('doneBtn');
    if (t) t.textContent = title;
    if (m) m.innerHTML = msgHtml;
    if (b) b.textContent = btnLabel;
  }
  function setScanCopy(title, sub, step, instruction) {
    var t = document.getElementById('scanStartTitle');
    var s = document.getElementById('scanStartSub');
    var st = document.getElementById('scanStepLine');
    var ci = document.getElementById('camInstruction');
    if (t) t.textContent = title;
    if (s) s.textContent = sub;
    if (st) st.textContent = step;
    if (ci) ci.textContent = instruction;
  }
  function previewScanning(on) {
    var camScreen = document.getElementById('camScreen');
    var scanBtn = document.getElementById('scanBtn');
    if (camScreen) camScreen.classList.toggle('scanning', !!on);
    if (scanBtn) scanBtn.textContent = on ? 'Scanning' : 'Scan';
  }
  function previewSteady(text) {
    var el = document.getElementById('camSteady');
    if (el && text) { el.textContent = text; bridgeSteadyText = text; }
  }

  function startScanSession(cfg) {
    endScanSession();
    scan = Object.assign({ startedAt: Date.now(), settled: false, timer: null, statusObs: null, opened: false }, cfg);
    scan._detect = startDetectWatch(scan.startedAt);
    bindFeed('consumer', cfg.machVideoId);
    // status mirror: machinery status/msg text -> preview status line.
    // Reads the LIVE session object (scan), never the config it was
    // built from: flows re-point the session mid-flight (the entry
    // flow's encoder stage moves it from the wallet-scan view to the
    // top-up view — different video, different status elements).
    var mirror = function () {
      if (!scan) return;
      // v128: while a guided session is walking, the machinery's
      // current step instruction is the status line — never the
      // frozen explainer text the top-up page opened with
      var gl = guidedLineText();
      if (gl) { previewSteady(gl); return; }
      var txt = '';
      (scan.machStatusIds || []).forEach(function (id) {
        var el = mEl(id);
        if (!txt && el && el.textContent.trim()) txt = el.textContent.trim();
      });
      if (txt) {
        // the machinery's pre-start default is definitionally stale
        // once its own video is live — never mirror it under a feed
        var mv0 = mEl(scan.machVideoId);
        var live0 = false;
        try { live0 = !!mv0 && !!mv0.srcObject && mv0.srcObject.getVideoTracks().some(function (t) { return t.readyState === 'live'; }) && mv0.readyState >= 2; } catch (e) {}
        if (!(live0 && txt === 'Camera not started.')) { previewSteady(txt); return; }
      }
      // every machinery status line is empty. The machinery CLEARS
      // its status text when its camera starts, so empty machinery
      // text + a live machinery video means "camera on, waiting for
      // the scan" — the preview must say so, never sit on the stale
      // "Camera not started." the mirror copied before the start
      // (the exact live-feed-under-a-not-started-line state the
      // Chairman photographed in the field).
      var mv = mEl(scan.machVideoId);
      var live = false;
      try { live = !!mv && !!mv.srcObject && mv.srcObject.getVideoTracks().some(function (t) { return t.readyState === 'live'; }) && mv.readyState >= 2; } catch (e) {}
      if (live) previewSteady('Camera live — hold your palm inside the frame.');
    };
    scan.mirrorStatus = mirror;
    if (window.MutationObserver) {
      scan.statusObs = new MutationObserver(mirror);
      (cfg.machStatusIds || []).forEach(function (id) {
        var el = mEl(id);
        if (el) scan.statusObs.observe(el, { childList: true, characterData: true, subtree: true });
      });
    }
    scan.timer = setInterval(function () {
      if (!scan || scan.settled) return;
      mirror();
      var r = null;
      try { r = scan.watch(); } catch (e) { r = null; }
      if (r && r.done) {
        if (r.ok) settleScanSuccess(r.data);
        else settleScanFail(r.text || 'The scan did not pass.');
        return;
      }
      if (Date.now() - scan.startedAt > (scan.timeoutMs || 300000)) {
        settleScanFail('The scanner took too long — try again.');
      }
    }, 450);
    // open the machinery surface now; the camera starts when the
    // preview's camera screen is (or becomes) active.
    Promise.resolve().then(function () { return scan.open(); }).then(function () {
      scan.opened = true;
      if (activeScreenIdx() === 3) scanCameraArrive();
    }).catch(function () {});
    return scan;
  }
  function scanCameraArrive() {
    if (!scan || scan.settled) return;
    bindFeed('consumer', scan.machVideoId);
    if (scan.startCamera) {
      var s = scan;
      // the machinery starts its OWN camera; if a permission primer
      // is still in flight from the user's tap, let it land first so
      // the machinery's own request is answered by the grant
      primerSettled().then(function () {
        if (scan === s && !s.settled && s.startCamera) s.startCamera();
      });
    }
  }
  function runScanTap() {
    if (!scan || scan.settled) return;
    var cs = document.getElementById('camScreen');
    if (cs && !cs.classList.contains('cam-live')) {
      var onBtn = document.querySelector('[data-ccam="on"]');
      if (onBtn) onBtn.click();
    }
    previewScanning(true);
    previewSteady('Hold still — reading your palm…');
    if (scan.runScan) scan.runScan();
  }
  function settleScanSuccess(data) {
    if (!scan) return;
    var s = scan;
    s.settled = true;
    flow = null;
    endScanSession();
    previewScanning(false);
    settleDetectWatch(s._detect);
    if (s.onSuccess) s.onSuccess(data);
  }
  function settleScanFail(text) {
    if (!scan) return;
    var s = scan;
    s.settled = true;
    endScanSession();
    previewScanning(false);
    previewSteady(text);
    settleDetectWatch(s._detect);
    if (s.onFail) s.onFail(text);
  }
  function endScanSession() {
    if (!scan) return;
    stopGuidedDrive();
    if (scan.timer) clearInterval(scan.timer);
    if (scan.statusObs) { try { scan.statusObs.disconnect(); } catch (e) {} }
    scan = null;
  }

  /* Wait until a machinery element exists + is visible, polling. */
  function mWait(fn, timeoutMs) {
    return new Promise(function (resolve) {
      var t0 = Date.now();
      var iv = setInterval(function () {
        var v = null;
        try { v = fn(); } catch (e) {}
        if (v) { clearInterval(iv); resolve(v); return; }
        if (Date.now() - t0 > (timeoutMs || 30000)) { clearInterval(iv); resolve(null); }
      }, 300);
    });
  }

  /* =====================================================================
     SLICE 1 — REGISTRATION (kept from the slice-1 bridge, hardened:
     navigation via bridgeGoTo, and the machinery session is opened
     from enrol-done so Home shows the real open wallet)
     ===================================================================== */
  /* The machinery's own device state, read synchronously from its
     DOM: the Biom ID of the first wallet card on its Scan to Enter
     picker, or null when this device holds no enterable wallet.
     This — never the preview's own notion — decides whether a
     "registration" intent is really an entry (v127). */
  function machineryWalletCardId() {
    if (!MD) return null;
    var card = MD.querySelector('[data-open-wallet]');
    return card ? card.getAttribute('data-open-wallet') : null;
  }
  function driveMachineryDetails() {
    if (mPageActive('page-role')) mClick('roleCustomer');
    var tries = 0;
    var timer = setInterval(function () {
      tries++;
      if (!reg) { clearInterval(timer); return; }
      var decline = mEl('researchDeclineBtn');
      if (decline && mVisible(decline)) { decline.click(); }
      var palm = mEl('enroll-palm');
      if (palm && mVisible(palm)) {
        clearInterval(timer);
        reg.phase = 'palm';
        armRegistrationScan();
        return;
      }
      if (mPageActive('page-wallet')) {
        // the machinery is sitting on its wallet page (a device
        // state the enrol drive cannot type into): enter enrolment
        // through the machinery's OWN "Register your palm" door —
        // the route it offers when its stored palms cannot be
        // entered (e.g. a previous-format bank)
        var regDoor = MD.querySelector('[data-go="enroll"]');
        if (regDoor) regDoor.click();
      }
      if (mPageActive('page-enroll')) {
        var nameEl = mEl('enName');
        if (nameEl && nameEl.value !== reg.name) {
          nameEl.value = reg.name;
          nameEl.dispatchEvent(new MW.Event('input', { bubbles: true }));
        }
        var phoneEl = mEl('enPhone');
        if (phoneEl && phoneEl.value !== reg.mobile) {
          phoneEl.value = reg.mobile;
          phoneEl.dispatchEvent(new MW.Event('input', { bubbles: true }));
        }
        var mConsent = mEl('enConsent');
        if (mConsent && !mConsent.checked) {
          mConsent.checked = true;
          mConsent.dispatchEvent(new MW.Event('change', { bubbles: true }));
        }
        var details = mEl('enroll-details');
        if (tries >= 2 && details && mVisible(details)) mClick('enrollDetailsNext');
      }
      if (tries > 120) {
        clearInterval(timer);
        var reason = machineryDetailsError();
        var err = document.getElementById('regErr');
        if (err && reason) { err.textContent = reason; err.classList.add('show'); }
        reg = null;
        bridgeGoTo(1);
      }
    }, 250);
  }
  function machineryDetailsError() {
    var host = mEl('enroll-details');
    if (!host) return '';
    var nodes = host.querySelectorAll('[id]');
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (mVisible(n) && /error|msg|hint/i.test(n.id) && n.textContent.trim()) return n.textContent.trim();
    }
    return '';
  }
  function armRegistrationScan() {
    flow = { kind: 'register', retry: function () { armRegistrationScan(); } };
    startScanSession({
      kind: 'register',
      machVideoId: 'palmVideo',
      machStatusIds: ['palmMsg', 'palmStatus'],
      timeoutMs: 600000,
      open: function () {
        // first entry is driven by driveMachineryDetails; a re-entry
        // after the camera was switched off (the machinery was sent
        // back to its wallet page, which stops its camera) navigates
        // the machinery back to its enrol page at its current step
        if (mPageActive('page-enroll')) return Promise.resolve();
        mGo('enroll');
        return mWait(function () { return mPageActive('page-enroll') ? true : null; }, 15000);
      },
      stopCamera: function () { mGo('wallet'); },
      startCamera: function () { mClick('palmStart'); },
      runScan: function () {
        // camera-live in the machinery = its capture button enabled
        var waitTries = 0;
        var waitCam = setInterval(function () {
          waitTries++;
          var cap = mEl('palmCapture');
          var status = mEl('palmStatus');
          if (status && status.textContent.trim() === 'Camera blocked.') {
            clearInterval(waitCam);
            var msg = mEl('palmMsg');
            settleScanFail(msg ? msg.textContent.trim() : 'Camera blocked.');
            return;
          }
          if ((cap && !cap.disabled) || waitTries > 60) {
            clearInterval(waitCam);
            mClick('palmCapture');
          }
        }, 300);
      },
      watch: function () {
        // Safety-hand offer at enrolment: take Skip (named decision —
        // the preview has no Safety-hand surface; G5 blocker)
        var safety = mEl('enroll-safety');
        if (!safetyActed && safety && mVisible(safety)) {
          var btns = safety.querySelectorAll('button');
          for (var i = 0; i < btns.length; i++) {
            if (/skip|not now|later/i.test(btns[i].textContent || '')) {
              btns[i].click();
              safetyActed = true;
              window.__v122.lastSafetyAction = btns[i].textContent.trim();
              break;
            }
          }
        }
        var msg = mEl('palmMsg');
        var msgTxt = msg ? msg.textContent.trim() : '';
        if (msgTxt && /failed|no usable|denied|not completed|too dark|too blurred|no sharp/i.test(msgTxt) && !/enrolled/i.test(msgTxt)) {
          return { done: true, ok: false, text: msgTxt };
        }
        var done = mEl('enroll-done');
        if (done && mVisible(done)) return { done: true, ok: true };
        return null;
      },
      onSuccess: function () { finishRegistration(); },
      onFail: function () { if (reg) reg.phase = 'palm'; }
    });
    if (reg) reg.phase = 'palm';
  }
  function finishRegistration() {
    var biomId = '';
    var doneBody = mEl('enrollDoneBody');
    if (doneBody) {
      var m = /TSGB[0-9]+/.exec(doneBody.textContent || '');
      if (m) biomId = m[0];
    }
    // open the machinery's own session (registration authenticated
    // the palm, so enrol-done's Enter opens the wallet directly)
    if (mEl('enrollDoneWallet')) mClick('enrollDoneWallet');
    var name = reg ? reg.name : '';
    var tries = 0;
    var iv = setInterval(function () {
      tries++;
      syncHome();
      if ((lastReal && lastReal.biomId) || tries > 20) {
        clearInterval(iv);
        if (!biomId && lastReal) biomId = lastReal.biomId;
        if (lastReal && biomId) lastReal.biomId = biomId;
        setDoneReal('Registration done',
          'Welcome, ' + escHtml(name) + '. Your palm is now your wallet key — Biom ID ' + escHtml(biomId) + '.',
          'Enter your dashboard');
        refreshPeopleCache();
        if (reg) reg.phase = 'done';
        bridgeGoTo(4);
        mirrorAll();
      }
    }, 400);
  }

  /* =====================================================================
     SLICE 8 — ENTRY (G1 scan-to-enter, G2 encoder re-scan route,
     blocked view-only entry)
     ===================================================================== */
  function startEntry(personId) {
    flow = { kind: 'entry', retry: function () { startEntry(personId); } };
    setScanCopy('Welcome back', 'Scan your palm to enter your wallet.', 'Palm Scan to Enter', 'Place your palm inside the frame.');
    bridgeGoTo(2);
    var stage = 'scan'; // 'scan' | 'encoder'
    var scanTapped = false; // the user's Scan tap has landed for this session
    /* v128: the encoder stage is a guided capture — the driver
       walks its steps; its completion flags the re-entry below,
       its per-step refusal settles the session with the
       machinery's own words (never the old timeout). */
    var guidedHooks = {
      onComplete: function () { if (scan) scan._encoderDone = true; },
      onRefusal: function (text) { settleScanFail(text); }
    };
    startScanSession({
      kind: 'entry',
      machVideoId: 'wScanVideo',
      machStatusIds: ['wScanMsg', 'wScanStatus'],
      timeoutMs: 300000,
      stopCamera: function () { mClick('wScanCancel'); },
      open: function () {
        mGo('wallet');
        return mWait(function () {
          var btn = MD.querySelector('[data-open-wallet="' + personId + '"]') || MD.querySelector('[data-open-wallet]');
          return btn || null;
        }, 20000).then(function (btn) {
          if (!btn) return;
          var blocked = btn.getAttribute('data-blocked') === '1';
          btn.click();
          if (blocked) {
            // view-only entry: the machinery opens the wallet without
            // a scan; the session watcher settles success from the DOM
            stage = 'viewonly';
          }
        });
      },
      startCamera: function () {
        if (stage === 'encoder') { mClick('topStart'); return; }
        if (mVisible(mEl('walletScanCard'))) mClick('wScanStart');
      },
      runScan: function () {
        scanTapped = true;
        if (stage === 'encoder') { startGuidedDrive(guidedHooks); releaseGuidedDrive(); return; }
        var waitTries = 0;
        var waitCam = setInterval(function () {
          waitTries++;
          var run = mEl('wScanRun');
          if ((run && !run.disabled) || waitTries > 40) {
            clearInterval(waitCam);
            mClick('wScanRun');
          }
        }, 300);
      },
      watch: function () {
        // G2: a legacy bank routes the entry tap to the encoder
        // re-capture (topup page) — follow it, then re-enter.
        if (stage === 'scan' && mPageActive('page-topup')) {
          stage = 'encoder';
          // the machinery's own words for this state (its
          // ENCODER_RESCAN_MSG) become the preview's copy — the
          // user is told this is a re-scan, not a fresh scan
          setScanCopy('Palm re-scan needed', 'Your palm needs one quick re-scan — please scan your palm once to update it.', 'Palm Re-scan', 'Place your palm inside the frame.');
          if (scan) { scan.machVideoId = 'topVideo'; scan.machStatusIds = ['topMsg', 'topStatus']; bindFeed('consumer', 'topVideo'); scan.startCamera(); }
          // v128: arm the guided walk now (held until the user's
          // Scan tap if it has not landed yet) — the machinery's
          // step instruction becomes the preview's status line
          startGuidedDrive(guidedHooks, { hold: !scanTapped });
          return null;
        }
        if (stage === 'encoder') {
          var tm = mEl('topMsg');
          var txt = tm ? tm.textContent.trim() : '';
          var drv = scan ? scan._guided : null;
          var guidedWalking = !!(drv && drv.state !== 'direct');
          var rescanDone = !!(scan && scan._encoderDone) ||
            (!guidedWalking && /re-scan complete|templates replaced|banked|palm updated/i.test(txt) && !/refused|failed/i.test(txt));
          if (rescanDone) {
            stopGuidedDrive();
            // re-enter: the wallet entry scan now runs on the new bank
            stage = 'scan';
            if (scan) { scan.machVideoId = 'wScanVideo'; bindFeed('consumer', 'wScanVideo'); }
            mGo('wallet');
            var btn = MD.querySelector('[data-open-wallet="' + personId + '"]');
            if (btn) btn.click();
            setTimeout(function () { if (scan && !scan.settled) scan.startCamera(); }, 600);
          }
          return null;
        }
        var sessionOpen = MD.body.classList.contains('session-open');
        var idEl = mEl('wHomeId');
        if (sessionOpen && idEl && idEl.textContent.trim()) {
          return { done: true, ok: true, data: { biomId: idEl.textContent.trim(), viewOnly: stage === 'viewonly' } };
        }
        if (stage === 'scan') {
          var msg = mEl('wScanMsg');
          var st = mEl('wScanStatus');
          var txt2 = (msg && msg.textContent.trim()) || (st && st.textContent.trim()) || '';
          var run = mEl('wScanRun');
          if (txt2 && /not verified|denied|did not match|blocked|too dark|too blurred|no usable/i.test(txt2) && run && !run.disabled) {
            return { done: true, ok: false, text: txt2 };
          }
        }
        return null;
      },
      onSuccess: function () {
        syncHome();
        bridgeGoTo(0);
        mirrorAll();
      },
      onFail: function () {}
    });
  }

  /* =====================================================================
     SLICE 2 — WALLET SCAN SESSIONS (Add Money / Biom Pay share the
     machinery's wallet scan card)
     ===================================================================== */
  function walletScanSession(cfg) {
    return startScanSession(Object.assign({
      machVideoId: 'wScanVideo',
      machStatusIds: ['wScanMsg', 'wScanStatus'],
      timeoutMs: 300000,
      stopCamera: function () { mClick('wScanCancel'); },
      startCamera: function () { if (mVisible(mEl('walletScanCard'))) mClick('wScanStart'); },
      runScan: function () {
        var waitTries = 0;
        var waitCam = setInterval(function () {
          waitTries++;
          var run = mEl('wScanRun');
          var status = mEl('wScanStatus');
          if (status && /camera blocked/i.test(status.textContent || '')) {
            clearInterval(waitCam);
            settleScanFail('Camera blocked.');
            return;
          }
          if ((run && !run.disabled) || waitTries > 40) {
            clearInterval(waitCam);
            mClick('wScanRun');
          }
        }, 300);
      }
    }, cfg));
  }

  /* Add Money — the machinery's declared demo ledger. The bridge links
     the user's chosen funding source first when nothing is linked
     (the machinery's own link form; its own copy declares the demo
     link), then reads the ACTUAL source line the machinery settles
     against and reports that. */
  /* A refusal is only settled once its text is STABLE across three
     watch ticks — transient quality lines during a live scan (poor
     light, blur) must not settle a session the machinery would let
     continue or retry. */
  function stableRefusal(txt) {
    if (!scan) return false;
    if (scan._refTxt === txt) { scan._refCount = (scan._refCount || 0) + 1; }
    else { scan._refTxt = txt; scan._refCount = 1; }
    return scan._refCount >= 3;
  }
  function startAddMoney(amountTaka, source) {
    flow = { kind: 'add', retry: function () { startAddMoney(amountTaka, source); } };
    var before = null;
    myPerson().then(function (me) {
      if (!me) { bridgeToast('Register your palm first.'); return; }
      before = Number((me.wallet || {}).balance || 0);
      var linked = ((me.wallet || {}).linkedAccounts || []);
      var linkStep = Promise.resolve();
      if (!linked.length) {
        linkStep = linkFundingAccount(source);
      }
      linkStep.then(function () {
        walletScanSession({
          kind: 'add',
          open: function () {
            if (mVisible(mEl('walletScanCard'))) return Promise.resolve(); // retry on the open card
            mGo('wallet');
            return mWait(function () { return mEl('wAddOpen'); }, 15000).then(function () {
              mClick('wAddOpen');
              return mWait(function () { return mVisible(mEl('walletAdd')) ? mEl('walletAdd') : null; }, 15000);
            }).then(function () {
              mSetVal('wAddAmount', String(amountTaka));
              var fl = mEl('wAddFromLine');
              if (scan) scan.fromLine = fl ? fl.textContent.trim() : '';
              mClick('wAddScan');
              return mWait(function () { return mVisible(mEl('walletScanCard')) ? mEl('walletScanCard') : null; }, 15000);
            });
          },
          watch: function () {
            var msg = mEl('wAddMsg');
            var scanMsg = mEl('wScanMsg');
            var txt = (scanMsg && scanMsg.textContent.trim()) || (msg && msg.textContent.trim()) || '';
            if (txt && /blocked|refused|limit|not verified|denied|too dark|too blurred/i.test(txt)) {
              if (stableRefusal(txt)) {
                return { done: true, ok: false, text: txt };
              }
            }
            return null; // success is proven from the IDB balance in the poll below
          },
          onSuccess: function (data) {
            setDoneReal('Money added',
              '<span class="amt-in">+ BDT ' + fmtBdtNum(amountTaka) + '</span> added from ' + escHtml(data.fromLine || 'your linked account') + '.<br />Wallet: BDT ' + fmtBdtNum(data.newBalance) + '.',
              'Back to Home');
            bridgeGoTo(4);
            syncHome();
            mirrorAll();
          },
          onFail: function () {}
        });
        // success watcher: the real wallet balance in IDB
        var iv = setInterval(function () {
          if (!scan || scan.settled || scan.kind !== 'add') { clearInterval(iv); return; }
          myPerson().then(function (p) {
            if (!p || !scan || scan.settled) return;
            var now = Number((p.wallet || {}).balance || 0);
            if (now >= before + amountTaka - 0.001) {
              clearInterval(iv);
              settleScanSuccess({ newBalance: now, fromLine: scan.fromLine || '' });
            }
          });
        }, 900);
      });
    });
  }
  function linkFundingAccount(source) {
    var type = source === 'mfs' ? 'bKash' : 'Bank';
    var label = source === 'mfs' ? 'MFS — bKash (demo link)' : 'Bank (demo link)';
    mGo('account');
    return mWait(function () { return mEl('pfLinkBtn'); }, 20000).then(function () {
      mSetVal('pfType', type);
      mSetVal('pfLabel', label);
      mClick('pfLinkBtn');
      return mWait(function () {
        var m = mEl('pfLinkMsg');
        return (m && /linked/i.test(m.textContent || '')) ? m : null;
      }, 15000).then(function () { mGo('wallet'); });
    });
  }

  /* Biom Pay — the real scan-authorised payment. The merchant name is
     the user's own typed text, carried into the machinery's store
     select as an option so the payment record names it. Limits and
     blocked states are the machinery's own verdicts. A held payment
     (v118) is reported as held with its real release time. */
  function startPay(amountTaka, merchant) {
    flow = { kind: 'pay', retry: function () { startPay(amountTaka, merchant); } };
    var beforeCount = 0;
    idbAll('transactions').then(function (txs) { beforeCount = txs.length; });
    myPerson().then(function (me) {
      if (!me) { bridgeToast('Register your palm first.'); return; }
      walletScanSession({
        kind: 'pay',
        open: function () {
          if (mVisible(mEl('walletScanCard'))) return Promise.resolve(); // retry on the open card
          mGo('wallet');
          return mWait(function () { return mEl('wPayOpen'); }, 15000).then(function () {
            mClick('wPayOpen');
            return mWait(function () { return mVisible(mEl('walletPay')) ? mEl('walletPay') : null; }, 15000);
          }).then(function () {
            var sel = mEl('wPayStore');
            if (sel) {
              var found = false;
              for (var i = 0; i < sel.options.length; i++) if (sel.options[i].value === merchant || sel.options[i].textContent === merchant) { found = true; sel.selectedIndex = i; break; }
              if (!found) {
                var opt = MD.createElement('option');
                opt.textContent = merchant;
                opt.value = merchant;
                sel.appendChild(opt);
                sel.selectedIndex = sel.options.length - 1;
              }
              try { sel.dispatchEvent(new MW.Event('change', { bubbles: true })); } catch (e) {}
            }
            mSetVal('wPayAmount', String(amountTaka));
            mClick('wPayScan');
            return mWait(function () { return mVisible(mEl('walletScanCard')) ? mEl('walletScanCard') : null; }, 15000);
          });
        },
        watch: function () {
          // bKash sandbox rail: the machinery's own confirm step
          var conf = mEl('wPayConfirm');
          if (conf && mVisible(conf) && scan && !scan.confirmClicked) {
            scan.confirmClicked = true;
            mClick('wPayConfirmBtn');
          }
          var msg = mEl('wPayMsg');
          var txt = msg ? msg.textContent.trim() : '';
          var scanMsg = mEl('wScanMsg');
          var stxt = scanMsg ? scanMsg.textContent.trim() : '';
          var refusal = /limit|blocked|refused|not enough|insufficient|too dark|too blurred/i.test(txt) ? txt : (/not verified|denied/i.test(stxt) ? stxt : '');
          if (refusal && stableRefusal(refusal)) {
            return { done: true, ok: false, text: refusal };
          }
          return null; // success proven from the IDB transaction below
        },
        onSuccess: function (data) {
          var tx = data.tx;
          var held = tx && tx.payState === 'held';
          var msgHtml = '<span class="amt-out">− BDT ' + fmtBdtNum(amountTaka) + '</span> paid to ' + escHtml(merchant) + ' with your palm.' +
            (held ? '<br />This payment is held' + (tx.releaseAt ? ' — it settles at ' + escHtml(new Date(tx.releaseAt).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit' })) + '.' : '.') : '') +
            '<br />New balance: BDT ' + fmtBdtNum(data.newBalance) + '.';
          setDoneReal('Payment done', msgHtml, 'Back to Home');
          bridgeGoTo(4);
          syncHome();
          mirrorAll();
        },
        onFail: function () {}
      });
      var iv = setInterval(function () {
        if (!scan || scan.settled || scan.kind !== 'pay') { clearInterval(iv); return; }
        idbAll('transactions').then(function (txs) {
          if (!scan || scan.settled) return;
          var mine = txs.filter(function (t) { return t.personId === me.id && Number(t.amount) === amountTaka; });
          var fresh = txs.length > beforeCount ? mine[mine.length - 1] : null;
          if (fresh) {
            clearInterval(iv);
            myPerson().then(function (p) {
              settleScanSuccess({ tx: fresh, newBalance: p ? Number((p.wallet || {}).balance || 0) : 0 });
            });
          }
        });
      }, 900);
    });
  }

  /* =====================================================================
     SLICE 6 — STRENGTHEN (G6 guided session; real template writes)
     Each preview Scan tap walks the machinery's WHOLE guided
     session (v128 driver: arm + one capture per step); the session
     completes when the machinery's guided walk completes with its
     coverage count at 3 of 3.
     ===================================================================== */
  function startStrengthen() {
    flow = { kind: 'strengthen', retry: function () { startStrengthen(); } };
    startScanSession({
      kind: 'strengthen',
      machVideoId: 'topVideo',
      machStatusIds: ['topMsg', 'topStatus'],
      timeoutMs: 600000,
      stopCamera: function () { mGo('wallet'); },
      open: function () {
        if (mPageActive('page-topup')) return Promise.resolve(); // retry on the open surface
        mGo('wallet');
        return mWait(function () { return mEl('wStrengthenOpen'); }, 15000).then(function () {
          mClick('wStrengthenOpen');
          return mWait(function () { return mPageActive('page-topup') ? mEl('page-topup') : null; }, 15000);
        }).then(function () {
          var tm = mEl('topMsg');
          if (tm && /blocked/i.test(tm.textContent || '')) {
            settleScanFail(tm.textContent.trim());
          }
        });
      },
      startCamera: function () { mClick('topStart'); },
      runScan: function () {
        // v128: the guided driver walks the machinery's steps —
        // the old single click only armed step 1 (guidedStart) and
        // no capture ever ran, so the session idled to timeout
        startGuidedDrive({
          onComplete: function () {
            var cov = mEl('covCount');
            settleScanSuccess({ coverage: cov ? cov.textContent.trim() : '' });
          },
          onRefusal: function (text) { settleScanFail(text); }
        });
      },
      watch: function () {
        var cov = mEl('covCount');
        if (cov && /3 of 3/.test(cov.textContent || '') && scan && scan._guided && scan._guided.state === 'complete') {
          return { done: true, ok: true, data: { coverage: cov.textContent.trim() } };
        }
        var tm = mEl('topMsg');
        var txt = tm ? tm.textContent.trim() : '';
        if (txt && /different palm|refused|too dark|too blurred/i.test(txt)) {
          return { done: true, ok: false, text: txt };
        }
        return null;
      },
      onSuccess: function () {
        setDoneReal('Palm strengthened', 'Your palm now has all 3 views saved. Future scans will be faster and surer.', 'Back to Home');
        bridgeGoTo(4);
        mirrorAll();
      },
      onFail: function () {}
    });
  }

  /* =====================================================================
     G5 — SAFETY HAND (design-addition round, 2026-12-05)
     The preview's Profile card (#safetyHandCard) is now wired to the
     machinery's REAL Safety-hand enrolment: the Strengthen (topup)
     page's own safety section (renderSafetySection /
     runSafetyTopupCapture). The capture runs on the topup camera
     through the preview's camera screens, banks into the person's
     duressBank, seals with the vault and re-emits via
     Sync.noteProfile — exactly the machinery's own path. The
     machinery's refusals (same hand as the main palm, liveness,
     quality, spoof) surface verbatim in the preview. The card's
     enrolled state mirrors the REAL stored record (a duressBank
     holding template strings), never the preview's old sim flag.
     ===================================================================== */
  function mirrorSafetyCard() {
    var card = document.getElementById('safetyHandCard');
    if (!card) return;
    myPerson().then(function (me) {
      var enrolled = !!(me && me.duressBank && Array.isArray(me.duressBank.edccCodes) &&
        me.duressBank.edccCodes.some(function (s) { return typeof s === 'string' && !!s; }));
      card.setAttribute('data-enrolled', enrolled ? 'true' : 'false');
      var st = document.getElementById('safetyHandState');
      if (st) st.textContent = enrolled ? 'Enrolled' : 'Not enrolled';
      var btn = document.getElementById('safetyEnrolBtn');
      if (btn) btn.textContent = enrolled ? 'Replace safety hand' : 'Enrol safety hand';
    });
  }
  function startSafety() {
    flow = { kind: 'safety', retry: function () { startSafety(); } };
    var msgAtArm = null;
    startScanSession({
      kind: 'safety',
      machVideoId: 'topVideo',
      machStatusIds: ['safetyTopMsg', 'topStatus'],
      timeoutMs: 600000,
      stopCamera: function () { mGo('wallet'); },
      open: function () {
        return myPerson().then(function (me) {
          if (!me) {
            settleScanFail('Register your palm first — the safety hand is added from your own account.');
            return null;
          }
          if (mPageActive('page-topup')) return null; // retry on the open surface
          mGo('wallet');
          return mWait(function () { return mEl('wStrengthenOpen'); }, 15000).then(function () {
            mClick('wStrengthenOpen');
            return mWait(function () { return mPageActive('page-topup') ? mEl('page-topup') : null; }, 15000);
          }).then(function () {
            var tm = mEl('topMsg');
            if (tm && /blocked/i.test(tm.textContent || '')) {
              settleScanFail(tm.textContent.trim());
            }
          });
        });
      },
      startCamera: function () { mClick('topStart'); },
      runScan: function () {
        var waitTries = 0;
        var waitCam = setInterval(function () {
          waitTries++;
          var cap = mEl('topCapture');
          if ((cap && !cap.disabled) || waitTries > 40) {
            clearInterval(waitCam);
            var sm = mEl('safetyTopMsg');
            msgAtArm = sm ? sm.innerHTML : '';
            if (scan) scan._safetyArmed = true;
            mClick('safetyEnrolBtn'); // the machinery's own safety capture
          }
        }, 300);
      },
      watch: function () {
        if (!scan || !scan._safetyArmed) return null;
        var sm = mEl('safetyTopMsg');
        if (!sm) return null;
        if (sm.innerHTML === msgAtArm) return null;
        if (sm.querySelector('.success')) return { done: true, ok: true };
        if (sm.querySelector('.error')) return { done: true, ok: false, text: stripTags(sm.innerHTML) };
        return null;
      },
      onSuccess: function () {
        mirrorSafetyCard();
        setDoneReal('Safety hand saved', 'Your other hand is now your safety backup.', 'Back to Home');
        bridgeGoTo(4);
        mirrorAll();
      },
      onFail: function () { mirrorSafetyCard(); }
    });
  }

  /* =====================================================================
     G7 — CROSS-DEVICE RECOVERY (design-addition round, 2026-12-05)
     The preview's Profile recovery sheet (#recoverySheet) is wired to
     the machinery's REAL cross-device claim start: the wallet
     recovery surface (#wRecoverOpen -> #walletRecover), its camera
     (#recoverVideo) and its identify scan (#recoverScanBtn ->
     runRecoveryIdentify: banks download, local identification at the
     frozen bars, a landed identify scan record, then the server-
     verified Sync.claimProfile). The preview's Done screen appears
     ONLY when the machinery's own #recoverDone appears, carrying the
     machinery's own done line; every refusal (no matching account,
     blocked account, claim not accepted, list unfetchable) surfaces
     verbatim — never a fake "Recovery requested".
     Note, plainly: the machinery's sheet-import step exists to carry
     the vault key onto a NEW device. The bridge drives the claim
     start itself; the cryptographic gate is unchanged — a device
     whose vault cannot open the account's bank gets the machinery's
     own no-match refusal, mirrored as-is.
     ===================================================================== */
  function startRecovery() {
    flow = { kind: 'recovery', retry: function () { startRecovery(); } };
    startScanSession({
      kind: 'recovery',
      machVideoId: 'recoverVideo',
      machStatusIds: ['recoverMsg', 'recoverStatus'],
      timeoutMs: 600000,
      stopCamera: function () { mClick('recoverBack2Btn'); },
      open: function () {
        mGo('wallet');
        return mWait(function () { return mEl('wRecoverOpen'); }, 15000).then(function (btn) {
          if (!btn) { settleScanFail('The recovery surface is not available right now.'); return null; }
          btn.click();
          return mWait(function () {
            var w = mEl('walletRecover');
            return (w && !w.classList.contains('hidden')) ? w : null;
          }, 15000);
        });
      },
      startCamera: function () { mClick('recoverCamStart'); },
      runScan: function () {
        var waitTries = 0;
        var waitCam = setInterval(function () {
          waitTries++;
          var b = mEl('recoverScanBtn');
          if ((b && !b.disabled) || waitTries > 40) {
            clearInterval(waitCam);
            mClick('recoverScanBtn'); // runRecoveryIdentify — the real claim start
          }
        }, 300);
      },
      watch: function () {
        var done = mEl('recoverDone');
        if (done && !done.classList.contains('hidden')) {
          var line = mEl('recoverDoneLine');
          return { done: true, ok: true, data: { line: line ? line.textContent.trim() : '' } };
        }
        var msg = mEl('recoverMsg');
        if (msg && msg.querySelector('.error')) {
          return { done: true, ok: false, text: stripTags(msg.innerHTML) };
        }
        return null;
      },
      onSuccess: function (data) {
        setDoneReal('Recovery requested',
          escHtml((data && data.line) || 'Your palm was scanned. Once the owner approves it, your wallet returns with the same Biom ID.'),
          'Back to Home');
        bridgeGoTo(4);
        refreshPeopleCache();
        mirrorAll();
      },
      onFail: function () {}
    });
  }

  /* =====================================================================
     G13 — SETTINGS: WALLET & LIMITS (design-addition round, 2026-12-05)
     Limits: the preview row's defaults ARE the v118 system defaults
     (BDT 20,000 per payment / BDT 50,000 per day, server-enforced).
     The mirror shows the person's REAL per-profile limits whenever
     they are tighter — tighter wins, exactly as the machinery and
     the server apply them; a looser or absent profile limit leaves
     the system default standing. Values are read from the person's
     own record; nothing is invented.
     Linked wallets: the sheet's Link buttons no longer toast. The
     bridge takes the user's OWN typed number in an inline form in
     the sheet row, then drives the machinery's REAL pay-wallet link
     path — its Settings panel (#setPayWalletRow -> #payWalletPanel
     -> B.walletSetPayWallet -> DB.put + Sync.noteProfile, the emit
     the v119 server link store binds from). The machinery's own
     verdict (success or its verbatim refusal) is what the sheet
     shows; the linked state mirrors the real binding with the
     number MASKED (the machinery's own mask shape), never in full.
     One pay wallet at a time — that is the machinery's real model:
     linking the other provider replaces the current link.
     ===================================================================== */
  var LIMIT_DEFAULT_PER_TX = 20000;
  var LIMIT_DEFAULT_PER_DAY = 50000;
  function maskWalletNum(num) {
    // B.maskWalletNumber + normaliseWalletNumber, replicated exactly
    var digits = String(num == null ? '' : num).replace(/[^\d]/g, '');
    if (digits.indexOf('880') === 0) digits = '0' + digits.slice(3);
    else if (digits.indexOf('88') === 0 && digits.length === 13) digits = '0' + digits.slice(2);
    if (!/^01\d{9}$/.test(digits)) return '';
    return digits.slice(0, 5) + '-***' + digits.slice(8);
  }
  function providerKeyOf(p) {
    var s = String(p || '').toLowerCase();
    return s === 'bkash' ? 'bkash' : (s === 'nagad' ? 'nagad' : '');
  }
  function providerNameOf(key) { return key === 'nagad' ? 'Nagad' : 'bKash'; }
  function mirrorLimits() {
    var row = document.getElementById('paymentLimitsRow');
    if (!row) return;
    myPerson().then(function (me) {
      var perTx = LIMIT_DEFAULT_PER_TX;
      var perDay = LIMIT_DEFAULT_PER_DAY;
      if (me && me.limits) {
        if (typeof me.limits.perTx === 'number' && me.limits.perTx > 0 && me.limits.perTx < perTx) perTx = me.limits.perTx;
        if (typeof me.limits.daily === 'number' && me.limits.daily > 0 && me.limits.daily < perDay) perDay = me.limits.daily;
      }
      row.setAttribute('data-limit-per-payment', String(perTx));
      row.setAttribute('data-limit-per-day', String(perDay));
      var a = row.querySelector('.g13-limit-per-payment');
      var b = row.querySelector('.g13-limit-per-day');
      if (a) a.textContent = 'Per payment BDT ' + commaFmt(String(perTx));
      if (b) b.textContent = 'Per day BDT ' + commaFmt(String(perDay));
    });
  }
  function mirrorLinkedWallets() {
    return myPerson().then(function (me) {
      var key = me ? providerKeyOf(me.walletProvider) : '';
      var masked = me ? maskWalletNum(me.walletNumber) : '';
      ['bkash', 'nagad'].forEach(function (k) {
        var st = document.getElementById(k === 'bkash' ? 'bkashLinkState' : 'nagadLinkState');
        var btn = document.querySelector('[data-link-wallet="' + k + '"]');
        var linked = !!me && key === k && !!masked;
        if (st) {
          st.setAttribute('data-linked', linked ? 'true' : 'false');
          st.textContent = linked ? masked : 'Not linked';
        }
        if (btn && !(linkForm && linkForm.key === k)) btn.textContent = linked ? 'Change' : 'Link';
      });
      var head = document.getElementById('linkedWalletsState');
      if (head) head.textContent = (me && key && masked) ? (providerNameOf(key) + ' ' + masked) : 'Not linked';
      return me;
    });
  }
  function mirrorSettings() {
    mirrorLimits();
    mirrorLinkedWallets();
  }
  /* ----- the inline number form (bridge-built, in the sheet row) -- */
  var linkForm = null; // {key, wrap, input, msgEl}
  function closeLinkForm() {
    if (!linkForm) return;
    var key = linkForm.key;
    if (linkForm.wrap && linkForm.wrap.parentElement) linkForm.wrap.parentElement.removeChild(linkForm.wrap);
    var btn = document.querySelector('[data-link-wallet="' + key + '"]');
    if (btn) btn.style.display = '';
    linkForm = null;
  }
  function linkFormMsg(text, isErr) {
    if (!linkForm) return;
    linkForm.msgEl.textContent = text || '';
    linkForm.msgEl.classList.toggle('err', !!isErr);
  }
  function openLinkForm(key) {
    closeLinkForm();
    var rowEl = document.querySelector('.g13-wallet-row[data-wallet="' + key + '"]');
    var btn = document.querySelector('[data-link-wallet="' + key + '"]');
    if (!rowEl || !btn) return;
    myPerson().then(function (me) {
      if (!me) {
        bridgeToast('Register your palm first — linking needs your account on this device.');
        return;
      }
      if (linkForm) closeLinkForm();
      var wrap = document.createElement('div');
      wrap.className = 'v122-link-form';
      wrap.innerHTML =
        '<input type="tel" inputmode="numeric" autocomplete="off" placeholder="Wallet number — 01XXXXXXXXX">' +
        '<div class="v122-link-actions">' +
        '<button type="button" class="btn-primary v122-link-go">Link ' + providerNameOf(key) + '</button>' +
        '<button type="button" class="btn-ghost v122-link-cancel">Cancel</button>' +
        '</div>' +
        '<div class="v122-link-msg" role="status"></div>';
      rowEl.appendChild(wrap);
      btn.style.display = 'none';
      linkForm = { key: key, wrap: wrap, input: wrap.querySelector('input'), msgEl: wrap.querySelector('.v122-link-msg') };
      wrap.querySelector('.v122-link-cancel').addEventListener('click', function () {
        closeLinkForm();
        mirrorLinkedWallets();
      });
      wrap.querySelector('.v122-link-go').addEventListener('click', function () { runWalletLink(key); });
      try { linkForm.input.focus(); } catch (e) {}
    });
  }
  function runWalletLink(key) {
    if (!linkForm || linkForm.key !== key) return;
    var number = (linkForm.input.value || '').trim();
    if (!number) { linkFormMsg('Enter your wallet number to link.', true); return; }
    linkFormMsg('Linking through your account…', false);
    mGo('settings');
    mWait(function () { return mEl('setPayWalletRow'); }, 15000).then(function (rowBtn) {
      if (!rowBtn) { linkFormMsg('The wallet link surface is not available right now.', true); return null; }
      rowBtn.click();
      return mWait(function () {
        var p = mEl('payWalletPanel');
        return (p && !p.classList.contains('hidden')) ? p : null;
      }, 15000);
    }).then(function (panel) {
      if (!panel) {
        var m0 = mEl('payWalletMsg');
        var t0 = m0 ? stripTags(m0.innerHTML) : '';
        linkFormMsg(t0 || 'The link panel did not open.', true);
        return;
      }
      mSetVal('payWalletProvider', providerNameOf(key));
      mSetVal('payWalletNumber', number);
      mClick('payWalletSaveBtn');
      var started = Date.now();
      var iv = setInterval(function () {
        var msg = mEl('payWalletMsg');
        var ok = msg && msg.querySelector('.success');
        var bad = msg && msg.querySelector('.error');
        if (ok || bad) {
          clearInterval(iv);
          var txt = stripTags(msg.innerHTML);
          if (ok) {
            closeLinkForm();
            mirrorLinkedWallets();
            bridgeToast(txt);
          } else {
            linkFormMsg(txt, true);
          }
          return;
        }
        if (Date.now() - started > 20000) {
          clearInterval(iv);
          linkFormMsg('The link did not finish — check the number and try again.', true);
        }
      }, 400);
    });
  }

  /* =====================================================================
     MIRRORS — machinery state into preview screens
     ===================================================================== */
  function parseBdtToPaisa(text) {
    if (!text) return null;
    var clean = String(text).replace(/,/g, '');
    var m = /([0-9]+)(?:\.([0-9]{1,2}))?/.exec(clean);
    if (!m) return null;
    var taka = BigInt(m[1]);
    var cents = m[2] ? BigInt((m[2] + '0').slice(0, 2)) : 0n;
    return taka * 100n + cents;
  }
  function syncHome() {
    if (!MW) return;
    var balEl = mEl('wHomeBalance');
    var ptsEl = mEl('wHomePoints');
    var idEl = mEl('wHomeId');
    if (!balEl) return;
    var paisa = parseBdtToPaisa(balEl.textContent);
    if (paisa === null) return;
    var points = ptsEl ? parseInt(normDigits(ptsEl.textContent), 10) : 0;
    lastReal = { paisa: paisa, points: points, biomId: idEl ? idEl.textContent.trim() : (lastReal ? lastReal.biomId : '') };
    var fmt = fmtPaisaVal(paisa);
    var bv = document.getElementById('balValue');
    if (bv && bv.textContent !== '••••••') bv.textContent = fmt;
    document.querySelectorAll('.js-bal-inline').forEach(function (el) { el.textContent = fmt; });
    document.querySelectorAll('.js-bal-done').forEach(function (el) { el.textContent = fmt; });
    document.querySelectorAll('[data-total-money]').forEach(function (el) { el.textContent = fmt; });
    var pts = fmtAmtIntStr(String(points));
    var pv = document.getElementById('ptsVal');
    if (pv) pv.textContent = pts;
    document.querySelectorAll('.js-pts-inline').forEach(function (el) { el.textContent = pts; });
    var idVal = document.querySelector('[data-screen="0"] .id-val');
    if (idVal && lastReal.biomId) idVal.textContent = lastReal.biomId;
    var note = document.getElementById('balNote');
    var blocked = mEl('wHomeBlocked');
    if (note) {
      if (blocked && mVisible(blocked) && blocked.textContent.trim()) {
        note.textContent = stripTags(blocked.innerHTML);
      } else if (bv && bv.textContent !== '••••••') {
        note.textContent = 'Live balance — Add Money and Biom Pay update it instantly.';
      }
    }
    mirrorActivity();
  }

  /* ---------- Activity: the real ledger ----------
     Same merge the machinery's Activity performs: wallet statement
     rows + Biom Pay transaction records, newest first. Held payments
     carry their state in the sub-line with the real release time and
     a working Cancel (the machinery's own Activity cancel, driven
     through its DOM). */
  var bridgeActivityFilter = 'all';
  var TX_ICON_IN = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
  var TX_ICON_OUT = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="6.5" cy="12" r="1.3" fill="currentColor" stroke="none"/><path d="M10.3 8.9a4.8 4.8 0 0 1 0 6.2"/><path d="M13.5 6.2a9.2 9.2 0 0 1 0 11.6"/></svg>';
  function realEntries() {
    return myPerson().then(function (me) {
      if (!me) return [];
      var w = me.wallet || {};
      var entries = (w.statement || []).map(function (e) {
        var title = e.kind === 'add' ? 'Money added' : e.kind === 'send' ? 'Sent' : 'Received';
        var detail = e.kind === 'add'
          ? ('From ' + (e.accountType || '') + ' — ' + (e.accountLabel || ''))
          : ('With ' + (e.counterpartyName || '') + ' (' + (e.counterpartyId || '') + ')');
        return { type: (e.kind === 'add' || e.kind === 'receive') ? 'in' : 'out', title: title, sub: detail + ' · Ref ' + (e.ref || ''), amount: e.amount, ts: e.ts, held: false };
      });
      return idbAll('transactions').then(function (txs) {
        txs.filter(function (t) { return t.personId === me.id; }).forEach(function (t) {
          var sub = String(t.status || '') + ' · Ref ' + t.id;
          var held = t.payState === 'held';
          if (held) sub += ' · Held' + (t.releaseAt ? ' — settles ' + new Date(t.releaseAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');
          if (t.payState === 'cancelled') sub += ' · Cancelled';
          if (t.payState === 'refused') sub += ' · Refused';
          entries.push({ type: 'out', title: 'Biom Pay — ' + t.store, sub: sub, amount: t.amount, ts: t.ts, held: held, payId: t.id });
        });
        entries.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
        return entries;
      });
    });
  }
  function txRowHtml(e) {
    var icon = e.type === 'in' ? TX_ICON_IN : TX_ICON_OUT;
    var cancel = e.held && e.payId ? '<button type="button" class="v122-cancel-pay" data-pay-id="' + escHtml(e.payId) + '">Cancel payment</button>' : '';
    return '<div class="tx-row glass"><div class="tx-ico ' + e.type + '">' + icon + '</div><div class="tx-main"><strong>' + escHtml(e.title) + '</strong><small>' + escHtml(e.sub) + '</small>' + cancel + '</div><span class="tx-amt ' + e.type + '">' + (e.type === 'in' ? '+' : '−') + ' ৳' + fmtBdtNum(e.amount) + '</span></div>';
  }
  function mirrorActivity() {
    var recent = document.getElementById('recentList');
    var list = document.getElementById('activityList');
    if (!recent && !list) return;
    realEntries().then(function (entries) {
      if (recent) {
        recent.innerHTML = entries.length
          ? entries.slice(0, 5).map(txRowHtml).join('')
          : '<div class="empty-card glass"><div class="e-orb"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12h-4l-2.6 6.5L9.8 5.5 7.4 12H3"/></svg></div><p>No transactions yet.</p><small>Your palm payments will appear here.</small></div>';
      }
      if (list) {
        var filtered = entries.filter(function (e) { return bridgeActivityFilter === 'all' || e.type === bridgeActivityFilter; });
        list.innerHTML = filtered.map(txRowHtml).join('');
        var empty = document.getElementById('activityEmpty');
        if (empty) empty.style.display = filtered.length === 0 ? 'block' : 'none';
      }
    });
  }
  function cancelHeldPayment(payId) {
    mGo('activity');
    mWait(function () { return mEl('histSearch'); }, 15000).then(function () {
      mSetVal('histSearch', payId);
      return mWait(function () {
        var rows = MD.querySelectorAll('#histList .actrow');
        return rows.length ? rows[0] : null;
      }, 15000);
    }).then(function (row) {
      if (!row) { bridgeToast('That payment could not be found in Activity.'); return; }
      row.click();
      return mWait(function () { return mEl('histCancelPay'); }, 15000);
    }).then(function (btn) {
      if (!btn) { bridgeToast('That payment cannot be cancelled.'); return; }
      btn.click();
      var iv = setInterval(function () {
        idbAll('transactions').then(function (txs) {
          var t = txs.find(function (x) { return x.id === payId; });
          if (t && t.payState === 'cancelled') {
            clearInterval(iv);
            bridgeToast('Payment cancelled.');
            syncHome();
            mirrorAll();
          }
        });
      }, 800);
      setTimeout(function () { clearInterval(iv); }, 30000);
    });
  }

  /* ---------- Profile mirror (machinery Account render -> preview) ---------- */
  function rowValueByLabel(root, label) {
    if (!root) return null;
    var leaves = root.querySelectorAll('span, small, div, p');
    for (var i = 0; i < leaves.length; i++) {
      var el = leaves[i];
      if (el.children.length === 0 && el.textContent.trim() === label) {
        var row = el.parentElement;
        if (!row) return null;
        var strongs = row.querySelectorAll('strong, b, .val');
        for (var j = 0; j < strongs.length; j++) {
          if (strongs[j] !== el && strongs[j].textContent.trim()) return strongs[j];
        }
        return null;
      }
    }
    return null;
  }
  function mirrorProfile() {
    mGo('account');
    mWait(function () {
      var n = mEl('acName');
      return (n && n.textContent.trim()) ? n : null;
    }, 20000).then(function () {
      var name = (mEl('acName') || {}).textContent || '';
      var biomId = (mEl('acBiomId') || {}).textContent || '';
      var hand = (mEl('acPalmHand') || {}).textContent || '';
      var covTxt = (mEl('acCoverage') || {}).textContent || '';
      var covM = /(\d+)\s*of\s*3/.exec(covTxt);
      var covN = covM ? parseInt(covM[1], 10) : 0;
      if (name) {
        document.querySelectorAll('.js-name').forEach(function (el) { el.textContent = name.toUpperCase(); });
        document.querySelectorAll('.js-name-title').forEach(function (el) { el.textContent = name; });
        var initial = name.trim().charAt(0).toUpperCase();
        var ai = document.getElementById('avatarInitial'); if (ai) ai.textContent = initial;
        var hi = document.getElementById('homeAvatarInitial'); if (hi) hi.textContent = initial;
      }
      var s7 = screenEl(7);
      var pid = s7 ? s7.querySelector('.pid') : null;
      if (pid && biomId) pid.textContent = biomId;
      var idRow = rowValueByLabel(s7, 'Biom ID');
      if (idRow && biomId) idRow.textContent = biomId;
      var pd = document.getElementById('palmDetail');
      if (pd) pd.textContent = 'Enrolled hand · ' + covN + ' angle' + (covN === 1 ? '' : 's') + ' saved';
      var pst = document.getElementById('palmStrengthText');
      if (pst) pst.textContent = covN >= 3 ? 'Full strength' : 'Standard';
      var psb = document.getElementById('palmStrengthBar');
      if (psb) psb.style.transform = 'scaleX(' + (covN / 3) + ')';
      var sh = document.getElementById('strengthenHint');
      if (sh) sh.textContent = covN >= 3 ? 'Strengthened — scans are at full strength.' : 'Add another angle for faster, surer scans.';
      // linked accounts + wallet + loyalty from the real record
      myPerson().then(function (me) {
        if (!me || !s7) return;
        var w = me.wallet || {};
        var linked = w.linkedAccounts || [];
        var bankRow = rowValueByLabel(s7, 'Bank');
        if (bankRow) bankRow.textContent = linked.some(function (a) { return a.type === 'Bank'; }) ? 'Linked' : 'Not linked';
        var mfsRow = rowValueByLabel(s7, 'MFS');
        var mfsLinked = linked.some(function (a) { return a.type === 'bKash' || a.type === 'Nagad'; }) || !!me.walletProvider;
        if (mfsRow) mfsRow.textContent = mfsLinked ? ((me.walletProvider || 'MFS') + ' linked') : 'Not linked';
        var walRow = rowValueByLabel(s7, 'BIOM Wallet');
        if (walRow) walRow.textContent = 'BDT ' + fmtPaisaVal(BigInt(Math.round(Number(w.balance || 0) * 100)));
        var loyRow = rowValueByLabel(s7, 'Loyalty');
        var pts = lastReal ? lastReal.points : Number(me.loyaltyPoints || 0);
        if (loyRow) loyRow.textContent = fmtAmtIntStr(String(pts)) + ' pts · Palm Loyalty';
        var sinceRow = rowValueByLabel(s7, 'Member since');
        var ts = me.createdAt || me.enrolledAt || me.ts || null;
        if (sinceRow && ts) {
          sinceRow.textContent = 'Joined ' + new Date(ts).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
        }
      });
    });
  }

  function mirrorAll() {
    syncHome();
    if (activeScreenIdx() === 7) { mirrorProfile(); mirrorSafetyCard(); }
    if (activeScreenIdx() === 10) mirrorSettings();
    if (activeScreenIdx() === 16) mirrorMerchantBalance();
  }

  /* =====================================================================
     SLICE 7 — MERCHANT
     The merchant identity is the merchant's OWN typed details,
     persisted on this device (the machinery has no merchant-person
     record separate from a palm enrolment, and the merchant's own
     palm is never scanned in this product). The scanner and balance
     are the machinery's real terminal + BIOM-PAY records.
     ===================================================================== */
  var MERCH_KEY = 'v122MerchantV1';
  function merchantProfile() {
    try { return JSON.parse(localStorage.getItem(MERCH_KEY) || 'null') || {}; } catch (e) { return {}; }
  }
  function saveMerchantProfile(patch) {
    var p = Object.assign(merchantProfile(), patch);
    try { localStorage.setItem(MERCH_KEY, JSON.stringify(p)); } catch (e) {}
    return p;
  }
  var merchScan = null; // {amount, customerId, startedAt, timer, settled, beforeHtml}
  function merchantCustomer() {
    return people().then(function (list) {
      var withPalm = list.filter(function (p) { return p && p.id; });
      withPalm.sort(function (a, b) { return (b.ts || b.createdAt || 0) - (a.ts || a.createdAt || 0); });
      return withPalm[0] || null;
    });
  }
  function armTerminal() {
    var prof = merchantProfile();
    if (!prof.ready) return;
    if (!mPageActive('page-terminal')) {
      // enter merchant role in the machinery through its own door
      // (Settings -> Merchant row sets the role + opens the terminal;
      // in the plain customer role the terminal page is detached)
      if (mPageActive('page-role')) mClick('roleMerchant');
      else {
        mGo('settings');
        mWait(function () { return mEl('setMerchantRow'); }, 15000).then(function () { mClick('setMerchantRow'); });
      }
    }
    mWait(function () { return mEl('termPerson'); }, 20000).then(function () {
      // the terminal's store select carries the merchant's own store name
      var sel = mEl('termStore');
      if (sel && prof.storeName) {
        var found = false;
        for (var i = 0; i < sel.options.length; i++) if (sel.options[i].value === prof.storeName || sel.options[i].textContent === prof.storeName) { found = true; sel.selectedIndex = i; break; }
        if (!found) {
          var opt = MD.createElement('option');
          opt.textContent = prof.storeName;
          opt.value = prof.storeName;
          sel.appendChild(opt);
          sel.selectedIndex = sel.options.length - 1;
        }
      }
      return merchantCustomer();
    }).then(function (cust) {
      if (!cust) {
        // No registered customer on this device: the preview's own
        // scanner copy would claim a palm is in focus. Replace it
        // with the honest state and hold it while this screen is up
        // (the preview rewrites the line on camera state changes).
        var holdSteady = function () {
          var st = document.getElementById('imCamSteady');
          if (st) st.textContent = 'No registered customer on this device yet.';
        };
        holdSteady();
        var holdN = 0;
        var holdIv = setInterval(function () {
          holdN++;
          if (activeScreenIdx() !== 15 || holdN > 10 || scanCustomerId()) { clearInterval(holdIv); return; }
          holdSteady();
        }, 800);
        return;
      }
      var steady = document.getElementById('imCamSteady');
      if (steady && !merchScan) steady.textContent = cust.name + ' · ' + cust.id + ' — place your palm inside the frame.';
      var tp = mEl('termPerson');
      if (tp && tp.value !== cust.id) {
        tp.value = cust.id;
        try { tp.dispatchEvent(new MW.Event('change', { bubbles: true })); } catch (e) {}
      }
      if (scanCustomerId() !== cust.id) saveMerchantProfile({ customerId: cust.id });
      bindFeed('merchant', 'termVideo');
    });
  }
  function scanCustomerId() { return merchantProfile().customerId || ''; }
  function runMerchantScan() {
    var prof = merchantProfile();
    var amtTxt = normDigits((document.getElementById('imAmountInput') || {}).value || '');
    var amount = parseInt(amtTxt, 10) || 0;
    var err = document.getElementById('imScanErr');
    if (amount < 10) { if (err) err.classList.add('show'); return; }
    if (err) err.classList.remove('show');
    if (!prof.ready) { bridgeToast('Finish merchant setup first.'); return; }
    var custId = scanCustomerId();
    if (!custId) { bridgeToast('No customer palm is registered on this device yet.'); return; }
    var screen = document.getElementById('imCamScreen');
    var btn = document.getElementById('imScanBtn');
    var steady = document.getElementById('imCamSteady');
    screen.classList.add('scanning');
    if (btn) btn.textContent = 'Scanning';
    if (steady) steady.textContent = 'Hold still — reading the customer’s palm…';
    // make sure the machinery terminal is armed for THIS customer + amount
    var tp = mEl('termPerson');
    if (tp && tp.value !== custId) {
      tp.value = custId;
      try { tp.dispatchEvent(new MW.Event('change', { bubbles: true })); } catch (e) {}
    }
    mSetVal('termAmount', String(amount));
    var resultEl = mEl('termResult');
    var beforeHtml = resultEl ? resultEl.innerHTML : '';
    merchScan = { amount: amount, settled: false, _detect: startDetectWatch(Date.now()) };
    var tries = 0;
    var armIv = setInterval(function () {
      tries++;
      var scanBtnM = mEl('termScan');
      if (scanBtnM && !scanBtnM.disabled) {
        clearInterval(armIv);
        scanBtnM.click();
        watchMerchantResult(beforeHtml);
      } else if (tries > 60) {
        clearInterval(armIv);
        settleMerchantScan('The scanner is not ready — check the customer and try again.');
      }
    }, 300);
  }
  function watchMerchantResult(beforeHtml) {
    var t0 = Date.now();
    var iv = setInterval(function () {
      if (!merchScan || merchScan.settled) { clearInterval(iv); return; }
      var resultEl = mEl('termResult');
      var html = resultEl ? resultEl.innerHTML : '';
      var status = mEl('termStatus');
      var stxt = status ? status.textContent.trim() : '';
      if (stxt) {
        var steady0 = document.getElementById('imCamSteady');
        if (steady0 && /ready|getting/i.test(stxt) === false) steady0.textContent = stxt;
      }
      if (html && html !== beforeHtml) {
        var text = stripTags(html);
        if (/PALM SCANNING BLOCKED/.test(text)) {
          clearInterval(iv);
          settleMerchantScan('Palm scanning failed — your palm scanning is blocked.');
          return;
        }
        if (/Payment Authorized/.test(text)) {
          clearInterval(iv);
          settleMerchantSuccess();
          return;
        }
        if (/NOT VERIFIED/.test(text)) {
          clearInterval(iv);
          settleMerchantScan('Not verified — the palm did not match.');
          return;
        }
        if (/Biom Pay not created/.test(text)) {
          clearInterval(iv);
          var m = /Biom Pay not created:[^<]*/.exec(text);
          settleMerchantScan(m ? m[0] : 'Biom Pay not created.');
          return;
        }
        if (/no usable palm|Select an enrolled person/.test(text)) {
          clearInterval(iv);
          settleMerchantScan(text.slice(0, 160));
          return;
        }
        if (/too dark to judge|too blurred to judge/i.test(text)) {
          clearInterval(iv);
          settleMerchantScan(text.slice(0, 160));
          return;
        }
      }
      if (Date.now() - t0 > 300000) {
        clearInterval(iv);
        settleMerchantScan('The scanner took too long — try again.');
      }
    }, 400);
  }
  function settleMerchantScan(text) {
    var screen = document.getElementById('imCamScreen');
    var btn = document.getElementById('imScanBtn');
    var steady = document.getElementById('imCamSteady');
    if (screen) screen.classList.remove('scanning');
    if (btn) btn.textContent = 'Scan';
    if (steady && text) steady.textContent = text;
    var tr = merchScan ? merchScan._detect : null;
    if (merchScan) merchScan.settled = true;
    merchScan = null;
    settleDetectWatch(tr);
  }
  function settleMerchantSuccess() {
    var amt = merchScan ? merchScan.amount : 0;
    settleMerchantScan('');
    var amtEl = document.getElementById('imSuccessAmt');
    if (amtEl) amtEl.textContent = fmtAmtIntStr(String(amt));
    var area = document.getElementById('imScanArea');
    var bar = document.getElementById('imActionBar');
    var succ = document.getElementById('imSuccess');
    if (area) area.classList.add('m-scan-hidden');
    if (bar) bar.classList.add('m-scan-hidden');
    if (succ) succ.classList.add('show');
    mirrorMerchantBalance();
    syncHome();
  }
  function mirrorMerchantBalance() {
    var prof = merchantProfile();
    idbAll('transactions').then(function (txs) {
      var dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
      var mine = txs.filter(function (t) {
        return t.ts >= dayStart.getTime() && (!prof.storeName || t.store === prof.storeName);
      }).sort(function (a, b) { return b.ts - a.ts; });
      var total = mine.reduce(function (s, t) { return s + Number(t.amount || 0); }, 0);
      var tv = document.getElementById('imTotalVal');
      if (tv) tv.textContent = fmtPaisaVal(BigInt(Math.round(total * 100)));
      var cv = document.getElementById('imCountVal');
      if (cv) cv.textContent = String(mine.length);
      var list = document.getElementById('imTxList');
      if (list) {
        list.innerHTML = mine.length ? mine.map(function (t) {
          var time = new Date(t.ts).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit' });
          return '<div class="tx-row glass"><div class="tx-ico in">' + TX_ICON_IN + '</div><div class="tx-main"><strong>' + escHtml(t.personName || 'Customer') + '</strong><small>Today · ' + escHtml(time) + ' · Palm payment</small></div><span class="tx-amt in">+ ৳' + fmtBdtNum(t.amount) + '</span></div>';
        }).join('') : '<div class="empty-card glass"><div class="e-orb"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12h-4l-2.6 6.5L9.8 5.5 7.4 12H3"/></svg></div><p>No payments yet today.</p><small>Completed palm payments will appear here.</small></div>';
      }
      // the static sim "Merchant ID TSGM1" becomes the merchant's own mobile
      var s16 = screenEl(16);
      if (s16 && prof.mobile) {
        var all = s16.querySelectorAll('span, strong, div');
        for (var i = 0; i < all.length; i++) {
          if (all[i].children.length === 0 && all[i].textContent.trim() === 'TSGM1') { all[i].textContent = prof.mobile; break; }
        }
      }
      var sd = document.getElementById('imSettleDest');
      if (sd && prof.mfsProvider) sd.textContent = prof.mfsProvider + ' ••••' + (prof.mfsLast3 || '');
    });
  }

  /* =====================================================================
     SLICE 4 — COMMUNITY (G10 chat-server contract)
     Signed posts + credential reads against the SAME sync endpoint
     and device credential the machinery syncs with; the sequence
     discipline is the machinery's own (read the shared counter at
     send time, commit only the sequence the server consumed, adopt
     on SEQ_DESYNC). The server derives authorship from the
     credential — the bridge never names the author.
     ===================================================================== */
  var comm = {
    tab: 'community', msgs: [], reactions: {}, memberCount: null,
    lastSeen: 0, blocked: false, blockedLine: '', reachable: null, busy: false
  };
  try {
    var commSaved = JSON.parse(localStorage.getItem('v122CommSrv') || 'null');
    if (commSaved && typeof commSaved.lastSeen === 'number') comm.lastSeen = commSaved.lastSeen;
  } catch (e) {}
  function commSaveSrv() {
    try { localStorage.setItem('v122CommSrv', JSON.stringify({ lastSeen: comm.lastSeen })); } catch (e) {}
  }
  function commCreds() {
    var deviceId = '', secret = '', endpoint = '';
    try {
      deviceId = localStorage.getItem('biomSyncDeviceId') || '';
      secret = localStorage.getItem('biomSyncDeviceSecret') || '';
      endpoint = (localStorage.getItem('biomSyncEndpoint') || 'https://tsg-biom-api.vercel.app').replace(/\/+$/, '');
    } catch (e) {}
    if (!deviceId || !secret) return null;
    return { deviceId: deviceId, secret: secret, endpoint: endpoint };
  }
  function commCanonicalJson(v) {
    if (v === null || v === undefined) return 'null';
    if (typeof v === 'number' || typeof v === 'boolean') return JSON.stringify(v);
    if (typeof v === 'string') return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map(commCanonicalJson).join(',') + ']';
    if (typeof v === 'object') {
      return '{' + Object.keys(v).sort().map(function (k) {
        return JSON.stringify(k) + ':' + commCanonicalJson(v[k]);
      }).join(',') + '}';
    }
    return 'null';
  }
  function commHex(buf) {
    return Array.prototype.map.call(new Uint8Array(buf), function (b) {
      return ('0' + b.toString(16)).slice(-2);
    }).join('');
  }
  function commSign(secret, deviceId, seq, method, path, body) {
    if (!window.crypto || !crypto.subtle || !window.TextEncoder) return Promise.resolve(null);
    var enc = new TextEncoder();
    return crypto.subtle.digest('SHA-256', enc.encode(String(secret))).then(function (keyBytes) {
      return crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    }).then(function (key) {
      return crypto.subtle.digest('SHA-256', enc.encode(body === null || body === undefined ? '' : commCanonicalJson(body))).then(function (bodyHash) {
        var msg = String(deviceId) + '\n' + String(seq) + '\n' + String(method) + '\n' + String(path) + '\n' + commHex(bodyHash);
        return crypto.subtle.sign('HMAC', key, enc.encode(msg)).then(function (sig) { return commHex(sig); });
      });
    }).catch(function () { return null; });
  }
  function commSignedPost(path, bodyObj) {
    var c = commCreds();
    if (!c) return Promise.resolve({ status: 0, body: null });
    function attempt() {
      var seq = (parseInt(localStorage.getItem('biomSyncSeq') || '0', 10) || 0) + 1;
      return commSign(c.secret, c.deviceId, seq, 'POST', path, bodyObj).then(function (sig) {
        var headers = { 'Content-Type': 'application/json', 'x-device-id': c.deviceId, 'x-device-key': c.secret, 'x-app-version': 'v122' };
        if (sig) { headers['x-device-seq'] = String(seq); headers['x-device-sig'] = sig; }
        return fetch(c.endpoint + path, { method: 'POST', headers: headers, body: JSON.stringify(bodyObj) }).then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (j) {
            var consumed = null;
            try { consumed = res.headers.get('x-biom-seq-consumed'); } catch (e) {}
            if ((consumed !== null && Number(consumed) === seq) || (res.status >= 200 && res.status < 300 && sig)) {
              try { localStorage.setItem('biomSyncSeq', String(seq)); } catch (e) {}
            }
            return { status: res.status, body: j };
          });
        });
      });
    }
    return attempt().then(function (r) {
      if (r.status === 409 && r.body && r.body.error === 'SEQ_DESYNC') {
        var exp = (typeof r.body.seqRequired === 'number') ? r.body.seqRequired
          : (typeof r.body.lastSeq === 'number' ? r.body.lastSeq + 1 : null);
        if (exp !== null) {
          try { localStorage.setItem('biomSyncSeq', String(exp - 1)); } catch (e) {}
          return attempt();
        }
      }
      return r;
    }).catch(function () { return { status: 0, body: null }; });
  }
  function commFetchFeed() {
    var c = commCreds();
    if (!c) { comm.reachable = false; return Promise.resolve(false); }
    var url = c.endpoint + '/api/community/messages?limit=100' + (comm.lastSeen ? '&since=' + comm.lastSeen : '');
    return fetch(url, { method: 'GET', headers: { 'x-device-id': c.deviceId, 'x-device-key': c.secret, 'x-app-version': 'v122' } }).then(function (res) {
      if (!res || res.status !== 200) { comm.reachable = false; return false; }
      return res.json();
    }).then(function (j) {
      if (!j || !j.ok || !Array.isArray(j.messages)) { comm.reachable = false; return false; }
      comm.reachable = true;
      var byId = {};
      comm.msgs.forEach(function (m) { byId[m.id] = m; });
      j.messages.forEach(function (sm) {
        if (byId[sm.id]) Object.assign(byId[sm.id], sm);
        else { comm.msgs.push(sm); byId[sm.id] = sm; }
        if (j.reactions && j.reactions[sm.id]) comm.reactions[sm.id] = j.reactions[sm.id];
      });
      comm.msgs.sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); });
      if (typeof j.memberCount === 'number') {
        comm.memberCount = j.memberCount;
        var el = document.getElementById('commMembers');
        if (el) el.textContent = j.memberCount + ' ' + (j.memberCount === 1 ? 'member' : 'members');
      }
      if (typeof j.serverTs === 'number' && j.serverTs > comm.lastSeen) { comm.lastSeen = j.serverTs; commSaveSrv(); }
      return true;
    }).catch(function () { comm.reachable = false; return false; });
  }
  function commSyncNow() {
    if (comm.busy) return;
    comm.busy = true;
    commFetchFeed().then(function () {
      comm.busy = false;
      if (comm.tab === 'community') commRender();
    }, function () { comm.busy = false; });
  }
  var commVoiceData = {}; // messageId -> data URL (session playback)
  var REACTION_ICONS_B = {
    love: '<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>',
    like: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 11v9H4.5A1.5 1.5 0 0 1 3 18.5v-6A1.5 1.5 0 0 1 4.5 11H7Zm0 0 4.2-7.6c1.6 0 2.6 1.2 2.4 2.8L13 10h6.2a2 2 0 0 1 2 2.4l-1 5.4a2 2 0 0 1-2 1.6H7"/></svg>',
    happy: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M8.5 14.2c.9 1.2 2.1 1.8 3.5 1.8s2.6-.6 3.5-1.8"/><circle cx="9" cy="9.8" r=".6" fill="currentColor"/><circle cx="15" cy="9.8" r=".6" fill="currentColor"/></svg>'
  };
  var REACTION_LABELS_B = { love: 'Love', like: 'Like', happy: 'Happy' };
  function commReactionRow(m) {
    var st = comm.reactions[m.id] || { counts: { love: 0, like: 0, happy: 0 }, mine: [] };
    var counts = st.counts || {};
    var mine = Array.isArray(st.mine) ? st.mine : [];
    var chips = ['love', 'like', 'happy'].map(function (k) {
      var n = counts[k] || 0;
      if (!n) return '';
      var active = mine.indexOf(k) !== -1;
      return '<button type="button" class="reaction-btn' + (active ? ' active' : '') + '" data-v122-react="' + k + '" data-cmsg="' + escHtml(m.id) + '" aria-pressed="' + active + '" aria-label="' + REACTION_LABELS_B[k] + ', ' + n + '"><span class="reaction-icon" aria-hidden="true">' + REACTION_ICONS_B[k] + '</span><span class="reaction-count" aria-hidden="true">' + n + '</span></button>';
    }).join('');
    var options = ['love', 'like', 'happy'].map(function (k) {
      var checked = mine.indexOf(k) !== -1;
      return '<button type="button" class="reaction-picker-opt" role="menuitemcheckbox" aria-checked="' + checked + '" data-v122-react-opt="' + k + '" data-cmsg="' + escHtml(m.id) + '" aria-label="' + REACTION_LABELS_B[k] + '"><span class="reaction-opt-icon" aria-hidden="true">' + REACTION_ICONS_B[k] + '</span></button>';
    }).join('');
    var picker = '<span class="reaction-picker" data-picker-for="' + escHtml(m.id) + '">'
      + '<button type="button" class="reaction-picker-btn" data-v122-react-add="' + escHtml(m.id) + '" aria-label="Add reaction" aria-haspopup="menu" aria-expanded="false"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 11v1a10 10 0 1 1-5.93-9.14"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" x2="9.01" y1="9" y2="9"/><line x1="15" x2="15.01" y1="9" y2="9"/><path d="M19 5v6"/><path d="M22 8h-6"/></svg></button>'
      + '<span class="reaction-picker-panel" role="menu" aria-label="Add reaction" hidden>' + options + '</span></span>';
    return '<div class="reaction-row" role="group" aria-label="Reactions">' + chips + picker + '</div>';
  }
  function commBubbleHtml(m, myId) {
    var mine = !!myId && m.biomId === myId;
    var who = mine ? 'me' : 'them';
    var name = m.name || 'Member';
    if (m.kind === 'image' && m.media && m.media.data) {
      return '<div class="bubble ' + who + ' media-bubble"><small>' + escHtml(name) + '</small><img class="chat-photo" src="' + m.media.data + '" alt="Photo shared by ' + escHtml(name) + '" />' + commReactionRow(m) + '</div>';
    }
    if (m.kind === 'voice' && m.media && m.media.data) {
      commVoiceData[m.id] = m.media.data;
      return '<div class="bubble ' + who + ' voice-bubble"><small>' + escHtml(name) + ' · Voice message</small><div class="voice-row"><button class="voice-play" data-v122-voice="' + escHtml(m.id) + '" aria-label="Play voice message"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.8v14.4c0 .9 1 1.5 1.8 1L20 13a1.2 1.2 0 0 0 0-2L8.8 3.9C8 3.4 7 4 7 4.8Z"/></svg></button><div class="voice-wave">' + '<i style="height:12px"></i>'.repeat(22) + '</div><span class="voice-dur">0:0' + '0</span></div>' + commReactionRow(m) + '</div>';
    }
    return '<div class="bubble ' + who + '"><small>' + escHtml(name) + '</small><span class="bubble-text">' + escHtml(m.text || '') + '</span>' + commReactionRow(m) + '</div>';
  }
  function supportStore() {
    try { return JSON.parse(localStorage.getItem('v122SupportV1') || '[]'); } catch (e) { return []; }
  }
  function commRender() {
    var list = document.getElementById('chatList');
    if (!list || comm.tab === 'offers') return;
    if (comm.tab === 'support') {
      var msgs = supportStore();
      if (!msgs.length) {
        list.innerHTML = '<div class="empty-card glass"><div class="e-orb"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8.2" r="3.4"/><path d="M3.6 19.2c.6-3 2.7-4.6 5.4-4.6s4.8 1.6 5.4 4.6"/><circle cx="17.2" cy="9.4" r="2.5"/><path d="M16.2 14.8c2.2.2 3.7 1.5 4.2 4"/></svg></div><p>No messages yet.</p><small>Write below — support replies here.</small></div>';
        return;
      }
      list.innerHTML = msgs.map(function (m) {
        return '<div class="bubble me"><small>' + escHtml(m.name || 'You') + '</small><span class="bubble-text">' + escHtml(m.text) + '</span></div>';
      }).join('');
      return;
    }
    var myId = (lastReal && lastReal.biomId) || '';
    var note = '';
    if (comm.blocked) note = '<div class="v122-comm-note">' + escHtml(comm.blockedLine || 'This account has been blocked.') + '</div>';
    if (!comm.msgs.length) {
      list.innerHTML = note + '<div class="empty-card glass"><div class="e-orb"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8.2" r="3.4"/><path d="M3.6 19.2c.6-3 2.7-4.6 5.4-4.6s4.8 1.6 5.4 4.6"/><circle cx="17.2" cy="9.4" r="2.5"/><path d="M16.2 14.8c2.2.2 3.7 1.5 4.2 4"/></svg></div><p>No messages yet.</p><small>' + (comm.reachable === false ? 'The community server is not reachable from this device yet.' : 'Be the first to post in Community.') + '</small></div>';
      return;
    }
    list.innerHTML = note + comm.msgs.map(function (m) { return commBubbleHtml(m, myId); }).join('');
    var scBody = screenEl(6) ? screenEl(6).querySelector('.scroll-body') : null;
    if (scBody) scBody.scrollTop = scBody.scrollHeight;
  }
  function commNewId() {
    return 'cm-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }
  function commHandleWriteResult(r, kindLabel) {
    if (r && (r.status === 200 || r.status === 201)) { commSyncNow(); return true; }
    if (r && r.status === 403 && r.body && r.body.blocked) {
      comm.blocked = true;
      comm.blockedLine = r.body.terminalLine || 'Palm scanning failed — your palm scanning is blocked.';
      bridgeToast(comm.blockedLine);
      commRender();
      return false;
    }
    if (r && r.status === 403) { bridgeToast('Community posting needs a registered palm on this device.'); return false; }
    if (r && r.status === 429) { bridgeToast('Too many community posts just now — wait a little and try again.'); return false; }
    bridgeToast('The community server is not reachable yet — your message was not posted.');
    return false;
  }
  function commPost(body) {
    if (comm.blocked) { bridgeToast(comm.blockedLine); commRender(); return; }
    commSignedPost('/api/community/messages', body).then(function (r) { commHandleWriteResult(r, 'message'); });
  }
  function commSendText(text) {
    if (comm.tab === 'support') {
      var msgs = supportStore();
      msgs.push({ text: text, ts: Date.now(), name: (lastReal && lastReal.name) || 'You' });
      try { localStorage.setItem('v122SupportV1', JSON.stringify(msgs)); } catch (e) {}
      commRender();
      return;
    }
    commPost({ id: commNewId(), kind: 'text', text: text, ts: Date.now() });
  }
  function commReactToggle(msgId, kind) {
    var st = comm.reactions[msgId] || { counts: { love: 0, like: 0, happy: 0 }, mine: [] };
    if (!st.counts) st.counts = { love: 0, like: 0, happy: 0 };
    if (!Array.isArray(st.mine)) st.mine = [];
    var on = st.mine.indexOf(kind) === -1;
    if (on) { st.mine.push(kind); st.counts[kind] = (st.counts[kind] || 0) + 1; }
    else { st.mine.splice(st.mine.indexOf(kind), 1); st.counts[kind] = Math.max(0, (st.counts[kind] || 0) - 1); }
    comm.reactions[msgId] = st;
    commRender();
    commSignedPost('/api/community/reactions', { messageId: msgId, kind: kind, on: on }).then(function (r) {
      if (r && r.status === 200 && r.body && r.body.counts) {
        comm.reactions[msgId] = { counts: r.body.counts, mine: Array.isArray(r.body.mine) ? r.body.mine : [] };
        commRender();
      } else if (r && r.status === 403 && r.body && r.body.blocked) {
        comm.blocked = true;
        comm.blockedLine = r.body.terminalLine || 'Palm scanning failed — your palm scanning is blocked.';
        bridgeToast(comm.blockedLine);
        commFetchFeed().then(commRender);
      } else {
        commFetchFeed().then(commRender);
      }
    });
  }
  /* voice recording (bridge-owned; the preview's simulated fallback
     is intercepted and never runs) */
  var bRec = null; // {stream, recorder, chunks, startedAt, timer, mime}
  function commRecBegin() {
    if (comm.tab === 'support') { bridgeToast('Support takes text messages here.'); return; }
    if (comm.tab !== 'community') return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      bridgeToast('Microphone is not available on this device.');
      return;
    }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      var rec;
      try { rec = new MediaRecorder(stream); } catch (e) {
        stream.getTracks().forEach(function (t) { t.stop(); });
        bridgeToast('Microphone is not available on this device.');
        return;
      }
      bRec = { stream: stream, recorder: rec, chunks: [], startedAt: Date.now(), mime: rec.mimeType || 'audio/webm' };
      rec.ondataavailable = function (ev) { if (ev.data && ev.data.size) bRec.chunks.push(ev.data); };
      rec.start(200);
      var bar = document.getElementById('recBar');
      var composer = document.getElementById('chatComposer');
      if (bar) bar.classList.add('show');
      if (composer) composer.style.display = 'none';
      var timeEl = document.getElementById('recTime');
      bRec.timer = setInterval(function () {
        if (timeEl) {
          var s = Math.max(0, Math.round((Date.now() - bRec.startedAt) / 1000));
          timeEl.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
        }
      }, 250);
    }).catch(function () { bridgeToast('Microphone is not available on this device.'); });
  }
  function commRecEnd(send) {
    if (!bRec) return;
    var rec = bRec;
    bRec = null;
    clearInterval(rec.timer);
    var bar = document.getElementById('recBar');
    var composer = document.getElementById('chatComposer');
    if (bar) bar.classList.remove('show');
    if (composer) composer.style.display = '';
    var stopTracks = function () { rec.stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); };
    if (!send) {
      try { rec.recorder.ondataavailable = null; rec.recorder.stop(); } catch (e) {}
      stopTracks();
      return;
    }
    rec.recorder.onstop = function () {
      stopTracks();
      var blob = null;
      try { blob = new Blob(rec.chunks, { type: rec.mime || 'audio/webm' }); } catch (e) {}
      if (!blob || !blob.size) { bridgeToast('Nothing was recorded.'); return; }
      var fr = new FileReader();
      fr.onload = function () {
        var data = fr.result ? String(fr.result) : '';
        if (!data) { bridgeToast('Nothing was recorded.'); return; }
        if (data.length > 350000) { bridgeToast('That voice note is too large for the community server.'); return; }
        commPost({ id: commNewId(), kind: 'voice', text: '', ts: Date.now(), media: { type: 'voice', data: data } });
      };
      fr.onerror = function () { bridgeToast('Nothing was recorded.'); };
      fr.readAsDataURL(blob);
    };
    try { rec.recorder.stop(); } catch (e) { stopTracks(); }
  }

  /* =====================================================================
     INSTALL — interceptions + observers + boot
     ===================================================================== */
  window.__v122 = {
    version: 'v122-full',
    reg: function () { return reg; },
    lastReal: function () { return lastReal; },
    machineryReady: function () { return !!MW; },
    feed: function () {
      var out = { binding: feedBinding };
      Object.keys(feedHosts).forEach(function (k) { out[k] = feedHosts[k] ? { live: feedHosts[k].live, mode: feedHosts[k].mode } : null; });
      return out;
    },
    scan: function () { return scan ? { kind: scan.kind, settled: scan.settled } : null; },
    comm: function () { return { tab: comm.tab, msgs: comm.msgs.length, memberCount: comm.memberCount, blocked: comm.blocked, reachable: comm.reachable }; },
    merchant: function () { return merchantProfile(); },
    g13: function () {
      var row = document.getElementById('paymentLimitsRow');
      var bs = document.getElementById('bkashLinkState');
      var ns = document.getElementById('nagadLinkState');
      return {
        perPayment: row ? row.getAttribute('data-limit-per-payment') : null,
        perDay: row ? row.getAttribute('data-limit-per-day') : null,
        linkedState: (document.getElementById('linkedWalletsState') || {}).textContent || null,
        bkash: bs ? { linked: bs.getAttribute('data-linked'), text: bs.textContent } : null,
        nagad: ns ? { linked: ns.getAttribute('data-linked'), text: ns.textContent } : null,
        formOpen: !!linkForm
      };
    },
    g5: function () {
      var c = document.getElementById('safetyHandCard');
      return {
        enrolled: c ? c.getAttribute('data-enrolled') : null,
        state: (document.getElementById('safetyHandState') || {}).textContent || null
      };
    },
    v126: function () {
      var line = function (id) { var el = document.getElementById(id); return el ? el.textContent : null; };
      var group = activeMachGroup('consumer');
      return {
        facing: group ? machFacing(group) : null,
        topLive: ['palmVideo', 'wScanVideo', 'topVideo', 'recoverVideo', 'termVideo'].some(machVideoLive),
        flipConsumer: !!document.querySelector('#camScreen .v126-flip'),
        flipMerchant: !!document.querySelector('#imCamScreen .v126-flip'),
        detectCam: line('detectLineCam'),
        detectDone: line('detectLineDone'),
        detectMerch: line('detectLineMerch'),
        detectNewest: activeDetect && activeDetect.newest ? { kind: activeDetect.newest.kind, result: activeDetect.newest.result, durationMs: activeDetect.newest.durationMs } : null
      };
    },
    v127: function () {
      var vids = {};
      ['palmVideo', 'wScanVideo', 'topVideo', 'recoverVideo', 'termVideo'].forEach(function (id) {
        var v = mEl(id);
        var track = machTrack(id);
        vids[id] = {
          live: machVideoLive(id),
          trackId: track ? track.id : null,
          status: (mEl(id.replace('Video', 'Status')) || {}).textContent || null
        };
      });
      var group = activeMachGroup('consumer');
      return {
        primer: primerState,
        group: group,
        facing: group ? machFacing(group) : null,
        flashPref: group ? machFlashPref(group) : null,
        flashNote: group ? machFlashNote(group) : null,
        torchApplied: group ? machTorchApplied(group) : false,
        videos: vids,
        machPage: MD ? (MD.querySelector('.page.active') || {}).id || null : null
      };
    },
    v128: function () {
      var drv = scan ? scan._guided : null;
      return {
        guided: drv ? { state: drv.state, captures: drv.captures, hold: drv.hold, stepKey: drv.stepKey } : null,
        guidedLine: guidedLineText(),
        encoderDone: !!(scan && scan._encoderDone)
      };
    }
  };

  var bootPoll = setInterval(function () {
    try {
      var w = frame.contentWindow;
      if (w && w.document && w.document.getElementById('roleCustomer') && w.TSGApp) {
        MW = w; MD = w.document;
        clearInterval(bootPoll);
        document.documentElement.setAttribute('data-bridge', 'ready');
        install();
      }
    } catch (e) { /* frame still loading */ }
  }, 300);
  /* v125 frame self-check: a frame born during a bad cache moment
     (a service worker still serving a pre-fix response for the frame
     URL — e.g. an X-Frame-Options: DENY copy cached before the v124
     header fix) is refused at birth and never retries on its own;
     bootPoll would watch a dead frame until the 45 s timeout. If
     the machinery is not reachable within 12 s, re-set the frame's
     src ONCE so it is born again under the current state. One
     reload only: if the second birth also fails, the machinery-
     timeout marker below still stands and nothing loops. */
  var frameReborn = false;
  setTimeout(function () {
    if (MW || frameReborn) return;
    frameReborn = true;
    try { frame.src = frame.src; } catch (e) {}
  }, 12000);
  setTimeout(function () {
    if (!MW) document.documentElement.setAttribute('data-bridge', 'machinery-timeout');
  }, 45000);

  function install() {
    installSheriff();
    installFeedStyle();
    installCaptionGuards();
    installFlipButtons();
    if (!feedTimer) { feedTimer = setInterval(feedTick, 350); }
    /* ----- camera gestures (v127) -----
       The user's OWN taps prime the origin's camera permission in
       THIS document (capture phase, inside the gesture itself) when
       it is not yet granted; the machinery's own request then
       succeeds from its own controls. Switch-off stops the
       machinery's camera through its own stop; switch-on re-drives
       (or re-arms) the machinery's camera start. */
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var onBtn = t.closest('[data-ccam="on"]') || t.closest('[data-imcam="on"]');
      var offBtn = t.closest('[data-ccam="off"]') || t.closest('[data-imcam="off"]');
      var gotoCam = t.closest('[data-goto="3"]');
      var startsCam = onBtn || t.closest('#scanBtn') || t.closest('#imScanBtn') ||
        t.closest('#safetyEnrolBtn') || t.closest('#recoveryStartBtn') ||
        t.closest('#strengthenBtn') || t.closest('#profileStrengthen') ||
        (gotoCam && gotoCam.closest && gotoCam.closest('[data-screen="2"]'));
      if (startsCam) primeCameraPermission();
      if (onBtn && t.closest && t.closest('#camScreen')) {
        if (scan && !scan.settled) {
          setTimeout(function () { scanCameraArrive(); }, 80);
        } else if (flow) {
          // the camera was stopped through the machinery's own stop:
          // re-arm the real session (its open() re-enters the view)
          var f = flow;
          setTimeout(function () { if (!scan) f.retry(); }, 80);
        }
      }
      if (offBtn) {
        if (t.closest('[data-imcam="off"]')) stopMerchantCamera();
        else stopMachineryCamera();
      }
      // v127: the preview's flashlight buttons drive the machinery's
      // own flash toggles — the preview's simulated glow never runs
      var flashBtnHit = t.closest('#flashBtn');
      var imFlashBtnHit = t.closest('#imFlashBtn');
      if (flashBtnHit || imFlashBtnHit) {
        e.stopPropagation();
        e.preventDefault();
        driveFlashToggle(imFlashBtnHit ? 'merchant' : 'consumer');
      }
    }, true);
    // bridge-owned element styles (cancel button + community note)
    var st = document.createElement('style');
    st.id = 'v122BridgeStyle';
    st.textContent =
      '.v122-cancel-pay{margin-top:6px;padding:5px 12px;border-radius:999px;border:1px solid rgba(255,59,48,.55);background:rgba(255,59,48,.08);color:#d70015;font-size:12px;font-weight:700;cursor:pointer}' +
      '.v122-comm-note{margin:0 0 10px;padding:10px 14px;border-radius:14px;background:rgba(245,158,11,.14);border:1px solid rgba(245,158,11,.45);color:#7a5200;font-size:13px;font-weight:600}' +
      '.wallet-link-row{flex-wrap:wrap}' +
      '.v122-link-form{flex-basis:100%;width:100%;margin-top:10px}' +
      '.v122-link-form input{width:100%;box-sizing:border-box;padding:11px 14px;border-radius:14px;border:1px solid rgba(16,56,79,.18);background:rgba(255,255,255,.65);font-size:15px;color:#10384f;outline:none}' +
      '.v122-link-actions{display:flex;gap:8px;margin-top:8px}' +
      '.v122-link-actions .btn-primary,.v122-link-actions .btn-ghost{flex:1;height:42px}' +
      '.v122-link-msg{margin-top:8px;font-size:13px;font-weight:600;color:#10384f;min-height:16px}' +
      '.v122-link-msg.err{color:#d70015}' +
      '.v126-flip{position:absolute;top:10px;right:10px;width:40px;height:40px;border-radius:50%;border:1px solid rgba(255,255,255,.65);background:rgba(255,255,255,.30);backdrop-filter:blur(10px) saturate(1.3);-webkit-backdrop-filter:blur(10px) saturate(1.3);box-shadow:0 2px 10px rgba(11,26,38,.28),inset 0 1px 0 rgba(255,255,255,.85),inset 0 -1px 0 rgba(255,255,255,.25);color:#10384f;display:flex;align-items:center;justify-content:center;cursor:pointer;z-index:6;padding:0}' +
      '.v126-flip:active{transform:scale(.93)}' +
      '.v126-flip svg{width:21px;height:21px;display:block}' +
      '.v126-detect{margin:6px 0 0;text-align:center;font-size:13px;font-weight:700;letter-spacing:.01em;color:#00a651}' +
      '#camScreen .v126-detect{color:#3ecf6f}' +
      '.done-modal .v126-detect{margin-top:2px}';
    document.head.appendChild(st);

    /* ----- registration intent (slice 1, unchanged discipline) ----- */
    var regBtn = document.getElementById('regBtn');
    if (regBtn) regBtn.addEventListener('click', function () {
      var v = (document.getElementById('fullName').value || '').trim();
      var mobileEl = document.getElementById('regMobile');
      var consentEl = document.getElementById('regConsent');
      var errEl = document.getElementById('regErr');
      if (!v) return;
      if (!mobileEl || !previewMobileValid(mobileEl.value)) return;
      if (!consentEl || !consentEl.checked) return;
      if (errEl && errEl.classList.contains('show')) return;
      // v127: route by the MACHINERY's real device state. If this
      // device already holds an enterable wallet, the machinery is
      // in its entry world (picker / re-scan route) and a
      // registration drive against it can only stall — the honest
      // flow for this tap is ENTRY into that wallet, exactly as the
      // machinery itself offers it. The preview's own handler still
      // navigates to the scan-start screen; the entry session owns
      // it from here with its own copy.
      var existingCard = machineryWalletCardId();
      if (existingCard) {
        startEntry(existingCard);
        return;
      }
      reg = { name: v, mobile: mobileEl.value.trim(), phase: 'details' };
      safetyActed = false;
      // the flow owns the camera screens from THIS moment — not only
      // once the machinery drive reaches the palm step — so a Scan
      // tap during the drive can never fall through to the simulation
      flow = { kind: 'register', retry: function () { if (reg && reg.phase === 'palm' && !scan) armRegistrationScan(); } };
      driveMachineryDetails();
    });

    /* ----- capture-phase interceptions (the sim handlers never run
       for wired flows) ----- */
    document.addEventListener('click', function (e) {
      var t = e.target;
      var closest = function (sel) { return t && t.closest ? t.closest(sel) : null; };
      if (closest('#scanBtn')) {
        // ALWAYS intercepted: the preview's simulated scan must never
        // run, whether or not a real session is armed yet.
        e.stopPropagation(); e.preventDefault();
        primeCameraPermission();
        if (scan && !scan.settled) { runScanTap(); }
        else if (flow) {
          // a wired flow owns this screen even between scan sessions
          // (after a real failure, or while the machinery drive is
          // still arming): re-arm the real session, never the sim
          var f = flow;
          f.retry();
          if (scan && !scan.settled) {
            setTimeout(function () { if (scan && !scan.settled) runScanTap(); }, 700);
          } else {
            previewSteady('Starting the real scanner…');
          }
        } else {
          previewSteady(honestCamLine());
        }
        return;
      }
      if (closest('#addConfirm')) {
        var amtTxt = normDigits((document.getElementById('addConfirmAmt') || {}).textContent || '');
        var amount = parseInt(amtTxt, 10) || 0;
        if (amount >= 10) {
          e.stopPropagation(); e.preventDefault();
          var srcCard = document.querySelector('#addSourceList .source-card.active');
          var source = srcCard ? srcCard.getAttribute('data-source') : 'bank';
          setScanCopy('Confirm with your palm', 'One palm scan authorises this top-up. Nothing is charged before it.', 'Add Money · Final step', 'Place your palm to confirm.');
          bridgeGoTo(2);
          startAddMoney(amount, source);
        }
        return;
      }
      if (closest('#payConfirm')) {
        e.stopPropagation(); e.preventDefault();
        var pAmtTxt = normDigits((document.getElementById('payConfirmAmt') || {}).textContent || '');
        var pAmount = parseInt(pAmtTxt, 10) || 0;
        var merchant = (document.getElementById('payMerchant').value || '').trim() || 'Merchant';
        var err = document.getElementById('payErr');
        myPerson().then(function (me) {
          if (activeScreenIdx() !== 9) return; // the user moved on; stand down
          var bal = me ? Number((me.wallet || {}).balance || 0) : 0;
          if (pAmount < 10 || pAmount > bal) {
            if (err) {
              err.textContent = pAmount > bal && pAmount >= 10 ? 'Not enough wallet balance — add money first.' : 'Enter an amount of at least BDT 10.';
              err.classList.toggle('warning', pAmount > bal && pAmount >= 10);
              err.classList.add('show');
            }
            return;
          }
          if (err) { err.classList.remove('show'); err.classList.remove('warning'); }
          setScanCopy('Confirm with your palm', 'One palm scan authorises this payment. Nothing is charged before it.', 'Biom Pay · Final step', 'Place your palm to confirm payment.');
          bridgeGoTo(2);
          startPay(pAmount, merchant);
        });
        return;
      }
      if (closest('#roleConsumer')) {
        // returning user? The machinery's own picker is the
        // synchronous truth (its DOM is settled long before a user
        // tap): a wallet card there means entry, not registration.
        // The people cache is the fallback signal. When neither
        // fires, the preview's own handler navigates to the
        // registration screen untouched.
        var cardId = machineryWalletCardId();
        var withId = peopleCache.filter(function (p) { return p && p.id; });
        var targetId = cardId || (withId.length
          ? ((lastReal && lastReal.biomId && withId.find(function (p) { return p.id === lastReal.biomId; })) || withId[0]).id
          : null);
        if (targetId) {
          e.stopPropagation(); e.preventDefault();
          startEntry(targetId);
        }
        return;
      }
      if (closest('#imScanBtn')) {
        e.stopPropagation(); e.preventDefault();
        runMerchantScan();
        return;
      }
      if (closest('#imWithdrawBtn')) {
        e.stopPropagation(); e.preventDefault();
        bridgeToast('Withdraw is not available yet — received payments are recorded on this Balance screen.');
        return;
      }
      if (closest('#saveNameBtn')) {
        e.stopPropagation(); e.preventDefault();
        bridgeToast('Your name is set at registration — it cannot be changed here yet.');
        return;
      }
      var lw = closest('[data-link-wallet]');
      if (lw) {
        // G13: the preview's Link only toasted — the bridge runs the
        // machinery's real pay-wallet link flow from the typed number
        e.stopPropagation(); e.preventDefault();
        openLinkForm(lw.getAttribute('data-link-wallet'));
        return;
      }
    }, true);

    /* ----- bubble-phase companions (preview handler runs first) ----- */
    ['strengthenBtn', 'profileStrengthen'].forEach(function (id) {
      var b = document.getElementById(id);
      if (b) b.addEventListener('click', function () { startStrengthen(); });
    });
    // G5: the preview's own handler sets the 'safety' scan context and
    // navigates to the scan-start screen; the bridge arms the REAL
    // Safety-hand enrolment behind the same screens
    var safetyBtn = document.getElementById('safetyEnrolBtn');
    if (safetyBtn) safetyBtn.addEventListener('click', function () { startSafety(); });
    // G7: same pattern — the preview closes the sheet, sets the
    // 'recovery' context and navigates; the bridge arms the REAL
    // cross-device claim start
    var recoveryBtn = document.getElementById('recoveryStartBtn');
    if (recoveryBtn) recoveryBtn.addEventListener('click', function () { startRecovery(); });
    var eye = document.getElementById('eyeBtn');
    if (eye) eye.addEventListener('click', function () { setTimeout(syncHome, 0); });
    document.querySelectorAll('#filterRow .chip').forEach(function (ch) {
      ch.addEventListener('click', function () {
        bridgeActivityFilter = ch.getAttribute('data-filter') || 'all';
        setTimeout(mirrorActivity, 0);
      });
    });
    document.addEventListener('click', function (e) {
      var c = e.target && e.target.closest ? e.target.closest('.v122-cancel-pay') : null;
      if (c) { cancelHeldPayment(c.getAttribute('data-pay-id')); }
    });
    // merchant onboarding persistence (the preview's own handlers
    // validate + navigate; the bridge records the user's own values)
    var imReg = document.getElementById('imRegContinue');
    if (imReg) imReg.addEventListener('click', function () {
      var name = (document.getElementById('imStoreName').value || '').trim();
      var mobile = (document.getElementById('imMobile').value || '').trim();
      if (name.length >= 2 && mobile.replace(/\D/g, '').length >= 10) {
        saveMerchantProfile({ storeName: name, mobile: mobile });
      }
    });
    var imBank = document.getElementById('imConnectBank');
    if (imBank) imBank.addEventListener('click', function () {
      var card = document.getElementById('imBankCard');
      if (card && card.classList.contains('connected')) {
        saveMerchantProfile({
          bankName: (document.getElementById('imBankName').value || '').trim(),
          bankLast4: (document.getElementById('imBankAcct').value || '').replace(/\D/g, '').slice(-4)
        });
      }
    });
    var imMfs = document.getElementById('imConnectMfs');
    if (imMfs) imMfs.addEventListener('click', function () {
      var card = document.getElementById('imMfsCard');
      if (card && card.classList.contains('connected')) {
        var chip = document.querySelector('#imMfsChoice .method-chip.active');
        var num = (document.getElementById('imMfsNum').value || '').replace(/\D/g, '');
        saveMerchantProfile({ mfsProvider: chip ? chip.getAttribute('data-immfs') : 'bKash', mfsLast3: num.slice(-3) });
      }
    });
    var imFin = document.getElementById('imFinishBtn');
    if (imFin) imFin.addEventListener('click', function () {
      var p = merchantProfile();
      if (p.bankName && p.mfsProvider) {
        saveMerchantProfile({ ready: true });
        setTimeout(armTerminal, 400);
      }
    });
    var imNext = document.getElementById('imNextCustomer');
    if (imNext) imNext.addEventListener('click', function () { mClick('termNext'); setTimeout(armTerminal, 300); });
    var imSwitch = document.getElementById('imSwitchRole');
    if (imSwitch) imSwitch.addEventListener('click', function () {
      saveMerchantProfile({ customerId: '' });
      mGo('role');
      setTimeout(function () { mClick('roleCustomer'); }, 350);
    });
    document.querySelectorAll('[data-imcam]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.getAttribute('data-imcam') === 'on') setTimeout(armTerminal, 60);
      });
    });

    /* ----- community interceptions (screen 6 subtree, capture) ----- */
    var s6 = screenEl(6);
    if (s6) {
      s6.addEventListener('click', function (e) {
        var t = e.target;
        var closest = function (sel) { return t && t.closest ? t.closest(sel) : null; };
        if (closest('#chatSend')) {
          e.stopPropagation(); e.preventDefault();
          var inp = document.getElementById('chatInput');
          var v = inp ? inp.value.trim() : '';
          if (v) { commSendText(v); inp.value = ''; inp.style.height = ''; }
          return;
        }
        if (closest('#attachBtn')) {
          e.stopPropagation(); e.preventDefault();
          if (comm.tab === 'support') { bridgeToast('Support takes text messages here.'); return; }
          if (comm.tab !== 'community') return;
          var fi = document.getElementById('v122MediaInput');
          if (fi) fi.click();
          return;
        }
        if (closest('#micBtn')) { e.stopPropagation(); e.preventDefault(); commRecBegin(); return; }
        if (closest('#recSend')) { e.stopPropagation(); e.preventDefault(); commRecEnd(true); return; }
        if (closest('#recCancel')) { e.stopPropagation(); e.preventDefault(); commRecEnd(false); return; }
        var chip = closest('[data-v122-react]');
        if (chip) { commReactToggle(chip.getAttribute('data-cmsg'), chip.getAttribute('data-v122-react')); return; }
        var add = closest('[data-v122-react-add]');
        if (add) {
          var panel = add.parentElement ? add.parentElement.querySelector('.reaction-picker-panel') : null;
          if (panel) { panel.hidden = !panel.hidden; add.setAttribute('aria-expanded', panel.hidden ? 'false' : 'true'); }
          return;
        }
        var opt = closest('[data-v122-react-opt]');
        if (opt) { commReactToggle(opt.getAttribute('data-cmsg'), opt.getAttribute('data-v122-react-opt')); return; }
        var vp = closest('[data-v122-voice]');
        if (vp) {
          var data = commVoiceData[vp.getAttribute('data-v122-voice')];
          if (data) { var a = new Audio(data); a.play().catch(function () {}); }
          return;
        }
      }, true);
      s6.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.shiftKey && e.target && e.target.id === 'chatInput') {
          e.stopPropagation(); e.preventDefault();
          var v = e.target.value.trim();
          if (v) { commSendText(v); e.target.value = ''; e.target.style.height = ''; }
        }
      }, true);
      s6.addEventListener('change', function (e) {
        if (e.target && e.target.id === 'mediaInput') { e.stopPropagation(); }
      }, true);
    }
    // bridge media input for community photos
    var mediaIn = document.createElement('input');
    mediaIn.type = 'file';
    mediaIn.id = 'v122MediaInput';
    mediaIn.accept = 'image/*';
    mediaIn.style.display = 'none';
    document.body.appendChild(mediaIn);
    mediaIn.addEventListener('change', function () {
      var file = mediaIn.files && mediaIn.files[0];
      mediaIn.value = '';
      if (!file) return;
      if (!file.type || file.type.indexOf('image/') !== 0) { bridgeToast('Photos only in Community.'); return; }
      var reader = new FileReader();
      reader.onload = function () {
        var data = reader.result ? String(reader.result) : '';
        if (!data) { bridgeToast('Could not open that photo.'); return; }
        if (data.length > 350000) { bridgeToast('That photo is too large for the community server.'); return; }
        commPost({ id: commNewId(), kind: 'image', text: '', ts: Date.now(), media: { type: 'image', data: data } });
      };
      reader.onerror = function () { bridgeToast('Could not open that photo.'); };
      reader.readAsDataURL(file);
    });
    // community tab tracking (preview handler switches the panels;
    // the bridge re-renders its own thread right after)
    document.querySelectorAll('#commTabs button').forEach(function (b) {
      b.addEventListener('click', function () {
        comm.tab = b.getAttribute('data-tab') || 'community';
        setTimeout(function () {
          if (comm.tab === 'community') { commSyncNow(); }
          commRender();
        }, 30);
      });
    });

    /* ----- screen activation mirrors ----- */
    var wasActive = {};
    document.querySelectorAll('.screen[data-screen]').forEach(function (s) {
      var idx = parseInt(s.getAttribute('data-screen'), 10);
      wasActive[idx] = s.classList.contains('active');
      new MutationObserver(function () {
        var now = s.classList.contains('active');
        if (now === wasActive[idx]) return;
        wasActive[idx] = now;
        if (!now) {
          if (idx === 3 || idx === 15) { /* feed tick self-clears */ }
          return;
        }
        if (idx !== 2 && idx !== 3 && flow) {
          // the user left the wired scan screens: the flow stands down
          flow = null;
          endScanSession();
          unbindFeed();
        }
        if (idx === 0) { syncHome(); }
        if (idx === 3) { scanCameraArrive(); }
        if (idx === 5) { mirrorActivity(); }
        if (idx === 6) { commSyncNow(); commRender(); }
        if (idx === 7) { mirrorProfile(); mirrorSafetyCard(); }
        if (idx === 10) { mirrorSettings(); }
        if (idx === 15) { if (merchantProfile().ready) armTerminal(); }
        if (idx === 16) { mirrorMerchantBalance(); }
      }).observe(s, { attributes: true, attributeFilter: ['class'] });
    });
    // community refresh while the room is open
    setInterval(function () {
      if (activeScreenIdx() === 6 && comm.tab === 'community') commSyncNow();
    }, 20000);
    // first mirrors once a session exists
    setTimeout(function () { syncHome(); refreshPeopleCache(); }, 1500);
    setInterval(refreshPeopleCache, 15000);
  }
})();
