-- Embed intervalPreview directly in traps.question_view so set-returning RPCs
-- (daily_set, bank_page, start_diagnostic, blind_spots, queue_set, contrast_set, etc.)
-- deliver confidence interval labels on first paint without per-question preview_intervals calls.
begin;

create or replace function traps.question_view(p_item uuid, p_concept text, p_body jsonb) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_today date;
 v_sched traps.item_schedule;
 v_sure record;
 v_unsure record;
 v_guess record;
 v_wrong record;
 v_preview jsonb := null;
 v_view jsonb;
begin
 v_student := gate.actor();
 if v_student is not null then
  v_today := traps.today();
  select * into v_sched from traps.item_schedule where student_id = v_student and item_id = p_item;
  select * into v_sure from traps.next_interval(v_sched, true, 'sure', v_today);
  select * into v_unsure from traps.next_interval(v_sched, true, 'unsure', v_today);
  select * into v_guess from traps.next_interval(v_sched, true, 'guess', v_today);
  select * into v_wrong from traps.next_interval(v_sched, false, 'sure', v_today);
  v_preview := jsonb_build_object(
   'sure', v_sure.interval_days,
   'unsure', v_unsure.interval_days,
   'guess', v_guess.interval_days,
   'wrong', v_wrong.interval_days,
   'sameDay', v_sure.same_day
  );
 end if;
 select jsonb_build_object(
  'itemId', p.item_id, 'versionId', p.version_id, 'conceptId', p.concept_id,
  'title', coalesce(c.title,p.body->>'title'), 'subject', c.subject, 'stem', p.body->>'stem',
  'options', (select jsonb_agg(o.opt->'text' order by o.ord)
    from jsonb_array_elements(p.body->'options') with ordinality as o(opt,ord)),
  'selectionKind', traps.question_selection_kind(p.body),
  'reviewBasis', (select s.basis from gate.status s where s.id=p.item_id),
  'reviewedAt', (select max(r.created_at) from gate.reviews r where r.version_id=p.version_id and r.decision='approve'),
  'intervalPreview', v_preview)
 into v_view
 from traps.published p left join traps.concepts c using(concept_id)
 where p.item_id=p_item and p.kind='question';
 return v_view;
end;
$$;

commit;
