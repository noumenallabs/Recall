begin;

-- Missing Pieces fixes (docs/MISSING-PIECES-SPEC.md §5.4, §7):
--   1. Option shares stay current without a scheduled job: a trigger counts each student's first
--      non-Hunt answer to a version as it is saved. study_api.refresh_option_shares() rebuilds both
--      tables from traps.attempts and stays as a repair tool.
--   2. The timed mock skips questions held for an unfinished baseline or recheck, like daily practice.
--   3. After submitting a mock, the student can review the questions they got wrong (key and
--      rationale, never before submission) and practise that mock's own Sure-and-wrong questions.

-- 1. Live option shares -------------------------------------------------------------------------

create table traps.option_share_totals (
 version_id uuid primary key references gate.versions(id) on delete cascade,
 attempts int not null default 0 check (attempts >= 0),
 correct_picks int not null default 0 check (correct_picks >= 0),
 updated_at timestamptz not null default clock_timestamp()
);
revoke all on traps.option_share_totals from public, authenticated, anon, recall_web, recall_agent, recall_lead, recall_student, recall_auth_runtime;

-- Looks up a student's earlier answers to the same version; the answer path already serialises per student.
create index if not exists attempts_student_version_idx on traps.attempts (student_id, version_id, id);

create or replace function traps.count_option_share() returns trigger
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
begin
 if new.version_id is null or new.mode = 'hunt' then return null; end if;
 if not exists (select 1 from gate.members m where m.user_id = new.student_id and m.role = 'student') then return null; end if;
 -- Only the first non-Hunt answer by this student to this exact version counts.
 if exists (
  select 1 from traps.attempts a
  where a.student_id = new.student_id and a.version_id = new.version_id and a.mode <> 'hunt' and a.id < new.id
 ) then return null; end if;

 insert into traps.option_share_totals as t (version_id, attempts, correct_picks)
 values (new.version_id, 1, case when new.correct then 1 else 0 end)
 on conflict (version_id) do update set
  attempts = t.attempts + 1,
  correct_picks = t.correct_picks + excluded.correct_picks,
  updated_at = clock_timestamp();

 insert into traps.option_shares as o (version_id, option_index, picks, attempts, correct_picks)
 select new.version_id, i, 1, 0, 0
 from (select distinct unnest(coalesce(new.choice_indices, array[new.chosen])) as i) x
 where i between 0 and 11
 on conflict (version_id, option_index) do update set
  picks = o.picks + 1,
  updated_at = clock_timestamp();
 return null;
end;
$$;

create trigger attempts_count_option_share
 after insert on traps.attempts
 for each row execute function traps.count_option_share();

-- Rebuilds both tables from traps.attempts (repair only; the trigger keeps them current).
create or replace function study_api.refresh_option_shares() returns int
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare v_rows int;
begin
 delete from traps.option_shares;
 delete from traps.option_share_totals;
 with first_attempts as (
  select distinct on (a.student_id, a.version_id)
   a.student_id, a.version_id, a.choice_indices, a.chosen, a.correct
  from traps.attempts a
  join gate.members m on m.user_id = a.student_id and m.role = 'student'
  where a.version_id is not null and a.mode <> 'hunt'
  order by a.student_id, a.version_id, a.id asc
 ),
 totals as (
  insert into traps.option_share_totals (version_id, attempts, correct_picks)
  select version_id, count(*)::int, count(*) filter (where correct)::int
  from first_attempts group by version_id
  returning version_id
 ),
 expanded as (
  select fa.version_id, unnest(coalesce(fa.choice_indices, array[fa.chosen])) as option_index
  from first_attempts fa
 )
 insert into traps.option_shares (version_id, option_index, picks, attempts, correct_picks)
 select version_id, option_index, count(*)::int, 0, 0
 from expanded where option_index between 0 and 11
 group by version_id, option_index;
 get diagnostics v_rows = row_count;
 return v_rows;
end;
$$;

-- Shares appear only from 50 first attempts (D2). Options nobody picked show 0%.
create or replace function traps.version_option_shares(p_version uuid) returns jsonb
language sql stable security definer set search_path=pg_catalog,gate,traps as $$
 select case when t.attempts is null or t.attempts < 50 then null
 else jsonb_build_object(
  'attempts', t.attempts,
  'correctPct', round(t.correct_picks::numeric * 100 / t.attempts)::int,
  'shares', coalesce((
   select jsonb_agg(jsonb_build_object(
    'optionIndex', o.option_index,
    'picks', o.picks,
    'pct', round(o.picks::numeric * 100 / t.attempts)::int
   ) order by o.option_index)
   from traps.option_shares o where o.version_id = p_version
  ), '[]'::jsonb)
 ) end
 from (select 1) one
 left join traps.option_share_totals t on t.version_id = p_version
$$;

-- Fill the tables from answers already saved.
select study_api.refresh_option_shares();

-- The builder's difficulty reads the live totals; held baseline questions stay out of custom sets.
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
     -- Questions held for an unfinished baseline or recheck are served only there.
     and not exists (
      select 1 from traps.diagnostics dg
      where dg.student_id = v_student and dg.finished_at is null and p.item_id = any(dg.item_ids)
     )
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
   select version_id, attempts, correct_picks from traps.option_share_totals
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


-- 2. The mock skips questions held for an unfinished baseline or recheck ----------------------

create or replace function traps.start_mock(p_profile text default 'neet-pg') returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_session traps.mock_sessions;
 v_target_total int;
 v_section_count int;
 v_sec_duration_min int;
 v_ids uuid[];
 v_versions uuid[];
 v_total int;
 v_sections jsonb := '[]'::jsonb;
 v_s int;
 v_base int;
 v_rem int;
 v_cursor int := 0;
 v_cnt int;
 v_total_duration_min numeric := 0;
 v_items jsonb;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 if p_profile is null or p_profile not in ('neet-pg','ini-cet') then
  raise exception 'invalid mock profile' using errcode='22023';
 end if;
 v_student := gate.actor();
 perform traps.lock_student(v_student);

 -- Resume an active unsubmitted session for this profile if still before deadline.
 select * into v_session
 from traps.mock_sessions ms
 where ms.student_id = v_student and ms.profile_id = p_profile
   and ms.submitted_at is null and ms.deadline_at > clock_timestamp()
 order by ms.started_at desc
 limit 1;

 if v_session.id is null then
  if p_profile = 'neet-pg' then
   v_target_total := 180; v_section_count := 5; v_sec_duration_min := 42;
  else
   v_target_total := 200; v_section_count := 4; v_sec_duration_min := 45;
  end if;

  select array_agg(x.item_id order by x.round, x.h, x.item_id),
         array_agg(x.version_id order by x.round, x.h, x.item_id)
  into v_ids, v_versions
  from (
   select p.item_id, p.version_id,
    md5(v_student::text || p.item_id::text || clock_timestamp()::text) as h,
    row_number() over (partition by c.subject order by md5(v_student::text || p.item_id::text || clock_timestamp()::text), p.item_id) as round
   from traps.published p
   join traps.concepts c on c.concept_id = p.concept_id
   where p.kind = 'question'
     -- Questions held for an unfinished baseline or recheck stay out of the mock, so the day-30
     -- comparison still measures first and second sightings of the same questions.
     and not exists (
      select 1 from traps.diagnostics d
      where d.student_id = v_student and d.finished_at is null and p.item_id = any(d.item_ids)
     )
   order by round, h, p.item_id
   limit v_target_total
  ) x;

  if v_ids is null or cardinality(v_ids) = 0 then
   raise exception 'no reviewed questions yet' using errcode='55000';
  end if;

  v_total := cardinality(v_ids);
  v_section_count := least(v_section_count, v_total);
  v_base := v_total / v_section_count;
  v_rem := v_total % v_section_count;

  for v_s in 0..(v_section_count - 1) loop
   v_cnt := v_base + case when v_s < v_rem then 1 else 0 end;
   v_total_duration_min := v_total_duration_min + greatest(1, round((v_cnt::numeric / (v_target_total::numeric / case when p_profile = 'neet-pg' then 5 else 4 end)) * v_sec_duration_min));
   v_sections := v_sections || jsonb_build_array(jsonb_build_object(
    'index', v_s,
    'label', 'Section ' || (v_s + 1),
    'startIndex', v_cursor,
    'endIndex', v_cursor + v_cnt
   ));
   v_cursor := v_cursor + v_cnt;
  end loop;

  insert into traps.mock_sessions(student_id, profile_id, deadline_at, item_ids, version_ids, sections)
  values (v_student, p_profile, clock_timestamp() + make_interval(mins => greatest(5, v_total_duration_min::int)), v_ids, v_versions, v_sections)
  returning * into v_session;
 end if;

 -- Key-free items with any saved mock_answers state merged.
 select coalesce(jsonb_agg(
  jsonb_build_object(
   'itemIndex', (u.ord - 1)::int,
   'itemId', u.item_id,
   'versionId', u.version_id,
   'subject', c.subject,
   'selectionKind', traps.question_selection_kind(v.body),
   'stem', v.body->>'stem',
   'options', (select jsonb_agg(o.opt->'text' order by o.ord)
     from jsonb_array_elements(v.body->'options') with ordinality as o(opt, ord)),
   'selectedIndices', coalesce(ma.selected_indices, '{}'::int[]),
   'confidence', ma.confidence,
   'marked', coalesce(ma.marked, false),
   'visited', coalesce(ma.visited, u.ord = 1)
  ) order by u.ord
 ), '[]'::jsonb)
 into v_items
 from unnest(v_session.item_ids, v_session.version_ids) with ordinality as u(item_id, version_id, ord)
 join gate.versions v on v.id = u.version_id
 left join traps.concepts c on c.concept_id = v.body->>'conceptId'
 left join traps.mock_answers ma on ma.session_id = v_session.id and ma.item_index = (u.ord - 1)::int;

 return jsonb_build_object(
  'sessionId', v_session.id,
  'profileId', v_session.profile_id,
  'startedAt', v_session.started_at,
  'deadlineAt', v_session.deadline_at,
  'serverNow', clock_timestamp(),
  'totalItems', cardinality(v_session.item_ids),
  'sections', v_session.sections,
  'items', v_items
 );
end;
$$;


-- Source counts use the same pool as the builder, so a chip's number is what the set can serve.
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
     and not exists (
      select 1 from traps.diagnostics dg
      where dg.student_id = v_student and dg.finished_at is null and p.item_id = any(dg.item_ids)
     )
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


-- 3. After a mock: review wrong answers, practise its confident misses ---------------------------

-- The questions answered wrong in a submitted mock, with the key and rationales. Never before submission.
create or replace function traps.mock_review(p_session_id uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare v_session traps.mock_sessions;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 select * into v_session from traps.mock_sessions ms
 where ms.id = p_session_id and ms.student_id = gate.actor();
 if not found or v_session.submitted_at is null then
  raise exception 'mock not submitted' using errcode='55000';
 end if;
 return coalesce((
  select jsonb_agg(jsonb_build_object(
   'itemIndex', g.item_index,
   'itemId', g.item_id,
   'title', g.title,
   'subject', g.subject,
   'stem', g.body->>'stem',
   'options', (select jsonb_agg(jsonb_build_object('text', o.opt->>'text', 'rationale', o.opt->>'rationale') order by o.ord)
     from jsonb_array_elements(g.body->'options') with ordinality as o(opt, ord)),
   'selectedIndices', to_jsonb(g.selected_indices),
   'answerIndices', to_jsonb(traps.question_answer_indices(g.body)),
   'confidence', g.confidence
  ) order by (g.confidence = 'sure') desc, g.item_index)
  from (
   select (u.ord - 1)::int as item_index, u.item_id, v.body,
    coalesce(c.title, v.body->>'title') as title, coalesce(c.subject, 'General') as subject,
    ma.selected_indices, ma.confidence
   from unnest(v_session.item_ids, v_session.version_ids) with ordinality as u(item_id, version_id, ord)
   join gate.versions v on v.id = u.version_id
   left join traps.concepts c on c.concept_id = v.body->>'conceptId'
   join traps.mock_answers ma on ma.session_id = v_session.id and ma.item_index = (u.ord - 1)::int
   where cardinality(ma.selected_indices) > 0
     and ma.selected_indices is distinct from traps.question_answer_indices(v.body)
  ) g
 ), '[]'::jsonb);
end;
$$;

-- A practice set of the questions this mock's student answered wrong while Sure, as currently
-- released (a withdrawn question is left out). Answers go through traps.answer like any practice.
create or replace function traps.mock_misses_set(p_session_id uuid, p_limit int default 20) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare v_session traps.mock_sessions; v_limit int;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 select * into v_session from traps.mock_sessions ms
 where ms.id = p_session_id and ms.student_id = gate.actor();
 if not found or v_session.submitted_at is null then
  raise exception 'mock not submitted' using errcode='55000';
 end if;
 v_limit := least(greatest(coalesce(p_limit, 20), 1), 50);
 return coalesce((
  select jsonb_agg(traps.question_view(q.item_id, p.concept_id, p.body) order by q.item_index)
  from (
   select (u.ord - 1)::int as item_index, u.item_id
   from unnest(v_session.item_ids, v_session.version_ids) with ordinality as u(item_id, version_id, ord)
   join gate.versions v on v.id = u.version_id
   join traps.mock_answers ma on ma.session_id = v_session.id and ma.item_index = (u.ord - 1)::int
   where ma.confidence = 'sure'
     and cardinality(ma.selected_indices) > 0
     and ma.selected_indices is distinct from traps.question_answer_indices(v.body)
   order by (u.ord - 1)
   limit v_limit
  ) q
  join traps.published p on p.item_id = q.item_id and p.kind = 'question'
 ), '[]'::jsonb);
end;
$$;

-- The recheck's "Sure at baseline, missed on day 30" list as a practice set. Same pairing rule
-- as traps.diagnostic_comparison: same item and same version in both checks.
create or replace function traps.recheck_dropped_set(p_limit int default 20) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare v_student uuid; v_base traps.diagnostics; v_recheck traps.diagnostics; v_limit int;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 select * into v_base from traps.diagnostics d where d.student_id = v_student and d.kind = 'baseline';
 select * into v_recheck from traps.diagnostics d where d.student_id = v_student and d.kind = 'recheck';
 if v_base.finished_at is null or v_recheck.finished_at is null then return '[]'::jsonb; end if;
 v_limit := least(greatest(coalesce(p_limit, 20), 1), 50);
 return coalesce((
  select jsonb_agg(traps.question_view(q.item_id, q.concept_id, q.body) order by q.ord)
  from (
   select p.item_id, p.concept_id, p.body, u.ord
   from unnest(v_base.item_ids) with ordinality u(item_id, ord)
   join traps.diagnostic_answers_with_conf(v_base) b on b.item_id = u.item_id
   join traps.diagnostic_answers_with_conf(v_recheck) r on r.item_id = b.item_id and r.version_id = b.version_id
   join traps.published p on p.item_id = b.item_id and p.kind = 'question'
   where b.confidence = 'sure' and not r.correct
   order by u.ord
   limit v_limit
  ) q
 ), '[]'::jsonb);
end;
$$;

-- §6.2 second trigger: offer the look-alike card once the student has missed either of its two
-- concepts twice within 30 days (the first trigger, a mixed_up tag, uses contrast_card_for_concept).
create or replace function traps.contrast_card_after_misses(p_concept text) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare v_student uuid;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 if p_concept is null or btrim(p_concept) = '' then return null; end if;
 v_student := gate.actor();
 return (
  select elem from jsonb_array_elements(traps.list_released_contrasts()) elem
  where (elem->>'conceptA' = p_concept or elem->>'conceptB' = p_concept)
    and (select count(*) from traps.attempts a
         where a.student_id = v_student and not a.correct
           and a.concept_id in (elem->>'conceptA', elem->>'conceptB')
           and a.created_at >= clock_timestamp() - interval '30 days') >= 2
  limit 1
 );
end;
$$;

revoke all on function
 traps.count_option_share(),
 traps.mock_review(uuid),
 traps.mock_misses_set(uuid, int),
 traps.recheck_dropped_set(int),
 traps.contrast_card_after_misses(text)
from public, authenticated, anon;

grant execute on function
 traps.mock_review(uuid),
 traps.mock_misses_set(uuid, int),
 traps.recheck_dropped_set(int),
 traps.contrast_card_after_misses(text)
to recall_web;

commit;
