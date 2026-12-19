begin;

-- Server-enforced mock section timers, auto-resume (traps.active_mock),
-- irreversible section advancement (traps.advance_mock_section), and full
-- post-mock review across wrong, skipped, marked, and correct items.

alter table traps.mock_sessions
 add column if not exists active_section_index int not null default 0;

-- Internal helper: build the key-free ServerMockSession payload for a session row.
create or replace function traps.mock_session_payload(p_session traps.mock_sessions) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_items jsonb;
 v_active_idx int;
 v_active_sec jsonb;
 v_active_start int := 0;
 v_active_end int := 0;
 v_last_visited int;
begin
 v_active_idx := greatest(0, coalesce(p_session.active_section_index, 0));
 if jsonb_array_length(coalesce(p_session.sections, '[]'::jsonb)) > 0 then
  v_active_idx := least(v_active_idx, jsonb_array_length(p_session.sections) - 1);
  v_active_sec := p_session.sections -> v_active_idx;
  v_active_start := coalesce((v_active_sec->>'startIndex')::int, 0);
  v_active_end := coalesce((v_active_sec->>'endIndex')::int, cardinality(p_session.item_ids));
 else
  v_active_start := 0;
  v_active_end := cardinality(p_session.item_ids);
 end if;

 select ma.item_index into v_last_visited
 from traps.mock_answers ma
 where ma.session_id = p_session.id
   and ma.visited = true
   and ma.item_index >= v_active_start
   and ma.item_index < v_active_end
 order by ma.updated_at desc, ma.item_index asc
 limit 1;

 if v_last_visited is null then
  v_last_visited := v_active_start;
 end if;

 -- Key-free items with any saved mock_answers state merged.
 select coalesce(jsonb_agg(
  jsonb_build_object(
   'itemIndex', (u.ord - 1)::int,
   'itemId', u.item_id,
   'versionId', u.version_id,
   'subject', c.subject,
   'selectionKind', traps.question_selection_kind(v.body),
   'stem', v.body->>'stem',
   'options', (select jsonb_agg(o.opt->'text' order by o.ord)
     from jsonb_array_elements(v.body->'options') with ordinality as o(opt, ord)),
   'selectedIndices', coalesce(ma.selected_indices, '{}'::int[]),
   'confidence', ma.confidence,
   'marked', coalesce(ma.marked, false),
   'visited', coalesce(ma.visited, (u.ord - 1)::int = v_active_start)
  ) order by u.ord
 ), '[]'::jsonb)
 into v_items
 from unnest(p_session.item_ids, p_session.version_ids) with ordinality as u(item_id, version_id, ord)
 join gate.versions v on v.id = u.version_id
 left join traps.concepts c on c.concept_id = v.body->>'conceptId'
 left join traps.mock_answers ma on ma.session_id = p_session.id and ma.item_index = (u.ord - 1)::int;

 return jsonb_build_object(
  'sessionId', p_session.id,
  'profileId', p_session.profile_id,
  'startedAt', p_session.started_at,
  'deadlineAt', p_session.deadline_at,
  'serverNow', clock_timestamp(),
  'totalItems', cardinality(p_session.item_ids),
  'activeSectionIndex', v_active_idx,
  'lastVisitedIndex', v_last_visited,
  'sections', p_session.sections,
  'items', v_items
 );
end;
$$;

-- Internal helper: lock any expired section(s), advance to the next open section,
-- or auto-submit the session if the final section has expired.
create or replace function traps.sync_mock_session(p_session_id uuid) returns traps.mock_sessions
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_session traps.mock_sessions;
 v_sections jsonb;
 v_count int;
 v_active int;
 v_now timestamptz := clock_timestamp();
 v_sec jsonb;
 v_sec_deadline timestamptz;
 v_next_sec jsonb;
 v_next_dur int;
 v_changed boolean := false;
begin
 select * into v_session from traps.mock_sessions ms where ms.id = p_session_id for update;
 if not found or v_session.submitted_at is not null then
  return v_session;
 end if;

 v_sections := coalesce(v_session.sections, '[]'::jsonb);
 v_count := jsonb_array_length(v_sections);
 v_active := greatest(0, coalesce(v_session.active_section_index, 0));

 if v_count = 0 then
  if v_now >= v_session.deadline_at then
   perform traps.submit_mock(v_session.id);
   select * into v_session from traps.mock_sessions ms where ms.id = p_session_id;
  end if;
  return v_session;
 end if;

 v_active := least(v_active, v_count - 1);

 while v_active < v_count loop
  v_sec := v_sections -> v_active;
  v_sec_deadline := (v_sec->>'deadlineAt')::timestamptz;

  -- Legacy unsubmitted session without per-section deadlines: fall back to global deadline.
  if v_sec_deadline is null then
   if v_now >= v_session.deadline_at then
    perform traps.submit_mock(v_session.id);
    select * into v_session from traps.mock_sessions ms where ms.id = p_session_id;
   end if;
   exit;
  end if;

  if v_now < v_sec_deadline then
   exit;
  end if;

  -- Current section deadline has expired: lock it permanently.
  v_sections := jsonb_set(
   v_sections,
   array[v_active::text],
   v_sec || jsonb_build_object('locked', true, 'lockedAt', v_sec_deadline)
  );
  v_changed := true;

  if v_active + 1 < v_count then
   v_next_sec := v_sections -> (v_active + 1);
   v_next_dur := greatest(60, coalesce((v_next_sec->>'durationSeconds')::int, 60));
   v_sections := jsonb_set(
    v_sections,
    array[(v_active + 1)::text],
    v_next_sec || jsonb_build_object(
     'startedAt', v_sec_deadline,
     'deadlineAt', v_sec_deadline + make_interval(secs => v_next_dur),
     'locked', false,
     'lockedAt', null
    )
   );
   v_active := v_active + 1;
  else
   -- Final section expired: persist locked sections and auto-submit.
   update traps.mock_sessions
   set sections = v_sections, active_section_index = v_active
   where id = v_session.id;
   perform traps.submit_mock(v_session.id);
   select * into v_session from traps.mock_sessions ms where ms.id = p_session_id;
   return v_session;
  end if;
 end loop;

 if v_changed then
  update traps.mock_sessions
  set sections = v_sections, active_section_index = v_active
  where id = v_session.id
  returning * into v_session;
 end if;

 return v_session;
end;
$$;

create or replace function traps.start_mock(p_profile text default 'neet-pg') returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_session traps.mock_sessions;
 v_target_total int;
 v_section_count int;
 v_sec_duration_min int;
 v_ids uuid[];
 v_versions uuid[];
 v_total int;
 v_sections jsonb := '[]'::jsonb;
 v_s int;
 v_base int;
 v_rem int;
 v_cursor int := 0;
 v_cnt int;
 v_sec_dur_min int;
 v_sec_dur_sec int;
 v_total_duration_sec int := 0;
 v_now timestamptz;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 if p_profile is null or p_profile not in ('neet-pg','ini-cet') then
  raise exception 'invalid mock profile' using errcode='22023';
 end if;
 v_student := gate.actor();
 perform traps.lock_student(v_student);

 -- Check for an unsubmitted session for this profile; sync expired sections / auto-submit if needed.
 select * into v_session
 from traps.mock_sessions ms
 where ms.student_id = v_student and ms.profile_id = p_profile and ms.submitted_at is null
 order by ms.started_at desc
 limit 1;

 if v_session.id is not null then
  v_session := traps.sync_mock_session(v_session.id);
  if v_session.submitted_at is not null then
   v_session := null;
  end if;
 end if;

 if v_session.id is null then
  if p_profile = 'neet-pg' then
   v_target_total := 180; v_section_count := 5; v_sec_duration_min := 42;
  else
   v_target_total := 200; v_section_count := 4; v_sec_duration_min := 45;
  end if;

  select array_agg(x.item_id order by x.round, x.h, x.item_id),
         array_agg(x.version_id order by x.round, x.h, x.item_id)
  into v_ids, v_versions
  from (
   select p.item_id, p.version_id,
    md5(v_student::text || p.item_id::text || clock_timestamp()::text) as h,
    row_number() over (partition by c.subject order by md5(v_student::text || p.item_id::text || clock_timestamp()::text), p.item_id) as round
   from traps.published p
   join traps.concepts c on c.concept_id = p.concept_id
   where p.kind = 'question'
     and not exists (
      select 1 from traps.diagnostics d
      where d.student_id = v_student and d.finished_at is null and p.item_id = any(d.item_ids)
     )
   order by round, h, p.item_id
   limit v_target_total
  ) x;

  if v_ids is null or cardinality(v_ids) = 0 then
   raise exception 'no reviewed questions yet' using errcode='55000';
  end if;

  v_now := clock_timestamp();
  v_total := cardinality(v_ids);
  v_section_count := least(v_section_count, v_total);
  v_base := v_total / v_section_count;
  v_rem := v_total % v_section_count;

  for v_s in 0..(v_section_count - 1) loop
   v_cnt := v_base + case when v_s < v_rem then 1 else 0 end;
   v_sec_dur_min := greatest(1, round((v_cnt::numeric / (v_target_total::numeric / case when p_profile = 'neet-pg' then 5 else 4 end)) * v_sec_duration_min)::int);
   v_sec_dur_sec := v_sec_dur_min * 60;
   v_total_duration_sec := v_total_duration_sec + v_sec_dur_sec;
   v_sections := v_sections || jsonb_build_array(jsonb_build_object(
    'index', v_s,
    'label', 'Section ' || (v_s + 1),
    'startIndex', v_cursor,
    'endIndex', v_cursor + v_cnt,
    'durationSeconds', v_sec_dur_sec,
    'startedAt', case when v_s = 0 then v_now else null end,
    'deadlineAt', case when v_s = 0 then v_now + make_interval(secs => v_sec_dur_sec) else null end,
    'locked', false,
    'lockedAt', null
   ));
   v_cursor := v_cursor + v_cnt;
  end loop;

  insert into traps.mock_sessions(student_id, profile_id, started_at, deadline_at, item_ids, version_ids, sections, active_section_index)
  values (v_student, p_profile, v_now, v_now + make_interval(secs => greatest(300, v_total_duration_sec)), v_ids, v_versions, v_sections, 0)
  returning * into v_session;
 end if;

 return traps.mock_session_payload(v_session);
end;
$$;

-- Fetch the student's active unsubmitted mock (if any), auto-advancing expired sections
-- or auto-submitting an expired session. Never creates a new mock.
create or replace function traps.active_mock() returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_session traps.mock_sessions;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();

 select * into v_session
 from traps.mock_sessions ms
 where ms.student_id = v_student and ms.submitted_at is null
 order by ms.started_at desc
 limit 1;

 if v_session.id is null then
  return null;
 end if;

 v_session := traps.sync_mock_session(v_session.id);
 if v_session.submitted_at is not null then
  return null;
 end if;

 return traps.mock_session_payload(v_session);
end;
$$;

create or replace function traps.save_mock_answer(
 p_session_id uuid,
 p_item_index int,
 p_selected_indices int[],
 p_confidence text,
 p_marked boolean default false,
 p_visited boolean default true
) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_session traps.mock_sessions;
 v_active_idx int;
 v_active_sec jsonb;
 v_start_idx int;
 v_end_idx int;
 v_sec_deadline timestamptz;
 v_item_id uuid;
 v_version_id uuid;
 v_choices int[];
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 select * into v_session from traps.mock_sessions ms where ms.id = p_session_id and ms.student_id = v_student for update;
 if not found then raise exception 'mock session not found' using errcode='55000'; end if;
 if v_session.submitted_at is not null then raise exception 'mock already submitted' using errcode='55000'; end if;

 if p_item_index is null or p_item_index < 0 or p_item_index >= cardinality(v_session.item_ids) then
  raise exception 'item index out of range' using errcode='22023';
 end if;
 if p_confidence is not null and p_confidence not in ('sure','unsure','guess') then
  raise exception 'invalid confidence' using errcode='22023';
 end if;

 if jsonb_array_length(coalesce(v_session.sections, '[]'::jsonb)) > 0 then
  v_active_idx := greatest(0, least(coalesce(v_session.active_section_index, 0), jsonb_array_length(v_session.sections) - 1));
  v_active_sec := v_session.sections -> v_active_idx;
  if coalesce((v_active_sec->>'locked')::boolean, false) then
   raise exception 'section is locked' using errcode='55000';
  end if;

  v_start_idx := coalesce((v_active_sec->>'startIndex')::int, 0);
  v_end_idx := coalesce((v_active_sec->>'endIndex')::int, cardinality(v_session.item_ids));
  if p_item_index < v_start_idx then
   raise exception 'section is locked' using errcode='55000';
  end if;
  if p_item_index >= v_end_idx then
   raise exception 'section not open yet' using errcode='55000';
  end if;

  v_sec_deadline := (v_active_sec->>'deadlineAt')::timestamptz;
  if v_sec_deadline is not null and clock_timestamp() > v_sec_deadline + interval '15 seconds' then
   raise exception 'section deadline passed' using errcode='55000';
  end if;
 end if;

 if clock_timestamp() > v_session.deadline_at + interval '15 seconds' then
  raise exception 'mock deadline passed' using errcode='55000';
 end if;

 v_item_id := v_session.item_ids[p_item_index + 1];
 v_version_id := v_session.version_ids[p_item_index + 1];
 select coalesce(array_agg(distinct i order by i), '{}'::int[]) into v_choices
 from unnest(coalesce(p_selected_indices, '{}'::int[])) c(i) where i is not null and i >= 0 and i < 12;

 insert into traps.mock_answers(session_id, item_index, item_id, version_id, selected_indices, confidence, marked, visited, updated_at)
 values (v_session.id, p_item_index, v_item_id, v_version_id, v_choices, p_confidence, coalesce(p_marked, false), coalesce(p_visited, true), clock_timestamp())
 on conflict (session_id, item_index) do update set
  selected_indices = excluded.selected_indices,
  confidence = excluded.confidence,
  marked = excluded.marked,
  visited = excluded.visited,
  updated_at = excluded.updated_at;

 return jsonb_build_object('ok', true, 'savedAt', clock_timestamp());
end;
$$;

-- Update batched mock answer persistence to enforce active section bounds and section deadlines
-- identically to traps.save_mock_answer.
create or replace function traps.save_mock_answers(
 p_session_id uuid,
 p_answers jsonb
) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_session traps.mock_sessions;
 v_total int;
 v_len int;
 v_elem jsonb;
 v_opt jsonb;
 v_idx int;
 v_conf text;
 v_now timestamptz;
 v_saved int;
 v_has_sections boolean := false;
 v_active_idx int;
 v_active_sec jsonb;
 v_start_idx int;
 v_end_idx int;
 v_sec_deadline timestamptz;
begin
 if gate.role_of() is distinct from 'student' then
  raise exception 'not permitted' using errcode='42501';
 end if;

 if p_answers is null or jsonb_typeof(p_answers) <> 'array' then
  raise exception 'invalid answers batch' using errcode='22023';
 end if;
 v_len := jsonb_array_length(p_answers);
 if v_len < 1 or v_len > 200 then
  raise exception 'invalid answers batch size' using errcode='22023';
 end if;

 v_student := gate.actor();
 select * into v_session
 from traps.mock_sessions ms
 where ms.id = p_session_id and ms.student_id = v_student
 for update;
 if not found then
  raise exception 'mock session not found' using errcode='55000';
 end if;
 if v_session.submitted_at is not null then
  raise exception 'mock already submitted' using errcode='55000';
 end if;
 if clock_timestamp() > v_session.deadline_at + interval '60 seconds' then
  raise exception 'mock deadline passed' using errcode='55000';
 end if;

 v_total := cardinality(v_session.item_ids);

 if jsonb_array_length(coalesce(v_session.sections, '[]'::jsonb)) > 0 then
  v_has_sections := true;
  v_active_idx := greatest(0, least(coalesce(v_session.active_section_index, 0), jsonb_array_length(v_session.sections) - 1));
  v_active_sec := v_session.sections -> v_active_idx;
  if coalesce((v_active_sec->>'locked')::boolean, false) then
   raise exception 'section is locked' using errcode='55000';
  end if;
  v_start_idx := coalesce((v_active_sec->>'startIndex')::int, 0);
  v_end_idx := coalesce((v_active_sec->>'endIndex')::int, v_total);
  v_sec_deadline := (v_active_sec->>'deadlineAt')::timestamptz;
  if v_sec_deadline is not null and clock_timestamp() > v_sec_deadline + interval '15 seconds' then
   raise exception 'section deadline passed' using errcode='55000';
  end if;
 end if;

 for v_elem in select elem from jsonb_array_elements(p_answers) as e(elem) loop
  if v_elem is null or jsonb_typeof(v_elem) <> 'object' then
   raise exception 'invalid answer entry' using errcode='22023';
  end if;

  if v_elem->'itemIndex' is null
     or jsonb_typeof(v_elem->'itemIndex') <> 'number'
     or (v_elem->>'itemIndex') !~ '^\d{1,6}$' then
   raise exception 'item index out of range' using errcode='22023';
  end if;
  v_idx := (v_elem->>'itemIndex')::int;
  if v_idx < 0 or v_idx >= v_total then
   raise exception 'item index out of range' using errcode='22023';
  end if;

  if v_elem->'confidence' is not null and jsonb_typeof(v_elem->'confidence') <> 'null' then
   if jsonb_typeof(v_elem->'confidence') <> 'string' then
    raise exception 'invalid confidence' using errcode='22023';
   end if;
   v_conf := v_elem->>'confidence';
   if v_conf not in ('sure','unsure','guess') then
    raise exception 'invalid confidence' using errcode='22023';
   end if;
  end if;

  if v_elem->'selectedIndices' is null
     or jsonb_typeof(v_elem->'selectedIndices') <> 'array'
     or jsonb_array_length(v_elem->'selectedIndices') > 12 then
   raise exception 'invalid selected indices' using errcode='22023';
  end if;
  for v_opt in select opt from jsonb_array_elements(v_elem->'selectedIndices') as o(opt) loop
   if v_opt is null
      or jsonb_typeof(v_opt) <> 'number'
      or (v_opt #>> '{}') !~ '^\d{1,2}$'
      or (v_opt #>> '{}')::int < 0
      or (v_opt #>> '{}')::int >= 12 then
    raise exception 'invalid selected indices' using errcode='22023';
   end if;
  end loop;

  if v_elem->'marked' is null or jsonb_typeof(v_elem->'marked') <> 'boolean' then
   raise exception 'invalid marked flag' using errcode='22023';
  end if;
  if v_elem->'visited' is null or jsonb_typeof(v_elem->'visited') <> 'boolean' then
   raise exception 'invalid visited flag' using errcode='22023';
  end if;

  if v_has_sections then
   if v_idx < v_start_idx then
    raise exception 'section is locked' using errcode='55000';
   end if;
   if v_idx >= v_end_idx then
    raise exception 'section not open yet' using errcode='55000';
   end if;
  end if;
 end loop;

 v_now := clock_timestamp();

 with parsed as (
  select
   e.ord,
   (e.elem->>'itemIndex')::int as item_index,
   coalesce((
    select array_agg(distinct (x.val)::int order by (x.val)::int)
    from jsonb_array_elements_text(e.elem->'selectedIndices') as x(val)
   ), '{}'::int[]) as selected_indices,
   case
    when e.elem->'confidence' is null or jsonb_typeof(e.elem->'confidence') = 'null' then null
    else e.elem->>'confidence'
   end as confidence,
   (e.elem->>'marked')::boolean as marked,
   (e.elem->>'visited')::boolean as visited
  from jsonb_array_elements(p_answers) with ordinality as e(elem, ord)
 ),
 deduped as (
  select distinct on (item_index)
   item_index, selected_indices, confidence, marked, visited
  from parsed
  order by item_index, ord desc
 )
 insert into traps.mock_answers(
  session_id, item_index, item_id, version_id,
  selected_indices, confidence, marked, visited, updated_at
 )
 select
  v_session.id,
  d.item_index,
  v_session.item_ids[d.item_index + 1],
  v_session.version_ids[d.item_index + 1],
  d.selected_indices,
  d.confidence,
  d.marked,
  d.visited,
  v_now
 from deduped d
 on conflict (session_id, item_index) do update set
  selected_indices = excluded.selected_indices,
  confidence = excluded.confidence,
  marked = excluded.marked,
  visited = excluded.visited,
  updated_at = excluded.updated_at;

 get diagnostics v_saved = row_count;
 return jsonb_build_object('ok', true, 'savedCount', v_saved, 'savedAt', v_now);
end;
$$;

-- Permanently lock the active section and open the next section with a fresh server deadline.
create or replace function traps.advance_mock_section(
 p_session_id uuid,
 p_expected_section int default null
) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_session traps.mock_sessions;
 v_sections jsonb;
 v_count int;
 v_active int;
 v_next int;
 v_now timestamptz := clock_timestamp();
 v_cur_sec jsonb;
 v_next_sec jsonb;
 v_next_dur int;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 select * into v_session from traps.mock_sessions ms where ms.id = p_session_id and ms.student_id = v_student for update;
 if not found then raise exception 'mock session not found' using errcode='55000'; end if;
 if v_session.submitted_at is not null then raise exception 'mock already submitted' using errcode='55000'; end if;

 v_sections := coalesce(v_session.sections, '[]'::jsonb);
 v_count := jsonb_array_length(v_sections);
 v_active := greatest(0, coalesce(v_session.active_section_index, 0));

 if p_expected_section is not null and v_active <> p_expected_section then
  return traps.mock_session_payload(v_session);
 end if;

 if v_count = 0 or v_active >= v_count - 1 then
  raise exception 'no next section' using errcode='55000';
 end if;

 v_cur_sec := v_sections -> v_active;
 v_next := v_active + 1;
 v_next_sec := v_sections -> v_next;
 v_next_dur := greatest(60, coalesce((v_next_sec->>'durationSeconds')::int, 60));

 v_sections := jsonb_set(
  v_sections,
  array[v_active::text],
  v_cur_sec || jsonb_build_object('locked', true, 'lockedAt', v_now)
 );
 v_sections := jsonb_set(
  v_sections,
  array[v_next::text],
  v_next_sec || jsonb_build_object(
   'startedAt', v_now,
   'deadlineAt', v_now + make_interval(secs => v_next_dur),
   'locked', false,
   'lockedAt', null
  )
 );

 update traps.mock_sessions
 set sections = v_sections, active_section_index = v_next
 where id = v_session.id
 returning * into v_session;

 return traps.mock_session_payload(v_session);
end;
$$;

create or replace function traps.submit_mock(p_session_id uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_session traps.mock_sessions;
 v_mark_right numeric;
 v_mark_wrong numeric;
 v_break_even numeric;
 v_result jsonb;
 v_now timestamptz := clock_timestamp();
 v_locked_sections jsonb;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 select * into v_session from traps.mock_sessions ms where ms.id = p_session_id and ms.student_id = v_student for update;
 if not found then raise exception 'mock session not found' using errcode='55000'; end if;
 if v_session.submitted_at is not null and v_session.result is not null then
  return v_session.result;
 end if;

 if v_session.profile_id = 'neet-pg' then
  v_mark_right := 4; v_mark_wrong := -1; v_break_even := 20.0;
 else
  v_mark_right := 1; v_mark_wrong := -1.0 / 3.0; v_break_even := 25.0;
 end if;

 with graded as (
  select
   (u.ord - 1)::int as item_index,
   u.item_id,
   u.version_id,
   v.body->>'conceptId' as concept_id,
   coalesce(c.title, v.body->>'title', v.body->>'conceptId') as title,
   coalesce(c.subject, 'General') as subject,
   coalesce(ma.selected_indices, '{}'::int[]) as selected_indices,
   ma.confidence,
   traps.question_answer_indices(v.body) as key_indices,
   cardinality(coalesce(ma.selected_indices, '{}'::int[])) > 0 as is_answered,
   (cardinality(coalesce(ma.selected_indices, '{}'::int[])) > 0
     and coalesce(ma.selected_indices, '{}'::int[]) = traps.question_answer_indices(v.body)) as is_correct
  from unnest(v_session.item_ids, v_session.version_ids) with ordinality as u(item_id, version_id, ord)
  join gate.versions v on v.id = u.version_id
  left join traps.concepts c on c.concept_id = v.body->>'conceptId'
  left join traps.mock_answers ma on ma.session_id = v_session.id and ma.item_index = (u.ord - 1)::int
 ),
 totals as (
  select
   count(*)::int as total_items,
   count(*) filter (where is_answered)::int as answered,
   count(*) filter (where is_correct)::int as correct,
   count(*) filter (where is_answered and not is_correct)::int as wrong,
   count(*) filter (where not is_answered)::int as skipped
  from graded
 ),
 conf_rows as (
  select
   coalesce(confidence, 'unmarked') as conf,
   count(*) filter (where is_correct)::int as r_cnt,
   count(*) filter (where is_answered and not is_correct)::int as w_cnt
  from graded
  where is_answered
  group by coalesce(confidence, 'unmarked')
 ),
 past_misses as (
  select ms.id as sid, (elem->>'conceptId') as concept_id, (elem->>'title') as title, (elem->>'subject') as subject
  from traps.mock_sessions ms,
   lateral jsonb_array_elements(coalesce(ms.result->'missedConcepts', '[]'::jsonb)) elem
  where ms.student_id = v_student and ms.submitted_at is not null and ms.id <> v_session.id
  union all
  select distinct v_session.id, g.concept_id, g.title, g.subject
  from graded g where g.is_answered and not g.is_correct and g.concept_id is not null
 ),
 recurring as (
  select concept_id, max(title) as title, max(subject) as subject, count(distinct sid)::int as mocks_missed
  from past_misses
  group by concept_id
  having count(distinct sid) >= 2
  order by mocks_missed desc, max(title)
  limit 10
 )
 select jsonb_build_object(
  'sessionId', v_session.id,
  'profileId', v_session.profile_id,
  'submittedAt', v_now,
  'totalItems', t.total_items,
  'answered', t.answered,
  'correct', t.correct,
  'wrong', t.wrong,
  'skipped', t.skipped,
  'score', round((t.correct * v_mark_right + t.wrong * v_mark_wrong)::numeric, 2),
  'maxScore', round((t.total_items * v_mark_right)::numeric, 2),
  'markCorrect', v_mark_right,
  'markWrong', round(v_mark_wrong::numeric, 2),
  'byConfidence', jsonb_build_object(
   'sure', coalesce((select jsonb_build_object('right', r_cnt, 'wrong', w_cnt, 'marks', round((r_cnt * v_mark_right + w_cnt * v_mark_wrong)::numeric, 2)) from conf_rows where conf = 'sure'), jsonb_build_object('right', 0, 'wrong', 0, 'marks', 0)),
   'unsure', coalesce((select jsonb_build_object('right', r_cnt, 'wrong', w_cnt, 'marks', round((r_cnt * v_mark_right + w_cnt * v_mark_wrong)::numeric, 2)) from conf_rows where conf = 'unsure'), jsonb_build_object('right', 0, 'wrong', 0, 'marks', 0)),
   'guess', coalesce((select jsonb_build_object('right', r_cnt, 'wrong', w_cnt, 'marks', round((r_cnt * v_mark_right + w_cnt * v_mark_wrong)::numeric, 2)) from conf_rows where conf = 'guess'), jsonb_build_object('right', 0, 'wrong', 0, 'marks', 0)),
   'unmarked', coalesce((select jsonb_build_object('right', r_cnt, 'wrong', w_cnt, 'marks', round((r_cnt * v_mark_right + w_cnt * v_mark_wrong)::numeric, 2)) from conf_rows where conf = 'unmarked'), jsonb_build_object('right', 0, 'wrong', 0, 'marks', 0))
  ),
  'confidentMisses', jsonb_build_object(
   'count', (select count(*)::int from graded where is_answered and not is_correct and confidence = 'sure'),
   'marksLost', round(((select count(*) from graded where is_answered and not is_correct and confidence = 'sure') * abs(v_mark_wrong))::numeric, 2),
   'items', coalesce((select jsonb_agg(jsonb_build_object('itemId', item_id, 'conceptId', concept_id, 'title', title, 'subject', subject) order by item_index)
     from graded where is_answered and not is_correct and confidence = 'sure'), '[]'::jsonb)
  ),
  'guessAccuracy', (
   select jsonb_build_object(
    'answered', count(*)::int,
    'correct', count(*) filter (where is_correct)::int,
    'rate', case when count(*) > 0 then round((count(*) filter (where is_correct)::numeric / count(*)::numeric) * 100, 1) else null end,
    'breakEvenRate', v_break_even
   )
   from graded where is_answered and confidence = 'guess'
  ),
  'recurringTopics', coalesce((select jsonb_agg(jsonb_build_object('conceptId', concept_id, 'title', title, 'subject', subject, 'mocksMissed', mocks_missed)) from recurring), '[]'::jsonb),
  'missedConcepts', coalesce((select jsonb_agg(distinct jsonb_build_object('conceptId', concept_id, 'title', title, 'subject', subject)) from graded where is_answered and not is_correct and concept_id is not null), '[]'::jsonb),
  'bySubject', coalesce((select jsonb_agg(jsonb_build_object(
   'subject', s.subject, 'total', s.total, 'correct', s.correct, 'wrong', s.wrong, 'skipped', s.skipped
  ) order by s.subject) from (
   select subject, count(*)::int as total, count(*) filter (where is_correct)::int as correct,
    count(*) filter (where is_answered and not is_correct)::int as wrong,
    count(*) filter (where not is_answered)::int as skipped
   from graded group by subject
  ) s), '[]'::jsonb)
 )
 into v_result
 from totals t;

 select coalesce(jsonb_agg(
  sec || jsonb_build_object(
   'locked', true,
   'lockedAt', coalesce(sec->'lockedAt', to_jsonb(v_now))
  ) order by ord
 ), '[]'::jsonb)
 into v_locked_sections
 from jsonb_array_elements(coalesce(v_session.sections, '[]'::jsonb)) with ordinality as s(sec, ord);

 update traps.mock_sessions
 set submitted_at = v_now, result = v_result, sections = v_locked_sections
 where id = v_session.id;

 return v_result;
end;
$$;

-- Full post-mock review: all items in a submitted mock with outcome, marked flag,
-- sectionIndex, selectedIndices, answerIndices, and rationales. Never before submission.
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

revoke all on function
 traps.mock_session_payload(traps.mock_sessions),
 traps.sync_mock_session(uuid),
 traps.active_mock(),
 traps.advance_mock_section(uuid, int)
from public, authenticated, anon, recall_web, recall_agent, recall_lead, recall_student, recall_auth_runtime;

grant execute on function
 traps.active_mock(),
 traps.advance_mock_section(uuid, int)
to recall_web;

commit;
