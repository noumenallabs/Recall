-- Preserve the same learner-facing counts while aggregating the released catalog once.
begin;

create or replace function traps.home() returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare v_student uuid; v_today date; v_day_start timestamptz; v_day_end timestamptz;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 v_today := traps.today();
 v_day_start := v_today::timestamp at time zone 'Asia/Kolkata';
 v_day_end := (v_today+1)::timestamp at time zone 'Asia/Kolkata';
 return (
  with totals as (
   -- Count IDs using the publication index without scanning question bodies or
   -- joining every unattempted question against this learner's schedule.
   select c.subject, sum(t.n)::int as total
   from (
    select p.concept_id,count(*) as n from traps.published p
    where p.kind='question' group by p.concept_id
   ) t join traps.concepts c using(concept_id)
   group by c.subject
  ),
  sched as materialized (
   select c.subject,s.interval_days,s.due_on
   from traps.item_schedule s join traps.published p on p.item_id=s.item_id and p.kind='question'
   join traps.concepts c on c.concept_id=p.concept_id where s.student_id=v_student
  ),
  reg as (
   select t.subject,t.total,t.total-coalesce(s.seen,0) as unseen,
    coalesce(s.slipping,0) as slipping,coalesce(s.solid,0) as solid,coalesce(s.holding,0) as holding
   from totals t left join (
    select subject,count(*)::int as seen,
     count(*) filter (where due_on<=v_today+7)::int as slipping,
     count(*) filter (where due_on>v_today+7 and interval_days>=21)::int as solid,
     count(*) filter (where due_on>v_today+7 and interval_days<21)::int as holding
    from sched group by subject
   ) s using(subject)
  ),
  -- Today's daily answers. The key is shown only for questions already answered.
  paper as (
   select a.correct, a.confidence, a.miss_reason, a.created_at, a.id, a.chosen,
    case when p.version_id is null then null when traps.question_selection_kind(p.body)='single'
      then (traps.question_answer_indices(p.body))[1] else null end as key,
    coalesce(jsonb_array_length(p.body->'options'),0) as n_options,
    case when p.version_id is not null then a.choice_indices else '{}'::int[] end as selected_indices,
    coalesce(traps.question_answer_indices(p.body),'{}'::int[]) as answer_indices
   from traps.attempts a left join traps.published p on p.item_id=a.item_id and p.version_id=a.version_id
   where a.student_id = v_student and a.mode = 'daily'
    and a.created_at >= v_day_start and a.created_at < v_day_end
  ),
  blind as (
   select b.item_id, c.subject, c.title from traps.blind_spot_items(v_student) b
   join traps.concepts c on c.concept_id = b.concept_id
  )
  select jsonb_build_object(
   'today', v_today,
   'dueNow', (select count(*)::int from sched where due_on <= v_today),
   'forecast', (select jsonb_agg(jsonb_build_object('day', d::date, 'count',
      (select count(*)::int from sched where due_on = d::date)) order by d)
     from generate_series(v_today + 1, v_today + 7, interval '1 day') d),
   'register', coalesce((select jsonb_agg(jsonb_build_object('subject', subject, 'total', total, 'unseen', unseen,
      'slipping', slipping, 'solid', solid, 'holding', holding) order by subject) from reg), '[]'::jsonb),
   'paper', coalesce((select jsonb_agg(jsonb_build_object('correct', correct, 'sure', confidence = 'sure',
      'missReason', miss_reason, 'chosen', chosen, 'key', key, 'options', n_options,
      'selectedIndices', selected_indices, 'answerIndices', answer_indices) order by created_at, id) from paper), '[]'::jsonb),
   'blindSpots', jsonb_build_object('count', (select count(*)::int from blind),
     'subjects', coalesce((select jsonb_agg(jsonb_build_object('subject', subject, 'count', n) order by n desc, subject)
      from (select subject, count(*)::int as n from blind group by subject) x), '[]'::jsonb)),
   'missReasons', coalesce((select jsonb_object_agg(miss_reason, n) from (
      select a.miss_reason, count(*)::int as n from traps.attempts a
      where a.student_id = v_student and a.miss_reason is not null and a.created_at > clock_timestamp() - interval '30 days'
      group by a.miss_reason) r), '{}'::jsonb))
 );
end;
$$;

commit;
