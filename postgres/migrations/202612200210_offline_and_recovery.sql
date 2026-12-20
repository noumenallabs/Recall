begin;

-- 1. Single-question practice RPC for deep-linking resolved question reports (/practice?item=<id>).
create or replace function traps.practice_item(p_item uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 if p_item is null then return null; end if;
 return (
  select traps.question_view(p.item_id, p.concept_id, p.body)
  from traps.published p
  where p.item_id = p_item and p.kind = 'question'
 );
end;
$$;

revoke all on function traps.practice_item(uuid) from public, authenticated, anon;
grant execute on function traps.practice_item(uuid) to recall_web;

-- 2. Extend main's traps.mock_review (from 202612190205_mock_section_timers.sql) with versionId
--    while preserving outcomes, sections, marked flags, and ordering.
create or replace function traps.mock_review(p_session_id uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare v_session traps.mock_sessions;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 select * into v_session from traps.mock_sessions ms
 where ms.id = p_session_id and ms.student_id = gate.actor();
 if not found or v_session.submitted_at is null then
  raise exception 'mock not submitted' using errcode='55000';
 end if;
 return coalesce((
  select jsonb_agg(jsonb_build_object(
   'itemIndex', g.item_index,
   'itemId', g.item_id,
   'versionId', g.version_id,
   'sectionIndex', g.section_index,
   'title', g.title,
   'subject', g.subject,
   'stem', g.body->>'stem',
   'options', (select jsonb_agg(jsonb_build_object('text', o.opt->>'text', 'rationale', o.opt->>'rationale') order by o.ord)
     from jsonb_array_elements(g.body->'options') with ordinality as o(opt, ord)),
   'selectedIndices', to_jsonb(g.selected_indices),
   'answerIndices', to_jsonb(g.answer_indices),
   'confidence', g.confidence,
   'marked', g.marked,
   'outcome', g.outcome
  ) order by (g.outcome = 'wrong' and g.confidence = 'sure') desc, (g.outcome = 'wrong') desc, g.item_index)
  from (
   select
    (u.ord - 1)::int as item_index,
    u.item_id,
    u.version_id,
    coalesce((
     select (sec->>'index')::int
     from jsonb_array_elements(coalesce(v_session.sections, '[]'::jsonb)) sec
     where (u.ord - 1)::int >= (sec->>'startIndex')::int
       and (u.ord - 1)::int < (sec->>'endIndex')::int
     limit 1
    ), 0) as section_index,
    v.body,
    coalesce(c.title, v.body->>'title', v.body->>'conceptId') as title,
    coalesce(c.subject, 'General') as subject,
    coalesce(ma.selected_indices, '{}'::int[]) as selected_indices,
    traps.question_answer_indices(v.body) as answer_indices,
    ma.confidence,
    coalesce(ma.marked, false) as marked,
    case
     when cardinality(coalesce(ma.selected_indices, '{}'::int[])) = 0 then 'skipped'
     when coalesce(ma.selected_indices, '{}'::int[]) = traps.question_answer_indices(v.body) then 'correct'
     else 'wrong'
    end as outcome
   from unnest(v_session.item_ids, v_session.version_ids) with ordinality as u(item_id, version_id, ord)
   join gate.versions v on v.id = u.version_id
   left join traps.concepts c on c.concept_id = v.body->>'conceptId'
   left join traps.mock_answers ma on ma.session_id = v_session.id and ma.item_index = (u.ord - 1)::int
  ) g
 ), '[]'::jsonb);
end;
$$;

-- 3. Allow question issue reports from submitted mock reviews as well as regular attempts.
alter table traps.question_issues
 alter column attempt_id drop not null;

create or replace function traps.report_question_issue(p_item uuid, p_version uuid, p_kind text, p_note text default null) returns boolean
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare v_student uuid; v_attempt bigint; v_in_mock boolean; v_note text;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 if p_kind is null or p_kind not in ('answer_key','wording','media','explanation') then
  raise exception 'invalid report category' using errcode='22023';
 end if;
 v_note := nullif(btrim(coalesce(p_note, '')), '');
 if v_note is not null and char_length(v_note) > 500 then
  raise exception 'note too long' using errcode='22023';
 end if;
 select a.id into v_attempt from traps.attempts a
 where a.student_id = v_student and a.item_id = p_item and a.version_id = p_version
 order by a.id desc limit 1;
 if v_attempt is null then
  select exists(
   select 1
   from traps.mock_sessions ms
   cross join lateral unnest(ms.item_ids, ms.version_ids) as u(item_id, version_id)
   where ms.student_id = v_student
     and ms.submitted_at is not null
     and u.item_id = p_item
     and u.version_id = p_version
  ) into v_in_mock;
  if not v_in_mock then
   raise exception 'no graded version to report' using errcode='55000';
  end if;
 end if;
 insert into traps.question_issues(student_id, attempt_id, item_id, version_id, kind, note)
 values(v_student, v_attempt, p_item, p_version, p_kind, v_note)
 on conflict (student_id, version_id, kind) do update
 set note = coalesce(excluded.note, traps.question_issues.note);
 return true;
end;
$$;

-- 4. Extend main's traps.delete_my_data() (from 202612200200_undo_bury_suspend.sql)
--    to also remove mock-originated question_issues rows (where attempt_id is null).
create or replace function traps.delete_my_data() returns void
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  delete from traps.question_issues where student_id = gate.actor();
  delete from traps.push_subscriptions where student_id = gate.actor();
  delete from traps.last_attempt_undo where student_id = gate.actor();
  delete from traps.item_deferrals where student_id = gate.actor();
  delete from traps.item_schedule where student_id = gate.actor();
  delete from traps.diagnostics where student_id = gate.actor();
  delete from traps.attempts where student_id = gate.actor();
  delete from traps.entries where student_id = gate.actor();
  delete from traps.gt_logs where student_id = gate.actor();
  delete from traps.student_concepts where student_id = gate.actor();
  delete from traps.prefs where student_id = gate.actor();
end;
$$;

commit;
