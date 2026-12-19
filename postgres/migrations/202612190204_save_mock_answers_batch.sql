begin;

-- Batched mock answer persistence: acquires FOR UPDATE on traps.mock_sessions once per batch,
-- validates every entry identically to traps.save_mock_answer, and upserts all rows in one statement.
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

revoke all on function traps.save_mock_answers(uuid, jsonb)
 from public, authenticated, anon;

grant execute on function traps.save_mock_answers(uuid, jsonb)
 to recall_web;

commit;
