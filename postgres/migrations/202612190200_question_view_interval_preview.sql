-- Embed intervalPreview directly in traps.question_view so set-returning RPCs
-- (daily_set, bank_page, start_diagnostic, blind_spots, queue_set, contrast_set, etc.)
-- deliver confidence interval labels on first paint without per-question preview_intervals calls.
begin;

create or replace function traps.question_view(p_item uuid, p_concept text, p_body jsonb) returns jsonb
language sql stable security definer set search_path=pg_catalog,gate,traps as $$
with actor as (
 select gate.actor() as student_id, traps.today() as today
)
select jsonb_build_object(
 'itemId', p.item_id, 'versionId', p.version_id, 'conceptId', p.concept_id,
 'title', coalesce(c.title,p.body->>'title'), 'subject', c.subject, 'stem', p.body->>'stem',
 'options', (select jsonb_agg(o.opt->'text' order by o.ord)
   from jsonb_array_elements(p.body->'options') with ordinality as o(opt,ord)),
 'selectionKind', traps.question_selection_kind(p.body),
 'reviewBasis', (select s.basis from gate.status s where s.id=p.item_id),
 'reviewedAt', (select max(r.created_at) from gate.reviews r where r.version_id=p.version_id and r.decision='approve'),
 'intervalPreview', case when a.student_id is null then null else jsonb_build_object(
  'sure', n_sure.interval_days,
  'unsure', n_unsure.interval_days,
  'guess', n_guess.interval_days,
  'wrong', n_wrong.interval_days,
  'sameDay', n_sure.same_day
 ) end)
from traps.published p
cross join actor a
left join traps.concepts c using(concept_id)
left join traps.item_schedule sched on sched.student_id = a.student_id and sched.item_id = p.item_id
left join lateral traps.next_interval(sched, true, 'sure', a.today) n_sure on a.student_id is not null
left join lateral traps.next_interval(sched, true, 'unsure', a.today) n_unsure on a.student_id is not null
left join lateral traps.next_interval(sched, true, 'guess', a.today) n_guess on a.student_id is not null
left join lateral traps.next_interval(sched, false, 'sure', a.today) n_wrong on a.student_id is not null
where p.item_id=p_item and p.kind='question'
$$;

commit;
