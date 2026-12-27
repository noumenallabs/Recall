begin;

-- Batch lookup for released concept labels: scans released concepts once across
-- up to 60 queries and returns an ordered jsonb array of top-8 matches per query,
-- matching traps.released_concept_labels ranking and shape exactly.
create or replace function traps.released_concept_labels_batch(p_queries text[]) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_raw text;
 v_q text;
 v_result jsonb;
begin
 if gate.role_of() is distinct from 'student' then
  raise exception 'not permitted' using errcode='42501';
 end if;

 if p_queries is null or array_ndims(p_queries) is distinct from 1
    or cardinality(p_queries) not between 1 and 60 then
  raise exception 'invalid concept search batch' using errcode='22023';
 end if;

 foreach v_raw in array p_queries loop
  v_q := lower(btrim(coalesce(v_raw, '')));
  if length(v_q) not between 2 and 80 then
   raise exception 'invalid concept search' using errcode='22023';
  end if;
 end loop;

 with queries as (
  select ord, lower(btrim(coalesce(raw_q, ''))) as q
  from unnest(p_queries) with ordinality as u(raw_q, ord)
 ),
 released as materialized (
  select c.concept_id,
         c.title,
         lower(c.title) as title_l,
         c.subject,
         coalesce((select array_agg(lower(a)) from unnest(c.aliases) a), '{}'::text[]) as aliases_l
  from traps.concepts c
  where exists (
   select 1 from traps.published p where p.concept_id = c.concept_id and p.kind = 'question'
  )
 ),
 ranked as (
  select q.ord,
         r.concept_id,
         r.title,
         r.subject,
         case
          when r.title_l = q.q then 0
          when q.q = any(r.aliases_l) then 1
          when starts_with(r.title_l, q.q) then 2
          else 3
         end as rank,
         row_number() over (
          partition by q.ord
          order by
           case
            when r.title_l = q.q then 0
            when q.q = any(r.aliases_l) then 1
            when starts_with(r.title_l, q.q) then 2
            else 3
           end,
           r.title,
           r.concept_id
         ) as rn
  from queries q
  join released r
    on strpos(r.title_l, q.q) > 0
    or exists (select 1 from unnest(r.aliases_l) a where strpos(a, q.q) > 0)
 )
 select coalesce(
  jsonb_agg(
   coalesce(
    (select jsonb_agg(
      jsonb_build_object('id', m.concept_id, 't', m.title, 's', m.subject, 'a', '[]'::jsonb)
      order by m.rank, m.title, m.concept_id
     )
     from ranked m
     where m.ord = q.ord and m.rn <= 8),
    '[]'::jsonb
   )
   order by q.ord
  ),
  '[]'::jsonb
 )
 into v_result
 from queries q;

 return v_result;
end;
$$;

revoke all on function traps.released_concept_labels_batch(text[])
 from public, anon, authenticated;
grant execute on function traps.released_concept_labels_batch(text[])
 to recall_web;

-- Batch insert for GT trap entries: validates GT ownership and acquires
-- traps.lock_student once per batch, validates batch bounds (1..60) and duplicate
-- requestKeys up front, and isolates per-row 55000/22023 errors in subtransactions
-- while preserving exact parity with traps.add_entry.
create or replace function traps.add_entries_batch(p_gt uuid, p_entries jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 c_uuid_re constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
 c_subjects constant text[] := array[
  'Anatomy','Physiology','Biochemistry','Pathology','Microbiology','Pharmacology','Forensic Medicine',
  'Community Medicine','ENT','Ophthalmology','Medicine','Surgery','Obstetrics & Gynaecology','Pediatrics',
  'Orthopaedics','Dermatology','Psychiatry','Anaesthesia','Radiology'];
 v_student uuid;
 v_len int;
 v_gt_count int;
 v_elem jsonb;
 v_concept text;
 v_subject text;
 v_question_no text;
 v_key_disputed boolean;
 v_key uuid;
 v_seen_keys uuid[] := '{}'::uuid[];
 v_id uuid;
 v_results jsonb := '[]'::jsonb;
 v_err text;
begin
 if gate.role_of() is distinct from 'student' then
  raise exception 'not permitted' using errcode='42501';
 end if;

 v_student := gate.actor();
 if p_gt is null or not exists (select 1 from traps.gt_logs g where g.id = p_gt and g.student_id = v_student) then
  raise exception 'not permitted' using errcode='42501';
 end if;

 if p_entries is null or jsonb_typeof(p_entries) <> 'array' then
  raise exception 'invalid entries batch' using errcode='22023';
 end if;
 v_len := jsonb_array_length(p_entries);
 if v_len < 1 or v_len > 60 then
  raise exception 'invalid entries batch size' using errcode='22023';
 end if;

 -- Validate batch container and reject duplicate/invalid requestKeys before locking or mutating.
 for v_elem in select elem from jsonb_array_elements(p_entries) as e(elem) loop
  if v_elem is null or jsonb_typeof(v_elem) <> 'object' then
   raise exception 'invalid entry' using errcode='22023';
  end if;
  if v_elem->'requestKey' is not null and jsonb_typeof(v_elem->'requestKey') <> 'null' then
   if jsonb_typeof(v_elem->'requestKey') <> 'string'
      or (v_elem->>'requestKey') !~ c_uuid_re then
    raise exception 'invalid request key' using errcode='22023';
   end if;
   v_key := (v_elem->>'requestKey')::uuid;
   if v_key = any(v_seen_keys) then
    raise exception 'request key reused' using errcode='22023';
   end if;
   v_seen_keys := array_append(v_seen_keys, v_key);
  end if;
 end loop;

 perform traps.lock_student(v_student);
 select count(*) into v_gt_count from traps.entries e where e.gt_id = p_gt;

 for v_elem in select elem from jsonb_array_elements(p_entries) as e(elem) loop
  v_key := case
   when v_elem->'requestKey' is null or jsonb_typeof(v_elem->'requestKey') = 'null' then null
   else (v_elem->>'requestKey')::uuid
  end;

  begin
   if v_key is not null then
    select e.id into v_id
    from traps.entries e
    where e.student_id = v_student and e.request_key = v_key;
    if v_id is not null then
     v_results := v_results || jsonb_build_array(jsonb_build_object(
      'requestKey', v_key,
      'ok', true,
      'id', v_id
     ));
     continue;
    end if;
   end if;

   if v_gt_count >= 60 then
    raise exception 'too many entries for this GT' using errcode='55000';
   end if;

   if v_elem->'conceptId' is null or jsonb_typeof(v_elem->'conceptId') = 'null' then
    v_concept := null;
   elsif jsonb_typeof(v_elem->'conceptId') = 'string' then
    v_concept := v_elem->>'conceptId';
   else
    raise exception 'invalid concept' using errcode='22023';
   end if;

   if v_elem->'notListedSubject' is null or jsonb_typeof(v_elem->'notListedSubject') = 'null' then
    v_subject := null;
   elsif jsonb_typeof(v_elem->'notListedSubject') = 'string' then
    v_subject := v_elem->>'notListedSubject';
   else
    raise exception 'unknown subject' using errcode='22023';
   end if;

   if v_elem->'questionNo' is null or jsonb_typeof(v_elem->'questionNo') = 'null' then
    v_question_no := null;
   elsif jsonb_typeof(v_elem->'questionNo') = 'string' then
    v_question_no := v_elem->>'questionNo';
    if length(v_question_no) > 12 then
     raise exception 'invalid question number' using errcode='22023';
    end if;
   else
    raise exception 'invalid question number' using errcode='22023';
   end if;

   if v_elem->'keyDisputed' is null or jsonb_typeof(v_elem->'keyDisputed') = 'null' then
    v_key_disputed := false;
   elsif jsonb_typeof(v_elem->'keyDisputed') = 'boolean' then
    v_key_disputed := (v_elem->>'keyDisputed')::boolean;
   else
    raise exception 'invalid entry' using errcode='22023';
   end if;

   if (v_concept is null) = (v_subject is null) then
    raise exception 'give exactly one of concept or not-listed subject' using errcode='22023';
   end if;

   if v_subject is not null and v_subject <> all (c_subjects) then
    raise exception 'unknown subject' using errcode='22023';
   end if;

   if v_concept is not null and not exists (select 1 from traps.concepts c where c.concept_id = v_concept) then
    raise exception 'unknown concept' using errcode='22023';
   end if;

   insert into traps.entries (gt_id, student_id, concept_id, not_listed_subject, question_no, key_disputed, request_key)
   values (p_gt, v_student, v_concept, v_subject, v_question_no, coalesce(v_key_disputed, false), v_key)
   returning id into v_id;

   if v_concept is not null then
    insert into traps.student_concepts (student_id, concept_id)
    values (v_student, v_concept)
    on conflict (student_id, concept_id) do update set
     times_logged = traps.student_concepts.times_logged + 1,
     cleared_at = null;
   end if;

   v_gt_count := v_gt_count + 1;
   v_results := v_results || jsonb_build_array(jsonb_build_object(
    'requestKey', v_key,
    'ok', true,
    'id', v_id
   ));
  exception
   when sqlstate '55000' or sqlstate '22023' then
    v_err := sqlerrm;
    v_results := v_results || jsonb_build_array(jsonb_build_object(
     'requestKey', v_key,
     'ok', false,
     'error', v_err
    ));
  end;
 end loop;

 return v_results;
end;
$$;

revoke all on function traps.add_entries_batch(uuid, jsonb)
 from public, anon, authenticated;
grant execute on function traps.add_entries_batch(uuid, jsonb)
 to recall_web;

commit;
