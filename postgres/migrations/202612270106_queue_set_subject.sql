-- Extend traps.queue_set with an optional p_subject filter so students can launch
-- subject-filtered confident-miss, slipping, or recent-mistake practice directly
-- from the Mark sheet (/progress).
begin;

drop function if exists traps.queue_set(text, int);

create or replace function traps.queue_set(
 p_queue text,
 p_limit int default 10,
 p_subject text default null
) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_limit int;
 v_subject text;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 v_limit := least(greatest(coalesce(p_limit, 10), 1), 50);
 v_subject := nullif(btrim(p_subject), '');
 return coalesce((
  select jsonb_agg(traps.question_view(q.item_id, q.concept_id, p.body) order by q.ord)
  from (
   select qi.item_id, qi.concept_id, row_number() over () as ord
   from traps.queue_items(v_student, p_queue) qi
   join traps.concepts c on c.concept_id = qi.concept_id
   where v_subject is null or c.subject = v_subject
   limit v_limit
  ) q
  join traps.published p on p.item_id = q.item_id
 ), '[]'::jsonb);
end;
$$;

revoke all on function traps.queue_set(text, int, text) from public, authenticated, anon;
grant execute on function traps.queue_set(text, int, text) to recall_web;

commit;
