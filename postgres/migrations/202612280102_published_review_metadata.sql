-- Cache review_basis and reviewed_at on traps.published so student-facing
-- question reads (traps.question_views and traps.question_view) avoid
-- re-evaluating the unmaterialized gate.status view and aggregating
-- gate.reviews per item on every request.
--
-- Existing transactional triggers on every table that gate.status and
-- gate.reviews read already invoke traps.refresh_published(...), keeping
-- review_basis and reviewed_at atomically in step with the release gate.
begin;

alter table traps.published
 add column review_basis text,
 add column reviewed_at timestamptz;

update traps.published p
set
 review_basis = (select s.basis from gate.status s where s.id = p.item_id),
 reviewed_at = (
  select max(r.created_at)
  from gate.reviews r
  where r.version_id = p.version_id and r.decision = 'approve'
 );

-- Runs in a trigger on every gate write. JIT is off because on a database without statistics
-- the gate.status join looks costly enough to be compiled on every call (about 450 ms each).
create or replace function traps.refresh_published(p_ids uuid[])
returns void language plpgsql security definer
  set search_path=pg_catalog,gate,traps
  set jit=off as $$
begin
 if p_ids is not null and cardinality(p_ids) = 0 then return; end if;
 perform pg_advisory_xact_lock(hashtext('traps.published'));
 delete from traps.published p
  where (p_ids is null or p.item_id = any(p_ids))
   and not exists (select 1 from traps.compute_published(p_ids) c where c.item_id = p.item_id);
 insert into traps.published(item_id, kind, concept_id, body, version_id, review_basis, reviewed_at)
 select
  c.item_id,
  c.kind,
  c.concept_id,
  c.body,
  i.current_version_id,
  s.basis,
  (select max(r.created_at) from gate.reviews r where r.version_id = i.current_version_id and r.decision = 'approve')
 from traps.compute_published(p_ids) c
 join gate.items i on i.id = c.item_id
 left join gate.status s on s.id = c.item_id
 on conflict (item_id) do update
 set
  kind = excluded.kind,
  concept_id = excluded.concept_id,
  body = excluded.body,
  version_id = excluded.version_id,
  review_basis = excluded.review_basis,
  reviewed_at = excluded.reviewed_at
 where (
  traps.published.kind,
  traps.published.concept_id,
  traps.published.body,
  traps.published.version_id,
  traps.published.review_basis,
  traps.published.reviewed_at
 ) is distinct from (
  excluded.kind,
  excluded.concept_id,
  excluded.body,
  excluded.version_id,
  excluded.review_basis,
  excluded.reviewed_at
 );
end
$$;

create or replace function traps.published_drift() returns bigint
language sql stable security definer set search_path=pg_catalog,gate,traps as $$
with expected as (
 select
  c.item_id,
  c.kind,
  c.concept_id,
  c.body,
  i.current_version_id as version_id,
  s.basis as review_basis,
  (select max(r.created_at) from gate.reviews r where r.version_id = i.current_version_id and r.decision = 'approve') as reviewed_at
 from traps.compute_published(null) c
 join gate.items i on i.id = c.item_id
 left join gate.status s on s.id = c.item_id
)
select count(*) from (
 (select item_id, kind, concept_id, body, version_id, review_basis, reviewed_at from traps.published except select * from expected)
 union all
 (select * from expected except select item_id, kind, concept_id, body, version_id, review_basis, reviewed_at from traps.published)
) d
$$;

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
  end
 ) as view
from pubs p
cross join ctx
left join traps.concepts c on c.concept_id = p.concept_id
left join traps.item_schedule sched
  on sched.student_id = ctx.student_id and sched.item_id = p.item_id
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
where p.item_id = p_item and p.kind = 'question'
$$;

commit;
