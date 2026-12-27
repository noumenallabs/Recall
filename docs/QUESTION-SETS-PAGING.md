# Question sets: past the 20-question cap

Status: proposal, not built. Written 14 December 2026; revised the same day after review.

## 1. Problem

### What students see

Opening practice from the Questions tab (a subject, a concept row, "Random from all") always serves at most 20 questions. The end-of-set summary offers "Next 20 questions", and nothing on that path lets the student change the size.

### Why

- `traps.bank_set` (in `postgres/migrations/202612110300_question_bank.sql`) picks at random and stops at 20: `order by random() … limit 20`. This has been in place since PR #10 (10 December).
- The custom set builder on `/bank` does offer 10 / 20 / 30 / 50, but it is inside a collapsed "Build a custom set" section, so most students never find it.
- Today's paper is also 20 a day, but that comes from the student's daily size, a separate setting. This proposal leaves it alone.

### Defects found while checking

1. **"All" repeats questions.** Each set is a fresh random draw from the whole scope, so "Next 20" can serve questions the student answered a minute ago. "Unseen" and "Wrong" avoid this only because answering a question takes it out of the filter.
2. **The rules for which questions qualify are written out more than once.** `bank_set`, `bank_custom_set` and `bank_source_counts` each spell out the pool. When the baseline exclusion was added in PR #75, it had to be patched into two of them, and `bank_set` still lacks it. Counts and sets can drift apart.
3. **Skipping ahead by position isn't safe here.** Moving on by "skip the first 20" breaks as soon as the list changes under you. In "Unseen", every answer shrinks the list, so the next page would skip questions.

### Scale

Production has 38,107 published questions. The largest subject has 3,252.

## 2. Goals and non-goals

**Goals**

- A student can work through a subject, a concept or a custom scope without hitting a cap.
- No question repeats within one run, in any filter.
- A reload, a shared phone or an offline gap resumes the run at the question the student was on.
- Every count on screen ("N left", the source chips) equals what is actually served from the student's current place.
- The end-of-set summary, answer review and "why did you miss it" tags keep working.
- The student can choose the set size where they start practice, not only in the custom builder.

**Non-goals**

- An endless feed with no checkpoints. The summary and the miss tags need a set to end.
- Changing Today's paper or its daily size.
- Telemetry: none added (production telemetry needs owner approval and a retention period).

## 3. Proposed design

### 3.1 One definition of the pool

Add one database function that decides which questions qualify for a scope:

- the scope: a list of subjects, or one concept;
- the sources: unseen, wrong, guessed right, confident miss, due this week, saved, all;
- difficulty;
- published questions only;
- excluding questions held by the student's unfinished baseline or recheck.

Sets, source counts and "N left" all read from it. The Home queues already work this way (`traps.queue_items` feeds both `queue_counts` and `queue_set`), and that held up in tests.

### 3.2 A run: seeded order plus a position

- **Start of a run.** The server picks a random seed.
- **Order.** Questions are ordered by two 64-bit keys, `uuid_hash_extended(item_id, s)` with `s` taken from `hashtextextended(seed, 1)` and `hashtextextended(seed, 2)`, ties broken by `item_id`. That gives a shuffle that comes out the same every time for a given seed. (The first version used `md5(seed || item_id)`; 202612140700 replaced it because hashing ~38,000 ids with md5 cost about 45 ms a page.) The hash in a position is the two keys written as 32 hex characters, in an encoding whose text order matches key order.
- **Position.** A position is the hash and id of a question in that order. A page asks for questions strictly after a position (`(hash, item_id) > (marker_hash, marker_id)`), never "skip the first N".
- **Two positions, kept apart.**
  - The **fetch position**: the last question loaded into the client. It moves ahead with load-ahead and stays in memory only.
  - The **resume position**: the question just before the one on screen. It goes in the URL (`?run=<seed>&at=<hash>.<id>`), updated with `history.replaceState` as the student moves on. A reload resumes at the question the student was looking at, not at the end of what was preloaded.

What this gives:

| Property                                      | Why it holds                                                                                                 |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| No repeats within a run                       | The order is fixed for the whole run, and each page starts after the last one loaded.                        |
| No skips when the list shrinks                | A position is a point in the order, not a count, so answering "Unseen" questions doesn't shift it.           |
| No skips on reload                            | The URL holds the resume position, which never runs ahead of the screen.                                     |
| Answers waiting in the offline queue are safe | Questions answered offline but not yet saved sit before the resume position, so they aren't served again.    |
| A run can resume                              | The seed and resume position go in the URL.                                                                  |
| No new server-side state                      | A seed or position only names a place in the shuffle. It can't reveal answer keys or another student's data. |

**Known limit.** A question published during a run whose hash sorts before the student's position is not served in that run. It appears in the next run. This is accepted, and tested (section 5).

Server checks:

- Validate the seed (32 hex characters) and the position (32 hex characters, a dot, a UUID).
- Fetch size is fixed at 10 questions a page, independent of the checkpoint size, so each request stays small on patchy 4G.
- Keep the existing role check (`gate.role_of()`) and act as `gate.actor()`, as every student function does.

### 3.3 Counts from where the student is

- "N left" is the number of qualifying questions that sort after the resume position, computed by the same pool function. It is not the filter's total.
- Source chips before a run starts show the filter's total (the run has no position yet).
- Both come from the pool function in 3.1, so a count can't disagree with what is served.

### 3.4 Client: load ahead, checkpoint every N

- The question screen fetches the next page of 10 while the student is within 3 questions of the end of what is loaded, so there's no stop-and-load. Answer keys stay on the server, as now.
- After every N questions (10 / 20 / 50, default 20) the summary appears. **"Keep going"** is the primary button; "Stop here" is secondary.
- The summary covers that stretch, with one line for the run so far ("74 answered in this run").
- During the run the header shows "Question 34 · 1,218 left in Medicine".
- When the filter runs out, the run ends with the usual summary and a way on (next concept, other filters).
- The student's chosen N is saved with their other settings on the server, so it follows them between devices. It is not kept in browser storage.

### 3.5 Choosing the size

- Subject and concept pages get a "10 · 20 · 50" segmented control next to the start button, preselected to the student's saved N.
- The custom set builder keeps its sources and difficulty controls; its size becomes the checkpoint size and is the same saved N.

### 3.6 Screens it touches

- Subject and concept practice (`/bank/practice?subject=…`, `?concept=…`).
- "Random from all".
- The custom set builder.
- The "Retry now" button on a mistake's clearance page, which already opens concept practice.

## 4. Performance

- A page hashes the scope's rows, filters by position and sorts. The seed changes per run, so no index helps; every page is a scan of the scope.
- One subject is about 3,000 rows, joined to the student's latest answers. That should be cheap.
- A page from the whole bank (38,000 rows) should still be fine. Measure it on a Neon branch with copied production data before shipping, using `EXPLAIN ANALYZE` on the worst case: all subjects, "All", a student with many answers. Target: under 100 ms per page at p95.
- **Measured 14 December 2026** (production data on a Neon branch, the student with the most answers, warm runs; database time for one page's work):

  | Page                           | Before (202612140500) | After (202612140600) |
  | ------------------------------ | --------------------- | -------------------- |
  | One subject, "All" or "Unseen" | 16–33 ms              | 11 ms                |
  | Whole bank, "All"              | about 185 ms          | about 120 ms         |
  | Whole bank, "Unseen"           | about 1,250 ms        | about 120 ms         |

  The slow case came from the pool helpers being plpgsql functions returning every question's body, which Postgres builds in full before filtering. They are now plain SQL functions returning ids only, which the planner inlines; the page reads bodies for its own 10 rows. A SQL test checks the helpers stay inlinable.

  Timing the real public functions afterwards (not just their query) showed a bigger problem. The app reaches Postgres through a pooler, so server processes live long, and after five calls Postgres switched the functions' queries to a cached generic plan, planned without the student's filters: nested loops over every question. On production that made whole-bank pages and the pool counts about 1 s from the sixth call on, whatever the earlier rows say. 202612140700 fixes it and finishes the job:
  - `bank_page`, `bank_pool_count` and `bank_pool_source_counts` set `plan_cache_mode = force_custom_plan`, so every call is planned with its real arguments (a few ms of planning). A SQL test checks the setting stays.
  - The order uses the built-in uuid hash instead of md5 (see 3.2).
  - A covering index over question rows (`published_question_pool_idx`) lets the pool read ids without the wide published rows.
  - The run's working set holds only ids and keys, so it no longer spills to disk.

  Measured the same way, timing the public function call itself, ten calls in a row on one connection:

  | Call                                        | Production before 202612140700               | After       |
  | ------------------------------------------- | -------------------------------------------- | ----------- |
  | One subject page, "All" or "Unseen"         | 15–20 ms                                     | 25–30 ms    |
  | Whole-bank page, "All"                      | 120 ms, about 1,060 ms for the next page     | about 63 ms |
  | Whole-bank page, "Unseen"                   | about 1,000 ms                               | about 65 ms |
  | Whole-bank page, "Wrong" + "Due this week"  | about 900 ms                                 | about 35 ms |
  | Source counts, whole bank                   | 46 ms, then about 920 ms from the sixth call | about 31 ms |
  | "N left" count, whole bank, from a position | about 530 ms                                 | about 16 ms |

  One-subject pages are a little slower because they are now planned on every call; that buys never falling into the 1 s plan.

- **Fallback if it's too slow:** a `traps.runs` table that stores each run's order once. The client interface stays the same; only the database side changes.

## 5. Tests

**Database (PGlite, `tests/*-sql.test.mjs`)**

- Paging through a whole scope returns every question exactly once.
- The same seed gives the same order; a different seed gives a different order.
- Answering mid-run (including "Unseen") causes no skip and no repeat.
- "N left" after any position equals the number of questions the remaining pages serve.
- Held baseline and recheck questions never appear.
- A question published mid-run that sorts before the position is not served in that run, and is served in a new run.
- Another student's role can't read the pages. Bad seeds, bad positions and bad sizes are refused.

**Browser (Playwright)**

- Pick a size on the subject page, pass two checkpoints, and see no question twice.
- Reload mid-run after load-ahead has fetched the next page, and resume at the same question (not the end of the preloaded page).
- Stop at a checkpoint, and the summary shows only that stretch plus the run total.

## 6. Rollout

1. **Migration:** add the new functions alongside `bank_set`, `bank_custom_set` and `bank_source_counts`. Don't change or drop the old ones yet.
2. **App:** move the screens onto the new functions.
3. **Deploy:** apply the migration to production first, then approve the deploy (the same order as PR #75).
4. **Later migration:** drop the old functions once the deployed code no longer calls them. A deploy and its migration never need to land at the same moment.

## 7. Decisions

Recommended answers to the two open questions; confirm or change before building.

- **Default checkpoint size: 20, then the student's last choice.** Daily size answers a different question (how much to do today), and a large daily size would make checkpoints feel far apart.
- **"All" stays a shuffle.** Mixed-topic (interleaved) practice gives better long-term recall than blocked practice, and the schema has no syllabus order for concepts, so concept order would first need new content data. Revisit if a syllabus order is added.
