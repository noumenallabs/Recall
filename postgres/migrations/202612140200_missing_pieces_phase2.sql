begin;

-- Missing Pieces Phase 2 (docs/MISSING-PIECES-SPEC.md §5, D2, D4, D5)
-- 1. Saved bookmarks (traps.saved_items + toggle/list) (§5.1, D5)
-- 2. Option shares materialized table + refresh + >=50 floor (§5.4, D2)
-- 3. Multi-source & difficulty Set Builder (traps.bank_source_counts + traps.bank_custom_set) (§5.1, §5.2)
-- 4. Readiness by subject (traps.subject_readiness, Ready >=80%, Close 60-79%, Weak <60%, min 10) (§5.3, D4)
-- 5. Followable question issue reports (status timeline, optional note, reviewer updates, student view) (§5.5)

-- 1. Saved bookmarks (D5)
create table traps.saved_items (
 student_id uuid not null references gate.members(user_id),
 item_id uuid not null references gate.items(id) on delete cascade,
 saved_at timestamptz not null default clock_timestamp(),
 primary key (student_id, item_id)
);
create index saved_items_student_idx on traps.saved_items (student_id, saved_at desc);
revoke all on traps.saved_items from public, authenticated, anon, recall_web, recall_agent, recall_lead, recall_student, recall_auth_runtime;

create or replace function traps.toggle_saved_item(p_item uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare v_student uuid; v_deleted int;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 if not exists(select 1 from traps.published p where p.item_id = p_item and p.kind = 'question') then
  raise exception 'item not available' using errcode='55000';
 end if;
 delete from traps.saved_items where student_id = v_student and item_id = p_item;
 get diagnostics v_deleted = row_count;
 if v_deleted > 0 then
  return jsonb_build_object('saved', false);
 end if;
 insert into traps.saved_items(student_id, item_id) values (v_student, p_item) on conflict do nothing;
 return jsonb_build_object('saved', true);
end;
$$;

create or replace function traps.saved_item_ids() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 return coalesce((
  select jsonb_agg(s.item_id order by s.saved_at desc)
  from traps.saved_items s
  join traps.published p on p.item_id = s.item_id and p.kind = 'question'
  where s.student_id = gate.actor()
 ), '[]'::jsonb);
end;
$$;

-- 2. Option shares & difficulty (§5.4, D2: floor = 50 first attempts, student accounts only, excluding Hunt)
create table traps.option_shares (
 version_id uuid not null references gate.versions(id) on delete cascade,
 option_index int not null check (option_index >= 0 and option_index < 12),
 picks int not null default 0 check (picks >= 0),
 attempts int not null default 0 check (attempts >= 0),
 correct_picks int not null default 0 check (correct_picks >= 0),
 updated_at timestamptz not null default clock_timestamp(),
 primary key (version_id, option_index)
);
create index option_shares_version_idx on traps.option_shares (version_id);
revoke all on traps.option_shares from public, authenticated, anon, recall_web, recall_agent, recall_lead, recall_student, recall_auth_runtime;

create or replace function study_api.refresh_option_shares() returns int
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare v_rows int;
begin
 delete from traps.option_shares;
 with first_attempts as (
  select distinct on (a.student_id, a.version_id)
   a.student_id, a.version_id, a.choice_indices, a.chosen, a.correct
  from traps.attempts a
  join gate.members m on m.user_id = a.student_id and m.role = 'student'
  where a.version_id is not null and a.mode <> 'hunt'
  order by a.student_id, a.version_id, a.created_at asc, a.id asc
 ),
 totals as (
  select version_id, count(*)::int as attempts, count(*) filter (where correct)::int as correct_picks
  from first_attempts
  group by version_id
 ),
 expanded as (
  select fa.version_id,
   unnest(coalesce(fa.choice_indices, array[fa.chosen])) as option_index
  from first_attempts fa
 ),
 per_opt as (
  select version_id, option_index, count(*)::int as picks
  from expanded
  group by version_id, option_index
 )
 insert into traps.option_shares (version_id, option_index, picks, attempts, correct_picks, updated_at)
 select po.version_id, po.option_index, po.picks, t.attempts, t.correct_picks, clock_timestamp()
 from per_opt po
 join totals t on t.version_id = po.version_id;
 get diagnostics v_rows = row_count;
 return v_rows;
end;
$$;

-- Returns option shares ONLY when attempts >= 50 (D2). Otherwise null.
create or replace function traps.version_option_shares(p_version uuid) returns jsonb
language sql stable security definer set search_path=pg_catalog,gate,traps as $$
 with rows as (
  select option_index, picks, attempts, correct_picks
  from traps.option_shares
  where version_id = p_version
 )
 select case when coalesce((select max(attempts) from rows), 0) < 50 then null
 else jsonb_build_object(
  'attempts', (select max(attempts) from rows),
  'correctPct', round(((select max(correct_picks) from rows)::numeric / (select max(attempts) from rows)::numeric) * 100)::int,
  'shares', coalesce((
   select jsonb_agg(jsonb_build_object(
    'optionIndex', r.option_index,
    'picks', r.picks,
    'pct', round((r.picks::numeric / r.attempts::numeric) * 100)::int
   ) order by r.option_index)
   from rows r
  ), '[]'::jsonb)
 ) end
$$;

-- 3. Multi-source & difficulty Set Builder (§5.1, §5.2)
create or replace function traps.bank_source_counts(p_subjects text[] default null) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare v_student uuid; v_today date;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 v_today := traps.today();
 return (
  with pool as (
   select p.item_id, p.version_id, c.subject
   from traps.published p
   join traps.concepts c on c.concept_id = p.concept_id
   where p.kind = 'question'
     and (p_subjects is null or cardinality(p_subjects) = 0 or c.subject = any(p_subjects))
  ),
  latest as (
   select distinct on (a.item_id) a.item_id, a.correct, a.confidence
   from traps.attempts a
   where a.student_id = v_student
   order by a.item_id, a.created_at desc, a.id desc
  ),
  blind as (
   select item_id from traps.blind_spot_items(v_student)
  )
  select jsonb_build_object(
   'unseen', count(*) filter (where l.item_id is null)::int,
   'wrong', count(*) filter (where l.item_id is not null and not l.correct)::int,
   'guessed_right', count(*) filter (where l.item_id is not null and l.correct and l.confidence = 'guess')::int,
   'confident_miss', count(*) filter (where b.item_id is not null)::int,
   'due_week', count(*) filter (where s.due_on is not null and s.due_on <= v_today + 7)::int,
   'saved', count(*) filter (where sv.item_id is not null)::int,
   'all', count(*)::int
  )
  from pool p
  left join latest l on l.item_id = p.item_id
  left join blind b on b.item_id = p.item_id
  left join traps.item_schedule s on s.student_id = v_student and s.item_id = p.item_id
  left join traps.saved_items sv on sv.student_id = v_student and sv.item_id = p.item_id
 );
end;
$$;

create or replace function traps.bank_custom_set(
 p_subjects text[] default null,
 p_sources text[] default array['all'],
 p_difficulty text default 'any',
 p_limit int default 20
) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_today date;
 v_limit int;
 v_sources text[];
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 v_today := traps.today();
 v_limit := least(greatest(coalesce(p_limit, 20), 1), 50);
 v_sources := case when p_sources is null or cardinality(p_sources) = 0 then array['all'] else p_sources end;
 if exists(select 1 from unnest(v_sources) u(s) where u.s not in ('unseen','wrong','guessed_right','confident_miss','due_week','saved','all')) then
  raise exception 'invalid source filter' using errcode='22023';
 end if;
 if p_difficulty is null or p_difficulty not in ('any','easy','medium','hard') then
  raise exception 'invalid difficulty' using errcode='22023';
 end if;

 return coalesce((
  with pool as (
   select p.item_id, p.version_id, p.concept_id, p.body, c.subject
   from traps.published p
   join traps.concepts c on c.concept_id = p.concept_id
   where p.kind = 'question'
     and (p_subjects is null or cardinality(p_subjects) = 0 or c.subject = any(p_subjects))
  ),
  latest as (
   select distinct on (a.item_id) a.item_id, a.correct, a.confidence
   from traps.attempts a where a.student_id = v_student
   order by a.item_id, a.created_at desc, a.id desc
  ),
  blind as (
   select item_id from traps.blind_spot_items(v_student)
  ),
  diff as (
   select version_id, max(attempts) as attempts, max(correct_picks) as correct_picks
   from traps.option_shares
   group by version_id
  ),
  filtered as (
   select p.item_id, p.concept_id, p.body, random() as pick
   from pool p
   left join latest l on l.item_id = p.item_id
   left join blind b on b.item_id = p.item_id
   left join traps.item_schedule s on s.student_id = v_student and s.item_id = p.item_id
   left join traps.saved_items sv on sv.student_id = v_student and sv.item_id = p.item_id
   left join diff d on d.version_id = p.version_id
   where (
    'all' = any(v_sources)
    or ('unseen' = any(v_sources) and l.item_id is null)
    or ('wrong' = any(v_sources) and l.item_id is not null and not l.correct)
    or ('guessed_right' = any(v_sources) and l.item_id is not null and l.correct and l.confidence = 'guess')
    or ('confident_miss' = any(v_sources) and b.item_id is not null)
    or ('due_week' = any(v_sources) and s.due_on is not null and s.due_on <= v_today + 7)
    or ('saved' = any(v_sources) and sv.item_id is not null)
   )
   and (
    p_difficulty = 'any'
    or (coalesce(d.attempts, 0) >= 50 and (
     (p_difficulty = 'easy' and (d.correct_picks::numeric / d.attempts::numeric) > 0.70)
     or (p_difficulty = 'medium' and (d.correct_picks::numeric / d.attempts::numeric) between 0.50 and 0.70)
     or (p_difficulty = 'hard' and (d.correct_picks::numeric / d.attempts::numeric) < 0.50)
    ))
   )
   order by pick
   limit v_limit
  )
  select jsonb_agg(traps.question_view(f.item_id, f.concept_id, f.body) order by f.pick)
  from filtered f
 ), '[]'::jsonb);
end;
$$;

-- 4. Readiness by subject (§5.3, D4: Ready >=80%, Close 60-79%, Weak <60%, min 10 studied questions)
create or replace function traps.subject_readiness() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_today date;
 v_target date;
 v_horizon int;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 v_today := traps.today();
 select p.target_sitting into v_target from traps.prefs p where p.student_id = v_student;
 v_horizon := case
  when v_target is not null and v_target > v_today then least((v_target - v_today)::int, 365)
  else 30
 end;

 return coalesce((
  with pub as (
   select p.item_id, c.subject
   from traps.published p
   join traps.concepts c on c.concept_id = p.concept_id
   where p.kind = 'question'
  ),
  sched as (
   select s.item_id, s.interval_days, s.due_on,
    greatest(0, (v_today - (s.last_at at time zone 'Asia/Kolkata')::date)) as elapsed_today
   from traps.item_schedule s
   where s.student_id = v_student
  ),
  per_item as (
   select
    pub.subject,
    pub.item_id,
    s.item_id is not null as studied,
    (s.due_on is not null and s.due_on <= v_today) as due_now,
    -- FSRS-5 power-law retention curve projected to exam day: (1 + (19/81) * t / S)^(-0.5)
    -- where stability S is approximated from interval_days (at 90% target retention, S ≈ interval / 0.23456 * ... -> interval_days / 0.996 ≈ interval_days)
    case when s.item_id is null then null
    else power(1.0 + (19.0 / 81.0) * (s.elapsed_today + v_horizon)::numeric / greatest(s.interval_days, 1)::numeric, -0.5)
    end as projected_r
   from pub
   left join sched s on s.item_id = pub.item_id
  ),
  agg as (
   select
    subject,
    count(*)::int as total,
    count(*) filter (where studied)::int as studied,
    count(*) filter (where due_now)::int as due_now,
    case when count(*) filter (where studied) >= 10
     then round(avg(projected_r) filter (where studied) * 100)::int
     else null
    end as projected_recall
   from per_item
   group by subject
  )
  select jsonb_agg(jsonb_build_object(
   'subject', a.subject,
   'total', a.total,
   'studied', a.studied,
   'dueNow', a.due_now,
   'projectedRecall', a.projected_recall,
   'band', case
    when a.studied < 10 then 'insufficient'
    when a.projected_recall >= 80 then 'ready'
    when a.projected_recall >= 60 then 'close'
    else 'weak'
   end
  ) order by
   case
    when a.studied < 10 then 2
    when a.projected_recall < 60 then 0
    when a.projected_recall < 80 then 1
    else 3
   end,
   coalesce(a.projected_recall, 999) asc,
   a.subject asc
  )
  from agg a
 ), '[]'::jsonb);
end;
$$;

-- 5. Followable question issue reports (§5.5)
alter table traps.question_issues
 add column if not exists id uuid not null default gen_random_uuid(),
 add column if not exists status text not null default 'received' check (status in ('received','in_review','fixed','no_change')),
 add column if not exists note text check (note is null or char_length(note) <= 500),
 add column if not exists resolved_at timestamptz,
 add column if not exists resolution_note text check (resolution_note is null or char_length(resolution_note) <= 400),
 add column if not exists fixed_version_id uuid references gate.versions(id),
 add column if not exists reviewer_subject text;

create unique index if not exists question_issues_id_idx on traps.question_issues (id);

drop function if exists traps.report_question_issue(uuid, uuid, text);

create or replace function traps.report_question_issue(p_item uuid, p_version uuid, p_kind text, p_note text default null) returns boolean
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare v_student uuid; v_attempt bigint; v_note text;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 if p_kind is null or p_kind not in ('answer_key','wording','media','explanation') then
  raise exception 'invalid report category' using errcode='22023';
 end if;
 v_note := nullif(btrim(coalesce(p_note, '')), '');
 if v_note is not null and char_length(v_note) > 500 then
  raise exception 'note too long' using errcode='22023';
 end if;
 select a.id into v_attempt from traps.attempts a
 where a.student_id = v_student and a.item_id = p_item and a.version_id = p_version
 order by a.id desc limit 1;
 if v_attempt is null then raise exception 'no graded version to report' using errcode='55000'; end if;
 insert into traps.question_issues(student_id, attempt_id, item_id, version_id, kind, note)
 values(v_student, v_attempt, p_item, p_version, p_kind, v_note)
 on conflict (student_id, version_id, kind) do update
 set note = coalesce(excluded.note, traps.question_issues.note);
 return true;
end;
$$;

create or replace function traps.my_question_issues() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare v_student uuid;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 return coalesce((
  select jsonb_agg(jsonb_build_object(
   'id', r.id,
   'itemId', r.item_id,
   'versionId', r.version_id,
   'kind', r.kind,
   'status', r.status,
   'note', r.note,
   'createdAt', r.created_at,
   'resolvedAt', r.resolved_at,
   'resolutionNote', r.resolution_note,
   'fixedVersionId', r.fixed_version_id,
   'reviewerRole', case when r.reviewer_subject is not null and btrim(r.reviewer_subject) <> ''
     then 'A ' || lower(r.reviewer_subject) || ' reviewer'
     when r.status in ('in_review','fixed','no_change') then 'A subject reviewer'
     else null end,
   'stemPreview', left(coalesce(v.body->>'stem', ''), 140),
   'conceptTitle', c.title,
   'subject', c.subject
  ) order by r.created_at desc, r.id)
  from traps.question_issues r
  join gate.versions v on v.id = r.version_id
  left join traps.concepts c on c.concept_id = v.body->>'conceptId'
  where r.student_id = v_student
 ), '[]'::jsonb);
end;
$$;

create or replace function traps.resolved_issues_count() returns int
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 return (
  select count(*)::int from traps.question_issues r
  where r.student_id = gate.actor() and r.status in ('fixed','no_change')
 );
end;
$$;

-- Reviewer/lead action to advance or resolve a question issue (never exposes reviewer personal names).
create or replace function study_api.update_question_issue(
 p_issue_id uuid,
 p_status text,
 p_resolution_note text default null,
 p_fixed_version_id uuid default null,
 p_reviewer_subject text default null
) returns boolean
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
begin
 if gate.role_of() not in ('reviewer','lead_reviewer','admin') or gate.role_of() is null
    or not exists(select 1 from gate.members m where m.user_id = gate.actor() and m.credential_verified_at is not null)
 then raise exception 'not permitted' using errcode='42501'; end if;
 if p_status is null or p_status not in ('received','in_review','fixed','no_change') then
  raise exception 'invalid status' using errcode='22023';
 end if;
 update traps.question_issues
 set
  status = p_status,
  resolution_note = coalesce(nullif(btrim(coalesce(p_resolution_note, '')), ''), resolution_note),
  fixed_version_id = coalesce(p_fixed_version_id, fixed_version_id),
  reviewer_subject = coalesce(nullif(btrim(coalesce(p_reviewer_subject, '')), ''), reviewer_subject),
  resolved_at = case when p_status in ('fixed','no_change') then coalesce(resolved_at, clock_timestamp()) else null end
 where id = p_issue_id;
 if not found then raise exception 'issue not found' using errcode='55000'; end if;
 return true;
end;
$$;

revoke all on function
 traps.toggle_saved_item(uuid),
 traps.saved_item_ids(),
 study_api.refresh_option_shares(),
 traps.version_option_shares(uuid),
 traps.bank_source_counts(text[]),
 traps.bank_custom_set(text[], text[], text, int),
 traps.subject_readiness(),
 traps.report_question_issue(uuid, uuid, text, text),
 traps.my_question_issues(),
 traps.resolved_issues_count(),
 study_api.update_question_issue(uuid, text, text, uuid, text)
from public, authenticated, anon;

grant execute on function
 traps.toggle_saved_item(uuid),
 traps.saved_item_ids(),
 traps.bank_source_counts(text[]),
 traps.bank_custom_set(text[], text[], text, int),
 traps.subject_readiness(),
 traps.report_question_issue(uuid, uuid, text, text),
 traps.my_question_issues(),
 traps.resolved_issues_count()
to recall_web;

grant execute on function
 study_api.refresh_option_shares(),
 study_api.update_question_issue(uuid, text, text, uuid, text)
to recall_lead;

commit;
