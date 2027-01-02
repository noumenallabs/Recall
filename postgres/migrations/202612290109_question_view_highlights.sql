begin;

-- Embed version-scoped saved highlights directly in traps.question_views(uuid[])
-- and traps.question_view(uuid, text, jsonb) via a primary-key LEFT JOIN on
-- traps.question_highlights (student_id, item_id, version_id) so practice flows
-- render saved highlights on first paint without per-question server actions.

create or replace function traps.question_views(p_item_ids uuid[])
returns table(item_id uuid, view jsonb)
language sql stable security definer
  set search_path = pg_catalog, gate, traps
  set plan_cache_mode = auto as $$
with ctx as materialized (
 select
  me.student_id,
  traps.today() as today,
  r.r as retention,
  (power(r.r / 100.0::double precision, -2.0) - 1.0) / (power(0.9::double precision, -2.0) - 1.0) as scale
 from (select gate.actor() as student_id) me
 left join traps.prefs pr on pr.student_id = me.student_id
 cross join lateral (
  select least(greatest(coalesce(pr.desired_retention, 90), 75), 95)::int as r
 ) r
),
pubs as materialized (
 select p.item_id, p.version_id, p.concept_id, p.body, p.review_basis, p.reviewed_at
 from traps.published p
 where p.item_id = any(p_item_ids)
   and p.kind = 'question'
)
select
 p.item_id,
 jsonb_build_object(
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
  'reviewBasis', p.review_basis,
  'reviewedAt', p.reviewed_at,
  'intervalPreview', case
   when ctx.student_id is null then null
   else jsonb_build_object(
    'sure', iv.sure_iv,
    'unsure', iv.unsure_iv,
    'guess', 1,
    'wrong', 1,
    'sameDay', iv.same_day
   )
  end,
  'highlights', case
   when ctx.student_id is null or qh.item_id is null then null
   else jsonb_build_object('stem', qh.stem_ranges, 'rationales', qh.rationale_ranges)
  end
 ) as view
from pubs p
cross join ctx
left join traps.concepts c on c.concept_id = p.concept_id
left join traps.item_schedule sched
  on sched.student_id = ctx.student_id and sched.item_id = p.item_id
left join traps.question_highlights qh
  on qh.student_id = ctx.student_id
  and qh.item_id = p.item_id
  and qh.version_id = p.version_id
cross join lateral (
 select
  base.same_day,
  case
   when base.same_day then sched.interval_days
   when ctx.retention = 90 then least(base.raw_sure, 180)
   else least(greatest(1, round(base.raw_sure * ctx.scale)::int), 180)
  end as sure_iv,
  case
   when base.same_day then sched.interval_days
   when ctx.retention = 90 then least(base.raw_unsure, 180)
   else least(greatest(1, round(base.raw_unsure * ctx.scale)::int), 180)
  end as unsure_iv
 from (
  select
   coalesce(
    sched.student_id is not null
    and (sched.last_at at time zone 'Asia/Kolkata')::date = ctx.today,
    false
   ) as same_day,
   case
    when sched.student_id is null or sched.reps = 0 then 3
    else greatest(sched.interval_days + 1, ceil(sched.interval_days * 2.5)::int)
   end as raw_sure,
   case
    when sched.student_id is null or sched.reps = 0 then 2
    else greatest(sched.interval_days + 1, ceil(sched.interval_days * 1.5)::int)
   end as raw_unsure
 ) base
) iv
$$;

revoke all on function traps.question_views(uuid[])
 from public, authenticated, anon, recall_web, recall_auth_runtime, recall_agent, recall_lead, recall_student;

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
 'reviewBasis', p.review_basis,
 'reviewedAt', p.reviewed_at,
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
   from traps.next_interval(sched, true, 'sure', ctx.today, ctx.retention) ni_sure,
        traps.next_interval(sched, true, 'unsure', ctx.today, ctx.retention) ni_unsure,
        traps.next_interval(sched, true, 'guess', ctx.today, ctx.retention) ni_guess,
        traps.next_interval(sched, false, 'sure', ctx.today, ctx.retention) ni_wrong
  )
 end,
 'highlights', case
  when ctx.student_id is null or qh.item_id is null then null
  else jsonb_build_object('stem', qh.stem_ranges, 'rationales', qh.rationale_ranges)
 end
)
from traps.published p
cross join (
 select me.student_id, traps.today() as today, coalesce(pr.desired_retention, 90)::int as retention
 from (select gate.actor() as student_id) me
 left join traps.prefs pr on pr.student_id = me.student_id
) ctx
left join traps.concepts c using (concept_id)
left join traps.item_schedule sched
  on sched.student_id = ctx.student_id and sched.item_id = p.item_id
left join traps.question_highlights qh
  on qh.student_id = ctx.student_id
  and qh.item_id = p.item_id
  and qh.version_id = p.version_id
where p.item_id = p_item and p.kind = 'question'
$$;

commit;
