/* TSG Biom PWA - app logic. Real scanning only; every verification result in
   this file comes from TSGBiometrics comparisons of real captured data. */
(function () {
  'use strict';
  var B = window.TSGBiometrics;
  var STORES = ['GreenCare Pharmacy (CVS)', 'FreshMart Supermarket', 'UrbanStyle Retail', 'City Centre Mall'];
  var PAY_STATUS = 'Biometric Authorised — Pending Provider Settlement';

  /* v118 (anti-robbery security round): the SHARED payment-hold
     constants — identical values in the API and this app, fixed
     by the v118 contract. A demo payment at or above
     HOLD_THRESHOLD_BDT enters HELD at creation (locally and on
     the server); an amount-held payment releases after
     HOLD_WINDOW_MS. A duress-held payment never auto-releases:
     only the customer's own cancel or the owner's cancel moves
     it. The local entry state mirrors the server's exactly. */
  var HOLD_THRESHOLD_BDT = 10000;
  var HOLD_WINDOW_MS = 7200000; // 2 hours
  /* The local state a freshly created demo payment carries:
     'held' when the authorisation was a duress pass OR the
     amount reaches the shared threshold, else 'settled'. */
  function payStateAtCreation(duress, amount) {
    return (duress === true || Number(amount) >= HOLD_THRESHOLD_BDT) ? 'held' : 'settled';
  }
  function payHeldReasonAtCreation(duress, amount) {
    if (duress === true) return 'duress';
    if (Number(amount) >= HOLD_THRESHOLD_BDT) return 'amount';
    return null;
  }

  /* ---------------- Data migration (standing order, 2026-11-23) -----
     "from now keep data dont wipe": an app update NEVER clears the
     on-device store. When APP_DATA_VERSION moves, the stored people,
     enrolled palm codes, points, transactions and logs are MIGRATED
     forward and adopted — B.migrateBiomData (biometrics.js) holds
     the version chain and the contract every future step must obey
     (idempotent, preserving; convert fields, never drop rows).
     Bump APP_DATA_VERSION together with the service-worker shell on
     any build that changes enrolment or matching, and add a step in
     biometrics.js if — and only if — the build changes a stored
     field's shape.

     DO NOT reintroduce a wipe here. The pre-v38 behaviour (every
     build started empty; the whole IndexedDB database was deleted
     on first open) was retired by the Chairman's direct order after
     it forced a fresh enrolment on every update. There is no build
     mode that wipes: development and commercial builds migrate
     identically.

     The single exception, and it is not a build behaviour: the
     device owner's own Delete All Data action (More page, v46,
     the Chairman's order 2026-11-23 21:40), behind a type-to-
     confirm flow — see wireWipeData below and B.wipeBiomData.
     Nothing automatic ever calls it.

     Mechanics: the localStorage snapshot is migrated here, before
     boot, and only stores the migration actually changed are
     written back. The IndexedDB copy holds the same record shapes;
     it is migrated in boot, right after DB.open() (see
     migrateDbStores below), and likewise only changed stores are
     written back. The version stamp is written only after the
     localStorage migration has run; if anything throws, the stamp
     is skipped, nothing is deleted, and the next launch retries —
     the app boots on the un-migrated data either way, because its
     readers fail closed per record.

     v56 adds the Scan Sync (the Chairman's order 2026-11-24
     22:20): a DEFAULT-OFF, owner-configured mirror of scan
     records and encoded palm banks to his own TSG Biom API.
     It is not a data-shape change — sync preferences are
     localStorage prefs and the outbox is one 'syncOutbox' meta
     row — so the v56 migration step is a pure adoption like
     the others, and with sync off the app is v55 exactly.

     v57 (2026-11-25) is a camera-layer release: the Front/Back
     switch no longer blanks the preview (the outgoing stream
     is released only once its replacement is live), a switch
     asks for the new facing as a preference first, the
     in-flight-start join is facing-aware, the scan loops
     accept a replaced stream's restarted clock, the preview
     mirror follows the attached track's own facing, and the
     "too dark" guidance stops naming Flash on the front
     camera, where the torch cannot light. No data-shape
     change — the v57 migration step is a pure adoption.

     v58 (2026-11-25) is the MANUAL SCAN release (the
     Chairman's order): scanning never starts by itself.
     Entering any scan view — wallet scan card, terminal,
     enrolment palm step, Add Angles top-up — opens the camera
     preview and arms the view; analysis, verdicts and scan
     records begin only when the Scan button is tapped, and
     after a verdict the view re-arms instead of re-scanning.
     The pipelines behind the tap are unchanged. No data-shape
     change — the v58 migration step is a pure adoption.

     v59 (2026-11-25) is the Phase A step-0 truth pass (team
     plan, step 0): copy stops calling the palm templates
     "encrypted" — they are encoded palm codes, never a palm
     image, and encryption arrives in the security release;
     the Delete All Data copy states plainly that a device
     wipe does not erase copies already synced to the server;
     Palm Loyalty payment points are credited only AFTER a
     payment actually resolves (the 5-point visit award is
     unchanged); the enrolment Done buttons and the service-
     worker registration lose their inline handlers/scripts
     (CSP prerequisite); and the committed www/ staging is
     regenerated from these sources with a drift check, so
     no stale copy of the app remains. No data-shape change
     — the v59 migration step is a pure adoption.

     v60 (2026-11-25) removes the palm scan from WALLET ENTRY
     (the Chairman's direct order: "entering our own wallet
     no need scan"). The wallet belongs to a profile on this
     device: with exactly one enrolled profile it opens
     straight to that wallet's home; with several, a plain
     tap-to-choose picker (name, Biom ID, hand) opens the
     tapped wallet — a picker, not a security gate, and no
     scan, verdict or scan record happens at entry. With no
     enrolled profile the wallet page points at enrolment,
     as before. The v53 owner-recovery entries that used to
     hang off wallet-open scan failures (Strengthen my palm,
     Neural Scan, the confirmed re-registration) move to
     My Account → Palm Identity, routing to the same guarded
     top-up flows with the same grants. Every money
     authorisation — Add Money, Send Money sender auth,
     terminal Biom Pay — keeps its palm scan, strict rule
     and all, exactly as before; quick verify stays an
     explicit scan. No data-shape change — the v60
     migration step is a pure adoption.

     v61 (2026-11-25) is Phase B item B1, shipping ALONE:
     envelope encryption of the stored palm templates
     (Seat 2's spec, seam corrected by Seat 3, boundary per
     coordinator decision CD-2). Every stored template
     string — packed EDCC codes, PalmNet embeddings and the
     archived legacy codes — is wrapped in an AES-GCM
     envelope (enc.v1.<kid>.<nonce||ciphertext||tag>) under
     a per-Biom-ID key derived (HKDF) from this device's
     vault key, so the store, the sync records and the
     server's data repo hold ciphertext, not readable palm
     templates. The envelope lives at the storage boundary
     (the DB funnel below): banks are decrypted as they load
     and encrypted as they save and as sync emits them, so
     the synchronous matchers, the banking guard, the strict
     money rule and the worker read exactly the plaintext
     they always read — the bytes reaching both matchers are
     bit-identical to v60, which the parity gate in
     tests/v61-b1.test.js proves with EXACT score equality
     (not tolerance). Existing banks convert in the first
     v61 boot (Vault.convertBanks over B.convertBanksV61)
     and are re-pushed so the server copies become
     ciphertext too; the vault card (More → Biom Vault)
     reports how many converted and shows each bank's state.
     Fail-safe throughout: if WebCrypto or the vault key is
     unavailable, banks stay in their encoded form and keep
     working — nothing is ever bricked by a crypto failure.
     CODEC FREEZE: from v61 the template CONTENT is frozen —
     thresholds, model bytes, fusion, the hand gate, the
     frame rule, the guard, the strict rule, flash, quality
     gates, the v57 camera switching, the v58 manual scan
     gating and the v60 wallet entry are all untouched, and
     any future template-content change requires a full
     calibration re-run. The migration step is the identity
     (representation, not shape — see biometrics.js).

     v62 (2026-11-25) is the Phase B SERVER TRUST batch (Seat 2
     Specs B2–B5 + B7, Seat 1's dashboard summary switch and the
     key-UI revision): the sync connection stops trusting a
     single shared key and a last-writer-wins server. This
     device registers its OWN credential with the server (the
     shared key is used once, as a bootstrap, and stays working
     for v61 devices — nobody is bricked mid-rollout), signs its
     writes with a per-device sequence (replay and desync are
     refused server-side), and writes banks compare-and-swap:
     every bank carries the version this device last saw, a
     stale write is refused with a 409 instead of silently
     overwriting a newer bank, and ownership is stamped by the
     server. Delete All Data becomes true for the whole system:
     the wipe queues a tombstone for every synced bank and the
     server drops the templates; other devices pull the
     tombstone and remove their copy. The server adds its fraud
     penalty regime (auth lockouts, rate limits, denied-payment
     velocity holds, revocation as a blacklist) and this app
     surfaces those states honestly in the sync status line.
     The profile shape gains the additive walletLink field
     (shape only — no linking ceremony, no bKash calls), and
     the copy that promised a PIN confirmation flow stops
     promising it: the Chairman deferred the PIN fallback
     (2026-11-25), so above-limit payments are simply refused,
     and the copy now says exactly that. Matching is untouched:
     thresholds 0.32 / 0.5895, the model, fusion, the hand
     gate, the frame rule, the banking guard, the strict money
     rule and its three sites, flash, the v57 camera switching,
     the v58 manual gating, the v60 wallet entry and the v61
     envelope + CODEC FREEZE all stand exactly as they were.
     The migration step is the identity (see biometrics.js).

     v63 (2026-11-25) is the TWO-FACE release (the Chairman's
     order, 2026-11-25 10:36 + the 10:47 scope additions; Seat 1
     front-end design, Seat 2 sync/bootstrap). One app, two
     faces. The CUSTOMER face is the default: entry resolves
     exactly as v60 (one profile straight to its wallet home,
     several tap-to-choose, none to registration), and a
     customer session sees only the wallet home, the money
     flows, their own activity and a light My Account — the
     Desk, Registry, terminal/store modes, global logs,
     partner integration, Field Test Mode, Biom Vault, Scan
     Sync settings and Delete All Data are not rendered and
     not reachable (their DOM is detached at boot and the
     navigation gate refuses their pages). The OWNER face is
     everything the app has today, opened by a discreet unlock
     (five taps on the My Account version line, or a long-press
     on the app logo): a manual-gated palm scan at plain verify
     bars whose match must carry the new profile owner flag
     (person.owner === true). If no profile carries the flag,
     the first successful match CLAIMS it (first claim wins,
     written to Logs); granting or revoking it afterwards
     lives only in owner mode (Registry). Owner mode lasts for
     the session until Lock or app close. Registration is
     presented as the one-time wallet form it is — name, phone
     number, then the palm step — with the owner-only fields
     (person type, home store, wallet linking, limits) hidden
     on the customer face. Send Money runs in the Chairman's
     order: receiver's palm first, then the amount, then the
     sender's own palm authorises. The wallet gains a Biom Pay
     flow: choose a partner store, enter the amount, scan your
     own palm — a fourth strict-money site, added by the
     Chairman's explicit order (2026-11-25 10:47); it creates
     the same BIOM-PAY record, limits and points behaviour as
     the terminal payment it mirrors. Sync is ON by default:
     the endpoint is baked in and the app ships a
     registration-only bootstrap key whose ONLY server power
     is POST /api/devices — the device registers itself, then
     signs with its own credential exactly as v62; the legacy
     shared key is gone from the app entirely. Until the
     server's BOOTSTRAP_KEY env var is set, registration fails
     closed and the queue simply holds (honest status, no
     misleading key-rejected latch, nothing blocked). Matching
     is untouched: thresholds 0.32 / 0.5895, the model, fusion,
     the hand gate, the frame rule, the banking guard, flash,
     the v57 camera switching, the v58 manual gating, the v60
     wallet entry, the v61 envelope + CODEC FREEZE and the v62
     signing/CAS/tombstones/penalty regime all stand exactly
     as they were. The migration step is the identity (see
     biometrics.js).

     v65 (2026-11-25) is the TSG PALM ENGINE release (the
     Chairman's TSG-ONLY property directive, 2026-11-25 12:43;
     head + Seat 3 engine design, Seat 1 integration surface,
     Seat 2 licence/portability record). ONNX Runtime Web is
     REMOVED: the PalmNet model now runs on TwoSide Group's own
     inference engine (createTsgPalmEngine in biometrics.js),
     dedicated to this one network, reading the model from
     TSG's own TSGP container (program.json + weights parts).
     The container is a byte-exact repack of the same Round 3
     weights (per-tensor max diff 0.0) and the engine passed
     the parity gate against both ONNX Runtime references on
     the full bench EVAL protocol — 720 ROIs, 360 genuine +
     42,840 impostor scores, max embedding diff 1.3e-6, zero
     verdict differences at the 0.5895 bar — so the bar, the
     fusion, and every banked embedding stand exactly as they
     were; the embedding byte format is unchanged and NO
     migration beyond the identity step exists. Engine failure
     fails soft to EDCC-only with the reason stated, exactly
     as the old runtime's failures did. MediaPipe Hands still
     provides hand detection in this release (self-hosted,
     as v64 arranged); its TSG replacement is Stage 2 of the
     same programme and this build does not claim otherwise.
     The migration step is the identity (see biometrics.js).

     v66 (2026-11-25) is the DESIGN OVERHAUL release (House
     System v2; team record V66-DESIGN-RESEARCH-2026-11-25.md):
     presentation only. One blue token system replaces the
     teal/blue split, the shell adapts per form (bottom tab bar
     under 1024px, a 248px sidebar at or above it), wallet home
     gains a two-pane desktop composition, Activity becomes
     list–detail on desktop, the money flows present as centred
     sheets on desktop, enrolment splits on desktop, and the
     owner face runs at compact density. No flow, step order,
     bar, model pin, guard, strict-money site, encryption,
     signing or copy truth changes. The migration step is the
     identity (see biometrics.js).

     v67 (2026-11-26) is the PROTOTYPE release (the Chairman's
     approved design set, v67-mobile-design): the app opens on
     a role choice — Customer or Merchant. The customer face
     becomes registration-first, then a wallet home with
     exactly three actions (Add Money, Send Money, Payment —
     the existing flows untouched), an Inbox tab fed ONLY by
     real money events (add / send / payment / received,
     written on the success paths and nowhere else, persisted
     per profile in the meta store with unread state), and a
     Settings tab (switch account, create another account,
     use as Merchant, log out to the role choice). The
     merchant face lands on the terminal scanner and gains a
     Balance tab whose receipts and running balance are
     computed from the real BIOM-PAY records. The owner face
     and the whole live system stay intact behind the v63
     gates — the prototype simplifies the front, it deletes
     nothing. Scan speed programme for the Chairman's
     2-second bar: a deep pre-warm at boot (a second landmarks
     pass for the tracking branch and one dummy PalmNet
     embedding, both on dummy inputs, nothing recorded) and
     the two impostor maxima in the verify verdict now run
     concurrently — the same values, the same v49 judgement,
     computed in parallel instead of in sequence. No bar,
     model pin, guard, strict-money site, encryption,
     signing, sync or copy truth changes. The migration step
     is the identity (see biometrics.js).

     v68 (2026-11-26) is the DETECTOR DELIVERY release: the five
     MediaPipe binary runtime files could not travel through
     the text-only channel that ships this app, so on the live
     host they answered 404 and the hand detector could never
     run — every real scan ended at the v67 honest detector
     message (the Chairman's screenshot, 2026-11-26 05:11).
     The binaries now travel the way the PalmNet weights
     already do: base64 text parts under vendor/.../parts/,
     reassembled and SHA-256-verified in the browser against
     pins held in code (MpRuntime, below), and handed to
     MediaPipe as Blob URLs through locateFile — everything
     served from this origin, no CDN, no third-party hotlink.
     PalmProc construction now waits on that assembly; the
     v67 detector-health behaviour is unchanged (per-call
     health, honest end-state at three consecutive failures,
     no camera ever switches itself, a still-loading instance
     is never torn down). One CSP word changes, recorded
     plainly: connect-src gains blob: — the runtime fetches
     its files from the assembled Blob URLs, and Chromium
     refuses blob: fetches without it (proven in the v68
     rig). blob: names no network endpoint and its URLs are
     minted only by this origin's own scripts; the policy
     already carries blob: for worker-src, img-src and
     media-src, and the M-7 API endpoint pin is unchanged.
     No bar, model pin, guard, strict-money site,
     encryption, signing, sync or copy truth changes. The
     migration step is the identity (see biometrics.js).

     v69 (2026-11-26) carries two Chairman orders from his
     first live v68 scan session. (1) DELETE MY DATA in the
     customer Settings: one customer deletes THEIR OWN profile
     — palm bank and wallet — from this device, through the
     existing v62 tombstone machinery (tombstones queued and
     flushed BEFORE any local erase, exactly the Delete All
     Data order of operations, scoped to one person), behind
     the same typed-DELETE confirmation strength as the
     owner's wipe; other profiles on the device are untouched.
     (2) SCAN-VERDICT FRICTION fixes in the wallet money
     authorisation, from his report of one session cycling
     "unauthorised" → "antispoof" → "no hand" → recognised:
     the anti-spoof tracker is now fed ONLY by frames where a
     hand was actually read (a handless frame's whole-frame
     bezel/glare evidence could previously convict a scan —
     two such frames outranked everything else); detector
     failure is judged FIRST in the verify loop, before the
     spoof and liveness exits, so a detector that cannot run
     can no longer be overwritten by a later, less accurate
     state; detector-failed frames no longer burn the scan's
     frame cap; the static-liveness exit counts hand poses,
     not analysed frames; every wallet scan failure now names
     its cause's own next step (SCAN-GUIDANCE below); and a
     thin bank (B.palmBankThin — enrolled once, never
     strengthened) is offered the existing Strengthen flow
     from the failure sheet and once after enrolment. No bar,
     model pin, guard, strict-money rule, encryption,
     signing, sync or copy truth changes — the frozen rules
     are untouched; only the evidence the verdicts are
     allowed to rest on, and the order they are judged in,
     changed. The migration step is the identity (see
     biometrics.js).

     v74 (2026-11-26) is the ON-SCREEN SCAN TIMER release
     (Chairman's order, 2026-11-26: "add a timer so that I
     can understand how much time needed for the system to
     scan or detect registered palm or how much time needed
     for a registration"). Every scan surface — the wallet
     scan card (Add Money, Send Money identification and
     authorisation, Wallet Pay, quick verify, owner unlock),
     the merchant terminal, enrolment palm capture and the
     Add Angles / Strengthen capture — carries a live elapsed
     readout inside its scan pill: it starts on the scan tap
     (the v58 manual-scan moment analysis actually begins),
     ticks in tenths off performance.now(), and freezes at
     the verdict with the total stated ("Scanned in 1.8s" /
     "Captured in 1.8s"); where a success closes the wallet
     scan card, the same measured time rides the success
     message the flow already shows. The timer is display
     only — it reads no frame, touches no verdict and adds
     one textContent write per 100 ms tick outside the scan
     loop. No bar, model pin, guard, strict-money rule,
     encryption, signing, sync or copy truth changes. The
     migration step is a pure adoption (see biometrics.js).
     Scope extension (Chairman, 2026-11-26 19:40): the same
     measured duration is stamped on every scan's sync record
     (all kinds, via the sync engine's optional scanDurationMs
     dep and B.syncScanRecord's additive field) and shown on
     the dashboard — Scan Log Duration column, scans over the
     2.0 s bar flagged, and the person detail carrying the
     registration record (the profile record now also carries
     the person's phone, additively) plus their scan history
     with durations. A scan with no timer reading rides
     unmeasured — never estimated.

     v75 (2026-11-26) is the FLASH-FIX release (Chairman's
     reports the same evening: the old design still flashes
     under v74, repeatedly, and the boot splash itself can
     stick). The boot splash is now HELD until the boot chain
     has rendered the first coherent screen — v71 dropped it
     at app.js parse, so the un-routed static document (the
     wallet-locked page and skeleton cards) painted for the
     whole boot on every load, and update reloads repeated
     the paint. A 6 s watchdog guarantees the splash can
     never stick; the service worker times its shell fetch
     (3.5 s) and falls back to its cache, so app.js always
     arrives; the shell assets are version-stamped in
     index.html (?b=v75) so a document can never pull another
     build's assets out of the HTTP cache; the coherence
     reload and the service-worker update delivery now spend
     ONE shared boot-reload guard; and SW registration uses
     updateViaCache 'none'. No bar, model pin, guard,
     strict-money rule, encryption, signing, sync or copy
     truth changes. The migration step is a pure adoption
     (see biometrics.js).

     v81 (2026-11-27) is the SIMULATION / RESEARCH MODE release
     (the Chairman's own design, given the same day: instead of
     a staged capture chore, collect real scan photos from real
     use — "when they register and scan their palm, take the
     data from there"). The app gains an opt-in research mode:
     a bilingual consent notice (Bangla + English) shown before
     the first scan surface while the choice is undecided, OFF
     by default, decided in one tap and changeable in Settings.
     Only for users who explicitly agree does the scan pipeline
     keep a bounded copy (at most 3, downscaled) of the frames
     it itself consumed, tagged with the scan kind, the result
     and a device class, linked ONLY to an anonymous research
     ID generated on this device — never a name, phone number
     or Biom ID. Bundles ride the sync outbox as their own item
     type to the API's research endpoint, which refuses any
     bundle without the consent flag; they land in a research
     store kept separate from banks and scan records. Withdrawal
     in Settings stops collection at once and deletes queued
     bundles on device; frames already sent are deletable by
     research ID through the API's admin route. A user who
     declines gets exactly the v80 app: with consent off, not
     even a canvas copy is made. No bar, model pin, guard,
     strict-money rule, encryption, signing or copy truth
     changes. The migration step is a pure adoption (see
     biometrics.js).

     v82 (2026-11-27) is the PERFORMANCE release — ordered by
     the Chairman the same evening after his own phone timings
     on live v81 (enrolment 7.25 s; his Add Money scans
     1.67-1.77 s; a merchant-terminal scan 2,365 ms, all read
     back from the server's own scan records). Targets: the
     merchant scan under 2.0 s end to end, registration in
     the 3-4 s range — reached for by pipeline scheduling
     ONLY, never by weaker matching: no bar, model pin,
     guard, strict-money rule, codec, block-system or
     consent behaviour changes, and the palm bank is not
     thinned (cross-session drift is the system's dominant
     measured risk and bank quality is the defence). Three
     scheduling changes: (1) enrolment's burst analysis now
     runs CONCURRENTLY with the 900 ms burst recording — the
     same frames, the same analyses, in the same order,
     through the same chain with the same paint yields; only
     the start time moves (the first grab is also taken at
     once instead of one 55 ms interval late). (2) The
     terminal and Add Money scans start streaming as soon as
     the TARGET person is read (a new by-id DB.get through
     the same vault funnel); the full people list — consumed
     only by the verdict tail's impostor maxima — loads
     concurrently and is awaited there (opts.peopleReady), so
     the strict-money margin is still judged against every
     enrolled profile, and a people load that fails fails
     the scan closed exactly as the pre-stream load did.
     (3) The verdict tail reuses the winning frame's PalmNet
     embedding pair — computed during the stream for that
     exact ROI — instead of embedding the same ROI a second
     time for the neural impostor maximum; the scores are
     the same computation on the same embeddings. Timer-span
     note (corrected by the v83 board, 2026-11-28): for the
     gated surfaces (terminal + wallet money-auth) the timer
     starts when the warm gate settles; on an already-warm
     pipeline that is effectively the tap and the span is the
     v74 span unchanged; for a cold gated scan the warm wait
     is excluded, so cold durationMs is not directly
     comparable with pre-v83 cold records. The migration step
     is a pure adoption (see biometrics.js). */
  var APP_DATA_VERSION = 'v95';
  /* v103 (shell self-update): BUILD_STAMP is the RELEASE
     stamp — a different axis from APP_DATA_VERSION above.
     The data version stays 'v95' (stored-data migration is
     keyed to it and the frozen engine's migration table ends
     there); the release stamp moves EVERY release and is the
     build's true identity: it stamps the sync records the
     server stores (the API whitelists appVersion, 32 chars —
     until v103 every record claimed 'v95', so a server
     readout could never say which build a phone ran), it is
     the running side of the shell freshness probe below, and
     it must equal sw.js's BUILD and build.txt (pinned by
     tests/v103-shell-selfupdate.test.js). */
  var BUILD_STAMP = 'v128';
  /* ---------------- boot splash lifecycle (v71, rebuilt v75) ------
     index.html stamps its build in <meta name="biom-build"> and
     paints a neutral boot splash before any app code runs.

     v75 rebuild, from the Chairman's two reports of 2026-11-26
     (the old design still flashing under v74, and the splash
     itself sometimes sticking): the v71 lifecycle removed the
     splash HERE, at app.js parse — but nothing of the app has
     rendered at parse time. The static document underneath
     (top bar, full nav, the wallet-locked page with skeleton
     cards) then painted for the WHOLE boot chain — IndexedDB,
     vault, migration, first renders and the network sync that
     precede face/role routing — on every load, and the update
     reloads repeated that paint two or three times on upgrade
     loads. That un-routed shell is the "old design" flash.

     The v75 lifecycle:
     (1) The splash is HELD until the boot chain completes —
         dropBootSplash is called at the end of the boot chain
         (and on its error path), when the first coherent screen
         has actually rendered. Every reload in between repaints
         the splash, never a design.
     (2) A watchdog armed below, before anything that can stall,
         force-drops the splash after SPLASH_MAX_MS no matter
         what: if app.js is running at all, the splash can never
         stick. The delivery layer has its own bound (the
         service worker times its shell fetch and falls back to
         cache), so app.js itself always arrives.
     (3) Coherence: if the document that painted and the app.js
         that is running disagree about the build, the app does
         not run: the splash stays up and ONE cache-bypassing
         reload is forced through the boot-reload guard shared
         with the service-worker update delivery (bootReloadSpent,
         keyed by the newest build involved), so the two
         mechanisms can never stack into a second reload for the
         same upgrade; if the guard is already spent, the app
         runs rather than brick the device.
     SPLASH_MAX_MS = 6000: the rig measures boot-to-routed at
     ~2 s on a fast local network; a mid-range phone doing real
     API sync is allowed three times that. Beyond it the user
     gains nothing by waiting — the app underneath is already
     usable — while a splash that outlives it reads as a dead
     app. */
  var SPLASH_MAX_MS = 6000;
  var bootSplashEl = document.getElementById('bootSplash');
  function dropBootSplash() {
    if (bootSplashEl && bootSplashEl.parentNode) bootSplashEl.parentNode.removeChild(bootSplashEl);
    bootSplashEl = null;
    schedulePipelinePrewarm(); // v77: first screen is up — warm the pipeline on idle time
    scheduleShellSelfCheck(); // v103: first screen is up — the shell freshness probe runs on idle time
  }
  setTimeout(function () { dropBootSplash(); }, SPLASH_MAX_MS);
  /* v77: search boxes re-render a full list from IndexedDB on
     every keystroke — a guaranteed jank generator on a large
     registry. Debouncing collapses a typing burst into one
     render at the end of the burst; the render itself is
     unchanged. */
  function debounce(fn, ms) {
    var t = null;
    return function () {
      var self = this, args = arguments;
      if (t) clearTimeout(t);
      t = setTimeout(function () { t = null; fn.apply(self, args); }, ms);
    };
  }
  /* v77 (performance pass): every network wait in this app gets a
     bound. An unbounded fetch on a stalled connection is a hang
     the user cannot escape (the stuck-splash lesson, applied to
     every layer): sync, the payments rail, the model loaders and
     the build-coherence probe all ride this helper. Aborting a
     sync request mid-flight is safe — the sync engine's sequence
     discipline already treats a failed send as unsent and the
     server's SEQ_DESYNC recovery covers the rare case where the
     server consumed a sequence the client never saw confirmed. */
  function fetchWithTimeout(url, opts, ms) {
    if (typeof AbortController === 'undefined' || typeof fetch === 'undefined') return fetch(url, opts);
    var ctl = new AbortController();
    var timer = setTimeout(function () { try { ctl.abort(); } catch (e) {} }, ms || 20000);
    var o = {};
    if (opts) for (var k in opts) o[k] = opts[k];
    o.signal = ctl.signal;
    return fetch(url, o).then(function (r) { clearTimeout(timer); return r; }, function (e) { clearTimeout(timer); throw e; });
  }
  /* v77: the detector/model pre-warm (Pipeline.start) no longer
     fires synchronously during init, where its assembly decode
     and WASM load raced the boot chain and produced the long-task
     storm measured on the rig (27 long tasks, 4.5 s of blocking
     in the throttled boot profile). It is scheduled once the
     first coherent screen is up — from dropBootSplash — on idle
     time, and the first real interaction starts it immediately.
     Scan views still call Pipeline.enterScanView() as before, so
     a scan tapped before the idle slot pays the same awaited
     init it always did (PalmProc.ensureHands), never a hang. */
  var pipelinePrewarmScheduled = false;
  function schedulePipelinePrewarm() {
    if (pipelinePrewarmScheduled) return;
    /* v101 (Chairman's speed order, 2026-11-30 05:27; the
       sleep-window UI audit's lazy-load programme): the idle
       prewarm used to fire on EVERY boot, so a first-time user
       sitting on the greetings screen paid the full detector
       assembly — measured on the rig at 24,460,008 bytes of
       base64 parts fetched plus the PalmNet model, with the
       long-task storm the decode and hashing produce — before
       any scan intent existed. The warm-up now belongs to scan
       intent: every scan surface already kicks
       Pipeline.enterScanView() as it mounts (wallet, terminal,
       enrol, the shared scan card), so a cold user warms at the
       first surface that can actually scan. The boot prewarm
       survives only for a device whose role is already chosen —
       that boot routes straight to the picker or the terminal,
       where a scan is the next action, and the picker dwell is
       the warm window the v99 entry-speed work relies on. */
    var roleChosen = false;
    try { roleChosen = !!RoleMode.get(); } catch (e) { roleChosen = false; }
    if (!roleChosen) return;
    pipelinePrewarmScheduled = true;
    var run = function () { try { Pipeline.start(); } catch (e) {} };
    if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 2500 });
    else setTimeout(run, 1200);
    var kick = function () {
      window.removeEventListener('pointerdown', kick, true);
      window.removeEventListener('keydown', kick, true);
      run();
    };
    window.addEventListener('pointerdown', kick, true);
    window.addEventListener('keydown', kick, true);
  }
  function newestBuild(a, b) {
    if (!a) return b;
    if (!b) return a;
    return parseInt(a.slice(1), 10) >= parseInt(b.slice(1), 10) ? a : b;
  }
  function bootReloadSpent(targetBuild) {
    /* The ONE boot-reload guard (v75). Returns true when a boot
       reload for this target build has already been spent this
       session (or storage is unavailable — never reload blind).
       Shared by the coherence reload below and the service-
       worker update delivery, so an upgrade costs at most one
       boot reload per session. EVERY caller passes the CANONICAL
       key — the newest build involved in the upgrade
       (bootReloadKey, extended by the incoming SW build in the
       update delivery) — never a raw single stamp: keying one
       path by the old document stamp and another by the new
       build would spend two different keys for one upgrade and
       stack two reloads (Seat 1, v75 review). */
    var key = 'biomBootReload:' + targetBuild;
    try {
      if (sessionStorage.getItem(key)) return true;
      sessionStorage.setItem(key, '1');
      return false;
    } catch (e) { return true; }
  }
  var buildMetaEl = document.querySelector('meta[name="biom-build"]');
  var buildStamp = buildMetaEl ? buildMetaEl.getAttribute('content') : null;
  /* The canonical boot-reload key for this page: the newest
     build involved — the document's stamp or the running app,
     whichever is newer. Both reload mechanisms spend THIS key
     (the update delivery may extend it with the incoming SW
     build), so one upgrade can never spend twice. */
  var bootReloadKey = newestBuild(buildStamp, APP_DATA_VERSION);
  if (buildStamp && buildStamp !== APP_DATA_VERSION) {
    if (!bootReloadSpent(bootReloadKey)) {
      var cohSearch = location.search ? '&' + location.search.replace(/^\?/, '') : '';
      location.replace(location.pathname + '?_coh=' + Date.now() + cohSearch + location.hash);
      return;
    }
  }
  var DV_KEY = 'tsgbiom_data_version';
  var dataMigratedFrom = null;
  try {
    var storedDv = localStorage.getItem(DV_KEY);
    if (storedDv !== APP_DATA_VERSION) {
      var lsSnap = {};
      B.BIOM_DATA_STORES.forEach(function (s) {
        try { lsSnap[s] = JSON.parse(localStorage.getItem('tsgbiom_' + s) || '[]'); }
        catch (e) { lsSnap[s] = []; }
        if (!Array.isArray(lsSnap[s])) lsSnap[s] = [];
      });
      var lsMig = B.migrateBiomData(lsSnap, storedDv, APP_DATA_VERSION);
      /* v73 (Seat 1 F3): the version stamp advances ONLY when
         every changed store's write-back actually landed —
         mirroring the IDB path (migrateDbStores stamps only
         after its writes resolve). Before v73 a swallowed
         setItem failure (e.g. quota) still stamped, so that
         store's conversion was silently skipped forever. */
      var lsWriteOk = true;
      lsMig.changedStores.forEach(function (s) {
        // 'logs' rows are plain array entries in the localStorage
        // form, so a changed logs array writes back like any store.
        try { localStorage.setItem('tsgbiom_' + s, JSON.stringify(lsMig.snapshot[s])); } catch (e) { lsWriteOk = false; }
      });
      dataMigratedFrom = storedDv;
      if (lsWriteOk) { try { localStorage.setItem(DV_KEY, APP_DATA_VERSION); } catch (e) {} }
    }
  } catch (e) { dataMigratedFrom = null; }

  /* ---------------- Storage: IndexedDB with localStorage fallback -------- */
  var DB_OP_TIMEOUT_MS = 8000; // v49: bound on every IndexedDB request (see DB.put)
  var DB = {
    db: null, useLS: false,
    open: function () {
      var self = this;
      return new Promise(function (resolve) {
        if (!('indexedDB' in window)) { self.useLS = true; resolve(); return; }
        // v31: an open() that never settles (blocked by a pending
        // deletion or another instance) previously left db null with
        // useLS false, and the first save threw a raw null error.
        // Fall back to localStorage for the session on blocked, on
        // error, or after 2.5 s unsettled - the app stays fully
        // functional either way.
        var settled = false;
        var settle = function (useLS, db) {
          if (settled) { if (db) try { db.close(); } catch (e) {} return; }
          settled = true;
          if (db) self.db = db; else self.useLS = true;
          resolve();
        };
        var req;
        try { req = indexedDB.open('tsg-biom', 1); } catch (e) { settle(true); return; }
        req.onupgradeneeded = function () {
          var db = req.result;
          db.createObjectStore('people', { keyPath: 'id' });
          db.createObjectStore('logs', { keyPath: 'id', autoIncrement: true });
          db.createObjectStore('transactions', { keyPath: 'id' });
          db.createObjectStore('meta', { keyPath: 'key' });
        };
        req.onsuccess = function () { settle(false, req.result); };
        req.onerror = function () { settle(true); };
        req.onblocked = function () { settle(true); };
        setTimeout(function () { settle(true); }, 2500);
      });
    },
    lsGet: function (store) { try { return JSON.parse(localStorage.getItem('tsgbiom_' + store) || '[]'); } catch (e) { return []; } },
    lsSet: function (store, rows) { try { localStorage.setItem('tsgbiom_' + store, JSON.stringify(rows)); } catch (e) {} },
    /* v49 freeze-proofing: an IndexedDB request whose transaction
       wedges (a blocked versionchange in another tab, a storage
       fault) fires NEITHER onsuccess nor onerror — the promise
       below would never settle, and every flow waiting on it
       (boot's migration + first render, a wallet credit, the
       terminal verdict card) froze with it: the Chairman's
       2026-11-24 report, "the site stuck then nothing works".
       Every IDB request now runs under B.withTimeout: after
       DB_OP_TIMEOUT_MS the caller sees a rejection it already
       knows how to surface, instead of silence forever. The
       request itself is not cancelled — a late write of the same
       value may still land, which is harmless for these stores. */
    /* v61 (B1): the people store crosses the vault boundary
       here — the ONE funnel every people read/write in the app
       passes through, on both backends. put() seals a COPY of
       the row (the caller's in-memory person stays plaintext);
       all() opens the rows it returns. Both are pass-through
       when no vault key is available (fail-safe: the encoded
       form keeps working) and for every other store. The raw
       pair below keeps the exact v49-bounded bodies; the vault
       conversion pass uses them directly, because it must see
       the at-rest form the funnel exists to hide. */
    put: function (store, value) {
      var self = this;
      if (store !== 'people') return self._putRaw(store, value);
      return vaultEncryptRow(value).then(function (sealed) { return self._putRaw(store, sealed); });
    },
    all: function (store) {
      var self = this;
      if (store !== 'people') return self._allRaw(store);
      return self._allRaw(store).then(function (rows) { return vaultDecryptRows(rows); });
    },
    /* v82: ONE row by key, through the same vault funnel and
       the same timeout discipline as all() — the money scans
       read their target person this way and start streaming
       at once, instead of unsealing every bank on the device
       before the first frame (the full list still loads
       concurrently for the verdict tail; see opts.peopleReady
       in streamVerifyPalm). Resolves null when the row does
       not exist; rejects exactly where all() would. */
    get: function (store, id) {
      var self = this;
      if (store !== 'people') return self._getRaw(store, id);
      return self._getRaw(store, id).then(function (row) {
        if (!row) return null;
        return vaultDecryptRows([row]).then(function (rows) { return rows && rows[0] ? rows[0] : null; });
      });
    },
    _getRaw: function (store, id) {
      var self = this;
      if (this.useLS || !this.db) {
        var rows = this.lsGet(store);
        var found = rows.find(function (r) { return store === 'meta' ? r.key === id : r.id === id; });
        return Promise.resolve(found || null);
      }
      return B.withTimeout(new Promise(function (resolve, reject) {
        var req = self.db.transaction(store, 'readonly').objectStore(store).get(id);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { reject(req.error); };
      }), DB_OP_TIMEOUT_MS);
    },
    _putRaw: function (store, value) {
      var self = this;
      if (this.useLS || !this.db) {
        var rows = this.lsGet(store);
        if (store === 'meta') {
          var i = rows.findIndex(function (r) { return r.key === value.key; });
          if (i >= 0) rows[i] = value; else rows.push(value);
        } else if (value.id) {
          var j = rows.findIndex(function (r) { return r.id === value.id; });
          if (j >= 0) rows[j] = value; else rows.push(value);
        } else rows.push(value);
        this.lsSet(store, rows);
        return Promise.resolve(value);
      }
      return B.withTimeout(new Promise(function (resolve, reject) {
        var tx = self.db.transaction(store, 'readwrite');
        var req = tx.objectStore(store).put(value);
        req.onsuccess = function () { resolve(value); };
        req.onerror = function () { reject(req.error); };
      }), DB_OP_TIMEOUT_MS);
    },
    _allRaw: function (store) {
      var self = this;
      if (this.useLS || !this.db) return Promise.resolve(this.lsGet(store));
      return B.withTimeout(new Promise(function (resolve, reject) {
        var req = self.db.transaction(store, 'readonly').objectStore(store).getAll();
        req.onsuccess = function () { resolve(req.result || []); };
        req.onerror = function () { reject(req.error); };
      }), DB_OP_TIMEOUT_MS);
    },
    /* v62: remove ONE row by key (people/logs/transactions by
       id, meta by key) on whichever backend is live, under the
       same timeout discipline as put. Used by the sync pull:
       when the server says a bank was tombstoned on another
       device, this device removes its copy of that person.
       Removal is by key only — the row is never read, so a
       sealed bank needs no vault key to be removed. */
    remove: function (store, id) {
      var self = this;
      if (this.useLS || !this.db) {
        var rows = this.lsGet(store).filter(function (r) {
          return store === 'meta' ? r.key !== id : r.id !== id;
        });
        this.lsSet(store, rows);
        return Promise.resolve();
      }
      return B.withTimeout(new Promise(function (resolve, reject) {
        var tx = self.db.transaction(store, 'readwrite');
        var req = tx.objectStore(store).delete(id);
        req.onsuccess = function () { resolve(); };
        req.onerror = function () { reject(req.error); };
      }), DB_OP_TIMEOUT_MS);
    },
    getMeta: function (key, fallback) {
      return this.all('meta').then(function (rows) {
        var row = rows.find(function (r) { return r.key === key; });
        return row ? row.value : fallback;
      });
    },
    setMeta: function (key, value) { return this.put('meta', { key: key, value: value }); },
    nextSeq: function (key, base) {
      var self = this;
      return this.getMeta(key, base).then(function (v) {
        return self.setMeta(key, v + 1).then(function () { return v; });
      });
    },
    /* Delete All Data (v46): clear EVERY data store in BOTH
       backends — the localStorage snapshot keys are set to empty
       arrays (a valid empty store, never removed keys) and the
       IndexedDB object stores are cleared — so no copy of the
       registry survives in the inactive backend either. Used ONLY
       by the owner's confirmed Delete All Data action
       (wireWipeData); nothing in boot or migration calls this.
       If this session fell back to localStorage while an IndexedDB
       database still exists from an earlier session, a fresh
       connection is opened just to clear it, so a later healthy
       launch cannot resurrect the wiped registry. */
    clearAll: function () {
      var self = this;
      B.BIOM_DATA_STORES.forEach(function (s) { self.lsSet(s, []); });
      var clearIn = function (db, closeAfter) {
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction(B.BIOM_DATA_STORES, 'readwrite');
            B.BIOM_DATA_STORES.forEach(function (s) { tx.objectStore(s).clear(); });
            var done = function () { if (closeAfter) { try { db.close(); } catch (e) {} } resolve(); };
            tx.oncomplete = done;
            tx.onerror = done;
            tx.onabort = done;
          } catch (e) { if (closeAfter) { try { db.close(); } catch (e2) {} } resolve(); }
        });
      };
      if (this.db) return clearIn(this.db, false);
      if (!('indexedDB' in window)) return Promise.resolve();
      return new Promise(function (resolve) {
        var settled = false;
        var finish = function () { if (!settled) { settled = true; resolve(); } };
        var req;
        try { req = indexedDB.open('tsg-biom', 1); } catch (e) { finish(); return; }
        req.onsuccess = function () { clearIn(req.result, true).then(finish); };
        req.onerror = finish;
        req.onblocked = finish;
        setTimeout(finish, 2500);
      });
    }
  };

  /* IndexedDB-side data migration (v38, see the standing order at
     APP_DATA_VERSION): runs once per data version, right after
     DB.open(), under its own stamp ('tsgbiom_db_version') so a
     launch interrupted between the localStorage migration and this
     one retries here instead of skipping. Loads the four stores,
     runs the same B.migrateBiomData chain, and writes back ONLY the
     stores the migration changed. 'logs' is never written back from
     here: its IndexedDB store uses autoIncrement keys that getAll()
     does not return, so putting rows back would duplicate them —
     a future step that must change log rows needs a dedicated
     clear-and-rewrite path, not this hook. When DB fell back to
     localStorage for the session this re-runs over the snapshot the
     startup block already migrated; the chain is idempotent, so it
     changes nothing and writes nothing. Resolves true when it ran. */
  var DBV_KEY = 'tsgbiom_db_version';
  function migrateDbStores() {
    var stamped = null;
    try { stamped = localStorage.getItem(DBV_KEY); } catch (e) {}
    if (stamped === APP_DATA_VERSION && !dataMigratedFrom) return Promise.resolve(false);
    return Promise.all(B.BIOM_DATA_STORES.map(function (s) { return DB.all(s); })).then(function (rows) {
      var snap = {};
      B.BIOM_DATA_STORES.forEach(function (s, i) { snap[s] = rows[i]; });
      var mig = B.migrateBiomData(snap, stamped || dataMigratedFrom, APP_DATA_VERSION);
      var writes = mig.changedStores.filter(function (s) { return s !== 'logs'; }).map(function (s) {
        return Promise.all(mig.snapshot[s].map(function (row) { return DB.put(s, row); }));
      });
      return Promise.all(writes).then(function () {
        try { localStorage.setItem(DBV_KEY, APP_DATA_VERSION); } catch (e) {}
        return true;
      });
    }).catch(function () { return false; });
  }

  /* ---------------- Scan Sync (v56) ----------------------------------
     The Chairman's order 2026-11-24 22:20: "make a connection to
     u whenever i scan palm it will be seen by u" — every scan on
     this device becomes visible on his own TSG Biom API (his
     Vercel, TSG's code, a private data repo behind it), so real
     palms and real results can be reviewed off-device.

     Design rules, all pinned by tests/v56-sync.test.js:
     - DEFAULT OFF. With sync off or unconfigured there are ZERO
       network calls and ZERO behaviour change — the app is v55
       exactly. noteScan/noteProfile return before touching the
       queue when the gate is closed.
     - Matching never waits on the network: enrol/verify/money
       paths call note* fire-and-forget; the flush runs in the
       background (on boot, debounced after each enqueue, and on
       the Sync now button) and removes an item only on a 2xx.
       A failure leaves the queue intact for the next attempt.
     - A 401 (key rejected) latches: the status line says so and
       no further attempt is made until the settings are saved
       again — no retry storm against a wrong key.
     - Records are built by B.syncScanRecord / B.syncProfileRecord
       from the SAME measured values the Logs entry / Field Test
       record of the event carries, in the same closure that
       writes the log (the v53 card<->log equality discipline).
     - Templates only, never images. The device key lives ONLY
       in the device localStorage prefs below — never in a synced
       record, never in a log.
     - Delete All Data sends NO delete-all record: the outbox is
       a meta row, so DB.clearAll erases it with everything else,
       and wireWipeData also clears the sync prefs and resets
       this engine — a queued record would be wiped unsent
       anyway, so the wipe stays exactly the v46 wipe.

     v62 rewrites the trust side of this engine (Phase B items
     B2–B5 + B7; the queueing discipline above is unchanged and
     still pinned by tests/v56-sync.test.js, whose rig drives
     this factory WITHOUT the new deps — every v62 dep is
     optional and defaults to the v56 behaviour):
     - Per-device credential (B2): when the prefs carry no
       device credential but do carry the shared key, the first
       flush registers this device once (POST /api/devices) and
       stores the returned credential; from then on the shared
       key is never sent again. Devices still on v61 keep using
       the shared key — the server accepts it as a bootstrap
       credential, so the rollout bricks nobody.
     - Signing + replay defence (B4): with a credential and a
       signRequest dep, every write carries x-device-id /
       x-device-seq / x-device-sig (HMAC over the canonical
       request, lib/canonical.js on the server, the SYNC-SIGNER
       block below here). The sequence is committed locally
       only when the server answers past authentication, so a
       lost network request burns nothing; a server desync
       answer triggers ONE automatic re-registration (a fresh
       credential, sequence restarts) before the engine latches
       the honest "needs re-registering" state.
     - Compare-and-swap banks (B3): with the versions deps
       wired, profile and tombstone bodies gain baseVersion at
       SEND time (queued items stay byte-identical to v61) and
       the acknowledged version is stored per Biom ID. A 409
       drops the stale item, adopts the server's version and
       surfaces "Bank changed on another device" — a stale
       device can no longer overwrite a newer bank.
     - Tombstones + pull (B7): queueTombstones (the wipe) posts
       {deleted:true} per bank; pull() reads the summary
       endpoint and applies server tombstones newer than the
       version this device knows, removing the local copy.
       Delete All Data is now true for the whole system — see
       wireWipeData for the exact flow and its honest fallbacks.
     - Server penalties, surfaced honestly: a 403 latches
       "revoked" (the blacklist) — EXCEPT a 403 carrying
       blocked:true (v78), which is an ACCOUNT block, not a
       device revocation: the refused item is dropped, the
       flush continues for everyone else, and a separate
       "blocked" latch engages only for this device's own
       Biom ID (the ownBiomId dep; the pull learns and clears
       it from the person's own summary row too) — and EXCEPT
       the profile ownership refusal (v99, Chairman's order
       2026-11-30): a 403 whose body is {error:'bank belongs
       to another device'} latches "bankOwnedElsewhere", its
       own state with its own words, NEVER "revoked"; the
       outbox halts on it exactly as on a revocation, until
       the refusal is resolved. A 429 backs
       off honouring Retry-After and never latches, and the settings card's
       Test connection button reads /api/devices/me and says in
       plain words what the server answered. */
  /* SYNC-ENGINE-BEGIN — createBiomSync is a pure factory over its
     deps (no DOM, no globals beyond Date/JSON/setTimeout) so the
     test suite can extract and drive it with stub deps. */
  function createBiomSync(deps) {
    var queue = null;        // null until the outbox has loaded
    var loadPromise = null;
    var saveChain = Promise.resolve();
    /* P7 (reliability round, 2026-12-01): while a flush runs,
       items rotated aside for the pass (parked items, blocked-
       deferred tombstones) live in runFlush-local lists, OUTSIDE
       queue. persist() must still see them — a snapshot taken
       mid-flush otherwise omits them, and an app kill before the
       end-of-flush re-queue loses them from the persisted outbox
       permanently (chaos rig S2: the parked profile emit vanished
       after a mid-flush kill; a deferred tombstone lost the same
       way would silently un-complete a Delete All wipe).
       deferredLive points at the running flush's two lists;
       persistError carries a failed local save to state(), where
       the owner surface can show it — a storage write failure
       must never be silent. */
    var deferredLive = null; // { parked: [], tombstones: [] } during runFlush
    var persistError = null;
    function restoreDeferred() {
      if (!deferredLive) return;
      if (queue) {
        for (var ri = 0; ri < deferredLive.tombstones.length; ri++) queue.push(deferredLive.tombstones[ri]);
        for (var rj = 0; rj < deferredLive.parked.length; rj++) queue.push(deferredLive.parked[rj]);
        /* v116: assign items rotated aside by the flush loop
           re-join the same way. */
        var assignsList = deferredLive.assigns || [];
        for (var rk = 0; rk < assignsList.length; rk++) queue.push(assignsList[rk]);
      }
      deferredLive = null;
    }
    function visibleQueue() {
      var v = queue ? queue.slice() : [];
      if (deferredLive) v = v.concat(deferredLive.parked, deferredLive.tombstones, deferredLive.assigns || []);
      return v;
    }
    var flushing = false;
    var keyRejected = false;
    var revoked = false;     // v62: the server has revoked (blacklisted) this device
    /* v99 (Chairman's order, 2026-11-30 00:07): the profile
       ownership refusal is its OWN latch, never "revoked". The
       API answers a profile write for a bank owned by another
       device with a plain 403 {error:'bank belongs to another
       device'} — until now every plain 403 latched "device
       revoked", so a re-registration over a tombstoned bank
       (his 2026-11-29 23:50 registration reusing TSG-BIO-2841)
       showed "This device was revoked" and stopped sync even
       though no device had been revoked. The latch behaves
       exactly like revoked (the outbox halts until the refusal
       is resolved) — only the classification and the words
       differ, and the revoked wording is now reachable ONLY
       from a genuine server revocation. */
    var bankOwnedElsewhere = false;
    function isOwnershipRefusal(body) { return !!(body && body.error === 'bank belongs to another device'); }
    var blocked = false;     // v78: the server has blocked this device's OWN account (its Biom ID is blockedBiomId)
    var blockedBiomId = '';
    /* v89: the block's story for the OWN account — reason, time and
       who blocked — learned from the pull rows (the API's lean
       summary carries them while the block stands, per the
       Chairman's 2026-11-28 ruling: the blocked person's own
       wallet must show WHY). Null when the server sent none. */
    var blockedReason = null;
    var blockedTs = null;
    var blockedBy = null;
    var seqDesync = false;   // v62: signing sequence out of step and re-registration failed
    var lastSyncTs = 0;
    var lastError = '';
    var flushTimer = null;
    var retryTimer = null;
    /* v88 (Phase 4 — instant sync): retry bookkeeping for the
       REAL backoff loop. retryAttempt counts consecutive failed
       flushes since the last item the server accepted; the delay
       for the next attempt is min(5 * 2^attempt, 300) seconds.
       retryDelaySec is the delay of the currently scheduled
       retry (0 when none is scheduled) and is exposed in state()
       so the promise "will retry" is inspectable, not a slogan.
       flushAgain coalesces records created while a flush is
       already running: the running flush re-runs once at its end
       instead of those records waiting for an unrelated event. */
    var retryAttempt = 0;
    var retryDelaySec = 0;
    var flushAgain = false;
    var versions = null;     // v62: biomId -> last server-acknowledged bank version
    var versionsPromise = null;
    var bootstrapping = null;
    var tombstonedIds = {};  // v62: biomIds this engine knows are tombstoned server-side
    var tombstonesPromise = null; // v100: the persisted load of tombstonedIds (Part 6a)
    var tombstonesLoaded = false;
    var reemit409 = {};      // v100: biomIds whose bank was already re-emitted once after a 409 adoption (Part 6a)
    /* v79: biomId -> true for accounts this device knows are
       blocked — OTHER people's, learned from pull summary rows
       and from blocked flush refusals, persisted through the
       optional loadBlockedIds/saveBlockedIds deps (in-memory
       only when the wiring provides none, the v62 optional-dep
       discipline). The v78 latch above is this device's OWN
       account state; this set is what lets a merchant terminal
       answer a blocked customer's scan with the blocked verdict
       immediately, before any payment is attempted. Server
       truth wins both ways: a pull row without the flag clears
       the entry again (an unblock reaches terminals here). */
    var blockedIds = null;
    var blockedIdsPromise = null;
    /* v116 (RESET EPOCH — the Chairman's master-reset
       propagation, 2026-12-01): the server carries a global
       reset epoch; every DEVELOPMENT master reset bumps it.
       resetEpochLocal is this device's knowledge of it,
       persisted through the optional loadEpoch/saveEpoch deps
       (the versions-map pattern; null until first loaded).
       epochStale latches the moment a server contact reports
       an epoch NEWER than the local one while this device
       holds local data (or any previously adopted epoch):
       from that moment the flush refuses to run — the local
       data belongs to a wiped world and its credential is
       already dead server-side — and deps.onEpochReset fires
       so the wiring wipes every local store and lands on the
       fresh registration flow. A brand-new device (no local
       data, no epoch ever adopted) adopts the server's epoch
       silently: there is nothing to wipe. Teachers: the pull
       body, /me reads (heal + test), profile write acks, the
       assign ack and the presence heartbeat — whichever
       contact comes first. */
    var resetEpochLocal = null;
    var epochPromise = null;
    var epochStale = false;
    var epochNotified = false;
    function ensureEpoch() {
      if (resetEpochLocal !== null) return Promise.resolve(resetEpochLocal);
      if (!deps.loadEpoch) { resetEpochLocal = 0; return Promise.resolve(0); }
      if (!epochPromise) {
        epochPromise = Promise.resolve().then(function () { return deps.loadEpoch(); })
          .then(function (v) { resetEpochLocal = (typeof v === 'number' && isFinite(v) && v > 0) ? Math.floor(v) : 0; return resetEpochLocal; })
          .catch(function () { resetEpochLocal = 0; return 0; });
      }
      return epochPromise;
    }
    function persistEpoch() {
      if (!deps.saveEpoch || resetEpochLocal === null) return;
      try { deps.saveEpoch(resetEpochLocal); } catch (e) {}
    }
    function learnEpoch(serverEpoch) {
      if (typeof serverEpoch !== 'number' || !isFinite(serverEpoch) || serverEpoch < 0) return;
      var se = Math.floor(serverEpoch);
      ensureEpoch().then(function (local) {
        if (se <= local) return;
        var hasData = false;
        try { hasData = !!(deps.hasLocalData && deps.hasLocalData()); } catch (e) { hasData = false; }
        if (!hasData && local === 0) {
          /* First contact ever on an empty device: adopt. */
          resetEpochLocal = se; persistEpoch(); return;
        }
        epochStale = true;
        if (!epochNotified) {
          epochNotified = true;
          if (deps.onEpochReset) { try { deps.onEpochReset(se); } catch (e) {} }
        }
        deps.onStatus();
      }).catch(function () {});
    }
    /* v116: after the wiring has wiped for a reset, the fresh
       world adopts the epoch that caused it — the new local
       state starts level with the server instead of wiping
       again on the next contact. */
    function adoptEpoch(v) {
      if (typeof v === 'number' && isFinite(v) && v >= 0) resetEpochLocal = Math.floor(v);
      else if (resetEpochLocal === null) resetEpochLocal = 0;
      epochStale = false;
      epochNotified = false;
      persistEpoch();
    }
    function ensureBlockedIds() {
      if (blockedIds !== null) return Promise.resolve(blockedIds);
      if (!deps.loadBlockedIds) { blockedIds = {}; return Promise.resolve(blockedIds); }
      if (!blockedIdsPromise) {
        blockedIdsPromise = Promise.resolve().then(function () { return deps.loadBlockedIds(); })
          .then(function (m) { blockedIds = m && typeof m === 'object' && !Array.isArray(m) ? m : {}; return blockedIds; })
          .catch(function () {
            /* A failed load must not fail the set open for the
               whole session (seat review): this call resolves
               with whatever is held, blockedIds stays null and
               the cached promise is dropped, so the next ensure
               (every flush runs one) retries the persisted set. */
            blockedIdsPromise = null;
            return blockedIds || {};
          });
      }
      return blockedIdsPromise;
    }
    function persistBlockedIds() {
      if (!deps.saveBlockedIds || !blockedIds) return;
      try { deps.saveBlockedIds(JSON.parse(JSON.stringify(blockedIds))); } catch (e) {}
    }
    function learnBlocked(biomId, isNowBlocked) {
      if (!biomId) return;
      ensureBlockedIds().then(function () {
        /* v89: an entry may now be an info object ({r,t,b}) learned
           from a pull row — a bare 403 learn (no story available)
           must never downgrade it to a plain true. */
        if (isNowBlocked && !blockedIds[biomId]) { blockedIds[biomId] = true; persistBlockedIds(); }
        else if (!isNowBlocked && blockedIds[biomId]) { delete blockedIds[biomId]; persistBlockedIds(); }
      }).catch(function () {});
    }
    function isBlocked(biomId) {
      /* v89: truthy — legacy entries are `true`, v89 entries may be
         an info object carrying the block's story. */
      return !!(blockedIds && biomId && blockedIds[biomId]);
    }
    /* v89: the block's story for any ID this device knows about —
       { reason, ts, by } with nulls where the server sent nothing,
       or null when the ID is not blocked. The own-account latch is
       consulted for the device's own ID (its story is freshest). */
    function blockedInfo(biomId) {
      if (!biomId) return null;
      if (blocked && blockedBiomId === biomId) {
        return { reason: blockedReason, ts: blockedTs, by: blockedBy };
      }
      var e = blockedIds ? blockedIds[biomId] : null;
      if (!e) return null;
      if (e === true) return { reason: null, ts: null, by: null };
      return {
        reason: typeof e.r === 'string' ? e.r : null,
        ts: typeof e.t === 'number' ? e.t : null,
        by: e.b === 'system' || e.b === 'chairman' ? e.b : null
      };
    }

    function prefs() { return deps.getPrefs(); }
    /* v106 (Item 3): the device's self-reported class from the
       optional deviceKind dep (the wiring classifies the
       browser's own user-agent + touch/pointer/screen hints).
       A closed enum; anything else is no stamp at all. */
    function deviceKindOf() {
      if (typeof deps.deviceKind !== 'function') return null;
      try {
        var k = deps.deviceKind();
        return (k === 'phone' || k === 'tablet' || k === 'desktop') ? k : null;
      } catch (e) { return null; }
    }
    function hasCred(p) { return !!(p.deviceKey || (p.deviceId && p.deviceSecret)); }
    function configured() { var p = prefs(); return !!(p.endpoint && hasCred(p)); }
    function active() { var p = prefs(); return !!(p.on && p.endpoint && hasCred(p)); }
    function credentialed(p) { return !!(p.deviceId && p.deviceSecret); }

    function ensureLoaded() {
      if (queue !== null) return Promise.resolve(queue);
      if (!loadPromise) {
        loadPromise = deps.loadOutbox().then(function (items) {
          queue = Array.isArray(items) ? items.slice() : [];
          return queue;
        }).catch(function () { queue = []; return queue; });
      }
      return loadPromise;
    }
    function persist() {
      /* P7: the snapshot is the VISIBLE queue — items a running
         flush rotated aside (deferredLive) are part of the
         outbox truth and are written with it, so no mid-flush
         snapshot can omit them. A failed save is recorded in
         persistError and surfaced by state()/statusText()
         instead of being swallowed: while it stands, the
         in-memory queue and the persisted queue may differ,
         and the owner must be able to see that. */
      var snap = visibleQueue();
      saveChain = saveChain.then(function () { return deps.saveOutbox(snap); }).then(function () {
        persistError = null;
      }, function () {
        persistError = 'local storage write failed — records are held in memory only and could be lost if the app is closed';
      });
      return saveChain;
    }
    /* v88 (Phase 4): scheduleFlush IS the instant-sync trigger.
       Pre-v88 it set a 900 ms debounce timer — a record created
       in that window waited, and if the app was killed inside
       the window nothing ever re-fired. Now a flush attempt
       starts AT RECORD CREATION: requestFlush() calls flush()
       synchronously from the enqueue path (the enqueue itself
       already ran inside ensureLoaded, so the queue is loaded).
       A burst created in the same tick coalesces for free: the
       first call starts the flush, later calls set flushAgain,
       and the running flush's FIFO loop already sees every item
       queued while it runs — plus one explicit re-run at the
       end for anything queued in the final microtask window.
       No further user or app event is needed for the attempt. */
    function scheduleFlush() { requestFlush(); }
    function requestFlush() {
      if (flushing) { flushAgain = true; return; }
      flush();
    }
    function scheduleRetry(seconds) {
      if (retryTimer) return;
      var wait = typeof seconds === 'number' && isFinite(seconds) && seconds > 0 ? Math.min(seconds, 300) : 30;
      retryDelaySec = wait;
      retryTimer = setTimeout(function () { retryTimer = null; retryDelaySec = 0; flush(); }, wait * 1000);
    }
    /* v88: the real retry the pre-v88 status text promised and
       never scheduled. A generic network failure or an
       unexpected server answer now schedules the next attempt
       with exponential backoff (5 s, 10 s, 20 s, … capped at
       300 s) and the loop runs until the queue drains or a
       latch (key rejected / revoked / sequence desync) stops
       it — those latches are configuration faults a timer
       cannot fix, and they surface via indicator() instead.
       The 429 and not-registered paths keep their own
       server-directed delays and do not consume backoff steps. */
    function scheduleBackoff() {
      /* v110: bankOwnedElsewhere no longer suppresses the
         backoff ladder — an ownership refusal now PARKS its
         profile item (see the 403 branch in runFlush) instead
         of latching the flush, so records queued behind it
         still owe the v88 retry promise. The parked-only
         queue cannot spin the ladder: runFlush's tail arms
         backoff only for unparked work or pending emits. */
      if (keyRejected || revoked || seqDesync) return;
      var delay = Math.min(5 * Math.pow(2, retryAttempt), 300);
      retryAttempt++;
      scheduleRetry(delay);
    }
    function fillRecord(core, ts) {
      var p = prefs();
      var rec = { id: deps.uuid(), ts: ts, deviceLabel: p.label || '', modelId: deps.modelId, appVersion: deps.appVersion };
      /* v106 (Item 3): the device class rides every sync record
         beside the label — the label is a free-text name from
         issuance day and cannot state the physical device (the
         Chairman's LAPTOP browser carries the label 'Chairman
         phone'); the kind is the browser's self-report. */
      var dk = deviceKindOf();
      if (dk) rec.deviceKind = dk;
      /* v108: the credential this record was CAPTURED under.
         The server stamps writerDeviceId at delivery from the
         authenticated signer, so a record noted under one
         credential but delivered after a credential change
         used to be silently re-attributed to the new one (the
         Chairman's laptop, 2026-11-30 17:16-17:17: two scans
         captured under his laptop credential were delivered
         under a credential minted mid-session and the backend
         showed a different identity with no explanation).
         The capture identity is frozen here, at note time;
         the server keeps it beside the delivery stamp, so the
         two are never confused again. Absent when the device
         holds no credential yet — pre-v108 records stay
         byte-identical. */
      if (p.deviceId) rec.capturedUnderDeviceId = p.deviceId;
      Object.keys(core).forEach(function (k) { rec[k] = core[k]; });
      return rec;
    }
    /* v111: the capture-quality summary's wire shape — the
       same app-side-extra pattern as the spoof aggregate
       below (the frozen record has no quality field).
       Strictly shaped: two consistent frame counters and
       optional palm-light readings in [0,255]; anything
       else is dropped. It lives here, beside spoofShapeOf
       inside the sync factory, because noteScan is its
       only caller. The server shapes it again on arrival. */
    function qualityShapeOf(q) {
      if (!q || typeof q !== 'object') return null;
      var hf = q.handFrames, jf = q.judgeableFrames;
      if (typeof hf !== 'number' || !isFinite(hf) || hf < 0) return null;
      if (typeof jf !== 'number' || !isFinite(jf) || jf < 0 || jf > hf) return null;
      var out = { handFrames: Math.min(100000, Math.floor(hf)), judgeableFrames: Math.min(100000, Math.floor(jf)) };
      if (typeof q.bestPalmMean === 'number' && isFinite(q.bestPalmMean) && q.bestPalmMean >= 0 && q.bestPalmMean <= 255) out.bestPalmMean = Math.round(q.bestPalmMean * 10) / 10;
      if (typeof q.worstPalmMean === 'number' && isFinite(q.worstPalmMean) && q.worstPalmMean >= 0 && q.worstPalmMean <= 255) out.worstPalmMean = Math.round(q.worstPalmMean * 10) / 10;
      if (typeof q.bestPalmSharp === 'number' && isFinite(q.bestPalmSharp) && q.bestPalmSharp >= 0 && q.bestPalmSharp <= 1000000) out.bestPalmSharp = Math.round(q.bestPalmSharp * 10) / 10;
      return out;
    }
    /* v110: the spoof aggregate's wire shape. The frozen
       engine record (B.syncScanRecord) has no spoof field, so
       the aggregate rides as an app-side extra stamped here —
       the fillRecord precedent (capturedUnderDeviceId,
       deviceKind). Strictly shaped: a score in [0,1], up to
       eight short reason strings, bounded frame counters and
       a closed light-tag enum; anything else is dropped, never
       guessed at. The server shapes it again on arrival
       (records.js), so a malformed aggregate can never reach
       the stored record — and the scan record itself is never
       refused over its diagnostics. */
    function spoofShapeOf(sp) {
      if (!sp || typeof sp !== 'object') return null;
      var score = sp.score;
      if (typeof score !== 'number' || !isFinite(score) || score < 0 || score > 1) return null;
      var out = { score: Math.round(score * 10000) / 10000, reasons: [] };
      if (Array.isArray(sp.reasons)) {
        for (var i = 0; i < sp.reasons.length && out.reasons.length < 8; i++) {
          if (typeof sp.reasons[i] === 'string' && sp.reasons[i]) out.reasons.push(sp.reasons[i].slice(0, 80));
        }
      }
      var fc = sp.framesChecked, ff = sp.framesFlagged;
      if (typeof fc === 'number' && isFinite(fc) && fc >= 0) out.framesChecked = Math.min(100000, Math.floor(fc));
      if (typeof ff === 'number' && isFinite(ff) && ff >= 0) out.framesFlagged = Math.min(100000, Math.floor(ff));
      if (sp.lightTag === 'bright' || sp.lightTag === 'indoor' || sp.lightTag === 'dim') out.lightTag = sp.lightTag;
      return out;
    }
    function noteScan(fields) {
      if (!active()) return false;
      /* v74: stamp the record with the scan's real measured
         duration when the wiring supplies it (the optional
         scanDurationMs dep — rigs without it keep the pre-v74
         record shape, the v62 optional-dep discipline). The
         caller's own durationMs always wins; a scan with no
         timer reading rides unmeasured, never estimated. */
      if (fields && fields.durationMs === undefined && typeof deps.scanDurationMs === 'function') {
        try {
          var measured = deps.scanDurationMs(fields.kind);
          if (typeof measured === 'number' && isFinite(measured) && measured >= 0) {
            fields = Object.assign({}, fields, { durationMs: measured });
          }
        } catch (e) {}
      }
      var core = deps.B.syncScanRecord(fields);
      if (!core) return false;
      var rec = fillRecord(core, fields && typeof fields.ts === 'number' ? fields.ts : deps.now());
      /* v110: a spoof outcome's aggregate rides the record
         (see spoofShapeOf) — a future liveness ruling (the L1
         glare question) must be evidence-based, and tonight's
         false-spoof on the Chairman's own palm reached the
         server with no signals at all. */
      var spoofWire = spoofShapeOf(fields && fields.spoof);
      if (spoofWire) rec.spoof = spoofWire;
      /* v111: a quality refusal's capture-quality summary rides
         its record the same way — shaped here, shaped again on
         the server; the field light evidence (how dark the palm
         actually was) is what the next diagnosis runs on. */
      var qualityWire = qualityShapeOf(fields && fields.quality);
      if (qualityWire) rec.quality = qualityWire;
      /* v118: a duress money-auth rides its record as an
         app-side extra, exactly like spoof/quality above —
         the frozen engine record has no duress field, and the
         server shapes it again on arrival (records.js). Rides
         only when exactly true, so every other scan record
         stays byte-identical. */
      if (fields && fields.duress === true) rec.duress = true;
      if (scanTrackCapture) { var tc = scanTrackCapture; scanTrackCapture = null; try { tc(rec); } catch (e) {} }
      ensureLoaded().then(function () {
        queue.push({ type: 'scan', record: rec });
        persist();
        scheduleFlush();
      });
      return true;
    }
    /* v118: noteScanTracked — noteScan, plus a promise for the
       record's LANDING. Recovery's claim step must hand the
       server the id of the identify scan that actually landed
       (the claim handler looks the record up by id and checks
       its evidence), and that id is minted inside fillRecord,
       where an ordinary caller cannot see it. This variant
       captures the record noteScan mints, registers a landing
       waiter for its id (settled by dropItem as the item
       leaves the queue), and drives a flush. It resolves with
       the record id once the scan has landed, and with null
       when the note was refused locally, the item was dropped
       or refused, or two minutes pass without a landing — the
       claim then simply cannot proceed, and recovery says so.
       noteScan itself is untouched: every existing caller
       keeps its exact behaviour and return value. */
    var scanTrackCapture = null;
    var scanLandingWaiters = {};
    function settleScanWaiter(id, landed) {
      var ws = scanLandingWaiters[id];
      if (!ws) return;
      delete scanLandingWaiters[id];
      ws.forEach(function (fn) { try { fn(landed); } catch (e) {} });
    }
    function noteScanTracked(fields) {
      return new Promise(function (resolve) {
        var settled = false;
        var done = function (v) { if (!settled) { settled = true; resolve(v); } };
        var captured = null;
        scanTrackCapture = function (rec) { captured = rec; };
        var ok = false;
        try { ok = noteScan(fields); } catch (e) { ok = false; }
        scanTrackCapture = null;
        if (!ok || !captured || typeof captured.id !== 'string') { done(null); return; }
        var id = captured.id;
        (scanLandingWaiters[id] = scanLandingWaiters[id] || []).push(function (landed) { done(landed ? id : null); });
        setTimeout(function () { settleScanWaiter(id, false); }, 120000);
        flush();
      });
    }
    /* v118: the profile core gains the duress bank and the
       limits mirror. syncProfileRecord is frozen engine code
       and cannot carry them, so they are shaped HERE, at the
       one point every emit passes through (noteProfile and
       the assign core builder both call this). Additive
       discipline: the duress lists ride only when the person
       carries a duress bank holding template strings; the
       limits mirror rides only when the person carries a
       limits object (every profile this app creates does),
       shaped { perTx, daily } with number-or-null per field —
       the exact shape the API's shapeProfile whitelists. A
       person with neither emits a byte-identical core. The
       duress strings here are the person's in-memory
       (unsealed) templates; the seal path
       (deps.encryptProfileCore) seals them together with the
       main bank before anything is queued. */
    function coreMoneyOrNull(v) { return typeof v === 'number' && isFinite(v) ? Math.round(v * 100) / 100 : null; }
    function augmentProfileCore(core, person) {
      if (!core || !person || typeof person !== 'object') return core;
      var db = person.duressBank;
      if (db && typeof db === 'object') {
        var dc = Array.isArray(db.edccCodes) ? db.edccCodes.filter(function (s) { return typeof s === 'string' && !!s; }) : [];
        var dn = Array.isArray(db.neuralEmbeddings) ? db.neuralEmbeddings.filter(function (s) { return typeof s === 'string' && !!s; }) : [];
        if (dc.length || dn.length) { core.duressEdccCodes = dc; core.duressNeuralEmbeddings = dn; }
      }
      if (person.limits && typeof person.limits === 'object') {
        core.limits = { perTx: coreMoneyOrNull(person.limits.perTx), daily: coreMoneyOrNull(person.limits.daily) };
      }
      return core;
    }
    var profileNoteSeq = 0;
    var profilePushedSeq = {};
    /* v105: profile emits that could not be sealed YET. The
       seal is the one gate the profile path has and the scan
       path does not: the wiring resolves null while the vault
       is not ready, and a WebCrypto failure rejects. Before
       v105 either outcome silently ate the emit — the queue
       push lived inside sealing.then(pushNow) under a
       swallowing catch, and the only recovery was "the next
       bank change re-emits", which for a fresh enrolment is
       the one change that never comes in-session (the
       Chairman's 2026-11-30 13:52 enrolment: the enrol and
       topup scan records committed at 13:52:33 / 13:52:54,
       zero profile POSTs were ever attempted, and TSG-BIO-2841
       stayed the 25 Nov tombstone; the same gate ate the
       emits the v100 409 re-emit and the v102 reconcile tried
       to make through this same function). A pending emit
       holds the UNSEALED core in memory only — never
       persisted, never queued, never sent — and is retried at
       every flush start and flush end and on the backoff
       ladder until it seals and queues, or a newer note for
       the same Biom ID supersedes it. Fail-closed is
       unchanged: a plaintext bank is never queued or posted. */
    var pendingProfileEmits = {}; // biomId -> { core, seq, mark }
    function pendProfileEmit(core, seq, mark) {
      var id = core && core.biomId;
      if (!id) return;
      var held = pendingProfileEmits[id];
      if (held && held.seq > seq) return; // a newer emit already waits
      pendingProfileEmits[id] = { core: core, seq: seq, mark: mark || null };
      scheduleBackoff(); // a retry is owed even if nothing else happens
    }
    function pushProfileCore(sealedCore, seq, mark) {
      if (!sealedCore) return;
      if ((profilePushedSeq[sealedCore.biomId] || 0) > seq) return; // a newer note already queued
      profilePushedSeq[sealedCore.biomId] = seq;
      var held = pendingProfileEmits[sealedCore.biomId];
      if (held && held.seq <= seq) delete pendingProfileEmits[sealedCore.biomId];
      // Only the newest bank per person matters: an older queued
      // upsert for the same Biom ID is replaced, never duplicated.
      queue = queue.filter(function (it) { return !(it.type === 'profile' && it.record.biomId === sealedCore.biomId); });
      /* v108: the queued item remembers the credential it was
         noted under (the flush copies it into the posted body
         as capturedUnderDeviceId, the profile counterpart of
         the scan stamp in fillRecord) and whether it is a
         409-born revival re-emit (the flush's stuck-re-emit
         guard reads that flag). Both ride the persisted
         outbox, so they survive a reload like the record does. */
      var item = { type: 'profile', record: sealedCore };
      var np = prefs();
      if (np.deviceId) item.notedUnder = np.deviceId;
      if (mark && mark.reemit) item.reemit = true;
      if (mark && mark.reenrolNext) item.reenrolNext = true; // v118: recovery re-enrol — the flush stamps reenrol:true on this item's body
      queue.push(item);
      persist();
      scheduleFlush();
    }
    function attemptProfileEmit(core, seq, sealing, hasSealDep, mark) {
      ensureLoaded().then(function () {
        if (!hasSealDep) { pushProfileCore(core, seq, mark); return; }
        if (!sealing) { pendProfileEmit(core, seq, mark); return; }
        return sealing.then(function (sealedCore) {
          if (sealedCore) pushProfileCore(sealedCore, seq, mark);
          else pendProfileEmit(core, seq, mark);
        }, function () { pendProfileEmit(core, seq, mark); });
      }).catch(function () { pendProfileEmit(core, seq, mark); });
    }
    /* Retry every pending emit's seal. Runs at flush start
       (so a scan's flush carries a waiting profile with it)
       and again at flush end (so a vault that comes up during
       the flush's own network time is caught by the same
       flush cycle, via the flushAgain re-run). Resolves the
       number of emits that queued. */
    function retryPendingProfileEmits() {
      var ids = Object.keys(pendingProfileEmits);
      if (!ids.length || !deps.encryptProfileCore) return Promise.resolve(0);
      var landed = 0;
      var chain = Promise.resolve();
      ids.forEach(function (id) {
        chain = chain.then(function () {
          var held = pendingProfileEmits[id];
          if (!held) return null;
          if ((profilePushedSeq[id] || 0) > held.seq) { delete pendingProfileEmits[id]; return null; }
          var sealing = null;
          try { sealing = deps.encryptProfileCore(held.core); } catch (e) { sealing = null; }
          if (!sealing) return null;
          return sealing.then(function (sealedCore) {
            if (sealedCore) { pushProfileCore(sealedCore, held.seq, held.mark); landed++; }
          }, function () {});
        });
      });
      return chain.then(function () { return landed; });
    }
    function noteProfile(person, mark) {
      if (!active()) return false;
      var core = deps.B.syncProfileRecord(person, deps.now());
      if (!core) return false;
      core = augmentProfileCore(core, person); // v118: duress bank + limits mirror ride the core
      /* v118 (recovery re-enrol): a person created by the
         owner-approved recovery path carries reenrolNext —
         its FIRST emit must carry reenrol:true so the server
         judges it under the recovery grant instead of the
         ownership refusal. The flag rides the queued ITEM
         (persisted with the outbox, like notedUnder/reemit),
         and the flush stamps it onto the posted body. */
      if (person && person.reenrolNext === true) {
        mark = Object.assign({}, mark || {}, { reenrolNext: true });
      }
      /* v116: a profile still waiting for its server-assigned
         number has no profile item of its own — the server
         cannot know its temporary ID. Its bank rides the
         ASSIGN item's core, refreshed here, so the number
         request always carries the newest bank. */
      if (person && person.pendingAssignment === true && isTempId(person.id)) {
        noteAssignment(person, core);
        return true;
      }
      /* v61 (B1): the emit boundary seals the bank before it is
         queued, via the optional deps.encryptProfileCore (the
         app wires the vault there; rigs that do not provide it
         get the pre-v61 plaintext core, byte-identical). If
         sealing fails, NOTHING is queued — a mirror update is
         deferred rather than letting a plaintext bank reach the
         server by accident; the next bank change re-emits.
         ORDER: the push stays inside the same ensureLoaded slot
         noteScan uses, so with no sealing dep the queue order is
         exactly the v56 call order. With a dep, sealing starts
         immediately and the push waits for the seal (cross-type
         order can then slip, which carries no server semantics —
         profiles upsert by Biom ID, scans are append-only); the
         per-person sequence guard keeps the LAST call's bank the
         queued one even if an earlier seal resolves late.
         v105: the deferral above is no longer a silent drop —
         a failed or null seal now parks the emit in
         pendingProfileEmits (see the v105 block above) and the
         flush machinery retries it until it lands. */
      var mySeq = ++profileNoteSeq;
      var hasSealDep = !!deps.encryptProfileCore;
      var sealing = null;
      if (hasSealDep) {
        try { sealing = deps.encryptProfileCore(core); } catch (e) { sealing = null; }
      }
      attemptProfileEmit(core, mySeq, sealing, hasSealDep, mark);
      return true;
    }

    /* ---------- v81: research frame bundles ---------- */
    /* Queue one research frame bundle (the simulation/research
       mode). The bundle arrives fully shaped by the Research
       module — consent proven on device, frames already encoded
       — and the engine stamps the same envelope a scan record
       carries and queues it as its OWN item type, so it rides
       the same signed flush to its own endpoint
       (/api/research/frames) and can never be mistaken for a
       scan or a bank. Bounds: at most RESEARCH_QUEUE_MAX bundles
       wait in the outbox; beyond that the OLDEST research bundle
       is dropped — research data is plentiful by design, and a
       stale backlog must never crowd out scans or banks, nor
       grow the persisted outbox without limit. A bundle whose
       consent flag is not exactly true is refused here too
       (defence in depth behind the module and the server). */
    var RESEARCH_QUEUE_MAX = 24;
    function noteResearch(bundle) {
      if (!active()) return false;
      if (!bundle || bundle.consent !== true) return false;
      if (typeof bundle.researchId !== 'string' || !bundle.researchId) return false;
      if (!Array.isArray(bundle.frames) || !bundle.frames.length || bundle.frames.length > 3) return false;
      var rec = fillRecord({
        researchId: bundle.researchId,
        consent: true,
        kind: typeof bundle.kind === 'string' ? bundle.kind : '',
        result: typeof bundle.result === 'string' ? bundle.result : '',
        fieldTest: bundle.fieldTest === true,
        deviceClass: typeof bundle.deviceClass === 'string' ? bundle.deviceClass : '',
        frames: bundle.frames
      }, typeof bundle.ts === 'number' ? bundle.ts : deps.now());
      /* v81 (seat-fix): fillRecord stamps the device's
         human-given label on sync records; a label can carry a
         name or a phone number, so it never rides a research
         bundle (the server shape drops the field as well —
         defence in depth on both sides). */
      delete rec.deviceLabel;
      /* v106: the device class never rides a research bundle
         either — the bundle carries its own coarser deviceClass
         (platform + form factor), which is all the research
         dataset is consented for. */
      delete rec.deviceKind;
      ensureLoaded().then(function () {
        var held = queue.filter(function (it) { return it.type === 'research'; });
        while (held.length >= RESEARCH_QUEUE_MAX) {
          var oldest = held.shift();
          var ix = queue.indexOf(oldest);
          if (ix !== -1) queue.splice(ix, 1);
        }
        queue.push({ type: 'research', record: rec });
        persist();
        scheduleFlush();
      });
      return true;
    }
    /* ---------- v118: demo payments ----------
       A Biom Pay demo payment is noted at authorisation with
       the SAME id the local transaction carries (one id across
       local entry, outbox and server), and the flush POSTs it
       to /api/payments/demo under the same signing + sequence
       discipline as a scan item. The server decides the state
       (held for duress or at/above the shared threshold,
       settled otherwise, refused at landing when a limit
       bites); the local entry mirrors it through the
       onPaymentState / onPaymentRefused deps and the pull's
       payStates. notePayment validates the shape strictly —
       a malformed payment is refused here, never queued. */
    function notePayment(p) {
      if (!active()) return false;
      if (!p || typeof p.id !== 'string' || !p.id || typeof p.biomId !== 'string' || !p.biomId) return false;
      if (typeof p.amount !== 'number' || !isFinite(p.amount) || p.amount <= 0) return false;
      var rec = {
        id: p.id, biomId: p.biomId, amount: Math.round(p.amount * 100) / 100,
        store: typeof p.store === 'string' ? p.store.slice(0, 128) : '',
        ts: typeof p.ts === 'number' && isFinite(p.ts) && p.ts > 0 ? p.ts : deps.now(),
        duress: p.duress === true
      };
      ensureLoaded().then(function () {
        queue.push({ type: 'payment', record: rec });
        persist();
        scheduleFlush();
      });
      return true;
    }
    /* v118: one signed DIRECT call — the assignProfile pattern
       (bootstrap when uncredentialed, sign at the next
       sequence, commit the sequence exactly when the server
       consumed it), serialised through the wiring's write
       lock when one is provided. Resolves { status, body } or
       null when no answer could be had (sync inactive, no
       credential, a network failure). */
    function signedDirect(itemType, path, bodyObj) {
      if (!active()) return Promise.resolve(null);
      var run = function () {
        return (async function () {
          var p = prefs();
          var base = String(p.endpoint || '').replace(/\/+$/, '');
          if (!credentialed(p) && p.deviceKey && deps.saveCredential) { await bootstrap('no-credential'); p = prefs(); }
          if (!credentialed(p)) return null;
          var auth = await authHeaders({ type: itemType }, bodyObj, true);
          var res = null;
          try { res = await deps.fetchFn(base + path, { method: 'POST', headers: auth.headers, body: JSON.stringify(bodyObj) }); }
          catch (e) { return null; }
          if (!res) return null;
          if (res.status >= 200 && res.status < 300) commitSeq(auth.seq); else commitSeqIfConsumed(res, auth.seq);
          var j = await readJsonSafe(res);
          learnEpoch(j && j.resetEpoch);
          return { status: res.status, body: j };
        })().catch(function () { return null; });
      };
      if (deps.withWriteLock) return deps.withWriteLock(run);
      return run();
    }
    /* v118: cancel one of this wallet's own held demo payments
       (the Activity entry's Cancel action). A direct signed
       POST — not an outbox item: the customer is looking at
       the entry and needs the answer now. On a 200 the
       returned view reconciles the local entry through the
       same onPaymentState dep the flush uses. */
    function cancelPayment(id) {
      if (typeof id !== 'string' || !id) return Promise.resolve(null);
      return signedDirect('payment-cancel', '/api/payments/demo/cancel', { id: id }).then(function (r) {
        if (r && r.status === 200 && r.body && r.body.payment && deps.onPaymentState) { try { deps.onPaymentState(r.body.payment); } catch (e) {} }
        return r;
      });
    }
    /* v118 (cross-device recovery): claim a profile for THIS
       device on the evidence of a just-landed identify scan.
       On success the versions map is seeded with the claim's
       returned version, exactly as an assign seeds it, so the
       recovered person's next emit bases on the truth. */
    function claimProfile(biomId, scanId, hand) {
      if (typeof biomId !== 'string' || !biomId || typeof scanId !== 'string' || !scanId) return Promise.resolve(null);
      return signedDirect('claim', '/api/profiles/claim', { biomId: biomId, scanId: scanId, hand: (hand === 'left' || hand === 'right') ? hand : null }).then(function (r) {
        if (r && r.body && r.body.ok === true && typeof r.body.version === 'number') {
          return ensureVersions().then(function () {
            if (versions) { versions[biomId] = r.body.version; persistVersions(); }
            return r;
          });
        }
        return r;
      });
    }
    /* v118 (cross-device recovery): the recovery download —
       every stored profile's sealed banks, read with the
       device credential (unsigned, like the summary GET). The
       wiring keeps the rows IN MEMORY ONLY, opens the ones its
       vault key fits, and stores nothing but the matched
       person's row. Resolves the parsed body or null. */
    function fetchBanks() {
      if (!active()) return Promise.resolve(null);
      return (async function () {
        var p = prefs();
        var base = String(p.endpoint || '').replace(/\/+$/, '');
        if (!credentialed(p) && p.deviceKey && deps.saveCredential) { await bootstrap('no-credential'); p = prefs(); }
        if (!credentialed(p)) return null;
        var auth = await authHeaders({ type: 'banks' }, null, false);
        var res = null;
        try { res = await deps.fetchFn(base + '/api/profiles/banks', { method: 'GET', headers: auth.headers }); }
        catch (e) { return null; }
        if (!res || res.status !== 200) return null;
        var j = await readJsonSafe(res);
        learnEpoch(j && j.resetEpoch);
        return j && Array.isArray(j.profiles) ? j : null;
      })().catch(function () { return null; });
    }

    /* v81: withdrawal — drop every queued research bundle and
       persist, resolving the number removed. Frames already
       sent are deleted server-side by researchId (the API's
       admin research-delete route); this clears what has not
       left the device. */
    function dropResearch() {
      return ensureLoaded().then(function () {
        var before = queue.length;
        queue = queue.filter(function (it) { return it.type !== 'research'; });
        var removed = before - queue.length;
        if (removed) persist();
        return removed;
      });
    }

    /* ---------- v62: versions, bootstrap, signing ---------- */
    function ensureVersions() {
      if (!deps.loadVersions) return Promise.resolve(null);
      if (versions) return Promise.resolve(versions);
      if (!versionsPromise) {
        versionsPromise = Promise.resolve().then(function () { return deps.loadVersions(); })
          .then(function (v) { versions = v && typeof v === 'object' ? v : {}; return versions; })
          .catch(function () { versions = {}; return versions; });
      }
      return versionsPromise;
    }
    function knownVersion(biomId) {
      return versions && typeof versions[biomId] === 'number' ? versions[biomId] : 0;
    }
    function persistVersions() {
      if (!deps.saveVersions || !versions) return;
      try { deps.saveVersions(JSON.parse(JSON.stringify(versions))); } catch (e) {}
    }
    /* v100 (Part 6a, API diagnosis 2026-11-30 01:40): the
       tombstone knowledge is PERSISTED beside the versions map.
       Before v100 it lived only in this closure's memory: a
       reset wiped it, a restart forgot it, and it was
       re-learned only by a pull or a deleted-409 — while the
       boot path flushes BEFORE it pulls. Post-reset profile
       pushes therefore arrived WITHOUT reenrol:true, the
       revival combination never reached the server, and the
       banks stayed tombstoned (Sharmin Akther's enrolment
       never landed; the Chairman's TSG-BIO-2841 was never
       revived). The persisted map makes the knowledge survive
       exactly like the versions do. */
    function ensureTombstones() {
      if (!deps.loadTombstones) return Promise.resolve(null);
      if (tombstonesLoaded) return Promise.resolve(tombstonedIds);
      if (!tombstonesPromise) {
        tombstonesPromise = Promise.resolve().then(function () { return deps.loadTombstones(); })
          .then(function (m) {
            if (m && typeof m === 'object') Object.keys(m).forEach(function (k) { if (m[k]) tombstonedIds[k] = true; });
            tombstonesLoaded = true;
            return tombstonedIds;
          })
          .catch(function () { tombstonesLoaded = true; return tombstonedIds; });
      }
      return tombstonesPromise;
    }
    function persistTombstones() {
      if (!deps.saveTombstones) return;
      try { deps.saveTombstones(JSON.parse(JSON.stringify(tombstonedIds))); } catch (e) {}
    }
    function readJsonSafe(res) {
      if (!res || typeof res.json !== 'function') return Promise.resolve(null);
      return res.json().catch(function () { return null; });
    }
    /* Register this device once, from the shared key. Resolves
       true when a credential is now held. The wiring's
       saveCredential writes the prefs, so prefs() changes under
       us — callers re-read them. */
    function bootstrap(reason) {
      var p = prefs();
      if (!deps.saveCredential || !p.deviceKey || !p.endpoint) return Promise.resolve(false);
      if (bootstrapping) return bootstrapping;
      var base = String(p.endpoint || '').replace(/\/+$/, '');
      bootstrapping = Promise.resolve().then(function () {
        /* v106 (Item 3): the device class rides issuance, so the
           registry record itself states the physical class. */
        var issueBody = { label: p.label || '' };
        var dk = deviceKindOf();
        if (dk) issueBody.deviceKind = dk;
        /* v108: issuance provenance. A credential minted to
           REPLACE a lost one says why and which credential it
           supersedes, so the backend never shows an unexplained
           identity split again (2026-11-30 17:16-17:17: two
           credentials appeared in one laptop session and the
           registry carried no reason for either). The server
           validates both fields against a closed shape and
           stores them only when valid. */
        if (reason) issueBody.reason = reason;
        if (p.deviceId) issueBody.supersedesDeviceId = p.deviceId;
        return deps.fetchFn(base + '/api/devices', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-device-key': p.deviceKey },
          body: JSON.stringify(issueBody)
        });
      }).then(function (res) {
        if (!res || res.status < 200 || res.status >= 300) return false;
        return readJsonSafe(res).then(function (j) {
          if (j && j.deviceId && j.deviceKey) {
            deps.saveCredential(j.deviceId, j.deviceKey);
            if (deps.setSeq) deps.setSeq(0);
            seqDesync = false;
            return true;
          }
          return false;
        });
      }).catch(function () { return false; })
        .then(function (ok) { bootstrapping = null; return ok; });
      return bootstrapping;
    }
    /* v108: desync recovery that does NOT re-register first.
       The pre-v108 recovery for a sequence desync was a fresh
       credential, full stop — and a desync is usually not a
       lost credential at all: the server consumes the sequence
       when a request ARRIVES while this device commits it when
       the RESPONSE returns, so a slow write (the API's
       GitHub-backed storage held the Chairman's profile POST
       for ~22 s on 2026-11-30) leaves the local counter behind
       the server's, and any second context of the app signing
       in that window desyncs. The credential itself is fine.
       healDesync asks the server, with the CURRENT credential,
       what sequence it holds (GET /api/devices/me — a read,
       no sequence consumed) and adopts it. Only a credential
       the server does not know at all (401) falls back to
       re-registration, and that issuance records its reason
       and the credential it supersedes. A revoked credential
       is never adopted and never reissued past: revocation
       semantics are unchanged. A network failure heals
       nothing — the latch and the backoff ladder retry later;
       a credential is never minted on a guess.
       Resolves { healed, adopted?, reissued?, deviceId? }. */
    function healDesync() {
      var p = prefs();
      if (!credentialed(p) || !deps.fetchFn || !p.endpoint) return Promise.resolve({ healed: false });
      var base = String(p.endpoint || '').replace(/\/+$/, '');
      var meHeaders = { 'x-device-id': p.deviceId, 'x-device-key': p.deviceSecret };
      if (deps.appVersion) meHeaders['x-app-version'] = deps.appVersion; // v113: the /me read is an authenticated contact too — it stamps the registry build
      return deps.fetchFn(base + '/api/devices/me', {
        method: 'GET',
        headers: meHeaders
      }).then(function (res) {
        return readJsonSafe(res).then(function (j) { return { res: res, j: j }; });
      }).then(function (r) {
        if (r.res && r.res.status === 200 && r.j && r.j.ok === true && r.j.revoked !== true &&
            typeof r.j.lastSeq === 'number' && isFinite(r.j.lastSeq)) {
          learnEpoch(r.j.resetEpoch); // v116: /me carries the epoch — the heal read teaches it
          if (deps.setSeq) deps.setSeq(r.j.lastSeq);
          seqDesync = false;
          return { healed: true, adopted: true, deviceId: p.deviceId };
        }
        if (r.res && r.res.status === 403 && r.j && r.j.revoked === true) {
          return { healed: false, revoked: true };
        }
        if (r.res && r.res.status === 401) {
          /* The server does not know this credential — true
             loss. Reissue is the only path, and it carries its
             provenance (reason 'seq-desync' + supersedes). */
          if (deps.saveCredential && p.deviceKey) {
            return bootstrap('seq-desync').then(function (ok) {
              return ok ? { healed: true, reissued: true, deviceId: prefs().deviceId } : { healed: false };
            });
          }
          return { healed: false };
        }
        return { healed: false };
      }).catch(function () { return { healed: false }; });
    }
    /* Build the auth headers for one request. In credentialed
       mode with a signer dep, the request is signed with the
       NEXT sequence; the caller commits that sequence via
       commitSeq only when the server answers past auth, so a
       request the network swallowed burns nothing. GET requests
       pass sign:false — the server does not verify signatures
       on reads, and no sequence is spent on them. */
    function authHeaders(item, bodyObj, sign) {
      var p = prefs();
      if (credentialed(p)) {
        var headers = { 'Content-Type': 'application/json', 'x-device-id': p.deviceId, 'x-device-key': p.deviceSecret };
        /* v113: the running shell build rides every authenticated
           contact — the API stamps it onto the device registry
           row in authenticateDevice, so a server readout can
           state this device's build even when no record has
           landed (the v112 blind spot: a stale shell's records
           never land, so the record-borne stamp never arrived). */
        if (deps.appVersion) headers['x-app-version'] = deps.appVersion;
        if (!sign || !deps.signRequest) return Promise.resolve({ headers: headers, seq: null });
        var seq = (deps.getSeq ? deps.getSeq() : 0) + 1;
        var path = item.type === 'scan' ? '/api/scans' : item.type === 'research' ? '/api/research/frames' : item.type === 'assign' ? '/api/profiles/assign' : item.type === 'payment' ? '/api/payments/demo' : item.type === 'payment-cancel' ? '/api/payments/demo/cancel' : item.type === 'claim' ? '/api/profiles/claim' : '/api/profiles';
        return Promise.resolve()
          .then(function () { return deps.signRequest(p.deviceSecret, p.deviceId, seq, 'POST', path, bodyObj); })
          .then(function (sig) {
            if (sig) { headers['x-device-seq'] = String(seq); headers['x-device-sig'] = sig; return { headers: headers, seq: seq }; }
            return { headers: headers, seq: null };
          })
          .catch(function () { return { headers: headers, seq: null }; });
      }
      var legacyHeaders = { 'Content-Type': 'application/json', 'x-device-key': p.deviceKey };
      if (deps.appVersion) legacyHeaders['x-app-version'] = deps.appVersion;
      return Promise.resolve({ headers: legacyHeaders, seq: null });
    }
    function commitSeq(seq) {
      if (seq !== null && seq !== undefined && deps.setSeq) deps.setSeq(seq);
    }
    /* v113: the API reports the sequence it actually consumed
       on the X-Biom-Seq-Consumed response header (stamped at
       the route boundary from authenticateDevice's own record).
       A response answered BEFORE auth (the token-bucket 429)
       carries no marker — nothing was consumed and the local
       counter must NOT move; a response answered AFTER auth
       (a velocity-hold 429, a handler 5xx) carries it, and the
       counter commits exactly the sequence the marker names.
       Status codes alone cannot tell those two apart — that
       ambiguity was the v100 gap in the 429/default branches. */
    function seqConsumedBy(res) {
      try {
        if (!res || !res.headers || typeof res.headers.get !== 'function') return null;
        var v = res.headers.get('x-biom-seq-consumed');
        if (v === null || v === undefined || String(v) === '') return null;
        var n = Number(v);
        return isFinite(n) ? n : null;
      } catch (e) { return null; }
    }
    function commitSeqIfConsumed(res, seq) {
      if (seq === null || seq === undefined) return false;
      if (seqConsumedBy(res) === seq) { commitSeq(seq); return true; }
      return false;
    }
    function retryAfterOf(res, body) {
      try {
        if (res && res.headers && typeof res.headers.get === 'function') {
          var h = Number(res.headers.get('Retry-After'));
          if (isFinite(h) && h > 0) return h;
        }
      } catch (e) {}
      if (body && typeof body.retryAfter === 'number' && body.retryAfter > 0) return body.retryAfter;
      return null;
    }

    /* v88: remove THIS item from the outbox, by identity — not
       a blind shift of the queue head. With instant sync a flush
       is routinely in flight when a newer note for the same
       Biom ID dedupes the queue (noteProfile replaces the queued
       upsert): the item being sent may already be gone from the
       queue, and shifting would drop the NEWER unsent item in
       its place. Identity removal makes the in-flight completion
       a no-op against the queue and leaves the newer item for
       the loop's next pass. */
    function dropItem(item) {
      var ix = queue ? queue.indexOf(item) : -1;
      if (ix !== -1) queue.splice(ix, 1);
      /* v118: a scan item leaving the queue settles any landing
         waiter registered for its record (recovery's claim
         evidence) — landed only when the flush's success
         branch marked the item so; every other exit (refusal,
         drop) settles it as not landed. */
      if (item && item.type === 'scan' && item.record && typeof item.record.id === 'string') settleScanWaiter(item.record.id, item.__landed === true);
    }
    /* v110: a parked item is a profile emit the server has
       definitively refused (ownership). It stays IN the
       persisted outbox — never silently dropped — but costs
       no further requests until an unpark trigger fires: a
       fresh noteProfile for the same bank (pushProfileCore's
       dedupe replaces the item), the bank becoming known-
       tombstoned (the flush loop un-parks it so it can ride
       the re-enrol path), or a settings Save (settingsChanged
       un-parks all — the v99 resolve-and-retry step). */
    function anyParkedProfile() {
      if (!queue) return false;
      for (var i = 0; i < queue.length; i++) {
        if (queue[i] && queue[i].type === 'profile' && queue[i].parked) return true;
      }
      return false;
    }
    function anyParkedItem() {
      if (!queue) return false;
      for (var i = 0; i < queue.length; i++) {
        if (queue[i] && queue[i].parked) return true;
      }
      return false;
    }
    function anyUnparkedWork() {
      if (!queue) return false;
      for (var i = 0; i < queue.length; i++) {
        if (queue[i] && !queue[i].parked) return true;
      }
      return false;
    }
    function flush() {
      /* v108: every sequence-allocating run serialises through
         the wiring's cross-context write lock when one is
         provided (Web Locks in the app). Two live contexts of
         this app on one browser — the long-open tab beside the
         fresh one, or the two generations around a self-update
         reload — share ONE localStorage sequence counter, and
         an interleaved pair of signed requests is exactly what
         desyncs it (2026-11-30 17:16-17:17). The lock makes the
         read-sign-send-commit cycle atomic across contexts.
         Rigs without the dep keep the pre-v108 behaviour. */
      if (deps.withWriteLock) return deps.withWriteLock(function () { return runFlush(); });
      return runFlush();
    }
    function runFlush() {
      /* v110: bankOwnedElsewhere is no longer a flush gate.
         It stays a state() truth (the server holds a bank
         under another device), but the refusal's item is
         parked, not latched — scans and other banks' items
         must flow while one bank's ownership is unresolved. */
      /* v116: while the epoch is stale this device's local
         data belongs to a wiped world — the flush must not
         run at all (the wiring is wiping; the credential is
         dead server-side regardless). */
      if (flushing || keyRejected || revoked || seqDesync || epochStale || !active()) return Promise.resolve(state());
      flushing = true;
      return ensureLoaded().then(function () { return ensureVersions(); }).then(function () { return ensureTombstones(); }).then(function () { return ensureBlockedIds(); }).then(function () { return ensureEpoch(); }).then(async function () {
        /* v105: a profile emit waiting on its seal is retried
           FIRST, so this flush — whatever record triggered it —
           carries the waiting profile in the same flush window
           (a fresh enrolment's profile lands with its enrol
           scan, not at some later boot's pull). */
        await retryPendingProfileEmits();
        /* v116: pending number assignments go before the main
           loop for the same reason — a registration completed
           offline takes its real TSGB<n> at the first contact
           that can carry it, and the items queued under its
           temporary ID are re-keyed in the same pass. */
        await processAssignItems();
        var p = prefs();
        var base = String(p.endpoint || '').replace(/\/+$/, '');
        if (!credentialed(p) && p.deviceKey && deps.saveCredential) {
          await bootstrap('no-credential');
          p = prefs();
        }
        if (!credentialed(p) && deps.registrationOnlyKey) {
          /* v63: the only key this build ships is
             registration-only — it can register this device
             and nothing else. When registration produced no
             credential (the server's BOOTSTRAP_KEY env var is
             not set yet, or the network is down), the queue
             simply HOLDS: no write is attempted with the
             bootstrap key, and no misleading "key rejected"
             latch is set. Registration retries on the next
             flush; scanning and the wallet are never blocked. */
          lastError = 'device not registered yet — scans are queued safely on this device';
          scheduleRetry(120);
          flushing = false;
          deps.onStatus();
          return state();
        }
        var reissued = false;
        /* v78 (Seat 2 F2): tombstones refused by a block are
           deferred to here and re-queued at the end of the run —
           see the blocked branch below. */
        var deferredTombstones = [];
        var deferredParked = [];
        var deferredAssigns = [];
        /* P7: publish the deferred lists so persist() snapshots
           taken anywhere inside this run include their items. */
        deferredLive = { parked: deferredParked, tombstones: deferredTombstones, assigns: deferredAssigns };
        while (queue.length) {
          var item = queue[0];
          /* v106 (Item 1): ENROL-SCAN HOIST. The API's tombstone
             claim binding (v106) requires the claimant device's
             enrol scan record to have LANDED before a reenrol
             profile claim is judged. finishEnrollment notes the
             profile BEFORE its enrol scan, and with a seal dep
             the profile's queue order against the scan is not
             guaranteed — so when the head item is a profile and
             a queued enrol scan for the same Biom ID sits behind
             it, the scan goes first. The claim then carries its
             evidence; if the scan's own POST fails, the profile
             waits behind it in the same queue order as any
             other head-of-line failure. */
          if (item.type === 'profile' && item.record && item.record.biomId) {
            var hoistIx = -1;
            for (var qi = 1; qi < queue.length; qi++) {
              var qit = queue[qi];
              if (qit && qit.type === 'scan' && qit.record && qit.record.kind === 'enrol' && qit.record.biomId === item.record.biomId) { hoistIx = qi; break; }
            }
            if (hoistIx > 0) {
              var hoisted = queue.splice(hoistIx, 1)[0];
              queue.unshift(hoisted);
              continue;
            }
          }
          /* v110 PARKED items: an item the server already
             refused (ownership) is rotated aside for this
             pass — zero requests, zero seq. Two knowledge
             un-parks: a PROFILE emit whose bank has since
             become known-tombstoned un-parks and rides the
             normal path (the body stamping below adds
             reenrol:true; the v106 claim/evidence checks
             still govern); a TOMBSTONE whose bank is already
             known-tombstoned is complete — the server holds
             the deletion — and is dropped like the F5 emit.
             The item otherwise stays in the persisted outbox. */
          if (item.parked) {
            if (item.type === 'profile' && item.record && tombstonedIds[item.record.biomId]) {
              delete item.parked;
            } else if (item.type === 'tombstone' && item.record && tombstonedIds[item.record.biomId]) {
              dropItem(item);
              await persist();
              continue;
            } else {
              dropItem(item);
              deferredParked.push(item);
              continue;
            }
          }
          if (item.type === 'assign') {
            /* v116: assignments are carried by the pre-pass
               (processAssignItems, above the loop); one still
               queued here was left behind by a failed pre-pass
               — rotate it aside for this run like a parked
               item, never send it down the profile/scan path. */
            dropItem(item);
            deferredAssigns.push(item);
            continue;
          }
          if (item.type === 'research' && deps.researchConsentOn && !deps.researchConsentOn()) {
            /* v81 (seat-fix): consent re-checked at SEND time.
               A withdrawal that landed while this bundle sat in
               the outbox (or while an earlier item was in
               flight) drops it here — deleted, never sent — so
               the withdrawal promise holds regardless of the
               dropResearch race. */
            dropItem(item);
            await persist();
            continue;
          }
          var isProfile = item.type === 'profile' || item.type === 'tombstone';
          var url = base + (item.type === 'research' ? '/api/research/frames' : isProfile ? '/api/profiles' : item.type === 'payment' ? '/api/payments/demo' : '/api/scans');
          var bodyObj = item.record;
          if (isProfile && deps.loadVersions) {
            bodyObj = Object.assign({}, item.record, { baseVersion: knownVersion(item.record.biomId) });
            if (item.type === 'profile' && (tombstonedIds[item.record.biomId] || item.reenrolNext)) bodyObj.reenrol = true;
            /* v106 (Item 3): the device class rides the profile
               write too, so the stored bank states which class
               of device last wrote it. */
            if (item.type === 'profile') { var pdk = deviceKindOf(); if (pdk) bodyObj.deviceKind = pdk; }
            /* v108: the capture identity rides the profile
               write the same way it rides a scan record — the
               server stores it beside its delivery stamp. */
            if (item.type === 'profile' && item.notedUnder) bodyObj.capturedUnderDeviceId = item.notedUnder;
          }
          var auth = await authHeaders(item, bodyObj, true);
          var res = null;
          try {
            res = await deps.fetchFn(url, { method: 'POST', headers: auth.headers, body: JSON.stringify(bodyObj) });
          } catch (e) {
            /* v88: the retry is now REAL — scheduleBackoff arms
               the timer before the break, so this record gets
               its next attempt without any further event. */
            lastError = 'network unreachable — will retry';
            scheduleBackoff();
            break;
          }
          if (res && res.status >= 200 && res.status < 300) {
            retryAttempt = 0; // v88: an accepted item resets the backoff ladder
            commitSeq(auth.seq);
            if (item.type === 'scan') item.__landed = true; // v118: dropItem settles landing waiters from this mark
            dropItem(item);
            /* v110: a landed profile write heals the ownership
               truth when no parked emit remains — the status
               stops reporting a bank held elsewhere once this
               device demonstrably owns its queued banks. */
            if (item.type === 'profile' && !anyParkedProfile()) bankOwnedElsewhere = false;
            lastSyncTs = deps.now();
            lastError = '';
            if (isProfile) {
              var ack = await readJsonSafe(res);
              /* v116: the write ack carries the reset epoch —
                 a flush learns a master reset here too (the
                 wiring's wipe follows; this item already
                 landed because the server accepted it BEFORE
                 the reset in its own timeline, or the epoch
                 simply matches). */
              learnEpoch(ack && ack.resetEpoch);
              if (versions) {
                versions[item.record.biomId] = ack && typeof ack.version === 'number' ? ack.version : (bodyObj.baseVersion || 0) + 1;
                if (item.type === 'tombstone') tombstonedIds[item.record.biomId] = true;
                if (item.type === 'profile') { delete tombstonedIds[item.record.biomId]; delete reemit409[item.record.biomId]; }
                persistVersions();
                persistTombstones(); // v100 (Part 6a): the knowledge is persisted, not just remembered
              }
            }
            if (item.type === 'payment') {
              /* v118: the landed payment's view is the local
                 entry's truth — held or settled exactly as the
                 server decided (duress, the amount threshold,
                 its lazy settle) — and the wiring reconciles
                 its transactions row from it. */
              var pack = await readJsonSafe(res);
              learnEpoch(pack && pack.resetEpoch);
              if (pack && pack.payment && deps.onPaymentState) { try { deps.onPaymentState(pack.payment); } catch (e) {} }
            }
            /* v78: a profile write for the blocked ID just went
               through — the block was lifted server-side (an
               unblock never un-revokes devices, but a credential
               that can write again is no longer refused), so the
               latch clears on the server's own evidence. */
            if (isProfile && blocked && item.record.biomId === blockedBiomId) { blocked = false; blockedBiomId = ''; blockedReason = null; blockedTs = null; blockedBy = null; }
            await persist();
            continue;
          }
          var errBody = await readJsonSafe(res);
          if (res && res.status === 409 && isProfile) {
            /* CAS conflict (or a tombstone state): this device's
               item is stale. Drop it, adopt the server's version,
               and surface the divergence.
               v100 (Part 6a, API diagnosis 2026-11-30 01:40):
               the pre-v100 text promised the bank "is re-emitted
               by the next local change" — for a static bank that
               change never comes, so an adopted bank simply
               never landed (Sharmin Akther's enrolment). Now
               the CURRENT local bank is re-emitted ONCE, right
               here, on the adopted version — and when the 409
               body says the bank is tombstoned, the persisted
               tombstone knowledge makes the re-emission carry
               reenrol:true, the revival combination. The
               once-guard clears on the next successful profile
               push for the ID (the 2xx branch above). */
            commitSeq(auth.seq);
            dropItem(item);
            if (errBody && typeof errBody.currentVersion === 'number' && versions) {
              versions[item.record.biomId] = errBody.currentVersion;
              persistVersions();
            }
            if (errBody && errBody.deleted) { tombstonedIds[item.record.biomId] = true; persistTombstones(); }
            lastError = 'Bank changed on another device — re-checking before update';
            if (deps.onProfileConflict) { try { deps.onProfileConflict(item.record.biomId, errBody); } catch (e) {} }
            await persist();
            if (item.type === 'profile' && deps.loadPerson && !reemit409[item.record.biomId]) {
              reemit409[item.record.biomId] = true;
              var reemitId = item.record.biomId;
              var droppedRecord = item.record;
              /* v101: the re-emit must not depend on the DB
                 re-read succeeding. If loadPerson resolves null
                 (or rejects) — the row was removed under the
                 flush, e.g. by a pull-driven tombstone application
                 racing a fresh enrolment — the pre-v101 code
                 re-emitted NOTHING and the profile never landed,
                 while the enrol scan queued behind it landed
                 fine. The fallback re-queues the dropped item's
                 OWN sealed record: the send path re-stamps
                 baseVersion from the adopted versions map and
                 reenrol from the persisted tombstone knowledge,
                 so the revived push is byte-correct. */
              var reemitFallback = function () {
                profilePushedSeq[reemitId] = ++profileNoteSeq;
                queue = queue.filter(function (it) { return !(it.type === 'profile' && it.record.biomId === reemitId); });
                /* v108: flagged as a revival re-emit and stamped
                   with the credential it is noted under, like
                   every pushProfileCore item. */
                var reItem = { type: 'profile', record: droppedRecord, reemit: true };
                var rp = prefs();
                if (rp.deviceId) reItem.notedUnder = rp.deviceId;
                queue.push(reItem);
                persist();
                scheduleFlush();
              };
              deps.loadPerson(reemitId).then(function (person) {
                if (person) noteProfile(person, { reemit: true }); else reemitFallback();
              }).catch(reemitFallback);
            }
            continue;
          }
          if (item.type === 'research' && res && (res.status === 400 || res.status === 403 || res.status === 409 || res.status === 413)) {
            /* v81: the server refused this bundle on its merits
               (no consent flag, malformed, conflicting id,
               oversized) — it can never succeed, so it is dropped
               rather than wedging the queue behind it forever.
               The sequence WAS consumed (auth passed; the refusal
               is past auth, exactly like the 409 path above).
               v113: 403 joins the merits refusals. Until now a
               research item answered 403 fell through to the
               plain-403 branch below and set the revoked latch —
               the LAST item class that could still head-block
               the FIFO (the v113 diagnosis, H3): a refused
               bundle would burn one sequence per revive and hold
               every scan behind it hostage, indefinitely. A
               research bundle is a consented, disposable upload;
               no 403 it can receive makes the items behind it
               any safer by waiting. Drop with commit, never
               latch — after this, no item class can head-block
               the queue. */
            commitSeq(auth.seq);
            dropItem(item);
            lastError = 'research upload refused by the server — bundle dropped';
            await persist();
            continue;
          }
          if (item.type === 'payment' && res && res.status === 422 && errBody && (errBody.code === 'LIMIT_PER_TX' || errBody.code === 'LIMIT_DAILY')) {
            /* v118: a limit refusal discovered only at landing
               — the server's effective limits (the profile's
               own, or its ceilings when the profile sets none)
               can refuse a payment the local flow created in
               good faith offline. The payment can never land
               as-is, so: the sequence WAS consumed (auth
               passed), the item is DROPPED (no retry storm),
               and the wiring reverses the local entry — marks
               it refused and undoes its local effect — through
               the onPaymentRefused dep. */
            commitSeq(auth.seq);
            dropItem(item);
            lastError = 'payment refused by a server limit — the local entry was reversed';
            if (deps.onPaymentRefused) { try { deps.onPaymentRefused(item.record, errBody); } catch (e) {} }
            await persist();
            continue;
          }
          if (res && res.status === 403 && errBody && errBody.blocked === true) {
            /* v78: an account block is NOT a device revocation.
               The server refuses this Biom ID's writes (the block
               also revoked the person's owner device server-side,
               but the account state is the truth the app must
               show). The refused item can never succeed, so it is
               dropped — the sequence WAS consumed (auth passed;
               the refusal is past auth, exactly like the 409
               path) — and the flush CONTINUES: other people's
               queued items on a shared terminal are not this
               account's hostage. The latch engages only when the
               blocked ID is this device's own profile (the
               ownBiomId dep); a terminal that scanned a blocked
               customer drops that one item and carries on
               unlatched. */
            commitSeq(auth.seq);
            var blockedId = errBody.biomId || (item.record && item.record.biomId) || '';
            /* v79: EVERY blocked refusal teaches this device
               the ID for its terminal set — a terminal that just
               had a blocked customer's scan refused will answer
               that customer's next scan with the blocked verdict
               at once, without waiting for a pull. */
            learnBlocked(blockedId, true);
            if (item.type === 'tombstone') {
              /* v78 (Seat 2 F2): a tombstone is a Delete All
                 promise, not data — dropping it would silently
                 un-complete the wipe (the local erase stands, the
                 server bank survives the block). It is the ONE
                 item retained: deferred and re-queued at the end
                 of this run, so the deletion lands after an
                 unblock instead of never. Scans and profile
                 upserts keep the drop semantics above — they
                 self-heal on the next local change. */
              dropItem(item);
              deferredTombstones.push(item);
            } else {
              dropItem(item);
            }
            var ownIdOnFlush = null;
            try { ownIdOnFlush = deps.ownBiomId ? deps.ownBiomId() : null; } catch (e) {}
            if (!deps.ownBiomId || ownIdOnFlush === blockedId) { blocked = true; blockedBiomId = blockedId; }
            lastError = 'account blocked';
            await persist();
            continue;
          }
          if (res && res.status === 403) {
            /* v99: the ownership refusal is classified FIRST —
               it is not a revocation and must never wear the
               revoked words. The flush still halts here with
               the item queued, exactly as on a revocation;
               only the latch and the wording differ. */
            /* v100 (Part 6b, API diagnosis 2026-11-30 01:40):
               the server persists this device's sequence on
               EVERY signature-valid request, whatever the
               outcome — so the sequence is committed here too.
               Before v100 a plain 403 left the local counter
               one behind the server's, guaranteeing a
               SEQ_DESYNC on the next write and a fresh device
               re-registration (11 "Chairman phone" credentials
               in one evening). The blocked-403 branch above
               already committed; this branch now matches. */
            commitSeq(auth.seq);
            /* v108: a 409-born revival re-emit (item.reemit)
               refused on OWNERSHIP grounds is MOOT, not a latch.
               The refusal proves the bank is LIVE under another
               credential — the revival the re-emit existed for
               has already happened (on 2026-11-30 the Chairman's
               own laptop credential landed the profile at
               17:16:58, and the re-emit queued behind it was
               refused at 17:17:39 and again at 17:19:39, each
               refusal latching the flush and burning a signed
               attempt per revive, forever). A live bank's
               ownership is absolute, so this item can never
               land: it is dropped and the flush CONTINUES.
               First-time profile writes keep the latch exactly
               as v99/v100 made it — only the re-emit's purpose
               is spent. The local bank itself is untouched; if
               the server bank is ever deleted, the reconcile
               path re-emits through the normal route. */
            if (item.type === 'profile' && item.reemit && isOwnershipRefusal(errBody)) {
              dropItem(item);
              lastError = '';
              await persist();
              continue;
            }
            if (isOwnershipRefusal(errBody)) {
              bankOwnedElsewhere = true; lastError = 'bank belongs to another device';
              /* v110: a FIRST-TIME profile emit refused for
                 ownership is PARKED, not latched (the v110
                 phone-sync round, proven in a real-browser rig
                 against the real API: the v99 latch head-
                 blocked the FIFO outbox — every scan queued
                 behind the emit never sent, and every revive
                 burned one signing sequence retrying the head
                 item: seven burns in one evening on the
                 Chairman's phone, zero records landed). The
                 v99 protective purposes are preserved: the
                 refusal is still never called a revocation,
                 the emit is never dropped (it stays in the
                 persisted outbox, parked), and no retry storm
                 follows — a parked item costs zero requests
                 until an unpark trigger (fresh note, tombstone
                 knowledge, settings Save). Security is
                 unchanged: the server still refuses the write;
                 only the v106 enrol-claim and v109 Banked-
                 topup evidence paths can ever land a non-owner
                 profile write. The park covers profile, scan
                 and tombstone items alike (the shipped API
                 sends this body only for profile writes, but
                 no item class may retry-storm a definitive
                 refusal); a parked tombstone is additionally
                 replaced by any fresh queueTombstones call for
                 the same bank, which filters it out and queues
                 a fresh unparked item — the Delete All promise
                 keeps a live route. Research items never
                 reach this branch since v113 — their 403 is a
                 merits refusal, dropped with commit above. */
              if (item.type === 'profile' || item.type === 'scan' || item.type === 'tombstone') {
                item.parked = 'ownership';
                dropItem(item);
                deferredParked.push(item);
                await persist();
                continue;
              }
            }
            else { revoked = true; lastError = 'device revoked'; }
            break;
          }
          if (res && res.status === 401) {
            /* v108: a desync heals by ADOPTING the server's
               sequence under the SAME credential first
               (healDesync) — re-registration is only the
               fallback for a credential the server no longer
               knows, and it records its provenance. The
               once-per-run bound is unchanged. */
            if (errBody && errBody.code === 'SEQ_DESYNC' && !reissued) {
              reissued = true;
              var heal = await healDesync();
              if (heal && heal.healed) continue; // retry the same item — same credential, adopted sequence (or a recorded reissue)
            }
            if (errBody && errBody.code === 'SEQ_DESYNC') { seqDesync = true; lastError = 'signing sequence out of step'; }
            else { keyRejected = true; lastError = 'key rejected'; }
            break;
          }
          if (res && res.status === 429) {
            /* v113: a 429 is two different answers wearing one
               status. The token-bucket refusal is sent BEFORE
               auth — no sequence was consumed, and committing
               here would desync the counter. The velocity-hold
               refusal is sent AFTER auth — the sequence WAS
               consumed, and not committing desyncs it the other
               way. The X-Biom-Seq-Consumed marker is the only
               honest witness: commit exactly when it names this
               item's sequence. */
            commitSeqIfConsumed(res, auth.seq);
            lastError = 'server is rate-limiting this device — will retry';
            scheduleRetry(retryAfterOf(res, errBody));
            break;
          }
          /* v113: the default branch (5xx and any other
             unexpected answer) gets the same marker rule — a
             post-auth storage failure consumed the sequence
             before the handler ran, so the marker commits it;
             a pre-auth answer carries no marker and commits
             nothing. The item itself stays queued either way:
             only the counter moves, exactly as far as the
             server's own record says it moved. */
          commitSeqIfConsumed(res, auth.seq);
          lastError = 'server answered ' + (res ? res.status : 'no response') + ' — will retry';
          scheduleBackoff(); // v88: an unexpected answer retries on the same backoff loop
          break;
        }
        /* v110: deferred tombstones and parked items re-join
           the tail — they remain queued (and persisted) for
           their unpark triggers, behind everything that can
           still move. P7: restoreDeferred() moves both lists
           back into queue and clears deferredLive BEFORE the
           persist, so the snapshot is exactly the queue — the
           same items, never duplicated, never omitted. */
        if (deferredTombstones.length || deferredParked.length || deferredAssigns.length) {
          restoreDeferred();
          await persist();
        } else {
          deferredLive = null;
        }
        /* v105: retry the seal-waiting profile emits once more
           at the end of the flush — the vault may have come up
           during this flush's own network time. An emit that
           queues here sets flushAgain via scheduleFlush, so the
           re-run below sends it in this same flush cycle; one
           still waiting re-arms the backoff ladder. */
        await retryPendingProfileEmits();
        if (Object.keys(pendingProfileEmits).length) scheduleBackoff();
        flushing = false;
        deps.onStatus();
        /* v88: records created while this flush ran asked for
           one more attempt (flushAgain) — run it now, in this
           same turn, so their attempt never waits for another
           event. The latch guard mirrors flush()'s own entry. */
        if (flushAgain) {
          flushAgain = false;
          if (queue && queue.length && !keyRejected && !revoked && !seqDesync && !epochStale && active()) return runFlush();
        }
        return state();
      }).catch(function () {
        /* P7: an engine error mid-flush must not strand the
           deferred items outside the queue — restore them
           before anything reads or persists the queue again. */
        restoreDeferred();
        flushing = false;
        /* v88: even an unexpected engine error leaves a queued
           record with a scheduled next attempt, never stranded.
           v105: a seal-waiting profile emit counts too.
           v110: a queue holding ONLY parked items does not
           count — parked items wait for their unpark triggers,
           not for the backoff ladder. */
        if (active() && (anyUnparkedWork() || Object.keys(pendingProfileEmits).length)) scheduleBackoff();
        return state();
      });
    }
    /* v88: reconnect / return triggers. The app wiring binds
       these to the window 'online' event and to
       visibilitychange (visible again): regaining connectivity
       also resets the backoff ladder, because the failure that
       built it is the one that just ended. */
    /* v99 (FULLY AUTOMATIC SYNC — the Chairman's order,
       2026-11-30 00:24): revive() is the self-heal entry point.
       It clears the penalty latches and the backoff ladder,
       then flushes. The wiring calls it on app open, on
       foreground and on reconnect (via onVisible/onOnline and
       the boot chain), so a latched outbox heals itself with
       NO user action: tonight's incident latch (the ownership
       403, Part E) clears on the next app open now that the
       server accepts the tombstone re-enrolment, and the
       queued records land silently. If the server still
       refuses, the flush re-latches on the fresh refusal and
       the records stay queued — never dropped, never shown to
       the customer (Part G: no customer sync UI exists). Plain
       flush() keeps the v62 latch semantics exactly (a latched
       flush is a no-op); revive is the deliberate retry. */
    function revive() {
      keyRejected = false;
      revoked = false;
      bankOwnedElsewhere = false;
      seqDesync = false;
      retryAttempt = 0;
      if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
      return flush();
    }
    function onOnline() { return revive(); }
    function onVisible() { return revive(); }

    /* B7 pull: read the counts-only summary and LEARN server
       tombstones newer than the version this device knows.
       v106 (Item 3): learning is all the pull does with a
       foreign tombstone — the pre-v106 local removal of the
       wiped bank's local copy is gone (per-device freshness;
       see the row loop). The one removal left is completing
       this device's OWN outstanding purge. Live-row version
       drift is deliberately NOT adopted: if this device later
       writes that bank, the CAS conflict path surfaces the
       divergence instead of silently rebasing. Runs only
       when the wiring provides applyTombstone. */
    function pull() {
      if (!active() || !deps.applyTombstone) return Promise.resolve(state());
      return ensureLoaded().then(function () { return ensureVersions(); }).then(function () { return ensureTombstones(); }).then(function () { return ensureBlockedIds(); }).then(async function () {
        var p = prefs();
        var base = String(p.endpoint || '').replace(/\/+$/, '');
        if (!credentialed(p) && p.deviceKey && deps.saveCredential) {
          await bootstrap('no-credential');
          p = prefs();
        }
        if (!credentialed(p) && deps.registrationOnlyKey) {
          /* v63: a registration-only key cannot read the
             summary either — pull waits for a credential. */
          return state();
        }
        var auth = await authHeaders({ type: 'summary' }, null, false);
        var res = null;
        try {
          res = await deps.fetchFn(base + '/api/profiles?summary=1', { method: 'GET', headers: auth.headers });
        } catch (e) { return state(); }
        if (res && res.status === 403) {
          /* v78 (Seat 1 fix): honour a blocked body on the read
             path too — if the refusal names this device's own
             account as blocked, the state shown is the blocked
             state, not a device revocation. The shipped API
             refuses a revoked device WITHOUT a blocked marker,
             so a plain 403 keeps the v62 behaviour exactly. */
          var pullErr = await readJsonSafe(res);
          var pullOwn = null;
          try { pullOwn = deps.ownBiomId ? deps.ownBiomId() : null; } catch (e) {}
          if (pullErr && pullErr.blocked === true && (!deps.ownBiomId || pullOwn === (pullErr.biomId || ''))) {
            blocked = true; blockedBiomId = pullErr.biomId || pullOwn || '';
          } else if (isOwnershipRefusal(pullErr)) { bankOwnedElsewhere = true; /* v99: never a revocation */ }
          else { revoked = true; }
          deps.onStatus(); return state();
        }
        if (!res || res.status !== 200) return state();
        var j = await readJsonSafe(res);
        /* v116: the summary body carries the reset epoch —
           the pull is a first-class epoch teacher, and it
           runs at every app open. When it teaches a newer
           epoch this device is stale: the rows belong to a
           wiped world and are NOT processed (no tombstone
           learning, no reconciliation) — the wiring wipes
           via onEpochReset and the next open starts fresh. */
        learnEpoch(j && j.resetEpoch);
        if (epochStale) { deps.onStatus(); return state(); }
        var rows = j && Array.isArray(j.profiles) ? j.profiles : [];
        /* v78: this device's own Biom ID, resolved once per pull
           (the wiring's wallet session). Only the own row may
           move the blocked latch — a shared terminal pulls every
           customer's summary and must never latch a stranger's
           block as its own account state. */
        var ownIdOnPull = null;
        try { ownIdOnPull = deps.ownBiomId ? deps.ownBiomId() : null; } catch (e) {}
        var blockedChanged = false;
        var blockedIdsChanged = false;
        var rowById = {}; // v102: the summary by Biom ID, for the reconciliation at the tail
        var freshTombstones = {}; // v102: IDs whose tombstone THIS pull learned as news (version > known) — reconciliation must not touch them
        for (var i = 0; i < rows.length; i++) {
          var row = rows[i];
          if (!row || !row.biomId || typeof row.version !== 'number') continue;
          rowById[row.biomId] = row;
          /* v78: the lean summary carries the block flag both
             ways, so the app learns a block — and an unblock —
             from the pull, before any write is refused. Server
             truth wins in both directions. */
          if (ownIdOnPull && row.biomId === ownIdOnPull) {
            if (row.blocked === true) {
              /* v89: the latch also learns the block's story, so
                 the person's own wallet can show WHY. */
              var rowReason = typeof row.blockedReason === 'string' ? row.blockedReason : null;
              var rowTs = typeof row.blockedTs === 'number' ? row.blockedTs : null;
              var rowBy = row.blockedBy === 'system' || row.blockedBy === 'chairman' ? row.blockedBy : null;
              if (!blocked || blockedBiomId !== row.biomId || blockedReason !== rowReason || blockedTs !== rowTs || blockedBy !== rowBy) {
                blocked = true; blockedBiomId = row.biomId;
                blockedReason = rowReason; blockedTs = rowTs; blockedBy = rowBy;
                blockedChanged = true;
              }
            }
            else if (row.blocked !== true && blocked && blockedBiomId === row.biomId) { blocked = false; blockedBiomId = ''; blockedReason = null; blockedTs = null; blockedBy = null; blockedChanged = true; }
          }
          /* v79: the SAME rows teach the terminal set — every
             customer's flag, not only this device's own. A
             blocked customer is answered with the blocked
             verdict at the till; an unblocked one scans
             normally again. The map mutates in place here (the
             pull already awaited ensureBlockedIds) and persists
             once, after the loop.
             v89: when the row carries the block's story, the entry
             is stored as an info object {r,t,b} so the person's
             own surfaces can show the reason; a row without the
             story never downgrades an entry that already has one. */
          if (blockedIds) {
            if (row.blocked === true) {
              var hasStory = typeof row.blockedReason === 'string' || typeof row.blockedTs === 'number' || row.blockedBy === 'system' || row.blockedBy === 'chairman';
              if (hasStory) {
                var infoObj = {
                  r: typeof row.blockedReason === 'string' ? row.blockedReason : null,
                  t: typeof row.blockedTs === 'number' ? row.blockedTs : null,
                  b: row.blockedBy === 'system' || row.blockedBy === 'chairman' ? row.blockedBy : null
                };
                var prev = blockedIds[row.biomId];
                if (!prev || prev === true || prev.r !== infoObj.r || prev.t !== infoObj.t || prev.b !== infoObj.b) { blockedIds[row.biomId] = infoObj; blockedIdsChanged = true; }
              } else if (!blockedIds[row.biomId]) { blockedIds[row.biomId] = true; blockedIdsChanged = true; }
            }
            else if (row.blocked !== true && blockedIds[row.biomId]) { delete blockedIds[row.biomId]; blockedIdsChanged = true; }
          }
          /* v118: the lean row's payStates reconcile this
             device's local payment entries for that profile —
             an admin cancel or a lazy settle reaches the
             customer's Activity here. The wiring owns the
             transactions store (unknown ids are ignored
             there); the engine only carries the truth to it. */
          if (Array.isArray(row.payStates) && row.payStates.length && deps.onPayStates) {
            try { deps.onPayStates(row.biomId, row.payStates); } catch (e) {}
          }
          if (row.deleted && row.version > knownVersion(row.biomId)) {
            freshTombstones[row.biomId] = true; // v102: learned as news by this pull — never a heal candidate
            tombstonedIds[row.biomId] = true;
            persistTombstones(); // v100 (Part 6a): learned tombstones persist at once
            /* v106 (Item 3 — PER-DEVICE FRESHNESS): B7's local
               delete is REMOVED. Pre-v106 this branch called
               deps.applyTombstone and the wiring deleted this
               device's local wallet because ANOTHER device had
               tombstoned the ID — silent cross-device coupling:
               one device's ordinary delete wiped every other
               device's local copy. The Chairman's rule is that
               every device is its own fresh system: the pull now
               only LEARNS the tombstone (the knowledge still
               stamps reenrol on this device's own future claims
               and still guards the heal below); it never deletes,
               resurrects or alters a local wallet. The ONE
               exception is this device's OWN Reset/purge: while
               a purge for the ID is outstanding on THIS device
               (deps.purgePending), completing the local removal
               is finishing the user's own wipe, so applyTombstone
               still runs for that ID only. */
            var ownPurge = false;
            try { ownPurge = !!(deps.purgePending && deps.purgePending(row.biomId)); } catch (e) {}
            if (ownPurge) { try { await deps.applyTombstone(row.biomId); } catch (e) {} }
            if (versions) { versions[row.biomId] = row.version; persistVersions(); }
          } else if (row.deleted) {
            tombstonedIds[row.biomId] = true;
            persistTombstones(); // v100 (Part 6a)
          }
        }
        if (blockedIdsChanged) persistBlockedIds();
        if (blockedChanged) deps.onStatus();
        /* v102: with the summary applied, reconcile the local
           banks against it — a profile whose push died is
           re-queued here, on boot and on every later pull. */
        await reconcileProfiles(rowById, freshTombstones);
        /* v103: the same summary is the purge readback — a
           pending-delete item whose ID the server provably
           no longer holds retires here even when its purge's
           own 200 response never reached this device (see
           pendingDeletesReconcile). Optional dep, like the
           heal: rigs and older wiring simply skip it. */
        if (deps.purgeReconcile) { try { await deps.purgeReconcile(rowById); } catch (e) {} }
        return state();
      }).catch(function () { return state(); });
    }

    /* v115 (ACCOUNT GUARD — the Chairman's ruling, 2026-12-01:
       one Biom ID = one account = one palm): a read-only lookup
       of ONE Biom ID in the server summary, for the enrolment
       guard. The enrol flow mints IDs from a LOCAL counter that
       starts at 2841 on every device, so a second device's fresh
       registration re-mints an ID the server already holds; this
       lookup is how the flow learns that BEFORE creating anything.
       Resolves:
       - null — no server knowledge (sync inactive, no credential
         yet, network failure, a refusal): the caller proceeds and
         the API's hand/create guards remain the backstop, so
         offline enrolment is never blocked by a check that could
         not run;
       - { exists:false } — the summary answered and carries no
         LIVE row for the ID (absent entirely, or a tombstone: a
         deleted ID may be re-enrolled through the claim rules);
       - { exists:true, hand, ownerDeviceId, version } — a LIVE
         row: the ID is taken.
       Unlike pull() this mutates NOTHING — no latches, no
       tombstone learning, no reconciliation — it only reads. */
    function serverProfile(biomId) {
      if (!active() || !biomId) return Promise.resolve(null);
      return (async function () {
        var p = prefs();
        var base = String(p.endpoint || '').replace(/\/+$/, '');
        if (!credentialed(p) && p.deviceKey && deps.saveCredential) {
          await bootstrap('no-credential');
          p = prefs();
        }
        if (!credentialed(p)) return null;
        var auth = await authHeaders({ type: 'summary' }, null, false);
        var res = null;
        try {
          res = await deps.fetchFn(base + '/api/profiles?summary=1', { method: 'GET', headers: auth.headers });
        } catch (e) { return null; }
        if (!res || res.status !== 200) return null;
        var j = await readJsonSafe(res);
        learnEpoch(j && j.resetEpoch); // v116: the guard's read teaches the epoch too
        var rows = j && Array.isArray(j.profiles) ? j.profiles : null;
        if (!rows) return null;
        for (var i = 0; i < rows.length; i++) {
          var row = rows[i];
          if (!row || row.biomId !== biomId) continue;
          if (row.deleted === true) return { exists: false, deleted: true };
          return {
            exists: true,
            hand: (row.hand === 'left' || row.hand === 'right') ? row.hand : null,
            ownerDeviceId: typeof row.ownerDeviceId === 'string' ? row.ownerDeviceId : null,
            version: typeof row.version === 'number' ? row.version : 0
          };
        }
        return { exists: false };
      })().catch(function () { return null; });
    }

    /* ---------- v116: server-assigned numbers + presence ----------
       Registration never chooses an account number again (the
       v115 root cause: every device minted from a local counter
       starting at 2841). The enrol flow asks the server to
       assign one — POST /api/profiles/assign, the profile core
       WITHOUT a biomId — and the first registration ever is
       TSGB1. Two paths:
       - assignProfile(person): the online fast path, tried at
         the banking step. Resolves { biomId, version } or null
         (offline, uncredentialed, sealing failed, refused) —
         null is never an error to the caller, it selects the
         pending path.
       - noteAssignment(person): the pending path. The person
         exists locally under a temporary TSGB-PENDING-<n> ID
         with pendingAssignment set; an 'assign' outbox item
         carries the sealed core, and the flush's pre-pass
         (processAssignItems) completes it at the first contact
         that can carry it: queued scans re-key to the real ID
         and deps.onAssigned re-keys the local profile. */
    function isTempId(id) { return typeof id === 'string' && id.indexOf('TSGB-PENDING-') === 0; }
    function assignCoreOf(person) {
      var core = deps.B.syncProfileRecord(person, deps.now());
      if (!core) return null;
      core = augmentProfileCore(core, person); // v118: an assign core carries the duress bank + limits mirror too
      /* The assign route REFUSES a body carrying a biomId —
         assignment means the client does not choose. The
         record stored server-side gets the allocated ID. */
      delete core.biomId;
      delete core.baseVersion;
      return core;
    }
    function sealCore(core) {
      if (!deps.encryptProfileCore) return Promise.resolve(core);
      return Promise.resolve().then(function () { return deps.encryptProfileCore(core); })
        .then(function (sealed) { return sealed || null; })
        .catch(function () { return null; });
    }
    function assignProfile(person) {
      if (!active() || !person) return Promise.resolve(null);
      if (deps.withWriteLock) return deps.withWriteLock(function () { return assignProfileLocked(person); });
      return assignProfileLocked(person);
    }
    function assignProfileLocked(person) {
      return (async function () {
        var p = prefs();
        var base = String(p.endpoint || '').replace(/\/+$/, '');
        if (!credentialed(p) && p.deviceKey && deps.saveCredential) { await bootstrap('no-credential'); p = prefs(); }
        if (!credentialed(p)) return null;
        var draft = {};
        Object.keys(person).forEach(function (k) { draft[k] = person[k]; });
        draft.id = 'TSGB0'; // shape placeholder only — stripped from the wire core below
        var core = assignCoreOf(draft);
        if (!core) return null;
        var sealed = await sealCore(core);
        if (!sealed) return null;
        var auth = await authHeaders({ type: 'assign' }, sealed, true);
        var res = null;
        try { res = await deps.fetchFn(base + '/api/profiles/assign', { method: 'POST', headers: auth.headers, body: JSON.stringify(sealed) }); }
        catch (e) { return null; }
        if (!res || res.status < 200 || res.status >= 300) { commitSeqIfConsumed(res, auth.seq); return null; }
        commitSeq(auth.seq);
        var ack = await readJsonSafe(res);
        learnEpoch(ack && ack.resetEpoch);
        if (!ack || typeof ack.biomId !== 'string' || !ack.biomId) return null;
        await ensureVersions();
        if (versions) { versions[ack.biomId] = typeof ack.version === 'number' ? ack.version : 1; persistVersions(); }
        lastSyncTs = deps.now();
        lastError = '';
        deps.onStatus();
        return { biomId: ack.biomId, version: typeof ack.version === 'number' ? ack.version : 1 };
      })().catch(function () { return null; });
    }
    function noteAssignment(person, coreOpt) {
      if (!active() || !person || !isTempId(person.id)) return Promise.resolve(false);
      var core = coreOpt ? (function () { var c = {}; Object.keys(coreOpt).forEach(function (k) { c[k] = coreOpt[k]; }); delete c.biomId; delete c.baseVersion; return c; })() : assignCoreOf(person);
      if (!core) return Promise.resolve(false);
      var tempId = person.id;
      return sealCore(core).then(function (sealed) {
        if (!sealed) return false;
        return ensureLoaded().then(function () {
          var found = false;
          for (var i = 0; i < queue.length; i++) {
            if (queue[i] && queue[i].type === 'assign' && queue[i].tempId === tempId) { queue[i].record = sealed; found = true; break; }
          }
          if (!found) queue.push({ type: 'assign', tempId: tempId, record: sealed });
          persist();
          scheduleFlush();
          return true;
        });
      }).catch(function () { return false; });
    }
    async function processAssignItems() {
      if (epochStale || !queue) return;
      var has = false;
      for (var i = 0; i < queue.length; i++) { if (queue[i] && queue[i].type === 'assign') { has = true; break; } }
      if (!has) return;
      var p = prefs();
      var base = String(p.endpoint || '').replace(/\/+$/, '');
      if (!credentialed(p) && p.deviceKey && deps.saveCredential) { await bootstrap('no-credential'); p = prefs(); }
      if (!credentialed(p)) return;
      for (var ai = 0; ai < queue.length; ai++) {
        var ait = queue[ai];
        if (!ait || ait.type !== 'assign') continue;
        var aauth = await authHeaders({ type: 'assign' }, ait.record, true);
        var ares = null;
        try { ares = await deps.fetchFn(base + '/api/profiles/assign', { method: 'POST', headers: aauth.headers, body: JSON.stringify(ait.record) }); }
        catch (e) { lastError = 'network unreachable — will retry'; scheduleBackoff(); return; }
        if (ares && ares.status >= 200 && ares.status < 300) {
          commitSeq(aauth.seq);
          var aack = await readJsonSafe(ares);
          learnEpoch(aack && aack.resetEpoch);
          var realId = aack && typeof aack.biomId === 'string' ? aack.biomId : '';
          var tempId = ait.tempId;
          dropItem(ait);
          if (realId && tempId) {
            await ensureVersions();
            if (versions) { versions[realId] = aack && typeof aack.version === 'number' ? aack.version : 1; persistVersions(); }
            /* Every queued record written under the temporary
               ID — the enrol scan above all — is re-keyed to
               the real number before it can be sent. */
            for (var qi = 0; qi < queue.length; qi++) {
              var q = queue[qi];
              if (q && q.record && q.record.biomId === tempId) q.record.biomId = realId;
            }
            if (pendingProfileEmits[tempId]) { pendingProfileEmits[realId] = pendingProfileEmits[tempId]; delete pendingProfileEmits[tempId]; }
            if (deps.onAssigned) { try { deps.onAssigned(tempId, realId, versions ? versions[realId] : 1); } catch (e) {} }
            lastSyncTs = deps.now();
            lastError = '';
          }
          await persist();
          ai = -1;
          continue;
        }
        if (ares && ares.status === 400) {
          /* A core the server will never accept (its shape is
             refused on its merits): drop the item rather than
             wedging every flush on it, and tell the wiring.
             The local profile stays, unassigned — nothing else
             is lost, and a later bank change re-notes the
             assignment through noteProfile's routing. */
          commitSeq(aauth.seq);
          dropItem(ait);
          var aerr = await readJsonSafe(ares);
          if (deps.onAssignRefused) { try { deps.onAssignRefused(ait.tempId, aerr); } catch (e) {} }
          await persist();
          ai = -1;
          continue;
        }
        /* Any other answer — a blocked network's 403, a 409
           after conflict exhaustion, a 5xx: the item STAYS.
           The backoff ladder retries it; the main loop rotates
           it aside for this run. */
        commitSeqIfConsumed(ares, aauth.seq);
        if (ares) lastError = 'server answered ' + ares.status + ' — will retry';
        scheduleBackoff();
        return;
      }
    }
    /* v116 (presence heartbeat): the app's "the app is open"
       ping — UNSIGNED (no sequence consumed, no outbox
       contact), fired by the wiring about every 30 s while
       foregrounded and on foreground/background transitions.
       The server stamps the device registry's presence clock
       + IP and answers the reset epoch, so the heartbeat is
       also the most frequent epoch teacher. A dead
       credential's 401 on this route still carries the epoch,
       and learning it is the wiped device's wipe trigger.
       Never throws; resolves the epoch seen, or null. */
    function presence() {
      var p = prefs();
      if (!p.endpoint || !credentialed(p) || !deps.fetchFn) return Promise.resolve(null);
      var base = String(p.endpoint || '').replace(/\/+$/, '');
      return authHeaders({ type: 'presence' }, null, false).then(function (auth) {
        return deps.fetchFn(base + '/api/devices/presence', { method: 'POST', headers: auth.headers, body: '{}' });
      }).then(function (res) {
        return readJsonSafe(res).then(function (j) {
          if (j) learnEpoch(j.resetEpoch);
          return j && typeof j.resetEpoch === 'number' ? j.resetEpoch : null;
        });
      }).catch(function () { return null; });
    }

    /* v102 (Chairman's order, 2026-11-30 10:43 — his own
       TSG-BIO-2841 never landed): a profile push that DIED is
       re-queued by nothing above. noteProfile fires only on a
       local bank change, and the v100/v101 rescues (the 409
       re-emit, H2) all presuppose a push in flight. His proven
       state was: local bank present, the server tombstone's
       version already adopted locally (versions == the
       tombstone's own version, from the v100 409 adoption),
       outbox EMPTY — every boot pulled, saw the tombstone and
       did nothing, so the profile stayed deleted server-side
       forever. Reconciliation closes the hole: after each
       pull, every LOCAL profile whose server state is missing,
       tombstoned at a version this device has already adopted,
       or live while this device holds no live version for it,
       is re-queued ONCE through the ordinary noteProfile
       machinery (the flush stamps baseVersion / reenrol
       exactly as for any emit, so a tombstone revival carries
       the same combination a fresh enrolment would).
       The guards are the point:
       - a profile or tombstone item for the ID is already
         queued → skip: repeated boots and pulls add nothing
         (idempotent), and a Delete All tombstone in flight is
         never fought;
       - deps.purgePending (the wiring's PendingDeletes) says
         a Reset/purge for the ID is outstanding → skip: the
         user's wipe always wins over a resurrection;
       - the ID is blocked (the terminal blocked set, or this
         device's own-account latch) → skip: a block is never
         overridden by a heal, and the server would refuse a
         blocked bank's push anyway;
       - a tombstone NEWER than the version this device knows
         is a fresh cross-device delete: reconciliation never
         resurrects it. The pull flags those IDs
         (freshTombstones) as it learns them, because it also
         ADOPTS the tombstone's version into the versions map —
         after that adoption the fresh and the long-adopted
         tombstone are indistinguishable by version alone.
         Only a tombstone this pull did NOT learn as news
         (already adopted on an earlier boot, row.version <=
         knownVersion) can pair with a surviving local bank,
         and that pairing is exactly the dead-push state.
       - v106 (Item 3): even an adopted tombstone is healed
         only when THIS device's local enrolment postdates it
         (enrolledAt > deletedTs) — see the row.deleted branch
         below. A stale local copy of someone else's wiped
         wallet is left exactly as it is: not deleted (the
         pull never deletes), not resurrected (the wipe wins).
       Invisible by design (the fully-automatic sync order,
       2026-11-30 00:24): no UI, no status text, no new latch —
       the state() shape is unchanged. Without the optional
       loadLocalPeople dep (rigs, older wiring) reconciliation
       is a no-op. Resolves the number of pushes re-queued. */
    function reconcileProfiles(rowById, freshTombstones) {
      if (!deps.loadLocalPeople) return Promise.resolve(0);
      return Promise.resolve().then(function () { return deps.loadLocalPeople(); }).then(function (people) {
        if (!Array.isArray(people)) return 0;
        var queuedIds = {};
        (queue || []).forEach(function (it) {
          if (it && it.type !== 'scan' && it.record && it.record.biomId) queuedIds[it.record.biomId] = true;
        });
        var healed = 0;
        people.forEach(function (person) {
          if (!person || !person.id || !person.palmProfile) return;
          var id = person.id;
          if (queuedIds[id]) return;
          var purging = false;
          try { purging = !!(deps.purgePending && deps.purgePending(id)); } catch (e) {}
          if (purging) return;
          if (isBlocked(id)) return;
          if (blocked && blockedBiomId === id) return;
          var row = rowById ? rowById[id] : null;
          var needed = false;
          if (!row) needed = true; // missing server-side (a purged file, or a bank that never landed)
          else if (row.deleted) {
            /* v106 (Item 3): the heal of an adopted tombstone is
               now CLAIM-BOUND on this side too, mirroring the
               API's v106 binding. This device may re-queue the
               claim only when its LOCAL enrolment postdates the
               tombstone (person.enrolledAt > row.deletedTs) —
               i.e. this device itself banked a fresh enrolment
               after the wipe, the Chairman's exact 2841 shape
               (laptop enrolment 13:52, tombstone 25 Nov). A
               local copy enrolled BEFORE another device's later
               delete is never resurrected by a pull: the wipe
               wins, and the local wallet simply stays local
               (per-device freshness — it is not deleted either).
               A person row with no enrolment stamp (none the
               current app creates) keeps the v102 behaviour. */
            var enrAt = typeof person.enrolledAt === 'number' ? person.enrolledAt : null;
            var delTs = typeof row.deletedTs === 'number' ? row.deletedTs : 0;
            needed = !(freshTombstones && freshTombstones[id]) && row.version <= knownVersion(id) && (enrAt === null || enrAt > delTs);
          }
          else needed = !(versions && typeof versions[id] === 'number' && versions[id] > 0); // live row this device holds no live version for
          if (!needed) return;
          if (row && row.deleted) { tombstonedIds[id] = true; persistTombstones(); }
          if (noteProfile(person)) { healed++; queuedIds[id] = true; }
        });
        return healed;
      }).catch(function () { return 0; });
    }

    /* Queue one tombstone per person (the Delete All Data flow).
       Resolves the number queued. Existing queued profile items
       for the same Biom ID are replaced — a tombstone is the
       newest truth about that bank. */
    function queueTombstones(people) {
      if (!active()) return Promise.resolve(0);
      var list = Array.isArray(people) ? people : [];
      return ensureLoaded().then(function () {
        var n = 0;
        list.forEach(function (person) {
          if (!person || !person.id) return;
          queue = queue.filter(function (it) { return !(it.type !== 'scan' && it.record && it.record.biomId === person.id); });
          queue.push({ type: 'tombstone', record: { biomId: person.id, deleted: true, deletedTs: deps.now() } });
          n++;
        });
        if (n) persist();
        return n;
      });
    }
    /* v73 (Seat 1 F2): drop every queued NON-SCAN item for one
       Biom ID (profile upserts and tombstones alike) and persist.
       Profile deletion calls this in EVERY branch: a queued
       upsert left behind by a sync-off delete would otherwise
       flush the deleted bank back to the server when sync
       returns. Scan items carry no bank and are untouched,
       mirroring the queueTombstones filter. Resolves the
       number of items removed. */
    function purgeProfile(biomId) {
      if (!biomId) return Promise.resolve(0);
      return ensureLoaded().then(function () {
        var before = queue.length;
        queue = queue.filter(function (it) { return !(it.type !== 'scan' && it.record && it.record.biomId === biomId); });
        var removed = before - queue.length;
        if (removed) persist();
        return removed;
      });
    }
    function pendingItems() { return queue ? queue.slice() : []; }

    /* The settings card's Test connection: ask the server who
       this device is (GET /api/devices/me — a read that writes
       nothing and reveals nothing about other devices) and
       answer in plain words. In shared-key mode there is no
       credential to test yet — the honest answer says the
       device registers on its next sync. */
    function testConnection() {
      var p = prefs();
      if (!p.endpoint) return Promise.resolve({ ok: false, message: 'No server endpoint is set yet.' });
      var base = String(p.endpoint || '').replace(/\/+$/, '');
      var start = Promise.resolve(false);
      if (!credentialed(p) && p.deviceKey && deps.saveCredential) start = bootstrap('no-credential');
      return start.then(async function () {
        p = prefs();
        if (!credentialed(p)) {
          if (deps.registrationOnlyKey) return { ok: false, message: 'This device could not register with the server yet. Registration is automatic and retries in the background — scans stay queued safely on this device meanwhile, and nothing is lost.' };
          if (p.deviceKey) return { ok: true, message: 'Shared-key mode: this device registers its own credential on the next sync — tap Sync now to register it now.' };
          return { ok: false, message: 'No device credential and no shared key are set.' };
        }
        var res = null;
        try {
          var tcHeaders = { 'x-device-id': p.deviceId, 'x-device-key': p.deviceSecret };
          if (deps.appVersion) tcHeaders['x-app-version'] = deps.appVersion; // v113: registry build stamp on this contact too
          res = await deps.fetchFn(base + '/api/devices/me', {
            method: 'GET',
            headers: tcHeaders
          });
        } catch (e) {
          return { ok: false, message: 'Network unreachable — check the endpoint URL and try again.' };
        }
        if (res && res.status === 200) {
          var j = await readJsonSafe(res);
          learnEpoch(j && j.resetEpoch); // v116: epoch teacher
          return { ok: true, message: 'Connected — this device is registered' + (j && j.label ? ' as "' + j.label + '"' : '') + ' and is not revoked.' };
        }
        if (res && res.status === 403) {
          /* v79 (F1): the /me denial now carries the block when
             the revocation is a block's side effect — the words
             here must name the ACCOUNT, not only the device. */
          var j403 = await readJsonSafe(res);
          var own403 = null;
          try { own403 = deps.ownBiomId ? deps.ownBiomId() : null; } catch (e) {}
          if (j403 && j403.blocked === true && (!deps.ownBiomId || own403 === (j403.biomId || ''))) {
            blocked = true; blockedBiomId = j403.biomId || own403 || '';
            deps.onStatus();
            return { ok: false, message: 'This account has been blocked on the server. Scans, payments and sync for this account are stopped until an admin unblocks it.' };
          }
          if (isOwnershipRefusal(j403)) {
            /* v99: the ownership refusal on the /me path too —
               its own latch and its own words, never revoked. */
            bankOwnedElsewhere = true;
            deps.onStatus();
            return { ok: false, message: 'The server holds this palm bank under another device — this device has NOT been revoked. Sync is stopped until the bank ownership is resolved; then Save settings here and tap Sync now.' };
          }
          revoked = true;
          deps.onStatus();
          return { ok: false, message: 'This device has been revoked on the server. Sync is stopped until the server admin un-revokes it, or you register again with the shared key.' };
        }
        if (res && res.status === 401) return { ok: false, message: 'The server refused this device credential — check the device ID and secret, or clear them and register again with the shared key.' };
        return { ok: false, message: 'The server answered ' + (res ? res.status : 'no response') + ' — try again shortly.' };
      });
    }

    function state() {
      return {
        on: !!prefs().on, configured: configured(),
        /* P7: the count and kinds describe the VISIBLE queue —
           items a running flush rotated aside are still queued
           truth, and a failed local save is named, not hidden. */
        queued: visibleQueue().length,
        persistError: persistError,
        /* v113: owner-visible outbox truth — the running shell
           build and the KINDS of the items still queued. Until
           now the queue was a count and the build was invisible
           (it reached the server only on a landed record), so a
           field night like 2026-12-01 — a stale shell burning
           one sequence per open behind a parked emit — could
           only be diagnosed from a registry inference. The
           owner surface (statusText, the Scan Sync card) reads
           both from here; nothing customer-facing changes. */
        build: deps.appVersion || null,
        /* v116: the reset-epoch truth for the owner surface —
           the epoch this device has adopted, and whether a
           newer server epoch has made its local data stale
           (the wiring wipes on that signal). */
        resetEpoch: resetEpochLocal,
        epochStale: epochStale,
        queuedKinds: visibleQueue().map(function (it) { return it && it.type ? it.type : 'unknown'; }),
        keyRejected: keyRejected, revoked: revoked, bankOwnedElsewhere: bankOwnedElsewhere || anyParkedItem(), seqDesync: seqDesync,
        blocked: blocked, blockedBiomId: blockedBiomId,
        /* v89: the own block's story, for the wallet banner. */
        blockedReason: blockedReason, blockedTs: blockedTs, blockedBy: blockedBy,
        lastSyncTs: lastSyncTs, lastError: lastError,
        /* v88: the retry loop's live state — a scheduled retry
           is a fact the UI and the suites can read, not a hope. */
        retryScheduled: !!retryTimer, retryDelaySec: retryDelaySec, retryAttempt: retryAttempt
      };
    }
    /* v88: the honest sync indicator — one plain-words state
       for the persistent indicator on the record-creating
       surfaces (Phase 0 gap 4 + 6: latches were silent
       kill-switches and the queue was visible only in owner
       Settings). Every state carries What; the stopped states
       also carry Next — the step that revives sync. Blocked
       keeps the frozen v79 semantics: it is reported, never
       worked around. isOnline is the optional wiring dep
       (navigator.onLine); absent it, a queued record with a
       network error reads as pending-with-retry, which is the
       truth either way. */
    function indicator() {
      var p = prefs();
      if (!p.on) return { kind: 'off', text: 'Sync off', next: '' };
      if (!(p.endpoint && hasCred(p))) return { kind: 'setup', text: 'Sync needs setup', next: 'Open Scan Sync settings and add the server endpoint and device key.' };
      if (blocked) return { kind: 'blocked', text: 'Sync stopped — this account is blocked', next: 'An admin must unblock this account before its records can sync.' };
      if (bankOwnedElsewhere || anyParkedItem()) return { kind: 'error', text: 'Bank update held — this palm bank belongs to another device', next: 'This device has NOT been revoked, and scan records still sync. Once the bank ownership is resolved on the server, Save settings in Scan Sync, then tap Sync now to retry the bank update.' };
      if (revoked) return { kind: 'error', text: 'Sync stopped — this device was revoked', next: 'Ask the server admin to un-revoke this device, or register again in Scan Sync settings.' };
      if (keyRejected) return { kind: 'error', text: 'Sync stopped — the server rejected this device key', next: 'Check the device key in Scan Sync settings, then Save settings.' };
      if (seqDesync) return { kind: 'error', text: 'Sync stopped — this device needs re-registering', next: 'Save settings in Scan Sync, then tap Sync now.' };
      var n = queue ? queue.length : 0;
      var offline = false;
      try { offline = typeof deps.isOnline === 'function' && deps.isOnline() === false; } catch (e) {}
      if (offline) return { kind: 'offline', text: n ? (n + ' pending — offline, will send when back') : 'Offline — will send when back', next: '' };
      if (n) return { kind: 'pending', text: n + (n === 1 ? ' record' : ' records') + ' pending — sending now, with automatic retry if the network fails', next: '' };
      if (lastError) return { kind: 'pending', text: 'Sync needs attention — ' + lastError, next: '' };
      return { kind: 'synced', text: lastSyncTs ? 'Synced' : 'Synced — nothing waiting', next: '' };
    }
    function statusText() {
      var s = state();
      if (!s.on) return 'Off';
      if (!s.configured) return 'On — endpoint URL and device key needed';
      if (s.blocked) return 'This account has been blocked — the server refuses its scans, profile updates and payments, and sync for this account is stopped, until an admin unblocks it';
      if (s.bankOwnedElsewhere) return 'Bank update held — the server holds this palm bank under another device. This device has NOT been revoked and scan records still sync; once the bank ownership is resolved, Save settings in Scan Sync, then tap Sync now to retry the bank update';
      if (s.revoked) return 'This device has been revoked on the server — sync is stopped until the server admin un-revokes it or this device registers again';
      if (s.keyRejected) return 'Key rejected by the server — check the device key, then Save settings';
      if (s.seqDesync) return 'This device needs re-registering — its signing sequence is out of step. Save settings, then tap Sync now';
      var base = s.lastSyncTs ? ('Last synced ' + new Date(s.lastSyncTs).toLocaleTimeString()) : 'Not synced yet';
      /* v113: the owner card also names the running build and,
         when anything waits, what kinds of items they are — the
         two facts the v112 night needed and could not see. */
      return base + ' · ' + s.queued + ' queued' + (s.queued && s.queuedKinds.length ? ' (' + s.queuedKinds.join(', ') + ')' : '') + (s.build ? ' · Build ' + s.build : '') + (s.lastError ? ' · ' + s.lastError : '') + (s.persistError ? ' · ' + s.persistError : '');
    }
    function settingsChanged() {
      keyRejected = false;
      revoked = false;
      bankOwnedElsewhere = false; // v99: a settings Save is the resolve-and-retry step for the ownership latch too (his restore path)
      /* v110: the same deliberate Save un-parks parked profile
         emits, so each gets exactly one fresh attempt; a fresh
         refusal re-parks it (one seq per deliberate Save —
         the owner's explicit action, never a loop). */
      if (queue) { var unparkedAny = false; for (var uq = 0; uq < queue.length; uq++) { if (queue[uq] && queue[uq].parked) { delete queue[uq].parked; unparkedAny = true; } } if (unparkedAny) persist(); }
      seqDesync = false;
      retryAttempt = 0; // v88: a settings save is a fresh start for the backoff ladder too
      blocked = false;
      blockedBiomId = '';
      blockedReason = null; blockedTs = null; blockedBy = null;
      if (lastError === 'key rejected' || lastError === 'device revoked' || lastError === 'bank belongs to another device' || lastError === 'signing sequence out of step' || lastError === 'account blocked') lastError = '';
      deps.onStatus();
    }
    function reset() {
      queue = [];
      keyRejected = false;
      revoked = false;
      bankOwnedElsewhere = false; // v99
      seqDesync = false;
      blocked = false;
      blockedBiomId = '';
      blockedIds = {};
      blockedIdsPromise = null;
      persistBlockedIds();
      versions = null;
      versionsPromise = null;
      tombstonedIds = {};
      tombstonesPromise = null;
      tombstonesLoaded = false;
      reemit409 = {};
      persistTombstones(); // v100 (Part 6a): the persisted map is emptied with the engine
      /* v116: a local wipe clears the stale latch (the fresh
         world re-learns the epoch on its first contact) but
         NOT the adopted epoch itself — the server's epoch is
         not this device's to forget. */
      epochStale = false;
      epochNotified = false;
      lastSyncTs = 0;
      lastError = '';
      retryAttempt = 0;
      retryDelaySec = 0;
      flushAgain = false;
      if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
      if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
      // Persist AFTER any in-flight persist of the old queue, so
      // the emptied outbox is the final state (see wireWipeData).
      persist();
    }
    return {
      noteScan: noteScan, noteScanTracked: noteScanTracked, noteProfile: noteProfile, flush: flush, pull: pull,
      notePayment: notePayment, cancelPayment: cancelPayment,
      claimProfile: claimProfile, fetchBanks: fetchBanks,
      serverProfile: serverProfile,
      assignProfile: assignProfile, noteAssignment: noteAssignment,
      presence: presence, adoptEpoch: adoptEpoch, ensureEpoch: ensureEpoch,
      noteResearch: noteResearch, dropResearch: dropResearch,
      queueTombstones: queueTombstones, purgeProfile: purgeProfile, pendingItems: pendingItems,
      testConnection: testConnection,
      scheduleFlush: scheduleFlush, state: state, statusText: statusText,
      indicator: indicator, onOnline: onOnline, onVisible: onVisible, revive: revive,
      healDesync: healDesync,
      settingsChanged: settingsChanged, reset: reset, ensureLoaded: ensureLoaded,
      isBlocked: isBlocked,
      blockedInfo: blockedInfo,
      ensureBlockedIds: ensureBlockedIds
    };
  }

  /* SYNC-ENGINE-END */

  /* RESEARCH-ENGINE-BEGIN — createBiomResearch is a pure factory
     over its deps, like the sync engine: the consent-gated frame
     buffer behind the v81 simulation/research mode. Its rules
     are the release's privacy spine, and they are all here:

     - NOTHING is captured unless deps.getConsent() reports the
       user's affirmative opt-in at the moment of the tap. With
       consent off, tapFrame is a strict no-op — not even a
       canvas copy is made, so a non-consented user's scan path
       is exactly the pre-v81 path.
     - The buffer holds at most MAX_FRAMES downscaled copies of
       frames the scan pipeline itself consumed (tapped by the
       enrolment burst and the verify/identify stream steps at
       the moment of analysis), spaced at least MIN_GAP_MS
       apart, and expires after BUFFER_TTL_MS so one scan's
       frames can never ride a later scan's record.
     - attach() runs when a scan record is noted: it packages
       the buffered frames against THAT scan's kind and result,
       clears the buffer either way, and queues the bundle via
       deps.queueBundle — unless the account is blocked (a
       blocked user's frames are not collected) or the record
       itself is a blocked verdict.
     - Encoding (JPEG, MAX_DIM cap) happens in attach — after
       the scan's verdict, on the fire-and-forget noteScan
       path — never inside the scan loop. The only in-loop
       cost is the bounded canvas copy itself, at most
       MAX_FRAMES times per scan. */
  function createBiomResearch(deps) {
    var MAX_FRAMES = 3;
    var MIN_GAP_MS = 250;
    var BUFFER_TTL_MS = 45000;
    var MAX_DIM = 480;
    var JPEG_QUALITY = 0.72;
    var buffer = [];
    var lastTapTs = 0;
    var bufferStartTs = 0;

    function consentOn() {
      try { return deps.getConsent() === 'on'; } catch (e) { return false; }
    }
    function clearBuffer() { buffer = []; lastTapTs = 0; bufferStartTs = 0; }

    function tapFrame(src) {
      if (!consentOn()) return false;
      if (!src || !src.width || !src.height) return false;
      var now = deps.now();
      if (buffer.length && now - bufferStartTs > BUFFER_TTL_MS) clearBuffer();
      if (buffer.length >= MAX_FRAMES) return false;
      if (buffer.length && now - lastTapTs < MIN_GAP_MS) return false;
      var scale = Math.min(1, MAX_DIM / Math.max(src.width, src.height));
      var c = null;
      try {
        c = deps.makeCanvas(Math.max(1, Math.round(src.width * scale)), Math.max(1, Math.round(src.height * scale)));
        if (!c) return false;
        c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
      } catch (e) { return false; }
      if (!buffer.length) bufferStartTs = now;
      buffer.push(c);
      lastTapTs = now;
      return true;
    }

    function attach(fields) {
      var frames = buffer;
      var stale = buffer.length > 0 && (deps.now() - bufferStartTs > BUFFER_TTL_MS);
      clearBuffer();
      if (stale) return false;
      if (!consentOn()) return false;
      if (!frames.length) return false;
      if (!fields || typeof fields.kind !== 'string' || !fields.kind) return false;
      try { if (deps.isBlocked && deps.isBlocked()) return false; } catch (e) { return false; }
      if (typeof fields.result === 'string' && /blocked/i.test(fields.result)) return false;
      /* v81 (seat-fix): the SUBJECT rule — consent is the
         device user's own, so only the device user's OWN palm
         is ever collected. deps.subjectAllowed decides per
         scan (own-session scans and self-registration pass;
         a customer scanned at a terminal, an identified third
         party, a field-test volunteer do not). Absent the dep
         the module fails CLOSED. */
      try { if (!deps.subjectAllowed || !deps.subjectAllowed(fields)) return false; } catch (e) { return false; }
      var encoded = [];
      for (var i = 0; i < frames.length; i++) {
        try {
          var url = frames[i].toDataURL('image/jpeg', JPEG_QUALITY);
          if (typeof url === 'string' && url.indexOf('data:image/jpeg;base64,') === 0) {
            encoded.push({ data: url, w: frames[i].width, h: frames[i].height });
          }
        } catch (e) {}
      }
      if (!encoded.length) return false;
      return deps.queueBundle({
        researchId: deps.getResearchId(),
        consent: true,
        kind: fields.kind,
        result: typeof fields.result === 'string' ? fields.result : '',
        fieldTest: fields.fieldTest === true,
        deviceClass: deps.deviceClass(),
        ts: deps.now(),
        frames: encoded
      });
    }

    function pendingFrames() { return buffer.length; }
    return {
      tapFrame: tapFrame, attach: attach, clearBuffer: clearBuffer,
      pendingFrames: pendingFrames, consentOn: consentOn
    };
  }
  /* RESEARCH-ENGINE-END */

  /* SYNC-SIGNER-BEGIN — the app-side request signer (v62, B4).
     Must produce byte-identical signatures to the server's
     lib/canonical.js; tests/v62-server-trust.test.js pins one
     HMAC test vector through BOTH implementations. Canonical
     JSON: object keys sorted recursively, arrays in order, no
     whitespace. The HMAC key is the raw SHA-256 of the device
     secret; the signed message is
       deviceId \n seq \n METHOD \n path \n sha256hex(canonical body)
     The secret itself never leaves the device — only the
     signature does. WebCrypto only; without it the signer
     returns null and the engine sends the credential unsigned
     (the server then refuses, if the device requires signing,
     and the status line says so — fail-closed, never silent). */
  function biomCanonicalJson(v) {
    if (v === null || v === undefined) return 'null';
    if (typeof v === 'number' || typeof v === 'boolean') return JSON.stringify(v);
    if (typeof v === 'string') return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map(biomCanonicalJson).join(',') + ']';
    if (typeof v === 'object') {
      return '{' + Object.keys(v).sort().map(function (k) {
        return JSON.stringify(k) + ':' + biomCanonicalJson(v[k]);
      }).join(',') + '}';
    }
    return 'null';
  }
  function biomHex(buf) {
    return Array.prototype.map.call(new Uint8Array(buf), function (b) {
      return ('0' + b.toString(16)).slice(-2);
    }).join('');
  }
  function biomSignRequest(secret, deviceId, seq, method, path, body) {
    if (!window.crypto || !crypto.subtle || !window.TextEncoder) return Promise.resolve(null);
    var enc = new TextEncoder();
    return crypto.subtle.digest('SHA-256', enc.encode(String(secret))).then(function (keyBytes) {
      return crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    }).then(function (key) {
      return crypto.subtle.digest('SHA-256', enc.encode(body === null || body === undefined ? '' : biomCanonicalJson(body))).then(function (bodyHash) {
        var msg = String(deviceId) + '\n' + String(seq) + '\n' + String(method) + '\n' + String(path) + '\n' + biomHex(bodyHash);
        return crypto.subtle.sign('HMAC', key, enc.encode(msg)).then(function (sig) { return biomHex(sig); });
      });
    }).catch(function () { return null; });
  }
  /* SYNC-SIGNER-END */

  function syncPrefGet(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function syncPrefSet(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) {} }
  function syncUuid() {
    try { if (window.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) {}
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0;
      return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
    });
  }
  /* v63 (Seat 2): sync is ON by default and zero-setup. The
     endpoint is baked in (it is not a secret), and the app
     ships a REGISTRATION-ONLY bootstrap key: its only server
     power is POST /api/devices, after which this device signs
     with its own credential exactly as v62. The legacy shared
     DEVICE_KEY is no longer read by the app at all — a stored
     biomSyncDeviceKey pref from v62 is ignored (the credential
     it registered is what the device uses). The bootstrap key
     value below must match the BOOTSTRAP_KEY env var on the
     API project; until that env var exists, registration fails
     closed and the sync queue holds (see the engine guard). */
  /* v79: the blocked-state copy, in one place so every surface
     says the same thing. The terminal line is the Chairman's
     own sentence (2026-11-27): a blocked palm at a merchant
     must be told plainly that its palm scanning is blocked —
     never a vague failure. */
  var BLOCKED_TERMINAL_LINE = 'Palm scanning failed — your palm scanning is blocked.';
  var BLOCKED_ACCOUNT_LINE = 'This account has been blocked. Palm scans, payments and adding money are stopped until an admin unblocks it.';
  /* v89 (Chairman ruling, 2026-11-28): the block must be VISIBLE
     in the person's own wallet, with its reason — never a silent
     refusal. blockedReasonLine renders the server's recorded
     reason, or an honest absence when none was recorded. */
  function blockedInfoFor(personId) {
    try { return Sync.blockedInfo(personId); } catch (e) { return null; }
  }
  function blockedReasonLine(info) {
    if (info && typeof info.reason === 'string' && info.reason) return 'Reason: ' + info.reason;
    return 'No reason was recorded for this block.';
  }
  function blockedCardHTML(info) {
    return '<h3>Your account has been blocked</h3>'
      + '<p class="blockedreason">' + esc(blockedReasonLine(info)) + '</p>'
      + '<p class="sub" style="margin:0">You can open and view your wallet, but Add Money, Biom Pay and palm scans are stopped until the block is removed.</p>';
  }
  var SYNC_DEFAULT_ENDPOINT = 'https://tsg-biom-api.vercel.app';
  var SYNC_BOOTSTRAP_KEY = '7d969f9a4e4a3a232477d952cbfe3c2a4271d41d83071aec';
  /* v108: the cross-context write lock. Every sequence-
     allocating path in this app — the sync flush (via the
     engine's withWriteLock dep), the payments rail, the
     pending-purge sender — runs inside this one Web Lock
     ('biom-sync-write'), so two live contexts of the app on
     one browser (two tabs, or the two page generations around
     a self-update reload) can never interleave signed requests
     on the sequence counters they share through localStorage.
     Web Locks are not re-entrant, so a depth counter lets a
     nested call from the SAME context (a payments desync
     retry re-entering the flush) run inline — that context
     already owns the serialisation. Where the Web Locks API
     is unavailable the work runs unlocked, exactly as before
     v108. */
  var syncWriteLockDepth = 0;
  function biomSyncWriteLock(fn) {
    if (syncWriteLockDepth > 0) return Promise.resolve().then(fn);
    try {
      if (typeof navigator !== 'undefined' && navigator.locks && typeof navigator.locks.request === 'function') {
        return navigator.locks.request('biom-sync-write', function () {
          syncWriteLockDepth++;
          return Promise.resolve().then(fn).then(
            function (v) { syncWriteLockDepth--; return v; },
            function (e) { syncWriteLockDepth--; throw e; });
        });
      }
    } catch (e) {}
    return Promise.resolve().then(fn);
  }
  var Sync = createBiomSync({
    B: B,
    modelId: B.PALMNET_MODEL_ID,
    appVersion: BUILD_STAMP, // v103: records carry the real release stamp, not the frozen data version
    /* v74: the sync engine stamps each scan record with the
       real duration its on-screen timer measured. */
    scanDurationMs: function (kind) { return scanDurationForKind(kind); },
    /* v108: the cross-context write lock (see biomSyncWriteLock
       above) serialises every flush run against the payments
       rail, the purge sender and any second live context. */
    withWriteLock: biomSyncWriteLock,
    registrationOnlyKey: true,
    /* v78: the sync engine latches its blocked state only for
       THIS device's own profile — the signed-in wallet person.
       A merchant terminal pulling summaries for every customer
       must never latch a stranger's block as its own. */
    ownBiomId: function () { var me = walletSessionPerson(); return me ? me.id : null; },
    /* v81 (seat-fix): the sync engine re-checks research
       consent at SEND time through this dep — a withdrawal
       that lands while a bundle is queued or in flight drops
       it in the flush loop, so nothing leaves the device after
       the user was told collection stopped. */
    researchConsentOn: function () { return researchConsentState() === 'on'; },
    getPrefs: function () {
      return {
        on: syncPrefGet('biomSyncOn') !== '0',
        endpoint: syncPrefGet('biomSyncEndpoint') || SYNC_DEFAULT_ENDPOINT,
        deviceKey: SYNC_BOOTSTRAP_KEY,
        deviceId: syncPrefGet('biomSyncDeviceId'),
        deviceSecret: syncPrefGet('biomSyncDeviceSecret'),
        label: syncPrefGet('biomSyncLabel') || 'Chairman phone'
      };
    },
    loadOutbox: function () { return DB.getMeta('syncOutbox', []); },
    saveOutbox: function (items) { return DB.setMeta('syncOutbox', items); },
    /* v62: the bank versions this device last saw acknowledged
       by the server, one meta row beside the outbox. */
    loadVersions: function () { return DB.getMeta('syncVersions', {}); },
    /* v100 (Part 6a): the tombstone knowledge persists in its
       own meta row beside the versions, and the 409 re-emit
       reads the current local bank by ID. */
    loadTombstones: function () { return DB.getMeta('syncTombstonedIds', {}); },
    saveTombstones: function (m) { return DB.setMeta('syncTombstonedIds', m); },
    loadPerson: function (biomId) { return DB.get('people', biomId); },
    /* v102: boot-time reconciliation (see reconcileProfiles in
       the engine) reads every local bank, and asks the
       pending-purge registry before reviving any of them — a
       Reset whose server purge is still outstanding must never
       be undone by a heal. PendingDeletes is defined below;
       the dep runs only at pull time, long after it exists. */
    loadLocalPeople: function () { return DB.all('people'); },
    purgePending: function (biomId) { return PendingDeletes.has(biomId); },
    /* v103: the pull tail's purge readback — the wiring
       supplies the local bank IDs (the module's own guard
       against retiring an item under a live local bank) and
       the module decides from the summary. Runs only at pull
       time, long after PendingDeletes exists. */
    purgeReconcile: function (rowById) {
      return DB.all('people').then(function (people) {
        var local = {};
        (people || []).forEach(function (p) { if (p && p.id) local[p.id] = true; });
        return PendingDeletes.reconcile(rowById, local);
      }).catch(function () { return 0; });
    },
    saveVersions: function (v) { return DB.setMeta('syncVersions', v); },
    /* v79: the terminal blocked set — Biom IDs this device
       knows are blocked (learned from pulls and blocked flush
       refusals), one meta row beside the versions. */
    loadBlockedIds: function () { return DB.getMeta('syncBlockedIds', {}); },
    saveBlockedIds: function (m) { return DB.setMeta('syncBlockedIds', m); },
    /* v116: the reset epoch's persistence — one meta row
       beside the versions, surviving exactly like they do.
       hasLocalData answers from the people store (the epoch
       rule: stale only matters when there is something to
       wipe). onEpochReset runs the wiring's server-reset wipe
       (applyServerReset, below the factory call).
       onAssigned completes a pending number assignment: the
       local profile is re-keyed from its temporary ID to the
       server-assigned TSGB<n>, the enrol scan held on the
       person is noted under the real ID, and the profile is
       re-noted so any bank change since the assign core was
       sealed lands as the next version. */
    loadEpoch: function () { return DB.getMeta('syncResetEpoch', 0); },
    saveEpoch: function (n) { return DB.setMeta('syncResetEpoch', n); },
    hasLocalData: function () { return peopleCache.length > 0; },
    onEpochReset: function (epoch) { applyServerReset(epoch); },
    onAssigned: function (tempId, realId) {
      DB.all('people').then(function (rows) {
        var row = null;
        (rows || []).forEach(function (r) { if (r && r.id === tempId) row = r; });
        if (!row) return;
        var held = row.pendingEnrol || null;
        delete row.pendingEnrol;
        delete row.pendingAssignment;
        row.id = realId;
        row.biomId = realId;
        DB.remove('people', tempId).then(function () { return DB.put('people', row); }).then(function () {
          var ix = peopleCache.findIndex(function (x) { return x.id === tempId; });
          if (ix !== -1) peopleCache[ix] = row;
          if (walletSessionId === tempId) walletSessionId = realId;
          if (held && held.scan) { held.scan.biomId = realId; try { Sync.noteScan(held.scan, held.spoof || null, held.quality || null); } catch (e) {} }
          Sync.noteProfile(row);
          refreshAll();
        }).catch(function () {});
      }).catch(function () {});
    },
    onAssignRefused: function () { /* the profile stays local and unassigned; the next bank change re-notes the assignment */ },
    /* v62: the signing sequence is a device pref — it must
       survive restarts exactly, or every boot would desync. */
    getSeq: function () { var n = parseInt(syncPrefGet('biomSyncSeq'), 10); return isFinite(n) && n > 0 ? n : 0; },
    setSeq: function (n) { syncPrefSet('biomSyncSeq', String(n)); },
    saveCredential: function (deviceId, secret) {
      syncPrefSet('biomSyncDeviceId', deviceId);
      syncPrefSet('biomSyncDeviceSecret', secret);
      if ($('syncDeviceId')) $('syncDeviceId').value = deviceId;
      if ($('syncDeviceSecret')) $('syncDeviceSecret').value = secret;
    },
    signRequest: function (secret, deviceId, seq, method, path, body) {
      return biomSignRequest(secret, deviceId, seq, method, path, body);
    },
    /* v106 (Item 3): the sync engine stamps this device's class
       on issuance, scan records and profile writes. */
    deviceKind: function () { return biomDeviceKind(); },
    /* v62 (B7) — v106 narrowing (Item 3): the engine now calls
       this ONLY to complete this device's OWN outstanding
       Reset/purge (its purgePending dep said so in the pull);
       a foreign device's tombstone no longer removes anything
       here. The removal itself is unchanged. */
    applyTombstone: function (biomId) {
      /* v101: never remove a local bank whose profile push is
         still in the outbox. A pull can land in the window
         between a fresh enrolment and its first flush; deleting
         the row there destroyed the very bank the queued push
         was carrying (and starved the 409 re-emit, which re-read
         the row). With a push in flight the conflict resolves
         through the push itself — the 409 adoption + reenrol
         re-emit — so the removal is skipped for this pull. */
      return DB.getMeta('syncOutbox', []).then(function (items) {
        var inflight = (Array.isArray(items) ? items : []).some(function (it) {
          return it && it.type === 'profile' && it.record && it.record.biomId === biomId;
        });
        if (inflight) return;
        return DB.remove('people', biomId).then(function () {
          renderDashboard();
          fillTerminalPeople();
          renderWallet();
          toast('A palm bank was deleted on another device and has been removed here too.');
        });
      });
    },
    onProfileConflict: function () { renderSyncStatus(); },
    /* v118: demo-payment reconciliation — the engine hands the
       wiring the server's payment truth (a landed payment's
       view, a landing refusal, a pull's payStates) and the
       wiring owns the transactions store it lands on. */
    onPaymentState: function (view) { applyServerPayView(view); },
    onPaymentRefused: function (record) { reverseRefusedPayment(record); },
    onPayStates: function (biomId, states) { applyPulledPayStates(biomId, states); },
    fetchFn: function (url, opts) { return fetchWithTimeout(url, opts, 20000); }, // v77: bounded — a stalled sync can never hang the app
    /* v88: the indicator's offline leg reads the browser's own
       connectivity flag through this dep (the engine stays pure). */
    isOnline: function () { return typeof navigator === 'undefined' || navigator.onLine !== false; },
    now: function () { return Date.now(); },
    uuid: syncUuid,
    onStatus: function () { renderSyncStatus(); },
    encryptProfileCore: function (core) { return Vault.encryptProfileCore(core); }
  });

  /* ---------------- v81: simulation / research mode ----------------
     The Chairman's design (2026-11-27): real scan photos from
     real use, collected only with the user's explicit opt-in,
     so the TSG own detector can be judged on real data. The
     consent state is a device pref in the sync-pref discipline:
     biomResearchConsent holds '1' (opted in) or '0' (declined /
     withdrawn); absent means undecided, and undecided is OFF.
     The anonymous research ID is generated once, on first
     opt-in, and is the only link a frame bundle ever carries. */
  function researchConsentState() {
    var v = syncPrefGet('biomResearchConsent');
    return v === '1' ? 'on' : v === '0' ? 'off' : 'unset';
  }
  /* v106 (Item 3): this device's class from the browser's own
     signals — user-agent first, then touch/pointer/screen
     hints for the UA-less cases. A closed enum ('phone' /
     'tablet' / 'desktop'); it is the browser's self-report,
     stamped on device issuance, scan records and profile
     writes so a readout can state the physical class without
     trusting the free-text device label. */
  function biomDeviceKind() {
    var ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
    if (/iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) return 'tablet';
    if (/Mobi|iPhone|Android/i.test(ua)) return 'phone';
    var touch = 0, coarse = false, small = false;
    try { touch = typeof navigator !== 'undefined' && typeof navigator.maxTouchPoints === 'number' ? navigator.maxTouchPoints : 0; } catch (e) {}
    try { coarse = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches; } catch (e) {}
    try {
      var w = typeof window !== 'undefined' && window.screen && typeof window.screen.width === 'number' ? window.screen.width : 9999;
      var iw = typeof window !== 'undefined' && typeof window.innerWidth === 'number' ? window.innerWidth : 9999;
      small = Math.min(w, iw) <= 820;
    } catch (e) {}
    if (coarse && touch > 0 && small) return 'tablet';
    return 'desktop';
  }
  function researchDeviceClass() {
    /* v81 (seat-fix): platform + form factor ONLY — never the
       handset model. The value is a closed enum the server
       validates; anything more specific is a device identifier
       the research dataset does not need. */
    var ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
    var cls = /iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua)) ? 'tablet'
      : /Mobi|iPhone|Android/i.test(ua) ? 'phone' : 'desktop';
    var os = /Android/i.test(ua) ? 'android' : /iPhone|iPad|iOS/i.test(ua) ? 'ios'
      : /Windows/i.test(ua) ? 'windows' : /Mac/i.test(ua) ? 'mac' : 'other';
    return os + '-' + cls;
  }
  /* ---------------- v100: pending server deletes ----------------
     Chairman's interim ruling, 2026-11-30 01:25 ("after a reset,
     that ID's all details should be gone from the dashboard too
     — do it like that, for the time being"). This OVERRIDES the
     2026-11-29 local-only Reset spec: a reset (and a Delete my
     data whose tombstone is still unconfirmed) must remove the
     ID from the server as well — fully, with no residue, so the
     ID is fresh and reusable.

     SERVER CONTRACT (the real one — API round, head 6bd7df60,
     live): POST {endpoint}/api/profiles/purge with body
     {biomId, baseVersion} (baseVersion required on the device
     route when a profile exists; ignored when none exists),
     device auth = the same signed HMAC headers as
     POST /api/profiles with the signature path string
     '/api/profiles/purge'; the credential must own the
     profile or hold canWriteAll. Answers: 200 {ok, biomId,
     existed, removed:{profile, scans, paymentBindings}} — a
     re-purge is an idempotent 200 existed:false, so retries
     are safe; 400 invalid/missing baseVersion; 403
     {error:'account blocked', blocked:true} on a blocked
     profile via the device route; 403 'bank belongs to
     another device'; 409 {error:'version conflict',
     currentVersion}; 401; 429. The IP-block registry and the
     admin/audit log are not the ID's details and stay (his
     ruling).

     The record below is the offline guarantee: when a purge
     cannot be confirmed at wipe time, a MINIMAL record — per
     Biom ID, its last known baseVersion + the endpoint + the
     device credential needed to sign + the signing sequence,
     nothing else — is kept under its own localStorage key,
     which the reset wipe does NOT remove, and fires
     automatically on boot / reconnect / foreground until a
     200 lands. The user is never asked to do anything about
     it (the fully-automatic sync order, 2026-11-30 00:24).
     Safety rules: a background (non-converge) 409 RETIRES the
     item — the bank under that ID has moved since the reset,
     which means a newer bank (a fresh registration) may stand
     there, and a stale purge must never remove it; the
     at-reset converge pass may adopt currentVersion and retry
     on the spot, while the user is standing in the reset and
     no new registration can interleave on this device. A
     blocked 403 keeps the item pending (it can land if the
     block is lifted) and the Reset surfaces it honestly. An
     ownership 403 retires the item (the bank was re-owned —
     superseded). A fresh enrolment of the same ID cancels its
     pending purge outright (see finishEnrollment). */
  var PENDING_DELETES_KEY = 'biomPendingDeletesV1';
  function pendingDeletesRead() {
    try {
      var raw = localStorage.getItem(PENDING_DELETES_KEY);
      var rec = raw ? JSON.parse(raw) : null;
      return (rec && Array.isArray(rec.items)) ? rec : null;
    } catch (e) { return null; }
  }
  function pendingDeletesWrite(rec) {
    try {
      if (rec && rec.items.length) localStorage.setItem(PENDING_DELETES_KEY, JSON.stringify(rec));
      else localStorage.removeItem(PENDING_DELETES_KEY);
    } catch (e) {}
  }
  function pendingDeletesCapture() {
    var seq = parseInt(syncPrefGet('biomSyncSeq'), 10);
    return {
      endpoint: syncPrefGet('biomSyncEndpoint') || SYNC_DEFAULT_ENDPOINT,
      deviceId: syncPrefGet('biomSyncDeviceId'),
      deviceSecret: syncPrefGet('biomSyncDeviceSecret'),
      deviceKey: SYNC_BOOTSTRAP_KEY,
      seq: isFinite(seq) && seq > 0 ? seq : 0
    };
  }
  function pendingDeletesAdd(biomIds, versionsMap) {
    var cap = pendingDeletesCapture();
    var rec = pendingDeletesRead() || { v: 1, items: [] };
    var added = 0;
    (biomIds || []).forEach(function (id) {
      if (!id) return;
      if (rec.items.some(function (it) { return it.biomId === id; })) return;
      var bv = versionsMap && typeof versionsMap[id] === 'number' ? versionsMap[id] : 0;
      rec.items.push({ biomId: id, deletedTs: Date.now(), baseVersion: bv, endpoint: cap.endpoint, deviceId: cap.deviceId, deviceSecret: cap.deviceSecret, deviceKey: cap.deviceKey, seq: cap.seq });
      added++;
    });
    if (added) pendingDeletesWrite(rec);
    return added;
  }
  function pendingDeletesRemove(biomId) {
    var rec = pendingDeletesRead();
    if (!rec) return;
    rec.items = rec.items.filter(function (it) { return it.biomId !== biomId; });
    pendingDeletesWrite(rec);
  }
  function pendingDeletesHas(biomId) {
    var rec = pendingDeletesRead();
    return !!(rec && rec.items.some(function (it) { return it.biomId === biomId; }));
  }
  function pendingDeleteSend(item, converge, attempt) {
    var body = { biomId: item.biomId, baseVersion: typeof item.baseVersion === 'number' ? item.baseVersion : 0 };
    var headers = { 'Content-Type': 'application/json', 'x-app-version': BUILD_STAMP };
    var url = String(item.endpoint || SYNC_DEFAULT_ENDPOINT).replace(/\/+$/, '') + '/api/profiles/purge';
    var signP;
    var signedSend = !!(item.deviceId && item.deviceSecret);
    if (signedSend) {
      headers['x-device-id'] = item.deviceId;
      headers['x-device-key'] = item.deviceSecret;
      /* v113: the sequence is allocated from the SHARED
         biomSyncSeq counter at SEND time — the same counter
         the sync flush and the payments rail allocate from.
         Until now a purge signed from the private snapshot
         taken when the item was queued (item.seq + 1): the
         snapshot and the live counter disagreed whenever any
         other write had landed in between, so the purge either
         consumed a sequence the flush did not know about
         (desync + heal cycle on the next write — rig-measured
         in the v113 diagnosis, H3) or was refused as out of
         step. Allocation happens here, inside the flush's
         cross-context write lock (pendingDeletesFlush), so the
         read-sign-send-commit cycle is atomic against every
         other signed write, exactly like the sync flush. */
      var sharedSeq = parseInt(syncPrefGet('biomSyncSeq'), 10);
      var seq = (isFinite(sharedSeq) && sharedSeq > 0 ? sharedSeq : 0) + 1;
      signP = biomSignRequest(item.deviceSecret, item.deviceId, seq, 'POST', '/api/profiles/purge', body).then(function (sig) {
        if (sig) { headers['x-device-seq'] = String(seq); headers['x-device-sig'] = sig; }
        return seq;
      }).catch(function () { return seq; });
    } else {
      if (item.deviceKey) headers['x-device-key'] = item.deviceKey;
      signP = Promise.resolve(item.seq || 0);
    }
    return signP.then(function (usedSeq) {
      /* v103: every dispatch is counted on the item itself.
         Until v103 the sender kept only the sequence, so a
         purge whose 200 response was LOST after the server
         executed it (the Chairman's TSG-BIO-2842: the API's
         admin log proves execution at 05:15, 05:20, 10:38 and
         11:13, each time returning 200 — yet the item fired
         again on the next boot) was indistinguishable from a
         purge never sent, and retirement depended entirely on
         that one fragile response being processed. The count
         and the last status are what the readback retirement
         below reasons over. */
      item.attempts = (typeof item.attempts === 'number' && isFinite(item.attempts) ? item.attempts : 0) + 1;
      return fetchWithTimeout(url, { method: 'POST', headers: headers, body: JSON.stringify(body) }, 15000).then(function (res) {
        item.seq = usedSeq; // any HTTP answer proves the round trip — the server saw this sequence
        /* v113: the shared counter commits on ANY HTTP answer —
           the same discipline as the sync flush. The server
           persists the sequence before its handler runs, so an
           answered purge has spent it whatever the answer says;
           only a request that never got an answer (the catch
           below) leaves the counter where it was. */
        if (signedSend && usedSeq > 0) syncPrefSet('biomSyncSeq', String(usedSeq));
        item.lastHttpStatus = res.status;
        if (res.status === 200) return 'confirmed';
        if (res.status === 409) {
          return readJsonSafeLocal(res).then(function (errBody) {
            if (errBody && typeof errBody.currentVersion === 'number') item.baseVersion = errBody.currentVersion;
            if (converge && attempt < 3) return pendingDeleteSend(item, converge, attempt + 1);
            return 'conflict';
          });
        }
        if (res.status === 403) {
          return readJsonSafeLocal(res).then(function (errBody) {
            if (errBody && errBody.blocked === true) return 'blocked';
            return 'retire'; // ownership: the bank was re-owned — superseded
          });
        }
        return 'retry'; // 400 / 401 / 429 / 5xx / anything else: a later automatic attempt decides
      }).catch(function () { return 'retry'; });
    }).catch(function () { return 'retry'; });
  }
  function readJsonSafeLocal(res) {
    if (!res || typeof res.json !== 'function') return Promise.resolve(null);
    return res.json().catch(function () { return null; });
  }
  var pendingDeletesFlushing = false;
  var pendingDeletesLastBlocked = [];
  function pendingDeletesFlush(opts) {
    /* v108: purge sends interleave in TIME with the sync flush
       and the payments rail — the whole flush runs inside the
       shared cross-context write lock, so a second live context
       of the app can never overlap a purge with another signed
       write (the two-context race behind the 2026-11-30
       identity split). v113: they also allocate from the shared
       biomSyncSeq counter (see pendingDeleteSend) — the lock is
       what makes that allocation atomic. */
    return biomSyncWriteLock(function () { return pendingDeletesFlushLocked(opts); });
  }
  function pendingDeletesFlushLocked(opts) {
    if (pendingDeletesFlushing) return Promise.resolve(0);
    var rec = pendingDeletesRead();
    if (!rec || !rec.items.length) return Promise.resolve(0);
    var converge = !!(opts && opts.converge);
    pendingDeletesFlushing = true;
    pendingDeletesLastBlocked = [];
    var done = 0;
    var chain = Promise.resolve();
    rec.items.slice().forEach(function (item) {
      chain = chain.then(function () {
        return pendingDeleteSend(item, converge, 1).then(function (outcome) {
          if (outcome === 'confirmed' || outcome === 'retire' || (outcome === 'conflict' && !converge)) {
            rec.items = rec.items.filter(function (it) { return it.biomId !== item.biomId; });
            done++;
          }
          if (outcome === 'blocked') pendingDeletesLastBlocked.push(item.biomId);
          pendingDeletesWrite(rec);
        });
      });
    });
    return chain.then(function () { pendingDeletesFlushing = false; return done; })
      .catch(function () { pendingDeletesFlushing = false; return done; });
  }
  /* v103: readback retirement. Called from the sync pull's
     tail (the wiring's purgeReconcile dep) with the summary
     the pull just fetched (rowById) and the Biom IDs of the
     banks this device still holds locally. An item retires
     here when ALL of these hold:
       - at least one purge POST was dispatched for it from
         this record (attempts >= 1: the removal was actually
         sent — an item never yet sent keeps its flush);
       - the ID is ABSENT from the server summary in every
         form (no live profile, no tombstone row: a completed
         purge deletes the record outright, so absence is the
         server's own proof the removal stands);
       - no local bank stands under the ID (a fresh local
         registration is never "reconciled" away — its purge
         item was already cancelled by finishEnrollment, and
         if one somehow remains, the send path's conflict
         rules, not this readback, decide it).
     This is the structural close for the lost-response case:
     the purge executed server-side, its 200 never reached
     the phone (weak link, killed tab), and until v103 the
     item could only re-fire forever. The next successful
     pull now retires it from the server's own state — no
     customer action, no extra purge POST. A genuinely
     failed purge (the ID still on the server, in any form)
     is untouched here and keeps retrying through the flush.
     Resolves the number retired. */
  function pendingDeletesReconcile(rowById, localIds) {
    var rec = pendingDeletesRead();
    if (!rec || !rec.items.length || !rowById) return Promise.resolve(0);
    var before = rec.items.length;
    rec.items = rec.items.filter(function (it) {
      if (!it || !it.biomId) return false;
      var sent = typeof it.attempts === 'number' && it.attempts >= 1;
      var onServer = Object.prototype.hasOwnProperty.call(rowById, it.biomId);
      var heldLocally = !!(localIds && localIds[it.biomId]);
      return !(sent && !onServer && !heldLocally);
    });
    var retired = before - rec.items.length;
    if (retired) pendingDeletesWrite(rec);
    return Promise.resolve(retired);
  }
  var PendingDeletes = { add: pendingDeletesAdd, remove: pendingDeletesRemove, has: pendingDeletesHas, flush: pendingDeletesFlush, reconcile: pendingDeletesReconcile, lastBlocked: function () { return pendingDeletesLastBlocked.slice(); } };

  var Research = createBiomResearch({
    getConsent: function () { return researchConsentState(); },
    getResearchId: function () { return syncPrefGet('biomResearchId'); },
    queueBundle: function (b) { return Sync.noteResearch(b); },
    isBlocked: function () { var s = Sync.state(); return !!(s && s.blocked); },
    subjectAllowed: function (fields) {
      /* v81 (seat-fix): whose palm is this scan of?
         - enrolment: the registrant's. Collected only in the
           customer face (self-registration on the user's own
           device); in the owner/merchant face an enrolment is
           staff registering someone else — never collected.
         - every other kind: collected only when the scan's
           subject is the person signed in on this device, so a
           customer at a merchant terminal, an identified third
           party or a field-test volunteer is never collected
           under the operator's consent. */
      if (fields.kind === 'enrol') {
        return !FaceMode.isOwner() && typeof fields.biomId === 'string' && !!fields.biomId;
      }
      var me = walletSessionPerson();
      return !!me && typeof fields.biomId === 'string' && fields.biomId === me.id;
    },
    deviceClass: researchDeviceClass,
    makeCanvas: function (w, h) {
      var c = document.createElement('canvas');
      c.width = w; c.height = h;
      return c;
    },
    now: function () { return Date.now(); }
  });
  /* Every scan record the app notes also closes the research
     buffer for that scan: the wrapper runs the original
     noteScan first (the record's behaviour is unchanged in
     every state) and then lets the Research module package any
     tapped frames against it. With consent off the module is a
     strict no-op. */
  var noteScanUnwrapped = Sync.noteScan;
  Sync.noteScan = function (fields) {
    var r = noteScanUnwrapped(fields);
    try { Research.attach(fields); } catch (e) {}
    return r;
  };
  function researchSetConsent(on) {
    if (on) {
      /* v81 (seat-fix): re-opting in after a withdrawal mints a
         FRESH research id — the withdrawn id's frames are
         deleted on request, and new frames must never re-link
         to it. A first decision mints one if none exists. */
      if (researchConsentState() === 'off' || !syncPrefGet('biomResearchId')) {
        syncPrefSet('biomResearchId', 'res-' + syncUuid().replace(/[^A-Za-z0-9]/g, '').slice(0, 24));
      }
      syncPrefSet('biomResearchConsent', '1');
    } else {
      syncPrefSet('biomResearchConsent', '0');
      Research.clearBuffer();
      Sync.dropResearch();
    }
    hideResearchConsent();
    renderResearchCards();
  }
  function renderResearchCards() {
    var state = researchConsentState();
    var queued = 0;
    try {
      queued = Sync.pendingItems().filter(function (it) { return it.type === 'research'; }).length;
    } catch (e) {}
    var status = state === 'on'
      ? 'On — scan photos are being collected for detector research.' + (queued ? ' ' + queued + ' bundle' + (queued === 1 ? '' : 's') + ' waiting to upload on this device.' : '')
      : state === 'off' ? 'Off — no scan photos are collected.'
      : 'Not decided — no scan photos are collected until you agree.';
    var rid = syncPrefGet('biomResearchId');
    [['researchConsentToggle', 'researchStatus', 'researchIdLine'],
     ['researchConsentToggle2', 'researchStatus2', 'researchIdLine2']].forEach(function (ids) {
      var t = $(ids[0]);
      if (t) t.checked = state === 'on';
      var s = $(ids[1]);
      if (s) s.textContent = status;
      var r = $(ids[2]);
      if (r) r.textContent = rid || 'Created when you switch research mode on';
    });
  }
  function showResearchConsent() {
    var el = $('researchConsent');
    if (el) el.classList.remove('hidden');
  }
  function hideResearchConsent() {
    var el = $('researchConsent');
    if (el) el.classList.add('hidden');
  }
  /* v78: the money-moment profile emit. Add Money, Send Money
     and Biom Pay change the WALLET, not the palm bank, so the
     ordinary bank emits never fire for them — and until v78 the
     server (and therefore the dashboard dossier) never saw a
     balance or a ledger at all. noteMoneyProfile attaches the
     person's Biom Pay records (from the transactions store,
     chronological tail) to a TRANSIENT copy of the person and
     runs the normal profile emit: B.syncProfileRecord shapes
     the wallet + pays mirrors onto the record, and the copy is
     never stored, so payRecords never lands on the person row.
     Fire-and-forget like noteScan: a failed read simply skips
     this emit — the money itself has already landed locally,
     and the next money moment re-mirrors everything. */
  function noteMoneyProfile(person) {
    if (!person || !person.id) return Promise.resolve(false);
    return DB.all('transactions').then(function (txs) {
      /* v118: a payment the server refused at landing, or one
         that was cancelled while held, never settled — it is
         not part of the person's pay mirror. Records written
         before v118 carry no payState and mirror as before. */
      var mine = (Array.isArray(txs) ? txs : []).filter(function (t) { return t && t.personId === person.id && t.payState !== 'refused' && t.payState !== 'cancelled'; });
      mine.sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); });
      var copy = {};
      Object.keys(person).forEach(function (k) { copy[k] = person[k]; });
      copy.payRecords = mine.slice(-50);
      Sync.noteProfile(copy);
      return true;
    }).catch(function () { return false; });
  }
  /* ---------------- v118 demo-payment reconciliation --------------
     The wiring half of the sync engine's payment deps. The
     server is the state truth for a demo payment (held /
     settled / cancelled / refused); the local transactions row
     mirrors it by id. Unknown ids are ignored — a payment this
     device never created is not this device's business. The
     local "balance effect" of a Biom Pay is its record: the
     demo wallet balance is never debited by a pay (the shipped
     rule), so a reversal is exactly the state change — a
     refused or cancelled payment drops out of the merchant
     receipts (merchantBalanceSummary) and the pays mirror
     (noteMoneyProfile) from this moment. */
  function applyServerPayView(view) {
    if (!view || typeof view.id !== 'string' || !view.id || typeof view.state !== 'string' || !view.state) return Promise.resolve(false);
    return DB.get('transactions', view.id).then(function (tx) {
      if (!tx) return false;
      var changed = false;
      if (tx.payState !== view.state) { tx.payState = view.state; changed = true; }
      if (typeof view.heldReason === 'string' && view.heldReason && tx.heldReason !== view.heldReason) { tx.heldReason = view.heldReason; changed = true; }
      if (typeof view.releaseAt === 'number' && isFinite(view.releaseAt) && tx.releaseAt !== view.releaseAt) { tx.releaseAt = view.releaseAt; changed = true; }
      if (!changed) return false;
      return DB.put('transactions', tx).then(function () {
        try { if ($('page-activity') && $('page-activity').classList.contains('active')) renderActivity(); } catch (e) {}
        return true;
      });
    }).catch(function () { return false; });
  }
  function reverseRefusedPayment(record) {
    if (!record || typeof record.id !== 'string' || !record.id) return Promise.resolve(false);
    return DB.get('transactions', record.id).then(function (tx) {
      if (!tx || tx.payState === 'refused') return false;
      tx.payState = 'refused';
      return DB.put('transactions', tx).then(function () {
        try { if ($('page-activity') && $('page-activity').classList.contains('active')) renderActivity(); } catch (e) {}
        return true;
      });
    }).catch(function () { return false; });
  }
  function applyPulledPayStates(biomId, states) {
    if (!Array.isArray(states)) return Promise.resolve(0);
    var chain = Promise.resolve(0);
    states.forEach(function (s) {
      chain = chain.then(function (n) {
        if (!s || typeof s.id !== 'string' || typeof s.state !== 'string') return n;
        return applyServerPayView({ id: s.id, state: s.state }).then(function (did) { return n + (did ? 1 : 0); });
      });
    });
    return chain;
  }

  /* ---------------- v71 bKash sandbox rail ------------------------------
     The Phase E rail, sandbox scope (Chairman's order 2026-11-26
     13:05). The palm authorisation is unchanged and still gates
     INITIATION; the money ceremony (wallet, OTP, PIN) happens on
     bKash's own hosted page — this app never sees a bKash PIN or
     OTP, and the API refuses any request body that carries one.
     Settlement truth comes only from the API's execute/query
     relays of bKash's own responses. Modes are hard-separated by
     the API: 'sandbox' here means the API answered mode
     'sandbox' on BOTH the probe and the payment calls; anything
     else fails closed — there is NO fallback from a failed or
     unreachable sandbox rail into the demo ledger. Transport
     reuses the device credential and the SHARED sync sequence
     counter (a second counter would desync the device). */
  var BkashRail = (function () {
    function endpoint() { return syncPrefGet('biomSyncEndpoint') || SYNC_DEFAULT_ENDPOINT; }
    function creds() {
      return {
        deviceId: syncPrefGet('biomSyncDeviceId'),
        deviceSecret: syncPrefGet('biomSyncDeviceSecret'),
        legacyKey: syncPrefGet('biomSyncDeviceKey')
      };
    }
    /* v71 Seat 2 RC-2/RC-3: the payments rail NEVER falls back
       to the registration-only bootstrap key. In Sync's model
       that key exists solely to register a device (POST
       /api/devices); spending it on payment routes would widen
       its blast radius to money initiation. Transport exists
       only with a registered device credential, or with an
       owner-configured legacy device key — and a half-written
       credential (an id with no secret) is refused outright,
       never silently downgraded to a weaker auth. */
    function hasTransport() {
      var c = creds();
      return !!((c.deviceId && c.deviceSecret) || c.legacyKey);
    }
    function fetchJson(url, opts) {
      return fetchWithTimeout(url, opts, 20000).then(function (r) { // v77: bounded — the payments rail can never wait forever
        var seqConsumed = null;
        try { seqConsumed = r.headers && typeof r.headers.get === 'function' ? r.headers.get('x-biom-seq-consumed') : null; } catch (e) {}
        return r.text().then(function (t) {
          var j = null;
          try { j = JSON.parse(t); } catch (e) {}
          return { status: r.status, json: j, seqConsumed: seqConsumed };
        });
      });
    }
    /* v71 Seat 2 re-review changes 1+2: this transport speaks
       the API's REAL contract — the same header names Sync uses
       (x-device-id / x-device-key / x-device-seq / x-device-sig;
       lib/auth.js reads nothing else) and the signer called in
       its defined argument order over the body OBJECT (the
       server canonicalises the parsed body, lib/canonical.js).
       The first v71 build invented X-Biom-* headers and called
       the signer with shifted arguments, so no payment call
       from the app could ever have authenticated; the API suite
       could not see it because it drives the API with hand-built
       fetches. The contract is now pinned end-to-end by the API
       repo's tests/v71-app-contract.test.js, which evals THIS
       code against the real server. */
    function authHeaders(c, seq, sig) {
      var h = { 'Content-Type': 'application/json', 'x-app-version': BUILD_STAMP }; // v113: registry build stamp rides the money rail's contacts too
      if (c.deviceId && c.deviceSecret) {
        h['x-device-id'] = c.deviceId;
        h['x-device-key'] = c.deviceSecret;
        if (seq !== null && seq !== undefined) {
          h['x-device-seq'] = String(seq);
          h['x-device-sig'] = sig;
        }
      } else if (c.legacyKey) {
        h['x-device-key'] = c.legacyKey;
      }
      return h;
    }
    function mode() {
      var c = creds();
      if (c.deviceId && !c.deviceSecret) return Promise.reject(new Error('device credential incomplete — payments unavailable on this device'));
      if (!hasTransport()) return Promise.reject(new Error('no device credential for the payments rail'));
      return fetchJson(endpoint() + '/api/payments/mode', { headers: authHeaders(c) }).then(function (r) {
        if (!r.json || r.json.ok !== true) throw new Error('mode probe failed');
        return r.json; // { provider:'bkash', mode:'demo'|'sandbox'|'production', bkashConfigured }
      });
    }
    /* v71 Seat 2 re-review change 3: the sequence commit rule
       is the server's own marker, never a status-code guess.
       The API sets X-Biom-Seq-Consumed on every payments
       response written after a signed sequence was spent —
       including a revoked device's 403, where auth consumed
       the number before the revocation check — and on nothing
       else (never on the pre-auth bucket 429 / 413 / PIN-OTP
       400, never on a 401). The local counter advances if and
       only if the marker names the sequence this call sent.
       This rail's own calls are serialised on payChain, and
       each call first drains Sync (Sync.flush) — Sync and this
       rail share ONE counter, so their signed writes never
       allocate concurrently; Sync self-serialises its flush
       the same way. */
    var payChain = Promise.resolve();
    function signedPost(path, bodyObj) {
      var run = payChain.then(function () { return signedPostOnce(path, bodyObj, false); });
      payChain = run.then(function () {}, function () {});
      return run;
    }
    function signedPostOnce(path, bodyObj, retried) {
      var c0 = creds();
      if (c0.deviceId && !c0.deviceSecret) return Promise.reject(new Error('device credential incomplete — payments unavailable on this device'));
      if (!hasTransport()) return Promise.reject(new Error('no device credential for the payments rail'));
      return Sync.flush().then(function () {
        /* v108: the read-sign-send-commit cycle runs inside
           the shared cross-context write lock — this rail and
           Sync share ONE sequence counter, and the drain above
           does not stop a SECOND live context of the app from
           signing in between. */
        return biomSyncWriteLock(function () { return signedPostLocked(path, bodyObj, retried); });
      });
    }
    function signedPostLocked(path, bodyObj, retried) {
        var c = creds();
        var body = JSON.stringify(bodyObj);
        if (c.deviceId && c.deviceSecret) {
          var seq = (parseInt(syncPrefGet('biomSyncSeq'), 10) || 0) + 1;
          return biomSignRequest(c.deviceSecret, c.deviceId, seq, 'POST', path, bodyObj).then(function (sig) {
            if (!sig) throw new Error('could not sign the payment request on this device');
            return fetchJson(endpoint() + path, {
              method: 'POST',
              headers: authHeaders(c, seq, sig),
              body: body
            }).then(function (r) {
              if (r.seqConsumed === String(seq)) {
                try { syncPrefSet('biomSyncSeq', String(seq)); } catch (e) {}
              }
              /* One heal-and-retry on a sequence desync.
                 v108: the heal adopts the server's sequence
                 under the SAME credential first (Sync.healDesync)
                 and retries on any successful heal; the flush
                 fallback covers a heal that needed a full flush
                 cycle and replaced the credential. If nothing
                 changed, the error is the honest wording — no
                 loop, no silent downgrade. */
              if (r.status === 401 && r.json && r.json.code === 'SEQ_DESYNC' && !retried) {
                return Sync.healDesync().then(function (h) {
                  if (h && h.healed) return signedPostOnce(path, bodyObj, true);
                  return Sync.flush().then(function () {
                    var c2 = creds();
                    if (c2.deviceId && c2.deviceId !== c.deviceId) return signedPostOnce(path, bodyObj, true);
                    throw new Error('device signing is out of step — open Settings, check Scan Sync, tap Sync now, then try the payment again');
                  });
                });
              }
              return r;
            });
          });
        }
        return fetchJson(endpoint() + path, {
          method: 'POST',
          headers: authHeaders(c),
          body: body
        });
    }
    function relay(path, bodyObj) {
      return signedPost(path, bodyObj).then(function (r) {
        if (!r.json) throw new Error('payment server unreachable');
        return r.json;
      });
    }
    return {
      hasTransport: hasTransport,
      mode: mode,
      create: function (args) { return relay('/api/payments', args); },
      execute: function (paymentID) { return relay('/api/payments/execute', { paymentID: paymentID }); },
      query: function (paymentID) { return relay('/api/payments/query', { paymentID: paymentID }); }
    };
  })();
  /* The only bKash page the app will ever navigate to: the
     sandbox hosted checkout on bKash's own sandbox host, over
     https. Anything else in a create response is refused. */
  /* v73 (Chairman's live phone failure, 2026-11-26): when the
     payments API relays a bKash provider refusal, its body
     carries the provider's own statusCode + statusMessage
     (e.g. 2049 / 'Invalid Merchant Callback URL'). The error
     lines must surface those two fields — sanitised: ONLY
     those fields, trimmed and length-capped, never a raw
     response dump — instead of a generic refusal that hides
     the real cause. Returns '' when the response carries no
     provider fields, so callers fall back to today's generic
     wording exactly. */
  function bkashProviderRefusal(res) {
    if (!res || typeof res !== 'object') return '';
    var code = (typeof res.statusCode === 'string' || typeof res.statusCode === 'number') ? String(res.statusCode).trim().slice(0, 16) : '';
    var msg = typeof res.statusMessage === 'string' ? res.statusMessage.trim().slice(0, 120) : '';
    if (!code && !msg) return '';
    return code && msg ? code + ': ' + msg : (msg || code);
  }
  function bkashSandboxUrlOk(u) {
    try {
      var url = new URL(u);
      return url.protocol === 'https:' && url.hostname === 'sandbox.payment.bkash.com';
    } catch (e) { return false; }
  }
  function renderSyncStatus() {
    /* v99 (FULLY AUTOMATIC SYNC — the Chairman's order,
       2026-11-30 00:24): the persistent customer-facing sync
       indicator is GONE. Sync is fully automatic (instant push
       on every record, self-healing retries, revive on open /
       foreground / reconnect), and no customer ever sees a
       sync state, a pending count, a stopped latch or a next
       step again — the v88 indicator alarmed brand-new users
       on the pre-entry screen with text like "Sync needs
       attention — device not registered yet". The only status
       line left is inside the owner-only Scan Sync card
       (display:none in customer mode), where the owner reads
       the engine's honest state; owner-side truth also lives
       in the dashboard. The engine's indicator()/statusText()
       are unchanged — only the customer rendering is removed. */
    var el = $('syncStatus');
    if (el) el.textContent = Sync.statusText();
  }
  function fillSyncSettings() {
    if ($('syncEndpoint')) $('syncEndpoint').value = syncPrefGet('biomSyncEndpoint') || SYNC_DEFAULT_ENDPOINT;
    if ($('syncDeviceId')) $('syncDeviceId').value = syncPrefGet('biomSyncDeviceId');
    if ($('syncDeviceSecret')) $('syncDeviceSecret').value = syncPrefGet('biomSyncDeviceSecret');
    if ($('syncLabel')) $('syncLabel').value = syncPrefGet('biomSyncLabel');
    if ($('syncOn')) $('syncOn').checked = syncPrefGet('biomSyncOn') !== '0';
    renderSyncStatus();
    renderResearchCards();
  }
  function wireSyncSettings() {
    var save = $('syncSaveBtn'), nowBtn = $('syncNowBtn'), testBtn = $('syncTestBtn');
    if (save) save.addEventListener('click', function () {
      syncPrefSet('biomSyncEndpoint', $('syncEndpoint').value.trim());
      syncPrefSet('biomSyncDeviceId', $('syncDeviceId') ? $('syncDeviceId').value.trim() : '');
      syncPrefSet('biomSyncDeviceSecret', $('syncDeviceSecret') ? $('syncDeviceSecret').value.trim() : '');
      syncPrefSet('biomSyncLabel', $('syncLabel').value.trim());
      /* v63: sync defaults ON, so OFF must be stored explicitly
         ('0') — an absent pref means ON. */
      syncPrefSet('biomSyncOn', $('syncOn').checked ? '1' : '0');
      Sync.settingsChanged();
      renderSyncStatus();
      toast(Sync.state().on ? 'Scan Sync settings saved.' : 'Scan Sync is off. Settings saved.');
      Sync.flush();
    });
    if (nowBtn) nowBtn.addEventListener('click', function () {
      Sync.flush().then(function () { return Sync.pull(); }).then(function () { renderSyncStatus(); });
    });
    if (testBtn) testBtn.addEventListener('click', function () {
      var out = $('syncTestResult');
      if (out) out.textContent = 'Testing…';
      Sync.testConnection().then(function (r) {
        if (out) out.textContent = r.message;
        renderSyncStatus();
      });
    });
    /* Show/hide toggle for the device secret field — the value
       stays on this device either way; the toggle only changes
       whether it is visible on this screen. (v63: the shared-key
       field and its toggle are gone — registration is automatic
       via the built-in registration-only key.) */
    [['syncDeviceSecretToggle', 'syncDeviceSecret']].forEach(function (pair) {
      var t = $(pair[0]), field = $(pair[1]);
      if (t && field) t.addEventListener('click', function () {
        var show = field.type === 'password';
        field.type = show ? 'text' : 'password';
        t.textContent = show ? 'Hide' : 'Show';
        t.setAttribute('aria-pressed', show ? 'true' : 'false');
      });
    });
  }

  /* ---------------- Biom Vault (v61, Phase B item B1) ------------------
     Custody for the envelope key the DB funnel and the sync emit
     boundary seal banks with (the crypto itself lives in
     biometrics.js — see its envelope section for the design, the
     seam list and the parity argument).

     The vault key is a random 256-bit key generated ON this
     device at the first v61 run (Seat 2: "generated on the owner
     device at first Phase B run"). It is held in its own
     IndexedDB database ('tsg-biom-vault') as a CryptoKey —
     non-extractable once setup completes — or, where IndexedDB
     is unavailable and the app runs on its localStorage store,
     as raw key material in device storage (the disclosed
     fallback for a platform with no key store). The key never
     syncs, is never sent to the API and never enters a log.

     Setup window: a freshly created key starts EXTRACTABLE with
     its raw bytes held in the vault record, so the recovery
     sheet can always be produced until the owner completes
     setup (passphrase + typed acknowledgement). Completing
     setup wraps the raw key under the passphrase (the re-export
     path), re-imports the key non-extractable and destroys the
     held raw bytes. Key loss without the recovery sheet means
     the sealed banks cannot be opened and each person
     re-enrols — the designed, disclosed consequence, stated on
     the vault card in plain words.

     Delete All Data does NOT destroy the vault: the key is not
     biometric data, and keeping it means banks re-enrolled
     after a wipe seal under the same key the owner's recovery
     sheet restores. */
  var Vault = {
    key: null, kid: null, ready: false, pendingAck: false,
    unavailable: false, createdTs: 0, hasWrap: false,
    lastConversion: null, _deriveCache: {}
  };
  var vaultRawHeld = null; // raw key bytes, setup window only
  var VAULT_LS_KEY = 'tsgbiom_vault_v1';
  var VAULT_REPORT_KEY = 'tsgbiom_vault_report';

  function vaultStoreRead() {
    if (DB.useLS || !('indexedDB' in window)) {
      try {
        var raw = localStorage.getItem(VAULT_LS_KEY);
        return Promise.resolve(raw ? JSON.parse(raw) : null);
      } catch (e) { return Promise.resolve(null); }
    }
    return new Promise(function (resolve) {
      var settled = false;
      var done = function (rec) { if (!settled) { settled = true; resolve(rec || null); } };
      var req;
      try { req = indexedDB.open('tsg-biom-vault', 1); } catch (e) { done(null); return; }
      req.onupgradeneeded = function () { req.result.createObjectStore('vault', { keyPath: 'key' }); };
      req.onsuccess = function () {
        var db = req.result;
        try {
          var get = db.transaction('vault', 'readonly').objectStore('vault').get('main');
          get.onsuccess = function () { var rec = get.result || null; try { db.close(); } catch (e) {} done(rec); };
          get.onerror = function () { try { db.close(); } catch (e) {} done(null); };
        } catch (e) { try { db.close(); } catch (e2) {} done(null); }
      };
      req.onerror = function () { done(null); };
      req.onblocked = function () { done(null); };
      setTimeout(function () { done(null); }, 2500);
    });
  }
  function vaultStoreWrite(rec) {
    if (DB.useLS || !('indexedDB' in window)) {
      try {
        localStorage.setItem(VAULT_LS_KEY, JSON.stringify({
          kid: rec.kid, rawB64: rec.raw ? B.bankEncBytesToB64(rec.raw) : null,
          wrapped: rec.wrapped || null, pendingAck: !!rec.pendingAck, createdTs: rec.createdTs || 0
        }));
      } catch (e) {}
      return Promise.resolve();
    }
    return new Promise(function (resolve) {
      var settled = false;
      var done = function () { if (!settled) { settled = true; resolve(); } };
      var req;
      try { req = indexedDB.open('tsg-biom-vault', 1); } catch (e) { done(); return; }
      req.onupgradeneeded = function () { req.result.createObjectStore('vault', { keyPath: 'key' }); };
      req.onsuccess = function () {
        var db = req.result;
        try {
          var put = db.transaction('vault', 'readwrite').objectStore('vault').put({
            key: 'main', kid: rec.kid, cryptoKey: rec.cryptoKey || null,
            raw: rec.raw || null, wrapped: rec.wrapped || null,
            pendingAck: !!rec.pendingAck, createdTs: rec.createdTs || 0
          });
          put.onsuccess = function () { try { db.close(); } catch (e) {} done(); };
          put.onerror = function () { try { db.close(); } catch (e) {} done(); };
        } catch (e) { try { db.close(); } catch (e2) {} done(); }
      };
      req.onerror = done;
      req.onblocked = done;
      setTimeout(done, 2500);
    });
  }
  function vaultApplyRecord(rec, importedKey) {
    Vault.kid = rec.kid;
    Vault.key = importedKey || rec.cryptoKey || null;
    Vault.pendingAck = !!rec.pendingAck;
    Vault.createdTs = rec.createdTs || 0;
    Vault.hasWrap = !!rec.wrapped;
    Vault._deriveCache = {};
    vaultRawHeld = rec.raw ? new Uint8Array(rec.raw) : null;
    Vault.ready = !!Vault.key;
  }
  /* v106 (Item 1, F2): the bounded self-repair for a vault
     record that exists but can never produce a key — its raw
     material is gone or corrupt and no stored CryptoKey came
     back with it. Pre-v106 that state was permanent: every
     boot re-read the same broken record, Vault.ready stayed
     false, every profile emit died at the seal gate, and the
     scans (which never seal) flowed on — the Chairman's
     TSG-BIO-2841 stayed a server tombstone through v100–v105
     while its enrol and verify scans landed. Repair is safe
     ONLY when nothing on this device is sealed under the lost
     key: if every local bank is fully unsealed (or there are
     no banks), a fresh vault loses nothing — the plaintext
     banks seal under the new key on the next conversion /
     emit. If ANY bank carries sealed templates, the vault
     stays fail-closed exactly as before: minting a new key
     would orphan that bank, and the recovery sheet is the
     only way back. Runs at most once per Vault.init call. */
  function vaultRepairOrFail() {
    return DB._allRaw('people').then(function (rows) {
      var anySealed = false;
      (rows || []).forEach(function (row) {
        if (anySealed || !row || typeof row !== 'object' || !row.palmProfile) return;
        try { if (B.bankTemplateState(row).sealed > 0) anySealed = true; } catch (e) {}
      });
      if (anySealed) { Vault.unavailable = true; return false; }
      var rawNew = B.vaultGenerateRaw();
      return B.vaultKeyId(rawNew).then(function (kid) {
        /* v107: the fresh-vault import is NON-extractable —
           WebCrypto forbids extractable HKDF base keys outright
           ("KDF keys must set extractable=false"), so the
           pre-v107 try-extractable-first attempt always threw
           and only its fallback ever worked. Nothing exports
           the vault key object: the recovery sheet is produced
           from the held raw bytes (vaultRawHeld) either way. */
        return B.vaultImportKey(rawNew, false).then(function (key) {
          var fresh = { kid: kid, cryptoKey: key, raw: rawNew, wrapped: null, pendingAck: true, createdTs: Date.now() };
          return vaultStoreWrite(fresh).then(function () {
            vaultApplyRecord(fresh, key);
            return true;
          });
        });
      }).catch(function () { Vault.unavailable = true; return false; });
    }).catch(function () { Vault.unavailable = true; return false; });
  }
  /* v107: a key is trusted only after it proves it can do the
     one job the vault exists for — deriving a bank key.
     Presence is not proof: pre-v107 init declared Vault.ready
     on `!!Vault.key`, so a stored CryptoKey object of the wrong
     algorithm or usages (written by another build, another
     browser engine, a partial setup) read as "ready" while
     every derivation rejected — every profile emit then died
     at the seal gate, silently, on every boot, while the scan
     records (which never seal) flowed on. That is the exact
     field signature of the profile that stayed a server
     tombstone through v100–v106 (TSG-BIO-2841, proven in the
     real-browser variant rig: a record carrying an AES-GCM
     key object reproduces it byte-for-byte in behaviour).
     The probe is ONE HKDF derivation against a fixed probe
     ID: it touches no bank, caches nothing, and answers the
     only question that matters — can this key derive? */
  function vaultKeyUsable(key) {
    if (!key) return Promise.resolve(false);
    return B.vaultDeriveBankKey(key, 'vault-probe').then(function () { return true; }, function () { return false; });
  }
  Vault.init = function () {
    if (!B.bankEncAvailable()) { Vault.unavailable = true; return Promise.resolve(false); }
    return vaultStoreRead().then(function (rec) {
      if (rec && rec.kid) {
        /* v106 (Item 1, F1): the raw re-import recovery now
           covers BOTH stored shapes. Pre-v106 it checked only
           rec.rawB64 — the localStorage form. The IndexedDB
           form stores the same raw key as bytes in rec.raw
           (the fresh-vault write and the recovery import both
           put it there), so an IDB record whose cryptoKey came
           back null or unusable skipped the recovery entirely
           and applied with key = null: Vault.ready false on
           every boot, deterministically, while the key material
           sat in the record. The Chairman's field state proved
           the shape: his bank was stored UNSEALED (his entry
           verified locally with no vault) yet no profile POST
           was ever attempted — the vault never came up. */
        var rawBytes = null;
        if (typeof rec.rawB64 === 'string' && rec.rawB64) rawBytes = B.bankEncB64ToBytes(rec.rawB64);
        else if (rec.raw) { try { rawBytes = new Uint8Array(rec.raw); } catch (e) { rawBytes = null; } }
        /* The vault key is 256-bit by construction
           (B.vaultGenerateRaw(32)): raw material of any other
           length is a corrupt record, never a key — WebCrypto
           would happily import a 3-byte HKDF base and derive
           working-but-wrong keys from it, which is worse than
           no key (banks would seal under a key no recovery
           sheet holds). Wrong length routes to the F2 repair. */
        if (rawBytes && rawBytes.length !== 32) return vaultRepairOrFail();
        if (rawBytes && rawBytes.length === 32) {
          /* v107: the raw material is the key of record — when
             it exists, ALWAYS re-import from it; a stored key
             object never vetoes it. Pre-v107 this re-import ran
             only when the record carried NO key object, so a
             present-but-unusable object (wrong algorithm or
             usages) silently overrode the working raw material
             sitting in the same record, and the vault declared
             ready on a key that could not derive (rig variant
             V5 — the seal-dead field signature). The imported
             key is probe-validated like every other key this
             init accepts. */
          return B.vaultImportKey(rawBytes, false).then(function (key) {
            return vaultKeyUsable(key).then(function (ok) {
              if (!ok) return vaultRepairOrFail();
              vaultApplyRecord({ kid: rec.kid, wrapped: rec.wrapped, pendingAck: rec.pendingAck, createdTs: rec.createdTs, raw: rec.pendingAck ? rawBytes : null }, key);
              return true;
            });
          }).catch(function () { return vaultRepairOrFail(); });
        }
        if (rec.cryptoKey) {
          /* No raw material (the completed-setup form): the
             stored key object is all there is. v107
             probe-validates it before the vault may call
             itself ready — pre-v107 its mere presence was
             enough, which is rig variant V4, the other
             seal-dead shape. An unusable object routes to the
             same bounded F2 repair as a missing key: a fresh
             vault when nothing is sealed under the lost key,
             fail-closed (recovery sheet) when something is. */
          return vaultKeyUsable(rec.cryptoKey).then(function (ok) {
            if (ok) { vaultApplyRecord(rec, null); return true; }
            return vaultRepairOrFail();
          });
        }
        vaultApplyRecord(rec, null);
        if (Vault.ready) return true;
        /* A record with no usable key and no raw material:
           the F2 repair decides (fresh vault when nothing is
           sealed under the lost key; fail-closed otherwise). */
        return vaultRepairOrFail();
      }
      // First v61 run on this device: generate the vault key.
      /* v107: the mint imports NON-extractable. Pre-v107 it
         imported extractable=true, which WebCrypto forbids for
         HKDF base keys ("KDF keys must set extractable=false" —
         the import rejects with a SyntaxError on every
         spec-compliant browser), so the catch below marked the
         vault unavailable and a device with NO vault record
         could never create one: the seal was dead from birth
         while scans flowed (rig variant V6, error captured
         verbatim). Nothing ever exports the vault key object —
         the recovery sheet is produced from the held raw bytes
         (vaultRawHeld, kept by vaultApplyRecord) — so the
         hardened import loses nothing. */
      var rawNew = B.vaultGenerateRaw();
      return B.vaultKeyId(rawNew).then(function (kid) {
        return B.vaultImportKey(rawNew, false).then(function (key) {
          var fresh = { kid: kid, cryptoKey: key, raw: rawNew, wrapped: null, pendingAck: true, createdTs: Date.now() };
          return vaultStoreWrite(fresh).then(function () {
            vaultApplyRecord(fresh, key);
            return true;
          });
        });
      }).catch(function () { Vault.unavailable = true; return false; });
    }).catch(function () { Vault.unavailable = true; return false; });
  };
  function vaultDerive(biomId) {
    if (!Vault.key) return Promise.reject(new Error('no vault key'));
    var id = String(biomId || '');
    if (!Vault._deriveCache[id]) Vault._deriveCache[id] = B.vaultDeriveBankKey(Vault.key, id);
    return Vault._deriveCache[id];
  }
  /* v118: the duress ("Safety hand") bank rides the person as
     duressBank { edccCodes, neuralEmbeddings } and is sealed
     through the SAME machinery as the main bank — the same
     per-Biom-ID derived key (vaultDerive), the same envelope
     (B.bankEncryptString / B.bankDecryptString), the same kid.
     The frozen engine's bank functions cover palmProfile only,
     so these transforms mirror the funnel's own discipline
     exactly: total functions — any failure resolves the row
     unchanged, so a crypto problem degrades to the encoded
     form and never breaks a save or a load. */
  function duressRefsOf(person) {
    var db = person && typeof person === 'object' ? person.duressBank : null;
    if (!db || typeof db !== 'object') return null;
    var refs = [];
    if (Array.isArray(db.edccCodes)) db.edccCodes.forEach(function (s, i) { if (typeof s === 'string') refs.push({ arr: db.edccCodes, idx: i }); });
    if (Array.isArray(db.neuralEmbeddings)) db.neuralEmbeddings.forEach(function (s, i) { if (typeof s === 'string') refs.push({ arr: db.neuralEmbeddings, idx: i }); });
    return refs.length ? refs : null;
  }
  function cloneWithDuress(person) {
    var np = {};
    Object.keys(person).forEach(function (k) { np[k] = person[k]; });
    var db = person.duressBank, ndb = {};
    Object.keys(db).forEach(function (k) { ndb[k] = db[k]; });
    if (Array.isArray(db.edccCodes)) ndb.edccCodes = db.edccCodes.slice();
    if (Array.isArray(db.neuralEmbeddings)) ndb.neuralEmbeddings = db.neuralEmbeddings.slice();
    np.duressBank = ndb;
    return np;
  }
  function sealDuressBank(person) {
    if (!Vault.ready || !person || typeof person !== 'object' || !duressRefsOf(person)) return Promise.resolve(person);
    var np = cloneWithDuress(person);
    var refs = duressRefsOf(np);
    return vaultDerive(person.id).then(function (bankKey) {
      var chain = Promise.resolve();
      refs.forEach(function (r) {
        chain = chain.then(function () {
          var cur = r.arr[r.idx];
          if (B.bankEncIsSealed(cur)) return null;
          return B.bankEncryptString(cur, bankKey, Vault.kid).then(function (sealed) { r.arr[r.idx] = sealed; }, function () {});
        });
      });
      return chain.then(function () { return np; });
    }).catch(function () { return person; });
  }
  function unsealDuressBank(person) {
    if (!Vault.ready || !person || typeof person !== 'object' || !duressRefsOf(person)) return Promise.resolve(person);
    if (!duressRefsOf(person).some(function (r) { return B.bankEncIsSealed(r.arr[r.idx]); })) return Promise.resolve(person);
    var np = cloneWithDuress(person);
    var refs = duressRefsOf(np);
    return vaultDerive(person.id).then(function (bankKey) {
      var chain = Promise.resolve();
      refs.forEach(function (r) {
        chain = chain.then(function () {
          var cur = r.arr[r.idx];
          if (!B.bankEncIsSealed(cur)) return null;
          return B.bankDecryptString(cur, bankKey).then(function (pt) { if (typeof pt === 'string') r.arr[r.idx] = pt; }, function () {});
        });
      });
      return chain.then(function () { return np; });
    }).catch(function () { return person; });
  }
  function duressAnySealed(person) {
    var refs = duressRefsOf(person);
    return !!refs && refs.some(function (r) { return B.bankEncIsSealed(r.arr[r.idx]); });
  }
  /* The DB funnel's two transforms. Both are total: any failure
     resolves the row(s) unchanged, so a crypto problem degrades
     to the encoded form and never breaks a save or a load. */
  function vaultEncryptRow(person) {
    if (!Vault.ready || !person || typeof person !== 'object') return Promise.resolve(person);
    return B.bankEncryptPerson(person, vaultDerive, Vault.kid)
      .then(function (res) { return sealDuressBank(res.person); }) // v118: the duress bank seals with the main bank, same pass
      .catch(function () { return sealDuressBank(person); });
  }
  function vaultDecryptRows(rows) {
    if (!Vault.ready || !Array.isArray(rows) || !rows.length) return Promise.resolve(rows);
    return Promise.all(rows.map(function (row) {
      if (!row || typeof row !== 'object' || !row.palmProfile) return unsealDuressBank(row);
      /* v101: bankTemplateState is called under a guard — the
         funnel's contract (above) is that it is TOTAL, but this
         one call sat outside any catch, so a single malformed
         stored bank rejected the whole DB.all and every surface
         fed by it (the wallet picker first) rendered nothing.
         A row whose template state cannot be read now degrades
         to the row unchanged, exactly like a decrypt failure. */
      var sealed = -1;
      try { sealed = B.bankTemplateState(row).sealed; } catch (e) { sealed = -1; }
      if (sealed === 0) return unsealDuressBank(row); // v118: the main bank may be plain while the duress bank is sealed — it still opens here
      return B.bankDecryptPerson(row, vaultDerive)
        .then(function (res) { return unsealDuressBank(res.person); }) // v118: the duress bank opens with the main bank
        .catch(function () { return unsealDuressBank(row); });
    }));
  }
  /* v73 (Seat 1 F1): the SYNC seal path fails CLOSED. When the
     vault is not ready there is no key to seal with, so this
     resolves null and the sync engine queues NOTHING (its
     pushNow already returns early on a falsy core) — an
     unsealed bank must never be queued or posted. This is
     deliberately NOT the DB funnel's behaviour: vaultEncryptRow
     above still resolves the row unchanged when the vault is
     not ready, so LOCAL on-device saves keep working exactly
     as before; only the off-device copy is refused. The sole
     caller of this function is the sync engine wiring. */
  /* v105: the vault gets ONE bounded re-init attempt per
     session before a seal concedes null. Vault.init's failure
     branches are one-shot — a transient IDB or key-import
     failure at boot left Vault.ready false for the whole
     session with no retry anywhere, and every profile emit in
     that session then resolved null here (the scan records,
     which never seal, flowed on — the 2026-11-30 13:52 field
     signature). Re-init is the same call the boot chain makes;
     it is tried once, shared while in flight, and never
     weakens the fail-closed rule: still null, never a
     plaintext core, when the vault genuinely cannot come up. */
  Vault.ensureReady = function () {
    if (Vault.ready) return Promise.resolve(true);
    if (Vault._ensureReadyP) return Vault._ensureReadyP;
    if (Vault._ensureReadyTried) return Promise.resolve(false);
    Vault._ensureReadyTried = true;
    Vault._ensureReadyP = Vault.init().then(function () {
      Vault._ensureReadyP = null;
      return Vault.ready;
    }, function () { Vault._ensureReadyP = null; return false; });
    return Vault._ensureReadyP;
  };
  /* v107: the use-time counterpart of init's probe. A seal
     that rejects under a vault calling itself ready means the
     key cannot actually derive — the class the probe exists
     to catch at boot, applied here too for a key that degraded
     after init or slipped a shape the probe has not met. The
     key is distrusted (ready cleared, derive cache dropped)
     and init runs ONE more time — it now re-imports from raw
     material whenever raw exists and probe-validates whatever
     it accepts, so the re-init is a real second opinion, not a
     repeat. Bounded to one revalidation per session, separate
     from ensureReady's own one-shot. Fail-closed throughout:
     when the vault cannot come back, the seal resolves null —
     never a plaintext core. */
  Vault.revalidate = function () {
    if (Vault._revalidateP) return Vault._revalidateP;
    if (Vault._revalidateTried) return Promise.resolve(false);
    Vault._revalidateTried = true;
    Vault._revalidateP = Vault.init().then(function () {
      Vault._revalidateP = null;
      return Vault.ready;
    }, function () { Vault._revalidateP = null; return false; });
    return Vault._revalidateP;
  };
  Vault.encryptProfileCore = function (core) {
    if (Vault.ready) {
      return sealProfileCore(core).catch(function () {
        /* v107: distrust the key and revalidate once, then
           retry the seal a single time on the revived vault. */
        Vault.ready = false; Vault.key = null; Vault._deriveCache = {};
        var reval = (typeof Vault.revalidate === 'function') ? Vault.revalidate() : Promise.resolve(false);
        return reval.then(function (ok) {
          if (!ok || !Vault.ready) return null;
          return sealProfileCore(core).catch(function () { return null; });
        });
      });
    }
    /* The typeof guard keeps this function's fail-closed
       contract (resolve null when the vault cannot seal)
       true even when it is exercised without its sibling —
       the v73 suite extracts this function on its own. In
       the shipped app ensureReady is always defined above. */
    var ensure = (typeof Vault.ensureReady === 'function') ? Vault.ensureReady() : Promise.resolve(false);
    return ensure.then(function (ok) {
      if (!ok || !Vault.ready) return null;
      return sealProfileCore(core);
    });
  };
  /* v118: the core seal, extended to the duress lists. The
     frozen B.bankEncryptProfileCore seals edccCodes /
     neuralEmbeddings only; the core's duressEdccCodes /
     duressNeuralEmbeddings are sealed by sealCoreDuressLists
     with the SAME derived key and envelope, in the same pass,
     and the seal stays fail-closed: any failure rejects, so
     the engine queues nothing rather than mirror a plaintext
     duress bank. A core without duress lists resolves exactly
     the pre-v118 seal. (Defined after encryptProfileCore and
     used through hoisting, so the v73 extraction slice —
     encryptProfileCore through this point — stays whole.) */
  function sealProfileCore(core) {
    return B.bankEncryptProfileCore(core, vaultDerive, Vault.kid).then(function (sealed) {
      return sealCoreDuressLists(sealed);
    });
  }
  function sealCoreDuressLists(core) {
    if (!core || typeof core !== 'object') return Promise.resolve(core);
    var hasD = (Array.isArray(core.duressEdccCodes) && core.duressEdccCodes.length > 0) ||
      (Array.isArray(core.duressNeuralEmbeddings) && core.duressNeuralEmbeddings.length > 0);
    if (!hasD) return Promise.resolve(core);
    var out = {};
    Object.keys(core).forEach(function (k) { out[k] = core[k]; });
    out.duressEdccCodes = Array.isArray(core.duressEdccCodes) ? core.duressEdccCodes.slice() : [];
    out.duressNeuralEmbeddings = Array.isArray(core.duressNeuralEmbeddings) ? core.duressNeuralEmbeddings.slice() : [];
    var refs = [];
    out.duressEdccCodes.forEach(function (s, i) { refs.push({ arr: out.duressEdccCodes, idx: i }); });
    out.duressNeuralEmbeddings.forEach(function (s, i) { refs.push({ arr: out.duressNeuralEmbeddings, idx: i }); });
    return vaultDerive(core.biomId).then(function (bankKey) {
      var chain = Promise.resolve();
      refs.forEach(function (r) {
        chain = chain.then(function () {
          if (B.bankEncIsSealed(r.arr[r.idx])) return null;
          return B.bankEncryptString(r.arr[r.idx], bankKey, Vault.kid).then(function (sealedStr) { r.arr[r.idx] = sealedStr; });
        });
      });
      return chain.then(function () {
        if (refs.every(function (r) { return B.bankEncIsSealed(r.arr[r.idx]); })) out.enc = 'v1';
        return out;
      });
    });
  }
  /* The v61 conversion sweep: seal every still-encoded bank in
     the raw store, write back only the rows that changed, then
     re-push the converted banks so the server copies become
     ciphertext too (through the normal sync engine — with sync
     off this queues nothing and calls nothing). Idempotent: a
     sweep over sealed banks writes nothing. Runs at every boot;
     after the first v61 boot it is a read-only check. */
  Vault.convertBanks = function () {
    if (!Vault.ready) {
      Vault.lastConversion = { ts: Date.now(), skipped: Vault.unavailable ? 'webcrypto-unavailable' : 'no-vault-key' };
      return Promise.resolve(Vault.lastConversion);
    }
    return DB._allRaw('people').then(function (rows) {
      return B.convertBanksV61(rows, vaultDerive, Vault.kid).then(function (res) {
        var changedIds = {};
        var writes = res.people.map(function (row, i) {
          if (row === rows[i]) return null;
          changedIds[rows[i].id] = true;
          return DB._putRaw('people', row);
        }).filter(Boolean);
        var duressConverted = false;
        return Promise.all(writes).then(function () {
          /* v118: the same conversion for duress banks — the
             frozen sweep covers palmProfile only, so a duress
             bank stored encoded is sealed here, by the same
             helper the save funnel uses, and re-pushed with
             the converted banks below. */
          return DB._allRaw('people').then(function (rawRows) {
            var dwrites = [];
            (rawRows || []).forEach(function (row) {
              var refs = duressRefsOf(row);
              if (!refs || !refs.some(function (r) { return !B.bankEncIsSealed(r.arr[r.idx]); })) return;
              dwrites.push(sealDuressBank(row).then(function (sealedRow) {
                if (sealedRow && sealedRow !== row) { changedIds[row.id] = true; duressConverted = true; return DB._putRaw('people', sealedRow); }
                return null;
              }));
            });
            return Promise.all(dwrites);
          }).catch(function () { return null; });
        }).then(function () {
          var report = {
            ts: Date.now(), banksConverted: res.banksConverted,
            banksAlreadySealed: res.banksAlreadySealed, banksFailed: res.banksFailed,
            templatesSealed: res.templatesSealed
          };
          Vault.lastConversion = report;
          try { localStorage.setItem(VAULT_REPORT_KEY, JSON.stringify(report)); } catch (e) {}
          if (!res.banksConverted && !duressConverted) return report;
          return DB.all('people').then(function (people) {
            people.forEach(function (p) { if (changedIds[p.id]) Sync.noteProfile(p); });
            return Sync.flush();
          }).then(function () { return report; }).catch(function () { return report; });
        });
      });
    }).catch(function () { return Vault.lastConversion; });
  };
  Vault.statusMap = function () {
    return DB._allRaw('people').then(function (rows) {
      var map = {};
      rows.forEach(function (row) {
        if (!row || typeof row !== 'object' || !row.palmProfile) return;
        var st = B.bankTemplateState(row);
        var kid = null;
        var prof = row.palmProfile;
        var firstSealed = null;
        [prof.codes, prof.neural && prof.neural.embeddings, prof.legacyCodes].forEach(function (arr) {
          if (firstSealed || !Array.isArray(arr)) return;
          for (var i = 0; i < arr.length; i++) if (B.bankEncIsSealed(arr[i])) { firstSealed = arr[i]; break; }
        });
        if (firstSealed) kid = B.bankEncKidOf(firstSealed);
        var state = st.state;
        if (state === 'sealed' && kid && Vault.kid && kid !== Vault.kid) state = 'sealed-other';
        if (state === 'sealed' && !Vault.ready) state = 'sealed-other';
        map[row.id] = { state: state, total: st.total, sealed: st.sealed, name: row.name || '', kid: kid };
      });
      return map;
    }).catch(function () { return {}; });
  };
  Vault.statusFor = function (biomId) {
    return Vault.statusMap().then(function (map) {
      return map[biomId] ? map[biomId].state : 'none';
    });
  };
  Vault.completeSetup = function (passphrase) {
    if (!vaultRawHeld) return Promise.reject(new Error('The recovery sheet is no longer held on this device — import the sheet to restore the vault.'));
    var raw = vaultRawHeld;
    return B.vaultWrapKey(raw, passphrase).then(function (wrapped) {
      if (DB.useLS || !('indexedDB' in window)) {
        return vaultStoreWrite({ kid: Vault.kid, raw: raw, wrapped: wrapped, pendingAck: false, createdTs: Vault.createdTs })
          .then(function () {
            Vault.pendingAck = false; Vault.hasWrap = true;
            vaultRawHeld = null; // the sheet now opens only via the passphrase wrap
            return true;
          });
      }
      return B.vaultImportKey(raw, false).then(function (hardKey) {
        return vaultStoreWrite({ kid: Vault.kid, cryptoKey: hardKey, raw: null, wrapped: wrapped, pendingAck: false, createdTs: Vault.createdTs })
          .then(function () {
            Vault.key = hardKey;
            Vault._deriveCache = {};
            vaultRawHeld = null;
            Vault.pendingAck = false; Vault.hasWrap = true;
            return true;
          });
      });
    });
  };
  Vault.showRecovery = function (passphrase) {
    if (vaultRawHeld) return Promise.resolve(B.vaultRecoveryEncode(vaultRawHeld));
    return vaultStoreRead().then(function (rec) {
      if (!rec || !rec.wrapped) return null;
      return B.vaultUnwrapKey(rec.wrapped, passphrase).then(function (raw) {
        return raw ? B.vaultRecoveryEncode(raw) : null;
      });
    });
  };
  Vault.importSheet = function (codeText, passphrase) {
    /* P5D delta (audit finding 4): STRICT sheet validation on
       the app side, because the frozen biometrics.js decoder
       strips any non-alphabet character and never checks the
       base32 pad bits — a sheet with a stray character silently
       dropped, or with garbage in the four unused low bits of
       the final character, decoded to a key the sheet never
       held. The strict form is: only base32 characters plus
       the grouping separators the printed sheet itself uses
       (spaces and dashes), exactly 52 significant characters,
       and a final character of A or Q (the only values whose
       low four bits are the zero pad bits a 32-byte encoding
       can end with). Anything else is refused here, before the
       frozen decoder ever sees it; valid sheets are unaffected
       because the encoder only ever produces this shape. */
    var strictClean = typeof codeText === 'string' ? codeText.toUpperCase().replace(/[ \-]/g, '') : '';
    if (!/^[A-Z2-7]{52}$/.test(strictClean) || (strictClean.charAt(51) !== 'A' && strictClean.charAt(51) !== 'Q')) {
      return Promise.resolve({ ok: false, msg: 'That recovery sheet did not decode \u2014 check it and try again.' });
    }
    var raw = B.vaultRecoveryDecode(codeText);
    if (!raw) return Promise.resolve({ ok: false, msg: 'That recovery sheet did not decode — check it and try again.' });
    return B.vaultKeyId(raw).then(function (kid) {
      if (Vault.ready && Vault.kid === kid) return { ok: true, msg: 'That is already this device\'s vault key.' };
      return Vault.statusMap().then(function (map) {
        var conflict = Object.keys(map).some(function (id) {
          var e = map[id];
          return (e.state === 'sealed' || e.state === 'sealed-other' || e.state === 'mixed') && e.kid && e.kid !== kid;
        });
        if (conflict) {
          return { ok: false, msg: 'This device holds banks sealed under a different vault key. Importing this sheet would leave them unreadable, so nothing was changed.' };
        }
        return B.vaultImportKey(raw, false).then(function (key) {
          var wrapP = passphrase ? B.vaultWrapKey(raw, passphrase) : Promise.resolve(null);
          return wrapP.then(function (wrapped) {
            var lsMode = DB.useLS || !('indexedDB' in window);
            return vaultStoreWrite({ kid: kid, cryptoKey: key, raw: lsMode ? raw : null, wrapped: wrapped, pendingAck: false, createdTs: Date.now() })
              .then(function () {
                Vault.key = key; Vault.kid = kid; Vault.ready = true;
                Vault.pendingAck = false; Vault.hasWrap = !!wrapped;
                Vault.createdTs = Date.now(); Vault._deriveCache = {};
                vaultRawHeld = null;
                return Vault.convertBanks().then(function () {
                  return { ok: true, msg: 'Vault restored from the recovery sheet. Banks sealed under this key open again; any encoded banks were sealed now.' };
                });
              });
          });
        });
      });
    }).catch(function () { return { ok: false, msg: 'The import failed — nothing was changed.' }; });
  };
  function vaultStateLabel(state) {
    return {
      'sealed': 'Encrypted (this device\'s vault key)',
      'sealed-other': 'Sealed under a different key — this device cannot open it',
      'encoded': 'Encoded only — not yet encrypted',
      'mixed': 'Partly encrypted — run the conversion to finish',
      'none': 'No palm bank'
    }[state] || state;
  }
  function renderVaultCard() {
    var st = $('vaultStatus');
    if (!st) return;
    var rep = Vault.lastConversion;
    if (!rep) { try { rep = JSON.parse(localStorage.getItem(VAULT_REPORT_KEY) || 'null'); } catch (e) { rep = null; } }
    var repEl = $('vaultReport');
    if (repEl) {
      repEl.textContent = !rep ? 'No conversion has run yet'
        : rep.skipped ? 'Skipped (' + rep.skipped + ')'
        : rep.banksConverted + ' bank(s) sealed, ' + rep.templatesSealed + ' template(s), ' +
          rep.banksAlreadySealed + ' already sealed, ' + rep.banksFailed + ' failed — ' + new Date(rep.ts).toLocaleString();
    }
    var setup = $('vaultSetup'), actions = $('vaultActions');
    if (Vault.unavailable) {
      st.textContent = 'Unavailable — this browser has no WebCrypto, so banks stay in their encoded form. Everything keeps working; nothing is sealed.';
      if (setup) setup.classList.add('hidden');
      if (actions) actions.classList.add('hidden');
    } else if (!Vault.ready) {
      st.textContent = 'Not available — the vault key could not be loaded. Banks stay in their encoded form and keep working.';
      if (setup) setup.classList.add('hidden');
      if (actions) actions.classList.add('hidden');
    } else {
      st.textContent = Vault.pendingAck
        ? 'Key created on this device — setup is NOT complete until you save the recovery sheet below.'
        : 'Active — banks are sealed as they save and opened as they load. Key id ' + String(Vault.kid).slice(0, 6) + '…';
      if (setup) setup.classList.toggle('hidden', !Vault.pendingAck);
      if (actions) actions.classList.remove('hidden');
      if (Vault.pendingAck && vaultRawHeld) {
        var sheetEl = $('vaultSheetSetup');
        if (sheetEl) sheetEl.textContent = B.vaultRecoveryEncode(vaultRawHeld) || '';
      }
    }
    Vault.statusMap().then(function (map) {
      var box = $('vaultBanks');
      if (!box) return;
      var ids = Object.keys(map);
      if (!ids.length) { box.innerHTML = '<p class="sub" style="margin:0">No enrolled banks on this device yet.</p>'; return; }
      box.innerHTML = ids.map(function (id) {
        var e = map[id];
        return '<div class="kv"><b>' + esc(e.name || id) + '</b> (' + esc(id) + '): ' + esc(vaultStateLabel(e.state)) +
          (e.total ? ' — ' + e.sealed + '/' + e.total + ' templates sealed' : '') + '</div>';
      }).join('');
    });
  }
  function wireVault() {
    var ackBtn = $('vaultAckBtn');
    if (ackBtn) ackBtn.addEventListener('click', function () {
      var msg = $('vaultSetupMsg');
      var p1 = $('vaultPass1') ? $('vaultPass1').value : '';
      var p2 = $('vaultPass2') ? $('vaultPass2').value : '';
      var typed = $('vaultAckInput') ? $('vaultAckInput').value.trim() : '';
      if (p1.length < 6) { if (msg) msg.textContent = 'Choose a passphrase of at least 6 characters.'; return; }
      if (p1 !== p2) { if (msg) msg.textContent = 'The two passphrases do not match.'; return; }
      if (typed !== 'SAVED') { if (msg) msg.textContent = 'Type SAVED to confirm you have saved the recovery sheet.'; return; }
      Vault.completeSetup(p1).then(function () {
        toast('Vault setup complete — the recovery sheet is now protected by your passphrase.');
        renderVaultCard();
      }).catch(function (e) { if (msg) msg.textContent = String(e && e.message || e); });
    });
    var convBtn = $('vaultConvertBtn');
    if (convBtn) convBtn.addEventListener('click', function () {
      Vault.convertBanks().then(function (rep) {
        toast(rep && rep.banksConverted ? 'Sealed ' + rep.banksConverted + ' bank(s).' : 'Conversion run — nothing new to seal.');
        renderVaultCard();
      });
    });
    var showBtn = $('vaultShowBtn');
    if (showBtn) showBtn.addEventListener('click', function () {
      var msg = $('vaultShowMsg');
      var pass = $('vaultShowPass') ? $('vaultShowPass').value : '';
      Vault.showRecovery(pass).then(function (sheet) {
        var view = $('vaultSheetView'), hide = $('vaultHideBtn');
        if (!sheet) { if (msg) msg.textContent = 'That passphrase did not open the sheet. If no passphrase was set at setup, the sheet exists only on the copy you saved.'; return; }
        if (msg) msg.textContent = '';
        if (view) { view.textContent = sheet; view.classList.remove('hidden'); }
        if (hide) hide.classList.remove('hidden');
      });
    });
    var hideBtn = $('vaultHideBtn');
    if (hideBtn) hideBtn.addEventListener('click', function () {
      var view = $('vaultSheetView');
      if (view) { view.textContent = ''; view.classList.add('hidden'); }
      hideBtn.classList.add('hidden');
    });
    var impBtn = $('vaultImportBtn');
    if (impBtn) impBtn.addEventListener('click', function () {
      var msg = $('vaultImportMsg');
      var code = $('vaultImportCode') ? $('vaultImportCode').value : '';
      var pass = $('vaultImportPass') ? $('vaultImportPass').value : '';
      Vault.importSheet(code, pass).then(function (res) {
        if (msg) msg.textContent = res.msg;
        if (res.ok) { toast('Vault import complete.'); renderVaultCard(); }
      });
    });
  }

  /* ---------------- Small helpers ---------------------------------------- */
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.remove('hidden');
    setTimeout(function () { t.classList.add('hidden'); }, 4200);
  }
  function fmtTime(ts) { return new Date(ts).toLocaleString(); }
  function isToday(ts) { var d = new Date(ts), n = new Date(); return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate(); }

  /* ---------------- Camera manager --------------------------------------- */
  var CAM_START_TIMEOUT_MS = 12000; // v49: bound on a whole camera start (see Cam.start)
  var Cam = {
    stream: null, video: null, viewKey: null, _token: 0, _starting: null, _startVideo: null, _startKey: null, _startFacing: null,
    start: function (video, facingMode, viewKey) {
      // A second start for the same view AND the same facing while
      // one is already in flight (a double tap on the same toggle)
      // joins the in-flight start instead of racing it - racing
      // starts are what produced "The play() request was interrupted
      // by a new load request" on the phone (2026-11-20). v57: the
      // join is facing-aware — before, a quick Front->Back->Front
      // tap joined the FIRST start and the camera landed on the
      // opposite facing from the button state, which read as a
      // stuck switch. A start for a different facing now
      // supersedes; the token guard below stops the loser's
      // stream when it lands.
      if (this._starting && this._startVideo === video && this._startKey === (viewKey || null) && this._startFacing === facingMode) return this._starting;
      var token = ++this._token;
      // v57 NO BLACK GAP: the outgoing stream is NOT stopped up
      // front. It keeps rendering into the preview while the
      // replacement is acquired, and its tracks stop only once
      // the new stream is attached and playing — a Front/Back
      // switch is a clean cut between two live previews, never a
      // frozen black screen while the camera ladder runs. The
      // outgoing stream is released early in exactly two cases:
      // the ladder's NotReadableError retry (the old camera may
      // still hold the device — the precondition the pre-v57
      // entry stop() used to provide) and a start that fails
      // before attaching (a failed start leaves no camera
      // running, exactly as before v57).
      var prevVideo = this.video;
      var prevStream = this.stream;
      var replacing = !!(prevStream && prevVideo === video);
      var attached = false;
      var outgoingReleased = false;
      var self = this;
      function releaseOutgoing() {
        if (outgoingReleased) return;
        outgoingReleased = true;
        if (prevStream) prevStream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} });
        if (self.stream === prevStream) self.stream = null;
        if (prevVideo && prevVideo !== video && prevVideo.srcObject === prevStream) { try { prevVideo.srcObject = null; } catch (e) {} }
      }
      this.video = video;
      this.viewKey = viewKey || null;
      // Preview mirroring is DISPLAY ONLY and only for the front
      // camera. Captures always use the raw video frame (drawImage
      // / detectors read the untransformed pixels), so enrolling on
      // one camera and verifying on the other still compares
      // consistently. v57: the class is applied when the new stream
      // ATTACHES (in the chain below), from the attached track's
      // own reported facing when the device reports one — the
      // constraint ladder can land on a fallback camera, and
      // flipping the class at request time would mirror the
      // still-running outgoing preview for the whole switch.
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        return Promise.reject(new Error('This browser does not expose a camera (getUserMedia unavailable). Open TSG Biom over HTTPS in Chrome or Safari.'));
      }
      function playWithRetry() {
        return video.play().catch(function (err) {
          // AbortError = play() was interrupted by a load/srcObject
          // change. If this start is still the current one and the
          // stream is still attached, one short-delay retry recovers it.
          if (err && err.name === 'AbortError' && token === Cam._token && video.srcObject) {
            return new Promise(function (res) { setTimeout(res, 300); }).then(function () { return video.play(); });
          }
          throw err;
        });
      }
      // Constraint ladder (v17, order reversed in v104): a bare-string
      // facingMode is an EXACT requirement, and on multi-lens Android
      // phones the exact request is the classic OverconstrainedError -
      // the camera "troubles" on both front and back. v104 (Chairman's
      // laptop/tablet order, 2026-11-30 12:39): the ladder now asks the
      // facing as a PREFERENCE first, the exact form second, then any
      // camera at all. A laptop or tablet has ONE camera, usually with
      // no reported facing at all — for it the exact form is a failed
      // (or refused) first attempt on every cold start, while the
      // preference names the same front camera wherever one exists
      // and falls back to whatever camera the device has instead of
      // erroring. A working camera on the other side beats no camera.
      // NotReadableError means the previous camera has not released
      // yet: wait briefly and retry the ladder once before giving up.
      function gum(facing, exact) {
        // v38: scanner-appropriate resolution. The scan only ever
        // reads the palm square (warped to a fixed 128x128 ROI from
        // landmark geometry, which is scale-normalised), so a
        // 1280x720 sensor stream bought pixels the pipeline never
        // uses while every grab, copy and analysis moved them.
        // 640x480 keeps the palm square at several hundred source
        // pixels at checkout distance — multiples of the ROI size.
        var v = { width: { ideal: 640 }, height: { ideal: 480 } };
        if (facing) v.facingMode = exact ? facing : { ideal: facing };
        return navigator.mediaDevices.getUserMedia({ video: v, audio: false });
      }
      function openCamera() {
        // v57: when this start REPLACES a live stream on the same
        // element (a Front/Back switch), the new facing is asked
        // as a preference FIRST and the exact request second —
        // the exact-first order pays the multi-lens Android
        // OverconstrainedError round trip (the v17 note above) on
        // every tap, before the camera that works is even asked.
        // v104: EVERY start now asks preference-first, cold starts
        // included (the v104 note on the ladder above): on a
        // single-camera laptop or tablet the exact form can fail
        // outright, so the camera that works is asked first
        // everywhere, and the exact form remains as the second
        // rung for devices where the preference is refused.
        // Either way the ladder then falls to any camera, and the
        // NotReadableError retry releases the outgoing camera
        // before waiting, restoring the precondition the pre-v57
        // entry stop() provided.
        return gum(facingMode, false).catch(function (e1) {
          if (e1 && (e1.name === 'OverconstrainedError' || e1.name === 'NotFoundError')) return gum(facingMode, true);
          throw e1;
        }).catch(function (e2) {
          if (e2 && (e2.name === 'OverconstrainedError' || e2.name === 'NotFoundError')) return gum(null, false);
          throw e2;
        }).catch(function (e3) {
          if (e3 && e3.name === 'NotReadableError') {
            releaseOutgoing();
            return new Promise(function (res) { setTimeout(res, 700); }).then(function () { return gum(facingMode, false); });
          }
          throw e3;
        });
      }
      // Capture tuning (v21): ask the track for continuous auto-focus
      // and continuous auto-exposure, metered on the centre of the
      // frame, so palm creases stay sharp instead of the lens hunting
      // to the background. Every key is
      // capability-gated: Android Chrome exposes focusMode on many
      // devices, iOS Safari exposes almost none of this - unsupported
      // keys are skipped silently and the stream runs as before.
      function applyCaptureTuning(stream) {
        try {
          var track = stream && stream.getVideoTracks && stream.getVideoTracks()[0];
          if (!track || !track.getCapabilities || !track.applyConstraints) return Promise.resolve();
          var caps = track.getCapabilities() || {};
          var adv = {};
          if (caps.focusMode && caps.focusMode.indexOf('continuous') !== -1) adv.focusMode = 'continuous';
          if (caps.exposureMode && caps.exposureMode.indexOf('continuous') !== -1) adv.exposureMode = 'continuous';
          /* v111: continuous white balance joins the v48 hints —
             under mixed room light (a warm tube, a cool window) a
             locked white balance can leave the palm's tones
             shifted for the whole scan; continuous lets the track
             settle on the scene. Same capability gate as every
             key here: unsupported is skipped silently. */
          if (caps.whiteBalanceMode && caps.whiteBalanceMode.indexOf('continuous') !== -1) adv.whiteBalanceMode = 'continuous';
          if (caps.pointsOfInterest) adv.pointsOfInterest = [{ x: 0.5, y: 0.5 }];
          if (!Object.keys(adv).length) return Promise.resolve();
          return track.applyConstraints({ advanced: [adv] }).catch(function () {});
        } catch (e) { return Promise.resolve(); }
      }
      var p = openCamera().then(function (stream) {
        if (token !== Cam._token) { // a newer start superseded this one
          stream.getTracks().forEach(function (t) { t.stop(); });
          return null;
        }
        Cam.stream = stream;
        video.srcObject = stream;
        attached = true;
        // v57: the mirror follows the camera that actually
        // attached — the track's own reported facing when it
        // reports one, else the requested facing. The ladder's
        // fallback can land on the other side, and the preview
        // must never sit mirrored for a camera that is not the
        // front one (or unmirrored for the front one).
        var track0 = stream.getVideoTracks ? stream.getVideoTracks()[0] : null;
        var trackFacing = null;
        try { trackFacing = track0 && track0.getSettings ? track0.getSettings().facingMode : null; } catch (e) {}
        video.classList.toggle('mirror', (trackFacing === 'user' || trackFacing === 'environment') ? trackFacing === 'user' : facingMode === 'user');
        return playWithRetry().then(function () {
          // v57: the new stream is on screen — the outgoing
          // stream's tracks stop now, and not a moment before.
          releaseOutgoing();
          // Capture tuning FIRST (v48): it issues its own
          // applyConstraints call, and a later call that does not
          // mention torch can drop an already-lit torch back off —
          // so the flash application below runs LAST, on the final
          // track state.
          return applyCaptureTuning(stream);
        }, function (err) {
          releaseOutgoing();
          throw err;
        }).then(function () {
          // Flash is MANUAL only - it is never turned on automatically.
          // The one exception to "only from the toggle": if the user had
          // already chosen Flash On for this view before the camera
          // started, honour that explicit choice now (via the same
          // apply helper the toggle uses) — this is also what
          // re-applies the choice to every re-acquired track (stream
          // restart, Front <-> Back switch). The toggle's honest
          // state (capability disabling + note) is then refreshed
          // for the view either way.
          if (viewKey && typeof flashState !== 'undefined' && typeof refreshFlashUi === 'function') {
            return applyFlashForKey(viewKey).then(function () {
              refreshFlashUi(flashGroupKey(viewKey));
              return stream;
            });
          }
          return stream;
        });
      });
      /* v49 freeze-proofing: the whole start chain — getUserMedia,
         play(), capture tuning, flash application — previously
         had NO overall bound. A getUserMedia promise that never
         settles (wedged driver, abandoned permission surface)
         left every caller waiting forever: camera-start handlers
         stuck on "Starting the camera...", and, worse, a scan
         loop's mid-scan camera swap never returned, so the scan
         blew past its own deadline without ever re-checking it
         and palmScanBusy stayed latched — every later scan on
         every view was blocked ("the site stuck then nothing
         works", 2026-11-24). The start now runs under
         B.withTimeout: on timeout the start is superseded (the
         token bump makes the chain's own guard stop any late
         stream) and any tracks it did attach are released, then
         the rejection reaches the caller's existing camera-error
         surface. 12 s is generous — a healthy start, including
         the NotReadableError retry ladder, lands in ~2 s. */
      var bounded = B.withTimeout(p, CAM_START_TIMEOUT_MS).catch(function (e) {
        // v57: a start that failed BEFORE attaching leaves no
        // camera running (the guarantee the pre-v57 entry stop()
        // gave, restored on the failure path now that the entry
        // no longer stops anything). A superseded start touches
        // nothing — the newer start owns the outgoing stream.
        if (!attached && token === Cam._token) releaseOutgoing();
        if (e && e.code === 'ETIMEOUT' && Cam._starting === bounded) {
          Cam._token++;
          Cam.stop();
          throw new Error('The camera did not start within ' + Math.round(CAM_START_TIMEOUT_MS / 1000) + ' seconds. Close any other app using the camera, check the camera permission for this site, and try again.');
        }
        throw e;
      });
      this._starting = bounded;
      this._startVideo = video;
      this._startKey = viewKey || null;
      this._startFacing = facingMode;
      var clear = function () { if (Cam._starting === bounded) { Cam._starting = null; Cam._startVideo = null; Cam._startKey = null; Cam._startFacing = null; } };
      bounded.then(clear, clear);
      return bounded;
    },
    /* P3c: one bounded auto-focus re-trigger on the live track,
       called by the judgement streams only when a scan's first
       open frames measure soft (the focus-settle window). Where
       the platform exposes a single-shot focus mode, asking for
       it forces a fresh AF cycle; continuous mode (the v48/v111
       hint) is then re-asked so the track is left exactly as the
       capture tuning set it. Capability-gated throughout: a
       platform without single-shot (iOS Safari exposes almost
       none of this) is a silent no-op, and every failure is
       swallowed — refocus must never fail a scan. */
    refocus: function () {
      try {
        var track = this.stream && this.stream.getVideoTracks && this.stream.getVideoTracks()[0];
        if (!track || !track.getCapabilities || !track.applyConstraints) return Promise.resolve();
        var caps = track.getCapabilities() || {};
        if (!caps.focusMode || caps.focusMode.indexOf('single-shot') === -1) return Promise.resolve();
        return track.applyConstraints({ advanced: [{ focusMode: 'single-shot' }] }).catch(function () {}).then(function () {
          if (caps.focusMode.indexOf('continuous') !== -1) {
            return track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(function () {});
          }
        });
      } catch (e) { return Promise.resolve(); }
    },
    stop: function () {
      if (this.stream) {
        this.stream.getTracks().forEach(function (t) { t.stop(); });
        this.stream = null;
        // v48: stopping the stream does NOT clear the view's flash
        // choice. The choice is a preference (see the flash section
        // below): it survives restarts and camera switches, and
        // Cam.start re-applies it to the next track this view
        // acquires. (Before v48 this reset the choice to Off, so
        // the app's own machinery silently destroyed it.)
      }
      if (this.video) { try { this.video.srcObject = null; } catch (e) {} }
    }
  };

  function cameraErrorHTML(err) {
    return '<div class="error">Camera unavailable: ' + esc(err && err.message ? err.message : err) +
      '<br>Allow camera permission for this site and retry. TSG Biom does not simulate a scan when the camera is blocked.</div>';
  }

  /* ---------------- Per-step camera choice (Front / Back) -----------------
     Every camera view has its own independent Front | Back toggle.
     Palm-only product (v33): the enrolment palm step and the terminal
     each keep their own choice for the whole session. Default Front. */
  var camFacing = {
    enrollPalm: 'user', termPalm: 'user', walletOpen: 'user', walletAct: 'user', topup: 'user'
  };
  /* v43: every camera view's video element, by toggle group key —
     the wallet scan card and the add-angles view gained toggles of
     their own, so the old two-way choice became this map. */
  var CAM_VIDEO_IDS = { enrollPalm: 'palmVideo', terminal: 'termVideo', walletAct: 'wScanVideo', walletOpen: 'wScanVideo', topup: 'topVideo' };
  function camVideoId(groupKey) { return CAM_VIDEO_IDS[groupKey] || 'termVideo'; }
  var camRestarters = {}; // key -> function that (re)starts that view's camera
  function termFacingKey() { return 'termPalm'; }
  function syncCamToggle(key) {
    document.querySelectorAll('[data-cam-toggle="' + key + '"] button').forEach(function (b) {
      var on = b.dataset.facing === camFacing[key === 'terminal' ? termFacingKey() : key];
      b.classList.toggle('on', on);
      /* v64 (Seat 1 A-1): the toggle state is published to assistive
         tech, not carried by the .on class alone. */
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function applyMirror(videoId, facing) { var v = $(videoId); if (v) v.classList.toggle('mirror', facing === 'user'); }
  function wireCamToggles() {
    document.querySelectorAll('[data-cam-toggle]').forEach(function (group) {
      var groupKey = group.dataset.camToggle;
      group.querySelectorAll('button').forEach(function (b) {
        b.addEventListener('click', function () {
          var key = groupKey === 'terminal' ? termFacingKey() : groupKey;
          if (camFacing[key] === b.dataset.facing) return;
          camFacing[key] = b.dataset.facing;
          syncCamToggle(groupKey);
          // If this view's camera is live, restart it on the new camera.
          var restart = camRestarters[groupKey];
          var videoId = camVideoId(groupKey);
          var liveRestart = !!(restart && Cam.stream && Cam.video === $(videoId));
          // v57: with a live restart the mirror is NOT flipped
          // here — Cam.start applies it when the new stream
          // attaches, from the attached track's own facing.
          // Flipping it at tap time would mirror the still-running
          // outgoing camera's preview for the whole switch.
          if (!liveRestart) applyMirror(videoId, b.dataset.facing);
          if (liveRestart) restart();
          // v48: with no live restart, the flash toggle's note for
          // the new facing is refreshed here; with a restart,
          // Cam.start refreshes it when the new track lands. Either
          // way the stored flash choice itself is untouched — the
          // torch simply cannot light on the front camera and is
          // re-applied when the back camera returns.
          else refreshFlashUi(groupKey);
        });
      });
    });
  }

  /* ---------------- Per-view flash (torch) choice (v48) ------------------
     Flash is INDEPENDENT and MANUAL - never automatic. Every camera view
     has its own Flash Off | Flash On toggle next to its Front | Back
     toggle, default OFF, remembered per view in this state object -
     keyed exactly like camFacing. The Chairman's order (2026-11-24):
     whenever the BACK camera is open, the flash control must work —
     functionally and smoothly. The RULES live in biometrics.js
     (B.flashUiState / B.applyTorchToTrack) so the suites pin them;
     this section only wires them to the DOM and the live track:
       - The stored choice is a PREFERENCE. It is never reset by the
         app's own machinery: stream restarts, Front <-> Back
         switches and view navigation all keep it, and Cam.start
         re-applies it to every new track (after capture tuning, so
         nothing overwrites it).
       - The torch lights only while the BACK camera is chosen. On
         the front camera the choice stays set — the note says it
         will light on the back camera — and switching back
         restores it.
       - Capability honesty: when the live back camera reports no
         torch (most laptop webcams), refreshFlashUi disables the
         toggle with the note 'Flash not available on this camera'
         instead of leaving a live-looking button that does
         nothing. Flash never throws and never blocks a scan.
       - Toggling applies the constraint to the live track
         directly — the camera and the scan session are NEVER
         restarted by a flash tap, so an in-progress scan or
         enrolment burst continues untouched. */
  var flashState = {
    enrollPalm: false, termPalm: false, walletOpen: false, walletAct: false, topup: false
  };
  function flashGroupKey(key) { return key.indexOf('term') === 0 ? 'terminal' : key; }
  function flashKeyForGroup(groupKey) { return groupKey === 'terminal' ? termFacingKey() : groupKey; }
  function flashVideoId(groupKey) {
    return camVideoId(groupKey);
  }
  function syncFlashToggle(groupKey) {
    var key = flashKeyForGroup(groupKey);
    document.querySelectorAll('[data-flash-toggle="' + groupKey + '"] button').forEach(function (b) {
      var on = (b.dataset.flash === 'on') === !!flashState[key];
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function setFlashNote(groupKey, text) {
    var n = document.querySelector('[data-flash-note="' + groupKey + '"]');
    if (n) n.textContent = text || '';
  }
  /* The live track serving a view's video element, or null when
     that view's camera is not the live one. */
  function flashLiveTrack(groupKey) {
    if (!Cam.stream || Cam.video !== $(flashVideoId(groupKey))) return null;
    return Cam.stream.getVideoTracks ? (Cam.stream.getVideoTracks()[0] || null) : null;
  }
  function trackTorchSupported(track) {
    if (!track) return false;
    try { var caps = track.getCapabilities ? track.getCapabilities() : {}; return !!caps.torch; } catch (e) { return false; }
  }
  /* Recompute a view's flash toggle from the pure rules: the
     highlighted choice, the disabled state and the note. Called
     after every camera start, camera switch and flash tap, so the
     toggle always tells the truth about the live track. */
  function refreshFlashUi(groupKey) {
    var key = flashKeyForGroup(groupKey);
    var track = flashLiveTrack(groupKey);
    var ui = B.flashUiState({
      prefOn: !!flashState[key],
      live: !!track,
      backChosen: camFacing[key] === 'environment',
      torchSupported: trackTorchSupported(track)
    });
    syncFlashToggle(groupKey);
    document.querySelectorAll('[data-flash-toggle="' + groupKey + '"] button').forEach(function (b) {
      b.disabled = !!ui.disabled;
    });
    setFlashNote(groupKey, ui.note);
    return ui;
  }
  /* The single place in the app that applies the torch constraint
     (the capability gate itself lives in B.applyTorchToTrack).
     Resolves true only when the live track actually accepted it. */
  function applyTorchToCurrentTrack(on) {
    var track = Cam.stream && Cam.stream.getVideoTracks ? Cam.stream.getVideoTracks()[0] : null;
    return B.applyTorchToTrack(track, on);
  }
  /* Honour a view key's stored Flash On against the live track.
     The pure rules decide whether the torch may light at all (this
     view's camera live, back camera chosen, torch supported); a
     view whose video is not the live one is left alone. The
     preference itself is NEVER changed here: a camera that cannot
     light the torch today does not erase the user's choice. */
  function applyFlashForKey(key) {
    var groupKey = flashGroupKey(key);
    if (!flashState[key]) return Promise.resolve(false);
    var track = flashLiveTrack(groupKey);
    if (!track) return Promise.resolve(false);
    var ui = B.flashUiState({
      prefOn: true, live: true,
      backChosen: camFacing[key] === 'environment',
      torchSupported: trackTorchSupported(track)
    });
    if (!ui.applyTorch) return Promise.resolve(false);
    return applyTorchToCurrentTrack(true);
  }
  function wireFlashToggles() {
    document.querySelectorAll('[data-flash-toggle]').forEach(function (group) {
      var groupKey = group.dataset.flashToggle;
      group.querySelectorAll('button').forEach(function (b) {
        b.addEventListener('click', function () {
          var key = flashKeyForGroup(groupKey);
          var wantOn = b.dataset.flash === 'on';
          if (!!flashState[key] === wantOn) { refreshFlashUi(groupKey); return; }
          flashState[key] = wantOn;
          if (!wantOn) {
            // Torch off on the live track when this view owns it —
            // applied in place; no camera or scan restart.
            if (flashLiveTrack(groupKey)) applyTorchToCurrentTrack(false);
            refreshFlashUi(groupKey);
            return;
          }
          // Torch on: applied to the live track immediately when
          // this view's back camera is live; on the front camera or
          // with no camera yet, the choice is remembered and
          // Cam.start applies it when a back camera starts.
          // refreshFlashUi sets the honest note either way.
          applyFlashForKey(key).then(function () { refreshFlashUi(groupKey); });
        });
      });
    });
  }

  /* ---------------- Palm CLIP capture (recorded-clip path) --------------
     Why this exists: the live-stream palm path kept failing on a real
     phone (camera start races, inference lag behind the real hand, and
     the mixed-frame averaging trap after the movement check). The clip
     path records a few seconds of real frames first, then analyses
     them one by one with a dedicated Hands processor: movement
     liveness from the openness series, and (v9) a palmprint code from
     each genuine open-palm frame — the landmarks locate the palm
     square, the EDCC encoder reads the print inside it. Legacy v2
     geometry descriptors are still computed per frame so older
     enrolments keep verifying. A single still photo is NOT accepted
     anywhere: with no movement series there is no liveness, so there
     is no scan. */
  /* Analysis-resolution cap (v38): MediaPipe's palm detector reads
     a 256px resize of whatever it is sent and the landmark model a
     fixed-size crop, so input resolution past ~480px on the long
     side buys almost no landmark quality — but the image is handed
     to the graph at full size on every analysed frame, and moving
     those pixels is a real per-frame cost on a phone. Landmarks come
     back NORMALISED (0..1 of the sent image), so landmarks read from
     a downscaled copy of a frame address the original frame with
     the same coordinates: the ROI warp, the texture measures and
     the spoof region all keep reading the full grabbed frame,
     unchanged. Only the detector's input shrinks. The scratch
     canvas follows the same discipline as the verify loop's reused
     capture canvas: it is redrawn only inside a landmarks() call,
     and every pipeline awaits a call's results before the next.
     v44: the cap drops 480 -> 320 on a fixture measurement, not a
     guess (2026-11-23): landmarks quantised to the analysis grid
     (the rig-visible part of reading them from the smaller copy),
     warped from the full frame and scored under the full rule —
     genuine flat 0.499-0.511 at 320 vs 0.504-0.518 at 480, the
     tilt band (av 0.85) 0.518-0.522 vs 0.500-0.504, tilt av 0.90
     0.345-0.351 vs 0.338-0.341, impostor max 0.146 vs 0.142. The
     genuine band holds with the same margin; the saving is the
     smaller graph input handed over on every analysed frame. */
  var ANALYSIS_MAX = 320;
  var analysisScratch = null;
  function analysisImage(image) {
    var w = image && image.width, h = image && image.height;
    if (!w || !h || Math.max(w, h) <= ANALYSIS_MAX) return image;
    var scale = ANALYSIS_MAX / Math.max(w, h);
    if (!analysisScratch) analysisScratch = document.createElement('canvas');
    /* v77: assigning canvas.width (even the same value) clears
       and reallocates the backing store — only assign on change.
       The computed size is identical to before, so the analysed
       frame is pixel-identical. */
    var aw = Math.round(w * scale), ah = Math.round(h * scale);
    if (analysisScratch.width !== aw) analysisScratch.width = aw;
    if (analysisScratch.height !== ah) analysisScratch.height = ah;
    analysisScratch.getContext('2d').drawImage(image, 0, 0, analysisScratch.width, analysisScratch.height);
    return analysisScratch;
  }

  /* ---------------- Detector runtime assembly (v68) --------------
     The five MediaPipe BINARY runtime files (the two WASM
     binaries, the packed-assets data file, the landmark model
     and the graph) cannot travel through the text-only channel
     that ships this app, so on the live host they answered 404
     and the detector could never run at all — every detector
     failure then looked exactly like "no hand" (the root cause
     of the Chairman's 2026-11-26 camera-loop report, and of the
     honest detector-blocked state his screenshot showed once
     v67 stopped the looping). The binaries now travel the way
     the PalmNet weights already do: base64 text parts under
     vendor/mediapipe-hands-0.4.1675469240/parts/, reassembled
     here in the browser before the Hands solution is
     constructed, and handed to MediaPipe as one Blob URL per
     file through locateFile. Everything is served from this
     origin — no CDN, no third-party hotlink (TSG-ONLY
     directive). Each file's byte length and SHA-256 are pinned
     IN CODE below, exactly as the PalmNet pins are held: the
     parts manifest is checked against the pins before any part
     is fetched, and every assembled file is length- and
     hash-verified before its Blob URL exists. Any failure —
     manifest or part fetch, a pin disagreement, a size or hash
     mismatch, no SubtleCrypto — resolves to "not ready" and
     PalmProc's calls land in the v67 detector-health path: the
     honest detector message, never a silent "no hand". */
  var MP_PARTS_DIR = 'vendor/mediapipe-hands-0.4.1675469240/parts/';
  var MP_EXPECTED_FILES = [
    { name: 'hands.binarypb', bytes: 550, sha256: 'ab76c4215fca99cc2db1b5885cb8398d210e59ebe685245f72e692b4b58421e4', mime: 'application/octet-stream' },
    { name: 'hand_landmark_lite.tflite', bytes: 2071408, sha256: 'd7fde8ac11f8ce03f8663775bfc323f4fc9f2a38062b4f4efa142874ef5b2a48', mime: 'application/octet-stream' },
    { name: 'hands_solution_packed_assets.data', bytes: 4326731, sha256: 'bdce7b66bfc5b39ba86a47775c98e0b186fe73f8308c2279f852af4c89ffdf42', mime: 'application/octet-stream' },
    { name: 'hands_solution_simd_wasm_bin.wasm', bytes: 6026259, sha256: '78ef7eb86ebc6424ac06b13f89b9a1fc01ff35e07520e37de98887cf88c06653', mime: 'application/wasm' },
    { name: 'hands_solution_wasm_bin.wasm', bytes: 5917209, sha256: '4e70eaf8063e0e9ac10e682d9d6b55c08d0788f0a8d49925e2e484636526e157', mime: 'application/wasm' }
  ];
  function mpB64ToBytes(b64) {
    var bin = atob(b64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }
  /* v77: chunked twin of mpB64ToBytes for the assembly path.
     The five pinned files carry ~21 MB of base64; the one-shot
     atob + per-char copy measured as the boot profile's worst
     long tasks (622 ms / 540 ms / 432 ms at 4x CPU throttle).
     This decoder walks the base64 text in 256 KB quanta-aligned
     slices and yields to the main thread between slices, so no
     single task exceeds a frame storm while the detector loads.
     It is byte-exact by construction (standard base64 arithmetic,
     padding handled by the output-length guard) and the result
     still faces the same length check and the pinned SHA-256
     verification before any Blob URL exists — a decoder bug
     would fail closed exactly like a corrupted part. */
  var MP_B64_TABLE = null;
  function mpB64ToBytesChunked(b64) {
    if (!MP_B64_TABLE) {
      MP_B64_TABLE = new Int16Array(128).fill(-1);
      var alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
      for (var t = 0; t < alpha.length; t++) MP_B64_TABLE[alpha.charCodeAt(t)] = t;
      MP_B64_TABLE[61] = 0; // '=' padding contributes zero bits; the output-length guard drops its bytes (a -1 here would smear 1-bits into the final group)
    }
    var table = MP_B64_TABLE;
    var len = b64.length;
    var pad = 0;
    if (len >= 1 && b64.charCodeAt(len - 1) === 61) pad++;
    if (len >= 2 && b64.charCodeAt(len - 2) === 61) pad++;
    var out = new Uint8Array((len / 4) * 3 - pad);
    var SLICE = 262144; // chars per task — a multiple of 4 (one quantum = 4 chars)
    var i = 0, o = 0;
    function step() {
      var end = Math.min(i + SLICE, len);
      for (; i < end; i += 4) {
        var n = (table[b64.charCodeAt(i)] << 18) | (table[b64.charCodeAt(i + 1)] << 12) |
                (table[b64.charCodeAt(i + 2)] << 6) | table[b64.charCodeAt(i + 3)];
        if (o < out.length) out[o++] = (n >> 16) & 255;
        if (o < out.length) out[o++] = (n >> 8) & 255;
        if (o < out.length) out[o++] = n & 255;
      }
      if (i < len) return new Promise(function (res) { setTimeout(res, 0); }).then(step);
      return out;
    }
    return Promise.resolve().then(step);
  }
  function mpSha256Hex(bytes) {
    if (typeof crypto === 'undefined' || !crypto.subtle || !crypto.subtle.digest) {
      return Promise.reject(new Error('detector integrity check unavailable (no SubtleCrypto) — the detector is disabled for this load rather than run unverified'));
    }
    return crypto.subtle.digest('SHA-256', bytes).then(function (h) {
      var hex = ''; var hv = new Uint8Array(h);
      for (var i = 0; i < hv.length; i++) hex += ('0' + hv[i].toString(16)).slice(-2);
      return hex;
    });
  }
  var MpRuntime = {
    state: 'idle', // idle | loading | ready | failed
    failReason: '',
    urls: null, // filename -> Blob URL, exactly the five pinned names
    promise: null,
    /* Resolves true once every pinned file is assembled and
       verified; false on any failure. A failed attempt clears
       its own promise so a LATER scan can retry (a transient
       network failure must not brick the detector for the whole
       session — the honest message itself invites a retry);
       concurrent calls share the one in-flight attempt. */
    ensure: function () {
      if (this.urls) return Promise.resolve(true);
      if (this.promise) return this.promise;
      var self = this;
      this.state = 'loading';
      this.promise = this.assemble().then(function (urls) {
        self.urls = urls;
        self.state = 'ready';
        self.promise = null;
        return true;
      }, function (e) {
        self.state = 'failed';
        self.failReason = e && e.message ? e.message : String(e);
        self.promise = null;
        return false;
      });
      return this.promise;
    },
    assemble: function () {
      var self = this;
      var work = fetch(MP_PARTS_DIR + 'manifest.json').then(function (r) {
        if (!r.ok) throw new Error('detector parts manifest HTTP ' + r.status);
        return r.json();
      }).then(function (man) {
        var listed = {};
        (man.files || []).forEach(function (f) { listed[f.name] = f; });
        /* The manifest must name exactly the pinned set, with
           the pinned sizes and hashes — checked before any part
           is fetched, on the same fail-closed terms as the
           PalmNet manifest pre-check. */
        var jobs = MP_EXPECTED_FILES.map(function (exp) {
          var f = listed[exp.name];
          if (!f) throw new Error('detector parts manifest is missing ' + exp.name);
          if (f.bytes !== exp.bytes || f.sha256 !== exp.sha256) {
            throw new Error('detector parts manifest disagrees with this build for ' + exp.name + ' — the detector is disabled for this load');
          }
          delete listed[exp.name];
          return self.assembleFile(exp, f);
        });
        if (Object.keys(listed).length) throw new Error('detector parts manifest lists files this build does not run');
        return Promise.all(jobs);
      }).then(function (urlsArr) {
        var urls = {};
        MP_EXPECTED_FILES.forEach(function (exp, i) { urls[exp.name] = urlsArr[i]; });
        return urls;
      });
      /* One bound for the whole assembly: a scan must never
         wait forever on runtime files (the v67 doctrine). */
      return Promise.race([work, new Promise(function (resolve, reject) {
        setTimeout(function () { reject(new Error('detector runtime assembly timed out')); }, 90000);
      })]);
    },
    assembleFile: function (exp, f) {
      return Promise.all((f.parts || []).map(function (p) {
        return fetch(MP_PARTS_DIR + p).then(function (r) {
          if (!r.ok) throw new Error('detector part HTTP ' + r.status + ' (' + p + ')');
          return r.text();
        });
      })).then(function (texts) {
        return mpB64ToBytesChunked(texts.join('').replace(/\s+/g, ''));
      }).then(function (bytes) {
        if (bytes.length !== exp.bytes) throw new Error('detector file size mismatch (' + exp.name + ': ' + bytes.length + ' != ' + exp.bytes + ')');
        return mpSha256Hex(bytes).then(function (hex) {
          if (hex !== exp.sha256) throw new Error('detector file hash mismatch (' + exp.name + ')');
          return URL.createObjectURL(new Blob([bytes], { type: exp.mime }));
        });
      });
    }
  };

  var PalmProc = {
    hands: null, pending: null, _mpLabel: null, _frameFailed: false, _everResulted: false,
    /* v67: per-call detector health. lastCallFailed() tells
       whether the most recent landmarks call actually RAN the
       detector (its results callback fired — hand found or
       genuinely no hand) or FAILED (the send rejected, the
       results never arrived, the runtime would not construct).
       Each scan stream counts its OWN consecutive failed frames
       and ends with the honest detector message at three —
       never a "no hand" verdict for a detector that could not
       look. The count is deliberately per-stream, not global:
       warm-up calls made while the runtime is still loading
       can fail without poisoning a scan that starts later
       (measured in the rig, 2026-11-26: boot warm-up failures
       during the ~10 s cold load otherwise ended every first
       scan instantly with a false detector verdict). */
    lastCallFailed: function () { return this._frameFailed; },
    /* v83: whether the detector has produced results at least
       once in this page session — the warm gate's evidence that
       a settled dummy chain means a genuinely warm detector,
       not a silently dead one. */
    everResulted: function () { return this._everResulted; },
    /* v51: MediaPipe's own handedness label from the most recent
       results event, exposed for the cross-check in
       analysePalmFrame (B.palmMpHandedness). Diagnostic only —
       the anatomical hand that gates is the geometric reading
       (B.palmAnatomicalHand); this label never decides anything. */
    lastHandedness: function () { return this._mpLabel || null; },
    init: function () {
      /* v68: construction waits on the runtime assembly
         (MpRuntime) — init() is now the fire-and-forget warm-up
         the pre-warm call sites have always treated it as; the
         scan path itself awaits ensureHands() inside
         landmarks(). */
      this.ensureHands();
    },
    /* Resolves true once the Hands instance exists (runtime
       assembled + verified, solution constructed); false when
       the detector cannot run — the caller marks the frame
       failed and the v67 per-stream counting ends the scan
       with the honest detector message. A failed attempt is
       not cached, so a later scan retries the assembly. */
    ensureHands: function () {
      if (this.hands) return Promise.resolve(true);
      if (this._initPromise) return this._initPromise;
      var self = this;
      this._initPromise = MpRuntime.ensure().then(function (ok) {
        self._initPromise = null;
        if (!ok) return false;
        try { self.construct(); } catch (e) { return false; }
        return !!self.hands;
      }, function () { self._initPromise = null; return false; });
      return this._initPromise;
    },
    construct: function () {
      if (this.hands) return;
      var self = this;
      /* v64 (Phase A Step 5.1, Seat 2 H-1): MediaPipe is SELF-HOSTED
         under vendor/ — no third-party code executes in this origin.
         v68: the five binary files resolve to their assembled,
         hash-verified Blob URLs; every other file keeps its
         vendored path. */
      this.hands = new Hands({ locateFile: function (f) {
        var assembled = MpRuntime.urls && MpRuntime.urls[f];
        return assembled || ('vendor/mediapipe-hands-0.4.1675469240/' + f);
      } });
      // v25 A/B: lite landmark model (complexity 0) - the full model
      // is the per-frame bottleneck on a budget phone CPU.
      this.hands.setOptions({ maxNumHands: 1, modelComplexity: 0, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
      this.hands.onResults(function (res) {
        self._everResulted = true; // v67: the runtime finished loading and ran
        self._frameFailed = false; // v67: this call ran the detector — healthy, hand or no hand
        var p = self.pending; self.pending = null;
        self._mpLabel = (res.multiHandedness && res.multiHandedness[0] && res.multiHandedness[0].label) || null;
        if (p) p((res.multiHandLandmarks && res.multiHandLandmarks[0]) ? res.multiHandLandmarks[0] : null);
      });
    },
    landmarks: function (image) {
      var self = this;
      // v68: the call first waits for the runtime assembly +
      // construction (ensureHands). A detector that cannot run
      // — assembly failed, or the Hands global missing so
      // construction threw — marks the call failed and answers
      // no-landmarks, never throws into the scan (the v67 rule,
      // unchanged).
      return this.ensureHands().then(function (ok) {
        if (!ok) { self._frameFailed = true; return null; }
        if (self._everResulted) return self.sendFrame(image);
        /* v77 (Seat 3, single-flight warm-up): MediaPipe's
           SolutionBase.initialize() is NOT re-entrancy-safe
           while its first load is in flight — every send()
           that arrives during the cold load re-enters it and
           runs a complete second initialise pass, and the
           racing passes corrupt each other's bookkeeping
           (the boot page-error family: the packed-assets
           loader's dataFileDownloads read, and the Emscripten
           FS 'buffer' collision — reproduced live by Seat 3,
           2026-11-27). Until the first result lands, sends
           therefore CHAIN: each caller waits for the previous
           send to settle, then sends its own frame. The
           initialise runs exactly once; after warm-up this
           branch is never taken again. Scan streams already
           await each frame, so the chain costs them nothing;
           what it removes is the duplicate 4.3 MB package
           downloads, duplicate WASM compiles, and the wedged-
           instance risk the race carried. */
        var run = function () { return self.sendFrame(image); };
        var p = (self._warmChain || Promise.resolve()).then(run, run);
        self._warmChain = p.then(function () {}, function () {});
        return p;
      });
    },
    sendFrame: function (image) {
      var self = this;
      return new Promise(function (resolve) {
        // Orphan guard: a caller still waiting when a new call arrives
        // is released with null - a silently replaced resolver would
        // hang that caller forever.
        if (self.pending) { var stale = self.pending; self.pending = null; stale(null); }
        var doneFlag = false;
        var finish = function (lm) {
          if (doneFlag) return;
          doneFlag = true;
          clearTimeout(to);
          if (self.pending === finish) self.pending = null;
          resolve(lm);
        };
        // Dropped-frame timeout + rebuild: if onResults never fires
        // for a frame (the MediaPipe graph can drop one), the old code
        // waited forever and the whole scan froze with no message -
        // the v21 phone enrolment stall, 2026-11-20. After 4 s the
        // frame counts as no-hand and the Hands instance is rebuilt,
        // because a wedged graph stays wedged.
        // v67 (Chairman's scan-reliability order, 2026-11-26): the
        // rebuild now applies ONLY to a graph that has already
        // delivered results — a wedged live graph. An instance
        // still in its FIRST load (runtime files still arriving:
        // ~10 s cold on a slow device, measured in the rig) is
        // never torn down: the rebuild's asset preload raced the
        // first load's preload inside the shared runtime module
        // and corrupted it, after which no construction in the
        // page session could ever detect a hand — the detector
        // silently reported "no hand" on every camera forever.
        // A still-loading frame simply waits (45 s bound) and
        // counts as no-hand if the load truly never lands; the
        // failure counter feeds the honest detector message.
        var to = setTimeout(function () {
          self._frameFailed = true; // v67: results never arrived — the detector did not run
          if (self._everResulted) {
            try { if (self.hands && self.hands.close) self.hands.close(); } catch (e) {}
            self.hands = null;
          }
          finish(null);
        }, self._everResulted ? 4000 : 45000);
        self.pending = finish;
        self.hands.send({ image: analysisImage(image) }).catch(function () { self._frameFailed = true; finish(null); });
      });
    }
  };

  function grabVideoFrame(video) {
    var w = video.videoWidth, h = video.videoHeight;
    if (!w || !h) return null;
    // v38: grab cap matches the scanner resolution requested from
    // the camera (640) — a device that negotiates a larger stream
    // anyway is still analysed at scanner size, never at 960.
    var scale = Math.min(1, 640 / Math.max(w, h));
    var canvas = document.createElement('canvas');
    canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  /* Same grab into a caller-owned canvas (v37). Only safe when the
     frame is fully analysed before the next grab — the Show & Pay
     verify loop guarantees that (analysis is awaited per frame), so
     it reuses one canvas instead of allocating a full-frame canvas
     per snap. Enrolment keeps grabVideoFrame: its bursts STORE the
     frames for later analysis, so each needs its own canvas. */
  function grabVideoFrameInto(video, canvas) {
    var w = video.videoWidth, h = video.videoHeight;
    if (!w || !h) return null;
    var scale = Math.min(1, 640 / Math.max(w, h));
    var gw = Math.round(w * scale), gh = Math.round(h * scale);
    if (canvas.width !== gw) canvas.width = gw; // v77: no backing-store realloc when the size is unchanged
    if (canvas.height !== gh) canvas.height = gh;
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    forgetConditionedCanvas(canvas); // v111: a fresh grab into the reused canvas — the next analysis may condition it again
    return canvas;
  }

  /* Palm texture + sharpness from any image source (a recorded frame
     here; the same maths the live captureTexture used), cropped around
     the detected hand so it is the palm's own texture. */
  var measuresScratch = null;
  function palmFrameMeasures(source, sw, sh, lm) {
    try {
      if (!lm || !sw || !sh) return { texture: null, sharpness: 0 };
      var minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
      lm.forEach(function (p) {
        if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
      });
      var cx = (minX + maxX) / 2 * sw, cy = (minY + maxY) / 2 * sh;
      var side = Math.max(maxX - minX, maxY - minY) * 1.15 * Math.max(sw, sh);
      side = Math.min(side, sw, sh);
      if (!(side >= 40)) return { texture: null, sharpness: 0 };
      var sx = Math.max(0, Math.min(sw - side, cx - side / 2));
      var sy = Math.max(0, Math.min(sh - side, cy - side / 2));
      var size = 128;
      // v50: reuse one scratch canvas (the discipline roiScratch
      // and spoofScratch already follow) instead of allocating a
      // fresh canvas on every analysed frame. The draw and the
      // pixel read below are identical and complete synchronously
      // before any other frame is measured, so the numbers a
      // frame produces are unchanged.
      if (!measuresScratch) measuresScratch = document.createElement('canvas');
      /* v77: size-guarded assignment — the same two assignments,
         made only when the size actually changed (assigning
         canvas.width clears and reallocates the backing store). */
      if (measuresScratch.width !== size || measuresScratch.height !== size) { measuresScratch.width = size; measuresScratch.height = size; }
      var canvas = measuresScratch;
      var ctx = canvas.getContext('2d');
      ctx.drawImage(source, sx, sy, side, side, 0, 0, size, size);
      var img = ctx.getImageData(0, 0, size, size).data;
      var gray = new Array(size * size);
      for (var i = 0; i < size * size; i++) gray[i] = Math.round(0.299 * img[i * 4] + 0.587 * img[i * 4 + 1] + 0.114 * img[i * 4 + 2]);
      var tex = B.lbpHistogram(gray, size, size);
      return { texture: B.palmTextureSane(tex) ? tex : null, sharpness: B.laplacianVariance(gray, size, size) };
    } catch (e) { return { texture: null, sharpness: 0 }; }
  }

  /* Palmprint ROI + EDCC codes from a recorded frame (v9): the landmarks
     locate the palm square, the warp cuts it out, the encoder reads the
     print itself. Returns { code, codeM } (codeM = the mirror twin's
     code, v15) or null. */
  var roiScratch = null;
  function palmCodesFromFrame(frame, lm) {
    try {
      var w = frame.width, h = frame.height;
      if (!w || !h || !lm || lm.length !== 21) return null;
      // v25: crop around the hand (landmark bbox + 1.3 knuckle-spans of
      // margin, which covers the whole ROI square) and run the
      // grayscale pass on the crop only. The old code converted every
      // pixel of a ~960px frame on every analysed frame - a real cost
      // on a phone CPU, for a warp that only ever reads the palm area.
      // Landmarks are re-based into crop space; the warp output is the
      // same palm square.
      var minX = 1, minY = 1, maxX = 0, maxY = 0, i, p;
      for (i = 0; i < 21; i++) {
        p = lm[i];
        if (!p || !isFinite(Number(p.x)) || !isFinite(Number(p.y))) return null;
        if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
      }
      var spanPx = Math.hypot((Number(lm[17].x) - Number(lm[5].x)) * w, (Number(lm[17].y) - Number(lm[5].y)) * h);
      if (!(spanPx > 0)) return null;
      var margin = spanPx * 1.3;
      var ox = Math.max(0, Math.floor(minX * w - margin)), oy = Math.max(0, Math.floor(minY * h - margin));
      var ex = Math.min(w, Math.ceil(maxX * w + margin)), ey = Math.min(h, Math.ceil(maxY * h + margin));
      var cw = ex - ox, ch = ey - oy;
      if (!(cw >= 40 && ch >= 40)) return null;
      if (!roiScratch) roiScratch = document.createElement('canvas');
      if (roiScratch.width !== cw) roiScratch.width = cw; // v77: size-guarded (see analysisImage)
      if (roiScratch.height !== ch) roiScratch.height = ch;
      var ctx = roiScratch.getContext('2d');
      ctx.drawImage(frame, ox, oy, cw, ch, 0, 0, cw, ch);
      var img = ctx.getImageData(0, 0, cw, ch).data;
      var gray = new Array(cw * ch);
      for (i = 0; i < cw * ch; i++) gray[i] = Math.round(0.299 * img[i * 4] + 0.587 * img[i * 4 + 1] + 0.114 * img[i * 4 + 2]);
      var clm = lm.map(function (q) { return { x: (Number(q.x) * w - ox) / cw, y: (Number(q.y) * h - oy) / ch, z: q.z }; });
      var roi = B.palmRoiFromLandmarks(gray, cw, ch, clm);
      if (!roi) return null;
      var code = B.palmprintEncode(roi, B.PALMPRINT_ROI_SIZE, B.PALMPRINT_ROI_SIZE);
      var flipped = B.flipGrayHorizontal(roi, B.PALMPRINT_ROI_SIZE, B.PALMPRINT_ROI_SIZE);
      var codeM = flipped ? B.palmprintEncode(flipped, B.PALMPRINT_ROI_SIZE, B.PALMPRINT_ROI_SIZE) : null;
      return { code: code, codeM: codeM, roi: roi };
    } catch (e) { return null; }
  }

  var spoofScratch = null;
  /* Downscale a recorded frame and run the screen-spoof detector on
     it (v18). Returns the detector result plus the frame's mean
     brightness (used for the field-test lighting tag), or null.
     v36: the frame's landmarks scope the detector's grid analysis to
     the palm region - a screen replay carries its pixel grid in the
     palm image itself, while patterned surfaces elsewhere in the room
     must not convict a live scan.
     v40: the scope is now the palm HULL (palmHullRegionPx: the convex
     hull of the palm-body landmarks, eroded 10%), not the ROI square.
     The square admitted the surface the hand hovers over, and a glossy
     printed page inside it convicted a live scan on 2026-11-23. Inside
     the hull the detector additionally requires the grid to cover a
     clear majority of the palm before it may convict on grid alone.
     No landmarks (or no usable hull) passes a null region: that frame
     then carries no grid evidence either way - the gate never falls
     back to the square or the whole frame. Bezel and glare stay
     whole-frame. */
  function spoofSample(frame, lm) {
    try {
      if (!spoofScratch) spoofScratch = document.createElement('canvas');
      var w = 160, h = Math.max(48, Math.round(160 * frame.height / frame.width));
      /* v113 P3: size-guarded assignment, the v77 discipline every
         sibling scratch already carries — assigning canvas.width
         (even the same value) clears and reallocates the backing
         store, and this sampler runs on every analysed frame.
         The computed size is identical, so the sampled pixels and
         every detector number are unchanged; the store is only
         reallocated when the size actually changes. */
      if (spoofScratch.width !== w) spoofScratch.width = w;
      if (spoofScratch.height !== h) spoofScratch.height = h;
      var ctx = spoofScratch.getContext('2d');
      ctx.drawImage(frame, 0, 0, w, h);
      var img = ctx.getImageData(0, 0, w, h).data;
      var gray = new Array(w * h), sum = 0;
      for (var i = 0; i < w * h; i++) { var v = Math.round(0.299 * img[i * 4] + 0.587 * img[i * 4 + 1] + 0.114 * img[i * 4 + 2]); gray[i] = v; sum += v; }
      var region = lm ? B.palmHullRegionPx(w, h, lm) : null;
      var chk = B.screenSpoofCheck(gray, w, h, region);
      chk.meanBrightness = sum / (w * h);
      return chk;
    } catch (e) { return null; }
  }
  /* ================= scan streams =================
     Registration (v45) is a live watch stream: the moment a sharp
     open palm passes the quality gate, a single 900 ms burst runs
     and banks 3 packed templates; passive liveness is read across
     the burst. Checkout is Show & Pay: the customer holds an open
     palm like tapping a card; frames stream continuously, the
     v19 screen-lattice coherence gate samples them, passive
     liveness reads the natural micro-shift across the streamed
     poses, and matching runs per frame (in a Web Worker) with the
     spec's 1-snap packed match. */

  function waitMs(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }

  /* Instant audio (Web Audio, no files) + voice confirmation. Every
     call is guarded: a device without audio simply stays silent. */
  var Snd = {
    ctx: null,
    ac: function () {
      try {
        if (!this.ctx) { var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; this.ctx = new AC(); }
        if (this.ctx.state === 'suspended') this.ctx.resume();
        return this.ctx;
      } catch (e) { return null; }
    },
    tone: function (freq, at, dur, type, vol) {
      var ac = this.ac(); if (!ac) return;
      try {
        var o = ac.createOscillator(), g = ac.createGain();
        o.type = type || 'sine'; o.frequency.value = freq;
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(vol || 0.15, at + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
        o.connect(g); g.connect(ac.destination);
        o.start(at); o.stop(at + dur + 0.03);
      } catch (e) {}
    },
    chime: function () { var ac = this.ac(); if (!ac) return; var t = ac.currentTime; this.tone(987.77, t, 0.10, 'sine', 0.16); this.tone(1318.51, t + 0.085, 0.16, 'sine', 0.16); },
    tick: function () { var ac = this.ac(); if (!ac) return; this.tone(1567.98, ac.currentTime, 0.035, 'sine', 0.07); },
    buzz: function () {
      var ac = this.ac();
      if (ac) { var t = ac.currentTime; this.tone(164.81, t, 0.08, 'square', 0.08); this.tone(164.81, t + 0.13, 0.08, 'square', 0.08); }
      try { if (navigator.vibrate) navigator.vibrate([50, 40, 50]); } catch (e) {}
    },
    speak: function (text) {
      try {
        if (!('speechSynthesis' in window)) return;
        var u = new SpeechSynthesisUtterance(text);
        u.rate = 1.05;
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(u);
      } catch (e) {}
    }
  };

  /* Palmprint matching in a Web Worker (source assembled from the
     real biometrics functions, so the worker runs the shipping
     comparer). Any worker failure or silence falls back to the main
     thread - the verdict is identical either way. */
  var Match = {
    w: null, tried: false, seq: 0, pending: {},
    init: function () {
      if (this.tried) return;
      this.tried = true;
      try {
        var url = URL.createObjectURL(new Blob([B.palmprintWorkerSource()], { type: 'text/javascript' }));
        this.w = new Worker(url);
        var self = this;
        this.w.onmessage = function (e) {
          var p = self.pending[e.data.id];
          if (p) { delete self.pending[e.data.id]; p(e.data); }
        };
        this.w.onerror = function () { self.w = null; };
      } catch (e) { this.w = null; }
    },
    verify: function (profile, liveCodes) {
      this.init();
      if (!this.w) return Promise.resolve(B.verifyPalmprintProfile(profile, liveCodes));
      var self = this;
      var id = ++this.seq;
      return new Promise(function (resolve) {
        var done = false;
        var finishWith = function (r) {
          if (done) return;
          done = true;
          resolve(r || B.verifyPalmprintProfile(profile, liveCodes));
        };
        var to = setTimeout(function () { delete self.pending[id]; finishWith(null); }, 5000);
        self.pending[id] = function (msg) { clearTimeout(to); finishWith(msg && msg.result); };
        try { self.w.postMessage({ id: id, profile: profile, liveCodes: liveCodes }); }
        catch (e) { clearTimeout(to); delete self.pending[id]; finishWith(null); }
      });
    },
    /* Verify from live ROIs. v45: the worker encodes each ROI's
       96x96 patch once (plus its mirror twin), packs it, and the
       5-shift popcount matcher judges it against the enrolled
       packed templates. The watchdog is longer than the code
       path's. Any failure falls back to the identical main-thread
       function.
       opts.fast routes to verifyPalmprintRoisFast — the same pairs,
       produced in priority order with the shift-level early exit;
       on a pass the reported score is the deciding pair's true
       score rather than the full max. The per-frame streaming call
       uses it; finalOut keeps the exact path.
       opts.exhaustive (Field Test Mode) disables the early exit in
       both paths and carries the per-shift log back on the result. */
    verifyRois: function (profile, liveRois, opts) {
      this.init();
      var fast = !!(opts && opts.fast);
      var exhaustive = !!(opts && opts.exhaustive);
      // v51: the probe's hand rides the call so the hand gate
      // (B.verifyPackedProbes) judges candidacy identically on
      // the worker and on the main-thread fallback.
      var probeHand = (opts && (opts.probeHand === 'left' || opts.probeHand === 'right')) ? opts.probeHand : null;
      var mainThread = function () {
        if (!fast) return B.verifyPalmprintRois(profile, liveRois, { exhaustive: exhaustive, probeHand: probeHand });
        var sink = {};
        var r = B.verifyPalmprintRoisFast(profile, liveRois, { exhaustive: exhaustive, timing: sink, probeHand: probeHand });
        if (r) r.timing = sink;
        return r;
      };
      if (!this.w) return Promise.resolve(mainThread());
      var self = this;
      var id = ++this.seq;
      return new Promise(function (resolve) {
        var done = false;
        var finishWith = function (r) {
          if (done) return;
          done = true;
          resolve(r || mainThread());
        };
        var to = setTimeout(function () { delete self.pending[id]; finishWith(null); }, 20000);
        self.pending[id] = function (msg) {
          clearTimeout(to);
          var r = msg && msg.result;
          if (r && msg.timing) r.timing = msg.timing;
          finishWith(r);
        };
        try { self.w.postMessage({ id: id, profile: profile, liveRois: liveRois, fast: fast, exhaustive: exhaustive, probeHand: probeHand }); }
        catch (e) { clearTimeout(to); delete self.pending[id]; finishWith(null); }
      });
    },
    /* Verify the same live ROIs against several profiles in one
       worker call — the probe is encoded once inside the worker
       and scored against each profile, instead of one full
       re-encode per profile. Each result is the exact
       verifyPalmprintProfile result for that profile. Used by the
       impostor-max diagnostic and the identification stream. */
    verifyRoisMulti: function (profiles, liveRois, opts) {
      this.init();
      // One shared composition (B.verifyPalmprintProfilesRois) on
      // both sides of the worker boundary. opts.exhaustive disables
      // the shift early exit and carries per-shift logs back. The
      // stage-timing sink rides back as results.timing.
      // v51: opts.probeHand rides along — the gate is per-profile
      // inside the composition (each profile's own recorded hand
      // is judged against the one probe hand).
      var exhaustive = !!(opts && opts.exhaustive);
      var probeHand = (opts && (opts.probeHand === 'left' || opts.probeHand === 'right')) ? opts.probeHand : null;
      var mainThread = function () {
        var sink = {};
        var rs = B.verifyPalmprintProfilesRois(profiles, liveRois, { exhaustive: exhaustive, timing: sink, probeHand: probeHand });
        rs.timing = sink;
        return rs;
      };
      if (!this.w) return Promise.resolve(mainThread());
      var self = this;
      var id = ++this.seq;
      return new Promise(function (resolve) {
        var done = false;
        var finishWith = function (rs) {
          if (done) return;
          done = true;
          resolve(rs || mainThread());
        };
        var to = setTimeout(function () { delete self.pending[id]; finishWith(null); }, 20000);
        self.pending[id] = function (msg) {
          clearTimeout(to);
          var rs = msg && msg.results;
          if (rs && msg.timing) rs.timing = msg.timing;
          finishWith(rs);
        };
        try { self.w.postMessage({ id: id, profiles: profiles, liveRois: liveRois, exhaustive: exhaustive, probeHand: probeHand }); }
        catch (e) { clearTimeout(to); delete self.pending[id]; finishWith(null); }
      });
    }
  };

  /* PalmNet neural runtime (v47; v65 engine): the PalmNet model
     (see the PalmNet section in biometrics.js for what the model
     is and where its threshold came from) runs on TSG's OWN Palm
     Engine — the dedicated inference runtime in biometrics.js.
     v47–v64 ran it on ONNX Runtime Web (CDN, then self-hosted);
     v65 removes that third-party runtime entirely under the
     TSG-ONLY property directive, through the parity gate (zero
     verdict differences at the 0.5895 bar on the full bench EVAL
     protocol). The model lives IN THIS REPO under models/palmnet/
     as the TSGP container (program.json + base64 text parts of
     the weights blob + a manifest; the snapshot-push channel
     that ships this app carries UTF-8 text only, so the weights
     travel as text and are reassembled and verified in memory
     against the hashes pinned in code below).

     Inference runs in a dedicated worker so it can never block
     the scan loop; the worker is assembled from TSG source only
     (B.palmEngineSource + B.palmnetPreprocessSource — the very
     functions the parity suite proves against the Python
     training pipeline). If the worker cannot be built or dies,
     the same engine is created on the main thread as a fallback
     (it is a fallback, not the plan).

     FAIL-SOFT BY CONSTRUCTION: every failure — no Worker, model
     fetch/size/hash failure, engine error, a hung call —
     resolves to "no neural evidence" and flips state to 'failed'
     with a plain reason. The scan paths treat that exactly like
     a profile with no neural bank: the app behaves as v46, EDCC
     only, and diagnostics carry the honest status note
     (PalmNet.statusNote). Nothing here ever throws into a scan,
     an enrolment or a wallet flow. */
  function palmnetWorkerMain() {
    // Runs INSIDE the PalmNet worker. In scope there:
    // createTsgPalmEngine (via B.palmEngineSource — TSG's own
    // inference runtime, v65) and palmnetPreprocessRoi /
    // PALMNET_INPUT_SIZE (via B.palmnetPreprocessSource) —
    // nothing from app.js, and no third-party code at all.
    var engine = null;
    /* v77: bounded fetch, defined INSIDE the worker main. This
       function is stringified into the worker (initWorker), so
       it must stay fully self-contained — no app.js helpers
       exist in that scope. (An earlier v77 edit referenced the
       main thread's fetchWithTimeout here; the v55 harness,
       which runs this function exactly as the worker does,
       caught it before it shipped.) */
    function fetchBounded(url, ms) {
      if (typeof AbortController === 'undefined') return fetch(url);
      var ctl = new AbortController();
      var timer = setTimeout(function () { try { ctl.abort(); } catch (e) {} }, ms || 30000);
      return fetch(url, { signal: ctl.signal }).then(function (r) { clearTimeout(timer); return r; }, function (e) { clearTimeout(timer); throw e; });
    }
    function b64ToBytes(b64) {
      var bin = atob(b64);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return bytes;
    }
    function sha256Hex(bytes) {
      if (typeof crypto === 'undefined' || !crypto.subtle || !crypto.subtle.digest) {
        return Promise.reject(new Error('model integrity check unavailable (no SubtleCrypto) — neural matching is disabled for this load'));
      }
      return crypto.subtle.digest('SHA-256', bytes).then(function (h) {
        var hex = '';
        var hv = new Uint8Array(h);
        for (var i = 0; i < hv.length; i++) hex += ('0' + hv[i].toString(16)).slice(-2);
        return hex;
      });
    }
    function loadModel(manifestUrl, expectedModelId, expectedWeightsSha256, expectedWeightsBytes, expectedProgramSha256) {
      return fetchBounded(manifestUrl, 30000).then(function (r) { // v77: bounded
        if (!r.ok) throw new Error('model manifest HTTP ' + r.status);
        return r.json();
      }).then(function (man) {
        // v55 (AUDIT-v54.md, Defect 3): a manifest that NAMES a
        // different model than this build runs is refused here,
        // before any part is fetched — the engine is never
        // created, the rejection lands in PalmNet's fail-soft
        // state with this reason, and the app runs EDCC-only
        // with the mismatch stated in the status note. A
        // manifest with NO modelId keeps the pre-v55 behaviour
        // (older manifests stay loadable).
        if (man.modelId && expectedModelId && man.modelId !== expectedModelId) {
          throw new Error('PalmNet model mismatch: this build runs ' + expectedModelId + ' but the served model is ' + man.modelId + ' — neural matching is disabled for this load rather than run a model under the wrong bar');
        }
        // v64 (Seat 2 H-5): a manifest whose recorded hash disagrees
        // with the hash pinned in this build's code is refused before
        // any part is fetched, on the same fail-soft terms. v65: the
        // pin is the TSGP container's weights hash.
        if (man.weightsSha256 && expectedWeightsSha256 && man.weightsSha256 !== expectedWeightsSha256) {
          throw new Error('PalmNet model hash mismatch: the served manifest records a different model than this build runs — neural matching is disabled for this load');
        }
        var base = manifestUrl.replace(/[^/]*$/, '');
        // The program (the engine's schedule) is integrity-checked
        // against its own code pin before the weights are fetched:
        // the schedule IS code, exactly as the weights are.
        return fetchBounded(base + man.programFile, 30000).then(function (r) { // v77: bounded
          if (!r.ok) throw new Error('model program HTTP ' + r.status);
          return r.text();
        }).then(function (programText) {
          var programBytes = new TextEncoder().encode(programText);
          return sha256Hex(programBytes).then(function (phex) {
            if (expectedProgramSha256 && phex !== expectedProgramSha256) throw new Error('model program hash mismatch');
            var program = JSON.parse(programText);
            return Promise.all(man.parts.map(function (p) {
              return fetchBounded(base + p, 30000).then(function (r) { // v77: bounded
                if (!r.ok) throw new Error('model part HTTP ' + r.status);
                return r.text();
              });
            })).then(function (texts) {
              var bytes = b64ToBytes(texts.join(''));
              if (bytes.length !== man.weightsBytes) throw new Error('model size mismatch (' + bytes.length + ' != ' + man.weightsBytes + ')');
              if (expectedWeightsBytes && bytes.length !== expectedWeightsBytes) throw new Error('model size mismatch (' + bytes.length + ' != pinned ' + expectedWeightsBytes + ')');
              return sha256Hex(bytes).then(function (hex) {
                if (hex !== (expectedWeightsSha256 || man.weightsSha256)) throw new Error('model hash mismatch');
                return createTsgPalmEngine().load(program, bytes.buffer);
              });
            });
          });
        });
      });
    }
    function runOne(roi, size) {
      var input = palmnetPreprocessRoi(roi, size);
      if (!input) return Promise.resolve(null);
      try {
        var out = engine.run(input, [1, 3, PALMNET_INPUT_SIZE, PALMNET_INPUT_SIZE]);
        return Promise.resolve(Array.prototype.slice.call(out.data));
      } catch (e) { return Promise.resolve(null); }
    }
    onmessage = function (e) {
      var d = e.data || {};
      if (d.type === 'init') {
        loadModel(d.manifestUrl, d.expectedModelId, d.expectedWeightsSha256, d.expectedWeightsBytes, d.expectedProgramSha256).then(function (eng) {
          engine = eng;
          postMessage({ type: 'ready' });
        }, function (err) {
          postMessage({ type: 'error', message: String(err && err.message ? err.message : err) });
        });
      } else if (d.type === 'embed') {
        if (!engine) { postMessage({ type: 'emb', id: d.id, emb: null, embM: null }); return; }
        runOne(d.roi, d.size).then(function (emb) {
          if (d.roiM) {
            return runOne(d.roiM, d.size).then(function (embM) {
              postMessage({ type: 'emb', id: d.id, emb: emb, embM: embM });
            });
          }
          postMessage({ type: 'emb', id: d.id, emb: emb, embM: null });
        }).catch(function () { postMessage({ type: 'emb', id: d.id, emb: null, embM: null }); });
      }
    };
  }
  /* v55 (AUDIT-v54.md, Defect 3): the model id this build
     runs — the same named constant that stamps every bank
     (B.PALMNET_MODEL_ID, defined beside PALMNET_THRESHOLD in
     biometrics.js). Both load paths check the served
     manifest against it: a manifest naming any other model
     is refused (fail-soft to EDCC with the mismatch in the
     status note), so a mixed update can never run a model
     under the wrong bar or write banks under the wrong
     stamp. A manifest with no modelId loads as before. */
  var PALMNET_EXPECTED_MODEL_ID = B.PALMNET_MODEL_ID;
  /* v64 (Seat 2 H-5): the model's expected SHA-256 and byte length are
     pinned IN CODE, beside the model id — not read from the runtime-
     fetched manifest. The 0.5895 bar is specific to these exact bytes,
     so the model IS code: a model change requires a code change. Both
     loader paths (worker + main-thread fallback) verify length AND
     hash against these constants before any engine is created, and a
     context without SubtleCrypto fails soft to EDCC-only — the check
     is never silently skipped.
     v65 (TSG-ONLY programme): the pinned values are now the TSGP
     container's — the WEIGHTS blob hash/length and the PROGRAM
     (schedule) hash. The weights are a byte-exact repack of the
     v54 Round 3 ONNX model (per-tensor max diff 0.0), and the
     engine passed the parity gate at these pins, so the bar and
     every banked embedding stand unchanged. */
  var PALMNET_EXPECTED_SHA256 = 'e050a574a8b32c3e6ca234c6590c2e1a2f0dd6d4858400f74335a3967bb2812d';
  var PALMNET_EXPECTED_BYTES = 4278756;
  var PALMNET_EXPECTED_PROGRAM_SHA256 = 'ebbf5a29d98f882f14960bd6ac7a8045b5195d07e76d0a584b7f50b5dc4b8aad';
  var PalmNet = {
    state: 'idle', // idle | loading | ready | failed
    failReason: '',
    /* v65: the model runs on TSG's own Palm Engine (biometrics.js);
       there is no runtime URL and no third-party code to load. */
    modelManifest: 'models/palmnet/manifest.json',
    w: null, seq: 0, pending: {},
    engine: null, // main-thread fallback engine (B.createTsgPalmEngine)
    readyPromise: null,
    cache: (typeof WeakMap !== 'undefined') ? new WeakMap() : null, // roi array -> Promise<pair|null>
    init: function () {
      if (this.readyPromise) return this.readyPromise;
      this.state = 'loading';
      var self = this;
      this.readyPromise = this.initWorker()
        .catch(function () { return self.initMainThread(); })
        .then(function () { self.state = 'ready'; return true; })
        .catch(function (e) {
          self.state = 'failed';
          self.failReason = e && e.message ? e.message : String(e);
          return false;
        });
      return this.readyPromise;
    },
    initWorker: function () {
      var self = this;
      return new Promise(function (resolve, reject) {
        if (typeof Worker === 'undefined') { reject(new Error('Web Workers unavailable')); return; }
        var settled = false;
        var to = setTimeout(function () {
          if (settled) return;
          settled = true;
          try { if (self.w) self.w.terminate(); } catch (e) {}
          self.w = null;
          reject(new Error('neural worker start timed out'));
        }, 45000);
        try {
          /* v65: the worker source is TSG code only — the Palm
             Engine factory and the preprocess functions, both
             stringified from biometrics.js, plus the worker main.
             (v64's absolutised vendor URLs are gone with the
             runtime they loaded.) */
          var src = B.palmEngineSource() +
            B.palmnetPreprocessSource() +
            'var palmnetWorkerMain = ' + palmnetWorkerMain.toString() + ';\npalmnetWorkerMain();\n';
          var url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
          self.w = new Worker(url);
          self.w.onmessage = function (e) {
            var d = e.data || {};
            if (d.type === 'ready') {
              if (settled) return;
              settled = true;
              clearTimeout(to);
              resolve();
            } else if (d.type === 'error') {
              if (settled) return;
              settled = true;
              clearTimeout(to);
              try { self.w.terminate(); } catch (err) {}
              self.w = null;
              reject(new Error(d.message || 'neural worker failed to load the model'));
            } else if (d.type === 'emb') {
              var p = self.pending[d.id];
              if (p) { delete self.pending[d.id]; p(d); }
            }
          };
          self.w.onerror = function () {
            if (!settled) {
              settled = true;
              clearTimeout(to);
              self.w = null;
              reject(new Error('neural worker error'));
            } else {
              // A live worker died mid-flight: pending embeds
              // resolve null through their own timeouts; future
              // embeds fail soft.
              self.w = null;
              if (self.state === 'ready') { self.state = 'failed'; self.failReason = 'neural worker error'; }
            }
          };
          self.w.postMessage({ type: 'init', manifestUrl: new URL(self.modelManifest, window.location.href).href, expectedModelId: PALMNET_EXPECTED_MODEL_ID, expectedWeightsSha256: PALMNET_EXPECTED_SHA256, expectedWeightsBytes: PALMNET_EXPECTED_BYTES, expectedProgramSha256: PALMNET_EXPECTED_PROGRAM_SHA256 });
        } catch (e) {
          if (!settled) { settled = true; clearTimeout(to); reject(e); }
        }
      });
    },
    /* v65: fetch + verify the TSGP container (program + weights)
       for the main-thread fallback. The checks are the worker
       loader's, verbatim in effect: model id, manifest weights
       hash vs the code pin, program hash vs its code pin, weights
       length vs manifest AND pin, weights SHA-256 vs the pin —
       and without SubtleCrypto the load fails soft to EDCC-only
       instead of running unverified bytes (v64 H-5 discipline). */
    fetchModelContainer: function () {
      var self = this;
      function sha256Hex(bytes) {
        if (typeof crypto === 'undefined' || !crypto.subtle || !crypto.subtle.digest) {
          return Promise.reject(new Error('model integrity check unavailable (no SubtleCrypto) — neural matching is disabled for this load'));
        }
        return crypto.subtle.digest('SHA-256', bytes).then(function (h) {
          var hex = '';
          var hv = new Uint8Array(h);
          for (var i = 0; i < hv.length; i++) hex += ('0' + hv[i].toString(16)).slice(-2);
          return hex;
        });
      }
      return fetchWithTimeout(self.modelManifest, null, 30000).then(function (r) { // v77: bounded
        if (!r.ok) throw new Error('model manifest HTTP ' + r.status);
        return r.json();
      }).then(function (man) {
        // v55: the same model-id check as the worker loader —
        // a manifest naming a different model than this build
        // runs is refused before any part is fetched, and the
        // rejection surfaces through PalmNet's fail-soft state.
        if (man.modelId && man.modelId !== PALMNET_EXPECTED_MODEL_ID) {
          throw new Error('PalmNet model mismatch: this build runs ' + PALMNET_EXPECTED_MODEL_ID + ' but the served model is ' + man.modelId + ' — neural matching is disabled for this load rather than run a model under the wrong bar');
        }
        // v64 (Seat 2 H-5): the same code-pinned hash screen as the
        // worker loader — a manifest recording a different hash than
        // the build's pin is refused before any part is fetched.
        if (man.weightsSha256 && man.weightsSha256 !== PALMNET_EXPECTED_SHA256) {
          throw new Error('PalmNet model hash mismatch: the served manifest records a different model than this build runs — neural matching is disabled for this load');
        }
        var base = self.modelManifest.replace(/[^/]*$/, '');
        return fetchWithTimeout(base + man.programFile, null, 30000).then(function (r) { // v77: bounded
          if (!r.ok) throw new Error('model program HTTP ' + r.status);
          return r.text();
        }).then(function (programText) {
          return sha256Hex(new TextEncoder().encode(programText)).then(function (phex) {
            if (phex !== PALMNET_EXPECTED_PROGRAM_SHA256) throw new Error('model program hash mismatch');
            var program = JSON.parse(programText);
            return Promise.all(man.parts.map(function (p) {
              return fetchWithTimeout(base + p, null, 30000).then(function (r) { // v77: bounded
                if (!r.ok) throw new Error('model part HTTP ' + r.status);
                return r.text();
              });
            })).then(function (texts) {
              var bin = atob(texts.join(''));
              var bytes = new Uint8Array(bin.length);
              for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
              if (bytes.length !== man.weightsBytes) throw new Error('model size mismatch (' + bytes.length + ' != ' + man.weightsBytes + ')');
              if (bytes.length !== PALMNET_EXPECTED_BYTES) throw new Error('model size mismatch (' + bytes.length + ' != pinned ' + PALMNET_EXPECTED_BYTES + ')');
              return sha256Hex(bytes).then(function (hex) {
                if (hex !== PALMNET_EXPECTED_SHA256) throw new Error('model hash mismatch');
                return { program: program, bytes: bytes };
              });
            });
          });
        });
      });
    },
    initMainThread: function () {
      var self = this;
      // v49 freeze-proofing: the worker path is bounded (45 s in
      // initWorker) and per-call embeds are bounded (4 s worker /
      // 6 s race in embedPair); this main-thread fallback keeps
      // the same 60 s bound, so PalmNet.init() can never sit in
      // 'loading' forever — a timeout rejects into init()'s catch,
      // the state flips to 'failed' with the reason, and the app
      // runs EDCC-only: the designed fail-soft. v65: the fallback
      // engine is TSG's own (B.createTsgPalmEngine), created
      // synchronously from the verified container.
      return B.withTimeout(this.fetchModelContainer().then(function (c) {
        self.engine = B.createTsgPalmEngine().load(c.program, c.bytes.buffer);
      }), 60000);
    },
    embedViaWorker: function (roi, roiM) {
      var self = this;
      var id = ++this.seq;
      return new Promise(function (resolve) {
        var done = false;
        var finishWith = function (pair) { if (!done) { done = true; resolve(pair); } };
        var to = setTimeout(function () { delete self.pending[id]; finishWith(null); }, 4000);
        self.pending[id] = function (msg) {
          clearTimeout(to);
          finishWith(self.pairFromRaw(msg && msg.emb, msg && msg.embM));
        };
        try {
          self.w.postMessage({ id: id, type: 'embed', roi: Array.prototype.slice.call(roi), roiM: roiM ? Array.prototype.slice.call(roiM) : null, size: B.PALMPRINT_ROI_SIZE });
        } catch (e) { clearTimeout(to); delete self.pending[id]; finishWith(null); }
      });
    },
    pairFromRaw: function (rawA, rawB) {
      var a = rawA ? B.palmnetNormaliseEmbedding(rawA) : null;
      var b = rawB ? B.palmnetNormaliseEmbedding(rawB) : null;
      if (!a && !b) return null;
      return [a, b];
    },
    embedOnMain: function (roi, roiM) {
      var self = this;
      function runOne(r) {
        var input = B.palmnetPreprocessRoi(r, B.PALMPRINT_ROI_SIZE);
        if (!input || !self.engine) return Promise.resolve(null);
        try {
          var out = self.engine.run(input, [1, 3, B.PALMNET_INPUT_SIZE, B.PALMNET_INPUT_SIZE]);
          return Promise.resolve(B.palmnetNormaliseEmbedding(Array.prototype.slice.call(out.data)));
        } catch (e) { return Promise.resolve(null); }
      }
      return runOne(roi).then(function (a) {
        if (!roiM) return self.pairFromRaw(a, null);
        return runOne(roiM).then(function (b) { return self.pairFromRaw(a, b); });
      }).catch(function () { return null; });
    },
    /* Embed one ROI and its mirror twin (the probe pair). Resolves
       [embedding, mirrorEmbedding] (either may be null) or null
       when the neural path produced nothing. NEVER rejects, and
       the wait is bounded — a hung runtime cannot stall a scan. */
    embedPair: function (roi) {
      if (!roi || typeof roi.length !== 'number' || roi.length !== B.PALMPRINT_ROI_SIZE * B.PALMPRINT_ROI_SIZE) return Promise.resolve(null);
      if (this.cache) {
        var hit = this.cache.get(roi);
        if (hit) return hit;
      }
      var self = this;
      var p = this.init().then(function (ok) {
        if (!ok) return null;
        var flipped = B.flipGrayHorizontal(roi, B.PALMPRINT_ROI_SIZE, B.PALMPRINT_ROI_SIZE);
        if (self.w) return self.embedViaWorker(roi, flipped);
        if (self.engine) return self.embedOnMain(roi, flipped);
        return null;
      }).catch(function () { return null; });
      var bounded = Promise.race([p, waitMs(6000).then(function () { return null; })]);
      if (this.cache) this.cache.set(roi, bounded);
      return bounded;
    },
    /* Embed a list of ROIs (enrolment / top-up banking): resolves
       an aligned array of embeddings-or-null. Never rejects. */
    embedRois: function (rois) {
      var self = this;
      return Promise.all((rois || []).map(function (roi) {
        return self.embedPair(roi).then(function (pair) { return pair ? pair[0] : null; });
      })).catch(function () { return (rois || []).map(function () { return null; }); });
    },
    /* The honest one-liner diagnostics carry when the neural path
       is not producing scores. Empty when PalmNet is live. */
    statusNote: function () {
      if (this.state === 'ready') return '';
      if (this.state === 'failed') return 'PalmNet neural matcher unavailable (' + (this.failReason || 'failed to load') + ') — EDCC only.';
      return 'PalmNet neural matcher still loading — EDCC only for now.';
    }
  };
  /* The sharpest usable fully-open frames' ROIs of a capture —
     the neural banking candidates for Add Angles / Neural scan
     (the same usability gate the EDCC live selection uses). */
  function neuralCandidateRois(frames) {
    var usable = B.palmprintUsableOpenFrames(frames, B.PALM_LIVE_OPEN_MIN).filter(function (u) { return !!u.roi; });
    usable.sort(function (a, b) { return b.sharpness - a.sharpness; });
    return usable.slice(0, 6).map(function (u) { return u.roi; });
  }

  /* Pipeline pre-warm (v37): the first MediaPipe Hands call pays the
     WASM + model load — measured at ~10 s on the slow test rig when
     it landed inside the first scan, against ~0.7 s per frame once
     warm. Both camera-start handlers call this so the load happens
     while the camera is opening and the customer is still raising
     their hand, not after SCAN is tapped. v39: opening the takeBIOM
     view (go('terminal')) calls it too, so the load starts when the
     operator reaches the terminal — before a person is even
     selected, let alone the camera started. Fire-and-forget: a warmup
     failure is silent (the scan path initialises everything itself),
     and if a real scan starts first, PalmProc's orphan guard hands
     the pending slot to the scan's call — the warmup can never block
     or corrupt a scan. The match worker is constructed here too, so
     its spin-up is also off the scan path. */
  var palmPrewarmStarted = false;
  /* Warm singleton pipeline (v43): MediaPipe Hands (PalmProc) and
     the match worker (Match) are created ONCE for the app's whole
     lifetime and kept warm across every view — tab switches never
     tear them down or reload the model. Pipeline.start() is the
     single entry point: boot calls it, and every scan view calls
     enterScanView() when it mounts. Both are idempotent — the
     underlying objects guard their own construction — so the only
     Hands rebuild that exists anywhere is PalmProc's dropped-frame
     recovery (a wedged MediaPipe graph stays wedged; it is rebuilt
     after a 4 s frame timeout, never on a view switch). */
  /* v83: the warm-up's completion is a SIGNAL, not a hope. The
     v82 tail analysis found the first scan after a reopen paying
     leftover warm-up INSIDE its timed span, because the pre-warm
     was fire-and-forget and nothing could wait for it.
     palmWarmPromise settles when every deep-pre-warm leg has
     settled; palmWarmState then reads 'ready' only when the
     detector leg genuinely ran (the dummy landmarks chain
     completed and the detector had produced results — the same
     everResulted evidence the v67 health counting trusts), and
     'failed' when it did not. The PalmNet leg's own outcome
     rides palmWarmDetail: the scan-start gates wait for that leg
     to SETTLE (a still-loading model's first embed is not paid
     inside a timed scan), but a PalmNet failure does not fail
     the gate — the app's designed fail-soft for a dead neural
     runtime is EDCC-only operation with the state surfaced in
     the scan's own measured text (v47), unchanged. */
  var palmWarmState = 'cold'; // 'cold' | 'warming' | 'ready' | 'failed'
  var palmWarmPromise = null;
  var palmWarmDetail = { detectorOk: false, palmnetOk: false };
  var Pipeline = {
    started: false,
    start: function () {
      if (this.started) return;
      this.started = true;
      prewarmPalmPipeline();
    },
    enterScanView: function () {
      this.start();
      /* v105: a warm that FAILED (a parts fetch lost to a weak
         link during an earlier dwell) used to be a dead end —
         start() is a no-op once started, so every scan surface
         mounted afterwards still met the unsettled pipeline
         and the first capture attempt died on the warm gate
         with 'Nothing was stored'. Mounting a scan view is the
         clearest intent signal there is, so the failed warm is
         retried there: it re-runs during the dwell the surface
         itself provides (the enrol details step, the picker,
         a sheet opening) instead of inside the capture.
         retryWarm is a no-op unless the state is 'failed'. */
      if (palmWarmState === 'failed') this.retryWarm();
    },
    /* v83: the readiness signal the scan-start gates wait on.
       Starts the pre-warm if nothing has, and resolves with the
       settled state ('ready' | 'failed'); never rejects. */
    whenWarm: function () {
      this.start();
      if (!palmWarmPromise) prewarmPalmPipeline();
      return palmWarmPromise || Promise.resolve(palmWarmState);
    },
    warmState: function () { return palmWarmState; },
    warmDetail: function () { return palmWarmDetail; },
    /* v83: a failed warm-up is retried, never cached — the
       detector runtime does not cache its own failures either
       (PalmProc.ensureHands), so a later attempt can succeed
       where the first could not. No-op unless failed. */
    retryWarm: function () {
      if (palmWarmState !== 'failed') return;
      palmPrewarmStarted = false;
      palmWarmState = 'cold';
      palmWarmPromise = null;
      palmWarmDetail = { detectorOk: false, palmnetOk: false };
      prewarmPalmPipeline();
    }
  };
  function prewarmPalmPipeline() {
    try { PalmProc.init(); } catch (e) {}
    try { Match.init(); } catch (e) {}
    // v47: the PalmNet runtime + model load in the background too,
    // so the first neural score is not paying the download. Fully
    // fire-and-forget — a failure is recorded on PalmNet.state and
    // surfaces only as the diagnostics status note.
    try { PalmNet.init(); } catch (e) {}
    if (palmPrewarmStarted) return;
    palmPrewarmStarted = true;
    palmWarmState = 'warming';
    try {
      var c = document.createElement('canvas');
      c.width = 96; c.height = 96;
      var ctx = c.getContext('2d');
      ctx.fillStyle = '#888888'; ctx.fillRect(0, 0, 96, 96);
      PalmProc.landmarks(c).then(function () {}, function () {});
    } catch (e) {}
    /* v67 deep pre-warm (the 2-second scan programme): the
       first landmarks call above pays MediaPipe's detection
       branch; a SECOND call pays the tracking branch a real
       scan would otherwise meet first, and one PalmNet
       embedding on a flat-grey dummy ROI pays the TSG
       engine's first-run cost (worker spin-up beyond init,
       kernel JIT) off the scan path entirely. Dummy inputs
       only — nothing is recorded, matched, logged or stored,
       and every failure is silent: the scan path initialises
       everything itself, exactly as before. */
    /* v83: the two legs below are CAPTURED, so the warm-up's
       completion is observable (Pipeline.whenWarm). The calls
       themselves are the v67 calls, unchanged — what changed
       is that their settling now settles palmWarmPromise. The
       detector leg's verdict is captured in the chain's own
       continuation, where the most recently completed send is
       this chain's second call: the detector is warm iff that
       call ran (not failed) and the runtime has produced
       results at least once. */
    var detOk = false;
    var detChain;
    try {
      var dc = document.createElement('canvas');
      dc.width = 96; dc.height = 96;
      var dctx = dc.getContext('2d');
      dctx.fillStyle = '#7a7a7a'; dctx.fillRect(0, 0, 96, 96);
      detChain = PalmProc.landmarks(dc).then(function () { return PalmProc.landmarks(dc); }).then(function () {
        detOk = !!(PalmProc.everResulted() && !PalmProc.lastCallFailed());
      }, function () { detOk = false; });
    } catch (e) { detChain = Promise.resolve(); }
    var netOk = false;
    var netLeg;
    try {
      var dummyRoi = new Uint8Array(B.PALMPRINT_ROI_SIZE * B.PALMPRINT_ROI_SIZE);
      for (var di = 0; di < dummyRoi.length; di++) dummyRoi[di] = 128;
      netLeg = PalmNet.init().then(function (ok) {
        if (!ok) return null;
        return PalmNet.embedPair(dummyRoi);
      }).then(function (pair) { netOk = !!pair; }, function () { netOk = false; });
    } catch (e) { netLeg = Promise.resolve(); }
    palmWarmPromise = Promise.all([detChain, netLeg]).then(function () {
      palmWarmDetail = { detectorOk: detOk, palmnetOk: netOk };
      palmWarmState = detOk ? 'ready' : 'failed';
      return palmWarmState;
    });
  }

  /* The facing of the camera ACTUALLY delivering frames right
     now, read from the live track (v51): the hand computation
     needs the true facing, and Cam.start's constraint ladder can
     land on a fallback camera, so the requested facing in
     camFacing[] is not evidence — the track's own settings are.
     Returns 'user' | 'environment' | null (unreported: the hand
     then reads null and the scan behaves exactly as v50). */
  function liveFacingMode() {
    try {
      var track = Cam.stream && Cam.stream.getVideoTracks()[0];
      var f = track && track.getSettings && track.getSettings().facingMode;
      if (f === 'user' || f === 'environment') return f;
    } catch (e) {}
    return null;
  }

  /* ================= v111: low-light capture conditioning + quality ====
     The Chairman's field report, 2026-12-01: on his phone, entry
     scanning only succeeds when very bright light falls directly on
     the palm. In ordinary room light the same genuine palm first
     reads "Palm didn't match", then draws SPOOF verdicts — and with
     his room's tube light in front of him the light lands on the
     BACK of his hand while the palm faces the camera in shadow.
     A payment/loyalty product cannot demand perfect light.

     Two app-layer answers live here (the engine is untouched; no
     bar, threshold or liveness rule moves):

     1. CONDITIONING. Every analysed frame passes through
        conditionAnalysisCanvas (called at the top of
        analysePalmFrame — the one funnel enrol, verify, identify,
        top-up and the merchant terminal all share) BEFORE the
        landmark detector, the ROI warp, PalmNet and the spoof
        sampler see it. A frame whose mean luma already reads as
        usable light is returned byte-identical, so a bank enrolled
        in good light keeps matching exactly as before. A dark
        frame gets one deterministic gamma lift aimed at a fixed
        target mean — the same curve on every path, every device,
        every run. The lift engages on the FRAME mean, so it is
        the uniformly dark capture it rescues; a BACKLIT frame
        (bright surround, shadowed palm) already reads bright as
        a whole and gets no lift — that failure is answered by
        the quality gate below and the screen-as-light surface,
        not by this lift. The lift is a pure per-pixel LUT: no
        history, no adaptation, no state between frames, so enrol
        and verify can never drift apart.

     2. QUALITY. roiQualityOf reads the warped palm ROI itself —
        the exact pixels the matchers judge — and reports its mean
        luma and contrast. When conditioning lifted the frame, the
        ROI measured is the one warped from the RAW snapshot the
        conditioning kept: quality is a fact about the capture the
        sensor made, not about the lift applied afterwards. A frame is JUDGEABLE only when both
        clear the floors below: below them the capture carries no
        readable print, and any verdict read from it (a non-match
        against a bank it could not express, a spoof conviction
        from signals measured on noise) would be a guess dressed
        as a judgement. The scan streams count judgeable frames;
        a scan in which NO hand frame was judgeable ends as an
        honest quality refusal (see streamVerifyPalm), never as a
        non-match and never as a spoof. The floors were set from
        the v111 rig's measured failure curve
        (~/workspace/tsg-biom-team/low-light-v111/RESULTS.md):
        genuine palms keep verifying well above them, and the
        captures below them are the ones whose scores collapse
        into the noise on every matcher. */
  var COND_APPLY_BELOW = 112;   // frame mean luma: conditioning engages only below this
  var COND_TARGET_MEAN = 118;   // the mean the gamma lift aims at
  var COND_MIN_GAMMA = 0.45;    // the strongest lift allowed
  var QUALITY_PALM_DARK = 40;   // ROI mean luma floor for a judgeable frame
  var QUALITY_PALM_FLAT = 7;    // ROI luma std floor for a judgeable frame
  /* P3c (camera focus pass, 2026-12-01): a third floor joins the
     pair — ROI SHARPNESS, the Laplacian variance of the same
     96x96 warped patch (B.laplacianVariance), the exact measure
     the frozen engine's enrolment quality gate already bars at
     100 (PALMPRINT_QUALITY_BLUR_MIN). Calibration on the v111
     rig (tsg-biom-team/upgrade-programme-2026-12-01/p3c-focus/):
     every genuine rig frame at every light/geometry level reads
     >= 110 on this measure (minimum: personA-L1, 110.8), while a
     single pixel of Gaussian blur on the ROI collapses it to a
     median of 14 (personA) / 53 (personB) — the floor at 100
     sits in the empty band between, and sensor noise INFLATES
     the measure as light falls (L5 median 924), so the floor
     cannot false-fire on a dark-but-focused capture: the light
     floors above remain the dark case's judges. A frame with no
     sharpness reading (no ROI, or a runtime without the measure)
     is judged on the light floors alone, exactly as in v111. */
  var QUALITY_PALM_SHARP = 100; // ROI Laplacian-variance floor for a judgeable frame

  function frameMeanLuma(data, w, h) {
    var n = w * h, sum = 0, cnt = 0, i, p;
    for (i = 0; i < n; i += 4) {
      p = i * 4;
      sum += 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
      cnt++;
    }
    return cnt ? sum / cnt : 0;
  }
  /* The deterministic lift itself, over an ImageData pixel array.
     Returns what it did; `applied:false` means the pixels are
     byte-identical to the input. */
  function conditionImageData(data, w, h) {
    var mean = frameMeanLuma(data, w, h);
    if (!(mean > 3) || mean >= COND_APPLY_BELOW) {
      return { applied: false, meanBefore: Math.round(mean * 10) / 10, meanAfter: Math.round(mean * 10) / 10, gamma: 1 };
    }
    var gamma = Math.log(COND_TARGET_MEAN / 255) / Math.log(mean / 255);
    if (!(gamma > 0) || !isFinite(gamma)) gamma = 1;
    gamma = Math.max(COND_MIN_GAMMA, Math.min(1, gamma));
    if (gamma >= 0.999) {
      return { applied: false, meanBefore: Math.round(mean * 10) / 10, meanAfter: Math.round(mean * 10) / 10, gamma: 1 };
    }
    var lut = new Uint8Array(256), v;
    for (v = 0; v < 256; v++) lut[v] = Math.round(255 * Math.pow(v / 255, gamma));
    for (var i = 0; i < data.length; i += 4) {
      data[i] = lut[data[i]];
      data[i + 1] = lut[data[i + 1]];
      data[i + 2] = lut[data[i + 2]];
    }
    var after = frameMeanLuma(data, w, h);
    return { applied: true, meanBefore: Math.round(mean * 10) / 10, meanAfter: Math.round(after * 10) / 10, gamma: Math.round(gamma * 1000) / 1000 };
  }
  /* A canvas is conditioned at most once per grab: the verify and
     identify loops reuse ONE canvas across frames and redraw it on
     every grab, so the grab functions clear the mark as they draw
     (grabVideoFrameInto); enrolment's per-frame canvases are fresh
     objects and never carry the mark. The mark is what makes the
     lift exact rather than approximate — a frame already lifted
     toward the target mean is never lifted a second time. */
  var conditionedCanvases = (typeof WeakSet !== 'undefined') ? new WeakSet() : null;
  function forgetConditionedCanvas(canvas) {
    if (conditionedCanvases && canvas) { try { conditionedCanvases.delete(canvas); } catch (e) {} }
  }
  function conditionAnalysisCanvas(canvas) {
    if (!canvas || !canvas.width || !canvas.height) return null;
    if (conditionedCanvases) {
      if (conditionedCanvases.has(canvas)) return null;
      conditionedCanvases.add(canvas);
    }
    try {
      var ctx = canvas.getContext('2d');
      var img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      var res = conditionImageData(img.data, canvas.width, canvas.height);
      if (res.applied) {
        /* Keep the raw pixels: capture quality is judged on what
           the sensor actually captured (see analysePalmFrame),
           never on the lifted image — a gamma lift makes a dark
           palm READ bright without adding information, and the
           quality gate must not be fooled by its own lift. */
        var snap = document.createElement('canvas');
        snap.width = canvas.width; snap.height = canvas.height;
        snap.getContext('2d').drawImage(canvas, 0, 0);
        res.snapshot = snap;
        ctx.putImageData(img, 0, 0);
      }
      return res;
    } catch (e) { return null; }
  }
  /* The palm ROI's own light: mean luma + contrast (std) over the
     96x96 warped patch — the exact pixels both matchers read. */
  function roiQualityOf(roi) {
    if (!roi || !roi.length) return null;
    var n = roi.length, sum = 0, i;
    for (i = 0; i < n; i++) sum += roi[i];
    var mean = sum / n, sq = 0, d;
    for (i = 0; i < n; i++) { d = roi[i] - mean; sq += d * d; }
    var sharp = null;
    var side = Math.round(Math.sqrt(n));
    if (side * side === n && typeof B !== 'undefined' && B && typeof B.laplacianVariance === 'function') {
      try { var lv = B.laplacianVariance(roi, side, side); if (typeof lv === 'number' && isFinite(lv)) sharp = Math.round(lv * 10) / 10; } catch (e) {}
    }
    return { palmMean: Math.round(mean * 10) / 10, palmStd: Math.round(Math.sqrt(sq / n) * 10) / 10, palmSharp: sharp };
  }
  function frameJudgeable(q) {
    return !!q && q.palmMean >= QUALITY_PALM_DARK && q.palmStd >= QUALITY_PALM_FLAT;
  }
  /* P3c: the sharpness leg of judgeability. A frame is
     sharp-judgeable when it carries no sharpness reading (the
     v111 behaviour — nothing new is refused on absent evidence)
     or when its ROI sharpness clears the floor. */
  function frameSharpJudgeable(q) {
    return !!q && (typeof q.palmSharp !== 'number' || q.palmSharp >= QUALITY_PALM_SHARP);
  }
  function frameFullyJudgeable(q) {
    return frameJudgeable(q) && frameSharpJudgeable(q);
  }
  /* A scan's quality tracker. The scan streams note every frame
     result through it; it counts only OPEN-palm attempts (frames
     whose openness reached the live bar — the frames the matchers
     were actually offered), so a fist or a positioning frame can
     never make a scan "too dark", and a frame counts judgeable
     only when its ROI clears both floors. The gate FIRES when at
     least four open-palm frames were read and not one of them was
     judgeable: at that point the capture — not the palm — is what
     failed, and the honest outcome is a quality refusal. */
  function makeQualityTracker() {
    var hand = 0, judgeable = 0, bestMean = null, worstMean = null;
    var lightJudgeable = 0, sharpJudgeable = 0, bestSharp = null;
    var frames = 0, darkFrames = 0;
    return {
      note: function (r) {
        if (!r) return;
        /* Every analysed frame's RAW mean luma counts toward
           the dark-void evidence below — including frames the
           detector could not find a hand on at all. */
        if (typeof r.frameMean === 'number') {
          frames++;
          if (r.frameMean < QUALITY_PALM_DARK) darkFrames++;
        }
        if (typeof r.openness !== 'number' || r.openness < B.PALM_LIVE_OPEN_MIN) return;
        hand++;
        var q = r.quality || null;
        if (!q) return;
        if (bestMean === null || q.palmMean > bestMean) bestMean = q.palmMean;
        if (worstMean === null || q.palmMean < worstMean) worstMean = q.palmMean;
        if (typeof q.palmSharp === 'number' && (bestSharp === null || q.palmSharp > bestSharp)) bestSharp = q.palmSharp;
        if (frameJudgeable(q)) lightJudgeable++;
        if (frameSharpJudgeable(q)) sharpJudgeable++;
        if (frameFullyJudgeable(q)) judgeable++;
      },
      state: function () { return { hand: hand, judgeable: judgeable, bestMean: bestMean, worstMean: worstMean, lightJudgeable: lightJudgeable, sharpJudgeable: sharpJudgeable, bestSharp: bestSharp, blurOnly: hand >= 4 && judgeable === 0 && lightJudgeable > 0 && sharpJudgeable === 0 }; },
      fires: function () { return hand >= 4 && judgeable === 0; },
      /* The dark void: at least four frames analysed, not one
         open-palm frame among them, and EVERY frame's raw mean
         in the too-dark band. At the deepest grades the
         landmark detector itself stops finding the hand (the
         v111 curve: personA-L6 keeps 18/30 raw, 0/30 once the
         lift amplifies the noise; L7 loses it entirely) — a
         scan that read only darkness still owes the honest
         answer, and "too dark to judge" is that answer. A
         merely handless scan in ordinary light (frames bright)
         never qualifies: its frames are not dark. */
      darkNoHand: function () { return frames >= 4 && hand === 0 && darkFrames === frames; }
    };
  }
  /* A scan's quality summary, carried on quality-refusal outcomes
     and shaped onto their scan records: how many hand frames were
     read, how many were judgeable, and the best palm light seen.
     Strictly shaped here and again in noteScan. */
  function qualitySummaryOf(qs) {
    if (!qs) return null;
    return {
      handFrames: qs.hand | 0,
      judgeableFrames: qs.judgeable | 0,
      bestPalmMean: typeof qs.bestMean === 'number' ? Math.round(qs.bestMean * 10) / 10 : null,
      worstPalmMean: typeof qs.worstMean === 'number' ? Math.round(qs.worstMean * 10) / 10 : null,
      bestPalmSharp: typeof qs.bestSharp === 'number' ? Math.round(qs.bestSharp * 10) / 10 : null
    };
  }
  /* The quality refusal's own words — the ONLY verdict a
     too-poor capture can produce. It states what happened (the
     light on the palm was too low to read), what was NOT done
     (no verdict was taken — the palm was neither matched nor
     convicted), and the one action that fixes it. It never
     claims a non-match and never mentions screens or spoofs:
     the capture, not the palm, is what failed. */
  /* P3c NEW COPY (flagged in the P3c report): the blur sibling
     of the message below, in its exact pattern — what happened,
     what was NOT done, the one action that fixes it. It is used
     only when the tracker proves the capture's light WAS
     judgeable on some frames while its sharpness never was
     (state.blurOnly): the dark message would be a false claim
     about a lit capture, and a non-match would be a verdict read
     from frames that could not express the print. */
  var QUALITY_BLUR_MSG = 'Too blurred to judge this scan — the palm was not in focus in these frames, so no verdict was taken from them. Nothing was verified. Hold the palm steady, let the camera focus on it, and scan again.';
  var QUALITY_FAIL_MSG = 'Too dark to judge this scan — the light on your palm was too low to read it, so no verdict was taken from these frames. Nothing was verified. Turn your palm toward the light, or move into brighter light, and scan again.';

  /* ================= P3c: focus settle (bounded, soft-only) =================
     A phone's continuous AF can still be hunting when the first
     frames of a scan are analysed; matching those frames spends
     the scan's existing budget on the softest evidence it will
     ever see. The settle below holds an open frame back from
     MATCHING only while every open frame so far has measured
     soft on the palm crop (palmFrameMeasures sharpness, the
     128-crop Laplacian): it ends the instant a sharp frame
     arrives (that frame is matched — a sharp first capture pays
     no delay at all), and it is hard-bounded at
     FOCUS_SETTLE_MAX_FRAMES open frames or FOCUS_SETTLE_MAX_MS,
     whichever comes first, after which the frame in hand is
     matched as before. Held frames still feed the spoof
     tracker, the quality tracker, liveness poses and guidance —
     only the matcher waits. No frame is added: the scan's
     existing MAXF / deadline budget is untouched, so the warm
     entry bar (<= 1.5 s) sees no new work on a sharp capture and
     at most the same budget spent on sharper frames on a soft
     one. The soft line sits far under every genuine rig
     reading (per-frame palm-crop sharpness medians: clean 856,
     L3 474, even the noise-inflated dark levels read higher)
     and far above a blurred crop (a 2px-blurred centre crop
     reads ~90 on the same maths). */
  var FOCUS_SOFT_SHARP = 150;
  var FOCUS_SETTLE_MAX_FRAMES = 3;
  var FOCUS_SETTLE_MAX_MS = 350;
  function makeFocusSettle(startMs) {
    var openSeen = 0, done = false, start = typeof startMs === 'number' ? startMs : 0;
    return {
      /* true = hold this frame from matching (soft, window open) */
      hold: function (r, nowMs) {
        if (done) return false;
        if (!r || typeof r.openness !== 'number' || r.openness < B.PALM_LIVE_OPEN_MIN) return false;
        openSeen++;
        var sharp = typeof r.sharpness === 'number' ? r.sharpness : null;
        if (sharp !== null && sharp >= FOCUS_SOFT_SHARP) { done = true; return false; }
        if (openSeen >= FOCUS_SETTLE_MAX_FRAMES || (typeof nowMs === 'number' && nowMs - start >= FOCUS_SETTLE_MAX_MS)) { done = true; return false; }
        return true;
      },
      state: function () { return { openSeen: openSeen, done: done }; }
    };
  }
  /* ================= end P3c focus settle ================= */

  /* ================= G1: bank-quality scoring (ADVISORY ONLY) =================
     G1 (accuracy programme, 2026-12-01): the cross-session genuine
     fall-off (G-04) is substantially a BANK-quality problem — a
     bank built from one dim, soft or internally inconsistent
     angle gives later sessions nothing solid to match. This
     module scores the bank AT CAPTURE TIME, from signals the
     pipeline already computes (the v111 raw-ROI light/contrast,
     the frame sharpness, the openness, and the EDCC consistency
     of each banked template against the rest of the bank and,
     on a Strengthen capture, against the stored bank).
     NEUTRALITY LAW: nothing here judges a palm. The scores are
     never read by any verify / identify / money path, never move
     a bar, and never refuse, accept or block anything. Their only
     effects are (a) an additive, display-only record kept with
     the profile (the v85 bankHealth pattern) and (b) inside the
     existing Strengthen flow, a prompt to re-take a weak angle.
     A wrong palm gains nothing from this module: it advises
     capture, it does not judge. */
  var BANKQ_WEAK_SCORE = 0.45;   // capture-quality floor for one banked angle
  var BANKQ_REL_DIP = 0.15;      // consistency dip below the bank's own median
  var BANKQ_STORE_KEY = 'tsgBankQualityV1';
  /* The re-capture prompt's line (G1 new copy — the plainest
     possible wording, flagged in the G1 report): shown inside
     the existing Strengthen flow only, never a new screen. */
  var BANKQ_WEAK_LINE = 'One view was weak — capture it again to strengthen it.';
  function bankqClamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  /* One analysed frame's capture quality, 0..1, from signals
     already on the frame result. Components are renormalised
     over whichever signals are present, so a frame missing one
     reading is scored on the rest rather than zeroed. */
  function bankqFrameScore(r) {
    if (!r) return null;
    var parts = [];
    if (r.quality && typeof r.quality.palmMean === 'number') parts.push([bankqClamp01((r.quality.palmMean - QUALITY_PALM_DARK) / 60), 0.30]);
    if (r.quality && typeof r.quality.palmStd === 'number') parts.push([bankqClamp01((r.quality.palmStd - QUALITY_PALM_FLAT) / 18), 0.25]);
    if (typeof r.sharpness === 'number') parts.push([bankqClamp01(r.sharpness / 300), 0.25]);
    if (typeof r.openness === 'number') parts.push([bankqClamp01((r.openness - (B.PALM_LIVE_OPEN_MIN || 1.55)) / 0.85), 0.20]);
    if (!parts.length) return null;
    var sw = 0, sv = 0;
    for (var i = 0; i < parts.length; i++) { sv += parts[i][0] * parts[i][1]; sw += parts[i][1]; }
    return Math.round((sv / sw) * 1000) / 1000;
  }
  /* Judge a set of banked angles: entries are
     { score, simRest, simBank } — score from bankqFrameScore,
     simRest the template's best EDCC similarity against the
     OTHER templates banked with it, simBank (Strengthen only)
     its best similarity against the previously stored bank.
     An angle is weak when its capture quality is under the
     floor, when it does not reach the frozen EDCC bar against
     its own bank-mates or the stored bank, or when its
     consistency dips well below the set's own median while
     also sitting under the mid-band. Pure and deterministic. */
  function bankqAssess(entries) {
    var list = (entries || []).map(function (e) { return e || {}; });
    var sims = list.map(function (e) { return typeof e.simRest === 'number' ? e.simRest : null; }).filter(function (v) { return v !== null; });
    var med = null;
    if (sims.length >= 3) { var srt = sims.slice().sort(function (a, b) { return a - b; }); med = srt[Math.floor(srt.length / 2)]; }
    var angles = list.map(function (e) {
      var reasons = [];
      if (typeof e.score === 'number' && e.score < BANKQ_WEAK_SCORE) reasons.push('low capture quality');
      if (typeof e.simRest === 'number' && e.simRest < B.PALMPRINT_THRESHOLD) reasons.push('does not match the rest of this capture');
      if (typeof e.simBank === 'number' && e.simBank < B.PALMPRINT_THRESHOLD) reasons.push('scores low against the stored bank');
      if (med !== null && typeof e.simRest === 'number' && e.simRest < med - BANKQ_REL_DIP && e.simRest < BANKQ_WEAK_SCORE) reasons.push('less consistent than the other views');
      return {
        score: typeof e.score === 'number' ? e.score : null,
        simRest: typeof e.simRest === 'number' ? Math.round(e.simRest * 1000) / 1000 : null,
        simBank: typeof e.simBank === 'number' ? Math.round(e.simBank * 1000) / 1000 : null,
        weak: reasons.length > 0, reasons: reasons
      };
    });
    var weakIdx = [];
    angles.forEach(function (a, i) { if (a.weak) weakIdx.push(i); });
    return { v: 1, angles: angles, weak: weakIdx, anyWeak: weakIdx.length > 0 };
  }
  /* Assess the exact templates a burst is about to bank (sel
     from B.selectPalmprintBurstCodes) using the shipped matcher
     paths only. bankProfile, when given (Strengthen), is the
     profile's bank BEFORE this capture merges into it. */
  function bankqForBurst(sel, results, bankProfile) {
    if (!sel || !sel.codes || !sel.picks || !results) return null;
    var entries = sel.picks.map(function (fi, k) {
      var r = results[fi];
      var entry = { score: bankqFrameScore(r), simRest: null, simBank: null };
      if (r && r.roi) {
        if (sel.codes.length > 1) {
          var others = sel.codes.filter(function (_, j) { return j !== k; });
          var vr = B.verifyPalmprintRois({ v: 4, format: B.PALMPRINT_FORMAT, codes: others }, [r.roi]);
          if (vr && typeof vr.similarity === 'number') entry.simRest = vr.similarity;
        }
        if (bankProfile && bankProfile.codes && bankProfile.codes.length) {
          var vb = B.verifyPalmprintRois(bankProfile, [r.roi]);
          if (vb && typeof vb.similarity === 'number') entry.simBank = vb.similarity;
        }
      }
      return entry;
    });
    var out = bankqAssess(entries);
    out.at = Date.now();
    return out;
  }
  /* The record is kept locally only (never synced, never part
     of the sealed bank): a per-profile note of how the bank was
     captured, for the Strengthen surface and later diagnosis. */
  function bankqSave(biomId, assessment) {
    if (!biomId || !assessment) return;
    try {
      var all = JSON.parse(localStorage.getItem(BANKQ_STORE_KEY) || '{}');
      all[biomId] = assessment;
      localStorage.setItem(BANKQ_STORE_KEY, JSON.stringify(all));
    } catch (e) {}
  }
  function bankqLoad(biomId) {
    if (!biomId) return null;
    try {
      var all = JSON.parse(localStorage.getItem(BANKQ_STORE_KEY) || '{}');
      return all[biomId] || null;
    } catch (e) { return null; }
  }
  /* ================= end G1 bank-quality module ================= */

  /* ================= v114: EDCC ENCODER MIGRATION =================
     The v114 EDCC encoder writes codes the previous encoder's
     banks cannot be matched against (an old bank against a new
     probe scores ~0.26, under the frozen 0.32 bar — a doomed
     match, every time). Banks written before v114 carry no
     encoder stamp, so an UNSTAMPED packed bank is a legacy bank
     by definition. This mirrors the v55 PalmNet precedent
     (B.palmnetNeedsScan / B.palmnetBankStale): a version stamp
     on the bank, a pure legacy predicate, and a remedy that
     re-banks under the current version instead of matching
     against what cannot be read.
     THE RULES:
     - Every bank written from v114 on is stamped
       palmProfile.encoderVersion = ENCODER_VERSION (enrolment,
       the re-bank and re-registration paths, and this module's
       re-capture replace). A Strengthen MERGE keeps the stamp
       it already had — merged codes still include the old
       templates, so a merge never earns a fresh stamp.
     - A legacy bank NEVER grants entry and is never matched
       against: openEntryScan refuses to start the scan and
       routes to the re-capture below. No fallback, no
       EDCC-only or neural-only entry off a legacy bank.
     - The remedy is a RE-CAPTURE through the existing Strengthen
       capture (openTopup mode 'encoder'), which REPLACES the
       EDCC bank whole once the capture completes the normal
       enrol-quality path (burst, liveness, spoof and quality
       gates all run first, exactly as for any top-up). The
       same-person guard still judges the capture: a pass, or a
       failure on the EDCC leg ALONE (that leg is uncheckable by
       construction — the stored codes belong to the previous
       encoder), allows the replace; a hand-gate refusal or a
       checked neural mismatch refuses, nothing is overwritten,
       and the owner is offered the v53 typed-REPLACE
       re-registration instead.
     - The stamp lives on the palmProfile object itself, so it
       is stored with the profile in IndexedDB/localStorage and
       rides every DB.put -> Sync.noteProfile emit of that
       profile. The sync record builder carries it additively
       (biometrics.js syncProfileRecord, v114) and the API
       whitelists it the same way, so the stamp survives the
       server round-trip; on this device the local stamp
       governs, and a pulled record is judged by the same
       predicate — stamped current reads current, unstamped
       reads legacy.) */
  var ENCODER_VERSION = 'edcc-v114';
  /* The ONE user-facing message for this migration (flagged in
     the migration report): plain, short, no engine words. Shown
     once, on the re-capture page the entry tap routes to. */
  var ENCODER_RESCAN_MSG = 'Your palm needs one quick re-scan — please scan your palm once to update it.';
  /* A bank is legacy when it holds EDCC templates and its stamp
     is not the running encoder's (missing stamp = pre-v114). */
  function encoderBankLegacy(profile) {
    return !!(profile && typeof profile === 'object' &&
      Array.isArray(profile.codes) && profile.codes.length > 0 &&
      profile.encoderVersion !== ENCODER_VERSION);
  }
  function encoderStampProfile(profile) {
    if (profile && typeof profile === 'object') profile.encoderVersion = ENCODER_VERSION;
    return profile;
  }
  /* The re-capture replace decision, pure: 'replace' only when
     the guard passed, or failed on the EDCC leg alone with the
     neural leg never checked (the uncheckable-by-construction
     case). Every checked mismatch — hand gate, or a neural leg
     that ran and failed — is 'refuse': nothing is overwritten. */
  function encoderRecaptureDecision(guard) {
    if (!guard) return 'refuse';
    if (guard.status === 'pass') return 'replace';
    if (guard.status === 'fail' && !guard.handGate && guard.edccChecked && !guard.neuralChecked) return 'replace';
    return 'refuse';
  }
  /* ================= end v114 encoder migration module ================= */

  /* One streamed frame, analysed: landmarks, openness, EDCC codes
     (aligned + mirror), texture/sharpness, and the palm pose used by
     passive liveness. Same frame-result shape the clip pipeline used.
     v51: the frame also carries its hand evidence — hand, the
     ANATOMICAL hand from the landmark chirality corrected by the
     live camera's facing (B.palmAnatomicalHand; null when the
     frame cannot support a reading), and mpHand, MediaPipe's own
     label converted the same way (B.palmMpHandedness) as a
     cross-check that never gates anything. Enrolment, top-up and
     every scan path read the hand from HERE, so the convention
     is computed one way everywhere. */
  function analysePalmFrame(frame) {
    // v44: per-stage timing rides the frame result (lmMs = landmark
    // inference, encMs = ROI warp + base EDCC encodes) so the scan
    // diagnostics can report the phone's own per-frame stage costs
    // instead of one opaque total.
    // v111: capture conditioning first — when the frame is dark
    // enough to need the lift, the lift is part of what every
    // stage below sees, the landmark detector included. When a
    // lift was applied, condRes carries a snapshot of the raw
    // pixels: this frame's capture quality (below) is judged on
    // that raw capture, never on the lift.
    var condRes = conditionAnalysisCanvas(frame);
    var tLm = performance.now();
    return PalmProc.landmarks(frame).then(function (lm) {
      var lmMs = performance.now() - tLm;
      // v67: whether the detector itself failed on this frame
      // (vs ran and found nothing) rides the frame result; the
      // scan streams count their own consecutive failures.
      var detFailed = PalmProc.lastCallFailed();
      if (!lm) return { openness: null, descriptor: null, code: null, codeM: null, roi: null, sharpness: 0, texture: null, spread: null, tilt: null, pose: null, framing: null, lm: null, hand: null, mpHand: null, frameComplete: false, frameIssue: null, lmMs: lmMs, encMs: 0, detFailed: detFailed, quality: null, frameMean: condRes ? condRes.meanBefore : null };
      var facing = liveFacingMode();
      var hand = B.palmAnatomicalHand(lm, facing);
      // v53: the full-hand completeness judgement for this frame
      // (B.palmFrameCompleteness — fingertips in frame, knuckle
      // span under the too-close ceiling). The scan streams let
      // only complete frames count toward matching; the guidance
      // and the v52 indicators read the same judgement, so the
      // three can never disagree about a cropped hand.
      var comp = B.palmFrameCompleteness(lm);
      var mpHand = B.palmMpHandedness(PalmProc.lastHandedness(), facing);
      var openness = B.palmOpenness(lm);
      var descriptor = B.palmDescriptorFromLandmarks(lm);
      var meas = descriptor ? palmFrameMeasures(frame, frame.width, frame.height, lm) : { texture: null, sharpness: 0 };
      // EDCC codes are gated on landmarks + openness + the ROI/code
      // sanity checks inside palmCodesFromFrame — NOT on the legacy
      // geometry descriptor. That descriptor's strict reach bands
      // reject most genuinely open palms on real camera landmarks
      // (measured in E2E, 2026-11-20: 24/24 frames had landmarks but
      // only 4/24 passed the descriptor gate), which starved both
      // enrolment and verification of codes. The descriptor is still
      // computed for legacy geometry profiles only.
      // v24: codes are PRODUCED from the live bar (1.55) so a natural
      // checkout palm yields candidates; enrolment still BANKS only
      // fully-open frames (its selection gate stays at PALM_OPEN_MIN).
      var tEnc = performance.now();
      var codes = (typeof openness === 'number' && openness >= B.PALM_LIVE_OPEN_MIN) ? palmCodesFromFrame(frame, lm) : null;
      var encMs = performance.now() - tEnc;
      /* v111: this frame's capture quality — the palm ROI's own
         light, read from the RAW capture (the conditioning
         snapshot's warp of the same landmarks) whenever a lift
         was applied, else from the very ROI the matchers read.
         The scan streams' quality trackers consume it; no
         matcher, gate or bar reads it. */
      var quality = null;
      if (codes && codes.roi) {
        var qRoi = codes.roi;
        if (condRes && condRes.snapshot) {
          var rawCodes = palmCodesFromFrame(condRes.snapshot, lm);
          if (rawCodes && rawCodes.roi) qRoi = rawCodes.roi;
        }
        quality = roiQualityOf(qRoi);
      }
      return { openness: openness, descriptor: descriptor, code: codes ? codes.code : null, codeM: codes ? codes.codeM : null, roi: codes ? codes.roi : null, sharpness: meas.sharpness, texture: meas.texture, spread: B.palmSpread(lm), tilt: B.palmTilt(lm), pose: B.palmFramePose(lm), framing: B.palmFramingHint(lm), lm: lm, hand: hand, mpHand: mpHand, frameComplete: comp ? comp.complete : false, frameIssue: comp ? comp.issue : null, lmMs: lmMs, encMs: encMs, detFailed: detFailed, quality: quality, frameMean: condRes ? condRes.meanBefore : null };
    });
  }

  /* Spoof sampling shared by both v20 streams: the scan is a screen
     replay when at least half the sampled frames (and at least two)
     carry screen traces - the v18/v19 aggregation rule, unchanged. */
  function makeSpoofTracker() {
    var checks = [];
    return {
      // Returns the frame's own sample (or null when the detector
      // could not run on it) so the verify stream can record the
      // per-frame verdict alongside the frame — the v39 fast win
      // reads the two matched frames' own samples, not just the
      // aggregate. Aggregation behaviour is unchanged.
      // v69: a frame is only ever sampled when a hand was
      // actually READ on it (landmarks present). Before v69
      // every analysed frame was sampled, hand or not: with no
      // landmarks the palm-grid evidence is correctly absent,
      // but the detector's whole-frame bezel and glare terms
      // still run — a television across the room, a window
      // frame, a bright wall in a handless positioning frame
      // could flag, and two flagged handless frames met the
      // aggregation bar and convicted the whole scan as a
      // spoof before any hand was judged (the middle verdict
      // of the Chairman's 2026-11-26 friction report). A
      // handless frame now carries no spoof evidence either
      // way — it returns null and is never recorded, exactly
      // like a frame the sampler could not run on.
      add: function (frame, lm) { if (!lm) return null; var s = spoofSample(frame, lm); if (s) checks.push(s); return s || null; },
      state: function () {
        var flagged = checks.filter(function (c) { return c.spoof; });
        var meanB = checks.length ? checks.reduce(function (s, c) { return s + c.meanBrightness; }, 0) / checks.length : null;
        return {
          spoof: checks.length > 0 && flagged.length >= Math.max(2, Math.ceil(checks.length / 2)),
          score: checks.reduce(function (m, c) { return Math.max(m, c.score); }, 0),
          // v36: one entry per reason kind - two flagged frames no
          // longer repeat the same reason with different numbers.
          reasons: B.dedupeSpoofReasons(flagged.reduce(function (acc, c) { return acc.concat(c.reasons); }, [])),
          framesChecked: checks.length, framesFlagged: flagged.length,
          lightTag: meanB === null ? null : meanB > 150 ? 'bright' : meanB >= 80 ? 'indoor' : 'dim'
        };
      }
    };
  }

  /* Registration (v45 — the Palm-X spec section 4, adopted by the
     Chairman's override 2026-11-23): a single automatic burst. The
     stream watches for a sharp, open palm whose warped 96x96 patch
     passes the per-frame quality gate on 2 consecutive analysed
     frames; the moment one is present it records a 900 ms burst
     (grabs at ~55 ms — 12-18 frames — with the circular progress
     indicator running), analyses the burst, judges passive
     liveness across it (Z-depth variance across the palm anchors
     plus >= 1.2% natural scale/angle micro-shift, via
     B.palmprintBurstLiveness, with the screen-spoof tracker
     sampled over the same frames), and the caller banks the 3
     sharpest time-spaced templates in the packed format
     (B.selectPalmprintBurstCodes). No movement sequence, no pose
     prompts, no button presses. The `sequence` parameter is kept
     for caller compatibility and is no longer used. Free-form, as
     since v34: no guide overlay, the landmark ROI follows the
     hand anywhere in the frame. Returns { results, burst:
     { frames, liveness } | null, spoof, lightTag, elapsedMs,
     stopped?, timedOut?, hint? }.
     v50: the watch loop is paced to the camera clock and yields
     to the UI every analysed frame, and burst analysis yields
     for a paint between frames — performance only; every gate,
     threshold and selection rule above is unchanged (the full
     measurement story is at the pacing note inside the stream). */
  /* v98 (Strengthen lag — the Chairman's report, 2026-11-29
     23:52): while any capture stream is live the page carries
     body.scan-live, and the stylesheet drops backdrop-filter
     from the glass chrome for exactly that span (styles.css).
     The sticky topbar, the fixed bottom nav and the scan
     card itself otherwise re-blur their backdrop on every
     composited camera frame — pure GPU cost riding on top of
     the frame analysis, felt most on the Strengthen page's
     guided captures. The streams' promises always
     settle, so the class is added at stream start and removed
     on settlement, on every exit path. */
  function markScanLive() {
    try {
      document.body.classList.add('scan-live');
      /* v111 (screen-as-light): while a FRONT camera is the live
         one, the scan surface itself becomes a light source —
         body.scan-light raises the bright frame around the
         preview (styles.css), putting screen light on a palm
         held at scanning distance. The facing is read from the
         live track, never assumed: a back camera gets no ring
         (its scene is lit by the room, and the manual flash
         toggle remains the back camera's light). Where the
         platform exposes no facing, no ring is raised. */
      if (liveFacingMode() === 'user') document.body.classList.add('scan-light');
    } catch (e) {}
  }
  function clearScanLive() { try { document.body.classList.remove('scan-live'); document.body.classList.remove('scan-light'); } catch (e) {} }
  function streamEnrolPalm(video, statusEl, sequence, swapCamera, control) {
    markScanLive();
    var t0 = Date.now();
    var tracker = makeSpoofTracker();
    var qTrack = makeQualityTracker(); // v111: this capture's quality evidence (see the v111 block)
    var deadline = t0 + 180000;
    // v67: no 'swapped' state exists — the camera never swaps.
    var seenHand = false;
    var watchFrames = 0;
    var detFails = 0; // v67: this watch's own consecutive detector failures
    var poseRef = null;
    var lastHint = 'Show open palm';
    var frameCanvas = null;
    /* v50 smoothness: the watch loop below is PACED and YIELDING.
       Before v50 it re-entered analysis the microtask the previous
       frame's landmarks landed — a self-chaining promise loop
       whose only await was the inference itself. Measured on the
       rig (tests/e2e/perf-enrol.js, no-hand watch): 95.4% of the
       wall clock inside landmark inference, ONE unbroken main-
       thread task of ~159 s, and requestAnimationFrame starved
       outright (zero completed 500 ms rAF buckets in 24 s) — the
       page could not paint, taps queued behind the loop, and a
       cancel could not even be observed for over 15 s. That is
       the Chairman's 2026-11-24 phone report ("registering it
       was stuck lag and got hang") in mechanism form. Two
       disciplines, both borrowed from the verify stream's v37
       pacing and hardened for a loop with no worker round-trip
       to hide behind:
       - waitFreshFrame(): grabs are paced to the camera clock
         (~100 ms of stream time between analysed frames), so no
         instant is analysed twice and a fast pipeline idles
         between frames instead of queueing stale work;
       - yieldToUi(): one real macrotask yield per analysed
         frame, so the browser gets a task boundary — and with
         it a chance to paint, composite the camera preview and
         deliver taps — even when analysis is SLOWER than the
         pace and the clock wait returns immediately.
       Neither changes what is analysed or judged: the same
       frames pass through the same analysePalmFrame, the same
       quality gate, the same 2-consecutive-qualify rule, the
       same spoof sampling; only the loop's manners change. */
    var lastGrabT = -1;
    var shownHint = null;
    function waitFreshFrame() {
      if (lastGrabT < 0) return Promise.resolve();
      var target = lastGrabT + 0.1;
      function poll() {
        if (video.currentTime >= target || video.currentTime < lastGrabT - 0.05 || Date.now() > deadline) return Promise.resolve();
        return waitMs(8).then(poll);
      }
      return poll();
    }
    function yieldToUi() { return waitMs(0); }
    function showHint() {
      /* v98 (Chairman's order, 2026-11-29 23:50 — "the line
         from the camera iframe hasn't been removed"): the
         watch's guidance hints are NO LONGER written into the
         camera block. The 22:21 fix cleared the armed status,
         but this path kept writing the positioning lines
         ('Show open palm', the framing sentences, the quality
         gate's hints) into the block for the whole watch —
         the line he kept seeing. The block now carries state
         only. lastHint is still tracked exactly as before: it
         rides the stream result and is quoted in the outcome
         message BELOW the block when a capture times out, so
         no guidance information is lost — it just never sits
         inside the camera frame. */
      if (lastHint !== shownHint) { shownHint = lastHint; }
    }

    function setRing(pct) {
      var ring = $('palmBurstRing');
      if (!ring) return;
      if (pct === null || pct === undefined) { ring.classList.add('hidden'); ring._v77pct = null; return; }
      ring.classList.remove('hidden');
      /* v77: the burst calls this per frame, but the ring only
         ever displays whole percents — repainting the conic
         gradient on every sub-percent tick was a full style
         recalc + paint per frame in the hottest loop in the app.
         Now the style and label are written only when the whole
         percent actually changes, and the label node is cached. */
      var whole = Math.round(Math.max(0, Math.min(1, pct)) * 100);
      if (ring._v77pct === whole) return;
      ring._v77pct = whole;
      ring.style.background = 'conic-gradient(#1B5FE0 ' + (whole * 3.6) + 'deg, rgba(27,95,224,0.15) 0deg)';
      if (!ring._v77lbl) ring._v77lbl = ring.querySelector('span');
      if (ring._v77lbl) ring._v77lbl.textContent = whole + '%';
    }
    /* One watched frame: returns 'qualify' when the frame carries
       a sharp, fully-open palm whose warped patch passes the
       spec's quality gate, 'spoof' when the tracker has convicted
       the session, or null otherwise. The hint line is composed
       from the spec's own strings wherever the gate produced one. */
    function watchStep() {
      return waitFreshFrame().then(function () {
        if (!frameCanvas) frameCanvas = document.createElement('canvas');
        var frame = grabVideoFrameInto(video, frameCanvas);
        if (!frame) return waitMs(60).then(function () { return null; });
        lastGrabT = video.currentTime;
        return analysePalmFrame(frame).then(function (r) {
          watchFrames++;
          if (r.detFailed) detFails++; else detFails = 0;
          qTrack.note(r); // v111
          if (watchFrames % 2 === 1) tracker.add(frame, r.lm);
          if (tracker.state().spoof) return 'spoof';
          var hasHand = typeof r.openness === 'number';
          if (hasHand) seenHand = true;
          var gate = r.roi ? B.palmprintQualityGate(r.roi, B.PALMPRINT_ROI_SIZE, B.PALMPRINT_ROI_SIZE, { hasHand: hasHand, bboxWidthFrac: B.palmBboxWidthFrac(r.lm), facing: liveFacingMode() }) : null;
          if (!hasHand) lastHint = 'Show open palm';
          else if (gate && !gate.pass) lastHint = gate.hint || 'Hold steady...';
          // v53: completeness coaching, in the same words the
          // scan guidance uses — a cropped or too-close palm is
          // told to move back before the framing hint's longer
          // sentence is considered.
          else if (r.frameIssue === 'cropped' || r.frameIssue === 'tooClose') lastHint = 'Move back — fit your whole palm in the frame';
          else if (r.frameIssue === 'tooFar') lastHint = 'Move a little closer';
          else if (r.framing) lastHint = r.framing;
          else lastHint = 'Hold steady...';
          showHint();
          var qualifies = !!(r.roi && hasHand && r.openness >= B.PALM_OPEN_MIN && gate && gate.pass && r.code && B.palmprintCodeSane(r.code));
          // v50: the yield is part of the step, so EVERY analysed
          // watch frame ends at a task boundary (see the note at
          // the top of this stream) — including the qualifying
          // ones; the streak logic in watch() is untouched.
          return yieldToUi().then(function () { return qualifies ? 'qualify' : null; });
        });
      });
    }
    function watch() {
      var streak = 0;
      function step() {
        if (control && control.cancelled) return Promise.resolve('stopped');
        if (tracker.state().spoof) return Promise.resolve('spoof');
        if (Date.now() > deadline) return Promise.resolve('timeout');
        // v67 (Chairman's order, 2026-11-26): the auto camera
        // swap is DELETED. The camera never changes on its own —
        // the facing the user chose stays until the user taps
        // the manual switch. A handless stretch is guidance, not
        // a trigger; a detector that failed on this watch's own
        // frames three times running ends the watch honestly
        // instead of masquerading as "no hand".
        if (detFails >= 3) return Promise.resolve('detector');
        return watchStep().then(function (res) {
          if (res === 'spoof') return 'spoof';
          if (res === 'qualify') { streak++; if (streak >= 2) return 'burst'; }
          else streak = 0;
          return step();
        });
      }
      return step();
    }
    /* The burst itself: grabs at ~55 ms across the 900 ms window
       (12-18 frames), the circular indicator tracking elapsed
       time. Grabs use per-frame canvases — the frames are stored
       for analysis, exactly as the old burst chain required.
       v82: the analysis no longer waits for the window to
       close. Each grabbed frame enters the SAME ordered
       analysis chain the moment it lands — the chain below is
       the pre-v82 analyseBurst body verbatim (same per-frame
       analysis, same tracker sampling on even indices, same
       pose tagging, same paint yield between frames) — so by
       the time the 900 ms window closes, the early frames are
       already analysed and only the tail remains. The first
       grab is also taken at once instead of one 55 ms interval
       late. What this does NOT change: which frames are
       grabbed (same window, same pace, same min/max counts),
       what is computed on them, the order results land in, or
       the cancel rule — a cancel observed by the chain stops
       the remaining analyses, and the caller's post-burst
       cancel check still ends the capture as 'stopped' before
       anything is banked. One honest difference: on a capture
       cancelled mid-burst, some frames may already have been
       analysed when the cancel lands (CPU spent, nothing
       stored) where the old chain had analysed none. */
    /* v82 (Chairman's method order, 2026-11-27 22:49 — enrol
       in the 3-4 s band by pipeline overlap): the burst's
       analysis chain starts per grabbed frame, INSIDE the
       fixed 900 ms window, instead of strictly after it. The
       chain body is the pre-v82 analyseBurst body verbatim —
       same per-frame analysis, same order, same tracker
       sampling on even indices, same pose tagging, same paint
       yield — and the caller still banks nothing until the
       whole chain has drained and the cancel check has run.
       The first grab is taken at once instead of one 55 ms
       interval late. What this does NOT change: the window
       (900 ms), the grab pace (55 ms), the min/max frame
       counts, the quality gates, the banked template count,
       or the cancel rule. The measured cost, reported in the
       v82 report: on the timing rig each frame analysis is a
       long main-thread task (~850 ms there), so in-window
       analyses starve the grab interval and the grabbed-frame
       count falls (rig: 16 -> 3, with one enrolment in three
       failing selection on that starved pool). On the
       Chairman's phone the per-frame cost is far lower
       (~200-300 ms), so the pool cost is smaller there — but
       it is real, and it is the price of the ordered overlap;
       the banked count (3 templates) and every gate are
       untouched. */
    function recordBurstAnalysed() {
      var frames = [];
      var results = [];
      var lmSets = [];
      var started = Date.now();
      var chain = Promise.resolve();
      var statusSet = false;
      function enqueue(frame, i) {
        chain = chain.then(function () {
          if (control && control.cancelled) return;
          if (!statusSet) { statusSet = true; if (statusEl) statusEl.textContent = 'Palm found — capturing and analysing, hold steady...'; }
          return analysePalmFrame(frame).then(function (r) {
            if (i % 2 === 0) tracker.add(frame, r.lm);
            qTrack.note(r); // v111
            results.push(r);
            /* v97 (enrolment speed, Chairman's 13 s report,
               2026-11-29): the frame's PalmNet embedding starts
               NOW, in the worker, while the burst chain analyses
               the remaining frames on the main thread — instead
               of every banking embedding waiting until after the
               chain has drained, the selection has run and the
               duplicate guard has been reached. embedPair is
               cached by ROI object, so the banking calls below
               (bank embeds + holdout) reuse these very results:
               the same embeddings, computed from the same ROIs,
               by the same runtime — only their START moves.
               Fail-soft exactly as at banking: embedPair never
               rejects and resolves null when the neural runtime
               produces nothing. Nothing about what is captured,
               analysed, selected or checked changes. */
            if (r.roi) { try { PalmNet.embedPair(r.roi); } catch (e) {} }
            if (r.lm) lmSets.push(r.lm);
            // Pose tags ride along for the Add Angles candidate
            // selection (diversity by measured presentation when
            // the burst produced it; time-thirds otherwise).
            var pdesc = B.palmPoseDescriptor(r.lm);
            if (pdesc) {
              if (!poseRef && typeof r.openness === 'number' && r.openness >= B.PALM_OPEN_MIN && Math.abs(pdesc.ang) < 12) {
                poseRef = { fore: pdesc.fore, span: pdesc.span };
              }
              r.poseDesc = pdesc;
              r.poseTag = B.palmPoseTag(r.lm, poseRef);
            }
          }).then(function () { return yieldForPaint(); }); // v50: paint between burst frames
        });
      }
      return new Promise(function (resolve) {
        var doneFlag = false;
        var finish = function () {
          if (doneFlag) return; doneFlag = true; clearInterval(iv); setRing(null);
          resolve(chain.then(function () { return { frames: frames, results: results, lmSets: lmSets }; }));
        };
        var grab = function () {
          var f = grabVideoFrame(video);
          if (f) { frames.push(f); Research.tapFrame(f); enqueue(f, frames.length - 1); }
          setRing((Date.now() - started) / B.PALMPRINT_BURST_MS);
          if (frames.length >= B.PALMPRINT_BURST_MAX_FRAMES) finish();
        };
        grab();
        var iv = setInterval(grab, 55);
        setTimeout(finish, B.PALMPRINT_BURST_MS);
      });
    }
    /* v50: a paint yield for the burst analysis — wait for the
       next animation frame (raced against 60 ms so a throttled
       rAF can never stall the analysis) so the browser actually
       paints between burst frames. Before v50 the burst chain
       ran 12-18 full analyses back to back in one starved
       cascade (rig: one 12.7 s long task for 14 frames, zero
       rAF buckets) with the UI frozen on the capture message. */
    function yieldForPaint() {
      if (typeof requestAnimationFrame !== 'function') return waitMs(0);
      return Promise.race([
        new Promise(function (resolve) { requestAnimationFrame(function () { setTimeout(resolve, 0); }); }),
        waitMs(60)
      ]);
    }
    /* v82: analyseBurst no longer exists as a separate phase —
       its body IS the chain inside recordBurstAnalysed above,
       started per frame as the frame is grabbed (see there).
       App-seat fix (v82 review): the in-window status line no
       longer claims the palm is already "captured" while the
       burst is still recording — it reads "capturing and
       analysing" for the whole overlapped phase. */
    function out(extra) {
      var sp = tracker.state();
      var base = { results: [], burst: null, spoof: sp, lightTag: sp.lightTag, elapsedMs: Date.now() - t0 };
      /* v111: a spoof conviction built entirely on frames too
         dark to judge is a capture failure — the result carries
         the quality refusal and the callers render and record
         it as one (the aggregate still rides as evidence). */
      if (sp && sp.spoof && qTrack.fires()) {
        base.qualityRefusal = true;
        base.blurRefusal = !!qTrack.state().blurOnly; // P3c
        base.quality = qualitySummaryOf(qTrack.state());
      }
      if (extra) Object.keys(extra).forEach(function (k) { base[k] = extra[k]; });
      return base;
    }
    var streamDone = watch().then(function (w) {
      if (w === 'stopped') { var o = out(); o.stopped = true; return o; }
      if (w === 'spoof') return out();
      if (w === 'detector') return out({ detectorFailed: true });
      if (w !== 'burst') return out({ timedOut: true, hint: lastHint });
      if (statusEl) statusEl.textContent = 'Palm found — capturing, hold steady...';
      return recordBurstAnalysed().then(function (a) {
        // v50: a cancel that landed during the 900 ms burst or
        // the burst analysis ends the capture as 'stopped' here,
        // instead of banking a palm for a view nobody is on.
        if (control && control.cancelled) { var o = out(); o.stopped = true; return o; }
        var lv = B.palmprintBurstLiveness(a.lmSets);
        return out({ results: a.results, burst: { frames: a.results.length, liveness: lv } });
      });
    });
    streamDone.then(clearScanLive, clearScanLive); // v98: scan-live ends with the stream, on every path
    return streamDone;
  }

  /* Field Test Mode's exhaustive-shift toggle (v45, spec section
     3): when ON, the matcher evaluates all five shifts for every
     pair (no early exit) and the result carries the per-shift log
     into the scan's measured text. Stored beside the field-mode
     flag; read fresh at every match call so toggling mid-session
     takes effect on the next frame. */
  function fieldExhaustiveOn() { try { return localStorage.getItem('biomFieldExhaustive') === '1'; } catch (e) { return false; } }
  function shiftLogStr(res) {
    if (!res || !Array.isArray(res.shiftLog) || !res.shiftLog.length) return '';
    return ' Exhaustive shift log: ' + res.shiftLog.map(function (e) {
      return '(' + e.dx + ',' + e.dy + ')=' + (typeof e.score === 'number' ? e.score.toFixed(3) : 'n/a');
    }).join(' ') + '.';
  }

  /* Show & Pay checkout: no movement sequence. Per-frame matching
     in the worker; passive liveness on the streamed poses; the
     coherence spoof gate sampled per frame. Fail-closed throughout.
     v34: free-form scanning - no guide overlay; the customer simply
     shows an open hand anywhere in the frame and the landmark ROI
     follows the hand.
     v37: frames stream continuously, paced only by the camera
     clock; each frame's match overlaps the next frame's analysis
     and results apply in capture order.
     v45 (the Palm-X spec section 5): the judgement is the 1-snap
     packed match — one frame whose packed probe reaches the
     threshold against the enrolled templates IS the match (the
     spec's rule replaces the v32 two-frame rolling window and the
     v39 fast win). The win is honoured once the surrounding
     evidence is complete: the spoof gate has examined at least
     three frames and passive liveness passes on the streamed
     poses (the spec's micro-parallax check). A match the liveness
     cannot confirm is denied with that reason stated — the gates
     around the match are unchanged, only the match rule itself
     follows the spec. MAXF and the wall-clock deadline bound the
     scan as before. */
  /* v49: the exact refusal every money scan ends with when the
     palm matched the PLAIN bars but the strict money rule
     (two-frame confirmation + impostor margin, see the v49
     section in biometrics.js) was not satisfied. It authorises
     nothing, and it does not claim the palm failed to match —
     it says precisely what happened. */
  var MONEY_STRICT_FAIL_MSG = 'Matched, but not clearly enough to authorise money — please scan again';
  /* v67 (Chairman's order, 2026-11-26): the honest detector
     message. Shown when the hand detector itself cannot run —
     never dressed up as "no hand detected", which sent the user
     hunting for a hand problem that did not exist. */
  var DETECTOR_FAIL_MSG = 'The hand detector could not run on this device, so this scan could not look for a hand. This usually means the detector files have not loaded — check the connection, wait a few seconds, and try the scan again.';
  /* v83 board fix (Design seat, FIX-C): the ARM variant of the
     detector-failure wording. DETECTOR_FAIL_MSG ends "try the
     scan again", which contradicts the held arm state — SCAN is
     disabled and the real retry is Start Camera. This variant
     keeps the same facts and ends with the Start Camera
     instruction. Used ONLY at the two failed-arm sites in
     startTermCamera; DETECTOR_FAIL_MSG itself is unchanged and
     still used at every scan-time site. */
  var DETECTOR_FAIL_ARM_MSG = 'The hand detector could not run on this device, so the scanner cannot start yet. This usually means the detector files have not loaded — check the connection, wait a few seconds, then tap Start Camera to try again.';

  function streamVerifyPalm(video, statusEl, person, people, swapCamera, fieldRec, control, opts) {
    var focusSettle = makeFocusSettle(Date.now()); // P3c: soft-first-frames settle (see the P3c block)
    var focusNudged = false;
    markScanLive(); // v98: body.scan-live for the stream's span (see streamEnrolPalm)
    var t0 = Date.now();
    var tracker = makeSpoofTracker();
    var qTrack = makeQualityTracker(); // v111: this scan's capture-quality evidence (see the v111 block)
    var frames = [];
    var poses = [];
    // Per-frame spoof verdicts, kept in lockstep with frames[] —
    // frameSpoof[i] is frame i's own detector verdict (true
    // flagged / false examined-clean / null never examined).
    var frameSpoof = [];
    var matchState = { streak: 0, best: null };
    var win = null;
    var analysed = 0, locked = false, detFails = 0; // v67: no swapped state — the camera never swaps; detFails = this stream's own consecutive detector failures
    // v69: detTotal counts this scan's detector-failed frames
    // across the whole run (they are excluded from the frame
    // cap — a frame the detector never judged is not evidence
    // the scan spent); handFrames counts frames that carried a
    // pose (a hand was read), which is what the static-liveness
    // exit is allowed to rest on.
    var detTotal = 0, handFrames = 0;
    var lastHint = null, coded = 0;
    // v43: the latest frame's quality signals, feeding the live
    // guidance pill (B.palmGuidance) and the caller's scan session.
    var lastOpen = null, lastSampleB = null, lastGlare = null, lastSharp = null;
    // v53: the latest frame's completeness issue, feeding the
    // guidance pill alongside the framing hint.
    var lastFrameIssue = null;
    // v44: the no-match grind is bounded by the wall clock, not
    // only by the frame count — MAXF stays as the backstop (it
    // binds first on fast devices), the budget binds first on a
    // slow phone. Basis at B.SCAN_TIME_BUDGET_MS.
    var MAXF = 24, deadline = t0 + B.SCAN_TIME_BUDGET_MS;
    // v49: money authorisations run this same stream with
    // opts.strictMoney — the PLAIN fused verdict is computed
    // exactly as before (and is what Field Test Mode records),
    // but the money verdict is issued only when the strict rule
    // also holds: the fused win on at least two distinct
    // analysed frames (moneyGate) AND the margin over every
    // other profile (checked in verifiedOut / finalOut against
    // the impostor-maxima those paths already compute).
    var strictMoney = !!(opts && opts.strictMoney);
    var moneyGate = B.createMoneyScanGate();
    /* v82: opts.peopleReady — the people list may arrive as a
       promise (the terminal and Add Money scans now start
       streaming on a by-id read of the target person and load
       the full list concurrently). Within this stream the list
       is consumed ONLY by the four impostor functions below,
       all of which run at the verdict tail; they await the
       same list via peopleForImpostors(), so the strict-money
       margin is judged against every enrolled profile exactly
       as when the list was loaded before the stream. A load
       failure rejects into the tail and fails the scan closed
       — the pre-v82 behaviour (the load sat in front of the
       stream, its failure failing the scan before it started)
       authorised exactly as little: nothing. Without the
       option, the array argument is used as-is, exactly as
       every pre-v82 caller passes it. */
    var peopleSettled = (opts && opts.peopleReady && typeof opts.peopleReady.then === 'function')
      ? opts.peopleReady.then(function (list) { return Array.isArray(list) ? list : []; })
      : null;
    if (peopleSettled) peopleSettled.catch(function () {}); // hygiene branch: a scan that ends before its tail must not leave an unhandled rejection; peopleForImpostors still returns the original promise, rejection and all
    function peopleForImpostors() { return peopleSettled || Promise.resolve(people || []); }
    // v44: per-stage timing accumulators for the result-panel
    // diagnostics — the phone's own numbers, measured on-device:
    // landmark inference + ROI/base encode from analysePalmFrame,
    // matching from the matcher's sink.
    var stLm = 0, stEnc = 0, stMatch = 0, stGeo = 0, geoFrames = 0;
    function diagStr() {
      var wall = Date.now() - t0;
      var n = Math.max(1, analysed);
      var s = 'Scan timing: ' + analysed + ' frames analysed in ' + wall + ' ms (' + (analysed / Math.max(1, wall) * 1000).toFixed(1) + ' frames/s); per frame — landmarks ' + Math.round(stLm / n) + ' ms, palm code ' + Math.round(stEnc / n) + ' ms, matching ' + Math.round(stMatch / n) + ' ms';
      if (geoFrames) s += ' (extra variant encodes ' + Math.round(stGeo) + ' ms in total, on ' + geoFrames + ' of ' + analysed + ' frames)';
      return s + '.' + neuralDiagSuffix();
    }
    // v37 continuous pipeline state: one reused capture canvas (each
    // frame is fully analysed before the next grab), the video-clock
    // time of the last grab (pacing), and the previous frame's match
    // still running in the worker while the next frame is analysed.
    var frameCanvas = null;
    var lastGrabT = -1;
    var prevMatch = null;
    // v50: status text is written only when it changes — the
    // loop re-derives the same guidance line on most frames, and
    // re-assigning an identical textContent still replaces the
    // text node and invalidates layout on every frame.
    var shownStatus = null;
    function setStatus(txt) { if (statusEl && txt !== shownStatus) { shownStatus = txt; statusEl.textContent = txt; } }

    /* v47 PalmNet fusion state. The neural path runs ALONGSIDE
       the EDCC pipeline, never inside its critical path: each
       analysed frame's ROI is embedded off-thread (PalmNet) and
       the score lands in frameNeural whenever it lands; the fused
       decision (B.fusePalmVerifyResults — EDCC at its 0.32 bar OR
       PalmNet at its PALMNET_THRESHOLD bar) is taken per frame from whichever
       evidence has arrived, in tryWin. A profile with no banked
       embeddings (neuralBanked null) or a failed neural runtime
       leaves every frame's neural slot null, and the scan is then
       exactly the v46 scan. */
    var neuralBanked = B.palmnetProfileEmbeddings(person.palmProfile);
    var frameEdcc = {};   // frameIdx -> EDCC result object (or null once applied)
    var frameNeural = {}; // frameIdx -> neural cosine | null (absent = still pending)
    var frameRoiByIdx = {}; // frameIdx -> the frame's ROI array
    var framePairByIdx = {}; // v82: frameIdx -> the frame's PalmNet embedding pair, kept so the verdict tail can reuse it (see neuralImpostorMaxFor)
    var framePairPromiseByIdx = {}; // v84 (L3): frameIdx -> the frame's IN-FLIGHT PalmNet embedPair promise, kept so the verdict tail can await the very pass already running instead of starting a second embed of the same ROI (see neuralImpostorMaxFor)
    /* v84 (L1): the speculative verdict tail. When the win first
       latches in tryWin, the two impostor maxima verifiedOut will
       need are started AT ONCE on exactly verifiedOut's inputs
       (win.rois, and the hand verifiedOut would use at that
       moment: win.probeHand when the winning frame's hand is
       known — verifiedOut reads win.probeHand first, so that
       value can never change afterwards — otherwise the
       latch-time scanHand() consensus). verifiedOut consumes
       the cached promises ONLY when the hand it computes at the
       tail is the very hand the speculation used and the win
       object is the very object that latched; on any difference
       it starts the maxima cold, exactly as v83 did, so no
       scored value can differ. If the scan exits without a
       verdict (liveness / spoof / cancel / cap), the cached
       promises are simply never consumed — hygiene catches are
       attached at start so a rejected speculation (e.g. the
       peopleReady load failing on a scan that ends early) never
       surfaces as an unhandled rejection; the waste is compute
       only. The collected-set path (finalOut -> verifiedOut)
       builds a NEW win object, so it never matches specTail's
       win reference and keeps v83 behaviour byte-for-byte. */
    var specTail = null; // { winRef, hand, edccP, neuralP } | null
    var bestNeural = null;
    /* v51 HAND SEPARATION state: this profile's recorded hand
       (null for every pre-v51 profile) and the scan's probe hand
       — the consensus of the analysed frames' own readings
       (B.palmConsensusHand; null when the frames cannot agree,
       which excludes nobody). The EDCC gate itself lives inside
       B.verifyPackedProbes (the probe's hand rides each match
       call); the neural path is gated HERE by never scoring a
       gated comparison, because PalmNet scoring is app-side.
       Either side unknown => exactly the v50 scan. */
    var profileHand = B.palmProfileHand(person.palmProfile);
    // v53: the consensus reads only COMPLETE frames' hands — a
    // cropped close-up's chirality is exactly the misread the
    // frame rule keeps out of the gate. When no complete frame
    // exists, nothing was scored anyway and the consensus is
    // null, which excludes nobody (the v51 rule, unchanged).
    function scanHand() { return B.palmConsensusHand(frames.filter(function (f) { return f.frameComplete === true; }).map(function (f) { return f.hand; })); }
    function handEvidenceStr(probeHand) {
      if (probeHand && profileHand) {
        return ' Probe hand: ' + probeHand + '; profile hand: ' + profileHand + (probeHand !== profileHand ? ' — the other hand is a different identity, so this profile was excluded by the hand gate.' : '.');
      }
      if (probeHand) return ' Probe hand: ' + probeHand + '; profile hand not recorded (pre-v51 enrolment) — matched exactly as before.';
      if (profileHand) return ' Probe hand could not be determined; profile hand: ' + profileHand + ' — no hand exclusion applied.';
      return '';
    }
    function tryWin(frameIdx) {
      if (frameEdcc[frameIdx] === undefined) return;
      var ns = frameNeural[frameIdx] === undefined ? null : frameNeural[frameIdx];
      var fused = B.fusePalmVerifyResults(frameEdcc[frameIdx], ns);
      // v49: every frame whose fused decision verifies is
      // recorded for the strict money rule's two-frame
      // confirmation — including frames after the win latched
      // (they are the confirmation) and re-takes of a frame when
      // its neural score lands (the gate counts distinct frames,
      // so a re-take never double-counts).
      if (fused.verified) moneyGate.noteVerified('target', frameIdx);
      if (win) {
        // The win already stands; if it came from THIS frame
        // before the neural score landed, refresh its evidence so
        // the panels and the field record show both systems.
        if (win.frameIdx === frameIdx) win.res = fused;
        return;
      }
      if (fused.verified) {
        win = { res: fused, rois: [frameRoiByIdx[frameIdx]], fast: false, frameIdx: frameIdx, probeHand: frames[frameIdx] ? frames[frameIdx].hand : null };
        startSpecTail(); // v84 (L1): start the verdict tail now, on this win's exact inputs — see the specTail note above
      }
    }
    /* v84 (L1): start verifiedOut's two impostor maxima at latch
       time. Inputs are win.rois and the latch-time hand
       (win.probeHand || scanHand()) — the same expression
       verifiedOut evaluates; consumption is guarded there by
       win-object identity AND hand equality, so a consensus that
       moved after the latch (possible only when the winning
       frame's own hand was unknown) discards the speculation
       and recomputes cold. Called once, at the latch. */
    function startSpecTail() {
      if (specTail || !win) return;
      var hand = win.probeHand || scanHand();
      var edccP = impostorMaxFor(win.rois, hand);
      var neuralP = neuralImpostorMaxFor(win.rois, hand, win.frameIdx);
      edccP.catch(function () {}); // hygiene branch: an unconsumed speculation must never surface an unhandled rejection; verifiedOut still awaits the original promises, rejection and all
      neuralP.catch(function () {});
      specTail = { winRef: win, hand: hand, edccP: edccP, neuralP: neuralP };
    }
    function neuralScoreForRois(rois) {
      if (!neuralBanked || !rois || !rois.length) return Promise.resolve(null);
      return Promise.all(rois.map(function (roi) { return PalmNet.embedPair(roi); })).then(function (pairs) {
        var probes = [];
        pairs.forEach(function (pr) { if (pr) pr.forEach(function (e) { if (e) probes.push(e); }); });
        return probes.length ? B.palmnetScoreEmbeddings(neuralBanked, probes) : null;
      }).catch(function () { return null; });
    }
    function neuralImpostorMaxFor(rois, probeHand, winFrameIdx) {
      // v51: profiles the hand gate excludes are not candidates
      // for the impostor-max either — a cross-hand profile's
      // twin-driven score must not shrink the money margin.
      // v82: the candidate list comes via peopleForImpostors()
      // (see the peopleReady note at the head of this stream);
      // its rejection is NOT caught here — it fails the scan
      // closed at the tail. The pre-v82 catch survives, scoped
      // to the embed/score chain it always covered.
      return peopleForImpostors().then(function (peopleList) {
        var others = peopleList.filter(function (p) {
          return p.id !== person.id && B.palmnetProfileSane(p.palmProfile) && !B.handGateBlocks(probeHand, B.palmProfileHand(p.palmProfile));
        });
        if (!others.length || !rois || !rois.length) return null;
        /* v82: a streamed win's ROI was already embedded during
           the stream — framePairByIdx holds the very pair that
           produced its neural score — and embedding the
           identical ROI again here was a second full engine
           pass in the verdict tail. The cached pair is that
           computation's own output, so every score below is
           the same number; only the wait is gone. The
           collected-set path (finalOut) has no single win
           frame and embeds exactly as before. */
        var cached = (typeof winFrameIdx === 'number' && rois.length === 1) ? framePairByIdx[winFrameIdx] : null;
        /* v84 (L3): the cached pair has not landed yet, but the
           stream's embed of this very ROI is still in flight —
           await THAT promise instead of calling embedPair again
           on the same ROI. The pair it resolves is the same
           pair (the same engine pass), so every score below is
           the same number; only the duplicate pass goes away.
           A fresh embed runs only when no in-flight promise
           exists for the frame. */
        var inFlight = (!cached && typeof winFrameIdx === 'number' && rois.length === 1) ? framePairPromiseByIdx[winFrameIdx] : null;
        var pairsP = cached ? Promise.resolve([cached]) : (inFlight ? inFlight.then(function (pair) { return [pair]; }) : Promise.all(rois.map(function (roi) { return PalmNet.embedPair(roi); })));
        return pairsP.then(function (pairs) {
          var probes = [];
          pairs.forEach(function (pr) { if (pr) pr.forEach(function (e) { if (e) probes.push(e); }); });
          if (!probes.length) return null;
          var cur = null;
          others.forEach(function (p) {
            var s = B.palmnetScoreProfile(p.palmProfile, probes);
            if (s !== null && (cur === null || s > cur)) cur = s;
          });
          return cur;
        }).catch(function () { return null; });
      });
    }
    /* The PalmNet sentence for measured/diagnostics text: both
       scores and the accepting path when a score exists, the
       honest reason when it does not. */
    function neuralMeasuredStr(res) {
      if (res && typeof res.neuralScore === 'number') {
        var by = res.acceptedBy === 'both' ? 'EDCC and PalmNet' : (res.acceptedBy === 'palmnet' ? 'PalmNet' : 'EDCC');
        return ' PalmNet cosine ' + res.neuralScore.toFixed(3) + ' (threshold ' + B.PALMNET_THRESHOLD + '); accepted by ' + by + '.';
      }
      if (!neuralBanked) return ' PalmNet: no neural embeddings banked for this palm — EDCC only' + (B.palmnetNeedsScan(person.palmProfile) ? ' (Registry → Neural Scan banks them)' : '') + '.';
      var note = PalmNet.statusNote();
      return ' PalmNet: no neural score this scan' + (note ? ' — ' + note : '') + '.';
    }
    function neuralDiagSuffix() {
      if (!neuralBanked) return '';
      if (PalmNet.state === 'ready') return ' PalmNet neural matching active (threshold ' + B.PALMNET_THRESHOLD + '); best neural cosine this scan ' + (bestNeural !== null ? bestNeural.toFixed(3) : 'n/a') + '.';
      return ' ' + PalmNet.statusNote();
    }

    function finish(out) { return out; }
    /* v80 (Gap 1): the argmax companions of the two impostor-max
       functions below — same candidate filters, same scoring,
       same cost; they answer WHO the best other-identity match
       was, not only how high it scored. The denied path uses
       them so the scan's sync record can carry the cross-match
       evidence (biometrics.js applies the reporting band); the
       win path keeps using the scalar maxima exactly as before. */
    function impostorTopFor(rois, probeHand) {
      // v82: candidates via peopleForImpostors() — its rejection
      // propagates (fails the scan closed); the pre-v82 catch
      // survives, scoped to the match call it always covered.
      return peopleForImpostors().then(function (peopleList) {
        var others = peopleList.filter(function (p) {
          return p.id !== person.id && B.palmprintProfileSane(p.palmProfile);
        });
        if (!others.length) return null;
        return Match.verifyRoisMulti(others.map(function (p) { return p.palmProfile; }), rois, { probeHand: probeHand || null }).then(function (results) {
          var top = null;
          (results || []).forEach(function (ro, i) {
            var s = ro && typeof ro.similarity === 'number' ? ro.similarity : null;
            if (s !== null && (top === null || s > top.score)) top = { id: others[i].id, score: s };
          });
          return top;
        }).catch(function () { return null; });
      });
    }
    function neuralImpostorTopFor(rois, probeHand) {
      // v82: candidates via peopleForImpostors(), as above.
      return peopleForImpostors().then(function (peopleList) {
        var others = peopleList.filter(function (p) {
          return p.id !== person.id && B.palmnetProfileSane(p.palmProfile) && !B.handGateBlocks(probeHand, B.palmProfileHand(p.palmProfile));
        });
        if (!others.length || !rois || !rois.length) return null;
        return Promise.all(rois.map(function (roi) { return PalmNet.embedPair(roi); })).then(function (pairs) {
          var probes = [];
          pairs.forEach(function (pr) { if (pr) pr.forEach(function (e) { if (e) probes.push(e); }); });
          if (!probes.length) return null;
          var top = null;
          others.forEach(function (p) {
            var s = B.palmnetScoreProfile(p.palmProfile, probes);
            if (s !== null && (top === null || s > top.score)) top = { id: p.id, score: s };
          });
          return top;
        }).catch(function () { return null; });
      });
    }
    function impostorMaxFor(rois, probeHand) {
      // v35: one multi-profile call — the probe codes are encoded
      // once and scored against every other enrolled profile,
      // instead of a full 50-encode expansion per person. Each
      // per-profile result is the exact one the v34 chain computed;
      // the max taken over them is unchanged.
      // v51: the probe hand rides the call — a profile the hand
      // gate excludes returns no similarity and so contributes
      // nothing to the max (it is not an impostor candidate).
      // v82: candidates via peopleForImpostors(), as above (this
      // function never caught — a match failure rejects, as
      // before; now a people-load failure rejects the same way).
      return peopleForImpostors().then(function (peopleList) {
        var others = peopleList.filter(function (p) {
          return p.id !== person.id && B.palmprintProfileSane(p.palmProfile);
        });
        if (!others.length) return null;
        return Match.verifyRoisMulti(others.map(function (p) { return p.palmProfile; }), rois, { probeHand: probeHand || null }).then(function (results) {
          var cur = null;
          (results || []).forEach(function (ro) {
            var s = ro && typeof ro.similarity === 'number' ? ro.similarity : null;
            if (s !== null && (cur === null || s > cur)) cur = s;
          });
          return cur;
        });
      });
    }
    /* v111: the quality refusal — the exit a capture too poor
       to judge takes instead of a verdict. It is reachable ONLY
       from this stream's failure exits (a latched win is never
       routed here) and only when the quality tracker read at
       least four open-palm frames and not one of them was
       judgeable: at that point any verdict — a non-match read
       against a print the capture could not express, a spoof
       conviction from signals measured on noise — would be a
       guess dressed as a judgement. A spoof aggregate that
       helped end the scan rides the outcome as evidence (the
       callers' records carry it), never as the verdict. */
    function qualityOut(sp, diagIn) {
      fieldRec(null, null, 'fail', 'rejected', tracker.state().lightTag, { probeHand: scanHand(), profileHand: profileHand });
      Snd.buzz();
      var qs = qTrack.state(); // P3c: a lit-but-blurred capture gets the blur refusal, never the dark claim
      return finish({ fail: qs.blurOnly ? QUALITY_BLUR_MSG : QUALITY_FAIL_MSG, qualityRefusal: true, blurRefusal: !!qs.blurOnly, quality: qualitySummaryOf(qs), spoof: sp ? spoofDiagOf(sp) : null, diag: diagIn || null, latencyMs: Date.now() - t0 });
    }
    function spoofOut(sp) {
      logVerification(person, 'palm', 'Spoof score ' + sp.score.toFixed(2) + ' - ' + sp.reasons.join('; '), 'Spoof / Screen Replay Detected');
      fieldRec(null, null, 'fail', 'rejected', sp.lightTag, { probeHand: scanHand(), profileHand: profileHand });
      Snd.buzz();
      return finish({ fail: 'Spoof / Screen Replay Detected — the scan showed a screen or a recording, not a live hand (' + sp.reasons.join('; ') + '). Nothing was verified. Present the real hand, live in front of the camera.', spoof: spoofDiagOf(sp) });
    }
    function livenessFailOut(lv) {
      fieldRec(null, null, 'fail', 'rejected', tracker.state().lightTag, { probeHand: scanHand(), profileHand: profileHand });
      Snd.buzz();
      return finish({ fail: lv.verdict === 'static'
        ? 'Liveness check failed: the palm did not move naturally at all — a still photo or a frozen image cannot be used. Nothing was verified. Present the real hand, held live in front of the camera.'
        : 'Liveness check failed: the view changed too abruptly for one held hand. Nothing was verified. Hold one open palm steady in front of the camera.' });
    }
    function verifiedOut() {
      // v51: the impostor-maxima are judged against the winning
      // frame's hand (the scan consensus as fallback) — profiles
      // the hand gate excludes contribute nothing to either max.
      var winHand = win.probeHand || scanHand();
      /* v67: the two impostor maxima are independent — the
         EDCC maximum rides the match worker, the PalmNet
         maximum rides the neural worker — so they now run
         CONCURRENTLY instead of in sequence. The values, the
         v49 margin judgement below and every recorded field
         are exactly the ones the sequential chain produced;
         only the verdict tail's wall-clock cost changes. */
      /* v84 (L1): consume the speculative tail started at the
         latch when it was started for THIS win object with THIS
         hand — the inputs are then provably the ones the cold
         calls below would use, and the awaited values are the
         same promises' values. Otherwise (the collected-set
         path's new win object, or a hand consensus that moved
         after the latch) start cold, exactly as v83 did. */
      var tailP = (specTail && specTail.winRef === win && specTail.hand === winHand)
        ? Promise.all([specTail.edccP, specTail.neuralP])
        : Promise.all([impostorMaxFor(win.rois, winHand), neuralImpostorMaxFor(win.rois, winHand, win.frameIdx)]);
      return tailP.then(function (both) {
        var impMax = both[0], nImpMax = both[1];
        {
          var extras = { neuralScore: typeof win.res.neuralScore === 'number' ? win.res.neuralScore : null, neuralImpostorMax: nImpMax, acceptedBy: win.res.acceptedBy || null, probeHand: winHand, profileHand: profileHand };
          var measured = 'Palmprint similarity ' + (typeof win.res.similarity === 'number' ? win.res.similarity.toFixed(3) : 'n/a') + ' (threshold ' + win.res.threshold + ', 1-snap packed match: the winning frame\'s bit-packed template scored by the 5-shift popcount matcher against ' + person.palmProfile.codes.length + ' enrolled packed templates), passive liveness passed (natural micro-shift across rapid frames), Show & Pay streaming scan.' + neuralMeasuredStr(win.res) + handEvidenceStr(winHand) + ' Scan latency: ' + (Date.now() - t0) + ' ms.' + shiftLogStr(win.res) + ' ' + diagStr();
          if (strictMoney) {
            // v49 margin rule, judged on the accepting system(s)
            // against the impostor-maxima computed just above for
            // this same probe. Field Test Mode still records the
            // PLAIN fused verdict ('pass' / 'verified'); the
            // strict outcome rides the record as extra fields.
            var mc = B.moneyMarginCheck(win.res, impMax, nImpMax);
            extras.strictMoney = true;
            extras.strictPass = mc.pass;
            if (!mc.pass) extras.strictBlock = 'margin';
            fieldRec(win.res.similarity, impMax, 'pass', 'verified', tracker.state().lightTag, extras);
            if (!mc.pass) {
              Snd.buzz();
              measured += ' Money authorisation rule applied: the match was confirmed on ' + moneyGate.verifiedFrames('target') + ' distinct frames but did NOT beat every other enrolled palm by the money margin (EDCC ' + B.MONEY_MARGIN_EDCC + ' / PalmNet ' + B.MONEY_MARGIN_NEURAL + '), so nothing was authorised.';
              return finish({ fail: MONEY_STRICT_FAIL_MSG, measured: measured, strictMoney: { applied: true, pass: false, block: 'margin' }, diag: { edcc: win.res.similarity, neural: typeof win.res.neuralScore === 'number' ? win.res.neuralScore : null, probeHand: winHand, profileHand: profileHand, handGate: false, strictBlock: 'margin' } });
            }
            measured += ' Money authorisation rule applied: the match was confirmed on ' + moneyGate.verifiedFrames('target') + ' distinct frames and beat every other enrolled palm by at least the money margin (EDCC ' + B.MONEY_MARGIN_EDCC + ' / PalmNet ' + B.MONEY_MARGIN_NEURAL + ') — authorised under the strict rule.';
            return finish({ r: win.res, measured: measured, latencyMs: Date.now() - t0, strictMoney: { applied: true, pass: true }, diag: { edcc: typeof win.res.similarity === 'number' ? win.res.similarity : null, neural: typeof win.res.neuralScore === 'number' ? win.res.neuralScore : null, probeHand: winHand, profileHand: profileHand, handGate: false } });
          }
          fieldRec(win.res.similarity, impMax, 'pass', 'verified', tracker.state().lightTag, extras);
          /* v106 (Item 2): the SUCCESS exits carry the winning
             scores as diag, exactly like every failure exit in
             this function already did. Before v106 only failures
             built diag, so every 'Verified' noteScan site (which
             reads out.diag) stored edccScore/palmnetScore = null
             — a Verified record could not prove what it was
             judged by. The scores are the win's own: the EDCC
             similarity and the PalmNet cosine of the accepting
             result. */
          return finish({ r: win.res, measured: measured, latencyMs: Date.now() - t0, diag: { edcc: typeof win.res.similarity === 'number' ? win.res.similarity : null, neural: typeof win.res.neuralScore === 'number' ? win.res.neuralScore : null, probeHand: winHand, profileHand: profileHand, handGate: false } });
        }
      });
    }
    function finalOut(timedOut) {
      var sp = tracker.state();
      // v100: same evidence-base floor as the loop's spoof exit
      // (Chairman's order, 2026-11-30 01:20) — a scan that ends
      // with fewer than four examined frames is judged on its
      // match/liveness evidence, never convicted as a spoof on
      // a two-frame base.
      if (sp.spoof && sp.framesChecked >= 4) return qTrack.fires() ? qualityOut(sp) : spoofOut(sp); // v111: unjudgeable captures refuse on quality, aggregate carried as evidence
      var lv = B.passiveLivenessCheck(poses);
      var liveRois = B.selectPalmprintLiveRois(frames);
      if (!liveRois) { if (qTrack.fires() || qTrack.darkNoHand()) return qualityOut(null); fieldRec(null, null, lv.pass ? 'pass' : 'fail', 'rejected', sp.lightTag, { probeHand: scanHand(), profileHand: profileHand }); return finish({ fail: 'No usable open palm with readable print detail found in the scan. Nothing was verified. Show one open palm to the camera, fingers spread, in good light, and run the scan again. (' + analysed + ' frames scanned, ' + coded + ' produced a readable palm code.' + (lastHint ? ' Last guidance shown: ' + lastHint : '') + (timedOut ? ' No match was found within the ' + Math.round(B.SCAN_TIME_BUDGET_MS / 1000) + '-second scan limit.' : '') + ' ' + diagStr() + ')' }); }
      // v51: the collected-set judgement is judged under the
      // scan's consensus hand — the EDCC call carries it into the
      // gate, and a gated profile is never embedded by PalmNet
      // either (its neural score is forced to "no evidence").
      var probeHand = scanHand();
      var gated = B.handGateBlocks(probeHand, profileHand);
      /* v99 (fast rejection, tail half): the collected-set
         EDCC judgement and the PalmNet score over the same
         ROIs are independent — they now run CONCURRENTLY
         (they ran in sequence before v99), and so do the two
         impostor-top computations below. Every value, and so
         every verdict and record, is exactly the sequential
         chain's; only the verdict tail's wall-clock cost
         changes — the same restructure verifiedOut took in
         v67, applied to the reject tail. */
      var edccSetP = Match.verifyRois(person.palmProfile, liveRois, { exhaustive: fieldExhaustiveOn(), probeHand: probeHand });
      var neuralSetP = gated ? Promise.resolve(null) : neuralScoreForRois(liveRois);
      return Promise.all([edccSetP, neuralSetP]).then(function (bothSet) {
        var res = bothSet[0], nScore = bothSet[1];
        // v47: the exact collected-set judgement is FUSED — the
        // EDCC result at its 0.32 bar OR the PalmNet cosine over
        // the same ROIs at its threshold (null when the neural
        // path has no evidence, which leaves res untouched).
        {
          var fused = B.fusePalmVerifyResults(res, nScore);
          /* v80 Seat 1 fix: the impostor tops are computed only
             on the paths that consume them — every denied
             outcome, including the strict-money frames block
             below. A clean verified outcome pays no impostor
             cost here; verifiedOut computes its own scalar
             maxima, exactly as in v79. */
          var topsNeeded = !(fused.verified && lv.pass) || strictMoney;
          var impTopP = topsNeeded ? impostorTopFor(liveRois, probeHand) : Promise.resolve(null);
          var nImpTopP = topsNeeded ? neuralImpostorTopFor(liveRois, probeHand) : Promise.resolve(null);
          return Promise.all([impTopP, nImpTopP]).then(function (tops) {
            var impTop = tops[0], nImpTop = tops[1];
            var impMax = impTop ? impTop.score : null;
            var nImpMax = nImpTop ? nImpTop.score : null;
              if (fused.verified && lv.pass) {
                if (strictMoney) {
                  // v49: the collected-set judgement matched (the
                  // PLAIN verdict, recorded as such), but a money
                  // authorisation needs the win confirmed on two
                  // distinct STREAMED frames — a set judgement over
                  // the top-3 ROIs is not that evidence, and no
                  // streaming frame verified (win is null here).
                  // The strict rule blocks; nothing is authorised.
                  fieldRec(fused.similarity, impMax, 'pass', 'verified', sp.lightTag, { neuralScore: nScore, neuralImpostorMax: nImpMax, acceptedBy: fused.acceptedBy || null, strictMoney: true, strictPass: false, strictBlock: 'frames', probeHand: probeHand, profileHand: profileHand });
                  Snd.buzz();
                  return finish({ fail: MONEY_STRICT_FAIL_MSG, strictMoney: { applied: true, pass: false, block: 'frames' }, diag: { edcc: fused.similarity, neural: nScore, probeHand: probeHand, profileHand: profileHand, handGate: false, strictBlock: 'frames' } });
                }
                // The collected set matched and liveness passed — the
                // win the streaming rule would have honoured.
                win = { res: fused, rois: liveRois, fast: false };
                return verifiedOut();
              }
              var out = fused;
              if (fused.verified && !lv.pass) {
                // The palm matched but the micro-parallax evidence did
                // not confirm a live hand: denied, reason stated.
                out = { ok: true, verified: false, similarity: fused.similarity, threshold: fused.threshold, neuralScore: fused.neuralScore, neuralThreshold: fused.neuralThreshold, acceptedBy: null, reason: 'The palm matched, but liveness could not be confirmed — no natural micro-movement was observed. Nothing was verified. Present the real hand, held live in front of the camera.' };
                if (fused.shiftLog) out.shiftLog = fused.shiftLog;
              }
              // v51: when the hand gate blocked this profile, the
              // rejection was DECIDED by the exclusion (both
              // systems gated) — the record says so via handGate.
              var rejExtras = { neuralScore: nScore, neuralImpostorMax: nImpMax, acceptedBy: fused.acceptedBy || null, probeHand: probeHand, profileHand: profileHand };
              if (gated) rejExtras.handGate = true;
              fieldRec(fused.similarity, impMax, lv.pass ? 'pass' : 'fail', 'rejected', sp.lightTag, rejExtras);
              // v53: the failure card's diagnosis — built from
              // the very values fieldRec just recorded (the
              // fused similarity, this set's PalmNet score, the
              // same hand evidence), so card and log agree.
              var rejDiag = { edcc: fused.similarity, neural: nScore, probeHand: probeHand, profileHand: profileHand, handGate: gated === true };
              /* v80 (Gap 1): when the fused verdict against the
                 CLAIMED identity failed, the top other-identity
                 matches ride the diagnosis — the sync record
                 built from it carries them as cross-match
                 evidence when they cross the reporting band
                 (biometrics.js decides). A palm that DID match
                 the claimant (the liveness-denied case above)
                 carries none: matching your own profile is not
                 impersonation evidence, whatever else scored. */
              if (!fused.verified) {
                if (impTop) { rejDiag.crossEdccId = impTop.id; rejDiag.crossEdccScore = impTop.score; }
                if (nImpTop) { rejDiag.crossNeuralId = nImpTop.id; rejDiag.crossNeuralScore = nImpTop.score; }
              }
              var measured = 'Palmprint similarity ' + (typeof fused.similarity === 'number' ? fused.similarity.toFixed(3) : 'n/a') + ' (threshold ' + B.PALMPRINT_THRESHOLD + ', 1-snap packed match: ' + liveRois.length + ' live frames\' bit-packed templates scored by the 5-shift popcount matcher against ' + person.palmProfile.codes.length + ' enrolled packed templates), passive liveness ' + lv.verdict + ', Show & Pay streaming scan.' + neuralMeasuredStr(fused) + handEvidenceStr(probeHand) + ' Scan latency: ' + (Date.now() - t0) + ' ms.' + shiftLogStr(fused) + ' Diagnostics: ' + analysed + ' frames scanned, ' + coded + ' with a readable code, best single-frame score ' + (matchState.best !== null ? matchState.best.toFixed(3) : 'n/a') + (bestNeural !== null ? ', best PalmNet cosine ' + bestNeural.toFixed(3) : '') + '.' + (timedOut ? ' No match was found within the ' + Math.round(B.SCAN_TIME_BUDGET_MS / 1000) + '-second scan limit.' : '') + ' ' + diagStr();
              /* v111: a scored non-match read from frames none of
                 which were judgeable is not a judgement of the
                 palm — it ends as a quality refusal, the scores
                 still riding the record through the diag. The
                 liveness-denied case above (fused.verified) is a
                 judgement and is never routed here. */
              if (!fused.verified && qTrack.fires()) return qualityOut(null, rejDiag);
              return finish({ r: out, measured: measured, latencyMs: Date.now() - t0, diag: rejDiag });
            });
          }
      });
    }
    /* Apply one frame's match result, in capture order (v37:
       extracted so the pipelined loop applies results in exactly
       the order frames were captured). A code-less or ROI-less
       frame applies a null score, as before. v45: the win is the
       spec's 1-snap rule — the first frame whose packed match
       verifies is the win; streamMatchUpdate now only tracks the
       best score for the diagnostics text. */
    function applyMatch(res, roi, frameIdx) {
      // v44: fold this frame's matcher stage costs into the scan
      // diagnostics (the sink rides on the result as r.timing).
      if (res && res.timing) {
        stMatch += (res.timing.baseMs || 0) + (res.timing.geoMs || 0) + (res.timing.matchMs || 0);
        stGeo += res.timing.geoMs || 0;
        if (res.timing.geoEncodes > 0) geoFrames++;
      }
      var score = res && typeof res.similarity === 'number' ? res.similarity : null;
      matchState = B.streamMatchUpdate(matchState, score);
      // v47: record the frame's EDCC evidence and take the FUSED
      // decision for the frame (tryWin also honours a neural score
      // that landed earlier; a neural score landing later re-enters
      // tryWin from its own continuation in step()).
      if (typeof frameIdx === 'number') {
        frameEdcc[frameIdx] = res || null;
        if (roi) frameRoiByIdx[frameIdx] = roi;
        tryWin(frameIdx);
      } else if (res && res.verified && !win) {
        win = { res: B.fusePalmVerifyResults(res, null), rois: [roi], fast: false };
      }
    }
    /* Pace grabs to the camera clock (v37): at least ~100 ms of
       stream time between analysed frames, so consecutive poses are
       genuinely different instants — the passive-liveness micro-shift
       signal is read across them — and no instant is analysed twice.
       Analysis slower than the pace (the common case) never waits at
       all. Bounded by the scan deadline so a stalled stream falls
       through to the MAXF/deadline guards instead of hanging.
       v57: the poll also accepts a BACKWARD clock — a replaced
       stream (a manual Front/Back toggle, which restarts the
       camera under a running scan) restarts currentTime near
       zero, and before v57 the loop then waited for the new
       clock to climb back to the old stream's timestamp,
       stalling the scan for exactly that long (bounded only by
       the deadline). The mid-scan camera swap always reset
       lastGrabT by hand; a manual switch has no handle on this
       closure, so the poll itself now treats a backward clock
       as a fresh frame. The same line lives in all three stream
       loops (enrol, verify, identify). */
    function waitFreshFrame() {
      if (lastGrabT < 0) return Promise.resolve();
      var target = lastGrabT + 0.1;
      function poll() {
        if (video.currentTime >= target || video.currentTime < lastGrabT - 0.05 || Date.now() > deadline) return Promise.resolve();
        return waitMs(8).then(poll);
      }
      return poll();
    }
    /* One continuous step (v37): grab one fresh frame, analyse it,
       feed every gate in the same order the burst chain did, drain
       the PREVIOUS frame's worker match (it ran while this frame was
       being analysed) so scores apply in capture order, then start
       this frame's match and return — the win is honoured by loop()
       the moment the deciding score lands, not a burst later. */
    function step() {
      return waitFreshFrame().then(function () {
        if (!frameCanvas) frameCanvas = document.createElement('canvas');
        var frame = grabVideoFrameInto(video, frameCanvas);
        if (!frame) return waitMs(60); // stream not producing frames yet
        lastGrabT = video.currentTime;
        return analysePalmFrame(frame).then(function (r) {
          analysed++;
          if (r.detFailed) { detFails++; detTotal++; } else detFails = 0;
          if (r.pose) { handFrames++; Research.tapFrame(frame); }
          stLm += r.lmMs || 0; stEnc += r.encMs || 0;
          // Every analysed frame is SAMPLED for the spoof evidence,
          // carrying its landmarks so the v36 grid gate reads the
          // palm region only.
          // v69: the tracker itself now refuses handless frames
          // (see makeSpoofTracker) — a frame with no hand read
          // carries no spoof evidence.
          // v39: the frame's own sample verdict is also recorded
          // against its frame index for the fast-win pair check.
          // v100 (Chairman's order, 2026-11-30 01:20 — his genuine
          // hand convicted as spoofing at wallet entry): only
          // COMPLETE frames are RECORDED into the tracker's
          // aggregate — the same frames the matcher itself trusts
          // (the v53 full-hand rule below scores only
          // frameComplete frames). Before v100 an incomplete,
          // still-positioning frame — hand entering, cropped,
          // hull unstable, the downscaled frame mostly background
          // — carried full conviction weight while the matcher
          // refused to score it, so a genuine scan could be
          // convicted on frames never eligible to match. An
          // incomplete frame is still sampled (its per-frame
          // verdict, brightness and glare feed frameSpoof and the
          // session signals exactly as before); it simply cannot
          // convict. A screen replay presents a complete palm
          // image, so its frames are recorded and flagged exactly
          // as before — the frames that can convict are now
          // precisely the frames that could verify.
          var sample = r.frameComplete === true ? tracker.add(frame, r.lm) : spoofSample(frame, r.lm);
          frames.push(r);
          qTrack.note(r); // v111: this frame's capture quality joins the scan's evidence
          var focusHold = focusSettle.hold(r, Date.now()); // P3c: a soft opening frame is held from matching while AF settles; it still fed every tracker above
          if (focusHold && !focusNudged) { focusNudged = true; try { Cam.refocus(); } catch (e) {} }
          frameSpoof.push(sample ? !!sample.spoof : null);
          var myIdx = frames.length - 1;
          if (typeof r.openness === 'number') lastHint = r.framing || null;
          lastFrameIssue = r.frameIssue || null;
          // v43: publish the frame's quality signals — the scan
          // session reads stability from the pose, the guidance
          // pill from the rest. Guidance only; no gate reads these.
          lastOpen = typeof r.openness === 'number' ? r.openness : null;
          lastSharp = typeof r.sharpness === 'number' ? r.sharpness : null;
          /* v111: the guidance light reading is the RAW frame
             mean (r.frameMean), not the spoof sample's — the
             sample is taken from the conditioned frame, whose
             lifted mean would report a dark room as good light
             (the rig's L6 card showed exactly that). Guidance
             only: the spoof tracker's own lightTag still reads
             its samples, untouched. */
          lastSampleB = typeof r.frameMean === 'number' ? r.frameMean : (sample && typeof sample.meanBrightness === 'number' ? sample.meanBrightness : null);
          lastGlare = sample && typeof sample.glare === 'number' ? sample.glare : null;
          if (control && control.onFrame) {
            try { control.onFrame({ hasHand: typeof r.openness === 'number', pose: r.pose || null, openness: lastOpen, framing: lastHint, sharpness: lastSharp, meanLuma: lastSampleB, palmMean: r.quality && typeof r.quality.palmMean === 'number' ? r.quality.palmMean : null, palmStd: r.quality && typeof r.quality.palmStd === 'number' ? r.quality.palmStd : null, glareFrac: lastGlare, frameComplete: r.frameComplete === true, frameIssue: r.frameIssue || null }); } catch (e) {}
          }
          if (r.pose) { poses.push(r.pose); if (poses.length > 6) poses.shift(); }
          var sane = !!(r.code && B.palmprintCodeSane(r.code));
          if (sane) coded++;
          if (sane && !locked) { locked = true; Snd.tick(); }
          var prev = prevMatch; prevMatch = null;
          var drained = prev
            ? prev.promise.then(function (res) { applyMatch(res, prev.roi, prev.frameIdx); })
            : Promise.resolve();
          return drained.then(function () {
            // v53 FULL-HAND FRAME RULE: an incomplete frame
            // (cropped fingertips / too close) is never matched
            // or embedded — it falls into the else below and
            // applies a null score, exactly like a code-less
            // frame. It still fed the spoof tracker, the poses
            // and the guidance above: liveness and coaching read
            // every frame, matching reads only whole palms.
            if (sane && r.roi && r.frameComplete && !focusHold) {
              // v45: the frame's 96x96 patch is the probe — the
              // worker encodes it once (plus its mirror twin),
              // packs it, and the 5-shift popcount matcher judges
              // it against the enrolled packed templates. The call
              // overlaps the NEXT frame's analysis instead of
              // blocking this frame's step (v37 pipelining, kept).
              prevMatch = { roi: r.roi, frameIdx: myIdx, promise: Match.verifyRois(person.palmProfile, [r.roi], { fast: true, exhaustive: fieldExhaustiveOn(), probeHand: r.hand }) };
              // v47: the same patch is ALSO embedded by PalmNet,
              // off-thread and unpipelined — the score lands in
              // frameNeural whenever it lands and tryWin re-takes
              // this frame's fused decision with it. It never
              // delays the EDCC pipeline above.
              // v51: a frame whose hand is known and differs from
              // this profile's recorded hand is never embedded —
              // the frame's neural slot is settled null at once
              // (the twin-scope for PalmNet: the embedPair mirror
              // only ever scores same-hand or unknown-hand
              // comparisons).
              if (neuralBanked) {
                frameRoiByIdx[myIdx] = r.roi;
                if (B.handGateBlocks(r.hand, profileHand)) {
                  frameNeural[myIdx] = null;
                } else {
                  var pairPromise = PalmNet.embedPair(r.roi);
                  framePairPromiseByIdx[myIdx] = pairPromise; // v84 (L3): the in-flight pass itself, awaited by the verdict tail instead of a duplicate embed (see neuralImpostorMaxFor)
                  pairPromise.then(function (pair) {
                    framePairByIdx[myIdx] = pair || null; // v82: kept for the verdict tail's reuse (see neuralImpostorMaxFor)
                    var s = pair ? B.palmnetScoreEmbeddings(neuralBanked, pair) : null;
                    frameNeural[myIdx] = s;
                    if (s !== null && (bestNeural === null || s > bestNeural)) bestNeural = s;
                    tryWin(myIdx);
                  });
                }
              }
            } else {
              applyMatch(null, null, myIdx);
            }
          });
        });
      });
    }
    function loop() {
      // v43: the owning view went away (navigation, Next Customer
      // re-arm, wallet close) — end silently with no verdict, no
      // log, no field record.
      if (control && control.cancelled) return finish({ stopped: true, fail: 'Scan stopped.' });
      // v69: detector failure is judged FIRST — before the spoof
      // and liveness exits below. Before v69 this check sat at
      // the bottom of the loop, after both: a detector that
      // could not run produced handless frames, those frames'
      // whole-frame evidence (and the plain passage of the
      // frame cap) could end the scan as a spoof, a liveness
      // failure or a no-usable-palm verdict, and the accurate
      // state — the detector never ran — was overwritten by
      // whichever later check fired first. Three consecutive
      // detector failures are the v67 rule; what changed is
      // only that no other verdict may outrank it.
      if (detFails >= 3) {
        return finish({ fail: DETECTOR_FAIL_MSG + ' Nothing was verified.', detectorFailed: true, diag: { edcc: null, neural: null, probeHand: null, profileHand: profileHand, handGate: false } });
      }
      var sp = tracker.state();
      /* v100 (Chairman's order, 2026-11-30 01:20): the spoof EXIT
         additionally needs an evidence base — at least four
         examined frames — before it may end the scan. Before
         v100 the aggregate (flagged >= max(2, ceil(checked/2)))
         could convict on the first two examined frames, the
         least representative frames of the scan, while a win
         already demanded three. The aggregation rule itself is
         unchanged and the win check below keeps its !sp.spoof
         guard, so a scan the tracker is convicting is never
         honoured while the base builds; a screen replay flags
         essentially every frame and still convicts on the
         fourth examined frame. */
      /* v111: a conviction built entirely on frames too dark to
         judge is a capture failure, not a spoof verdict — the
         quality gate intercepts it (the aggregate still rides
         the outcome as evidence). */
      if (sp.spoof && sp.framesChecked >= 4) return qTrack.fires() ? qualityOut(sp) : spoofOut(sp);
      var lv = B.passiveLivenessCheck(poses);
      // A match may not be honoured until the spoof gate has examined
      // at least three frames. A 1-snap match can complete inside
      // the first frames, before the tracker's aggregation rule (at
      // least two flagged frames) can ever fire - found by the E2E
      // replay leg, 2026-11-20: a screen replay of the enrolled palm
      // was VERIFIED at 0.445 while every replay frame, checked
      // directly against the detector, trips it. The detector was
      // right; the win simply outran the gate. The aggregate
      // rejection above also runs first: if the tracker has
      // convicted the scan on the frames examined so far, no win
      // is honoured.
      if (win && lv.pass && !sp.spoof && sp.framesChecked >= 3 && (!strictMoney || moneyGate.confirmed('target'))) return verifiedOut();
      if (win && lv.pass && statusEl) setStatus('Palm matched — confirming this is a live hand, not a screen…');
      // v49: in a money scan, a latched win that still lacks its
      // second confirming frame says so — the scan keeps running
      // and the palm simply stays in view a moment longer.
      if (strictMoney && win && lv.pass && sp.framesChecked >= 3 && statusEl) setStatus('Palm matched — money authorisation needs the match confirmed on a second frame. Keep the palm there…');
      // v37: the burst-era "two bursts" static guard is the same
      // evidence in continuous terms — six analysed frames.
      // v69: the six frames must be frames a hand was READ on
      // (handFrames — poses exist only on hand frames). Before
      // v69 the counter was analysed frames, handless ones
      // included, so positioning frames burned the guard's
      // budget while contributing no pose evidence at all.
      if (lv.verdict === 'static' && handFrames >= 6) return livenessFailOut(lv);
      if (lv.verdict === 'erratic') return livenessFailOut(lv);
      /* v99 (FAST REJECTION — the Chairman's order, 2026-11-30
         00:26: "the wrong one must also be rejected fast"): an
         unknown palm no longer grinds the full 24-frame budget.
         When ten frames have produced readable codes and every
         one scored NOWHERE NEAR either bar (best EDCC under
         0.20 against the 0.32 bar; best PalmNet cosine under
         0.40 against the 0.5895 bar, wherever the neural path
         can speak at all), the evidence is conclusive by the
         Chairman's criterion and the scan ends through
         finalOut — the canonical collected-set judgement over
         the frames already analysed, yielding exactly the
         verdict, record and diagnosis the full grind yields
         from this evidence. No check is skipped and no bar
         moves: what is skipped is only the remaining frames.
         A latched win blocks the exit (!win), so the strict
         money two-frame rule and every matched path run
         exactly as before; an unmatched money scan's honest
         verdict is the plain reject either way. Field Test
         Mode's exhaustive judgement disables the exit. */
      if (!win && !fieldExhaustiveOn() && coded >= 10 && matchState.best !== null && matchState.best < 0.20 &&
          (neuralBanked === null || PalmNet.state !== 'ready' || (bestNeural !== null && bestNeural < 0.40))) {
        return finalOut(false);
      }
      // v69: the frame cap counts frames the detector actually
      // judged (analysed minus detector-failed) — a detector
      // warm-up stretch at the top of a scan no longer spends
      // the matching budget. The wall-clock deadline is
      // unchanged and still bounds every scan.
      if (analysed - detTotal >= MAXF || Date.now() > deadline) {
        // A match from the last analysed frame may still be in the
        // worker: its score belongs to the record (the best-score
        // diagnostics, the finalOut set), so drain it before any
        // cap outcome — the burst chain applied every match before
        // loop() ever saw the caps.
        if (prevMatch) {
          var prev = prevMatch; prevMatch = null;
          return prev.promise.then(function (res) { applyMatch(res, prev.roi, prev.frameIdx); return loop(); });
        }
        if (strictMoney && win && lv.pass) {
          // v49: the palm matched and liveness passed (the PLAIN
          // verdict, recorded as such), but the win never reached
          // two distinct verified frames before the cap — a money
          // authorisation needs that confirmation. Strict block,
          // not a liveness failure: the message says which.
          fieldRec(win.res.similarity, null, 'pass', 'verified', sp.lightTag, { neuralScore: typeof win.res.neuralScore === 'number' ? win.res.neuralScore : null, neuralImpostorMax: null, acceptedBy: win.res.acceptedBy || null, strictMoney: true, strictPass: false, strictBlock: 'frames', probeHand: scanHand(), profileHand: profileHand });
          Snd.buzz();
          return finish({ fail: MONEY_STRICT_FAIL_MSG, strictMoney: { applied: true, pass: false, block: 'frames' }, diag: { edcc: win.res.similarity, neural: typeof win.res.neuralScore === 'number' ? win.res.neuralScore : null, probeHand: scanHand(), profileHand: profileHand, handGate: false, strictBlock: 'frames' } });
        }
        if (win) {
          fieldRec(win.res.similarity, null, 'fail', 'rejected', sp.lightTag, { neuralScore: typeof win.res.neuralScore === 'number' ? win.res.neuralScore : null, neuralImpostorMax: null, acceptedBy: win.res.acceptedBy || null, probeHand: scanHand(), profileHand: profileHand });
          Snd.buzz();
          return finish({ fail: 'Liveness could not be confirmed: the palm matched, but no natural micro-movement was observed. Nothing was verified. Present the real hand, held live — do not use a photo or a recording.', diag: { edcc: win.res.similarity, neural: typeof win.res.neuralScore === 'number' ? win.res.neuralScore : null, probeHand: scanHand(), profileHand: profileHand, handGate: false } });
        }
        return finalOut(Date.now() > deadline);
      }
      // v67 (Chairman's order, 2026-11-26): the v37 auto camera
      // swap is DELETED — the camera never changes on its own
      // during or between scans; the facing the user chose
      // stays until the user taps the manual switch. A handless
      // stretch simply keeps the guidance coming on this
      // camera. A detector that cannot run ends the scan with
      // the honest detector message, never a "no hand" verdict
      // (v69: that judgement now sits at the TOP of this loop,
      // before the spoof and liveness exits — see there).
      if (statusEl) {
        var seenHandNow = frames.some(function (x) { return typeof x.openness === 'number'; });
        // v43: the live guidance pill — one concise line mapped
        // from the quality signals this frame already produced.
        var guide = B.palmGuidance({ hasHand: seenHandNow, framing: lastHint, frameIssue: lastFrameIssue, openness: lastOpen, meanLuma: lastSampleB, glareFrac: lastGlare, sharpness: lastSharp, stable: false, facing: liveFacingMode() });
        /* v98 (Chairman's order, 2026-11-29): the no-hand
           "show an open hand" line is not written into the
           camera block — the block shows the scanning state
           instead. palmGuidance itself (frozen engine) is
           unchanged; only this display mapping is new. The
           framing/light guidance still shows, as before. */
        setStatus(guide === 'Show an open hand to the camera' ? 'Show & Pay scanning…' : (guide || (seenHandNow ? 'Hand detected — hold steady.' : 'Show & Pay scanning…')));
      }
      return step().then(loop);
    }
    var streamDone = loop();
    streamDone.then(clearScanLive, clearScanLive); // v98
    return streamDone;
  }

  /* Wallet identification (v42; v45 match rule): WHO is this
     palm? The same streaming gates as Show & Pay — the coherence
     spoof tracker, passive liveness on the streamed poses, MAXF
     and the deadline — but each frame's probe is scored against
     EVERY enrolled profile in one multi-profile call. The match
     rule is the spec's 1-snap rule, identical to the 1:1 stream:
     the first candidate whose packed match verifies on a frame
     is the identified person (each candidate's streamMatchUpdate
     state is still kept for the best-score diagnostics). This is
     not a second, weaker scan path: the frame-level gates are
     shared evidence, the per-candidate match rule is identical,
     and a scan matching no enrolled palm identifies nobody. Used
     by the demo wallet (open wallet, find a send receiver). */
  function streamIdentifyPalm(video, statusEl, people, swapCamera, control, opts) {
    var focusSettle = makeFocusSettle(Date.now()); // P3c: soft-first-frames settle (see the P3c block)
    var focusNudged = false;
    var t0 = Date.now();
    var candidates = (people || []).filter(function (p) { return B.palmprintProfileSane(p.palmProfile); });
    if (!candidates.length) {
      return Promise.resolve({ fail: 'No palm is registered on this device yet — register a palm first. Registration issues the Biom ID and creates the wallet.' });
    }
    var tracker = makeSpoofTracker();
    var qTrack = makeQualityTracker(); // v111: this scan's capture-quality evidence (see the v111 block)
    var frames = [];
    var poses = [];
    var frameSpoof = [];
    var states = {};
    var appliedBy = {};
    candidates.forEach(function (p) { states[p.id] = { streak: 0, best: null }; appliedBy[p.id] = []; });
    var win = null; // { person, res, fast }
    // v49 built this stream's opts.strictMoney for wallet open:
    // the identification must ALSO satisfy the strict rule before
    // loop() honours it — the same candidate's fused win on two
    // distinct analysed frames (moneyGate, one key per candidate)
    // and, on the confirming frame, the margin over every other
    // candidate's same-frame score (judged in tryWinIdentify,
    // where that frame's per-candidate results are in hand); a
    // margin failure is terminal for the scan (strictFail).
    // v50 (the Chairman's correction, 2026-11-24): wallet open is
    // a login, not a money movement, so NO caller passes the
    // option any more — the strict rule lives only on the three
    // money-moving verify authorisations. The machinery stays in
    // place, unused by this stream, rather than being ripped out
    // of a shipped stream; with the option absent every path
    // below is exactly the plain v48 identification.
    var strictMoney = !!(opts && opts.strictMoney);
    var moneyGate = B.createMoneyScanGate();
    var strictFail = null; // { block: 'margin' }
    var analysed = 0, locked = false, detFails = 0;
    var handFrames = 0; // v73 (Seat 3 F4): frames a hand was READ on (poses exist only on hand frames) — the static-liveness counter, mirroring the verify stream // v67: no swapped state — the camera never swaps; detFails = this stream's own consecutive detector failures
    var lastHint = null, coded = 0;
    // v43: the latest frame's quality signals, feeding the live
    // guidance pill (B.palmGuidance) and the caller's scan session.
    var lastOpen = null, lastSampleB = null, lastGlare = null, lastSharp = null;
    // v53: the latest frame's completeness issue, feeding the
    // guidance pill alongside the framing hint.
    var lastFrameIssue = null;
    // v44: same wall-clock budget as the verify stream (MAXF is
    // the backstop), and the same per-stage diagnostics sinks.
    var MAXF = 24, deadline = t0 + B.SCAN_TIME_BUDGET_MS;
    var stLm = 0, stEnc = 0, stMatch = 0, stGeo = 0, geoFrames = 0;
    function diagStr() {
      var wall = Date.now() - t0;
      var n = Math.max(1, analysed);
      var s = 'Scan timing: ' + analysed + ' frames analysed in ' + wall + ' ms (' + (analysed / Math.max(1, wall) * 1000).toFixed(1) + ' frames/s); per frame — landmarks ' + Math.round(stLm / n) + ' ms, palm code ' + Math.round(stEnc / n) + ' ms, matching ' + Math.round(stMatch / n) + ' ms';
      if (geoFrames) s += ' (extra variant encodes ' + Math.round(stGeo) + ' ms in total, on ' + geoFrames + ' of ' + analysed + ' frames)';
      return s + '.' + neuralDiagSuffix();
    }
    var frameCanvas = null;
    var lastGrabT = -1;
    var prevMatch = null;
    // v50: status text is written only when it changes (same
    // discipline as the 1:1 stream — identical re-writes still
    // replace the text node and invalidate layout every frame).
    var shownStatus = null;
    function setStatus(txt) { if (statusEl && txt !== shownStatus) { shownStatus = txt; statusEl.textContent = txt; } }

    /* v47 PalmNet fusion state (same discipline as the 1:1
       stream): each frame's probe is embedded ONCE off-thread and
       scored against every candidate's banked embeddings in pure
       JS; the per-candidate decision is the fused one. Candidates
       without a bank simply have no neural evidence. */
    var banksById = {};
    var anyNeuralBank = false;
    candidates.forEach(function (p) {
      var bank = B.palmnetProfileEmbeddings(p.palmProfile);
      if (bank) { banksById[p.id] = bank; anyNeuralBank = true; }
    });
    var frameResults = {};       // frameIdx -> per-candidate EDCC results array
    var frameNeuralScores = {};  // frameIdx -> { personId: cosine|null } (absent = pending)
    function tryWinIdentify(frameIdx) {
      if (win || strictFail) return;
      var results = frameResults[frameIdx];
      if (!results) return;
      var scores = frameNeuralScores[frameIdx] || null;
      for (var i = 0; i < candidates.length; i++) {
        var p = candidates[i];
        var fused = B.fusePalmVerifyResults(results[i] || null, scores ? scores[p.id] : null);
        if (!fused.verified) continue;
        if (!strictMoney) { win = { person: p, res: fused, fast: false, frameIdx: frameIdx }; return; }
        // v49 strict: record this frame for this candidate; only
        // the SECOND distinct verified frame can confirm, and on
        // that frame the margin is judged against the other
        // candidates' scores from the SAME frame (one shared
        // probe — the exact impostor comparison the rule names).
        moneyGate.noteVerified(p.id, frameIdx);
        if (!moneyGate.confirmed(p.id)) continue;
        var edccOthers = null, neuralOthers = null;
        for (var j = 0; j < candidates.length; j++) {
          if (j === i) continue;
          var rj = results[j];
          if (rj && typeof rj.similarity === 'number' && (edccOthers === null || rj.similarity > edccOthers)) edccOthers = rj.similarity;
          var ns = scores ? scores[candidates[j].id] : null;
          if (typeof ns === 'number' && (neuralOthers === null || ns > neuralOthers)) neuralOthers = ns;
        }
        var mc = B.moneyMarginCheck(fused, edccOthers, neuralOthers);
        if (mc.pass) win = { person: p, res: fused, fast: false, strictMargin: mc, frameIdx: frameIdx };
        else strictFail = { block: 'margin' };
        return;
      }
    }
    function neuralScoresForRois(rois, probeHand) {
      if (!anyNeuralBank || !rois || !rois.length) return Promise.resolve(null);
      return Promise.all(rois.map(function (roi) { return PalmNet.embedPair(roi); })).then(function (pairs) {
        var probes = [];
        pairs.forEach(function (pr) { if (pr) pr.forEach(function (e) { if (e) probes.push(e); }); });
        if (!probes.length) return null;
        var out = {};
        candidates.forEach(function (p) {
          // v51: a candidate the hand gate excludes is not
          // scored at all — its entry stays absent, which the
          // fusion reads as "no neural evidence".
          if (banksById[p.id] && !B.handGateBlocks(probeHand, B.palmProfileHand(p.palmProfile))) out[p.id] = B.palmnetScoreEmbeddings(banksById[p.id], probes);
        });
        return out;
      }).catch(function () { return null; });
    }
    function neuralMeasuredStrId(res) {
      if (res && typeof res.neuralScore === 'number') {
        var by = res.acceptedBy === 'both' ? 'EDCC and PalmNet' : (res.acceptedBy === 'palmnet' ? 'PalmNet' : 'EDCC');
        return ' PalmNet cosine ' + res.neuralScore.toFixed(3) + ' (threshold ' + B.PALMNET_THRESHOLD + '); accepted by ' + by + '.';
      }
      if (!anyNeuralBank) return ' PalmNet: no neural embeddings banked on this device — EDCC only.';
      var note = PalmNet.statusNote();
      return ' PalmNet: no neural score this scan' + (note ? ' — ' + note : '') + '.';
    }
    function neuralDiagSuffix() {
      if (!anyNeuralBank) return '';
      if (PalmNet.state === 'ready') return ' PalmNet neural matching active (threshold ' + B.PALMNET_THRESHOLD + ').';
      return ' ' + PalmNet.statusNote();
    }

    /* v111: the quality refusal — as in the verify stream, a
       capture too poor to judge (four or more open-palm frames
       read, not one judgeable) ends here instead of as a
       verdict. This stream notes its own spoof records, so the
       refusal notes its own too — as 'Denied — Poor Light',
       carrying the quality summary and any spoof aggregate as
       evidence. The outcome is marked qualityNoted so the
       caller's failure rendering does not note it twice. */
    function qualityOut(sp, diagIn) {
      scanTimerStop('w'); // v74 (Seat 1 fix): freeze at the verdict determination, before the record stamps
      var qs = qTrack.state(); // P3c: as in the verify stream, the blur case carries its own honest wording and record
      Sync.noteScan({ kind: 'identify', profileName: '', biomId: '', result: qs.blurOnly ? 'Denied — Too Blurred' : 'Denied — Poor Light', quality: qualitySummaryOf(qs), spoof: sp ? spoofDiagOf(sp) : null });
      Snd.buzz();
      return { fail: qs.blurOnly ? QUALITY_BLUR_MSG : QUALITY_FAIL_MSG, qualityRefusal: true, blurRefusal: !!qs.blurOnly, qualityNoted: true, quality: qualitySummaryOf(qs), spoof: sp ? spoofDiagOf(sp) : null, diag: diagIn || null, latencyMs: Date.now() - t0 };
    }
    function spoofOut(sp) {
      DB.put('logs', { ts: Date.now(), personId: '', personName: '(wallet scan)', store: '', method: 'palm', measured: 'Spoof score ' + sp.score.toFixed(2) + ' - ' + sp.reasons.join('; '), result: 'Spoof / Screen Replay Detected' });
      scanTimerStop('w'); // v74 (Seat 1 fix): freeze at the verdict determination, before the record stamps
      Sync.noteScan({ kind: 'identify', profileName: '', biomId: '', result: 'Spoof / Screen Replay Detected', spoof: spoofDiagOf(sp) });
      Snd.buzz();
      return { fail: 'Spoof / Screen Replay Detected — the scan showed a screen or a recording, not a live hand (' + sp.reasons.join('; ') + '). Nothing was verified. Present the real hand, live in front of the camera.', spoof: spoofDiagOf(sp) };
    }
    function livenessFailOut(lv) {
      Snd.buzz();
      return { fail: lv.verdict === 'static'
        ? 'Liveness check failed: the palm did not move naturally at all — a still photo or a frozen image cannot be used. Nothing was verified. Present the real hand, held live in front of the camera.'
        : 'Liveness check failed: the view changed too abruptly for one held hand. Nothing was verified. Hold one open palm steady in front of the camera.' };
    }
    function identifiedOut() {
      // v51: the measured string states the hand evidence — the
      // winning frame's hand and the identified profile's hand.
      var winHand = (typeof win.frameIdx === 'number' && frames[win.frameIdx]) ? frames[win.frameIdx].hand : null;
      var winnerHand = B.palmProfileHand(win.person.palmProfile);
      var handStrId = '';
      if (winHand && winnerHand) handStrId = ' Probe hand: ' + winHand + '; identified profile hand: ' + winnerHand + '.';
      else if (winHand) handStrId = ' Probe hand: ' + winHand + '; identified profile hand not recorded (pre-v51 enrolment).';
      else if (winnerHand) handStrId = ' Probe hand could not be determined; identified profile hand: ' + winnerHand + ' — no hand exclusion applied.';
      var measured = 'Palmprint similarity ' + (typeof win.res.similarity === 'number' ? win.res.similarity.toFixed(3) : 'n/a') + ' (threshold ' + win.res.threshold + ', 1-snap packed match: the winning frame\'s bit-packed template scored by the 5-shift popcount matcher against ' + win.person.palmProfile.codes.length + ' enrolled packed templates), passive liveness passed (natural micro-shift across rapid frames), wallet identification scan (1:N over ' + candidates.length + ' enrolled palms).' + neuralMeasuredStrId(win.res) + handStrId + ' Scan latency: ' + (Date.now() - t0) + ' ms.' + shiftLogStr(win.res) + ' ' + diagStr();
      if (strictMoney) {
        measured += ' Money authorisation rule applied: the match was confirmed on ' + moneyGate.verifiedFrames(win.person.id) + ' distinct frames and beat every other enrolled palm by at least the money margin (EDCC ' + B.MONEY_MARGIN_EDCC + ' / PalmNet ' + B.MONEY_MARGIN_NEURAL + ') — authorised under the strict rule.';
        return { person: win.person, r: win.res, measured: measured, latencyMs: Date.now() - t0, strictMoney: { applied: true, pass: true } };
      }
      return { person: win.person, r: win.res, measured: measured, latencyMs: Date.now() - t0 };
    }
    function finalOut(timedOut) {
      var sp = tracker.state();
      if (sp.spoof) return qTrack.fires() ? qualityOut(sp) : spoofOut(sp); // v111: unjudgeable captures refuse on quality, aggregate carried as evidence
      var lv = B.passiveLivenessCheck(poses);
      var liveRois = B.selectPalmprintLiveRois(frames);
      if (!liveRois) {
        if (qTrack.fires() || qTrack.darkNoHand()) return qualityOut(null);
        return { fail: 'No usable open palm with readable print detail found in the scan. Nothing was verified. Show one open palm to the camera, fingers spread, in good light, and run the scan again. (' + analysed + ' frames scanned, ' + coded + ' produced a readable palm code.' + (lastHint ? ' Last guidance shown: ' + lastHint : '') + (timedOut ? ' No match was found within the ' + Math.round(B.SCAN_TIME_BUDGET_MS / 1000) + '-second scan limit.' : '') + ' ' + diagStr() + ')' };
      }
      // v51: the collected-set judgement runs under the scan's
      // consensus hand — the EDCC composition gates per profile,
      // and gated candidates are not PalmNet-scored either.
      // v53: the consensus reads only COMPLETE frames' hands —
      // a cropped close-up's chirality is the misread the frame
      // rule keeps out of the gate.
      var probeHand = B.palmConsensusHand(frames.filter(function (f) { return f.frameComplete === true; }).map(function (f) { return f.hand; }));
      /* v99 (fast rejection, tail half): the multi-profile EDCC
         judgement and the PalmNet scores over the same ROIs are
         independent — run them concurrently (sequential before
         v99). Every value is the sequential chain's. */
      var edccMultiP = Match.verifyRoisMulti(candidates.map(function (p) { return p.palmProfile; }), liveRois, { exhaustive: fieldExhaustiveOn(), probeHand: probeHand });
      var neuralMultiP = neuralScoresForRois(liveRois, probeHand);
      return Promise.all([edccMultiP, neuralMultiP]).then(function (bothMulti) {
        var results = bothMulti[0], scoresById = bothMulti[1];
        // v47: fuse each candidate's exact result with its PalmNet
        // cosine over the same ROIs. A candidate verified by
        // EITHER system at its own bar wins over the EDCC-best
        // also-ran; with no neural evidence the fused list is the
        // EDCC list and the choice below is the v46 choice.
        {
          var fusedList = (results || []).map(function (ro, i) {
            return B.fusePalmVerifyResults(ro, scoresById ? scoresById[candidates[i].id] : null);
          });
          var best = null, bestPerson = null;
          fusedList.forEach(function (ro, i) {
            if (ro && typeof ro.similarity === 'number' && (best === null || ro.similarity > best.similarity)) { best = ro; bestPerson = candidates[i]; }
          });
          var bestVerified = null, bestVerifiedPerson = null;
          fusedList.forEach(function (ro, i) {
            if (ro && ro.verified && (bestVerified === null || (typeof ro.similarity === 'number' ? ro.similarity : 0) > (typeof bestVerified.similarity === 'number' ? bestVerified.similarity : 0))) { bestVerified = ro; bestVerifiedPerson = candidates[i]; }
          });
          if (bestVerified && lv.pass) {
            if (strictMoney) {
              // v49: the collected-set judgement matched, but a
              // money authorisation needs one candidate's win
              // confirmed on two distinct STREAMED frames — the
              // set judgement is not that evidence. Strict block;
              // nothing is opened.
              Snd.buzz();
              return { fail: MONEY_STRICT_FAIL_MSG, strictMoney: { applied: true, pass: false, block: 'frames' } };
            }
            win = { person: bestVerifiedPerson, res: bestVerified, fast: false };
            return identifiedOut();
          }
          if (bestVerified && !lv.pass) {
            return { fail: 'That palm matched ' + bestVerifiedPerson.name + ', but liveness could not be confirmed — no natural micro-movement was observed. Nothing was opened. Present the real hand, held live in front of the camera.' };
          }
          // v51: when the hand gate excluded candidates, the
          // no-match copy says so briefly and factually — the
          // scanned hand is the other hand of the excluded
          // profiles, and the other hand is a different identity.
          var excludedCount = probeHand ? candidates.filter(function (p) { return B.handGateBlocks(probeHand, B.palmProfileHand(p.palmProfile)); }).length : 0;
          var handNote = excludedCount ? ' The scanned palm is the ' + probeHand + ' hand; ' + excludedCount + ' enrolled profile' + (excludedCount === 1 ? '' : 's') + ' recorded the other hand and ' + (excludedCount === 1 ? 'was' : 'were') + ' excluded.' : (probeHand ? ' Probe hand: ' + probeHand + '.' : '');
          // v53: the structured diagnosis for the failure card —
          // the same best score the sentence above reports, the
          // best PalmNet cosine across candidates, and the same
          // hand evidence, so the panel and this record agree.
          var bestNeuralAny = null, bestNeuralPerson = null;
          fusedList.forEach(function (ro, i) { if (ro && typeof ro.neuralScore === 'number' && (bestNeuralAny === null || ro.neuralScore > bestNeuralAny)) { bestNeuralAny = ro.neuralScore; bestNeuralPerson = candidates[i]; } });
          var nomatchOut = { fail: 'This palm did not match any registered palm on this device, so nothing was opened and no one was identified. (' + analysed + ' frames scanned, ' + coded + ' with a readable code, best score ' + (best && typeof best.similarity === 'number' ? best.similarity.toFixed(3) : 'n/a') + ' against any enrolled palm.' + neuralMeasuredStrId(best) + handNote + (timedOut ? ' No match was found within the ' + Math.round(B.SCAN_TIME_BUDGET_MS / 1000) + '-second scan limit.' : '') + ' ' + diagStr() + ')',
            /* v80 (Gap 1): the per-system argmax rides the
               diagnosis as cross-match evidence — in a 1:N scan
               every candidate is an "other" identity, so the
               best-scoring candidate of a DENIED identification
               is exactly the cross-match the server counts. The
               sync record's builder applies the reporting band;
               hand-gated candidates carry null scores here and
               so can never be named. */
            diag: { edcc: best && typeof best.similarity === 'number' ? best.similarity : null, neural: bestNeuralAny, probeHand: probeHand, profileHand: null, handGate: excludedCount > 0, excludedCount: excludedCount,
              crossEdccId: bestPerson ? bestPerson.id : null, crossEdccScore: best && typeof best.similarity === 'number' ? best.similarity : null,
              crossNeuralId: bestNeuralPerson ? bestNeuralPerson.id : null, crossNeuralScore: bestNeuralAny } };
          /* v111: a non-match read from frames none of which
             were judgeable is a capture failure, not a judgement
             of the palm — it ends as a quality refusal, the
             scores still riding the record through the diag. */
          if (qTrack.fires()) return qualityOut(null, nomatchOut.diag);
          return nomatchOut;
        }
      });
    }
    function pushApplied(p, score, frameIdx) {
      var entry = {
        matched: typeof score === 'number' && score >= B.PALMPRINT_THRESHOLD,
        pose: (typeof frameIdx === 'number' && frames[frameIdx]) ? frames[frameIdx].pose : null,
        spoof: (typeof frameIdx === 'number' && frameIdx < frameSpoof.length) ? frameSpoof[frameIdx] : null
      };
      appliedBy[p.id].push(entry);
      return entry;
    }
    function applyMatch(results, roi, frameIdx) {
      // v44: fold the composition's stage costs into the scan
      // diagnostics (the sink rides on the results array).
      if (results && results.timing) {
        stMatch += (results.timing.baseMs || 0) + (results.timing.geoMs || 0) + (results.timing.matchMs || 0);
        stGeo += results.timing.geoMs || 0;
        if (results.timing.geoEncodes > 0) geoFrames++;
      }
      candidates.forEach(function (p, i) {
        var res = results ? results[i] : null;
        var score = res && typeof res.similarity === 'number' ? res.similarity : null;
        states[p.id] = B.streamMatchUpdate(states[p.id], score);
        pushApplied(p, score, frameIdx);
      });
      // v45: the 1-snap rule — the first candidate whose match
      // verifies on this frame is the identification. v47: the
      // match judged here is the FUSED one (EDCC at 0.32 OR
      // PalmNet at its threshold), taken by tryWinIdentify from
      // this frame's EDCC results plus whatever neural scores
      // have landed for it; a neural score landing later re-enters
      // tryWinIdentify from its own continuation in step().
      if (typeof frameIdx === 'number') {
        frameResults[frameIdx] = results || null;
        tryWinIdentify(frameIdx);
      }
    }
    function waitFreshFrame() {
      if (lastGrabT < 0) return Promise.resolve();
      var target = lastGrabT + 0.1;
      function poll() {
        if (video.currentTime >= target || video.currentTime < lastGrabT - 0.05 || Date.now() > deadline) return Promise.resolve();
        return waitMs(8).then(poll);
      }
      return poll();
    }
    function step() {
      return waitFreshFrame().then(function () {
        if (!frameCanvas) frameCanvas = document.createElement('canvas');
        var frame = grabVideoFrameInto(video, frameCanvas);
        if (!frame) return waitMs(60);
        lastGrabT = video.currentTime;
        return analysePalmFrame(frame).then(function (r) {
          analysed++;
          if (r.detFailed) detFails++; else detFails = 0;
          stLm += r.lmMs || 0; stEnc += r.encMs || 0;
          var sample = tracker.add(frame, r.lm);
          frames.push(r);
          qTrack.note(r); // v111: this frame's capture quality joins the scan's evidence
          var focusHold = focusSettle.hold(r, Date.now()); // P3c: as in the verify stream
          if (focusHold && !focusNudged) { focusNudged = true; try { Cam.refocus(); } catch (e) {} }
          frameSpoof.push(sample ? !!sample.spoof : null);
          var myIdx = frames.length - 1;
          if (typeof r.openness === 'number') lastHint = r.framing || null;
          lastFrameIssue = r.frameIssue || null;
          // v43: publish the frame's quality signals — the scan
          // session reads stability from the pose, the guidance
          // pill from the rest. Guidance only; no gate reads these.
          lastOpen = typeof r.openness === 'number' ? r.openness : null;
          lastSharp = typeof r.sharpness === 'number' ? r.sharpness : null;
          /* v111: the guidance light reading is the RAW frame
             mean (r.frameMean), not the spoof sample's — the
             sample is taken from the conditioned frame, whose
             lifted mean would report a dark room as good light
             (the rig's L6 card showed exactly that). Guidance
             only: the spoof tracker's own lightTag still reads
             its samples, untouched. */
          lastSampleB = typeof r.frameMean === 'number' ? r.frameMean : (sample && typeof sample.meanBrightness === 'number' ? sample.meanBrightness : null);
          lastGlare = sample && typeof sample.glare === 'number' ? sample.glare : null;
          if (control && control.onFrame) {
            try { control.onFrame({ hasHand: typeof r.openness === 'number', pose: r.pose || null, openness: lastOpen, framing: lastHint, sharpness: lastSharp, meanLuma: lastSampleB, palmMean: r.quality && typeof r.quality.palmMean === 'number' ? r.quality.palmMean : null, palmStd: r.quality && typeof r.quality.palmStd === 'number' ? r.quality.palmStd : null, glareFrac: lastGlare, frameComplete: r.frameComplete === true, frameIssue: r.frameIssue || null }); } catch (e) {}
          }
          if (r.pose) { handFrames++; poses.push(r.pose); if (poses.length > 6) poses.shift(); Research.tapFrame(frame); }
          var sane = !!(r.code && B.palmprintCodeSane(r.code));
          if (sane) coded++;
          if (sane && !locked) { locked = true; Snd.tick(); }
          var prev = prevMatch; prevMatch = null;
          var drained = prev
            ? prev.promise.then(function (results) { applyMatch(results, prev.roi, prev.frameIdx); })
            : Promise.resolve();
          return drained.then(function () {
            // v53 FULL-HAND FRAME RULE: an incomplete frame
            // (cropped fingertips / too close) is never matched
            // or embedded — it applies a null score below,
            // exactly like a code-less frame. It still fed the
            // spoof tracker, the poses and the guidance above.
            if (sane && r.roi && r.frameComplete && !focusHold) {
              // v45: the per-frame identify call is the packed
              // composition — the probe is encoded once inside the
              // worker and scored against every candidate.
              prevMatch = { roi: r.roi, frameIdx: myIdx, promise: Match.verifyRoisMulti(candidates.map(function (p) { return p.palmProfile; }), [r.roi], { exhaustive: fieldExhaustiveOn(), probeHand: r.hand }) };
              // v47: the same frame is embedded ONCE by PalmNet
              // and scored against every banked candidate in pure
              // JS when it lands — off the EDCC pipeline's path.
              // v51: candidates the hand gate excludes for THIS
              // frame's hand are scored null (never embedded
              // against) — the twin-scope for PalmNet candidacy.
              if (anyNeuralBank) {
                PalmNet.embedPair(r.roi).then(function (pair) {
                  if (!pair) { frameNeuralScores[myIdx] = null; return; }
                  var scores = {};
                  candidates.forEach(function (p) {
                    if (banksById[p.id]) scores[p.id] = B.handGateBlocks(r.hand, B.palmProfileHand(p.palmProfile)) ? null : B.palmnetScoreEmbeddings(banksById[p.id], pair);
                  });
                  frameNeuralScores[myIdx] = scores;
                  tryWinIdentify(myIdx);
                });
              }
            } else {
              applyMatch(null, null, myIdx);
            }
          });
        });
      });
    }
    function loop() {
      // v43: the owning view went away (wallet closed, navigation)
      // — end silently with no identification and no log.
      if (control && control.cancelled) return { stopped: true, fail: 'Scan stopped.' };
      // v73 (Seat 3 F4): detector failure is judged FIRST,
      // mirroring the verify stream's v69 ordering. Before v73
      // this check sat at the bottom of this loop, after the
      // spoof/liveness/cap exits, so a dead detector ended an
      // identification as a liveness failure or a no-usable-palm
      // verdict instead of the honest detector message. Only
      // the ORDER changed — no judgement value did.
      if (detFails >= 3) {
        return { fail: DETECTOR_FAIL_MSG + ' Nothing was identified.', detectorFailed: true };
      }
      var sp = tracker.state();
      if (sp.spoof) return qTrack.fires() ? qualityOut(sp) : spoofOut(sp); // v111: unjudgeable captures refuse on quality, aggregate carried as evidence
      // v49: a strict margin failure ends the money scan at once
      // — the palm matched the plain bars but ambiguously, and
      // no later frame can un-ambiguate an authorisation.
      if (strictFail) { Snd.buzz(); return { fail: MONEY_STRICT_FAIL_MSG, strictMoney: { applied: true, pass: false, block: strictFail.block } }; }
      var lv = B.passiveLivenessCheck(poses);
      if (win && lv.pass && sp.framesChecked >= 3) return identifiedOut();
      if (win && lv.pass && statusEl) setStatus('Palm identified — confirming this is a live hand, not a screen…');
      // v49: one candidate has a first verified frame but not yet
      // its confirming second — say so while the scan runs on.
      if (strictMoney && !win && lv.pass && statusEl && candidates.some(function (p) { return moneyGate.verifiedFrames(p.id) === 1; })) setStatus('Palm matched — money authorisation needs the match confirmed on a second frame. Keep the palm there…');
      if (lv.verdict === 'static' && handFrames >= 6) return livenessFailOut(lv); // v73 (Seat 3 F4): hand-frames only, as in the verify stream — handless frames carry no pose evidence
      if (lv.verdict === 'erratic') return livenessFailOut(lv);
      /* v99 (FAST REJECTION — the Chairman's order, 2026-11-30
         00:26, as in the verify stream): after ten coded frames
         with EVERY candidate's best EDCC under 0.20 (bar 0.32)
         and every landed PalmNet cosine under 0.40 (bar
         0.5895), the scan ends through finalOut — the canonical
         collected-set judgement, verdict-identical from this
         evidence; only the remaining frames are skipped. A
         latched win blocks the exit; Field Test Mode's
         exhaustive judgement disables it. */
      if (!win && !fieldExhaustiveOn() && coded >= 10) {
        var edccAllLow = candidates.every(function (p) { var st = states[p.id]; return st && typeof st.best === 'number' && st.best < 0.20; });
        var neuralBestAny = null;
        Object.keys(frameNeuralScores).forEach(function (k) { var sc = frameNeuralScores[k]; if (!sc) return; Object.keys(sc).forEach(function (pid) { var v = sc[pid]; if (typeof v === 'number' && (neuralBestAny === null || v > neuralBestAny)) neuralBestAny = v; }); });
        var neuralAllLow = PalmNet.state !== 'ready' || (neuralBestAny !== null && neuralBestAny < 0.40);
        if (edccAllLow && neuralAllLow) return finalOut(false);
      }
      if (analysed >= MAXF || Date.now() > deadline) {
        if (prevMatch) {
          var prev = prevMatch; prevMatch = null;
          return prev.promise.then(function (results) { applyMatch(results, prev.roi, prev.frameIdx); return loop(); });
        }
        if (win) {
          Snd.buzz();
          return { fail: 'Liveness could not be confirmed: the palm matched, but no natural micro-movement was observed. Nothing was verified. Present the real hand, held live — do not use a photo or a recording.' };
        }
        return finalOut(Date.now() > deadline);
      }
      // v67 (Chairman's order, 2026-11-26): the auto camera
      // swap is DELETED here too — same law as the verify
      // stream: the camera never changes on its own, and a
      // detector that cannot run is reported honestly (the
      // detector-failure exit itself sits at the TOP of this
      // loop since v73 — Seat 3 F4).
      if (statusEl) {
        var seenHandNow = frames.some(function (x) { return typeof x.openness === 'number'; });
        // v43: the live guidance pill — one concise line mapped
        // from the quality signals this frame already produced.
        var guide = B.palmGuidance({ hasHand: seenHandNow, framing: lastHint, frameIssue: lastFrameIssue, openness: lastOpen, meanLuma: lastSampleB, glareFrac: lastGlare, sharpness: lastSharp, stable: false, facing: liveFacingMode() });
        /* v98: same display mapping as the verify stream — the
           no-hand "show an open hand" line never enters the
           camera block; the scanning state shows instead. */
        setStatus(guide === 'Show an open hand to the camera' ? 'Scanning…' : (guide || (seenHandNow ? 'Hand detected — hold steady.' : 'Scanning…')));
      }
      return step().then(loop);
    }
    markScanLive(); // v98: past the no-candidates early return — the stream actually starts here
    var streamDone = loop();
    streamDone.then(clearScanLive, clearScanLive); // v98
    return streamDone;
  }

  var palmScanBusy = false;
  /* v71: a money commit is in flight — set alongside
     palmScanBusy by the wallet scan runner and the terminal,
     held until the flow's final write/render settles. The
     service-worker update reload (below) waits for BOTH flags:
     a scan ending is not the flow ending when the payment
     writes are still landing. */
  var moneyCommitBusy = false;

  /* ---------------- Navigation ------------------------------------------- */
  function go(page) {
    /* v81 (seat-fix): navigation is a research-buffer boundary
       too — frames tapped by a scan that ended without a record
       (cancelled, abandoned) are dropped here, so they can
       never ride the NEXT scan's record, possibly another
       person's. */
    Research.clearBuffer();
    /* v71: navigation is a flow boundary — a held service-worker
       update reload is delivered here if nothing is in flight. */
    checkPendingSwReload();
    /* v63 two-face gate: in customer mode the owner pages do
       not exist (their DOM is detached) and navigation to them
       resolves to the wallet instead. The 'activity' target is
       the wallet page scrolled to its activity card. */
    var requestedPage = page;
    if (!FaceMode.isOwner() && FaceMode.OWNER_PAGES.indexOf(page) !== -1) page = 'wallet';
    /* v67 role routing: the merchant's Scanner tab IS the
       terminal page under its merchant name (the one owner
       surface the role layer re-attaches), and any other
       owner page requested in the merchant role resolves to
       the scanner rather than the customer wallet. In the
       customer role the scanner resolves to the wallet, like
       every owner page. */
    if (requestedPage === 'scanner') {
      page = (!FaceMode.isOwner() && RoleMode.isMerchant()) || FaceMode.isOwner() ? 'terminal' : 'wallet';
    } else if (!FaceMode.isOwner() && RoleMode.isMerchant() && FaceMode.OWNER_PAGES.indexOf(requestedPage) !== -1) {
      page = 'terminal';
    }
    /* v96 (Chairman's order, 2026-11-29 — the approved design
       wins): 'activity' is its own page now — the design's
       Payment History with search and filters — not the wallet
       scrolled to a card. 'community' is the design's Community
       page. The v63–v95 scroll-to-card routing is retired. */
    var navPage = page === 'topup' ? (FaceMode.isOwner() ? 'registry' : 'account') : page === 'account' ? (FaceMode.isOwner() ? 'wallet' : 'account') : (page === 'stores' || page === 'logs' || page === 'partner') ? 'more' : page;
    if (requestedPage === 'scanner' && page === 'terminal') navPage = 'scanner'; // v67: the merchant tab keeps its own name lit
    document.querySelectorAll('#mainNav button').forEach(function (b) {
      var on = b.dataset.page === navPage;
      b.classList.toggle('active', on);
      /* v64 (Seat 1 N-1): the current page is named for assistive tech. */
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    document.querySelectorAll('section.page').forEach(function (s) { s.classList.toggle('active', s.id === 'page-' + page); });
    /* v81: while the research choice is undecided, the consent
       notice is offered on arrival at any scan surface (and the
       wallet, the app's front door). Once decided it never
       reappears; Settings carries the standing control. */
    if ((page === 'enroll' || page === 'terminal' || page === 'wallet' || page === 'topup') && researchConsentState() === 'unset') showResearchConsent();
    if (page !== 'enroll' && page !== 'terminal') { Cam.stop(); }
    // v43 hands-free lifecycle: leaving a scan view cancels its
    // running scan silently — no verdict can land on a view that is
    // no longer on screen, and no presentation is processed twice.
    if (page !== 'terminal') { cancelTermScan(); termSession.leave(); }
    if (page !== 'enroll' && enrollControl) enrollControl.cancelled = true;
    if (page !== 'topup' && topupControl) topupControl.cancelled = true;
    if (page !== 'wallet') { if (walletControl) walletControl.cancelled = true; walletSession.leave(); }
    // v74: leaving a scan view freezes its timer readout — no
    // tick is left running on a page that is no longer shown.
    if (page !== 'wallet') scanTimerStop('w');
    if (page !== 'enroll') scanTimerStop('e');
    if (page !== 'terminal') scanTimerStop('t');
    if (page !== 'topup') scanTimerStop('u');
    if (page === 'wallet') { renderWallet(); Pipeline.enterScanView(); }
    if (page === 'more') { fillSyncSettings(); }
    if (page === 'account') { renderAccount(); }
    if (page === 'activity') { renderActivity(); }
    if (page === 'community') { renderCommunity(); }
    if (page !== 'community') { stopVoiceNote(true); }
    if (page === 'settings') { renderSettings(); }
    if (page === 'balance') { renderMerchantBalance(); }
    if (page === 'dashboard') renderDashboard();
    if (page === 'registry') renderRegistry();
    if (page === 'logs') renderLogs();
    if (page === 'terminal') { ensureTerminalPeople().then(function () { maybeArmTerminal(); }); Pipeline.enterScanView(); }
    if (page === 'enroll') {
      /* v67: after a completed enrolment the page rests on its
         Done step for the rest of the session (the shipped
         behaviour) — but the prototype's routes into enrolment
         (Settings -> Create another account, the role choice)
         promise a NEW registration. Arriving with no enrolment
         in progress and the Done step showing therefore
         presents the fresh form with cleared fields, exactly
         as a fresh page load does. An in-progress enrolment
         (details captured, palm step open) is never disturbed:
         its details object is non-null and this stays a no-op. */
      if (!enroll.details && !$('enroll-done').classList.contains('hidden')) {
        ['enName', 'enPhone', 'enWalletNumber'].forEach(function (id) { if ($(id)) $(id).value = ''; });
        if ($('enWalletProvider')) $('enWalletProvider').value = '';
        if ($('enrollDetailsError')) $('enrollDetailsError').innerHTML = '';
        setStep('details');
      }
      Pipeline.enterScanView(); maybeArmEnroll();
    }
    window.scrollTo(0, 0);
  }
  document.querySelectorAll('#mainNav button').forEach(function (b) {
    b.addEventListener('click', function () { go(b.dataset.page); });
  });
  document.querySelectorAll('[data-launch]').forEach(function (b) {
    b.addEventListener('click', function () { go('terminal'); $('termStore').value = b.dataset.launch; toast('Terminal set to ' + b.dataset.launch); });
  });
  document.querySelectorAll('[data-go]').forEach(function (b) {
    b.addEventListener('click', function () { go(b.dataset.go); });
  });

  /* ---------------- Dashboard -------------------------------------------- */
  function renderDashboard() {
    /* v63: the Desk is an owner surface — in customer mode it is
       detached and never rendered. */
    if (!FaceMode.isOwner()) return Promise.resolve();
    return Promise.all([DB.all('people'), DB.all('logs'), DB.all('transactions')]).then(function (r) {
      var people = r[0], logs = r[1], txs = r[2];
      var todayLogs = logs.filter(function (l) { return isToday(l.ts); });
      var verified = todayLogs.filter(function (l) { return l.result === 'Verified'; }).length;
      $('statPeople').textContent = people.length;
      $('statVerifs').textContent = todayLogs.length;
      $('statRate').textContent = todayLogs.length ? Math.round((verified / todayLogs.length) * 100) + '%' : '—';
      $('statWallets').textContent = people.filter(function (p) { return p.walletProvider; }).length;
      /* v71: sandbox-rail records are excluded — test money
         never inflates the demo volume figure. */
      var vol = txs.filter(function (t) { return isToday(t.ts) && t.rail !== 'bkash-sandbox'; }).reduce(function (s, t) { return s + Number(t.amount || 0); }, 0);
      $('statVolume').textContent = 'BDT ' + vol.toLocaleString();
      var feed = logs.slice(-6).reverse().map(function (l) {
        return '<div><b>' + esc(fmtTime(l.ts)) + '</b> — ' + esc(l.personName) + ' · ' + esc(l.method) + ' · ' + esc(l.measured) + ' · <span class="badge ' + (l.result === 'Verified' ? 'ok' : 'bad') + '">' + esc(l.result) + '</span></div>';
      }).join('');
      $('liveFeed').innerHTML = feed || 'No activity yet on this device.';
    });
  }

  /* ---------------- Enroll flow ------------------------------------------
     Palm-only (v33): a Biom ID is created from the palm enrolment
     alone — details, one movement-checked palm scan, done. */
  var ENROLL_ORDER = ['palm'];
  var METHOD_LABEL = { palm: 'Palm' };
  var enroll = { details: null, palm: null, types: { palm: true } };
  var STEP_LABEL = { details: 'Details + Wallet', palm: 'Palm Scan', done: 'Biom ID' };
  function setStep(step) {
    ['details', 'palm', 'done'].forEach(function (s) {
      $('enroll-' + s).classList.toggle('hidden', s !== step);
    });
    var flow = ['details', 'palm', 'done'];
    var idx = flow.indexOf(step);
    if (idx >= 0) {
      /* v100 (Chairman's layout ruling, 2026-11-30 01:36 — the
         reference UI's step header): ONE step header — three
         labelled segments (bar + "N · label") driven by this
         same step index. It replaces the v67 numbered dots AND
         the separate progress bar AND the "Step X of 3" text
         line (three indicators for one fact was the clutter
         the ruling removes); the step name now rides the
         segments' aria-label. Segment fills are class-toggled
         backgrounds — no width animation (the v64 M-1 concern
         stands). Our flow order is unchanged: details first,
         then the palm scan, then done — the reference mock
         scans first; the pipeline order is ours and is NOT
         reordered (flagged in the v100 report). */
      var stepsEl = $('enrollSteps');
      if (stepsEl) stepsEl.setAttribute('aria-label', 'Step ' + (idx + 1) + ' of ' + flow.length + ' — ' + STEP_LABEL[step]);
      document.querySelectorAll('.estep').forEach(function (d, di) {
        d.classList.toggle('on', di === idx);
        d.classList.toggle('done', di < idx);
      });
    }
  }
  function capturedCount() { return enroll.palm ? 1 : 0; }
  function advanceFrom(step) {
    finishEnrollment(step);
  }
  /* v116 (SERVER-ASSIGNED NUMBERS — the Chairman's order,
     2026-12-01): the v115 enrol guard is RETIRED here, by
     design. It existed to check the ID a LOCAL counter was
     about to mint (DB.nextSeq('biomSeq', 2841) — the counter
     that started at 2841 on every device and caused the
     two-device TSG-BIO-2841 collision). From v116 the app
     mints NOTHING: the server assigns the account number
     (TSGB<n> from 1) at the banking step, so there is no
     candidate ID to check and no collision to guard against.
     The protection the guard provided now lives where it
     cannot be bypassed — the API's guards (a different-hand
     write to a live profile is refused; a non-owner create
     claim against a live profile is refused), which stand
     untouched. Sync.serverProfile remains in the engine,
     unused by enrolment, as the read-only lookup it always
     was. Profiles that already exist locally keep their
     existing IDs — the local biomSeq counter is legacy state
     now, read by nothing in the enrol flow. */
  function finishEnrollment(fromStep) {
    function fail(html) {
      if ($('palmMsg')) $('palmMsg').innerHTML = html;
      toast('Enrollment not finished - the palm was not captured.');
      Snd.buzz();
      Snd.speak('Registration failed');
    }
    if (!enroll.details) { fail('<div class="error">Enrollment is incomplete - details are missing. Go back and start again.</div>'); return; }
    if (capturedCount() === 0) {
      fail('<div class="error">No palm was captured, so no Biom ID was issued. A Biom ID is created from the palm scan — complete the palm capture above.</div>');
      return;
    }
    Cam.stop();
    /* v118: the Safety-hand offer stands between banking and
       minting — optional and skippable, in the flow's own
       style. The step header stays on the palm step (the
       Safety hand is part of palm enrolment; the three-step
       header is unchanged). The step's Scan and Skip both
       continue into mintEnrolledPerson below. */
    if (!enrollDuress.offered) {
      enrollDuress.offered = true;
      enrollDuress.fail = fail;
      showEnrollSafetyStep();
      return;
    }
    /* v116: no pre-mint check remains — the server assigns
       the number inside mintEnrolledPerson (see the v116 note
       above enrolIdGuard's retirement). */
    mintEnrolledPerson(fail);
  }
  function mintEnrolledPerson(fail) {
    var person = {
      id: '', // v116: assigned below — by the server, or a temporary pending ID
      name: enroll.details.name, phone: enroll.details.phone, type: enroll.details.type, store: enroll.details.store,
      walletProvider: enroll.details.walletProvider, walletNumber: enroll.details.walletNumber,
      limits: { perTx: enroll.details.limitPerTx || null, daily: enroll.details.limitDaily || null },
      loyaltyPoints: 0,
      // v42: registration also creates the person's demonstration
      // wallet — the Biom ID is the wallet account, balance 0.
      wallet: B.walletNew(),
      palmProfile: enroll.palm || null,
      enrolledAt: Date.now()
    };
    /* v118: the Safety-hand bank captured at the optional
       enrol step rides the new person (sealed by the vault
       exactly like the main bank — vaultEncryptRow seals it
       on the way into the store, and the profile emit carries
       it as duressEdccCodes / duressNeuralEmbeddings). Absent
       when the step was skipped. */
    if (enrollDuress.bank) person.duressBank = enrollDuress.bank;
    /* v85: the bankHealth mark — the ONE additive optional
       field v85 wrote, only on a NEW enrolment whose bank
       the self-check could not confirm (failed / skipped /
       stopped). Display-only (B.personBankWeak); absent on
       confirmed banks and on every pre-v85 record. v97: the
       self-check is removed, so enrollBankWeak is never set
       for new enrolments and this write never fires for
       them; it remains for the pre-v97 records' shape. */
    if (enrollBankWeak) person.bankHealth = enrollBankWeak;
    /* v116 (SERVER-ASSIGNED NUMBERS): the account number comes
       from the server — Sync.assignProfile sends the banked
       profile and the server stores it under the next TSGB<n>.
       Only when the server cannot assign right now (offline,
       not yet credentialed, sealing unavailable) does the
       enrolment complete locally under a temporary
       TSGB-PENDING-<n> ID with pendingAssignment set — never a
       locally invented account number (that invention was the
       v115 collision). The flush completes the assignment at
       the first contact that can carry it and re-keys this
       profile to the real number (the onAssigned dep). The
       biomSeq counter is legacy state from here on. */
    Sync.assignProfile(person).then(function (assigned) {
      if (assigned && assigned.biomId) {
        person.id = assigned.biomId;
        return completeEnrolment(person, fail);
      }
      return DB.nextSeq('biomPendingSeq', 1).then(function (n) {
        person.id = 'TSGB-PENDING-' + n;
        person.pendingAssignment = true;
        /* The enrol scan is HELD on the person, not noted: a
           scan record cannot carry a temporary ID (the server
           would store it under an ID that will never exist).
           onAssigned notes it under the real number when the
           assignment lands. */
        person.pendingEnrol = { scan: { kind: 'enrol', profileName: person.name, biomId: person.id, hand: B.palmProfileHand(person.palmProfile), result: 'Enrolled',
          edccScore: enrollHoldout && enrollHoldout.checked && typeof enrollHoldout.edccScore === 'number' ? enrollHoldout.edccScore : null,
          palmnetScore: enrollHoldout && enrollHoldout.checked && typeof enrollHoldout.neuralScore === 'number' ? enrollHoldout.neuralScore : null } };
        return completeEnrolment(person, fail);
      });
    }).catch(function () {
      fail('<div class="error">Enrollment could not be completed on this device. Please try again.</div>');
    });
  }
  function completeEnrolment(person, fail) {
      /* G1: the bank-quality record rides the new profile as an
         additive display-only field (same pattern as bankHealth
         above) and is also kept in the local-only store. It is
         never read by any judgement path. */
      if (enrolBankQuality) { person.bankQuality = enrolBankQuality; bankqSave(person.id, enrolBankQuality); }
      return DB.put('people', person).then(function () {
        /* v100 (Chairman's interim ruling, 2026-11-30 01:25):
           a fresh enrolment of an ID that still carries a
           pending server purge CANCELS that purge — the user
           is re-creating this ID under their own hand right
           now, and a stale purge landing afterwards would
           remove the brand-new bank. The old bank's fate is
           governed by the push below (create / reenrol rules),
           never by the cancelled purge. */
        if (PendingDeletes.has(person.id)) PendingDeletes.remove(person.id);
        // v56 Scan Sync: the new bank upserts and the enrol scan
        // record queues (no-ops when sync is off).
        /* v116: a pending-assignment enrolment notes its
           ASSIGNMENT instead (the bank rides the assign item;
           the enrol scan is held on the person — see
           mintEnrolledPerson). An assigned enrolment keeps the
           ordinary path exactly. */
        if (person.pendingAssignment === true) {
          Sync.noteAssignment(person);
        } else {
          Sync.noteProfile(person);
          /* v106 (Item 2): the Enrolled record carries the
             within-burst holdout scores the enrolment was judged
             by (enrollHoldout, computed at capture) — before v106
             it carried none and stored null scores like the
             Verified records did. Unchecked holdout = nulls, the
             honest unmeasured shape. */
          Sync.noteScan({ kind: 'enrol', profileName: person.name, biomId: person.id, hand: B.palmProfileHand(person.palmProfile), result: 'Enrolled',
            edccScore: enrollHoldout && enrollHoldout.checked && typeof enrollHoldout.edccScore === 'number' ? enrollHoldout.edccScore : null,
            palmnetScore: enrollHoldout && enrollHoldout.checked && typeof enrollHoldout.neuralScore === 'number' ? enrollHoldout.neuralScore : null });
        }
        /* v96: registration itself authenticated this palm (the
           enrolment burst and its banking checks), so the new
           wallet opens for its owner straight from the Done
           screen — the design's Register → Open my wallet →
           Wallet Home. Later entries use Palm Scan to Enter. */
        walletSessionId = person.id;
        /* v97: the enrolment's per-stage evidence row (local
           log, existing log shape). The v85 self-check is
           removed (Chairman's ruling, 2026-11-29 19:23), so
           the row carries the within-burst holdout evidence
           only, and no self-check scan record is written —
           registration completed at banking. */
        var scHoldout = enrollHoldout;
        var scText = 'Not required — registration completed at banking; strengthen anytime from the dashboard Strengthen page';
        DB.put('logs', { ts: Date.now(), personId: person.id, personName: person.name, store: '', method: 'palm', measured: 'Enrolment banked. ' + holdoutMeasuredText(scHoldout) + ' Confirmation scan: not required (removed by the Chairman\u2019s 2026-11-29 ruling — registration completes at banking).', result: 'Enrolled' }).catch(function () { return null; });
        setStep('done');
        /* v101 (Chairman's clutter orders, 2026-11-30 01:21 +
           05:28, and his 051609 screenshot of this very screen):
           the Done body is now short labelled lines only. The
           Palm line's template diagnostics ("bit-packed templates
           banked, movement-checked" / the EDCC wording), the
           three-line Strengthen prose (the Strengthen offer card
           directly below already says it, with its buttons), the
           Biometric-only limits line and the four-line Demo
           wallet paragraph are gone; the capture time keeps its
           label and value, without the parenthetical. The
           Strengthen FACT is unchanged — registration still
           completes at banking (the v85 ruling) and the offer
           card below still routes to Strengthen. */
        $('enrollDoneBody').innerHTML =
          '<b>Name:</b> ' + esc(person.name) + '<br><b>Biom ID:</b> ' + (person.pendingAssignment === true ? 'Assigned when this device is next online' : esc(person.id)) + '<br>' +
          '<b>Store:</b> ' + esc(person.store) + '<br>' +
          '<b>Palm:</b> ' + (person.palmProfile ? 'Enrolled' : 'Not enrolled') + '<br>' +
          '<b>Wallet:</b> ' + (person.walletProvider ? esc(person.walletProvider) + ' ' + esc(B.maskWalletNumber(person.walletNumber)) : 'Not linked') + '<br>' +
          '<b>Palm Loyalty:</b> Active — 0 points<br>' +
          (ScanTimers.e.hasRun() ? '<b>Palm capture time:</b> ' + ScanTimers.e.elapsedText() + '<br>' : '') + // v74: the registration timer's total, stated on the completion screen (only when a capture actually ran this session)
          '<b>Demo wallet:</b> Created — balance BDT 0 · Demo money only, not real funds.';
        enroll = { details: null, palm: null, types: { palm: true } };
        enrollHoldout = null; enrollSelfCheck = null; enrollBankWeak = null; enrolBankQuality = null; // v85: self-check state is per-enrolment
        enrollDuress = { offered: false, bank: null, fail: null, control: null }; // v118: Safety-hand state is per-enrolment too
        /* v69: a fresh enrolment is a thin bank by definition
           (B.palmBankThin — one burst, never strengthened).
           Offer the Strengthen path ONCE, here on the Done
           screen: the offer is shown at most once per profile
           (a meta flag records that it was shown), and both
           buttons retire it — Strengthen routes to the same
           Add Angles flow My Account uses; Not now simply
           hides it. It never reappears for this profile. */
        var offerEl = $('enrollStrengthenOffer');
        if (offerEl) {
          offerEl.classList.add('hidden');
          if (B.palmBankThin(person.palmProfile)) {
            DB.getMeta('strengthenOffered:' + person.id, false).then(function (shown) {
              if (shown) return;
              return DB.setMeta('strengthenOffered:' + person.id, true).then(function () {
                offerEl.classList.remove('hidden');
                /* v77: onclick ASSIGNMENT, not addEventListener —
                   these two buttons are persistent static elements,
                   so every enrolment used to stack one more click
                   listener on them for the rest of the session and
                   a later tap fired openTopup once per past
                   enrolment. Assignment keeps exactly one handler,
                   bound to the latest person. */
                var goBtn = $('enrollStrengthenBtn'), noBtn = $('enrollStrengthenDismiss');
                if (goBtn) goBtn.onclick = function () { offerEl.classList.add('hidden'); openTopup(person.id); };
                if (noBtn) noBtn.onclick = function () { offerEl.classList.add('hidden'); };
              });
            }).catch(function () {});
          }
        }
        /* v98: no floating "Enrolled: <id>" toast here (Chairman's
           clutter ruling, 2026-11-29 22:34): the fixed toast pill
           landed on top of the Strengthen offer's buttons on the
           Done screen, and it only duplicated what this card
           already states inline — the "Registration done" heading
           and the Biom ID line in the body above. The card is the
           confirmation. */
        // Voice verdict (v23, his order): spoken ONLY here, after the
        // record is actually saved - never on a step, never early.
        Snd.chime();
        Snd.speak('Registration done successfully');
      }).catch(function (e) { fail('<div class="error">Could not save enrollment on this device: ' + esc(e.message || e) + '</div>'); });
  }
  function fillStoreSelects() {
    ['enStore', 'termStore', 'wPayStore'].forEach(function (id) {
      $(id).innerHTML = STORES.map(function (s) { return '<option>' + esc(s) + '</option>'; }).join('');
    });
  }

  /* v96: the design's required consent — the rule is the
     handler's own re-check below. P3b (P8 seam S1.2): the
     Continue button is NOT disabled while the box is unticked:
     a disabled button can never receive the click its own
     explanation hangs on, so an unticked user met a dead
     button with no reason. The button stays live and the
     handler's existing explanation fires. The consent text
     itself lives in the markup. */
  $('enrollDetailsNext').addEventListener('click', function () {
    if (!$('enConsent').checked) {
      $('enrollDetailsError').innerHTML = '<div class="error">Please tick the consent box first — palm registration needs your agreement to the Biometric Data Policy and Privacy Policy.</div>';
      return;
    }
    var name = $('enName').value.trim();
    var provider = $('enWalletProvider').value;
    var walletRaw = $('enWalletNumber').value.trim();
    var wallet = null;
    var err = '';
    if (!name) err = 'Enter the person\'s full name.';
    if (!err && provider) {
      wallet = B.normaliseWalletNumber(walletRaw);
      if (!wallet) err = 'Wallet number is not a valid Bangladeshi mobile number (01 + 9 digits). It was not saved.';
    }
    if (!err && !provider && walletRaw) err = 'Choose bKash or Nagad, or clear the wallet number.';
    if (err) { $('enrollDetailsError').innerHTML = '<div class="error">' + esc(err) + '</div>'; return; }
    /* v116: no server check at the details step — the app no
       longer mints an ID the server could already hold (the
       number is server-assigned at banking; see the v116 note
       at the enrol guard's retirement). */
    proceedToPalmStep(name, provider, wallet);
  });
  function proceedToPalmStep(name, provider, wallet) {
    $('enrollDetailsError').innerHTML = '';
    enroll.palm = null;
    enrollHoldout = null; enrollSelfCheck = null; enrollBankWeak = null; enrolBankQuality = null; // v85: a fresh attempt carries no self-check state
    resetPalmEnroll();
    enroll.details = {
      name: name, phone: $('enPhone').value.trim(), type: $('enType').value, store: $('enStore').value,
      walletProvider: provider || '', walletNumber: wallet || '',
      limitPerTx: Number($('enLimitPerTx').value) > 0 ? Number($('enLimitPerTx').value) : null,
      limitDaily: Number($('enLimitDaily').value) > 0 ? Number($('enLimitDaily').value) : null
    };
    setStep('palm');
    /* v98: the palm step is the last dead time before the
       capture — kick the (idempotent) pipeline start here too,
       so the deep pre-warm is running at full intent while the
       user reaches for Start Camera, not only from the
       boot-idle slot and the view mount.
       v105: the kick is enterScanView, not start — if the
       warm that ran during the details step FAILED (a weak
       link dropped a parts fetch), this is where it retries,
       while the user is still reaching for Start Camera. */
    try { Pipeline.enterScanView(); } catch (e) {}
    // Fresh design (Chairman's order, 2026-11-29): the palm
    // step opens with the camera OFF — the user turns it on
    // with Start Camera, and the guided capture begins only
    // on the Register my palm tap (the v58 manual-scan rule,
    // unchanged). (v58–v96 opened the camera on entry; the
    // 2026-11-29 order retired that too.)
    $('palmCapture').disabled = true;
    /* v98 (Chairman's order, 2026-11-29 23:50): the camera
       block carries state only — no instruction line inside
       it, in any state. The off state reads as the state. */
    $('palmStatus').textContent = 'Camera is off.';
  }

  /* Palm enroll (v45): once a capture is started, the app
     watches the camera; the moment a sharp open palm passes
     the quality gate, a single 900 ms burst runs and banks 3
     packed templates (profile v4). Passive liveness is read
     across the burst — a photo cannot produce natural
     micro-motion or depth variance. */
  function resetPalmEnroll() { /* burst enrolment keeps no partial state */ }
  /* Manual enrolment entry (v58): entering the palm step opens
     the camera and ARMS the step only — the guided capture
     begins on the Scan Palm tap (runPalmCapture, whose busy
     guard makes a re-tap during a running capture a no-op).
     Start Camera re-opens the camera, still armed. At v43-v57
     entry started the camera AND the capture automatically;
     the Chairman's 2026-11-25 order retired that — a sudden
     capture catches the hand unpositioned. */
  var enrollControl = null;
  /* v85 (Phase 2 reliability) — enrolment self-check state.
     enrollHoldout: the within-burst holdout result computed at
     banking time (B.burstHoldoutCheck) — per-stage evidence the
     2843 records never had. enrollSelfCheck: the confirmation
     scan's outcome { ran, verified, edcc, neural } once it runs.
     enrollBankWeak: the bankHealth mark finishEnrollment writes
     on the new person when the bank could not be confirmed
     (B.personBankWeak documents the shape; display-only). All
     three reset with every fresh enrolment attempt. */
  var enrollHoldout = null, enrollSelfCheck = null, enrollBankWeak = null;
  var enrolBankQuality = null; // G1: this enrolment's bank-quality assessment (advisory only, see the G1 module)
  function startPalmCamera() {
    return Cam.start($('palmVideo'), camFacing.enrollPalm, 'enrollPalm').then(function () {
      Pipeline.enterScanView();
      $('palmCapture').disabled = false;
      /* Chairman's order (2026-11-29 22:21): no instruction line inside the camera block — the armed status stays empty; live capture guidance still writes here during a scan. */
      $('palmStatus').textContent = '';
    }).catch(function (e) { $('palmMsg').innerHTML = cameraErrorHTML(e); $('palmStatus').textContent = 'Camera blocked.'; });
  }
  function maybeArmEnroll() {
    /* Fresh design (2026-11-29): entering or returning to the
       palm step never starts the camera — it stays off until
       the user taps Start Camera (or switches the camera
       toggle, which restarts through camRestarters). */
    return;
  }
  $('palmStart').addEventListener('click', function () { startPalmCamera(); });
  camRestarters.enrollPalm = function () { startPalmCamera(); };
  /* v71: enrolment/topup capture settle — clears the money-commit
     hold and delivers a held service-worker update reload. */
  /* ---------------- v96 Strengthen — the guided view session ----------------
     The design's page 6 (Chairman's order, 2026-11-29): coverage
     is named views of the SAME palm — Straight, Tilt Left,
     Tilt Right. (v109, Chairman's order 2026-11-30: the fourth
     view, "Guided view", is REMOVED — it rendered the identical
     surface as Straight: the same guide outline at rot 0, only
     the label and instruction differed, so it asked the user to
     capture the same view twice. Three views remain.) Each
     view's capture is the real
     Add Angles burst below (runTopupCapture): the burst is
     guard-checked against the banked palm and banks diverse
     templates exactly as it always has — the session adds no
     engine path of its own. What the session owns is only the
     choreography: which view is current, the oriented guide,
     the step bar, and the coverage record. A view counts as
     captured when its burst SETTLES with templates banked —
     the capture's own success message, or its "no new
     templates were added" outcome (the palm was presented and
     judged; the bank simply needed nothing more). A refused or
     failed burst counts nothing and the step stays current.
     Coverage is presentation state (which views this device
     has walked through), kept per profile in localStorage; the
     bank itself — the thing coverage describes — is untouched
     by it. Profile reads the same record, so the two surfaces
     always agree. */
  var GUIDED_STEPS = [
    { id: 'straight', name: 'Straight', instr: 'Hold your palm flat and straight, facing the camera, fingers together.', rot: 0 },
    { id: 'tilt-left', name: 'Tilt Left', instr: 'Tilt your palm a little to the left, keeping it open and facing the camera.', rot: -18 },
    { id: 'tilt-right', name: 'Tilt Right', instr: 'Tilt your palm a little to the right, keeping it open and facing the camera.', rot: 18 }
  ];
  function guidedCoverage(personId) {
    try { var all = JSON.parse(localStorage.getItem('biomGuidedViews') || '{}'); return (all && all[personId]) || {}; }
    catch (e) { return {}; }
  }
  function guidedCoverageCount(personId) {
    var cov = guidedCoverage(personId);
    return GUIDED_STEPS.filter(function (s) { return !!cov[s.id]; }).length;
  }
  function markGuidedView(personId, stepId) {
    try {
      var all = JSON.parse(localStorage.getItem('biomGuidedViews') || '{}');
      if (!all || typeof all !== 'object') all = {};
      all[personId] = all[personId] || {};
      all[personId][stepId] = Date.now();
      localStorage.setItem('biomGuidedViews', JSON.stringify(all));
    } catch (e) { /* storage full/blocked: coverage display only — the bank is unaffected */ }
  }
  function renderCoverage(personId) {
    var cov = guidedCoverage(personId);
    var n = GUIDED_STEPS.filter(function (s) { return !!cov[s.id]; }).length;
    if ($('covCount')) $('covCount').textContent = n + ' of ' + GUIDED_STEPS.length;
    if ($('covBar')) $('covBar').style.transform = 'scaleX(' + (n / GUIDED_STEPS.length) + ')';
    document.querySelectorAll('[data-cov-step]').forEach(function (tile) {
      var done = !!cov[tile.dataset.covStep];
      tile.classList.toggle('done', done);
      var st = tile.querySelector('[data-cov-state]');
      if (st) st.textContent = done ? 'Captured' : 'Not captured';
    });
  }
  var guided = { active: false, stepIdx: 0, personId: null, poll: null };
  function guidedReset() {
    guided.active = false;
    guided.personId = null;
    if (guided.poll) { clearInterval(guided.poll); guided.poll = null; }
    if ($('guidedBar')) $('guidedBar').classList.add('hidden');
    if ($('topCamwrap')) $('topCamwrap').classList.remove('guided-live');
    var guideSvg0 = $('topPalmGuide') ? $('topPalmGuide').querySelector('svg') : null;
    if (guideSvg0) guideSvg0.style.transform = '';
    if ($('topCapture')) $('topCapture').textContent = 'Run Guided Capture';
  }
  function guidedApplyStep() {
    var step = GUIDED_STEPS[guided.stepIdx];
    var cov = guidedCoverage(guided.personId);
    if ($('guidedBar')) $('guidedBar').classList.remove('hidden');
    if ($('guidedStepLabel')) $('guidedStepLabel').textContent = 'Step ' + (guided.stepIdx + 1) + ' of ' + GUIDED_STEPS.length;
    if ($('guidedViewName')) $('guidedViewName').textContent = step.name;
    if ($('guidedInstr')) $('guidedInstr').textContent = step.instr;
    if ($('guidedDots')) $('guidedDots').innerHTML = GUIDED_STEPS.map(function (s, i) {
      return '<i class="' + (cov[s.id] ? 'done' : (i === guided.stepIdx ? 'on' : '')) + '"></i>';
    }).join('');
    var guideSvg = $('topPalmGuide') ? $('topPalmGuide').querySelector('svg') : null;
    if (guideSvg) guideSvg.style.transform = 'rotate(' + step.rot + 'deg)';
    if ($('topCapture')) $('topCapture').textContent = 'Capture — ' + step.name;
    if ($('topCamwrap')) { $('topCamwrap').classList.add('guided-live'); $('topCamwrap').scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  }
  function guidedStart(personId, fromStepId) {
    if (!personId || topupBusy || palmScanBusy) return;
    guided.active = true;
    guided.personId = personId;
    var cov = guidedCoverage(personId);
    if (fromStepId) {
      guided.stepIdx = Math.max(0, GUIDED_STEPS.findIndex(function (s) { return s.id === fromStepId; }));
    } else {
      var firstOpen = GUIDED_STEPS.findIndex(function (s) { return !cov[s.id]; });
      guided.stepIdx = firstOpen === -1 ? 0 : firstOpen;
    }
    guidedApplyStep();
    toast('Guided capture — ' + GUIDED_STEPS[guided.stepIdx].name + '. Position your palm, then tap Capture.');
  }
  function guidedCaptureStep() {
    if (!guided.active || topupBusy || palmScanBusy) return;
    var step = GUIDED_STEPS[guided.stepIdx];
    var personId = guided.personId;
    runTopupCapture();
    var waited = 0;
    if (guided.poll) clearInterval(guided.poll);
    guided.poll = setInterval(function () {
      waited += 400;
      if (!guided.active) { clearInterval(guided.poll); guided.poll = null; return; }
      var settled = !topupBusy && !moneyCommitBusy && $('topMsg').innerHTML !== '';
      if (!settled && waited < 150000) return;
      clearInterval(guided.poll); guided.poll = null;
      if (!settled) return; // timed out watching: the step stays current; the capture's own message stands
      var html = $('topMsg').innerHTML;
      var counted = html.indexOf('class="success"') !== -1 || html.indexOf('No new templates were added') !== -1;
      if (!counted) { toast('That view was not captured — ' + step.name + ' stays current. Try again.'); return; }
      markGuidedView(personId, step.id);
      renderCoverage(personId);
      var cov = guidedCoverage(personId);
      var next = GUIDED_STEPS.findIndex(function (s) { return !cov[s.id]; });
      if (next === -1) {
        guidedReset();
        toast('All three views captured — palm coverage 3 of 3.');
      } else {
        guided.stepIdx = next;
        guidedApplyStep();
        toast(step.name + ' captured — next: ' + GUIDED_STEPS[next].name + '.');
      }
    }, 400);
  }

  function settleCaptureReload() { moneyCommitBusy = false; checkPendingSwReload(); }
  /* ================= v97: enrolment self-check REMOVED =================
     The v85 confirm scan (a second streamed verify between
     banking and completion) is REMOVED from the enrolment path
     by the Chairman's ruling of 2026-11-29 19:23: "কনফার্ম
     স্ক্যান দরকার নেই... strengthening করায়ে নিবে" — no
     confirmation scan is needed after registration, because
     the in-dashboard Strengthen page already covers
     strengthening. Registration now completes at banking
     (bankCapturedPalm calls advanceFrom('palm') directly).
     What remains of v85: the within-burst holdout (evidence in
     the enrolment log row, computed at banking) and the
     bankHealth mark READER (B.personBankWeak guidance for
     pre-v97 profiles that carry the mark). No new enrolment
     can acquire the mark, and no verify/matching code changed.
     The within-burst holdout text helper follows. */
  function holdoutMeasuredText(h) {
    if (!h) return 'Within-burst holdout: not computed.';
    if (!h.checked) return 'Within-burst holdout: no non-picked usable burst frame was available to score, so the holdout is unchecked (no signal).';
    return 'Within-burst holdout: burst frame ' + h.frameIndex + ' (not one of the banked picks) scored EDCC ' + (typeof h.edccScore === 'number' ? h.edccScore.toFixed(3) : 'n/a') + ' (bar ' + B.PALMPRINT_THRESHOLD + ') / PalmNet ' + (typeof h.neuralScore === 'number' ? h.neuralScore.toFixed(3) : 'n/a') + ' (bar ' + B.PALMNET_THRESHOLD + ') against the banked templates — fused verdict ' + (h.verified ? 'VERIFIED' : 'NOT verified') + '.';
  }
  function runPalmCapture() {
    if (palmScanBusy) return;
    if (!enroll.details) return;
    Research.clearBuffer(); // v81 (seat-fix): a fresh capture starts with an empty research buffer
    palmScanBusy = true;
    moneyCommitBusy = true; // v71: held until the capture's outcome is fully applied
    $('palmCapture').disabled = true;
    $('palmMsg').innerHTML = '';
    var control = { cancelled: false, onFrame: function (info) { var fr = enrolSession.frame({ hasHand: info.hasHand, pose: info.pose }); enrolInds.update(info, fr); } };
    enrollControl = control;
    enrolSession.enter();
    enrolInds.reset();
    setSurfacePill('e', 'Scanning');
    /* v98 (enrolment speed — the Chairman's 4.6 s report,
       2026-11-29 23:50, against 2.1–2.6 s earlier the same
       evening): the warm gate the other three scan starts
       already had (v83) now guards enrolment too. The deep
       pre-warm starts at boot-idle and again when the enrol
       view opens, so it has the whole details step to settle —
       but nothing WAITED for it here, so a fast or cold start
       paid the leftover WASM/model/first-embed cost inside
       the capture's first analysed frames, stretching the
       watch before the burst could begin: the variance. Now
       the stream starts when the pipeline reports warm, and
       the timer starts at the gate exactly as on the other
       surfaces (v74's span, honestly re-anchored), so the
       measured capture time stays the capture itself. A
       warm-up failure ends the attempt with the detector's
       own wording and a background retry — fail-closed,
       nothing stored. */
    if (Pipeline.warmState() !== 'ready') $('palmStatus').textContent = 'Getting the scanner ready…';
    Pipeline.whenWarm().then(function (warm) {
      if (control.cancelled) { palmScanBusy = false; moneyCommitBusy = false; $('palmCapture').disabled = false; setSurfacePill('e', 'Ready'); $('palmStatus').textContent = ''; settleCaptureReload(); return; }
      if (warm !== 'ready') { Pipeline.retryWarm(); palmScanBusy = false; moneyCommitBusy = false; $('palmCapture').disabled = false; setSurfacePill('e', 'Ready'); $('palmStatus').textContent = ''; $('palmMsg').innerHTML = '<div class="error">' + esc(DETECTOR_FAIL_MSG) + ' Nothing was stored.</div>'; Snd.buzz(); settleCaptureReload(); return; }
      $('palmStatus').textContent = '';
      scanTimerStart('e', 'Captured in '); // v74: the timer starts at the gate (v83 pattern; v98 for enrol)
      // v67: no swap callback — enrolment watches on the chosen
      // camera only (auto-swap deleted, Chairman's order).
      streamEnrolPalm($('palmVideo'), $('palmStatus'), null, null, control).then(function (res) {
      palmScanBusy = false;
      scanTimerStop('e'); // v74: the capture outcome is known — freeze the capture time (banking continues below)
      setSurfacePill('e', 'Ready');
      if (res.stopped) { $('palmCapture').disabled = false; $('palmStatus').textContent = 'Capture stopped.'; settleCaptureReload(); return; }
      if (res.qualityRefusal) {
        /* v111: the capture was too dark to judge — recorded as
           a quality refusal (the spoof aggregate rides as
           evidence), never as a spoof conviction. */
        Sync.noteScan({ kind: 'enrol', profileName: '', biomId: '', result: 'Denied — Poor Light', quality: res.quality || null, spoof: spoofDiagOf(res.spoof) });
        $('palmMsg').innerHTML = '<div class="error">' + esc(res.blurRefusal ? QUALITY_BLUR_MSG : QUALITY_FAIL_MSG) + ' Nothing was stored.</div>';
        $('palmCapture').disabled = false;
        Snd.buzz();
        settleCaptureReload();
        return;
      }
      if (res.spoof && res.spoof.spoof) {
        DB.put('logs', { ts: Date.now(), personId: '', personName: '(enrolment attempt)', store: '', method: 'palm', measured: 'Spoof score ' + res.spoof.score.toFixed(2) + ' - ' + res.spoof.reasons.join('; '), result: 'Spoof / Screen Replay Detected' });
        Sync.noteScan({ kind: 'enrol', profileName: '', biomId: '', result: 'Spoof / Screen Replay Detected', spoof: spoofDiagOf(res.spoof) });
        $('palmMsg').innerHTML = '<div class="error">Spoof / Screen Replay Detected — the scan showed a screen or a recording, not a live hand (' + esc(res.spoof.reasons.join('; ')) + '). Nothing was stored. Enrolment requires the real hand, live in front of the camera.</div>';
        $('palmCapture').disabled = false;
        Snd.buzz();
        settleCaptureReload();
        return;
      }
      if (res.detectorFailed) {
        $('palmMsg').innerHTML = '<div class="error">' + esc(DETECTOR_FAIL_MSG) + ' Nothing was stored.</div>';
        $('palmCapture').disabled = false;
        Snd.buzz();
        settleCaptureReload();
        return;
      }
      if (!res.burst) {
        $('palmMsg').innerHTML = '<div class="error">No sharp open palm was captured' + (res.hint ? ' — last guidance shown: ' + esc(res.hint) : '') + '. Nothing was stored. Show one open palm to the camera, fingers spread, in good light, and hold it steady, then tap Scan Palm again — on the tap, the burst runs the moment a sharp palm is seen.</div>';
        $('palmCapture').disabled = false;
        Snd.buzz();
        settleCaptureReload();
        return;
      }
      if (!res.burst.liveness.pass) {
        $('palmMsg').innerHTML = '<div class="error">Liveness check failed: ' + esc(res.burst.liveness.reason) + ' Nothing was stored. Enrol with the real hand, held live in front of the camera.</div>';
        $('palmCapture').disabled = false;
        Snd.buzz();
        settleCaptureReload();
        return;
      }
      // v45: bank the burst's 3 sharpest time-spaced templates in
      // the packed format — the spec's single-burst banking.
      var sel = B.selectPalmprintBurstCodes(res.results);
      if (!sel) {
        $('palmMsg').innerHTML = '<div class="error">No usable open palm with readable print detail was captured in the burst. Nothing was stored. Show one open palm to the camera, fingers spread, in good light, and try again.</div>';
        $('palmCapture').disabled = false;
        settleCaptureReload();
        return;
      }
      // v51: the profile records the palm's ANATOMICAL hand —
      // the consensus of this capture's own frames (each frame
      // computed it the same way, in analysePalmFrame). null
      // when the capture could not determine one: the profile
      // then matches exactly as a pre-v51 profile until a later
      // Add Angles capture stamps it.
      var capHand = B.palmConsensusHand(res.results.map(function (r) { return r.hand; }));
      /* v80 (Gap 2) — DUPLICATE-PALM ENROLMENT GUARD (the
         Chairman's "fix this" order, 2026-11-27; the design
         filed as F-v79-3). Before anything is banked, this
         capture is judged against every OTHER profile already
         on this device with the v49 banking guard — the same
         check and the same standard bars (EDCC 0.32 /
         PalmNet 0.5895, fused OR, hand gate first) that Add
         Angles uses to prove a capture belongs to the profile
         it tops up, applied to the exact templates this
         enrolment would bank (see the Seat 1 note below). The comparison runs entirely on
         this device against the locally held banks (unsealed
         in memory by the vault at unlock — the server only
         ever holds sealed envelopes and cannot compare palms;
         that is why the guard lives here and why its refusal
         record is the server's evidence).
           guard 'pass' against another profile = this palm IS
             that profile's palm -> REFUSE: nothing is banked,
             no profile is created, enroll.palm stays empty, the
             wizard does not advance; the refusal is logged
             locally and synced as an identity-abuse event
             naming the matched profile.
           'fail' / 'uncheckable' = proceed exactly as before.
             A legacy bank the current matchers cannot score is
             uncheckable — the honest limit of the guard, stated
             in the report: it cannot refuse what it cannot read.
         Same-identity operations never reach this code:
         Strengthen / Add Angle run through openTopup against
         the SAME Biom ID, and re-registration replaces the
         same identity's bank — neither is an enrolment. The
         hand gate inside the guard keeps the two-hands-two-
         identities setup working: the other hand fails the
         gate and enrols as its own identity, as designed. */
      /* v80 Seat 1 fix: the guard judges the exact material
         that WOULD be banked — sel.codes (the burst's picked
         EDCC templates) and the PalmNet embeddings of the
         picked frames (sel.picks) — not a different frame set,
         so a refusal is always about the templates that were
         about to be stored. The embeddings are computed once
         here and shared with bankCapturedPalm below. (The
         topup guard deliberately differs: a topup banks the
         session's candidate set itself, so it judges that
         set.) */
      enrolBankQuality = bankqForBurst(sel, res.results, null); // G1: advisory bank-quality record for this bank (never judged)
      var pickRois = (sel.picks || []).map(function (i) { return res.results[i] && res.results[i].roi; }).filter(function (r) { return !!r; });
      var bankEmbedsPromise = PalmNet.embedRois(pickRois);
      /* v97 (enrolment speed): the within-burst holdout frame is
         chosen and its embedding started HERE, alongside the bank
         embeds — not inside bankCapturedPalm after the bank
         embeds have resolved, where it used to add a whole
         serial embed round-trip to the end of banking. The
         holdout frame, its check and its bars are unchanged;
         only the embedding's start moves earlier (and on the
         common path it is already cached from the burst-time
         speculative embed in recordBurstAnalysed). */
      var holdoutFrame = B.burstHoldoutFrame(res.results, sel);
      var holdoutEmbPromise = holdoutFrame ? PalmNet.embedRois([holdoutFrame.roi]) : Promise.resolve([]);
      /* v80 Seat 1 fix: the chain is RETURNED and CAUGHT — a
         storage failure here must never wedge enrolment with
         the button disabled and the reload unsettled; the
         catch fails visibly, stores nothing and settles,
         exactly like every other outcome path. The refusal
         decision itself is B.enrolmentDuplicateVerdict (the
         Seat 3 refusal standard in biometrics.js), not the
         topup guard's raw pass. */
      DB.all('people').then(function (people) {
        var others = (people || []).filter(function (p) { return p && p.palmProfile && B.palmprintProfileSane(p.palmProfile); });
        if (!others.length) { bankCapturedPalm(); return; }
        return bankEmbedsPromise.then(function (cembs) {
          var cgood = (cembs || []).filter(function (e) { return !!e; });
          var dup = null, dupGuard = null, dupBasis = null;
          for (var oi = 0; oi < others.length; oi++) {
            var v = B.enrolmentDuplicateVerdict(others[oi].palmProfile, { edccProbes: sel.codes, neuralEmbeddings: cgood, hand: capHand });
            if (v.refuse) { dup = others[oi]; dupGuard = v.guard; dupBasis = v.basis; break; }
          }
          if (!dup) { bankCapturedPalm(); return; }
          var dupMeasured = 'Enrolment refused: the captured palm verified against the existing profile for ' + dup.name + ' (' + dup.id + ')' +
            (dupGuard.edccChecked && typeof dupGuard.edccScore === 'number' ? ' — EDCC ' + dupGuard.edccScore.toFixed(3) + ' (bar ' + B.PALMPRINT_THRESHOLD + ')' : '') +
            (dupGuard.neuralChecked && typeof dupGuard.neuralScore === 'number' ? ' — PalmNet ' + dupGuard.neuralScore.toFixed(3) + ' (bar ' + B.PALMNET_THRESHOLD + ')' : '') +
            ' — refusal basis ' + dupBasis + '. Nothing was stored.';
          DB.put('logs', { ts: Date.now(), personId: dup.id, personName: dup.name, store: '', method: 'palm', measured: dupMeasured, result: 'Enrolment Refused — Duplicate Palm' });
          Sync.noteScan({ kind: 'enrol', profileName: '', biomId: dup.id, hand: capHand, edccScore: dupGuard.edccChecked ? dupGuard.edccScore : null, palmnetScore: dupGuard.neuralChecked ? dupGuard.neuralScore : null, result: 'Enrolment Refused — Duplicate Palm' });
          $('palmMsg').innerHTML = '<div class="error">This palm is already registered on this device — it matches the existing profile for ' + esc(dup.name) + ' (' + esc(dup.id) + '), and one palm can only be enrolled once. Nothing was stored and no new profile was created. If this is the same person, use their existing profile — strengthen it from My Account, Palm Identity, instead of enrolling again. If it is a different person, their other hand counts as a separate identity, or enrol them on a device that does not already hold this palm.</div>';
          $('palmCapture').disabled = false;
          Snd.buzz();
          settleCaptureReload();
        });
      }).catch(function () {
        $('palmMsg').innerHTML = '<div class="error">The duplicate-palm check could not be completed, so nothing was stored. Please try the capture again.</div>';
        $('palmCapture').disabled = false;
        settleCaptureReload();
      });
      function bankCapturedPalm() {
      enroll.palm = { v: 4, format: B.PALMPRINT_FORMAT, codes: sel.codes, hand: capHand, encoderVersion: ENCODER_VERSION }; // v114: every newly written bank carries the encoder stamp
      // v47: bank PalmNet neural embeddings from the SAME frames
      // the EDCC burst banked (sel.picks are their indices into
      // res.results), so a new profile carries both template
      // types from one capture. Fail-soft: if the neural runtime
      // cannot produce embeddings, the enrolment still completes
      // EDCC-only and the Registry offers a Neural Scan for this
      // profile later — the message below states which happened.
      // v80: pickRois and the embeddings promise are computed
      // once above (the enrolment guard shares them).
      bankEmbedsPromise.then(function (embs) {
        var good = (embs || []).filter(function (e) { return !!e; });
        var bank = good.length ? B.palmnetBankFromEmbeddings(good) : null;
        var neuralNote;
        if (bank) {
          enroll.palm.neural = bank;
          neuralNote = ' PalmNet neural embeddings banked too (' + bank.embeddings.length + '), so this palm can also match through the neural matcher.';
        } else {
          neuralNote = ' PalmNet neural embeddings were not banked (' + (PalmNet.state === 'failed' ? PalmNet.failReason : 'the neural runtime did not produce embeddings') + ') — this palm verifies by EDCC, and the Registry will offer a Neural Scan to add them.';
        }
        /* v85: WITHIN-BURST HOLDOUT — score one non-picked burst
           frame against the bank just built (B.burstHoldoutCheck;
           the frame's PalmNet embedding is computed from data
           already in hand — no extra camera time). The result
           is evidence only: it rides the success text below and
           the enrolment's log row. v97: the holdout frame is
           picked and its embedding started beside the bank
           embeds above (holdoutEmbPromise), not here — the
           check itself, its frame and its bars are unchanged. */
        return holdoutEmbPromise.then(function (hembs) {
          enrollHoldout = B.burstHoldoutCheck(holdoutFrame, enroll.palm, (hembs || []).filter(function (e) { return !!e; }));
          Cam.stop();
          $('palmStatus').textContent = 'Palm captured.';
          // v51: the enrolment states which hand was recorded —
          // from now on the OTHER hand is a different identity to
          // this profile and will not match it.
          var handNote = capHand
            ? ' ' + (capHand === 'left' ? 'Left' : 'Right') + ' palm recorded — this profile is the ' + capHand + ' hand; the other hand will not match it.'
            : ' The hand (left or right) could not be determined from this capture, so this profile is not hand-stamped yet — a later Add Angles capture will record it.';
          $('palmMsg').innerHTML = '<div class="success">Palm enrolled in ' + (res.elapsedMs / 1000).toFixed(1) + ' s: one 900 ms burst (' + res.burst.frames + ' frames) banked ' + sel.codes.length + ' palmprint templates (bit-packed EDCC — the palm\'s own print pattern), and passive liveness passed (natural micro-shift ' + (res.burst.liveness.microShift * 100).toFixed(1) + '% across the burst).' + esc(neuralNote) + esc(handNote) + ' ' + esc(holdoutMeasuredText(enrollHoldout)) + '</div>';
          Snd.chime();
          Snd.speak('Palm captured');
          /* v97 (Chairman's ruling, 2026-11-29 19:23 —
             "কনফার্ম স্ক্যান দরকার নেই... strengthening করায়ে
             নিবে"): the v85 self-check no longer sits between
             banking and completion. Registration COMPLETES at
             banking: the in-dashboard Strengthen page already
             covers strengthening, so no confirm scan is asked
             for here. advanceFrom('palm') runs exactly as it
             did through the self-check's own finish path. */
          advanceFrom('palm');
          settleCaptureReload(); // v71: enrolment outcome fully applied
        });
      });
      }
    }).catch(function (e) {
      palmScanBusy = false;
      scanTimerStop('e'); // v74
      $('palmCapture').disabled = false;
      $('palmMsg').innerHTML = '<div class="error">Palm capture failed: ' + esc(e && e.message ? e.message : e) + ' Nothing was stored.</div>';
      settleCaptureReload();
    });
    }); // v98: closes the warm-gate continuation opened above
  }
  $('palmCapture').addEventListener('click', runPalmCapture);
  /* ---------------- v118 enrolment Safety hand --------------------------
     The optional step between banking and minting (the offer
     itself is raised in finishEnrollment). The capture is the
     enrolment burst machinery itself (streamEnrolPalm) run on
     this step's own camera card, banking into
     enrollDuress.bank — the same burst selection and the same
     PalmNet banking as the main palm, WITHOUT the same-person
     guard the Strengthen capture uses: the Safety hand is the
     OTHER hand by design, and a capture of the main hand is
     refused here with a plain retry line instead. The banked
     shape is the sync core's list pair ({ edccCodes,
     neuralEmbeddings }); the vault seals it exactly like the
     main bank when the person is stored. */
  var enrollDuress = { offered: false, bank: null, fail: null, control: null };
  function showEnrollSafetyStep() {
    $('enroll-palm').classList.add('hidden');
    $('enroll-safety').classList.remove('hidden');
    $('safetyMsg').innerHTML = '';
    $('safetyStatus').textContent = 'Camera not started.';
    $('enroll-safety').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function startSafetyCamera() {
    return Cam.start($('safetyVideo'), camFacing.enrollPalm, 'enrollPalm').then(function () {
      Pipeline.enterScanView();
      $('safetyScan').disabled = false;
      $('safetyStatus').textContent = '';
    }).catch(function (e) { $('safetyMsg').innerHTML = cameraErrorHTML(e); $('safetyStatus').textContent = 'Camera blocked.'; });
  }
  function finishEnrollAfterSafety() {
    $('enroll-safety').classList.add('hidden');
    Cam.stop();
    mintEnrolledPerson(enrollDuress.fail);
  }
  function runSafetyCapture() {
    if (palmScanBusy) return;
    if (!enroll.palm) return;
    Research.clearBuffer();
    palmScanBusy = true;
    moneyCommitBusy = true; // v71 discipline: held until the outcome is fully applied
    $('safetyScan').disabled = true;
    $('safetyMsg').innerHTML = '';
    var control = { cancelled: false, onFrame: function () {} };
    enrollDuress.control = control;
    if (Pipeline.warmState() !== 'ready') $('safetyStatus').textContent = 'Getting the scanner ready…';
    Pipeline.whenWarm().then(function (warm) {
      if (control.cancelled) { palmScanBusy = false; $('safetyScan').disabled = false; settleCaptureReload(); return; }
      if (warm !== 'ready') { Pipeline.retryWarm(); palmScanBusy = false; $('safetyScan').disabled = false; $('safetyStatus').textContent = ''; $('safetyMsg').innerHTML = '<div class="error">' + esc(DETECTOR_FAIL_MSG) + ' Nothing was stored.</div>'; Snd.buzz(); settleCaptureReload(); return; }
      $('safetyStatus').textContent = '';
      return streamEnrolPalm($('safetyVideo'), $('safetyStatus'), null, null, control).then(function (res) {
        palmScanBusy = false;
        if (res.stopped) { $('safetyScan').disabled = false; $('safetyStatus').textContent = 'Capture stopped.'; settleCaptureReload(); return; }
        if (res.qualityRefusal) {
          $('safetyMsg').innerHTML = '<div class="error">' + esc(res.blurRefusal ? QUALITY_BLUR_MSG : QUALITY_FAIL_MSG) + ' Nothing was stored.</div>';
          $('safetyScan').disabled = false; Snd.buzz(); settleCaptureReload(); return;
        }
        if (res.spoof && res.spoof.spoof) {
          $('safetyMsg').innerHTML = '<div class="error">Spoof / Screen Replay Detected — the scan showed a screen or a recording, not a live hand. Nothing was stored. The Safety hand must be your real other hand, live in front of the camera.</div>';
          $('safetyScan').disabled = false; Snd.buzz(); settleCaptureReload(); return;
        }
        if (res.detectorFailed) {
          $('safetyMsg').innerHTML = '<div class="error">' + esc(DETECTOR_FAIL_MSG) + ' Nothing was stored.</div>';
          $('safetyScan').disabled = false; Snd.buzz(); settleCaptureReload(); return;
        }
        if (!res.burst) {
          $('safetyMsg').innerHTML = '<div class="error">No sharp open palm was captured' + (res.hint ? ' — last guidance shown: ' + esc(res.hint) : '') + '. Nothing was stored. Show your OTHER open palm to the camera, fingers spread, in good light, and hold it steady, then tap Scan again.</div>';
          $('safetyScan').disabled = false; Snd.buzz(); settleCaptureReload(); return;
        }
        if (!res.burst.liveness.pass) {
          $('safetyMsg').innerHTML = '<div class="error">Liveness check failed: ' + esc(res.burst.liveness.reason) + ' Nothing was stored. Use your real hand, held live in front of the camera.</div>';
          $('safetyScan').disabled = false; Snd.buzz(); settleCaptureReload(); return;
        }
        var sel = B.selectPalmprintBurstCodes(res.results);
        if (!sel) {
          $('safetyMsg').innerHTML = '<div class="error">No usable open palm with readable print detail was captured in the burst. Nothing was stored. Show your other palm in good light and try again.</div>';
          $('safetyScan').disabled = false; settleCaptureReload(); return;
        }
        /* The Safety hand is the OTHER hand: a capture of the
           main hand (both hands known) is refused with a plain
           retry line — a Safety hand identical to the main
           palm would protect nobody. */
        var capHand = B.palmConsensusHand(res.results.map(function (r) { return r.hand; }));
        var mainHand = B.palmProfileHand(enroll.palm);
        if (capHand && mainHand && capHand === mainHand) {
          $('safetyMsg').innerHTML = '<div class="error">That was the same hand as your main palm. The Safety hand must be your other hand — show your other palm and scan again.</div>';
          $('safetyScan').disabled = false; Snd.buzz(); settleCaptureReload(); return;
        }
        var pickRois = (sel.picks || []).map(function (i) { return res.results[i] && res.results[i].roi; }).filter(function (r) { return !!r; });
        return PalmNet.embedRois(pickRois).then(function (embs) {
          var good = (embs || []).filter(function (e) { return !!e; });
          var bank = good.length ? B.palmnetBankFromEmbeddings(good) : null;
          enrollDuress.bank = { edccCodes: sel.codes.slice(), neuralEmbeddings: bank ? bank.embeddings.slice() : [] };
          $('safetyStatus').textContent = 'Safety hand captured.';
          $('safetyMsg').innerHTML = '<div class="success">Safety hand enrolled' + (capHand ? ' — your ' + capHand + ' hand' : '') + '. Your registration is finishing now.</div>';
          Snd.chime();
          settleCaptureReload();
          finishEnrollAfterSafety();
        });
      });
    }).catch(function (e) {
      palmScanBusy = false;
      $('safetyScan').disabled = false;
      $('safetyMsg').innerHTML = '<div class="error">Safety hand capture failed: ' + esc(e && e.message ? e.message : e) + ' Nothing was stored.</div>';
      settleCaptureReload();
    });
  }
  $('safetyStart').addEventListener('click', function () { startSafetyCamera(); });
  $('safetyScan').addEventListener('click', runSafetyCapture);
  $('safetySkip').addEventListener('click', function () {
    if (palmScanBusy) return;
    enrollDuress.bank = null;
    finishEnrollAfterSafety();
  });
  /* ---------------- Palm Loyalty (v86) -----------------------------------
     Phase A Step 8.1, app-side half (CD-5): points are an
     append-only EVENT LEDGER on the person record
     (person.loyaltyEvents; the pure ledger rules live in
     biometrics.js — B.loyaltyBalance / B.loyaltyAppendEvent /
     B.loyaltyStreak). The balance is COMPUTED from the events;
     person.loyaltyPoints is a cached display value that every
     append recomputes and writes back, so profile sync carries
     the balance exactly as it did before v86.
     LOYALTY_CONFIG is the ONE place loyalty numbers live. The
     two earn parameters below are the EXISTING shipped behaviour
     (a verified visit scan earns 5; a payment earns 1 point per
     BDT 10 of the created transaction) — kept, not re-decided.
     The streak milestone is the Duolingo-note design parameter
     (consecutive-WEEK activity; reaching it earns one streak
     freeze). ABSENT BY DESIGN — the Chairman's unmade D3
     decisions, invented nowhere in this build: the point's BDT
     value, point expiry, tier names/thresholds, the merchant
     funding rate, and any per-day visit-earn cap. Until D3
     exists, no surface quotes a value or an expiry, there are
     no tiers, points cannot be spent (the ledger supports
     'redeem' events structurally; no redemption UI is built),
     and the visit earn stays uncapped — now auditable through
     the ledger. Merchant offers are data in LOYALTY_CONFIG
     .offers, which ships EMPTY: the loyalty surface renders
     whatever a merchant funds, and an honest empty state until
     then. No platform-funded promise exists anywhere. */
  var LOYALTY_CONFIG = {
    visitPoints: 5,
    paymentEarnDivisor: 10,
    streakMilestoneWeeks: 4,
    offers: []
  };
  var loyaltySeq = 0;
  /* The balance a surface should show: computed from the ledger
     whenever the person has events (refreshing the cache in
     memory so it can never drift from the ledger's truth), the
     cached value while the ledger is still empty (pre-migration
     records, brand-new enrolments). */
  function loyaltyBalanceOf(person) {
    if (person && Array.isArray(person.loyaltyEvents) && person.loyaltyEvents.length) {
      var bal = B.loyaltyBalance(person.loyaltyEvents);
      if (person.loyaltyPoints !== bal) person.loyaltyPoints = bal;
      return bal;
    }
    return Number(person && person.loyaltyPoints || 0);
  }
  /* THE earn path — every loyalty credit in the app goes through
     this one function, which appends the event and lets
     B.loyaltyAppendEvent recompute the cached balance. Callers
     keep the v59 D6 ordering exactly: this is invoked only at
     the points in each flow where points are credited today —
     after a verified visit scan, and after a payment record
     exists — never on a refused or failed payment. The earn is
     post-verdict in every flow, so it adds no scan time. */
  function loyaltyEarn(person, points, reason, opts) {
    opts = opts || {};
    if (!person || !(Number(points) > 0)) return loyaltyBalanceOf(person);
    loyaltySeq++;
    var ev = {
      eventId: 'loy-' + String(person.id) + '-' + Date.now().toString(36) + '-' + loyaltySeq + '-' + Math.floor(Math.random() * 1679616).toString(36),
      biomId: person.id, type: 'earn', points: Number(points), reason: reason, ts: Date.now()
    };
    if (opts.refIntentId) ev.refIntentId = opts.refIntentId;
    if (opts.scanRef) ev.scanRef = opts.scanRef;
    B.loyaltyAppendEvent(person, ev);
    return Number(person.loyaltyPoints || 0);
  }
  function loyaltyReasonLabel(reason) {
    if (reason === 'visit') return 'Visit scan';
    if (reason === 'payment') return 'Biom Pay payment';
    if (reason === 'opening') return 'Opening balance';
    if (reason === 'adjust') return 'Adjustment';
    return 'Points';
  }
  /* The Palm Loyalty section (My Account): computed balance,
     the weekly streak with its freeze state, how it works —
     factual mechanics only: NO point value and NO expiry are
     quoted anywhere, because neither is set (D3) — and the
     recent ledger events with their signed direction, plus
     merchant offers rendered from LOYALTY_CONFIG.offers
     (empty state while none is funded). v100 (Chairman's
     clutter order, 2026-11-30 01:21): the explanatory copy is
     cut to the minimal-copy rule — the two earn facts in one
     line, the freeze rule in one line; the counting-method
     and programme-announcement prose is gone. */
  function loyaltySectionHTML(me) {
    var bal = loyaltyBalanceOf(me);
    var events = (me && Array.isArray(me.loyaltyEvents)) ? me.loyaltyEvents : [];
    var streak = B.loyaltyStreak(events, Date.now(), LOYALTY_CONFIG.streakMilestoneWeeks);
    var html = '<div class="kv"><b>Points balance:</b> <span class="num">' + bal.toLocaleString() + ' pts</span></div>';
    html += '<p class="sub" style="margin:10px 0 0">Every time a shop scans your palm, you earn points. Paying with Biom Pay earns points too. Shops will announce what the points can be used for.</p>';
    html += '<div class="kv" style="margin-top:12px"><b>Weekly palm streak:</b> ' + streak.weeks + (streak.weeks === 1 ? ' week' : ' weeks');
    if (streak.freezesHeld > 0) html += '<br><b>Streak freeze:</b> 1 held — it covers one missed week automatically.';
    else html += '<br><span style="color:var(--muted)">Streak freeze: none held — reach ' + LOYALTY_CONFIG.streakMilestoneWeeks + ' weeks in a row to earn one; it covers a missed week. Freezes are earned, never bought.</span>';
    html += '</div>';
    html += '<h3 style="margin:16px 0 8px">Points statement</h3>';
    if (!events.length) {
      html += '<p class="sub" style="margin:0">No points activity yet.</p>';
    } else {
      var rows = '';
      var recent = events.slice(-10).reverse();
      recent.forEach(function (ev) {
        var signed = B.loyaltySignedPoints(ev);
        var when = ev.ts > 0 ? new Date(ev.ts).toLocaleDateString() + ' ' + new Date(ev.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Carried into the ledger at the v86 update';
        rows += '<div class="wrow"><span class="wrow-k">' + esc(loyaltyReasonLabel(ev.reason)) + '<br><span style="color:var(--muted);font-weight:normal">' + esc(when) + '</span></span><span class="wrow-v num">' + (signed >= 0 ? '+' : '−') + Math.abs(signed).toLocaleString() + ' pts</span></div>';
      });
      html += rows;
      if (events.length > recent.length) html += '<p class="sub" style="margin:8px 0 0">Showing the ' + recent.length + ' most recent of ' + events.length + ' records.</p>';
    }
    html += '<h3 style="margin:16px 0 8px">Merchant offers</h3>';
    var offers = Array.isArray(LOYALTY_CONFIG.offers) ? LOYALTY_CONFIG.offers : [];
    if (!offers.length) {
      html += '<p class="sub" style="margin:0">No merchant offers yet — offers appear here when a shop funds one.</p>';
    } else {
      offers.forEach(function (o) {
        html += '<div class="wrow"><span class="wrow-k"><b>' + esc(o.title || 'Merchant offer') + '</b>' + (o.merchant ? '<br><span style="color:var(--muted);font-weight:normal">' + esc(o.merchant) + '</span>' : '') + '</span><span class="wrow-v">' + esc(o.text || '') + '</span></div>';
      });
    }
    return html;
  }

  /* ---------------- Terminal --------------------------------------------- */
  var termPeopleCache = [];
  function renderTermPeople() {
    var q = ($('termSearch').value || '').toLowerCase();
    var current = $('termPerson').value;
    var list = termPeopleCache.filter(function (p) {
      return !q || p.name.toLowerCase().indexOf(q) >= 0 || p.id.toLowerCase().indexOf(q) >= 0 || (p.phone || '').indexOf(q) >= 0;
    });
    $('termPerson').innerHTML = list.length
      ? list.map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.name) + ' — ' + esc(p.id) + '</option>'; }).join('')
      : '<option value="">' + (termPeopleCache.length ? 'No one matches that search' : 'No one enrolled on this device yet') + '</option>';
    if (list.some(function (p) { return p.id === current; })) $('termPerson').value = current;
    else if (list.length) $('termPerson').value = list[0].id; // first fill: select the first person explicitly - an innerHTML rebuild can otherwise leave the dropdown showing a name while its value stays empty (found by the 2026-11-20 end-to-end test)
    fillTermMethodNote();
  }
  function fillTerminalPeople() {
    /* v63: the terminal is an owner surface — in customer mode
       its DOM is detached and it is never populated. */
    if (!FaceMode.isOwner()) return Promise.resolve();
    return loadTerminalPeople();
  }
  function loadTerminalPeople() {
    return DB.all('people').then(function (people) {
      termPeopleCache = people;
      renderTermPeople();
    });
  }
  /* v67: the terminal's people load for whichever face may
     use it — the owner face, or the merchant role (where the
     role layer has re-attached the terminal page). In the
     plain customer role it stays a no-op, exactly as v63. */
  function ensureTerminalPeople() {
    if (!FaceMode.isOwner() && !RoleMode.isMerchant()) return Promise.resolve();
    return loadTerminalPeople();
  }
  // Palm-only: the note states the selected person's palm status.
  function fillTermMethodNote() {
    var person = termPeopleCache.find(function (p) { return p.id === $('termPerson').value; }) || null;
    $('termMethodNote').textContent = person
      ? (personHasMethod(person) ? person.name + ' enrolled: Palm — Palmprint.' : (B.palmprintProfileFormat(person.palmProfile) === 'legacy' ? person.name + ' — Palm re-scan needed: this palm was enrolled in the previous template format. Re-scan it from the Registry (Re-scan Palm) before scanning works.' : person.name + ' has no usable palm enrolled - re-enroll this person first.'))
      : '';
    $('termScan').disabled = true;
    syncCamToggle('terminal');
    refreshFlashUi('terminal');
    applyMirror('termVideo', camFacing[termFacingKey()]);
  }
  function personHasMethod(person) {
    // An enrollment only counts if the stored data is present AND sane -
    // a missing, empty or degenerate profile can never be verified against.
    if (!person) return false;
    return B.palmprintProfileSane(person.palmProfile);
  }
  function notEnrolledMessage(person) {
    if (person && B.palmprintProfileFormat(person.palmProfile) === 'legacy') {
      return 'Palm re-scan needed: this palm was enrolled in the previous template format, which the current packed matcher cannot read. Re-scan it from the Registry (Re-scan Palm) — one burst re-banks it, and nothing else about this person changes.';
    }
    return 'This person has no usable palmprint enrolled - re-enroll this person first.';
  }
  function getTerminalPerson() {
    var personId = $('termPerson').value;
    return DB.all('people').then(function (people) {
      return people.find(function (p) { return p.id === personId; }) || null;
    });
  }
  /* v43 hands-free terminal: a scan session governs the view —
     it tracks hand stability, enforces the post-verdict cooldown
     (no second verdict can fire inside it, so one presentation is
     never processed twice), and Next Customer re-arms instantly. */
  var termSession = B.createScanSession();
  var termControl = null;
  /* v74 (Seat 1 re-review): runTermScan's in-flight claim — set
     synchronously at the SCAN tap, before the registry lookup,
     so a second tap during the lookup window returns without
     touching the running scan's timer. Round 2 of the re-review
     showed the claim must be held for the WHOLE invocation —
     tap to that invocation's settle — because the verdict's
     log/payment writes continue after both scan guards drop:
     the claim is a per-invocation TOKEN (an object only that
     invocation captured), and the settle handler acts only
     when the live claim is still its own token, so a stale
     chain can never reset, stop or release a newer scan's
     timer or claim. */
  var termScanClaim = null;
  function cancelTermScan() { if (termControl) termControl.cancelled = true; }
  /* v58 MANUAL SCAN: entering the terminal ARMS it — the
     session is entered and the camera opens on the selected
     customer, but no scan runs until SCAN is tapped. (At v57
     this function auto-started the scan itself; the Chairman's
     2026-11-25 order retired that: a sudden scan catches the
     palm half-positioned and reads as a spoof / not-verified
     failure.) */
  function maybeArmTerminal() {
    if (!$('page-terminal').classList.contains('active')) return;
    termSession.enter();
    var person = termPeopleCache.find(function (p) { return p.id === $('termPerson').value; }) || null;
    if (!person || !personHasMethod(person)) return;
    if (palmScanBusy) return;
    startTermCamera();
  }
  $('termPerson').addEventListener('change', function () {
    // A different customer: cancel any running scan silently,
    // re-arm the session, and open the camera for the new
    // customer — armed, not scanning (v58).
    cancelTermScan();
    termSession.reset();
    scanTimerReset('t'); // v74: a different customer starts from a blank timer
    $('termNext').classList.add('hidden');
    fillTermMethodNote();
    startTermCamera();
  });
  $('termSearch').addEventListener('input', debounce(renderTermPeople, 150)); // v77: debounced (was: full re-render per keystroke)
  function startTermCamera() {
    var status = $('termStatus');
    /* v83: arming the terminal is also the warm-up retry —
       after a failed warm-up, Start Camera (or a customer
       change, which lands here too) runs the warm-up again
       instead of leaving the terminal held until an app
       restart. No-op unless the warm state is 'failed'. */
    Pipeline.retryWarm();
    getTerminalPerson().then(function (person) {
      if (!person) { $('termResult').innerHTML = '<div class="error">Select an enrolled person first. Enroll on this device if the registry is empty.</div>'; return; }
      if (!personHasMethod(person)) {
        Cam.stop();
        $('termScan').disabled = true;
        status.textContent = 'Camera not started.';
        $('termResult').innerHTML = '<div class="error">' + notEnrolledMessage(person) + '</div>';
        return;
      }
      Cam.start($('termVideo'), camFacing[termFacingKey()], termFacingKey()).then(function () {
        Pipeline.enterScanView();
        // v58 MANUAL SCAN: the camera opening never starts the
        // scan. The terminal is armed — the customer positions
        // an open palm in the frame, then SCAN is tapped and
        // Show & Pay reads the palm as it streams, exactly as
        // before. (v43-v57 auto-started here; retired by the
        // Chairman's 2026-11-25 order.)
        /* v83: the armed state also reflects the pipeline warm
           state (Pipeline.warmState). Warm: the v58 armed state
           above, unchanged. Still warming: SCAN stays held and
           the status says the scanner is getting ready — the
           wait happens HERE, while the operator is still
           keying the amount and the customer is approaching,
           not inside the timed scan (the v82 tail). The camera
           itself has been live since the view opened (the v58
           arm), so its exposure settles over the same window.
           Warm-up failed: the surface says so with the
           detector's own honest wording and SCAN stays held;
           Start Camera retries the warm-up. The camera preview
           analyses nothing while held (v58) and no frame is
           captured, tapped or collected before a scan starts —
           the v81 consent gates are exactly where they were. */
        var warmNow = Pipeline.warmState();
        if (warmNow === 'ready') {
          $('termScan').disabled = false;
          status.textContent = ''; // 2026-11-29 22:21: camera-block instruction line removed (Chairman's order)
          return;
        }
        $('termScan').disabled = true;
        if (warmNow === 'failed') {
          /* v83 board fix (Design seat, FIX-B/FIX-C): the pill
             matches the held state, and the result area carries
             the arm variant of the detector wording (the retry
             here is Start Camera, not a scan). */
          setSurfacePill('t', 'Not ready');
          status.textContent = 'Scanner not ready — tap Start Camera to try again.';
          $('termResult').innerHTML = '<div class="error">' + DETECTOR_FAIL_ARM_MSG + '</div>';
          return;
        }
        setSurfacePill('t', 'Getting ready');
        status.textContent = 'Camera on — the scanner is getting ready, just a moment…';
        Pipeline.whenWarm().then(function () {
          // A view change, a running scan or a different
          // camera owns the surface by now — this continuation
          // stands down in all three cases.
          if (!$('page-terminal').classList.contains('active')) return;
          if (palmScanBusy || termScanClaim) return;
          if (!(Cam.stream && Cam.video === $('termVideo'))) return;
          /* v83 app-seat fix (review 2, F1): the search box can
             silently change the selected person while warming
             (renderTermPeople + fillTermMethodNote, no change
             event, no camera restart) — never enable SCAN for
             a person who has no usable palm. */
          var sel = termPeopleCache.find(function (p) { return p.id === $('termPerson').value; }) || null;
          if (!sel || !personHasMethod(sel)) return;
          if (Pipeline.warmState() === 'ready') {
            $('termScan').disabled = false;
            /* v83 board fix (Design seat, FIX-B): restore the
               armed pill the warming state replaced. */
            setSurfacePill('t', 'Ready');
            status.textContent = ''; // 2026-11-29 22:21: camera-block instruction line removed (Chairman's order)
          } else {
            /* v83 board fix (Design seat, FIX-B/FIX-C): held
               failed state — pill + arm wording, as above. */
            setSurfacePill('t', 'Not ready');
            status.textContent = 'Scanner not ready — tap Start Camera to try again.';
            $('termResult').innerHTML = '<div class="error">' + DETECTOR_FAIL_ARM_MSG + '</div>';
          }
        });
      }).catch(function (e) { $('termResult').innerHTML = cameraErrorHTML(e); status.textContent = 'Camera blocked.'; });
    });
  }
  $('termStart').addEventListener('click', startTermCamera);
  camRestarters.terminal = startTermCamera;
  $('termNext').addEventListener('click', function () {
    // Next Customer: instant clean reset — verdict card cleared,
    // cooldown cleared, and the terminal re-ARMED for the next
    // presentation. v58: it does not start the next scan — the
    // customer positions their palm, then SCAN is tapped.
    termSession.reset();
    scanTimerReset('t'); // v74: the next customer starts from a blank timer
    $('termNext').classList.add('hidden');
    $('termResult').innerHTML = '';
    $('termStatus').textContent = 'Ready — tap SCAN when the next customer has positioned their palm.';
    if (!(Cam.stream && Cam.video === $('termVideo'))) startTermCamera();
  });

  function logVerification(person, method, measured, result) {
    // v49: the log write is best-effort — it must never gate the
    // verdict card. A wedged store (now bounded in DB.put) rejects
    // here and the terminal still renders its verdict.
    // v67: the store is read through a guard — in the customer
    // face the terminal page (and its store select) is detached
    // from the DOM, so the bare read threw and a refused wallet
    // scan surfaced as a script error instead of its verdict
    // (found by the v67 gate's wrong-palm authorisation test).
    // Terminal scans, which own the select, record it exactly
    // as before; wallet scans record no store, as they mean.
    var storeEl = $('termStore');
    return DB.put('logs', { ts: Date.now(), personId: person.id, personName: person.name, store: storeEl ? storeEl.value : '', method: method, measured: measured, result: result }).catch(function () { return null; });
  }

  /* ---------------- Field Test Mode (v18) -------------------------------
     When ON, every terminal palm scan also writes a field-test record
     (kind 'fieldtest' in the logs store): camera, auto lighting tag,
     genuine score, highest score against any OTHER enrolled palm,
     liveness result, operator-set attempt type, and the outcome. The
     Logs panel turns those records into GAR / FAR / spoof-rejection
     metrics and the exportable CSV via the pure functions in
     biometrics.js, so screen, CSV and tests always agree. */
  function fieldModeOn() { try { return localStorage.getItem('biomFieldMode') === '1'; } catch (e) { return false; } }
  function setFieldMode(on) {
    try { localStorage.setItem('biomFieldMode', on ? '1' : '0'); } catch (e) {}
    if ($('fieldModeToggle')) $('fieldModeToggle').checked = on;
    if ($('fieldModeToggle2')) $('fieldModeToggle2').checked = on;
    if ($('fieldRow')) $('fieldRow').classList.toggle('hidden', !on);
  }
  /* Exhaustive shift logging (v45, spec section 3): a Field Test
     sub-toggle — when ON the matcher evaluates all five shifts for
     every pair and each scan's measured text carries the per-shift
     log. Both checkbox copies stay in sync. */
  function setFieldExhaustive(on) {
    try { localStorage.setItem('biomFieldExhaustive', on ? '1' : '0'); } catch (e) {}
    if ($('fieldExhaustiveToggle')) $('fieldExhaustiveToggle').checked = on;
    if ($('fieldExhaustiveToggle2')) $('fieldExhaustiveToggle2').checked = on;
  }
  function currentCameraTag(viewKey) {
    try {
      var track = Cam.stream && Cam.stream.getVideoTracks()[0];
      var f = track && track.getSettings && track.getSettings().facingMode;
      if (f === 'user') return 'front';
      if (f === 'environment') return 'back';
    } catch (e) {}
    return camFacing[viewKey] === 'environment' ? 'back' : 'front';
  }
  function writeFieldRecord(rec) {
    rec.kind = 'fieldtest';
    return DB.put('logs', rec).then(function () { renderFieldPanel(); });
  }

  function runTermScan() {
    /* v74 (Seat 1 re-review): a scan (or this tap's own lookup)
       is already in flight — a second tap changes nothing and
       must not touch the running scan's timer. The claim is a
       token this invocation alone holds until its own settle:
       a tap during the verdict/log/payment window after the
       verdict also returns here, because the session is not
       over until the chain settles. */
    if (termScanClaim || palmScanBusy) return;
    var myClaim = {};
    termScanClaim = myClaim;
    var tookOver = false; // did this invocation reach the scan proper?
    function releaseClaim() { if (termScanClaim === myClaim) termScanClaim = null; }
    var personId = $('termPerson').value;
    var method = 'palm';
    var amount = Number($('termAmount').value || 0);
    $('termNext').classList.add('hidden');
    /* v83: the invocation's control exists from the tap, so
       leaving the view or changing the customer during the
       warm wait below cancels THIS invocation through
       cancelTermScan — before v83 the control was created
       after the registry lookup, and a cancel in that window
       landed on a previous scan's control. */
    var control = { cancelled: false, onFrame: function (info) { var fr = termSession.frame({ hasHand: info.hasHand, pose: info.pose }); termInds.update(info, fr); } };
    termControl = control;
    if (Pipeline.warmState() !== 'ready') {
      /* v83 board fix (Product Manager seat, FIX-D): plain
         wording, aligned to the arm state — no "palm engine",
         no "warm" as an operator-facing state. */
      $('termResult').innerHTML = '<div class="notice">Getting the scanner ready, just a moment — the scan will start as soon as the scanner is ready…</div>';
    }
    /* v82: the full people list loads CONCURRENTLY
       (termPeopleReady — awaited only by the stream's impostor
       tail, via opts.peopleReady); this chain reads the target
       person by id, so the stream starts after one row's
       unseal instead of every bank's. A list failure rejects
       inside the tail and fails the scan closed; a by-id
       failure fails this chain exactly as the full load's
       failure did before. */
    var termPeopleReady = DB.all('people');
    termPeopleReady.catch(function () {}); // hygiene branch — the stream's own branch carries the rejection
    /* v83 (the warm gate — the Chairman's merchant-tail order,
       2026-11-27 23:22): the timed run does not begin until
       the pipeline reports warm. Before v83 the timer started
       at the tap (the v74 Seat 1 fix) and the chain raced the
       fire-and-forget pre-warm: on the first scan after a
       reopen, the scan's first landmarks calls queued behind
       the leftover warm-up sends on PalmProc's single-flight
       chain and the wait was stamped into durationMs (the
       2,326 ms phone record). Now the tap waits at the
       getting-ready notice above; the pill and the timer start
       when warm readiness settles, and everything the v74 span
       covered after that point — the blocked-ID await, the
       registry lookup, the stream, the verdict — is inside the
       span exactly as before. On a warm pipeline the gate
       resolves in a microtask and the span is the v74 span
       unchanged. A warm-up FAILURE ends the invocation here
       with the detector's own honest wording: no scan is run,
       nothing is verified, no payment is attempted, and the
       settle below releases the claim — fail-closed, with a
       background retry kicked so the next arm can succeed. */
    var gateEnded = false;
    /* v83 board fix (Design seat, FIX-B): a gate-level warm
       failure leaves the surface pill at 'Not ready' — the
       settle below must not restore 'Ready' over it. */
    var gateFailed = false;
    Pipeline.whenWarm().then(function (warm) {
      if (control.cancelled) { gateEnded = true; return null; }
      if (warm !== 'ready') {
        gateEnded = true;
        gateFailed = true;
        setSurfacePill('t', 'Not ready');
        /* v83 app-seat fixes (review 1 F1 + review 2 F3b):
           the arm's settle continuation may have stood down
           on this tap's own claim, leaving nobody to write
           the status line — write the arm path's own failure
           line here too, verbatim, so the operator never sees
           a stale "getting ready" over the error. */
        $('termStatus').textContent = 'Scanner not ready — tap Start Camera to try again.';
        $('termResult').innerHTML = '<div class="error">' + DETECTOR_FAIL_MSG + '</div>';
        Snd.buzz();
        Pipeline.retryWarm();
        return null;
      }
      setSurfacePill('t', 'Scanning');
      scanTimerStart('t', 'Scanned in ');
      $('termResult').innerHTML = '<div class="notice">Scanning — comparing against the stored enrollment...</div>';
      /* v79 (seat review): the blocked-ID set loads asynchronously
         at boot; await it before the pre-scan gate below so a cold
         first scan cannot slip through the not-yet-loaded window.
         The post-verdict re-check further down stands regardless. */
      return Promise.resolve().then(function () { return Sync.ensureBlockedIds(); }).catch(function () {}).then(function () { return DB.get('people', personId); });
    }).then(function (person) {
      if (gateEnded) return null;
      if (!person) { releaseClaim(); scanTimerReset('t'); setSurfacePill('t', 'Ready'); $('termResult').innerHTML = '<div class="error">Select an enrolled person first. Enroll on this device if the registry is empty.</div>'; return null; }
      if (!personHasMethod(person)) {
        releaseClaim(); scanTimerReset('t'); setSurfacePill('t', 'Ready');
        $('termResult').innerHTML = '<div class="error">' + notEnrolledMessage(person) + ' No scan was run and nothing was verified.</div>';
        return null;
      }
      /* v79 (the Chairman's merchant message rule): a person
         this device knows is blocked gets the blocked verdict
         immediately — no scan is run, nothing can be verified
         and no payment is attempted. The local terminal log
         records the attempt as Blocked; no sync scan record is
         queued (the server refuses scan writes naming a blocked
         ID by design, and an unjudged attempt is not a scan). */
      if (Sync.isBlocked(person.id)) {
        releaseClaim(); scanTimerReset('t'); setSurfacePill('t', 'Ready');
        termSession.verdict();
        $('termNext').classList.remove('hidden');
        $('termResult').innerHTML = '<div class="resultbig bad"><div class="verdict">PALM SCANNING BLOCKED</div><div class="who">' +
          esc(person.name) + ' (' + esc(person.id) + ')</div><div class="meas">' + BLOCKED_TERMINAL_LINE +
          ' No payment can be taken from a blocked account.</div></div>';
        Snd.buzz();
        return logVerification(person, method, 'Blocked — account blocked', 'Blocked');
      }

      if (palmScanBusy) { releaseClaim(); scanTimerReset('t'); setSurfacePill('t', 'Ready'); return null; }
      tookOver = true; // the scan proper runs under the shared claim; THIS invocation's token stays held until its settle
      palmScanBusy = true;
      moneyCommitBusy = true; // v71: held until the pay writes settle (createPay runs after the scan promise)
      $('termScan').disabled = true;
      $('termResult').innerHTML = '<div class="notice">Show &amp; Pay — the customer simply holds an open palm toward the camera, like tapping a card. Scanning...</div>';
      var fieldRec = function (genuineScore, impostorMax, liveness, result, lightTag, neural) {
        if (!fieldModeOn()) return;
        var rec = {
          ts: Date.now(), biomId: person.id, camera: currentCameraTag(termFacingKey()),
          lighting: lightTag || '', genuineScore: genuineScore, impostorMax: impostorMax,
          liveness: liveness, spoofTag: $('fieldAttemptTag').value, result: result
        };
        // v47: the PalmNet per-system evidence rides the record
        // (the result above is the FUSED verdict). The CSV export
        // keeps its pinned v18 columns; these fields live on the
        // record and feed fieldTestStats' fused FAR.
        if (neural) {
          rec.neuralScore = typeof neural.neuralScore === 'number' ? neural.neuralScore : null;
          rec.neuralImpostorMax = typeof neural.neuralImpostorMax === 'number' ? neural.neuralImpostorMax : null;
          rec.acceptedBy = neural.acceptedBy || null;
          // v54: the running neural model's id rides the record
          // the same way (extra field only — the pinned CSV
          // columns are untouched): after a model swap, the
          // pentest can tell which model's evidence a record's
          // neural scores are, and records written under the
          // Round 1 model simply lack the field.
          rec.neuralModel = B.PALMNET_MODEL_ID;
          // v49: the strict money rule's outcome rides the record
          // the same way — the record's result above stays the
          // PLAIN fused verdict Field Test Mode measures, and the
          // pinned CSV columns are untouched.
          if (neural.strictMoney) {
            rec.strictMoney = true;
            rec.strictPass = neural.strictPass === true;
            rec.strictBlock = neural.strictBlock || null;
          }
          // v51: the hand evidence rides the record the same way
          // (extra fields only — the pinned CSV columns are
          // untouched): the probe's hand, the target profile's
          // recorded hand, and handGate when a cross-hand
          // exclusion decided the outcome. The pentest reads
          // these to see how often chirality was readable and
          // how often the gate did the rejecting.
          if (neural.probeHand) rec.probeHand = neural.probeHand;
          if (neural.profileHand) rec.profileHand = neural.profileHand;
          if (neural.handGate) rec.handGate = true;
        }
        writeFieldRecord(rec);
        // v56 Scan Sync: the same measured values, in the same
        // closure, queue the wire record (no-op when sync is off).
        Sync.noteScan({ kind: 'field-test', profileName: person.name, biomId: person.id, hand: neural && neural.probeHand ? neural.probeHand : null, edccScore: genuineScore, palmnetScore: neural && typeof neural.neuralScore === 'number' ? neural.neuralScore : null, result: result, fieldTest: fieldModeOn() });
      };
      termInds.reset();
      /* v83: the control was created at the head of this
         function (so a cancel during the warm wait reaches
         it), and the pill + timer were set at the warm gate —
         the measured span covers the lookup and the stream,
         exactly as the v74 span did, and starts the moment
         the pipeline reported warm. */
      // v67: no swap callback — the terminal scan runs on the
      // camera the user chose, start to finish (the v37-v66
      // mid-scan auto-swap is deleted, Chairman's order).
      /* v118 (contract §4.5, terminal): the shipped terminal
         Biom Pay verifies 1:1 against the person the merchant
         selected (streamVerifyPalm with the peopleReady
         impostor tail) — the 1:N identify stream serves owner
         unlock only, an entry-class surface that is never a
         duress surface. The terminal duress path is therefore
         the same shape as the wallet's: the genuine bank
         first; on a judged non-verify of a PAYMENT scan with
         a Safety-hand bank present, the SAME verify runs once
         against the selected customer's Safety-hand bank (the
         strict money rule unchanged). A pass authorises that
         customer exactly as a genuine pass does; the outcome
         is stamped duress so the scan record and the payment
         carry it, and no surface says so. */
      var runTermAttempt = function (target, isDuress) {
        return streamVerifyPalm($('termVideo'), $('termStatus'), target, [], null, fieldRec, control, { strictMoney: true, peopleReady: termPeopleReady }).then(function (out) {
          var verifiedNow = !!(out && !out.fail && out.r && out.r.ok === true && out.r.verified === true);
          if (!verifiedNow && !isDuress && amount > 0 && duressRetryable(out)) {
            var dTarget = personWithDuressTarget(person);
            if (dTarget) return runTermAttempt(dTarget, true);
          }
          if (isDuress && verifiedNow) out.duress = true;
          return out;
        });
      };
      var attempt = runTermAttempt(person, false).then(function (out) {
        palmScanBusy = false;
        $('termScan').disabled = false;
        return out;
      }).catch(function (e) {
        palmScanBusy = false;
        $('termScan').disabled = false;
        return { fail: 'Palm scan failed: ' + (e && e.message ? e.message : e) + ' Nothing was verified.' };
      });

      return Promise.resolve(attempt).then(function (out) {
        if (!out) return;
        if (out.stopped) return; // v43: the view moved on — no verdict shown, nothing logged, nothing processed twice
        // v43: a terminal verdict fired — the session enters its
        // cooldown and the terminal offers Next Customer.
        termSession.verdict();
        scanTimerStop('t'); // v74: the verdict is determined — freeze the total in the pill
        setSurfacePill('t', 'Ready');
        $('termNext').classList.remove('hidden');
        if (out.fail) {
          /* v79 (abuse category: spoofing): a spoof verdict
             against a selected person is ATTRIBUTED — the sync
             record names the target Biom ID and carries the
             spoof result, so presentation attacks are countable
             on the server (owner-device ones feed the auto-block
             ladder; Field Test Mode ones are flagged fieldTest
             and never count). Pre-v79 the terminal queued
             nothing for a failed scan, so a spoof at the till
             left no server trace at all. */
          /* v111: a quality refusal at the till notes the same
             'Denied — Poor Light' record as everywhere else —
             the capture was too dark to judge, so it is neither
             a spoof conviction nor a scored denial. */
          if (out.qualityRefusal) {
            Sync.noteScan({ kind: amount > 0 ? 'money-auth' : 'verify', profileName: person.name, biomId: person.id, hand: out.diag ? out.diag.probeHand : null, edccScore: out.diag ? out.diag.edcc : null, palmnetScore: out.diag ? out.diag.neural : null, result: out.blurRefusal ? 'Denied — Too Blurred' : 'Denied — Poor Light', fieldTest: fieldModeOn(), quality: out.quality || null, spoof: out.spoof || null });
          }
          if (typeof out.fail === 'string' && out.fail.indexOf('Spoof / Screen Replay') === 0) {
            Sync.noteScan({ kind: amount > 0 ? 'money-auth' : 'verify', profileName: person.name, biomId: person.id, hand: out.diag ? out.diag.probeHand : null, edccScore: out.diag ? out.diag.edcc : null, palmnetScore: out.diag ? out.diag.neural : null, result: 'Spoof / Screen Replay Detected', fieldTest: fieldModeOn(), spoof: out.spoof || null });
          }
          Snd.buzz(); $('termResult').innerHTML = '<div class="error">' + esc(out.fail) + '</div>' + scanDiagHTML(out.diag); return;
        }
        var r = out.r;
        var verified = r.ok === true && r.verified === true; // fail closed: only an explicit pass verifies
        /* v79: the block may have been learned while the scan
           ran (a pull landed, or a flush refusal arrived). A
           blocked person is never verified at the till and never
           reaches payment, whatever the palm scored — the same
           blocked verdict as the pre-scan check. */
        if (Sync.isBlocked(person.id)) {
          $('termResult').innerHTML = '<div class="resultbig bad"><div class="verdict">PALM SCANNING BLOCKED</div><div class="who">' +
            esc(person.name) + ' (' + esc(person.id) + ')</div><div class="meas">' + BLOCKED_TERMINAL_LINE +
            ' No payment can be taken from a blocked account.</div></div>';
          Snd.buzz();
          return logVerification(person, method, 'Blocked — account blocked', 'Blocked');
        }
        // v56 Scan Sync: queued in the same closure that writes the
        // terminal log below, from the same outcome values.
        // v79: fieldTest rides when Field Test Mode is on, so the
        // server never counts a test exercise as production abuse.
        Sync.noteScan({ kind: amount > 0 ? 'money-auth' : 'verify', profileName: person.name, biomId: person.id, hand: out.diag ? out.diag.probeHand : null, edccScore: out.diag ? out.diag.edcc : null, palmnetScore: out.diag ? out.diag.neural : null, result: verified ? 'Verified' : 'Denied', fieldTest: fieldModeOn(), duress: out.duress === true,
          crossEdccId: out.diag ? out.diag.crossEdccId : null, crossEdccScore: out.diag ? out.diag.crossEdccScore : null, crossNeuralId: out.diag ? out.diag.crossNeuralId : null, crossNeuralScore: out.diag ? out.diag.crossNeuralScore : null });
        return logVerification(person, method, out.measured, verified ? 'Verified' : 'Denied').then(function () {
          var html;
          // v20 latency line: the exact end-to-end scan time, shown on
          // the confirmation card (palm streaming scans carry it).
          /* v74 (Seat 1 fix): this line is the stream's internal
             engine span (first frame to verdict), NOT the scan
             total — the pill's frozen "Scanned in Xs" is the one
             total for the scan, so the engine line is labelled
             as what it is and can no longer be read as a second,
             different total on the same screen. */
          var latencyLine = (typeof out.latencyMs === 'number')
            ? '<div class="who">Engine match time: ' + out.latencyMs.toLocaleString() + ' ms' + (r && typeof r.similarity === 'number' ? ' • Score ' + r.similarity.toFixed(2) : '') + '</div>'
            : '';
          if (!verified) {
            html = '<div class="resultbig bad"><div class="verdict">NOT VERIFIED</div><div class="who">' + esc(person.name) + ' — Palm scan did not match</div>' + latencyLine + '<div class="meas">' + esc(r.reason) + '<br>Measured: ' + esc(out.measured) + '</div></div>';
            $('termResult').innerHTML = html + scanDiagHTML(out.diag);
            Snd.buzz();
            return;
          }
          Snd.chime();
          html = '<div class="resultbig ok"><div class="verdict">VERIFIED</div><div class="who">' + esc(person.name) + ' (' + esc(person.id) + ')</div>' + latencyLine + '<div class="meas">Measured: ' + esc(out.measured) + '</div></div>';
          // Palm Loyalty (live mode, v18): a verified visit scan
          // earns 5 points, credited here — the verified scan has
          // already happened, so the award is earned. Payment
          // points (1 per BDT 10) are different: since v59 they
          // are credited ONLY after the payment actually resolves,
          // inside createPay below, from the created transaction's
          // amount (defect D6: before v59 the payment award ran
          // here, before the no-wallet and limit refusals, from
          // the typed amount — points were banked for payments
          // that never happened).
          var loyaltyLine = '';
          if (!(amount > 0)) {
            // v86: the visit earn appends a ledger event through
            // the one earn function (which recomputes the cached
            // balance); the credit point in the flow is unchanged.
            var visitBal = loyaltyEarn(person, LOYALTY_CONFIG.visitPoints, 'visit', { scanRef: out.measured || null });
            loyaltyLine = '<div class="notice" style="margin-top:10px">Palm Loyalty: +' + LOYALTY_CONFIG.visitPoints + ' points awarded — balance ' + visitBal + ' points.</div>';
            DB.put('people', person);
          }
          if (amount > 0) {
            if (!person.walletProvider) {
              $('termResult').innerHTML = html + loyaltyLine + '<div class="error" style="margin-top:10px">Biom Pay not created: this person has no linked bKash / Nagad wallet.</div>';
              Snd.speak('Palm recognized');
              return;
            }
            var createPay = function () {
              return DB.nextSeq('paySeq', 1001).then(function (seq) {
                var tx = {
                  id: 'BIOM-PAY-' + seq, ts: Date.now(), personId: person.id, personName: person.name,
                  provider: person.walletProvider, walletMasked: B.maskWalletNumber(person.walletNumber),
                  store: $('termStore').value, amount: amount, method: method, measured: out.measured, status: PAY_STATUS
                };
                /* v118: the local state mirrors the server's
                   at creation (held for a Safety-hand pass or
                   an amount at the shared threshold), and the
                   payment is noted to the sync engine under
                   the SAME id for the server's own landing
                   decision. */
                tx.payState = payStateAtCreation(out.duress === true, amount);
                tx.heldReason = payHeldReasonAtCreation(out.duress === true, amount);
                if (tx.heldReason === 'amount') tx.releaseAt = tx.ts + HOLD_WINDOW_MS;
                return DB.put('transactions', tx).then(function () {
                  Sync.notePayment({ id: tx.id, biomId: person.id, amount: tx.amount, store: tx.store, duress: out.duress === true, ts: tx.ts });
                  /* v67: the paying customer's Inbox event, on
                     the success path only — the payment record
                     now exists. Refused payments (no linked
                     wallet, over a biometric-only limit) never
                     reach this line and never notify. */
                  Inbox.add(person.id, Inbox.event('pay', { amount: tx.amount, ref: tx.id, detail: 'At ' + tx.store + ' · ' + tx.id + ' · Demo money' }));
                  noteMoneyProfile(person); // v78: mirror the pay record + wallet to the dashboard dossier
                  // v59 (defect D6): the payment has resolved — only
                  // now are its Palm Loyalty points credited, from
                  // the created transaction's amount, never the
                  // typed field. Refused payments never reach here
                  // and earn no payment points.
                  var payPts = Math.floor(tx.amount / LOYALTY_CONFIG.paymentEarnDivisor);
                  if (payPts > 0) {
                    // v86: ledger append via the one earn function,
                    // keyed to the created transaction — same D6
                    // credit point, same amount source as v59.
                    loyaltyEarn(person, payPts, 'payment', { refIntentId: tx.id });
                    loyaltyLine = '<div class="notice" style="margin-top:10px">Palm Loyalty: +' + payPts + ' points awarded — balance ' + Number(person.loyaltyPoints || 0) + ' points.</div>';
                    DB.put('people', person);
                  }
                  $('termResult').innerHTML = html + loyaltyLine +
                    '<div class="receipt"><div class="rhead">Biom Pay — Payment Authorized</div><div class="kv">' +
                    '<b>Amount:</b> BDT ' + Number(tx.amount || 0).toLocaleString() + '<br>' +
                    '<b>Paid by:</b> ' + esc(person.name) + '<br>' +
                    '<b>Wallet:</b> ' + esc(tx.provider) + ' ' + esc(tx.walletMasked) + '<br>' +
                    '<b>Record ID:</b> ' + esc(tx.id) + ' (TSG Biom record — not a ' + esc(tx.provider) + ' TrxID)<br>' +
                    '<b>Store:</b> ' + esc(tx.store) + '<br><b>Authorized by:</b> ' + 'Palm' + ' scan — ' + esc(out.measured) + '<br>' +
                    '<b>Status:</b> ' + esc(tx.status) + '</div></div>';
                  toast('Biom Pay authorized: ' + tx.id);
                  Snd.speak('Payment complete');
                });
              });
            };
            // Biometric-only limits set at registration (regBIOM): above
            // a limit the palm alone does not create a payment, so
            // nothing is recorded as paid. (v62 copy truth: there is
            // no PIN confirmation flow — the Chairman deferred it —
            // so the refusal copy promises nothing beyond refusal.)
            if (person.limits && person.limits.perTx && amount > person.limits.perTx) {
              $('termResult').innerHTML = html + loyaltyLine + '<div class="error" style="margin-top:10px">Biom Pay not created: BDT ' + amount.toLocaleString() + ' exceeds this customer\'s biometric-only per-transaction limit of BDT ' + person.limits.perTx.toLocaleString() + '. Payments above the limit are not created.</div>';
              Snd.speak('Palm recognized');
              return;
            }
            if (person.limits && person.limits.daily) {
              return DB.all('transactions').then(function (txs) {
                var dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
                var todaySum = txs.filter(function (t) { return t.personId === person.id && t.ts >= dayStart.getTime() && t.rail !== 'bkash-sandbox'; }).reduce(function (s, t) { return s + Number(t.amount || 0); }, 0);
                if (todaySum + amount > person.limits.daily) {
                  $('termResult').innerHTML = html + loyaltyLine + '<div class="error" style="margin-top:10px">Biom Pay not created: this payment would take today\'s total to BDT ' + (todaySum + amount).toLocaleString() + ', above this customer\'s biometric-only daily limit of BDT ' + person.limits.daily.toLocaleString() + '. Payments above the limit are not created.</div>';
                  Snd.speak('Palm recognized');
                  return;
                }
                return createPay();
              });
            }
            return createPay();
          }
          $('termResult').innerHTML = html + loyaltyLine;
          Snd.speak('Palm recognized');
        });
      });
    }).catch(function (e) { $('termResult').innerHTML = '<div class="error">Scan failed: ' + esc(e && e.message ? e.message : e) + '</div>'; })
    /* v74 (Seat 1 re-review, round 2): the settle acts ONLY on
       its own invocation's token. If the live claim is still
       this invocation's, release it — and if the scan never
       took over (the lookup failed), blank the timer too, so
       the terminal can never wedge shut. If a newer invocation
       somehow held the claim, this stale settle would touch
       nothing of its timer or claim. (With the claim held to
       settle, a newer invocation cannot in fact start until
       this settle has run.) */
    .then(function () { if (termScanClaim === myClaim) { termScanClaim = null; if (!tookOver) { scanTimerReset('t'); if (!gateFailed) setSurfacePill('t', 'Ready'); } } /* v83 app-seat fix F2: a cancel during the warm wait leaves the getting-ready notice in termResult, and a later re-arm never clears it — clear it here, on this cancel path only, and only if the notice is still what termResult holds. */ if (gateEnded && control.cancelled && !tookOver && $('termResult').innerHTML.indexOf('Getting the scanner ready') !== -1) { $('termResult').innerHTML = ''; } /* v83 board fix (Pen Tester seat, FIX-F): a scan cancelled during the warm wait must not leave the terminal stuck on "getting ready" with SCAN disabled when the pipeline is in fact ready — re-run the arm state write, guarded exactly as the arm continuation guards itself (terminal page active, no scan busy/claimed, the terminal camera still live). */ if (gateEnded && control.cancelled && !tookOver && $('page-terminal').classList.contains('active') && !palmScanBusy && !termScanClaim && Cam.stream && Cam.video === $('termVideo')) { startTermCamera(); } scanTimerStop('t'); moneyCommitBusy = false; checkPendingSwReload(); }); // v71: the terminal flow has fully settled // v74: backstop stop for the no-verdict exits (stopped / early return)
  }
  $('termScan').addEventListener('click', runTermScan);

  /* ---------------- Demo wallet (v42) --------------------------------
     The wallet layer the Chairman ordered 2026-11-23. Every rule
     about the money itself lives in the B.wallet* store layer in
     biometrics.js — this section only runs scans and renders. The
     scans are the EXISTING pipelines: streamIdentifyPalm (1:N) to
     find a Send Money receiver, streamVerifyPalm (1:1) to
     authorise as a named person. (v60: neither opens a wallet
     any more — entry is a tap, see resolveWalletEntry.) Their
     outcomes are converted to the authorisation object the
     store layer consumes ({ verified, personId }); a failed or
     spoof-rejected scan produces { verified: false } and
     authorises nothing. */
  var walletSessionId = null; // Biom ID whose wallet is open (this session only)
  var walletPeopleCache = [];
  var walletScanCtx = null;   // { title, prompt, run } for the shared scan card

  function loadWalletPeople() {
    return DB.all('people').then(function (people) { walletPeopleCache = people; return people; });
  }
  /* v116: how a person's Biom ID reads on their own surfaces.
     A profile still waiting for its server-assigned number
     never shows the temporary TSGB-PENDING-<n> ID — it is an
     internal key, not an account number. */
  function biomIdDisplay(person) {
    if (person && person.pendingAssignment === true) return 'Assigned when this device is next online';
    return person ? person.id : '';
  }
  function walletSessionPerson() {
    return walletPeopleCache.find(function (p) { return p.id === walletSessionId; }) || null;
  }
  function fmtBDT(n) { return 'BDT ' + Number(n || 0).toLocaleString(); }
  /* v67: walletSwapCamera is DELETED (Chairman's order,
     2026-11-26) — it was the wallet scans' auto-swap callback,
     flipping the facing mid-scan whenever no hand was seen.
     The wallet scan card now runs every scan on the camera the
     user chose; the manual Front/Back toggle above the card is
     the only way the facing ever changes. */
  function authFromVerify(out, personId) {
    return (out && !out.fail && out.r && out.r.verified === true)
      ? { verified: true, personId: personId }
      : { verified: false, personId: null };
  }

  /* v118: the Safety-hand target — a palmProfile-shaped object
     built from the person's duress bank, so the EXISTING verify
     machinery (streamVerifyPalm; the strict money rule
     unchanged — it is the same engine call with a different
     target bank) can run against it exactly as against the
     main bank. The hand is the OTHER hand from the main bank's
     when that is recorded (the Safety hand is captured from
     the other hand by construction); unknown stays unknown
     and the hand gate excludes nobody, as everywhere. Null
     when the person carries no usable duress bank. The word
     "duress" never reaches a customer surface — in the app
     this is the Safety hand, and a payment it authorises
     looks exactly like any other. */
  function duressTargetProfile(person) {
    if (!person || typeof person !== 'object') return null;
    var db = person.duressBank;
    if (!db || typeof db !== 'object') return null;
    var codes = Array.isArray(db.edccCodes) ? db.edccCodes.filter(function (s) { return typeof s === 'string' && !!s; }) : [];
    var embs = Array.isArray(db.neuralEmbeddings) ? db.neuralEmbeddings.filter(function (s) { return typeof s === 'string' && !!s; }) : [];
    if (!codes.length && !embs.length) return null;
    var mainHand = B.palmProfileHand(person.palmProfile);
    var prof = { v: 4, format: B.PALMPRINT_FORMAT, codes: codes, hand: mainHand === 'left' ? 'right' : mainHand === 'right' ? 'left' : null };
    if (embs.length) prof.neural = { v: 1, dim: B.PALMNET_EMBED_DIM, model: B.PALMNET_MODEL_ID, embeddings: embs };
    return prof;
  }
  function personWithDuressTarget(person) {
    var prof = duressTargetProfile(person);
    if (!prof) return null;
    var copy = {};
    Object.keys(person).forEach(function (k) { copy[k] = person[k]; });
    copy.palmProfile = prof;
    return copy;
  }
  function hasDuressBank(person) { return duressTargetProfile(person) !== null; }
  /* v118: an outcome the Safety-hand verify may follow — a
     judged scan that simply did not authorise. A spoof
     conviction, a quality refusal or a detector failure is a
     verdict about the PRESENTATION, not about which bank the
     palm belongs to, and is never retried against the second
     bank. */
  function duressRetryable(out) {
    if (!out || typeof out !== 'object' || out.stopped) return false;
    if (out.spoof || out.qualityRefusal || out.detectorFailed) return false;
    if (typeof out.fail === 'string' && out.fail.indexOf('Spoof / Screen Replay') === 0) return false;
    return true;
  }

  /* WALLET ENTRY — v96 (the Chairman's order, 2026-11-29: the
     approved design wins over the v60 ruling): entry IS a palm
     scan — Palm Scan to Enter. resolveWalletEntry now names
     only the profile whose wallet is already open THIS session
     (opened by a passed entry scan, by a completed enrolment,
     or — for a blocked profile — by the view-only tap the
     frozen block rules require); it never auto-opens a profile
     on its own. With no session it returns null and the wallet
     page shows the Scan to Enter picker. The entry scan itself
     is openEntryScan below: the plain fused verdict (the
     strict money rule still belongs to money movements only),
     judged and recorded as a 'verify' scan. The v60 history is
     kept in one line: at v60–v95 entry was a tap with no scan;
     the Chairman's 2026-11-29 design order replaced it. */
  function resolveWalletEntry(people) {
    if (walletSessionId) {
      var open = people.find(function (p) { return p.id === walletSessionId; });
      if (open) return open;
      walletSessionId = null;
    }
    return null;
  }
  function renderWallet() {
    if (walletControl) walletControl.cancelled = true; // v43: re-rendering the wallet supersedes any scan still running for it
    return loadWalletPeople().then(function (people) {
      var entry = resolveWalletEntry(people);
      if (entry) walletSessionId = entry.id;
      var me = walletSessionPerson();
      $('walletLocked').classList.toggle('hidden', !!me);
      $('walletHome').classList.toggle('hidden', !me);
      /* NAV-COUNT (Chairman's order, 2026-11-29 13:42): the
         session state is mirrored onto the body so the CSS can
         keep the bottom bar off every pre-entry screen and on
         every in-session screen, deterministically. Every open
         and close path funnels through this render. */
      document.body.classList.toggle('session-open', !!me);
      $('walletAdd').classList.add('hidden');
      /* v71: walletPay joins the sheets closed on returning
         home — pre-v71 it stayed open under the home view
         (its Back button appeared to do nothing). */
      $('walletPay').classList.add('hidden');
      $('walletScanCard').classList.add('hidden');
      walletScanCtx = null;
      if (me) { renderWalletHome(me); updateCommBadge(); return; }
      /* P3b (P8 seam S2.4): the picker's blocked routing reads
         the sync engine's blocked set, which loads
         asynchronously. The v96 shape painted the picker first
         and re-rendered when the set landed, so on a cold start
         a blocked profile's card could first read as a normal
         scan-to-enter card and then flip — and a fast tap in
         that window opened an entry scan the scan card then
         refused. The first paint now WAITS for the set: the
         static skeleton (already in the markup) stays up until
         ensureBlockedIds() resolves, bounded at 1.5 s so a
         stuck load can never hold the picker hostage — after
         the bound the picker paints with whatever is known and
         the set's landing still re-renders it (the v96 path,
         kept inside the same settle handler). */
      try {
        Promise.race([
          Sync.ensureBlockedIds(),
          new Promise(function (res) { setTimeout(res, 1500); })
        ]).then(function () {
          if (!walletSessionId && !$('walletLocked').classList.contains('hidden')) renderWalletProfiles(walletPeopleCache);
        });
      } catch (e) { renderWalletProfiles(people); }
      updateCommBadge();
    });
  }
  /* v96 PALM SCAN TO ENTER (the Chairman's order, 2026-11-29):
     the design's entry. The shared wallet scan card verifies
     the chosen profile's own palm under the plain fused
     verdict — the same judgement the quick verify and the
     enrolment self-check use; the strict money rule is NOT
     applied (it belongs to money movements). A pass opens the
     wallet; a failure stays on the card with its diagnosis
     and guidance and Scan live for a retry — there is no
     separate failure page. The scan is judged and recorded
     (kind 'verify', an existing kind in the frozen schema).
     A blocked profile never reaches this card: showWalletScan
     itself refuses blocked accounts (v79), and the picker
     routes blocked profiles to the view-only tap instead. */
  /* v114: the encoder re-capture door — the existing Strengthen
     capture in its 'encoder' mode (see openTopup). No new camera
     flow, no new screen. */
  function openEncoderRecapture(personId) { openTopup(personId, 'encoder'); }
  function openEntryScan(personId) {
    var person = walletPeopleCache.find(function (p) { return p.id === personId; });
    if (!person) return;
    /* v114 ENCODER GATE: a legacy bank (unstamped / previous
       encoder) is never matched against — the scan would be a
       doomed loop against codes the current encoder cannot
       read, and no fallback (EDCC-only, neural-only) may grant
       entry off it. The tap routes to the one-off re-capture
       instead, which carries the migration's one message. No
       scan is started, no scan record is noted, no session is
       set here. */
    if (encoderBankLegacy(person.palmProfile)) { openEncoderRecapture(personId); return; }
    showWalletScan({
      title: 'Palm Scan to Enter',
      syncKind: 'verify',
      /* v102: the entry target rides the scan context — the
         failure sheet (walletScanFailed) attributes this
         scan's record to the profile being entered, because
         at entry there is no signed-in session to attribute
         to (the v79 spoof branch found nobody, and the
         no-diagnosis failures noted nothing at all). */
      entryFor: { id: person.id, name: person.name },
      prompt: 'Welcome back, ' + person.name + ' — scan your registered palm to open your wallet. Only the palm registered to this profile opens it.',
      run: function () {
        return DB.all('people').then(function (people) {
          var fresh = people.find(function (p) { return p.id === personId; }) || person;
          /* v97 (Chairman's scan-fix order, 2026-11-29): never
             stream against a bank the matcher cannot read. The
             scan would grind to its cap behind the anti-spoof
             and liveness exits and could end on a "spoofing" or
             "fake" verdict that says nothing about the real
             problem. State the real reason plainly instead —
             the same words the engine itself uses — and stop.
             No gate, bar or threshold is touched. */
          if (!personHasMethod(fresh)) {
            /* v102: this refusal is an entry attempt with a
               verdict too — record it, attributed, before the
               failure sheet (which is told via entryNoted not
               to record it twice). No scan was judged, so no
               scores exist to carry. */
            Sync.noteScan({ kind: 'verify', profileName: fresh.name, biomId: fresh.id, hand: B.palmProfileHand(fresh.palmProfile), edccScore: null, palmnetScore: null, result: 'Denied — Palm Bank Unreadable' });
            walletScanFailed({ fail: B.palmprintProfileFailReason(fresh.palmProfile), entryNoted: true });
            return;
          }
          return streamVerifyPalm($('wScanVideo'), $('wScanStatus'), fresh, people, null, function () {}, walletControl).then(function (out) {
            var auth = authFromVerify(out, fresh.id);
            if (!auth.verified) { walletScanFailed(out); return; }
            scanTimerStop('w'); // v74: freeze first, so the record stamps the shown total
            Sync.noteScan({ kind: 'verify', profileName: fresh.name, biomId: fresh.id, hand: out.diag ? out.diag.probeHand : null, edccScore: out.diag ? out.diag.edcc : null, palmnetScore: out.diag ? out.diag.neural : null, result: 'Verified' });
            walletSessionId = fresh.id;
            hideWalletScan();
            try { window.scrollTo(0, 0); } catch (e) {} // v96: entering a wallet starts at its top
            return renderWallet().then(function () {
              $('wHomeMsg').innerHTML = '<div class="success">Welcome back, ' + esc(fresh.name) + ' — your palm opened your wallet.<br>Scanned in ' + ScanTimers.w.elapsedText() + '.</div>';
              Snd.chime();
            });
          });
        });
      }
    });
  }
  /* v52: the balance card's hide/show eye is a view preference
     for this session only — the stored balance never changes. */
  var balanceHidden = false;
  function initialsOf(name) {
    var parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '--';
    return (parts[0].charAt(0) + (parts.length > 1 ? parts[parts.length - 1].charAt(0) : '')).toUpperCase();
  }
  function brandChipClass(type) {
    var t = String(type || '').toLowerCase();
    if (t.indexOf('bkash') !== -1) return 'bkash';
    if (t.indexOf('nagad') !== -1) return 'nagad';
    if (t.indexOf('bank') !== -1) return 'bank';
    if (t.indexOf('card') !== -1) return 'card';
    return 'pay';
  }
  function renderWalletHome(me) {
    var w = B.walletEnsurePerson(me).wallet;
    /* v89 (Chairman ruling, 2026-11-28): a blocked person still
       opens and views their wallet — entry is never refused — but
       the block is shown at the top of the wallet WITH its reason.
       Before v89 the wallet rendered exactly as normal and scans
       simply vanished (his own morning test: "everything scan was
       perfect showing no blocked feeling"). */
    var bEl = $('wHomeBlocked');
    var bInfo = blockedInfoFor(me.id);
    if (bEl) {
      if (bInfo) { bEl.innerHTML = blockedCardHTML(bInfo); bEl.classList.remove('hidden'); }
      else { bEl.innerHTML = ''; bEl.classList.add('hidden'); }
    }
    /* P3b (P8 seam S6.1): the same blocked state disables the
       Add Money / Strengthen / Biom Pay tiles in this pass, so
       the refusal is immediate at the tile instead of arriving
       only after an amount is typed and Scan is tapped. The
       explanation already stands directly above the tiles (the
       blocked card); no copy changes. */
    ['wAddOpen', 'wStrengthenOpen', 'wPayOpen'].forEach(function (tileId) {
      var tile = $(tileId);
      if (tile) tile.disabled = !!bInfo;
    });
    $('wHomeName').textContent = me.name;
    $('wHomeId').textContent = me.id;
    $('wHomeAvatar').textContent = initialsOf(me.name);
    $('wHomeBalance').textContent = balanceHidden ? 'BDT ••••••••' : fmtBDT(w.balance);
    /* v64 (Seat 1 L-2): after a completed Add / Send / Pay, the new
       balance pulses once. Display only — the value itself was set
       by the money flow, and the flag is raised only on its success
       paths. */
    if (balanceFlashPending) {
      balanceFlashPending = false;
      var balEl = $('wHomeBalance');
      balEl.classList.remove('balflash');
      void balEl.offsetWidth;
      balEl.classList.add('balflash');
      balEl.addEventListener('animationend', function h() { balEl.classList.remove('balflash'); balEl.removeEventListener('animationend', h); });
    }
    $('wBalEye').classList.toggle('off', balanceHidden);
    if ($('wHomePoints')) $('wHomePoints').textContent = loyaltyBalanceOf(me).toLocaleString() + ' pts'; // v86: computed from the ledger when events exist
    /* v67: the prototype wallet home's greeting and the
       "Your wallet" facts card — read live from the same
       record, like everything else on this page. */
    if ($('wHomeGreet')) {
      var hrNow = new Date().getHours();
      var greetWord = hrNow < 12 ? tr('greetMorning', 'Good morning') : hrNow < 17 ? tr('greetAfternoon', 'Good afternoon') : tr('greetEvening', 'Good evening');
      $('wHomeGreet').innerHTML = '<span class="greet-word">' + greetWord + '</span><span class="greet-name">' + esc(me.name) + '</span>';
    }
    /* v96: the design's Wallet Home carries no facts card and
       no linked-wallets card — Biom ID, palm and phone live on
       Profile, linked wallets on Profile → Linked Wallets. The
       rows are rendered there (renderAccount) from this same
       record; brandChipClass still serves them. */
    var downArrow = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v13m0 0 5-5m-5 5-5-5"/></svg>';
    var upArrow = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20V7m0 0 5 5m-5-5-5 5"/></svg>';
    var stmtDesc = w.statement.slice().reverse();
    var rows = stmtDesc.map(function (e, actIdx) {
      var meta = '<div class="ar-meta">' + esc(fmtTime(e.ts)) + ' · Ref ' + esc(e.ref) + ' · Balance after: ' + fmtBDT(e.balanceAfter) + '</div>';
      var open = ' data-act-idx="' + actIdx + '" tabindex="0" role="button" aria-label="Show activity detail"';
      if (e.kind === 'add') {
        return '<div class="actrow"' + open + '><span class="acticon in">' + downArrow + '</span><div class="ar-main"><div class="ar-title">Money added (demo)</div><div class="ar-meta">From ' + esc(e.accountType) + ' — ' + esc(e.accountLabel) + '</div>' + meta + '</div><div class="ar-right"><div class="amt in num">+ ' + fmtBDT(e.amount) + '</div><span class="badge ok">Success</span></div></div>';
      }
      if (e.kind === 'send') {
        return '<div class="actrow"' + open + '><span class="acticon out">' + upArrow + '</span><div class="ar-main"><div class="ar-title">Sent (demo)</div><div class="ar-meta">To ' + esc(e.counterpartyName) + ' (' + esc(e.counterpartyId) + ')</div>' + meta + '</div><div class="ar-right"><div class="amt out num">− ' + fmtBDT(e.amount) + '</div><span class="badge ok">Success</span></div></div>';
      }
      return '<div class="actrow"' + open + '><span class="acticon in">' + downArrow + '</span><div class="ar-main"><div class="ar-title">Received (demo)</div><div class="ar-meta">From ' + esc(e.counterpartyName) + ' (' + esc(e.counterpartyId) + ')</div>' + meta + '</div><div class="ar-right"><div class="amt in num">+ ' + fmtBDT(e.amount) + '</div><span class="badge ok">Success</span></div></div>';
    }).join('');
    $('wHomeStatement').innerHTML = rows || '<p class="sub" style="margin:0">No transactions yet.</p>';
    /* v66: Activity list–detail on desktop — selecting a record
       fills the inspector panel beside the list; on mobile the
       rows keep today's behaviour (no panel, no navigation). */
    document.querySelectorAll('#wHomeStatement .actrow').forEach(function (row) {
      var openDetail = function () { showActivityDetail(stmtDesc[Number(row.dataset.actIdx)], me); };
      row.addEventListener('click', openDetail);
      row.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openDetail(); } });
    });
  }
  function showActivityDetail(e, me) {
    var panel = $('activityInspector');
    if (!panel || !e) return;
    if (!window.matchMedia || !window.matchMedia('(min-width: 1024px)').matches) return;
    var kindLabel = e.kind === 'add' ? 'Money added (demo)' : e.kind === 'send' ? 'Sent (demo)' : e.kind === 'receive' ? 'Received (demo)' : String(e.kind || '');
    var party = e.kind === 'add'
      ? '<b>From:</b> ' + esc(e.accountType || '') + ' — ' + esc(e.accountLabel || '') + '<br><b>Biom ID:</b> ' + esc(me.id)
      : '<b>Counterparty:</b> ' + esc(e.counterpartyName || '') + '<br><b>Biom ID:</b> ' + esc(e.counterpartyId || '');
    $('activityDetailBody').innerHTML =
      '<b>Kind:</b> ' + esc(kindLabel) + '<br>' + party + '<br>' +
      '<b>Amount:</b> <span class="num">' + fmtBDT(e.amount) + '</span><br>' +
      '<b>Time:</b> <span class="num">' + esc(fmtTime(e.ts)) + '</span><br>' +
      '<b>Reference:</b> ' + esc(e.ref || '') + '<br>' +
      '<b>Balance after:</b> <span class="num">' + fmtBDT(e.balanceAfter) + '</span><br>' +
      '<b>Device:</b> This device — wallet records are kept on this device<br>' +
      '<b>Settlement:</b> ' + esc(e.note || 'Demo money inside this app — not real funds.');
    panel.classList.remove('hidden');
  }

  /* Shared wallet scan card: one camera surface, the caller's run()
     performs the scan and its outcome handling.
     v58 manual: showing the card starts the camera and ARMS
     the card — the caller's run() performs the scan only when
     Scan is tapped. (At v43-v57 showing the card started the
     scan by itself.) A scan session tracks stability and the
     post-verdict cooldown; closing the card cancels the running
     scan silently. */
  var walletSession = B.createScanSession();
  var walletControl = null;
  /* v52: the scan card's three status indicators are a pure
     presentation mirror of the live pipeline — hand presence and
     light come from the same per-frame info the guidance pill
     reads (dark below mean luma 45, glare above 0.15, exactly the
     B.palmGuidance thresholds), steadiness from the scan
     session's own stability count. They gate nothing. */
  function setScanInd(id, state, text) {
    var el = $(id);
    if (!el) return;
    el.classList.toggle('ok', state === 'ok');
    el.classList.toggle('warn', state === 'warn');
    var t = el.querySelector('.indtxt');
    if (t) t.textContent = text;
  }
  /* v64 (Seat 1 G-1, closes R-24): the wallet card's indicator set is
     now a factory — every scan surface gets the same pill + Hand /
     Light / Steady indicators, driven by the SAME per-frame info its
     stream already emits through control.onFrame (both stream loops
     emit hasHand / meanLuma / glareFrac / frameComplete / frameIssue)
     and the surface's own scan session for steadiness. Presentation
     only: the indicators gate nothing, exactly as on the wallet card. */
  function makeScanIndicators(prefix) {
    var key = '';
    return {
      update: function (info, frameRes) {
        var hand = !!(info && info.hasHand);
        // v53: the hand indicator is tied to the completeness
        // judgement — a cropped or too-close hand is present but
        // cannot be scored, so it must not show green. It warns and
        // says what to do instead, in the guidance's own terms.
        var handState = 'wait', handText = 'No hand yet';
        if (hand && info.frameComplete === false) {
          handState = 'warn';
          handText = info.frameIssue === 'tooClose' ? 'Too close — move back' : 'Hand cropped — move back';
        } else if (hand) { handState = 'ok'; handText = 'Hand detected'; }
        var lightState = 'wait', lightText = 'Light —';
        /* P3b (P8 seam S7.2): the indicator reads the SAME
           palm-ROI measure the v111 quality gate judges
           (r.quality.palmMean, floored at QUALITY_PALM_DARK)
           whenever a frame carried one — whole-frame luma
           called the backlit L6 feed "Good light" while the
           gate was refusing it, because the bright surround
           is not the palm. Whole-frame remains only as the
           fallback for frames with no ROI reading. */
        var lightVal = null, lightFloor = 45;
        if (info && typeof info.palmMean === 'number' && isFinite(info.palmMean)) { lightVal = info.palmMean; lightFloor = QUALITY_PALM_DARK; }
        else if (info && typeof info.meanLuma === 'number' && isFinite(info.meanLuma)) { lightVal = info.meanLuma; }
        if (lightVal !== null) {
          if (lightVal < lightFloor) { lightState = 'warn'; lightText = 'Too dark'; }
          else if (typeof info.glareFrac === 'number' && info.glareFrac > 0.15) { lightState = 'warn'; lightText = 'Glare'; }
          else { lightState = 'ok'; lightText = 'Good light'; }
        }
        var steady = !!(frameRes && frameRes.armed);
        var k = handState + handText + '|' + lightState + '|' + (steady ? '1' : '0');
        if (k === key) return;
        key = k;
        setScanInd(prefix + 'IndHand', handState, handText);
        setScanInd(prefix + 'IndLight', lightState, lightText);
        setScanInd(prefix + 'IndSteady', steady ? 'ok' : 'wait', steady ? 'Holding steady' : 'Hold steady');
      },
      reset: function () {
        key = '';
        setScanInd(prefix + 'IndHand', 'wait', 'No hand yet');
        setScanInd(prefix + 'IndLight', 'wait', 'Light —');
        setScanInd(prefix + 'IndSteady', 'wait', 'Hold steady');
      }
    };
  }
  var balanceFlashPending = false;
  var walletInds = makeScanIndicators('w');
  var enrolInds = makeScanIndicators('e');
  var termInds = makeScanIndicators('t');
  var topupInds = makeScanIndicators('u');
  var enrolSession = B.createScanSession();
  var topupSession = B.createScanSession();
  function updateScanIndicators(info, frameRes) { walletInds.update(info, frameRes); }
  function resetScanIndicators() { walletInds.reset(); }
  /* v64: the per-surface scan pills — 'Ready' while a surface is armed
     (preview live, waiting for the Scan tap), 'Scanning' only while a
     tapped scan is actually running. The wallet pill predates this
     (v58); enrolment, terminal and Add Angles now carry the same pill. */
  function setSurfacePill(prefix, text) {
    var t = $(prefix + 'ScanPillText');
    if (t) t.textContent = text;
  }
  /* v58: the wallet card's state pill — 'Ready' while the view
     is armed (preview live, waiting for the Scan tap) and
     'Scanning' only while a tapped scan is actually running. */
  function setScanPill(text) {
    var t = $('wScanPillText');
    if (t) t.textContent = text;
  }
  function showWalletScan(ctx) {
    walletScanCtx = ctx;
    /* v99 (entry speed — the Chairman's 2.0 s / 2.5 s entry
       reports, 2026-11-30 00:23): the scan card opening is the
       last dead time before an entry or money scan — start the
       pipeline warm-up NOW, so the camera-arm and aim time the
       user spends anyway is also warm time. startWalletCamera
       already kicks again when the camera starts, and the
       runner's v83 gate still waits for full warmth; this kick
       only moves the start earlier. Idempotent, as everywhere. */
    try { Pipeline.enterScanView(); } catch (e) {}
    walletSession.enter();
    resetScanIndicators();
    setScanPill('Ready');
    scanTimerReset('w'); // v74: a fresh card never shows a previous scan's time
    $('walletScanCard').classList.remove('hidden');
    $('wScanTitle').textContent = ctx.title;
    $('wScanPrompt').textContent = ctx.prompt;
    $('wScanMsg').innerHTML = '';
    $('wScanDiag').innerHTML = '';
    $('wScanStatus').textContent = 'Starting the camera...';
    $('wScanRun').disabled = true;
    /* v101 (Chairman's screenshot, 2026-11-30 05:20): the card
       used to scroll its TOP into view, which left the camera
       block extending under the fixed bottom nav — the surface
       the user aims their palm at was partly covered. The scroll
       now centres the CAMERA BLOCK itself in the viewport (the
       same choice the Strengthen surface already made), and
       .camwrap carries a scroll-margin-bottom, so the block
       always rests fully above the nav bar. */
    var wCamwrap = $('walletScanCard').querySelector('.camwrap');
    if (wCamwrap && wCamwrap.scrollIntoView) wCamwrap.scrollIntoView({ behavior: 'smooth', block: 'center' });
    else $('walletScanCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
    syncCamToggle('walletAct');
    syncFlashToggle('walletAct');
    /* v79: every flow on this shared card authorises as the
       signed-in account (Add Money, Send Money, Biom Pay,
       Verify). When that account is blocked, the card shows the
       blocked state and the camera never starts — no scan is
       run, nothing can be authorised, and the person is told
       plainly why instead of meeting a vague failure after a
       scan. The test (walletBlockedActive) consults the sync
       engine's own-account latch AND the persisted blocked-ID
       set: the latch alone is memory-only (a Settings save
       clears it until the next pull), while the set survives
       restarts and settings changes. */
    if (walletBlockedActive()) {
      $('wScanStatus').textContent = 'Account blocked';
      var wBlkInfo = null;
      try { var wBlkMe = walletSessionPerson(); if (wBlkMe) wBlkInfo = blockedInfoFor(wBlkMe.id); } catch (e) {}
      $('wScanMsg').innerHTML = '<div class="error">' + BLOCKED_ACCOUNT_LINE + '<br>' + esc(blockedReasonLine(wBlkInfo)) + '</div>';
      $('wScanStart').disabled = true;
      return;
    }
    /* Fresh design (Chairman's order, 2026-11-29): the camera
       starts OFF. Showing the card never starts it — the user
       turns the camera on with the Start Camera button, and
       the scan itself still begins only on the Scan tap (the
       v58 manual-scan rule, unchanged). */
    $('wScanStart').disabled = false;
    $('wScanStatus').textContent = 'Camera is off.'; // v98: state only in the camera block (Chairman's order, 2026-11-29)
  }
  /* v79 (seat review): the single blocked test for every
     wallet camera/scan entry point — the card, Start Camera,
     the camera switch and Scan itself all run it, so a blocked
     account cannot be re-armed through the camera buttons
     after the card has shown the blocked state, and a block
     learned while the card is open is honoured at Scan time. */
  function walletBlockedActive() {
    if (Sync.state().blocked) return true;
    var me = null;
    try { me = walletSessionPerson(); } catch (e) { me = null; }
    return !!me && Sync.isBlocked(me.id);
  }
  function startWalletCamera() {
    if (walletBlockedActive()) { if (walletScanCtx) showWalletScan(walletScanCtx); return Promise.resolve(); }
    return Cam.start($('wScanVideo'), camFacing.walletAct, 'walletAct').then(function () {
      Pipeline.enterScanView();
      $('wScanRun').disabled = false;
      // v58 MANUAL SCAN (the Chairman's order, 2026-11-25):
      // opening the camera NEVER starts a scan. The card is
      // armed — preview live, guide frame up, Scan enabled —
      // and analysis begins only on the Scan tap
      // (runWalletScan). An untapped preview analyses nothing,
      // can produce no verdict and queues no scan record.
      $('wScanStatus').textContent = '';
    }).catch(function (e) { $('wScanMsg').innerHTML = cameraErrorHTML(e); $('wScanStatus').textContent = 'Camera blocked.'; });
  }
  function runWalletScan() {
    if (!walletScanCtx || palmScanBusy) return;
    if (walletBlockedActive()) { showWalletScan(walletScanCtx); return; }
    palmScanBusy = true;
    moneyCommitBusy = true; // v71: held until the flow's writes settle, not just the scan
    $('wScanRun').disabled = true;
    var ctx = walletScanCtx;
    walletControl = { cancelled: false, onFrame: function (info) { var fr = walletSession.frame({ hasHand: info.hasHand, pose: info.pose }); updateScanIndicators(info, fr); } };
    /* v83 (the warm gate — the same mechanism as the terminal,
       applied here because the wallet money-auth start is the
       identical shape: claim, timer, stream): the timed run
       begins when the pipeline reports warm, not at the tap.
       A tap that lands while the deep pre-warm is still in
       flight — the first Add Money scan after the app is
       reopened is the phone case — waits at the getting-ready
       status instead of paying the leftover warm-up inside
       the measured span. On a warm pipeline the gate resolves
       in a microtask and the span is the v74 span unchanged
       (v74: the tap is where analysis begins — v83 keeps that
       on every warm scan; the gate only redefines the start
       of a scan whose pipeline is not yet warm: it has not
       begun). A warm-up failure ends the invocation with the
       detector's own wording via the card's failure path —
       fail-closed, nothing authorised, and no scan record
       (no scan was judged), with a background warm retry
       kicked for the next tap. */
    if (Pipeline.warmState() !== 'ready') $('wScanStatus').textContent = 'Getting the scanner ready…';
    /* v83 board fix (Design seat, FIX-B): the wallet pill
       follows the same held-state pattern as the terminal —
       'Getting ready' while the getting-ready status shows,
       'Not ready' on warm failure (walletGateFailed keeps the
       settle from restoring 'Ready' over it), 'Ready' restored
       where the armed state is restored. */
    if (Pipeline.warmState() !== 'ready') setScanPill('Getting ready');
    var walletGateFailed = false;
    Pipeline.whenWarm().then(function (warm) {
      /* v83 app-seat fix (review 2, F2): a cancel during the
         warm wait can leave the card OPEN (the wScanCancel
         tap only sets the flag) — restore the armed state
         here, or Scan stays disabled with the getting-ready
         status stuck. A card already closed ignores both
         writes harmlessly. */
      if (walletControl.cancelled) { $('wScanRun').disabled = false; setScanPill('Ready'); $('wScanStatus').textContent = ''; return null; }
      /* v83 app-seat fix (review 2, F3a): walletScanFailed
         never touches wScanStatus — clear the getting-ready
         status on this failure path too. */
      if (warm !== 'ready') { Pipeline.retryWarm(); walletGateFailed = true; setScanPill('Not ready'); $('wScanStatus').textContent = 'Scanner not ready — tap Scan to try again.'; walletScanFailed({ fail: DETECTOR_FAIL_MSG, detectorFailed: true }); return null; }
      /* v83 board fix (Fraud Checking seat, FIX-A): warm-wait
         blocked re-check — a block learned while this tap waited
         at the gate (the v79 latch / persisted blocked-ID set
         can land mid-wait) must refuse BEFORE the flow runs.
         Take the pre-gate refusal path exactly (showWalletScan
         re-renders the blocked card) and never call ctx.run():
         no scan is judged and no scan record is created. */
      if (walletBlockedActive()) { showWalletScan(walletScanCtx); return null; }
      setScanPill('Scanning');
      scanTimerStart('w', 'Scanned in ');
      return ctx.run();
    })
      .catch(function (e) { walletScanFailed({ fail: 'Scan failed: ' + (e && e.message ? e.message : e) }); })
      .then(function () {
        palmScanBusy = false; moneyCommitBusy = false; walletSession.verdict();
        scanTimerStop('w'); // v74: the verdict is rendered by now — freeze the total in the pill
        // v58: a judged scan leaves the card ARMED, not
        // re-scanning — the next scan needs a fresh tap.
        if (!$('walletScanCard').classList.contains('hidden') && !walletGateFailed) setScanPill('Ready');
        checkPendingSwReload(); // v71: deliver a held update reload now the flow has settled
      });
  }
  function hideWalletScan() {
    if (walletControl) walletControl.cancelled = true;
    scanTimerStop('w'); // v74: leaving the card ends any still-ticking readout (a frozen verdict time is kept)
    walletSession.leave();
    $('walletScanCard').classList.add('hidden');
    walletScanCtx = null;
    Cam.stop();
    checkPendingSwReload(); // v71: closing the scan card is a flow boundary
  }
  /* SCAN-TIMER-BEGIN — v74: the on-screen scan timer (Chairman's
     order, 2026-11-26, quoted in the header note). Pure and
     injectable — the v74 suite drives it over a fake clock and
     fake interval timers. One timer per scan surface (w/e/t/u,
     bound to that surface's pill readout). The measured span is
     the user-facing scan: start() is called when the scan
     actually begins and stop() at the verdict. Timer-start
     definition (corrected by the v83 board, 2026-11-28): for
     the gated surfaces (terminal + wallet money-auth) the
     timer starts when the warm gate settles; on an already-warm
     pipeline that is effectively the tap and the span is the
     v74 span unchanged; for a cold gated scan the warm wait is
     excluded, so cold durationMs is not directly comparable
     with pre-v83 cold records. Ungated surfaces still start at
     the tap. The displayed value is the real
     elapsed milliseconds on THIS device, rendered in tenths by
     toFixed(1) (nearest tenth of the true value — never floored,
     never cached, never carried between scans). The tick is one
     textContent write every 100 ms on a pill element OUTSIDE the
     frame loop: the scan pipeline never reads the timer, so it
     cannot slow a scan or change a verdict. */
  function createScanTimer(deps) {
    deps = deps || {};
    var nowFn = typeof deps.now === 'function' ? deps.now : function () { return performance.now(); };
    var setInt = typeof deps.setInterval === 'function' ? deps.setInterval : function (fn, ms) { return setInterval(fn, ms); };
    var clearInt = typeof deps.clearInterval === 'function' ? deps.clearInterval : function (id) { clearInterval(id); };
    var TICK_MS = 100;
    var el = null, startMs = null, frozenMs = null, tickId = null, stopLabel = '', stopStampMs = null;
    function elapsedMs() {
      if (startMs === null) return 0;
      if (frozenMs !== null) return frozenMs;
      var d = nowFn() - startMs;
      return d > 0 ? d : 0;
    }
    function fmt(ms) { return (ms / 1000).toFixed(1) + 's'; }
    function paint() { if (el && frozenMs === null) el.textContent = fmt(elapsedMs()); }
    function clearTick() { if (tickId !== null) { clearInt(tickId); tickId = null; } }
    return {
      bind: function (element) { el = element || null; },
      start: function (label) {
        clearTick();
        stopLabel = typeof label === 'string' ? label : '';
        startMs = nowFn(); frozenMs = null; stopStampMs = null;
        paint();
        tickId = setInt(paint, TICK_MS);
      },
      stop: function () {
        if (startMs === null) return 0;
        if (frozenMs === null) {
          frozenMs = elapsedMs();
          stopStampMs = nowFn();
          clearTick();
          if (el) el.textContent = stopLabel + fmt(frozenMs);
        }
        return frozenMs;
      },
      reset: function () {
        clearTick(); startMs = null; frozenMs = null; stopStampMs = null;
        if (el) el.textContent = '';
      },
      elapsedMs: elapsedMs,
      elapsedText: function () { return fmt(elapsedMs()); },
      running: function () { return startMs !== null && frozenMs === null; },
      hasRun: function () { return startMs !== null; },
      startedAtMs: function () { return startMs; },
      stoppedAtMs: function () { return stopStampMs; },
      TICK_MS: TICK_MS
    };
  }
  /* SCAN-TIMER-END */
  var ScanTimers = { w: createScanTimer(), e: createScanTimer(), t: createScanTimer(), u: createScanTimer() };
  function scanTimerStart(prefix, label) {
    var tm = ScanTimers[prefix]; if (!tm) return;
    tm.bind($(prefix + 'ScanTimer')); tm.start(label);
  }
  function scanTimerStop(prefix) { var tm = ScanTimers[prefix]; if (tm) tm.stop(); }
  function scanTimerReset(prefix) { var tm = ScanTimers[prefix]; if (tm) tm.reset(); }
  /* v74 (scope extension): which surface timer measured the scan
     a sync record describes, so noteScan can stamp the record
     with the same real duration the on-screen timer showed.
     Kind-unique surfaces answer directly. verify / money-auth /
     identify run on BOTH the wallet card and the terminal: the
     scan in progress — or, for records written just after a
     verdict, the surface that stopped most recently — is the
     measurement (palmScanBusy serialises scans, so at most one
     surface is mid-scan when a record is written). No live timer
     reading -> null: the record rides unmeasured, never
     estimated. */
  function scanDurationForKind(kind) {
    var direct = { 'enrol': 'e', 'topup': 'u', 're-register': 'u', 'owner-unlock': 'w', 'field-test': 't' }[kind];
    if (direct) {
      var tm = ScanTimers[direct];
      return tm && tm.hasRun() ? Math.round(tm.elapsedMs()) : null;
    }
    var cands = [ScanTimers.w, ScanTimers.t].filter(function (t) { return t && t.hasRun(); });
    if (!cands.length) return null;
    var running = cands.filter(function (t) { return t.running(); });
    var pool = running.length ? running : cands;
    pool.sort(function (a, b) {
      var av = running.length ? (a.startedAtMs() || 0) : (a.stoppedAtMs() || 0);
      var bv = running.length ? (b.startedAtMs() || 0) : (b.stoppedAtMs() || 0);
      return bv - av;
    });
    return Math.round(pool[0].elapsedMs());
  }

  /* SCAN-GUIDANCE-BEGIN — v69: per-cause guidance for a failed
     wallet scan. The Chairman's 2026-11-26 friction report was
     one session cycling "unauthorised" → "antispoof" → "no
     hand" → recognised: three different alarming labels, none
     of which told him what to DO next. The verdict text itself
     is unchanged (honesty of verdicts is not negotiable — a
     genuine non-match still reads as a non-match); what this
     factory adds is the cause's own calm next step, derived
     from the same outcome object the verdict was built from,
     so the guidance can never contradict the verdict. Pure:
     the suite drives it over fabricated outcomes. */
  /* v110: the spoof aggregate's note shape. The scan
     factories compute a rich aggregate (score, reasons,
     frame counters, light tag) but, before v110, only the
     local DB log line ever saw it — the synced scan record
     carried the verdict text and null scores, so a false
     spoof on a genuine palm reached the server with no
     evidence attached. This projects the aggregate onto the
     fields Sync.noteScan shapes onto the record (the engine
     re-validates in spoofShapeOf; the server shapes again). */
  function spoofDiagOf(sp) {
    if (!sp || typeof sp !== 'object' || typeof sp.score !== 'number') return null;
    return {
      score: sp.score,
      reasons: Array.isArray(sp.reasons) ? sp.reasons.slice() : [],
      framesChecked: typeof sp.framesChecked === 'number' ? sp.framesChecked : undefined,
      framesFlagged: typeof sp.framesFlagged === 'number' ? sp.framesFlagged : undefined,
      lightTag: typeof sp.lightTag === 'string' ? sp.lightTag : undefined
    };
  }
  function createScanGuidance() {
    var LINES = {
      'poor-light': 'Turn the palm itself toward the light — light falling on the back of the hand does not light the palm.',
      'too-blurred': 'Hold the palm steady and give the camera a moment to focus on it — a blurred palm cannot be read.',
      'detector': 'Wait a few seconds, then tap Scan again — the detector loads once and then stays ready.',
      'spoof': 'Use the real hand itself, live in front of the camera — not a photo, a screen or a recording of it.',
      'liveness-static': 'Hold your real hand live in front of the camera and let it settle naturally — a tiny natural movement is expected.',
      'liveness-erratic': 'Hold one open palm steady in the frame and keep it there while the scan runs.',
      'strict-margin': 'Your palm matched, but not clearly enough above every other palm on this device. Scan again in brighter light, palm flat and fully in frame.',
      'strict-frames': 'Keep the palm in view a moment longer — a money scan needs the match confirmed on a second frame.',
      'hand-gate': 'This profile is registered to your other hand — present that hand, or switch to its profile.',
      'unreadable': 'Fit the whole palm in the frame, fingers spread, in brighter light, and hold it steady.',
      'nomatch': 'That palm did not match this profile. Use the registered hand, flat and fully in frame, in good light.',
      'generic': 'Position the open palm fully in the frame, in good light, hold it steady, and tap Scan again.'
    };
    function causeOf(out) {
      if (!out || typeof out !== 'object') return 'generic';
      /* v111: a quality refusal is its own cause, checked FIRST —
         it can carry a scored diag (the nomatch intercept keeps
         the scores on the record), and the diag rule below would
         otherwise rewrite its headline into the unauthorized
         wording, claiming a judgement that was never taken. */
      if (out.blurRefusal) return 'too-blurred'; // P3c: checked before poor-light — a lit-but-blurred refusal must not be coached as a light problem
      if (out.qualityRefusal) return 'poor-light';
      if (out.detectorFailed) return 'detector';
      var fail = typeof out.fail === 'string' ? out.fail : '';
      if (fail.indexOf('Spoof / Screen Replay') === 0) return 'spoof';
      if (fail.indexOf('Liveness check failed') === 0) {
        return (fail.indexOf('did not move') !== -1 || fail.indexOf('still photo') !== -1) ? 'liveness-static' : 'liveness-erratic';
      }
      if (fail.indexOf('Liveness could not be confirmed') === 0) return 'liveness-static';
      if (out.r && typeof out.r.reason === 'string' && out.r.reason.indexOf('liveness could not be confirmed') !== -1) return 'liveness-static';
      if (out.strictMoney && out.strictMoney.block === 'margin') return 'strict-margin';
      if (out.strictMoney && out.strictMoney.block === 'frames') return 'strict-frames';
      if (out.diag && out.diag.strictBlock === 'margin') return 'strict-margin';
      if (out.diag && out.diag.strictBlock === 'frames') return 'strict-frames';
      if (out.diag && out.diag.handGate) return 'hand-gate';
      if (fail.indexOf('No usable open palm') === 0) return 'unreadable';
      if (fail.indexOf('Matched, but not clearly enough') === 0) return 'strict-margin';
      if (out.diag && (typeof out.diag.edcc === 'number' || typeof out.diag.neural === 'number')) return 'nomatch';
      return 'generic';
    }
    function lineFor(out) {
      var c = causeOf(out);
      return { cause: c, line: LINES[c] };
    }
    /* The causes for which a thin bank is the plausible root
       and the Strengthen offer belongs on the failure sheet:
       scored-but-refused outcomes. A detector failure, a spoof
       conviction or a wrong-hand scan is not a thin-bank
       problem and never carries the offer. */
    var STRENGTHEN_CAUSES = { 'nomatch': true, 'strict-margin': true, 'strict-frames': true, 'unreadable': true };
    function strengthenApplies(out) { return STRENGTHEN_CAUSES[causeOf(out)] === true; }
    return { causeOf: causeOf, lineFor: lineFor, strengthenApplies: strengthenApplies, LINES: LINES };
  }
  /* SCAN-GUIDANCE-END */
  var ScanGuidance = createScanGuidance();

  /* v53: the measured diagnosis panel rendered under a failed
     scan's message — on the wallet card and at the terminal.
     The lines come from B.scanDiagnosisLines over the outcome's
     diag, which the streams build from the same values the
     scan's log record carries. No diag (a spoof verdict, a
     camera failure, a scan with no scored frame) -> no panel. */
  function scanDiagHTML(diag) {
    var lines = B.scanDiagnosisLines(diag);
    if (!lines.length) return '';
    return '<div class="diagpanel"><div class="diagtitle">Why this scan failed</div>' +
      lines.map(function (l) { return '<div class="diagrow">' + esc(l) + '</div>'; }).join('') + '</div>';
  }
  function walletScanFailed(out) {
    // v43: a scan cancelled by navigation/close ends silently —
    // the card closes instead of showing a failure for a scan
    // nobody is looking at any more.
    if (out && out.stopped) { hideWalletScan(); renderWallet(); return; }
    /* v109 (Order 2 — the Chairman's wording, 2026-11-30): on
       this customer card a palm that did not match reads
       exactly "Palm didn't match — unauthorized palm." — the
       entry scan and the money authorisations (Add Money,
       Biom Pay) all render through here. It replaces both the
       old fallback ("The scan did not verify. Nothing was
       authorised." — the scored non-match outcome carries no
       fail text, so the fallback WAS the customer wording) and
       the identify stream's long non-match sentence. Genuine
       other-cause outcomes keep their own words: a matched
       palm blocked by the strict money rule, a spoof or
       liveness verdict, an unreadable palm, a detector or
       camera failure — each arrives with its fail text and a
       non-'nomatch' guidance cause, and passes through
       untouched. The merchant terminal's BLOCKED wording is a
       different surface and is not touched. */
    var failText109 = out && typeof out.fail === 'string' && out.fail ? out.fail : null;
    var cause109 = ScanGuidance.causeOf(out);
    if (cause109 === 'nomatch' || cause109 === 'hand-gate' ||
        (failText109 && failText109.indexOf('This palm did not match') === 0) ||
        (!failText109 && !out)) {
      failText109 = "Palm didn't match — unauthorized palm.";
    }
    $('wScanMsg').innerHTML = '<div class="error">' + esc(failText109 || 'The scan did not verify. Nothing was authorised.') + '</div>';
    // v53: under the message, the measured diagnosis panel.
    // v60: the panel is ALL a failed scan shows here — the
    // v53 owner-recovery entry that used to hang off the
    // wallet-open failures moved to My Account → Palm
    // Identity (Strengthen my palm / Neural scan /
    // Re-register this palm), because wallet entry is no
    // longer a scan and so can no longer fail as one. The
    // panel itself stays where it belongs: on actual scan
    // failures — terminal, money auth, quick verify.
    // v100 (Chairman's clutter order, 2026-11-30 01:21): the
    // numeric diagnosis panel no longer renders on THIS
    // customer card — score/bar readouts ("PalmNet score:
    // 0.000 — the bar is 0.59") are developer diagnostics, and
    // customers see verdicts, not numbers. The customer card
    // shows the verdict, the plain-language "What to try next"
    // guidance and the Strengthen offer; the measured panel
    // itself (scanDiagHTML / B.scanDiagnosisLines) is
    // unchanged and still renders on the terminal's failure
    // surfaces, the owner tooling it was built for. The scan
    // RECORD keeps its scores exactly as before (Sync.noteScan
    // below) — only the customer rendering changes.
    var ctx = walletScanCtx;
    /* v102: the entry context (openEntryScan) names the
       profile being entered. At entry there is no signed-in
       session, so the v79 spoof attribution below found
       nobody and the scored Denied rode anonymously — and
       the judged failures that carry no diagnosis (spoof,
       liveness, no-usable-palm) noted nothing at all, which
       is why the Chairman's failed entry of 2026-11-30 10:39
       left no server trace and could not be diagnosed. The
       entry target is the attribution for all of them. An
       outcome the caller already recorded (entryNoted — the
       unreadable-bank refusal) is never recorded twice.
       Money contexts set no entryFor and are byte-identical
       to before. */
    var entryFor = (ctx && ctx.entryFor) || null;
    var entryAlreadyNoted = !!(out && out.entryNoted);
    // v56 Scan Sync: a judged scan that failed queues its record
    // too — the Chairman asked to see every scan, not only passes.
    // (No diag = no judged scan — a camera failure queues nothing.)
    /* v79 (abuse category: spoofing): a SPOOF verdict on a
       wallet authorisation is attributed to the signed-in
       account — someone is presenting a photo or a screen to
       this phone's money scan, and the server counts those
       (owner-device, attributed) toward its spoof auto-block.
       It replaces the anonymous Denied record below for this
       scan: the attributed record is strictly more informative,
       and one scan must not write two records. The ordinary
       Denied record keeps its v53 shape untouched. */
    /* v111: a quality refusal notes its own record — result
       'Denied — Poor Light', carrying the quality summary, any
       spoof aggregate as evidence, and the scores when the exit
       produced them. It replaces the Denied record below for
       this scan (one scan, one record), exactly as the v79
       spoof attribution replaces it for spoofs. An outcome a
       stream already noted itself (the identify stream's
       qualityOut) is never noted twice. */
    var qualityNoted = false;
    if (!entryAlreadyNoted && !(out && out.qualityNoted) && ctx && ctx.syncKind && out && out.qualityRefusal) {
      var meQuality = walletSessionPerson() || entryFor;
      scanTimerStop('w');
      Sync.noteScan({ kind: ctx.syncKind, profileName: meQuality ? meQuality.name : '', biomId: meQuality ? meQuality.id : '', hand: out.diag ? (out.diag.probeHand || null) : null, edccScore: out.diag && typeof out.diag.edcc === 'number' ? out.diag.edcc : null, palmnetScore: out.diag && typeof out.diag.neural === 'number' ? out.diag.neural : null, result: out.blurRefusal ? 'Denied — Too Blurred' : 'Denied — Poor Light', fieldTest: fieldModeOn(), quality: out.quality || null, spoof: out.spoof || null });
      qualityNoted = true;
    }
    var spoofAttributed = false;
    if (!entryAlreadyNoted && ctx && ctx.syncKind && out && typeof out.fail === 'string' && out.fail.indexOf('Spoof / Screen Replay') === 0) {
      /* v102: at wallet ENTRY there is no signed-in account
         yet — the attribution falls back to the profile being
         entered (the claimed identity the spoof was presented
         against, on this device, exactly the v79 reasoning
         for the signed-in account). */
      var meSpoof = walletSessionPerson() || entryFor;
      if (meSpoof) {
        scanTimerStop('w');
        Sync.noteScan({ kind: ctx.syncKind, profileName: meSpoof.name, biomId: meSpoof.id, hand: out.diag ? (out.diag.probeHand || null) : null, edccScore: out.diag && typeof out.diag.edcc === 'number' ? out.diag.edcc : null, palmnetScore: out.diag && typeof out.diag.neural === 'number' ? out.diag.neural : null, result: 'Spoof / Screen Replay Detected', fieldTest: fieldModeOn(), spoof: out.spoof || null });
        spoofAttributed = true;
      }
    }
    if (!qualityNoted && !spoofAttributed && ctx && ctx.syncKind && out && out.diag) {
      scanTimerStop('w'); // v74 (Seat 1 fix): freeze first, so the record stamps the shown total
      /* v102: for the entry context the record names the
         profile being entered and its result carries the
         stage when the stage is not a plain score refusal —
         the frozen record schema (B.syncScanRecord) has no
         reason field, so result is where the reason rides.
         The scored refusal itself stays plain 'Denied' with
         its scores, exactly as money records carry it. */
      var entryResult = 'Denied';
      if (entryFor) {
        if (out.detectorFailed) entryResult = 'Denied — Scanner Not Ready';
        else if (out.diag && out.diag.handGate) entryResult = 'Denied — Wrong Hand';
        else if (out.r && typeof out.r.reason === 'string' && out.r.reason.indexOf('liveness could not be confirmed') !== -1) entryResult = 'Denied — Liveness Not Confirmed';
      }
      Sync.noteScan({ kind: ctx.syncKind, profileName: entryFor ? entryFor.name : '', biomId: entryFor ? entryFor.id : '', hand: out.diag.probeHand || null, edccScore: typeof out.diag.edcc === 'number' ? out.diag.edcc : null, palmnetScore: typeof out.diag.neural === 'number' ? out.diag.neural : null, result: entryFor ? entryResult : 'Denied',
        crossEdccId: out.diag.crossEdccId || null, crossEdccScore: typeof out.diag.crossEdccScore === 'number' ? out.diag.crossEdccScore : null, crossNeuralId: out.diag.crossNeuralId || null, crossNeuralScore: typeof out.diag.crossNeuralScore === 'number' ? out.diag.crossNeuralScore : null });
    }
    /* v102: the judged entry failures that carry NO diagnosis
       — the liveness refusals and the no-usable-palm exit
       return no diag, so the branches above note nothing for
       them (the spoof exit is covered by the branch above).
       For the entry context they now note one attributed
       record whose result carries the stage, with null scores
       (none were produced) and the measured duration the sync
       engine stamps. Non-judged endings — a camera error, a
       cancel — match no stage and still queue nothing,
       exactly as before. */
    if (!entryAlreadyNoted && !spoofAttributed && entryFor && ctx.syncKind && out && typeof out.fail === 'string' && !out.diag) {
      var entryStage = null;
      if (out.detectorFailed) entryStage = 'Scanner Not Ready';
      else if (out.fail.indexOf('Liveness check failed') === 0 || out.fail.indexOf('Liveness could not be confirmed') === 0) entryStage = 'Liveness Not Confirmed';
      else if (out.fail.indexOf('No usable open palm') === 0) entryStage = 'No Usable Palm';
      if (entryStage) {
        scanTimerStop('w'); // v74: freeze first, so the record stamps the shown total
        Sync.noteScan({ kind: ctx.syncKind, profileName: entryFor.name, biomId: entryFor.id, hand: null, edccScore: null, palmnetScore: null, result: 'Denied — ' + entryStage });
      }
    }
    /* v69: under the verdict, the cause's own next step — and,
       when this profile's bank is thin and the cause is a
       scored-but-refused one, the Strengthen offer into the
       existing Add Angles flow (the same door My Account's
       "Strengthen my palm" opens). The verdict text above is
       untouched; this panel only ever adds guidance. */
    var guide = ScanGuidance.lineFor(out);
    var extraHtml = '<div class="diagpanel"><div class="diagtitle">What to try next</div><div class="diagrow">' + esc(guide.line) + '</div></div>';
    var meNow = walletSessionPerson();
    if (meNow && personHasMethod(meNow) && B.palmBankThin(meNow.palmProfile) && ScanGuidance.strengthenApplies(out)) {
      extraHtml += '<div style="margin-top:10px"><button class="btn primary" id="wScanStrengthen">Strengthen your palm</button>' +
        '<div class="sub" style="margin-top:6px">This palm was enrolled once and never strengthened. Adding angles gives the scanner more of your palm to recognise, so scans like this one pass more reliably.</div></div>';
    }
    $('wScanDiag').innerHTML = extraHtml;
    var strengthenBtn = $('wScanStrengthen');
    if (strengthenBtn) strengthenBtn.addEventListener('click', function () {
      var p = walletSessionPerson();
      hideWalletScan();
      if (p) openTopup(p.id);
    });
    $('wScanRun').disabled = false;
    Snd.buzz();
  }
  /* v53 OWNER RECOVERY — v60 RELOCATED: the lockout this
     breaks is unchanged — a genuine owner whose thin bank
     scores just under the bar is refused by the same bars at
     Add Angles (the v49 banking guard), so the bank that is
     failing him can never grow. What moved is only the ENTRY:
     at v53-v59 the entry hung off a failed wallet-open scan;
     at v60 wallet entry is no longer a scan, so the same
     actions live on the owner's own Palm Identity card
     (My Account): "Strengthen my palm" runs the existing
     guided Add Angles capture under that same guard, and
     "Re-register this palm" enters through openRecoveryTopup
     so a guard refusal inside that capture offers the same
     confirmation-gated re-registration (see runTopupCapture).
     The guards, the grant and the typed REPLACE are the
     v53/v55 machinery, untouched — only the door moved. */
  $('wScanStart').addEventListener('click', startWalletCamera);
  camRestarters.walletAct = function () {
    // v49: this restarter was the one camera-start caller with no
    // rejection path — a failed restart vanished silently and the
    // scan card sat dead. It now surfaces the same camera error
    // as startWalletCamera.
    // v58: a camera switch re-arms the card — it never starts a
    // scan. (Mid-scan, the running stream simply continues on
    // the new camera, exactly as the v57 switch behaves; the
    // busy branch below leaves its status line alone.)
    // v79: a blocked account is never re-armed by a camera switch.
    if (walletBlockedActive()) { if (walletScanCtx) showWalletScan(walletScanCtx); return; }
    Cam.start($('wScanVideo'), camFacing.walletAct, 'walletAct').then(function () {
      if (!palmScanBusy && walletScanCtx) {
        $('wScanRun').disabled = false;
        $('wScanStatus').textContent = '';
      }
    }).catch(function (e) { $('wScanMsg').innerHTML = cameraErrorHTML(e); $('wScanStatus').textContent = 'Camera blocked.'; });
  };
  $('wScanRun').addEventListener('click', runWalletScan);
  $('wScanCancel').addEventListener('click', function () {
    if (palmScanBusy) { if (walletControl) walletControl.cancelled = true; return; }
    hideWalletScan();
    renderWallet();
  });

  /* v96: the profile list on the closed wallet is the Scan to
     Enter picker — name, Biom ID and registered hand; tapping
     a card opens the entry scan for that profile, and only
     that profile's own palm opens the wallet. A BLOCKED
     profile is the one exception, and it is the frozen block
     rules (not convenience) that make it: a blocked account
     may not run any scan at all (v79), yet must still enter
     and view its wallet with the block and its reason shown
     (v89) — so its card opens the view-only wallet directly
     and says so on its face. */
  function renderWalletProfiles(people) {
    /* v64 (Seat 1 L-1): the static skeleton retires the moment real
       content renders — the chooser is never a blank frame. */
    var skel = $('walletProfilesSkeleton');
    if (skel) skel.classList.add('hidden');
    var withPalm = people.filter(function (p) { return personHasMethod(p); });
    $('walletProfiles').innerHTML = withPalm.length
      ? withPalm.map(function (p) {
          var hand = B.palmProfileHand(p.palmProfile);
          var blocked = false;
          try { blocked = !!Sync.isBlocked(p.id) || (Sync.state().blocked && Sync.state().blockedBiomId === p.id); } catch (e) { blocked = false; }
          var sub = blocked
            ? 'Blocked — tap to view your wallet (view only)'
            : encoderBankLegacy(p.palmProfile)
              ? 'Palm re-scan needed — tap to re-scan your palm'
              : 'Tap, then scan your palm to enter' + (hand ? ' · ' + (hand === 'left' ? 'Left' : 'Right') + ' palm registered' : '');
          return '<button class="profilecard" data-open-wallet="' + esc(p.id) + '" data-blocked="' + (blocked ? '1' : '') + '"><span class="pc-name">' + esc(p.name) + '</span><span class="pc-id">' + esc(p.id) + '</span><span class="pc-sub">' + esc(sub) + '</span></button>';
        }).join('')
      : '<p class="sub" style="margin:0">' + (people.some(function (p) { return B.palmprintProfileFormat(p.palmProfile) === 'legacy'; })
        ? 'Palm re-scan needed: your palm was enrolled in the previous template format, which this scanner cannot read. Re-scan it from the owner Registry (Re-scan Palm) — or reset this device in Settings and register again.'
        : 'No palm is registered on this device yet. Register your palm first.') + '</p>';
    document.querySelectorAll('[data-open-wallet]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.dataset.blocked === '1') { openWalletDirect(b.dataset.openWallet); return; }
        openEntryScan(b.dataset.openWallet);
      });
    });
  }
  /* Open a wallet WITHOUT a scan — used only where a scan is
     not the gate: a just-completed enrolment (registration
     itself authenticated the palm) and a blocked profile's
     view-only entry (v79/v89 above). Session only. */
  function openWalletDirect(personId) {
    var person = walletPeopleCache.find(function (p) { return p.id === personId; });
    if (!person) return;
    walletSessionId = personId;
    hideWalletScan();
    try { window.scrollTo(0, 0); } catch (e) {} // v96: entering a wallet starts at its top, wherever the picker tap happened
    renderWallet();
  }
  /* Entry history, kept in one place: at v50–v59 wallet entry
     was a scan; at v60 (Chairman's order, 2026-11-25) it became
     a tap with no scan and no record; at v96 (Chairman's
     order, 2026-11-29 — the approved design) Palm Scan to
     Enter returned as openEntryScan above: a per-profile 1:1
     verify on the shared wallet scan card, judged and
     recorded as kind 'verify'. The strict money rule never
     belonged on entry in any era — it stays on the
     money-moving authorisations only (Add Money, Biom Pay,
     terminal Biom Pay), which keep using the shared card
     exactly as before. No 'wallet-open' sync kind is produced:
     entry rides the existing 'verify' kind. */
  function closeWalletSession() {
    var wasOpen = !!walletSessionId;
    walletSessionId = null;
    Cam.stop();
    /* v96: closing locks — entry is Palm Scan to Enter now, so
       the closed wallet returns to the Scan to Enter picker
       (or the enrolment pointer when no palm is registered),
       for one profile exactly as for several. The v60
       single-profile exception retired with tap entry. */
    renderWallet();
    if (wasOpen) toast('Wallet closed.');
  }
  $('wCloseWallet').addEventListener('click', closeWalletSession);

  /* Add Money — v96 (Chairman's order, 2026-11-29): the design's
     flow — amount -> OWN palm authorises -> money added. There
     is NO payment-method picker on this sheet: the money comes
     from the wallet's first linked funding account (the design's
     "added automatically"), and linking lives on Profile →
     Linked Wallets, where it always belonged. The money path
     itself is untouched: the same walletApplyAddMoney on the
     same real account record, under the same strict-money palm
     authorisation.
     v100 (Chairman's order, 2026-11-30 04:49): the funding-
     account LINK GATE is removed — a wallet with NO linked
     funding account adds exactly like a linked one. The money
     is demo money either way, so an unlinked add settles
     against the built-in DEMO funding account below and every
     surface that names the source says so honestly. The demo
     account rides only on the working copy handed to
     walletApplyAddMoney and is stripped from the record before
     it is stored, so a profile's real linked accounts are
     never rewritten by an add. */
  var DEMO_FUNDING_ACCOUNT = { id: 'demo-funding', type: 'Demo', label: 'TSG Biom demo funding (no linked account)' };
  /* The funding plan for an Add Money: the wallet's first real
     linked account when one exists; otherwise a working copy of
     the person carrying the demo funding account, so the frozen
     walletApplyAddMoney settles the add exactly as it does for
     a linked wallet. */
  function addMoneyPerson(person) {
    var w = B.walletEnsurePerson(person).wallet;
    var first = w.linkedAccounts && w.linkedAccounts[0];
    if (first) return { person: person, account: first, demo: false };
    var copy = {}; Object.keys(person).forEach(function (k) { copy[k] = person[k]; });
    var wc = {}; Object.keys(w).forEach(function (k) { wc[k] = w[k]; });
    wc.linkedAccounts = [DEMO_FUNDING_ACCOUNT];
    copy.wallet = wc;
    return { person: copy, account: DEMO_FUNDING_ACCOUNT, demo: true };
  }
  function renderAddFromLine(me) {
    var plan = addMoneyPerson(me);
    if (plan.demo) {
      $('wAddFromLine').textContent = 'From Demo — TSG Biom demo funding (no funding account linked). Demo money only.';
    } else {
      $('wAddFromLine').textContent = 'From ' + plan.account.type + ' — ' + plan.account.label + ' (your linked funding account, set on Profile → Linked Wallets).';
    }
    return plan.account;
  }
  /* v64 (Seat 3 R-UX2 + Seat 1 M-3): projected post-transaction
     balance on the amount screens — display-only arithmetic from the
     balance captured when the card opened and the amount as typed;
     it authorises nothing and is never written anywhere. And the
     Send step bar: the same transform-driven progress the enrolment
     flow uses, advanced at the flow's existing step boundaries. */
  var projBase = { add: 0, send: 0, pay: 0 };
  function updateProjected(amountId, lineId, key, dir) {
    var line = $(lineId);
    if (!line) return;
    var field = $(amountId);
    var raw = field ? field.value : '';
    var n = Number(raw);
    if (raw === '' || !isFinite(n) || n <= 0) { line.textContent = ''; return; }
    line.textContent = 'Balance after: ' + fmtBDT(projBase[key] + dir * n);
  }
  [['wAddAmount', 'wAddProjected', 'add', 1], ['wPayAmount', 'wPayProjected', 'pay', -1]].forEach(function (cfg) {
    var field = $(cfg[0]);
    if (field) field.addEventListener('input', function () { updateProjected(cfg[0], cfg[1], cfg[2], cfg[3]); });
  });
  $('wAddOpen').addEventListener('click', function () {
    var me = walletSessionPerson();
    if (!me) return;
    $('walletHome').classList.add('hidden');
    $('walletAdd').classList.remove('hidden');
    $('wAddMsg').innerHTML = '';
    $('wAddBalance').textContent = fmtBDT(B.walletEnsurePerson(me).wallet.balance);
    projBase.add = B.walletEnsurePerson(me).wallet.balance;
    updateProjected('wAddAmount', 'wAddProjected', 'add', 1);
    renderAddFromLine(me);
  });
  $('wAddBack').addEventListener('click', function () { renderWallet(); });
  $('wAddScan').addEventListener('click', function () {
    var me = walletSessionPerson();
    if (!me) return;
    var amt = B.walletValidateAmount($('wAddAmount').value);
    if (!amt.ok) { $('wAddMsg').innerHTML = '<div class="error">' + esc(amt.error) + '</div>'; return; }
    /* v100 (Chairman's order, 2026-11-30 04:49): no funding-
       account gate — the add proceeds linked or unlinked; an
       unlinked wallet settles against the demo funding account
       (addMoneyPerson), labelled as demo everywhere it shows. */
    var usedDemoFunding = false;
    showWalletScan({
      title: 'Add money — confirm with your own palm',
      syncKind: 'money-auth', // v56 Scan Sync kind for this context
      prompt: 'Scan YOUR OWN palm to add ' + fmtBDT(amt.amount) + ' of demo money to your wallet. Another person\'s palm, or no match, adds nothing.',
      run: function () {
        /* v82: the target person is read by id and the stream
           starts on that one row's unseal; the full list loads
           concurrently and is awaited only by the stream's
           impostor tail (opts.peopleReady — the strict-money
           margin still sees every profile, and a list failure
           fails the scan closed there). The by-id read failing
           fails this flow exactly as the full load's failure
           did; a missing row falls back to the session person,
           as the find-or-me fallback did. */
        var peopleReady = DB.all('people');
        peopleReady.catch(function () {}); // hygiene branch — the stream's own branch carries the rejection
        return DB.get('people', me.id).then(function (got) {
          /* v100: the by-id record is planned the same way as the
             session person — a real linked account when present,
             the demo funding account (working copy only) when
             not, so the strict scan and the settle run unchanged
             for an unlinked wallet. */
          var plan = addMoneyPerson(got || me);
          var fresh = plan.person;
          var accountId = plan.account.id;
          usedDemoFunding = plan.demo;
          return streamVerifyPalm($('wScanVideo'), $('wScanStatus'), fresh, [], null, function () {}, walletControl, { strictMoney: true, peopleReady: peopleReady }).then(function (out) {
            var auth = authFromVerify(out, fresh.id);
            if (!auth.verified) { walletScanFailed(out); return; }
            return DB.nextSeq('demoSeq', 1).then(function (seq) {
              var res = B.walletApplyAddMoney(fresh, amt.amount, accountId, auth, Date.now(), B.walletDemoRef(seq));
              if (!res.ok) { $('wScanMsg').innerHTML = '<div class="error">' + esc(res.error) + '</div>'; $('wScanRun').disabled = false; return; }
              /* v100: the demo funding account was working-copy
                 only — strip it before the record is stored, so
                 the stored profile keeps exactly the linked
                 accounts it really has (none, here). The ledger
                 entry keeps its honest Demo source naming. */
              if (usedDemoFunding) {
                res.person.wallet.linkedAccounts = res.person.wallet.linkedAccounts.filter(function (a) { return !a || a.id !== DEMO_FUNDING_ACCOUNT.id; });
              }
              return DB.put('people', res.person).then(function () {
                /* v67: the Inbox event is written HERE — on the
                   success path only, after the updated record is
                   stored. A refused scan or a failed apply never
                   reaches this line, so it can never notify. */
                Inbox.add(res.person.id, Inbox.event('add', { amount: res.entry.amount, balanceAfter: res.entry.balanceAfter, ref: res.entry.ref, detail: 'From ' + res.entry.accountType + ' — ' + res.entry.accountLabel + ' · Demo money' }));
                scanTimerStop('w'); // v74 (Seat 1 fix): freeze first, so the record stamps the shown total
                Sync.noteScan({ kind: 'money-auth', profileName: fresh.name, biomId: fresh.id, hand: out.diag ? out.diag.probeHand : null, edccScore: out.diag ? out.diag.edcc : null, palmnetScore: out.diag ? out.diag.neural : null, result: 'Verified' });
                noteMoneyProfile(res.person); // v78: mirror the new balance + ledger to the dashboard dossier
                balanceFlashPending = true;
                hideWalletScan();
                return renderWallet();
              }).then(function () {
                $('wHomeMsg').innerHTML = '<div class="success">' + fmtBDT(res.entry.amount) + ' of demo money added from ' + esc(res.entry.accountType) + ' — ' + esc(res.entry.accountLabel) + '. New demo balance: ' + fmtBDT(res.entry.balanceAfter) + '.<br>Reference: ' + esc(res.entry.ref) + ' (demo reference — not a ' + esc(res.entry.accountType) + ' transaction ID).<br>Scanned in ' + ScanTimers.w.elapsedText() + '.</div>';
                toast('Demo money added');
                Snd.chime();
              });
            });
          });
        });
      }
    });
  });

  /* ---------------- Wallet Biom Pay (v63) --------------------------
     The Chairman's wallet Pay (2026-11-25 10:47): the customer
     chooses a PARTNER STORE first — from the store list this app
     already knows (the same STORES the enrolment home-store and
     the terminal use; if that list were empty the card shows an
     honest empty state and invents nothing) — then enters the
     amount, then scans their OWN palm under the strict money
     rule: a fourth strict site, added by his explicit order.
     The payment completes exactly as a terminal Biom Pay does
     today — no linked-wallet requirement (v100, Chairman's
     order 2026-11-30 01:20: the palm authorisation alone
     authorises; a linked wallet only routes the bKash sandbox
     rail), same biometric-only limits, same BIOM-PAY record
     and status — and Palm Loyalty
     points (1 per BDT 10) are credited only after the payment
     record exists (the v59 D6 rule). */
  $('wPayOpen').addEventListener('click', function () {
    var me = walletSessionPerson();
    if (!me) return;
    $('walletHome').classList.add('hidden');
    $('walletPay').classList.remove('hidden');
    $('wPayBalance').textContent = fmtBDT(B.walletEnsurePerson(me).wallet.balance);
    projBase.pay = B.walletEnsurePerson(me).wallet.balance;
    updateProjected('wPayAmount', 'wPayProjected', 'pay', -1);
    $('wPayMsg').innerHTML = '';
    /* v96: reopening the sheet starts clean — a Confirm left
       pending by an earlier authorisation never survives into
       a new visit (its settlement closure is dropped). */
    pendingPayExec = null;
    $('wPayConfirm').classList.add('hidden');
    var hasStores = $('wPayStore').options.length > 0;
    $('wPayEmpty').classList.toggle('hidden', hasStores);
    $('wPayScan').disabled = !hasStores;
    /* v71: for a bKash-linked profile, say which rail will
       settle BEFORE the palm is scanned — sandbox, demo, or
       unreachable — from the API's own mode answer. */
    $('wPayRailLine').textContent = '';
    if (me.walletProvider === 'bKash' && BkashRail.hasTransport()) {
      BkashRail.mode().then(function (m) {
        if (m && m.mode === 'sandbox') $('wPayRailLine').textContent = 'Settlement rail: bKash Sandbox (test mode) — after your palm authorises, you confirm on bKash\u2019s own sandbox page. No real money.';
        else if (m && m.mode === 'demo') $('wPayRailLine').textContent = 'Settlement rail: demo ledger — the bKash sandbox is not connected on the payment server yet.';
        else $('wPayRailLine').textContent = 'Settlement rail: the payments rail answered an unexpected mode — a bKash payment cannot start.';
      }).catch(function () {
        $('wPayRailLine').textContent = 'Settlement rail: payment server unreachable — a bKash payment cannot start right now.';
      });
    }
  });
  $('wPayBack').addEventListener('click', function () { renderWallet(); });
  $('wPayScan').addEventListener('click', function () {
    var me = walletSessionPerson();
    if (!me) return;
    var amt = B.walletValidateAmount($('wPayAmount').value);
    if (!amt.ok) { $('wPayMsg').innerHTML = '<div class="error">' + esc(amt.error) + '</div>'; return; }
    var amount = amt.amount;
    var store = $('wPayStore').value;
    /* v71 Seat 3 RC-3: for a bKash-linked profile the rail's
       mode is probed BEFORE the scan opens, so the words the
       user authorises under name the rail that will actually
       settle — sandbox test money is never called demo money.
       ONE probe governs the whole attempt: the prompt now and
       the branch after authorisation. A failed probe or an
       unexpected mode stops here: no scan, no settlement. */
    var openPayScan = function (probedMode) {
    showWalletScan({
      title: 'Biom Pay — authorise with your palm',
      syncKind: 'money-auth', // v56 Scan Sync kind for this context
      prompt: probedMode === 'sandbox'
        ? 'Scan YOUR OWN palm to pay ' + fmtBDT(amount) + ' at ' + store + ' through the bKash Sandbox (TEST MODE — no real money). Only your palm can start a payment from your wallet.'
        : 'Scan YOUR OWN palm to pay ' + fmtBDT(amount) + ' of demo money at ' + store + '. Only your palm can authorise a payment from your wallet.',
      run: function () {
        return DB.all('people').then(function (people) {
          var fresh = people.find(function (p) { return p.id === me.id; }) || me;
          /* v118: the verify runs against the genuine bank
             first. When it does not authorise and the person
             carries a Safety-hand bank — and the outcome is a
             judged non-match, not a spoof / quality / detector
             refusal (duressRetryable) — the SAME verify runs
             once against the Safety-hand bank, the strict
             money rule unchanged. A Safety-hand pass authorises
             EXACTLY like a genuine pass on every surface; only
             the scan record (duress: true) and the payment
             (created held) know the difference. */
          var payDuress = false;
          var runPayVerify = function (target, isDuress) {
            return streamVerifyPalm($('wScanVideo'), $('wScanStatus'), target, people, null, function () {}, walletControl, { strictMoney: true }).then(function (out) {
              var auth = authFromVerify(out, fresh.id);
              if (!auth.verified) {
                if (!isDuress && duressRetryable(out)) {
                  var dTarget = personWithDuressTarget(fresh);
                  if (dTarget) return runPayVerify(dTarget, true);
                }
                walletScanFailed(out); return;
              }
              payDuress = isDuress;
              return proceedWithPayAuth(out);
            });
          };
          var proceedWithPayAuth = function (out) {
            scanTimerStop('w'); // v74 (Seat 1 fix): freeze first, so the record stamps the shown total
            Sync.noteScan({ kind: 'money-auth', profileName: fresh.name, biomId: fresh.id, hand: out.diag ? out.diag.probeHand : null, edccScore: out.diag ? out.diag.edcc : null, palmnetScore: out.diag ? out.diag.neural : null, result: 'Verified', duress: payDuress });
            /* v100 (Chairman's order, 2026-11-30 01:20): the
               linked-wallet gate is REMOVED — the strict palm
               authorisation above is the whole authority for a
               Biom Pay, exactly as the terminal flow's record
               stands on the scan. A linked bKash wallet now only
               routes the sandbox rail (the probe/branch below);
               an unlinked profile settles on the demo path with
               an empty provider, honestly labelled as a TSG Biom
               record. The biometric-only limits below stand. */
            if (fresh.limits && fresh.limits.perTx && amount > fresh.limits.perTx) {
              $('wScanMsg').innerHTML = '<div class="error">Biom Pay not created: ' + fmtBDT(amount) + ' exceeds your biometric-only per-transaction limit of ' + fmtBDT(fresh.limits.perTx) + '. Payments above the limit are not created.</div>';
              $('wScanRun').disabled = false;
              return;
            }
            var createWalletPay = function () {
              return DB.nextSeq('paySeq', 1001).then(function (seq) {
                var tx = {
                  id: 'BIOM-PAY-' + seq, ts: Date.now(), personId: fresh.id, personName: fresh.name,
                  provider: fresh.walletProvider, walletMasked: B.maskWalletNumber(fresh.walletNumber),
                  store: store, amount: amount, method: 'palm', measured: out.measured, status: PAY_STATUS
                };
                /* v118: the demo payment's local state mirrors
                   the server's at creation — held when this
                   authorisation was a Safety-hand pass or the
                   amount reaches the shared threshold (the
                   release time rides only for an amount hold;
                   a Safety-hand hold never auto-releases). The
                   payment is then noted to the sync engine
                   under the SAME id, for the server's own
                   state decision at landing. */
                tx.payState = payStateAtCreation(payDuress, amount);
                tx.heldReason = payHeldReasonAtCreation(payDuress, amount);
                if (tx.heldReason === 'amount') tx.releaseAt = tx.ts + HOLD_WINDOW_MS;
                return DB.put('transactions', tx).then(function () {
                  Sync.notePayment({ id: tx.id, biomId: fresh.id, amount: tx.amount, store: tx.store, duress: payDuress, ts: tx.ts });
                  /* v59 D6 rule, same as the terminal: points are
                     credited only now, from the created
                     transaction's amount — never the typed field. */
                  var payPts = Math.floor(tx.amount / LOYALTY_CONFIG.paymentEarnDivisor);
                  if (payPts > 0) loyaltyEarn(fresh, payPts, 'payment', { refIntentId: tx.id }); // v86: ledger append via the one earn function (D6 credit point unchanged)
                  return DB.put('people', fresh).then(function () {
                    /* v67: the Inbox event is written HERE — on
                       the success path only: the payment record
                       exists and the updated profile is stored.
                       Every refusal above returns before this
                       line, so a refused payment never notifies. */
                    Inbox.add(fresh.id, Inbox.event('pay', { amount: tx.amount, ref: tx.id, detail: 'At ' + store + ' · ' + tx.id + ' · Demo money' }));
                    noteMoneyProfile(fresh); // v78: mirror the pay record + wallet to the dashboard dossier
                    balanceFlashPending = true;
                    hideWalletScan();
                    return renderWallet().then(function () {
                      $('wHomeMsg').innerHTML = '<div class="success">Biom Pay complete — ' + fmtBDT(amount) + ' of demo money at ' + esc(store) + '.' +
                        (payPts > 0 ? ' Palm Loyalty: +' + payPts + ' points awarded — balance ' + Number(fresh.loyaltyPoints || 0) + ' points.' : '') +
                        '<br>Scanned in ' + ScanTimers.w.elapsedText() + '.<br>Record ID: ' + esc(tx.id) + (tx.provider ? ' (TSG Biom record — not a ' + esc(tx.provider) + ' TrxID)' : ' (TSG Biom record)') + '<br>Status: ' + esc(tx.status) + '</div>';
                      toast('Biom Pay complete: ' + tx.id);
                      Snd.chime();
                    });
                  });
                });
              });
            };
            var settleDemoPay = function () {
              if (fresh.limits && fresh.limits.daily) {
                return DB.all('transactions').then(function (txs) {
                  var dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
                  var todaySum = txs.filter(function (t) { return t.personId === fresh.id && t.ts >= dayStart.getTime() && t.rail !== 'bkash-sandbox'; }).reduce(function (s, t) { return s + Number(t.amount || 0); }, 0);
                  if (todaySum + amount > fresh.limits.daily) {
                    /* v96: settlement now runs after the design's
                       Confirm step, with the scan card already
                       closed — the refusal lands on the pay sheet,
                       where the user is looking. */
                    $('wPayMsg').innerHTML = '<div class="error">Biom Pay not created: this payment would take today\'s total to ' + fmtBDT(todaySum + amount) + ', above your biometric-only daily limit of ' + fmtBDT(fresh.limits.daily) + '. Payments above the limit are not created.</div>';
                    return;
                  }
                  return createWalletPay();
                });
              }
              return createWalletPay();
            };
            /* v71 bKash sandbox rail: the mode probed before
               this scan opened (Seat 3 RC-3 — one probe governs
               the attempt) decides where the authorised payment
               settles. 'sandbox' hands off to the sandbox flow
               (interstitial, then bKash's own hosted page) and
               the demo record is NOT written; 'demo' or no probe
               keeps the exact pre-v71 behaviour. Create, execute
               and query responses must still each carry mode
               'sandbox' — the probe alone never settles
               anything. The palm authorisation above has
               already passed: the rail never weakens it.
               v96 (Chairman's order, 2026-11-29): the design's
               mandatory "Confirm and pay" step stands between
               the authorisation and ANY settlement — the branch
               below runs only when the user confirms on the pay
               sheet. Cancelling charges nothing and creates no
               payment; the authorisation scan stays recorded,
               as every judged scan is. */
            return offerPayConfirm(fresh, amount, store, probedMode, function () {
              if (fresh.walletProvider === 'bKash' && probedMode === 'sandbox') return startSandboxPay(fresh, store, amount);
              return settleDemoPay();
            });
          };
          return runPayVerify(fresh, false);
        });
      }
    });
    };
    if (me.walletProvider === 'bKash' && BkashRail.hasTransport()) {
      $('wPayMsg').innerHTML = '<div class="notice">Checking the payment rail…</div>';
      BkashRail.mode().then(function (m) {
        if (m && (m.mode === 'sandbox' || m.mode === 'demo')) { $('wPayMsg').innerHTML = ''; openPayScan(m.mode); return; }
        $('wPayMsg').innerHTML = '<div class="error">Biom Pay cannot start: the payments rail answered an unexpected mode — nothing was charged.</div>';
      }, function () {
        $('wPayMsg').innerHTML = '<div class="error">Biom Pay cannot start: the payment server is unreachable — nothing was charged. Check the connection and try again.</div>';
      });
      return;
    }
    openPayScan(null);
  });

  /* v96 CONFIRM AND PAY (the design's mandatory step): the palm
     authorisation is complete and recorded; nothing settles
     until the user confirms the amount and store on the pay
     sheet. The settlement closure was built by the authorising
     scan (same fresh record, same probed mode, same limits) —
     confirming runs exactly the pre-v96 settlement, cancelling
     runs none of it. */
  var pendingPayExec = null;
  function offerPayConfirm(fresh, amount, store, probedMode, settleFn) {
    hideWalletScan();
    $('wPayConfirmText').textContent = 'Pay ' + fmtBDT(amount) + ' to ' + store + '?' +
      (probedMode === 'sandbox' ? ' Through the bKash Sandbox — TEST MODE, no real money.' : ' Demo money — no real funds move.');
    $('wPayConfirm').classList.remove('hidden');
    $('wPayScan').disabled = true;
    pendingPayExec = settleFn;
    $('wPayMsg').innerHTML = '<div class="notice">Your palm authorised this payment. Confirm to pay — or cancel; nothing is charged until you confirm.</div>';
  }
  $('wPayConfirmBtn').addEventListener('click', function () {
    if (!pendingPayExec) return;
    var exec = pendingPayExec;
    pendingPayExec = null;
    $('wPayConfirm').classList.add('hidden');
    $('wPayScan').disabled = false;
    $('wPayMsg').innerHTML = '';
    exec();
  });
  $('wPayConfirmCancel').addEventListener('click', function () {
    pendingPayExec = null;
    $('wPayConfirm').classList.add('hidden');
    $('wPayScan').disabled = false;
    $('wPayMsg').innerHTML = '<div class="notice">Payment cancelled — nothing was charged and no payment was created. The palm authorisation scan stays in your records, as every judged scan does.</div>';
  });

  /* ---------------- v71 bKash sandbox payment flow --------------------
     Runs only after the strict palm authorisation above has
     passed and the API has answered mode 'sandbox'. The user
     authorised under demo wording, so BEFORE anything is
     created the interstitial restates the amount, the store
     and the sandbox truth, and waits for an explicit tap.
     Continue creates the payment through the API, persists a
     pending record on-device, and only then navigates to
     bKash's own sandbox page — the ceremony (wallet, OTP, PIN)
     is bKash's; this app never sees it. */
  function startSandboxPay(fresh, store, amount) {
    /* v73 (Seat 3 F1): bind the authorised amount + store NOW,
       and lock the fields behind the interstitial (defence in
       depth — the binding is the real fix). */
    sandboxAttempt = { amount: amount, store: store, personId: fresh.id };
    $('wPayAmount').disabled = true;
    $('wPayStore').disabled = true;
    hideWalletScan();
    $('walletHome').classList.add('hidden');
    $('walletPay').classList.remove('hidden');
    $('wPaySandboxText').textContent = 'Pay ' + fmtBDT(amount) + ' to ' + store + ' from the bKash wallet linked to this profile (' + (fresh.walletNumber || '') + ').';
    $('wPaySandbox').classList.remove('hidden');
    $('wPayMsg').innerHTML = '';
    $('wPaySandboxGo').disabled = false;
    $('wPaySandboxCancel').disabled = false;
    sandboxInterstitialOpen = true;
    return Promise.resolve();
  }
  function closeSandboxInterstitial(note) {
    sandboxInterstitialOpen = false;
    sandboxAttempt = null;
    $('wPayAmount').disabled = false;
    $('wPayStore').disabled = false;
    $('wPaySandbox').classList.add('hidden');
    if (note) $('wPayMsg').innerHTML = '<div class="notice">' + esc(note) + '</div>';
    checkPendingSwReload();
  }
  $('wPaySandboxCancel').addEventListener('click', function () {
    closeSandboxInterstitial('Sandbox payment cancelled before anything was created — nothing was charged.');
  });
  $('wPaySandboxGo').addEventListener('click', function () {
    var fresh = walletSessionPerson();
    /* v73 (Seat 3 F1): use ONLY the values bound at palm
       authorisation time. Before v73 this handler re-read the
       still-editable amount/store fields, so editing them
       while the interstitial was up created — and recorded in
       bkashPending — a different payment than the one the palm
       authorised, defeating the per-Tx limit that was checked
       against the authorised amount. The DOM fields are never
       read here any more. */
    var bound = sandboxAttempt;
    if (!fresh || fresh.walletProvider !== 'bKash' || !bound || bound.personId !== fresh.id || !bound.store || !(Number(bound.amount) > 0)) {
      closeSandboxInterstitial('The payment details changed — nothing was created. Reopen Biom Pay to start again.');
      return;
    }
    var store = bound.store;
    var amount = bound.amount;
    $('wPaySandboxGo').disabled = true;
    $('wPaySandboxCancel').disabled = true;
    BkashRail.create({ biomId: fresh.id, amount: amount, payerReference: fresh.walletNumber }).then(function (res) {
      if (!res || res.mode !== 'sandbox' || res.ok !== true || !res.paymentID || !bkashSandboxUrlOk(res.bkashURL)) {
        var refusal = bkashProviderRefusal(res);
        throw new Error(refusal || (res && res.error ? res.error : 'the sandbox refused to create the payment'));
      }
      /* The pending record is persisted BEFORE the redirect:
         the return is matched against it, and it is cleared
         before anything is credited, so a refresh or a replayed
         return can never execute or credit twice. */
      return DB.setMeta('bkashPending', {
        paymentID: res.paymentID, personId: fresh.id, amount: amount, store: store,
        invoice: res.merchantInvoiceNumber || '', ts: Date.now()
      }).then(function () { return res; });
    }).then(function (res) {
      sandboxInterstitialOpen = false;
      window.location.assign(res.bkashURL);
    }).catch(function (e) {
      $('wPaySandboxGo').disabled = false;
      $('wPaySandboxCancel').disabled = false;
      $('wPayMsg').innerHTML = '<div class="error">bKash Sandbox could not start this payment (' + esc(e && e.message ? e.message : e) + '). Nothing was charged, and nothing was settled in the demo ledger.</div>';
    });
  });
  /* The return from bKash's page. The callback parameters are
     NEVER trusted: the paymentID must match the pending record
     persisted before the redirect, and the outcome is read
     from the API's execute + query relays of bKash's own
     responses. The URL parameters are stripped immediately. */
  function bkashReturnMessage(html) {
    toast('bKash Sandbox: payment update');
    /* Always written, even when the wallet home is not the
       visible page at return time (a multi-profile device
       boots to the picker): the message waits on the wallet
       home and is what the payer sees when they open the
       wallet — the settlement outcome is never carried by
       the transient toast alone. (Found by the v71 gate,
       Phase BK3: with the visibility condition the message
       silently vanished on picker-first boots.) */
    $('wHomeMsg').innerHTML = html;
  }
  function handleBkashReturn() {
    var params = new URLSearchParams(location.search);
    if (!params.get('bkashReturn') && !params.get('paymentID')) return Promise.resolve();
    var paymentID = params.get('paymentID') || '';
    try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) {}
    return DB.getMeta('bkashPending', null).then(function (pending) {
      if (!pending || !pending.paymentID || pending.paymentID !== paymentID) {
        bkashReturnMessage('<div class="error">bKash Sandbox return could not be matched to a payment started on this device — nothing was recorded and nothing was credited.</div>');
        return null;
      }
      /* v71 Seat 3 RC-4: a pending record older than the
         sandbox session's useful life is abandoned, not
         executed — the link has expired. */
      if (pending.ts && Date.now() - pending.ts > 30 * 60 * 1000) {
        return DB.setMeta('bkashPending', null).then(function () {
          bkashReturnMessage('<div class="error">This bKash Sandbox payment link has expired — it was started more than 30 minutes ago and is no longer being tracked. Nothing was recorded and nothing was credited. If you completed it in the sandbox, check the sandbox result before paying again.</div>');
          return null;
        });
      }
      return BkashRail.execute(paymentID).then(function (ex) {
        return BkashRail.query(paymentID).then(function (q) { return { ex: ex, q: q }; });
      }).then(function (both) {
        var ex = both.ex, q = both.q;
        /* v73 micro-fix (combined re-review, provider-refusal
           residual): a GRANT failure on execute/query comes back
           in the API's bkashFail shape — {error, statusCode,
           statusMessage} with NO mode field — so the mode check
           below stopped it before the refusal further down was
           ever read, and the payer saw only the generic wording.
           The provider refusal is therefore extracted FIRST:
           when the mode check fails AND a refusal is present,
           the refusal (provider code + message) is what the
           failure reports. With no refusal fields the mode check
           behaves exactly as before. Display ordering only —
           the mode predicate itself and every Completed leg
           below are untouched. */
        var refusal0 = bkashProviderRefusal(q) || bkashProviderRefusal(ex);
        if (!ex || ex.mode !== 'sandbox' || !q || q.mode !== 'sandbox') {
          if (refusal0) throw new Error('the payment provider refused the request — bKash answered: ' + refusal0);
          throw new Error('the rail answered an unexpected mode');
        }
        /* v71 Seat 2 re-review change 6 + Seat 3 re-review
           change 4: "Completed" is a checked predicate, not
           one trusted field. Both relays must report success,
           for THIS payment, with agreeing amounts, in BDT,
           against the invoice this device created, and the
           query must show verification Complete. Anything less
           records nothing. */
        if ((ex.paymentID && ex.paymentID !== paymentID) || (q.paymentID && q.paymentID !== paymentID)) {
          throw new Error('the rail answered for a different payment than the one started on this device');
        }
        var relayedInvoice = q.merchantInvoiceNumber || ex.merchantInvoiceNumber || q.merchantInvoice || ex.merchantInvoice || ''; // v73 (Seat 3 F3): bKash's real field name first — the leg was dead against the real response shape
        if (relayedInvoice && pending.invoice && relayedInvoice !== pending.invoice) {
          throw new Error('the rail answered for a different invoice than the one created on this device');
        }
        if ((ex.currency && ex.currency !== 'BDT') || (q.currency && q.currency !== 'BDT')) {
          throw new Error('the rail answered in an unexpected currency');
        }
        var exAmt = ex.amount != null ? Number(ex.amount) : null;
        var qAmt = q.amount != null ? Number(q.amount) : null;
        if (exAmt !== null && qAmt !== null && exAmt !== qAmt) {
          throw new Error('execute and query disagree on the amount');
        }
        var finalStatus = q.transactionStatus || ex.transactionStatus || '';
        if (ex.ok !== true || q.ok !== true || finalStatus !== 'Completed' || q.verificationStatus !== 'Complete') {
          var refusal2 = bkashProviderRefusal(q) || bkashProviderRefusal(ex);
          return DB.setMeta('bkashPending', null).then(function () {
            bkashReturnMessage('<div class="error">bKash Sandbox payment did not complete (status: ' + esc(finalStatus || 'unknown') + ')' + (refusal2 ? ' — bKash answered: ' + esc(refusal2) : '') + '. No money moved, nothing was recorded and no points were awarded.</div>');
            return null;
          });
        }
        var executedAmount = exAmt !== null ? exAmt : qAmt;
        /* v73 hardening (Seat 1 residual): the executed amount
           must equal the amount this device authorised and
           stored in the pending record — compared DIRECTLY,
           not only indirectly via paymentID + invoice. A
           mismatch is refused here, before any record: nothing
           is recorded as Completed and no points are awarded;
           the payer is told the two amounts plainly. */
        if (executedAmount === null || executedAmount !== Number(pending.amount)) {
          return DB.setMeta('bkashPending', null).then(function () {
            bkashReturnMessage('<div class="error">bKash Sandbox executed ' + fmtBDT(Number(executedAmount || 0)) + ' but this device authorised ' + fmtBDT(Number(pending.amount)) + ' — the amounts do not match, so the payment is NOT recorded as completed here and no points were awarded. Check the bKash sandbox result before paying again.</div>');
            return null;
          });
        }
        var trxID = ex.trxID || q.trxID || '';
        return Promise.all([DB.all('people'), DB.all('transactions')]).then(function (rr) {
          var person = rr[0].find(function (p) { return p.id === pending.personId; }) || null;
          if (!person) {
            return DB.setMeta('bkashPending', null).then(function () {
              bkashReturnMessage('<div class="error">bKash Sandbox reports the payment completed, but the wallet profile is no longer on this device — it could not be recorded here.</div>');
              return null;
            });
          }
          /* v71 Seat 3 RC-2: the write is idempotent by
             paymentID. If this payment is already recorded —
             an earlier return wrote it and a later step was
             interrupted — it is NOT written or credited a
             second time; the pending record is simply
             retired. */
          var existing = rr[1].find(function (t) { return t && t.rail === 'bkash-sandbox' && t.paymentID === paymentID; }) || null;
          if (existing) {
            return DB.setMeta('bkashPending', null).then(function () {
              bkashReturnMessage('<div class="success">bKash Sandbox — TEST MODE — no real money moved.<br>This payment was already recorded on this device (bKash Sandbox TrxID: ' + esc(existing.trxID || '') + ') — it has not been credited twice.</div>');
              return null;
            });
          }
          /* A Completed answer with NO TrxID from either
             response is recorded as what it is — completed
             but unreferenced (Seat 3 re-review change 4) —
             never dressed as a normal referenced record. */
          var rec = {
            id: 'BKASH-SANDBOX-' + (trxID || paymentID), ts: Date.now(), personId: person.id, personName: person.name,
            provider: 'bKash', walletMasked: B.maskWalletNumber(person.walletNumber),
            store: pending.store, amount: executedAmount, method: 'palm', rail: 'bkash-sandbox',
            trxID: trxID, paymentID: paymentID,
            status: trxID ? 'Completed — bKash Sandbox (TEST MODE)' : 'Completed — bKash Sandbox (TEST MODE) · TrxID not returned by bKash'
          };
          return DB.put('transactions', rec).then(function () {
            /* Points follow the v59 D6 rule — credited only
               now, from the EXECUTED amount the API returned.
               The v73 direct comparison above has already
               refused any executed amount that differs from
               the authorised one, so this amount IS the
               authorised amount. */
            var pts = Math.floor(executedAmount / LOYALTY_CONFIG.paymentEarnDivisor);
            if (pts > 0) loyaltyEarn(person, pts, 'payment', { refIntentId: rec.id }); // v86: ledger append via the one earn function (D6 credit point unchanged)
            return DB.put('people', person).then(function () {
              Inbox.add(person.id, Inbox.event('bkash', {
                amount: executedAmount, ref: rec.id,
                detail: 'At ' + pending.store + ' · bKash Sandbox TrxID ' + trxID + ' · TEST MODE — no real money'
              }));
              noteMoneyProfile(person); // v78: the recorded sandbox pay rides the same mirror
              /* The pending record is retired only now that
                 the payment is fully recorded — a crash
                 anywhere above leaves it in place, and the
                 idempotent write above makes the re-run
                 safe. */
              return DB.setMeta('bkashPending', null).then(function () {
                return renderWallet().then(function () {
                  bkashReturnMessage('<div class="success">bKash Sandbox — TEST MODE — no real money moved.<br>Payment of ' + fmtBDT(executedAmount) + ' at ' + esc(pending.store) + ' completed in the bKash sandbox.' +
                    (trxID ? '<br>bKash Sandbox TrxID: ' + esc(trxID) : '<br>bKash did not return a TrxID for this payment — the completion is recorded from its Execute and Query answers.') +
                    (pts > 0 ? '<br>Palm Loyalty: +' + pts + ' points awarded — balance ' + Number(person.loyaltyPoints || 0) + ' points.' : '') +
                    '</div>');
                  Snd.chime();
                });
              });
            });
          });
        });
      }).catch(function (e) {
        bkashReturnMessage('<div class="error">The sandbox payment could not be confirmed with the payment server (' + esc(e && e.message ? e.message : e) + '). It is NOT recorded here — check the bKash sandbox result before paying again.</div>');
        return null;
      });
    });
  }

  /* ---------------- My Account (v52) --------------------------------
     The customer account surface: every value is read live from
     the open wallet's person record and wallet — nothing here is
     stored separately, and nothing here writes. Palm actions are
     the REAL existing flows (Add Angles / re-scan / Neural Scan
     via openTopup, other-hand registration via enrolment).
     Entry rule (v60, restated at v96): My Account resolves the
     wallet session by the same rule as the wallet
     (resolveWalletEntry — the session an entry scan, a
     completed enrolment or a blocked view-only tap opened;
     nothing auto-opens), and the Palm Identity card is the home of
     the v53 owner-recovery actions that used to hang off
     wallet-open scan failures: Strengthen my palm, Neural scan
     and Re-register this palm, routing to the same guarded
     top-up flows (openTopup / openRecoveryTopup) as before. */
  function renderAccount() {
    return loadWalletPeople().then(function (people) {
      var entry = resolveWalletEntry(people);
      if (entry) walletSessionId = entry.id;
      var me = walletSessionPerson();
      $('accountLocked').classList.toggle('hidden', !!me);
      $('accountOpen').classList.toggle('hidden', !me);
      if (!me) return;
      var w = B.walletEnsurePerson(me).wallet;
      var hand = B.palmProfileHand(me.palmProfile);
      var format = B.palmprintProfileFormat(me.palmProfile);
      var enrolled = personHasMethod(me);
      $('acAvatar').textContent = initialsOf(me.name);
      $('acName').textContent = me.name;
      $('acPhone').textContent = me.phone || 'No phone number recorded';
      /* Fresh design (2026-11-29): Profile shows the email on
         the record — registration collects name + phone only,
         so until an email is ever recorded the line says so
         plainly rather than inventing one. */
      if ($('acEmail')) $('acEmail').textContent = me.email ? me.email : 'No email recorded';
      $('acVerified').innerHTML = !enrolled
        ? '<span class="badge bad">Not enrolled</span>'
        : format === 'legacy'
          ? '<span class="badge bad">Palm re-scan needed</span>'
          : '<span class="badge ok">Verified</span>';
      $('acPalmStatus').innerHTML = !enrolled
        ? '<span class="badge bad">Not enrolled</span>'
        : format === 'legacy'
          ? '<span class="badge bad">Re-scan needed</span>'
          : '<span class="badge ok">Active</span>';
      $('acBiomId').textContent = me.id;
      $('acPalmHand').textContent = !enrolled
        ? 'No palm registered yet'
        : hand
          ? (hand === 'left' ? 'Left' : 'Right') + ' palm'
          : 'Palm registered — hand not recorded (enrolled before hand recording began)';
      /* v60: the Palm Identity actions, in the owner's own
         terms. Strengthen my palm is the v43 Add Angles flow;
         Neural scan is the v47 neural top-up; Re-register
         this palm is the v53 recovery entry (openRecoveryTopup
         — the recovery grant, so a banking-guard refusal
         inside that capture offers the typed-REPLACE
         re-registration exactly as it did from the old
         wallet-open failure path). Same flows, same guards —
         only the door moved, from a failed entry scan to the
         owner's own account page. */
      var actions = '';
      /* v85: WEAK-BANK GUIDANCE (display-only). A profile whose
         enrolment bank carries the bankHealth mark AND is still
         the thin one-burst bank it enrolled with gets a plain
         prompt to Strengthen. The mark never blocks a scan,
         never changes a verdict and is never read by any
         matching path — this prompt and the Registry line are
         its only readers. A successful Add Angles merge retires
         it (the bank is no longer thin, and the merge clears
         the mark). */
      if (enrolled && B.personBankWeak(me) && B.palmBankThin(me.palmProfile)) {
        actions += '<div class="diagpanel" style="margin-bottom:10px"><div class="diagtitle">This palm bank needs strengthening</div>' +
          '<div class="diagrow">When this palm was enrolled, its confirmation scan did not confirm the bank (or the confirmation was skipped), so everyday scans of this palm may fail. Strengthening it — Add Angles, a minute with the same palm — gives the scanner more of your palm to recognise and is the usual fix.</div>' +
          '<div style="margin-top:10px"><button class="btn primary" data-acct-topup="angles">Strengthen my palm</button></div></div>';
      }
      if (enrolled) actions += '<div><button class="btn primary" data-acct-topup="angles">Strengthen my palm</button></div>';
      if (format === 'legacy') actions += '<div><button class="btn primary" data-acct-topup="angles">Re-scan Palm</button></div>';
      if (B.palmnetNeedsScan(me.palmProfile)) actions += '<div><button class="btn" data-acct-topup="neural">Neural scan</button></div>';
      if (enrolled) actions += '<div><button class="btn" id="acRereg">Re-register this palm</button></div>';
      actions += '<div><button class="btn" id="acOtherHand">Register Other Hand</button></div>';
      $('acPalmActions').innerHTML = actions;
      document.querySelectorAll('[data-acct-topup]').forEach(function (b) {
        b.addEventListener('click', function () { openTopup(me.id, b.dataset.acctTopup === 'neural' ? 'neural' : undefined); });
      });
      var rr = $('acRereg');
      if (rr) rr.addEventListener('click', function () { openRecoveryTopup(me.id); });
      var oh = $('acOtherHand');
      if (oh) oh.addEventListener('click', function () { go('enroll'); });
      $('acInfoBody').innerHTML =
        '<b>Name:</b> ' + esc(me.name) + '<br>' +
        '<b>Phone:</b> ' + esc(me.phone || 'No phone number recorded') + '<br>' +
        '<b>Email:</b> ' + esc(me.email || 'No email recorded') + '<br>' +
        '<b>Person type:</b> ' + esc(me.type || '') + '<br>' +
        '<b>Home store:</b> ' + esc(me.store || '') + '<br>' +
        '<b>Biom ID:</b> ' + esc(me.id) + '<br>' +
        '<b>Loyalty points:</b> ' + loyaltyBalanceOf(me);
      /* v86: the Palm Loyalty section — computed balance, the
         points statement (recent ledger events), the weekly
         streak + freeze state, and merchant offers from
         LOYALTY_CONFIG (empty state while none is funded). */
      if ($('acLoyaltyBody')) $('acLoyaltyBody').innerHTML = loyaltySectionHTML(me);
      var linkedParts = w.linkedAccounts.map(function (a) { return a.type; });
      if (me.walletProvider) linkedParts.push(me.walletProvider + ' (Biom Pay)');
      $('acLinkedVal').textContent = linkedParts.length ? linkedParts.join(', ') : 'None linked';
      /* v96: Profile → Linked Wallets shows the real rows (the
         same records Add Money draws from) plus the Biom Pay
         wallet, with honest not-linked lines for bKash/Nagad —
         and hosts the link form Add Money no longer carries. */
      var provRow = function (label, linked, sub) {
        return '<div class="linkrow"><span class="brandchip ' + brandChipClass(label) + '">' + esc(label.charAt(0)) + '</span>' +
          '<div class="lr-main"><div class="lr-name">' + esc(label) + '</div><div class="lr-sub">' + esc(sub) + '</div></div>' +
          '<span class="badge ' + (linked ? 'ok' : 'warn') + '">' + (linked ? 'Linked' : 'Not linked') + '</span></div>';
      };
      var linkedRows = w.linkedAccounts.map(function (a) {
        return '<div class="linkrow"><span class="brandchip ' + brandChipClass(a.type) + '">' + esc(String(a.type || '?').charAt(0)) + '</span>' +
          '<div class="lr-main"><div class="lr-name">' + esc(a.type) + ' — funding account</div><div class="lr-sub">' + esc(a.label) + '</div></div>' +
          '<span class="badge ok">Linked</span></div>';
      });
      var hasBkash = w.linkedAccounts.some(function (a) { return a.type === 'bKash'; }) || me.walletProvider === 'bKash';
      var hasNagad = w.linkedAccounts.some(function (a) { return a.type === 'Nagad'; }) || me.walletProvider === 'Nagad';
      if (me.walletProvider) {
        linkedRows.push('<div class="linkrow"><span class="brandchip pay"><svg viewBox="0 0 24 24" aria-hidden="true" style="width:24px;height:24px;stroke:#fff;fill:none;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round"><path d="M7 11.8V6.2a1.5 1.5 0 0 1 3 0v4.3m0-5.8a1.5 1.5 0 0 1 3 0v5.3m0-4.8a1.5 1.5 0 0 1 3 0v5.8m0-3.6a1.5 1.5 0 0 1 3 0v4.7c0 4.3-3 6.9-6.9 6.9-3.4 0-5.7-1.9-7.1-5L3.7 12c-.4-.9.7-1.8 1.5-1.2L7 12.4"/></svg></span>' +
          '<div class="lr-main"><div class="lr-name">' + esc(me.walletProvider) + ' — Biom Pay</div><div class="lr-sub">' + esc(B.maskWalletNumber(me.walletNumber)) + '</div></div>' +
          '<span class="badge ok">Linked</span></div>');
      }
      if (!hasBkash) linkedRows.push(provRow('bKash', false, 'No bKash wallet linked.'));
      if (!hasNagad) linkedRows.push(provRow('Nagad', false, 'No Nagad wallet linked.'));
      if ($('acLinkedBody')) $('acLinkedBody').innerHTML = linkedRows.join('');
      /* v96: My Palm coverage — the same guided-views record
         the Strengthen page writes, so Profile and Strengthen
         always agree. */
      var covN = guidedCoverageCount(me.id);
      if ($('acCoverage')) $('acCoverage').textContent = covN + ' of ' + GUIDED_STEPS.length;
      if ($('acCoverageBar')) $('acCoverageBar').style.transform = 'scaleX(' + (covN / GUIDED_STEPS.length) + ')';
      /* Fresh design (2026-11-29): while the palm is not fully
         strengthened, Profile says so in plain English with a
         small button straight into Strengthen — the owner's
         spec for this page. At 3 of 3 the note is gone. */
      var snEl = $('acStrengthenNote');
      if (snEl) {
        if (enrolled && covN < GUIDED_STEPS.length) {
          snEl.innerHTML = '<div class="diagpanel"><div class="diagtitle">Strengthen your palm</div>' +
            '<div class="diagrow">Your palm is registered, but it is not fully strengthened yet — ' + covN + ' of 3 views captured. Strengthening adds more angles of the same palm, so everyday scans recognise you more easily.</div>' +
            '<div style="margin-top:10px"><button class="btn small primary" id="acStrengthenNoteBtn">Strengthen your palm</button></div></div>';
          var snBtn = $('acStrengthenNoteBtn');
          if (snBtn) snBtn.addEventListener('click', function () { openTopup(me.id); });
        } else { snEl.innerHTML = ''; }
      }
      var lim = me.limits || {};
      $('acLimitsVal').textContent = lim.daily ? fmtBDT(lim.daily) + ' / day' : 'No daily limit set';
      $('acLimitsBody').innerHTML =
        '<b>Per-transaction limit:</b> ' + (lim.perTx ? fmtBDT(lim.perTx) : 'No limit') + '<br>' +
        '<b>Daily limit:</b> ' + (lim.daily ? fmtBDT(lim.daily) : 'No limit') + '<br>' +
        '<span style="color:var(--muted)">Limits are chosen at registration. Above a limit, a Biom Pay payment is not created on palm alone — it is refused.</span>';
      /* v61 (B1): the security lines state THIS bank's actual
         state — sealed under the vault key, sealed under another
         key, or still in its encoded form — never a blanket
         claim. The state comes from the at-rest store, so what
         the owner reads is what is stored. */
      Vault.statusFor(me.id).then(function (bankState) {
        /* v63: the pointers in this copy are mode-aware — the
           Biom Vault, Scan Sync settings and Delete All Data
           live behind owner mode, so the customer face names
           them as owner tools instead of pointing at a More
           page that no longer shows them. */
        var ownerUi = FaceMode.isOwner();
        var vaultWhere = ownerUi ? 'More → Biom Vault' : 'owner mode → More → Biom Vault';
        var firstLine = bankState === 'sealed'
          ? 'Palm templates are stored on this device encrypted under its Biom Vault key (AES-GCM) — never a palm image. Matching always happens on this device, on the opened bank.'
          : bankState === 'sealed-other'
          ? 'This palm bank is sealed under a different vault key, so this device cannot open it — the device owner restores the vault from its recovery sheet (' + vaultWhere + '). Matching always happens on this device.'
          : 'Palm templates are stored on this device as encoded palm codes — never a palm image. This bank is not yet encrypted — the Biom Vault (' + vaultWhere + ') seals banks under a key held only on this device. Matching always happens on this device.';
        $('acSecBody').innerHTML =
          firstLine + '<br>' +
          '<b>Scan sync:</b> ' + (Sync.state().on && Sync.state().configured
            ? 'ON — scan records and palm codes also sync in the background to the TSG Biom server, sealed under this device\'s vault key once the vault is set up, so your scans stay backed up. The palm image itself is never sent — there is no image in what syncs. Sync settings live in owner mode.'
            : 'OFF — the device owner has switched sync off (owner mode → More → Scan Sync), so nothing about your palm leaves this device. When sync is on, scan records and palm codes sync to the TSG Biom server, sealed under this device\'s vault key once the vault is set up; the palm image itself is never sent.') + '<br>' +
          '<b>Registered palm:</b> ' + (hand ? (hand === 'left' ? 'Left' : 'Right') + ' hand' : 'hand not recorded') + '<br>' +
          '<b>Money scans:</b> Add Money and Biom Pay use the strict money rule — a two-frame confirmation that must clearly beat every other enrolled palm.<br>' +
          '<span style="color:var(--muted)">' + (ownerUi ? 'Erase everything on this device from More → Delete All Data.' : 'Only the device owner can erase this device (owner mode → More → Delete All Data).') + '</span>';
      });
    });
  }
  $('acBack').addEventListener('click', function () { go('wallet'); });
  $('acOpenWallet').addEventListener('click', function () { go('wallet'); });
  /* v96: Help opens Community's BIOM Support tab (the design's
     Profile → Help route); All settings opens the Settings
     page; the link form that Add Money used to carry lives
     here now, writing the same walletAddLinkedAccount record. */
  $('acRowHelp').addEventListener('click', function () { openCommunity('support'); });
  $('acRowSettings').addEventListener('click', function () { go('settings'); });
  $('pfLinkBtn').addEventListener('click', function () {
    var me = walletSessionPerson();
    if (!me) return;
    var res = B.walletAddLinkedAccount(me, $('pfType').value, $('pfLabel').value, Date.now());
    if (!res.ok) { $('pfLinkMsg').innerHTML = '<div class="error">' + esc(res.error) + '</div>'; return; }
    DB.put('people', res.person).then(function () { return loadWalletPeople(); }).then(function () {
      $('pfLabel').value = '';
      $('pfLinkMsg').innerHTML = '<div class="success">Funding account linked: ' + esc(res.account.type) + ' — ' + esc(res.account.label) + ' (demo link — no real account was contacted).</div>';
      renderAccount();
    }).catch(function (e) { $('pfLinkMsg').innerHTML = '<div class="error">Could not save the account on this device: ' + esc(e.message || e) + '</div>'; });
  });
  $('acLogout').addEventListener('click', function () { closeWalletSession(); go('wallet'); });
  document.querySelectorAll('[data-acct-toggle]').forEach(function (b) {
    b.setAttribute('aria-expanded', 'false');
    b.addEventListener('click', function () {
      var d = $('acDetail-' + b.dataset.acctToggle);
      if (d) {
        d.classList.toggle('hidden');
        /* v64 (Seat 1 A-1): expansion state is published, not visual-only. */
        b.setAttribute('aria-expanded', d.classList.contains('hidden') ? 'false' : 'true');
      }
    });
  });

  /* ---------------- v52 wallet home wiring --------------------------
     Eye toggle, avatar, quick actions and amount chips — all
     presentation wiring over the existing flows. */
  $('wBalEye').addEventListener('click', function () {
    balanceHidden = !balanceHidden;
    /* v64 (Seat 1 A-1): pressed = the balance is hidden. */
    $('wBalEye').setAttribute('aria-pressed', balanceHidden ? 'true' : 'false');
    var me = walletSessionPerson();
    if (me) renderWalletHome(me);
  });
  $('wHomeAvatar').addEventListener('click', function () { go('account'); });
  /* v96 (Chairman's order, 2026-11-29): the design's five quick
     actions — Add Money · Biom Pay · Strengthen Palm · History ·
     Community. The v90 Palm Loyalty tile and the v52 quick-verify
     tile leave the home: loyalty stays on the balance card and
     on Profile (its full surface), and palm verification now
     lives at entry (Palm Scan to Enter) and on every money
     scan. The quick-verify scan context itself is unchanged
     and still backs the entry scan's judgement. */
  var strengthenTile = $('wStrengthenOpen');
  if (strengthenTile) strengthenTile.addEventListener('click', function () {
    var me = walletSessionPerson();
    if (me) openTopup(me.id);
  });
  var communityTile = $('wCommunityOpen');
  if (communityTile) communityTile.addEventListener('click', function () { go('community'); });
  var histTile = $('wQuickHistory');
  if (histTile) histTile.addEventListener('click', function () { go('activity'); });
  function quickVerifyScan() {
    var me = walletSessionPerson();
    if (!me) return;
    showWalletScan({
      title: 'Scan Palm — verify it is you',
      syncKind: 'verify', // v56 Scan Sync kind for this context
      prompt: 'Show your open palm. This is a plain identity check on the open wallet — it authorises nothing and moves no money.',
      run: function () {
        return DB.all('people').then(function (people) {
          var fresh = people.find(function (p) { return p.id === me.id; }) || me;
          return streamVerifyPalm($('wScanVideo'), $('wScanStatus'), fresh, people, null, function () {}, walletControl).then(function (out) {
            var auth = authFromVerify(out, fresh.id);
            if (!auth.verified) { walletScanFailed(out); return; }
            scanTimerStop('w'); // v74 (Seat 1 fix): freeze first, so the record stamps the shown total
            Sync.noteScan({ kind: 'verify', profileName: fresh.name, biomId: fresh.id, hand: out.diag ? out.diag.probeHand : null, edccScore: out.diag ? out.diag.edcc : null, palmnetScore: out.diag ? out.diag.neural : null, result: 'Verified' });
            hideWalletScan();
            return renderWallet().then(function () {
              /* v74 (Seat 1 fix): the muted line is the scan's
                 diagnostic sentence; its engine-latency clause
                 is left off THIS rendering so the message states
                 exactly one scan total — the timer's. The log
                 record keeps the full measured string verbatim
                 (the v45 pin); nothing is invented, a clause is
                 omitted from one display only. */
              $('wHomeMsg').innerHTML = '<div class="success">Palm verified — this wallet belongs to ' + esc(fresh.name) + ' (' + esc(fresh.id) + ').<br><span style="color:var(--muted)">' + esc(out.measured.replace(/ Scan latency: \d+ ms\./, '')) + '</span><br>Scanned in ' + ScanTimers.w.elapsedText() + '.</div>';
              Snd.chime();
            });
          });
        });
      }
    });
  }
  document.querySelectorAll('[data-chips]').forEach(function (group) {
    var input = $(group.dataset.chips);
    var chips = group.querySelectorAll('[data-amt]');
    /* Omar craft layer: the chip matching the field's amount
       carries the selected (filled) state; presentation only —
       the value flow is the v64 one below, unchanged. */
    var syncChips = function () {
      chips.forEach(function (c) { c.classList.toggle('on', !!input && input.value !== '' && Number(input.value) === Number(c.dataset.amt)); });
    };
    if (input) input.addEventListener('input', syncChips);
    chips.forEach(function (chip) {
      chip.addEventListener('click', function () {
        if (input) {
          input.value = chip.dataset.amt;
          input.focus();
          /* v64: a chip tap is an amount entry like any other — the
             projected-balance lines listen for 'input'. */
          input.dispatchEvent(new Event('input', { bubbles: true }));
        }
      });
    });
  });

  /* ---------------- Registry & logs -------------------------------------- */
  function renderRegistry() {
    var q = ($('registrySearch').value || '').toLowerCase();
    return DB.all('people').then(function (people) {
      var filteredPeople = people.filter(function (p) {
        return !q || p.name.toLowerCase().indexOf(q) >= 0 || p.id.toLowerCase().indexOf(q) >= 0 || (p.phone || '').indexOf(q) >= 0;
      });
      var rows = filteredPeople.map(function (p) {
        return '<tr><td><b>' + esc(p.name) + '</b>' + (p.owner === true ? ' <span class="badge ok">Owner</span>' : '') + '<br><span style="color:var(--muted)">' + esc(p.phone || '') + '</span>' + (loyaltyBalanceOf(p) ? '<br><span style="color:var(--muted)">Loyalty: ' + loyaltyBalanceOf(p) + ' pts</span>' : '') + '</td>' +
          '<td>' + esc(p.id) + '</td><td>' + esc(p.type) + '<br><span style="color:var(--muted)">' + esc(p.store) + '</span></td>' +
          '<td>' + (personHasMethod(p) ? '<span class="badge ok">Enrolled</span>' : (B.palmprintProfileFormat(p.palmProfile) === 'legacy' ? '<span class="badge bad">Palm re-scan needed</span>' : '<span class="badge bad">Not enrolled</span>')) + (B.palmnetNeedsScan(p.palmProfile) ? '<br><span class="badge warn">Neural scan needed</span>' : '') + (personHasMethod(p) && B.palmProfileHand(p.palmProfile) ? '<br><span style="color:var(--muted)">' + (B.palmProfileHand(p.palmProfile) === 'left' ? 'Left' : 'Right') + ' palm</span>' : '') + '</td>' +
          '<td>' + (p.walletProvider ? esc(p.walletProvider) + '<br>' + esc(B.maskWalletNumber(p.walletNumber)) : '—') + '</td>' +
          '<td><button class="btn small" data-verify="' + esc(p.id) + '">Verify</button>' + (personHasMethod(p) ? ' <button class="btn small" data-topup="' + esc(p.id) + '">Add Angles</button>' : '') + (B.palmprintProfileFormat(p.palmProfile) === 'legacy' ? ' <button class="btn small" data-topup="' + esc(p.id) + '">Re-scan Palm</button>' : '') + (B.palmnetNeedsScan(p.palmProfile) ? ' <button class="btn small" data-neural="' + esc(p.id) + '">Neural Scan</button>' : '') + ' <button class="btn small" data-owner-toggle="' + esc(p.id) + '">' + (p.owner === true ? 'Remove owner' : 'Make owner') + '</button></td></tr>';
      }).join('');
      $('registryBody').innerHTML = rows || '<tr><td colspan="6" class="emptycell">No enrollments on this device yet. New registrations appear here as soon as their palm is enrolled.</td></tr>';
      document.querySelectorAll('[data-verify]').forEach(function (b) {
        b.addEventListener('click', function () {
          go('terminal');
          $('termSearch').value = '';
          renderTermPeople();
          $('termPerson').value = b.dataset.verify;
          fillTermMethodNote();
        });
      });
      document.querySelectorAll('[data-topup]').forEach(function (b) {
        b.addEventListener('click', function () { openTopup(b.dataset.topup); });
      });
      document.querySelectorAll('[data-neural]').forEach(function (b) {
        b.addEventListener('click', function () { openTopup(b.dataset.neural, 'neural'); });
      });
      /* v63: the owner flag is granted or revoked ONLY here —
         inside owner mode, in the Registry. The flag is
         device-local by design: it is not part of the synced
         bank shape, so it never travels. */
      document.querySelectorAll('[data-owner-toggle]').forEach(function (b) {
        b.addEventListener('click', function () {
          if (!FaceMode.isOwner()) return;
          DB.all('people').then(function (freshPeople) {
            var p = freshPeople.find(function (x) { return x.id === b.dataset.ownerToggle; });
            if (!p) return;
            if (p.owner === true) { delete p.owner; } else { p.owner = true; }
            return DB.put('people', p).then(function () {
              toast(p.owner === true ? p.name + ' is now an owner of this device.' : p.name + ' is no longer an owner of this device.');
              renderRegistry();
            });
          });
        });
      });
      /* v66: Registry list–detail — selecting a row (outside its
         action buttons) opens the detail panel; grant/revoke in
         the panel routes through the row's own toggle button, so
         the behaviour is the existing one, unchanged. */
      document.querySelectorAll('#registryBody tr').forEach(function (tr, i) {
        tr.addEventListener('click', function (ev) {
          if (ev.target && ev.target.closest && ev.target.closest('button')) return;
          if (filteredPeople[i]) showRegistryDetail(filteredPeople[i]);
        });
      });
    });
  }
  function showRegistryDetail(p) {
    var panel = $('registryDetail');
    if (!panel || !p) return;
    var hand = B.palmProfileHand(p.palmProfile);
    $('registryDetailName').textContent = p.name;
    $('registryDetailBody').innerHTML =
      '<b>Biom ID:</b> ' + esc(biomIdDisplay(p)) + '<br>' +
      '<b>Phone:</b> ' + esc(p.phone || '') + '<br>' +
      '<b>Type / Store:</b> ' + esc(p.type || '') + ' / ' + esc(p.store || '') + '<br>' +
      '<b>Palm:</b> ' + (personHasMethod(p) ? 'Enrolled' + (hand ? ' — ' + (hand === 'left' ? 'Left' : 'Right') + ' palm' : '') : 'Not enrolled') + '<br>' +
      '<b>Wallet:</b> ' + (p.walletProvider ? esc(p.walletProvider) + ' — ' + esc(B.maskWalletNumber(p.walletNumber)) : '—') + '<br>' +
      '<b>Loyalty:</b> <span class="num">' + loyaltyBalanceOf(p).toLocaleString() + ' pts</span><br>' +
      /* v85: weak-bank guidance line (display-only — see the
         My Account prompt; the mark is never read by matching). */
      (B.personBankWeak(p) && B.palmBankThin(p.palmProfile) ? '<b>Palm bank:</b> <span class="badge warn">Needs strengthening</span> — this enrolment was not confirmed by its self-check; guide the person to My Account → Strengthen my palm (Add Angles).<br>' : '') +
      '<b>Owner:</b> ' + (p.owner === true ? 'Owner of this device' : 'Not an owner');
    var btn = $('registryDetailOwnerBtn');
    btn.textContent = p.owner === true ? 'Remove owner' : 'Make owner';
    btn.dataset.personId = p.id;
    panel.classList.remove('hidden');
  }
  $('registrySearch').addEventListener('input', debounce(renderRegistry, 150)); // v77: debounced (was: full re-render per keystroke)
  $('registryDetailClose').addEventListener('click', function () { $('registryDetail').classList.add('hidden'); });
  $('registryDetailOwnerBtn').addEventListener('click', function () {
    var id = $('registryDetailOwnerBtn').dataset.personId;
    var rowBtn = document.querySelector('[data-owner-toggle="' + id + '"]');
    if (rowBtn) rowBtn.click();
    setTimeout(function () {
      DB.all('people').then(function (fresh) {
        var p = fresh.find(function (x) { return x.id === id; });
        if (p) showRegistryDetail(p);
      });
    }, 350);
  });
  $('activityDetailClose').addEventListener('click', function () { $('activityInspector').classList.add('hidden'); });

  /* ---------------- Add-angles top-up (v43; v45 format) ----------
     An existing profile gains diverse sharp templates WITHOUT
     re-registering: a burst session runs, and its candidates MERGE
     into the stored profile (B.mergePalmprintProfileCodes) —
     stored templates carried verbatim, the cap respected, and at
     the cap only a redundant template is replaced. For a LEGACY
     profile (pre-v45 byte-format codes, flagged Palm re-scan
     needed), the same flow RE-BANKS the palm in the current
     packed format; the old codes stay archived in the record's
     legacyCodes field. Identity, Biom ID, wallet (balance,
     statement, linked accounts) and points are never touched:
     the save writes back the same person record with only the
     palm profile changed. */
  var topupControl = null;
  var topupPersonId = null;
  var topupBusy = false;
  var topupMode = 'angles'; // 'angles' (EDCC + neural) | 'neural' (neural only, v47)
  /* v53 owner recovery state: recoveryPersonId is set ONLY by
     openRecoveryTopup and cleared by every ordinary openTopup
     call, by Back, and when a re-registration completes.
     While it names a profile, a banking-guard refusal in that
     profile's capture offers the confirmation-gated
     re-registration; reregPerson is the record that refusal
     was judged against. (v60: openRecoveryTopup is reached
     from My Account → Palm Identity → "Re-register this
     palm" — at v53-v59 it was reached from a failed
     wallet-open scan, which no longer exists.)
     v55 (AUDIT-v54.md, Defect 1): a SECOND grant exists.
     v54's model swap left every pre-v54 profile with a stale
     neural bank, and the Neural Scan the app prescribes for
     exactly those profiles could be refused by the guard —
     its neural leg uncheckable by construction — with no way
     forward. So a Neural Scan launched for a profile whose
     bank is stale at launch (B.palmnetNeedsScan true) is ALSO
     recovery-eligible for that profile, granted inside
     openTopup once the record is loaded; recoveryVia records
     which grant is live ('wallet' | 'neural') so the refusal
     offer and the re-registration log say the true reason.
     The guard itself does not change, and a Neural Scan on a
     CURRENT-stamp bank — like every Add Angles / Re-scan —
     grants nothing: a refusal there stays a plain refusal. */
  var recoveryPersonId = null;
  var recoveryVia = null;
  var reregPerson = null;
  /* v114: the profile whose capture was launched as an encoder
     re-capture (openTopup mode 'encoder'), or null. Set only by
     that launch, cleared by every other openTopup launch — the
     recoveryPersonId discipline, one field over. */
  var encoderRecapturePersonId = null;
  function openRecoveryTopup(personId) { openTopup(personId, 'angles', true); }
  function openTopup(personId, mode, viaRecovery) {
    // v53: every ordinary entry (Registry, My Account, Neural
    // Scan) clears the recovery state — the re-registration
    // offer can only ever follow a recovery-launched capture.
    // v55: the clear still happens here for every entry; the
    // stale-bank Neural Scan grant is applied afterwards,
    // inside the record load below, and nowhere else.
    recoveryPersonId = viaRecovery ? personId : null;
    recoveryVia = viaRecovery ? 'wallet' : null;
    reregPerson = null;
    encoderRecapturePersonId = null; // v114: only the 'encoder' launch below re-sets this, inside the record load
    if ($('topRereg')) $('topRereg').classList.add('hidden');
    /* v64 (Seat 1 C-1): the Back label and destination are face-aware —
       this page is reachable from My Account in customer mode, where
       "Back to Registry" named a surface the customer cannot see. */
    if ($('topBack')) $('topBack').textContent = FaceMode.isOwner() ? 'Back to Registry' : 'Back to My Account';
    DB.all('people').then(function (people) {
      var person = people.find(function (p) { return p.id === personId; }) || null;
      if (!person) return;
      /* v79: Strengthen / Add Angle / Neural Scan are profile
         writes — a blocked person's are refused by the server,
         so the surface says so up front and the camera never
         starts, instead of banking angles locally that can
         never sync. Applies to any blocked ID this device knows
         (its own account included), via the sync engine's set. */
      if (Sync.isBlocked(personId) || (Sync.state().blocked && Sync.state().blockedBiomId === personId)) {
        topupPersonId = null;
        go('topup');
        if ($('topTitle')) $('topTitle').textContent = mode === 'neural' ? 'Neural Scan — add PalmNet embeddings' : (FaceMode.isOwner() ? 'Add Angles — widen a palm profile' : 'Strengthen My Palm');
        if ($('topSub')) $('topSub').textContent = '';
        if ($('topWho')) $('topWho').innerHTML = '<b>' + esc(person.name) + '</b> — ' + esc(person.id);
        $('topMsg').innerHTML = '<div class="error">' + BLOCKED_ACCOUNT_LINE + (mode === 'neural' ? ' Neural Scan is stopped while the block stands.' : ' Strengthen and Add Angle are stopped while the block stands.') + '<br>' + esc(blockedReasonLine(blockedInfoFor(personId))) + '</div>';
        $('topStatus').textContent = 'Account blocked';
        if ($('topCapture')) $('topCapture').disabled = true;
        if ($('coverageCard')) $('coverageCard').classList.add('hidden');
        if ($('safetyCard')) $('safetyCard').classList.add('hidden'); // v118: a blocked profile's Safety hand is not managed either
        guidedReset();
        return;
      }
      var fmt = B.palmprintProfileFormat(person.palmProfile);
      if (fmt !== 'packed96' && fmt !== 'legacy') return;
      if (mode === 'neural' && fmt !== 'packed96') return; // a legacy palm needs the full re-scan first
      topupPersonId = personId;
      topupMode = mode === 'neural' ? 'neural' : 'angles';
      // v55 (AUDIT-v54.md, Defect 1): the stale-bank Neural
      // Scan grant. palmnetNeedsScan is true for this profile
      // exactly when its neural bank cannot be scored by the
      // running model — for a bank that EXISTS in storage
      // (B.palmnetBankStale) that means the guard's neural leg
      // is uncheckable by construction, so a refusal inside
      // this capture must offer the owner the same confirmed
      // re-registration the owner-recovery path offers, or the
      // prescribed remedy dead-ends. A never-banked profile
      // also has needsScan true, and the grant is harmless
      // there in the same way: the offer still requires a
      // guard refusal first and a typed REPLACE after. A
      // CURRENT-stamp bank (needsScan false) grants nothing.
      var neuralStaleGrant = topupMode === 'neural' && B.palmnetNeedsScan(person.palmProfile);
      if (neuralStaleGrant) { recoveryPersonId = personId; recoveryVia = 'neural'; }
      /* v114: the encoder re-capture grant — the same shape as
         the v55 grant above. It applies only when this launch
         is the encoder re-capture AND the bank is still legacy
         at launch; it arms the replace decision in
         runTopupCapture and, if the guard refuses on checked
         evidence, the typed-REPLACE re-registration offer. An
         ordinary Strengthen / Neural launch on the same legacy
         bank gains neither. */
      var encoderGrant = mode === 'encoder' && encoderBankLegacy(person.palmProfile);
      if (encoderGrant) { recoveryPersonId = personId; recoveryVia = 'encoder'; encoderRecapturePersonId = personId; }
      go('topup');
      if ($('topTitle')) $('topTitle').textContent = topupMode === 'neural' ? 'Neural Scan — add PalmNet embeddings' : 'Add Angles — widen a palm profile';
      if ($('topSub')) $('topSub').textContent = topupMode === 'neural'
        ? 'Runs the same burst capture as enrolment and banks PalmNet neural embeddings for this person\'s palm, so it can match through the neural matcher as well as EDCC. Their EDCC templates, Biom ID, wallet, balance, statement, linked accounts and loyalty points do not change.'
        : 'Runs the same burst capture as enrolment and adds diverse sharp templates to this person\'s stored profile — or re-banks the palm in the current format when it was enrolled in the previous one. Their Biom ID, wallet, balance, statement, linked accounts and loyalty points do not change — only the palm profile gains templates.';
      /* v96 (Chairman's order, 2026-11-29): the customer's
         Strengthen My Palm — the design's page 6. Same real
         Add Angles capture underneath; the presentation is the
         design's: plain-language heading, the coverage card
         (n of 3 views) and the guided three-view session. The
         owner face keeps the technical heading above. */
      guidedReset();
      if ($('coverageCard')) $('coverageCard').classList.toggle('hidden', topupMode !== 'angles');
      if (topupMode === 'angles') renderCoverage(personId);
      if (!FaceMode.isOwner() && topupMode === 'angles') {
        if ($('topTitle')) $('topTitle').textContent = 'Strengthen My Palm';
        if ($('topSub')) $('topSub').textContent = 'Each capture adds your palm from a new angle, so it is recognised more easily next time. Your Biom ID, wallet and balance do not change.';
      }
      if (topupMode === 'neural' && B.palmnetBankStale(person.palmProfile)) {
        $('topWho').innerHTML = '<b>' + esc(person.name) + '</b> — ' + esc(person.id) + '<br><span style="color:var(--muted)">Neural scan: this palm is enrolled for the EDCC matcher, and it does hold PalmNet neural embeddings — but they were banked by the previous model (' + esc(B.palmnetProfileModelId(person.palmProfile) || 'unstamped') + '), and embeddings from different models cannot be compared, so this profile currently verifies EDCC-only. One burst banks fresh neural embeddings under the current model (' + esc(B.PALMNET_MODEL_ID) + ') for the same palm; the EDCC templates, Biom ID, wallet and points do not change. Before anything is banked, the burst is checked against the palm already banked for this profile — the EDCC side of that check can run, the neural side cannot (the stored bank belongs to the previous model). A different palm is refused and nothing is added.</span>';
      } else if (topupMode === 'neural') {
        $('topWho').innerHTML = '<b>' + esc(person.name) + '</b> — ' + esc(person.id) + '<br><span style="color:var(--muted)">Neural scan: this palm is enrolled for the EDCC matcher but has no PalmNet neural embeddings yet, so it verifies EDCC-only. One burst banks neural embeddings for the same palm; the EDCC templates, Biom ID, wallet and points do not change. Before anything is banked, the burst is checked against the palm already banked for this profile — a different palm is refused and nothing is added.</span>';
      } else if (encoderGrant) {
        $('topWho').innerHTML = '<b>' + esc(person.name) + '</b> — ' + esc(person.id) + '<br><span style="color:var(--muted)">Re-scan: one burst replaces this palm\'s stored templates with fresh ones from the palm you show now. Your Biom ID, wallet and balance do not change. The capture must pass the usual checks first — a capture that does not complete changes nothing.</span>';
      } else if (fmt === 'legacy') {
        $('topWho').innerHTML = '<b>' + esc(person.name) + '</b> — ' + esc(person.id) + '<br><span style="color:var(--muted)">Palm re-scan needed: this palm was enrolled in the previous template format, which the current packed matcher cannot read. One burst re-banks it in the current format; the old codes stay archived in this record, and nothing else about this person changes. Honest limit: because the old templates cannot be read, this re-scan cannot check the presented palm against them — it banks the palm that is presented, so only run it with this person\'s own palm.</span>';
      } else {
        $('topWho').innerHTML = '<b>' + esc(person.name) + '</b> — ' + esc(person.id) + '<br><span style="color:var(--muted)">Currently banked: ' + person.palmProfile.codes.length + ' packed palm templates' + (Array.isArray(person.palmProfile.poses) ? ' with pose data.' : ' from a single-posture enrolment — no pose data yet.') + ' The burst adds diverse sharp templates; nothing else about this person changes. Before anything is added, the burst is checked against the palm already banked — a different palm is refused and nothing is added.</span>';
      }
      $('topMsg').innerHTML = '';
      if (viaRecovery) $('topMsg').innerHTML = '<div class="notice">You came here from My Account → Palm Identity (Re-register this palm). This guided capture tries to add angles to ' + esc(person.name) + '\'s stored palm under the usual safety check. If the check refuses — because the stored templates are the ones failing — you will be offered a confirmed re-registration instead.</div>';
      if (neuralStaleGrant && B.palmnetBankStale(person.palmProfile)) $('topMsg').innerHTML = '<div class="notice">This profile\'s stored PalmNet bank belongs to the previous model, so the safety check cannot compare this capture against it — the check judges on the EDCC templates alone. If the check refuses for that reason, you will be offered a confirmed re-registration instead: a fresh enrolment under the current model restores full EDCC + PalmNet verify.</div>';
      /* v114: the migration's ONE message, shown here — on the
         page the entry tap routed to, before the camera starts. */
      if (encoderGrant) $('topMsg').innerHTML = '<div class="notice">' + ENCODER_RESCAN_MSG + '</div>';
      if (encoderGrant && !FaceMode.isOwner()) {
        if ($('topTitle')) $('topTitle').textContent = 'Re-scan Your Palm';
        if ($('topSub')) $('topSub').textContent = 'One quick scan updates your palm. Your Biom ID, wallet and balance do not change.';
      }
      /* Fresh design (2026-11-29): the Strengthen surface also
         opens with the camera OFF — Start Camera turns it on,
         Run Guided Capture starts the burst (v58 rule). */
      $('topCapture').disabled = true;
      $('topStatus').textContent = 'Camera is off.'; // v98: state only in the camera block (Chairman's order, 2026-11-29)
      renderSafetySection(person); // v118: the Safety-hand section for this profile
    });
  }
  function startTopupCamera() {
    return Cam.start($('topVideo'), camFacing.topup, 'topup').then(function () {
      Pipeline.enterScanView();
      syncCamToggle('topup');
      syncFlashToggle('topup');
      $('topCapture').disabled = false;
      // v58 MANUAL SCAN: opening the top-up camera ARMS the
      // capture only — the guided burst begins on the Run
      // Guided Capture tap (runTopupCapture). At v43-v57 the
      // capture started by itself here; the Chairman's
      // 2026-11-25 order retired that.
      $('topStatus').textContent = '';
    }).catch(function (e) { $('topMsg').innerHTML = cameraErrorHTML(e); $('topStatus').textContent = 'Camera blocked.'; });
  }
  /* ---------------- v118 Strengthen — Safety hand ----------------------
     Enrol / replace / remove for the profile open on this
     page. The capture is the enrolment burst machinery
     (streamEnrolPalm) on this page's own camera, banking
     into person.duressBank. The v49 same-person guard does
     NOT apply: it proves a capture belongs to the MAIN bank,
     and the Safety hand is the other hand by design — a
     capture of the main hand itself is refused instead, as
     at enrolment. Every change is stored (the vault seals
     the duress bank exactly like the main bank) and re-emitted
     through Sync.noteProfile, so the server copy follows. */
  function renderSafetySection(person) {
    var card = $('safetyCard');
    if (!card || !person) return;
    card.classList.remove('hidden');
    var enrolled = hasDuressBank(person);
    $('safetyState').innerHTML = '<b>Safety hand:</b> ' + (enrolled ? 'Enrolled' : 'Not enrolled');
    $('safetyEnrolBtn').textContent = enrolled ? 'Replace Safety hand' : 'Enrol Safety hand';
    $('safetyRemoveBtn').classList.toggle('hidden', !enrolled);
    $('safetyTopMsg').innerHTML = '';
  }
  function runSafetyTopupCapture() {
    if (topupBusy || palmScanBusy || !topupPersonId) return;
    var personId = topupPersonId;
    topupBusy = true; palmScanBusy = true;
    moneyCommitBusy = true; // v71 discipline, as runTopupCapture
    $('safetyEnrolBtn').disabled = true;
    $('safetyTopMsg').innerHTML = '';
    $('topStatus').textContent = '';
    var control = { cancelled: false, onFrame: function (info) { var fr = topupSession.frame({ hasHand: info.hasHand, pose: info.pose }); topupInds.update(info, fr); } };
    topupControl = control;
    topupSession.enter();
    topupInds.reset();
    setSurfacePill('u', 'Scanning');
    streamEnrolPalm($('topVideo'), $('topStatus'), null, null, control).then(function (res) {
      topupBusy = false; palmScanBusy = false;
      setSurfacePill('u', 'Ready');
      $('safetyEnrolBtn').disabled = false;
      if (res.stopped) { $('topStatus').textContent = 'Capture stopped.'; settleCaptureReload(); return; }
      if (res.qualityRefusal) {
        $('safetyTopMsg').innerHTML = '<div class="error">' + esc(res.blurRefusal ? QUALITY_BLUR_MSG : QUALITY_FAIL_MSG) + ' Nothing was changed.</div>';
        Snd.buzz(); settleCaptureReload(); return;
      }
      if (res.spoof && res.spoof.spoof) {
        $('safetyTopMsg').innerHTML = '<div class="error">Spoof / Screen Replay Detected — the scan showed a screen or a recording, not a live hand. Nothing was changed. The Safety hand must be the real other hand, live in front of the camera.</div>';
        Snd.buzz(); settleCaptureReload(); return;
      }
      if (res.detectorFailed) {
        $('safetyTopMsg').innerHTML = '<div class="error">' + esc(DETECTOR_FAIL_MSG) + ' Nothing was changed.</div>';
        Snd.buzz(); settleCaptureReload(); return;
      }
      if (!res.burst) {
        $('safetyTopMsg').innerHTML = '<div class="error">No capture burst ran' + (res.hint ? ' (' + esc(res.hint) + ')' : '') + ' — nothing was changed. Show the other open palm to the camera and run it again.</div>';
        Snd.buzz(); settleCaptureReload(); return;
      }
      if (!res.burst.liveness.pass) {
        $('safetyTopMsg').innerHTML = '<div class="error">Liveness check failed: ' + esc(res.burst.liveness.reason) + ' Nothing was changed. Run it again with the real hand held live in front of the camera.</div>';
        Snd.buzz(); settleCaptureReload(); return;
      }
      var sel = B.selectPalmprintBurstCodes(res.results);
      if (!sel) {
        $('safetyTopMsg').innerHTML = '<div class="error">No usable open palm with readable print detail was captured in the burst. Nothing was changed. Show the other palm in good light and try again.</div>';
        settleCaptureReload(); return;
      }
      return DB.get('people', personId).then(function (person) {
        if (!person) { $('safetyTopMsg').innerHTML = '<div class="error">That person is no longer in the registry — nothing was changed.</div>'; settleCaptureReload(); return; }
        var capHand = B.palmConsensusHand(res.results.map(function (r) { return r.hand; }));
        var mainHand = B.palmProfileHand(person.palmProfile);
        if (capHand && mainHand && capHand === mainHand) {
          $('safetyTopMsg').innerHTML = '<div class="error">That was the same hand as the main palm. The Safety hand must be the other hand — show the other palm and run it again.</div>';
          Snd.buzz(); settleCaptureReload(); return;
        }
        var pickRois = (sel.picks || []).map(function (i) { return res.results[i] && res.results[i].roi; }).filter(function (r) { return !!r; });
        return PalmNet.embedRois(pickRois).then(function (embs) {
          var good = (embs || []).filter(function (e) { return !!e; });
          var bank = good.length ? B.palmnetBankFromEmbeddings(good) : null;
          person.duressBank = { edccCodes: sel.codes.slice(), neuralEmbeddings: bank ? bank.embeddings.slice() : [] };
          return DB.put('people', person).then(function () {
            Sync.noteProfile(person); // v118: the profile re-emits with the duress lists
            renderSafetySection(person);
            $('safetyTopMsg').innerHTML = '<div class="success">Safety hand ' + (bank ? 'enrolled' : 'enrolled (EDCC only — neural embeddings were not produced this time)') + '. It is active straight away.</div>';
            Snd.chime();
            settleCaptureReload();
          });
        });
      });
    }).catch(function (e) {
      topupBusy = false; palmScanBusy = false;
      $('safetyEnrolBtn').disabled = false;
      $('safetyTopMsg').innerHTML = '<div class="error">Safety hand capture failed: ' + esc(e && e.message ? e.message : e) + ' Nothing was changed.</div>';
      settleCaptureReload();
    });
  }
  function removeSafetyHand() {
    if (topupBusy || palmScanBusy || !topupPersonId) return;
    var personId = topupPersonId;
    DB.get('people', personId).then(function (person) {
      if (!person) return;
      person.duressBank = null;
      return DB.put('people', person).then(function () {
        Sync.noteProfile(person); // v118: the re-emit carries no duress lists — the server copy clears too
        renderSafetySection(person);
        $('safetyTopMsg').innerHTML = '<div class="success">Safety hand removed.</div>';
      });
    }).catch(function () {
      $('safetyTopMsg').innerHTML = '<div class="error">The Safety hand could not be removed. Please try again.</div>';
    });
  }
  $('safetyEnrolBtn').addEventListener('click', runSafetyTopupCapture);
  $('safetyRemoveBtn').addEventListener('click', removeSafetyHand);

  function runTopupCapture() {
    if (topupBusy || palmScanBusy || !topupPersonId) return;
    topupBusy = true; palmScanBusy = true;
    moneyCommitBusy = true; // v71: the bank writes land after the scan flags clear — hold the update reload until they settle
    $('topCapture').disabled = true;
    $('topMsg').innerHTML = '';
    $('topStatus').textContent = ''; // v98: a previous capture's verdict never lingers in the block into the next watch (the watch no longer overwrites it)
    var control = { cancelled: false, onFrame: function (info) { var fr = topupSession.frame({ hasHand: info.hasHand, pose: info.pose }); topupInds.update(info, fr); } };
    topupControl = control;
    topupSession.enter();
    topupInds.reset();
    setSurfacePill('u', 'Scanning');
    scanTimerStart('u', 'Captured in '); // v74: the guided capture — and its timer — start on the tap
    // v67: no swap callback — the chosen camera only (auto-swap
    // deleted, Chairman's order).
    streamEnrolPalm($('topVideo'), $('topStatus'), null, null, control).then(function (res) {
      topupBusy = false; palmScanBusy = false;
      scanTimerStop('u'); // v74: the capture outcome is known — freeze the capture time (the guard + merge continue below)
      /* v74 (Seat 3 fix): snapshot THIS capture's frozen duration
         now. The guard/merge below awaits (DB reads, PalmNet
         embedding) with the capture button live again — a second
         capture could restart the timer before this flow's
         records are written, and those records must carry THIS
         capture's duration, so they pass it explicitly (a
         caller's own durationMs wins over the engine's stamp). */
      var captureMs = Math.round(ScanTimers.u.elapsedMs());
      setSurfacePill('u', 'Ready');
      $('topCapture').disabled = false;
      if (res.stopped) { $('topStatus').textContent = 'Capture stopped.'; return; }
      if (res.qualityRefusal) {
        /* v111: too dark to judge — a quality refusal, never a
           spoof conviction (the aggregate rides as evidence). */
        Sync.noteScan({ kind: 'topup', profileName: '', biomId: '', result: 'Denied — Poor Light', quality: res.quality || null, spoof: spoofDiagOf(res.spoof) });
        $('topMsg').innerHTML = '<div class="error">' + esc(res.blurRefusal ? QUALITY_BLUR_MSG : QUALITY_FAIL_MSG) + ' Nothing was changed.</div>';
        Snd.buzz();
        return;
      }
      if (res.spoof && res.spoof.spoof) {
        DB.put('logs', { ts: Date.now(), personId: '', personName: '(add-angles attempt)', store: '', method: 'palm', measured: 'Spoof score ' + res.spoof.score.toFixed(2) + ' - ' + res.spoof.reasons.join('; '), result: 'Spoof / Screen Replay Detected' });
        Sync.noteScan({ kind: 'topup', profileName: '', biomId: '', result: 'Spoof / Screen Replay Detected', spoof: spoofDiagOf(res.spoof) });
        $('topMsg').innerHTML = '<div class="error">Spoof / Screen Replay Detected — the scan showed a screen or a recording, not a live hand (' + esc(res.spoof.reasons.join('; ')) + '). Nothing was changed.</div>';
        Snd.buzz();
        return;
      }
      if (res.detectorFailed) {
        $('topMsg').innerHTML = '<div class="error">' + esc(DETECTOR_FAIL_MSG) + ' Nothing was changed.</div>';
        Snd.buzz();
        return;
      }
      if (!res.burst) {
        $('topMsg').innerHTML = '<div class="error">No capture burst ran' + (res.hint ? ' (' + esc(res.hint) + ')' : '') + ' — nothing was changed. Show one open palm to the camera and run it again.</div>';
        Snd.buzz();
        return;
      }
      if (!res.burst.liveness.pass) {
        $('topMsg').innerHTML = '<div class="error">Liveness check failed: ' + esc(res.burst.liveness.reason) + ' Nothing was changed. Run it again with the real hand held live in front of the camera.</div>';
        Snd.buzz();
        return;
      }
      return DB.all('people').then(function (people) {
        var person = people.find(function (p) { return p.id === topupPersonId; }) || null;
        if (!person) { $('topMsg').innerHTML = '<div class="error">That person is no longer in the registry — nothing was changed.</div>'; return; }
        // v49 SAME-PERSON GUARD (audit AUDIT-addmoney-v48.md,
        // hypothesis (c)): before ANY merge below, the captured
        // palm must verify against this profile's existing
        // readable bank at the standard fused bars
        // (B.bankingGuardCheck) — computed offline from THIS
        // burst's own candidates (the packed candidates the EDCC
        // merge would bank, the embeddings the neural merge would
        // bank), with no extra camera session. A palm that does
        // not match is refused whole: nothing is banked, in
        // either system, and the refusal is logged. The one case
        // the guard cannot cover is the legacy re-bank — archived
        // pre-v45 codes cannot be scored by the current matchers,
        // so the guard reports 'uncheckable' and the flow
        // proceeds; that limitation is stated in the flow's own
        // copy (openTopup) and never hidden.
        var candProbes = B.palmprintPackedCandidates(res.results).list.map(function (c) { return c.words; });
        return PalmNet.embedRois(neuralCandidateRois(res.results)).then(function (embs) {
          var good = (embs || []).filter(function (e) { return !!e; });
          // v51: the capture's hand rides the guard — a known
          // cross-hand capture fails the guard before any
          // scoring (the twin cannot bank the other hand in).
          var captureHand = B.palmConsensusHand(res.results.map(function (r) { return r.hand; }));
          var guard = B.bankingGuardCheck(person.palmProfile, { edccProbes: candProbes, neuralEmbeddings: good, hand: captureHand });
          /* v114 ENCODER RE-CAPTURE: this capture was launched
             as the one-off re-scan for a legacy bank, and the
             decision (encoderRecaptureDecision) allows the
             replace — the guard passed, or its EDCC leg alone
             failed, which on a previous-encoder bank is the
             uncheckable case, not evidence against the owner.
             The bank is REPLACED whole (never merged into: the
             old codes must not survive into the new bank) and
             stamped with the current encoder version. A
             'refuse' decision falls through to the ordinary
             guard-refusal path below — nothing is overwritten,
             and the encoder grant makes that refusal offer the
             typed-REPLACE re-registration. */
          if (encoderRecapturePersonId && encoderRecapturePersonId === person.id && encoderBankLegacy(person.palmProfile) && encoderRecaptureDecision(guard) === 'replace') {
            return bankEncoderRecapture(person, res, good, captureHand, guard, captureMs);
          }
          if (guard.status === 'fail') {
            DB.put('logs', { ts: Date.now(), personId: person.id, personName: person.name, store: '', method: 'palm', measured: 'Banking refused by the v49 same-person guard: the captured palm did not verify against this profile (EDCC ' + (guard.edccChecked ? guard.edccScore.toFixed(3) : 'not checkable') + ', PalmNet ' + (guard.neuralChecked ? guard.neuralScore.toFixed(3) : 'not checkable') + '). Nothing was banked.' + (guard.handGate ? ' Hand gate: the captured palm is the ' + guard.probeHand + ' hand; this profile recorded the ' + guard.profileHand + ' hand — the other hand is a different identity.' : ''), result: 'Banking Refused — Palm Mismatch' });
            Sync.noteScan({ kind: 'topup', durationMs: captureMs, profileName: person.name, biomId: person.id, hand: guard.probeHand || null, edccScore: guard.edccChecked ? guard.edccScore : null, palmnetScore: guard.neuralChecked ? guard.neuralScore : null, result: 'Banking Refused — Palm Mismatch' });
            // v55 (AUDIT-v54.md, Defect 1): the refusal wording
            // must not claim a checked mismatch when the neural
            // leg never ran. When the profile's stored neural
            // bank is stale (banked by a previous model) the
            // guard's neural leg is uncheckable by construction,
            // so the refusal says exactly that — what WAS
            // checked (the EDCC score against its bar) and what
            // could NOT be checked — instead of the flat
            // mismatch claim. Every other refusal (a checked
            // EDCC mismatch, a checked neural mismatch, the
            // v51 hand gate) keeps the exact v49 string.
            var refusalStaleUncheckable = !guard.handGate && !guard.neuralChecked && B.palmnetBankStale(person.palmProfile);
            if (refusalStaleUncheckable) {
              $('topMsg').innerHTML = '<div class="error">This capture could not be confirmed for this profile — nothing was added. The EDCC check did not pass' +
                (guard.edccChecked && typeof guard.edccScore === 'number' ? ' (best score ' + guard.edccScore.toFixed(3) + ' against the ' + B.PALMPRINT_THRESHOLD + ' bar)' : '') +
                ', and the PalmNet check could not run: the neural bank stored for this profile was banked by the previous model (' + esc(B.palmnetProfileModelId(person.palmProfile) || 'unstamped') + ') and cannot be compared with the current one.</div>';
            } else {
              $('topMsg').innerHTML = '<div class="error">This palm does not match this profile — nothing was added</div>';
            }
            // v53: when this capture was launched from the
            // owner recovery path (v60: My Account → Palm
            // Identity → Re-register this palm), the refusal is the
            // lockout case — the stored bank is what is failing,
            // so no guarded top-up can ever fix it. Offer the
            // owner-confirmed remedy. An ordinary Add Angles
            // refusal (recoveryPersonId unset or naming another
            // profile) shows nothing more: re-registration is
            // reachable ONLY from here, only for the recovery
            // profile, only after this refusal.
            // v55: the same offer follows a refusal inside a
            // stale-bank Neural Scan capture (recoveryVia
            // 'neural') — there the stored bank is not failing,
            // it is UNCHECKABLE, and the offer text says so.
            if (recoveryPersonId && recoveryPersonId === person.id) {
              reregPerson = person;
              var reregWhy = recoveryVia === 'neural'
                ? 'The safety check could not pass this capture: this profile\'s stored PalmNet bank was banked by the previous model, so the neural check cannot run on it at all, and the EDCC templates alone did not pass. If you are ' + esc(person.name) + ' and this is your own palm, you can re-register it: a fresh guided enrolment replaces this profile\'s palm bank — EDCC and PalmNet together — under the current model, which restores full verify. Nothing else about the profile changes.'
                : recoveryVia === 'encoder'
                  ? 'The safety check could not confirm this capture for this profile, and a bank from the previous encoder cannot be added to — it can only be replaced by a fresh enrolment. If you are ' + esc(person.name) + ' and this is your own palm, you can re-register it: a fresh guided enrolment replaces this profile\'s palm bank under the current encoder, which restores full verify. Nothing else about the profile changes.'
                  : 'The safety check compares the captured palm against the templates already stored — and those stored templates are the ones that are failing. If you are ' + esc(person.name) + ' and this is your own palm, you can re-register it: a fresh guided enrolment replaces this profile\'s palm bank. Nothing else about the profile changes.';
              $('topMsg').innerHTML += '<div class="diagpanel"><div class="diagtitle">This profile cannot be strengthened this way</div>' +
                '<div class="diagrow">' + reregWhy + '</div>' +
                '<button class="btn danger" id="topReregOpen" style="margin-top:10px">Re-register this palm</button></div>';
              $('topReregOpen').addEventListener('click', function () { openReregConfirm(); });
            }
            Snd.buzz();
            return;
          }
          /* G1: assess this capture's angles against the stored
             bank BEFORE anything merges (advisory only — the
             guard above has already judged the capture; this
             never alters that judgement or the merge). */
          var captureBankQ = bankqForBurst(B.selectPalmprintBurstCodes(res.results), res.results, person.palmProfile);
          // v51 HAND STAMP: the first guarded top-up that passes
          // on a profile with no recorded hand stamps the
          // profile with THIS capture's hand (when the capture
          // determined one). From then on the profile's other
          // hand is a different identity to every gate. A
          // profile that already carries a hand keeps it.
          var stampHand = B.palmProfileHand(person.palmProfile) ? null : captureHand;
          var stampNote = stampHand ? ' This capture also recorded the profile\'s hand: ' + stampHand + ' — the other hand will no longer match this profile.' : '';
        // v47 Neural scan mode: bank PalmNet embeddings only —
        // the EDCC profile is carried over untouched.
        if (topupMode === 'neural') {
            if (!good.length) {
              $('topMsg').innerHTML = '<div class="error">The PalmNet neural matcher produced no embeddings for this burst (' + (PalmNet.state === 'failed' ? esc(PalmNet.failReason) : 'the model may still be loading') + '). Nothing was changed. Run it again in a few seconds.</div>';
              Snd.buzz();
              return;
            }
            var nMerge = B.mergePalmnetEmbeddings(person.palmProfile.neural || null, good);
            if (!nMerge.changed) {
              $('topMsg').innerHTML = '<div class="notice">No new neural embeddings were added: ' + nMerge.skipped + ' candidate(s) were near-duplicates of embeddings already banked, or the bank is full. The stored profile is unchanged.</div>';
              return;
            }
            var nProfile = Object.assign({}, person.palmProfile, { neural: nMerge.neural });
            if (stampHand) nProfile.hand = stampHand;
            var nUpdated = Object.assign({}, person, { palmProfile: nProfile });
            return DB.put('people', nUpdated).then(function () {
              Sync.noteProfile(nUpdated);
              /* v106 (Item 2): the Banked record carries the same-person guard's scores, like the refusal record beside it already did. */
              Sync.noteScan({ kind: 'topup', durationMs: captureMs, profileName: person.name, biomId: person.id, hand: B.palmProfileHand(nUpdated.palmProfile), result: 'Banked', edccScore: guard.edccChecked ? guard.edccScore : null, palmnetScore: guard.neuralChecked ? guard.neuralScore : null });
              $('topMsg').innerHTML = '<div class="success">Neural embeddings banked for ' + esc(person.name) + ': ' + nMerge.added + ' new embedding(s), ' + nMerge.total + ' in the bank. This palm now matches through EDCC and PalmNet. EDCC templates, Biom ID, wallet, balance, statement, linked accounts and points are untouched.' + esc(stampNote) + '</div>';
              Snd.chime();
              Snd.speak('Neural scan banked');
            });
          return;
        }
        var merged = B.mergePalmprintProfileCodes(person.palmProfile, res.results);
        if (!merged) {
          $('topMsg').innerHTML = '<div class="error">The burst did not bank enough usable templates — three time-spaced sharp templates are needed. Nothing was changed. Run it again and hold the palm steady.</div>';
          return;
        }
        // v47: Add Angles banks BOTH template types from the same
        // burst — the EDCC merge above and the neural merge here.
        // v49: the embeddings are the ones already computed for
        // the same-person guard above (`good`) — one embed pass
        // serves the guard and this merge.
          var nMerge = good.length
            ? B.mergePalmnetEmbeddings(person.palmProfile.neural || null, good)
            : { neural: person.palmProfile.neural || null, added: 0, skipped: 0, total: 0, changed: false };
          var neuralNote = '';
          if (nMerge.changed) neuralNote = ' PalmNet neural embeddings updated too: ' + nMerge.added + ' new, ' + nMerge.total + ' banked.';
          else if (!person.palmProfile.neural && !good.length) neuralNote = ' PalmNet neural embeddings were not banked (' + (PalmNet.state === 'failed' ? PalmNet.failReason : 'the neural runtime produced none') + ') — the Registry will offer a Neural Scan.';
          else if (good.length) neuralNote = ' Neural embeddings unchanged (' + nMerge.skipped + ' near-duplicate candidate(s) skipped).';
          if (merged.rebanked) {
            // v51: the re-banked profile records the hand of the
            // capture that re-banked it (the legacy bank it
            // replaces carried no hand — its codes were
            // unscorable, so this capture is the first hand
            // evidence the profile has).
            var reProfile = { v: 4, format: B.PALMPRINT_FORMAT, codes: merged.codes, hand: captureHand, encoderVersion: ENCODER_VERSION }; // v114: a re-bank is a fresh bank — it earns the current stamp
            if (person.palmProfile.legacyCodes) reProfile.legacyCodes = person.palmProfile.legacyCodes;
            if (merged.poses.some(function (d) { return !!d; })) reProfile.poses = merged.poses;
            if (nMerge.neural) reProfile.neural = nMerge.neural;
            var reUpdated = Object.assign({}, person, { palmProfile: reProfile });
            return DB.put('people', reUpdated).then(function () {
              Sync.noteProfile(reUpdated);
              /* v106 (Item 2): the Banked record carries the same-person guard's scores, like the refusal record beside it already did. */
              Sync.noteScan({ kind: 'topup', durationMs: captureMs, profileName: person.name, biomId: person.id, hand: B.palmProfileHand(reUpdated.palmProfile), result: 'Banked', edccScore: guard.edccChecked ? guard.edccScore : null, palmnetScore: guard.neuralChecked ? guard.neuralScore : null });
              $('topMsg').innerHTML = '<div class="success">Palm re-banked for ' + esc(person.name) + ': ' + merged.codes.length + ' packed templates banked in the current format. The previous codes stay archived in this record. Biom ID, wallet, balance, statement, linked accounts and points are untouched.' + esc(neuralNote) + (captureHand ? ' This capture recorded the profile\'s hand: ' + captureHand + ' — the other hand will not match this profile.' : '') + '</div>';
              Snd.chime();
              Snd.speak('Palm re-banked');
            });
          }
          if (!merged.changed && !nMerge.changed) {
            // v51: even when no template changes, a passing
            // guarded capture on a hand-less profile still
            // stamps the hand — otherwise a duplicate-only burst
            // (the likely first Add Angles on a pre-v51 profile)
            // would leave the profile unstamped forever.
            if (stampHand) {
              var stampOnlyProfile = Object.assign({}, person.palmProfile, { hand: stampHand });
              var stampOnlyUpdated = Object.assign({}, person, { palmProfile: stampOnlyProfile });
              return DB.put('people', stampOnlyUpdated).then(function () {
                Sync.noteProfile(stampOnlyUpdated);
                /* v106 (Item 2): the Banked record carries the same-person guard's scores, like the refusal record beside it already did. */
              Sync.noteScan({ kind: 'topup', durationMs: captureMs, profileName: person.name, biomId: person.id, hand: B.palmProfileHand(stampOnlyUpdated.palmProfile), result: 'Banked', edccScore: guard.edccChecked ? guard.edccScore : null, palmnetScore: guard.neuralChecked ? guard.neuralScore : null });
                $('topMsg').innerHTML = '<div class="notice">No new templates were added: ' + merged.skipped + ' candidate template(s) were skipped as duplicates or poses already covered, and no banked template was redundant enough to replace. The stored templates are unchanged.' + esc(neuralNote) + esc(stampNote) + '</div>';
              });
            }
            $('topMsg').innerHTML = '<div class="notice">No new templates were added: ' + merged.skipped + ' candidate template(s) were skipped as duplicates or poses already covered, and no banked template was redundant enough to replace. The stored profile is unchanged.' + esc(neuralNote) + '</div>';
            return;
          }
          if (!merged.changed && nMerge.changed) {
            var keepProfile = Object.assign({}, person.palmProfile, { neural: nMerge.neural });
            if (stampHand) keepProfile.hand = stampHand;
            var keepUpdated = Object.assign({}, person, { palmProfile: keepProfile });
            return DB.put('people', keepUpdated).then(function () {
              Sync.noteProfile(keepUpdated);
              /* v106 (Item 2): the Banked record carries the same-person guard's scores, like the refusal record beside it already did. */
              Sync.noteScan({ kind: 'topup', durationMs: captureMs, profileName: person.name, biomId: person.id, hand: B.palmProfileHand(keepUpdated.palmProfile), result: 'Banked', edccScore: guard.edccChecked ? guard.edccScore : null, palmnetScore: guard.neuralChecked ? guard.neuralScore : null });
              $('topMsg').innerHTML = '<div class="success">Neural embeddings added for ' + esc(person.name) + ': ' + nMerge.added + ' new embedding(s), ' + nMerge.total + ' in the bank. The EDCC templates were already covered by this burst, so they are unchanged. Biom ID, wallet, balance, statement, linked accounts and points are untouched.' + esc(stampNote) + '</div>';
              Snd.chime();
              Snd.speak('Neural embeddings added');
            });
          }
          var profile = { v: 4, format: B.PALMPRINT_FORMAT, codes: merged.codes };
          /* v114: a Strengthen MERGE keeps whatever encoder
             stamp the bank already had — the merged codes still
             include the previously banked templates, so a merge
             never earns a fresh stamp (a legacy bank stays
             legacy until a re-capture replaces it whole). */
          if (person.palmProfile.encoderVersion) profile.encoderVersion = person.palmProfile.encoderVersion;
          if (merged.poses.some(function (d) { return !!d; })) profile.poses = merged.poses;
          if (person.palmProfile.legacyCodes) profile.legacyCodes = person.palmProfile.legacyCodes;
          if (nMerge.neural) profile.neural = nMerge.neural;
          // v51: the rebuilt profile carries the recorded hand —
          // the profile's own when it has one, else this
          // capture's (the stamp).
          profile.hand = B.palmProfileHand(person.palmProfile) || captureHand;
          var updated = Object.assign({}, person, { palmProfile: profile });
          /* v85: a bank that just absorbed a guarded Add Angles
             merge is no longer the unconfirmed enrolment bank —
             the display-only bankHealth mark retires with it. */
          if (updated.bankHealth) delete updated.bankHealth;
          if (captureBankQ) updated.bankQuality = captureBankQ; // G1: additive advisory record
          return DB.put('people', updated).then(function () {
            Sync.noteProfile(updated);
            /* v106 (Item 2): guard scores on the Banked record (see the neural-mode site above). */
            Sync.noteScan({ kind: 'topup', durationMs: captureMs, profileName: person.name, biomId: person.id, hand: B.palmProfileHand(updated.palmProfile), result: 'Banked', edccScore: guard.edccChecked ? guard.edccScore : null, palmnetScore: guard.neuralChecked ? guard.neuralScore : null });
            $('topMsg').innerHTML = '<div class="success">Templates added for ' + esc(person.name) + ': ' + merged.added + ' new template(s) appended' + (merged.replaced ? ', ' + merged.replaced + ' redundant template(s) replaced at the cap' : '') + (merged.skipped ? ', ' + merged.skipped + ' skipped (duplicate or already covered)' : '') + '. The profile now holds ' + merged.codes.length + ' templates. Biom ID, wallet, balance, statement, linked accounts and points are untouched.' + esc(neuralNote) + esc(stampNote) + '</div>';
            Snd.chime();
            Snd.speak('Templates added');
            if (captureBankQ) { bankqSave(person.id, captureBankQ); if (captureBankQ.anyWeak) { $('topMsg').innerHTML += '<div class="notice" style="margin-top:10px">' + esc(BANKQ_WEAK_LINE) + ' <button class="btn" id="topWeakRecapture" style="margin-left:8px">Capture again</button></div>'; var wb = $('topWeakRecapture'); if (wb) wb.addEventListener('click', function () { runTopupCapture(); }); } }
          });
        });
      });
    }).catch(function (e) {
      topupBusy = false; palmScanBusy = false;
      scanTimerStop('u'); // v74: a rejected capture still ends the timer
      $('topCapture').disabled = false;
      $('topMsg').innerHTML = '<div class="error">Add-angles capture failed: ' + esc(e && e.message ? e.message : e) + ' Nothing was changed.</div>';
    }).then(function () { settleCaptureReload(); }); // v71: topup flow fully settled (success or failure)
  }
  /* ---------------- v53 owner re-registration ------------------
     The remedy for the lockout, behind the same style of gate
     as Delete All Data: the offer exists only after a banking-
     guard refusal inside a recovery-launched capture; the
     confirmation panel names the profile, states the stored
     bank's size, and the owner must type REPLACE before the
     distinct confirm button enables. The capture itself is
     enrolment-grade and guided: two bursts — natural distance,
     then a little farther back — and the new bank is built
     from the COMPLETE frames of both (the frame rule applies
     to banking here: a re-registration founded on cropped
     frames would rebuild the same failure). The bank build
     mirrors enrolment exactly (pose-diverse packed candidates,
     PalmNet bank from the same frames, consensus hand stamp)
     and replaces ONLY this profile's palmProfile — the save
     writes back the same person record with that one field
     changed, so Biom ID, wallet, balance, statement, linked
     accounts, limits and points are byte-identical. The event
     is logged with the old bank's template counts. */
  function openReregConfirm() {
    if (!reregPerson) return;
    DB.all('people').then(function (people) {
      var fresh = people.find(function (p) { return p.id === reregPerson.id; }) || reregPerson;
      reregPerson = fresh;
      var edcc = fresh.palmProfile && Array.isArray(fresh.palmProfile.codes) ? fresh.palmProfile.codes.length : 0;
      // v55 (AUDIT-v54.md, Defect 2): the panel must state the
      // bank that will actually be discarded — the STORED
      // embeddings (B.storedPalmnetCount), not the
      // staleness-judging reader, which reads a stale bank as
      // zero and silently understated it.
      var neural = B.storedPalmnetCount(fresh.palmProfile);
      $('topReregCounts').textContent = 'Profile: ' + fresh.name + ' (' + fresh.id + '). Its stored palm bank — ' +
        edcc + ' EDCC template' + (edcc === 1 ? '' : 's') + (neural ? ' and ' + neural + ' PalmNet embedding' + (neural === 1 ? '' : 's') : '') +
        ' — will be replaced by the new capture. The Biom ID, wallet, balance, statement, linked accounts, limits and loyalty points do not change.';
      $('topRereg').classList.remove('hidden');
      $('topReregInput').value = '';
      $('topReregConfirm').disabled = true;
      $('topRereg').scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }
  function reregFail(html) {
    topupBusy = false; palmScanBusy = false;
    scanTimerStop('u');
    setSurfacePill('u', 'Ready');
    $('topCapture').disabled = false;
    $('topMsg').innerHTML = html;
    Snd.buzz();
  }
  function runReRegistration() {
    if (!reregPerson || recoveryPersonId !== reregPerson.id) return;
    var personId = reregPerson.id;
    $('topRereg').classList.add('hidden');
    /* v74 (Seat 1 fix): the timer starts at the confirm action
       — the registry lookup is part of the span the user
       experiences. Every exit passes through reregFail (which
       stops it) or the success tail (which stops it before its
       record stamps). */
    setSurfacePill('u', 'Scanning');
    scanTimerStart('u', 'Captured in ');
    DB.all('people').then(function (people) {
      var person = people.find(function (p) { return p.id === personId; });
      if (!person) { reregFail('<div class="error">That person is no longer in the registry — nothing was changed.</div>'); return; }
      topupBusy = true; palmScanBusy = true;
      $('topCapture').disabled = true;
      var control = { cancelled: false };
      topupControl = control;
      // v67: no swap callback exists any more — both capture
      // steps run on the chosen camera (auto-swap deleted,
      // Chairman's order), so the steps pass null below.
      var swap = null;
      function burstError(res, stepName) {
        if (res.stopped) return 'Capture stopped — nothing was changed.';
        if (res.detectorFailed) return DETECTOR_FAIL_MSG + ' Nothing was changed.';
        if (res.qualityRefusal) {
          /* v111: too dark to judge — a quality refusal, never a
             spoof conviction (the aggregate rides as evidence). */
          scanTimerStop('u'); // v74 (Seat 1 fix): freeze first, so the record stamps the shown total
          Sync.noteScan({ kind: 're-register', profileName: '', biomId: '', result: 'Denied — Poor Light', quality: res.quality || null, spoof: spoofDiagOf(res.spoof) });
          return (res.blurRefusal ? QUALITY_BLUR_MSG : QUALITY_FAIL_MSG) + ' Nothing was changed.';
        }
        if (res.spoof && res.spoof.spoof) {
          DB.put('logs', { ts: Date.now(), personId: '', personName: '(re-registration attempt)', store: '', method: 'palm', measured: 'Spoof score ' + res.spoof.score.toFixed(2) + ' - ' + res.spoof.reasons.join('; '), result: 'Spoof / Screen Replay Detected' });
          scanTimerStop('u'); // v74 (Seat 1 fix): freeze first, so the record stamps the shown total
          Sync.noteScan({ kind: 're-register', profileName: '', biomId: '', result: 'Spoof / Screen Replay Detected', spoof: spoofDiagOf(res.spoof) });
          return 'Spoof / Screen Replay Detected — the ' + stepName + ' capture showed a screen or a recording, not a live hand (' + res.spoof.reasons.join('; ') + '). Nothing was changed.';
        }
        if (!res.burst) return 'No capture burst ran in the ' + stepName + ' step' + (res.hint ? ' (' + res.hint + ')' : '') + ' — nothing was changed. Run the re-registration again.';
        if (!res.burst.liveness.pass) return 'Liveness check failed in the ' + stepName + ' step: ' + res.burst.liveness.reason + ' Nothing was changed.';
        return null;
      }
      $('topMsg').innerHTML = '<div class="notice">Re-registration step 1 of 2 — hold your palm flat, facing the camera, at your natural distance. The capture runs by itself when a sharp open palm is seen.</div>';
      /* v74: the timer already runs from the confirm action
         (see runReRegistration) — both guided steps are the one
         timed span, so it is NOT restarted here. */
      streamEnrolPalm($('topVideo'), $('topStatus'), null, swap, control).then(function (res1) {
        var e1 = burstError(res1, 'first');
        if (e1) { reregFail('<div class="error">' + esc(e1) + '</div>'); return; }
        $('topMsg').innerHTML = '<div class="notice">Re-registration step 2 of 2 — now move your palm a little farther back and hold it there, still open and facing the camera.</div>';
        return streamEnrolPalm($('topVideo'), $('topStatus'), null, swap, control).then(function (res2) {
          var e2 = burstError(res2, 'second');
          if (e2) { reregFail('<div class="error">' + esc(e2) + '</div>'); return; }
          bankReRegistration(person, res1, res2);
        });
      }).catch(function (e) {
        reregFail('<div class="error">Re-registration capture failed: ' + esc(e && e.message ? e.message : e) + ' Nothing was changed.</div>');
      });
    });
  }
  /* v114: bank the encoder re-capture — REPLACE the legacy EDCC
     bank whole with this burst's templates and stamp the current
     encoder version. Called from runTopupCapture ONLY after the
     capture has completed the normal enrol-quality path (burst,
     liveness, spoof and quality gates) and the guard decision
     allowed the replace. The enrol-quality bar for banking is
     the same one enrolment uses: B.selectPalmprintBurstCodes
     must yield its templates, or nothing is written. The neural
     bank is a separate versioning axis (the PalmNet model did
     not change): this burst's embeddings merge into it as any
     Strengthen capture's do, and an existing neural bank is
     kept when this burst produced none. Only palmProfile
     changes — Biom ID, wallet, balance, statement, linked
     accounts, limits and points ride the same person record. */
  function bankEncoderRecapture(person, res, good, captureHand, guard, captureMs) {
    var sel = B.selectPalmprintBurstCodes(res.results);
    if (!sel) {
      $('topMsg').innerHTML = '<div class="error">The burst did not bank enough usable templates — three time-spaced sharp templates are needed. Nothing was changed. Run it again and hold the palm steady.</div>';
      return;
    }
    var nMerge = good.length
      ? B.mergePalmnetEmbeddings(person.palmProfile.neural || null, good)
      : { neural: person.palmProfile.neural || null, added: 0, skipped: 0, total: 0, changed: false };
    var profile = { v: 4, format: B.PALMPRINT_FORMAT, codes: sel.codes, hand: captureHand || B.palmProfileHand(person.palmProfile), encoderVersion: ENCODER_VERSION };
    if (person.palmProfile.legacyCodes) profile.legacyCodes = person.palmProfile.legacyCodes;
    if (nMerge.neural) profile.neural = nMerge.neural;
    var updated = Object.assign({}, person, { palmProfile: profile });
    if (updated.bankHealth) delete updated.bankHealth; // v85 pattern: a freshly replaced bank is not the old unconfirmed one
    encoderRecapturePersonId = null;
    recoveryPersonId = null;
    recoveryVia = null;
    return DB.put('people', updated).then(function () {
      Sync.noteProfile(updated);
      Sync.noteScan({ kind: 'topup', durationMs: captureMs, profileName: person.name, biomId: person.id, hand: B.palmProfileHand(updated.palmProfile), result: 'Banked', edccScore: guard.edccChecked ? guard.edccScore : null, palmnetScore: guard.neuralChecked ? guard.neuralScore : null });
      $('topMsg').innerHTML = '<div class="success">Palm updated for ' + esc(person.name) + ': your palm was re-scanned and your wallet will open as normal from now on. Biom ID, wallet, balance, statement, linked accounts and points are untouched.</div>';
      Snd.chime();
      Snd.speak('Palm updated');
    });
  }
  function bankReRegistration(person, res1, res2) {
    var results = (res1.results || []).concat(res2.results || []);
    // Only complete frames bank: the whole point of the remedy
    // is a bank founded on whole palms at honest distances.
    var complete = results.filter(function (r) { return r.frameComplete === true; });
    var cand = B.palmprintPackedCandidates(complete);
    if (!cand.list.length) {
      reregFail('<div class="error">No complete-palm templates could be banked from those captures — every usable frame was cropped or too close. Nothing was changed. Move back so your whole palm fits the frame and run the re-registration again.</div>');
      return;
    }
    var kept = cand.list.slice(0, B.PALMPRINT_PROFILE_MAX_CODES);
    var codes = kept.map(function (c) { return c.b64; });
    var poses = kept.map(function (c) { return c.desc; });
    var hand = B.palmConsensusHand(complete.map(function (r) { return r.hand; }));
    var oldEdcc = person.palmProfile && Array.isArray(person.palmProfile.codes) ? person.palmProfile.codes.length : 0;
    // v55 (AUDIT-v54.md, Defect 2): the accountability record
    // counts the STORED bank (B.storedPalmnetCount) — a stale
    // bank's embeddings are really discarded here, and the log
    // must say how many there were.
    var oldNeural = B.storedPalmnetCount(person.palmProfile);
    PalmNet.embedRois(neuralCandidateRois(complete)).then(function (embs) {
      var good = (embs || []).filter(function (e) { return !!e; });
      var bank = good.length ? B.palmnetBankFromEmbeddings(good) : null;
      var profile = { v: 4, format: B.PALMPRINT_FORMAT, codes: codes, hand: hand, encoderVersion: ENCODER_VERSION }; // v114: a re-registration banks fresh codes — it earns the current stamp
      if (poses.some(function (d) { return !!d; })) profile.poses = poses;
      if (bank) profile.neural = bank;
      if (person.palmProfile && person.palmProfile.legacyCodes) profile.legacyCodes = person.palmProfile.legacyCodes;
      var updated = Object.assign({}, person, { palmProfile: profile });
      return DB.put('people', updated).then(function () {
        // v55: the record names the path that actually led
        // here — the owner recovery path (v53; v60: entered
        // from My Account → Palm Identity) or the stale-bank
        // Neural Scan (v55, AUDIT-v54.md Defect 1).
        var pathNote = recoveryVia === 'neural'
          ? 'a Neural Scan top-up — the stored PalmNet bank was banked by the previous model, so the guard\'s neural leg could not check the capture and its EDCC leg refused it'
          : 'an Add Angles top-up in the owner recovery path';
        return DB.put('logs', { ts: Date.now(), personId: person.id, personName: person.name, store: '', method: 'palm',
          measured: 'Owner re-registration: after the banking guard refused ' + pathNote + ', the owner confirmed (typed REPLACE) replacement of this profile\'s palm bank. Old bank: ' + oldEdcc + ' EDCC template(s), ' + oldNeural + ' PalmNet embedding(s). New bank: ' + codes.length + ' EDCC template(s), ' + (bank ? bank.embeddings.length : 0) + ' PalmNet embedding(s), hand recorded: ' + (hand || 'not determined') + '. Biom ID, wallet, balance, statement, linked accounts, limits and points unchanged.',
          result: 'Owner Re-registration' });
      }).then(function () {
        // v56 Scan Sync: the replaced bank upserts and the
        // re-registration record queues, from the same values the
        // Logs event above carries.
        /* v74 (Seat 1 fix): freeze BEFORE the records stamp, so
           the re-registration record carries the shown total. */
        scanTimerStop('u');
        setSurfacePill('u', 'Ready');
        Sync.noteProfile(updated);
        Sync.noteScan({ kind: 're-register', profileName: person.name, biomId: person.id, hand: hand, result: 'Owner Re-registration' });
        recoveryPersonId = null;
        recoveryVia = null;
        reregPerson = null;
        topupBusy = false; palmScanBusy = false;
        $('topCapture').disabled = false;
        $('topMsg').innerHTML = '<div class="success">Palm re-registered for ' + esc(person.name) + ': ' + codes.length + ' new template' + (codes.length === 1 ? '' : 's') + ' banked from two guided captures (natural distance, then a little farther back)' +
          (bank ? ', with ' + bank.embeddings.length + ' PalmNet embedding' + (bank.embeddings.length === 1 ? '' : 's') : ' (PalmNet embeddings were not banked — the Registry will offer a Neural Scan)') +
          (hand ? '. ' + (hand === 'left' ? 'Left' : 'Right') + ' palm recorded — the other hand will not match this profile.' : '. The hand could not be determined from these captures.') +
          ' Biom ID, wallet, balance, statement, linked accounts, limits and points are untouched. From the next time you open it, your palm opens your wallet (Palm Scan to Enter) and is asked again when money moves.</div>';
        Snd.chime();
        Snd.speak('Palm re-registered');
      });
    }).catch(function (e) {
      reregFail('<div class="error">Re-registration could not be saved: ' + esc(e && e.message ? e.message : e) + ' Nothing was changed.</div>');
    });
  }
  function wireRereg() {
    var panel = $('topRereg'), input = $('topReregInput'),
      confirmBtn = $('topReregConfirm'), cancelBtn = $('topReregCancel');
    if (!panel || !input || !confirmBtn || !cancelBtn) return;
    input.addEventListener('input', function () {
      confirmBtn.disabled = input.value.trim() !== 'REPLACE';
    });
    cancelBtn.addEventListener('click', function () {
      panel.classList.add('hidden');
      input.value = '';
      confirmBtn.disabled = true;
    });
    confirmBtn.addEventListener('click', function () {
      if (input.value.trim() !== 'REPLACE') return;
      confirmBtn.disabled = true;
      runReRegistration();
    });
  }
  wireRereg();

  $('topStart').addEventListener('click', function () { startTopupCamera(); });
  /* v96: the capture button drives the guided session on the
     angles surface (Strengthen / Add Angles); Neural Scan keeps
     the direct single-burst behaviour it always had. */
  $('topCapture').addEventListener('click', function () {
    if (topupMode === 'angles' && topupPersonId) {
      if (!guided.active) guidedStart(topupPersonId);
      else guidedCaptureStep();
      return;
    }
    runTopupCapture();
  });
  document.querySelectorAll('[data-cov-step]').forEach(function (tile) {
    tile.addEventListener('click', function () {
      if (topupPersonId) guidedStart(topupPersonId, tile.dataset.covStep);
    });
  });
  if ($('guidedClose')) $('guidedClose').addEventListener('click', function () { guidedReset(); });
  $('topBack').addEventListener('click', function () { recoveryPersonId = null; recoveryVia = null; reregPerson = null; if ($('topRereg')) $('topRereg').classList.add('hidden'); go(FaceMode.isOwner() ? 'registry' : 'account'); });
  camRestarters.topup = function () { startTopupCamera(); };

  function renderFieldPanel() {
    if (!$('fieldStats')) return Promise.resolve();
    return DB.all('logs').then(function (logs) {
      var recs = logs.filter(function (l) { return l.kind === 'fieldtest'; });
      var st = B.fieldTestStats(recs);
      var fmt = function (v) { return v === null ? '—' : v + '%'; };
      $('fieldStats').innerHTML = '<b>Scans recorded:</b> ' + recs.length + ' of 200<br>' +
        '<b>Genuine Accept Rate (GAR):</b> ' + fmt(st.genuine.gar) + ' — ' + st.genuine.accepted + ' of ' + st.genuine.attempts + ' real-hand attempts verified<br>' +
        '<b>False Accept Rate (FAR):</b> ' + fmt(st.impostor.far) + ' — ' + st.impostor.falseAccepts + ' of ' + st.impostor.attempts + ' genuine attempts reached the threshold against another enrolled palm<br>' +
        '<b>Spoof Rejection Rate:</b> ' + fmt(st.spoof.rejectionRate) + ' — ' + st.spoof.rejected + ' of ' + st.spoof.attempts + ' photo / video attempts rejected';
    });
  }

  function renderLogs() {
    return Promise.all([DB.all('transactions'), DB.all('logs')]).then(function (r) {
      var txs = r[0].slice().sort(function (a, b) { return b.ts - a.ts; });
      var logs = r[1].filter(function (l) { return l.kind !== 'fieldtest'; }).sort(function (a, b) { return b.ts - a.ts; });
      var dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
      var todayTxs = txs.filter(function (t) { return t.ts >= dayStart.getTime(); });
      var todayTotal = todayTxs.reduce(function (s, t) { return s + Number(t.amount || 0); }, 0);
      $('dailySheet').innerHTML = '<b>Biom Pay transactions today:</b> ' + todayTxs.length + '<br><b>Total authorised today:</b> BDT ' + todayTotal.toLocaleString() + '<br><b>Status of all:</b> ' + esc(PAY_STATUS);
      /* v77: the DOM build is capped at the latest 200 rows per
         table. The full history stays in the device records (the
         field-test export and every flow read the store directly,
         never these rows) — what is capped is only the parse +
         layout cost of painting thousands of rows on navigation. */
      var LOG_DOM_CAP = 200;
      $('txBody').innerHTML = txs.slice(0, LOG_DOM_CAP).map(function (t) {
        return '<tr><td>' + esc(t.id) + '</td><td>' + esc(fmtTime(t.ts)) + '</td><td>' + esc(t.personName) + '</td><td>' + esc(t.provider) + '</td><td>' + esc(t.walletMasked) + '</td><td>' + esc(t.store) + '</td><td>BDT ' + Number(t.amount).toLocaleString() + '</td><td>' + esc(t.status) + '</td></tr>';
      }).join('') + (txs.length > LOG_DOM_CAP ? '<tr><td colspan="8" style="color:var(--muted)">Showing the latest ' + LOG_DOM_CAP + ' of ' + txs.length + ' transactions.</td></tr>' : '') || '<tr><td colspan="8" style="color:var(--muted)">No Biom Pay transactions yet.</td></tr>';
      $('logBody').innerHTML = logs.slice(0, LOG_DOM_CAP).map(function (l) {
        return '<tr><td>' + esc(fmtTime(l.ts)) + '</td><td>' + esc(l.personName) + '</td><td>' + esc(l.store) + '</td><td>' + esc(l.method) + '</td><td>' + esc(l.measured) + '</td><td><span class="badge ' + (l.result === 'Verified' ? 'ok' : 'bad') + '">' + esc(l.result) + '</span></td></tr>';
      }).join('') + (logs.length > LOG_DOM_CAP ? '<tr><td colspan="6" style="color:var(--muted)">Showing the latest ' + LOG_DOM_CAP + ' of ' + logs.length + ' verifications.</td></tr>' : '') || '<tr><td colspan="6" style="color:var(--muted)">No verifications yet.</td></tr>';
      return renderFieldPanel();
    });
  }

  /* v77: sheet/detail state classes + sheet keyboard basics.
     styles.css used to key the desktop sheet backdrop and the
     registry list–detail grid off body:has(...) / section:has(...)
     selectors, which the style engine re-tests against the whole
     subtree on EVERY DOM mutation — every render, every hidden
     toggle, every scan-indicator class change. The same visual
     states are now carried by two explicit classes maintained
     here from the elements' own class changes (one observer,
     microtask-batched, no per-mutation style invalidation):
     body.sheet-open while any wallet sheet or the scan card is
     visible on the wallet page, and #page-registry.detail-open
     while the registry detail panel is visible.
     The same block gives the sheets their dialog basics: when a
     sheet opens, focus moves to its first control; Escape closes
     the open sheet through its own Back/Cancel control (so the
     flow's own close logic runs, unchanged); when it closes,
     focus returns to whatever held it before. */
  (function () {
    var SHEETS = [
      { id: 'walletAdd', closeId: 'wAddBack' },
      { id: 'walletPay', closeId: 'wPayBack' },
      { id: 'walletScanCard', closeId: 'wScanCancel' }
    ];
    var wasOpen = {};
    var returnFocusTo = null;
    function sheetOpen(sh) {
      var el = $(sh.id);
      return !!(el && !el.classList.contains('hidden'));
    }
    function syncSheetClasses() {
      var wallet = $('page-wallet');
      var anyOpen = false;
      SHEETS.forEach(function (sh) { if (sheetOpen(sh)) anyOpen = true; });
      document.body.classList.toggle('sheet-open', !!(anyOpen && wallet && wallet.classList.contains('active')));
      var det = $('registryDetail'), reg = $('page-registry');
      if (reg) reg.classList.toggle('detail-open', !!(det && !det.classList.contains('hidden')));
      SHEETS.forEach(function (sh) {
        var open = sheetOpen(sh);
        if (open && !wasOpen[sh.id]) {
          returnFocusTo = document.activeElement;
          var el = $(sh.id);
          var first = el && el.querySelector('button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]');
          if (first) setTimeout(function () { try { first.focus(); } catch (e) {} }, 30);
        } else if (!open && wasOpen[sh.id]) {
          if (returnFocusTo && document.contains(returnFocusTo)) { try { returnFocusTo.focus(); } catch (e) {} }
          returnFocusTo = null;
        }
        wasOpen[sh.id] = open;
      });
    }
    var mo = new MutationObserver(syncSheetClasses);
    SHEETS.forEach(function (sh) { var el = $(sh.id); if (el) mo.observe(el, { attributes: true, attributeFilter: ['class'] }); });
    ['registryDetail', 'page-wallet'].forEach(function (id) { var el = $(id); if (el) mo.observe(el, { attributes: true, attributeFilter: ['class'] }); });
    document.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Escape') return;
      for (var i = 0; i < SHEETS.length; i++) {
        if (sheetOpen(SHEETS[i])) {
          var btn = $(SHEETS[i].closeId);
          if (btn) { btn.click(); ev.preventDefault(); }
          return;
        }
      }
    });
    syncSheetClasses();
  })();

  $('fieldExportBtn').addEventListener('click', function () {
    DB.all('logs').then(function (logs) {
      var recs = logs.filter(function (l) { return l.kind === 'fieldtest'; }).sort(function (a, b) { return a.ts - b.ts; });
      var blob = new Blob([B.fieldTestCsv(recs)], { type: 'text/csv' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'tsg-biom-field-test.csv';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 400);
      toast(recs.length ? 'Field test CSV exported — ' + recs.length + ' scans.' : 'No field-test scans recorded yet; the CSV holds only its header.');
    });
  });
  $('fieldModeToggle').addEventListener('change', function () { setFieldMode(this.checked); toast(this.checked ? 'Field Test Mode ON — terminal palm scans are being recorded for the gate.' : 'Field Test Mode OFF.'); });
  $('fieldModeToggle2').addEventListener('change', function () { setFieldMode(this.checked); toast(this.checked ? 'Field Test Mode ON — terminal palm scans are being recorded for the gate.' : 'Field Test Mode OFF.'); });
  if ($('fieldExhaustiveToggle')) $('fieldExhaustiveToggle').addEventListener('change', function () { setFieldExhaustive(this.checked); toast(this.checked ? 'Exhaustive shift logging ON — every scan evaluates all five shifts and logs them.' : 'Exhaustive shift logging OFF.'); });
  if ($('fieldExhaustiveToggle2')) $('fieldExhaustiveToggle2').addEventListener('change', function () { setFieldExhaustive(this.checked); toast(this.checked ? 'Exhaustive shift logging ON — every scan evaluates all five shifts and logs them.' : 'Exhaustive shift logging OFF.'); });
  setFieldExhaustive(fieldExhaustiveOn());

  /* ---------------- Delete All Data (v46) -------------------------------
     The device owner's own erase, ordered by the Chairman
     (2026-11-23 21:40) so he can clear an old registry and
     re-register cleanly. Deliberate by construction: the button
     only OPENS the confirmation; the wipe runs only after the
     owner types DELETE and taps the distinct "Delete everything"
     button. The counts in the confirmation come from the live
     store, so what will be deleted is stated, not implied. On
     completion both backends are empty (DB.clearAll), the data
     version stamps are set to the current version (the post-wipe
     store is a valid empty store AT this version, so no migration
     runs against it), a plain confirmation is shown, and the app
     reloads into its clean first-run state. */
  function loadSnapshot() {
    return Promise.all(B.BIOM_DATA_STORES.map(function (s) { return DB.all(s); })).then(function (rows) {
      var snap = {};
      B.BIOM_DATA_STORES.forEach(function (s, i) { snap[s] = rows[i]; });
      return snap;
    });
  }
  /* PROFILE-DELETE-BEGIN — v69: ONE customer deletes their
     own profile (the customer Settings "Delete my data"). The
     order of operations is the Delete All Data order, scoped
     to one person: (1) if the profile carries a palm bank and
     sync is active, its tombstone is queued and a flush is
     attempted FIRST — the vault drops the bank's templates and
     keeps only the deletion marker (v62 semantics, D7
     retention unchanged); (2) only then is anything erased
     locally: the person row (palm bank + wallet live in it),
     the profile's Inbox meta, its strengthen-offer flag, and
     the transactions that profile authored. A tombstone that
     could not be delivered stays in the persisted outbox and
     completes on the next successful sync — the outcome says
     which of the three server states happened, exactly as the
     wipe reports it. Other profiles are never read for
     writing and never touched. Pure factory over deps: the
     suite drives the exact shipped logic against fakes and
     pins the tombstone-before-erase order. */
  function createProfileDeletion(deps) {
    function isBanked(person) {
      return !!(person && person.palmProfile && (
        (Array.isArray(person.palmProfile.codes) && person.palmProfile.codes.length) ||
        (person.palmProfile.neural && Array.isArray(person.palmProfile.neural.embeddings) && person.palmProfile.neural.embeddings.length) ||
        (Array.isArray(person.palmProfile.legacyCodes) && person.palmProfile.legacyCodes.length)));
    }
    function deleteProfile(personId) {
      return deps.getPerson(personId).then(function (person) {
        if (!person) return { deleted: false, reason: 'not-found' };
        var banked = isBanked(person) ? [person] : [];
        var syncActive = !!deps.syncActive();
        /* v73 (Seat 1 F2): FIRST purge any queued non-scan
           outbox items for this Biom ID, in EVERY branch. A
           profile upsert queued while sync was on (e.g. the
           server unreachable) must not survive a sync-off
           delete: when sync later returned, the flush would
           POST the deleted bank back to the server and no
           tombstone would ever correct it. The purge runs
           BEFORE the tombstone branch below, so the tombstone
           queued there is never purged by it. */
        var stage = deps.purgeProfile ? deps.purgeProfile(personId) : Promise.resolve();
        if (syncActive && banked.length) {
          stage = stage.then(function () { return deps.queueTombstones(banked); }).then(function () { return deps.flush(); });
        }
        return stage.then(function () {
          var pending = (syncActive && banked.length) ? deps.pendingTombstones(personId) : [];
          return deps.erase(personId).then(function (erased) {
            return {
              deleted: true, erased: erased,
              server: !banked.length ? 'none' : !syncActive ? 'inactive' : pending.length ? 'pending' : 'tombstoned'
            };
          });
        });
      });
    }
    return { deleteProfile: deleteProfile, isBanked: isBanked };
  }
  /* PROFILE-DELETE-END */
  var ProfileDeletion = createProfileDeletion({
    getPerson: function (personId) {
      return DB.all('people').then(function (people) {
        return people.find(function (p) { return p.id === personId; }) || null;
      });
    },
    syncActive: function () { var st = Sync.state(); return !!(st.on && st.configured); },
    queueTombstones: function (people) { return Sync.queueTombstones(people); },
    purgeProfile: function (personId) { return Sync.purgeProfile(personId); },
    flush: function () { return Sync.flush(); },
    pendingTombstones: function (personId) {
      return Sync.pendingItems().filter(function (it) {
        return it.type === 'tombstone' && it.record && it.record.biomId === personId;
      });
    },
    erase: function (personId) {
      return DB.remove('people', personId)
        .then(function () { return DB.remove('meta', 'inbox:' + personId); })
        .then(function () { return DB.remove('meta', 'strengthenOffered:' + personId); })
        .then(function () { return DB.all('transactions'); })
        .then(function (txs) {
          var mine = (txs || []).filter(function (t) { return t && t.personId === personId; });
          return mine.reduce(function (chain, t) {
            return chain.then(function () { return DB.remove('transactions', t.id); });
          }, Promise.resolve()).then(function () { return { transactions: mine.length }; });
        });
    }
  });

  /* v69: the Settings wiring for Delete my data — the same
     confirmation strength as the owner's wipe: the row only
     OPENS the panel; deletion runs only after the customer
     types DELETE and taps the distinct confirm button. The
     counts come from the live record, so what will be deleted
     is stated, not implied. */
  function wireProfileDelete() {
    var row = $('setDeleteRow');
    if (!row) return;
    var panel = $('delConfirm'), input = $('delConfirmInput'),
      confirmBtn = $('delConfirmBtn'), cancelBtn = $('delCancelBtn'), msg = $('delMsg');
    var targetId = null;
    function closePanel() {
      panel.classList.add('hidden');
      row.disabled = false;
      input.value = '';
      confirmBtn.disabled = true;
      targetId = null;
    }
    row.addEventListener('click', function () {
      msg.innerHTML = '';
      loadWalletPeople().then(function (people) {
        var entry = resolveWalletEntry(people);
        if (entry) walletSessionId = entry.id;
        var me = walletSessionPerson();
        if (!me) { msg.innerHTML = '<div class="error">No account is open — open your wallet first.</div>'; return; }
        targetId = me.id;
        var w = B.walletEnsurePerson(me).wallet;
        $('delCounts').textContent = 'This deletes ' + me.name + '\'s palm registration and wallet on this device' +
          ' (balance ' + fmtBDT(w.balance) + ', with its statement and linked accounts), this account\'s Inbox history,' +
          ' and marks the palm bank deleted in the TSG Biom vault by tombstone.';
        panel.classList.remove('hidden');
        row.disabled = true;
        input.value = '';
        confirmBtn.disabled = true;
        input.focus();
      });
    });
    input.addEventListener('input', function () {
      confirmBtn.disabled = input.value.trim() !== 'DELETE';
    });
    cancelBtn.addEventListener('click', closePanel);
    confirmBtn.addEventListener('click', function () {
      if (input.value.trim() !== 'DELETE' || !targetId) return;
      var personId = targetId;
      confirmBtn.disabled = true;
      cancelBtn.disabled = true;
      ProfileDeletion.deleteProfile(personId).then(function (outcome) {
        if (!outcome.deleted) throw new Error('not-found');
        /* v100 (Chairman's interim ruling, 2026-11-30 01:25):
           the server removal gets the same guarantee the Reset
           carries. A confirmed tombstone clears any stale
           pending entry for this ID; an unconfirmed one
           ('pending') is ALSO captured into the pending-delete
           record, so the removal survives even a later device
           reset wiping the sync outbox, and completes itself
           via the purge route. The 'inactive' branch (sync off
           by the user's own choice) keeps its existing honest
           behaviour — nothing is sent behind a sync-off
           setting, and the copy below says exactly that. */
        if (outcome.server === 'tombstoned') PendingDeletes.remove(personId);
        else if (outcome.server === 'pending') {
          DB.getMeta('syncVersions', {}).then(function (versions) { PendingDeletes.add([personId], versions || {}); }).catch(function () {});
        }
        var serverLine = outcome.server === 'tombstoned'
          ? 'The palm bank synced to your TSG Biom server has been marked deleted there too.'
          : outcome.server === 'pending'
            ? 'Removal from your TSG Biom server could not be confirmed just now — the deletion request is kept and completes on the next sync.'
            : outcome.server === 'inactive'
              ? 'Copies already synced to your TSG Biom server are not erased by this deletion — Scan Sync was off, so no server removal was sent.'
              : 'This account had no palm bank, so there was nothing to remove from the server.';
        closePanel();
        cancelBtn.disabled = false;
        /* The session ends with the account: clear the open
           wallet, drop the cached people list, clear the role
           and return to the role choice — from there, Customer
           leads to a fresh registration, exactly the post-wipe
           first-run shape scoped to one account. */
        walletSessionId = null;
        walletPeopleCache = [];
        RoleMode.clear();
        applyRoleChrome();
        msg.innerHTML = '<div class="success">Your data is deleted — this account\'s palm registration, wallet and Inbox history are gone from this device. ' + serverLine + '</div>';
        toast('Your data is deleted.');
        setTimeout(function () { go('role'); }, 1200);
      }).catch(function () {
        msg.innerHTML = '<div class="error">Delete failed — nothing was erased. Your data is unchanged; please try again.</div>';
        confirmBtn.disabled = false;
        cancelBtn.disabled = false;
      });
    });
  }
  wireProfileDelete();

  /* v72: the Settings wiring for the Biom Pay wallet link.
     Until v72, profile.walletProvider / walletNumber could
     only be set in the enrolment details form, so an existing
     profile could never link one and Wallet Pay refused it
     ("your profile has no linked bKash / Nagad wallet") — the
     v71 bKash sandbox rail could never engage for it. The row
     opens an inline panel in the Delete-panel pattern; Save
     and Unlink run through the B.walletSetPayWallet /
     B.walletClearPayWallet store rules (enrolment's validation)
     and persist through the EXISTING profile-mutation path —
     the same one enrolment's finishEnrollment and every
     post-enrolment mutation (top-up, re-register) use:
     DB.put('people', person), then Sync.noteProfile(person),
     then loadWalletPeople() refreshes the cached people list
     so walletSessionPerson() and the Pay flow's fresh reads
     see the link immediately. The mutation is written and
     noted through that identical DB.put → Sync.noteProfile
     path enrolment uses; the sealed vault bank record
     (B.syncProfileRecord, the v62 protocol) carries the
     biometric bank and the walletLink agreement field —
     walletProvider / walletNumber are profile fields that,
     exactly as when set at enrolment, live on the device
     profile and are not part of that bank record. Only the
     signed-in customer's own profile (walletSessionPerson)
     is editable, and the panel captures that profile's id
     when it opens and re-verifies it at Save / Unlink.
     A refused Save writes NOTHING. */
  function payWalletRowText(me) {
    if (!me || !me.walletProvider) return 'Not linked';
    return me.walletProvider + ' ' + B.maskWalletNumber(me.walletNumber);
  }
  /* v72 (Seat 1 F1): the pay-wallet panel reset — a module-scope
     helper so renderSettings() can call it on every Settings
     render. It hides the panel, re-enables the row, and clears
     the FULL wallet number the panel holds and any message, so
     no stale panel from a previous profile survives an account
     switch, a log out, or plain navigation to Settings. */
  function resetPayWalletPanel() {
    var panel = $('payWalletPanel'), row = $('setPayWalletRow'),
      numberInput = $('payWalletNumber'), msg = $('payWalletMsg');
    if (panel) panel.classList.add('hidden');
    if (row) row.disabled = false;
    if (numberInput) numberInput.value = '';
    if (msg) msg.innerHTML = '';
  }
  function wirePayWalletLink() {
    var row = $('setPayWalletRow');
    if (!row) return;
    var panel = $('payWalletPanel'), providerSel = $('payWalletProvider'), numberInput = $('payWalletNumber'),
      saveBtn = $('payWalletSaveBtn'), unlinkBtn = $('payWalletUnlinkBtn'), cancelBtn = $('payWalletCancelBtn'),
      msg = $('payWalletMsg');
    /* v72 (Seat 2 F2): the id of the profile this panel was
       opened for, captured when the panel opens (the
       wireProfileDelete targetId pattern) and re-verified at
       Save / Unlink — the session could have moved to another
       profile while the panel sat open. */
    var panelTargetId = null;
    function closePanel() {
      resetPayWalletPanel();
      saveBtn.disabled = false;
      unlinkBtn.disabled = false;
      cancelBtn.disabled = false;
      panelTargetId = null;
    }
    function panelTargetMismatch() {
      var me = walletSessionPerson();
      return !panelTargetId || !me || me.id !== panelTargetId;
    }
    function refusePanelTargetMismatch() {
      closePanel();
      msg.innerHTML = '<div class="error">This panel was opened for a different account — close it and try again.</div>';
    }
    function persist(res, doneText) {
      /* v72 (Seat 1 F2): the panel's buttons are disabled while
         the write is in flight (the Delete panel precedent) and
         re-enabled if it fails; success closes the panel. */
      saveBtn.disabled = true;
      unlinkBtn.disabled = true;
      cancelBtn.disabled = true;
      return DB.put('people', res.person).then(function () {
        Sync.noteProfile(res.person);
        /* v72 (Seat 2 F4): the write has landed — the save has
           SUCCEEDED from here, whatever the cache refresh below
           does. Commit the success UI first (the row is painted
           from the saved row itself), then refresh the cached
           people list inside its own catch. */
        closePanel();
        $('setPayWalletVal').textContent = payWalletRowText(res.person);
        msg.innerHTML = '<div class="success">' + doneText + '</div>';
        return loadWalletPeople().then(function () {
          $('setPayWalletVal').textContent = payWalletRowText(walletSessionPerson());
        }).catch(function () {
          /* The link is saved on this device; only the cached
             people refresh failed, so the row is refreshed on
             the next render instead — a landed save is never
             reported as a failed one. */
        });
      }).catch(function (e) {
        saveBtn.disabled = false;
        unlinkBtn.disabled = false;
        cancelBtn.disabled = false;
        msg.innerHTML = '<div class="error">Could not save the wallet on this device: ' + esc(e.message || e) + '</div>';
      });
    }
    row.addEventListener('click', function () {
      msg.innerHTML = '';
      loadWalletPeople().then(function (people) {
        var entry = resolveWalletEntry(people);
        if (entry) walletSessionId = entry.id;
        var me = walletSessionPerson();
        if (!me) { msg.innerHTML = '<div class="error">No account is open — open your wallet first.</div>'; return; }
        panelTargetId = me.id;
        providerSel.value = me.walletProvider || '';
        numberInput.value = me.walletNumber || '';
        unlinkBtn.classList.toggle('hidden', !me.walletProvider);
        panel.classList.remove('hidden');
        row.disabled = true;
        numberInput.focus();
      });
    });
    cancelBtn.addEventListener('click', closePanel);
    saveBtn.addEventListener('click', function () {
      if (panelTargetMismatch()) { refusePanelTargetMismatch(); return; }
      var me = walletSessionPerson();
      if (!me) return;
      var res = B.walletSetPayWallet(me, providerSel.value, numberInput.value);
      if (!res.ok) { msg.innerHTML = '<div class="error">' + esc(res.error) + '</div>'; return; }
      persist(res, 'Biom Pay wallet linked: ' + esc(res.person.walletProvider) + ' ' + esc(B.maskWalletNumber(res.person.walletNumber)) + '. Wallet Pay can now pay from this wallet.');
    });
    unlinkBtn.addEventListener('click', function () {
      if (panelTargetMismatch()) { refusePanelTargetMismatch(); return; }
      var me = walletSessionPerson();
      if (!me || !me.walletProvider) return;
      var res = B.walletClearPayWallet(me);
      if (!res.ok) { msg.innerHTML = '<div class="error">' + esc(res.error) + '</div>'; return; }
      persist(res, 'Biom Pay wallet unlinked. Wallet Pay will refuse payments until a wallet is linked again.');
    });
  }
  wirePayWalletLink();

  /* v116 (RESET EPOCH — the Chairman's master-reset
     propagation, 2026-12-01): the engine calls this (via the
     onEpochReset dep) the moment any server contact reports
     an epoch newer than this device's while it holds local
     data. The server side of that world is already gone —
     profiles, banks, scans, credentials — so the device
     completes the reset locally: EVERY local BIOM store is
     wiped (people, transactions, logs, and every sync meta
     row — outbox, versions, tombstones, blocked set, pending
     deletes), the sync credential prefs are cleared (the
     credential is dead server-side; the fresh registration
     flow bootstraps a new one from the shared key), the new
     epoch is adopted into the fresh store so the wipe fires
     exactly once, and the app reloads into the first-run
     flow. The vault key survives, exactly as in every other
     wipe: it is not biometric data and a saved recovery
     sheet stays valid. Silent by design — no customer ever
     sees sync machinery (the automatic-sync rule); in
     development this is the expected fresh start after a
     dashboard master reset. */
  var serverResetWiping = false;
  function applyServerReset(epoch) {
    if (serverResetWiping) return;
    serverResetWiping = true;
    try { localStorage.removeItem('biomPendingDeletesV1'); } catch (e) {}
    ['biomSyncEndpoint', 'biomSyncDeviceKey', 'biomSyncLabel', 'biomSyncOn', 'biomSyncDeviceId', 'biomSyncDeviceSecret', 'biomSyncSeq'].forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
    DB.clearAll().then(function () {
      Sync.reset();
      Sync.adoptEpoch(epoch);
      try { localStorage.setItem(DV_KEY, APP_DATA_VERSION); } catch (e) {}
      try { localStorage.setItem(DBV_KEY, APP_DATA_VERSION); } catch (e) {}
      location.reload();
    }).catch(function () { location.reload(); });
  }
  function wireWipeData() {
    var btn = $('wipeDataBtn');
    if (!btn) return;
    var panel = $('wipeConfirm'), input = $('wipeConfirmInput'),
      confirmBtn = $('wipeConfirmBtn'), cancelBtn = $('wipeCancelBtn'), msg = $('wipeMsg');
    function closePanel() {
      panel.classList.add('hidden');
      btn.disabled = false;
      input.value = '';
      confirmBtn.disabled = true;
    }
    btn.addEventListener('click', function () {
      msg.innerHTML = '';
      loadSnapshot().then(function (snap) {
        var removed = B.wipeBiomData(snap).removed;
        $('wipeCounts').textContent = 'Currently stored on this device: ' +
          removed.people + (removed.people === 1 ? ' registered person' : ' registered people') +
          ' (with their palm templates, wallets, balances, statements and linked accounts), ' +
          removed.transactions + (removed.transactions === 1 ? ' transaction' : ' transactions') + ' and ' +
          removed.logs + (removed.logs === 1 ? ' log entry' : ' log entries') + '.';
        panel.classList.remove('hidden');
        btn.disabled = true;
        input.value = '';
        confirmBtn.disabled = true;
        input.focus();
      });
    });
    input.addEventListener('input', function () {
      confirmBtn.disabled = input.value.trim() !== 'DELETE';
    });
    cancelBtn.addEventListener('click', closePanel);
    confirmBtn.addEventListener('click', function () {
      if (input.value.trim() !== 'DELETE') return;
      confirmBtn.disabled = true;
      cancelBtn.disabled = true;
      /* v61: the vault key SURVIVES Delete All Data on purpose —
         the key is not biometric data (it lives in its own store,
         untouched by clearAll), and keeping it means banks
         re-enrolled after a wipe seal under the same vault and a
         saved recovery sheet stays valid. */
      loadSnapshot().then(function (snap) {
        var wiped = B.wipeBiomData(snap);
        /* v62 (B7): the wipe is now true for the WHOLE system.
           Before anything is erased locally, every person with a
           palm bank gets a tombstone queued and a flush is
           attempted: the server drops the bank's templates and
           keeps only the deletion marker, and other devices
           remove their copies when they next pull. Tombstones
           that cannot be delivered (offline, server down) are
           captured from the queue and re-saved after clearAll,
           with the sync settings KEPT, so the removal completes
           on the next successful sync — the result copy below
           says exactly which of the three outcomes happened. No
           delete-all scan record is sent (there is none — the
           tombstones are profile writes, not scan records). */
        var banked = snap.people.filter(function (p) {
          return p && p.palmProfile && (
            (Array.isArray(p.palmProfile.codes) && p.palmProfile.codes.length) ||
            (p.palmProfile.neural && Array.isArray(p.palmProfile.neural.embeddings) && p.palmProfile.neural.embeddings.length) ||
            (Array.isArray(p.palmProfile.legacyCodes) && p.palmProfile.legacyCodes.length));
        });
        var st = Sync.state();
        var syncActive = !!(st.on && st.configured);
        var versionsBefore = null;
        var stage = Promise.resolve();
        if (syncActive) {
          stage = DB.getMeta('syncVersions', {}).then(function (v) { versionsBefore = v; })
            .then(function () { return Sync.queueTombstones(banked); })
            .then(function () { return Sync.flush(); });
        }
        return stage.then(function () {
          var pendingTombstones = syncActive ? Sync.pendingItems().filter(function (it) { return it.type === 'tombstone'; }) : [];
          return DB.clearAll().then(function () {
            if (pendingTombstones.length) {
              return DB.setMeta('syncOutbox', pendingTombstones)
                .then(function () { return DB.setMeta('syncVersions', versionsBefore || {}); })
                .then(function () { return { wiped: wiped, server: 'pending' }; });
            }
            return { wiped: wiped, server: syncActive && banked.length ? 'tombstoned' : 'inactive' };
          });
        });
      }).then(function (outcome) {
        var wiped = outcome.wiped;
        if (outcome.server === 'pending') {
          /* The sync prefs are KEPT on purpose: the tombstones
             still queued in the outbox are the only record that
             the server copies must be deleted, and they send on
             the next boot's flush. */
        } else {
          // v56: the wipe also clears the Scan Sync prefs and the
          // in-memory outbox (the persisted outbox is a meta row,
          // already erased by clearAll above). v62 extends the
          // pref list with this device's own credential + sequence.
          ['biomSyncEndpoint', 'biomSyncDeviceKey', 'biomSyncLabel', 'biomSyncOn', 'biomSyncDeviceId', 'biomSyncDeviceSecret', 'biomSyncSeq'].forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
          Sync.reset();
        }
        try { localStorage.setItem(DV_KEY, APP_DATA_VERSION); } catch (e) {}
        try { localStorage.setItem(DBV_KEY, APP_DATA_VERSION); } catch (e) {}
        closePanel();
        cancelBtn.disabled = false;
        var serverLine = outcome.server === 'tombstoned'
          ? 'The palm banks that were synced to your TSG Biom server have been marked deleted there too.'
          : outcome.server === 'pending'
            ? 'Removal from your TSG Biom server could not be confirmed just now — the deletion requests are kept and complete on the next sync.'
            : 'Copies already synced to your TSG Biom server are not erased by this wipe — Scan Sync was off, so no server removal was sent.';
        msg.innerHTML = '<div class="success">All data deleted — ' + wiped.removedTotal +
          (wiped.removedTotal === 1 ? ' stored record' : ' stored records') +
          ' removed. This device now holds an empty registry. ' + serverLine + ' Reloading…</div>';
        toast('All data deleted. The app is empty.');
        setTimeout(function () { location.reload(); }, 1500);
      }).catch(function () {
        msg.innerHTML = '<div class="error">Delete failed — nothing was erased. Your data is unchanged; please try again.</div>';
        confirmBtn.disabled = false;
        cancelBtn.disabled = false;
      });
    });
  }
  /* v97 (Chairman's order, 2026-11-29): Reset this device — the
     fresh start reachable with no wallet open. The two existing
     erases cannot serve a locked-out user: Delete my data (v69)
     needs an open wallet session, and Delete All Data is
     owner-only.
     v100 (Chairman's interim ruling, 2026-11-30 01:25 — this
     OVERRIDES the v97 local-only spec "for the time being"):
     the reset is no longer local-only. BEFORE the local wipe,
     the authenticated server purge goes out for every profile
     stored on this device (POST /api/profiles/purge, full
     removal — see PendingDeletes). A bounded converge pass is
     attempted; whatever cannot be confirmed stays in the
     pending-delete record, which survives the wipe and fires
     automatically on the next boot/reconnect until a 200
     confirms removal.
     Only then does the local wipe run — unchanged: this
     device's stores and sync prefs cleared, reload into the
     first-run flow. A reset still can never launder a block:
     the IP-block registry is server-side and is not the ID's
     details (his ruling), and a fresh registration from a
     blocked IP is refused there (v79). The vault key survives,
     exactly as in the v61 wipe: it is not biometric data, and
     a saved recovery sheet stays valid. */
  function wireResetDevice() {
    var btn = $('resetDeviceBtn');
    if (!btn) return;
    var panel = $('resetConfirm'), input = $('resetConfirmInput'),
      confirmBtn = $('resetConfirmBtn'), cancelBtn = $('resetCancelBtn'), msg = $('resetMsg');
    function closePanel() {
      panel.classList.add('hidden');
      btn.disabled = false;
      input.value = '';
      confirmBtn.disabled = true;
    }
    btn.addEventListener('click', function () {
      msg.innerHTML = '';
      loadSnapshot().then(function (snap) {
        var removed = B.wipeBiomData(snap).removed;
        $('resetCounts').textContent = 'Currently stored on this device: ' +
          removed.people + (removed.people === 1 ? ' registered person' : ' registered people') +
          ', ' + removed.transactions + (removed.transactions === 1 ? ' transaction' : ' transactions') +
          ' and ' + removed.logs + (removed.logs === 1 ? ' log entry' : ' log entries') + '.';
        panel.classList.remove('hidden');
        btn.disabled = true;
        input.value = '';
        confirmBtn.disabled = true;
        input.focus();
      });
    });
    input.addEventListener('input', function () {
      confirmBtn.disabled = input.value.trim() !== 'DELETE';
    });
    cancelBtn.addEventListener('click', closePanel);
    confirmBtn.addEventListener('click', function () {
      if (input.value.trim() !== 'DELETE') return;
      confirmBtn.disabled = true;
      cancelBtn.disabled = true;
      msg.innerHTML = '<div class="notice">Removing the server copies first…</div>';
      /* v100: the server half runs BEFORE the local wipe (see
         the ruling note above): every stored profile's Biom ID
         is captured into the pending-delete record FIRST —
         with its last known server version and the credential
         that signs for it, BEFORE the prefs below are removed —
         then a bounded converge pass fires the purge
         (POST /api/profiles/purge) at once. Whatever the pass
         cannot confirm (offline, rate-limited) simply stays in
         the record and completes itself on the next
         boot/reconnect; a blocked profile's refusal is
         remembered and stated honestly in the result below —
         the local wipe proceeds regardless, but server removal
         is never claimed for it. The local wipe never waits on
         the network beyond the bounded attempt. */
      var resetBlockedIds = [];
      loadSnapshot().then(function (snap) {
        var people = (snap && snap.people) || [];
        var ids = people.map(function (p) { return p && p.id; }).filter(Boolean);
        if (!ids.length) return;
        return DB.getMeta('syncVersions', {}).catch(function () { return {}; }).then(function (versions) {
          PendingDeletes.add(ids, versions || {});
          return Promise.race([PendingDeletes.flush({ converge: true }), new Promise(function (res) { setTimeout(res, 12000); })]);
        }).then(function () {
          resetBlockedIds = PendingDeletes.lastBlocked();
        }).catch(function () {});
      }).then(function () { return DB.clearAll(); }).then(function () {
        /* The local half of the v46 wipe: the same sync prefs
           list, the engine reset, the version stamps. The
           pending-delete record's key is deliberately NOT in
           this list — it survives so the server removal can
           complete itself on the next boot/reconnect. */
        ['biomSyncEndpoint', 'biomSyncDeviceKey', 'biomSyncLabel', 'biomSyncOn', 'biomSyncDeviceId', 'biomSyncDeviceSecret', 'biomSyncSeq'].forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
        try { Sync.reset(); } catch (e) {}
        try { localStorage.setItem(DV_KEY, APP_DATA_VERSION); } catch (e) {}
        try { localStorage.setItem(DBV_KEY, APP_DATA_VERSION); } catch (e) {}
        closePanel();
        cancelBtn.disabled = false;
        /* v100: a blocked profile's server removal is refused
           while its block stands (purge contract) — the result
           says so plainly instead of implying a full server
           removal; the pending record keeps the removal and
           completes it if the block is lifted. */
        msg.innerHTML = resetBlockedIds.length
          ? '<div class="success">This device has been reset — it now holds no accounts. One blocked account\'s server copy could not be removed: the server refuses removal while its block stands, so that removal stays pending and completes if the block is lifted. Reloading…</div>'
          : '<div class="success">This device has been reset — it now holds no accounts. Reloading…</div>';
        toast('Device reset. The app is empty.');
        setTimeout(function () { location.reload(); }, 1500);
      }).catch(function () {
        msg.innerHTML = '<div class="error">Reset failed — nothing was cleared. Your data is unchanged; please try again.</div>';
        confirmBtn.disabled = false;
        cancelBtn.disabled = false;
      });
    });
  }
  wireWipeData();
  wireResetDevice();
  wireSyncSettings();
  /* v88 (Phase 4): reconnect + return triggers — regaining
     connectivity or coming back to the app flushes the outbox
     immediately, so a record created offline (or whose attempt
     failed) gets its next attempt from the event itself, not
     from the next scan, the next boot or a manual tap. */
  window.addEventListener('online', function () { PendingDeletes.flush(); Sync.onOnline(); renderSyncStatus(); }); // v100: pending purges retry on reconnect, ahead of the outbox
  window.addEventListener('offline', function () { renderSyncStatus(); });
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) {
      PendingDeletes.flush(); Sync.onVisible(); renderSyncStatus();
      /* v101 (entry-speed warm coverage): returning to the app
         on a scan surface re-kicks the pipeline warm-up — the
         singleton start is idempotent, so a warm pipeline costs
         nothing and a cooled one (browser reclaimed the WASM
         while backgrounded) starts recovering before the user
         taps Scan, not after. */
      try {
        var activePage = document.querySelector('section.page.active');
        if (activePage && (activePage.id === 'page-wallet' || activePage.id === 'page-terminal' || activePage.id === 'page-enroll' || activePage.id === 'page-topup')) Pipeline.enterScanView();
      } catch (e) {}
    } // v100: and on return to the app
  });
  /* v116 (presence heartbeat): while the app is open and
     foregrounded, a lightweight authenticated ping about
     every 30 s tells the server this device is here — the
     dashboard's Online state and last-seen IP read it. The
     ping consumes no sequence and touches no outbox
     (Sync.presence). It fires when the app opens, on every
     foreground return, and best-effort when the app
     backgrounds or closes (a final ping, so the dashboard's
     last-seen time is the leaving time rather than the last
     interval tick). Silent by design — no customer ever sees
     presence machinery (the automatic-sync rule). */
  (function wirePresenceHeartbeat() {
    var timer = null;
    function ping() { try { Sync.presence(); } catch (e) {} }
    function start() {
      if (timer) return;
      ping();
      timer = setInterval(ping, 30000);
    }
    function stop() {
      if (timer) { clearInterval(timer); timer = null; }
      ping(); // best-effort leaving ping — never awaited
    }
    if (!document.hidden) start();
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) stop(); else start();
    });
    window.addEventListener('pagehide', function () { ping(); });
  })();
  /* v81: research-mode controls — the consent overlay's two
     answers and the standing Settings / More toggles all land
     in researchSetConsent, the one place the choice changes. */
  (function wireResearchControls() {
    var agree = $('researchAgreeBtn'), decline = $('researchDeclineBtn');
    if (agree) agree.addEventListener('click', function () {
      researchSetConsent(true);
      toast('Research mode on. Thank you — your scan photos will help improve the hand detector.');
    });
    if (decline) decline.addEventListener('click', function () {
      researchSetConsent(false);
      toast('Research mode off. No scan photos will be collected.');
    });
    ['researchConsentToggle', 'researchConsentToggle2'].forEach(function (id) {
      var t = $(id);
      if (t) t.addEventListener('change', function () {
        researchSetConsent(t.checked);
        toast(t.checked ? 'Research mode on.' : 'Research mode off. Collection stopped and queued photos on this device were deleted.');
      });
    });
  })();
  wireVault();

  /* INBOX-BEGIN — the v67 customer Inbox core: a pure factory
     over a tiny async store adapter, so the suite can drive the
     exact shipped logic against a fake store. An Inbox event is
     created ONLY by the money flows' success paths (Add Money,
     Send Money — for both the sender and the receiver — and
     Biom Pay from the wallet or the terminal); no failure path
     anywhere calls add(), so a failed action can never produce
     a notification. Events persist per profile with an unread
     flag and are capped, oldest dropped first. The titles are
     the approved design's: plain statements of what happened,
     with the demo-money truth carried in the detail line the
     caller supplies from the real record. */
  function createInbox(store) {
    var CAP = 60;
    var TITLES = {
      add: 'Add money successful',
      send: 'Send money successful',
      pay: 'Payment done',
      /* v71: the bKash sandbox rail gets its own title — a
         sandbox payment is never announced with the demo
         ledger's bare "Payment done". */
      bkash: 'bKash Sandbox payment — TEST MODE'
    };
    function event(kind, opts) {
      opts = opts || {};
      if (kind === 'receive') {
        return {
          kind: 'receive', ts: opts.ts || Date.now(),
          title: 'You received money from ' + (opts.counterpartyName || 'another wallet'),
          detail: opts.detail || '', amount: typeof opts.amount === 'number' ? opts.amount : null,
          balanceAfter: typeof opts.balanceAfter === 'number' ? opts.balanceAfter : null,
          ref: opts.ref || '', counterpartyName: opts.counterpartyName || '', read: false
        };
      }
      if (!TITLES[kind]) return null;
      return {
        kind: kind, ts: opts.ts || Date.now(), title: TITLES[kind],
        detail: opts.detail || '', amount: typeof opts.amount === 'number' ? opts.amount : null,
        balanceAfter: typeof opts.balanceAfter === 'number' ? opts.balanceAfter : null,
        ref: opts.ref || '', counterpartyName: opts.counterpartyName || '', read: false
      };
    }
    function key(personId, ev) { return ev.kind + ':' + (ev.ref || (ev.ts + ':' + (ev.amount || 0))); }
    function add(personId, ev) {
      if (!personId || !ev) return Promise.resolve(false);
      return store.load(personId).then(function (list) {
        list = Array.isArray(list) ? list.slice() : [];
        ev.id = key(personId, ev);
        list.push(ev);
        while (list.length > CAP) list.shift();
        return store.save(personId, list).then(function () { return true; });
      }).catch(function () { return false; });
    }
    function list(personId) {
      return store.load(personId).then(function (rows) {
        rows = Array.isArray(rows) ? rows.slice() : [];
        return rows.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
      }).catch(function () { return []; });
    }
    function unreadCount(personId) {
      return store.load(personId).then(function (rows) {
        return (Array.isArray(rows) ? rows : []).filter(function (e) { return e && !e.read; }).length;
      }).catch(function () { return 0; });
    }
    function markAllRead(personId) {
      return store.load(personId).then(function (rows) {
        rows = Array.isArray(rows) ? rows : [];
        var changed = false;
        rows.forEach(function (e) { if (e && !e.read) { e.read = true; changed = true; } });
        return changed ? store.save(personId, rows) : null;
      }).then(function () { return true; }).catch(function () { return false; });
    }
    return { event: event, add: add, list: list, unreadCount: unreadCount, markAllRead: markAllRead, CAP: CAP };
  }
  /* INBOX-END */
  var Inbox = createInbox({
    /* Inbox events live under their own meta keys — local to
       this device, outside the synced bank shape and outside
       the v61 vault funnel (they carry no palm material, only
       the money facts the wallet statement already shows).
       The owner's Delete All Data clears the meta store, so
       the Inbox is wiped with everything else, as it should
       be. */
    load: function (personId) { return DB.getMeta('inbox:' + personId, []); },
    save: function (personId, events) { return DB.setMeta('inbox:' + personId, events); }
  });

  /* ROLEMODE-BEGIN — the v67 role core: a pure factory over a
     storage adapter. The role (customer / merchant) is a
     device preference, held in localStorage like the sync
     prefs — it is not account data, never syncs, and clearing
     it (Settings → Log out) simply returns the app to the
     role choice. No role means the role choice shows. */
  function createRoleMode(storage) {
    var KEY = 'tsgbiom_role';
    function get() {
      try {
        var v = storage.getItem(KEY);
        return (v === 'customer' || v === 'merchant') ? v : null;
      } catch (e) { return null; }
    }
    function set(role) {
      if (role !== 'customer' && role !== 'merchant') return get();
      try { storage.setItem(KEY, role); } catch (e) {}
      return get();
    }
    function clear() { try { storage.removeItem(KEY); } catch (e) {} }
    function isMerchant() { return get() === 'merchant'; }
    function isCustomer() { return get() === 'customer'; }
    return { get: get, set: set, clear: clear, isMerchant: isMerchant, isCustomer: isCustomer, KEY: KEY };
  }
  /* ROLEMODE-END */
  var RoleMode = createRoleMode(window.localStorage);

  /* MERCHANT-BALANCE-BEGIN — the v67 merchant Balance core: a
     pure function over the real BIOM-PAY records (the
     'transactions' store both payment creators write). It
     computes the receipts newest-first, each carrying the
     running balance after that payment — the accumulation
     runs chronologically over the same records, so the chain
     arithmetic always holds on real data — plus the all-time
     and today's totals. It invents nothing: a record with no
     amount contributes nothing, and the customer's number is
     joined from their profile when known, falling back to
     the record's own masked wallet. */
  function merchantBalanceSummary(txs, peopleById, nowTs) {
    var pays = (Array.isArray(txs) ? txs : []).filter(function (t) {
      /* v71: bKash sandbox records are not merchant receipts —
         test money never enters the Balance chain. */
      /* v118: a payment cancelled while held, or refused at
         landing, never settled — it is not a merchant receipt
         either. Records written before v118 carry no payState
         and count exactly as before. */
      return t && typeof t.amount === 'number' && isFinite(t.amount) && t.rail !== 'bkash-sandbox' && t.payState !== 'cancelled' && t.payState !== 'refused';
    }).slice();
    pays.sort(function (a, b) {
      var d = (a.ts || 0) - (b.ts || 0);
      if (d !== 0) return d;
      return String(a.id || '') < String(b.id || '') ? -1 : 1;
    });
    var running = 0;
    var dayStart = new Date(nowTs || Date.now()); dayStart.setHours(0, 0, 0, 0);
    var todayTotal = 0, todayCount = 0;
    var rowsAsc = pays.map(function (t) {
      running += t.amount;
      if ((t.ts || 0) >= dayStart.getTime()) { todayTotal += t.amount; todayCount += 1; }
      var person = peopleById ? peopleById[t.personId] : null;
      return {
        id: t.id, ts: t.ts || 0, personId: t.personId || '', personName: t.personName || (person && person.name) || 'Customer',
        number: (person && person.phone) || t.walletMasked || '',
        amount: t.amount, balanceAfter: running, store: t.store || ''
      };
    });
    return {
      rows: rowsAsc.slice().reverse(),
      totalReceived: running, todayTotal: todayTotal, todayCount: todayCount
    };
  }
  /* MERCHANT-BALANCE-END */

  /* FACE-MODE-BEGIN — the v63 two-face mode core: a pure factory
     over a minimal DOM adapter, so the suite can drive the exact
     shipped logic against a fake tree. It owns the session owner
     state (held in memory only — never stored, so closing the
     app always returns to the customer face), the owner-page
     list, the detach/attach bookkeeping for owner-only surfaces,
     and the pure owner-unlock decision. */
  function createFaceMode(dom) {
    var owner = false;
    var detached = []; // [{ node, parent, next }] in document order
    var OWNER_PAGES = ['dashboard', 'terminal', 'registry', 'stores', 'logs', 'partner'];
    function isOwner() { return owner; }
    function detachSurfaces() {
      if (detached.length) return detached.length;
      dom.ownerNodes().forEach(function (node) {
        detached.push({ node: node, parent: dom.parentOf(node), next: dom.nextOf(node) });
      });
      detached.forEach(function (d) { dom.detach(d.node); });
      return detached.length;
    }
    function attachSurfaces() {
      /* Reverse order: a node's recorded next sibling is back in
         place before the node that precedes it is re-inserted. */
      detached.slice().reverse().forEach(function (d) { dom.attach(d.node, d.parent, d.next); });
      detached = [];
    }
    function enter() { owner = true; attachSurfaces(); }
    function lock() { owner = false; detachSurfaces(); }
    function gate(page) { return !owner && OWNER_PAGES.indexOf(page) !== -1 ? 'wallet' : null; }
    /* The owner-unlock decision, pure. 'no-match' — no palm
       matched; 'refuse' — the match is not the owner and an
       owner exists; 'claim' — the match is not flagged but NO
       profile carries the flag yet (first claim wins);
       'enter' — the match carries the owner flag. */
    function unlockDecision(person, people) {
      if (!person) return 'no-match';
      var hasOwner = (people || []).some(function (p) { return p && p.owner === true; });
      if (person.owner === true) return 'enter';
      return hasOwner ? 'refuse' : 'claim';
    }
    return {
      isOwner: isOwner, enter: enter, lock: lock, gate: gate,
      detachSurfaces: detachSurfaces, attachSurfaces: attachSurfaces,
      unlockDecision: unlockDecision, OWNER_PAGES: OWNER_PAGES
    };
  }
  /* FACE-MODE-END */

  var FaceMode = createFaceMode({
    ownerNodes: function () { return Array.prototype.slice.call(document.querySelectorAll('.owner-only')); },
    parentOf: function (n) { return n.parentNode; },
    nextOf: function (n) { return n.nextSibling; },
    detach: function (n) { if (n.parentNode) n.parentNode.removeChild(n); },
    attach: function (n, parent, next) {
      if (!parent) return;
      if (next && next.parentNode === parent) parent.insertBefore(n, next);
      else parent.appendChild(n);
    }
  });

  function applyFaceChrome() {
    var owner = FaceMode.isOwner();
    document.body.classList.toggle('mode-owner', owner);
    document.body.classList.toggle('mode-customer', !owner);
    /* v66: density modes — comfortable on the customer face,
       compact on the owner face (House System v2, one component
       set, two token densities). */
    document.body.dataset.density = owner ? 'compact' : 'comfortable';
    document.querySelectorAll('#mainNav button').forEach(function (b) {
      var p = b.dataset.page;
      /* v67: the visible set is face + role. The owner face
         keeps exactly its v66 set (the prototype's role tabs
         never show there); the customer face shows the
         prototype tabs — Wallet · Inbox · Settings for the
         customer role, Scanner · Balance for the merchant. */
      /* v96 (Chairman's order, 2026-11-29): the customer tab set
         is the approved design's bottom navigation — Home ·
         Activity · Community · Profile. Notifications ride the
         topbar bell; Settings live inside Profile. The owner and
         merchant sets are unchanged. */
      var show = owner
        ? (p !== 'activity' && p !== 'account' && p !== 'community' && p !== 'settings' && p !== 'scanner' && p !== 'balance')
        : RoleMode.isMerchant()
          ? (p === 'scanner' || p === 'balance')
          : (p === 'wallet' || p === 'activity' || p === 'community' || p === 'account');
      b.classList.toggle('hidden', !show);
    });
    var bar = $('ownerBar');
    if (bar) bar.classList.toggle('hidden', !owner);
  }
  function enterOwnerMode() {
    FaceMode.enter();
    applyFaceChrome();
    renderDashboard();
    fillTerminalPeople();
  }
  function lockOwnerMode() {
    FaceMode.lock();
    applyFaceChrome();
    /* v67: locking returns to the active role's home — in the
       merchant role the scanner is re-attached first (the lock
       detached every owner surface, the terminal included)
       and the merchant lands there; everyone else lands on
       the wallet. */
    applyRoleChrome();
    if (RoleMode.isMerchant()) { go('terminal'); } else { go('wallet'); }
    toast('Owner mode locked.');
  }
  function applyInitialFace() {
    FaceMode.detachSurfaces();
    applyFaceChrome();
  }

  /* ---------------- v67 roles: choice, chrome, routing -------------
     The role layer sits BESIDE the v63 face layer and never
     edits it: FaceMode still owns owner/customer and the
     detach bookkeeping. The one structural need is the
     terminal page in merchant mode — it is an owner surface
     (detached in the customer face), so the role layer keeps
     its own reference and re-inserts it into <main> while the
     merchant role is active. FaceMode's recorded detach entry
     for it stays valid throughout: owner entry re-inserts it
     at its recorded place, owner lock re-collects and
     re-detaches every .owner-only node from the live DOM,
     and applyRoleChrome below re-attaches it again for the
     merchant. No other owner surface is ever re-attached by
     the role layer, and the go() gate still resolves every
     other owner page away from the customer face. */
  var termSectionEl = document.getElementById('page-terminal');
  function attachTerminalForMerchant() {
    if (!termSectionEl || termSectionEl.parentNode) return;
    var main = document.querySelector('main');
    if (main) main.appendChild(termSectionEl);
  }
  function applyRoleChrome() {
    var role = RoleMode.get();
    var owner = FaceMode.isOwner();
    document.body.classList.toggle('role-customer', role === 'customer');
    document.body.classList.toggle('role-merchant', role === 'merchant');
    document.body.classList.toggle('role-none', !role);
    if (!owner && role === 'merchant') attachTerminalForMerchant();
    var nav = $('mainNav');
    if (nav) nav.classList.toggle('hidden', !owner && !role);
    /* NAV-COUNT (Chairman's order, 2026-11-29 13:42): a cleared
       role means no session can be open — the pre-entry bar
       rule must not inherit a stale session marker from a
       logout or account deletion that bypassed renderWallet. */
    if (!role) document.body.classList.remove('session-open');
    updateCommBadge();
  }
  function applyRoleBoot() {
    applyRoleChrome();
    if (FaceMode.isOwner()) return;
    var role = RoleMode.get();
    if (role === 'merchant') { go('terminal'); }
    else if (role === 'customer') { go('wallet'); }
    else { go('role'); }
  }
  $('roleCustomer').addEventListener('click', function () {
    RoleMode.set('customer');
    applyFaceChrome();
    applyRoleChrome();
    /* Registration first: with no profile on this device the
       customer goes straight to enrolment; with profiles, the
       wallet opens by its existing entry rule. */
    DB.all('people').then(function (people) {
      if (!people.length) { go('enroll'); } else { go('wallet'); }
    });
  });
  $('roleMerchant').addEventListener('click', function () {
    RoleMode.set('merchant');
    applyFaceChrome();
    applyRoleChrome();
    go('terminal');
  });

  /* ---------------- v101: the Inbox PAGE is removed ---------------
     (Chairman's order, 2026-11-30 05:28: "Notification page shorao,
     lagbe na, jehetu activity page ache.") renderInbox, its row
     builders and the bell badge are gone, and with them every route
     to a notifications surface. The internal Inbox event log
     (createInbox above) stays: the money flows still write it and
     Delete-All still clears it — it is bookkeeping, not a surface.
     Counterpart check, kind by kind: 'add' = Activity "Money added"
     (source, amount, reference, balance after — all shown);
     'pay' = the Biom Pay transaction rows in Activity (store,
     status, amount, reference); 'bkash' = the same rows, whose
     status already carries "bKash Sandbox (TEST MODE)", and whose
     detail now also carries the TrxID (folded in below, in
     activityEntries); 'receive'/'send' = the statement rows in
     Activity. Nothing the page showed is lost. */

  /* ---------------- v96 Payment History (the design's page 7) ----------------
     Search + All / Received / Sent / Pending over the wallet's
     REAL records: the statement entries (money added, received,
     sent) and the Biom Pay transactions, newest first. The
     filters genuinely filter — Pending is the Biom Pay records
     whose stored status says so (the sandbox rail's awaiting
     records) — and the empty states are honest: no records at
     all says so; records that match nothing say that instead. */
  var histFilter = 'all';
  var histEntriesCache = [];
  function activityEntries(me) {
    var w = B.walletEnsurePerson(me).wallet;
    var entries = w.statement.map(function (e) {
      var title = e.kind === 'add' ? 'Money added' : e.kind === 'send' ? 'Sent' : 'Received';
      var detail = e.kind === 'add' ? ('From ' + (e.accountType || '') + ' — ' + (e.accountLabel || ''))
        : ('With ' + (e.counterpartyName || '') + ' (' + (e.counterpartyId || '') + ')');
      return { kind: e.kind, ts: e.ts, amount: e.amount, ref: e.ref, title: title, detail: detail, balanceAfter: e.balanceAfter, pending: false, status: '' };
    });
    return DB.all('transactions').then(function (txs) {
      var pays = txs.filter(function (t) { return t.personId === me.id; }).map(function (t) {
        /* v101: the bKash sandbox TrxID rides the Activity detail —
           it was the one line the removed Notifications page showed
           that Activity did not (Chairman's order, 2026-11-30
           05:28: fold it in, never drop information silently). */
        var detail = String(t.status || '') + (t.trxID ? ' · bKash Sandbox TrxID ' + t.trxID : '');
        /* v118: the payment's state rides the entry — the Held
           chip, the amount-hold release time and the Cancel
           action read it. heldReason is carried for the
           release-time decision ONLY and is never rendered:
           a Safety-hand hold and an amount hold look identical
           on every customer surface. */
        return { kind: 'pay', ts: t.ts, amount: t.amount, ref: t.id, title: 'Biom Pay — ' + t.store, detail: detail, balanceAfter: null, pending: /pending/i.test(String(t.status || '')), status: String(t.status || ''),
          payId: t.id, payState: typeof t.payState === 'string' ? t.payState : null, heldReason: typeof t.heldReason === 'string' ? t.heldReason : null, releaseAt: typeof t.releaseAt === 'number' ? t.releaseAt : null };
      });
      return entries.concat(pays).sort(function (a, b) { return b.ts - a.ts; });
    });
  }
  function renderActivity() {
    return loadWalletPeople().then(function (people) {
      var entry = resolveWalletEntry(people);
      if (entry) walletSessionId = entry.id;
      var me = walletSessionPerson();
      $('activityLocked').classList.toggle('hidden', !!me);
      $('activityOpen').classList.toggle('hidden', !me);
      if (!me) return;
      return activityEntries(me).then(function (entries) {
        histEntriesCache = entries;
        renderHistList();
      });
    });
  }
  function renderHistList() {
    var q = ($('histSearch').value || '').trim().toLowerCase();
    var filtered = histEntriesCache.filter(function (e) {
      if (histFilter === 'received' && !(e.kind === 'add' || e.kind === 'receive')) return false;
      if (histFilter === 'sent' && !(e.kind === 'send' || e.kind === 'pay')) return false;
      if (histFilter === 'pending' && !e.pending) return false;
      if (q) {
        var hay = (e.title + ' ' + e.detail + ' ' + e.ref + ' ' + e.amount).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
    var downArrow = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v13m0 0 5-5m-5 5-5-5"/></svg>';
    var upArrow = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20V7m0 0 5 5m-5-5-5 5"/></svg>';
    $('histList').innerHTML = filtered.map(function (e, i) {
      var incoming = e.kind === 'add' || e.kind === 'receive';
      /* v118: a held payment wears the Held chip — the same
         badge, the same style, whatever the hold's reason (the
         reason is never read here). Cancelled and refused
         payments say so plainly; every other entry keeps the
         shipped pill logic untouched. */
      var pill;
      if (e.kind === 'pay' && e.payState === 'held') pill = '<span class="badge warn">Held</span>';
      else if (e.kind === 'pay' && e.payState === 'cancelled') pill = '<span class="badge warn">Cancelled</span>';
      else if (e.kind === 'pay' && e.payState === 'refused') pill = '<span class="badge bad">Refused</span>';
      else pill = e.pending ? '<span class="badge warn">Pending</span>' : (/fail/i.test(e.status || '') ? '<span class="badge bad">Failed</span>' : '<span class="badge ok">Success</span>');
      return '<div class="actrow" data-hist-idx="' + histEntriesCache.indexOf(e) + '" tabindex="0" role="button" aria-label="Show record detail"><span class="acticon ' + (incoming ? 'in' : 'out') + '">' + (incoming ? downArrow : upArrow) + '</span><div class="ar-main"><div class="ar-title">' + esc(e.title) + '</div><div class="ar-meta">' + esc(fmtTime(e.ts)) + ' · Ref ' + esc(e.ref) + '</div></div><div class="ar-right"><div class="amt ' + (incoming ? 'in' : 'out') + ' num">' + (incoming ? '+ ' : '− ') + fmtBDT(e.amount) + '</div>' + pill + '</div></div>';
    }).join('');
    $('histEmpty').classList.toggle('hidden', histEntriesCache.length !== 0);
    $('histNoMatch').classList.toggle('hidden', !(histEntriesCache.length !== 0 && filtered.length === 0));
    document.querySelectorAll('#histList .actrow').forEach(function (row) {
      var open = function () { showHistDetail(histEntriesCache[Number(row.dataset.histIdx)]); };
      row.addEventListener('click', open);
      row.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); open(); } });
    });
  }
  function showHistDetail(e) {
    if (!e) return;
    var box = $('histInspector');
    if (!box) return;
    /* v118: the held lines — an amount hold names its release
       time (it settles automatically then); any other hold
       says only that it is held. The hold's REASON is never
       written here. A held payment of the signed-in wallet
       carries its Cancel action; the server's answer updates
       the entry (the engine's payment reconciliation), and
       this panel reports the outcome plainly. */
    box.innerHTML = '<h3>' + esc(e.title) + '</h3>' +
      '<div class="kv"><b>Amount:</b> ' + fmtBDT(e.amount) + '<br><b>When:</b> ' + esc(fmtTime(e.ts)) + '<br><b>Reference:</b> ' + esc(e.ref) +
      (e.detail ? '<br><b>Detail:</b> ' + esc(e.detail) : '') +
      (e.balanceAfter != null ? '<br><b>Balance after:</b> ' + fmtBDT(e.balanceAfter) : '') +
      (e.status ? '<br><b>Status:</b> ' + esc(e.status) : '') +
      (e.kind === 'pay' && e.payState === 'held' && e.heldReason === 'amount' && e.releaseAt ? '<br><b>Held until:</b> ' + esc(fmtTime(e.releaseAt)) + ' — it settles automatically after that time, or you can cancel it now.' : '') +
      (e.kind === 'pay' && e.payState === 'held' && e.heldReason !== 'amount' ? '<br>This payment is held and will not settle unless it is released. You can cancel it below.' : '') +
      (e.kind === 'pay' && e.payState === 'cancelled' ? '<br>This payment was cancelled while held. It did not settle.' : '') +
      (e.kind === 'pay' && e.payState === 'refused' ? '<br>This payment was refused. It did not settle.' : '') + '</div>' +
      (e.kind === 'pay' && e.payState === 'held' ? '<div style="margin-top:10px"><button class="btn danger" id="histCancelPay">Cancel this payment</button></div><div id="histCancelMsg" style="margin-top:10px"></div>' : '');
    var cancelBtn = box.querySelector('#histCancelPay');
    if (cancelBtn) cancelBtn.addEventListener('click', function () {
      cancelBtn.disabled = true;
      Sync.cancelPayment(e.payId).then(function (res) {
        if (res && res.body && res.body.ok === true) {
          /* The engine's reconciliation has already updated
             the stored entry; re-render so the list, the chip
             and the balance story all agree, then say so. */
          return renderActivity().then(function () {
            box.innerHTML = '<div class="success">Payment cancelled — it will not settle.</div>';
          });
        }
        cancelBtn.disabled = false;
        var msg = $('histCancelMsg');
        if (msg) msg.innerHTML = '<div class="error">This payment could not be cancelled. It may already have settled or been cancelled.</div>';
      }).catch(function () {
        cancelBtn.disabled = false;
        var msg = $('histCancelMsg');
        if (msg) msg.innerHTML = '<div class="error">This payment could not be cancelled. It may already have settled or been cancelled.</div>';
      });
    });
    box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  document.querySelectorAll('[data-hfilter]').forEach(function (chip) {
    chip.addEventListener('click', function () {
      histFilter = chip.dataset.hfilter;
      document.querySelectorAll('[data-hfilter]').forEach(function (c) { c.classList.toggle('on', c === chip); });
      renderHistList();
    });
  });
  if ($('histSearch')) $('histSearch').addEventListener('input', function () { renderHistList(); });
  if ($('histBack')) $('histBack').addEventListener('click', function () { go('wallet'); });

  /* ---------------- v96 Community (the design's page 8) ----------------
     Two tabs — General and BIOM Support — with text messages
     and voice notes, exactly as designed. THE HONEST LIMIT,
     stated on the page itself: the web backend has no chat
     server, so these threads live on this device only
     (localStorage). Nothing is sent anywhere, nobody else can
     see them, and no other users or messages are invented —
     both threads start empty except Support's one welcome
     line, which the page labels as written by the app. Voice
     notes are recorded with the microphone (MediaRecorder)
     and played back from the recording itself. */
  var commTab = 'general';
  var commThreadsCache = null;
  var COMM_SUPPORT_WELCOME = 'Hello, this is BIOM Support. Tell us what you need help with — a person from the TSG BIOM team reads these messages. (Written by the app: this thread is stored on this device until a support inbox exists.)';
  function commLoad() {
    if (commThreadsCache) return commThreadsCache;
    var data = null;
    try { data = JSON.parse(localStorage.getItem('biomCommunityV1') || 'null'); } catch (e) { data = null; }
    if (!data || typeof data !== 'object' || !Array.isArray(data.general) || !Array.isArray(data.support)) {
      data = { general: [], support: [{ from: 'support', kind: 'text', text: COMM_SUPPORT_WELCOME, ts: Date.now() }] };
    }
    commThreadsCache = data;
    return data;
  }
  function commSave() {
    try { localStorage.setItem('biomCommunityV1', JSON.stringify(commThreadsCache)); return true; }
    catch (e) { /* quota (voice notes are heavy): the thread stays in memory for this session */ return false; }
  }
  /* v101 (Chairman's chat orders, 2026-11-30 05:32/05:35):
     messages carry their sender's Biom ID + name from now on, so
     "mine" is judged against the wallet that is OPEN — on a
     shared device, another wallet's messages are genuinely
     someone else's: left-hand glass bubbles with their name, and
     they count as unread for this wallet until seen. Legacy
     messages (written before sender IDs existed) keep their old
     from:'me'/'support' meaning. */
  function commIsMine(m, me) {
    if (!m) return false;
    if (m.fromId) return !!me && m.fromId === me.id;
    return m.from === 'me';
  }
  function commSenderLabel(m) {
    if (m.from === 'support') return 'BIOM Support';
    if (m.fromName) return m.fromName;
    return commTab === 'support' ? 'BIOM Support' : 'Member';
  }
  /* Unread bookkeeping: a per-wallet, per-tab last-seen timestamp
     in localStorage, so the counts are exact and survive
     restarts. Own messages never count; the Support tab counts
     like the Community tab; the nav badge shows the combined
     total and each tab shows its own. */
  function commReadMap() {
    try { return JSON.parse(localStorage.getItem('biomCommReadV1') || '{}') || {}; } catch (e) { return {}; }
  }
  function commUnreadCounts(personId) {
    var counts = { general: 0, support: 0 };
    if (!personId) return counts;
    var data = commLoad();
    var read = commReadMap()[personId] || {};
    ['general', 'support'].forEach(function (tab) {
      var since = read[tab] || 0;
      (data[tab] || []).forEach(function (m) {
        if (m.ts > since && !commIsMine(m, { id: personId })) counts[tab]++;
      });
    });
    return counts;
  }
  function commMarkRead(tab) {
    var me = walletSessionPerson();
    if (!me) return;
    var map = commReadMap();
    if (!map[me.id]) map[me.id] = {};
    var now = Date.now();
    if (tab) { map[me.id][tab] = now; } else { map[me.id].general = now; map[me.id].support = now; }
    try { localStorage.setItem('biomCommReadV1', JSON.stringify(map)); } catch (e) {}
  }
  function updateCommBadge() {
    var navBadge = $('commBadge');
    var me = walletSessionPerson();
    if (!me) {
      if (navBadge) navBadge.classList.add('hidden');
      if ($('commBadgeGeneral')) $('commBadgeGeneral').classList.add('hidden');
      if ($('commBadgeSupport')) $('commBadgeSupport').classList.add('hidden');
      return;
    }
    var counts = commUnreadCounts(me.id);
    var total = counts.general + counts.support;
    if (navBadge) { navBadge.textContent = String(total); navBadge.classList.toggle('hidden', !total); }
    var bg = $('commBadgeGeneral');
    if (bg) { bg.textContent = String(counts.general); bg.classList.toggle('hidden', !counts.general); }
    var bs = $('commBadgeSupport');
    if (bs) { bs.textContent = String(counts.support); bs.classList.toggle('hidden', !counts.support); }
  }
  function renderCommunity() {
    return loadWalletPeople().then(function (people) {
      var entry = resolveWalletEntry(people);
      if (entry) walletSessionId = entry.id;
      var me = walletSessionPerson();
      $('communityLocked').classList.toggle('hidden', !!me);
      $('communityOpen').classList.toggle('hidden', !me);
      if (!me) { updateCommBadge(); return; }
      commLoad();
      commSave();
      /* Opening Community clears the nav badge (Chairman's
         order, 2026-11-30 05:35): both tabs are marked seen for
         this wallet; anything that arrives afterwards counts
         again from zero. */
      commMarkRead();
      commRenderThread();
      updateCommBadge();
    });
  }
  function commRenderThread() {
    if ($('commTabGeneral')) $('commTabGeneral').classList.toggle('on', commTab === 'general');
    if ($('commTabSupport')) $('commTabSupport').classList.toggle('on', commTab === 'support');
    var me = walletSessionPerson();
    var msgs = commLoad()[commTab] || [];
    if ($('chatEmpty')) $('chatEmpty').classList.toggle('hidden', msgs.length !== 0);
    /* v101: Messenger alignment, strictly — the open wallet's own
       messages right (brand-filled), everyone else's left (glass)
       with the sender's name — for text, voice and image alike. */
    $('chatThread').innerHTML = msgs.length ? msgs.map(function (m) {
      var mine = commIsMine(m, me);
      var body;
      if (m.kind === 'voice') {
        body = '<button class="voicenote" data-voice-src="' + esc(m.audio || '') + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5Z"/></svg><span>Voice note' + (m.dur ? ' · ' + Math.round(m.dur / 1000) + 's' : '') + '</span></button>';
      } else if (m.kind === 'image') {
        body = '<img class="chatimg" data-chat-img src="' + esc(m.img || '') + '" alt="Shared image">' + (m.text ? '<span class="chatcaption">' + esc(m.text) + '</span>' : '');
      } else {
        body = '<span>' + esc(m.text || '') + '</span>';
      }
      return '<div class="chatmsg ' + (mine ? 'mine' : 'theirs') + '">' + body + '<div class="chatmeta">' + (mine ? 'You' : esc(commSenderLabel(m))) + ' · ' + esc(fmtTime(m.ts)) + '</div></div>';
    }).join('') : '';
    document.querySelectorAll('[data-voice-src]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var src = btn.dataset.voiceSrc;
        if (!src) return;
        var audio = new Audio(src);
        audio.play().catch(function () { toast('This voice note could not be played on this device.'); });
      });
    });
    document.querySelectorAll('[data-chat-img]').forEach(function (img) {
      img.addEventListener('click', function () {
        var view = $('chatImgView'), big = $('chatImgViewImg');
        if (!view || !big) return;
        big.src = img.getAttribute('src') || '';
        view.classList.remove('hidden');
      });
    });
    var thread = $('chatThread');
    /* Typing state first (its row changes the thread's height), then
       pin to the newest message — and pin AGAIN once layout settles
       and any image bubble has loaded: an <img> expands the thread
       after the first pin, which otherwise leaves the view stranded
       mid-list with the top bubble clipped (found on the v101 rig). */
    commRefreshTyping();
    thread.scrollTop = thread.scrollHeight;
    if (window.requestAnimationFrame) requestAnimationFrame(function () { thread.scrollTop = thread.scrollHeight; });
    thread.querySelectorAll('img.chatimg').forEach(function (im) {
      if (!im.complete) im.addEventListener('load', function () { thread.scrollTop = thread.scrollHeight; }, { once: true });
    });
  }
  function commSendText() {
    var me = walletSessionPerson();
    if (!me) return;
    var text = $('chatInput').value.trim();
    /* v101: an attached image rides the same Send — the typed
       text, if any, becomes its caption. */
    if (pendingChatImage) {
      var imgMsg = { from: 'me', fromId: me.id, fromName: me.name, kind: 'image', img: pendingChatImage, text: text, ts: Date.now() };
      commLoad()[commTab].push(imgMsg);
      if (!commSave()) {
        /* Honest limit, stated plainly (Chairman's order,
           2026-11-30 05:32): an image that cannot be stored is
           NOT sent and NOT silently dropped — the user is told. */
        commLoad()[commTab].pop();
        toast('This image could not be saved on this device — its storage is full. The image was not sent.');
        return;
      }
      pendingChatImage = null;
      commClearImagePreview();
      $('chatInput').value = '';
      commClearTyping();
      commRenderThread();
      updateCommBadge();
      return;
    }
    if (!text) return;
    commLoad()[commTab].push({ from: 'me', fromId: me.id, fromName: me.name, kind: 'text', text: text, ts: Date.now() });
    commSave();
    $('chatInput').value = '';
    commClearTyping();
    commRenderThread();
    updateCommBadge();
  }
  /* ---------------- v101 image messages -------------------------
     The picker file is downscaled on a canvas (longest side at
     most 1024 px, aspect kept) and JPEG-compressed before it is
     stored, so the on-device thread stays lean; nothing is
     uploaded anywhere — chat has no server (the page says so). */
  var pendingChatImage = null;
  function commClearImagePreview() {
    var bar = $('chatImgPreview');
    if (bar) bar.classList.add('hidden');
    var img = $('chatImgPreviewImg');
    if (img) img.removeAttribute('src');
    var file = $('chatImgFile');
    if (file) file.value = '';
  }
  function commPickImage(file) {
    if (!file) return;
    if (!/^image\//.test(file.type || '')) { toast('That file is not an image.'); return; }
    var url = URL.createObjectURL(file);
    var probe = new Image();
    probe.onload = function () {
      try {
        var scale = Math.min(1, 1024 / Math.max(probe.naturalWidth, probe.naturalHeight));
        var w = Math.max(1, Math.round(probe.naturalWidth * scale));
        var h = Math.max(1, Math.round(probe.naturalHeight * scale));
        var canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        canvas.getContext('2d').drawImage(probe, 0, 0, w, h);
        URL.revokeObjectURL(url);
        pendingChatImage = canvas.toDataURL('image/jpeg', 0.82);
        var prev = $('chatImgPreviewImg');
        if (prev) prev.src = pendingChatImage;
        var bar = $('chatImgPreview');
        if (bar) bar.classList.remove('hidden');
      } catch (e) { URL.revokeObjectURL(url); toast('That image could not be prepared on this device.'); }
    };
    probe.onerror = function () { URL.revokeObjectURL(url); toast('That image could not be read on this device.'); };
    probe.src = url;
  }
  if ($('chatImgBtn')) $('chatImgBtn').addEventListener('click', function () { var f = $('chatImgFile'); if (f) f.click(); });
  if ($('chatImgFile')) $('chatImgFile').addEventListener('change', function () { commPickImage(this.files && this.files[0]); });
  if ($('chatImgRemove')) $('chatImgRemove').addEventListener('click', function () { pendingChatImage = null; commClearImagePreview(); });
  if ($('chatImgViewClose')) $('chatImgViewClose').addEventListener('click', function () { $('chatImgView').classList.add('hidden'); });
  if ($('chatImgView')) $('chatImgView').addEventListener('click', function (ev) { if (ev.target === this) this.classList.add('hidden'); });
  /* ---------------- v101 typing indicator -----------------------
     REAL machinery, honestly scoped: chat has no server, so the
     only live channel that exists today is this device itself —
     a typing record in localStorage, written by real input
     events and read across open tabs of the app via 'storage'
     events (the same-device multi-wallet case: two tabs, two
     wallets, one shared thread store). The indicator shows only
     while such a record from ANOTHER wallet on the CURRENT tab
     is fresh (< 3 s). No record, no indicator — nothing is
     faked, and no cross-device typing can exist until a chat
     channel does. */
  var commTypingLastWrite = 0;
  function commWriteTyping() {
    var me = walletSessionPerson();
    if (!me) return;
    var now = Date.now();
    if (now - commTypingLastWrite < 1500) return;
    commTypingLastWrite = now;
    try { localStorage.setItem('biomTypingV1', JSON.stringify({ personId: me.id, name: me.name, tab: commTab, ts: now })); } catch (e) {}
  }
  function commClearTyping() {
    commTypingLastWrite = 0;
    try {
      var rec = JSON.parse(localStorage.getItem('biomTypingV1') || 'null');
      var me = walletSessionPerson();
      if (rec && me && rec.personId === me.id) localStorage.removeItem('biomTypingV1');
    } catch (e) {}
  }
  function commRefreshTyping() {
    var row = $('typingRow'), label = $('typingText');
    if (!row || !label) return;
    var show = null;
    try {
      var rec = JSON.parse(localStorage.getItem('biomTypingV1') || 'null');
      var me = walletSessionPerson();
      if (rec && me && rec.personId !== me.id && rec.tab === commTab && (Date.now() - rec.ts) < 3000) show = rec;
    } catch (e) { show = null; }
    if (show) { label.textContent = (show.name || 'Someone') + ' is typing'; row.classList.remove('hidden'); }
    else row.classList.add('hidden');
  }
  if ($('chatInput')) {
    $('chatInput').addEventListener('input', commWriteTyping);
    $('chatInput').addEventListener('blur', commClearTyping);
  }
  setInterval(function () {
    var page = $('page-community');
    if (page && page.classList.contains('active')) commRefreshTyping();
  }, 1000);
  /* Another tab of this app changed the shared thread (a send
     from a second wallet on this device): reload the cache,
     re-render if Community is on screen, and refresh the unread
     counts — arrivals while this tab looks elsewhere are exactly
     what the badges count. */
  window.addEventListener('storage', function (ev) {
    if (ev.key === 'biomCommunityV1') {
      commThreadsCache = null;
      var page = $('page-community');
      if (page && page.classList.contains('active') && !$('communityOpen').classList.contains('hidden')) commRenderThread();
      updateCommBadge();
    }
    if (ev.key === 'biomTypingV1') commRefreshTyping();
  });
  function openCommunity(tab) {
    if (tab) commTab = tab;
    go('community');
  }
  if ($('commTabGeneral')) $('commTabGeneral').addEventListener('click', function () { commTab = 'general'; stopVoiceNote(true); commMarkRead('general'); commRenderThread(); updateCommBadge(); });
  if ($('commTabSupport')) $('commTabSupport').addEventListener('click', function () { commTab = 'support'; stopVoiceNote(true); commMarkRead('support'); commRenderThread(); updateCommBadge(); });
  if ($('chatSend')) $('chatSend').addEventListener('click', commSendText);
  if ($('chatInput')) $('chatInput').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); commSendText(); } });
  if ($('commBack')) $('commBack').addEventListener('click', function () { go('wallet'); });
  /* Voice notes: MediaRecorder on the device microphone. The
     recording bar replaces the composer while recording; Send
     keeps the note, the cross discards it. Nothing is uploaded
     — there is no server to upload to. */
  var voiceRec = { recorder: null, chunks: [], startedAt: 0, timer: null, stream: null };
  function stopVoiceNote(discard) {
    if (voiceRec.timer) { clearInterval(voiceRec.timer); voiceRec.timer = null; }
    if (voiceRec.recorder && voiceRec.recorder.state !== 'inactive') {
      voiceRec.recorder.onstop = discard ? function () {} : voiceRec.recorder.onstop;
      try { voiceRec.recorder.stop(); } catch (e) {}
    }
    if (voiceRec.stream) { voiceRec.stream.getTracks().forEach(function (t) { t.stop(); }); voiceRec.stream = null; }
    voiceRec.recorder = null;
    if ($('voiceRecBar')) $('voiceRecBar').classList.add('hidden');
  }
  if ($('chatMic')) $('chatMic').addEventListener('click', function () {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      toast('Voice notes are not supported on this browser.');
      return;
    }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      voiceRec.stream = stream;
      voiceRec.chunks = [];
      voiceRec.recorder = new MediaRecorder(stream);
      voiceRec.recorder.ondataavailable = function (ev) { if (ev.data && ev.data.size) voiceRec.chunks.push(ev.data); };
      voiceRec.recorder.onstop = function () {};
      voiceRec.startedAt = Date.now();
      voiceRec.recorder.start();
      $('voiceRecBar').classList.remove('hidden');
      if ($('voiceRecText')) $('voiceRecText').textContent = 'Recording… 0.0s';
      voiceRec.timer = setInterval(function () {
        var el = (Date.now() - voiceRec.startedAt) / 1000;
        if ($('voiceRecText')) $('voiceRecText').textContent = 'Recording… ' + el.toFixed(1) + 's';
        if (el >= 120) stopVoiceNote(true);
      }, 100);
    }).catch(function () { toast('Microphone access was not granted — voice notes need the microphone.'); });
  });
  if ($('voiceCancel')) $('voiceCancel').addEventListener('click', function () { stopVoiceNote(true); });
  if ($('voiceSend')) $('voiceSend').addEventListener('click', function () {
    if (!voiceRec.recorder) { stopVoiceNote(true); return; }
    var rec = voiceRec.recorder;
    var startedAt = voiceRec.startedAt;
    rec.onstop = function () {
      var blob = new Blob(voiceRec.chunks, { type: rec.mimeType || 'audio/webm' });
      var reader = new FileReader();
      reader.onload = function () {
        var meV = walletSessionPerson();
        commLoad()[commTab].push({ from: 'me', fromId: meV ? meV.id : '', fromName: meV ? meV.name : '', kind: 'voice', audio: String(reader.result || ''), dur: Date.now() - startedAt, ts: Date.now() });
        commSave();
        commRenderThread();
        updateCommBadge();
      };
      reader.onerror = function () { toast('The voice note could not be kept on this device.'); };
      reader.readAsDataURL(blob);
    };
    stopVoiceNote(false);
  });

  /* ---------------- v96 language (+ appearance plumbing) ----------------
     Appearance: LIGHT ONLY — dark mode was removed on the
     Chairman's verdict (2026-11-29 12:04: "dark mode colours
     are not good — remove dark mode entirely"). applyTheme
     below stays as the boot/Profile plumbing, but it can now
     only ever apply light: any saved dark preference falls
     back to light and is rewritten. Language: English / Bangla
     for the app's main labels and headings (data-i18n),
     remembered on this device; detailed explanations stay in
     English in this build, which Profile says plainly.
     (v101: the Notifications page, bell and switch are removed —
     Chairman's order, 2026-11-30 05:28; wallet events live in
     Activity.) */
  var I18N_BN = {
    navHome: 'হোম', navActivity: 'কার্যকলাপ', navCommunity: 'কমিউনিটি', navProfile: 'প্রোফাইল',
    walletTitle: 'আমার বায়োম ওয়ালেট', qaAdd: 'টাকা যোগ', qaPay: 'বায়োম পে', qaStrengthen: 'পাম শক্ত করুন',
    qaHistory: 'ইতিহাস', qaCommunity: 'কমিউনিটি', recentTx: 'সাম্প্রতিক লেনদেন',
    historyTitle: 'পেমেন্ট ইতিহাস', communityTitle: 'কমিউনিটি', profileTitle: 'প্রোফাইল',
    greetMorning: 'সুপ্রভাত', greetAfternoon: 'শুভ বিকেল', greetEvening: 'শুভ সন্ধ্যা'
  };
  var currentLang = 'en';
  function tr(key, fallback) {
    return currentLang === 'bn' && I18N_BN[key] ? I18N_BN[key] : fallback;
  }
  function applyLang(lang) {
    currentLang = lang === 'bn' ? 'bn' : 'en';
    try { localStorage.setItem('biomLang', currentLang); } catch (e) {}
    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      var key = el.getAttribute('data-i18n');
      if (el.dataset.en == null) el.dataset.en = el.textContent;
      el.textContent = currentLang === 'bn' && I18N_BN[key] ? I18N_BN[key] : el.dataset.en;
    });
    if ($('langEn')) $('langEn').classList.toggle('on', currentLang === 'en');
    if ($('langBn')) $('langBn').classList.toggle('on', currentLang === 'bn');
    var me = walletSessionPerson();
    if (me) renderWalletHome(me);
  }
  function applyTheme(theme) {
    /* Dark mode removed (Chairman's verdict, 2026-11-29 12:04):
       light liquid glass is the only theme. Whatever is asked
       for — including a dark preference saved before the
       removal — lands on light, and the stored value is
       rewritten to light so dark can never come back. */
    document.documentElement.removeAttribute('data-theme');
    try { localStorage.setItem('biomTheme', 'light'); } catch (e) {}
  }
  /* v101: notifEnabled() and the Profile Notifications switch wiring
     are removed with the Notifications page (Chairman's order,
     2026-11-30 05:28) — the switch governed only the bell badge. */
  if ($('langEn')) $('langEn').addEventListener('click', function () { applyLang('en'); });
  if ($('langBn')) $('langBn').addEventListener('click', function () { applyLang('bn'); });

  /* ---------------- v67 Settings page ------------------------------
     The prototype's Settings tab. Every action routes to an
     existing flow: switch uses the wallet's own multi-profile
     entry, create is a new enrolment, log out closes the
     wallet session and clears the role back to the choice. */
  function renderSettings() {
    renderResearchCards();
    resetPayWalletPanel();
    return loadWalletPeople().then(function (people) {
      var entry = resolveWalletEntry(people);
      if (entry) walletSessionId = entry.id;
      var me = walletSessionPerson();
      $('settingsLocked').classList.toggle('hidden', !!me);
      $('settingsOpen').classList.toggle('hidden', !me);
      if (!me) return;
      $('setAvatar').textContent = initialsOf(me.name);
      $('setName').textContent = me.name;
      $('setPhone').textContent = me.phone || 'No phone number recorded';
      $('setBiomId').textContent = me.id;
      $('setPayWalletVal').textContent = payWalletRowText(me);
      var withPalm = people.filter(function (p) { return personHasMethod(p); });
      $('setSwitchVal').textContent = withPalm.length > 1 ? withPalm.length + ' accounts on this device' : 'Only account on this device';
    });
  }
  $('setSwitchRow').addEventListener('click', function () { closeWalletSession(); go('wallet'); });
  $('setCreateRow').addEventListener('click', function () { go('enroll'); });
  $('setMerchantRow').addEventListener('click', function () {
    RoleMode.set('merchant');
    applyFaceChrome();
    applyRoleChrome();
    go('terminal');
    toast('Merchant mode — the scanner is ready.');
  });
  $('setLogoutRow').addEventListener('click', function () {
    closeWalletSession();
    RoleMode.clear();
    applyRoleChrome();
    go('role');
    toast('Logged out.');
  });

  /* ---------------- v67 merchant Balance page ----------------------
     Receipts from the real BIOM-PAY records only, with the
     running balance computed over the same records — see
     merchantBalanceSummary. Nothing is stored for this page;
     it is a view over the transactions store. */
  function renderMerchantBalance() {
    return Promise.all([DB.all('transactions'), DB.all('people')]).then(function (r) {
      var peopleById = {};
      r[1].forEach(function (p) { peopleById[p.id] = p; });
      var s = merchantBalanceSummary(r[0], peopleById, Date.now());
      $('balTodayTotal').textContent = fmtBDT(s.todayTotal);
      $('balTodayCount').textContent = String(s.todayCount);
      $('balTotalReceived').textContent = fmtBDT(s.totalReceived);
      $('balList').innerHTML = s.rows.length ? s.rows.map(function (row) {
        return '<div class="actrow"><span class="acticon in"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v13m0 0 5-5m-5 5-5-5"/></svg></span>' +
          '<div class="ar-main"><div class="ar-title">' + esc(row.personName) + '</div>' +
          '<div class="ar-meta">' + esc(row.number || 'Number not recorded') + ' · ' + esc(fmtTime(row.ts)) + (row.store ? ' · ' + esc(row.store) : '') + '</div>' +
          '<div class="ar-meta">Balance after: <b>' + fmtBDT(row.balanceAfter) + '</b></div></div>' +
          '<div class="amt in num">+ ' + fmtBDT(row.amount) + '</div></div>';
      }).join('') : '';
      $('balEmpty').classList.toggle('hidden', !!s.rows.length);
    });
  }
  $('balCustomerRow').addEventListener('click', function () {
    RoleMode.set('customer');
    applyFaceChrome();
    applyRoleChrome();
    go('wallet');
    toast('Customer mode — your wallet is open.');
  });
  $('balLogoutRow').addEventListener('click', function () {
    closeWalletSession();
    RoleMode.clear();
    applyRoleChrome();
    go('role');
    toast('Logged out.');
  });

  /* ---------------- v118 cross-device recovery (pre-entry) -------------
     "Recover an account on this device" — one quiet button
     under the entry screen's actions; the flow lives on the
     wallet page's pre-entry face (no nav bar, like every
     pre-entry surface). Two routes:
       (a) Sheet + palm claim: the recovery sheet re-keys this
           device's vault (the existing Vault import), the app
           downloads every stored bank (Sync.fetchBanks),
           keeps the rows IN MEMORY ONLY, unseals the ones this
           vault opens, and identifies the presented palm
           against them (the existing 1:N stream). On a match
           it notes the identify scan, waits for it to LAND
           (Sync.noteScanTracked — the claim's evidence is the
           landed record's id), and claims the profile for
           this device (Sync.claimProfile). Only then is the
           matched person stored locally — bank, duress bank,
           name, hand, phone, wallet + pays mirrors — and the
           versions map already holds the claim's version.
       (b) Owner approval: the TSGB number + a fresh enrol
           capture; the local person carries reenrolNext, so
           its first emit goes out with reenrol:true for the
           server's grant check. A refusal (no active grant)
           reads exactly: "The owner has not approved this
           recovery yet."
     Candidate banks are never persisted; only a matched,
     claimed (or owner-approved) person is stored. */
  var recoverState = { busy: false, control: null };
  function showRecovery() {
    $('walletLocked').classList.add('hidden');
    $('walletRecover').classList.remove('hidden');
    $('recoverStep1').classList.remove('hidden');
    $('recoverStep2').classList.add('hidden');
    $('recoverDone').classList.add('hidden');
    $('recoverOwnerBox').classList.remove('hidden');
    $('recoverMsg1').innerHTML = '';
    $('recoverMsg').innerHTML = '';
    $('recoverOwnerMsg').innerHTML = '';
    $('walletRecover').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function hideRecovery() {
    Cam.stop();
    $('walletRecover').classList.add('hidden');
    $('walletLocked').classList.remove('hidden');
    renderWallet();
  }
  function startRecoverCamera() {
    return Cam.start($('recoverVideo'), camFacing.walletOpen, null).then(function () {
      Pipeline.enterScanView();
      $('recoverScanBtn').disabled = false;
      $('recoverOwnerScanBtn').disabled = false;
      $('recoverStatus').textContent = '';
    }).catch(function (e) { $('recoverMsg').innerHTML = cameraErrorHTML(e); $('recoverStatus').textContent = 'Camera blocked.'; });
  }
  /* One downloaded row → a local person, or null when this
     device's vault cannot open its bank (skipped silently —
     the sheet simply does not fit that account). Runs wholly
     in memory; the caller stores the result ONLY for the
     claimed match. */
  function recoveryPersonFromRow(row) {
    if (!row || typeof row !== 'object' || typeof row.biomId !== 'string' || !row.biomId) return Promise.resolve(null);
    var codes = Array.isArray(row.edccCodes) ? row.edccCodes.slice() : [];
    var embs = Array.isArray(row.neuralEmbeddings) ? row.neuralEmbeddings.slice() : [];
    if (!codes.length && !embs.length) return Promise.resolve(null);
    var prof = { v: 4, format: B.PALMPRINT_FORMAT, codes: codes, hand: (row.hand === 'left' || row.hand === 'right') ? row.hand : null };
    if (embs.length) prof.neural = { v: 1, dim: B.PALMNET_EMBED_DIM, model: typeof row.neuralModel === 'string' && row.neuralModel ? row.neuralModel : B.PALMNET_MODEL_ID, embeddings: embs };
    if (typeof row.encoderVersion === 'string' && row.encoderVersion) prof.encoderVersion = row.encoderVersion;
    var holder = { id: row.biomId, palmProfile: prof };
    return B.bankDecryptPerson(holder, vaultDerive).then(function (res) {
      if (!res || res.failed > 0 || !res.person || !res.person.palmProfile) return null;
      var opened = res.person.palmProfile;
      if (!B.palmprintProfileSane(opened)) return null;
      var person = {
        id: row.biomId,
        name: typeof row.name === 'string' ? row.name : '',
        phone: typeof row.phone === 'string' ? row.phone : '',
        type: '', store: '',
        walletProvider: '', walletNumber: '',
        limits: { perTx: null, daily: null },
        loyaltyPoints: 0,
        wallet: B.walletNew(),
        palmProfile: opened,
        enrolledAt: typeof row.updatedTs === 'number' ? row.updatedTs : Date.now(),
        payRecords: []
      };
      if (row.walletLink && typeof row.walletLink === 'object') { person.walletLink = row.walletLink; person.walletProvider = typeof row.walletLink.provider === 'string' ? row.walletLink.provider : ''; }
      if (row.wallet && typeof row.wallet === 'object' && typeof row.wallet.balance === 'number') {
        person.wallet = { balance: row.wallet.balance, statement: Array.isArray(row.wallet.statement) ? row.wallet.statement : [], linkedAccounts: [] };
      }
      if (Array.isArray(row.pays)) person.payRecords = row.pays;
      if (row.limits && typeof row.limits === 'object') person.limits = { perTx: typeof row.limits.perTx === 'number' ? row.limits.perTx : null, daily: typeof row.limits.daily === 'number' ? row.limits.daily : null };
      var dHolder = { id: row.biomId, duressBank: { edccCodes: Array.isArray(row.duressEdccCodes) ? row.duressEdccCodes.slice() : [], neuralEmbeddings: Array.isArray(row.duressNeuralEmbeddings) ? row.duressNeuralEmbeddings.slice() : [] } };
      if (!duressRefsOf(dHolder)) { person.duressBank = null; return person; }
      return unsealDuressBank(dHolder).then(function (openedD) {
        person.duressBank = (openedD && openedD.duressBank && !duressAnySealed(openedD)) ? openedD.duressBank : null;
        return person;
      });
    }).catch(function () { return null; });
  }
  function runRecoveryIdentify() {
    if (recoverState.busy) return;
    recoverState.busy = true;
    $('recoverScanBtn').disabled = true;
    $('recoverMsg').innerHTML = '<div class="notice">Fetching the account list…</div>';
    Sync.fetchBanks().then(function (body) {
      var rows = body && Array.isArray(body.profiles) ? body.profiles : null;
      if (!rows) {
        $('recoverMsg').innerHTML = '<div class="error">The account list could not be fetched. Check the connection and try again.</div>';
        recoverState.busy = false; $('recoverScanBtn').disabled = false;
        return;
      }
      /* Tombstones are skeletons — skipped like any row this
         vault cannot open. The rows themselves are never
         written anywhere; they die with this closure. */
      var live = rows.filter(function (r) { return r && typeof r === 'object' && r.deleted !== true; });
      return Promise.all(live.map(recoveryPersonFromRow)).then(function (people) {
        var openable = people.filter(function (p) { return !!p; });
        if (!openable.length) {
          $('recoverMsg').innerHTML = '<div class="error">No account on this device matches that palm.</div>';
          recoverState.busy = false; $('recoverScanBtn').disabled = false;
          return;
        }
        $('recoverMsg').innerHTML = '';
        var control = { cancelled: false, onFrame: function () {} };
        recoverState.control = control;
        return streamIdentifyPalm($('recoverVideo'), $('recoverStatus'), openable, null, control).then(function (out) {
          recoverState.busy = false; $('recoverScanBtn').disabled = false;
          if (!out || out.fail || !out.person) {
            $('recoverMsg').innerHTML = '<div class="error">No account on this device matches that palm.</div>';
            return;
          }
          return completeRecoveryClaim(out, out.person);
        });
      });
    }).catch(function () {
      recoverState.busy = false; $('recoverScanBtn').disabled = false;
      $('recoverMsg').innerHTML = '<div class="error">Recovery could not be completed. Check the connection and try again.</div>';
    });
  }
  function completeRecoveryClaim(out, person) {
    var hand = out.diag ? (out.diag.probeHand || null) : null;
    $('recoverMsg').innerHTML = '<div class="notice">That palm matches an account. Claiming it for this device…</div>';
    return Sync.noteScanTracked({ kind: 'identify', profileName: person.name, biomId: person.id, hand: hand, edccScore: out.diag && typeof out.diag.edcc === 'number' ? out.diag.edcc : null, palmnetScore: out.diag && typeof out.diag.neural === 'number' ? out.diag.neural : null, result: 'Verified' }).then(function (scanId) {
      if (!scanId) {
        $('recoverMsg').innerHTML = '<div class="error">The match could not be confirmed with the server. Check the connection and scan again.</div>';
        return;
      }
      return Sync.claimProfile(person.id, scanId, hand).then(function (r) {
        if (!r || !r.body || r.body.ok !== true) {
          $('recoverMsg').innerHTML = '<div class="error">' + (r && r.body && r.body.blocked === true ? 'This account is blocked and cannot be recovered here.' : 'The claim was not accepted, so nothing was stored on this device.') + '</div>';
          return;
        }
        /* Only NOW is anything stored: the matched person
           alone, sealed by the DB funnel on the way in (bank
           and duress bank alike). The claim response already
           seeded the versions map inside the engine. */
        return DB.put('people', person).then(function () {
          walletSessionId = person.id;
          Cam.stop();
          $('recoverStep1').classList.add('hidden');
          $('recoverStep2').classList.add('hidden');
          $('recoverOwnerBox').classList.add('hidden');
          $('recoverDoneLine').textContent = 'Account recovered on this device.';
          $('recoverDone').classList.remove('hidden');
          Snd.chime();
        });
      });
    });
  }
  /* Owner-approval route: the number must name a LIVE profile
     on the server summary; the capture is a normal enrol burst
     whose bank becomes the fresh bank for that same number;
     the local person carries reenrolNext so its FIRST emit
     carries reenrol:true (the engine consumes the flag into
     that emit; the stored person is then cleared of it). */
  function runRecoveryOwnerScan() {
    if (recoverState.busy) return;
    var biomId = ($('recoverBiomId').value || '').trim().toUpperCase();
    if (!/^TSGB\d+$/.test(biomId)) { $('recoverOwnerMsg').innerHTML = '<div class="error">Enter the Biom ID exactly as issued, for example TSGB12.</div>'; return; }
    recoverState.busy = true;
    $('recoverOwnerScanBtn').disabled = true;
    $('recoverOwnerMsg').innerHTML = '<div class="notice">Checking that number…</div>';
    Sync.serverProfile(biomId).then(function (sp) {
      if (!sp || !sp.exists) {
        $('recoverOwnerMsg').innerHTML = '<div class="error">No live account with that number was found.</div>';
        recoverState.busy = false; $('recoverOwnerScanBtn').disabled = false;
        return;
      }
      $('recoverOwnerMsg').innerHTML = '';
      var control = { cancelled: false, onFrame: function () {} };
      recoverState.control = control;
      return streamEnrolPalm($('recoverVideo'), $('recoverStatus'), null, null, control).then(function (res) {
        if (res.stopped) { recoverState.busy = false; $('recoverOwnerScanBtn').disabled = false; return; }
        var failLine = null;
        if (res.qualityRefusal) failLine = esc(res.blurRefusal ? QUALITY_BLUR_MSG : QUALITY_FAIL_MSG) + ' Nothing was stored.';
        else if (res.spoof && res.spoof.spoof) failLine = 'Spoof / Screen Replay Detected — the scan showed a screen or a recording, not a live hand. Nothing was stored.';
        else if (res.detectorFailed) failLine = esc(DETECTOR_FAIL_MSG) + ' Nothing was stored.';
        else if (!res.burst) failLine = 'No sharp open palm was captured. Nothing was stored. Show one open palm to the camera, in good light, and try again.';
        else if (!res.burst.liveness.pass) failLine = 'Liveness check failed: ' + esc(res.burst.liveness.reason) + ' Nothing was stored.';
        var sel = (!failLine && res.results) ? B.selectPalmprintBurstCodes(res.results) : null;
        if (!failLine && !sel) failLine = 'No usable open palm with readable print detail was captured. Nothing was stored.';
        if (failLine) {
          $('recoverOwnerMsg').innerHTML = '<div class="error">' + failLine + '</div>';
          Snd.buzz();
          recoverState.busy = false; $('recoverOwnerScanBtn').disabled = false;
          return;
        }
        var capHand = B.palmConsensusHand(res.results.map(function (r) { return r.hand; }));
        var pickRois = (sel.picks || []).map(function (i) { return res.results[i] && res.results[i].roi; }).filter(function (r) { return !!r; });
        return PalmNet.embedRois(pickRois).then(function (embs) {
          var good = (embs || []).filter(function (e) { return !!e; });
          var bank = good.length ? B.palmnetBankFromEmbeddings(good) : null;
          var prof = { v: 4, format: B.PALMPRINT_FORMAT, codes: sel.codes, hand: capHand, encoderVersion: ENCODER_VERSION };
          if (bank) prof.neural = bank;
          /* The name rides from the banks download when it can
             be read (best effort — the number and the bank are
             what the recovery turns on). */
          return Sync.fetchBanks().then(function (body) {
            var knownName = '';
            if (body && Array.isArray(body.profiles)) {
              var row = body.profiles.find(function (r) { return r && r.biomId === biomId; });
              if (row && typeof row.name === 'string') knownName = row.name;
            }
            var person = {
              id: biomId, name: knownName, phone: '', type: '', store: '',
              walletProvider: '', walletNumber: '',
              limits: { perTx: null, daily: null }, loyaltyPoints: 0,
              wallet: B.walletNew(), palmProfile: prof, enrolledAt: Date.now(),
              reenrolNext: true
            };
            return DB.put('people', person).then(function () {
              Sync.noteProfile(person);
              person.reenrolNext = false; // consumed by the first emit — later emits are ordinary writes
              return DB.put('people', person).then(function () {
                return pollRecoveryEmit(biomId, 0);
              });
            });
          });
        });
      });
    }).catch(function () {
      recoverState.busy = false; $('recoverOwnerScanBtn').disabled = false;
      $('recoverOwnerMsg').innerHTML = '<div class="error">Recovery could not be completed. Check the connection and try again.</div>';
    });
  }
  function pollRecoveryEmit(biomId, tries) {
    var st = Sync.state();
    if (st.bankOwnedElsewhere) {
      recoverState.busy = false; $('recoverOwnerScanBtn').disabled = false;
      $('recoverOwnerMsg').innerHTML = '<div class="error">The owner has not approved this recovery yet.</div>';
      return Promise.resolve();
    }
    if ((st.queuedKinds || []).indexOf('profile') === -1) {
      recoverState.busy = false; $('recoverOwnerScanBtn').disabled = false;
      walletSessionId = biomId;
      Cam.stop();
      $('recoverStep1').classList.add('hidden');
      $('recoverStep2').classList.add('hidden');
      $('recoverOwnerBox').classList.add('hidden');
      $('recoverDoneLine').textContent = 'Registration done — Biom ID: ' + biomId + '. This device now holds the account.';
      $('recoverDone').classList.remove('hidden');
      Snd.chime();
      return Promise.resolve();
    }
    if (tries >= 20) {
      recoverState.busy = false; $('recoverOwnerScanBtn').disabled = false;
      $('recoverOwnerMsg').innerHTML = '<div class="notice">Recovery is still being confirmed with the server. If the owner has approved it, it completes on the next sync.</div>';
      return Promise.resolve();
    }
    return new Promise(function (resolve) { setTimeout(resolve, 500); }).then(function () { return pollRecoveryEmit(biomId, tries + 1); });
  }
  if ($('wRecoverOpen')) $('wRecoverOpen').addEventListener('click', showRecovery);
  if ($('recoverBackBtn')) $('recoverBackBtn').addEventListener('click', hideRecovery);
  if ($('recoverBack2Btn')) $('recoverBack2Btn').addEventListener('click', hideRecovery);
  if ($('recoverCamStart')) $('recoverCamStart').addEventListener('click', startRecoverCamera);
  if ($('recoverOwnerCamStart')) $('recoverOwnerCamStart').addEventListener('click', startRecoverCamera);
  if ($('recoverScanBtn')) $('recoverScanBtn').addEventListener('click', runRecoveryIdentify);
  if ($('recoverOwnerScanBtn')) $('recoverOwnerScanBtn').addEventListener('click', runRecoveryOwnerScan);
  if ($('recoverImportBtn')) $('recoverImportBtn').addEventListener('click', function () {
    var code = $('recoverSheetCode') ? $('recoverSheetCode').value : '';
    var pass = $('recoverSheetPass') ? $('recoverSheetPass').value : '';
    Vault.importSheet(code, pass).then(function (res) {
      if (!res || !res.ok) { $('recoverMsg1').innerHTML = '<div class="error">' + esc(res && res.msg ? res.msg : 'That sheet could not be imported.') + '</div>'; return; }
      $('recoverMsg1').innerHTML = '';
      $('recoverStep1').classList.add('hidden');
      $('recoverStep2').classList.remove('hidden');
      toast('Sheet imported — now scan your palm.');
    });
  });
  if ($('recoverEnterBtn')) $('recoverEnterBtn').addEventListener('click', function () {
    $('walletRecover').classList.add('hidden');
    renderWallet();
  });

  /* The owner unlock: a manual-gated palm scan (v58 rules) on
     the shared wallet scan card, at PLAIN verify bars — this is
     an entry gate, not money, the same posture as the old
     wallet entry. The hand gate applies (it is inside
     streamIdentifyPalm). Attempts are logged like other scans:
     failures ride the card's Denied path (syncKind
     'owner-unlock'), a non-owner match is logged and synced as
     Denied here, a claim is written to Logs, and a successful
     unlock is logged and synced as Verified. */
  function openOwnerUnlock() {
    DB.all('people').then(function (people) {
      var withPalm = people.filter(personHasMethod);
      if (!withPalm.length) {
        toast('No palm is registered on this device yet — register a palm first, then claim owner access.');
        return;
      }
      var hasOwner = people.some(function (p) { return p.owner === true; });
      go('wallet');
      /* v66 gate fix: the wallet re-render that go('wallet')
         starts settles asynchronously and resets the scan card
         (adds 'hidden', clears walletScanCtx). Showing the unlock
         card synchronously lets that reset land after it — the
         card ends up hidden with a nulled context and owner mode
         can never open. Chain the card on a fresh renderWallet()
         promise instead: every pending reset has landed by the
         time the card is shown, and nothing re-renders the
         wallet behind it. The unlock itself is unchanged. */
      renderWallet().then(function () {
      showWalletScan({
        title: hasOwner ? 'Owner access' : 'Claim owner access',
        syncKind: 'owner-unlock', // v63 Scan Sync kind for this context
        prompt: hasOwner
          ? 'Scan the owner\'s palm to open owner mode. Owner mode shows every control on this device — the Desk, Registry, terminal, Biom Vault, Scan Sync settings and Delete All Data.'
          : 'No owner is set on this device yet. Scan your palm to claim owner access — the first palm to claim it becomes the owner of this device, and only the owner palm can open owner mode afterwards.',
        run: function () {
          return DB.all('people').then(function (fresh) {
            return streamIdentifyPalm($('wScanVideo'), $('wScanStatus'), fresh, null, walletControl).then(function (out) {
              if (!out || out.fail || !out.person) { walletScanFailed(out); return; }
              var decision = FaceMode.unlockDecision(out.person, fresh);
              var hand = out.diag ? out.diag.probeHand : null;
              var edcc = out.diag ? out.diag.edcc : null;
              var neural = out.diag ? out.diag.neural : null;
              if (decision === 'refuse') {
                DB.put('logs', { ts: Date.now(), personId: out.person.id, personName: out.person.name, store: '', method: 'palm', measured: out.measured || '', result: 'Owner Unlock Denied — Not Owner' }).catch(function () { return null; });
                                scanTimerStop('w'); // v74 (Seat 1 fix): freeze first, so the record stamps the shown total
Sync.noteScan({ kind: 'owner-unlock', profileName: out.person.name, biomId: out.person.id, hand: hand, edccScore: edcc, palmnetScore: neural, result: 'Denied' });
                $('wScanMsg').innerHTML = '<div class="error">That palm belongs to ' + esc(out.person.name) + ', who is not the owner of this device. Owner mode was not opened.</div>';
                $('wScanRun').disabled = false;
                Snd.buzz();
                return;
              }
              var person = out.person;
              var finish = function () {
                                scanTimerStop('w'); // v74 (Seat 1 fix): freeze first, so the record stamps the shown total
Sync.noteScan({ kind: 'owner-unlock', profileName: person.name, biomId: person.id, hand: hand, edccScore: edcc, palmnetScore: neural, result: 'Verified' });
                hideWalletScan();
                enterOwnerMode();
                toast((decision === 'claim' ? 'Owner access claimed. Owner mode is on.' : 'Owner mode is on.') + ' Scanned in ' + ScanTimers.w.elapsedText() + '.');
                go('dashboard');
              };
              if (decision === 'claim') {
                person.owner = true;
                DB.put('logs', { ts: Date.now(), personId: person.id, personName: person.name, store: '', method: 'palm', measured: out.measured || '', result: 'Owner Claimed' }).catch(function () { return null; });
                return DB.put('people', person).then(finish);
              }
              DB.put('logs', { ts: Date.now(), personId: person.id, personName: person.name, store: '', method: 'palm', measured: out.measured || '', result: 'Owner Mode Unlocked' }).catch(function () { return null; });
              finish();
            });
          });
        }
      });
      });
    });
  }
  /* Discreet owner entry: five taps on the My Account version
     line, or a long-press on the app logo. Neither is labelled
     as an owner door anywhere on the customer face. */
  (function wireOwnerEntry() {
    var taps = 0, tapTimer = null;
    var vl = $('versionLine');
    if (vl) vl.addEventListener('click', function () {
      taps++;
      if (tapTimer) clearTimeout(tapTimer);
      tapTimer = setTimeout(function () { taps = 0; }, 2500);
      if (taps >= 5) { taps = 0; if (tapTimer) clearTimeout(tapTimer); openOwnerUnlock(); }
    });
    var brand = $('brandLogo');
    if (brand) {
      var pressTimer = null;
      brand.addEventListener('pointerdown', function () {
        if (pressTimer) clearTimeout(pressTimer);
        pressTimer = setTimeout(openOwnerUnlock, 700);
      });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) {
        brand.addEventListener(ev, function () { if (pressTimer) clearTimeout(pressTimer); });
      });
    }
    var lockBtn = $('ownerLockBtn');
    if (lockBtn) lockBtn.addEventListener('click', lockOwnerMode);
  })();

  /* ---------------- PWA: standalone detection only ----------------------
     The manifest and service worker stay fully functional (the
     app can still be installed from the browser's own menu),
     but there is NO install button and no install prompt UI in
     the app — removed on the Chairman's verdict (2026-11-29
     12:04: "remove the Install button — he does not need it").
     What remains is standalone detection: when the app runs
     installed (opened from its home-screen icon), the body
     takes the standalone class (the header stays — it is the
     app's own brand header, v94 ruling). */
  function markStandalone() {
    document.body.classList.add('standalone');
  }
  if ((window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true) markStandalone();
  window.addEventListener('appinstalled', markStandalone);

  /* ---------------- Service worker -------------------------------------
     v59: registered here instead of an inline <script> in
     index.html (Seat 1 Spec B3 prerequisite — a future CSP
     without 'unsafe-inline' must not kill SW registration).
     Behaviour identical: register sw.js on window load.
     v71 (Order 1): update DELIVERY. The v71 worker is
     network-first, so a fresh load already paints the current
     shell; this block covers the transition load itself — the
     one governed by the OLD worker, which serves its cached
     shell first. When the new worker takes control
     (controllerchange) and there WAS a previous controller,
     the page reloads once into the new shell — never on first
     install (no previous controller: the claim is not an
     update), never mid-flow: if a scan or a money commit is in
     flight the reload is held and delivered by
     checkPendingSwReload() when the flow settles. The
     once-guard is keyed by the incoming shell version read
     from the served sw.js, so the NEXT update in the same
     long-lived tab is delivered too. */
  var swReloadPending = false;
  var swReloadDoneFor = {};
  /* v71: the bKash sandbox interstitial (below) is a flow too —
     an authorised payment is waiting on the user's tap, and a
     reload there would silently discard the authorisation. */
  var sandboxInterstitialOpen = false;
  /* v73 (Seat 3 F1): the palm-authorised sandbox attempt —
     amount + store bound by startSandboxPay at authorisation
     time. The Continue handler uses ONLY this binding, never
     the still-editable DOM fields behind the interstitial. */
  var sandboxAttempt = null;
  function swFlowBusy() { return palmScanBusy || moneyCommitBusy || sandboxInterstitialOpen; }
  function checkPendingSwReload() {
    if (swReloadPending && !swFlowBusy()) {
      swReloadPending = false;
      window.location.reload();
      return;
    }
    /* v103: a shell self-update held for a busy flow is
       delivered at the same settle points (see the probe
       below) — the SW update reload above keeps priority:
       it may land the very build the probe is chasing. */
    if (shellRefreshPending && !shellRefreshBlocked()) fireShellRefresh(shellRefreshPending);
  }
  /* ---------------- Shell self-update probe (v103) ------------
     The second layer of the frozen-shell escape (the first is
     the service worker's own per-release stamp: a new BUILD
     in sw.js makes the browser install a new worker, which
     precaches the fresh shell and deletes the old caches on
     activate — see sw.js). This layer covers a running shell
     that somehow still is not the served one (a worker update
     that never landed, a cache the worker kept): on boot,
     once the first screen is up and the browser is idle, the
     app fetches the tiny build.txt (network-only in sw.js,
     cache-busted and no-store here, so no cache can answer
     for the server) and compares its stamp with BUILD_STAMP.
     On a mismatch it performs exactly ONE hard refresh for
     that served stamp: the attempt is persisted FIRST (so no
     boot can ever loop), the app's shell caches — and only
     those; IndexedDB, which holds the wallet banks, profiles,
     outbox and chat, is never touched — are deleted, and the
     page reloads into the served shell. The shared boot-reload
     guard is spent under the canonical key so the service-
     worker update delivery cannot stack a second reload for
     the same upgrade. If a scan, a money commit, an enrolment
     or an Add Money flow is in flight, the refresh is held
     and delivered by checkPendingSwReload when the flow
     settles — or, if the session ends first, re-detected on
     the next boot (the attempt is recorded only when the
     refresh actually fires). Fully automatic and silent, per
     the Chairman's standing law (2026-11-30 11:22): no update
     UI, no prompt, nothing asked of the customer. */
  var shellCheckScheduled = false;
  var shellRefreshPending = null;
  function shellRefreshBlocked() {
    if (swFlowBusy()) return true;
    /* P3b (P8 seam S9.1): an open Add Money or Biom Pay sheet
       (a typed amount lives only in that sheet) and a half-typed
       Community message are unsaved typing too — a shell refresh
       must never reload them away. The refresh is only held,
       never lost: it retries at the next flow settle and on
       the next boot. */
    try {
      var addSheet = $('walletAdd'), paySheet = $('walletPay');
      if ((addSheet && !addSheet.classList.contains('hidden')) || (paySheet && !paySheet.classList.contains('hidden'))) return true;
      var chatIn = $('chatInput');
      if (chatIn && chatIn.value && chatIn.value.trim()) return true;
    } catch (e) {}
    try {
      var activePage = document.querySelector('section.page.active');
      if (activePage && (activePage.id === 'page-enroll' || activePage.id === 'page-topup')) return true;
    } catch (e) {}
    return false;
  }
  function scheduleShellSelfCheck() {
    if (shellCheckScheduled) return;
    shellCheckScheduled = true;
    var run = function () { runShellSelfCheck(); };
    if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 4000 });
    else setTimeout(run, 2500);
  }
  /* v113: the probe is a promise now, resolving true exactly
     when it fired a shell refresh. One probe per page session:
     the idle-scheduled check (dropBootSplash) and the boot
     chain's pre-flush probe share the same in-flight promise,
     so build.txt is fetched once and the one-refresh guard can
     never be raced by two probes. */
  var shellProbePromise = null;
  function runShellSelfCheck() {
    if (shellProbePromise) return shellProbePromise;
    if (typeof fetch === 'undefined') return Promise.resolve(false);
    shellProbePromise = fetchWithTimeout('build.txt?_sb=' + Date.now(), { cache: 'no-store' }, 8000).then(function (r) {
      if (!r || !r.ok) return null;
      return r.text();
    }).then(function (t) {
      if (!t) return false;
      var served = String(t).trim();
      if (!/^v[0-9]+$/.test(served) || served === BUILD_STAMP) return false;
      var attempted = null;
      try { attempted = localStorage.getItem('biomShellRefresh:' + served); } catch (e) {}
      if (attempted) return false; // this served build already got its one refresh — never loop
      if (shellRefreshBlocked()) { shellRefreshPending = served; return false; }
      fireShellRefresh(served);
      return true;
    }).catch(function () { return false; });
    return shellProbePromise;
  }
  /* v113: the boot chain's pre-flush probe — the v113
     diagnosis (H1) proved the old order let a stale shell
     flush FIRST (the idle probe could only ever land on a
     later session): the first session on the old shell burned
     a sequence and latched its outbox before any refresh, and
     a resumed long-lived tab might never give the idle probe a
     settled moment at all. The boot chain now awaits the probe
     BEFORE PendingDeletes/Sync touch the network, bounded at
     ~1.5 s so a slow link can never hold the boot hostage: on
     timeout (or any probe failure) the flush proceeds and the
     probe keeps running in the background, exactly the v103
     behaviour as a fallback. When the probe fires a refresh
     this resolves true and the boot chain SKIPS its flush —
     the reloading page must not let the old shell's flush
     logic burn a sequence or latch on its way out; the fresh
     shell flushes the same persisted outbox on its own boot.
     The refresh itself is unchanged: it still never interrupts
     a scan, money, enrol or Add Money flow (shellRefreshBlocked
     + the settle-point delivery), and the splash/idle schedule
     remains as the second chance. */
  var BOOT_PROBE_WAIT_MS = 1500;
  function bootShellProbe() {
    var timeout = new Promise(function (resolve) { setTimeout(function () { resolve(false); }, BOOT_PROBE_WAIT_MS); });
    return Promise.race([runShellSelfCheck(), timeout]);
  }
  function fireShellRefresh(servedStamp) {
    shellRefreshPending = null;
    try { localStorage.setItem('biomShellRefresh:' + servedStamp, String(Date.now())); } catch (e) {}
    try { bootReloadSpent(newestBuild(servedStamp, bootReloadKey)); } catch (e) {}
    var reload = function () { window.location.reload(); };
    if (!window.caches || typeof caches.keys !== 'function') { reload(); return; }
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k.indexOf('tsg-biom-shell-') === 0; }).map(function (k) { return caches.delete(k); }));
    }).then(reload, reload);
  }
  if ('serviceWorker' in navigator) {
    var swHadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!swHadController) { swHadController = true; return; }
      fetchWithTimeout('sw.js', { cache: 'no-store' }, 10000).then(function (r) { return r.text(); }).then(function (t) { // v77: bounded coherence probe
        var m = /tsg-biom-shell-(v[0-9]+)/.exec(t || '');
        var incoming = m ? m[1] : 'unknown';
        if (swReloadDoneFor[incoming]) return;
        /* v75: the update delivery spends the SAME boot-reload
           guard as the coherence reload, under the CANONICAL key:
           the newest build involved — the incoming SW build
           extended over this page's bootReloadKey (document stamp
           vs running app). Keying by the incoming build alone
           would not collide with a coherence spend keyed by an
           older document stamp, and the two mechanisms could
           stack into two reloads for one upgrade (Seat 1). An
           unparseable sw.js spends the page key, never a
           throwaway 'unknown' key. */
        var spendKey = m ? newestBuild(incoming, bootReloadKey) : bootReloadKey;
        if (bootReloadSpent(spendKey)) { swReloadDoneFor[incoming] = true; return; }
        swReloadDoneFor[incoming] = true;
        swReloadPending = true;
        checkPendingSwReload();
      }).catch(function () {
        if (swReloadDoneFor.session) return;
        swReloadDoneFor.session = true;
        if (bootReloadSpent(bootReloadKey)) return;
        swReloadPending = true;
        checkPendingSwReload();
      });
    });
    window.addEventListener('load', function () {
      /* v75: updateViaCache 'none' — the browser must never
         answer an update check for sw.js from the HTTP cache
         (GitHub Pages serves it max-age=600), or a fresh shell
         can wait undiscovered behind a stale worker script. */
      navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(function (e) { console.warn('SW registration failed', e); });
    });
  }

  /* v59: enrolment Done-screen actions, bound here instead of
     inline onclick attributes (Spec B3 prerequisite — the only
     inline handlers in the app; behaviour identical). */
  [['enrollDoneRegistry', 'registry'], ['enrollDoneWallet', 'wallet'], ['enrollDoneTerminal', 'terminal']].forEach(function (pair) {
    var b = $(pair[0]);
    if (b) b.addEventListener('click', function () { go(pair[1]); });
  });

  /* ---------------- Boot --------------------------------------------------- */
  window.TSGApp = { go: go };
  wireCamToggles();
  wireFlashToggles();
  /* v77: Pipeline.start() is deliberately NOT called here any
     more — it is scheduled on idle time once the first screen is
     up (schedulePipelinePrewarm, fired from dropBootSplash) and
     kicked by the first interaction, so its assembly decode and
     WASM load never race the boot chain. The singleton still
     loads once and stays warm across every view (v43), and scan
     views still enter via Pipeline.enterScanView(). */
  setFieldMode(fieldModeOn());
  syncCamToggle('terminal');
  ['enrollPalm', 'terminal'].forEach(function (g) { syncFlashToggle(g); });
  fillStoreSelects();
  DB.open().then(function () { return Vault.init(); }).then(function () { return migrateDbStores(); }).then(function () { return Vault.convertBanks(); }).then(function () {
    /* v101 (Chairman's report, 2026-11-30 05:24 — the picker
       painted two BLANK cards on first load and only populated
       after a refresh): this step used to fire renderWallet()
       WITHOUT returning its promise, so the chain raced ahead to
       dropBootSplash() while DB.all('people') was still in
       flight and the picker showed only its static skeleton —
       two empty glass cards. On a warm reload the read landed
       in time, which is why a refresh "fixed" it. The wallet
       render is now awaited like every other boot step (it is
       local IndexedDB work — the splash already waits for the
       vault and migration steps of the same kind), each render
       is failure-isolated so one throw can no longer skip the
       others, and a failed wallet read retries once, then
       retires the skeleton to the honest empty state instead
       of leaving blank cards up. */
    try { renderDashboard(); } catch (e) {}
    try { fillTerminalPeople(); } catch (e) {}
    return renderWallet().catch(function () {
      return renderWallet().catch(function () {
        var skel = $('walletProfilesSkeleton');
        if (skel) skel.classList.add('hidden');
        var wp = $('walletProfiles');
        if (wp && !wp.innerHTML) wp.innerHTML = '<p class="sub" style="margin:0">Your wallets could not be loaded just now. Close and reopen the app to try again.</p>';
      });
    });
  })
    .then(function () {
      // v56 Scan Sync boot: load the persisted outbox, paint the
      // settings card, and attempt a background flush. When sync
      // is off or unconfigured every step here is a no-op.
      fillSyncSettings();
      renderVaultCard();
      return Sync.ensureLoaded();
    })
    .then(function () { var savedTheme = 'light', savedLang = 'en'; try { savedTheme = localStorage.getItem('biomTheme') || 'light'; savedLang = localStorage.getItem('biomLang') || 'en'; } catch (e) {} applyTheme(savedTheme); applyLang(savedLang); }) // v96: the saved appearance + language land before the face does
    .then(function () { applyInitialFace(); }) // v63: the customer face is the default — owner surfaces detach last, once every boot render has run against the intact DOM
    .then(function () { applyRoleBoot(); }) // v67: then the role layer routes — role choice, the customer wallet, or the merchant scanner
    .then(function () { return handleBkashReturn(); }) // v71: a return from bKash's sandbox page is settled here, from the API's own execute/query answers — never from the URL parameters
    .then(function () { dropBootSplash(); }) // v75: the first coherent screen has rendered — the boot splash comes down only now, never at parse time
    .then(function () {
      /* v77: sync flush + pull moved OFF the boot critical path.
         Until now the first routed screen waited on two network
         round trips (with unbounded fetches, a stalled connection
         held the screen hostage until the splash watchdog). The
         sends themselves are unchanged — same order (flush then
         pull), same sequence discipline, same tombstone
         application (Sync's tombstone path re-renders the
         affected surfaces when a pull lands) — they simply run
         as background work once the user is looking at the app,
         and every request is timeout-bounded via the sync
         layer's fetchFn. A background sync failure is swallowed
         here exactly as the flush's own status reporting already
         handles it; the next flush retries from the outbox. */
      /* v113: the shell freshness probe runs BEFORE any of
         this — a stale shell must refresh before its old flush
         logic can burn a sequence or latch (the v113 diagnosis,
         H1). Bounded at ~1.5 s (bootShellProbe): a slow probe
         never holds the boot, it just falls back to the v103
         idle timing. A fired refresh skips this boot's flush
         entirely — the fresh shell flushes the same persisted
         outbox on its own boot. */
      return bootShellProbe().then(function (refreshing) {
        if (refreshing) return null;
        /* v100: pending server purges fire FIRST — a reset's
           unfinished removal completes itself before the outbox
           flush and the pull, so a re-registered ID's new bank
           never races its own stale purge (the enrolment path
           also cancels a pending purge for its ID outright). */
        /* v116: the local reset epoch loads FIRST in the boot
           chain — every teacher below (flush acks, the pull,
           the heartbeat) compares against it, and a stale
           verdict must be able to land before the wallet is
           used. */
        return Sync.ensureEpoch().then(function () { return PendingDeletes.flush(); }).then(function () { return Sync.revive(); }).then(function () { return Sync.pull(); }); // v62 (B7): apply any server tombstones after the flush — v99: revive, so a latched outbox self-heals on app open (Chairman's order, 2026-11-30 00:24)
      });
    })
    .catch(function () { dropBootSplash(); }); // v75: fail-open — a boot error must never leave the splash up (the 6 s watchdog above is the second backstop)
})();
