-- Narrow student preferences and Today trap summary RPCs.
-- Additive migration: avoids calling traps.overview() on routes that only need
-- traps.prefs (/progress, /mock, /settings) or the Today examiner summary (/).
begin;

create or replace function traps.student_prefs() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  return coalesce(
    (
      select jsonb_build_object(
        'exam', p.exam,
        'showMarks', p.show_marks,
        'reminder', p.reminder
      )
      from traps.prefs p
      where p.student_id = gate.actor()
    ),
    jsonb_build_object('exam', 'neetpg', 'showMarks', false, 'reminder', null)
  );
end;
$$;

create or replace function traps.today_trap_summary() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  v_student := gate.actor();

  return jsonb_build_object(
    'studyableTraps', (
      select count(*)::int
      from traps.student_concepts sc
      where sc.student_id = v_student
        and sc.cleared_at is null
        and sc.concept_id in (select * from traps.studyable_concepts())
    ),
    'latestGt', (
      select jsonb_build_object(
        'gtId', g.id,
        'name', g.name,
        'traps', (select count(*)::int from traps.entries e where e.gt_id = g.id)
      )
      from traps.gt_logs g
      where g.student_id = v_student
      order by g.taken_on desc, g.created_at desc
      limit 1
    )
  );
end;
$$;

revoke execute on function traps.student_prefs(), traps.today_trap_summary()
  from public, authenticated, anon;

grant execute on function traps.student_prefs(), traps.today_trap_summary()
  to recall_web;

commit;
