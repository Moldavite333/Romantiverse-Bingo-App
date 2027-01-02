# Movie Chat — Phase 1 local preview

**Not production-ready.** This branch is a first review milestone. Nothing in this phase modifies Supabase, the game-room API, marks, scores, existing player sessions, or deployment. The button is absent in ordinary builds and is additionally restricted to loopback origins even if the build flag is mistakenly set. There is no public service, authentication, durable chat, or real moderation in this phase.

## Run on a local checkout
```sh
npm install --no-audit --no-fund
npm test
VITE_MOVIE_CHAT_PREVIEW=true npx vite build --outDir dist-chat-preview
npx playwright install chromium
node scripts/movie-chat-preview-browser.mjs
```
Alternatively run `VITE_MOVIE_CHAT_PREVIEW=true npm run dev`, open two tabs on the same local origin, select Venice Kiss (2027) in both, then click **Chat**, pick preview nicknames and join. Start the second card independently. Send a message, close one panel, observe unread, reopen, and optionally test a Bingo announcement. The local demo uses BroadcastChannel between same-origin browser tabs; this is not network Realtime or authorization. Anonymous public users cannot access the preview feature on the production site. Use only test names, not real messages.

Preview:
- Same known title/year channel across cards; unknown-year cards have no button.
- Same browser tab can use existing saved Cheese Tray nickname as suggestion, or shared room nickname as suggestion; neither is verified in this preview. No tokens or room details reach the transport.
- Local bounded message history, unread counts, plain-text rendering, send rate limit, local mute, simulated report, opt-in preview Bingo notices. All state is disposable; no server persistence.
- Native dialog inside the board fullscreen container; desktop side panel and mobile bottom panel; existing grid CSS unchanged. Chat is initially closed.
- Production default and actual public user access remain disabled.

## Next implementation gates

1. Establish an isolated Supabase staging project or local Supabase runtime; explicitly approve any paid capacity and verify its Auth settings. Never point the preview at production. Use the approved full Codex plan dated 2027-01-02.
2. Implement server-verified movie catalog resolution, silent anonymous Auth membership and nickname/device/session verification. Add private chat tables, least-privilege RPC/edge endpoints, transactionally ordered history, server-side moderation/rate limits, retention and audit. Generate migration using Supabase CLI and review it; do not apply to production.
3. Replace the preview transport with a separately gated authenticated API and private receive-only Realtime invalidation channel. Use database history as source of truth; test reconnection, authorization and dedupe. No raw gameplay table publication.
4. Implement authoritative shared-game announcement outbox after successful persisted mark revision without impacting marking; solo announcements visibly self-reported or disabled.
5. Run new tests under anon/authenticated roles, full existing browser/artwork tests and two independently authenticated devices in staging. Review board screenshots and moderation flows with Nick. Separate approval before merge/deploy.

## Every-line, non-blocking celebrations
- Each distinct row, column, or diagonal earns one announcement; multiple lines completed by the same mark are grouped, with a separate one-time blackout milestone. The 12 existing line definitions and free-center logic are reused, never replaced.
- The preview-only ledger saves a bitmask and random event namespace per card in a separate browser storage key (no scores, game records, room tokens, or game identity leave the browser). Previously visible or opted-out wins are consumed without announcing; refresh, undo/re-mark, history backfill and repeated packets do not replay them. Same-card writes are serialized with Web Locks where available; if storage is denied, announcements fail closed. Browser storage can be cleared, so this is not a production exactly-once guarantee.
- Each live win highlights the nickname in gold for five seconds and adds a short non-interactive cheese burst. An incoming win pulses the closed Chat button; blackout uses a larger gold accent. Reduced-motion users get a static accent. No automatic panel opens, forced scrolling, new sounds, focus changes, or blocking popup. The preview chat itself is non-modal; an explicitly opened chat can cover part of the board until closed. The pre-existing own-win modal is disabled only in the opt-in loopback build; ordinary builds stay unchanged.
- All announcements in this preview are labeled self-reported, including those from shared cards; no server verification is claimed. Production needs authenticated identity, authoritative persisted shared-room mark transition detection, a durable unique constraint per player/card/line and blackout, aggregated newly accepted line signatures, and a transactional outbox. Backfill must never trigger visual effects. The preview's random event IDs and local ledger are not a substitute for server-side idempotency.

## Messaging reliability audit — 2027-01-02

Audit findings and fixes:
- A native share sheet that never resolves now returns an unconfirmed status after 15 seconds; repeat share/link-copy clicks are guarded while the action is in flight. The complete invitation is selectable immediately, including during stalled sharing. A dedicated Copy Invitation Text action copies the entire prepared message rather than just the URL, with manual selection when permission fails. Existing Copy Invite Link behavior remains intact. A browser's legacy clipboard success is not proof of delivery; the UI tells the user to paste to confirm.
- Typed and prepared chat messages share the same validated dispatch path. The four fixed quick messages leave the typed draft untouched. A failed transport dispatch never displays an optimistic phantom or consumes a rate slot; the draft remains available to retry. The cooldown is shown and disables send buttons rather than treating normal rapid tapping as an unexpected error. Common joined emoji and pasted line breaks are supported, while unsafe controls and links remain disallowed.
- Preview message IDs and timestamps are validated; duplicate deliveries remain suppressed. Initial channel failure closes its channel. Incoming history failures do not disrupt gameplay.

Verification on the audited partial local checkout:
- 105 targeted Node tests passed (0 failed), covering invitation copy/share, chat, celebration, score and multiplayer room state/transport.
- Vite preview build passed. The existing local browser preview suite passed (desktop/mobile, unread, multiple wins, blackout, reload and reduced motion).
- New `node scripts/movie-chat-multiplayer-audit.mjs` passed: mobile-sized host, desktop-sized guest in the same browser context, independent cards, complete native share payload and full text copy, denied clipboard, stalled share, typed and prepared sends, deliberate transport failure, retry, cooldown, unread and independent marking. Zero uncaught page errors. All external calls mocked or blocked.

Limits: This is not a production delivery or cross-device test. BroadcastChannel has no server acknowledgment, authenticated identity or durable reconnect. Mobile-sized Chromium is not actual Samsung Internet or iOS Safari; native share/clipboard were simulated. Before deploy, complete the staging gates above, test independently authenticated physical devices, run the full repository build/artwork suite, and verify actual messaging app delivery. No Supabase writes, production rooms, merge or deployment were performed.

## Phase 2 — Supabase transport, local integration only (2027-01-02)

The new additive migration creates RLS-protected movie chat membership, messages, reports and distinct-line ledgers. A separate server endpoint validates Supabase Auth JWTs, validates existing shared room tokens and derives shared nicknames from the server-owned player record. It uses service-only invoker RPCs; no browser mutation grants, no public game table publication, and no public service key. Shared line announcements come from persisted marks; solo announcements are explicitly self-reported. The trigger catches announcement failures so a chat problem cannot roll back a successful mark. The client reads authorized history, listens for Postgres Changes, and recovers with a five-second history refresh; chat is opt-in and the live flag is off by default. The existing three-second room-state polling remains unchanged.

Run local tests:
```sh
npm ci
npm test
node scripts/movie-chat-db-local-audit.mjs
VITE_MOVIE_CHAT_PREVIEW=true npx vite build --outDir dist-chat-preview
node scripts/movie-chat-preview-browser.mjs
node scripts/movie-chat-multiplayer-audit.mjs
```

The Supabase staging-branch request was rejected because branching needs Pro. A separate free staging project was also rejected because the account has reached its two-active-free-project limit. No database migration, function deployment, Auth setting, publication, project pause, or production merge was performed. The local PostgreSQL fixture verifies SQL behavior but cannot emulate hosted Supabase Auth, Realtime authorization, gateway behavior, or cross-device delivery. Browser transport tests use independent mocked clients.

**Release gate:** do not set `VITE_MOVIE_CHAT_LIVE=true` on a public build yet. Obtain an isolated project, enable and validate anonymous Auth with anti-abuse protections, review the new policies and limits, apply migration and edge endpoint there, verify authenticated cross-device realtime, actual mobile behavior, expiration/reconnect, moderation report review/hide workflow and retention, full artwork/regression and CI. Test the room trigger under real service-role writes and verify no gameplay latency regression. The live build additionally requires explicit VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY, preventing an accidental implicit production target. Only then apply the reviewed migration and edge function to production and merge a deployment build that explicitly enables live chat. Existing gameplay's three-second status polling is not changed to WebSocket updates in this phase; no private card/credential data is published.

## Controlled hosted test (dark launch)
The database migration defaults to **private testing**. A service-only switch and explicitly allowlisted Auth users gate all membership, sends, reports, solo events, shared announcements, and database reads. The public UI remains disabled. A two-second DDL lock timeout protects ongoing gameplay. The free plan has no provider backups; before applying this migration a private logical snapshot of the existing public app rows, schema metadata, indexes, policies and function definitions was taken and checksum-verified outside the repository. This is not a full managed project/PITR backup. No existing game or score rows are changed by migration.

Hosted test procedure: enable anonymous Auth temporarily only after the server access gate is in place, provision explicitly allowlisted test users, create dedicated test games, verify real Auth/Realtime/history, delivery, duplicates, consent and moderation, then close test access. Do not enable public chat until abuse prevention, retention and real delivery have been verified. Existing room polling remains unchanged.
