begin;

-- Internal helper: merge two validated JSONB arrays of {start, end} text ranges into
-- sorted, non-overlapping ranges (merging adjacent/overlapping intervals) and enforce
-- the 100-range limit.
create or replace function traps._merge_highlight_ranges(p_a jsonb, p_b jsonb) returns jsonb
language plpgsql immutable set search_path = pg_catalog, traps as $$
declare
  v_rec record;
  v_cur_start int := null;
  v_cur_end int := null;
  v_out jsonb := '[]'::jsonb;
  v_count int := 0;
begin
  for v_rec in
    select (elem->>'start')::int as s, (elem->>'end')::int as e
    from (
      select value as elem from jsonb_array_elements(coalesce(p_a, '[]'::jsonb))
      union all
      select value as elem from jsonb_array_elements(coalesce(p_b, '[]'::jsonb))
    ) combined
    order by 1 asc, 2 asc
  loop
    if v_cur_start is null then
      v_cur_start := v_rec.s;
      v_cur_end := v_rec.e;
    elsif v_rec.s <= v_cur_end then
      if v_rec.e > v_cur_end then
        v_cur_end := v_rec.e;
      end if;
    else
      v_count := v_count + 1;
      if v_count > 100 then
        raise exception 'too many highlight ranges' using errcode = '22023';
      end if;
      v_out := v_out || jsonb_build_array(jsonb_build_object('start', v_cur_start, 'end', v_cur_end));
      v_cur_start := v_rec.s;
      v_cur_end := v_rec.e;
    end if;
  end loop;

  if v_cur_start is not null then
    v_count := v_count + 1;
    if v_count > 100 then
      raise exception 'too many highlight ranges' using errcode = '22023';
    end if;
    v_out := v_out || jsonb_build_array(jsonb_build_object('start', v_cur_start, 'end', v_cur_end));
  end if;

  return v_out;
end;
$$;

revoke all on function traps._merge_highlight_ranges(jsonb, jsonb)
  from public, authenticated, anon, recall_web, recall_student, recall_agent, recall_lead, recall_auth_runtime;

-- Internal helper: merge two validated JSONB maps of option-index -> highlight ranges.
create or replace function traps._merge_rationale_highlights(p_a jsonb, p_b jsonb) returns jsonb
language plpgsql immutable set search_path = pg_catalog, traps as $$
declare
  v_key text;
  v_merged jsonb;
  v_out jsonb := '{}'::jsonb;
begin
  for v_key in
    select k
    from (
      select key as k from jsonb_each(coalesce(p_a, '{}'::jsonb))
      union
      select key as k from jsonb_each(coalesce(p_b, '{}'::jsonb))
    ) keys
    order by k::int asc
  loop
    v_merged := traps._merge_highlight_ranges(
      coalesce(p_a->v_key, '[]'::jsonb),
      coalesce(p_b->v_key, '[]'::jsonb)
    );
    if jsonb_array_length(v_merged) > 0 then
      v_out := v_out || jsonb_build_object(v_key, v_merged);
    end if;
  end loop;

  return v_out;
end;
$$;

revoke all on function traps._merge_rationale_highlights(jsonb, jsonb)
  from public, authenticated, anon, recall_web, recall_student, recall_agent, recall_lead, recall_auth_runtime;

-- Set-based batch save for student-scoped question highlights (up to 200 entries).
-- When p_merge is false (default), each entry overwrites the stored row or deletes it when empty.
-- When p_merge is true, each entry merges with existing stem and rationale highlights on the server.
create or replace function traps.save_question_highlights_batch(
  p_entries jsonb,
  p_merge boolean default false
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_merge boolean := coalesce(p_merge, false);
  v_len int;
  v_elem jsonb;
  v_item_text text;
  v_version_text text;
  v_item uuid;
  v_version uuid;
  v_stem_raw jsonb;
  v_stem jsonb;
  v_rat_raw jsonb;
  v_rationales jsonb;
  v_key text;
  v_val jsonb;
  v_clean jsonb;
  v_entry_key text;
  v_existing jsonb;
  v_by_key jsonb := '{}'::jsonb;
  v_has_unavailable boolean;
  v_now timestamptz;
  v_saved int := 0;
  v_deleted int := 0;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  if p_entries is null or jsonb_typeof(p_entries) <> 'array' then
    raise exception 'invalid highlights batch' using errcode = '22023';
  end if;
  v_len := jsonb_array_length(p_entries);
  if v_len < 1 or v_len > 200 then
    raise exception 'invalid highlights batch size' using errcode = '22023';
  end if;

  v_student := gate.actor();

  for v_elem in select value from jsonb_array_elements(p_entries)
  loop
    if v_elem is null or jsonb_typeof(v_elem) <> 'object' then
      raise exception 'invalid highlight entry' using errcode = '22023';
    end if;

    if v_elem->'itemId' is null or jsonb_typeof(v_elem->'itemId') <> 'string'
       or v_elem->'versionId' is null or jsonb_typeof(v_elem->'versionId') <> 'string' then
      raise exception 'invalid item or version' using errcode = '22023';
    end if;

    v_item_text := v_elem->>'itemId';
    v_version_text := v_elem->>'versionId';
    if v_item_text !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
       or v_version_text !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
      raise exception 'invalid item or version' using errcode = '22023';
    end if;
    v_item := v_item_text::uuid;
    v_version := v_version_text::uuid;

    v_stem_raw := case
      when v_elem->'stem' is null or jsonb_typeof(v_elem->'stem') = 'null' then '[]'::jsonb
      else v_elem->'stem'
    end;
    v_stem := traps._merge_highlight_ranges(traps._validate_highlight_ranges(v_stem_raw), '[]'::jsonb);

    v_rationales := '{}'::jsonb;
    v_rat_raw := v_elem->'rationales';
    if v_rat_raw is not null and jsonb_typeof(v_rat_raw) <> 'null' then
      if jsonb_typeof(v_rat_raw) <> 'object' then
        raise exception 'invalid rationale highlights' using errcode = '22023';
      end if;
      for v_key, v_val in select key, value from jsonb_each(v_rat_raw)
      loop
        if v_key !~ '^(?:[0-9]|1[0-1])$' then
          raise exception 'invalid option index' using errcode = '22023';
        end if;
        v_clean := traps._merge_highlight_ranges(traps._validate_highlight_ranges(v_val), '[]'::jsonb);
        if jsonb_array_length(v_clean) > 0 then
          v_rationales := v_rationales || jsonb_build_object(v_key, v_clean);
        end if;
      end loop;
    end if;

    v_entry_key := v_item::text || ':' || v_version::text;
    if v_merge and (v_by_key ? v_entry_key) then
      v_existing := v_by_key->v_entry_key;
      v_stem := traps._merge_highlight_ranges(v_existing->'stem', v_stem);
      v_rationales := traps._merge_rationale_highlights(v_existing->'rationales', v_rationales);
    end if;

    v_by_key := jsonb_set(
      v_by_key,
      array[v_entry_key],
      jsonb_build_object(
        'itemId', v_item,
        'versionId', v_version,
        'stem', v_stem,
        'rationales', v_rationales
      ),
      true
    );
  end loop;

  -- Set-based availability check across traps.published, traps.mock_sessions (at most once
  -- per batch when any pair is not currently published), and traps.attempts.
  with batch_pairs as (
    select
      (e.val->>'itemId')::uuid as item_id,
      (e.val->>'versionId')::uuid as version_id
    from jsonb_each(v_by_key) as e(k, val)
  ),
  unmatched_after_pub as (
    select bp.item_id, bp.version_id
    from batch_pairs bp
    where not exists (
      select 1
      from traps.published p
      where p.item_id = bp.item_id
        and p.version_id = bp.version_id
        and p.kind = 'question'
    )
  ),
  mock_pairs as (
    select distinct u.item_id, u.version_id
    from traps.mock_sessions ms
    cross join lateral unnest(ms.item_ids, ms.version_ids) as u(item_id, version_id)
    where ms.student_id = v_student
      and exists (select 1 from unmatched_after_pub)
      and ms.item_ids && (select array_agg(item_id) from unmatched_after_pub)
  )
  select exists (
    select 1
    from unmatched_after_pub uap
    where not exists (
      select 1
      from mock_pairs mp
      where mp.item_id = uap.item_id and mp.version_id = uap.version_id
    )
    and not exists (
      select 1
      from traps.attempts a
      where a.student_id = v_student
        and a.item_id = uap.item_id
        and a.version_id = uap.version_id
    )
  ) into v_has_unavailable;

  if v_has_unavailable then
    raise exception 'item version not available' using errcode = '55000';
  end if;

  v_now := clock_timestamp();

  if v_merge then
    insert into traps.question_highlights (
      student_id, item_id, version_id, stem_ranges, rationale_ranges, created_at, updated_at
    )
    select
      v_student,
      (e.val->>'itemId')::uuid,
      (e.val->>'versionId')::uuid,
      e.val->'stem',
      e.val->'rationales',
      v_now,
      v_now
    from jsonb_each(v_by_key) as e(k, val)
    where jsonb_array_length(e.val->'stem') > 0
       or (e.val->'rationales') <> '{}'::jsonb
    on conflict (student_id, item_id, version_id) do update
      set stem_ranges = traps._merge_highlight_ranges(
            traps.question_highlights.stem_ranges,
            excluded.stem_ranges
          ),
          rationale_ranges = traps._merge_rationale_highlights(
            traps.question_highlights.rationale_ranges,
            excluded.rationale_ranges
          ),
          updated_at = v_now;
    get diagnostics v_saved = row_count;
  else
    delete from traps.question_highlights qh
    using (
      select
        (e.val->>'itemId')::uuid as item_id,
        (e.val->>'versionId')::uuid as version_id
      from jsonb_each(v_by_key) as e(k, val)
      where jsonb_array_length(e.val->'stem') = 0
        and (e.val->'rationales') = '{}'::jsonb
    ) d
    where qh.student_id = v_student
      and qh.item_id = d.item_id
      and qh.version_id = d.version_id;
    get diagnostics v_deleted = row_count;

    insert into traps.question_highlights (
      student_id, item_id, version_id, stem_ranges, rationale_ranges, created_at, updated_at
    )
    select
      v_student,
      (e.val->>'itemId')::uuid,
      (e.val->>'versionId')::uuid,
      e.val->'stem',
      e.val->'rationales',
      v_now,
      v_now
    from jsonb_each(v_by_key) as e(k, val)
    where jsonb_array_length(e.val->'stem') > 0
       or (e.val->'rationales') <> '{}'::jsonb
    on conflict (student_id, item_id, version_id) do update
      set stem_ranges = excluded.stem_ranges,
          rationale_ranges = excluded.rationale_ranges,
          updated_at = v_now;
    get diagnostics v_saved = row_count;
  end if;

  return jsonb_build_object(
    'savedCount', v_saved,
    'deletedCount', v_deleted,
    'updatedAt', v_now
  );
end;
$$;

revoke all on function traps.save_question_highlights_batch(jsonb, boolean)
  from public, authenticated, anon;
grant execute on function traps.save_question_highlights_batch(jsonb, boolean)
  to recall_web;

commit;
