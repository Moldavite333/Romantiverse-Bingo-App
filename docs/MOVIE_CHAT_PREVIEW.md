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
