# Speed and offline plan

Status: v2, 10 Dec 2026. v1 was reviewed by a separate agent against the code and the vendored
Next 16.5 and Better Auth 1.7.29 sources; every finding is folded in below (see "Changes after
review" at the end). Nothing here is built yet.

## Where we are

- App on Vercel `sin1`, Postgres on Neon `ap-southeast-1` (same region, 1–2 ms per round trip).
- PR #8 stored the release gate in `traps.published`. Database time per click is now about
  20 ms (answer), 9 ms (Home data), 31 ms (today's paper).
- From a US test machine: Check click ≈ 0.83 s on screen, server reply ≈ 320 ms, of which
  roughly 250–300 ms is network. From India we expect ~100–200 ms, but have no real-user data.
- Every request: Better Auth session lookup (cookie cache off on purpose, so revocation is
  immediate) + an active-account check + one transaction per RPC.
- `next.config.ts` sends `Cache-Control: private, no-store` on every path.
- `/` (`app/page.tsx`, `force-dynamic`) serves the landing, student Home or reviewer desk by
  session.
- `QuizFlow` holds the whole set in memory, so Next is instant; only Check waits for the server.
- Free Neon plan: the database suspends after 5 idle minutes; the next click waits ~0.5–1 s.

## Principles

1. Answer keys and rationales never reach the browser before the answer is recorded (keeps the
   baseline and recheck honest; with 4 options no hash hides a key).
2. The bank is not synced to browsers (copying risk; tens of MB at 30k questions).
3. The server is the source of truth. Browser storage is a cache or an outbox, never the record.
4. Nothing makes a quarantined or retired question reachable again.
5. Measure before building: later phases are gated on real-user data.

## Phase 0: measure (first)

**0.1 Real-user monitoring.** Add `@vercel/speed-insights` (`<SpeedInsights />` in
`app/layout.tsx`); owner enables it in the Vercel project. Route names and timings only.

**0.2 Server timing, as log lines.** Server components cannot set response headers (`headers()`
is read-only), so no `Server-Timing` header on pages. In `asVerified` (`lib/session.ts`) time
the session lookup, pool connect and query, and write one structured log line per server action
and page: `{route|action, ms_auth, ms_connect, ms_db, ms_total}`. Durations only; no SQL,
arguments or user ids.

**0.3 Check-to-verdict timing from the client.** INP only covers the next paint (the button's
loading state), so it misses the wait for the verdict, the main complaint. In `QuizFlow.check()`
measure `performance.now()` from Check to verdict and send it with the next `answerAction` call
(an optional `clientMs` field, range-checked, logged with 0.2's line, never stored in the
database). Report p50/p75 by country from Vercel logs.

**0.4 Performance check script.** `ops/perf-check.mjs`: with student claims set in a rolled-back
transaction, time `select traps.home()`, `traps.daily()`, `traps.progress()`,
`traps.overview()` and one `traps.answer()` (plain timing; `explain analyze` on security-definer
plpgsql shows only a wrapper node). Fail above budget: home 50 ms, daily 80 ms, answer 50 ms.
Run on a Neon branch before releases that change SQL; document in `docs/OPERATOR-RUNBOOK.md`.

Acceptance: a week of data giving p75 Check-to-verdict, p75 INP and TTFB for `/`, `/practice`,
`/diagnostic`, from India.

## Phase 1: quick wins

### 1.1 Static landing page, cached at Vercel's edge only

- New route `app/welcome/page.tsx` rendering `<Landing />`. No `force-static` and no dynamic
  APIs, so it prerenders as static. The `?guest=failed` notice moves to a small client component
  that reads `location.search` in an effect (under static rendering `useSearchParams()` is empty).
- `proxy.ts` (Next 16's middleware), `matcher: ['/']`:
  - if `RECALL_GUEST_MODE === '1'` and `getSessionCookie(req)` from `better-auth/cookies` finds
    no session cookie (it checks both `__Secure-better-auth.session_token` and the plain name),
    rewrite to `/welcome`, copying `req.nextUrl.search` so `?guest=failed` survives;
  - otherwise pass through; the dynamic `/` still verifies the session. The cookie test is only
    a routing hint, never trusted.
- Caching. `next.config.ts` headers run before the proxy and match the incoming path, so a
  rewritten `/` still gets `private, no-store` from the global rule, which is what we want for
  browsers (a signed-in user must never get a cached landing). Edge caching is added only on the
  rewrite response: the proxy sets `Vercel-CDN-Cache-Control: s-maxage=3600,
stale-while-revalidate=86400` there. Browsers and other proxies keep seeing `no-store`.
  Verify on a preview deploy that Vercel's cache key does not mix cookie and no-cookie requests
  (the proxy runs before the cache lookup on Vercel; confirm with `x-vercel-cache` on `/` with
  and without a session cookie). If that cannot be confirmed, ship 1.1 without the CDN header:
  the prerendered `/welcome` alone already removes the per-request render and database calls.
- Every `/` request now runs the proxy; it is a cookie check (sub-millisecond), measured in 0.2.
- Tests: guest browser test unchanged (heading and Start with JavaScript off); new Playwright
  checks against `/` itself: without a cookie it shows the landing with `no-store` for the
  browser; with a guest session it shows Home; `/?guest=failed` shows the notice.
- Rollback: delete `proxy.ts`.

### 1.2 Loading skeletons

- `loading.tsx` for the student routes and `/`: a marked-script skeleton (ruled lines, grey
  bars, `aria-busy="true"`), shared `components/ui/Skeleton.tsx`, respects reduced motion.
- With a `loading.tsx`, `<Link>`s to dynamic routes prefetch down to that boundary, which runs
  the `(student)` layout's `myRole()` (session + account check + transaction). BottomNav and
  TopNav would trigger that for 4 links on every page view. Set `prefetch={false}` on the nav
  links: the skeleton still appears the moment a tap starts navigating, without the extra
  load. In-page CTAs keep default prefetch.
- Test: throttled navigation shows the skeleton.

### 1.3 Streaming Home (only if 0.x shows Home TTFB p75 > 300 ms from India)

- Headline and buttons from `progress()`; forecast, register, paper and notes in `<Suspense>`.
- Also consider fetching Home's three RPCs in one transaction: today they run in parallel with
  `myRole()` against a pool of 4, so concurrent requests on one instance queue for connections.

### 1.4 Check feedback

- On Check, lock the options at once, ink the chosen bubble and show a "marking…" pen stroke
  in the verdict slot (`aria-live="polite"`) until the reply.
- No warm-up ping (the page render just warmed the function and database, and server actions
  run one at a time, so a slow ping would delay the first Check). Instead, on
  `visibilitychange` back to visible after more than 4 minutes hidden, quietly call a no-op
  `pingAction()`, which is when the database may be suspended.
- Keep Check on `click` (a scroll that starts on the button must never commit an answer).

### 1.5 Auto-retry when the signal drops (new; the cheap version of offline)

Patchy signal is more common than being fully offline in India. When `answerAction` fails with
a network error (not a server refusal):

- keep the question, the choice and the request key QuizFlow already holds;
- show "No signal. Your answer is kept and will be sent when you're back." with a Retry button;
- retry automatically on the `online` event and on `visibilitychange`; the request key makes a
  resend safe, never a second answer;
- block Next until it is sent (no queue, no storage, nothing to sync later).
  Tests: Playwright `context.setOffline(true)` during Check, then back online: one attempt
  recorded, verdict shown.

### 1.6 Database connections (owner settings plus one code change)

- Switch `DATABASE_AUTH_URL` and `DATABASE_REVIEW_URL` to Neon's pooled host. Safe: the app
  uses transaction-local `set_config` and `pg_advisory_xact_lock`, and the auth role's
  `search_path` is a role setting. Test on a preview deploy (sign in, answer, Home, sign out).
- Add `attachDatabasePool(pool)` from `@vercel/functions` for both pools so Fluid compute
  closes idle clients before an instance is suspended.
- Free plan suspend: paid plan with suspend off is the fix; a keep-warm cron is not
  recommended on the free plan.

### 1.7 Small items

- `app/layout.tsx`: set `preload: false` on the Caveat faces (only short handwritten marks;
  `next/font/local` preloads by default).
- iOS home-screen icon: add a 180×180 PNG `apple-touch-icon`; SVG is not supported there
  (today `apple: '/icon.svg'`).
- Keep `no-store` on student pages. Chrome may still back/forward-cache some `no-store` pages
  but drops them when cookies change; sign-out changes cookies, so another person never sees
  the previous one's page. Add a test: sign out, press Back, no student data.

## Phase 2: offline paper (gated)

Build only if 1.5's logs show students failing to send answers for longer than a few minutes
(i.e. real offline use), or the owner asks for it. Size: L.

### 2.1 Transport: a route handler, not a server action

Server action ids change with every build, and `/offline` would run cached code from an older
build, so a flush after any deploy would fail ("Failed to find Server Action"); Vercel's skew
protection is a paid feature. A service worker cannot call server actions at all.

- `POST /api/answers/batch` (route handler, fixed URL), body
  `{v: 1, userKey, answers: [{itemId, chosen, confidence, requestKey, day}]}`, max 50.
- Same-site check copied from `app/start/route.ts` (`Sec-Fetch-Site`, with the `Origin`
  fallback) and `Content-Type: application/json` required; route handlers do not get server
  actions' origin checks.
- Session from the cookie as everywhere else. `userKey` must equal the current session's key
  (an HMAC of the user id with the auth secret); on mismatch refuse the whole batch, so queued
  answers never land in a different account (lost cookie, a second person tapping Start).
- Each answer goes through `traps.answer` in its own transaction (one failure does not drop the
  rest); the response returns graded results per request key.

### 2.2 `traps.answer` change (migration)

- Move the request-key lookup to the top, before the published and range checks, so a resend
  of an answer that was recorded and then quarantined returns the stored result instead of
  "item not available" (which would tell the student "not counted" when it was).
- New column `traps.attempts.offline boolean not null default false`, set by the batch route.
- Offline attempts count for accuracy and scheduling but not for clearing a trap concept
  ("cleared" needs an online, committed-at-once answer), since queued answers can be edited in
  devtools before they are sent. Rehearse, then apply with the owner's OK.

### 2.3 Storage (IndexedDB)

- Wrapper `lib/client/store.ts` (no library or `idb-keyval`).
- When `/practice` loads online, save `{userKey, day: traps.today(), items}` where items are the
  `QuizItem`s already on the page (no keys, no rationales). Only today's set; nothing older.
- Mark an item answered in the store the moment an online Check succeeds, and on `/offline`
  offer only unanswered items from a set whose `day` is today (by the server's India-time day
  saved with it). Never re-ask a question whose key the student has seen.
- Outbox entries keep their request key and the set's `day`.
- Clearing: on sign-out and "Delete all my data", first warn if answers are waiting ("3 answers
  have not reached Recall yet. Delete them?"), then clear. Clear automatically if the stored
  `userKey` differs from the current session's.
- Not a safe store: iOS may evict storage for sites unused for 7 days, which would delete
  unsent answers. Say so in the offline screen.

### 2.4 Service worker

- Serwist (precache manifest from the build, needed for `/offline`'s hashed chunks); confirm
  it works with the project's build (Turbopack) first, otherwise webpack for production builds
  or a small post-build script that writes the manifest for a hand-written `public/sw.js`.
- Fetch handler: same-origin `GET` only; ignore RSC and prefetch requests, server actions,
  `/api/*`, `/start`, review routes. Cache static assets, fonts, icons and `/offline`.
  Never cache HTML or RSC of student pages.
- Navigation that fails offline falls back to `/offline`.
- Versioned caches, old ones deleted on `activate`; update when the user is between
  questions; kill-switch `sw.js` ready to deploy.

### 2.5 Offline flow

- `/offline` runs QuizFlow with an `offline` flag: Check queues the answer and shows "Saved.
  Marked when you're back online." No miss picker (needs the verdict).
- Flush on `online`, `visibilitychange`, app start, and before `/practice` renders (so
  `daily()` does not serve questions still in the queue). Background Sync where available
  (Chrome/Android), calling the same route.
- Results card: "Marked: 14/20", verdicts and rationales. Answers counted on the day they reach
  the server (server time; client timestamps would let streaks be faked). Quarantined items:
  "taken out for review, not counted"; over the daily limit: "not counted, limit reached".

### 2.6 Install

- Manifest colours to white paper (#FFFFFF); PNG icons 192, 512 and maskable.
- iOS: a home-screen app has its own cookies and storage, separate from Safari, so a guest who
  installs it starts as a new anonymous account with no progress. Before offering install on
  iOS, say this plainly; a way to carry progress over (a one-time transfer code) is a separate
  feature to decide with the owner.

### 2.7 Tests

- Unit: store and outbox (order, request-key reuse, per-user isolation, today-only, answered
  items never offered, warning before clearing).
- PGlite: batch path; request key replayed after quarantine returns the stored result;
  `offline` attempts do not clear concepts; user-key mismatch refused.
- Playwright: offline answering, reload, reconnect, marked results; deploy-skew simulation
  (old `/offline` bundle against a new server) still flushes; sign-out warning; second guest
  sees nothing.
- Manual: Android install and airplane mode; iOS add-to-home-screen behaviour.

## Phase 3: instant stats from a local cache (gated on 0.x data)

Cache the last `home()`/`progress()` JSON and render it immediately, replaced by the server
render. Needs a client shell over a route handler for those pages, which undoes part of the
server-component design, so only with evidence.

## Rejected

- Grading in the browser (keys in the browser).
- A full sync engine (ElectricSQL, Zero, PowerSync, PGlite in the browser).
- Better Auth's session cookie cache (saves ~2 ms, delays revocation).
- Check on `pointerdown` (a scroll could commit an answer).
- Warm-up ping on quiz start (see 1.4).
- Vercel Skew Protection as the outbox fix (paid; the route handler removes the need).
- Moving regions: Neon has no Mumbai region and the app is already beside the database.

## Order and size

| Step                                 | Size       | Gate                             |
| ------------------------------------ | ---------- | -------------------------------- |
| 0.1–0.4 measurement                  | S          | owner enables Speed Insights     |
| 1.1 static landing                   | S          | preview check of edge cache keys |
| 1.2 skeletons (nav prefetch off)     | S          | —                                |
| 1.4 Check feedback, 1.7 small items  | S          | —                                |
| 1.5 auto-retry on lost signal        | S          | —                                |
| 1.6 pooled host + attachDatabasePool | XS + owner | preview deploy test              |
| 1.3 streaming Home                   | S          | 0.x data                         |
| 2.x offline paper (incl. migration)  | L          | 1.5 logs or owner request        |
| 3 local stats cache                  | M          | 0.x data                         |

Each step is its own PR with tests. Database changes only in 2.2, rehearsed and applied with
the owner's OK.

## Changes after review

Blockers fixed: outbox moved from a server action to a fixed route handler (2.1); edge caching
done on the proxy's rewrite response instead of a path header that never applied to `/` (1.1);
offline storage is today-only and never re-asks answered questions (2.3).
Should-fix folded in: request-key lookup moved first in `traps.answer` (2.2); batches bound to
the account (2.1) and a warning before clearing unsent answers (2.3); `offline` flag and no
clearing from offline answers (2.2), flush before `/practice` (2.5); log lines instead of a
`Server-Timing` header (0.2); client Check-to-verdict timing (0.3); nav prefetch off with
skeletons (1.2); proxy keeps the query string, uses `getSessionCookie`, no `force-static`
(1.1); iOS storage, icon and separate-storage realities, precache manifest, fetch filtering
(2.4, 2.6, 1.7).
Simplifications: auto-retry on lost signal added as 1.5 and Phase 2 gated on its data; warm-up
ping and `pointerdown` dropped; Caveat preload off; `attachDatabasePool`; plain timing in the
perf script; bfcache test.
