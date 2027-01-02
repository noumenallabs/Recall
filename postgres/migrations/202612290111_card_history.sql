-- Read-only per-card scheduling state and recent attempt history for the Card info sheet.
begin;

create or replace function traps.card_history(p_item uuid) returns jsonb
language plpgsql stable security definer
  set search_path = pg_catalog, gate, traps
  set plan_cache_mode = auto as $$
declare
 v_student uuid;
 v_today date;
 v_schedule jsonb;
 v_attempts jsonb;
begin
 if gate.role_of() is distinct from 'student' then
  raise exception 'not permitted' using errcode = '42501';
 end if;
 if p_item is null then
  raise exception 'item required' using errcode = '22023';
 end if;

 v_student := gate.actor();
 v_today := traps.today();

 select jsonb_build_object(
  'intervalDays', s.interval_days,
  'dueOn', s.due_on::text,
  'reps', s.reps,
  'lapses', s.lapses,
  'lastAt', s.last_at
 ) into v_schedule
 from traps.item_schedule s
 where s.student_id = v_student
   and s.item_id = p_item;

 select coalesce(
  jsonb_agg(
   jsonb_build_object(
    'createdAt', r.created_at,
    'correct', r.correct,
    'confidence', r.confidence,
    'mode', r.mode
   ) order by r.created_at desc, r.id desc
  ),
  '[]'::jsonb
 ) into v_attempts
 from (
  select a.id, a.created_at, a.correct, a.confidence, a.mode
  from traps.attempts a
  where a.student_id = v_student
    and a.item_id = p_item
  order by a.created_at desc, a.id desc
  limit 10
 ) r;

 return jsonb_build_object(
  'itemId', p_item,
  'today', v_today::text,
  'schedule', v_schedule,
  'attempts', v_attempts
 );
end;
$$;

revoke all on function traps.card_history(uuid)
 from public, authenticated, anon, recall_web, recall_auth_runtime, recall_agent, recall_lead, recall_student;
grant execute on function traps.card_history(uuid) to recall_web, recall_student;

commit;
