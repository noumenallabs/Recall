-- Question sets: paged runs past the 20-question cap (docs/QUESTION-SETS-PAGING.md).
-- Additive migration: adds the shared pool, seeded cursor paging, pool counts, and server-saved
-- checkpoint size alongside the existing bank_set / bank_custom_set / bank_source_counts functions.
begin;

-- 1. Server-saved checkpoint size (10 / 20 / 50, default 20) ------------------------------------

alter table traps.prefs
  add column if not exists set_size smallint not null default 20
  check (set_size in (10, 20, 50));

create or replace function traps.get_set_size() returns int
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  return coalesce((
    select p.set_size::int
    from traps.prefs p
    where p.student_id = gate.actor()
  ), 20);
end;
$$;

create or replace function traps.set_set_size(p_size int) returns int
language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if p_size is null or p_size not in (10, 20, 50) then
    raise exception 'invalid set size' using errcode = '22023';
  end if;
  insert into traps.prefs (student_id, set_size)
  values (gate.actor(), p_size::smallint)
  on conflict (student_id) do update
    set set_size = excluded.set_size;
  return p_size;
end;
$$;


-- 2. Single shared pool definition (private helper) ---------------------------------------------
-- Every paged set, source count, and "N left" query reads from traps.bank_pool so counts and
-- served questions can never drift apart.

create or replace function traps.bank_pool(
  p_student uuid,
  p_subjects text[] default null,
  p_concept text default null,
  p_sources text[] default array['all'],
  p_difficulty text default 'any'
) returns table(item_id uuid, version_id uuid, concept_id text, body jsonb)
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_today date;
  v_sources text[];
  v_all boolean;
begin
  v_today := traps.today();
  v_sources := case
    when p_sources is null or cardinality(p_sources) = 0 then array['all']
    else p_sources
  end;
  if exists (
    select 1 from unnest(v_sources) u(s)
    where u.s not in ('unseen','wrong','guessed_right','confident_miss','due_week','saved','all')
  ) then
    raise exception 'invalid source filter' using errcode = '22023';
  end if;
  if p_difficulty is null or p_difficulty not in ('any','easy','medium','hard') then
    raise exception 'invalid difficulty' using errcode = '22023';
  end if;
  if p_concept is not null and btrim(p_concept) = '' then
    raise exception 'invalid concept' using errcode = '22023';
  end if;

  v_all := 'all' = any(v_sources);

  -- Fast path: "all" with no difficulty filter needs no join to attempts, schedules, or shares.
  if v_all and p_difficulty = 'any' then
    return query
    select p.item_id, p.version_id, p.concept_id, p.body
    from traps.published p
    join traps.concepts c on c.concept_id = p.concept_id
    where p.kind = 'question'
      and (p_subjects is null or cardinality(p_subjects) = 0 or c.subject = any(p_subjects))
      and (p_concept is null or p.concept_id = p_concept)
      and not exists (
        select 1 from traps.diagnostics dg
        where dg.student_id = p_student
          and dg.finished_at is null
          and p.item_id = any(dg.item_ids)
      );
    return;
  end if;

  return query
  with base as (
    select p.item_id, p.version_id, p.concept_id, p.body
    from traps.published p
    join traps.concepts c on c.concept_id = p.concept_id
    where p.kind = 'question'
      and (p_subjects is null or cardinality(p_subjects) = 0 or c.subject = any(p_subjects))
      and (p_concept is null or p.concept_id = p_concept)
      and not exists (
        select 1 from traps.diagnostics dg
        where dg.student_id = p_student
          and dg.finished_at is null
          and p.item_id = any(dg.item_ids)
      )
  ),
  latest as (
    select distinct on (a.item_id) a.item_id, a.correct, a.confidence
    from traps.attempts a
    where a.student_id = p_student
    order by a.item_id, a.created_at desc, a.id desc
  ),
  blind as (
    select b.item_id from traps.blind_spot_items(p_student) b
  )
  select b.item_id, b.version_id, b.concept_id, b.body
  from base b
  left join latest l on l.item_id = b.item_id
  left join blind bl on bl.item_id = b.item_id
  left join traps.item_schedule s on s.student_id = p_student and s.item_id = b.item_id
  left join traps.saved_items sv on sv.student_id = p_student and sv.item_id = b.item_id
  left join traps.option_share_totals d on d.version_id = b.version_id
  where (
    v_all
    or ('unseen' = any(v_sources) and l.item_id is null)
    or ('wrong' = any(v_sources) and l.item_id is not null and not l.correct)
    or ('guessed_right' = any(v_sources) and l.item_id is not null and l.correct and l.confidence = 'guess')
    or ('confident_miss' = any(v_sources) and bl.item_id is not null)
    or ('due_week' = any(v_sources) and s.due_on is not null and s.due_on <= v_today + 7)
    or ('saved' = any(v_sources) and sv.item_id is not null)
  )
  and (
    p_difficulty = 'any'
    or (coalesce(d.attempts, 0) >= 50 and (
      (p_difficulty = 'easy' and (d.correct_picks::numeric / d.attempts::numeric) > 0.70)
      or (p_difficulty = 'medium' and (d.correct_picks::numeric / d.attempts::numeric) between 0.50 and 0.70)
      or (p_difficulty = 'hard' and (d.correct_picks::numeric / d.attempts::numeric) < 0.50)
    ))
  );
end;
$$;


-- 3. Seeded cursor paging: traps.bank_page ------------------------------------------------------
-- Fixed max 10 items per page. Ordered by (md5(seed || item_id), item_id).
-- Returns key-free items (each carrying posHash) + exact remainingFromPosition count.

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
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_items jsonb;
  v_remaining int;
  v_next_cursor text;
  v_count int;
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

  v_student := gate.actor();

  with after_pos as (
    select
      bp.item_id,
      bp.concept_id,
      bp.body,
      md5(p_seed || bp.item_id::text) as h
    from traps.bank_pool(v_student, p_subjects, p_concept, p_sources, p_difficulty) bp
    where p_after_hash is null
       or (md5(p_seed || bp.item_id::text), bp.item_id) > (p_after_hash, p_after_id)
  ),
  page_rows as (
    select a.item_id, a.concept_id, a.body, a.h
    from after_pos a
    order by a.h, a.item_id
    limit p_limit
  )
  select
    coalesce((
      select jsonb_agg(
        traps.question_view(pr.item_id, pr.concept_id, pr.body)
        || jsonb_build_object('posHash', pr.h)
        order by pr.h, pr.item_id
      )
      from page_rows pr
    ), '[]'::jsonb),
    (select count(*)::int from after_pos),
    (select pr.h || '.' || pr.item_id::text from page_rows pr order by pr.h desc, pr.item_id desc limit 1)
  into v_items, v_remaining, v_next_cursor;

  v_count := jsonb_array_length(v_items);

  return jsonb_build_object(
    'seed', p_seed,
    'items', v_items,
    'remainingFromPosition', v_remaining,
    'nextCursor', v_next_cursor,
    'hasMore', v_remaining > v_count
  );
end;
$$;


-- 4. Exact counts from the same shared pool -----------------------------------------------------

create or replace function traps.bank_pool_count(
  p_subjects text[] default null,
  p_concept text default null,
  p_sources text[] default array['all'],
  p_difficulty text default 'any',
  p_seed text default null,
  p_after_hash text default null,
  p_after_id uuid default null
) returns int
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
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

  v_student := gate.actor();

  return (
    select count(*)::int
    from traps.bank_pool(v_student, p_subjects, p_concept, p_sources, p_difficulty) bp
    where p_after_hash is null
       or (md5(p_seed || bp.item_id::text), bp.item_id) > (p_after_hash, p_after_id)
  );
end;
$$;

create or replace function traps.bank_pool_source_counts(
  p_subjects text[] default null,
  p_concept text default null,
  p_difficulty text default 'any'
) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_today date;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  v_student := gate.actor();
  v_today := traps.today();

  return (
    with base as (
      select bp.item_id, bp.version_id
      from traps.bank_pool(v_student, p_subjects, p_concept, array['all'], p_difficulty) bp
    ),
    latest as (
      select distinct on (a.item_id) a.item_id, a.correct, a.confidence
      from traps.attempts a
      where a.student_id = v_student
      order by a.item_id, a.created_at desc, a.id desc
    ),
    blind as (
      select b.item_id from traps.blind_spot_items(v_student) b
    )
    select jsonb_build_object(
      'unseen', count(*) filter (where l.item_id is null)::int,
      'wrong', count(*) filter (where l.item_id is not null and not l.correct)::int,
      'guessed_right', count(*) filter (where l.item_id is not null and l.correct and l.confidence = 'guess')::int,
      'confident_miss', count(*) filter (where bl.item_id is not null)::int,
      'due_week', count(*) filter (where s.due_on is not null and s.due_on <= v_today + 7)::int,
      'saved', count(*) filter (where sv.item_id is not null)::int,
      'all', count(*)::int
    )
    from base b
    left join latest l on l.item_id = b.item_id
    left join blind bl on bl.item_id = b.item_id
    left join traps.item_schedule s on s.student_id = v_student and s.item_id = b.item_id
    left join traps.saved_items sv on sv.student_id = v_student and sv.item_id = b.item_id
  );
end;
$$;


-- 5. Grants -------------------------------------------------------------------------------------

revoke all on function
  traps.get_set_size(),
  traps.set_set_size(int),
  traps.bank_pool(uuid, text[], text, text[], text),
  traps.bank_page(text[], text, text[], text, text, text, uuid, int),
  traps.bank_pool_count(text[], text, text[], text, text, text, uuid),
  traps.bank_pool_source_counts(text[], text, text)
from public, authenticated, anon, recall_web, recall_student, recall_agent, recall_lead, recall_auth_runtime;

grant execute on function
  traps.get_set_size(),
  traps.set_set_size(int),
  traps.bank_page(text[], text, text[], text, text, text, uuid, int),
  traps.bank_pool_count(text[], text, text[], text, text, text, uuid),
  traps.bank_pool_source_counts(text[], text, text)
to recall_web, recall_student;

commit;
