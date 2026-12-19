-- Active mock session resume + locked exam sections.
begin;

alter table traps.mock_sessions
 add column if not exists active_section int not null default 0 check (active_section >= 0);

create or replace function traps.mock_session_payload(p_session traps.mock_sessions) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_items jsonb;
begin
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
   'visited', coalesce(ma.visited, u.ord = 1)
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
  'activeSection', p_session.active_section,
  'sections', p_session.sections,
  'items', v_items
 );
end;
$$;

create or replace function traps.active_mock() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_session traps.mock_sessions;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();

 select * into v_session
 from traps.mock_sessions ms
 where ms.student_id = v_student
   and ms.submitted_at is null
   and ms.deadline_at > clock_timestamp()
 order by ms.started_at desc
 limit 1;

 if not found then
  return null;
 end if;

 return traps.mock_session_payload(v_session);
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
 v_total_duration_min numeric := 0;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 if p_profile is null or p_profile not in ('neet-pg','ini-cet') then
  raise exception 'invalid mock profile' using errcode='22023';
 end if;
 v_student := gate.actor();
 perform traps.lock_student(v_student);

 -- Resume an active unsubmitted session for this profile if still before deadline.
 select * into v_session
 from traps.mock_sessions ms
 where ms.student_id = v_student and ms.profile_id = p_profile
   and ms.submitted_at is null and ms.deadline_at > clock_timestamp()
 order by ms.started_at desc
 limit 1;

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

  v_total := cardinality(v_ids);
  v_section_count := least(v_section_count, v_total);
  v_base := v_total / v_section_count;
  v_rem := v_total % v_section_count;

  for v_s in 0..(v_section_count - 1) loop
   v_cnt := v_base + case when v_s < v_rem then 1 else 0 end;
   v_total_duration_min := v_total_duration_min + greatest(1, round((v_cnt::numeric / (v_target_total::numeric / case when p_profile = 'neet-pg' then 5 else 4 end)) * v_sec_duration_min));
   v_sections := v_sections || jsonb_build_array(jsonb_build_object(
    'index', v_s,
    'label', 'Section ' || (v_s + 1),
    'startIndex', v_cursor,
    'endIndex', v_cursor + v_cnt
   ));
   v_cursor := v_cursor + v_cnt;
  end loop;

  insert into traps.mock_sessions(student_id, profile_id, deadline_at, item_ids, version_ids, sections)
  values (v_student, p_profile, clock_timestamp() + make_interval(mins => greatest(5, v_total_duration_min::int)), v_ids, v_versions, v_sections)
  returning * into v_session;
 end if;

 return traps.mock_session_payload(v_session);
end;
$$;

create or replace function traps.lock_mock_section(
 p_session_id uuid,
 p_section_index int
) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_session traps.mock_sessions;
 v_section_count int;
 v_next_section int;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 select * into v_session from traps.mock_sessions ms where ms.id = p_session_id and ms.student_id = v_student for update;
 if not found then raise exception 'mock session not found' using errcode='55000'; end if;
 if v_session.submitted_at is not null then raise exception 'mock already submitted' using errcode='55000'; end if;
 if clock_timestamp() > v_session.deadline_at + interval '60 seconds' then
  raise exception 'mock deadline passed' using errcode='55000';
 end if;

 v_section_count := jsonb_array_length(coalesce(v_session.sections, '[]'::jsonb));
 if p_section_index is null or p_section_index < 0 or p_section_index >= v_section_count - 1 then
  raise exception 'section index out of range' using errcode='22023';
 end if;

 v_next_section := greatest(v_session.active_section, p_section_index + 1);
 update traps.mock_sessions
 set active_section = v_next_section
 where id = v_session.id;

 return jsonb_build_object('ok', true, 'activeSection', v_next_section);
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
 v_item_id uuid;
 v_version_id uuid;
 v_choices int[];
 v_locked_before int := 0;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student := gate.actor();
 select * into v_session from traps.mock_sessions ms where ms.id = p_session_id and ms.student_id = v_student for update;
 if not found then raise exception 'mock session not found' using errcode='55000'; end if;
 if v_session.submitted_at is not null then raise exception 'mock already submitted' using errcode='55000'; end if;
 if clock_timestamp() > v_session.deadline_at + interval '60 seconds' then
  raise exception 'mock deadline passed' using errcode='55000';
 end if;
 if p_item_index is null or p_item_index < 0 or p_item_index >= cardinality(v_session.item_ids) then
  raise exception 'item index out of range' using errcode='22023';
 end if;
 if p_confidence is not null and p_confidence not in ('sure','unsure','guess') then
  raise exception 'invalid confidence' using errcode='22023';
 end if;

 if v_session.active_section > 0 and jsonb_array_length(coalesce(v_session.sections, '[]'::jsonb)) > v_session.active_section then
  v_locked_before := coalesce((v_session.sections -> v_session.active_section ->> 'startIndex')::int, 0);
  if p_item_index < v_locked_before then
   raise exception 'section is locked' using errcode='55000';
  end if;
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
 v_locked_before int := 0;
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
 if v_session.active_section > 0 and jsonb_array_length(coalesce(v_session.sections, '[]'::jsonb)) > v_session.active_section then
  v_locked_before := coalesce((v_session.sections -> v_session.active_section ->> 'startIndex')::int, 0);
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
  if v_idx < v_locked_before then
   raise exception 'section is locked' using errcode='55000';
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

revoke all on function
 traps.mock_session_payload(traps.mock_sessions),
 traps.active_mock(),
 traps.lock_mock_section(uuid, int)
from public, authenticated, anon;

grant execute on function
 traps.active_mock(),
 traps.lock_mock_section(uuid, int)
to recall_web;

commit;
