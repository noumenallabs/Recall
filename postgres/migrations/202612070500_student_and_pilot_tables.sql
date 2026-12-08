-- Recall v3 Student, Experiment, Telemetry & Cascade Migration
-- Implements 04_ARCHITECTURE.md §4 core tables and §7 test #12
-- (user deletion cascades personal data while preserving item_stats aggregates).

create table if not exists public.concepts (
  id text primary key,
  slug text not null unique,
  name text not null,
  system text not null default 'cardiovascular',
  subjects text[] not null default '{}',
  nmc_codes text[] not null default '{}',
  prerequisites text[] not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists public.concept_synonyms (
  concept_id text not null references public.concepts(id) on delete cascade,
  term text not null,
  primary key (concept_id, term)
);

create index if not exists idx_concept_synonyms_term_lower
  on public.concept_synonyms (lower(term));

create table if not exists public.student_profiles (
  user_id uuid primary key references app_auth.users(id) on delete cascade,
  exam_target text not null default 'BOTH' check (exam_target in ('NEET_PG', 'INI_CET', 'BOTH')),
  exam_date date,
  stage text not null default 'intern' check (stage in ('final_year', 'intern', 'post_intern', 'repeater')),
  daily_minutes int not null default 20 check (daily_minutes in (10, 20, 30, 45)),
  resources_used text[] not null default '{}',
  consents jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app_auth.users(id) on delete cascade,
  item_version_id uuid not null references public.item_versions(id),
  concept_id text not null references public.concepts(id),
  chosen text not null,
  correct boolean not null,
  confidence text not null check (confidence in ('sure', 'unsure', 'guess')),
  seconds int not null check (seconds >= 0),
  mode text not null check (mode in ('diagnostic', 'today', 'practice', 'day30')),
  created_at timestamptz not null default now()
);

create index if not exists idx_attempts_user_concept on public.attempts (user_id, concept_id, created_at desc);

create table if not exists public.external_misses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app_auth.users(id) on delete cascade,
  concept_id text references public.concepts(id),
  out_of_scope_topic text,
  source_label text not null,
  session_tag text,
  private_note text,
  reason text check (reason in ('didnt_know', 'confused', 'misread', 'forgot', 'guessed')),
  created_at timestamptz not null default now()
);

create table if not exists public.mistakes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app_auth.users(id) on delete cascade,
  concept_id text references public.concepts(id),
  attempt_id uuid references public.attempts(id) on delete cascade,
  external_miss_id uuid references public.external_misses(id) on delete cascade,
  reason text check (reason in ('didnt_know', 'confused', 'misread', 'forgot', 'guessed')),
  confused_with_concept_id text references public.concepts(id),
  student_corrected boolean not null default false,
  created_at timestamptz not null default now(),
  check (attempt_id is not null or external_miss_id is not null)
);

create table if not exists public.srs_state (
  user_id uuid not null references app_auth.users(id) on delete cascade,
  concept_id text not null references public.concepts(id) on delete cascade,
  fsrs jsonb not null,
  due_at timestamptz not null,
  provisional boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, concept_id)
);

create table if not exists public.experiment_assignments (
  user_id uuid not null references app_auth.users(id) on delete cascade,
  concept_id text not null references public.concepts(id) on delete cascade,
  arm text not null check (arm in ('SYSTEM', 'CONTROL')),
  trigger_source text not null check (trigger_source in ('diagnostic', 'practice', 'external')),
  seed text not null,
  assigned_at timestamptz not null default now(),
  primary key (user_id, concept_id)
);

create table if not exists public.student_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references app_auth.users(id) on delete set null,
  item_version_id uuid not null references public.item_versions(id),
  report_type text not null check (report_type in ('answer_wrong', 'explanation_unclear', 'outdated', 'typo', 'other')),
  text text,
  suggested_source text,
  status text not null default 'received' check (status in ('received', 'under_review', 'fixed', 'no_change')),
  resolution_note text,
  triaged_by uuid references app_auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Aggregate-only table: MUST survive user deletion (04_ARCHITECTURE.md §4, §7 #12).
create table if not exists public.item_stats (
  item_version_id uuid primary key references public.item_versions(id) on delete cascade,
  n int not null default 0 check (n >= 0),
  p_correct numeric(5,4),
  point_biserial numeric(5,4),
  top_quartile_distractor text,
  computed_at timestamptz not null default now()
);

create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued' check (status in ('queued', 'running', 'succeeded', 'failed')),
  idempotency_key text unique,
  run_log text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.product_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references app_auth.users(id) on delete cascade,
  name text not null,
  props jsonb not null default '{}'::jsonb,
  at timestamptz not null default now()
);

create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  actor text not null,
  action text not null,
  target text not null,
  at timestamptz not null default now()
);
