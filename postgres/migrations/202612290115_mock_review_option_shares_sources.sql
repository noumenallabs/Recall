-- Extend traps.mock_review (from 202612280112_question_highlights.sql) to return
-- peer option shares, HTTPS source anchors (up to 8), and review provenance
-- (reviewBasis and reviewedAt) on every submitted mock review card.
begin;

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
      'title', g.title,
      'subject', g.subject,
      'stem', g.body->>'stem',
      'options', (select jsonb_agg(jsonb_build_object('text', o.opt->>'text', 'rationale', o.opt->>'rationale') order by o.ord)
        from jsonb_array_elements(g.body->'options') with ordinality as o(opt, ord)),
      'optionShares', traps.version_option_shares(g.version_id),
      'sources', coalesce((select jsonb_agg(jsonb_build_object('label', s.a->>'label', 'url', s.a->>'url') order by s.ord)
        from (
          select a, ord from jsonb_array_elements(
            case when jsonb_typeof(g.body->'anchors') = 'array' then g.body->'anchors' else '[]'::jsonb end
          ) with ordinality x(a, ord)
          where jsonb_typeof(a->'url') = 'string' and a->>'url' like 'https://%' order by ord limit 8
        ) s), '[]'::jsonb),
      'reviewBasis', g.review_basis,
      'reviewedAt', g.reviewed_at,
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
        v.body,
        coalesce(c.title, v.body->>'title', v.body->>'conceptId') as title,
        coalesce(c.subject, 'General') as subject,
        st.basis as review_basis,
        ra.reviewed_at,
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
      left join (
        select s.id, s.basis
        from gate.status s
        where s.id = any(v_session.item_ids)
      ) st on st.id = u.item_id
      left join (
        select r.version_id, max(r.created_at) as reviewed_at
        from gate.reviews r
        where r.version_id = any(v_session.version_ids)
          and r.decision = 'approve'
        group by r.version_id
      ) ra on ra.version_id = u.version_id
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

revoke all on function traps.mock_review(uuid)
  from public, authenticated, anon;
grant execute on function traps.mock_review(uuid)
  to recall_web, recall_student;

commit;
