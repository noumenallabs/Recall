begin;

-- Missing Pieces Phase 1 (docs/MISSING-PIECES-SPEC.md §4)
-- 1. Single-source-of-truth interval arithmetic: traps.next_interval + traps.preview_intervals (§4.4)
-- 2. Named revision queues with one shared definition: traps.queue_counts + traps.queue_set (§4.1)
-- 3. Concept clearance status & episode history: traps.concept_clearance (§4.3)
-- 4. Baseline & recheck byConfidence + sureDropped breakdown (§4.8, §4.9)
-- 5. Calendar activity window extended to 62 days (current + previous month) (§4.10)

create or replace function traps.next_interval(
 p_row traps.item_schedule,
 p_correct boolean,
 p_confidence text,
 p_today date default traps.today()
)
returns table(interval_days int, due_on date, reps int, lapses int, same_day boolean)
language plpgsql immutable set search_path=pg_catalog,gate,traps as $$
declare
 v_interval int;
begin
 if p_row.student_id is not null
    and p_correct
    and p_confidence is distinct from 'guess'
    and (p_row.last_at at time zone 'Asia/Kolkata')::date = p_today then
  return query select
   p_row.interval_days,
   p_row.due_on,
   p_row.reps,
   p_row.lapses,
   true;
  return;
 end if;

 if not p_correct or p_confidence = 'guess' then
  v_interval := 1;
 elsif p_row.student_id is null or p_row.reps = 0 then
  v_interval := case when p_confidence = 'sure' then 3 else 2 end;
 else
  v_interval := greatest(
   p_row.interval_days + 1,
   ceil(p_row.interval_days * case when p_confidence = 'sure' then 2.5 else 1.5 end)::int
  );
 end if;
 v_interval := least(v_interval, 180);

 return query select
  v_interval,
  (p_today + v_interval)::date,
  case when p_correct and p_confidence is distinct from 'guess' then coalesce(p_row.reps, 0) + 1 else 0 end,
  coalesce(p_row.lapses, 0) + case when p_correct then 0 else 1 end,
  false;
end;
$$;

create or replace function traps.reschedule(p_student uuid, p_item uuid, p_concept text, p_correct boolean, p_confidence text)
returns void
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_row traps.item_schedule;
 v_next record;
begin
 select * into v_row from traps.item_schedule where student_id = p_student and item_id = p_item for update;
 select * into v_next from traps.next_interval(v_row, p_correct, p_confidence, traps.today());
 if v_next.same_day then
  return;
 end if;
 insert into traps.item_schedule (student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at)
 values (p_student, p_item, p_concept, v_next.interval_days, v_next.due_on, v_next.reps, v_next.lapses, clock_timestamp())
 on conflict (student_id, item_id) do update set
  interval_days = excluded.interval_days,
  due_on = excluded.due_on,
  reps = excluded.reps,
  lapses = excluded.lapses,
  last_at = excluded.last_at;
end;
$$;

-- Preview intervals before Check without writing or touching the answer key.
create or replace function traps.preview_intervals(p_item uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_row traps.item_schedule;
 v_today date;
 v_sure record;
 v_unsure record;
 v_guess record;
 v_wrong record;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 v_today := traps.today();
 select * into v_row from traps.item_schedule where student_id = v_student and item_id = p_item;
 select * into v_sure from traps.next_interval(v_row, true, 'sure', v_today);
 select * into v_unsure from traps.next_interval(v_row, true, 'unsure', v_today);
 select * into v_guess from traps.next_interval(v_row, true, 'guess', v_today);
 select * into v_wrong from traps.next_interval(v_row, false, 'sure', v_today);
 return jsonb_build_object(
  'sure', v_sure.interval_days,
  'unsure', v_unsure.interval_days,
  'guess', v_guess.interval_days,
  'wrong', v_wrong.interval_days,
  'sameDay', v_sure.same_day
 );
end;
$$;

-- Single shared queue definition for Home counts and served queue sets.
create or replace function traps.queue_items(p_student uuid, p_queue text)
returns table(item_id uuid, concept_id text, sort_at timestamptz)
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_today date := traps.today();
begin
 if p_queue = 'slipping' then
  return query
   select s.item_id, s.concept_id, s.due_on::timestamptz as sort_at
   from traps.item_schedule s
   join traps.published p on p.item_id = s.item_id and p.kind = 'question'
   where s.student_id = p_student and s.due_on <= v_today
   order by s.due_on asc, s.last_at asc, s.item_id;
 elsif p_queue = 'recent_mistakes' then
  return query
   select l.item_id, l.concept_id, l.created_at as sort_at
   from (
    select distinct on (a.item_id) a.item_id, a.concept_id, a.correct, a.created_at
    from traps.attempts a
    where a.student_id = p_student
    order by a.item_id, a.created_at desc, a.id desc
   ) l
   join traps.published p on p.item_id = l.item_id and p.kind = 'question'
   where not l.correct
     and (l.created_at at time zone 'Asia/Kolkata')::date >= v_today - 2
   order by l.created_at desc, l.item_id;
 elsif p_queue = 'confident_misses' then
  return query
   select b.item_id, b.concept_id,
    coalesce((select max(a.created_at) from traps.attempts a where a.student_id = p_student and a.item_id = b.item_id), '-infinity'::timestamptz) as sort_at
   from traps.blind_spot_items(p_student) b
   order by sort_at desc, b.item_id;
 else
  raise exception 'invalid queue' using errcode='22023';
 end if;
end;
$$;

create or replace function traps.queue_counts() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare v_student uuid;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 return jsonb_build_object(
  'slipping', (select count(*)::int from traps.queue_items(v_student, 'slipping')),
  'recentMistakes', (select count(*)::int from traps.queue_items(v_student, 'recent_mistakes')),
  'confidentMisses', (select count(*)::int from traps.queue_items(v_student, 'confident_misses'))
 );
end;
$$;

create or replace function traps.queue_set(p_queue text, p_limit int default 10) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare v_student uuid; v_limit int;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 v_limit := least(greatest(coalesce(p_limit, 10), 1), 50);
 return coalesce((
  select jsonb_agg(traps.question_view(q.item_id, q.concept_id, p.body) order by q.ord)
  from (
   select qi.item_id, qi.concept_id, row_number() over () as ord
   from traps.queue_items(v_student, p_queue) qi
   limit v_limit
  ) q
  join traps.published p on p.item_id = q.item_id
 ), '[]'::jsonb);
end;
$$;

-- One mistake: exact clearance state matching traps.answer's clearance rule.
create or replace function traps.concept_clearance(p_concept text) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_sc traps.student_concepts;
 v_title text;
 v_subject text;
 v_episode_start timestamptz;
 v_sure jsonb;
 v_earliest timestamptz;
 v_next_eligible date;
 v_attempts jsonb;
 v_miss_reasons jsonb;
 v_answered_today boolean;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 if p_concept is null or btrim(p_concept) = '' then raise exception 'concept required' using errcode='22023'; end if;
 v_student := gate.actor();

 select c.title, c.subject into v_title, v_subject from traps.concepts c where c.concept_id = p_concept;
 if not found then return null; end if;

 select * into v_sc from traps.student_concepts sc where sc.student_id = v_student and sc.concept_id = p_concept;
 select max(e.created_at) into v_episode_start
 from traps.entries e where e.student_id = v_student and e.concept_id = p_concept;

 -- Distinct items answered Sure-and-right outside Hunt since episode start (earliest timestamp per item).
 select
  coalesce(jsonb_agg(jsonb_build_object('itemId', s.item_id, 'at', s.first_at) order by s.first_at), '[]'::jsonb),
  min(s.first_at)
 into v_sure, v_earliest
 from (
  select a.item_id, min(a.created_at) as first_at
  from traps.attempts a
  where a.student_id = v_student
    and a.concept_id = p_concept
    and a.mode <> 'hunt'
    and a.correct
    and a.confidence = 'sure'
    and a.created_at >= coalesce(v_episode_start, '-infinity'::timestamptz)
  group by a.item_id
 ) s;

 if v_sc.cleared_at is null and v_earliest is not null then
  v_next_eligible := ((v_earliest + interval '7 days') at time zone 'Asia/Kolkata')::date;
 else
  v_next_eligible := null;
 end if;

 select coalesce(jsonb_agg(jsonb_build_object(
  'itemId', a.item_id,
  'answeredAt', a.created_at,
  'confidence', a.confidence,
  'correct', a.correct,
  'mode', a.mode,
  'missReason', a.miss_reason
 ) order by a.created_at desc, a.id desc), '[]'::jsonb)
 into v_attempts
 from (
  select * from traps.attempts
  where student_id = v_student and concept_id = p_concept
    and created_at >= coalesce(v_episode_start, '-infinity'::timestamptz)
  order by created_at desc, id desc
  limit 30
 ) a;

 select coalesce(jsonb_object_agg(r.miss_reason, r.n), '{}'::jsonb)
 into v_miss_reasons
 from (
  select a.miss_reason, count(*)::int as n
  from traps.attempts a
  where a.student_id = v_student and a.concept_id = p_concept
    and a.miss_reason is not null
    and a.created_at >= coalesce(v_episode_start, '-infinity'::timestamptz)
  group by a.miss_reason
 ) r;

 select exists(
  select 1 from traps.attempts a
  where a.student_id = v_student and a.concept_id = p_concept
    and (a.created_at at time zone 'Asia/Kolkata')::date = traps.today()
 ) into v_answered_today;

 return jsonb_build_object(
  'conceptId', p_concept,
  'title', v_title,
  'subject', v_subject,
  'episodeStart', v_episode_start,
  'sureCorrect', v_sure,
  'clearedAt', v_sc.cleared_at,
  'nextEligibleOn', v_next_eligible,
  'attempts', v_attempts,
  'missReasons', v_miss_reasons,
  'answeredToday', v_answered_today
 );
end;
$$;

-- Diagnostic answers including confidence for baseline & recheck breakdowns (§4.8, §4.9).
create or replace function traps.diagnostic_answers_with_conf(p_diag traps.diagnostics)
returns table(item_id uuid, version_id uuid, concept_id text, correct boolean, confidence text)
language sql stable security definer set search_path=pg_catalog,gate,traps as $$
 select distinct on (a.item_id) a.item_id, a.version_id, a.concept_id, a.correct, a.confidence
 from traps.attempts a
 where a.student_id = p_diag.student_id
   and a.item_id = any(p_diag.item_ids)
   and a.mode = case p_diag.kind when 'baseline' then 'diagnostic' else 'recheck' end
   and a.created_at >= p_diag.started_at
   and (p_diag.finished_at is null or a.created_at <= p_diag.finished_at)
 order by a.item_id, a.created_at, a.id
$$;

create or replace function traps.diagnostic_result(p_student uuid, p_diag traps.diagnostics) returns jsonb
language sql stable security definer set search_path=pg_catalog,gate,traps as $$
with a as (select * from traps.diagnostic_answers_with_conf(p_diag))
select case when p_diag.id is null or p_diag.student_id <> p_student then null else jsonb_build_object(
 'startedAt', p_diag.started_at,
 'finishedAt', p_diag.finished_at,
 'total', cardinality(p_diag.item_ids),
 'answered', (select count(*)::int from a),
 'correct', (select count(*)::int from a where correct),
 'byConfidence', jsonb_build_object(
  'sure', jsonb_build_object(
   'right', (select count(*)::int from a where confidence = 'sure' and correct),
   'wrong', (select count(*)::int from a where confidence = 'sure' and not correct)
  ),
  'unsure', jsonb_build_object(
   'right', (select count(*)::int from a where confidence = 'unsure' and correct),
   'wrong', (select count(*)::int from a where confidence = 'unsure' and not correct)
  ),
  'guess', jsonb_build_object(
   'right', (select count(*)::int from a where confidence = 'guess' and correct),
   'wrong', (select count(*)::int from a where confidence = 'guess' and not correct)
  )
 ),
 'bySubject', coalesce((select jsonb_agg(jsonb_build_object('subject', s.subject, 'answered', s.n, 'correct', s.ok) order by s.subject)
  from (select c.subject, count(*)::int n, count(*) filter (where a.correct)::int ok
   from a join traps.concepts c using(concept_id) group by c.subject) s), '[]'::jsonb)
) end
$$;

create or replace function traps.diagnostic_comparison(p_base traps.diagnostics, p_recheck traps.diagnostics) returns jsonb
language sql stable security definer set search_path=pg_catalog,gate,traps as $$
select case when p_base.finished_at is null or p_recheck.finished_at is null
                  or p_base.student_id is distinct from p_recheck.student_id then null else (
 with pairs as (
  select b.item_id, b.concept_id, b.correct as base_correct, b.confidence as base_conf,
         r.correct as recheck_correct, r.confidence as recheck_conf
  from traps.diagnostic_answers_with_conf(p_base) b
  join traps.diagnostic_answers_with_conf(p_recheck) r on r.item_id = b.item_id and r.version_id = b.version_id
 )
 select jsonb_build_object(
  'matched', count(*)::int,
  'baselineCorrect', count(*) filter (where base_correct)::int,
  'recheckCorrect', count(*) filter (where recheck_correct)::int,
  'excluded', cardinality(p_base.item_ids) - count(*)::int,
  'byConfidence', jsonb_build_object(
   'sure', jsonb_build_object(
    'total', count(*) filter (where base_conf = 'sure')::int,
    'baselineRight', count(*) filter (where base_conf = 'sure' and base_correct)::int,
    'recheckRight', count(*) filter (where base_conf = 'sure' and recheck_correct)::int
   ),
   'unsure', jsonb_build_object(
    'total', count(*) filter (where base_conf = 'unsure')::int,
    'baselineRight', count(*) filter (where base_conf = 'unsure' and base_correct)::int,
    'recheckRight', count(*) filter (where base_conf = 'unsure' and recheck_correct)::int
   ),
   'guess', jsonb_build_object(
    'total', count(*) filter (where base_conf = 'guess')::int,
    'baselineRight', count(*) filter (where base_conf = 'guess' and base_correct)::int,
    'recheckRight', count(*) filter (where base_conf = 'guess' and recheck_correct)::int
   )
  ),
  'sureDropped', coalesce((
   select jsonb_agg(jsonb_build_object('itemId', p.item_id, 'conceptId', p.concept_id, 'title', coalesce(c.title, p.concept_id)) order by c.title, p.item_id)
   from pairs p left join traps.concepts c on c.concept_id = p.concept_id
   where p.base_conf = 'sure' and not p.recheck_correct
  ), '[]'::jsonb)
 )
 from pairs
) end
$$;

-- Activity already supports 1..60 days (covers current month and previous month).

revoke all on function
 traps.next_interval(traps.item_schedule, boolean, text, date),
 traps.preview_intervals(uuid),
 traps.queue_items(uuid, text),
 traps.queue_counts(),
 traps.queue_set(text, int),
 traps.concept_clearance(text),
 traps.diagnostic_answers_with_conf(traps.diagnostics)
from public, authenticated, anon;

grant execute on function
 traps.preview_intervals(uuid),
 traps.queue_counts(),
 traps.queue_set(text, int),
 traps.concept_clearance(text)
to recall_web;

commit;
