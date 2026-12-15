-- Question sets: make whole-bank pages fast (docs/QUESTION-SETS-PAGING.md §4).
--
-- 202612140500 defined traps.bank_pool_flags and traps.bank_pool as plpgsql functions returning
-- each question's full body. A plpgsql set-returning function builds its whole result before the
-- caller can filter or count it, so a whole-bank "Unseen" page built ~38,000 rows with bodies
-- (about 1.25 s on production) to serve 10.
--
-- Here both helpers are plain SQL functions with no SECURITY DEFINER and no SET clause, so the
-- planner inlines them into the calling query, and they return ids only. The page joins the
-- bodies of its own rows (at most 10). Input checks move to traps.bank_check_scope, which every
-- public function calls first. The public functions keep their signatures and results, so this
-- migration is safe to apply before or after the app deploy.
--
-- The helpers are only ever called from inside SECURITY DEFINER functions (running as the owner),
-- and no role can execute them directly.
begin;

drop function if exists traps.bank_pool(uuid, text[], text, text[], text);
drop function if exists traps.bank_pool_flags(uuid, text[], text, text);

-- 1. Input checks, shared by every public pool function ----------------------------------------

create or replace function traps.bank_check_scope(
  p_concept text,
  p_sources text[],
  p_difficulty text
) returns void
language plpgsql immutable set search_path = pg_catalog, traps as $$
begin
  if p_sources is not null and exists (
    select 1 from unnest(p_sources) u(s)
    where u.s is null or u.s not in ('unseen','wrong','guessed_right','confident_miss','due_week','saved','all')
  ) then
    raise exception 'invalid source filter' using errcode = '22023';
  end if;
  if p_difficulty is null or p_difficulty not in ('any','easy','medium','hard') then
    raise exception 'invalid difficulty' using errcode = '22023';
  end if;
  if p_concept is not null and btrim(p_concept) = '' then
    raise exception 'invalid concept' using errcode = '22023';
  end if;
end;
$$;

-- 2. The one place the source rules live (inlinable: SQL, stable, no definer, no SET) ----------

create function traps.bank_pool_flags(
  p_student uuid,
  p_subjects text[],
  p_concept text,
  p_difficulty text
) returns table(
  item_id uuid, version_id uuid, concept_id text, held boolean,
  is_unseen boolean, is_wrong boolean, is_guessed_right boolean, is_confident_miss boolean,
  is_due_week boolean, is_saved boolean
)
language sql stable as $$
  with latest as (
    select distinct on (a.item_id) a.item_id, a.correct, a.confidence
    from traps.attempts a
    where a.student_id = p_student
    order by a.item_id, a.created_at desc, a.id desc
  ),
  blind as (
    select b.item_id from traps.blind_spot_items(p_student) b
  ),
  holds as (
    select distinct u.item_id
    from traps.diagnostics dg, unnest(dg.item_ids) u(item_id)
    where dg.student_id = p_student and dg.finished_at is null
  )
  select p.item_id, p.version_id, p.concept_id,
    h.item_id is not null,
    l.item_id is null,
    l.item_id is not null and not l.correct,
    l.item_id is not null and l.correct and l.confidence = 'guess',
    bl.item_id is not null,
    s.due_on is not null and s.due_on <= traps.today() + 7,
    sv.item_id is not null
  from traps.published p
  join traps.concepts c on c.concept_id = p.concept_id
  left join holds h on h.item_id = p.item_id
  left join latest l on l.item_id = p.item_id
  left join blind bl on bl.item_id = p.item_id
  left join traps.item_schedule s on s.student_id = p_student and s.item_id = p.item_id
  left join traps.saved_items sv on sv.student_id = p_student and sv.item_id = p.item_id
  left join traps.option_share_totals d on d.version_id = p.version_id
  where p.kind = 'question'
    and (p_subjects is null or cardinality(p_subjects) = 0 or c.subject = any(p_subjects))
    and (p_concept is null or p.concept_id = p_concept)
    and (
      p_difficulty = 'any'
      or (coalesce(d.attempts, 0) >= 50 and (
        (p_difficulty = 'easy' and (d.correct_picks::numeric / d.attempts::numeric) > 0.70)
        or (p_difficulty = 'medium' and (d.correct_picks::numeric / d.attempts::numeric) between 0.50 and 0.70)
        or (p_difficulty = 'hard' and (d.correct_picks::numeric / d.attempts::numeric) < 0.50)
      ))
    )
$$;

-- The questions a set may serve: unheld rows of the flags that match any chosen source.
create function traps.bank_pool(
  p_student uuid,
  p_subjects text[],
  p_concept text,
  p_sources text[],
  p_difficulty text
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
      or ('saved' = any(p_sources) and f.is_saved)
    )
$$;

-- 3. Public functions: same signatures and results as 202612140500 ----------------------------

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
  v_held int := 0;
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

  with after_pos as (
    select bp.item_id, bp.version_id, bp.concept_id, md5(p_seed || bp.item_id::text) as h
    from traps.bank_pool(v_student, p_subjects, p_concept, p_sources, p_difficulty) bp
    where p_after_hash is null
       or (md5(p_seed || bp.item_id::text), bp.item_id) > (p_after_hash, p_after_id)
  ),
  page_rows as (
    select a.item_id, a.version_id, a.concept_id, a.h
    from after_pos a
    order by a.h, a.item_id
    limit p_limit
  )
  select
    coalesce((
      -- Bodies are read for the page's own rows only.
      select jsonb_agg(
        traps.question_view(pr.item_id, pr.concept_id, p.body)
        || jsonb_build_object('posHash', pr.h)
        order by pr.h, pr.item_id
      )
      from page_rows pr
      join traps.published p on p.item_id = pr.item_id and p.version_id = pr.version_id
    ), '[]'::jsonb),
    (select count(*)::int from after_pos),
    (select pr.h || '.' || pr.item_id::text from page_rows pr order by pr.h desc, pr.item_id desc limit 1)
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
  perform traps.bank_check_scope(p_concept, p_sources, p_difficulty);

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

-- 4. Grants: the helpers stay private; the public functions keep their grants -------------------

revoke all on function
  traps.bank_check_scope(text, text[], text),
  traps.bank_pool_flags(uuid, text[], text, text),
  traps.bank_pool(uuid, text[], text, text[], text)
from public, authenticated, anon, recall_web, recall_student, recall_agent, recall_lead, recall_auth_runtime;

commit;
