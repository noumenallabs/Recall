# Architecture (v3)

Rule: **the review gate lives in the database, not in app code.** App code changes daily; agents write most of it. The constraint that keeps unreviewed content away from students has to survive bad code, bad prompts and bad merges.

## 1. Stack

| Layer | Choice | Why |
|---|---|---|
| Web | Next.js (App Router, TypeScript), current stable | Server components for content pages, one codebase for mobile web and desktop |
| Data, auth, storage | Supabase: Postgres + Auth (email OTP) + Storage + RLS | Row-level security as the enforcement layer; India region if offered |
| Scheduling | `ts-fsrs` (MIT, FSRS v6), pinned version | Proven scheduler; don't invent one |
| Search | Postgres full-text search + `pg_trgm` + a `concept_synonyms` table (MI, STEMI, AF, etc.) | Exact drug and organism lookup matters more than semantic search at this scale; add `pgvector` only if measured search tasks fail |
| Workers | Python jobs in `/workers` (pre-check, stats, ingestion), run as Cloud Run Jobs or GitHub Actions, coordinated through a `jobs` table | Keeps heavy and risky work out of the web process |
| LLM calls | Server-side only; prompts versioned in `/prompts`; every output stored with model + prompt ID | Reproducible drafts, auditable pre-checks |
| Hosting | Vercel or Cloud Run for web | Either works; pick one and document it |
| Observability | Sentry + structured logs; product events in a first-party `events` table | No third-party trackers during the pilot |

Don't add a separate backend service (Spring or otherwise) unless a measured need appears. A modular monolith plus workers is enough well past the pilot.

## 2. Repo layout

```
/app                Next.js routes (student, reviewer, admin)
/lib                domain logic: scheduling, priority, experiment, content rendering
/supabase
  /migrations       schema, RLS, gate functions (CODEOWNERS: founder)
  /tests            pgTAP gate tests
  seed.sql          fixtures only; CI blocks writes to review/credential/planted tables
/workers            python: precheck, item_stats, ingestion adapters
/prompts            versioned drafting + precheck prompts
/analysis           pilot analysis (bootstrap CI)
/docs/medical       style guide, reference precedence (CODEOWNERS: founder + lead)
/registry           sources.csv import, permission evidence
PROJECT_STATE.md
```

**CODEOWNERS:** any change to `/supabase/migrations` touching gate functions, roles, grants or RLS, and anything under `/docs/medical`, needs the founder's approval to merge. Everything else can merge on green CI.

## 3. The gate (schema essentials)

```sql
create type item_kind   as enum ('question','note','card','case');
create type item_status as enum ('draft','in_review','approved','rejected');
create type risk_tier   as enum ('A','B','C');

create table items (
  id uuid primary key default gen_random_uuid(),
  kind item_kind not null,
  tier risk_tier not null default 'B',
  concept_ids uuid[] not null,
  current_version_id uuid,
  status item_status not null default 'draft',   -- written ONLY by recompute_status()
  quarantined boolean not null default false,
  retired boolean not null default false,
  holdout boolean not null default false,        -- pilot: never served before day-30 test
  created_at timestamptz not null default now()
);

create table item_versions (                      -- immutable
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references items(id),
  content jsonb not null,
  content_hash text not null,
  author_kind text not null check (author_kind in ('agent','reviewer','lead')),
  author_id uuid,
  model text, prompt_version text, sources_consulted text[],
  created_at timestamptz not null default now(),
  unique (item_id, content_hash)
);

create table reviewer_credentials (               -- private: admin only
  user_id uuid primary key references auth.users(id),
  council text not null, registration_no text not null, specialty text not null,
  credential_verified_at timestamptz,             -- approvals count only when set
  verified_by uuid
);

create table reviews (                            -- insert-only
  id uuid primary key default gen_random_uuid(),
  item_version_id uuid not null references item_versions(id),
  reviewer_id uuid not null references reviewer_credentials(user_id),
  role text not null check (role in ('reviewer','lead')),
  decision text not null check (decision in ('approve','request_changes','reject')),
  checklist jsonb not null,
  seconds_spent int not null check (seconds_spent >= 0),
  created_at timestamptz not null default now(),
  unique (item_version_id, reviewer_id)
);

create table planted_items (                      -- lead/admin only; agent has no grant
  item_version_id uuid primary key references item_versions(id),
  error_note text not null,
  confirmed_by uuid not null
);

create table releases (
  id uuid primary key default gen_random_uuid(),
  approved_by uuid not null,                      -- must hold lead role (trigger)
  is_active boolean not null default false,
  manifest jsonb not null,                        -- item_version_id + content_hash + review ids
  created_at timestamptz not null default now()
);
create table release_items (
  release_id uuid references releases(id),
  item_version_id uuid references item_versions(id),
  primary key (release_id, item_version_id)
);
```

**Enforcement:**

1. **Immutable versions.** No `UPDATE`/`DELETE` grants on `item_versions` for any app role, plus a trigger that raises on update or delete.
2. **Insert-only reviews.** No `UPDATE`/`DELETE` grants on `reviews`. `agent_service` has no `INSERT` either. RLS allows `INSERT` only for the signed-in user's own `reviewer_id`, and only once their `credential_verified_at` is set. Unverified accounts can't review at all, so nothing needs to be "counted later".
3. **Status is computed, never written.** No role gets column-level `UPDATE` on `items.status`. An `AFTER INSERT` trigger on `reviews` calls `recompute_status(item_id)` (`SECURITY DEFINER`, owned by a dedicated `gate_owner` role). It sets `approved` only when the item's **current version** has:
   - at least the required approvals for its kind and tier (`03_MEDICAL_REVIEW.md` §4), from distinct reviewers whose `credential_verified_at` is set;
   - a lead approval where the tier requires it;
   - no `reject` or `request_changes` decision outstanding without a later lead decision;
   - no row in `planted_items`.
4. **Edits reset status.** A trigger on `items.current_version_id` (and on `tier`) sets status back to `in_review`.
5. **Release integrity.** A trigger on `release_items` rejects any version that isn't the item's current version, isn't `approved`, or is planted. Only a lead may create or activate a release.
6. **Students read through one door.** Students get no `SELECT` on `items`, `item_versions`, `reviews` or anything under `planted_items`/`reviewer_credentials`. They read the `published_items` view (or equivalent security-definer functions):

```sql
create view published_items as
select i.id, i.kind, i.tier, i.concept_ids, iv.id as version_id, iv.content
from releases r
join release_items ri on ri.release_id = r.id
join item_versions iv on iv.id = ri.item_version_id
join items i on i.id = iv.item_id
where r.is_active
  and i.current_version_id = iv.id
  and i.status = 'approved'
  and not i.quarantined and not i.retired and not i.holdout
  and not exists (select 1 from planted_items p where p.item_version_id = iv.id);
```

7. **Quarantine is instant.** Setting `quarantined = true` (by reports, stats jobs or reviewers) removes the item from the view on the next request. Clearing it requires a lead.

**Key custody (the human trust boundary):**
- The agent's workers connect as a custom Postgres role `agent_service`, with only the grants listed above. **The agent never receives the Supabase `service_role` key or the database owner password for production.** `service_role` bypasses RLS.
- The web app serves users with the anon key plus each user's session (RLS applies). Reviewer and lead actions run under their own sessions. No content-approval path needs `service_role`.
- The founder holds owner credentials in a secret store and rotates them if exposed.

## 4. Other core tables

```
sources, source_permissions          from sources.csv; evidence URLs for any status change
concepts(id, slug, name, system, subjects[], nmc_codes[], prerequisites[])
concept_synonyms(concept_id, term)
claims(id, concept_id, text, tier, superseded_by)
evidence_anchors(id, item_version_id|claim_id, source_id, locator, edition, added_by)
profiles(user_id, exam_target, exam_date, daily_minutes, resources_used[], consents jsonb)
attempts(id, user_id, item_version_id, chosen, correct, confidence, seconds, mode, created_at)
mistakes(id, user_id, attempt_id|external_miss_id, reason, student_corrected bool)
external_misses(id, user_id, concept_id, source_label, private_note, reason, created_at)
srs_state(user_id, concept_id, fsrs jsonb, due_at, provisional bool)
reports(id, user_id, item_version_id, type, text, status, triaged_by)
item_stats(item_version_id, n, p_correct, point_biserial, top_quartile_distractor, computed_at)
experiment_assignments(user_id, concept_id, arm, trigger, seed, assigned_at)
jobs(id, kind, payload, status, idempotency_key, run_log)
events(id, user_id, name, props jsonb, at)
audit_log(actor, action, target, at)
```

Personal tables cascade on user deletion. `item_stats` keeps only aggregates.

## 5. Learning logic

**Rating map** (configurable):

| Outcome | Confidence | FSRS rating | Notes |
|---|---|---|---|
| wrong | any | Again | creates or refreshes the concept card; logs a mistake |
| correct | guess | Again | marked `provisional`. A correct guess isn't knowledge |
| correct | unsure | Hard | |
| correct | sure | Good | |

`Easy` is unused in the pilot.

**Today queue** (reasons always shown):
1. Due concept cards, lowest retrievability first ("due: last missed 6 days ago").
2. New misses not yet scheduled ("new miss from your Marrow test").
3. Concepts with confidence mismatch, meaning sure-but-wrong ("you were sure and missed this twice").
4. Capped by the student's daily minutes.

Each review session for a concept serves an **unseen approved question** on that concept if one exists, otherwise the concept note as a recall prompt.

**Pilot instrumentation**
- When a concept is first missed (diagnostic, practice or external log), assign SYSTEM or CONTROL using per-student block randomization, so each student stays balanced. Store the seed.
- CONTROL concepts are excluded from Today, practice, search results and in-app notes until day 30. An external miss logged on a CONTROL concept is recorded and shows a "held back until day 30" message. The consent form explains that some topics are held back for 30 days.
- One approved question per concept is `holdout = true` and never served before the day-30 test.
- Day-30 test: every assigned concept's holdout, shuffled, untimed, feedback only after submission.
- `/analysis/pilot.py` computes per-student arm accuracy, the pooled difference, and a 95% bootstrap CI (10,000 resamples of students).

## 6. Reviewer and admin surfaces

Full interaction detail is in `06_UX.md` §5. This section lists only the data needs.

- **Reviewer queue:** filter by subject and tier; item view with the content, anchors (clickable), AI flags at the top, and the checklist form; automatic timer; blind second review. Works on a phone.
- **Lead console:** adjudication queue, planted-item management, release builder (diff since last release, manifest preview), quarantine resolution, credential verification.
- **Founder dashboard:** the signals in `03_MEDICAL_REVIEW.md` §12, plus pilot engagement.

## 7. Tests that must exist before M0 closes

pgTAP, in CI on every PR:

1. `agent_service` cannot `UPDATE items.status`.
2. `agent_service` cannot `INSERT` into `reviews`, or `SELECT` from `planted_items` or `reviewer_credentials`.
3. No role can `UPDATE` or `DELETE` `item_versions` or `reviews`.
4. Approvals from a reviewer without `credential_verified_at` don't count.
5. Status reaches `approved` only with the required approvals on the current version, across the full kind × tier matrix.
6. Approvals on an old version don't count after `current_version_id` changes; status resets.
7. A reject blocks approval until a lead decision.
8. A planted item can't enter a release and never appears in `published_items`.
9. A quarantined, retired or holdout item never appears in `published_items`.
10. The student role can't `SELECT` base content tables.
11. Only a lead can create or activate a release; non-approved versions are rejected.
12. User deletion cascades personal data and leaves `item_stats` aggregates.

Also in CI:
- A lint that fails if any seed or migration file inserts into `reviews`, `planted_items` or `reviewer_credentials`.
- A committed SQL query, run nightly in production, asserting zero published items below required approvals. It alerts the founder on any non-zero result.
- Unit tests for the rating map, Today priority and block randomization.
- Playwright end-to-end tests at mobile viewport: onboarding → diagnostic → practice with confidence → mistake log → external miss → Today queue → report issue; and reviewer: open item → checklist → decide.
- Accessibility check (axe) on core screens. Screenshots of real staging content attached to release PRs.

## 8. Environments and release

- **Local:** Supabase CLI. **Staging:** private, auth-gated, may contain drafts visible only to reviewers. **Production:** pilot students, published releases only.
- Release flow: agent prepares a release candidate → lead reviews the diff and approves in the console → manifest stored → activate. **Rollback** means re-activating the previous release.
- Backups on; restore drilled to staging before M3 and quarterly after.
- Performance: measure the first real baseline on a mid-range Android phone over 4G, then set budgets. Don't invent numbers up front.
