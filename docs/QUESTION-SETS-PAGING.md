# Question sets: past the 20-question cap

Status: proposal, not built. Written 14 December 2026.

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
- A reload, a shared phone or an offline gap resumes the run where it was.
- Every count on screen ("N left", the source chips) equals what is actually served.
- The end-of-set summary, answer review and "why did you miss it" tags keep working.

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
- excluding questions held by the student's unfinished baseline.

Sets, source counts and "N left" all read from it. The Home queues already work this way (`traps.queue_items` feeds both `queue_counts` and `queue_set`), and that held up in tests.

### 3.2 A run: seeded order plus a position

- **Start of a run.** The server picks a random seed.
- **Order.** Questions are ordered by `md5(seed || item_id)`, ties broken by `item_id`. That gives a shuffle that comes out the same every time for a given seed.
- **Pages.** Each page returns its questions and a position marker: the hash and id of the last question served. The next page asks for questions after that marker, not "skip the first N".

What this gives:

| Property | Why it holds |
|---|---|
| No repeats within a run | The order is fixed for the whole run, and each page starts after the last one served. |
| No skips when the list shrinks | The marker is a point in the order, not a count, so answering "Unseen" questions doesn't shift it. |
| Answers waiting in the offline queue are safe | Questions answered offline but not yet saved sit before the marker, so they aren't served again. |
| A run can resume | The seed and marker go in the URL. |
| No new server-side state | A seed or marker only names a position in the shuffle. It can't reveal answer keys or another student's data. |

Server checks:

- Validate the seed's format.
- Allow page sizes of 10, 20 or 50 only.
- Keep the existing role check (`gate.role_of()`) and act as `gate.actor()`, as every student function does.

### 3.3 Client: load ahead, checkpoint every N

- The question screen fetches the next page while the student is near the end of the current one, so there's no stop-and-load. Answer keys stay on the server, as now.
- After every N questions (10 / 20 / 50, default 20) the summary appears, with "Keep going" and "Stop here".
- When the filter runs out, the run ends with the usual summary and a way on (next concept, other filters).
- The student's chosen N is saved with their other settings on the server, so it follows them between devices. It is not kept in browser storage.

### 3.4 Screens it touches

- Subject and concept practice (`/bank/practice?subject=…`, `?concept=…`).
- "Random from all".
- The custom set builder. It keeps its sources and difficulty controls, and its size becomes the checkpoint size.
- The "Retry now" button on a mistake's clearance page, which already opens concept practice.

## 4. Performance

- One subject's page hashes about 3,000 rows and joins the student's latest answers. That should be cheap.
- A page from the whole bank (38,000 rows) should still be fine. Measure it on a Neon branch with copied production data before shipping, using `EXPLAIN ANALYZE` on the worst case: all subjects, "All", a student with many answers.
- **Fallback if it's too slow:** a `traps.runs` table that stores each run's order once. The client interface stays the same; only the database side changes.

## 5. Tests

**Database (PGlite, `tests/*-sql.test.mjs`)**

- Paging through a whole scope returns every question exactly once.
- The same seed gives the same order; a different seed gives a different order.
- Answering mid-run (including "Unseen") causes no skip and no repeat.
- Each count equals the number of questions served.
- Held baseline questions never appear.
- Another student's role can't read the pages. Bad seeds, bad markers and bad page sizes are refused.

**Browser (Playwright)**

- Pick a size, pass two checkpoints, and see no question twice.
- Reload mid-run and resume at the same question.
- Stop at a checkpoint, and the summary shows only that stretch.

## 6. Rollout

1. **Migration:** add the new functions alongside `bank_set`, `bank_custom_set` and `bank_source_counts`. Don't change or drop the old ones yet.
2. **App:** move the screens onto the new functions.
3. **Deploy:** apply the migration to production first, then approve the deploy (the same order as PR #75).
4. **Later migration:** drop the old functions once the deployed code no longer calls them. A deploy and its migration never need to land at the same moment.

## 7. Open questions for the owner

- Should the default checkpoint size be 20, or the student's daily size?
- Should "All" stay a shuffle, or follow concept order (a run through the subject as the syllabus orders it)?
