-- Return each concept's published core and trap summary from traps.answer and traps.mock_review,
-- and include conceptId on every traps.mock_review item.
begin;

create or replace function traps.answer(
  p_item uuid,
  p_version uuid,
  p_choices int[],
  p_confidence text,
  p_mode text,
  p_key uuid,
  p_elapsed_ms int,
  p_custom_run_id uuid,
  p_resume_hash text,
  p_resume_item_id uuid
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_res record;
  v_contrast jsonb := null;
  v_custom_run_updated boolean := false;
  v_concept_summary jsonb := null;
begin
  if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode = '42501'; end if;

  if p_custom_run_id is null then
    if p_resume_hash is not null or p_resume_item_id is not null then
      raise exception 'invalid resume cursor' using errcode = '22023';
    end if;
  else
    if (p_resume_hash is null) <> (p_resume_item_id is null) then
      raise exception 'invalid resume cursor' using errcode = '22023';
    end if;
    if p_resume_hash is not null and p_resume_hash !~ '^[0-9a-f]{32}$' then
      raise exception 'invalid resume cursor' using errcode = '22023';
    end if;
  end if;

  v_student := gate.actor();
  perform traps.lock_student(v_student);

  select * into v_res
  from traps._grade_answer(v_student, p_item, p_version, p_choices, p_confidence, p_mode, p_key, p_elapsed_ms);

  if p_custom_run_id is not null then
    if v_res.o_inserted then
      update traps.custom_runs
      set resume_hash = coalesce(p_resume_hash, resume_hash),
          resume_item_id = coalesce(p_resume_item_id, resume_item_id),
          answered_count = answered_count + 1,
          correct_count = correct_count + case when v_res.o_correct then 1 else 0 end,
          updated_at = clock_timestamp()
      where id = p_custom_run_id
        and student_id = v_student
        and dismissed_at is null
        and status = 'active';
      v_custom_run_updated := found;
    else
      v_custom_run_updated := exists(
        select 1 from traps.custom_runs
        where id = p_custom_run_id
          and student_id = v_student
          and dismissed_at is null
          and status = 'active'
      );
    end if;
  end if;

  if not v_res.o_correct then
    v_contrast := traps.contrast_card_after_misses(v_res.o_concept_id);
  end if;

  select jsonb_build_object(
    'title', coalesce(nullif(btrim(n.body->>'title'), ''), c.title),
    'core', coalesce(n.body->>'core', ''),
    'trap', coalesce(n.body->>'trap', '')
  )
  into v_concept_summary
  from traps.published_items() n
  left join traps.concepts c on c.concept_id = n.concept_id
  where n.kind = 'note' and n.concept_id = v_res.o_concept_id
  order by n.item_id
  limit 1;

  return jsonb_build_object(
    'versionId', p_version,
    'correct', v_res.o_correct,
    'answerIndex', case when cardinality(v_res.o_answer_indices) = 1 then v_res.o_answer_indices[1] end,
    'answerIndices', v_res.o_answer_indices,
    'dueOn', v_res.o_due_on,
    'cleared', v_res.o_cleared,
    'conceptId', v_res.o_concept_id,
    'conceptSummary', v_concept_summary,
    'leech', v_res.o_leech,
    'options', (select jsonb_agg(jsonb_build_object('text', o.opt->>'text', 'rationale', o.opt->>'rationale') order by o.ord)
      from jsonb_array_elements(v_res.o_pub_body->'options') with ordinality as o(opt, ord)),
    'sources', coalesce((select jsonb_agg(jsonb_build_object('label', s.a->>'label', 'url', s.a->>'url') order by s.ord)
      from (
        select a, ord from jsonb_array_elements(
          case when jsonb_typeof(v_res.o_pub_body->'anchors') = 'array' then v_res.o_pub_body->'anchors' else '[]'::jsonb end
        ) with ordinality x(a, ord)
        where jsonb_typeof(a->'url') = 'string' and a->>'url' like 'https://%' order by ord limit 8
      ) s), '[]'::jsonb),
    'optionShares', traps.version_option_shares(p_version),
    'findings', traps.version_findings(p_version),
    'saved', exists(select 1 from traps.saved_items si where si.student_id = v_student and si.item_id = p_item),
    'note', (select qn.note from traps.question_notes qn where qn.student_id = v_student and qn.item_id = p_item),
    'highlights', (
      select jsonb_build_object('stem', qh.stem_ranges, 'rationales', qh.rationale_ranges)
      from traps.question_highlights qh
      where qh.student_id = v_student and qh.item_id = p_item and qh.version_id = p_version
    ),
    'tags', coalesce((
      select jsonb_agg(sit.tag_key order by (sit.custom_tag_id is not null), sit.created_at asc, sit.tag_key asc)
      from traps.saved_item_tags sit
      where sit.student_id = v_student and sit.item_id = p_item
    ), '[]'::jsonb),
    'contrastCard', v_contrast,
    'customRunUpdated', v_custom_run_updated
  );
end;
$$;

create or replace function traps.mock_review(p_session_id uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_session traps.mock_sessions;
  v_target_sec int;
begin
  if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode = '42501'; end if;
  select * into v_session from traps.mock_sessions ms
  where ms.id = p_session_id and ms.student_id = gate.actor();
  if not found or v_session.submitted_at is null then
    raise exception 'mock not submitted' using errcode = '55000';
  end if;
  v_target_sec := case when v_session.profile_id = 'ini-cet' then 54 else 63 end;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'itemIndex', g.item_index,
      'itemId', g.item_id,
      'versionId', g.version_id,
      'sectionIndex', g.section_index,
      'conceptId', g.concept_id,
      'conceptSummary', g.concept_summary,
      'title', g.title,
      'subject', g.subject,
      'stem', g.body->>'stem',
      'options', (select jsonb_agg(jsonb_build_object('text', o.opt->>'text', 'rationale', o.opt->>'rationale') order by o.ord)
        from jsonb_array_elements(g.body->'options') with ordinality as o(opt, ord)),
      'selectedIndices', to_jsonb(g.selected_indices),
      'initialSelectedIndices', case
        when g.initial_selected_indices is not null then to_jsonb(g.initial_selected_indices)
        else null
      end,
      'changeCount', g.change_count,
      'answerChange', case
        when g.initial_selected_indices is null or cardinality(g.selected_indices) = 0
             or g.selected_indices = g.initial_selected_indices then null
        when g.initial_selected_indices = g.answer_indices and g.selected_indices <> g.answer_indices then 'right_to_wrong'
        when g.initial_selected_indices <> g.answer_indices and g.selected_indices = g.answer_indices then 'wrong_to_right'
        else 'wrong_to_wrong'
      end,
      'answerIndices', to_jsonb(g.answer_indices),
      'confidence', g.confidence,
      'marked', g.marked,
      'outcome', g.outcome,
      'elapsedMs', g.elapsed_ms,
      'targetSeconds', v_target_sec,
      'saved', g.saved,
      'note', g.note,
      'highlights', g.highlights,
      'tags', g.tags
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
        v.body->>'conceptId' as concept_id,
        cs.summary as concept_summary,
        v.body,
        coalesce(c.title, v.body->>'title', v.body->>'conceptId') as title,
        coalesce(c.subject, 'General') as subject,
        coalesce(ma.selected_indices, '{}'::int[]) as selected_indices,
        case
          when ma.initial_selected_indices is not null and cardinality(ma.initial_selected_indices) > 0
            then ma.initial_selected_indices
          else null
        end as initial_selected_indices,
        coalesce(ma.change_count, 0) as change_count,
        traps.question_answer_indices(v.body) as answer_indices,
        ma.confidence,
        coalesce(ma.marked, false) as marked,
        ma.elapsed_ms,
        case
          when cardinality(coalesce(ma.selected_indices, '{}'::int[])) = 0 then 'skipped'
          when coalesce(ma.selected_indices, '{}'::int[]) = traps.question_answer_indices(v.body) then 'correct'
          else 'wrong'
        end as outcome,
        (si.item_id is not null) as saved,
        qn.note,
        case
          when qh.item_id is not null
            then jsonb_build_object('stem', qh.stem_ranges, 'rationales', qh.rationale_ranges)
          else null
        end as highlights,
        coalesce((
          select jsonb_agg(sit.tag_key order by (sit.custom_tag_id is not null), sit.created_at asc, sit.tag_key asc)
          from traps.saved_item_tags sit
          where sit.student_id = v_session.student_id and sit.item_id = u.item_id
        ), '[]'::jsonb) as tags
      from unnest(v_session.item_ids, v_session.version_ids) with ordinality as u(item_id, version_id, ord)
      join gate.versions v on v.id = u.version_id
      left join traps.concepts c on c.concept_id = v.body->>'conceptId'
      left join lateral (
        select jsonb_build_object(
          'title', coalesce(nullif(btrim(n.body->>'title'), ''), c.title),
          'core', coalesce(n.body->>'core', ''),
          'trap', coalesce(n.body->>'trap', '')
        ) as summary
        from traps.published_items() n
        where n.kind = 'note' and n.concept_id = v.body->>'conceptId'
        order by n.item_id
        limit 1
      ) cs on true
      left join traps.mock_answers ma on ma.session_id = v_session.id and ma.item_index = (u.ord - 1)::int
      left join traps.saved_items si on si.student_id = v_session.student_id and si.item_id = u.item_id
      left join traps.question_notes qn on qn.student_id = v_session.student_id and qn.item_id = u.item_id
      left join traps.question_highlights qh
        on qh.student_id = v_session.student_id
        and qh.item_id = u.item_id
        and qh.version_id = u.version_id
    ) g
  ), '[]'::jsonb);
end;
$$;

revoke all on function
  traps.answer(uuid, uuid, int[], text, text, uuid, int, uuid, text, uuid),
  traps.mock_review(uuid)
from public, authenticated, anon;

grant execute on function
  traps.answer(uuid, uuid, int[], text, text, uuid, int, uuid, text, uuid),
  traps.mock_review(uuid)
to recall_web;

commit;
