-- Extend traps.mock_misses_set with scope filtering (sure_wrong, wrong, skipped,
-- marked, slow, rushed_wrong, needs_review, correct) and raise the cap from 50
-- to 200 so full NEET-PG and INI-CET mocks never truncate post-mock drill sets.

begin;

drop function if exists traps.mock_misses_set(uuid, int);

create or replace function traps.mock_misses_set(
 p_session_id uuid,
 p_limit int default 20,
 p_scope text default 'sure_wrong'
) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_session traps.mock_sessions;
 v_limit int;
 v_scope text;
 v_target_ms int;
begin
 if gate.role_of() is distinct from 'student' then
  raise exception 'not permitted' using errcode='42501';
 end if;
 select * into v_session from traps.mock_sessions ms
 where ms.id = p_session_id and ms.student_id = gate.actor();
 if not found or v_session.submitted_at is null then
  raise exception 'mock not submitted' using errcode='55000';
 end if;

 v_limit := least(greatest(coalesce(p_limit, 20), 1), 200);
 v_scope := coalesce(nullif(lower(btrim(p_scope)), ''), 'sure_wrong');
 if v_scope not in (
  'sure_wrong', 'wrong', 'skipped', 'marked',
  'slow', 'rushed_wrong', 'needs_review', 'correct'
 ) then
  raise exception 'invalid mock practice scope' using errcode='22023';
 end if;

 -- Match lib/pacing.mjs: 54s for INI-CET, 63s for NEET-PG; rushed wrong < 20s.
 v_target_ms := (case when v_session.profile_id = 'ini-cet' then 54 else 63 end) * 1000;

 return coalesce((
  select jsonb_agg(traps.question_view(q.item_id, q.concept_id, q.body) order by q.item_index)
  from (
   select
    g.item_index,
    g.item_id,
    p.concept_id,
    p.body
   from (
    select
     (u.ord - 1)::int as item_index,
     u.item_id,
     ma.confidence,
     coalesce(ma.marked, false) as marked,
     ma.elapsed_ms,
     case
      when cardinality(coalesce(ma.selected_indices, '{}'::int[])) = 0 then 'skipped'
      when coalesce(ma.selected_indices, '{}'::int[]) = traps.question_answer_indices(v.body) then 'correct'
      else 'wrong'
     end as outcome
    from unnest(v_session.item_ids, v_session.version_ids) with ordinality as u(item_id, version_id, ord)
    join gate.versions v on v.id = u.version_id
    left join traps.mock_answers ma on ma.session_id = v_session.id and ma.item_index = (u.ord - 1)::int
   ) g
   join traps.published p on p.item_id = g.item_id and p.kind = 'question'
   where (
    (v_scope = 'sure_wrong' and g.outcome = 'wrong' and g.confidence = 'sure')
    or (v_scope = 'wrong' and g.outcome = 'wrong')
    or (v_scope = 'skipped' and g.outcome = 'skipped')
    or (v_scope = 'marked' and g.marked)
    or (v_scope = 'slow' and g.elapsed_ms is not null and g.elapsed_ms > v_target_ms)
    or (v_scope = 'rushed_wrong' and g.outcome = 'wrong' and g.elapsed_ms is not null and g.elapsed_ms < 20000)
    or (v_scope = 'needs_review' and (g.outcome in ('wrong', 'skipped') or g.marked))
    or (v_scope = 'correct' and g.outcome = 'correct')
   )
   order by g.item_index
   limit v_limit
  ) q
 ), '[]'::jsonb);
end;
$$;

revoke all on function traps.mock_misses_set(uuid, int, text) from public, authenticated, anon;
grant execute on function traps.mock_misses_set(uuid, int, text) to recall_web;

commit;
