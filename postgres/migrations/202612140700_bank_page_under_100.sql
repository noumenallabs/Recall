-- Question sets: get whole-bank pages under 100 ms (docs/QUESTION-SETS-PAGING.md §4).
--
-- Three costs were left after 202612140600:
--   * Plan caching. The app reaches Postgres through a pooler, so server processes live long, and
--     after five calls Postgres may switch a function's query to a cached generic plan, planned
--     without the student's filters. For the pool query that plan is nested loops over ~38,000
--     questions: about 1 s for a whole-bank page. The three public pool functions now set
--     plan_cache_mode = force_custom_plan, so each call is planned with its real arguments
--     (about 3 ms of planning).
--   * md5(seed || item_id) over ~38,000 questions: about 45 ms. The order now comes from
--     uuid_hash_extended(item_id, s), Postgres's built-in 64-bit uuid hash, taken twice with
--     s = hashtextextended(seed, 1) and hashtextextended(seed, 2), so every character of the seed
--     moves the order. Ordering compares two bigints instead of text.
--   * Reading item_id, version_id and concept_id out of traps.published's wide rows (bodies sit
--     in the same heap): about 20 ms. A narrow covering index over question rows lets the pool
--     use an index-only scan.
--
-- The cursor format is unchanged: posHash is still 32 lowercase hex characters, now the two
-- bigint keys written as 16 hex each with the sign bit flipped, so hex order equals key order.
-- No app change is needed. A run link made before this migration still parses; resuming it
-- lands at an arbitrary point of the new order, so a few questions may repeat or be skipped.
begin;

-- 16 hex characters <-> a signed bigint whose order matches the hex text's order.
create or replace function traps.bank_hex_key(p_hex text) returns bigint
language sql immutable strict parallel safe as $$
  select ('x' || p_hex)::bit(64)::bigint # '-9223372036854775808'::bigint
$$;

create or replace function traps.bank_key_hex(p_key bigint) returns text
language sql immutable strict parallel safe as $$
  select lpad(to_hex(p_key # '-9223372036854775808'::bigint), 16, '0')
$$;

-- Lets the pool read question ids without touching the wide published rows.
create index if not exists published_question_pool_idx
  on traps.published (item_id) include (version_id, concept_id)
  where kind = 'question';

create or replace function traps.bank_page(
  p_subjects text[] default null,
  p_concept text default null,
  p_sources text[] default array['all'],
  p_difficulty text default 'any',
  p_seed text default null,
  p_after_hash text default null,
  p_after_id uuid default null,
  p_limit int default 10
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

  v_student := gate.actor();

  v_s1 := hashtextextended(p_seed, 1);
  v_s2 := hashtextextended(p_seed, 2);
  if p_after_hash is not null then
    v_a1 := traps.bank_hex_key(substr(p_after_hash, 1, 16));
    v_a2 := traps.bank_hex_key(substr(p_after_hash, 17, 16));
  end if;

  -- after_pos holds every remaining question of the run, so it carries only the id and the two
  -- keys (kept small enough to stay in memory); the page's rows get the rest from published.
  with after_pos as (
    select k.item_id, k.k1, k.k2
    from (
      select bp.item_id,
        uuid_hash_extended(bp.item_id, v_s1) as k1,
        uuid_hash_extended(bp.item_id, v_s2) as k2
      from traps.bank_pool(v_student, p_subjects, p_concept, p_sources, p_difficulty) bp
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
      -- Bodies are read for the page's own rows only.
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

  -- Only worth computing when nothing is left: it explains an empty run ("finish your baseline").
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

create or replace function traps.bank_pool_count(
  p_subjects text[] default null,
  p_concept text default null,
  p_sources text[] default array['all'],
  p_difficulty text default 'any',
  p_seed text default null,
  p_after_hash text default null,
  p_after_id uuid default null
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

  v_student := gate.actor();

  if p_after_hash is null then
    return (
      select count(*)::int
      from traps.bank_pool(v_student, p_subjects, p_concept, p_sources, p_difficulty) bp
    );
  end if;
  v_s1 := hashtextextended(p_seed, 1);
  v_s2 := hashtextextended(p_seed, 2);
  v_a1 := traps.bank_hex_key(substr(p_after_hash, 1, 16));
  v_a2 := traps.bank_hex_key(substr(p_after_hash, 17, 16));
  return (
    select count(*)::int
    from traps.bank_pool(v_student, p_subjects, p_concept, p_sources, p_difficulty) bp
    where (uuid_hash_extended(bp.item_id, v_s1), uuid_hash_extended(bp.item_id, v_s2), bp.item_id)
          > (v_a1, v_a2, p_after_id)
  );
end;
$$;

create or replace function traps.bank_pool_source_counts(
  p_subjects text[] default null,
  p_concept text default null,
  p_difficulty text default 'any'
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
  v_student := gate.actor();
  return (
    select jsonb_build_object(
      'unseen', count(*) filter (where f.is_unseen)::int,
      'wrong', count(*) filter (where f.is_wrong)::int,
      'guessed_right', count(*) filter (where f.is_guessed_right)::int,
      'confident_miss', count(*) filter (where f.is_confident_miss)::int,
      'due_week', count(*) filter (where f.is_due_week)::int,
      'saved', count(*) filter (where f.is_saved)::int,
      'all', count(*)::int
    )
    from traps.bank_pool_flags(v_student, p_subjects, p_concept, p_difficulty) f
    where not f.held
  );
end;
$$;

revoke all on function
  traps.bank_hex_key(text),
  traps.bank_key_hex(bigint)
from public, authenticated, anon, recall_web, recall_student, recall_agent, recall_lead, recall_auth_runtime;

commit;
