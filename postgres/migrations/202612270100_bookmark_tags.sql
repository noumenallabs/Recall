-- Preset revision labels and custom bookmark tags.
-- Keeps existing traps.saved_items rows intact as untagged saved questions,
-- cascades tag cleanup on unsave, tag deletion, guest upgrade, and account wipe,
-- and extends bank_pool / bank_page / custom_runs / start_mock with optional saved-tag filters.
begin;

-- 1. Custom bookmark tags (up to 20 per student, label 1..32 chars, case-insensitive unique).
create table traps.bookmark_tags (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references gate.members(user_id),
  label text not null check (char_length(btrim(label)) between 1 and 32),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);

create unique index bookmark_tags_student_label_idx
  on traps.bookmark_tags (student_id, lower(btrim(label)));

create index bookmark_tags_student_idx
  on traps.bookmark_tags (student_id, created_at asc, id asc);

revoke all on traps.bookmark_tags
  from public, authenticated, anon, recall_web, recall_agent, recall_lead, recall_student, recall_auth_runtime;

-- 2. Join table linking saved bookmarks to preset revision labels or custom tags.
--    Deleting a bookmark in traps.saved_items or a custom tag in traps.bookmark_tags cascades automatically.
create table traps.saved_item_tags (
  student_id uuid not null,
  item_id uuid not null,
  tag_key text not null,
  custom_tag_id uuid references traps.bookmark_tags(id) on delete cascade,
  created_at timestamptz not null default clock_timestamp(),
  primary key (student_id, item_id, tag_key),
  foreign key (student_id, item_id) references traps.saved_items(student_id, item_id) on delete cascade,
  check (
    (custom_tag_id is null and tag_key in (
      'preset:high_yield',
      'preset:revisit_before_exam',
      'preset:confusing',
      'preset:image_or_table'
    ))
    or
    (custom_tag_id is not null and tag_key = custom_tag_id::text)
  )
);

create index saved_item_tags_student_tag_idx
  on traps.saved_item_tags (student_id, tag_key, item_id);

create index saved_item_tags_custom_tag_idx
  on traps.saved_item_tags (custom_tag_id)
  where custom_tag_id is not null;

revoke all on traps.saved_item_tags
  from public, authenticated, anon, recall_web, recall_agent, recall_lead, recall_student, recall_auth_runtime;

-- 3. Add optional saved_tags filter column to custom_runs.
alter table traps.custom_runs
  add column if not exists saved_tags text[];

-- 4. Validation helper for saved tag filters (presets, 'untagged', or custom tag UUIDs).
create or replace function traps.bank_check_saved_tags(p_saved_tags text[]) returns void
language plpgsql immutable set search_path = pg_catalog, traps as $$
declare
  c_uuid_re constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
begin
  if p_saved_tags is null or cardinality(p_saved_tags) = 0 then
    return;
  end if;
  if cardinality(p_saved_tags) > 25 then
    raise exception 'invalid saved tags' using errcode = '22023';
  end if;
  if exists (
    select 1 from unnest(p_saved_tags) u(k)
    where u.k is null
       or (
         u.k not in (
           'untagged',
           'preset:high_yield',
           'preset:revisit_before_exam',
           'preset:confusing',
           'preset:image_or_table'
         )
         and u.k !~ c_uuid_re
       )
  ) then
    raise exception 'invalid saved tags' using errcode = '22023';
  end if;
end;
$$;

revoke all on function traps.bank_check_saved_tags(text[])
  from public, authenticated, anon, recall_web, recall_student, recall_agent, recall_lead, recall_auth_runtime;

-- 5. Bookmark tag CRUD and live counts RPCs.

create or replace function traps.list_bookmark_tags(
  p_subjects text[] default null,
  p_difficulty text default 'any'
) returns jsonb
language plpgsql stable security definer
  set search_path = pg_catalog, gate, traps
  set plan_cache_mode = force_custom_plan as $$
declare
  v_student uuid;
  v_tags jsonb;
  v_total_saved int := 0;
  v_untagged int := 0;
  v_custom_count int := 0;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  perform traps.bank_check_scope(null, null, coalesce(p_difficulty, 'any'));
  v_student := gate.actor();

  select count(*)::int into v_custom_count
  from traps.bookmark_tags bt
  where bt.student_id = v_student;

  with holds as (
    select distinct u.item_id
    from traps.diagnostics dg, unnest(dg.item_ids) u(item_id)
    where dg.student_id = v_student and dg.finished_at is null
  ),
  scoped_saved as materialized (
    select s.item_id
    from traps.saved_items s
    join traps.published p on p.item_id = s.item_id and p.kind = 'question'
    join traps.concepts c on c.concept_id = p.concept_id
    left join holds h on h.item_id = s.item_id
    left join traps.option_share_totals d on d.version_id = p.version_id
    where s.student_id = v_student
      and h.item_id is null
      and (p_subjects is null or cardinality(p_subjects) = 0 or c.subject = any(p_subjects))
      and (
        coalesce(p_difficulty, 'any') = 'any'
        or (coalesce(d.attempts, 0) >= 50 and (
          (p_difficulty = 'easy' and (d.correct_picks::numeric / d.attempts::numeric) > 0.70)
          or (p_difficulty = 'medium' and (d.correct_picks::numeric / d.attempts::numeric) between 0.50 and 0.70)
          or (p_difficulty = 'hard' and (d.correct_picks::numeric / d.attempts::numeric) < 0.50)
        ))
      )
  ),
  tag_counts as (
    select sit.tag_key, count(*)::int as cnt
    from traps.saved_item_tags sit
    join scoped_saved ss on ss.item_id = sit.item_id
    where sit.student_id = v_student
    group by sit.tag_key
  ),
  presets(ord, tag_key, label) as (
    values
      (1, 'preset:high_yield', 'High-yield'),
      (2, 'preset:revisit_before_exam', 'Revisit before exam'),
      (3, 'preset:confusing', 'Confusing'),
      (4, 'preset:image_or_table', 'Image or table')
  ),
  all_tags as (
    select
      0 as grp,
      pr.ord as ord,
      null::timestamptz as created_at,
      pr.tag_key as key,
      pr.label as label,
      true as is_preset,
      coalesce(tc.cnt, 0) as count
    from presets pr
    left join tag_counts tc on tc.tag_key = pr.tag_key
    union all
    select
      1 as grp,
      0 as ord,
      bt.created_at,
      bt.id::text as key,
      bt.label,
      false as is_preset,
      coalesce(tc.cnt, 0) as count
    from traps.bookmark_tags bt
    left join tag_counts tc on tc.tag_key = bt.id::text
    where bt.student_id = v_student
  )
  select
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'key', t.key,
          'label', t.label,
          'isPreset', t.is_preset,
          'count', t.count
        )
        order by t.grp asc, t.ord asc, t.created_at asc, t.label asc
      )
      from all_tags t
    ), '[]'::jsonb),
    (select count(*)::int from scoped_saved),
    (
      select count(*)::int
      from scoped_saved ss
      where not exists (
        select 1 from traps.saved_item_tags sit
        where sit.student_id = v_student and sit.item_id = ss.item_id
      )
    )
  into v_tags, v_total_saved, v_untagged;

  return jsonb_build_object(
    'tags', v_tags,
    'totalSaved', v_total_saved,
    'untaggedCount', v_untagged,
    'customCount', v_custom_count,
    'maxCustomTags', 20
  );
end;
$$;

create or replace function traps.get_saved_item_tags(p_items uuid[] default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  v_student := gate.actor();
  return coalesce((
    select jsonb_object_agg(x.item_id::text, x.tags)
    from (
      select
        sit.item_id,
        jsonb_agg(sit.tag_key order by (sit.custom_tag_id is not null), sit.created_at asc, sit.tag_key asc) as tags
      from traps.saved_item_tags sit
      where sit.student_id = v_student
        and (p_items is null or sit.item_id = any(p_items))
      group by sit.item_id
    ) x
  ), '{}'::jsonb);
end;
$$;

create or replace function traps.create_bookmark_tag(p_label text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_label text;
  v_count int;
  v_row traps.bookmark_tags;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  v_student := gate.actor();
  perform traps.lock_student(v_student);

  v_label := btrim(regexp_replace(coalesce(p_label, ''), '\s+', ' ', 'g'));
  if char_length(v_label) < 1 or char_length(v_label) > 32 then
    raise exception 'invalid tag label' using errcode = '22023';
  end if;
  if lower(v_label) in ('high-yield', 'revisit before exam', 'confusing', 'image or table', 'untagged', 'all saved') then
    raise exception 'tag already exists' using errcode = '55000';
  end if;

  select count(*)::int into v_count
  from traps.bookmark_tags bt
  where bt.student_id = v_student;

  if v_count >= 20 then
    raise exception 'custom tag limit reached' using errcode = '55000';
  end if;

  if exists (
    select 1 from traps.bookmark_tags bt
    where bt.student_id = v_student and lower(btrim(bt.label)) = lower(v_label)
  ) then
    raise exception 'tag already exists' using errcode = '55000';
  end if;

  insert into traps.bookmark_tags (student_id, label)
  values (v_student, v_label)
  returning * into v_row;

  return jsonb_build_object(
    'key', v_row.id::text,
    'label', v_row.label,
    'isPreset', false,
    'count', 0
  );
end;
$$;

create or replace function traps.rename_bookmark_tag(p_tag_id uuid, p_label text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_label text;
  v_row traps.bookmark_tags;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if p_tag_id is null then
    raise exception 'invalid tag id' using errcode = '22023';
  end if;
  v_student := gate.actor();
  perform traps.lock_student(v_student);

  v_label := btrim(regexp_replace(coalesce(p_label, ''), '\s+', ' ', 'g'));
  if char_length(v_label) < 1 or char_length(v_label) > 32 then
    raise exception 'invalid tag label' using errcode = '22023';
  end if;
  if lower(v_label) in ('high-yield', 'revisit before exam', 'confusing', 'image or table', 'untagged', 'all saved') then
    raise exception 'tag already exists' using errcode = '55000';
  end if;

  if exists (
    select 1 from traps.bookmark_tags bt
    where bt.student_id = v_student
      and bt.id <> p_tag_id
      and lower(btrim(bt.label)) = lower(v_label)
  ) then
    raise exception 'tag already exists' using errcode = '55000';
  end if;

  update traps.bookmark_tags
  set label = v_label,
      updated_at = clock_timestamp()
  where id = p_tag_id and student_id = v_student
  returning * into v_row;

  if v_row.id is null then
    raise exception 'tag not found' using errcode = '55000';
  end if;

  return jsonb_build_object(
    'key', v_row.id::text,
    'label', v_row.label,
    'isPreset', false
  );
end;
$$;

create or replace function traps.delete_bookmark_tag(p_tag_id uuid) returns boolean
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_deleted int;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if p_tag_id is null then
    raise exception 'invalid tag id' using errcode = '22023';
  end if;
  v_student := gate.actor();
  perform traps.lock_student(v_student);

  delete from traps.bookmark_tags
  where id = p_tag_id and student_id = v_student;
  get diagnostics v_deleted = row_count;

  if v_deleted = 0 then
    raise exception 'tag not found' using errcode = '55000';
  end if;

  return true;
end;
$$;

create or replace function traps.toggle_saved_item_tag(p_item uuid, p_tag_key text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  c_uuid_re constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  v_student uuid;
  v_custom_id uuid := null;
  v_deleted int := 0;
  v_attached boolean := false;
  v_tags jsonb;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if p_item is null or p_tag_key is null or btrim(p_tag_key) = '' then
    raise exception 'invalid tag parameters' using errcode = '22023';
  end if;

  v_student := gate.actor();
  perform traps.lock_student(v_student);

  -- Validate tag key: either a built-in preset or an owned custom tag UUID.
  if p_tag_key in (
    'preset:high_yield',
    'preset:revisit_before_exam',
    'preset:confusing',
    'preset:image_or_table'
  ) then
    v_custom_id := null;
  elsif p_tag_key ~ c_uuid_re then
    v_custom_id := p_tag_key::uuid;
    if not exists (
      select 1 from traps.bookmark_tags bt
      where bt.id = v_custom_id and bt.student_id = v_student
    ) then
      raise exception 'tag not found' using errcode = '55000';
    end if;
  else
    raise exception 'invalid tag key' using errcode = '22023';
  end if;

  -- Ensure item is bookmarked (auto-save if it is an available published question).
  if not exists (
    select 1 from traps.saved_items si
    where si.student_id = v_student and si.item_id = p_item
  ) then
    if not exists (
      select 1 from traps.published p where p.item_id = p_item and p.kind = 'question'
    ) then
      raise exception 'item not available' using errcode = '55000';
    end if;
    insert into traps.saved_items (student_id, item_id)
    values (v_student, p_item)
    on conflict do nothing;
  end if;

  delete from traps.saved_item_tags
  where student_id = v_student and item_id = p_item and tag_key = p_tag_key;
  get diagnostics v_deleted = row_count;

  if v_deleted > 0 then
    v_attached := false;
  else
    insert into traps.saved_item_tags (student_id, item_id, tag_key, custom_tag_id)
    values (v_student, p_item, p_tag_key, v_custom_id)
    on conflict do nothing;
    v_attached := true;
  end if;

  select coalesce(
    jsonb_agg(sit.tag_key order by (sit.custom_tag_id is not null), sit.created_at asc, sit.tag_key asc),
    '[]'::jsonb
  )
  into v_tags
  from traps.saved_item_tags sit
  where sit.student_id = v_student and sit.item_id = p_item;

  return jsonb_build_object(
    'itemId', p_item,
    'tagKey', p_tag_key,
    'attached', v_attached,
    'tags', v_tags
  );
end;
$$;

create or replace function traps.set_saved_item_tags(p_item uuid, p_tags text[]) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  c_uuid_re constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  v_student uuid;
  v_key text;
  v_custom_id uuid;
  v_clean text[];
  v_tags jsonb;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if p_item is null then
    raise exception 'invalid item' using errcode = '22023';
  end if;
  v_student := gate.actor();
  perform traps.lock_student(v_student);

  if not exists (
    select 1 from traps.saved_items si
    where si.student_id = v_student and si.item_id = p_item
  ) then
    if not exists (
      select 1 from traps.published p where p.item_id = p_item and p.kind = 'question'
    ) then
      raise exception 'item not available' using errcode = '55000';
    end if;
    insert into traps.saved_items (student_id, item_id)
    values (v_student, p_item)
    on conflict do nothing;
  end if;

  if p_tags is not null and cardinality(p_tags) > 0 then
    if cardinality(p_tags) > 24 then
      raise exception 'invalid saved tags' using errcode = '22023';
    end if;
    select array_agg(distinct k) into v_clean from unnest(p_tags) k where k is not null and btrim(k) <> '';
  else
    v_clean := '{}'::text[];
  end if;

  -- Validate all tag keys before mutating.
  foreach v_key in array coalesce(v_clean, '{}'::text[]) loop
    if v_key in (
      'preset:high_yield',
      'preset:revisit_before_exam',
      'preset:confusing',
      'preset:image_or_table'
    ) then
      continue;
    elsif v_key ~ c_uuid_re then
      if not exists (
        select 1 from traps.bookmark_tags bt
        where bt.id = v_key::uuid and bt.student_id = v_student
      ) then
        raise exception 'tag not found' using errcode = '55000';
      end if;
    else
      raise exception 'invalid tag key' using errcode = '22023';
    end if;
  end loop;

  delete from traps.saved_item_tags
  where student_id = v_student and item_id = p_item
    and not (tag_key = any(coalesce(v_clean, '{}'::text[])));

  foreach v_key in array coalesce(v_clean, '{}'::text[]) loop
    v_custom_id := case when v_key ~ c_uuid_re then v_key::uuid else null end;
    insert into traps.saved_item_tags (student_id, item_id, tag_key, custom_tag_id)
    values (v_student, p_item, v_key, v_custom_id)
    on conflict do nothing;
  end loop;

  select coalesce(
    jsonb_agg(sit.tag_key order by (sit.custom_tag_id is not null), sit.created_at asc, sit.tag_key asc),
    '[]'::jsonb
  )
  into v_tags
  from traps.saved_item_tags sit
  where sit.student_id = v_student and sit.item_id = p_item;

  return jsonb_build_object('itemId', p_item, 'tags', v_tags);
end;
$$;

-- 6. Extend bank_pool (stays plain inlinable SQL), bank_page, bank_pool_count, and bank_pool_source_counts
--    with optional p_saved_tags text[] default null.

drop function if exists traps.bank_pool(uuid, text[], text, text[], text);

create function traps.bank_pool(
  p_student uuid,
  p_subjects text[],
  p_concept text,
  p_sources text[],
  p_difficulty text,
  p_saved_tags text[] default null
) returns table(item_id uuid, version_id uuid, concept_id text)
language sql stable as $$
  select f.item_id, f.version_id, f.concept_id
  from traps.bank_pool_flags(p_student, p_subjects, p_concept, p_difficulty) f
  where not f.held
    and (
      p_sources is null or cardinality(p_sources) = 0
      or 'all' = any(p_sources)
      or ('unseen' = any(p_sources) and f.is_unseen)
      or ('wrong' = any(p_sources) and f.is_wrong)
      or ('guessed_right' = any(p_sources) and f.is_guessed_right)
      or ('confident_miss' = any(p_sources) and f.is_confident_miss)
      or ('due_week' = any(p_sources) and f.is_due_week)
      or ('saved' = any(p_sources) and f.is_saved and (
        p_saved_tags is null or cardinality(p_saved_tags) = 0
        or ('untagged' = any(p_saved_tags) and not exists (
          select 1 from traps.saved_item_tags sit
          where sit.student_id = p_student and sit.item_id = f.item_id
        ))
        or exists (
          select 1 from traps.saved_item_tags sit
          where sit.student_id = p_student and sit.item_id = f.item_id
            and sit.tag_key = any(p_saved_tags)
        )
      ))
    )
$$;

drop function if exists traps.bank_page(text[], text, text[], text, text, text, uuid, int);

create or replace function traps.bank_page(
  p_subjects text[] default null,
  p_concept text default null,
  p_sources text[] default array['all'],
  p_difficulty text default 'any',
  p_seed text default null,
  p_after_hash text default null,
  p_after_id uuid default null,
  p_limit int default 10,
  p_saved_tags text[] default null
) returns jsonb
language plpgsql stable security definer
  set search_path = pg_catalog, gate, traps
  set plan_cache_mode = force_custom_plan as $$
declare
  v_student uuid;
  v_items jsonb;
  v_remaining int;
  v_next_cursor text;
  v_count int;
  v_held int := 0;
  v_s1 bigint;
  v_s2 bigint;
  v_a1 bigint;
  v_a2 bigint;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if p_seed is null or p_seed !~ '^[0-9a-f]{32}$' then
    raise exception 'invalid seed' using errcode = '22023';
  end if;
  if (p_after_hash is null) <> (p_after_id is null) then
    raise exception 'invalid position' using errcode = '22023';
  end if;
  if p_after_hash is not null and p_after_hash !~ '^[0-9a-f]{32}$' then
    raise exception 'invalid position' using errcode = '22023';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 10 then
    raise exception 'invalid page size' using errcode = '22023';
  end if;
  perform traps.bank_check_scope(p_concept, p_sources, p_difficulty);
  perform traps.bank_check_saved_tags(p_saved_tags);

  v_student := gate.actor();

  v_s1 := hashtextextended(p_seed, 1);
  v_s2 := hashtextextended(p_seed, 2);
  if p_after_hash is not null then
    v_a1 := traps.bank_hex_key(substr(p_after_hash, 1, 16));
    v_a2 := traps.bank_hex_key(substr(p_after_hash, 17, 16));
  end if;

  with after_pos as (
    select k.item_id, k.k1, k.k2
    from (
      select bp.item_id,
        uuid_hash_extended(bp.item_id, v_s1) as k1,
        uuid_hash_extended(bp.item_id, v_s2) as k2
      from traps.bank_pool(v_student, p_subjects, p_concept, p_sources, p_difficulty, p_saved_tags) bp
    ) k
    where p_after_hash is null or (k.k1, k.k2, k.item_id) > (v_a1, v_a2, p_after_id)
  ),
  page_rows as (
    select a.item_id, a.k1, a.k2,
      traps.bank_key_hex(a.k1) || traps.bank_key_hex(a.k2) as h
    from after_pos a
    order by a.k1, a.k2, a.item_id
    limit p_limit
  )
  select
    coalesce((
      select jsonb_agg(
        traps.question_view(pr.item_id, p.concept_id, p.body)
        || jsonb_build_object('posHash', pr.h)
        order by pr.k1, pr.k2, pr.item_id
      )
      from page_rows pr
      join traps.published p on p.item_id = pr.item_id
    ), '[]'::jsonb),
    (select count(*)::int from after_pos),
    (select pr.h || '.' || pr.item_id::text from page_rows pr order by pr.k1 desc, pr.k2 desc, pr.item_id desc limit 1)
  into v_items, v_remaining, v_next_cursor;

  v_count := jsonb_array_length(v_items);

  if v_remaining = 0 then
    select count(*)::int into v_held
    from traps.bank_pool_flags(v_student, p_subjects, p_concept, p_difficulty) f
    where f.held;
  end if;

  return jsonb_build_object(
    'seed', p_seed,
    'items', v_items,
    'remainingFromPosition', v_remaining,
    'nextCursor', v_next_cursor,
    'hasMore', v_remaining > v_count,
    'heldInScope', v_held
  );
end;
$$;

drop function if exists traps.bank_pool_count(text[], text, text[], text, text, text, uuid);

create or replace function traps.bank_pool_count(
  p_subjects text[] default null,
  p_concept text default null,
  p_sources text[] default array['all'],
  p_difficulty text default 'any',
  p_seed text default null,
  p_after_hash text default null,
  p_after_id uuid default null,
  p_saved_tags text[] default null
) returns int
language plpgsql stable security definer
  set search_path = pg_catalog, gate, traps
  set plan_cache_mode = force_custom_plan as $$
declare
  v_student uuid;
  v_s1 bigint;
  v_s2 bigint;
  v_a1 bigint;
  v_a2 bigint;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if (p_after_hash is null) <> (p_after_id is null) then
    raise exception 'invalid position' using errcode = '22023';
  end if;
  if p_after_hash is not null then
    if p_seed is null or p_seed !~ '^[0-9a-f]{32}$' then
      raise exception 'invalid seed' using errcode = '22023';
    end if;
    if p_after_hash !~ '^[0-9a-f]{32}$' then
      raise exception 'invalid position' using errcode = '22023';
    end if;
  end if;
  perform traps.bank_check_scope(p_concept, p_sources, p_difficulty);
  perform traps.bank_check_saved_tags(p_saved_tags);

  v_student := gate.actor();

  if p_after_hash is null then
    return (
      select count(*)::int
      from traps.bank_pool(v_student, p_subjects, p_concept, p_sources, p_difficulty, p_saved_tags) bp
    );
  end if;
  v_s1 := hashtextextended(p_seed, 1);
  v_s2 := hashtextextended(p_seed, 2);
  v_a1 := traps.bank_hex_key(substr(p_after_hash, 1, 16));
  v_a2 := traps.bank_hex_key(substr(p_after_hash, 17, 16));
  return (
    select count(*)::int
    from traps.bank_pool(v_student, p_subjects, p_concept, p_sources, p_difficulty, p_saved_tags) bp
    where (uuid_hash_extended(bp.item_id, v_s1), uuid_hash_extended(bp.item_id, v_s2), bp.item_id)
          > (v_a1, v_a2, p_after_id)
  );
end;
$$;

drop function if exists traps.bank_pool_source_counts(text[], text, text);

create or replace function traps.bank_pool_source_counts(
  p_subjects text[] default null,
  p_concept text default null,
  p_difficulty text default 'any',
  p_saved_tags text[] default null
) returns jsonb
language plpgsql stable security definer
  set search_path = pg_catalog, gate, traps
  set plan_cache_mode = force_custom_plan as $$
declare
  v_student uuid;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  perform traps.bank_check_scope(p_concept, null, p_difficulty);
  perform traps.bank_check_saved_tags(p_saved_tags);
  v_student := gate.actor();
  return (
    select jsonb_build_object(
      'unseen', count(*) filter (where f.is_unseen)::int,
      'wrong', count(*) filter (where f.is_wrong)::int,
      'guessed_right', count(*) filter (where f.is_guessed_right)::int,
      'confident_miss', count(*) filter (where f.is_confident_miss)::int,
      'due_week', count(*) filter (where f.is_due_week)::int,
      'saved', count(*) filter (where f.is_saved and (
        p_saved_tags is null or cardinality(p_saved_tags) = 0
        or ('untagged' = any(p_saved_tags) and not exists (
          select 1 from traps.saved_item_tags sit
          where sit.student_id = v_student and sit.item_id = f.item_id
        ))
        or exists (
          select 1 from traps.saved_item_tags sit
          where sit.student_id = v_student and sit.item_id = f.item_id
            and sit.tag_key = any(p_saved_tags)
        )
      ))::int,
      'all', count(*)::int
    )
    from traps.bank_pool_flags(v_student, p_subjects, p_concept, p_difficulty) f
    where not f.held
  );
end;
$$;

-- 7. Extend custom runs RPCs to persist and return savedTags.

drop function if exists traps.create_custom_run(text[], text[], text, int, text);

create or replace function traps.create_custom_run(
  p_subjects text[] default null,
  p_sources text[] default array['all']::text[],
  p_difficulty text default 'any',
  p_checkpoint_size int default 20,
  p_seed text default null,
  p_saved_tags text[] default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_seed text;
  v_subjects text[];
  v_sources text[];
  v_saved_tags text[];
  v_row traps.custom_runs;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  v_student := gate.actor();

  if p_seed is null then
    v_seed := md5(gen_random_uuid()::text || ':' || clock_timestamp()::text);
  elsif p_seed !~ '^[0-9a-f]{32}$' then
    raise exception 'invalid run seed' using errcode = '22023';
  else
    v_seed := p_seed;
  end if;

  if p_subjects is not null and cardinality(p_subjects) > 0 then
    if cardinality(p_subjects) > 50 or exists (
      select 1 from unnest(p_subjects) s where s is null or btrim(s) = '' or char_length(s) > 80
    ) then
      raise exception 'invalid subjects' using errcode = '22023';
    end if;
    select array_agg(distinct btrim(s) order by btrim(s)) into v_subjects from unnest(p_subjects) s;
  else
    v_subjects := null;
  end if;

  if p_sources is null or cardinality(p_sources) = 0 or exists (
    select 1 from unnest(p_sources) s
    where s is null or s not in ('unseen', 'wrong', 'guessed_right', 'confident_miss', 'due_week', 'saved', 'all')
  ) then
    raise exception 'invalid sources' using errcode = '22023';
  end if;
  select array_agg(distinct s) into v_sources from unnest(p_sources) s;

  if p_difficulty is null or p_difficulty not in ('any', 'easy', 'medium', 'hard') then
    raise exception 'invalid difficulty' using errcode = '22023';
  end if;

  if p_checkpoint_size is null or p_checkpoint_size not in (10, 20, 50) then
    raise exception 'invalid checkpoint size' using errcode = '22023';
  end if;

  if p_saved_tags is not null and cardinality(p_saved_tags) > 0 then
    perform traps.bank_check_saved_tags(p_saved_tags);
    select array_agg(distinct k order by k) into v_saved_tags from unnest(p_saved_tags) k;
  else
    v_saved_tags := null;
  end if;

  insert into traps.custom_runs (
    student_id, seed, subjects, sources, difficulty, checkpoint_size, saved_tags
  ) values (
    v_student, v_seed, v_subjects, v_sources, p_difficulty, p_checkpoint_size, v_saved_tags
  )
  returning * into v_row;

  return jsonb_build_object(
    'runId', v_row.id,
    'seed', v_row.seed,
    'subjects', to_jsonb(v_row.subjects),
    'sources', to_jsonb(v_row.sources),
    'savedTags', to_jsonb(v_row.saved_tags),
    'difficulty', v_row.difficulty,
    'checkpointSize', v_row.checkpoint_size,
    'resumeHash', v_row.resume_hash,
    'resumeItemId', v_row.resume_item_id,
    'answeredCount', v_row.answered_count,
    'correctCount', v_row.correct_count,
    'status', v_row.status,
    'createdAt', v_row.created_at,
    'updatedAt', v_row.updated_at,
    'completedAt', v_row.completed_at
  );
end;
$$;

create or replace function traps.get_custom_run(p_run_id uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_row traps.custom_runs;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if p_run_id is null then
    raise exception 'invalid run id' using errcode = '22023';
  end if;
  v_student := gate.actor();

  select * into v_row
  from traps.custom_runs
  where id = p_run_id
    and student_id = v_student
    and dismissed_at is null;

  if v_row.id is null then
    return null;
  end if;

  return jsonb_build_object(
    'runId', v_row.id,
    'seed', v_row.seed,
    'subjects', to_jsonb(v_row.subjects),
    'sources', to_jsonb(v_row.sources),
    'savedTags', to_jsonb(v_row.saved_tags),
    'difficulty', v_row.difficulty,
    'checkpointSize', v_row.checkpoint_size,
    'resumeHash', v_row.resume_hash,
    'resumeItemId', v_row.resume_item_id,
    'answeredCount', v_row.answered_count,
    'correctCount', v_row.correct_count,
    'status', v_row.status,
    'createdAt', v_row.created_at,
    'updatedAt', v_row.updated_at,
    'completedAt', v_row.completed_at
  );
end;
$$;

create or replace function traps.recent_custom_runs(p_limit int default 5) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_limit int;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  v_student := gate.actor();
  v_limit := least(greatest(coalesce(p_limit, 5), 1), 20);

  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'runId', r.id,
        'seed', r.seed,
        'subjects', to_jsonb(r.subjects),
        'sources', to_jsonb(r.sources),
        'savedTags', to_jsonb(r.saved_tags),
        'difficulty', r.difficulty,
        'checkpointSize', r.checkpoint_size,
        'resumeHash', r.resume_hash,
        'resumeItemId', r.resume_item_id,
        'answeredCount', r.answered_count,
        'correctCount', r.correct_count,
        'status', r.status,
        'createdAt', r.created_at,
        'updatedAt', r.updated_at,
        'completedAt', r.completed_at
      )
      order by r.updated_at desc, r.id desc
    )
    from (
      select *
      from traps.custom_runs
      where student_id = v_student
        and dismissed_at is null
      order by updated_at desc, id desc
      limit v_limit
    ) r
  ), '[]'::jsonb);
end;
$$;

create or replace function traps.update_custom_run(
  p_run_id uuid,
  p_resume_hash text default null,
  p_resume_item_id uuid default null,
  p_answered_count int default 0,
  p_correct_count int default 0,
  p_status text default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_row traps.custom_runs;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if p_run_id is null then
    raise exception 'invalid run id' using errcode = '22023';
  end if;
  if (p_resume_hash is null) <> (p_resume_item_id is null) then
    raise exception 'invalid resume cursor' using errcode = '22023';
  end if;
  if p_resume_hash is not null and p_resume_hash !~ '^[0-9a-f]{32}$' then
    raise exception 'invalid resume cursor' using errcode = '22023';
  end if;
  if p_answered_count is null or p_correct_count is null
     or p_answered_count < 0 or p_correct_count < 0 or p_correct_count > p_answered_count then
    raise exception 'invalid run counters' using errcode = '22023';
  end if;
  if p_status is not null and p_status not in ('active', 'completed') then
    raise exception 'invalid run status' using errcode = '22023';
  end if;

  v_student := gate.actor();

  update traps.custom_runs
  set resume_hash = p_resume_hash,
      resume_item_id = p_resume_item_id,
      answered_count = p_answered_count,
      correct_count = p_correct_count,
      status = case when status = 'completed' or p_status = 'completed' then 'completed' else 'active' end,
      completed_at = case
        when completed_at is not null then completed_at
        when p_status = 'completed' then clock_timestamp()
        else null
      end,
      updated_at = clock_timestamp()
  where id = p_run_id
    and student_id = v_student
    and dismissed_at is null
  returning * into v_row;

  if v_row.id is null then
    raise exception 'custom run not found' using errcode = '55000';
  end if;

  return jsonb_build_object(
    'runId', v_row.id,
    'seed', v_row.seed,
    'subjects', to_jsonb(v_row.subjects),
    'sources', to_jsonb(v_row.sources),
    'savedTags', to_jsonb(v_row.saved_tags),
    'difficulty', v_row.difficulty,
    'checkpointSize', v_row.checkpoint_size,
    'resumeHash', v_row.resume_hash,
    'resumeItemId', v_row.resume_item_id,
    'answeredCount', v_row.answered_count,
    'correctCount', v_row.correct_count,
    'status', v_row.status,
    'createdAt', v_row.created_at,
    'updatedAt', v_row.updated_at,
    'completedAt', v_row.completed_at
  );
end;
$$;

-- 8. Extend traps.start_mock (from 202612240200_reconcile_overlapping_functions.sql) to support
--    optional savedTags inside p_custom.
create or replace function traps.start_mock(
 p_profile text default 'neet-pg',
 p_custom jsonb default null
) returns jsonb
language plpgsql security definer
 set search_path=pg_catalog,gate,traps
 set plan_cache_mode=force_custom_plan as $$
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
 -- Full-length selection
 v_reserved uuid[];
 v_seed text;
 v_s1 bigint;
 v_s2 bigint;
 v_subject_count int;
 v_per_subject int;
 -- Custom-block parameters
 v_subjects text[];
 v_sources text[];
 v_saved_tags text[];
 v_difficulty text;
 v_requested_count int;
 v_duration_min int;
 v_subject_summary text;
 v_custom_config jsonb;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 if p_profile is null or p_profile not in ('neet-pg','ini-cet') then
  raise exception 'invalid mock profile' using errcode='22023';
 end if;
 if p_custom is not null and jsonb_typeof(p_custom) <> 'object' then
  raise exception 'invalid custom block config' using errcode='22023';
 end if;

 v_student := gate.actor();
 perform traps.lock_student(v_student);

 select * into v_session
 from traps.mock_sessions ms
 where ms.student_id = v_student and ms.submitted_at is null
 order by ms.started_at desc
 limit 1;

 if v_session.id is not null then
  v_session := traps.sync_mock_session(v_session.id);
  if v_session.submitted_at is not null then
   v_session := null;
  end if;
 end if;

 if v_session.id is not null then
  if p_custom is not null then
   raise exception 'active mock in progress' using errcode='55000';
  end if;
  if v_session.custom_config is null and v_session.profile_id = p_profile then
   set local plan_cache_mode = auto;
   return traps.mock_session_payload(v_session);
  end if;
  raise exception 'active mock in progress' using errcode='55000';
 end if;

 -- Custom timed block path
 if p_custom is not null then
  if p_custom->'subjects' is not null and jsonb_typeof(p_custom->'subjects') <> 'null' then
   if jsonb_typeof(p_custom->'subjects') <> 'array' then
    raise exception 'invalid subjects' using errcode='22023';
   end if;
   select array_agg(distinct s) into v_subjects
   from jsonb_array_elements_text(p_custom->'subjects') as s
   where length(trim(s)) > 0;
   if v_subjects is not null and cardinality(v_subjects) = 0 then
    v_subjects := null;
   end if;
  else
   v_subjects := null;
  end if;

  if p_custom->'sources' is not null and jsonb_typeof(p_custom->'sources') <> 'null' then
   if jsonb_typeof(p_custom->'sources') <> 'array' then
    raise exception 'invalid sources' using errcode='22023';
   end if;
   select array_agg(distinct s) into v_sources
   from jsonb_array_elements_text(p_custom->'sources') as s;
  end if;
  if v_sources is null or cardinality(v_sources) = 0 then
   v_sources := array['all'];
  end if;

  if p_custom->'savedTags' is not null and jsonb_typeof(p_custom->'savedTags') <> 'null' then
   if jsonb_typeof(p_custom->'savedTags') <> 'array' then
    raise exception 'invalid saved tags' using errcode='22023';
   end if;
   select array_agg(distinct k order by k) into v_saved_tags
   from jsonb_array_elements_text(p_custom->'savedTags') as k
   where length(trim(k)) > 0;
   if v_saved_tags is not null and cardinality(v_saved_tags) = 0 then
    v_saved_tags := null;
   end if;
  else
   v_saved_tags := null;
  end if;

  v_difficulty := coalesce(nullif(p_custom->>'difficulty', ''), 'any');

  if p_custom->'count' is null
     or jsonb_typeof(p_custom->'count') <> 'number'
     or (p_custom->>'count') !~ '^\d{1,3}$' then
   raise exception 'invalid block size' using errcode='22023';
  end if;
  v_requested_count := (p_custom->>'count')::int;
  if v_requested_count < 1 or v_requested_count > 100 then
   raise exception 'invalid block size' using errcode='22023';
  end if;

  if p_custom->'durationMinutes' is null
     or jsonb_typeof(p_custom->'durationMinutes') <> 'number'
     or (p_custom->>'durationMinutes') !~ '^\d{1,3}$' then
   raise exception 'invalid duration' using errcode='22023';
  end if;
  v_duration_min := (p_custom->>'durationMinutes')::int;
  if v_duration_min < 1 or v_duration_min > 240 then
   raise exception 'invalid duration' using errcode='22023';
  end if;

  perform traps.bank_check_scope(null, v_sources, v_difficulty);
  perform traps.bank_check_saved_tags(v_saved_tags);

  v_seed := v_student::text || ':' || clock_timestamp()::text;
  v_s1 := hashtextextended(v_seed, 1);
  v_s2 := hashtextextended(v_seed, 2);
  select array_agg(x.item_id order by x.round, x.h1, x.h2, x.item_id),
         array_agg(x.version_id order by x.round, x.h1, x.h2, x.item_id)
  into v_ids, v_versions
  from (
   select bp.item_id, bp.version_id,
    uuid_hash_extended(bp.item_id, v_s1) as h1,
    uuid_hash_extended(bp.item_id, v_s2) as h2,
    row_number() over (
     partition by coalesce(c.subject, 'General')
     order by uuid_hash_extended(bp.item_id, v_s1), uuid_hash_extended(bp.item_id, v_s2), bp.item_id
    ) as round
   from traps.bank_pool(v_student, v_subjects, null, v_sources, v_difficulty, v_saved_tags) bp
   left join traps.concepts c on c.concept_id = bp.concept_id
   order by round, h1, h2, bp.item_id
   limit v_requested_count
  ) x;

  if v_ids is null or cardinality(v_ids) = 0 then
   raise exception 'no matching questions' using errcode='55000';
  end if;

  v_now := clock_timestamp();
  v_total := cardinality(v_ids);
  v_sec_dur_sec := v_duration_min * 60;

  if v_subjects is null then
   v_subject_summary := 'All subjects';
  elsif cardinality(v_subjects) <= 2 then
   select string_agg(s, ', ' order by s) into v_subject_summary from unnest(v_subjects) as s;
  else
   select string_agg(s, ', ' order by s) || ' +' || (cardinality(v_subjects) - 2)::text || ' more'
   into v_subject_summary
   from (select s from unnest(v_subjects) as s order by s limit 2) top2;
  end if;

  v_sections := jsonb_build_array(jsonb_build_object(
   'index', 0,
   'label', 'Custom block',
   'startIndex', 0,
   'endIndex', v_total,
   'durationSeconds', v_sec_dur_sec,
   'startedAt', v_now,
   'deadlineAt', v_now + make_interval(secs => v_sec_dur_sec),
   'locked', false,
   'lockedAt', null
  ));

  v_custom_config := jsonb_build_object(
   'subjects', case when v_subjects is null then null else to_jsonb(v_subjects) end,
   'subjectSummary', v_subject_summary,
   'sources', to_jsonb(v_sources),
   'savedTags', case when v_saved_tags is null then null else to_jsonb(v_saved_tags) end,
   'difficulty', v_difficulty,
   'requestedCount', v_requested_count,
   'durationMinutes', v_duration_min
  );

  insert into traps.mock_sessions(
   student_id, profile_id, started_at, deadline_at,
   item_ids, version_ids, sections, active_section_index, custom_config
  )
  values (
   v_student, p_profile, v_now, v_now + make_interval(secs => v_sec_dur_sec),
   v_ids, v_versions, v_sections, 0, v_custom_config
  )
  returning * into v_session;

  set local plan_cache_mode = auto;
  return traps.mock_session_payload(v_session);
 end if;

 -- Standard full-length mock path (NEET-PG / INI-CET)
 if p_profile = 'neet-pg' then
  v_target_total := 180; v_section_count := 5; v_sec_duration_min := 42;
 else
  v_target_total := 200; v_section_count := 4; v_sec_duration_min := 45;
 end if;

 select coalesce(array_agg(distinct u.item_id), '{}'::uuid[])
 into v_reserved
 from traps.diagnostics d
 cross join lateral unnest(d.item_ids) as u(item_id)
 where d.student_id = v_student and d.finished_at is null;

 select count(distinct c.subject)::int into v_subject_count from traps.concepts c;
 if v_subject_count = 0 then
  raise exception 'no reviewed questions yet' using errcode='55000';
 end if;

 v_seed := v_student::text || ':' || clock_timestamp()::text;
 v_s1 := hashtextextended(v_seed, 1);
 v_s2 := hashtextextended(v_seed, 2);
 v_per_subject := ceil(v_target_total::numeric / v_subject_count)::int;

 loop
  with subjects as (
   select distinct c.subject
   from traps.concepts c
  ),
  bounded as (
   select t.item_id, s.subject, t.h1, t.h2
   from subjects s
   cross join lateral (
    select p.item_id,
      uuid_hash_extended(p.item_id, v_s1) as h1,
      uuid_hash_extended(p.item_id, v_s2) as h2
    from traps.concepts c
    join traps.published p on p.concept_id = c.concept_id and p.kind = 'question'
    where c.subject = s.subject
      and not (p.item_id = any(v_reserved))
    order by h1, h2, p.item_id
    limit v_per_subject
   ) t
  ),
  ranked as (
   select b.item_id, b.h1, b.h2,
     row_number() over (partition by b.subject order by b.h1, b.h2, b.item_id) as round
   from bounded b
  ),
  pick as (
   select r.item_id, r.round, r.h1, r.h2
   from ranked r
   order by r.round, r.h1, r.h2, r.item_id
   limit v_target_total
  )
  select array_agg(k.item_id order by k.round, k.h1, k.h2, k.item_id),
         array_agg(p.version_id order by k.round, k.h1, k.h2, k.item_id)
  into v_ids, v_versions
  from pick k
  join traps.published p on p.item_id = k.item_id and p.kind = 'question';

  exit when coalesce(cardinality(v_ids), 0) = 0
    or cardinality(v_ids) >= v_target_total
    or v_per_subject >= v_target_total;
  v_per_subject := v_target_total;
 end loop;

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

 set local plan_cache_mode = auto;
 return traps.mock_session_payload(v_session);
end;
$$;

-- 9. Project bookmark tags on traps.answer and traps.mock_review alongside saved and note.
create or replace function traps.answer(p_item uuid,p_version uuid,p_choices int[],p_confidence text,p_mode text,p_key uuid,p_elapsed_ms int) returns jsonb
language plpgsql security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_student uuid;
 v_res record;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 v_student:=gate.actor();
 perform traps.lock_student(v_student);

 select * into v_res from traps._grade_answer(v_student, p_item, p_version, p_choices, p_confidence, p_mode, p_key, p_elapsed_ms);

 return jsonb_build_object(
  'versionId',p_version,'correct',v_res.o_correct,'answerIndex',case when cardinality(v_res.o_answer_indices)=1 then v_res.o_answer_indices[1] end,
  'answerIndices',v_res.o_answer_indices,'dueOn',v_res.o_due_on,'cleared',v_res.o_cleared,'conceptId',v_res.o_concept_id,
  'leech',v_res.o_leech,
  'options',(select jsonb_agg(jsonb_build_object('text',o.opt->>'text','rationale',o.opt->>'rationale') order by o.ord)
   from jsonb_array_elements(v_res.o_pub_body->'options') with ordinality as o(opt,ord)),
  'sources',coalesce((select jsonb_agg(jsonb_build_object('label',s.a->>'label','url',s.a->>'url') order by s.ord)
   from (
    select a,ord from jsonb_array_elements(
      case when jsonb_typeof(v_res.o_pub_body->'anchors')='array' then v_res.o_pub_body->'anchors' else '[]'::jsonb end
    ) with ordinality x(a,ord)
    where jsonb_typeof(a->'url')='string' and a->>'url' like 'https://%' order by ord limit 8
   ) s),'[]'::jsonb),
  'optionShares', traps.version_option_shares(p_version),
  'findings', traps.version_findings(p_version),
  'saved', exists(select 1 from traps.saved_items si where si.student_id = v_student and si.item_id = p_item),
  'note', (select qn.note from traps.question_notes qn where qn.student_id = v_student and qn.item_id = p_item),
  'tags', coalesce((
    select jsonb_agg(sit.tag_key order by (sit.custom_tag_id is not null), sit.created_at asc, sit.tag_key asc)
    from traps.saved_item_tags sit
    where sit.student_id = v_student and sit.item_id = p_item
  ), '[]'::jsonb)
 );
end
$$;

create or replace function traps.mock_review(p_session_id uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,gate,traps as $$
declare
 v_session traps.mock_sessions;
 v_target_sec int;
begin
 if gate.role_of() is distinct from 'student' then raise exception 'not permitted' using errcode='42501'; end if;
 select * into v_session from traps.mock_sessions ms
 where ms.id = p_session_id and ms.student_id = gate.actor();
 if not found or v_session.submitted_at is null then
  raise exception 'mock not submitted' using errcode='55000';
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
   'answerIndices', to_jsonb(g.answer_indices),
   'confidence', g.confidence,
   'marked', g.marked,
   'outcome', g.outcome,
   'elapsedMs', g.elapsed_ms,
   'targetSeconds', v_target_sec,
   'saved', g.saved,
   'note', g.note,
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
  ) g
 ), '[]'::jsonb);
end;
$$;

-- 10. Cascade bookmark tags through guest upgrade merge, data export, and account deletion.

create or replace function traps.merge_guest_into_student(p_target uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, gate, traps, recall_auth as $$
declare
  v_guest uuid := gate.actor();
  v_attempts int := 0;
  v_gts int := 0;
  v_mocks int := 0;
  v_guest_prefs traps.prefs%rowtype;
  v_tag record;
  v_target_tag_id uuid;
  v_target_tag_count int := 0;
begin
  if v_guest is null or gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if p_target is null or p_target = v_guest then
    raise exception 'invalid target account' using errcode = '22023';
  end if;
  if not exists (
    select 1 from recall_auth."user" u
    where u.id = v_guest and u."isAnonymous" = true and u."disabledAt" is null
  ) then
    raise exception 'only active guest accounts can be merged' using errcode = '42501';
  end if;
  if not exists (
    select 1
    from recall_auth."user" u
    join gate.members m on m.user_id = u.id
    where u.id = p_target
      and u."isAnonymous" = false
      and u."disabledAt" is null
      and m.role = 'student'
  ) then
    raise exception 'target account is not an active student' using errcode = '42501';
  end if;

  perform traps.lock_student(least(v_guest, p_target));
  perform traps.lock_student(greatest(v_guest, p_target));

  -- 1. GT logs
  update traps.gt_logs g
  set student_id = p_target,
      request_key = case
        when g.request_key is not null and exists (
          select 1 from traps.gt_logs t
          where t.student_id = p_target and t.request_key = g.request_key
        ) then null
        else g.request_key
      end
  where g.student_id = v_guest;
  get diagnostics v_gts = row_count;

  -- 2. Trap entries
  update traps.entries e
  set student_id = p_target,
      request_key = case
        when e.request_key is not null and exists (
          select 1 from traps.entries t
          where t.student_id = p_target and t.request_key = e.request_key
        ) then null
        else e.request_key
      end
  where e.student_id = v_guest;

  -- 3. Student concepts
  insert into traps.student_concepts (student_id, concept_id, first_logged_at, times_logged, cleared_at)
  select p_target, concept_id, first_logged_at, times_logged, cleared_at
  from traps.student_concepts
  where student_id = v_guest
  on conflict (student_id, concept_id) do update set
    first_logged_at = least(traps.student_concepts.first_logged_at, excluded.first_logged_at),
    times_logged = traps.student_concepts.times_logged + excluded.times_logged,
    cleared_at = case
      when traps.student_concepts.cleared_at is null or excluded.cleared_at is null then null
      else greatest(traps.student_concepts.cleared_at, excluded.cleared_at)
    end;
  delete from traps.student_concepts where student_id = v_guest;

  -- 4. Attempts
  update traps.attempts a
  set student_id = p_target,
      request_key = case
        when a.request_key is not null and exists (
          select 1 from traps.attempts t
          where t.student_id = p_target and t.request_key = a.request_key
        ) then null
        else a.request_key
      end
  where a.student_id = v_guest;
  get diagnostics v_attempts = row_count;

  -- 5. Item schedule
  insert into traps.item_schedule (student_id, item_id, concept_id, interval_days, due_on, reps, lapses, last_at)
  select p_target, item_id, concept_id, interval_days, due_on, reps, lapses, last_at
  from traps.item_schedule
  where student_id = v_guest
  on conflict (student_id, item_id) do update set
    interval_days = case when excluded.last_at > traps.item_schedule.last_at then excluded.interval_days else traps.item_schedule.interval_days end,
    due_on = case when excluded.last_at > traps.item_schedule.last_at then excluded.due_on else traps.item_schedule.due_on end,
    reps = case when excluded.last_at > traps.item_schedule.last_at then excluded.reps else traps.item_schedule.reps end,
    lapses = traps.item_schedule.lapses + excluded.lapses,
    last_at = greatest(traps.item_schedule.last_at, excluded.last_at);
  delete from traps.item_schedule where student_id = v_guest;

  -- 6. Diagnostics
  update traps.diagnostics d
  set student_id = p_target
  where d.student_id = v_guest
    and not exists (
      select 1 from traps.diagnostics t
      where t.student_id = p_target and t.kind = d.kind
    );
  delete from traps.diagnostics where student_id = v_guest;

  -- 7. Saved bookmarks and bookmark tags
  insert into traps.saved_items (student_id, item_id, saved_at)
  select p_target, item_id, saved_at
  from traps.saved_items
  where student_id = v_guest
  on conflict (student_id, item_id) do nothing;

  -- Copy preset tag links for guest bookmarks onto target account.
  insert into traps.saved_item_tags (student_id, item_id, tag_key, custom_tag_id, created_at)
  select p_target, sit.item_id, sit.tag_key, null, sit.created_at
  from traps.saved_item_tags sit
  where sit.student_id = v_guest and sit.custom_tag_id is null
  on conflict (student_id, item_id, tag_key) do nothing;

  -- Merge custom tags (deduplicating case-insensitively and respecting target's 20-tag cap).
  select count(*)::int into v_target_tag_count
  from traps.bookmark_tags bt
  where bt.student_id = p_target;

  for v_tag in
    select id, label, created_at, updated_at
    from traps.bookmark_tags
    where student_id = v_guest
    order by created_at asc, id asc
  loop
    select bt.id into v_target_tag_id
    from traps.bookmark_tags bt
    where bt.student_id = p_target
      and lower(btrim(bt.label)) = lower(btrim(v_tag.label))
    limit 1;

    if v_target_tag_id is null and v_target_tag_count < 20 then
      insert into traps.bookmark_tags (student_id, label, created_at, updated_at)
      values (p_target, v_tag.label, v_tag.created_at, v_tag.updated_at)
      returning id into v_target_tag_id;
      v_target_tag_count := v_target_tag_count + 1;
    end if;

    if v_target_tag_id is not null then
      insert into traps.saved_item_tags (student_id, item_id, tag_key, custom_tag_id, created_at)
      select p_target, sit.item_id, v_target_tag_id::text, v_target_tag_id, sit.created_at
      from traps.saved_item_tags sit
      where sit.student_id = v_guest and sit.custom_tag_id = v_tag.id
      on conflict (student_id, item_id, tag_key) do nothing;
    end if;
  end loop;

  delete from traps.saved_item_tags where student_id = v_guest;
  delete from traps.bookmark_tags where student_id = v_guest;
  delete from traps.saved_items where student_id = v_guest;

  -- 8. Question issues
  update traps.question_issues q
  set student_id = p_target
  where q.student_id = v_guest
    and not exists (
      select 1 from traps.question_issues t
      where t.student_id = p_target
        and t.version_id = q.version_id
        and t.kind = q.kind
    );
  delete from traps.question_issues where student_id = v_guest;

  -- 9. Mock sessions
  update traps.mock_sessions
  set student_id = p_target
  where student_id = v_guest;
  get diagnostics v_mocks = row_count;

  -- 10. Preferences
  select * into v_guest_prefs from traps.prefs where student_id = v_guest;
  if found then
    if not exists (select 1 from traps.prefs where student_id = p_target) then
      update traps.prefs set student_id = p_target where student_id = v_guest;
    else
      update traps.prefs
      set reminder = coalesce(reminder, v_guest_prefs.reminder),
          target_sitting = coalesce(target_sitting, v_guest_prefs.target_sitting)
      where student_id = p_target;
      delete from traps.prefs where student_id = v_guest;
    end if;
  end if;

  return jsonb_build_object(
    'attempts', v_attempts,
    'gtLogs', v_gts,
    'mockSessions', v_mocks
  );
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

create or replace function traps.delete_my_data() returns void
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  delete from traps.saved_item_tags where student_id = gate.actor();
  delete from traps.bookmark_tags where student_id = gate.actor();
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

-- 11. Grants: private helpers stay revoked; public RPCs granted to recall_web only.

revoke all on function
  traps.bank_pool(uuid, text[], text, text[], text, text[]),
  traps.list_bookmark_tags(text[], text),
  traps.get_saved_item_tags(uuid[]),
  traps.create_bookmark_tag(text),
  traps.rename_bookmark_tag(uuid, text),
  traps.delete_bookmark_tag(uuid),
  traps.toggle_saved_item_tag(uuid, text),
  traps.set_saved_item_tags(uuid, text[]),
  traps.bank_page(text[], text, text[], text, text, text, uuid, int, text[]),
  traps.bank_pool_count(text[], text, text[], text, text, text, uuid, text[]),
  traps.bank_pool_source_counts(text[], text, text, text[]),
  traps.create_custom_run(text[], text[], text, int, text, text[])
from public, authenticated, anon, recall_web, recall_student, recall_agent, recall_lead, recall_auth_runtime;

grant execute on function
  traps.list_bookmark_tags(text[], text),
  traps.get_saved_item_tags(uuid[]),
  traps.create_bookmark_tag(text),
  traps.rename_bookmark_tag(uuid, text),
  traps.delete_bookmark_tag(uuid),
  traps.toggle_saved_item_tag(uuid, text),
  traps.set_saved_item_tags(uuid, text[]),
  traps.bank_page(text[], text, text[], text, text, text, uuid, int, text[]),
  traps.bank_pool_count(text[], text, text[], text, text, text, uuid, text[]),
  traps.bank_pool_source_counts(text[], text, text, text[]),
  traps.create_custom_run(text[], text[], text, int, text, text[])
to recall_web;

commit;
