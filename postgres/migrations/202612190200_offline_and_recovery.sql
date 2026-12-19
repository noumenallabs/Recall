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

-- 2. Include versionId in traps.mock_review so learners can report wrong mock questions inline.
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
   'title', g.title,
   'subject', g.subject,
   'stem', g.body->>'stem',
   'options', (select jsonb_agg(jsonb_build_object('text', o.opt->>'text', 'rationale', o.opt->>'rationale') order by o.ord)
     from jsonb_array_elements(g.body->'options') with ordinality as o(opt, ord)),
   'selectedIndices', to_jsonb(g.selected_indices),
   'answerIndices', to_jsonb(traps.question_answer_indices(g.body)),
   'confidence', g.confidence
  ) order by (g.confidence = 'sure') desc, g.item_index)
  from (
   select (u.ord - 1)::int as item_index, u.item_id, u.version_id, v.body,
    coalesce(c.title, v.body->>'title') as title, coalesce(c.subject, 'General') as subject,
    ma.selected_indices, ma.confidence
   from unnest(v_session.item_ids, v_session.version_ids) with ordinality as u(item_id, version_id, ord)
   join gate.versions v on v.id = u.version_id
   left join traps.concepts c on c.concept_id = v.body->>'conceptId'
   join traps.mock_answers ma on ma.session_id = v_session.id and ma.item_index = (u.ord - 1)::int
   where cardinality(ma.selected_indices) > 0
     and ma.selected_indices is distinct from traps.question_answer_indices(v.body)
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
   cross join lateral unnest(ms.item_ids, ms.version_ids) with ordinality as u(item_id, version_id, ord)
   join traps.mock_answers ma on ma.session_id = ms.id and ma.item_index = (u.ord - 1)::int
   where ms.student_id = v_student
     and ms.submitted_at is not null
     and u.item_id = p_item
     and u.version_id = p_version
     and cardinality(ma.selected_indices) > 0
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

-- Ensure delete_my_data also removes mock-originated question_issues rows (where attempt_id is null).
create or replace function traps.delete_my_data() returns void
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 delete from traps.question_issues where student_id = gate.actor();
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
