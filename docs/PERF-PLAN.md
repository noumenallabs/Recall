# Speed and offline plan

Status: draft for review, 10 Dec 2026. Nothing here is built yet.

## Where we are

- App on Vercel `sin1`, Postgres on Neon `ap-southeast-1` (same region, 1–2 ms per round trip).
- PR #8 stored the release gate in `traps.published`. Database time per click is now about
  20 ms (answer), 9 ms (Home data), 31 ms (today's paper).
- From a US test machine: Check click ≈ 0.83 s on screen, server reply ≈ 320 ms, of which
  roughly 250–300 ms is network. From India we expect a Check to take ~100–200 ms, but we have
  no real-user numbers.
- Every request: Better Auth session lookup (cookie cache off, on purpose, so revocation is
  immediate) + an active-account check + one transaction (`begin; set_config(...)`, RPC, `commit`).
- `next.config.ts` sends `Cache-Control: private, no-store` on every path. That is right for
  student pages (shared phones) but it also blocks the landing page from being cached.
- The landing page is rendered by `app/page.tsx`, which is `force-dynamic` because the same URL
  serves the landing, the student Home and the reviewer desk depending on the session.
- `QuizFlow` already holds the whole set (20 questions) in memory, so Next is instant
  (~90 ms). Only Check waits for the server.
- Free Neon plan: the database suspends after 5 idle minutes; the first click after that waits
  ~0.5–1 s.

## Principles (unchanged)

1. Answer keys and rationales never reach the browser before the answer is recorded. This is
   what makes the baseline and day-30 recheck honest. Any scheme that grades in the browser
   needs the key in the browser, and with 4 options no hash or encoding hides it.
2. The bank is not synced to browsers (copying risk, and size: tens of MB at 30k questions).
3. The server is the source of truth for answers and the schedule. Browser storage is a cache
   or an outbox, never the record.
4. No change makes a quarantined or retired question reachable again.

## Phase 0: measure first (do before anything else)

**0.1 Real-user monitoring.**
- Add `@vercel/speed-insights` (`<SpeedInsights />` in `app/layout.tsx`). Reports LCP, INP,
  CLS and TTFB per route from real phones, with country. Owner must enable Speed Insights in
  the Vercel project (dashboard toggle; free tier limits apply).
- No personal data: it sends route names and timings only. Mention it in the privacy note if
  there is one.

**0.2 Server timing per action.**
- In `asVerified` (`lib/session.ts`) measure session lookup, connect and query time; return a
  `Server-Timing` header on page requests (`auth;dur=…, db;dur=…`) and log one structured line
  per server action (`action`, `ms_auth`, `ms_db`, `ms_total`, no user id). Vercel logs keep
  them for the plan's retention window.
- Guard: only durations, never SQL or arguments.

**0.3 A performance budget in tests.**
- Add an ops script `ops/perf-check.mjs` that runs `explain (analyze, summary on)` for
  `traps.home()`, `traps.daily()`, `traps.progress()`, `traps.overview()` and one
  `traps.answer()` (in a rolled-back transaction) against a database given by env, and fails
  if any exceeds its budget (home 50 ms, daily 80 ms, answer 50 ms). Run it on a Neon branch
  before each release that changes SQL. Document in `docs/OPERATOR-RUNBOOK.md`.

Acceptance: a week of RUM data split by route, with p75 INP for `/practice`, `/diagnostic`
and `/` from India.

## Phase 1: quick wins

### 1.1 Static landing page

Goal: first visit (signed out) is served from Vercel's CDN, not rendered per request.

- Move the guest landing to its own route `app/welcome/page.tsx` (renders `<Landing />`),
  `export const dynamic = 'force-static'`. The `?guest=failed` message moves to a tiny client
  component that reads `useSearchParams()` inside `<Suspense>`, so the page stays static.
- Add `proxy.ts` (Next 16 name for middleware), matcher `['/']` only:
  - if guest mode is on and the request has no Better Auth session cookie
    (`better-auth.session_token` or `__Secure-better-auth.session_token`), rewrite to
    `/welcome`;
  - otherwise do nothing (the existing dynamic `/` decides Home, reviewer desk or sign-in).
  - The proxy only checks that a cookie exists; it does not trust it. A stale or forged cookie
    just falls through to the dynamic page, which verifies the session as today.
- Guest mode flag in the proxy: read `process.env.RECALL_GUEST_MODE` (available to proxy at
  runtime). Without it the proxy is a no-op.
- Headers: in `next.config.ts` add a rule for `/welcome` with
  `Cache-Control: public, max-age=0, s-maxage=3600, stale-while-revalidate=86400`, placed so it
  overrides the global `private, no-store` for that path only (Next applies the last matching
  header with the same key; verify with `curl -I` on a preview deploy). Keep all security
  headers.
- The Start form keeps posting to `/start`; after the 303 the browser has a cookie and `/` is
  dynamic.
- Tests: guest browser test still sees the heading and Start with JavaScript off;
  new check that `/welcome` responds with the public cache header and `/` with a session
  cookie does not; `x-vercel-cache: HIT` on a second request (preview deploy, manual).

Risk: a signed-in user whose cookie expired sees `/` → dynamic page → sign-in/landing as today.
Rollback: delete `proxy.ts`.

### 1.2 Instant feedback on navigation (`loading.tsx`)

- Add `loading.tsx` to `app/(student)/progress`, `practice`, `diagnostic`, `recheck`, `blind`,
  `hunt`, `study`, `log`, `traps`, `settings` and one for `/`: a skeleton in the marked-script
  style (ruled lines, grey bars), no data. Next shows it immediately on a client navigation,
  so a tap always responds within a frame even on a slow network.
- Shared component `components/ui/Skeleton.tsx`; respects `prefers-reduced-motion`.
- Test: Playwright throttled navigation shows the skeleton (`aria-busy="true"`).

### 1.3 Streaming Home

Database work is now ~10 ms, so the gain is small; do it only if RUM shows Home TTFB above
~300 ms p75 from India.
- Split `app/page.tsx` student branch: the headline + buttons render from `progress()` (fast),
  forecast/register/paper/notes in `<Suspense>` boundaries fed by `home()` and `overview()`.
- Keep one transaction per RPC as today.

### 1.4 Faster Check

What can be instant without the key:
- On Check: immediately lock the options, show the chosen bubble inked and a "marking…" pen
  stroke in the verdict slot (`aria-live` polite), before the server replies. Already partly
  there (`loading` on the button); make the question area itself respond.
- Start the request on `pointerdown` of Check instead of `click` (saves the tap duration,
  ~80–120 ms on phones). Guard: if the pointer leaves the button before `pointerup`, the answer
  is already recorded, so only do this when the selection and confidence are already set and
  the button is enabled; keep `click` as the keyboard path. Decide after RUM; it changes when
  the answer is committed.
- Warm the connection: on entering a quiz, fire a no-op `pingAction()` (session check only) so
  the first Check does not pay a cold function or a suspended database. Cheap; cancels nothing.

### 1.5 Database connections and wake-ups (owner settings)

- Switch `DATABASE_AUTH_URL` and `DATABASE_REVIEW_URL` in Vercel to the pooled host
  (`ep-…-pooler…`). The app uses only transaction-local `set_config`, which PgBouncer
  transaction mode supports. Better Auth uses plain queries. Test on a preview deploy first:
  sign in, answer, Home, sign out.
- Keep `max: 4` per instance.
- Free plan suspends after 5 minutes. Options: (a) paid plan with suspend disabled (best);
  (b) accept it; (c) a keep-warm cron is not recommended on the free plan (it spends the
  monthly compute allowance).

### 1.6 Smaller items

- `app/layout.tsx`: preload only the fonts used above the fold (Source Serif 4 and Inter are
  variable woff2 via `next/font/local`, already self-hosted; check `display: swap` and that
  Caveat is not preloaded).
- Images: none of note.
- Keep `no-store` on student pages (shared phones; back button must not show another
  person's data). This also disables the back/forward cache there, deliberately.

## Phase 2: installable offline app with an answer outbox

Goal: a student with no signal can keep answering today's paper; answers are marked when they
reconnect. Daily practice only. Baseline, recheck, blind spots, subject practice, study cards
and GT logging stay online-only (integrity, or they need fresh server data).

### 2.1 Service worker

- Hand-written `public/sw.js` (small and auditable) or Serwist; prefer hand-written.
- Registered from a client component in `app/layout.tsx`, only in production and only when
  guest mode or a student session is active.
- Caches: Next static assets (`/_next/static/*`, immutable, cache-first), fonts, icons,
  `manifest.json`, and one offline page `/offline` (static client page). Never caches HTML or
  RSC responses of student pages, server action responses, or anything with `no-store`.
- Navigation fallback: if a navigation request fails (offline), serve `/offline`.
- Versioned cache names; `activate` deletes old caches; `skipWaiting` only after the user is
  between questions (message from the page). Kill switch: a `sw.js` that unregisters itself
  and clears caches, deployable in one commit.
- Scope `/`; exclude `/api/auth/*`, `/start`, `/review*`, `/readiness`, `/lab`, `/kit`.

### 2.2 Offline paper storage (IndexedDB)

- Small wrapper `lib/client/store.ts` over IndexedDB (no library, or `idb-keyval`).
- When `/practice` loads online, the client saves today's set: `{userKey, day, items}` where
  items are exactly the `QuizItem`s already sent to the page (stem, options, subject, title,
  review basis; no key, no rationale). `userKey` = a hash of the session's user id provided by
  the server in the page props, so two people on one phone never see each other's paper.
- Keep only today's and yesterday's sets; delete older on write.
- Cleared on sign-out, on "Delete all my data", and when the stored `userKey` differs from the
  current session.
- Storage estimate: 20 questions ≈ 20–40 KB.

### 2.3 Offline flow

- `/offline` (static, client-only) reads today's set from IndexedDB and runs a variant of
  `QuizFlow` with an `offline` flag:
  - Check records the answer in the outbox and shows "Saved. Marked when you're back online."
    instead of ✓/✗; the miss picker is not shown (needs the verdict).
  - Next works as now. Summary shows "N answers waiting to be marked".
- When the page is online again (`online` event, `visibilitychange`, app start), the outbox is
  flushed in order through a new server action `answerBatchAction(answers[])` (max 50), each
  with its existing request key. The server runs the same `traps.answer` per item inside one
  transaction per item (so one failure does not drop the rest) and returns graded results; the
  client then shows a "Marked: 14/20" card with the verdicts and rationales.
- Background Sync API is used where available (Chrome/Android); iOS Safari has none, so the
  page-driven flush is the main path.

### 2.4 Server changes for the outbox

- `answerBatchAction` validates each entry like `answerAction`; caps batch size; refuses modes
  other than `daily`.
- Request keys make resends safe (PR #5): a flushed answer that already reached the server
  returns the stored result, never a second attempt.
- Answer time: the server records its own time (`clock_timestamp()`), as now. An answer given
  offline on day 1 and flushed on day 2 counts on day 2 for streak and scheduling. Accept this
  for v1 and say so in the UI ("counts when it reaches Recall"). Trusting a client timestamp
  would let streaks be faked; revisit only if students complain.
- Items quarantined or retired while offline: `traps.answer` raises `item not available`;
  the flush marks that answer as dropped and tells the student ("taken out for review, not
  counted").
- Daily limit (600/day) applies at flush time; excess answers are dropped with a message.

### 2.5 Install prompt and manifest

- Update `public/manifest.json` colours to the white paper theme (#FFFFFF), add PNG icons
  (192, 512, maskable) since some Android launchers ignore SVG.
- A quiet "Install Recall" item in Settings using `beforeinstallprompt` where supported.

### 2.6 Tests

- Unit: outbox queue (ordering, retries, request-key reuse, per-user isolation, clearing).
- PGlite: `answerBatchAction`'s SQL path, duplicates via request key, quarantined item in a
  batch, cap.
- Playwright: go offline (`context.setOffline(true)`), answer 3 questions, reload, see them
  pending, go online, see them marked; sign out clears the store; a second guest on the same
  browser sees no previous paper.
- Manual: Android Chrome install, airplane mode, iOS Safari add-to-home-screen.

Risks: service worker bugs can pin users to an old build (mitigated by versioning and the
kill switch); storage eviction on iOS after 7 days of no use (only a cache, so harmless).

## Phase 3: instant stats from a local cache (only if RUM asks for it)

- Store the last `home()` and `progress()` JSON in IndexedDB after each online render.
- On navigation to `/` or `/progress`, render from the cache immediately (marked "updating")
  and replace with the server render when it arrives. Requires moving those pages to a client
  shell that fetches via a route handler, which undoes part of the server-component design;
  that cost is why this phase waits for evidence.

## Rejected

- Grading in the browser (keys in the browser), see principle 1.
- A full sync engine (ElectricSQL, Zero, PowerSync, PGlite in the browser): single-user data,
  keys must stay server-side, and the bank must not be copied to clients. Revisit only for
  collaborative features.
- Enabling Better Auth's session cookie cache: saves ~2 ms in-region but delays revocation.

## Order and size

| Step | Size | Depends on |
|---|---|---|
| 0.1 RUM, 0.2 server timing, 0.3 perf script | S | owner enables Speed Insights |
| 1.1 static landing | S | — |
| 1.2 loading skeletons | S | — |
| 1.4 Check feedback + warm-up ping | S | — |
| 1.5 pooled host | XS (owner) | preview deploy test |
| 1.3 streaming Home, 1.4 pointerdown | S | RUM data |
| 2.x offline outbox | M–L | 1.x merged |
| 3 local stats cache | M | RUM data |

Each step ships as its own PR with tests; database changes only in 2.4 (if any; the batch
action can reuse `traps.answer`), rehearsed and applied with the owner's OK.
