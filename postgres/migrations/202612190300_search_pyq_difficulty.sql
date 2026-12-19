-- Full-text search (GIN), PYQ exam tags, high-yield flag, and hybrid authored/crowd difficulty.
--
-- 1. Adds structured metadata columns (pyq_exam, pyq_year, high_yield, author_difficulty) and
--    weighted full-text search vectors (search_tsv + GIN indexes) to traps.published and
--    traps.concepts.
-- 2. Adds traps.search_bank(p_query, p_limit) returning ranked subjects, released concepts, and
--    published question stems without ever exposing unpublished/quarantined/retired items, answer
--    keys, options, or rationales.
-- 3. Extends traps.bank_pool_flags, traps.bank_pool, traps.bank_page, traps.bank_pool_count, and
--    traps.bank_pool_source_counts with PYQ exam filters, high-yield filtering, live facet counts,
--    and hybrid difficulty (author-assigned difficulty until 50 student first attempts, then crowd
--    accuracy). Existing callers passing fewer arguments continue to work via trailing defaults.
begin;

-- 1. Metadata & full-text search helpers (private) ---------------------------------------------

create or replace function traps.normalize_pyq_exam(p_raw text) returns text
language sql immutable strict parallel safe as $$
  select case lower(regexp_replace(btrim(p_raw), '[^a-zA-Z0-9]+', '_', 'g'))
    when 'neet_pg' then 'neet_pg'
    when 'neetpg' then 'neet_pg'
    when 'ini_cet' then 'ini_cet'
    when 'inicet' then 'ini_cet'
    when 'fmge' then 'fmge'
    else null
  end
$$;

create or replace function traps.normalize_pyq_year(p_raw text) returns int
language sql immutable strict parallel safe as $$
  select case
    when btrim(p_raw) ~ '^[0-9]{4}$' and btrim(p_raw)::int between 1990 and 2100
      then btrim(p_raw)::int
    else null
  end
$$;

create or replace function traps.normalize_author_difficulty(p_raw text) returns text
language sql immutable strict parallel safe as $$
  select case lower(btrim(p_raw))
    when 'easy' then 'easy'
    when 'medium' then 'medium'
    when 'hard' then 'hard'
    else null
  end
$$;

create or replace function traps.published_search_tsv(
  p_kind text,
  p_body jsonb,
  p_concept_title text
) returns tsvector
language sql immutable parallel safe as $$
  select case when p_kind = 'question' then
    setweight(to_tsvector('english', coalesce(p_concept_title, '') || ' ' || coalesce(p_body->>'title', '')), 'A')
    || setweight(to_tsvector('english', coalesce(p_body->>'stem', '')), 'B')
    || setweight(to_tsvector('english', coalesce(
      (
        select string_agg(
          coalesce(opt->>'text', '') || ' ' || coalesce(opt->>'rationale', ''),
          ' '
        )
        from jsonb_array_elements(
          case when jsonb_typeof(p_body->'options') = 'array' then p_body->'options' else '[]'::jsonb end
        ) as opt
      ),
      ''
    ) || ' ' || coalesce(p_body->>'explanation', '')), 'C')
  else null end
$$;

create or replace function traps.concept_search_tsv(
  p_title text,
  p_aliases text[],
  p_subject text
) returns tsvector
language sql immutable parallel safe as $$
  select
    setweight(to_tsvector('english', coalesce(p_title, '')), 'A')
    || setweight(to_tsvector('english', coalesce(array_to_string(p_aliases, ' '), '')), 'B')
    || setweight(to_tsvector('english', coalesce(p_subject, '')), 'C')
$$;

create or replace function traps.build_search_tsquery(p_query text) returns tsquery
language plpgsql immutable parallel safe as $$
declare
  v_clean text := btrim(coalesce(p_query, ''));
  v_prefix text;
  v_prefix_q tsquery;
  v_web_q tsquery;
begin
  if v_clean = '' then return null; end if;

  -- Prefix query over alphanumeric tokens so partial medical terms (e.g. "myocard", "rifamp") match.
  select string_agg(tok || ':*', ' & ')
  into v_prefix
  from (
    select m[1] as tok
    from regexp_matches(lower(v_clean), '[a-z0-9]+', 'g') as m
    limit 10
  ) t;

  if v_prefix is not null and v_prefix <> '' then
    begin
      v_prefix_q := to_tsquery('english', v_prefix);
    exception when syntax_error then
      v_prefix_q := null;
    end;
  end if;

  begin
    v_web_q := websearch_to_tsquery('english', v_clean);
  exception when syntax_error then
    v_web_q := null;
  end;

  if v_prefix_q is not null and v_web_q is not null and v_web_q::text <> '' then
    return v_prefix_q || v_web_q;
  elsif v_prefix_q is not null then
    return v_prefix_q;
  elsif v_web_q is not null and v_web_q::text <> '' then
    return v_web_q;
  end if;
  return null;
end;
$$;

-- 2. Extend traps.published and traps.concepts with metadata & GIN FTS indexes -----------------

alter table traps.published
  add column if not exists pyq_exam text check (pyq_exam in ('neet_pg', 'ini_cet', 'fmge')),
  add column if not exists pyq_year int check (pyq_year between 1990 and 2100),
  add column if not exists high_yield boolean not null default false,
  add column if not exists author_difficulty text check (author_difficulty in ('easy', 'medium', 'hard')),
  add column if not exists search_tsv tsvector;

update traps.published p
set
  pyq_exam = traps.normalize_pyq_exam(p.body->>'pyqExam'),
  pyq_year = traps.normalize_pyq_year(p.body->>'pyqYear'),
  high_yield = case when lower(coalesce(p.body->>'highYield', '')) in ('true', 't', '1') then true else false end,
  author_difficulty = traps.normalize_author_difficulty(coalesce(p.body->>'authorDifficulty', p.body->>'difficulty')),
  search_tsv = traps.published_search_tsv(p.kind, p.body, c.title)
from traps.concepts c
where c.concept_id = p.concept_id;

update traps.published p
set
  pyq_exam = traps.normalize_pyq_exam(p.body->>'pyqExam'),
  pyq_year = traps.normalize_pyq_year(p.body->>'pyqYear'),
  high_yield = case when lower(coalesce(p.body->>'highYield', '')) in ('true', 't', '1') then true else false end,
  author_difficulty = traps.normalize_author_difficulty(coalesce(p.body->>'authorDifficulty', p.body->>'difficulty')),
  search_tsv = traps.published_search_tsv(p.kind, p.body, null)
where p.concept_id is null or not exists (select 1 from traps.concepts c where c.concept_id = p.concept_id);

-- Refresh covering pool index to include metadata columns for index-only scans.
drop index if exists traps.published_question_pool_idx;
create index published_question_pool_idx
  on traps.published (item_id)
  include (version_id, concept_id, pyq_exam, high_yield, author_difficulty)
  where kind = 'question';

create index if not exists published_search_tsv_idx
  on traps.published using gin (search_tsv)
  where kind = 'question';

-- Concepts FTS column, trigger, backfill, and GIN index.
alter table traps.concepts
  add column if not exists search_tsv tsvector;

update traps.concepts
set search_tsv = traps.concept_search_tsv(title, aliases, subject);

create or replace function traps.tg_concepts_search_tsv() returns trigger
language plpgsql set search_path = pg_catalog, traps as $$
begin
  new.search_tsv := traps.concept_search_tsv(new.title, new.aliases, new.subject);
  return new;
end;
$$;

drop trigger if exists concepts_search_tsv_biu on traps.concepts;
create trigger concepts_search_tsv_biu
  before insert or update of title, aliases, subject on traps.concepts
  for each row execute function traps.tg_concepts_search_tsv();

create index if not exists concepts_search_tsv_idx
  on traps.concepts using gin (search_tsv);

-- Keep traps.published metadata and search_tsv in step on every release/review change.
create or replace function traps.refresh_published(p_ids uuid[])
returns void language plpgsql security definer set search_path = pg_catalog, gate, traps as $$
begin
  if p_ids is not null and cardinality(p_ids) = 0 then return; end if;
  perform pg_advisory_xact_lock(hashtext('traps.published'));
  delete from traps.published p
   where (p_ids is null or p.item_id = any(p_ids))
    and not exists (select 1 from traps.compute_published(p_ids) c where c.item_id = p.item_id);
  insert into traps.published(
    item_id, kind, concept_id, body, version_id,
    pyq_exam, pyq_year, high_yield, author_difficulty, search_tsv
  )
  select
    c.item_id,
    c.kind,
    c.concept_id,
    c.body,
    i.current_version_id,
    traps.normalize_pyq_exam(c.body->>'pyqExam'),
    traps.normalize_pyq_year(c.body->>'pyqYear'),
    case when lower(coalesce(c.body->>'highYield', '')) in ('true', 't', '1') then true else false end,
    traps.normalize_author_difficulty(coalesce(c.body->>'authorDifficulty', c.body->>'difficulty')),
    traps.published_search_tsv(c.kind, c.body, co.title)
  from traps.compute_published(p_ids) c
  join gate.items i on i.id = c.item_id
  left join traps.concepts co on co.concept_id = c.concept_id
  on conflict (item_id) do update
  set
    kind = excluded.kind,
    concept_id = excluded.concept_id,
    body = excluded.body,
    version_id = excluded.version_id,
    pyq_exam = excluded.pyq_exam,
    pyq_year = excluded.pyq_year,
    high_yield = excluded.high_yield,
    author_difficulty = excluded.author_difficulty,
    search_tsv = excluded.search_tsv
  where (
    traps.published.kind,
    traps.published.concept_id,
    traps.published.body,
    traps.published.version_id,
    traps.published.pyq_exam,
    traps.published.pyq_year,
    traps.published.high_yield,
    traps.published.author_difficulty,
    traps.published.search_tsv
  ) is distinct from (
    excluded.kind,
    excluded.concept_id,
    excluded.body,
    excluded.version_id,
    excluded.pyq_exam,
    excluded.pyq_year,
    excluded.high_yield,
    excluded.author_difficulty,
    excluded.search_tsv
  );
end;
$$;

-- Include non-secret PYQ / high-yield / authored difficulty tags in pre-answer question_view
-- while preserving intervalPreview from 202612190200_question_view_interval_preview.sql.
create or replace function traps.question_view(p_item uuid, p_concept text, p_body jsonb) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_student uuid;
  v_today date;
  v_sched traps.item_schedule;
  v_sure record;
  v_unsure record;
  v_guess record;
  v_wrong record;
  v_preview jsonb := null;
  v_view jsonb;
begin
  v_student := gate.actor();
  if v_student is not null then
    v_today := traps.today();
    select * into v_sched from traps.item_schedule where student_id = v_student and item_id = p_item;
    select * into v_sure from traps.next_interval(v_sched, true, 'sure', v_today);
    select * into v_unsure from traps.next_interval(v_sched, true, 'unsure', v_today);
    select * into v_guess from traps.next_interval(v_sched, true, 'guess', v_today);
    select * into v_wrong from traps.next_interval(v_sched, false, 'sure', v_today);
    v_preview := jsonb_build_object(
      'sure', v_sure.interval_days,
      'unsure', v_unsure.interval_days,
      'guess', v_guess.interval_days,
      'wrong', v_wrong.interval_days,
      'sameDay', v_sure.same_day
    );
  end if;
  select jsonb_build_object(
    'itemId', p.item_id,
    'versionId', p.version_id,
    'conceptId', p.concept_id,
    'title', coalesce(c.title, p.body->>'title'),
    'subject', c.subject,
    'stem', p.body->>'stem',
    'options', (
      select jsonb_agg(o.opt->'text' order by o.ord)
      from jsonb_array_elements(p.body->'options') with ordinality as o(opt, ord)
    ),
    'selectionKind', traps.question_selection_kind(p.body),
    'reviewBasis', (select s.basis from gate.status s where s.id = p.item_id),
    'reviewedAt', (select max(r.created_at) from gate.reviews r where r.version_id = p.version_id and r.decision = 'approve'),
    'intervalPreview', v_preview,
    'pyqExam', p.pyq_exam,
    'pyqYear', p.pyq_year,
    'highYield', p.high_yield,
    'authorDifficulty', p.author_difficulty
  )
  into v_view
  from traps.published p
  left join traps.concepts c using (concept_id)
  where p.item_id = p_item and p.kind = 'question';
  return v_view;
end;
$$;

-- 3. Full-text search RPC: traps.search_bank ---------------------------------------------------

create or replace function traps.search_bank(
  p_query text,
  p_limit int default 8
) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, gate, traps as $$
declare
  v_q text := btrim(coalesce(p_query, ''));
  v_lower text;
  v_tsq tsquery;
  v_limit int := coalesce(p_limit, 8);
  v_subjects jsonb;
  v_concepts jsonb;
  v_questions jsonb;
begin
  if gate.role_of() is distinct from 'student' then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if length(v_q) not between 2 and 80 then
    raise exception 'invalid search query' using errcode = '22023';
  end if;
  if v_limit not between 1 and 20 then
    raise exception 'invalid search limit' using errcode = '22023';
  end if;

  v_lower := lower(v_q);
  v_tsq := traps.build_search_tsquery(v_q);

  -- 1) Matching subjects that have at least one published question
  select coalesce(jsonb_agg(
    jsonb_build_object('subject', s.subject, 'total', s.total)
    order by s.exact_rank, s.subject
  ), '[]'::jsonb)
  into v_subjects
  from (
    select
      c.subject,
      count(p.item_id)::int as total,
      case when lower(c.subject) = v_lower then 0
           when starts_with(lower(c.subject), v_lower) then 1
           else 2 end as exact_rank
    from traps.published p
    join traps.concepts c on c.concept_id = p.concept_id
    where p.kind = 'question'
      and strpos(lower(c.subject), v_lower) > 0
    group by c.subject
    order by exact_rank, c.subject
    limit v_limit
  ) s;

  -- 2) Matching released concepts (must have >= 1 published question)
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', r.concept_id,
      't', r.title,
      's', r.subject,
      'a', '[]'::jsonb
    )
    order by r.exact_rank, r.fts_rank desc, r.title, r.concept_id
  ), '[]'::jsonb)
  into v_concepts
  from (
    select
      c.concept_id,
      c.title,
      c.subject,
      case when lower(c.title) = v_lower then 0
           when exists(select 1 from unnest(c.aliases) a where lower(a) = v_lower) then 1
           when starts_with(lower(c.title), v_lower) then 2
           when strpos(lower(c.title), v_lower) > 0 then 3
           else 4 end as exact_rank,
      case when v_tsq is not null and c.search_tsv is not null
           then ts_rank_cd(c.search_tsv, v_tsq)
           else 0 end as fts_rank
    from traps.concepts c
    where exists (
        select 1 from traps.published p
        where p.concept_id = c.concept_id and p.kind = 'question'
      )
      and (
        (v_tsq is not null and c.search_tsv @@ v_tsq)
        or strpos(lower(c.title), v_lower) > 0
        or exists (select 1 from unnest(c.aliases) a where strpos(lower(a), v_lower) > 0)
      )
    order by exact_rank, fts_rank desc, c.title, c.concept_id
    limit v_limit
  ) r;

  -- 3) Matching published question stems (indexed on stem + explanations + concept title;
  --    returns stem preview ONLY — never answer keys, options, or explanations).
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'itemId', q.item_id,
      'conceptId', q.concept_id,
      'title', q.title,
      'subject', q.subject,
      'stemPreview', q.stem_preview,
      'pyqExam', q.pyq_exam,
      'pyqYear', q.pyq_year,
      'highYield', q.high_yield,
      'authorDifficulty', q.author_difficulty
    )
    order by q.fts_rank desc, q.item_id
  ), '[]'::jsonb)
  into v_questions
  from (
    select
      p.item_id,
      p.concept_id,
      coalesce(c.title, p.body->>'title') as title,
      c.subject,
      left(regexp_replace(coalesce(p.body->>'stem', ''), '\s+', ' ', 'g'), 160) as stem_preview,
      p.pyq_exam,
      p.pyq_year,
      p.high_yield,
      p.author_difficulty,
      case when v_tsq is not null and p.search_tsv is not null
           then ts_rank_cd(p.search_tsv, v_tsq)
           else 0 end
        + case when strpos(lower(coalesce(p.body->>'stem', '')), v_lower) > 0 then 0.5 else 0 end as fts_rank
    from traps.published p
    join traps.concepts c on c.concept_id = p.concept_id
    where p.kind = 'question'
      and (
        (v_tsq is not null and p.search_tsv @@ v_tsq)
        or strpos(lower(coalesce(p.body->>'stem', '')), v_lower) > 0
      )
    order by fts_rank desc, p.item_id
    limit v_limit
  ) q;

  return jsonb_build_object(
    'subjects', v_subjects,
    'concepts', v_concepts,
    'questions', v_questions
  );
end;
$$;

-- 4. Bank pool: hybrid difficulty + PYQ exam + high-yield filters ------------------------------

drop function if exists traps.bank_page(text[], text, text[], text, text, text, uuid, int);
drop function if exists traps.bank_pool_count(text[], text, text[], text, text, text, uuid);
drop function if exists traps.bank_pool_source_counts(text[], text, text);
drop function if exists traps.bank_pool(uuid, text[], text, text[], text);
drop function if exists traps.bank_pool_flags(uuid, text[], text, text);
drop function if exists traps.bank_check_scope(text, text[], text);

create function traps.bank_check_scope(
  p_concept text,
  p_sources text[],
  p_difficulty text,
  p_pyq_exams text[] default null,
  p_high_yield boolean default false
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
  if p_pyq_exams is not null and exists (
    select 1 from unnest(p_pyq_exams) u(e)
    where u.e is null or u.e not in ('neet_pg', 'ini_cet', 'fmge')
  ) then
    raise exception 'invalid pyq filter' using errcode = '22023';
  end if;
end;
$$;

-- Inlinable SQL helper: NO SECURITY DEFINER, NO SET clause (verified by tests/question-sets-paging-sql.test.mjs).
create function traps.bank_pool_flags(
  p_student uuid,
  p_subjects text[],
  p_concept text,
  p_difficulty text,
  p_pyq_exams text[] default null,
  p_high_yield boolean default false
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
    and (p_pyq_exams is null or cardinality(p_pyq_exams) = 0 or p.pyq_exam = any(p_pyq_exams))
    and (not coalesce(p_high_yield, false) or p.high_yield)
    and (
      p_difficulty = 'any'
      or (
        case
          when coalesce(d.attempts, 0) >= 50 then
            (p_difficulty = 'easy' and (d.correct_picks::numeric / d.attempts::numeric) > 0.70)
            or (p_difficulty = 'medium' and (d.correct_picks::numeric / d.attempts::numeric) between 0.50 and 0.70)
            or (p_difficulty = 'hard' and (d.correct_picks::numeric / d.attempts::numeric) < 0.50)
          else
            p.author_difficulty = p_difficulty
        end
      )
    )
$$;

-- Inlinable SQL helper: NO SECURITY DEFINER, NO SET clause.
create function traps.bank_pool(
  p_student uuid,
  p_subjects text[],
  p_concept text,
  p_sources text[],
  p_difficulty text,
  p_pyq_exams text[] default null,
  p_high_yield boolean default false
) returns table(item_id uuid, version_id uuid, concept_id text)
language sql stable as $$
  select f.item_id, f.version_id, f.concept_id
  from traps.bank_pool_flags(p_student, p_subjects, p_concept, p_difficulty, p_pyq_exams, p_high_yield) f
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

create function traps.bank_page(
  p_subjects text[] default null,
  p_concept text default null,
  p_sources text[] default array['all'],
  p_difficulty text default 'any',
  p_seed text default null,
  p_after_hash text default null,
  p_after_id uuid default null,
  p_limit int default 10,
  p_pyq_exams text[] default null,
  p_high_yield boolean default false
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
  perform traps.bank_check_scope(p_concept, p_sources, p_difficulty, p_pyq_exams, p_high_yield);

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
      from traps.bank_pool(v_student, p_subjects, p_concept, p_sources, p_difficulty, p_pyq_exams, p_high_yield) bp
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
    from traps.bank_pool_flags(v_student, p_subjects, p_concept, p_difficulty, p_pyq_exams, p_high_yield) f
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

create function traps.bank_pool_count(
  p_subjects text[] default null,
  p_concept text default null,
  p_sources text[] default array['all'],
  p_difficulty text default 'any',
  p_seed text default null,
  p_after_hash text default null,
  p_after_id uuid default null,
  p_pyq_exams text[] default null,
  p_high_yield boolean default false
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
  perform traps.bank_check_scope(p_concept, p_sources, p_difficulty, p_pyq_exams, p_high_yield);

  v_student := gate.actor();

  if p_after_hash is null then
    return (
      select count(*)::int
      from traps.bank_pool(v_student, p_subjects, p_concept, p_sources, p_difficulty, p_pyq_exams, p_high_yield) bp
    );
  end if;
  v_s1 := hashtextextended(p_seed, 1);
  v_s2 := hashtextextended(p_seed, 2);
  v_a1 := traps.bank_hex_key(substr(p_after_hash, 1, 16));
  v_a2 := traps.bank_hex_key(substr(p_after_hash, 17, 16));
  return (
    select count(*)::int
    from traps.bank_pool(v_student, p_subjects, p_concept, p_sources, p_difficulty, p_pyq_exams, p_high_yield) bp
    where (uuid_hash_extended(bp.item_id, v_s1), uuid_hash_extended(bp.item_id, v_s2), bp.item_id)
          > (v_a1, v_a2, p_after_id)
  );
end;
$$;

create function traps.bank_pool_source_counts(
  p_subjects text[] default null,
  p_concept text default null,
  p_difficulty text default 'any',
  p_pyq_exams text[] default null,
  p_high_yield boolean default false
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
  perform traps.bank_check_scope(p_concept, null, p_difficulty, p_pyq_exams, p_high_yield);
  v_student := gate.actor();
  return (
    with latest as (
      select distinct on (a.item_id) a.item_id, a.correct, a.confidence
      from traps.attempts a
      where a.student_id = v_student
      order by a.item_id, a.created_at desc, a.id desc
    ),
    blind as (
      select b.item_id from traps.blind_spot_items(v_student) b
    ),
    holds as (
      select distinct u.item_id
      from traps.diagnostics dg, unnest(dg.item_ids) u(item_id)
      where dg.student_id = v_student and dg.finished_at is null
    ),
    scoped as (
      select
        l.item_id is null as is_unseen,
        l.item_id is not null and not l.correct as is_wrong,
        l.item_id is not null and l.correct and l.confidence = 'guess' as is_guessed_right,
        bl.item_id is not null as is_confident_miss,
        s.due_on is not null and s.due_on <= traps.today() + 7 as is_due_week,
        sv.item_id is not null as is_saved,
        p.pyq_exam,
        p.high_yield,
        case
          when coalesce(d.attempts, 0) >= 50 then
            case
              when (d.correct_picks::numeric / d.attempts::numeric) > 0.70 then 'easy'
              when (d.correct_picks::numeric / d.attempts::numeric) between 0.50 and 0.70 then 'medium'
              else 'hard'
            end
          else p.author_difficulty
        end as eff_diff,
        (p_pyq_exams is null or cardinality(p_pyq_exams) = 0 or p.pyq_exam = any(p_pyq_exams)) as matches_pyq,
        (not coalesce(p_high_yield, false) or p.high_yield) as matches_hy
      from traps.published p
      join traps.concepts c on c.concept_id = p.concept_id
      left join holds h on h.item_id = p.item_id
      left join latest l on l.item_id = p.item_id
      left join blind bl on bl.item_id = p.item_id
      left join traps.item_schedule s on s.student_id = v_student and s.item_id = p.item_id
      left join traps.saved_items sv on sv.student_id = v_student and sv.item_id = p.item_id
      left join traps.option_share_totals d on d.version_id = p.version_id
      where p.kind = 'question'
        and h.item_id is null
        and (p_subjects is null or cardinality(p_subjects) = 0 or c.subject = any(p_subjects))
        and (p_concept is null or p.concept_id = p_concept)
    ),
    eval as (
      select
        *,
        (p_difficulty = 'any' or eff_diff = p_difficulty) as matches_diff
      from scoped
    )
    select jsonb_build_object(
      'unseen', count(*) filter (where matches_diff and matches_pyq and matches_hy and is_unseen)::int,
      'wrong', count(*) filter (where matches_diff and matches_pyq and matches_hy and is_wrong)::int,
      'guessed_right', count(*) filter (where matches_diff and matches_pyq and matches_hy and is_guessed_right)::int,
      'confident_miss', count(*) filter (where matches_diff and matches_pyq and matches_hy and is_confident_miss)::int,
      'due_week', count(*) filter (where matches_diff and matches_pyq and matches_hy and is_due_week)::int,
      'saved', count(*) filter (where matches_diff and matches_pyq and matches_hy and is_saved)::int,
      'all', count(*) filter (where matches_diff and matches_pyq and matches_hy)::int,
      'byPyq', jsonb_build_object(
        'neet_pg', count(*) filter (where matches_diff and matches_hy and pyq_exam = 'neet_pg')::int,
        'ini_cet', count(*) filter (where matches_diff and matches_hy and pyq_exam = 'ini_cet')::int,
        'fmge', count(*) filter (where matches_diff and matches_hy and pyq_exam = 'fmge')::int
      ),
      'highYield', count(*) filter (where matches_diff and matches_pyq and high_yield)::int,
      'byDifficulty', jsonb_build_object(
        'any', count(*) filter (where matches_pyq and matches_hy)::int,
        'easy', count(*) filter (where matches_pyq and matches_hy and eff_diff = 'easy')::int,
        'medium', count(*) filter (where matches_pyq and matches_hy and eff_diff = 'medium')::int,
        'hard', count(*) filter (where matches_pyq and matches_hy and eff_diff = 'hard')::int
      )
    )
    from eval
  );
end;
$$;

-- 5. Grants ------------------------------------------------------------------------------------

revoke all on function
  traps.normalize_pyq_exam(text),
  traps.normalize_pyq_year(text),
  traps.normalize_author_difficulty(text),
  traps.published_search_tsv(text, jsonb, text),
  traps.concept_search_tsv(text, text[], text),
  traps.build_search_tsquery(text),
  traps.tg_concepts_search_tsv(),
  traps.bank_check_scope(text, text[], text, text[], boolean),
  traps.bank_pool_flags(uuid, text[], text, text, text[], boolean),
  traps.bank_pool(uuid, text[], text, text[], text, text[], boolean)
from public, authenticated, anon, recall_web, recall_student, recall_agent, recall_lead, recall_auth_runtime;

revoke execute on function
  traps.search_bank(text, int),
  traps.bank_page(text[], text, text[], text, text, text, uuid, int, text[], boolean),
  traps.bank_pool_count(text[], text, text[], text, text, text, uuid, text[], boolean),
  traps.bank_pool_source_counts(text[], text, text, text[], boolean)
from public, authenticated, anon;

grant execute on function
  traps.search_bank(text, int),
  traps.bank_page(text[], text, text[], text, text, text, uuid, int, text[], boolean),
  traps.bank_pool_count(text[], text, text[], text, text, text, uuid, text[], boolean),
  traps.bank_pool_source_counts(text[], text, text, text[], boolean)
to recall_web;

commit;
