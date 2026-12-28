begin;

-- 1. Student-scoped stem and option-rationale highlights, scoped to (student_id, item_id, version_id)
--    so character offsets never misalign when a question is revised to a newer version.
create table traps.question_highlights (
  student_id uuid not null references gate.members(user_id),
  item_id uuid not null references gate.items(id) on delete cascade,
  version_id uuid not null references gate.versions(id) on delete cascade,
  stem_ranges jsonb not null default '[]'::jsonb,
  rationale_ranges jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  primary key (student_id, item_id, version_id)
);

create index question_highlights_student_idx
  on traps.question_highlights (student_id, updated_at desc);

revoke all on traps.question_highlights
  from public, authenticated, anon, recall_web, recall_agent, recall_lead, recall_student, recall_auth_runtime;

-- Helper: validate a JSONB array of {start, end} integer text ranges.
create or replace function traps._validate_highlight_ranges(p_ranges jsonb) returns jsonb
language plpgsql immutable set search_path = pg_catalog, traps as $$
declare
  v_elem jsonb;
  v_start int;
  v_end int;
  v_count int := 0;
  v_out jsonb := '[]'::jsonb;
begin
  if p_ranges is null then
    return '[]'::jsonb;
  end if;
  if jsonb_typeof(p_ranges) <> 'array' then
    raise exception 'invalid highlight ranges' using errcode = '22023';
  end if;
  if jsonb_array_length(p_ranges) > 100 then
    raise exception 'too many highlight ranges' using errcode = '22023';
  end if;

  for v_elem in select value from jsonb_array_elements(p_ranges)
  loop
    if jsonb_typeof(v_elem) <> 'object'
       or jsonb_typeof(v_elem->'start') <> 'number'
       or jsonb_typeof(v_elem->'end') <> 'number' then
      raise exception 'invalid highlight range' using errcode = '22023';
    end if;
    if (v_elem->>'start') !~ '^\d+$' or (v_elem->>'end') !~ '^\d+$' then
      raise exception 'invalid highlight range' using errcode = '22023';
    end if;
    v_start := (v_elem->>'start')::int;
    v_end := (v_elem->>'end')::int;
    if v_start < 0 or v_end <= v_start or v_end > 20000 then
      raise exception 'invalid highlight range bounds' using errcode = '22023';
    end if;
    v_out := v_out || jsonb_build_array(jsonb_build_object('start', v_start, 'end', v_end));
    v_count := v_count + 1;
  end loop;

  return v_out;
end;
$$;

revoke all on function traps._validate_highlight_ranges(jsonb)
  from public, authenticated, anon, recall_web, recall_student, recall_agent, recall_lead, recall_auth_runtime;

-- 2. Save, update, or clear stem + option-rationale highlights for a student, item, and version.
create or replace function traps.save_question_highlights(
  p_item uuid,
  p_version uuid,
  p_stem_ranges jsonb default '[]'::jsonb,
  p_rationale_ranges jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_stem jsonb;
  v_rationales jsonb := '{}'::jsonb;
  v_key text;
  v_val jsonb;
  v_clean jsonb;
  v_updated_at timestamptz;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if p_item is null or p_version is null then
    raise exception 'invalid item or version' using errcode = '22023';
  end if;

  v_student := gate.actor();

  -- Verify the (item_id, version_id) pair exists and is available to this student
  -- (currently published, part of one of the student's mock sessions, or previously attempted).
  if not exists(
    select 1 from traps.published p
    where p.item_id = p_item and p.version_id = p_version and p.kind = 'question'
  ) and not exists(
    select 1
    from traps.mock_sessions ms
    where ms.student_id = v_student
      and p_item = any(ms.item_ids)
      and p_version = any(ms.version_ids)
      and exists(
        select 1
        from unnest(ms.item_ids, ms.version_ids) as u(item_id, version_id)
        where u.item_id = p_item and u.version_id = p_version
      )
  ) and not exists(
    select 1
    from traps.attempts a
    where a.student_id = v_student and a.item_id = p_item and a.version_id = p_version
  ) then
    raise exception 'item version not available' using errcode = '55000';
  end if;

  v_stem := traps._validate_highlight_ranges(coalesce(p_stem_ranges, '[]'::jsonb));

  if p_rationale_ranges is not null then
    if jsonb_typeof(p_rationale_ranges) <> 'object' then
      raise exception 'invalid rationale highlights' using errcode = '22023';
    end if;
    for v_key, v_val in select key, value from jsonb_each(p_rationale_ranges)
    loop
      if v_key !~ '^(?:[0-9]|1[0-1])$' then
        raise exception 'invalid option index' using errcode = '22023';
      end if;
      v_clean := traps._validate_highlight_ranges(v_val);
      if jsonb_array_length(v_clean) > 0 then
        v_rationales := v_rationales || jsonb_build_object(v_key, v_clean);
      end if;
    end loop;
  end if;

  if jsonb_array_length(v_stem) = 0 and v_rationales = '{}'::jsonb then
    delete from traps.question_highlights
    where student_id = v_student and item_id = p_item and version_id = p_version;
    return jsonb_build_object(
      'itemId', p_item,
      'versionId', p_version,
      'stem', '[]'::jsonb,
      'rationales', '{}'::jsonb,
      'updatedAt', null
    );
  end if;

  insert into traps.question_highlights (
    student_id, item_id, version_id, stem_ranges, rationale_ranges, created_at, updated_at
  ) values (
    v_student, p_item, p_version, v_stem, v_rationales, clock_timestamp(), clock_timestamp()
  )
  on conflict (student_id, item_id, version_id) do update
    set stem_ranges = excluded.stem_ranges,
        rationale_ranges = excluded.rationale_ranges,
        updated_at = clock_timestamp()
  returning updated_at into v_updated_at;

  return jsonb_build_object(
    'itemId', p_item,
    'versionId', p_version,
    'stem', v_stem,
    'rationales', v_rationales,
    'updatedAt', v_updated_at
  );
end;
$$;

revoke all on function traps.save_question_highlights(uuid, uuid, jsonb, jsonb) from public, authenticated, anon;
grant execute on function traps.save_question_highlights(uuid, uuid, jsonb, jsonb) to recall_web;

-- 3. Fetch saved highlights for the current student (all or filtered to specific item IDs),
--    keyed by "<item_id>:<version_id>" so multiple versions never collide.
create or replace function traps.get_question_highlights(p_items uuid[] default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  v_student := gate.actor();

  return coalesce((
    select jsonb_object_agg(
      qh.item_id::text || ':' || qh.version_id::text,
      jsonb_build_object(
        'itemId', qh.item_id,
        'versionId', qh.version_id,
        'stem', qh.stem_ranges,
        'rationales', qh.rationale_ranges,
        'updatedAt', qh.updated_at
      )
    )
    from traps.question_highlights qh
    where qh.student_id = v_student
      and (p_items is null or qh.item_id = any(p_items))
  ), '{}'::jsonb);
end;
$$;

revoke all on function traps.get_question_highlights(uuid[]) from public, authenticated, anon;
grant execute on function traps.get_question_highlights(uuid[]) to recall_web;

-- 4. Extend traps.answer (from 202612270200_reconcile_overlapping_functions.sql) to hydrate
--    version-scoped question highlights on reveal.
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

  return jsonb_build_object(
    'versionId', p_version,
    'correct', v_res.o_correct,
    'answerIndex', case when cardinality(v_res.o_answer_indices) = 1 then v_res.o_answer_indices[1] end,
    'answerIndices', v_res.o_answer_indices,
    'dueOn', v_res.o_due_on,
    'cleared', v_res.o_cleared,
    'conceptId', v_res.o_concept_id,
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

-- 5. Extend traps.mock_review (from 202612270200_reconcile_overlapping_functions.sql) to hydrate
--    version-scoped stem and rationale highlights on each review card.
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

-- 6. Extend traps.delete_my_data() and traps.export_my_data() to include question_highlights.
create or replace function traps.delete_my_data() returns void
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  delete from traps.bug_reports where student_id = gate.actor();
  delete from traps.saved_item_tags where student_id = gate.actor();
  delete from traps.bookmark_tags where student_id = gate.actor();
  delete from traps.question_highlights where student_id = gate.actor();
  delete from traps.question_notes where student_id = gate.actor();
  delete from traps.saved_items where student_id = gate.actor();
  delete from traps.custom_runs where student_id = gate.actor();
  delete from traps.mock_sessions where student_id = gate.actor();
  delete from traps.question_issues where student_id = gate.actor();
  delete from traps.push_subscriptions where student_id = gate.actor();
  delete from traps.last_attempt_undo where student_id = gate.actor();
  delete from traps.item_deferrals where student_id = gate.actor();
  delete from traps.item_schedule where student_id = gate.actor();
  delete from traps.qbank_resets where student_id = gate.actor();
  delete from traps.diagnostics where student_id = gate.actor();
  delete from traps.attempts where student_id = gate.actor();
  delete from traps.entries where student_id = gate.actor();
  delete from traps.gt_logs where student_id = gate.actor();
  delete from traps.student_concepts where student_id = gate.actor();
  delete from traps.prefs where student_id = gate.actor();
end;
$$;

create or replace function traps.export_my_data() returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  v_student := gate.actor();

  return jsonb_build_object(
    'gtLogs', coalesce((
      select jsonb_agg(to_jsonb(g) order by g.created_at)
      from traps.gt_logs g where g.student_id = v_student
    ), '[]'::jsonb),
    'entries', coalesce((
      select jsonb_agg(to_jsonb(e) order by e.created_at)
      from traps.entries e where e.student_id = v_student
    ), '[]'::jsonb),
    'studentConcepts', coalesce((
      select jsonb_agg(to_jsonb(sc))
      from traps.student_concepts sc where sc.student_id = v_student
    ), '[]'::jsonb),
    'attempts', coalesce((
      select jsonb_agg(to_jsonb(a) order by a.id)
      from traps.attempts a where a.student_id = v_student
    ), '[]'::jsonb),
    'schedule', coalesce((
      select jsonb_agg(to_jsonb(s) order by s.item_id)
      from traps.item_schedule s where s.student_id = v_student
    ), '[]'::jsonb),
    'diagnostics', coalesce((
      select jsonb_agg(to_jsonb(d) order by d.started_at)
      from traps.diagnostics d where d.student_id = v_student
    ), '[]'::jsonb),
    'questionNotes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'itemId', qn.item_id,
        'note', qn.note,
        'createdAt', qn.created_at,
        'updatedAt', qn.updated_at
      ) order by qn.updated_at desc, qn.item_id)
      from traps.question_notes qn where qn.student_id = v_student
    ), '[]'::jsonb),
    'questionHighlights', coalesce((
      select jsonb_agg(jsonb_build_object(
        'itemId', qh.item_id,
        'versionId', qh.version_id,
        'stem', qh.stem_ranges,
        'rationales', qh.rationale_ranges,
        'createdAt', qh.created_at,
        'updatedAt', qh.updated_at
      ) order by qh.updated_at desc, qh.item_id, qh.version_id)
      from traps.question_highlights qh where qh.student_id = v_student
    ), '[]'::jsonb),
    'bookmarkTags', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', bt.id,
        'label', bt.label,
        'createdAt', bt.created_at,
        'updatedAt', bt.updated_at
      ) order by bt.created_at asc, bt.id asc)
      from traps.bookmark_tags bt where bt.student_id = v_student
    ), '[]'::jsonb),
    'savedItemTags', coalesce((
      select jsonb_agg(jsonb_build_object(
        'itemId', sit.item_id,
        'tagKey', sit.tag_key,
        'createdAt', sit.created_at
      ) order by sit.created_at asc, sit.item_id asc, sit.tag_key asc)
      from traps.saved_item_tags sit where sit.student_id = v_student
    ), '[]'::jsonb),
    'prefs', coalesce((
      select jsonb_build_object(
        'exam', p.exam,
        'showMarks', p.show_marks,
        'reminder', p.reminder,
        'reminderTz', p.reminder_tz,
        'reminderEnabled', p.reminder_enabled,
        'reminderChannel', p.reminder_channel,
        'targetSitting', to_char(p.target_sitting, 'YYYY-MM-DD'),
        'dailyMinutes', p.daily_minutes,
        'weeklySchedule', to_jsonb(p.weekly_schedule),
        'dailyNewCap', p.daily_new_cap,
        'dailyReviewCap', p.daily_review_cap,
        'desiredRetention', p.desired_retention,
        'leechThreshold', p.leech_threshold,
        'leechAction', p.leech_action,
        'theme', p.theme,
        'textSize', p.text_size,
        'onboardingStartedAt', p.onboarding_started_at,
        'onboardingCompletedAt', p.onboarding_completed_at,
        'onboardingSkippedAt', p.onboarding_skipped_at
      )
      from traps.prefs p where p.student_id = v_student
    ), 'null'::jsonb)
  );
end;
$$;

commit;
