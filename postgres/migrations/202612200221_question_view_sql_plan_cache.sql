-- Rewrite traps.next_interval and traps.question_view as single-statement SQL functions
-- with isolated plan caching on traps.question_view.
--
-- traps.daily_set and traps.bank_page set plan_cache_mode = force_custom_plan so pooled
-- connections keep custom plans for student-specific filters. When traps.question_view was
-- an 8-statement PL/pgSQL function calling PL/pgSQL traps.next_interval four times per row,
-- force_custom_plan propagated into every nested statement (160-288 replans per daily set).
--
-- Making traps.next_interval a single-statement, inlinable SQL function (no SECURITY DEFINER,
-- no SET clause) and traps.question_view a single-statement SQL function with
-- plan_cache_mode = auto eliminates nested replanning while preserving exact JSON output
-- and keeping force_custom_plan on callers.
begin;

create or replace function traps.next_interval(
 p_row traps.item_schedule,
 p_correct boolean,
 p_confidence text,
 p_today date default traps.today()
)
returns table(interval_days int, due_on date, reps int, lapses int, same_day boolean)
language sql immutable as $$
 select
  case when s.is_same_day then p_row.interval_days else s.next_iv end as interval_days,
  case when s.is_same_day then p_row.due_on else (p_today + s.next_iv)::date end as due_on,
  case when s.is_same_day then p_row.reps
       when p_correct and p_confidence is distinct from 'guess' then coalesce(p_row.reps, 0) + 1
       else 0 end as reps,
  case when s.is_same_day then p_row.lapses
       else coalesce(p_row.lapses, 0) + case when p_correct then 0 else 1 end end as lapses,
  s.is_same_day as same_day
 from (
  select
   coalesce(
    p_row.student_id is not null
    and p_correct
    and p_confidence is distinct from 'guess'
    and (p_row.last_at at time zone 'Asia/Kolkata')::date = p_today,
    false
   ) as is_same_day,
   least(
    case
     when not p_correct or p_confidence = 'guess' then 1
     when p_row.student_id is null or p_row.reps = 0 then
      case when p_confidence = 'sure' then 3 else 2 end
     else
      greatest(
       p_row.interval_days + 1,
       ceil(p_row.interval_days * case when p_confidence = 'sure' then 2.5 else 1.5 end)::int
      )
    end,
    180
   ) as next_iv
 ) s
$$;

create or replace function traps.question_view(p_item uuid, p_concept text, p_body jsonb) returns jsonb
language sql stable security definer
  set search_path = pg_catalog, gate, traps
  set plan_cache_mode = auto as $$
select jsonb_build_object(
 'itemId', p.item_id,
 'versionId', p.version_id,
 'conceptId', p.concept_id,
 'title', coalesce(c.title, p.body->>'title'),
 'subject', c.subject,
 'stem', p.body->>'stem',
 'options', (
  select jsonb_agg(o.opt->'text' order by o.ord)
  from jsonb_array_elements(p.body->'options') with ordinality as o(opt, ord)
 ),
 'selectionKind', traps.question_selection_kind(p.body),
 'reviewBasis', (select s.basis from gate.status s where s.id = p.item_id),
 'reviewedAt', (select max(r.created_at) from gate.reviews r where r.version_id = p.version_id and r.decision = 'approve'),
 'intervalPreview', case
  when ctx.student_id is null then null
  else (
   select jsonb_build_object(
    'sure', ni_sure.interval_days,
    'unsure', ni_unsure.interval_days,
    'guess', ni_guess.interval_days,
    'wrong', ni_wrong.interval_days,
    'sameDay', ni_sure.same_day
   )
   from traps.next_interval(sched, true, 'sure', ctx.today) ni_sure,
        traps.next_interval(sched, true, 'unsure', ctx.today) ni_unsure,
        traps.next_interval(sched, true, 'guess', ctx.today) ni_guess,
        traps.next_interval(sched, false, 'sure', ctx.today) ni_wrong
  )
 end
)
from traps.published p
cross join (select gate.actor() as student_id, traps.today() as today) ctx
left join traps.concepts c using (concept_id)
left join traps.item_schedule sched
  on sched.student_id = ctx.student_id and sched.item_id = p.item_id
where p.item_id = p_item and p.kind = 'question'
$$;

commit;
