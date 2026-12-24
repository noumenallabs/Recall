-- Narrow settings counts RPC.
-- Additive migration: avoids calling traps.overview() and traps.suspended_items()
-- on /settings when only conceptCount and pausedCount are needed.
begin;

create or replace function traps.settings_counts() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  v_student := gate.actor();

  return jsonb_build_object(
    'conceptCount', (
      select count(*)::int
      from traps.student_concepts sc
      join traps.concepts c on c.concept_id = sc.concept_id
      where sc.student_id = v_student
    ),
    'pausedCount', (
      select count(*)::int
      from traps.item_deferrals d
      join traps.published p on p.item_id = d.item_id and p.kind = 'question'
      where d.student_id = v_student and d.suspended_at is not null
    )
  );
end;
$$;

revoke execute on function traps.settings_counts()
  from public, authenticated, anon;

grant execute on function traps.settings_counts()
  to recall_web;

commit;
